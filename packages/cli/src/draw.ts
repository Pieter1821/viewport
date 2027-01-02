import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as z from "zod";
import {
  BRUSHES,
  createNode,
  MIRRORS,
  mirrorOutline,
  parsePath,
  parseRecipe,
  pathPatch,
  recipeStart,
  recipeStrokeOps,
  recipeStrokes,
  RECIPE_LIMITS,
  solidPaint,
  strokeOutline,
  transformPath,
  worldMatrix,
  type BrushKind,
  type BrushSample,
  type DocumentStore,
  type Op,
  type Recipe,
} from "@viewport/engine";
import { eraseOps } from "@viewport/engine/combine";
import type { Changes } from "./changes";
import type { DocumentSource } from "./files";

/** Tools for drawing by hand: the same brushes as in the editor, so what an agent draws can be changed by a person. */

const docId = z.string().optional().describe('Document id or file name, or "live" for the design open in the editor. Optional when only one is open.');
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const point = z.array(z.number().min(-20_000).max(20_000)).min(2).max(3).describe("[x, y] or [x, y, pressure from 0 to 1]");
const line = z.array(point).min(1).max(1000);
const kinds = BRUSHES.map((b) => b.kind).filter((k) => k !== "eraser");

/** What people may expect of a drawing program and will not find. Said plainly, so that nobody promises it. */
const MISSING = ["painting with pixels", "smudging or mixing colours on the canvas", "blend modes", "layer masks", "importing brushes", "making a picture from a sentence: every stroke has to be given, by you or by a recipe"];

/** A few places become a smooth line through all of them, as if it had been drawn by hand. */
function samples(points: number[][], size: number, straight: boolean): BrushSample[] {
  const step = Math.max(1.5, size / 6);
  const at = (i: number) => points[Math.min(points.length - 1, Math.max(0, i))]!;
  const out: BrushSample[] = [];
  const add = (x: number, y: number, pressure: number) => out.push({ x, y, pressure, time: out.length * 16 });
  const press = (p: number[]) => Math.min(1, Math.max(0, p[2] ?? 0.6));
  add(at(0)[0]!, at(0)[1]!, press(at(0)));
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const n = Math.min(400, Math.max(1, Math.ceil(Math.hypot(c[0]! - b[0]!, c[1]! - b[1]!) / step)));
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const mix = (j: number) => straight ? b[j]! + (c[j]! - b[j]!) * t : 0.5 * (2 * b[j]! + (c[j]! - a[j]!) * t + (2 * a[j]! - 5 * b[j]! + 4 * c[j]! - d[j]!) * t * t + (3 * b[j]! - a[j]! - 3 * c[j]! + d[j]!) * t ** 3);
      add(mix(0), mix(1), press(b) + (press(c) - press(b)) * t);
    }
  }
  return out;
}

const RECIPE = ".recipe.json";
const ours = () => fileURLToPath(new URL("./recipes/", import.meta.url));
/** Recipes that come with Viewport, and those in the project folder. */
function recipes(dir?: string): { key: string; path: string; own: boolean }[] {
  const built = existsSync(ours()) ? readdirSync(ours()).filter((f) => f.endsWith(".json")).map((f) => ({ key: basename(f, ".json"), path: join(ours(), f), own: false })) : [];
  const mine = dir ? readdirSync(dir).filter((f) => f.endsWith(RECIPE)).map((f) => ({ key: basename(f, RECIPE), path: join(dir, f), own: true })) : [];
  return [...built, ...mine];
}
const readRecipe = (path: string): Recipe => parseRecipe(JSON.parse(readFileSync(path, "utf8")));
export function listRecipes(dir?: string) {
  return recipes(dir).map(({ key, path }) => {
    try {
      const r = readRecipe(path);
      return { key, name: r.name, credit: r.credit, width: r.width, height: r.height, strokes: recipeStrokes(r), layers: r.layers.map((l) => l.name) };
    } catch (e) {
      return { key, error: (e as Error).message };
    }
  });
}
export const brushList = () => ({
  brushes: BRUSHES.map(({ kind, label, size, opacity }) => ({ brush: kind, label, usualSize: size, usualOpacity: opacity, tool: kind === "eraser" ? "erase_strokes" : "draw_strokes" })),
  mirrors: MIRRORS,
  notAvailable: MISSING,
});

type Tool = <S extends z.ZodObject>(name: string, title: string, description: string, inputSchema: S, run: (args: z.infer<S>) => unknown, changes?: boolean) => void;

export function registerDrawTools(tool: Tool, source: DocumentSource, changes: Changes, dir?: string) {
  /** Where to draw: a screen or layer, or a layer inside it by name, made when it is not there yet. */
  const into = (store: DocumentStore, parentId: string, name?: string): string => {
    const parent = store.doc.nodes[parentId];
    if (!parent) throw new Error(`Node "${parentId}" not found.`);
    if (!["page", "frame", "group"].includes(parent.type)) throw new Error("Draw inside a screen, a frame or a group.");
    if (!name) return parentId;
    const found = parent.children.find((id) => store.doc.nodes[id]!.name === name && store.doc.nodes[id]!.type === "frame");
    if (found) return found;
    const node = createNode("frame", { parentId, name, width: parent.width || 100, height: parent.height || 100, fills: [], clipContent: false, ...(parent.layout && { positioning: "absolute" as const }) });
    store.transact("Add drawing layer", [{ op: "create", node }]);
    return node.id;
  };
  const free = (store: DocumentStore, id: string) => (store.doc.nodes[id]!.layout ? { positioning: "absolute" as const } : {});

  tool("list_brushes", "List brushes", "The brushes for draw_strokes with their usual sizes, and what this program cannot do.", z.object({}), brushList, false);

  tool(
    "draw_strokes",
    "Draw strokes",
    "Draw by hand with real brushes: up to 500 strokes in one step, in order, each a layer that can be changed. Places are in pixels from the top left of parentId, and a few are enough: a smooth line goes through them. If one is wrong, none is drawn. Work from large to small: big shapes, then shading, then details, and look with get_screenshot between them.",
    z.object({
      documentId: docId,
      parentId: z.string().describe("The screen or layer to draw in."),
      layer: z.string().max(120).optional().describe("Name of a drawing layer inside parentId, such as Background or Hair. Made when it is not there."),
      mirror: z.union(MIRRORS.map((m) => z.literal(m)) as [z.ZodLiteral<1>, z.ZodLiteral<2>]).default(1).describe("Repeat around the middle of parentId: 2 is left and right; 4, 6, 8 and 12 go all the way round."),
      strokes: z.array(z.object({ brush: z.enum(kinds as [BrushKind, ...BrushKind[]]).default("ink"), color: hex, size: z.number().min(0.5).max(600).optional(), opacity: z.number().min(0).max(1).optional(), straight: z.boolean().default(false).describe("Straight lines between the places."), name: z.string().max(120).optional(), points: line })).min(1).max(500),
    }),
    ({ documentId, parentId, layer, mirror, strokes }) =>
      changes.edit(documentId, `Draw ${strokes.length} ${strokes.length === 1 ? "stroke" : "strokes"}${layer ? ` in ${layer}` : ""}`, (store) => {
        const target = into(store, parentId, layer);
        const home = store.doc.nodes[target]!;
        const ops = strokes.flatMap((s, i): Op[] => {
          const brush = BRUSHES.find((b) => b.kind === s.brush)!;
          const size = s.size ?? brush.size;
          const subs = mirrorOutline(strokeOutline({ kind: s.brush, size, seed: i + 1, zoom: 1, samples: samples(s.points, size, s.straight) }), mirror, { x: home.width / 2, y: home.height / 2 });
          if (!subs.length) throw new Error(`Stroke ${i + 1} leaves no mark. A filled shape needs at least three places.`);
          const node = createNode("vector", { parentId: target, name: s.name ?? brush.label, fills: [solidPaint(s.color)], strokes: [], opacity: s.opacity ?? brush.opacity, ...free(store, target) });
          Object.assign(node, pathPatch(subs, node));
          node.path = node.path!.replace(/(\.\d)\d+/g, "$1");
          return [{ op: "create", node }];
        });
        store.transact("Draw strokes", ops);
        return { layerId: target, drawn: ops.length, nodeIds: ops.slice(0, 50).map((o) => (o as { node: { id: string } }).node.id) };
      }),
  );

  tool(
    "draw_shapes",
    "Draw shapes",
    "Add exact shapes from SVG path data (the d attribute), filled, outlined or both. Up to 200 in one step.",
    z.object({
      documentId: docId,
      parentId: z.string(),
      layer: z.string().max(120).optional(),
      shapes: z.array(z.object({ path: z.string().min(2).max(50_000), fill: hex.optional(), stroke: hex.optional(), strokeWidth: z.number().min(0.1).max(400).default(2), opacity: z.number().min(0).max(1).default(1), name: z.string().max(120).optional() })).min(1).max(200),
    }),
    ({ documentId, parentId, layer, shapes }) =>
      changes.edit(documentId, `Draw ${shapes.length} ${shapes.length === 1 ? "shape" : "shapes"}${layer ? ` in ${layer}` : ""}`, (store) => {
        const target = into(store, parentId, layer);
        const ops = shapes.map((s, i): Op => {
          if (!s.fill && !s.stroke) throw new Error(`Shape ${i + 1} needs a fill or a stroke.`);
          const subs = parsePath(s.path);
          if (!subs.some((q) => q.points.length > 1)) throw new Error(`The path of shape ${i + 1} could not be read.`);
          const node = createNode("vector", { parentId: target, name: s.name ?? "Shape", fills: s.fill ? [solidPaint(s.fill)] : [], strokes: s.stroke ? [{ paint: solidPaint(s.stroke), width: s.strokeWidth, align: "center", round: true }] : [], opacity: s.opacity, ...free(store, target) });
          return { op: "create", node: Object.assign(node, pathPatch(subs, node)) };
        });
        store.transact("Draw shapes", ops);
        return { layerId: target, nodeIds: ops.map((o) => (o as { node: { id: string } }).node.id) };
      }),
  );

  tool(
    "erase_strokes",
    "Erase strokes",
    "Rub out drawn shapes inside parentId along one or more lines, as the eraser does. Words, pictures and locked layers are left alone.",
    z.object({ documentId: docId, parentId: z.string(), strokes: z.array(z.object({ size: z.number().min(1).max(600).default(40), straight: z.boolean().default(false), points: line })).min(1).max(50) }),
    ({ documentId, parentId, strokes }) =>
      changes.edit(documentId, "Erase", (store) => {
        into(store, parentId);
        let touched = 0;
        for (const s of strokes) {
          const m = worldMatrix(store.doc, parentId);
          const at = samples(s.points, s.size, s.straight).map((p) => ({ ...p, x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] }));
          const stroke = { kind: "eraser" as const, size: s.size, seed: 1, zoom: 1, samples: at };
          const ops = eraseOps(store.doc, parentId, stroke, transformPath(strokeOutline(stroke), [1, 0, 0, 1, 0, 0]));
          if (ops.length) store.transact("Erase", ops);
          touched += ops.length;
        }
        return { shapesChanged: touched };
      }),
  );

  tool("list_recipes", "List drawing recipes", `Whole pictures written down stroke by stroke, ready for draw_recipe, such as the Mona Lisa.${dir ? ` Your own can be added to the project folder as <name>${RECIPE}.` : ""}`, z.object({}), () => ({ recipes: listRecipes(dir), format: { format: "viewport-recipe", version: 1, name: "...", width: 800, height: 600, background: "#ffffff", layers: [{ name: "Background", strokes: [["#1a2b3c", 1, 24, [10, 10, 200, 40, 380, 20], "paint"]] }], note: `A stroke is colour, opacity, size, places as x, y, x, y, and a brush (left out: a round one that narrows at both ends). At most ${RECIPE_LIMITS.strokes} strokes.` } }), false);

  tool(
    "draw_recipe",
    "Draw a recipe",
    "Draw a whole picture from a recipe, always the same way, in named layers that can be changed. In the open editor it is drawn stroke by stroke in front of the person and this answers at once: follow it with control_drawing. In a file it is drawn in one step.",
    z.object({ documentId: docId, recipe: z.string().describe('A key from list_recipes, such as "mona-lisa".') }),
    async ({ documentId, recipe }) => {
      const found = recipes(dir).find((r) => r.key === recipe);
      if (!found) throw new Error(`There is no recipe "${recipe}". Use list_recipes to see them.`);
      const r = readRecipe(found.path);
      if (source.isLive(documentId)) {
        const started = await source.live!.request<object>("recipe", found.own ? { recipe: r } : { key: found.key, recipe: r });
        changes.note(documentId, `Draw ${r.name}`);
        return { started: r.name, strokes: recipeStrokes(r), layers: r.layers.map((l) => l.name), ...started, next: "It takes about a minute. Use control_drawing to see how far it is, or to pause, finish or stop it." };
      }
      return changes.edit(documentId, `Draw ${r.name}`, (store) => {
        const page = store.doc.nodes[store.doc.pageIds[0]!]!;
        const right = page.children.reduce((x, id) => Math.max(x, store.doc.nodes[id]!.x + store.doc.nodes[id]!.width + 120), 0);
        const { frameId, layerIds, ops } = recipeStart(r, page.id, { x: right, y: 0 });
        store.transact("Draw", [...ops, ...r.layers.flatMap((l, n) => l.strokes.flatMap((s, i) => recipeStrokeOps(s, layerIds[n]!, i + 1)))]);
        return { nodeId: frameId, strokes: recipeStrokes(r), layers: r.layers.map((l, i) => ({ name: l.name, nodeId: layerIds[i] })) };
      });
    },
  );

  if (source.live)
    tool("control_drawing", "Control a drawing", "See how far the recipe being drawn in the editor is, or pause, resume, finish, stop or remove it. Stopping keeps what was drawn.", z.object({ action: z.enum(["status", "pause", "resume", "finish", "stop", "remove"]).default("status") }), ({ action }) => source.live!.request("drawing", { action }, 60_000));

  tool("list_changes", "List changes", "What was changed here since the server started, oldest first, and the checkpoints.", z.object({ documentId: docId }), ({ documentId }) => changes.list(documentId), false);
  tool("undo_change", "Undo changes", "Take back your latest changes. Refused when somebody else has changed the design since.", z.object({ documentId: docId, steps: z.number().int().min(1).max(50).default(1) }), ({ documentId, steps }) => changes.undo(documentId, steps));
  tool("save_checkpoint", "Save a checkpoint", "Remember this moment under a name, to come back to with restore_checkpoint.", z.object({ documentId: docId, name: z.string().min(1).max(80) }), ({ documentId, name }) => changes.checkpoint(documentId, name));
  tool("restore_checkpoint", "Go back to a checkpoint", "Undo everything you changed since the checkpoint.", z.object({ documentId: docId, name: z.string() }), ({ documentId, name }) => changes.restore(documentId, name));
}
