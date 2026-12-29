// @ts-check
// anim/quad-move — how a body on four legs (../body/onFour.js, true from every side) goes from any pose into any other, round to the other side, off and back again:
// what its live(), take() and pass() do. A foot on the ground stays on its px until it is lifted.
//
// LIVE   const M = it.live({ x: 120, y: floorY, heading: 0, pose: 'sit', life: 1, seed: 0, rest: 'stand', ground });
//        M.go('stand', 0.6);  M.travel('trot', 70);  …  each tick M.step(1 / 60);  in render M.draw(r);
//   go(pose, seconds = 0.6, { by })   into a pose of quad-poses.js or your own. The weight moves first, then one end of the
//            body and the other (the row's `rise` and `sink`), each foot steps when its end lets it; the head leads on
//            the way up and settles last on the way down. by: px it goes forward meanwhile (up and off in one move)
//   face(-1 | 1, seconds, via = 'front')   a half turn: head first, chest, hips, tail, the feet stepping round. 'back':
//            through the view from behind. seconds: the row's `turn` (0.34). On the move it turns in its stride and goes on
//            that way; a `to` that then lies behind it is forgotten
//   travel(gait, speed, { to, accel })   px/s (the gait's own pace). to: it slows down and stops with its root on that x,
//            and turns round first if it must; from a rest it gets up first (the row's `up`, 0.7 s). The stride is as long
//            as the legs allow, the phase goes by distance
//   stop()   · leap(dist, high, { wind: 0.4, then: 'stand' })   gathers for `wind` seconds, springs dist px and lands on its
//            fore feet; it stays up as long as a body of its size (row.metres) does
//   add(pose fields, { in: 0.2, hold: 0.6, out: 0.25, k: 1, lag: 0 })   on top of what it does: a look round, ears back, a bark. lag: s from
//            part to part, so that a FORCE goes through it: feet, fore end, hind end, back, head, tail; below 0 from the back out
//   land(k = 1)   a blow from the ground: the legs give in that order and come back in it (a leap ends with one by itself)
//   carry(k = 1, seconds)   a load on the back until carry(0): the back gives, it goes lower, and sinks deeper with every step
//   wag(degrees, hz = 2.4)   the tail to and fro; 0, the default, is a still tail
//   step(dt) · draw(r, dy, z, name) · reset(x, face, pose) · x, y, yaw, speed, facing, still (nothing left to do), hold(i), stands(i): foot i's x in the world, whether it
//            stands · life 1: breath, blinks, an ear that flicks; 0 none · rest: the pose it stops into
//   ground   (x) => the ROW of the ground at world column x: a dune, a ramp, a stair, a roof, a bridge. Every foot stands on its own
//            height and is lifted over what lies between two of them; the trunk is pitched as the ground runs; a leap goes from its
//            take-off to the height of the place it lands on. y then is 0 rows over it, M.y the row of the root now: a rider sits at M.x + J.back[0],
//            M.y - J.back[1]. It may change with time: a bridge that swings
//
// TAKE   it.take({ T, x, y, heading, pose, cues, life, seed, rest, ground })   plays the cues once, keeps every tick (14 KB a second) and
//   gives them back by time. A cue: { t, … } with pose + in + by · face + in + via · gait + speed + to · stop · leap + high +
//   wind + then · add + in + hold + out + lag · wag + hz · land: k · carry: k + in · brace: 1 leans into a push from ahead, -1 digs in
//   against a pull (the poses brace, drag). It closes when it ends where and as it began: then t = 0 and t = T are the same
//   px. Several takes, and a whole herd, may share one body: each draws what it shows. take.lands: [{ at, x, y }], every time it
//   comes down from a leap, for what feels it: life.cue({ kind: 'tap', ...take.lands[0] }) (live/cue.js), and for what it stands on:
//   2 * ringPulse(t - at, 3, 0.3) px down (spring.js).
//
// PASS   it.pass({ gait 'walk', cycle, every, phase 0, heading 0, y, pose, ground }).at(x).draw(r)   a pure function of the PLACE: a caravan, a herd, riders on a bridge
//   cross the picture for ever. cycle: px of one stride of all four feet (the gait's own at this size) · every: px after which the picture repeats (the length of the
//   string, or the way of one loop): the cycle becomes a whole share of it, and x = way x t / T closes · phase: another for each, or they walk in step · pose: fields over
//   the gait's own. A standing foot keeps its column. In a loop the string is longer than the frame by one body, or one of them is seen twice.
//
// Which to pick: a take for a loop or a film, a pass for who only crosses, the live one for a game; under a player createHero (states.js), if it jumps and climbs.
//
// LIMITS. The body turns on the spot of its root, so a turn on the move is a tight one. A foot that must go far in a short
// time goes fast: give a big animal longer (a cow 1.6 s to lie down, a cat 0.7). Deterministic; a step costs 0.004 ms, the cost
// is in the build (quad-solid.js).

import { hash2 } from '../core/rng.js';
import { QV } from './quad-poses.js';

/** -1: it looks to the left @param {number | undefined} a */
const faceOf = (a) => (a !== undefined && Math.cos(a) < -1e-9 ? -1 : 1);

const PI = Math.PI, TAU = PI * 2, RAD = PI / 180;
const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => (v < a ? a : v > b ? b : v);
/** 0 before a, 1 after b, eased between */
const win = (/** @type {number} */ k, /** @type {number} */ a, /** @type {number} */ b) => { const t = k <= a ? 0 : k >= b ? 1 : (k - a) / (b - a); return t * t * (3 - 2 * t); };
/** 0 → 1 for a turn: eased at its ends, and slower through the narrow views in the middle, where each degree changes the picture most */
const even = (/** @type {number} */ k) => { const a = 0.2, v = 1 / (1 - a), e = k <= 0 ? 0 : k >= 1 ? 1 : k < a ? (v * k * k) / (2 * a) : k > 1 - a ? 1 - (v * (1 - k) * (1 - k)) / (2 * a) : v * (k - a / 2); return e + (TURN_DWELL * Math.sin(TAU * e)) / TAU; };
const TURN_DWELL = 0.25;
/** a wave v (−1 … 1) that goes p px from end to end, as whole px round the middle */
const rung = (/** @type {number} */ v, /** @type {number} */ p) => { const n = Math.floor(p + 0.4); return n < 1 ? 0 : Math.min(n, Math.floor((v * 0.5 + 0.5) * (n + 1))) - Math.ceil(n / 2); };
const bump = (/** @type {number} */ k, /** @type {number} */ a, /** @type {number} */ b) => (k <= a || k >= b ? 0 : Math.sin((PI * (k - a)) / (b - a)));

/** what a force does to the body at 1, on top of its pose: a blow from the ground, a load on the back */
const SHOCK = Object.freeze({ hip: 0.78, chest: 0.66, arch: 0.05, neck: -14, head: -8, ear: -0.5, tail: 16 }), BURDEN = Object.freeze({ hip: 0.89, chest: 0.9, arch: -0.06, neck: -14, head: 5, ear: -0.3, tail: -8 });
/** how many parts a force has gone through where it moves a slot of the pose, from the ground up: feet 0, fore end 1, hind end, back 2, neck and head 3, tail 4 */
const PART = new Float64Array(QV.SIZE).fill(0); PART.fill(3, QV.NECK, QV.TAIL); PART.fill(4, QV.TAIL, QV.EAR); PART.fill(3, QV.EAR, QV.BREATH); PART.fill(2, QV.ANCHOR, QV.NECK); PART[QV.BREATH] = 2; PART[QV.CHEST] = PART[QV.SHIFT] = 1; PART[QV.HIP] = 1.5;

// the machine's numbers (a typed array: a float kept in a closure is garbage on every write)
const GY = 33, Y0 = 34, DY = 35;
const X = 0, YAW = 1, YA = 2, YB = 3, TT = 4, TD = 5, V = 6, VG = 7, TO = 8, PH = 9, GW = 10, K = 11, KD = 12, T = 13, BOB = 14, XA = 15, XB = 16, H0 = 17, H1 = 18, C0 = 19, C1 = 20, WAG = 21, WHZ = 22, RATE = 23, LT = 24, LD = 25, LH = 26, LC = 27, LA = 28, ACC = 29, MOST = 30, FAR = 31, LX = 32, NS = 36;
/** where a foot is in a step, 0 … 1 of the way: lifted first, set down last */
const swung = (/** @type {number} */ k) => win(k, 0.1, 0.9), arched = (/** @type {number} */ k) => Math.pow(Math.sin(PI * k), 0.8), toed = (/** @type {number} */ k) => -0.95 * bump(k, 0, 0.62) + 0.25 * bump(k, 0.55, 1);
/** how much a foothold still counts while the foot leaves it, and how much the next one while the foot comes */
const leaves = (/** @type {number} */ k) => 1 - win(k, 0, 0.7), comes = (/** @type {number} */ k) => win(k, 0.3, 1);
/** What a gait adds to a pose at phase ph, with weight w. @returns {number} px the body rides higher @param {Float64Array} out @param {any} g @param {number} ph @param {number} w @param {number} H @param {number} nLen @param {number} tLen */
function ride(out, g, ph, w, H, nLen, tLen) {
  const b = g.beats ?? 2, rk = w * (g.rock ?? 0) * Math.cos(TAU * (ph - (g.rockAt ?? 0))), nod = g.nod ?? 0, flex = g.flex ?? 0;
  out[QV.CHEST] += rk; out[QV.HIP] -= rk;
  // these three in whole px at the far end, each held for a while: a head that nods half a px only trembles
  if (flex > 0) out[QV.ARCH] += rung(Math.cos(TAU * (ph - (g.flexAt ?? 0))), 2 * w * flex * H) / H;
  if (nod !== 0) out[QV.NECK] += rung(-Math.sign(nod) * Math.cos(TAU * b * (ph - (g.nodAt ?? 0))), 2 * w * Math.abs(nod) * RAD * nLen) / nLen;
  if (g.sway > 0 && tLen > 0) out[QV.TAIL] += rung(Math.cos(TAU * b * (ph - 0.15)), 2 * w * g.sway * RAD * tLen) / tLen;
  return w * (g.bob ?? 0) * H * (0.5 - 0.5 * Math.cos(TAU * b * (ph - (g.top ?? 0))));
}

/**
 * The live motion of one body (header: LIVE).
 * @param {any} R the body @param {{ x?: number, y?: number, heading?: number, pose?: string | any, life?: number, seed?: number, rest?: string, loop?: number,
 *   ground?: ((x: number) => number) | null }} [o] loop: seconds after which breath, blinks and ears repeat (a take sets it)
 */
export function liveFour(R, o = {}) {
  /** the floor it stands on, added to the rows of the ground; what it does has not been written into the body yet */ const floor = o.y ?? 0; let fresh = false;
  const H = R.H, row = R.row, nLen = Math.max(1, row.neck.len * H), tLen = (row.tail?.len ?? 0) * H, seed = o.seed ?? 0, loop = o.loop ?? 0;
  /** seconds its legs take to give under a blow: a big one longer */ const BEAT = 0.05 + 0.05 * Math.sqrt(row.metres ?? 0.5);
  const s = new Float64Array(NS), A = new Float64Array(QV.SIZE), B = new Float64Array(QV.SIZE), C = new Float64Array(QV.SIZE), OUT = new Float64Array(QV.SIZE);
  // the feet by the side of the BODY they are on (0 fore right, 1 fore left, 2 hind right, 3 hind left): a turn swaps which of a pair is near
  const hx = new Float64Array(4), hz = new Float64Array(4), hv = new Float64Array(4), fx = new Float64Array(4), fz = new Float64Array(4), fv = new Float64Array(4), sk = new Float64Array(4).fill(1), sd = new Float64Array(4), lift = new Float64Array(4), pitch = new Float64Array(4), flex = new Float64Array(4);
  const w0 = new Float64Array(4), w1 = new Float64Array(4), due = new Uint8Array(4), GOAL = new Float64Array(3), FB = new Float64Array(12), round_ = new Uint8Array(4);
  /** @type {any} */ let gait = null;
  /** @type {any[]} */ const adds = [];
  /** what it bears, one of the adds @type {any} */ let load = null;
  let turning = false, blending = false, leaping = 0;
  /** @type {any} */ let next = null;
  /** what it does once it is on its feet @type {(() => any) | null} */ let after = null;
  const life = o.life ?? 1;
  // UNEVEN GROUND: the row of the ground under each foot (in a step: of the way it takes), and under the one it left
  const land = o.ground ?? null, gv = new Float64Array(4), ga = new Float64Array(4), goal = new Float64Array(4);
  const rowAt = (/** @type {number} */ x) => (land ? Math.round(land(Math.round(x))) : 0);
  /** the ground round the body where it is now; in the air the straight line from where it sprang to where it lands */
  function soil() { if (!land) R.on(null); else if (leaping === 3) { s[GY] = Math.round(s[Y0] + s[DY] * (s[X] - s[LX])); R.on(clamp(s[DY], -0.6, 0.6), s[X], land, s[GY]); } else s[GY] = R.on(land, s[X]); }
  /** told to go or to turn while it sits or lies: it gets up first */
  function up(/** @type {() => any} */ then) {
    if (C[QV.HIP] > 0.6 && C[QV.CHEST] > 0.6 && !leaping) return false;
    if (B[QV.HIP] < 0.6 || B[QV.CHEST] < 0.6) begin(R.poseOf('stand'), row.up ?? 0.7, 0);
    after = then; return true;
  }

  const sideOf = (/** @type {number} */ yaw) => (Math.cos(yaw) >= -1e-9 ? 1 : -1);
  /** which slot of the body (0 front near … 3 rear far) foot p is */
  const slot = (/** @type {number} */ p, /** @type {number} */ side) => (side > 0 ? p : p ^ 1);

  /** where foot p stands in the pose it goes to or has, with the root at x and the body pointing along yaw → GOAL (x, z, height) */
  function spot(/** @type {number} */ p, /** @type {number} */ x, /** @type {number} */ yaw) {
    const side = sideOf(yaw), f = slot(p, side) * 3, u = FB[f], w = side * FB[f + 2], c = Math.cos(yaw), n = Math.sin(yaw);
    GOAL[0] = x + u * c - w * n; GOAL[1] = u * n + w * c; GOAL[2] = FB[f + 1];
  }
  const yawAt = (/** @type {number} */ t) => (turning ? s[YA] + (s[YB] - s[YA]) * even(t / s[TD]) : s[YAW]);

  /** foot p lifts off and comes down where it is wanted, `dur` seconds later */
  function step(/** @type {number} */ p, /** @type {number} */ dur, /** @type {number} */ high) { ga[p] = gv[p]; fx[p] = hx[p]; fz[p] = hz[p]; fv[p] = hv[p]; sk[p] = 0; sd[p] = dur; lift[p] = high; }

  /** the pose between A and B at k: each part in its own time */
  function mix(/** @type {number} */ k) {
    const a = A, b = B, c = C, dh = b[QV.HIP] - a[QV.HIP], dc = b[QV.CHEST] - a[QV.CHEST], rise = dh + dc, e0 = Math.min(s[H0], s[C0]), e1 = Math.max(s[H1], s[C1]);
    const put = (/** @type {number} */ i, /** @type {number} */ w) => { c[i] = a[i] + (b[i] - a[i]) * w; };
    put(QV.HIP, win(k, s[H0], s[H1])); put(QV.CHEST, win(k, s[C0], s[C1]));
    const w = win(k, e0, e1); for (let i = QV.SHIFT; i <= QV.ARCH; i++) put(i, w);
    put(QV.TUCK, Math.abs(dh) > 0.15 ? win(k, s[H0], s[H1]) : w);
    { const m = win(k, 0.04, 0.8); put(QV.ROLL, m); put(QV.BEND, m); }
    // the head goes first when the body gets up, and comes to rest last when it lies down
    { const m = rise > 0.3 ? win(k, 0, 0.6) : rise < -0.3 ? win(k, 0.22, 1) : win(k, 0.02, 0.8); for (let i = QV.NECK; i <= QV.TILT; i++) put(i, m); }
    { const m = win(k, 0.12, 1); for (let i = QV.TAIL; i <= QV.WRAP; i++) put(i, m); }
    put(QV.EAR, win(k, 0, 0.35)); put(QV.EYE, b[QV.EYE] > a[QV.EYE] ? win(k, 0.86, 1) : win(k, 0, 0.12)); put(QV.JAW, win(k, 0, 0.3));
    for (let i = QV.FEET; i < QV.SIZE; i++) c[i] = b[i];
    for (let i = 0; i < 4; i++) c[QV.FLEX + i] = b[QV.FLEX + i];
    // the weight goes first: onto the end that stays on its feet, off the one about to move
    const first = Math.abs(dh) > Math.abs(dc) * 1.2 ? dh : Math.abs(dc) > Math.abs(dh) * 1.2 ? -dc : s[H0] < s[C0] ? dh : -dc, big = Math.min(1, Math.abs(dh) + Math.abs(dc));
    if (big > 0.15) { c[QV.SHIFT] += 0.055 * big * (first > 0 ? 1 : -1) * bump(k, 0, 0.62); c[QV.NECK] -= 9 * RAD * big * bump(k, 0.02, 0.5); }
  }

  /** when each end of the body moves, and when each foot steps, for the way from A to B */
  function plan(/** @type {number} */ x1, /** @type {number} */ yaw) {
    const dh = B[QV.HIP] - A[QV.HIP], dc = B[QV.CHEST] - A[QV.CHEST], up = dh > 0.15 && dc > 0.15, down = dh < -0.15 && dc < -0.15;
    // which end gets up first, which goes down first: dogs and horses the fore end up, cattle and camels the hind end
    const lead = up ? row.rise ?? 'fore' : down ? row.sink ?? 'hind' : '';
    const early = up ? [0.1, 0.62] : [0.06, 0.62], late = up ? [0.36, 0.94] : [0.36, 0.95], one = [0.12, 0.9];
    const h = lead === 'hind' ? early : lead === 'fore' ? late : one, c = lead === 'fore' ? early : lead === 'hind' ? late : one;
    s[H0] = h[0]; s[H1] = h[1]; s[C0] = c[0]; s[C1] = c[1];
    const side = sideOf(yaw);
    for (let p = 0; p < 4; p++) {
      const i = slot(p, side), hind = p > 1, d = hind ? dh : dc, t0 = hind ? h[0] : c[0], t1 = hind ? h[1] : c[1], far = i & 1, unfold = !hind && Math.abs(B[QV.FLEX + i] - flex[p]) > 0.4;
      spot(p, x1, yaw);
      const away = Math.hypot(GOAL[0] - hx[p], GOAL[1] - hz[p]), moved = away > 0.6 || Math.abs(GOAL[2] - hv[p]) > 0.6;
      due[p] = moved || unfold ? 1 : 0;
      // an end that goes down brings its feet in first; one that gets up sets them back once it carries itself
      const at = d < -0.15 ? t0 - 0.06 : d > 0.15 ? t0 + (t1 - t0) * (hind ? 0.42 : 0.16) : 0.08 + (hind ? 0.22 : 0);
      w0[p] = clamp(at + (far ? 0.2 : 0), 0, 0.7); w1[p] = Math.min(0.98, w0[p] + 0.28);
    }
  }

  const M = {
    body: R, get x() { return s[X]; }, set x(v) { s[X] = v; }, /** the row its root stands on */ get y() { return floor + s[GY]; }, get yaw() { return s[YAW]; }, get speed() { return s[V]; }, get facing() { return Math.cos(turning ? s[YB] : s[YAW]) >= 0 ? 1 : -1; },
    /** nothing left to do: no blend, no turn, no step, no travel */
    get still() { return !after && !blending && !turning && !gait && !leaping && !next && s[V] === 0 && sk[0] >= 1 && sk[1] >= 1 && sk[2] >= 1 && sk[3] >= 1; },
    get moving() { return s[V] > 0; }, get phase() { return s[PH]; }, get height() { return s[BOB]; },
    /** per foot (0 front near, 1 front far, 2 rear near, 3 rear far): world x of the hold, and whether it stands */
    hold: (/** @type {number} */ i) => Math.round(hx[slot(i, sideOf(s[YAW]))]), stands: (/** @type {number} */ i) => sk[slot(i, sideOf(s[YAW]))] >= 1 && !leaping,

    /** Put it at x, facing, in a pose, at once. @param {number} x @param {number} [face] @param {string | any} [pose] */
    reset(x, face = 1, pose = 'stand') {
      fresh = true;
      s.fill(0); s[X] = x; s[YAW] = s[YA] = s[YB] = face < 0 ? PI : 0; s[TO] = NaN; gait = null; turning = blending = false; leaping = 0; adds.length = 0; load = next = after = null;
      B.set(R.poseOf(pose)); A.set(B); C.set(B); R.feetOf(B, FB); s[K] = 1; s[KD] = 1;
      for (let p = 0; p < 4; p++) { spot(p, x, s[YAW]); hx[p] = Math.round(GOAL[0]); hz[p] = GOAL[1]; hv[p] = GOAL[2]; gv[p] = rowAt(hx[p]); sk[p] = 1; due[p] = 0; pitch[p] = 0; flex[p] = B[QV.FLEX + slot(p, face < 0 ? -1 : 1)]; }
      soil();
      dress(0, R.gaitOf('walk'), face < 0 ? -1 : 1);
      return M;
    },

    /**
     * From wherever it is into a pose. A walking body stops first.
     * @param {string | any} pose @param {number} [seconds] @param {{ by?: number }} [q] by: px the body goes forward meanwhile (up and off in one move)
     */
    go(pose, seconds = 0.6, q) {
      after = null;
      if (gait || s[V] > 0) { M.stop(); next = [pose, seconds, q]; return M; }
      begin(R.poseOf(pose), seconds, (q?.by ?? 0) * M.facing);
      return M;
    },

    /** Turn to face −1 (left) or 1. On the move it goes on that way, and forgets a place it was going to that now lies behind it. @param {number} face @param {number} [seconds] @param {'front' | 'back'} [via] through the view from the front, or from behind */
    face(face, seconds, via = 'front') {
      const f = face < 0 ? -1 : 1;
      if (f === M.facing || up(() => M.face(face, seconds, via))) return M;
      if ((s[TO] - s[X]) * f < 0) s[TO] = NaN;
      const from = s[YAW], over = via === 'back' ? -1 : 1;
      s[YA] = from; s[YB] = f > 0 ? 0 : over * PI;
      // the short way round is always the half turn on the side asked for
      if (f > 0) { const at = over * PI; s[YA] = at + (from - (from > 0 ? PI : -PI)); }
      s[TT] = 0; s[TD] = seconds ?? row.turn ?? 0.34; turning = true; round_.fill(0);
      return M;
    },

    /**
     * Walk, trot, gallop … until told otherwise, or as far as x = to.
     * @param {string | any} name a gait of the row or of QUAD_GAITS, or one of your own @param {number} [speed] px/s @param {{ to?: number, accel?: number }} [q]
     */
    travel(name, speed, q) {
      const g = typeof name === 'string' ? R.gaitOf(name) : name, was = gait;
      next = null;
      if (up(() => M.travel(name, speed, q))) return M;
      gait = g; after = null;
      s[VG] = speed ?? g.pace * H; s[TO] = q?.to ?? NaN; s[ACC] = q?.accel ?? Math.max(s[VG] * 3.2, H * 2);
      if (q?.to !== undefined && Math.abs(q.to - s[X]) > 1) M.face(q.to > s[X] ? 1 : -1);
      if (!was) { s[PH] = g.stance - g.table[2]; s[PH] -= Math.floor(s[PH]); }
      begin(R.poseOf(g.pose ?? {}), was ? 0.25 : 0.3, 0); due.fill(0);
      { const [f, h] = R.span(Math.max(B[QV.CHEST], B[QV.HIP])); s[MOST] = (2.1 * Math.min(f, h)) / g.stance; s[FAR] = 1.6 * Math.min(f, h) + 2; }
      return M;
    },
    /** Come to a halt in the next steps. */
    stop() { if (gait) { s[VG] = 0; s[TO] = NaN; } return M; },

    /**
     * Something on top of what it does: a look round, ears back, a bark. The numbers are added to the pose.
     * @param {any} data fields of a pose @param {{ in?: number, hold?: number, out?: number, k?: number, lag?: number }} [q] seconds (0.2, 0.6, 0.25) · k times the numbers · lag: seconds from part to part (header)
     */
    add(data, q) {
      const v = new Float64Array(QV.SIZE), z = new Float64Array(QV.SIZE); R.quadPose(v, row, data); R.quadPose(z, row, {});
      for (let i = 0; i < QV.SIZE; i++) v[i] = (v[i] - z[i]) * (q?.k ?? 1);
      adds.push({ v, t: 0, a: q?.in ?? 0.2, h: q?.hold ?? 0.6, b: q?.out ?? 0.25, lag: q?.lag ?? 0 });
      return M;
    },
    /** A blow through the ground: the legs give, the fore end first, then the hind end, the back, the head and the tail; and they come back in that order. A leap ends with one. @param {number} [k] 1: from half its height */
    land(k = 1) { return M.add(SHOCK, { k, in: BEAT, hold: 0.5 * BEAT, out: 4 * BEAT, lag: 0.5 * BEAT }); },
    /** A load on the back until it is taken off (0): the back gives, the legs, then the head; the body sinks deeper with every step. @param {number} [k] 1: as much as it can bear @param {number} [seconds] */
    carry(k = 1, seconds = 0.5) {
      if (load) { load.h = Math.max(0, load.t - load.a); load.b = Math.max(1 / 60, seconds); load = null; }
      if (k > 0) { M.add(BURDEN, { k, in: Math.max(1 / 60, seconds), hold: Infinity, lag: -0.2 * seconds }); load = adds[adds.length - 1]; load.k = k; }
      return M;
    },
    /** Wag the tail: degrees to each side, beats a second. 0 stops it. @param {number} deg @param {number} [hz] */
    wag(deg, hz = 2.4) { s[WAG] = deg * RAD; s[WHZ] = hz; return M; },

    /**
     * A leap: down on its haunches, off, forelegs first to the ground.
     * @param {number} dist px forward @param {number} high px @param {{ wind?: number, then?: string }} [q] wind: seconds of gathering (0.4) · then: the pose after it ('stand')
     */
    leap(dist, high, q) {
      s[LD] = dist; s[LH] = high; s[LC] = q?.wind ?? 0.4; s[LT] = 0;
      s[LA] = Math.sqrt((8 * high) / ((9.8 * H) / (row.metres ?? 0.5)));      // as long as a body of this size stays up
      s[LX] = s[X]; s[Y0] = rowAt(s[X]); s[DY] = dist ? (rowAt(s[X] + dist * M.facing) - s[Y0]) / (dist * M.facing) : 0; gait = null; s[V] = 0; next = [q?.then ?? 'stand', 0.42, undefined]; leaping = 1; begin(R.poseOf('crouch'), s[LC] * 0.7, 0);
      return M;
    },

    /** One fixed tick. @param {number} [dt] */
    step(dt = 1 / 60) {
      fresh = true;
      s[T] += dt;
      // ---- the turn ----
      let spin = 0;
      if (turning) {
        const y = s[YAW]; s[TT] += dt; s[YAW] = Math.fround(yawAt(s[TT]));      // (as a take keeps it: a rounding must not swap near and far at 90°)
        spin = Math.abs(s[YAW] - y) / dt;
        if (s[TT] >= s[TD]) { s[YAW] = s[YB]; turning = false; }
      }
      const yaw = s[YAW], side = sideOf(yaw), cy = Math.cos(yaw);
      // ---- how fast, how far ----
      if (gait) {
        let want = s[VG] * (turning ? 0.35 + 0.65 * Math.abs(cy) : 1);
        if (s[TO] === s[TO]) { const d = (s[TO] - s[X]) * (cy >= 0 ? 1 : -1); want = Math.min(want, d > 0 ? Math.sqrt(2 * s[ACC] * d) + 1 : 0); }
        const dv = want - s[V], m = s[ACC] * dt * (dv < 0 ? 1.6 : 1); s[V] += dv > m ? m : dv < -m ? -m : dv;
        let nx = s[X] + s[V] * cy * dt;
        if (s[TO] === s[TO] && !turning && (s[TO] - nx) * cy <= 0.3) {
          // there; or somebody moved it past the place: then it turns back
          if (Math.abs(s[TO] - nx) <= s[V] * dt + 1) { nx = s[TO]; s[V] = 0; s[VG] = 0; s[TO] = NaN; } else { const to = s[TO]; M.face(to > nx ? 1 : -1); s[TO] = to; }
        }
        s[X] = nx;
        if (s[VG] === 0 && s[V] < 0.02 * H) { s[V] = 0; gait = null; if (!next) begin(R.poseOf(o.rest ?? 'stand'), 0.3, 0, true); }
      }
      const live = gait !== null || turning, g = gait ?? R.gaitOf('trot');
      s[GW] = clamp(s[GW] + (gait ? dt / 0.16 : -dt / 0.2), 0, 1);
      if (live) {
        const stride = Math.min((g.stride[0] + (g.stride[1] - g.stride[0]) * clamp((s[V] / H - g.speed[0]) / Math.max(0.01, g.speed[1] - g.speed[0]), 0, 1)) * H, s[MOST]);
        s[RATE] = Math.max(s[V] / stride, spin * 0.45); s[PH] += s[RATE] * dt; s[PH] -= Math.floor(s[PH]);
      }
      // ---- the pose ----
      if (blending) {
        s[K] = Math.min(1, s[K] + dt / s[KD]); mix(s[K]); if (s[XB] !== s[XA]) s[X] = s[XA] + (s[XB] - s[XA]) * win(s[K], 0.1, 0.92);
        if (s[K] >= 1) { blending = false; C.set(B); s[X] = s[XB] !== s[XA] ? s[XB] : s[X]; s[XA] = s[XB] = 0; }
      }
      if (after && !blending && !leaping) { const f = after; after = null; f(); }
      s[BOB] = 0;
      if (leaping) fly(dt, side);
      else if (next && !gait && s[V] === 0 && !turning) { const n = next; next = null; begin(R.poseOf(n[0]), n[1], (n[2]?.by ?? 0) * M.facing); }
      soil();
      feet(dt, live, g, side);
      dress(dt, g, side);
      if (land && leaping !== 3) stoop(side);
      hold(live);
      return M;
    },

    /** Write the moment into the body and build it: its joints and touches are those of now. */
    show() {
      if (R.owner !== M) R.jump();
      soil(); write(); for (let i = 0; i < 4; i++) R.over[i] = M.stands(i) ? 0 : 3;
      R.x = Math.round(s[X]); R.y = floor + s[GY]; fresh = false; R.build(); R.owner = M; return M;
    },
    /** @param {any} r @param {number} [dy] px lower @param {number} [z] @param {string} [name] */
    draw(r, dy = 0, z, name) { if (fresh || R.owner !== M) M.show(); R.draw(r, Math.round(s[X]), floor + s[GY] + dy, z, name); },

    /** numbers of one moment: 1 + 1 + 1 + the pose + 12 + 4 + the row, and in a leap the way its line falls @type {number} */
    size: 5 + QV.SIZE + 16,
    /** @param {Float32Array | Float64Array} out @param {number} at */
    save(out, at) {
      const side = sideOf(s[YAW]), rx = Math.round(s[X]); out[at] = rx; out[at + 1] = s[YAW]; out[at + 2] = Math.round(s[BOB]);
      for (let i = 0; i < QV.SIZE; i++) out[at + 3 + i] = OUT[i];
      for (let i = 0; i < 4; i++) { const p = slot(i, side), j = at + 3 + QV.SIZE + i * 4; out[j] = hx[p] - rx; out[j + 1] = hv[p] + s[GY] - gv[p]; out[j + 2] = hz[p]; out[j + 3] = pitch[p]; }
      out[at + 19 + QV.SIZE] = s[GY]; out[at + 20 + QV.SIZE] = leaping === 3 ? s[DY] : NaN;
    },
  };

  /** @param {Float64Array} to @param {number} seconds @param {number} by px the root goes @param {boolean} [free] no steps planned: the feet settle by themselves */
  function begin(to, seconds, by, free) {
    A.set(C); B.set(to);
    // (a blend cut short: the legs go on from how far they are folded now)
    { const side = sideOf(s[YAW]); for (let p = 0; p < 4; p++) A[QV.FLEX + slot(p, side)] = flex[p]; } R.feetOf(B, FB); s[K] = 0; s[KD] = Math.max(1 / 60, seconds); s[XA] = s[X]; s[XB] = s[X] + by; blending = true;
    plan(s[XB], turning ? s[YB] : s[YAW]);
    if (free) due.fill(0);
  }

  function write() {
    const side = sideOf(s[YAW]), rx = Math.round(s[X]);
    R.vec.set(OUT); R.pose.mode = ''; R.pose.yaw = s[YAW]; R.pose.bob = Math.round(s[BOB]);
    for (let i = 0; i < 4; i++) { const p = slot(i, side), j = i * 3; R.plant[j] = hx[p] - rx; R.plant[j + 1] = hv[p] + s[GY] - gv[p]; R.plant[j + 2] = hz[p]; R.pose.paw[i] = pitch[p]; }
  }

  /** On uneven ground an end of the body goes down to a foothold that lies low, before the foot is there and until it has left */
  function stoop(/** @type {number} */ side) {
    const rx = Math.round(s[X]); let c = 0, h = 0;
    write();
    for (let i = 0; i < 4; i++) {
      const p = slot(i, side), k = sk[p]; let d = 0;
      if (k >= 1) d = R.short(i, hx[p] - rx, s[GY] - gv[p]); else d = Math.max(leaves(k) * R.short(i, fx[p] - rx, s[GY] - ga[p]), comes(k) * R.short(i, goal[p] - rx, s[GY] - rowAt(goal[p])));
      if (i < 2) c = Math.max(c, d); else h = Math.max(h, d);
    }
    OUT[QV.CHEST] -= Math.round(c) / (row.fore.at[1] * H); OUT[QV.HIP] -= Math.round(h) / (row.hind.at[1] * H);
  }

  /** A foot on the ground stays there. A leg that gets too short for it: the body waits lower down, or, on the move, the foot goes at once */
  function hold(/** @type {boolean} */ live) {
    if (leaping === 3) return;
    const side = sideOf(s[YAW]), sj = row.fore.at[1] * H, hj = row.hind.at[1] * H;
    let c0 = 0, h0 = 0;
    for (let it = 0; it < 5; it++) {
      write(); const miss = R.probe(); let c = 0, h = 0;
      for (let i = 0; i < 4; i++) {
        const p = slot(i, side);
        if (sk[p] < 1 || miss[i] < 0.2) continue;
        const was = i < 2 ? c0 : h0;
        if (live || due[p] || (it > 0 && miss[i] > was * 0.6) || it > 3) { due[p] = 0; step(p, live ? 0.1 : 0.16, 0.1 * H); } else if (i < 2) c = Math.max(c, miss[i]); else h = Math.max(h, miss[i]);
      }
      if (c === 0 && h === 0) return;
      OUT[QV.CHEST] -= Math.ceil(c) / sj; OUT[QV.HIP] -= Math.ceil(h) / hj; c0 = c; h0 = h;
    }
  }

  function feet(/** @type {number} */ dt, /** @type {boolean} */ live, /** @type {any} */ g, /** @type {number} */ side) {
    if (leaping === 3) return;
    const rate = s[RATE], st = g.stance;
    let up = 0;
    for (let p = 0; p < 4; p++) if (sk[p] < 1) up++;
    for (let p = 0; p < 4; p++) {
      const i = slot(p, side);
      let air = 0;
      if (sk[p] >= 1) {
        // standing: does it have to go?
        if (turning && !gait) {
          // round on the spot: every foot steps twice, the diagonal pairs by turns
          const k = s[TT] / s[TD], b = p === 1 || p === 2 ? 0.18 : 0, n = round_[p];
          if (n < 2 && k >= n * 0.5 + b) { round_[p] = n + 1; step(p, Math.max(0.05, 0.32 * s[TD]), 0.11 * H); up++; }
        } else if (gait && rate > 0) {
          let q = s[PH] + g.table[i]; q -= Math.floor(q);
          spot(p, s[X], s[YAW]);
          const late = Math.abs(hx[p] - GOAL[0]) > s[FAR];                       // left behind: it does not wait for its turn
          if ((q >= st && q < st + (1 - st) * 0.62) || late) { step(p, late ? 0.1 : clamp((1 - q) / rate, 0.075, 0.42), g.lift * H); up++; }
        } else if (blending && due[p]) {
          if (s[K] >= w0[p]) { const d = hop(p); step(p, Math.max(0.07, (w1[p] - w0[p]) * s[KD]), clamp(d * 0.3, 0.05 * H, 0.17 * H)); due[p] = 0; up++; }
        } else if (!blending && !gait && !turning && s[V] === 0 && !leaping) {
          // at rest: small steps until every foot is where the pose has it, no two of one end at once
          const d = hop(p), mate = p ^ 1;
          if (d > 0.6 && sk[mate] >= 1 && up < 2) { step(p, 0.13 + Math.min(0.12, (d / H) * 0.2), clamp(d * 0.3, 0.03 * H, 0.1 * H)); up++; }
        }
      }
      if (sk[p] < 1) {
        sk[p] = Math.min(1, sk[p] + dt / sd[p]);
        const k = sk[p], left = (1 - k) * sd[p];
        // where it comes down: under the place its leg will have in the middle of the stance
        if (turning && !gait) spot(p, s[X], yawAt(s[TD] * (round_[p] > 1 ? 1 : p === 1 || p === 2 ? 0.6 : 0.42)));
        else if (gait && rate > 0) {
          const ahead = left + (0.5 * st) / rate, y = turning ? yawAt(Math.min(s[TD], s[TT] + ahead)) : s[YAW];
          let x = s[X] + s[V] * (Math.cos(s[YAW]) + Math.cos(y)) * 0.5 * ahead;
          if (s[TO] === s[TO]) x = Math.cos(y) >= 0 ? Math.min(x, s[TO]) : Math.max(x, s[TO]); else if (s[VG] === 0) x = s[X] + ((s[V] * s[V]) / (3.2 * s[ACC])) * Math.cos(y);
          spot(p, x, y);
        } else spot(p, blending && s[XB] !== s[XA] ? s[XB] : s[X], turning ? s[YB] : s[YAW]);
        const h = swung(k), gx = Math.round(GOAL[0]); goal[p] = gx;
        hx[p] = fx[p] + (gx - fx[p]) * h; hz[p] = fz[p] + (GOAL[1] - fz[p]) * h;
        const arch = arched(k);
        hv[p] = fv[p] + (GOAL[2] - fv[p]) * h + Math.max(1, lift[p]) * arch;
        // the toes hang as the foot leaves the ground, and come up to meet it
        pitch[p] = toed(k);
        if (k >= 1) { hx[p] = gx; hz[p] = GOAL[1]; hv[p] = GOAL[2]; pitch[p] = 0; }
        // from the height of the one place to that of the other, over what lies between
        if (land) gv[p] = Math.min(ga[p] + (rowAt(gx) - ga[p]) * h, rowAt(hx[p]) + hv[p]);
        air = arch;
      } else if (land) gv[p] = rowAt(hx[p]);
      // a leg folds and unfolds as its end of the body goes down and gets up; a fore foot also turns back while it swings
      const e = blending ? win(s[K], s[p > 1 ? H0 : C0], s[p > 1 ? H1 : C1]) : 1, base = A[QV.FLEX + i] + (B[QV.FLEX + i] - A[QV.FLEX + i]) * e;
      flex[p] = base + (p < 2 ? (g.fold ?? 0.3) * air * (gait ? 1 : 0.5) * (1 - base) : 0);
    }
  }
  /** px between where foot p stands and where the pose wants it */
  function hop(/** @type {number} */ p) { spot(p, blending && s[XB] !== s[XA] ? s[XB] : s[X], s[YAW]); return Math.hypot(Math.round(GOAL[0]) - hx[p], GOAL[1] - hz[p], GOAL[2] - hv[p]); }

  /** what a moving body adds to its pose: the gait's rise and fall, the bend of a turn, breath, blinks, a wag */
  function dress(/** @type {number} */ dt, /** @type {any} */ g, /** @type {number} */ side) {
    OUT.set(C);
    const w = s[GW], ph = s[PH], hj = row.hind.at[1] * H, sj = row.fore.at[1] * H;
    if (w > 0 && gait) s[BOB] += ride(OUT, g, ph, load ? w * (1 + 0.8 * load.k * win(load.t, 0, load.a)) : w, H, nLen, tLen);
    // so does the trunk: its ends change height a px at a time
    if (H < 90 && (w > 0 || blending)) { OUT[QV.CHEST] = Math.round(OUT[QV.CHEST] * sj) / sj; OUT[QV.HIP] = Math.round(OUT[QV.HIP] * hj) / hj; }
    if (turning) {
      // the head leads the turn, the hips follow, the tail trails
      const k = s[TT] / s[TD], d = s[YB] > s[YA] ? 1 : -1, bend = d * side;
      OUT[QV.BEND] += bend * 0.95 * bump(k, 0, 1); OUT[QV.LOOK] += bend * 0.95 * bump(k, 0, 0.8); OUT[QV.SWING] += bend * 0.7 * bump(k, 0.2, 1);
    }
    for (let i = 0; i < 4; i++) OUT[QV.FLEX + i] = flex[slot(i, side)];
    if (s[WAG] !== 0) OUT[QV.SWING] += s[WAG] * Math.sin(TAU * s[WHZ] * s[T]);
    if (life > 0) {
      const t = s[T], sleep = C[QV.EYE] > 0.5, every = (/** @type {number} */ e) => (loop > 0 ? loop / Math.max(1, Math.round(loop / e)) : e);
      const P = every(sleep ? 4.4 : 3.2), b = Math.sin((TAU * t) / P + seed);
      if (!gait) OUT[QV.BREATH] += life * (b > 0.25 ? 1 : 0);
      const pulse = (/** @type {number} */ e, /** @type {number} */ len, /** @type {number} */ n) => { const E = every(e), q = Math.floor(t / E), f = t - q * E, at = 0.2 + 0.5 * hash2(loop > 0 ? q % Math.round(loop / E) : q, n, seed + 17); return f >= at * E && f < at * E + len ? Math.sin((PI * (f - at * E)) / len) : 0; };
      if (!sleep && pulse(3.7, 0.12, 1) > 0) OUT[QV.EYE] = 1;
      OUT[QV.EAR] -= life * 0.7 * pulse(sleep ? 5.2 : 4.1, 0.24, 2);
    }
    for (let i = adds.length - 1; i >= 0; i--) {
      // (with a lag its parts come one after the other, and go so: from the ground up, below 0 from the back out)
      const a = adds[i], g = a.lag, end = a.a + a.h; a.t += dt;
      if (a.t >= end + a.b + 4 * Math.abs(g)) { adds.splice(i, 1); continue; }
      for (let j = 0; j < QV.SIZE; j++) { if (a.v[j] === 0) continue; const t = a.t - (g < 0 ? -g * Math.abs(PART[j] - 2) : g * PART[j]); OUT[j] += a.v[j] * win(t, 0, a.a) * (t < end ? 1 : 1 - win(t, end, end + a.b)); }
    }
    if (adds.length > 0 && H < 90) { OUT[QV.CHEST] = Math.round(OUT[QV.CHEST] * sj) / sj; OUT[QV.HIP] = Math.round(OUT[QV.HIP] * hj) / hj; }
  }

  /** the leap: 1 gather, 2 push off (the fore feet are up), 3 in the air, 4 down */
  function fly(/** @type {number} */ dt, /** @type {number} */ side) {
    s[LT] += dt;
    const t = s[LT], c = s[LC], push = 0.09, air = s[LA], f = M.facing;
    if (leaping === 1) {
      C[QV.HIP] += 0.05 * Math.sin(TAU * t * 5) * bump(t, c * 0.35, c);         // it treads on its hind feet, taking aim
      if (t >= c) { leaping = 2; begin(R.poseOf('spring'), push + 0.05, 0); due.fill(0); }
    } else if (leaping === 2) {
      const k = clamp((t - c) / push, 0, 1); s[X] = s[LX] + s[LD] * 0.12 * f * k;
      for (let p = 0; p < 2; p++) { spot(p, s[X], s[YAW]); hx[p] += (GOAL[0] - hx[p]) * k; hv[p] += (GOAL[2] - hv[p]) * k; gv[p] += (s[Y0] - gv[p]) * k; hz[p] = GOAL[1]; sk[p] = 1; }
      if (t >= c + push) { leaping = 3; begin(R.poseOf('fly'), air * 0.5, 0); due.fill(0); s[XA] = s[XB] = 0; }
    } else if (leaping === 3) {
      const k = clamp((t - c - push) / air, 0, 1), was = clamp((t - dt - c - push) / air, 0, 1); s[X] = s[LX] + s[LD] * f * (0.12 + 0.88 * k); s[BOB] = 4 * s[LH] * k * (1 - k);
      if (k >= 0.42 && was < 0.42) { begin(R.poseOf('dive'), air * 0.5, 0); due.fill(0); }
      for (let p = 0; p < 4; p++) {
        spot(p, s[X], s[YAW]); const e = 1 - Math.pow(0.0005, dt / (air * 0.6)), gy = GOAL[2] + s[BOB];
        hx[p] += (GOAL[0] - hx[p]) * Math.min(1, e * 2.2); hz[p] = GOAL[1]; hv[p] += (gy - hv[p]) * Math.min(1, e * 2.2); pitch[p] = -0.7 * (1 - k); flex[p] = B[QV.FLEX + slot(p, side)];
        gv[p] += (s[Y0] + s[DY] * (hx[p] - s[LX]) - gv[p]) * Math.min(1, e * 2.2);
      }
      if (k >= 1) { leaping = 4; s[BOB] = 0; for (let p = 0; p < 4; p++) { spot(p, s[X], s[YAW]); hx[p] = Math.round(GOAL[0]); hv[p] = p < 2 ? 0 : hv[p]; gv[p] = rowAt(hx[p]); pitch[p] = 0; } begin(R.poseOf('land'), 0.12, 0); M.land(clamp(0.4 + (0.9 * s[LH]) / H, 0.4, 1.2)); }
    } else if (t >= c + push + air + 0.13) leaping = 0;
  }

  return M.reset(o.x ?? 0, faceOf(o.heading), o.pose ?? 'stand');
}

/**
 * A take: cues on a timeline, played once and kept, so that every moment is a pure function of t (header: TAKE).
 * @param {any} R @param {{ T: number, x?: number, y?: number, heading?: number, pose?: string | any, cues?: any[], life?: number, seed?: number, rest?: string,
 *   ground?: ((x: number) => number) | null }} o
 */
export function takeFour(R, o) {
  const n = Math.round(o.T * 60), cues = [...(o.cues ?? [])].sort((a, b) => a.t - b.t), floor = o.y ?? 0;
  if (!(n > 0)) throw new Error('onFour: take: T is the length of the take in seconds');
  const M = liveFour(R, { ...o, y: 0, loop: o.T }), size = M.size, K_ = new Float32Array(n * size), stand = new Uint8Array(n);
  let c = 0;
  for (let i = 0; i < n; i++) {
    for (; c < cues.length && cues[c].t * 60 <= i + 1e-6; c++) run(M, cues[c]);
    if (i > 0 || (cues.length && cues[0].t === 0)) M.step(1 / 60);
    M.save(K_, i * size);
    let b = 0; for (let f = 0; f < 4; f++) if (M.stands(f)) b |= 1 << f; stand[i] = b;
  }
  M.step(1 / 60);
  const end = new Float32Array(size); M.save(end, 0);
  /** @type {{ at: number, x: number, y: number }[]} */ const lands = [];
  for (let i = 1, air = 0; i < n; i++) { if (stand[i] === 0) { air++; continue; } if (air > 7) lands.push({ at: i / 60, x: Math.round(K_[i * size]), y: floor + K_[i * size + size - 2] }); air = 0; }   // (a gallop's flight is shorter)
  let at = -1, x = 0, y0 = 0;
  const land = o.ground ?? null;
  const load = (/** @type {number} */ i) => {
    const j = i * size, falls = K_[j + size - 1]; x = K_[j]; y0 = K_[j + size - 2]; if (land && falls === falls) R.on(clamp(falls, -0.6, 0.6), x, land, y0); else R.on(land, x); R.pose.mode = ''; R.pose.yaw = K_[j + 1]; R.pose.bob = K_[j + 2];
    for (let k = 0; k < QV.SIZE; k++) R.vec[k] = K_[j + 3 + k];
    for (let f = 0; f < 4; f++) { const q = j + 3 + QV.SIZE + f * 4; R.plant[f * 3] = K_[q]; R.plant[f * 3 + 1] = K_[q + 1]; R.plant[f * 3 + 2] = K_[q + 2]; R.pose.paw[f] = K_[q + 3]; R.over[f] = stand[i] & (1 << f) ? 0 : 3; }
    R.x = x; R.y = floor + y0;
  };
  const take = {
    body: R, T: o.T, frames: n, stand, lands,
    /** the largest difference between the frame after the last one and the first: 0 = the take is a loop */
    get seam() { let d = 0; for (let k = 0; k < size; k++) { const e = Math.abs(end[k] - K_[k]); if (e > d) d = e; } return d; },
    get x() { return x; }, /** the row its root stands on */ get y() { return floor + y0; },
    /** Put the body where it is at time t. @param {number} t seconds; wraps at T */
    at(t) { let i = Math.round(t * 60) % n; if (i < 0) i += n; return i !== at || R.owner !== take ? show(i) : take; },
    /** @param {any} r @param {number} [dy] px lower @param {number} [z] @param {string} [name] */
    draw(r, dy = 0, z, name) { if (R.owner !== take) show(at); R.draw(r, x, floor + y0 + dy, z, name); return take; },
  };
  /** @param {number} i a tick */
  function show(i) {
    const d = Math.abs(i - at); if (R.owner !== take || !(d < 6 || n - d < 6)) R.jump();
    load(i); at = i; R.build(); R.owner = take; return take;
  }
  return take.at(0);
}

/**
 * A body that passes: its gait as a pure function of its place, so a string of animals crosses the picture for ever and every
 * foot stands on one column of the ground while it carries (header: PASS).
 * @param {any} R the body; many passes may share it, each builds it when asked
 * @param {{ gait?: string | any, cycle?: number, every?: number, phase?: number, heading?: number, y?: number, pose?: any, ground?: ((x: number) => number) | null }} [o]
 */
export function passFour(R, o = {}) {
  const H = R.H, row = R.row, g = typeof (o.gait ?? 'walk') === 'string' ? R.gaitOf(o.gait ?? 'walk') : o.gait, face = faceOf(o.heading), st = g.stance, land = o.ground ?? null, floor = o.y ?? 0;
  let phase = o.phase ?? 0;
  const base = R.poseOf({ ...(g.pose ?? {}), ...(o.pose ?? {}) }), V_ = new Float64Array(QV.SIZE), FB = R.feetOf(base, new Float64Array(12)), nLen = Math.max(1, row.neck.len * H), tLen = (row.tail?.len ?? 0) * H, hj = row.hind.at[1] * H, sj = row.fore.at[1] * H;
  const reach = Math.min(...R.span(Math.max(base[QV.CHEST], base[QV.HIP])));
  let cyc = Math.min(o.cycle ?? ((g.stride[0] + g.stride[1]) / 2) * H, (2.1 * reach) / st);
  if (o.every) cyc = o.every / Math.max(1, Math.round(o.every / cyc));
  const rowAt = (/** @type {number} */ x) => (land ? Math.round(land(Math.round(x))) : 0);
  /** the column foot i stands on in its n-th stance */
  const hold = (/** @type {number} */ i, /** @type {number} */ n) => Math.round(face * ((n - g.table[i] - phase + st / 2) * cyc + FB[i * 3]));
  let x = 0, y = 0, was = 0;
  /** The step it is in with its root at world px `at`, written into the body. @param {number} at */
  function put(at) {
    const w = (at * face) / cyc + phase, V = R.vec;
    x = Math.round(at); y = R.on(land, x);
    V_.set(base);
    const bob = ride(V_, g, w - Math.floor(w), 1, H, nLen, tLen);
    if (H < 90) { V_[QV.CHEST] = Math.round(V_[QV.CHEST] * sj) / sj; V_[QV.HIP] = Math.round(V_[QV.HIP] * hj) / hj; }
    R.pose.mode = ''; R.pose.yaw = face < 0 ? PI : 0; R.pose.bob = Math.round(bob); V.set(V_);
    let c0 = 0, h0 = 0;
    for (let i = 0; i < 4; i++) {
      const q = w + g.table[i], n = Math.floor(q), k = (q - n - st) / (1 - st), a = hold(i, n), j = i * 3;
      let px = a, up = FB[j + 1], low = rowAt(a), toe = 0, far = R.short(i, a - x, y - low) * (k > 0 ? leaves(k) : 1);
      if (k > 0) {
        const b = hold(i, n + 1), h = swung(k), arch = arched(k);
        far = Math.max(far, comes(k) * R.short(i, b - x, y - rowAt(b)));
        px = a + (b - a) * h; up += Math.max(1, g.lift * H) * arch; low = Math.min(low + (rowAt(b) - low) * h, rowAt(px) + up); toe = toed(k);
        if (i < 2) V_[QV.FLEX + i] += (g.fold ?? 0.3) * arch * (1 - V_[QV.FLEX + i]);
      }
      R.plant[j] = px - x; R.plant[j + 1] = up + y - low; R.plant[j + 2] = FB[j + 2]; R.pose.paw[i] = toe; R.over[i] = k > 0 ? Math.max(1, up - FB[j + 1]) : 0;
      if (i < 2) c0 = Math.max(c0, far); else h0 = Math.max(h0, far);
    }
    V_[QV.CHEST] -= Math.round(c0) / sj; V_[QV.HIP] -= Math.round(h0) / hj;
    // a leg still too short for its foot: that end of the body goes lower
    for (let it = 0; it < 4; it++) {
      V.set(V_); const miss = R.probe(), c = Math.ceil(Math.max(miss[0], miss[1]) - 0.2), h = Math.ceil(Math.max(miss[2], miss[3]) - 0.2);
      if (c <= 0 && h <= 0) break;
      if (c > 0) V_[QV.CHEST] -= c / sj; if (h > 0) V_[QV.HIP] -= h / hj;
    }
    V.set(V_);
  }
  const pass = {
    body: R, cycle: cyc, get x() { return x; }, /** the row its root stands on */ get y() { return floor + y; },
    /** The body with its root at x: built and ready to draw. @param {number} at world px */
    at(at) {
      if (R.owner !== pass || Math.abs(at - was) > cyc / 2) R.jump();
      was = at; put(at); R.x = x; R.y = floor + y; R.build(); R.owner = pass;
      return pass;
    },
    /**
     * That gait k strides on, 0..1, where the body is and whatever way it looks: the feet by the body, not by the px of the ground. (Reckoned from
     * the px it stands on: a foot that is down keeps its px while the body goes a cycle in a stride.) @param {number} k
     */
    still(k) {
      const yaw = R.pose.yaw, V = R.vec, at = (yaw === yaw ? Math.cos(yaw) < -1e-9 : R.pose.turn < 0) ? -R.x - 1e-6 : R.x;
      phase = Math.round((k - at / cyc) * 1e6) / 1e6; put(at); R.pose.yaw = yaw;
      for (let i = 0; i < 4; i++) for (let q = 0; q < 2; q++) V[QV.FEET + i * 3 + q] += (R.plant[i * 3 + q] * (q ? 1 : face) - FB[i * 3 + q]) / H;
      R.plant.fill(NaN);
    },
    /** @param {any} r @param {number} [dy] px lower @param {number} [z] @param {string} [name] */
    draw(r, dy = 0, z, name) { if (R.owner !== pass) pass.at(was); R.draw(r, x, floor + y + dy, z, name); return pass; },
  };
  return pass;
}

/** @param {any} M @param {any} q */
function run(M, q) {
  if (q.pose !== undefined) { if (q.t === 0 && q.in === undefined) M.reset(M.x, M.facing, q.pose); else M.go(q.pose, q.in, q); }
  if (q.face !== undefined) M.face(q.face, q.in, q.via);
  if (q.gait !== undefined) M.travel(q.gait, q.speed, q);
  if (q.stop) M.stop();
  if (q.add !== undefined) M.add(q.add, q);
  if (q.land !== undefined) M.land(q.land);
  if (q.carry !== undefined) M.carry(q.carry, q.in);
  if (q.brace) M.go(q.brace < 0 ? 'drag' : 'brace', q.in ?? 0.35, q);
  if (q.wag !== undefined) M.wag(q.wag, q.hz);
  if (q.leap !== undefined) M.leap(q.leap, q.high ?? M.body.H * 0.5, q);
}
