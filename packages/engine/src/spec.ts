import { hexToColor, type NodeType, type ViewportNode } from "./model";

/** A small description of layers, used to build ready-made elements and templates. */

export interface Spec {
  type: NodeType;
  props: Partial<ViewportNode>;
  kids: Spec[];
}

const solid = (hex: string) => ({ type: "solid" as const, color: hexToColor(hex) });

export function text(name: string, characters: string, size: number, color: string, weight = 400, props: Partial<ViewportNode> = {}): Spec {
  return {
    type: "text",
    kids: [],
    props: {
      name,
      characters,
      fills: [solid(color)],
      textStyle: { fontFamily: "Inter", fontSize: size, fontWeight: weight, lineHeight: Math.round(size * (size > 32 ? 1.12 : 1.45)), letterSpacing: size > 32 ? -size * 0.025 : 0, textAlign: "left" },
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

export const button = (label: string, fill = "#0A66FF", ink = "#FFFFFF") => box("Button", { stack: "horizontal", pad: [14, 26], radius: 999, fill, align: "center" }, [text("Button label", label, 16, ink, 600)]);

export const card = (title: string, body: string) =>
  box("Card", { width: 360, stack: "vertical", gap: 12, pad: 32, radius: 20, fill: "#F2F4F7" }, [text("Card title", title, 24, "#0B0D12", 600), text("Card text", body, 16, "#4B5262", 400, { textAutoResize: "height", horizontalSizing: "fill" })]);

