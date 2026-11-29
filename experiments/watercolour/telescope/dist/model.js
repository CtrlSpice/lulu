// Lulu's telescope as one 3D description. The mesh, the live watercolour and the checks are all made from this.
//
// It is traced from the pixel telescope (props/lulu-telescope.txt, the picture props/telescope-with-lulu.png), which
// shows it from the side: a tube that widens towards the far end, a darker cap on the far end, a small eyepiece at
// Lulu's eye, a small mount with a bolt under the tube, a short neck, and three thin legs with a brace.
//
// Units: the same as the live watercolour Lulu (canvas pixels, z up). The trace below is in pixels of the pixel
// picture, measured from the point on the ground under the stand: "along" towards the far end of the tube, "up" above
// the ground. UNIT turns those into canvas pixels.
/** Canvas pixels for one pixel of the pixel telescope. Chosen so the eyepiece is as high above the ground as
 *  watercolour Lulu's eye, as in the pixel picture (her eye is 36.2 px above her body's axis and the ground 75.4 px
 *  below it, so 111.6 px; the middle of the eyepiece is 18.9 pixel-picture pixels above the ground). */
export const UNIT = 5.9;
/** How high Lulu's eye is above the ground (canvas px), from the live watercolour model. */
export const LULU_EYE_HEIGHT = 111.6;
// ---- the trace, in pixels of the pixel picture ----
// The picture's own grid has the stand's axis at x = 34.5 and the ground at y = 31. A pixel in column x, row y covers
// along = x - 34.5 to x - 33.5 and up = 30 - y to 31 - y.
//
// Tube: in the picture its upper edge climbs one pixel every three columns and its lower edge about one every nine, so
// it is a cone cut off at both ends. Its two ends and widths are the ones whose side view overlaps the picture's tube
// pixels best (fitted to the pixels, to the nearest 0.05). Sizes include the picture's one pixel outline, because in
// watercolour the outline is the darker rim of the paint itself.
export const TRACE = {
    /** The middle of the tube's near end (at the eyepiece) and of its far end: [along, up]. */
    near: [-13.5, 18.9],
    far: [14.3, 24.9],
    /** The tube's width at its near and far end, measured square to its middle line. */
    nearWidth: 3.2,
    farWidth: 9.2,
    /** The darker cap: the last 3 of the tube's 28 columns. */
    capColumns: 3,
    /** The eyepiece: one pixel long, two pixels wide and no outline, pressed against Lulu's eye. */
    eyepieceLength: 1,
    eyepieceWidth: 2.4,
    /** The mount: a block 5 px long under the middle of the tube, its underside 16 px above the ground. The picture
     *  shows one side of it. Its depth (4 px) is a little less than the tube's width there, so the tube covers its top
     *  from every side. */
    mountLength: 5,
    mountDepth: 4,
    mountBottom: 16,
    /** The bolt: a one pixel dot in the middle of the mount's side, just under the tube. */
    boltUp: 18.2,
    boltWidth: 1,
    /** The neck under the mount: 3 px wide, 2 px tall. */
    neckWidth: 3,
    neckBottom: 14,
    /** The legs: 1 px thick. In the picture the third leg hangs straight down the middle, and straight lines through
     *  the outer two are 1.65 px either side of the axis at the top (row 17) and 5.45 px either side of it on the ground
     *  (row 30), taking the mean of left and right. That is a tripod with its legs 120 degrees apart, seen with one leg
     *  pointing at us: 1.65 and 5.45 are the true distances times cos 30. */
    legThickness: 1,
    legTop: [1.65 / Math.cos(Math.PI / 6), 13.5], // [distance out from the axis, up] at the middle of row 17
    legFoot: [5.45 / Math.cos(Math.PI / 6), 0.5], // the same at the middle of row 30
    /** The legs hinge on the rim of the neck's underside, a little above where the picture's legs start. */
    legHingeUp: 14.2,
    /** The brace: one row of pixels from the left leg to the right leg (row 24). */
    braceUp: 6.5,
};
/** Which way the legs point, seen from above, in degrees from the direction the tube points: one to the side, two
 *  splayed to the other side. */
export const LEG_BEARINGS = [90, 210, 330];
export const HOME = { at: [0, 0, 0], heading: 0 };
const rad = (d) => d * Math.PI / 180;
/** Build the telescope standing at a place. With HOME it stands on the origin, pointing along x. */
export function buildTelescope(place = HOME) {
    const T = TRACE, c = Math.cos(rad(place.heading)), q = Math.sin(rad(place.heading));
    const forward = [c, q, 0], sideways = [-q, c, 0];
    /** A point given in the trace's own measures: px along, px to the side and px up. */
    const at = (along, side, up) => [
        place.at[0] + (forward[0] * along + sideways[0] * side) * UNIT,
        place.at[1] + (forward[1] * along + sideways[1] * side) * UNIT,
        place.at[2] + up * UNIT,
    ];
    // tube
    const run = T.far[0] - T.near[0], rise = T.far[1] - T.near[1], slant = Math.hypot(run, rise);
    const ca = run / slant, sa = rise / slant; // cosine and sine of the pitch
    const axis = [forward[0] * ca, forward[1] * ca, sa], lift = [-forward[0] * sa, -forward[1] * sa, ca];
    const near = at(T.near[0], 0, T.near[1]), far = at(T.far[0], 0, T.far[1]);
    const tube = { near, far, nearRadius: T.nearWidth / 2 * UNIT, farRadius: T.farWidth / 2 * UNIT, length: slant * UNIT, capFrom: 1 - T.capColumns / run };
    const back = (p, px) => [p[0] - axis[0] * px, p[1] - axis[1] * px, p[2] - axis[2] * px];
    const eyepiece = { eye: back(near, T.eyepieceLength * UNIT), radius: T.eyepieceWidth / 2 * UNIT, length: T.eyepieceLength * UNIT };
    const lens = { centre: back(far, 0.3 * UNIT), radius: 0.86 * tube.farRadius };
    // mount: from its underside up to the tube's middle line, so its top is inside the tube
    const axisUp = T.near[1] - T.near[0] * rise / run; // height of the tube's middle line over the stand
    const mount = { centre: at(0, 0, (T.mountBottom + axisUp) / 2), half: [T.mountLength / 2 * UNIT, T.mountDepth / 2 * UNIT, (axisUp - T.mountBottom) / 2 * UNIT] };
    const bolts = [at(0, T.mountDepth / 2, T.boltUp), at(0, -T.mountDepth / 2, T.boltUp)];
    const neck = { name: 'neck', from: at(0, 0, T.mountBottom + 0.2), to: at(0, 0, T.neckBottom), radius: T.neckWidth / 2 * UNIT };
    // stand: each leg is a straight line through the two traced points, from its hinge down to the ground
    const outAt = (up) => T.legTop[0] + (T.legFoot[0] - T.legTop[0]) * (T.legTop[1] - up) / (T.legTop[1] - T.legFoot[1]);
    const legPoint = (bearing, up) => at(outAt(up) * Math.cos(rad(bearing)), outAt(up) * Math.sin(rad(bearing)), up);
    const legRadius = T.legThickness / 2 * UNIT, footUp = T.legThickness / 2; // the round foot rests on the ground
    const legs = LEG_BEARINGS.map((b, i) => ({ name: `leg ${i + 1}`, from: legPoint(b, T.legHingeUp), to: legPoint(b, footUp), radius: legRadius }));
    const braces = LEG_BEARINGS.map((b, i) => ({ name: `brace ${i + 1}`, from: legPoint(b, T.braceUp), to: legPoint(LEG_BEARINGS[(i + 1) % LEG_BEARINGS.length], T.braceUp), radius: legRadius }));
    // the box around everything, for the view
    const reach = [back(eyepiece.eye, tube.nearRadius), [far[0] + axis[0] * tube.farRadius, far[1] + axis[1] * tube.farRadius, far[2] + tube.farRadius], ...legs.map(l => l.to)];
    const lo = [0, 1, 2].map(k => Math.min(...reach.map(p => p[k]))), hi = [0, 1, 2].map(k => Math.max(...reach.map(p => p[k])));
    const middle = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (place.at[2] + hi[2]) / 2];
    return { unit: UNIT, ground: place.at[2], forward, sideways, axis, lift, pitch: Math.atan2(rise, run) * 180 / Math.PI, tube, eyepiece, lens, mount, bolts, boltRadius: T.boltWidth / 2 * UNIT, neck, legs, braces, middle };
}
