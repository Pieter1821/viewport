import { toGlb, type Mesh } from "@viewport/engine";

/** The mark in the round: two bevelled arms of a V, the right one folded in front of the left. */
export function logoModel(): string {
  const mesh: Mesh = { position: [], normal: [], color: [] };
  const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

  /** A convex outline, anticlockwise, given thickness. Colour runs from `low` to `high` up it. */
  const arm = (corners: [number, number][], z: number, low: string, high: string) => {
    const [from, to] = [hex(low), hex(high)];
    const depth = 0.5;
    const bevel = 0.12;
    // Round each corner with an arc wider than the bevel, so that the rings inside it never fold.
    const radius = 0.2;
    const outline: [number, number][] = [];
    corners.forEach((p, i) => {
      const heading = (q: [number, number]) => Math.atan2(q[1] - p[1], q[0] - p[0]);
      const back = heading(corners[(i + corners.length - 1) % corners.length]!);
      const on = heading(corners[(i + 1) % corners.length]!);
      // The angle inside the corner, and the way down its middle.
      const inside = (back - on + Math.PI * 4) % (Math.PI * 2);
      const middle = on + inside / 2;
      const reach = radius / Math.sin(inside / 2);
      const centre = [p[0] + Math.cos(middle) * reach, p[1] + Math.sin(middle) * reach];
      const sweep = Math.PI - inside;
      for (let s = 0; s <= 10; s++) {
        const a = middle + Math.PI - sweep / 2 + (sweep * s) / 10;
        outline.push([centre[0]! + Math.cos(a) * radius, centre[1]! + Math.sin(a) * radius]);
      }
    });
    const n = outline.length;
    const out = outline.map((_, i) => {
      const a = outline[(i + n - 1) % n]!;
      const b = outline[(i + 1) % n]!;
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [(b[1] - a[1]) / d, -(b[0] - a[0]) / d] as const;
    });
    // Rings from the back face, round the rim, to the front face.
    const steps = 6;
    const rings: { inset: number; z: number; lean: number; rise: number }[] = [];
    for (const side of [-1, 1])
      for (let s = 0; s <= steps; s++) {
        const a = ((side < 0 ? steps - s : s) / steps) * (Math.PI / 2);
        rings.push({ inset: bevel * (1 - Math.cos(a)), z: z + side * (depth / 2 - bevel + bevel * Math.sin(a)), lean: Math.cos(a), rise: side * Math.sin(a) });
      }
    const point = (r: number, i: number) => {
      const ring = rings[r]!;
      const [nx, ny] = out[i % n]!;
      const x = outline[i % n]![0] - nx * ring.inset;
      const y = outline[i % n]![1] - ny * ring.inset;
      const t = Math.min(1, Math.max(0, (y + 1.2) / 2.4 + x * 0.06));
      return { p: [x, y, ring.z], n: [nx * ring.lean, ny * ring.lean, ring.rise], c: from.map((v, k) => v + (to[k]! - v) * t) };
    };
    const triangle = (...points: ReturnType<typeof point>[]) => {
      for (const { p: at, n: normal, c } of points) {
        mesh.position.push(...at);
        mesh.normal.push(...normal);
        mesh.color.push(...c);
      }
    };
    for (let r = 0; r + 1 < rings.length; r++)
      for (let i = 0; i < n; i++) {
        triangle(point(r, i), point(r, i + 1), point(r + 1, i + 1));
        triangle(point(r, i), point(r + 1, i + 1), point(r + 1, i));
      }
    for (let i = 1; i + 1 < n; i++) {
      triangle(point(0, 0), point(0, i + 1), point(0, i));
      const last = rings.length - 1;
      triangle(point(last, 0), point(last, i), point(last, i + 1));
    }
  };

  arm([[-1.85, 1.15], [-0.5, -1.15], [0.45, -1.15], [-0.45, 1.15]], -0.14, "#1230e8", "#19d3ff");
  arm([[-0.3, -0.45], [0.2, -1.15], [1.85, 1.15], [0.6, 1.15]], 0.22, "#2a3cff", "#d266ff");
  return toGlb(mesh, 0.3, 0.14);
}
