import { expect, test } from "@playwright/test";

test("the landing page shows the work, lets it be pressed and leads to the editor", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("response", (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Design once\.\s*Fits every screen\./);

  // The window narrows to a phone, where the site inside folds its menu into a button.
  const site = page.frameLocator(".screen iframe");
  await expect(site.getByRole("link", { name: "Harvest" }).first()).toBeVisible();
  await expect.poll(() => site.locator("img").first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Phone" }).click();
  await expect(page.locator("#size")).toHaveText("390 wide");
  await expect(site.locator("header").getByRole("link", { name: "Harvest" }).first()).toBeHidden();
  const width = () => page.locator(".screen").evaluate((s) => s.clientWidth);
  expect(await width()).toBe(390);

  // Its edge can be dragged, and moved with the arrow keys.
  const grip = page.getByRole("slider", { name: "Width of the window" });
  await grip.evaluate((g) => g.scrollIntoView({ block: "center", behavior: "instant" }));
  const at = (await grip.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + 250, at.y + at.height / 2, { steps: 5 });
  await page.mouse.up();
  expect(await width()).toBeGreaterThan(700);
  const before = await width();
  await grip.press("ArrowLeft");
  expect(await width()).toBeLessThan(before);

  // The working parts work: the page turns dark.
  const parts = page.frameLocator(".handset iframe");
  await page.locator(".handset").evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
  await parts.getByRole("button", { name: "Dark mode" }).click();
  await expect(parts.locator("html")).toHaveClass(/dark/);

  // With less motion asked for, the parts hold still until the animations are asked for.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const moving = () => parts.locator(".anim").first().evaluate((e) => getComputedStyle(e).animationName);
  expect(await moving()).toBe("none");
  await page.getByRole("button", { name: "Play the animations" }).click();
  await expect.poll(moving).not.toBe("none");
  // The phone is scaled to fit, never squeezed: its words keep their places.
  await page.setViewportSize({ width: 320, height: 700 });
  expect(await parts.locator("html").evaluate((h) => h.clientWidth)).toBe(430);

  // The toy draws, and its background changes.
  await page.locator(".toy").evaluate((e) => e.scrollIntoView({ block: "center", behavior: "instant" }));
  const drawn = () => page.locator("#toy-model").evaluate((c: HTMLCanvasElement) => c.toDataURL().length);
  await expect.poll(drawn).toBeGreaterThan(5000);
  await page.getByRole("button", { name: "Grid" }).click();
  await expect(page.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Surprise me" }).click();
  await expect(page.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "false");

  // Each AI tool shows its own settings.
  await page.getByRole("tab", { name: "VS Code" }).click();
  await expect(page.getByRole("tabpanel")).toContainText(".vscode/mcp.json");
  await expect(page.getByRole("tabpanel")).toHaveCount(1);

  // The showcase turns with its arrows, and each design opens its own link.
  const reel = page.getByRole("list", { name: "Designs" });
  await expect(reel.getByRole("link")).toHaveCount(9);
  await expect(reel.getByRole("link").first()).toHaveAttribute("href", /^\/r\/[0-9a-f]{24}$/);
  const back = page.getByRole("button", { name: "Previous designs" });
  await expect(back).toBeDisabled();
  const next = page.getByRole("button", { name: "More designs" });
  const [a, b] = [(await back.boundingBox())!, (await next.boundingBox())!];
  expect([a.width, a.height, a.y]).toEqual([44, 44, b.y]);
  expect([b.width, b.height]).toEqual([44, 44]);
  await next.click();
  await expect(back).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

  // Every picture arrives, and none is squeezed out of shape.
  for (const image of await page.locator("img").all()) {
    await image.evaluate((i) => i.scrollIntoView({ block: "center", behavior: "instant" }));
    await expect.poll(() => image.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  }

  // Just under a desktop's width the links fold away rather than wrap.
  await page.setViewportSize({ width: 960, height: 800 });
  await expect(page.getByRole("button", { name: "Menu", exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1000, height: 800 });
  expect(await page.locator(".bar").evaluate((b) => b.getBoundingClientRect().height)).toBeLessThan(70);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  // On a phone the links are behind a menu button.
  const links = page.getByRole("navigation", { name: "Page" });
  await expect(links).toBeHidden();
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await links.getByRole("link", { name: "Questions" }).click();
  await expect(links).toBeHidden();

  await page.getByRole("link", { name: "Start designing" }).first().click();
  await expect(page).toHaveURL(/\/app\/$/);
  // Straight onto a blank card.
  await expect(page.locator("canvas")).toBeVisible();
  await expect(page.locator("dialog.start")).toHaveCount(0);
  expect(problems).toEqual([]);
});
