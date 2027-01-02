import { pageFiles, parseDocument, publishFiles, sitePages, type ViewportDocument } from "@viewport/engine";
import { createCanvasMeasurer } from "../canvas/renderer";
import { loadFonts } from "../fonts";

/** The page a client opens: the design runs as it would when published, in a frame sealed off from this site. */
const id = location.pathname.split("/").filter(Boolean)[1] ?? "";
const status = document.querySelector<HTMLElement>('[role="status"]')!;

/** Added to each page: a link to another page is answered out here, where all the pages are. */
const LINKS = `<script>addEventListener("click",e=>{const a=e.target.closest&&e.target.closest("a[href]");if(!a)return;const to=a.getAttribute("href");if(to.startsWith("#"))return;e.preventDefault();parent.postMessage({viewport:"go",to:a.hasAttribute("data-back")?null:to},"*")},true)</script>`;

/** What each page is called, by file name. A slideshow or a document is one page. */
function names(doc: ViewportDocument): Map<string, string> {
  if (doc.purpose) return new Map([["index.html", doc.name]]);
  const files = pageFiles(doc);
  return new Map(sitePages(doc).map((s) => [files.get(s.id)!, s.name]));
}

function show(doc: ViewportDocument) {
  const pages = new Map(publishFiles(doc, { measurer: createCanvasMeasurer() }).map((f) => [f.name, f.html]));
  const titles = names(doc);
  const frame = document.createElement("iframe");
  frame.title = doc.name;
  // Scripts only: the frame cannot read or change anything belonging to this site.
  frame.sandbox.add("allow-scripts");

  const trail: string[] = [];
  let current = "";
  const tabs = document.querySelector("nav")!;
  const go = (name: string) => {
    const html = pages.get(name);
    if (!html) return;
    current = name;
    const end = html.lastIndexOf("</body>");
    frame.srcdoc = html.slice(0, end) + LINKS + html.slice(end);
    for (const tab of tabs.children) tab.setAttribute("aria-pressed", String((tab as HTMLElement).dataset.page === name));
  };
  for (const [file, title] of titles) {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.textContent = title;
    tab.dataset.page = file;
    tab.onclick = () => {
      trail.push(current);
      go(file);
    };
    tabs.append(tab);
  }
  addEventListener("message", (event) => {
    if (event.source !== frame.contentWindow || event.data?.viewport !== "go") return;
    const to = event.data.to as string | null;
    if (to === null) return go(trail.pop() ?? current);
    trail.push(current);
    go(decodeURI(to));
  });

  const devices = document.querySelector<HTMLElement>(".devices")!;
  devices.addEventListener("click", (event) => {
    const button = (event.target as HTMLElement).closest("button");
    if (!button) return;
    frame.style.maxWidth = button.dataset.width ? `${button.dataset.width}px` : "";
    for (const b of devices.children) b.setAttribute("aria-pressed", String(b === button));
  });

  document.title = doc.name;
  document.querySelector("h1")!.textContent = doc.name;
  tabs.hidden = titles.size < 2;
  devices.hidden = !!doc.purpose;
  document.querySelector("header")!.hidden = false;
  status.replaceWith(frame);
  go(pages.keys().next().value!);
}

async function open() {
  const response = await fetch(`/api/share?id=${encodeURIComponent(id)}`);
  const value = (await response.json()) as { document: string; error?: string };
  if (!response.ok) throw new Error(value.error ?? "Something went wrong.");
  const doc = parseDocument(value.document);
  await loadFonts(doc);
  show(doc);
}

open().catch((error: Error) => {
  status.textContent = error.message;
});
