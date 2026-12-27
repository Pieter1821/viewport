import { MoreHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export interface MenuGroup {
  title: string;
  items: { label: string; hint?: string; run: () => void }[];
}

/** Everything that is not needed all the time, behind one button. */
export function TopMenu({ groups }: { groups: MenuGroup[] }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const items = () => [...root.current!.querySelectorAll<HTMLElement>('[role="menuitem"]')];

  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const outside = (e: PointerEvent) => !root.current!.contains(e.target as Node) && setOpen(false);
    window.addEventListener("pointerdown", outside);
    return () => window.removeEventListener("pointerdown", outside);
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open) return;
    // Keys used in the menu must not also reach the canvas shortcuts.
    e.stopPropagation();
    const all = items();
    const at = all.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape" || e.key === "Tab") {
      setOpen(false);
      button.current!.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      all[(at + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
    }
  };

  return (
    <div className="menu-root" ref={root} onKeyDown={onKeyDown}>
      <button ref={button} className="icon-btn" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label="More" title="More">
        <MoreHorizontal size={18} aria-hidden />
      </button>
      {open && (
        <div className="menu" role="menu">
          {groups.map((g) => (
            <div key={g.title} role="group" aria-label={g.title}>
              <p className="menu-title">{g.title}</p>
              {g.items.map((i) => (
                <button
                  key={i.label}
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    button.current!.focus();
                    i.run();
                  }}
                >
                  {i.label}
                  {i.hint && <kbd>{i.hint}</kbd>}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
