import type { DesignToken, TokenGroup } from "./model";

/**
 * Design tokens in the W3C Design Tokens Community Group shape.
 * Aliases use the "{group.token}" syntax.
 */

export interface FlatToken {
  path: string;
  type: string;
  value: unknown;
  /** Value after following aliases. */
  resolved: unknown;
  description?: string;
  aliasOf?: string;
}

function isToken(v: unknown): v is DesignToken {
  return !!v && typeof v === "object" && "$value" in (v as object);
}

/** Flatten nested groups. Group-level $type is inherited by child tokens. */
export function flattenTokens(tokens: TokenGroup): FlatToken[] {
  const raw: Omit<FlatToken, "resolved">[] = [];
  const walk = (g: TokenGroup, prefix: string[], inheritedType?: string) => {
    const groupType = typeof g.$type === "string" ? g.$type : inheritedType;
    for (const [key, v] of Object.entries(g)) {
      if (key.startsWith("$") || v === undefined || typeof v === "string") continue;
      const path = [...prefix, key];
      if (isToken(v)) {
        const alias = typeof v.$value === "string" && /^\{[^}]+\}$/.test(v.$value) ? v.$value.slice(1, -1) : undefined;
        raw.push({ path: path.join("."), type: v.$type ?? groupType ?? "unknown", value: v.$value, description: v.$description, aliasOf: alias });
      } else walk(v as TokenGroup, path, groupType);
    }
  };
  walk(tokens, []);
  const byPath = new Map(raw.map((t) => [t.path, t]));
  const resolve = (t: Omit<FlatToken, "resolved">, seen = new Set<string>()): { value: unknown; type: string } => {
    if (!t.aliasOf) return { value: t.value, type: t.type };
    if (seen.has(t.path)) return { value: undefined, type: t.type };
    seen.add(t.path);
    const target = byPath.get(t.aliasOf);
    if (!target) return { value: undefined, type: t.type };
    const r = resolve(target, seen);
    return { value: r.value, type: t.type === "unknown" ? r.type : t.type };
  };
  return raw.map((t) => {
    const r = resolve(t);
    return { ...t, type: r.type, resolved: r.value };
  });
}

export function findToken(tokens: TokenGroup, path: string): FlatToken | undefined {
  return flattenTokens(tokens).find((t) => t.path === path);
}

/** "color.brand.primary" -> "--color-brand-primary" */
export function cssVarName(path: string): string {
  return "--" + path.replace(/[.\s/]+/g, "-").replace(/[^a-zA-Z0-9_-]/g, "").toLowerCase();
}

function dimension(v: unknown): string {
  if (typeof v === "number") return `${v}px`;
  if (v && typeof v === "object" && "value" in v) {
    const d = v as { value: number; unit?: string };
    return `${d.value}${d.unit ?? "px"}`;
  }
  return String(v);
}

function shadowCss(v: unknown): string {
  const list = Array.isArray(v) ? v : [v];
  return list
    .map((s) => {
      const o = s as Record<string, unknown>;
      return `${o.inset ? "inset " : ""}${dimension(o.offsetX ?? 0)} ${dimension(o.offsetY ?? 0)} ${dimension(o.blur ?? 0)} ${dimension(o.spread ?? 0)} ${o.color ?? "#000"}`;
    })
    .join(", ");
}

/** CSS value for a resolved token, or null if the type has no single CSS value. */
export function tokenCssValue(t: FlatToken): string | null {
  const v = t.resolved;
  if (v === undefined) return null;
  switch (t.type) {
    case "color":
      return typeof v === "string" ? v : v && typeof v === "object" && "hex" in v ? String((v as { hex: string }).hex) : null;
    case "dimension":
      return dimension(v);
    case "number":
    case "fontWeight":
      return String(v);
    case "fontFamily":
      return Array.isArray(v) ? v.map((f) => (/\s/.test(f) ? `"${f}"` : f)).join(", ") : String(v);
    case "duration":
      return typeof v === "number" ? `${v}ms` : dimension(v);
    case "shadow":
      return shadowCss(v);
    case "typography":
      return null;
    default:
      return typeof v === "string" || typeof v === "number" ? String(v) : null;
  }
}

/** CSS custom properties. Aliases become var() references so themes can override the source token. */
export function exportCssVariables(tokens: TokenGroup, selector = ":root"): string {
  const lines: string[] = [];
  for (const t of flattenTokens(tokens)) {
    if (t.type === "typography" && t.resolved && typeof t.resolved === "object") {
      const ty = t.resolved as Record<string, unknown>;
      for (const [k, v] of Object.entries(ty)) {
        const sub = { ...t, path: `${t.path}.${k}`, type: k === "fontFamily" ? "fontFamily" : k === "fontWeight" ? "fontWeight" : "dimension", resolved: v };
        const css = tokenCssValue(sub);
        if (css) lines.push(`  ${cssVarName(sub.path)}: ${css};`);
      }
      continue;
    }
    const css = t.aliasOf ? `var(${cssVarName(t.aliasOf)})` : tokenCssValue(t);
    if (css) lines.push(`  ${cssVarName(t.path)}: ${css};`);
  }
  return `${selector} {\n${lines.join("\n")}\n}\n`;
}

/** DTCG JSON (the stored form is already DTCG; this just serialises it). */
export function exportDtcgJson(tokens: TokenGroup): string {
  return JSON.stringify(tokens, null, 2) + "\n";
}

/** Set a token at a dotted path, creating groups as needed. Returns a new token tree. */
export function setToken(tokens: TokenGroup, path: string, token: DesignToken): TokenGroup {
  const next = structuredClone(tokens);
  const parts = path.split(".");
  let g: TokenGroup = next;
  for (const p of parts.slice(0, -1)) {
    const child = g[p];
    if (!child || typeof child !== "object" || isToken(child)) g[p] = {};
    g = g[p] as TokenGroup;
  }
  g[parts.at(-1)!] = token;
  return next;
}
