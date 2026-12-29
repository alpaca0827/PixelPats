// @ts-check
// path — WHERE SOMETHING IS AT SECOND t: a line through the picture, and how one goes along it: how fast, where one stops, what comes
// after its end. It is the plug `path` (core/plugs.js): way(t, out) gives x, y and the turn. A figure walks it, a thread hangs on it, a crowd goes along
// it, what swims or flies takes it as its line, and whatever has moveTo(x, y) is put there each tick: a lamp, painted art, a createDeck one stands on.
//
//   import { createPath } from './engine/path.js';
//   const way = createPath({ through: [[40, 80], [600, 60]], speed: 12 });                    // there and back, soft at the turns
//   way(t, OUT);                                                                              // where it is at second t
//   createPath({ through: FLOORS, speed: 34, wait: 1.2 })                                     // stands at every place: a lift, deck.moveTo(OUT[0], OUT[1])
//   createPath({ through: [[-90, 178], [730, 178]], then: 'again', speed: [[0, 150], [3, 150], [4.8, 0], [7.6, 0], [10, 150]] })   // second, px/s
//   createPath({ through: [[80, 330, 0], [300, 262, 5], [300, 262, 6], [80, 330, 11]] })      // a timetable: x, y and the second it is there
//   createPath({ from: [410, 185] }).circle(320, 185, 90, 42)                                 // drawn on from a place; what swims takes it so
//
// THE LINE
//   through   places [x, y] in order, straight between them; or a line there is: another path, net.way(a, b) of pathNet.js
//   curve     true: one smooth curve through the places
//   from      or: the first place, and on with .line(x, y) · .curve(cx, cy, x, y), bent toward (cx, cy) · .arc(x, y, h), h px over the higher
//             end · .circle(cx, cy, rx, ry, turns 1, dir 1). From alone it goes on level for ever, to the right (speed < 0: to the left)
//   then      at its end: 'back' (default) the way it came · 'again' from the first place, unseen · 'round' on to the first place (default of a line drawn
//             from a place that ends there again: a circle) · 'stay'
// HOW ONE GOES
//   speed     px/s (40), < 0 the other way; or rows [second, px/s] with straight lines between them: a slope is an even push or an even brake
//   laps      in a loop, instead: so many whole laps
//   wait      s it stands at each stop · stops: which places are stops, by number (once it waits or has an ease: all; []: none). The ends of a line always are
//   ease      s it takes to get going and to stop, 0 = none, or [to go, to stop], or a function of 0..1 over the way between two stops. Default:
//             half a cosine over it, its mean speed as given; a timetable .25 s beside a stand
//   every     s after which rows of speed, or places with seconds, begin anew. Without it the last speed goes on, and it stays at the last place
//   phase     0..1 of a lap it is ahead: spread what goes on one line by i / n
//   stride    px after which what goes there repeats (two steps, a stroke of oars): fitted to whole ones, at(t).stride is 0..1 in it
//   steps     stepping({ … }) of path/stepping.js: a timetable walked on feet that stay where they are put
//   loop      s of the loop it is in. Whole laps fit into it: the speed is trimmed. Too slow for one, it sways about its place by as much as its speed goes
//
// WHAT IT HANDS OUT, beside itself: at(t) → one object, rewritten: x, y, turn (radians, 0 right, y down), face 1 or -1, d (px along the line), gone
// (px in all; by rows of speed net, as a wheel turns), speed (px/s), moving, stop (the number of the place it stands at or left last), still (s to the nearest motion, 0 on the way: ease
// a stand by it), turned (s to the nearest change of face), stride and strideLen (px, as fitted) · on(d, out) the point d px along · x, y, s, n,
// len: the line, a point every px or two where it bends.
// Everything is a function of t: nothing is kept, so a loop closes and a frame opened cold is the frame played to. LIMITS. A timetable says by
// itself when it goes and when it comes back: speed, laps, wait, stops and then are refused beside it.

import { takes, wordOf } from './core/options.js';
import { unitOf } from './core/scale.js';
import { addPoint, bent, circled, curveThrough, hop, lineAt, lineFrom, linePoint, straight, Q_D, Q_DIR, Q_DX, Q_DY, Q_GO, Q_GONE, Q_SIZE, Q_STOP, Q_T, Q_X, Q_Y } from './path/shared.js';

/** @typedef {import('./path/shared.js').Line} Line
 * @typedef {{ x: number, y: number, turn: number, face: number, d: number, gone: number, speed: number, moving: boolean, stop: number, still: number,
 *   turned: number, stride: number, strideLen: number }} OnPath */
/**
 * @typedef {((t: number, out: Float32Array | Float64Array | number[]) => void) & Line & {
 *   at: (t: number) => OnPath & Record<string, any>, on: (d: number, out: Float32Array | Float64Array | number[]) => any,
 *   line: (x: number, y: number, steps?: number) => Way, curve: (cx: number, cy: number, x: number, y: number, steps?: number) => Way,
 *   arc: (x: number, y: number, h: number, steps?: number) => Way, circle: (cx: number, cy: number, rx: number, ry: number, turns?: number, dir?: number, steps?: number) => Way,
 *   fit: (T: number) => void, q: Float64Array, run: () => void } & Record<string, any>} Way
 *   fit(T): the loop it is in, 0 = none · q, run(): for a kit, without a boxed float: q[Q_T] the second in, q[…] of path/shared.js out
 */
/** From second a to b along the line from d0 to d1 (the same: a stand), r0 and r1 s to get going and to stop (NaN: eased over all of it), px gone
 * before it, the way it goes, the stop it left last @typedef {{ a: number, b: number, d0: number, d1: number, r0: number, r1: number, gone: number, dir: number, stop: number }} Leg */

const TAU = Math.PI * 2, HZ = 60, EPS = 1e-9, fr = Math.fround, PT = linePoint();
const OPTIONS = takes('createPath', 'through curve from then speed laps wait stops ease every phase stride steps loop');

/**
 * A path (the header).
 * @param {{ through?: ArrayLike<ArrayLike<number>> | Line, curve?: boolean, from?: ArrayLike<number>, then?: 'back' | 'again' | 'round' | 'stay',
 *   speed?: number | ArrayLike<ArrayLike<number>>, laps?: number, wait?: number, stops?: number[], ease?: number | [number, number] | ((u: number) => number),
 *   every?: number, phase?: number, stride?: number, steps?: any, loop?: number }} o
 * @returns {Way}
 */
export function createPath(o) {
  OPTIONS(o);
  const src = /** @type {any} */ (o.through), rows = Array.isArray(src) ? src : null, table = Array.isArray(o.speed) ? o.speed : null, timed = !!rows && rows[0]?.length > 2;
  if (!(rows ? rows[0]?.length >= 2 : src ? src.n > 0 : o.from)) throw new Error('createPath: through what? through: [[x, y], …], or from: [x, y] and on with .line(), .curve(), .arc(), .circle()');
  /** what says it already, and what would say it twice @param {string} by @param {string[]} not */
  const alone = (by, not) => { for (const k of not) if (/** @type {any} */ (o)[k] !== undefined) throw new Error(`createPath: ${by}: leave out ${k}`); };
  if (timed) alone('places with a second say when it goes, stands and comes back', ['speed', 'laps', 'wait', 'stops', 'then']);
  if (table) alone('rows of speed say when it goes and stands', ['laps', 'wait', 'stops', 'ease']);
  if (!timed && !table) alone('only rows of speed and places with seconds begin anew', ['every']);
  if (!timed) alone('steps need a timetable, through: [[x, y, second], …]', ['steps']);
  if (o.steps && typeof o.ease === 'function') throw new Error('createPath: steps: ease is seconds, or [to go, to stop]');
  if (!rows) alone('stops are numbers of the places in through', ['stops']);
  let then = wordOf('createPath: then', o.then ?? 'back', ['back', 'again', 'round', 'stay']), back = then === 'back', round = then === 'round';
  const stops = o.wait !== undefined || !!o.stops || o.ease !== undefined;
  const ph = o.phase ?? 0, ease = o.ease, fn = typeof ease === 'function' ? ease : null, [e0, e1] = typeof ease === 'number' ? [ease, ease] : Array.isArray(ease) ? ease : [NaN, NaN];

  const Q = new Float64Array(Q_SIZE), H = new Float64Array(1);
  const way = /** @type {any} */ ((/** @type {number} */ t, /** @type {any} */ out) => {
    if (o.steps) { const s = way.at(t); out[0] = s.x; out[1] = s.y; if (out.length > 2) out[2] = s.turn; return; }
    Q[Q_T] = t; run(); out[0] = Q[Q_X]; out[1] = Q[Q_Y]; if (out.length > 2) { heading(); out[2] = H[0]; }
  });

  // ---- the line · mark: the number of the point each place is
  /** @type {number[]} */ const mark = [];
  if (rows) {
    const all = round && rows.length > 1 ? [...rows, rows[0]] : rows;
    if (o.curve) Object.assign(way, curveThrough(rows, round));
    all.forEach((p, i) => {
      const q = all[i - 1];
      if (o.curve) { mark.push(i ? mark[i - 1] + (rows.length < 3 ? 1 : Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 2)) : 0); return; }
      if (i) addPoint(way, fr(p[0]), fr(p[1])); else Object.assign(way, lineFrom(fr(p[0]), fr(p[1]), all.length));
      way.len = way.s[i] = fr(way.s[i]); mark.push(i);                // (in single precision, like every place a kit keeps)
    });
  } else Object.assign(way, src ? { x: src.x.slice(0, src.n), y: src.y.slice(0, src.n), s: src.s.slice(0, src.n), n: src.n, len: src.len } : lineFrom(/** @type {any} */ (o.from)[0], /** @type {any} */ (o.from)[1]));

  // F: s of the loop · s of a lap · sways about [S0] by [SHUT] px · px/s · px along at second 0 · what the speed is trimmed by · rows of speed: s after
  // which they begin anew, px of a round of them, px gone at second 0 · px of a stride. K: s into the lap, laps before it, px gone in all
  const F = new Float64Array(10), LOOP = 0, LAP = 1, SHUT = 2, S0 = 3, RATE = 4, START = 5, TRIM = 6, ROUND = 7, WAY = 8, ZERO = 9, K = new Float64Array(3), CUT = new Float64Array(12);
  /** @type {Leg[]} */ let legs = [];
  let stale = true, again = true, strideLen = 0, last = 0, cuts = 0;       // last: the stop it ends at
  const nt = table ? table.length : 0, tt = new Float64Array(nt + 1), tv = new Float64Array(nt + 1), ts = new Float64Array(nt + 1);
  if (table) for (let i = 0; i < nt; i++) {
    tt[i] = table[i][0]; tv[i] = table[i][1];
    if (i && !(tt[i] >= tt[i - 1])) throw new Error('createPath: the rows of speed are [second, px/s], in rising seconds');
  }

  /** the ways between the stops, and the stands, of one lap @param {number} T the loop @returns {Leg[]} */
  const timetable = (T) => {
    /** @type {Leg[]} */ const L = [], s = way.s, left = typeof o.speed === 'number' && o.speed < 0;
    let t = 0, d = left && !timed ? way.len : 0;
    const put = (/** @type {number} */ secs, /** @type {number} */ d1, /** @type {number} */ stop, r0 = NaN, r1 = NaN) => { if (secs > 0) L.push({ a: t, b: t + secs, d0: d, d1, r0, r1, gone: 0, dir: d1 < d ? -1 : 1, stop }); t += secs; d = d1; };
    if (timed) {
      const P = o.every || T || 0, end = rows[rows.length - 1][2];
      rows.forEach((p, i) => { if (i && !(p[2] >= rows[i - 1][2])) throw new Error(`createPath: place ${i} of through comes before the one it follows (${p[2]} s after ${rows[i - 1][2]} s)`); });
      if (P && end > P + 1e-6) throw new Error(`createPath: its places last ${end} s, longer than the ${P} s after which they begin anew`);
      put(rows[0][2], 0, 0);
      for (let i = 1; i < rows.length; i++) put(rows[i][2] - rows[i - 1][2], s[mark[i]], i - 1);
      last = rows.length - 1; again = P > 0; put(P ? P - end : 1 / HZ, d, rows.length - 1);
      // it gets going after a stand and stops before one; through a corner it goes on
      const n = L.length, goes = (/** @type {number} */ i) => { const q = again ? L[(i + n) % n] : L[i]; return !!q && q.d1 !== q.d0; }, r = fn ? [NaN, NaN] : ease === undefined ? [0.25, 0.25] : [e0, e1];
      L.forEach((q, i) => { const most = (q.b - q.a) * 0.45; q.r0 = goes(i - 1) ? 0 : Math.min(r[0], most); q.r1 = goes(i + 1) ? 0 : Math.min(r[1], most); });
      return L;
    }
    const wait = o.wait ?? 0, end = rows ? mark.length - 1 : 1, rate = Math.abs(F[RATE]);
    const at = [...new Set([0, ...(rows && stops ? o.stops ?? mark.map((_, i) => i) : []), end])].filter((i) => i >= 0 && i <= end).sort((a, b) => (left ? b - a : a - b)), px = (/** @type {number} */ k) => (rows ? s[mark[at[k]]] : at[k] ? way.len : 0);
    const stop = (/** @type {number} */ k) => (round && at[k] === end ? 0 : at[k]);        // (the last place of a round is the first)
    // (the speed is that between the ramps; on a short way they are shorter)
    const go = (/** @type {number} */ k, /** @type {number} */ from) => { const q = rate > 0 ? Math.abs(px(k) - d) / rate : 0, a = Math.min(e0, q), b = Math.min(e1, q); put(q + (a === a ? (a + b) / 2 : 0), px(k), stop(from), a, b); };
    const stand = (/** @type {number} */ k) => put(wait, d, stop(k));
    stand(0);
    for (let k = 1; k < at.length; k++) { go(k, k - 1); if (!round || k < at.length - 1) stand(k); }
    if (back) for (let k = at.length - 2; k >= 0; k--) { go(k, k + 1); if (k) stand(k); }
    again = then !== 'stay'; last = stop(at.length - 1);
    if (T > 0 && t > 0 && again) { const c = T / (o.laps ?? Math.max(1, Math.round(T / t))) / t; for (const q of L) { q.a *= c; q.b *= c; q.r0 *= c; q.r1 *= c; } }
    return L;
  };
  /** once for every length of the loop, and when the line has grown: how often what repeats fits into it */
  const fit = () => {
    if (o.then === undefined && !rows) { round = way.n > 2 && Math.hypot(way.x[0] - way.x[way.n - 1], way.y[0] - way.y[way.n - 1]) < 0.5; back = !round; then = round ? 'round' : 'back'; }
    if (round && !rows && way.n > 2 && Math.hypot(way.x[0] - way.x[way.n - 1], way.y[0] - way.y[way.n - 1]) > 0.01) straight(way, way.x[0], way.y[0]);
    const len = way.len, T = F[LOOP], lap = back ? 2 * len : len;
    let rate = typeof o.speed === 'number' ? o.speed : 40 * unitOf();
    if (o.laps !== undefined) { if (!(T > 0)) throw new Error('createPath: laps are counted in a loop: give loop, or a speed'); rate = (lap * o.laps) / T; }
    if (T > 0 && o.every && Math.abs(T / o.every - Math.round(T / o.every)) > 1e-6) throw new Error(`createPath: it begins anew every ${o.every} s, which does not fit into a loop of ${T} s`);
    stale = false; again = true; legs = []; F.fill(0); F[LOOP] = T; F[RATE] = rate; F[TRIM] = 1;
    F[START] = Math.round((rate < 0 ? 1 - ph : ph) * len * 1e6) / 1e6;       // (a start on a whole px stays on it)
    if (table) {
      const every = o.every || T;
      if (every > 0 && tt[nt - 1] - tt[0] > every + 1e-9) throw new Error(`createPath: the rows of speed last ${tt[nt - 1] - tt[0]} s, longer than ${every} s, after which they begin anew`);
      F[ROUND] = every; tt[nt] = tt[0] + every; tv[nt] = tv[0];
      for (let i = 1; i <= nt; i++) ts[i] = ts[i - 1] + ((tv[i] + tv[i - 1]) / 2) * (tt[i] - tt[i - 1]);
      F[WAY] = ts[nt];
      Q[Q_T] = 0; rolled(); F[ZERO] = Q[Q_GONE]; Q[Q_T] = T; rolled();
      const d = Math.abs(Q[Q_GONE] - F[ZERO]);
      if (T > 0 && len > 0 && d > 1e-6) F[TRIM] = (Math.max(1, Math.round(d / lap)) * lap) / d;
    } else if (T > 0 && !timed && !stops && then !== 'stay' && len > 0 && rate !== 0 && Math.round(T / (lap / Math.abs(rate))) < 1) {
      F[SHUT] = Math.min((Math.abs(rate) * T) / TAU, len * 0.5); F[S0] = Math.max(F[SHUT], Math.min(len - F[SHUT], ph * len));
    } else if (timed || (rate !== 0 && (stops || back || then === 'stay') && len > 0)) {
      legs = timetable(T);
      let g = 0; for (const q of legs) { q.gone = g; g += Math.abs(q.d1 - q.d0); }
      legs.forEach((q, i) => { if (q.d1 === q.d0) for (let k = 1; k <= legs.length; k++) { const p = legs[(i - k + legs.length) % legs.length]; if (p.d1 !== p.d0) { if (i >= k || again) q.dir = p.dir; break; } } });     // (it stands as it came)
      F[LAP] = legs.length ? legs[legs.length - 1].b : 0; F[WAY] = g;
    } else if (len > 0 && rate !== 0) {
      F[LAP] = len / Math.abs(rate);
      if (T > 0) { const d = Math.abs(rate * T), k = Math.max(1, Math.round(d / len)); F[LAP] = T / k; F[TRIM] = (k * len) / d; }
    }
    const px = timed ? F[WAY] : len; strideLen = o.stride ? (px > 0 ? px / Math.max(1, Math.round(px / o.stride)) : o.stride) : 0;
  };

  /** px gone at second Q[Q_T] of the rows of speed, before the trim -> Q[Q_GONE] */
  const rolled = () => {
    let t = Q[Q_T], laps = 0;
    if (F[ROUND] > 0) { laps = Math.floor((t - tt[0]) / F[ROUND]); t -= laps * F[ROUND]; }
    const n = F[ROUND] > 0 ? nt + 1 : nt;
    let i = 1;
    if (t <= tt[0]) { Q[Q_GONE] = laps * F[WAY] + tv[0] * (t - tt[0]); return; }
    while (i < n && tt[i] < t) i++;
    if (i >= n) { Q[Q_GONE] = laps * F[WAY] + ts[n - 1] + tv[n - 1] * (t - tt[n - 1]); return; }
    const u = t - tt[i - 1], d = tt[i] - tt[i - 1];
    Q[Q_GONE] = laps * F[WAY] + ts[i - 1] + tv[i - 1] * u + (d > 0 ? ((tv[i] - tv[i - 1]) * u * u) / (2 * d) : 0);
  };
  // piece j of the rows of speed, through the rounds before and after: from second a to b, px/s there, px gone at a; and px/s at the second asked for
  const PC = new Float64Array(6), FAR = 1e6, sign = Math.sign;
  /** @param {number} j */
  const piece = (j) => {
    const laps = F[ROUND] > 0 ? Math.floor(j / nt) : 0, i = j - laps * nt, open = F[ROUND] > 0 ? 0 : i < 0 ? -1 : i >= nt - 1 ? 1 : 0;
    if (i < -1 || i >= nt) return false;
    const k = Math.max(0, i), a = tt[k] + laps * F[ROUND], w = open ? FAR : tt[k + 1] - tt[k];
    PC[0] = open < 0 ? a - w : a; PC[1] = PC[0] + w; PC[2] = tv[k]; PC[3] = open ? tv[k] : tv[k + 1]; PC[5] = laps * F[WAY] + ts[k] - (open < 0 ? w * tv[k] : 0);
    return true;
  };
  /** the piece second Q[Q_T] is in: where two meet, the later one */
  const pieceAt = () => {
    const t = Q[Q_T], laps = F[ROUND] > 0 ? Math.floor((t - tt[0]) / F[ROUND]) : 0, u = t - laps * F[ROUND];
    let i = nt - 1; while (i >= 0 && tt[i] > u) i--;
    return laps * nt + (F[ROUND] > 0 ? Math.max(0, i) : i);
  };
  /** 1 or -1, the way the rows of speed go at second Q[Q_T] (while they stand: as they came), px/s -> PC[4] */
  const wayAt = () => {
    const j = pieceAt(), t = Q[Q_T]; piece(j);
    const v = PC[2] + (PC[1] > PC[0] ? ((PC[3] - PC[2]) * (t - PC[0])) / (PC[1] - PC[0]) : 0);
    let s = sign(v) || (t > PC[0] ? sign(PC[2]) : 0);
    for (let k = j - 1; !s && k >= j - nt - 1 && piece(k); k--) s = sign(PC[3]) || sign(PC[2]);
    for (let k = j; !s && k <= j + nt && piece(k); k++) s = sign(PC[2]) || sign(PC[3]);
    PC[4] = v; return s || 1;
  };
  /** the leg of second K[0] of the lap */
  const legNow = () => { let k = 0; while (k < legs.length - 1 && K[0] >= legs[k].b - EPS) k++; return k; };
  /** where it is along the line at second Q[Q_T], which way it goes, and px gone: never wrapped, for what rolls -> Q */
  const along = () => {
    const t = Q[Q_T], len = way.len;
    let d = F[START], dir = F[RATE] < 0 ? -1 : 1, go = 1;
    if (F[SHUT] > 0) {
      const a = (TAU * t) / F[LOOP];
      Q[Q_GONE] = d = F[S0] + F[SHUT] * Math.sin(a) * dir; if (Math.cos(a) < 0) dir = -dir;
    } else if (legs.length) {
      K[0] = t + ph * F[LAP]; K[1] = again ? Math.floor((K[0] + EPS) / F[LAP]) : 0; K[0] -= K[1] * F[LAP];
      const g = legs[legNow()], T = g.b - g.a, q = Math.max(0, Math.min(T, K[0] - g.a)), a = g.r0, b = g.r1;
      d = g.d0; go = g.d1 !== g.d0 && (again || K[0] < F[LAP]) ? 1 : 0;
      if (g.d1 !== g.d0) {
        const full = T - (a + b) / 2, e = fn ? fn(q / T) : a !== a ? 0.5 - 0.5 * Math.cos((Math.PI * q) / T) : Math.min(1, (q < a ? (q * q) / (2 * a) : q > T - b ? full - ((T - q) * (T - q)) / (2 * b) : q - a / 2) / full);
        d = g.d0 + (g.d1 - g.d0) * e;
      }
      K[2] = K[1] * F[WAY] + g.gone + Math.abs(d - g.d0); Q[Q_STOP] = again || K[0] < F[LAP] ? g.stop : last;
      Q[Q_GONE] = back ? d : d + dir * K[1] * len; dir = g.dir;
    } else if (table) {
      rolled(); d = Q[Q_GONE] = F[START] + (Q[Q_GONE] - F[ZERO]) * F[TRIM];
      const L = back ? 2 * len : len;
      dir = wayAt(); go = PC[4] === 0 ? 0 : 1;
      if (len > 0 && then === 'stay') { if (d < 0 || (d === 0 && dir < 0)) { d = 0; dir = -1; go = 0; } else if (d > len || (d === len && dir > 0)) { d = len; dir = 1; go = 0; } Q[Q_GONE] = d; }
      else if (len > 0) { d -= Math.floor(d / L) * L; if (d > len) { d = L - d; dir = -dir; } }
      Q[Q_STOP] = !round && len > 0 && (d >= len || (dir < 0 && d > 0)) ? (rows ? rows.length - 1 : 1) : 0;
    } else {
      Q[Q_GONE] = F[START] + F[RATE] * t * F[TRIM]; if (F[RATE] === 0) go = 0;
      Q[Q_STOP] = !round && dir < 0 && len > 0 ? (rows ? rows.length - 1 : 1) : 0;
      if (F[LAP] > 0) { const u = t / F[LAP] + ph, f = u - Math.floor(u); d = (F[RATE] < 0 ? 1 - f : f) * len; }
    }
    Q[Q_D] = d; Q[Q_DIR] = dir; Q[Q_GO] = go;
  };
  /** … and what that is in the picture */
  const run = () => {
    if (stale) { const t = Q[Q_T]; fit(); Q[Q_T] = t; }            // (fitting asks for other seconds)
    along();
    const { x, y, s, n } = way, d = Q[Q_D];
    if (n < 2) { Q[Q_X] = x[0] + Q[Q_GONE]; Q[Q_Y] = y[0]; Q[Q_DX] = 1; Q[Q_DY] = 0; return; }
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m] < d) lo = m; else hi = m; }
    const l = s[hi] - s[lo], u = l > 0 ? (d - s[lo]) / l : 0, dx = x[hi] - x[lo], dy = y[hi] - y[lo];
    Q[Q_X] = x[lo] + dx * u; Q[Q_Y] = y[lo] + dy * u; Q[Q_DX] = dx; Q[Q_DY] = dy;
  };
  /** the way it looks there, radians -> H: of a straight piece its own, else by the points around */
  const heading = () => {
    let dx = Q[Q_DX], dy = Q[Q_DY];
    if ((!rows || o.curve) && way.n > 1) { lineAt(PT, way, Q[Q_D]); dx = PT.tx; dy = PT.ty; }
    H[0] = Math.atan2(dy * Q[Q_DIR], dx * Q[Q_DIR]);
  };
  /** 1 or -1, the way it faces at px d, going `dir`; an upright piece keeps the face of the one before @param {number} d @param {number} dir */
  const facing = (d, dir) => {
    const m = way.n - 1; let i = 1;
    while (i < m && way.s[i] < d) i++;
    for (let k = 0; k < m; k++) { const j = (((i - 1 - k * dir) % m) + m) % m, dx = way.x[j + 1] - way.x[j]; if (Math.abs(dx) > EPS) return dx * dir < 0 ? -1 : 1; }
    return dir;
  };
  /** leg i, on through the laps before and after; s to its lap; is it a stand? @param {number} i */
  const leg = (i) => { const n = legs.length; return again ? legs[((i % n) + n) % n] : legs[i]; }, off = (/** @type {number} */ i) => Math.floor(i / legs.length) * F[LAP], stands = (/** @type {number} */ i) => { const g = leg(i); return !!g && g.d1 === g.d0; };
  /** @type {OnPath} */ const S = { x: 0, y: 0, turn: 0, face: 1, d: 0, gone: 0, speed: 0, moving: false, stop: 0, still: 0, turned: 0, stride: 0, strideLen: 0 };
  const at = (/** @type {number} */ t) => {
    Q[Q_T] = t + 1 / HZ; run(); const next = legs.length ? K[2] : Q[Q_GONE];
    Q[Q_T] = t; run(); heading();
    const n = legs.length, q = K[0], c = strideLen, now = n ? K[2] : Q[Q_GONE], dir = Q[Q_DIR];
    S.x = Q[Q_X]; S.y = Q[Q_Y]; S.turn = H[0]; S.d = Q[Q_D]; S.stop = Q[Q_STOP]; S.moving = Q[Q_GO] > 0; S.face = facing(S.d, dir);
    S.speed = table && !S.moving ? 0 : Math.abs(next - now) * HZ; S.gone = n ? now : Math.abs(now - F[START]); S.still = S.moving ? 0 : Infinity; S.turned = Infinity;
    const px = n ? now : way.len > 0 ? (dir < 0 ? way.len - S.d : S.d) : S.gone; S.stride = c > 0 ? px / c - Math.floor(px / c) : 0; S.strideLen = c;
    if (n && !S.moving) {                                               // (stands beside each other are one)
      let a = legNow(), b = a; while (a > -n && stands(a - 1)) a--; while (b < 2 * n && stands(b + 1)) b++;
      S.still = Math.max(0, Math.min(leg(a - 1) ? q - leg(a).a - off(a) : Infinity, leg(b + 1) ? leg(b).b + off(b) - q : Infinity));
    }
    for (let i = again ? -n : 0, f = 0; i < (again ? 2 * n : n); i++) {          // where a way goes another way than the one before
      const g = leg(i); if (g.d1 === g.d0) continue;
      const face = facing((g.d0 + g.d1) / 2, g.dir); if (f && face !== f) S.turned = Math.min(S.turned, Math.abs(q - g.a - off(i)));
      f = face;
    }
    if (table) { SEEN[0] = t; seek(1, dir); seek(-1, dir); }
    return S;
  };

  /** second CUT[AT], where something changes, into CUT, the nearest first, if it lies between CUT[NEAR] and CUT[END] (in slots: a float handed over is a heap object) */
  const AT = 8, NEAR = 9, END = 10, TO = 11;
  const cut = () => {
    const u = CUT[AT], to = CUT[TO];
    if (!((u - CUT[NEAR]) * to > EPS && (CUT[END] - u) * to > EPS)) return;
    let i = cuts++; while (i > 0 && (CUT[i - 1] - u) * to > 0) { CUT[i] = CUT[i - 1]; i--; }
    CUT[i] = u;
  };
  const SEEN = new Float64Array(4), STILL = 1, TURNED = 2, BEGAN = 3;                // [0] the second t it is asked about
  /** of rows of speed: from second t on (to 1) or back (-1), how long until it moves -> S.still, and until it faces another way -> S.turned @param {number} to @param {number} came */
  const seek = (to, came) => {
    const t = SEEN[0]; Q[Q_T] = t; rolled();
    const len = way.len, j0 = pieceAt(), P0 = F[START] - F[ZERO] * F[TRIM];
    const cell = back && len > 0 ? Math.floor((P0 + Q[Q_GONE] * F[TRIM]) / len) * len : 0;      // (it turns, or stays, where it passes an end)
    let dir = came;
    SEEN[STILL] = S.still; SEEN[TURNED] = Infinity; SEEN[BEGAN] = t; let found = 0;
    for (let j = j0; Math.abs(j - j0) < 2 * nt + 2 && found < 3 && piece(j); j += to) {
      const a = PC[0], b = PC[1], v = PC[2], A = b > a ? (PC[3] - v) / (2 * (b - a)) : 0, g = PC[5];
      const end = to > 0 ? b : a;
      let near = to > 0 ? Math.max(a, t) : Math.min(b, t);
      cuts = 0; CUT[NEAR] = near; CUT[END] = end; CUT[TO] = to;
      if (A !== 0) { CUT[AT] = a - v / (2 * A); cut(); }
      if (len > 0 && (back || then === 'stay')) for (let e = -1; e < 2; e++) {
        const c = g - (cell + e * len - P0) / F[TRIM], q = v * v - 4 * A * c;
        if (A === 0) { if (v !== 0) { CUT[AT] = a - c / v; cut(); } } else if (q >= 0) { CUT[AT] = a + (-v + Math.sqrt(q)) / (2 * A); cut(); CUT[AT] = a + (-v - Math.sqrt(q)) / (2 * A); cut(); }
      }
      CUT[cuts++] = end;
      for (let i = 0; i < cuts; i++) {
        const far = CUT[i]; if ((far - near) * to < EPS) continue;
        Q[Q_T] = (near + far) / 2; along();
        if (Q[Q_GO] > 0) {
          const way1 = Q[Q_DIR]; if (!(found & 1)) { found |= 1; SEEN[STILL] = Math.min(SEEN[STILL], Math.abs(near - t)); }
          if (way1 !== dir) { if (to > 0) SEEN[BEGAN] = near; Q[Q_T] = SEEN[BEGAN]; along(); if (!(found & 2) && facing(Q[Q_D], dir) !== facing(Q[Q_D], way1)) { found |= 2; SEEN[TURNED] = Math.abs(SEEN[BEGAN] - t); } dir = way1; }
          SEEN[BEGAN] = far;
        }
        near = far;
      }
    }
    S.still = SEEN[STILL]; if (SEEN[TURNED] < S.turned) S.turned = SEEN[TURNED];
  };

  const draw = (/** @type {(L: Line, ...a: any[]) => void} */ f) => (/** @type {any[]} */ ...a) => { f(way, ...a); stale = true; return way; };
  Object.assign(way, {
    at, q: Q, run, line: draw(straight), curve: draw(bent), arc: draw(hop), circle: draw(circled),
    on(/** @type {number} */ d, /** @type {any} */ out) { lineAt(PT, way, d); out[0] = PT.x; out[1] = PT.y; if (out.length > 2) out[2] = Math.atan2(PT.ty, PT.tx); return out; },
    fit(/** @type {number} */ T) { const L = T || (o.loop ?? 0); if (L !== F[LOOP]) { F[LOOP] = L; stale = true; } },
  });
  F[LOOP] = o.loop ?? 0;
  if (o.steps) o.steps.walk(way, rows, o.every ?? o.loop ?? 0, ease, ph);
  return way;
}
