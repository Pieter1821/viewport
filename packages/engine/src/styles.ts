import type { Color, Paint, ViewportNode } from "./model";
import { colorToHex, hexToColor } from "./model";
import { HOVER, PRESSED } from "./parts";
import { ACCENT, BONE, CONTROL, INK, LINE, MUTED, PALE, PANEL, TINT, WHITE, type Spec } from "./spec";

/**
 * Other looks for the ready-made parts. Each recolours and reshapes the "clean"
 * original: colours by role, the two corner sizes and the headline weight.
 */
export interface ComponentStyle {
  key: string;
  label: string;
  page: string;
  /** A quieter band behind content. */
  soft: string;
  card: string;
  /** Border around cards and fields; null for none. */
  cardLine: string | null;
  line: string;
  ink: string;
  muted: string;
  /** Dark panels such as footers. */
  dark: string;
  pale: string;
  accent: string;
  /** Text on the accent colour. */
  onAccent: string;
  /** Accent used as text, on light ground. */
  accentText: string;
  tint: string;
  control: number;
  panel: number;
  /** Weight of large headlines. */
  weight: number;
}

const clean: ComponentStyle = { key: "clean", label: "Clean", page: WHITE, soft: BONE, card: WHITE, cardLine: LINE, line: LINE, ink: INK, muted: MUTED, dark: INK, pale: PALE, accent: ACCENT, onAccent: WHITE, accentText: ACCENT, tint: TINT, control: CONTROL, panel: PANEL, weight: 600 };

export const STYLES: readonly ComponentStyle[] = [
  clean,
  { ...clean, key: "crisp", label: "Crisp", soft: "#F3F3F7", card: "#F3F3F7", cardLine: null, line: "#B9BBC6", ink: "#000000", muted: "#60646C", dark: "#000710", pale: "#B9BBC6", accent: "#FF5900", accentText: "#C24400", tint: "#FFEDE3", control: 12, panel: 12 },
  { ...clean, key: "editorial", label: "Editorial", page: "#FAF9F6", soft: "#F1EEE9", line: "#DEDBD6", cardLine: "#DEDBD6", ink: "#111111", muted: "#585858", dark: "#111111", pale: "#B8B8B8", accent: "#111111", accentText: "#111111", tint: "#F1EEE9", control: 4, panel: 4, weight: 300 },
  { ...clean, key: "signal", label: "Signal", soft: "#F4F2F0", line: "#E5E7EB", cardLine: "#E5E7EB", ink: "#0C0A08", muted: "#6D6C6B", dark: "#1A1919", pale: "#D3D3D3", accent: "#E4F222", onAccent: "#0C0A08", accentText: "#0C0A08", tint: "#F8FBD0", control: 6, panel: 16, weight: 400 },
];

const shade = (hex: string, by: number) => {
  const c = hexToColor(hex);
  return colorToHex({ r: c.r * by, g: c.g * by, b: c.b * by, a: 1 }, false).toUpperCase();
};
const hexOf = (p: Paint) => (p.type === "solid" ? colorToHex(p.color as Color, false).toUpperCase() : "");
const paint = (hex: string): Paint => ({ type: "solid", color: hexToColor(hex) });

/** A restyled copy of a part. "clean" comes back as it was. */
export function restyle(spec: Spec, key = "clean"): Spec {
  const style = STYLES.find((s) => s.key === key) ?? clean;
  if (style === clean) return spec;

  const walk = (s: Spec, onAccent: boolean): Spec => {
    const props: Partial<ViewportNode> = structuredClone(s.props);
    const from = props.fills?.[0] ? hexOf(props.fills[0]) : "";
    // A white box with a hairline is a card or field; other white is page or knob.
    const isCard = from === WHITE && !!props.strokes?.length;
    const isText = s.type === "text";
    const to: Record<string, string> = {
      [INK]: isText ? style.ink : style.dark,
      [MUTED]: style.muted,
      [PALE]: style.pale,
      [LINE]: style.line,
      [BONE]: style.soft,
      [TINT]: style.tint,
      [ACCENT]: isText ? style.accentText : style.accent,
      [HOVER]: shade(style.accent, 0.86),
      [PRESSED]: shade(style.accent, 0.74),
      [WHITE]: isText ? (onAccent ? style.onAccent : WHITE) : isCard ? style.card : s.type === "frame" && (props.width ?? 0) >= 1200 ? style.page : WHITE,
    };
    if (from && to[from]) props.fills = [paint(to[from])];
    if (props.strokes?.length) props.strokes = isCard && !style.cardLine ? [] : props.strokes.map((k) => ({ ...k, paint: paint(isCard ? style.cardLine! : style.line) }));
    if (props.cornerRadius === CONTROL) props.cornerRadius = style.control;
    else if (props.cornerRadius === PANEL) props.cornerRadius = style.panel;
    if (props.textStyle && props.textStyle.fontSize > 32) props.textStyle.fontWeight = style.weight;
    const nowOnAccent = s.type === "frame" && from ? [ACCENT, HOVER, PRESSED].includes(from) : onAccent;
    return { type: s.type, props, kids: s.kids.map((k) => walk(k, nowOnAccent)) };
  };
  return walk(spec, false);
}
