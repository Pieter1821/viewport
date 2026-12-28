import { expect, test, type Page } from "@playwright/test";

async function blank(page: Page) {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Untitled");
}
const tool = (page: Page) => page.evaluate(() => (window as any).__viewport.state.tool);
/** A key press as a particular keyboard layout would report it. */
const press = (page: Page, init: KeyboardEventInit) => page.evaluate((init) => window.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, ...init })), init);

test("a shortcut can be changed and survives a reload", async ({ page }) => {
  await blank(page);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Keyboard shortcuts" }).click();
  const change = page.getByRole("button", { name: "Change shortcut for Rectangle tool" });
  await change.click();
  await page.keyboard.press("k");
  await expect(change).toHaveText("K");
  await page.getByRole("button", { name: "Done" }).click();
  await page.keyboard.press("r");
  expect(await tool(page)).toBe("move");
  await page.keyboard.press("k");
  expect(await tool(page)).toBe("rectangle");
  await page.reload();
  await page.waitForFunction(() => (window as any).__viewport);
  await page.keyboard.press("k");
  expect(await tool(page)).toBe("rectangle");
});

test("shortcuts work on layouts without Latin letters", async ({ page }) => {
  await blank(page);
  // The R key on a Russian layout types "к".
  await press(page, { key: "к", code: "KeyR" });
  expect(await tool(page)).toBe("rectangle");
  // On AZERTY the letter wins over the key's position.
  await press(page, { key: "f", code: "KeyR" });
  expect(await tool(page)).toBe("frame");
});

test("a design just started is still there after an immediate reload", async ({ page }) => {
  await blank(page);
  await page.reload();
  await page.waitForFunction(() => (window as any).__viewport);
  await expect(page.locator("dialog.start")).toHaveCount(0);
});
