// @ts-check
// members/shared — what the ways that keep a shape have in common (folding, streaming, ranked, wheeling, roaming, shaped). A page does not import
// it; a way of your own does: flock(h, q, { kind, form }), and members/wheeling.js is the shortest to copy.
//
// The way says where each member belongs at every moment: form(X) gives { sow, rates, fly }. This file does the rest. In a loop they are drawn there, a
// pure function of t mod T. In play each flies to its place by the rules (members/flock.js), so they lag, crowd and recover. The two look
// alike, and both part round what is in the slots.
//
// THE KIT, whatever the way
//   attract(slot, x, y, r, k = 1)   those within r px gather round it; sweep k 0 .. 1 and they come one after another
//   repel(slot, x, y, r, k = 1)     they part round it · chase(slot, x, y, r): the same, and in play they bolt
//   clear(slot) · scatter(x, y, r)  one loud event, in play only: how many it met
//       slots 0 .. 7. x, y in px, or one function (t, out) in their place (a path). Set them again every tick when the thing moves. In a loop a thing
//       that moves needs the function, or its speed (px/s) as two more numbers
//   moveTo(x, y)   the middle of the shape; in play they fly there · density 0 .. 1: the share that is there, at any time (a slow machine)
//   x, y, vx, vy   Float32Array, px and px/s: the first `count` are there · lit: 0 .. 1, how stirred each is (emis.wake)
//   what the header of members.js says of every way, and the state methods of core/stitch.js, which also tells it the loop it has to fit
//
// EMIS { base 0, blink 0, wake 0: glow 0 .. 255 always, in flashes, where a slot stirs it; fade 1.2 s the wake lasts; every 3.6 s between flashes;
//   levels 4; gi 0: the light one feeds the global lighting, constant: their glow blooms but lights nothing, else the walls would flicker }
//
// COST a tick, drawn, 500 / 2,000 / 10,000 (M5 Max): loop .04 / .12 / .6 ms, play .07 / .3 / 2 ms; a hole in a loop .1 ms per 1,000 more.
// LIMITS. Whole px within 32,000 of the box; 8 slots, 4 shocks, 16 bodies at once; on a plane only the slots scare them.

import { clamp01 } from '../core/math.js';
import { hash2 } from '../core/rng.js';
import { lineAt, lineFrom, linePoint, straight } from '../path/shared.js';
import { makeStyle } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';
import { CT, CLOOP, DSTRIDE, D_BODY, D_IMPACT } from '../live/core.js';
import { F_AGE as CAME, Q_AIR, Q_LINE, Q_EAR, FEEL, F_X, F_Y, F_LATE, F_REST, Q_ROW, cueReached } from '../live/cue.js';
import { airOf, checkRules, flockStep } from './flock.js';
import { FLAP, BODY_SIZES, bodyRow, bodyTables, castOf, newMember } from './look.js';

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx
 * @typedef {(t: number, out: Float32Array) => void} SlotPath   a place as a function of time (s): out[0], out[1] px. One
 *   that is rounded or picked from a list jumps: in a loop, jumps up to the radius are evened out over half a second. A
 *   leap farther than that is one: the hole is gone here and open there at once, so leap out of sight
 * What a way works with: the numbers of all of them, and of each one its own (A, B, C, R: its place in the shape, as the way likes; H: 0 .. 1; WHO: what
 * tells it from the others, its number unless a way makes some alike).
 * @typedef {{ N: number, UK: number, seed: number, by: number, bw: number, bh: number, mx: number, my: number, goal: Float32Array, speed: number, roam: number,
 *   wave: number, phase: number, rows: number, places1: number, V: Float64Array, A: Float32Array, B: Float32Array, C: Float32Array, R: Float32Array,
 *   H: Float32Array, WHO: Int32Array, hold: number, live: () => boolean }} Flight
 * Where they belong at the time V[V_T]: x, y px · d depth 0 near .. 1 far · vx, vy px/s
 * @typedef {{ x: Float32Array, y: Float32Array, d: Float32Array, vx: Float32Array, vy: Float32Array }} Places
 * What a way gives.
 * @typedef {{ sow: (i: number, u: number, v: number, w: number, stray: number) => void, rates: (T: number, whole: (hz: number) => number) => void,
 *   fly: (n: number, to: Places) => void, len?: number, girth?: number, home?: boolean, own?: Float32Array, hops?: boolean, runs?: boolean, closes?: (n: number) => void,
 *   flash?: { by: number, r: number, a: number, wide?: boolean }, round?: number }} Form
 *   sow: the numbers of member i, from three that are spread evenly over 0 .. 1 and one at random · rates: V[V_LAP], laps a second, and whatever else goes
 *   round, made whole for a loop of T s · len: px of a lap · girth: px they reach past the box · home: each has a place of its own that
 *   does not move, A, R px from the middle; own: the four rates at which it wanders there · hops: they may leave at one end and come in at the other · runs: it moves by itself, so its speed is measured · closes: looks whether a loop of n rounds
 *   does · flash: a wave that runs through them (its strength; its phase, by R and by A; the wings go wide, else they turn paler) · round: px of the
 *   radius on which they turn at the eye and away */

export const TAU = Math.PI * 2;
/** the options every one of these ways has */
export const GO = 'box period phase wave roam speed';
/** those of them that are lengths: in a row they follow the frame */
export const LENGTHS = ['speed', 'roam', 'wind', 'gap', 'width', 'path.*.0', 'path.*.1', 'poses.path.*.0', 'poses.path.*.1', 'poses.path.*.2', 'poses.ball'];
/** steering slots */
export const SLOTS = 8;
// one row of the table of sites (the slots, then shocks, then what disturbs the scene this tick)
const SITE = 10, KIND = 0, SX = 1, SY = 2, SR = 3, SK = 4, SVX = 5, SVY = 6, AGE = 7, LX = 8, LY = 9;
const NONE = 0, ATTRACT = 1, REPEL = 2, CHASE = 3, SHOCK = 4;
const SHOCKS = 4, BODIES0 = SLOTS + SHOCKS, ROWS = BODIES0 + 16;

/** one sine table for every wave a member rides: SIN[(cycles * SN) & SM] */
export const SN = 4096, SM = SN - 1, SIN = new Float32Array(SN);
for (let i = 0; i < SN; i++) SIN[i] = Math.sin((TAU * i) / SN);

export const frac = (/** @type {number} */ v) => v - Math.floor(v);
export const eased = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ v) => { const k = clamp01((v - a) / (b - a)); return k * k * (3 - 2 * k); };

const GREYS = [0x24242a, 0x3c3c44, 0x5c5c66];
// what a member draws, one Int16 per field: x, y (from the middle of the box), code. In the code a sprite has its frame
// (0 .. 31) where a body has its pose and size; TONE holds the tone of a body coloured by depth, else the depth in eighths
const POSE = 3, SIZE = 5, TONE = 8, GLOW = 11, NEARBY = 1 << 14, HIDDEN = -1, FRAMES = 32;
// clocks and scalars that change (a Float64Array: a double kept in a closure variable is a heap number per store)
// t the places are of, the loop its rates fit (0 = none), px of wind, rounds / s, laps / s, px/s
// along the shape on average and at most, beats / s (3 classes), the t of the last tick in play; and what a way keeps there
export const V_T = 0, V_LOOP = 1, V_WIND = 2, V_F1 = 3, V_LAP = 4, V_PACE = 5, V_TOP = 6, V_BEAT = 7, V_WAS = 10, V_OWN = 11;
/** in rows: after so many places the members are alike again, so a loop may move a row on by that many */
export const KINDS = 12;
// the wake of a glowing swarm in a loop: how many places along a disturber's path are looked at, over 4 × fade
const LAGS = 48;

/** is a step of d px a leap, beside steps of a and b px before and after it? @param {number} d @param {number} a @param {number} b */
const leaps = (d, a, b) => d > 4 * Math.max(a, b) + 0.25;
/**
 * The path of a thing round a loop, tick by tick, without its small jumps. A place that is rounded to whole px or picked
 * from a list stands still and then jumps. For a tick it would seem to race, and the hole it makes would collapse. So
 * what such a tick does beyond the steps before and after it, at most `most` px in at most three ticks, is spread over
 * the ticks round it, up to half a second either way where jumps are rare: a function of t alone, as before. Larger
 * ones are leaps and stay: gone here, there at once.
 * @param {SlotPath} f @param {number} T s @param {number} most px
 * @returns {{ T: number, n: number, way: Float64Array | null, near: Uint8Array }} way: x, y by tick; near: where it is to be read
 */
function evenOut(f, T, most) {
  const n = Math.max(8, Math.round(T * 60)), out = new Float32Array(2), way = new Float64Array(n * 2), near = new Uint8Array(n), around = new Float64Array(31), at = (/** @type {number} */ k) => ((k % n) + n) % n;
  for (let k = 0; k < n; k++) { f((k * T) / n, out); way[k * 2] = out[0]; way[k * 2 + 1] = out[1]; }
  let any = false;
  for (let c = 0; c < 2; c++) {                                 // x, then y
    const d = Float64Array.from({ length: n }, (_, k) => way[at(k + 1) * 2 + c] - way[k * 2 + c]), add = new Float64Array(n);
    // rounded to px: every step is a whole number, and now this one, now that. Else a jump is quick against the quiet quarter of the half second round it
    const whole = d.every((v) => Math.abs(v - Math.round(v)) < 1e-3) && d.reduce((m, v, k) => (v === d[at(k + 1)] ? m : m + 1), 0) > n / 20;
    const quick = Uint8Array.from(d, (v, k) => {
      if (Math.abs(v) <= 0.25 || whole) return v && whole ? 1 : 0;
      for (let j = 0; j < 31; j++) around[j] = Math.abs(d[at(k + j - 15)]);
      around.sort();
      return leaps(Math.abs(v), around[7], 0) ? 1 : 0;
    });
    for (let k = 0; k < n; k++) {
      if (!quick[k] || (!whole && quick[at(k - 1)])) continue;
      let run = 1; while (!whole && run < 4 && quick[at(k + run)]) run++;
      const usual = whole ? 0 : (d[at(k - 1)] + d[at(k + run)]) / 2;
      let jump = 0, crowd = 0;
      for (let j = 0; j < run; j++) jump += d[at(k + j)] - usual;
      if (run > 3 || Math.abs(jump) > most) continue;
      any = true;
      for (let j = -30; j <= 30; j++) crowd += quick[at(k + j)];
      const half = Math.min(n >> 2, Math.max(6, Math.min(30, Math.round((183 * run) / crowd))));                // three times as far as it is to the next one
      for (let j = 0; j < run; j++) for (let i = -half; i <= half + 1; i++) {
        const u = Math.max(-1, Math.min(1, (i - 0.5) / half)), m = at(k + j + i);
        add[m] += (d[at(k + j)] - usual) * (0.5 + u / 2 + Math.sin(Math.PI * u) / TAU - (i > 0 ? 1 : 0)); near[m] = 1;
      }
    }
    for (let k = 0; k < n; k++) way[k * 2 + c] += add[k];
  }
  return { T, n, way: any ? way : null, near };
}


/** Did it hop: came d px in a time in which its speed takes it v px? Things may leave a shape at one end and come in at the other (all that falls, rises or
 *  passes by does); nobody flies that way. @param {number} d2 d squared @param {number} v @param {number} UK */
export const leapt = (d2, v, UK) => { const far = 4 * v + 2 * UK; return d2 > far * far; };


/** stations along a path, floats per station: x, y, the way it runs (x, y), depth */
export const PATH = 256, PT = 6;
/** The points of a path: [[x, y, depth?], …], or what createPath() made. @param {any} p @returns {number[][] | null} */
export const pointsOf = (p) => (!p ? null : Array.isArray(p) ? p : p.x && p.n > 1 ? Array.from({ length: p.n }, (_, i) => [p.x[i], p.y[i]]) : Array.from(p));
/**
 * A smooth curve through points as stations at even distances. @param {number[][]} pts x, y, depth @param {boolean} closed
 * @returns {{ way: Float64Array, len: number }} len: px of all of it
 */
export function stationsOf(pts, closed) {
  if (pts.length < 2) throw new Error('members: a path needs two points or more');
  const way = new Float64Array((PATH + 1) * PT);
  const m = pts.length, segs = closed ? m : m - 1, sub = 16, at = (/** @type {number} */ i) => pts[closed ? (i + m) % m : Math.min(m - 1, Math.max(0, i))];
  const F = lineFrom(pts[0][0], pts[0][1], segs * sub + 2), dep = new Float64Array(segs * sub + 2), s = linePoint();
  dep[0] = pts[0][2];
  for (let i = 0; i < segs; i++) for (let j = 1; j <= sub; j++) {                 // Catmull-Rom through the points
    const u = j / sub, u2 = u * u, u3 = u2 * u, p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    const cr = (/** @type {number} */ k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u3);
    straight(F, cr(0), cr(1), 1); dep[F.n - 1] = cr(2);
  }
  const len = F.len;
  for (let k = 0, j = 0; k <= PATH; k++) {
    const d = (len * k) / PATH;
    lineAt(s, F, d);
    while (j < F.n - 2 && F.s[j + 1] < d) j++;
    way.set([s.x, s.y, s.tx, s.ty, dep[j] + (dep[j + 1] - dep[j]) * clamp01((d - F.s[j]) / Math.max(1e-6, F.s[j + 1] - F.s[j]))], k * PT);
  }
  if (closed) for (const k of [2, 3]) way[PATH * PT + k] = way[k] = (way[PT + k] + way[(PATH - 1) * PT + k]) / 2;
  return { way, len };
}

/** A shape that is told member by member, as something that flies it: at(u, v, w, p, out, i), as members/shaped.js has it. @param {Flight} X @param {(u: number, v: number, w: number, p: number, out: Float64Array, i: number) => void} at @param {string} who */
export function told({ N, UK, V, A, B, C, H, goal, bw, bh, roam, phase, hold, live }, at, who) {
  const hw = bw / 2, hh = bh / 2, IT = new Float64Array(3);
  /** did it hop: came d px in a time in which its speed takes it v px? @param {number} d2 d squared @param {number} v */
  const hopped = (d2, v) => leapt(d2, v, UK);
  /** rounds at a time (a loop's time wraps, so there they are 0 .. their whole number) */
  const rounds = (/** @type {number} */ t) => { const T = V[V_LOOP]; return V[V_F1] * (T > 0 ? t - Math.floor(t / T) * T : t) + phase; };
  const fly = (/** @type {number} */ n, /** @type {Places} */ to) => {
    const PX = to.x, PY = to.y, PD = to.d, PU = to.vx, PW = to.vy;
    const t = V[V_T], dt = 1 / 60, p = rounds(t), next = rounds(t + dt), last = rounds(t - dt), p1 = V[V_F1] * t + phase, ox = goal[0], oy = goal[1];
    const hz = live() ? 60 - hold : 60;                       // (in play the pull to its place brings it on by `hold` / 60 of the way)
    for (let i = 0; i < n; i++) {
      const a = A[i], b = B[i], c = C[i], own = H[i];
      at(a, b, c, last, IT, i);
      let u = -IT[0] * hw, w = -IT[1] * hh;
      IT[2] = 0.5; at(a, b, c, p, IT, i);
      const x = IT[0] * hw, y = IT[1] * hh, d = IT[2];
      u += x; w += y;
      if (hopped(u * u + w * w, 0)) {                            // quick, or it just hopped: then as fast as it goes on
        at(a, b, c, next, IT, i);
        const u1 = IT[0] * hw - x, w1 = IT[1] * hh - y;
        if (hopped(u * u + w * w, Math.sqrt(u1 * u1 + w1 * w1))) { u = u1; w = w1; }
      }
      PX[i] = ox + x + roam * SIN[((own * 9 + 5 * p1) * SN) & SM]; PY[i] = oy + y + roam * SIN[((own * 5 + 4 * p1) * SN) & SM];
      PD[i] = d < 0 ? 0 : d > 0.999 ? 0.999 : d;
      PU[i] = u * hz; PW[i] = w * hz;
    }
  };
  /** a shape of the caller's that is somewhere else after the n rounds of a loop jumps at its seam: say so @param {number} n */
  const closes = (n) => {
    let off = 0;
    const m = Math.min(N, 32);
    for (let i = 0; i < m; i++) {
      at(A[i], B[i], C[i], phase, IT, i); const x = IT[0], y = IT[1];
      at(A[i], B[i], C[i], phase + n, IT, i);
      if (Math.hypot((IT[0] - x) * hw, (IT[1] - y) * hh) > 1) off++;
    }
    if (off * 4 > m) console.warn(`[pixelcore] ${who}: its shape is somewhere else after ${n} round${n > 1 ? 's' : ''} of ${(V[V_LOOP] / n).toFixed(2)} s, so it jumps where the loop starts again. Let what moves repeat with p: whole turns a round`);
  };
  return { fly, closes };
}

/** the box round some points @param {ArrayLike<ArrayLike<number>>} pts */
const around = (pts) => {
  const xs = Array.from(pts, (p) => p[0]), ys = Array.from(pts, (p) => p[1]), x = Math.min(...xs), y = Math.min(...ys);
  return [x, y, Math.max(1, Math.max(...xs) - x), Math.max(1, Math.max(...ys) - y)];
};

/**
 * The kit of a way that keeps a shape.
 * @param {Record<string, any>} h the options of the way: box, period, phase, wave, roam, speed and its own
 * @param {import('../members.js').Common} q what createMembers takes for every way
 * @param {{ kind: string, count?: number, rows?: number, marks?: ArrayLike<ArrayLike<number>> | null, form: (X: Flight) => Form }} way
 *   count: how many where nobody says (a row's count follows the frame, this one does not) · rows: in so many even rows · marks: the points its box is
 *   drawn round when none is given
 */
export function flock(h, q, way) {
  const { S, UK, look, rules, own } = q, who = way.kind;
  checkRules(rules);
  const [bx, by, bw, bh] = Array.from(h.box ?? (way.marks ? around(way.marks) : q.box));
  if (!(bw > 0 && bh > 0)) throw new Error(`${who}: box is [x, y, w, h] in px`);
  // the bodies of a row follow the frame (but for `fixed` ones), and its count keeps the shape as dark as it is at 640 × 360: a body is a stroke, so
  // twice as long covers twice as much
  const [d0, d1] = q.row.size ?? [1, 1], fixed = bodyRow(q.rowBody ?? 'dot').fixed, far0 = fixed ? d0 : S.px(d0), near0 = fixed ? d1 : S.px(d1), grown = look.draw || look.poses ? 1 : (far0 + near0) / (d0 + d1);
  const [l0, l1] = own.size ?? [far0, near0], N0 = Math.max(1, Math.round(own.count ?? (way.count ? q.row.count ?? way.count : S.count((q.row.count ?? 100) / grown))));
  // in rows: `places1` members in each, a whole number of KINDS
  const rows = way.rows ?? 0, places1 = rows ? Math.max(1, Math.round(N0 / rows / KINDS)) * KINDS : 0, N = rows ? rows * places1 : N0;
  const seed = Math.floor(hash2(Math.round(bx), Math.round(by), q.seed + 0x5a) * 4294967296) | 0;
  const mx = bx + bw / 2, my = by + bh / 2, hw = bw / 2, hh = bh / 2, goal = new Float32Array([mx, my]);
  const speed = h.speed ?? 20 * UK, roam = h.roam ?? 4 * UK, wave = h.wave ?? 0, phase = h.phase ?? 0, period = h.period ?? 10;

  // ---- members: what never changes
  const A = new Float32Array(N), B = new Float32Array(N), C = new Float32Array(N), R = new Float32Array(N), H = new Float32Array(N), WHO = new Int32Array(N), V = new Float64Array(16);
  V[V_LOOP] = -1;
  let live = 1;
  const form = way.form({ N, UK, seed, by, bw, bh, mx, my, goal, speed, roam, wave, phase, rows, places1, V, A, B, C, R, H, WHO, hold: rules.hold ?? 3, live: () => live === 1 });
  const home = !!form.home, hops = !!form.hops, len = form.len ?? 1, flash = form.flash ?? { by: 0, r: 0, a: 0 };
  for (let i = 0; i < N; i++) {
    WHO[i] = i;
    // even, not random: the golden ratio's cousins, each point nudged so that no rows show; any first n are even too
    const j = 0.5 / Math.cbrt(N), u = frac(0.5 + (i + 1) * 0.8191725133961645 + (hash2(i, 1, seed) - 0.5) * j);
    const v = clamp01(frac(0.5 + (i + 1) * 0.6710436067037893) + (hash2(i, 2, seed) - 0.5) * j), w = clamp01(frac(0.5 + (i + 1) * 0.5497004779019703) + (hash2(i, 3, seed) - 0.5) * j);
    H[i] = hash2(i, 4, seed);
    form.sow(i, u, v, w, hash2(i, 5, seed));
  }
  /** the rates of everything that repeats: as asked, or the nearest whole number of cycles per loop */
  const setRates = (/** @type {number} */ T) => {
    if (V[V_LOOP] === T) return;
    V[V_LOOP] = T;
    const whole = (/** @type {number} */ hz) => (T > 0 && hz > 0 ? Math.max(1, Math.round(hz * T)) / T : hz);
    V[V_F1] = whole(1 / period);
    for (let k = 0; k < 3; k++) V[V_BEAT + k] = whole(beat * (0.85 + 0.17 * k));
    form.rates(T, whole);
    V[V_PACE] = speed; V[V_TOP] = V[V_LAP] * len;
    if (form.runs) measure();
    if (form.closes && T > 0) form.closes(Math.round(V[V_F1] * T));
  };
  const places = () => ({ x: new Float32Array(N), y: new Float32Array(N), d: new Float32Array(N), vx: new Float32Array(N), vy: new Float32Array(N) });
  const NOW = places(), PX = NOW.x, PY = NOW.y, PD = NOW.d, PU = NOW.vx, PW = NOW.vy, fly = form.fly;
  /** did it hop: came d px in a time in which its speed takes it v px? @param {number} d2 d squared @param {number} v */
  const hopped = (d2, v) => leapt(d2, v, UK);
  /** how fast they run at the rates of now: 64 of them, at 16 moments of a round */
  const measure = () => {
    const m = Math.min(N, 64), t = V[V_T];
    let sum = 0, top = 0;
    for (let k = 0; k < 16; k++) {
      V[V_T] = k / 16 / V[V_F1];
      fly(m, NOW);
      for (let i = 0; i < m; i++) { const v = Math.hypot(PU[i], PW[i]); sum += v; top = Math.max(top, v); }
    }
    // (what does not hop moves in bursts: twice its mean is what a hole has to reckon with)
    V[V_T] = t; V[V_PACE] = hops ? sum / (16 * m) : Math.max(speed, sum / (8 * m)); V[V_TOP] = top;
  };

  // ---- the live state, in one buffer (save / load copy it): clock and sites, then place, velocity, fear, glow
  const NK = 1 + ROWS * SITE, buf = new ArrayBuffer(NK * 8 + N * 24), K = new Float64Array(buf, 0, NK), K8 = new Uint8Array(buf);
  const col = (/** @type {number} */ k) => new Float32Array(buf, NK * 8 + k * N * 4, N);
  const X = col(0), Y = col(1), VX = col(2), VY = col(3), FEAR = col(4), LIT = col(5);
  const many = { n: N, x: X, y: Y, vx: VX, vy: VY, ph: H };
  const FP = { n: N, places: NOW, hold: rules.hold ?? 3, fear: FEAR, maxSpeed: rules.maxSpeed ?? speed * 2.4, accel: rules.accel ?? speed * 9,
    apart: rules.apart ?? 0, separate: rules.separate ?? 10, noise: rules.noise ?? 0, t: 0, align: rules.align ?? 0, cohere: rules.cohere ?? 0, radius: rules.radius ?? 14 * UK, solid: /** @type {any} */ (null) };
  /** @type {(SlotPath | null)[]} */ const paths = new Array(SLOTS).fill(null);
  const GIVEN = new Float64Array(SLOTS * 2), O2 = new Float32Array(2), scare = rules.scare ?? 34 * UK;
  // glow
  const E = { base: 0, blink: 0, wake: 0, fade: 1.2, levels: 4, gi: 0, every: 3.6, ...q.emis }, peak = Math.min(255, E.base + E.blink + E.wake), glows = peak > 0;
  const levels = Math.max(1, Math.min(7, Math.round(E.levels)));
  const lag = new Float64Array(LAGS * 2);

  // what draws itself: dealt in turn, each one thing at one size or more (far to near), each size in every set of colours
  const cast = look.draw || look.poses ? castOf(look, q.colors) : null, [beat, flaps = cast ? 1 : bodyRow(look.body ?? 'dot').beats ?? 1] = [look.beat ?? 0].flat();      // beats / s, and from how many px on
  // headings: as many as the finest of them draws, in the low bits of the code; what is left of its low byte is the frame
  const dirs = cast ? cast.map((e) => e.map((s) => Math.max(8, s[0].dirs))) : [], ways = Math.max(8, ...dirs.flat()), TURN = 31 - Math.clz32(ways), most = (8 * FRAMES) / ways;
  const heads = dirs.map((e) => e.map((d) => Float64Array.from({ length: ways }, (_, h) => ((((Math.round((h * d) / ways) % d) * 8) / d) * Math.PI) / 4)));
  for (const d of dirs.flat()) if (d !== 8 && d !== 16 && d !== 32) throw new Error(`${who}: a look has 1, 8, 16 or 32 headings (dirs: ${d})`);
  if (cast) for (const s of cast.flat(2)) if (s.frames > most) throw new Error(`${who}: a look has at most ${most} frames${ways > 8 ? ` where one has ${ways} headings` : ''} (this one ${s.frames})`);
  const dealt = (look.deal ?? (cast ? 'own' : 'depth')) === 'own', plain = !cast && !dealt, face = look.dirs !== 1, M = newMember();
  const beatOf = cast ? cast.map((e) => e[0][0].frames || 1) : [1], reach = cast ? Math.max(8, ...cast.flat(2).map((s) => 1 + s.reach)) : 8;
  // Bodies: a colour, or a list of its tones, per hue. By depth a hue's next tone is the next hue; dealt, a colour is one tone
  const T8 = cast ? [] : bodyTables(bodyRow(look.body ?? 'dot')), cols = Array.from(cast ? GREYS : q.colors ?? GREYS), hues = dealt ? cols.length : Math.min(8, cols.length);
  const steps = 1 + T8.reduce((m, T) => { for (let k = 4; k < T.length; k += 5) m = Math.max(m, T[k]); return m; }, 0), cl = new Int32Array(hues * steps);
  for (let h = 0; h < hues; h++) for (let s = 0; s < steps; s++) {
    const c = cols[h], from = typeof c !== 'number' ? c : dealt ? [c] : [cols[Math.min(hues - 1, h + s)]].flat();
    cl[h * steps + s] = from[Math.min(from.length - 1, typeof c === 'number' ? 0 : s)];
  }

  let density = 1, dirty = 1, packed = 0, started = 0, posed = 0, frights = 0, scared = 0, housed = 0, flown = N, fit = 0;       // fit: the loop those who are flown have to fit (createStitch), 0 = none
  const alive = () => (rows ? Math.max(1, Math.min(rows, Math.round(rows * density))) * places1 : Math.max(1, Math.min(N, Math.round(N * density))));

  /** the paths of a loop without their small jumps, where they have any (evenOut) @type {(ReturnType<typeof evenOut> | null)[]} */ const evens = new Array(SLOTS).fill(null);
  /** the place of slot s at time t, from its path when it has one, into O2 @param {number} s @param {number} t */
  const siteAt = (s, t) => {
    const f = paths[s], T = V[V_LOOP], e = evens[s];
    if (!f) { O2[0] = K[1 + s * SITE + SX]; O2[1] = K[1 + s * SITE + SY]; return; }
    const at = T > 0 ? t - Math.floor(t / T) * T : t;
    if (e && e.way && T > 0) {
      const u = (at / T) * e.n, m = Math.floor(u) % e.n, j = (m + 1) % e.n, w = u - Math.floor(u);
      if (e.near[m] || e.near[j]) { O2[0] = e.way[m * 2] + (e.way[j * 2] - e.way[m * 2]) * w; O2[1] = e.way[m * 2 + 1] + (e.way[j * 2 + 1] - e.way[m * 2 + 1]) * w; return; }
    }
    f(at, O2);
  };
  // in play: the bare shape of the last tick, from its middle
  const WASX = new Float32Array(hops ? N : 0), WASY = new Float32Array(hops ? N : 0);
  /** in play: who hops is put there, not flown back @param {number} n @param {boolean} move (false: only note where the shape is) */
  const hop = (n, move) => {
    const dt = Math.abs(V[V_T] - V[V_WAS]);
    for (let i = 0; i < n; i++) {
      const x = PX[i] - goal[0], y = PY[i] - goal[1], dx = x - WASX[i], dy = y - WASY[i], u = PU[i], w = PW[i];
      if (move && hopped(dx * dx + dy * dy, Math.sqrt(u * u + w * w) * dt)) { X[i] = PX[i]; Y[i] = PY[i]; VX[i] = u; VY[i] = w; }
      WASX[i] = x; WASY[i] = y;
    }
    V[V_WAS] = V[V_T];
  };
  /** places s seconds from now: for who hops in between, the one its motion points to @param {number} n @param {Places} to @param {number} s */
  const unhop = (n, to, s) => {
    const { x: X0, y: Y0, vx: U0, vy: W0 } = base ?? NOW, far = 1.5 * V[V_TOP] * Math.abs(s) + 8, off = 8 + 4 * roam;
    for (let i = 0; i < n; i++) {
      const u = U0[i], w = W0[i], dx = to.x[i] - X0[i], dy = to.y[i] - Y0[i], ex = dx - u * s, ey = dy - w * s;
      const back = (dx * u + dy * w) * s < 0 && (dx * to.vx[i] + dy * to.vy[i]) * s < 0;       // against its motion now, and then
      if (dx * dx + dy * dy > far * far || (back && ex * ex + ey * ey > off * off)) { to.x[i] = X0[i] + u * s; to.y[i] = Y0[i] + w * s; }
    }
  };
  /** the members a lamp has drawn: round it, each at its own distance @param {number} s slot @param {number} n @param {Places} to */
  const gather = (s, n, to) => {
    const q = 1 + s * SITE, sx = K[q + SX], sy = K[q + SY], r2 = K[q + SR] * K[q + SR], k = K[q + SK], t = V[V_T];
    const X = to.x, Y = to.y, U = to.vx, U2 = to.vy, ring = Math.max(5 * UK, roam * 1.5), om = V[V_LAP] * 2;
    if (!(k > 0)) return;
    for (let i = 0; i < n; i++) {
      const dx = X[i] - sx, dy = Y[i] - sy, d2 = dx * dx + dy * dy;
      if (d2 >= r2) continue;
      const own = H[i];
      let w = Math.min(1, 3 - 3 * d2 / r2) * (k * 1.6 - 0.6 * own);              // k sweeps 0 .. 1: they come one after another
      if (w <= 0) continue;
      if (w > 1) w = 1;
      w = w * w * (3 - 2 * w);
      const way = i & 1 ? 1 : -1, hz = (form.own ? form.own[i * 4] : om) * way, a = own * 37 + hz * t, rr = ring * (0.3 + 0.9 * ((own * 13) % 1)), v = TAU * hz * rr;
      const cs = SIN[((a + 0.25) * SN) & SM], sn = SIN[(a * SN) & SM];
      X[i] += (sx + rr * cs - X[i]) * w; Y[i] += (sy + rr * 0.75 * sn - Y[i]) * w;
      U[i] += (K[q + SVX] - v * sn - U[i]) * w; U2[i] += (K[q + SVY] + v * 0.75 * cs - U2[i]) * w;
    }
  };
  /** everyone's place at time t; note, in play: 1 where the shape is, 2 and who hops in it @param {number} n @param {number} t @param {Places} to @param {0|1|2} [note] */
  const placeAt = (n, t, to, note = 0) => {
    V[V_T] = t;
    fly(n, to);
    if (hops && note) hop(n, note === 2);
    for (let s = 0; s < SLOTS; s++) if (K[1 + s * SITE + KIND] === ATTRACT) gather(s, n, to);
  };

  // A hole. Each member knows when, on which side and by how much a thing passes it. That stays the same while the two
  // go by each other, so it is pushed out on that side, more the nearer the moment, and never has to change sides. The
  // hole opens a short while before the thing and closes a longer while after it. In play both go straight on from
  // where they are; in a loop the path of the thing and the member's own way are followed, back and ahead (LOOKS places).
  // What hardly moves against the thing is pushed straight away from it.
  // How far: who would pass u radii from its middle passes 1 + s1 u + s2 u2 from it, up to u = wideU, where nobody moves
  // any more. `rim` is how far out that takes who would have grazed it (u = 1): the wider, the less they are crowded at the edge
  // (1 / s1 times there), and the less each one's own radius has to blur that
  const rim = rules.rim ?? 0, wideU = rim ? 1 / (1 - Math.sqrt(rim)) : 2, s1 = rim ? 1 - 2 / wideU : 0.25, s2 = rim ? 1 / (wideU * wideU) : 0.125, own1 = rim ? 0.4 * (1 - rim) : 0.4, own0 = rim ? 1 - 0.45 * own1 : 0.82;
  if (rim && !(rim > 0.25 && rim <= 0.95)) throw new Error(`${who}: rim is .26 .. .95 of the radius of a hole (got ${rules.rim})`);
  const LOOKS = 16, L0 = -3.2, LH = 0.35, WAYS = 1.5, QX = new Float64Array(LOOKS), QY = new Float64Array(LOOKS);
  /** @type {Places | null} */ let ago = null;
  /** @type {Places | null} */ let soon = null;
  /** @type {Places | null} */ let base = null;
  /** @param {number} s row of sites @param {number} n */
  const part = (s, n) => {
    const q = 1 + s * SITE, kind = K[q + KIND], sx = K[q + SX], sy = K[q + SY], big = K[q + SR] * K[q + SK], svx = K[q + SVX], svy = K[q + SVY];
    if (kind < REPEL || !(big > 0)) return;
    const vs = Math.sqrt(svx * svx + svy * svy), t = V[V_T], bent = !live && !(home && vs === 0), wx = V[V_WIND];
    const pace = Math.max(1, (home ? 0 : V[V_PACE]) + vs), tau = Math.min(1.5, Math.max(0.05, big / pace)), reach = big * Math.max(4, rim ? 1.6 * wideU : 0);
    if (bent) {
      for (let j = 0; j < LOOKS; j++) {
        const dt = (L0 + j * LH) * tau;
        if (paths[s]) { siteAt(s, t + dt); QX[j] = O2[0]; QY[j] = O2[1]; } else { QX[j] = sx + svx * dt; QY[j] = sy + svy * dt; }
      }
      if (!home) {
        if (!ago) ago = places();
        if (!soon) soon = places();
        placeAt(n, t - WAYS * tau, ago); placeAt(n, t + WAYS * tau, soon); V[V_T] = t;
        if (hops) { unhop(n, ago, -WAYS * tau); unhop(n, soon, WAYS * tau); }
      }
    }
    const x1 = ago ? ago.x : PX, y1 = ago ? ago.y : PY, x2 = soon ? soon.x : PX, y2 = soon ? soon.y : PY, x0 = base ? base.x : PX, y0 = base ? base.y : PY;
    for (let i = 0; i < n; i++) {
      const own = H[i], nx = PX[i] - sx, ny = PY[i] - sy;
      if (nx > reach || nx < -reach || ny > reach || ny < -reach) continue;
      const wide = own0 + own1 * own, r = big * wide, hx = home ? goal[0] + A[i] + wx * (1.4 - 0.8 * C[i]) : x0[i], hy = home ? goal[1] + R[i] : y0[i];
      let dx, dy, ex, ey, when;                                                  // at the moment they are nearest: from the thing to the member, their motion px/s, s from now
      if (bent) {
        const ax = home ? 0 : (x2[i] - x1[i]) / (2 * WAYS), ay = home ? 0 : (y2[i] - y1[i]) / (2 * WAYS), cx = home ? 0 : ((x1[i] + x2[i]) / 2 - hx) / (WAYS * WAYS), cy = home ? 0 : ((y1[i] + y2[i]) / 2 - hy) / (WAYS * WAYS);
        let j = 0, low = Infinity;
        for (let m = 0; m < LOOKS; m++) {
          const k = L0 + m * LH, x = hx + (ax + cx * k) * k - QX[m], y = hy + (ay + cy * k) * k - QY[m], d2 = x * x + y * y;
          if (d2 < low) { low = d2; j = m; }
        }
        j = j < 1 ? 1 : j > LOOKS - 2 ? LOOKS - 2 : j;
        const k0 = L0 + j * LH, ka = k0 - LH, kb = k0 + LH;                      // a curve through three looks, and its nearest point
        const mx = hx + (ax + cx * k0) * k0 - QX[j], my = hy + (ay + cy * k0) * k0 - QY[j];
        const px = hx + (ax + cx * ka) * ka - QX[j - 1], py = hy + (ay + cy * ka) * ka - QY[j - 1], fx = hx + (ax + cx * kb) * kb - QX[j + 1], fy = hy + (ay + cy * kb) * kb - QY[j + 1];
        const ux = (fx - px) / 2, uy = (fy - py) / 2, qx = (fx + px) / 2 - mx, qy = (fy + py) / 2 - my;
        let z = 0;
        for (let m = 0; m < 2; m++) {
          const gx = mx + (ux + qx * z) * z, gy = my + (uy + qy * z) * z, vx = ux + 2 * qx * z, vy = uy + 2 * qy * z, f = vx * vx + vy * vy + 2 * (gx * qx + gy * qy);
          if (f > 1e-9) z = Math.max(-1, Math.min(1, z - (gx * vx + gy * vy) / f));
        }
        dx = mx + (ux + qx * z) * z; dy = my + (uy + qy * z) * z; ex = (ux + 2 * qx * z) / (LH * tau); ey = (uy + 2 * qy * z) / (LH * tau); when = (k0 + z * LH) * tau;
      } else {
        dx = hx - sx; dy = hy - sy; ex = (home ? 0 : PU[i]) - svx; ey = (home ? 0 : PW[i]) - svy;
        when = -(dx * ex + dy * ey) / Math.max(1e-6, ex * ex + ey * ey);
      }
      const v = Math.sqrt(ex * ex + ey * ey), pass = kind === SHOCK ? 0 : eased(0.05, 0.18, v / pace);
      let g = 0, firm = 1;
      if (pass > 0) {
        const len = (when > 0 ? 1.4 : 2.5) * r / Math.max(pace, v), miss = (dx * ey - dy * ex) / v, m = miss < 0 ? -miss : miss;
        g = 1 - (when * when) / (len * len);
        const rg = r * g, u = m / rg;
        if (g > 0 && u < wideU) {
          firm = Math.min(1, m / (0.08 * r));                                     // (the few it would hit let it through)
          const side = pass * firm * (miss < 0 ? -1 : 1), push = side * (rg * (1 + u * (s1 + s2 * u)) - m) / v;
          const turn = side * 2 * r * when / (len * len) * (rim ? 1 - s2 * u * u : 1 - u / 2) / v;      // they swing out before it and in behind it
          PX[i] += ey * push; PY[i] -= ex * push; PU[i] += ey * turn; PW[i] -= ex * turn;
          if (u >= 2) g = 0;                                                      // (who only makes room has nothing to fear)
        } else g = 0;
      }
      if (pass < 1) {
        const x = hx - sx, y = hy - sy, d = Math.sqrt(x * x + y * y), u = d / r;
        if (u < wideU) {
          const push = (1 - pass) * (r * (1 + u * (s1 + s2 * u)) - d);
          if (d > 0.01) { PX[i] += (x / d) * push; PY[i] += (y / d) * push; } else { PX[i] += push * SIN[((own + 0.25) * SN) & SM]; PY[i] += push * SIN[(own * SN) & SM]; }
          g = Math.max(g, (1 - u / 2) * (1 - pass));
        }
      }
      const x = PX[i] - sx, y = PY[i] - sy, d = Math.sqrt(x * x + y * y);        // who drifts along with it, just behind: out as well
      if (d < r && d > 0.01) { const push = (r - d) * 0.9 * firm / d; PX[i] += x * push; PY[i] += y * push; }
      if (kind !== REPEL && g > FEAR[i]) FEAR[i] = g;
    }
  };
  /** the members' places at time t with everything that parts them @param {number} n @param {number} t @param {number} rows of sites */
  const settle = (n, t, rows) => {
    let holes = 0;
    for (let s = 0; s < rows; s++) if (K[1 + s * SITE + KIND] >= REPEL) holes++;
    placeAt(n, t, NOW, live ? 2 : 0);
    if (holes > 1 && !live && !home) { if (!base) base = places(); base.x.set(PX); base.y.set(PY); base.vx.set(PU); base.vy.set(PW); } else base = null;
    if (holes) for (let s = 0; s < rows; s++) part(s, n);
  };

  /** the slots with a path: where they are now and how fast they go @param {number} t */
  const followPaths = (t) => {
    for (let s = 0; s < SLOTS; s++) {
      const q = 1 + s * SITE;
      const f = paths[s], T = V[V_LOOP];
      if (!f || K[q + KIND] === NONE) continue;
      if (T > 0 && evens[s]?.T !== T) evens[s] = evenOut(f, T, K[q + SR] * K[q + SK]);
      siteAt(s, t + 1 / 60); const x1 = O2[0], y1 = O2[1];
      siteAt(s, t - 1 / 60); const x0 = O2[0], y0 = O2[1];
      siteAt(s, t); const x = K[q + SX] = O2[0], y = K[q + SY] = O2[1];
      K[q + SVX] = (x1 - x0) * 30; K[q + SVY] = (y1 - y0) * 30;
      // one step far longer than the other: it sets off, it stops, or it leaps, which is no speed: then the other step tells it
      const a = Math.hypot(x - x0, y - y0), b = Math.hypot(x1 - x, y1 - y);
      if (leaps(a, b, b)) { siteAt(s, t - 2 / 60); if (leaps(a, b, Math.hypot(x0 - O2[0], y0 - O2[1]))) { K[q + SVX] = (x1 - x) * 60; K[q + SVY] = (y1 - y) * 60; } }
      if (leaps(b, a, a)) { siteAt(s, t + 2 / 60); if (leaps(b, a, Math.hypot(O2[0] - x1, O2[1] - y1))) { K[q + SVX] = (x - x0) * 60; K[q + SVY] = (y - y0) * 60; } }
    }
  };
  /** the wake at time t of a loop: what the paths stirred on their way here, from the paths alone @param {number} n */
  const wakeLoop = (n) => {
    const t = V[V_T], span = Math.min(V[V_LOOP], 4 * E.fade), step = span / LAGS;
    LIT.fill(0, 0, n);
    for (let j = 0; j < LAGS; j++) DIE[j] = Math.exp(-(j * step) / E.fade);
    for (let s = 0; s < SLOTS; s++) {
      const q = 1 + s * SITE, kind = K[q + KIND], r = K[q + SR] * K[q + SK];
      if (kind < REPEL || !(r > 0)) continue;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const m = paths[s] ? LAGS : 1;
      for (let j = 0; j < m; j++) {
        const tj = t - j * step;
        siteAt(s, tj);
        const x = lag[j * 2] = O2[0], y = lag[j * 2 + 1] = O2[1];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      for (let i = 0; i < n; i++) {
        const x = PX[i], y = PY[i];
        if (x < x0 - r || x > x1 + r || y < y0 - r || y > y1 + r) continue;
        let best = LIT[i];
        for (let j = 0; j < m; j++) {
          const dx = x - lag[j * 2], dy = y - lag[j * 2 + 1], near = 1 - (dx * dx + dy * dy) / (r * r);
          if (near <= 0) continue;
          const e = (near > 0.5 ? 1 : near * 2) * DIE[j];
          if (e > best) best = e;
        }
        LIT[i] = best;
      }
    }
  };
  const DIE = new Float64Array(LAGS);
  /** live: what a slot or a body is stirring now; it dies away by itself @param {number} n @param {number} rows @param {number} dt */
  const wakeLive = (n, rows, dt) => {
    const keep = Math.exp(-dt / E.fade);
    for (let i = 0; i < n; i++) LIT[i] *= keep;
    for (let s = 0; s < rows; s++) {
      const q = 1 + s * SITE, kind = K[q + KIND], r = K[q + SR] * K[q + SK], sx = K[q + SX], sy = K[q + SY];
      if (kind < REPEL || !(r > 0)) continue;
      for (let i = 0; i < n; i++) {
        const dx = X[i] - sx, dy = Y[i] - sy, near = 1 - (dx * dx + dy * dy) / (r * r);
        if (near <= 0) continue;
        const e = near > 0.5 ? 1 : near * 2;
        if (e > LIT[i]) LIT[i] = e;
      }
    }
  };

  // ---- drawing: every member packed into three Int16, then drawn far to near (or dim to bright)
  const DR = new Int16Array(N * 3), MIX = new Int16Array(N * 3), DR8 = new Uint8Array(DR.buffer), MIX8 = new Uint8Array(MIX.buffer), ORD = N > 65535 ? new Uint32Array(N) : new Uint16Array(N), CNT = new Int32Array(65);
  let from = DR;
  const front = q.front ?? 0, ox = Math.round(mx), oy = Math.round(my), classes = plain ? hues : 8;
  const pack = (/** @type {number} */ n) => {
    const U = live ? X : PX, U2 = live ? Y : PY, A1 = live ? VX : PU, A2 = live ? VY : PW, t = live ? K[0] : V[V_T], p1 = V[V_F1] * t + phase, beats = V[V_BEAT] > 0;
    const shows = flash.by, fr = flash.r, fa = flash.a, spread = l1 - l0 + 0.999, turn = form.round ? 1 / Math.max(1e-6, TAU * V[V_LAP] * form.round) : 0;
    const Ts = V[V_LOOP], blinkHz = 1 / E.every;
    for (let i = 0, o = 0; i < n; i++, o += 3) {
      const d = PD[i], own = H[i];
      DR[o] = Math.round(U[i]) - ox; DR[o + 1] = Math.round(U2[i]) - oy;
      let tone = (d * classes) | 0, glow = 0, size = (l1 + 0.999 - spread * d) | 0;
      if (glows) {
        let e = E.base + E.wake * LIT[i];
        if (E.blink > 0) {                                       // up fast, held a moment, down slowly; dark most of the time
          const hz = blinkHz * (0.75 + 0.6 * ((own * 17) % 1)), u = frac((Ts > 0 ? Math.max(1, Math.round(hz * Ts)) / Ts : hz) * t + own * 5);
          e += E.blink * (u < 0.05 ? u * 20 : u < 0.14 ? 1 : u < 0.4 ? (0.4 - u) * (0.4 - u) * 14.8 : 0);
        }
        glow = (e / peak * levels + own * 0.98) | 0;             // each at its own threshold: it sparkles, no bands
        if (glow > levels) glow = levels;
        if (glow === 0 && !E.base && !E.gi) { DR[o + 2] = HIDDEN; continue; }
        if (plain) tone = Math.round((1 - glow / levels) * (hues - 1));
      }
      if (shows > 0) {                                           // a wave runs through them: wings broadside, a pale flank
        const w = SIN[(((rows ? 3 * (A[i] + V[V_LAP] * t) : 1.3 * (R[i] * fr + A[i] * fa)) - 3 * p1 + 0.12 * own) * SN) & SM];
        if (w > 1.25 - shows * 0.55) { if (flash.wide) size++; else if (plain && tone > 0) tone--; }
      }
      const ax = A1[i], ay = A2[i], mxv = ax < 0 ? -ax : ax, myv = ay < 0 ? -ay : ay;
      if (turn > 0 && size > 1) {                                // swimming at the eye or away from it: shorter
        const seen = mxv * turn / Math.max(0.2, R[i]);
        if (seen < 0.75) size = Math.max(1, Math.round(size * (0.35 + 0.8 * seen)));
      }
      let h = 0;
      if (face && ways > 8) h = Math.round((Math.atan2(ay, ax) * ways) / TAU) & (ways - 1);
      else if (face) { if (myv < 0.41 * mxv) h = ax < 0 ? 4 : 0; else if (mxv < 0.41 * myv) h = ay < 0 ? 6 : 2; else h = ax < 0 ? (ay < 0 ? 5 : 3) : ay < 0 ? 7 : 1; }
      const q = V[V_BEAT + WHO[i] % 3] * t + own;                // beats so far
      const look = cast ? (beats ? (frac(q) * beatOf[WHO[i] % beatOf.length]) | 0 : 0) << TURN : (beats ? FLAP[((size < flaps ? own : q) * 4) & 3] : 1) << POSE | (size > BODY_SIZES ? BODY_SIZES : size) << SIZE;
      DR[o + 2] = h | look | tone << TONE | glow << GLOW | (d < front ? NEARBY : 0);
    }
  };

  const put = (/** @type {any} */ b, /** @type {0|1} */ pass) => {
    const n = alive(), want = pass === 1 ? NEARBY : 0, D3 = from;
    CNT.fill(0);
    for (let i = 0, o = 2; i < n; i++, o += 3) { const c = D3[o]; if (c !== HIDDEN && (c & NEARBY) === want) CNT[((c >> TONE) & 63 ^ 7) + 1]++; }
    for (let k = 0; k < 64; k++) CNT[k + 1] += CNT[k];
    const m = CNT[64];
    if (m === 0) return;
    // (in rows who lies over whom goes by the place in the row, so that it is the same where a loop starts again)
    const lead = rows ? places1 - (Math.floor(V[V_LAP] * (live ? K[0] : V[V_T]) * places1 + 1e-6) % places1) : 0;
    for (let k = n - 1; k >= 0; k--) {
      const i = rows ? k - (k % places1) + (((k % places1) + lead) % places1) : k, c = D3[i * 3 + 2];
      if (c !== HIDDEN && (c & NEARBY) === want) ORD[--CNT[((c >> TONE) & 63 ^ 7) + 1]] = i;
    }
    let lit = -1;
    for (let j = 0; j < m; j++) {
      const i = ORD[j], o = i * 3, x = D3[o] + ox, y = D3[o + 1] + oy, c = D3[o + 2], tone = (c >> TONE) & 7, g = (c >> GLOW) & 7;
      if (g !== lit || cast) { lit = g; b.style(STYLES[pass * 8 + g]); }                     // (a sprite's draw may change the style)
      if (cast) {
        const who = WHO[i], kinds = cast.length, sizes = cast[who % kinds], far = ((8 - tone) * sizes.length - 1) >> 3, looks = sizes[far], m = looks.length;
        const k = dealt ? (who % kinds + ((who / kinds) | 0)) % m : glows ? Math.round((1 - g / levels) * (m - 1)) : (tone * m) >> 3;
        const turn = heads[who % kinds][far][c & (ways - 1)], one = looks[k];
        M.x = x; M.y = y; M.turn = turn; M.face = turn > 1.6 && turn < 4.7 ? -1 : 1; M.size = l1 + ((l0 - l1) * tone) / 7; M.frame = (c >> TURN) & (most - 1); M.level = glows ? g / levels : 1; M.i = i; M.colors = one.colors;
        one.draw(b, M);
        continue;
      }
      const T = T8[c & 255], k0 = (dealt ? WHO[i] % hues : tone) * steps;
      for (let k = 0; k < T.length; k += 5) b.rect(x + T[k], y + T[k + 1], T[k + 2], T[k + 3], cl[k0 + T[k + 4]]);
    }
  };
  /** @type {any[]} */ const STYLES = [];
  for (let pass = 0; pass < 2; pass++) for (let g = 0; g < 8; g++) {
    /** @type {any} */ const st = { z: pass ? q.zFront ?? Z.FRONT + 0.012 : q.z ?? Z.WALL - 0.008, occ: 0, emis: Math.round(peak * Math.min(1, g / levels)), outline: null, shade: 'flat', emisGI: glows ? E.gi : null };
    if (q.mat !== undefined) st.mat = q.mat;
    STYLES.push(makeStyle(st));
  }

  const roomy = Math.max(12 * UK, bw * 0.12, (form.girth ?? bh * 0.13) * 1.6) + roam * 2 + (cast ? reach : 0), bounds = new Float32Array(4), stat = new Float32Array(2);
  const bound = () => { bounds[0] = goal[0] - bw / 2 - roomy; bounds[1] = goal[1] - bh / 2 - roomy; bounds[2] = bw + 2 * roomy; bounds[3] = bh + 2 * roomy; };
  /** in play: from where they are to where they belong. The manager lets a kit sleep that is out of view, and one that is still on its way in must not
   *  @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 */
  const span = (x0, y0, x1, y1) => {
    bounds[0] = Math.min(x0, goal[0] - hw); bounds[1] = Math.min(y0, goal[1] - hh);
    bounds[2] = Math.max(x1, goal[0] + hw) - bounds[0]; bounds[3] = Math.max(y1, goal[1] + hh) - bounds[1];
  };
  /** in play: everyone in place at time t, moving as the shape does @param {number} t */
  const place = (t) => {
    K[0] = t; for (let s = 0; s < ROWS; s++) { const q = 1 + s * SITE; K[q + AGE] = 0; if (s >= SLOTS) K[q + KIND] = NONE; }
    FEAR.fill(0); LIT.fill(0); scared = 0; from = DR;
    setRates(fit); followPaths(t); settle(N, t, SLOTS);
    X.set(PX); Y.set(PY); VX.set(PU); VY.set(PW); FEAR.fill(0);
    packed = 0; bound();
  };
  /** not flown yet: in place at t = 0 for whoever looks */
  const pose = () => { if (live && !started && !posed) { posed = 1; place(0); } };
  /** what is drawn is up to date: a loop is worked out when somebody looks, not when the clock ticks */
  const fresh = () => {
    pose();
    if (!live && dirty) {
      dirty = 0; packed = 0;
      const n = alive();
      followPaths(V[V_T]); settle(n, V[V_T], cues && cues.length ? startled() : SLOTS);
      if (E.wake > 0) wakeLoop(n);
      let moved = 0;
      for (let i = 0; i < n; i++) moved += Math.abs(PU[i]) + Math.abs(PW[i]);
      stat[0] = moved / 60;
    }
    if (!packed) { packed = 1; pack(alive()); }
  };
  /** @param {number} slot @param {number} kind @param {number | SlotPath} x @param {number} y @param {number} r @param {number} k @param {number} vx @param {number} vy */
  const site = (slot, kind, x, y, r, k, vx, vy) => {
    if (!(slot >= 0 && slot < SLOTS)) throw new Error(`${who}: slot ${slot} (0 .. ${SLOTS - 1})`);
    const q = 1 + slot * SITE, was = K[q + KIND] === kind && !paths[slot];
    dirty = 1;
    if (typeof x === 'function') { if (paths[slot] !== x) { paths[slot] = x; evens[slot] = null; } K[q + KIND] = kind; K[q + SR] = y; K[q + SK] = r; return; }
    paths[slot] = null;
    GIVEN[slot * 2] = vx; GIVEN[slot * 2 + 1] = vy;
    if (!was) { K[q + AGE] = 0; K[q + SVX] = K[q + SVY] = 0; }
    if (vx === vx) { K[q + SVX] = vx; K[q + SVY] = vy; }
    K[q + KIND] = kind; K[q + SX] = x; K[q + SY] = y; K[q + SR] = r; K[q + SK] = k;
  };

  /** a scene with walls: a home from which the wandering would reach into one moves to open air (cloud) @param {import('../live/core.js').Collider} c */
  const house = (c) => {
    housed = 1;
    FP.solid = (/** @type {number} */ x, /** @type {number} */ y) => c.solidAt(x, y);
    if (!home) return;
    const rx = roam * 1.1, ry = roam * 0.83;
    const shut = (/** @type {number} */ x, /** @type {number} */ y) => { for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (c.solidAt(x + i * rx, y + j * ry)) return true; return false; };
    for (let i = 0; i < N; i++) for (let k = 0; k < 24 && shut(goal[0] + A[i], goal[1] + R[i]); k++) {
      A[i] = (hash2(i, 40 + k, seed) - 0.5) * bw; R[i] = (hash2(i, 80 + k, seed) - 0.5) * bh;
    }
    if (started) place(K[0]);
  };
  /** a loud event: a hole opens at once and closes over a second and a half @param {number} x @param {number} y @param {number} r */
  const shock = (x, y, r) => {
    let best = SLOTS;
    for (let s = SLOTS; s < BODIES0; s++) { const q = 1 + s * SITE; if (K[q + KIND] === NONE) { best = s; break; } if (K[q + AGE] > K[1 + best * SITE + AGE]) best = s; }
    const q = 1 + best * SITE;
    K[q + KIND] = SHOCK; K[q + SX] = x; K[q + SY] = y; K[q + SR] = r; K[q + SK] = 0; K[q + SVX] = K[q + SVY] = K[q + AGE] = 0;
  };
  /** what happens in the scene (live/cue.js), as the last tick had it @type {any[] | undefined} */ let cues = undefined;
  /** where in the swarm a cue opens its hole, and how wide: into FEEL and the answer, px @param {any} c @param {number} r */
  const meets = (c, r) => {
    FEEL[F_X] = Math.max(goal[0] - bw * 0.32, Math.min(goal[0] + bw * 0.32, c.R[r + 1])); FEEL[F_Y] = Math.max(goal[1] - bh * 0.32, Math.min(goal[1] + bh * 0.32, c.R[r + 2])); FEEL[F_LATE] = 0.08;
    const k = Math.min(1, (c.C[Q_EAR] || 0.5 * c.C[Q_AIR]) * (/** @type {any} */ (kit).hears ?? 1));
    return k > 0 && c.C[Q_LINE] === 0 && cueReached(c, r) && k * FEEL[F_REST] > 0.1 ? Math.max(bw, bh) * 0.42 * k * FEEL[F_REST] : 0;
  };
  /** in a loop: the holes of the cues, from the time alone → rows in use */
  const startled = () => {
    let s = SLOTS;
    for (const c of /** @type {any[]} */ (cues)) for (let r = 0; r < c.R.length && s < BODIES0; r += Q_ROW) {
      const wide = meets(c, r), a = FEEL[CAME];
      if (!(wide > 0) || a < 0 || a >= 1.8) continue;
      const q = 1 + s++ * SITE;
      K[q + KIND] = SHOCK; K[q + SX] = FEEL[F_X]; K[q + SY] = FEEL[F_Y]; K[q + SR] = wide; K[q + SK] = a < 0.1 ? a * 10 : 1 - eased(0.35, 1.8, a); K[q + SVX] = K[q + SVY] = K[q + AGE] = 0;
    }
    return s;
  };
  /** the table of sites for this tick: slots and their speeds, shocks and their size, bodies; returns the rows in use @param {number} dt @param {LiveCtx} ctx */
  const sites = (dt, ctx) => {
    followPaths(K[0]);
    for (let s = 0; s < SLOTS; s++) {
      const q = 1 + s * SITE;
      if (K[q + KIND] === NONE || paths[s]) continue;
      if (GIVEN[s * 2] !== GIVEN[s * 2] && dt > 0) {                          // no speed given: how far it came, smoothed
        const seen = K[q + AGE] > 0;
        K[q + SVX] += ((seen ? (K[q + SX] - K[q + LX]) / dt : 0) - K[q + SVX]) * 0.25; K[q + SVY] += ((seen ? (K[q + SY] - K[q + LY]) / dt : 0) - K[q + SVY]) * 0.25;
      }
      K[q + LX] = K[q + SX]; K[q + LY] = K[q + SY]; K[q + AGE] += dt;
    }
    let rows = BODIES0;
    if (cues) for (const c of cues) for (let r = 0; r < c.R.length; r += Q_ROW) { const wide = meets(c, r); if (wide > 0 && FEEL[CAME] >= 0 && FEEL[CAME] < dt) { shock(FEEL[F_X], FEEL[F_Y], wide); frights++; } }
    const d = ctx.dist;
    if (scare > 0 && d) for (let r = 0, k = 0; r < d.n && rows < ROWS; r++, k += DSTRIDE) {
      const kind = d.data[k + 7], w = d.data[k + 2], h = d.data[k + 3], x = d.data[k] + w / 2, y = d.data[k + 1] + h / 2;
      if (kind === D_IMPACT) shock(x, y, w / 2 + scare * 0.6);
      if (kind !== D_BODY) continue;
      const q = 1 + rows++ * SITE;
      K[q + KIND] = CHASE; K[q + SX] = x; K[q + SY] = y; K[q + SR] = Math.max(w, h) / 2 + scare * 0.6; K[q + SK] = 1; K[q + SVX] = d.data[k + 4]; K[q + SVY] = d.data[k + 5];
    }
    for (let s = SLOTS; s < BODIES0; s++) {
      const q = 1 + s * SITE;
      if (K[q + KIND] === NONE) continue;
      const a = K[q + AGE] += dt;
      K[q + SK] = a < 0.1 ? a * 10 : 1 - eased(0.35, 1.8, a);
      if (a >= 1.8) K[q + KIND] = NONE;
    }
    return rows;
  };

  const AIR = { x: PX, y: PY, vx: PU, vy: PW }, air = airOf(AIR, alive, rules.radius);
  const kit = {
    kind: way.kind, bounds, reactive: true, stat, goal,
    /** what one hears when they start (live/cue.js) */ answers: ['ear', ['flap', 0.3, 1]],
    /** how many are there: the first `count · density` of them */
    get count() { return alive(); },
    /** 0..1: the share of the members that fly; lower it on a slow machine, at any time */
    get density() { return density; },
    set density(v) { density = clamp01(+v || 0); dirty = 1; packed = 0; },
    /** place and speed of every one, px and px/s (the first `count` are there) */
    get x() { fresh(); return live ? X : PX; }, get y() { fresh(); return live ? Y : PY; },
    get vx() { fresh(); return live ? VX : PU; }, get vy() { fresh(); return live ? VY : PW; },
    /** 0..1 for each: how stirred the glow is (`emis.wake`) */
    get lit() { fresh(); return LIT; },
    /** Where member i is and which way it goes: x, y, radians. Without i the one at share u of them. @param {number} u @param {any} out @param {number} [i] */
    at(u, out, i = Math.min(alive() - 1, Math.floor(u * alive()))) { fresh(); const a = live ? VX : PU, b = live ? VY : PW; out[0] = live ? X[i] : PX[i]; out[1] = live ? Y[i] : PY[i]; if (out.length > 2) out[2] = Math.atan2(b[i], a[i]); },
    /** The air (the water) they carry along: px/s at (x, y). A WindFn. @param {number} x @param {number} y @param {any} out */
    wind(x, y, out) { fresh(); AIR.x = live ? X : PX; AIR.y = live ? Y : PY; AIR.vx = live ? VX : PU; AIR.vy = live ? VY : PW; air(x, y, out); },
    /**
     * Those within r of a place gather round it.
     * @param {number} slot 0 .. 7 @param {number | SlotPath} x px, or the place as a function of time: then r and k move up
     * @param {number} [y] px @param {number} [r] px @param {number} [k] 0 .. 1 the share that comes: sweep it and they come one after another
     */
    attract(slot, x, y = 0, r = typeof x === 'function' ? 1 : 0, k = 1) { site(slot, ATTRACT, x, y, r, k, NaN, NaN); },
    /**
     * They part round a place: a rock, a hull, a beam of light.
     * @param {number} slot 0 .. 7 @param {number | SlotPath} x px, or the place as a function of time: then r and k move up
     * @param {number} [y] px @param {number} [r] px @param {number} [k] scales the hole: 0 shut, 1 open
     * @param {number} [vx] px/s: a loop has to be told how the place moves, by these or by a function @param {number} [vy]
     */
    repel(slot, x, y = 0, r = typeof x === 'function' ? 1 : 0, k = 1, vx = NaN, vy = 0) { site(slot, REPEL, x, y, r, k, vx, vy); },
    /**
     * They part before it and close behind it, and in play they bolt.
     * @param {number} slot 0 .. 7 @param {number | SlotPath} x px, or the place as a function of time: then r moves up
     * @param {number} [y] px @param {number} [r] px @param {number} [vx] px/s, as for repel @param {number} [vy]
     */
    chase(slot, x, y = 0, r = typeof x === 'function' ? 1 : 0, vx = NaN, vy = 0) { site(slot, CHASE, x, y, r, 1, vx, vy); },
    /** Empty a slot. @param {number} slot */
    clear(slot) { paths[slot] = null; K[1 + slot * SITE + KIND] = NONE; dirty = 1; },
    /** A loud event at (x, y): a hole of radius r opens and closes (no arguments: they all burst apart). Returns how many it met; 0 in a loop. */
    scatter(x = goal[0], y = goal[1], r = Math.max(bw, bh) * 0.4) {
      if (!live) return 0;
      pose();
      let m = 0;
      for (let i = 0, n = alive(); i < n; i++) { const dx = X[i] - x, dy = Y[i] - y; if (dx * dx + dy * dy <= r * r) m++; }
      if (m) { shock(x, y, r); frights++; }
      return m;
    },
    /** The middle of the shape (`goal`): in play they fly there. @param {number} x @param {number} y */
    moveTo(x, y) { goal[0] = x; goal[1] = y; dirty = 1; span(bounds[0], bounds[1], bounds[0] + bounds[2], bounds[1] + bounds[3]); },
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      const T = ctx.v[CLOOP], t = ctx.v[CT];
      if (T > 0 && kit.stitched) return;                                      // the stitch steps it, and may be showing a mix
      from = DR; cues = ctx.cues;
      if (rules.solid && ctx.collider && !housed) house(ctx.collider);
      V[V_WIND] = h.wind && ctx.wind ? ctx.wind.at(goal[0], goal[1]) * h.wind : 0;
      air.moved();
      if (T > 0) {                                                            // closed form: only the clock moves
        live = 0; started = 1; dirty = 1;
        setRates(T);
        V[V_T] = t - Math.floor(t / T) * T;
        bound();
        return;
      }
      let gap = t - K[0] - dt;
      if (fit > 0) gap -= fit * Math.round(gap / fit);
      if (!live || !started || Math.abs(gap) > 1.5 * dt + 1e-9) { live = started = 1; place(t - dt); }   // new, or out of sight for a while
      const n = alive(), keep = Math.exp(-dt / 0.5);
      K[0] = V[V_T] = t;
      let most = 0;
      for (let i = 0; i < n; i++) { const f = FEAR[i] * keep; FEAR[i] = f; if (f > most) most = f; }
      const rows = sites(dt, ctx);
      settle(n, t, rows);
      for (let i = flown; i < n; i++) { X[i] = PX[i]; Y[i] = PY[i]; VX[i] = PU[i]; VY[i] = PW[i]; }      // `density` went up
      flown = n;
      FP.n = n; FP.t = K[0];
      if (dt > 0) flockStep(many, dt, FP);
      if (E.wake > 0) wakeLive(n, rows, dt);
      if (most > 0.4 && !scared) { scared = 1; frights++; } else if (most < 0.1) scared = 0;
      let moved = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < n; i++) {
        const x = X[i], y = Y[i], u = VX[i], w = VY[i];
        moved += (u < 0 ? -u : u) + (w < 0 ? -w : w);
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      span(x0 - reach, y0 - reach, x1 + reach, y1 + reach);
      stat[0] = moved * dt; stat[1] = frights;
      packed = 0;
    },
    /** @param {any} b @param {LiveCtx} ctx @param {0|1} pass */
    draw(b, ctx, pass) {
      if (!started) kit.update(0, ctx);
      if (pass === 1 && !(front > 0)) return;
      fresh();
      put(b, pass);
    },
    reset() { live = dirty = 1; started = posed = packed = frights = 0; stat[0] = stat[1] = 0; from = DR; bound(); },

    // ---- those who are flown inside a loop (core/stitch.js createStitch, which tells its length)
    stitched: false,
    /** @param {number} n */
    set loopTicks(n) { fit = n / 60; if (form.runs) { V[V_LOOP] = -1; quick(); } },
    /** seconds until it has forgotten where it was */
    settle: Math.max(6 / FP.hold, 2, E.wake > 0 ? 5 * E.fade : 0),
    stateBytes: K8.length,
    /** @param {Uint8Array} u8 */
    save(u8) { pose(); u8.set(K8); },
    /** @param {Uint8Array} u8 */
    load(u8) { K8.set(u8); live = started = 1; setRates(fit); placeAt(alive(), K[0], NOW, 1); from = DR; packed = 0; },
    drawBytes: DR8.length,
    /** @param {Uint8Array} u8 */
    saveDrawn(u8) { fresh(); u8.set(DR8); },
    /** Until the next tick, draw the members whose own threshold is below `level` as they are and the others as `tail` (saveDrawn) has them. @param {Uint8Array} tail @param {number} level 0 .. 1 */
    blendDrawn(tail, level) {
      fresh();
      from = DR;
      if (level >= 1) return;
      MIX8.set(tail);
      for (let i = 0, k = 0; i < N; i++, k += 3) if ((H[i] * 61.7) % 1 < level) { MIX[k] = DR[k]; MIX[k + 1] = DR[k + 1]; MIX[k + 2] = DR[k + 2]; }
      from = MIX;
    },
    /** createStitch.report, at load: out[0] += members drawn, out[1] += those that stand elsewhere in b, out[2] += how many more b draws. @param {Uint8Array} a @param {Uint8Array} b @param {Float64Array} out */
    diffDrawn(a, b, out) {
      const p = new Int16Array(a.slice().buffer), q = new Int16Array(b.slice().buffer);
      for (let i = 0, k = 0, n = alive(); i < n; i++, k += 3) {
        const was = p[k + 2] !== HIDDEN, is = q[k + 2] !== HIDDEN;
        if (was || is) out[0]++;
        if (was !== is) { out[1]++; out[2] += is ? 1 : -1; } else if (is && Math.abs(p[k] - q[k]) + Math.abs(p[k + 1] - q[k + 1]) > 2) out[1]++;
      }
    },
  };
  /** in play they have to keep up with a shape that moves by itself */
  const quick = () => { setRates(fit); const top = Math.max(speed, V[V_TOP]); FP.maxSpeed = rules.maxSpeed ?? top * 2.4; FP.accel = rules.accel ?? top * 9; };
  if (form.runs) quick();
  bound();
  return { kit, origin: goal };
}
