// @ts-check
// anim/winged-move — HOW A BODY WITH WINGS MOVES (body/winged.js): from pose to pose on its perch, on foot, take off, fly, land. In the
// air everything it does follows from the way it flies: it noses up in a climb and beats harder, glides where the way
// falls, leans into a turn, gathers itself before it leaves and brakes with wings and tail before it stands.
//
//   LIVE   const M = bird.live({ x: 120, y: 200 });                       // y: the ground or the branch under its feet
//          M.go('preen', 0.4);  M.fly(300, 140);  M.walk(24, { to: 60 }) …
//          each fixed tick: M.step(1 / 60);          in render: M.draw(r);
//   LOOP   const trip = bird.take({ T: 10, x: 120, y: 200, cues: [
//            { t: 0.6, pose: 'look', in: 0.2 }, { t: 1.6, fly: [330, 150], in: 2.2 }, { t: 4.4, pose: 'preen', in: 0.3 },
//            { t: 6.4, fly: [120, 200], in: 2.4 }, { t: 9.4, face: 1 }] });
//          in render: trip.at(r.time).draw(r);       // a pure function of t; trip.seam is 0 when it closes
//   ALWAYS IN THE AIR   cues: [{ t: 0, path: P, in: 8 }] with T 8 and a createPath() that ends where it starts (path.js: .circle, .curve):
//            it neither leaves nor lands, the beats come out whole, the loop closes
//
// LIVE     live({ x: 0, y: 0, face: 1, pose: 'perch', life: 1, seed: 0, ground, hold })   ground: the row its shadow falls on, a number or
//            (x) => row (none); seen from above, how many px over the ground it flies ·
//            hold: ticks a picture stays, 1, under 48 px 2 (half the cost); on its feet its place stays with it, in the air it moves every tick
//   go(pose, seconds = 0.35)   into a pose of anim/winged-poses.js, the row's or your own, on the ground
//   face(−1 | 1, seconds)      a turn on the spot with a small hop (row `turn`, 0.26 s); seen from above: face(radians), 1 and −1 still right and left
//   walk(speed, { to })        px/s on foot, as the row's `walk` says: { stride, lift, nod, waddle, hop }. to: x where it stops
//   fly(x, y, { in, speed, land: true, high, depth })   up, over and down on that place. in: seconds, or speed px/s (the row's
//            `flight.speed` spans a second) · high: px the way rises over its higher end · land false: it stays there in the air
//   follow(path, { in, speed, land, depth, beats })   along the line of a createPath() that starts where it is, or along a function of time
//            (u 0..1) => [x, y]: a key loop, u => keyLoopAt(K, u, OUT). One that ends where it began is flown round and round
//   depth    0 (1 when seen from above): the share of the way up and down the picture that is distance and not height. A circle
//            (createPath({ from: [cx + 70, cy] }).circle(cx, cy, 70, 16)) flown level: depth 1, and it leans in and shows itself from all sides
//   add(pose fields, { in: 0.15, hold: 0.6, out: 0.2 })   on top of what it does: a look, a call, a wing stretched
//   step(dt) · draw(r, dy, z, name) · x, y, yaw, flying, still · reset(x, y, face, pose)
//   life     1: it breathes, blinks and turns its head in jerks, as birds do; 0 none
//
// THE ROW SAYS HOW: beat (anim/winged-poses.js) · flight { speed: spans a second (2.6), run: [beats, rests]: so many beats, then as
//   many held on spread wings, glide: 0..1 how readily it glides (0.7), wander: a flight that wavers, share of the span,
//   hover: true: it stands in the air when it stops } · walk · turn · metres: span in life, which says how far it leans
//
// TAKE     take({ T, x, y, face, pose, cues, life, seed, ground, hold })   plays the cues once, keeps every tick (9 KB a second) and gives
//   them back by time. A cue: { t, … } with pose + in · face + in · gait: 'walk' + speed + to · fly: [x, y] + in + high + land + depth ·
//   path + in + land + depth + beats · add + in + hold + out. It closes when it ends where and as it began. A flock may share one body.
//
// Deterministic; a step costs 0.002 ms. The cost is in the pictures the body has not drawn yet (anim/winged.js).

import { takes, wordOf } from '../core/options.js';
import { fields } from '../body/shared.js';
import { WV, wingedPose, wingedBeat, wingedBeatData } from './winged-poses.js';
import { bent, lineAt, lineFrom, linePoint } from '../path/shared.js';
import { hash2 } from '../core/rng.js';
import { clamp } from '../core/math.js';

const PI = Math.PI, TAU = PI * 2, RAD = PI / 180;
const smooth = (/** @type {number} */ t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** an angle the short way round, −π … π */
const near = (/** @type {number} */ a) => a - Math.round(a / TAU) * TAU;

const LIVE = takes('winged: live', 'x y face pose life seed ground hold loop'), TAKE = takes('winged: take', 'T x y face pose cues life seed ground hold');
const CUE = fields('winged', 't in pose face gait speed to fly path add hold out high dip land depth beats wind then via round', 'a cue');
/** the row of the ground at a column @param {any} g @param {number} x */
const rowAt = (g, x) => (typeof g === 'function' ? g(x) : g);

/**
 * The live motion of one body (header: LIVE).
 * @param {any} W the body
 * @param {{ x?: number, y?: number, face?: number, pose?: string | any, life?: number, seed?: number, ground?: number | ((x: number) => number), hold?: number, loop?: number }} [o] loop: seconds after which breath, blinks and looks repeat (a take sets it)
 */
export function liveWinged(W, o = {}) {
  LIVE(o);
  const row = W.row, N = WV.SIZE, k = W.k, span = W.span, fl = { speed: 2.6, glide: 0.7, wander: 0, ...(row.flight ?? {}) }, wk = { stride: 1.5, lift: 0.3, nod: 7, waddle: 0, hop: false, ...(row.walk ?? {}) };
  const beat = wingedBeatData(row.beat ?? 'steady'), seed = o.seed ?? 0, loop = o.loop ?? 0, life = o.life ?? 1, legs = row.legs ? [row.legs].flat()[0] : null, leg = legs ? (legs.len[0] + legs.len[1]) * k : 2;
  const above = Math.abs(W.slant) > 0.6, down = W.slant < 0 ? -1 : 1, grav = (9.8 * span) / (row.metres ?? 1);
  const A = new Float64Array(N), B = new Float64Array(N), C = new Float64Array(N), V = new Float64Array(N), G = new Float64Array(N), S = linePoint(), S2 = linePoint();
  // x, y of the feet · yaw · blend: at, seconds · turn: from, to, at, seconds · clock · px on foot · speed on foot, to · lift
  const hold = new Float64Array(2), from = new Float64Array(2), swing = new Uint8Array(2);
  const s = new Float64Array(16), X = 0, Y = 1, YAW = 2, K = 3, KD = 4, YA = 5, YB = 6, TT = 7, TD = 8, CLOCK = 9, WAY = 10, V_ = 11, TO = 12, LIFT = 13, SINCE = 14, OVER = 15;
  /** @type {any[]} */ const adds = [];
  /** the flight it is on @type {any} */ let F = null;
  let hover = false, count = 0, shown = false, yawNow = 0, atX = 0, atY = 0; const keep = holdOf(W, o.hold), SHOWN = new Float64Array(N);
  const FLARE = W.poseOf('flare'), PERCH = W.poseOf('perch'), GLIDE = W.poseOf('glide'), CROUCH = W.poseOf('crouch');
  const every = (/** @type {number} */ e) => (loop > 0 ? loop / Math.max(1, Math.round(loop / e)) : e);
  const mixInto = (/** @type {Float64Array} */ a, /** @type {Float64Array} */ b, /** @type {number} */ w) => { if (w > 0) for (let i = 0; i < N; i++) a[i] += (b[i] - a[i]) * w; };
  const begin = (/** @type {string | any} */ pose, /** @type {number} */ seconds) => { A.set(C); B.set(W.poseOf(pose)); s[K] = 0; s[KD] = Math.max(1 / 60, seconds); };

  /**
   * Where and how it flies `t` seconds into flight f: x, y, yaw in s, the pose in G. Nothing is carried from tick to tick.
   * @param {any} f @param {number} t
   */
  function air(f, t) {
    const D = f.dur, a = f.leaves ? Math.min(0.55, D * 0.35) : 0, b = f.land ? Math.min(0.7, D * 0.35) : 0, q = clamp(t, 0, D); let v = f.P ? f.P.len / (D - a / 2 - b / 2) : 0;
    /** where it is: e px along the path, or e seconds into a way that is a function of time @param {import('../path/shared.js').LinePoint} out @param {number} e */
    const at = (out, e) => { if (f.P) return lineAt(out, f.P, f.round ? e - Math.floor(e / f.P.len) * f.P.len : clamp(e, 0, f.P.len)); const z = f.round ? e - Math.floor(e / D) * D : clamp(e, 0, D); XY[0] = XY[1] = 0; const r = f.at(z / D, XY) ?? XY; out.x = r[0]; out.y = r[1]; return out; };
    const d = f.P ? (q < a ? (0.5 * v * q * q) / a : q > D - b ? f.P.len - (0.5 * v * (D - q) * (D - q)) / b : v * (q - a / 2)) : q;
    if (!f.P) { at(S, q - 0.05); at(S2, q + 0.05); v = Math.hypot(S2.x - S.x, S2.y - S.y) * 10; }
    // the stretch it looks along to know which way it goes: px of a path, or seconds
    const half = f.P ? Math.max(3, span * 0.3) : 0.12, px = f.P ? 1 : Math.max(1, v);
    /** the way it points round d, from a stretch of the path as long as its wings @param {number} e */
    const way = (e) => {
      at(S, e - half); at(S2, e + half); let dx = S2.x - S.x, dy = S2.y - S.y; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const back = dy * f.depth, yaw = f.depth > 0 ? Math.atan2((back / Math.max(0.12, Math.abs(W.slant))) * down, dx) : Math.acos(clamp(dx * 2.2, -1, 1)) * (f.via ?? 1);
      WAYS[0] = yaw; WAYS[1] = Math.atan2(-dy * (1 - f.depth), Math.max(0.2, Math.hypot(dx, back)));
    };
    way(d + half * 0.83); const y1 = WAYS[0]; way(d - half * 0.83); const turn = near(y1 - WAYS[0]) / Math.max(1, half * 1.66 * px); way(d); const yaw = WAYS[0], climb = WAYS[1];
    at(S, d);
    const wob = fl.wander * span * smooth(q / 0.4) * smooth((D - q) / 0.5 + (f.land ? 0 : 1)), w1 = (TAU * Math.max(1, Math.round(D * 0.7)) * q) / D + seed, w2 = (TAU * Math.max(2, Math.round(D * 1.6)) * q) / D + seed * 1.7;
    s[X] = S.x + wob * (Math.sin(w1) - Math.sin(seed)) * 0.7; s[Y] = S.y + wob * (Math.sin(w2) * 0.6 + Math.cos(w1) * 0.4 - Math.sin(seed * 1.7) * 0.6 - Math.cos(seed) * 0.4); s[YAW] = yaw;
    s[OVER] = (f.leaves ? smooth(q / 0.7) : 1) * (f.land ? smooth((D - q) / 0.7) : 1);
    // the beat: so many whole ones in the flight; it rests on spread wings where the way falls, and between two runs of beats
    const ph = (f.beats * q) / D, rise = Math.sin(climb), run = fl.run, off = run ? (() => { const n = run[0] + run[1], p = ph - Math.floor(ph / n) * n; return smooth((p - run[0]) * 3) * smooth((n - p) * 3); })() : 0;
    const start = f.leaves ? 1 - smooth((q - 0.25) / 0.5) : 0, end = f.land ? smooth(1 - (D - q) / 0.46) : 0, still = Math.max(off * (1 - clamp(rise * 4, 0, 1)), fl.glide * smooth((-rise - 0.06) * 5)) * (1 - start), effort = 1 + 0.3 * clamp(rise * 1.6, 0, 1) + 0.25 * start;
    G.set(GLIDE);
    if (row.beat !== null) f.bob = wingedBeat(G, beat, ph, (1 - still) * (1 - end * 0.35), Math.min(1.35, effort)) * beat.bob * k; else f.bob = 0;
    G[WV.PITCH] += climb * 0.72 + 0.1 * start; G[WV.TAIL] -= climb * 0.12;
    G[WV.BANK] = clamp(Math.atan((v * v * turn) / grav + turn * span * 0.45), -1.05, 1.05); G[WV.SPREAD] = Math.max(G[WV.SPREAD], Math.min(1, Math.abs(G[WV.BANK]) * 1.2));
    // the legs push off, then are drawn up
    if (f.leaves) { const w = 1 - smooth(q / 0.42); G[WV.REACH] += (1.75 - G[WV.REACH]) * w; G[WV.TUCK] += (1 - G[WV.TUCK]) * w; }
    if (end > 0) {
      const up = G[WV.UP], hand = G[WV.HAND], bend = G[WV.BEND]; mixInto(G, FLARE, end); G[WV.UP] = FLARE[WV.UP] * end + up * (1 - end * 0.6); G[WV.HAND] += hand * 0.4 * end; G[WV.BEND] = bend;
      // the last tenth of a second: the feet are under it
      const w = smooth(1 - (D - q) / 0.12); G[WV.REACH] += (1.5 - G[WV.REACH]) * w; G[WV.PITCH] += (PERCH[WV.PITCH] - G[WV.PITCH]) * w * 0.6;
    }
    return yaw;
  }
  const WAYS = new Float64Array(2), XY = new Float64Array(8);

  const M = {
    W, row, get x() { return s[X]; }, set x(v) { s[X] = v; }, get y() { return s[Y]; }, set y(v) { s[Y] = v; }, get yaw() { return s[YAW]; }, get flying() { return F !== null || hover; }, get facing() { return Math.cos(s[TD] > 0 ? s[YB] : s[YAW]) >= 0 ? 1 : -1; },
    /** nothing left to do */ get still() { return !F && !hover && s[K] >= 1 && s[TD] === 0 && s[V_] === 0 && adds.length === 0; },
    /** Put it there at once. @param {number} x @param {number} y @param {number} [face] −1, 1; radians when seen from above @param {string | any} [pose] */
    reset(x, y, face = 1, pose = 'perch') {
      s.fill(0); s[X] = x; s[Y] = y; s[YAW] = above ? (face === 1 ? 0 : face === -1 ? PI : face) : face < 0 ? PI : 0; s[YB] = s[YAW]; s[K] = 1; s[KD] = 1; s[TO] = NaN; F = null; hover = false; adds.length = 0;
      B.set(W.poseOf(pose)); A.set(B); C.set(B); V.set(B); return M;
    },
    /** Into a pose on the ground. @param {string | any} pose @param {number} [seconds] */
    go(pose, seconds = 0.35) { if (!F) { begin(pose, seconds); s[V_] = 0; hover = false; } else F.then = pose; return M; },
    /** Turn on the spot. @param {number} face −1, 1; radians when seen from above @param {number} [seconds] */
    face(face, seconds = row.turn ?? 0.26) {
      const to = above ? (face === 1 ? 0 : face === -1 ? PI : face) : face < 0 ? PI : 0, d = near(to - s[YAW]);
      if (Math.abs(d) < 1e-6) return M;
      // (the half turn goes by the front, so that a face is seen)
      s[YA] = s[YAW]; s[YB] = s[YAW] + (Math.abs(Math.abs(d) - PI) < 1e-6 && !above ? (Math.cos(s[YAW]) > 0 ? PI : -PI) : d); s[TT] = 0; s[TD] = seconds; return M;
    },
    /** Go on foot. @param {number} speed px/s @param {{ to?: number }} [q] to: the x it stops at */
    walk(speed, q) {
      if (F) return M;
      if (s[V_] === 0) { s[WAY] = 0.62 * wk.stride * leg; for (let f = 0; f < 2; f++) { hold[f] = V[WV.FEET + f * 2]; swing[f] = 0; } }
      s[V_] = Math.abs(speed); s[TO] = q?.to ?? NaN; if (q?.to !== undefined && !above && Math.abs(q.to - s[X]) > 0.5) M.face(q.to > s[X] ? 1 : -1, 0.16); begin('perch', 0.2); return M;
    },
    /** Up and over to a place. @param {number} x @param {number} y @param {any} [q] */
    fly(x, y, q = {}) {
      const x0 = s[X], y0 = s[Y], P = lineFrom(x0, y0, 160), dx = x - x0, dist = Math.hypot(dx, y - y0), high = q.high ?? Math.max(span * 0.35, Math.abs(dx) * 0.2), land = q.land !== false;
      if (above) { const n = Math.min(dist * 0.18, span), c = -(y - y0) / (dist || 1), e = dx / (dist || 1); bent(P, x0 + dx * 0.5 + c * n, y0 + (y - y0) * 0.5 + e * n, x, y, 48); }
      else {
        // it leaves steeply, and comes in from a little under the place it will stand on
        const top = Math.min(y0, y) - high, mx = x0 + dx * 0.5, dip = q.dip ?? Math.min(span * 0.12, Math.abs(dx) * 0.06);
        bent(P, x0 + dx * 0.16, top, mx, top, 40); bent(P, x0 + dx * 0.8, land ? y + dip - high * 0.12 : top, x, y, 48);
      }
      return M.follow(P, { ...q, land });
    },
    /** Along a path that starts where it is, or a way that is a function of time: (u 0..1, out) => out[0], out[1] or [x, y]. @param {import('../path/shared.js').Line | ((u: number, out: Float64Array) => any)} way @param {any} [q] */
    follow(way, q = {}) {
      const fn = typeof way === 'function' && !(/** @type {any} */ (way).s) ? way : null, P = /** @type {any} */ (fn ? null : way), ends = [0, 0, 0, 0]; if (fn) for (const e of [0, 1]) { const r = fn(e, XY) ?? XY; ends[e * 2] = r[0]; ends[e * 2 + 1] = r[1]; } else { const n = P.n - 1; ends[0] = P.x[0]; ends[1] = P.y[0]; ends[2] = P.x[n]; ends[3] = P.y[n]; }
      const closed = Math.hypot(ends[2] - ends[0], ends[3] - ends[1]) < 1.5, round = q.round ?? (closed && q.land !== true), land = round ? false : fn ? q.land === true : q.land !== false, leaves = !round && !M.flying;
      const dur = q.in ?? Math.max(leaves && land ? 0.9 : 0.4, (P?.len ?? span * 6) / (q.speed ?? fl.speed * span) + (leaves ? 0.25 : 0) + (land ? 0.35 : 0)), run = fl.run ? fl.run[0] + fl.run[1] : 1;
      const beats = q.beats ?? (round && fl.run ? Math.max(1, Math.round((beat.hz * dur) / run)) * run : Math.max(1, Math.round(beat.hz * dur)));
      // a bird gathers itself first, wings half open; what goes round for ever or is in the air already does not
      const wind = leaves ? q.wind ?? row.wind ?? 0.16 : 0;
      F = { P, at: fn, dur: Math.max(0.2, dur - wind), beats, land, leaves, round, depth: q.depth ?? (above ? 1 : 0), t: 0, wind, bob: 0, then: q.then ?? 'perch', via: q.via === 'back' ? -1 : 1, first: true };
      A.set(C); s[V_] = 0; s[TD] = 0; hover = false; s[K] = 1;
      if (leaves && !above && P) { const d = (P.x[Math.min(P.n - 1, 12)] - P.x[0]) >= 0 ? 1 : -1; if (d !== M.facing) M.face(d, Math.max(0.12, F.wind)); }
      return M;
    },
    /** On top of what it does. @param {any} data fields of a pose @param {{ in?: number, hold?: number, out?: number }} [q] seconds */
    add(data, q) {
      const v = wingedPose(new Float64Array(N), row, { on: 'ground', ...data }), z = wingedPose(new Float64Array(N), row, { on: 'ground' }); for (let i = 0; i < N; i++) v[i] -= z[i];
      adds.push({ v, t: 0, a: q?.in ?? 0.15, h: q?.hold ?? 0.6, b: q?.out ?? 0.2 }); return M;
    },
    /** One fixed tick. @param {number} [dt] */
    step(dt = 1 / 60) { s[CLOCK] += dt; count++; if (count % keep === 0) shown = false; tick(dt); return M; },
    /** the pose it has now, written into the body @returns {any} */
    show() {
      const fresh = count % keep === 0 || !shown; if (fresh) { SHOWN.set(V); shown = true; yawNow = s[YAW]; }
      if (fresh || SHOWN[WV.AIR] >= 1) { atX = s[X]; atY = s[Y] - s[LIFT]; W.lift = s[LIFT]; }
      W.vec.set(SHOWN); W.pose.heading = yawNow; W.x = atX; W.y = atY; if (W.owner !== M) W.jump(); W.build(); W.owner = M; return M;
    },
    /** @param {any} r @param {number} [dy] px lower @param {number} [z] @param {string} [name] */
    draw(r, dy = 0, z, name) { M.show(); if (o.ground !== undefined) W.shade(r, atX, atY, above ? rowAt(o.ground, atX) * s[OVER] : rowAt(o.ground, atX)); W.draw(r, atX, atY + dy, z, name); return M; },
    /** px it is lifted over y: a hop, the rise and fall of the beat */ get lift() { return s[LIFT]; },
    /** numbers of one tick, for a take */ size: N + 5,
    save(/** @type {Float32Array} */ to, /** @type {number} */ at) { to[at] = s[X]; to[at + 1] = s[Y] - s[LIFT]; to[at + 2] = near(s[YAW]); for (let i = 0; i < N; i++) to[at + 3 + i] = V[i]; to[at + 3 + N] = s[OVER]; to[at + 4 + N] = s[LIFT]; },
  };

  function tick(/** @type {number} */ dt) {
    s[LIFT] = 0; s[OVER] = hover ? 1 : 0;
    if (s[TD] > 0) {
      s[TT] += dt; const t = s[TT] / s[TD]; s[YAW] = s[YA] + (s[YB] - s[YA]) * smooth(t); if (!above && !F) s[LIFT] += Math.max(1, leg * 0.35) * 4 * clamp(t, 0, 1) * (1 - clamp(t, 0, 1));
      if (t >= 1) { s[YAW] = near(s[YB]); s[TD] = 0; }
    }
    if (F) {
      F.t += dt; let t = F.t - F.wind;
      if (F.first) { t -= dt; F.t -= dt; F.first = false; }
      if (t < 0) { C.set(A); mixInto(C, CROUCH, smooth((F.t / F.wind) * 1.4)); C[WV.OPEN] = Math.max(C[WV.OPEN], 0.8 * smooth(F.t / F.wind - 0.2)); C[WV.UP] = 0.9 * smooth(F.t / F.wind); V.set(C); more(dt, false); return; }
      if (F.round) t -= Math.floor(t / F.dur + 1e-9) * F.dur;
      const yaw = air(F, Math.min(t, F.dur));
      if (s[TD] > 0) s[YAW] = s[YA] + (s[YB] - s[YA]) * smooth(s[TT] / s[TD]); else s[YAW] = yaw;
      C.set(G); if (F.leaves) { const w = 1 - smooth(t / 0.1); if (w > 0) { const u = C[WV.UP]; mixInto(C, CROUCH, w * 0.5); C[WV.OPEN] = 1; C[WV.UP] = u; } }
      s[LIFT] += F.bob * (F.land ? smooth((F.dur - t) * 3) : 1); V.set(C);
      if (!F.round && t >= F.dur - 1e-6) {
        const to = F.then, last = F; F = null; s[YAW] = above ? yaw : Math.cos(yaw) >= -1e-9 ? 0 : PI;
        if (last.land) { A.set(PERCH); mixInto(A, CROUCH, 0.7); A[WV.OPEN] = 1; A[WV.UP] = 0.75; A[WV.FAN] = 1; A[WV.SPREAD] = 1; C.set(A); V.set(C); B.set(W.poseOf(to)); s[K] = 0; s[KD] = 0.42; s[LIFT] = 0; } else { hover = true; s[SINCE] = 0; }
      }
      more(dt, true); return;
    }
    if (hover) {
      // it stands in the air where its flight ended
      s[SINCE] += dt; const hz = loop > 0 ? Math.round(beat.hz * loop) / loop : beat.hz; G.set(GLIDE); G[WV.PITCH] += fl.hover ? 0 : 0.5; const b = wingedBeat(G, beat, s[SINCE] * hz, 1, 1.1) * beat.bob * k; C.set(G); V.set(C); s[LIFT] += b; more(dt, true); return;
    }
    s[K] = Math.min(1, s[K] + dt / s[KD]);
    for (let i = 0; i < N; i++) C[i] = A[i] + (B[i] - A[i]) * ease(i, s[K]);
    for (let f = 0; f < 2; f++) { const at = WV.FEET + f * 2, q = clamp((s[K] - f * 0.45) / 0.5, 0, 1); C[at] = A[at] + (B[at] - A[at]) * smooth(q); if (Math.abs(B[at] - A[at]) * leg > 0.8) C[at + 1] += 0.22 * Math.sin(PI * q); }
    V.set(C);
    if (s[V_] > 0 && s[TD] === 0) foot(dt);
    more(dt, false);
  }
  /** head and neck go first, the wings close in the middle, the rest takes its time */
  function ease(/** @type {number} */ i, /** @type {number} */ q) { return i >= WV.NECK && i <= WV.TILT ? smooth(q * 1.7) : i === WV.EYE ? (q > 0.8 ? 1 : 0) : i === WV.GAPE ? smooth(q * 3) : smooth(q); }

  /** on foot: a foot that stands holds its place, the other swings past it to where the body will be. (hold, from: shares of a leg ahead of the root) */
  function foot(/** @type {number} */ dt) {
    const c = Math.cos(s[YAW]), step = wk.stride * leg; let d = s[V_] * dt; const left = s[TO] === s[TO] && !above ? (s[TO] - s[X]) * Math.sign(c || 1) : 1e9, stop = left <= d;
    if (stop) d = Math.max(0, left); s[WAY] += d; s[X] += above ? d * c : d * Math.sign(c || 1); if (above) s[Y] += d * Math.sin(s[YAW]) * Math.abs(W.slant);
    const ph = s[WAY] / step, half = (wk.stride / 2) * 0.62;
    if (wk.hop) { const p = ph - Math.floor(ph), u = clamp((p - 0.3) / 0.7, 0, 1), h = 4 * u * (1 - u); s[LIFT] += h * Math.max(1.4, leg * 0.7); V[WV.HIGH] = p < 0.3 ? 1 - 0.3 * Math.sin((PI * p) / 0.3) : 1; V[WV.FEET] = V[WV.FEET + 2] = p < 0.3 ? half * (0.5 - p / 0.3) : half * (u - 0.5); }
    else {
      for (let f = 0; f < 2; f++) {
        const p = ph + f / 2 - Math.floor(ph + f / 2), at = WV.FEET + f * 2; hold[f] -= d / leg;
        if (p >= 0.62) { if (!swing[f]) { swing[f] = 1; from[f] = hold[f]; } else from[f] -= d / leg; const u = (p - 0.62) / 0.38, to = Math.min(half + (1 - p) * wk.stride, left / leg); hold[f] = from[f] + (to - from[f]) * smooth(u); V[at + 1] = wk.lift * Math.sin(PI * u); } else { swing[f] = 0; V[at + 1] = 0; }
        V[at] = hold[f];
      }
      const n = Math.cos(TAU * 2 * ph); V[WV.NECK] -= wk.nod * RAD * n; V[WV.NECK + 1] += wk.nod * RAD * n * 1.4; V[WV.BANK] += wk.waddle * RAD * Math.sin(TAU * ph); V[WV.HIGH] -= 0.06 * (0.5 - 0.5 * n);
    }
    if (stop) { s[V_] = 0; C.set(V); begin('perch', 0.3); }
  }

  /** what is alive about it, and what has been laid on top */
  function more(/** @type {number} */ dt, /** @type {boolean} */ up) {
    if (life > 0 && !up && V[WV.EYE] < 0.5) {
      const t = s[CLOCK], E = every(1.9), q = Math.floor(t / E + 1e-9), n = loop > 0 ? Math.round(loop / E) : 1e9, pick = (/** @type {number} */ i) => { const j = loop > 0 ? ((i % n) + n) % n : i; return i <= 0 && !(loop > 0) ? 0 : (hash2(j, 3, seed + 5) - 0.5) * 2; }, f = t - q * E;
      // the head goes from one look to the next in a tenth of a second, and holds
      if (row.look !== 0 && s[V_] === 0) { const g = loop > 0 ? smooth(t / 0.3) * smooth((loop - t) / 0.3) : 1; V[WV.LOOK] += life * g * (row.look ?? 34) * RAD * (pick(q - 1) + (pick(q) - pick(q - 1)) * smooth(f / 0.1)); }
      const b = every(3.3), z = t - Math.floor(t / b + 1e-9) * b; if (row.blink !== false && z > b * 0.6 && z < b * 0.6 + 0.1) V[WV.EYE] = 1;
      V[WV.PUFF] += life * 0.18 * (Math.sin((TAU * t) / every(2.6)) > 0.2 ? 1 : 0);
    }
    for (let i = adds.length - 1; i >= 0; i--) {
      const a = adds[i]; a.t += dt; if (a.t >= a.a + a.h + a.b) { adds.splice(i, 1); continue; }
      const w = smooth(a.t / a.a) * (1 - smooth((a.t - a.a - a.h) / a.b)); for (let j = 0; j < N; j++) V[j] += a.v[j] * w;
    }
  }
  return M.reset(o.x ?? 0, o.y ?? 0, o.face ?? 1, o.pose ?? 'perch');
}

/** ticks a picture stays: a small body on twos, as one would draw it @param {any} W @param {number} [hold] */
const holdOf = (W, hold) => Math.max(1, Math.round(hold ?? (W.span < 48 ? 2 : 1)));

/**
 * A take: cues on a timeline, played once and kept, so that every moment is a pure function of t (header: LOOP, TAKE).
 * @param {any} W @param {{ T: number, x?: number, y?: number, face?: number, pose?: string | any, cues?: any[], life?: number, seed?: number, ground?: number | ((x: number) => number), hold?: number }} o
 */
export function takeWinged(W, o) {
  TAKE(o);
  const { T, cues: list = [], ...start } = o, n = Math.round(T * 60), cues = [...list].sort((a, b) => a.t - b.t);
  if (!(n > 0)) throw new Error('winged: take: T is the length of the take in seconds');
  for (const c of cues) CUE(c);
  const hold = holdOf(W, o.hold), M = liveWinged(W, { ...start, loop: T }), size = M.size, K = new Float32Array(n * size);
  let c = 0;
  for (let i = 0; i < n; i++) {
    for (; c < cues.length && cues[c].t * 60 <= i + 1e-6; c++) run(M, cues[c]);
    if (i > 0 || (cues.length && cues[0].t === 0)) M.step(1 / 60);
    M.save(K, i * size);
  }
  M.step(1 / 60);
  const end = new Float32Array(size); M.save(end, 0);
  // (all the pictures of the loop have room, or a long one would draw each of them again in every round)
  W.keep += Math.ceil(n / hold);
  let x = 0, y = 0, over = 0, was = -9;
  const take = {
    body: W, T, frames: n, get x() { return x; }, get y() { return y; },
    /** the largest difference between the frame after the last one and the first: 0 = the take is a loop */
    get seam() { let d = 0; for (let i = 0; i < size; i++) { const e = Math.abs(end[i] - K[i]); if (e > d) d = e; } return d; },
    /** Put the body where it is at time t. @param {number} t seconds; wraps at T */
    at(t) {
      let i = Math.round(t * 60) % n; if (i < 0) i += n;
      const h = (i - (i % hold)) * size, j = K[h + 3 + WV.AIR] < 1 ? h : i * size, d = Math.abs(i - was);
      x = K[j]; y = K[j + 1]; over = K[j + size - 2]; W.lift = K[j + size - 1]; W.pose.heading = K[h + 2]; for (let e = 0; e < WV.SIZE; e++) W.vec[e] = K[h + 3 + e];
      if (W.owner !== take || Math.min(d, n - d) > 6) W.jump();
      was = i; W.x = x; W.y = y; W.build(); W.owner = take; return take;
    },
    /** @param {any} r @param {number} [dy] px lower @param {number} [z] @param {string} [name] */
    draw(r, dy = 0, z, name) { if (W.owner !== take) take.at(was / 60); if (o.ground !== undefined) W.shade(r, x, y, Math.abs(W.slant) > 0.6 ? rowAt(o.ground, x) * over : rowAt(o.ground, x)); W.draw(r, x, y + dy, z, name); return take; },
  };
  return take.at(0);
}

/** @param {any} M @param {any} q */
function run(M, q) {
  if (q.pose !== undefined) { if (q.t === 0 && q.in === undefined) M.reset(M.x, M.y, M.facing, q.pose); else M.go(q.pose, q.in); }
  if (q.face !== undefined) M.face(q.face, q.in);
  if (q.gait !== undefined) { wordOf('winged: gait', q.gait, ['walk']); M.walk(q.speed ?? 24, q); }
  if (q.fly !== undefined) M.fly(q.fly[0], q.fly[1], q);
  if (q.path !== undefined) { if (typeof q.path !== 'function') { M.x = q.path.x[0]; M.y = q.path.y[0]; } M.follow(q.path, q); }
  if (q.add !== undefined) M.add(q.add, q);
}
