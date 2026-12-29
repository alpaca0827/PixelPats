// @ts-check
// body/onTwo — ON TWO LEGS, UPRIGHT, 14 to 160 px: whatever stands, walks, sits, kneels and does something with its hands, from every side. Over 80 px it has a face, hands
// that close round things and cloth that creases. (Under 14 px: drawTiny. On two legs that bend backward: onMany.)
//
//   const who = createBody({ built: onTwo(), size: 40, row: { hem: 0.36, hairLen: 0.05 }, colors: { skin: SKIN, top: COAT, legs: JEANS, shoes: BOOT, hair: HAIR } });
//   const lap = who.take({ T: 8, path });  lap.at(r.time).draw(r);               // along a createPath() line: seamless
//   who.step(dt, x, y);  who.draw(r);                                            // live: it goes to (x, y); heading and stride follow
//   who.set('walk', phase); who.set('wave', 1, { beat }); who.heading = VIEWS.back; who.build(); who.draw(r, x, floorY);            // by hand: legs, then arms
//   life.add(createThreads({ held: swung({ from: who.joint('hand'), len: 9 }) }));       // a joint is a path: for a lamp, a rope, a trail
//
// OPTIONS onTwo({ … })
//   drawn     'solid': grown-up proportions, true from every side · 'side': a large head on a small body, made for the side view, 18 to 48 px: small, cute, in a game
//   show      solid: degrees the head looks out toward you in the side view (30; 0: a strict profile)
//   eyes      false: none drawn · drawHead (fig, J) => …  side: your own head in place of head, nose and hair: an animal's, a helmet, a mask (parts of layer 'head')
//   legsOn    the tone the legs are seen on: their line, that of the shoes and of parts with `apart: true` stands off it (setGround(tone) changes it) · legsLine: that line, by colour
//   below     px of room under the root for who rides (0.45 of its size) · smooth  side: true: no rounding of bob, breath and look, for a large one
// Of createBody it takes size: px it stands tall · colors: skin and top, which it needs, legs, shoes, hair, over, hat, pack, skirt …; one ramp alone paints all of it, a statue ·
// outline (solid: none; side: the line, and the eye) · light · edge · mat · shadow (true, 'full', false) · z · name · parts, add (fig, J, layer) as onMany; solid: tone ('form', 'flat'; over 80 px 'lit' too), slant (0:
// px a thing stands lower in the picture for each px it comes nearer; 0.5 on a floor seen at a slant)
// A ROW     head, build, hem, sleeve, hairLen, folds, belt, a hat's brim, a hood, a drape …: ref.mjs api anim/biped; over 80 px: anim/biped-large, anim/biped-head
//
// POSES     the legs: set('stand'), 'sit', 'kneel', 'ride', 'free' (feet of your own), 'none' · set('walk', k): k 0..1 of a stride. Each lets the arms hang
//           the arms over them: set(gesture, k 1, { side, aim, beat, from }): up point wave hold fold hips clap carry pockets lap call work start cover wind blow land brace
//           load, k 0..1 of the way there, or a row of your own { near, far, bow … }: ref.mjs api anim/biped-poses. set({}): they hang
//           the rest is the record `pose`: feet, hands, bow, look, nod, crouch, breath, blink …: ref.mjs api anim/biped · idle(t): breath, a shift of weight, blinks, a look
// JOINTS    hand and foot 0 .. 1 (the hand's angle is that of its forearm), head, eye, neck, chest, shoulder, elbow, hip
// TOUCHES   each foot that is put down
// TAKE      take({ T, path, laps 1, phase 0, heading }), the path closed; or on the spot { T, x, y, heading, pose: 'walk', strides }. A path with steps: stepping() puts
//           every foot on whole px, stands, turns, and starts and stops as people do (path/stepping.js)
// MORE      J, at, hand(i, out), foot(i, out), fig: its places and its figure · drape: the cloth that hangs round it, step(dt, x, y, wind) or loopAt
//
// LIMITS    A run is 'free' with feet of your own. A walk is on level ground. A build costs 0.1 ms at 30 px, 1 at 112. Played by somebody: createHero (anim/states.js). By the
// hundred: createStamps (body/stamps.js).

import { takes, wordOf } from '../core/options.js';
import { BIPED_POSES, clearBiped, poseBiped } from '../anim/biped-poses.js';
import { rigTwo } from '../anim/biped.js';
import { along, bodyOf, fields, headFor, headingOf, sideOf, walks } from './shared.js';

const OPTIONS = takes('onTwo', 'drawn show eyes drawHead below smooth legsOn legsLine');
const HOW = takes('onTwo: set', 'side aim beat from'), GESTURE = fields('onTwo', 'near far aim wag bow nod crouch lean feet heel legs lap order', 'a gesture');
const LEGS = ['stand', 'walk', 'sit', 'kneel', 'ride', 'free', 'none'], WORDS = [...LEGS, ...Object.keys(BIPED_POSES)];
/** what each drawing has no use for (what its row says: anim/biped.js) */
const DRAWN = { solid: { own: ['drawHead', 'smooth'], not: [] }, side: { own: ['show'], not: ['tone', 'slant'] } };
/** a foot stands that share of a stride (createWalk of the rig) */
const STANCE = 0.62;

/**
 * On two legs (the header).
 * @param {{ drawn?: 'solid' | 'side', show?: number, eyes?: boolean, drawHead?: Function, below?: number, smooth?: boolean, legsOn?: number, legsLine?: number }} [o]
 */
export const onTwo = (o = {}) => ({ make, ...o });

/** @param {any} h @param {import('./shared.js').Common} q */
function make(h, q) {
  OPTIONS(h);
  const drawn = /** @type {keyof typeof DRAWN} */ (wordOf('onTwo: drawn', h.drawn ?? 'solid', Object.keys(DRAWN))), D = DRAWN[drawn];
  for (const k of D.own) if (h[k] !== undefined) throw new Error(`onTwo: "${k}" is nothing for drawn: '${drawn}'`);
  for (const k of D.not) if (/** @type {any} */ (q)[k] !== undefined) throw new Error(`onTwo: "${k}" is nothing for drawn: '${drawn}'`);
  const A = /** @type {any} */ (rigTwo({ ...h, drawn, row: q.row, colors: q.colors, size: q.size, k: q.S.k, tone: q.tone, light: q.light, outline: q.outline, edge: q.edge, slant: q.slant, mat: q.mat, shadow: q.shadow,
    z: q.z, name: q.name, parts: q.parts, add: q.add })), { pose, J, fig, eye, eyeFar } = A, P = new Float64Array(2), heading = () => headingOf(pose);
  const at = (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ z, /** @type {Float64Array} */ out) => { fig.z(z); fig.at(u, v, P); fig.z(0); out[0] = P[0]; out[1] = P[1]; };
  const wide = Math.max(2, Math.round(A.H * 0.09)), low = drawn === 'side' ? A.dims.shoe + 0.3 : 0, pace = () => (2 * pose.halfStride) / STANCE;
  const B = bodyOf(Object.assign(A, {
    /** @param {any} p what the legs do, a gesture, or a row of one @param {number} [k] a walk: how far the stride is, 0..1 (0); a gesture: how far it has come (1) @param {any} [o] side, aim, beat, from */
    set(p, k, o = {}) {
      if (typeof p === 'string' && LEGS.includes(p)) { clearBiped(A); pose.legs = p; if (p === 'walk') pose.stride = k ?? 0; return A; }
      HOW(o); if (typeof p === 'string') wordOf('onTwo: set', p, WORDS); else GESTURE(p);
      return poseBiped(A, p, k ?? 1, o);
    },
  }), q, {
    way: 'onTwo', size: A.H, joints: { hand: 2, foot: 2, head: 1, eye: 2, neck: 1, chest: 1, shoulder: 2, elbow: 2, hip: 1 }, heading, turn: (a) => headFor(pose, a), feet: 2,
    place(name, i, out) {
      const e = i ? eyeFar : eye; out[2] = sideOf(heading());
      if (name === 'hand') { at(J.elU[i], J.elV[i], J.elZ[i], out); const x = out[0], y = out[1]; A.hand(i, out); out[2] = Math.atan2(out[1] - y, out[0] - x); }
      else if (name === 'foot') A.foot(i, out);
      else if (name === 'eye' && e.on) { out[0] = e.x + 0.5; out[1] = e.y + e.h / 2; }
      else if (name === 'shoulder') at(J.shU[i], J.shV[i], J.shZ[i], out); else if (name === 'elbow') at(J.elU[i], J.elV[i], J.elZ[i], out);
      else if (name === 'neck' || name === 'chest' || name === 'hip') at(J[`${name}U`], J[`${name}V`], 0, out); else at(J.headU, J.headV, 0, out);
    },
    foot(i, out) { out[2] = Math.max(0, J.footV[i] - low) + (pose.air > 0 ? pose.air : 0); out[3] = wide; },
  });
  // a stride is told from the px the body stands on: seen from the side, a foot that is down keeps its px
  const go = (/** @type {number} */ k) => { const s = k + ((Math.round(B.x) - B.x) * Math.cos(heading())) / pace(); B.set('walk', s - Math.floor(s)); };
  const W = walks('onTwo', B, { pace, go, still: () => { B.set('stand'); }, slant: q.slant || undefined });
  return Object.assign(B, {
    step: W.step,
    /** @param {any} o */ take(o) {
      if (!o.path?.pose) return W.take(o);
      // its feet were laid down with the way (path/stepping.js)
      STEPS(o); let s = o.path.at(0); const x0 = s.x, y0 = s.y; s = o.path.at(o.T); const off = Math.hypot(s.x - x0, s.y - y0);
      return along(B, (t, T, way) => { const p = way.at(t - T * Math.floor(t / T)); way.pose(B); B.x = Math.round(p.x); B.y = Math.round(p.y); }, { T: o.T, laps: 1, phase: 0 }, o.path, off < 0.01 ? 0 : off);
    },
  });
}
const STEPS = takes('onTwo: take, along a path with steps', 'T path');
make.way = 'onTwo'; make.uses = 'size colors tone light outline edge slant mat shadow z name parts add'; make.main = ['skin', 'top', 'legs', 'shoes', 'hair'];
