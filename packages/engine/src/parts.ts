import { ACCENT as BLUE, BONE as SOFT, box, circle, CONTROL, INK, LINE, MUTED, PALE, PANEL, text, TINT, WHITE, type Spec } from "./spec";

/** Small pieces the ready-made components are assembled from. Words are placeholders: nothing here claims anything. */

export const GREY = "#C5CAD3";
export const FAINT = "#7A8291";
export const HOVER = "#0951D1";
export const PRESSED = "#0845B2";
export const DANGER = "#C4281C";
export const GOOD = "#167A4A";
export const WARN = "#8A5A00";

export const wrapped = (name: string, characters: string, size: number, color: string, weight = 400, visible = true) => text(name, characters, size, color, weight, { textAutoResize: "height", horizontalSizing: "fill", ...(visible ? {} : { visible }) });
export const link = (label: string, color = MUTED) => text(label, label, 16, color, 500);
export const row = (name: string, gap: number, kids: Spec[]) => box(name, { stack: "horizontal", gap, counter: "center" }, kids);
export const column = (name: string, gap: number, kids: Spec[]) => box(name, { stack: "vertical", gap }, kids);
export const brand = (color: string) => row("Brand", 10, [box("Logo", { width: 28, height: 28 }, [glyph("Image", 28, FAINT, 0, 0)]), text("Name", "Your brand", 20, color, 700)]);
/** An empty picture: a soft field with a small photo mark in the middle, ready for a file to be dropped on it. */
export const picture = (width: number, height: number, name = "Picture goes here", radius = PANEL) => {
  const mark = Math.max(20, Math.min(56, Math.round(Math.min(width, height) * 0.22)));
  return box(name, { width, height, radius, fill: SOFT, line: LINE }, [glyph("Image", mark, GREY, Math.round((width - mark) / 2), Math.round((height - mark) / 2))]);
};

const SIZES = { Small: { pad: [8, 14] as [number, number], font: 13 }, Medium: { pad: [13, 22] as [number, number], font: 15 }, Large: { pad: [17, 30] as [number, number], font: 17 } };

export function makeButton(label: string, type = "Primary", size = "Medium", state = "Default", icon = "No"): Spec {
  const s = SIZES[size as keyof typeof SIZES] ?? SIZES.Medium;
  const solid = type === "Primary";
  const fill = solid ? (state === "Hover" ? HOVER : state === "Pressed" ? PRESSED : BLUE) : type === "Secondary" ? TINT : state === "Default" || state === "Disabled" ? (type === "Outline" ? WHITE : undefined) : SOFT;
  const ink = solid ? WHITE : type === "Secondary" ? BLUE : INK;
  const spec = box("Button", { stack: "horizontal", gap: 8, pad: s.pad, radius: CONTROL, fill, line: type === "Outline" ? (state === "Pressed" ? INK : LINE) : undefined, align: "center" }, [
    text("Button label", label, s.font, ink, 500),
    ...(icon === "Yes" ? [glyph("Arrow", s.font, ink)] : []),
  ]);
  if (state === "Disabled") spec.props.opacity = 0.45;
  return spec;
}
export const outline = (label: string) => makeButton(label, "Outline");

const GLYPHS: Record<string, (s: number) => string> = {
  Star: (s) => poly(s, [[50, 4], [62, 36], [96, 38], [69, 60], [79, 94], [50, 74], [21, 94], [31, 60], [4, 38], [38, 36]]),
  Check: (s) => poly(s, [[8, 52], [22, 38], [40, 56], [78, 18], [92, 32], [40, 84]]),
  Arrow: (s) => poly(s, [[8, 42], [58, 42], [40, 24], [52, 12], [92, 50], [52, 88], [40, 76], [58, 58], [8, 58]]),
  Heart: (s) => poly(s, [[50, 90], [8, 46], [8, 24], [24, 10], [38, 12], [50, 26], [62, 12], [76, 10], [92, 24], [92, 46]]),
  Plus: (s) => poly(s, [[40, 8], [60, 8], [60, 40], [92, 40], [92, 60], [60, 60], [60, 92], [40, 92], [40, 60], [8, 60], [8, 40], [40, 40]]),
  Play: (s) => poly(s, [[22, 10], [90, 50], [22, 90]]),
  Moon: (s) => {
    const k = s / 100;
    return `M${62 * k} ${8 * k}A${43 * k} ${43 * k} 0 1 0 ${92 * k} ${68 * k}A${34 * k} ${34 * k} 0 0 1 ${62 * k} ${8 * k}Z`;
  },
  Sun: (s) => {
    const k = s / 100;
    const disc = `M${50 * k} ${30 * k}A${20 * k} ${20 * k} 0 1 1 ${49.9 * k} ${30 * k}Z`;
    const rays = [[45, 2], [45, 84], [2, 45], [84, 45], [15, 15], [71, 15], [15, 71], [71, 71]];
    return disc + rays.map(([x, y]) => poly(s, [[x!, y! + 2], [x! + 2, y!], [x! + 12, y!], [x! + 14, y! + 2], [x! + 14, y! + 12], [x! + 12, y! + 14], [x! + 2, y! + 14], [x!, y! + 12]])).join("");
  },
  Menu: (s) => [18, 46, 74].map((y) => poly(s, [[8, y], [92, y], [92, y + 9], [8, y + 9]])).join(""),
  Image: (s) => poly(s, [[0, 86], [32, 36], [52, 66], [66, 48], [100, 86]]) + poly(s, [[66, 14], [76, 10], [86, 14], [90, 24], [86, 34], [76, 38], [66, 34], [62, 24]]),
  Home: (s) => poly(s, [[50, 8], [96, 48], [82, 48], [82, 92], [60, 92], [60, 64], [40, 64], [40, 92], [18, 92], [18, 48], [4, 48]]),
  Folder: (s) => poly(s, [[6, 18], [40, 18], [50, 30], [94, 30], [94, 82], [6, 82]]),
  Chat: (s) => poly(s, [[8, 14], [92, 14], [92, 70], [46, 70], [22, 90], [24, 70], [8, 70]]),
  Gear: (s) => poly(s, [[42, 6], [58, 6], [61, 20], [73, 14], [86, 27], [80, 39], [94, 42], [94, 58], [80, 61], [86, 73], [73, 86], [61, 80], [58, 94], [42, 94], [39, 80], [27, 86], [14, 73], [20, 61], [6, 58], [6, 42], [20, 39], [14, 27], [27, 14], [39, 20]]),
  Search: (s) => poly(s, [[28, 6], [52, 6], [70, 20], [76, 40], [70, 58], [96, 84], [84, 96], [58, 70], [40, 76], [20, 70], [6, 52], [6, 30], [16, 14], [28, 6], [30, 20], [20, 30], [20, 50], [30, 60], [50, 62], [60, 50], [62, 32], [50, 20], [30, 20]]),
  Info: (s) => poly(s, [[40, 8], [60, 8], [60, 26], [40, 26]]) + poly(s, [[40, 36], [60, 36], [60, 92], [40, 92]]),
};
export const GLYPH_NAMES = Object.keys(GLYPHS);
function poly(size: number, points: number[][]) {
  return "M" + points.map(([x, y]) => `${(x! * size) / 100} ${(y! * size) / 100}`).join("L") + "Z";
}
export function glyph(kind: string, size: number, color: string, x = 0, y = 0): Spec {
  const path = (GLYPHS[kind] ?? GLYPHS.Star!)(size);
  const rgb = circle("", 0, color).props.fills;
  return { type: "vector", kids: [], props: { name: `${kind} icon`, width: size, height: size, x, y, path, fills: rgb } };
}

export function field(label: string, hint: string, width: number, state = "Empty", height = 48): Spec {
  const error = state === "Error";
  const value = state === "Empty" ? hint : state === "Error" ? "Not quite right" : hint;
  const ink = state === "Empty" || state === "Disabled" ? FAINT : INK;
  const spec = box(`${label} field`, { width, stack: "vertical", gap: 8 }, [
    text("Label", label, 14, INK, 600),
    box("Input", { width, height, stack: "vertical", pad: [13, 16], radius: CONTROL, fill: state === "Disabled" || state === "Read-only" ? SOFT : WHITE, line: error ? DANGER : state === "Focused" ? BLUE : LINE }, [text("Hint", value, 15, ink)]),
    ...(error ? [text("Message", "Check this and try again.", 13, DANGER, 500)] : []),
  ]);
  if (state === "Disabled") spec.props.opacity = 0.55;
  return spec;
}

/** A centred, full-width section. */
export const section = (name: string, fill: string, kids: Spec[], gap = 32) => box(name, { width: 1440, stack: "vertical", gap, pad: [104, 120], fill, primary: "center", counter: "center" }, kids);
export const title = (words: string, color = INK) => text("Title", words, 48, color, 600);
export const tiles = (name: string, kids: Spec[], gap = 30) => box(name, { stack: "horizontal", gap }, kids);
export const panel = (name: string, width: number, kids: Spec[], gap = 14, pad = 28) => box(name, { width, stack: "vertical", gap, pad, radius: PANEL, fill: WHITE, line: LINE }, kids);
export const person = () => row("Person", 14, [circle("Photo", 48, GREY), column("Who", 2, [text("Person name", "Customer name", 16, INK, 600), text("Role", "Their role", 14, MUTED)])]);
export const badgePill = (words: string, fill = TINT, ink = BLUE) => box("Badge", { stack: "horizontal", pad: [6, 12], radius: 6, fill }, [text("Label", words, 13, ink, 600)]);
export const spread = (name: string, width: number, kids: Spec[], pad: [number, number] = [0, 0]) => box(name, { width, stack: "horizontal", pad, primary: "space-between", counter: "center" }, kids);
export { PALE };
