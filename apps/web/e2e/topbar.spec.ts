import { expect, test } from "@playwright/test";

for (const width of [960, 1200, 1440])
  test(`the file and publish actions stay on screen at ${width}px`, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Just look around" }).click();
    for (const name of ["New", "Open", "Save", "Client review", "Publish", "Keys", "Design"]) {
      const control = page.locator(".topbar").getByRole(name === "Design" ? "tab" : "button", { name, exact: true });
      await expect(control).toBeInViewport({ ratio: 1 });
    }
    await page.locator(".topbar").screenshot({ path: info.outputPath("bar.png") });
  });
