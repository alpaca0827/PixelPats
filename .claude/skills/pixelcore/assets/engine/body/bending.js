// @ts-check
// body/bending — A LONG BODY THAT BENDS, 12 to 500 px from the nose to the root of the tail: it lies along a line and follows its own head, with fins, flippers,
// a crest, or bare. What swims, crawls on its belly, or hangs and flies in the wind. (On legs: onFour, onMany; seen from above and swimming: fromAbove.)
//
//   const eel = createBody({ built: bending(), row: EEL, size: 160 });
//   const lap = eel.take({ T: 8, path });  lap.at(r.time).draw(r);               // along the line of a createPath() (path.js); seamless
//   const spot = eel.take({ T: 8, x: 300, y: 120, heading: 0 });                 // on the spot, heading right
//   eel.step(dt, x, y);  eel.draw(r);                                            // live: the head goes to (x, y), the body follows its track
//   eel.set('swim', 0.3);  eel.heading = Math.PI;  eel.draw(r, 300, 120);        // a still, straight
//
// OPTIONS bending({ … })
//   width     px at its widest, in place of the row's girth: as thick as it is, whatever its length
//   zAt       (x, y, s) => z for the part of the body at (x, y), s px along its path: to pass behind a post
//   facing    the side it looks to before its first step (1) · cruise: px/s at which it beats in full (0.6 x its size) · n: joints of its spine (by size)
// Of createBody it takes size 120, colors (coat; pale: its belly, fin, fade: what it goes into as pose.bright falls), outline (none), mat, z, name
// A ROW     what it is made of: ref.mjs api anim/swim
//
// POSES     set('swim', k): k 0..1 of a stroke · set('rest'): along its line without a wave. pose { bank: radians it is rolled, bright: 1 as made .. 0 gone:
//           its tones and its glow go into colors.fade } to write, any tick; pose.speed to read. heading: 0 right, PI / 2 down; it never swims belly up
// JOINTS    nose, eye, tail; back 0 .. 8 and belly 0 .. 8, from the head to the tail, for a rider, lamps, ropes · at(u, b, out): any place on its skin
// TOUCHES   none: it has no feet
// TAKE      take({ T, path, laps 1, phase 0 }), the path closed, or open with both ends off screen: the whole body crosses once a lap. Or on the spot
//           { T, x, y, heading }. Its beat fits T
// MORE      nodes { x, y }: the line of its spine, n points · width
// WHERE IT CROSSES ITSELF the part nearer the head lies over, unless zAt puts it farther away, and darkens the lower one along its edge.
// A PLANE (a whale in the sky): build it in the layer's px, then planeAt(PL, r.camera.x, r.camera.y); it.draw({ batch: OB.plane(r.batch, PL) }) (live/core.js)
//
// LIMITS    A curve tighter than about 0.7 widths folds the inner side. Under 5 px wide it has no dark back, under 3 px no belly. No light in the ramps: the
// scene's key and lamps model it. A 160 px body is about 1,700 px sent to the batch (0.1 ms), one of 460 px 10,000 (0.9 ms).

import { takes, wordOf } from '../core/options.js';
import { rigBending } from '../anim/swim.js';
import { along, bodyOf, fields, fill, seamOf } from './shared.js';

const OPTIONS = takes('bending', 'width zAt facing cruise n'), TAKE = takes('bending: take', 'T path laps phase x y heading');
const ROW = fields('bending', 'colors girth profile base backAt bellyAt mouth pleats pattern wave fins eyes gill spots roll turned mat size outline');

/** A long body that bends (the header). @param {{ width?: number, zAt?: (x: number, y: number, s: number) => number, facing?: number, cruise?: number, n?: number }} [o] */
export const bending = (o = {}) => ({ make, ...o });

/** @param {any} h @param {import('./shared.js').Common} q */
function make(h, q) {
  OPTIONS(h); ROW(q.row);
  const size = q.size ?? 120 * q.S.k, A = /** @type {any} */ (rigBending({ ...h, row: q.row, colors: q.colors, size, outline: q.outline, mat: q.mat, z: q.z, name: q.name }));
  const { loopAt, wave, at, pose, looks, turn } = A, eye = q.row.eyes, OUT = new Float64Array(3);
  for (const k of ['loopAt', 'wave', 'looks', 'turn']) delete A[k];
  /** @type {Record<string, number>} */ const joints = { nose: 1, ...(eye ? { eye: 1 } : {}), back: 9, belly: 9, tail: 1 };
  // (bright is no pose but a light: it holds from the moment it is written)
  let bank = 0; const held = { keep() { bank = pose.bank; }, swap() { const b = pose.bank; pose.bank = bank; bank = b; } };
  const B = bodyOf(Object.assign(A, {
    /** @param {any} p a pose by name, or fields of the pose @param {number} [k] how far it is, 0..1 */
    set(p, k = 0) { if (typeof p === 'string') wave(k, wordOf('bending: set', p, ['swim', 'rest']) === 'swim' ? 1 : 0); else fill('bending', pose, p); return A; },
    /** @param {{ T: number, path?: any, laps?: number, phase?: number, x?: number, y?: number, heading?: number }} o */
    take(o) {
      TAKE(o);
      const way = o.path?.len > 0 ? o.path : { x: o.x ?? A.x, y: o.y ?? A.y, heading: o.heading ?? looks(), ...o.path };
      return along(B, loopAt, { T: o.T, laps: o.laps ?? 1, phase: o.phase ?? 0 }, way, way.len > 0 ? seamOf(way, o.laps ?? 1, o.phase ?? 0, size / 2, size) : 0);
    },
  }), q, {
    way: 'bending', size, joints, heading: looks, turn, held,
    place(name, i, out) {
      if (name === 'back' || name === 'belly') at(i / 8, name === 'back' ? 0 : 1, OUT); else if (name === 'eye') at(eye.u ?? 0.05, eye.b ?? 0.35, OUT); else at(name === 'tail' ? 1 : -1, 0.5, OUT);
      out[0] = OUT[0] - Math.round(A.x); out[1] = OUT[1] - Math.round(A.y); out[2] = OUT[2];
    },
  });
  return B;
}
make.way = 'bending'; make.uses = 'size colors outline mat z name'; make.main = ['coat'];
