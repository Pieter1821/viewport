import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { exportSvg, type NodeId, type TextMeasurer, type ViewportDocument } from "@viewport/engine";
import { initWasm, Resvg } from "@resvg/resvg-wasm";

/**
 * PNG rendering for screenshots and exports, via resvg compiled to
 * WebAssembly (no native binaries, so it runs anywhere Node runs).
 */

let ready: Promise<void> | null = null;
let fontBuffers: Uint8Array[] = [];

function wasmPath(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const bundled = join(here, "resvg.wasm");
  if (existsSync(bundled)) return bundled;
  return createRequire(import.meta.url).resolve("@resvg/resvg-wasm/index_bg.wasm");
}

const FONT_CANDIDATES = [
  // Windows
  "C:/Windows/Fonts/segoeui.ttf",
  "C:/Windows/Fonts/segoeuib.ttf",
  "C:/Windows/Fonts/segoeuisb.ttf",
  "C:/Windows/Fonts/seguibl.ttf",
  "C:/Windows/Fonts/segoeuil.ttf",
  "C:/Windows/Fonts/segoeuisl.ttf",
  "C:/Windows/Fonts/arial.ttf",
  "C:/Windows/Fonts/arialbd.ttf",
  // macOS
  "/System/Library/Fonts/Supplemental/Arial.ttf",
  "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
  // Linux
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
];

function loadFonts(extraDirs: string[]): Uint8Array[] {
  const files = FONT_CANDIDATES.filter((f) => existsSync(f));
  for (const d of extraDirs) {
    if (!existsSync(d)) continue;
    for (const f of readdirSync(d)) if (/\.(ttf|otf)$/i.test(f)) files.push(join(d, f));
  }
  return files.map((f) => new Uint8Array(readFileSync(f)));
}

export function initRenderer(opts: { fontDirs?: string[] } = {}): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await initWasm(readFileSync(wasmPath()));
      fontBuffers = loadFonts(opts.fontDirs ?? []);
    })();
  }
  return ready;
}

const fontOptions = () => ({ font: { fontBuffers, defaultFontFamily: "Segoe UI", sansSerifFamily: "Segoe UI" } });
const attr = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const widths = new Map<string, number>();

/** How wide a line really is in the fonts it will be drawn with, so lines break where a browser breaks them. */
const measurer: TextMeasurer = {
  measure(text, s) {
    const key = [s.fontFamily, s.fontSize, s.fontWeight, s.letterSpacing, text].join("\u0000");
    let width = widths.get(key);
    if (width === undefined) {
      // The bars at both ends keep the spaces between words inside the measured box.
      const box = (words: string) => {
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><text xml:space="preserve" font-family="${attr(s.fontFamily)}, system-ui, 'Segoe UI', sans-serif" font-size="${s.fontSize}" font-weight="${s.fontWeight}" letter-spacing="${s.letterSpacing}">${attr(words)}</text></svg>`;
        const resvg = new Resvg(svg, fontOptions());
        const found = resvg.getBBox();
        const w = found?.width ?? 0;
        found?.free();
        resvg.free();
        return w;
      };
      width = Math.max(0, box(`|${text}|`) - box("||"));
      widths.set(key, width);
    }
    return width;
  },
};

export interface PngResult {
  png: Uint8Array;
  width: number;
  height: number;
}

/** Render a node to PNG. `scale` multiplies the output size; `maxSize` caps the longest side. */
export async function renderNodePng(doc: ViewportDocument, id: NodeId, opts: { scale?: number; maxSize?: number; background?: string } = {}): Promise<PngResult> {
  await initRenderer();
  const svg = exportSvg(doc, id, { measurer });
  const m = /width="([\d.]+)" height="([\d.]+)"/.exec(svg);
  const w = m ? parseFloat(m[1]!) : 1;
  const h = m ? parseFloat(m[2]!) : 1;
  let scale = opts.scale ?? 1;
  if (opts.maxSize && Math.max(w, h) * scale > opts.maxSize) scale = opts.maxSize / Math.max(w, h);
  const resvg = new Resvg(svg, {
    fitTo: { mode: "zoom", value: scale },
    ...(opts.background ? { background: opts.background } : {}),
    ...fontOptions(),
  });
  try {
    const img = resvg.render();
    const out = { png: img.asPng(), width: img.width, height: img.height };
    img.free();
    return out;
  } finally {
    resvg.free();
  }
}
