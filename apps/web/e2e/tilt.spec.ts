import { expect, test } from "@playwright/test";

test("a splash screen shows while loading, then leaves", async ({ page }) => {
  await page.goto("/app/", { waitUntil: "commit" });
  await expect(page.getByRole("status", { name: "Loading Viewport" })).toBeVisible();
  await expect(page.locator("#splash")).toHaveCount(0);
});

test("a card can be tilted in 3D, lined up, and a frame sized to a phone", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Untitled");
  await page.getByRole("button", { name: "Add button" }).click();
  const node = (name: string) => page.evaluate((n) => (Object.values((window as any).__viewport.doc.nodes) as any[]).find((x) => x.name === n), name);

  await page.getByRole("button", { name: "Align left" }).click();
  expect((await node("Button")).x).toBe(0);

  await page.getByRole("button", { name: "Showcase" }).click();
  expect((await node("Button")).tilt).toEqual({ x: 18, y: -22, perspective: 1200 });

  // A large tilted picture of the whole frame, to look at.
  await page.evaluate(() => {
    const e = (window as any).__viewport;
    const frame = (Object.values(e.doc.nodes) as any[]).find((n) => n.name === "Page");
    const button = (Object.values(e.doc.nodes) as any[]).find((n) => n.name === "Button");
    e.updateNodes("Grow", [button.id], { x: 300, y: 150, width: 700, height: 450, horizontalSizing: "fixed", verticalSizing: "fixed", tilt: { x: 25, y: -30, perspective: 900 } });
    e.select([button.id]);
    e.zoomToFit(880, 800, [frame.id]);
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: info.outputPath("tilt.png") });

  await page.getByRole("button", { name: "Flat" }).click();
  expect((await node("Button")).tilt).toBeUndefined();

  await page.evaluate(() => {
    const e = (window as any).__viewport;
    e.select([(Object.values(e.doc.nodes) as any[]).find((n) => n.name === "Page").id]);
  });
  await page.getByRole("combobox", { name: "Device" }).selectOption("iPhone 17");
  const frame = await node("Page");
  expect([frame.width, frame.height]).toEqual([402, 874]);
});
