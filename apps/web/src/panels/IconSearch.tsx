import { useEffect, useState } from "react";
import { iconUrl, searchIcons, STARTERS } from "../icons/iconify";
import { DRAG_TYPE } from "./AddPanel";

/** The Icons tab: search open collections and drag one onto your design. */
export function IconSearch({ query, onAdd }: { query: string; onAdd: (id: string) => void }) {
  const [found, setFound] = useState<{ icons: string[]; note: string }>({ icons: STARTERS, note: "" });
  useEffect(() => {
    const words = query.trim();
    if (!words) return setFound({ icons: STARTERS, note: "" });
    let current = true;
    setFound((f) => ({ ...f, note: "Searching…" }));
    // Wait for a pause in typing before asking.
    const timer = setTimeout(() => {
      searchIcons(words).then(
        (icons) => current && setFound({ icons, note: icons.length ? "" : "No icon called that. Try a simpler word." }),
        (e: Error) => current && setFound({ icons: [], note: e.message }),
      );
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query]);
  const color = document.documentElement.dataset.theme === "light" ? "#2b2f36" : "#d6d9de";
  return (
    <>
      {found.note && <p className="add-none" aria-live="polite">{found.note}</p>}
      <div className="icon-grid">
        {found.icons.map((id) => (
          <button
            key={id}
            className="icon-tile"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(DRAG_TYPE, `icon/${id}`);
              e.dataTransfer.effectAllowed = "copy";
            }}
            onClick={() => onAdd(id)}
            aria-label={`Add icon ${id}`}
            title={id.replace(":", " · ")}
          >
            <img src={iconUrl(id, color)} width={20} height={20} alt="" draggable={false} loading="lazy" />
          </button>
        ))}
      </div>

    </>
  );
}
