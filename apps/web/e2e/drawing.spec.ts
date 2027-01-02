import { expect, test, type Page } from "@playwright/test";

/** Drawing with the pen, moving points, combining shapes and opening SVG files. */

const blank = async (page: Page) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await expect(page.locator("dialog.start")).toHaveCount(0);
  await expect(page.locator("#splash")).toHaveCount(0);
  await page.waitForFunction(() => (window as any).__viewport);
  await page.evaluate(() => {
    const e = (window as any).__viewport;
    e.select([]);
    e.set({ camera: { x: 0, y: 0, zoom: 0.5 } });
  });
};
const at = async (page: Page, x: number, y: number) => {
  const box = (await page.locator("canvas").boundingBox())!;
  return [box.x + x, box.y + y] as const;
};
const click = async (page: Page, x: number, y: number) => page.mouse.click(...(await at(page, x, y)));
const drag = async (page: Page, from: [number, number], to: [number, number]) => {
  await page.mouse.move(...(await at(page, ...from)));
  await page.mouse.down();
  await page.mouse.move(...(await at(page, ...to)), { steps: 4 });
  await page.mouse.up();
};
const selected = (page: Page) =>
  page.evaluate(() => {
    const e = (window as any).__viewport;
    const n = e.doc.nodes[e.state.selection[0]];
    return n && JSON.parse(JSON.stringify({ ...n, parentType: e.doc.nodes[n.parentId].type }));
  });
const count = (page: Page, type: string) => page.evaluate((t) => (Object.values((window as any).__viewport.doc.nodes) as any[]).filter((n) => n.type === t).length, type);

test("the pen draws lines, curves and closed shapes", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await blank(page);
  await page.keyboard.press("p");
  await expect(page.getByRole("button", { name: "Pen" })).toHaveAttribute("aria-pressed", "true");
  await click(page, 200, 200);
  await click(page, 300, 200);
  await click(page, 300, 300);
  await page.mouse.move(...(await at(page, 240, 260)));
  await page.screenshot({ path: info.outputPath("pen.png") });
  await click(page, 200, 200);
  const triangle = await selected(page);
  expect(triangle).toMatchObject({ type: "vector", width: 200, height: 200, strokes: [] });
  expect(triangle.path).toMatch(/Z$/);
  expect(triangle.fills).toHaveLength(1);

  // An open line: two points, the second pulled into a curve. The last point can be taken back.
  await page.keyboard.press("p");
  await click(page, 420, 300);
  await drag(page, [520, 300], [560, 340]);
  await click(page, 600, 200);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Enter");
  const line = await selected(page);
  expect(line.path).toMatch(/^M[^Z]*C[^Z]*$/);
  expect(line.fills).toEqual([]);
  expect(line.strokes[0]).toMatchObject({ width: 2, round: true });
  expect(await count(page, "vector")).toBe(2);

  // One point alone is not a shape.
  await page.keyboard.press("p");
  await click(page, 700, 500);
  await page.keyboard.press("Escape");
  expect(await count(page, "vector")).toBe(2);
  expect(errors).toEqual([]);
});

test("points can be moved, added, curved and removed", async ({ page }, info) => {
  await blank(page);
  await page.keyboard.press("r");
  await drag(page, [200, 200], [400, 300]);
  await page.getByRole("button", { name: "Edit points" }).click();
  expect(await selected(page)).toMatchObject({ type: "vector", width: 400, height: 200 });
  const points = async () => page.evaluate(() => {
    const w = window as any;
    return w.__viewportEngine.parsePath(w.__viewport.doc.nodes[w.__viewport.state.editingPath.id].path)[0].points;
  });
  expect(await points()).toHaveLength(4);

  // The corner goes where it is dragged, and the opposite one stays.
  const before = await selected(page);
  await drag(page, [400, 300], [450, 360]);
  const after = await selected(page);
  expect(after).toMatchObject({ x: before.x, y: before.y, width: 500, height: 320 });

  const dbl = async (x: number, y: number) => page.mouse.dblclick(...(await at(page, x, y)));
  await dbl(300, 200);
  expect(await points()).toHaveLength(5);
  await dbl(300, 200);
  expect((await points()).filter((p: any) => p.in && p.out)).toHaveLength(1);
  await page.screenshot({ path: info.outputPath("points.png") });
  await page.keyboard.press("Delete");
  expect(await points()).toHaveLength(4);
  await page.keyboard.press("Escape");
  await expect(page.getByText("Drag a point to move it.")).toHaveCount(0);

  // Undo goes back through it to the rectangle.
  for (let i = 0; i < 5; i++) await page.keyboard.press("Control+z");
  expect(await count(page, "rectangle")).toBe(1);
  expect(await count(page, "vector")).toBe(0);
});

test("shapes are combined four ways", async ({ page }, info) => {
  await blank(page);
  await page.keyboard.press("r");
  await drag(page, [200, 200], [300, 300]);
  await page.keyboard.press("o");
  await drag(page, [250, 250], [350, 350]);
  const ids = await page.evaluate(() => (Object.values((window as any).__viewport.doc.nodes) as any[]).filter((n) => ["rectangle", "ellipse"].includes(n.type)).map((n) => n.id));
  /** How many of the canvas's pixels a shape covers, as a check that does not trust its own numbers. */
  const inked = () => page.evaluate(() => {
    const e = (window as any).__viewport;
    const n = e.doc.nodes[e.state.selection[0]];
    const c = new OffscreenCanvas(Math.ceil(n.width), Math.ceil(n.height)).getContext("2d")!;
    c.fill(new Path2D(n.path), n.evenOdd ? "evenodd" : "nonzero");
    const { data } = c.getImageData(0, 0, c.canvas.width, c.canvas.height);
    let sum = 0;
    for (let i = 3; i < data.length; i += 4) sum += data[i]! / 255;
    return sum;
  });
  const square = 200 * 200, circle = Math.PI * 100 * 100, overlap = circle / 4;
  for (const [name, area] of [["Join", square + circle - overlap], ["Cut out", square - overlap], ["Overlap", overlap], ["Gap", square + circle - 2 * overlap]] as const) {
    // All but the overlap begin at the corner of the square.
    const corner = name === "Overlap" ? 500 : 400;
    await page.evaluate((ids) => (window as any).__viewport.select(ids), ids);
    await page.getByRole("button", { name, exact: true }).click();
    await expect.poll(async () => (await selected(page))?.type).toBe("vector");
    const { x, y } = await selected(page);
    expect([Math.round(x), Math.round(y)], name).toEqual([corner, corner]);
    expect(Math.abs((await inked()) - area) / area, name).toBeLessThan(0.02);
    await page.screenshot({ path: info.outputPath(`${name}.png`) });
    await page.keyboard.press("Control+z");
  }
  // Shapes that do not touch have no overlap, and nothing is lost.
  await page.evaluate((ids) => {
    const e = (window as any).__viewport;
    e.updateNodes("Move", [ids[1]], { x: 1200 });
    e.select(ids);
  }, ids);
  await page.getByRole("button", { name: "Overlap", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("do not overlap");
  expect(await count(page, "rectangle")).toBe(1);
});

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 100 50">
  <defs><style>.b{fill:#ff0000}</style><clipPath id="c"><rect width="100" height="50"/></clipPath></defs>
  <g clip-path="url(#c)" transform="translate(10 0)">
    <rect class="b" width="20" height="20" rx="4"/>
    <circle cx="50" cy="25" r="10" fill="none" stroke="#0000ff" stroke-width="2" stroke-linecap="round"/>
    <path d="M0 30h10v10h-10z" opacity=".5"/>
  </g></svg>`;

test("an SVG file becomes shapes, and one with more than shapes stays a picture", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => r.url().includes("example.com") && asked.push(r.url()));
  await blank(page);
  const add = async (name: string, text: string) => page.evaluate(([name, text]) => (window as any).__viewport.insertImage(new File([text!], name!, { type: "image/svg+xml" }), { x: 400, y: 300 }), [name, text]);
  await add("badge.svg", SVG);
  const frame = await selected(page);
  expect(frame).toMatchObject({ type: "frame", name: "badge", width: 200, height: 100 });
  const shapes = await page.evaluate((ids) => ids.map((id: string) => JSON.parse(JSON.stringify((window as any).__viewport.doc.nodes[id]))), frame.children);
  expect(shapes).toHaveLength(3);
  expect(shapes[0]).toMatchObject({ x: 20, y: 0, width: 40, height: 40, fills: [{ color: { r: 1, g: 0, b: 0, a: 1 } }] });
  expect(shapes[1]).toMatchObject({ x: 100, y: 30, width: 40, height: 40, fills: [], strokes: [{ width: 4, round: true }] });
  expect(shapes[2]).toMatchObject({ x: 20, y: 60, width: 20, height: 20, opacity: 0.5 });

  for (const [name, body] of [
    ["words", "<text x='5' y='20'>Hi</text>"],
    ["script", "<script>window.__ran=1</script><rect width='9' height='9'/>"],
    ["fetch", "<style>rect{fill:url(https://example.com/x)}</style><rect width='9' height='9'/>"],
    ["handler", "<rect width='9' height='9' onload='window.__ran=1' style='fill:url(https://example.com/y)'/>"],
  ] as const) {
    await add(`${name}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 50 50" width="50" height="50">${body}</svg>`);
    expect((await selected(page)).type, name).toBe("image");
  }
  expect(await page.evaluate(() => (window as any).__ran)).toBeUndefined();
  expect(asked).toEqual([]);
});
