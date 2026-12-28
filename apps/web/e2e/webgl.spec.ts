import { expect, test, type Locator, type Page } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** How many different colours a WebGL canvas holds: one means nothing was drawn. */
const colours = (canvas: Locator) =>
  canvas.evaluate((c: HTMLCanvasElement) => {
    const copy = document.createElement("canvas");
    copy.width = copy.height = 48;
    const ctx = copy.getContext("2d")!;
    ctx.drawImage(c, 0, 0, 48, 48);
    const data = ctx.getImageData(0, 0, 48, 48).data;
    return new Set(Array.from({ length: 48 * 48 }, (_, i) => `${data[i * 4]},${data[i * 4 + 1]},${data[i * 4 + 2]},${data[i * 4 + 3]}`)).size;
  });
const picture = (canvas: Locator) => canvas.evaluate((c: HTMLCanvasElement) => c.toDataURL());

async function download(page: Page, path: string) {
  const saving = page.waitForEvent("download");
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Download files" }).click();
  await (await saving).saveAs(path);
  return pathToFileURL(path).href;
}

test("a 3D model and a moving backdrop are added, shown, published and turned", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/app/");
  await page.waitForFunction(() => (window as any).__viewport);
  await page.getByRole("button", { name: "Add 3d backdrop" }).click();
  await page.getByRole("button", { name: "Add 3d model" }).click();

  // The editor shows a still of each: the accent blue of the sample appears on the canvas.
  await expect
    .poll(() =>
      page.locator("canvas").first().evaluate((c: HTMLCanvasElement) => {
        const data = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        const seen = new Set<number>();
        for (let i = 0; i < data.length; i += 4 * 97) seen.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!);
        return seen.size;
      }),
    )
    .toBeGreaterThan(60);
  await page.screenshot({ path: info.outputPath("editor.png") });

  // A model of one's own: the sample, saved as a file and chosen.
  const glb = info.outputPath("mine.glb");
  const data = await page.evaluate(() => (window as any).__viewport.doc.assets["sample-model"].data as string);
  writeFileSync(glb, Buffer.from(data, "base64"));
  await page.getByLabel("Model file").setInputFiles(glb);
  await expect.poll(() => page.evaluate(() => Object.values((window as any).__viewport.doc.assets).map((a: any) => a.name))).toContain("mine.glb");

  const url = await download(page, info.outputPath("site.html"));
  await page.goto(url);
  const scenes = page.locator("canvas.vp-scene");
  await expect(scenes).toHaveCount(2);
  for (const [i, scene] of (await scenes.all()).entries()) {
    await scene.scrollIntoViewIfNeeded();
    await expect.poll(() => colours(scene), { message: `layer ${i} drew nothing` }).toBeGreaterThan(20);
  }
  await page.screenshot({ path: info.outputPath("published.png"), fullPage: true });

  // Dragging turns the model.
  const model = page.getByLabel(/3D model/);
  await model.scrollIntoViewIfNeeded();
  const before = await picture(model);
  const at = (await model.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2 + 90, at.y + at.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => picture(model)).not.toBe(before);
  expect(errors).toEqual([]);
});
