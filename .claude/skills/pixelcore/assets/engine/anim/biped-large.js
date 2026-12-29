// @ts-check
// anim/biped-large — ONE BODY ON TWO LEGS THAT FILLS THE FRAME: what onTwo() (../body/onTwo.js) paints over 80 px, made for 90 to 160. The skeleton, the pose, the gestures
// and the row are those of biped.js; it gains what its size can show: a face, hands that close round things, forearms and calves with form, cloth that creases where a
// joint bends and hangs taut over what stands out under it.
//
//   const R = createBody({ built: onTwo(), size: 112, outline: INK, light: [0.8, -0.6], colors: { skin: SKIN, top: LINEN, legs: DENIM, shoes: BOOT, hair: HAIR, over: LEATHER },
//     row: { sleeve: 0.5, roll: true, overSpan: [0.76, 0.24], boots: 0.13, beard: 0.6 }, parts: { haft: { ramp: WOOD } },         // a thing in the near hand: layer 'front'
//     add(fig, J, layer) { if (layer !== 'front') return; const t = R.pose.tool; fig.z(J.handZ[0]);
//       fig.capsule(J.handU[0] - t[0] * 7, J.handV[0] - t[2] * 7, J.handU[0] + t[0] * 24, J.handV[0] + t[2] * 24, 1.5, 1.5, fig.part.haft); fig.z(0); } });
//   const p = R.pose; p.yaw = 0.3; p.hands[0] = 20; p.hands[1] = 90; p.grip[0] = 'hold'; p.tool.set([-0.6, 0, 0.8]);
//   R.build(); R.draw(r, x, floorY);                                       // the fingers lie over the handle by themselves
//
// IN THE ROW besides what biped.js tells (lengths are shares of the height; ramps of 5 or 6 steps show the form best)
//   sleeve    share of the arm it covers (1)       roll    true: rolled up, a thick cuff at its end
//   pants     share of the leg the trousers cover (1; 'short' = 0.44)       boots   height of the shaft over the ankle (0: shoes)
//   overSpan  [top, hem] of colors.over, an apron (0.62, hem - 0.06): from 0.64 up it has a bib and straps
//   skirtHem  (0.27) colors.skirt falls over the knees of who sits             hem     under 0.43 the top has tails (a coat, a robe)
//   open 0    how far the top stands open in front, 0..1; colors.under: the shirt that shows there
//   collar    true: a stand-up collar     belt    true, or colors.belt     tuck    true: the top ends at the waist
//   buttonRows 2: two columns of colors.buttons (one colour) down the front     colors.tie     a ramp
//   gloveSize 1 of colors.gloves (from 1.3 on a mitten, 1.8 a boxing glove)
//   colors.top or legs the skin's own ramp: a bare chest, bare legs. muscle 0..1 (0.5) · belly 0, bust 0 (0..1), build 1 (0.88 slight, 1.12 broad)
//   face, hairCut, beard, moustache, hatShape, colors.glasses: biped-head.js                folds 0: no creases
// THE LIGHT [x right, y down, z toward the viewer] to the light (z 0.62 of the other two; below 0: it stands behind, the edges catch it). R.fig.light(x, y, z) turns it while it
//   runs: toward a fire, each frame before build(). tone 'form' (default): light, shade and the shadow of one part on another, in steps of the ramps · 'flat': creases and lines
//   only · 'lit': 'flat', and every px carries the way it looks, so that the scene's key and lamps model the body, at any depth. It costs 1,900 to 2,700 shapes a body at 112 px
//   against 700 to 1,200, at 160 up to 3,800
//
// IN THE POSE besides
//   grip      [near, far]: 'rest', 'open', 'fist', 'hold', 'pinch', 'press', 'point' or a row (biped-hand.js)
//   tool      [forward, across, up, near hand; the same, far hand]: the way the thing held points, out of the thumb's side; NaN: across the arm
//   palm      radians the palm is turned about the arm        twist   radians the chest turns on the hips, + the near shoulder forward
//   tilt      radians the head leans toward the near shoulder   gaze   px the iris is off its place, -1..1
//   hands     where the MIDDLE OF THE GRIP is, so a handle through J.handU, J.handV (fig.z(J.handZ)) goes through the fist
//
// WHAT HOLDS STILL. Hands, soles, hips and bends are taken in whole px and every part follows from them, so between two steps no px changes. A loop still reads best on held
// poses: pose(held(t, T, 15)) (paint/clock.js), as drawn animation moves; then nothing blinks. Which hand: one that faces right shows its right side: near is the right hand.
//
// Limits: thirty-one parts with yours · a prop has no depth of its own: 'back', 'body', 'head' and 'front' say what it goes behind, and only the fingers round it come out
// over it · 'ride' and 'kneel' are drawn for the side view · under 90 px a face has 14 rows. Cost: about 1 ms a build at 112 px, 2 at 160.

import { createMass, HANDED, NF, rnd } from './biped-mass.js';
import { createHead } from './biped-head.js';
import { createHands } from './biped-hand.js';

const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => (v < a ? a : v > b ? b : v);
const ease = (/** @type {number} */ t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// Limbs, in shares of the body (b): [how far along, half width across the joint's hinge, half width front to back, how far the middle
// lies toward the side the joint points to]. BARE is what the skin shows, WORN a sleeve or a trouser leg over it.
const BARE_ARM = [[0, 0.044, 0.047, 0], [0.3, 0.042, 0.05, -0.004], [0.7, 0.037, 0.043, -0.003], [1, 0.034, 0.033, 0]];
const BARE_FORE = [[0, 0.036, 0.034, 0], [0.24, 0.043, 0.04, 0.002], [0.6, 0.035, 0.03, 0], [1, 0.027, 0.021, 0]];
const WORN_ARM = [[0, 0.047, 0.054, 0], [0.4, 0.048, 0.054, 0], [0.8, 0.044, 0.047, 0], [1, 0.045, 0.047, 0.007]];
const WORN_FORE = [[0, 0.045, 0.047, 0.007], [0.3, 0.047, 0.048, -0.004], [0.8, 0.037, 0.035, 0], [1, 0.036, 0.033, 0]];
const BARE_THIGH = [[0, 0.06, 0.076, 0], [0.25, 0.063, 0.076, 0.004], [0.7, 0.051, 0.058, 0.004], [1, 0.042, 0.044, 0.004]];
const BARE_SHIN = [[0, 0.041, 0.044, 0.008], [0.12, 0.039, 0.042, 0.002], [0.34, 0.046, 0.054, -0.016], [0.62, 0.034, 0.04, -0.01], [0.88, 0.026, 0.029, -0.002], [1, 0.027, 0.031, 0]];
const WORN_THIGH = [[0, 0.06, 0.08, 0], [0.25, 0.067, 0.082, 0.006], [0.76, 0.053, 0.058, 0.002], [0.92, 0.051, 0.055, 0.008], [1, 0.051, 0.055, 0.011]];
const WORN_SHIN = [[0, 0.05, 0.054, 0.011], [0.13, 0.046, 0.05, 0.002], [0.36, 0.05, 0.061, -0.015], [0.7, 0.041, 0.047, -0.01], [0.9, 0.039, 0.043, -0.003], [1, 0.043, 0.049, 0]];
// The trunk, from the neck down: [height, half width across, half depth, how far forward]
const BARE_TRUNK = [[0.83, 0.043, 0.044, -0.006], [0.816, 0.068, 0.05, -0.008], [0.8, 0.096, 0.06, -0.008], [0.77, 0.113, 0.073, -0.004], [0.712, 0.119, 0.085, 0.009], [0.65, 0.105, 0.075, 0.009], [0.59, 0.092, 0.062, 0.006], [0.53, 0.103, 0.073, -0.005], [0.485, 0.106, 0.082, -0.015], [0.45, 0.09, 0.066, -0.006]];
const WORN_TRUNK = [[0.835, 0.049, 0.05, -0.006], [0.82, 0.074, 0.056, -0.008], [0.804, 0.103, 0.066, -0.008], [0.775, 0.121, 0.078, -0.004], [0.712, 0.125, 0.091, 0.01], [0.65, 0.11, 0.081, 0.01], [0.59, 0.1, 0.073, 0.007], [0.535, 0.11, 0.085, -0.002], [0.485, 0.122, 0.096, -0.007], [0.435, 0.128, 0.099, -0.007]];
const HIPS = [[0.59, 0.096, 0.068, 0.002], [0.53, 0.107, 0.076, -0.004], [0.485, 0.109, 0.08, -0.009], [0.45, 0.098, 0.073, -0.006]];

/** the lines of hanging cloth: from (along, round) to (along, round), steps at the top and at the hem, 1 with a lit edge */
const PIPES = [[0.08, 0.3, 1, 0.37, -1, -2, 1], [0.42, -0.08, 1, -0.14, -1, -1, 0], [0.05, -0.62, 0.86, -0.68, -1, -2, 1], [0.34, 0.8, 1, 0.82, -1, -1, 1], [0.04, 1.28, 0.9, 1.22, -1, -2, 0], [0.4, -1.12, 1, -1.18, -1, -2, 1], [0.1, -1.65, 0.92, -1.7, -1, -1, 0], [0.3, 1.85, 1, 1.84, -1, -2, 1], [0.05, 2.35, 0.9, 2.4, -1, -1, 0], [0.36, -2.2, 1, -2.26, -1, -2, 1], [0.08, -2.75, 0.94, -2.7, -1, -2, 1], [0.44, 2.95, 1, 2.98, -1, -1, 1]];
const BIB = [0.1, 0, 0.1, 0.7];
const HEM = [0.94, 0.02, 0.945, 0.5, 0.94, 1, 0.94, 1.5];
// creases as (how far along, angle) pairs: at a bent joint above and below it and where a limb is straight, on a shirt, on a bare trunk
const BENT_UP = [[0.98, 2.9, 0.86, 2.0, 0.76, 1.2], [0.82, 2.8, 0.7, 2.0]], BENT_LOW = [[0.04, 2.9, 0.16, 2.0, 0.26, 1.2], [0.2, 2.9, 0.34, 2.1]], STRAIGHT = [[0.62, 0.5, 0.78, 1.7], [0.3, 0.4, 0.5, 1.6]];
const SHIRT = [[0.4, 1.25, 0.52, 0.95, 0.6, 0.62], [0.42, 1.9, 0.56, 2.25], [0.97, 0.5, 0.82, 0.62], [0.97, 1.0, 0.74, 0.85], [0.97, 2.3, 0.8, 2.45]], TUCKED = [[0.97, 0.18, 0.88, 0.1], [0.97, 2.8, 0.86, 2.9]];
// collar bones and blades; the breast (its lower edge, its middle); the belly's middle line and edges, two rows across it; the spine
const BONES = [[0.12, 0.1, 0.1, 0.9], [0.24, 2.7, 0.4, 2.2]], BREAST = [[0.42, 0.12, 0.47, 0.55, 0.42, 1.05, 0.34, 1.3], [0.2, 0.02, 0.42, 0.02]], BELLY = [[0.45, 0.02, 0.95, 0.02], [0.5, 0.62, 0.7, 0.66, 0.92, 0.5], [0.6, 0.04, 0.6, 0.5], [0.74, 0.04, 0.74, 0.5]], SPINE = [0.25, 3.12, 0.95, 3.12];
const FLAP = [0.36, 3.1, 0.37, 2.4, 0.36, 1.6];
// the shaft of a boot, from the ankle up: [how far, half across, half depth, how far forward]; the foot: where its heel and its ball stand before the ankle
const SHAFT = [[0, 0.044, 0.049, 0], [0.3, 0.047, 0.053, -0.005], [0.72, 0.057, 0.067, -0.015], [1, 0.06, 0.066, -0.01]], BACK = -0.042, BALL = 0.058;
/** a strap over the shoulder: heights and angles round the trunk, from the bib to the nape */
const STRAP = [[0.76, 0.72], [0.8, 0.75], [0.822, 1.2], [0.835, 2.2]];

const PACK = [[0.72, 0.62], [0.78, 0.66], [0.815, 1.1], [0.83, 2.1]];

/** groups: what melts together; a line between two of them falls on the one with the lower number, so what is worn over a thing comes after it */
const GR = Object.freeze({ hips: 1, under: 2, trunk: 3, leg: 4, shoe: 6, collar: 9, arm: 10, skirt: 12, over: 13, belt: 14, pack: 15, hood: 17 });

/**
 * The large solid body. @param {any} o a row with its colors @param {number} H @param {any} K what the skeleton lends: D (sizes), V (its frame), Zs, dims
 */
export function createLarge(o, H, K) {
  const { D, V, Zs } = K, { b, bw } = D, M = createMass(), N = M.N;
  const C = 0, S = 1, F = 2, HV = 5, DROP = 6, LEAN = 7, SHIFT = 8;
  const flat = o.tone === 'flat' || o.tone === 'lit', wk = Math.sqrt(bw);
  /** @type {any} */ let G = null; /** @type {any} */ let ids = null; /** @type {any} */ let pose = null; /** @type {any} */ let colors = null;
  const P = new Float64Array(3), Dv = new Float64Array(3), U = new Float64Array(3), L = new Float64Array([-0.6, -0.8, 0.62]), PT = new Float64Array(24), SF = new Float64Array(4);
  // joints in cells (right, down, near), whole px: shoulder, elbow, hand, wrist, hip, knee, ankle, near then far; the poles of elbows and knees
  const JN = new Float64Array(3 * 14), SH = 0, EL = 2, HA = 4, WR = 6, HI = 8, KN = 10, AN = 12, PO = new Float64Array(3 * 4);
  const TWIST = new Float64Array(1), BOW = new Float64Array(1);
  const soleH = Math.max(1, Math.round(0.012 * b)), shoeH = Math.round(0.05 * b), boot = (o.boots ?? 0) * H, pants = (o.legs ?? o.top) === o.skin ? 0 : o.pants === 'short' ? 0.44 : typeof o.pants === 'number' ? o.pants : 1;
  const lined = o.outline !== undefined && o.outline !== null, bare = o.top === o.skin, belly = o.belly ?? 0, bust = o.bust ?? 0;
  const head = createHead(o, D, M), hands = createHands(o, D, M);

  // ---- parts ----
  /** @param {ArrayLike<number>} ramp @param {number} [lift] */
  const cloth = (ramp, lift = 0) => { const n = ramp.length; return { ramp, flat: true, base: clamp((n <= 3 ? 1 : n <= 5 ? 2 : 3) + lift, 0, n - 1), cells: M.steps }; };
  /** back to front @param {Record<string, any>} parts */
  const partsInto = (parts) => {
    const top = o.top, legs = o.legs ?? top, shoes = o.shoes ?? legs, glove = o.gloves ?? o.skin;
    parts.armFar = cloth(top); parts.handFar = cloth(o.skin); parts.gloveFar = cloth(glove);
    parts.legFar = cloth(legs); parts.shinFar = cloth(o.skin); parts.shoeFar = cloth(shoes);
    parts.legNear = cloth(legs); parts.shinNear = cloth(o.skin); parts.shoeNear = cloth(shoes);
    if (o.skirt) parts.skirt = cloth(o.skirt);
    if (o.under) parts.under = cloth(o.under);
    parts.body = cloth(top);
    if (o.over) parts.over = cloth(o.over);
    if (o.buttons !== undefined) parts.button = { ramp: [o.buttons], flat: true };
    if (o.tie) parts.tie = cloth(o.tie);
    if (o.belt) parts.belt = cloth(o.belt === true ? legs : o.belt, o.belt === true ? -2 : 0);
    if (K.drape) {
      const d = o.drape, q = d.inside ?? d.ramp[0], soft = { ramp: d.ramp, flat: true, base: d.ramp.length < 5 ? d.ramp.length >> 1 : 2, cells: K.drape.steps };
      parts.lining = { ramp: typeof q === 'number' ? [d.inside === undefined ? (q >> 1) & 0x7f7f7f : q, q] : q, base: 0, flat: true, cells: K.drape.steps };
      parts.drape = soft; parts.drapeDim = { ...soft, dim: 1 }; if (d.trim !== undefined) parts.trim = { ramp: [d.trim], flat: true };
    }
    if (o.hood) parts.hood = cloth(top);
    if (o.pack) parts.pack = cloth(o.pack);
  };
  const headParts = (/** @type {Record<string, any>} */ parts) => head.parts(parts, cloth);
  const frontParts = (/** @type {Record<string, any>} */ parts) => { parts.armNear = cloth(o.top); parts.handNear = cloth(o.skin); parts.gloveNear = cloth(o.gloves ?? o.skin); };

  // ---- from the body to cells ----
  /** a place (forward, across, up) → P: px right of the root's column, cells down, px toward the viewer */
  const cell = (/** @type {number} */ u, /** @type {number} */ z, /** @type {number} */ v) => {
    const d = u * V[S] + z * V[C];
    P[0] = V[F] * (u * V[C] - z * V[S]); P[1] = G.oy + 1 - v + D.slant * d; P[2] = d; return P;
  };
  /** a direction (forward, across, up) → Dv, cells */
  const way = (/** @type {number} */ u, /** @type {number} */ z, /** @type {number} */ v) => { Dv[0] = V[F] * (u * V[C] - z * V[S]); Dv[1] = -v; Dv[2] = u * V[S] + z * V[C]; return Dv; };
  /** the same, kept on whole px in slot i of the joints */
  const joint = (/** @type {number} */ i, /** @type {number} */ u, /** @type {number} */ z, /** @type {number} */ v) => { cell(u, z, v); JN[i * 3] = rnd(P[0]); JN[i * 3 + 1] = Math.round(P[1]); JN[i * 3 + 2] = Math.round(P[2]); };
  /** the pole of limb k: away from the straight line between its ends, or `fall` where it is straight */
  const pole = (/** @type {number} */ k, /** @type {number} */ a, /** @type {number} */ m, /** @type {number} */ e) => {
    const A = a * 3, B = m * 3, E = e * 3, dx = JN[E] - JN[A], dy = JN[E + 1] - JN[A + 1], dz = JN[E + 2] - JN[A + 2], l = dx * dx + dy * dy + dz * dz || 1;
    const px = JN[B] - JN[A], py = JN[B + 1] - JN[A + 1], pz = JN[B + 2] - JN[A + 2], t = (px * dx + py * dy + pz * dz) / l, q = 0.05 * b;
    PO[k * 3] = px - t * dx + Dv[0] * q; PO[k * 3 + 1] = py - t * dy + Dv[1] * q; PO[k * 3 + 2] = pz - t * dz + Dv[2] * q;
  };

  /** where the trunk is at height v of the standing body (+ forward u, + across z): it bends over its lower half, not at a hinge → U, rest space */
  const spine = (/** @type {number} */ v, /** @type {number} */ u, /** @type {number} */ z) => {
    const k = ease((v / b - 0.44) / 0.24), a = BOW[0] * k, c = Math.cos(a), s = Math.sin(a), dv = v + V[DROP] - V[HV], tw = TWIST[0] * k, ct = Math.cos(tw), st = Math.sin(tw);
    const f = u * ct + z * st;
    U[2] = -f * s + dv * c + V[HV]; U[0] = f * c + dv * s + V[LEAN] * U[2]; U[1] = z * ct - u * st + V[SHIFT] * (1 - 0.6 * k);
    return U;
  };
  /** a node of the trunk at height v; its axes: across, and forward */
  const slice = (/** @type {number} */ v, /** @type {number} */ u, /** @type {number} */ ra, /** @type {number} */ rb, /** @type {number} */ up) => {
    const k = ease((v / b - 0.44) / 0.24), a = BOW[0] * k, tw = TWIST[0] * k;
    spine(v, u, 0); cell(U[0], U[1], U[2] + up); const i = M.node(P[0], P[1], P[2], ra, rb);
    way(Math.sin(tw), Math.cos(tw), 0); const ex = Dv[0], ey = Dv[1], ez = Dv[2]; way(Math.cos(a) * Math.cos(tw), -Math.sin(tw), -Math.sin(a)); M.axes(i, ex, ey, ez, Dv[0], Dv[1], Dv[2]);
    return i;
  };

  /**
   * A limb from joint a to joint e: nodes by the rows of a profile between s0 and s1 of its length. Returns its first node; LAST has the last.
   * @param {ReadonlyArray<ReadonlyArray<number>>} rows @param {number} a @param {number} e @param {number} pk its pole @param {number} out +1 its outer side is the near side @param {number} k widths times this
   */
  const limb = (rows, a, e, pk, out, k, s0 = 0, s1 = 1) => {
    const A = a * 3, E = e * 3, dx = JN[E] - JN[A], dy = JN[E + 1] - JN[A + 1], dz = JN[E + 2] - JN[A + 2], q = pk * 3;
    let px = PO[q], py = PO[q + 1], pz = PO[q + 2]; { const l = dx * dx + dy * dy + dz * dz || 1, d = (px * dx + py * dy + pz * dz) / l; px -= d * dx; py -= d * dy; pz -= d * dz; const m = Math.sqrt(px * px + py * py + pz * pz) || 1; px /= m; py /= m; pz /= m; }
    way(0, out, 0); const ex = Dv[0], ey = Dv[1], ez = Dv[2];
    let first = -1;
    // its start, the rows between, its end
    for (let j = -1; j <= rows.length; j++) {
      const s = j < 0 ? s0 : j === rows.length ? s1 : rows[j][0]; if (j >= 0 && j < rows.length && !(s > s0 + 0.02 && s < s1 - 0.02)) continue;
      let r = 0; while (r < rows.length - 2 && rows[r + 1][0] <= s) r++;
      const p = rows[r], n = rows[r + 1], t = clamp((s - p[0]) / (n[0] - p[0]), 0, 1), off = (p[3] + (n[3] - p[3]) * t) * b * k;
      const i = M.node(JN[A] + dx * s + px * off, JN[A + 1] + dy * s + py * off, JN[A + 2] + dz * s + pz * off, (p[1] + (n[1] - p[1]) * t) * b * k, (p[2] + (n[2] - p[2]) * t) * b * k);
      M.axes(i, ex, ey, ez, px, py, pz); N[i * NF + 11] = s; if (first < 0) first = i; LAST = i;
    }
    return first;
  };
  let LAST = 0;
  const chain = (/** @type {number} */ a, /** @type {number} */ e, /** @type {number} */ id, /** @type {number} */ gr, /** @type {number} */ melt, /** @type {number} */ dim) => { M.flow(a, e); for (let i = a; i < e; i++) { M.tube(i, i + 1, id, gr, melt, dim); if (i > a && N[i * NF + 19] > 0.7) M.oval(i, 1.2 + 1.6 * N[i * NF + 19], id, gr, melt, dim); } };     // (at a node where the chain is widest and bends, neither piece reaches the wedge between them)
  const ball = (/** @type {number} */ i, /** @type {number} */ id, /** @type {number} */ gr, /** @type {number} */ melt, /** @type {number} */ dim, k = 1) => { const n = i * NF; M.oval(i, (N[n + 3] + N[n + 4]) * 0.5 * k, id, gr, melt, dim); };
  /** a crease on the chain a … e through (how far along, angle) pairs, on both sides of the limb where it shows */
  const crease = (/** @type {number} */ a, /** @type {number} */ e, /** @type {ArrayLike<number>} */ q, /** @type {number} */ gr, /** @type {number} */ from, /** @type {number} */ to, lit = 0, sides = 3, least = -0.05) => {
    for (let sd = 1; sd >= -1; sd -= 2) {
      if (!(sides & (sd > 0 ? 1 : 2))) continue;
      let n = 0;
      for (let i = 0; i < q.length; i += 2) { M.surf(a, e, q[i], q[i + 1] * sd, SF); if (SF[3] < least) { if (n > 1) break; n = 0; continue; } PT[n * 3] = SF[0]; PT[n * 3 + 1] = SF[1]; PT[n * 3 + 2] = SF[2]; n++; }
      if (n > 1) M.stroke(PT, n, gr, from, to, lit);
    }
  };

  // ---- the pieces ----
  /** @param {number} i 0 near, 1 far */
  function arm(i, /** @type {number} */ cl, /** @type {number} */ skin, /** @type {number} */ dim) {
    const out = i ? -1 : 1, gr = GR.arm + i, pk = i, sl = bare ? 0 : D.sleeve, up = clamp(sl * 2, 0, 1), lo = clamp(sl * 2 - 1, 0, 1), roll = o.roll && sl > 0 && sl < 1, a = SH + i, e = EL + i, w = WR + i;
    if (up < 1) { const n = limb(BARE_ARM, a, e, pk, out, wk, Math.max(0, up - 0.12), 1), m = LAST; chain(n, m, skin, gr, 1.5, dim); ball(m, skin, gr, 1.5, dim, 0.96); if (up <= 0) ball(n, skin, GR.trunk, 0.03 * b, dim, 1.12); }
    if (lo < 1) { const n = limb(BARE_FORE, e, w, pk, out, wk, Math.max(0, lo - 0.12), 1), m = LAST; chain(n, m, skin, gr, 1.5, dim); if (up >= 1 && lo <= 0) ball(n, skin, gr, 1.5, dim); ball(m, skin, gr, 1, dim); }
    if (up > 0) {
      const n = limb(WORN_ARM, a, e, pk, out, wk, 0, up), m = LAST; chain(n, m, cl, gr, 1.5, dim); ball(n, cl, GR.trunk, 0.03 * b, dim, 1.05);
      if (up >= 1) { ball(m, cl, gr, 1.5, dim); if (!flat || o.folds !== 0) foldsAt(i, n, m, gr, 0); }
      if (lo > 0) { const n2 = limb(WORN_FORE, e, w, pk, out, wk, 0, lo), m2 = LAST; chain(n2, m2, cl, gr, 1.5, dim); foldsAt(i, n2, m2, gr, 1); if (roll) cuff(m2, cl, gr, dim); } else if (roll) cuff(m, cl, gr, dim);
    }
  }
  /** a sleeve rolled up: a thick ring at its end */
  const cuff = (/** @type {number} */ m, /** @type {number} */ id, /** @type {number} */ gr, /** @type {number} */ dim) => {
    const n = m * NF, p = (m - 1) * NF, dx = N[n] - N[p], dy = N[n + 1] - N[p + 1], dz = N[n + 2] - N[p + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, w = 0.034 * b, g = 0.007 * b;
    const a = M.node(N[n] - (dx / l) * w * 0.6, N[n + 1] - (dy / l) * w * 0.6, N[n + 2] - (dz / l) * w * 0.6, N[n + 3] + g, N[n + 4] + g), c = M.node(N[n] + (dx / l) * w * 0.4, N[n + 1] + (dy / l) * w * 0.4, N[n + 2] + (dz / l) * w * 0.4, N[n + 3] + g, N[n + 4] + g);
    for (let q = 5; q < 11; q++) { N[a * NF + q] = N[n + q]; N[c * NF + q] = N[n + q]; }
    M.tube(a, c, id, gr, 0, dim);
  };
  /** creases of a sleeve or a trouser leg that is bent: they run from the inside of the joint @param {number} low 0 above the joint, 1 below it */
  const foldsAt = (/** @type {number} */ k, /** @type {number} */ n, /** @type {number} */ m, /** @type {number} */ gr, /** @type {number} */ low) => {
    const q = k * 3, bend = Math.sqrt(PO[q] * PO[q] + PO[q + 1] * PO[q + 1] + PO[q + 2] * PO[q + 2]) / (0.1 * b);
    if (bend > 0.75) { const f = low ? BENT_LOW : BENT_UP; crease(n, m, f[0], gr, -2, -1, 1); crease(n, m, f[1], gr, -1, -1); } else crease(n, m, STRAIGHT[low], gr, -1, -1);
  };

  /** @param {number} i 0 near, 1 far */
  function leg(i, /** @type {number} */ cl, /** @type {number} */ skin, /** @type {number} */ shoe, /** @type {number} */ dim) {
    const out = i ? -1 : 1, gr = GR.leg + i, pk = 2 + i, a = HI + i, e = KN + i, w = AN + i, up = clamp(pants * 2, 0, 1), lo = clamp(pants * 2 - 1, 0, 1);
    if (up < 1) { const n = limb(BARE_THIGH, a, e, pk, out, wk, Math.max(0, up - 0.1), 1), m = LAST; chain(n, m, skin, gr, 2, dim); ball(m, skin, gr, 2, dim); }
    if (lo < 1) { const n = limb(BARE_SHIN, e, w, pk, out, wk, Math.max(0, lo - 0.1), 1), m = LAST; chain(n, m, skin, gr, 2, dim); if (up >= 1 && lo <= 0) ball(n, skin, gr, 2, dim); }
    if (up > 0) {
      const short = up < 1 ? 1.12 : 1, n = limb(WORN_THIGH, a, e, pk, out, wk * short, 0, up), m = LAST; chain(n, m, cl, gr, 2, dim); ball(n, cl, GR.hips, 0.05 * b, dim, 1);
      if (up >= 1) { ball(m, cl, gr, 2, dim); foldsAt(pk, n, m, gr, 0); }
      if (lo > 0) { const n2 = limb(WORN_SHIN, e, w, pk, out, wk, 0, lo), m2 = LAST; chain(n2, m2, cl, gr, 2, dim); foldsAt(pk, n2, m2, gr, 1); }
    }
    foot(i, shoe, dim);
  }

  const FT = new Float64Array(6);
  /** the feet as they stand flat, near and far: px right, the row under the sole, px toward the viewer, and the angles the foot and its toes are turned by: over 0 the heel up about the ball, under 0 the toes up about the heel */
  const FLAT = new Float64Array(10);
  /** a node of a foot, f of the body before its ankle, on the sole; `turn`: with the part of the foot that is turned */
  const tread = (/** @type {number} */ f, /** @type {number} */ sole, /** @type {number} */ wide, /** @type {number} */ high, turn = 0) => {
    const c = Math.cos(turn), s = Math.sin(turn), at = turn > 0 ? BALL : BACK, d = (at + (f - at) * c) * b, n = M.node(FT[0] + FT[2] * d, sole - (at - f) * s * b, FT[1] + FT[3] * d, wide * b * wk, high * b);
    M.axes(n, FT[4], 0, FT[5], FT[2] * s, -c, FT[3] * s); return n;
  };
  /** what is under the sole is cut off, `up` px higher under the arch */
  const cutAt = (/** @type {number} */ sole, turn = 0, up = 0) => { const s = Math.sin(turn), at = (turn > 0 ? BALL : BACK) * b; M.plane(FT[2] * s, -Math.cos(turn), FT[3] * s, FT[0] + FT[2] * at, sole - up, FT[1] + FT[3] * at); };
  /** a shoe or a boot: it stands on whole px, sole flat, the heel a block of its own; in a stride the heel goes up and the toes stay @param {number} i */
  function foot(i, /** @type {number} */ id, /** @type {number} */ dim) {
    const gr = GR.shoe + i, out = i ? -1 : 1, w = AN + i, Q = i * 5, sole = FLAT[Q + 1], turn = FLAT[Q + 3], toes = FLAT[Q + 4];
    // along the foot: forward, turned out a little; the heel lies behind the ankle
    const ct = Math.cos(0.12), st = Math.sin(0.12) * out;
    way(ct, st, 0); const ax = Dv[0], az = Dv[2]; way(-st, ct, 0); const bx = Dv[0], bz = Dv[2];
    FT[0] = FLAT[Q]; FT[1] = FLAT[Q + 2]; FT[2] = ax; FT[3] = az; FT[4] = bx; FT[5] = bz;
    cutAt(sole, turn);
    // the ankle, for the hem of a trouser leg to hang over
    { const n = M.node(JN[w * 3], JN[w * 3 + 1], JN[w * 3 + 2], 0.03 * b * wk, 0.034 * b); way(0, out, 0); const ex = Dv[0], ey = Dv[1], ez = Dv[2]; way(1, 0, 0); M.axes(n, ex, ey, ez, Dv[0], Dv[1], Dv[2]); M.oval(n, 0.05 * b, id, gr, 1.5, dim); }
    const h = tread(-0.026, sole, 0.036, 0.056, turn), m = tread(0.014, sole, 0.044, 0.066, turn), q = tread(0.056, sole, 0.056, 0.042, turn), t = tread(0.084, sole, 0.05, 0.034, toes);
    M.oval(h, 0.026 * b, id, gr, 1, dim); cutAt(sole, turn, 1); M.tube(h, m, id, gr, 1, dim); M.oval(m, 2.5, id, gr, 1.5, dim); M.tube(m, q, id, gr, 1.5, dim);
    cutAt(sole, toes); const j = toes === turn ? q : tread(0.056, sole, 0.056, 0.042, toes); M.tube(j, t, id, gr, 1, dim); M.oval(t, 0.032 * b, id, gr, 1, dim); M.oval(j, 2.5, id, gr, 1.5, dim);
    M.plane();
    if (boot > 0) {
      const A = w * 3, E = (KN + i) * 3, dx = JN[E] - JN[A], dy = JN[E + 1] - JN[A + 1], dz = JN[E + 2] - JN[A + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1, s = Math.min(0.9, boot / l);
      let last = -1;
      for (const r of SHAFT) { way(0, out, 0); const ex = Dv[0], ey = Dv[1], ez = Dv[2]; way(1, 0, 0); const f = r[3] * b, n = M.node(JN[A] + dx * s * r[0] + Dv[0] * f, JN[A + 1] + dy * s * r[0] + Dv[1] * f, JN[A + 2] + dz * s * r[0] + Dv[2] * f, r[1] * b * wk, r[2] * b * wk); M.axes(n, ex, ey, ez, Dv[0], Dv[1], Dv[2]); if (last >= 0) M.tube(last, n, id, gr, 1.5, dim); last = n; }
    }
    // the sole: one dark row, under a foot that is turned the lowest px of each column
    if (!turn) for (let y = sole - soleH; y < sole; y++) for (let x = M.box[0]; x <= M.box[2]; x++) { const c = y * G.w + x; if (M.group[c] === gr) SOLE(c); }
    if (turn) for (let x = Math.max(M.box[0], Math.floor(G.ox + FT[0] - 0.14 * b)), x1 = Math.min(M.box[2], G.ox + FT[0] + 0.14 * b); x <= x1; x++) for (let y = Math.min(M.box[3], sole - 1), n = 0; y > sole - 0.14 * b && n < soleH; y--) { const c = y * G.w + x; if (M.group[c] === gr) { SOLE(c); n++; } }
  }
  const SOLE = (/** @type {number} */ c) => { PT[0] = PT[3] = (c % G.w) - G.ox; PT[1] = PT[4] = Math.floor(c / G.w) + 0.5; PT[2] = PT[5] = 1e6; M.stroke(PT, 2, M.group[c], -2, -2); };

  /** half width, half depth and how far forward the trunk of these rows is at height y (shares of the body) → R3, px */
  const girth = (/** @type {ReadonlyArray<ReadonlyArray<number>>} */ rows, /** @type {number} */ y) => {
    let k = 0; while (k < rows.length - 2 && rows[k + 1][0] >= y) k++;
    const p = rows[k], n = rows[k + 1], t = clamp((p[0] - y) / (p[0] - n[0]), 0, 1), w = y > 0.7 ? 1 : 1 + belly * 0.22 * ease((0.72 - y) / 0.1), d = 1 + belly * 0.5 * ease((0.74 - y) / 0.12) * (y < 0.5 ? 0.7 : 1);
    R3[0] = (p[1] + (n[1] - p[1]) * t) * b * bw * w; R3[1] = (p[2] + (n[2] - p[2]) * t) * b * wk * d; R3[2] = (p[3] + (n[3] - p[3]) * t + (d - 1) * 0.045) * b;
    return R3;
  };
  const R3 = new Float64Array(3), LEGS = new Float64Array(18), FR = new Float64Array(8), BK = new Float64Array(8), SI = new Float64Array(8), rows = bare ? BARE_TRUNK : WORN_TRUNK;
  /** the trunk's skin from height y0 down to y1 (shares), `more` px wider; lo, hi: what of the way round it shows, at the top and at the bottom */
  const wrap = (/** @type {number} */ y0, /** @type {number} */ y1, /** @type {number} */ more, /** @type {number} */ id, /** @type {number} */ gr, /** @type {number} */ melt, lo0 = -1.5, lo1 = -1.5, hi0 = 1.5, hi1 = 1.5, dim = 0) => {
    let first = -1, last = -1; const n = Math.max(1, Math.ceil((y0 - y1) / 0.05));
    for (let k = 0; k <= n; k++) {
      const y = y0 + ((y1 - y0) * k) / n; girth(rows, y);
      last = slice(y * b, R3[2], R3[0] + more, R3[1] + more, y > 0.6 ? K.breath : 0); if (first < 0) first = last;
      N[last * NF + 11] = k / n; N[last * NF + 17] = lo0 + ((lo1 - lo0) * k) / n; N[last * NF + 18] = hi0 + ((hi1 - hi0) * k) / n;
    }
    // (what is worn over a thing lies over it, though a fold of that comes up as far)
    M.cover(WORN & ~(1 << gr), 0.03 * b); chain(first, last, id, gr, melt, dim); M.cover(); LAST = last;
    return first;
  };
  /**
   * Cloth that hangs from the waist over the legs, taut over what stands out below it. y0, y1: from and to, shares of the body;
   * more: px wider than the body; flare: px wider at the hem; lo, hi as in wrap(). Returns its first node; LAST has the last.
   */
  const hang = (/** @type {number} */ y0, /** @type {number} */ y1, /** @type {number} */ more, /** @type {number} */ flare, /** @type {number} */ id, /** @type {number} */ gr, lo0 = -1.5, lo1 = -1.5, hi0 = 1.5, hi1 = 1.5, dim = 0) => {
    const n = 6; girth(rows, y0); const ra = R3[0] + more, rb = R3[1] + more, c = R3[2]; spine(y0 * b, c, 0); const u0 = U[0], z0 = U[1], v0 = U[2], drop = (y0 - y1) * b;
    FR[0] = rb; BK[0] = -rb; SI[0] = ra;
    for (let k = 1; k <= n; k++) {
      const v = v0 - (drop * k) / n; FR[k] = -1e9; BK[k] = 1e9; SI[k] = 0;
      for (let i = 0; i < 2; i++) for (let q = 0; q <= 8; q++) {
        const A = i * 9 + (q < 4 ? 0 : 3), t = q < 4 ? q / 4 : (q - 4) / 4, r = (q < 4 ? 0.086 - 0.028 * t : 0.058 - 0.012 * t) * b * wk + more, dv = LEGS[A + 2] + (LEGS[A + 5] - LEGS[A + 2]) * t - v;
        if (dv > r || dv < -r) continue;
        const h = Math.sqrt(r * r - dv * dv), u = LEGS[A] + (LEGS[A + 3] - LEGS[A]) * t - u0, z = LEGS[A + 1] + (LEGS[A + 4] - LEGS[A + 1]) * t - z0;
        if (u + h > FR[k]) FR[k] = u + h; if (u - h < BK[k]) BK[k] = u - h; const w = (z < 0 ? -z : z) + h * 0.85; if (w > SI[k]) SI[k] = w;
      }
    }
    // the seat of the trousers under it
    for (let k = 1; k <= n; k++) { const y = y0 - ((y0 - y1) * k) / n; if (y < 0.44) break; girth(HIPS, y); const m = more + 0.003 * b; if (R3[1] + R3[2] - c + m > FR[k]) FR[k] = R3[1] + R3[2] - c + m; if (R3[2] - R3[1] - c - m < BK[k]) BK[k] = R3[2] - R3[1] - c - m; if (R3[0] + m > SI[k]) SI[k] = R3[0] + m; }
    for (let e = 0; e < 3; e++) {
      const Q = e === 0 ? FR : e === 1 ? BK : SI, g = e === 1 ? -1 : 1; let at = 0, best = 0;
      for (let k = 1; k <= n; k++) { const m = (Q[k] * g - Q[0] * g) / k; if (Q[k] * g > -1e8 && m > best) { best = m; at = k; } }
      for (let k = 1; k <= n; k++) { const line = k <= at ? Q[0] * g + best * k : Q[at] * g; Q[k] = g * (Math.max(Q[k] * g > -1e8 ? Q[k] * g : -1e9, line) + 0); }
      for (let k = 1; k <= n; k++) Q[k] += (g * flare * k) / n;
    }
    let first = -1, last = -1;
    for (let k = 0; k <= n; k++) {
      const t = k / n; cell(u0 + (FR[k] + BK[k]) / 2, z0, v0 - drop * t); last = M.node(P[0], P[1], P[2], SI[k], (FR[k] - BK[k]) / 2); if (first < 0) first = last;
      way(0, 1, 0); const ex = Dv[0], ey = Dv[1], ez = Dv[2]; way(1, 0, 0); M.axes(last, ex, ey, ez, Dv[0], Dv[1], Dv[2]);
      N[last * NF + 11] = t; N[last * NF + 17] = lo0 + (lo1 - lo0) * t; N[last * NF + 18] = hi0 + (hi1 - hi0) * t;
    }
    M.cover(WORN & ~(1 << gr), 0.09 * b); chain(first, last, id, gr, 2, dim); M.cover(); LAST = last;
    return first;
  };
  /** cloth over the thighs of somebody who sits, and down from the knees to height y1; reach: how far along the thighs it lies (1 to the knee and over it) */
  const lap = (/** @type {number} */ y1, /** @type {number} */ more, /** @type {number} */ id, /** @type {number} */ gr, /** @type {number} */ reach, dim = 0) => {
    const w = 0.062 * b * wk + more, sag = 0.03 * b; let mid = -1; M.cover(WORN & ~(1 << gr), 0.03 * b);
    for (let i = 0; i < 2; i++) {
      const A = i * 9, out = i ? -1 : 1, nd = (/** @type {number} */ u, /** @type {number} */ z, /** @type {number} */ v, /** @type {number} */ ra, /** @type {number} */ rb) => { cell(u, z, v); const n = M.node(P[0], P[1], P[2], ra, rb); way(0, out, 0); const ex = Dv[0], ey = Dv[1], ez = Dv[2]; way(0.3, 0, 1); M.axes(n, ex, ey, ez, Dv[0], Dv[1], Dv[2]); return n; };
      const ku = LEGS[A] + (LEGS[A + 3] - LEGS[A]) * reach, kz = LEGS[A + 1] + (LEGS[A + 4] - LEGS[A + 1]) * reach, kv = LEGS[A + 2] + (LEGS[A + 5] - LEGS[A + 2]) * reach;
      const a = nd(LEGS[A], LEGS[A + 1], LEGS[A + 2], w * 1.05, w * 1.15), c = nd(ku, kz, kv, w, w); N[c * NF + 11] = 1; chain(a, c, id, gr, 3, dim); ball(c, id, gr, 3, dim);
      if (reach >= 1 && y1 * b < kv - w) {
        // down from the knee: straight, or along the shin where that leans out
        let last = c; way(1, 0, 0); N[c * NF + 8] = Dv[0]; N[c * NF + 9] = Dv[1]; N[c * NF + 10] = Dv[2]; N[c * NF + 11] = 0;
        for (let k = 1; k <= 3; k++) {
          const v = kv + ((y1 * b - kv) * k) / 3, t = clamp((v - LEGS[A + 5]) / (LEGS[A + 8] - LEGS[A + 5] || 1), 0, 1), su = LEGS[A + 3] + (LEGS[A + 6] - LEGS[A + 3]) * t, sz = LEGS[A + 4] + (LEGS[A + 7] - LEGS[A + 4]) * t;
          last = nd((Math.max(ku, su) + Math.min(ku, su)) / 2, (kz + sz) / 2 + out * 0.004 * b * k, v, w * (1 + 0.05 * k), w * 0.92 + Math.abs(su - ku) / 2); way(1, 0, 0); N[last * NF + 8] = Dv[0]; N[last * NF + 9] = Dv[1]; N[last * NF + 10] = Dv[2]; N[last * NF + 11] = k / 3;
        }
        chain(c, last, id, gr, 3, dim); FALL[i] = c;
      }
    }
    // what hangs between the thighs
    const du = (LEGS[0] + (LEGS[3] - LEGS[0]) * reach + LEGS[9] + (LEGS[12] - LEGS[9]) * reach) / 2, dv = (LEGS[2] + (LEGS[5] - LEGS[2]) * reach + LEGS[11] + (LEGS[14] - LEGS[11]) * reach) / 2, half = Math.abs(LEGS[4] - LEGS[13]) * 0.5 * reach + 1, z = (LEGS[4] + LEGS[13]) / 2;
    const nm = (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ ra, /** @type {number} */ fu, /** @type {number} */ fv) => { cell(u, z, v); const n = M.node(P[0], P[1], P[2], ra, w * 0.7); way(0, 1, 0); const ex = Dv[0], ey = Dv[1], ez = Dv[2]; way(fu, 0, fv); M.axes(n, ex, ey, ez, Dv[0], Dv[1], Dv[2]); if (mid < 0) mid = n; return n; };
    nm((LEGS[0] + LEGS[9]) / 2, (LEGS[2] + LEGS[11]) / 2, 0.06 * b, 0, 1); let e = nm(du - 0.02 * b, dv - sag, half, 0.4, 0.9); chain(mid, e, id, gr, 3, dim);
    if (reach >= 1 && y1 * b < dv - w) { const h = nm(du - 0.05 * b, y1 * b, half * 1.05, 1, 0); M.tube(e, h, id, gr, 3, dim + 1); }
    M.cover();
  };
  const FALL = new Int32Array(2), WORN = (1 << GR.hips) | (1 << GR.under) | (1 << GR.trunk) | (1 << GR.leg) | (1 << (GR.leg + 1)) | (1 << GR.over);
  /** the pipes of hanging cloth: lines from under the waist to the hem */
  const pipes = (/** @type {number} */ a, /** @type {number} */ e, /** @type {number} */ gr, /** @type {number} */ most) => {
    for (let k = 0; k < PIPES.length; k++) { const q = PIPES[k]; if (Math.abs(q[1]) > most) continue; TWO[0] = q[0]; TWO[1] = q[1]; TWO[2] = (q[0] + q[2]) / 2; TWO[3] = (q[1] + q[3]) * 0.5; TWO[4] = q[2]; TWO[5] = q[3]; crease(a, e, TWO, gr, q[4], q[5], q[6], 1, 0.3); }
  };
  const TWO = new Float64Array(6);

  function trunk() {
    const mode = pose.legs, sits = mode === 'sit' || mode === 'ride' || mode === 'kneel', legs = ids.legNear, id = ids.body, br = K.breath, tuck = o.tuck === true || bare || !!o.skirt || (!!o.over && D.hem > 0.42 * H);
    const hem = Math.max(D.hem, 1) / b, long = hem < 0.54 && !tuck, coat = hem < 0.4, open = o.open ?? 0, hi0 = open ? Math.cos(0.5 + 0.55 * open) : 1.5, hi1 = open ? Math.cos(0.08 + open) : 1.5;
    // the seat of the trousers, the shirt under what stands open, the top
    { let first = -1, last = -1; for (const r of HIPS) { last = slice(r[0] * b, r[3] * b, r[1] * b * bw, r[2] * b * wk, 0); if (first < 0) first = last; } chain(first, last, legs, GR.hips, 3, 0); }
    if (open) wrap(0.832, 0.5, -0.005 * b, ids.under ?? id, GR.under, 2.5);
    const low = tuck ? 0.584 : long ? (sits ? 0.5 : 0.56) : hem, n0 = wrap(0.835, low, open ? 0.007 * b : 0, id, GR.trunk, 2.5, -1.5, -1.5, hi0, hi1), n1 = LAST;
    // (what hangs from the waist hangs straight down while the back bows: the top runs on under it)
    const under = Math.min(0.1, 0.02 + 0.11 * Math.abs(BOW[0]));
    if (!sits && long) wrap(0.6, 0.56 - under, open ? 0.007 * b : 0, id, GR.trunk, 2.5, -1.5, -1.5, hi1, hi1);
    if (bust > 0) for (let e = -1; e < 2; e += 2) mound(0.7, 0.045, e * 0.056 * bw, 0.05, 0.036 + 0.026 * bust, 0.047, id, 0.03);
    if (bare) muscles(n0, n1); else if (o.folds !== 0) wrinkles(n0, n1, tuck);
    if (long && !sits) { const a = hang(0.58, hem, open ? 0.01 * b : 0.004 * b, coat ? 0.02 * b : 0.004 * b, id, GR.trunk, -1.5, -1.5, hi1, open ? Math.cos(0.1 + 1.15 * open) : 1.5), e = LAST; if (coat) pipes(a, e, GR.trunk, 3.2); } else if (coat) lap(Math.max(hem, 0.26), 0.012 * b, id, GR.trunk, hem < 0.3 ? 1 : 0.6);
    if (o.skirt) { const to = (o.skirtHem ?? 0.27) * H / b; if (sits) { lap(to, 0.014 * b, ids.skirt, GR.skirt, 1); for (let i = 0; i < 2; i++) pipes(FALL[i], FALL[i] + 3, GR.skirt, 1.7); } else { const a = hang(0.585, to, 0.005 * b, 0.035 * b, ids.skirt, GR.skirt), e = LAST; wrap(0.597, 0.565 - under, 0.008 * b, ids.skirt, GR.skirt, 2); pipes(a, e, GR.skirt, 3.2); } }
    if (o.belt || (tuck && !o.over)) { wrap(0.597, 0.57, 0.009 * b, ids.belt ?? (o.skirt ? ids.skirt : legs), GR.belt, 0); }
    if (o.collar) { wrap(0.848, 0.822, 0.006 * b, open && ids.under ? ids.under : id, GR.collar, 0); }
    if (o.buttons !== undefined && !open) buttons(n0, n1, low);
    if (o.tie) tie();
    if (o.over) apron(sits);
  }
  /** one or two columns of buttons down the front, and the edge they close */
  const buttons = (/** @type {number} */ a, /** @type {number} */ e, /** @type {number} */ low) => {
    const two = (o.buttonRows ?? 1) > 1, n = Math.max(3, Math.round((0.79 - low) / 0.062)), at = two ? 0.24 : 0.07;
    TWO[0] = 0.12; TWO[1] = two ? 0.5 : -0.06; TWO[2] = 0.5; TWO[3] = TWO[1]; TWO[4] = 0.98; TWO[5] = TWO[1]; crease(a, e, TWO, GR.trunk, -1, -1, 0, 1, 0);
    for (let k = 0; k < n; k++) for (let c = two ? -1 : 1; c < 2; c += 2) { M.surf(a, e, 0.2 + (0.72 * k) / (n - 1), c * at, SF); if (SF[3] > 0.12) M.mark(G.ox + rnd(SF[0]), Math.floor(SF[1]), ids.button, 0, GR.trunk, SF[2] + 2); }
  };
  /** a place on the trunk's skin at height y, `a` radians round from the front on side s → place k of PT */
  const skinAt = (/** @type {number} */ k, /** @type {number} */ y, /** @type {number} */ a, /** @type {number} */ s) => { girth(rows, y); spine(y * b, R3[2] + Math.cos(a) * (R3[1] + 1), s * Math.sin(a) * (R3[0] + 1)); cell(U[0], U[1], U[2] + K.breath); PT[k * 3] = P[0]; PT[k * 3 + 1] = P[1]; PT[k * 3 + 2] = P[2]; };
  /** a tie: a knot under the collar, wider toward its end */
  const tie = () => {
    const w = Math.max(2, Math.round(0.022 * b));
    skinAt(0, 0.818, 0, 1); skinAt(1, 0.7, 0, 1); skinAt(2, 0.61, 0, 1); PT[0] -= V[F] * (w >> 1); PT[3] -= V[F] * (w >> 1); PT[6] -= V[F] * (w >> 1); M.ribbon(PT, 3, ids.tie, 0, w, GR.arm, V[F]);
    skinAt(0, 0.7, 0, 1); skinAt(1, 0.615, 0, 1); PT[0] -= V[F] * ((w + 1) >> 1); PT[3] -= V[F] * ((w + 2) >> 1); M.ribbon(PT, 2, ids.tie, 0, w + 1, GR.arm, V[F]);
    skinAt(0, 0.8, 0, 1); skinAt(1, 0.615, 0, 1); PT[0] -= V[F] * (w >> 1); PT[3] -= V[F] * ((w + 2) >> 1); M.ribbon(PT, 2, ids.tie, L[0] * V[F] < 0 ? 1 : -1, 1, GR.arm, V[F]);
  };
  /** a soft bump on the trunk: height, forward and across on the standing body, its half widths across, deep and high */
  const mound = (/** @type {number} */ y, /** @type {number} */ u, /** @type {number} */ z, /** @type {number} */ ra, /** @type {number} */ rb, /** @type {number} */ rc, /** @type {number} */ id, /** @type {number} */ melt) => {
    const i = slice(y * b, u * b, ra * b, rb * b * wk, K.breath), tw = TWIST[0] * ease((y - 0.44) / 0.24); way(Math.sin(tw), Math.cos(tw), 0); N[i * NF] += Dv[0] * z * b; N[i * NF + 1] += Dv[1] * z * b; N[i * NF + 2] += Dv[2] * z * b;
    M.oval(i, rc * b, id, GR.trunk, melt * b);
  };
  /** a bare chest, belly and back */
  const muscles = (/** @type {number} */ a, /** @type {number} */ e) => {
    const id = ids.body, m = o.muscle ?? 0.5;
    if (!bust) for (let s = -1; s < 2; s += 2) mound(0.722, 0.052, s * 0.055 * bw, 0.056, 0.03 + 0.014 * m, 0.04, id, 0.022);
    for (let s = -1; s < 2; s += 2) mound(0.735, -0.045, s * 0.06 * bw, 0.05, 0.035, 0.055, id, 0.03);
    for (const q of BONES) crease(a, e, q, GR.trunk, -1, -1);
    crease(a, e, BREAST[0], GR.trunk, -2, -1); crease(a, e, BREAST[1], GR.trunk, -1, -1, 0, 1); crease(a, e, SPINE, GR.trunk, -1, -1, 0, 1);
    if (belly < 0.3) for (let k = 0; k < 4; k++) crease(a, e, BELLY[k], GR.trunk, -1, k > 1 ? 0 : -1, 0, k ? 3 : 1);
  };
  /** creases of a shirt: from the arm holes, and gathered over the waist */
  const wrinkles = (/** @type {number} */ a, /** @type {number} */ e, /** @type {boolean} */ tuck) => {
    for (let k = 0; k < SHIRT.length; k++) crease(a, e, SHIRT[k], GR.trunk, -1, -1, tuck && (k === 2 || k === 3) ? 1 : 0);
    if (tuck) for (const q of TUCKED) crease(a, e, q, GR.trunk, -1, -1);
  };
  /** the apron: a bib with its straps, a tie round the waist, a panel that hangs before the legs */
  const apron = (/** @type {boolean} */ sits) => {
    const id = ids.over, y0 = ((o.overSpan ? o.overSpan[0] : 0.62) * H) / b, y1 = ((o.overSpan ? o.overSpan[1] : (o.hem ?? 0.44) - 0.06) * H) / b, bib = y0 > 0.64;
    if (bib) {
      const n = wrap(y0, 0.585, 0.008 * b, id, GR.over, 2, 0.72, 0.1), m = LAST; crease(n, m, BIB, GR.over, -1, -1, 0, 3, 0.1);
      if (!sits) wrap(0.6, 0.565 - 0.11 * Math.min(0.8, Math.abs(BOW[0])), 0.008 * b, id, GR.over, 2, 0.1, 0.1);
      for (let s = -1; s < 2; s += 2) { for (let k = 0; k < STRAP.length; k++) skinAt(k, STRAP[k][0], STRAP[k][1], s); if (y0 < 0.8) skinAt(0, y0, 0.72, s); M.ribbon(PT, STRAP.length, id, -1, 2, GR.arm, V[F]); }
    }
    if (sits) lap(Math.max(y1, 0.2), 0.02 * b, id, GR.over, y1 < 0.32 ? 1 : 0.7); else { const a = hang(0.59, y1, 0.012 * b, 0.018 * b, id, GR.over, -0.05, 0.05), e = LAST; pipes(a, e, GR.over, 1.5); hemLine(a, e, GR.over); }
    wrap(0.598, 0.574, 0.015 * b, id, GR.belt, 0, -1.5, -1.5, 1.5, 1.5, 1);
  };
  /** a seam a little over the hem */
  const hemLine = (/** @type {number} */ a, /** @type {number} */ e, /** @type {number} */ gr) => crease(a, e, HEM, gr, -1, -1);
  /** a bag on the back, and its straps over the shoulders */
  const pack = () => {
    const id = ids.pack, w = b * bw, br = K.breath;
    const a = slice(0.765 * b, -0.105 * b, 0.075 * w, 0.04 * b, br); slice(0.7 * b, -0.125 * b, 0.096 * w, 0.058 * b, br); slice(0.6 * b, -0.125 * b, 0.1 * w, 0.06 * b, br); const e = slice(0.545 * b, -0.11 * b, 0.09 * w, 0.046 * b, br);
    chain(a, e, id, GR.pack, 1, 0); M.oval(a, 0.03 * b, id, GR.pack, 1); M.oval(e, 0.025 * b, id, GR.pack, 1);
    for (let n = a; n <= e; n++) N[n * NF + 11] = (n - a) / 3;
    crease(a, e, FLAP, GR.pack, -1, -1, 1);
    for (let s = -1; s < 2; s += 2) { for (let k = 0; k < PACK.length; k++) skinAt(k, PACK[k][0], PACK[k][1], s); M.ribbon(PT, PACK.length, id, 0, 2, GR.arm, V[F]); }
  };
  /** a hood: a roll of cloth on the shoulders, or drawn over the head */
  const hood = () => {
    const id = ids.hood;
    if (o.hood !== 'up') { const n = slice(0.815 * b, -0.035 * b, 0.09 * b, 0.062 * b, K.breath); M.oval(n, 0.034 * b, id, GR.hood, 0); return; }
    head.hood(id, GR.hood);
  };

  /** px hand i comes nearer than its joint: cloth that swings out at the hip hangs behind it, not through it */
  function lift(/** @type {number} */ i) {
    const h = (HA + i) * 3, e = (EL + i) * 3, dx = JN[h] - JN[e], dy = JN[h + 1] - JN[e + 1], dz = JN[h + 2] - JN[e + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    let up = 0;
    for (let k = 0; k < 3; k++) { const d = (k * 0.04 * b) / l, n = M.near(JN[h] + dx * d, JN[h + 1] + dy * d, WORN | (1 << GR.skirt)) - JN[h + 2] - dz * d; if (n > -0.02 * b && n < 0.075 * b && n + 0.02 * b > up) up = n + 0.02 * b; }
    return Math.min(up, 0.06 * b);
  }
  /** @param {any} fig @param {any} p @param {any} J @param {(layer: any) => void} add @param {{ A0: boolean, A1: boolean, mode: string, nod: number, breath: number, hu: number, hb: number }} q @param {any} eyes */
  function paint(fig, p, J, add, q, eyes) {
    G = fig.G; ids = fig.part; colors = fig.colors; pose = p; TWIST[0] = Math.round((p.twist ?? 0) * 0.13 * b) / (0.13 * b); BOW[0] = J.bow; K.breath = q.breath;
    const li = K.lit(), dr = K.drape; L[0] = li[0]; L[1] = li[1]; L[2] = li[2] === li[2] ? li[2] : o.light && o.light[2] !== undefined ? o.light[2] : 0.62; M.begin(G, L);
    for (let i = 0; i < 2; i++) {
      joint(SH + i, J.shU[i], Zs[i], J.shV[i]); joint(EL + i, J.elU[i], Zs[2 + i], J.elV[i]); joint(HA + i, J.handU[i], Zs[4 + i], J.handV[i]);
      const E = (EL + i) * 3, A = (HA + i) * 3, l = Math.sqrt((JN[A] - JN[E]) ** 2 + (JN[A + 1] - JN[E + 1]) ** 2 + (JN[A + 2] - JN[E + 2]) ** 2) || 1, g = Math.min(0.5, (0.05 * b) / l);
      for (let k = 0; k < 3; k++) JN[(WR + i) * 3 + k] = JN[A + k] + (JN[E + k] - JN[A + k]) * g;
      way(-0.9, (i ? -1 : 1) * 0.3, -0.35); pole(i, SH + i, EL + i, WR + i);
      const s = i ? -1 : 1, hz = s * 0.05 * b * wk + V[SHIFT];
      joint(HI + i, V[LEAN] * V[HV], hz, V[HV]);
      // the ankle goes with a foot that is turned: over the ball where the heel is up, back over the heel where the toes are
      const up = Math.abs(K.heel[i]) < 0.1 ? 0 : K.heel[i], cu = Math.cos(up), su = Math.sin(up), at = (up > 0 ? BALL : BACK) * b, du = at - at * cu + shoeH * su, dv = at * su + shoeH * cu - shoeH;
      const kn = K.knee(i, Math.round(J.footU[i] + du + p.dx), Math.round(Zs[6 + i]), Math.round(J.footV[i] + dv - p.dy)), Q9 = i * 9; joint(KN + i, kn[0], kn[1], kn[2]);
      LEGS[Q9 + 3] = kn[0]; LEGS[Q9 + 4] = kn[1]; LEGS[Q9 + 5] = kn[2]; LEGS[Q9] = V[LEAN] * V[HV]; LEGS[Q9 + 1] = hz; LEGS[Q9 + 2] = V[HV]; LEGS[Q9 + 6] = J.footU[i] + du; LEGS[Q9 + 7] = Zs[6 + i]; LEGS[Q9 + 8] = J.footV[i] + shoeH + dv;
      cell(J.footU[i], Zs[6 + i], J.footV[i]); const fx = rnd(P[0] + p.dx), fy = Math.round(P[1] + p.dy), A3 = (AN + i) * 3;
      // the shoe stands on whole px of the picture: the place asked for plus the root's own fraction, rounded once
      const Q = i * 5; FLAT[Q] = fx; FLAT[Q + 1] = fy; FLAT[Q + 2] = Math.round(P[2]); FLAT[Q + 3] = up; FLAT[Q + 4] = up > 0 && J.footV[i] < 0.6 ? 0 : up; K.foot[i * 2] = fx; K.foot[i * 2 + 1] = fy - 1 - G.oy;
      if (up) cell(J.footU[i] + du, Zs[6 + i], J.footV[i] + dv);
      JN[A3] = up ? rnd(P[0] + p.dx) : fx; JN[A3 + 1] = (up ? Math.round(P[1] + p.dy) : fy) - shoeH; JN[A3 + 2] = Math.round(P[2]);
      way(1, s * 0.12, 0.1); pole(2 + i, HI + i, KN + i, AN + i);
      K.hand[i * 2] = JN[A]; K.hand[i * 2 + 1] = JN[A + 1] - 1 - G.oy;
    }
    const far = V[C] > 0.72 ? 1 : 0, own = dr && dr.sleeve ? ids.drapeDim : 0;
    if (dr) dr.shape(G, p, J, Zs, q.breath);
    const U0 = dr ? dr.covered(J, p, 0) : 0, U1 = dr ? dr.covered(J, p, 1) : 0;     // arms that hang under the cloth: 1 where a bit of them can show, 2 nothing
    /** arm i with its hand; `back` 1 while it lies behind the body */
    const drawArm = (/** @type {number} */ i, /** @type {number} */ back, /** @type {boolean} */ open) => {
      if (dr && open && !back) dr.creased(J, Zs, i);
      arm(i, own || (i ? ids.armFar : ids.armNear), i ? ids.handFar : ids.handNear, i ? far : 0);
      hands.paint(i, JN, (EL + i) * 3, (WR + i) * 3, (HA + i) * 3, V, p, i ? (o.gloves ? ids.gloveFar : ids.handFar) : o.gloves ? ids.gloveNear : ids.handNear, HANDED + i * 8, 0, lift(i));
      if (dr && open) { dr.dress(J, Zs, i, back); M.over(HANDED + i * 8, -1e9); }
    };
    add('back');
    if (!q.A1 && !U1) drawArm(1, 1, true);
    if (!q.A0 && !U0) { drawArm(0, 1, true); add('front'); }
    if (dr) dr.inside();
    if (q.mode !== 'none') { leg(1, ids.legFar, ids.shinFar, ids.shoeFar, far); leg(0, ids.legNear, ids.shinNear, ids.shoeNear, 0); }
    trunk();
    if (ids.pack) pack();
    add('body');
    if (dr) { if (U1 === 1) drawArm(1, 1, false); if (U0 === 1) drawArm(0, 1, false); dr.outside(); }
    if (ids.hood && o.hood !== 'up') hood();
    head.paint(G, ids, V, p, q, spine, cell, U, P, eyes);
    if (ids.hood && o.hood === 'up') hood();
    if (dr && dr.hood) dr.hood(head.at[0], head.at[1], head.at[2]);
    add('head');
    if (q.A1 && !U1) drawArm(1, 0, true);
    if (q.A0 && !U0) drawArm(0, 0, true);
    if (q.A0 || U0) add('front');
    for (let i = 1; i >= 0; i--) if (!(i ? U1 : U0) && hands.round[i]) { const A = (HA + i) * 3; M.over(HANDED + i * 8, hands.grip[i], JN[A], JN[A + 1], hands.axis[i * 2], hands.axis[i * 2 + 1], 3.2); }
    TONE.side = V[F]; TONE.soft[ids.handNear] = 1; TONE.soft[ids.handFar] = 1; M.tone(TONE);
    if (lined) M.ring(V[F]);
  }
  const TONE = { K: new Float64Array(33 * 4), jump: Math.max(2, 0.03 * b), reach: Math.round(0.2 * H), isle: Math.round(clamp(H * 0.09, 6, 18)), form: !flat, side: 1, soft: new Uint8Array(33) };
  for (let i = 0; i < 33; i++) { TONE.K[i * 4] = 0.8; TONE.K[i * 4 + 1] = 0.97; TONE.K[i * 4 + 2] = 0.24; TONE.K[i * 4 + 3] = -0.2; }
  return { parts: partsInto, headParts, frontParts, paint, M, lit: o.tone === 'lit', facets: (/** @type {any} */ b2, /** @type {number} */ x, /** @type {number} */ y) => M.facets(b2, x, y, colors) };
}
