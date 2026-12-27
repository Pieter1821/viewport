import { expect, test } from "@playwright/test";

test("a designer sends a link, the client comments and approves, and the link can be deleted", async ({ page, browser }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/app/");
  await page.getByRole("button", { name: /A website/ }).click();
  await expect(page.locator("dialog.start")).toHaveCount(0);
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await page.getByRole("button", { name: "Create link" }).click();
  const address = page.getByRole("list", { name: "Your links" }).getByRole("textbox");
  await expect(address).toHaveValue(/\/r\/[0-9a-f]{24}$/);
  const link = await address.inputValue();

  // The client is someone else entirely: nothing saved in their browser.
  const theirs = await browser.newContext();
  const client = await theirs.newPage();
  client.on("pageerror", (e) => errors.push(e.message));
  await client.goto(link);
  const review = client.frameLocator("iframe");
  await expect(review.getByText("Waiting for your decision.")).toBeVisible();
  await review.getByLabel("Your name").fill("Ann");
  await review.locator(".art").first().click({ position: { x: 60, y: 40 } });
  await review.getByRole("textbox", { name: "Comment" }).fill("Make the logo bigger");
  await review.getByRole("button", { name: "Add comment" }).click();
  await expect(review.getByText("Sent.")).toBeVisible();
  await review.getByRole("button", { name: "Approve" }).click();
  await client.screenshot({ path: info.outputPath("client.png") });
  await client.reload();
  await expect(review.getByText("Make the logo bigger")).toBeVisible();
  await expect(review.getByText("Approved by Ann")).toBeVisible();

  await page.getByRole("button", { name: "Update" }).click();
  await expect(page.getByText("Link updated.")).toBeVisible();
  await page.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Link deleted.")).toBeVisible();
  await client.reload();
  await expect(client.getByRole("status")).toHaveText("This link does not exist.");
  await theirs.close();
  expect(errors).toEqual([]);
});
