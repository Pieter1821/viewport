import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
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

test("make a second page and a contact form, publish, and receive a message", async ({ page, context }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let files = new Map<string, string>();
  const received: URLSearchParams[] = [];
  const server = createServer((req, res) => {
    if (req.method === "POST") {
      let body = "";
      req.on("data", (d) => (body += d));
      req.on("end", () => {
        received.push(new URLSearchParams(body));
        res.writeHead(200, { "content-type": "text/html" }).end("<h1>Thank you</h1>");
      });
      return;
    }
    const file = files.get(decodeURIComponent(req.url!.slice(1) || "index.html"));
    res.writeHead(file ? 200 : 404, { "content-type": "text/html; charset=utf-8" }).end(file ?? "");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    await page.goto("/");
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
    await page.evaluate(() => (window as any).__viewport.select([]));
    const to = page.getByRole("textbox", { name: "Send form messages to" });
    await to.fill("nonsense");
    await to.press("Enter");
    await expect(page.getByText("Write an email address")).toBeVisible();
    await to.fill(`${origin}/send`);
    await to.press("Enter");

    const opening = context.waitForEvent("page");
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    const preview = await opening;
    await preview.getByRole("banner").getByRole("link", { name: "Work" }).click();
    await expect(preview.getByRole("button", { name: "Send message" })).toBeVisible();
    await preview.close();

    const saving = page.waitForEvent("download");
    await page.getByRole("button", { name: "Publish" }).click();
    const download = await saving;
    expect(download.suggestedFilename()).toBe("My website.zip");
    await download.saveAs(info.outputPath("site.zip"));
    files = unzip(readFileSync(info.outputPath("site.zip")));
    expect([...files.keys()]).toEqual(["index.html", "work.html"]);

    const visitor = await context.newPage();
    visitor.on("pageerror", (e) => errors.push(e.message));
    await visitor.goto(origin);
    await visitor.getByRole("banner").getByRole("link", { name: "Work" }).click();
    await expect(visitor).toHaveURL(`${origin}/work.html`);
    await visitor.screenshot({ path: info.outputPath("work.png"), fullPage: true });

    // An empty form is not sent.
    await visitor.getByRole("button", { name: "Send message" }).click();
    expect(received).toHaveLength(0);
    await visitor.getByPlaceholder("Name").fill("Sam");
    await visitor.getByPlaceholder("you@example.com").first().fill("sam@example.com");
    await visitor.getByPlaceholder("What can we help with?").fill("Two loaves on Friday");
    await visitor.getByRole("button", { name: "Send message" }).click();
    await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
    expect(Object.fromEntries(received[0]!)).toEqual({ "Your name": "Sam", Email: "sam@example.com", Message: "Two loaves on Friday" });
    expect(errors).toEqual([]);
  } finally {
    server.close();
  }
});

test("a form can write an email instead", async ({ page, context }, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: /A website/ }).click();
  await expect(page.locator("#splash")).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Search components" }).fill("newsletter");
  await page.getByRole("button", { name: "Add newsletter", exact: true }).click();
  await page.evaluate(() => (window as any).__viewport.select([]));
  await page.getByRole("textbox", { name: "Send form messages to" }).fill("hello@example.com");
  await page.getByRole("textbox", { name: "Send form messages to" }).press("Enter");

  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "Publish" }).click();
  const download = await saving;
  expect(download.suggestedFilename()).toBe("My website.html");
  await download.saveAs(info.outputPath("site.html"));

  const visitor = await context.newPage();
  const errors: string[] = [];
  visitor.on("pageerror", (e) => errors.push(e.message));
  await visitor.goto(pathToFileURL(info.outputPath("site.html")).href);
  // Note where the page tries to go: a mail address opens no page of its own.
  await visitor.evaluate(() => (window as any).navigation.addEventListener("navigate", (e: any) => ((window as any).went = e.destination.url)));
  await visitor.getByRole("textbox", { name: "Email" }).fill("sam@example.com");
  await visitor.getByRole("button", { name: "Subscribe" }).click();
  await expect(visitor.getByRole("status")).toContainText("Press send there");
  expect(decodeURIComponent(await visitor.evaluate(() => (window as any).went))).toBe("mailto:hello@example.com?subject=Message from My website&body=Email: sam@example.com");
  expect(errors).toEqual([]);
});
