import { parseRecipe, recipeStart, recipeStrokeOps, recipeStrokes, type NodeId, type Op, type Recipe } from "@viewport/engine";
import type { Editor } from "./editor";

/** Drawings that come with Viewport. Each is fetched only when somebody asks for it. */
export const RECIPES = [
  { key: "mona-lisa", name: "Mona Lisa", load: () => import("@viewport/engine/recipes/mona-lisa.json") },
  { key: "lion", name: "Lion", load: () => import("@viewport/engine/recipes/lion.json") },
  { key: "elephant", name: "Elephant", load: () => import("@viewport/engine/recipes/elephant.json") },
] as const;
export type RecipeKey = (typeof RECIPES)[number]["key"];

/** About how long a whole drawing takes. */
const SECONDS = 75;
/** So many at once still leave the editor quick to answer. */
const MOST = 160;

export interface Progress {
  state: "drawing" | "paused" | "finished" | "stopped";
  stage: string;
  stageNumber: number;
  stages: number;
  done: number;
  total: number;
}

/**
 * Draws a recipe on the page, stroke by stroke, as layers like any others. The end of each stage is one undo step, so
 * that undo goes back a stage at a time.
 */
export class RecipePlayer {
  readonly total: number;
  private layerIds: NodeId[] = [];
  frameId: NodeId | null = null;
  private layer = 0;
  private stroke = 0;
  private timer = 0;
  private last = 0;
  private owed = 0;
  private listeners = new Set<() => void>();
  private run = Math.random().toString(36).slice(2);
  progress: Progress;

  readonly editor: Editor;
  readonly recipe: Recipe;
  /** Where the picture to compare with is. */
  readonly reference?: string;

  constructor(editor: Editor, recipe: Recipe, reference?: string) {
    this.editor = editor;
    this.recipe = recipe;
    this.reference = reference;
    this.total = recipeStrokes(recipe);
    this.progress = { state: "paused", stage: recipe.layers[0]!.name, stageNumber: 1, stages: recipe.layers.length, done: 0, total: this.total };
  }

  static async load(editor: Editor, key: RecipeKey): Promise<RecipePlayer> {
    const found = RECIPES.find((r) => r.key === key);
    if (!found) throw new Error("There is no such drawing.");
    const { default: data } = await found.load().catch(() => Promise.reject(new Error("The drawing could not be fetched. Check your connection and try again.")));
    return new RecipePlayer(editor, parseRecipe(data), `/recipes/${key}.jpg`);
  }

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };
  snapshot = () => this.progress;
  private report(change: Partial<Progress>) {
    this.progress = { ...this.progress, ...change };
    for (const fn of this.listeners) fn();
  }

  /** Beside what is there already, so nothing is drawn over. */
  start(view?: { w: number; h: number }) {
    const { doc, state } = this.editor;
    const others = doc.nodes[state.pageId]!.children.map((id) => doc.nodes[id]!);
    // An untouched blank card makes room.
    const blank = others.length === 1 && !others[0]!.children.length && !this.editor.store.canUndo ? others[0]! : null;
    const right = blank ? 0 : others.reduce((x, n) => Math.max(x, n.x + n.width + 120), 0);
    const { frameId, layerIds, ops } = recipeStart(this.recipe, state.pageId, { x: right, y: 0 });
    this.frameId = frameId;
    this.layerIds = layerIds;
    this.editor.transact(`Draw ${this.recipe.name}`, [...(blank ? [{ op: "delete", id: blank.id } as Op] : []), ...ops]);
    this.editor.set({ tool: "move", selection: [], mode: "design", drawing: true });
    if (view) this.editor.zoomToFit(view.w, view.h - 200, [frameId]);
    this.resume();
  }

  resume() {
    if (this.progress.state !== "paused") return;
    this.report({ state: "drawing" });
    this.last = performance.now();
    this.timer = window.setInterval(() => this.tick(), 50);
  }
  pause() {
    if (this.progress.state !== "drawing") return;
    clearInterval(this.timer);
    this.report({ state: "paused" });
  }
  /** What has been drawn stays. */
  stop() {
    clearInterval(this.timer);
    if (this.progress.state !== "finished") this.report({ state: "stopped" });
  }
  finishNow() {
    if (this.progress.state === "paused") this.report({ state: "drawing" });
    clearInterval(this.timer);
    while (this.progress.state === "drawing") this.lay(1000);
  }

  private tick() {
    const now = performance.now();
    // The first strokes are large and worth watching, so it begins slowly.
    const part = this.progress.done / this.total;
    this.owed += ((now - this.last) / 1000) * (this.total / SECONDS) * (0.25 + Math.min(1, part * 6) * 0.9);
    this.last = now;
    const count = Math.min(MOST, Math.floor(this.owed));
    this.owed = Math.min(this.owed - count, MOST);
    if (count) this.lay(count);
  }

  /** The next strokes, no further than the end of the stage. */
  private lay(count: number) {
    const stage = this.recipe.layers[this.layer]!;
    const parent = this.layerIds[this.layer]!;
    // Somebody undid it or took it away: that is a way of saying stop.
    if (!this.editor.doc.nodes[parent]) return this.stop();
    const from = this.stroke;
    const to = Math.min(stage.strokes.length, from + count);
    const ops = stage.strokes.slice(from, to).flatMap((s, i) => recipeStrokeOps(s, parent, from + i + 1));
    this.editor.store.transact(`${this.recipe.name}: ${stage.name}`, ops, { mergeKey: `${this.run}/${this.layer}` });
    this.stroke = to;
    const done = this.progress.done + to - from;
    if (to < stage.strokes.length) return this.report({ done });
    this.editor.store.breakMerge();
    this.stroke = 0;
    this.layer++;
    const next = this.recipe.layers[this.layer];
    if (next) return this.report({ done, stage: next.name, stageNumber: this.layer + 1 });
    clearInterval(this.timer);
    this.report({ done, state: "finished" });
  }
}
