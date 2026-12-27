import { useState } from "react";
import { isFormDestination, pageFiles, publishableFrames } from "@viewport/engine";
import type { Editor } from "../editor/editor";
import { Section } from "./controls";

/** What only a website has: its pages, and where its forms send. */
export function WebsiteSections({ editor }: { editor: Editor }) {
  const doc = editor.doc;
  const pageId = editor.state.pageId;
  const files = publishableFrames(doc, pageId).some((n) => !n.breakpointOf) ? [...pageFiles(doc, pageId)] : [];
  return (
    <>
      <Section title="Website pages">
        {files.map(([id, file]) => (
          <button key={id} className="page-file" onClick={() => editor.reveal(id)}>
            {doc.nodes[id]!.name}
            <span>{file}</span>
          </button>
        ))}
        <button className="text-btn wide" onClick={() => editor.addWebPage()}>
          Add a website page
        </button>
        {files.length > 1 && <p className="hint">Menu words that match a page name lead to that page.</p>}
      </Section>
      <FormDestination editor={editor} />
    </>
  );
}

function FormDestination({ editor }: { editor: Editor }) {
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? editor.doc.formsTo ?? "";
  const invalid = !!value.trim() && !isFormDestination(value.trim());
  const commit = () => {
    const to = draft?.trim();
    if (to === undefined || invalid) return;
    setDraft(null);
    if (to !== (editor.doc.formsTo ?? "")) editor.transact("Form destination", [{ op: "setFormsTo", to: to || undefined }]);
  };
  return (
    <Section title="Forms">
      <input
        className="font-input"
        aria-label="Send form messages to"
        aria-invalid={invalid}
        placeholder="you@example.com or https://…"
        value={value}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && commit()}
      />
      <p className={`hint${invalid ? " warn" : ""}`}>
        {invalid
          ? "Write an email address, or a web address that starts with https://."
          : value.startsWith("http")
            ? "Messages are posted to this form service."
            : value
              ? "Visitors send from their own email app. The address can be read on the published page."
              : "Messages have nowhere to go until you say where."}
      </p>
    </Section>
  );
}
