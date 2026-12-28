import { useEffect, useRef, useState } from "react";
import { DocumentStore, type TextMeasurer, type ViewportDocument } from "@viewport/engine";
import { Editor } from "./editor";
import { autosaveToHandle, openDocumentFile, saveDocumentFile, saveWorkingCopy, type FsHandle } from "./files";

export type SaveState = "saved" | "unsaved" | "saving" | "local";

interface Session {
  editor: Editor;
  measurer: TextMeasurer;
  replaceEditor: (e: Editor) => void;
  /** Nothing is kept until a first-time visitor has chosen what to make. */
  keep: boolean;
  onError: (message: string) => void;
}

/** Where the work is kept: the browser's working copy, and the file it was saved to or opened from. */
export function useDocumentSession({ editor, measurer, replaceEditor, keep, onError }: Session) {
  const handle = useRef<FsHandle | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("local");
  /** The document version last written to a file; -1 when it never was. */
  const savedVersion = useRef(-1);
  /** The version of a design just picked from the start screen: replacing it loses nothing. */
  const untouched = useRef(-1);
  const current = () => editor.store.doc as ViewportDocument;

  const keepInBrowser = () =>
    saveWorkingCopy(current(), fileName).catch(() => {
      // Saying "Saved" when nothing was kept would lose work.
      setSaveState("unsaved");
      onError("This browser could not keep your work. Use More, Save a copy, to keep a file.");
    });

  /** Whether the design on screen has been kept at all yet. */
  const kept = useRef(false);

  // Autosave a working copy shortly after each change, and at once when the page is left.
  // A design just started is kept straight away, so that reloading does not ask again.
  useEffect(() => {
    if (!keep) return;
    const t = setTimeout(keepInBrowser, kept.current ? 400 : 0);
    kept.current = true;
    if (editor.store.version !== savedVersion.current) setSaveState(handle.current ? "unsaved" : "local");
    addEventListener("pagehide", keepInBrowser);
    return () => {
      clearTimeout(t);
      removeEventListener("pagehide", keepInBrowser);
    };
  }, [editor, editor.store.version, keep, fileName]);

  // Once a design lives in a file, changes are written to it too.
  const writing = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    const file = handle.current;
    const version = editor.store.version;
    if (!file || version === savedVersion.current || !(editor.store.canUndo || editor.store.canRedo)) return;
    const t = setTimeout(() => {
      // One write at a time, in order.
      writing.current = writing.current.then(async () => {
        if (handle.current !== file) return;
        setSaveState("saving");
        try {
          if (!(await autosaveToHandle(current(), file))) return setSaveState("unsaved");
          savedVersion.current = version;
          setSaveState(editor.store.version === version ? "saved" : "saving");
        } catch (e) {
          setSaveState("unsaved");
          onError(`Could not save: ${(e as Error).message}`);
        }
      });
    }, 1200);
    return () => clearTimeout(t);
  }, [editor, editor.store.version]);

  // Warn before closing with unsaved file changes.
  useEffect(() => {
    const fn = (e: BeforeUnloadEvent) => {
      if (saveState === "unsaved") e.preventDefault();
    };
    window.addEventListener("beforeunload", fn);
    return () => window.removeEventListener("beforeunload", fn);
  }, [saveState]);

  const save = async (saveAs = false) => {
    try {
      setSaveState("saving");
      const version = editor.store.version;
      const h = await saveDocumentFile(current(), handle.current, saveAs);
      if (h === "cancelled") return setSaveState(handle.current ? "unsaved" : "local");
      handle.current = h;
      if (h) setFileName(h.name);
      savedVersion.current = version;
      setSaveState(h ? "saved" : "local");
    } catch (e) {
      onError(`Could not save: ${(e as Error).message}`);
      setSaveState("unsaved");
    }
  };

  /** Work that is not in a file exists only here, so ask before replacing it. */
  const mayReplace = () => {
    const { version } = editor.store;
    const unsaved = version !== savedVersion.current && version !== untouched.current && Object.keys(editor.doc.nodes).length > editor.doc.pageIds.length;
    return !unsaved || confirm("Replace your current design? It has not been saved to a file.");
  };

  const replace = (doc: ViewportDocument, file: FsHandle | null, name: string | null) => {
    const next = new Editor(new DocumentStore(doc, measurer));
    handle.current = file;
    savedVersion.current = file || name ? next.store.version : -1;
    untouched.current = next.store.version;
    setFileName(name);
    replaceEditor(next);
  };

  const open = async () => {
    try {
      const r = await openDocumentFile();
      if (r && mayReplace()) replace(r.doc, r.handle, r.name);
    } catch (e) {
      onError(`Could not open that file. ${(e as Error).message}`);
    }
  };

  return { saveState, fileName, save, open, mayReplace, replaceWith: (doc: ViewportDocument) => replace(doc, null, null) };
}
