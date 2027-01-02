import { expect, test, type Page } from "@playwright/test";

/**
 * End-to-end tests against the real app in a real browser, with real
 * pointer and keyboard input. The dev build exposes the editor as
 * window.__viewport so tests can assert on document state.
 */

type Win = { __viewport: any; __viewportEngine: any };

async function boot(page: Page, fresh = true) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  if (fresh) {
    await page.goto("/app/?start");
    await expect(page.locator("#splash")).toHaveCount(0);
    await page.evaluate(() => indexedDB.deleteDatabase("viewport"));
  }
  await page.goto("/app/?start");
  await expect(page.locator("#splash")).toHaveCount(0);
  await page.waitForFunction(() => (window as unknown as Win).__viewport && (window as unknown as Win).__viewportEngine);
  if (fresh) {
    await page.getByRole("button", { name: "Just look around" }).click();
    await expect(page.locator("dialog.start")).toHaveCount(0);
  }
  return errors;
}

/** Screen point (page coordinates of the browser) for a node's page-space point. */
async function screenOf(page: Page, name: string, dx = 0.5, dy = 0.5) {
  return page.evaluate(
    ([name, dx, dy]) => {
      const e = (window as unknown as Win).__viewport;
      const engine = (window as unknown as Win).__viewportEngine;
      const n = Object.values(e.doc.nodes).find((x: any) => x.name === name) as any;
      const b = engine.worldBounds(e.doc, n.id);
      const r = document.querySelector("canvas")!.getBoundingClientRect();
      const p = e.pageToScreen(b.x + b.width * (dx as number), b.y + b.height * (dy as number));
      return { x: r.left + p.x, y: r.top + p.y, id: n.id as string };
    },
    [name, dx, dy] as const,
  );
}

const node = (page: Page, id: string) => page.evaluate((id) => (window as unknown as Win).__viewport.doc.nodes[id], id);

test("loads the sample without errors and draws it", async ({ page }) => {
  const errors = await boot(page);
  await expect(page.locator(".layer-row")).toHaveCount(8);
  await expect(page.locator(".statusbar")).toContainText("drawn");
  expect(errors).toEqual([]);
});

test("select, drag and undo a frame", async ({ page }) => {
  await boot(page);
  const p = await screenOf(page, "Pricing card", 0.1, 0.1);
  const before = await node(page, p.id);
  await page.mouse.click(p.x, p.y);
  await expect(page.locator(".sel-name")).toHaveValue("Pricing card");
  const zoom = await page.evaluate(() => (window as unknown as Win).__viewport.state.camera.zoom);
  await page.mouse.move(p.x, p.y);
  await page.mouse.down();
  // Ctrl places it freely: this checks the drag itself, not snapping.
  await page.keyboard.down("Control");
  await page.mouse.move(p.x + 50, p.y + 20, { steps: 8 });
  await page.mouse.up();
  await page.keyboard.up("Control");
  const after = await node(page, p.id);
  expect(after.x - before.x).toBeCloseTo(50 / zoom, -0.5);
  expect(after.y - before.y).toBeCloseTo(20 / zoom, -0.5);
  await page.keyboard.press("Control+z");
  const undone = await node(page, p.id);
  expect(undone.x).toBe(before.x);
  expect(undone.y).toBe(before.y);
});

test("draw a rectangle, edit its width in the panel, then delete it", async ({ page }) => {
  await boot(page);
  const desk = await screenOf(page, "Desktop", 0.1, 0.6);
  await page.keyboard.press("r");
  await page.mouse.move(desk.x, desk.y);
  await page.mouse.down();
  await page.mouse.move(desk.x + 80, desk.y + 60, { steps: 5 });
  await page.mouse.up();
  const id = await page.evaluate(() => (window as unknown as Win).__viewport.state.selection[0]);
  const created = await node(page, id);
  expect(created.type).toBe("rectangle");
  expect(created.parentId).toBe((await screenOf(page, "Desktop")).id);
  const w = page.locator(".field", { hasText: "W" }).locator("input");
  await w.fill("240");
  await w.press("Enter");
  expect((await node(page, id)).width).toBe(240);
  await page.locator("canvas").focus();
  await page.keyboard.press("Delete");
  expect(await node(page, id)).toBeUndefined();
});

test("type text with the text tool", async ({ page }) => {
  await boot(page);
  const desk = await screenOf(page, "Desktop", 0.1, 0.1);
  await page.keyboard.press("t");
  await page.mouse.click(desk.x, desk.y);
  await expect(page.locator(".text-editor")).toBeFocused();
  await page.keyboard.type("Hello Viewport");
  await page.keyboard.press("Escape");
  const id = await page.evaluate(() => (window as unknown as Win).__viewport.state.selection[0]);
  const n = await node(page, id);
  expect(n.characters).toBe("Hello Viewport");
  expect(n.width).toBeGreaterThan(50);
});

test("dragging an auto layout child reorders it", async ({ page }) => {
  await boot(page);
  const price = await screenOf(page, "Price", 0.2, 0.5);
  const desc = await screenOf(page, "Description", 0.2, 0.9);
  const cardId = (await screenOf(page, "Pricing card")).id;
  const order = async () => page.evaluate((id) => { const e = (window as unknown as Win).__viewport; return e.doc.nodes[id].children.map((c: string) => e.doc.nodes[c].name); }, cardId);
  expect(await order()).toEqual(["Plan name", "Price", "Description", "Button"]);
  // Ctrl+click selects the nested layer directly.
  await page.keyboard.down("Control");
  await page.mouse.click(price.x, price.y);
  await page.keyboard.up("Control");
  await page.mouse.move(price.x, price.y);
  await page.mouse.down();
  await page.mouse.move(desc.x, desc.y + 4, { steps: 10 });
  await page.mouse.up();
  expect(await order()).toEqual(["Plan name", "Description", "Price", "Button"]);
});

test("dev mode shows inspect facts and CSS", async ({ page }) => {
  await boot(page);
  const p = await screenOf(page, "Pricing card", 0.1, 0.1);
  await page.mouse.click(p.x, p.y);
  await page.getByRole("tab", { name: "Dev" }).click();
  await expect(page.locator("pre.code")).toContainText("display: flex");
  await expect(page.locator("pre.code")).toContainText("var(--color-surface-default, #FFFFFF)");
  await expect(page.locator(".annotation")).toContainText("320px");
  await page.keyboard.press("Shift+D");
  await expect(page.getByRole("tab", { name: "Website" })).toHaveAttribute("aria-selected", "true");
});

test("work survives a reload (browser working copy)", async ({ page }) => {
  await boot(page);
  await page.evaluate(() => {
    const e = (window as unknown as Win).__viewport;
    e.store.transact("Rename", [{ op: "renameDocument", name: "Survives reload" }]);
  });
  await page.waitForTimeout(700); // autosave debounce
  await boot(page, false);
  await expect(page.getByRole("textbox", { name: "Project name" })).toHaveValue("Survives reload");
});

// Runs by itself after the others (see the e2e script): tests running next to it would slow the frames it times.
test("large document stays interactive", { tag: "@speed" }, async ({ page }) => {
  await boot(page);
  // 100 frames x 100 layers = 10,100 nodes.
  const timing = await page.evaluate(async () => {
    const w = window as unknown as Win;
    const t0 = performance.now();
    w.__viewport.store.replace(w.__viewportEngine.buildStressDocument(100, 100));
    const loadMs = performance.now() - t0;
    const frame = () => new Promise((r) => requestAnimationFrame(() => r(null)));
    await frame();
    const canvas = document.querySelector("canvas")!;
    const r = canvas.getBoundingClientRect();
    w.__viewport.zoomToFit(r.width, r.height);
    await frame();
    // Pan 60 frames across the whole document and time each frame.
    const times: number[] = [];
    let last = performance.now();
    for (let i = 0; i < 60; i++) {
      w.__viewport.panBy(-8, -5);
      await frame();
      const now = performance.now();
      times.push(now - last);
      last = now;
    }
    times.sort((a, b) => a - b);
    return { loadMs, nodes: Object.keys(w.__viewport.doc.nodes).length, p50: times[30], p95: times[57] };
  });
  console.log("large document:", JSON.stringify(timing));
  expect(timing.nodes).toBe(10101);
  // Headless frames are paced at ~16.7 ms; a p95 under 50 ms means no long stalls.
  expect(timing.p95).toBeLessThan(50);
});

test("cached frames redraw after an edit inside them, and after undo", async ({ page }) => {
  await boot(page);
  const pixel = () =>
    page.evaluate(async () => {
      const w = window as unknown as Win;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const e = w.__viewport;
      const frame = Object.values(e.doc.nodes).find((n: any) => n.name === "Frame 1") as any;
      const p = e.pageToScreen(frame.x + frame.width * 0.75, frame.y + frame.height * 0.75);
      const canvas = document.querySelector("canvas")!;
      const d = canvas.getContext("2d")!.getImageData(Math.round(p.x * devicePixelRatio), Math.round(p.y * devicePixelRatio), 1, 1).data;
      return [d[0], d[1], d[2]];
    });
  await page.evaluate(async () => {
    const w = window as unknown as Win;
    w.__viewport.store.replace(w.__viewportEngine.buildStressDocument(100, 100));
    const r = document.querySelector("canvas")!.getBoundingClientRect();
    w.__viewport.zoomToFit(r.width, r.height);
  });
  const before = await pixel();
  // Stretch the first child of Frame 1 over the whole frame and paint it red.
  await page.evaluate(() => {
    const e = (window as unknown as Win).__viewport;
    const frame = Object.values(e.doc.nodes).find((n: any) => n.name === "Frame 1") as any;
    const child = frame.children[0];
    e.store.transact("Paint", [{ op: "update", id: child, set: { x: 0, y: 0, width: 1440, height: 900, fills: [{ type: "solid", color: { r: 1, g: 0, b: 0, a: 1 } }] } }]);
  });
  const edited = await pixel();
  expect(edited[0]).toBeGreaterThan(200);
  expect(edited[1]).toBeLessThan(60);
  await page.evaluate(() => (window as unknown as Win).__viewport.store.undo());
  // Not exact equality: one screen pixel blends several tiny shapes here, and resampling
  // can differ by a few shades. What matters is that the red edit is gone.
  const undone = await pixel();
  expect(before[1]).toBeGreaterThan(180);
  expect(undone[1]).toBeGreaterThan(180);
});
