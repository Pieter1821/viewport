import { expect, test, type Page } from "@playwright/test";

type Box = { x: number; y: number; width: number; height: number };

/** Two boxes on a blank page; returns the screen point at the centre of the second. */
async function setup(page: Page) {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  // The blank page replaces the example, then is zoomed to fit: wait for both.
  await page.waitForFunction(() => {
    const e = (window as any).__viewport;
    return e?.doc.name === "Untitled" && e.state.camera.x !== -80;
  });
  return page.evaluate(() => {
    const e = (window as any).__viewport;
    const frame = Object.values(e.doc.nodes).find((n: any) => n.type === "frame") as any;
    e.createShape("rectangle", { x: 100, y: 100, width: 200, height: 100 });
    const id = e.createShape("rectangle", { x: 600, y: 400, width: 200, height: 100 });
    e.select([id]);
    const c = document.querySelector("canvas")!.getBoundingClientRect();
    const p = e.pageToScreen(700, 450);
    return { id, frame: frame.id, x: c.left + p.x, y: c.top + p.y, zoom: e.state.camera.zoom as number };
  });
}
const box = (page: Page, id: string): Promise<Box> => page.evaluate((id) => (window as any).__viewport.doc.nodes[id], id);

test("a dragged box snaps to another box's edge, and Ctrl turns that off", async ({ page }, info) => {
  const s = await setup(page);
  // Aim 3 screen pixels past the first box's left edge (x = 100).
  const toX = s.x - 500 * s.zoom + 3;
  await page.mouse.move(s.x, s.y);
  await page.mouse.down();
  await page.mouse.move(toX, s.y, { steps: 8 });
  await page.screenshot({ path: info.outputPath("guides.png") });
  expect((await box(page, s.id)).x).toBe(100);
  await expect(page.getByRole("toolbar", { name: "Quick actions" })).toBeHidden();
  await page.keyboard.down("Control");
  await page.mouse.move(toX, s.y + 1);
  expect((await box(page, s.id)).x).toBeGreaterThan(101);
  await page.keyboard.up("Control");
  await page.mouse.up();
});

test("resizing snaps the dragged edge to the middle of the page", async ({ page }) => {
  const s = await setup(page);
  // Drag the left handle of the second box to 3 screen pixels short of x = 640.
  const handle = s.x - 100 * s.zoom;
  await page.mouse.move(handle, s.y);
  await page.mouse.down();
  await page.mouse.move(handle + 40 * s.zoom - 3, s.y, { steps: 6 });
  await page.mouse.up();
  const after = await box(page, s.id);
  expect(after.x).toBe(640);
  expect(after.x + after.width).toBe(800);
});
