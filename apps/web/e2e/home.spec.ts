import { expect, test } from "@playwright/test";

test("the whole bakery runs on the homepage, on a desktop and a phone", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const [name, width, height] of [["desktop", 1440, 900], ["tablet", 820, 1100], ["phone", 390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const window = page.locator("#example");
    const site = page.frameLocator("#example iframe");
    await expect(site.getByText("Fold & Ember").filter({ visible: true }).first()).toBeVisible();
    // It leaves the scrolling alone until it is pressed.
    await page.mouse.move(width / 2, height * 0.8);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(200);
    await page.getByRole("button", { name: "Try it" }).click();
    await page.screenshot({ path: info.outputPath(`${name}.png`) });

    // It has its own menu; the page around it adds no second one.
    await expect(window.getByRole("link")).toHaveCount(0);
    // The scroll still moves and widens the window for a moment; a press meant for a button would land beside it.
    const place = async () => JSON.stringify(await page.locator("#example iframe").boundingBox());
    await expect.poll(async () => { const before = await place(); await page.waitForTimeout(250); return before === (await place()); }).toBe(true);
    await site.getByText("Order Fresh Today").filter({ visible: true }).first().click();
    await expect.poll(() => page.frame({ name: "bakery" })!.url()).toContain("menu.html");
    // The page around it stays where it is.
    expect(new URL(page.url()).pathname).toBe("/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  expect(errors).toEqual([]);
});

test("scrolling grows the website from a phone to a desktop, and a name given at the close starts a design", async ({ page }) => {
  await page.goto("/");
  const part = (of: number) => page.locator(".opening").evaluate((o, of) => scrollTo({ top: ((o as HTMLElement).offsetHeight - innerHeight) * of, behavior: "instant" }), of);
  const size = page.locator("#size");
  await expect(size).toHaveText("390 wide");
  await part(0.55);
  await expect(size).toHaveText("834 wide");
  await expect(page.locator(".after")).toHaveText("Tablet");
  await part(0.95);
  await expect(size).toHaveText("1280 wide");
  await part(0.28);
  await expect(size).toHaveText("390 wide");
  await expect(page.getByRole("heading", { name: /One design\.\s*Three screens/ })).toBeVisible();

  // The close asks for a name, and opens an empty page with that name.
  await page.getByLabel("What are you making?").fill("Corner shop");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Corner shop");
  expect(new URL(page.url()).search).toBe("");
});

test("scrolling moves the timelapse through every page being designed", async ({ page }) => {
  await page.goto("/");
  const number = async () => Number((await page.locator("#layers").textContent())!.replace(/\D/g, ""));
  const clock = () => page.locator("#lapse").evaluate((v: HTMLVideoElement) => v.currentTime);
  /** Scroll to a part of the way through it. */
  const to = (part: number) =>
    page.locator(".reel").evaluate((reel, part) => scrollTo({ top: reel.getBoundingClientRect().top + scrollY - 70 + (reel.clientHeight - innerHeight) * part, behavior: "instant" }), part);
  const settled = async () => {
    await expect.poll(async () => { const a = await clock(); await page.waitForTimeout(250); return (await clock()) - a; }, { timeout: 15000 }).toBe(0);
    return clock();
  };

  await to(0.05);
  await expect.poll(number).toBeGreaterThan(20);
  // It holds still when the page does.
  const early = await settled();
  await to(0.65);
  await expect(page.locator("#screen")).toHaveText(/^Checkout/);
  await expect.poll(number).toBeGreaterThan(2500);
  expect(await settled()).toBeGreaterThan(early + 15);
  await to(0.05);
  expect(Math.abs((await settled()) - early)).toBeLessThan(0.3);

  // The whole of it fits in the window, controls and all.
  for (const [width, height] of [[1440, 900], [1280, 720], [820, 1180]] as const) {
    await page.setViewportSize({ width, height });
    const box = (await page.locator(".lapse").boundingBox())!;
    expect(box.height, `${width}x${height}`).toBeLessThan(height - 74);
  }

  // At the end nothing is missing: as many layers as the design file has.
  const file = await (await page.request.get("/example/fold-and-ember.viewport")).json();
  const all = Object.keys(file.nodes).length - file.pageIds.length;
  await to(1);
  await expect.poll(number).toBe(all);
});

test("a sticker can be peeled off and moved", async ({ page }) => {
  await page.goto("/");
  const sticker = page.locator(".part .sticker").first();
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
  // A few stars, and not so many that they get in the way of the words.
  await expect.poll(lit).toBeGreaterThan(0.0003);
  // Where there is no third dimension they make the logo there, on purpose, so there are more.
  const solid = await page.evaluate(() => document.documentElement.classList.contains("solid"));
  expect(await lit()).toBeLessThan(solid ? 0.02 : 0.05);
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
  for (const name of [/One design/, /Watch a website/, /Made by hand/, /And it stays yours/]) await expect(page.getByRole("heading", { name })).toBeVisible();
  expect(await page.locator("video").evaluateAll((all) => all.every((v) => (v as HTMLVideoElement).paused))).toBe(true);
  // The timelapse has a button instead.
  await page.locator(".film").hover();
  await page.getByRole("button", { name: "Play the timelapse" }).click();
  await page.getByRole("button", { name: "Pause the timelapse" }).click();
  await expect(page.getByRole("button", { name: "Play the timelapse" })).toBeVisible();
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

test("flowers drawn on the homepage come along to the editor as layers", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  const board = page.locator(".board");
  await board.scrollIntoViewIfNeeded();
  await expect(board).toHaveClass(/ready/);
  const open = page.locator(".easel .open");
  await expect(open).toHaveText("Open an empty page");

  // Drawn by hand, taken back, and drawn again.
  await board.evaluate((b) => scrollBy({ top: b.getBoundingClientRect().top - 100, behavior: "instant" }));
  const box = (await board.boundingBox())!;
  const draw = async () => {
    await page.mouse.move(box.x + 200, box.y + 100);
    await page.mouse.down();
    await page.mouse.move(box.x + 320, box.y + 160, { steps: 8 });
    await page.mouse.up();
  };
  await page.getByRole("button", { name: "Red", exact: true }).click();
  await draw();
  await expect(open).toHaveText("Keep drawing in the editor");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(open).toHaveText("Open an empty page");
  await draw();
  await page.getByRole("button", { name: "Grow one for me" }).click();
  await page.waitForTimeout(900);

  await page.getByLabel("What are you making?").fill("My vase");
  await open.click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "My vase");
  const layers = await page.evaluate(() => (Object.values((window as any).__viewport.doc.nodes) as any[]).filter((n) => n.type === "vector").map((n) => n.fills[0].color));
  expect(layers.length).toBeGreaterThan(25);
  expect(layers.some((c) => Math.abs(c.r - 229 / 255) < 0.01 && Math.abs(c.g - 50 / 255) < 0.01)).toBe(true);
  expect(errors).toEqual([]);
});

test("the line in three dimensions is drawn, and the page works without it", async ({ page, browser }) => {
  await page.goto("/");
  // A browser without a graphics chip, as in CI, gets the painted ribbons and a page that scrolls well.
  const chip = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const info = gl?.getExtension("WEBGL_debug_renderer_info");
    return !!gl && !!info && !/swiftshader|llvmpipe|software|basic render/i.test(String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)));
  });
  if (!chip) {
    await expect(page.locator(".line3d")).toBeHidden();
    await expect(page.locator(".ribbon").first()).toBeVisible();
    return;
  }
  await expect(page.locator(".line3d")).toBeVisible();
  // Something is painted in it: read from a picture, as the drawing itself is thrown away after every frame.
  await expect.poll(async () => (await page.locator(".line3d").screenshot()).length, { timeout: 15000 }).toBeGreaterThan(40_000);
  const calm = await (await browser.newContext({ reducedMotion: "reduce" })).newPage();
  await calm.goto("/");
  await expect(calm.locator(".line3d")).toBeHidden();
  await expect(calm.locator(".opening .ribbon")).toBeVisible();
});
