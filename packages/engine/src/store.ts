import type { NodeId, ViewportDocument } from "./model";
import { syncOps, withOverrides } from "./instances";
import { LayoutEngine } from "./layout";
import { applyOps, OpError, type Op } from "./ops";
import { estimateMeasurer, type TextMeasurer } from "./text";

export interface HistoryEntry {
  label: string;
  ops: Op[];
  inverse: Op[];
  mergeKey?: string;
  at: number;
}

export interface ChangeEvent {
  /** Ids of nodes created, updated, moved or deleted. */
  nodeIds: Set<NodeId>;
  source: "transact" | "undo" | "redo" | "replace";
  label: string;
  /** Set when nothing happened but new layers arriving, in the order they were made. */
  added?: NodeId[];
}

export interface TransactOptions {
  /**
   * Consecutive transactions with the same key are merged into one undo step
   * (for example every pointermove of one drag). Use a fresh key per gesture.
   */
  mergeKey?: string;
  /** Skip the undo stack (for example, applying a remote change). */
  skipHistory?: boolean;
}

export interface TransactResult {
  ops: Op[];
  inverse: Op[];
  changed: Set<NodeId>;
}

function touchedIds(ops: Op[]): Set<NodeId> {
  const out = new Set<NodeId>();
  for (const op of ops) {
    if (op.op === "create") {
      out.add(op.node.id);
      if (op.node.parentId) out.add(op.node.parentId);
    } else if (op.op === "delete" || op.op === "update") out.add(op.id);
    else if (op.op === "move") {
      out.add(op.id);
      out.add(op.parentId);
    }
  }
  return out;
}

/**
 * The single owner of a live document. All clients (web UI, CLI, MCP) mutate
 * through transact(), which validates, applies atomically, runs auto layout,
 * records undo history and notifies subscribers.
 */
export class DocumentStore {
  private _doc: ViewportDocument;
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private listeners = new Set<(e: ChangeEvent) => void>();
  private _version = 0;
  measurer: TextMeasurer;
  historyLimit = 500;

  constructor(doc: ViewportDocument, measurer: TextMeasurer = estimateMeasurer) {
    this._doc = doc;
    this.measurer = measurer;
  }

  get doc(): Readonly<ViewportDocument> {
    return this._doc;
  }
  /** Increments on every change; cheap cache key for derived data. */
  get version(): number {
    return this._version;
  }
  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }
  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }
  get undoLabel(): string | undefined {
    return this.undoStack.at(-1)?.label;
  }
  get redoLabel(): string | undefined {
    return this.redoStack.at(-1)?.label;
  }

  subscribe(fn: (e: ChangeEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: ChangeEvent) {
    this._version++;
    for (const fn of this.listeners) fn(e);
  }

  /** Apply ops plus the layout they cause, atomically. Returns ops actually applied. */
  private applyWithLayout(ops: Op[]): TransactResult {
    // Old parents of deleted/moved nodes need relayout too; read them before applying.
    const oldParents: NodeId[] = [];
    for (const op of ops) {
      if (op.op === "delete" || op.op === "move") {
        const p = this._doc.nodes[op.id]?.parentId;
        if (p) oldParents.push(p);
      }
    }
    const inverse = applyOps(this._doc, ops);
    const changed = touchedIds(ops);
    for (const p of oldParents) changed.add(p);
    let layoutOps: Op[] = [];
    try {
      const patches = new LayoutEngine(this._doc, this.measurer).run(changed);
      layoutOps = [...patches].map(([id, set]) => ({ op: "update" as const, id, set }));
      const layoutInverse = layoutOps.length ? applyOps(this._doc, layoutOps) : [];
      for (const op of layoutOps) changed.add((op as { id: NodeId }).id);
      return { ops: [...ops, ...layoutOps], inverse: [...layoutInverse, ...inverse], changed };
    } catch (err) {
      applyOps(this._doc, inverse);
      throw err;
    }
  }

  /** Apply ops, then bring the copies of any reusable component up to date, all as one change. */
  private applyAll(ops: Op[]): TransactResult {
    const result = this.applyWithLayout(withOverrides(this._doc, ops));
    try {
      // Components can hold copies of other components, so this repeats until nothing is left to do.
      let changed = result.changed;
      for (let depth = 0; depth < 5; depth++) {
        const sync = syncOps(this._doc, changed);
        if (!sync.length) break;
        const next = this.applyWithLayout(sync);
        result.ops = [...result.ops, ...next.ops];
        result.inverse = [...next.inverse, ...result.inverse];
        changed = next.changed;
        for (const id of changed) result.changed.add(id);
      }
    } catch (err) {
      applyOps(this._doc, result.inverse);
      throw err;
    }
    return result;
  }

  /** Validate and apply a set of ops as one undoable step. Throws OpError and changes nothing on failure. */
  transact(label: string, ops: Op[], opts: TransactOptions = {}): TransactResult {
    if (!ops.length) return { ops: [], inverse: [], changed: new Set() };
    const result = this.applyAll(ops);
    this._doc.updatedAt = new Date().toISOString();
    if (!opts.skipHistory) {
      const top = this.undoStack.at(-1);
      if (opts.mergeKey && top && top.mergeKey === opts.mergeKey) {
        top.ops = [...top.ops, ...result.ops];
        top.inverse = [...result.inverse, ...top.inverse];
        top.at = Date.now();
      } else {
        this.undoStack.push({ label, ops: result.ops, inverse: result.inverse, mergeKey: opts.mergeKey, at: Date.now() });
        if (this.undoStack.length > this.historyLimit) this.undoStack.shift();
      }
      this.redoStack = [];
    }
    const added = result.ops.flatMap((o) => (o.op === "create" ? [o.node.id] : []));
    this.emit({ nodeIds: result.changed, source: "transact", label, ...(added.length === result.ops.length && { added }) });
    return result;
  }

  /**
   * Dry run: apply ops to a copy and report the result without touching the
   * live document. Used for agent previews and validation.
   */
  preview(ops: Op[]): { ok: true; doc: ViewportDocument; changed: Set<NodeId> } | { ok: false; error: OpError } {
    const copy = structuredClone(this._doc);
    const scratch = new DocumentStore(copy, this.measurer);
    try {
      const r = scratch.applyAll(ops);
      return { ok: true, doc: copy, changed: r.changed };
    } catch (err) {
      return { ok: false, error: err instanceof OpError ? err : new OpError(String(err)) };
    }
  }

  undo(): boolean {
    const entry = this.undoStack.pop();
    if (!entry) return false;
    applyOps(this._doc, entry.inverse);
    this.redoStack.push(entry);
    this.emit({ nodeIds: touchedIds([...entry.ops, ...entry.inverse]), source: "undo", label: entry.label });
    return true;
  }

  redo(): boolean {
    const entry = this.redoStack.pop();
    if (!entry) return false;
    applyOps(this._doc, entry.ops);
    this.undoStack.push(entry);
    this.emit({ nodeIds: touchedIds(entry.ops), source: "redo", label: entry.label });
    return true;
  }

  /** End the current merge window so the next transaction starts a new undo step. */
  breakMerge() {
    const top = this.undoStack.at(-1);
    if (top) top.mergeKey = undefined;
  }

  /** Replace the whole document (open file). Clears history. */
  replace(doc: ViewportDocument) {
    this._doc = doc;
    this.undoStack = [];
    this.redoStack = [];
    this.emit({ nodeIds: new Set(Object.keys(doc.nodes)), source: "replace", label: "Open document" });
  }

  /** Re-run layout on every auto layout frame and text node (after fonts load, for example). Not undoable. */
  relayoutAll() {
    const ids = Object.values(this._doc.nodes)
      .filter((n) => (n.type === "frame" && n.layout) || n.type === "text")
      .map((n) => n.id);
    const patches = new LayoutEngine(this._doc, this.measurer).run(ids);
    if (!patches.size) return;
    const ops: Op[] = [...patches].map(([id, set]) => ({ op: "update", id, set }));
    applyOps(this._doc, ops);
    this.emit({ nodeIds: new Set(patches.keys()), source: "transact", label: "Relayout" });
  }
}
