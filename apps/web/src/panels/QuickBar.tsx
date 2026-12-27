import { useRef } from "react";
import { brandLogo, isLogoSlot, isPictureSlot } from "../editor/parts";
import { colorToHex, hexToColor, worldBounds } from "@viewport/engine";
import type { Editor } from "../editor/editor";
import { useEditorState, useRevision } from "../editor/hooks";
import { Icon } from "./Icon";

/** The few actions people want most, floating next to whatever is selected. */
export function QuickBar({ editor, onError }: { editor: Editor; onError: (message: string) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  useRevision(editor);
  const st = useEditorState(editor);
  const nodes = editor.selectedNodes();
  if (!nodes.length || st.mode !== "design" || st.editingTextId || st.marquee) return null;
  const rects = nodes.map((n) => worldBounds(editor.doc, n.id));
  const left = Math.min(...rects.map((r) => r.x));
  const right = Math.max(...rects.map((r) => r.x + r.width));
  const top = editor.pageToScreen(0, Math.min(...rects.map((r) => r.y))).y;
  const bottom = editor.pageToScreen(0, Math.max(...rects.map((r) => r.y + r.height))).y;
  const x = editor.pageToScreen((left + right) / 2, 0).x;
  const ids = nodes.map((n) => n.id);
  // What a picture would be for, given what is selected.
  const one = nodes.length === 1 ? nodes[0]! : null;
  const above = one?.parentId ? editor.doc.nodes[one.parentId] : undefined;
  const branded = !!one && (isLogoSlot(editor.doc, one) || one.name === "Brand" || above?.name === "Brand" || ["navbar", "sidebar", "footer"].includes(one.component?.key ?? ""));
  const slot = one && !branded ? [one, above].find((n) => n && isPictureSlot(n)) : undefined;
  const pick = (file: File) => {
    const at = editor.screenToPage(x, bottom);
    void (slot ? editor.fillSlot(slot.id, file) : editor.setLogo(file, at)).catch((e) => onError((e as Error).message));
  };
  const texts = nodes.filter((n) => n.type === "text");
  const paintable = nodes.filter((n) => n.type !== "group" && n.type !== "image");
  const fill = paintable[0]?.fills.find((f) => f.type === "solid");
  const size = (by: number) =>
    editor.updateNodes("Text size", texts.map((n) => n.id), (n) => {
      const s = n.textStyle!;
      const fontSize = Math.max(8, Math.round(s.fontSize * by));
      const lineHeight = s.lineHeight === "auto" ? "auto" : Math.round((s.lineHeight / s.fontSize) * fontSize);
      return { textStyle: { ...s, fontSize, lineHeight, token: undefined } };
    });
  // Above the selection, or below it when there is no room above.
  // Below, it clears the size badge under the selection.
  const y = top > 72 ? top - 56 : bottom + 36;
  return (
    <div className="quickbar" style={{ left: `clamp(150px, ${x}px, calc(100% - 150px))`, top: `clamp(12px, ${y}px, calc(100% - 130px))` }} role="toolbar" aria-label="Quick actions">
      {(branded || slot) && (
        <>
          <button className="quick primary" onClick={() => picker.current!.click()} title={slot ? "Choose a picture for this spot" : "Upload your logo. It goes on every navbar, sidebar and footer."}>
            {slot ? "Add picture" : brandLogo(editor.doc) ? "Change logo" : "Add logo"}
          </button>
          <input ref={picker} type="file" accept="image/*" hidden onChange={(e) => (e.target.files?.[0] && pick(e.target.files[0]), (e.target.value = ""))} />
          {branded && brandLogo(editor.doc) && (
            <>
              <button className="quick" onClick={() => editor.resizeLogo(1 / 1.2)} title="Smaller logo, everywhere" aria-label="Smaller logo">
                −
              </button>
              <button className="quick" onClick={() => editor.resizeLogo(1.2)} title="Bigger logo, everywhere" aria-label="Bigger logo">
                +
              </button>
            </>
          )}
        </>
      )}
      {paintable.length > 0 && (
        <label className="swatch" title="Colour" style={{ background: fill?.type === "solid" ? colorToHex(fill.color, false) : undefined }}>
          <input
            type="color"
            aria-label="Colour"
            value={fill?.type === "solid" ? colorToHex(fill.color, false).toLowerCase() : "#000000"}
            onChange={(e) => editor.updateNodes("Colour", paintable.map((n) => n.id), { fills: [{ type: "solid", color: hexToColor(e.target.value) }] }, `quick-colour-${ids.join()}`)}
            onBlur={() => editor.store.breakMerge()}
          />
        </label>
      )}
      {texts.length > 0 && (
        <>
          <button className="quick" onClick={() => size(1 / 1.15)} title="Smaller text">
            A−
          </button>
          <button className="quick" onClick={() => size(1.15)} title="Bigger text">
            A+
          </button>
          {texts.length === 1 && (
            <button className="quick" onClick={() => editor.set({ editingTextId: texts[0]!.id })}>
              Edit
            </button>
          )}
        </>
      )}
      {nodes.some((n) => (n.type === "group" || n.type === "frame") && n.children.length) && (
        <button className="quick" onClick={() => editor.ungroupSelection()} title="Ungroup (Ctrl+Shift+G). Keeps how it looks.">
          Ungroup
        </button>
      )}
      <button className="quick" onClick={() => editor.duplicateSelection()} title="Make a copy (Ctrl+D)">
        Copy
      </button>
      <button className="quick" onClick={() => editor.reorder(Infinity)} title="Bring to the front">
        Front
      </button>
      <button className="quick" onClick={() => editor.deleteSelection()} title="Delete. Ctrl+Z brings it back" aria-label="Delete">
        <Icon d="M3 4.500h10M6.500 4.500V3h3v1.500M4.500 4.500 5 13h6l.5-8.500" size={16} />
      </button>
    </div>
  );
}
