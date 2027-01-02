import { FlipHorizontal2 } from "lucide-react";
import { writePath } from "@viewport/engine";
import { BRUSHES, MIRRORS, strokeOutline, type BrushKind } from "../editor/brush";
import type { Editor } from "../editor/editor";
import { useEditorState } from "../editor/hooks";

const COLOURS = ["#1A1A1F", "#FFFFFF", "#E5322D", "#FF6B1A", "#FFC21A", "#2FA84F", "#12A5A0", "#2456E6", "#8A3FD1", "#FF6FA8", "#8B5A2B", "#F2C9A1"];
const MIRROR_NAMES: Record<number, string> = { 1: "Off", 2: "Left and right", 4: "4 ways", 6: "6 ways", 8: "8 ways", 12: "12 ways" };
const MAX = 300;

/** A wave drawn with the brush itself, so that the button shows what it does. */
const MARKS = Object.fromEntries(BRUSHES.map(({ kind }) => {
  const samples = Array.from({ length: 30 }, (_, i) => ({ x: 7 + (i * 42) / 29, y: 14 + Math.sin((i / 29) * 6.2832) * 6, time: i * 16, pressure: 0.35 + Math.sin((i / 29) * 3.1416) * 0.6 }));
  const size = { pencil: 1.6, ink: 6, marker: 8, paint: 14, chalk: 11, spray: 20, fill: 1, eraser: 8 }[kind];
  return [kind, writePath(strokeOutline({ kind, size, samples, seed: 7, zoom: 2 }))];
})) as Record<BrushKind, string>;

export function BrushBar({ editor }: { editor: Editor }) {
  const { brush } = useEditorState(editor);
  const erasing = brush.kind === "eraser";
  const size = brush.sizes[brush.kind];
  return (
    <div className="brush-bar" role="group" aria-label="Brush">
      <div className="brushes" role="group" aria-label="Kind of brush">
        {BRUSHES.map((b) => (
          <button key={b.kind} className="brush" aria-pressed={brush.kind === b.kind} onClick={() => editor.setBrush({ kind: b.kind })}>
            <svg viewBox="0 0 56 28" aria-hidden="true" className={b.kind === "eraser" ? "rub" : ""}><path d={MARKS[b.kind]} /></svg>
            {b.label}
          </button>
        ))}
      </div>
      <div className="brush-row">
        {!erasing && (
          <div className="inks" role="group" aria-label="Colour">
            {COLOURS.map((c) => (
              <button key={c} className="ink" style={{ background: c }} aria-label={c} title={c} aria-pressed={brush.color.toUpperCase() === c} onClick={() => editor.setBrush({ color: c })} />
            ))}
            <label className="ink any" title="Any colour" style={{ background: COLOURS.includes(brush.color.toUpperCase()) ? undefined : brush.color }}>
              <input type="color" aria-label="Any colour" value={brush.color} onChange={(e) => editor.setBrush({ color: e.target.value })} />
            </label>
          </div>
        )}
        {brush.kind !== "fill" && (
          <label className="brush-slide">
            Size
            {/* Small sizes need the finest steps, so the slider is not even. */}
            <input type="range" min={0} max={100} value={Math.round(Math.sqrt((size - 1) / (MAX - 1)) * 100)} aria-valuetext={`${size}`} onChange={(e) => editor.setBrush({ sizes: { ...brush.sizes, [brush.kind]: Math.round(1 + (Number(e.target.value) / 100) ** 2 * (MAX - 1)) } })} />
            <output>{size}</output>
          </label>
        )}
        {!erasing && (
          <label className="brush-slide">
            Strength
            <input type="range" min={5} max={100} step={5} value={Math.round(brush.opacities[brush.kind] * 100)} onChange={(e) => editor.setBrush({ opacities: { ...brush.opacities, [brush.kind]: Number(e.target.value) / 100 } })} />
            <output>{Math.round(brush.opacities[brush.kind] * 100)}%</output>
          </label>
        )}
        <label className="brush-slide">
          <FlipHorizontal2 size={16} aria-hidden /> Mirror
          <select value={brush.mirror} onChange={(e) => editor.setBrush({ mirror: Number(e.target.value) as (typeof MIRRORS)[number] })}>
            {MIRRORS.map((m) => <option key={m} value={m}>{MIRROR_NAMES[m]}</option>)}
          </select>
        </label>
        <button className="text-btn" onClick={() => editor.set({ tool: "move" })}>Done</button>
      </div>
    </div>
  );
}
