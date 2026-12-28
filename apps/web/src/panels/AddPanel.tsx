import { SquareDashed, LayoutGrid, Columns3, Columns2, UnfoldVertical, Minus, Heading, Pilcrow, TextQuote, SquarePlay, Star, RectangleHorizontal, Link, BadgeCheck, CircleUser, Shapes, Hexagon, Image as Picture, Box, Sparkles, type LucideIcon } from "lucide-react";
import { useRef, useState } from "react";
import { buildOps, reusables, type ViewportDocument, createDocument, DocumentStore, exportSvg, GROUPS, INSERTABLES, restyle, STYLES, type Group, type Insertable, type TextMeasurer } from "@viewport/engine";
import { IconSearch } from "./IconSearch";

/** MIME type used while an element is dragged from this panel to the canvas. */
export const DRAG_TYPE = "application/x-viewport-element";

const ICONS: Record<string, LucideIcon> = {
  container: SquareDashed,
  grid: LayoutGrid,
  flex: Columns3,
  columns: Columns2,
  spacer: UnfoldVertical,
  divider: Minus,
  heading: Heading,
  text: Pilcrow,
  "rich-text": TextQuote,
  video: SquarePlay,
  icon: Star,
  button: RectangleHorizontal,
  link: Link,
  badge: BadgeCheck,
  avatar: CircleUser,
  circle: Shapes,
  logo: Hexagon,
  model: Box,
  backdrop: Sparkles,
  image: Picture,
};

function Tile({ name }: { name: string }) {
  const Glyph = ICONS[name] ?? Shapes;
  return <Glyph size={18} strokeWidth={1.6} aria-hidden />;
}

/** A small drawing of the component itself, so what you see is what you get. */
const previews = new Map<string, string>();
function preview(item: Insertable, style: string, measurer: TextMeasurer) {
  let url = previews.get(`${style}/${item.key}`);
  if (!url) {
    const store = new DocumentStore(createDocument("preview"), measurer);
    const { id, ops } = buildOps(restyle(item.spec(), style), store.doc.pageIds[0]!);
    store.transact("Preview", ops);
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(exportSvg(store.doc, id, { measurer }))}`;
    previews.set(`${style}/${item.key}`, url);
  }
  return url;
}

/** A drawing of one of your own components as it looks now. */
function ownPreview(doc: Readonly<ViewportDocument>, id: string, measurer: TextMeasurer) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(exportSvg(doc as ViewportDocument, id, { measurer }))}`;
}

export function AddPanel({ onIcon, doc, onPlace, measurer, onAdd, onImage, onLogo }: { onIcon: (id: string) => void; doc: Readonly<ViewportDocument>; onPlace: (id: string) => void; onLogo: (file: File) => void; measurer: TextMeasurer; onAdd: (key: string, style: string) => void; onImage: (files: FileList) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const logoPicker = useRef<HTMLInputElement>(null);
  const [group, setGroup] = useState<Group | "Yours" | "Icons">("Basics");
  const mine = reusables(doc);
  const [query, setQuery] = useState("");
  const [style, setStyle] = useState(() => localStorage.getItem("viewport.componentStyle") ?? "clean");
  const chooseStyle = (next: string) => {
    localStorage.setItem("viewport.componentStyle", next);
    setStyle(next);
  };
  const icons = group === "Icons";
  const wanted = icons ? "" : query.trim().toLowerCase();
  // A search looks everywhere; otherwise one group shows at a time.
  const items = INSERTABLES.filter((i) => (wanted ? `${i.label} ${i.group}`.toLowerCase().includes(wanted) : i.group === group));
  const basics = items.filter((i) => i.group === "Basics");
  const parts = items.filter((i) => i.group !== "Basics");
  const own = mine.filter((n) => (wanted ? n.name.toLowerCase().includes(wanted) : group === "Yours"));
  const picture = wanted ? "picture image photo".includes(wanted) : group === "Basics";

  const draggable = (item: Insertable) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData(DRAG_TYPE, `${style}/${item.key}`);
      e.dataTransfer.effectAllowed = "copy" as const;
    },
    onClick: () => onAdd(item.key, style),
    "aria-label": `Add ${item.label.toLowerCase()}`,
    title: "Drag onto your design, or click to add",
  });

  return (
    <section className={`add-panel${icons ? " tall" : ""}`}>
      <div className="panel-title">
        <span>Drag onto your design</span>
      </div>
      <input className="add-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={icons ? "Search icons: home, cart…" : "Search navbar, pricing…"} aria-label={icons ? "Search icons" : "Search components"} />
      {!wanted && (
        <div className="add-groups" role="tablist" aria-label="Component groups">
          {([...GROUPS, "Icons", "Yours"] as const).map((g) => (
            <button key={g} role="tab" aria-selected={g === group} className={g === group ? "on" : ""} onClick={() => setGroup(g)}>
              {g}
            </button>
          ))}
        </div>
      )}
      {!icons && group !== "Yours" && (
        <label className="add-style">
          Style
          <select value={style} onChange={(e) => chooseStyle(e.target.value)}>
            {STYLES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="add-scroll">
        {icons && <IconSearch query={query} onAdd={onIcon} />}
        {(basics.length > 0 || picture) && (
          <div className="add-grid">
            {basics.map((i) => (
              <button key={i.key} className="add-tile" {...draggable(i)}>
                <Tile name={i.key} />
                {i.label}
              </button>
            ))}
            {(wanted ? "your logo brand".includes(wanted) : group === "Basics") && (
              <button className="add-tile" onClick={() => logoPicker.current!.click()} title="Upload your logo. It goes on every navbar, sidebar and footer.">
                <Tile name="logo" />
                Your logo
              </button>
            )}
            {picture && (
              <button className="add-tile" onClick={() => picker.current!.click()} title="Choose a picture, or drop one onto your design">
                <Tile name="image" />
                Picture
              </button>
            )}
          </div>
        )}
        {own.map((n) => (
          <button
            key={n.id}
            className="add-part"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG_TYPE, `own/${n.id}`);
              e.dataTransfer.effectAllowed = "copy";
            }}
            onClick={() => onPlace(n.id)}
            aria-label={`Place ${n.name}`}
            title="Drag onto your design, or click to place a copy"
          >
            <span className="add-preview">
              <img src={ownPreview(doc, n.id, measurer)} alt="" draggable={false} />
            </span>
            {n.name}
          </button>
        ))}
        {group === "Yours" && !wanted && !own.length && <p className="add-none">Select something you made and press “Make reusable”. It will be listed here.</p>}
        {parts.map((i) => (
          <button key={i.key} className="add-part" {...draggable(i)}>
            <span className="add-preview">
              <img src={preview(i, style, measurer)} alt="" draggable={false} />
            </span>
            {i.label}
          </button>
        ))}
        {!icons && !items.length && !own.length && !picture && (wanted || group !== "Yours") && <p className="add-none">Nothing called that yet.</p>}
      </div>
      <input ref={logoPicker} type="file" accept="image/*" aria-label="Logo file" hidden onChange={(e) => (e.target.files?.[0] && onLogo(e.target.files[0]), (e.target.value = ""))} />
      <input ref={picker} type="file" accept="image/*" hidden onChange={(e) => (e.target.files?.length && onImage(e.target.files), (e.target.value = ""))} />
    </section>
  );
}
