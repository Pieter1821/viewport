import { expect, test, type Page } from "@playwright/test";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** The release journeys described in TESTING.md. */

const WIDTHS = [["desktop", 1440, 900], ["tablet", 834, 1100], ["phone", 390, 844]] as const;

function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
}

async function start(page: Page, choice: RegExp) {
  await page.goto("/app/?start");
  await page.getByRole("button", { name: choice }).click();
  await expect(page.locator("#splash")).toHaveCount(0);
  await page.waitForFunction(() => (window as any).__viewport);
}

const menu = async (page: Page, item: string | RegExp) => {
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: item }).click();
};

async function download(page: Page, action: () => Promise<unknown>, path: string) {
  const saving = page.waitForEvent("download");
  await action();
  await (await saving).saveAs(path);
  return path;
}

const STARTS = [
  { key: "website", choice: /A website/, words: "Ready when you are." },
  { key: "drawing", choice: /A drawing/, words: "" },
  { key: "social", choice: /A social post/, words: "Big news." },
  { key: "presentation", choice: /A presentation/, words: "The problem" },
  { key: "document", choice: /A client document/, words: "What we will do" },
  { key: "story", choice: /A 3D scroll story/, words: "Go deeper." },
  { key: "blank", choice: /A blank page/, words: "" },
];

/** What each kind of published page must do. */
async function checkPage(page: Page, s: (typeof STARTS)[number]) {
  // "Save as PDF" gives one sheet of paper per frame.
  const sheets = { presentation: 3, document: 1 }[s.key];
  if (sheets) expect((await page.pdf({ preferCSSPageSize: true })).toString("latin1").match(/\/Type\s*\/Page\b/g)).toHaveLength(sheets);
  if (s.words) await expect(page.getByText(s.words).first()).toBeAttached();
  if (s.key === "story") await expect(page.locator(".scene")).not.toHaveCount(0);
  if (s.key === "document" || s.key === "social" || s.key === "drawing") await expect(page.locator("section.sheet")).toHaveCount(1);
  if (s.key === "presentation") {
    await expect(page.locator("section.sheet:visible")).toHaveCount(1);
    await expect(page.getByRole("status")).toHaveText("1 of 3");
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("status")).toHaveText("2 of 3");
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByRole("button", { name: "Next" })).toBeDisabled();
    await page.keyboard.press("Home");
    await expect(page.getByRole("status")).toHaveText("1 of 3");
  }
}

for (const s of STARTS) {
  test(`start with ${s.key}: edit, preview, download, export, reload`, async ({ page, context }, info) => {
    test.setTimeout(90_000);
    const errors = watch(page);
    await start(page, s.choice);

    // Change something.
    await page.keyboard.press("t");
    const canvas = (await page.locator("canvas").boundingBox())!;
    await page.mouse.click(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
    await expect(page.locator(".text-editor")).toBeFocused();
    await page.keyboard.type("Edited by the test");
    await page.keyboard.press("Escape");

    const opening = context.waitForEvent("page");
    await page.getByRole("button", { name: "Preview", exact: true }).click();
    const preview = await opening;
    const previewErrors = watch(preview);
    await preview.waitForLoadState();
    await checkPage(preview, s);
    for (const [device, width, height] of WIDTHS) {
      await preview.setViewportSize({ width, height });
      expect(await preview.evaluate(() => document.documentElement.scrollWidth), `${device} scrolls sideways`).toBeLessThanOrEqual(width);
      await preview.screenshot({ path: info.outputPath(`${device}.png`), fullPage: s.key !== "story" });
    }
    expect(previewErrors).toEqual([]);
    await preview.close();

    // A post is published as a picture; everything else as the page just previewed.
    const post = s.key === "social" || s.key === "drawing";
    const published = await download(page, () => menu(page, "Download files"), info.outputPath(post ? "post.png" : "site.html"));
    if (post) expect(readFileSync(published).subarray(1, 4).toString()).toBe("PNG");
    const png = await download(page, () => menu(page, "Export as PNG"), info.outputPath("art.png"));
    const svg = await download(page, () => menu(page, "Export as SVG"), info.outputPath("art.svg"));
    expect(statSync(png).size).toBeGreaterThan(500);
    expect(readFileSync(svg, "utf8")).toContain("<svg");

    const reader = await context.newPage();
    const readerErrors = watch(reader);
    if (!post) {
      await reader.goto(pathToFileURL(published).href);
      await checkPage(reader, s);
    }
    expect(readerErrors).toEqual([]);
    await reader.close();

    await page.waitForTimeout(700); // the working copy is written after a pause
    await page.reload();
    await page.waitForFunction(() => (Object.values((window as any).__viewport?.doc.nodes ?? {}) as any[]).some((n) => n.characters === "Edited by the test"));
    expect(errors).toEqual([]);
  });
}

test("every tool, by mouse and keyboard", async ({ page }, info) => {
  test.setTimeout(120_000);
  const errors = watch(page);
  await start(page, /A blank page/);
  const canvas = page.locator("canvas");
  await page.keyboard.press("Shift+1");

  /** Where the blank page's frame is on screen; `x` and `y` are fractions of it. */
  const at = (x: number, y: number) =>
    page.evaluate(
      ([x, y]) => {
        const e = (window as any).__viewport;
        const frame = e.doc.nodes[e.doc.nodes[e.doc.pageIds[0]].children[0]];
        const box = document.querySelector("canvas")!.getBoundingClientRect();
        const p = e.pageToScreen(frame.x + frame.width * x!, frame.y + frame.height * y!);
        return { x: box.left + p.x, y: box.top + p.y };
      },
      [x, y],
    );
  const drag = async (x1: number, y1: number, x2: number, y2: number) => {
    const a = await at(x1, y1);
    const b = await at(x2, y2);
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
    await page.mouse.up();
  };
  const doc = <T>(read: string) => page.evaluate(`(() => { const e = window.__viewport; const all = Object.values(e.doc.nodes); return ${read}; })()`) as Promise<T>;
  const selected = () => doc<any>("e.doc.nodes[e.state.selection[0]]");
  const count = (type: string) => doc<number>(`all.filter((n) => n.type === "${type}").length`);
  const tool = (name: string) => page.getByRole("toolbar", { name: "Tools" }).getByRole("button", { name, exact: true }).click();

  // The six tools.
  await tool("Rectangle");
  await drag(0.1, 0.1, 0.3, 0.3);
  expect((await selected()).type).toBe("rectangle");
  await tool("Ellipse");
  await drag(0.4, 0.1, 0.55, 0.3);
  expect((await selected()).type).toBe("ellipse");
  await tool("Frame");
  await drag(0.6, 0.1, 0.9, 0.4);
  expect(await count("frame")).toBe(2);
  await tool("Text");
  const words = await at(0.1, 0.5);
  await page.mouse.click(words.x, words.y);
  await page.keyboard.type("Hello");
  await page.keyboard.press("Escape");
  expect((await selected()).characters).toBe("Hello");
  await tool("Hand");
  const before = await doc<number>("e.state.camera.x");
  await drag(0.5, 0.8, 0.6, 0.8);
  expect(await doc<number>("e.state.camera.x")).not.toBe(before);
  await tool("Move");
  await page.keyboard.press("Shift+1");

  // Move, nudge, opacity, copy, paste, duplicate, delete, undo, redo.
  const rect = await at(0.2, 0.2);
  await page.mouse.click(rect.x, rect.y);
  expect((await selected()).type).toBe("rectangle");
  const x = (await selected()).x;
  await page.keyboard.press("Shift+ArrowRight");
  expect((await selected()).x).toBe(x + 10);
  await page.keyboard.press("5");
  expect((await selected()).opacity).toBe(0.5);
  await page.keyboard.press("Control+c");
  await page.keyboard.press("Control+v");
  await expect.poll(() => count("rectangle")).toBe(2);
  await page.keyboard.press("Control+d");
  expect(await count("rectangle")).toBe(3);
  await page.keyboard.press("Delete");
  expect(await count("rectangle")).toBe(2);
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await count("rectangle")).toBe(3);
  await page.getByRole("button", { name: "Redo" }).click();
  expect(await count("rectangle")).toBe(2);

  // Group, ungroup, align, order, hide, lock.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  const ids = await doc<string[]>('all.filter((n) => n.type === "rectangle" || n.type === "ellipse").map((n) => n.id)');
  await page.evaluate((i) => (window as any).__viewport.select(i), ids);
  await page.keyboard.press("Alt+w");
  expect(new Set(await doc<number[]>('all.filter((n) => n.type === "rectangle" || n.type === "ellipse").map((n) => Math.round(n.y))')).size).toBe(1);
  await page.keyboard.press("Control+g");
  expect(await count("group")).toBe(1);
  await page.keyboard.press("Control+Shift+g");
  expect(await count("group")).toBe(0);
  await page.evaluate((i) => (window as any).__viewport.select([i]), ids[0]!);
  const place = () => doc<number>(`e.doc.nodes[e.doc.nodes["${ids[0]}"].parentId].children.indexOf("${ids[0]}")`);
  await page.keyboard.press("]");
  const front = await place();
  await page.keyboard.press("[");
  expect(await place()).toBeLessThan(front);
  await page.keyboard.press("Control+Shift+h");
  expect((await selected()).visible).toBe(false);
  await page.keyboard.press("Control+Shift+h");
  await page.keyboard.press("Control+Shift+l");
  expect((await selected()).locked).toBe(true);
  await page.keyboard.press("Control+Shift+l");

  // Design panel and layers.
  const width = page.locator(".right .field", { hasText: "W" }).locator("input").first();
  await width.fill("200");
  await width.press("Enter");
  expect((await selected()).width).toBe(200);
  await page.locator(".layer-row.selected .layer-name").dblclick();
  await page.locator("input.rename").fill("Renamed box");
  await page.keyboard.press("Enter");
  await expect(page.locator(".layer-row", { hasText: "Renamed box" })).toBeVisible();

  // Auto layout on a frame.
  await page.evaluate(() => {
    const e = (window as any).__viewport;
    e.select([(Object.values(e.doc.nodes) as any[]).filter((n) => n.type === "frame")[1].id]);
  });
  await page.locator("canvas").focus();
  await page.keyboard.press("Shift+A");
  await expect.poll(() => doc<boolean>('all.filter((n) => n.type === "frame").some((n) => n.layout)')).toBe(true);

  // Components: insert, make reusable, place a copy.
  await page.getByRole("button", { name: "Add button" }).click();
  await page.keyboard.press("Control+Alt+k");
  await page.getByRole("tab", { name: "Yours" }).click();
  await page.locator(".add-scroll").getByRole("button").first().click();
  await expect.poll(() => doc<number>("all.filter((n) => n.source).length")).toBeGreaterThan(0);

  // Dev mode.
  await page.getByRole("tab", { name: "Dev" }).click();
  await expect(page.locator("pre.code").first()).toBeVisible();

  // Prototype: a second screen, a link, and playing it.
  await page.getByRole("tab", { name: "Prototype" }).click();
  await page.getByRole("button", { name: "Add a screen" }).click();
  await page.evaluate(() => {
    const e = (window as any).__viewport;
    e.select([(Object.values(e.doc.nodes) as any[]).find((n) => n.name === "Button").id]);
  });
  await page.locator(".right").getByLabel("Goes to").selectOption({ index: 1 });
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.locator('iframe[title="Prototype preview"]')).toBeVisible();
  await page.getByRole("button", { name: "Close (Esc)" }).click();
  await page.getByRole("tab", { name: /^(Website|Design)$/ }).click();

  // Pages.
  await page.getByRole("button", { name: "Add page" }).click();
  expect(await doc<number>("e.doc.pageIds.length")).toBe(2);

  // Menu.
  await menu(page, "Keyboard shortcuts");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await menu(page, "Light appearance");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await menu(page, "Third-party licences");
  await expect(page.getByRole("dialog", { name: "Third-party licences" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("licences.png") });
  await page.keyboard.press("Escape");
  await expect(canvas).toBeVisible();
  expect(errors).toEqual([]);
});

test("work is not lost or changed by accident", async ({ page }) => {
  const errors = watch(page);
  await start(page, /A social post/);
  const headline = () => page.evaluate(() => (Object.values((window as any).__viewport.doc.nodes) as any[]).find((n) => n.name === "Headline"));
  await page.evaluate(() => {
    const e = (window as any).__viewport;
    e.select([(Object.values(e.doc.nodes) as any[]).find((n) => n.name === "Headline").id]);
  });

  // Keys do nothing to the design behind a dialog.
  await menu(page, "Third-party licences");
  await page.keyboard.press("Delete");
  await page.keyboard.press("r");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await headline()).toBeDefined();
  expect(await page.evaluate(() => (window as any).__viewport.state.tool)).toBe("move");

  // Looking at it in Dev mode cannot move or delete it.
  await page.getByRole("tab", { name: "Dev" }).click();
  const before = await headline();
  await page.locator("canvas").focus();
  await page.keyboard.press("Delete");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Control+d");
  expect(await headline()).toEqual(before);
  await page.getByRole("tab", { name: /^(Website|Design)$/ }).click();

  // Ctrl+S saves the design, also while typing in a box.
  await page.evaluate(() => delete (window as any).showSaveFilePicker);
  const name = page.getByRole("textbox", { name: "Project name" });
  await name.click();
  const saved = page.waitForEvent("download");
  await page.keyboard.press("Control+s");
  expect((await saved).suggestedFilename()).toMatch(/\.viewport$/);
  expect(errors).toEqual([]);
});

test("opening a file keeps the design that was open", async ({ page }, info) => {
  await start(page, /A blank page/);
  await page.getByRole("button", { name: "Add button" }).click();
  await page.evaluate(() => delete (window as any).showOpenFilePicker);
  const other = info.outputPath("other.viewport");
  writeFileSync(other, await page.evaluate(() => JSON.stringify({ ...(window as any).__viewport.doc, name: "From disk" })));
  const open = async () => {
    const chooser = page.waitForEvent("filechooser");
    await menu(page, "Open project…");
    await (await chooser).setFiles(other);
  };
  const title = page.getByRole("textbox", { name: "Project name" });
  await open();
  await expect(title).toHaveValue("From disk");
  // Opened again unchanged, it is still one design in the list.
  await page.waitForTimeout(700);
  await open();
  await page.waitForTimeout(700);
  await menu(page, "Your designs");
  const list = page.getByRole("dialog", { name: "Your designs" });
  await expect(list.getByRole("listitem")).toHaveCount(2);
  await list.getByRole("button", { name: /^Untitled/ }).click();
  await expect(title).toHaveValue("Untitled");
  await expect(page.locator(".layer-row").filter({ hasText: "Button" }).first()).toBeVisible();
});
