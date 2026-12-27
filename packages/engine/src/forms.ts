import type { NodeId, ViewportDocument, ViewportNode } from "./model";
import { subtreeIds } from "./ops";

/**
 * Which parts of a design are forms. A form is found, not declared: the smallest
 * frame holding both something to type in and a button that does nothing else.
 */

type Doc = Readonly<ViewportDocument>;

export interface FormField {
  /** What the message calls this answer. */
  name: string;
  type: "email" | "text" | "textarea";
  required: boolean;
}

export interface Form {
  /** The frame that holds the form. */
  id: NodeId;
  submit: NodeId;
  /** By the layer showing the grey words in each box. */
  fields: Map<NodeId, FormField>;
}

/** Where messages can go: an email address, or a form service's secure web address. */
export const isFormDestination = (value: string) => /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(value) || /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(?=[:/]|$))[^\s<>"']+$/.test(value);

export const isField = (doc: Doc, n: ViewportNode) => n.type === "frame" && / field$/.test(n.name) && n.children.some((c) => doc.nodes[c]?.name === "Input");
/** The grey words in an empty box stand for something the visitor types. */
export const isHint = (doc: Doc, n: ViewportNode) => n.type === "text" && n.name === "Hint" && /^(Input|Email)$/.test(doc.nodes[n.parentId!]!.name);

const words = (doc: Doc, hint: ViewportNode) => {
  const box = doc.nodes[hint.parentId!]!;
  const owner = doc.nodes[box.parentId!]!;
  const label = isField(doc, owner) ? owner.children.map((c) => doc.nodes[c]!).find((c) => c.type === "text")?.characters?.trim() : undefined;
  return { box, label, all: `${hint.characters ?? ""} ${box.name} ${owner.name} ${label ?? ""}` };
};
export const fieldType = (doc: Doc, hint: ViewportNode): FormField["type"] => {
  const { box, label } = words(doc, hint);
  if (/@|e-?mail/i.test(`${hint.characters ?? ""} ${box.name} ${label ?? ""}`)) return "email";
  return box.height > 80 ? "textarea" : "text";
};
/** Passwords need a server that keeps accounts; they are never sent to a mailbox or form service. */
export const isPassword = (doc: Doc, hint: ViewportNode) => /password|••/i.test(words(doc, hint).all);

const shownUnder = (doc: Doc, root: NodeId) =>
  subtreeIds(doc as ViewportDocument, root)
    .map((id) => doc.nodes[id]!)
    .filter((n) => {
      for (let c: ViewportNode | undefined = n; c && c.id !== root; c = c.parentId ? doc.nodes[c.parentId] : undefined) if (!c.visible) return false;
      return true;
    });

const isSubmit = (n: ViewportNode) => n.name === "Button" && n.type === "frame" && !n.link && !n.interactions?.length;

export function findForms(doc: Doc, screenId: NodeId): Form[] {
  const found = new Map<NodeId, Form>();
  for (const hint of shownUnder(doc, screenId).filter((n) => isHint(doc, n))) {
    for (let at = doc.nodes[doc.nodes[hint.parentId!]!.parentId!]; at && at.type !== "page"; at = at.parentId ? doc.nodes[at.parentId] : undefined) {
      const inside = shownUnder(doc, at.id);
      const submit = inside.find(isSubmit);
      if (!submit) continue;
      // A button in another section of the page is not this box's button.
      if (inside.some((n) => n.id !== at!.id && /section/i.test(n.name))) break;
      const hints = inside.filter((n) => isHint(doc, n));
      if (hints.some((n) => isPassword(doc, n))) break;
      const fields = new Map<NodeId, FormField>();
      for (const h of hints) {
        const type = fieldType(doc, h);
        const base = words(doc, h).label || (type === "email" ? "Email" : h.characters?.trim() || "Field");
        let name = base;
        for (let i = 2; [...fields.values()].some((f) => f.name === name); i++) name = `${base} ${i}`;
        fields.set(h.id, { name, type, required: type !== "text" });
      }
      found.set(at.id, { id: at.id, submit: submit.id, fields });
      break;
    }
  }
  // Forms cannot sit inside one another: keep the innermost.
  return [...found.values()].filter((f) => !subtreeIds(doc as ViewportDocument, f.id).some((id) => id !== f.id && found.has(id)));
}
