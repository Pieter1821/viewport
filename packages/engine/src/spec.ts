import { hexToColor, type NodeType, type ViewportNode } from "./model";

/** A small description of layers, used to build ready-made elements and templates. */

export interface Spec {
  type: NodeType;
  props: Partial<ViewportNode>;
  kids: Spec[];
}

/** One quiet system for every ready-made part: a single accent, hairlines, small consistent corners. */
export const INK = "#111318";
export const MUTED = "#585E69";
export const PALE = "#AEB4C0";
export const BONE = "#F6F5F2";
export const LINE = "#E6E4DF";
export const ACCENT = "#0A5FEF";
export const TINT = "#E8F0FE";
export const WHITE = "#FFFFFF";
export const CONTROL = 8;
export const PANEL = 16;

const solid = (hex: string) => ({ type: "solid" as const, color: hexToColor(hex) });

export function text(name: string, characters: string, size: number, color: string, weight = 400, props: Partial<ViewportNode> = {}): Spec {
  return {
    type: "text",
    kids: [],
    props: {
      name,
      characters,
      fills: [solid(color)],
      textStyle: { fontFamily: "Inter", fontSize: size, fontWeight: weight, lineHeight: Math.round(size * (size > 32 ? 1.12 : 1.45)), letterSpacing: size > 32 ? -size * 0.03 : size > 20 ? -size * 0.015 : 0, textAlign: "left" },
      ...props,
    },
  };
}

interface Box {
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  fill?: string;
  radius?: number;
  /** A hairline border in this colour. */
  line?: string;
  /** Stack the children with this gap and padding. */
  stack?: "vertical" | "horizontal";
  gap?: number;
  pad?: number | [number, number];
  align?: "start" | "center";
  /** Distribution along the stack, and alignment across it, when they differ from `align`. */
  primary?: "start" | "center" | "space-between";
  counter?: "start" | "center";
}

export function box(name: string, o: Box, kids: Spec[] = []): Spec {
  const [py, px] = Array.isArray(o.pad) ? o.pad : [o.pad ?? 0, o.pad ?? 0];
  return {
    type: "frame",
    kids,
    props: {
      name,
      x: o.x ?? 0,
      y: o.y ?? 0,
      width: o.width ?? 100,
      height: o.height ?? 100,
      fills: o.fill ? [solid(o.fill)] : [],
      strokes: o.line ? [{ paint: solid(o.line), width: 1, align: "inside" as const }] : [],
      cornerRadius: o.radius ?? 0,
      ...(o.stack
        ? {
            layout: { direction: o.stack, gap: o.gap ?? 0, padding: { top: py, right: px, bottom: py, left: px }, primaryAlign: o.primary ?? o.align ?? "start", counterAlign: o.counter ?? o.align ?? "start" },
            horizontalSizing: o.width ? ("fixed" as const) : ("hug" as const),
            verticalSizing: o.height ? ("fixed" as const) : ("hug" as const),
          }
        : {}),
    },
  };
}

export const circle = (name: string, size: number, color: string, x = 0, y = 0): Spec => ({ type: "ellipse", kids: [], props: { name, width: size, height: size, x, y, fills: [solid(color)] } });

export const button = (label: string, fill = ACCENT, ink = WHITE, line?: string) => box("Button", { stack: "horizontal", pad: [13, 22], radius: CONTROL, fill, line, align: "center" }, [text("Button label", label, 15, ink, 500)]);

export const card = (title: string, body: string, width = 360) =>
  box("Card", { width, stack: "vertical", gap: 12, pad: 32, radius: PANEL, fill: WHITE, line: LINE }, [text("Card title", title, 22, INK, 600), text("Card text", body, 16, MUTED, 400, { textAutoResize: "height", horizontalSizing: "fill" })]);
