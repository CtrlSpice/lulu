// Smooth, borderless Lulu built from the pixel front view's proportions (1 pixel = 10 units).
// buildShapes(params) is pure: it returns shapes in Rive's createShapes format, which smooth.html
// also draws as SVG. Colours are #aarrggbb. Right-side parts mirror the left side around mirrorX.

export const defaultParams = {
  artboard: { size: 320, mirrorX: 160 },
  head: {
    cx: 160, cy: 122, rx: 100, ry: 72, roundness: 2.6, bottomSquash: 0.92,
    top: '#fff9e2de', mid: '#fff2cfcb', midStop: 55, bottom: '#ffe2b0b2',
    shadeY: 178, shadeRx: 82, shadeRy: 12, shadeColor: '#66c98a96', shadeFeather: 16,
  },
  freckles: {
    color: '#ffd9a0a8', size: 3.6,
    spots: [{ x: 145, y: 74 }, { x: 175, y: 74 }, { x: 126, y: 86 }, { x: 194, y: 86 }, { x: 146, y: 96 }, { x: 174, y: 96 }],
  },
  blush: { offsetX: 60, y: 152, rx: 13, ry: 7, color: '#88eb6f92', feather: 7 },
  // One smile curve with tapered ends; middleUp lifts the centre (0 = plain smile, higher = uwu).
  mouth: { x: 160, y: 148, halfWidth: 24, depth: 9, thickness: 3.5, middleUp: 3, color: '#ff7e3a5c' },
  eyes: {
    offsetX: 38, y: 124, rx: 18, ry: 19,
    irisTop: '#ff3a1530', irisMid: '#ff6e2f5e', irisMidStop: 70, irisBottom: '#ffa05a8a',
    rimRadius: 21, rimOffsetX: -3, rimOffsetY: 2, rimInner: '#fff59ab4', rimInnerStop: 70, rimOuter: '#ffeb6f92',
    shineX: -6, shineY: -8, shineSize: 5.5, shineColor: '#fffaf4ed',
    glintX: 6, glintY: 8, glintSize: 2.5, glintColor: '#ccfaf4ed',
  },
  // tilt is in degrees: lids + = inner end down (cross), - = outer end down (sad or sleepy).
  lids: { radius: 22, edgeY: -13, sag: 5, tilt: 0, top: '#fff0c2c2', bottom: '#ffe2a9ae' },
  gills: {
    rootWidth: 9, tipWidth: 6, tipRound: 1.1,
    base: '#ffc4467a', mid: '#ffeb6f92', midStop: 55, tip: '#fff59ab4',
    fronds: [
      { rootX: 80, rootY: 98, bendX: 52, bendY: 78, tipX: 26, tipY: 42 },
      { rootX: 78, rootY: 114, bendX: 40, bendY: 104, tipX: 8, tipY: 104 },
      { rootX: 80, rootY: 130, bendX: 50, bendY: 142, tipX: 20, tipY: 168 },
    ],
  },
  torso: {
    // A pear: narrow under the head, widest low at the hips, with a full round bottom.
    top: '#fff6d8d4', mid: '#fff2cfcb', midStop: 40, bottom: '#ffdca6aa', gradientTop: 184, gradientBottom: 300,
    outline: [
      { x: 160, y: 184 }, { x: 192, y: 188 }, { x: 214, y: 200 }, { x: 232, y: 218 }, { x: 246, y: 240 }, { x: 252, y: 262 },
      { x: 246, y: 283 }, { x: 226, y: 298 }, { x: 160, y: 305 }, { x: 94, y: 298 }, { x: 74, y: 283 }, { x: 68, y: 262 },
      { x: 74, y: 240 }, { x: 88, y: 218 }, { x: 106, y: 200 }, { x: 128, y: 188 },
    ],
  },
  belly: { cx: 160, cy: 262, rx: 58, ry: 30, color: '#80fff3ef', feather: 16 },
  // Arm and foot tilt is in degrees: + = outer end down.
  arms: { x: 76, y: 228, rx: 22, ry: 12, tilt: 20, color: '#ffecc0bf' },
  feet: { x: 104, y: 298, rx: 28, ry: 13, tilt: 0, color: '#ffe0aeb0' },
  groundShadow: { cx: 160, cy: 308, rx: 125, ry: 10, color: '#33000000', feather: 10 },
  // Only 3d/lulu-3d.html uses these. Depths are front-to-back sizes in the same units as widths;
  // gillSweep turns the gills back from the face in degrees. bellyPush rounds the lower front of the torso
  // forward (0 = none, 0.2 = a fifth deeper at the fullest point). The head's underside is a mushroom cap:
  // capInset lifts the middle of the underside (0 = round, 0.9 = deeply hollow), capLip is how far out
  // (as a fraction of the head's radius) the rim hangs lowest, and the neck is a stem set neckBack behind the face.
  // The muzzle is a broad bulge on the lower face (between Yoshi's snout and a Goomba's jaw), centred at
  // front-view y muzzleY, muzzleWidth and muzzleHeight from its centre to its edges, pushed forward by muzzlePush.
  // muzzleSoftness shapes the falloff: 0.5 = broad and flat-fronted (Goomba), 2 = pointed (snout).
  threeD: {
    headDepth: 80, muzzleY: 160, muzzleWidth: 76, muzzleHeight: 38, muzzlePush: 34, muzzleSoftness: 0.9, capInset: 0.6, capLip: 0.8, neckWidth: 60, neckDepth: 42, neckBack: 34, neckColor: '#ffd9a2a7',
    torsoDepth: 0.9, bellyPush: 0.2, armDepth: 12, footDepth: 30, footForward: 48,
    gillThickness: 3, gillSweep: 30, gillBack: 10, light: 0.45,
  },
};

// Saved settings from an older version keep their values and gain any new settings' defaults;
// settings that no longer exist are dropped.
export const withDefaults = (saved, base) => Array.isArray(base)
  ? (Array.isArray(saved) ? saved.map((v, i) => withDefaults(v, base[i] ?? base[0])) : structuredClone(base))
  : saved && typeof saved === 'object' && base && typeof base === 'object'
    ? Object.fromEntries(Object.entries(base).map(([k, v]) => [k, k in saved ? withDefaults(saved[k], v) : structuredClone(v)]))
    : saved ?? structuredClone(base);
export const STORAGE_KEY = 'smooth-lulu-params';

const r2 = v => Math.round(v * 100) / 100;
const M = (x, y) => ({ commandType: 'moveTo', x: r2(x), y: r2(y) });
const C = (a, b, e) => ({ commandType: 'cubicTo', control1X: r2(a[0]), control1Y: r2(a[1]), control2X: r2(b[0]), control2Y: r2(b[1]), endX: r2(e[0]), endY: r2(e[1]) });
const Z = { commandType: 'close' };

// Closed Catmull-Rom spline through points, as cubic commands.
const smooth = pts => {
  const n = pts.length;
  const segments = pts.map((p1, i) => {
    const p0 = pts[(i - 1 + n) % n], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    return C([p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6], p2);
  });
  return [M(...pts[0]), ...segments, Z];
};
const ring = (n, f) => [...Array(n)].map((_, i) => f(2 * Math.PI * i / n));
// Rotates a point clockwise on screen by deg around (cx, cy).
const turn = (cx, cy, deg) => ([x, y]) => {
  const a = deg * Math.PI / 180, dx = x - cx, dy = y - cy;
  return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)];
};
const ellipse = (cx, cy, rx, ry, n = 12, deg = 0) => smooth(ring(n, t => [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]).map(turn(cx, cy, deg)));
// Rotates every point of a command list around (cx, cy).
const turnCommands = (cmds, cx, cy, deg) => {
  const f = turn(cx, cy, deg), pt = (c, x, y) => { const [a, b] = f([c[x], c[y]]); return { [x]: r2(a), [y]: r2(b) }; };
  return cmds.map(c => c.commandType === 'cubicTo' ? { ...c, ...pt(c, 'control1X', 'control1Y'), ...pt(c, 'control2X', 'control2Y'), ...pt(c, 'endX', 'endY') }
    : c.commandType === 'close' ? c : { ...c, ...pt(c, 'x', 'y') });
};
const superellipse = (cx, cy, rx, ry, p, squashBottom) => smooth(ring(16, t => {
  const c = Math.cos(t), s = Math.sin(t);
  return [cx + rx * Math.sign(c) * Math.abs(c) ** (2 / p), cy + ry * Math.sign(s) * Math.abs(s) ** (2 / p) * (s > 0 ? squashBottom : 1)];
}));

// Tapered frond along a quadratic spine root -> bend -> tip, with a rounded tip.
const frond = (root, bend, tip, wRoot, wTip, tipRound) => {
  const spine = [...Array(7)].map((_, i) => {
    const t = i / 6, u = 1 - t;
    return [u * u * root[0] + 2 * u * t * bend[0] + t * t * tip[0], u * u * root[1] + 2 * u * t * bend[1] + t * t * tip[1], wRoot + (wTip - wRoot) * t];
  });
  const side = sgn => spine.map(([x, y, w], i) => {
    const [ax, ay] = spine[Math.max(0, i - 1)], [bx, by] = spine[Math.min(6, i + 1)], l = Math.hypot(bx - ax, by - ay) || 1;
    return [x - sgn * (by - ay) / l * w, y + sgn * (bx - ax) / l * w];
  });
  const [tx, ty] = spine[6], [px, py] = spine[5], l = Math.hypot(tx - px, ty - py) || 1;
  return smooth([...side(1), [tx + (tx - px) / l * wTip * tipRound, ty + (ty - py) / l * wTip * tipRound], ...side(-1).reverse()]);
};

// Circle arc as cubics; angles in degrees, clockwise on screen when a1 < a2.
const arc = (cx, cy, R, a1, a2) => {
  const segs = Math.max(1, Math.ceil(Math.abs(a2 - a1) / 90)), d = (a2 - a1) / segs * Math.PI / 180, k = 4 / 3 * Math.tan(d / 4);
  return [...Array(segs)].map((_, i) => {
    const a = a1 * Math.PI / 180 + i * d, b = a + d;
    const p = [cx + R * Math.cos(a), cy + R * Math.sin(a)], q = [cx + R * Math.cos(b), cy + R * Math.sin(b)];
    return C([p[0] - k * R * Math.sin(a), p[1] + k * R * Math.cos(a)], [q[0] + k * R * Math.sin(b), q[1] - k * R * Math.cos(b)], q);
  });
};

// Eyelid: the top cap of a circle down to height yE; the lower edge bows down by `sag` (negative bows up).
const lid = (cx, cy, R, yE, sag) => {
  const y = Math.max(cy - R + 0.5, Math.min(cy + R - 0.5, yE));
  const h = Math.sqrt(R * R - (y - cy) ** 2), a = Math.asin((y - cy) / R) * 180 / Math.PI;
  const L = [cx - h, y], Rt = [cx + h, y];
  return [M(...L), ...arc(cx, cy, R, 180 - a, 360 + a), C([Rt[0] - h * 0.6, y + sag], [L[0] + h * 0.6, y + sag], L), Z];
};

// Lower edge runs end -> lifted middle -> end; the upper edge is the same curve raised by the thickness,
// meeting the lower edge at the ends so they taper.
const mouth = ({ x, y, halfWidth: w, depth: d, thickness: t, middleUp: up }) => {
  const mid = y + d - up;
  return [
    M(x - w, y), C([x - w, y + 0.66 * d], [x - 0.45 * w, y + d], [x, mid]), C([x + 0.45 * w, y + d], [x + w, y + 0.66 * d], [x + w, y]),
    C([x + w, y + 0.66 * d - t], [x + 0.45 * w, y + d - t], [x, mid - t]), C([x - 0.45 * w, y + d - t], [x - w, y + 0.66 * d - t], [x - w, y]), Z,
  ];
};

const fill = color => [{ paintType: 'fill', color }];
const stops = list => list.map(([color, position]) => ({ color, position }));
const linear = (x1, y1, x2, y2, list) => [{ paintType: 'fill', gradient: { type: 'linear', startX: x1, startY: y1, endX: x2, endY: y2, stops: stops(list) } }];
const radial = (cx, cy, r, list) => [{ paintType: 'fill', gradient: { type: 'radial', startX: cx, startY: cy, endX: cx + r, endY: cy, stops: stops(list) } }];
const soft = (color, strength) => [{ paintType: 'fill', color, feather: { strength } }];
const shape = (part, name, paints, commands) => ({ part, name, x: 0, y: 0, paints, paths: [{ commands }] });

// Draw order is list order: first is furthest back.
export const buildShapes = p => {
  const mx = x => 2 * p.artboard.mirrorX - x;
  const sides = [['left', x => x], ['right', mx]];
  const g = p.gills, gillStops = [[g.base, 0], [g.mid, g.midStop], [g.tip, 100]];
  const gills = sides.flatMap(([side, X]) => g.fronds.map((f, i) => shape(`${side}-gill`, `${side} gill ${i + 1}`,
    linear(X(f.rootX), f.rootY, X(f.tipX), f.tipY, gillStops),
    frond([X(f.rootX), f.rootY], [X(f.bendX), f.bendY], [X(f.tipX), f.tipY], g.rootWidth, g.tipWidth, g.tipRound))));
  const t = p.torso, h = p.head, e = p.eyes, l = p.lids;
  // dir is 1 on the left and -1 on the right, so one tilt value mirrors across sides.
  const limbs = sides.flatMap(([side, X]) => {
    const dir = side === 'left' ? 1 : -1;
    return [
      shape('body', `${side} foot`, fill(p.feet.color), ellipse(X(p.feet.x), p.feet.y, p.feet.rx, p.feet.ry, 12, -dir * p.feet.tilt)),
      shape('body', `${side} arm`, fill(p.arms.color), ellipse(X(p.arms.x), p.arms.y, p.arms.rx, p.arms.ry, 12, -dir * p.arms.tilt)),
    ];
  });
  const eyes = sides.flatMap(([side, X]) => {
    const cx = X(p.artboard.mirrorX - e.offsetX), dir = side === 'left' ? 1 : -1;
    const rimX = cx + e.rimOffsetX * dir, rimY = e.y + e.rimOffsetY;
    return [
      shape(`${side}-eye`, `${side} eye rim light`, radial(rimX, rimY, e.rimRadius + 1, [[e.rimInner, e.rimInnerStop], [e.rimOuter, 100]]), ellipse(rimX, rimY, e.rimRadius, e.rimRadius)),
      shape(`${side}-eye`, `${side} eye`, linear(cx, e.y - e.ry, cx, e.y + e.ry, [[e.irisTop, 0], [e.irisMid, e.irisMidStop], [e.irisBottom, 100]]), ellipse(cx, e.y, e.rx, e.ry)),
      shape(`${side}-eye`, `${side} eye shine`, fill(e.shineColor), ellipse(cx + e.shineX, e.y + e.shineY, e.shineSize, e.shineSize)),
      shape(`${side}-eye`, `${side} eye glint`, fill(e.glintColor), ellipse(cx + e.glintX, e.y + e.glintY, e.glintSize, e.glintSize)),
      shape(`${side}-lid`, `${side} lid`, linear(rimX, rimY - l.radius, rimX, rimY + l.edgeY, [[l.top, 0], [l.bottom, 100]]), turnCommands(lid(rimX, rimY, l.radius, rimY + l.edgeY, l.sag), rimX, rimY, dir * l.tilt)),
    ];
  });
  return [
    shape('shadow', 'ground shadow', soft(p.groundShadow.color, p.groundShadow.feather), ellipse(p.groundShadow.cx, p.groundShadow.cy, p.groundShadow.rx, p.groundShadow.ry)),
    ...gills,
    ...limbs,
    shape('body', 'torso', linear(160, t.gradientTop, 160, t.gradientBottom, [[t.top, 0], [t.mid, t.midStop], [t.bottom, 100]]), smooth(t.outline.map(q => [q.x, q.y]))),
    shape('body', 'belly light', soft(p.belly.color, p.belly.feather), ellipse(p.belly.cx, p.belly.cy, p.belly.rx, p.belly.ry)),
    shape('head', 'head', linear(h.cx, h.cy - h.ry, h.cx, h.cy + h.ry, [[h.top, 0], [h.mid, h.midStop], [h.bottom, 100]]), superellipse(h.cx, h.cy, h.rx, h.ry, h.roundness, h.bottomSquash)),
    shape('head', 'head shading', soft(h.shadeColor, h.shadeFeather), ellipse(h.cx, h.shadeY, h.shadeRx, h.shadeRy)),
    ...p.freckles.spots.map((s, i) => shape('head', `freckle ${i + 1}`, fill(p.freckles.color), ellipse(s.x, s.y, p.freckles.size, p.freckles.size, 8))),
    ...sides.map(([side, X]) => shape('head', `${side} blush`, soft(p.blush.color, p.blush.feather), ellipse(X(p.artboard.mirrorX - p.blush.offsetX), p.blush.y, p.blush.rx, p.blush.ry))),
    shape('head', 'mouth', fill(p.mouth.color), mouth(p.mouth)),
    ...eyes,
  ];
};
