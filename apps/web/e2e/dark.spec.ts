import { expect, test } from "@playwright/test";
import { pathToFileURL } from "node:url";

test("a dark mode switch turns the whole site dark, on the canvas and on the live page", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A website/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "My website");
  await expect(page.locator("#splash")).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Preview colours" })).toHaveCount(0);

  await page.evaluate(() => {
    const e = (window as any).__viewport;
    const nav = Object.values(e.doc.nodes).find((n: any) => n.name === "Navbar") as any;
    const screen = e.doc.nodes[nav.parentId];
    e.zoomToFit(850, 750);
    e.insert("theme-switch", { x: screen.x + nav.x + nav.width / 2 + 230, y: screen.y + nav.y + nav.height / 2 });
    e.select([]);
  });
  await page.getByRole("group", { name: "Preview colours" }).getByRole("button", { name: "Dark" }).click();
  await expect(page.locator(".right")).toContainText("Dark mode colours");
  await page.waitForTimeout(300);
  await page.screenshot({ path: info.outputPath("canvas-dark.png") });
  // Looking at dark mode does not change the design.
  expect(await page.evaluate(() => Object.values((window as any).__viewport.doc.nodes).some((n: any) => n.fills[0]?.color?.r > 0.99))).toBe(true);

  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Download files" }).click();
  const file = info.outputPath("site.html");
  await (await saving).saveAs(file);
  const url = pathToFileURL(file).href;
  const root = page.locator("html");
  for (const [name, width, height] of [["desktop", 1280, 800], ["phone", 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto(url);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(root).not.toHaveClass(/dark/);
    await page.screenshot({ path: info.outputPath(`${name}-light.png`) });
    await page.getByRole("button", { name: "Dark mode" }).click();
    await expect(root).toHaveClass(/dark/);
    await page.waitForTimeout(350);
    await page.screenshot({ path: info.outputPath(`${name}-dark.png`) });
    // The choice is remembered.
    await page.reload();
    await expect(root).toHaveClass(/dark/);
  }

  // A first visitor whose device is dark starts dark.
  await page.evaluate(() => localStorage.clear());
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(root).toHaveClass(/dark/);
});

test("a black logo gets a warning, and its light version shows in dark mode", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Untitled");
  await expect(page.locator("#splash")).toHaveCount(0);
  /** A ring on nothing, in one colour. */
  const logo = async (colour: string) => ({
    name: `${colour}.png`,
    mimeType: "image/png",
    buffer: Buffer.from(
      await page.evaluate(async (c) => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 128;
        const ctx = canvas.getContext("2d")!;
        ctx.strokeStyle = c;
        ctx.lineWidth = 16;
        ctx.arc(64, 64, 48, 0, Math.PI * 2);
        ctx.stroke();
        return canvas.toDataURL().split(",")[1]!;
      }, colour),
      "base64",
    ),
  });
  await page.evaluate(async (data) => {
    const e = (window as any).__viewport;
    const screen = e.createShape("frame", { x: 0, y: 0, width: 600, height: 400 }, { fills: [{ type: "solid", color: { r: 1, g: 1, b: 1, a: 1 } }] });
    const file = new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], "logo.png", { type: "image/png" });
    await e.insertImage(file, { x: 200, y: 200 });
    e.insert("theme-switch", { x: 500, y: 40 });
    e.select([e.doc.nodes[screen].children.find((c: string) => e.doc.nodes[c].type === "image")]);
  }, (await logo("#000000")).buffer.toString("base64"));

  const right = page.locator(".right");
  await expect(right).toContainText("hard to see on a dark background");
  await right.locator('input[type="file"]').setInputFiles(await logo("#ffffff"));
  await expect(right.getByRole("button", { name: "Remove it" })).toBeVisible();
  await expect(right).not.toContainText("hard to see");

  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Download files" }).click();
  const file = info.outputPath("logo.html");
  await (await saving).saveAs(file);
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto(pathToFileURL(file).href);
  await expect(page.locator("img.vp-light")).toBeVisible();
  await expect(page.locator("img.vp-dark")).toBeHidden();
  await page.evaluate(() => localStorage.clear());
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(page.locator("img.vp-dark")).toBeVisible();
  await expect(page.locator("img.vp-light")).toBeHidden();
});
