// @ts-check
// live/vehicle — A VEHICLE SEEN FROM THE SIDE (a locomotive with its train, a tram, a cart, a car): one body on wheels that
// roll as far as it goes. It bounces over joints and bumps, dips its nose when it brakes, rocks back when it has stopped,
// and takes everything on it along. The look is yours: any painted art is its body.
//
//   const tram = life.add(createVehicle({ art: { layer, name, art: TRAM }, x: 90, y: RAIL,
//     speed: [[0, 0], [1.5, 60], [4, 60], [5.5, 0], [8, 0]],             // second, px/s: pulls away, runs, brakes, stands
//     wheels: [{ dx: -34, r: 6 }, { dx: 34, r: 6 }], wheel: { preset: 'tyre', colors: IRON }, joints: 60 }));
//   tram.carry(lamp, 52, 4);  tram.carry(createRod({ pins: tram.wheels }));
//   const second = life.add(createVehicle({ behind: tram, gap: 3, ... }));    // it follows, over the same joints, later
//
// THE BODY: painted `art` as createDrifter takes it (one piece or a list; w, h come from the first), rows of a `shape`, or
// draw(b, x, y, kit, ctx). Its lowest px stands `rise` (0) px over the ground line `y`: a wheel's lowest px is y - 1. It is drawn facing
// right; face: -1 turns it (and the places of wheels and riders) round, flip: true lets it face the way it goes. All
// dx, dy are px from the middle of the body, as for every kit that carries.
//
// THE WAY, x of the body's middle in px. One of
//   speed    px/s, or rows [second, px/s] with straight lines between them (a slope is an even push or an even brake). The last
//            speed goes on; in a loop, or with `every` seconds, the rows start again
//   x(t)     a function of the second. It must also answer for t < 0 and go on past the loop: from a key loop with `wrap`
//            that is value + K.turn[0] · Math.floor(c)
//   behind   another vehicle (its span holds for this one too), or anything with pos or x (an animal), `gap` (2) px in front of it
//   drive(v) a game: heads for v px/s, `accel` (90) and `brake` (180) px/s² at most; or moveTo(x, y) every tick from a body of your own
// `span: [x0, x1]`: who leaves at one end comes in at the other (give both ends more than half the body beyond the view). The first
// three are pure functions of time, and a loop closes to the byte: `speed` is trimmed so that the way is a whole number of spans,
// and every wheel turns by whole parts of itself (a wheel with a pin or a weight: whole turns). Without a span the
// vehicle ends the loop where its way ends: pan the camera with it.
//
// WHEELS: rows of createRotor (live/movers.js: every preset and option) + { dx, back: true = on the far side of the body, up: px off
// the ground }; `wheel` holds what they share. They lie one depth step nearer than the art. kit.wheels are the rotors: pins for a rod
// (live/gear.js), angles for a puff at every half turn.
//
// THE RIDE. The body sits on its axles (and on `hitch`: dx of a drawbar's hook, for a cart with one axle) by a spring:
//   ground   (x) => px the ground is higher there: a hump, a kerb, or roughRoad({ high, every, seed, period }), which also draws the road
//   joints   px from one rail joint to the next, or { every, at 0, kick 1 }: an axle that crosses one dips its end of the body `kick` px
//   lean     (1) how far it tips when it brakes and pulls away; 0 = not at all · tilt (3) px its ends may move (more on a hilly road)
//   spring   { f 1.7, z 0.28 }: swings a second, and how soon they die: z 0.15 a coach on soft springs, 0.6 a racing car
// It moves in whole px; painted art is sheared, rows of a shape shift one by one, a `draw` asks kit.lift(dx).
//
// WHAT RIDES. carry(kit, dx, dy) keeps a kit on its px of the body through every bounce and lean: a lamp, a rod, painted art,
// smoke. life.attach(kit, vehicle, dx, dy) rides the middle. point(dx, dy, out) is where that px is now, for a figure you draw; a
// createPart may have the vehicle as its `parent` (a door, a flag, a trolley pole).
// Also: pos [x, y, vx, vy] (whole px, px/s), speed, accel, clacks (axles that crossed a joint in this tick: a sound). update and
// draw allocate nothing. px defaults are for 640 x 360 and follow the frame.

import { hash2 } from '../core/rng.js';
import { scaleOf } from '../core/scale.js';
import { takes } from '../core/options.js';
import { Z } from '../gfx/depth.js';
import { bodyShadow, shadowShape } from '../anim/shadow.js';
import { onPlane, CT, CLOOP } from './core.js';
import { bodyOf, createRotor } from './movers.js';

/** @typedef {import('./core.js').LiveKit} LiveKit @typedef {import('./core.js').LiveCtx} LiveCtx */

const TAU = Math.PI * 2, V0 = new Float64Array(8), HZ = 60, EVERY = 2;                            // the spring reads every other tick of the past

const ROUGH_ROAD_OPTIONS = takes('roughRoad', 'high every seed period');

/**
 * A rough road: x => px the ground is higher there, 0 .. high, smooth, the same at the same place every time. Give it to `ground`, and paint
 * the road's edge by it: for (let x = 0; x < W; x++) P.rect(x, y - Math.round(road(x)), 1, 3, EARTH).
 * @param {{ high?: number, every?: number, seed?: number, period?: number }} [o] high px (1.5) · every: px from bump to bump (24) ·
 *   period: px after which it repeats (0 = never): the span, or the way a loop goes
 * @returns {(x: number) => number}
 */
export function roughRoad(o = {}) {
  ROUGH_ROAD_OPTIONS(o);
  const high = o.high ?? 1.5, seed = o.seed ?? 1, n = o.period ? Math.max(1, Math.round(o.period / (o.every ?? 24))) : 0, every = n ? /** @type {number} */ (o.period) / n : Math.max(2, o.every ?? 24);
  return (x) => {
    const q = x / every, a = Math.floor(q), u = q - a, i = n ? ((a % n) + n) % n : a, j = n ? (i + 1) % n : a + 1, s = u * u * (3 - 2 * u);
    return high * (hash2(i, 3, seed) * (1 - s) + hash2(j, 3, seed) * s);
  };
}

const VEHICLE_OPTIONS = takes('createVehicle', 'z front colors plane art shape draw w h x y rise face flip speed every behind gap span accel brake wheels wheel hitch ground joints lean tilt '
  + 'spring pad shade outline shadow unit', '', { joints: 'every at kick', spring: 'f z' });

/**
 * A vehicle seen from the side (the head of this file).
 * @param {Omit<import('./movers.js').MoverCommon, 'seed'> & { art?: any, shape?: any, draw?: (b: any, x: number, y: number, kit: any, ctx: LiveCtx) => void,
 *   w?: number, h?: number, x?: number | ((t: number) => number), y?: number, rise?: number, face?: 1 | -1, flip?: boolean,
 *   speed?: number | ReadonlyArray<ArrayLike<number>>, every?: number, behind?: any, gap?: number, span?: ArrayLike<number>,
 *   accel?: number, brake?: number, wheels?: ReadonlyArray<Record<string, any>>, wheel?: Record<string, any>, hitch?: number,
 *   ground?: (x: number) => number, joints?: number | { every: number, at?: number, kick?: number },
 *   lean?: number, tilt?: number, spring?: { f?: number, z?: number }, pad?: number, shade?: string, outline?: number | null,
 *   shadow?: boolean | import('../anim/shadow.js').BodyShade }} o
 *   z: depth of a body drawn by the batch (Z.PROP - .02); painted art has its own · shadow: its outline laid on the ground as the scene's key falls
 *   (true; on the play plane only), false, or numbers of your own (anim/shadow.js bodyShadow)
 * @returns {LiveKit & Record<string, any>}
 */
export function createVehicle(o) {
  VEHICLE_OPTIONS(o);
  const UK = scaleOf(/** @type {any} */ (o).unit).k, first = Array.isArray(o.art) ? o.art[0] : o.art, pic = first ? first.art ?? null : null;
  const tilt = Math.max(0, Math.round(o.tilt ?? 3 * UK)), arts = o.art ? (Array.isArray(o.art) ? o.art : [o.art]).map((a) => (typeof a.moveTo === 'function' ? a : { tilt, ...a })) : undefined;
  const zBody = o.z ?? Z.PROP - 0.02, B = bodyOf({ ...o, z: zBody, art: arts, w: o.w ?? (pic ? pic.w : undefined), h: o.h ?? (pic ? pic.h : undefined) });
  B.glue = tilt;                                                     // what rides on it stays on its px when the body leans
  const w = B.w, h = B.h, yLine = Math.round(o.y ?? 0), rise = Math.round(o.rise ?? 0), pad = o.pad ?? 8 * UK, lead = o.behind ?? null;
  const gapX = lead ? (lead.w ? lead.w / 2 : 0) + (o.gap ?? 2) + w / 2 : 0;
  // ---- wheels: a step nearer than the nearest px of the art, or a step behind its farthest
  let near = zBody, far = zBody;
  if (pic && pic.aux && first.z === undefined) {
    let lo = 255, hi = 0;
    for (let i = 0; i < pic.w * pic.h * 4; i += 4) { const z = pic.aux[i]; if (z) { if (z < lo) lo = z; if (z > hi) hi = z; } }
    if (hi) { near = lo / 255; far = hi / 255; }
  } else if (first && first.z !== undefined) near = far = first.z;
  const rows = o.wheels ?? [], nw = rows.length, wdx = new Float64Array(nw), wup = new Float64Array(nw), sym = new Float64Array(nw), turns = new Float64Array(nw), wr = new Float64Array(nw), wph = new Float64Array(nw), whole = new Int32Array(nw);
  /** @type {any[]} */ const wheels = [];
  for (let i = 0; i < nw; i++) {
    const { dx = 0, up = 0, back = false, ...row } = rows[i], q = /** @type {Record<string, any>} */ ({ preset: 'cart', ...o.wheel, ...row });
    const k = createRotor({ z: back ? far + 1 / 255 : near - 1 / 255, front: o.front, ...q, phase: 0 });
    wdx[i] = dx; wup[i] = up; wph[i] = q.phase ?? 0; wr[i] = k.r + 0.5; whole[i] = Math.round(k.r); sym[i] = k.sym || 1;
    wheels.push(k);
  }
  // ---- its shadow: the painted px of the body (or its box) and the wheels as discs, one outline for either way it faces
  const tallest = Math.max(h + rise, ...wr.map((r, i) => Math.ceil(2 * r + wup[i]))), wideAll = Math.ceil(Math.max(w / 2, ...wr.map((r, i) => Math.abs(wdx[i]) + r))) * 2 + 1;
  const LAID = o.shadow === false ? null : [1, -1].map((face) => shadowShape(wideAll, tallest, (x, y) => {
    const u = (x - (wideAll >> 1)) * face, up = tallest - 1 - y, bx = Math.floor(u + w / 2), by = h - 1 - (up - rise);
    if (bx >= 0 && bx < w && by >= 0 && by < h && (pic && pic.aux ? pic.aux[(Math.min(pic.h - 1, by) * pic.w + Math.min(pic.w - 1, bx)) * 4] > 0 : true)) return true;
    for (let i = 0; i < nw; i++) { const r = wr[i], ex = u - wdx[i], ey = up - wup[i] - r + 0.5; if (ex * ex + ey * ey < r * r) return true; }
    return false;
  })), ZL = Math.min(0.99, far + 0.006), WHERE = { fx: /** @type {any} */ (null) };
  // ---- what the body stands on: its axles and a hook; a rigid body on equal springs takes the mean height and the best slope
  const ns = nw + (o.hitch !== undefined ? 1 : 0), sup = new Float64Array(ns);
  let mid = 0, wide = 0;
  for (let i = 0; i < ns; i++) { sup[i] = i < nw ? wdx[i] : /** @type {number} */ (o.hitch); mid += sup[i] / ns; }
  for (let i = 0; i < ns; i++) wide += (sup[i] - mid) ** 2;
  // px the end of the body moves when one axle drops by 1 px, the axle that moves it most
  let nod = 0;
  for (let i = 0; i < ns; i++) nod = Math.max(nod, 1 / ns + (wide > 0 ? (Math.abs(sup[i] - mid) * w) / 2 / wide : 0));
  // ---- the spring, as what a push leaves k samples later (the same body whether its way is computed or driven)
  const om = TAU * Math.max(0.2, o.spring?.f ?? 1.7), ze = Math.min(0.95, Math.max(0.05, o.spring?.z ?? 0.28)), od = om * Math.sqrt(1 - ze * ze), DT = EVERY / HZ;
  const N = Math.max(4, Math.min(90, Math.ceil(4 / (ze * om) / DT))), spring = new Float64Array(N);
  let sum = 0;
  for (let k = 0; k < N; k++) sum += spring[k] = Math.exp(-ze * om * (k + 0.5) * DT) * Math.sin(od * (k + 0.5) * DT);
  for (let k = 0; k < N; k++) spring[k] /= sum;
  const top = Math.atan2(od, ze * om) / od, peak = Math.exp(-ze * om * top) * Math.sin(od * top);           // the first swing after a kick, as 1
  const lean = ((o.lean ?? 1) * 8e-4) / UK, limit = tilt / Math.max(1, w / 2);
  // ---- the ground
  const J = typeof o.joints === 'number' ? { every: o.joints } : o.joints ?? null, kick = J ? J.kick ?? UK : 0, jAt = J ? J.at ?? 0 : 0;
  const ground = o.ground ?? null;
  if (ground && typeof ground !== 'function') throw new Error('createVehicle: `ground` is a function x => px the ground is higher there (roughRoad makes one)');
  // ---- the way
  const ends = o.span ?? (lead && lead.span ? lead.span : null), span = ends ? Math.abs(ends[1] - ends[0]) : 0, x0 = ends ? Math.min(ends[0], ends[1]) : 0;
  const fn = typeof o.x === 'function' ? o.x : null, start = lead ? 0 : fn ? fn(0) : /** @type {number} */ (o.x ?? 0), rate = typeof o.speed === 'number' ? o.speed : 0;
  const table = Array.isArray(o.speed) && o.speed.length ? o.speed : null, nt = table ? table.length : 0, tt = new Float64Array(nt + 1), tv = new Float64Array(nt + 1), ts = new Float64Array(nt + 1);
  if (table) for (let i = 0; i < nt; i++) {
    tt[i] = table[i][0]; tv[i] = table[i][1];
    if (i && !(tt[i] >= tt[i - 1])) throw new Error('createVehicle: the rows of `speed` are [second, px/s], in rising seconds');
  }
  // (all floats live in typed arrays: one held in a closure or handed to a call that is not inlined is a heap number)
  // L: the loop this holds for, seconds the rows take (0 = they do not start again), px a round of them, the trim of the speed, px gone
  // at second 0, the joints as the loop has them, the speed wanted and had, the place given, the second it is. IO: a second in, a place out
  const L = new Float64Array(10), LT = 0, ROUND = 1, WAY = 2, TRIM = 3, ZERO = 4, JOINT = 5, WANT = 6, RAN = 7, GIVEN = 8, CLOCK = 9, IO = new Float64Array(2);
  let driven = false, given = false, faceNow = o.face === -1 ? -1 : 1, seen = false;
  /** is its way a function of time? (a follower's is, while its leader's is) */
  const timed = () => (driven ? false : lead ? !!lead.timed : !!fn || o.speed !== undefined);
  /** IO[1] = px gone at second IO[0] of the rows, or at an even speed, before the trim */
  const gone = () => {
    let t = IO[0], laps = 0;
    if (!table) { IO[1] = rate * t; return; }
    if (L[ROUND] > 0) { laps = Math.floor((t - tt[0]) / L[ROUND]); t -= laps * L[ROUND]; }
    const n = L[ROUND] > 0 ? nt + 1 : nt;
    let i = 1;
    if (t <= tt[0]) { IO[1] = laps * L[WAY] + tv[0] * (t - tt[0]); return; }
    while (i < n && tt[i] < t) i++;
    if (i >= n) { IO[1] = laps * L[WAY] + ts[n - 1] + tv[n - 1] * (t - tt[n - 1]); return; }
    const u = t - tt[i - 1], d = tt[i] - tt[i - 1];
    IO[1] = laps * L[WAY] + ts[i - 1] + tv[i - 1] * u + (d > 0 ? ((tv[i] - tv[i - 1]) * u * u) / (2 * d) : 0);
  };
  /** IO[1] = x of the body's middle at second IO[0], not wrapped into the span */
  const way = () => {
    if (lead) IO[1] = lead.way(IO[0]) - gapX * faceNow; else if (fn) IO[1] = fn(IO[0]);
    else { gone(); IO[1] = start + (IO[1] - L[ZERO]) * L[TRIM]; }
  };
  const wayAt = (/** @type {number} */ t) => { IO[0] = t; way(); return IO[1]; };
  /** once per loop length: how often what turns or repeats fits into it */
  const setLoop = (/** @type {number} */ T) => {
    L[LT] = T; L[TRIM] = 1; L[ROUND] = 0; L[JOINT] = J ? Math.max(4, J.every) : 0;
    if (table) {
      const every = T > 0 ? T : o.every ?? 0;
      if (every > 0) {
        if (tt[nt - 1] - tt[0] > every + 1e-9) throw new Error(`createVehicle: the rows of \`speed\` last ${tt[nt - 1] - tt[0]} s, longer than ${every} s, after which they start again`);
        L[ROUND] = every;
      }
      tt[nt] = tt[0] + L[ROUND]; tv[nt] = tv[0];
      for (let i = 1; i <= nt; i++) ts[i] = ts[i - 1] + ((tv[i] + tv[i - 1]) / 2) * (tt[i] - tt[i - 1]);
      L[WAY] = ts[nt];
    }
    IO[0] = 0; gone(); L[ZERO] = IO[1];
    let D = 0;
    if (T > 0 && timed()) {
      if (span && !lead && !fn) { IO[0] = T; gone(); const d = Math.abs(IO[1] - L[ZERO]); if (d > 1e-6) L[TRIM] = (Math.max(1, Math.round(d / span)) * span) / d; }
      D = Math.abs(wayAt(T) - wayAt(0));
      if (span && Math.abs(D / span - Math.round(D / span)) > 1e-6) throw new Error(`createVehicle: it goes ${D.toFixed(1)} px a loop, which is no whole number of spans of ${span} px`);
    }
    const whole = D > 1e-6;
    if (whole && J) L[JOINT] = D / Math.max(1, Math.round(D / L[JOINT]));
    // radians a wheel turns per px: whole parts of itself per loop
    for (let i = 0; i < nw; i++) turns[i] = whole ? (Math.max(1, Math.round((D / (TAU * wr[i])) * sym[i])) * TAU) / (sym[i] * D) : 1 / wr[i];
  };
  // ---- its past: where it was, and how high the ground under each axle, at each of the last ticks. A tick on, one more is worked
  // out; anywhere else in time all of them are, at the same seconds, so a frame opened cold is the frame played to
  const RING = (N + 2) * EVERY, ring = new Float64Array(RING), high = new Float64Array(RING * ns), now = new Float64Array(2), W = new Float64Array(N + 2), R = new Float64Array(3), Y = 0, Q = 1, ON = 2;
  let head = 0, tick = NaN;
  const wrap = (/** @type {number} */ x) => (span ? x0 + (x - x0) - Math.floor((x - x0) / span) * span : x);
  /** the place IO[1] goes into the ring */
  const push = () => {
    head = head + 1 === RING ? 0 : head + 1;
    const x = ring[head] = IO[1];
    if (ground) for (let i = 0; i < ns; i++) high[head * ns + i] = ground(wrap(x + sup[i] * faceNow));
  };
  /** the past up to second v[CT] @param {Float64Array} v */
  const look = (v) => {
    const t = v[CT], i = Math.round(t * HZ), on = Math.abs(t * HZ - i) < 1e-6;
    if (on && i === tick) return;
    if (on && i === tick + 1) {
      IO[0] = i / HZ;
      if (lead && lead.now && lead.now[1] === i) IO[1] = lead.now[0] - gapX * faceNow; else way();
      push();
    } else for (let j = RING - 1; j >= 0; j--) { IO[0] = on ? (i - j) / HZ : t - j / HZ; way(); push(); }
    tick = on ? i : NaN;
  };
  /** the body on its spring: R[Y] px down, R[Q] px down per px to the right */
  const ride = () => {
    for (let k = 0; k < N + 2; k++) { const i = head - k * EVERY; W[k] = ring[i < 0 ? i + RING : i]; }
    let y = 0, q = 0, n = 0;
    const j = L[JOINT];
    for (let k = 0; k < N; k++) {
      const s = W[k], s1 = W[k + 1];
      if (lean !== 0) q -= spring[k] * lean * ((s - 2 * s1 + W[k + 2]) / (DT * DT));
      let r = head - k * EVERY;
      if (r < 0) r += RING;
      for (let i = 0; i < ns; i++) {
        const d = sup[i] * faceNow, off = d - mid * faceNow;
        if (ground) { const g = spring[k] * high[r * ns + i]; y -= g / ns; if (wide > 0) q -= (g * off) / wide; }
        if (j > 0 && s !== s1) {
          const a = Math.floor((s + d - jAt) / j), b = Math.floor((s1 + d - jAt) / j);
          if (a === b) continue;
          // it crossed one between the two samples: how long ago to the fraction, and how fast
          const at = Math.max(a, b) * j + jAt, u = (s + d - at) / (s - s1), t = (k + u) * DT, fast = Math.min(1, Math.abs(s - s1) / (DT * 24 * UK));
          const g = (kick * fast * Math.exp(-ze * om * t) * Math.sin(od * t)) / (peak * nod);
          y += g / ns; if (wide > 0) q += (g * off) / wide;
          if (t * HZ < 1) n++;
        }
      }
    }
    R[Y] = y; R[Q] = Math.max(-limit, Math.min(limit, q)); R[ON] = n;
  };
  const pos = new Float32Array(4), bounds = new Float32Array(4), stat = new Float32Array(2), TD = new Float64Array(1), A = new Float64Array(nw);
  let reach = w / 2, tall = h + rise, line = yLine;
  for (let i = 0; i < nw; i++) { reach = Math.max(reach, Math.abs(wdx[i]) + wr[i] * 1.5); tall = Math.max(tall, wr[i] * 2 + wup[i]); }
  reach += pad;
  /** everything where it is now; stat[0] = px it moved */
  const place = () => {
    ride();
    const s = W[0], px = pos[0], py = pos[1], X = Math.round(wrap(s));
    pos[0] = X; pos[1] = line - h + (h >> 1) - rise + Math.round(R[Y]); pos[2] = (W[0] - W[1]) / DT; pos[3] = 0;
    now[0] = s; now[1] = tick;
    for (let i = 0; i < nw; i++) {
      const k = wheels[i];
      A[i] = wph[i] + s * turns[i];
      k.moveTo((X + Math.round(wdx[i]) * faceNow) | 0, (line - 1 - whole[i] - Math.round(wup[i] + (ground ? high[head * ns + i] : 0))) | 0);
      k.roll(A, i);
    }
    B.tilt[0] = Math.round(R[Q] * 4096);
    bounds[0] = X - reach; bounds[1] = line - tall - pad; bounds[2] = reach * 2; bounds[3] = tall + pad * 2;
    stat[0] = Math.abs(X - px) + Math.abs(pos[1] - py);
  };
  /** which way it faces (`flip`): the way it goes, or went last: a frame opened cold faces as one played to */
  const turnBody = () => {
    if (!o.flip) return;
    let d = ring[head] - ring[head ? head - 1 : RING - 1];
    if (d === 0 && timed()) for (let k = 1; d === 0 && k < 60; k++) d = ring[head] - wayAt(now[1] / HZ - k * 0.25);
    if (d !== 0) faceNow = d < 0 ? -1 : 1;
  };
  /** where a leader stands, not wrapped into its span */
  const leadX = () => (lead.now ? lead.now[0] : lead.pos ? lead.pos[0] : lead.x) - gapX * faceNow;
  /** at second 0, or where it was put */
  const begin = () => {
    tick = NaN;
    if (timed()) { now[1] = 0; look(V0); } else { IO[1] = lead ? leadX() : start; for (let j = 0; j < RING; j++) push(); }
    turnBody(); place();
  };
  /** from a function of time to a thing one drives: it keeps its place and its way */
  const take = () => { if (!driven) { driven = true; L[RAN] = (W[0] - W[1]) / DT; } };
  /** one tick of the way */
  const run = (/** @type {number} */ dt, /** @type {LiveCtx} */ ctx) => {
    if (ctx.v[CLOOP] !== L[LT] || !seen) { seen = true; tick = NaN; setLoop(ctx.v[CLOOP]); }
    if (timed()) { look(ctx.v); now[1] = tick; }
    else if (ctx.v[CT] < L[CLOCK]) {                             // a loop starts again: so does what is driven in it, without a past
      IO[1] = lead ? leadX() : given ? L[GIVEN] : start; L[RAN] = 0;
      for (let j = 0; j < RING; j++) push();
    } else if (dt > 0) {
      IO[1] = ring[head]; tick = NaN;
      if (given) IO[1] = L[GIVEN];
      else if (lead) IO[1] = leadX();
      else {
        const want = L[WANT], ran = L[RAN], a = (Math.abs(want) < Math.abs(ran) || want * ran < 0 ? o.brake ?? 180 * UK : o.accel ?? 90 * UK) * dt;
        L[RAN] = ran + Math.max(-a, Math.min(a, want - ran)); IO[1] += L[RAN] * dt;
      }
      push();
    }
    L[CLOCK] = ctx.v[CT];
    turnBody(); place();
  };
  const kit = {
    kind: 'vehicle', bounds, count: 1 + nw, reactive: false, stat, pos, w, h, wheels, span: ends, always: true,
    get face() { return faceNow; },
    get lit() { return B.lit(); },
    /** px/s now, + = to the right */
    get speed() { return (W[0] - W[1]) / DT; },
    /** px/s² now */
    get accel() { return (W[0] - 2 * W[1] + W[2]) / (DT * DT); },
    /** px of y per px of x, + = the right end lower */
    get slope() { return B.tilt[1] / 4096; },
    /** axles that crossed a joint in this tick */
    get clacks() { return R[ON]; },
    /** px from one joint to the next, as the loop has it */
    get joints() { return L[JOINT]; },
    /** x of the body's middle at second t, not wrapped into the span (driven: where it is now) @param {number} t */
    way(t) { return timed() ? wayAt(t) : ring[head]; },
    /** true while its way is a function of time */
    get timed() { return timed(); },
    /** [x not wrapped, the tick it is of] */ now,
    carry: B.carry, tie: B.tie, lights: B.lights, sync: B.sync, styles: B.styles, arts: B.arts, attach: B.attach, detach: B.detach,
    /** px the body is lower at dx px from its middle than in it @param {number} dx */
    lift(dx) { return B.lift(Math.round(dx) * faceNow); },
    /** Where the px (dx, dy) from the body's middle is now → out @param {number} dx @param {number} dy @param {Float32Array | number[]} out */
    point(dx, dy, out) { const q = Math.round(dx) * faceNow; out[0] = pos[0] + q; out[1] = pos[1] + Math.round(dy) + B.lift(q); return out; },
    /** Head for v px/s from now on (it gathers and loses speed by `accel` and `brake`). @param {number} v */
    drive(v) { take(); given = false; L[WANT] = v; },
    /** A place of your own, every tick: the body's middle, and the ground line under it. @param {number} x @param {number} [y] */
    moveTo(x, y) { take(); given = true; L[GIVEN] = x; if (y !== undefined) line = Math.round(y); },
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) { run(dt, ctx); B.step(dt, ctx, pos[0] | 0, pos[1] | 0, faceNow); stat[0] += B.moved[0]; for (let i = 0; i < nw; i++) wheels[i].update(dt, ctx); },
    /** out of view: its place, and what it carries that must go on @param {number} dt @param {LiveCtx} ctx */
    tick(dt, ctx) { run(dt, ctx); B.tick(dt, ctx, pos[0] | 0, pos[1] | 0, faceNow); },
    /** @param {any} b @param {LiveCtx} ctx @param {0|1} ps */
    draw(b, ctx, ps) { for (let i = 0; i < nw; i++) wheels[i].draw(b, ctx, ps); B.draw(b, ctx, ps, pos[0] | 0, pos[1] | 0, faceNow, kit); },
    /** @param {any} fx @param {LiveCtx} ctx */
    drawFx(fx, ctx) {
      if (LAID !== null && !(kit.plane && kit.plane.behind)) { const X = pos[0] | 0; WHERE.fx = fx; bodyShadow(WHERE, LAID[faceNow < 0 ? 1 : 0], X, line - 1 - (ground ? Math.round(ground(X)) : 0), ZL, o.shadow, w); }
      B.drawFx(fx, ctx, pos[0] | 0, pos[1] | 0, faceNow);
    },
    reset() { driven = given = seen = false; faceNow = o.face === -1 ? -1 : 1; line = yLine; L[WANT] = L[RAN] = L[CLOCK] = 0; setLoop(L[LT]); begin(); B.at[0] = pos[0]; B.at[1] = pos[1]; B.reset(); stat[0] = 0; },
    // what a createPart asks of its parent
    td: TD, settle() {}, angleAt: () => 0, loopVer: 0,
  };
  setLoop(0); begin();
  B.owner = kit;
  onPlane(/** @type {any} */ (kit), o.plane, pos);
  B.at[0] = pos[0]; B.at[1] = pos[1]; B.at[2] = faceNow; B.tilt[1] = B.tilt[0];
  B.paint();
  return /** @type {any} */ (kit);
}
