import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

/** Set up a project folder so Claude Code and Codex can design in it. */

const WORKFLOW = `# Designing websites with Viewport

The \`viewport\` MCP server creates and edits the \`.viewport\` designs in this folder.

## Order of work
1. Ask what the site is for and who it is for, unless the brief says.
2. Decide an art direction before building: one idea taken from the subject, a type scale with two or
   three sizes that do the work, one ground colour, one ink, one accent.
3. create_document, then build each screen. Design the sections that carry the idea yourself with
   add_layers, a whole section in one call (add_layer is for one more layer); use ready-made
   components for ordinary parts (navigation, forms, footers) and restyle them.
4. Replace every placeholder word. Use only pictures you have the right to use (add_picture).
5. Look: get_screenshot of each screen with device "desktop", "tablet" and "phone". Judge the pictures,
   not the node tree. Fix what looks wrong.
6. check_quality until nothing is left to fix.
7. publish_site with the file "index", which web hosts serve first, and tell the person the file names.

To draw a picture, use draw_strokes in named layers from large brushes to small, or draw_recipe when list_recipes has it.
To work in front of the person, call open_editor and use the documentId "live".

## Rules
- Do not ship a page that looks like the template it started from.
- Each screen is its own page of the site; the first is the front page and the others take their file
  names from the screen names. Menu words that match a screen name link to it, or set linkTo.
- Toggles, tabs, dropdowns and accordions work when published. theme-switch adds dark mode.

## Limits to tell the person about
- On each page the largest words are the h1, other large words are subheadings,
  and layers named Navbar, Footer or "... section" become header, footer and section: name them so.
- A picture's layer name is its description for screen readers: name it for what it shows.
- Fields accept typing but nothing is sent anywhere. Say so if the site has a form.
- A design file that is open in the Viewport app must be opened again to show your changes. With open_editor they show at once.
`;

export function initAgentProject(dir: string, cli: string): { written: string[]; kept: string[] } {
  const root = resolve(dir);
  const args = [resolve(cli), "mcp", "--dir", root, "--write"];
  const toml = `[mcp_servers.viewport]\ncommand = "node"\nargs = [${args.map((a) => JSON.stringify(a)).join(", ")}]\n`;
  const files: Record<string, string> = {
    "AGENTS.md": WORKFLOW,
    "CLAUDE.md": "@AGENTS.md\n",
    ".mcp.json": `${JSON.stringify({ mcpServers: { viewport: { command: "node", args } } }, null, 2)}\n`,
    ".codex/config.toml": toml,
    ".grok/config.toml": toml,
    ".vscode/mcp.json": `${JSON.stringify({ servers: { viewport: { type: "stdio", command: "node", args } } }, null, 2)}\n`,
    ".claude/skills/viewport-website/SKILL.md": `---\nname: viewport-website\ndescription: Design, check and publish a website with Viewport. Use when asked to make or change a website in this folder.\n---\n\n${WORKFLOW}`,
  };
  const written: string[] = [];
  const kept: string[] = [];
  for (const [name, text] of Object.entries(files)) {
    const path = join(root, name);
    // Never write over what is already there.
    if (existsSync(path)) kept.push(name);
    else {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
      written.push(name);
    }
  }
  return { written, kept };
}
