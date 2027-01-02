// Makes every logo file from the owner's artwork in assets/brand/reference.
// - The mark (the V with its selection box) is traced from tile-dark.webp as straight lines, so that it is
//   sharp at any size. Small sizes get bolder lines and lose the cross, which would only be a smudge.
// - The two tiles, dotted edge and all, are cut from tile-dark.webp and tile-light.png as they are.
// - The name "Viewport" is cut from viewport-on-light.jpeg and viewport-on-dark.jpeg: where the two agree
//   there is ink, where they differ there is ground.
// Run: pnpm --filter @viewport/web brand   (uses Playwright and the installed Edge)
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** The mark, in the pixels of tile-dark.webp. `small` is the version for 48 pixels and under, `tiny` the one for browser tabs. */
function mark(ink, { small = false, tiny = false, x = 176, y = 196, width = 654, height = 610, before = "" } = {}) {
  const [line, side, ring] = tiny ? [30, 62, 0] : small ? [25, 46, 20] : [12.8, 30.2, 8.8];
  small ||= tiny;
  const corners = [[583.9, 228.2], [798.1, 279.4], [749.1, 486], [531.6, 432.7]];
  const box = `M${corners.map((c) => c.join(" ")).join("L")}Z`;
  const v = "M184 300H310L467 612L630 300H759L506 798H435Z";
  const square = (size, extra) => corners.map(([cx, cy]) => `<rect x="${cx - size / 2}" y="${cy - size / 2}" width="${size}" height="${size}" transform="rotate(13.4 ${cx} ${cy})" ${extra}/>`).join("");
  const all = `x="${x}" y="${y}" width="${width}" height="${height}"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${width} ${height}" width="${width}" height="${height}">${before}<defs><mask id="v" maskUnits="userSpaceOnUse" ${all}><path d="${v}" fill="#fff"/><path d="${box}" fill="none" stroke="#000" stroke-width="${small ? 34 : line}"/>${small ? "" : '<path d="M646.3 337.3l29.4 50M635.5 377l50.6-30" stroke="#000" stroke-width="10"/>'}</mask><mask id="b" maskUnits="userSpaceOnUse" ${all}><rect ${all} fill="#fff"/><path d="${v}"/>${square(side, "")}</mask></defs><rect ${all} fill="${ink}" mask="url(#v)"/><path d="${box}" fill="none" stroke="${ink}" stroke-width="${line}" mask="url(#b)"/>${square(side, `fill="${tiny ? ink : "none"}" stroke="${ink}" stroke-width="${ring}"`)}</svg>\n`;
}
/** A square icon with the mark on near-black, for places that cut their own corners or show it tiny. */
const icon = (radius, edge, { x = 43, y = 54, size = 895, ...options } = {}) =>
  mark("#fff", { x, y, width: size, height: size, before: `<rect x="${x + edge / 2}" y="${y + edge / 2}" width="${size - edge}" height="${size - edge}" rx="${radius}" fill="#141414"${edge ? ` stroke="#6a6a6a" stroke-width="${edge}"` : ""}/>`, ...options });

const here = join(dirname(fileURLToPath(import.meta.url)), "../../../assets/brand");
const art = (name) => `data:image/${name.split(".").pop()};base64,${readFileSync(join(here, "reference", name)).toString("base64")}`;
const outBrand = join(here, "png");
const outWeb = join(here, "../../apps/web/public/brand");
mkdirSync(outBrand, { recursive: true });
mkdirSync(outWeb, { recursive: true });

const browser = await chromium.launch({ channel: process.env.CI ? undefined : "msedge" });
const page = await browser.newPage();
const files = await page.evaluate(
  async ({ onLight, onDark, tiles, drawn }) => {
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
          const raw = ink === "wordmark" ? (d - DARK) / (255 - DARK) : (255 - l) / 238;
          const a = clamp((raw - 0.08) / 0.84);
          if (!a) continue;
          for (let c = 0; c < 3; c++) {
            out.data[i + c] = ink === "wordmark" ? 255 : 0;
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
    const piece = { wordmark: cut(690, 880, "wordmark"), "wordmark-dark": cut(690, 880, "wordmark-dark") };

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
    /** A tile without the white around it. The white is found from the corner of the picture of the dark one. */
    const night = await pixels(tiles.dark.url);
    const outside = new Uint8Array(night.width * night.height);
    const queue = [0];
    while (queue.length) {
      const i = queue.pop();
      if (outside[i] || night.data[i * 4] < 205) continue;
      outside[i] = 1;
      const x = i % night.width;
      if (x) queue.push(i - 1);
      if (x < night.width - 1) queue.push(i + 1);
      if (i >= night.width) queue.push(i - night.width);
      if (i < outside.length - night.width) queue.push(i + night.width);
    }
    const shape = new ImageData(night.width, night.height);
    for (let i = 0; i < outside.length; i++) shape.data[i * 4 + 3] = outside[i] ? 0 : 255;
    const shapes = new OffscreenCanvas(night.width, night.height);
    shapes.getContext("2d").putImageData(shape, 0, 0);
    async function tile({ url, box: [x, y, size] }, to) {
      const img = new Image();
      img.src = url;
      await img.decode();
      const c = new OffscreenCanvas(size, size);
      const g = c.getContext("2d");
      g.drawImage(img, -x, -y);
      g.globalCompositeOperation = "destination-in";
      g.imageSmoothingQuality = "high";
      const [sx, sy, whole] = tiles.dark.box;
      g.drawImage(shapes, sx + 1, sy + 1, whole - 2, whole - 2, 0, 0, size, size);
      return scaled(c, to);
    }
    async function picture(svg, size) {
      const img = new Image();
      img.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
      await img.decode();
      const c = new OffscreenCanvas(size, size);
      c.getContext("2d").drawImage(img, 0, 0, size, size);
      return c;
    }

    const out = {};
    for (const name of ["wordmark", "wordmark-dark"]) for (const h of [32, 64, 128]) out[`${name}-${h}.png`] = await png(scaled(piece[name], h));
    for (const name of ["dark", "light"]) for (const size of [192, 384]) out[`tile-${name}-${size}.png`] = await png(await tile(tiles[name], size));
    for (const [name, size, svg] of drawn) out[name] = await png(await picture(svg, size));
    return { out, sizes: Object.entries(piece).map(([n, c]) => `${n} ${c.width}x${c.height}`) };
  },
  {
    onLight: art("viewport-on-light.jpeg"),
    onDark: art("viewport-on-dark.jpeg"),
    // Where each tile is in its picture: left, top and size.
    tiles: { dark: { url: art("tile-dark.webp"), box: [43, 54, 895] }, light: { url: art("tile-light.png"), box: [22, 15, 558] } },
    drawn: [
      ["icon-512.png", 512, icon(0, 0)],
      ["icon-192.png", 192, icon(0, 0)],
      ["apple-touch-icon.png", 180, icon(0, 0)],
      ["favicon-32.png", 32, icon(170, 24, { tiny: true, x: 128, y: 126, size: 750 })],
      ["favicon-16.png", 16, icon(150, 0, { tiny: true, x: 144, y: 142, size: 716 })],
    ],
  },
);
await browser.close();

for (const [name, b64] of Object.entries(files.out)) {
  const buf = Buffer.from(b64, "base64");
  writeFileSync(join(outBrand, name), buf);
  writeFileSync(join(outWeb, name), buf);
}
for (const [name, svg] of [["mark.svg", mark("#fff")], ["mark-dark.svg", mark("#000")], ["mark-small.svg", mark("#fff", { small: true })], ["mark-small-dark.svg", mark("#000", { small: true })]])
  for (const folder of [outBrand, outWeb]) writeFileSync(join(folder, name), svg);
console.log(`wrote ${Object.keys(files.out).length} files: ${files.sizes.join(", ")}`);
