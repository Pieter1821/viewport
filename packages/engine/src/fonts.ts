/**
 * Fonts that travel with a design. A font file is an asset like a picture is,
 * and a published page carries the ones its text uses.
 */
import type { Asset, NodeId, ViewportDocument } from "./model";

const FONT_MIME = /^font\/(woff2?|ttf|otf)$/;
/** What may stand in a style sheet as it is. */
export const FONT_FAMILY = /^[\w][\w -]{0,79}$/;
/** One weight, or the lowest and highest of a variable font. */
const FONT_WEIGHT = /^\d{1,4}( \d{1,4})?$/;

export const claimsToBeFont = (a: Asset) => !!a.font || a.mime.startsWith("font/");
/** A font goes into a style sheet, so nothing in it may end the rule it stands in. */
export const isFont = (a: Asset) => !!a.font && FONT_MIME.test(a.mime) && FONT_FAMILY.test(a.font.family) && FONT_WEIGHT.test(a.font.weight) && /^[A-Za-z0-9+/]+=*$/.test(a.data);

/** The families the text of a design is set in, other states included. */
export function usedFonts(doc: Readonly<ViewportDocument>, ids: NodeId[] = Object.keys(doc.nodes)): Set<string> {
  const out = new Set<string>();
  for (const id of ids) {
    const n = doc.nodes[id]!;
    if (n.textStyle) out.add(n.textStyle.fontFamily);
    for (const s of n.states ?? []) for (const change of Object.values(s.changes)) if (change.textStyle) out.add(change.textStyle.fontFamily);
  }
  return out;
}

/** The font files of those families that the design holds. */
export function fontAssets(doc: Readonly<ViewportDocument>, ids?: NodeId[]): Asset[] {
  const fonts = Object.values(doc.assets).filter(claimsToBeFont).filter(isFont);
  if (!fonts.length) return [];
  const used = usedFonts(doc, ids);
  return fonts.filter((a) => used.has(a.font!.family));
}

/** The rules that load them from inside the page, so it asks no other site for anything. */
export const fontCss = (doc: Readonly<ViewportDocument>): string =>
  fontAssets(doc)
    .map((a) => `@font-face{font-family:"${a.font!.family}";font-weight:${a.font!.weight};font-display:swap;src:url(data:${a.mime};base64,${a.data})}`)
    .join("\n");
