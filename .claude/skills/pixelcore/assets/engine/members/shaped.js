// @ts-check
// members/shaped — a way of members.js: WHERE YOUR FUNCTION SAYS: letters that bob, a ring, a helix, rain of petals, notes on their staves.
//
//   const ring = (u, v, w, p, out) => { const a = TAU * (u + p); out[0] = Math.cos(a); out[1] = Math.sin(a); out[2] = .5 - .5 * out[1]; };
//   const fall = (u, v, w, p, out) => { out[0] = 2 * u - 1; out[1] = 2 * ((v + p) % 1) - 1; out[2] = w; };
//   const word = (u, v, w, p, out, i) => { out[0] = i / 4 - 1; out[1] = .5 * Math.sin(TAU * (p + i / 9)); };          // look: nine letters
//   life.add(createMembers({ go: shaped({ box: [230, 190, 180, 50], at: ring, period: 12 }), count: 500, colors: DUST }));
//
// shaped({ ... })
//   at       (u, v, w, p, out, i): where member i is: out[0], out[1] from the middle of the box (1 = its edge), out[2] depth 0 near .. 1 far.
//            u, v, w: three numbers of its own, spread evenly over 0 .. 1 · p: rounds of `period` so far (a loop holds a whole number of them)
//   box      [x, y, w, h] px · period 10 s · phase 0 .. 1 · roam 4 px each strays · speed 20 px/s: how fast they are let fly at the least
//
// The function is asked twice for each of them: where it is, and where it was a tick ago, which is its speed. It writes into `out` and must
// give the same for the same numbers. Let what moves turn a whole number of times a round (p, 2 * p, never p / 2), or a loop jumps where it
// starts again (a warning says so). A place may leap, out at one end and in at the other: the member leaps with it, so keep the ends out of
// sight. In play they are let fly as fast as it needs.
// Rules (members/flock.js), what the kit can do (members/shared.js): as for every way that keeps a shape.

import { takes } from '../core/options.js';
import { LENGTHS, TAU, V_LAP, flock, told } from './shared.js';

const OPTIONS = takes('shaped', 'box period phase roam speed at');

/** Where your function says (the header).
 * @param {{ at: (u: number, v: number, w: number, p: number, out: Float64Array, i: number) => void, box?: ArrayLike<number>, period?: number, phase?: number,
 *   roam?: number, speed?: number }} o */
export const shaped = (o) => ({ ...o, lengths: LENGTHS, make: (/** @type {any} */ h, /** @type {any} */ q) => {
  OPTIONS(h);
  if (typeof h.at !== 'function') throw new Error('shaped: at is a function (u, v, w, p, out, i) that says where member i is');
  return flock(h, q, { kind: 'shaped', form: (X) => ({
    ...told(X, h.at, 'shaped'), hops: true, runs: true,
    sow(i, u, v, w) { X.A[i] = u; X.B[i] = v; X.C[i] = w; },
    rates(_T, whole) { X.V[V_LAP] = whole(X.speed / (TAU * 0.36 * X.bw)); },
  }) });
} });
