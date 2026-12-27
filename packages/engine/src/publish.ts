import { worldBounds } from "./geometry";
import { creditsComment } from "./icons";
import { adapted, BREAKPOINTS, type Breakpoint } from "./responsive";
import { isInteractive, pressable, resolveTarget, withState } from "./states";
import { darkHex, hasDarkMode, THEME_CSS, THEME_JS } from "./theme";
import { STATE_CSS, STATE_JS } from "./states-web";
import { animated, isAnimated, motionCss } from "./motion";
import { isTilted, tiltTransform } from "./tilt";
import { colorToHex, type NodeId, type ViewportDocument, type ViewportNode } from "./model";
import { exportSvg } from "./svg";
import type { TextMeasurer } from "./text";

/**
 * Turn a document into standalone drawn pages:
 *
 *  - buildShowcase: every top-level frame becomes a full-screen section whose
 *    layers separate in 3D as the visitor scrolls and moves the pointer.
 *  - buildReviewPage: a client link. Frames, pinned comments, approve or
 *    request changes.
 *
 * The website itself, as semantic HTML, is in html.ts. All are one HTML file with no external requests. Only what is visible is
 * written out: hidden layers, designer notes, tokens and layer names are not.
 */

export interface PublishOptions {
  measurer?: TextMeasurer;
  /** Defaults to the first page. */
  pageId?: NodeId;
}

export interface ReviewOptions extends PublishOptions {
  /** URL that accepts and returns feedback. Without it, feedback stays in the client's browser. */
  feedbackUrl?: string;
  /** The page is shown inside another that saves the feedback, and talks to it by message. */
  bridge?: boolean;
}

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const num = (v: number) => String(+v.toFixed(3));
/** Padding around a layer's SVG so shadows and blurs are not cut off. */
const BLEED = 48;
/** How deep nested frames are split into separate 3D layers. */
const SPLIT_DEPTH = 2;

/** The visible frames of a page, in reading order (top to bottom, then left to right). */
export function publishableFrames(doc: ViewportDocument, pageId: NodeId = doc.pageIds[0]!): ViewportNode[] {
  const page = doc.nodes[pageId];
  if (!page) throw new Error(`Page ${pageId} does not exist`);
  return page.children
    .map((id) => doc.nodes[id]!)
    .filter((n) => n.visible && n.type === "frame" && n.width > 0 && n.height > 0)
    .sort((a, b) => a.y - b.y || a.x - b.x);
}

function render(doc: ViewportDocument, id: NodeId, prefix: string, measurer: TextMeasurer | undefined, padding = 0): string {
  return exportSvg(doc, id, { measurer, padding, idPrefix: prefix, dark: hasDarkMode(doc) })
    .replace(/ data-name="[^"]*"/g, "")
    .replace(/font-family="([^",]+)"/g, 'font-family="$1, system-ui, sans-serif"')
    .trim();
}

interface Layer {
  id: NodeId;
  depth: number;
  /** Draw the node without its children; they get their own layers. */
  shell: boolean;
}

const isLifted = (n: ViewportNode) => isTilted(n) || isAnimated(n) || isInteractive(n);
const hasLiftedInside = (doc: ViewportDocument, n: ViewportNode): boolean => n.children.some((id) => isLifted(doc.nodes[id]!) || hasLiftedInside(doc, doc.nodes[id]!));

/** A drawn layer, tilted in 3D when the design says so. The layer box must be a size container. */
function tilted(n: ViewportNode, outerWidth: number, svg: string): string {
  if (!isTilted(n)) return svg;
  // The viewer's distance shrinks and grows with the page.
  return `<div class="tilt" style="transform:${tiltTransform(n.tilt!, `${num((n.tilt!.perspective / outerWidth) * 100)}cqw`)}">${svg}</div>`;
}

/** Every tilted or animated layer under `id` that is not inside another one. */
function liftedIn(doc: ViewportDocument, id: NodeId): NodeId[] {
  return doc.nodes[id]!.children.flatMap((c) => {
    const n = doc.nodes[c]!;
    return !n.visible && !appears(n) ? [] : isLifted(n) ? [c] : liftedIn(doc, c);
  });
}

/** An element with states: one drawing for each, stacked, with the script choosing which shows. */
function statedArt(doc: ViewportDocument, n: ViewportNode, prefix: string, measurer?: TextMeasurer): string {
  const box = worldBounds(doc, n.id);
  const outer = { x: box.x - BLEED, y: box.y - BLEED, width: box.width + BLEED * 2, height: box.height + BLEED * 2 };
  const layers = ["", ...(n.states ?? []).map((s) => s.name)].map((name, k) => {
    const view = name ? withState(doc, n.id, name, measurer) : doc;
    const node = view.nodes[n.id]!;
    const b = worldBounds(view, n.id);
    const style = `left:${num(((b.x - BLEED - outer.x) / outer.width) * 100)}%;top:${num(((b.y - BLEED - outer.y) / outer.height) * 100)}%;width:${num(((b.width + BLEED * 2) / outer.width) * 100)}%;height:${num(((b.height + BLEED * 2) / outer.height) * 100)}%`;
    const art = node.visible ? tilted(node, b.width + BLEED * 2, frameArt(view, node, `${prefix}s${k}`, measurer, BLEED)) : "";
    return `<div class="state${name ? " off" : ""}" data-state="${esc(name)}" style="${style}">${art}</div>`;
  });
  const acts = (n.interactions ?? []).flatMap((i) => {
    const target = resolveTarget(doc, n.id, i.target);
    return target ? [{ ...i, target }] : [];
  });
  const click = acts.some((i) => i.trigger === "click") ? ' data-click tabindex="0" role="button"' : "";
  const press = pressable(n) && !n.states?.some((s) => s.name === "Hover") ? " press" : "";
  return `<div class="el${press}" data-el="${esc(n.id)}"${click}${acts.length ? ` data-on="${esc(JSON.stringify(acts))}"` : ""} style="--ms:${n.transition ?? 200}ms"><div class="hit" style="left:${num((BLEED / outer.width) * 100)}%;top:${num((BLEED / outer.height) * 100)}%;width:${num((box.width / outer.width) * 100)}%;height:${num((box.height / outer.height) * 100)}%"></div>${layers.join("")}</div>`;
}

/** A layer drawn above the rest of its screen: tilted, animated or interactive. */
function liftedArt(doc: ViewportDocument, n: ViewportNode, width: number, prefix: string, measurer?: TextMeasurer): string {
  return animated(n, width, isInteractive(n) ? statedArt(doc, n, prefix, measurer) : tilted(n, width, frameArt(doc, n, prefix, measurer, BLEED)));
}

/** Hidden to begin with, but shown by one of its states. */
const appears = (n: ViewportNode) => !!n.states?.some((s) => s.changes[n.id]?.visible);

/** A frame or layer as a flat drawing, with its tilted and animated layers laid back over it. */
export function frameArt(doc: ViewportDocument, frame: ViewportNode, prefix: string, measurer?: TextMeasurer, padding = 0): string {
  const ids = liftedIn(doc, frame.id);
  if (!ids.length) return render(doc, frame.id, prefix, measurer, padding);
  const nodes = { ...doc.nodes };
  for (const id of ids) nodes[id] = { ...nodes[id]!, visible: false };
  const box = worldBounds(doc, frame.id);
  const origin = { x: box.x - padding, y: box.y - padding, width: box.width + padding * 2, height: box.height + padding * 2 };
  const over = ids.map((id, i) => {
    const n = doc.nodes[id]!;
    const b = worldBounds(doc, id);
    const width = b.width + BLEED * 2;
    const style = `left:${num(((b.x - origin.x - BLEED) / origin.width) * 100)}%;top:${num(((b.y - origin.y - BLEED) / origin.height) * 100)}%;width:${num((width / origin.width) * 100)}%;height:${num(((b.height + BLEED * 2) / origin.height) * 100)}%`;
    return `<div class="over" style="${style}">${liftedArt(doc, n, width, `${prefix}t${i}`, measurer)}</div>`;
  });
  // Nested overlays are positioned against this box, so it needs to be one.
  const art = render({ ...doc, nodes }, frame.id, prefix, measurer, padding) + over.join("");
  return padding ? `<div class="group">${art}</div>` : art;
}

function splitLayers(doc: ViewportDocument, frame: ViewportNode): Layer[] {
  const out: Layer[] = [];
  const walk = (n: ViewportNode, depth: number) => {
    for (const id of n.children) {
      const child = doc.nodes[id]!;
      if (!child.visible && !appears(child)) continue;
      // A tilted layer stays whole; a parent of one is split however deep it is.
      const split = child.type === "frame" && child.children.length > 0 && (depth < SPLIT_DEPTH || hasLiftedInside(doc, child)) && !child.rotation && child.opacity === 1 && !isLifted(child);
      out.push({ id, depth, shell: split });
      if (split) walk(child, depth + 1);
    }
  };
  walk(frame, 1);
  return out;
}

function withoutChildren(doc: ViewportDocument, id: NodeId): ViewportDocument {
  return { ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id]!, children: [] } } };
}

/** The first solid fill of a frame, used to tint the section around it. */
function frameColor(n: ViewportNode): string | null {
  const p = n.fills.find((f) => f.type === "solid" && f.visible !== false);
  return p?.type === "solid" ? colorToHex(p.color, false) : null;
}

function tintStyle(doc: ViewportDocument, tint: string): string {
  return ` style="background:${tint}${hasDarkMode(doc) ? `;--db:${darkHex(doc, tint, "surface")}` : ""}"`;
}

export function shell(title: string, csp: string, css: string, body: string, script: string, doc?: ViewportDocument): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="generator" content="Viewport">
<title>${esc(title)}</title>
${doc ? creditsComment(doc) : ""}
<style>${css}</style>
</head>
<body>
${body}
<script>${script}</script>
</body>
</html>
`;
}

export const BASE_CSS = `*{box-sizing:border-box}html,body{margin:0;background:#050506;color:#fff;font:15px/1.55 Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}svg{display:block;overflow:visible}`;

export const GROUP_CSS = `.group{position:relative;width:100%;height:100%;container-type:inline-size}.group>svg{width:100%;height:100%}
${STATE_CSS}
${THEME_CSS}`;

// ---------- 3D website

const SITE_CSS = `${BASE_CSS}
.scene{min-height:100svh;display:grid;place-items:center;padding:6vh 4vw;perspective:1400px;overflow:clip}
.stage{position:relative;width:min(100%,calc(88svh * var(--ratio)),var(--w));aspect-ratio:var(--ratio);transform-style:preserve-3d;transform:rotateX(calc(var(--p,0) * 14deg + var(--my,0) * -4deg)) rotateY(calc(var(--mx,0) * 7deg))}
.base,.layer{position:absolute;pointer-events:none}
.layer{container-type:inline-size}.tilt{width:100%;height:100%}
.over{position:absolute;pointer-events:none;container-type:inline-size}
${GROUP_CSS}
.scene:not(.seen) :is(.enter,.loop){animation-play-state:paused}
.flow{display:none;overflow-x:clip}.flow .group{margin:0 auto;height:auto}.flow .group>svg{width:100%;height:auto}.flow section>.group>svg{overflow:hidden}
@media (max-width:1100px){.bp-desktop{display:none}.bp-tablet{display:flex;flex-direction:column;justify-content:center;min-height:100svh}}
@media (max-width:600px){.bp-tablet{display:none}.bp-phone{display:flex;flex-direction:column;justify-content:center;min-height:100svh}}
${motionCss()}
.base{inset:0}
.base svg,.layer svg,.tilt svg{width:100%;height:100%}
.layer{transform:translate3d(0,calc(var(--p,0) * var(--z) * 1.4px),calc((1 - var(--p,0) * var(--p,0)) * var(--z) * 1px + var(--p,0) * var(--p,0) * var(--z) * 3px))}
@media (prefers-reduced-motion:reduce){.stage,.layer{transform:none}}`;

const SITE_JS = `(()=>{const seen=new IntersectionObserver(es=>es.forEach(e=>e.isIntersecting&&e.target.classList.add("seen")),{threshold:.25});
document.querySelectorAll(".scene").forEach(s=>seen.observe(s));
if(matchMedia("(prefers-reduced-motion: reduce)").matches)return;
const scenes=[...document.querySelectorAll(".scene")];let mx=0,my=0,queued=false;
const clamp=v=>Math.max(-1,Math.min(1,v));
function draw(){queued=false;const h=innerHeight;for(const s of scenes){const r=s.getBoundingClientRect();if(r.bottom<0||r.top>h)continue;
const st=s.firstElementChild;st.style.setProperty("--p",clamp((r.top+r.height/2-h/2)/h).toFixed(4));st.style.setProperty("--mx",mx.toFixed(3));st.style.setProperty("--my",my.toFixed(3))}}
const queue=()=>{if(!queued){queued=true;requestAnimationFrame(draw)}};
addEventListener("scroll",queue,{passive:true});addEventListener("resize",queue);
addEventListener("pointermove",e=>{if(e.pointerType!=="mouse")return;mx=clamp(e.clientX/innerWidth*2-1);my=clamp(e.clientY/innerHeight*2-1);queue()},{passive:true});
draw()})();`;

/** A navbar or slim footer is too short for a screen of its own: it shares its neighbour's. */
const SHORT = 240;

function groupShort(parts: ViewportNode[]): ViewportNode[][] {
  const out: ViewportNode[][] = [];
  let waiting: ViewportNode[] = [];
  for (const part of parts) {
    if (part.height >= SHORT) {
      out.push([...waiting, part]);
      waiting = [];
    } else waiting.push(part);
  }
  if (!waiting.length) return out;
  if (!out.length) return [waiting];
  out[out.length - 1]!.push(...waiting);
  return out;
}

/** A copy of the document in which neighbouring sections sit together in one temporary frame. */
function joined(doc: ViewportDocument, parent: ViewportNode, group: ViewportNode[]) {
  const first = group[0]!;
  const last = group.at(-1)!;
  const tallest = group.reduce((a, b) => (b.height > a.height ? b : a));
  const frame: ViewportNode = { ...tallest, id: `${first.id}-joined`, parentId: parent.id, x: first.x, y: first.y, width: parent.width, height: last.y + last.height - first.y, layout: undefined, children: group.map((n) => n.id) };
  const nodes = { ...doc.nodes, [frame.id]: frame };
  for (const n of group) nodes[n.id] = { ...n, parentId: frame.id, x: n.x - first.x, y: n.y - first.y };
  return { doc: { ...doc, nodes }, frame };
}

/** Phone and tablet layouts: versions made by hand where there are some, worked out otherwise. */
function narrowLayouts(doc: ViewportDocument, frames: ViewportNode[], opts: PublishOptions): string {
  return (Object.keys(BREAKPOINTS) as Breakpoint[])
    .map((key) => {
      const { width, upTo } = BREAKPOINTS[key];
      const below = key === "phone" ? 0 : BREAKPOINTS.phone.upTo;
      const sections = frames.map((frame, i) => {
        const made = publishableFrames(doc, opts.pageId).find((n) => n.breakpointOf === frame.id && n.width > below && n.width <= upTo);
        const source = made || frame.width <= width ? doc : adapted(doc, frame.id, width, opts.measurer);
        const node = source.nodes[(made ?? frame).id]!;
        const tint = frameColor(node);
        return `<section${tint ? tintStyle(doc, tint) : ""}><div class="group" style="max-width:${num(node.width)}px">${frameArt(source, node, `${key[0]}${i}`, opts.measurer)}</div></section>`;
      });
      return `<div class="flow bp-${key}">${sections.join("\n")}</div>`;
    })
    .join("\n");
}

/** The same site as a 3D scroll piece, drawn as vector art: for showing off, not for search engines. */
export function buildShowcase(doc: ViewportDocument, opts: PublishOptions = {}): string {
  const frames = publishableFrames(doc, opts.pageId).filter((n) => !n.breakpointOf);
  if (!frames.length) throw new Error("Add a frame to the page before publishing.");
  // Full-width sections stacked in a frame make a website: each gets its own screen.
  const screens = frames.flatMap((frame) => {
    if (frame.layout?.direction !== "vertical") return [{ frame, group: [frame] }];
    const parts = frame.children.map((id) => doc.nodes[id]!).filter((n) => n.visible);
    const stacked = parts.length > 1 && parts.every((n) => n.type === "frame" && n.width >= frame.width * 0.98);
    return stacked ? groupShort(parts).map((group) => ({ frame, group })) : [{ frame, group: [frame] }];
  });
  const scenes = screens.map((screen, f) => {
    const { doc: source, frame } = screen.group.length > 1 ? joined(doc, screen.frame, screen.group) : { doc, frame: screen.group[0]! };
    const origin = worldBounds(source, frame.id);
    const base = render(withoutChildren(source, frame.id), frame.id, `s${f}b`, opts.measurer);
    const layers = splitLayers(source, frame).map((layer, i) => {
      const src = layer.shell ? withoutChildren(source, layer.id) : source;
      const b = worldBounds(src, layer.id);
      const left = ((b.x - origin.x - BLEED) / origin.width) * 100;
      const top = ((b.y - origin.y - BLEED) / origin.height) * 100;
      const width = ((b.width + BLEED * 2) / origin.width) * 100;
      const height = ((b.height + BLEED * 2) / origin.height) * 100;
      // Depth in px: deeper nesting and later siblings sit closer to the viewer.
      const z = layer.depth * 34 + i * 3;
      return `<div class="layer" style="left:${num(left)}%;top:${num(top)}%;width:${num(width)}%;height:${num(height)}%;--z:${z}">${liftedArt(src, src.nodes[layer.id]!, b.width + BLEED * 2, `s${f}l${i}`, opts.measurer)}</div>`;
    });
    const tint = frameColor(frame);
    return `<section class="scene"${tint ? ` style="background:color-mix(in srgb,${tint} 12%,#050506)"` : ""}><div class="stage" style="--w:${num(origin.width)}px;--ratio:${num(origin.width / origin.height)}"><div class="base">${base}</div>${layers.join("")}</div></section>`;
  });
  const csp = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:";
  return shell(doc.name, csp, SITE_CSS, `<main class="bp-desktop">${scenes.join("\n")}</main>
${narrowLayouts(doc, frames, opts)}`, SITE_JS + STATE_JS + THEME_JS, doc);
}

// ---------- client review

const REVIEW_CSS = `${BASE_CSS}
body{display:grid;grid-template-columns:minmax(0,1fr) 340px;min-height:100svh}
main{padding:32px;display:flex;flex-direction:column;gap:48px}
h1{font-size:22px;margin:0;letter-spacing:-.02em}h2{font-size:14px;margin:0 0 10px;font-weight:600;color:#b4b6bc}
.frame{width:100%;max-width:var(--w);margin:0 auto}
.art{position:relative;cursor:crosshair}
.art>svg{width:100%;height:auto;overflow:hidden}
.over{position:absolute;pointer-events:none;container-type:inline-size}.over svg,.tilt{width:100%;height:100%}
${GROUP_CSS}
.pin{position:absolute;width:26px;height:26px;margin:-26px 0 0 0;border:0;border-radius:13px 13px 13px 2px;background:#0066ff;color:#fff;padding:0;font-size:12px;font-weight:600;line-height:26px;cursor:pointer}
aside{position:sticky;top:0;height:100svh;background:#0f1011;padding:24px;display:flex;flex-direction:column;gap:16px;overflow:auto}
input,textarea,button{font:inherit;color:inherit}
input,textarea{width:100%;background:#161718;border:1px solid #2c2e34;border-radius:8px;padding:9px 11px}
textarea{min-height:76px;resize:vertical}
button{background:#1d1e22;border:0;border-radius:8px;padding:10px 14px;cursor:pointer}
button:hover{background:#27292e}button.primary{background:#0066ff}button.primary:hover{background:#1a75ff}
:focus-visible{outline:2px solid #0099ff;outline-offset:2px}
.decide{display:grid;grid-template-columns:1fr 1fr;gap:8px}
ol{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}
li{background:#161718;border-radius:8px;padding:10px 12px;white-space:pre-wrap;overflow-wrap:anywhere}
li b{display:block;font-size:12px;color:#8f939c;font-weight:500}
.status{margin:0;color:#b4b6bc}.status.approved{color:#3fc07a}.status.changes{color:#e8b04a}
form{display:flex;flex-direction:column;gap:8px}[hidden]{display:none!important}
@media (max-width:860px){body{display:block}main{padding:16px}aside{position:static;height:auto}}`;

const REVIEW_JS = `(()=>{const cfg=JSON.parse(document.getElementById("cfg").textContent);
const $=id=>document.getElementById(id);const key="viewport-review:"+cfg.id;
let state={comments:[],decision:null};let draft=null;
const name=()=>$("who").value.trim()||"Client";
function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
function render(){
 document.querySelectorAll(".pin").forEach(p=>p.remove());const list=$("list");list.replaceChildren();
 state.comments.forEach((c,i)=>{const art=document.querySelector('[data-frame="'+CSS.escape(c.frame)+'"]');
  const li=el("li");li.append(el("b",(i+1)+". "+c.author),document.createTextNode(c.text));list.append(li);
  if(!art)return;const pin=el("button",String(i+1),"pin");pin.style.left=c.x*100+"%";pin.style.top=c.y*100+"%";pin.title=c.text;
  pin.onclick=e=>{e.stopPropagation();li.scrollIntoView({block:"nearest",behavior:"smooth"})};art.append(pin)});
 const d=state.decision,s=$("status");s.className="status"+(d?(d.approved?" approved":" changes"):"");
 s.textContent=d?(d.approved?"Approved by ":"Changes requested by ")+d.author:"Waiting for your decision."}
function note(t){$("note").textContent=t}
async function push(entry){
 if(entry.type==="comment")state.comments.push(entry);else state.decision=entry;render();
 if(cfg.bridge){parent.postMessage({viewport:"entry",entry},"*");note("Sending.");return}
 if(!cfg.url){localStorage.setItem(key,JSON.stringify(state));note("Saved in this browser. Use Copy feedback to send it back.");return}
 try{const r=await fetch(cfg.url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(entry)});
  if(!r.ok)throw new Error();state=await r.json();render();note("Sent.")}
 catch{note("Could not send. Check your connection and try again.")}}
document.querySelectorAll(".art").forEach(art=>art.addEventListener("click",e=>{const r=art.getBoundingClientRect();
 draft={frame:art.dataset.frame,x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};$("compose").hidden=false;$("text").focus()}));
$("compose").addEventListener("submit",e=>{e.preventDefault();const text=$("text").value.trim();if(!text||!draft)return;
 push({type:"comment",...draft,author:name(),text,at:new Date().toISOString()});$("text").value="";$("compose").hidden=true;draft=null});
$("cancel").onclick=()=>{$("compose").hidden=true;draft=null};
$("approve").onclick=()=>push({type:"decision",approved:true,author:name(),at:new Date().toISOString()});
$("changes").onclick=()=>push({type:"decision",approved:false,author:name(),at:new Date().toISOString()});
if(cfg.url){$("copy").hidden=true;fetch(cfg.url).then(r=>r.ok?r.json():state).then(s=>{state=s;render()}).catch(()=>note("Could not load earlier feedback."))}
else if(cfg.bridge){$("copy").hidden=true;addEventListener("message",e=>{if(e.source!==parent||e.data?.viewport!=="feedback")return;if(e.data.state){state=e.data.state;render()}note(e.data.note||"")});parent.postMessage({viewport:"ready"},"*")}
else{try{state=JSON.parse(localStorage.getItem(key))||state}catch{}}
$("copy").onclick=()=>navigator.clipboard.writeText(JSON.stringify({document:cfg.id,...state},null,2)).then(()=>note("Copied. Paste it into an email to your designer."),()=>note("Could not copy."));
render()})();`;

export function buildReviewPage(doc: ViewportDocument, opts: ReviewOptions = {}): string {
  const frames = publishableFrames(doc, opts.pageId);
  if (!frames.length) throw new Error("Add a frame to the page before sharing.");
  const figures = frames
    .map(
      (frame, i) =>
        `<section class="frame" style="--w:${num(frame.width)}px"><h2>${esc(frame.name)}</h2><div class="art" data-frame="${esc(frame.id)}">${frameArt(doc, frame, `f${i}`, opts.measurer)}</div></section>`,
    )
    .join("\n");
  // "<" is escaped so the JSON cannot close its own script element.
  const cfg = JSON.stringify({ id: doc.id, url: opts.feedbackUrl ?? null, bridge: !!opts.bridge }).replace(/</g, "\\u003c");
  const body = `<main><h1>${esc(doc.name)}</h1>
${figures}
</main>
<aside>
<p class="status" id="status" aria-live="polite"></p>
<label>Your name<input id="who" autocomplete="name" maxlength="80"></label>
<div class="decide"><button class="primary" id="approve">Approve</button><button id="changes">Request changes</button></div>
<form id="compose" hidden><textarea id="text" maxlength="2000" aria-label="Comment" placeholder="What should change here?"></textarea><button class="primary">Add comment</button><button type="button" id="cancel">Cancel</button></form>
<h2>Comments</h2>
<p class="status">Click anywhere on a design to pin a comment.</p>
<ol id="list"></ol>
<button id="copy">Copy feedback</button>
<p class="status" id="note" aria-live="polite"></p>
</aside>
<script type="application/json" id="cfg">${cfg}</script>`;
  const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:${opts.feedbackUrl ? "; connect-src 'self'" : ""}`;
  return shell(`${doc.name}: review`, csp, REVIEW_CSS, body, REVIEW_JS, doc);
}
