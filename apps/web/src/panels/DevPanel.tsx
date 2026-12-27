import { useMemo, useState } from "react";
import { exportCssVariables, exportDtcgJson, exportSvg, generateDesignMd, inspectNode, worldBounds, type TextMeasurer } from "@viewport/engine";
import type { Editor } from "../editor/editor";
import { useRevision } from "../editor/hooks";
import { downloadBlob, safeName } from "../editor/files";
import { renderNodeToPng } from "../canvas/renderer";
import { CopyButton, Section, Segmented } from "./controls";

/**
 * Dev mode: everything a developer needs to build the selected layer,
 * free and without design controls in the way.
 */
export function DevPanel({ editor, measurer }: { editor: Editor; measurer: TextMeasurer }) {
  useRevision(editor);
  const sel = editor.state.selection.filter((id) => editor.doc.nodes[id]);
  const [format, setFormat] = useState<"css" | "tokens">("css");
  if (sel.length !== 1) return <DevOverview editor={editor} multi={sel.length > 1} />;
  const id = sel[0]!;
  const info = inspectNode(editor.doc, id);
  const n = editor.doc.nodes[id]!;

  const exportPng = async (scale: number) => {
    const blob = await renderNodeToPng(editor.doc, id, measurer, worldBounds(editor.doc, id), scale);
    downloadBlob(blob, `${safeName(n.name)}${scale === 1 ? "" : `@${scale}x`}.png`);
  };

  return (
    <div className="panel-scroll dev">
      <div className="breadcrumb" title={info.path.join(" / ")}>
        {info.path.slice(1).map((p, i, a) => (
          <span key={i} className={i === a.length - 1 ? "current" : ""}>
            {p}
          </span>
        ))}
      </div>

      {info.annotation && (
        <div className="annotation">
          <strong>Designer note</strong>
          <p>{info.annotation}</p>
        </div>
      )}

      <Section title="Box">
        <BoxModel info={info} />
        <dl className="facts">
          <dt>Size</dt>
          <dd>
            {info.box.width} × {info.box.height}
          </dd>
          <dt>Position</dt>
          <dd>
            {info.box.x}, {info.box.y}
            <span className="muted"> in parent</span>
          </dd>
          {info.box.rotation !== 0 && (
            <>
              <dt>Rotation</dt>
              <dd>{info.box.rotation}°</dd>
            </>
          )}
          <dt>Sizing</dt>
          <dd>
            {info.sizing.horizontal} / {info.sizing.vertical}
          </dd>
          {info.opacity < 1 && (
            <>
              <dt>Opacity</dt>
              <dd>{Math.round(info.opacity * 100)}%</dd>
            </>
          )}
          {info.cornerRadius !== 0 && (
            <>
              <dt>Radius</dt>
              <dd>{Array.isArray(info.cornerRadius) ? info.cornerRadius.join(" ") : info.cornerRadius}</dd>
            </>
          )}
        </dl>
        <p className="hint">Hover another layer on the canvas to measure the distance to it.</p>
      </Section>

      {info.layout && (
        <Section title="Auto layout">
          <dl className="facts">
            <dt>Direction</dt>
            <dd>{info.layout.direction}</dd>
            <dt>Gap</dt>
            <dd>{info.layout.primaryAlign === "space-between" ? "auto (space between)" : info.layout.gap}</dd>
            <dt>Padding</dt>
            <dd>
              {info.layout.padding.top} {info.layout.padding.right} {info.layout.padding.bottom} {info.layout.padding.left}
            </dd>
            <dt>Distribute</dt>
            <dd>{info.layout.primaryAlign}</dd>
            <dt>Align</dt>
            <dd>{info.layout.counterAlign}</dd>
          </dl>
        </Section>
      )}

      {info.typography && (
        <Section title="Typography">
          <div className="type-sample" style={{ fontFamily: `"${info.typography.fontFamily}", "Segoe UI Variable", "Segoe UI", system-ui, sans-serif`, fontWeight: info.typography.fontWeight }}>
            Ag
          </div>
          <dl className="facts">
            <dt>Font</dt>
            <dd>{info.typography.fontFamily}</dd>
            <dt>Weight</dt>
            <dd>{info.typography.fontWeight}</dd>
            <dt>Size</dt>
            <dd>{info.typography.fontSize}px</dd>
            <dt>Line height</dt>
            <dd>{info.typography.lineHeight}px</dd>
            {info.typography.letterSpacing !== 0 && (
              <>
                <dt>Letter spacing</dt>
                <dd>{info.typography.letterSpacing}px</dd>
              </>
            )}
            <dt>Align</dt>
            <dd>{info.typography.textAlign}</dd>
          </dl>
          <div className="code-head">
            <span>Content</span>
            <CopyButton text={info.typography.characters} />
          </div>
          <pre className="content-box">{info.typography.characters}</pre>
        </Section>
      )}

      {(info.fills.length > 0 || info.strokes.length > 0 || info.effects.length > 0) && (
        <Section title="Colours and effects">
          <ul className="swatch-list">
            {n.fills.map((p, i) =>
              p.type === "solid" && p.visible !== false ? (
                <li key={`f${i}`}>
                  <span className="swatch small" style={{ background: `rgba(${p.color.r * 255},${p.color.g * 255},${p.color.b * 255},${p.color.a})` }} />
                  <span className="mono">{info.fills[i]?.split(" ")[0]}</span>
                  {p.token && <span className="token-chip">{p.token}</span>}
                  <CopyButton text={info.fills[i]?.split(" ")[0] ?? ""} />
                </li>
              ) : null,
            )}
            {info.strokes.map((s, i) => (
              <li key={`s${i}`}>
                <span className="muted">Stroke</span> <span className="mono">{s}</span>
              </li>
            ))}
            {info.effects.map((e, i) => (
              <li key={`e${i}`}>
                <span className="mono">{e}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Code">
        <div className="code-head">
          <Segmented
            label="Code format"
            value={format}
            options={[
              { value: "css", label: "CSS" },
              { value: "tokens", label: "Tokens used" },
            ]}
            onChange={setFormat}
          />
          <CopyButton text={format === "css" ? info.css : info.tokens.join("\n")} />
        </div>
        <pre className="code">{format === "css" ? info.css : info.tokens.length ? info.tokens.map((t) => `${t}  →  var(--${t.replace(/\./g, "-")})`).join("\n") : "No design tokens on this layer."}</pre>
      </Section>

      <Section title="Export">
        <div className="export-row">
          <button className="text-btn" onClick={() => exportPng(1)}>
            PNG 1x
          </button>
          <button className="text-btn" onClick={() => exportPng(2)}>
            PNG 2x
          </button>
          <button className="text-btn" onClick={() => exportPng(3)}>
            PNG 3x
          </button>
          <button className="text-btn" onClick={() => downloadBlob(new Blob([exportSvg(editor.doc, id, { measurer })], { type: "image/svg+xml" }), `${safeName(n.name)}.svg`)}>
            SVG
          </button>
          <CopyButton text={exportSvg(editor.doc, id, { measurer })} label="Copy SVG" />
        </div>
      </Section>
    </div>
  );
}

function BoxModel({ info }: { info: ReturnType<typeof inspectNode> }) {
  const sp = info.spacing.toParent;
  const pad = info.layout?.padding;
  const v = (x: number | undefined) => (x === undefined ? "–" : String(Math.round(x * 100) / 100));
  return (
    <div className="box-model" aria-label="Box model">
      <div className="bm-outer">
        <span className="bm-label">to parent</span>
        <span className="bm-t">{v(sp?.top)}</span>
        <span className="bm-r">{v(sp?.right)}</span>
        <span className="bm-b">{v(sp?.bottom)}</span>
        <span className="bm-l">{v(sp?.left)}</span>
        <div className="bm-pad">
          <span className="bm-label">padding</span>
          <span className="bm-t">{v(pad?.top)}</span>
          <span className="bm-r">{v(pad?.right)}</span>
          <span className="bm-b">{v(pad?.bottom)}</span>
          <span className="bm-l">{v(pad?.left)}</span>
          <div className="bm-content">
            {v(info.box.width)} × {v(info.box.height)}
          </div>
        </div>
      </div>
    </div>
  );
}

function DevOverview({ editor, multi }: { editor: Editor; multi: boolean }) {
  const [tab, setTab] = useState<"css" | "dtcg" | "md">("css");
  const css = useMemo(() => exportCssVariables(editor.doc.tokens), [editor.store.version]);
  const md = useMemo(() => (tab === "md" ? generateDesignMd(editor.doc as never) : null), [editor.store.version, tab]);
  const text = tab === "css" ? css : tab === "dtcg" ? exportDtcgJson(editor.doc.tokens) : (md?.markdown ?? "");
  return (
    <div className="panel-scroll dev">
      <p className="hint pad">{multi ? "Select a single layer to inspect it." : "Select a layer to inspect it. Everything in Dev mode is free."}</p>
      <Section title="Design system">
        <div className="code-head">
          <Segmented
            label="Export format"
            value={tab}
            options={[
              { value: "css", label: "CSS vars" },
              { value: "dtcg", label: "Tokens JSON" },
              { value: "md", label: "DESIGN.md" },
            ]}
            onChange={setTab}
          />
          <CopyButton text={text} />
        </div>
        {md && md.warnings.length > 0 && <p className="warn">{md.warnings.join(" ")}</p>}
        <pre className="code tall">{text}</pre>
        <button
          className="text-btn"
          onClick={() => downloadBlob(new Blob([text], { type: "text/plain" }), tab === "css" ? "tokens.css" : tab === "dtcg" ? "tokens.json" : "DESIGN.md")}
        >
          Download
        </button>
      </Section>
    </div>
  );
}
