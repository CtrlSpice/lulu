// Turns the telescope model into triangles for the renderer. Every vertex carries where it is on the telescope, so the
// watercolour can be painted in the telescope's own coordinates (and so stays put on it when the view turns):
//   part  which kind of surface it is (PART)
//   s     tube, cap and eyepiece: position along, 0 at the end nearer Lulu to 1 at the far end. Stick: 0 to 1 along it.
//         Mount: a number for the face (0 the long sides, 0.6 the ends, 1 underneath). Glass: 0 the big lens, 1 the eye lens.
//   u     position across: -1 one side, 0 the middle line, +1 the other side (on glass: across the disc)
//   v     position up and down: +1 the top line, -1 underneath (on glass: up the disc. On the mount and a stick:
//         how much that bit of surface faces up)
//   lat   tube, cap and eyepiece: px round the tube from its top line. Mount: px up from its underside.
//         Stick: which stick. Glass: its radius in px.
import { type Telescope, type Vec3, type Stick } from './model.js';

export const PART = { tube: 1, cap: 2, lens: 3, eyepiece: 4, mount: 5, bolt: 6, stick: 7 } as const;
/** Floats per vertex: x y z | s u v part | lat */
export const VERTEX_FLOATS = 8;
export interface Mesh { readonly vertices: Float32Array; readonly indices: Uint32Array; }

const AROUND = 40;     // vertices round the tube
const TUBE_RINGS = 10; // rings along the tube, eyepiece end to cap

export function buildMesh(t: Telescope): Mesh {
  const v: number[] = [], idx: number[] = [];
  const count = (): number => v.length / VERTEX_FLOATS;
  const push = (p: Vec3, s: number, u: number, vz: number, part: number, lat: number): number => { v.push(p[0], p[1], p[2], s, u, vz, part, lat); return count() - 1; };
  const quad = (p: number, q: number, r: number, w: number): void => { idx.push(p, q, r, p, r, w); };
  const sub = (p: Vec3, q: Vec3): Vec3 => [p[0] - q[0], p[1] - q[1], p[2] - q[2]];
  const cross = (p: Vec3, q: Vec3): Vec3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const unit = (p: Vec3): Vec3 => { const l = Math.hypot(p[0], p[1], p[2]) || 1; return [p[0] / l, p[1] / l, p[2] / l]; };
  const mix = (p: Vec3, q: Vec3, k: number): Vec3 => [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + (q[2] - p[2]) * k];

  // ---- tube, cap, eyepiece: rings round the tube's middle line. The seam (where "px round" jumps) is underneath. ----
  const ring = (centre: Vec3, radius: number, s: number, part: number, lat = NaN): number => {
    const first = count();
    for (let j = 0; j <= AROUND; j++) {
      const th = -Math.PI + 2 * Math.PI * j / AROUND, cu = Math.sin(th), cv = Math.cos(th);
      push([centre[0] + (t.sideways[0] * cu + t.lift[0] * cv) * radius, centre[1] + (t.sideways[1] * cu + t.lift[1] * cv) * radius, centre[2] + (t.sideways[2] * cu + t.lift[2] * cv) * radius], s, cu, cv, part, Number.isNaN(lat) ? th * radius : lat);
    }
    return first;
  };
  const join = (a: number, b: number): void => { for (let j = 0; j < AROUND; j++) quad(a + j, a + j + 1, b + j + 1, b + j); };
  /** A flat round glass facing along the tube: its middle, then its rim. u and v are positions on the disc. */
  const glass = (centre: Vec3, radius: number, which: number): void => {
    const middle = push(centre, which, 0, 0, PART.lens, radius), rim = ring(centre, radius, which, PART.lens, radius);
    for (let j = 0; j < AROUND; j++) idx.push(middle, rim + j, rim + j + 1);
  };
  const { tube, eyepiece, lens } = t, radiusAt = (s: number): number => tube.nearRadius + (tube.farRadius - tube.nearRadius) * s;
  // the wall of the tube up to the cap, then the cap (its own ring where they meet, so the change of part is sharp)
  let last = ring(tube.near, tube.nearRadius, 0, PART.tube);
  for (let k = 1; k <= TUBE_RINGS; k++) { const s = tube.capFrom * k / TUBE_RINGS, next = ring(mix(tube.near, tube.far, s), radiusAt(s), s, PART.tube); join(last, next); last = next; }
  const capStart = ring(mix(tube.near, tube.far, tube.capFrom), radiusAt(tube.capFrom), tube.capFrom, PART.cap), capEnd = ring(tube.far, tube.farRadius, 1, PART.cap);
  join(capStart, capEnd);
  // the far end: the cap's rim, a short wall in to the glass, and the glass
  const rimInner = ring(tube.far, lens.radius, 1, PART.cap), wellFloor = ring(lens.centre, lens.radius, 1, PART.cap);
  join(capEnd, rimInner); join(rimInner, wellFloor);
  glass(lens.centre, lens.radius, 0);
  // the near end: the tube's end wall in to the eyepiece, the eyepiece, its rim and the eye lens
  join(ring(tube.near, tube.nearRadius, 0, PART.tube), ring(tube.near, eyepiece.radius, 0, PART.tube));
  const eyeEnd = ring(eyepiece.eye, eyepiece.radius, 0, PART.eyepiece);
  join(eyeEnd, ring(tube.near, eyepiece.radius, 1, PART.eyepiece));
  join(eyeEnd, ring(eyepiece.eye, eyepiece.radius * 0.7, 0, PART.eyepiece));
  glass(eyepiece.eye, eyepiece.radius * 0.7, 1);

  // ---- mount: a block, one flat face at a time ----
  const { centre: mc, half: mh } = t.mount, up: Vec3 = [0, 0, 1];
  const corner = (a: number, b: number, c: number): Vec3 => [mc[0] + t.forward[0] * a * mh[0] + t.sideways[0] * b * mh[1], mc[1] + t.forward[1] * a * mh[0] + t.sideways[1] * b * mh[1], mc[2] + c * mh[2]];
  const face = (corners: readonly (readonly [number, number, number])[], shade: number, facesUp: number, wide: number): void => {
    const first = count();
    corners.forEach(([a, b, c], k) => push(corner(a, b, c), shade, (k === 1 || k === 2 ? 1 : 0) * wide, facesUp, PART.mount, (c + 1) * mh[2]));
    quad(first, first + 1, first + 2, first + 3);
  };
  for (const b of [1, -1]) face([[-1, b, -1], [1, b, -1], [1, b, 1], [-1, b, 1]], 0, 0, 2 * mh[0]);     // the two long sides
  for (const a of [1, -1]) face([[a, -1, -1], [a, 1, -1], [a, 1, 1], [a, -1, 1]], 0.6, 0, 2 * mh[1]);   // the two ends
  face([[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]], 1, -1, 2 * mh[0]);                          // underneath
  face([[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], 0, 1, 2 * mh[0]);                               // the top (inside the tube)

  // ---- bolts and stand: small balls and round bars ----
  const ball = (c: Vec3, r: number, part: number, s: number, lat: number): void => {
    const RINGS = 6, SEG = 10, first = count();
    for (let i = 0; i <= RINGS; i++) for (let j = 0; j <= SEG; j++) {
      const ph = Math.PI * i / RINGS, th = 2 * Math.PI * j / SEG, x = Math.sin(ph) * Math.cos(th), y = Math.sin(ph) * Math.sin(th), z = Math.cos(ph);
      push([c[0] + x * r, c[1] + y * r, c[2] + z * r], s, x, z, part, lat);
    }
    for (let i = 0; i < RINGS; i++) for (let j = 0; j < SEG; j++) { const p = first + i * (SEG + 1) + j; quad(p, p + 1, p + SEG + 2, p + SEG + 1); }
  };
  const bar = (stick: Stick, id: number, flatEnd = false): void => {
    const d = unit(sub(stick.to, stick.from)), e1 = unit(Math.abs(d[2]) > 0.95 ? cross(d, [1, 0, 0]) : cross(d, up)), e2 = cross(d, e1), SIDES = 12, first = count();
    for (const [p, s] of [[stick.from, 0], [stick.to, 1]] as const) for (let j = 0; j <= SIDES; j++) {
      const th = 2 * Math.PI * j / SIDES, c = Math.cos(th), q = Math.sin(th), off: Vec3 = [e1[0] * c + e2[0] * q, e1[1] * c + e2[1] * q, e1[2] * c + e2[2] * q];
      push([p[0] + off[0] * stick.radius, p[1] + off[1] * stick.radius, p[2] + off[2] * stick.radius], s, c, off[2], PART.stick, id);
    }
    for (let j = 0; j < SIDES; j++) quad(first + j, first + j + 1, first + SIDES + 1 + j + 1, first + SIDES + 1 + j);
    if (flatEnd) { const middle = push(stick.to, 1, 0, d[2], PART.stick, id); for (let j = 0; j < SIDES; j++) idx.push(middle, first + SIDES + 1 + j, first + SIDES + 1 + j + 1); }
  };
  for (const b of t.bolts) ball(b, t.boltRadius, PART.bolt, 0, 0);
  bar(t.neck, 0, true); // the neck, with its flat underside
  t.legs.forEach((leg, i) => { bar(leg, 1 + i); ball(leg.from, leg.radius * 1.25, PART.stick, 0, 1 + i); ball(leg.to, leg.radius, PART.stick, 1, 1 + i); });
  t.braces.forEach((brace, i) => bar(brace, 4 + i));

  return { vertices: new Float32Array(v), indices: new Uint32Array(idx) };
}
