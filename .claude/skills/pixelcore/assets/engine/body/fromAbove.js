// @ts-check
// body/fromAbove — SEEN FROM ABOVE: a body on or in the floor one looks down on, 8 to 60 px long, at any heading, at rest, stepping, leaping and
// swimming. The same body from the side is another way: onFour, onMany, bending. A machine that turns under the eye: bakeStack({ pitch: PI / 2 }).
//
//   const frog = createBody({ built: fromAbove(), row: FROG, size: 26 });             // px, nose to rump: legs and tail come on top
//   frog.step(dt, x, y); frog.draw(r);                    // live: it goes to (x, y); heading, pace and the right move follow by themselves
//   frog.leap(x + 60, y - 20);                            // one leap to there: crouch, flight, landing; go on calling step()
//   const lap = frog.take({ T: 8, path });                // round the closed line of a createPath() (path.js)
//   lap.at(r.time).draw(r);                               // seamless; or by hand: frog.set('swim', cycle(t, 1)); frog.heading = 0.4; frog.draw(r, x, y)
//   frog.step(dt, ctl.anim.x, ctl.anim.y)                 // under a player: createTopdown (phys/topdown.js) moves, the body follows
//
// OPTIONS fromAbove({ … })
//   steps     headings in a full turn (16 under 14 px, 24, 32 from 34 px) · turn 480: degrees a second it turns at most
//   idle      true: standing, it blinks and looks about by itself (pose.look, pose.blink); seed 1
//   shade .4  how dark its flat shadow is
// Of createBody it takes size 24, colors (coat and what the row names), outline (none), mat ({ cast: false }: the key makes no second shadow; { gloss: .5 }
//   shines), z, name, and
//   slant     1: from straight above. 0.5 to 0.9: a floor seen at a slant, squashed by it; what is high stands up a little
//   shadow    [0.6, 0.5], or true: px right and down per px of height; false: none
// A ROW     what it is made of: ref.mjs api anim/plan-above
//
// POSES     set(name, phase): 'rest', 'step', 'leap', 'swim', phase 0..1 of it. pose { mode, phase, look -1..1, blink, lift px over the ground }.
//           One the row has no numbers for is drawn as the nearest it has. heading: 0 right, PI / 2 down the picture
// JOINTS    joint(name, i): nose, foot 0 … (right, left, limb by limb), tail, and every part and limb the row names: 0 its right one, 1 its left
// TOUCHES   each foot that is put down, and all of them where a leap ends
// TAKE      take({ T, path, laps 1, phase 0, pose: 'step' | 'swim' }), or on the spot { T, x, y, heading, pose }. A lap has whole strides.
//           It draws its own moment: what you write into pose after take.at(t) shows in frog.build() and frog.draw(r), not in take.draw(r)
// MORE      wet: true: it swims instead of stepping · place(x, y, heading) puts it down there · leaping · press: how hard it stands on what is under
//           it, 1 at rest, 0 in the air, up to 2.5 where it lands: 1.5 * (press - 1) px a leaf dips, a board, a drum · stamp(): the px drawn last, { runs }
//           for a shadow on other ground (medium/above.js: carry) · prepare('step', …): its pictures ahead of time, for a loading screen
//
// LIMITS    Under 12 px toes, feelers and pupils go; under 9 px a body is a drop with a head. It does not roll: a turtle on its back is another row. No
// light in the ramps: the scene's key and lamps model it. A frame draws it for 30 (12 px long) to 600 rects (40 px), 1 to 7 µs.

import { takes, wordOf } from '../core/options.js';
import { rigAbove } from '../anim/plan-above.js';
import { along, bodyOf, fields, fill, seamOf, shiftOf } from './shared.js';

const MODES = ['rest', 'step', 'leap', 'swim'];
const OPTIONS = takes('fromAbove', 'steps turn idle seed shade'), TAKE = takes('fromAbove: take', `T path laps phase x y heading pose:${MODES.join('|')}`);
const ROW = fields('fromAbove', 'colors base flat neck look wave trunk parts limbs tail fins marks poses moves mat size slant shadow outline');

/** Seen from above (the header). @param {{ steps?: number, turn?: number, idle?: boolean, seed?: number, shade?: number }} [o] */
export const fromAbove = (o = {}) => ({ make, ...o });

/** @param {any} h @param {import('./shared.js').Common} q */
function make(h, q) {
  OPTIONS(h); ROW(q.row);
  const size = q.size ?? 24 * q.S.k, A = rigAbove({ ...h, row: q.row, colors: q.colors, size, slant: q.slant, shadow: shiftOf('fromAbove', q.shadow, [0.6, 0.5]), mat: q.mat, outline: q.outline, z: q.z, name: q.name });
  const { loopAt, at, pose, eye } = A, limbs = Object.keys(q.row.limbs ?? {}), XY = [0, 0], step = q.row.moves?.step, duty = step?.duty ?? 0.6, high = Math.max(1, size * 0.05);
  const wide = limbs.map((k) => { const l = q.row.limbs[k]; return Math.max(1, Math.round(size * 2 * (l.toes ? l.toes.len * 0.5 : l.r ? l.r[l.r.length - 1] : l.form[l.form.length - 1][1]))); });
  /** @type {Record<string, number>} */ const joints = { nose: 1 };
  if (limbs.length) joints.foot = limbs.length * 2;
  if (q.row.tail) joints.tail = 1;
  for (const k of limbs) joints[k] = 2;
  for (const [k, p] of Object.entries(q.row.parts ?? {})) joints[k] = p.pair ? 2 : 1;
  const place = (/** @type {string} */ name, /** @type {number} */ i, /** @type {any} */ out) => {
    const own = name === 'foot' ? limbs[i >> 1] : name, left = name === 'foot' ? i & 1 : i;
    if (name === 'nose' && !q.row.parts?.nose) { out[0] = Math.cos(pose.heading) * size * 0.5; out[1] = Math.sin(pose.heading) * size * 0.5 * eye[0] - pose.lift * eye[1]; } else if (at(left ? `${own}-` : own, XY)) { out[0] = XY[0]; out[1] = XY[1]; } else out[0] = out[1] = 0;
    out[2] = pose.heading;
  };
  let mode = pose.mode; const K = new Float64Array(5), held = {
    keep() { mode = pose.mode; K[0] = pose.phase; K[1] = pose.heading; K[2] = pose.look; K[3] = pose.blink; K[4] = pose.lift; },
    swap() { const m = pose.mode, p = pose.phase, h = pose.heading, l = pose.look, b = pose.blink, u = pose.lift; pose.mode = mode; pose.phase = K[0]; pose.heading = K[1]; pose.look = K[2]; pose.blink = K[3]; pose.lift = K[4]; mode = m; K[0] = p; K[1] = h; K[2] = l; K[3] = b; K[4] = u; },
  };
  const B = bodyOf(Object.assign(A, {
    /** @param {any} p a move by name, or fields of the pose @param {number} [k] how far it is, 0..1 */
    set(p, k = 0) { if (typeof p === 'string') { pose.mode = /** @type {any} */ (wordOf('fromAbove: set', p, MODES)); pose.phase = k; pose.lift = 0; } else fill('fromAbove', pose, p); return A; },
    /** @param {number} x @param {number} y */ bounds(x, y) { const b = A.peek().box; return [Math.round(x) + b[0], Math.round(Math.round(y) - pose.lift * eye[1]) + b[1], b[2], b[3]]; },
    /** @param {{ T: number, path?: any, laps?: number, phase?: number, x?: number, y?: number, heading?: number, pose?: string }} o */
    take(o) {
      TAKE(o);
      const spot = !o.path || !(o.path.len > 0), way = spot ? { x: o.x ?? A.x, y: o.y ?? A.y, heading: o.heading ?? pose.heading, mode: o.pose, ...o.path } : o.path;
      return along(B, spot ? loopAt : (t, T, line, laps, phase) => loopAt(t, T, line, laps, phase, /** @type {any} */ (o.pose)), { T: o.T, laps: o.laps ?? 1, phase: o.phase ?? 0 }, way, spot ? 0 : seamOf(way, o.laps ?? 1, o.phase ?? 0, size / 2));
    },
  }), q, {
    way: 'fromAbove', size, joints, place, held, heading: () => pose.heading, turn: (a) => { pose.heading = a; }, feet: limbs.length * 2,
    foot(i, out) {
      out[3] = wide[i >> 1];
      const ph = pose.phase + (((i >> 1) + i) & 1) * 0.5;
      out[2] = pose.mode === 'step' ? (ph - Math.floor(ph) < duty ? 0 : high) : pose.mode === 'leap' ? (A.press > 0 ? 0 : Math.max(1, pose.lift)) : pose.mode === 'swim' ? high : 0;
    },
  });
  // (live, its feet are asked at every step)
  const go = A.step;
  A.step = (/** @type {any[]} */ ...a) => { /** @type {any} */ (go)(...a); B.build(); return A; };
  const put = A.place;
  A.place = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number | undefined} */ heading) => { put(x, y, heading); B.jump(); B.build(); };
  for (const k of ['loopAt', 'at', 'eye']) delete /** @type {any} */ (A)[k];
  return B;
}
make.way = 'fromAbove'; make.uses = 'size colors outline slant mat shadow z name'; make.main = ['coat'];
