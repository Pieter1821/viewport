import { useEffect, useRef, useState } from "react";
import type { NodeId, ViewportDocument } from "@viewport/engine";
import { createLink, deleteLink, linkUrl, savedLinks, updateLink, type ClientLink } from "../editor/links";

/** Make a link a client can open, and look after the links already made. */
export function ShareDialog({ doc, pageId, onClose }: { doc: Readonly<ViewportDocument>; pageId: NodeId; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current!.showModal(), []);
  const [links, setLinks] = useState(savedLinks);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    setMessage("");
    try {
      setMessage(await work());
    } catch (error) {
      setMessage((error as Error).message);
    }
    setLinks(savedLinks());
    setBusy(false);
  };
  const copy = async (link: ClientLink) =>
    navigator.clipboard.writeText(linkUrl(link)).then(
      () => "Link copied.",
      () => "Select the address and copy it.",
    );

  return (
    <dialog ref={dialog} className="modal" aria-label="Share with a client" onClose={onClose} onClick={onClose}>
      <div className="modal-card share" onClick={(e) => e.stopPropagation()}>
        <button className="text-btn" onClick={onClose}>
          Close
        </button>
        <h2>Share with a client</h2>
        <p>Your client sees the design working: clicks, animations, menus and phone layouts, with no account. A copy of this page is uploaded and stays online until you delete the link.</p>
        <button className="primary-btn" disabled={busy} onClick={() => run(async () => copy(await createLink(doc, pageId)))}>
          Create link
        </button>
        <p className="share-message" role="status">
          {busy ? "Working." : message}
        </p>
        {links.length > 0 && (
          <ul aria-label="Your links">
            {links.map((link) => (
              <li key={link.id}>
                <strong>{link.name}</strong>
                <input readOnly value={linkUrl(link)} aria-label={`Link to ${link.name}`} onFocus={(e) => e.currentTarget.select()} />
                <div>
                  <button className="text-btn" onClick={() => run(() => copy(link))}>
                    Copy
                  </button>
                  <a className="text-btn" href={linkUrl(link)} target="_blank" rel="noreferrer">
                    Open
                  </a>
                  <button className="text-btn" disabled={busy} title="Show your latest changes at this link" onClick={() => run(async () => (await updateLink(link, doc, pageId), "Link updated."))}>
                    Update
                  </button>
                  <button className="text-btn" disabled={busy} onClick={() => run(async () => (await deleteLink(link), "Link deleted."))}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  );
}
