import * as p from "./parts";
import type { Scene } from "./model";
import { SAMPLE_MODEL } from "./webgl";
import { ACCENT as BLUE, BONE as SOFT, box, card, circle, CONTROL, INK, LINE, MUTED, PALE, PANEL, text, TINT, WHITE, type Spec } from "./spec";

/**
 * Ready-made components. Each is one entry with named properties (Type, Size,
 * State…) rather than a separate component per look. The first value of a
 * property is the default.
 */

export type Group = "Basics" | "Navigation" | "Sections" | "Footers" | "Widgets" | "Ecommerce" | "Dashboard";
export const GROUPS: readonly Group[] = ["Basics", "Navigation", "Sections", "Footers", "Widgets", "Ecommerce", "Dashboard"];
export type Variant = Record<string, string>;

export interface Property {
  name: string;
  values: readonly string[];
}

export interface Insertable {
  key: string;
  label: string;
  group: Group;
  properties: readonly Property[];
  /** Full-width parts stack down a web page instead of landing where dropped. */
  section?: boolean;
  /** Where it belongs when added without pointing at a place. */
  place?: "top" | "bottom" | "left";
  spec: (variant?: Variant) => Spec;
}

interface Extra {
  props?: Record<string, readonly string[]>;
  section?: boolean;
  place?: "top" | "bottom" | "left";
}

const withScene = (spec: Spec, scene: Scene): Spec => ((spec.props.scene = scene), spec);

function part(group: Group, key: string, label: string, make: (v: Variant) => Spec, extra: Extra = {}): Insertable {
  const properties = Object.entries(extra.props ?? {}).map(([name, values]) => ({ name, values }));
  const defaults = Object.fromEntries(properties.map((q) => [q.name, q.values[0]!]));
  return { key, label, group, properties, section: extra.section, place: extra.place, spec: (v) => make({ ...defaults, ...v }) };
}
const sec = { section: true } as const;
const fill = { textAutoResize: "height", horizontalSizing: "fill" } as const;

// ---------- basics

const stackBox = (name: string, width: number, direction: "vertical" | "horizontal", kids: Spec[], gap = 16, pad = 24) => box(name, { width, stack: direction, gap, pad, radius: PANEL, fill: WHITE, line: LINE }, kids);
const slot = (width: number, height: number, name = "Slot") => box(name, { width, height, radius: CONTROL, fill: SOFT });

const columns = (count: number) => {
  const width = Math.floor((960 - 24 * (count - 1)) / count);
  return box("Columns", { stack: "horizontal", gap: 24 }, Array.from({ length: count }, (_, i) => box(`Column ${i + 1}`, { width, stack: "vertical", gap: 12 }, [slot(width, 120), p.wrapped("Words", "Something about this column.", 15, MUTED)])));
};

const basics = [
  part("Basics", "container", "Container", (v) => stackBox("Container", v.Width === "Narrow" ? 480 : v.Width === "Wide" ? 1200 : 768, "vertical", [slot(v.Width === "Narrow" ? 432 : v.Width === "Wide" ? 1152 : 720, 160)]), { props: { Width: ["Medium", "Narrow", "Wide"] } }),
  part("Basics", "grid", "Grid", (v) => {
    const n = Number(v.Columns);
    const width = Math.floor((960 - 16 * (n - 1)) / n);
    const line = (r: number) => box(`Row ${r}`, { stack: "horizontal", gap: 16 }, Array.from({ length: n }, (_, i) => slot(width, 140, `Cell ${i + 1}`)));
    return box("Grid", { stack: "vertical", gap: 16 }, Array.from({ length: Number(v.Rows) }, (_, i) => line(i + 1)));
  }, { props: { Columns: ["3", "2", "4"], Rows: ["2", "1", "3"] } }),
  part("Basics", "flex", "Flex layout", (v) => box("Flex layout", { stack: v.Direction === "Column" ? "vertical" : "horizontal", gap: 16, pad: 16, radius: PANEL, line: LINE }, [slot(200, 120, "Item 1"), slot(200, 120, "Item 2"), slot(200, 120, "Item 3")]), { props: { Direction: ["Row", "Column"] } }),
  part("Basics", "columns", "Columns", (v) => columns(Number(v.Count)), { props: { Count: ["2", "3", "4"] } }),
  part("Basics", "model", "3D model", () => withScene(box("3D model", { width: 560, height: 420 }), { kind: "model", assetId: SAMPLE_MODEL, yaw: 35, pitch: 25, spin: true })),
  part("Basics", "backdrop", "3D backdrop", () => withScene(box("Backdrop section", { width: 1440, height: 560, stack: "vertical", gap: 16, pad: 64, fill: "#0B0D12", align: "center" }, [text("Title", "Something in motion", 56, WHITE, 700), text("Line", "Say what you do while the background moves.", 20, "#C9CFDB")]), { kind: "backdrop", preset: "aurora", colors: ["#509DFC", "#B44CFF"] }), { section: true }),
  part("Basics", "spacer", "Spacer", (v) => box("Spacer", { width: 320, height: Number(v.Height) }), { props: { Height: ["48", "16", "24", "96"] } }),
  part("Basics", "divider", "Divider", (v) => box("Divider", { width: 640, height: v.Weight === "Thick" ? 4 : 1, fill: LINE }), { props: { Weight: ["Thin", "Thick"] } }),
  part("Basics", "heading", "Heading", (v) => text("Heading", "Your heading", v.Level === "Page" ? 64 : v.Level === "Small" ? 24 : 48, INK, 700), { props: { Level: ["Section", "Page", "Small"] } }),
  part("Basics", "text", "Paragraph", (v) => text("Text", "Double-click to edit this text", v.Size === "Large" ? 22 : v.Size === "Small" ? 14 : 18, INK), { props: { Size: ["Medium", "Small", "Large"] } }),
  part("Basics", "rich-text", "Rich text", () => box("Rich text", { width: 640, stack: "vertical", gap: 16 }, [p.wrapped("Heading", "A heading for this part", 28, INK, 600), p.wrapped("Paragraph", "Write the first thing the reader needs to know.", 17, MUTED), p.wrapped("Point one", "•  A point worth making", 17, INK), p.wrapped("Point two", "•  Another one", 17, INK)])),
  part("Basics", "video", "Video", () => box("Video", { width: 640, height: 360, radius: PANEL, fill: INK }, [circle("Play button", 88, WHITE, 276, 136), p.glyph("Play", 32, INK, 308, 164)])),
  part("Basics", "icon", "Icon", (v) => p.glyph(v.Symbol!, Number(v.Size), BLUE), { props: { Symbol: p.GLYPH_NAMES, Size: ["32", "16", "24", "64"] } }),
  part("Basics", "button", "Button", (v) => p.makeButton("Click me", v.Type, v.Size, v.State, v.Icon), { props: { Type: ["Primary", "Secondary", "Outline", "Ghost"], Size: ["Medium", "Small", "Large"], State: ["Default", "Hover", "Pressed", "Disabled"], Icon: ["No", "Yes"] } }),
  part("Basics", "link", "Link", (v) => {
    const spec = text("Link", "Read more", 16, v.State === "Hover" ? INK : BLUE, 500);
    if (v.Underline === "Yes") spec.props.textStyle = { ...spec.props.textStyle!, underline: "solid" };
    return spec;
  }, { props: { State: ["Default", "Hover"], Underline: ["Yes", "No"] } }),
  part("Basics", "badge", "Badge", (v) => p.badgePill("New", v.Tone === "Neutral" ? SOFT : v.Tone === "Solid" ? BLUE : TINT, v.Tone === "Neutral" ? INK : v.Tone === "Solid" ? WHITE : BLUE), { props: { Tone: ["Soft", "Solid", "Neutral"] } }),
  part("Basics", "avatar", "Avatar", (v) => circle("Avatar", v.Size === "Large" ? 96 : v.Size === "Small" ? 40 : 64, p.GREY), { props: { Size: ["Medium", "Small", "Large"] } }),
  part("Basics", "circle", "Shape", (v) => (v.Shape === "Rectangle" ? { type: "rectangle", kids: [], props: { name: "Box", width: 200, height: 140, cornerRadius: PANEL, fills: circle("", 0, BLUE).props.fills } } : circle("Circle", 140, "#22D3EE")), { props: { Shape: ["Circle", "Rectangle"] } }),
];

// ---------- navigation

const links = (color: string, words = ["Work", "About", "Pricing", "Contact"]) => p.row("Links", 36, words.map((w) => p.link(w, color)));

function navbar(v: Variant): Spec {
  const type = v.Type!;
  const dark = type === "Dark";
  const ink = dark ? WHITE : INK;
  const quiet = dark ? PALE : MUTED;
  const bar = (kids: Spec[]) => box("Navbar", { width: 1440, height: 80, stack: "horizontal", pad: [0, 120], fill: dark ? INK : type === "Transparent" ? undefined : WHITE, line: dark || type === "Transparent" ? undefined : LINE, primary: "space-between", counter: "center" }, kids);
  const actions = p.row("Actions", 16, [p.link("Log in", ink), p.makeButton("Get started")]);
  if (type === "Centred logo") return bar([links(quiet, ["Work", "About"]), p.brand(ink), actions]);
  if (type === "Split") return bar([p.row("Left", 48, [p.brand(ink), links(quiet)]), actions]);
  return bar([p.brand(ink), links(quiet), p.makeButton("Get started")]);
}

const NAV_ICONS: Record<string, string> = { Home: "Home", Projects: "Folder", Messages: "Chat", Settings: "Gear" };
const navItem = (label: string, on = false) =>
  box(label, { width: 224, stack: "horizontal", gap: 12, pad: [11, 14], radius: CONTROL, fill: on ? TINT : undefined, counter: "center" }, [p.glyph(NAV_ICONS[label] ?? "Star", 18, on ? BLUE : MUTED), text("Label", label, 15, on ? BLUE : INK, on ? 600 : 400)]);
const sidebar = (on = "Home") => box("Sidebar", { width: 256, height: 800, stack: "vertical", gap: 6, pad: [24, 16], fill: SOFT }, [p.brand(INK), box("Space", { width: 224, height: 16 }), ...["Home", "Projects", "Messages", "Settings"].map((l) => navItem(l, l === on))]);

const marker = (shown: boolean) => {
  const spec = box("Marker", { width: 64, height: 2, fill: BLUE });
  spec.props.visible = shown;
  return spec;
};

const tabs = (v: Variant) => {
  const picked = Number(v.Selected ?? 0);
  const under = v.Type === "Underline";
  const tab = (label: string, on: boolean) =>
    box(label, { stack: "vertical", gap: 8, pad: under ? [8, 4] : [9, 22], radius: CONTROL, fill: on && !under ? WHITE : undefined, counter: "center" }, [text("Label", label, 15, on ? INK : MUTED, on ? 600 : 500), ...(under ? [marker(on)] : [])]);
  return box("Tabs", { stack: "horizontal", gap: under ? 24 : 4, pad: under ? 0 : 4, radius: 12, fill: under ? undefined : SOFT }, ["Overview", "Details", "Reviews"].map((l, i) => tab(l, i === picked)));
};

const pageNumber = (label: string, on = false) => box(`Page ${label}`, { width: 40, height: 40, stack: "horizontal", radius: CONTROL, fill: on ? BLUE : WHITE, line: on ? undefined : LINE, align: "center" }, [text("Label", label, 14, on ? WHITE : INK, 500)]);

const navigation = [
  part("Navigation", "navbar", "Navbar", navbar, { props: { Type: ["Simple", "Centred logo", "Split", "Transparent", "Dark"] }, section: true, place: "top" }),
  part("Navigation", "sidebar", "Sidebar", (v) => sidebar(v.Selected), { props: { Selected: ["Home", "Projects", "Messages", "Settings"] }, place: "left" }),
  part("Navigation", "breadcrumbs", "Breadcrumbs", () => p.row("Breadcrumbs", 12, [p.link("Home"), p.link("/", p.FAINT), p.link("Projects"), p.link("/", p.FAINT), text("Current", "This page", 16, INK, 600)])),
  part("Navigation", "theme-switch", "Dark mode switch", () => {
    const sun = p.glyph("Sun", 20, INK, 10, 10);
    sun.props.visible = false;
    return box("Dark mode switch", { width: 40, height: 40, radius: 20, fill: SOFT }, [p.glyph("Moon", 20, INK, 10, 10), sun]);
  }),
  part("Navigation", "tabs", "Tabs", tabs, { props: { Type: ["Pill", "Underline"] } }),
  part("Navigation", "pagination", "Pagination", (v) => p.row("Pagination", 8, [p.makeButton("Previous", "Outline", "Small"), ...["1", "2", "3"].map((n) => pageNumber(n, n === v.Page)), p.makeButton("Next", "Outline", "Small")]), { props: { Page: ["1", "2", "3"] } }),
];

// ---------- sections

function hero(v: Variant): Spec {
  const actions = p.row("Actions", 12, [p.makeButton("Get started"), p.outline("See how it works")]);
  if (v.Type === "Split")
    return box("Hero section", { width: 1440, stack: "horizontal", gap: 80, pad: [104, 120], fill: WHITE, counter: "center" }, [
      box("Words", { width: 560, stack: "vertical", gap: 24 }, [text("Headline", "Show, then tell.", 72, INK, 600, fill), p.wrapped("Supporting line", "Put your best picture on the right and say what it is here.", 20, MUTED), actions]),
      p.picture(560, 460),
    ]);
  if (v.Type === "Image background")
    return box("Hero section", { width: 1440, height: 720, stack: "vertical", gap: 24, pad: [104, 120], fill: INK, primary: "center", counter: "center" }, [
      text("Headline", "Say what you do.", 88, WHITE, 600),
      text("Supporting line", "Drop a large picture behind these words.", 21, PALE),
      p.makeButton("Get started"),
    ]);
  return p.section("Hero section", SOFT, [
    text("Headline", "Say what you do.", 88, INK, 600),
    text("Supporting line", "One clear sentence about why it matters to your visitor.", 21, MUTED),
    actions,
    p.picture(1200, 460),
  ], 28);
}

const three = [["Made for you", "Describe the first thing people get from working with you."], ["Quick to start", "Explain how little it takes to begin."], ["Here to help", "Tell them who answers when they get stuck."]] as const;

function features(v: Variant): Spec {
  if (v.Type === "Icon grid") {
    const item = (name: string, i: number) => box(name, { width: 380, stack: "vertical", gap: 10 }, [p.glyph(p.GLYPH_NAMES[i]!, 28, BLUE), p.wrapped("Item title", name, 19, INK, 600), p.wrapped("Item text", "One line that explains it.", 15, MUTED)]);
    const line = (names: string[], from: number) => p.tiles("Row", names.map((n, i) => item(n, from + i)));
    return p.section("Feature section", WHITE, [p.title("Everything you need"), line(["Simple", "Fast", "Yours"], 0), line(["Shared", "Safe", "Open"], 3)], 48);
  }
  if (v.Type === "Alternating") {
    const words = (i: number) => box("Words", { width: 520, stack: "vertical", gap: 16 }, [p.wrapped("Item title", three[i]![0], 36, INK, 600), p.wrapped("Item text", three[i]![1], 18, MUTED), p.outline("Learn more")]);
    const line = (i: number) => box(`Row ${i + 1}`, { width: 1200, stack: "horizontal", gap: 80, counter: "center" }, i % 2 ? [p.picture(600, 360), words(i)] : [words(i), p.picture(600, 360)]);
    return p.section("Feature section", WHITE, [line(0), line(1)], 80);
  }
  return box("Feature section", { width: 1440, stack: "vertical", gap: 48, pad: [104, 120], fill: WHITE }, [p.title("Why people choose us"), p.row("Cards", 30, three.map(([t, b]) => card(t, b, 380)))]);
}

const stat = (value: string, label: string, ink: string, quiet: string) => box(label, { width: 300, stack: "vertical", gap: 6, counter: "center" }, [text("Value", value, 72, ink, 600), text("Label", label, 17, quiet)]);

const quoteCard = (i: number) => p.panel(`Quote ${i}`, 380, [p.wrapped("Quote", "“Put your customer's words here.”", 19, INK), p.person()], 24, 32);

const member = (n: number) => box(`Person ${n}`, { width: 260, stack: "vertical", gap: 12, counter: "center" }, [circle("Photo", 160, p.GREY), text("Person name", "Name", 20, INK, 600), text("Role", "What they do", 15, MUTED)]);

const plan = (name: string, price: string, line: string, featured = false) =>
  box(`${name} plan`, { width: 380, stack: "vertical", gap: 18, pad: 36, radius: PANEL, fill: featured ? INK : WHITE, line: featured ? undefined : LINE }, [
    text("Plan", name, 20, featured ? WHITE : INK, 600),
    text("Price", price, 56, featured ? WHITE : INK, 600),
    p.wrapped("What you get", line, 16, featured ? PALE : MUTED),
    p.makeButton("Choose"),
  ]);

const question = (q: string, a: string | null) => box(q, { width: 900, stack: "vertical", gap: 8, pad: 28, radius: PANEL, fill: WHITE, line: LINE }, [p.spread("Line", 844, [text("Question", q, 20, INK, 600), p.glyph("Plus", 14, MUTED)]), p.wrapped("Answer", a ?? "Answer in one or two plain sentences.", 16, MUTED, 400, a !== null)]);
/** Which question shows its answer, counting from 1; 0 shows none. */
const questions = (open: number) => ["How does it work?", "What does it cost?", "How do I start?"].map((q, i) => question(q, i + 1 === open ? "Answer in one or two plain sentences." : null));
const accordion = (open: number, style = "First open") => {
  const spec = box("Accordion", { stack: "vertical", gap: 8 }, questions(open));
  spec.props.component = { key: "accordion", variant: { State: style }, style: "clean" };
  return spec;
};

const step = (name: string, line: string) => box(name, { width: 380, stack: "vertical", gap: 12 }, [box("Marker", { width: 380, height: 4, radius: 2, fill: BLUE }), p.wrapped("Step title", name, 22, INK, 600), p.wrapped("Step text", line, 16, MUTED)]);

const contactFields = (width: number) => [p.field("Your name", "Name", width), p.field("Email", "you@example.com", width), p.field("Message", "What can we help with?", width, "Empty", 130), p.makeButton("Send message")];

const emailRow = (dark = false) => p.row("Email row", 8, [box("Email", { width: 320, height: 44, stack: "vertical", pad: [11, 16], radius: CONTROL, fill: WHITE, line: dark ? undefined : LINE }, [text("Hint", "you@example.com", 15, p.FAINT)]), p.makeButton("Subscribe")]);

const post = (i: number) => box(`Post ${i}`, { width: 380, stack: "vertical", gap: 12 }, [p.picture(380, 230), p.wrapped("Date", "Date", 13, MUTED), p.wrapped("Post title", "A headline for this article", 21, INK, 600), p.wrapped("Summary", "One or two lines about what it says.", 15, MUTED)]);

const work = (w: number, h: number, i: number) => box(`Project ${i}`, { width: w, stack: "vertical", gap: 12 }, [p.picture(w, h), p.wrapped("Project name", "Project name", 18, INK, 600), p.wrapped("Kind", "What you did", 14, MUTED)]);

function cta(v: Variant): Spec {
  if (v.Type === "Card")
    return p.section("Call to action", WHITE, [box("Panel", { width: 1200, stack: "vertical", gap: 20, pad: 64, radius: PANEL, fill: SOFT, counter: "center" }, [p.title("Ready when you are."), text("Line", "One sentence that makes starting easy.", 20, MUTED), p.makeButton("Start now")])]);
  if (v.Type === "Side by side")
    return box("Call to action", { width: 1440, stack: "horizontal", pad: [72, 120], fill: INK, primary: "space-between", counter: "center" }, [text("Title", "Ready when you are.", 44, WHITE, 600), p.makeButton("Start now", "Primary", "Large")]);
  return p.section("Call to action", BLUE, [text("Title", "Ready when you are.", 64, WHITE, 600), text("Line", "One sentence that makes starting easy.", 20, WHITE), p.makeButton("Start now", "Outline")], 28);
}

const sections = [
  part("Sections", "hero", "Hero", hero, { props: { Type: ["Centred", "Split", "Image background"] }, ...sec }),
  part("Sections", "features", "Features", features, { props: { Type: ["Three columns", "Icon grid", "Alternating"] }, ...sec }),
  part("Sections", "logos", "Logo cloud", () => p.section("Logo section", WHITE, [text("Title", "In good company", 20, MUTED, 500), p.tiles("Logos", [1, 2, 3, 4, 5].map((i) => box(`Logo ${i}`, { width: 180, height: 56, stack: "horizontal", radius: CONTROL, fill: SOFT, align: "center" }, [text("Name", "Logo", 16, p.FAINT, 600)])))]), sec),
  part("Sections", "stats", "Numbers", (v) => {
    const dark = v.Type === "Dark";
    const one = (l: string) => stat("00", l, dark ? WHITE : INK, dark ? PALE : MUTED);
    return box("Numbers section", { width: 1440, stack: "horizontal", gap: 80, pad: [90, 120], fill: dark ? INK : SOFT, primary: "center" }, [one("Projects finished"), one("Happy clients"), one("Years doing this")]);
  }, { props: { Type: ["Dark", "Light"] }, ...sec }),
  part("Sections", "testimonial", "Testimonials", (v) =>
    v.Type === "Three cards"
      ? p.section("Testimonial section", SOFT, [p.title("What people say"), p.tiles("Quotes", [quoteCard(1), quoteCard(2), quoteCard(3)])], 48)
      : p.section("Testimonial section", SOFT, [text("Quote", "“Put your customer's words here.”", 48, INK, 600), p.person()]), { props: { Type: ["Single", "Three cards"] }, ...sec }),
  part("Sections", "team", "Team", () => p.section("Team section", WHITE, [p.title("Meet the team"), p.tiles("People", [1, 2, 3, 4].map(member))], 48), sec),
  part("Sections", "gallery", "Gallery", () => p.section("Gallery section", WHITE, [p.title("Gallery"), p.tiles("Row one", [p.picture(380, 280), p.picture(380, 280), p.picture(380, 280)]), p.tiles("Row two", [p.picture(585, 340), p.picture(585, 340)])], 30), sec),
  part("Sections", "portfolio", "Portfolio", () => p.section("Portfolio section", WHITE, [p.title("Selected work"), p.tiles("Projects", [work(585, 400, 1), work(585, 400, 2)])], 48), sec),
  part("Sections", "pricing", "Pricing", (v) =>
    p.section("Pricing section", WHITE, [p.title("Pick your plan"), p.tiles("Plans", v.Type === "One plan" ? [plan("Studio", "$19", "The one plan, with everything in it.", true)] : [plan("Starter", "$0", "What someone gets for nothing."), plan("Studio", "$19", "The plan most people should take.", true), plan("Team", "$49", "For people working together.")])]), { props: { Type: ["Three plans", "One plan"] }, ...sec }),
  part("Sections", "faq", "Questions", () => p.section("Questions section", WHITE, [p.title("Common questions"), accordion(1)], 16), sec),
  part("Sections", "steps", "How it works", () => p.section("Steps section", SOFT, [p.title("How it works"), p.tiles("Steps", [step("Tell us", "What you need, in your own words."), step("We make it", "You see it early and often."), step("You launch", "We stay close afterwards.")])], 48), sec),
  part("Sections", "cta", "Call to action", cta, { props: { Type: ["Banner", "Card", "Side by side"] }, ...sec }),
  part("Sections", "contact", "Contact section", () => p.section("Contact section", WHITE, [p.title("Say hello"), ...contactFields(560)], 20), sec),
  part("Sections", "newsletter", "Newsletter", () => p.section("Newsletter section", SOFT, [p.title("Stay in the loop"), text("Line", "An email now and then. Leave whenever you like.", 18, MUTED), emailRow()], 20), sec),
  part("Sections", "blog", "Blog preview", () => p.section("Blog section", WHITE, [p.title("From the blog"), p.tiles("Posts", [post(1), post(2), post(3)])], 48), sec),
];

// ---------- footers

const linkList = (heading: string, words: string[], ink: string, quiet: string) => box(heading, { width: 200, stack: "vertical", gap: 14 }, [text("Heading", heading, 15, ink, 600), ...words.map((w) => p.link(w, quiet))]);

function footer(v: Variant): Spec {
  const type = v.Type!;
  const dark = type === "Dark" || type === "Columns";
  const ink = dark ? WHITE : INK;
  const quiet = dark ? PALE : MUTED;
  const about = (width: number) => box("About", { width, stack: "vertical", gap: 16 }, [p.brand(ink), p.wrapped("Line", "One sentence about what you do.", 16, quiet)]);
  const lists = [linkList("Product", ["Features", "Pricing", "Updates"], ink, quiet), linkList("Company", ["About", "Work", "Contact"], ink, quiet), linkList("Legal", ["Privacy", "Terms"], ink, quiet)];
  if (type === "Minimal") return box("Footer", { width: 1440, stack: "horizontal", pad: [32, 120], fill: SOFT, primary: "space-between", counter: "center" }, [text("Credit", "© Your brand", 15, MUTED), links(MUTED, ["Privacy", "Terms", "Contact"])]);
  if (type === "Simple") return p.section("Footer", WHITE, [p.brand(INK), links(MUTED), text("Credit", "© Your brand", 14, MUTED)], 24);
  if (type === "Social")
    return p.section("Footer", SOFT, [p.brand(INK), links(MUTED), p.row("Social links", 12, ["Instagram", "LinkedIn", "YouTube"].map((s) => p.outline(s))), text("Credit", "© Your brand", 14, MUTED)], 24);
  if (type === "Newsletter")
    return box("Footer", { width: 1440, stack: "horizontal", gap: 80, pad: [80, 120], fill: SOFT }, [box("Sign up", { width: 520, stack: "vertical", gap: 16 }, [p.brand(INK), p.wrapped("Line", "Get the occasional update.", 16, MUTED), emailRow()]), ...lists.slice(0, 2)]);
  return box("Footer", { width: 1440, stack: "horizontal", gap: 80, pad: [80, 120], fill: dark ? INK : WHITE }, [about(320), ...lists]);
}

const footers = [part("Footers", "footer", "Footer", footer, { props: { Type: ["Columns", "Simple", "Newsletter", "Social", "Dark", "Minimal"] }, section: true, place: "bottom" })];

// ---------- widgets

const TONES: Record<string, [string, string]> = { Info: [TINT, BLUE], Success: ["#E5F5EC", p.GOOD], Warning: ["#FDF3DC", p.WARN], Error: ["#FDE8E6", p.DANGER] };
const tones = Object.keys(TONES);

const checkbox = (v: Variant) => {
  const s = v.State!;
  const on = s === "Checked" || s === "Mixed";
  const spec = p.row("Checkbox", 10, [
    box("Box", { width: 20, height: 20, radius: 5, fill: on ? BLUE : WHITE, line: s === "Error" ? p.DANGER : on ? undefined : LINE }, s === "Checked" ? [p.glyph("Check", 14, WHITE, 3, 3)] : s === "Mixed" ? [box("Dash", { x: 5, y: 9, width: 10, height: 2, fill: WHITE })] : []),
    text("Label", "I agree", 15, s === "Error" ? p.DANGER : INK),
  ]);
  if (s === "Disabled") spec.props.opacity = 0.45;
  return spec;
};

const accountForm = (heading: string, action: string, fields: Spec[]) => p.panel(heading, 400, [text("Title", heading, 28, INK, 600), ...fields, p.makeButton(action)], 18, 36);

const menuItem = (label: string, on = false) => box(label, { width: 224, stack: "horizontal", pad: [10, 12], radius: 6, fill: on ? SOFT : undefined }, [text("Label", label, 15, INK)]);

const menu = (shown: boolean) => {
  const spec = p.panel("Menu", 240, [menuItem("Edit", true), menuItem("Duplicate"), menuItem("Archive")], 2, 8);
  spec.props.visible = shown;
  return spec;
};

const widgets = [
  part("Widgets", "search", "Search bar", (v) => box("Search bar", { width: 420, stack: "horizontal", gap: 12, pad: [14, 20], radius: CONTROL, fill: WHITE, line: v.State === "Focused" ? BLUE : LINE, counter: "center" }, [p.glyph("Search", 18, MUTED), text("Hint", v.State === "Filled" ? "Your search" : "Search", 16, v.State === "Filled" ? INK : p.FAINT)]), { props: { State: ["Empty", "Focused", "Filled"] } }),
  part("Widgets", "field", "Input field", (v) => p.field("Label", "Type here", 320, v.State), { props: { State: ["Empty", "Filled", "Focused", "Error", "Disabled", "Read-only"] } }),
  part("Widgets", "checkbox", "Checkbox", checkbox, { props: { State: ["Unchecked", "Checked", "Mixed", "Error", "Disabled"] } }),
  part("Widgets", "toggle", "Toggle", (v) => box("Toggle", { width: 52, height: 30, radius: 999, fill: v.State === "On" ? BLUE : p.GREY }, [circle("Knob", 24, WHITE, v.State === "On" ? 25 : 3, 3)]), { props: { State: ["On", "Off"] } }),
  part("Widgets", "contact-form", "Contact form", () => p.panel("Contact form", 480, contactFields(424), 18, 28)),
  part("Widgets", "sign-in", "Login form", () => accountForm("Welcome back", "Log in", [p.field("Email", "you@example.com", 328), p.field("Password", "••••••••", 328)])),
  part("Widgets", "sign-up", "Signup form", () => accountForm("Create your account", "Sign up", [p.field("Your name", "Name", 328), p.field("Email", "you@example.com", 328), p.field("Password", "At least 8 characters", 328)])),
  part("Widgets", "accordion", "Accordion", (v) => box("Accordion", { stack: "vertical", gap: 8 }, questions(v.Open ? Number(v.Open) : v.State === "First open" ? 1 : 0)), { props: { State: ["All closed", "First open"] } }),
  part("Widgets", "modal", "Modal", () => box("Modal backdrop", { width: 720, height: 420, stack: "vertical", fill: "#585E69", radius: PANEL, align: "center" }, [p.panel("Dialog", 420, [p.wrapped("Title", "Are you sure?", 24, INK, 600), p.wrapped("Line", "Say what will happen.", 16, MUTED), p.row("Actions", 8, [p.outline("Cancel"), p.makeButton("Confirm")])], 16, 32)])),
  part("Widgets", "dropdown", "Dropdown", (v) => box("Dropdown", { stack: "vertical", gap: 8 }, [p.makeButton("Options", "Outline"), menu(v.State === "Open")]), { props: { State: ["Closed", "Open"] } }),
  part("Widgets", "tooltip", "Tooltip", () => box("Tooltip", { stack: "horizontal", pad: [8, 12], radius: 6, fill: INK }, [text("Label", "A short, helpful hint", 13, WHITE, 500)])),
  part("Widgets", "notice", "Alert", (v) => {
    const [ground, accent] = TONES[v.Tone!]!;
    return box("Notice", { width: 460, stack: "horizontal", gap: 14, pad: 18, radius: CONTROL, fill: ground, counter: "center" }, [p.glyph("Info", 22, accent), text("Message", "Something your visitor should know.", 15, INK, 500)]);
  }, { props: { Tone: tones } }),
  part("Widgets", "toast", "Toast", (v) => box("Toast", { width: 360, stack: "horizontal", gap: 14, pad: 16, radius: CONTROL, fill: INK, counter: "center" }, [p.glyph(v.Tone === "Success" ? "Check" : "Info", 20, TONES[v.Tone!]![1]), text("Message", "Your changes were saved.", 15, WHITE, 500)]), { props: { Tone: ["Success", "Info", "Warning", "Error"] } }),
  part("Widgets", "progress", "Progress bar", (v) => box("Progress bar", { width: 360, height: 10, radius: 999, fill: SOFT }, Number(v.Value) ? [box("Done", { width: (360 * Number(v.Value)) / 100, height: 10, radius: 999, fill: BLUE })] : []), { props: { Value: ["50", "0", "25", "75", "100"] } }),
  part("Widgets", "carousel", "Carousel", () => box("Carousel", { stack: "vertical", gap: 16, counter: "center" }, [p.row("Slides", 20, [p.picture(160, 300), p.picture(640, 360), p.picture(160, 300)]), p.row("Dots", 8, [circle("Dot 1", 8, BLUE), circle("Dot 2", 8, p.GREY), circle("Dot 3", 8, p.GREY)])])),
  part("Widgets", "player", "Video player", () => box("Video player", { width: 720, height: 450, radius: PANEL, fill: INK }, [circle("Play button", 88, WHITE, 316, 160), p.glyph("Play", 32, INK, 348, 188), box("Track", { x: 24, y: 416, width: 672, height: 4, radius: 2, fill: "#585E69" }), box("Played", { x: 24, y: 416, width: 220, height: 4, radius: 2, fill: BLUE })])),
  part("Widgets", "map", "Map", () => box("Map", { width: 640, height: 400, radius: PANEL, fill: SOFT, line: LINE }, [box("Road", { x: 0, y: 140, width: 640, height: 18, fill: WHITE }), box("Cross road", { x: 250, y: 0, width: 18, height: 400, fill: WHITE }), box("Park", { x: 360, y: 210, width: 210, height: 130, radius: CONTROL, fill: "#D9EBDD" }), circle("Pin", 28, BLUE, 245, 135)])),
  part("Widgets", "cookie", "Cookie notice", () => p.panel("Cookie notice", 440, [p.wrapped("Title", "Cookies", 18, INK, 600), p.wrapped("Line", "Say what you store and why.", 15, MUTED), p.row("Actions", 8, [p.makeButton("Accept", "Primary", "Small"), p.makeButton("Only necessary", "Outline", "Small")])], 12, 24)),
  part("Widgets", "card", "Card", () => card("Card title", "Say something useful in a sentence or two.")),
];

// ---------- ecommerce

const product = (width: number, badge: boolean, name = "Product card") =>
  box(name, { width, stack: "vertical", gap: 10, pad: 12, radius: PANEL, fill: WHITE, line: LINE }, [p.picture(width - 24, width - 24, "Product picture", CONTROL), ...(badge ? [p.badgePill("Bestseller")] : []), p.wrapped("Product name", "Product name", 16, INK, 600), p.wrapped("Price", "$00", 15, MUTED)]);

const cartLine = (i: number) => p.spread(`Item ${i}`, 424, [p.row("Product", 14, [p.picture(64, 64, "Picture", CONTROL), p.column("Words", 4, [text("Product name", "Product name", 15, INK, 600), text("Quantity", "Quantity 1", 13, MUTED)])]), text("Price", "$00", 15, INK, 600)]);

const filterGroup = (name: string, options: string[]) => box(name, { width: 216, stack: "vertical", gap: 10 }, [text("Heading", name, 14, INK, 600), ...options.map((o) => p.row(o, 8, [box("Box", { width: 16, height: 16, radius: 4, fill: WHITE, line: LINE }), text("Label", o, 14, MUTED)]))]);

const review = (i: number) => p.panel(`Review ${i}`, 560, [p.row("Stars", 4, [1, 2, 3, 4, 5].map((n) => p.glyph("Star", 16, n <= 4 ? BLUE : p.GREY))), p.wrapped("Review", "Put a customer's review here.", 16, INK), p.person()], 14, 24);

const ecommerce = [
  part("Ecommerce", "product", "Product card", (v) => product(v.Size === "Small" ? 220 : 300, v.Badge === "Yes"), { props: { Badge: ["Yes", "No"], Size: ["Medium", "Small"] } }),
  part("Ecommerce", "product-grid", "Product grid", () => p.section("Product section", WHITE, [p.title("Shop"), p.tiles("Products", [1, 2, 3, 4].map((i) => product(277, i === 1, `Product ${i}`)), 30)], 48), sec),
  part("Ecommerce", "product-details", "Product details", () => box("Product section", { width: 1440, stack: "horizontal", gap: 64, pad: [80, 120], fill: WHITE }, [p.picture(620, 620), box("Details", { width: 516, stack: "vertical", gap: 20 }, [p.wrapped("Product name", "Product name", 40, INK, 600), p.wrapped("Price", "$00", 26, INK), p.wrapped("Description", "What it is, what it is made of and who it suits.", 17, MUTED), p.row("Sizes", 8, ["S", "M", "L"].map((s, i) => pageNumber(s, i === 1))), p.makeButton("Add to cart", "Primary", "Large")])]), sec),
  part("Ecommerce", "cart", "Shopping cart", () => p.panel("Shopping cart", 480, [text("Title", "Your cart", 24, INK, 600), cartLine(1), cartLine(2), box("Line", { width: 424, height: 1, fill: LINE }), p.spread("Total", 424, [text("Label", "Total", 17, INK, 600), text("Value", "$00", 17, INK, 600)]), p.makeButton("Check out")], 18, 28)),
  part("Ecommerce", "categories", "Category cards", () => p.section("Category section", WHITE, [p.tiles("Categories", ["New in", "Popular", "Sale"].map((c) => box(c, { width: 380, stack: "vertical", gap: 14, counter: "center" }, [p.picture(380, 440), text("Category", c, 20, INK, 600)])))]), sec),
  part("Ecommerce", "filters", "Product filters", () => p.panel("Filters", 272, [filterGroup("Category", ["One", "Two", "Three"]), filterGroup("Price", ["Under $25", "$25 to $50", "Over $50"])], 24, 28)),
  part("Ecommerce", "reviews", "Reviews", () => box("Reviews", { stack: "vertical", gap: 16 }, [review(1), review(2)])),
  part("Ecommerce", "checkout", "Checkout form", () => p.panel("Checkout form", 520, [text("Title", "Checkout", 28, INK, 600), p.field("Email", "you@example.com", 464), p.field("Address", "Street and number", 464), p.row("City and code", 16, [p.field("City", "City", 290), p.field("Postcode", "0000", 158)]), p.makeButton("Place order", "Primary", "Large")], 18, 28)),
];

// ---------- dashboard

const metric = (v: Variant, name = "Number card") => {
  const trend = v.Trend ?? "Up";
  return box(name, { width: 280, stack: "vertical", gap: 8, pad: 24, radius: PANEL, fill: WHITE, line: LINE }, [text("Label", "This month", 14, MUTED), text("Value", "00", 40, INK, 600), text("Change", trend === "Up" ? "Up on last month" : trend === "Down" ? "Down on last month" : "Same as last month", 13, trend === "Up" ? p.GOOD : trend === "Down" ? p.DANGER : MUTED, 500)]);
};

const cell = (words: string, width: number, strong = false) => box(words, { width, stack: "vertical", pad: [12, 16] }, [text("Value", words, 14, strong ? INK : MUTED, strong ? 600 : 400)]);
const tableRow = (name: string, values: [string, string, string], head = false) => box(name, { width: 718, stack: "horizontal", fill: head ? SOFT : undefined, counter: "center" }, [cell(values[0], 358, !head), cell(values[1], 180), cell(values[2], 180)]);
const table = () => box("Data table", { width: 720, stack: "vertical", pad: 1, radius: PANEL, fill: WHITE, line: LINE }, [tableRow("Header", ["Name", "Status", "Amount"], true), ...[1, 2, 3, 4].map((i) => tableRow(`Row ${i}`, [`Item ${i}`, "Active", "$00"]))]);

const chart = (v: Variant) => {
  const heights = [90, 140, 110, 190, 160, 230];
  const across = v.Type === "Horizontal";
  return box("Chart", { width: 560, height: 340, radius: PANEL, fill: WHITE, line: LINE }, [
    text("Title", "Sales by month", 16, INK, 600, { x: 24, y: 20 }),
    ...heights.map((h, i) => (across ? box(`Bar ${i + 1}`, { x: 24, y: 64 + i * 44, width: h * 2, height: 28, radius: 4, fill: i === 5 ? BLUE : p.GREY }) : box(`Bar ${i + 1}`, { x: 40 + i * 84, y: 310 - h, width: 52, height: h, radius: 4, fill: i === 5 ? BLUE : p.GREY }))),
  ]);
};

const activity = (i: number) => p.row(`Entry ${i}`, 12, [circle("Photo", 36, p.GREY), p.column("Words", 2, [text("What", "Someone did something", 15, INK, 500), text("When", "A moment ago", 13, MUTED)])]);

const header = (width: number) => box("Dashboard header", { width, stack: "horizontal", pad: [20, 32], fill: WHITE, line: LINE, primary: "space-between", counter: "center" }, [text("Page title", "Overview", 24, INK, 600), p.row("Actions", 12, [p.makeButton("Export", "Outline", "Small"), p.makeButton("New", "Primary", "Small"), circle("Photo", 32, p.GREY)])]);

const settingRow = (label: string, on: boolean) => p.spread(label, 424, [text("Label", label, 15, INK), box("Toggle", { width: 52, height: 30, radius: 999, fill: on ? BLUE : p.GREY }, [circle("Knob", 24, WHITE, on ? 25 : 3, 3)])]);

const dashboard = [
  part("Dashboard", "dashboard-layout", "Sidebar layout", () => box("Dashboard", { width: 1440, stack: "horizontal", fill: WHITE }, [sidebar(), box("Main", { width: 1184, stack: "vertical" }, [header(1184), box("Content", { width: 1184, stack: "vertical", gap: 24, pad: 32 }, [p.tiles("Metrics", [1, 2, 3, 4].map((i) => metric({}, `Metric ${i}`)), 0), table()])])]), sec),
  part("Dashboard", "dashboard-header", "Dashboard header", () => header(1184)),
  part("Dashboard", "number", "Metric card", (v) => metric(v), { props: { Trend: ["Up", "Down", "Flat"] } }),
  part("Dashboard", "table", "Data table", table),
  part("Dashboard", "chart", "Chart", chart, { props: { Type: ["Bars", "Horizontal"] } }),
  part("Dashboard", "activity", "Activity feed", () => p.panel("Activity", 360, [text("Title", "Activity", 17, INK, 600), activity(1), activity(2), activity(3)], 18, 24)),
  part("Dashboard", "profile", "User profile card", () => box("Profile card", { width: 300, stack: "vertical", gap: 14, pad: 32, radius: PANEL, fill: WHITE, line: LINE, counter: "center" }, [circle("Photo", 96, p.GREY), text("Person name", "Name", 22, INK, 600), text("Role", "What they do", 15, MUTED), p.makeButton("Follow", "Outline")])),
  part("Dashboard", "settings", "Settings panel", () => p.panel("Settings", 480, [text("Title", "Settings", 22, INK, 600), settingRow("Email updates", true), settingRow("Weekly summary", false), p.field("Display name", "Name", 424), p.makeButton("Save changes")], 20, 28)),
];

export const INSERTABLES: readonly Insertable[] = [...basics, ...navigation, ...sections, ...footers, ...widgets, ...ecommerce, ...dashboard];

export const websiteParts = {
  navbar: () => navbar({ Type: "Simple" }),
  hero: () => hero({ Type: "Centred" }),
  features: () => features({ Type: "Three columns" }),
  testimonial: () => p.section("Testimonial section", SOFT, [text("Quote", "“Put your customer's words here.”", 48, INK, 600), p.person()]),
  callToAction: () => cta({ Type: "Banner" }),
  footer: () => footer({ Type: "Columns" }),
};
