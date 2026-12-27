import { expect, test } from "@playwright/test";

test("the landing page shows the work, lets it be moved and leads to the editor", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  page.on("response", (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`));

  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Design once\.\s*Fits every screen\./);

  // The window narrows to a phone, where the site inside folds its menu into a button.
  const site = page.frameLocator("iframe");
  await expect(site.getByRole("link", { name: "Visiting us" }).first()).toBeVisible();
  await page.getByRole("button", { name: "Phone" }).click();
  await expect(page.locator("#size")).toHaveText("390 wide");
  await expect(site.locator("header").getByRole("link", { name: "Visiting us" }).first()).toBeHidden();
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

  // The artwork can be picked up and moved.
  const tile = page.locator(".tile").first();
  await tile.evaluate((t) => t.scrollIntoView({ block: "center", behavior: "instant" }));
  const from = (await tile.boundingBox())!;
  await page.mouse.move(from.x + from.width - 30, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width + 170, from.y + from.height / 2 + 40, { steps: 5 });
  await page.mouse.up();
  expect((await tile.boundingBox())!.x).toBeGreaterThan(from.x + 150);

  // Every picture arrives, and none is squeezed out of shape.
  for (const image of await page.locator("img").all()) {
    await image.evaluate((i) => i.scrollIntoView({ block: "center" }));
    await expect.poll(() => image.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  }
  const phone = page.getByRole("img", { name: "The same website on a phone" });
  expect(await phone.evaluate((i: HTMLImageElement) => Math.abs(i.clientWidth / i.clientHeight - i.naturalWidth / i.naturalHeight))).toBeLessThan(0.02);

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.getByRole("link", { name: "Start designing" }).first().click();
  await expect(page).toHaveURL(/\/app\/$/);
  await expect(page.locator("dialog.start")).toBeVisible();
  expect(problems).toEqual([]);
});
