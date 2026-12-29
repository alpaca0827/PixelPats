// @ts-check
// Key loops: a repeating action (planing, hammering, sewing, sweeping, writing, a breath, a nod) as a few poses at
// times inside one cycle, interpolated smoothly and periodically. Pure: the same cycle position always gives the same
// pose, so it loops seamlessly in a film (c = cycle(t, T, n)) and runs the same in a game (c = t · rate).
//
//   const K = createKeyLoop([
//     //  c     handU  handV  bow       (one row per key: the cycle position 0..1, then any number of values)
//     [0.00,   8,    14,   0.20],     // rest
//     [0.30,   5,    17,   0.12],     // ANTICIPATION: a small move the opposite way, before the action
//     [0.45,  12,    11,   0.35],     // the action: fast (keys close together)
//     [0.60,  12,    11,   0.35],     // hold: the same values twice
//   ], { tension: 1 });
//   keyLoopAt(K, c, OUT);              // OUT[0..2] for this cycle position (allocation-free)
//   keyLoopAt(K, c - 0.06, LAG);       // FOLLOW-THROUGH: a trailing part (a held tool, a sleeve, hair) samples the
//                                      // same keys a little later in the cycle
//
// tension 1 = Catmull-Rom: motion flows through the keys and settles a little past a hold (overshoot reads as weight);
// 0 = every key eases in and out (pose to pose, exact holds, robotic if every key does it). 0.5–1 for most actions.
// Timing comes from the spacing of the keys: an action covered in 0.1 of the cycle snaps, one spread over 0.4 drifts.
//
// A BLOW ends on something hard: a hammer, a stamp, a drum stick, a foot, a door in its frame. End that row with
// { contact: true }: what moves into the key gathers speed all the way from the key before, arrives at its top speed
// and stops dead. It never passes the contact's value, neither on the way in nor after.
//   [0.00,  40,  0],
//   [0.30,  70, -2],                                      // drawn back, slowly
//   [0.42,   0,  5, { contact: true, rebound: 0.3 }],     // down on it in 0.12 of the cycle
//   [0.60,   0,  5],                                      // and it lies there (a hold)
// `rebound` (0; 0..1) is the share of its speed it springs back with. Where the next row holds the value it hops there:
// the first hop is rebound² of the stroke high and 2 · rebound of the stroke's time long, the ones after it shrink the
// same way, and in a short hold all are smaller. Where the next row lifts it, the way up starts at that speed (a stick
// off a drum skin: 0.6–0.9). `contact: [0]` lets only the values of that list strike (0 = the first after c); the
// others ease through the key as they always do, and so does a value that did not move into it. A stroke of two or three
// frames wants the smear of the tool on its way: createMarks({ go: trailing({ edge: (t, out) => … }) }), marks/trailing.js.
//
// ALL THE WAY ROUND. { wrap: 360 } says that the values are angles (2π in radians; [360, 0] gives each value its own, 0 =
// not an angle), so a crank, a wheel or a swung arm need not come back the way it went. Rows are read as written, 0 to
// 720 is two turns, and the way from the last row to the next cycle is the short one: 0, 120, 240 goes on to 360. To
// say it outright, close the loop with a row at c = 1: [0, 0], [0.4, 150], [1, 360]. K.turn holds what each value gains
// per cycle; the output starts anew every cycle (359 → 0: the same angle), so add K.turn[i] · Math.floor(c) for a
// count that runs on.
// Deterministic, allocation-free per call.

import { takes } from '../core/options.js';

/**
 * @typedef {Object} KeyFlags       what a row may end with: [c, v0, v1, …, { contact: true }]
 * @property {boolean | ArrayLike<number>} [contact]   true: every value that moves into this key strikes; a list: these
 * @property {number} [rebound]     share of the speed it springs back with, 0..1 (0)
 *
 * @typedef {Object} KeyLoop
 * @property {number} n         keys
 * @property {number} dims      values per key
 * @property {Float64Array} c   cycle positions, increasing in [0, 1)
 * @property {Float64Array} v   values, n × dims
 * @property {number} tension   0 ease at every key … 1 Catmull-Rom
 * @property {Float64Array} turn   what each value gains per cycle: whole wraps, 0 for what is not an angle
 * @property {Float64Array} gap    per key: cycles to the next one
 * @property {Float64Array} s      per key and value: here, slope out, there, slope in (the way to the next key)
 * @property {Float64Array | null} hop   per key and value: hop height, its length, rebound, cycles since the contact, hops
 */

const P0 = 0, M0 = 1, P1 = 2, M1 = 3, HOP = 5;

const OPTIONS = takes('createKeyLoop', 'tension wrap');

/**
 * @param {ArrayLike<ArrayLike<any>>} keys  rows [c, v0, v1, …], c increasing in [0, 1); a row may end with KeyFlags, and a
 *   last row at c = 1 is the first one again (an angle: whole wraps later)
 * @param {{ tension?: number, wrap?: number | ArrayLike<number> }} [o]  tension (1) · wrap: the full turn of values that
 *   are angles, one for all or one per value (0)
 * @returns {KeyLoop}
 */
export function createKeyLoop(keys, o = {}) {
  OPTIONS(o);
  const last = keys.length ? keys[keys.length - 1] : [], closed = keys.length > 1 && last[0] === 1, n = keys.length - (closed ? 1 : 0);
  if (n < 2) throw new Error('createKeyLoop: at least 2 keys');
  /** @type {Array<KeyFlags | null>} */ const flags = [];
  /** the flags a row ends with, or null @param {ArrayLike<any>} k */
  const flagsOf = (k) => { const f = k[k.length - 1]; return f !== null && typeof f === 'object' ? f : null; };
  const dims = keys[0].length - (flagsOf(keys[0]) ? 2 : 1);
  if (dims < 1) throw new Error('createKeyLoop: each key is [c, value, …]');
  const c = new Float64Array(n), v = new Float64Array(n * dims), tension = o.tension ?? 1;
  for (let i = 0; i < n + (closed ? 1 : 0); i++) {
    const k = keys[i], f = flagsOf(k), m = k.length - (f ? 2 : 1);
    if (m !== dims) throw new Error(`createKeyLoop: key ${i} has ${m} values, expected ${dims}`);
    if (i === n) { flags[0] = flags[0] ?? f; break; }
    flags.push(f);
    c[i] = k[0];
    if (!(k[0] >= 0 && k[0] < 1) || (i > 0 && !(k[0] > c[i - 1]))) throw new Error('createKeyLoop: key positions must increase inside [0, 1)');
    for (let d = 0; d < dims; d++) v[i * dims + d] = k[d + 1];
  }
  // what a value has gained when the first key comes round again
  const turn = new Float64Array(dims);
  for (let d = 0; d < dims; d++) {
    const w = Math.abs(o.wrap === undefined ? 0 : typeof o.wrap === 'number' ? o.wrap : o.wrap[d] ?? 0);
    const on = closed ? last[d + 1] - v[d] : v[(n - 1) * dims + d] - v[d], q = w > 0 ? Math.floor(Math.abs(on) / w + 0.5) * w : 0;
    if (closed && Math.abs(Math.abs(on) - q) > 1e-6 * (w || 1)) throw new Error(`createKeyLoop: the row at 1 is the first row again, but value ${d} is ${last[d + 1]} there and ${v[d]} at the start${w > 0 ? `, which is no whole number of ${w}` : ' (an angle needs `wrap`)'}`);
    turn[d] = on < 0 && q > 0 ? -q : q;
  }
  // key k of the endless row of cycles
  const at = (/** @type {number} */ k) => ((k % n) + n) % n;
  const time = (/** @type {number} */ k) => c[at(k)] + Math.floor(k / n);
  const value = (/** @type {number} */ k, /** @type {number} */ d) => v[at(k) * dims + d] + Math.floor(k / n) * turn[d];
  const gap = new Float64Array(n), s = new Float64Array(n * dims * 4);
  for (let i = 0; i < n; i++) {
    const t0 = time(i), t1 = time(i + 1), dt = t1 - t0, k0 = (tension * dt) / (t1 - time(i - 1)), k1 = (tension * dt) / (time(i + 2) - t0);
    gap[i] = dt;
    for (let d = 0; d < dims; d++) {
      const j = (i * dims + d) * 4, p0 = value(i, d), p1 = value(i + 1, d);
      s[j + P0] = p0; s[j + M0] = (p1 - value(i - 1, d)) * k0; s[j + P1] = p1; s[j + M1] = (value(i + 2, d) - p0) * k1;
    }
  }
  return { n, dims, c, v, tension, turn, gap, s, hop: flags.some((f) => f && f.contact) ? strike(n, dims, gap, s, flags) : null };
}

/**
 * Bend the slopes round every contact, and work out its hops.
 * @param {number} n @param {number} D @param {Float64Array} gap @param {Float64Array} S @param {Array<KeyFlags | null>} flags
 * @returns {Float64Array}
 */
function strike(n, D, gap, S, flags) {
  const hop = new Float64Array(n * D * HOP), hits = [], struck = new Uint8Array(n * D);
  for (let i = 0; i < n; i++) {
    const f = flags[i], a = ((i + n - 1) % n) * D;
    if (!f || !f.contact) continue;
    if (!((f.rebound ?? 0) >= 0 && (f.rebound ?? 0) <= 1)) throw new Error(`createKeyLoop: \`rebound\` of key ${i} is a share, 0..1 (it is ${f.rebound})`);
    for (let d = 0; d < D; d++) {
      const s = (a + d) * 4;
      if ((f.contact !== true && !Array.from(f.contact).includes(d)) || S[s + P0] === S[s + P1]) continue;
      hits.push([i, d]); struck[i * D + d] = 1; S[(i * D + d) * 4 + M0] = 0;
    }
  }
  // a speed into a key that is no contact holds on both sides of it
  const into = (/** @type {number} */ i, /** @type {number} */ d, /** @type {number} */ m1) => {      // the slope at the end of way i
    const b = (i + 1) % n;
    if (struck[b * D + d]) return;
    S[(i * D + d) * 4 + M1] = m1; S[(b * D + d) * 4 + M0] = (m1 / gap[i]) * gap[b];
  };
  // (eight rounds: where one contact follows another, the speed off the first is part of the speed into the second)
  for (let round = 0; round < 8; round++) for (const [i, d] of hits) {
    const a = (i + n - 1) % n, s = (a * D + d) * 4, even = (S[s + P1] - S[s + P0]) / gap[a];           // the mean speed of the way in
    let v0 = S[s + M0] / gap[a];
    if (v0 / even > 1) { v0 = even; S[s + M0] = v0 * gap[a]; if (!struck[a * D + d]) S[(((a + n - 1) % n) * D + d) * 4 + M1] = v0 * gap[(a + n - 1) % n]; }
    const v = 2 * even - v0, e = /** @type {KeyFlags} */ (flags[i]).rebound ?? 0;                        // evenly gathered from v0: the top speed is here
    S[s + M1] = v * gap[a];
    let k = i, l = (k * D + d) * 4, rest = 0;
    while (S[l + P0] === S[l + P1]) { S[l + M0] = S[l + M1] = 0; rest += gap[k]; k = (k + 1) % n; l = (k * D + d) * 4; }
    const away = S[l + P1] - S[l + P0];                                                                  // where it goes from there
    S[l + M0] = 0;
    if (away * v < 0 && k === i) S[l + M0] = -e * v * gap[i] / away > 3 ? 3 * away : -e * v * gap[i];
    if (S[l + M1] / away > 3) into(k, d, 3 * away);                                                      // (steeper, and it would first dip through the contact)
    if (!(rest > 0) || !(e > 0)) continue;
    // hops, as far as the hold has room for them; none lower than 1/64 of the stroke
    const q = Math.min(e, 0.9), room = Math.min(1, (rest * (1 - q)) / (2 * e * gap[a])), len = 2 * e * gap[a] * room, high = -0.5 * e * e * v * gap[a] * room * room;
    let hops = 0;
    for (let h = Math.abs(high); h >= Math.abs(even * gap[a]) / 64; h *= q * q) hops++;
    for (let j = i, since = 0; j !== k; since += gap[j], j = (j + 1) % n) hop.set([high, len, q, since, hops], (j * D + d) * HOP);
  }
  return hop;
}

/**
 * The values at cycle position c (any real number: wrapped into [0, 1)).
 * @param {KeyLoop} K @param {number} c @param {Float64Array | number[]} out  ≥ K.dims entries
 * @returns {Float64Array | number[]} out
 */
export function keyLoopAt(K, c, out) { SLOT[1] = c; return keyLoopSlot(K, SLOT, out); }
const SLOT = new Float64Array(2);

/**
 * keyLoopAt with the cycle position read from q[1] (a typed slot: a float handed to a call that is not inlined is a
 * heap number; anim/motion.js calls this one every tick).
 * @param {KeyLoop} K @param {Float64Array} q @param {Float64Array | number[]} out
 * @returns {Float64Array | number[]} out
 */
export function keyLoopSlot(K, q, out) {
  const n = K.n, C = K.c, S = K.s, D = K.dims, H = K.hop, c = q[1];
  let x = c - Math.floor(c);
  // way i: C[i] ≤ x < C[i + 1] (the last one wraps to C[0] + 1)
  let i = n - 1;
  for (let k = 0; k < n; k++) if (C[k] > x) { i = k - 1; break; }
  if (i < 0) { i = n - 1; x += 1; }
  const dt = K.gap[i], s = dt > 0 ? (x - C[i]) / dt : 0, s2 = s * s, s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
  for (let d = 0, j = i * D * 4; d < D; d++, j += 4) {
    const p0 = S[j], m0 = S[j + 1], p1 = S[j + 2], m1 = S[j + 3];
    if (H === null || p0 !== p1 || m0 !== 0 || m1 !== 0) { out[d] = h00 * p0 + h10 * m0 + h01 * p1 + h11 * m1; continue; }
    // it lies on its contact: that value to the bit, and the hops
    const g = (i * D + d) * HOP;
    let y = p0, h = H[g], l = H[g + 1], u = H[g + 3] + s * dt;
    const e = H[g + 2];
    for (let k = H[g + 4]; k > 0; k--) {
      if (u < l) { y += 4 * h * (u / l) * (1 - u / l); break; }
      u -= l; l *= e; h *= e * e;
    }
    out[d] = y;
  }
  return out;
}
