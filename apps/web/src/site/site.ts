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
