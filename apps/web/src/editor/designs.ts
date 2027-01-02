import { newId, parseDocument, serializeDocument, type ViewportDocument } from "@viewport/engine";

/**
 * The designs kept in this browser, in IndexedDB.
 *
 * What a list needs is kept apart from the designs themselves, which hold
 * pictures and can be several megabytes each.
 */

export interface DesignInfo {
  key: string;
  name: string;
  savedAt: number;
  /** Changes with every save, so a tab can tell that another one saved first. */
  rev: string;
  picture?: Blob;
}

/** The place in the browser that one open design is saved to. */
export interface Slot {
  key: string;
  /** What was last read or written here; null when nothing has been kept yet. */
  rev: string | null;
  text: string | null;
}

const DB = "viewport";
const INFO = "designs";
const TEXT = "design-texts";
/** Before version 2 there was one design, in a store of its own. */
const OLD = "working-copy";
const LAST = "viewport.design";

export const newSlot = (): Slot => ({ key: newId("d_"), rev: null, text: null });

const done = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 2);
    req.onupgradeneeded = () => {
      const d = req.result;
      const tx = req.transaction!;
      const info = d.createObjectStore(INFO, { keyPath: "key" });
      const texts = d.createObjectStore(TEXT);
      if (!d.objectStoreNames.contains(OLD)) return;
      // The old store is left as it was. "unreadable" is a design a past version could not open.
      for (const from of ["unreadable", "current"]) {
        const old = tx.objectStore(OLD).get(from);
        old.onsuccess = () => {
          const record = old.result as { text: string; savedAt?: number } | undefined;
          if (!record?.text) return;
          const key = newId("d_");
          info.put({ key, name: nameIn(record.text), savedAt: record.savedAt ?? Date.now(), rev: newId() } satisfies DesignInfo);
          texts.put(record.text, key);
        };
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function nameIn(text: string): string {
  try {
    return String((JSON.parse(text) as { name?: unknown }).name || "Untitled");
  } catch {
    return "Untitled";
  }
}

/** One transaction over both stores. Resolves when it is safely written. */
async function use<T>(mode: IDBTransactionMode, work: (info: IDBObjectStore, texts: IDBObjectStore) => Promise<T>): Promise<T> {
  const d = await open();
  try {
    const tx = d.transaction([INFO, TEXT], mode);
    const finished = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("The browser could not keep this design."));
    });
    const [value] = await Promise.all([work(tx.objectStore(INFO), tx.objectStore(TEXT)), finished]);
    return value;
  } finally {
    d.close();
  }
}

/** Newest first. */
export async function listDesigns(): Promise<DesignInfo[]> {
  const all = await use("readonly", (info) => done(info.getAll() as IDBRequest<DesignInfo[]>));
  return all.sort((a, b) => b.savedAt - a.savedAt);
}

export async function readDesign(key: string): Promise<{ doc: ViewportDocument; slot: Slot } | null> {
  const [info, text] = await use("readonly", (i, t) => Promise.all([done(i.get(key) as IDBRequest<DesignInfo | undefined>), done(t.get(key) as IDBRequest<string | undefined>)]));
  if (!info || text === undefined) return null;
  return { doc: parseDocument(text), slot: { key, rev: info.rev, text } };
}

/**
 * Keep the design. When another tab has saved the same one since, neither
 * replaces the other: this one moves to a place of its own, and "moved" says so.
 */
export async function keepDesign(slot: Slot, doc: ViewportDocument): Promise<"kept" | "moved"> {
  const text = serializeDocument(doc);
  if (text === slot.text) return "kept";
  const rev = newId();
  const key = await use("readwrite", async (info, texts) => {
    const stored = await done(info.get(slot.key) as IDBRequest<DesignInfo | undefined>);
    const clash = !!stored && stored.rev !== slot.rev;
    const to = clash ? newId("d_") : slot.key;
    info.put({ key: to, name: doc.name, savedAt: Date.now(), rev, picture: clash ? undefined : stored?.picture } satisfies DesignInfo);
    texts.put(text, to);
    return to;
  });
  const moved = key !== slot.key;
  Object.assign(slot, { key, rev, text });
  rememberDesign(key);
  return moved ? "moved" : "kept";
}

export const setPicture = (key: string, picture: Blob) =>
  use("readwrite", async (info) => {
    const stored = await done(info.get(key) as IDBRequest<DesignInfo | undefined>);
    if (stored) info.put({ ...stored, picture });
  });

/** With `rev`, only when nobody has saved it since. */
export const deleteDesign = (key: string, rev?: string | null) =>
  use("readwrite", async (info, texts) => {
    const stored = await done(info.get(key) as IDBRequest<DesignInfo | undefined>);
    if (!stored || (rev !== undefined && stored.rev !== rev)) return;
    info.delete(key);
    texts.delete(key);
  });

/** A copy counts as another design, so publishing it does not replace the original's page. */
export async function duplicateDesign(key: string): Promise<void> {
  const found = await readDesign(key);
  if (!found) return;
  const slot = newSlot();
  await keepDesignQuietly(slot, { ...found.doc, id: newId("doc_"), name: `${found.doc.name} copy` });
  const picture = (await listDesigns()).find((d) => d.key === key)?.picture;
  if (picture) await setPicture(slot.key, picture);
}
async function keepDesignQuietly(slot: Slot, doc: ViewportDocument) {
  const last = lastDesigns();
  await keepDesign(slot, doc);
  if (last[0]) rememberDesign(last[0]);
}

/** The place that already holds exactly this design, such as a file opened again. */
export async function sameDesign(doc: ViewportDocument): Promise<Slot | null> {
  const text = serializeDocument(doc);
  for (const { key, rev, name } of await listDesigns()) {
    if (name !== doc.name) continue;
    if ((await use("readonly", (_, texts) => done(texts.get(key) as IDBRequest<string | undefined>))) === text) return { key, rev, text };
  }
  return null;
}

/** This tab comes back to the design it had open; a new tab to the one used last. */
export function rememberDesign(key: string) {
  sessionStorage.setItem(LAST, key);
  localStorage.setItem(LAST, key);
}
const lastDesigns = () => [sessionStorage.getItem(LAST), localStorage.getItem(LAST)].filter((k) => k !== null);

/** The design to open with, or null on a first visit. One that cannot be read never blocks the app, and stays kept. */
export async function lastDesign(): Promise<{ doc: ViewportDocument; slot: Slot } | null> {
  try {
    const keys = new Set([...lastDesigns(), ...(await listDesigns()).map((d) => d.key)]);
    for (const key of keys) {
      const found = await readDesign(key).catch(() => null);
      if (found) return found;
    }
  } catch {
    // A browser that keeps nothing still gets an editor.
  }
  return null;
}
