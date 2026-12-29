// @ts-check
// anim/biped-poses — GESTURES of a body on two legs (../body/onTwo.js) as rows of data: arms up, pointing, waving, folded, a thing held before the chest, hands on the hips, in
// the lap … A row says where a hand goes from its shoulder, in arm lengths, so it fits every height, head and build; k says how much of the way there the arm is, so the
// same row is the pose and every step towards it.
//
//   R.heading = VIEWS.back; R.set('stand');
//   R.set('up', 0.5 + 0.5 * loopSway(t, T, 4));                            // the arms go up and come down
//   R.set('point', 1, { aim: [-1, 0.3] });                                 // at something to the left and a little higher in the PICTURE
//   R.set({ near: [0.7, -0.1, 0.1], far: [0.6, 0.1, -0.2], bow: 0.2 }, 1);   // a row of your own;  R.set({}): both arms hang
//   R.build();
//
// A ROW (BIPED_POSES holds the ready ones; copy and change them):
//   near, far   where that hand goes: [forward, outward, up] from its shoulder in arm lengths (1 = the arm is straight); outward
//               below 0 crosses the body. Left out: that arm stays as it is (it hangs, it swings in a walk)
//   aim         true: one straight arm in the plane of the picture, toward the caller's aim. The arm on that side of the picture takes it
//   wag         [forward, outward, up]: added x beat (-1..1), for a wave, a clap, a stir
//   bow, nod    radians added to the pose at k = 1 · crouch  share of the height the hips drop · lean  the hips ahead of the feet, radians
//   feet        [near, far] forward of the root, shares of the height: they step there one after the other · heel [near, far] 0..1 off the ground
//   legs, lap   what the legs do with it · lap: near and far are measured from the knees of a seated body, not the shoulders
//   order       where the FORCE comes in: 'ground' (a landing, a blow, a stand against a push), 'hands' (a catch, a lift), 'back' (a load).
//               Feet and heels, knees, hips and back, head, arms then set off one after the other from there, each while the last one still
//               goes, and all have arrived at k = 1. Without it everything goes at once
//
// FROM ONE POSE INTO ANOTHER: from names the row it comes out of (default: standing, both arms down). Gather, strike, gather again:
//   R.set('blow', k, { from: 'wind' });   R.set('wind', k, { from: 'blow' });   R.set({}, k, { from: 'blow' });   // … and rest
// A blow or a landing is two or three frames of k between 0 and 1, then holds: a tenth of a second there, half a second back. What it stands
// on answers last: 2 * ringPulse(t − t0, 3, 0.3) px down, t0 when k gets to 1 (spring.js), under the feet and what lies there.
//
// set(gesture, k 1, { side 1, aim [1, 0.1], beat 0, from }) writes pose.hands and handsZ, over whatever the legs do; side -1: the far arm does what the near one would. It
// stays until it is written over; the next one, or set('stand'), takes back what the last one added.
//
// Pure: the same body, row and k give the same pose. Allocates nothing per call but the numbers it hands on.

/** @typedef {{ near?: ArrayLike<number> | null, far?: ArrayLike<number> | null, aim?: boolean, wag?: ArrayLike<number>, bow?: number, nod?: number,
 *   crouch?: number, lean?: number, feet?: ArrayLike<number>, heel?: ArrayLike<number>, order?: 'ground' | 'hands' | 'back', legs?: string, lap?: boolean }} BipedPose */

/** @template T @param {T} o @returns {T} */
const frozen = (o) => { for (const v of Object.values(/** @type {any} */ (o))) if (v && typeof v === 'object') frozen(v); return Object.freeze(o); };

/** ready gestures, to use by name or to copy; start, cover: something happens near by (live/cue.js: k = cue.felt(x, y)) @type {Readonly<Record<'up' | 'point' | 'wave' | 'hold' | 'fold' | 'hips' | 'clap' | 'carry' | 'pockets' | 'lap' | 'call' | 'work' | 'start' | 'cover' | 'wind' | 'blow' | 'land' | 'brace' | 'load', BipedPose>>} */
export const BIPED_POSES = frozen({
  up: { near: [0.36, 0.26, 0.86], far: [0.16, 0.28, 0.92] },
  point: { aim: true },
  wave: { near: [0.34, 0.42, 0.72], wag: [0, 0.16, 0.02] },
  hold: { near: [0.56, -0.16, -0.36] },
  fold: { near: [0.36, -0.62, -0.42], far: [0.4, -0.56, -0.5] },
  hips: { near: [0.02, 0.06, -0.64], far: [0.02, 0.06, -0.64] },
  clap: { near: [0.62, -0.3, -0.12], far: [0.62, -0.3, -0.12], wag: [0, 0.18, 0] },
  carry: { near: [0.55, -0.12, -0.5], far: [0.55, -0.12, -0.5], bow: -0.12, lean: 0.03, crouch: 0.02, order: 'hands' },
  pockets: { near: [0.06, 0.04, -0.76], far: [0.06, 0.04, -0.76] },
  lap: { near: [0.02, 0, 0.2], far: [0.02, 0, 0.2], lap: true, legs: 'sit' },
  call: { near: [0.26, 0.02, 0.32], nod: -0.05 },
  work: { near: [0.72, -0.08, -0.46], far: [0.66, -0.05, -0.5], bow: 0.22, wag: [0.06, 0, 0.05] },
  wind: { near: [-0.16, 0.14, 0.66], far: [0.16, -0.24, 0.74], bow: -0.16, nod: 0.08, lean: -0.08, crouch: 0.03, feet: [-0.12, 0.13], heel: [0, 0.3], order: 'ground' },
  blow: { near: [0.7, -0.06, -0.5], far: [0.66, -0.16, -0.44], bow: 0.44, nod: 0.1, lean: 0.08, crouch: 0.1, feet: [-0.12, 0.13], heel: [0.75, 0], order: 'ground' },
  land: { near: [0.3, 0.52, -0.42], far: [0.1, 0.56, -0.5], bow: 0.55, nod: -0.24, lean: -0.05, crouch: 0.18, feet: [-0.05, 0.08], heel: [0.3, 0], order: 'ground' },
  brace: { near: [0.84, 0.06, -0.2], far: [0.9, -0.02, -0.08], bow: 0.18, nod: 0.06, lean: 0.16, crouch: 0.07, feet: [-0.22, 0.13], heel: [0.5, 0], order: 'ground' },
  load: { near: [0.32, 0.04, -0.08], far: [0.38, 0, -0.16], bow: 0.38, nod: -0.24, lean: 0.03, crouch: 0.06, feet: [-0.05, 0.1], order: 'back' },
  start: { near: [0.4, 0.16, 0.08], far: [0.44, 0.1, 0.02], bow: -0.16, nod: 0.08 },
  cover: { near: [0.2, -0.1, 0.7], far: [0.12, -0.08, 0.72], bow: 0.3, nod: 0.3, crouch: 0.1 },
});

/** which part follows which, by where the force comes in: feet and heels, knees, hips and back, head, arms */
const ORDER = Object.freeze({ ground: [0, 1, 2, 3, 3], hands: [3, 2, 1, 1, 0], back: [2, 1, 0, 1, 2] });
/** @param {number} v */
const unit = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** how far part i has come at k: with an order a sixth of the way after the part before it, and half of the way long @param {BipedPose} row @param {number} i @param {number} k */
const turnOf = (row, i, k) => { if (!row.order) return k; const e = unit((k - ORDER[row.order][i] / 6) * 2); return e * e * (3 - 2 * e); };

/** what the last row added to a pose, so that the next one can take it back */
const ADDED = new WeakMap();
const undo = (/** @type {any} */ R) => {
  const a = ADDED.get(R);
  if (a) {
    const p = R.pose; p.bow -= a[0]; p.nod -= a[1]; p.crouch -= a[2]; p.lean -= a[3]; p.heel[0] -= a[4]; p.heel[1] -= a[5];
    if (a[6]) p.feet.fill(NaN);
    a.fill(0);
  }
  return a;
};

/** Both arms hang again; what the last row added (bow, nod, crouch, lean, heels, the places of the feet) is taken back. @template T @param {T} R the rig of biped.js @returns {T} */
export function clearBiped(R) {
  undo(R); const p = /** @type {any} */ (R).pose;
  p.hands.fill(NaN); p.handsZ.fill(NaN);
  return R;
}

/**
 * Put a gesture on a body. @template T
 * @param {T} R the rig of biped.js, its yaw (or turn) already set
 * @param {keyof typeof BIPED_POSES | BipedPose} pose @param {number} [k] 0..1 of the way from hanging arms, or from o.from
 * @param {{ side?: number, aim?: ArrayLike<number>, beat?: number, from?: keyof typeof BIPED_POSES | BipedPose }} [o] side −1: near and far
 *   change places · aim: [right, up] in the picture, for a row with `aim` · beat −1..1 for a row with `wag` · from: the row it comes out of
 * @returns {T}
 */
export function poseBiped(R, pose, k = 1, o = NONE) {
  const row = rowOf(pose), was = /** @type {BipedPose} */ (o.from === undefined ? NONE : rowOf(o.from)), ha = turnOf(row, 4, k);
  const B = /** @type {any} */ (R), p = B.pose, d = B.dims, L = d.la + (d.lf ?? d.la * 0.96), side = o.side === -1 ? 1 : 0, beat = o.beat ?? 0;
  clearBiped(R); shoulders(p, d, false);
  const turn = p.yaw === p.yaw ? Math.cos(p.yaw) : p.turn, f = turn < -1e-9 ? -1 : 1, c = turn < 0 ? -turn : turn, s = p.yaw === p.yaw ? Math.sin(p.yaw) : Math.sqrt(Math.max(0, 1 - turn * turn));
  if (row.legs) p.legs = row.legs;
  if (row.aim) {
    // a straight arm in the picture's plane: to the right of the picture is forward from the side, across from the front and the back
    const a = o.aim ?? AIM, x = f * a[0], n = Math.hypot(a[0], a[1]) || 1, z = -x * s, i = o.side ? side : s > 0.35 || s < -0.35 ? (z >= 0 ? 0 : 1) : 0;
    set(p, d, i, L, ha, (x * c) / n, (i ? -z : z) / n, a[1] / n, null);
    if (row.near === undefined && row.far === undefined) return add(R, row, was, k, p, d, side);
  }
  // (a row with an order moves the shoulders a long way: its hands go with them)
  const force = row.order || was.order; if (force) add(R, row, was, k, p, d, side);
  shoulders(p, d, !!force);
  for (let i = 0; i < 2; i++) {
    const q = i ? row.far : row.near, to = i ^ side, w = row.wag, z0 = (i ? was.far : was.near) ?? null;
    if (!q) { if (z0 && ha < 1) set(p, d, to, L, ha, HANG[0], HANG[1], HANG[2], z0); continue; }
    const g = w ? beat : 0, u = q[0] + (w ? w[0] * g : 0), z = q[1] + (w ? w[1] * g : 0), v = q[2] + (w ? w[2] * g : 0);
    if (row.lap) { const kz = (d.feet ?? 0) * 1.35; p.hands[2 * to] = 0.2 * d.H + u * L; p.hands[2 * to + 1] = (p.seat === p.seat ? p.seat : 0.27 * d.H) + v * L * 0.5 + 0.03 * d.H; p.handsZ[to] = (to ? -1 : 1) * (kz + z * L); } else set(p, d, to, L, ha, u, z, v, z0);
  }
  return force ? R : add(R, row, was, k, p, d, side);
}
/** how far the shoulders are from where they are on one who stands upright → SH, px forward and up @param {any} p @param {any} d @param {boolean} all the bow and the lean too, not the crouch alone */
const shoulders = (p, d, all) => {
  const hip = (p.legs === 'sit' ? (p.seat === p.seat ? p.seat : 0.27 * d.H) : d.hipV - p.crouch), up = d.shV - d.hipV;
  SH[0] = all ? (d.across ? p.lean * hip : 0) + Math.sin(p.bow) * up : 0; SH[1] = hip - d.hipV + (all ? (Math.cos(p.bow) - 1) * up : 0);
};
const SH = new Float64Array(2);
/** a row, by name or as it is @param {keyof typeof BIPED_POSES | BipedPose} pose @returns {BipedPose} */
const rowOf = (pose) => {
  const row = typeof pose === 'string' ? BIPED_POSES[pose] : pose;
  if (!row) throw new Error(`onTwo: '${String(pose)}' is not one of ${Object.keys(BIPED_POSES).join(', ')}, nor a row of your own`);
  return row;
};
/** what a row does to the rest of the body, k of the way out of another @param {any} R @param {BipedPose} row @param {BipedPose} was @param {number} k @param {any} p @param {any} d @param {number} side */
function add(R, row, was, k, p, d, side) {
  let a = ADDED.get(R);
  if (!a) ADDED.set(R, a = new Float64Array(7));
  const kn = turnOf(row, 1, k), hip = turnOf(row, 2, k), ft = turnOf(row, 0, k), mix = (/** @type {number | undefined} */ x, /** @type {number | undefined} */ y, /** @type {number} */ e) => (x ?? 0) * (1 - e) + (y ?? 0) * e;
  p.bow += a[0] = mix(was.bow, row.bow, hip); p.nod += a[1] = mix(was.nod, row.nod, turnOf(row, 3, k)); p.crouch += a[2] = mix(was.crouch, row.crouch, kn) * d.H; p.lean += a[3] = mix(was.lean, row.lean, hip);
  if (p.legs !== 'stand' && p.legs !== 'free') return R;
  for (let i = 0; i < 2; i++) {
    const to = i ^ side; p.heel[to] += a[4 + to] = mix(was.heel?.[i], row.heel?.[i], ft);
    if (!row.feet && (!was.feet || ft >= 1)) continue;
    // one foot after the other, each off the ground while it goes: nothing slides
    const e = unit(ft * 2 - i), self = d.stands ? d.stands(p, to) : (to ? -0.065 : 0.065) * d.H, x0 = was.feet ? was.feet[i] * d.H : self, x1 = row.feet ? row.feet[i] * d.H : self;
    p.feet[2 * to] = x0 + (x1 - x0) * e; p.feet[2 * to + 1] = Math.min(0.05 * d.H, Math.abs(x1 - x0) * 0.4) * Math.sin(Math.PI * e); a[6] = 1;
  }
  return R;
}
/** where a hand hangs, arm lengths from its shoulder */
const HANG = Object.freeze([0.08, 0.04, -0.97]);
/** the hand of arm i, k of the way from hanging to (u, z, v) arm lengths from its shoulder, on an arc that bends the elbow; from a place `w` it goes round the shoulder, before the body
 *  @param {any} p @param {any} d @param {number} i @param {number} L @param {number} k @param {number} u @param {number} z @param {number} v @param {ArrayLike<number> | null} w */
function set(p, d, i, L, k, u, z, v, w) {
  const e = unit(k), su = (i ? d.shFar : d.shNear) + SH[0], rise = SH[1];
  const arc = 0.22 * Math.sin(Math.PI * e) * (v > -0.2 ? 1 : 0.4);        // half way there the hand passes before the chest, not through the arm's own length
  let x = HANG[0] + (u - HANG[0]) * e + arc, y = HANG[2] + (v - HANG[2]) * e, out = HANG[1] + (z - HANG[1]) * e;
  if (w) { const a0 = Math.atan2(w[2], w[0]), a = a0 + (Math.atan2(v, u) - a0) * e, r = Math.sqrt(w[0] * w[0] + w[2] * w[2]) * (1 - e) + Math.sqrt(u * u + v * v) * e; x = Math.cos(a) * r; y = Math.sin(a) * r; out = w[1] + (z - w[1]) * e; }
  p.hands[2 * i] = su + x * L; p.hands[2 * i + 1] = d.shV + rise + y * L;
  p.handsZ[i] = (i ? -1 : 1) * ((d.across ?? 0) + out * L);
}
const NONE = Object.freeze({}), AIM = Object.freeze([1, 0.1]);
