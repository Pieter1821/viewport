/** What is in the docs and in which order. Each name is a file in pages/; its first heading is its label. */
export interface Category {
  label: string;
  open: boolean;
  /** A page of this set, or a way into another one. */
  pages: (string | { to: string; label: string })[];
}
export interface Sidebar {
  /** The name of this set in the top bar. */
  label: string;
  items: (string | Category)[];
}

export const SIDEBARS: Record<"docs" | "mcp" | "api", Sidebar> = {
  docs: {
    label: "Docs",
    items: [
      { label: "Getting started", open: true, pages: ["intro", "editing", "parts", "publish", "saving", { to: "mcp", label: "Design with an AI tool" }] },
      { label: "The editor", open: true, pages: ["layout", "styling", "pictures", "components", "shortcuts"] },
      {
        label: "Guides",
        open: true,
        pages: ["website", "responsive", "prototypes", "states", "animation", "dark-mode", "3d", "other-formats", "review", "handoff"],
      },
      { label: "Migration", open: false, pages: ["from-figma"] },
      { label: "Integrations", open: false, pages: [{ to: "mcp-clients", label: "Claude, Codex, VS Code, Grok" }, "hosting", "run-locally"] },
      "limits",
    ],
  },
  mcp: {
    label: "MCP",
    items: [
      { label: "Getting started", open: true, pages: ["mcp", "mcp-clients", "mcp-design"] },
      { label: "Guides", open: true, pages: ["mcp-code", "mcp-cloud", "mcp-safety"] },
      { label: "Reference", open: true, pages: ["mcp-tools", "mcp-options"] },
    ],
  },
  api: {
    label: "API",
    items: [{ label: "API reference", open: true, pages: ["command-line", { to: "mcp-tools", label: "MCP tools" }, "file-format", "link-service"] }],
  },
};

/** The page shown at /docs/ itself. */
export const HOME = "intro";

export const pagesOf = (sidebar: Sidebar): string[] => sidebar.items.flatMap((i) => (typeof i === "string" ? [i] : i.pages.filter((p) => typeof p === "string")));
