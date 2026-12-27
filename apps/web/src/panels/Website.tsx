import { pageFiles, publishableFrames } from "@viewport/engine";
import type { Editor } from "../editor/editor";
import { Section } from "./controls";

/** What only a website has: its pages. */
export function WebsiteSections({ editor }: { editor: Editor }) {
  const doc = editor.doc;
  const pageId = editor.state.pageId;
  const files = publishableFrames(doc, pageId).some((n) => !n.breakpointOf) ? [...pageFiles(doc, pageId)] : [];
  return (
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
  );
}
