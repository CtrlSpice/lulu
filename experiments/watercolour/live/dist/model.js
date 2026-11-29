// Lulu the axolotl as one 3D description. Everything else (top view, side view, posing, the live watercolour) is drawn
// from this.
//
// Units: canvas pixels of the 1000 x 700 picture, so the model seen straight from above is exactly the still
// "axolotl-top-04". x and y are the picture's axes; z points up, out of the paper, with z = 0 on the body's axis.
// Proportions are fractions of the total length L (snout to tail tip along the midline).
//
// The body is a midline (the spine) with, at every station along it, a half width (from the top view), a top and a
// bottom height (from side views), so each cross-section is a slightly squared ellipse. It is mirror-symmetric about
// the midline by construction. Fins, legs and eyes are placed on it by rule, as mirrored pairs.
export const sm = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
};
/** A smooth curve through points (cubic, the slope at each point taken from its two neighbours). */
function smoothCurve(points, clampZero = true) {
    const P = points, n = P.length;
    const m = P.map((_, k) => k === 0 ? (P[1][1] - P[0][1]) / (P[1][0] - P[0][0])
        : k === n - 1 ? (P[k][1] - P[k - 1][1]) / (P[k][0] - P[k - 1][0])
            : ((P[k + 1][1] - P[k][1]) / (P[k + 1][0] - P[k][0]) + (P[k][1] - P[k - 1][1]) / (P[k][0] - P[k - 1][0])) / 2);
    return x => {
        if (x <= P[0][0])
            return P[0][1];
        if (x >= P[n - 1][0])
            return P[n - 1][1];
        let k = 0;
        while (k < n - 2 && x > P[k + 1][0])
            k++;
        const h = P[k + 1][0] - P[k][0], t = (x - P[k][0]) / h, t2 = t * t, t3 = t2 * t;
        const v = (2 * t3 - 3 * t2 + 1) * P[k][1] + (t3 - 2 * t2 + t) * h * m[k] + (-2 * t3 + 3 * t2) * P[k + 1][1] + (t3 - t2) * h * m[k + 1];
        return clampZero ? Math.max(0, v) : v;
    };
}
// ---- the midline, as traced from the old illustration (illustration pixels -> picture pixels) ----
const K = 1.6;
const fromIllustration = ([x, y]) => [500 + (605 - y) * K, 350 + (x - 372) * K];
const SPINE_TRACED = [[393, 328], [391, 361], [389, 395], [386, 440], [376, 478], [370, 510], [371.5, 560], [370, 610], [376, 640], [390, 670], [411.7, 700], [431, 750], [431, 775], [405, 813], [359, 834], [316, 846], [282, 860], [250, 874], [220, 882]];
function catmull(pts, m) {
    const o = [];
    for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
        for (let k = 0; k < m; k++) {
            const t = k / m;
            const f = (j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t ** 3);
            o.push([f(0), f(1)]);
        }
    }
    o.push(pts[pts.length - 1]);
    return o;
}
/** The rest-pose midline: smoothed, then resampled at even 2 px steps (same construction as the still). */
function restSpine() {
    let fine = catmull(SPINE_TRACED.map(fromIllustration), 40);
    fine = fine.map((_, i) => {
        let x = 0, y = 0, c = 0;
        for (let j = Math.max(0, i - 60); j <= Math.min(fine.length - 1, i + 60); j++) {
            x += fine[j][0];
            y += fine[j][1];
            c++;
        }
        const k = Math.min(1, i / 60, (fine.length - 1 - i) / 60);
        return [fine[i][0] + k * (x / c - fine[i][0]), fine[i][1] + k * (y / c - fine[i][1])];
    });
    const sp = [fine[0]];
    let acc = 0;
    for (let i = 1; i < fine.length; i++) {
        acc += Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]);
        if (acc >= 2) {
            sp.push(fine[i]);
            acc = 0;
        }
    }
    sp.push(fine[fine.length - 1]);
    return sp;
}
// ---- proportions along the body, as fractions of L: [position, value] ----
/** Half width seen from above. Head: an axolotl shovel (84 % of full width at the eyes, blunt snout), full width at
 *  0.168; neck 0.0815 at 0.226; trunk 0.095 at 0.32; hips 0.066 at 0.52; tail tapering gently to a soft tip. */
const HALF_WIDTH = [[0, 0], [0.003, 0.030], [0.008, 0.045], [0.016, 0.056], [0.028, 0.066], [0.047, 0.078], [0.075, 0.084], [0.115, 0.089], [0.15, 0.0922], [0.168, 0.093], [0.19, 0.0905], [0.208, 0.0850], [0.226, 0.0815], [0.246, 0.0835], [0.27, 0.0885], [0.295, 0.0932], [0.32, 0.095], [0.35, 0.0925], [0.38, 0.0865], [0.43, 0.076], [0.48, 0.070], [0.52, 0.066], [0.56, 0.057], [0.62, 0.048], [0.70, 0.041], [0.80, 0.034], [0.90, 0.026], [0.955, 0.019], [0.985, 0.011], [0.996, 0.005], [1, 0]];
/** Height of the back above the body's axis, from side views (Dumeril plate, engraving): the head is flat and low
 *  (0.036 at the eyes), the back rises over the shoulders to 0.066, then falls along the tail. */
const TOP = [[0, 0.004], [0.012, 0.020], [0.047, 0.036], [0.10, 0.048], [0.175, 0.056], [0.226, 0.058], [0.32, 0.066], [0.42, 0.064], [0.52, 0.056], [0.62, 0.049], [0.75, 0.041], [0.90, 0.029], [0.97, 0.016], [1, 0.002]];
/** Depth of the belly below the axis: the throat is deeper than the head is high; the trunk is about as deep as high. */
const BOTTOM = [[0, 0.006], [0.012, 0.030], [0.047, 0.050], [0.10, 0.058], [0.175, 0.064], [0.226, 0.062], [0.32, 0.066], [0.42, 0.064], [0.52, 0.056], [0.62, 0.047], [0.75, 0.039], [0.90, 0.027], [0.97, 0.015], [1, 0.002]];
/** Dorsal fin height above the back: a low ridge from just behind the head, tallest over the tail. */
const FIN_TOP = [[0.20, 0], [0.26, 0.008], [0.40, 0.011], [0.52, 0.014], [0.62, 0.026], [0.74, 0.034], [0.88, 0.030], [0.96, 0.018], [1, 0.006]];
/** Ventral fin depth below the belly: from the vent to the tail tip. */
const FIN_BOTTOM = [[0.54, 0], [0.60, 0.012], [0.72, 0.026], [0.88, 0.024], [0.96, 0.014], [1, 0.005]];
const halfWidthCurve = smoothCurve(HALF_WIDTH), topCurve = smoothCurve(TOP), bottomCurve = smoothCurve(BOTTOM);
const finTopCurve = smoothCurve(FIN_TOP), finBottomCurve = smoothCurve(FIN_BOTTOM);
/** Exponent of the cross-section: 2 is an ellipse, larger is squarer. Axolotls are flat-backed, so a little squarer. */
export const SECTION_EXPONENT = 2.3;
/** Half width (px) of the fin's crest, the pale ridge seen from above. The fin's fleshy base is wider: finBaseHalfWidth. */
export const finRidgeHalfWidth = (s) => (1.4 + 2.6 * sm(0.52, 0.72, s)) * sm(0.20, 0.27, s) * (1 - 0.5 * sm(0.94, 1, s));
/** Half width (px) of the fin where it joins the body. The fin is thick and fleshy there and thins quickly to a membrane. */
export const finBaseHalfWidth = (s) => 2.2 * finRidgeHalfWidth(s) + 2.5 * sm(0.20, 0.27, s);
/** How the fin thins with height: its half width at height h (0 = base, 1 = free edge), as a fraction of the base. */
export const finThinning = (h) => (1 - h) ** 2.4;
// The front leg is posed so that, seen from above, the forearm and hand come out behind the gill fronds instead of
// lying under them: the elbow points back, the forearm reaches straight out and the hand is planted out to the side.
// (Calculated: of the poses with at least a 60 degree bend at the elbow whose hand stays 6 px clear of the gills on
// both sides, this is the one closest to the still picture's pose, which was upper -30, lower 55, digits at 50, spread 86.)
export const FRONT_LEG = { upper: -60, lower: 0, digitsAt: 0, digits: 4, spread: 78, len: [0.05, 0.05, 0.045], radius: 11 };
export const BACK_LEG = { upper: 30, lower: -60, digitsAt: 20, digits: 5, spread: 103, len: [0.052, 0.052, 0.05], radius: 12.5 };
/** Radius of the eye beads (px). The still used 4.8 with ink bleeding around it; the live bead is crisp, so it is a little larger to read as beady. */
export const EYE_RADIUS = 6.4;
export const SHOULDER_AT = 0.24, HIP_AT = 0.52, STRIDE = 8;
export const GILLS = [
    { name: 'upper', at: 0.190, around: 16, out: 14, rise: 40, length: 0.105, width: 10.5 },
    { name: 'middle', at: 0.176, around: 12, out: 33, rise: 26, length: 0.122, width: 11 },
    { name: 'lower', at: 0.162, around: 8, out: 50, rise: 12, length: 0.118, width: 10.5 },
];
/** Degrees a frond turns towards the tail, and levels off, between its root and its tip. */
export const GILL_SWEEP = 30, GILL_LEVEL = 14;
/** A frond leaves the head this many degrees closer to the line of the body than its sweep alone would give, and
 *  eases out to its full angle over the first 0.4 of its length. So it flows out of the head's edge in a soft curve
 *  instead of turning out sharply, and no notch is left between its base and the body. */
export const GILL_SOFTEN = 22;
/** How many straight pieces a frond is built from. */
export const GILL_PIECES = 20;
/** The blade's half width along the frond, as a multiple of its width: flared where it grows out of the body, then a
 *  long taper to a soft point. Its half thickness as a fraction of its half width: fleshy at the body, thin at the tip. */
const gillTaper = smoothCurve([[0, 1.2], [0.07, 1.12], [0.16, 1.02], [0.45, 0.92], [0.75, 0.62], [0.93, 0.3], [1, 0.1]]);
const gillThickness = (t) => 0.8 - 0.35 * sm(0.05, 0.7, t);
/** How far the gill shows past the blade's rear and front edge (px). It widens steadily along the frond and narrows
 *  again at the tip, like a feather. The fronds of a side fan apart at about 18 degrees, so the gap between two
 *  neighbours also widens along them (about 5 px at 0.3 of the length, 14 px at the middle, 36 px at 0.8). The gills
 *  are sized to fill that gap with only a few px to spare, so each frond's gill laps a little over its neighbour's
 *  instead of burying it. */
const gillFringe = (t, rear) => (rear ? 20 : 16) * sm(0.05, 0.85, t) ** 1.2 * (1 - 0.45 * sm(0.8, 1, t));
// ---- mouth: the wide smile of the pixel sprite (lulu-sprite.txt, seen from the front): the corners turn up, the line
// dips under each eye and rises a little again in the middle. On the 3D head it runs along the jaw, a little below the
// widest point of the head's side, from the snout tip back to just behind the eyes. Its height is a
// fixed height above the ground, not a fraction of the head's thickness, so the raise in the middle keeps its size at
// the blunt snout tip, where the head is thinnest. ----
/** Height of the mouth line below the widest point of the head at the eyes, and how far it rises in the middle and at
 *  the corners and falls under the eyes, both as fractions of the head's half height there. */
export const MOUTH_DEPTH = -0.25, MOUTH_RISE = 0.15;
/** Where the line is lowest, as a fraction of the way from the middle to a corner (the sprite: under each eye). */
export const MOUTH_DIP_AT = 0.62;
/** How far back the corners are, as a multiple of the distance from the snout tip to the eyes. Measured in side views:
 *  1.1 (three-quarter photo) and 1.4 (19th-century engraving), so the corners sit just behind the eyes. */
export const MOUTH_LENGTH = 1.2;
// ---- nostrils: two small dots on the front of the snout, just above the lip. Spacing: 0.3 of the eye spacing, as in a
// head sketch seen from the front (refs many/14; a front-view photo, many/12, suggests about 0.53, but one of its
// nostrils is too faint to measure well). Height: 0.6 of the way down from the eyes to the mouth (0.67 in the photo,
// 0.57 in the side-view engraving, many/17). Each sits where the snout's skin reaches that height. ----
export const NOSTRIL_SPACING = 0.3, NOSTRIL_DROP = 0.6;
/** Radius of each nostril dot (px). */
export const NOSTRIL_RADIUS = 2.6;
export const SPINE_JOINTS = [
    { name: 'neck', at: 0.20, spread: 0.10, limit: 30 },
    { name: 'chest', at: 0.31, spread: 0.12, limit: 25 },
    { name: 'waist', at: 0.45, spread: 0.12, limit: 25 },
    { name: 'tail base', at: 0.56, spread: 0.07, limit: 30 },
    { name: 'tail 2', at: 0.63, spread: 0.07, limit: 25 }, // lower than its neighbours, because her tail already curves here at rest
    { name: 'tail 3', at: 0.70, spread: 0.07, limit: 30 },
    { name: 'tail 4', at: 0.77, spread: 0.07, limit: 45 },
    { name: 'tail 5', at: 0.84, spread: 0.07, limit: 50 },
    { name: 'tail tip', at: 0.91, spread: 0.07, limit: 55 },
];
/** Where her tail begins (fraction of L). The spine joints behind this are her tail joints. A real tail has many more
 *  vertebrae than six, but six bends spread over the tail curl it as smoothly. */
export const TAIL_FROM = 0.53;
export const isTailJoint = (joint) => joint.at > TAIL_FROM;
/** The point of her body that stays where it is when her spine bends (fraction of L): the middle of her trunk. */
export const SPINE_ANCHOR = 0.38;
export const LEG_NAMES = ['front left', 'front right', 'back left', 'back right'];
export const LEG_LIMIT = { shoulder: 50, elbow: 60 };
export const GILL_LIMIT = { spread: 30, lift: 30, curl: 40 };
export const TAIL_RANGE = { curl: [-100, 100], lift: [-20, 60] };
export const HAND_RANGE = { spread: [-40, 40], curl: [-40, 70] };
/** How far along a digit its knuckle is. */
export const KNUCKLE_AT = 0.55;
export const REST = {
    wave: 0, phase: 0, spine: SPINE_JOINTS.map(() => 0), legs: LEG_NAMES.map(() => ({ shoulder: 0, elbow: 0 })),
    hands: LEG_NAMES.map(() => ({ spread: 0, curls: [] })), gills: { spread: 0, lift: 0, curl: 0 }, tail: { curl: 0, lift: 0 },
};
const REST_SPINE = restSpine();
const REST_ARC = (() => { const a = [0]; for (let i = 1; i < REST_SPINE.length; i++)
    a.push(a[i - 1] + Math.hypot(REST_SPINE[i][0] - REST_SPINE[i - 1][0], REST_SPINE[i][1] - REST_SPINE[i - 1][1])); return a; })();
export const LENGTH = REST_ARC[REST_ARC.length - 1];
/** Half widths in px at every midline point: the curve, lightly smoothed along the body away from snout and tail tip. */
const HALF_PX = (() => {
    const raw = REST_ARC.map(a => halfWidthCurve(a / LENGTH) * LENGTH), R = Math.round(0.012 * LENGTH / 2);
    return raw.map((v, i) => {
        const s = REST_ARC[i] / LENGTH, k = Math.min(1, Math.max(0, (s - 0.05) / 0.04), Math.max(0, (0.93 - s) / 0.04));
        if (k <= 0)
            return v;
        let t = 0, wsum = 0;
        for (let j = -R; j <= R; j++) {
            const q = Math.min(raw.length - 1, Math.max(0, i + j)), w = Math.exp(-((j / (R / 2)) ** 2));
            t += raw[q] * w;
            wsum += w;
        }
        return v + k * (t / wsum - v);
    });
})();
/** Station (index into the midline) at a fraction of the total length. */
export function stationAt(arc, frac) {
    const target = frac * arc[arc.length - 1];
    let i = 0;
    while (i < arc.length - 1 && arc[i] < target)
        i++;
    return i;
}
const rad = (d) => d * Math.PI / 180;
/** How far the midline is turned at a place along the body (fraction of L), in radians, by the spine joints of a pose.
 *  It is zero at the anchor. A joint's bend comes in smoothly over the length of body it is spread over. */
export function spineTurn(bends, s) {
    let turn = 0;
    for (const [j, joint] of SPINE_JOINTS.entries()) {
        const done = sm(joint.at - joint.spread / 2, joint.at + joint.spread / 2, s); // 0 ahead of the joint, 1 behind it
        turn += rad(bends[j] ?? 0) * (joint.at > SPINE_ANCHOR ? done : done - 1);
    }
    return turn;
}
/** The bend at each spine joint once the whole-tail curl is added to the tail joints. No joint goes past its limit,
 *  whatever the pose asks for, so sliders and moves added together can never fold her over herself at one joint. */
export function spineBends(pose) {
    return SPINE_JOINTS.map((joint, j) => {
        const asked = (pose.spine[j] ?? 0) + (isTailJoint(joint) ? pose.tail.curl / 100 * joint.limit : 0);
        return Math.max(-joint.limit, Math.min(joint.limit, asked));
    });
}
/** How far the tail's axis is tipped up at a place along the body (fraction of L), in radians, for a tail lift in
 *  degrees. It is zero ahead of the tail and reaches the full lift near the tail tip. */
export const tailPitch = (lift, s) => rad(lift) * sm(0.55, 0.92, s);
/** The rest midline with the spine joints bent. With no bends it is the rest midline itself. */
export function bendSpine(bends) {
    if (bends.every(b => !b))
        return REST_SPINE;
    const n = REST_SPINE.length, anchor = stationAt(REST_ARC, SPINE_ANCHOR), out = new Array(n);
    const turned = (i) => {
        const p = REST_SPINE[i], q = REST_SPINE[i + 1], a = spineTurn(bends, (REST_ARC[i] + REST_ARC[i + 1]) / 2 / LENGTH), c = Math.cos(a), k = Math.sin(a);
        return [(q[0] - p[0]) * c - (q[1] - p[1]) * k, (q[0] - p[0]) * k + (q[1] - p[1]) * c];
    };
    out[anchor] = REST_SPINE[anchor];
    for (let i = anchor; i < n - 1; i++) {
        const d = turned(i);
        out[i + 1] = [out[i][0] + d[0], out[i][1] + d[1]];
    }
    for (let i = anchor - 1; i >= 0; i--) {
        const d = turned(i);
        out[i] = [out[i + 1][0] - d[0], out[i + 1][1] - d[1]];
    }
    return out;
}
/** Build the axolotl in a pose. With REST it is exactly the still picture's geometry. */
export function buildAxolotl(pose = REST) {
    const n = REST_SPINE.length, L = LENGTH, arc = REST_ARC;
    // pose, step 1: bend the spine at its joints. Every piece of the midline keeps its length and is turned by the bends
    // between it and the anchor, so her length never changes and the anchor never moves.
    const flat = bendSpine(spineBends(pose));
    // pose, step 2: lift the tail. Each piece of the tail's midline is tipped up by the pitch there. Seen from above it
    // gets shorter, and its height adds up along the tail, so the tail keeps its length.
    const pitch = arc.map(a => tailPitch(pose.tail.lift, a / L)), axisZ = new Array(n).fill(0);
    const bent = flat.slice();
    if (pose.tail.lift)
        for (let i = 1; i < n; i++) {
            const tip = (pitch[i - 1] + pitch[i]) / 2;
            if (!tip)
                continue;
            const dx = flat[i][0] - flat[i - 1][0], dy = flat[i][1] - flat[i - 1][1];
            bent[i] = [bent[i - 1][0] + dx * Math.cos(tip), bent[i - 1][1] + dy * Math.cos(tip)];
            axisZ[i] = axisZ[i - 1] + Math.hypot(dx, dy) * Math.sin(tip);
        }
    // pose, step 3: a sideways wave that grows towards the tail (the head stays still)
    const bentNormal = (i) => { const q = bent[Math.min(n - 1, i + 1)], r = bent[Math.max(0, i - 1)], l = Math.hypot(q[0] - r[0], q[1] - r[1]); return [-(q[1] - r[1]) / l, (q[0] - r[0]) / l]; };
    const spine = bent.map((p, i) => {
        if (!pose.wave)
            return p;
        const s = arc[i] / L, d = pose.wave * sm(0.15, 1, s) * s * Math.sin(2 * Math.PI * 1.1 * s - pose.phase), nn = bentNormal(i);
        return [p[0] + nn[0] * d, p[1] + nn[1] * d];
    });
    const tangent = spine.map((_, i) => { const q = spine[Math.min(n - 1, i + 1)], r = spine[Math.max(0, i - 1)], l = Math.hypot(q[0] - r[0], q[1] - r[1]); return [(q[0] - r[0]) / l, (q[1] - r[1]) / l]; });
    const normal = tangent.map(([tx, ty]) => [-ty, tx]);
    const up = tangent.map(([tx, ty], i) => [-tx * Math.sin(pitch[i]), -ty * Math.sin(pitch[i]), Math.cos(pitch[i])]);
    const frac = arc.map(a => a / L);
    const top = frac.map(s => topCurve(s) * L), bottom = frac.map(s => -bottomCurve(s) * L);
    const finTop = frac.map(s => finTopCurve(s) * L), finBottom = frac.map(s => finBottomCurve(s) * L);
    const ground = Math.min(...bottom) - 2;
    // eyes: where the head reaches 85 % of its full width, 53 % of the head's half width either side, on the surface
    const headFull = Math.max(...HALF_WIDTH.filter(p => p[0] < 0.2).map(p => p[1]));
    let eyeS = 0.047;
    for (let q = 0.01; q < 0.15; q += 0.0005)
        if (halfWidthCurve(q) >= 0.85 * headFull) {
            eyeS = q;
            break;
        }
    const je = stationAt(arc, eyeS), eyeOff = 0.53 * halfWidthCurve(eyeS) * L;
    const eyeZ = (() => { const zc = (top[je] + bottom[je]) / 2, hh = (top[je] - bottom[je]) / 2, u = eyeOff / HALF_PX[je]; return zc + hh * Math.max(0, 1 - u ** SECTION_EXPONENT) ** (1 / SECTION_EXPONENT); })();
    const headMid = (top[je] + bottom[je]) / 2, headHalf = (top[je] - bottom[je]) / 2, cornerHeight = MOUTH_DEPTH + MOUTH_RISE;
    const mouthEnd = MOUTH_LENGTH * eyeS, jc = stationAt(arc, mouthEnd);
    const mouth = { cornerLat: HALF_PX[jc] * (1 - Math.abs(cornerHeight) ** SECTION_EXPONENT) ** (1 / SECTION_EXPONENT), endS: mouthEnd, height: headMid + MOUTH_DEPTH * headHalf, rise: MOUTH_RISE * headHalf, dipAt: MOUTH_DIP_AT };
    // nostrils: at their spacing across, find the first station back from the snout tip where the top of the snout reaches
    // their height
    const nostrilLat = NOSTRIL_SPACING * eyeOff, nostrilZ = eyeZ - NOSTRIL_DROP * (eyeZ - (mouth.height + mouth.rise));
    let jn = 0;
    for (let i = 0; i < je; i++) {
        if (HALF_PX[i] <= nostrilLat)
            continue;
        const zc = (top[i] + bottom[i]) / 2, hh = (top[i] - bottom[i]) / 2, up = zc + hh * (1 - (nostrilLat / HALF_PX[i]) ** SECTION_EXPONENT) ** (1 / SECTION_EXPONENT);
        if (up >= nostrilZ) {
            jn = i;
            break;
        }
    }
    const nostrils = { along: arc[jn], lat: nostrilLat, height: nostrilZ, radius: NOSTRIL_RADIUS };
    const eyes = [-1, 1].map(side => [spine[je][0] + side * normal[je][0] * eyeOff, spine[je][1] + side * normal[je][1] * eyeOff, eyeZ]);
    // legs
    const legs = [];
    const leg = (name, at, side, stride, spec, turn, hand) => {
        const j = stationAt(arc, at), out = [side * normal[j][0], side * normal[j][1]], fwd = [-tangent[j][0], -tangent[j][1]];
        const dir = (a) => { const c = Math.cos(rad(a)), q = Math.sin(rad(a)); return [out[0] * c + fwd[0] * q, out[1] * c + fwd[1] * q]; };
        const step = (p, d, len) => [p[0] + d[0] * len, p[1] + d[1] * len];
        const zc = (top[j] + bottom[j]) / 2, hh = (top[j] - bottom[j]) / 2;
        const root2 = [spine[j][0] + out[0] * (HALF_PX[j] - 7), spine[j][1] + out[1] * (HALF_PX[j] - 7)];
        // the shoulder turns the whole leg, the elbow turns the lower leg and the hand
        const upperAt = spec.upper + stride + turn.shoulder, lowerAt = spec.lower + stride * 0.5 + turn.shoulder + turn.elbow, handAt = spec.digitsAt + turn.shoulder + turn.elbow;
        const joint2 = step(root2, dir(upperAt), spec.len[0] * L), end2 = step(joint2, dir(lowerAt), spec.len[1] * L);
        const zRoot = zc - 0.35 * hh, zFoot = ground + spec.radius * 0.5; // the leg leaves the flank low down; the foot rests on the ground
        const centre = Math.atan2(dir(handAt)[1], dir(handAt)[0]);
        const fan = rad(spec.spread + hand.spread), zTip = ground + 2;
        const digits = Array.from({ length: spec.digits }, (_, k) => {
            const a = centre + fan * (k / (spec.digits - 1) - 0.5), len = spec.len[2] * L * (0.85 + 0.15 * Math.sin(Math.PI * k / (spec.digits - 1)));
            // The digit is two straight pieces in the upright plane through its direction. At rest they lie in one line from
            // the wrist (a little above the ground) down to the tip (on the ground). Both pieces keep their lengths.
            const ux = Math.cos(a), uy = Math.sin(a), drop = zTip - zFoot, whole = Math.hypot(len, drop), l1 = KNUCKLE_AT * whole, l2 = whole - l1, curl = rad(hand.curls[k] ?? 0);
            const place = (out, high) => [end2[0] + ux * out, end2[1] + uy * out, zFoot + high]; // a point "out" px along the digit and "high" px above the wrist
            if (curl >= 0) { // arched: the knuckle rises and the tip slides in along the ground
                const reach = Math.sqrt(l1 * l1 + l2 * l2 + 2 * l1 * l2 * Math.cos(curl)), flat = Math.sqrt(Math.max(0, reach * reach - drop * drop));
                const along = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach), rise = Math.sqrt(Math.max(0, l1 * l1 - along * along)), bo = flat / reach, bh = drop / reach;
                return { knuckle: place(along * bo - rise * bh, along * bh + rise * bo), tip: place(flat, drop) };
            }
            // straightened past flat: the first piece stays where it is and the second piece tips up
            const bo = len / whole, bh = drop / whole, c = Math.cos(-curl), q = Math.sin(-curl);
            return { knuckle: place(l1 * bo, l1 * bh), tip: place(l1 * bo + l2 * (bo * c - bh * q), l1 * bh + l2 * (bh * c + bo * q)) };
        });
        const tips = digits.map(d => d.tip);
        legs.push({ name, root: [root2[0], root2[1], zRoot], joint: [joint2[0], joint2[1], zRoot - 0.15 * hh], end: [end2[0], end2[1], zFoot], digits, tips, radius: spec.radius });
    };
    const still = { shoulder: 0, elbow: 0 }, open = { spread: 0, curls: [] };
    leg(LEG_NAMES[0], SHOULDER_AT, 1, STRIDE, FRONT_LEG, pose.legs[0] ?? still, pose.hands[0] ?? open);
    leg(LEG_NAMES[1], SHOULDER_AT, -1, -STRIDE, FRONT_LEG, pose.legs[1] ?? still, pose.hands[1] ?? open);
    leg(LEG_NAMES[2], HIP_AT, 1, -STRIDE, BACK_LEG, pose.legs[2] ?? still, pose.hands[2] ?? open);
    leg(LEG_NAMES[3], HIP_AT, -1, STRIDE, BACK_LEG, pose.legs[3] ?? still, pose.hands[3] ?? open);
    // gills
    const unit3 = (p) => { const l = Math.hypot(p[0], p[1], p[2]) || 1; return [p[0] / l, p[1] / l, p[2] / l]; };
    const squared = (x) => Math.sign(x) * Math.abs(x) ** (2 / SECTION_EXPONENT);
    const gills = [];
    for (const side of [1, -1])
        for (const spec of GILLS) {
            const j = stationAt(arc, spec.at), out = [side * normal[j][0], side * normal[j][1]], back = tangent[j];
            const zc = (top[j] + bottom[j]) / 2, hh = (top[j] - bottom[j]) / 2, lat = HALF_PX[j] * squared(Math.cos(rad(spec.around)));
            const heading = (t) => {
                // the pose fans the frond out (spread), raises it (lift) and sweeps its tip further back (curl)
                const az = rad(spec.out + pose.gills.spread + GILL_SWEEP * (0.5 - t) - pose.gills.curl * t - GILL_SOFTEN * (1 - sm(0, 0.4, t))), el = rad(spec.rise + pose.gills.lift + GILL_LEVEL * (0.5 - t)), c = Math.cos(el);
                return [(back[0] * Math.cos(az) + out[0] * Math.sin(az)) * c, (back[1] * Math.cos(az) + out[1] * Math.sin(az)) * c, Math.sin(el)];
            };
            const points = [[spine[j][0] + out[0] * lat, spine[j][1] + out[1] * lat, zc + hh * squared(Math.sin(rad(spec.around)))]];
            const along = [], across = [], halfWidth = [], halfThick = [], fringeRear = [], fringeFront = [], piece = spec.length * L / GILL_PIECES;
            for (let k = 0; k <= GILL_PIECES; k++) {
                const t = k / GILL_PIECES, d = heading(t), level = unit3([-d[1], d[0], 0]), rear = level[0] * back[0] + level[1] * back[1] >= 0 ? 1 : -1;
                along.push(d);
                across.push([level[0] * rear, level[1] * rear, 0]);
                halfWidth.push(spec.width * gillTaper(t));
                halfThick.push(spec.width * gillTaper(t) * gillThickness(t));
                fringeRear.push(gillFringe(t, true));
                fringeFront.push(gillFringe(t, false));
                if (k < GILL_PIECES) {
                    const m = heading((k + 0.5) / GILL_PIECES), p = points[k];
                    points.push([p[0] + m[0] * piece, p[1] + m[1] * piece, p[2] + m[2] * piece]);
                }
            }
            const root = [arc[j] / L, side * squared(Math.cos(rad(spec.around))), squared(Math.sin(rad(spec.around))), side * lat];
            const early = Math.round(GILL_PIECES / 4), ex = points[early][0] - points[0][0], ey = points[early][1] - points[0][1], per = GILL_PIECES / early;
            const run = [(ex * back[0] + ey * back[1]) * per, (ex * out[0] + ey * out[1]) * per, spec.width];
            gills.push({ name: `${spec.name} ${side === 1 ? 'left' : 'right'}`, side, root, run, points, along, across, halfWidth, halfThick, fringeRear, fringeFront });
        }
    // her skeleton in this pose, for drawing: the spine through its joints, each leg, and each gill frond
    const middle = (i) => { const h = (top[i] + bottom[i]) / 2; return [spine[i][0] + up[i][0] * h, spine[i][1] + up[i][1] * h, axisZ[i] + up[i][2] * h]; }; // the middle of the body at a midline point
    const onSpine = (at) => middle(stationAt(arc, at));
    const bones = [{ name: 'spine', points: spine.flatMap((_, i) => i % 12 === 0 || i === n - 1 ? [middle(i)] : []) }];
    const joints = [...SPINE_JOINTS.map(j => ({ name: j.name, at: onSpine(j.at), kind: 'spine' })), { name: 'anchor', at: onSpine(SPINE_ANCHOR), kind: 'anchor' }];
    for (const l of legs) {
        const front = l.name.startsWith('front');
        bones.push({ name: l.name, points: [onSpine(front ? SHOULDER_AT : HIP_AT), l.root, l.joint, l.end] }, ...l.digits.map((d, k) => ({ name: `${l.name} digit ${k + 1}`, points: [l.end, d.knuckle, d.tip] })));
        joints.push({ name: `${l.name} ${front ? 'shoulder' : 'hip'}`, at: l.root, kind: 'leg' }, { name: `${l.name} ${front ? 'elbow' : 'knee'}`, at: l.joint, kind: 'leg' }, { name: `${l.name} ${front ? 'wrist' : 'ankle'}`, at: l.end, kind: 'leg' }, ...l.digits.map((d, k) => ({ name: `${l.name} knuckle ${k + 1}`, at: d.knuckle, kind: 'digit' })));
    }
    for (const g of gills) {
        bones.push({ name: `${g.name} gill`, points: g.points.filter((_, k) => k % 4 === 0) });
        joints.push({ name: `${g.name} gill root`, at: g.points[0], kind: 'gill' });
    }
    return { L, spine, arc, tangent, normal, halfWidth: HALF_PX, axisZ, up, top, bottom, finTop, finBottom, eyes, eyeRadius: EYE_RADIUS, mouth, nostrils, legs, gills, ground, bones, joints };
}
