import { expect, test } from "@playwright/test";

test("the top bar keeps only what is used all the time", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A website/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "My website");
  await expect(page.locator("#splash")).toHaveCount(0);
  const bar = page.locator(".topbar");
  await expect(bar.getByRole("button")).toHaveText(["", "", "Preview", "Publish", ""]);
  await expect(bar.getByRole("status")).toHaveText("Saved");

  await bar.getByRole("textbox", { name: "Project name" }).fill("Coffee shop");
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => (window as any).__viewport.doc.name)).toBe("Coffee shop");
  await bar.getByRole("button", { name: "Undo" }).click();
  expect(await page.evaluate(() => (window as any).__viewport.doc.name)).toBe("My website");

  await bar.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("menuitem").first()).toBeFocused();
  await page.screenshot({ path: info.outputPath("menu.png") });
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  await bar.getByRole("button", { name: "More" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Export as PNG" }).click();
  expect((await download).suggestedFilename()).toBe("Website.png");

  await page.setViewportSize({ width: 1024, height: 700 });
  expect(await bar.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("after saving a copy, later changes are written to that file by themselves", async ({ page }) => {
  // A stand-in for the file the person picks, which remembers what was written to it.
  await page.addInitScript(() => {
    const written: string[] = ((window as any).__written = []);
    (window as any).showSaveFilePicker = async () => ({
      name: "shop.viewport",
      getFile: async () => ({ lastModified: (window as any).__modified ?? written.length }),
      createWritable: async () => {
        let text = "";
        return { write: async (t: string) => (text = t), close: async () => written.push(text) };
      },
    });
  });
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A website/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "My website");
  await expect(page.locator("#splash")).toHaveCount(0);
  const written = () => page.evaluate(() => ((window as any).__written as string[]).map((t) => JSON.parse(t).name));
  const rename = async (to: string) => {
    await page.getByRole("textbox", { name: "Project name" }).fill(to);
    await page.keyboard.press("Enter");
  };

  await rename("Before any file");
  await page.waitForTimeout(1600);
  expect(await written()).toEqual([]);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: /^Save a copy/ }).click();
  await rename("Coffee shop");
  await expect.poll(written).toEqual(["Before any file", "Coffee shop"]);
  await expect(page.locator(".topbar").getByRole("status")).toHaveText("Saved");

  // Someone else, such as an agent, changes the file: the app must not write over it.
  await page.evaluate(() => ((window as any).__modified = 999));
  await rename("Mine, later");
  await expect(page.getByRole("alert")).toContainText("was changed outside Viewport");
  await page.getByRole("button", { name: /Not saved to file/ }).click();
  await page.waitForTimeout(500);
  expect(await written()).toEqual(["Before any file", "Coffee shop"]);
  await rename("Coffee shop");

  // A new project must not write over the old file.
  await page.getByRole("button", { name: "More" }).click();
  page.on("dialog", (d) => d.accept());
  await page.getByRole("menuitem", { name: "New project" }).click();
  await page.getByRole("button", { name: /A blank page/ }).click();
  await rename("Something else");
  await page.waitForTimeout(1600);
  expect(await written()).toEqual(["Before any file", "Coffee shop"]);
});
