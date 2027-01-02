/**
 * The Viewport document model.
 *
 * One flat map of nodes keyed by id. Each node stores its parent id and the
 * ordered ids of its children, so lookups, moves and reparenting are O(1) and
 * the structure serialises to plain JSON without cycles.
 *
 * Coordinates: x and y are relative to the parent's top-left corner, in CSS
 * pixels. Rotation (degrees, clockwise) turns the node around its own top-left.
 */

export const DOCUMENT_FORMAT = "viewport-document";
export const SCHEMA_VERSION = 1;

export type NodeId = string;

export type NodeType =
  | "page"
  | "frame"
  | "group"
  | "rectangle"
  | "ellipse"
  | "text"
  | "vector"
  | "image";

/** Types whose nodes may contain children. */
export const CONTAINER_TYPES: ReadonlySet<NodeType> = new Set(["page", "frame", "group"]);

/** Colour channels are 0..1. */
export interface Color {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface GradientStop {
  offset: number;
  color: Color;
}

export type Paint =
  | { type: "solid"; color: Color; visible?: boolean; token?: string }
  | { type: "linear-gradient"; angle: number; stops: GradientStop[]; visible?: boolean }
  | { type: "image"; assetId: string; fit: "fill" | "fit"; visible?: boolean };

export interface Stroke {
  paint: Paint;
  width: number;
  align: "inside" | "center" | "outside";
  dash?: number[];
  /** Drawn shapes: rounded ends and corners. */
  round?: boolean;
}

export type Effect =
  | {
      type: "drop-shadow" | "inner-shadow";
      color: Color;
      x: number;
      y: number;
      blur: number;
      spread: number;
      visible?: boolean;
    }
  | { type: "layer-blur"; radius: number; visible?: boolean };

export interface Padding {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface AutoLayout {
  direction: "horizontal" | "vertical";
  gap: number;
  padding: Padding;
  /** Distribution along the layout direction. */
  primaryAlign: "start" | "center" | "end" | "space-between";
  /** Alignment across the layout direction. */
  counterAlign: "start" | "center" | "end";
}

/** How a node sizes itself on one axis. "fill" only applies inside an auto layout parent. */
export type Sizing = "fixed" | "hug" | "fill";

export type Underline = "solid" | "dotted" | "dashed";

export interface TextStyle {
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  /** Line height in px, or "auto" (1.2 x font size). */
  lineHeight: number | "auto";
  letterSpacing: number;
  textAlign: "left" | "center" | "right";
  /** Underline, independent of the rest of the style. Absent means none. */
  underline?: Underline;
  /** Token path for the whole style, if the style comes from a typography token. */
  token?: string;
}

export type TextAutoResize = "none" | "height" | "width-and-height";

/** A 3D turn of a layer about its centre: degrees around each axis, and how far away the viewer is. */
export interface Tilt {
  x: number;
  y: number;
  perspective: number;
}

/** What tapping a layer does in the prototype. */
export interface Link {
  /** A top-level frame, or back to wherever you came from. */
  to: NodeId | "back";
  transition: "instant" | "fade" | "slide";
}

export type StateChange = Partial<Pick<ViewportNode, "fills" | "strokes" | "effects" | "cornerRadius" | "opacity" | "visible" | "characters" | "textStyle" | "x" | "y" | "width" | "height" | "rotation" | "assetId">>;
export interface ElementState {
  name: string;
  /** Only what differs from the default, per layer of the element. */
  changes: Record<NodeId, StateChange>;
}
export interface Interaction {
  /** "after" runs once the element has been in state `from` for `delay` milliseconds. */
  trigger: "click" | "after";
  from?: string;
  delay?: number;
  /** The element that changes. */
  target: NodeId;
  /** A state name, or "" for the default. */
  state: string;
  /** A second click goes back, and so does clicking elsewhere. */
  toggle?: boolean;
  /** With toggle: clicking elsewhere leaves it as it is, as a switch does. */
  keep?: boolean;
}

export type Entrance = "fade" | "rise" | "drop" | "pop" | "left" | "right" | "spin";
export type Loop = "float" | "pulse" | "wiggle" | "turn";
/** How a layer arrives and what it keeps doing. */
export interface Animation {
  enter?: Entrance;
  loop?: Loop;
  /** Milliseconds to wait after the screen appears. */
  delay: number;
  /** 1 is normal; 2 is twice as fast. */
  speed: number;
}

/** A layer drawn with WebGL: a 3D model, or a moving backdrop behind the layer's content. */
export interface Scene {
  kind: "model" | "backdrop";
  /** The .glb file of a model. */
  assetId?: string;
  /** How a model is turned at first, in degrees. */
  yaw?: number;
  pitch?: number;
  /** Whether a model keeps turning by itself. */
  spin?: boolean;
  preset?: "aurora" | "waves" | "grid" | "orbs";
  /** A backdrop's two colours, as #RRGGBB. */
  colors?: [string, string];
}

export interface ViewportNode {
  id: NodeId;
  type: NodeType;
  name: string;
  /** null only for pages. */
  parentId: NodeId | null;
  /** Ordered back to front. Always empty for leaf types. */
  children: NodeId[];

  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  link?: Link;
  animation?: Animation;
  /** Other looks this element can take. Its own look is the default. */
  states?: ElementState[];
  /** What clicking or waiting does. */
  interactions?: Interaction[];
  /** Milliseconds a change of state takes. */
  transition?: number;
  /** This screen is the phone or tablet version of another; publishing shows it on those devices. */
  breakpointOf?: NodeId;
  /** This layer is the original of a reusable component. */
  reusable?: boolean;
  /** On a copy: the layer of the original that this one mirrors. */
  source?: NodeId;
  /** On a copy: properties changed here, which no longer follow the original. */
  overrides?: string[];
  /** The screen a prototype opens on. */
  startScreen?: boolean;
  /** Frames: what WebGL draws behind the content. */
  scene?: Scene;
  /** 3D tilt. Children tilt with their parent, as one flat plane. */
  tilt?: Tilt;

  opacity: number;
  visible: boolean;
  locked: boolean;

  fills: Paint[];
  strokes: Stroke[];
  effects: Effect[];
  /** One radius for all corners or [topLeft, topRight, bottomRight, bottomLeft]. */
  cornerRadius: number | [number, number, number, number];

  /** Frames: clip children to the frame bounds. */
  clipContent?: boolean;
  /** Frames: auto layout settings. */
  layout?: AutoLayout;
  /** Sizing on each axis. Defaults to fixed. */
  horizontalSizing?: Sizing;
  verticalSizing?: Sizing;
  /** "absolute" opts a child out of its parent's auto layout. */
  positioning?: "auto" | "absolute";

  /** Text nodes. */
  characters?: string;
  textStyle?: TextStyle;
  textAutoResize?: TextAutoResize;

  /** Vector nodes: SVG path data in the node's local coordinates. */
  path?: string;
  /** Vector nodes: where the shape overlaps itself there is a hole. */
  evenOdd?: boolean;

  /** Image nodes. */
  assetId?: string;
  /** A different picture for dark mode, such as a light logo. */
  darkAssetId?: string;

  /** Set on the outer layer of a ready-made component, so its variant and style can be changed later. */
  component?: { key: string; variant: Record<string, string>; style: string };

  /** Free-form designer notes surfaced in developer inspect. */
  annotation?: string;
}

export interface Asset {
  id: string;
  name: string;
  mime: string;
  width: number;
  height: number;
  /** Base64 payload. */
  data: string;
  /** Set on art that came from someone else. */
  credit?: AssetCredit;
  /** Set on icons, so their colour can be changed. */
  icon?: { body: string; width: number; height: number; color: string };
  /** Set on a font file: the family it belongs to, and its weight or range of weights. */
  font?: { family: string; weight: string };
}

export interface AssetCredit {
  /** Collection or service it came from. */
  source: string;
  name: string;
  author: string;
  license: string;
  licenseUrl: string;
}

/**
 * Design tokens follow the W3C Design Tokens Community Group shape:
 * groups are plain objects, tokens carry $type and $value.
 */
export interface DesignToken {
  $type: string;
  $value: unknown;
  $description?: string;
}
export interface TokenGroup {
  [key: string]: TokenGroup | DesignToken | string | undefined;
}

/** What a document is for, which decides how it is published. Without one it is a website. */
export const PURPOSES = ["drawing", "post", "slides", "document", "story"] as const;
export type Purpose = (typeof PURPOSES)[number];

export interface ViewportDocument {
  format: typeof DOCUMENT_FORMAT;
  schemaVersion: number;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  pageIds: NodeId[];
  purpose?: Purpose;
  nodes: Record<NodeId, ViewportNode>;
  assets: Record<string, Asset>;
  tokens: TokenGroup;
  /** Dark partners chosen by hand, by role and light colour. The rest are worked out. */
  darkColours?: Record<string, string>;
}

export const DEFAULT_TEXT_STYLE: TextStyle = {
  fontFamily: "Inter",
  fontSize: 16,
  fontWeight: 400,
  lineHeight: "auto",
  letterSpacing: 0,
  textAlign: "left",
};

export function isContainer(node: ViewportNode): boolean {
  return CONTAINER_TYPES.has(node.type);
}

export function rgba(r: number, g: number, b: number, a = 1): Color {
  return { r: r / 255, g: g / 255, b: b / 255, a };
}

/** Parse #rgb, #rrggbb or #rrggbbaa. */
export function hexToColor(hex: string): Color {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(h)) throw new Error(`Invalid hex colour: ${hex}`);
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return { r: n(0) / 255, g: n(2) / 255, b: n(4) / 255, a: h.length === 8 ? n(6) / 255 : 1 };
}

export function colorToHex(c: Color, withAlpha = c.a < 1): string {
  const to = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v)) * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${to(c.r)}${to(c.g)}${to(c.b)}${withAlpha ? to(c.a) : ""}`.toUpperCase();
}

export function colorToCss(c: Color): string {
  if (c.a >= 1) return colorToHex(c, false);
  const ch = (v: number) => Math.round(v * 255);
  return `rgba(${ch(c.r)}, ${ch(c.g)}, ${ch(c.b)}, ${+c.a.toFixed(3)})`;
}

export function lineHeightPx(style: TextStyle): number {
  return style.lineHeight === "auto" ? Math.round(style.fontSize * 1.2 * 100) / 100 : style.lineHeight;
}
