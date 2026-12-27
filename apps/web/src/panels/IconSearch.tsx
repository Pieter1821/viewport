import { useEffect, useMemo, useRef, useState } from "react";
import { iconUrl, searchIcons } from "../icons/iconify";
import { loadLucide, type LucideSet } from "../icons/lucide";
import { DRAG_TYPE } from "./AddPanel";

/** More are added as the list is scrolled, so opening the tab stays quick. */
const BATCH = 240;

/**
 * The built-in icons are drawn straight into the page: as separate pictures, a
 * couple of thousand of them take seconds to show. The drawings ship with the
 * app, so there is nothing in them to guard against.
 */
const drawing = (set: LucideSet, name: string) => <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden dangerouslySetInnerHTML={{ __html: set.art(name)!.body }} />;

/** The Icons tab: all of Lucide, and other open collections when searching. */
export function IconSearch({ query, onAdd }: { query: string; onAdd: (id: string) => void }) {
  const [lucide, setLucide] = useState<LucideSet | null>(null);
  const [others, setOthers] = useState<string[]>([]);
  const [shown, setShown] = useState(BATCH);
  const end = useRef<HTMLDivElement>(null);
  const words = query.trim();

  useEffect(() => void loadLucide().then(setLucide), []);
  const names = useMemo(() => (!lucide ? [] : words ? lucide.search(words) : lucide.names), [lucide, words]);

  useEffect(() => {
    setShown(BATCH);
    setOthers([]);
    if (!words) return;
    let current = true;
    // Wait for a pause in typing before asking.
    const timer = setTimeout(() => {
      // Offline, the bundled set is still all there.
      searchIcons(words).then((icons) => current && setOthers(icons.filter((id) => !id.startsWith("lucide:"))), () => undefined);
    }, 300);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [words]);

  useEffect(() => {
    if (!end.current) return;
    const watch = new IntersectionObserver(([e]) => e!.isIntersecting && setShown((n) => n + BATCH), { rootMargin: "300px" });
    watch.observe(end.current);
    return () => watch.disconnect();
  }, [shown, names]);

  const color = document.documentElement.dataset.theme === "light" ? "#2b2f36" : "#d6d9de";
  const tile = (id: string, art: React.ReactNode) => (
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
      title={id.split(":")[1]}
    >
      {art}
    </button>
  );

  if (!lucide) return <p className="add-none">Loading icons…</p>;
  return (
    <>
      <p className="icon-count" aria-live="polite">
        {words ? `${names.length} in Lucide` : `${names.length} icons`}
      </p>
      <div className="icon-grid" style={{ color }}>
        {names.slice(0, shown).map((n) => tile(`lucide:${n}`, drawing(lucide, n)))}
      </div>
      {shown < names.length && <div ref={end} style={{ height: 1 }} />}
      {others.length > 0 && shown >= names.length && (
        <>
          <p className="icon-count">From other collections</p>
          <div className="icon-grid">{others.map((id) => tile(id, <img src={iconUrl(id, color)} width={20} height={20} alt="" draggable={false} loading="lazy" />))}</div>
        </>
      )}
    </>
  );
}
