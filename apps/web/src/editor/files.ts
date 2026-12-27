import { parseDocument, serializeDocument, type ViewportDocument } from "@viewport/engine";

/**
 * Local-first file handling.
 *
 * Chromium browsers: real files on disk through the File System Access API,
 * so the CLI and MCP server can read exactly what the designer saved.
 * Other browsers: download / upload, plus an automatic working copy in
 * IndexedDB so nothing is lost on reload.
 */

const PICKER = { types: [{ description: "Viewport document", accept: { "application/json": [".viewport"] } }], excludeAcceptAllOption: false };

export interface FsHandle {
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
  queryPermission?(o: { mode: "readwrite" }): Promise<PermissionState>;
  requestPermission?(o: { mode: "readwrite" }): Promise<PermissionState>;
}
type PickerWindow = Window & {
  showOpenFilePicker?: (o: unknown) => Promise<FsHandle[]>;
  showSaveFilePicker?: (o: unknown) => Promise<FsHandle>;
};

export const supportsFileSystem = typeof window !== "undefined" && "showSaveFilePicker" in window;

export interface OpenResult {
  doc: ViewportDocument;
  handle: FsHandle | null;
  name: string;
}

export async function openDocumentFile(): Promise<OpenResult | null> {
  const w = window as PickerWindow;
  if (w.showOpenFilePicker) {
    try {
      const [handle] = await w.showOpenFilePicker(PICKER);
      if (!handle) return null;
      const file = await handle.getFile();
      seen.set(handle, file.lastModified);
      return { doc: parseDocument(await file.text()), handle, name: file.name };
    } catch (e) {
      if ((e as DOMException).name === "AbortError") return null;
      throw e;
    }
  }
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".viewport,application/json";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      try {
        resolve({ doc: parseDocument(await file.text()), handle: null, name: file.name });
      } catch (e) {
        reject(e);
      }
    };
    input.click();
  });
}

/** Save to the existing handle, or ask for a location. Returns the handle used (null when downloaded). */
export async function saveDocumentFile(doc: ViewportDocument, handle: FsHandle | null, saveAs = false): Promise<FsHandle | null | "cancelled"> {
  const text = serializeDocument(doc);
  const w = window as PickerWindow;
  if (w.showSaveFilePicker) {
    try {
      let h = handle;
      if (!h || saveAs) h = await w.showSaveFilePicker({ ...PICKER, suggestedName: `${safeName(doc.name)}.viewport` });
      // A plain save must not undo someone else's work either; saving a copy is always possible.
      if (h === handle && !saveAs && seen.has(h) && (await h.getFile()).lastModified !== seen.get(h)) throw new ChangedElsewhere(h.name);
      if (h.queryPermission && (await h.queryPermission({ mode: "readwrite" })) !== "granted") await h.requestPermission?.({ mode: "readwrite" });
      // The browser writes to a temporary file and swaps it in on close(), so a crash mid-save keeps the old file.
      const writable = await h.createWritable();
      await writable.write(text);
      await writable.close();
      await stamp(h);
      return h;
    } catch (e) {
      if ((e as DOMException).name === "AbortError") return "cancelled";
      throw e;
    }
  }
  downloadBlob(new Blob([text], { type: "application/json" }), `${safeName(doc.name)}.viewport`);
  return null;
}

/** When each file was last read or written by this app. */
const seen = new WeakMap<FsHandle, number>();
/** Failing to note the time must never turn a write that worked into a failed save. */
const stamp = async (handle: FsHandle) => {
  try {
    seen.set(handle, (await handle.getFile()).lastModified);
  } catch {
    seen.delete(handle);
  }
};

export class ChangedElsewhere extends Error {
  constructor(name: string) {
    super(`${name} was changed outside Viewport, so it was not overwritten. Open it again to see those changes, or use More, Save a copy, to keep yours too.`);
  }
}

/** Write to a file the person already chose. False when the browser needs them to allow it again. */
export async function autosaveToHandle(doc: ViewportDocument, handle: FsHandle): Promise<boolean> {
  if (handle.queryPermission && (await handle.queryPermission({ mode: "readwrite" })) !== "granted") return false;
  const before = seen.get(handle);
  if (before !== undefined && (await handle.getFile()).lastModified !== before) throw new ChangedElsewhere(handle.name);
  const writable = await handle.createWritable();
  await writable.write(serializeDocument(doc));
  await writable.close();
  await stamp(handle);
  return true;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function safeName(name: string) {
  return name.replace(/[\\/:*?"<>|]+/g, "-").trim() || "Untitled";
}

// ---------- working copy (IndexedDB)

const DB = "viewport";
const STORE = "working-copy";

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveWorkingCopy(doc: ViewportDocument, fileName: string | null) {
  const d = await db();
  await new Promise<void>((resolve, reject) => {
    const tx = d.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put({ text: serializeDocument(doc), fileName, savedAt: Date.now() }, "current");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  d.close();
}

export async function loadWorkingCopy(): Promise<{ doc: ViewportDocument; fileName: string | null } | null> {
  let unreadable: unknown;
  try {
    const d = await db();
    const rec = await new Promise<{ text: string; fileName: string | null } | undefined>((resolve, reject) => {
      const req = d.transaction(STORE).objectStore(STORE).get("current");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    d.close();
    if (!rec) return null;
    unreadable = rec;
    return { doc: parseDocument(rec.text), fileName: rec.fileName };
  } catch {
    // A corrupt or newer working copy must never block the app from starting,
    // but the next autosave would write over it, so it is set aside first.
    if (unreadable) await keepAside(unreadable).catch(() => undefined);
    return null;
  }
}

async function keepAside(record: unknown) {
  const d = await db();
  await new Promise<void>((resolve, reject) => {
    const tx = d.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(record, "unreadable");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  d.close();
}

/** Ask the browser not to evict local data under storage pressure. */
export function requestPersistentStorage() {
  navigator.storage?.persist?.().catch(() => undefined);
}
