import { expect, test } from "@playwright/test";

test("light mode covers the chrome and canvas and is remembered", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A website/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "My website");
  const canvasPixel = () => page.evaluate(() => [...document.querySelector("canvas")!.getContext("2d")!.getImageData(4, 4, 1, 1).data.slice(0, 3)]);
  await expect.poll(canvasPixel).toEqual([8, 9, 10]);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Light appearance" }).click();
  await expect.poll(canvasPixel).toEqual([213, 216, 222]);
  await page.screenshot({ path: info.outputPath("light.png") });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});
