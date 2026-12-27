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

// The bar takes the colours of whatever is under it.
const bar = document.querySelector<HTMLElement>(".bar")!;
const chapters = all<HTMLElement>("main > section, footer");
function ink() {
  const under = chapters.find((c) => c.getBoundingClientRect().bottom > bar.offsetHeight);
  if (under) bar.dataset.ink = under.dataset.ink;
}
addEventListener("scroll", ink, { passive: true });
ink();

// Someone who has turned animation off gets the still pictures.
if (still) {
  for (const video of all<HTMLVideoElement>("video")) {
    video.removeAttribute("autoplay");
    video.pause();
    video.load();
  }
}

const input = document.querySelector<HTMLInputElement>("#headline")!;
const title = document.querySelector<HTMLElement>("#sample-title")!;
const sample = document.querySelector<HTMLElement>(".sample")!;
const write = () => (title.textContent = input.value.trim() || "Say what you do.");
input.addEventListener("input", write);
for (const example of all<HTMLButtonElement>(".examples button")) {
  example.addEventListener("click", () => {
    input.value = example.textContent!;
    write();
  });
}
const swatches = all<HTMLButtonElement>(".swatches button");
for (const swatch of swatches) {
  swatch.addEventListener("click", () => {
    for (const s of swatches) s.setAttribute("aria-pressed", String(s === swatch));
    sample.style.setProperty("--accent", swatch.dataset.colour!);
  });
}

for (const toggle of all<HTMLButtonElement>(".band button")) {
  const band = toggle.parentElement!;
  const show = () => band.classList.toggle("on", toggle.getAttribute("aria-checked") === "true");
  toggle.addEventListener("click", () => {
    toggle.setAttribute("aria-checked", String(toggle.getAttribute("aria-checked") !== "true"));
    show();
  });
  show();
}
