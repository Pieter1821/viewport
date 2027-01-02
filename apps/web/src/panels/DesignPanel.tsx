import { useState } from "react";
import { useRef } from "react";
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical } from "lucide-react";
import {
  flattenTokens,
  hexToColor,
  setToken,
  type AutoLayout,
  type Color,
  type Effect,
  type NodeId,
  type Op,
  type Paint,
  type Sizing,
  type ViewportNode,
} from "@viewport/engine";
import { hasOutline, type Combination, type Editor } from "../editor/editor";
import { useRevision } from "../editor/hooks";
import { BUNDLED_FONTS, bundledFont, readFont } from "../fonts";
import { CANVASES, PRESETS as SCREENS } from "../editor/editor";
import { DarkColours, DarkPicture } from "./DarkMode";
import { StatesSection } from "./States";
import { DEVICES } from "./devices";
import { copiesOf, copyOf } from "@viewport/engine";
import { ENTRANCES, isAnimated, LOOPS } from "@viewport/engine";
import { FLAT, STYLES, type Tilt } from "@viewport/engine";
import { SAMPLE_MODEL, type Scene } from "@viewport/engine";
import type { Asset } from "@viewport/engine";
import { componentOf } from "../editor/parts";
import { ColorField, IconButton, NumberField, Section, Segmented, Select } from "./controls";
import { WebsiteSections } from "./Website";

/** The shared value of a field across the selection, or null when mixed. */
function common<T>(nodes: ViewportNode[], get: (n: ViewportNode) => T): T | null {
  if (!nodes.length) return null;
  const first = get(nodes[0]!);
  return nodes.every((n) => JSON.stringify(get(n)) === JSON.stringify(first)) ? first : null;
}

let liveSeq = 0;
/** Live edits (scrubbing, colour dragging) merge into one undo step until committed. */
function useCommit(editor: Editor) {
  return (label: string, ids: NodeId[], patch: Partial<ViewportNode> | ((n: ViewportNode) => Partial<ViewportNode>), live?: boolean) => {
    const key = `panel-${label}-${liveSeq}`;
    editor.updateNodes(label, ids, patch, key);
    if (!live) {
      editor.store.breakMerge();
      liveSeq++;
    }
  };
}

const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900].map((w) => ({ value: String(w), label: { 100: "Thin", 200: "Extra Light", 300: "Light", 400: "Regular", 500: "Medium", 600: "Semibold", 700: "Bold", 800: "Extra Bold", 900: "Black" }[w]! }));
/** Fonts a computer may have. They are not part of a published page. */
const LOCAL_FONTS = ["Segoe UI", "Arial", "Georgia", "Roboto", "Helvetica Neue", "system-ui", "ui-monospace"];

export function DesignPanel({ editor }: { editor: Editor }) {
  useRevision(editor);
  const nodes = editor.selectedNodes();
  const commit = useCommit(editor);
  if (!nodes.length) return editor.state.drawing ? <DrawingPanel editor={editor} /> : <DocumentPanel editor={editor} />;
  const ids = nodes.map((n) => n.id);
  const single = nodes.length === 1 ? nodes[0]! : null;
  const parent = single?.parentId ? editor.doc.nodes[single.parentId] : undefined;
  const inFlow = !!parent?.layout && single?.positioning !== "absolute";
  const frames = nodes.filter((n) => n.type === "frame");
  const texts = nodes.filter((n) => n.type === "text");
  const shapes = nodes.filter((n) => n.type !== "group" && n.type !== "page");
  // Drawing has no use for what belongs to websites: phone versions, states, reuse, notes for developers.
  const web = !editor.state.drawing;

  return (
    <div className="panel-scroll">
      <div className="selection-head">
        <span className="sel-type">{single ? single.type : `${nodes.length} layers`}</span>
        {single && (
          <input
            className="sel-name"
            value={single.name}
            aria-label="Layer name"
            onChange={(e) => commit("Rename", ids, { name: e.target.value }, true)}
            onBlur={() => editor.store.breakMerge()}
          />
        )}
      </div>

      {!web ? null : editor.state.tool === "frame" && <NewScreenSection editor={editor} />}
      {web && single?.type === "frame" && editor.doc.nodes[single.parentId!]?.type === "page" && single.width > 600 && (
        <Section title="Phones and tablets">
          <div className="preset-grid">
            <button className="preset" onClick={() => editor.makeVersion(single.id, "phone")}>Make phone version</button>
            <button className="preset" onClick={() => editor.makeVersion(single.id, "tablet")}>Make tablet version</button>
          </div>
        </Section>
      )}
      {single?.type === "image" && <DarkPicture editor={editor} id={single.id} />}
      {nodes.filter(hasOutline).length > 0 && nodes.every(hasOutline) && <ShapeSection editor={editor} nodes={nodes} />}
      {web && single && <ComponentSection editor={editor} id={single.id} />}
      {(() => {
        const id = editor.state.editingState?.id ?? (single && editor.doc.nodes[single.parentId!]?.type !== "page" ? single.id : null);
        return web && id && <StatesSection editor={editor} id={id} />;
      })()}
      {single && editor.doc.assets[single.assetId ?? ""]?.icon && (
        <Section title="Icon">
          <label className="icon-colour">
            Colour
            <input type="color" value={editor.doc.assets[single.assetId!]!.icon!.color} onChange={(e) => editor.recolourIcon(single.id, e.target.value)} onBlur={() => editor.store.breakMerge()} />
          </label>
        </Section>
      )}
      {web && single && single.type !== "page" && <ReuseSection editor={editor} node={single} />}

      {web && single && parent?.layout && (
        <Section title="Placement">
          <div className="row">
            <Segmented
              label="Positioning"
              value={single.positioning ?? "auto"}
              options={[
                { value: "auto", label: "Lines up" },
                { value: "absolute", label: "Free" },
              ]}
              onChange={(v) => commit("Positioning", ids, { positioning: v })}
            />
          </div>
        </Section>
      )}

      <Section title="Position and size">
        {web && frames.length === nodes.length && <DevicePicker editor={editor} nodes={frames} />}
        {!inFlow && (
          <div className="align-row" role="group" aria-label="Align">
            {ALIGN.map(([edge, label, Glyph]) => (
              <button key={edge} onClick={() => editor.align(edge)} aria-label={label} title={ids.length > 1 ? `${label}, against each other` : `${label} in the frame`}>
                <Glyph size={15} strokeWidth={1.7} aria-hidden />
              </button>
            ))}
          </div>
        )}
        <div className="grid2">
          <NumberField label="X" value={inFlow ? null : common(nodes, (n) => n.x)} onChange={(v, live) => commit("Move", ids, { x: v }, live)} />
          <NumberField label="Y" value={inFlow ? null : common(nodes, (n) => n.y)} onChange={(v, live) => commit("Move", ids, { y: v }, live)} />
          <NumberField
            label="W"
            min={1}
            value={common(nodes, (n) => n.width)}
            onChange={(v, live) =>
              commit("Resize", ids, (n) => ({ width: v, ...(n.horizontalSizing === "hug" ? { horizontalSizing: "fixed" as const } : {}), ...(n.type === "text" && n.textAutoResize === "width-and-height" ? { textAutoResize: "height" as const } : {}) }), live)
            }
          />
          <NumberField
            label="H"
            min={1}
            value={common(nodes, (n) => n.height)}
            onChange={(v, live) => commit("Resize", ids, (n) => ({ height: v, ...(n.verticalSizing === "hug" ? { verticalSizing: "fixed" as const } : {}), ...(n.type === "text" ? { textAutoResize: "none" as const } : {}) }), live)}
          />
          <NumberField label="↻" value={common(nodes, (n) => n.rotation)} suffix="°" onChange={(v, live) => commit("Rotate", ids, { rotation: ((v % 360) + 360) % 360 }, live)} title="Rotation" />
        </div>
        {web && (frames.length > 0 || texts.length > 0 || inFlow) && (
          <div className="grid2">
            <Select<Sizing>
              label="Width"
              value={common(nodes, (n) => n.horizontalSizing ?? "fixed")}
              options={[{ value: "fixed", label: "Fixed" }, { value: "hug", label: "Hug" }, ...(inFlow ? [{ value: "fill" as const, label: "Fill" }] : [])]}
              onChange={(v) => commit("Sizing", ids, (n) => ({ horizontalSizing: v, ...(n.type === "text" ? { textAutoResize: v === "hug" ? ("width-and-height" as const) : ("height" as const) } : {}) }))}
            />
            <Select<Sizing>
              label="Height"
              value={common(nodes, (n) => n.verticalSizing ?? "fixed")}
              options={[{ value: "fixed", label: "Fixed" }, { value: "hug", label: "Hug" }, ...(inFlow ? [{ value: "fill" as const, label: "Fill" }] : [])]}
              onChange={(v) => commit("Sizing", ids, (n) => ({ verticalSizing: v, ...(n.type === "text" && v === "hug" && n.textAutoResize === "none" ? { textAutoResize: "height" as const } : {}) }))}
            />
          </div>
        )}
      </Section>

      {web && single?.type === "frame" && <AutoLayoutSection editor={editor} node={single} />}

      <Section title="Appearance">
        <div className="grid2">
          <NumberField label="Opacity" value={common(nodes, (n) => Math.round(n.opacity * 100))} min={0} max={100} suffix="%" onChange={(v, live) => commit("Opacity", ids, { opacity: v / 100 }, live)} />
          {shapes.some((n) => n.type !== "text" && n.type !== "ellipse") && (
            <NumberField label="Radius" value={common(nodes, (n) => (Array.isArray(n.cornerRadius) ? null : n.cornerRadius))} min={0} onChange={(v, live) => commit("Corner radius", ids, { cornerRadius: v }, live)} />
          )}
        </div>
        {frames.length > 0 && (
          <label className="check">
            <input type="checkbox" checked={common(frames, (n) => n.clipContent !== false) ?? true} onChange={(e) => commit("Clip content", frames.map((f) => f.id), { clipContent: e.target.checked })} />
            Clip content
          </label>
        )}
      </Section>

      {nodes.every((n) => n.type !== "page") && <AnimateSection editor={editor} nodes={nodes} />}
      {nodes.every((n) => n.type !== "page") && <TiltSection editor={editor} nodes={nodes} />}
      {web && single?.type === "frame" && <SceneSection editor={editor} node={single} />}
      {texts.length > 0 && <TextSection editor={editor} nodes={texts} />}
      {shapes.length > 0 && <FillSection editor={editor} nodes={shapes} />}
      {shapes.length > 0 && single && <StrokeSection editor={editor} node={single} />}
      {single && <EffectsSection editor={editor} node={single} />}

      {web && single && (
        <Section title="Developer note">
          <textarea
            className="note"
            placeholder="Notes for developers, shown in Dev mode and to agents."
            value={single.annotation ?? ""}
            onChange={(e) => commit("Annotation", ids, { annotation: e.target.value || undefined }, true)}
            onBlur={() => editor.store.breakMerge()}
          />
        </Section>
      )}
    </div>
  );
}

function AutoLayoutSection({ editor, node }: { editor: Editor; node: ViewportNode }) {
  const commit = useCommit(editor);
  const l = node.layout;
  const set = (patch: Partial<AutoLayout>, live?: boolean) => commit("Auto layout", [node.id], { layout: { ...l!, ...patch } }, live);
  return (
    <Section
      title="Arrange"
      actions={
        l ? (
          <IconButton label="Remove auto layout" onClick={() => commit("Remove auto layout", [node.id], { layout: undefined, horizontalSizing: "fixed", verticalSizing: "fixed" })}>
            −
          </IconButton>
        ) : (
          <IconButton label="Add auto layout (Shift+A)" onClick={() => editor.addAutoLayout()}>
            +
          </IconButton>
        )
      }
    >
      {l ? (
        <>
          <div className="row">
            <Segmented
              label="Direction"
              value={l.direction}
              options={[
                { value: "vertical", label: "Vertical", icon: "↓" },
                { value: "horizontal", label: "Horizontal", icon: "→" },
              ]}
              onChange={(v) => set({ direction: v })}
            />
            <NumberField label="Space" value={l.primaryAlign === "space-between" ? null : l.gap} min={0} onChange={(v, live) => set({ gap: v, primaryAlign: l.primaryAlign === "space-between" ? "start" : l.primaryAlign }, live)} />
          </div>
          <div className="grid2">
            <NumberField label="Sides" value={l.padding.left === l.padding.right ? l.padding.left : null} min={0} onChange={(v, live) => set({ padding: { ...l.padding, left: v, right: v } }, live)} />
            <NumberField label="Top" value={l.padding.top === l.padding.bottom ? l.padding.top : null} min={0} onChange={(v, live) => set({ padding: { ...l.padding, top: v, bottom: v } }, live)} />
          </div>
          <div className="grid2">
            <Select
              label="Distribute"
              value={l.primaryAlign}
              options={[
                { value: "start", label: "Start" },
                { value: "center", label: "Centre" },
                { value: "end", label: "End" },
                { value: "space-between", label: "Space between" },
              ]}
              onChange={(v) => set({ primaryAlign: v })}
            />
            <Select
              label="Align"
              value={l.counterAlign}
              options={[
                { value: "start", label: l.direction === "vertical" ? "Left" : "Top" },
                { value: "center", label: "Centre" },
                { value: "end", label: l.direction === "vertical" ? "Right" : "Bottom" },
              ]}
              onChange={(v) => set({ counterAlign: v })}
            />
          </div>
        </>
      ) : (
        <p className="hint">Line things up in a row or column, evenly spaced. Shift+A</p>
      )}
    </Section>
  );
}

/** The properties of a ready-made component: change them here instead of hunting for another one. */
function ComponentSection({ editor, id }: { editor: Editor; id: string }) {
  const found = componentOf(editor.doc, id);
  // A copy of your own component takes its variant from the original.
  if (!found || copyOf(editor.doc, id)) return null;
  const { item, meta } = found;
  return (
    <Section title={item.label}>
      {item.properties.map((p) => (
        <Select key={p.name} label={p.name} value={meta.variant[p.name] ?? p.values[0]!} options={p.values.map((v) => ({ value: v, label: v }))} onChange={(v) => editor.setVariant(id, { variant: { [p.name]: v } })} />
      ))}
      <Select label="Style" value={meta.style} options={STYLES.map((s) => ({ value: s.key, label: s.label }))} onChange={(style) => editor.setVariant(id, { style })} />
    </Section>
  );
}

/** Your own components: make one, place copies, and see how a copy relates to its original. */
function ReuseSection({ editor, node }: { editor: Editor; node: ViewportNode }) {
  const copy = copyOf(editor.doc, node.id);
  if (node.reusable) {
    const count = copiesOf(editor.doc, node.id).length;
    return (
      <Section title="Your component">
        <p className="hint">
          This is the original. {count} {count === 1 ? "copy follows" : "copies follow"} what you change here.
        </p>
        <button className="primary-btn wide" onClick={() => editor.placeCopy(node.id, { x: 0, y: 0 }, false)}>
          Place a copy
        </button>
        <button className="text-btn wide" onClick={() => editor.stopReusing(node.id)}>
          Stop reusing
        </button>
      </Section>
    );
  }
  if (copy)
    return (
      <Section title="Copy">
        <p className="hint">Follows “{copy.original.name}”. What you change here stays yours.</p>
        <button className="text-btn wide" onClick={() => editor.select([copy.original.id])}>
          Go to the original
        </button>
        <button className="text-btn wide" onClick={() => editor.resetCopy(copy.root.id)}>
          Reset to the original
        </button>
        <button className="text-btn wide" onClick={() => editor.detachCopy(copy.root.id)}>
          Detach
        </button>
      </Section>
    );
  return (
    <div className="section">
      <button className="text-btn wide" onClick={() => editor.makeReusable()} title="Save this so you can place it again. Changing it updates every copy.">
        Make reusable
      </button>
    </div>
  );
}

/** Make things move: pick how it arrives and what it keeps doing. It plays straight away. */
function AnimateSection({ editor, nodes }: { editor: Editor; nodes: ViewportNode[] }) {
  const ids = nodes.map((n) => n.id);
  const enter = common(nodes, (n) => n.animation?.enter ?? "");
  const loop = common(nodes, (n) => n.animation?.loop ?? "");
  const moving = nodes.some(isAnimated);
  const chips = <T extends string>(label: string, current: string | null, options: readonly { key: T; label: string }[], pick: (key: T | undefined) => void) => (
    <div className="presets" role="radiogroup" aria-label={label}>
      <span className="presets-label">{label}</span>
      {[{ key: "" as const, label: "None" }, ...options].map((o) => (
        <button key={o.key} role="radio" aria-checked={current === o.key} className={current === o.key ? "on" : ""} onClick={() => pick(o.key || undefined)}>
          {o.label}
        </button>
      ))}
    </div>
  );
  return (
    <Section title="Animate">
      {chips("Arrives", enter, ENTRANCES, (key) => editor.animate(ids, { enter: key }))}
      {chips("Keeps moving", loop, LOOPS, (key) => editor.animate(ids, { loop: key }))}
      {moving && (
        <>
          <div className="grid2">
            <NumberField label="Wait" suffix="ms" min={0} step={100} value={common(nodes, (n) => n.animation?.delay ?? 0)} onChange={(v, live) => editor.animate(ids, { delay: Math.max(0, v) }, live ? "animate-delay" : undefined)} title="How long after the screen appears" />
            <Select label="Speed" value={common(nodes, (n) => String(n.animation?.speed ?? 1))} options={[{ value: "0.5", label: "Slow" }, { value: "1", label: "Normal" }, { value: "2", label: "Fast" }]} onChange={(v) => editor.animate(ids, { speed: Number(v) })} />
          </div>
          <button className="primary-btn wide" onClick={() => editor.preview(ids)}>
            Play animation
          </button>
        </>
      )}
      {ids.length > 1 && <p className="hint">Picked together, they arrive one after another.</p>}
    </Section>
  );
}

/** Size frames to a real screen. */
function DevicePicker({ editor, nodes }: { editor: Editor; nodes: ViewportNode[] }) {
  const commit = useCommit(editor);
  const all = DEVICES.flatMap((g) => g.sizes);
  const current = common(nodes, (n) => all.find(([, w, h]) => w === n.width && h === n.height)?.[0] ?? "");
  return (
    <select
      className="device"
      aria-label="Device"
      value={current ?? ""}
      onChange={(e) => {
        const [, width, height] = all.find(([name]) => name === e.target.value)!;
        // A screen has its own height, so stop the frame fitting itself to what is inside.
        commit("Device size", nodes.map((n) => n.id), { width, height, horizontalSizing: "fixed", verticalSizing: "fixed" });
      }}
    >
      <option value="" disabled>
        Fit to a device…
      </option>
      {DEVICES.map((g) => (
        <optgroup key={g.group} label={g.group}>
          {g.sizes.map(([name, w, h]) => (
            <option key={name} value={name}>
              {name} · {w}×{h}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

/** WebGL behind a frame: a 3D model of your own, or a moving backdrop. */
function SceneSection({ editor, node }: { editor: Editor; node: ViewportNode }) {
  const picker = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");
  const scene = node.scene;
  const current = scene?.kind === "backdrop" ? scene.preset ?? "aurora" : scene?.kind ?? "";
  const colors = scene?.colors ?? ["#509DFC", "#B44CFF"];
  const choose = (key: string) => {
    setProblem("");
    if (!key) return editor.setScene(node.id, undefined);
    if (key === "model") return editor.setScene(node.id, { kind: "model", assetId: SAMPLE_MODEL, yaw: 35, pitch: 25, spin: true });
    editor.setScene(node.id, { kind: "backdrop", preset: key as Scene["preset"], colors });
  };
  const set = (patch: Partial<Scene>, live?: boolean) => {
    editor.setScene(node.id, { ...scene!, ...patch }, undefined, `scene-${node.id}-${Object.keys(patch)[0]}`);
    if (!live) editor.store.breakMerge();
  };
  return (
    <Section title="WebGL">
      <div className="presets" role="radiogroup" aria-label="WebGL">
        {[["", "None"], ["model", "3D model"], ["aurora", "Aurora"], ["waves", "Waves"], ["grid", "Grid"], ["orbs", "Orbs"]].map(([key, label]) => (
          <button key={key} role="radio" aria-checked={current === key} className={current === key ? "on" : ""} onClick={() => choose(key!)}>
            {label}
          </button>
        ))}
      </div>
      {scene?.kind === "backdrop" &&
        [0, 1].map((i) => (
          <label key={i} className="icon-colour">
            {i ? "Second colour" : "First colour"}
            <input type="color" value={colors[i]} onChange={(e) => set({ colors: (i ? [colors[0], e.target.value] : [e.target.value, colors[1]]) as [string, string] }, true)} onBlur={() => editor.store.breakMerge()} />
          </label>
        ))}
      {scene?.kind === "model" && (
        <>
          <button className="text-btn wide" onClick={() => picker.current!.click()}>
            Choose a .glb file
          </button>
          <input
            ref={picker}
            type="file"
            accept=".glb,model/gltf-binary"
            hidden
            aria-label="Model file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) editor.insertModel(file, { x: 0, y: 0 }, node.id).then(() => setProblem(""), (error: Error) => setProblem(error.message));
            }}
          />
          <div className="grid2">
            <NumberField label="Turn" suffix="°" value={scene.yaw ?? 0} onChange={(v, live) => set({ yaw: v }, live)} />
            <NumberField label="Tip" suffix="°" value={scene.pitch ?? 15} onChange={(v, live) => set({ pitch: Math.max(-80, Math.min(80, v)) }, live)} />
          </div>
          <label className="check">
            <input type="checkbox" checked={!!scene.spin} onChange={(e) => set({ spin: e.target.checked })} />
            Keeps turning
          </label>
        </>
      )}
      {problem && <p className="hint" role="alert">{problem}</p>}
      {scene && <p className="hint">Preview or publish to see it move. Visitors can drag a model to turn it.</p>}
    </Section>
  );
}

/** Turn a flat layer in space: tilt, turn, and how strong the perspective is. */
function TiltSection({ editor, nodes }: { editor: Editor; nodes: ViewportNode[] }) {
  const commit = useCommit(editor);
  const ids = nodes.map((n) => n.id);
  const value = (key: keyof Tilt) => common(nodes, (n) => (n.tilt ?? FLAT)[key]);
  const set = (patch: Partial<Tilt>, live?: boolean) =>
    commit("3D tilt", ids, (n) => {
      const tilt = { ...FLAT, ...n.tilt, ...patch };
      return { tilt: tilt.x || tilt.y ? tilt : undefined };
    }, live);
  const angle = (v: number) => Math.max(-75, Math.min(75, v));
  return (
    <Section title="3D">
      <div className="presets">
        {PRESETS.map(([label, x, y]) => (
          <button key={label} onClick={() => set({ x, y })}>
            {label}
          </button>
        ))}
      </div>
      <div className="grid2">
        <NumberField label="Tilt" suffix="°" value={value("x")} onChange={(v, live) => set({ x: angle(v) }, live)} title="Tip the top away or towards you. Drag the label to scrub." />
        <NumberField label="Turn" suffix="°" value={value("y")} onChange={(v, live) => set({ y: angle(v) }, live)} title="Swing left or right. Drag the label to scrub." />
        <NumberField label="Depth" min={200} step={50} value={value("perspective")} onChange={(v, live) => set({ perspective: Math.max(200, v) }, live)} title="Perspective: how far away you stand. Smaller is more dramatic." />
      </div>
    </Section>
  );
}

const PRESETS = [["Flat", 0, 0], ["Lean back", 25, 0], ["Turn left", 0, 28], ["Turn right", 0, -28], ["Showcase", 18, -22]] as const;

const ALIGN = [
  ["left", "Align left", AlignStartVertical],
  ["centre", "Align centre", AlignCenterVertical],
  ["right", "Align right", AlignEndVertical],
  ["top", "Align top", AlignStartHorizontal],
  ["middle", "Align middle", AlignCenterHorizontal],
  ["bottom", "Align bottom", AlignEndHorizontal],
] as const;

function TextSection({ editor, nodes }: { editor: Editor; nodes: ViewportNode[] }) {
  const commit = useCommit(editor);
  const ids = nodes.map((n) => n.id);
  const style = (patch: Partial<NonNullable<ViewportNode["textStyle"]>>, live?: boolean) => commit("Text style", ids, (n) => ({ textStyle: { ...n.textStyle!, ...patch, token: undefined } }), live);
  const s = (get: (t: NonNullable<ViewportNode["textStyle"]>) => unknown) => common(nodes, (n) => get(n.textStyle!));
  const picker = useRef<HTMLInputElement>(null);
  const family = s((t) => t.fontFamily) as string | null;
  const own = [...new Set(Object.values(editor.doc.assets).flatMap((a) => a.font?.family ?? []))];
  /** The font file goes into the design, so it also looks right in other programs that publish it. */
  const use = (asset: Asset) => {
    const ops: Op[] = ids.filter((id) => editor.doc.nodes[id]).map((id) => ({ op: "update", id, set: { textStyle: { ...editor.doc.nodes[id]!.textStyle!, fontFamily: asset.font!.family, token: undefined } } }));
    editor.transact("Font", [{ op: "putAsset", asset }, ...ops]);
  };
  const setFont = async (name: string) => {
    // Inter is added when a page is made: nearly every design uses it.
    const asset = own.includes(name) || name === "Inter" ? null : await bundledFont(name)?.catch(() => null);
    if (asset) use(asset);
    else style({ fontFamily: name });
  };
  return (
    <Section title="Text">
      {nodes.length === 1 && (
        <textarea className="note" value={nodes[0]!.characters ?? ""} aria-label="Text content" onChange={(e) => commit("Edit text", ids, { characters: e.target.value }, true)} onBlur={() => editor.store.breakMerge()} />
      )}
      <label className="select">
        <span className="field-label static">Font</span>
        <input list="font-list" className="font-input" value={(s((t) => t.fontFamily) as string) ?? ""} placeholder="Mixed" onChange={(e) => void setFont(e.target.value)} />
        <datalist id="font-list">
          {[...new Set([...own, ...BUNDLED_FONTS, ...LOCAL_FONTS])].map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
      </label>
      {family && <p className="hint">{own.includes(family) || BUNDLED_FONTS.includes(family) ? "Looks the same for every visitor." : "Visitors see this font only if their computer has it."}</p>}
      <button className="text-btn" onClick={() => picker.current!.click()}>
        Add a font file
      </button>
      <input
        ref={picker}
        type="file"
        accept=".woff2,.woff,.ttf,.otf"
        aria-label="Font file"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) use(await readFont(file));
        }}
      />
      <div className="grid2">
        <Select label="Weight" value={(s((t) => String(t.fontWeight)) as string) ?? null} options={WEIGHTS} onChange={(v) => style({ fontWeight: +v })} />
        <NumberField label="Size" value={s((t) => t.fontSize) as number | null} min={1} onChange={(v, live) => style({ fontSize: v }, live)} />
        <NumberField label="Line" value={s((t) => (t.lineHeight === "auto" ? Math.round(t.fontSize * 1.2 * 100) / 100 : t.lineHeight)) as number | null} min={1} onChange={(v, live) => style({ lineHeight: v }, live)} title="Line height (px)" />
        <NumberField label="Letter" value={s((t) => t.letterSpacing) as number | null} step={0.1} onChange={(v, live) => style({ letterSpacing: v }, live)} title="Letter spacing (px)" />
      </div>
      <Segmented
        label="Alignment"
        value={s((t) => t.textAlign) as "left" | "center" | "right" | null}
        options={[
          { value: "left", label: "Left", icon: "⟸" },
          { value: "center", label: "Centre", icon: "≡" },
          { value: "right", label: "Right", icon: "⟹" },
        ]}
        onChange={(v) => style({ textAlign: v })}
      />
      <Select
        label="Underline"
        value={(s((t) => t.underline ?? "none") as string) ?? null}
        options={[
          { value: "none", label: "None" },
          { value: "solid", label: "Solid" },
          { value: "dotted", label: "Dotted" },
          { value: "dashed", label: "Dashed" },
        ]}
        // Leaves the rest of the text style, and its token, as it was.
        onChange={(v) => commit("Underline", ids, (n) => ({ textStyle: { ...n.textStyle!, underline: v === "none" ? undefined : (v as "solid" | "dotted" | "dashed") } }))}
      />
    </Section>
  );
}

function colorTokens(editor: Editor) {
  return flattenTokens(editor.doc.tokens).filter((t) => t.type === "color" && typeof t.resolved === "string");
}

function FillSection({ editor, nodes }: { editor: Editor; nodes: ViewportNode[] }) {
  const commit = useCommit(editor);
  const ids = nodes.map((n) => n.id);
  const fills = common(nodes, (n) => n.fills);
  const tokens = colorTokens(editor);
  const setFill = (i: number, p: Paint, live?: boolean) => commit("Fill", ids, (n) => ({ fills: n.fills.map((f, j) => (j === i ? p : f)) }), live);
  return (
    <Section
      title="Fill"
      actions={
        <IconButton label="Add fill" onClick={() => commit("Add fill", ids, (n) => ({ fills: [...n.fills, { type: "solid", color: n.type === "text" ? { r: 0, g: 0, b: 0, a: 1 } : { r: 0.85, g: 0.85, b: 0.85, a: 1 } }] }))}>
          +
        </IconButton>
      }
    >
      {fills === null && <p className="hint">Mixed fills. Adding a fill replaces them all.</p>}
      {fills?.map((p, i) => (
        <div className="paint-row" key={i}>
          {p.type === "solid" ? (
            <>
              <ColorField color={p.color} token={p.token} onChange={(c, live) => setFill(i, { ...p, color: c, token: undefined }, live)} />
              {tokens.length > 0 && (
                <select
                  className="token-select"
                  value={p.token ?? ""}
                  title="Bind to colour token"
                  aria-label="Colour token"
                  onChange={(e) => {
                    const t = tokens.find((x) => x.path === e.target.value);
                    setFill(i, t ? { ...p, token: t.path, color: hexToColor(t.resolved as string) } : { ...p, token: undefined });
                  }}
                >
                  <option value="">No token</option>
                  {tokens.map((t) => (
                    <option key={t.path} value={t.path}>
                      {t.path}
                    </option>
                  ))}
                </select>
              )}
            </>
          ) : (
            <span className="hint">{p.type === "linear-gradient" ? `Linear gradient ${p.angle}°` : "Image fill"}</span>
          )}
          <IconButton label={p.visible === false ? "Show fill" : "Hide fill"} onClick={() => setFill(i, { ...p, visible: p.visible === false })}>
            {p.visible === false ? "◌" : "◉"}
          </IconButton>
          <IconButton label="Remove fill" onClick={() => commit("Remove fill", ids, (n) => ({ fills: n.fills.filter((_, j) => j !== i) }))}>
            −
          </IconButton>
        </div>
      ))}
    </Section>
  );
}

const COMBINE: [Combination, string, string][] = [
  ["union", "Join", "Make one shape of them"],
  ["subtract", "Cut out", "Cut the upper shapes out of the lowest one"],
  ["intersect", "Overlap", "Keep only where they overlap"],
  ["exclude", "Gap", "Leave a hole where they overlap"],
];

function ShapeSection({ editor, nodes }: { editor: Editor; nodes: ViewportNode[] }) {
  return (
    <Section title="Shape">
      <div className="preset-grid">
        {nodes.length === 1 ? (
          <button className="preset" onClick={() => editor.editPath(nodes[0]!.id)}>
            Edit points
          </button>
        ) : (
          COMBINE.map(([how, label, hint]) => (
            <button key={how} className="preset" title={hint} onClick={() => void editor.combine(how)}>
              {label}
            </button>
          ))
        )}
      </div>
    </Section>
  );
}

function StrokeSection({ editor, node }: { editor: Editor; node: ViewportNode }) {
  const commit = useCommit(editor);
  const s = node.strokes[0];
  if (node.type === "text") return null;
  return (
    <Section
      title="Stroke"
      actions={
        s ? (
          <IconButton label="Remove stroke" onClick={() => commit("Remove stroke", [node.id], { strokes: [] })}>
            −
          </IconButton>
        ) : (
          <IconButton label="Add stroke" onClick={() => commit("Add stroke", [node.id], { strokes: [{ paint: { type: "solid", color: { r: 0, g: 0, b: 0, a: 1 } }, width: 1, align: "inside" }] })}>
            +
          </IconButton>
        )
      }
    >
      {s && s.paint.type === "solid" && (
        <>
          <ColorField color={s.paint.color} onChange={(c, live) => commit("Stroke", [node.id], { strokes: [{ ...s, paint: { type: "solid", color: c } }] }, live)} />
          <div className="grid2">
            <NumberField label="Width" value={s.width} min={0} step={0.5} onChange={(v, live) => commit("Stroke width", [node.id], { strokes: [{ ...s, width: v }] }, live)} />
            {node.type !== "vector" && <Select
              label="Position"
              value={s.align}
              options={[
                { value: "inside", label: "Inside" },
                { value: "center", label: "Centre" },
                { value: "outside", label: "Outside" },
              ]}
              onChange={(v) => commit("Stroke align", [node.id], { strokes: [{ ...s, align: v }] })}
            />}
          </div>
        </>
      )}
    </Section>
  );
}

function EffectsSection({ editor, node }: { editor: Editor; node: ViewportNode }) {
  const commit = useCommit(editor);
  const set = (i: number, e: Effect, live?: boolean) => commit("Effect", [node.id], { effects: node.effects.map((x, j) => (j === i ? e : x)) }, live);
  return (
    <Section
      title="Effects"
      actions={
        <IconButton label="Add drop shadow" onClick={() => commit("Add shadow", [node.id], { effects: [...node.effects, { type: "drop-shadow", color: { r: 0, g: 0, b: 0, a: 0.15 }, x: 0, y: 4, blur: 12, spread: 0 }] })}>
          +
        </IconButton>
      }
    >
      {node.effects.map((e, i) => (
        <div key={i} className="effect">
          <div className="row">
            <Select
              label="Type"
              value={e.type}
              options={[
                { value: "drop-shadow", label: "Drop shadow" },
                { value: "inner-shadow", label: "Inner shadow" },
                { value: "layer-blur", label: "Layer blur" },
              ]}
              onChange={(t) => set(i, t === "layer-blur" ? { type: "layer-blur", radius: 4 } : { type: t, color: { r: 0, g: 0, b: 0, a: 0.15 }, x: 0, y: 4, blur: 12, spread: 0 })}
            />
            <IconButton label="Remove effect" onClick={() => commit("Remove effect", [node.id], { effects: node.effects.filter((_, j) => j !== i) })}>
              −
            </IconButton>
          </div>
          {e.type === "layer-blur" ? (
            <NumberField label="Blur" value={e.radius} min={0} onChange={(v, live) => set(i, { ...e, radius: v }, live)} />
          ) : (
            <>
              <div className="grid2">
                <NumberField label="X" value={e.x} onChange={(v, live) => set(i, { ...e, x: v }, live)} />
                <NumberField label="Y" value={e.y} onChange={(v, live) => set(i, { ...e, y: v }, live)} />
                <NumberField label="Blur" value={e.blur} min={0} onChange={(v, live) => set(i, { ...e, blur: v }, live)} />
                <NumberField label="Spread" value={e.spread} onChange={(v, live) => set(i, { ...e, spread: v }, live)} />
              </div>
              <ColorField color={e.color} onChange={(c: Color, live) => set(i, { ...e, color: c }, live)} />
            </>
          )}
        </div>
      ))}
    </Section>
  );
}

/** Nothing selected: document settings and colour tokens. */
function NewScreenSection({ editor }: { editor: Editor }) {
  return (
    <Section title="New screen or card">
      <div className="preset-grid">
        {SCREENS.map((p) => (
          <button key={p.id} className="preset" onClick={() => editor.addPreset(p.id)}>
            {p.label}
            <span>{p.height ? `${p.width}×${p.height}` : `${p.width} wide`}</span>
          </button>
        ))}
      </div>
    </Section>
  );
}

/** Nothing selected while drawing: canvases to draw on, and the name. */
function DrawingPanel({ editor }: { editor: Editor }) {
  return (
    <div className="panel-scroll">
      <Section title="New canvas">
        <div className="preset-grid">
          {CANVASES.map((c) => (
            <button key={c.id} className="preset" onClick={() => editor.addCanvas(c.id)}>
              {c.label}
              <span>{`${c.width}×${c.height}`}</span>
            </button>
          ))}
        </div>
      </Section>
      <Section title="Drawing">
        <label className="select">
          <span className="field-label static">Name</span>
          <input className="font-input" value={editor.doc.name} onChange={(e) => editor.transact("Rename document", [{ op: "renameDocument", name: e.target.value }], "doc-name")} onBlur={() => editor.store.breakMerge()} />
        </label>
        <p className="hint">Every stroke is a layer. Pick one with Move to change its colour, size or place.</p>
      </Section>
    </div>
  );
}

function DocumentPanel({ editor }: { editor: Editor }) {
  const tokens = colorTokens(editor);
  const updateToken = (path: string, hex: string) => {
    // Changing a token updates every fill bound to it, in one undo step.
    const ops: Op[] = [{ op: "setTokens", tokens: setToken(editor.doc.tokens, path, { $type: "color", $value: hex }) }];
    const color = hexToColor(hex);
    for (const n of Object.values(editor.doc.nodes)) {
      if (n.fills.some((p) => p.type === "solid" && p.token === path)) ops.push({ op: "update", id: n.id, set: { fills: n.fills.map((p) => (p.type === "solid" && p.token === path ? { ...p, color } : p)) } });
    }
    // Dragging in the colour picker is one change, not hundreds.
    editor.transact("Edit token", ops, `token-${path}`);
  };
  const addToken = () => {
    const name = prompt("Token name, for example color.brand.primary");
    if (!name || !/^[A-Za-z0-9_.-]+$/.test(name)) return;
    editor.transact("Add token", [{ op: "setTokens", tokens: setToken(editor.doc.tokens, name, { $type: "color", $value: "#4C8DFF" }) }]);
  };
  return (
    <div className="panel-scroll">
      <NewScreenSection editor={editor} />
      {!editor.doc.purpose && <WebsiteSections editor={editor} />}
      <DarkColours editor={editor} />
      <Section title="Document">
        <label className="select">
          <span className="field-label static">Name</span>
          <input className="font-input" value={editor.doc.name} onChange={(e) => editor.transact("Rename document", [{ op: "renameDocument", name: e.target.value }], "doc-name")} onBlur={() => editor.store.breakMerge()} />
        </label>
      </Section>
      <Section
        title="Colour tokens"
        actions={
          <IconButton label="Add colour token" onClick={addToken}>
            +
          </IconButton>
        }
      >
        {tokens.length === 0 && <p className="hint">Tokens name your colours so developers and agents get variables, not raw hex values.</p>}
        {tokens.map((t) => (
          <div key={t.path} className="token-row">
            <label className="swatch small" style={{ background: t.resolved as string }}>
              <input type="color" value={(t.resolved as string).slice(0, 7).toLowerCase()} aria-label={t.path} onChange={(e) => updateToken(t.path, e.target.value.toUpperCase())} onBlur={() => editor.store.breakMerge()} disabled={!!t.aliasOf} />
            </label>
            <span className="token-path">{t.path}</span>
            <span className="token-value">{t.aliasOf ? `→ ${t.aliasOf}` : (t.resolved as string)}</span>
          </div>
        ))}
      </Section>
      <p className="hint pad">Select a layer to edit it. Press F for a frame, R for a rectangle, T for text.</p>
    </div>
  );
}
