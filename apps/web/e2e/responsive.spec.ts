import { expect, test } from "@playwright/test";
import { pathToFileURL } from "node:url";

test.beforeEach(async ({ page }) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A website/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "My website");
  await expect(page.locator("#splash")).toHaveCount(0);
});

const selected = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    const e = (window as any).__viewport;
    return e.state.selection.map((id: string) => e.doc.nodes[id]);
  });

test("a published website has its own layout on a phone and a tablet", async ({ page }, info) => {
  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Download files" }).click();
  const file = info.outputPath("site.html");
  await (await saving).saveAs(file);
  for (const [name, width, height] of [["phone", 390, 844], ["tablet", 834, 1100], ["desktop", 1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(pathToFileURL(file).href);
    expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(width);
    // A phone folds the links behind a menu button; wider screens show them.
    await expect(page.getByRole("button", { name: "Menu" })).toBeVisible({ visible: name === "phone" });
    await expect(page.locator("header nav").getByText("Pricing").first()).toBeVisible({ visible: name !== "phone" });
    await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: name !== "desktop" });
  }
});

test("screens, cards and phone versions are one click", async ({ page }, info) => {
  const add = (name: RegExp) => page.locator(".right").getByRole("button", { name }).click();

  await page.evaluate(() => (window as any).__viewport.select([(window as any).__viewport.doc.nodes[(window as any).__viewport.state.pageId].children[0]]));
  await add(/^Make phone version/);
  expect((await selected(page))[0]).toMatchObject({ width: 390, name: "Website (phone)" });

  await page.keyboard.press("Escape");
  await add(/^Phone card/);
  expect((await selected(page))[0]).toMatchObject({ width: 358, name: "Phone card" });

  await page.keyboard.press("Escape");
  await add(/^Phone\s*390/);
  expect((await selected(page))[0]).toMatchObject({ width: 390, height: 844 });

  // A wide part put on the phone screen shrinks to fit it.
  await page.evaluate(() => (window as any).__viewport.zoomToFit(800, 700, (window as any).__viewport.state.selection));
  const id = await page.evaluate(() => {
    const e = (window as any).__viewport;
    const n = e.doc.nodes[e.state.selection[0]];
    return e.insert("navbar", { x: n.x + 195, y: n.y + 20 });
  });
  expect(await page.evaluate((i) => (window as any).__viewport.doc.nodes[i].width, id)).toBe(390);
  await page.evaluate(() => (window as any).__viewport.zoomToFit(850, 750));
  await page.screenshot({ path: info.outputPath("screens.png") });
});

test("Figma's shortcuts work", async ({ page }) => {
  const names = () => selected(page).then((n: any[]) => n.map((x) => x.name));
  await page.keyboard.press("r");
  await page.evaluate(() => {
    const e = (window as any).__viewport;
    e.createShape("rectangle", { x: -900, y: 0, width: 100, height: 100 });
    e.select([e.doc.nodes[e.state.pageId].children.at(-1)]);
    e.set({ tool: "move" });
  });
  const one = async () => (await selected(page))[0] as any;

  await page.keyboard.press("5");
  expect((await one()).opacity).toBe(0.5);
  await page.keyboard.press("Control+Alt+c");
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  const pasted = await one();
  expect(pasted.opacity).toBe(0.5);
  await page.keyboard.press("0");
  await page.keyboard.press("Control+Alt+v");
  expect((await one()).opacity).toBe(0.5);

  await page.keyboard.press("Control+Shift+h");
  expect((await one()).visible).toBe(false);
  await page.keyboard.press("Control+Shift+h");
  await page.keyboard.press("Control+Alt+g");
  expect((await one()).type).toBe("frame");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Enter");
  expect(await names()).toEqual(["Frame"]);
  await page.keyboard.press("Control+x");
  expect(await names()).toEqual([]);
  await page.keyboard.press("Control+Shift+v");
  expect(await names()).toEqual(["Frame"]);

  await page.keyboard.press("a");
  expect(await page.evaluate(() => (window as any).__viewport.state.tool)).toBe("frame");
});
