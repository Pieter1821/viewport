# Turn a design into code

Point an agent at a finished design and it can build the real thing in your own project, with the exact sizes, colours and spacing. It does not need permission to change the design for this.

## Connect it read-only

Run this in your project's folder, with the design you want to build:

```sh title="Claude Code"
claude mcp add viewport -- node /path/to/viewport/packages/cli/dist/viewport.js mcp --doc /path/to/design.viewport
```

Without `--write` the server offers only tools that look. For other tools, use the same command in [their settings](mcp-clients.md).

## Ask for a frame

The quickest way is the ready-made prompt `implement-frame`. It takes the id of a frame and the framework you use.

:::tabs client
== Claude Code
```txt
/mcp__viewport__implement-frame n_y9fneddt8u
```
== Any tool
```txt
Implement the frame "Home" from Viewport in React with TypeScript and CSS modules.
Look at a screenshot first, use the design tokens instead of raw values,
and keep my designer notes as comments.
```
:::

Do not know the id? Ask for the frame by name. The agent looks it up with `search_nodes`.

## What the agent reads

| Step | Tool | What comes back |
| --- | --- | --- |
| See the design | `get_screenshot` | A picture on desktop, tablet or phone, in light or dark |
| Get the structure | `get_document_tree` | Names, types, positions and sizes, a few levels at a time |
| Get the details | `inspect_subtree` | Box, auto layout, type, colours and CSS for a part and everything in it |
| Use your tokens | `get_design_tokens` | CSS variables, or JSON in the Design Tokens Community Group format |
| Get the icons | `export_svg` | SVG for one layer |

Auto layout comes across as flexbox, and a **Developer note** you left on a layer comes with it. See [Hand it to a developer](handoff.md).

## Keep the design system in your project

Ask for `generate_design_md`, or use the prompt `design-system-rules`. It writes a `DESIGN.md` from the tokens, text styles, colours, spacing and shadows in your design. Each value says whether it is a token, was measured, or is an interpretation you should confirm.

An agent that reads `DESIGN.md` before it writes new screens stays close to your style.

## Large designs

Answers are kept short, so that they do not fill the agent's memory. When something is left out, the answer says so and says where to look next. If an agent misses things, ask it to go one section at a time.
