import { expect, test } from "@playwright/test";

test("the whole bakery runs on the homepage, on a desktop and a phone", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const [name, width, height] of [["desktop", 1440, 900], ["tablet", 820, 1100], ["phone", 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const window = page.locator("#bakery");
    await window.scrollIntoViewIfNeeded();
    const site = page.frameLocator("#bakery iframe");
    await expect(site.getByText("Fold & Ember").filter({ visible: true }).first()).toBeVisible();
    await page.locator("#example").screenshot({ path: info.outputPath(`${name}.png`) });

    await window.getByRole("link", { name: "Menu" }).click();
    await expect(window.getByRole("link", { name: "Menu" })).toHaveAttribute("aria-current", "page");
    await expect(window.getByRole("link", { name: "Home" })).not.toHaveAttribute("aria-current");
    await expect.poll(() => page.frame({ name: "bakery" })!.url()).toContain("menu.html");
    // The page around it stays where it is.
    expect(new URL(page.url()).pathname).toBe("/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  expect(errors).toEqual([]);
});
