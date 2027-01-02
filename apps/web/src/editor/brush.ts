/** What the brush draws with, remembered from one visit to the next. */
import { BRUSHES, MIRRORS, type BrushKind } from "@viewport/engine";

export interface BrushSettings {
  kind: BrushKind;
  color: string;
  /** Each brush remembers its own. */
  sizes: Record<BrushKind, number>;
  opacities: Record<BrushKind, number>;
  mirror: (typeof MIRRORS)[number];
}

const KEY = "viewport.brush";
const each = (of: "size" | "opacity") => Object.fromEntries(BRUSHES.map((b) => [b.kind, b[of]])) as Record<BrushKind, number>;
export function loadBrush(): BrushSettings {
  const fresh: BrushSettings = { kind: "ink", color: "#1A1A1F", sizes: each("size"), opacities: each("opacity"), mirror: 1 };
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<BrushSettings>;
    return {
      kind: BRUSHES.some((b) => b.kind === kept.kind && b.kind !== "eraser") ? kept.kind! : fresh.kind,
      color: /^#[0-9a-f]{6}$/i.test(kept.color ?? "") ? kept.color! : fresh.color,
      sizes: { ...fresh.sizes, ...kept.sizes },
      opacities: { ...fresh.opacities, ...kept.opacities },
      mirror: 1,
    };
  } catch {
    return fresh;
  }
}
export function keepBrush(b: BrushSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {} // Storage may be blocked: the choice lasts for this visit.
}
