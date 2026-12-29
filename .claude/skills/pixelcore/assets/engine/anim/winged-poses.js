// @ts-check
// anim/winged-poses — Poses and wing beats (how it flaps) of the winged body (winged.js) as plain data: the same numbers fit a hen and a dragonfly, because
// lengths are shares and what a pose leaves out is as the animal carries itself (the row's `ground` and `air`).
//
//   bird.set('perch');  bird.set({ ...WINGED_POSES.perch, look: 60, open: 0.3 });       // by name, or a changed copy
//   createBody({ built: winged(), row: [CROW, { poses: { bow: { pitch: -10, head: -30, open: 0.4 } } }] })     // the row's own
//
// A POSE   { on: 'ground' | 'air' | 'roof', … }   what is not named is as the row carries it there
//   pitch    degrees the trunk points up from level · lean: degrees added to the row's pitch · beak  how high its tip is over the
//            ground, a share of the trunk: trunk and neck go down until it is there (peck: 0)
//   high     how far the legs hold it up: 1 stands, 0 its belly lies on the ground · shift  trunk ahead of the feet
//   neck     degrees added to the row's neck · necks [base, middle, end]: the way the neck runs, from level · head  the beak from
//            level (birds hold it level whatever the trunk does) · look  to its right (+) or left · tilt
//   open     0 the wings folded … 1 spread · up  degrees they are raised · hand  the outer half on top of that · sweep  forward
//            · twist  front edge up · flex  0..1 the wrist bent back · fan  0..1 the outer feathers spread · bend  −1..1 tips up
//            · one  −1..1: more of `open` on its left (−) or right side only
//   hind     { up, sweep, twist } of a second pair where it does not go with the first
//   tail     degrees up · spread 0..1
//   reach    legs in the air: degrees from straight ahead (0) by down (90) to back (180) · tuck  1 stretched … 0.3 drawn in
//   feet     [[ahead, up], [ahead, up]]: near and far foot, shares of the leg · gape 0..1 · eye 1 = shut · puff 0..1
//
// WINGED_POSES  ground: perch, crouch, sit, sleep, preen, peck, look, call, dry, stretch · air: glide, soar, dive, flare, dangle
// WINGED_BEATS  steady, deep, quick, bound, flutter, hum: { hz, up, down, share, hand, flex, sweep, twist, bob, late, blur }
//   up, down: degrees at the top and at the bottom · share of the beat that goes down · hand: degrees the outer half lags ·
//   flex: how far the wrist folds on the way up · bob: px the body rises, share of the trunk · late: the hind pair comes so much
//   of a beat after the first · blur: too quick to see: the wing is drawn as the room it sweeps
//
// Plain numbers, nothing kept, Node-import-safe.

const RAD = Math.PI / 180;

/** places in the vector of a pose; the feet: near ahead, near up, far ahead, far up; YAW is the heading a body is built at */
export const WV = Object.freeze({ PITCH: 0, BANK: 1, HIGH: 2, SHIFT: 3, NECK: 4, HEAD: 7, LOOK: 8, TILT: 9, OPEN: 10, UP: 11, HAND: 12, SWEEP: 13, TWIST: 14, FLEX: 15, FAN: 16, BEND: 17,
  UP2: 18, SWEEP2: 19, TWIST2: 20, TAIL: 21, SPREAD: 22, AIR: 23, REACH: 24, TUCK: 25, GAPE: 26, EYE: 27, PUFF: 28, ONE: 29, FEET: 30, BLUR: 34, YAW: 35, SIZE: 36 });

/** field → place in the vector, unit */
const FIELD = /** @type {Record<string, [number, number]>} */ ({ pitch: [WV.PITCH, RAD], bank: [WV.BANK, RAD], high: [WV.HIGH, 1], shift: [WV.SHIFT, 1], head: [WV.HEAD, RAD], look: [WV.LOOK, RAD], tilt: [WV.TILT, RAD],
  open: [WV.OPEN, 1], up: [WV.UP, RAD], hand: [WV.HAND, RAD], sweep: [WV.SWEEP, RAD], twist: [WV.TWIST, RAD], flex: [WV.FLEX, 1], fan: [WV.FAN, 1], bend: [WV.BEND, 1], tail: [WV.TAIL, RAD], spread: [WV.SPREAD, 1],
  reach: [WV.REACH, RAD], tuck: [WV.TUCK, 1], gape: [WV.GAPE, 1], eye: [WV.EYE, 1], puff: [WV.PUFF, 1], one: [WV.ONE, 1], blur: [WV.BLUR, 1] });

export const WINGED_POSES = Object.freeze({
  perch: { on: 'ground', feet: [[0.05, 0], [-0.1, 0]] },
  crouch: { on: 'ground', high: 0.55, lean: -8, open: 0.12, neck: -8, tail: 8 },
  sit: { on: 'ground', high: 0, lean: -4, puff: 0.5 },
  sleep: { on: 'ground', high: 0.1, puff: 1, neck: -14, head: -12, look: 150, eye: 1, tail: -4 },
  preen: { on: 'ground', high: 0.95, neck: 10, head: -52, look: 118, one: 0.22, puff: 0.4 },
  peck: { on: 'ground', high: 0.86, pitch: -26, necks: [-34, -46, -40], head: -72, tail: 20, beak: 0 },
  look: { on: 'ground', neck: 6, look: 62, head: 6 },
  call: { on: 'ground', neck: 8, head: 26, gape: 1, lean: 4, tail: -6 },
  dry: { on: 'ground', open: 1, up: 4, hand: -8, sweep: -4, twist: 34, fan: 1, spread: 0.7, lean: 14, look: 24 },
  stretch: { on: 'ground', one: 1, up: -34, hand: -14, sweep: -52, twist: 8, fan: 1, high: 0.92, lean: -8, tail: -8, spread: 0.7, look: 30 },
  hang: { on: 'roof', pitch: -86, necks: [-86, -80, -60], head: -40, high: -1, feet: [[0.05, 0], [-0.05, 0]] },
  glide: { on: 'air', open: 1, up: 6, hand: -4, fan: 0.6 },
  soar: { on: 'air', open: 1, up: 12, hand: 4, fan: 1, spread: 0.85, sweep: 5, bend: 0.35 },
  dive: { on: 'air', open: 0.62, up: 14, flex: 1, sweep: -14, fan: 0, spread: 0, pitch: -34, head: -30 },
  flare: { on: 'air', open: 1, up: 34, hand: 10, sweep: 16, twist: 46, fan: 1, spread: 1, pitch: 48, tail: -34, reach: 40, tuck: 0.92, head: -8, bend: 0.4 },
  dangle: { on: 'air', open: 1, up: 20, fan: 0.8, reach: 92, tuck: 0.9 },
});

export const WINGED_BEATS = Object.freeze({
  steady: { hz: 3, up: 52, down: -34, share: 0.46, hand: 22, flex: 0.5, sweep: 10, twist: 14, bob: 0.08, late: 0, blur: 0 },
  deep: { hz: 2, up: 60, down: -46, share: 0.5, hand: 30, flex: 0.62, sweep: 12, twist: 14, bob: 0.13, late: 0, blur: 0 },
  quick: { hz: 5.5, up: 66, down: -52, share: 0.48, hand: 18, flex: 0.45, sweep: 14, twist: 18, bob: 0.06, late: 0, blur: 0 },
  bound: { hz: 7, up: 70, down: -50, share: 0.5, hand: 16, flex: 0.5, sweep: 12, twist: 16, bob: 0.1, late: 0, blur: 0 },
  flutter: { hz: 7.5, up: 80, down: -34, share: 0.45, hand: 0, flex: 0, sweep: 12, twist: 12, bob: 0.24, late: 0.06, blur: 0 },
  hum: { hz: 15, up: 58, down: -36, share: 0.5, hand: 0, flex: 0, sweep: 16, twist: 20, bob: 0, late: 0.5, blur: 1 },
});

/** The numbers of a pose by name: the row's own `poses` over WINGED_POSES. A name in place of numbers is followed. @param {any} row @param {string} name @returns {any} */
export function wingedPoseData(row, name) {
  let own = row.poses?.[name], n = 0;
  while (typeof own === 'string' && n++ < 4) { name = own; own = row.poses?.[name]; }
  const base = /** @type {any} */ (WINGED_POSES)[name];
  if (!base && !own) throw new Error(`winged: no pose '${name}' (have: ${[...new Set([...Object.keys(WINGED_POSES), ...Object.keys(row.poses ?? {})])].join(', ')})`);
  return { ...(base ?? {}), ...(typeof own === 'object' ? own : {}) };
}

/** The numbers of a beat: a name of WINGED_BEATS, or numbers over `steady`. @param {any} b @returns {any} */
export function wingedBeatData(b) {
  if (typeof b === 'string') { const d = /** @type {any} */ (WINGED_BEATS)[b]; if (!d) throw new Error(`winged: no beat '${b}' (have: ${Object.keys(WINGED_BEATS).join(', ')})`); return d; }
  const of = b?.like ? wingedBeatData(b.like) : WINGED_BEATS.steady;
  return { ...of, ...(b ?? {}) };
}

/**
 * Write a pose into a vector: what the row carries on the ground or in the air, then the numbers of the pose.
 * @param {Float64Array} out @param {any} row @param {string | any} pose a name, or numbers of your own
 */
export function wingedPose(out, row, pose) {
  const p = typeof pose === 'string' ? wingedPoseData(row, pose) : pose, air = p.on === 'air', c = { ...(air ? row.ground : {}), ...(air ? row.air : row.ground) };
  out.fill(0);
  out[WV.PITCH] = (c.pitch ?? 0) * RAD; out[WV.HIGH] = p.on === 'roof' || (air && row.hangs) ? -1 : 1; out[WV.HEAD] = (c.head ?? 0) * RAD; out[WV.FAN] = 0.7; out[WV.SPREAD] = c.spread ?? 0; out[WV.TAIL] = (c.tail ?? 0) * RAD; out[WV.REACH] = (c.reach ?? 172) * RAD; out[WV.TUCK] = c.tuck ?? 0.6; out[WV.AIR] = air ? 1 : 0; out[WV.OPEN] = c.open ?? 0;
  const n = c.neck ?? [30, 30, 10]; for (let i = 0; i < 3; i++) out[WV.NECK + i] = n[i] * RAD;
  out[WV.UP] = (c.up ?? 0) * RAD; out[WV.FLEX] = c.flex ?? 0; out[WV.SWEEP] = (c.sweep ?? 0) * RAD; out[WV.TWIST] = (c.twist ?? 0) * RAD;
  for (const k of Object.keys(p)) {
    const v = p[k], f = FIELD[k];
    if (f) out[f[0]] = (k === 'tail' ? out[WV.TAIL] : 0) + v * f[1];
    else if (k === 'lean') out[WV.PITCH] += v * RAD;
    else if (k === 'neck') for (let i = 0; i < 3; i++) out[WV.NECK + i] += v * RAD;
    else if (k === 'necks') for (let i = 0; i < 3; i++) out[WV.NECK + i] = v[i] * RAD;
    else if (k === 'feet') for (let i = 0; i < 4; i++) out[WV.FEET + i] = v[i >> 1]?.[i & 1] ?? 0;
    else if (k !== 'hind' && k !== 'on' && k !== 'beak') throw new Error(`winged: a pose has no '${k}' (have: on, ${Object.keys(FIELD).join(', ')}, lean, neck, necks, beak, feet, hind)`);
  }
  // a second pair goes with the first
  out[WV.UP2] = p.hind?.up !== undefined ? p.hind.up * RAD : out[WV.UP]; out[WV.SWEEP2] = p.hind?.sweep !== undefined ? p.hind.sweep * RAD : out[WV.SWEEP]; out[WV.TWIST2] = p.hind?.twist !== undefined ? p.hind.twist * RAD : out[WV.TWIST];
  return out;
}

const smooth = (/** @type {number} */ t) => t * t * (3 - 2 * t);
/**
 * The wings at a moment of a beat, written over a pose in the air. phase: in beats, 0 the top of the stroke.
 * k: how much of the beat is there (0 the pose's own wings … 1), so that a beat can fade into a glide.
 * @param {Float64Array} v @param {any} b wingedBeatData() @param {number} phase @param {number} [k] @param {number} [effort] 1; more in a climb: wider and deeper
 * @returns {number} how far the body has risen, −1..1 of the beat's `bob`
 */
export function wingedBeat(v, b, phase, k = 1, effort = 1) {
  const at = (/** @type {number} */ q) => {
    const p = q - Math.floor(q), D = b.share;
    if (p < D) { const t = p / D; return [1 - 2 * smooth(t), -4 * t * (1 - t), 1]; }
    const t = (p - D) / (1 - D); return [2 * smooth(t) - 1, 4 * t * (1 - t), 0];
  };
  if (b.blur && k > 0.5) {
    const m = ((b.up + b.down) / 2) * RAD, put = (/** @type {number} */ i, /** @type {number} */ to) => { v[i] = to; };
    put(WV.OPEN, 1); put(WV.UP, m); put(WV.UP2, m); put(WV.HAND, ((b.up - b.down) / 2) * RAD); put(WV.SWEEP, 0.03); put(WV.SWEEP2, -0.03); put(WV.TWIST, 0); put(WV.TWIST2, 0); put(WV.FLEX, 0); put(WV.FAN, 1); put(WV.BEND, 0);
    v[WV.BLUR] = phase - Math.floor(phase) < 0.5 ? 1 : 2; return 0;
  }
  const [y, w, down] = at(phase), mid = (b.up + b.down) / 2, amp = ((b.up - b.down) / 2) * effort, up = (mid + amp * y) * RAD;
  const put = (/** @type {number} */ i, /** @type {number} */ to) => { v[i] += (to - v[i]) * k; };
  put(WV.OPEN, 1); put(WV.UP, up);
  // the outer half lags: still up on the way down, still down on the way up, and the wrist gives on the way up
  put(WV.HAND, -b.hand * w * RAD); put(WV.BEND, -w * 0.8);
  put(WV.FLEX, down ? 0 : b.flex * Math.sin(Math.PI * Math.min(1, (phase - Math.floor(phase) - b.share) / (1 - b.share)))); put(WV.FAN, down ? 1 : 0.35);
  // forward on the way down, back on the way up; the front edge leads both ways
  put(WV.SWEEP, v[WV.SWEEP] * (1 - k) - b.sweep * y * RAD * 0.8 + 0.03); put(WV.TWIST, b.twist * w * RAD);
  const [y2, w2] = b.late ? at(phase - b.late) : [y, w];
  put(WV.UP2, (mid + amp * y2) * RAD); put(WV.SWEEP2, -b.sweep * y2 * RAD * 0.6); put(WV.TWIST2, b.twist * w2 * RAD);
  return (down ? Math.sin(Math.PI * (phase - Math.floor(phase)) / b.share) : -0.6 * Math.sin(Math.PI * (phase - Math.floor(phase) - b.share) / (1 - b.share))) * k;
}
