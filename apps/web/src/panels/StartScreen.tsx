import { useEffect, useRef } from "react";
import { TEMPLATES } from "@viewport/engine";

/** The first thing a new person sees: what do you want to make? */
export function StartScreen({ onPick, onClose }: { onPick: (key: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!ref.current!.open) ref.current!.showModal();
  }, []);
  return (
    <dialog ref={ref} className="start" onClose={onClose} aria-labelledby="start-title">
      <h2 id="start-title">What do you want to make?</h2>
      <p>Pick one. You can change everything in it.</p>
      <div className="start-grid">
        {TEMPLATES.map((t) => (
          <button key={t.key} className={`start-card start-${t.key}`} onClick={() => onPick(t.key)}>
            <span className="start-art" aria-hidden>
              <i />
              <i />
              <i />
            </span>
            <b>{t.label}</b>
            <small>{t.hint}</small>
          </button>
        ))}
      </div>
      <button className="text-btn" onClick={() => ref.current!.close()}>
        Just look around
      </button>
    </dialog>
  );
}
