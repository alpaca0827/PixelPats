// @ts-check
// anim/quad-side — the two light drawings of the way onFour (../body/onFour.js), made for the side view. 'side': nine numbers, and a pose record that a state
// machine can write. 'small': for 16 to 30 px, where a leg needs 3 px to keep a fill and the head has to stay outside the body; it has twelve acts. The third
// drawing, true from every side, is quad-solid.js.
//
// A ROW FOR drawn: 'side'. Shares of the length of the trunk, chest to rump, which is size / (legs + 0.875 x girth)
//   legs (0.42; long-legged 0.6, short 0.28) · girth: depth of the trunk (0.42) · headSize: radius of the head (0.17) · neck (0.18) · tailLen (0.45; 0 none) ·
//   tailW (0.05; bushy 0.1) · snout: of the head's radius (0.9; 0.4 a flat face, 1.6 long) · ears 'up' | 'flop' | 'round' | 'none' · earLen: of the head's radius (0.9)
//   colors   coat · pale: belly and muzzle (the coat) · dark: paws, hooves (the coat, two steps darker)
// A ROW FOR drawn: 'small'. The same names; the trunk is size / (legs + 0.9 x girth) long
//   legs (0.36) · legW: radius of a leg (0.075; never under 1.3 px) · girth (0.4) · headSize (0.2) · neck (0.14) · snout (0.75; 1.2 long) · ears 'hang' | 'prick' |
//   'crop' · earLen (1) · tailLen (0.4; 0 none) · tailW: its radius (0.07; never under 1.45 px)
//   colors   coat · pale: chest, belly, throat (one step lighter) · dark: paws (one step darker; a pale ramp = socks) · ear (one step darker, so that a hanging
//            one reads on the head) · muzzle (the coat) · and one colour each: nose (the outline), tongue, mouth
//
// THE POSE RECORD of 'side', to write in place:
//   mode 'stand' | 'walk' | 'sit' | 'lie' | 'curl' | 'free' · stride 0..1 · halfStride px · breath -1..1: the back rises in held whole px, 2 from out to in, the least
//   that reads at 1x · ear 0..1 a twitch · tail -1..1 · head -1 down .. 1 up · look px · blink · dx, sy
//   'free' takes any pose a state machine writes: feet (u forward, v up for each leg, px from where it stands; fore near, fore far, hind near, hind far) · pitch: the
//   nose up, radians: roots, head and tail turn with the body · lift: px it rides over its standing height
// OF 'small', written by its acts:
//   mode 'stand' | 'walk' | 'trot' | 'sit' | 'lie' (head on the paws; head 1: raised) | 'curl' (nose to tail) | 'bow' | 'scratch' (a hind paw at the ear: paw 0..1)
//   x: its root in the world (NaN: on the spot, by stride): a foot on the ground keeps its px until it lifts, at any speed · head -1 nose on the ground .. 1 up · look px
//   jaw 0..1 · tongue 0..1 · kick px the forehand jumps · ear -1..1 · tail -1..1 · wag -1..1 · shake -1..1 · breath -1..1 · blink
//
// NEAR AND FAR: legs under 3 px of radius draw the far pair two steps down (legsFar, pawsFar) while the view has a far side, so that the two do not fuse where they
// cross; from the front and the back one step (legsMid, pawsMid). The body rides in whole px, so that what hangs on it keeps one outline; `smooth` of 'side' turns that off.

import { createFigure } from './figure.js';
import { styled } from '../core/style.js';
import { wordOf } from '../core/options.js';
import { createWalk, walkAt } from './actors.js';
import { apartLine, lineAgainst } from './legline.js';
import { bodyShadow } from './shadow.js';
import { actorBoxFrom } from './sheet.js';
import { liveStyle } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';

const TAU = Math.PI * 2;

/** @typedef {import('./figure.js').FigurePart & { layer?: 'back' | 'body' | 'head' | 'front', apart?: boolean }} ExtraPart */
/** @typedef {'back' | 'body' | 'head' | 'front'} Layer */
/** What createBody hands to both. k: the scale of the frame
 * @typedef {{ row: Record<string, any>, colors: Record<string, any>, size?: number, k?: number, light?: ArrayLike<number>, outline?: number | null, edge?: any, mat?: any,
 *   shadow?: boolean | 'full', z?: number, name?: string, parts?: Record<string, ExtraPart>, add?: (fig: import('./figure.js').Figure, J: QuadJoints, layer: Layer) => void,
 *   smooth?: boolean, legsOn?: number, legsLine?: number, seed?: number }} Asked */
/** the length of the trunk that makes a body `size` px high at the back @param {Asked} q @param {number} usual @param {number} legs @param {number} girth @param {number} back */
const trunkOf = (q, usual, legs, girth, back) => (q.size === undefined ? usual * (q.k ?? 1) : Math.round((q.size / ((q.row.legs ?? legs) + back * (q.row.girth ?? girth))) * 1e9) / 1e9);

/**
 * @typedef {Object} QuadJoints  rest space after the pose (u forward, v up, (0, 0) = the ground under the body)
 * @property {number} L @property {number} bodyU @property {number} bodyV @property {number} headU @property {number} headV
 * @property {number} headR @property {number} tailU @property {number} tailV @property {number} backV  top of the back
 * @property {Float64Array} foot   u, v of each foot: fore near, fore far, hind near, hind far
 */

/** The side, from nine numbers (the header). @param {Asked} q */
export function rigSide(q) {
  const C = q.colors, o = /** @type {any} */ (styled({ ...q.row, ...q }, C.coat, C.dark)), L = trunkOf(q, 24, 0.42, 0.42, 0.875), coat = C.coat, belly = C.pale ?? coat, dark = C.dark ?? coat;
  const legH = (o.legs ?? 0.42) * L, girth = (o.girth ?? 0.42) * L, hr = (o.headSize ?? 0.17) * L;
  const neckL = (o.neck ?? 0.18) * L, snout = o.snout ?? 0.9, earLen = (o.earLen ?? 0.9) * hr, ears = o.ears ?? 'up';
  const tailL = (o.tailLen ?? 0.45) * L, tailW = Math.max(0.8, (o.tailW ?? 0.05) * L);
  const rb = girth / 2, bodyV0 = legH + rb * 0.75;
  const rLeg = Math.max(1, 0.055 * L), rPaw = Math.max(0.9, 0.045 * L);
  const thinLegs = rLeg * 0.8 < 3, farDim = thinLegs ? 2 : 1;
  /** @type {Record<string, import('./figure.js').FigurePart>} */ const parts = {};
  const extra = o.parts ?? {};
  const layer = (/** @type {Layer} */ name) => { for (const k in extra) if ((extra[k].layer ?? 'front') === name) parts[k] = extra[k]; };
  layer('back');
  parts.earFar = { ramp: coat, dim: 1 };
  parts.tail = { ramp: coat };
  // thin legs: the far pair two steps down while the view has a far side; from the front and the back legsMid / pawsMid
  parts.legsFar = { ramp: coat, dim: farDim };
  parts.pawsFar = { ramp: dark, dim: C.dark ? farDim : farDim + 1 };
  if (thinLegs) { parts.legsMid = { ramp: coat, dim: 1 }; parts.pawsMid = { ramp: dark, dim: C.dark ? 1 : 2 }; }
  parts.body = { ramp: coat };
  parts.under = { ramp: belly, join: 'body' };
  parts.legsNear = { ramp: coat };
  parts.pawsNear = { ramp: dark, dim: C.dark ? 0 : 2 };
  layer('body');
  parts.head = { ramp: coat };
  parts.muzzle = { ramp: belly, join: 'head' };
  parts.earNear = { ramp: coat };
  layer('head');
  layer('front');
  const GW = Math.ceil(L * 2.2) + 14, GH = Math.ceil(legH + girth + hr * 2 + neckL + earLen) + 14;
  const fig = createFigure({ size: [GW, GH], outline: o.outline, ownLine: o.ownLine, edge: o.edge, light: o.light ?? [-0.6, -0.8], parts, root: [GW >> 1, GH - 4] });
  const P = fig.part;
  const W = createWalk({ legs: 4, stance: 0.68, halfStride: L * 0.13, lift: Math.max(1, L * 0.07), bob: 1 });
  const zz = o.z ?? Z.ACTOR;
  const S_FIG = liveStyle({ z: zz, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat', mat: o.mat ?? 0 });
  const S_EYE = liveStyle({ z: zz - 0.004, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat', mat: o.mat ?? 0 });
  const ZS = new Float64Array([zz]);
  const lz = rb * 0.6, ezq = hr * 0.5;                      // legs and eyes across the body / face (front views)
  const pose = {
    /** @type {'stand' | 'walk' | 'sit' | 'lie' | 'curl' | 'free'} */ mode: 'stand',
    stride: 0, halfStride: L * 0.13, breath: 0, ear: 0, tail: 0, head: 0, look: 0, blink: 0, turn: 1, dx: 0, sy: 1, yaw: NaN,
    /** mode 'free': foot targets (u, v) x 4 legs, px from each leg's standing foot point (v up) */
    feet: new Float64Array(8),
    /** mode 'free': body pitch, rad (+ = nose up) · px the body rides above its standing height */
    pitch: 0, lift: 0,
  };
  /** @type {QuadJoints} */
  const J = { L, bodyU: 0, bodyV: 0, headU: 0, headV: 0, headR: hr, tailU: 0, tailV: 0, backV: 0, foot: new Float64Array(8) };
  const FR = { turn: 1, dx: 0, sy: 1, yaw: NaN }, A = new Float64Array(2), BB = new Float64Array(4);
  const eye = { x: 0, y: 0, h: 1, on: true }, eyeFar = { x: 0, y: 0, h: 1, on: false };
  const QS = new Float64Array(7);   // body u, v, half length, head u, v, ear twitch, tilt: shared with the helpers
  const legRest = Math.max(1, (bodyV0 - rb * 0.3 - rPaw - 0.2) * 0.54);   // a standing leg's segment length (free mode keeps it)
  let mode = /** @type {string} */ ('stand');
  const smooth = o.smooth === true;
  // a paw seen from the front or the back: wider than the leg, never so wide that a pair meets
  const pawAcross = Math.max(2 * rPaw, Math.min(2 * rPaw + 3, 2 * lz - 1));
  // what the body says about itself for the view checks (readable.js)
  const EY = { want: 2, on: new Uint8Array(2), x: new Int32Array(2), y: new Int32Array(2), w: 1, h: 1 };
  const FACT = new Float64Array([4, 0, 1]);
  fig.rig = {
    legs: thinLegs ? ['legsNear', 'legsFar', 'legsMid'] : ['legsNear', 'legsFar'], feet: thinLegs ? ['pawsNear', 'pawsFar', 'pawsMid'] : ['pawsNear', 'pawsFar'],
    face: ['muzzle'], skin: ['head', 'muzzle'], over: [], pairs: thinLegs ? [['legsNear', 'legsFar']] : [], eyes: EY, v: FACT,
    head: Object.keys(parts).filter((nm) => nm === 'head' || nm === 'muzzle' || nm === 'earNear' || nm === 'earFar' || (extra[nm] && extra[nm].layer === 'head')),
  };

  const LEGS_MID = thinLegs ? P.legsMid : P.legsFar, PAWS_MID = thinLegs ? P.pawsMid : P.pawsFar;

  function build() {
    // `add` in the layer 'back' comes before the limbs and the head are placed, yet what it draws hangs on them: their
    // joints are found first, so J is this pose in every layer (and not, there, the pose of the last build)
    if (o.add) { fig.dry = true; lay(); fig.dry = false; }
    lay();
  }
  function lay() {
    const p = pose;
    mode = p.mode;
    FR.turn = p.turn; FR.dx = p.dx; FR.sy = p.sy; FR.yaw = p.yaw;
    fig.begin(FR);
    const back = fig.front < -0.15;                           // seen from behind: the head goes behind the body
    if (o.add && !fig.dry) o.add(fig, J, 'back');
    // the breath: smooth, the body's radius swells; else its TOP rises in held whole-px steps (the belly stays): on a
    // small body 2 px from out to in, the least that reads at 1×
    const brD = smooth ? 0 : Math.round(p.breath * Math.max(1, girth * 0.04));
    const br = smooth ? p.breath * Math.max(0.5, girth * 0.04) : brD * 0.5;
    let bU = 0, bV = bodyV0, tilt = 0, hU = 0, hV = 0, bob = 0;
    if (mode === 'walk') { W.halfStride = p.halfStride; walkAt(W, p.stride); bob = W.body; }
    else if (mode === 'sit') { bU = -0.12 * L; bV = legH * 0.55 + rb; tilt = 0.55; }
    else if (mode === 'lie') { bV = rb * 0.95; }
    else if (mode === 'curl') { bV = rb * 1.05; }
    else if (mode === 'free') { bob = p.lift; tilt = p.pitch; }
    // the ride in whole px (walk bob, free lift)
    const bobR = Math.round(bob);
    FACT[0] = mode === 'stand' || mode === 'walk' || mode === 'free' ? 4 : 0; FACT[1] = smooth ? Math.abs(bob - bobR) : 0;
    bV += smooth ? bob : bobR;
    const ruB = mode === 'curl' ? L * 0.4 : L * 0.5, rvB = (mode === 'curl' ? rb * 1.15 : rb) + br;
    const cV = bV + brD * 0.5;                                 // the body ellipse's centre: its underside does not breathe
    J.bodyU = bU; J.bodyV = bV; J.backV = cV + rvB;
    // head position
    const hl = smooth ? p.head * 0.22 * L : Math.round(p.head * 0.22 * L);
    if (mode === 'curl') { hU = bU + ruB * 0.72; hV = hr * 0.95; }
    else if (mode === 'lie') { hU = bU + L * 0.5; hV = bV + rb * 0.6 + neckL * 0.7 + hl * 0.5; }
    else if (mode === 'sit') { hU = bU + L * 0.42; hV = bV + rb * 1.6 + neckL + hl; }
    else if (mode === 'free') { const a = L * 0.55 + neckL * 0.35; hU = bU + a * Math.cos(tilt); hV = bV + rb * 0.55 + neckL + hl + a * Math.sin(tilt); }
    else { hU = bU + L * 0.55 + neckL * 0.35; hV = bV + rb * 0.55 + neckL + hl; }
    hU += smooth ? p.look * 0.5 : Math.round(p.look * 0.5);
    J.headU = hU; J.headV = hV;
    // far ear, tail
    fig.z(-hr * 0.6);
    QS[0] = bU; QS[1] = bV; QS[2] = ruB; QS[3] = hU; QS[4] = hV; QS[5] = p.ear; QS[6] = tilt;
    ear(-1, P.earFar);
    fig.z(0);
    if (tailL > 0) {
      const tu = bU - ruB * 0.92 * Math.cos(tilt), tv = bV + rb * 0.25 - ruB * 0.92 * Math.sin(tilt) * 0.6;
      J.tailU = tu; J.tailV = tv;
      if (mode === 'curl') {                                       // wrapped round the front of the body
        fig.capsule(tu, rb * 0.4, bU + ruB * 0.1, tailW * 0.9, tailW, tailW * 0.9, P.tail);
        fig.capsule(bU + ruB * 0.1, tailW * 0.9, bU + ruB * 0.55 + p.tail * 0.6, tailW * 0.9, tailW * 0.9, tailW * 0.7, P.tail);
      } else {
        const a = (mode === 'sit' || mode === 'lie' ? -0.15 : 0.55) + p.tail * 0.35, a2 = a + 0.35 + p.tail * 0.3;
        const mu = tu - Math.cos(a) * tailL * 0.5, mv = tv + Math.sin(a) * tailL * 0.5;
        if (mode === 'sit' || mode === 'lie') fig.capsule(tu, tv, tu - tailL * 0.45, tailW + 0.3, tailW, tailW * 0.8, P.tail);
        else {
          fig.capsule(tu, tv, mu, mv, tailW, tailW * 0.9, P.tail);
          fig.capsule(mu, mv, mu - Math.cos(a2) * tailL * 0.5, mv + Math.sin(a2) * tailL * 0.5, tailW * 0.9, tailW * 0.6, P.tail);
        }
      }
    }
    // far legs: their own material while the view has a far side
    if ((fig.turn < 0 ? -fig.turn : fig.turn) > 0.34) legs(1, P.legsFar, P.pawsFar); else legs(1, LEGS_MID, PAWS_MID);
    // body + underside
    if (back) headShapes(mode);
    fig.z(0); fig.solid((0.95 * rb) / ruB);                             // across the body ≈ its girth
    fig.ellipse(bU, cV, ruB, rvB, P.body, tilt);
    if (mode !== 'curl') fig.ellipse(bU + ruB * 0.15, bV - rvB * 0.55, ruB * 0.6, rvB * 0.4, P.under, tilt);
    if (mode === 'sit' || mode === 'lie') fig.ellipse(bU - ruB * 0.6, Math.max(rb * 0.8, bV - rb * 0.4), rb * 0.9, rb * 0.85, P.body);   // haunch
    fig.solid(0);
    legs(0, P.legsNear, P.pawsNear);
    if (o.add && !fig.dry) o.add(fig, J, 'body');
    if (!back) headShapes(mode);
    if (o.add && !fig.dry) o.add(fig, J, 'head');
    if (fig.dry) return;
    if (o.add) o.add(fig, J, 'front');
    fig.finish();
    const eh = L >= 28 ? 2 : 1;
    fig.z(ezq); fig.at(hU + hr * 0.45, hV + hr * 0.12, A); eye.x = Math.floor(A[0]); eye.y = Math.floor(A[1]); eye.h = eh;
    eye.on = !back && fig.depth(hr * 0.7, ezq) > 0.05 * hr;
    fig.z(-ezq); fig.at(hU + hr * 0.45, hV + hr * 0.12, A); eyeFar.x = Math.floor(A[0]); eyeFar.y = Math.floor(A[1]); eyeFar.h = eh;
    eyeFar.on = !back && fig.front > 0.2 && fig.depth(hr * 0.7, -ezq) > 0.05 * hr && eyeFar.x !== eye.x;
    EY.shut = !!pose.blink; EY.on[0] = eye.on ? 1 : 0; EY.on[1] = eyeFar.on ? 1 : 0; EY.x[0] = eye.x; EY.y[0] = eye.y; EY.x[1] = eyeFar.x; EY.y[1] = eyeFar.y; EY.h = eh;
    fig.z(0);
    // nose: the darkest step at the muzzle tip is drawn by draw()
    const sl = hr * snout;
    fig.at(hU + hr * 0.4 + sl + hr * 0.25, hV - hr * 0.35, A); nose.x = Math.floor(A[0]); nose.y = Math.floor(A[1]); nose.on = !back;
    FM.n = 0;
    if (eye.on) eyeMark(eye); if (eyeFar.on) eyeMark(eyeFar);
    if (snout * hr > 0.3 && nose.on) mark(nose.x, nose.y, 1, 1);
  }
  /** what is drawn over the figure, px from its root */
  const FM = { n: 0, x: new Int16Array(3), y: new Int16Array(3), w: new Uint8Array(3), h: new Uint8Array(3), c: new Int32Array(3).fill(o.outline ?? 0) };
  const nose = { x: 0, y: 0, on: true };

  /** neck, head, muzzle and near ear (before the body when seen from behind); the frame is read from QS (no doubles
   *  cross the call) @param {string} m */
  function headShapes(m) {
    const bU = QS[0], bV = QS[1], ruB = QS[2], hU = QS[3], hV = QS[4];
    fig.z(0);
    if (m !== 'curl') fig.capsule(bU + ruB * 0.7 * (m === 'free' ? Math.cos(QS[6]) : 1), bV + rb * 0.25 + (m === 'free' ? Math.sin(QS[6]) * ruB * 0.7 : 0), hU - hr * 0.2, hV - hr * 0.2, rb * 0.62, hr * 0.7, P.body);
    // from behind the muzzle is drawn BEFORE the head, so the head covers it: the back of a head has no face
    const sl = hr * snout, behind = fig.front < -0.2;
    if (sl > 0.3 && behind) fig.capsule(hU + hr * 0.4, hV - hr * 0.3, hU + hr * 0.4 + sl, hV - hr * 0.45, hr * 0.55, hr * 0.42, P.muzzle);
    fig.solid(0.95);
    fig.ellipse(hU, hV, hr * 1.05, hr * (m === 'curl' ? 0.85 : 1), P.head);
    fig.solid(0);
    if (sl > 0.3 && !behind) fig.capsule(hU + hr * 0.4, hV - hr * 0.3, hU + hr * 0.4 + sl, hV - hr * 0.45, hr * 0.55, hr * 0.42, P.muzzle);
    fig.z(hr * 0.6);
    ear(1, P.earNear);
    fig.z(0);
  }

  /** @param {number} side @param {number} part (the head and the twitch are read from QS: no doubles cross the call) */
  function ear(side, part) {
    if (ears === 'none') return;
    const hU = QS[3], hV = QS[4], tw = QS[5];
    const bu = hU - hr * (side > 0 ? 0.1 : 0.35), bv = hV + hr * 0.7, flick = tw * 0.6;
    if (ears === 'up') fig.capsule(bu, bv, bu - hr * 0.25 - flick * hr * 0.4, bv + earLen, hr * 0.32, hr * 0.12, part);
    else if (ears === 'round') fig.ellipse(bu - hr * 0.1, bv + hr * 0.25, hr * 0.42, hr * 0.38, part);
    else fig.capsule(bu, bv, bu - hr * 0.35, bv - earLen * (0.8 - flick * 0.4), hr * 0.32, hr * 0.26, part);
  }

  /** @param {number} i 0 near, 1 far @param {number} legP @param {number} pawP (the body frame is read from QS) */
  function legs(i, legP, pawP) {
    const m = mode, bU = QS[0], bV = QS[1], ruB = QS[2], af = fig.front < 0 ? -fig.front : fig.front;
    if (m === 'curl') {                                             // paws tucked under the front
      fig.z(i ? -lz : lz);
      fig.capsule(bU + ruB * 0.45, rPaw + 0.2, bU + ruB * 0.75, rPaw + 0.2, rPaw * 1.1, rPaw, pawP);
      stood(i, bU + ruB * 0.75, 0); stood(2 + i, bU, 0);
      return;
    }
    // leg roots: front at the chest, rear at the rump; each leg has a near and a far copy
    for (let k = 0; k < 2; k++) {                                   // k 0 front, 1 rear
      const leg = k * 2 + i;                                        // the walk's gait table: one phase per leg
      const front = k === 0, z = (i ? -lz : lz) + (front ? 0.5 : -0.5);
      fig.z(z);
      let ru = front ? bU + ruB * 0.55 : bU - ruB * 0.55, rv = bV - rb * 0.3;
      let fu = ru, fv = rPaw + 0.2;
      if (m === 'free') {
        // the roots turn with the body; each foot goes where the pose says, on legs of the standing length
        const ft = pose.feet, ct = Math.cos(QS[6]), sn = Math.sin(QS[6]), d = (front ? 1 : -1) * ruB * 0.55;
        fu += ft[leg * 2] + (i ? -0.5 : 0.5); fv += ft[leg * 2 + 1];
        ru = bU + d * ct; rv = bV - rb * 0.3 + d * sn;
        fig.limb(ru, rv, fu, fv, legRest, legRest, front ? 1 : -1, rLeg * (front ? 1 : 1.25), rLeg * 0.8, rLeg * 0.7, legP);
        paw(fig.joint.eu, fig.joint.ev, pawP, af); stood(leg, fig.joint.eu, fig.joint.ev - rPaw - 0.2);
        continue;
      }
      if (m === 'walk') { fu += W.u[leg] + (i ? -0.5 : 0.5); fv += W.v[leg]; }
      else if (m === 'stand') fu += (i ? -0.04 : 0.04) * L * (front ? 1 : -1);
      if (m === 'sit') {
        if (front) { ru = bU + ruB * 0.35; rv = bV; fu = ru + L * 0.06; }
        else { fig.capsule(bU - ruB * 0.35, rPaw + 0.2, bU - ruB * 0.05, rPaw + 0.2, rPaw * 1.1, rPaw, pawP); stood(leg, bU - ruB * 0.05, 0); continue; }
      } else if (m === 'lie') {
        if (front) { fig.capsule(bU + ruB * 0.5, rLeg, bU + ruB * 1.05 + (i ? -1 : 0), rPaw, rLeg, rPaw, legP); fig.capsule(bU + ruB * 1.0 + (i ? -1 : 0), rPaw, bU + ruB * 1.15 + (i ? -1 : 0), rPaw, rPaw, rPaw, pawP); }
        stood(leg, front ? bU + ruB * 1.15 : bU - ruB * 0.4, 0);
        continue;
      }
      const lh = Math.max(1, (rv - fv) * 0.54);
      fig.limb(ru, rv, fu, fv, lh, lh, front ? 1 : -1, rLeg * (front ? 1 : 1.25), rLeg * 0.8, rLeg * 0.7, legP);
      paw(fig.joint.eu, fig.joint.ev, pawP, af); stood(leg, fig.joint.eu, fig.joint.ev - rPaw - 0.2);
    }
  }
  /** a foot is there: u, and px over the ground */
  function stood(/** @type {number} */ leg, /** @type {number} */ u, /** @type {number} */ v) { J.foot[leg * 2] = u; J.foot[leg * 2 + 1] = v; }

  /** a paw at a leg's tip; toward the front and the back it is a mass across, not a leg-wide dot
   *  @param {number} eu @param {number} ev @param {number} pawP @param {number} af |fig.front| */
  function paw(eu, ev, pawP, af) {
    fig.capsule(eu, ev, eu + rPaw * 0.8, ev - 0.2, rPaw, rPaw, pawP);
    if (af > 0.75) { fig.solid(pawAcross / (2.8 * rPaw)); fig.ellipse(eu + rPaw * 0.4, ev - 0.1, rPaw * 1.4, rPaw, pawP); fig.solid(0); }
  }

  /** @param {number} x @param {number} y @param {number} w @param {number} h */
  function mark(x, y, w, h) { const k = FM.n++; FM.x[k] = x; FM.y[k] = y; FM.w[k] = w; FM.h[k] = h; }
  /** @param {{ x: number, y: number, h: number }} e */
  function eyeMark(e) { if (!pose.blink && mode !== 'curl') mark(e.x, e.y, 1, e.h); else mark(e.x - 1, e.y + e.h - 1, 2, 1); }

  /**
   * @param {any} r @param {number} x @param {number} y @param {number} [z] depth for this call (default the `z` option)
   * @param {string} [name] the actor box this call reports (default the `name` option): one name per sheet cell
   */
  function draw(r, x, y, z, name) {
    const rx = Math.round(x), ry = Math.round(y), b = r.batch, zn = z === undefined ? zz : z;
    if (zn !== ZS[0]) { ZS[0] = zn; S_FIG.z = zn; S_EYE.z = zn - 0.004; }
    b.style(S_FIG); fig.draw(b, rx, ry);
    b.style(S_EYE);
    for (let k = 0; k < FM.n; k++) b.rect(rx + FM.x[k], ry + FM.y[k], FM.w[k], FM.h[k], FM.c[k]);
    if (o.shadow !== false && r.fx) bodyShadow(r, fig, rx, ry, zn + 0.004, o.shadow, L * 1.05);
    const nm = name ?? o.name;
    if (nm) actorBoxFrom(nm, fig, rx, ry, r.time ?? 0);
  }
  const at = (/** @type {number} */ u, /** @type {number} */ v, /** @type {Float64Array | number[]} */ out) => fig.at(u, v, out);
  const bounds = (/** @type {number} */ x, /** @type {number} */ y) => fig.bounds(Math.round(x), Math.round(y), BB);
  return { pose, J, fig, part: P, build, draw, at, bounds, eye, eyeFar, L, colors: [...fig.colors.slice(1), ...(o.outline ? [o.outline] : [])], sole: 2 * rPaw, /** half the distance between the feet of a pair, px */ apart: lz,
    /** px one stride of all its legs carries it */ pace: () => (2 * pose.halfStride) / 0.68, nose, faceMarks: FM, styles: { fig: S_FIG, eye: S_EYE } };
}

/** what 'small' does by name */
export const ACTS = 'stand walk trot sit lie sleep bow bark sniff scratch shake pant'.split(' ');
const SIZES = ['legs', 'legW', 'girth', 'headSize', 'neck', 'snout', 'earLen', 'tailLen', 'tailW'];

/**
 * A row of 'small', checked once: a size that is no number, or a negative one, would make a body of no px, or (an endless tail) never come back.
 * @param {Asked} q
 */
function check(q) {
  const coat = q.colors.coat;
  if (!coat || typeof coat !== 'object' || !(coat.length >= 1 && coat.length <= 12)) throw new Error("onFour, drawn: 'small': colors.coat is missing: 1 to 12 colours, dark to light (4 to 6 read best)");
  for (const k of SIZES) {
    const v = q.row[k];
    if (v !== undefined && v !== null && !(typeof v === 'number' && v >= 0 && Number.isFinite(v))) throw new Error(`onFour, drawn: 'small': \`${k}\` must be a finite number, 0 or more; got ${typeof v === 'number' ? v : typeof v}`);
  }
}
/** The small one, with its acts (the header). @param {Asked} q */
export function rigSmall(q) {
  check(q);
  const C = q.colors, o = /** @type {any} */ (styled({ ...q.row, ...q, ground: q.legsOn, groundLine: q.legsLine }, C.coat)), L = trunkOf(q, 22, 0.36, 0.4, 0.9), coat = C.coat, nC = coat.length, mid = nC <= 4 ? 1 : 2;
  const legH = (o.legs ?? 0.36) * L, rb = ((o.girth ?? 0.4) * L) / 2, hr = (o.headSize ?? 0.2) * L;
  const neckL = (o.neck ?? 0.14) * L, ml = (o.snout ?? 0.75) * hr, ears = o.ears ?? 'hang';
  const earLen = (o.earLen ?? 1) * hr * (ears === 'crop' ? 0.45 : 1);
  const rLeg = Math.max(1.3, (o.legW ?? 0.075) * L), rPaw = rLeg + 0.15;
  const tailL = (o.tailLen ?? 0.4) * L, rTail = Math.max(1.45, (o.tailW ?? 0.07) * L);
  const rc = rb * 1.08, rr = rb * 0.88, bodyV0 = legH + rb * 0.8, lz = rb * 0.55;
  const tongueC = C.tongue ?? 0xe07a86, mouthC = C.mouth ?? 0xb8404e, noseC = C.nose ?? o.outline;
  /** @type {Record<string, import('./figure.js').FigurePart>} */ const parts = {};
  const extra = o.parts ?? {};
  const layer = (/** @type {Layer} */ name) => { for (const k in extra) if ((extra[k].layer ?? 'front') === name) parts[k] = extra[k]; };
  layer('back');
  parts.earFar = { ramp: C.ear ?? coat, dim: C.ear ? 1 : 2 };
  parts.tail = { ramp: coat };
  parts.legsFar = { ramp: coat, dim: 2 };
  parts.pawsFar = { ramp: C.dark ?? coat, dim: C.dark ? 2 : 3 };
  parts.body = { ramp: coat };
  parts.under = C.pale ? { ramp: C.pale, join: 'body' } : { ramp: coat, join: 'body', base: Math.min(nC - 1, mid + 1) };
  parts.legsNear = { ramp: coat };
  parts.pawsNear = { ramp: C.dark ?? coat, dim: C.dark ? 0 : 1 };
  layer('body');
  parts.head = { ramp: coat };
  parts.muzzle = { ramp: C.muzzle ?? coat, join: 'head' };
  parts.jaw = { ramp: C.muzzle ?? coat, join: 'head' };
  parts.earNear = { ramp: C.ear ?? coat, dim: C.ear ? 0 : 1 };
  layer('head');
  layer('front');
  const apart = typeof o.ground === 'number';
  if (apart) parts.line = { ramp: [o.outline], flat: true };
  const GW = Math.ceil(L * 2.5) + 18, GH = Math.ceil(legH + rb * 2 + hr * 2.4 + neckL + earLen) + 14;
  const fig = createFigure({ size: [GW, GH], outline: o.outline, ownLine: o.ownLine, edge: o.edge, light: o.light ?? [-0.6, -0.8], parts, root: [GW >> 1, GH - 4] });
  const P = fig.part;
  const zz = o.z ?? Z.ACTOR;
  const S_FIG = liveStyle({ z: zz, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat', mat: o.mat ?? 0 });
  const S_EYE = liveStyle({ z: zz - 0.004, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat', mat: o.mat ?? 0 });
  const ZS = new Float64Array([zz]);
  const pose = {
    /** @type {string} */ mode: 'stand',
    stride: 0, x: NaN, head: 0, look: 0, jaw: 0, tongue: 0, kick: 0, ear: 0, tail: 0, wag: 0, shake: 0, paw: 0, breath: 0, blink: 0,
    turn: 1, dx: 0, sy: 1, yaw: NaN,
  };
  /** @type {QuadJoints} */
  const J = { L, bodyU: 0, bodyV: 0, headU: 0, headV: 0, headR: hr, tailU: 0, tailV: 0, backV: 0, foot: new Float64Array(8) };
  const FR = { turn: 1, dx: 0, sy: 1, yaw: NaN }, A = new Float64Array(2), BB = new Float64Array(4);
  // the frame the helpers share (no doubles cross a call): rump u, v · chest u, v · head u, v, cos, sin, side · breath
  const QS = new Float64Array(12), HQ = new Float64Array(2), FT = new Float64Array(8);
  const MK = { n: 0, x: new Int16Array(8), y: new Int16Array(8), w: new Uint8Array(8), h: new Uint8Array(8), c: new Int32Array(8) };
  const eye = { x: 0, y: 0, h: 1, on: true }, eyeFar = { x: 0, y: 0, h: 1, on: false };
  const EY = { want: 1, on: new Uint8Array(2), x: new Int32Array(2), y: new Int32Array(2), w: 1, h: 1 };
  const FACT = new Float64Array([4, 0, 1]);
  fig.rig = {
    legs: ['legsNear', 'legsFar'], feet: ['pawsNear', 'pawsFar'], face: ['muzzle', 'jaw'], skin: ['head', 'muzzle'], over: [], pairs: [['legsNear', 'legsFar']], eyes: EY, v: FACT,
    head: Object.keys(parts).filter((nm) => nm === 'head' || nm === 'muzzle' || nm === 'jaw' || nm === 'earNear' || nm === 'earFar' || (extra[nm] && extra[nm].layer === 'head')),
  };
  // the line of the legs against the ground (option `ground`)
  const AP = new Uint8Array(33), ORDER = new Uint8Array(fig.colors.length - 1);
  for (let k = 0; k < ORDER.length; k++) ORDER[k] = k + 1;
  const lineKey = apart ? fig.info.key0[P.line] : 0;
  if (apart) { AP[P.legsNear] = AP[P.legsFar] = AP[P.pawsNear] = AP[P.pawsFar] = 1; for (const k in extra) if (extra[k].apart) AP[P[k]] = 1; }
  /** the tone the legs are seen on now (only with the `ground` option); a `line` that is not a finite number is no line
   *  named, a `c` that is not a number changes nothing (as with the people's setGround)
   *  @param {number} c @param {number} [line] the line to use (default lineAgainst) */
  const setGround = (c, line) => {
    if (!apart) return;
    if (Number.isFinite(line)) fig.colors[lineKey] = /** @type {number} */ (line);
    else if (typeof c === 'number') fig.colors[lineKey] = lineAgainst(c, o.outline, coat[nC - 1]);
  };
  if (apart) setGround(/** @type {number} */ (o.ground), o.groundLine);
  // gaits: phase offset per leg (front near, front far, rear near, rear far), stance share, px per cycle, lift
  const WALK = [0.25, 0.75, 0, 0.5], TROT = [0, 0.5, 0.5, 0];
  const cycleWalk = Math.max(6, Math.round(L * 0.6)), cycleTrot = Math.max(8, Math.round(L * 0.8));
  const seed = o.seed ?? 0;
  let mode = /** @type {string} */ ('stand');

  /** head space → rest space, into HQ (a forward, b up of the head; the head's turn and side are in QS) */
  const loc = (/** @type {number} */ a, /** @type {number} */ b) => { HQ[0] = QS[4] + QS[8] * (a * QS[6] - b * QS[7]); HQ[1] = QS[5] + a * QS[7] + b * QS[6]; };
  /** @param {number} x @param {number} y @param {number} w @param {number} h @param {number} c */
  const mark = (x, y, w, h, c) => { const k = MK.n; if (k >= 8) return; MK.x[k] = x; MK.y[k] = y; MK.w[k] = w; MK.h[k] = h; MK.c[k] = c; MK.n = k + 1; };

  /** foot targets of a gait into FT (u, v per leg, from each leg's standing foot point); returns the body's bob
   *  @param {ReadonlyArray<number>} off @param {number} st @param {number} cyc @param {number} lift */
  function gait(off, st, cyc, lift) {
    const p = pose, sg = p.turn < 0 ? -1 : 1, planted = p.x === p.x;
    const X = planted ? Math.round(p.x) : 0, T = planted ? p.x * sg : p.stride * cyc, a = st * cyc * 0.5;
    for (let leg = 0; leg < 4; leg++) {
      const q = T / cyc + off[leg], n = Math.floor(q), f = q - n;
      // touchdown of stance n in world px (whole px while planted), and of the next one
      const w0 = sg * ((n - off[leg]) * cyc + a), w1 = w0 + sg * cyc;
      const n0 = planted ? Math.round(w0) : w0, n1 = planted ? Math.round(w1) : w1, root = planted ? X : sg * T;
      if (f < st) { FT[leg * 2] = sg * (n0 - root); FT[leg * 2 + 1] = 0; }
      else {
        // the paw leaves the ground before it travels and stops before it lands: no slide on the ground row
        const g = (f - st) / (1 - st), h = g < 0.16 ? 0 : g > 0.84 ? 1 : (g - 0.16) / 0.68, e = h * h * (3 - 2 * h);
        FT[leg * 2] = sg * (n0 + (n1 - n0) * e - root); FT[leg * 2 + 1] = Math.max(0.9, lift) * Math.sqrt(Math.sin(Math.PI * g));
      }
    }
    return T / cyc;
  }

  function build() {
    // `add` in the layer 'back' comes before the limbs and the head are placed, yet what it draws hangs on them: their
    // joints are found first, so J is this pose in every layer (and not, there, the pose of the last build)
    if (o.add) { fig.dry = true; lay(); fig.dry = false; }
    lay();
  }
  function lay() {
    const p = pose;
    mode = p.mode;
    FR.turn = p.turn; FR.dx = p.dx; FR.sy = p.sy; FR.yaw = p.yaw;
    fig.begin(FR);
    MK.n = 0;
    const back = fig.front < -0.15, m = mode;
    if (o.add && !fig.dry) o.add(fig, J, 'back');
    const br = p.breath * Math.max(0.8, rb * 0.2), sh = p.shake;
    // the frame of the pose: rump and chest centres, the head's place and pitch
    let ru = -L * 0.5 + rr, rv = bodyV0 + (rc - rr), cu = L * 0.5 - rc, cv = bodyV0, bob = 0, hp = 0, hu = 0, hv = 0, side = 1;
    let aN = 0.8 + p.head * (p.head < 0 ? 1.65 : 0.35), reach = rc * 0.55 + neckL + hr * 0.55;
    FT.fill(0);
    if (m === 'walk') gait(WALK, 0.64, cycleWalk, Math.max(1.6, L * 0.08));
    else if (m === 'trot') { const ph = gait(TROT, 0.5, cycleTrot, Math.max(2.2, L * 0.12)); bob = Math.round((0.5 - 0.5 * Math.cos(4 * Math.PI * ph)) * Math.max(1, L * 0.05)); }
    else if (m === 'sit' || m === 'scratch') {
      const a = m === 'sit' ? 0.98 : 0.86, len = (L - rc - rr) * 0.74;
      ru = -L * 0.24; rv = rr + 0.3; cu = ru + Math.cos(a) * len; cv = rv + Math.sin(a) * len;
      aN = (m === 'sit' ? 1.15 : 1.7) + p.head * 0.3; reach = (rc * 0.45 + neckL + hr * 0.5) * (m === 'sit' ? 1 : 0.8);
    } else if (m === 'lie') {
      rv = rr * 0.95; cu = L * 0.5 - rc - L * 0.1; cv = rc * 0.95;
    } else if (m === 'curl') {
      ru = -L * 0.1; rv = rb * 1.3; cu = ru; cv = rv;
    } else if (m === 'bow') {
      ru += L * 0.07; cu -= L * 0.03; cv = rc + 1.4; aN = 0.5 + p.head * 0.3; reach = rc * 0.5 + neckL + hr * 0.5;
    }
    rv += bob; cv += bob + (m === 'stand' ? Math.round(p.kick) : 0);
    FACT[0] = m === 'stand' || m === 'walk' || m === 'trot' ? 4 : m === 'bow' ? 2 : 0;
    // the head
    if (m === 'lie') {
      const k = p.head > 0 ? p.head : 0;
      hu = cu + rc * 0.95 + hr * 0.75 - k * hr * 0.8 + Math.round(p.look * 0.5); hv = rLeg * 1.7 + hr * 0.92 + k * (rc * 0.8 + neckL + hr * 0.3);
      hp = -0.1 + k * 0.15 + p.jaw * 0.2;
    } else if (m === 'curl') {
      hu = ru + L * 0.3 + hr * 0.45; hv = hr * 0.95 + rTail * 0.8; hp = -0.22;
    } else {
      hu = cu + Math.cos(aN) * reach + Math.round(p.look * 0.5) + (m === 'stand' ? p.kick * 0.5 : 0); hv = cv + Math.sin(aN) * reach;
      hp = (p.head < 0 ? p.head * 0.6 : p.head * 0.25) + p.jaw * 0.3 + (m === 'bow' ? 0.3 : m === 'scratch' ? 0.45 : 0);
      { const tip = hv + Math.sin(hp) * (hr * 0.45 + ml) - hr * 0.3; if (tip < hr * 0.7) hv += hr * 0.7 - tip; }
      if (m === 'scratch') hv -= hr * 0.25;
    }
    hu += Math.round(sh * 1.2);
    J.bodyU = (ru + cu) * 0.5; J.bodyV = (rv + cv) * 0.5; J.headU = hu; J.headV = hv; J.backV = Math.max(rv + rr, cv + rc) + br;
    QS[0] = ru; QS[1] = rv; QS[2] = cu; QS[3] = cv; QS[4] = hu; QS[5] = hv; QS[6] = Math.cos(hp); QS[7] = Math.sin(hp); QS[8] = side; QS[9] = br;
    // far ear, tail, far legs
    fig.z(-hr * 0.6); ear(-1, P.earFar); fig.z(0);
    if (tailL > 0) tail();
    legs(1, P.legsFar, P.pawsFar);
    if (back) headShapes();
    // body: rump → chest, the chest deeper; lighter chest and belly; the breath swells the back
    fig.z(0);
    if (m === 'curl') {
      fig.solid(0.9);
      fig.ellipse(ru, rv + br * 0.5, L * 0.33 + br * 0.3, rb * 1.3 + br * 0.5, P.body);
      fig.ellipse(ru - L * 0.2, rr * 0.95, rr * 1.2, rr * 0.95, P.body);                         // the haunch, folded under
      fig.ellipse(ru + L * 0.2, rb * 0.8, rb * 0.8, rb * 0.75, P.under);                         // the chest, turned in
      fig.solid(0);
    } else {
      const tw = sh * 0.5;
      fig.capsule(ru, rv + br * 0.3 - tw, cu, cv + br * 0.4 + tw, rr + br * 0.35, rc + br * 0.6, P.body);
      fig.capsule(ru + rr * 0.3, rv - rr * 0.62, cu + rc * 0.3, cv - rc * 0.42, rr * 0.36, rc * 0.6, P.under);
      if (m === 'sit' || m === 'scratch') fig.capsule(cu + rc * 0.35, cv - rc * 0.2, cu + rc * 0.3, cv + rc * 0.5, rc * 0.55, rc * 0.45, P.under);   // the chest, facing us
      if (m === 'sit' || m === 'lie' || m === 'scratch') { fig.solid(0.9); fig.ellipse(ru + rr * 0.45, rr * 1.0 + 0.2, rr * 1.3, rr * 1.0, P.body); fig.solid(0); }   // haunch
    }
    legs(0, P.legsNear, P.pawsNear);
    if (o.add && !fig.dry) o.add(fig, J, 'body');
    if (!back) headShapes();
    if (o.add && !fig.dry) o.add(fig, J, 'head');
    if (fig.dry) return;
    if (o.add) o.add(fig, J, 'front');
    fig.finish();
    if (apart) apartLine(fig, AP, lineKey, ORDER);
    // marks drawn over the figure: eye, nose, the open mouth, the tongue (root-relative px)
    const fx = fig.facing * side, big = L >= 26 ? 1 : 0;
    loc(hr * 0.32, hr * 0.12); fig.at(HQ[0], HQ[1], A); eye.x = Math.floor(A[0]); eye.y = Math.floor(A[1]); eye.h = 1 + big;
    eye.on = !back; eyeFar.on = false;
    EY.shut = !!pose.blink; EY.on[0] = eye.on ? 1 : 0; EY.on[1] = 0; EY.x[0] = eye.x; EY.y[0] = eye.y; EY.h = eye.h;
    if (!back) {
      if (p.blink || m === 'curl') mark(eye.x - (fx > 0 ? 1 : 0), eye.y + eye.h - 1, 2, 1, o.outline); else mark(eye.x, eye.y, 1, eye.h, o.outline);
      // the nose: the muzzle's tip, one px in from the line, so the blunt end reads as a dark nose
      loc(hr * 0.55 + ml + hr * 0.47 - 1.4, -hr * 0.36 + hr * 0.47 - 1.3 + p.jaw * hr * 0.3); fig.at(HQ[0], HQ[1], A);
      mark(Math.floor(A[0]) - (big && fx > 0 ? 1 : 0), Math.floor(A[1]), 1 + big, 1 + big, noseC);
      if (p.jaw > 0.3) {                                             // the open mouth between muzzle and jaw
        loc(hr * 0.55 + ml * 0.5, -hr * 0.8 - p.jaw * hr * 0.1); fig.at(HQ[0], HQ[1], A);
        mark(Math.floor(A[0]) - (fx > 0 ? 0 : 1), Math.floor(A[1]), 2, 1 + (p.jaw > 0.7 ? 1 : 0), mouthC);
      }
      if (p.tongue > 0) {                                            // the tongue hangs from the front of the jaw
        loc(hr * 0.55 + ml * 0.6, -hr * 0.9 - p.jaw * hr * 0.45); fig.at(HQ[0], HQ[1], A);
        mark(Math.floor(A[0]) - (fx > 0 ? 0 : 1), Math.floor(A[1]), 2, Math.max(2, Math.round(1 + p.tongue * (1 + hr * 0.45))), tongueC);
      }
    }
    fig.z(0);
  }

  /** neck, head, muzzle, jaw and the near ear */
  function headShapes() {
    const p = pose, m = mode, cu = QS[2], cv = QS[3], hu = QS[4], hv = QS[5];
    fig.z(0);
    if (m !== 'curl') fig.capsule(cu + rc * 0.2, cv + rc * 0.15, hu - QS[6] * hr * 0.2, hv - hr * 0.25, rc * 0.72, hr * 0.78, P.body);
    if (m !== 'curl' && m !== 'lie') { fig.capsule(cu + rc * 0.55, cv - rc * 0.1, hu + hr * 0.1, hv - hr * 0.7, rc * 0.4, hr * 0.4, P.under); }   // the throat
    const behind = fig.front < -0.2, jw = p.jaw;
    if (!behind) fig.solid(0.95);
    fig.ellipse(hu, hv, hr * 1.02, hr * 0.94, P.head, QS[7] * QS[8]);
    fig.solid(0);
    if (ml > 0.3) {
      if (jw > 0.05) {                                               // the lower jaw swings down from its hinge
        const ja = -jw * 0.75, cj = Math.cos(ja), sj = Math.sin(ja), a0 = hr * 0.3, b0 = -hr * 0.62, a1 = hr * 0.6 + ml * 0.85;
        loc(a0, b0); const j0u = HQ[0], j0v = HQ[1];
        loc(a0 + (a1 - a0) * cj, b0 + (a1 - a0) * sj - hr * 0.12);
        fig.capsule(j0u, j0v, HQ[0], HQ[1], Math.max(0.9, hr * 0.3), Math.max(0.8, hr * 0.24), P.jaw);
      }
      loc(hr * 0.55, -hr * 0.34 + jw * hr * 0.1); const m0u = HQ[0], m0v = HQ[1];
      loc(hr * 0.55 + ml, -hr * 0.36 + jw * hr * 0.3);
      fig.capsule(m0u, m0v, HQ[0], HQ[1], hr * 0.5, hr * (jw > 0.05 ? 0.4 : 0.47), P.muzzle);
    }
    fig.z(hr * 0.6); ear(1, P.earNear); fig.z(0);
  }

  /** @param {number} sd 1 near, −1 far @param {number} part */
  function ear(sd, part) {
    const p = pose, sw = p.ear * 0.8 + p.shake * sd * 1.1, far = sd < 0 ? hr * 0.42 : 0;
    if (ears === 'hang') {
      // hangs from the top of the skull by its own weight (world down), swings with ear and shake
      loc(-hr * 0.55 + far, hr * 0.5); const u0 = HQ[0], v0 = HQ[1], a = sw * 1.25;
      fig.capsule(u0, v0, u0 - QS[8] * (hr * 0.15 + Math.sin(a) * earLen), v0 - Math.cos(a) * earLen * 1.05, hr * 0.42, hr * 0.34, part);
    } else {
      // pricked / cropped: up from the back of the skull; ear −1 lays it back
      loc(-hr * 0.42 + far, hr * 0.6); const u0 = HQ[0], v0 = HQ[1], a = 1.85 - sw * 0.9;
      loc(-hr * 0.42 + far + Math.cos(a) * earLen, hr * 0.6 + Math.sin(a) * earLen);
      fig.capsule(u0, v0, HQ[0], HQ[1], hr * 0.44, ears === 'crop' ? hr * 0.3 : hr * 0.14, part);
    }
  }

  function tail() {
    const p = pose, m = mode, ru = QS[0], rv = QS[1], sh = p.shake;
    if (m === 'curl') {                                              // wrapped forward along the ground to the nose
      J.tailU = ru - L * 0.3; J.tailV = rTail;
      return;
    }
    if (m === 'sit' || m === 'lie' || m === 'scratch') {            // on the ground behind; a wag lifts the tip
      const tu = ru - rr * 0.75, w = p.wag + sh;
      J.tailU = tu; J.tailV = rTail + 0.2;
      fig.capsule(tu, rTail + 0.4, tu - tailL * 0.5, rTail + 0.2, rTail, rTail, P.tail);
      fig.capsule(tu - tailL * 0.5, rTail + 0.2, tu - tailL * (0.95 - (w < 0 ? -w : w) * 0.12), rTail + 0.2 + (w > 0 ? w : -w * 0.4) * tailL * 0.42 + p.tail * 1.5, rTail, rTail * 0.85, P.tail);
      return;
    }
    // carried: −1 hangs, 0 level and a little up, 1 high; the tip curls up and wags
    const tu = ru - rr * 0.7, tv = rv + rr * 0.45, t = p.tail + (m === 'bow' ? 0.8 : 0);
    const a = 0.3 + (t < 0 ? t * 1.5 : t * 0.75) + p.wag * 0.3 + sh * 0.5, a2 = a + 0.55 + p.wag * 0.75 + sh * 0.6;
    const mu = tu - Math.cos(a) * tailL * 0.52, mv = tv + Math.sin(a) * tailL * 0.52;
    J.tailU = tu; J.tailV = tv;
    fig.capsule(tu, tv, mu, mv, rTail * 1.1, rTail, P.tail);
    fig.capsule(mu, mv, mu - Math.cos(a2) * tailL * 0.5, mv + Math.sin(a2) * tailL * 0.5, rTail, rTail * 0.85, P.tail);
  }

  /** one leg from its root to a foot on the ground, the paw drawn AT the foot
   *  @param {number} u0 @param {number} v0 @param {number} fu @param {number} fv @param {number} bend @param {number} r0 @param {number} legP @param {number} pawP */
  function leg(u0, v0, fu, fv, bend, r0, legP, pawP) {
    const d = Math.hypot(fu - u0, fv - v0), l = Math.max((v0 - rPaw) * 0.53, d * 0.502);
    fig.limb(u0, v0, fu, fv, l, l, bend, r0, rLeg, rLeg, legP);
    fig.capsule(fu - 0.2, fv, fu + rPaw * 0.75, fv - 0.1, rPaw, rPaw * 0.95, pawP);
  }

  /** @param {number} i 0 near, 1 far @param {number} legP @param {number} pawP */
  function legs(i, legP, pawP) {
    const p = pose, m = mode, ru = QS[0], rv = QS[1], cu = QS[2], cv = QS[3], off = i ? -Math.max(1.5, L * 0.08) : 0.5, gv = rPaw + 0.2;
    fig.z(i ? -lz : lz);
    if (m === 'curl') {
      // the tail comes round the front along the ground, under the chin and past the nose; a wag lifts its tip
      if (!i && tailL > 0) {
        const e = QS[4] + hr * 0.5 + ml + rTail;
        fig.z(lz + 1);
        fig.capsule(ru - L * 0.12, rTail + 0.1, e - rTail, rTail + 0.1, rTail, rTail, P.tail);
        fig.capsule(e - rTail, rTail + 0.1, e + (p.wag > 0 ? -p.wag : 0), rTail + 0.1 + (p.wag > 0 ? p.wag * 2.5 : 0), rTail, rTail * 0.85, P.tail);
      }
      return;
    }
    if (m === 'lie') {
      // forelegs stretched forward along the ground (the head rests on them), a hind paw beside the haunch
      fig.capsule(cu + rc * 0.2 + off, rLeg + 0.2, cu + rc + L * 0.2 + off, rLeg, rLeg, rLeg, legP);
      fig.capsule(cu + rc + L * 0.2 + off, rPaw, cu + rc + L * 0.27 + off, rPaw, rPaw, rPaw, pawP);
      if (!i) fig.capsule(ru + rr * 1.3, rPaw, ru + rr * 1.3 + L * 0.14, rPaw, rPaw, rPaw, pawP);
      stood(i, cu + rc + L * 0.27 + off, 0); stood(2 + i, ru + rr * 1.3 + L * 0.14, 0);
      return;
    }
    if (m === 'sit' || m === 'scratch') {
      // forelegs straight down from the chest; the hind leg folded: its paw shows in front of the haunch
      leg(cu + rc * 0.35 + off * 0.6, cv - rc * 0.3, cu + rc * 0.45 + off, gv, 1, rLeg * 1.2, legP, pawP);
      if (m === 'scratch' && !i) {
        // the near hind leg comes up behind the ear and strokes
        const hu = QS[4], hv = QS[5], s = Math.sin(TAU * p.paw);
        const tu = hu - hr * 1.45 + s * hr * 0.2, tv = hv - hr * 0.1 + s * hr * 0.6, u0 = ru + rr * 0.5, v0 = rr * 1.5;
        const d = Math.hypot(tu - u0, tv - v0), l = Math.max(legH * 0.45, d * 0.56);
        fig.limb(u0, v0, tu, tv, l, l, -1, rLeg * 1.3, rLeg, rLeg, legP);
        fig.capsule(tu, tv, tu + rPaw * 0.8, tv + rPaw * 0.5, rPaw, rPaw, pawP);
      } else fig.capsule(ru + rr * 1.1, rPaw, ru + rr * 1.1 + L * 0.16 + (i ? -1 : 0), rPaw, rPaw, rPaw, pawP);
      stood(i, cu + rc * 0.45 + off, 0); stood(2 + i, ru + rr * 1.1 + L * 0.16, 0);
      return;
    }
    const rearU = ru - rr * 0.2, rearV = rv - rr * 0.25;
    if (m === 'bow') {
      // forelegs on the ground to the elbow, the rump up on standing hind legs
      fig.capsule(cu + off, rLeg + 0.2, cu + rc + L * 0.22 + off, rLeg, rLeg * 1.1, rLeg, legP);
      fig.capsule(cu + rc + L * 0.22 + off, rPaw, cu + rc + L * 0.29 + off, rPaw, rPaw, rPaw, pawP);
      leg(rearU, rearV, rearU - rr * 0.2 + off, gv, -1, rLeg * 1.5, legP, pawP);
      stood(i, cu + rc + L * 0.29 + off, 0); stood(2 + i, rearU - rr * 0.2 + off, 0);
      return;
    }
    // stand, walk, trot: a foot is home under its root, the far pair a px behind
    const k = m === 'stand' && p.kick > 0 ? Math.round(p.kick) : 0;
    leg(cu + rc * 0.1, cv - rc * 0.3, cu + rc * 0.1 + off + FT[i * 2], gv + FT[i * 2 + 1] + k, 1, rLeg * 1.15, legP, pawP);
    leg(rearU, rearV, rearU - rr * 0.25 + off + FT[4 + i * 2], gv + FT[5 + i * 2], -1, rLeg * 1.55, legP, pawP);
    stood(i, cu + rc * 0.1 + off + FT[i * 2], FT[i * 2 + 1] + k); stood(2 + i, rearU - rr * 0.25 + off + FT[4 + i * 2], FT[5 + i * 2]);
  }
  /** a foot is there: u, and px over the ground */
  function stood(/** @type {number} */ k, /** @type {number} */ u, /** @type {number} */ v) { J.foot[k * 2] = u; J.foot[k * 2 + 1] = v; }

  /** 0..1 pulse that comes once every `every` s for `len` s (the idle life's clock) */
  const pulse = (/** @type {number} */ t, /** @type {number} */ every, /** @type {number} */ len, /** @type {number} */ ph) => {
    const q = t / every + ph + seed * 0.37, f = (q - Math.floor(q)) * every;
    return f < len ? Math.sin((Math.PI * f) / len) : 0;
  };

  /**
   * Pose a named action at time t (seconds; a pure function of t): the stance, the action and the idle life (breath,
   * blinks, ear flicks, the tail). It writes every pose field but x, turn, yaw, dx and sy. A name that is not one of
   * the twelve throws (a misspelt action would otherwise stand there quietly).
   * @param {string} name @param {number} t @param {boolean} [still] true: no idle life (the pose holds)
   */
  function act(name, t, still) {
    const p = pose, s1 = Math.sin(TAU * t); wordOf("onFour, drawn: 'small': set", name, ACTS);
    p.mode = 'stand'; p.head = 0; p.look = 0; p.jaw = 0; p.tongue = 0; p.kick = 0; p.ear = 0; p.tail = 0; p.wag = 0; p.shake = 0; p.paw = 0; p.blink = 0; p.breath = 0;
    let breathT = 2.6, life = 1;
    if (name === 'walk') { p.mode = 'walk'; p.stride = t * 1.5 - Math.floor(t * 1.5); p.head = -0.12; p.wag = 0.4 * Math.sin(TAU * t * 1.5); }
    else if (name === 'trot') { p.mode = 'trot'; p.stride = t * 2.4 - Math.floor(t * 2.4); p.head = 0.25; p.tail = 0.5; p.wag = 0.5 * Math.sin(TAU * t * 2.4); p.ear = 0.35 * Math.sin(TAU * t * 4.8); }
    else if (name === 'sit') { p.mode = 'sit'; p.wag = 0.5 + 0.5 * Math.sin(TAU * t * 1.6); }
    else if (name === 'lie') { p.mode = 'lie'; p.wag = still ? 0 : pulse(t, 2.3, 0.5, 0.2); breathT = 3; }
    else if (name === 'sleep') { p.mode = 'curl'; p.blink = 1; breathT = 3.4; p.wag = still ? 0 : pulse(t, 4.1, 0.4, 0.6); life = 2; }
    else if (name === 'bow') { p.mode = 'bow'; p.wag = Math.sin(TAU * t * 3.5); p.head = 0.3 * Math.sin(TAU * t * 1.2); }
    else if (name === 'bark') {
      // two barks a second: the jaw snaps open, the head and the forehand jump, the tail stiffens
      const f = t * 2 - Math.floor(t * 2), k = f < 0.45 ? Math.sin((Math.PI * f) / 0.45) : 0;
      p.jaw = k > 0.25 ? 1 : 0; p.head = 0.2 + 0.8 * k; p.kick = k > 0.5 ? 1 : 0; p.look = k * 2; p.tail = 0.7; p.ear = -0.5 * k;
    } else if (name === 'sniff') {
      p.head = -1; p.look = 2.4 * Math.sin(TAU * t * 2.2); p.wag = 0.35 * s1; p.tail = -0.15; p.ear = 0.3 * Math.sin(TAU * t * 2.2 + 1);
    } else if (name === 'scratch') { p.mode = 'scratch'; p.paw = t * 5 - Math.floor(t * 5); p.blink = 1; p.ear = 0.5 * Math.sin(TAU * t * 5); life = 0; p.breath = 0.6 * Math.sin(TAU * t * 5); }
    else if (name === 'shake') { p.shake = Math.sin(TAU * t * 6); p.blink = 1; p.head = -0.1; life = 0; p.breath = 0.5 * Math.cos(TAU * t * 6); }
    else if (name === 'pant') {
      p.mode = 'sit'; p.jaw = 0.55; p.tongue = 0.6 + 0.4 * (Math.sin(TAU * t * 3.2) > 0 ? 1 : 0); breathT = 1 / 3.2; p.head = 0.15; p.wag = 0.4 + 0.4 * s1; life = 3;
    } else p.wag = 0.45 * Math.sin(TAU * t * 0.9);                 // 'stand'
    if (still || !life) return;
    // the breath runs at an even rate in and out (no dwell at the ends), and the ears and the tail drift a quarter
    // period behind it: on a small body some px of the outline changes every few frames
    const ph = (TAU * t) / breathT + seed, c1 = Math.cos(ph);
    p.breath = (Math.asin(Math.sin(ph)) / (Math.PI / 2)) * (life === 3 ? 0.7 : 1);
    p.ear += 0.22 * c1; p.wag += 0.25 * c1; p.tail += 0.2 * Math.sin(ph * 0.37 + 1);
    if (life === 1 || life === 3) {
      if (pulse(t, 3.7, 0.12, 0.1) > 0 || pulse(t, 5.3, 0.1, 0.55) > 0) p.blink = 1;
      p.ear += 0.8 * pulse(t, 2.9, 0.22, 0.4);
    } else p.ear += 0.9 * pulse(t, 3.3, 0.25, 0.3);
  }

  /** @param {any} r @param {number} x @param {number} y @param {number} [z] @param {string} [name] */
  function draw(r, x, y, z, name) {
    const rx = Math.round(x), ry = Math.round(y), b = r.batch, zn = z === undefined ? zz : z;
    if (zn !== ZS[0]) { ZS[0] = zn; S_FIG.z = zn; S_EYE.z = zn - 0.004; }
    b.style(S_FIG); fig.draw(b, rx, ry);
    b.style(S_EYE);
    for (let k = 0; k < MK.n; k++) b.rect(rx + MK.x[k], ry + MK.y[k], MK.w[k], MK.h[k], MK.c[k]);
    if (o.shadow !== false && r.fx) bodyShadow(r, fig, rx, ry, zn + 0.004, o.shadow, L * 1.05);
    const nm = name ?? o.name;
    if (nm) actorBoxFrom(nm, fig, rx, ry, r.time ?? 0);
  }
  const at = (/** @type {number} */ u, /** @type {number} */ v, /** @type {Float64Array | number[]} */ out) => fig.at(u, v, out);
  const bounds = (/** @type {number} */ x, /** @type {number} */ y) => fig.bounds(Math.round(x), Math.round(y), BB);
  return { pose, J, fig, part: P, build, draw, act, at, bounds, setGround, eye, eyeFar, faceMarks: MK, feet: FT, L, colors: [...fig.colors.slice(1), ...(o.outline ? [o.outline] : []), noseC, tongueC, mouthC], sole: 2 * rPaw, apart: lz,
    /** px one stride of all its legs carries it */ pace: (/** @type {string | undefined} */ gait) => ((gait ?? mode) === 'trot' ? cycleTrot : cycleWalk), styles: { fig: S_FIG, eye: S_EYE } };
}
