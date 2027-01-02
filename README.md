<p align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="apps/web/public/brand/tile-dark-192.png"><img src="apps/web/public/brand/tile-light-192.png" width="96" alt="Viewport logo"></picture></p>

# Viewport

A free, open-source design tool that runs in your browser and keeps your work on your computer. No account.

[**Open the editor**](https://viewport-design.vercel.app/app/) · [Website](https://viewport-design.vercel.app) · [Docs](https://viewport-design.vercel.app/docs/)

![The Viewport editor: ready-made parts and layers on the left, a bakery website on the canvas, and its settings on the right](apps/web/public/guide/editor.jpg)

## What you can do

- **Design a page from ready-made parts.** Navbars, sections, forms and footers in four styles, or draw your own with the pen and seven brushes.
- **Fit every screen.** Pages adapt to phones and tablets, and you can design those versions yourself.
- **Bring it to life.** Animations, hover and click states, 3D tilt, `.glb` models and moving backgrounds.
- **Use real fonts.** Nine come with it, or add your own file. Published pages carry them.
- **Reuse your work.** Make components, change the original and every copy follows.
- **Link screens** and play them as a prototype.
- **Publish with one link**, or download plain HTML to host anywhere.
- **Make more than websites:** social posts, slides, printable documents and 3D scroll stories.
- **Hand off to developers** with measurements, CSS and design tokens.
- **Let your AI assistant draw in the editor while you watch**: paste its settings once, then ask.
- **Design with an AI tool** such as Claude Code, Codex, VS Code or Grok Build, through the MCP server.

The icon search offers only collections that need no credit; see [LICENSING.md](LICENSING.md). The [limits](https://viewport-design.vercel.app/docs/limits/) are listed in the docs.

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
and keeps any file that is already there. The paths it writes are for your computer. Set up this way, agents can only change files inside that
folder, and publishing never replaces a page Viewport did not make. A design you add with `--doc` can be changed wherever it is.
Publishing writes semantic HTML and CSS, one file per page. Forms in it do not send anything.

The [MCP docs](https://viewport-design.vercel.app/docs/mcp/) have the setup for each tool, a worked example and every tool's settings.

Assistants that run in the cloud, such as Grok Bot, need a web address:

```sh
node packages/cli/dist/viewport.js mcp --dir path/to/your-site --write --http
cloudflared tunnel --url http://localhost:7717
```

The server listens on your computer only, at a secret path that changes every start. Once you put it
online, anyone with the full address can change the designs in that folder until you stop it.
