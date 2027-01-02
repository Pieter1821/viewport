# Command line

`viewport` works with `.viewport` files without opening the editor. Use it in scripts, and to start the review page and the MCP server.

It is not on npm. [Build it once](run-locally.md#build-the-command-line) and run it with Node:

```sh
node packages/cli/dist/viewport.js <command>
```

The examples below write `viewport` for short.

## Make and check

| Command | What it does |
| --- | --- |
| `viewport new <file> [--sample] [--name <name>]` | Create a design. `--sample` fills it with an example |
| `viewport info <file> [--json]` | Count the pages, frames and tokens |
| `viewport tree <file> [--node <id>] [--depth <n>] [--json]` | Show the layers with their ids |
| `viewport inspect <file> <nodeId> [--json]` | Show the sizes, colours and CSS of a layer |
| `viewport validate <file>` | Check a file for faults |

## Export and publish

| Command | What it does |
| --- | --- |
| `viewport export svg <file> <nodeId> [-o <out>]` | Save a layer as SVG |
| `viewport export png <file> <nodeId> [-o <out>] [--scale <n>]` | Save a layer as PNG |
| `viewport publish <file> -o <site.html>` | Write the web pages. Add `--showcase` for a 3D scroll page |
| `viewport tokens export <file> [--format css\|dtcg] [-o <out>]` | Write the design tokens |
| `viewport design-md generate <file> [-o <out>]` | Write a `DESIGN.md` |

## Review

| Command | What it does |
| --- | --- |
| `viewport share <file> [--port <n>] [--lan]` | Serve a page where a client comments and approves. Port 4173 |
| `viewport review <file> -o <page.html>` | Write the review page as one file |

See [Collect feedback](review.md).

## AI tools

| Command | What it does |
| --- | --- |
| `viewport agent init [folder]` | Prepare a folder for Claude Code, Codex, VS Code and Grok Build |
| `viewport mcp [--doc <file>]... [--dir <folder>] [--write] [--http] [--port <n>] [--editor <address>]` | Start the [MCP server](mcp.md) |

## Options for every command

| Option | What it does |
| --- | --- |
| `--json` | Output for programs to read, where the command offers it |
| `-o`, `--out` | Write to a file instead of the screen |
| `-v`, `--version` | Show the version |
| `-h`, `--help` | Show all commands |

## Exit codes

| Code | What it means |
| --- | --- |
| 0 | It worked |
| 1 | Something went wrong, such as a file that is not valid |
| 2 | The command was not written correctly |

## Example: a picture of every build

```sh
viewport new card.viewport --sample
viewport tree card.viewport --depth 1       # shows the ids
viewport export png card.viewport <nodeId> -o card.png --scale 2
```
