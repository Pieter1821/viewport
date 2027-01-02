<p align="center"><img src="apps/web/public/brand/icon-192.png" width="96" alt="Viewport logo"></p>

# Viewport

A free, open-source design tool that runs in your browser and keeps your work on your computer. No account.

## What you can do

- Drop in ready-made navbars, sidebars, sections, footers and widgets, in four styles, with variants you switch from dropdowns.
- Upload your logo once and it appears on every navbar, sidebar and footer.
- Opens on a blank card. New project offers templates: website, social post, presentation, client document and 3D scroll story.
- Drag text, buttons, cards, sections and pictures onto your design.
- Size a frame to a phone, tablet or desktop screen from a list.
- Search open icon libraries (Lucide, Tabler, Phosphor, Heroicons and more) and drag icons in. Only collections that need no credit are offered; see [LICENSING.md](LICENSING.md).
- Make your own reusable components: change the original and every copy follows, keeping what you changed on the copy.
- Animate any layer with one tap: rise, drop, pop, float, wiggle and more, on springs from [Motion](https://motion.dev).
- Link screens in Prototype mode, play them, and send the result as one web page.
- Tilt and turn any layer in 3D with adjustable perspective.
- Add WebGL: your own `.glb` models that visitors drag to turn, and moving backgrounds in your colours.
- Line things up with snapping and alignment guides. Hold Ctrl to place freely.
- Ungroup without losing how it looks, and underline text in solid, dotted or dashed.
- Work in dark or light, and change any keyboard shortcut.
- Press Publish and send your client one link to the working design.
- Publish a website, a slideshow, a printable document, a picture or a 3D scroll story.
- Hand off to developers with inspect, CSS, design tokens and an MCP server.
- Let Claude, Codex, VS Code, Grok Build or Grok Bot design, preview, check and publish a site (see below).

## Try it

<https://viewport-design.vercel.app> explains what it does; the editor is at [/app/](https://viewport-design.vercel.app/app/). Your designs stay on your computer, except for the pages you publish. The [docs](https://viewport-design.vercel.app/docs/) show how to use it.

## Client links

**Publish** uploads a copy of the current page, without hidden layers or designer notes, and gives a link such as `/r/<code>`. A client sees the design working, with its states, animations, menus, page links and device layouts, and needs no account. Publishing again updates the same link. It never expires, and can be deleted from the same dialog, in the same browser. To host the site yourself, use **Download files** in the menu.

Online, the links are served by `server/share.ts` and kept in a private Vercel Blob store. One visitor can make or update 30 links an hour; to count them, the store also keeps a hash of the visitor's address. When developing, all of this is kept in memory.

## Run it

Needs [Node 22+](https://nodejs.org) and [pnpm](https://pnpm.io).

```sh
pnpm install
pnpm dev          # http://localhost:5199
```

## Downloading and hosting

**Preview** opens your design as others will see it. **Download files** in the menu gives you what you made:

| You made | You get |
| --- | --- |
| A website or a blank page | One HTML file per screen with phone and tablet layouts, ready for any static host (several pages come as a zip) |
| A social post | A PNG picture |
| A presentation | A slideshow in one HTML file |
| A client document | One HTML file that prints, or saves as PDF, at its own page size |
| A 3D scroll story | One HTML file whose layers move in depth |

## Review links you host yourself

The command line can make a review page where a client comments and approves:

```sh
pnpm --filter @viewport/cli build
node packages/cli/dist/viewport.js share my-design.viewport        # this computer only
node packages/cli/dist/viewport.js share my-design.viewport --lan  # your local network
```

To reach a client over the internet you need to put this behind your own HTTPS hosting or tunnel. Anyone with the link can view and comment.

### Pages

Every screen of a website is its own page. **Add a website page** copies your navbar and footer onto it as one shared component. The first screen becomes `index.html`, the others are named after their screens, and menu words that match a page name link to it.

## Develop

```sh
pnpm typecheck
pnpm test
pnpm --filter @viewport/cli build && pnpm e2e
pnpm check       # all of the above, licences and the production build
```

[TESTING.md](TESTING.md) says what is tested before a release and what still needs a person.

Browser tests use Microsoft Edge locally and Chromium in CI. If a dev server is already on port 5199, set `E2E_PORT=5210`.

| Folder | What it holds |
| --- | --- |
| `packages/engine` | Document model, layout, undo, templates, export and publishing |
| `packages/cli` | Command line, share server and MCP server |
| `apps/web` | The editor, the landing page and the docs (Markdown in `apps/web/guide/pages`) |

See [CONTRIBUTING.md](CONTRIBUTING.md). Licensed under [Apache-2.0](LICENSE).

## Designing with an AI tool

```sh
pnpm install && pnpm build
node packages/cli/dist/viewport.js agent init path/to/your-site
cd path/to/your-site   # then run claude, codex or grok, or open VS Code, and describe the website
```

`agent init` writes the agent instructions and the MCP setup for Claude, Codex, VS Code and Grok Build,
and keeps any file that is already there. The paths it writes are for your computer. Agents can only change files inside that
folder, and publishing never replaces a page Viewport did not make.
Publishing writes semantic HTML and CSS, one file per page. Forms in it do not send anything.

The [MCP docs](https://viewport-design.vercel.app/docs/mcp/) have the setup for each tool, a worked example and every tool's settings.

Assistants that run in the cloud, such as Grok Bot, need a web address:

```sh
node packages/cli/dist/viewport.js mcp --dir path/to/your-site --write --http
cloudflared tunnel --url http://localhost:7717
```

The server listens on your computer only, at a secret path that changes every start. Once you put it
online, anyone with the full address can change the designs in that folder until you stop it.
