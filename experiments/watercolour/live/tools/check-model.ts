// Checks that the 3D model, seen straight from above in its rest pose, is the still picture axolotl-top-04:
// same midline, same half widths, same eyes, same shoulders and same back legs. It also checks her skeleton: that
// bending a joint moves what it should and nothing else. Run with: npm test
// usage: node tools/check-model.ts <full geometry json> <guide geometry json> (both dumped by axolotl-top-04.mjs)
import { readFileSync } from 'node:fs';
import { MOVES, addToPose } from '../dist/moves.js';
import { buildAxolotl, bendSpine, spineBends, spineTurn, stationAt, isTailJoint, REST, SPINE_JOINTS, SPINE_ANCHOR, SHOULDER_AT, HAND_RANGE, type Pose } from '../dist/model.js';

type Pt = [number, number];
const [fullFile, guideFile] = process.argv.slice(2);
const full = JSON.parse(readFileSync(fullFile, 'utf8')) as { L: number; spine: Pt[]; half: number[]; arc: number[] };
const guide = JSON.parse(readFileSync(guideFile, 'utf8')) as { eyes: Pt[]; legs: { name: string; root: Pt; joint: Pt; end: Pt; tips: Pt[] }[] };
const a = buildAxolotl();
const d2 = (p: readonly number[], q: readonly number[]): number => Math.hypot(p[0] - q[0], p[1] - q[1]);
let fails = 0;
const check = (name: string, value: number, limit: number, unit = 'px'): void => {
  const ok = value <= limit;
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${value.toFixed(4)} ${unit} (limit ${limit})`);
};
check('number of midline points differs by', Math.abs(a.spine.length - full.spine.length), 0);
check('total length differs by', Math.abs(a.L - full.L), 0.001);
check('midline: largest distance from the still', Math.max(...a.spine.map((p, i) => d2(p, full.spine[i]))), 0.001);
check('half width: largest difference from the still', Math.max(...a.halfWidth.map((w, i) => Math.abs(w - full.half[i]))), 0.001);
check('eyes: largest distance from the still', Math.max(...a.eyes.map((e, i) => d2(e, guide.eyes[i]))), 0.001);
// The front legs keep the still's shoulders, but their pose was changed on 2026-11-18 so the hands come out behind
// the gill fronds (see FRONT_LEG in model.ts). So only their roots are compared; the back legs are compared in full.
for (const [i, leg] of a.legs.entries()) {
  const g = guide.legs[i];
  if (leg.name.startsWith('front')) { check(`${leg.name} leg: root, distance from the still`, d2(leg.root, g.root), 0.001); continue; }
  check(`${leg.name} leg: root, joint, end and digit tips, largest distance from the still`, Math.max(d2(leg.root, g.root), d2(leg.joint, g.joint), d2(leg.end, g.end), ...leg.tips.map((t, k) => d2(t, g.tips[k]))), 0.001);
}
// 3D sanity: the body is never thinner than 0 and the feet are below the belly
check('cross-sections with the back below the belly', a.top.filter((t, i) => t < a.bottom[i]).length, 0);
check('feet above the lowest point of the belly by', Math.max(0, ...a.legs.map(l => l.end[2] - Math.min(...a.bottom) - l.radius)), 0);
// gills: three fronds a side, mirrored, growing from the back corner of the head (between its widest point and the neck)
check('gill fronds missing (of 6)', 6 - a.gills.length, 0);
const mirrored = a.gills.slice(0, 3).map((g, i) => { const o = a.gills[i + 3]; return Math.max(Math.abs(g.root[0] - o.root[0]) * a.L, Math.abs(g.root[3] + o.root[3]), ...g.points.map((p, k) => Math.abs(p[2] - o.points[k][2]))); });
check('gill fronds: largest difference between the left and right of a pair', Math.max(...mirrored), 0.001);
check('gill fronds growing from somewhere other than the back corner of the head', a.gills.filter(g => g.root[0] < 0.15 || g.root[0] > 0.2).length, 0);
check('gill fronds whose skin does not start on the body surface', a.gills.filter(g => Math.abs(Math.abs(g.root[1]) ** 2.3 + g.root[2] ** 2.3 - 1) > 1e-6).length, 0);
// nostrils: closer together than the eyes, ahead of them, and between the eyes and the mouth in height
const eyeLat = Math.hypot(a.eyes[0][0] - a.eyes[1][0], a.eyes[0][1] - a.eyes[1][1]) / 2, eyeAlong = a.arc[a.spine.findIndex(p => Math.hypot(p[0] - (a.eyes[0][0] + a.eyes[1][0]) / 2, p[1] - (a.eyes[0][1] + a.eyes[1][1]) / 2) < 2)];
check('nostrils further apart than the eyes by', Math.max(0, a.nostrils.lat - eyeLat), 0);
check('nostrils further back than the eyes by', Math.max(0, a.nostrils.along - eyeAlong), 0);
check('nostrils outside the height between mouth and eyes by', Math.max(0, a.nostrils.height - a.eyes[0][2], a.mouth.height - a.nostrils.height), 0);
// ---- skeleton: the pose maths, tested directly ----
type Line = readonly (readonly [number, number])[];
const restLine = bendSpine(REST.spine), anchor = stationAt(a.arc, SPINE_ANCHOR);
const lengthOf = (line: Line): number => line.slice(1).reduce((sum, p, i) => sum + d2(p, line[i]), 0);
const heading = (line: Line, i: number): number => Math.atan2(line[i + 1][1] - line[i][1], line[i + 1][0] - line[i][0]) * 180 / Math.PI;
const turnBetween = (p: number, q: number): number => { const d = ((p - q + 540) % 360) - 180; return d; };
const only = (name: string, degrees: number): number[] => SPINE_JOINTS.map(j => j.name === name ? degrees : 0);
const leftOf = (i: number, from: readonly number[], to: readonly number[]): number => (to[0] - from[0]) * a.normal[i][0] + (to[1] - from[1]) * a.normal[i][1]; // px moved towards her left
check('rest pose: the bent midline differs from the rest midline by', Math.max(...restLine.map((p, i) => d2(p, a.spine[i]))), 0);
check('turn of the midline at the anchor with every joint bent', Math.abs(spineTurn(SPINE_JOINTS.map(j => j.limit), SPINE_ANCHOR)), 0, 'radians');
// every joint bent to its limit, alternating sides: her length and her anchor stay as they are
const zigzag = bendSpine(SPINE_JOINTS.map((j, k) => (k % 2 ? -1 : 1) * j.limit));
check('every joint bent: change in her length', Math.abs(lengthOf(zigzag) - a.L), 0.001);
check('every joint bent: how far the anchor moved', d2(zigzag[anchor], restLine[anchor]), 0);
// neck +20: her head turns 20 degrees to her left and nothing behind the anchor moves
const neck = bendSpine(only('neck', 20)), eyeStation = stationAt(a.arc, 0.05);
check('neck bent 20: error in how far her head turned', Math.abs(Math.abs(turnBetween(heading(neck, eyeStation), heading(restLine, eyeStation))) - 20), 0.01, 'degrees');
check('neck bent +20: px her snout is short of moving to her left', Math.max(0, 1 - leftOf(0, restLine[0], neck[0])), 0);
check('neck bent 20: largest move behind the anchor', Math.max(...neck.slice(anchor).map((p, i) => d2(p, restLine[anchor + i]))), 0);
// tail base +30: her tail swings to her left and nothing ahead of the anchor moves
const tail = bendSpine(only('tail base', 30)), tip = restLine.length - 1;
check('tail base bent +30: px her tail tip is short of moving to her left', Math.max(0, 1 - leftOf(tip, restLine[tip], tail[tip])), 0);
check('tail base bent 30: largest move ahead of the anchor', Math.max(...tail.slice(0, anchor + 1).map((p, i) => d2(p, restLine[i]))), 0);
// no folding: with any one joint at its limit, either way, the midline never curves tighter than she is wide there
let tightest = Infinity;
for (const joint of SPINE_JOINTS) for (const way of [1, -1]) {
  const line = bendSpine(only(joint.name, way * joint.limit));
  for (let i = 6; i < line.length - 7; i++) {
    const curve = Math.abs(turnBetween(heading(line, i + 5), heading(line, i - 5))) * Math.PI / 180 / (a.arc[i + 5] - a.arc[i - 5]);
    if (curve > 0) tightest = Math.min(tightest, 1 / curve - a.halfWidth[i]);
  }
}
check('one joint at its limit: px by which the tightest bend folds her over herself', Math.max(0, -tightest), 0);
// legs: the shoulder swings the whole leg forward without stretching it, and the elbow leaves the upper leg where it is
const posed = (change: Partial<Pose>): ReturnType<typeof buildAxolotl> => buildAxolotl({ ...REST, ...change });
const legs = (shoulder: number, elbow: number): Pose['legs'] => REST.legs.map((leg, k) => k === 0 ? { shoulder, elbow } : leg);
const shoulderStation = stationAt(a.arc, SHOULDER_AT), forward = [-a.tangent[shoulderStation][0], -a.tangent[shoulderStation][1]];
const swung = posed({ legs: legs(25, 0) }).legs[0], flexed = posed({ legs: legs(0, 30) }).legs[0], restLeg = a.legs[0];
check('shoulder turned 25: change in the length of the upper leg', Math.abs(d2(swung.joint, swung.root) - d2(restLeg.joint, restLeg.root)), 0.001);
check('shoulder turned +25: px the elbow is short of moving forward', Math.max(0, 1 - ((swung.joint[0] - restLeg.joint[0]) * forward[0] + (swung.joint[1] - restLeg.joint[1]) * forward[1])), 0);
check('elbow turned 30: how far the elbow itself moved', d2(flexed.joint, restLeg.joint), 0);
check('elbow turned 30: change in the length of the lower leg', Math.abs(d2(flexed.end, flexed.joint) - d2(restLeg.end, restLeg.joint)), 0.001);
check('one leg posed: largest move of any other leg', Math.max(...posed({ legs: legs(25, 30) }).legs.slice(1).map((leg, k) => d2(leg.end, a.legs[k + 1].end))), 0);
// gills: lift raises the tips, spread fans the tips out from the body
const tipOf = (model: ReturnType<typeof buildAxolotl>, k: number): readonly number[] => model.gills[k].points[model.gills[k].points.length - 1];
const lifted = posed({ gills: { spread: 0, lift: 20, curl: 0 } }), fanned = posed({ gills: { spread: 20, lift: 0, curl: 0 } });
check('gills lifted +20: px the lowest-rising frond tip is short of rising', Math.max(0, ...a.gills.map((_, k) => 1 - (tipOf(lifted, k)[2] - tipOf(a, k)[2]))), 0);
const gillStation = stationAt(a.arc, 0.176);
check('gills spread +20: px the least-fanned frond tip is short of moving outward', Math.max(0, ...a.gills.map((g, k) => 1 - g.side * leftOf(gillStation, tipOf(a, k), tipOf(fanned, k)))), 0);
// tail: curl takes every tail joint to its limit and no joint past it, lift raises the tip and keeps the tail's length
const curled = spineBends({ ...REST, tail: { curl: 100, lift: 0 } });
check('tail curled 100: how far any tail joint is from its limit, or any other joint from 0', Math.max(...SPINE_JOINTS.map((j, k) => isTailJoint(j) ? Math.abs(curled[k] - j.limit) : Math.abs(curled[k]))), 0, 'degrees');
const overCurled = spineBends({ ...REST, spine: SPINE_JOINTS.map(j => j.limit), tail: { curl: 100, lift: 0 } });
check('tail curled on top of joints already at their limits: how far any joint is past its limit', Math.max(...SPINE_JOINTS.map((j, k) => Math.max(0, Math.abs(overCurled[k]) - j.limit))), 0, 'degrees');
const raised = posed({ tail: { curl: 0, lift: 40 } }), tailStart = stationAt(a.arc, 0.55);
const length3 = raised.spine.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - raised.spine[i][0], p[1] - raised.spine[i][1], raised.axisZ[i + 1] - raised.axisZ[i]), 0);
check('tail lifted 40: change in her length', Math.abs(length3 - a.L), 0.001);
check('tail lifted +40: px her tail tip is short of rising', Math.max(0, 1 - raised.axisZ[tip]), 0);
check('tail lifted 40: largest move ahead of the tail', Math.max(...raised.spine.slice(0, tailStart).map((p, i) => d2(p, a.spine[i]) + Math.abs(raised.axisZ[i]))), 0);
check('tail lifted 40: px her tail fails to look shorter from above', Math.max(0, 1 - (lengthOf(a.spine) - lengthOf(raised.spine))), 0);
// fingers and toes: straight at rest, a curl arches a digit without stretching it, spread opens the fan
const d3 = (p: readonly number[], q: readonly number[]): number => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const hands = (spread: number, curl: number): Pose['hands'] => REST.hands.map((hand, k) => k === 0 ? { spread, curls: a.legs[0].digits.map(() => curl) } : hand);
const restHand = a.legs[0], arched = posed({ hands: hands(0, 50) }).legs[0], pointed = posed({ hands: hands(0, -30) }).legs[0], fanned2 = posed({ hands: hands(30, 0) }).legs[0];
check('at rest: how far any knuckle is from the straight line of its digit', Math.max(...a.legs.flatMap(leg => leg.digits.map(d => d3(leg.end, d.knuckle) + d3(d.knuckle, d.tip) - d3(leg.end, d.tip)))), 0.000001);
for (const [name, hand] of [['curled 50', arched], ['straightened 30', pointed]] as const) {
  check(`digits ${name}: change in the length of any piece of a digit`, Math.max(...hand.digits.flatMap((d, k) => [Math.abs(d3(hand.end, d.knuckle) - d3(restHand.end, restHand.digits[k].knuckle)), Math.abs(d3(d.knuckle, d.tip) - d3(restHand.digits[k].knuckle, restHand.digits[k].tip))])), 0.001);
}
check('digits curled +50: px any knuckle is short of rising', Math.max(0, ...arched.digits.map((d, k) => 1 - (d.knuckle[2] - restHand.digits[k].knuckle[2]))), 0);
check('digits curled 50: how far any tip left the ground', Math.max(...arched.digits.map((d, k) => Math.abs(d.tip[2] - restHand.digits[k].tip[2]))), 0.000001);
check('digits straightened 30: px any tip is short of lifting', Math.max(0, ...pointed.digits.map((d, k) => 1 - (d.tip[2] - restHand.digits[k].tip[2]))), 0);
check('hand spread +30: px the outer tips are short of moving apart', Math.max(0, 1 - (d2(fanned2.tips[0], fanned2.tips[fanned2.tips.length - 1]) - d2(restHand.tips[0], restHand.tips[restHand.tips.length - 1]))), 0);
// looping moves: each is a pure function of time, checked over ten seconds in steps of a fiftieth of a second
const times = Array.from({ length: 500 }, (_, k) => k / 50), move = (name: string) => MOVES.find(m => m.name === name) ?? MOVES[0];
const swings = SPINE_JOINTS.map((_, j) => Math.max(...times.map(time => Math.abs(move('swish').at(time).spine?.[j] ?? 0))));
const tailSwings = swings.filter((_, j) => isTailJoint(SPINE_JOINTS[j]));
check('swish: largest swing of any joint that is not in her tail', Math.max(...swings.filter((_, j) => !isTailJoint(SPINE_JOINTS[j]))), 0, 'degrees');
check('swish: tail joints that swing less than the joint before them', tailSwings.filter((swing, k) => k > 0 && swing <= tailSwings[k - 1]).length, 0, 'joints');
check('swish: how far any tail joint goes past its limit', Math.max(...SPINE_JOINTS.map((joint, j) => Math.max(0, swings[j] - joint.limit))), 0, 'degrees');
const curlsSeen = times.flatMap(time => (move('wiggle').at(time).hands ?? []).flatMap(hand => hand.curls));
check('wiggle: how far any digit curl goes outside the range the sliders allow', Math.max(0, HAND_RANGE.curl[0] - Math.min(...curlsSeen), Math.max(...curlsSeen) - HAND_RANGE.curl[1]), 0, 'degrees');
const flicks = times.map(time => move('flick').at(time).gills?.curl ?? 0);
check('flick: degrees the strongest flick is short of 25', Math.max(0, 25 - Math.max(...flicks)), 0, 'degrees');
check('flick: moments when the gills curl forwards instead of back', flicks.filter(curl => curl < 0).length, 0, 'moments');
const swishNow = move('swish').at(1.3), added = addToPose({ ...REST, spine: SPINE_JOINTS.map(() => 2) }, swishNow);
check('adding a move to a pose: error in any spine joint', Math.max(...added.spine.map((bend, j) => Math.abs(bend - 2 - (swishNow.spine?.[j] ?? 0)))), 0.000001, 'degrees');
check('adding a move to a pose: change to the parts the move leaves out', Math.abs(added.tail.curl) + Math.abs(added.gills.curl) + added.legs.reduce((sum, leg) => sum + Math.abs(leg.shoulder) + Math.abs(leg.elbow), 0), 0, 'degrees');
console.log(fails ? `${fails} FAILED` : 'all passed: at rest she is the still picture, and her skeleton and moves behave');
process.exit(fails ? 1 : 0);
