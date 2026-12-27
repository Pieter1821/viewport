import { spring } from "motion";
import type { Animation, Entrance, Loop, ViewportNode } from "./model";

/**
 * Animations are presets. One definition drives both the canvas preview and the
 * CSS written into prototypes and published pages, so they move the same way.
 * Springs come from Motion (motion.dev, MIT).
 */

/** How far a layer is from where it rests. Distances are design pixels. */
export interface Pose {
  x: number;
  y: number;
  scale: number;
  rotate: number;
  opacity: number;
}
export const REST: Pose = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1 };

export const ENTRANCES: readonly { key: Entrance; label: string; from: Partial<Pose>; bounce: number }[] = [
  { key: "fade", label: "Fade in", from: { opacity: 0 }, bounce: 0 },
  { key: "rise", label: "Rise", from: { y: 60, opacity: 0 }, bounce: 0.25 },
  { key: "drop", label: "Drop", from: { y: -90, opacity: 0 }, bounce: 0.45 },
  { key: "pop", label: "Pop", from: { scale: 0.4, opacity: 0 }, bounce: 0.5 },
  { key: "left", label: "From left", from: { x: -90, opacity: 0 }, bounce: 0.25 },
  { key: "right", label: "From right", from: { x: 90, opacity: 0 }, bounce: 0.25 },
  { key: "spin", label: "Spin in", from: { rotate: -180, scale: 0.3, opacity: 0 }, bounce: 0.3 },
];

/** Loops as stops over one cycle. */
export const LOOPS: readonly { key: Loop; label: string; seconds: number; stops: readonly Partial<Pose>[] }[] = [
  { key: "float", label: "Float", seconds: 3, stops: [{}, { y: -12 }, {}] },
  { key: "pulse", label: "Pulse", seconds: 1.6, stops: [{}, { scale: 1.07 }, {}] },
  { key: "wiggle", label: "Wiggle", seconds: 1.2, stops: [{}, { rotate: -4 }, {}, { rotate: 4 }, {}] },
  { key: "turn", label: "Turn", seconds: 6, stops: [{}, { rotate: 360 }] },
];

export const isAnimated = (n: ViewportNode) => !!(n.animation?.enter || n.animation?.loop);

const ENTER_SECONDS = 0.7;
const curves = new Map<number, (ms: number) => number>();
/** Progress from 0 to 1 (and a little past, when it bounces) along a Motion spring. */
function springAt(bounce: number): (ms: number) => number {
  let curve = curves.get(bounce);
  if (!curve) {
    const generator = spring({ keyframes: [0, 1], visualDuration: ENTER_SECONDS * 0.6, bounce });
    curve = (ms) => (ms >= ENTER_SECONDS * 1000 ? 1 : generator.next(ms).value);
    curves.set(bounce, curve);
  }
  return curve;
}

const KEYS = Object.keys(REST) as (keyof Pose)[];
const mix = (a: Partial<Pose>, b: Partial<Pose>, p: number): Pose => {
  const out = { ...REST };
  for (const k of KEYS) out[k] = (a[k] ?? REST[k]) + ((b[k] ?? REST[k]) - (a[k] ?? REST[k])) * p;
  out.opacity = Math.min(1, Math.max(0, out.opacity));
  return out;
};

/** Where an animated layer is, `ms` after its screen appears. */
export function poseAt(animation: Animation, ms: number): Pose {
  const speed = animation.speed || 1;
  const t = Math.max(0, ms - (animation.delay ?? 0)) * speed;
  const enter = ENTRANCES.find((e) => e.key === animation.enter);
  const pose = enter ? mix(enter.from, REST, t > 0 ? springAt(enter.bounce)(t) : 0) : { ...REST };
  const loop = LOOPS.find((l) => l.key === animation.loop);
  if (!loop) return pose;
  const since = t - (enter ? ENTER_SECONDS * 1000 : 0);
  if (since <= 0) return pose;
  const at = ((since / 1000 / loop.seconds) % 1) * (loop.stops.length - 1);
  const i = Math.floor(at);
  // Turning keeps a steady speed; the others ease in and out of each stop.
  const p = loop.key === "turn" ? at - i : (1 - Math.cos((at - i) * Math.PI)) / 2;
  const step = mix(loop.stops[i]!, loop.stops[i + 1]!, p);
  return { x: pose.x + step.x, y: pose.y + step.y, scale: pose.scale * step.scale, rotate: pose.rotate + step.rotate, opacity: pose.opacity };
}

/** How long until the entrances are over, for stopping a preview. */
export const entranceEnd = (animation: Animation) => (animation.delay ?? 0) + (animation.enter ? (ENTER_SECONDS * 1000) / (animation.speed || 1) : 0);

// ---------- CSS

const round = (v: number) => Math.round(v * 1000) / 1000;
/** --u is one design pixel at whatever size the page is shown. */
const css = (p: Partial<Pose>) => {
  const out: string[] = [];
  if (p.x !== undefined || p.y !== undefined) out.push(`translate:calc(var(--u)*${p.x ?? 0}) calc(var(--u)*${p.y ?? 0})`);
  if (p.scale !== undefined) out.push(`scale:${p.scale}`);
  if (p.rotate !== undefined) out.push(`rotate:${p.rotate}deg`);
  if (p.opacity !== undefined) out.push(`opacity:${p.opacity}`);
  return out.join(";");
};
const easing = (bounce: number) => `linear(${Array.from({ length: 36 }, (_, i) => round(springAt(bounce)((i / 35) * ENTER_SECONDS * 1000))).join(",")})`;
/** Every property a loop moves must appear in all of its stops, or CSS would drift between them. */
const full = (stops: readonly Partial<Pose>[]) => {
  const moved = [...new Set(stops.flatMap((s) => Object.keys(s)))] as (keyof Pose)[];
  return stops.map((s) => Object.fromEntries(moved.map((k) => [k, s[k] ?? REST[k]])));
};

/** The `animation` value for a layer that carries these classes itself. */
export function animationCss(a: Animation): string {
  const speed = a.speed || 1;
  const enter = ENTRANCES.find((e) => e.key === a.enter);
  const loop = LOOPS.find((l) => l.key === a.loop);
  const delay = (a.delay ?? 0) / 1000;
  const parts: string[] = [];
  if (enter) parts.push(`vp-${enter.key} ${round(ENTER_SECONDS / speed)}s ${easing(enter.bounce)} ${round(delay)}s backwards`);
  if (loop) parts.push(`vp-${loop.key} ${round(loop.seconds / speed)}s ${loop.key === "turn" ? "linear" : "ease-in-out"} ${round(delay + (enter ? ENTER_SECONDS / speed : 0))}s infinite`);
  return parts.join(",");
}

export function motionKeyframes(): string {
  const enter = ENTRANCES.map((e) => `@keyframes vp-${e.key}{from{${css(e.from)}}}`);
  const loop = LOOPS.map((l) => `@keyframes vp-${l.key}{${full(l.stops).map((s, i) => `${round((i / (l.stops.length - 1)) * 100)}%{${css(s)}}`).join("")}}`);
  return [...enter, ...loop].join("\n");
}

export function motionCss(): string {
  const enter = ENTRANCES.map((e) => `@keyframes vp-${e.key}{from{${css(e.from)}}}\n.enter-${e.key}{animation:vp-${e.key} ${ENTER_SECONDS}s ${easing(e.bounce)} backwards}`);
  const loop = LOOPS.map((l) => {
    const frames = full(l.stops).map((s, i) => `${round((i / (l.stops.length - 1)) * 100)}%{${css(s)}}`).join("");
    return `@keyframes vp-${l.key}{${frames}}\n.loop-${l.key}{animation:vp-${l.key} ${l.seconds}s ${l.key === "turn" ? "linear" : "ease-in-out"} infinite}`;
  });
  return `.enter,.loop{width:100%;height:100%}\n${[...enter, ...loop].join("\n")}\n@media (prefers-reduced-motion:reduce){.enter,.loop{animation:none!important}}`;
}

/** Wrap a layer's drawing so that it moves. The parent must be a size container `width` design px wide. */
export function animated(n: ViewportNode, width: number, inner: string): string {
  if (!isAnimated(n)) return inner;
  const a = n.animation!;
  const speed = a.speed || 1;
  const enter = ENTRANCES.find((e) => e.key === a.enter);
  const loop = LOOPS.find((l) => l.key === a.loop);
  const delay = (a.delay ?? 0) / 1000;
  let out = inner;
  if (loop) out = `<div class="loop loop-${loop.key}" style="animation-duration:${round(loop.seconds / speed)}s;animation-delay:${round(delay + (enter ? ENTER_SECONDS / speed : 0))}s">${out}</div>`;
  if (enter) out = `<div class="enter enter-${enter.key}" style="animation-duration:${round(ENTER_SECONDS / speed)}s;animation-delay:${round(delay)}s">${out}</div>`;
  return `<div style="width:100%;height:100%;--u:calc(100cqw/${round(width)})">${out}</div>`;
}
