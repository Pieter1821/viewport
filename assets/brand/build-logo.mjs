// Generates every Viewport brand SVG from one set of shapes.
// Shapes are traced in the coordinate space of reference/viewport-original.png (1254 x 1254).
// Run: node assets/brand/build-logo.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

// Symbol bounds in source space.
const VB = { x: 280, y: 246, w: 690, h: 468 };

const shapes = {
  // Rounded rectangle frame whose top-left corner tucks behind the V.
  frame:
    "M343 400H430V258H915A45 45 0 0 1 960 303V650A45 45 0 0 1 915 695H343A45 45 0 0 1 298 650V445A45 45 0 0 1 343 400Z" +
    "M440 316H868A22 22 0 0 1 890 338V610A22 22 0 0 1 868 632H385A22 22 0 0 1 363 610V440A22 22 0 0 1 385 418H440Z",
  // Narrow violet arm, behind the left stroke; leaves the frame at the top right as glass.
  right: "M772 358H956L748 672 652 522 754 368C758 362 764 358 772 358Z",
  // Wide left arm with soft ends, in front.
  left: "M306 258H440C470 258 495 272 510 296L742 660C752 677 740 702 712 702H590C566 702 550 690 538 672L296 282C288 269 294 258 306 258Z",
  // Frame interior, where the violet arm is fully opaque.
  inner: "M298 316H890V695H298Z",
};

/** `light` gives the glass frame enough contrast on white backgrounds. */
function defs(id, light = false) {
  const frame = light
    ? `<stop offset="0" stop-color="#6F62D8" stop-opacity="0.85"/><stop offset="0.4" stop-color="#B7B0E6" stop-opacity="0.55"/><stop offset="0.66" stop-color="#B7B0E6" stop-opacity="0.55"/><stop offset="1" stop-color="#5546C8" stop-opacity="0.9"/>`
    : `<stop offset="0" stop-color="#CFC6FF" stop-opacity="0.9"/><stop offset="0.38" stop-color="#4A4482" stop-opacity="0.32"/><stop offset="0.66" stop-color="#4A4482" stop-opacity="0.32"/><stop offset="1" stop-color="#F3EFFF" stop-opacity="0.96"/>`;
  return `<defs>
<linearGradient id="${id}F" x1="298" y1="695" x2="960" y2="258" gradientUnits="userSpaceOnUse">${frame}</linearGradient>
<linearGradient id="${id}L" x1="330" y1="262" x2="705" y2="702" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#20E6FF"/><stop offset="0.34" stop-color="#2A8CFF"/><stop offset="0.62" stop-color="#2F45F5"/><stop offset="0.84" stop-color="#5B45FF"/><stop offset="1" stop-color="#B53DFF"/></linearGradient>
<linearGradient id="${id}R" x1="910" y1="360" x2="690" y2="580" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#A24DFF"/><stop offset="1" stop-color="#2A1ED4"/></linearGradient>
<clipPath id="${id}C"><path d="${shapes.inner}"/></clipPath>
<filter id="${id}S" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="10" dy="6" stdDeviation="12" flood-color="#08052A" flood-opacity="0.55"/></filter>
</defs>`;
}

/** The symbol's drawing, in source space. `simple` drops glass and shadow for tiny sizes. */
function symbolBody(id, simple = false) {
  if (simple) {
    return `<path fill="url(#${id}F)" fill-rule="evenodd" d="${shapes.frame}"/>
<path fill="url(#${id}R)" d="${shapes.right}"/>
<path fill="url(#${id}L)" d="${shapes.left}"/>`;
  }
  return `<path fill="url(#${id}R)" opacity="0.38" d="${shapes.right}"/>
<path fill="url(#${id}R)" clip-path="url(#${id}C)" d="${shapes.right}"/>
<path fill="url(#${id}F)" fill-rule="evenodd" d="${shapes.frame}"/>
<path fill="url(#${id}L)" filter="url(#${id}S)" d="${shapes.left}"/>`;
}

const vb = `${VB.x} ${VB.y} ${VB.w} ${VB.h}`;
const svg = (viewBox, body, extra = "") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" role="img" aria-label="Viewport"${extra}><title>Viewport</title>${body}</svg>\n`;

// Symbol alone.
writeFileSync(join(here, "viewport-symbol.svg"), svg(vb, defs("vp") + symbolBody("vp")));

// Favicon: simplified, tighter crop, readable at 16-32 px.
writeFileSync(join(here, "favicon.svg"), svg(vb, defs("fv") + symbolBody("fv", true)));

// Wordmark: "Viewport" in Plus Jakarta Sans Bold, converted to outlines (SIL OFL 1.1 permits this),
// so the logo never depends on an installed font. Regenerate wordmark.json only if the lettering changes.
const word = JSON.parse(readFileSync(join(here, "wordmark.json"), "utf8"));
const wordW = word.bounds.x2 - word.bounds.x1;
/** Wordmark scaled to `width`, with its baseline at (x, y). */
const wordmark = (x, y, width, color) => `<path fill="${color}" transform="translate(${x} ${y}) scale(${(width / wordW).toFixed(5)})" d="${word.d}"/>`;

// Stacked logo: symbol over the wordmark, which is wider than the symbol (as in the original).
function stacked(id, textColor, light = false) {
  const symW = 660;
  const symH = (symW * VB.h) / VB.w;
  const wW = 920;
  const s = wW / wordW;
  const capTop = 20 + symH + 88;
  const baseline = capTop - word.bounds.y1 * s;
  const height = Math.ceil(baseline + word.bounds.y2 * s + 20);
  return svg(
    `0 0 1000 ${height}`,
    `<svg x="${(1000 - symW) / 2}" y="20" width="${symW}" height="${symH.toFixed(1)}" viewBox="${vb}">${defs(id, light)}${symbolBody(id)}</svg>
${wordmark((1000 - wW) / 2, baseline.toFixed(1), wW, textColor)}`,
  );
}

// Horizontal lockup for headers and the app top bar: symbol left, wordmark right.
function horizontal(id, textColor, light = false) {
  const symH = 120;
  const symW = (symH * VB.w) / VB.h;
  const wW = 440;
  const s = wW / wordW;
  const capH = -word.bounds.y1 * s;
  const baseline = (symH + capH) / 2 + 4;
  const width = Math.ceil(symW + 34 + wW + 4);
  return svg(
    `0 0 ${width} ${symH + 24}`,
    `<svg x="0" y="0" width="${symW.toFixed(1)}" height="${symH}" viewBox="${vb}">${defs(id, light)}${symbolBody(id)}</svg>
${wordmark((symW + 34).toFixed(1), baseline.toFixed(1), wW, textColor)}`,
  );
}
writeFileSync(join(here, "viewport-logo-horizontal-dark.svg"), horizontal("hd", "#FFFFFF"));
writeFileSync(join(here, "viewport-logo-horizontal-light.svg"), horizontal("hl", "#0B0B14", true));
writeFileSync(join(here, "viewport-logo-dark.svg"), stacked("ld", "#FFFFFF"));
writeFileSync(join(here, "viewport-logo-light.svg"), stacked("ll", "#0B0B14", true));

// One-colour mark for print, embossing and single-colour UI.
writeFileSync(
  join(here, "viewport-mono.svg"),
  svg(vb, `<path fill="currentColor" fill-rule="evenodd" opacity="0.45" d="${shapes.frame}"/><path fill="currentColor" opacity="0.7" d="${shapes.right}"/><path fill="currentColor" d="${shapes.left}"/>`),
);

// App icon: dark tile with the same soft blue and violet glow as the original artwork.
writeFileSync(
  join(here, "viewport-app-icon.svg"),
  svg(
    "0 0 512 512",
    `<defs><radialGradient id="bgA" cx="0.1" cy="0.05" r="0.7"><stop offset="0" stop-color="#0B2A7A"/><stop offset="1" stop-color="#05050C" stop-opacity="0"/></radialGradient><radialGradient id="bgB" cx="0.95" cy="0.98" r="0.6"><stop offset="0" stop-color="#5A1FB5"/><stop offset="1" stop-color="#05050C" stop-opacity="0"/></radialGradient></defs>
<rect width="512" height="512" rx="112" fill="#05050C"/><rect width="512" height="512" rx="112" fill="url(#bgA)"/><rect width="512" height="512" rx="112" fill="url(#bgB)"/>
<svg x="56" y="120" width="400" height="${((400 * VB.h) / VB.w).toFixed(1)}" viewBox="${vb}">${defs("ai")}${symbolBody("ai")}</svg>`,
  ),
);

// Shapes for the web app's Logo components (generated; do not edit by hand).
writeFileSync(
  join(here, "../../apps/web/src/brand/logo-shapes.ts"),
  `// Generated by assets/brand/build-logo.mjs. Do not edit.\n` +
    `export const VIEWBOX = ${JSON.stringify(vb)};\n` +
    `export const SYMBOL_ASPECT = ${VB.w / VB.h};\n` +
    `export const SHAPES = ${JSON.stringify(shapes, null, 2)} as const;\n` +
    `export const WORDMARK = ${JSON.stringify({ d: word.d, bounds: word.bounds })} as const;\n`,
);
console.log("brand SVGs written");
