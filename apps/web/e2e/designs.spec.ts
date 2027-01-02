import { expect, test, type Page } from "@playwright/test";

/** Several designs are kept in one browser, and none replaces another. */

const ready = async (page: Page) => {
  await expect(page.locator("#splash")).toHaveCount(0);
  await page.waitForFunction(() => (window as any).__viewport);
};
const title = (page: Page) => page.getByRole("textbox", { name: "Project name" });
const rename = async (page: Page, to: string) => {
  await title(page).fill(to);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(700); // kept after a pause
};
const menu = async (page: Page, item: string) => {
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: item }).click();
};
const list = (page: Page) => page.getByRole("dialog", { name: "Your designs" });

async function make(page: Page, template: RegExp, name: string) {
  await menu(page, "New project");
  await page.getByRole("button", { name: template }).click();
  await expect(page.locator("dialog.start")).toHaveCount(0);
  await rename(page, name);
}

test("a new project leaves the old one in the list, and each opens as it was", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => void d.accept());
  await page.goto("/app/");
  await ready(page);
  await make(page, /A website/, "Coffee shop");
  await make(page, /A blank page/, "Flower shop");
  // Undo belongs to the design it was done in.
  expect(await page.evaluate(() => (window as any).__viewport.store.undoLabel)).toBe("Rename project");

  await menu(page, "Your designs");
  // The empty card the first visit began with is not kept.
  await expect(list(page).getByRole("listitem")).toHaveCount(2);
  await expect(list(page).locator("img")).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("designs.png") });

  await list(page).getByRole("button", { name: /^Coffee shop/ }).click();
  await expect(title(page)).toHaveValue("Coffee shop");
  await page.reload();
  await ready(page);
  await expect(title(page)).toHaveValue("Coffee shop");

  await menu(page, "Your designs");
  await list(page).getByRole("button", { name: "Duplicate Coffee shop" }).click();
  await expect(list(page).getByRole("button", { name: /^Coffee shop copy/ })).toBeVisible();
  await expect(list(page).getByRole("button", { name: "Delete Coffee shop", exact: true })).toHaveCount(0);
  await list(page).getByRole("button", { name: "Delete Flower shop" }).click();
  await expect(list(page).getByRole("listitem")).toHaveCount(2);
  await list(page).getByRole("button", { name: /^Coffee shop copy/ }).click();
  await expect(title(page)).toHaveValue("Coffee shop copy");
  await page.setViewportSize({ width: 390, height: 844 });
  await menu(page, "Your designs");
  await expect(list(page).getByRole("listitem")).toHaveCount(2);
  await page.screenshot({ path: info.outputPath("designs-phone.png") });
  expect(errors).toEqual([]);
});

test("two tabs on one design never write over each other", async ({ page, context }) => {
  await page.goto("/app/");
  await ready(page);
  await make(page, /A website/, "Shared");
  const other = await context.newPage();
  await other.goto("/app/");
  await ready(other);
  await expect(title(other)).toHaveValue("Shared");

  await rename(other, "From the second tab");
  await rename(page, "From the first tab");
  await expect(page.getByRole("alert")).toContainText("kept as a separate design");
  await menu(page, "Your designs");
  await expect(list(page).getByRole("button", { name: /^From the second tab/ })).toBeVisible();
  await expect(list(page).getByRole("button", { name: /^From the first tab/ })).toBeVisible();
});

test("the design from before there was a list is carried over", async ({ page }) => {
  await page.goto("/app/");
  await ready(page);
  const text = await page.evaluate(() => JSON.stringify({ ...(window as any).__viewport.doc, name: "From before" }));
  // A page that does not run the editor, so nothing else has the database open.
  await page.goto("/404.html");
  await page.evaluate(
    (text) =>
      new Promise<void>((resolve, reject) => {
        sessionStorage.clear();
        localStorage.clear();
        indexedDB.deleteDatabase("viewport");
        const req = indexedDB.open("viewport", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("working-copy");
        req.onsuccess = () => {
          const tx = req.result.transaction("working-copy", "readwrite");
          tx.objectStore("working-copy").put({ text, fileName: null, savedAt: 1 }, "current");
          tx.oncomplete = () => (req.result.close(), resolve());
        };
        req.onerror = () => reject(req.error);
      }),
    text,
  );
  await page.goto("/app/");
  await ready(page);
  await expect(title(page)).toHaveValue("From before");
});
