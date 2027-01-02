import { worldBounds, worldMatrix, type Matrix } from "./geometry";
import { colorToHex, type Color, type NodeId, type Paint, type ViewportDocument, type ViewportNode } from "./model";
import { darkHex, darkImage, MOON, roleOf, SUN, SWITCH } from "./theme";
import { estimateMeasurer, layoutText, underlineMetrics, type TextMeasurer } from "./text";

/**
 * Export a node (and its subtree) as a standalone SVG. The output is the
 * node's page-space bounds, so rotated nodes are not clipped.
 */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (v: number) => String(+v.toFixed(3));

class SvgWriter {
  defs: string[] = [];
  private seq = 0;
  /** Keeps ids unique when several SVGs are inlined into one HTML page. */
  idPrefix = "";
  /** Carry each colour's dark partner along, so a page can switch without being drawn twice. */
  dark = false;
  private doc: ViewportDocument;
  private measurer: TextMeasurer;
  constructor(doc: ViewportDocument, measurer: TextMeasurer) {
    this.doc = doc;
    this.measurer = measurer;
  }

  id(prefix: string) {
    return `${this.idPrefix}${prefix}${++this.seq}`;
  }

  private partner(c: Color, n: ViewportNode, attr: "fill" | "stroke", variable: string): string {
    const role = this.dark ? roleOf(n, attr) : null;
    if (!role) return "";
    const hex = darkHex(this.doc, colorToHex(c, false), role);
    return hex.toLowerCase() === colorToHex(c, false).toLowerCase() ? "" : ` style="${variable}:${hex}"`;
  }

  colorAttr(c: Color, attr: "fill" | "stroke", n: ViewportNode): string {
    const a = c.a < 1 ? ` ${attr}-opacity="${num(c.a)}"` : "";
    return `${attr}="${colorToHex(c, false)}"${a}${this.partner(c, n, attr, attr === "fill" ? "--df" : "--ds")}`;
  }

  paintAttr(p: Paint | undefined, attr: "fill" | "stroke", n: ViewportNode): string {
    if (!p || p.visible === false) return `${attr}="none"`;
    if (p.type === "solid") return this.colorAttr(p.color, attr, n);
    if (p.type === "linear-gradient") {
      const gid = this.id("g");
      // CSS angle convention: 0deg points up, 90deg points right.
      const rad = ((p.angle - 90) * Math.PI) / 180;
      const cx = n.width / 2,
        cy = n.height / 2;
      const len = Math.abs(n.width * Math.cos(rad)) / 2 + Math.abs(n.height * Math.sin(rad)) / 2;
      const x1 = cx - Math.cos(rad) * len,
        y1 = cy - Math.sin(rad) * len,
        x2 = cx + Math.cos(rad) * len,
        y2 = cy + Math.sin(rad) * len;
      const stops = p.stops
        .map((s) => `<stop offset="${num(s.offset)}" stop-color="${colorToHex(s.color, false)}"${s.color.a < 1 ? ` stop-opacity="${num(s.color.a)}"` : ""}${this.partner(s.color, n, attr, "--dc")}/>`)
        .join("");
      this.defs.push(
        `<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}">${stops}</linearGradient>`,
      );
      return `${attr}="url(#${gid})"`;
    }
    if (p.type === "image") {
      const asset = this.doc.assets[p.assetId];
      if (!asset) return `${attr}="none"`;
      const pid = this.id("p");
      const ar = p.fit === "fit" ? "xMidYMid meet" : "xMidYMid slice";
      this.defs.push(
        `<pattern id="${pid}" patternUnits="userSpaceOnUse" width="${num(n.width)}" height="${num(n.height)}"><image href="data:${esc(asset.mime)};base64,${esc(asset.data)}" width="${num(n.width)}" height="${num(n.height)}" preserveAspectRatio="${ar}"/></pattern>`,
      );
      return `${attr}="url(#${pid})"`;
    }
    return `${attr}="none"`;
  }

  filterFor(n: ViewportNode): string {
    const fx = n.effects.filter((e) => e.visible !== false);
    if (!fx.length) return "";
    const fid = this.id("f");
    const parts: string[] = [];
    const merge: string[] = [];
    fx.forEach((e, i) => {
      if (e.type === "drop-shadow") {
        parts.push(
          `<feDropShadow in="SourceGraphic" dx="${num(e.x)}" dy="${num(e.y)}" stdDeviation="${num(e.blur / 2)}" flood-color="${colorToHex(e.color, false)}" flood-opacity="${num(e.color.a)}" result="s${i}"/>`,
        );
        merge.push(`s${i}`);
      } else if (e.type === "layer-blur") {
        parts.push(`<feGaussianBlur in="SourceGraphic" stdDeviation="${num(e.radius / 2)}" result="s${i}"/>`);
        merge.push(`s${i}`);
      }
      // Inner shadows are not exported to SVG yet (tracked in the debt register).
    });
    if (!parts.length) return "";
    this.defs.push(
      `<filter id="${fid}" x="-50%" y="-50%" width="200%" height="200%">${parts.join("")}<feMerge>${merge.map((m) => `<feMergeNode in="${m}"/>`).join("")}</feMerge></filter>`,
    );
    return ` filter="url(#${fid})"`;
  }

  shape(n: ViewportNode, paintAttrs: string): string {
    if (n.type === "ellipse")
      return `<ellipse cx="${num(n.width / 2)}" cy="${num(n.height / 2)}" rx="${num(n.width / 2)}" ry="${num(n.height / 2)}" ${paintAttrs}/>`;
    if (n.type === "vector") return `<path d="${esc(n.path ?? "")}"${n.evenOdd ? ' fill-rule="evenodd"' : ""} ${paintAttrs}/>`;
    const r = n.cornerRadius;
    if (Array.isArray(r) && r.some((v) => v !== r[0])) {
      const [tl, tr, br, bl] = r.map((v) => Math.min(v, n.width / 2, n.height / 2)) as [number, number, number, number];
      const w = n.width,
        h = n.height;
      const d = `M${num(tl)} 0H${num(w - tr)}A${num(tr)} ${num(tr)} 0 0 1 ${num(w)} ${num(tr)}V${num(h - br)}A${num(br)} ${num(br)} 0 0 1 ${num(w - br)} ${num(h)}H${num(bl)}A${num(bl)} ${num(bl)} 0 0 1 0 ${num(h - bl)}V${num(tl)}A${num(tl)} ${num(tl)} 0 0 1 ${num(tl)} 0Z`;
      return `<path d="${d}" ${paintAttrs}/>`;
    }
    const rr = Array.isArray(r) ? r[0] : r;
    const rad = rr ? ` rx="${num(Math.min(rr, n.width / 2, n.height / 2))}"` : "";
    return `<rect width="${num(n.width)}" height="${num(n.height)}"${rad} ${paintAttrs}/>`;
  }

  node(id: NodeId): string {
    const n = this.doc.nodes[id]!;
    // The sun is hidden in light mode, but a page that can switch needs it drawn.
    if (!n.visible && !(this.dark && n.name === SUN)) return "";
    const tf = n.rotation ? `translate(${num(n.x)} ${num(n.y)}) rotate(${num(n.rotation)})` : `translate(${num(n.x)} ${num(n.y)})`;
    const attrs = [`transform="${tf}"`, `data-name="${esc(n.name)}"`];
    if (n.opacity < 1) attrs.push(`opacity="${num(n.opacity)}"`);
    const filter = this.filterFor(n);
    const body: string[] = [];

    if (n.type === "text") {
      const s = n.textStyle!;
      const maxW = n.textAutoResize === "width-and-height" ? undefined : n.width;
      const t = layoutText(n.characters ?? "", s, this.measurer, maxW);
      const anchor = s.textAlign === "center" ? "middle" : s.textAlign === "right" ? "end" : "start";
      const ax = s.textAlign === "center" ? n.width / 2 : s.textAlign === "right" ? n.width : 0;
      const fill = this.paintAttr(n.fills[0], "fill", n);
      const tspans = t.lines
        .map((line, i) => `<tspan x="${num(ax)}" y="${num(i * t.lineHeight + t.lineHeight / 2)}">${esc(line) || " "}</tspan>`)
        .join("");
      body.push(
        `<text font-family="${esc(s.fontFamily)}, system-ui, 'Segoe UI', sans-serif" font-size="${num(s.fontSize)}" font-weight="${esc(String(s.fontWeight))}"${s.letterSpacing ? ` letter-spacing="${num(s.letterSpacing)}"` : ""} text-anchor="${anchor}" dominant-baseline="central" ${fill}${filter}>${tspans}</text>`,
      );
      if (s.underline) {
        // Drawn as lines: SVG viewers do not all support dotted or dashed text decoration.
        const u = underlineMetrics(s);
        const stroke = this.paintAttr(n.fills[0], "stroke", n);
        const dash = u.dash.length ? ` stroke-dasharray="${u.dash.map(num).join(" ")}"` : "";
        t.lines.forEach((line, i) => {
          const w = this.measurer.measure(line, s);
          if (!w) return;
          const x = s.textAlign === "center" ? (n.width - w) / 2 : s.textAlign === "right" ? n.width - w : 0;
          const y = num(i * t.lineHeight + t.lineHeight / 2 + u.offset);
          body.push(`<line x1="${num(x)}" y1="${y}" x2="${num(x + w)}" y2="${y}" stroke-width="${num(u.width)}"${dash} ${stroke}/>`);
        });
      }
    } else if (n.type === "image") {
      const asset = n.assetId ? this.doc.assets[n.assetId] : undefined;
      if (asset) {
        const picture = (href: string, mode: string) => `<image${mode} href="${href}" width="${num(n.width)}" height="${num(n.height)}" preserveAspectRatio="xMidYMid slice"${filter}/>`;
        const other = this.dark ? darkImage(this.doc, n) : null;
        body.push(picture(`data:${esc(asset.mime)};base64,${esc(asset.data)}`, other ? ' class="vp-light"' : ""));
        if (other) body.push(picture(esc(other), ' class="vp-dark"'));
      }
    } else if (n.type !== "group") {
      // Paint each fill as its own layer, bottom first.
      const fills = n.fills.filter((p) => p.visible !== false);
      const g: string[] = [];
      for (const p of fills) g.push(this.shape(n, `${this.paintAttr(p, "fill", n)}`));
      for (const st of n.strokes) {
        if (st.paint.visible === false) continue;
        const dash = st.dash?.length ? ` stroke-dasharray="${st.dash.map(num).join(" ")}"` : "";
        // SVG strokes are centred; inside/outside are approximated by insetting the shape (debt register).
        g.push(this.shape(n, `fill="none" ${this.paintAttr(st.paint, "stroke", n)} stroke-width="${num(st.width)}"${dash}${st.round ? ' stroke-linecap="round" stroke-linejoin="round"' : ""}`));
      }
      if (g.length) body.push(filter ? `<g${filter}>${g.join("")}</g>` : g.join(""));
    }

    if (n.children.length) {
      let kids = n.children.map((c) => this.node(c)).join("");
      if (n.type === "frame" && n.clipContent !== false) {
        const cid = this.id("c");
        this.defs.push(`<clipPath id="${cid}">${this.shape(n, "")}</clipPath>`);
        kids = `<g clip-path="url(#${cid})">${kids}</g>`;
      }
      body.push(kids);
    }
    if (this.dark) {
      if (n.name === SUN) attrs.push('class="vp-dark"');
      if (n.name === MOON) attrs.push('class="vp-light"');
      if (n.component?.key === SWITCH) attrs.push('class="vp-switch" role="button" tabindex="0" aria-label="Dark mode"');
    }
    return `<g ${attrs.join(" ")}>${body.join("")}</g>`;
  }
}

export interface SvgExportOptions {
  measurer?: TextMeasurer;
  /** Extra space around the node, in px. */
  padding?: number;
  /** Prefix for gradient, clip and filter ids. */
  idPrefix?: string;
  /** For web pages with a dark mode switch. */
  dark?: boolean;
}

export function exportSvg(doc: ViewportDocument, id: NodeId, opts: SvgExportOptions = {}): string {
  const n = doc.nodes[id];
  if (!n) throw new Error(`Node ${id} does not exist`);
  const w = new SvgWriter(doc, opts.measurer ?? estimateMeasurer);
  w.idPrefix = opts.idPrefix ?? "";
  w.dark = !!opts.dark;
  const pad = opts.padding ?? 0;
  if (n.type === "page") {
    const kids = n.children.map((c) => w.node(c)).join("");
    const b = n.children.length ? n.children.map((c) => worldBounds(doc, c)).reduce((a, r) => union(a, r)) : { x: 0, y: 0, width: 1, height: 1 };
    return wrap(w, kids, b, pad);
  }
  // Place the node's subtree in page space, then crop the viewBox to its bounds.
  const parentM: Matrix = n.parentId ? worldMatrix(doc, n.parentId) : [1, 0, 0, 1, 0, 0];
  const inner = w.node(id);
  const placed = `<g transform="matrix(${parentM.map(num).join(" ")})">${inner}</g>`;
  return wrap(w, placed, worldBounds(doc, id), pad);
}

function union(a: { x: number; y: number; width: number; height: number }, b: typeof a) {
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

function wrap(w: SvgWriter, content: string, b: { x: number; y: number; width: number; height: number }, pad: number): string {
  const vb = `${num(b.x - pad)} ${num(b.y - pad)} ${num(b.width + pad * 2)} ${num(b.height + pad * 2)}`;
  const defs = w.defs.length ? `<defs>${w.defs.join("")}</defs>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${num(b.width + pad * 2)}" height="${num(b.height + pad * 2)}" viewBox="${vb}">${defs}${content}</svg>\n`;
}
