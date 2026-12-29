// @ts-check
// body/beating — A HOOD THAT BEATS, 10 px across and up, with threads and ribbons that stream from its rim; or one that stands still: a dome over an opening, of
// glass or cloth, with gores, ribs, lappets. (Strands without a hood, a fringe, a kite's tails: createWaveStrands, anim/cloth.js.)
//
//   const J = createBody({ built: beating(), row: JELLYFISH, size: 28 });
//   const spot = J.take({ T: 8, x: 300, y: 120 });  spot.at(r.time).draw(r);     // it rises with each stroke and sinks back; or { T, path }
//   J.step(dt, x, y);  J.draw(r);                                                // live: its strands trail as chains
//   J.set('beat', 0.2);  J.heading = -Math.PI / 2;  J.draw(r, 300, 120);         // a still: squeezed, upright
//
// OPTIONS beating({ … })
//   seed      1 · beat: where in its stroke a take begins, 0..1 (from the seed, so that neighbours beat apart)
// Of createBody it takes size 24 (px across, open), colors (coat; rim: one colour, of the beads; fade: what it goes into as pose.bright falls), mat, z, name
// A ROW     what it is made of: ref.mjs api anim/swim rigBeating. An empty one is a plain dome that stands still
//
// POSES     set('beat', k): k 0..1 of a stroke · set('rest'): open. pose { bright: 1 as made .. 0 gone, lean: the current its strands stream in, radians from
//           straight down, + to the right } to write, any tick; pose.pulse 0..1 to read. heading: where its crown points, -PI / 2 up. Give none and it
//           tips by itself, against the way its strands stream
// JOINTS    crown; hem 0 .. 8, across the near side of the opening from left to right, for cords and lamps; thread 0 .., ribbon 0 ..: their tips
// TOUCHES   none: it has no feet
// TAKE      take({ T, path, laps 1, phase 0 }), the path closed, or on the spot { T, x, y, heading }. Its beat fits T
//
// LIMITS    No light in the coat: 5 to 7 steps, dark to light; the scene's key and lamps model it. Its glow lights nothing: r.addLight at its middle with gi: 0.
// Under 16 px across it has no pleats, under 14 px no dark band.

import { takes, wordOf } from '../core/options.js';
import { rigBeating } from '../anim/swim.js';
import { along, bodyOf, fields, fill, seamOf } from './shared.js';

const OPTIONS = takes('beating', 'seed beat'), TAKE = takes('beating: take', 'T path laps phase x y heading');
const ROW = fields('beating', 'colors base bell dome skirt open under hem hz squeeze bob pattern lip beads ribs hollow ring threads ribbons spread order fade lean glow mat size');

/** A hood that beats, or stands still (the header). @param {{ seed?: number, beat?: number }} [o] */
export const beating = (o = {}) => ({ make, ...o });

/** @param {any} h @param {import('./shared.js').Common} q */
function make(h, q) {
  OPTIONS(h); ROW(q.row);
  const size = q.size ?? 24 * q.S.k, A = /** @type {any} */ (rigBeating({ ...h, row: q.row, colors: q.colors, size, k: q.S.k, mat: q.mat, z: q.z, name: q.name }));
  const { loopAt, wave, looks, turn, hem, crown, tip, pose, threads, ribbons } = A;
  for (const k of ['loopAt', 'wave', 'looks', 'turn', 'hem', 'crown', 'tip', 'threads', 'ribbons']) delete A[k];
  /** @type {Record<string, number>} */ const joints = { crown: 1, hem: 9, ...(threads ? { thread: threads } : {}), ...(ribbons ? { ribbon: ribbons } : {}) };
  // (bright is no pose but a light: it holds from the moment it is written)
  let pulse = 0; const held = { keep() { pulse = pose.pulse; }, swap() { const p = pose.pulse; pose.pulse = pulse; pulse = p; } };
  const B = bodyOf(Object.assign(A, {
    /** @param {any} p a pose by name, or fields of the pose @param {number} [k] how far it is, 0..1 */
    set(p, k = 0) { if (typeof p === 'string') wave(k, wordOf('beating: set', p, ['beat', 'rest']) === 'beat' ? 1 : 0); else fill('beating', pose, p); return A; },
    /** @param {{ T: number, path?: any, laps?: number, phase?: number, x?: number, y?: number, heading?: number }} o */
    take(o) {
      TAKE(o);
      const p = { x: o.x ?? A.x, y: o.y ?? A.y, heading: o.heading, ...o.path }, way = o.path?.len > 0 ? o.path : { x: p.x, y: p.y, tilt: p.heading === undefined ? undefined : p.heading + Math.PI / 2 };
      return along(B, loopAt, { T: o.T, laps: o.laps ?? 1, phase: o.phase ?? 0 }, way, way.len > 0 ? seamOf(way, o.laps ?? 1, o.phase ?? 0, size / 2) : 0);
    },
  }), q, {
    way: 'beating', size, joints, heading: looks, turn, held,
    place(name, i, out) {
      out[2] = looks();
      if (name === 'crown') crown(out); else if (name === 'hem') { hem(i / 8, out); out[2] += Math.PI; } else tip(name === 'ribbon', i, out);
      out[0] += A.x - Math.round(A.x); out[1] += A.y - Math.round(A.y);
    },
  });
  return B;
}
make.way = 'beating'; make.uses = 'size colors mat z name'; make.main = ['coat'];
