import { iconSvg } from "./icons";
import { colorToHex, hexToColor, type Color, type NodeId, type Paint, type ViewportDocument, type ViewportNode } from "./model";

/**
 * Dark mode, worked out from the design instead of drawn a second time.
 *
 * Each colour gets a dark partner according to what it paints: backgrounds go
 * dark, dark words go light, brand colours stay. Any partner can be changed by
 * hand, once, for the whole document.
 */

/** What a colour paints. The same white is a page behind and words on a button. */
export type ColourRole = "surface" | "ink" | "line";

export const SWITCH = "theme-switch";
export const MOON = "Moon icon";
export const SUN = "Sun icon";

export const hasDarkMode = (doc: Readonly<ViewportDocument>) => Object.values(doc.nodes).some((n) => n.component?.key === SWITCH);

export function roleOf(n: ViewportNode, attr: "fill" | "stroke"): ColourRole | null {
  if (n.type === "text" || n.type === "vector") return "ink";
  if (attr === "stroke") return "line";
  // Small round knobs and dots stay as they are, so a switch still reads.
  if (n.type === "ellipse" && n.width <= 40) return null;
  return "surface";
}

function toHsl(hex: string): [number, number, number] {
  const { r, g, b } = hexToColor(hex)!;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h: number, s: number, l: number): string {
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return colorToHex({ r: channel(0), g: channel(8), b: channel(4), a: 1 }, false);
}

/** The dark partner Viewport would choose. */
export function autoDark(hex: string, role: ColourRole): string {
  const [h, s, l] = toHsl(hex);
  const vivid = s > 0.5 && l > 0.25 && l < 0.85;
  if (role === "surface") {
    if (vivid) return hex;
    // Near white, "saturation" overstates how coloured something is: go by the colour actually there.
    const tint = Math.min(0.3, s * (1 - Math.abs(2 * l - 1)) * 3);
    if (l >= 0.85) return fromHsl(h, tint, 0.06 + (l - 0.8) * 0.3);
    return l > 0.55 ? fromHsl(h, tint, 0.28) : hex;
  }
  if (role === "ink") {
    if (l >= 0.55) return hex;
    return vivid ? fromHsl(h, s, 0.68) : fromHsl(h, Math.min(s, 0.2), 0.92 - l * 0.6);
  }
  if (l > 0.75) return fromHsl(h, s * 0.3, 0.22);
  return l < 0.3 ? fromHsl(h, s * 0.3, 0.7) : hex;
}

export const colourKey = (role: ColourRole, hex: string) => `${role}:${hex.toLowerCase()}`;

export function darkHex(doc: Readonly<ViewportDocument>, hex: string, role: ColourRole): string {
  return doc.darkColours?.[colourKey(role, hex)] ?? autoDark(hex, role);
}

export function darkColor(doc: Readonly<ViewportDocument>, c: Color, role: ColourRole | null): Color {
  if (!role) return c;
  return { ...hexToColor(darkHex(doc, colorToHex(c, false), role))!, a: c.a };
}

/** Every colour the design uses, with its dark partner, for the list where they are changed. */
export function darkPalette(doc: Readonly<ViewportDocument>) {
  const found = new Map<string, { key: string; role: ColourRole; light: string; dark: string; changed: boolean; uses: number }>();
  for (const n of Object.values(doc.nodes)) {
    const paints: [Paint, "fill" | "stroke"][] = [...n.fills.map((p): [Paint, "fill"] => [p, "fill"]), ...n.strokes.map((s): [Paint, "stroke"] => [s.paint, "stroke"])];
    for (const [p, attr] of paints) {
      const role = roleOf(n, attr);
      if (!role || p.type !== "solid" || n.type === "page") continue;
      const light = colorToHex(p.color, false).toLowerCase();
      const key = colourKey(role, light);
      const entry = found.get(key) ?? { key, role, light, dark: darkHex(doc, light, role).toLowerCase(), changed: !!doc.darkColours?.[key], uses: 0 };
      entry.uses++;
      found.set(key, entry);
    }
  }
  return [...found.values()].sort((a, b) => a.role.localeCompare(b.role) || b.uses - a.uses);
}

/** The picture to show in dark mode, when there is a different one: a dark logo, or a recoloured icon. */
export function darkImage(doc: Readonly<ViewportDocument>, n: ViewportNode): string | null {
  const other = n.darkAssetId ? doc.assets[n.darkAssetId] : undefined;
  if (other) return `data:${other.mime};base64,${other.data}`;
  const icon = n.assetId ? doc.assets[n.assetId]?.icon : undefined;
  if (!icon) return null;
  const colour = darkHex(doc, icon.color, "ink");
  return colour.toLowerCase() === icon.color.toLowerCase() ? null : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(iconSvg(icon, colour))}`;
}

/** The document as it looks in dark mode, for showing on the canvas. The original is left alone. */
export function darkened(doc: Readonly<ViewportDocument>): ViewportDocument {
  const nodes: Record<NodeId, ViewportNode> = {};
  for (const [id, n] of Object.entries(doc.nodes)) {
    const paint = (p: Paint, attr: "fill" | "stroke"): Paint =>
      p.type === "solid" ? { ...p, color: darkColor(doc, p.color, roleOf(n, attr)) } : p.type === "linear-gradient" ? { ...p, stops: p.stops.map((s) => ({ ...s, color: darkColor(doc, s.color, roleOf(n, attr)) })) } : p;
    nodes[id] = {
      ...n,
      fills: n.type === "page" ? n.fills : n.fills.map((p) => paint(p, "fill")),
      strokes: n.strokes.map((s) => ({ ...s, paint: paint(s.paint, "stroke") })),
      ...(n.name === SUN ? { visible: true } : n.name === MOON ? { visible: false } : {}),
      ...(n.darkAssetId && doc.assets[n.darkAssetId] ? { assetId: n.darkAssetId } : {}),
    };
  }
  return { ...(doc as ViewportDocument), nodes };
}

export const THEME_CSS = `html.dark [style*="--df:"]{fill:var(--df)}html.dark [style*="--ds:"]{stroke:var(--ds)}
html.dark stop[style*="--dc:"]{stop-color:var(--dc)}html.dark section[style*="--db:"]{background:var(--db)!important}
.vp-dark{display:none}html.dark .vp-light{display:none}html.dark .vp-dark{display:inline}
.vp-switch{cursor:pointer;pointer-events:auto;outline:none}.vp-switch:focus-visible{outline:2px solid #0099ff;outline-offset:2px}
svg,section{transition:background-color .2s}`;

export const THEME_JS = `(()=>{const root=document.documentElement,key="viewport-theme",device=matchMedia("(prefers-color-scheme: dark)");
if(!document.querySelector(".vp-switch"))return;let saved=null;try{saved=localStorage.getItem(key)}catch{}
const set=dark=>{root.classList.toggle("dark",dark);document.querySelectorAll(".vp-switch").forEach(s=>s.setAttribute("aria-pressed",dark))};
set(saved?saved==="dark":device.matches);device.addEventListener("change",e=>{if(!saved)set(e.matches)});
const flip=()=>{const dark=!root.classList.contains("dark");saved=dark?"dark":"light";try{localStorage.setItem(key,saved)}catch{}set(dark)};
addEventListener("click",e=>{if(e.target.closest(".vp-switch"))flip()});
addEventListener("keydown",e=>{if((e.key==="Enter"||e.key===" ")&&e.target.closest&&e.target.closest(".vp-switch")){e.preventDefault();flip()}});
})();`;
