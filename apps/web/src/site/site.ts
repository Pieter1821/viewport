/** What moves on the landing page. Without this script every word and picture is still there. */
import { stars, type Scene } from "./stars";
import timelapse from "./timelapse.json";

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const root = document.documentElement;
if (!still) root.classList.add("moves");
/** With three dimensions the flat ribbons stay away; they are for browsers that cannot draw them. */
let solid = !still && hasGraphicsChip();
/** Without a graphics chip the processor would draw three dimensions, so slowly that the page sticks. */
function hasGraphicsChip(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}
root.classList.toggle("solid", solid);

const all = <T extends Element>(selector: string) => [...document.querySelectorAll<T>(selector)];
const one = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;

// Light or dark, shared with the docs. Until someone chooses, the page follows the device.
const KEY = "viewport.docs.theme";
const toggle = one<HTMLButtonElement>(".theme");
const device = matchMedia("(prefers-color-scheme: dark)");
function setTheme(dark: boolean) {
  root.dataset.theme = dark ? "dark" : "light";
  one(".theme span").textContent = dark ? "Light mode" : "Dark mode";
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

// A link to a place on this page closes the sidebar it was picked from.
const side = one<HTMLElement>("#side");
side.addEventListener("click", (e) => (e.target as Element).closest("a") && side.hidePopover());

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

// The opening has the real website in it, laid out at the width shown. Scrolling takes it from a phone to a desktop.
const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v));
const ease = (v: number) => v * v * (3 - 2 * v);
const opening = one<HTMLElement>(".opening");
const live = one<HTMLElement>(".live");
const shell = one<HTMLElement>(".shell");
const pane = one<HTMLElement>(".screen");
const frame = one<HTMLIFrameElement>(".screen iframe");
const grip = one<HTMLButtonElement>(".grip");
const readout = one<HTMLOutputElement>("#size");
const before = one<HTMLElement>(".before");
const after = one<HTMLElement>(".after");
const presets = all<HTMLButtonElement>(".sizes button");
const [NARROW, MIDDLE, WIDE] = [390, 834, 1280];
let width = 0;
function size(next: number, again = false) {
  next = Math.round(clamp(next, NARROW, WIDE));
  if (next === width && !again) return;
  width = next;
  const room = live.clientWidth;
  // A large screen shows all three at one scale. A small one shrinks the wider two to fit.
  const scale = room < 700 ? Math.min(1, room / width) : Math.min(1.3, room / WIDE);
  const across = width * scale;
  pane.style.width = `${across}px`;
  frame.style.width = `${width}px`;
  frame.style.height = `${pane.clientHeight / scale}px`;
  frame.style.scale = String(scale);
  readout.textContent = `${width} wide`;
  grip.setAttribute("aria-valuenow", String(width));
  for (const p of presets) p.setAttribute("aria-pressed", String(Number(p.dataset.width) === width));
  // The number and the name stand against its sides, and are squeezed as it grows.
  before.textContent = String(width);
  after.textContent = width < 700 ? "Phone" : width < 1060 ? "Tablet" : "Desktop";
  const side = (innerWidth - across) / 2 - 56;
  for (const [el, way] of [[before, -1], [after, 1]] as const) {
    const fit = clamp(side / el.offsetWidth);
    el.style.transform = `translate(${way * (across / 2 + 28)}px, -50%) scale(${fit})`;
    el.style.opacity = String(clamp((side - 30) / 60));
  }
}
/** How far the opening has been scrolled, from 0 to 1. */
const flown = (y: number) => (y - opening.offsetTop) / Math.max(1, opening.offsetHeight - innerHeight);
const widthAt = (f: number) => NARROW + (MIDDLE - NARROW) * ease(clamp((f - 0.3) / 0.2)) + (WIDE - MIDDLE) * ease(clamp((f - 0.6) / 0.22));
/** To the end of the opening, where the window is the visitor's to change. */
const arrive = () => !still && flown(scrollY) < 0.84 && scrollTo({ top: opening.offsetTop + (opening.offsetHeight - innerHeight) * 0.93, behavior: "instant" });
function choose(next: number) {
  arrive();
  // After the scrolling has had its say.
  requestAnimationFrame(() => requestAnimationFrame(() => size(next)));
}
for (const p of presets) p.addEventListener("click", () => choose(Number(p.dataset.width)));
one('.bar a[href="#example"]').addEventListener("click", (e) => {
  if (still) return;
  e.preventDefault();
  scrollTo({ top: opening.offsetTop + (opening.offsetHeight - innerHeight) * 0.93 });
});
grip.addEventListener("keydown", (e) => {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
  e.preventDefault();
  size(width + (e.key === "ArrowLeft" ? -40 : 40));
});
grip.addEventListener("pointerdown", (down) => {
  grip.setPointerCapture(down.pointerId);
  live.classList.add("resizing");
  // The window stays centred, so its edge moves half as far as its width changes.
  const from = pane.clientWidth;
  const scale = from / width;
  const move = (e: PointerEvent) => size((from + (e.clientX - down.clientX) * 2) / scale);
  const drop = () => {
    live.classList.remove("resizing");
    grip.removeEventListener("pointermove", move);
    grip.removeEventListener("lostpointercapture", drop);
  };
  grip.addEventListener("pointermove", move);
  grip.addEventListener("lostpointercapture", drop);
});
// The website inside would swallow the scrolling, so it waits for a click and lets go when the pointer leaves.
const use = one<HTMLButtonElement>(".use");
const letGo = () => live.classList.remove("used");
use.addEventListener("click", () => {
  arrive();
  live.classList.add("used");
  frame.focus({ preventScroll: true });
});
shell.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && letGo());
addEventListener("resize", () => size(width, true));
size(still && live.clientWidth >= 700 ? WIDE : NARROW);
void document.fonts.ready.then(() => size(width, true));

if (solid)
  void document.fonts.ready
    .then(() => import("./line"))
    .then((l) => l.startLine(one<HTMLCanvasElement>(".line3d"), flat))
    .catch(flat);
/** Back to the painted ribbons. */
function flat() {
  solid = false;
  root.classList.remove("solid");
  look();
}

// The drawing board is fetched shortly before it is reached.
new IntersectionObserver(([e], near) => {
  if (!e!.isIntersecting) return;
  near.disconnect();
  void import("./sketch").then((s) => s.startSketch(one<HTMLElement>(".board"), one<HTMLFormElement>(".easel"), still));
}, { rootMargin: "150% 0px" }).observe(one(".board"));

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
const playing = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const clip = e.target as HTMLVideoElement;
    if (e.isIntersecting) void clip.play().catch(() => {});
    else clip.pause();
  }
});
// The timelapse is fetched a screen early, so that it is ready when it comes into view.
if (!still)
  new IntersectionObserver(([e], early) => {
    if (!e!.isIntersecting) return;
    lapse.preload = "auto";
    early.disconnect();
  }, { rootMargin: "100% 0px" }).observe(lapse);
for (const clip of still ? [] : all<HTMLVideoElement>("video:not(#lapse)")) playing.observe(clip);

// ---------- the timelapse
// What is on screen at any moment is known, so the count beside it is the real one.
const layers = one<HTMLOutputElement>("#layers");
const screenName = one<HTMLElement>("#screen");
function count(t = lapse.currentTime) {
  const frame = t * timelapse.fps;
  const at = timelapse.screens.findLastIndex((s) => s.frame <= frame);
  const now = timelapse.screens[Math.max(0, at)]!;
  const end = timelapse.screens[at + 1]?.frame ?? timelapse.frames - 75;
  const part = Math.min(1, (frame - now.frame) / (end - now.frame));
  layers.value = Math.min(timelapse.layers, Math.round(now.from + (now.to - now.from) * part)).toLocaleString("en-GB").replace(",", " ");
  screenName.textContent = now.name.replace(" (phone)", ", phone");
}
/**
 * Scrolling moves the timelapse. Going down it plays towards the place the page has reached, faster the further
 * behind it is, which is smoother than jumping from frame to frame. Going up, or far behind, it jumps.
 */
const reel = one<HTMLElement>(".reel");
let following = false;
let mayPlay = true;
function follow() {
  const box = reel.getBoundingClientRect();
  const along = clamp((70 - box.top) / (box.height - innerHeight));
  const gap = along * ((lapse.duration || 0) - 0.5) - lapse.currentTime;
  following = lapse.readyState > 0 && Math.abs(gap) > 0.05;
  if (!following) return lapse.pause();
  if (mayPlay && gap > 0 && gap < 8) {
    lapse.playbackRate = clamp(gap * 0.9, 0.25, 4);
    if (lapse.paused) lapse.play().catch((e: DOMException) => e.name === "NotAllowedError" && (mayPlay = false));
  } else {
    lapse.pause();
    if (!lapse.seeking) lapse.currentTime += gap;
  }
  requestAnimationFrame(follow);
}
const catchUp = () => {
  if (following) return;
  following = true;
  requestAnimationFrame(follow);
};
if (still) {
  // Without animation it waits for its button.
  const say = () => {
    play.classList.toggle("paused", lapse.paused);
    play.ariaLabel = lapse.paused ? "Play the timelapse" : "Pause the timelapse";
  };
  lapse.addEventListener("play", say);
  lapse.addEventListener("pause", say);
  play.addEventListener("click", () => void (lapse.paused ? lapse.play().catch(() => {}) : lapse.pause()));
  say();
} else {
  addEventListener("scroll", catchUp, { passive: true });
  lapse.addEventListener("loadeddata", catchUp);
}
// The count belongs to the picture that is showing, which can be a little behind the clock.
if ("requestVideoFrameCallback" in lapse) {
  const shown: VideoFrameRequestCallback = (_, frame) => {
    count(frame.mediaTime);
    lapse.requestVideoFrameCallback(shown);
  };
  lapse.requestVideoFrameCallback(shown);
} else (lapse as HTMLVideoElement).addEventListener("timeupdate", () => count());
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
const bands = all<HTMLElement>(".band");
const parts = all<HTMLElement>(".part");
/** These arrive tilted and are straight by the time they are read. */
const arriving = [one<HTMLElement>(".lapse"), ...parts];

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
  const next: Scene = !solid && (flown(scrollY) < 0.1 || (still && flown(scrollY) < 1)) ? "mark" : "sky";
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
let landed = false;
function draw() {
  const vh = innerHeight;
  const flight = flown(y);
  put(opening, "--a", ease(clamp(flight / 0.24)));
  put(opening, "--b", ease(clamp((flight - 0.03) / 0.22)));
  opening.classList.toggle("landing", flight > 0.14);
  // At the end it stays at whatever width it was given.
  if (flight < 0.84) size(widthAt(flight));
  else if (!landed) size(WIDE);
  landed = flight >= 0.84;
  const going = flown(scrollY);
  if (going < 0.84 || going > 1.05) letGo();
  put(opening, "--mx", at.x);
  put(opening, "--my", at.y);
  for (const el of bands) put(el, "--p", clamp((y + vh - top(el)) / (vh + el.offsetHeight)));
  for (const el of parts) put(el, "--q", clamp((y + vh - top(el)) / (vh + el.offsetHeight)));
  for (const el of arriving) put(el, "--in", ease(clamp((y + vh - top(el)) / (vh * 0.75))));
}
function tick() {
  const last = y;
  y += (scrollY - y) * 0.14;
  if (Math.abs(scrollY - y) < 0.3) y = scrollY;
  at.x += (aim.x - at.x) * 0.06;
  at.y += (aim.y - at.y) * 0.06;
  draw();
  running = y !== last || Math.abs(aim.x - at.x) + Math.abs(aim.y - at.y) > 0.002;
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
