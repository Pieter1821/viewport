import { useEffect, useRef, useState } from "react";
import { DocumentStore, type TextMeasurer, type ViewportDocument } from "@viewport/engine";
import { Editor } from "./editor";
import { autosaveToHandle, openDocumentFile, saveDocumentFile, type FsHandle } from "./files";
import { deleteDesign, keepDesign, newSlot, readDesign, rememberDesign, sameDesign, setPicture, type Slot } from "./designs";

export type SaveState = "saved" | "unsaved" | "saving" | "local";

interface Session {
  editor: Editor;
  measurer: TextMeasurer;
  /** Where the design the app started with is kept. */
  firstSlot: Slot;
  /** A small picture of a design, for the list of designs. */
  picture: (doc: ViewportDocument) => Promise<Blob | null>;
  replaceEditor: (e: Editor) => void;
  /** Nothing is kept until a first-time visitor has chosen what to make. */
  keep: boolean;
  onError: (message: string) => void;
}

/** Where the work is kept: its place in the browser, and the file it was saved to or opened from. */
export function useDocumentSession({ editor, measurer, firstSlot, picture, replaceEditor, keep, onError }: Session) {
  const handle = useRef<FsHandle | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("local");
  /** The document version last written to a file; -1 when it never was. */
  const savedVersion = useRef(-1);
  const slot = useRef(firstSlot);
  /** The version of a design just picked from the start screen: leaving it unchanged loses nothing. */
  const untouched = useRef(-1);
  const current = () => editor.store.doc as ViewportDocument;

  /** One save at a time, in order. Resolves to where the design is kept, or null. */
  const keeping = useRef<Promise<string | null>>(Promise.resolve(null));
  const pictured = useRef(0);
  const keepInBrowser = (): Promise<string | null> => {
    const doc = current();
    const to = slot.current;
    return (keeping.current = keeping.current.then(async () => {
      try {
        if ((await keepDesign(to, doc)) === "moved") onError("This design was also changed in another tab. Yours is now kept as a separate design.");
      } catch {
        // Saying "Saved" when nothing was kept would lose work.
        setSaveState("unsaved");
        onError("This browser could not keep your work. Use More, Save a copy, to keep a file.");
        return null;
      }
      return to.key;
    }));
  };
  /** The list shows a picture of each design. It may be a little behind, and may fail. */
  const takePicture = async (key: string) => {
    pictured.current = Date.now();
    const blob = await picture(current()).catch(() => null);
    if (blob) await setPicture(key, blob).catch(() => undefined);
  };

  /** Whether the design on screen has been kept at all yet. */
  const kept = useRef(false);

  // Autosave in the browser shortly after each change, and at once when the page is left.
  // A design just started is kept straight away, so that reloading does not ask again.
  useEffect(() => {
    if (!keep) return;
    const t = setTimeout(async () => {
      const key = await keepInBrowser();
      if (key && Date.now() - pictured.current > 10_000) await takePicture(key);
    }, kept.current ? 400 : 0);
    kept.current = true;
    if (editor.store.version !== savedVersion.current) setSaveState(handle.current ? "unsaved" : "local");
    addEventListener("pagehide", keepInBrowser);
    return () => {
      clearTimeout(t);
      removeEventListener("pagehide", keepInBrowser);
    };
  }, [editor, editor.store.version, keep]);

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

  /**
   * Put the design on screen away before another takes its place. False when
   * the browser cannot keep it and the person would rather stay.
   */
  const putAway = async () => {
    const { version } = editor.store;
    if (!keep) return true;
    // A template nobody touched, or a card nobody drew on, is not worth a place in the list.
    if (version === untouched.current || isEmpty(current())) {
      await keeping.current;
      await deleteDesign(slot.current.key, slot.current.rev).catch(() => undefined);
      return true;
    }
    const safe = await keepInBrowser();
    if (safe) await takePicture(safe);
    // The last second of changes may not have reached the file yet. The browser has them if this fails.
    const file = handle.current;
    if (file && version !== savedVersion.current) await writing.current.then(() => autosaveToHandle(current(), file)).catch(() => false);
    return !!safe || version === savedVersion.current || confirm("Replace your current design? This browser could not keep it, and it has not been saved to a file.");
  };

  const show = (doc: ViewportDocument, to: Slot, file: FsHandle | null, name: string | null) => {
    const next = new Editor(new DocumentStore(doc, measurer));
    handle.current = file;
    slot.current = to;
    savedVersion.current = file || name ? next.store.version : -1;
    untouched.current = -1;
    kept.current = to.rev !== null;
    pictured.current = 0;
    setFileName(name);
    setSaveState(file ? "saved" : "local");
    if (to.rev) rememberDesign(to.key);
    replaceEditor(next);
    return next;
  };

  const open = async () => {
    try {
      const r = await openDocumentFile();
      if (!r || !(await putAway())) return;
      // Opening the same file every day must not fill the list with copies of it.
      show(r.doc, (await sameDesign(r.doc).catch(() => null)) ?? newSlot(), r.handle, r.name);
    } catch (e) {
      onError(`Could not open that file. ${(e as Error).message}`);
    }
  };

  /** Go to another design kept in this browser. */
  const openKept = async (key: string) => {
    try {
      const found = await readDesign(key);
      if (!found) return onError("That design is no longer in this browser.");
      if (await putAway()) show(found.doc, found.slot, null, null);
    } catch (e) {
      onError(`Could not open that design. ${(e as Error).message}`);
    }
  };

  const startNew = async (doc: ViewportDocument) => {
    if (!(await putAway())) return false;
    untouched.current = show(doc, newSlot(), null, null).store.version;
    return true;
  };

  return { saveState, fileName, save, open, openKept, startNew, designKey: () => slot.current.key };
}

/** Nothing but the blank card a new design starts with. */
const isEmpty = (doc: ViewportDocument) => doc.name === "Untitled" && Object.keys(doc.nodes).length <= doc.pageIds.length + 1;
