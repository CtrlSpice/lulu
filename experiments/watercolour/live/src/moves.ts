// Looping moves: small pieces of motion that are added on top of the pose set by the sliders. Each move is a pure
// function of time (seconds) that returns changes to a pose, in the same units as the pose itself.
import { SPINE_JOINTS, LEG_NAMES, isTailJoint, sm, type Pose } from './model.js';

/** The changes a move makes to a pose. A part that is left out is not changed. */
export type PoseChange = Partial<Pick<Pose, 'spine' | 'legs' | 'hands' | 'gills' | 'tail'>>;
export interface Move { readonly name: string; readonly label: string; readonly at: (time: number) => PoseChange; }

const TURN = 2 * Math.PI;
/** How far each tail joint swings in a swish, base first (degrees). The tip swings the most. */
const SWISH = [6, 8, 11, 15, 19, 23];
/** Seconds from one gill flick to the next. */
const FLICK_EVERY = 2.6;

export const MOVES: readonly Move[] = [
  // a wave that runs down her tail: each joint follows the one before it a little later
  { name: 'swish', label: 'Swish tail', at: time => {
    let k = 0;
    return { spine: SPINE_JOINTS.map(joint => isTailJoint(joint) ? SWISH[Math.min(k, SWISH.length - 1)] * Math.sin(TURN * 0.55 * time - 0.85 * k++) : 0) };
  } },
  // her fingers and toes arch and flatten one after another, like drumming them, and each hand opens and closes a little
  { name: 'wiggle', label: 'Wiggle fingers', at: time => ({
    hands: LEG_NAMES.map((_, hand) => ({
      spread: 5 * Math.sin(TURN * 0.65 * time - 1.1 * hand),
      curls: [0, 1, 2, 3, 4].map(digit => 26 + 24 * Math.sin(TURN * 1.3 * time - 0.9 * digit - 1.6 * hand)),
    })),
  }) },
  // every few seconds her gills snap back along her body and ease out again, with a slow sway in between
  { name: 'flick', label: 'Flick gills', at: time => {
    const part = (((time % FLICK_EVERY) + FLICK_EVERY) % FLICK_EVERY) / FLICK_EVERY; // 0 to 1 through one flick
    const flick = part < 0.12 ? sm(0, 0.12, part) : 1 - sm(0.12, 0.5, part);
    return { gills: { curl: 32 * flick, spread: -14 * flick, lift: 6 * flick + 2 * Math.sin(TURN * 0.2 * time) } };
  } },
];

/** A pose with a move's changes added to it. Angles add up. Parts the change leaves out stay as they are. */
export function addToPose(pose: Pose, change: PoseChange): Pose {
  return {
    ...pose,
    spine: change.spine ? pose.spine.map((bend, j) => bend + (change.spine?.[j] ?? 0)) : pose.spine,
    legs: change.legs ? pose.legs.map((leg, k) => ({ shoulder: leg.shoulder + (change.legs?.[k]?.shoulder ?? 0), elbow: leg.elbow + (change.legs?.[k]?.elbow ?? 0) })) : pose.legs,
    hands: change.hands ? pose.hands.map((hand, k) => {
      const extra = change.hands?.[k], digits = Math.max(hand.curls.length, extra?.curls.length ?? 0);
      return { spread: hand.spread + (extra?.spread ?? 0), curls: Array.from({ length: digits }, (_, d) => (hand.curls[d] ?? 0) + (extra?.curls[d] ?? 0)) };
    }) : pose.hands,
    gills: change.gills ? { spread: pose.gills.spread + change.gills.spread, lift: pose.gills.lift + change.gills.lift, curl: pose.gills.curl + change.gills.curl } : pose.gills,
    tail: change.tail ? { curl: pose.tail.curl + change.tail.curl, lift: pose.tail.lift + change.tail.lift } : pose.tail,
  };
}
