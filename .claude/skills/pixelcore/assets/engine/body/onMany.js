// @ts-check
// body/onMany — MASSES ON AS MANY LIMBS AS YOU GIVE THEM, up to 16: eight thin legs round a small body, six under a shell, four under a table top, two that
// bend backward, one eye on a dome with telescoping arms, or a ball without any. It stands, walks, crouches and reaches, from any side. A row says what it is
// made of. (People: onTwo. Animals on four legs, with a skin over their joints: onFour.)
//
//   const spider = createBody({ built: onMany(), row: SPIDER, size: 24 });
//   const lap = spider.take({ T: 8, path });  lap.at(r.time).draw(r);             // round a createPath() line (path.js): seamless, no foot slides
//   spider.step(dt, x, y);  spider.draw(r);                                       // live: it goes to (x, y); heading, stride and the walk follow
//   spider.set('walk', cycle(t, T, 6)); spider.heading = 0.8; spider.build(); spider.draw(r, x, floorY);                      // by hand
//   spider.joint('foot', 2); spider.joint('palp');                                // a path: for a thread, a lamp, a hand on something
//
// OPTIONS onMany({ … })
//   views     headings it turns to on a way (8; 16 for a large body on a curve)
// Of createBody it takes size (px from the floor to the top of its trunk; as the row is written), colors (coat, legs, trim and what the row names), light, outline,
// edge ({ color, light }, or a list: a lit edge), slant (0.5: how much of a way into the picture shows as px up the picture), mat, shadow (true; 'full': the
// whole ellipse, for a floor seen from above; false), z, name, parts (more masses, as the row's), add (fig, J, layer, k): your own shapes on it
// A ROW     what it is made of: ref.mjs api anim/plan
//
// POSES     set('stand') · set('walk', k): k 0..1 of a stride · set('crouch', k): 1 as low as it goes. pose, to write: halfStride and lift px, feet (two numbers a leg,
//           near, far, near …: u from its place at rest and px over the floor, NaN = as the pose has it), hands (two a hand, u and v from the root), swing,
//           bob, crouch, look (px the head goes forward), nod, lean, sy, breath -1..1, blink, way (radians its walk goes off its heading: 0 ahead). heading:
//           0 right, PI / 2 to you, -PI / 2 away
// JOINTS    body, head, eye, foot 0 .. and knee 0 .., hand and elbow, near first; each shape of the row by the name of its part: its last point
// TOUCHES   each foot that is put down: in a walk, where the pose has put it
// TAKE      take({ T, path, laps 1, phase 0 }), the path closed; heading: the same all the way (a crab). Or on the spot { T, x, y, heading, pose: 'walk',
//           strides: whole ones in T (one a second) }
// MORE      J: every joint in px of the body (bodyU, tipU[i] …) · fig, part: its figure (anim/figure.js) · eyes · scale: px for one px of the row
//
// LIMITS    A level floor: on a slope or a wall write pose.feet. Under 0.6 of the size it is written at, legs are thinner than a px: a small one is members.js.
// No light in the ramps. A build and a draw take 0.05 to 0.2 ms; a build leaves about 1.5 KB of short-lived numbers.

import { takes, wordOf } from '../core/options.js';
import { rigMany } from '../anim/plan.js';
import { bodyOf, fields, fill, headingOf, walks } from './shared.js';

const OPTIONS = takes('onMany', 'views');
const ROW = fields('onMany', 'body head eyes limbs gait hands parts shapes marks colors grid size mat outline shadow');
const MODES = ['stand', 'walk', 'crouch'];

/** On many legs, or on one (the header). @param {{ views?: number }} [o] */
export const onMany = (o = {}) => ({ make, ...o });

/** @param {any} h @param {import('./shared.js').Common} q */
function make(h, q) {
  OPTIONS(h); ROW(q.row);
  const A = /** @type {any} */ (rigMany({ row: q.row, colors: q.colors, size: q.size, k: q.S.k, light: q.light, outline: q.outline, edge: q.edge, mat: q.mat, shadow: q.shadow, z: q.z, name: q.name, parts: q.parts, add: q.add }));
  const { pose, J, fig, eyes, pace, legs, arms, over, sole, shapes } = A, P = new Float64Array(2), Q = new Float64Array(2), heading = () => headingOf(pose);
  for (const k of ['pace', 'legs', 'arms', 'over', 'sole', 'shapes']) delete A[k];
  /** px of the body → out: px right and down of the root */
  const at = (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ z, /** @type {Float64Array} */ out) => { fig.z(z); fig.at(u, v, out); fig.z(0); };
  /** @type {Record<string, number>} */ const joints = { body: 1 };
  if (q.row.head) joints.head = 1;
  if (q.row.eyes) joints.eye = q.row.eyes.spread > 0 ? 2 : 1;
  if (legs.length) joints.foot = joints.knee = legs.length;
  if (arms.length) joints.hand = joints.elbow = arms.length;
  for (const s of shapes) joints[s.part] ??= s.pair ? 2 : 1;
  const B = bodyOf(Object.assign(A, {
    /** @param {any} p a pose by name, or fields of the pose @param {number} [k] how far it is */
    set(p, k = 0) {
      if (typeof p === 'string') { pose.mode = wordOf('onMany: set', p, MODES); pose.crouch = p === 'crouch' ? k : 0; if (p === 'walk') pose.stride = k; return A; }
      fill('onMany', pose, p); return A;
    },
  }), q, {
    way: 'onMany', size: q.size ?? (q.row.body.v + q.row.body.rv) * A.scale, joints, heading, turn: (a) => { pose.yaw = a; }, feet: legs.length,
    place(name, i, out) {
      out[2] = heading();
      const limb = name === 'foot' || name === 'knee' ? legs[i] : name === 'hand' || name === 'elbow' ? arms[i] : -1;
      if (limb >= 0) {
        const z = J.tipZ[limb], tip = name === 'foot' || name === 'hand';
        at(J.jointU[limb], J.jointV[limb], z, P); at(J.tipU[limb], J.tipV[limb], z, Q);
        out[0] = tip ? Q[0] : P[0]; out[1] = tip ? Q[1] : P[1]; out[2] = Math.atan2(Q[1] - P[1], Q[0] - P[0]);
      } else if (name === 'eye' && eyes.on[i]) { out[0] = eyes.x[i] + eyes.w / 2; out[1] = eyes.y[i] + eyes.h / 2; } else if (name === 'body' || name === 'head' || name === 'eye') {
        const on = name !== 'body' && q.row.head; at(on ? J.headU : J.bodyU, on ? J.headV : J.bodyV, 0, P); out[0] = P[0]; out[1] = P[1];
      } else {
        const s = shapes.find((/** @type {any} */ e) => e.part === name), b = s.pts[s.pts.length - 1];
        at((b[0] ? J.headU : J.bodyU) + b[1 + i], (b[0] ? J.headV : J.bodyV) + b[3], (i ? -1 : 1) * b[4], P); out[0] = P[0]; out[1] = P[1];
      }
    },
    foot(i, out) { out[2] = over(legs[i]); out[3] = sole(legs[i]); },
  });
  return Object.assign(B, walks('onMany', B, { pace, go: (k, _, off = 0) => { pose.way = off; A.set('walk', k); }, still: () => { A.set('stand'); }, slant: q.slant, views: h.views }));
}
make.way = 'onMany'; make.uses = 'size colors light outline edge slant mat shadow z name parts add'; make.main = ['coat'];
