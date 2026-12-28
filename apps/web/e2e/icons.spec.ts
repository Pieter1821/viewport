import { expect, test } from "@playwright/test";

// Iconify is stood in for, so the test needs no network. The GPL set must never appear.
test("icons are searched, filtered by licence, added and recoloured", async ({ page }, info) => {
  const sets = { tabler: { name: "Tabler Icons", author: { name: "Tabler" }, license: { spdx: "ISC", url: "https://example.com/LICENSE" } }, copyleft: { name: "Copyleft", license: { spdx: "GPL-3.0" } } };
  await page.route("https://api.iconify.design/**", (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/search") return route.fulfill({ json: { icons: ["copyleft:rocket", "tabler:rocket"], collections: sets } });
    if (url.pathname === "/collections") return route.fulfill({ json: sets });
    if (url.pathname.endsWith(".json")) return route.fulfill({ json: { width: 24, height: 24, icons: { rocket: { body: '<path fill="currentColor" d="M12 2l8 20H4z"/>' } } } });
    return route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="8" fill="#ccc"/></svg>' });
  });
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Untitled");
  await expect(page.locator("#splash")).toHaveCount(0);
  await page.getByRole("tab", { name: "Icons" }).click();
  await page.getByRole("searchbox", { name: "Search icons" }).fill("rocket");
  await expect(page.getByRole("button", { name: "Add icon tabler:rocket" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add icon copyleft:rocket" })).toHaveCount(0);
  await page.getByRole("button", { name: "Add icon tabler:rocket" }).click();

  const icon = () =>
    page.evaluate(() => {
      const doc = (window as any).__viewport.doc;
      const n = (Object.values(doc.nodes) as any[]).find((x) => x.name === "rocket");
      const a = n && doc.assets[n.assetId];
      return a && { licence: a.credit.license, color: a.icon.color };
    });
  await expect.poll(icon).toEqual({ licence: "ISC", color: "#111827" });
  // The canvas must show the icon in this document, not whatever was open before it.
  const pixel = () =>
    page.evaluate(() => {
      const e = (window as any).__viewport;
      const n = (Object.values(e.doc.nodes) as any[]).find((x) => x.name === "rocket");
      const frame = e.doc.nodes[n.parentId];
      const at = e.pageToScreen(frame.x + n.x + n.width / 2, frame.y + n.y + n.height * 0.7);
      const canvas = document.querySelector("canvas")!;
      const k = canvas.width / canvas.getBoundingClientRect().width;
      return Array.from(canvas.getContext("2d")!.getImageData(Math.round(at.x * k), Math.round(at.y * k), 1, 1).data.slice(0, 3));
    });
  await expect.poll(pixel).toEqual([17, 24, 39]);
  await page.getByLabel("Colour", { exact: true }).fill("#dc2626");
  expect((await icon())!.color).toBe("#dc2626");
  await page.screenshot({ path: info.outputPath("icons.png") });
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Third-party licences" }).click();
  await expect(page.getByRole("dialog", { name: "Third-party licences" })).toContainText("Tabler Icons by Tabler, ISC");
});

test("the whole Lucide set is there, searchable by meaning, with no network", async ({ page }, info) => {
  test.setTimeout(90_000);
  await page.route("https://api.iconify.design/**", (route) => route.abort());
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await page.waitForFunction(() => (window as any).__viewport?.doc.name === "Untitled");
  await expect(page.locator("#splash")).toHaveCount(0);
  await page.getByRole("tab", { name: "Icons" }).click();
  await expect(page.locator(".icon-count").first()).toContainText(/^2\d{3} icons$/);
  // No column is cut off at the side of the panel.
  expect(await page.locator(".add-scroll").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("all-icons.png") });

  // Scrolling brings in the rest, right to the last one.
  const tiles = page.locator(".icon-tile");
  await expect(async () => {
    await page.locator(".add-scroll").evaluate((el) => (el.scrollTop = el.scrollHeight));
    expect(await tiles.count()).toBeGreaterThan(2000);
  }).toPass({ timeout: 60_000, intervals: [200] });

  await page.getByRole("searchbox", { name: "Search icons" }).fill("delete");
  await page.getByRole("button", { name: "Add icon lucide:trash", exact: true }).click();
  await expect.poll(() => page.evaluate(() => Object.values((window as any).__viewport.doc.assets).map((a: any) => a.credit?.name))).toContain("trash");
});
