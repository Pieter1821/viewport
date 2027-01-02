import { expect, test, type Page } from "@playwright/test";

/** The example bakery in the docs: every page is published from the design file, and its parts work. */

const words = (page: Page, text: string) => page.getByText(text, { exact: true }).filter({ visible: true }).first();
const press = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first().click();

// The first visit publishes the whole site, which takes a few seconds.
test.slow();

test("every page of the example opens, fits and leads to the others, on a desktop and a phone", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const file of ["", "menu.html", "product.html", "custom-cakes.html", "visit-us.html", "checkout.html", "design-system.html"]) {
      expect((await page.goto(`/example/${file}`))!.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 }).filter({ visible: true })).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${file} at ${width}`).toBeLessThanOrEqual(width);
    }
  }
  await press(page, "Menu");
  await page.getByRole("link", { name: "Visit us" }).filter({ visible: true }).first().click();
  await expect(page).toHaveURL(/visit-us\.html$/);
  expect(problems).toEqual([]);
});

test("the example's box, menu, cake form and checkout answer", async ({ page }) => {
  await page.goto("/example/");
  await press(page, "Your box (6)");
  await press(page, "Apply");
  await expect(words(page, "R372.60")).toBeVisible();
  // The dimmed page covers the whole page behind the drawer.
  const covered = await page.evaluate(() => [...document.querySelectorAll("[data-state=Open]")].some((e) => e.getBoundingClientRect().height >= document.documentElement.scrollHeight - 1));
  expect(covered).toBe(true);

  await page.goto("/example/menu.html");
  await words(page, "Gluten-Free").click();
  await expect(words(page, "Pumpkin seed loaf")).toBeVisible();
  await expect(words(page, "Butter croissant")).toBeHidden();

  await page.goto("/example/product.html");
  await press(page, "One more");
  await press(page, "One more");
  await expect(words(page, "R204")).toBeVisible();

  await page.goto("/example/custom-cakes.html");
  await words(page, "18").click();
  await expect(words(page, "Thursday 18 February")).toBeVisible();
  await press(page, "60 guests");
  await expect(words(page, "60 guests")).toBeVisible();

  await page.goto("/example/checkout.html");
  await words(page, "Local Courier Delivery").click();
  await expect(words(page, "R474.00")).toBeVisible();
});

test("the docs show the example at work", async ({ page }) => {
  await page.goto("/docs/example/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("A full example website");
  const film = page.locator("article video").first();
  await film.scrollIntoViewIfNeeded();
  await expect.poll(() => film.evaluate((v: HTMLVideoElement) => v.currentTime)).toBeGreaterThan(0);
  for (const picture of await page.locator("article img").all()) {
    await picture.scrollIntoViewIfNeeded();
    await expect.poll(() => picture.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  }
});
