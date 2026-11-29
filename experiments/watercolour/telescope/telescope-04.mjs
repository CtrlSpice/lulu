// Watercolour telescope for Lulu, after no. 575 in the Benj. Pike's Son & Co. catalogue of optical instruments
// (https://archive.org/details/101211837.nlm.nih.gov/page/n61/mode/1up), painted with the same renderer (../paint.mjs)
// and in the same steps as Lulu's still (../axolotl-top-04.mjs).
// Run: SHEET_H=1800 node telescope-04.mjs [out.png]      (it needs a taller sheet than Lulu's 1000 x 700)
//
// Shapes: outline.json is the outline traced by measurement from the engraving. simplified.json holds the plain shapes
// of the stand. Changed on purpose from the trace: the brass pieces are a touch wider (BRASS_SCALE), the front cap also a
// touch longer; the two bands curve round the tube on both edges; the two spreader bars are plain and run into the legs;
// a short brass collar seats the glass under the taper.
// Paint, as chosen with Mila on 2026-11-29:
//   - madoromi inks, unshifted: blue shin-kai, brass ina-ho, wood yama-guri, each running out to the paper
//   - glass: the wide tube and its taper. Bare paper with a blue tint at its two edges, and level water that settles to
//     the low end at any tilt (TILT turns the tube about its pivot, BARE paints the tube alone)
//   - brass: the front cap, the two bands and the arm behind them, the disc, the collar, the narrow tail with its knob
//     and the eyepiece. Painted as turned metal: a golden wash, a core shadow, the highlight left bare
//   - wood: the stand. Painted as Lulu's legs are: one dark ink, a little darker underneath, with her leg settings
//   - no drawn lines anywhere and no outline round any piece: every edge is the wash's own edge, kept inside its piece
//   - no blotches or splats
// Size: see K below. It comes from measured references, listed in size-references.json.
import { W, H, N, makePaper, layer, save, useInk, fbm, blur, loadCurve } from '../paint.mjs';
import * as P from '../paint.mjs';
import { hexToLab, anchored } from '../match.mjs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = name => fileURLToPath(new URL(name, import.meta.url));
const out = process.argv[2] ?? here('./telescope-04.png');
const O = JSON.parse(readFileSync(here('./outline.json'), 'utf8'));
const SHAPES = Object.fromEntries(JSON.parse(readFileSync(here('./simplified.json'), 'utf8')).shapes.map(s => [s.name, s]));
makePaper();
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = v => Math.min(1, Math.max(0, v));

// traced px -> canvas px. K is a placeholder size (the telescope is sized later, with Lulu): it fills the sheet's height.
// Size, in Lulu's own pixels (her model is 1123 px long). Worked out from measured references (size-references.json):
// in period pictures of people at such telescopes the eyepiece sits at 0.84 to 1.0 of the user's eye height in the pose
// they take, and small telescopes are 3.6 to 4.3 of the user's head lengths long. Sitting up on her hind legs with her
// trunk at about 45 degrees (as far forward as she can lean with her weight still over her toes), Lulu's eye is 412 px
// above the ground. The eyepiece is 456 traced px above the feet, so K = 412 / 456. The tube is then 3.9 of her head
// lengths. Her arms are short: her paws reach the eyepiece end, not the knob.
const K = +(process.env.K ?? 0.903), Z = K / 0.47, C = ([x, y]) => [W / 2 + (x - 452) * K, H / 2 + (y - 696) * K];
if (H < 1380 * K + 60) throw new Error(`the sheet is ${H} px tall and the telescope needs about ${Math.ceil(1380 * K + 60)}: run with SHEET_H=1800`);

// ---- the tube: a round body along one straight axis, with the traced radius at every station ----
// TILT turns the tube about its pivot (degrees, + is steeper), to show how the dark ink settles. BARE paints the tube alone.
const TILT = +(process.env.TILT ?? 0) * Math.PI / 180, BARE = !!process.env.BARE, PIVOT = C(O.disc.outer.c);
const turnDir = ([x, y]) => [x * Math.cos(TILT) - y * Math.sin(TILT), x * Math.sin(TILT) + y * Math.cos(TILT)];
const turn = p => { const d = turnDir([p[0] - PIVOT[0], p[1] - PIVOT[1]]); return [PIVOT[0] + d[0], PIVOT[1] + d[1]]; };
const F0 = turn(C(O.axis.front)), U = turnDir(O.axis.u), NV = turnDir(O.axis.n), LT = O.axis.L * K;   // NV points across the tube, to its lit side
const TRACED = O.profile.map(p => ({ t: p.s * LT, r: p.r * K, part: p.part, arc: p.arc, name: p.arc_name }));
// Proportions: the brass pieces keep their traced shapes and are a touch bigger (BRASS_SCALE), so they sit on the glass
// like caps. Each one grows from the place where it meets the glass. Nothing else is changed.
const BRASS_SCALE = 1.12, FRONT_JOIN = TRACED.find(p => p.name === 'sleeveback').t, BACK_JOIN = TRACED.find(p => p.name === 'tailfront').t;
const FRONT_BRASS = new Set(['lip', 'cap', 'ring', 'sleeve']), BACK_BRASS = new Set(['collar', 'eyepiece cone', 'eyepiece neck', 'eyecup flare', 'eyecup rim']);
// The brass tail starts right under the taper (the lettered PIKE-CO band): the glass is the wide tube and its taper, the brass
// is the narrow tube below it, which carries the focus knob, and the eyepiece.
const TAIL_FROM = TRACED.find(p => p.name === 'tailback').t + 0.5;
// A short brass collar seats the glass under the taper, like the ring on the front cap. The tail keeps the engraving's full
// length: nothing is shortened or squashed.
const SEAT = 0.012 * LT, tailT = t => t;
const PROF = (() => {
  const out = [];
  for (const p of TRACED) {
    if (FRONT_BRASS.has(p.part)) out.push({ ...p, t: FRONT_JOIN - (FRONT_JOIN - p.t) * BRASS_SCALE, r: p.r * BRASS_SCALE });
    else if (p.part === 'drawtube' && p.t > TAIL_FROM) {
      const a = out[out.length - 1], seat = a.r * BRASS_SCALE * 1.16;
      out.push({ t: TAIL_FROM, r: a.r, part: 'drawtube' }, { t: TAIL_FROM, r: seat, part: 'seat', arc: 0.05, name: 'tailjoin' }, { t: TAIL_FROM + SEAT, r: seat, part: 'seat', arc: 0.05, name: 'seatback' },
        { t: TAIL_FROM + SEAT, r: a.r * BRASS_SCALE, part: 'tail' }, { ...p, t: tailT(p.t), r: p.r * BRASS_SCALE, part: 'tail' });
    } else if (BACK_BRASS.has(p.part)) out.push({ ...p, t: tailT(p.t), r: p.r * BRASS_SCALE });
    else out.push(p);
  }
  return out;
})();
const T0 = PROF[0].t, T1 = PROF[PROF.length - 1].t;                    // the two ends of the telescope along its axis
const STATIONS = {}; for (const p of PROF) (STATIONS[p.part] ??= []).push([p.t, p.r]);
const radiusAt = (part, t) => { const st = STATIONS[part]; if (t <= st[0][0]) return st[0][1]; for (let k = 1; k < st.length; k++) if (t <= st[k][0]) { const [t0, r0] = st[k - 1], [t1, r1] = st[k]; return t1 === t0 ? r1 : r0 + (r1 - r0) * (t - t0) / (t1 - t0); } return st[st.length - 1][1]; };
// the edges between the tube's pieces are the traced curved lines across it
const EDGES = [];
for (const p of PROF.slice(1, -1)) {
  if (EDGES.length && Math.abs(EDGES[EDGES.length - 1].t - p.t) < 1e-6) continue;
  const same = PROF.filter(q => Math.abs(q.t - p.t) < 1e-6), arc = same.find(q => q.arc !== undefined);
  EDGES.push({ t: p.t, r: arc ? arc.r : Math.max(...same.map(q => q.r)), k: arc ? arc.arc : 0, part: same[same.length - 1].part, name: arc?.name });
}
// The two bands hold the tube the way straps hold a bottle: each band's upper edge follows the same curve round the
// tube as its lower edge. (As traced, the upper edges were nearly straight, so the bands read as flat tabs.)
for (const [upper, lower] of [['b1front', 'b1back'], ['b2front', 'b2back']]) EDGES.find(e => e.name === upper).k = EDGES.find(e => e.name === lower).k;
const edgeT = (e, v) => e.t - e.k * e.r * Math.sqrt(clamp(1 - (v / e.r) ** 2));
const partAt = (t, v) => { let part = PROF[0].part; for (const e of EDGES) if (t >= edgeT(e, v)) part = e.part; return part; };
const BLUE = new Set(['tube', 'tailband', 'drawtube']), BAND = new Set();   // glass: the main tube, the lettered band and the draw tube down to the brass tail. The two bands are brass
const MOUTH = { a: O.opening.a * K * BRASS_SCALE, b: O.opening.b * K * BRASS_SCALE };                                        // the near edge of the open front end
const at = (t, v) => [F0[0] + U[0] * t + NV[0] * v, F0[1] + U[1] * t + NV[1] * v];

// ---- tube field: for every pixel, which piece it is in and where it is across that piece (VX: +1 lit edge, -1 shaded edge) ----
const A = { blue: new Float32Array(N), amber: new Float32Array(N), band: new Float32Array(N) }, VX = new Float32Array(N), TUBE = new Float32Array(N), RAD = new Float32Array(N);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const dx = x - F0[0], dy = y - F0[1], t = dx * U[0] + dy * U[1], v = dx * NV[0] + dy * NV[1];
  if (t < T0 - MOUTH.b - 3 || t > T1 + 3 || Math.abs(v) > MOUTH.a + 4) continue;
  const part = partAt(t, v), r = radiusAt(part, t);
  const d = Math.min(r - Math.abs(v), t - T0 + MOUTH.b * Math.sqrt(clamp(1 - (v / MOUTH.a) ** 2)), T1 - t);
  if (d <= -0.5) continue;
  const i = y * W + x, a = clamp(d + 0.5);                        // a clean edge, one pixel wide
  A[BLUE.has(part) ? 'blue' : BAND.has(part) ? 'band' : 'amber'][i] = a; TUBE[i] = a; VX[i] = Math.max(-1, Math.min(1, v / Math.max(1, r))); RAD[i] = r;
}

// ---- flat pieces: filled outlines, traced px -> canvas ----
const fill = pts => {
  const cov = new Float32Array(N), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const inside = (px, py) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > py) !== (yj > py) && px < (xj - xi) * (py - yi) / (yj - yi) + xi) c = !c; } return c; };
  for (let y = Math.max(0, Math.floor(Math.min(...ys)) - 1); y <= Math.min(H - 1, Math.ceil(Math.max(...ys)) + 1); y++) for (let x = Math.max(0, Math.floor(Math.min(...xs)) - 1); x <= Math.min(W - 1, Math.ceil(Math.max(...xs)) + 1); x++) {
    let n = 0; for (let sy = 0; sy < 3; sy++) for (let sx = 0; sx < 3; sx++) if (inside(x + (sx + 0.5) / 3 - 0.5, y + (sy + 0.5) / 3 - 0.5)) n++;
    cov[y * W + x] = n / 9;
  }
  return cov;
};
const ring = e => Array.from({ length: 72 }, (_, k) => { const a = 2 * Math.PI * k / 72, c = Math.cos(e.rot * Math.PI / 180), s = Math.sin(e.rot * Math.PI / 180), X = e.a * Math.cos(a), Y = e.b * Math.sin(a); return C([e.c[0] + X * c - Y * s, e.c[1] + X * s + Y * c]); });
const piece = name => fill(SHAPES[name].poly ? SHAPES[name].poly.map(C) : ring(SHAPES[name].ellipse));
const DISC_SHAPE = { ...O.disc.outer, a: O.disc.outer.a * BRASS_SCALE, b: O.disc.outer.b * BRASS_SCALE };
const DISC = BARE ? new Float32Array(N) : fill(ring(DISC_SHAPE)), KNOB = BARE ? new Float32Array(N) : (() => {
  // the knob sits on the brass tail, so it moves and grows with it
  const onTail = ([x, y]) => { const dx = x - F0[0], dy = y - F0[1], t = dx * U[0] + dy * U[1], v = dx * NV[0] + dy * NV[1]; return at(t, v * BRASS_SCALE); };
  const a = fill(SHAPES['knob stem'].poly.map(C).map(onTail)), b = fill(ring(SHAPES['knob'].ellipse).map(onTail)); return a.map((v, i) => Math.max(v, b[i]));
})();
const BRACKET = BARE ? new Float32Array(N) : piece('bracket').map((v, i) => v * (1 - TUBE[i]) * (1 - DISC[i]));   // the cradle's arm, behind the tube and the disc
const discAt = C(O.disc.outer.c), discR = DISC_SHAPE.a * K;

// ---- steps 1 to 3 for one coloured piece: base wash, the darker ink as its colour, the lifted highlight ----
const paintPiece = (light, dark, a, darkAt, across, radius, wet = { bleed: 6, soften: 2 }, baseAt = i => 0.22 + 0.07 * across(i) ** 2, shine = { light: 0.18, dark: 0.72, width: 0.1 }) => {
  const clip = a;                                                  // the paint stays inside the piece: a clean edge, nothing bleeds out
  useInk(light);
  const base = layer();
  for (let i = 0; i < N; i++) if (a[i]) base.D[i] = a[i] * baseAt(i);
  base.dry({ bleed: 6, cloud: 0.45, feather: 0.6, ring: 0.6, soften: 2, grain: 0.15, clip });               // her base wash, number for number
  useInk(dark);
  const mid = layer();
  for (let i = 0; i < N; i++) if (a[i]) mid.D[i] = a[i] * darkAt(i) * (0.75 + 0.5 * fbm((i % W) / 45, ((i / W) | 0) / 45, 3));
  // her middle wash. Its two distances are scaled to the piece: her body is about 190 px across and the tube about 45,
  // so her bleed of 20 px and soften of 6 px become 6 and 2. At her distances the dark ink floods the whole tube.
  mid.dry({ bleed: wet.bleed, cloud: 0.6, feather: 0.5, ring: 0.35, soften: wet.soften, grain: 0.5, clip, fine: true });
  const strip = new Float32Array(N);
  for (let i = 0; i < N; i++) if (a[i]) strip[i] = a[i] * clamp((Math.max(1.3, shine.width * radius(i)) - Math.abs(across(i) - 0.45) * radius(i)) / 1.2 + 0.5);
  const lifted = blur(strip, 1);
  for (const ink of [light, dark]) { useInk(ink); for (let i = 0; i < N; i++) if (lifted[i] > 0.01) P.S[i] *= 1 - (ink === dark ? shine.dark : shine.light) * Math.min(1, lifted[i]); }   // lifted as her ridge is
};
// step 4: fine dry lines in the darker ink, as paint.mjs line() lays them, several at once
const LINE = { width: 0.85, amount: 1.9 };   // laid on thick, as her wine lines are, so the darker ink reads as a clean outline
// As on Lulu, a firm line is kept for the few details that matter (here the water's surface). Everything else gets a soft one.
const SOFT = 0.55;
const marks = (ink, paths, hide, amount = LINE.amount * SOFT) => {
  useInk(ink); const L = layer();
  for (const pts of paths) L.stroke(pts, () => LINE.width, () => amount);
  for (let i = 0; i < N; i++) if (L.D[i]) P.S[i] += L.D[i] * (0.75 + 0.5 * P.F[i]) * (hide ? 1 - hide[i] : 1);   // left crisp
};

// ---- the tube's blue and brass pieces ----
// The darker ink goes on thin for colour (her middle wash is 0.5) and thick for lines, as on Lulu. That needs a dark ink
// with depth to spare, so each dark ink starts at a deep tone of its curve, as her wine does.
// The tube is a glass tube with water in it, painted as watercolour paints glass and water:
//   glass: the paper left bare, with a faint blue tint only at the two edges, where the wall turns away from us
//   water: the darker ink, deeper at the two edges and towards the bottom, with the lit strip left as a long reflection
//   surface: level, climbing the glass a little at each wall, a pale sheen just under it and one fine dark line along it
// The same amount of water is in the tube at every tilt (FILL of the tube's area), so where it sits depends on the tilt.
const FILL = 0.5, SLOSH = 0.95, SHADE = 0.22;
const [LEVEL, LOW_Y] = (() => { const ys = []; for (let i = 0; i < N; i++) if (A.blue[i] > 0.5) ys.push((i / W) | 0); ys.sort((p, q) => p - q); return [ys[Math.floor(ys.length * (1 - FILL))], ys[ys.length - 1]]; })();
const surfaceAt = i => LEVEL - 1.8 * Z * Math.abs(VX[i]) ** 3;
const glass = i => 0.04 + 0.5 * sm(0.55, 1, Math.abs(VX[i]));   // with no outline, this tint at the edges is what shows the glass
const settled = i => {
  const below = ((i / W) | 0) - surfaceAt(i); if (below < -0.5) return 0;
  const depth = clamp(below / Math.max(1, LOW_Y - LEVEL));
  return clamp(below + 0.5) * SLOSH * (0.5 + 0.35 * sm(0.3, 1, Math.abs(VX[i])) + 0.2 * depth);
};
const shade = across => i => SHADE * (1 - sm(-0.45, 0.5, across(i)));                 // the brass keeps only a faint shade, so it stays pale
const inFront = KNOB;                                    // the knob lies over the draw tube
const GLASS = A.blue, BRASS_TUBE = A.amber.map((v, i) => v * (1 - KNOB[i]));   // the knob lies over the brass tail
paintPiece('blueLight', 'blueDark', GLASS, settled, i => VX[i], i => RAD[i], { bleed: 9, soften: 2 }, glass);
// No line is drawn on the water. Its surface is the wash's own edge: it dries a little darker there and frays into the paper, as the wood's edges do.
// Brass, as watercolour paints turned metal: a full golden wash, a dark core shadow on the side away from the light,
// darker where the surface turns away at each edge, the highlight left almost bare, and a thin cast shadow under each ridge.
const BRASS = { base: 0.42, core: 0.6, edge: 0.3, cast: 0.45, wet: { bleed: 5, soften: 1 }, shine: { light: 0.85, dark: 0.9, width: 0.16 } };
const bump = (c, w, x) => Math.exp(-(((x - c) / w) ** 2));
const turned = across => i => BRASS.core * bump(-0.42, 0.26, across(i)) + BRASS.edge * sm(0.72, 1, Math.abs(across(i)));
// a shadow just behind each ridge: full where a wider piece stands in front, fainter at the other steps
const RIDGE_SHADOW = { seatback: 1, lipback: 1, ringback: 1, collarback: 1, ringfront: 0.5, neckfront: 0.5, neckback: 0.5, cupfront: 0.5 };
const RIDGES = EDGES.filter(e => RIDGE_SHADOW[e.name]);
const castAt = i => { const dx = (i % W) - F0[0], dy = ((i / W) | 0) - F0[1], t = dx * U[0] + dy * U[1], v = dx * NV[0] + dy * NV[1]; let c = 0; for (const e of RIDGES) { const d = t - edgeT(e, v); if (d >= 0 && d < 4 * Z) c = Math.max(c, RIDGE_SHADOW[e.name] * (1 - d / (4 * Z))); } return BRASS.cast * c; };
paintPiece('amberLight', 'amberDark', BRASS_TUBE, i => turned(j => VX[j])(i) + castAt(i), i => VX[i], i => RAD[i], BRASS.wet, i => BRASS.base + 0.1 * VX[i] ** 2, BRASS.shine);
{ // lines: only the traced curved edges between pieces. No outline round the body: as on Lulu, the wash's own edge is the edge.
  const edges = { blueDark: [], amberDark: [] }, inkOf = part => BLUE.has(part) ? 'blueDark' : BAND.has(part) ? null : 'amberDark';
  const across = (e, r) => Array.from({ length: 25 }, (_, j) => { const v = r * (1 - j / 12); return at(edgeT({ ...e, r }, v), v); });
  // no lines anywhere on the tube: every edge is a wash edge
  for (const [ink, paths] of Object.entries(edges)) marks(ink, paths, inFront);
}

// ---- the brass disc at the pivot: the same steps on a round flat face ----
if (!BARE) {
  const across = i => ((i % W - discAt[0]) * NV[0] + (((i / W) | 0) - discAt[1]) * NV[1]) / discR;
  // a flat round face: a soft round highlight towards the light, a crescent of shadow away from it, a darker rim
  const out = i => Math.hypot((i % W) - discAt[0], ((i / W) | 0) - discAt[1]) / discR;
  paintPiece('amberLight', 'amberDark', DISC, i => 0.55 * sm(0.15, -0.85, across(i)) + 0.26 * sm(0.70, 0.78, out(i)), across, () => discR, BRASS.wet,
    i => BRASS.base * (1 - 0.7 * bump(0.45, 0.3, across(i)) * (1 - sm(0.3, 0.7, out(i)))), { light: 0, dark: 0, width: 0 });
  // no line on the disc either: its rim is a slightly deeper wash
}

// ---- the cradle's arm and the focus knob: brass, flat faces, a shadow on the side away from the light ----
const flatBrass = cov => {
  let n = 0, cx = 0, cy = 0; for (let i = 0; i < N; i++) if (cov[i] > 0.5) { n++; cx += i % W; cy += (i / W) | 0; } if (!n) return; cx /= n; cy /= n;
  let r = 1; for (let i = 0; i < N; i++) if (cov[i] > 0.5) r = Math.max(r, Math.hypot((i % W) - cx, ((i / W) | 0) - cy));
  const across = i => (((i % W) - cx) * NV[0] + (((i / W) | 0) - cy) * NV[1]) / r;
  paintPiece('amberLight', 'amberDark', cov, i => 0.5 * sm(0.25, -0.9, across(i)), across, () => r, BRASS.wet, () => BRASS.base, { light: 0, dark: 0, width: 0 });
};
flatBrass(BRACKET); flatBrass(KNOB);

// ---- step 5: legs and armature, as Lulu's legs are painted: one dark ink, a little darker underneath ----
// Asked for on top of her leg recipe: clean edges, no brown bleeding past a piece, and joints that read.
// So the paint is kept inside each piece, and where one piece lies over another a fine dark line marks the joint.
useInk('fittings');
const underneath = cov => { const soft = blur(cov, 2); return cov.map((v, i) => v ? v * (1 - soft[Math.min(N - 1, i + 5 * W + 5)]) : 0); };   // the side away from the light
const JOINT = 1.2;                                                    // extra paint in a joint line
const beneath = new Float32Array(N);                                  // fittings paint already on the sheet, and still in view
const layPieces = (covs, inView) => {
  const L = layer(), inside = new Float32Array(N), joint = new Float32Array(N);
  for (const cov of covs) {
    const under = underneath(cov), soft = blur(cov, 1);
    for (let i = 0; i < N; i++) if (cov[i]) {
      L.D[i] = Math.max(L.D[i] * (1 - cov[i]), cov[i] * (0.9 + 0.4 * under[i]));                            // her leg paint: 0.9 to 1.3
      joint[i] = Math.max(joint[i] * (1 - cov[i]), cov.blend ? 0 : cov[i] * clamp((1 - soft[i]) * 3) * beneath[i]);   // this piece's edge, where it lies over another
      inside[i] = Math.max(inside[i], cov[i]);
    }
    if (!cov.blend) for (let i = 0; i < N; i++) if (cov[i]) beneath[i] = Math.max(beneath[i], cov[i] * (inView ? inView[i] : 1));
  }
  const clip = inView ? inside.map((v, i) => v * inView[i]) : inside;
  L.dry({ bleed: 5, cloud: 0.3, feather: 0.8, ring: 0.5, soften: 1.2, grain: 0.4, fine: true, clip });      // her leg settings, number for number
  for (let i = 0; i < N; i++) if (joint[i]) P.S[i] += JOINT * joint[i] * clip[i] * (0.75 + 0.5 * P.F[i]);
};
const clear = TUBE.map((t, i) => (1 - t) * (1 - DISC[i]) * (1 - BRACKET[i]));   // the tube, the disc and the cradle's arm lie over the stand
// The spreader, kept simple: two plain bars. Each runs on into the pieces it is fixed to, as in the engraving, so no end
// hangs loose, and it blends into them: no line is drawn where a bar meets a leg.
const SP = O.spreader, along = (p, u, by) => [p[0] + u[0] * by, p[1] + u[1] * by];
const longBar = (() => { const [a, b, c, d] = SP.bar, len = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]; return fill([along(a, u, -12), along(b, u, 12), along(c, u, 12), along(d, u, -12)].map(C)); })();
const lowerBar = (() => { const xs = SP.lower_bar.map(q => q[0]), left = Math.min(...xs), right = Math.max(...xs); return fill(SP.lower_bar.map(([x, y]) => C([x < left + 10 ? x - 12 : x > right - 2 ? x + 8 : x, y]))); })();
longBar.blend = lowerBar.blend = true;
if (!BARE) layPieces([piece('back leg'), piece('column'), lowerBar, longBar, piece('left leg'), piece('right leg'), piece('head plate'), piece('neck')], clear);
// the bands and the knob are brass now, so nothing wooden lies over the tube

// ---- inks: each madoromi curve as measured, from its chosen tone out to the paper (as Lulu's two inks run to the paper) ----
const hex = (ink, i) => { const c = loadCurve(ink), [L, a, b] = [c[i * 3], c[i * 3 + 1], c[i * 3 + 2]]; const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3; return '#' + [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(v => { v = clamp(v); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0'); }).join(''); };
const own = (ink, tones) => ({ curve: anchored(ink, tones.map(i => [hex(ink, i), i]), 'paper') });
save(out, {
  paper: hexToLab('#faf4ed'),
  curves: {
    blueLight: own('shin-kai', [60, 77]), blueDark: own('shin-kai', [10, 60, 77]),
    amberLight: own('ina-ho', [66, 77]), amberDark: own('ina-ho', [26, 66, 77]),
    fittings: own('yama-guri', [32, 77]),
  },
});
console.log('wrote', out);
