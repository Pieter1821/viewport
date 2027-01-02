// Derives every logo file from the owner's artwork in assets/brand/reference: the same logo
// on white (viewport-on-light.jpeg) and on near-black (viewport-on-dark.jpeg).
// Where the two pictures agree there is ink; where they differ there is ground. That gives a
// clean cut-out with soft edges. The shapes are never redrawn; small sizes only get bolder lines.
// Run: pnpm --filter @viewport/web brand   (uses Playwright and the installed Edge)
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = join(dirname(fileURLToPath(import.meta.url)), "../../../assets/brand");
const art = (name) => `data:image/jpeg;base64,${readFileSync(join(here, "reference", name)).toString("base64")}`;
const outBrand = join(here, "png");
const outWeb = join(here, "../../apps/web/public/brand");
mkdirSync(outBrand, { recursive: true });
mkdirSync(outWeb, { recursive: true });

const browser = await chromium.launch({ channel: process.env.CI ? undefined : "msedge" });
const page = await browser.newPage();
const files = await page.evaluate(
  async ({ onLight, onDark }) => {
    const DARK = 18; // The ground of the dark picture.
    async function pixels(url) {
      const img = new Image();
      img.src = url;
      await img.decode();
      const x = new OffscreenCanvas(img.width, img.height).getContext("2d");
      x.drawImage(img, 0, 0);
      return x.getImageData(0, 0, img.width, img.height);
    }
    const light = await pixels(onLight);
    const dark = await pixels(onDark);
    const { width, height } = light;
    const clamp = (v) => Math.min(1, Math.max(0, v));

    /** One piece of the artwork, cut out and trimmed. */
    function cut(top, bottom, ink) {
      const out = new ImageData(width, height);
      let [x0, y0, x1, y1] = [width, height, 0, 0];
      for (let y = top; y < bottom; y++)
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          const mean = (d) => (d[i] + d[i + 1] + d[i + 2]) / 3;
          const l = mean(light.data);
          const d = mean(dark.data);
          const raw = ink === "symbol" || ink === "symbol-dark" ? 1 - (l - d) / (255 - DARK) : ink === "wordmark" ? (d - DARK) / (255 - DARK) : (255 - l) / 238;
          const a = clamp((raw - 0.08) / 0.84);
          if (!a) continue;
          for (let c = 0; c < 3; c++) {
            // Take the ground back out of the soft edges, so that no halo is left.
            const k = Math.max(a, 0.2);
            out.data[i + c] =
              ink === "wordmark" ? 255 : ink === "wordmark-dark" ? 17 : 255 * clamp((ink === "symbol" ? dark.data[i + c] - DARK * (1 - k) : light.data[i + c] - 255 * (1 - k)) / k / 255);
          }
          out.data[i + 3] = a * 255;
          if (a > 0.3) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
        }
      const whole = new OffscreenCanvas(width, height);
      whole.getContext("2d").putImageData(out, 0, 0);
      const c = new OffscreenCanvas(x1 - x0 + 1, y1 - y0 + 1);
      c.getContext("2d").drawImage(whole, -x0, -y0);
      return c;
    }
    const piece = { symbol: cut(150, 690, "symbol"), "symbol-dark": cut(150, 690, "symbol-dark"), wordmark: cut(690, 880, "wordmark"), "wordmark-dark": cut(690, 880, "wordmark-dark") };

    /** The same shape with its lines made bolder by `by` pixels of the artwork on each side. */
    function bolder(c, by) {
      const pad = Math.ceil(by);
      const o = new OffscreenCanvas(c.width + pad * 2, c.height + pad * 2);
      const x = o.getContext("2d");
      for (let r = by; r > 0; r -= 1) for (let t = 0; t < 24; t++) x.drawImage(c, pad + r * Math.cos((t * Math.PI) / 12), pad + r * Math.sin((t * Math.PI) / 12));
      x.drawImage(c, pad, pad);
      return o;
    }
    /** Halved until close, so that thin lines stay smooth. */
    function scaled(c, h) {
      let from = c;
      const step = (w, hh) => {
        const o = new OffscreenCanvas(w, hh);
        const x = o.getContext("2d");
        x.imageSmoothingQuality = "high";
        x.drawImage(from, 0, 0, w, hh);
        return o;
      };
      while (from.height > h * 2) from = step(Math.round(from.width / 2), Math.round(from.height / 2));
      return step(Math.round((c.width * h) / c.height), h);
    }
    async function png(c) {
      const buf = new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer());
      let s = "";
      for (const v of buf) s += String.fromCharCode(v);
      return btoa(s);
    }
    /** Square icon: the symbol on black. */
    function icon(size, radius, by, part) {
      const c = new OffscreenCanvas(size, size);
      const x = c.getContext("2d");
      x.fillStyle = "#000";
      x.beginPath();
      x.roundRect(0, 0, size, size, radius);
      x.fill();
      const sym = scaled(by ? bolder(piece.symbol, by) : piece.symbol, Math.round(size * part));
      x.drawImage(sym, Math.round((size - sym.width) / 2), Math.round((size - sym.height) / 2 + size * 0.02));
      return c;
    }

    const out = {};
    // The bars show the symbol about 28 high, where a line of the artwork would be half a pixel.
    for (const name of ["symbol", "symbol-dark"]) for (const [h, by] of [[48, 4], [96, 4], [192, 2]]) out[`${name}-${h}.png`] = await png(scaled(bolder(piece[name], by), h));
    out["symbol-466.png"] = await png(piece.symbol);
    for (const name of ["wordmark", "wordmark-dark"]) for (const h of [32, 64, 128]) out[`${name}-${h}.png`] = await png(scaled(piece[name], h));
    out["icon-512.png"] = await png(icon(512, 0, 0, 0.5));
    out["icon-192.png"] = await png(icon(192, 0, 2, 0.5));
    out["apple-touch-icon.png"] = await png(icon(180, 0, 2, 0.54));
    out["favicon-32.png"] = await png(icon(32, 7, 7, 0.72));
    out["favicon-16.png"] = await png(icon(16, 3, 9, 0.8));
    return { out, sizes: Object.entries(piece).map(([n, c]) => `${n} ${c.width}x${c.height}`) };
  },
  { onLight: art("viewport-on-light.jpeg"), onDark: art("viewport-on-dark.jpeg") },
);
await browser.close();

for (const [name, b64] of Object.entries(files.out)) {
  const buf = Buffer.from(b64, "base64");
  writeFileSync(join(outBrand, name), buf);
  writeFileSync(join(outWeb, name), buf);
}
console.log(`wrote ${Object.keys(files.out).length} files: ${files.sizes.join(", ")}`);
