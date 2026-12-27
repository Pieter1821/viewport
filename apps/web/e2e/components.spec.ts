import { expect, test } from "@playwright/test";

test("a navbar goes to the top of a website and a footer to the bottom", async ({ page }, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: /A website/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "My website");
  const sections = () =>
    page.evaluate(() => {
      const doc = (window as any).__viewport.doc;
      return doc.nodes[doc.nodes[doc.pageIds[0]].children[0]].children.map((id: string) => doc.nodes[id].name);
    });
  await page.getByRole("tab", { name: "Navigation" }).click();
  await page.getByRole("button", { name: "Add navbar" }).click();
  await page.getByRole("searchbox", { name: "Search components" }).fill("slim");
  await page.getByRole("button", { name: "Add slim footer" }).click();
  const names = await sections();
  expect(names[0]).toBe("Navbar");
  expect(names.at(-1)).toBe("Slim footer");
  await page.getByRole("searchbox", { name: "Search components" }).fill("");
  await page.getByRole("tab", { name: "Sections" }).click();
  await page.screenshot({ path: info.outputPath("library.png") });
});

test("a sidebar fills the height of a blank page on the left", async ({ page }, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Untitled");
  await page.getByRole("tab", { name: "Navigation" }).click();
  await page.getByRole("button", { name: "Add sidebar" }).click();
  const box = await page.evaluate(() => (Object.values((window as any).__viewport.doc.nodes) as any[]).find((n) => n.name === "Sidebar"));
  expect([box.x, box.y, box.height]).toEqual([0, 0, 800]);
  await page.screenshot({ path: info.outputPath("sidebar.png") });
});

test("a chosen style applies to the parts added with it", async ({ page }, info) => {
  await page.goto("/");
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
  await page.goto("/");
  await page.getByRole("button", { name: /A website/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "My website");
  await page.evaluate(() => {
    const e = (window as any).__viewport;
    const c = document.querySelector("canvas")!;
    e.zoomToFit(c.clientWidth, c.clientHeight);
  });
  await page.screenshot({ path: info.outputPath("website.png") });
});
