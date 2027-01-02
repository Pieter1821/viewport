# Connect your AI tool

`agent init` sets up four tools at once. This page shows what it writes, so you can add Viewport by hand, to a folder of your own or to a tool that is not on the list.

In each example, change both paths to the full paths on your computer: the first leads to Viewport, the second to the folder with your designs.

## Claude Code

Use the command:

```sh
claude mcp add viewport -- node /path/to/viewport/packages/cli/dist/viewport.js mcp --dir /path/to/my-site --write
```

Or write the file yourself, which also works for everyone else who opens the folder:

```json title=".mcp.json"
{
  "mcpServers": {
    "viewport": {
      "command": "node",
      "args": ["/path/to/viewport/packages/cli/dist/viewport.js", "mcp", "--dir", "/path/to/my-site", "--write"]
    }
  }
}
```

Type `/mcp` in Claude Code to see whether it is connected.

## Codex

```toml title=".codex/config.toml"
[mcp_servers.viewport]
command = "node"
args = ["/path/to/viewport/packages/cli/dist/viewport.js", "mcp", "--dir", "/path/to/my-site", "--write"]
```

## VS Code

```json title=".vscode/mcp.json"
{
  "servers": {
    "viewport": {
      "type": "stdio",
      "command": "node",
      "args": ["/path/to/viewport/packages/cli/dist/viewport.js", "mcp", "--dir", "/path/to/my-site", "--write"]
    }
  }
}
```

The tools appear in the chat in agent mode.

## Grok Build

```toml title=".grok/config.toml"
[mcp_servers.viewport]
command = "node"
args = ["/path/to/viewport/packages/cli/dist/viewport.js", "mcp", "--dir", "/path/to/my-site", "--write"]
```

## Any other tool

Viewport works with any tool that can start an MCP server on your computer (this is called stdio). Give it this command:

```sh
node /path/to/viewport/packages/cli/dist/viewport.js mcp --dir /path/to/my-site --write
```

Many tools use the same shape as Claude Code's `.mcp.json` above, in a settings file of their own.

A tool that runs in the cloud cannot start a program on your computer. It needs [a web address instead](mcp-cloud.md).

## If it does not connect

| What you see | What to do |
| --- | --- |
| `Cannot find module` and a path to `viewport.js` | Run `pnpm build` in the Viewport folder, and check the path in the settings |
| `viewport mcp needs --doc <file> or --dir <folder>.` | Add `--dir` and a folder after `mcp` |
| `--write needs --dir <folder>` | `--write` works on a folder, so `--doc` alone is not enough |
| The server starts but there are no tools that change things | Add `--write` |
| `No documents are available.` | There is no `.viewport` file directly in the folder. Files in folders inside it are not read. Ask the tool to create one |
| `Several documents are open; pass documentId.` | Tell the tool which file you mean |
