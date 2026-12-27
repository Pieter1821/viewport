import { lineHeightPx, type TextStyle, type ViewportNode } from "./model";

/**
 * Text measurement is injected: the browser measures with the real font via
 * canvas, Node falls back to an average-advance estimate. Stored node sizes
 * are the source of truth, so readers (CLI, MCP) never need to re-measure.
 */
export interface TextMeasurer {
  /** Width in px of a single line of text. */
  measure(text: string, style: TextStyle): number;
}

/** Deterministic estimate: about 0.55 em per character, adjusted for weight. */
export const estimateMeasurer: TextMeasurer = {
  measure(text, style) {
    const weightFactor = 1 + Math.max(0, style.fontWeight - 400) / 2000;
    return text.length * (style.fontSize * 0.55 * weightFactor + style.letterSpacing);
  },
};

export interface TextLayout {
  lines: string[];
  width: number;
  height: number;
  lineHeight: number;
}

/** Break text into lines. maxWidth undefined means no wrapping (explicit newlines only). */
export function layoutText(text: string, style: TextStyle, measurer: TextMeasurer, maxWidth?: number): TextLayout {
  const lh = lineHeightPx(style);
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    if (maxWidth === undefined || measurer.measure(para, style) <= maxWidth) {
      lines.push(para);
      continue;
    }
    let line = "";
    for (const word of para.split(/(\s+)/)) {
      const candidate = line + word;
      if (line && measurer.measure(candidate.trimEnd(), style) > maxWidth) {
        lines.push(line.trimEnd());
        line = word.trimStart();
      } else line = candidate;
    }
    lines.push(line.trimEnd());
  }
  const width = Math.max(0, ...lines.map((l) => measurer.measure(l, style)));
  return { lines, width, height: lines.length * lh, lineHeight: lh };
}

/** The size a text node should have given its auto-resize mode. */
export function measureTextNode(n: ViewportNode, measurer: TextMeasurer): { width: number; height: number } {
  if (n.type !== "text" || !n.textStyle) return { width: n.width, height: n.height };
  const mode = n.textAutoResize ?? "none";
  if (mode === "width-and-height") {
    const t = layoutText(n.characters ?? "", n.textStyle, measurer);
    return { width: Math.ceil(t.width), height: Math.ceil(t.height) };
  }
  if (mode === "height") {
    const t = layoutText(n.characters ?? "", n.textStyle, measurer, n.width);
    return { width: n.width, height: Math.ceil(t.height) };
  }
  return { width: n.width, height: n.height };
}

/** Geometry of an underline, shared by the canvas and SVG export so they match. */
export function underlineMetrics(style: { fontSize: number; underline?: "solid" | "dotted" | "dashed" }) {
  const width = Math.max(1, style.fontSize / 16);
  return {
    /** Distance below the middle of the line box. */
    offset: style.fontSize * 0.42,
    width,
    dash: style.underline === "dotted" ? [width, width * 1.5] : style.underline === "dashed" ? [width * 4, width * 2.5] : [],
  };
}
