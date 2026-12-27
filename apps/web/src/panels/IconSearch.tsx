import { iconSvg } from "@viewport/engine";
import { useEffect, useMemo, useRef, useState } from "react";
import { iconUrl, searchIcons } from "../icons/iconify";
import { loadLucide, type LucideSet } from "../icons/lucide";
import { DRAG_TYPE } from "./AddPanel";

/** More are added as the list is scrolled, so opening the tab stays quick. */
const BATCH = 240;

/** Each drawing is turned into a picture once, not again for every batch. */
const drawn = new Map<string, string>();
function picture(set: LucideSet, name: string, color: string): string {
  const key = name + color;
  let url = drawn.get(key);
  if (!url) drawn.set(key, (url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(iconSvg(set.art(name)!, color))}`));
  return url;
}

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
  const tile = (id: string, src: string) => (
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
      <img src={src} width={20} height={20} alt="" draggable={false} loading="lazy" />
    </button>
  );

  if (!lucide) return <p className="add-none">Loading icons…</p>;
  return (
    <>
      <p className="icon-count" aria-live="polite">
        {words ? `${names.length} in Lucide` : `${names.length} icons`}
      </p>
      <div className="icon-grid">{names.slice(0, shown).map((n) => tile(`lucide:${n}`, picture(lucide, n, color)))}</div>
      {shown < names.length && <div ref={end} style={{ height: 1 }} />}
      {others.length > 0 && shown >= names.length && (
        <>
          <p className="icon-count">From other collections</p>
          <div className="icon-grid">{others.map((id) => tile(id, iconUrl(id, color)))}</div>
        </>
      )}
    </>
  );
}
