import { expect, test } from "@playwright/test";
import { spawn, execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * The whole vertical slice, in order, with real input and real files:
 * open, create, frame, shapes and text, select and move, save, reopen,
 * inspect, export an asset, then read the same file over MCP.
 * Uses the download/upload fallback so the file lands on disk.
 */
const CLI = fileURLToPath(new URL("../../../packages/cli/dist/viewport.js", import.meta.url));
type Win = { __viewport: any };

function mcpCall(file: string, calls: { name: string; arguments: Record<string, unknown> }[]): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, [CLI, "mcp", "--doc", file], { stdio: ["pipe", "pipe", "pipe"] });
    let buf = "";
    const results = new Map<number, any>();
    const send = (msg: object) => proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");
    const timer = setTimeout(() => (proc.kill(), reject(new Error("MCP timed out"))), 15_000);
    proc.stdout.on("data", (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        const msg = JSON.parse(line);
        if (msg.id === 0) {
          send({ method: "notifications/initialized" });
          calls.forEach((c, k) => send({ id: k + 1, method: "tools/call", params: c }));
        } else if (typeof msg.id === "number") {
          results.set(msg.id, msg);
          if (results.size === calls.length) {
            clearTimeout(timer);
            proc.kill();
            resolve(calls.map((_, k) => results.get(k + 1)));
          }
        }
      }
    });
    send({ id: 0, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1" } } });
  });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as any).showSaveFilePicker;
    delete (window as any).showOpenFilePicker;
  });
});

test("vertical slice: create, edit, save, reopen, inspect, export, MCP", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // 1-2. Open Viewport with a new local document.
  await page.goto("/app/?new");
  await expect(page.locator("#splash")).toHaveCount(0);
  await page.evaluate(() => indexedDB.deleteDatabase("viewport"));
  await page.goto("/app/?new");
  await expect(page.locator("#splash")).toHaveCount(0);
  await page.waitForFunction(() => (window as unknown as Win).__viewport);
  await expect(page.locator(".layer-row")).toHaveCount(0);
  const canvas = await page.locator("canvas").boundingBox();
  const at = (x: number, y: number) => ({ x: canvas!.x + x, y: canvas!.y + y });

  // 3. Frame.
  await page.keyboard.press("f");
  let p = at(100, 80);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 500, p.y + 400, { steps: 6 });
  await page.mouse.up();
  await page.locator(".sel-name").fill("Hero");
  await page.locator(".sel-name").press("Enter");

  // 4. Rectangle, ellipse, text inside it.
  await page.locator("canvas").focus();
  await page.keyboard.press("r");
  p = at(140, 120);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 160, p.y + 90, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.press("o");
  p = at(360, 120);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 80, p.y + 80, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.press("t");
  p = at(140, 300);
  await page.mouse.click(p.x, p.y);
  await page.keyboard.type("Ship it");
  await page.keyboard.press("Escape");

  const shape = await page.evaluate(() => {
    const e = (window as unknown as Win).__viewport;
    const hero = Object.values(e.doc.nodes).find((n: any) => n.name === "Hero") as any;
    return { hero: hero.id, kids: hero.children.map((c: string) => e.doc.nodes[c].type) };
  });
  expect(shape.kids).toEqual(["rectangle", "ellipse", "text"]);

  // 5. Select the rectangle by clicking it and move it.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  p = at(200, 150);
  await page.keyboard.down("Control");
  await page.mouse.click(p.x, p.y);
  await page.keyboard.up("Control");
  await expect(page.locator(".sel-type")).toHaveText("rectangle");
  const rectId = await page.evaluate(() => (window as unknown as Win).__viewport.state.selection[0]);
  const x0 = await page.evaluate((id) => (window as unknown as Win).__viewport.doc.nodes[id].x, rectId);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  await page.mouse.move(p.x + 40, p.y, { steps: 5 });
  await page.mouse.up();
  const x1 = await page.evaluate((id) => (window as unknown as Win).__viewport.doc.nodes[id].x, rectId);
  expect(x1).toBeGreaterThan(x0 + 20);

  // 6. Save (download fallback).
  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: /^Save a copy/ }).click();
  const saved = await saving;
  const file = info.outputPath("slice.viewport");
  await saved.saveAs(file);
  const json = JSON.parse(readFileSync(file, "utf8"));
  expect(json.format).toBe("viewport-document");

  // 7. Reopen: new empty document, then open the saved file.
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "New project" }).click();
  await page.getByRole("button", { name: /A blank page/ }).click();
  await expect(page.locator(".layer-row")).toHaveCount(1);
  const choosing = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: /^Open project/ }).click();
  await (await choosing).setFiles(file);
  await expect(page.locator(".layer-row")).toHaveCount(4);
  const reopenedX = await page.evaluate((id) => (window as unknown as Win).__viewport.doc.nodes[id]?.x, rectId);
  expect(reopenedX).toBe(x1);

  // 8. Inspect in Dev mode.
  await page.evaluate((id) => (window as unknown as Win).__viewport.select([id]), rectId);
  await page.getByRole("tab", { name: "Dev" }).click();
  await expect(page.locator("pre.code")).toContainText("width: 160px");
  await expect(page.locator(".breadcrumb")).toContainText("Hero");

  // 9. Export the rectangle as PNG at 2x.
  const exporting = page.waitForEvent("download");
  await page.getByRole("button", { name: "PNG 2x" }).click();
  const png = await exporting;
  const pngPath = info.outputPath("rect.png");
  await png.saveAs(pngPath);
  const bytes = readFileSync(pngPath);
  expect(bytes.subarray(1, 4).toString()).toBe("PNG");
  expect(bytes.readUInt32BE(16)).toBe(320); // width at 2x

  // 10. The same file through the CLI and the MCP server.
  const cliInfo = JSON.parse(execFileSync(process.execPath, [CLI, "inspect", file, rectId, "--json"], { encoding: "utf8" }));
  expect(cliInfo.box.width).toBe(160);
  const [search, css] = await mcpCall(file, [
    { name: "search_nodes", arguments: { query: "Hero" } },
    { name: "get_node_css", arguments: { nodeId: rectId } },
  ]);
  expect(JSON.stringify(search.result)).toContain(shape.hero);
  expect(JSON.stringify(css.result)).toContain("width: 160px");

  expect(errors).toEqual([]);
});
