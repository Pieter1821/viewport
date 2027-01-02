# MCP options, resources and prompts

How to start the server, and what it offers besides [tools](mcp-tools.md).

## Options

```sh
node packages/cli/dist/viewport.js mcp [options]
```

| Option | What it does |
| --- | --- |
| *nothing* | Work in the [editor in your browser](mcp.md#quick-start), once you allow it there |
| `--dir <folder>` | Work with every `.viewport` file directly in this folder |
| `--doc <file>` | Work with this design. Repeat it for more |
| `--write` | Let the agent make and change designs, and publish. Needs `--dir` |
| `--http` | Serve at a [secret web address](mcp-cloud.md) instead of over stdio |
| `--editor <address>` | The address of your own copy of the editor |
| `--port <number>` | The port for `--http`. 7717 unless you say otherwise |

For files, give `--dir`, `--doc` or both. With `--write`, the editor can be used as well. Designs are read again when they change, so you do not need to restart the server.

## Read-only or read and write

| | Without `--write` | With `--write` |
| --- | --- | --- |
| Look at designs, take screenshots, get CSS and tokens | Yes | Yes |
| Make, change and delete layers | No | Yes, in designs from `--dir` and `--doc` |
| Write web pages | No | Yes, in `--dir` |

## Resources

An agent or a person can attach these as context. `{documentId}` is the id or file name of a design.

| Address | What it holds |
| --- | --- |
| `viewport://brushes` | The brushes, and what cannot be drawn |
| `viewport://recipes` | The pictures that can be drawn stroke by stroke |
| `viewport://formats` | What a design can be turned into |
| `viewport://doc/{documentId}/summary` | The pages, screens and counts |
| `viewport://doc/{documentId}/tokens.css` | The design tokens as CSS variables |
| `viewport://doc/{documentId}/design.md` | The design system as `DESIGN.md` |

## Prompts

Ready-made requests. In Claude Code they are commands that start with `/mcp__viewport__`.

| Prompt | What it asks for | Settings |
| --- | --- | --- |
| `draw-picture` | Draw something by hand, in organised layers | `subject`\* |
| `implement-frame` | Look at a frame and build it in code | `nodeId`\*, `framework` (React with TypeScript and CSS modules) |
| `design-system-rules` | Write `DESIGN.md` and point out contrast problems | None |
