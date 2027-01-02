import { Brush, Circle, Frame, Hand, MousePointer2, PenTool, Redo2, Square, Type, Undo2, type LucideIcon, Menu, SlidersHorizontal, X } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { buildPrototype, exportSvg, hasDarkMode, startScreen, worldBounds, type ViewportDocument, buildReviewPage, buildSampleDocument, buildShowcase, publishDocument, buildStressDocument, publishFiles, buildTemplate, createDocument, DocumentStore, type TextMeasurer } from "@viewport/engine";
import { Editor, type Tool } from "./editor/editor";
import { useEditorState, useRevision } from "./editor/hooks";
import { downloadBlob, safeName, requestPersistentStorage } from "./editor/files";
import { lastDesign, newSlot, type Slot } from "./editor/designs";
import { useDocumentSession } from "./editor/useDocumentSession";
import { useShortcuts } from "./editor/useShortcuts";
import { zip } from "./editor/zip";
import { Canvas } from "./canvas/Canvas";
import { createCanvasMeasurer } from "./canvas/renderer";
import { PublishDialog } from "./panels/PublishDialog";
import { LayersPanel } from "./panels/Layers";
import { DrawPanel } from "./panels/DrawPanel";
import { DesignPanel } from "./panels/DesignPanel";
import { loadFont, withFonts } from "./fonts";
import { Designs } from "./panels/Designs";
import { DevPanel } from "./panels/DevPanel";
import { Licences } from "./panels/Licences";
import { Player } from "./panels/Player";
import { ProtoPanel } from "./panels/ProtoPanel";
import { TopMenu } from "./panels/TopMenu";
import { renderNodeToPng } from "./canvas/renderer";
import { Logo } from "./brand/Logo";
import { AddPanel, DRAG_TYPE } from "./panels/AddPanel";
import { QuickBar } from "./panels/QuickBar";
import { StartScreen } from "./panels/StartScreen";
import { slotAt } from "./editor/parts";
import { keysFor, loadOverrides, saveOverrides, showCombo, type ActionId, type Overrides } from "./editor/shortcuts";
import { sketchOps, takeSketch } from "./editor/sketch";
import { BrushBar } from "./panels/BrushBar";
import { RecipeBar, Reference } from "./panels/RecipeBar";
import { RecipePlayer, RECIPES, type RecipeKey } from "./editor/recipe";
import { Assistant } from "./editor/assistant";
import { AssistantChip, AssistantDialog, AssistantQuestion } from "./panels/AssistantDialog";
import { Shortcuts } from "./panels/Shortcuts";

const TOOLS: { tool: Tool; label: string; icon: LucideIcon }[] = [
  { tool: "move", label: "Move", icon: MousePointer2 },
  { tool: "frame", label: "Frame", icon: Frame },
  { tool: "rectangle", label: "Rectangle", icon: Square },
  { tool: "ellipse", label: "Ellipse", icon: Circle },
  { tool: "text", label: "Text", icon: Type },
  { tool: "pen", label: "Pen", icon: PenTool },
  { tool: "brush", label: "Brush", icon: Brush },
  { tool: "hand", label: "Hand", icon: Hand },
];
/** A toolbar for each workspace. A phone has no tabs, so its Website toolbar keeps the brush as the way in. */
const DRAW_TOOLS: readonly Tool[] = ["move", "brush", "pen", "rectangle", "ellipse", "hand"];

/** One for the page: it outlives the designs that are opened in it. */
const assistant = new Assistant();
// The address an assistant opened holds a secret, so it leaves the address bar before anything else happens.
const invited = assistant.offer(location.hash);
if (invited) history.replaceState(null, "", location.pathname + location.search);

export function App() {
  const measurer = useMemo<TextMeasurer>(() => createCanvasMeasurer(), []);
  const [editor, setEditor] = useState<Editor | null>(null);
  /** Where the first design is kept; null for a benchmark, which is not kept. */
  const first = useRef<Slot | null>(null);
  const [starting, setStarting] = useState<Starting>(false);
  /** A picture asked for in the address, drawn as soon as there is somewhere to draw it. */
  const asked = useRef<RecipeKey | null>(null);

  useEffect(() => {
    let gone = false;
    requestPersistentStorage();
    const params = new URLSearchParams(location.search);
    // New designs are set in Inter, so its widths are known before anything is measured. A slow connection is not waited for.
    const inter = loadFont("Inter").catch(() => undefined);
    Promise.all([lastDesign(), Promise.race([inter, new Promise((r) => setTimeout(r, 2000))])]).then(([last]) => {
      // Started again meanwhile, as happens while developing: only the last start counts.
      if (gone) return;
      // ?stress=100x100 opens a generated benchmark document (frames x layers per frame).
      const stress = params.get("stress")?.match(/^(\d{1,4})x(\d{1,4})$/);
      const doc = stress ? buildStressDocument(+stress[1]!, +stress[2]!) : params.has("new") ? createDocument(params.get("name")?.trim().slice(0, 80) || "Untitled") : last?.doc ?? (params.has("start") ? buildSampleDocument(measurer) : buildTemplate("blank", measurer));
      first.current = stress ? null : (!params.has("new") && last?.slot) || newSlot();
      // Reloading comes back to the new design rather than making another.
      if (params.has("new")) history.replaceState(null, "", location.pathname);
      // A picture asked for in the address makes this a drawing.
      if (params.has("new") && RECIPES.some((r) => r.key === params.get("draw"))) doc.purpose = "drawing";
      const made = new Editor(new DocumentStore(doc, measurer));
      // Begun on the homepage: the drawing comes along, every stroke a layer.
      if (params.has("new") && RECIPES.some((r) => r.key === params.get("draw"))) asked.current = params.get("draw") as RecipeKey;
      const sketch = params.has("new") && params.has("sketch") && takeSketch();
      if (sketch) made.set({ drawing: true });
      if (sketch) made.transact("Bring the drawing", sketchOps(sketch, made.state.pageId));
      setEditor(made);
      // A first visit opens on a blank card. /app/?start offers the templates straight away.
      setStarting(!last && !stress && params.has("start") && "first");
    });
    return () => void (gone = true);
  }, [measurer]);

  if (!editor) return <div className="boot" aria-busy="true" />;
  return <Workspace asked={asked} firstSlot={first.current} editor={editor} measurer={measurer} replaceEditor={setEditor} starting={starting} setStarting={setStarting} />;
}

/** The start screen: closed, shown on a first visit, or opened with New. */
type Starting = false | "first" | "new";

type RenderStatsView = { drawn: number; culled: number; ms: number };
/** Render stats arrive every frame; only this label re-renders, at most 4 times a second. */
function createStatsStore() {
  let value: RenderStatsView = { drawn: 0, culled: 0, ms: 0 };
  let last = 0;
  const listeners = new Set<() => void>();
  return {
    push(v: RenderStatsView) {
      const now = performance.now();
      if (now - last < 250) return;
      last = now;
      value = v;
      for (const fn of listeners) fn();
    },
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    get: () => value,
  };
}
function StatsLabel({ store }: { store: ReturnType<typeof createStatsStore> }) {
  const stats = useSyncExternalStore(store.subscribe, store.get);
  // For working on Viewport itself: it means nothing to somebody designing.
  if (!import.meta.env.DEV) return null;
  return (
    <span title="Layers drawn / skipped because they are off screen or too small, and time for the last frame">
      {stats.drawn} drawn · {stats.culled} culled · {stats.ms.toFixed(1)} ms
    </span>
  );
}

/** The top of the first screen, for the list of designs. */
async function smallPicture(doc: ViewportDocument, measurer: TextMeasurer): Promise<Blob | null> {
  const screen = startScreen(doc, doc.pageIds[0]!);
  if (!screen) return null;
  const box = worldBounds(doc, screen.id);
  return renderNodeToPng(doc, screen.id, measurer, { ...box, height: Math.min(box.height, box.width * 0.625) }, 400 / box.width);
}

/** The project's name, renamed where it stands. */
function ProjectName({ editor }: { editor: Editor }) {
  const [draft, setDraft] = useState<string | null>(null);
  const name = draft ?? editor.doc.name;
  const commit = () => {
    const next = draft?.trim();
    setDraft(null);
    if (next && next !== editor.doc.name) editor.transact("Rename project", [{ op: "renameDocument", name: next }]);
  };
  return (
    <input
      className="project-name"
      aria-label="Project name"
      title="Click to rename"
      value={name}
      size={Math.max(4, Math.min(28, name.length))}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}

function ZoomLabel({ editor }: { editor: Editor }) {
  const st = useEditorState(editor);
  return <>{Math.round(st.camera.zoom * 100)}%</>;
}

function Workspace({ asked, firstSlot, editor, measurer, replaceEditor, starting, setStarting }: { asked: { current: RecipeKey | null }; firstSlot: Slot | null; editor: Editor; measurer: TextMeasurer; replaceEditor: (e: Editor) => void; starting: Starting; setStarting: (v: Starting) => void }) {
  const [dropping, setDropping] = useState(false);
  // Panels re-render on edits, selection, tool and mode; never on pan or zoom.
  useRevision(editor);
  const st = editor.state;
  const statsStore = useMemo(createStatsStore, []);
  const [error, setError] = useState<string | null>(null);
  const centerRef = useRef<HTMLElement>(null);
  const viewport = () => ({ w: centerRef.current?.clientWidth ?? 1200, h: centerRef.current?.clientHeight ?? 800 });
  const { saveState, fileName, save, open, openKept, startNew, designKey } = useDocumentSession({
    editor,
    measurer,
    firstSlot: useMemo(() => firstSlot ?? newSlot(), [firstSlot]),
    picture: (doc) => smallPicture(doc, measurer),
    replaceEditor,
    keep: starting !== "first" && !!firstSlot,
    onError: setError,
  });
  const [showDesigns, setShowDesigns] = useState(false);

  // Anything that fails on its way (clipboard, a picture, an export) is said out loud.
  useEffect(() => {
    const report = (e: PromiseRejectionEvent) => setError((e.reason as Error)?.message ?? String(e.reason));
    addEventListener("unhandledrejection", report);
    return () => removeEventListener("unhandledrejection", report);
  }, []);

  // Development builds expose the editor for end-to-end tests and debugging.
  useEffect(() => {
    if (import.meta.env.DEV) {
      (window as unknown as { __viewport: Editor }).__viewport = editor;
      import("@viewport/engine").then((engine) => ((window as unknown as { __viewportEngine: unknown }).__viewportEngine = engine));
    }
  }, [editor]);

  /** PNG or SVG of the selected layer, or of the first screen. */
  const exportArt = async (kind: "png" | "svg", id = editor.state.selection.length === 1 ? editor.state.selection[0] : startScreen(editor.doc, editor.state.pageId)?.id) => {
    if (!id) return setError("Add a frame or select a layer to export.");
    const name = safeName(editor.doc.nodes[id]!.name);
    try {
      const blob = kind === "svg" ? new Blob([exportSvg(editor.doc, id, { measurer })], { type: "image/svg+xml" }) : await renderNodeToPng(editor.doc as ViewportDocument, id, measurer, worldBounds(editor.doc, id), 2);
      downloadBlob(blob, `${name}.${kind}`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const startFrom = async (key: string) => {
    if (await startNew(buildTemplate(key, measurer))) setStarting(false);
  };

  /** The page point in the middle of the canvas, or under the pointer. */
  const pagePoint = (at?: { clientX: number; clientY: number }) => {
    const r = centerRef.current!.getBoundingClientRect();
    return editor.screenToPage(at ? at.clientX - r.left : r.width / 2, at ? at.clientY - r.top : r.height / 2);
  };
  const addImages = async (files: FileList, p = pagePoint()) => {
    try {
      for (const [n, file] of [...files].entries()) await editor.insertImage(file, { x: p.x + n * 24, y: p.y + n * 24 });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const onDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes(DRAG_TYPE) && !e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    setDropping(true);
    // Outline the frame that will receive the drop.
    const into = editor.containerAt(pagePoint(e));
    const hover = into === editor.state.pageId ? null : into;
    if (hover !== editor.state.hover) editor.set({ hover });
  };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDropping(false);
    editor.set({ hover: null });
    const key = e.dataTransfer.getData(DRAG_TYPE);
    if (key) {
      const [style, part] = key.split("/");
      if (style === "icon") void editor.addIcon(part!, pagePoint(e)).catch((err) => setError((err as Error).message));
      else if (style === "own") editor.placeCopy(part!, pagePoint(e));
      else editor.insert(part!, pagePoint(e), true, style);
    }
    else if (e.dataTransfer.files.length) {
      const at = pagePoint(e);
      const slot = e.dataTransfer.files.length === 1 ? slotAt(editor.doc, editor.state.pageId, at) : null;
      const file = e.dataTransfer.files[0]!;
      if (/\.glb$/i.test(file.name)) void editor.insertModel(file, at).catch((err) => setError((err as Error).message));
      else if (!slot) addImages(e.dataTransfer.files, at);
      else void ("logo" in slot ? editor.setLogo(file, at) : editor.fillSlot(slot.picture, file)).catch((err) => setError((err as Error).message));
    }
  };

  /** Build from the frames on the current page: preview it, or download it. */
  const publish = (kind: "preview" | "site" | "showcase" | "review") => {
    // A social post is published as the picture it is.
    if (kind === "site" && (editor.doc.purpose === "post" || editor.doc.purpose === "drawing")) return void exportArt("png", startScreen(editor.doc, st.pageId)?.id);
    try {
      const options = { measurer, pageId: st.pageId };
      const name = safeName(editor.doc.name);
      if (kind === "site") {
        // A website of several pages is handed over as one zip.
        const files = publishFiles(withFonts(editor.store.doc), options);
        if (files.length > 1) return downloadBlob(zip(files.map((f) => ({ name: f.name, text: f.html }))), `${name}.zip`);
      }
      const build = kind === "review" ? buildReviewPage : kind === "showcase" ? buildShowcase : publishDocument;
      const blob = new Blob([build(withFonts(editor.store.doc), options)], { type: "text/html" });
      if (kind !== "preview") return downloadBlob(blob, `${name}${kind === "review" ? " review" : kind === "showcase" ? " 3D" : ""}.html`);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const [player, setPlayer] = useState<RecipePlayer | null>(null);
  /** The design on screen now, for work that finishes later. */
  const live = useRef(editor);
  live.current = editor;
  const [showAssistant, setShowAssistant] = useState(invited);
  const drawing = useRef<RecipePlayer | null>(null);
  drawing.current = player;
  useEffect(() => {
    assistant.bind({
      editor,
      player: () => drawing.current,
      play: (recipe, key) => {
        drawing.current?.stop();
        const next = new RecipePlayer(editor, recipe, RECIPES.some((r) => r.key === key) ? `/recipes/${key}.jpg` : undefined);
        setPlayer((drawing.current = next));
        next.start(viewport());
        return next;
      },
    });
  }, [editor]);
  // Once it is let in, get out of the way of what it draws.
  useEffect(() => assistant.subscribe(() => {
    const { status } = assistant.state;
    if (status !== before.current && status === "connected" && before.current === "connecting") setShowAssistant(false);
    before.current = status;
  }), []);
  const before = useRef(assistant.state.status);
  const draw = useCallback(async (key: RecipeKey) => {
    const next = await RecipePlayer.load(editor, key);
    if (live.current !== editor) return;
    setPlayer((before) => (before?.stop(), next));
    next.start(viewport());
  }, [editor]);
  // It belongs to the design it was drawn in.
  useEffect(() => () => setPlayer((before) => (before?.stop(), null)), [editor]);
  useEffect(() => {
    const key = asked.current;
    asked.current = null;
    if (key) void draw(key).catch((e) => setError((e as Error).message));
  }, [asked, draw]);

  // A drawing opens with the brush in hand.
  useEffect(() => {
    if (!editor.state.drawing || asked.current || drawing.current) return;
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => editor.pickBrush(false, viewport())));
    return () => cancelAnimationFrame(frame);
  }, [asked, editor]);

  const [showLicences, setShowLicences] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const stopPlaying = useCallback(() => setPlaying(null), []);
  const prototype = (then: (html: string) => void) => {
    try {
      then(buildPrototype(withFonts(editor.store.doc), { measurer, pageId: st.pageId }));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const [showShortcuts, setShowShortcuts] = useState(false);
  const [overrides, setOverrides] = useState<Overrides>(loadOverrides);
  const changeShortcuts = useCallback((next: Overrides) => {
    saveOverrides(next);
    setOverrides(next);
  }, []);

  const [theme, setTheme] = useState(() => (localStorage.getItem("viewport.theme") === "light" ? "light" : "dark"));
  // Before paint, so the canvas reads the new colours when it redraws.
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("viewport.theme", theme);
    editor.set({});
  }, [theme, editor]);

  const showKeys = useCallback(() => setShowShortcuts(true), []);
  useShortcuts({ editor, overrides, blocked: showShortcuts || showLicences || sharing || !!starting || showDesigns || !!playing || showAssistant, viewport, open, save, showKeys });

  const nodeCount = Object.keys(editor.doc.nodes).length;
  const saveLabel = { saved: "Saved", unsaved: "Not saved to file", saving: "Saving", local: "Saved" }[saveState];
  const saveHint = { saved: `Saved to ${fileName}`, unsaved: `${fileName ?? "Your work"} has not been saved. Click to save.`, saving: "Saving your changes", local: "Kept in this browser. Use More, Save a copy, to keep a file." }[saveState];

  // On a phone the side panels are drawers, opened from the top bar.
  const [drawer, setDrawer] = useState<"left" | "right" | null>(null);
  // Adding something closes the drawer, so it can be seen.
  useEffect(() => setDrawer(null), [nodeCount]);
  // A sheet opening or closing changes the room there is, so the screen being worked on is framed again.
  useEffect(() => {
    if (window.innerWidth > 700) return;
    const frame = requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        let id = editor.state.selection[0] ?? editor.doc.nodes[editor.state.pageId]!.children[0];
        while (id && editor.doc.nodes[id]!.parentId !== editor.state.pageId) id = editor.doc.nodes[id]!.parentId ?? undefined;
        const { w, h } = viewport();
        if (id) editor.zoomToFit(w, h, [id]);
      }),
    );
    return () => cancelAnimationFrame(frame);
  }, [drawer, editor]);

  const drawingNow = st.mode === "design" && st.drawing;
  const toDraw = () => (editor.set({ mode: "design", drawing: true }), editor.pickBrush(false, viewport()));
  const toWebsite = () => editor.set({ mode: "design", drawing: false, tool: "move" });
  const menu = [
    { title: "Make", items: [{ label: "Draw", run: toDraw, hint: "B" }, { label: "Design a website", run: toWebsite }] },
    {
      title: "File",
      items: [
        { label: "New project", run: () => setStarting("new") },
        { label: "Your designs", run: () => setShowDesigns(true) },
        { label: "Open project…", run: open, hint: "Ctrl+O" },
        { label: "Save a copy…", run: () => save(true), hint: "Ctrl+Shift+S" },
        { label: "Export as PNG", run: () => void exportArt("png") },
        { label: "Export as SVG", run: () => void exportArt("svg") },
        { label: "Project settings", run: () => editor.set({ mode: "design", selection: [] }) },
      ],
    },
    { title: "Watch a drawing", items: RECIPES.map((r) => ({ label: r.name, run: () => void draw(r.key).catch((e) => setError((e as Error).message)) })) },
    { title: "Share", items: [{ label: "Preview website", run: () => publish("preview") }, { label: "Download files", run: () => publish("site") }, { label: "3D scroll showcase", run: () => publish("showcase") }] },
    {
      title: "View and help",
      items: [
        { label: theme === "light" ? "Dark appearance" : "Light appearance", run: () => setTheme(theme === "light" ? "dark" : "light") },
        { label: "Connect an assistant", run: () => setShowAssistant(true) },
        { label: "Docs", run: () => void window.open("/docs/", "_blank", "noopener") },
        { label: "Keyboard shortcuts", run: () => setShowShortcuts(true) },
        { label: "Third-party licences", run: () => setShowLicences(true) },
      ],
    },
  ];

  return (
    <div className={`app mode-${st.mode}${drawer ? ` show-${drawer}` : ""}`}>
      <header className="topbar">
        <button className="icon-btn phone-only" onClick={() => setDrawer(drawer === "left" ? null : "left")} aria-label="Add and layers" aria-expanded={drawer === "left"}>
          {drawer === "left" ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
        </button>
        <a className="brand" href="/" title="Viewport home">
          <Logo />
        </a>
        <ProjectName editor={editor} />
        {saveState === "unsaved" ? (
          <button className="save-state unsaved" onClick={() => save(false)} title={saveHint}>
            {saveLabel}
          </button>
        ) : (
          <span className={`save-state ${saveState}`} title={saveHint} role="status">
            {saveLabel}
          </span>
        )}
        <span className="grow" />
        <button className="icon-btn" onClick={() => editor.store.undo()} disabled={!editor.store.canUndo} title={`Undo ${editor.store.undoLabel ?? ""} (Ctrl+Z)`} aria-label="Undo">
          <Undo2 size={17} strokeWidth={1.8} aria-hidden />
        </button>
        <button className="icon-btn" onClick={() => editor.store.redo()} disabled={!editor.store.canRedo} title={`Redo ${editor.store.redoLabel ?? ""} (Ctrl+Shift+Z)`} aria-label="Redo">
          <Redo2 size={17} strokeWidth={1.8} aria-hidden />
        </button>
        <div className="mode-switch" role="tablist" aria-label="Workspace">
          <button role="tab" aria-selected={drawingNow} className={drawingNow ? "on" : ""} onClick={toDraw} title="Brushes, canvases and paintings (B)">
            Draw
          </button>
          <button role="tab" aria-selected={st.mode === "design" && !st.drawing} className={st.mode === "design" && !st.drawing ? "on" : ""} onClick={toWebsite} title="Ready-made parts, screens and layout">
            {editor.doc.purpose && editor.doc.purpose !== "drawing" ? "Design" : "Website"}
          </button>
          <button role="tab" aria-selected={st.mode === "dev"} className={st.mode === "dev" ? "on" : ""} onClick={() => editor.set({ mode: "dev", tool: "move", drawing: false })} title="Dev mode (Shift+D)">
            Dev
          </button>
          <button role="tab" aria-selected={st.mode === "prototype"} className={st.mode === "prototype" ? "on" : ""} onClick={() => editor.set({ mode: "prototype", tool: "move", drawing: false })} title="Link screens and click through them">
            Prototype
          </button>
        </div>
        <button className="text-btn desk-only" onClick={() => publish("preview")} title="Open it in a new tab, as others will see it">
          Preview
        </button>
        <button className="primary-btn" onClick={() => setSharing(true)} title="Put it online and get a link to send">
          Publish
        </button>
        <button className="icon-btn phone-only" onClick={() => setDrawer(drawer === "right" ? null : "right")} aria-label="Properties and screens" aria-expanded={drawer === "right"}>
          {drawer === "right" ? <X size={20} aria-hidden /> : <SlidersHorizontal size={18} aria-hidden />}
        </button>
        <TopMenu groups={menu} />
      </header>

      {sharing && <PublishDialog doc={editor.store.doc} pageId={st.pageId} onClose={() => setSharing(false)} />}
      {error && (
        <div className="toast" role="alert">
          {error}
          <button className="text-btn" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      <aside className="left">
        {drawingNow && <DrawPanel onDraw={(key) => void draw(key).catch((e) => setError((e as Error).message))} onAssistant={() => setShowAssistant(true)} />}
        {st.mode === "design" && !st.drawing && <AddPanel onIcon={(id) => void editor.addIcon(id, pagePoint()).catch((e) => setError((e as Error).message))} doc={editor.doc} onPlace={(id) => editor.placeCopy(id, pagePoint(), false)} onLogo={(file) => void editor.setLogo(file, pagePoint()).catch((e) => setError((e as Error).message))} measurer={measurer} onAdd={(key, style) => (editor.insert(key, pagePoint(), false, style), undefined)} onImage={(files) => addImages(files)} />}
        <LayersPanel editor={editor} />
      </aside>
      <main className={`center${dropping ? " dropping" : ""}`} ref={centerRef} onDragOver={onDragOver} onDragLeave={() => setDropping(false)} onDrop={onDrop}>
        <Canvas editor={editor} measurer={measurer} onStats={statsStore.push} />
        {!st.editingPath && <QuickBar editor={editor} onError={setError} />}
        {hasDarkMode(editor.store.doc) && (
          <div className="theme-preview" role="group" aria-label="Preview colours">
            <button className={st.dark ? "" : "on"} aria-pressed={!st.dark} onClick={() => editor.set({ dark: false })}>
              Light
            </button>
            <button className={st.dark ? "on" : ""} aria-pressed={st.dark} onClick={() => editor.set({ dark: true })}>
              Dark
            </button>
          </div>
        )}
        {player && <Reference editor={editor} player={player} />}
        {player ? <RecipeBar player={player} onClose={() => (player.stop(), setPlayer(null))} /> : st.tool === "brush" && st.mode === "design" && <BrushBar editor={editor} />}
        {(st.tool === "pen" || st.editingPath) && (
          <div className="state-banner tip" role="status">
            {st.tool === "pen" ? "Click to add points, and drag to curve. Click the first point to close the shape, or press Enter to end the line." : "Drag a point to move it. Double-click the line to add a point, or a point to curve it. Press Delete to remove one."}
            <button className="text-btn" onClick={() => editor.set(st.tool === "pen" ? { tool: "move" } : { editingPath: null })}>
              Done
            </button>
          </div>
        )}
        {st.editingState && (
          <div className="state-banner" role="status">
            Editing the <strong>{st.editingState.name}</strong> state. Changes apply to this state only.
            <button className="text-btn" onClick={() => editor.editState(st.editingState!.id)}>
              Done
            </button>
          </div>
        )}
        {st.mode === "design" && (
          <div className="tools" role="toolbar" aria-label="Tools">
            {TOOLS.filter((t) => !st.drawing || DRAW_TOOLS.includes(t.tool)).map((t) => (
              <button key={t.tool} className={`tool${t.tool === "brush" && !st.drawing ? " phone-only" : ""}${st.tool === t.tool ? " active" : ""}`} onClick={() => (t.tool === "brush" ? editor.pickBrush(false, viewport()) : editor.set({ tool: t.tool }))} title={`${t.label}${keysFor(t.tool as ActionId, overrides).map((k) => ` (${showCombo(k)})`).join("")}${t.tool === "hand" ? ", or hold Space" : ""}`} aria-label={t.label} aria-pressed={st.tool === t.tool}>
                <t.icon size={18} strokeWidth={1.7} aria-hidden />
              </button>
            ))}
          </div>
        )}
      </main>
      <aside className="right">{st.mode === "dev" ? (
          <DevPanel editor={editor} measurer={measurer} />
        ) : st.mode === "prototype" ? (
          <ProtoPanel editor={editor} onPlay={() => prototype(setPlaying)} onDownload={() => prototype((html) => downloadBlob(new Blob([html], { type: "text/html" }), `${safeName(editor.doc.name)} prototype.html`))} />
        ) : (
          <DesignPanel editor={editor} />
        )}</aside>

      <AssistantQuestion assistant={assistant} />
      {showAssistant && <AssistantDialog assistant={assistant} design={editor.doc.name} onClose={() => setShowAssistant(false)} />}
      {showLicences && <Licences doc={editor.doc} onClose={() => setShowLicences(false)} />}
      {playing && <Player html={playing} onClose={stopPlaying} />}
      {showShortcuts && <Shortcuts overrides={overrides} onChange={changeShortcuts} onClose={() => setShowShortcuts(false)} />}
      {showDesigns && (
        <Designs
          current={designKey()}
          onOpen={(key) => void openKept(key).then(() => setShowDesigns(false))}
          onNew={() => (setShowDesigns(false), setStarting("new"))}
          onError={(message) => (setShowDesigns(false), setError(message))}
          onClose={() => setShowDesigns(false)}
        />
      )}
      {starting && <StartScreen onPick={startFrom} onClose={() => setStarting(false)} />}

      <footer className="statusbar">
        <span>{st.selection.length ? `${st.selection.length} selected` : `${nodeCount} layers`}</span>
        <span className="grow" />
        <AssistantChip assistant={assistant} onOpen={() => setShowAssistant(true)} />
        <StatsLabel store={statsStore} />
        <button className="text-btn" onClick={() => editor.zoomToFit(viewport().w, viewport().h)} title="Zoom to fit (Shift+1)">
          <ZoomLabel editor={editor} />
        </button>
      </footer>
    </div>
  );
}
