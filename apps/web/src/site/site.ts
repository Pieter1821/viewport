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

// The artwork on the first screen can be picked up and moved, as on the canvas.
let highest = 1;
for (const tile of all<HTMLElement>(".tile")) {
  let dx = 0;
  let dy = 0;
  tile.addEventListener("pointerdown", (down) => {
    const x = down.clientX - dx;
    const y = down.clientY - dy;
    tile.setPointerCapture(down.pointerId);
    tile.classList.add("held");
    tile.style.zIndex = String(++highest);
    const move = (e: PointerEvent) => {
      dx = e.clientX - x;
      dy = e.clientY - y;
      tile.style.translate = `${dx}px ${dy}px`;
    };
    const drop = () => {
      tile.classList.remove("held");
      tile.removeEventListener("pointermove", move);
      tile.removeEventListener("pointerup", drop);
      tile.removeEventListener("pointercancel", drop);
    };
    tile.addEventListener("pointermove", move);
    tile.addEventListener("pointerup", drop);
    tile.addEventListener("pointercancel", drop);
  });
}

// The window: the page inside is laid out at the width chosen, then shrunk to fit if it must.
const frame = document.querySelector<HTMLIFrameElement>(".screen iframe")!;
const pane = document.querySelector<HTMLElement>(".screen")!;
const grip = document.querySelector<HTMLButtonElement>(".grip")!;
const stage = document.querySelector<HTMLElement>(".stage")!;
const readout = document.querySelector<HTMLOutputElement>("#size")!;
const presets = all<HTMLButtonElement>(".sizes button");
const [NARROW, WIDE] = [390, 1280];
let width = WIDE;
function size(next: number) {
  width = Math.round(Math.min(WIDE, Math.max(NARROW, next)));
  const scale = Math.min(1, stage.clientWidth / width);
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

// Someone who has turned animation off gets the still pictures.
if (still) {
  for (const video of all<HTMLVideoElement>("video")) {
    video.removeAttribute("autoplay");
    video.pause();
    video.load();
  }
}
