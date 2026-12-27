import { useEffect, useRef } from "react";
import licences from "../licences.json";
import { assetCredits, type ViewportDocument } from "@viewport/engine";

/** What Viewport and the current design are built from, and on what terms. */
export function Licences({ doc, onClose }: { doc: Readonly<ViewportDocument>; onClose: () => void }) {
  const art = assetCredits(doc);
  const dialog = useRef<HTMLDialogElement>(null);
  // A modal dialog keeps focus inside, closes on Escape and leaves the page behind it alone.
  useEffect(() => dialog.current!.showModal(), []);
  return (
    <dialog ref={dialog} className="modal" aria-label="Third-party licences" onClose={onClose} onClick={onClose}>
      <div className="modal-card licences" onClick={(e) => e.stopPropagation()}>
        <button className="text-btn" onClick={onClose}>
          Close
        </button>
        <h2>Third-party licences</h2>
        <h3>In this design</h3>
        {art.length ? (
          <ul>
            {art.map((c) => (
              <li key={c.source}>
                {c.source} by {c.author}, <a href={c.licenseUrl} target="_blank" rel="noreferrer">{c.license}</a>
              </li>
            ))}
          </ul>
        ) : (
          <p>Nothing from anyone else.</p>
        )}
        <h3>In Viewport</h3>
        <ul>
          {licences.map((p) => (
            <li key={p.name}>
              {p.homepage ? <a href={p.homepage} target="_blank" rel="noreferrer">{p.name}</a> : p.name}, {p.license}
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
