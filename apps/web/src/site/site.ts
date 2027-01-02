/** What moves on the landing page. Without this script every word and picture is still there. */
import { stars, type Scene } from "./stars";
import timelapse from "./timelapse.json";

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const root = document.documentElement;
if (!still) root.classList.add("moves");

const all = <T extends Element>(selector: string) => [...document.querySelectorAll<T>(selector)];
const one = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;

// Light or dark, shared with the docs. Until someone chooses, the page follows the device.
const KEY = "viewport.docs.theme";
const toggle = one<HTMLButtonElement>(".theme");
const device = matchMedia("(prefers-color-scheme: dark)");
function setTheme(dark: boolean) {
  root.dataset.theme = dark ? "dark" : "light";
  toggle.ariaPressed = String(dark);
  // The recordings of the editor are made in both of its themes.
  for (const clip of all<HTMLVideoElement>("video[data-dark]")) {
    const day = (clip.dataset.day ??= clip.getAttribute("src")!);
    const src = dark ? clip.dataset.dark! : day;
    if (clip.getAttribute("src") === src) continue;
    const [at, playing] = [clip.currentTime, !clip.paused];
    clip.poster = src.replace(/webm$/, "jpg");
    clip.src = src;
    if (at) clip.currentTime = at;
    if (playing) void clip.play().catch(() => {});
  }
  void sky(dark);
  one<HTMLMetaElement>('meta[name="theme-color"]').content = dark ? "#000000" : "#e9ccff";
}
/** The stars are only fetched into being when the page is first dark. */
let night: ReturnType<typeof stars> | undefined;
async function sky(dark: boolean) {
  if (dark) night ??= stars(one<HTMLCanvasElement>(".stars"), still);
  const s = await night;
  s?.run(root.dataset.theme === "dark");
  lastScene && s?.show(lastScene);
}
let lastScene: Scene | undefined;
let chosen: string | null = null;
try {
  chosen = localStorage.getItem(KEY);
} catch {} // Storage may be blocked: the switch still works for this visit.
setTheme(chosen ? chosen === "dark" : device.matches);
device.addEventListener("change", () => chosen || setTheme(device.matches));
toggle.addEventListener("click", () => {
  setTheme(root.dataset.theme !== "dark");
  chosen = root.dataset.theme!;
  try {
    localStorage.setItem(KEY, chosen);
  } catch {}
});

// Titles, rows and piles arrive once, when they come into view.
const seen = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      e.target.classList.add("in");
      seen.unobserve(e.target);
    }
  },
  { rootMargin: "0px 0px -12% 0px" },
);
for (const el of all("h1, .title, .sums")) seen.observe(el);

// The window: the page inside is laid out at the width chosen, then shrunk to fit if it must.
const frame = document.querySelector<HTMLIFrameElement>("#widths iframe")!;
const pane = document.querySelector<HTMLElement>("#widths .screen")!;
const grip = document.querySelector<HTMLButtonElement>(".grip")!;
const stage = document.querySelector<HTMLElement>(".window-stage")!;
const shell = document.querySelector<HTMLElement>("#widths .shell")!;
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

// The bakery: its pages are links into the window, and the one on show is marked, also after a click inside it.
const bakery = document.querySelector<HTMLElement>("#bakery")!;
const shop = bakery.querySelector<HTMLIFrameElement>("iframe")!;
const shopPane = bakery.querySelector<HTMLElement>(".screen")!;
const fitShop = () => {
  const room = shopPane.clientWidth;
  const across = room < 600 ? NARROW : WIDE;
  const scale = room / across;
  shop.style.width = `${across}px`;
  shop.style.height = `${shopPane.clientHeight / scale}px`;
  shop.style.scale = String(scale);
};
fitShop();
addEventListener("resize", fitShop);
shop.addEventListener("load", () => {
  const page = shop.contentWindow!.location.pathname;
  for (const a of bakery.querySelectorAll<HTMLAnchorElement>(".sizes a")) {
    if (a.pathname === page) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
});

// The poster turns towards the pointer.
const tilt = document.querySelector<HTMLElement>(".tilt")!;
tilt.addEventListener("pointermove", (e) => {
  const box = tilt.getBoundingClientRect();
  tilt.style.setProperty("--ry", `${((e.clientX - box.left) / box.width - 0.5) * 50}deg`);
  tilt.style.setProperty("--rx", `${(0.5 - (e.clientY - box.top) / box.height) * 36}deg`);
});

// Recordings play while they are in sight. Someone who has turned animation off gets the still pictures.
const lapse = one<HTMLVideoElement>("#lapse");
const play = one<HTMLButtonElement>(".play");
let paused = still;
const playing = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const clip = e.target as HTMLVideoElement;
    if (e.isIntersecting && !(clip === lapse && paused)) void clip.play().catch(() => {});
    else clip.pause();
  }
});
for (const clip of still ? [] : all<HTMLVideoElement>("video")) playing.observe(clip);

// ---------- the timelapse
// What is on screen at any moment is known, so the count beside it is the real one.
const layers = one<HTMLOutputElement>("#layers");
const screenName = one<HTMLElement>("#screen");
const pages = timelapse.screens.filter((s) => !s.name.endsWith("(phone)"));
const stops = pages.map((page, i) => {
  const from = page.frame / timelapse.fps;
  const to = (pages[i + 1]?.frame ?? timelapse.frames) / timelapse.fps;
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = page.name;
  button.addEventListener("click", () => {
    lapse.preload = "auto";
    lapse.currentTime = from + 0.02;
    if (!still) setPaused(false);
  });
  one(".scenes").append(button);
  return { from, to, button };
});
function count(t = lapse.currentTime) {
  const frame = t * timelapse.fps;
  const at = timelapse.screens.findLastIndex((s) => s.frame <= frame);
  const now = timelapse.screens[Math.max(0, at)]!;
  const end = timelapse.screens[at + 1]?.frame ?? timelapse.frames - 75;
  const part = Math.min(1, (frame - now.frame) / (end - now.frame));
  layers.value = Math.min(timelapse.layers, Math.round(now.from + (now.to - now.from) * part)).toLocaleString("en-GB").replace(",", " ");
  screenName.textContent = now.name;
  for (const s of stops) s.button.style.setProperty("--done", String(Math.min(1, Math.max(0, (t - s.from) / (s.to - s.from)))));
}
function setPaused(on: boolean) {
  paused = on;
  play.textContent = on ? "Play" : "Pause";
  play.ariaLabel = on ? "Play the timelapse" : "Pause the timelapse";
  if (on) lapse.pause();
  else void lapse.play().catch(() => {});
}
play.addEventListener("click", () => setPaused(!paused));
// The count belongs to the picture that is showing, which can be a little behind the clock.
if ("requestVideoFrameCallback" in lapse) {
  const shown: VideoFrameRequestCallback = (_, frame) => {
    count(frame.mediaTime);
    lapse.requestVideoFrameCallback(shown);
  };
  lapse.requestVideoFrameCallback(shown);
} else (lapse as HTMLVideoElement).addEventListener("timeupdate", () => count());
if (still) setPaused(true);
count();

// ---------- stickers can be peeled off and put somewhere else
for (const sticker of all<HTMLElement>(".sticker")) {
  let [x, y] = [0, 0];
  sticker.addEventListener("pointerdown", (down) => {
    sticker.setPointerCapture(down.pointerId);
    sticker.classList.add("held");
    const [fromX, fromY] = [x, y];
    const move = (e: PointerEvent) => {
      x = fromX + e.clientX - down.clientX;
      y = fromY + e.clientY - down.clientY;
      sticker.style.setProperty("--dx", `${x}px`);
      sticker.style.setProperty("--dy", `${y}px`);
    };
    sticker.addEventListener("pointermove", move);
    sticker.addEventListener(
      "lostpointercapture",
      () => {
        sticker.classList.remove("held");
        sticker.removeEventListener("pointermove", move);
      },
      { once: true },
    );
  });
}

// ---------- depth
// The page scrolls by itself; only the scenery follows it, a little behind, which gives it weight.
const clamp = (v: number) => Math.min(1, Math.max(0, v));
const ease = (v: number) => v * v * (3 - 2 * v);
const opening = one<HTMLElement>(".opening");
const bands = all<HTMLElement>(".band");
const parts = all<HTMLElement>(".part");
/** These arrive tilted and are straight by the time they are read. */
const arriving = [one<HTMLElement>(".lapse"), bakery, ...parts];
all<HTMLElement>(".card").forEach((card, i) => card.style.setProperty("--n", String(i)));
all<HTMLElement>(".stickers .sticker").forEach((s, i) => s.style.setProperty("--n", String(i)));

const kept = new WeakMap<HTMLElement, Record<string, string>>();
const put = (el: HTMLElement, name: string, v: number) => {
  const value = v.toFixed(4);
  const had = kept.get(el) ?? {};
  if (had[name] === value) return;
  had[name] = value;
  kept.set(el, had);
  el.style.setProperty(name, value);
};
/** Where things are on the page before anything tilts them. */
const top = (el: HTMLElement): number => el.offsetTop + (el.offsetParent ? top(el.offsetParent as HTMLElement) : 0);

/** What the stars should be making at this point of the page. */
function look() {
  const flight = (scrollY - opening.offsetTop) / Math.max(1, opening.offsetHeight - innerHeight);
  const close = one(".close").getBoundingClientRect();
  const next: Scene = close.top < innerHeight * 0.55 ? (innerWidth < 720 ? "sky" : "pen") : scrollY < innerHeight * 0.2 || (still && flight < 1) ? "mark" : flight < 0.4 ? "screens" : flight < 1.02 && !still ? "one" : "sky";
  if (next === lastScene) return;
  lastScene = next;
  void night?.then((s) => s.show(next));
}
addEventListener("scroll", look, { passive: true });
look();

let y = scrollY;
const aim = { x: 0, y: 0 };
const at = { x: 0, y: 0 };
let running = false;
function draw() {
  const vh = innerHeight;
  const flight = (y - opening.offsetTop) / (opening.offsetHeight - vh);
  put(opening, "--a", ease(clamp(flight / 0.62)));
  put(opening, "--b", ease(clamp((flight - 0.34) / 0.4)));
  opening.classList.toggle("landing", flight > 0.36);
  put(opening, "--mx", at.x);
  put(opening, "--my", at.y);
  for (const el of bands) put(el, "--p", clamp((y + vh - top(el)) / (vh + el.offsetHeight)));
  for (const el of parts) put(el, "--q", clamp((y + vh - top(el)) / (vh + el.offsetHeight)));
  for (const el of arriving) put(el, "--in", ease(clamp((y + vh - top(el)) / (vh * 0.75))));
}
function tick() {
  const before = y;
  y += (scrollY - y) * 0.14;
  if (Math.abs(scrollY - y) < 0.3) y = scrollY;
  at.x += (aim.x - at.x) * 0.06;
  at.y += (aim.y - at.y) * 0.06;
  draw();
  running = y !== before || Math.abs(aim.x - at.x) + Math.abs(aim.y - at.y) > 0.002;
  if (running) requestAnimationFrame(tick);
}
const wake = () => {
  if (running) return;
  running = true;
  requestAnimationFrame(tick);
};
if (!still) {
  addEventListener("scroll", wake, { passive: true });
  addEventListener("resize", wake);
  opening.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    aim.x = e.clientX / innerWidth - 0.5;
    aim.y = e.clientY / innerHeight - 0.5;
    wake();
  });
  draw();
}
