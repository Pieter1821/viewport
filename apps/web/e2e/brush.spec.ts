import { expect, test, type Page } from "@playwright/test";

/** Drawing by hand: brushes, mirroring, rubbing out, and what becomes of it. */

const blank = async (page: Page) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await expect(page.locator("dialog.start")).toHaveCount(0);
  await expect(page.locator("#splash")).toHaveCount(0);
  await page.waitForFunction(() => (window as any).__viewport);
};
/** A stroke through places on the screen being designed, counted from its middle. */
const stroke = async (page: Page, ...to: [number, number][]) => {
  const box = (await page.locator("canvas").boundingBox())!;
  const middle = await page.evaluate(() => {
    const e = (window as any).__viewport;
    const n = (Object.values(e.doc.nodes) as any[]).find((n) => n.type === "frame");
    return e.pageToScreen(n.x + n.width / 2, n.y + n.height / 2);
  });
  const [x, y] = [box.x + middle.x, box.y + middle.y];
  await page.mouse.move(x + to[0]![0], y + to[0]![1]);
  await page.mouse.down();
  for (const [a, b] of to.slice(1)) await page.mouse.move(x + a, y + b, { steps: 8 });
  await page.mouse.up();
};
const drawn = (page: Page) => page.evaluate(() => (Object.values((window as any).__viewport.doc.nodes) as any[]).filter((n) => n.type === "vector").map((n) => JSON.parse(JSON.stringify(n))));

test("every brush draws, and the drawing becomes one group", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await blank(page);
  await page.keyboard.press("b");
  await expect(page.getByRole("button", { name: "Brush", exact: true })).toHaveAttribute("aria-pressed", "true");
  const names = ["Pencil", "Ink", "Marker", "Paint", "Chalk", "Spray", "Fill shape"];
  await page.getByRole("button", { name: "#E5322D" }).click();
  for (const [i, name] of names.entries()) {
    await page.getByRole("button", { name, exact: true }).click();
    await stroke(page, [-150, -120 + i * 30], [0, -150 + i * 30], [150, -120 + i * 30]);
  }
  const all = await drawn(page);
  expect(all.map((n) => n.name)).toEqual(names);
  expect(all.every((n) => n.fills[0].color.r > 0.89 && n.path.length > 50)).toBe(true);
  expect(all[2].opacity).toBe(0.5);
  await page.screenshot({ path: info.outputPath("brushes.png") });

  // Begun beside the screen and drawn across it, a stroke is on the screen all the same.
  await page.getByRole("button", { name: "Pencil", exact: true }).click();
  await stroke(page, [-400, 100], [0, 100]);
  const onScreen = await page.evaluate(() => (Object.values((window as any).__viewport.doc.nodes) as any[]).filter((n) => n.type === "vector").map((n) => (window as any).__viewport.doc.nodes[n.parentId].type));
  expect(new Set(onScreen)).toEqual(new Set(["frame"]));
  await page.keyboard.press("Control+z");

  // A step back takes away one stroke, with the brush still in hand.
  await page.keyboard.press("Control+z");
  expect(await drawn(page)).toHaveLength(6);
  await page.getByRole("button", { name: "Done" }).click();
  const group = await page.evaluate(() => {
    const e = (window as any).__viewport;
    const n = e.doc.nodes[e.state.selection[0]];
    return { type: n.type, name: n.name, strokes: n.children.length, parent: e.doc.nodes[n.parentId].type };
  });
  expect(group).toEqual({ type: "group", name: "Drawing 1", strokes: 6, parent: "frame" });
  await expect(page.locator(".brush-bar")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("a stroke is mirrored, sized and rubbed out", async ({ page }) => {
  await blank(page);
  await page.keyboard.press("b");
  await page.getByRole("button", { name: "Marker", exact: true }).click();
  await page.getByLabel("Mirror").selectOption("2");
  await stroke(page, [60, -60], [60, 40]);
  const [pair] = await drawn(page);
  const middle = await page.evaluate(() => (Object.values((window as any).__viewport.doc.nodes) as any[]).find((n) => n.type === "frame").width / 2);
  expect(pair.path.match(/M/g)).toHaveLength(2);
  expect(Math.abs(pair.x + pair.width / 2 - middle)).toBeLessThan(1);

  const size = () => page.evaluate(() => (window as any).__viewport.state.brush.sizes.marker);
  const before = await size();
  await page.keyboard.press("]");
  expect(await size()).toBeGreaterThan(before);

  // Rubbed through the right half only: that half is in two parts, the left is whole.
  await page.keyboard.press("e");
  await page.getByLabel("Mirror").selectOption("1");
  await stroke(page, [20, -10], [110, -10]);
  await expect.poll(async () => (await drawn(page))[0].path.match(/M/g).length).toBe(3);
  await page.keyboard.press("Control+z");
  expect((await drawn(page))[0].path).toBe(pair.path);
  // B goes back to the brush that was used before.
  await page.keyboard.press("b");
  await expect(page.getByRole("button", { name: "Marker", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("the brushes fit on a phone and leave room to draw", async ({ browser }, info) => {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage();
  await blank(page);
  await page.getByRole("button", { name: "Brush", exact: true }).click();
  const bar = (await page.locator(".brush-bar").boundingBox())!;
  expect(bar.x).toBeGreaterThanOrEqual(0);
  expect(bar.x + bar.width).toBeLessThanOrEqual(390);
  const bottom = await page.evaluate(() => {
    const e = (window as any).__viewport;
    const n = (Object.values(e.doc.nodes) as any[]).find((n) => n.type === "frame");
    return e.pageToScreen(n.x, n.y + n.height).y + document.querySelector("canvas")!.getBoundingClientRect().top;
  });
  expect(bottom).toBeLessThanOrEqual(bar.y + 1);
  const done = (await page.getByRole("button", { name: "Done" }).boundingBox())!;
  expect(done.x + done.width).toBeLessThanOrEqual(bar.x + bar.width);
  await stroke(page, [-80, 0], [80, 20]);
  expect(await drawn(page)).toHaveLength(1);
  await page.screenshot({ path: info.outputPath("phone.png") });
});

test("a painting is drawn on the page, a stage at a time, and is still there after a reload", async ({ page }) => {
  await page.goto("/app/?new&name=Lion&draw=lion");
  const bar = page.getByRole("group", { name: "Drawing Lion" });
  await expect(bar).toContainText("Background, stage 1 of");
  await bar.getByRole("button", { name: "Pause" }).click();
  const count = () => page.evaluate(() => Object.keys((window as any).__viewport.doc.nodes).length);
  const held = await count();
  await page.waitForTimeout(300);
  expect(await count()).toBe(held);

  // The original lies beside it, or on top, and is never part of the design.
  await page.locator(".reference select").selectOption("over");
  await expect(page.locator(".reference-over")).toBeVisible();
  expect(await page.evaluate(() => Object.keys((window as any).__viewport.doc.assets).length)).toBe(0);

  await bar.getByRole("button", { name: "Finish now" }).click();
  await expect(bar).toContainText("Finished. 7,648 strokes");
  const all = await count();
  // What is painted onto the kept picture of a large drawing is what drawing it afresh gives.
  await page.locator(".reference select").selectOption("off");
  await bar.getByRole("button", { name: "Done" }).click();
  await page.waitForTimeout(600);
  const look = (keep: boolean) => page.evaluate((keep) => {
    const c = document.querySelector<HTMLCanvasElement>(".center canvas")!;
    const now = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    const w = window as any;
    if (keep) return void (w.kept = now);
    let most = 0, off = 0;
    for (let i = 0; i < now.length; i++) { const d = Math.abs(now[i]! - w.kept[i]); if (d > most) most = d; if (d > 12) off++; }
    return { most, off: off / now.length };
  }, keep);
  await look(true);
  await page.evaluate(() => { const s = (window as any).__viewport.store; s.undo(); s.redo(); });
  await page.waitForTimeout(600);
  const change = (await look(false))!;
  expect(change.off, `largest difference ${change.most}`).toBeLessThan(0.0005);

  await page.evaluate(() => (window as any).__viewport.store.undo());
  expect(await count()).toBeLessThan(all);
  await page.evaluate(() => (window as any).__viewport.store.redo());
  await expect(page.locator(".save-state")).toHaveText("Saved");
  await page.waitForTimeout(1500);
  await page.reload();
  await page.waitForFunction(() => (window as any).__viewport);
  expect(await count()).toBe(all);
});

test("drawing and websites are separate workspaces with their own tools", async ({ page }) => {
  await blank(page);
  const tools = () => page.getByRole("toolbar", { name: "Tools" }).getByRole("button").evaluateAll((all) => all.filter((b) => (b as HTMLElement).offsetParent).map((b) => b.getAttribute("aria-label")));
  // A website has parts and screens, and no brush.
  expect(await tools()).toEqual(["Move", "Frame", "Rectangle", "Ellipse", "Text", "Pen", "Hand"]);
  await expect(page.getByLabel("Search components")).toBeVisible();

  await page.getByRole("tab", { name: "Draw" }).click();
  expect(await tools()).toEqual(["Move", "Rectangle", "Ellipse", "Pen", "Brush", "Hand"]);
  await expect(page.locator(".brush-bar")).toBeVisible();
  await expect(page.getByLabel("Search components")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Elephant" })).toBeVisible();
  await expect(page.getByText("New screen or card")).toHaveCount(0);
  await page.getByRole("button", { name: /^Portrait/ }).click();
  await expect(page.getByText("Developer note")).toHaveCount(0);

  // It is one design: what is drawn goes along to the website.
  await page.keyboard.press("b");
  await stroke(page, [-60, 0], [60, 10]);
  await page.getByRole("tab", { name: "Website" }).click();
  await expect(page.locator(".brush-bar")).toHaveCount(0);
  expect(await drawn(page)).toHaveLength(1);
  // B is the quick way back.
  await page.keyboard.press("b");
  await expect(page.getByRole("tab", { name: "Draw" })).toHaveAttribute("aria-selected", "true");
});
