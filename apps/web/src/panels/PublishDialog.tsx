import { useEffect, useRef, useState } from "react";
import type { NodeId, ViewportDocument } from "@viewport/engine";
import { deleteLink, linkFor, linkUrl, publishLink, savedLinks, type ClientLink } from "../editor/links";

/** Publishing puts the design online and hands back the one link to send. */
export function PublishDialog({ doc, pageId, onClose }: { doc: Readonly<ViewportDocument>; pageId: NodeId; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [link, setLink] = useState<ClientLink>();
  const [links, setLinks] = useState(savedLinks);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("Publishing.");

  const run = async (work: () => Promise<string>) => {
    setBusy(true);
    try {
      setMessage(await work());
    } catch (error) {
      setMessage((error as Error).message);
    }
    setLinks(savedLinks());
    setBusy(false);
  };
  const publish = () =>
    run(async () => {
      const again = !!linkFor(doc, pageId);
      setLink(await publishLink(doc, pageId));
      return again ? "Your link now shows the latest design." : "Your design is online.";
    });
  const copy = (of: ClientLink) =>
    run(() =>
      navigator.clipboard.writeText(linkUrl(of)).then(
        () => "Link copied.",
        () => "Select the address and copy it.",
      ),
    );
  const remove = (of: ClientLink) =>
    run(async () => {
      await deleteLink(of);
      if (of.id === link?.id) setLink(undefined);
      return "Link deleted. Nobody can open it now.";
    });

  // Opening the dialog is the act of publishing, once.
  const started = useRef(false);
  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
    if (started.current) return;
    started.current = true;
    void publish();
  });

  const others = links.filter((l) => l.id !== link?.id);
  return (
    <dialog ref={dialog} className="modal" aria-label="Publish" onClose={onClose} onClick={onClose}>
      <div className="modal-card share" onClick={(e) => e.stopPropagation()}>
        <button className="text-btn" onClick={onClose}>
          Close
        </button>
        <h2>Publish</h2>
        <p className="share-message" role="status">
          {busy && !link ? "Publishing." : message}
        </p>
        {link ? (
          <>
            <input readOnly value={linkUrl(link)} aria-label="Your link" onFocus={(e) => e.currentTarget.select()} />
            <div className="share-actions">
              <button className="primary-btn" onClick={() => copy(link)}>
                Copy link
              </button>
              <a className="text-btn" href={linkUrl(link)} target="_blank" rel="noreferrer">
                Open
              </a>
              <button className="text-btn" disabled={busy} onClick={() => remove(link)}>
                Delete
              </button>
            </div>
            <p>Send this link to your client. They see the design working, with no account. Publish again to update it.</p>
          </>
        ) : (
          !busy && (
            <button className="primary-btn" onClick={publish}>
              Publish
            </button>
          )
        )}
        {others.length > 0 && (
          <details>
            <summary>Other links ({others.length})</summary>
            <ul aria-label="Other links">
              {others.map((other) => (
                <li key={other.id}>
                  <a href={linkUrl(other)} target="_blank" rel="noreferrer">
                    {other.name}
                  </a>
                  <button className="text-btn" disabled={busy} onClick={() => remove(other)}>
                    Delete
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </dialog>
  );
}
