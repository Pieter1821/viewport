import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Marked, type RendererThis, type Token, type Tokens } from "marked";
import type { Plugin } from "vite";
import { ACTIONS } from "../src/editor/shortcuts.ts";
import { buildSiteFiles, GROUPS, INSERTABLES, parseDocument } from "../../../packages/engine/src/index.ts";
import { type Category, HOME, pagesOf, SIDEBARS, type Sidebar } from "./sidebar.ts";

/**
 * The docs at /docs/: Markdown files in pages/, in the order given by sidebar.ts, each
 * written out as an ordinary HTML page. A link to a page or heading that does not exist
 * stops the build.
 */

const WEB = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PAGES = join(WEB, "guide/pages");
const REPO = "https://github.com/Pieter1821/viewport";

interface Heading {
  id: string;
  level: number;
  text: string;
}
interface Page {
  id: string;
  title: string;
  about: string;
  html: string;
  headings: Heading[];
  /** Plain words under each heading, for searching. The first entry is the top of the page. */
  sections: { id: string; title: string; text: string }[];
  links: string[];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const plain = (html: string) =>
  html.replace(/<button.*?<\/button>/g, " ").replace(/<[^>]+>/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/\s+([.,:;)])/g, "$1").replace(/\s+/g, " ").trim();
const slug = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
export const urlOf = (id: string) => (id === HOME ? "/docs/" : `/docs/${id}/`);

// ---------- tables written from the code, so that they cannot fall behind it

const row = (cells: string[], tag = "td") => `<tr>${cells.map((c) => `<${tag}>${c}</${tag}>`).join("")}</tr>`;
const table = (head: string[], rows: string[][]) => `<div class="table"><table><thead>${row(head, "th")}</thead><tbody>${rows.map((r) => row(r)).join("")}</tbody></table></div>`;
const GENERATED: Record<string, () => string> = {
  shortcuts: () => table(["Action", "Keys"], ACTIONS.map((a) => [esc(a.label), a.keys.map((k) => `<kbd>${esc(k.replace("Mod", "Ctrl"))}</kbd>`).join(" or ")])),
  parts: () =>
    GROUPS.map((group) => {
      const parts = INSERTABLES.filter((i) => i.group === group);
      return `<h3 id="${slug(group)}">${esc(group)}</h3>${table(["Part", "What you can switch"], parts.map((i) => [esc(i.label), i.properties.map((p) => `<b>${esc(p.name)}:</b> ${esc(p.values.join(", "))}`).join("<br>") || "-"]))}`;
    }).join(""),
};

// ---------- Markdown

const NOTES: Record<string, string> = { note: "Note", tip: "Tip", warning: "Warning" };

/** Width and height of a JPEG, so that the page does not jump as pictures arrive. */
function pictureSize(path: string): [number, number] {
  const data = readFileSync(path);
  for (let i = 2; i + 9 < data.length; i += 2 + data.readUInt16BE(i + 2)) {
    const marker = data[i + 1]!;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return [data.readUInt16BE(i + 7), data.readUInt16BE(i + 5)];
  }
  throw new Error(`${path} is not a JPEG picture.`);
}

function parsePage(id: string): Page {
  const source = readFileSync(join(PAGES, `${id}.md`), "utf8").replace(/\r\n/g, "\n");
  const title = /^# (.+)\n/.exec(source)?.[1];
  if (!title) throw new Error(`guide/pages/${id}.md must start with a "# Title".`);
  const headings: Heading[] = [];
  const links: string[] = [];
  let tabs = 0;

  const md = new Marked({
    extensions: [
      {
        // :::tip ... ::: and :::tabs name, with each tab under "== Label".
        name: "box",
        level: "block",
        start: (src) => src.match(/^:::/m)?.index,
        tokenizer(src) {
          const found = /^:::(\w+)(?: ([^\n]+))?\n([\s\S]*?)\n:::(?:\n|$)/.exec(src);
          if (!found) return undefined;
          const [raw, kind, label, body] = found as unknown as [string, string, string | undefined, string];
          if (kind === "tabs") {
            const parts = body.split(/^== (.+)$/m).slice(1);
            const panels = parts.flatMap((name, i) => (i % 2 ? [] : [{ name, tokens: this.lexer.blockTokens(parts[i + 1]!.trim(), []) }]));
            return { type: "box", raw, kind, label, panels };
          }
          if (!NOTES[kind]) throw new Error(`${id}.md: there is no :::${kind} box.`);
          return { type: "box", raw, kind, label, tokens: this.lexer.blockTokens(body, []) };
        },
        renderer(token) {
          if (token.kind !== "tabs") return `<aside class="note ${token.kind}"><p class="note-title">${esc(token.label ?? NOTES[token.kind]!)}</p>${this.parser.parse(token.tokens!)}</aside>`;
          const at = `tabs-${++tabs}`;
          const panels = token.panels as { name: string; tokens: Token[] }[];
          const buttons = panels.map((p, i) => `<button type="button" role="tab" id="${at}-${i}" aria-controls="${at}-${i}-panel" aria-selected="${!i}"${i ? ' tabindex="-1"' : ""}>${esc(p.name)}</button>`);
          const bodies = panels.map((p, i) => `<div role="tabpanel" id="${at}-${i}-panel" aria-labelledby="${at}-${i}"${i ? " hidden" : ""}>${this.parser.parse(p.tokens)}</div>`);
          return `<div class="tabs" data-group="${esc(token.label ?? "")}"><div role="tablist">${buttons.join("")}</div>${bodies.join("")}</div>`;
        },
      },
      {
        name: "generated",
        level: "block",
        start: (src) => src.match(/^\{\{/m)?.index,
        tokenizer(src) {
          const found = /^\{\{(\w+)\}\}(?:\n|$)/.exec(src);
          if (!found) return undefined;
          if (!GENERATED[found[1]!]) throw new Error(`${id}.md: there is no {{${found[1]}}} table.`);
          return { type: "generated", raw: found[0], key: found[1] };
        },
        renderer: (token) => GENERATED[token.key as string]!(),
      },
    ],
    renderer: {
      heading(this: RendererThis, { tokens, depth }: Tokens.Heading) {
        const html = this.parser.parseInline(tokens);
        const text = plain(html);
        return `<h${depth} id="${slug(text)}">${html}<a class="anchor" href="#${slug(text)}" aria-label="Link to ${esc(text)}">#</a></h${depth}>`;
      },
      link(this: RendererThis, { href, tokens }: Tokens.Link) {
        const words = this.parser.parseInline(tokens);
        const own = /^(?:\.\/)?([\w-]+)\.md(#.*)?$/.exec(href);
        if (own) {
          links.push(`${own[1]}${own[2] ?? ""}`);
          return `<a href="${urlOf(own[1]!)}${own[2] ?? ""}">${words}</a>`;
        }
        if (href.startsWith("#")) links.push(`${id}${href}`);
        return `<a href="${esc(href)}"${/^https?:/.test(href) ? ' target="_blank" rel="noreferrer"' : ""}>${words}</a>`;
      },
      image({ href, text }: Tokens.Image) {
        // A recording has a still of the same name, shown until it plays.
        const film = href.endsWith(".webm");
        const still = film ? href.replace(/webm$/, "jpg") : href;
        const [width, height] = pictureSize(join(WEB, "public", still));
        if (film) return `<video src="${esc(href)}" poster="${esc(still)}" aria-label="${esc(text)}" width="${width / 2}" height="${height / 2}" controls muted loop playsinline preload="none"></video>`;
        // Pictures are stored at twice the size they are shown, for sharp screens.
        return `<img src="${esc(href)}" alt="${esc(text)}" width="${width / 2}" height="${height / 2}" loading="lazy">`;
      },
      code({ text, lang }: Tokens.Code) {
        const name = /title="([^"]+)"/.exec(lang ?? "")?.[1];
        // Comments are the only thing worth telling apart in short commands.
        const body = esc(text).replace(/^(\s*#.*)$|(\s{2,}#.*)$/gm, (c) => `<i>${c}</i>`);
        return `<div class="code">${name ? `<p class="code-title">${esc(name)}</p>` : ""}<pre tabindex="0"><code>${body}</code></pre><button type="button" class="copy">Copy</button></div>`;
      },
      table(this: RendererThis, token: Tokens.Table) {
        const cells = (r: Tokens.TableCell[]) => r.map((c) => this.parser.parseInline(c.tokens));
        return table(cells(token.header), token.rows.map(cells));
      },
    },
  });

  const html = md.parse(source.slice(source.indexOf("\n") + 1)) as string;
  // Generated tables bring headings of their own, so they are read from the finished page.
  const sections = [{ id: "", title, text: "" }];
  let last = 0;
  for (const h of html.matchAll(/<h([23]) id="([^"]+)">(.*?)<\/h\1>/g)) {
    const text = plain(h[3]!.replace(/<a class="anchor".*?<\/a>/, ""));
    if (headings.some((o) => o.id === h[2])) throw new Error(`${id}.md has two headings called "${text}".`);
    headings.push({ id: h[2]!, level: Number(h[1]), text });
    sections.at(-1)!.text = plain(html.slice(last, h.index));
    sections.push({ id: h[2]!, title: text, text: "" });
    last = h.index + h[0].length;
  }
  sections.at(-1)!.text = plain(html.slice(last));
  return { id, title, about: plain(/<p>(.*?)<\/p>/s.exec(html)?.[1] ?? title).slice(0, 160), html, headings, sections, links };
}

/** Every page, checked: nothing missing from the sidebar, nothing listed twice, no dead links. */
export function loadPages(): Map<string, Page> {
  const listed = Object.values(SIDEBARS).flatMap(pagesOf);
  const files = readdirSync(PAGES).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));
  const odd = [...files.filter((f) => !listed.includes(f)), ...listed.filter((f, i) => !files.includes(f) || listed.indexOf(f) !== i)];
  if (odd.length) throw new Error(`guide/sidebar.ts and guide/pages do not match: ${odd.join(", ")}`);
  const pages = new Map(listed.map((id) => [id, parsePage(id)]));
  for (const page of pages.values()) {
    for (const link of page.links) {
      const [to, anchor] = link.split("#") as [string, string?];
      const target = pages.get(to);
      if (!target || (anchor && !target.headings.some((h) => h.id === anchor))) throw new Error(`${page.id}.md links to ${link}, which does not exist.`);
    }
  }
  return pages;
}

// ---------- the page around the words

const ICON = {
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z"/>',
} as const;
const icon = (name: keyof typeof ICON) => `<svg class="icon-${name}" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;

function sidebarHtml(sidebar: Sidebar, pages: Map<string, Page>, here: string): string {
  const entry = (item: Category["pages"][number]) => {
    const [id, label] = typeof item === "string" ? [item, pages.get(item)!.title] : [item.to, item.label];
    return `<li><a href="${urlOf(id)}"${id === here ? ' aria-current="page"' : ""}>${esc(label)}</a></li>`;
  };
  const items = sidebar.items.map((i) =>
    typeof i === "string" ? entry(i) : `<li><details${i.open || i.pages.includes(here) ? " open" : ""}><summary>${esc(i.label)}</summary><ul>${i.pages.map(entry).join("")}</ul></details></li>`,
  );
  return `<ul>${items.join("")}</ul>`;
}

export function renderDocsPage(id: string, pages = loadPages()): string {
  const page = pages.get(id)!;
  const [set, sidebar] = Object.entries(SIDEBARS).find(([, s]) => pagesOf(s).includes(id))!;
  const order = pagesOf(sidebar);
  const at = order.indexOf(id);
  const category = sidebar.items.find((i) => typeof i !== "string" && i.pages.includes(id));
  const crumbs = [sidebar.label, ...(category && typeof category !== "string" ? [category.label] : []), page.title];
  const top = Object.entries(SIDEBARS).map(([key, s]) => `<a href="${urlOf(pagesOf(s)[0]!)}"${key === set ? ' aria-current="true"' : ""}>${esc(s.label)}</a>`).join("");
  const toc = page.headings.map((h) => `<li class="l${h.level}"><a href="#${h.id}">${esc(h.text)}</a></li>`).join("");
  const step = (to: string | undefined, word: string, cls: string) => (to ? `<a class="${cls}" href="${urlOf(to)}"><small>${word}</small>${esc(pages.get(to)!.title)}</a>` : "<span></span>");
  const title = id === HOME ? "Viewport docs" : `${page.title} | Viewport`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<meta name="description" content="${esc(page.about)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(page.about)}">
<meta name="color-scheme" content="light dark">
<link rel="icon" type="image/png" sizes="32x32" href="/brand/favicon-32.png">
<link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">
<script>try{document.documentElement.dataset.theme=localStorage.getItem("viewport.docs.theme")||(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")}catch{document.documentElement.dataset.theme="light"}</script>
<link rel="stylesheet" href="/src/guide/guide.css">
<script type="module" src="/src/guide/guide.ts"></script>
<noscript><style>[role="tabpanel"][hidden]{display:block!important}[role="tablist"],.copy,.search-button,.theme-button{display:none!important}</style></noscript>
</head>
<body>
<a class="skip" href="#content">Skip to the page</a>
<header class="top">
<button type="button" class="tool menu-button" aria-label="Menu" aria-expanded="false" aria-controls="sidebar">${icon("menu")}</button>
<a class="logo" href="/"><img class="mark for-dark" src="/brand/mark-small.svg" width="32" height="30" alt=""><img class="mark for-light" src="/brand/mark-small-dark.svg" width="32" height="30" alt=""><img class="for-dark" src="/brand/wordmark-64.png" width="91" height="20" alt="Viewport"><img class="for-light" src="/brand/wordmark-dark-64.png" width="91" height="20" alt="Viewport"></a>
<nav aria-label="Main">${top}<a href="${REPO}" target="_blank" rel="noreferrer">GitHub</a></nav>
<button type="button" class="search-button" aria-label="Search">${icon("search")}<span>Search</span><kbd>Ctrl K</kbd></button>
<button type="button" class="tool theme-button" aria-label="Switch between light and dark">${icon("sun")}${icon("moon")}</button>
<a class="start" href="/app/">Start designing</a>
</header>
<div class="columns">
<nav class="sidebar" id="sidebar" aria-label="Docs"><div class="sidebar-top">${top}<a href="${REPO}" target="_blank" rel="noreferrer">GitHub</a><a href="/app/">Open the editor</a></div>${sidebarHtml(sidebar, pages, id)}</nav>
<main id="content">
<article>
<ol class="crumbs" aria-label="Breadcrumbs">${crumbs.map((c) => `<li>${esc(c)}</li>`).join("")}</ol>
<h1>${esc(page.title)}</h1>
${toc ? `<details class="toc-small"><summary>On this page</summary><ul>${toc}</ul></details>` : ""}
${page.html}
<p class="edit"><a href="${REPO}/edit/main/apps/web/guide/pages/${id}.md" target="_blank" rel="noreferrer">Edit this page</a></p>
</article>
<nav class="steps" aria-label="Previous and next">${step(order[at - 1], "Previous", "previous")}${step(order[at + 1], "Next", "next")}</nav>
</main>
${toc ? `<nav class="toc" aria-label="On this page"><ul>${toc}</ul></nav>` : ""}
</div>
<footer>
<div><h2>Learn</h2><a href="/docs/">Your first page</a><a href="${urlOf("mcp")}">Design with an AI tool</a><a href="${urlOf("command-line")}">API reference</a></div>
<div><h2>Project</h2><a href="${REPO}" target="_blank" rel="noreferrer">GitHub</a><a href="${REPO}/issues" target="_blank" rel="noreferrer">Report a problem</a><a href="${REPO}/blob/main/CONTRIBUTING.md" target="_blank" rel="noreferrer">Contributing</a></div>
<div><h2>More</h2><a href="/app/">Open the editor</a><a href="/">Home</a><a href="/licences.txt">Licences</a></div>
<p>Viewport is open source under the Apache 2.0 licence.</p>
</footer>
<dialog class="search" aria-label="Search the docs"><input type="search" placeholder="Search the docs" aria-label="Search the docs" aria-controls="search-results" autocomplete="off" spellcheck="false"><ul id="search-results"></ul><p class="search-hint" role="status"></p></dialog>
</body>
</html>
`;
}

const searchIndex = (pages: Map<string, Page>) => JSON.stringify([...pages.values()].flatMap((p) => p.sections.map((s) => ({ url: `${urlOf(p.id)}${s.id ? `#${s.id}` : ""}`, page: p.title, title: s.title, text: s.text }))));

// ---------- the example website

/** The example's pages, published from its design file, so that they always show what Viewport makes of it. */
const examplePages = (): Map<string, string> => new Map(buildSiteFiles(parseDocument(readFileSync(join(WEB, "public/example/fold-and-ember.viewport"), "utf8"))).map((f) => [f.name, f.html]));

// ---------- Vite

const fileOf = (id: string) => join(WEB, "docs", id === HOME ? "" : id, "index.html").replaceAll("\\", "/");

/** The pages as build entries. They exist only in memory. */
export const docsEntries = (): Record<string, string> => Object.fromEntries(Object.values(SIDEBARS).flatMap(pagesOf).map((id) => [`docs-${id}`, fileOf(id)]));

export function docs(): Plugin {
  const byFile = new Map(Object.values(SIDEBARS).flatMap(pagesOf).map((id) => [fileOf(id), id]));
  let pages: Map<string, Page> | undefined;
  let example: Map<string, string> | undefined;
  return {
    name: "viewport-docs",
    enforce: "pre",
    resolveId: (id) => (byFile.has(id.replaceAll("\\", "/")) ? id.replaceAll("\\", "/") : undefined),
    load(file) {
      const id = byFile.get(file);
      return id && renderDocsPage(id, (pages ??= loadPages()));
    },
    generateBundle() {
      if (this.environment.name !== "client") return;
      this.emitFile({ type: "asset", fileName: "docs/search.json", source: searchIndex((pages ??= loadPages())) });
      for (const [name, source] of examplePages()) this.emitFile({ type: "asset", fileName: `example/${name}`, source });
    },
    configureServer(server) {
      server.watcher.add(PAGES);
      server.watcher.on("change", (file) => file.endsWith(".md") && server.ws.send({ type: "full-reload" }));
      server.middlewares.use(async (req, res, next) => {
        const path = (req.url ?? "").split("?")[0]!;
        const id = path === "/docs/" ? HOME : /^\/docs\/([\w-]+)\/$/.exec(path)?.[1];
        try {
          const shown = /^\/example\/([\w-]+\.html)?$/.exec(path);
          const sample = shown && (example ??= examplePages()).get(shown[1] ?? "index.html");
          if (sample) return void res.writeHead(200, { "Content-Type": "text/html" }).end(sample);
          if (path === "/docs/search.json") {
            const index = searchIndex(loadPages());
            return void res.writeHead(200, { "Content-Type": "application/json" }).end(index);
          }
          if (/^\/docs(\/[\w-]+)?$/.test(path)) return void res.writeHead(302, { Location: `${path}/` }).end();
          const now = id ? loadPages() : undefined;
          if (!id || !now!.has(id)) return next();
          const html = await server.transformIndexHtml(path, renderDocsPage(id, now));
          res.writeHead(200, { "Content-Type": "text/html" }).end(html);
        } catch (error) {
          next(error);
        }
      });
    },
  };
}
