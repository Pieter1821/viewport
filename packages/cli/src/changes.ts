import { statSync } from "node:fs";
import { DocumentStore, validateDocument, type Op, type TransactOptions, type TransactResult, type ViewportDocument } from "@viewport/engine";
import { readDocumentFile, saveDocumentFile, type DocumentSource } from "./files";

/** Keeps what it was asked to do, to send it on, and how to take it back. */
class Recorder extends DocumentStore {
  sent: Op[] = [];
  back: Op[] = [];
  override transact(label: string, ops: Op[], opts?: TransactOptions): TransactResult {
    // Copied first: applying them puts these very objects in the document, where they go on changing.
    const asked = structuredClone(ops);
    const r = super.transact(label, ops, opts);
    this.sent.push(...asked);
    this.back = [...r.inverse, ...this.back];
    return r;
  }
}

interface Change {
  label: string;
  at: string;
  /** Missing when it can only be undone in the editor. */
  back?: Op[];
}
interface Past {
  changes: Change[];
  /** What the design looked like, in a word, after the last of them. Anything else means somebody changed it since. */
  stamp: string;
  checkpoints: Map<string, number>;
}
const MOST = 200;
const LIVE = "live";

/** Every change an agent makes goes through here: to a file, or to the design open in the editor. */
export class Changes {
  private pasts = new Map<string, Past>();
  private readonly source: DocumentSource;
  constructor(source: DocumentSource) {
    this.source = source;
  }

  private past(key: string): Past {
    let p = this.pasts.get(key);
    if (!p) this.pasts.set(key, (p = { changes: [], stamp: "", checkpoints: new Map() }));
    return p;
  }
  private keyOf(ref?: string) {
    return this.source.isLive(ref) ? LIVE : this.source.pathOf(ref);
  }

  /** Make one change, whole or not at all. */
  async edit<T>(ref: string | undefined, label: string, change: (store: DocumentStore) => T, undoing = false): Promise<T> {
    const key = this.keyOf(ref);
    const done = (store: Recorder, stamp: string) => {
      const past = this.past(key);
      past.stamp = stamp;
      if (undoing) return;
      past.changes.push({ label, at: new Date().toISOString(), back: store.back });
      if (past.changes.length > MOST) {
        past.changes.shift();
        for (const [name, n] of past.checkpoints) n ? past.checkpoints.set(name, n - 1) : past.checkpoints.delete(name);
      }
    };
    const check = (store: Recorder) => {
      const issue = validateDocument(store.doc)[0];
      if (issue) throw new Error(`That would break the document: ${issue.message}`);
    };
    if (key !== LIVE) {
      const store = new Recorder(readDocumentFile(key));
      const result = change(store);
      if (store.sent.length) {
        check(store);
        saveDocumentFile(key, store.doc as ViewportDocument);
        done(store, stampOf(key));
      }
      return result;
    }
    const live = this.source.live!;
    // The person may be working too. When the design moved on meanwhile, the change is worked out again on the new one.
    for (let tries = 0; tries < 5; tries++) {
      const { doc, version } = await live.document();
      live.forget();
      const store = new Recorder(doc);
      const result = change(store);
      if (!store.sent.length) return result;
      check(store);
      // A deletion waits for the person to say yes.
      const r = await live.request<{ conflict?: true; version: number }>("apply", { label, ops: store.sent, version }, 120_000);
      if (r.conflict) continue;
      done(store, `${doc.id}/${r.version}`);
      return result;
    }
    throw new Error("The design is being changed in the editor right now. Try again in a moment.");
  }

  /** Something the editor does by itself, such as playing a recipe. */
  note(ref: string | undefined, label: string) {
    this.past(this.keyOf(ref)).changes.push({ label, at: new Date().toISOString() });
  }

  list(ref?: string) {
    const past = this.past(this.keyOf(ref));
    return { changes: past.changes.map(({ label, at, back }, i) => ({ number: i + 1, label, at, canUndo: !!back })), checkpoints: [...past.checkpoints].map(([name, after]) => ({ name, afterChange: after })) };
  }
  checkpoint(ref: string | undefined, name: string) {
    const past = this.past(this.keyOf(ref));
    past.checkpoints.set(name, past.changes.length);
    return { checkpoint: name, afterChange: past.changes.length };
  }
  async restore(ref: string | undefined, name: string) {
    const past = this.past(this.keyOf(ref));
    const to = past.checkpoints.get(name);
    if (to === undefined) throw new Error(`There is no checkpoint "${name}". Use list_changes to see them.`);
    return past.changes.length > to ? this.undo(ref, past.changes.length - to) : { undone: [] };
  }

  async undo(ref: string | undefined, steps: number) {
    const key = this.keyOf(ref);
    const past = this.past(key);
    const going = past.changes.slice(-steps);
    if (!going.length) throw new Error("There is nothing to undo. Only changes made here since the server started can be undone.");
    const stuck = going.find((c) => !c.back);
    if (stuck) throw new Error(`"${stuck.label}" was done by the editor: undo it there, or use control_drawing with "remove".`);
    const now = key === LIVE ? await this.source.live!.document().then(({ doc, version }) => `${doc.id}/${version}`) : stampOf(key);
    if (now !== past.stamp) throw new Error("Somebody else has changed the design since, so undoing could spoil their work. Nothing was undone.");
    const ops = going.toReversed().flatMap((c) => c.back!);
    await this.edit(ref, `Undo: ${going.map((c) => c.label).join(", ").slice(0, 120)}`, (store) => store.transact("Undo", ops), true);
    past.changes.length -= going.length;
    for (const [name, n] of past.checkpoints) if (n > past.changes.length) past.checkpoints.delete(name);
    return { undone: going.map((c) => c.label) };
  }
}

const stampOf = (path: string) => {
  const s = statSync(path);
  return `${s.mtimeMs}/${s.size}`;
};
