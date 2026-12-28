import { expect, test } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** The files of an uncompressed zip. */
function unzip(data: Buffer) {
  const files = new Map<string, string>();
  for (let at = 0; data.readUInt32LE(at) === 0x04034b50; ) {
    const size = data.readUInt32LE(at + 18);
    const name = data.readUInt16LE(at + 26);
    const start = at + 30 + name + data.readUInt16LE(at + 28);
    files.set(data.subarray(at + 30, at + 30 + name).toString(), data.subarray(start, start + size).toString());
    at = start + size;
  }
  return files;
}

test("make a second page, preview it and publish both", async ({ page, context }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A website/ }).click();
  await expect(page.locator("#splash")).toHaveCount(0);

  // A new page takes the next name in the menu and shares the navbar and footer.
  await page.getByRole("button", { name: "Add a website page" }).click();
  await expect(page.locator(".layer-row", { hasText: "Work" }).first()).toBeVisible();
  await page.evaluate(() => (window as any).__viewport.select([]));
  await expect(page.locator(".page-file")).toHaveText(["Websiteindex.html", "Workwork.html"]);
  await page.locator(".page-file", { hasText: "Websiteindex.html" }).click();
  await page.evaluate(() => (window as any).__viewport.select([]));
  await page.locator(".page-file", { hasText: "Work" }).click();
  await page.getByRole("searchbox", { name: "Search components" }).fill("contact section");
  await page.getByRole("button", { name: "Add contact section" }).click();
  const opening = context.waitForEvent("page");
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  const preview = await opening;
  await preview.getByRole("banner").getByRole("link", { name: "Work" }).click();
  await expect(preview.getByRole("button", { name: "Send message" })).toBeVisible();
  await preview.close();

  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Download files" }).click();
  const download = await saving;
  expect(download.suggestedFilename()).toBe("My website.zip");
  await download.saveAs(info.outputPath("site.zip"));
  const files = unzip(readFileSync(info.outputPath("site.zip")));
  expect([...files.keys()]).toEqual(["index.html", "work.html"]);
  for (const [name, html] of files) writeFileSync(info.outputPath(name), html);

  const visitor = await context.newPage();
  visitor.on("pageerror", (e) => errors.push(e.message));
  await visitor.goto(pathToFileURL(info.outputPath("index.html")).href);
  await visitor.getByRole("banner").getByRole("link", { name: "Work" }).click();
  await expect(visitor).toHaveURL(/work\.html$/);
  await expect(visitor.getByRole("button", { name: "Send message" })).toBeVisible();
  await visitor.screenshot({ path: info.outputPath("work.png"), fullPage: true });
  expect(errors).toEqual([]);
});
