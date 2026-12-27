import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** The downloaded pages are opened from disk, as a client or a visitor would. */
async function download(page: import("@playwright/test").Page, button: string, path: string) {
  const saving = page.waitForEvent("download");
  if (button === "Client review") {
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("menuitem", { name: button }).click();
  } else await page.getByRole("button", { name: button, exact: true }).click();
  await (await saving).saveAs(path);
  return pathToFileURL(path).href;
}

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => indexedDB.deleteDatabase("viewport"));
  await page.goto("/");
  await page.waitForFunction(() => (window as any).__viewport);
  await page.getByRole("button", { name: "Just look around" }).click();
});

test("publish: layers move in 3D as the page scrolls", async ({ page }, info) => {
  const url = await download(page, "Publish", info.outputPath("site.html"));
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(url);
  await expect(page.locator(".layer")).toHaveCount(6);
  await page.mouse.move(200, 200);
  await expect.poll(() => page.locator(".stage").evaluate((el) => (el as HTMLElement).style.getPropertyValue("--mx"))).not.toBe("");
  await page.screenshot({ path: info.outputPath("site.png") });
  expect(errors).toEqual([]);
});

test("client review: pin a comment and approve, kept after a reload", async ({ page }, info) => {
  const url = await download(page, "Client review", info.outputPath("review.html"));
  expect(readFileSync(info.outputPath("review.html"), "utf8")).not.toContain("Keep at 320px");
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(url);
  await page.getByLabel("Your name").fill("Sam");
  await page.locator(".art").click({ position: { x: 100, y: 100 } });
  await page.getByLabel("Comment").fill("Make the button bigger");
  await page.getByRole("button", { name: "Add comment" }).click();
  await page.getByRole("button", { name: "Approve" }).click();
  await page.reload();
  await expect(page.locator(".pin")).toHaveCount(1);
  await expect(page.locator("#list li")).toContainText("Make the button bigger");
  await expect(page.locator("#status")).toContainText("Approved by Sam");
  await page.screenshot({ path: info.outputPath("review.png") });
  expect(errors).toEqual([]);
});
