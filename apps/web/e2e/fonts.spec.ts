import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const start = async (page: Page) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A website/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "My website");
  await expect(page.locator("#splash")).toHaveCount(0);
  await page.evaluate(() => {
    const e = (window as any).__viewport;
    e.select([(Object.values(e.doc.nodes) as any[]).find((n) => n.characters === "Say what you do.").id]);
  });
};
const headline = (page: Page) => page.evaluate(() => {
  const e = (window as any).__viewport;
  const n = e.doc.nodes[e.state.selection[0]];
  return { font: n.textStyle.fontFamily, width: n.width, canUndo: e.store.undoLabel, assets: Object.keys(e.doc.assets) };
});

test("a font from the list is on the canvas and on the published page", async ({ page, context }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await start(page);
  // The default is really there, not a look-alike.
  expect(await page.evaluate(() => [...document.fonts].some((f) => f.family.replace(/"/g, "") === "Inter" && f.status === "loaded"))).toBe(true);

  await page.getByRole("combobox", { name: "Font" }).fill("Playfair Display");
  await expect.poll(async () => (await headline(page)).assets).toContain("font_playfair_display");
  await expect(page.getByText("Looks the same for every visitor.")).toBeVisible();
  await page.screenshot({ path: info.outputPath("editor.png") });

  const opening = context.waitForEvent("page");
  await page.getByRole("button", { name: "Preview" }).click();
  const preview = await opening;
  await preview.waitForLoadState();
  await preview.evaluate(() => document.fonts.ready.then(() => undefined));
  const loaded = await preview.evaluate(() => [...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "")).sort());
  expect(loaded).toEqual(["Inter", "Playfair Display"]);
  await preview.screenshot({ path: info.outputPath("page.png") });

  // One step back gives the old font.
  await page.keyboard.press("Control+z");
  expect((await headline(page)).font).toBe("Inter");
  expect(errors).toEqual([]);
});

test("a font file can be added, and a file that is no font is refused", async ({ page }) => {
  await start(page);
  const file = readFileSync("node_modules/@fontsource-variable/caveat/files/caveat-latin-wght-normal.woff2");
  const before = (await headline(page)).width;
  await page.getByLabel("Font file").setInputFiles({ name: "My_Brand-Bold.woff2", mimeType: "font/woff2", buffer: file });
  await expect.poll(async () => (await headline(page)).font).toBe("My Brand");
  await expect.poll(async () => (await headline(page)).width).not.toBe(before);
  const font = await page.evaluate(() => (Object.values((window as any).__viewport.doc.assets) as any[]).find((a) => a.font)?.font);
  expect(font).toEqual({ family: "My Brand", weight: "700" });

  await page.getByLabel("Font file").setInputFiles({ name: "Broken.ttf", mimeType: "font/ttf", buffer: Buffer.from("not a font") });
  await expect(page.getByRole("alert")).toContainText("not a font this browser can read");
  expect((await headline(page)).font).toBe("My Brand");
});
