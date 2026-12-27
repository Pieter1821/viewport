import { box, button, card, circle, text, type Spec } from "./spec";

/** Ready-made page parts. Words are placeholders for the user to replace: nothing here claims anything. */

const INK = "#0B0D12";
const MUTED = "#4B5262";
const SOFT = "#F2F4F7";
const BLUE = "#0A66FF";
const WHITE = "#FFFFFF";
const PALE = "#B9BFCC";

const wrapped = (name: string, characters: string, size: number, color: string) => text(name, characters, size, color, 400, { textAutoResize: "height", horizontalSizing: "fill" });
const link = (label: string, color = MUTED) => text(label, label, 16, color, 500);
const row = (name: string, gap: number, kids: Spec[]) => box(name, { stack: "horizontal", gap, counter: "center" }, kids);
const column = (name: string, gap: number, kids: Spec[]) => box(name, { stack: "vertical", gap }, kids);
const brand = (color: string) => row("Brand", 10, [circle("Logo", 28, BLUE), text("Name", "Your brand", 20, color, 700)]);

// ---------- navigation

const navbar = (ground: string, ink: string, quiet: string) =>
  box("Navbar", { width: 1440, height: 88, stack: "horizontal", pad: [0, 64], fill: ground, primary: "space-between", counter: "center" }, [
    brand(ink),
    row("Links", 40, [link("Work", quiet), link("About", quiet), link("Pricing", quiet), link("Contact", quiet)]),
    button("Get started"),
  ]);

const navItem = (label: string, on = false) =>
  box(label, { width: 224, stack: "horizontal", gap: 12, pad: [11, 14], radius: 10, fill: on ? "#E5EEFF" : undefined, counter: "center" }, [circle("Icon", 16, on ? BLUE : "#C5CAD3"), text("Label", label, 15, on ? BLUE : INK, on ? 600 : 400)]);

const sidebar = () => box("Sidebar", { width: 256, height: 800, stack: "vertical", gap: 6, pad: [24, 16], fill: SOFT }, [brand(INK), box("Space", { width: 224, height: 16 }), navItem("Home", true), navItem("Projects"), navItem("Messages"), navItem("Settings")]);

const tabs = () =>
  box("Tabs", { stack: "horizontal", gap: 4, pad: 4, radius: 999, fill: SOFT }, [
    box("Selected tab", { stack: "horizontal", pad: [9, 22], radius: 999, fill: WHITE }, [text("Label", "Overview", 15, INK, 600)]),
    ...["Details", "Reviews"].map((l) => box(l, { stack: "horizontal", pad: [9, 22] }, [link(l)])),
  ]);

const breadcrumbs = () => row("Breadcrumbs", 12, [link("Home"), link("/", "#9AA1AD"), link("Projects"), link("/", "#9AA1AD"), text("Current", "This page", 16, INK, 600)]);

// ---------- sections

const centred = (name: string, fill: string, kids: Spec[], gap = 28) => box(name, { width: 1440, stack: "vertical", gap, pad: [100, 150], fill, primary: "center", counter: "center" }, kids);

const splitIntro = () =>
  box("Split intro", { width: 1440, stack: "horizontal", gap: 80, pad: [100, 120], fill: WHITE, counter: "center" }, [
    box("Words", { width: 560, stack: "vertical", gap: 24 }, [
      text("Headline", "Show, then tell.", 72, INK, 700, { textAutoResize: "height", horizontalSizing: "fill" }),
      wrapped("Supporting line", "Put your best picture on the right and say what it is here.", 20, MUTED),
      button("See more"),
    ]),
    box("Picture goes here", { width: 560, height: 440, radius: 24, fill: "#DCE6F8" }, [circle("Sun", 90, WHITE, 400, 60), circle("Hill", 420, "#B8CCF5", -60, 270)]),
  ]);

const plan = (name: string, price: string, line: string, featured = false) =>
  box(`${name} plan`, { width: 360, stack: "vertical", gap: 18, pad: 36, radius: 24, fill: featured ? INK : SOFT }, [
    text("Plan", name, 20, featured ? WHITE : INK, 600),
    text("Price", price, 56, featured ? WHITE : INK, 700),
    wrapped("What you get", line, 16, featured ? PALE : MUTED),
    button("Choose", featured ? BLUE : INK),
  ]);

const pricing = () =>
  centred("Pricing section", WHITE, [
    text("Title", "Pick your plan", 48, INK, 700),
    box("Plans", { stack: "horizontal", gap: 30 }, [plan("Starter", "$0", "What someone gets for nothing."), plan("Studio", "$19", "The plan most people should take.", true), plan("Team", "$49", "For people working together.")]),
  ]);

const testimonial = () =>
  centred("Testimonial section", SOFT, [
    text("Quote", "“Put your customer's words here.”", 48, INK, 600),
    row("Person", 14, [circle("Photo", 56, "#C5CAD3"), column("Who", 2, [text("Person name", "Customer name", 17, INK, 600), text("Role", "Their role", 15, MUTED)])]),
  ]);

const question = (q: string, a: string) => box(q, { width: 900, stack: "vertical", gap: 8, pad: 28, radius: 16, fill: SOFT }, [text("Question", q, 20, INK, 600), wrapped("Answer", a, 16, MUTED)]);

const faq = () =>
  centred("Questions section", WHITE, [
    text("Title", "Common questions", 48, INK, 700),
    question("How does it work?", "Answer in one or two plain sentences."),
    question("What does it cost?", "Say the price, or how you work it out."),
    question("How do I start?", "Tell them the first step."),
  ], 16);

const callToAction = () => centred("Call to action", BLUE, [text("Title", "Ready when you are.", 64, WHITE, 700), text("Line", "One sentence that makes starting easy.", 20, WHITE), button("Start now", WHITE, INK)]);

const stat = (value: string, label: string) => box(label, { width: 300, stack: "vertical", gap: 6, counter: "center" }, [text("Value", value, 72, WHITE, 700), text("Label", label, 17, PALE)]);

const stats = () => box("Numbers section", { width: 1440, stack: "horizontal", gap: 80, pad: [90, 150], fill: INK, primary: "center" }, [stat("00", "Projects finished"), stat("00", "Happy clients"), stat("00", "Years doing this")]);

const member = (n: number) => box(`Person ${n}`, { width: 260, stack: "vertical", gap: 12, counter: "center" }, [circle("Photo", 160, "#C5CAD3"), text("Person name", "Name", 20, INK, 600), text("Role", "What they do", 15, MUTED)]);

const team = () => centred("Team section", WHITE, [text("Title", "Meet the team", 48, INK, 700), box("People", { stack: "horizontal", gap: 30 }, [1, 2, 3, 4].map(member))]);

const field = (label: string, hint: string, width: number, height = 48) =>
  box(`${label} field`, { width, stack: "vertical", gap: 8 }, [text("Label", label, 14, INK, 600), box("Input", { width, height, stack: "vertical", pad: [13, 16], radius: 10, fill: SOFT }, [text("Hint", hint, 15, "#7A8291")])]);

const contact = () =>
  centred("Contact section", WHITE, [
    text("Title", "Say hello", 48, INK, 700),
    field("Your name", "Name", 560),
    field("Email", "you@example.com", 560),
    field("Message", "What can we help with?", 560, 130),
    button("Send message"),
  ], 20);

// ---------- footers

const linkList = (title: string, links: string[]) => box(title, { width: 220, stack: "vertical", gap: 14 }, [text("Heading", title, 15, WHITE, 600), ...links.map((l) => link(l, PALE))]);

const columnsFooter = () =>
  box("Footer with columns", { width: 1440, stack: "horizontal", gap: 80, pad: [80, 120], fill: INK }, [
    box("About", { width: 320, stack: "vertical", gap: 16 }, [brand(WHITE), wrapped("Line", "One sentence about what you do.", 16, PALE)]),
    linkList("Product", ["Features", "Pricing", "Updates"]),
    linkList("Company", ["About", "Work", "Contact"]),
    linkList("Legal", ["Privacy", "Terms"]),
  ]);

const slimFooter = () =>
  box("Slim footer", { width: 1440, stack: "horizontal", pad: [32, 64], fill: SOFT, primary: "space-between", counter: "center" }, [
    text("Credit", "© Your brand", 15, MUTED),
    row("Links", 32, [link("Privacy"), link("Terms"), link("Contact")]),
  ]);

// ---------- widgets

const searchBar = () => box("Search bar", { width: 420, stack: "horizontal", gap: 12, pad: [14, 20], radius: 999, fill: SOFT, counter: "center" }, [circle("Icon", 16, "#9AA1AD"), text("Hint", "Search", 16, "#7A8291")]);

const signIn = () =>
  box("Sign-in card", { width: 400, stack: "vertical", gap: 18, pad: 36, radius: 24, fill: WHITE }, [
    text("Title", "Welcome back", 28, INK, 700),
    field("Email", "you@example.com", 328),
    field("Password", "••••••••", 328),
    button("Sign in"),
  ]);

const profile = () =>
  box("Profile card", { width: 300, stack: "vertical", gap: 14, pad: 32, radius: 24, fill: SOFT, counter: "center" }, [circle("Photo", 96, "#C5CAD3"), text("Person name", "Name", 22, INK, 700), text("Role", "What they do", 15, MUTED), button("Follow", INK)]);

const numberCard = () => box("Number card", { width: 280, stack: "vertical", gap: 8, pad: 28, radius: 20, fill: SOFT }, [text("Label", "This month", 15, MUTED), text("Value", "00", 48, INK, 700), text("Change", "Compared with last month", 14, MUTED)]);

const notice = () => box("Notice", { width: 460, stack: "horizontal", gap: 14, pad: 18, radius: 14, fill: "#E5EEFF", counter: "center" }, [circle("Icon", 22, BLUE), text("Message", "Something your visitor should know.", 15, INK, 500)]);

const badge = () => box("Badge", { stack: "horizontal", pad: [6, 14], radius: 999, fill: "#E5EEFF" }, [text("Label", "New", 13, BLUE, 700)]);
const avatar = () => circle("Avatar", 72, "#C5CAD3");
const toggle = () => box("Toggle", { width: 52, height: 30, radius: 999, fill: BLUE }, [circle("Knob", 24, WHITE, 25, 3)]);
const progress = () => box("Progress bar", { width: 360, height: 10, radius: 999, fill: SOFT }, [box("Done", { width: 220, height: 10, radius: 999, fill: BLUE })]);

export type Group = "Basics" | "Navigation" | "Sections" | "Footers" | "Widgets";

export interface Insertable {
  key: string;
  label: string;
  group: Group;
  /** Full-width parts stack down a web page instead of landing where dropped. */
  section?: boolean;
  /** Where it belongs when added without pointing at a place. */
  place?: "top" | "bottom" | "left";
  spec: () => Spec;
}

const part = (group: Group, key: string, label: string, spec: () => Spec, extra: Partial<Insertable> = {}): Insertable => ({ key, label, group, spec, ...extra });
const nav = { section: true, place: "top" } as const;
const sec = { section: true } as const;
const foot = { section: true, place: "bottom" } as const;

const hero = () =>
  box("Hero section", { width: 1440, stack: "vertical", gap: 28, pad: [140, 120], fill: INK }, [
    text("Headline", "Say what you do.", 96, WHITE, 700),
    text("Supporting line", "One clear sentence about why it matters to your visitor.", 22, PALE),
    button("Get in touch"),
  ]);
const features = () =>
  box("Feature section", { width: 1440, stack: "horizontal", gap: 30, pad: [100, 150], fill: WHITE }, [
    card("Made for you", "Describe the first thing people get from working with you."),
    card("Quick to start", "Explain how little it takes to begin."),
    card("Here to help", "Tell them who answers when they get stuck."),
  ]);
const footer = () => box("Footer section", { width: 1440, stack: "vertical", gap: 16, pad: [96, 120], fill: BLUE }, [text("Closing line", "Let's make something.", 56, WHITE, 700), text("Contact", "hello@yourname.com", 20, WHITE)]);

export const websiteParts = { hero, features, footer };

export const INSERTABLES: readonly Insertable[] = [
  part("Basics", "heading", "Heading", () => text("Heading", "Your heading", 48, INK, 700)),
  part("Basics", "text", "Text", () => text("Text", "Double-click to edit this text", 18, INK)),
  part("Basics", "button", "Button", () => button("Click me")),
  part("Basics", "box", "Box", () => ({ type: "rectangle", kids: [], props: { name: "Box", width: 200, height: 140, cornerRadius: 16, fills: [{ type: "solid", color: { r: 10 / 255, g: 102 / 255, b: 1, a: 1 } }] } })),
  part("Basics", "circle", "Circle", () => circle("Circle", 140, "#22D3EE")),
  part("Basics", "card", "Card", () => card("Card title", "Say something useful in a sentence or two.")),

  part("Navigation", "navbar", "Navbar", () => navbar(WHITE, INK, MUTED), nav),
  part("Navigation", "navbar-dark", "Dark navbar", () => navbar(INK, WHITE, PALE), nav),
  part("Navigation", "sidebar", "Sidebar", sidebar, { place: "left" }),
  part("Navigation", "tabs", "Tabs", tabs),
  part("Navigation", "breadcrumbs", "Breadcrumbs", breadcrumbs),

  part("Sections", "hero", "Big intro", hero, sec),
  part("Sections", "split", "Split intro", splitIntro, sec),
  part("Sections", "features", "Three cards", features, sec),
  part("Sections", "pricing", "Pricing", pricing, sec),
  part("Sections", "testimonial", "Testimonial", testimonial, sec),
  part("Sections", "faq", "Questions", faq, sec),
  part("Sections", "stats", "Numbers", stats, sec),
  part("Sections", "team", "Team", team, sec),
  part("Sections", "contact", "Contact form", contact, sec),
  part("Sections", "cta", "Call to action", callToAction, sec),

  part("Footers", "footer", "Footer", footer, foot),
  part("Footers", "footer-columns", "Columns footer", columnsFooter, foot),
  part("Footers", "footer-slim", "Slim footer", slimFooter, foot),

  part("Widgets", "field", "Input field", () => field("Label", "Type here", 320)),
  part("Widgets", "search", "Search bar", searchBar),
  part("Widgets", "sign-in", "Sign-in card", signIn),
  part("Widgets", "profile", "Profile card", profile),
  part("Widgets", "number", "Number card", numberCard),
  part("Widgets", "notice", "Notice", notice),
  part("Widgets", "badge", "Badge", badge),
  part("Widgets", "avatar", "Avatar", avatar),
  part("Widgets", "toggle", "Toggle", toggle),
  part("Widgets", "progress", "Progress bar", progress),
];
