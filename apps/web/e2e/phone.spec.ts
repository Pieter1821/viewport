import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 360, height: 740 }, hasTouch: true });

test("on a phone nothing is cut off, and parts and properties open from the top bar", async ({ page }, info) => {
  await page.goto("/app/");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await expect(page.locator("dialog.start")).toHaveCount(0);
  const bar = page.locator(".topbar");
  for (const control of await bar.getByRole("button").all()) {
    const box = (await control.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(360);
  }

  await bar.getByRole("button", { name: "Add and layers" }).tap();
  await page.getByRole("searchbox", { name: "Search components" }).fill("navbar");
  await page.screenshot({ path: info.outputPath("add.png") });
  await page.getByRole("button", { name: "Add navbar", exact: true }).tap();
  // The drawer closes to show what was added.
  await expect(page.getByRole("searchbox", { name: "Search components" })).toBeHidden();
  await page.screenshot({ path: info.outputPath("canvas.png") });

  await bar.getByRole("button", { name: "Properties and screens" }).tap();
  await expect(page.locator(".app .right")).toBeVisible();
  await page.screenshot({ path: info.outputPath("properties.png") });
  await page.getByRole("button", { name: "Close panel" }).tap({ position: { x: 10, y: 100 } });
  await expect(page.locator(".app .right")).toBeHidden();

  await bar.getByRole("button", { name: "More" }).tap();
  await expect(page.getByRole("menuitem", { name: "Client link" })).toBeVisible();
});
