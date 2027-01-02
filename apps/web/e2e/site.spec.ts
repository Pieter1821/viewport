import { expect, test } from "@playwright/test";

test("the landing page shows the work, lets it be pressed and leads to the editor", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("response", (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Design websites\.\s*For every screen\./);

  // The bakery in the opening starts as a phone, and scrolling makes it a desktop.
  await expect(page.locator("#size")).toHaveText("390 wide");
  await page.getByRole("navigation", { name: "Page" }).getByRole("link", { name: "Example" }).click();
  await expect(page.locator("#size")).toHaveText("1280 wide");
  const site = page.frameLocator("#example iframe");
  await expect(site.getByText("Your box (6)", { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect.poll(() => site.locator("img").first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  // On a phone the site inside folds its menu into a button.
  await page.getByRole("button", { name: "Phone" }).click();
  await expect(page.locator("#size")).toHaveText("390 wide");
  await expect(site.getByText("Your box (6)", { exact: true }).filter({ visible: true })).toHaveCount(0);
  const width = () => page.locator("#example .screen").evaluate((s) => s.clientWidth);
  expect(await width()).toBeLessThan(460);

  // Its edge can be dragged, and moved with the arrow keys.
  const grip = page.getByRole("slider", { name: "Width of the window" });
  const at = (await grip.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + 250, at.y + at.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(await width()).toBeGreaterThan(700);
  const before = await width();
  await grip.press("ArrowLeft");
  expect(await width()).toBeLessThan(before);

  // The bar holds four links and one action, and nothing else.
  await expect(page.getByRole("navigation", { name: "Page" }).getByRole("link")).toHaveText(["Timelapse", "Example", "Docs", "GitHub"]);
  await expect(page.locator("header").getByRole("button")).toHaveCount(0);

  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  // Every picture arrives, in the dark and by day.
  for (const colorScheme of ["dark", "light"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator("html")).toHaveAttribute("data-theme", colorScheme);
    for (const image of await page.locator("img:visible").all()) {
      await image.evaluate((i) => i.scrollIntoView({ block: "center", behavior: "instant" }));
      await expect.poll(() => image.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    }
  }

  // The notices of everything shipped travel with the site.
  const notices = await (await page.request.get("/licences.txt")).text();
  for (const name of ["lucide-static", "react-dom", "@fontsource-variable/inter", "Copyright"]) expect(notices).toContain(name);

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  // On a phone the links are at the foot of the page.
  await expect(page.getByRole("navigation", { name: "Page" })).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Docs" })).toHaveAttribute("href", "/docs/");

  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  // The bar has a menu button instead of Start designing. Its sidebar closes by itself, by Escape, and by going somewhere.
  await expect(page.locator(".bar").getByRole("link", { name: "Start designing" })).toBeHidden();
  const side = page.getByRole("navigation", { name: "Menu" });
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await expect(side).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(side).toBeHidden();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await side.getByRole("link", { name: "Paintings" }).click();
  await expect(side).toBeHidden();
  await expect(page.getByRole("heading", { name: /Painted here/ })).toBeInViewport();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await side.getByRole("link", { name: "Open the editor" }).click();
  await expect(page).toHaveURL(/\/app\/$/);
  // Straight onto a blank card.
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.locator("dialog.start")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("the client link picture is never cut off at the side", async ({ page }) => {
  for (const width of [1440, 1000, 600, 360]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const picture = page.getByRole("img", { name: /opened from a client link/ });
    await picture.scrollIntoViewIfNeeded();
    // Wait for the styling, then compare its shape with the file's own.
    await expect.poll(() => picture.evaluate((i: HTMLImageElement) => i.naturalWidth && Math.abs(i.clientWidth / i.clientHeight - i.naturalWidth / i.naturalHeight)), { message: String(width) }).toBeLessThan(0.02);
    const fits = await picture.evaluate((i) => i.getBoundingClientRect().right <= i.parentElement!.getBoundingClientRect().right && i.getBoundingClientRect().top >= i.parentElement!.getBoundingClientRect().top);
    expect(fits, String(width)).toBe(true);
  }
});

test("a wrong address leads back to the site", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await page.goto("/404.html");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This page does not exist.");
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await expect(page.getByRole("link", { name: "Open the editor" })).toHaveAttribute("href", "/app/");
  await expect(page.getByRole("link", { name: "Read the docs" })).toHaveAttribute("href", "/docs/");
  await page.getByRole("link", { name: "Go to the front page" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Design websites/);
});
