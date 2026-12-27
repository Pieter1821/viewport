// Derives every logo file from the owner's artwork, reference/viewport-variants.png:
// the symbol with a dark wordmark (left) and with a white one (right), on a
// transparent background. The art is only cropped and scaled, never redrawn.
// Run: pnpm --filter @viewport/web brand   (uses Playwright and the installed Edge)
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = join(dirname(fileURLToPath(import.meta.url)), "../../../assets/brand");
const src = readFileSync(join(here, "reference/viewport-variants.png")).toString("base64");
const outBrand = join(here, "png");
const outWeb = join(here, "../../apps/web/public/brand");
mkdirSync(outBrand, { recursive: true });
mkdirSync(outWeb, { recursive: true });

// Regions in the 2172 x 724 artwork.
const SYMBOL = { x: 45, y: 240, w: 380, h: 225 };
const WORD_DARK = { x: 433, y: 287, w: 644, h: 145 };
const WORD_LIGHT = { x: 1532, y: 287, w: 601, h: 141 };

const browser = await chromium.launch({ channel: process.env.CI ? undefined : "msedge" });
const page = await browser.newPage();
const files = await page.evaluate(
  async ({ src, SYMBOL, WORD_DARK, WORD_LIGHT }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${src}`;
    await img.decode();

    function crop(r, height) {
      const w = Math.round((r.w * height) / r.h);
      const c = new OffscreenCanvas(w, height);
      const x = c.getContext("2d");
      x.imageSmoothingQuality = "high";
      x.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, w, height);
      return c;
    }

    async function png(c) {
      const b = await c.convertToBlob({ type: "image/png" });
      const buf = new Uint8Array(await b.arrayBuffer());
      let s = "";
      for (const v of buf) s += String.fromCharCode(v);
      return btoa(s);
    }

    /** Square icon: the symbol on near-black, as in the artwork. */
    function icon(size, radius) {
      const c = new OffscreenCanvas(size, size);
      const x = c.getContext("2d");
      x.fillStyle = "#05050a";
      if (radius) {
        x.beginPath();
        x.roundRect(0, 0, size, size, radius);
        x.fill();
      } else x.fillRect(0, 0, size, size);
      const sym = crop(SYMBOL, Math.round(size * 0.46));
      x.drawImage(sym, (size - sym.width) / 2, (size - sym.height) / 2 + size * 0.01);
      return c;
    }

    const out = {};
    for (const h of [48, 96, 192]) out[`symbol-${h}.png`] = await png(crop(SYMBOL, h));
    for (const h of [32, 64, 128]) {
      out[`wordmark-${h}.png`] = await png(crop(WORD_LIGHT, h));
      out[`wordmark-dark-${h}.png`] = await png(crop(WORD_DARK, h));
    }
    out["icon-512.png"] = await png(icon(512, 0));
    out["icon-192.png"] = await png(icon(192, 0));
    out["apple-touch-icon.png"] = await png(icon(180, 0));
    out["favicon-32.png"] = await png(icon(32, 7));
    out["favicon-16.png"] = await png(icon(16, 3));
    return out;
  },
  { src, SYMBOL, WORD_DARK, WORD_LIGHT },
);
await browser.close();

for (const [name, b64] of Object.entries(files)) {
  const buf = Buffer.from(b64, "base64");
  writeFileSync(join(outBrand, name), buf);
  writeFileSync(join(outWeb, name), buf);
}
console.log(`wrote ${Object.keys(files).length} files`);
