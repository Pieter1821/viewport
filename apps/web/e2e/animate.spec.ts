import { expect, test } from "@playwright/test";

test("a layer can be given an animation that plays on the canvas and in the prototype", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Untitled");
  await expect(page.locator("#splash")).toHaveCount(0);
  await page.getByRole("button", { name: "Add button" }).click();
  const state = () => page.evaluate(() => {
    const e = (window as any).__viewport;
    return { animation: (Object.values(e.doc.nodes) as any[]).find((n) => n.name === "Button").animation, playing: !!e.state.playing };
  });
  const canvas = page.locator("canvas").first();

  await page.getByRole("radiogroup", { name: "Arrives" }).getByRole("radio", { name: "Drop" }).click();
  // Both frames are taken inside the page, so a busy machine cannot miss the movement.
  const moved = await page.evaluate(async () => {
    const e = (window as any).__viewport;
    const picture = () => document.querySelector("canvas")!.toDataURL();
    const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    e.preview(e.state.selection);
    await frame();
    const early = picture();
    await new Promise((done) => setTimeout(done, 1000));
    await frame();
    return picture() !== early;
  });
  expect(moved).toBe(true);
  expect((await state()).animation).toEqual({ enter: "drop", delay: 0, speed: 1 });

  await page.getByRole("radiogroup", { name: "Keeps moving" }).getByRole("radio", { name: "Wiggle" }).click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: info.outputPath("animate.png") });
  // Clicking the canvas stops the preview.
  await canvas.click({ position: { x: 30, y: 30 } });
  expect((await state()).playing).toBe(false);

  await page.getByRole("tab", { name: "Prototype" }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  const moving = page.frameLocator('iframe[title="Prototype preview"]').locator(".enter-drop");
  await expect(moving).toHaveCount(1);
  expect(await moving.evaluate((el) => getComputedStyle(el).animationName)).toBe("vp-drop");
  expect(await moving.evaluate((el) => getComputedStyle(el).animationTimingFunction)).toContain("linear(");
});
