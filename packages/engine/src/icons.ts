import { fontAssets } from "./fonts";
import type { AssetCredit, ViewportDocument } from "./model";

/**
 * Icons from open collections. Only licences that are free for commercial use,
 * allow changes and redistribution, and ask for no visible credit are offered.
 */
export const ICON_LICENCES: readonly string[] = ["MIT", "ISC", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "CC0-1.0"];

export interface IconArt {
  /** The inside of the SVG, drawn in "currentColor". */
  body: string;
  width: number;
  height: number;
}

/** A tag that only draws, with quoted attributes. Anything else leaves a "<" behind. */
const DRAWING_TAG = /<\/?(?:path|circle|ellipse|rect|line|polyline|polygon|g|defs|linearGradient|radialGradient|stop|mask|clipPath|pattern|symbol|use|title|desc|animate|animateTransform|set)(?:\s+[\w:-]+\s*=\s*(?:"[^"<>]*"|'[^'<>]*'))*\s*\/?>/g;

/** True if the drawing is only a drawing: no scripts, handlers or links out. */
export const isSafeIcon = (body: string) => !body.replace(DRAWING_TAG, "").includes("<") && !/\son[a-z]+\s*=|href\s*=\s*["'](?!#)|url\(\s*["']?(?!#)|javascript:|attributeName\s*=\s*["'](?:xlink:)?href/i.test(body);

export function iconSvg(art: IconArt, color: string): string {
  if (!isSafeIcon(art.body)) throw new Error("That icon contains more than a drawing, so it was not added.");
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error("Icon colours are written like #112233.");
  // Drawn large so that it stays crisp when scaled up.
  const k = 256 / Math.max(art.width, art.height);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(art.width * k)}" height="${Math.round(art.height * k)}" viewBox="0 0 ${art.width} ${art.height}" color="${color}">${art.body.replaceAll("currentColor", color)}</svg>`;
}

/** Where the third-party art in a document came from, one entry per collection. */
export function assetCredits(doc: Readonly<ViewportDocument>): AssetCredit[] {
  const used = new Set([...Object.values(doc.nodes).map((n) => n.assetId), ...fontAssets(doc).map((a) => a.id)]);
  const out = new Map<string, AssetCredit>();
  for (const a of Object.values(doc.assets)) if (a.credit && used.has(a.id)) out.set(a.credit.source, a.credit);
  return [...out.values()].sort((a, b) => a.source.localeCompare(b.source));
}

/** The same, as an HTML comment to ship inside exported pages. */
export function creditsComment(doc: Readonly<ViewportDocument>): string {
  const lines = assetCredits(doc).map((c) => `${c.source} by ${c.author}, ${c.license}: ${c.licenseUrl}`);
  return lines.length ? `<!-- Third-party art and fonts used on this page\n${lines.join("\n").replace(/--+/g, "-")}\n-->` : "";
}
