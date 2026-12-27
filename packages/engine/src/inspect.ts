import { worldBounds } from "./geometry";
import { isTilted, tiltTransform } from "./tilt";
import {
  colorToCss,
  colorToHex,
  lineHeightPx,
  type Effect,
  type NodeId,
  type Paint,
  type ViewportDocument,
  type ViewportNode,
} from "./model";
import { cssVarName } from "./tokens";

/**
 * Developer inspect: precise, structured facts about a node and CSS that
 * reproduces it. Everything here is derived from the document, never guessed.
 */

export interface InspectSpacing {
  /** Distance to each edge of the parent, in px. */
  toParent: { top: number; right: number; bottom: number; left: number } | null;
}

export interface NodeInspection {
  id: NodeId;
  name: string;
  type: ViewportNode["type"];
  path: string[];
  box: { x: number; y: number; width: number; height: number; rotation: number };
  /** Bounds on the page (useful for screenshots and measuring between nodes). */
  pageBounds: { x: number; y: number; width: number; height: number };
  spacing: InspectSpacing;
  layout?: {
    mode: "auto-layout";
    direction: "horizontal" | "vertical";
    gap: number;
    padding: { top: number; right: number; bottom: number; left: number };
    primaryAlign: string;
    counterAlign: string;
  };
  sizing: { horizontal: string; vertical: string };
  fills: string[];
  strokes: string[];
  effects: string[];
  cornerRadius: number | number[];
  opacity: number;
  typography?: {
    fontFamily: string;
    fontSize: number;
    fontWeight: number;
    lineHeight: number;
    letterSpacing: number;
    textAlign: string;
    characters: string;
  };
  tokens: string[];
  annotation?: string;
  css: string;
}

const px = (v: number) => `${+v.toFixed(2)}px`;

function paintCss(p: Paint): string | null {
  if (p.visible === false) return null;
  if (p.type === "solid") {
    const c = colorToCss(p.color);
    return p.token ? `var(${cssVarName(p.token)}, ${c})` : c;
  }
  if (p.type === "linear-gradient") {
    const stops = p.stops.map((s) => `${colorToCss(s.color)} ${+(s.offset * 100).toFixed(1)}%`).join(", ");
    return `linear-gradient(${+p.angle.toFixed(1)}deg, ${stops})`;
  }
  return null;
}

function paintLabel(p: Paint): string {
  if (p.type === "solid") return `${colorToHex(p.color)}${p.token ? ` (token ${p.token})` : ""}`;
  if (p.type === "linear-gradient") return `linear-gradient ${p.angle}deg, ${p.stops.map((s) => colorToHex(s.color)).join(" > ")}`;
  return `image ${p.assetId} (${p.fit})`;
}

function effectCss(e: Effect): { kind: "shadow" | "filter"; value: string } | null {
  if (e.visible === false) return null;
  if (e.type === "layer-blur") return { kind: "filter", value: `blur(${px(e.radius)})` };
  return {
    kind: "shadow",
    value: `${e.type === "inner-shadow" ? "inset " : ""}${px(e.x)} ${px(e.y)} ${px(e.blur)} ${px(e.spread)} ${colorToCss(e.color)}`,
  };
}

function radiusCss(r: ViewportNode["cornerRadius"]): string | null {
  if (Array.isArray(r)) return r.every((v) => v === 0) ? null : r.map(px).join(" ");
  return r ? px(r) : null;
}

/** CSS declarations for one node, given its parent's layout context. */
export function nodeCss(doc: ViewportDocument, id: NodeId): Record<string, string> {
  const n = doc.nodes[id];
  if (!n) throw new Error(`Node ${id} does not exist`);
  const parent = n.parentId ? doc.nodes[n.parentId] : undefined;
  const inFlow = !!parent?.layout && n.positioning !== "absolute";
  const css: Record<string, string> = {};

  if (n.type !== "page") {
    if (!inFlow && parent && parent.type !== "page") {
      css.position = "absolute";
      css.left = px(n.x);
      css.top = px(n.y);
    }
    const dirH = parent?.layout?.direction === "horizontal";
    const sizeProp = (axis: "horizontal" | "vertical") => {
      const sizing = (axis === "horizontal" ? n.horizontalSizing : n.verticalSizing) ?? "fixed";
      const prop = axis === "horizontal" ? "width" : "height";
      const value = axis === "horizontal" ? n.width : n.height;
      if (sizing === "fill" && inFlow) {
        const primary = (axis === "horizontal") === dirH;
        if (primary) css.flex = "1 0 0";
        else css["align-self"] = "stretch";
      } else if (sizing === "hug") {
        if (n.type !== "text") css[prop] = "fit-content";
      } else css[prop] = px(value);
    };
    if (n.type === "text" && n.textAutoResize === "width-and-height") {
      /* text sizes to its content */
    } else if (n.type === "text" && n.textAutoResize === "height") {
      sizeProp("horizontal");
    } else {
      sizeProp("horizontal");
      sizeProp("vertical");
    }
  }

  if (n.layout) {
    const l = n.layout;
    css.display = "flex";
    css["flex-direction"] = l.direction === "horizontal" ? "row" : "column";
    if (l.gap && l.primaryAlign !== "space-between") css.gap = px(l.gap);
    const { top, right, bottom, left } = l.padding;
    if (top || right || bottom || left) css.padding = top === bottom && left === right ? (top === left ? px(top) : `${px(top)} ${px(left)}`) : `${px(top)} ${px(right)} ${px(bottom)} ${px(left)}`;
    const jc = { start: "flex-start", center: "center", end: "flex-end", "space-between": "space-between" }[l.primaryAlign];
    const ai = { start: "flex-start", center: "center", end: "flex-end" }[l.counterAlign];
    if (jc !== "flex-start") css["justify-content"] = jc;
    if (ai !== "flex-start") css["align-items"] = ai;
  } else if (n.children.length && n.type !== "page") {
    css.position = css.position ?? "relative";
  }
  if (n.clipContent && n.children.length) css.overflow = "hidden";
  if (isTilted(n)) css.transform = [css.transform, tiltTransform(n.tilt!)].filter(Boolean).join(" ");

  const fills = n.fills.map(paintCss).filter((v): v is string => !!v);
  if (n.type === "text") {
    if (fills[0]) css.color = fills[0];
    const s = n.textStyle!;
    css["font-family"] = s.token ? `var(${cssVarName(s.token + ".fontFamily")}, ${quoteFont(s.fontFamily)})` : quoteFont(s.fontFamily);
    css["font-size"] = px(s.fontSize);
    if (s.fontWeight !== 400) css["font-weight"] = String(s.fontWeight);
    css["line-height"] = px(lineHeightPx(s));
    if (s.letterSpacing) css["letter-spacing"] = px(s.letterSpacing);
    if (s.textAlign !== "left") css["text-align"] = s.textAlign;
    if (s.underline) css["text-decoration"] = s.underline === "solid" ? "underline" : `underline ${s.underline}`;
    if (n.textAutoResize === "width-and-height") css["white-space"] = "pre";
  } else if (n.type === "ellipse") {
    if (fills.length) css.background = fills.reverse().join(", ");
    css["border-radius"] = "50%";
  } else if (fills.length === 1 && n.fills[0]?.type === "solid") {
    css["background-color"] = fills[0]!;
  } else if (fills.length) {
    // CSS lists backgrounds top-first; our fills are bottom-first.
    css.background = fills.reverse().join(", ");
  }

  const stroke = n.strokes.find((s) => s.paint.visible !== false);
  if (stroke && n.type !== "text") {
    const color = paintCss(stroke.paint) ?? "currentColor";
    const style = stroke.dash?.length ? "dashed" : "solid";
    if (stroke.align === "outside") css.outline = `${px(stroke.width)} ${style} ${color}`;
    else {
      css.border = `${px(stroke.width)} ${style} ${color}`;
      css["box-sizing"] = "border-box";
    }
  }

  const radius = n.type === "ellipse" ? null : radiusCss(n.cornerRadius);
  if (radius) css["border-radius"] = radius;

  const effects = n.effects.map(effectCss).filter((e): e is NonNullable<typeof e> => !!e);
  const shadows = effects.filter((e) => e.kind === "shadow").map((e) => e.value);
  const filters = effects.filter((e) => e.kind === "filter").map((e) => e.value);
  if (shadows.length) css[n.type === "text" ? "text-shadow" : "box-shadow"] = shadows.join(", ");
  if (filters.length) css.filter = filters.join(" ");
  if (n.opacity < 1) css.opacity = String(+n.opacity.toFixed(3));
  if (n.rotation) {
    css.transform = `rotate(${+n.rotation.toFixed(2)}deg)`;
    css["transform-origin"] = "top left";
  }
  return css;
}

function quoteFont(f: string): string {
  return /\s/.test(f) ? `"${f}"` : f;
}

export function cssToString(css: Record<string, string>, selector?: string): string {
  const body = Object.entries(css)
    .map(([k, v]) => `${selector ? "  " : ""}${k}: ${v};`)
    .join("\n");
  return selector ? `${selector} {\n${body}\n}` : body;
}

export function inspectNode(doc: ViewportDocument, id: NodeId): NodeInspection {
  const n = doc.nodes[id];
  if (!n) throw new Error(`Node ${id} does not exist`);
  const path: string[] = [];
  let cur: ViewportNode | undefined = n;
  while (cur) {
    path.unshift(cur.name);
    cur = cur.parentId ? doc.nodes[cur.parentId] : undefined;
  }
  const parent = n.parentId ? doc.nodes[n.parentId] : undefined;
  const toParent =
    parent && parent.type !== "page" && !n.rotation
      ? { top: n.y, left: n.x, right: parent.width - n.x - n.width, bottom: parent.height - n.y - n.height }
      : null;
  const tokens = new Set<string>();
  for (const p of [...n.fills, ...n.strokes.map((s) => s.paint)]) if (p.type === "solid" && p.token) tokens.add(p.token);
  if (n.textStyle?.token) tokens.add(n.textStyle.token);
  const pb = n.type === "page" ? { x: 0, y: 0, width: 0, height: 0 } : worldBounds(doc, id);
  const round = (v: number) => +v.toFixed(2);

  const result: NodeInspection = {
    id,
    name: n.name,
    type: n.type,
    path,
    box: { x: round(n.x), y: round(n.y), width: round(n.width), height: round(n.height), rotation: round(n.rotation) },
    pageBounds: { x: round(pb.x), y: round(pb.y), width: round(pb.width), height: round(pb.height) },
    spacing: { toParent: toParent && { top: round(toParent.top), right: round(toParent.right), bottom: round(toParent.bottom), left: round(toParent.left) } },
    sizing: { horizontal: n.horizontalSizing ?? "fixed", vertical: n.verticalSizing ?? "fixed" },
    fills: n.fills.filter((p) => p.visible !== false).map(paintLabel),
    strokes: n.strokes.filter((s) => s.paint.visible !== false).map((s) => `${s.width}px ${s.align} ${paintLabel(s.paint)}`),
    effects: n.effects
      .filter((e) => e.visible !== false)
      .map((e) => (e.type === "layer-blur" ? `layer blur ${e.radius}px` : `${e.type} ${e.x} ${e.y} blur ${e.blur} spread ${e.spread} ${colorToHex(e.color)}`)),
    cornerRadius: n.cornerRadius,
    opacity: n.opacity,
    tokens: [...tokens],
    css: cssToString(nodeCss(doc, id)),
  };
  if (n.layout) result.layout = { mode: "auto-layout", ...n.layout, padding: { ...n.layout.padding } };
  if (n.type === "text" && n.textStyle) {
    result.typography = {
      fontFamily: n.textStyle.fontFamily,
      fontSize: n.textStyle.fontSize,
      fontWeight: n.textStyle.fontWeight,
      lineHeight: lineHeightPx(n.textStyle),
      letterSpacing: n.textStyle.letterSpacing,
      textAlign: n.textStyle.textAlign,
      characters: n.characters ?? "",
    };
  }
  if (n.annotation) result.annotation = n.annotation;
  return result;
}

/** Distance between two nodes' page bounds (for redline measuring). Negative means overlap. */
export function measureBetween(doc: ViewportDocument, a: NodeId, b: NodeId) {
  const A = worldBounds(doc, a);
  const B = worldBounds(doc, b);
  return {
    horizontal: B.x >= A.x + A.width ? B.x - (A.x + A.width) : A.x >= B.x + B.width ? A.x - (B.x + B.width) : -1,
    vertical: B.y >= A.y + A.height ? B.y - (A.y + A.height) : A.y >= B.y + B.height ? A.y - (B.y + B.height) : -1,
  };
}
