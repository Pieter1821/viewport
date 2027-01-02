import { expect, test } from "@playwright/test";

test("the docs are reached from the landing page, the editor and the old guide, and read on a phone", async ({ page, context }) => {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(e.message));
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/");
  await page.locator("footer").getByRole("link", { name: "Docs" }).click();
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toHaveText("Make your first page");
  // The words can arrive before the styling does.
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // The pages are behind the menu button.
  const sidebar = page.getByRole("navigation", { name: "Docs" });
  await expect(sidebar).toBeHidden();
  await page.getByRole("button", { name: "Menu" }).click();
  await sidebar.getByRole("link", { name: "MCP", exact: true }).click();
  await expect(title).toHaveText("Viewport MCP");

  await page.goto("/guide/");
  await expect(title).toHaveText("Make your first page");

  await page.goto("/app/");
  await page.getByRole("button", { name: "More" }).click();
  const opening = context.waitForEvent("page");
  await page.getByRole("menuitem", { name: "Docs" }).click();
  await expect((await opening).getByRole("heading", { level: 1 })).toHaveText("Make your first page");
  expect(problems).toEqual([]);
});

test("the docs can be searched, stepped through and read in the dark", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/docs/");
  const title = page.getByRole("heading", { level: 1 });
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "MCP" }).click();
  await expect(title).toHaveText("Viewport MCP");
  await page.getByRole("link", { name: /^Next/ }).click();
  await expect(title).toHaveText("Connect your AI tool");

  // Every heading listed on the right is there to land on.
  for (const link of await page.getByRole("navigation", { name: "On this page" }).getByRole("link").all()) {
    await expect(page.locator((await link.getAttribute("href"))!)).toHaveCount(1);
  }

  // The page can be read before its script has arrived, so wait for that before pressing anything.
  await page.waitForLoadState();
  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog", { name: "Search the docs" });
  await search.getByRole("searchbox").fill("check_quality");
  await expect(search.getByRole("link").first()).toBeVisible();
  await search.getByRole("searchbox").fill("cloud assistants");
  await expect(search.getByRole("link").first()).toContainText("Cloud assistants");
  await page.keyboard.press("Enter");
  await expect(title).toHaveText("Cloud assistants");

  await page.waitForLoadState();
  await page.getByRole("button", { name: "Switch between light and dark" }).click();
  await page.goto("/docs/mcp/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  // A tool chosen once stays chosen.
  await page.getByRole("tab", { name: "Codex" }).click();
  await expect(page.getByRole("tabpanel", { name: "Codex" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("tab", { name: "Codex" })).toHaveAttribute("aria-selected", "true");
});
