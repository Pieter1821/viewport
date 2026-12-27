import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { buildPrototype, buildReviewPage, buildSampleDocument, buildSite, buildStressDocument, buildTemplate, createDocument, DocumentStore, type TextMeasurer } from "@viewport/engine";
import { Editor, type Tool } from "./editor/editor";
import { useEditorState, useRevision } from "./editor/hooks";
import { downloadBlob, loadWorkingCopy, openDocumentFile, safeName, requestPersistentStorage, saveDocumentFile, saveWorkingCopy, supportsFileSystem } from "./editor/files";
import { Canvas, isTyping } from "./canvas/Canvas";
import { createCanvasMeasurer } from "./canvas/renderer";
import { LayersPanel } from "./panels/Layers";
import { DesignPanel } from "./panels/DesignPanel";
import { DevPanel } from "./panels/DevPanel";
import { Licences } from "./panels/Licences";
import { Player } from "./panels/Player";
import { ProtoPanel } from "./panels/ProtoPanel";
import { Logo } from "./brand/Logo";
import { Icon } from "./panels/Icon";
import { AddPanel, DRAG_TYPE } from "./panels/AddPanel";
import { QuickBar } from "./panels/QuickBar";
import { StartScreen } from "./panels/StartScreen";
import { slotAt } from "./editor/parts";
import { actionFor, comboOf, keysFor, loadOverrides, saveOverrides, showCombo, type ActionId, type Overrides } from "./editor/shortcuts";
import { Shortcuts } from "./panels/Shortcuts";

const TOOLS: { tool: Tool; label: string; icon: string }[] = [
  { tool: "move", label: "Move", icon: "M4 2l9 6-4 1 2 5-2 1-2-5-3 3z" },
  { tool: "frame", label: "Frame", icon: "M5 1v14M11 1v14M1 5h14M1 11h14" },
  { tool: "rectangle", label: "Rectangle", icon: "M2.5 3.5h11v9h-11z" },
  { tool: "ellipse", label: "Ellipse", icon: "M8 2.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11z" },
  { tool: "text", label: "Text", icon: "M3 3.5h10M8 3.5v10" },
  { tool: "hand", label: "Hand", icon: "M5 8V4a1 1 0 0 1 2 0v3V3a1 1 0 0 1 2 0v4V4a1 1 0 0 1 2 0v6c0 3-2 4.5-4 4.5S3.5 13 3 11L2 8.5a1 1 0 0 1 2-.5z" },
];

type FsHandle = Awaited<ReturnType<typeof saveDocumentFile>>;
type SaveState = "saved" | "unsaved" | "saving" | "local";

export function App() {
  const measurer = useMemo<TextMeasurer>(() => createCanvasMeasurer(), []);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [starting, setStarting] = useState<Starting>(false);

  useEffect(() => {
    requestPersistentStorage();
    loadWorkingCopy().then((wc) => {
      const params = new URLSearchParams(location.search);
      // ?stress=100x100 opens a generated benchmark document (frames x layers per frame).
      const stress = params.get("stress")?.match(/^(\d{1,4})x(\d{1,4})$/);
      const doc = stress ? buildStressDocument(+stress[1]!, +stress[2]!) : params.has("new") ? createDocument("Untitled") : wc?.doc ?? buildSampleDocument(measurer);
      setEditor(new Editor(new DocumentStore(doc, measurer)));
      // First visit: ask what they want to make.
      setStarting(!wc && !stress && !params.has("new") && "first");
    });
  }, [measurer]);

  if (!editor) return <div className="boot" aria-busy="true" />;
  return <Workspace editor={editor} measurer={measurer} replaceEditor={setEditor} starting={starting} setStarting={setStarting} />;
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
  return (
    <span title="Layers drawn / skipped because they are off screen or too small, and time for the last frame">
      {stats.drawn} drawn · {stats.culled} culled · {stats.ms.toFixed(1)} ms
    </span>
  );
}

function ZoomLabel({ editor }: { editor: Editor }) {
  const st = useEditorState(editor);
  return <>{Math.round(st.camera.zoom * 100)}%</>;
}

function Workspace({ editor, measurer, replaceEditor, starting, setStarting }: { editor: Editor; measurer: TextMeasurer; replaceEditor: (e: Editor) => void; starting: Starting; setStarting: (v: Starting) => void }) {
  const [dropping, setDropping] = useState(false);
  // Panels re-render on edits, selection, tool and mode; never on pan or zoom.
  useRevision(editor);
  const st = editor.state;
  const handle = useRef<FsHandle | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("local");
  const statsStore = useMemo(createStatsStore, []);
  const [error, setError] = useState<string | null>(null);
  /** The document version last written to a file; -1 when it never was. */
  const savedVersion = useRef(-1);
  const centerRef = useRef<HTMLElement>(null);
  const canvasSize = { get current() { const el = centerRef.current; return { w: el?.clientWidth ?? 1200, h: el?.clientHeight ?? 800 }; } };

  // Development builds expose the editor for end-to-end tests and debugging.
  useEffect(() => {
    if (import.meta.env.DEV) {
      (window as unknown as { __viewport: Editor }).__viewport = editor;
      import("@viewport/engine").then((engine) => ((window as unknown as { __viewportEngine: unknown }).__viewportEngine = engine));
    }
  }, [editor]);

  // Autosave a working copy to IndexedDB shortly after each change.
  useEffect(() => {
    // Nothing is kept until a first-time visitor has chosen what to make.
    if (starting === "first") return;
    const t = setTimeout(() => saveWorkingCopy(editor.doc as never, fileName).catch(() => undefined), 400);
    if (editor.store.version !== savedVersion.current) setSaveState(handle.current ? "unsaved" : "local");
    return () => clearTimeout(t);
  }, [editor, editor.store.version, starting]);

  const save = async (saveAs = false) => {
    try {
      setSaveState("saving");
      const h = await saveDocumentFile(editor.doc as never, handle.current && typeof handle.current === "object" ? (handle.current as never) : null, saveAs);
      if (h === "cancelled") return setSaveState(handle.current ? "unsaved" : "local");
      handle.current = h;
      if (h && typeof h === "object") setFileName((h as { name: string }).name);
      savedVersion.current = editor.store.version;
      setSaveState(h ? "saved" : "local");
    } catch (e) {
      setError(`Could not save: ${(e as Error).message}`);
      setSaveState("unsaved");
    }
  };

  const open = async () => {
    try {
      const r = await openDocumentFile();
      if (!r) return;
      const next = new Editor(new DocumentStore(r.doc, measurer));
      handle.current = r.handle as FsHandle;
      savedVersion.current = next.store.version;
      setFileName(r.name);
      replaceEditor(next);
    } catch (e) {
      setError(`Could not open that file. ${(e as Error).message}`);
    }
  };

  const startFrom = (key: string) => {
    // Work that is not in a file exists only here, so ask before replacing it.
    const unsaved = editor.store.version !== savedVersion.current && Object.keys(editor.doc.nodes).length > editor.doc.pageIds.length;
    if (starting === "new" && unsaved && !confirm("Start something new? Your current design has not been saved to a file and will be replaced.")) return;
    handle.current = null;
    savedVersion.current = -1;
    setFileName(null);
    setStarting(false);
    replaceEditor(new Editor(new DocumentStore(buildTemplate(key, measurer), measurer)));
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
      if (!slot) addImages(e.dataTransfer.files, at);
      else void ("logo" in slot ? editor.setLogo(file, at) : editor.fillSlot(slot.picture, file)).catch((err) => setError((err as Error).message));
    }
  };

  /** Build a web page from the frames on the current page: preview it, or download it. */
  const publish = (kind: "preview" | "site" | "review") => {
    try {
      const build = kind === "review" ? buildReviewPage : buildSite;
      const blob = new Blob([build(editor.doc, { measurer, pageId: st.pageId })], { type: "text/html" });
      if (kind !== "preview") return downloadBlob(blob, `${safeName(editor.doc.name)}${kind === "review" ? " review" : ""}.html`);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank");
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const [showLicences, setShowLicences] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const stopPlaying = useCallback(() => setPlaying(null), []);
  const prototype = (then: (html: string) => void) => {
    try {
      then(buildPrototype(editor.doc, { measurer, pageId: st.pageId }));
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

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || showShortcuts) return;
      const { w, h } = canvasSize.current;
      const k = e.key.toLowerCase();
      const combo = comboOf(e);
      const action = combo ? actionFor(combo, overrides) : undefined;
      if (action) {
        e.preventDefault();
        const zoom = (by: number) => editor.zoomAt(w / 2, h / 2, by);
        const tool = (t: Tool) => editor.state.mode === "design" && editor.set({ tool: t });
        const run: Record<ActionId, () => unknown> = {
          undo: () => editor.store.undo(),
          redo: () => editor.store.redo(),
          open,
          save: () => save(false),
          saveAs: () => save(true),
          duplicate: () => editor.duplicateSelection(),
          group: () => editor.groupSelection(),
          ungroup: () => editor.ungroupSelection(),
          selectAll: () => editor.select([...(editor.doc.nodes[st.pageId]?.children ?? [])]),
          autoLayout: () => editor.addAutoLayout(),
          devMode: () => editor.set({ mode: editor.state.mode === "dev" ? "design" : "dev", tool: "move" }),
          forward: () => editor.reorder(1),
          backward: () => editor.reorder(-1),
          front: () => editor.reorder(Infinity),
          back: () => editor.reorder(-Infinity),
          zoomIn: () => zoom(1.25),
          zoomOut: () => zoom(0.8),
          zoomReset: () => zoom(1 / editor.state.camera.zoom),
          zoomFit: () => editor.zoomToFit(w, h),
          zoomSelection: () => editor.zoomToFit(w, h, editor.state.selection),
          move: () => tool("move"),
          frame: () => tool("frame"),
          rectangle: () => tool("rectangle"),
          ellipse: () => tool("ellipse"),
          text: () => tool("text"),
          hand: () => tool("hand"),
        };
        run[action]();
      } else if (e.ctrlKey || e.metaKey) return;
      else if (k === "delete" || k === "backspace") editor.deleteSelection();
      else if (k === "escape") {
        const first = editor.selectedNodes()[0];
        if (editor.state.tool !== "move") editor.set({ tool: "move" });
        else if (first?.parentId && editor.doc.nodes[first.parentId]?.type !== "page") editor.select([first.parentId]);
        else editor.select([]);
      } else if (k === "enter") {
        const first = editor.selectedNodes()[0];
        if (first?.children.length) editor.select([...first.children]);
        else if (first?.type === "text") editor.set({ editingTextId: first.id });
      } else if (k.startsWith("arrow")) {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        editor.nudge(k === "arrowleft" ? -d : k === "arrowright" ? d : 0, k === "arrowup" ? -d : k === "arrowdown" ? d : 0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editor, st.pageId, overrides, showShortcuts]);

  // Warn before closing with unsaved file changes.
  useEffect(() => {
    const fn = (e: BeforeUnloadEvent) => {
      if (saveState === "unsaved") e.preventDefault();
    };
    window.addEventListener("beforeunload", fn);
    return () => window.removeEventListener("beforeunload", fn);
  }, [saveState]);

  const nodeCount = Object.keys(editor.doc.nodes).length;
  const saveLabel = { saved: "Saved to file", unsaved: "Unsaved changes", saving: "Saving", local: "Kept in this browser" }[saveState];

  return (
    <div className={`app mode-${st.mode}`}>
      <header className="topbar">
        <div className="top-left">
        <div className="brand">
          <Logo />
        </div>
        <nav className="file-actions" aria-label="File">
          <button className="text-btn" onClick={() => setStarting("new")} title="Start something new">
            New
          </button>
          <button className="text-btn" onClick={open} title="Open (Ctrl+O)">
            Open
          </button>
          <button className="text-btn" onClick={() => save(false)} title="Save (Ctrl+S)">
            Save
          </button>
          {supportsFileSystem && (
            <button className="text-btn" onClick={() => save(true)} title="Save as (Ctrl+Shift+S)">
              Save as
            </button>
          )}
        </nav>
        </div>
        <div className="doc-title" title={fileName ?? "Not saved to a file yet"}>
          <h1 className="doc-name">{editor.doc.name}</h1>
          <span className={`save-state ${saveState}`}>{saveLabel}</span>
        </div>
        <div className="top-right">
        <div className="publish-actions" role="group" aria-label="Publish">
          <button className="text-btn" onClick={() => publish("review")} title="Download a page your client can comment on and approve">
            Client review
          </button>
          <button className="text-btn" onClick={() => publish("preview")} title="Open these frames as an animated 3D web page">
            Preview
          </button>
          <button className="primary-btn" onClick={() => publish("site")} title="Download the web page, ready to host">
            Publish
          </button>
        </div>
        <button className="text-btn" onClick={() => setShowShortcuts(true)} title="Keyboard shortcuts">
          Keys
        </button>
        <button className="text-btn" onClick={() => setTheme(theme === "light" ? "dark" : "light")} aria-pressed={theme === "light"} title="Switch between light and dark">
          {theme === "light" ? "Dark" : "Light"}
        </button>
        <div className="mode-switch" role="tablist" aria-label="Workspace">
          <button role="tab" aria-selected={st.mode === "design"} className={st.mode === "design" ? "on" : ""} onClick={() => editor.set({ mode: "design" })}>
            Design
          </button>
          <button role="tab" aria-selected={st.mode === "dev"} className={st.mode === "dev" ? "on" : ""} onClick={() => editor.set({ mode: "dev", tool: "move" })} title="Dev mode (Shift+D)">
            Dev
          </button>
          <button role="tab" aria-selected={st.mode === "prototype"} className={st.mode === "prototype" ? "on" : ""} onClick={() => editor.set({ mode: "prototype", tool: "move" })} title="Link screens and click through them">
            Prototype
          </button>
        </div>
        </div>
      </header>

      {error && (
        <div className="toast" role="alert">
          {error}
          <button className="text-btn" onClick={() => setError(null)}>
            Dismiss
          </button>
        </div>
      )}

      <aside className="left">
        {st.mode === "design" && <AddPanel onIcon={(id) => void editor.addIcon(id, pagePoint()).catch((e) => setError((e as Error).message))} doc={editor.doc} onPlace={(id) => editor.placeCopy(id, pagePoint(), false)} onLogo={(file) => void editor.setLogo(file, pagePoint()).catch((e) => setError((e as Error).message))} measurer={measurer} onAdd={(key, style) => (editor.insert(key, pagePoint(), false, style), undefined)} onImage={(files) => addImages(files)} />}
        <LayersPanel editor={editor} />
      </aside>
      <main className={`center${dropping ? " dropping" : ""}`} ref={centerRef} onDragOver={onDragOver} onDragLeave={() => setDropping(false)} onDrop={onDrop}>
        <Canvas editor={editor} measurer={measurer} onStats={statsStore.push} />
        <QuickBar editor={editor} onError={setError} />
        {st.mode === "design" && (
          <div className="tools" role="toolbar" aria-label="Tools">
            {TOOLS.map((t) => (
              <button key={t.tool} className={`tool${st.tool === t.tool ? " active" : ""}`} onClick={() => editor.set({ tool: t.tool })} title={`${t.label}${keysFor(t.tool as ActionId, overrides).map((k) => ` (${showCombo(k)})`).join("")}${t.tool === "hand" ? ", or hold Space" : ""}`} aria-label={t.label} aria-pressed={st.tool === t.tool}>
                <svg width="18" height="18" viewBox="0 0 16 16" aria-hidden>
                  <path d={t.icon} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" strokeLinecap="round" />
                </svg>
              </button>
            ))}
            <span className="divider" />
            <button className="tool" onClick={() => editor.store.undo()} disabled={!editor.store.canUndo} title={`Undo ${editor.store.undoLabel ?? ""} (Ctrl+Z)`} aria-label="Undo">
              <Icon d="M6 4 3 7l3 3M3 7h6.5a3.5 3.5 0 0 1 0 7H8" />
            </button>
            <button className="tool" onClick={() => editor.store.redo()} disabled={!editor.store.canRedo} title={`Redo ${editor.store.redoLabel ?? ""} (Ctrl+Shift+Z)`} aria-label="Redo">
              <Icon d="m10 4 3 3-3 3M13 7H6.500a3.500 3.500 0 0 0 0 7H8" />
            </button>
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

      {showLicences && <Licences doc={editor.doc} onClose={() => setShowLicences(false)} />}
      {playing && <Player html={playing} onClose={stopPlaying} />}
      {showShortcuts && <Shortcuts overrides={overrides} onChange={changeShortcuts} onClose={() => setShowShortcuts(false)} />}
      {starting && <StartScreen onPick={startFrom} onClose={() => setStarting(false)} />}

      <footer className="statusbar">
        <span>{st.selection.length ? `${st.selection.length} selected` : `${nodeCount} layers`}</span>
        <span className="grow" />
        <button className="text-btn" onClick={() => setShowLicences(true)}>
          Licences
        </button>
        <StatsLabel store={statsStore} />
        <button className="text-btn" onClick={() => editor.zoomToFit(canvasSize.current.w, canvasSize.current.h)} title="Zoom to fit (Shift+1)">
          <ZoomLabel editor={editor} />
        </button>
      </footer>
    </div>
  );
}
