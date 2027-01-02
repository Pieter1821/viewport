import {
  createNode,
  DocumentStore,
  newId,
  subtreeIds,
  buildOps,
  iconSvg,
  newId as newAssetId,
  type Asset,
  type AssetCredit,
  type IconArt,
  copiesOf,
  copyOf,
  copyOps,
  detachOps,
  resetOps,
  isAnimated,
  type Animation,
  publishableFrames,
  type Link,
  unionRects,
  restyle,
  behaviourOps,
  withState,
  stateOps,
  remapInteractive,
  type Interaction,
  copyLayers,
  pasteOps,
  fitOps,
  versionOps,
  BREAKPOINTS,
  type Breakpoint,
  type Clip,
  ungroupOps,
  INSERTABLES,
  worldBounds,
  worldMatrix,
  invert,
  apply,
  type NodeId,
  type NodePatch,
  type NodeType,
  type Op,
  type Rect,
  type ViewportDocument,
  type ViewportNode,
  sampleOps,
  BRUSHES,
  eraseOutline,
  mirrorOutline,
  strokeOutline,
  type BrushKind,
  type BrushStroke,
  nearestOnPath,
  outlineOf,
  parsePath,
  pathBounds,
  pathPatch,
  removePoint,
  transformPath,
  writePath,
  type Paint,
  type PathPoint,
  type Subpath,
  type Scene,
} from "@viewport/engine";
import { brandLogo, componentOf, logoHeight, logoOps, pictureOps, readModel, readPicture, variantOps } from "./parts";
import { fetchIcon } from "../icons/iconify";
import { keepBrush, loadBrush, type BrushSettings } from "./brush";

/** Where a layer stands in the stack of its page, counted from the bottom. */
function order(doc: Readonly<ViewportDocument>, id: NodeId): number {
  let top = id;
  while (doc.nodes[doc.nodes[top]!.parentId!]?.parentId) top = doc.nodes[top]!.parentId!;
  return subtreeIds(doc as ViewportDocument, doc.nodes[top]!.parentId!).indexOf(id);
}

/** An icon as a document asset. A colour change makes a new one, so undo works. */
function iconAsset(art: IconArt, color: string, credit: AssetCredit): Asset {
  const svg = iconSvg(art, color);
  const [, width, height] = /width="(\d+)" height="(\d+)"/.exec(svg)!;
  return { id: newAssetId("a_"), name: `${credit.name}.svg`, mime: "image/svg+xml", width: Number(width), height: Number(height), data: btoa(String.fromCharCode(...new TextEncoder().encode(svg))), credit, icon: { body: art.body, width: art.width, height: art.height, color } };
}

export type Tool = "move" | "hand" | "pen" | "brush" | "frame" | "rectangle" | "ellipse" | "text";
export type Mode = "design" | "dev" | "prototype";

export interface Camera {
  /** Screen = (page - offset) * zoom. offset is the page point at the top-left of the view. */
  x: number;
  y: number;
  zoom: number;
}

export interface EditorState {
  pageId: NodeId;
  selection: NodeId[];
  hover: NodeId | null;
  tool: Tool;
  mode: Mode;
  /** Animations being previewed on the canvas. */
  playing: { ids: NodeId[]; start: number } | null;
  camera: Camera;
  editingTextId: NodeId | null;
  /** Show the canvas as visitors see it in dark mode. */
  dark: boolean;
  /** The element whose state is being looked at and edited, instead of the default. */
  editingState: { id: NodeId; name: string } | null;
  marquee: Rect | null;
  /** The line being drawn with the pen, in page points. */
  pen: PathPoint[] | null;
  /** What the brush draws with. */
  brush: BrushSettings;
  /** The drawn shape whose points are being moved, and the point picked out. */
  editingPath: { id: NodeId; point: { sub: number; index: number } | null } | null;
}

export type Combination = "union" | "subtract" | "intersect" | "exclude";
const COMBINE_LABELS: Record<Combination, string> = { union: "Join shapes", subtract: "Cut out shapes", intersect: "Keep the overlap", exclude: "Leave out the overlap" };
/** Layers with an outline of their own. */
export const hasOutline = (n: ViewportNode) => n.type === "rectangle" || n.type === "ellipse" || n.type === "vector";
const INK: Paint = { type: "solid", color: { r: 0.1, g: 0.1, b: 0.12, a: 1 } };

type Listener = () => void;

export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 64;

/**
 * Editor state and commands. The document lives in the engine store; this
 * class only adds UI state (selection, tool, camera) and user-level commands
 * built from engine ops. React subscribes; the canvas redraws on change.
 */
/** Kept outside the editor, so layers can be pasted into another document. */
let clipboard: Clip | null = null;
let copiedLook: Partial<ViewportNode> | null = null;
const LOOK = ["fills", "strokes", "effects", "cornerRadius", "opacity", "textStyle"] as const;

/** Ready-made sizes for a new screen or card. */
export const PRESETS = [
  { id: "phone", label: "Phone", width: 390, height: 844 },
  { id: "tablet", label: "Tablet", width: 834, height: 1194 },
  { id: "desktop", label: "Desktop", width: 1440, height: 1024 },
  { id: "phoneCard", label: "Phone card", width: 358, height: 0 },
  { id: "tabletCard", label: "Tablet card", width: 394, height: 0 },
] as const;
export type PresetId = (typeof PRESETS)[number]["id"];

export class Editor {
  readonly store: DocumentStore;
  private _state: EditorState;
  private listeners = new Set<Listener>();
  /** Listeners that skip camera, hover and marquee changes (panels). */
  private uiListeners = new Set<Listener>();
  /** Bumps on any document or editor change. */
  revision = 0;

  constructor(store: DocumentStore) {
    this.store = store;
    this._state = {
      pageId: store.doc.pageIds[0]!,
      selection: [],
      hover: null,
      tool: "move",
      mode: "design",
      playing: null,
      camera: { x: -80, y: -80, zoom: 1 },
      editingTextId: null,
      dark: false,
      editingState: null,
      marquee: null,
      pen: null,
      brush: loadBrush(),
      editingPath: null,
    };
    store.subscribe((e) => {
      // Drop selection of deleted nodes and fix the page if it disappeared.
      const doc = store.doc;
      const sel = this._state.selection.filter((id) => doc.nodes[id]);
      const pageId = doc.nodes[this._state.pageId] ? this._state.pageId : doc.pageIds[0]!;
      if (e.source === "replace") this._state = { ...this._state, pageId: doc.pageIds[0]!, selection: [], hover: null, editingTextId: null };
      else if (sel.length !== this._state.selection.length || pageId !== this._state.pageId) this._state = { ...this._state, selection: sel, pageId };
      const editing = this._state.editingState;
      if (this._state.editingPath && !doc.nodes[this._state.editingPath.id]) this._state = { ...this._state, editingPath: null };
      if (editing && !doc.nodes[editing.id]?.states?.some((s) => s.name === editing.name)) this._state = { ...this._state, editingState: null };
      this.notify();
    });
  }

  get state(): EditorState {
    return this._state;
  }
  /** What is on screen: the saved document, or how it looks in the state being edited. */
  get doc(): Readonly<ViewportDocument> {
    const s = this._state?.editingState;
    if (!s) return this.store.doc;
    const key = `${s.id}|${s.name}|${this.store.version}`;
    if (this.view?.key !== key) this.view = { key, doc: withState(this.store.doc, s.id, s.name, this.store.measurer) };
    return this.view.doc;
  }
  private view: { key: string; doc: ViewportDocument } | null = null;

  // ---------- dark mode

  /** Choose the dark partner of a colour; null goes back to the automatic one. */
  setDarkColour(key: string, hex: string | null) {
    const colours = { ...this.store.doc.darkColours };
    if (hex) colours[key] = hex;
    else delete colours[key];
    this.store.transact("Dark colour", [{ op: "setDarkColours", colours }], { mergeKey: `dark-${key}` });
  }

  /** A different picture for dark mode, such as a light version of a logo; null removes it. */
  async setDarkPicture(id: NodeId, file: File | null) {
    const asset = file ? await readPicture(file, { trim: true }) : null;
    // A logo is the same everywhere, so every copy of it gets the dark one.
    const same = Object.values(this.store.doc.nodes).filter((n) => n.assetId === this.store.doc.nodes[id]!.assetId);
    this.store.transact("Dark mode picture", [...(asset ? [{ op: "putAsset" as const, asset }] : []), ...same.map((n) => ({ op: "update" as const, id: n.id, set: { darkAssetId: asset?.id } }))]);
  }

  // ---------- states

  addState(id: NodeId, name: string) {
    const states = this.store.doc.nodes[id]!.states ?? [];
    if (!states.some((s) => s.name === name)) this.store.transact(`Add ${name} state`, [{ op: "update", id, set: { states: [...states, { name, changes: {} }] } }]);
    this.editState(id, name);
  }

  removeState(id: NodeId, name: string) {
    const n = this.store.doc.nodes[id]!;
    this.editState(null);
    this.store.transact(`Remove ${name} state`, [{ op: "update", id, set: { states: n.states!.filter((s) => s.name !== name), interactions: n.interactions?.filter((i) => i.from !== name && !(i.target === id && i.state === name)) } }]);
  }

  /** Look at an element in one of its states; null or "" goes back to the default. */
  editState(id: NodeId | null, name = "") {
    this.set({ editingState: id && name ? { id, name } : null, ...(id ? { selection: [id] } : {}), editingTextId: null });
  }

  setInteractions(id: NodeId, interactions: Interaction[]) {
    this.store.transact("Change interaction", [{ op: "update", id, set: { interactions } }], { mergeKey: `interaction-${id}` });
  }

  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  subscribeUi(fn: Listener): () => void {
    this.uiListeners.add(fn);
    return () => this.uiListeners.delete(fn);
  }
  /** Bumps only for changes panels care about (not camera, hover or marquee). */
  uiRevision = 0;
  private notify(viewOnly = false) {
    this.revision++;
    if (!viewOnly) {
      this.uiRevision++;
      for (const fn of this.uiListeners) fn();
    }
    for (const fn of this.listeners) fn();
  }
  set(patch: Partial<EditorState>) {
    // Picking something outside the element, or leaving Design, goes back to the default.
    const editing = this._state.editingState;
    if (editing && patch.editingState === undefined) {
      const inside = (id: NodeId) => subtreeIds(this.store.doc as ViewportDocument, editing.id).includes(id);
      const left = (patch.selection && !patch.selection.every(inside)) || (patch.mode && patch.mode !== "design") || (patch.pageId && patch.pageId !== this._state.pageId);
      if (left) patch = { ...patch, editingState: null };
    }
    // Leaving the pen keeps what was drawn; picking something else ends the editing of points.
    if (this._state.pen && ((patch.tool && patch.tool !== "pen") || (patch.mode && patch.mode !== "design") || patch.pageId)) this.finishPen();
    if (this._state.tool === "brush" && ((patch.tool && patch.tool !== "brush") || (patch.mode && patch.mode !== "design") || patch.pageId)) this.finishDrawing();
    if (patch.tool === "brush" && this._state.tool !== "brush") patch = { selection: [], hover: null, ...patch };
    const path = this._state.editingPath;
    if (path && patch.editingPath === undefined && ((patch.selection && !(patch.selection.length === 1 && patch.selection[0] === path.id)) || (patch.tool && patch.tool !== "move") || (patch.mode && patch.mode !== "design"))) patch = { ...patch, editingPath: null };
    const prevEditing = this._state.editingTextId;
    this._state = { ...this._state, ...patch };
    // Leaving text editing removes a text layer that was left empty.
    if (prevEditing && this._state.editingTextId !== prevEditing) {
      const n = this.store.doc.nodes[prevEditing];
      this.store.breakMerge();
      if (n && n.type === "text" && !(n.characters ?? "").trim()) {
        this.store.transact("Remove empty text", [{ op: "delete", id: prevEditing }]);
        return;
      }
    }
    const keys = Object.keys(patch);
    this.notify(keys.length > 0 && keys.every((k) => k === "camera" || k === "hover" || k === "marquee"));
  }

  // ---------- camera

  screenToPage(sx: number, sy: number) {
    const c = this._state.camera;
    return { x: sx / c.zoom + c.x, y: sy / c.zoom + c.y };
  }
  pageToScreen(px: number, py: number) {
    const c = this._state.camera;
    return { x: (px - c.x) * c.zoom, y: (py - c.y) * c.zoom };
  }
  zoomAt(sx: number, sy: number, factor: number) {
    const c = this._state.camera;
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, c.zoom * factor));
    const p = this.screenToPage(sx, sy);
    this.set({ camera: { zoom, x: p.x - sx / zoom, y: p.y - sy / zoom } });
  }
  panBy(dx: number, dy: number) {
    const c = this._state.camera;
    this.set({ camera: { ...c, x: c.x - dx / c.zoom, y: c.y - dy / c.zoom } });
  }
  /** The size of the canvas, so that a layer can be brought into view from anywhere. */
  canvasSize = { w: 1200, h: 800 };

  /** Select a layer and move the view to it, so that what is added next goes there. */
  reveal(id: NodeId) {
    this.select([id]);
    this.zoomToFit(this.canvasSize.w, this.canvasSize.h, [id]);
  }

  zoomToFit(viewW: number, viewH: number, ids?: NodeId[]) {
    const page = this.doc.nodes[this._state.pageId]!;
    const targets = ids?.length ? ids : page.children;
    if (!targets.length) return this.set({ camera: { x: -viewW / 2, y: -viewH / 2, zoom: 1 } });
    const rects = targets.map((id) => worldBounds(this.doc, id));
    const minX = Math.min(...rects.map((r) => r.x));
    const minY = Math.min(...rects.map((r) => r.y));
    const maxX = Math.max(...rects.map((r) => r.x + r.width));
    const maxY = Math.max(...rects.map((r) => r.y + r.height));
    // A phone has no room to spare, and one screen fills its width even when it then runs off the bottom.
    const narrow = viewW < 600;
    const pad = narrow ? 12 : 64;
    const wide = (viewW - pad * 2) / Math.max(1, maxX - minX);
    const tall = (viewH - pad * 2) / Math.max(1, maxY - minY);
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min(wide, narrow && ids?.length === 1 ? wide : tall, 4)));
    // Something taller than the view is shown from its top, clear of the label above it.
    const y = (maxY - minY) * zoom > viewH ? minY - 40 / zoom : (minY + maxY) / 2 - viewH / 2 / zoom;
    this.set({ camera: { zoom, x: (minX + maxX) / 2 - viewW / 2 / zoom, y } });
  }

  // ---------- selection

  select(ids: NodeId[]) {
    this.set({ selection: ids, editingTextId: null });
  }
  toggleSelect(id: NodeId) {
    const s = this._state.selection;
    this.select(s.includes(id) ? s.filter((x) => x !== id) : [...s, id]);
  }
  selectedNodes(): ViewportNode[] {
    return this._state.selection.map((id) => this.doc.nodes[id]!).filter(Boolean);
  }

  // ---------- document commands

  transact(label: string, ops: Op[], mergeKey?: string) {
    const s = this._state.editingState;
    return this.store.transact(label, s ? stateOps(this.store.doc, s.id, s.name, ops) : ops, { mergeKey });
  }

  updateNodes(label: string, ids: NodeId[], patch: NodePatch | ((n: ViewportNode) => NodePatch), mergeKey?: string) {
    const ops: Op[] = ids.map((id) => ({ op: "update", id, set: typeof patch === "function" ? patch(this.doc.nodes[id]!) : patch }));
    return this.transact(label, ops, mergeKey);
  }

  /** The container a new node should go into at a page point: the deepest frame under it, else the page. */
  containerAt(p: { x: number; y: number }, ignore: NodeId[] = []): NodeId {
    const doc = this.doc;
    let best: NodeId = this._state.pageId;
    const visit = (id: NodeId) => {
      for (let i = doc.nodes[id]!.children.length - 1; i >= 0; i--) {
        const c = doc.nodes[id]!.children[i]!;
        const n = doc.nodes[c]!;
        if (n.type !== "frame" || !n.visible || ignore.includes(c)) continue;
        const local = apply(invert(worldMatrix(doc, c)), p);
        if (local.x >= 0 && local.y >= 0 && local.x <= n.width && local.y <= n.height) {
          best = c;
          visit(c);
          return;
        }
      }
    };
    visit(this._state.pageId);
    return best;
  }

  /** Convert a page point into a container's local coordinates. */
  toLocal(containerId: NodeId, p: { x: number; y: number }) {
    if (this.doc.nodes[containerId]!.type === "page") return p;
    return apply(invert(worldMatrix(this.doc, containerId)), p);
  }

  createShape(type: NodeType, rect: Rect, extra: Partial<ViewportNode> = {}): NodeId {
    const parentId = type === "frame" ? this.containerAt({ x: rect.x, y: rect.y }) : this.containerAt({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
    const local = this.toLocal(parentId, rect);
    const count = Object.values(this.doc.nodes).filter((n) => n.type === type).length + 1;
    const name = { frame: "Frame", rectangle: "Rectangle", ellipse: "Ellipse", text: "Text", group: "Group", vector: "Vector", image: "Image", page: "Page" }[type];
    const node = createNode(type, { parentId, name: `${name} ${count}`, x: Math.round(local.x), y: Math.round(local.y), width: Math.round(rect.width), height: Math.round(rect.height), ...extra });
    this.transact(`Add ${name.toLowerCase()}`, [{ op: "create", node }]);
    return node.id;
  }

  // ---------- drawn shapes

  /** Turn the line drawn with the pen into a layer. */
  finishPen(closed = false) {
    const points = this._state.pen;
    this._state = { ...this._state, pen: null };
    if (!points || points.length < 2) return this.notify();
    const parentId = this.containerAt(points[0]!);
    const subs = transformPath([{ points, closed }], invert(worldMatrix(this.doc, parentId)));
    const count = Object.values(this.doc.nodes).filter((n) => n.type === "vector").length + 1;
    const look: Partial<ViewportNode> = closed ? {} : { fills: [], strokes: [{ paint: INK, width: 2, align: "center", round: true }] };
    // It stays where it was drawn, also inside a frame that lines things up.
    const free = this.doc.nodes[parentId]!.layout ? { positioning: "absolute" as const } : {};
    const node = createNode("vector", { parentId, name: `Shape ${count}`, ...look, ...free });
    Object.assign(node, pathPatch(subs, node));
    this.transact("Draw shape", [{ op: "create", node }]);
    this.set({ tool: "move", selection: [node.id] });
  }

  // ---------- drawing by hand

  /** The strokes made since the brush was picked up. */
  private strokes: NodeId[] = [];
  /** What the mirrored strokes on the bare canvas go around: where the first one began. */
  private middle: { x: number; y: number } | null = null;

  /** Take up the last brush used, or the eraser. */
  pickBrush(erase: boolean, view?: { w: number; h: number }) {
    if (this._state.mode !== "design") return;
    const { kind } = this._state.brush;
    if (kind !== "eraser") this.drewWith = kind;
    this.setBrush({ kind: erase ? "eraser" : this.drewWith });
    const fresh = this._state.tool !== "brush";
    this.set({ tool: "brush" });
    // The brushes lie over the bottom of the view. A screen that is seen whole moves up, so that all of it can be drawn on.
    if (!fresh || !view) return;
    const room = view.h - (view.w < 700 ? 240 : 190);
    const under = this.doc.nodes[this._state.pageId]!.children.find((id) => {
      const r = worldBounds(this.doc, id);
      const [a, b] = [this.pageToScreen(r.x, r.y), this.pageToScreen(r.x + r.width, r.y + r.height)];
      return this.doc.nodes[id]!.type === "frame" && a.x >= 0 && a.y >= 0 && b.x <= view.w && b.y <= view.h && b.y > room;
    });
    if (under) this.zoomToFit(view.w, room, [under]);
  }
  private drewWith: BrushKind = "ink";

  resizeBrush(by: number) {
    const { kind, sizes } = this._state.brush;
    const size = Math.round(by > 1 ? Math.max(sizes[kind] + 1, sizes[kind] * by) : Math.min(sizes[kind] - 1, sizes[kind] * by));
    this.setBrush({ sizes: { ...sizes, [kind]: Math.min(300, Math.max(1, size)) } });
  }

  /** Drawing goes on the whole screen under the pointer, not into a part of it that would cut it off. */
  private sheetAt(p: { x: number; y: number }): NodeId {
    let id = this.containerAt(p);
    while (id !== this._state.pageId && this.doc.nodes[id]!.parentId !== this._state.pageId) id = this.doc.nodes[id]!.parentId!;
    return id;
  }

  setBrush(patch: Partial<BrushSettings>) {
    const brush = { ...this._state.brush, ...patch };
    keepBrush(brush);
    this.set({ brush });
  }

  /** The middle that mirrored strokes go around: that of the screen being drawn on, or where the drawing began. */
  mirrorMiddle(at: { x: number; y: number }): { x: number; y: number } {
    const id = this.sheetAt(at);
    if (id === this._state.pageId) return this.middle ?? at;
    const b = worldBounds(this.doc, id);
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }

  /** What a stroke will look like, in page points. */
  strokeShape(stroke: BrushStroke, middle: { x: number; y: number }): Subpath[] {
    return mirrorOutline(strokeOutline(stroke), this._state.brush.mirror, middle);
  }

  addStroke(stroke: BrushStroke, middle: { x: number; y: number }) {
    const { brush } = this._state;
    const subs = this.strokeShape(stroke, middle);
    if (!subs.length) return;
    // A stroke that begins beside the screen and runs over it belongs on the screen.
    const parentId = stroke.samples.map((p) => this.sheetAt(p)).find((id) => id !== this._state.pageId) ?? this._state.pageId;
    if (parentId === this._state.pageId && brush.mirror > 1) this.middle ??= middle;
    const label = BRUSHES.find((b) => b.kind === stroke.kind)!.label;
    const free = this.doc.nodes[parentId]!.layout ? { positioning: "absolute" as const } : {};
    const n = Number.parseInt(brush.color.slice(1), 16);
    const color = { r: (n >> 16) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255, a: 1 };
    const node = createNode("vector", { parentId, name: label, fills: [{ type: "solid", color }], strokes: [], opacity: brush.opacities[stroke.kind], ...free });
    Object.assign(node, pathPatch(transformPath(subs, invert(worldMatrix(this.doc, parentId))), node));
    // Hundreds of crumbs do not need their places to a thousandth of a pixel.
    if (stroke.kind === "chalk" || stroke.kind === "spray") node.path = node.path!.replace(/(\.\d)\d+/g, "$1");
    this.transact(stroke.kind === "fill" ? "Draw shape" : "Draw stroke", [{ op: "create", node }]);
    this.store.breakMerge();
    this.strokes.push(node.id);
  }

  /** A layer and everything around it, up to the page. */
  private within(id: NodeId): ViewportNode[] {
    const out: ViewportNode[] = [];
    for (let n: ViewportNode | undefined = this.doc.nodes[id]; n?.parentId; n = this.doc.nodes[n.parentId]) out.push(n);
    return out;
  }

  /** Rub out the parts of drawn shapes under the stroke. */
  async eraseStroke(stroke: BrushStroke, middle: { x: number; y: number }) {
    const rubber = this.strokeShape(stroke, middle);
    if (!rubber.length) return;
    const { combinePaths } = await import("./combine");
    const b = pathBounds(rubber);
    const ops: Op[] = [];
    for (const id of subtreeIds(this.doc as ViewportDocument, this._state.pageId)) {
      const n = this.doc.nodes[id]!;
      if (n.type !== "vector" || !n.path || copyOf(this.doc, id)) continue;
      if (this.within(id).some((a) => !a.visible || a.locked)) continue;
      const w = worldBounds(this.doc, id);
      if (w.x > b.x + b.width || w.x + w.width < b.x || w.y > b.y + b.height || w.y + w.height < b.y) continue;
      const subs = parsePath(n.path);
      // A line without a filling has nothing to cut a piece from: it goes as a whole when it is rubbed over.
      if (!n.fills.length) {
        const near = stroke.samples.some((p) => (nearestOnPath(transformPath(subs, worldMatrix(this.doc, id)), p)?.distance ?? Infinity) < stroke.size / 2);
        if (near) ops.push({ op: "delete", id });
        continue;
      }
      const left = eraseOutline(subs, !!n.evenOdd, transformPath(rubber, invert(worldMatrix(this.doc, id))), (shapes) => parsePath(combinePaths(shapes, "subtract")));
      if (!left) continue;
      ops.push(left.length ? { op: "update", id, set: { ...pathPatch(left, n), evenOdd: undefined } } : { op: "delete", id });
    }
    if (ops.length) this.transact("Erase", ops);
    this.store.breakMerge();
  }

  /** Put the brush down. What was drawn becomes one thing that can be moved. */
  private finishDrawing() {
    const ids = this.strokes.filter((id) => this.doc.nodes[id]);
    this.strokes = [];
    this.middle = null;
    const parentId = ids[0] && this.doc.nodes[ids[0]]!.parentId!;
    const own = ids.filter((id) => this.doc.nodes[id]!.parentId === parentId);
    if (!parentId || own.length < 2) return void (this._state = { ...this._state, selection: own });
    const nodes = own.map((id) => this.doc.nodes[id]!);
    const [x, y] = [Math.min(...nodes.map((n) => n.x)), Math.min(...nodes.map((n) => n.y))];
    const count = Object.values(this.doc.nodes).filter((n) => n.type === "group" && n.name.startsWith("Drawing")).length + 1;
    const free = this.doc.nodes[parentId]!.layout ? { positioning: "absolute" as const } : {};
    const group = createNode("group", { parentId, name: `Drawing ${count}`, x, y, width: Math.max(...nodes.map((n) => n.x + n.width)) - x, height: Math.max(...nodes.map((n) => n.y + n.height)) - y, ...free });
    const index = Math.max(...own.map((id) => this.doc.nodes[parentId]!.children.indexOf(id)));
    this.transact("Finish drawing", [{ op: "create", node: group, index: index + 1 }, ...nodes.flatMap((n): Op[] => [{ op: "move", id: n.id, parentId: group.id }, { op: "update", id: n.id, set: { x: n.x - x, y: n.y - y, positioning: undefined } }])]);
    this.store.breakMerge();
    this._state = { ...this._state, selection: [group.id] };
  }

  /** Show the points of a shape. A rectangle or ellipse becomes a drawn shape first. */
  editPath(id: NodeId) {
    const n = this.doc.nodes[id];
    if (!n || !hasOutline(n)) return;
    let target = id;
    if (n.type !== "vector") {
      const { cornerRadius: _r, type: _t, id: _i, children: _c, source: _s, overrides: _o, ...rest } = structuredClone(n);
      const node = createNode("vector", { ...rest, path: writePath(outlineOf(n)) });
      const index = this.doc.nodes[n.parentId!]!.children.indexOf(id);
      this.transact("Turn into a drawn shape", [{ op: "delete", id }, { op: "create", node, index }]);
      target = node.id;
    }
    this.set({ tool: "move", selection: [target], editingTextId: null });
    this.set({ editingPath: { id: target, point: null } });
  }

  /** Store the points of a shape. `from` is the layer they were measured in. */
  setPoints(id: NodeId, subs: Subpath[], from: ViewportNode, mergeKey?: string) {
    if (!subs.length) return this.transact("Delete shape", [{ op: "delete", id }]);
    return this.updateNodes("Edit shape", [id], pathPatch(subs, from), mergeKey);
  }

  deletePoint() {
    const at = this._state.editingPath;
    if (!at?.point) return;
    const n = this.doc.nodes[at.id]!;
    const { sub, index } = at.point;
    this.set({ editingPath: { id: at.id, point: null } });
    this.setPoints(at.id, removePoint(parsePath(n.path ?? ""), sub, index), n);
  }

  /** One shape out of several. It takes the look and the place of the lowest one. */
  async combine(how: Combination) {
    const ids = new Set(this.topLevelSelection());
    // In the order they are stacked, the lowest first.
    const stacked = [...ids].filter((id) => hasOutline(this.doc.nodes[id]!)).sort((a, b) => order(this.doc, a) - order(this.doc, b));
    if (stacked.length < 2) return;
    const { combinePaths } = await import("./combine");
    if (!stacked.every((id) => this.doc.nodes[id])) return;
    const low = this.doc.nodes[stacked[0]!]!;
    const shapes = stacked.map((id) => ({ path: writePath(transformPath(outlineOf(this.doc.nodes[id]!), worldMatrix(this.doc, id))), evenOdd: !!this.doc.nodes[id]!.evenOdd }));
    const subs = parsePath(combinePaths(shapes, how));
    if (!subs.length) throw new Error(how === "intersect" ? "These shapes do not overlap." : "Nothing would be left of these shapes.");
    const { cornerRadius: _r, type: _t, id: _i, children: _c, rotation: _o, path: _p, source: _s, overrides: _v, reusable: _u, ...rest } = structuredClone(low);
    // The points are measured in the frame around it, so the layer starts from that corner.
    const node = createNode("vector", { ...rest, x: 0, y: 0, name: "Combined shape", evenOdd: true });
    Object.assign(node, pathPatch(transformPath(subs, invert(worldMatrix(this.doc, low.parentId!))), node));
    const siblings = this.doc.nodes[low.parentId!]!.children;
    const index = siblings.slice(0, siblings.indexOf(low.id)).filter((id) => !ids.has(id)).length;
    this.transact(COMBINE_LABELS[how], [...stacked.map((id): Op => ({ op: "delete", id })), { op: "create", node, index }]);
    this.select([node.id]);
  }

  /** Put the shapes of an SVG file on the canvas as layers, or the file as a picture when it holds more than shapes. */
  private async insertDrawing(file: File, p: { x: number; y: number }): Promise<boolean> {
    const { readDrawing } = await import("./drawing");
    const drawing = readDrawing(await file.text());
    if (!drawing) return false;
    const name = file.name.replace(/\.[^.]+$/, "") || "Drawing";
    const scale = Math.min(1, 600 / drawing.width);
    const parentId = this.containerAt(p);
    const at = this.toLocal(parentId, p);
    const box = { x: Math.round(at.x - (drawing.width * scale) / 2), y: Math.round(at.y - (drawing.height * scale) / 2) };
    const frame = createNode("frame", { parentId, name, ...box, width: Math.max(1, Math.round(drawing.width * scale)), height: Math.max(1, Math.round(drawing.height * scale)), fills: [] });
    const ops: Op[] = [{ op: "create", node: frame }];
    drawing.shapes.forEach(({ subs, ...look }, i) => {
      const node = createNode("vector", { parentId: frame.id, name: `Shape ${i + 1}`, ...look, strokes: look.strokes.map((s) => ({ ...s, width: +(s.width * scale).toFixed(2), dash: s.dash?.map((d) => d * scale) })) });
      Object.assign(node, pathPatch(transformPath(subs, [scale, 0, 0, scale, 0, 0]), node));
      ops.push({ op: "create", node });
    });
    this.transact("Add drawing", ops);
    this.set({ selection: [frame.id], tool: "move" });
    return true;
  }

  /**
   * Add a ready-made element at a page point. Sections join the web page under
   * the point; other elements go into the frame under it.
   */
  insert(key: string, p: { x: number; y: number }, pointed = true, style = "clean"): NodeId {
    const item = INSERTABLES.find((i) => i.key === key)!;
    const spec = restyle(item.spec(), style);
    spec.props.component = { key, variant: {}, style };
    let parentId = this.containerAt(p);
    // Added with a click: navbars, sidebars and footers go where they belong.
    const place = pointed ? undefined : item.place;
    if (item.section || place) {
      // A click means the screen being worked on, wherever the view happens to be.
      const chosen = pointed ? undefined : this._state.selection[0];
      if (chosen && this.doc.nodes[chosen] && chosen !== this._state.pageId) parentId = chosen;
      // Climb to the top-level frame; only a stacked page can take a section.
      while (parentId !== this._state.pageId && this.doc.nodes[parentId]!.parentId !== this._state.pageId) parentId = this.doc.nodes[parentId]!.parentId!;
      const top = this.doc.nodes[parentId]!;
      if (top.layout && top.layout.direction !== "vertical") parentId = this._state.pageId;
      // Navbars and sidebars belong to a frame even when the middle of the view misses it.
      if (parentId === this._state.pageId && place) {
        parentId = this.doc.nodes[parentId]!.children.find((c) => this.doc.nodes[c]!.type === "frame") ?? parentId;
      }
    }
    let beside: { x: number; y: number } | null = null;
    // A sidebar cannot sit inside a stack of full-width sections: it goes next to the page.
    const stacked = this.doc.nodes[parentId]!;
    if (place === "left" && stacked.layout?.direction === "vertical") {
      beside = { x: stacked.x - (spec.props.width ?? 256) - 40, y: stacked.y };
      parentId = stacked.parentId!;
    }
    const parent = this.doc.nodes[parentId]!;
    const local = this.toLocal(parentId, p);
    let at: { x?: number; y?: number; index?: number };
    // A whole screen, added to with a click, is filled from the top down with the footer last.
    const filling = !pointed && !beside && (item.section || place === "top" || place === "bottom") && parent.type === "frame" && this.doc.nodes[parent.parentId!]?.type === "page" && parent.layout?.direction !== "horizontal";
    const footer = filling ? parent.children.find((c) => INSERTABLES.find((i) => i.key === this.doc.nodes[c]!.component?.key)?.place === "bottom") : undefined;
    if (beside) at = beside;
    else if (filling) {
      if (parent.layout) at = { index: place === "top" ? 0 : place !== "bottom" && footer ? parent.children.indexOf(footer) : parent.children.length };
      else {
        if (item.section || place) spec.props.width = parent.width;
        const end = Math.max(0, ...parent.children.map((c) => this.doc.nodes[c]!.y + this.doc.nodes[c]!.height));
        const under = place === "bottom" ? Math.max(end, parent.height - (spec.props.height ?? 100)) : footer ? this.doc.nodes[footer]!.y : end;
        at = { x: 0, y: place === "top" ? 0 : Math.round(under) };
      }
    }
    else if (parent.type === "frame" && !parent.layout && (item.section || place)) {
      // A plain frame: fit the part to it and set it against the matching edge.
      const height = spec.props.height ?? 100;
      if (item.section) spec.props.width = parent.width;
      else spec.props.height = parent.height;
      const y = item.place === "top" || place === "left" ? 0 : item.place === "bottom" ? parent.height - height : Math.round(local.y - height / 2);
      at = { x: 0, y: Math.max(0, y) };
    } else if (parent.type === "frame" && parent.layout && (place === "top" || place === "bottom")) {
      at = { index: place === "top" ? 0 : parent.children.length };
    } else if (parent.type === "frame" && parent.layout) {
      const down = parent.layout.direction === "vertical";
      const before = parent.children.findIndex((c) => {
        const n = this.doc.nodes[c]!;
        return down ? local.y < n.y + n.height / 2 : local.x < n.x + n.width / 2;
      });
      at = { index: before < 0 ? parent.children.length : before };
    } else at = { x: Math.round(local.x - (spec.props.width ?? 120) / 2), y: Math.round(local.y - (spec.props.height ?? 40) / 2) };
    // Dark text would vanish on the dark canvas, so loose text outside any page is light.
    if (parentId === this._state.pageId && spec.type === "text" && document.documentElement.dataset.theme !== "light") spec.props.fills = [{ type: "solid", color: { r: 1, g: 1, b: 1, a: 1 } }];
    const { id, ops } = buildOps(spec, parentId, at);
    const merge = `insert-${id}`;
    this.transact(`Add ${item.label.toLowerCase()}`, [...sampleOps(this.doc, spec.props.scene), ...ops], merge);
    this.dressLogo(id, merge);
    this.fitToParent(id, merge);
    if (filling) this.makeRoom(parentId, id, merge);
    this.set({ selection: [id], tool: "move", mode: "design", editingTextId: null });
    return id;
  }

  /** Move what is below a part just added out of its way, and lengthen the screen to hold it all. */
  private makeRoom(screenId: NodeId, added: NodeId, merge: string) {
    const screen = this.doc.nodes[screenId]!;
    const part = this.doc.nodes[added]!;
    const others = screen.children.filter((c) => c !== added).map((c) => this.doc.nodes[c]!);
    let end: number;
    if (screen.layout) {
      const flow = [part, ...others].filter((n) => n.visible && n.positioning !== "absolute");
      const { top, bottom } = screen.layout.padding;
      end = top + bottom + flow.reduce((sum, n) => sum + n.height, 0) + screen.layout.gap * Math.max(0, flow.length - 1);
    } else {
      const below = others.filter((n) => n.y + n.height > part.y && n.y >= part.y);
      const push = below.length ? Math.max(0, part.y + part.height - Math.min(...below.map((n) => n.y))) : 0;
      if (push) this.transact("Make room", below.map((n) => ({ op: "update" as const, id: n.id, set: { y: n.y + push } })), merge);
      end = Math.max(...screen.children.map((c) => this.doc.nodes[c]!.y + this.doc.nodes[c]!.height));
    }
    if (end > screen.height) this.transact("Lengthen screen", [{ op: "update", id: screenId, set: { height: Math.ceil(end), verticalSizing: "fixed" } }], merge);
    this.store.breakMerge();
  }

  /** Change the variant or style of the component a layer belongs to. */
  setVariant(id: NodeId, change: { variant?: Record<string, string>; style?: string }) {
    const found = componentOf(this.doc, id);
    const ops = variantOps(this.doc, id, change);
    if (!found || !ops.length) return;
    const merge = `variant-${found.node.id}-${this.store.version}`;
    this.transact("Change variant", ops, merge);
    this.dressLogo(found.node.id, merge);
    this.set({ selection: [found.node.id] });
  }

  /** Give a new or rebuilt part the document's logo, as part of the same undo step. */
  private dressLogo(within: NodeId, merge: string) {
    // Toggles, tabs, menus and the like work from the start.
    const behaviour = behaviourOps(this.doc, within);
    if (behaviour.length) this.transact("Make it work", behaviour, merge);
    const logo = brandLogo(this.doc);
    const ops = logo ? logoOps(this.doc, logo, within) : [];
    if (ops.length) this.transact("Use logo", ops, merge);
    this.store.breakMerge();
  }

  /** Upload a logo once: it goes into every navbar, sidebar and footer. */
  async setLogo(file: File, p: { x: number; y: number }) {
    const asset = await readPicture(file, { trim: true });
    const ops = logoOps(this.doc, asset);
    if (ops.length) return this.transact("Set logo", [{ op: "putAsset", asset }, ...ops]);
    // Nothing has a place for a logo yet, so set it down where asked.
    const height = 48;
    const width = Math.min(320, Math.round((height * asset.width) / asset.height));
    const parentId = this.containerAt(p);
    const local = this.toLocal(parentId, p);
    const node = createNode("image", { parentId, name: "Logo", assetId: asset.id, width, height, x: Math.round(local.x - width / 2), y: Math.round(local.y - height / 2) });
    this.transact("Add logo", [{ op: "putAsset", asset }, { op: "create", node }]);
    this.set({ selection: [node.id], tool: "move" });
  }

  // ---------- icons

  /** Fetch an icon and set it down, keeping a note of its licence. */
  async addIcon(id: string, p: { x: number; y: number }) {
    const { art, credit } = await fetchIcon(id);
    const asset = iconAsset(art, "#111827", credit);
    const parentId = this.containerAt(p);
    const local = this.toLocal(parentId, p);
    const size = 48;
    const node = createNode("image", { parentId, name: credit.name, assetId: asset.id, width: size, height: Math.round((size * art.height) / art.width), x: Math.round(local.x - size / 2), y: Math.round(local.y - size / 2) });
    this.transact("Add icon", [{ op: "putAsset", asset }, { op: "create", node }]);
    this.set({ selection: [node.id], tool: "move", mode: "design" });
  }

  recolourIcon(id: NodeId, color: string) {
    const old = this.doc.assets[this.doc.nodes[id]?.assetId ?? ""];
    if (!old?.icon || !old.credit) return;
    const asset = iconAsset(old.icon, color, old.credit);
    this.transact("Icon colour", [{ op: "putAsset", asset }, { op: "update", id, set: { assetId: asset.id } }], `icon-${id}`);
  }

  // ---------- your own components

  /** Turn the selection into a component you can place again and again. */
  makeReusable() {
    if (this.topLevelSelection().length > 1) this.groupSelection();
    const [id, more] = this.topLevelSelection();
    if (!id || more || copyOf(this.doc, id)) return;
    this.transact("Make reusable", [{ op: "update", id, set: { reusable: true } }]);
    this.store.breakMerge();
  }

  stopReusing(id: NodeId) {
    const ops = copiesOf(this.doc, id).flatMap((c) => detachOps(this.doc, c.id));
    this.transact("Stop reusing", [...ops, { op: "update", id, set: { reusable: undefined } }]);
    this.store.breakMerge();
  }

  placeCopy(originalId: NodeId, p: { x: number; y: number }, pointed = true) {
    const original = this.doc.nodes[originalId];
    if (!original) return;
    let parentId = this.containerAt(p);
    // Clicking the tile while the original is in the middle of the screen would put a copy inside itself.
    let at = this.toLocal(parentId, p);
    let ops = copyOps(this.doc, originalId, parentId, { x: Math.round(at.x - original.width / 2), y: Math.round(at.y - original.height / 2) });
    if (!ops || !pointed) {
      // Beside the original, on the same screen.
      parentId = original.parentId!;
      const index = this.doc.nodes[parentId]!.children.indexOf(originalId) + 1;
      ops = copyOps(this.doc, originalId, parentId, { x: Math.round(original.x + original.width + 40), y: original.y, index });
    }
    if (!ops) return;
    this.transact("Place copy", ops.ops);
    this.store.breakMerge();
    this.set({ selection: [ops.id], tool: "move", mode: "design" });
  }

  detachCopy(id: NodeId) {
    this.transact("Detach", detachOps(this.doc, id));
    this.store.breakMerge();
  }

  resetCopy(id: NodeId) {
    this.transact("Reset to original", resetOps(this.doc, id));
    this.store.breakMerge();
  }

  /** Set how layers arrive or keep moving, then show it. */
  animate(ids: NodeId[], patch: Partial<Animation>, merge?: string) {
    // Several layers given an entrance arrive one after another.
    const step = patch.enter && ids.length > 1 ? 120 : 0;
    this.updateNodes("Animate", ids, (n) => {
      const next: Animation = { delay: 0, speed: 1, ...n.animation, ...patch };
      if (step) next.delay = ids.indexOf(n.id) * step;
      return { animation: next.enter || next.loop ? next : undefined };
    }, merge);
    if (!merge) this.store.breakMerge();
    this.preview(ids);
  }

  /** Play the animations of these layers on the canvas. */
  preview(ids: NodeId[]) {
    const all: NodeId[] = [];
    const walk = (id: NodeId) => {
      const n = this.doc.nodes[id];
      if (!n) return;
      if (isAnimated(n)) all.push(id);
      n.children.forEach(walk);
    };
    ids.forEach(walk);
    this.set({ playing: all.length ? { ids: all, start: performance.now() } : null });
  }

  /** Make a layer go somewhere when tapped in the prototype, or stop it doing so. */
  setLink(id: NodeId, link: Link | null) {
    this.transact(link ? "Link" : "Remove link", [{ op: "update", id, set: { link: link ?? undefined } }]);
    this.store.breakMerge();
  }

  setStartScreen(id: NodeId) {
    const ops = publishableFrames(this.doc, this.state.pageId)
      .filter((n) => n.startScreen || n.id === id)
      .map((n) => ({ op: "update" as const, id: n.id, set: { startScreen: n.id === id } }));
    this.transact("Set start screen", ops);
    this.store.breakMerge();
  }

  /** A blank screen beside the others, the same size as the last one. */
  addScreen() {
    const screens = publishableFrames(this.doc, this.state.pageId);
    const last = screens.reduce<ViewportNode | null>((a, b) => (!a || b.x + b.width > a.x + a.width ? b : a), null);
    const node = createNode("frame", {
      parentId: this.state.pageId,
      name: `Screen ${screens.length + 1}`,
      x: last ? last.x + last.width + 120 : 0,
      y: last?.y ?? 0,
      width: last?.width ?? 402,
      height: last?.height ?? 874,
      fills: [{ type: "solid", color: { r: 1, g: 1, b: 1, a: 1 } }],
    });
    this.transact("Add screen", [{ op: "create", node }]);
    this.set({ selection: [node.id] });
  }

  /**
   * Another page of the website, with the first page's navbar and footer on it. They stay one
   * component, so a change to the menu shows on every page.
   */
  addWebPage() {
    const screens = publishableFrames(this.doc, this.state.pageId).filter((n) => !n.breakpointOf);
    const home = screens.find((n) => n.startScreen) ?? screens[0];
    if (!home) return void this.addPreset("desktop");
    const kids = home.children.map((id) => this.doc.nodes[id]!);
    const shared = [kids.find((n) => n.name === "Navbar"), kids.find((n) => /footer/i.test(n.name))].filter((n) => !!n);
    // A word already in the menu that has no page yet names the new one, and so links to it.
    const taken = new Set(screens.map((s) => s.name.toLowerCase()));
    const menu = shared.flatMap((n) => subtreeIds(this.doc as ViewportDocument, n.id).map((id) => this.doc.nodes[id]!)).filter((n) => n.type === "text" && this.doc.nodes[n.parentId!]!.name === "Links");
    const name = menu.map((n) => n.characters ?? "").find((w) => w && w.toLowerCase() !== "home" && !taken.has(w.toLowerCase())) ?? `Page ${screens.length + 1}`;
    const right = Math.max(...publishableFrames(this.doc, this.state.pageId).map((s) => s.x + s.width));
    const page = createNode("frame", {
      parentId: this.state.pageId,
      name,
      x: right + 120,
      y: home.y,
      width: home.width,
      height: home.height,
      fills: structuredClone(home.fills),
      layout: { direction: "vertical", gap: 0, padding: { top: 0, right: 0, bottom: 0, left: 0 }, primaryAlign: "start", counterAlign: "center" },
      verticalSizing: "hug",
    });
    this.transact("Add page", [{ op: "create", node: page }]);
    for (const part of shared) {
      const original = copyOf(this.doc, part.id)?.original ?? part;
      if (!original.reusable) this.transact("Add page", [{ op: "update", id: original.id, set: { reusable: true } }], `page-${page.id}`);
      const copy = copyOps(this.doc, original.id, page.id, { x: 0, y: 0 });
      if (copy) this.transact("Add page", copy.ops, `page-${page.id}`);
    }
    this.store.breakMerge();
    this.set({ tool: "move", mode: "design" });
    this.reveal(page.id);
  }

  /** Line layers up: several against each other, one against the frame that holds it. */
  align(edge: "left" | "centre" | "right" | "top" | "middle" | "bottom") {
    const ids = this.topLevelSelection();
    const doc = this.doc;
    if (!ids.length) return;
    const boxes = ids.map((id) => worldBounds(doc, id));
    const parentId = doc.nodes[ids[0]!]!.parentId!;
    const area = ids.length > 1 ? unionRects(boxes)! : doc.nodes[parentId]!.type === "page" ? null : worldBounds(doc, parentId);
    if (!area) return;
    const across = edge === "left" || edge === "centre" || edge === "right";
    const at = edge === "left" || edge === "top" ? 0 : edge === "right" || edge === "bottom" ? 1 : 0.5;
    this.updateNodes("Align", ids, (n) => {
      const b = boxes[ids.indexOf(n.id)]!;
      return across ? { x: Math.round(n.x + area.x + (area.width - b.width) * at - b.x) } : { y: Math.round(n.y + area.y + (area.height - b.height) * at - b.y) };
    });
    this.store.breakMerge();
  }

  /** Make the logo bigger or smaller everywhere at once. */
  resizeLogo(by: number) {
    const logo = brandLogo(this.doc);
    if (!logo) return;
    const height = Math.max(20, Math.min(72, Math.round(logoHeight(this.doc) * by)));
    this.transact("Resize logo", logoOps(this.doc, logo, undefined, height));
    this.store.breakMerge();
  }

  /** Put a picture into a placeholder. */
  async fillSlot(id: NodeId, file: File) {
    const asset = await readPicture(file);
    this.transact("Add picture", [{ op: "putAsset", asset }, ...pictureOps(this.doc, id, asset)]);
    this.set({ selection: [id], tool: "move" });
  }

  /** Add an image file at a page point, no wider than 600px. */
  /** Give a frame a WebGL layer, change it, or take it away. */
  setScene(id: NodeId, scene: Scene | undefined, asset?: Asset, mergeKey?: string) {
    const put: Op[] = asset ? [{ op: "putAsset", asset }] : sampleOps(this.doc, scene);
    this.transact(scene ? "3D layer" : "Remove 3D layer", [...put, { op: "update", id, set: { scene } }], mergeKey);
  }

  /** A .glb file dropped or chosen: it goes into the frame given, or becomes a new layer where dropped. */
  async insertModel(file: File, p: { x: number; y: number }, into?: NodeId) {
    const asset = await readModel(file);
    const scene: Scene = { kind: "model", assetId: asset.id, yaw: 35, pitch: 20, spin: true };
    if (into) return this.setScene(into, { ...scene, ...this.doc.nodes[into]!.scene, kind: "model", assetId: asset.id }, asset);
    const parentId = this.containerAt(p);
    const local = this.toLocal(parentId, p);
    const node = createNode("frame", { parentId, name: file.name.replace(/\.glb$/i, ""), width: 560, height: 420, x: Math.round(local.x - 280), y: Math.round(local.y - 210), fills: [], scene });
    this.transact("Add 3D model", [{ op: "putAsset", asset }, { op: "create", node }]);
    this.set({ selection: [node.id], tool: "move", mode: "design" });
  }

  async insertImage(file: File, p: { x: number; y: number }) {
    if (file.type === "image/svg+xml" && (await this.insertDrawing(file, p))) return;
    const asset = await readPicture(file);
    const scale = Math.min(1, 600 / asset.width);
    const width = Math.round(asset.width * scale);
    const height = Math.round(asset.height * scale);
    const parentId = this.containerAt(p);
    const local = this.toLocal(parentId, p);
    const node = createNode("image", { parentId, name: file.name.replace(/\.[^.]+$/, ""), assetId: asset.id, width, height, x: Math.round(local.x - width / 2), y: Math.round(local.y - height / 2) });
    this.transact("Add image", [
      { op: "putAsset", asset },
      { op: "create", node },
    ]);
    this.set({ selection: [node.id], tool: "move" });
  }

  deleteSelection() {
    const ids = this.topLevelSelection();
    if (!ids.length) return;
    // A copy keeps the shape of its original, so deleting part of one hides that part.
    this.transact(
      "Delete",
      ids.map((id): Op => {
        const copy = copyOf(this.doc, id);
        return copy && copy.root.id !== id && this.doc.nodes[id]!.source ? { op: "update", id, set: { visible: false } } : { op: "delete", id };
      }),
    );
    this.select([]);
  }

  /** Selection without nodes whose ancestor is also selected. */
  topLevelSelection(): NodeId[] {
    const sel = new Set(this._state.selection);
    return this._state.selection.filter((id) => {
      let cur = this.doc.nodes[id];
      while (cur && cur.parentId) {
        if (sel.has(cur.parentId)) return false;
        cur = this.doc.nodes[cur.parentId];
      }
      return !!this.doc.nodes[id] && this.doc.nodes[id]!.type !== "page";
    });
  }

  duplicateSelection() {
    const ids = this.topLevelSelection();
    if (!ids.length) return;
    const ops: Op[] = [];
    const newSel: NodeId[] = [];
    for (const id of ids) {
      const map = new Map<NodeId, NodeId>();
      for (const sid of subtreeIds(this.doc as ViewportDocument, id)) map.set(sid, newId("n_"));
      for (const sid of subtreeIds(this.doc as ViewportDocument, id)) {
        const n = this.doc.nodes[sid]!;
        const copy: ViewportNode = { ...structuredClone(n), id: map.get(sid)!, parentId: sid === id ? n.parentId : map.get(n.parentId!)!, children: [] };
        // Duplicating an original makes a copy that follows it.
        if (this.doc.nodes[id]!.reusable) {
          copy.source = sid;
          delete copy.reusable;
          delete copy.startScreen;
        }
        if (!copy.source) remapInteractive(copy, map);
        if (sid === id) {
          const parent = this.doc.nodes[n.parentId!]!;
          if (!parent.layout) {
            copy.x += 16;
            copy.y += 16;
          }
          copy.name = `${n.name} copy`;
          ops.push({ op: "create", node: copy, index: parent.children.indexOf(id) + 1 });
        } else ops.push({ op: "create", node: copy });
      }
      newSel.push(map.get(id)!);
    }
    this.transact("Duplicate", ops);
    this.select(newSel);
  }

  nudge(dx: number, dy: number) {
    const ids = this.topLevelSelection().filter((id) => !this.doc.nodes[this.doc.nodes[id]!.parentId!]?.layout);
    if (ids.length) this.updateNodes("Nudge", ids, (n) => ({ x: n.x + dx, y: n.y + dy }), "nudge");
  }

  /** Reorder within the parent: +1 forward, -1 backward, Infinity to front, -Infinity to back. */
  reorder(delta: number) {
    const ops: Op[] = [];
    for (const id of this.topLevelSelection()) {
      const n = this.doc.nodes[id]!;
      const siblings = this.doc.nodes[n.parentId!]!.children;
      const i = siblings.indexOf(id);
      const target = delta === Infinity ? siblings.length - 1 : delta === -Infinity ? 0 : Math.max(0, Math.min(siblings.length - 1, i + delta));
      if (target !== i) ops.push({ op: "move", id, parentId: n.parentId!, index: target });
    }
    if (ops.length) this.transact("Reorder", ops);
  }

  /** Wrap the selection in an auto layout frame (Shift+A). */
  addAutoLayout() {
    const sel = this.topLevelSelection();
    if (sel.length === 1 && this.doc.nodes[sel[0]!]!.type === "frame") {
      const f = this.doc.nodes[sel[0]!]!;
      if (f.layout) return;
      this.updateNodes("Add auto layout", [f.id], {
        layout: { direction: "vertical", gap: 8, padding: { top: 16, right: 16, bottom: 16, left: 16 }, primaryAlign: "start", counterAlign: "start" },
        horizontalSizing: "hug",
        verticalSizing: "hug",
      });
      return;
    }
    if (!sel.length) return;
    const parentId = this.doc.nodes[sel[0]!]!.parentId!;
    if (sel.some((id) => this.doc.nodes[id]!.parentId !== parentId)) return;
    const rects = sel.map((id) => this.doc.nodes[id]!);
    const minX = Math.min(...rects.map((r) => r.x));
    const minY = Math.min(...rects.map((r) => r.y));
    const horizontal = Math.max(...rects.map((r) => r.x + r.width)) - minX > Math.max(...rects.map((r) => r.y + r.height)) - minY;
    const ordered = [...sel].sort((a, b) => (horizontal ? this.doc.nodes[a]!.x - this.doc.nodes[b]!.x : this.doc.nodes[a]!.y - this.doc.nodes[b]!.y));
    const frame = createNode("frame", {
      parentId,
      name: "Auto layout",
      x: minX,
      y: minY,
      fills: [],
      layout: { direction: horizontal ? "horizontal" : "vertical", gap: 8, padding: { top: 0, right: 0, bottom: 0, left: 0 }, primaryAlign: "start", counterAlign: "start" },
      horizontalSizing: "hug",
      verticalSizing: "hug",
    });
    const index = Math.min(...sel.map((id) => this.doc.nodes[parentId]!.children.indexOf(id)));
    this.transact("Add auto layout", [{ op: "create", node: frame, index }, ...ordered.map((id) => ({ op: "move" as const, id, parentId: frame.id }))]);
    this.select([frame.id]);
  }

  groupSelection() {
    const sel = this.topLevelSelection();
    if (sel.length < 1) return;
    const parentId = this.doc.nodes[sel[0]!]!.parentId!;
    if (sel.some((id) => this.doc.nodes[id]!.parentId !== parentId) || this.doc.nodes[parentId]!.layout) return;
    const nodes = sel.map((id) => this.doc.nodes[id]!);
    const minX = Math.min(...nodes.map((n) => n.x));
    const minY = Math.min(...nodes.map((n) => n.y));
    const maxX = Math.max(...nodes.map((n) => n.x + n.width));
    const maxY = Math.max(...nodes.map((n) => n.y + n.height));
    const group = createNode("group", { parentId, x: minX, y: minY, width: maxX - minX, height: maxY - minY });
    const index = Math.max(...sel.map((id) => this.doc.nodes[parentId]!.children.indexOf(id)));
    const ops: Op[] = [{ op: "create", node: group, index: index + 1 }];
    for (const id of sel) {
      ops.push({ op: "move", id, parentId: group.id });
      ops.push({ op: "update", id, set: { x: this.doc.nodes[id]!.x - minX, y: this.doc.nodes[id]!.y - minY } });
    }
    this.transact("Group", ops);
    this.select([group.id]);
  }

  /** Take the selected groups and frames apart; what cannot be done faithfully is left alone. */
  ungroupSelection() {
    const freed: NodeId[] = [];
    const key = `ungroup-${++this.ungroups}`;
    for (const id of this.topLevelSelection()) {
      const out = ungroupOps(this.doc, id);
      if (!out) continue;
      this.transact("Ungroup", out.ops, key);
      freed.push(...out.freed);
    }
    this.store.breakMerge();
    if (freed.length) this.select(freed);
  }
  private ungroups = 0;

  // ---------- screens and narrow layouts

  /** Where the next screen goes: to the right of everything on the page. */
  private nextSpot() {
    const nodes = this.doc.nodes[this.state.pageId]!.children.map((id) => this.doc.nodes[id]!);
    const right = nodes.reduce((max, n) => Math.max(max, n.x + n.width), -120);
    return { x: Math.round(right + 120), y: Math.round(nodes[0]?.y ?? 0) };
  }

  /** A new phone, tablet or desktop screen, or a card, beside what is there. */
  addPreset(preset: PresetId): NodeId {
    const { label, width, height } = PRESETS.find((p) => p.id === preset)!;
    const at = this.nextSpot();
    if (!height) {
      const id = this.insert("card", at, true);
      this.transact(`Add ${label.toLowerCase()}`, [{ op: "update", id, set: { x: at.x, y: at.y, width, name: label, horizontalSizing: "fixed" } }], `insert-${id}`);
      return id;
    }
    const node = createNode("frame", {
      parentId: this.state.pageId,
      name: label,
      ...at,
      width,
      height,
      fills: [{ type: "solid", color: { r: 1, g: 1, b: 1, a: 1 } }],
      // Things dropped on the screen stack down it, as they do on a real page.
      layout: { direction: "vertical", gap: 0, padding: { top: 0, right: 0, bottom: 0, left: 0 }, primaryAlign: "start", counterAlign: "center" },
    });
    this.transact(`Add ${label.toLowerCase()} screen`, [{ op: "create", node }]);
    this.set({ selection: [node.id], tool: "move", mode: "design" });
    return node.id;
  }

  /** An editable phone or tablet version of a screen. */
  makeVersion(id: NodeId, breakpoint: Breakpoint) {
    const version = versionOps(this.doc, id, breakpoint, this.nextSpot(), this.store.measurer);
    this.transact(`Make ${BREAKPOINTS[breakpoint].label.toLowerCase()} version`, version.ops);
    this.set({ selection: [version.id] });
  }

  /** Something wider than the screen or card it was put in shrinks to fit it. */
  private fitToParent(id: NodeId, merge: string) {
    const node = this.doc.nodes[id];
    const parent = node?.parentId ? this.doc.nodes[node.parentId] : null;
    if (!node || !parent || parent.type !== "frame") return;
    const pad = parent.layout?.padding;
    const room = parent.width - (pad ? pad.left + pad.right : 0);
    if (node.width <= room + 0.5) return;
    const ops = fitOps(this.doc, id, room, this.store.measurer);
    if (ops.length) this.transact("Fit to screen", ops, merge);
  }

  // ---------- clipboard

  copy(): boolean {
    const ids = this.topLevelSelection();
    if (!ids.length) return false;
    clipboard = copyLayers(this.doc, ids);
    return true;
  }

  cut() {
    if (this.copy()) this.deleteSelection();
  }

  /** Into the selected frame, else beside the selection, else where it was copied from. */
  paste(inPlace = false) {
    const clip = clipboard;
    if (!clip) return;
    const first = clip.nodes[clip.roots[0]!]!;
    const picked = this.selectedNodes()[0];
    const into = !inPlace && picked?.type === "frame" && !clip.roots.includes(picked.id) && first.width <= picked.width ? picked : null;
    let parentId = into?.id ?? picked?.parentId ?? (first.parentId && this.doc.nodes[first.parentId] ? first.parentId : this.state.pageId);
    if (!this.doc.nodes[parentId]) parentId = this.state.pageId;
    let dx = 0;
    let dy = 0;
    if (into) {
      dx = Math.round((into.width - first.width) / 2) - first.x;
      dy = Math.round(Math.min(Math.max(first.y, 0), Math.max(0, into.height - first.height))) - first.y;
    } else if (!inPlace && parentId === this.state.pageId) dx = this.nextSpot().x - first.x;
    else if (!inPlace && !(this.doc.nodes[parentId] as ViewportNode).layout) dx = dy = 16;
    const { ids, ops } = pasteOps(this.doc, clip, parentId, dx, dy);
    if (!ids.length) return;
    const merge = `paste-${ids[0]}`;
    this.transact("Paste", ops, merge);
    for (const id of ids) this.fitToParent(id, merge);
    this.select(ids);
  }

  copyLook() {
    const n = this.selectedNodes()[0];
    if (n) copiedLook = structuredClone(Object.fromEntries(LOOK.filter((k) => n[k] !== undefined).map((k) => [k, n[k]])));
  }

  pasteLook() {
    const look = copiedLook;
    if (!look) return;
    this.updateNodes("Paste look", this.state.selection, (n) => {
      const patch = structuredClone(look);
      if (n.type !== "text") delete patch.textStyle;
      return patch as NodePatch;
    });
    this.store.breakMerge();
  }

  // ---------- arranging

  setOpacity(opacity: number) {
    if (this.state.selection.length) this.updateNodes("Opacity", this.state.selection, { opacity }, "opacity-key");
    this.store.breakMerge();
  }

  toggle(key: "visible" | "locked") {
    const nodes = this.selectedNodes();
    if (!nodes.length) return;
    const value = !nodes[0]![key];
    this.updateNodes(key === "visible" ? "Show or hide" : "Lock or unlock", nodes.map((n) => n.id), { [key]: value } as NodePatch);
    this.store.breakMerge();
  }

  /** Equal gaps between three or more freely placed layers. */
  distribute(axis: "x" | "y") {
    const size = axis === "x" ? "width" : "height";
    const nodes = this.topLevelSelection().map((id) => this.doc.nodes[id]!);
    if (nodes.length < 3 || nodes.some((n) => n.parentId !== nodes[0]!.parentId) || (this.doc.nodes[nodes[0]!.parentId!] as ViewportNode).layout) return;
    nodes.sort((a, b) => a[axis] - b[axis]);
    const last = nodes[nodes.length - 1]!;
    const gap = (last[axis] + last[size] - nodes[0]![axis] - nodes.reduce((s, n) => s + n[size], 0)) / (nodes.length - 1);
    let at = nodes[0]![axis];
    this.transact(
      "Space out",
      nodes.map((n): Op => {
        const set = { [axis]: Math.round(at) };
        at += n[size] + gap;
        return { op: "update", id: n.id, set };
      }),
    );
  }

  /** Put the selection inside a new frame of the same size. */
  frameSelection() {
    const sel = this.topLevelSelection();
    if (!sel.length) return;
    const nodes = sel.map((id) => this.doc.nodes[id]!);
    const parentId = nodes[0]!.parentId!;
    const parent = this.doc.nodes[parentId]!;
    if (nodes.some((n) => n.parentId !== parentId) || parent.layout) return;
    const x = Math.min(...nodes.map((n) => n.x));
    const y = Math.min(...nodes.map((n) => n.y));
    const frame = createNode("frame", { parentId, name: "Frame", x, y, width: Math.max(...nodes.map((n) => n.x + n.width)) - x, height: Math.max(...nodes.map((n) => n.y + n.height)) - y, fills: [] });
    const ordered = [...sel].sort((a, b) => parent.children.indexOf(a) - parent.children.indexOf(b));
    this.transact("Frame selection", [
      { op: "create", node: frame, index: parent.children.indexOf(ordered[0]!) },
      ...ordered.flatMap((id): Op[] => [{ op: "move", id, parentId: frame.id }, { op: "update", id, set: { x: this.doc.nodes[id]!.x - x, y: this.doc.nodes[id]!.y - y } }]),
    ]);
    this.select([frame.id]);
  }

  removeAutoLayout() {
    const ids = this.selectedNodes().filter((n) => n.layout).map((n) => n.id);
    if (ids.length) this.updateNodes("Remove auto layout", ids, { layout: undefined, horizontalSizing: "fixed", verticalSizing: "fixed" });
    this.store.breakMerge();
  }

  selectParent() {
    const parent = this.selectedNodes()[0]?.parentId;
    if (parent && this.doc.nodes[parent]!.type !== "page") this.select([parent]);
  }

  selectSibling(by: 1 | -1) {
    const n = this.selectedNodes()[0];
    const all = this.doc.nodes[n?.parentId ?? this.state.pageId]!.children;
    if (all.length) this.select([all[((n ? all.indexOf(n.id) : -1) + by + all.length) % all.length]!]);
  }

  addPage() {
    const page = createNode("page", { parentId: null, name: `Page ${this.doc.pageIds.length + 1}` });
    this.transact("Add page", [{ op: "create", node: page }]);
    this.set({ pageId: page.id, selection: [] });
  }
}
