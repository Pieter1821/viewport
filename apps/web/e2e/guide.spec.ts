import { expect, test } from "@playwright/test";

test("the guide is reached from the landing page and the editor, and reads on a phone", async ({ page, context }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/");
  await page.locator("footer").getByRole("link", { name: "Guide" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Guide");
  // Every entry in the contents has a section to land on.
  for (const link of await page.getByRole("navigation", { name: "Contents" }).getByRole("link").all()) {
    await expect(page.locator((await link.getAttribute("href"))!)).toHaveCount(1);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await page.goto("/app/");
  await page.getByRole("button", { name: "More" }).click();
  const opening = context.waitForEvent("page");
  await page.getByRole("menuitem", { name: "Guide" }).click();
  await expect((await opening).getByRole("heading", { level: 1 })).toHaveText("Guide");
  expect(problems).toEqual([]);
});
