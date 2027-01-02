# Run Viewport on your computer

You do not need this to use the [editor online](/app/). You need it for the command line, for the [MCP server](mcp.md), and to change Viewport itself.

## Set it up

You need [Node.js 22 or newer](https://nodejs.org), [pnpm](https://pnpm.io) and [Git](https://git-scm.com).

```sh
git clone https://github.com/Pieter1821/viewport.git
cd viewport
pnpm install
```

## Start the editor

```sh
pnpm dev
```

Open `http://localhost:5199`. Links you publish here are kept in memory and are gone when you stop it.

## Build the command line

```sh
pnpm --filter @viewport/cli build
node packages/cli/dist/viewport.js --help
```

See [Command line](command-line.md) for what it can do.

## Host the editor

`pnpm build` writes the whole site to `apps/web/dist`. Any static host can serve it, and everything works except **Publish**, which needs the [link service](link-service.md).

The repository is set up for Vercel: connect it, and add a **private** Blob store for the links.

## Change Viewport

Read [CONTRIBUTING.md](https://github.com/Pieter1821/viewport/blob/main/CONTRIBUTING.md) first. `pnpm check` runs every test.

These docs are Markdown files in `apps/web/guide/pages`, and `apps/web/guide/sidebar.ts` sets their order.
