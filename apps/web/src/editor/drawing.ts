import { outlineOf, parsePath, transformPath, type Color, type Paint, type Stroke, type Subpath, type ViewportNode } from "@viewport/engine";

/**
 * Reads the shapes of an SVG file, so that they can be edited as layers.
 *
 * The browser works out sizes, transforms and styles. The file is first
 * rebuilt from a short list of elements and attributes, so nothing in it can
 * run or load anything.
 */

export interface DrawnShape {
  subs: Subpath[];
  fills: Paint[];
  strokes: Stroke[];
  opacity: number;
  evenOdd?: boolean;
}
export interface Drawing {
  width: number;
  height: number;
  shapes: DrawnShape[];
}

const SHAPES = new Set(["path", "rect", "circle", "ellipse", "line", "polyline", "polygon"]);
const KEPT = new Set(["svg", "g", "style", ...SHAPES]);
/** Says nothing about how the drawing looks. */
const IGNORED = new Set(["title", "desc", "metadata", "defs"]);
const ATTRIBUTES = new Set(["id", "class", "style", "viewBox", "width", "height", "x", "y", "rx", "ry", "cx", "cy", "r", "x1", "y1", "x2", "y2", "points", "d", "transform", "fill", "fill-rule", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-linecap", "stroke-linejoin", "stroke-dasharray", "opacity", "display", "visibility", "color"]);
/** More layers than this would be a burden, not a help. */
const MAX_SHAPES = 300;
const SVG = "http://www.w3.org/2000/svg";

/** Styles that could fetch something, or that hide what they are. */
const reaches = (css: string) => /url\s*\(|@import|image-set|\\/i.test(css);

/** A copy holding only what is known to be safe, or null when that would leave something out. */
function safeCopy(from: Element, viewBox: number[]): SVGElement | null {
  const copy = document.createElementNS(SVG, from.localName) as SVGElement;
  for (const { name, value } of from.attributes) {
    if (name === "clip-path") {
      // Design tools wrap a drawing in a clip of its own size, which cuts nothing off.
      const id = /^url\(["']?#(.+?)["']?\)$/.exec(value)?.[1];
      const clip = id && [...from.ownerDocument.querySelectorAll("clipPath")].find((c) => c.id === id);
      const only = clip && clip.children.length === 1 && clip.children[0]!.localName === "rect" ? clip.children[0]! : null;
      if (!only || only.hasAttribute("transform") || Number(only.getAttribute("width")) < viewBox[2]! || Number(only.getAttribute("height")) < viewBox[3]!) return null;
    } else if (["mask", "filter"].includes(name) || name.startsWith("marker")) return null;
    else if (ATTRIBUTES.has(name)) {
      if (reaches(value)) return null;
      copy.setAttribute(name, value);
    }
  }
  if (from.localName === "style") {
    if (reaches(from.textContent ?? "") || /mask|filter|clip-path|marker|animation/i.test(from.textContent ?? "")) return null;
    copy.textContent = from.textContent;
    return copy;
  }
  for (const child of from.children) {
    if (child.namespaceURI !== SVG || IGNORED.has(child.localName)) {
      for (const style of child.localName === "defs" ? child.querySelectorAll("style") : []) {
        const kept = safeCopy(style, viewBox);
        if (!kept) return null;
        copy.append(kept);
      }
      continue;
    }
    if (child.localName === "clipPath") continue;
    const kept = KEPT.has(child.localName) && child.localName !== "svg" ? safeCopy(child, viewBox) : null;
    if (!kept) return null;
    copy.append(kept);
  }
  return copy;
}

const RGB = /^rgba?\((\d+(?:\.\d+)?), (\d+(?:\.\d+)?), (\d+(?:\.\d+)?)(?:, (\d*\.?\d+))?\)$/;
function colour(css: string, opacity: string): Color | null {
  const m = RGB.exec(css);
  return m && { r: +m[1]! / 255, g: +m[2]! / 255, b: +m[3]! / 255, a: +(m[4] ?? 1) * Number(opacity) };
}

function outline(el: SVGElement): Subpath[] {
  const v = (name: string) => (el as unknown as Record<string, SVGAnimatedLength | undefined>)[name]?.baseVal.value ?? 0;
  const box = (type: "rectangle" | "ellipse", x: number, y: number, width: number, height: number, cornerRadius = 0) => transformPath(outlineOf({ type, width, height, cornerRadius } as ViewportNode), [1, 0, 0, 1, x, y]);
  switch (el.localName) {
    case "path":
      return parsePath(el.getAttribute("d") ?? "");
    case "rect":
      return box("rectangle", v("x"), v("y"), v("width"), v("height"), Math.max(v("rx"), v("ry")));
    case "circle":
      return box("ellipse", v("cx") - v("r"), v("cy") - v("r"), v("r") * 2, v("r") * 2);
    case "ellipse":
      return box("ellipse", v("cx") - v("rx"), v("cy") - v("ry"), v("rx") * 2, v("ry") * 2);
    case "line":
      return [{ closed: false, points: [{ x: v("x1"), y: v("y1") }, { x: v("x2"), y: v("y2") }] }];
    default: {
      const points = [...(el as unknown as SVGPolygonElement).points].map(({ x, y }) => ({ x, y }));
      return points.length > 1 ? [{ closed: el.localName === "polygon", points }] : [];
    }
  }
}

/** Null when the file holds anything but plain shapes: it is better shown as the picture it is. */
export function readDrawing(text: string): Drawing | null {
  // A document made this way runs no scripts and loads nothing.
  const source = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
  if (source.localName !== "svg" || source.namespaceURI !== SVG) return null;
  const size = (name: string) => (/^[\d.]+(px)?$/.test(source.getAttribute(name) ?? "") ? parseFloat(source.getAttribute(name)!) : 0);
  let viewBox = (source.getAttribute("viewBox") ?? "").trim().split(/[\s,]+/).map(Number);
  if (viewBox.length !== 4 || !viewBox.every(Number.isFinite)) viewBox = [0, 0, size("width"), size("height")];
  const [left, top, boxWidth, boxHeight] = viewBox as [number, number, number, number];
  if (!(boxWidth > 0 && boxHeight > 0)) return null;
  const copy = safeCopy(source, viewBox) as SVGSVGElement | null;
  if (!copy || copy.querySelectorAll([...SHAPES].join()).length > MAX_SHAPES) return null;
  const width = size("width") || boxWidth;
  const k = width / boxWidth;
  copy.setAttribute("viewBox", viewBox.join(" "));
  copy.setAttribute("width", String(boxWidth));
  copy.setAttribute("height", String(boxHeight));

  // Out of sight, and apart from the app's own styles.
  const host = document.createElement("div");
  host.style.cssText = "all:initial;position:fixed;left:-99999px;top:0;color:#000";
  host.attachShadow({ mode: "closed" }).append(copy);
  document.body.append(host);
  try {
    const base = copy.getScreenCTM()!.inverse();
    const shapes: DrawnShape[] = [];
    for (const el of copy.querySelectorAll<SVGGraphicsElement>([...SHAPES].join())) {
      const style = getComputedStyle(el);
      if (style.visibility !== "visible" || !el.getClientRects().length) continue;
      const fill = style.fill === "none" ? null : colour(style.fill, style.fillOpacity);
      const ink = style.stroke === "none" ? null : colour(style.stroke, style.strokeOpacity);
      if ((style.fill !== "none" && !fill) || (style.stroke !== "none" && !ink)) return null;
      const m = base.multiply(el.getScreenCTM()!);
      const subs = transformPath(outline(el), [m.a * k, m.b * k, m.c * k, m.d * k, (m.e - left) * k, (m.f - top) * k]);
      if (!subs.length) continue;
      let opacity = 1;
      for (let e: Element | null = el; e && e !== copy.parentNode; e = e.parentElement) opacity *= Number(getComputedStyle(e).opacity);
      const thick = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) * k;
      const strokeWidth = parseFloat(style.strokeWidth) * thick;
      const dash = style.strokeDasharray === "none" ? undefined : style.strokeDasharray.split(/[\s,]+/).map((d) => parseFloat(d) * thick);
      const visible = (fill && fill.a > 0) || (ink && ink.a > 0 && strokeWidth > 0);
      if (!visible) continue;
      shapes.push({
        subs,
        opacity,
        fills: fill ? [{ type: "solid", color: fill }] : [],
        strokes: ink && strokeWidth > 0 ? [{ paint: { type: "solid", color: ink }, width: strokeWidth, align: "center", ...(dash?.every((d) => d >= 0) && { dash }), ...((style.strokeLinecap === "round" || style.strokeLinejoin === "round") && { round: true }) }] : [],
        ...(style.fillRule === "evenodd" && { evenOdd: true }),
      });
    }
    return shapes.length ? { width, height: boxHeight * k, shapes } : null;
  } finally {
    host.remove();
  }
}
