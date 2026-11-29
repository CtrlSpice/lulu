// Checks the 3D telescope against the pixel telescope it is traced from, and that it stands up properly.
// Seen from the side, the 3D telescope's triangles must cover the same pixels as the pixel telescope.
// Run with: npm test
// usage: node tools/check-model.ts <pixel telescope mask> (tools/reference/pixel-telescope.txt, cut out of props/lulu-telescope.txt)
import { readFileSync } from 'node:fs';
import { buildTelescope, LULU_EYE_HEIGHT, UNIT, type Vec3, type Telescope } from '../dist/model.js';
import { buildMesh, PART, VERTEX_FLOATS } from '../dist/mesh.js';

const rows = readFileSync(process.argv[2], 'utf8').split('\n').filter(l => l.length && !l.startsWith(';'));
const W = rows[0].length, H = rows.length;
/** The pixel picture's grid: the stand's axis is at x = 34.5 and the ground at y = 31 (see TRACE in model.ts). */
const AXIS_X = 34.5, GROUND_Y = 31;

let fails = 0;
const check = (name: string, value: number, limit: number, unit = 'px'): void => {
  const ok = value <= limit;
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${Number.isInteger(value) ? value : value.toFixed(3)} ${unit} (limit ${limit})`);
};

const t = buildTelescope(), mesh = buildMesh(t), V = mesh.vertices, I = mesh.indices;
const dist = (p: Vec3, q: Vec3): number => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

// ---- 1. the side view covers the pixel telescope ----
// Draw every triangle of the mesh seen from the side (along, up) onto a grid 8 times finer than the pixel picture,
// then count how much of each picture pixel is covered.
const FINE = 8, cover = new Uint8Array(W * FINE * H * FINE);
const sx = (i: number): number => (V[i * VERTEX_FLOATS] / UNIT + AXIS_X) * FINE, sy = (i: number): number => (GROUND_Y - V[i * VERTEX_FLOATS + 2] / UNIT) * FINE;
for (let k = 0; k < I.length; k += 3) {
  const [x0, y0, x1, y1, x2, y2] = [sx(I[k]), sy(I[k]), sx(I[k + 1]), sy(I[k + 1]), sx(I[k + 2]), sy(I[k + 2])];
  const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (Math.abs(area) < 1e-9) continue;
  for (let y = Math.max(0, Math.floor(Math.min(y0, y1, y2))); y <= Math.min(H * FINE - 1, Math.ceil(Math.max(y0, y1, y2))); y++) {
    for (let x = Math.max(0, Math.floor(Math.min(x0, x1, x2))); x <= Math.min(W * FINE - 1, Math.ceil(Math.max(x0, x1, x2))); x++) {
      const px = x + 0.5, py = y + 0.5;
      const a = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) / area, b = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) / area;
      if (a >= 0 && b >= 0 && a + b <= 1) cover[y * W * FINE + x] = 1;
    }
  }
}
const covered = (x: number, y: number): number => { let n = 0; for (let j = 0; j < FINE; j++) for (let i = 0; i < FINE; i++) n += cover[(y * FINE + j) * W * FINE + x * FINE + i]; return n / (FINE * FINE); };
let reference = 0, missed = 0, extra = 0, overlap = 0, union = 0;
const picture: string[] = [];
for (let y = 0; y < H; y++) {
  let line = '';
  for (let x = 0; x < W; x++) {
    const want = rows[y][x] !== '.', c = covered(x, y), have = c >= 0.5;
    if (want) reference++;
    if (want && c < 0.25) missed++;   // a picture pixel the 3D telescope leaves (nearly) empty
    if (!want && c > 0.75) extra++;   // a pixel the 3D telescope (nearly) fills that the picture leaves empty
    overlap += want ? c : 0; union += want ? 1 : c;
    line += want && have ? '#' : want ? 'o' : have ? '+' : '.';
  }
  picture.push(line);
}
console.log(picture.slice(1).join('\n'));
console.log('side view: # both, o only the pixel telescope, + only the 3D telescope');
// A few pixels cannot agree: the 3D tube has straight edges where the picture has steps, its far end is cut square to
// the tube where the picture cuts it upright, and its legs are evenly spread where the picture's are half a pixel off.
// So up to 5 pixels (2 per cent of the picture's 245) may differ each way.
check('pixels of the pixel telescope that the 3D telescope leaves empty', missed, 5, `of ${reference} pixels`);
check('pixels the 3D telescope fills that the pixel telescope leaves empty', extra, 5, 'pixels');
check('share of the two side views that does not overlap', (1 - overlap / union) * 100, 15, 'per cent');

// ---- 2. it is the right size next to Lulu and stands on the ground ----
const eyepieceMiddle: Vec3 = [(t.eyepiece.eye[0] + t.tube.near[0]) / 2, (t.eyepiece.eye[1] + t.tube.near[1]) / 2, (t.eyepiece.eye[2] + t.tube.near[2]) / 2];
check('eyepiece: height above the ground differs from the height of Lulu\'s eye by', Math.abs(eyepieceMiddle[2] - t.ground - LULU_EYE_HEIGHT), 2);
let lowest = Infinity;
for (let i = 2; i < V.length; i += VERTEX_FLOATS) lowest = Math.min(lowest, V[i]);
check('lowest point: distance from the ground', Math.abs(lowest - t.ground), 0.01);
check('legs missing (of 3)', 3 - t.legs.length, 0, 'legs');
const legLength = t.legs.map(l => dist(l.from, l.to)), feet = t.legs.map(l => l.to), apart = feet.map((f, i) => dist(f, feet[(i + 1) % 3]));
check('legs: largest difference in length', Math.max(...legLength) - Math.min(...legLength), 0.001);
check('feet: largest difference in distance apart (equal means 120 degrees between the legs)', Math.max(...apart) - Math.min(...apart), 0.001);
// the middle of the tube is over the triangle of the feet, so it would not tip over
const mid: Vec3 = [(t.tube.near[0] + t.tube.far[0]) / 2, (t.tube.near[1] + t.tube.far[1]) / 2, 0];
const sideOf = (p: Vec3, a: Vec3, b: Vec3): number => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const signs = feet.map((f, i) => Math.sign(sideOf(mid, f, feet[(i + 1) % 3])));
check('middle of the tube outside the triangle of the feet', signs.every(s => s === signs[0]) ? 0 : 1, 0, '(0 = inside)');

// ---- 3. the parts fit together ----
check('tube: far end narrower than the near end by', Math.max(0, t.tube.nearRadius - t.tube.farRadius), 0);
check('tube: pitch differs from the traced 12.2 degrees by', Math.abs(t.pitch - 12.2), 0.1, 'degrees');
/** How far a point is outside the tube's surface (negative = inside). */
const outsideTube = (p: Vec3): number => {
  const d: Vec3 = [p[0] - t.tube.near[0], p[1] - t.tube.near[1], p[2] - t.tube.near[2]], along = d[0] * t.axis[0] + d[1] * t.axis[1] + d[2] * t.axis[2];
  const off = Math.hypot(d[0] - t.axis[0] * along, d[1] - t.axis[1] * along, d[2] - t.axis[2] * along), s = along / t.tube.length;
  return off - (t.tube.nearRadius + (t.tube.farRadius - t.tube.nearRadius) * s);
};
const { centre: mc, half: mh } = t.mount;
const mountTop = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [mc[0] + t.forward[0] * a * mh[0] + t.sideways[0] * b * mh[1], mc[1] + t.forward[1] * a * mh[0] + t.sideways[1] * b * mh[1], mc[2] + mh[2]] as Vec3);
check('mount: top corners sticking out of the tube by', Math.max(0, ...mountTop.map(outsideTube)), 0);
check('bolts: overlap with the tube above them', Math.max(0, ...t.bolts.map(b => t.boltRadius - outsideTube(b))), 0);
check('eyepiece: wider than the tube\'s near end by', Math.max(0, t.eyepiece.radius - t.tube.nearRadius), 0);
check('legs: gap between a leg\'s hinge and the neck', Math.max(0, ...t.legs.map(l => Math.hypot(l.from[0] - t.neck.to[0], l.from[1] - t.neck.to[1]) - t.neck.radius - l.radius * 1.25)), 0);

// ---- 4. the mesh is whole, and the telescope is the same wherever it stands ----
let bad = 0; for (const x of V) if (!Number.isFinite(x)) bad++;
check('mesh: numbers that are not finite', bad, 0, 'numbers');
let outOfRange = 0; for (const i of I) if (i >= V.length / VERTEX_FLOATS) outOfRange++;
check('mesh: triangle corners that point at no vertex', outOfRange, 0, 'corners');
const parts = new Set<number>(); for (let i = 6; i < V.length; i += VERTEX_FLOATS) parts.add(V[i]);
check('mesh: kinds of surface missing', Object.values(PART).filter(p => !parts.has(p)).length, 0, 'kinds');
const points = (m: Telescope): Vec3[] => [m.tube.near, m.tube.far, m.eyepiece.eye, m.lens.centre, m.mount.centre, ...m.bolts, m.neck.from, m.neck.to, ...m.legs.flatMap(l => [l.from, l.to]), ...m.braces.flatMap(b => [b.from, b.to])];
const moved = buildTelescope({ at: [420, -130, -75.4], heading: 137 }), p0 = points(t), p1 = points(moved);
let drift = 0;
for (let i = 0; i < p0.length; i++) { drift = Math.max(drift, Math.abs((p1[i][2] - moved.ground) - (p0[i][2] - t.ground))); for (let j = 0; j < i; j++) drift = Math.max(drift, Math.abs(dist(p0[i], p0[j]) - dist(p1[i], p1[j]))); }
check('moved and turned to another place: largest change in any distance or height', drift, 1e-6);

console.log(fails ? `${fails} FAILED` : 'all passed: seen from the side, the 3D telescope is the pixel telescope');
process.exit(fails ? 1 : 0);
