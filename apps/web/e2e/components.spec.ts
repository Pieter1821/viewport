import { expect, test } from "@playwright/test";

test("a navbar goes to the top of a website and a footer to the bottom", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A website/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "My website");
  const sections = () =>
    page.evaluate(() => {
      const doc = (window as any).__viewport.doc;
      return doc.nodes[doc.nodes[doc.pageIds[0]].children[0]].children.map((id: string) => doc.nodes[id].name);
    });
  await page.getByRole("tab", { name: "Navigation" }).click();
  await page.getByRole("button", { name: "Add navbar" }).click();
  await page.getByRole("searchbox", { name: "Search components" }).fill("footer");
  await page.getByRole("button", { name: "Add footer", exact: true }).click();
  const names = await sections();
  expect(names[0]).toBe("Navbar");
  expect(names.at(-1)).toBe("Footer");
  await page.getByRole("searchbox", { name: "Search components" }).fill("");
  await page.getByRole("tab", { name: "Sections" }).click();
  await page.screenshot({ path: info.outputPath("library.png") });
});

test("a sidebar fills the height of a blank page on the left", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Untitled");
  await page.getByRole("tab", { name: "Navigation" }).click();
  await page.getByRole("button", { name: "Add sidebar" }).click();
  const box = await page.evaluate(() => (Object.values((window as any).__viewport.doc.nodes) as any[]).find((n) => n.name === "Sidebar"));
  expect([box.x, box.y, box.height]).toEqual([0, 0, 800]);
  await page.screenshot({ path: info.outputPath("sidebar.png") });
});

test("a chosen style applies to the parts added with it", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Untitled");
  await page.getByRole("combobox", { name: "Style" }).selectOption("signal");
  await page.getByRole("tab", { name: "Sections" }).click();
  await page.screenshot({ path: info.outputPath("signal.png") });
  await page.getByRole("tab", { name: "Basics" }).click();
  await page.getByRole("button", { name: "Add button" }).click();
  const radius = await page.evaluate(() => (Object.values((window as any).__viewport.doc.nodes) as any[]).find((n) => n.name === "Button").cornerRadius);
  expect(radius).toBe(6);
});

test("the website template looks finished", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A website/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "My website");
  await page.evaluate(() => {
    const e = (window as any).__viewport;
    const c = document.querySelector("canvas")!;
    e.zoomToFit(c.clientWidth, c.clientHeight);
  });
  await page.screenshot({ path: info.outputPath("website.png") });
});

const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="60"><rect width="240" height="60" fill="#c00"/></svg>`;

test("one logo upload dresses every brand spot, including parts added later", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A website/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "My website");
  const logos = () => page.evaluate(() => (Object.values((window as any).__viewport.doc.nodes) as any[]).filter((n) => n.name === "Logo").map((n) => n.type));
  await page.getByLabel("Logo file").setInputFiles({ name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from(LOGO) });
  await expect.poll(logos).toEqual(["image", "image"]);
  await page.getByRole("tab", { name: "Navigation" }).click();
  await page.getByRole("button", { name: "Add sidebar" }).click();
  expect(await logos()).toEqual(["image", "image", "image"]);
  await page.screenshot({ path: info.outputPath("logo.png") });
  await page.keyboard.press("Control+z");
  expect(await logos()).toHaveLength(2);
});

test("a placed component changes variant from a dropdown and keeps your words", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Untitled");
  await page.getByRole("button", { name: "Add button" }).click();
  const button = () =>
    page.evaluate(() => {
      const doc = (window as any).__viewport.doc;
      const b = (Object.values(doc.nodes) as any[]).find((n) => n.component?.key === "button");
      return { id: b.id, radius: b.cornerRadius, opacity: b.opacity, height: b.height, words: doc.nodes[b.children[0]].characters };
    });
  await page.evaluate(() => {
    const e = (window as any).__viewport;
    const label = (Object.values(e.doc.nodes) as any[]).find((n) => n.name === "Button label");
    e.updateNodes("Edit text", [label.id], { characters: "Book a table" });
  });
  const before = await button();
  await page.getByRole("combobox", { name: "Size" }).selectOption("Large");
  await page.getByRole("combobox", { name: "State" }).selectOption("Disabled");
  const after = await button();
  expect([after.id, after.words, after.opacity]).toEqual([before.id, "Book a table", 0.45]);
  expect(after.height).toBeGreaterThan(before.height);
  await page.screenshot({ path: info.outputPath("variants.png") });
});

test("a logo file with wide empty margins is cropped, and can be made bigger", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A website/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "My website");
  // A 300 x 60 mark in the middle of a 1000 x 700 transparent file.
  const png = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1000;
    c.height = 700;
    const x = c.getContext("2d")!;
    x.fillStyle = "#c00";
    x.fillRect(350, 320, 300, 60);
    return c.toDataURL("image/png").split(",")[1]!;
  });
  await page.getByLabel("Logo file").setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: Buffer.from(png, "base64") });
  const logo = () =>
    page.evaluate(() => {
      const doc = (window as any).__viewport.doc;
      const all = (Object.values(doc.nodes) as any[]).filter((n) => n.name === "Logo");
      const names = (Object.values(doc.nodes) as any[]).filter((n) => n.name === "Name" && doc.nodes[n.parentId].name === "Brand");
      return { sizes: all.map((n) => `${n.width}x${n.height}`), namesShown: names.filter((n) => n.visible).length };
    });
  await expect.poll(logo).toEqual({ sizes: ["200x40", "200x40"], namesShown: 0 });
  await page.evaluate(() => {
    const e = (window as any).__viewport;
    const slot = (Object.values(e.doc.nodes) as any[]).find((n) => n.name === "Logo");
    e.select([slot.id]);
    e.zoomToFit(900, 700, [e.doc.nodes[e.doc.nodes[slot.parentId].parentId].id]);
  });
  await page.getByRole("button", { name: "Bigger logo" }).click();
  expect((await logo()).sizes).toEqual(["240x48", "240x48"]);
  await page.screenshot({ path: info.outputPath("bigger.png") });
});
