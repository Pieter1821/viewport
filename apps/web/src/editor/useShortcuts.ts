import { useLayoutEffect } from "react";
import { isTyping } from "../canvas/Canvas";
import type { Editor, Tool } from "./editor";
import { actionFor, comboOf, type ActionId, type Overrides } from "./shortcuts";

/** Actions that do not change the design, so they work in Dev and Prototype too. */
const LOOKING: readonly ActionId[] = ["undo", "redo", "open", "save", "saveAs", "copy", "selectAll", "selectParent", "keys", "devMode", "zoomIn", "zoomOut", "zoomReset", "zoomFit", "zoomSelection", "move", "frame", "rectangle", "ellipse", "text", "pen", "hand"];
/** These mean the same inside a text box, where the browser would otherwise save or open its own page. */
const EVERYWHERE: readonly ActionId[] = ["save", "saveAs", "open"];

interface Keys {
  editor: Editor;
  overrides: Overrides;
  /** A dialog is open: the design behind it must not change. */
  blocked: boolean;
  viewport: () => { w: number; h: number };
  open: () => void;
  save: (saveAs: boolean) => void;
  showKeys: () => void;
}

export function useShortcuts({ editor, overrides, blocked, viewport, open, save, showKeys }: Keys) {
  // In step with the screen: a key pressed as a dialog disappears must not be ignored.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (blocked) return;
      const combo = comboOf(e);
      const action = combo ? actionFor(combo, overrides) : undefined;
      if (isTyping(e) && !(action && EVERYWHERE.includes(action))) return;
      const k = e.key.toLowerCase();
      const designing = editor.state.mode === "design";
      // Text picked out on the page is copied as usual.
      if (action === "copy" && (window.getSelection()?.toString() || !editor.state.selection.length)) return;
      if (action) {
        e.preventDefault();
        if (!designing && !LOOKING.includes(action)) return;
        const { w, h } = viewport();
        const zoom = (by: number) => editor.zoomAt(w / 2, h / 2, by);
        const tool = (t: Tool) => editor.state.mode === "design" && editor.set({ tool: t });
        const run: Record<ActionId, () => unknown> = {
          // With the pen in hand, a step back is the last point.
          undo: () => (editor.state.pen ? editor.set({ pen: editor.state.pen.length > 1 ? editor.state.pen.slice(0, -1) : null }) : editor.store.undo()),
          redo: () => editor.store.redo(),
          open,
          save: () => save(false),
          saveAs: () => save(true),
          copy: () => editor.copy(),
          cut: () => editor.cut(),
          paste: () => editor.paste(),
          pasteOver: () => editor.paste(true),
          copyProps: () => editor.copyLook(),
          pasteProps: () => editor.pasteLook(),
          duplicate: () => editor.duplicateSelection(),
          frameSelection: () => editor.frameSelection(),
          removeAutoLayout: () => editor.removeAutoLayout(),
          component: () => editor.makeReusable(),
          detach: () => editor.state.selection[0] && editor.detachCopy(editor.state.selection[0]),
          hide: () => editor.toggle("visible"),
          lock: () => editor.toggle("locked"),
          selectParent: () => editor.selectParent(),
          alignLeft: () => editor.align("left"),
          alignRight: () => editor.align("right"),
          alignTop: () => editor.align("top"),
          alignBottom: () => editor.align("bottom"),
          alignCentre: () => editor.align("centre"),
          alignMiddle: () => editor.align("middle"),
          spaceAcross: () => editor.distribute("x"),
          spaceDown: () => editor.distribute("y"),
          keys: showKeys,
          group: () => editor.groupSelection(),
          ungroup: () => editor.ungroupSelection(),
          selectAll: () => editor.select([...(editor.doc.nodes[editor.state.pageId]?.children ?? [])]),
          autoLayout: () => editor.addAutoLayout(),
          devMode: () => editor.set({ mode: editor.state.mode === "dev" ? "design" : "dev", tool: "move", drawing: false }),
          forward: () => editor.reorder(1),
          backward: () => editor.reorder(-1),
          // With a brush in hand, the same keys make it larger and smaller.
          front: () => (editor.state.tool === "brush" ? editor.resizeBrush(1.2) : editor.reorder(Infinity)),
          back: () => (editor.state.tool === "brush" ? editor.resizeBrush(1 / 1.2) : editor.reorder(-Infinity)),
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
          pen: () => tool("pen"),
          brush: () => editor.pickBrush(false, { w, h }),
          eraser: () => editor.pickBrush(true, { w, h }),
          hand: () => tool("hand"),
        };
        run[action]();
      } else if (e.ctrlKey || e.metaKey || e.altKey) return;
      else if (editor.state.pen && ["enter", "escape"].includes(k)) editor.finishPen();
      else if (editor.state.pen && ["delete", "backspace"].includes(k)) editor.set({ pen: editor.state.pen.length > 1 ? editor.state.pen.slice(0, -1) : null });
      else if (editor.state.editingPath && ["enter", "escape"].includes(k)) editor.set({ editingPath: null });
      else if (editor.state.editingPath && ["delete", "backspace"].includes(k)) editor.deletePoint();
      // Number keys set how see-through the selection is: 5 is 50%, 0 is solid.
      else if (/^[0-9]$/.test(k) && designing) editor.setOpacity(k === "0" ? 1 : Number(k) / 10);
      else if (k === "tab" && (e.target === document.body || e.target instanceof HTMLCanvasElement) && editor.state.selection.length) {
        e.preventDefault();
        editor.selectSibling(e.shiftKey ? -1 : 1);
      } else if ((k === "delete" || k === "backspace") && designing) editor.deleteSelection();
      else if (k === "escape") {
        const first = editor.selectedNodes()[0];
        if (editor.state.tool !== "move") editor.set({ tool: "move" });
        else if (first?.parentId && editor.doc.nodes[first.parentId]?.type !== "page") editor.select([first.parentId]);
        else editor.select([]);
      } else if (k === "enter" && !(e.target instanceof HTMLButtonElement)) {
        const first = editor.selectedNodes()[0];
        if (first?.children.length) editor.select([...first.children]);
        else if (first?.type === "text" && designing) editor.set({ editingTextId: first.id });
      } else if (k.startsWith("arrow") && designing) {
        e.preventDefault();
        const d = e.shiftKey ? 10 : 1;
        editor.nudge(k === "arrowleft" ? -d : k === "arrowright" ? d : 0, k === "arrowup" ? -d : k === "arrowdown" ? d : 0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editor, overrides, blocked, open, save, showKeys]);
}
