import { useRef } from "react";
import { INSERTABLES } from "@viewport/engine";
import { Icon } from "./Icon";

/** MIME type used while an element is dragged from this panel to the canvas. */
export const DRAG_TYPE = "application/x-viewport-element";

const ICONS: Record<string, string> = {
  heading: "M3 3v10M10 3v10M3 8h7M13 9v4",
  text: "M3 4h10M8 4v9",
  button: "M4.500 5h7a3 3 0 0 1 0 6h-7a3 3 0 0 1 0-6zM6 8h4",
  box: "M3 3.500h10v9H3z",
  circle: "M8 2.500a5.500 5.500 0 1 0 0 11 5.500 5.500 0 0 0 0-11z",
  card: "M3 2.500h10v11H3zM5.500 5.500h5M5.500 8h5",
  hero: "M2 3h12v10H2zM4.500 6.500h7M4.500 9.500h4",
  features: "M2 4h3.200v8H2zM6.400 4h3.200v8H6.400zM10.800 4H14v8h-3.200z",
  footer: "M2 3h12v10H2zM2 10h12",
  image: "M2.500 3h11v10h-11zM2.500 11l3.500-3 3 2.500 2-1.500 2.500 2",
};

export function AddPanel({ onAdd, onImage }: { onAdd: (key: string) => void; onImage: (files: FileList) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const tile = (key: string, label: string) => (
    <button
      key={key}
      className="add-tile"
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, key);
        e.dataTransfer.effectAllowed = "copy";
      }}
      onClick={() => onAdd(key)}
      aria-label={`Add ${label.toLowerCase()}`}
      title={`Drag onto your design, or click to add`}
    >
      <Icon d={ICONS[key]!} />
      {label}
    </button>
  );
  return (
    <section className="add-panel">
      <div className="panel-title">
        <span>Drag onto your design</span>
      </div>
      <div className="add-grid">
        {INSERTABLES.filter((i) => !i.section).map((i) => tile(i.key, i.label))}
        <button className="add-tile" onClick={() => picker.current!.click()} title="Choose a picture, or drop one onto your design">
          <Icon d={ICONS.image!} />
          Picture
        </button>
        {INSERTABLES.filter((i) => i.section).map((i) => tile(i.key, i.label))}
      </div>
      <input ref={picker} type="file" accept="image/*" hidden onChange={(e) => (e.target.files?.length && onImage(e.target.files), (e.target.value = ""))} />
    </section>
  );
}
