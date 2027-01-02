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

    // It has its own menu; the page around it adds no second one.
    await expect(window.getByRole("link")).toHaveCount(0);
    await site.getByText("Order Fresh Today").filter({ visible: true }).first().click();
    await expect.poll(() => page.frame({ name: "bakery" })!.url()).toContain("menu.html");
    // The page around it stays where it is.
    expect(new URL(page.url()).pathname).toBe("/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  expect(errors).toEqual([]);
});

test("the screens land in one pile, and a name given at the close starts a design", async ({ page }) => {
  await page.goto("/");
  const middle = (name: string) => page.locator(`.${name}`).evaluate((c) => (({ left, width }) => left + width / 2)(c.getBoundingClientRect()));
  await expect.poll(async () => (await middle("desktop")) - (await middle("tablet"))).toBeGreaterThan(300);
  await page.evaluate(() => scrollTo({ top: innerHeight * 2.1, behavior: "instant" }));
  await expect.poll(async () => Math.abs((await middle("desktop")) - (await middle("tablet")))).toBeLessThan(20);
  await expect(page.getByRole("heading", { name: /Stop drawing\s*it three times/ })).toBeVisible();

  // The close asks for a name, and opens an empty page with that name.
  await page.getByLabel("What are you making?").fill("Corner shop");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Corner shop");
  expect(new URL(page.url()).search).toBe("");
});

test("the timelapse shows every page being designed, and can be stopped", async ({ page }) => {
  await page.goto("/");
  const number = async () => Number((await page.locator("#layers").textContent())!.replace(/\D/g, ""));
  await page.locator(".lapse").scrollIntoViewIfNeeded();
  await expect.poll(number).toBeGreaterThan(3);
  await page.locator("#lapse").evaluate((v: HTMLVideoElement) => (v.currentTime = 28));
  await expect(page.locator("#screen")).toHaveText(/^Checkout/);
  await expect.poll(number).toBeGreaterThan(2500);

  await page.locator(".film").hover();
  await page.getByRole("button", { name: "Pause the timelapse" }).click();
  const clock = () => page.locator("#lapse").evaluate((v: HTMLVideoElement) => v.currentTime);
  const stopped = await clock();
  await page.waitForTimeout(400);
  expect(await clock()).toBe(stopped);
  await expect(page.getByRole("button", { name: "Play the timelapse" })).toBeVisible();

  // The whole of it fits in the window, controls and all.
  for (const [width, height] of [[1440, 900], [1280, 720], [820, 1180]] as const) {
    await page.setViewportSize({ width, height });
    const box = (await page.locator(".lapse").boundingBox())!;
    expect(box.height, `${width}x${height}`).toBeLessThan(height - 74);
  }

  // At the end nothing is missing: as many layers as the design file has.
  const file = await (await page.request.get("/example/fold-and-ember.viewport")).json();
  const all = Object.keys(file.nodes).length - file.pageIds.length;
  await page.locator("#lapse").evaluate((v: HTMLVideoElement) => (v.currentTime = v.duration - 0.5));
  await expect.poll(number).toBe(all);
});

test("a sticker can be peeled off and moved", async ({ page }) => {
  await page.goto("/");
  const sticker = page.locator(".stickers .sticker").nth(1);
  await sticker.hover();
  await page.waitForTimeout(1500);
  const before = (await sticker.boundingBox())!;
  await page.mouse.down();
  await page.mouse.move(before.x - 200, before.y + 150, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => before.x - (await sticker.boundingBox())!.x).toBeGreaterThan(120);
});

test("light and dark follow the device, can be switched, and carry over to the docs", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-theme", "dark");
  // Each ground gets the logo made for it.
  const logo = page.locator(".bar .logo img:visible").first();
  await expect(logo).toHaveAttribute("src", "/brand/mark-small.svg");

  // The stars gather into the logo, and into something else further down.
  const stars = page.locator(".stars");
  await expect(stars).toBeVisible();
  const lit = () =>
    stars.evaluate((c: HTMLCanvasElement) => {
      const { data } = c.getContext("2d")!.getImageData(c.width * 0.5, c.height * 0.1, c.width * 0.5, c.height * 0.8);
      let n = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i]! > 60) n++;
      return n / (data.length / 4);
    });
  await expect.poll(lit).toBeGreaterThan(0.03);
  await page.locator("#example").evaluate((e) => e.scrollIntoView({ behavior: "instant" }));
  await expect.poll(lit).toBeLessThan(0.01);
  await expect(page.locator("#lapse")).toHaveAttribute("src", "/site/timelapse-dark.webm");

  await page.getByRole("button", { name: "Light mode" }).click();
  await expect(html).toHaveAttribute("data-theme", "light");
  await expect(logo).toHaveAttribute("src", "/brand/mark-small-dark.svg");
  await expect(stars).toBeHidden();
  await expect(page.getByRole("button", { name: "Dark mode" })).toBeVisible();
  await expect(page.locator("#lapse")).toHaveAttribute("src", "/site/timelapse.webm");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.goto("/docs/");
  await expect(html).toHaveAttribute("data-theme", "light");
});

test("nothing is wider than the screen in the dark", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  for (const width of [360, 820, 1440, 2200]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const title = (await page.getByRole("heading", { level: 1 }).locator(".line").last().boundingBox())!;
    expect(title.x + title.width, String(width)).toBeLessThanOrEqual(width);
  }
});

test("with motion turned off, everything is in place without scrolling for it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("html")).not.toHaveClass(/moves/);
  for (const name of [/Stop drawing/, /Watch a website/, /Made by hand/, /One file/, /And it stays yours/]) await expect(page.getByRole("heading", { name })).toBeVisible();
  expect(await page.locator("video").evaluateAll((all) => all.every((v) => (v as HTMLVideoElement).paused))).toBe(true);
});

test("the example can be published with its own Publish button", async ({ page }) => {
  // Listening from the start: on a slow machine a listener added with the key press comes too late.
  page.on("filechooser", () => {});
  await page.addInitScript(() => delete (window as any).showOpenFilePicker);
  await page.goto("/app/?new");
  await page.waitForFunction(() => (window as any).__viewport);
  await expect(page.locator("#splash")).toHaveCount(0);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.keyboard.press("Control+o")]);
  await chooser.setFiles("public/example/fold-and-ember.viewport");
  await page.waitForFunction(() => (window as any).__viewport.doc.name === "Fold & Ember");
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByRole("textbox", { name: "Your link" })).toHaveValue(/\/r\/[0-9a-f]{24}$/, { timeout: 15000 });
});
