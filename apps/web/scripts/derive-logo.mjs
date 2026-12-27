// Derives every logo file from the owner's artwork, reference/viewport-original.png.
// The artwork sits on a near-black background; this keys it out (brightness becomes
// opacity, colour is un-premultiplied), so the result composites on dark surfaces
// exactly like the original, glass frame included.
// Run: pnpm --filter @viewport/web brand   (uses Playwright and the installed Edge)
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = join(dirname(fileURLToPath(import.meta.url)), "../../../assets/brand");
const src = readFileSync(join(here, "reference/viewport-original.png")).toString("base64");
const outBrand = join(here, "png");
const outWeb = join(here, "../../apps/web/public/brand");
mkdirSync(outBrand, { recursive: true });
mkdirSync(outWeb, { recursive: true });

// Regions in the 1254 x 1254 artwork.
const SYMBOL = { x: 282, y: 248, w: 690, h: 466 };
const WORD = { x: 160, y: 776, w: 936, h: 214 };

const browser = await chromium.launch({ channel: process.env.CI ? undefined : "msedge" });
const page = await browser.newPage();
const files = await page.evaluate(
  async ({ src, SYMBOL, WORD }) => {
    const img = new Image();
    img.src = `data:image/png;base64,${src}`;
    await img.decode();

    /** `white`: the lettering is pure white, so key on the darkest channel and drop coloured glow. */
    function keyed(r, height, white = false) {
      const scale = height / r.h;
      const w = Math.round(r.w * scale);
      const c = new OffscreenCanvas(w, height);
      const x = c.getContext("2d");
      x.imageSmoothingQuality = "high";
      x.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, w, height);
      const d = x.getImageData(0, 0, w, height);
      const p = d.data;
      const floor = 16; // background noise and the faint corner glow
      for (let i = 0; i < p.length; i += 4) {
        const m = white ? Math.min(p[i], p[i + 1], p[i + 2]) : Math.max(p[i], p[i + 1], p[i + 2]);
        const f = white ? 40 : floor;
        const a = Math.max(0, Math.min(1, (m - f) / (255 - f)));
        if (white && a > 0) {
          p[i] = p[i + 1] = p[i + 2] = 255;
          p[i + 3] = Math.round(a * 255);
          continue;
        }
        if (a === 0) {
          p[i + 3] = 0;
          continue;
        }
        p[i] = Math.min(255, p[i] / a);
        p[i + 1] = Math.min(255, p[i + 1] / a);
        p[i + 2] = Math.min(255, p[i + 2] / a);
        p[i + 3] = Math.round(a * 255);
      }
      x.putImageData(d, 0, 0);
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
      const sym = keyed(SYMBOL, Math.round(size * 0.56));
      x.drawImage(sym, (size - sym.width) / 2, (size - sym.height) / 2 + size * 0.01);
      return c;
    }

    const out = {};
    for (const h of [48, 96, 240]) out[`symbol-${h}.png`] = await png(keyed(SYMBOL, h));
    for (const h of [32, 64, 160]) out[`wordmark-${h}.png`] = await png(keyed(WORD, h, true));
    out["icon-512.png"] = await png(icon(512, 0));
    out["icon-192.png"] = await png(icon(192, 0));
    out["apple-touch-icon.png"] = await png(icon(180, 0));
    out["favicon-32.png"] = await png(icon(32, 7));
    out["favicon-16.png"] = await png(icon(16, 3));
    return out;
  },
  { src, SYMBOL, WORD },
);
await browser.close();

for (const [name, b64] of Object.entries(files)) {
  const buf = Buffer.from(b64, "base64");
  writeFileSync(join(outBrand, name), buf);
  writeFileSync(join(outWeb, name), buf);
}
console.log(`wrote ${Object.keys(files).length} files`);
