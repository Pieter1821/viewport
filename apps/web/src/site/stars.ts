/**
 * The night sky of the landing page: small squares and crosses, the two shapes inside the logo.
 * They gather into the logo, then three screens, then one, and scatter behind the rest of the page.
 * They make way for the pointer. Only runs while the page is dark.
 */
type Point = [x: number, y: number];
export type Scene = "mark" | "screens" | "one" | "pen" | "sky";

const COLOURS = ["#ffffff", "#ffd731", "#fb4903", "#e9ccff", "#8f7dff", "#55db9c"];
/** How much of the sky each colour takes. Mostly white and warm, so that it stays restful. */
const SHARE = [0.36, 0.52, 0.74, 0.86, 0.93, 1];

/** Draws a shape out of sight and picks `count` places inside it. The shape is drawn in a square of 400. */
function sample(count: number, draw: (g: CanvasRenderingContext2D) => void): Point[] {
  const c = document.createElement("canvas");
  c.width = c.height = 400;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.fillStyle = g.strokeStyle = "#fff";
  draw(g);
  const { data } = g.getImageData(0, 0, 400, 400);
  const inside: number[] = [];
  for (let i = 0; i < 160000; i++) if (data[i * 4 + 3]! > 120) inside.push(i);
  const spots = Array.from({ length: count }, (): Point => {
    const i = inside[Math.floor(Math.random() * inside.length)] ?? 0;
    return [((i % 400) + Math.random()) / 200 - 1, (Math.floor(i / 400) + Math.random()) / 200 - 1];
  });
  // The colours take their places in order, so sorting makes them sweep across the shape and melt into each other.
  const place = new Map(spots.map((s) => [s, s[0] - s[1] * 0.45 + Math.random() * 0.75]));
  return spots.sort((a, b) => place.get(a)! - place.get(b)!);
}
function screen(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  g.lineWidth = 7;
  g.beginPath();
  g.roundRect(x, y, w, h, 14);
  g.stroke();
  // A page inside: a picture, a heading and two lines of text.
  g.globalAlpha = 0.99;
  g.fillRect(x + w * 0.14, y + h * 0.12, w * 0.72, h * 0.34);
  for (const [at, wide] of [[0.56, 0.6], [0.67, 0.72], [0.76, 0.5]] as const) g.fillRect(x + w * 0.14, y + h * at, w * wide, 6);
}

export async function stars(canvas: HTMLCanvasElement, still: boolean) {
  const g = canvas.getContext("2d")!;
  const count = innerWidth < 720 ? 1500 : 3400;
  const logo = new Image();
  logo.src = "/brand/mark.svg";
  await logo.decode();
  const shapes: Record<Exclude<Scene, "sky">, Point[]> = {
    mark: sample(count, (c) => c.drawImage(logo, 4, 18, 392, 366)),
    screens: sample(count, (c) => {
      screen(c, 6, 150, 62, 124);
      screen(c, 92, 112, 116, 164);
      screen(c, 232, 124, 162, 118);
    }),
    one: sample(count, (c) => screen(c, 110, 30, 180, 340)),
    pen: sample(count, (c) => {
      c.translate(200, 200);
      c.rotate(0.6);
      c.scale(3.1, 3.1);
      c.translate(-60, -60);
      c.fill(new Path2D("M60 2l34 56-16 42H42L26 58z"));
      c.fillRect(38, 104, 44, 15);
      c.globalCompositeOperation = "destination-out";
      c.lineWidth = 3.5;
      c.stroke(new Path2D("M60 2v50"));
      c.beginPath();
      c.arc(60, 62, 8, 0, 7);
      c.fill();
    }),
  };
  const all = Array.from({ length: count }, (_, i) => {
    const r = Math.random();
    return { x: Math.random() * innerWidth, y: Math.random() * innerHeight, vx: 0, vy: 0, a: 0, depth: Math.random() * 2 - 1, home: [Math.random(), Math.random()] as Point, size: 1.3 + Math.random() ** 3 * 3.4, cross: Math.random() < 0.3, colour: SHARE.findIndex((s) => r <= s), turn: Math.random() * 1.6, pull: 0.012 + Math.random() * 0.03, sky: i < count * 0.045, beat: Math.random() * 6.3 };
  });
  const byColour = COLOURS.map((_, k) => all.filter((p) => p.colour === k));

  let scene: Scene = "mark";
  let [w, h, ratio] = [0, 0, 1];
  const pointer = { x: -999, y: -999, tilt: 0 };
  let lean = 0;
  function fit() {
    ratio = Math.min(devicePixelRatio, 1.75);
    [w, h] = [innerWidth, innerHeight];
    canvas.width = w * ratio;
    canvas.height = h * ratio;
  }
  function draw(time: number, jump = false) {
    const narrow = w < 720;
    const size = narrow ? w * 0.42 : Math.min(w * 0.235, h * 0.4);
    const [cx, cy] = narrow ? [w / 2, h * (scene === "one" ? 0.3 : 0.56)] : [w * 0.735, h * 0.52];
    lean += (pointer.tilt - lean) * 0.05;
    const swing = Math.sin(time / 2600) * 0.16 + lean * 0.5;
    const [cos, sin] = [Math.cos(swing), Math.sin(swing)];
    const shape = scene === "sky" ? undefined : shapes[scene];
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    g.lineWidth = 1.1;
    let i = 0;
    for (let k = 0; k < COLOURS.length; k++) {
      // Three strengths, so that one path holds many of them.
      const paths = [new Path2D(), new Path2D(), new Path2D()];
      for (const p of byColour[k]!) {
        const spot = shape && !p.sky ? shape[i++ % count]! : undefined;
        let [tx, ty, alpha] = [0, 0, 0];
        if (spot) {
          // A little thickness, so that the shape turns like an object.
          const z = p.depth * 0.13;
          tx = cx + (spot[0] * cos + z * sin) * size;
          ty = cy + (spot[1] + z * 0.1) * size + Math.sin(time / 1400 + p.beat) * 2;
          alpha = 0.55 + p.depth * 0.3 + Math.sin(time / 700 + p.beat) * 0.12;
        } else {
          const far = 0.25 + (p.depth + 1) * 0.3;
          const round = (v: number, m: number) => ((v % m) + m) % m;
          tx = round(p.home[0] * (w + 80) + Math.sin(time / 5000 + p.beat) * 24 + lean * far * 90, w + 80) - 40;
          ty = round(p.home[1] * (h + 80) - scrollY * far * 0.35 - (time / 1000) * far * 7, h + 80) - 40;
          alpha = p.sky ? 0.42 : 0;
          // Those that left at one edge come back at the other at once.
          if (p.sky && (Math.abs(tx - p.x) > w / 2 || Math.abs(ty - p.y) > h / 2)) [p.x, p.y] = [tx, ty];
        }
        if (jump) [p.x, p.y, p.a] = [tx, ty, alpha];
        else {
          const [dx, dy] = [p.x - pointer.x, p.y - pointer.y];
          const near = dx * dx + dy * dy;
          if (near < 12100) {
            const push = (1 - Math.sqrt(near) / 110) * 2.6;
            const away = Math.sqrt(near) || 1;
            p.vx += (dx / away) * push;
            p.vy += (dy / away) * push;
          }
          p.vx = (p.vx + (tx - p.x) * p.pull) * 0.84;
          p.vy = (p.vy + (ty - p.y) * p.pull) * 0.84;
          p.x += p.vx;
          p.y += p.vy;
          p.a += (alpha - p.a) * 0.045;
        }
        if (p.a < 0.04) continue;
        const path = paths[p.a > 0.66 ? 2 : p.a > 0.4 ? 1 : 0]!;
        const s = p.size;
        const [c, d] = [Math.cos(p.turn) * s, Math.sin(p.turn) * s];
        if (p.cross) {
          path.moveTo(p.x - c, p.y - d);
          path.lineTo(p.x + c, p.y + d);
          path.moveTo(p.x + d, p.y - c);
          path.lineTo(p.x - d, p.y + c);
        } else {
          path.moveTo(p.x - c, p.y - d);
          path.lineTo(p.x + d, p.y - c);
          path.lineTo(p.x + c, p.y + d);
          path.lineTo(p.x - d, p.y + c);
          path.closePath();
        }
      }
      g.strokeStyle = COLOURS[k]!;
      paths.forEach((path, n) => {
        g.globalAlpha = [0.28, 0.62, 1][n]!;
        g.stroke(path);
      });
    }
  }

  let frame = 0;
  const loop = (time: number) => {
    draw(time);
    frame = requestAnimationFrame(loop);
  };
  addEventListener("resize", () => {
    fit();
    if (!frame && canvas.checkVisibility()) draw(0, true);
  });
  addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    [pointer.x, pointer.y, pointer.tilt] = [e.clientX, e.clientY, e.clientX / innerWidth - 0.5];
  });
  document.documentElement.addEventListener("pointerleave", () => (pointer.x = pointer.y = -999));
  fit();

  return {
    show(next: Scene) {
      if (next === scene) return;
      scene = next;
      if (still) draw(0, true);
    },
    run(on: boolean) {
      cancelAnimationFrame(frame);
      frame = 0;
      if (!on) return;
      if (still) draw(0, true);
      else frame = requestAnimationFrame(loop);
    },
  };
}
