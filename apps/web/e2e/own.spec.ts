import { expect, test } from "@playwright/test";

test("a component of your own is placed again and follows the original", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Untitled");
  await expect(page.locator("#splash")).toHaveCount(0);
  await page.getByRole("button", { name: "Add button" }).click();
  await page.getByRole("button", { name: "Make reusable" }).click();
  await page.getByRole("tab", { name: "Yours" }).click();
  await page.getByRole("button", { name: "Place Button" }).click();

  const buttons = () =>
    page.evaluate(() => {
      const doc = (window as any).__viewport.doc;
      return (Object.values(doc.nodes) as any[])
        .filter((n) => n.name === "Button")
        .sort((a, b) => Number(!a.reusable) - Number(!b.reusable))
        .map((b) => ({ id: b.id, radius: b.cornerRadius, words: doc.nodes[b.children[0]].characters }));
    });
  const [original, copy] = await buttons();
  const parents = await page.evaluate((ids) => ids.map((id) => (window as any).__viewport.doc.nodes[id].parentId), [original!.id, copy!.id]);
  expect(parents[1]).toBe(parents[0]);
  await page.evaluate(({ id }) => {
    const e = (window as any).__viewport;
    e.updateNodes("Words", [e.doc.nodes[id].children[0]], { characters: "Only here" });
    e.store.breakMerge();
  }, copy!);
  await page.evaluate(({ id }) => {
    const e = (window as any).__viewport;
    e.updateNodes("Round", [id], { cornerRadius: 30 });
    e.updateNodes("Words", [e.doc.nodes[id].children[0]], { characters: "Sign up" });
  }, original!);
  expect((await buttons()).map((b) => [b.radius, b.words])).toEqual([[30, "Sign up"], [30, "Only here"]]);
  await page.screenshot({ path: info.outputPath("own.png") });
});
