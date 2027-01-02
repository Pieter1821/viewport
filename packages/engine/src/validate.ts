import { claimsToBeFont, isFont } from "./fonts";
import { ENTRANCES, LOOPS } from "./motion";
import {
  CONTAINER_TYPES,
  DOCUMENT_FORMAT,
  PURPOSES,
  type Color,
  type Paint,
  type ViewportDocument,
  type ViewportNode,
} from "./model";

export interface ValidationIssue {
  path: string;
  message: string;
}

export class ValidationError extends Error {
  readonly issues: ValidationIssue[];
  constructor(issues: ValidationIssue[]) {
    super(issues.map((i) => `${i.path}: ${i.message}`).join("; "));
    this.name = "ValidationError";
    this.issues = issues;
  }
}

const NODE_TYPES = new Set(["page", "frame", "group", "rectangle", "ellipse", "text", "vector", "image"]);
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const HEX = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;
/** Ids are written into class names and attributes of published pages. */
const ID = /^[\w.:-]+$/;

/** Report `value` unless it is one of `allowed`; absent values are fine. */
function oneOf(value: unknown, allowed: readonly string[], path: string, out: ValidationIssue[]) {
  if (value !== undefined && !allowed.includes(value as string)) out.push({ path, message: `must be one of ${allowed.join(", ")}` });
}
function numbers(of: object, keys: readonly string[], path: string, out: ValidationIssue[]) {
  for (const k of keys) if (!finite((of as Record<string, unknown>)[k])) out.push({ path: `${path}.${k}`, message: "must be a finite number" });
}

function checkColor(c: Color | undefined, path: string, out: ValidationIssue[]) {
  if (!c || typeof c !== "object") return out.push({ path, message: "colour is required" });
  for (const k of ["r", "g", "b", "a"] as const) {
    const v = c[k];
    if (!finite(v) || v < 0 || v > 1) out.push({ path: `${path}.${k}`, message: "must be a number from 0 to 1" });
  }
}

function checkPaint(p: Paint, path: string, out: ValidationIssue[]) {
  if (p.type === "solid") checkColor(p.color, `${path}.color`, out);
  else if (p.type === "linear-gradient") {
    if (!finite(p.angle)) out.push({ path: `${path}.angle`, message: "must be a number" });
    if (!Array.isArray(p.stops) || p.stops.length < 2) out.push({ path: `${path}.stops`, message: "needs at least 2 stops" });
    else
      p.stops.forEach((s, i) => {
        checkColor(s.color, `${path}.stops[${i}].color`, out);
        numbers(s, ["offset"], `${path}.stops[${i}]`, out);
      });
  } else if (p.type === "image") {
    if (typeof p.assetId !== "string") out.push({ path: `${path}.assetId`, message: "is required" });
  } else out.push({ path, message: `unknown paint type ${(p as { type: string }).type}` });
}

/** Validate one node's own fields (not its relationships). */
export function validateNodeShape(n: ViewportNode, path = `nodes.${n?.id}`): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  if (!n || typeof n !== "object") return [{ path, message: "node must be an object" }];
  if (typeof n.id !== "string" || !ID.test(n.id)) out.push({ path: `${path}.id`, message: "must be letters, numbers, - _ . or :" });
  if (!NODE_TYPES.has(n.type)) out.push({ path: `${path}.type`, message: `unknown type ${n.type}` });
  if (typeof n.name !== "string") out.push({ path: `${path}.name`, message: "must be a string" });
  if (!Array.isArray(n.children)) out.push({ path: `${path}.children`, message: "must be an array" });
  for (const k of ["x", "y", "width", "height", "rotation", "opacity"] as const) {
    if (!finite(n[k])) out.push({ path: `${path}.${k}`, message: "must be a finite number" });
  }
  if (finite(n.width) && n.width < 0) out.push({ path: `${path}.width`, message: "must not be negative" });
  if (finite(n.height) && n.height < 0) out.push({ path: `${path}.height`, message: "must not be negative" });
  if (finite(n.opacity) && (n.opacity < 0 || n.opacity > 1)) out.push({ path: `${path}.opacity`, message: "must be 0 to 1" });
  if (n.scene !== undefined) {
    const s = n.scene;
    const at = `${path}.scene`;
    if (!s || typeof s !== "object") out.push({ path: at, message: "must be an object" });
    else {
      oneOf(s.kind, ["model", "backdrop"], `${at}.kind`, out);
      if (s.preset !== undefined) oneOf(s.preset, ["aurora", "waves", "grid", "orbs"], `${at}.preset`, out);
      if (s.assetId !== undefined && !ID.test(String(s.assetId))) out.push({ path: `${at}.assetId`, message: "must name an asset" });
      for (const k of ["yaw", "pitch"] as const) if (s[k] !== undefined && !finite(s[k])) out.push({ path: `${at}.${k}`, message: "must be a finite number" });
      if (s.colors !== undefined && !(Array.isArray(s.colors) && s.colors.length === 2 && s.colors.every((c) => /^#[0-9a-fA-F]{6}$/.test(c)))) out.push({ path: `${at}.colors`, message: "must be two hex colours" });
    }
  }
  if (!Array.isArray(n.fills)) out.push({ path: `${path}.fills`, message: "must be an array" });
  else n.fills.forEach((p, i) => checkPaint(p, `${path}.fills[${i}]`, out));
  if (!Array.isArray(n.strokes)) out.push({ path: `${path}.strokes`, message: "must be an array" });
  else
    n.strokes.forEach((s, i) => {
      checkPaint(s.paint, `${path}.strokes[${i}].paint`, out);
      if (!finite(s.width) || s.width < 0) out.push({ path: `${path}.strokes[${i}].width`, message: "must be >= 0" });
      oneOf(s.align, ["inside", "center", "outside"], `${path}.strokes[${i}].align`, out);
      if (s.dash !== undefined && !(Array.isArray(s.dash) && s.dash.every((v) => finite(v) && v >= 0))) out.push({ path: `${path}.strokes[${i}].dash`, message: "must be a list of lengths" });
      if (s.round !== undefined && typeof s.round !== "boolean") out.push({ path: `${path}.strokes[${i}].round`, message: "must be true or false" });
    });
  if (!Array.isArray(n.effects)) out.push({ path: `${path}.effects`, message: "must be an array" });
  else
    n.effects.forEach((e, i) => {
      const at = `${path}.effects[${i}]`;
      oneOf(e?.type ?? null, ["drop-shadow", "inner-shadow", "layer-blur"], `${at}.type`, out);
      if (e?.type === "layer-blur") numbers(e, ["radius"], at, out);
      else if (e?.type === "drop-shadow" || e?.type === "inner-shadow") {
        numbers(e, ["x", "y", "blur", "spread"], at, out);
        checkColor(e.color, `${at}.color`, out);
      }
    });
  const radii = Array.isArray(n.cornerRadius) ? n.cornerRadius : [n.cornerRadius];
  if (n.cornerRadius !== undefined && !(radii.every(finite) && (radii.length === 1 || radii.length === 4))) out.push({ path: `${path}.cornerRadius`, message: "must be a number or four numbers" });
  oneOf(n.horizontalSizing, ["fixed", "hug", "fill"], `${path}.horizontalSizing`, out);
  oneOf(n.verticalSizing, ["fixed", "hug", "fill"], `${path}.verticalSizing`, out);
  oneOf(n.textAutoResize, ["none", "height", "width-and-height"], `${path}.textAutoResize`, out);
  if (n.transition !== undefined && !finite(n.transition)) out.push({ path: `${path}.transition`, message: "must be a number" });
  if (n.type !== "page" && n.parentId === null) out.push({ path: `${path}.parentId`, message: "only pages may have no parent" });
  if (n.type === "page" && n.parentId !== null) out.push({ path: `${path}.parentId`, message: "pages cannot have a parent" });
  if (!CONTAINER_TYPES.has(n.type) && Array.isArray(n.children) && n.children.length > 0) {
    out.push({ path: `${path}.children`, message: `${n.type} nodes cannot have children` });
  }
  if (n.type === "text") {
    if (typeof n.characters !== "string") out.push({ path: `${path}.characters`, message: "is required for text" });
    if (!n.textStyle) out.push({ path: `${path}.textStyle`, message: "is required for text" });
    else if (!finite(n.textStyle.fontSize) || n.textStyle.fontSize <= 0)
      out.push({ path: `${path}.textStyle.fontSize`, message: "must be > 0" });
    const s = n.textStyle;
    if (s) {
      // These end up in generated CSS, so nothing else is allowed through.
      oneOf(s.underline, ["solid", "dotted", "dashed"], `${path}.textStyle.underline`, out);
      oneOf(s.textAlign, ["left", "center", "right"], `${path}.textStyle.textAlign`, out);
      if (s.lineHeight !== undefined && s.lineHeight !== "auto" && !finite(s.lineHeight)) out.push({ path: `${path}.textStyle.lineHeight`, message: 'must be a number or "auto"' });
      if (s.letterSpacing !== undefined) numbers(s, ["letterSpacing"], `${path}.textStyle`, out);
      if (s.fontFamily !== undefined && typeof s.fontFamily !== "string") out.push({ path: `${path}.textStyle.fontFamily`, message: "must be text" });
    }
  }
  if (n.overrides && !(Array.isArray(n.overrides) && n.overrides.every((k) => typeof k === "string")))
    out.push({ path: `${path}.overrides`, message: "must be a list of property names" });
  const a = n.animation;
  if (a && !((!a.enter || ENTRANCES.some((e) => e.key === a.enter)) && (!a.loop || LOOPS.some((l) => l.key === a.loop)) && finite(a.delay) && a.delay >= 0 && finite(a.speed) && a.speed > 0))
    out.push({ path: `${path}.animation`, message: "needs a known preset, a delay and a speed" });
  if (n.link && !(typeof n.link.to === "string" && ["instant", "fade", "slide"].includes(n.link.transition)))
    out.push({ path: `${path}.link`, message: "needs a screen to go to and a known transition" });
  if (n.tilt && !(finite(n.tilt.x) && finite(n.tilt.y) && finite(n.tilt.perspective) && n.tilt.perspective > 0))
    out.push({ path: `${path}.tilt`, message: "needs numbers for x, y and a positive perspective" });
  if (n.component) {
    const c = n.component;
    if (typeof c.key !== "string" || typeof c.style !== "string" || !c.variant || Object.values(c.variant).some((v) => typeof v !== "string"))
      out.push({ path: `${path}.component`, message: "must name a component, a style and text values" });
  }
  if (n.type === "vector" && typeof n.path !== "string") out.push({ path: `${path}.path`, message: "is required for vectors" });
  if (n.evenOdd !== undefined && typeof n.evenOdd !== "boolean") out.push({ path: `${path}.evenOdd`, message: "must be true or false" });
  if (n.type === "image" && typeof n.assetId !== "string") out.push({ path: `${path}.assetId`, message: "is required for images" });
  if (n.layout) {
    const l = n.layout;
    if (l.direction !== "horizontal" && l.direction !== "vertical")
      out.push({ path: `${path}.layout.direction`, message: "must be horizontal or vertical" });
    if (!finite(l.gap)) out.push({ path: `${path}.layout.gap`, message: "must be a number" });
    if (!l.padding) out.push({ path: `${path}.layout.padding`, message: "is required" });
    else numbers(l.padding, ["top", "right", "bottom", "left"], `${path}.layout.padding`, out);
    oneOf(l.primaryAlign, ["start", "center", "end", "space-between"], `${path}.layout.primaryAlign`, out);
    oneOf(l.counterAlign, ["start", "center", "end"], `${path}.layout.counterAlign`, out);
    if (n.type !== "frame") out.push({ path: `${path}.layout`, message: "only frames support auto layout" });
  }
  checkBehaviour(n, path, out);
  return out;
}

/** States and what triggers them. A state's changes are held to the same rules as the layer itself. */
function checkBehaviour(n: ViewportNode, path: string, out: ValidationIssue[]) {
  if (n.states !== undefined && !Array.isArray(n.states)) out.push({ path: `${path}.states`, message: "must be a list" });
  else
    n.states?.forEach((state, i) => {
      if (typeof state?.name !== "string" || !state.changes || typeof state.changes !== "object") out.push({ path: `${path}.states[${i}]`, message: "needs a name and its changes" });
    });
  if (n.interactions !== undefined && !Array.isArray(n.interactions)) out.push({ path: `${path}.interactions`, message: "must be a list" });
  else
    n.interactions?.forEach((x, i) => {
      if (!(x && (x.trigger === "click" || x.trigger === "after") && typeof x.target === "string" && typeof x.state === "string" && (x.delay === undefined || finite(x.delay))))
        out.push({ path: `${path}.interactions[${i}]`, message: "needs a trigger, a target and a state" });
    });
}

function checkStateChanges(nodes: ViewportDocument["nodes"], n: ViewportNode, out: ValidationIssue[]) {
  if (!Array.isArray(n.states)) return;
  for (const state of n.states) {
    for (const [id, change] of Object.entries(state?.changes ?? {})) {
      const target = nodes[id];
      if (target) out.push(...validateNodeShape({ ...target, ...change, states: undefined }, `nodes.${n.id}.states.${state.name}.${id}`));
    }
  }
}

function checkAssets(doc: ViewportDocument, out: ValidationIssue[]) {
  for (const [id, a] of Object.entries(doc.assets ?? {})) {
    const at = `assets.${id}`;
    if (!a || typeof a.data !== "string" || typeof a.mime !== "string" || !/^(image\/[\w.+-]+|model\/gltf-binary|font\/(woff2?|ttf|otf))$/.test(a.mime)) out.push({ path: at, message: "needs a picture, model or font type and its data" });
    else if (claimsToBeFont(a) && !isFont(a)) out.push({ path: at, message: "needs a font type, a family name, a weight and its data" });
    else {
      numbers(a, ["width", "height"], at, out);
      if (a.icon && !(typeof a.icon.body === "string" && finite(a.icon.width) && finite(a.icon.height) && HEX.test(a.icon.color))) out.push({ path: `${at}.icon`, message: "needs a drawing, its size and a hex colour" });
      if (a.credit && Object.values(a.credit).some((v) => typeof v !== "string")) out.push({ path: `${at}.credit`, message: "must be text" });
    }
  }
  for (const [role, value] of Object.entries(doc.darkColours ?? {})) if (typeof value !== "string" || !HEX.test(value)) out.push({ path: `darkColours.${role}`, message: "must be a hex colour" });
}

/** Full structural validation: shapes, parent/child symmetry, no cycles, assets. */
export function validateDocument(doc: ViewportDocument): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  if (doc.format !== DOCUMENT_FORMAT) out.push({ path: "format", message: `expected ${DOCUMENT_FORMAT}` });
  if (doc.purpose !== undefined && !PURPOSES.includes(doc.purpose)) out.push({ path: "purpose", message: `must be one of ${PURPOSES.join(", ")}` });
  if (!Array.isArray(doc.pageIds) || doc.pageIds.length === 0) out.push({ path: "pageIds", message: "needs at least one page" });
  const nodes = doc.nodes ?? {};
  for (const [id, n] of Object.entries(nodes)) {
    if (n.id !== id) out.push({ path: `nodes.${id}.id`, message: "does not match its key" });
    out.push(...validateNodeShape(n));
    checkStateChanges(nodes, n, out);
    if (n.parentId !== null) {
      const parent = nodes[n.parentId];
      if (!parent) out.push({ path: `nodes.${id}.parentId`, message: `parent ${n.parentId} does not exist` });
      else if (!parent.children.includes(id)) out.push({ path: `nodes.${id}.parentId`, message: "parent does not list this child" });
    } else if (!doc.pageIds.includes(id)) out.push({ path: `nodes.${id}`, message: "page is not in pageIds" });
    for (const c of n.children ?? []) {
      const child = nodes[c];
      if (!child) out.push({ path: `nodes.${id}.children`, message: `child ${c} does not exist` });
      else if (child.parentId !== id) out.push({ path: `nodes.${id}.children`, message: `child ${c} has another parent` });
    }
    if (n.type === "image" && n.assetId && !doc.assets?.[n.assetId])
      out.push({ path: `nodes.${id}.assetId`, message: `asset ${n.assetId} does not exist` });
  }
  for (const pid of doc.pageIds ?? []) {
    if (nodes[pid]?.type !== "page") out.push({ path: "pageIds", message: `${pid} is not a page` });
  }
  checkAssets(doc, out);
  // Cycle check: every node must reach a page by walking parents.
  for (const id of Object.keys(nodes)) {
    const seen = new Set<string>();
    let cur: ViewportNode | undefined = nodes[id];
    while (cur && cur.parentId !== null) {
      if (seen.has(cur.id)) {
        out.push({ path: `nodes.${id}`, message: "parent chain contains a cycle" });
        break;
      }
      seen.add(cur.id);
      cur = nodes[cur.parentId];
    }
  }
  return out;
}
