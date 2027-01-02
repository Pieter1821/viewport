import { useEffect, useRef, useState } from "react";
import { Copy, Trash2 } from "lucide-react";
import { deleteDesign, duplicateDesign, listDesigns, type DesignInfo } from "../editor/designs";

interface Props {
  /** The design on screen, which cannot be deleted from under itself. */
  current: string;
  onOpen: (key: string) => void;
  onNew: () => void;
  onError: (message: string) => void;
  onClose: () => void;
}

const when = (at: number) => new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Picture({ of }: { of?: Blob }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!of) return setUrl(undefined);
    const made = URL.createObjectURL(of);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [of]);
  return <span className="design-picture">{url && <img src={url} alt="" />}</span>;
}

/** Every design kept in this browser. */
export function Designs({ current, onOpen, onNew, onError, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [designs, setDesigns] = useState<DesignInfo[] | null>(null);
  const refresh = () => listDesigns().then(setDesigns);
  const attempt = (work: Promise<unknown>) => void work.then(refresh).catch((e) => onError((e as Error).message));
  useEffect(() => {
    if (!ref.current!.open) ref.current!.showModal();
    attempt(Promise.resolve());
  }, []);
  return (
    <dialog ref={ref} className="start designs" onClose={onClose} aria-labelledby="designs-title">
      <h2 id="designs-title">Your designs</h2>
      <p>Kept in this browser, on this computer.</p>
      <ul className="start-grid">
        {designs?.map((d) => (
          <li key={d.key} className="design">
            <button className="start-card" aria-current={d.key === current || undefined} onClick={() => (d.key === current ? ref.current!.close() : onOpen(d.key))}>
              <Picture of={d.picture} />
              <b>{d.name}</b>
              <small>{d.key === current ? "Open now" : when(d.savedAt)}</small>
            </button>
            <span className="design-actions">
              <button className="icon-btn" aria-label={`Duplicate ${d.name}`} title="Duplicate" onClick={() => attempt(duplicateDesign(d.key))}>
                <Copy size={15} aria-hidden />
              </button>
              {d.key !== current && (
                <button className="icon-btn" aria-label={`Delete ${d.name}`} title="Delete" onClick={() => confirm(`Delete "${d.name}" from this browser? This cannot be undone.`) && attempt(deleteDesign(d.key))}>
                  <Trash2 size={15} aria-hidden />
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      <button className="primary-btn" onClick={onNew}>
        New project
      </button>
      <button className="text-btn" onClick={() => ref.current!.close()}>
        Close
      </button>
    </dialog>
  );
}
