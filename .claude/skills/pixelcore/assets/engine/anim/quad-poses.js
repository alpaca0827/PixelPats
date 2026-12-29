// @ts-check
// anim/quad-poses — poses and gaits of the body on four legs that is true from every side (../body/onFour.js, quad-solid.js) as plain data: the same
// numbers fit a cat and a camel, because lengths are shares of the height at the withers and angles are added to the ones
// the animal stands with. quad-move.js goes from any pose to any other; set(pose) takes one at once.
//
//   it.set('sit');  it.set({ ...QUAD_POSES.sit, look: 60, ear: 1 });        // a pose by name, or a changed copy
//   row: [FOX, { poses: { beg: { hip: 0, chest: 1.5, neck: 20, … }, lie: 'loaf' } }]                      // the row's own
//
// QUAD_POSES   stand · sit · lie (chest down, fore legs ahead) · loaf (fore legs folded under: hoofed animals, a cat) ·
//   side (flat on its side, the belly to the viewer) · curl (asleep, nose to tail) · doze (lie, asleep on its
//   fore legs) · nap (loaf, the chin on the ground) · stretch (chest down, rump up) · reach (leaning forward, a hind leg behind: how hoofed animals stretch) · drink (the
//   mouth at the ground: graze, sniff) · look (back over the shoulder) · crouch · spring, fly, dive, land (a leap) · brace (into a push from
//   ahead: wind, a wall) · drag (against a pull: a rope, a cart that rolls)
//
// A POSE. Every field may be left out; what is not said is as in standing.
//   hip, chest     how high each end of the trunk rides: 1 standing, 0 that end lies on the ground
//   shift          the body forward over its feet (−0.1 … 0.2) · anchor: when the trunk stands steep, the end that keeps its
//                  place: 0 the shoulders (sitting), 1 the hips (stretching)
//   arch           the back: + rounded, − hollow (−0.08 … 0.1) · tuck: the trunk pulled together, share of its length
//   roll           onto its side, the belly to the viewer (90) · bend: chest and hips turned against each other (128 curled)
//   neck, curve    both ends of the neck up, its upper end alone · arc: the bend from base to head itself, whatever the
//                  animal stands with · head: the muzzle up · face: its angle to the ground itself (−56 drinking)
//   nose           height of the nose over the ground: the neck goes down to it, no steeper than `steep` (58), then the
//                  fore legs bend. So a pose fits a long neck and a short one
//   look, tilt     the head turned to the viewer (180 = straight back), leaned to the side
//   tail, curl     added to the row's carriage, up · swing: to the viewer · wrap: 1 round the feet · drop: 1 limp
//   feet           [[u, up, z] × 4] from where each foot stands: fore near, fore far, hind near, hind far; u ahead, z toward the
//                  viewer. A foot the leg cannot reach comes nearer
//   fold, heel     0 … 1: the fore feet turned back under the wrist (kneeling), the heels on the ground (sitting)
//   ear −1 laid back … 1 pricked · eye 1 shut · jaw 0 … 1 open · breath 1: the back a px or two higher
//
// QUAD_GAITS   walk (hind foot, then the fore foot of that side) · trot (diagonal pairs) · pace (the legs of a side together:
//   camels) · gallop (hind, hind, fore, fore, then all in the air) · sneak (low, three feet down). The fields are told
//   there. A pounce is a leap: a cue, or leap() of what live() gives.
//
// Plain numbers, nothing kept, Node-import-safe.

import { GAITS } from './gait.js';

const RAD = Math.PI / 180;

/** slots of the pose vector of a solid four-legged body */
export const QV = Object.freeze({ HIP: 0, CHEST: 1, SHIFT: 2, ANCHOR: 3, ARCH: 4, ROLL: 5, BEND: 6, TUCK: 7, NECK: 8, CURVE: 9, HEAD: 10, LOOK: 11, TILT: 12,
  TAIL: 13, CURL: 14, SWING: 15, WRAP: 16, EAR: 17, EYE: 18, JAW: 19, BREATH: 20, FLEX: 21, FEET: 25, SIZE: 37 });

/** the numbers a pose may hold and their slot; angles are degrees */
const FIELD = /** @type {Record<string, [number, number]>} */ ({ hip: [QV.HIP, 1], chest: [QV.CHEST, 1], shift: [QV.SHIFT, 1], anchor: [QV.ANCHOR, 1], arch: [QV.ARCH, 1], roll: [QV.ROLL, RAD], bend: [QV.BEND, RAD], tuck: [QV.TUCK, 1],
  neck: [QV.NECK, RAD], curve: [QV.CURVE, RAD], head: [QV.HEAD, RAD], look: [QV.LOOK, RAD], tilt: [QV.TILT, RAD], tail: [QV.TAIL, RAD], curl: [QV.CURL, RAD], swing: [QV.SWING, RAD], wrap: [QV.WRAP, 1],
  ear: [QV.EAR, 1], eye: [QV.EYE, 1], jaw: [QV.JAW, 1], breath: [QV.BREATH, 1] });

/** @type {Readonly<Record<string, any>>} */
export const QUAD_POSES = Object.freeze({
  stand: { feet: [[0.02, 0], [-0.1, 0], [-0.05, 0], [0.09, 0]] },
  sit: { hip: 0, chest: 1.08, tuck: 0.24, arch: 0.05, shift: -0.02, neck: 24, head: 4, feet: [[0, 0], [-0.08, 0], [0.62, 0], [0.7, 0]], heel: 1, wrap: 1 },
  lie: { hip: 0, chest: 0, neck: 20, feet: [[0.36, 0], [0.3, 0], [0.34, 0, 0.05], [0.42, 0]], heel: 1, drop: 1 },
  loaf: { hip: 0, chest: 0, neck: 16, feet: [[-0.02, 0], [0.02, 0], [0.34, 0, 0.05], [0.42, 0]], fold: 1, heel: 1, drop: 1 },
  side: { hip: 0, chest: 0, roll: 60, nose: 0.05, steep: 34, face: -4, arc: 0, look: 14, eye: 1, feet: [[0.34, 0, 0.36], [0.46, 0.04, 0.26], [-0.2, 0, 0.36], [-0.36, 0.05, 0.26]], drop: 1 },
  curl: { hip: 0, chest: 0, bend: 128, tuck: 0.15, neck: -40, look: 80, face: -10, eye: 1, wrap: 1, feet: [[0.1, 0], [0.1, 0], [0.4, 0], [0.4, 0]], fold: 1, heel: 1 },
  stretch: { hip: 1.02, chest: 0.12, anchor: 1, shift: -0.06, arch: -0.05, neck: 26, head: 6, tail: 50, feet: [[0.44, 0], [0.38, 0], [-0.05, 0], [0.09, 0]], ear: -0.4 },
  drink: { nose: 0.02, face: -56, arc: -12, feet: [[0.08, 0], [-0.12, 0], [-0.05, 0], [0.09, 0]] },
  spring: { hip: 0.98, chest: 1.28, shift: 0.16, neck: 6, ear: 0.5, tail: -6, feet: [[0.2, 0.34], [0.12, 0.4], [-0.05, 0], [0.09, 0]], fold: 0.4 },
  fly: { hip: 1.05, chest: 1.12, arch: 0.04, neck: -4, ear: 0.4, tail: 20, feet: [[0.2, 0.3], [0.1, 0.34], [-0.34, 0.2], [-0.26, 0.26]], fold: 0.35 },
  dive: { hip: 1.25, chest: 0.86, arch: 0.05, neck: -26, head: -14, ear: 0.4, tail: 34, feet: [[0.16, 0.04], [0.1, 0.08], [-0.3, 0.34], [-0.2, 0.4]] },
  land: { hip: 1.05, chest: 0.6, neck: -22, head: -8, ear: 0.4, tail: 20, feet: [[0.12, 0], [0.04, 0], [0.1, 0], [0.2, 0]] },
  brace: { hip: 0.94, chest: 0.84, shift: 0.1, arch: 0.03, neck: -26, head: 6, ear: -0.8, tail: -14, feet: [[0.2, 0], [0.04, 0], [-0.3, 0], [-0.12, 0]] },
  drag: { hip: 0.7, chest: 0.97, shift: -0.1, neck: 6, head: -10, ear: -0.7, tail: -4, feet: [[0.3, 0], [0.16, 0], [0.08, 0], [0.24, 0]], heel: 0.3 },
  doze: { hip: 0, chest: 0, nose: 0.1, steep: 40, face: -4, arc: -4, eye: 1, ear: -0.5, feet: [[0.36, 0, 0.03], [0.3, 0], [0.34, 0, 0.05], [0.42, 0]], heel: 1, drop: 1 },
  nap: { hip: 0, chest: 0, nose: 0.07, steep: 42, face: -8, arc: 6, eye: 1, ear: -0.5, feet: [[-0.02, 0], [0.02, 0], [0.34, 0, 0.05], [0.42, 0]], fold: 1, heel: 1, drop: 1 },
  reach: { neck: -26, head: 14, shift: 0.1, chest: 0.96, arch: -0.03, feet: [[0.16, 0], [0.04, 0], [-0.34, 0], [0.02, 0]], tail: 12 },
  look: { look: 142, neck: 6, head: 6, feet: [[0.02, 0], [-0.1, 0], [-0.05, 0], [0.09, 0]] },
  crouch: { hip: 0.42, chest: 0.3, shift: -0.05, neck: -14, head: 8, ear: 0.6, tail: 6, feet: [[0.1, 0], [-0.06, 0], [0.06, 0], [0.18, 0]], heel: 0.35 },
});

/** The numbers of a pose: by name from the row's own `poses` over QUAD_POSES (a row's entry may be the name of another pose), or as given.
 *  @param {any} row @param {string | any} pose @returns {any} */
export function quadPoseData(row, pose) {
  if (typeof pose !== 'string') return pose;
  const own = row.poses?.[pose];
  if (typeof own === 'string') return quadPoseData({ ...row, poses: { ...row.poses, [pose]: undefined } }, own);
  if (!own && !QUAD_POSES[pose]) throw new Error(`onFour: no pose '${pose}' (have: ${Object.keys({ ...QUAD_POSES, ...row.poses }).join(', ')})`);
  return { ...(QUAD_POSES[pose] ?? {}), ...(own ?? {}) };
}

/**
 * Write a pose into a vector.
 * @param {Float64Array} out @param {any} row @param {string | any} pose a name in the row's own `poses` or in QUAD_POSES, or a pose of your own
 */
export function quadPose(out, row, pose) {
  const P = quadPoseData(row, pose);
  out.fill(0); out[QV.HIP] = 1; out[QV.CHEST] = 1;
  for (const k in P) {
    const f = FIELD[k], v = P[k];
    if (f) out[f[0]] = v * f[1];
    else if (k === 'feet') for (let i = 0; i < 4; i++) for (let j = 0; j < v[i].length; j++) out[QV.FEET + i * 3 + j] = v[i][j];
    else if (k === 'fold') { out[QV.FLEX] = out[QV.FLEX + 1] = v; }
    else if (k === 'heel') { out[QV.FLEX + 2] = out[QV.FLEX + 3] = v; }
    else if (k !== 'nose' && k !== 'face' && k !== 'steep' && k !== 'drop' && k !== 'arc') throw new Error(`onFour: a pose has no '${k}' (have: ${Object.keys(FIELD).join(', ')}, feet, fold, heel, arc, nose, steep, face, drop)`);
  }
  return out;
}

/**
 * Gaits as plain data. table: when each foot comes down (GAITS) · stance: share of the cycle it stands · stride: withers
 * heights per cycle at the slow and the fast end of `speed` (withers heights a second) · pace: the speed when none is
 * asked for · lift: how high a foot goes · fold: how far a fore foot turns back under the wrist · bob: rise of the body, `beats` a
 * cycle, highest at `top` · rock: fore end up, hind end down · flex: bend of the back · nod, sway: degrees of neck and tail · pose
 * @type {Readonly<Record<string, any>>}
 */
export const QUAD_GAITS = Object.freeze({
  walk: { table: GAITS.lateral, stance: 0.64, stride: [0.8, 1.05], speed: [0.4, 1.8], pace: 1.1, lift: 0.09, fold: 0.25, bob: 0.012, beats: 2, top: 0.1, nod: 3, nodAt: 0.2, pose: { hip: 0.98, chest: 0.97, neck: -4 } },
  trot: { table: GAITS.trot, stance: 0.44, stride: [1.25, 1.75], speed: [1.6, 4.5], pace: 2.8, lift: 0.14, fold: 0.45, bob: 0.05, beats: 2, top: 0.47, sway: 4, pose: { hip: 0.98, chest: 0.96, neck: 2, tail: 14 } },
  pace: { table: GAITS.pace, stance: 0.5, stride: [1.15, 1.6], speed: [1.2, 3.5], pace: 2, lift: 0.1, fold: 0.3, bob: 0.03, beats: 2, top: 0.5, nod: 4, pose: { hip: 0.98, chest: 0.97 } },
  gallop: { table: GAITS.gallop, stance: 0.27, stride: [2.4, 3.6], speed: [4.5, 11], pace: 7, lift: 0.2, fold: 0.6, bob: 0.07, beats: 1, top: 0.83, rock: 0.09, rockAt: 0.55, flex: 0.075, flexAt: 0.33, nod: -7, nodAt: 0.55, sway: 7, pose: { hip: 0.95, chest: 0.93, neck: -14, head: 6, tail: 26, ear: -0.5 } },
  sneak: { table: GAITS.lateral, stance: 0.76, stride: [0.62, 0.8], speed: [0.15, 0.9], pace: 0.45, lift: 0.07, fold: 0.2, pose: { hip: 0.72, chest: 0.62, shift: 0.02, neck: -34, head: 14, ear: 0.8, tail: -6 } },
});

/** the numbers of a gait: the row's own over QUAD_GAITS @param {any} row @param {string} name @returns {any} */
export function quadGaitData(row, name) {
  const own = row.gaits?.[name];
  if (typeof own === 'string') return quadGaitData({ ...row, gaits: { ...row.gaits, [name]: undefined } }, own);
  const g = { ...(QUAD_GAITS[name] ?? {}), ...(own ?? {}) };
  if (!g.table) throw new Error(`onFour: no gait '${name}' (have: ${Object.keys({ ...QUAD_GAITS, ...row.gaits }).join(', ')})`);
  if (typeof g.table === 'string') g.table = GAITS[g.table];
  return g;
}
