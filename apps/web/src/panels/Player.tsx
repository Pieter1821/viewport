import { useEffect, useRef } from "react";

/** Plays the prototype over the editor, in the same page that gets shared. */
export function Player({ html, onClose }: { html: string; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    close.current!.focus();
    const onKey = (e: KeyboardEvent) => {
      // While playing, no key should reach the editor behind.
      e.stopImmediatePropagation();
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  return (
    <div className="player" role="dialog" aria-modal="true" aria-label="Prototype">
      <button ref={close} className="text-btn" onClick={onClose}>
        Close (Esc)
      </button>
      <iframe title="Prototype preview" sandbox="allow-scripts" srcDoc={html} />
    </div>
  );
}
