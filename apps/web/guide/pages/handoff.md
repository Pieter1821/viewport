# Hand it to a developer

Everything a developer needs is in the design. They can read it in the editor, get it as files, or let an AI tool read it.

## Dev mode

Press **Dev** at the top, or Shift+D, and select a layer.

![Dev mode, with the sizes and CSS of a selected layer on the right](/guide/dev.jpg)

| Section | What it shows |
| --- | --- |
| Box | Position, size and distance to its neighbours |
| Auto layout | Direction, gap and padding |
| Typography | Font, size, weight and line height |
| Colours and effects | Colours, with their tokens, and shadows |
| Code | CSS to copy, and the tokens it uses |
| Export | PNG at 1, 2 or 3 times the size, or SVG |

Point at another layer to see the distance to it.

## The design system

Select nothing in **Dev**. You can copy or download:

- **CSS vars**: the tokens as CSS variables
- **Tokens JSON**: the tokens in the format of the W3C Design Tokens Community Group
- **DESIGN.md**: a description of the style, for people and AI tools

## Leave a note

Select a layer in **Website** and write a **Developer note**, such as "Stays at the top while you scroll". Notes show in **Dev** and never on a published page.

## Let an AI tool build it

With the MCP server, tools such as Claude Code and Codex read the exact sizes, colours and CSS. See [Turn a design into code](mcp-code.md).

## From the command line

`viewport inspect`, `viewport tokens export` and `viewport export` give the same facts to scripts. See [Command line](command-line.md).
