import { expect, test } from "@playwright/test";

test("the landing page explains, plays and leads to the editor", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("response", (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Design it\s+and keep it\./);
  await page.getByRole("textbox", { name: "Your headline" }).fill("Fresh fish daily");
  await expect(page.locator("#sample-title")).toHaveText("Fresh fish daily");

  const toggle = page.getByRole("switch", { name: "More about client review" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("They comment and approve")).toBeVisible();

  // Every picture arrives.
  for (const image of await page.locator("img").all()) {
    await image.scrollIntoViewIfNeeded();
    await expect.poll(() => image.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.getByRole("link", { name: "Start designing" }).first().click();
  await expect(page).toHaveURL(/\/app\/$/);
  await expect(page.locator("dialog.start")).toBeVisible();
  expect(problems).toEqual([]);
});
