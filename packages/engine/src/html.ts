import { isSafeIcon } from "./icons";
import { sceneRuntime } from "./webgl";
import { colorToCss, colorToHex, lineHeightPx, type Asset, type NodeId, type Paint, type ViewportDocument, type ViewportNode } from "./model";
import { animationCss, motionKeyframes } from "./motion";
import { subtreeIds } from "./ops";
import { esc, num, publishableFrames, shell, type PublishOptions } from "./publish";
import { adapted, BREAKPOINTS, type Breakpoint } from "./responsive";
import { pressable, resolveTarget, withState } from "./states";
import { darkened, darkHex, hasDarkMode, SWITCH, THEME_JS } from "./theme";
import { isTilted, tiltTransform } from "./tilt";

/**
 * The website as ordinary HTML and CSS: headings, paragraphs, buttons, links,
 * fields and pictures, laid out with flexbox.
 *
 * The content is written once. Phone and tablet layouts, dark mode and the
 * states of interactive elements are each worked out as a copy of the design,
 * and only the declarations that differ are written as further CSS rules.
 */

type Css = Record<string, string>;
type Doc = Readonly<ViewportDocument>;

const MEDIA = { desktop: "(min-width:1101px)", tablet: "(min-width:601px) and (max-width:1100px)", phone: "(max-width:600px)" } as const;
type ViewName = keyof typeof MEDIA;

/** One layout of the whole document. */
interface View {
  name: ViewName;
  doc: ViewportDocument;
}

/** One element of the page: a layer under a particular parent, shared by every layout that has it there. */
interface Item {
  id: NodeId;
  cls: string;
  parent?: Item;
  kids: Item[];
  /** A layout in which this element exists, and all the layouts it is in. */
  from: ViewportDocument;
  docs: ViewportDocument[];
  /** Other words or pictures it takes in some state, each shown by its own rule. */
  variants: string[];
}

const px = (v: number) => (Math.abs(v) < 0.001 ? "0" : `${num(v)}px`);
const pct = (v: number) => `${num(v * 100)}%`;
const SIDES = { start: "flex-start", center: "center", end: "flex-end", "space-between": "space-between" } as const;

/** Does `n` sit under `parent` in this layout? */
const under = (doc: Doc, id: NodeId, parent: NodeId | undefined) => !!doc.nodes[id] && (parent === undefined || doc.nodes[id]!.parentId === parent);

const isFree = (n: ViewportNode) => (n.type === "frame" || n.type === "group") && !n.layout && n.children.length > 0;

function safeData(a: Asset | undefined): string | null {
  return a && /^image\/[\w.+-]+$/.test(a.mime) && /^[A-Za-z0-9+/=\s]*$/.test(a.data) ? `data:${a.mime};base64,${a.data}` : null;
}

function gradient(p: Extract<Paint, { type: "linear-gradient" }>): string {
  return `linear-gradient(${num(p.angle)}deg,${p.stops.map((s) => `${colorToCss(s.color)} ${pct(s.offset)}`).join(",")})`;
}

function background(doc: Doc, n: ViewportNode): string {
  const layers = n.fills
    .filter((p) => p.visible !== false)
    .map((p) => {
      if (p.type === "solid") return `linear-gradient(${colorToCss(p.color)},${colorToCss(p.color)})`;
      if (p.type === "linear-gradient") return gradient(p);
      const data = safeData(doc.assets[p.assetId]);
      return data ? `url("${data}") center/${p.fit === "fit" ? "contain" : "cover"} no-repeat` : "";
    })
    .filter(Boolean);
  // CSS lists the top layer first.
  if (layers.length === 1 && n.fills.find((p) => p.visible !== false)?.type === "solid") {
    const p = n.fills.find((f) => f.visible !== false) as Extract<Paint, { type: "solid" }>;
    return colorToCss(p.color);
  }
  return layers.reverse().join(",") || "none";
}

function decoration(n: ViewportNode, css: Css) {
  const shadows: string[] = [];
  const filters: string[] = [];
  for (const s of n.strokes) {
    if (s.paint.visible === false || s.paint.type !== "solid") continue;
    // A shadow draws the border without taking room from the layout.
    shadows.push(`${s.align === "outside" ? "" : "inset "}0 0 0 ${px(s.width)} ${colorToCss(s.paint.color)}`);
  }
  for (const e of n.effects) {
    if (e.visible === false) continue;
    if (e.type === "layer-blur") filters.push(`blur(${px(e.radius / 2)})`);
    else shadows.push(`${e.type === "inner-shadow" ? "inset " : ""}${px(e.x)} ${px(e.y)} ${px(e.blur)} ${px(e.spread)} ${colorToCss(e.color)}`);
  }
  if (n.type === "text" || n.type === "vector") {
    const drop = n.effects.filter((e) => e.visible !== false && e.type === "drop-shadow") as Extract<ViewportNode["effects"][number], { x: number }>[];
    for (const e of drop) filters.push(`drop-shadow(${px(e.x)} ${px(e.y)} ${px(e.blur / 2)} ${colorToCss(e.color)})`);
  } else css["box-shadow"] = shadows.join(",") || "none";
  css.filter = filters.join(" ") || "none";
}

/** The declarations for one layer in one layout. */
function styleOf(doc: Doc, n: ViewportNode, screen: ViewportNode): Css {
  const parent = n.id === screen.id ? undefined : doc.nodes[n.parentId!]!;
  const layout = n.type === "frame" ? n.layout : undefined;
  const css: Css = {};
  css.display = !n.visible ? "none" : layout ? "flex" : "block";
  css.position = "relative";
  if (layout) {
    css["flex-direction"] = layout.direction === "horizontal" ? "row" : "column";
    css.gap = px(layout.gap);
    css["justify-content"] = SIDES[layout.primaryAlign];
    css["align-items"] = SIDES[layout.counterAlign];
    const { top, right, bottom, left } = layout.padding;
    // On a screen wider than the design, a full-width band keeps its words where they were drawn.
    const band = (n.id === screen.id || parent?.id === screen.id) && n.width >= screen.width * 0.98 && screen.width >= 600;
    const side = (v: number) => (band && left + right > 0 ? `max(${px(v)},calc((100% - ${px(n.width - left - right)})/2))` : px(v));
    css.padding = `${px(top)} ${side(right)} ${px(bottom)} ${side(left)}`;
  }

  if (!parent) {
    // The screen itself: as wide as the window, as tall as what is in it.
    css.width = "100%";
    css.margin = "0 auto";
    if (screen.width < 600 || isFree(n)) css["max-width"] = px(n.width);
    if (isFree(n)) css["aspect-ratio"] = `${num(n.width)}/${num(n.height)}`;
    else if (!layout) css["min-height"] = px(n.height);
  } else if (parent.layout && n.positioning !== "absolute") {
    const row = parent.layout.direction === "horizontal";
    const { left, right } = parent.layout.padding;
    const spans = !row && n.type !== "text" && parent.horizontalSizing !== "hug" && (n.horizontalSizing === "fill" || (n.width >= (parent.width - left - right) * 0.98 && n.width > 64));
    const mainFill = (row ? n.horizontalSizing : n.verticalSizing) === "fill";
    const crossFill = (row ? n.verticalSizing : n.horizontalSizing) === "fill";
    css.flex = mainFill ? "1 1 0" : (row ? n.width : n.height) <= 64 || pressable(n) || !row ? "0 0 auto" : "0 1 auto";
    css["align-self"] = crossFill || spans ? "stretch" : "auto";
    css["min-width"] = "0";
    css["max-width"] = "100%";
    const wraps = n.type === "text" && n.textAutoResize !== "width-and-height";
    css.width = spans || (crossFill && !row) ? "100%" : mainFill && row ? "auto" : n.type === "text" ? (wraps ? px(n.width) : "auto") : n.horizontalSizing === "hug" ? "auto" : px(n.width);
    if (n.type === "text" || n.verticalSizing === "hug" || n.verticalSizing === "fill") css.height = "auto";
    else if (layout || isFree(n)) css[isFree(n) ? "height" : "min-height"] = px(n.height);
    else css.height = px(n.height);
  } else {
    // Placed by hand. In proportion inside a hand-placed parent, so it shrinks with it.
    const free = !parent.layout;
    css.position = "absolute";
    css.left = free ? pct(n.x / parent.width) : px(n.x);
    css.top = free ? pct(n.y / parent.height) : px(n.y);
    if (!parent.layout) css.margin = "0";
    else css["z-index"] = "20";
    if (n.type === "text" && n.textAutoResize === "width-and-height") css.width = "max-content";
    else if (layout && n.horizontalSizing === "hug") css.width = "max-content";
    else css.width = free ? pct(n.width / parent.width) : px(n.width);
    if (n.type === "text" || (layout && n.verticalSizing === "hug")) css.height = "auto";
    else css.height = free ? pct(n.height / parent.height) : px(n.height);
    // Laid over its parent, such as the dimmed page behind a drawer: as large as the parent turns out to be.
    if (!free && n.horizontalSizing === "fill") css.width = n.x ? `calc(100% - ${px(n.x * 2)})` : "100%";
    if (!free && n.verticalSizing === "fill") css.height = n.y ? `calc(100% - ${px(n.y * 2)})` : "100%";
  }

  if (isFree(n)) {
    css["container-type"] = "inline-size";
    if (n.type === "frame" && n.clipContent !== false) css.overflow = "clip";
  }

  // A field takes its box's width, not the width of the grey words.
  if (parent && isHint(doc, n)) Object.assign(css, { width: "100%", height: parent.height > 80 ? "100%" : "auto", "align-self": "stretch" });
  if (n.type === "text") {
    const s = n.textStyle!;
    const family = s.fontFamily.replace(/[^\w -]/g, "");
    css["font-family"] = /^(georgia|times|playfair|garamond|baskerville)/i.test(family) ? `"${family}",Georgia,"Times New Roman",serif` : `"${family}",system-ui,"Segoe UI",sans-serif`;
    // Inside a hand-placed frame, words shrink with everything around them.
    css["font-size"] = parent && !parent.layout ? `min(${px(s.fontSize)},${num((s.fontSize / parent.width) * 100)}cqw)` : px(s.fontSize);
    css["font-weight"] = String(Number(s.fontWeight) || 400);
    css["line-height"] = num(lineHeightPx(s) / s.fontSize);
    css["letter-spacing"] = s.letterSpacing ? `${num(s.letterSpacing / s.fontSize)}em` : "normal";
    css["text-align"] = s.textAlign;
    const ink = n.fills.find((p) => p.visible !== false);
    css.color = ink?.type === "solid" ? colorToCss(ink.color) : ink?.type === "linear-gradient" ? "transparent" : "inherit";
    if (ink?.type === "linear-gradient") Object.assign(css, { background: gradient(ink), "background-clip": "text" });
    css["text-decoration"] = s.underline ? `underline ${s.underline}` : "none";
  } else if (n.type === "vector") {
    const ink = n.fills.find((p) => p.visible !== false);
    css.color = ink?.type === "solid" ? colorToCss(ink.color) : "currentColor";
    css.fill = ink ? "currentColor" : "none";
    const line = n.strokes.find((s) => s.paint.visible !== false && s.paint.type === "solid" && s.width > 0);
    if (line?.paint.type === "solid") Object.assign(css, { stroke: colorToCss(line.paint.color), "stroke-width": num(line.width), "stroke-linecap": line.round ? "round" : "butt", "stroke-linejoin": line.round ? "round" : "miter", "stroke-dasharray": line.dash?.length ? line.dash.map(num).join(" ") : "none" });
  } else if (n.type === "image") {
    const icon = n.assetId ? doc.assets[n.assetId]?.icon : undefined;
    if (icon) css.color = /^#[0-9a-fA-F]{3,8}$/.test(icon.color) ? icon.color : "currentColor";
  } else if (n.type !== "group") {
    css.background = background(doc, n);
  }
  if (n.type !== "text" && n.type !== "group") {
    const r = n.cornerRadius;
    css["border-radius"] = n.type === "ellipse" ? "50%" : Array.isArray(r) ? r.map(px).join(" ") : px(r);
    if (n.type === "image") css.overflow = "hidden";
  }
  decoration(n, css);
  css.opacity = num(n.opacity);
  const turn = [isTilted(n) ? tiltTransform(n.tilt!) : "", n.rotation ? `rotate(${num(n.rotation)}deg)` : ""].filter(Boolean).join(" ");
  css.transform = turn || "none";
  if (n.rotation) css["transform-origin"] = "0 0";
  return css;
}

/** Declarations that change nothing are left out of the first rule for an element. */
const IDLE: Css = { "box-shadow": "none", filter: "none", opacity: "1", transform: "none", "text-decoration": "none", "letter-spacing": "normal", background: "none", "border-radius": "0", "align-self": "auto", "text-align": "left" };

const block = (css: Css) =>
  Object.entries(css)
    .map(([k, v]) => `${k}:${v}`)
    .join(";");

const changed = (from: Css, to: Css): Css => {
  const out: Css = {};
  for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) if (from[k] !== to[k]) out[k] = to[k] ?? IDLE[k] ?? "revert";
  return out;
};

const cssString = (s: string) => `"${s.replace(/["\\<>\n\r]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)}"`;

const slugKind = (n: ViewportNode) => (n.type === "frame" && n.name === "Button" ? "button" : n.type === "frame" ? "box" : n.type === "vector" ? "shape" : n.type);

/** What the element shows inside: words, or which picture. */
const contentKey = (n: ViewportNode) => (n.type === "text" ? (n.characters ?? "") : (n.assetId ?? ""));

function buildTree(views: View[], screenId: NodeId): { root: Item; items: Item[] } {
  let count = 0;
  const items: Item[] = [];
  const make = (id: NodeId, parent: Item | undefined): Item => {
    const has = views.filter((v) => under(v.doc, id, parent?.id));
    const from = has[0]!.doc;
    const item: Item = { id, cls: `${slugKind(from.nodes[id]!)}-${++count}`, parent, kids: [], from, docs: has.map((v) => v.doc), variants: [contentKey(from.nodes[id]!)] };
    items.push(item);
    const kids: NodeId[] = [];
    for (const v of has) {
      v.doc.nodes[id]!.children.forEach((c, i) => {
        // Keep the order: a layer new in this layout goes where it sits there.
        if (!kids.includes(c)) kids.splice(Math.min(i, kids.length), 0, c);
      });
    }
    item.kids = kids.map((c) => make(c, item));
    return item;
  };
  return { root: make(screenId, undefined), items };
}

interface Rules {
  base: string[];
  media: Record<ViewName, string[]>;
}

/** Fill in the CSS for one screen, noting any words or pictures that only a state shows. */
function styleScreen(views: View[], tree: { root: Item; items: Item[] }, screenId: NodeId, dark: boolean, rules: Rules, scope: string) {
  const desktop = views[0]!;
  const baseStyles = new Map<Item, Css>();
  const prefix = (i: Item) => `.${scope}-${i.cls}`;
  for (const view of views) {
    const screen = view.doc.nodes[screenId]!;
    const night = dark ? darkened(view.doc) : null;
    const present = tree.items.filter((i) => under(view.doc, i.id, i.parent?.id));
    const light = new Map(present.map((i) => [i, styleOf(view.doc, view.doc.nodes[i.id]!, screen)]));
    const dim = new Map(night ? present.map((i) => [i, styleOf(night, night.nodes[i.id]!, night.nodes[screenId]!)]) : []);
    for (const item of tree.items) {
      const css = light.get(item);
      if (view === desktop) {
        // An element that only a narrower layout has is hidden here.
        const first = css ?? { display: "none" };
        baseStyles.set(item, first);
        rules.base.push(`${prefix(item)}{${block(Object.fromEntries(Object.entries(first).filter(([k, v]) => IDLE[k] !== v)))}}`);
      } else {
        const diff = changed(baseStyles.get(item)!, css ?? { ...baseStyles.get(item)!, display: "none" });
        if (Object.keys(diff).length) rules.media[view.name].push(`${prefix(item)}{${block(diff)}}`);
      }
      const after = dim.get(item);
      if (css && after) {
        const diff = changed(css, after);
        if (Object.keys(diff).length) rules.media[view.name].push(`html.dark ${prefix(item)}{${block(diff)}}`);
      }
    }
    for (const element of present) {
      for (const state of view.doc.nodes[element.id]!.states ?? []) {
        const then = withState(view.doc, element.id, state.name);
        const thenNight = night ? darkened(then) : null;
        const on = `${prefix(element)}[data-state=${cssString(state.name)}]`;
        const walk = (item: Item) => {
          if (under(view.doc, item.id, item.parent?.id)) {
            const node = then.nodes[item.id]!;
            const select = item === element ? on : `${on} ${prefix(item)}`;
            const diff = changed(light.get(item)!, styleOf(then, node, then.nodes[screenId]!));
            if (Object.keys(diff).length) rules.media[view.name].push(`${select}{${block(diff)}}`);
            if (thenNight) {
              const nowDark = styleOf(thenNight, thenNight.nodes[item.id]!, thenNight.nodes[screenId]!);
              const keys = new Set([...Object.keys(diff), ...Object.keys(changed(dim.get(item)!, nowDark))]);
              const set = Object.fromEntries([...keys].map((k) => [k, nowDark[k] ?? IDLE[k] ?? "revert"]));
              if (keys.size) rules.media[view.name].push(`html.dark ${select}{${block(set)}}`);
            }
            const key = contentKey(node);
            if ((node.type === "text" || node.type === "image") && key !== contentKey(view.doc.nodes[item.id]!)) {
              let at = item.variants.indexOf(key);
              if (at < 0) at = item.variants.push(key) - 1;
              rules.media[view.name].push(`${select}>[data-v="0"]{display:none}${select}>[data-v="${at}"]{display:contents}`);
            }
          }
          item.kids.forEach(walk);
        };
        walk(element);
      }
    }
  }
}

interface Page {
  /** Heading level for each text layer that is a heading. */
  headings: Map<NodeId, number>;
  /** The address of every screen that is a page of the site. */
  hrefs: Map<NodeId, string>;
  /** Addresses by page name, so that menu words lead to their pages without being linked by hand. */
  named: Map<string, string>;
}

/** The page a menu word or the brand leads to, when the designer has not linked it. */
function autoLink(page: Page, n: ViewportNode, parent: ViewportNode | undefined): string | null {
  if (page.hrefs.size < 2) return null;
  if (n.type === "frame" && n.name === "Brand") return page.named.get("home") ?? null;
  const menuWord = n.type === "text" && (n.component?.key === "link" || /^(links|menu|menu panel|nav)$/i.test(parent?.name ?? ""));
  return menuWord ? (page.named.get((n.characters ?? "").trim().toLowerCase()) ?? null) : null;
}

function headingLevels(doc: Doc, screens: ViewportNode[]): Map<NodeId, number> {
  const texts = screens
    .flatMap((s) => subtreeIds(doc as ViewportDocument, s.id).map((id) => doc.nodes[id]!))
    .filter((n) => n.type === "text" && n.visible && /\p{L}.*\p{L}/u.test(n.characters ?? "") && doc.nodes[n.parentId!]!.name !== "Button");
  const out = new Map<NodeId, number>();
  const largest = texts.reduce<ViewportNode | undefined>((a, b) => (!a || b.textStyle!.fontSize > a.textStyle!.fontSize ? b : a), undefined);
  if (largest) out.set(largest.id, 1);
  for (const n of texts) {
    if (out.has(n.id)) continue;
    const s = n.textStyle!;
    if (s.fontSize >= 28) out.set(n.id, 2);
    else if (s.fontSize >= 20 && s.fontWeight >= 600) out.set(n.id, 3);
  }
  return out;
}

const isField = (doc: Doc, n: ViewportNode) => n.type === "frame" && / field$/.test(n.name) && n.children.some((c) => doc.nodes[c]?.name === "Input");
/** The grey words in an empty box stand for something the visitor types. */
const isHint = (doc: Doc, n: ViewportNode) => n.type === "text" && n.name === "Hint" && /^(Input|Email)$/.test(doc.nodes[n.parentId!]!.name);

function picture(doc: Doc, n: ViewportNode, assetId: string, alt: string): string {
  const asset = doc.assets[assetId];
  if (asset?.icon && isSafeIcon(asset.icon.body) && !n.darkAssetId) {
    return `<svg viewBox="0 0 ${num(asset.icon.width)} ${num(asset.icon.height)}" aria-hidden="true">${asset.icon.body}</svg>`;
  }
  const data = safeData(asset);
  if (!data) return "";
  const other = n.darkAssetId ? safeData(doc.assets[n.darkAssetId]) : null;
  const img = (src: string, cls: string) => `<img${cls} src="${esc(src)}" alt="${esc(alt)}">`;
  return other ? img(data, ' class="vp-light"') + img(other, ' class="vp-dark"') : img(data, "");
}

/** A file name is not a description; anything else the designer called the picture is. */
const altFor = (n: ViewportNode) => n.name.replace(/\.(png|jpe?g|webp|gif|svg|avif)$/i, "").replace(/^(image|picture|photo)$/i, "").replace(/[-_]+/g, " ");

/** `landmarks`: this is the only screen, so what is not its header or footer is the main content. */
function element(page: Page, scope: string, item: Item, landmarks = false): string {
  const doc = item.from;
  const n = doc.nodes[item.id]!;
  const parent = item.parent ? doc.nodes[item.parent.id]! : undefined;
  const classes = [`${scope}-${item.cls}`];
  const attrs: string[] = [];
  let tag = "div";

  const link = n.link ? (n.link.to === "back" ? "#" : (page.hrefs.get(n.link.to) ?? null)) : autoLink(page, n, parent);
  const acting = item.docs.find((d) => d.nodes[item.id]!.interactions?.length) ?? doc;
  const clicks = (acting.nodes[item.id]!.interactions ?? []).flatMap((i) => {
    const target = resolveTarget(acting, n.id, i.target);
    return target ? [{ ...i, target }] : [];
  });
  const stated = item.docs.some((d) => d.nodes[item.id]!.states?.length);
  const click = clicks.some((i) => i.trigger === "click");

  if (n.type === "frame") {
    if (n.name === "Navbar") tag = "header";
    else if (n.name === "Links" || n.name === "Menu panel") tag = "nav";
    else if (/footer/i.test(n.name) && parent) tag = "footer";
    else if (/section/i.test(n.name)) tag = "section";
    else if (isField(doc, n)) tag = "label";
    else if (n.name === "Button" || n.name === "Menu icon" || n.component?.key === SWITCH) tag = "button";
  }
  if (n.type === "text") {
    const level = page.headings.get(n.id);
    const inline = parent && (parent.name === "Button" || isField(doc, parent));
    tag = inline ? "span" : level ? `h${level}` : "p";
    if (n.component?.key === "link" || parent?.name === "Links") tag = "a";
  }
  if (link !== null) {
    tag = "a";
    attrs.push(`href="${esc(link)}"`);
    if (n.link?.to === "back") attrs.push("data-back");
  }
  if (tag === "button") attrs.push('type="button"');
  if (n.name === "Menu icon") attrs.push('aria-label="Menu"');
  if (n.component?.key === SWITCH) {
    classes.push("vp-switch");
    attrs.push('aria-label="Dark mode"');
  }
  if (n.component && ["toggle", "checkbox"].includes(n.component.key)) attrs.push(`aria-label="${n.component.key === "toggle" ? "Switch" : "Tick box"}"`);
  if (stated || clicks.length) attrs.push(`data-el="${esc(n.id)}"`, 'data-state=""');
  if (clicks.length) attrs.push(`data-on="${esc(JSON.stringify(clicks))}"`);
  if (click) {
    attrs.push("data-click");
    if (tag === "div") attrs.push('tabindex="0"', 'role="button"');
    // A button that is only a shape is read out by the name of its layer.
    const worded = subtreeIds(doc, n.id).some((id) => doc.nodes[id]!.type === "text" || doc.nodes[id]!.type === "image");
    if (tag === "div" && !worded) attrs.push(`aria-label="${esc(n.name)}"`);
  }
  if (pressable(n) && !n.states?.some((s) => s.name === "Hover")) classes.push("press");
  if (n.animation?.enter || n.animation?.loop) classes.push("anim");

  if (isHint(doc, n)) {
    const hint = n.characters ?? "";
    const box = parent!;
    const email = /@|e-?mail/i.test(`${hint} ${box.name}`);
    const owner = doc.nodes[box.parentId!];
    const label = owner && isField(doc, owner) ? "" : ` aria-label="${esc(email ? "Email" : hint)}"`;
    return box.height > 80
      ? `<textarea class="${classes.join(" ")}" placeholder="${esc(hint)}"${label}></textarea>`
      : `<input class="${classes.join(" ")}" type="${email ? "email" : "text"}" placeholder="${esc(hint)}"${label}>`;
  }

  let inside = "";
  if (n.type === "text" || n.type === "image") {
    const show = (value: string) => (n.type === "text" ? esc(value) : picture(doc, n, value, altFor(n)));
    inside = item.variants.length === 1 ? show(item.variants[0]!) : item.variants.map((v, i) => `<span data-v="${i}">${show(v)}</span>`).join("");
  } else if (n.type === "vector") {
    inside = `<svg viewBox="0 0 ${num(n.width)} ${num(n.height)}" preserveAspectRatio="none" aria-hidden="true"><path${n.evenOdd ? ' fill-rule="evenodd"' : ""} d="${esc(n.path ?? "")}"/></svg>`;
  }
  // Behind everything in the layer, and wired up by the script at the end of the page.
  if (n.scene) inside += `<canvas class="vp-scene" data-scene="${esc(JSON.stringify(n.scene))}"></canvas>`;
  const kids = item.kids.map((k) => element(page, scope, k));
  if (landmarks) {
    const name = (i: number) => item.kids[i]!.from.nodes[item.kids[i]!.id]!.name;
    let from = 0;
    let to = kids.length;
    while (from < to && name(from) === "Navbar") from++;
    while (to > from && /footer/i.test(name(to - 1))) to--;
    // "contents" leaves the layout exactly as it was.
    inside += `${kids.slice(0, from).join("")}<main>${kids.slice(from, to).join("")}</main>${kids.slice(to).join("")}`;
  } else inside += kids.join("");
  return `<${tag} class="${classes.join(" ")}"${attrs.length ? ` ${attrs.join(" ")}` : ""}>${inside}</${tag}>`;
}

const HTML_CSS = `*,*::before,*::after{box-sizing:border-box}
body{margin:0;overflow-x:clip;-webkit-font-smoothing:antialiased;font-family:Inter,system-ui,"Segoe UI",sans-serif}
main{display:contents}.screens{display:flex;flex-direction:column}
h1,h2,h3,p{margin:0;font:inherit;white-space:pre-wrap;overflow-wrap:break-word}
span,a{white-space:pre-wrap}
a{color:inherit;text-decoration:none}
button{margin:0;border:0;padding:0;background:none;font:inherit;color:inherit;text-align:inherit;cursor:pointer}
input,textarea{margin:0;border:0;padding:0;background:none;width:100%;resize:vertical}
::placeholder{color:inherit;opacity:1}
img{display:block;width:100%;height:100%;object-fit:cover}
svg{display:block;width:100%;height:100%;overflow:visible}
[data-v]{display:contents}[data-v]:not([data-v="0"]){display:none}
.vp-dark{display:none}html.dark .vp-light{display:none}html.dark .vp-dark{display:block}
[data-click]{cursor:pointer}
.vp-scene{position:absolute;inset:0;width:100%;height:100%;display:block}
[data-state]:not([data-state=""]){z-index:60}
header:has([data-state]:not([data-state=""])),header[data-state]:not([data-state=""]){z-index:60}
:focus-visible{outline:2px solid #0099ff;outline-offset:2px}
.press{transition:filter .12s ease}.press:hover{filter:brightness(.93)}.press:active{filter:brightness(.85)}
html.js .anim:not(.seen){animation-play-state:paused!important}
@media (prefers-reduced-motion:reduce){.anim{animation:none!important}*{transition:none!important}}`;

/** In the one-file version, one page shows at a time, chosen by the address. */
const PAGES_JS = `(()=>{const pages=[...document.querySelectorAll(".screens>[id]")];
function go(){const on=pages.find(p=>"#"+p.id===location.hash)||pages[0];pages.forEach(p=>p.hidden=p!==on);scrollTo(0,0)}
addEventListener("hashchange",go);go()})();`;

const HTML_JS = `(()=>{document.documentElement.classList.add("js");
const seen=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting){e.target.classList.add("seen");seen.unobserve(e.target)}}),{threshold:.15});
document.querySelectorAll(".anim").forEach(a=>seen.observe(a));
const cur={},hover={},down={},timers={},toggled={};
const all=id=>document.querySelectorAll('[data-el="'+CSS.escape(id)+'"]');
const acts=(el,on)=>JSON.parse(el.dataset.on||"[]").filter(a=>a.trigger===on);
function show(id){const base=cur[id]||"";all(id).forEach(el=>{el.dataset.state=base||(down[id]?"Pressed":hover[id]?"Hover":"")})}
function set(id,s){cur[id]=s;clearTimeout(timers[id]);show(id);const el=all(id)[0];
if(el&&s)acts(el,"after").filter(a=>a.from===s).forEach(a=>{timers[id]=setTimeout(()=>set(a.target,a.state),a.delay)})}
document.querySelectorAll("[data-el]").forEach(el=>{const id=el.dataset.el;
el.addEventListener("pointerenter",()=>{hover[id]=1;show(id)});el.addEventListener("pointerleave",()=>{hover[id]=down[id]=0;show(id)});
el.addEventListener("pointerdown",()=>{down[id]=1;show(id)});el.addEventListener("pointerup",()=>{down[id]=0;show(id)})});
document.querySelectorAll('[role="button"][data-click]').forEach(el=>el.addEventListener("keydown",e=>{if(e.target===el&&(e.key==="Enter"||e.key===" ")){e.preventDefault();el.click()}}));
addEventListener("click",e=>{if(e.target.closest("[data-back]")){e.preventDefault();history.back()}
const el=e.target.closest("[data-click]"),done=new Set();
if(el)acts(el,"click").forEach(a=>{const shut=a.toggle&&cur[a.target]===a.state;toggled[a.target]=a.toggle&&!a.keep&&!shut;done.add(a.target);set(a.target,shut?"":a.state)});
for(const id in toggled)if(toggled[id]&&!done.has(id)&&!e.target.closest('[data-el="'+CSS.escape(id)+'"]')){toggled[id]=false;set(id,"")}});
})();`;

/** A short description for search results: the first real sentence on the page. */
function description(doc: Doc, screens: ViewportNode[]): string {
  for (const s of screens) {
    for (const id of subtreeIds(doc as ViewportDocument, s.id)) {
      const n = doc.nodes[id]!;
      const words = n.characters?.trim() ?? "";
      if (n.type === "text" && n.visible && words.length >= 40) return words.replace(/\s+/g, " ").slice(0, 160);
    }
  }
  return "";
}

/**
 * The document with only one screen in it. Each state of each element is worked out on
 * a copy of the document, so what is not on the screen would be copied for nothing.
 */
function only(doc: ViewportDocument, screenId: NodeId): ViewportDocument {
  const page = doc.nodes[doc.nodes[screenId]!.parentId!]!;
  const nodes: ViewportDocument["nodes"] = { [page.id]: { ...page, children: [screenId] } };
  for (const id of subtreeIds(doc, screenId)) nodes[id] = doc.nodes[id]!;
  return { ...doc, nodes };
}

/** One HTML document holding `screens`, where `hrefs` says what each link to a screen points at. */
function renderPage(doc: ViewportDocument, opts: PublishOptions, screens: ViewportNode[], hrefs: Map<NodeId, string>, named: Map<string, string>, title: string): string {
  const all = publishableFrames(doc, opts.pageId);
  const dark = hasDarkMode(doc);
  const rules: Rules = { base: [], media: { desktop: [], tablet: [], phone: [] } };
  const page: Page = { headings: new Map([...all.filter((n) => n.breakpointOf), ...screens].flatMap((s) => [...headingLevels(doc, [s])])), hrefs, named };
  const animations: string[] = [];

  const sections = screens.map((screen, f) => {
    const alone = only(doc, screen.id);
    const views: View[] = [{ name: "desktop", doc: alone }];
    const own: Partial<Record<Breakpoint, ViewportNode>> = {};
    for (const key of Object.keys(BREAKPOINTS) as Breakpoint[]) {
      const { width, upTo } = BREAKPOINTS[key];
      const below = key === "phone" ? 0 : BREAKPOINTS.phone.upTo;
      own[key] = all.find((n) => n.breakpointOf === screen.id && n.width > below && n.width <= upTo);
      views.push({ name: key, doc: own[key] || screen.width <= width ? alone : adapted(alone, screen.id, width, opts.measurer) });
    }
    /** One screen's elements and rules, for the layouts named. */
    const draw = (root: NodeId, list: View[], scope: string) => {
      const tree = buildTree(list, root);
      styleScreen(list, tree, root, dark, rules, scope);
      for (const item of tree.items) {
        const a = item.from.nodes[item.id]!.animation;
        if (a?.enter || a?.loop) animations.push(`.${scope}-${item.cls}{--u:1px;animation:${animationCss(a)}}`);
      }
      // Every screen is a page, with its own header, main content and footer.
      return { tree, html: element(page, scope, tree.root, true) };
    };

    const hidden = views.filter((v) => v.name !== "desktop" && own[v.name]);
    const main = draw(screen.id, views.filter((v) => !hidden.includes(v)), `s${f + 1}`);
    // A version made by hand takes the screen's place on the devices it was made for.
    const versions = hidden.map((v) => {
      const node = own[v.name as Breakpoint]!;
      const scope = `s${f + 1}${v.name[0]}`;
      // Named for the device, so its dark and state rules apply there.
      const part = draw(node.id, [{ name: v.name, doc: only(doc, node.id) }], scope);
      rules.media[v.name].push(`.s${f + 1}-${main.tree.root.cls}{display:none}`);
      rules.base.push(`.${scope}-wrap{display:none}`);
      rules.media[v.name].push(`.${scope}-wrap{display:contents}`);
      return `<div class="${scope}-wrap">${part.html}</div>`;
    });
    return `<div id="screen-${f + 1}">${main.html}${versions.join("")}</div>`;
  });

  const tint = (s: ViewportNode) => s.fills.find((p) => p.type === "solid" && p.visible !== false) as Extract<Paint, { type: "solid" }> | undefined;
  const ground = tint(screens.at(-1)!);
  const groundHex = ground ? colorToHex(ground.color, false) : "#FFFFFF";
  const media = (Object.keys(MEDIA) as ViewName[]).map((k) => (rules.media[k].length ? `@media ${MEDIA[k]}{\n${rules.media[k].join("\n")}\n}` : ""));
  const css = [
    HTML_CSS,
    `body{background:${groundHex}}${dark ? `html.dark body{background:${darkHex(doc, groundHex, "surface")}}` : ""}`,
    ...rules.base,
    ...media,
    animations.length ? `${motionKeyframes()}\n${animations.join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const csp = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; form-action 'none'";
  // Only a page that has a WebGL layer carries the code for one, with its models beside it.
  const scenes = Object.values(doc.nodes).flatMap((n) => (n.scene ? [n.scene] : []));
  const models = Object.fromEntries(scenes.flatMap((s) => (s.assetId && doc.assets[s.assetId] ? [[s.assetId, doc.assets[s.assetId]!.data.replace(/[^A-Za-z0-9+/=]/g, "")]] : [])));
  const webgl = scenes.length
    ? `(()=>{const S=(${sceneRuntime.toString()})(),M=${JSON.stringify(models)};document.querySelectorAll("canvas[data-scene]").forEach(c=>{const s=JSON.parse(c.dataset.scene);S.live(c,s,M[s.assetId]).catch(e=>{c.title=e.message})})})();`
    : "";
  const scripts = (screens.length > 1 ? PAGES_JS : "") + HTML_JS + THEME_JS + webgl;
  const html = shell(title, csp, css, screens.length === 1 ? sections[0]! : `<div class="screens">\n${sections.join("\n")}\n</div>`, scripts, doc);
  const about = description(doc, screens);
  const meta = `${about ? `<meta name="description" content="${esc(about)}">\n<meta property="og:description" content="${esc(about)}">\n` : ""}<meta property="og:title" content="${esc(title)}">\n<meta property="og:type" content="website">\n`;
  // A function, so that "$" in the words is not read as a replacement pattern.
  return html.replace("<title>", () => `${meta}<title>`);
}

/** The screens that are pages of the site, the one visitors arrive on first. */
export function sitePages(doc: ViewportDocument, pageId?: NodeId): ViewportNode[] {
  const screens = publishableFrames(doc, pageId).filter((n) => !n.breakpointOf);
  if (!screens.length) throw new Error("Add a frame to the page before publishing.");
  const home = screens.find((n) => n.startScreen) ?? screens[0]!;
  return [home, ...screens.filter((n) => n !== home)];
}

/** A file name for each page: the first is the front page, the others are named after their screens. */
export function pageFiles(doc: ViewportDocument, pageId?: NodeId, index = "index.html"): Map<NodeId, string> {
  const [home, ...rest] = sitePages(doc, pageId);
  const taken = new Set([index.toLowerCase(), "index.html"]);
  const out = new Map([[home!.id, index]]);
  for (const screen of rest) {
    let base = screen.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "page";
    // Windows keeps a few names for its devices.
    if (/^(con|prn|aux|nul|com\d|lpt\d)$/.test(base)) base = `page-${base}`;
    let name = `${base}.html`;
    for (let i = 2; taken.has(name); i++) name = `${base}-${i}.html`;
    taken.add(name);
    out.set(screen.id, name);
  }
  return out;
}

const byName = (screens: ViewportNode[], hrefs: Map<NodeId, string>) => new Map([["home", hrefs.get(screens[0]!.id)!], ...screens.map((s) => [s.name.trim().toLowerCase(), hrefs.get(s.id)!] as const)]);

export interface SiteFile {
  name: string;
  html: string;
}

/** The website as it is hosted: one HTML file for each page. */
export function buildSiteFiles(doc: ViewportDocument, opts: PublishOptions & { index?: string } = {}): SiteFile[] {
  const screens = sitePages(doc, opts.pageId);
  const files = pageFiles(doc, opts.pageId, opts.index);
  const hrefs = new Map([...files].map(([id, name]) => [id, encodeURI(name)]));
  const named = byName(screens, hrefs);
  return screens.map((screen, i) => ({ name: files.get(screen.id)!, html: renderPage(doc, opts, [screen], hrefs, named, i ? `${screen.name} | ${doc.name}` : doc.name) }));
}

/** The whole website in one file, showing one page at a time: for previewing. */
export function buildSite(doc: ViewportDocument, opts: PublishOptions = {}): string {
  const screens = sitePages(doc, opts.pageId);
  const hrefs = new Map(screens.map((s, i) => [s.id, `#screen-${i + 1}`]));
  return renderPage(doc, opts, screens, hrefs, byName(screens, hrefs), doc.name);
}
