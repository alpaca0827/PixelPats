// @ts-check
// anim/biped — THE BODY ON TWO LEGS of the way onTwo (../body/onTwo.js): its row, its pose record, its places. It is drawn in two ways on the same words. 'solid':
// grown-up proportions on a skeleton that has width as well as depth, so that it reads from every side (biped-solid.js; over 80 px with a face, hands and cloth
// that creases: biped-large.js). 'side': a large head on a small body, made for the side view and squeezed for the rest, 18 to 48 px.
//
// A ROW, in shares of its height unless it says px. What is left out is plain
//   head        height of the head: solid 0.175 (0.24 to 0.28 a child: what is under it gets shorter), side 0.3 (0.2 to 0.24 grown-up)
//   build 1     width of shoulders, chest and hips: 0.85 slight, 1.2 broad
//   hem         where the top ends: solid 0.44 (0.3 a coat, 0.1 a robe), side 0.36     sleeve  'long', 'short'; solid: a share of the arm, 0..1
//   folds 2     creases on the top, 0 to 4     belt  true: a dark band     overSpan  [top, bottom] of what colors.over paints: an apron, a vest, a bib
//   hairLen 0   how far the hair falls below the jaw: 0.05 to the shoulder, 0.16 half way down the back
//   solid       brim 1: px of the hat ahead (0 none, -1 all round) · hood 'down', on the shoulders, or 'up' · skirtHem 0.27 · drape { }: cloth that hangs round it from the
//               shoulders or the waist and swings (biped-drape.js; its ramp may be a name in colors) · form { leg, arm, foot, ball, wide }: the flesh on its bones (BIPED_FORM)
//   side        face: true, or { lift 1, eye, white, mouth }: a lighter face, a white beside the eye, a mouth: it reads at 26 to 32 px, with a head from 0.3
//   over 80 px  sleeve roll pants boots open collar tuck belly bust muscle buttonRows gloveSize: biped-large.js · face hairCut beard moustache hatShape: biped-head.js
//   colors      ramps, dark to light, 3 to 6 steps: skin and top, which it needs · legs (as the top) · shoes (as the legs, darker) · hair (none: bald) · over · hat · pack: a bag
//               on its back · skirt (legs are then the skin's) · brow: one colour, 2 px over each eye. Over 80 px too: under gloves tie belt buttons glasses
//
// POSE (R.pose, yours to write; nothing is allocated)
//   legs        'stand' | 'walk' | 'sit' | 'ride' | 'kneel' | 'free' (stand, for feet of your own) | 'none' (behind a counter)
//   stride      0..1 of a walk     halfStride px (solid 0.19, side 0.18 of the height)     seat  the hips, px up: 'sit' 0.26 of the height, 'ride' 0 (the root is the saddle)
//   feet        [near forward, near up, far forward, far up]: px from the root, up = the sole over the ground; NaN: as `legs` has it. Tucked legs in a jump, a foot on a step
//   hands       the same for the hands; NaN: the arm hangs, and swings with the stride (swing 0.4 rad)
//   crouch      px the hips drop     toe 0..1, the toes point down     air  px the root is over the ground: the shadow stays below
//   bow         radians it bends forward at the hips     lean  shear of the whole     bob  px up, all over the hips     sy  squash     dx  the root's fraction in x
//   turn        1 right .. -1 left; yaw takes its place (radians, NaN: turn decides)     look -1..1 px the head goes forward     nod  radians, + the chin down     blink 1: shut
//   breath      -1..1: shoulders and head up 1 px while it is over 0.5, in held steps; under -1.5 down 1 px: 3 * loopSway goes 2 px from out to in, what one who only breathes needs
//   solid       handsZ, feetZ [near, far]: how far across the targets lie, + the side nearer to you in profile · heel [near, far] 0..1 up, about the ball of the foot · headYaw
//               radians the head turns on the neck · shift px the hips move across: the weight on one leg · dy the root's fraction in y. Over 80 px more: biped-large.js
//
// AFTER A BUILD   J: head, neck, hip, chest, shoulders, elbows, hands, feet, 0 near, 1 far, px from the root before any turn (u forward, v up, Z across) · at(u, v, out),
// hand(i, out), foot(i, out): px of the picture from the root, in any view · add(fig, J, layer): your shapes; layers from behind: 'back' (a pack, what the far hand holds), 'body'
// (straps, an apron), 'head', 'front' (what the near hand holds); fig.z(J.handZ[i]) before a thing in a hand. Seen from behind, a hand held out ahead lies behind the body: 'front'
// then comes first. J.behind[i] is 1 while the body lies over arm i: draw what you put there yourself, a lantern or its glow, before draw() or a little deeper.
//
// WHOLE PX. Bob, breath and look go in whole px, so that small things hung on J keep one outline; `smooth` (side) turns that off for one that rolls. A shoe seen from the front is
// wider than the leg. Limbs under 3 px of radius (side: legs up to 63 px of height, arms up to 72) draw the far one two steps darker, from the front one step: they do not fuse.
// LIMITS. 'kneel' and 'ride' are drawn for the side view and hold from the front and behind. Nothing is kept from tick to tick; a build leaves about 1.5 KB of short-lived numbers.

import { createFigure } from './figure.js';
import { createSolid } from './biped-solid.js';
import { styled } from '../core/style.js';
import { fields } from '../body/shared.js';
import { createWalk, walkAt } from './actors.js';
import { apartLine, lineAgainst } from './legline.js';
import { bodyShadow } from './shadow.js';
import { actorBoxFrom } from './sheet.js';
import { FACE_MIN_H } from './readable.js';
import { liveStyle } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';

const TAU = Math.PI * 2;
/** how far a view is toward the front (sin of its yaw) when long hair goes behind the head: 50° from the profile */
const HAIR_BACK = 0.76;
/** @typedef {import('./figure.js').FigurePart & { layer?: 'back' | 'body' | 'head' | 'front', apart?: boolean }} ExtraPart */
/** @typedef {'back' | 'body' | 'head' | 'front'} Layer */

/** What createBody and onTwo() hand over. k: the scale of the frame; belt, drape, face … are the row's
 * @typedef {{ row: Record<string, any>, colors: Record<string, any>, drawn: 'solid' | 'side', size?: number, k?: number, tone?: 'form' | 'lit' | 'flat', light?: ArrayLike<number>,
 *   outline?: number | null, edge?: any, slant?: number, mat?: any, shadow?: boolean | 'full', z?: number, name?: string, parts?: Record<string, ExtraPart>,
 *   add?: (fig: import('./figure.js').Figure, J: BipedJoints, layer: Layer) => void, show?: number, eyes?: boolean, below?: number, smooth?: boolean, legsOn?: number,
 *   legsLine?: number, drawHead?: (fig: import('./figure.js').Figure, J: BipedJoints) => void }} Asked */

/**
 * @typedef {Object} FaceOptions
 * @property {number} [lift]            steps the face patch is lighter than the head's skin (default 1); the skin's darkest step is the hair line
 * @property {number} [eye]             eye colour (default the outline)
 * @property {number | false} [white]   the 1 px white behind the pupil (default the skin's lightest step; false = none)
 * @property {number | false} [mouth]   a 1 px mouth under the eye (default the skin's second-darkest step; false = none)
 */

/**
 * @typedef {Object} BipedJoints  rest space (u forward, v up) after the pose; index 0 = near, 1 = far
 * @property {number} H @property {number} headU @property {number} headV @property {number} headR   head centre, v-radius
 * @property {number} neckU @property {number} neckV @property {number} hipU @property {number} hipV
 * @property {number} chestU @property {number} chestV
 * @property {Float64Array} shU @property {Float64Array} shV @property {Float64Array} elU @property {Float64Array} elV
 * @property {Float64Array} handU @property {Float64Array} handV   where the arm ends: a target out of its reach is not where the hand is
 * @property {Float64Array} footU @property {Float64Array} footV
 * @property {Float64Array} shZ @property {Float64Array} elZ @property {Float64Array} handZ @property {Float64Array} footZ   how far across they lie, + near (fig.z)
 * @property {Uint8Array} behind   1 = the body lies over this arm in this view (drawn 'solid'), and over what it holds
 * @property {number} bow  the upper-body bend used (radians)
 * @property {number} sz   lateral half-width of the shoulders (rest px; the arms sit at z ±sz) @property {number} hz  of the hips
 */

const BOTH = 'head build hem sleeve folds belt overSpan hairLen face colors size mat outline shadow';
/** what the row of each drawing says */
const FIELDS = { solid: `${BOTH} brim hood skirtHem drape form hairCut beard moustache hatShape roll pants boots open collar tuck belly bust muscle buttonRows gloveSize tone slant`, side: BOTH };
const CHECK = { solid: fields("onTwo, drawn: 'solid'", FIELDS.solid, 'a row', FIELDS), side: fields("onTwo, drawn: 'side'", FIELDS.side, 'a row', FIELDS) };
/** … and those of them that are numbers by their names */
const LISTS = ['hairCut', 'hatShape', 'form', 'drape'];

/** One body on two legs (the header). @param {Asked} q */
export function rigTwo(q) {
  const { row, colors: C, drawn, legsOn } = q, H = q.size ?? Math.max(6, Math.round(30 * (q.k ?? 1)));
  CHECK[drawn](row);
  for (const k of LISTS) if (row[k] && typeof row[k] !== 'object') throw new Error(`onTwo: ${k} is numbers by their names, { … }, not ${JSON.stringify(row[k])}: ref.mjs api anim/${k === 'drape' ? 'biped-drape' : k === 'form' ? 'biped-solid' : 'biped-head'}`);
  if (!C.skin || !C.top) throw new Error('onTwo: colors.skin and colors.top are missing: a ramp each, dark to light, 3 to 6 steps');
  /** a ramp, or the name of one @param {any} v */
  const ramp = (v) => { if (typeof v !== 'string') return v; if (!C[v]) throw new Error(`onTwo: drape names the ramp '${v}', which its colors do not have (have: ${Object.keys(C).join(', ')})`); return C[v]; };
  const o = /** @type {any} */ (styled({ ...row, ...C, belt: C.belt ?? row.belt, ...(row.drape ? { drape: { ...row.drape, ramp: ramp(row.drape.ramp), inside: ramp(row.drape.inside) } } : {}),
    light: q.light, outline: q.outline, edge: q.edge, tone: q.tone, slant: q.slant, mat: q.mat, shadow: q.shadow, z: q.z, name: q.name, parts: q.parts, add: q.add, show: q.show, eyes: q.eyes, drawHead: q.drawHead }, C.hair, C.top, C.legs, C.skin));
  const hs = o.head ?? 0.3, bw = o.build ?? 1;
  const top = o.top, legsR = o.legs ?? top, skin = o.skin;
  const shoes = o.shoes ?? legsR;
  const below = Math.ceil(q.below ?? H * 0.45);
  const hr = (hs * H) / 2, hu = hr;                       // head v-radius / u-radius
  const hipV0 = (H - 2 * hr) * 0.47 + 0.5, shV0 = H - 2 * hr - 0.01 * H;
  const hemV = Math.max(0.5, (o.hem ?? 0.36) * H), waistV = Math.max(hipV0 + 0.04 * H, hemV + 0.02 * H);
  const sw = 0.17 * H * bw, hw = 0.14 * H * bw, flare = Math.max(0, hipV0 - hemV) * 0.28;
  const la = 0.155 * H + 0.4, ll = (hipV0 - 0.4) * 0.505;           // arm bone; leg bone: legs almost straight standing
  const rArm = Math.max(1, 0.046 * H), rHand = Math.max(1.1, 0.05 * H), rLeg = Math.max(1, 0.056 * H);
  const rShoe = Math.max(1, 0.042 * H);
  // a leg somebody stands on is straight: hip to ankle in two bones. A foot target and the other modes take the longer
  // `ll` (it reaches a wide step), a crouch bends these
  const llStand = Math.hypot(0.01 * H, hipV0 - rShoe - 0.3) / 2;
  const thinLegs = rLeg * 0.85 < 3, farDim = thinLegs ? 2 : 1;
  const thinArms = rArm * 0.9 < 3, farArm = thinArms ? 2 : 1;
  const nFolds = Math.max(0, Math.min(4, o.folds ?? 2));
  const ov = o.overSpan ?? [0.6, (o.hem ?? 0.36) - 0.05];
  const shortSleeve = o.sleeve === 'short';
  // lateral places seen from the front: the arms hang just outside the torso (its half-width there ≈ sw), the legs
  // under the hips
  const szL = sw + Math.max(1, 0.046 * H) * 0.9, hzL = hw * 0.62;
  const ez = hu * 0.45;                                    // eyes ± this across the face
  const solid = drawn === 'solid' ? createSolid(o, H) : null, tone = solid && o.tone === 'flat' ? { flat: true } : {};

  // ---- parts, back → front, extra parts inserted at their layer ----
  /** @type {Record<string, import('./figure.js').FigurePart>} */ const parts = {};
  const extra = o.parts ?? {};
  const layer = (/** @type {Layer} */ name) => { for (const k in extra) if ((extra[k].layer ?? 'front') === name) parts[k] = extra[k]; };
  // the bend and drop of the upper body, read by the garment pattern (rest space → un-bent rest space); kept in a typed
  // array because doubles in closure variables are boxed on every write
  const BS = new Float64Array([1, 0, 0, hipV0]);   // cos(bow), sin(bow), drop, hip height now
  const PU = new Float64Array(2);
  /** rest point of the drawn figure → the standing, unbent body (patterns stay on the cloth through bends) */
  const unbend = (/** @type {number} */ u, /** @type {number} */ v) => {
    const du = u, dv = v - BS[3];
    PU[0] = du * BS[0] - dv * BS[1]; PU[1] = du * BS[1] + dv * BS[0] + BS[3] - BS[2];
  };
  const FOLD = [-0.05, 0.06, -0.12, 0.1];
  const topPattern = (/** @type {number} */ u, /** @type {number} */ v) => {
    unbend(u, v); const a = PU[0], b = PU[1];
    if (b < hemV + 0.9) return -1;                                 // hem band: the garment's lower edge reads
    if (o.belt && Math.abs(b - waistV) < 0.06 * H) return -2;
    for (let k = 0; k < nFolds; k++) {                             // creases: short diagonal lines from the hem up
      const u0 = FOLD[k] * H, d = a - (u0 + (b - hemV) * (k & 1 ? 0.35 : -0.3));
      if (b < waistV + 0.04 * H && d > -0.45 && d < 0.45) return -1;
    }
    return 0;
  };
  layer('back');
  // thin limbs (knee or elbow under 6 px thick) cross as one shape unless the far one is two steps down; one step is
  // enough for thick ones. The far limb's material holds while the view has a far side; from the front and the back
  // the two stand side by side and that limb is armMid / handMid, legMid / shoeMid, one step down
  if (solid) solid.parts(parts, tone);
  else {
    parts.armFar = { ramp: top, dim: farArm };
    parts.handFar = { ramp: skin, dim: farArm };
    if (thinArms) { parts.armMid = { ramp: top, dim: 1 }; parts.handMid = { ramp: skin, dim: 1 }; }
    parts.legFar = { ramp: legsR, dim: farDim };
    parts.shoeFar = { ramp: shoes, dim: o.shoes ? farDim : farDim + 1 };
    if (thinLegs) { parts.legMid = { ramp: legsR, dim: 1 }; parts.shoeMid = { ramp: shoes, dim: o.shoes ? 1 : 2 }; }
    parts.legNear = { ramp: legsR };
    parts.shoeNear = { ramp: shoes, dim: o.shoes ? 0 : 1 };
    parts.body = { ramp: top, pattern: topPattern };
    if (o.over) parts.over = { ramp: o.over, pattern: (u, v) => { unbend(u, v); return PU[1] < ov[1] * H + 0.9 ? -1 : 0; } };
  }
  layer('body');
  const large = solid ? solid.large : null;                         // (over 80 px the head, its eyes and the near arm have parts of their own)
  if (large) large.headParts(parts); else parts.head = { ramp: skin, ...tone };
  const faceO = o.face && !large ? (o.face === true ? /** @type {FaceOptions} */ ({}) : o.face) : null;
  if (faceO) {
    const nS = skin.length, hb = nS <= 4 ? 1 : 2;
    parts.face = { ramp: skin, join: 'head', seam: false, base: Math.min(nS - 1, hb + Math.max(1, faceO.lift ?? 1)), ...tone };
  }
  if (o.hair && !large) parts.hair = { ramp: o.hair, ...tone };
  if (solid && o.hat && !large) parts.hat = { ramp: o.hat, ...tone };
  layer('head');
  if (large) large.frontParts(parts); else { parts.armNear = { ramp: top, ...tone }; parts.handNear = { ramp: skin, ...tone }; }
  layer('front');
  const apart = typeof legsOn === 'number';
  if (apart) parts.line = { ramp: [o.outline ?? 0], flat: true };

  const GW = Math.ceil(H * (solid && solid.drape ? 1.7 + 2 * solid.drape.room : 1.7)) + 12, GH = Math.ceil(H * 1.3) + 10 + below;
  const fig = createFigure({ size: [GW, GH], outline: o.outline, ownLine: o.ownLine, edge: o.edge, light: o.light ?? [-0.6, -0.8], parts, root: [GW >> 1, GH - 4 - below] });
  const P = fig.part;
  const W = createWalk({ stance: 0.62, halfStride: H * 0.18, lift: Math.max(1, H * 0.06), bob: 1 });
  const zz = o.z ?? Z.HERO;
  const S_FIG = liveStyle({ z: zz, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat', mat: o.mat ?? 0 });
  const S_EYE = liveStyle({ z: zz - 0.004, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat', mat: o.mat ?? 0 });
  const ZS = new Float64Array([zz]);                       // the depth the styles hold now

  const pose = {
    /** @type {'stand' | 'walk' | 'sit' | 'ride' | 'kneel' | 'free' | 'none'} */ legs: 'stand',
    stride: 0, halfStride: solid ? solid.D.b * 0.23 : H * 0.18, seat: NaN, bow: 0, lean: 0, turn: 1, dx: 0, sy: 1, bob: 0, breath: 0,
    hands: new Float64Array([NaN, NaN, NaN, NaN]), look: 0, nod: 0, blink: 0, swing: 0.4, yaw: NaN,
    feet: new Float64Array([NaN, NaN, NaN, NaN]), crouch: 0, toe: 0, air: 0,
    // drawn 'solid' only (biped-solid.js)
    handsZ: new Float64Array([NaN, NaN]), feetZ: new Float64Array([NaN, NaN]), heel: new Float64Array(2), headYaw: 0, shift: 0, dy: 0,
    // over 80 px only (biped-large.js)
    twist: 0, tilt: 0, gaze: 0, grip: ['rest', 'rest'], tool: new Float64Array(6).fill(NaN), palm: new Float64Array(2),
  };
  /** the sizes the poses are made of (rest px): arm and leg bone, standing hip and shoulder height, half widths */
  const dims = Object.freeze(solid ? { H, ...solid.dims } : { H, la, ll, hipV: hipV0, shV: shV0 - 0.05 * H, shNear: sw * 0.5, shFar: -sw * 0.6, sw, hw, headR: hr, shoe: rShoe });
  // face marks: the rects over the head drawn after the figure (root-relative px): eyes, the white, the mouth
  const FM = { n: 0, x: new Int16Array(8), y: new Int16Array(8), w: new Uint8Array(8), h: new Uint8Array(8), c: new Int32Array(8) };
  const capLift = faceO ? 0.6 : 0.42, capR = faceO ? 0.5 : 0.66;
  const eyeInk = o.outline ?? (o.hair ?? skin)[0];                  // (a figure without a line has the darkest hair for its eyes)
  const faceEye = faceO && faceO.eye !== undefined ? faceO.eye : eyeInk;
  const faceWhite = !faceO || faceO.white === false ? -1 : faceO.white ?? skin[skin.length - 1];
  const faceMouth = !faceO || faceO.mouth === false ? -1 : faceO.mouth ?? skin[Math.min(1, skin.length - 1)];
  /** @param {number} x @param {number} y @param {number} w @param {number} h @param {number} c */
  const mark = (x, y, w, h, c) => { const k = FM.n; if (k >= 8) return; FM.x[k] = x; FM.y[k] = y; FM.w[k] = w; FM.h[k] = h; FM.c[k] = c; FM.n = k + 1; };
  /** @type {BipedJoints} */
  const J = {
    H, headU: 0, headV: 0, headR: hr, neckU: 0, neckV: 0, hipU: 0, hipV: 0, chestU: 0, chestV: 0, bow: 0, sz: szL, hz: hzL,
    shU: new Float64Array(2), shV: new Float64Array(2), elU: new Float64Array(2), elV: new Float64Array(2),
    handU: new Float64Array(2), handV: new Float64Array(2), footU: new Float64Array(2), footV: new Float64Array(2),
  };
  // how far to the side the paired joints lie: the solid body writes them, here they stay what they are
  Object.assign(J, { shZ: new Float64Array([szL, -szL]), elZ: new Float64Array([szL, -szL]), handZ: new Float64Array([szL, -szL]), footZ: new Float64Array([hzL, -hzL]) });
  J.behind = new Uint8Array([0, 1]);                         // the arms the body lies over: here the far one, in every view
  const TG = new Float64Array(4);                             // where the hands were asked to be
  const hangs = !!o.hair && !o.drawHead && (o.hairLen ?? 0) > 0;
  const FR = { turn: 1, dx: 0, sy: 1, shear: 0, yaw: NaN }, A = new Float64Array(2), Q = new Float64Array(2);
  const US = new Float64Array(8), VS = new Float64Array(8);
  const eye = { x: 0, y: 0, h: 1, on: true }, eyeFar = { x: 0, y: 0, h: 1, on: false }, BB = new Float64Array(4);
  const showEyes = o.eyes !== false, smooth = q.smooth === true;
  let mode = /** @type {string} */ ('stand');
  // a shoe seen from the front or the back: wider than the leg, never so wide that the two meet
  const shoeAcross = Math.max(2 * rShoe, Math.min(2 * rShoe + 3, 2 * hzL - 1));
  // what the body says about itself for the view checks (readable.js)
  const EY = { want: showEyes ? 2 : 0, on: new Uint8Array(2), x: new Int32Array(2), y: new Int32Array(2), w: 1, h: 1 };
  const FACT = new Float64Array([2, 0, 1]);
  /** @type {Array<[string, string]>} */ const PAIRS = [];
  if (thinLegs) PAIRS.push(['legNear', 'legFar']);
  if (thinArms) PAIRS.push(['armNear', 'armFar']);
  fig.rig = {
    legs: thinLegs && !solid ? ['legNear', 'legFar', 'legMid'] : large ? ['legNear', 'legFar', 'shinNear', 'shinFar'] : ['legNear', 'legFar'], feet: thinLegs && !solid ? ['shoeNear', 'shoeFar', 'shoeMid'] : ['shoeNear', 'shoeFar'],
    face: [], pairs: PAIRS, eyes: EY, v: FACT,
    head: Object.keys(parts).filter((nm) => nm === 'head' || nm === 'face' || nm === 'hair' || nm === 'hat' || nm === 'hood' || (extra[nm] && extra[nm].layer === 'head')),
  };
  const LEG_MID = thinLegs ? P.legMid : P.legFar, SHOE_MID = thinLegs ? P.shoeMid : P.shoeFar;
  // legsOn: the line of the legs, the shoes and the parts declared `apart`, chosen against that tone
  const AP = new Uint8Array(apart ? 33 : 0), ORDER = new Uint8Array(apart ? fig.colors.length - 1 : 0);
  for (let k = 0; k < ORDER.length; k++) ORDER[k] = k + 1;
  const lineKey = apart ? fig.info.key0[P.line] : 0;
  if (apart) {
    for (const nm of ['legNear', 'legFar', 'legMid', 'shoeNear', 'shoeFar', 'shoeMid']) if (P[nm] !== undefined) AP[P[nm]] = 1;
    for (const k in extra) if (extra[k].apart) AP[P[k]] = 1;
  }
  /** the tone the legs are seen on now (only with legsOn). What is not a colour is not taken, as with the
   *  option itself: a `line` that is not a finite number is no line named (lineAgainst's is used), and a `c` that is
   *  not a number changes nothing. @param {number} c @param {number} [line] the line to use (default lineAgainst) */
  const setGround = (c, line) => {
    if (!apart) return;
    if (Number.isFinite(line)) fig.colors[lineKey] = /** @type {number} */ (line);
    else if (typeof c === 'number') fig.colors[lineKey] = lineAgainst(c, o.outline, legsR[legsR.length - 1]);
  };
  if (apart) setGround(legsOn, q.legsLine);
  const ARM_MID = thinArms ? P.armMid : P.armFar, HAND_MID = thinArms ? P.handMid : P.handFar;

  /** standing rest point → posed rest point (drop by the hip change, bend about the hips) */
  function up(/** @type {number} */ u, /** @type {number} */ v) {
    const du = u, dv = v + BS[2] - BS[3];
    Q[0] = du * BS[0] + dv * BS[1]; Q[1] = -du * BS[1] + dv * BS[0] + BS[3];
    return Q;
  }

  function build() {
    // `add` in the layer 'back' comes before the limbs and the head are placed, yet what it draws hangs on them: their
    // joints are found first, so J is this pose in every layer (and not, there, the pose of the last build)
    if (o.add) { fig.dry = true; lay(); fig.dry = false; }
    lay();
  }
  const EYES = { near: eye, far: eyeFar, show: showEyes }, addTo = (/** @type {Layer} */ name) => { if (o.add) o.add(fig, J, name); };
  /** the pose on the solid body (biped-solid.js) @param {ReturnType<typeof createSolid>} B */
  function laySolid(B) {
    const p = pose;
    mode = p.legs;
    if (mode === 'walk') { W.halfStride = p.halfStride; walkAt(W, p.stride); }
    FACT[0] = mode === 'none' ? 0 : 2; FACT[1] = 0;
    FR.turn = p.turn; FR.dx = 0; FR.sy = 1; FR.shear = 0; FR.yaw = p.yaw;
    fig.begin(FR);
    B.lay(fig, p, J, EYES, addTo, W);
    if (fig.dry) return;
    fig.finish();
    if (apart) apartLine(fig, AP, lineKey, ORDER);
    markEyes();
  }
  function lay() {
    if (solid) { laySolid(solid); return; }
    const p = pose;
    mode = p.legs;
    // legs and the hips
    let hipV = hipV0, bob = p.bob;
    if (mode === 'walk') { W.halfStride = p.halfStride; walkAt(W, p.stride); bob += W.body; }
    else if (mode === 'sit') hipV = Number.isNaN(p.seat) ? H * 0.26 : p.seat;
    else if (mode === 'ride') hipV = Number.isNaN(p.seat) ? 0 : p.seat;
    else if (mode === 'kneel') hipV = H * 0.3;
    if (p.crouch !== 0) hipV = Math.max(rShoe + 1, hipV - p.crouch);
    // the ride in whole px: the bob (walk + pose) is rounded, so everything above the hips moves in held steps (the
    // crouch is a pose's own depth, held per state: it is taken as given)
    const bobR = Math.round(bob);
    FACT[0] = mode === 'none' ? 0 : 2; FACT[1] = smooth ? Math.abs(bob - bobR) : 0;
    if (!smooth) bob = bobR;
    BS[3] = hipV; BS[2] = hipV - hipV0 + bob;
    BS[0] = Math.cos(p.bow); BS[1] = Math.sin(p.bow); J.bow = p.bow;
    J.hipU = 0; J.hipV = hipV;
    FR.turn = p.turn; FR.dx = p.dx; FR.sy = p.sy; FR.shear = p.lean; FR.yaw = p.yaw;
    fig.begin(FR);
    const front = fig.front;
    if (o.add && !fig.dry) o.add(fig, J, 'back');

    // shoulders, hands (targets), elbows: arms first, the far one behind everything
    const br = smooth ? p.breath * 0.5 : Math.round(p.breath * 0.5 + 0.25);   // held: 1 px up while the breath is 0.5 or more
    const af = front < 0 ? -front : front;
    // neck and head: the head bends with the body, nods about the neck, keeps ≥ 85 % of its width through a turn
    up(0.01 * H, shV0 + br); J.neckU = Q[0]; J.neckV = Q[1];
    const nu = Q[0], nv = Q[1];
    const ha = p.bow * 0.6 + p.nod, hc = Math.cos(ha), hsn = Math.sin(ha);
    const ru = 0.02 * H + (smooth ? p.look * 0.6 : Math.round(p.look * 0.6)), rv = hr + 0.02 * H;   // head centre relative to the neck, before the nod
    const hU = nu + ru * hc + rv * hsn, hV = nv - ru * hsn + rv * hc;
    J.headU = hU; J.headV = hV; J.headR = hr;
    up(sw * 0.5, shV0 - 0.05 * H + br); J.shU[0] = Q[0]; J.shV[0] = Q[1];          // 3/4 view: the near arm on the front edge
    up(-sw * 0.6, shV0 - 0.05 * H + br); J.shU[1] = Q[0]; J.shV[1] = Q[1];         // the far arm on the back edge
    for (let i = 0; i < 2; i++) {
      let tu = p.hands[2 * i], tv = p.hands[2 * i + 1];
      if (Number.isNaN(tu) || Number.isNaN(tv)) {                 // hang (and swing with the stride)
        const sw0 = (mode === 'walk' ? p.swing * Math.cos(TAU * p.stride + (i ? 0 : Math.PI)) : 0) + (i ? -0.08 : 0.12);
        const a = sw0 - p.bow * 0.6;
        tu = J.shU[i] + Math.sin(a) * la * 1.9; tv = J.shV[i] - Math.cos(a) * la * 1.9;
      }
      TG[2 * i] = tu; TG[2 * i + 1] = tv;
    }
    if (hangs && front > HAIR_BACK) backHair(hU, hV, hc, hsn, p.lean);
    fig.z(-szL);
    if ((fig.turn < 0 ? -fig.turn : fig.turn) > 0.34) arm(1, P.armFar, P.handFar); else arm(1, ARM_MID, HAND_MID);   // the far arm while the view has a far side

    // legs
    if (mode !== 'none') {
      const ta = fig.turn < 0 ? -fig.turn : fig.turn;
      const legB = ta > 0.34 ? P.legFar : LEG_MID, shoeB = ta > 0.34 ? P.shoeFar : SHOE_MID;   // the far leg while the view has a far side
      for (let i = 1; i >= 0; i--) {
        const side = i ? -1 : 1;
        let fu = 0, fv = rShoe + 0.3, bend = 1;
        if (mode === 'stand' || mode === 'free') fu = side * 0.065 * H;
        else if (mode === 'walk') { fu = W.u[i] + side * 0.02 * H; fv += W.v[i]; }
        else if (mode === 'sit') { fu = (i ? 0.17 : 0.21) * H; }
        else if (mode === 'ride') { fu = (i ? 0.02 : 0.06) * H; fv = hipV - ll * 1.75; }
        else if (mode === 'kneel') {
          if (i === 0) { fu = -0.2 * H; fv = rShoe + 0.2; } else { fu = 0.2 * H; }
        }
        const tu = p.feet[2 * i], tv = p.feet[2 * i + 1];
        let bone = mode === 'stand' || mode === 'free' ? llStand : ll;
        if (tu === tu && tv === tv) { fu = tu; fv = rShoe + 0.3 + tv; bone = ll; }      // a foot target (v = the sole above the ground)
        J.footU[i] = fu; J.footV[i] = fv;
        fig.z(i ? -hzL : hzL);
        fig.limb(side * 0.055 * H, hipV, fu, fv, bone, bone, bend, rLeg, rLeg * 0.85, rLeg * 0.75, i ? legB : P.legNear);
        const eu = fig.joint.eu, ev = fig.joint.ev;
        if (mode === 'kneel' && i === 0) fig.capsule(eu, ev, eu - 0.05 * H, ev, rShoe, rShoe, P.shoeNear);
        else {
          fig.capsule(eu - 0.01 * H, ev - 0.3, eu + 0.075 * H * (1 - 0.4 * p.toe), ev - 0.4 - p.toe * 0.075 * H, rShoe, rShoe * 0.9, i ? shoeB : P.shoeNear);
          if (af > 0.75) {                                          // toward the front and back the shoe is a mass across, not an ankle-wide dot
            fig.solid(shoeAcross / (0.085 * H));
            fig.ellipse(eu + 0.0325 * H, ev - 0.35, 0.0425 * H, rShoe, i ? shoeB : P.shoeNear);
            fig.solid(0);
          }
        }
      }
      // the seat of the trousers: one mass at the hips under the top
      if (hemV > hipV0 - 0.04 * H) { fig.z(0); fig.ellipse(0, hipV + 0.01 * H, hw * 0.8, 0.05 * H, P.legNear, 0); }
    }

    // torso: one soft mass, the top garment from the shoulders to the hem
    fig.z(0); fig.solid(1.15 * bw);                    // a torso is wider across than it is deep
    const hemNow = mode === 'sit' || mode === 'ride' || mode === 'kneel' ? Math.max(hemV, hipV0 - 0.02 * H) : hemV;
    const fl = mode === 'sit' || mode === 'ride' ? flare * 0.5 + 0.06 * H : flare;
    const sv = shV0 - 0.02 * H + br;
    up(-sw * 0.95, sv); US[0] = Q[0]; VS[0] = Q[1];
    up(sw * 0.8, sv); US[1] = Q[0]; VS[1] = Q[1];
    up(hw * 1.02, waistV); US[2] = Q[0]; VS[2] = Q[1];
    up(hw + fl + (mode === 'sit' ? 0.12 * H : 0), hemNow); US[3] = Q[0]; VS[3] = Q[1];
    up(-hw - fl * 1.1, hemNow); US[4] = Q[0]; VS[4] = Q[1];
    up(-hw * 1.05, waistV); US[5] = Q[0]; VS[5] = Q[1];
    fig.poly(US, VS, 6, P.body);
    up(-0.015 * H, shV0 - 0.06 * H + br); J.chestU = Q[0]; J.chestV = Q[1];
    fig.ellipse(Q[0], Q[1], sw * 1.02, 0.1 * H, P.body, -p.bow);  // round shoulders and chest
    if (o.over && front > -0.2) {                      // a front panel: not on the back
      const t0 = ov[0] * H, t1 = ov[1] * H;
      up(-0.01 * H, t0); US[0] = Q[0]; VS[0] = Q[1];
      up(sw * 0.85, t0); US[1] = Q[0]; VS[1] = Q[1];
      up(hw + flare + 0.03 * H, t1); US[2] = Q[0]; VS[2] = Q[1];
      up(-0.03 * H, t1); US[3] = Q[0]; VS[3] = Q[1];
      fig.poly(US, VS, 4, P.over);
    }
    fig.solid(0);
    if (o.add && !fig.dry) o.add(fig, J, 'body');

    fig.capsule(nu, nv - 0.03 * H, nu + 0.005 * H, nv + 0.03 * H, Math.max(0.8, 0.045 * H), Math.max(0.8, 0.045 * H), P.body);   // a collar
    if (o.drawHead) { if (!fig.dry) o.drawHead(fig, J); } else {
      fig.solid(0.95);
      fig.ellipse(hU, hV, hu, hr, P.head, -ha);
      if (H >= 20 && front < 0.8 && front > -0.2) {                 // a nose bump gives the face its direction (none from behind)
        const cu = hU + (hu * 0.86) * hc - (-hr * 0.2) * hsn, cv = hV - (hu * 0.86) * hsn + (-hr * 0.2) * hc;
        fig.capsule(cu, cv, cu + 0.03 * H * hc, cv - 0.03 * H * hsn, Math.max(0.6, 0.03 * H), 0.5, faceO ? P.face : P.head);
      }
      if (faceO && front > -0.2) {                                  // the face: the front of the head, lighter than the rest
        const k = front > 0 ? front : 0, fo = hu * 0.34 * (1 - k), fd = -hr * 0.1;
        const cu = hU + fo * hc + fd * hsn, cv = hV - fo * hsn + fd * hc;
        fig.ellipse(cu, cv, hu * (0.66 + 0.2 * k), hr * 0.8, P.face, -ha);
      }
      if (o.hair) {                                                 // a cap of hair over the top and back: the face reads as skin in front
        // seen from the front the face covers the cap's lower half: lift it to a hairline above the eyes
        // (with `face` the cap is shallower: the hair line sits above the eye and the back of the head keeps its hair)
        const fl = front > 0 ? front : 0, lift = capLift + 0.3 * fl;
        const cu = hU - hu * 0.32 * hc + hr * lift * hsn, cv = hV + hu * 0.32 * hsn + hr * lift * hc;
        fig.ellipse(cu, cv, hu * 0.86, hr * capR * (1 - 0.25 * fl), P.hair, -ha - 0.15);
        if (faceO && front >= -0.25 && fl < 0.7) fig.ellipse(hU - hu * 0.56 * hc, hV + hu * 0.56 * hsn + hr * 0.12, hu * 0.48 * (1 - fl), hr * 0.74, P.hair, -ha);
        if (front < -0.25) fig.ellipse(hU - hu * 0.1 * hc, hV + hr * 0.05, hu * 0.98, hr * 0.92, P.hair, -ha);   // the back of the head
        if (hangs && front <= HAIR_BACK) {
          const L = (o.hairLen ?? 0) * H, bu = hU - hu * 0.6 * hc, bv = hV + hu * 0.6 * hsn;
          fig.capsule(bu, bv, bu - 0.04 * H - p.lean * 2, bv - hr * 0.3 - L, hu * 0.62, hu * 0.42, P.hair);
        }
      }
    }
    fig.solid(0);
    if (o.add && !fig.dry) o.add(fig, J, 'head');

    // the near arm last: it reads over the body
    fig.z(szL); arm(0, P.armNear, P.handNear);
    fig.z(0);
    if (fig.dry) return;
    if (o.add) o.add(fig, J, 'front');
    fig.finish();
    if (apart) apartLine(fig, AP, lineKey, ORDER);

    // the eyes: 1 × 2 px (1 × 1 under 22 px), shut = 1 px lower; each one shows while its spot on the face turns toward
    // the camera (the near eye in profile, both from the front, none from the back)
    const eu = hU + hu * 0.42 * hc - (hr * 0.02) * hsn, ev = hV - hu * 0.42 * hsn + (-hr * 0.02) * hc;
    const eh = H >= 22 ? 2 : 1;
    fig.z(ez); fig.at(eu, ev, A); eye.x = Math.floor(A[0]); eye.y = Math.floor(A[1]); eye.h = eh;
    eye.on = showEyes && fig.depth(hu * 0.6, ez) > 0.05 * hu;
    fig.z(-ez); fig.at(eu, ev, A); eyeFar.x = Math.floor(A[0]); eyeFar.y = Math.floor(A[1]); eyeFar.h = eh;
    eyeFar.on = showEyes && front > 0.2 && fig.depth(hu * 0.6, -ez) > 0.05 * hu && eyeFar.x !== eye.x;
    fig.z(0);
    markEyes();
  }
  /** what the checks and draw() know of the eyes of this pose */
  function markEyes() {
    EY.on[0] = eye.on ? 1 : 0; EY.on[1] = eyeFar.on ? 1 : 0; EY.x[0] = eye.x; EY.y[0] = eye.y; EY.x[1] = eyeFar.x; EY.y[1] = eyeFar.y; EY.h = eye.h;
    FM.n = 0;
    if (large) return;                                              // (its eyes are px of the figure)
    if (faceO) { faceMarks(); if (!pose.blink) { if (eye.on) browMark(eye, -fig.facing); if (eyeFar.on) browMark(eyeFar, fig.facing); } }
    else {                                                          // the plain eyes, listed for checks (figureCheck's `marks`)
      if (eye.on) eyeMark(eye, -fig.facing);                        // the near eye's brow runs back (outward in a front view)
      if (eyeFar.on) eyeMark(eyeFar, fig.facing);
    }
  }

  /** is the grid cell at root-relative (x, y) the inside of the head's skin (face or head, not the outline)? */
  function skinAt(/** @type {number} */ x, /** @type {number} */ y) {
    const G = fig.G, gx = x + G.ox, gy = y + G.oy;
    if (gx < 0 || gy < 0 || gx >= G.w || gy >= G.h) return false;
    const i = gy * G.w + gx, q = G.part[i];
    return (q === P.face || q === P.head) && G.tone[i] !== 1;
  }

  /** the marks of the `face` option (after finish, from the eyes): pupil, white, mouth; each only where skin is drawn */
  function faceMarks() {
    const f = fig.facing, shut = pose.blink ? 1 : 0, profile = !eyeFar.on;
    for (let k = 0; k < 2; k++) {
      const e = k ? eyeFar : eye;
      if (!e.on) continue;
      if (shut) { mark(e.x, e.y + e.h - 1, 1, 1, faceEye); continue; }
      mark(e.x, e.y, 1, e.h, faceEye);
      // the white sits behind the pupil in profile (the eye looks the way the figure faces), outside it from the front
      const wx = profile ? e.x - f : e.x + (k ? f : -f);
      if (faceWhite >= 0 && H >= FACE_MIN_H && skinAt(wx, e.y + e.h - 1)) mark(wx, e.y + e.h - 1, 1, 1, faceWhite);
    }
    if (faceMouth >= 0 && H >= 26 && eye.on) {
      const mx = profile ? eye.x + f : (eye.x + (eyeFar.on ? eyeFar.x : eye.x)) >> 1, my = eye.y + eye.h + 1;
      if (skinAt(mx, my) && skinAt(mx, my + 1)) mark(mx, my, profile ? 1 : 2, 1, faceMouth);
    }
  }

  /**
   * Long hair of somebody who comes toward us: behind the head and the shoulders, so that it frames the face.
   * @param {number} hU @param {number} hV @param {number} hc @param {number} hsn @param {number} lean
   */
  function backHair(hU, hV, hc, hsn, lean) {
    const L = (o.hairLen ?? 0) * H, r = hu * 0.95 + Math.max(1, 0.2 * hu), bu = hU - hu * 0.3 * hc, bv = hV + hu * 0.3 * hsn;
    fig.capsule(bu, bv, bu - 0.04 * H - lean * 2, bv - hr * 0.3 - L, r, r * 0.8, P.hair);
  }

  /** @param {number} i 0 near, 1 far @param {number} armP @param {number} handP */
  function arm(i, armP, handP) {
    const tu = TG[2 * i], tv = TG[2 * i + 1];
    fig.limb(J.shU[i], J.shV[i], tu, tv, la, la * 0.96, -1, rArm, rArm * 0.9, rArm * 0.8, armP);
    J.elU[i] = fig.joint.ju; J.elV[i] = fig.joint.jv;
    const eu = fig.joint.eu, ev = fig.joint.ev, ju = fig.joint.ju, jv = fig.joint.jv;
    // a target out of reach: the hand is where the arm ends, and so is what hangs from it
    const out = Math.abs(eu - tu) > 0.05 || Math.abs(ev - tv) > 0.05;
    J.handU[i] = out ? eu : tu; J.handV[i] = out ? ev : tv;
    if (shortSleeve) fig.capsule(ju + (eu - ju) * 0.2, jv + (ev - jv) * 0.2, eu, ev, rArm * 0.78, rArm * 0.72, handP);
    const dl = Math.sqrt((eu - ju) * (eu - ju) + (ev - jv) * (ev - jv)) || 1;
    // a hand is a round mass: at its lateral place it keeps its width toward the front and the back (an ellipse there
    // without `solid` is a plate seen edge-on)
    fig.solid(1);
    fig.ellipse(eu + ((eu - ju) / dl) * rHand * 0.45, ev + ((ev - jv) / dl) * rHand * 0.45, rHand, rHand * 0.95, handP);
    fig.solid(0);
  }

  /** a plain eye, or its lid, and the brow @param {{ x: number, y: number, h: number }} e @param {number} side −1 the brow runs left, +1 right */
  function eyeMark(e, side) {
    if (!pose.blink) mark(e.x, e.y, 1, e.h, eyeInk);
    else mark(e.x - (side < 0 && e.h > 1 ? 1 : 0), e.y + e.h - 1, e.h > 1 ? 2 : 1, 1, eyeInk);
    browMark(e, side);
  }
  /** a gap row over the eye, then the brow @param {{ x: number, y: number, h: number }} e @param {number} side */
  function browMark(e, side) { if (o.brow !== undefined) mark(e.x - (side < 0 ? 1 : 0), e.y - (e.h > 1 ? 2 : 1), 2, 1, o.brow); }

  /**
   * Draw at the root (x = between the feet, y = the ground row; for 'ride' the saddle point).
   * @param {any} r renderer (inside scene.render) @param {number} x @param {number} y
   * @param {number} [z] depth for this call (default the `z` option): walk in front of a prop, then behind it
   * @param {string} [name] the actor box this call reports (default the `name` option): one name per sheet cell
   */
  function draw(r, x, y, z, name) {
    const rx = Math.round(x), ry = Math.round(y), b = r.batch, zn = z === undefined ? zz : z;
    if (zn !== ZS[0]) { ZS[0] = zn; S_FIG.z = zn; S_EYE.z = zn - 0.004; }
    b.style(S_FIG); if (large && large.lit) large.facets(b, rx, ry); else fig.draw(b, rx, ry);
    b.style(S_EYE);
    for (let k = 0; k < FM.n; k++) b.rect(rx + FM.x[k], ry + FM.y[k], FM.w[k], FM.h[k], FM.c[k]);     // (over 80 px none: its eyes are px of the figure)
    if (o.shadow !== false && mode !== 'ride' && r.fx) {
      const air = pose.air > 0 ? Math.round(pose.air) : 0;
      bodyShadow(r, fig, rx, ry + air, zn + 0.004, o.shadow, H * (mode === 'sit' ? 0.6 : 0.5), air);
    }
    const nm = name ?? o.name;
    if (nm) actorBoxFrom(nm, fig, rx, ry, r.time ?? 0);
  }

  /** rest point → root-relative px (add the drawn root) */
  const at = (/** @type {number} */ u, /** @type {number} */ v, /** @type {Float64Array | number[]} */ out) => fig.at(u, v, out);
  /** the drawn box at root (x, y): [x, y, w, h] world px */
  const bounds = (/** @type {number} */ x, /** @type {number} */ y) => fig.bounds(Math.round(x), Math.round(y), BB);
  /**
   * Idle life at time t (seconds; a pure function of t): the breath, a slow shift of weight (a lean that moves the
   * outline a px at a time, so the figure is not still for long), blinks and a glance. It writes breath, lean, blink
   * and look; call it before build() while the figure stands, sits or waits. `amount` 0..1 scales the sway (default 1).
   * @param {number} t @param {number} [amount] @param {number} [seed]
   */
  const idle = (t, amount = 1, seed = 0) => {
    const q = t / 3.7 + seed * 0.37, f = (q - Math.floor(q)) * 3.7, g = t / 6.1 + seed * 0.61, h = (g - Math.floor(g)) * 6.1;
    pose.breath = 3 * Math.sin((TAU * t) / 2.8 + seed);
    pose.lean = amount * (0.035 * Math.sin((TAU * t) / 4.6 + seed * 2) + 0.015 * Math.sin((TAU * t) / 1.9 + seed));
    pose.blink = f < 0.12 ? 1 : 0;
    pose.look = h < 0.9 ? 1 : 0;
  };
  const placed = (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ z, /** @type {Float64Array | number[]} */ out) => { fig.z(z); fig.at(u, v, out); fig.z(0); return out; };
  /** where hand i (0 near, 1 far) is drawn, root-relative px, in every view */
  const hand = (/** @type {number} */ i, /** @type {Float64Array | number[]} */ out) => {
    if (!solid) return placed(J.handU[i], J.handV[i], J.handZ[i], out);
    out[0] = solid.hand[i * 2]; out[1] = solid.hand[i * 2 + 1];
    return out;
  };
  /** where foot i stands, root-relative px, as hand() */
  const foot = (/** @type {number} */ i, /** @type {Float64Array | number[]} */ out) => {
    if (!solid) return placed(J.footU[i], J.footV[i], J.footZ[i], out);
    out[0] = solid.foot[i * 2]; out[1] = solid.foot[i * 2 + 1];
    return out;
  };
  if (solid && solid.drape) solid.drape.bind(pose);
  return { pose, J, fig, part: P, drape: solid && solid.drape ? solid.drape.motion : null, build, draw, at, bounds, idle, hand, foot, setGround, eye, eyeFar, H, z: zz, styles: { fig: S_FIG, eye: S_EYE }, dims, faceMarks: FM, mass: large ? large.M : null };
}
