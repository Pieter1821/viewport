import { expect, test, type Page } from "@playwright/test";
import { pathToFileURL } from "node:url";

/** A screen with a login button that works through its states, and a menu that opens. */
async function build(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Untitled");
  await expect(page.locator("#splash")).toHaveCount(0);
  return page.evaluate(() => {
    const e = (window as any).__viewport;
    const screen = e.createShape("frame", { x: 0, y: 0, width: 600, height: 500 }, { fills: [{ type: "solid", color: { r: 1, g: 1, b: 1, a: 1 } }], name: "Login" });
    const button = e.insert("button", { x: 150, y: 100 });
    const menu = e.createShape("frame", { x: 80, y: 220, width: 200, height: 60 }, { name: "Menu", clipContent: false, fills: [{ type: "solid", color: { r: 1, g: 0, b: 0, a: 1 } }] });
    const list = e.createShape("rectangle", { x: 80, y: 290, width: 200, height: 120 }, { name: "Items", visible: false, fills: [{ type: "solid", color: { r: 0, g: 0.6, b: 0, a: 1 } }] });
    e.store.transact("Nest", [{ op: "move", id: list, parentId: menu }, { op: "update", id: list, set: { x: 0, y: 70 } }]);
    e.zoomToFit(800, 700);
    return { screen, button, menu, list };
  });
}

const node = (page: Page, id: string) => page.evaluate((i) => (window as any).__viewport.store.doc.nodes[i], id);

test("states are edited on the element and work on the published page", async ({ page }, info) => {
  const ids = await build(page);
  const right = page.locator(".right");
  const select = (id: string) => page.evaluate((i) => (window as any).__viewport.select([i]), id);
  const label = await page.evaluate((b) => (window as any).__viewport.doc.nodes[b].children[0], ids.button);
  const addState = (name: string) => right.getByRole("combobox", { name: "Add" }).selectOption(name);
  const rename = (words: string) => page.evaluate(([i, w]) => (window as any).__viewport.updateNodes("Text", [i], { characters: w }), [label, words] as const);

  await select(ids.button);
  await addState("Loading");
  await expect(page.locator(".state-banner")).toContainText("Loading");
  await rename("Please wait");
  // The default look is untouched: only the state changed.
  expect((await node(page, label)).characters).toBe("Click me");
  expect((await node(page, ids.button)).states[0].changes[label].characters).toBe("Please wait");
  await right.getByLabel("Then").selectOption({ label: "After 1.5 s, Default" });
  await addState("Success");
  await rename("Welcome back");
  await right.getByRole("option", { name: "Loading", exact: true }).click();
  await right.getByLabel("Then").selectOption({ label: "After 1.5 s, Success" });
  await page.screenshot({ path: info.outputPath("editing.png") });
  await page.locator(".state-banner").getByRole("button", { name: "Done" }).click();
  await right.getByRole("button", { name: "Add a click action" }).click();
  await right.getByLabel("Click again to go back").uncheck();

  await select(ids.menu);
  await addState("Open");
  await select(ids.list);
  await page.keyboard.press("Control+Shift+h");
  await expect(page.locator(".state-banner")).toContainText("Open");
  expect((await node(page, ids.list)).visible).toBe(false);
  await select(ids.menu);
  await page.locator(".state-banner").getByRole("button", { name: "Done" }).click();
  await right.getByRole("button", { name: "Add a click action" }).click();
  await right.getByLabel("Change").selectOption(ids.menu);
  await select(ids.screen);

  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Publish" }).click();
  const file = info.outputPath("site.html");
  await (await saving).saveAs(file);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(pathToFileURL(file).href);

  const shown = (id: string) => page.locator(`.bp-desktop .el[data-el="${id}"] > .state:not(.off)`);
  const button = page.locator(`.bp-desktop .el[data-el="${ids.button}"]`);
  await expect(shown(ids.button)).toHaveAttribute("data-state", "");
  await button.locator(":scope > .hit").click();
  await expect(shown(ids.button)).toHaveAttribute("data-state", "Loading");
  await expect(shown(ids.button)).toContainText("Please wait");
  await expect(shown(ids.button)).toHaveAttribute("data-state", "Success", { timeout: 4000 });

  const menu = page.locator(`.bp-desktop .el[data-el="${ids.menu}"]`);
  /** Is the menu's green list really on the screen? */
  const green = async () => {
    await page.waitForTimeout(450);
    const png = (await page.screenshot()).toString("base64");
    const blank = await page.context().newPage();
    const count = await blank.evaluate(async (data) => {
      const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob()).catch(() => null);
      const c = new OffscreenCanvas(img!.width, img!.height).getContext("2d")!;
      c.drawImage(img!, 0, 0);
      const d = c.getImageData(0, 0, img!.width, img!.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i]! < 40 && d[i + 1]! > 130 && d[i + 1]! < 175 && d[i + 2]! < 40) n++;
      return n;
    }, png);
    await blank.close();
    await page.bringToFront();
    return count;
  };
  expect(await green()).toBe(0);
  await menu.locator(":scope > .hit").click();
  await expect(shown(ids.menu)).toHaveAttribute("data-state", "Open");
  expect(await green()).toBeGreaterThan(2000);
  await page.screenshot({ path: info.outputPath("open.png") });
  await page.mouse.click(1200, 40);
  await expect(shown(ids.menu)).toHaveAttribute("data-state", "");
});

test("ready-made parts work as soon as they are dropped in", async ({ page }, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Untitled");
  await expect(page.locator("#splash")).toHaveCount(0);
  const ids = await page.evaluate(() => {
    const e = (window as any).__viewport;
    const screen = e.createShape("frame", { x: 0, y: 0, width: 1000, height: 900 }, { fills: [{ type: "solid", color: { r: 1, g: 1, b: 1, a: 1 } }] });
    const at = (key: string, x: number, y: number) => e.insert(key, { x, y });
    return { screen, toggle: at("toggle", 100, 80), dropdown: at("dropdown", 700, 100), tabs: at("tabs", 250, 200), accordion: at("accordion", 500, 500) };
  });

  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Publish" }).click();
  const file = info.outputPath("parts.html");
  await (await saving).saveAs(file);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(pathToFileURL(file).href);

  const el = (id: string) => page.locator(`.bp-desktop .el[data-el="${id}"]`).first();
  const state = (id: string) => el(id).locator(":scope > .state:not(.off)");
  const press = (id: string, part?: number) =>
    part === undefined ? el(id).locator(":scope > .hit").click() : el(id).locator(":scope > .state:not(.off) .el[data-click]").nth(part).locator(":scope > .hit").click();

  await press(ids.toggle);
  await expect(state(ids.toggle)).toHaveAttribute("data-state", "Off");
  await page.mouse.click(1250, 20);
  await expect(state(ids.toggle)).toHaveAttribute("data-state", "Off");

  await press(ids.dropdown, 0);
  await expect(state(ids.dropdown)).toHaveAttribute("data-state", "Open");
  await page.screenshot({ path: info.outputPath("dropdown.png") });
  await page.mouse.click(1250, 20);
  await expect(state(ids.dropdown)).toHaveAttribute("data-state", "");

  await press(ids.tabs, 2);
  await expect(state(ids.tabs)).toHaveAttribute("data-state", "Reviews");
  await press(ids.accordion, 1);
  await expect(state(ids.accordion)).toHaveAttribute("data-state", "Question 2");
  await page.waitForTimeout(400);
  await page.screenshot({ path: info.outputPath("parts.png") });
});

test("the phone menu opens and lists the links", async ({ page }, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: /A website/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "My website");
  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Publish" }).click();
  const file = info.outputPath("menu.html");
  await (await saving).saveAs(file);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(pathToFileURL(file).href);

  const bar = page.locator(".bp-phone .el[data-el]:has(> .state[data-state='Open'])").first();
  const button = bar.locator(":scope > .state:not(.off) .el[data-click] > .hit").first();
  await button.click();
  await expect(bar.locator(":scope > .state:not(.off)")).toHaveAttribute("data-state", "Open");
  await page.waitForTimeout(400);
  await expect(bar.locator(":scope > .state:not(.off)")).toContainText("Pricing");
  await page.screenshot({ path: info.outputPath("phone-menu.png") });
});
