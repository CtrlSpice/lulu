// Lulu the axolotl, built up one layer at a time on a 320 x 320 artboard. The body is a peanut:
// two circles stacked on the mirror line, joined by a smooth waist.
// Settings are grouped by layer; every layer except `artboard` becomes its own named group in Rive,
// drawn in the order listed here (first is furthest back). buildShapes(params) is pure and returns
// shapes in Rive's createShapes format, each tagged with its layer; smooth.html draws the same shapes
// as SVG. Colours are #aarrggbb.

export const STORAGE_KEY = 'lulu-blob-params';
export const ARTBOARD = 'Lulu Blob';

export const defaultParams = {
  artboard: { mirrorX: 160 },
  // One scalloped wing per side, behind the head, mirrored: `lobes` overlapping round lobes, `length` out
  // from a root point (offsetX from the mirror line, at y), joined to the root by straight sides. The lobes
  // fan over `fan` degrees, aimed `tilt` degrees above horizontal. lobeSize is the middle lobe's radius;
  // taper makes the top lobes bigger and the bottom ones smaller. Shaded from the root colour out to the tip colour.
  gills: {
    offsetX: 28, y: 94, length: 44, lobeSize: 13, fan: 62, tilt: 8, lobes: 3, taper: 0.25,
    root: '#ffd9677f', tip: '#ffef9aa9',
  },
  // The outline is the "metaball" of the two circles: every point where
  // (top.radius / distance to top)² + (bottom.radius / distance to bottom)² = join.
  // Lower join makes a fatter, rounder waist; higher join pinches it in. points is how many
  // outline points Rive gets (more is smoother but has more points to edit by hand).
  body: {
    top: { y: 108, radius: 56 },
    bottom: { y: 228, radius: 56 },
    join: 1, points: 24,
    colour: { top: '#fff8dfdb', mid: '#fff2cfcb', midStop: 45, bottom: '#ffd59ca3' },
  },
  // Round button eyes, like an axolotl's, shaded like spheres: a radial gradient from a lit spot out to a
  // darker edge, reaching `spread` times the eye's radius. offsetX is each eye's distance from the mirror line.
  // The lit spot, shine and glint are measured in eye radii (0.5 = half the radius), so they scale with the
  // eye's size. Both eyes share one light from the same side, so she looks straight ahead.
  eyes: {
    offsetX: 22, y: 104, rx: 10, ry: 10,
    light: '#ffa86a8a', mid: '#ff7e3a5c', midStop: 65, edge: '#ff3a1530', lightX: -0.3, lightY: -0.4, spread: 1.5,
    shine: { x: -0.3, y: -0.4, size: 0.3, color: '#fffaf4ed' },
    glint: { x: 0.3, y: 0.5, size: 0.15, color: '#ccfaf4ed' },
  },
  // One smile curve with tapered ends, centred on the mirror line. y is where the ends sit, depth is how
  // far the smile dips below them, and middleUp lifts the centre (0 = plain smile, higher = uwu).
  // The default is a long, nearly flat Ditto-style line with both corners hooked up, as drawn by the user.
  mouth: { y: 112, halfWidth: 34, depth: 7, thickness: 1.5, middleUp: 0.5, color: '#ff7e3a5c' },
};

export const LAYERS = Object.keys(defaultParams).filter(k => k !== 'artboard');

// Saved settings from an older version keep their values and gain any new settings' defaults;
// settings that no longer exist are dropped.
export const withDefaults = (saved, base) => saved && typeof saved === 'object' && base && typeof base === 'object'
  ? Object.fromEntries(Object.entries(base).map(([k, v]) => [k, k in saved ? withDefaults(saved[k], v) : structuredClone(v)]))
  : saved ?? structuredClone(base);

const r2 = v => Math.round(v * 100) / 100;

// Closed Catmull-Rom spline through points, as cubic commands.
const smooth = pts => {
  const n = pts.length;
  return [{ commandType: 'moveTo', x: r2(pts[0][0]), y: r2(pts[0][1]) }, ...pts.map((p1, i) => {
    const p0 = pts[(i - 1 + n) % n], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    return { commandType: 'cubicTo', control1X: r2(p1[0] + (p2[0] - p0[0]) / 6), control1Y: r2(p1[1] + (p2[1] - p0[1]) / 6),
      control2X: r2(p2[0] - (p3[0] - p1[0]) / 6), control2Y: r2(p2[1] - (p3[1] - p1[1]) / 6), endX: r2(p2[0]), endY: r2(p2[1]) };
  }), { commandType: 'close' }];
};

// The polyline through pts, resampled to points about `step` apart along its length.
const evenly = (pts, step) => {
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  const total = lens.reduce((a, b) => a + b, 0), count = Math.max(4, Math.round(total / step));
  let seg = 0, start = 0;
  return [...Array(count + 1)].map((_, i) => {
    const at = total * i / count;
    while (seg < lens.length - 1 && start + lens[seg] < at) start += lens[seg++];
    const t = lens[seg] ? (at - start) / lens[seg] : 0, a = pts[seg], b = pts[seg + 1];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  });
};

// Points on the peanut outline, found along rays from the midpoint between the two circles.
const peanut = (m, t, b, join, count) => {
  const my = (t.y + b.y) / 2;
  const field = (x, y) => t.radius ** 2 / ((x - m) ** 2 + (y - t.y) ** 2) + b.radius ** 2 / ((x - m) ** 2 + (y - b.y) ** 2);
  return [...Array(Math.max(8, Math.round(count)))].map((_, i, all) => {
    const a = -Math.PI / 2 + i / all.length * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a);
    let lo = 0, hi = 400;
    for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; field(m + dx * mid, my + dy * mid) > join ? lo = mid : hi = mid; }
    return [m + dx * lo, my + dy * lo];
  });
};

const layerShapes = {
  // Rays from the root sweep from the top lobe's tangent to the bottom lobe's tangent; each ray ends at
  // the farthest lobe edge it crosses, which traces the lobes' outer outline. The root closes the shape.
  gills: (g, m) => [['right', 1], ['left', -1]].map(([side, dir]) => {
    const cx = m + dir * g.offsetX, deg = Math.PI / 180, n = Math.max(1, Math.round(g.lobes)), d = Math.max(1, g.length);
    const lobes = [...Array(n)].map((_, k) => {
      const t = n > 1 ? k / (n - 1) : 0.5;
      return { a: (-g.tilt + (t - 0.5) * g.fan) * deg, r: Math.max(0.5, g.lobeSize * (1 + g.taper * (1 - 2 * t))) };
    });
    const tangent = l => Math.asin(Math.min(1, l.r / d)), from = lobes[0].a - tangent(lobes[0]), to = lobes.at(-1).a + tangent(lobes.at(-1));
    const count = n * 200;
    // Rays that miss every lobe (a gap between lobes) are skipped, so the outline bridges the gap.
    const edge = [...Array(count + 1)].flatMap((_, i) => {
      const a = from + (to - from) * i / count;
      const r = Math.max(0, ...lobes.map(l => {
        const off = d * Math.sin(a - l.a);
        return Math.abs(off) > l.r ? 0 : d * Math.cos(a - l.a) + Math.sqrt(l.r ** 2 - off ** 2);
      }));
      return r ? [[cx + dir * r * Math.cos(a), g.y + r * Math.sin(a)]] : [];
    });
    // The rays bunch up mid-lobe and spread out near the tangents, which left corners where the sides meet
    // the lobes; respacing the outline evenly (about 3 units apart) keeps the spline smooth there.
    const outline = evenly([[cx, g.y], ...edge, [cx, g.y]], 3).slice(0, -1);
    return { name: `${side} gill`, paths: [{ commands: smooth(outline) }],
      paints: [{ paintType: 'fill', gradient: { type: 'radial', startX: cx, startY: g.y, endX: cx + dir * g.length * 1.2, endY: g.y,
        stops: [{ color: g.root, position: 0 }, { color: g.tip, position: 100 }] } }] };
  }),
  body: (b, m) => {
    const outline = peanut(m, b.top, b.bottom, b.join, b.points), ys = outline.map(q => q[1]), c = b.colour;
    return [{ name: 'blob',
      paints: [{ paintType: 'fill', gradient: { type: 'linear', startX: m, startY: Math.min(...ys), endX: m, endY: Math.max(...ys),
        stops: [{ color: c.top, position: 0 }, { color: c.mid, position: c.midStop }, { color: c.bottom, position: 100 }] } }],
      paths: [{ commands: smooth(outline) }] }];
  },
  // The left eye draws last, in front.
  eyes: (e, m) => {
    const fill = color => [{ paintType: 'fill', color }];
    const ellipse = (cx, cy, rx, ry) => smooth([...Array(12)].map((_, i) => [cx + rx * Math.cos(i * Math.PI / 6), cy + ry * Math.sin(i * Math.PI / 6)]));
    return [['right', -1], ['left', 1]].flatMap(([side, dir]) => {
      const r = Math.max(e.rx, e.ry), cx = m - dir * e.offsetX, lx = cx + e.lightX * r, ly = e.y + e.lightY * r;
      return [
        { name: `${side} eye`, paths: [{ commands: ellipse(cx, e.y, e.rx, e.ry) }],
          paints: [{ paintType: 'fill', gradient: { type: 'radial', startX: lx, startY: ly, endX: lx + r * e.spread, endY: ly,
            stops: [{ color: e.light, position: 0 }, { color: e.mid, position: e.midStop }, { color: e.edge, position: 100 }] } }] },
        { name: `${side} eye shine`, paints: fill(e.shine.color), paths: [{ commands: ellipse(cx + e.shine.x * r, e.y + e.shine.y * r, e.shine.size * r, e.shine.size * r) }] },
        { name: `${side} eye glint`, paints: fill(e.glint.color), paths: [{ commands: ellipse(cx + e.glint.x * r, e.y + e.glint.y * r, e.glint.size * r, e.glint.size * r) }] },
      ];
    });
  },
  // The lower edge runs: hooked-up corner -> rounded dip (depth below the corners, halfway out) ->
  // middle lifted back up by middleUp -> dip -> corner, flat through each dip and the middle so nothing
  // comes to a point (middleUp 0 = flat-bottomed smile, higher = uwu). The upper edge is the same curve
  // raised by the thickness, meeting the lower edge at the corners so they taper.
  mouth: ({ y, halfWidth: w, depth: d, thickness: t, middleUp: up, color }, x) => {
    const c = (a, b, e) => ({ commandType: 'cubicTo', control1X: r2(a[0]), control1Y: r2(a[1]), control2X: r2(b[0]), control2Y: r2(b[1]), endX: r2(e[0]), endY: r2(e[1]) });
    // One edge from the left corner to the right corner, `lift` higher everywhere except the corners.
    const edge = lift => {
      const dip = y + d - lift, mid = y + d - up - lift;
      return [
        c([x - w, y + 0.66 * d - lift], [x - 0.75 * w, dip], [x - 0.5 * w, dip]), c([x - 0.3 * w, dip], [x - 0.2 * w, mid], [x, mid]),
        c([x + 0.2 * w, mid], [x + 0.3 * w, dip], [x + 0.5 * w, dip]), c([x + 0.75 * w, dip], [x + w, y + 0.66 * d - lift], [x + w, y]),
      ];
    };
    // The upper edge is the same curve walked backwards, so swap each segment's controls and ends.
    const reverse = (segs, start) => segs.map((s, i) => {
      const from = i ? [segs[i - 1].endX, segs[i - 1].endY] : start;
      return c([s.control2X, s.control2Y], [s.control1X, s.control1Y], from);
    }).reverse();
    return [{ name: 'mouth', paints: [{ paintType: 'fill', color }], paths: [{ commands: [
      { commandType: 'moveTo', x: r2(x - w), y: r2(y) }, ...edge(0), ...reverse(edge(t), [x - w, y]), { commandType: 'close' },
    ] }] }];
  },
};

// All layers in draw order, or only the named ones.
export const buildShapes = (p, only = LAYERS) => LAYERS.filter(l => only.includes(l))
  .flatMap(layer => layerShapes[layer](p[layer], p.artboard.mirrorX).map(s => ({ layer, x: 0, y: 0, ...s })));
