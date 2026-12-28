import { expect, test } from "@playwright/test";

/** Visual checks: screenshots for review plus basic brand assertions. */
test("brand and layout render in design and dev mode", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.waitForFunction(() => (window as any).__viewport);
  await page.getByRole("button", { name: "Just look around" }).click();
  await expect(page.locator("dialog.start")).toHaveCount(0);

  const logo = page.getByRole("img", { name: "Viewport" });
  await expect(logo).toBeVisible();
  const box = (await logo.boundingBox())!;
  expect(box.width).toBeGreaterThan(80);
  expect(box.height).toBeLessThan(30);

  const fav = await page.request.get("/brand/favicon-32.png");
  expect(fav.ok()).toBe(true);
  expect(fav.headers()["content-type"]).toContain("image/png");

  await page.screenshot({ path: info.outputPath("design.png") });
  await page.locator(".topbar").screenshot({ path: info.outputPath("topbar.png") });

  await page.evaluate(() => {
    const e = (window as any).__viewport;
    const card = Object.values(e.doc.nodes).find((n: any) => n.name === "Pricing card") as any;
    e.select([card.id]);
    e.set({ mode: "dev" });
  });
  await page.screenshot({ path: info.outputPath("dev.png") });
});
