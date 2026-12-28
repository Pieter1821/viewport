import { expect, test, type Page } from "@playwright/test";

/** What a first-time person does: pick a starting point, drag things in, adjust them. */
async function start(page: Page, choice: RegExp) {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: choice }).click();
  await page.waitForFunction(() => (window as any).__viewport);
}
const count = (page: Page, type: string) => page.evaluate((type) => Object.values((window as any).__viewport.doc.nodes).filter((n: any) => n.type === type).length, type);

test("start a website, drag a section in, then undo", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/app/?start");
  await expect(page.getByRole("heading", { name: "What do you want to make?" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("start.png"), animations: "disabled" });
  await start(page, /A website/);
  const before = await count(page, "frame");
  await page.getByRole("tab", { name: "Sections" }).click();
  await page.getByRole("button", { name: "Add hero" }).dragTo(page.locator("canvas"));
  expect(await count(page, "frame")).toBeGreaterThan(before);
  await page.screenshot({ path: info.outputPath("website.png") });
  await page.keyboard.press("Control+z");
  expect(await count(page, "frame")).toBe(before);
  expect(errors).toEqual([]);
});

test("click to add text, make it bigger, copy and delete it", async ({ page }, info) => {
  await start(page, /A blank page/);
  await page.getByRole("button", { name: "Add heading" }).click();
  const size = () => page.evaluate(() => (window as any).__viewport.selectedNodes()[0].textStyle.fontSize);
  const bar = page.getByRole("toolbar", { name: "Quick actions" });
  await bar.getByRole("button", { name: "A+" }).click();
  expect(await size()).toBe(55);
  await page.screenshot({ path: info.outputPath("quickbar.png") });
  await bar.getByRole("button", { name: "Copy" }).click();
  expect(await count(page, "text")).toBe(2);
  await bar.getByRole("button", { name: "Delete" }).click();
  expect(await count(page, "text")).toBe(1);
});

test("drop a picture file from the computer onto the canvas", async ({ page }) => {
  await start(page, /A blank page/);
  const data = await page.evaluateHandle(async () => {
    const c = new OffscreenCanvas(40, 30);
    c.getContext("2d")!.fillRect(0, 0, 40, 30);
    const transfer = new DataTransfer();
    transfer.items.add(new File([await c.convertToBlob()], "photo.png", { type: "image/png" }));
    return transfer;
  });
  await page.locator("main").dispatchEvent("drop", { dataTransfer: data, clientX: 700, clientY: 400 });
  await expect.poll(() => count(page, "image")).toBe(1);
  await expect(page.locator(".layer-name", { hasText: "photo" })).toBeVisible();
});

test("a first visit opens on a blank card, with no questions", async ({ page }) => {
  await page.goto("/app/");
  await page.waitForFunction(() => (window as any).__viewport);
  await expect(page.locator("dialog.start")).toHaveCount(0);
  const nodes = await page.evaluate(() => {
    const e = (window as any).__viewport;
    return Object.values(e.doc.nodes).map((n: any) => `${n.type}:${n.children?.length ?? 0}`);
  });
  // The page, and one empty card on it.
  expect(nodes).toHaveLength(2);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "New project" }).click();
  await expect(page.getByRole("heading", { name: "What do you want to make?" })).toBeVisible();
});
