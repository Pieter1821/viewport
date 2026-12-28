import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

test("on a phone nothing is cut off, and parts and properties open from the top bar", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await expect(page.locator("dialog.start")).toHaveCount(0);
  const bar = page.locator(".topbar");
  for (const control of await bar.getByRole("button").all()) {
    const box = (await control.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(360);
  }

  // The logo leads home.
  await expect(bar.getByRole("link", { name: "Viewport" })).toHaveAttribute("href", "/");

  await bar.getByRole("button", { name: "Add and layers" }).tap();
  // The design stays in view above the panel.
  const canvas = (await page.locator("canvas").boundingBox())!;
  expect(canvas.height).toBeGreaterThan(180);
  expect((await page.locator(".app .left").boundingBox())!.y).toBeGreaterThanOrEqual(canvas.y + canvas.height - 1);
  await page.getByRole("searchbox", { name: "Search components" }).fill("navbar");
  await page.screenshot({ path: info.outputPath("add.png") });
  await page.getByRole("button", { name: "Add navbar", exact: true }).tap();
  // The drawer closes to show what was added.
  await expect(page.getByRole("searchbox", { name: "Search components" })).toBeHidden();
  await page.screenshot({ path: info.outputPath("canvas.png") });

  await bar.getByRole("button", { name: "Properties and screens" }).tap();
  await expect(page.locator(".app .right")).toBeVisible();
  await page.screenshot({ path: info.outputPath("properties.png") });
  // The panel fills the width, and the same button closes it.
  expect((await page.locator(".app .right").boundingBox())!.width).toBe(360);
  await bar.getByRole("button", { name: "Properties and screens" }).tap();
  await expect(page.locator(".app .right")).toBeHidden();

  await bar.getByRole("button", { name: "More" }).tap();
  await expect(page.getByRole("menuitem", { name: "Download files" })).toBeVisible();
});
