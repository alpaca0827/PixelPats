// @ts-check
// body/onFour — ON FOUR LEGS, 12 to 90 px at the withers: whatever stands on paws or hoofs, from every side, in every pose, on level ground and on a slope. A skin
// over a skeleton: sitting, lying, curled up, half way round it stays the same animal. (On more legs, or two that bend backward: onMany.)
//
//   const fox = createBody({ built: onFour(), row: FOX, size: 28 });
//   const take = fox.take({ T: 12, x: 120, y: floorY, pose: 'curl', cues: [       // it wakes, turns, trots off and comes back
//     { t: 1.5, pose: 'stand', in: 1.1 }, { t: 3.2, face: -1 }, { t: 3.8, gait: 'trot', to: 40 }, { t: 6.5, gait: 'walk', to: 120 }, { t: 9.8, pose: 'curl', in: 1.4 }] });
//   take.at(r.time).draw(r);                                                    // a function of t; take.seam is 0 when it closes
//   const M = fox.live({ x: 120, y: floorY });  M.travel('trot', 70);  M.step(1 / 60);  M.draw(r);               // in a game (createHero: under a player)
//   fox.pass({ gait: 'walk', every: 720, phase: 0.3, ground: ridge }).at(x).draw(r);                             // who only crosses, by its place: a caravan
//   fox.set('sit');  fox.heading = 0.6;  fox.build();  fox.draw(r, x, floorY);   // a still
//
// OPTIONS onFour({ … })
//   drawn     'solid' (a row with a trunk): the skin above · 'side': nine numbers, made for the side view, with poses a state machine can write · 'small': 16 to
//             30 px high at the back, whose legs keep a fill; it barks, sniffs, scratches. The two are light, 0.05 ms
//   show      solid: degrees the head is turned to you in a side view, so that both ears show (20)
//   smooth    side: true: it rides without rounding to whole px, for a large one near the eye
//   legsOn    small: the tone the legs are seen on: they take a line that stands off it · legsLine: that line, by colour · seed: its idle life
// Of createBody it takes size: px at the withers; for 'side' and 'small' the height of the back · colors: coat, pale (belly, muzzle), dark (paws, hoofs), and what the row
// names; small: ear, muzzle, nose, tongue, mouth too · outline (solid: none; the others need one: line, eye and nose) · light · edge · mat · shadow (true, 'full', false) ·
// z · name; solid: tone, slant (0.16: px a foot stands higher in the picture for each px it is farther off), add (T, J) => …: T.tube(J.withers, J.rump, 2, 2, 'strap',
// { soft, half }), in a ramp of its colors, between places in px right, up, to you; the others: parts, add (fig, J, layer) as onMany
// A ROW     solid: ref.mjs api anim/quad-solid · side, small: ref.mjs api anim/quad-side
//
// POSES     set(name): a pose of quad-poses.js or the row's own, sit, lie, loaf, side, curl, doze, stretch, drink, look, crouch …, or one of yours, { ...QUAD_POSES.sit,
//           look: 60 } (kept: hand it the same object each time) · set(gait, k): walk, trot, pace, gallop, sneak, k 0..1 of a stride. side: stand, walk, sit, lie, curl, free ·
//           small: set(act, t): stand walk trot sit lie sleep bow bark sniff scratch shake pant, at second t; a third argument true: without breath and blinks
// JOINTS    foot 0 .. 3 (fore near, fore far, hind near, hind far), nose, head, eye, back, tail; solid: mouth, poll, neck, withers, rump, belly, tailTip too
// TOUCHES   each foot that is put down: in a gait, on getting up, at the end of a leap
// TAKE      take({ T, x, y, heading, pose, cues, life, seed, rest, ground }): what cues there are, ground, live and pass: ref.mjs api anim/quad-move. Or along a line
//           { T, path, laps, phase, gait }, or on the spot { T, x, y, heading, gait: 'trot', strides }. small: the last two, walk or trot; side: they
//           too, without gait: it walks
// MORE      on(ground, x) → the row to draw it on, for a still on a slope · J, fig: its places and its figure
//
// LIMITS    It turns on the spot of its root. A foot that must go far in a short time goes fast: give a big animal longer. Under 14 px an ear may hide an eye. A build costs 0.1
// ms at 20 px, 0.3 at 36, 0.65 at 56. (A herd: stampFigure once a pose, stamps.js.)

import { takes, wordOf } from '../core/options.js';
import { rigSolid } from '../anim/quad-solid.js';
import { ACTS, rigSide, rigSmall } from '../anim/quad-side.js';
import { QUAD_GAITS, QUAD_POSES } from '../anim/quad-poses.js';
import { liveFour, passFour, takeFour } from '../anim/quad-move.js';
import { bodyOf, fields, fill, headFor, headingOf, sideOf, walks } from './shared.js';

const OPTIONS = takes('onFour', 'drawn show smooth legsOn legsLine seed'), TAKE = takes('onFour: take', 'T x y heading pose cues life seed rest ground path laps phase gait strides');
const LIVE = takes('onFour: live', 'x y heading pose life seed rest ground loop'), PASS = takes('onFour: pass', 'gait cycle every phase heading y pose ground');
const CUE = fields('onFour', 't pose in by face via gait speed to accel stop leap high wind then add hold out k lag wag hz land carry brace', 'a cue');
const ALL = 'colors size mat outline shadow tone slant';
/** what the row of each drawing says */
const FIELDS = {
  solid: `length trunk fore hind neck head ear tail horns mane lumps base marks poses gaits rise sink turn up metres eyeColor eyeSize pupilColor noseColor ${ALL}`,
  side: `legs girth headSize neck snout ears earLen tailLen tailW ${ALL}`, small: `legs legW girth headSize neck snout ears earLen tailLen tailW ${ALL}`,
};
/** what each drawing takes of the options, and of a row */
const DRAWN = {
  solid: { own: ['show'], not: ['parts'], row: fields("onFour, drawn: 'solid'", FIELDS.solid, 'a row', FIELDS) },
  side: { own: ['smooth'], not: ['tone'], row: fields("onFour, drawn: 'side'", FIELDS.side, 'a row', FIELDS) },
  small: { own: ['legsOn', 'legsLine', 'seed'], not: ['tone'], row: fields("onFour, drawn: 'small'", FIELDS.small, 'a row', FIELDS) },
};

/** On four legs (the header). @param {{ drawn?: 'solid' | 'side' | 'small', show?: number, smooth?: boolean, legsOn?: number, legsLine?: number, seed?: number }} [o] */
export const onFour = (o = {}) => ({ make, ...o });

/** @param {any} h @param {import('./shared.js').Common} q */
function make(h, q) {
  OPTIONS(h);
  const drawn = /** @type {keyof typeof DRAWN} */ (wordOf('onFour: drawn', h.drawn ?? (q.row.trunk ? 'solid' : 'side'), Object.keys(DRAWN))), D = DRAWN[drawn];
  for (const k of ['show', 'smooth', 'legsOn', 'legsLine', 'seed']) if (h[k] !== undefined && !D.own.includes(k)) throw new Error(`onFour: "${k}" is nothing for drawn: '${drawn}' (it takes: ${D.own.join(' ')})`);
  for (const k of D.not) if (/** @type {any} */ (q)[k] !== undefined) throw new Error(`onFour: "${k}" is nothing for drawn: '${drawn}'`);
  D.row(q.row);
  const asked = { row: q.row, colors: q.colors, size: q.size, k: q.S.k, light: q.light, outline: q.outline, edge: q.edge, mat: q.mat, shadow: q.shadow, z: q.z, name: q.name, add: q.add };
  return drawn === 'solid' ? solid(rigSolid({ ...asked, show: h.show, tone: q.tone, slant: q.slant }), q) : light(drawn === 'side' ? rigSide({ ...asked, parts: q.parts, smooth: h.smooth }) : rigSmall({ ...asked, parts: q.parts, legsOn: h.legsOn, legsLine: h.legsLine, seed: h.seed }), q, drawn === 'small');
}
make.way = 'onFour'; make.tones = 'form lit'; make.uses = 'size colors tone light outline edge slant mat shadow z name parts add'; make.main = ['coat'];

/** the skin over a skeleton @param {any} A @param {import('./shared.js').Common} q */
function solid(A, q) {
  const { pose, J, over, tread, H, row } = A, take0 = A.set, POSES = { ...QUAD_POSES, ...row.poses }, GAITS_ = { ...QUAD_GAITS, ...row.gaits };
  /** @type {Map<string, any>} */ const steps = new Map(), gaitOf = (/** @type {string} */ g) => { let p = steps.get(g); if (!p) steps.set(g, (p = passFour(A, { gait: g }))); return p; };
  const wide = (/** @type {any} */ L) => Math.max(2, Math.round((Array.isArray(L.foot) ? L.foot[0] : L.foot.wide ?? 0.1) * H)), sole = [wide(row.fore), wide(row.hind)];
  /** @type {Record<string, number>} */ const joints = { foot: 4, nose: 1, mouth: 1, head: 1, eye: 2, poll: 1, neck: 1, withers: 1, back: 1, rump: 1, belly: 1, ...(row.tail ? { tail: 1, tailTip: 1 } : {}) };
  const B = bodyOf(Object.assign(A, {
    /** @param {any} p a pose by name, a gait, or a pose of your own @param {number} [k] a gait: how far its stride is, 0..1 */
    set(p, k = 0) { if (typeof p === 'string' && !(p in POSES)) gaitOf(wordOf('onFour: set', p, [...Object.keys(POSES), ...Object.keys(GAITS_)])).still(k - Math.floor(k)); else take0(p); return A; },
  }), q, {
    way: 'onFour', size: H, joints, heading: () => headingOf(pose), turn: (a) => headFor(pose, a), feet: 4,
    place(name, i, out) {
      out[2] = sideOf(headingOf(pose));
      if (name === 'eye') { const e = i ? A.eyeFar : A.eye; if (e.on) { out[0] = e.x + (e.w ?? 1) / 2; out[1] = e.y + e.h / 2; return; } }
      const p = name === 'foot' ? J.paws[i] : J[name === 'eye' ? 'head' : name]; out[0] = p[0]; out[1] = -p[1];
    },
    foot(i, out) { out[2] = over[i] === over[i] ? over[i] : Math.max(0, tread[i * 3 + 1]); out[3] = sole[i >> 1]; },
  });
  const W = walks("onFour, drawn: 'solid'", B, { pace: (g) => gaitOf(g ?? 'walk').cycle, go: (k, g) => { B.set(g ?? 'walk', k); }, still: () => { B.set('stand'); }, slant: q.slant ?? 0.16, more: 'gait' });
  return Object.assign(B, {
    step: W.step,
    /** @param {any} o */ take(o) { TAKE(o); if (o.path || o.gait || o.strides) return W.take(o); (o.cues ?? []).forEach(CUE); return takeFour(B, o); },
    /** @param {any} [o] */ live(o = {}) { LIVE(o); return liveFour(B, o); },
    /** @param {any} [o] */ pass(o = {}) { PASS(o); return passFour(B, o); },
  });
}

/** nine numbers from the side, or the small one with its acts @param {any} A @param {import('./shared.js').Common} q @param {boolean} small */
function light(A, q, small) {
  const { pose, J, fig, act, apart, sole, pace } = A, P = new Float64Array(2), MODES = ['stand', 'walk', 'sit', 'lie', 'curl', 'free'];
  for (const k of ['act', 'apart', 'sole', 'pace']) delete A[k];
  const at = (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ z, /** @type {Float64Array} */ out) => { fig.z(z); fig.at(u, v, P); fig.z(0); out[0] = P[0]; out[1] = P[1]; };
  const B = bodyOf(Object.assign(A, {
    /** @param {any} p a pose or an act by name, or fields of the pose @param {number} [k] how far a stride is, 0..1; an act: the second it is at @param {boolean} [still] an act without idle life */
    set(p, k = 0, still = false) {
      if (typeof p !== 'string') fill('onFour', pose, p); else if (small) act(p, k, still); else { pose.mode = wordOf("onFour, drawn: 'side': set", p, MODES); if (p === 'walk') pose.stride = k; }
      return A;
    },
  }), q, {
    way: 'onFour', size: q.size ?? J.L * (small ? 0.72 : 0.7875), joints: { foot: 4, nose: 1, head: 1, eye: 2, back: 1, tail: 1 }, heading: () => headingOf(pose), turn: (a) => headFor(pose, a), feet: 4,
    place(name, i, out) {
      const e = i ? A.eyeFar : A.eye; out[2] = sideOf(headingOf(pose));
      if (name === 'foot') at(J.foot[i * 2], J.foot[i * 2 + 1], i & 1 ? -apart : apart, out); else if (name === 'eye' && e.on) { out[0] = e.x + 0.5; out[1] = e.y + e.h / 2; } else if (name === 'back') at(J.bodyU, J.backV, 0, out); else if (name === 'tail') at(J.tailU, J.tailV, 0, out);
      else at(J.headU + (name === 'nose' ? J.headR * 1.6 : 0), J.headV - (name === 'nose' ? J.headR * 0.35 : 0), 0, out);
    },
    foot(i, out) { out[2] = J.foot[i * 2 + 1]; out[3] = sole; },
  });
  // (the small one keeps a foot on its px by its place in the world: pose.x)
  const go = (/** @type {number} */ k, g = 'walk', _ = 0, spot = false) => { if (small) { act(g, k / (g === 'trot' ? 2.4 : 1.5), true); pose.x = spot ? NaN : B.x; } else B.set('walk', k); };
  return Object.assign(B, walks(`onFour, drawn: '${small ? 'small' : 'side'}'`, B, { pace, go, still: () => { B.set('stand', 0, true); }, slant: q.slant, more: small ? 'gait' : '' }));
}
