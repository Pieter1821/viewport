import { useEffect, useRef, useState } from "react";
import { ACTIONS, assign, comboOf, keysFor, showCombo, type ActionId, type Overrides } from "../editor/shortcuts";

export function Shortcuts({ overrides, onChange, onClose }: { overrides: Overrides; onChange: (o: Overrides) => void; onClose: () => void }) {
  const [waiting, setWaiting] = useState<ActionId | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  // A modal dialog keeps focus inside and leaves the page behind it alone.
  useEffect(() => dialog.current?.showModal(), []);
  useEffect(() => {
    if (!waiting) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") return setWaiting(null);
      const combo = comboOf(e);
      if (!combo) return;
      onChange(assign(overrides, waiting, combo));
      setWaiting(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [waiting, overrides, onChange]);

  return (
    <dialog ref={dialog} className="shortcuts" aria-labelledby="shortcuts-title" onClose={onClose}>
      <header>
        <h2 id="shortcuts-title">Keyboard shortcuts</h2>
        <button className="text-btn" onClick={() => onChange({})}>
          Reset all
        </button>
        <button className="text-btn" onClick={onClose}>
          Done
        </button>
      </header>
      <p>Choose a shortcut, then press the keys you want.</p>
      <ul>
        {ACTIONS.map((a) => (
          <li key={a.id}>
            <span>{a.label}</span>
            <button className="shortcut" onClick={() => setWaiting(a.id)} aria-label={`Change shortcut for ${a.label}`}>
              {waiting === a.id ? "Press keys…" : keysFor(a.id, overrides).map(showCombo).join("  ") || "None"}
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
