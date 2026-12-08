// First pass at Lulu's side-view walk, from her side view (facing right), for Mila to fix up.
// 1: near foot forward, far foot back   2: passing, body up 1 px   3: near foot back, far foot forward   4: passing again
import fs from 'node:fs';
const l = fs.readFileSync('views/side.txt', 'utf8').split('\n').filter(Boolean);
const pal = l.filter(x => /^\S=#/.test(x)), base = l.filter(x => !/^\S=#/.test(x)).map(r => r.split(''));
const FOOT = { rows: [29, 30], x0: 12, x1: 22 };   // the bottom of her near foot
const footCells = []; for (const y of FOOT.rows) for (let x = FOOT.x0; x <= FOOT.x1; x++) if (base[y][x] !== '.') footCells.push([x, y, base[y][x]]);
const copy = () => base.map(r => [...r]);
const withFeet = (near, far) => {
  const g = copy();
  for (const [x, y] of footCells) g[y][x] = '.';
  if (far !== null) for (const [x, y, c] of footCells) { const X = x + far; if (g[y][X] === '.') g[y][X] = c === 'o' ? 'o' : 's'; }   // far foot: in shadow, behind
  for (const [x, y, c] of footCells) g[y][x + near] = c;                                                                          // near foot on top
  return g;
};
const lift = g => {   // body up 1 px: rows 0-28 move up; row 28 repeats, so the legs stretch to meet the feet
  const out = g.map(r => [...r]);
  for (let y = 0; y <= 27; y++) out[y] = [...g[y + 1]];
  return out;
};
const frames = [withFeet(2, -2), lift(withFeet(0, null)), withFeet(-2, 2), lift(withFeet(0, null))];
frames.forEach((g, i) => fs.writeFileSync(`walk/side-${i + 1}.txt`, pal.join('\n') + '\n' + g.map(r => r.join('')).join('\n') + '\n'));
