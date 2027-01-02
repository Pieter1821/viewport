import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, expect, test } from "vitest";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { parseRecipe, recipeStrokes } from "@viewport/engine";

/** Drawing in files, with the same tools that draw in the editor. */
const CLI = resolve(__dirname, "../dist/viewport.js");
const RECIPES = resolve(__dirname, "../../engine/recipes");
let dir: string;
let client: Client;
type Result = { content: { type: string; text?: string; data?: string }[]; isError?: boolean };
const call = async (name: string, args: Record<string, unknown> = {}) => (await client.callTool({ name, arguments: args })) as unknown as Result;
const ok = async (name: string, args: Record<string, unknown> = {}) => {
  const r = await call(name, args);
  expect(r.isError, r.content[0]?.text).toBeFalsy();
  return JSON.parse(r.content[0]!.text!);
};
const file = () => readFileSync(join(dir, "art.viewport"), "utf8");
const names = () => (Object.values(JSON.parse(file()).nodes) as { name: string }[]).map((n) => n.name);

beforeAll(async () => {
  execFileSync(process.execPath, ["build.mjs"], { cwd: resolve(__dirname, "..") });
  dir = mkdtempSync(join(tmpdir(), "viewport-draw-"));
  client = new Client({ name: "draw-test", version: "1.0.0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [CLI, "mcp", "--dir", dir, "--write"] }));
}, 60_000);
afterAll(async () => {
  await client?.close();
  rmSync(dir, { recursive: true, force: true });
});

test("strokes are drawn whole or not at all, and can be taken back", async () => {
  await ok("create_document", { file: "art" });
  const { nodeId: screen } = await ok("add_layer", { type: "frame", props: { name: "Canvas", width: 400, height: 300, direction: "none" } });
  await ok("save_checkpoint", { name: "start" });
  const empty = Object.keys(JSON.parse(file()).nodes).length;

  const strokes = [{ brush: "ink", color: "#112233", size: 12, points: [[20, 20], [200, 80, 1], [380, 20]] }];
  const { layerId } = await ok("draw_strokes", { parentId: screen, layer: "Ink", mirror: 2, strokes });
  // The layer is found again by its name.
  expect((await ok("draw_strokes", { parentId: screen, layer: "Ink", strokes })).layerId).toBe(layerId);
  const before = file();
  expect((await call("draw_strokes", { parentId: screen, strokes: [...strokes, { brush: "fill", color: "#112233", points: [[1, 1]] }] })).isError).toBe(true);
  expect(file()).toBe(before);

  expect((await ok("list_changes")).changes.map((c: { label: string }) => c.label)).toEqual(["Add layer", "Draw 1 stroke in Ink", "Draw 1 stroke in Ink"]);
  await ok("undo_change");
  await ok("restore_checkpoint", { name: "start" });
  expect(Object.keys(JSON.parse(file()).nodes)).toHaveLength(empty);

  // Somebody else's work is never undone.
  await ok("draw_strokes", { parentId: screen, strokes });
  writeFileSync(join(dir, "art.viewport"), file().replace('"Canvas"', '"Theirs, and longer"'));
  expect((await call("undo_change")).content[0]!.text).toContain("changed the design since");
  expect(names()).toContain("Theirs, and longer");
});

test("a recipe is drawn the same way every time, in its own layers", async () => {
  const found = await ok("list_recipes");
  expect(found.recipes.map((r: { key: string }) => r.key).sort()).toEqual(["elephant", "lion", "mona-lisa"]);
  const marks = async (name: string) => {
    await ok("create_document", { file: name });
    const r = await ok("draw_recipe", { documentId: name, recipe: "mona-lisa" });
    const nodes = Object.values(JSON.parse(readFileSync(join(dir, `${name}.viewport`), "utf8")).nodes) as { type: string; path?: string; x: number }[];
    return { r, paths: nodes.filter((n) => n.type === "vector").map((n) => `${n.x} ${n.path}`) };
  };
  const [one, two] = [await marks("one"), await marks("two")];
  expect(one.paths).toHaveLength(one.r.strokes);
  expect(one.paths).toEqual(two.paths);
  expect(one.r.layers.map((l: { name: string }) => l.name)).toEqual(expect.arrayContaining(["Sky", "Landscape", "Hair", "Dress", "Face", "Hands", "Shadows", "Highlights", "Eyes and mouth"]));
  // No picture is hidden in it.
  expect(readFileSync(join(dir, "one.viewport"), "utf8")).not.toContain("base64");
}, 60_000);

test("a recipe of your own works from the folder, and a broken one is refused", async () => {
  const mine = { format: "viewport-recipe", version: 1, name: "Mine", width: 100, height: 100, background: "#ffffff", layers: [{ name: "Only", strokes: [["#ff0000", 1, 10, [10, 10, 90, 90], "paint"]] }] };
  writeFileSync(join(dir, "mine.recipe.json"), JSON.stringify(mine));
  writeFileSync(join(dir, "bad.recipe.json"), JSON.stringify({ ...mine, layers: [{ name: "x", strokes: [["red", 1, 10, [1, 1]]] }] }));
  expect((await ok("draw_recipe", { documentId: "art", recipe: "mine" })).strokes).toBe(1);
  expect((await call("draw_recipe", { documentId: "art", recipe: "bad" })).content[0]!.text).toContain("has no colour");
  expect((await call("draw_recipe", { documentId: "art", recipe: "../../secret" })).isError).toBe(true);
});

test("every recipe that comes with Viewport is sound and says whose picture it follows", () => {
  for (const f of readdirSync(RECIPES)) {
    const r = parseRecipe(JSON.parse(readFileSync(join(RECIPES, f), "utf8")));
    expect(recipeStrokes(r), f).toBeGreaterThan(5000);
    expect(r.credit, f).toContain("Public domain");
  }
});
