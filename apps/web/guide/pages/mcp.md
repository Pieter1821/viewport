# Viewport MCP

Connect an AI tool to Viewport and it can design a website with you: draw the screens, look at them on a desktop and a phone, fix what is wrong, and publish the pages. It can also read a finished design and turn it into code.

The Model Context Protocol (MCP) is how tools such as Claude Code, Codex, VS Code and Grok Build talk to other programs. Viewport comes with an MCP server that runs on your own computer.

**You will learn**

- [how to set it up](#set-it-up)
- [how to check that it is connected](#check-the-connection)
- [what to ask for first](#ask-for-something)
- [what the tool can and cannot touch](#what-it-can-touch)

## Before you start

You need [Node.js 22 or newer](https://nodejs.org), [pnpm](https://pnpm.io) and [Git](https://git-scm.com). You also need one AI tool that speaks MCP.

## Set it up

Get Viewport and build it. You do this once.

```sh title="Terminal"
git clone https://github.com/Pieter1821/viewport.git
cd viewport
pnpm install
pnpm build
```

Then prepare a folder for your website. It can be a new folder or one you already use.

```sh title="Terminal"
node packages/cli/dist/viewport.js agent init ../my-site
```

This writes the connection settings for each tool, and instructions that teach the tool how to design with Viewport. It never changes a file that is already there.

| File | For |
| --- | --- |
| `.mcp.json` | Claude Code |
| `.codex/config.toml` | Codex |
| `.vscode/mcp.json` | VS Code |
| `.grok/config.toml` | Grok Build |
| `AGENTS.md`, `CLAUDE.md` and `.claude/skills/viewport-website/SKILL.md` | How to design with Viewport, step by step |

:::note
The settings hold the full path to Viewport on your computer. Run `agent init` again on another computer, or after you move the Viewport folder. Delete the old settings files first, because existing files are kept.
:::

## Open your tool

:::tabs client
== Claude Code
```sh
cd ../my-site
claude
```

Claude Code asks whether to use the `viewport` server it found in this folder. Say yes.
== Codex
```sh
cd ../my-site
codex
```

Codex reads settings from a folder only after you say that you trust it.
== VS Code
```sh
code ../my-site
```

Open the chat, switch it to agent mode, and start the `viewport` server when VS Code asks.
== Grok Build
```sh
cd ../my-site
grok
```
:::

Using something else? See [Connect your AI tool](mcp-clients.md#any-other-tool).

## Check the connection

Ask:

```txt
Is Viewport connected? Use get_viewport_status.
```

The answer should say that the mode is `read-write`. In Claude Code you can also type `/mcp` to see the server and its tools.

## Ask for something

```txt
Design a website for Oven Street, a bakery in Cape Town that opens at five
and is sold out by noon. Let the colours follow the morning, from night to
midday, and let a loaf be the O in the name. Pictures are in "pictures".
Show me the desktop and phone screenshots before you publish it.
```

The tool makes a `.viewport` file in the folder, designs the pages, checks them and writes `index.html`. The request above is an example, so your result will look different. We made this site with a script that calls the same tools:

![The front page of a bakery: the words Oven Street fill the screen over a sky before sunrise, and a round loaf is the O](/guide/mcp-desktop.jpg)

See the [whole page and how it was designed](mcp-design.md#what-the-agent-does).

Open `index.html` in a browser to see it. To carry on by hand, open the `.viewport` file in the [editor](saving.md#open-a-file) with **Open project**.

## What it can touch

- It can read and change the designs in the folder you chose, and write web pages there.
- Set up this way, it cannot change files outside that folder. A design you add with `--doc` can be changed wherever it is.
- It never replaces a web page that Viewport did not make.

Want it to look and not touch? [Leave out `--write`](mcp-options.md#read-only-or-read-and-write). More in [Safety and limits](mcp-safety.md).

## What's next

- [Connect your AI tool](mcp-clients.md)
- [Design a website with an agent](mcp-design.md)
- [Turn a design into code](mcp-code.md)
- [Every tool, with its settings](mcp-tools.md)
