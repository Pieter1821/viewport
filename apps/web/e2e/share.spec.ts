import { expect, test } from "@playwright/test";

test("a client's link runs the design: states, pages, devices, and nothing to fill in", async ({ page, browser }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/app/?start");
  await page.getByRole("button", { name: /A blank page/ }).click();
  await expect(page.locator("dialog.start")).toHaveCount(0);
  for (const [search, button] of [["navbar", "Add navbar"], ["dark mode", "Add dark mode switch"], ["accordion", "Add accordion"]] as const) {
    await page.getByRole("searchbox", { name: "Search components" }).fill(search);
    await page.getByRole("button", { name: button, exact: true }).click();
  }
  // Publishing is all it takes to have a link.
  await page.getByRole("button", { name: "Publish" }).click();
  const address = page.getByRole("textbox", { name: "Your link" });
  await expect(address).toHaveValue(/\/r\/[0-9a-f]{24}$/);
  const link = await address.inputValue();

  // The client is someone else entirely: nothing saved in their browser.
  const theirs = await browser.newContext();
  const client = await theirs.newPage();
  client.on("pageerror", (e) => errors.push(e.message));
  await client.goto(link);
  const site = client.frameLocator("iframe");
  // The switch turns the design dark.
  await site.getByRole("button", { name: "Dark mode" }).click();
  await expect(site.locator("html")).toHaveClass(/dark/);
  // Nothing asks the client for anything.
  await expect(client.locator("input, textarea")).toHaveCount(0);
  await expect(site.locator("input, textarea")).toHaveCount(0);

  // At phone width the menu folds into a button that opens it.
  await client.getByRole("button", { name: "Phone" }).click();
  const menu = site.getByRole("button", { name: "Menu" });
  await menu.click();
  await expect(site.locator("header nav").last()).toBeVisible();
  await client.screenshot({ path: info.outputPath("client.png") });

  // On a phone every page tab is in sight.
  await client.setViewportSize({ width: 360, height: 780 });
  expect(await client.locator("header nav").evaluate((n) => n.scrollWidth <= n.clientWidth)).toBe(true);

  // Publishing again keeps the address.
  await page.getByRole("dialog", { name: "Publish" }).getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Publish" }).click();
  await expect(page.getByText("Your link now shows the latest design.")).toBeVisible();
  await expect(address).toHaveValue(link);
  await page.getByRole("dialog", { name: "Publish" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Link deleted.")).toBeVisible();
  await client.reload();
  await expect(client.getByRole("status")).toHaveText("This link does not exist.");
  await theirs.close();
  expect(errors).toEqual([]);
});
