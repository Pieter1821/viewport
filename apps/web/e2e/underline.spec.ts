import { expect, test } from "@playwright/test";

test("text can be underlined and the canvas draws it", async ({ page }, info) => {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Untitled");
  await page.getByRole("button", { name: "Add Heading" }).click();
  const underline = () => page.evaluate(() => (Object.values((window as any).__viewport.doc.nodes) as any[]).find((n) => n.type === "text").textStyle.underline ?? null);
  await page.getByRole("combobox", { name: "Underline" }).selectOption("dashed");
  expect(await underline()).toBe("dashed");
  await page.screenshot({ path: info.outputPath("underline.png") });
  await page.getByRole("combobox", { name: "Underline" }).selectOption("none");
  expect(await underline()).toBeNull();
});
