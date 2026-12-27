/**
 * The whole Lucide set, shipped with the app so it works offline. It is loaded
 * the first time the Icons tab is opened.
 */
import type { AssetCredit, IconArt } from "@viewport/engine";

type Nodes = [tag: string, attrs: Record<string, string>][];
export interface LucideSet {
  names: string[];
  search: (query: string) => string[];
  art: (name: string) => IconArt | null;
}

const esc = (s: string) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

let loading: Promise<LucideSet> | null = null;

export function loadLucide(): Promise<LucideSet> {
  return (loading ??= Promise.all([import("lucide-static/icon-nodes.json"), import("lucide-static/tags.json")]).then(([n, t]) => {
    const nodes = n.default as unknown as Record<string, Nodes>;
    const tags = t.default as unknown as Record<string, string[]>;
    const names = Object.keys(nodes).sort();
    return {
      names,
      /** Names that start with the word first, then names containing it, then icons tagged with it. */
      search(query: string) {
        const words = query.toLowerCase().trim().split(/\s+/);
        const score = (name: string) => {
          if (words.every((w) => name.startsWith(w))) return 0;
          if (words.every((w) => name.includes(w))) return 1;
          return words.every((w) => name.includes(w) || tags[name]?.some((tag) => tag.includes(w))) ? 2 : 3;
        };
        return names.map((name) => [score(name), name] as const).filter(([s]) => s < 3).sort((a, b) => a[0] - b[0]).map(([, name]) => name);
      },
      art(name: string) {
        const shape = nodes[name];
        if (!shape) return null;
        const body = shape.map(([tag, attrs]) => `<${tag}${Object.entries(attrs).map(([k, v]) => ` ${k}="${esc(v)}"`).join("")}/>`).join("");
        return { body: `<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">${body}</g>`, width: 24, height: 24 };
      },
    };
  }));
}

export const lucideCredit = (name: string): AssetCredit => ({ source: "Lucide", name, author: "Lucide Contributors", license: "ISC", licenseUrl: "https://lucide.dev/license" });
