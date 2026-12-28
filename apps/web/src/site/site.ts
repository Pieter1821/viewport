/** What moves on the landing page. Without this script every word and picture is still there. */

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
document.documentElement.classList.add("js");

const all = <T extends Element>(selector: string) => [...document.querySelectorAll<T>(selector)];

const seen = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add("in");
      seen.unobserve(e.target);
    }
  },
  { rootMargin: "0px 0px -8% 0px" },
);
for (const el of all(".rise")) seen.observe(el);

// The window: the page inside is laid out at the width chosen, then shrunk to fit if it must.
const frame = document.querySelector<HTMLIFrameElement>(".screen iframe")!;
const pane = document.querySelector<HTMLElement>(".screen")!;
const grip = document.querySelector<HTMLButtonElement>(".grip")!;
const stage = document.querySelector<HTMLElement>(".stage")!;
const shell = document.querySelector<HTMLElement>(".shell")!;
const readout = document.querySelector<HTMLOutputElement>("#size")!;
const presets = all<HTMLButtonElement>(".sizes button");
const [NARROW, WIDE] = [390, 1280];
let width = WIDE;
function size(next: number) {
  width = Math.round(Math.min(WIDE, Math.max(NARROW, next)));
  // The frame around the window takes a little of the room.
  const edge = parseFloat(getComputedStyle(shell).paddingLeft) * 2;
  const scale = Math.min(1, (stage.clientWidth - edge) / width);
  const height = pane.clientHeight;
  pane.style.width = `${width * scale}px`;
  frame.style.width = `${width}px`;
  frame.style.height = `${height / scale}px`;
  frame.style.scale = String(scale);
  readout.textContent = `${width} wide`;
  grip.setAttribute("aria-valuenow", String(width));
  for (const p of presets) p.setAttribute("aria-pressed", String(Number(p.dataset.width) === width));
}
for (const p of presets) p.addEventListener("click", () => size(Number(p.dataset.width)));
grip.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  e.preventDefault();
  size(width + (e.key === "ArrowLeft" ? -40 : 40));
});
grip.addEventListener("pointerdown", (down) => {
  grip.setPointerCapture(down.pointerId);
  stage.classList.add("resizing");
  // The window stays centred, so its edge moves half as far as its width changes.
  const from = pane.getBoundingClientRect().width;
  const scale = from / width;
  const move = (e: PointerEvent) => size((from + (e.clientX - down.clientX) * 2) / scale);
  const drop = () => {
    stage.classList.remove("resizing");
    grip.removeEventListener("pointermove", move);
    grip.removeEventListener("lostpointercapture", drop);
  };
  grip.addEventListener("pointermove", move);
  grip.addEventListener("lostpointercapture", drop);
});
addEventListener("resize", () => size(width));
// A phone opens on the phone layout, where the words can be read.
size(stage.clientWidth < 600 ? NARROW : WIDE);

// The poster turns towards the pointer.
const tilt = document.querySelector<HTMLElement>(".tilt")!;
tilt.addEventListener("pointermove", (e) => {
  const box = tilt.getBoundingClientRect();
  tilt.style.setProperty("--ry", `${((e.clientX - box.left) / box.width - 0.5) * 50}deg`);
  tilt.style.setProperty("--rx", `${(0.5 - (e.clientY - box.top) / box.height) * 36}deg`);
});

// The menu on a phone.
const burger = document.querySelector<HTMLButtonElement>(".burger")!;
const menu = document.querySelector<HTMLElement>("#menu")!;
const openMenu = (open: boolean) => {
  menu.classList.toggle("open", open);
  burger.setAttribute("aria-expanded", String(open));
};
burger.addEventListener("click", () => openMenu(!menu.classList.contains("open")));
menu.addEventListener("click", (e) => (e.target as HTMLElement).closest("a") && openMenu(false));
addEventListener("keydown", (e) => e.key === "Escape" && openMenu(false));

// The working parts start over, so their entrances can be seen again.
const parts = document.querySelector<HTMLIFrameElement>(".handset iframe")!;
// It is drawn as a full phone screen and scaled to the room there is, so words never crowd a narrow one.
const PHONE = 430;
const handset = parts.parentElement!;
new ResizeObserver(() => {
  const style = getComputedStyle(handset);
  const room = handset.clientWidth - parseFloat(style.paddingLeft) * 2;
  const scale = Math.min(390, room) / PHONE;
  parts.style.width = `${PHONE}px`;
  parts.style.height = `${(handset.clientHeight - parseFloat(style.paddingTop)) / scale}px`;
  parts.style.scale = String(scale);
  parts.style.marginLeft = `${(room - PHONE * scale) / 2}px`;
}).observe(handset);

/** Asked for by hand, the animations play even where the computer asks for less motion. */
let asked = false;
document.querySelector("#replay")!.addEventListener("click", () => {
  asked = true;
  parts.src = parts.getAttribute("src")!;
});
const dress = () => {
  const page = parts.contentDocument;
  if (!page?.head) return;
  // A phone shows no scrollbar.
  page.head.append(Object.assign(page.createElement("style"), { textContent: "html{scrollbar-width:none}" }));
  if (!asked) return;
  for (const sheet of page.styleSheets) {
    for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
      // Read by name: the frame has its own CSSMediaRule, so instanceof would never match.
      if ((sheet.cssRules[i] as Partial<CSSMediaRule>).conditionText?.includes("prefers-reduced-motion")) sheet.deleteRule(i);
    }
  }
};
parts.addEventListener("load", dress);
if (parts.contentDocument?.readyState === "complete") dress();

// The recording opens on the editor's loading screen, so it starts, and starts again, after it.
const clip = document.querySelector<HTMLVideoElement>(".well video")!;
const START = 1.5;
const rewind = () => {
  clip.currentTime = START;
  if (!still) void clip.play().catch(() => {});
};
clip.loop = false;
clip.addEventListener("ended", rewind);
if (clip.readyState > 0) rewind();
else clip.addEventListener("loadedmetadata", rewind, { once: true });

// Someone who has turned animation off gets the still pictures.
if (still) {
  for (const video of all<HTMLVideoElement>("video")) {
    video.removeAttribute("autoplay");
    video.pause();
    video.load();
  }
}

// One tool's settings at a time, each with a button to copy them.
const tabs = all<HTMLButtonElement>('.connect [role="tab"]');
const choose = (tab: HTMLButtonElement) => {
  for (const t of tabs) {
    const on = t === tab;
    t.setAttribute("aria-selected", String(on));
    t.tabIndex = on ? 0 : -1;
    document.getElementById(t.getAttribute("aria-controls")!)!.hidden = !on;
  }
};
for (const [i, tab] of tabs.entries()) {
  tab.addEventListener("click", () => choose(tab));
  tab.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length]!;
    choose(next);
    next.focus();
  });
}
choose(tabs[0]!);
for (const snippet of all<HTMLElement>(".snippet")) {
  const copy = Object.assign(document.createElement("button"), { type: "button", className: "quiet copy", textContent: "Copy" });
  copy.addEventListener("click", () => {
    void navigator.clipboard.writeText(snippet.querySelector("code")!.textContent!).then(
      () => (copy.textContent = "Copied"),
      () => (copy.textContent = "Select and copy"),
    );
    setTimeout(() => (copy.textContent = "Copy"), 2000);
  });
  snippet.append(copy);
}
