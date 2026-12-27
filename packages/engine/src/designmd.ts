import { colorToHex, lineHeightPx, type Color, type ViewportDocument } from "./model";
import { flattenTokens, tokenCssValue, type FlatToken } from "./tokens";

/**
 * DESIGN.md generator.
 *
 * Output follows the open DESIGN.md draft format: YAML front matter for
 * tokens, then "##" sections in a fixed order. Every value carries a
 * provenance label so agents know how far to trust it:
 *   token     - declared by the designer as a design token
 *   measured  - counted directly from the document (exact, but not intent)
 *   interpreted - a role Viewport assigned (for example "primary")
 */

export type Provenance = "token" | "measured" | "interpreted";

export interface DesignMdResult {
  markdown: string;
  provenance: Record<string, Provenance>;
  warnings: string[];
}

type Yaml = string | number | { [k: string]: Yaml };

function yamlScalar(v: string | number): string {
  if (typeof v === "number") return String(v);
  return /^[A-Za-z0-9 _.#-]+$/.test(v) && !/^(true|false|null|yes|no|\d)/i.test(v) ? (v.startsWith("#") ? `"${v}"` : v) : JSON.stringify(v);
}

function toYaml(obj: { [k: string]: Yaml }, indent = 0): string {
  const pad = "  ".repeat(indent);
  return Object.entries(obj)
    .map(([k, v]) => (typeof v === "object" ? `${pad}${k}:\n${toYaml(v, indent + 1)}` : `${pad}${k}: ${yamlScalar(v)}`))
    .join("\n");
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "value";

function relLuminance(c: Color): number {
  const ch = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
}
function saturation(c: Color): number {
  const max = Math.max(c.r, c.g, c.b);
  const min = Math.min(c.r, c.g, c.b);
  return max === 0 ? 0 : (max - min) / max;
}

export function contrastRatio(a: Color, b: Color): number {
  const [l1, l2] = [relLuminance(a), relLuminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

function counts<T>(items: T[], key: (t: T) => string): { key: string; item: T; count: number }[] {
  const m = new Map<string, { key: string; item: T; count: number }>();
  for (const it of items) {
    const k = key(it);
    const e = m.get(k);
    if (e) e.count++;
    else m.set(k, { key: k, item: it, count: 1 });
  }
  return [...m.values()].sort((a, b) => b.count - a.count);
}

const tokenName = (t: FlatToken, groupHint: RegExp) => slug(t.path.split(".").filter((p) => !groupHint.test(p)).join("-"));

export function generateDesignMd(doc: ViewportDocument): DesignMdResult {
  const provenance: Record<string, Provenance> = {};
  const warnings: string[] = [];
  const tokens = flattenTokens(doc.tokens);
  const nodes = Object.values(doc.nodes);

  // ---- Colours: declared tokens first, otherwise the measured palette.
  const colors: Record<string, string> = {};
  for (const t of tokens.filter((t) => t.type === "color")) {
    const css = tokenCssValue(t);
    if (!css) continue;
    const name = tokenName(t, /^colou?rs?$/i);
    colors[name] = css.toUpperCase();
    provenance[`colors.${name}`] = "token";
  }
  const solidFills = nodes.flatMap((n) =>
    n.type === "page" ? [] : n.fills.filter((p) => p.type === "solid" && p.visible !== false).map((p) => ({ color: (p as { color: Color }).color, text: n.type === "text" })),
  );
  const palette = counts(solidFills, (f) => colorToHex(f.color, false));
  if (!Object.keys(colors).length) {
    palette.slice(0, 8).forEach((p, i) => {
      const name = `color-${i + 1}`;
      colors[name] = p.key;
      provenance[`colors.${name}`] = "measured";
    });
  }
  if (!colors.primary) {
    // Interpreted role. Prefer a colour token named primary, then brand, then the
    // most used saturated (non-grey) colour, then the most used colour.
    const named = Object.keys(colors).find((k) => /primary/.test(k)) ?? Object.keys(colors).find((k) => /brand|accent/.test(k));
    const saturated = palette.find((p) => saturation(p.item.color) > 0.25 && relLuminance(p.item.color) > 0.03 && relLuminance(p.item.color) < 0.9);
    const value = named ? colors[named] : (saturated ?? palette[0])?.key;
    if (value) {
      colors.primary = value;
      provenance["colors.primary"] = "interpreted";
    } else warnings.push("No colours found; colors.primary is required by the format.");
  }

  // ---- Typography: tokens, else distinct text styles ranked by size.
  const typography: Record<string, Record<string, string | number>> = {};
  const typoTokens = tokens.filter((t) => t.type === "typography" && t.resolved && typeof t.resolved === "object");
  for (const t of typoTokens) {
    const v = t.resolved as Record<string, unknown>;
    const name = tokenName(t, /^typography$/i);
    typography[name] = Object.fromEntries(
      Object.entries(v).map(([k, val]) => [k, typeof val === "number" ? val : typeof val === "object" && val && "value" in val ? `${(val as { value: number }).value}${(val as { unit?: string }).unit ?? "px"}` : String(val)]),
    );
    provenance[`typography.${name}`] = "token";
  }
  const textNodes = nodes.filter((n) => n.type === "text" && n.textStyle);
  const styles = counts(textNodes, (n) => {
    const s = n.textStyle!;
    return `${s.fontFamily}|${s.fontSize}|${s.fontWeight}|${lineHeightPx(s)}`;
  }).sort((a, b) => b.item.textStyle!.fontSize - a.item.textStyle!.fontSize);
  if (!typoTokens.length) {
    const roles = ["display", "headline", "title", "body", "label", "caption"];
    styles.slice(0, roles.length).forEach((s, i) => {
      const st = s.item.textStyle!;
      const name = styles.length <= 2 ? (i === 0 ? "headline" : "body") : roles[Math.min(i, roles.length - 1)]!;
      typography[name] = { fontFamily: st.fontFamily, fontSize: `${st.fontSize}px`, fontWeight: st.fontWeight, lineHeight: `${lineHeightPx(st)}px` };
      provenance[`typography.${name}`] = "interpreted";
    });
  }

  // ---- Radius and spacing: tokens, else measured values.
  const rounded: Record<string, string> = {};
  for (const t of tokens.filter((t) => /radius|rounded/i.test(t.path))) {
    const css = tokenCssValue(t);
    if (!css) continue;
    const name = tokenName(t, /^(radius|radii|rounded)$/i);
    rounded[name] = css;
    provenance[`rounded.${name}`] = "token";
  }
  if (!Object.keys(rounded).length) {
    const radii = counts(
      nodes.filter((n) => typeof n.cornerRadius === "number" && n.cornerRadius > 0),
      (n) => String(n.cornerRadius),
    ).sort((a, b) => +a.key - +b.key);
    radii.slice(0, 6).forEach((r) => {
      rounded[`r${r.key}`] = `${r.key}px`;
      provenance[`rounded.r${r.key}`] = "measured";
    });
  }
  const spacing: Record<string, string> = {};
  for (const t of tokens.filter((t) => /spacing|space/i.test(t.path))) {
    const css = tokenCssValue(t);
    if (!css) continue;
    const name = tokenName(t, /^(spacing|space)$/i);
    spacing[name] = css;
    provenance[`spacing.${name}`] = "token";
  }
  const layoutFrames = nodes.filter((n) => n.layout);
  if (!Object.keys(spacing).length) {
    const vals = layoutFrames.flatMap((n) => [n.layout!.gap, n.layout!.padding.top, n.layout!.padding.right, n.layout!.padding.bottom, n.layout!.padding.left]).filter((v) => v > 0);
    counts(vals, String)
      .sort((a, b) => +a.key - +b.key)
      .slice(0, 8)
      .forEach((v) => {
        spacing[`s${v.key}`] = `${v.key}px`;
        provenance[`spacing.s${v.key}`] = "measured";
      });
  }

  // ---- Contrast check for text on its nearest filled ancestor.
  const fails: string[] = [];
  for (const n of textNodes) {
    const fg = n.fills.find((p) => p.type === "solid" && p.visible !== false) as { color: Color } | undefined;
    let cur = n.parentId ? doc.nodes[n.parentId] : undefined;
    let bg: Color | undefined;
    while (cur && !bg) {
      const f = cur.fills.find((p) => p.type === "solid" && p.visible !== false) as { color: Color } | undefined;
      if (f) bg = f.color;
      cur = cur.parentId ? doc.nodes[cur.parentId] : undefined;
    }
    if (fg && bg) {
      const ratio = contrastRatio(fg.color, bg);
      const large = n.textStyle!.fontSize >= 24 || (n.textStyle!.fontSize >= 18.66 && n.textStyle!.fontWeight >= 700);
      if (ratio < (large ? 3 : 4.5)) fails.push(`"${(n.characters ?? "").slice(0, 40)}" (${n.name}): ${ratio.toFixed(2)}:1 ${colorToHex(fg.color, false)} on ${colorToHex(bg, false)}`);
    }
  }

  // ---- Elevation (measured shadows).
  const shadows = counts(
    nodes.flatMap((n) => n.effects.filter((e) => e.type === "drop-shadow" && e.visible !== false)),
    (e) => (e.type === "drop-shadow" ? `${e.x} ${e.y} ${e.blur} ${e.spread} ${colorToHex(e.color)}` : ""),
  );

  const front: { [k: string]: Yaml } = { version: "alpha", name: doc.name, description: `Design system extracted from the Viewport document "${doc.name}".` };
  if (Object.keys(colors).length) front.colors = colors;
  if (Object.keys(typography).length) front.typography = typography;
  if (Object.keys(rounded).length) front.rounded = rounded;
  if (Object.keys(spacing).length) front.spacing = spacing;

  const label = (key: string) => {
    const p = provenance[key];
    return p === "token" ? "design token" : p === "measured" ? "measured from the document" : "role interpreted by Viewport";
  };
  const frames = nodes.filter((n) => n.type === "frame" && n.parentId && doc.nodes[n.parentId]?.type === "page");
  const widths = counts(frames, (f) => String(Math.round(f.width))).sort((a, b) => +b.key - +a.key);

  const md: string[] = [];
  md.push(`---\n${toYaml(front)}\n---\n`);
  md.push(`# ${doc.name}\n`);
  md.push(`## Overview\n`);
  md.push(
    `> Draft generated by Viewport from the document. Edit this paragraph to state the visual direction in your own words.\n\nThe document has ${frames.length} top-level frame${frames.length === 1 ? "" : "s"}, ${textNodes.length} text layer${textNodes.length === 1 ? "" : "s"} and ${tokens.length} design token${tokens.length === 1 ? "" : "s"}.\n`,
  );
  md.push(`## Colors\n`);
  for (const [name, hex] of Object.entries(colors)) {
    const used = palette.find((p) => p.key === hex.slice(0, 7).toUpperCase());
    md.push(`- **${name}**: \`${hex}\` (${label(`colors.${name}`)}${used ? `, used ${used.count} time${used.count === 1 ? "" : "s"}` : ""})`);
  }
  md.push("");
  if (Object.keys(typography).length) {
    md.push(`## Typography\n`);
    for (const [name, t] of Object.entries(typography)) {
      md.push(`- **${name}**: ${t.fontFamily ?? ""} ${t.fontSize ?? ""} / ${t.lineHeight ?? ""}, weight ${t.fontWeight ?? ""} (${label(`typography.${name}`)})`);
    }
    md.push("");
  }
  md.push(`## Layout\n`);
  if (widths.length) md.push(`- Frame widths in use: ${widths.map((w) => `${w.key}px (${w.count})`).join(", ")} (measured). Treat distinct widths as candidate breakpoints.`);
  if (layoutFrames.length) md.push(`- ${layoutFrames.length} auto layout container${layoutFrames.length === 1 ? "" : "s"}; spacing values listed in the front matter.`);
  if (!widths.length && !layoutFrames.length) md.push("- No frames yet.");
  md.push("");
  if (shadows.length) {
    md.push(`## Elevation & Depth\n`);
    for (const s of shadows.slice(0, 6)) md.push(`- Drop shadow \`${s.key}\` (x y blur spread colour), used ${s.count} time${s.count === 1 ? "" : "s"} (measured)`);
    md.push("");
  }
  if (Object.keys(rounded).length) {
    md.push(`## Shapes\n`);
    md.push(`- Corner radii: ${Object.values(rounded).join(", ")} (${Object.keys(rounded).map((k) => label(`rounded.${k}`)).filter((v, i, a) => a.indexOf(v) === i).join("; ")})\n`);
  }
  md.push(`## Do's and Don'ts\n`);
  md.push(`- Do use the named colours and type styles above instead of raw values.`);
  if (fails.length) {
    md.push(`- Don't ship these text and background pairs as they are; they fail WCAG AA contrast:`);
    for (const f of fails.slice(0, 10)) md.push(`  - ${f}`);
    warnings.push(`${fails.length} text layer(s) fail WCAG AA contrast.`);
  } else md.push(`- All text layers with a solid background pass WCAG AA contrast (measured).`);
  md.push("");

  return { markdown: md.join("\n"), provenance, warnings };
}
