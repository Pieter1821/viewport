import { worldBounds, type Rect } from "./geometry";
import type { NodeId, ViewportDocument, ViewportNode } from "./model";
import { motionCss } from "./motion";
import { THEME_JS } from "./theme";
import { STATE_JS } from "./states-web";
import { BASE_CSS, GROUP_CSS, esc, frameArt, num, publishableFrames, shell, type PublishOptions } from "./publish";
import { isTilted, project } from "./tilt";

/**
 * Click-through prototypes: every top-level frame is a screen, and a layer with
 * a link takes you to another one. The result is one HTML file that works on a
 * phone, with no external requests.
 */

export interface Hotspot {
  from: NodeId;
  /** The screen it sits on. */
  screen: NodeId;
  to: NodeId | "back";
  transition: "instant" | "fade" | "slide";
  /** Where it is, relative to its screen. */
  area: Rect;
}

/** The screen a prototype opens on: the one marked, or the first. */
export function startScreen(doc: ViewportDocument, pageId?: NodeId): ViewportNode | null {
  const screens = publishableFrames(doc, pageId);
  return screens.find((n) => n.startScreen) ?? screens[0] ?? null;
}

/** Every working link on the page, in painting order, so the topmost one wins a tap. */
export function hotspots(doc: ViewportDocument, pageId?: NodeId): Hotspot[] {
  const screens = publishableFrames(doc, pageId);
  const ids = new Set(screens.map((n) => n.id));
  const out: Hotspot[] = [];
  for (const screen of screens) {
    const frame = worldBounds(doc, screen.id);
    const walk = (id: NodeId) => {
      const n = doc.nodes[id]!;
      if (!n.visible) return;
      const link = n.link;
      if (link && (link.to === "back" || ids.has(link.to))) {
        const area = clip(shown(doc, n), frame);
        if (area) out.push({ from: id, screen: screen.id, to: link.to, transition: link.transition, area });
      }
      n.children.forEach(walk);
    };
    walk(screen.id);
  }
  return out;
}

/** Where a layer appears on the page, following its 3D tilt. */
function shown(doc: ViewportDocument, n: ViewportNode): Rect {
  const b = worldBounds(doc, n.id);
  if (!isTilted(n)) return b;
  const corners = [[0, 0], [n.width, 0], [n.width, n.height], [0, n.height]].map(([x, y]) => project(n.tilt!, n.width, n.height, { x: x!, y: y! }));
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  return { x: b.x + Math.min(...xs), y: b.y + Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
}

/** The part of `r` inside the screen, measured from the screen's corner. */
function clip(r: Rect, screen: Rect): Rect | null {
  const x = Math.max(r.x, screen.x);
  const y = Math.max(r.y, screen.y);
  const width = Math.min(r.x + r.width, screen.x + screen.width) - x;
  const height = Math.min(r.y + r.height, screen.y + screen.height) - y;
  return width > 0 && height > 0 ? { x: x - screen.x, y: y - screen.y, width, height } : null;
}

/** Screens this narrow are devices: they are shown whole. Wider ones are pages and scroll. */
const DEVICE = 1100;

const CSS = `${BASE_CSS}
body{min-height:100svh;display:flex;flex-direction:column;align-items:center}
nav{position:sticky;top:0;z-index:2;display:flex;gap:8px;justify-content:center;width:100%;padding:8px;background:#050506}
nav button{font:inherit;color:inherit;background:#1d1e22;border:0;border-radius:8px;padding:8px 16px;cursor:pointer}
nav button:disabled{opacity:.4;cursor:default}
:focus-visible{outline:2px solid #7c5cff;outline-offset:2px}
main{flex:1;display:grid;place-items:center;width:100%;padding:8px}
.screen{position:relative;overflow:hidden;width:min(var(--w),100%)}
.screen.device{width:min(var(--w),100%,calc((100svh - 72px) * var(--ratio)))}
.screen>svg{width:100%;height:auto;overflow:hidden}
.over{position:absolute;pointer-events:none;container-type:inline-size}.over svg,.tilt{width:100%;height:100%}
${GROUP_CSS}
${motionCss()}
.hot{position:absolute;display:block;border-radius:4px}
.hint .hot{background:rgba(124,92,255,.25);outline:2px solid #7c5cff}
[hidden]{display:none!important}
.screen.fade{animation:fade .3s ease}.screen.slide{animation:slide .3s ease}
@keyframes fade{from{opacity:0}}@keyframes slide{from{transform:translateX(100%)}}
@media (prefers-reduced-motion:reduce){.screen.fade,.screen.slide{animation:none}}`;

const JS = `(()=>{const screens=[...document.querySelectorAll(".screen")];const back=document.getElementById("back");
const start=document.body.dataset.start;let current=start,trail=[],timer;
function show(id,t){current=id;for(const s of screens){s.hidden=s.id!==id;s.classList.remove("fade","slide");if(s.id===id&&t&&t!=="instant")s.classList.add(t)}
back.disabled=!trail.length;scrollTo(0,0)}
function goBack(t){if(trail.length)show(trail.pop(),t)}
function hint(){document.body.classList.add("hint");clearTimeout(timer);timer=setTimeout(()=>document.body.classList.remove("hint"),700)}
addEventListener("click",e=>{const hot=e.target.closest(".hot");
if(hot){e.preventDefault();const to=hot.dataset.to;if(to==="back")return goBack(hot.dataset.t);if(to!==current){trail.push(current);show(to,hot.dataset.t)}return}
if(e.target.closest(".screen"))hint()});
back.onclick=()=>goBack();document.getElementById("restart").onclick=()=>{trail=[];show(start)};
show(start)})();`;

/** A stable element id for a screen. */
const anchor = (id: NodeId) => `screen-${id}`;

export function buildPrototype(doc: ViewportDocument, opts: PublishOptions = {}): string {
  const screens = publishableFrames(doc, opts.pageId);
  if (!screens.length) throw new Error("Add a screen (a frame) to the page first.");
  const spots = hotspots(doc, opts.pageId);
  const sections = screens.map((screen, i) => {
    const size = worldBounds(doc, screen.id);
    const links = spots
      .filter((s) => s.screen === screen.id)
      .map((s) => {
        const to = s.to === "back" ? "back" : anchor(s.to);
        const target = s.to === "back" ? "Go back" : `Go to ${doc.nodes[s.to]!.name}`;
        const style = `left:${num((s.area.x / size.width) * 100)}%;top:${num((s.area.y / size.height) * 100)}%;width:${num((s.area.width / size.width) * 100)}%;height:${num((s.area.height / size.height) * 100)}%`;
        return `<a class="hot" href="#" data-to="${esc(to)}" data-t="${s.transition}" style="${style}" aria-label="${esc(target)}"></a>`;
      })
      .join("");
    return `<section class="screen${size.width <= DEVICE ? " device" : ""}" id="${esc(anchor(screen.id))}" aria-label="${esc(screen.name)}" style="--w:${num(size.width)}px;--ratio:${num(size.width / size.height)}" hidden>${frameArt(doc, screen, `p${i}`, opts.measurer)}${links}</section>`;
  });
  const csp = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:";
  const body = `<nav><button id="back">Back</button><button id="restart">Start again</button></nav>
<main>${sections.join("\n")}</main>`;
  return shell(`${doc.name}: prototype`, csp, CSS, body, JS + STATE_JS + THEME_JS, doc).replace("<body>", `<body data-start="${esc(anchor(startScreen(doc, opts.pageId)!.id))}">`);
}
