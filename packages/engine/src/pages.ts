import type { ViewportDocument } from "./model";
import { motionCss } from "./motion";
import { BASE_CSS, GROUP_CSS, buildShowcase, esc, frameArt, num, publishableFrames, shell, type PublishOptions } from "./publish";
import { STATE_JS } from "./states-web";
import { buildSite, buildSiteFiles, type SiteFile } from "./html";
import { THEME_JS } from "./theme";

/** Slideshows and printable documents: each frame is one page, drawn exactly as designed. */

const CSS = `${BASE_CSS}
.sheet{position:relative;width:min(var(--w),100%);aspect-ratio:var(--ratio);container-type:inline-size}
.sheet>svg{width:100%;height:100%;overflow:hidden}
.over{position:absolute;pointer-events:none;container-type:inline-size}.over svg,.tilt{width:100%;height:100%}
${GROUP_CSS}
${motionCss()}
[hidden]{display:none!important}`;

const DOCUMENT_CSS = `html,body{background:#e9eaee}main{min-height:100svh;justify-content:center}main{display:flex;flex-direction:column;align-items:center;gap:24px;padding:24px 12px}`;

const SLIDES_CSS = `main{min-height:100svh;display:grid;place-items:center}
.sheet{width:min(100vw,calc(100svh * var(--ratio)))}
nav{position:fixed;right:12px;bottom:12px;display:flex;align-items:center;gap:8px;padding:6px;border-radius:10px;background:#1d1e22cc}
nav button{font:inherit;color:inherit;background:none;border:0;border-radius:6px;padding:6px 12px;cursor:pointer}
nav button:disabled{opacity:.4;cursor:default}
:focus-visible{outline:2px solid #0099ff;outline-offset:2px}`;

/** One page of paper per frame, at the frame's own size, so "Save as PDF" gives the design. */
const printCss = (width: number, height: number) => `@page{size:${num(width)}px ${num(height)}px;margin:0}
@media print{html,body{background:none}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}nav{display:none}main{display:block;min-height:0;padding:0}
.sheet,.sheet[hidden]{display:block!important;width:100%;height:100vh;break-inside:avoid;break-after:page;overflow:hidden}.sheet:last-child{break-after:auto}}`;

const SLIDES_JS = `(()=>{const slides=[...document.querySelectorAll(".sheet")];const prev=document.getElementById("prev"),next=document.getElementById("next"),at=document.getElementById("at");let i=0;
function show(n){i=Math.max(0,Math.min(slides.length-1,n));slides.forEach((s,j)=>s.hidden=j!==i);prev.disabled=!i;next.disabled=i===slides.length-1;at.textContent=(i+1)+" of "+slides.length}
prev.onclick=()=>show(i-1);next.onclick=()=>show(i+1);
addEventListener("keydown",e=>{if(e.target.closest("button")&&(e.key===" "||e.key==="Enter"))return;
const to={ArrowRight:i+1,ArrowDown:i+1,PageDown:i+1," ":i+1,ArrowLeft:i-1,ArrowUp:i-1,PageUp:i-1,Home:0,End:slides.length-1}[e.key];if(to!==undefined){e.preventDefault();show(to)}});
let from=null;addEventListener("pointerdown",e=>from=e.clientX);
addEventListener("pointerup",e=>{if(from===null||e.target.closest("nav,a,button,[data-state]"))return;const moved=e.clientX-from;show(i+(moved>40?-1:1));from=null});
show(0)})();`;

export function buildPages(doc: ViewportDocument, mode: "slides" | "document", opts: PublishOptions = {}): string {
  const frames = publishableFrames(doc, opts.pageId).filter((n) => !n.breakpointOf);
  if (!frames.length) throw new Error("Add a frame to the page before publishing.");
  const sheets = frames.map(
    (frame, i) => `<section class="sheet" aria-label="${esc(frame.name)}" style="--w:${num(frame.width)}px;--ratio:${num(frame.width / frame.height)}">${frameArt(doc, frame, `g${i}`, opts.measurer)}</section>`,
  );
  const slides = mode === "slides";
  const nav = slides ? `\n<nav aria-label="Slides"><button id="prev">Back</button><span id="at" role="status"></span><button id="next">Next</button></nav>` : "";
  const css = `${CSS}\n${slides ? SLIDES_CSS : DOCUMENT_CSS}\n${printCss(frames[0]!.width, frames[0]!.height)}`;
  const csp = "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:";
  return shell(doc.name, csp, css, `<main>${sheets.join("\n")}</main>${nav}`, (slides ? SLIDES_JS : "") + STATE_JS + THEME_JS, doc);
}

/** What to host or send: a website is a file per page, everything else is one file. */
export function publishFiles(doc: ViewportDocument, opts: PublishOptions & { index?: string } = {}): SiteFile[] {
  return doc.purpose ? [{ name: opts.index ?? "index.html", html: publishDocument(doc, opts) }] : buildSiteFiles(doc, opts);
}

/** The web page that suits what this document is, in one file: a site, slides, a printable document or a 3D story. */
export function publishDocument(doc: ViewportDocument, opts: PublishOptions = {}): string {
  if (doc.purpose === "story") return buildShowcase(doc, opts);
  if (doc.purpose === "slides") return buildPages(doc, "slides", opts);
  // A post is one picture, shown like a sheet on a table.
  if (doc.purpose === "document" || doc.purpose === "post" || doc.purpose === "drawing") return buildPages(doc, "document", opts);
  return buildSite(doc, opts);
}
