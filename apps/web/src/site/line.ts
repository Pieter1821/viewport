/**
 * One thick line in three dimensions runs down the whole page, and a pencil draws it as the page is scrolled.
 * It lives behind the words. One unit is one pixel of the page, so it stays where the sections are.
 */
import {
  BufferAttribute, CatmullRomCurve3, Color, ConeGeometry, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group, HemisphereLight, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PerspectiveCamera, PMREMGenerator, Quaternion, Scene, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector3, WebGLRenderer,
} from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const FIELD = 32;
const RINGS = 1500;
const ROUND = 22;
const [EMBER, SUNBURST, VIOLET, MINT] = ["#fb4903", "#ffc60a", "#5c4ade", "#2fcf86"];

interface Place {
  top: number;
  height: number;
  bottom: number;
}
interface Thing {
  body: Group;
  home: Vector3;
  push: Vector3;
  speed: Vector3;
  spin: number;
  turn: number;
  size: number;
}

/** Hundreds of fine bumps, so that the skin looks like felt and not like plastic. */
function grain(material: MeshPhysicalMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSpot;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vSpot;\nfloat speck(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }")
      .replace("#include <color_fragment>", "#include <color_fragment>\nfloat g = speck(floor(vSpot * 0.62)); diffuseColor.rgb *= 0.9 + g * 0.17;");
  };
  return material;
}

/** A flat outline made thick and soft at the edges. */
function puff(shape: Shape, deep: number, color: string) {
  const g = new ExtrudeGeometry(shape, { depth: deep, bevelEnabled: true, bevelThickness: deep * 0.5, bevelSize: deep * 0.42, bevelSegments: 8, curveSegments: 20 });
  g.center();
  // One skin over all of it, so that the light runs smoothly around the edge.
  g.deleteAttribute("normal");
  g.deleteAttribute("uv");
  const skin = mergeVertices(g, 1e-4);
  skin.computeVertexNormals();
  return new Mesh(skin, new MeshPhysicalMaterial({ color, roughness: 0.34, clearcoat: 0.6, clearcoatRoughness: 0.3 }));
}
const black = () => new MeshStandardMaterial({ color: "#0b0b0d", roughness: 0.4 });

function smile() {
  const s = new Shape();
  for (let i = 0; i <= 180; i++) {
    const a = (i / 180) * Math.PI * 2;
    const r = 0.4 + Math.cos(a * 8) * 0.06;
    s[i ? "lineTo" : "moveTo"](Math.cos(a) * r, Math.sin(a) * r);
  }
  const out = new Group().add(puff(s, 0.16, SUNBURST));
  for (const x of [-0.13, 0.13]) {
    const eye = new Mesh(new SphereGeometry(0.045, 16, 12), black());
    eye.position.set(x, 0.08, 0.17);
    eye.scale.set(1, 1.35, 0.6);
    out.add(eye);
  }
  const mouth = new Mesh(new TorusGeometry(0.15, 0.022, 10, 30, Math.PI * 0.8), black());
  mouth.rotation.z = Math.PI * 1.1;
  mouth.position.set(0, 0.01, 0.17);
  return out.add(mouth);
}
function arrow() {
  const s = new Shape();
  s.moveTo(-0.34, 0.4).lineTo(0.38, 0.06).lineTo(0.08, -0.04).lineTo(-0.06, -0.36).closePath();
  return new Group().add(puff(s, 0.15, MINT));
}
function links() {
  const out = new Group();
  for (const [x, turn] of [[-0.19, 0], [0.19, 1.15]] as const) {
    const ring = new Mesh(new TorusGeometry(0.2, 0.075, 20, 48), new MeshPhysicalMaterial({ color: VIOLET, roughness: 0.3, clearcoat: 0.7 }));
    ring.scale.x = 1.35;
    ring.position.x = x;
    ring.rotation.x = turn;
    out.add(ring);
  }
  return out;
}
/** A page with a picture and two lines of text on it. */
function card() {
  const plate = (w: number, h: number, r: number) => {
    const s = new Shape();
    s.moveTo(-w + r, -h).lineTo(w - r, -h).quadraticCurveTo(w, -h, w, -h + r).lineTo(w, h - r).quadraticCurveTo(w, h, w - r, h).lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r).lineTo(-w, -h + r).quadraticCurveTo(-w, -h, -w + r, -h);
    return s;
  };
  const out = new Group().add(puff(plate(0.24, 0.4, 0.08), 0.09, "#ffffff"));
  const put = (w: number, h: number, y: number, color: string) => {
    const m = puff(plate(w, h, Math.min(w, h) * 0.5), 0.035, color);
    m.position.set(0, y, 0.1);
    out.add(m);
  };
  put(0.19, 0.16, 0.17, EMBER);
  put(0.19, 0.025, -0.1, "#0b0b0d");
  put(0.13, 0.025, -0.22, "#0b0b0d");
  return out;
}
/** Its point is at the origin and it leans back along +y. */
function pencil() {
  const out = new Group();
  const part = (g: ConeGeometry | CylinderGeometry, color: string, y: number, rough = 0.4) => {
    const m = new Mesh(g, new MeshPhysicalMaterial({ color, roughness: rough, clearcoat: 0.5, flatShading: g.parameters.radialSegments === 6 }));
    m.position.y = y;
    out.add(m);
  };
  const cone = (r: number, h: number, sides: number) => new ConeGeometry(r, h, sides).rotateX(Math.PI);
  part(cone(0.055, 0.14, 20), "#0b0b0d", 0.07);
  part(cone(0.15, 0.4, 28), "#f3cf9f", 0.21, 0.8);
  part(new CylinderGeometry(0.155, 0.155, 1.5, 6), "#ffffff", 1.16);
  part(new CylinderGeometry(0.158, 0.158, 0.16, 6), "#0b0b0d", 1.72);
  part(new CylinderGeometry(0.15, 0.15, 0.17, 28), "#c9c9cf", 1.99, 0.2);
  part(new CylinderGeometry(0.15, 0.14, 0.24, 28), "#ff6fa8", 2.19, 0.7);
  return out;
}

/** `tooSlow` is called once, when this computer turns out not to keep up; the line is gone by then. */
export function startLine(canvas: HTMLCanvasElement, tooSlow: () => void) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: "high-performance" });
  let gone = false;
  const scene = new Scene();
  const light = new PMREMGenerator(renderer);
  scene.environment = light.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.42;
  light.dispose();
  const sun = new DirectionalLight("#fff", 2.2);
  sun.position.set(-0.5, 0.9, 1);
  scene.add(sun, new HemisphereLight("#fff", "#8a6fb0", 0.9));
  const camera = new PerspectiveCamera(FIELD, 1, 10, 20000);

  const skin = grain(new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.62, clearcoat: 0.18, clearcoatRoughness: 0.6 }));
  const tube = new Mesh(new TubeGeometry(), skin);
  tube.frustumCulled = false;
  const start = new Mesh(new SphereGeometry(1, 28, 20), skin.clone());
  (start.material as MeshPhysicalMaterial).vertexColors = false;
  (start.material as MeshPhysicalMaterial).color.set(EMBER);
  const tip = new Mesh(new SphereGeometry(1, 28, 20), grain(new MeshPhysicalMaterial({ roughness: 0.62 })));
  const pen = pencil();
  scene.add(tube, start, tip, pen);

  let wide = 0;
  let high = 0;
  let radius = 50;
  let curve = new CatmullRomCurve3([new Vector3(), new Vector3(1)]);
  /** For each ring: the lowest the line has been so far. Says how much of it belongs to a place on the page. */
  let reach: number[] = [];
  /** The ring where the loop behind the headline ends. It is there from the beginning. */
  let opened = 2;
  let colours: [number, Color][] = [];
  const things: Thing[] = [];
  const makers = [smile, card, arrow, links, smile, arrow, links];

  const at = (q: string): Place => {
    const box = document.querySelector(q)!.getBoundingClientRect();
    return { top: box.top + scrollY, height: box.height, bottom: box.bottom + scrollY };
  };
  const colour = (y: number, out = new Color()) => {
    const i = colours.findLastIndex(([from]) => y >= from);
    const [from, now] = colours[Math.max(0, i)]!;
    const last = colours[i - 1]?.[1];
    return last ? out.copy(last).lerp(now, Math.min(1, (y - from) / (high * 0.35))) : out.copy(now);
  };

  function lay() {
    if (gone) return;
    wide = document.documentElement.clientWidth;
    high = innerHeight;
    const phone = wide < 720;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, phone ? 2 : 1.5));
    renderer.setSize(wide, high, false);
    camera.aspect = wide / high;
    camera.position.z = high / 2 / Math.tan((FIELD * Math.PI) / 360);
    camera.far = camera.position.z * 3;
    camera.updateProjectionMatrix();
    radius = phone ? wide * 0.07 : Math.min(wide * 0.04, high * 0.075);

    const [opening, lapse, reel, make, art, free, close] = [".opening", "#timelapse", ".reel", "#make", "#paint", "#free", ".close"].map(at) as [Place, Place, Place, Place, Place, Place, Place];
    const p = (x: number, y: number, z = 0) => new Vector3((x - 0.5) * wide, -y, z * radius);
    const v = high;
    // By night the letters are light and thin, so the line keeps out of their way.
    const night = document.documentElement.dataset.theme === "dark";
    const path: Vector3[] = night && !phone
      ? [p(0.62, -v * 0.12, -2), p(0.66, v * 0.3, 0), p(0.9, v * 0.42, 1), p(0.88, v * 0.74, 2), p(0.64, v * 0.72, -1), p(0.6, v * 0.5, -3), p(0.74, v * 0.36, -3), p(0.79, v * 0.62, 4)]
      : phone
      ? [p(-0.25, v * 0.5, -1), p(0.3, v * 0.52, 1), p(0.95, v * 0.42, 0), p(1, v * 0.6, -2), p(0.45, v * 0.66, -1), p(0.3, v * 0.56, 3), p(0.62, v * 0.5, 2), p(0.75, v * (night ? 0.63 : 0.72), 0)]
      : [p(-0.12, v * 0.72, -1), p(0.16, v * 0.8, 0), p(0.4, v * 0.62, 2), p(0.56, v * 0.44, 0), p(0.72, v * 0.56, -3), p(0.66, v * 0.8, -1), p(0.5, v * 0.72, 3), p(0.6, v * 0.5, 4), p(0.8, v * 0.5, 2), p(0.79, v * 0.76, 1)];
    const loop = path.at(-1)!;
    // Behind the website in the opening it swings from side to side.
    const swing = (from: number, to: number, step: number, left: number, right: number, deep = 2) => {
      const n = Math.max(1, Math.round((to - from) / step));
      for (let i = 0; i < n; i++) path.push(p(i % 2 ? right : left, from + ((i + 0.5) / n) * (to - from), i % 2 ? deep : -deep));
    };
    swing(v * 1.15, opening.bottom - v * 0.2, v * 0.62, 0.08, 0.92);
    // A loop beside the heading, then down both sides of the timelapse.
    path.push(p(0.7, lapse.top + v * 0.12, 1), p(0.98, lapse.top + v * 0.3, -1), p(0.84, lapse.top + v * 0.52, -3));
    swing(reel.top + v * 0.5, reel.bottom - v * 0.3, v * 0.8, 0.02, 0.98, 3);
    path.push(p(0.55, make.top + v * 0.18, 0), p(0.9, make.top + v * 0.2, 2), p(0.96, make.top + v * 0.5, -2));
    swing(make.top + v * 0.75, make.bottom - v * 0.1, v * 0.55, 0.3, 0.8, 4);
    // Past the paintings at the edge, where it crosses no captions.
    const edge = phone ? 1.03 : 0.97;
    path.push(p(night || phone ? edge : 0.8, art.top + v * 0.2, 1), p(edge, art.top + v * 0.6, -1), p(edge, art.bottom - v * 0.2, 0));
    if (night || phone) path.push(p(0.97, free.top + v * 0.05, 0), p(1.01, free.top + v * 0.5, 1), p(0.95, free.bottom - v * 0.06, -1));
    else path.push(p(0.6, free.top + v * 0.12, 0), p(0.94, free.top + v * 0.3, 2), p(0.5, free.bottom - v * 0.08, -3));
    if (!night && !phone) path.push(p(0.2, close.top + v * 0.04, 0));
    path.push(p(night || phone ? 0.86 : 0.62, close.top + v * 0.14, 2), p(0.9, close.top + v * 0.09, 1), p(0.95, close.top + v * 0.24, 0), p(0.84, close.top + v * 0.32, 1));
    curve = new CatmullRomCurve3(path, false, "centripetal");

    colours = [[0, EMBER], [lapse.top - v * 0.1, SUNBURST], [make.top - v * 0.1, VIOLET], [close.top - v * 0.15, EMBER]].map(([y, c]) => [y as number, new Color(c)]);
    const g = new TubeGeometry(curve, RINGS, radius, ROUND, false);
    const spots = g.attributes.position as BufferAttribute;
    const paint = new Float32Array(spots.count * 3);
    const c = new Color();
    reach = [];
    opened = 2;
    let near = Infinity;
    for (let i = 0; i <= RINGS; i++) {
      const centre = curve.getPointAt(i / RINGS);
      reach.push(Math.max(reach.at(-1) ?? 0, -centre.y));
      const far = centre.distanceTo(loop);
      if (far < near) [near, opened] = [far, i];
      colour(-centre.y, c);
      for (let k = 0; k <= ROUND; k++) c.toArray(paint, (i * (ROUND + 1) + k) * 3);
    }
    g.setAttribute("color", new BufferAttribute(paint, 3));
    tube.geometry.dispose();
    tube.geometry = g;
    start.position.copy(curve.getPointAt(0));
    start.scale.setScalar(radius);

    const s = phone ? wide * 0.24 : Math.min(wide * 0.12, v * 0.24);
    const homes = [p(phone ? 0.8 : night ? 0.9 : 0.84, v * (phone ? 0.33 : night ? 0.24 : 0.8), 5), p(phone ? 0.18 : night ? 0.53 : 0.31, v * (phone ? (night ? 0.58 : 0.72) : night ? 0.8 : 0.63), 4), p(0.1, v * 1.5, 3), p(0.9, lapse.top + v * 0.3, 5), p(0.06, reel.top + v * 1.4, 3), p(0.94, make.top + v * 0.36, 5), p(0.88, free.top + v * 0.26, 4)];
    homes.forEach((home, i) => {
      const thing = (things[i] ??= (() => {
        const body = makers[i]!();
        scene.add(body);
        return { body, home, push: new Vector3(), speed: new Vector3(), spin: 0, turn: i * 1.7, size: 1 };
      })());
      thing.home = home;
      thing.size = s * (i < 2 ? 1.15 : 1);
    });
    pen.scale.setScalar(radius * 3);
    wake();
  }

  // ---------- what the visitor does
  const pointer = { x: 1e6, y: 1e6, was: 0 };
  addEventListener("pointermove", (e) => {
    const [dx, dy] = [e.clientX - pointer.x, e.clientY - pointer.y];
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    if (e.pointerType !== "mouse" || Math.hypot(dx, dy) > 400) return;
    // Anything the pointer passes is knocked aside, and finds its way back.
    for (const t of things) {
      const spot = t.body.position.clone().project(camera);
      const far = Math.hypot(((spot.x + 1) / 2) * wide - e.clientX, ((1 - spot.y) / 2) * high - e.clientY);
      if (far > t.size * 0.75) continue;
      t.speed.x += dx * 0.5;
      t.speed.y -= dy * 0.5;
      t.spin += (dx + dy) * 0.006;
    }
    wake();
  }, { passive: true });

  let drawn = 0;
  let y = scrollY;
  let asked = false;
  let hidden = false;
  let last = 0;
  const up = new Vector3(0, 1, 0);
  const lean = new Vector3(0.42, 0.78, 0.5).normalize();
  const hold = new Quaternion().setFromUnitVectors(up, lean);
  const spot = new Vector3();
  const aim = { x: 0, y: 0 };

  /** How many of the latest frames took long enough to be felt. */
  let [timed, slow] = [0, 0];

  function frame(now: number) {
    asked = false;
    if (hidden || gone) return;
    const took = now - last;
    // The first ones also wait for the page itself; a pause of a second is a window that was away.
    if (last && took < 1000 && ++timed > 10) slow += took > 70 ? 1 : -slow / 30;
    if (slow > 20) {
      gone = true;
      renderer.dispose();
      renderer.forceContextLoss();
      return tooSlow();
    }
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    y = scrollY;
    // How much of the line there is: all of it down to most of the way through the window.
    const end = y + high * 0.8 >= reach.at(-1)! || y + high >= document.documentElement.scrollHeight - 4;
    const goal = end ? RINGS : Math.max(opened, reach.findIndex((r) => r > y + high * 0.8));
    drawn += (goal - drawn) * (1 - Math.exp(-dt * (y < 2 ? 2.6 : 5)));
    const part = Math.min(1, drawn / RINGS);
    tube.geometry.setDrawRange(0, Math.floor(drawn) * ROUND * 6);
    curve.getPointAt(Math.floor(drawn) / RINGS, spot);
    tip.position.copy(spot);
    tip.scale.setScalar(radius);
    colour(-spot.y, (tip.material as MeshPhysicalMaterial).color);
    pen.position.copy(spot).addScaledVector(lean, radius * 0.6);
    const way = curve.getTangentAt(part);
    pen.quaternion.setFromAxisAngle(up, now * 0.0006).premultiply(hold);
    pen.rotateOnWorldAxis(new Vector3(0, 0, 1), -way.x * 0.22);

    aim.x += ((pointer.x < 1e5 ? pointer.x / wide - 0.5 : 0) - aim.x) * 0.05;
    aim.y += ((pointer.y < 1e5 ? pointer.y / high - 0.5 : 0) - aim.y) * 0.05;
    camera.position.set(aim.x * radius * 2.4, -(y + high / 2) - aim.y * radius * 2.4, camera.position.z);
    camera.lookAt(0, -(y + high / 2), 0);

    for (const t of things) {
      t.speed.addScaledVector(t.push, -dt * 26).multiplyScalar(Math.exp(-dt * 2.6));
      t.push.addScaledVector(t.speed, dt);
      t.spin *= Math.exp(-dt * 1.4);
      t.turn += dt * 0.5 + t.spin;
      t.body.position.copy(t.home).add(t.push);
      t.body.position.y += Math.sin(now * 0.0011 + t.home.y) * t.size * 0.06;
      t.body.rotation.set(Math.sin(t.turn * 0.8) * 0.35, Math.sin(t.turn) * 0.75 + t.spin * 6, Math.sin(t.turn * 0.6) * 0.22);
      t.body.scale.setScalar(t.size);
      t.body.visible = Math.abs(-t.body.position.y - (y + high / 2)) < high;
    }
    renderer.render(scene, camera);
    wake();
  }
  function wake() {
    if (asked || hidden || gone) return;
    asked = true;
    requestAnimationFrame(frame);
  }
  document.addEventListener("visibilitychange", () => {
    hidden = document.hidden;
    wake();
  });
  let soon = 0;
  let [lastWide, lastTall] = [0, 0];
  new ResizeObserver(() => {
    const [w, h] = [document.documentElement.clientWidth, document.body.offsetHeight];
    // A phone's address bar comes and goes: the line need not be made again for that.
    if (w === lastWide && Math.abs(h - lastTall) < 4) return;
    [lastWide, lastTall] = [w, h];
    clearTimeout(soon);
    soon = window.setTimeout(lay, 120);
  }).observe(document.body);
  addEventListener("resize", () => {
    clearTimeout(soon);
    soon = window.setTimeout(lay, 160);
  });
  new MutationObserver(lay).observe(document.documentElement, { attributeFilter: ["data-theme"] });
  lay();
  // Arriving in the middle of the page, the line above is there already.
  if (scrollY > high) drawn = Math.max(0, reach.findIndex((r) => r > scrollY));
}
