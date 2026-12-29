// @ts-check
// body/winged — WITH WINGS: whatever flies by beating them, 10 to 140 px from wing tip to wing tip, from any side, above and below, on the ground, on
// a branch and in the air. Specks of them by the hundred: members.js. Four legs that wear wings: onFour, and carry() below.
//
//   const bird = createBody({ built: winged(), row: CROW, size: 64 });              // px from tip to tip, wings spread
//   bird.set('perch'); bird.build(); bird.draw(r, x, branchY);                      // a still: a pose by name or your own
//   bird.set('glide', t * 2.6); bird.heading = 0.6; bird.build(); bird.draw(r, x, y);          // in the air by hand: the phase of its beat, in beats
//   const trip = bird.take({ T: 10, x: 120, y: 200, cues: [{ t: 1, fly: [330, 150], in: 2 }, { t: 4, pose: 'preen' }, { t: 6, fly: [120, 200], in: 2 }] });
//   trip.at(r.time).draw(r);                                                        // it takes off, flies there, lands, preens, comes back
//   const M = bird.live({ x: 120, y: 200 }); M.fly(300, 140); M.step(1 / 60); M.draw(r);                    // the same, live
//
// OPTIONS winged({ … })
//   only      'wings': no body, for carry() · steps  headings in a turn (by size) · keep 600: pictures kept
// Of createBody it takes size 48, colors (coat and what the row names), z, name, mat, and
//   tone      'form': light and shade in ramp steps from `light`. 'lit': the scene's key and lamps model it, a wing's underside goes dark under a high sun,
//             and with a lamp behind it a thin wing glows (the row's `thin`)
//   slant     0.16 how far the eye looks down: 0 level, 1 from straight above, -1 from straight below, -0.5 one that flies overhead
//   outline   a colour: 1 px round it (none) · shadow [0.6, 0.5]: px right and down per px of height, for shade()
// A ROW     what it is made of: ref.mjs api anim/winged
//
// POSES     set(pose, phase): on the ground perch crouch sit sleep preen peck look call dry stretch, in the air glide soar dive flare dangle, or fields of
//           your own (anim/winged-poses.js); phase, in the air: where its wings are in a beat, 0 the top. beat(phase, beat, amount) with another beat
// JOINTS    joint(name, i): head, beak, eye, back, belly, tail, middle, shoulder, wing 0 1 (the tips, near first), foot 0 1
// TOUCHES   a foot that is put down, and both of them where a flight or a hop ends
// TAKE, LIVE   ref.mjs api anim/winged-move: the cues, and go face walk fly follow add of what live() gives
// MORE      carry(r, x, y, z): its wings alone on another body, the far ones behind it, the near ones before it; (x, y) between the shoulders ·
//           shade(r, x, y, ground): its shadow; seen from above `ground` is its height · stamp: its picture as runs · lift: px it is off the ground now
//
// LIMITS    Under 16 px marks and feet go, the outline has to say it. A wing does not bend round what it touches. A picture is built when it is first asked
// for and kept: 60 to 400 rects. Deterministic.

import { takes } from '../core/options.js';
import { rigWinged } from '../anim/winged.js';
import { liveWinged, takeWinged } from '../anim/winged-move.js';
import { WV } from '../anim/winged-poses.js';
import { bodyOf, fields, shiftOf, sideOf } from './shared.js';

const OPTIONS = takes('winged', 'only:wings steps keep');
const ROW = fields('winged', 'colors base step trunk neck head ground air wings tail legs parts marks beat flight walk poses hangs metres thin clear eyeColor pupilColor eyeSize glint look blink turn wind mat size tone slant shadow outline');

/** With wings (the header). @param {{ only?: 'wings', steps?: number, keep?: number }} [o] */
export const winged = (o = {}) => ({ make, ...o });

/** @param {any} h @param {import('./shared.js').Common} q */
function make(h, q) {
  OPTIONS(h); ROW(q.row);
  shiftOf('winged', q.shadow, null);
  const size = q.size ?? 48 * q.S.k, W = /** @type {any} */ (rigWinged({ ...h, row: q.row, colors: q.colors, size, tone: q.tone, light: q.light, slant: q.slant, shadow: q.shadow, mat: q.mat, outline: q.outline, z: q.z, name: q.name }));
  const { J, vec, pose, set } = W, legs = q.row.legs ? [q.row.legs].flat()[0] : null, wide = Math.max(1, Math.round((legs?.toes?.[0] ?? 0.1) * W.k)), feet = legs && h.only !== 'wings' ? 2 : 0;
  /** @type {Record<string, number>} */ const joints = { wing: 2, ...(h.only === 'wings' ? {} : { head: 1, beak: 1, eye: 1, back: 1, belly: 1, tail: 1, middle: 1 }), shoulder: 1, ...(feet ? { foot: 2 } : {}) };
  W.lift = 0;
  const B = bodyOf(Object.assign(W, {
    /** @param {any} p a pose by name, or fields of one @param {number} [phase] in the air: where the wings are in a beat */
    set(p, phase) { set(p); if (phase !== undefined) W.beat(phase); return W; },
    /** @param {any} o */ take: (o) => takeWinged(B, o), /** @param {any} [o] */ live: (o) => liveWinged(B, o),
  }), q, {
    way: 'winged', size, joints, heading: () => pose.heading, turn: (a) => { pose.heading = a; }, feet,
    place(name, i, out) { const p = name === 'wing' ? J.tips[i] : name === 'foot' ? J.feet[i] : J[name]; out[0] = p[0]; out[1] = -p[1]; out[2] = sideOf(pose.heading); },
    foot(i, out) { out[2] = vec[WV.AIR] >= 0.5 ? 99 : Math.max(0, J.feet[i][1]) + W.lift; out[3] = wide; },
  });
  return B;
}
make.way = 'winged'; make.tones = 'form lit'; make.uses = 'size colors tone light outline slant mat shadow z name'; make.main = ['coat'];
