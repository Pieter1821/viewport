/**
 * Plans the brush strokes of a drawing recipe from a picture you may use, such as one in the public domain.
 *   node scripts/make-recipe.mjs <plan.json> <picture> <recipe.json> [preview.png]
 * The plan names the layers, in order, with the part of the picture each covers and the brushes it uses, large ones
 * first. Smaller brushes only go where the painting still differs from the picture, along its forms. The same plan
 * and picture always give the same recipe. Needs ffmpeg, to read the picture. Nothing of the picture itself is kept.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const [planFile, picture, out, preview] = process.argv.slice(2);
const plan = JSON.parse(readFileSync(planFile, "utf8"));
const { width: W, height: H } = plan;
const raw = execFileSync("ffmpeg", ["-v", "error", "-i", picture, "-vf", `${plan.crop ? `crop=${plan.crop},` : ""}scale=${W}:${H}:flags=area,eq=${plan.tone ?? "gamma=1"},median=radius=2,gblur=sigma=0.7`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1e9 });
const ref = [0, 1, 2].map((c) => Float32Array.from({ length: W * H }, (_, i) => raw[i * 3 + c]));

let seed = plan.seed ?? 1;
const roll = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

/** Three box blurs, which together are as good as a Gaussian one. */
function blur(src, sigma) {
  const r = Math.max(0, Math.round(sigma * 0.9));
  if (!r) return src;
  let a = Float32Array.from(src);
  let b = new Float32Array(a.length);
  const pass = (from, to, n, m, step, jump) => {
    for (let j = 0; j < m; j++) {
      const at = (i) => j * jump + Math.min(n - 1, Math.max(0, i)) * step;
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += from[at(i)];
      for (let i = 0; i < n; i++) {
        to[at(i)] = sum / (2 * r + 1);
        sum += from[at(i + r + 1)] - from[at(i - r)];
      }
    }
  };
  for (let k = 0; k < 3; k++) {
    pass(a, b, W, H, 1, W);
    pass(b, a, H, W, W, 1);
  }
  return a;
}

// Which way the forms run: across the change in brightness, agreed between neighbours.
const flows = new Map();
function flow(sigma) {
  const key = Math.round(sigma * 2);
  if (flows.has(key)) return flows.get(key);
  const grey = blur(ref[0].map((r, i) => r * 0.3 + ref[1][i] * 0.59 + ref[2][i] * 0.11), sigma * 0.6);
  const [xx, yy, xy] = [0, 1, 2].map(() => new Float32Array(W * H));
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const [gx, gy] = [grey[i + 1] - grey[i - 1], grey[i + W] - grey[i - W]];
      [xx[i], yy[i], xy[i]] = [gx * gx, gy * gy, gx * gy];
    }
  const [a, b, c] = [xx, yy, xy].map((t) => blur(t, sigma * 1.6));
  const turn = a.map((v, i) => 0.5 * Math.atan2(2 * c[i], v - b[i]) + Math.PI / 2);
  flows.set(key, turn);
  return turn;
}

/** Where a layer may be painted: inside its outline, and not inside the ones after it that cover it. */
function mask(shapes) {
  const m = new Uint8Array(W * H);
  for (const poly of shapes)
    for (let y = 0; y < H; y++) {
      const cuts = [];
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [[ax, ay], [bx, by]] = [poly[i], poly[j]];
        if (ay > y !== by > y) cuts.push(((bx - ax) * (y - ay)) / (by - ay) + ax);
      }
      cuts.sort((p, q) => p - q);
      for (let k = 0; k + 1 < cuts.length; k += 2) for (let x = Math.max(0, Math.ceil(cuts[k])); x < Math.min(W, cuts[k + 1]); x++) m[y * W + x] = 1;
    }
  return m;
}

const ground = [1, 3, 5].map((i) => Number.parseInt(plan.background.slice(i, i + 2), 16));
const canvas = ground.map((v) => new Float32Array(W * H).fill(v));
const cover = new Float32Array(W * H);
/** The same shape the brush leaves in Viewport: round, and narrower towards both ends. */
function paint(points, color, alpha) {
  let [l, t, r, b] = [W, H, 0, 0];
  for (let k = 0; k + 1 < Math.max(2, points.length); k++) {
    const [p, q] = [points[k], points[Math.min(points.length - 1, k + 1)]];
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const long = dx * dx + dy * dy || 1;
    const far = Math.max(p[2], q[2]) / 2 + 1;
    for (let y = Math.max(0, Math.floor(Math.min(p[1], q[1]) - far)); y <= Math.min(H - 1, Math.max(p[1], q[1]) + far); y++)
      for (let x = Math.max(0, Math.floor(Math.min(p[0], q[0]) - far)); x <= Math.min(W - 1, Math.max(p[0], q[0]) + far); x++) {
        const u = Math.min(1, Math.max(0, ((x - p[0]) * dx + (y - p[1]) * dy) / long));
        const c = Math.min(1, (p[2] + (q[2] - p[2]) * u) / 2 + 0.5 - Math.hypot(x - p[0] - dx * u, y - p[1] - dy * u));
        if (c > cover[y * W + x]) cover[y * W + x] = c;
      }
    l = Math.min(l, p[0] - far, q[0] - far); r = Math.max(r, p[0] + far, q[0] + far);
    t = Math.min(t, p[1] - far, q[1] - far); b = Math.max(b, p[1] + far, q[1] + far);
  }
  for (let y = Math.max(0, Math.floor(t)); y <= Math.min(H - 1, b); y++)
    for (let x = Math.max(0, Math.floor(l)); x <= Math.min(W - 1, r); x++) {
      const i = y * W + x;
      if (!cover[i]) continue;
      for (let c = 0; c < 3; c++) canvas[c][i] += (color[c] - canvas[c][i]) * cover[i] * alpha;
      cover[i] = 0;
    }
}

const masks = plan.layers.map((l) => mask(l.area));
const layers = [];
let total = 0;
plan.layers.forEach((layer, n) => {
  const may = masks[n].map((v, i) => (v && !(layer.under ?? []).some((name) => masks[plan.layers.findIndex((l) => l.name === name)][i]) ? 1 : 0));
  const strokes = [];
  for (const { size, opacity = 1, limit = 12, long = 7, only } of layer.brushes) {
    const soft = ref.map((c) => blur(c, size * 0.28));
    // A wide brush stays further from the edge of its shape, so that it does not spill over it.
    const well = blur(Float32Array.from(may), size * 0.34);
    const ok = may.map((v, i) => (v && well[i] > 0.78 ? 1 : 0));
    const turn = flow(Math.max(2.5, size * 0.5));
    const step = Math.max(1.6, size * 0.5);
    const off = (i) => Math.hypot(soft[0][i] - canvas[0][i], soft[1][i] - canvas[1][i], soft[2][i] - canvas[2][i]);
    const lighter = (i) => soft[0][i] + soft[1][i] + soft[2][i] - canvas[0][i] - canvas[1][i] - canvas[2][i];
    const cells = [];
    for (let y = step / 2; y < H; y += step) for (let x = step / 2; x < W; x += step) cells.push([x, y, roll()]);
    cells.sort((a, b) => a[2] - b[2]);
    for (const [cx, cy] of cells) {
      // The worst place nearby, if this brush can still help there.
      let [best, sum, seen] = [-1, 0, 0];
      let worst = 0;
      const reach = Math.ceil(step / 2);
      const hop = Math.max(1, Math.floor(reach / 3));
      for (let y = Math.max(0, Math.round(cy) - reach); y <= Math.min(H - 1, Math.round(cy) + reach); y += hop)
        for (let x = Math.max(0, Math.round(cx) - reach); x <= Math.min(W - 1, Math.round(cx) + reach); x += hop) {
          const i = y * W + x;
          if (!ok[i]) continue;
          const e = off(i);
          sum += e;
          seen++;
          if (e >= worst) [worst, best] = [e, i];
        }
      if (best < 0 || sum / seen < limit) continue;
      if (only && (only === "light") !== lighter(best) > 0) continue;
      const color = soft.map((c) => c[best]);
      const line = [[best % W, Math.floor(best / W)]];
      for (const way of [1, -1]) {
        let [x, y] = way === 1 ? line.at(-1) : line[0];
        let [dx, dy] = [0, 0];
        for (let k = 0; k < long / 2; k++) {
          const i = Math.round(y) * W + Math.round(x);
          let [ux, uy] = [Math.cos(turn[i]), Math.sin(turn[i])];
          if (k ? ux * dx + uy * dy < 0 : way < 0) [ux, uy] = [-ux, -uy];
          [dx, dy] = k ? [dx * 0.4 + ux * 0.6, dy * 0.4 + uy * 0.6] : [ux, uy];
          const d = Math.hypot(dx, dy) || 1;
          [x, y] = [x + (dx / d) * size * 0.8, y + (dy / d) * size * 0.8];
          if (x < 0 || y < 0 || x > W - 1 || y > H - 1) break;
          const j = Math.round(y) * W + Math.round(x);
          // It stops where the colour would do more harm than good.
          if (!ok[j] || Math.hypot(soft[0][j] - color[0], soft[1][j] - color[1], soft[2][j] - color[2]) > off(j) * 1.05 + 1) break;
          way === 1 ? line.push([x, y]) : line.unshift([x, y]);
        }
      }
      const last = line.length - 1;
      const points = line.map(([x, y], k) => [+x.toFixed(1), +y.toFixed(1), +(size * (last ? 0.5 + 0.5 * Math.sin((Math.PI * (k + 0.5)) / (last + 1)) : 0.9)).toFixed(1)]);
      const hex = `#${color.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
      paint(points, color, opacity);
      strokes.push([hex, opacity, size, points.flatMap(([x, y]) => [x, y])]);
    }
  }
  total += strokes.length;
  layers.push({ name: layer.name, strokes });
  console.log(`${layer.name}: ${strokes.length} strokes`);
});
const miss = Math.sqrt(canvas.reduce((s, c, k) => s + c.reduce((n, v, i) => n + (v - ref[k][i]) ** 2, 0), 0) / (W * H * 3));
writeFileSync(out, JSON.stringify({ format: "viewport-recipe", version: 1, name: plan.name, credit: plan.credit, width: W, height: H, background: plan.background, layers }));
console.log(`${total} strokes, ${(readFileSync(out).length / 1024).toFixed(0)} KB, differs by ${miss.toFixed(1)} of 255 on average`);
if (preview) {
  const px = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) px[i * 3 + c] = canvas[c][i];
  execFileSync("ffmpeg", ["-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${W}x${H}`, "-i", "-", preview], { input: px });
}
