// @ts-check
// anim/biped-solid — two legs, true from every side: grown-up proportions on a skeleton that has width as well as depth. It is what onTwo() (../body/onTwo.js) draws unless
// told otherwise, laid out for 14 to 80 px; over that the same body is painted by biped-large.js, with a face, hands and cloth that creases. The row, the pose and
// the places are told in biped.js.
//
// A limb has a FORM, thick, thin and knob: whole px of flesh ahead of the bone and behind it, place by place (thigh, knee, calf, ankle; upper arm, elbow, wrist), that stay
// the same while it swings. The row's `form` { leg, arm, foot, ball, wide } takes the place of BIPED_FORM: rows [t, ahead, behind, half across], shares of the body, t 0 at
// the hip or the shoulder, 1 at the knee or the elbow, 2 at the ankle or the wrist: boots, plate, an old man's thin shanks. Left and right mirror each other to the px.
//
// A shoe has a heel and stands on whole px of the PICTURE: with the root's fraction in pose.dx and pose.dy a planted foot does not move while the body rides over it
// (path/stepping.js does this for a path; take() and step() of the body for a line).
//
// Without an outline none is drawn: the edge px keep the colour of what they belong to. tone 'flat': one tone for each part, folds and hems only, for figures the lamps of
// the scene model (../body/stamps.js), or seen as a dark mass. slant: px a thing moves down the picture for each px it comes nearer, 0 from the side, 0.5 from above at a
// slant: feet, knees and hands then lie where the floor has them. show: degrees the head looks out toward you in the side view (30): a face, under a hood too.
//
// Limits: 'kneel' and 'ride' are drawn for the side view and hold from the front and behind · below 14 px drawTiny reads better.

import { createDrape } from './biped-drape.js';
import { createLarge } from './biped-large.js';

const TAU = Math.PI * 2;
/** a colour at half its light @param {number} c */
const darker = (c) => ((c >> 1) & 0x7f7f7f);

/**
 * The body in shares of the height under the head / 0.825: rows of the trunk from the neck down (height, half width across, how far it
 * reaches ahead of the spine's line and behind it: chest, waist, seat), joints and bones.
 */
const fixed = (/** @type {number[][]} */ rows) => Object.freeze(rows.map((r) => Object.freeze(r)));
const TRUNK = fixed([[0.842, 0.034, 0.026, 0.034], [0.822, 0.074, 0.03, 0.05], [0.797, 0.112, 0.048, 0.068], [0.735, 0.12, 0.088, 0.078], [0.67, 0.11, 0.08, 0.066], [0.61, 0.09, 0.066, 0.048], [0.55, 0.098, 0.064, 0.062], [0.5, 0.106, 0.06, 0.084]]);
const SHOULDER = 0.783, SHOULDER_Z = 0.123, HIP = 0.487, HIP_Z = 0.05, UPPER = 0.168, FORE = 0.15, HAND = 0.03;
/**
 * The flesh of the limbs and the outline of a foot, shares of the body (the height under the head / 0.825). leg, arm: [t, ahead, behind, half across]
 * from the hip (0) by the knee (1) to the ankle (2), and as it hangs from the shoulder by the elbow to the wrist: thick, thin and knob. foot:
 * [ahead of the ankle, height over the sole] from the heel to the toe; ball: where it bends when the heel comes up.
 */
export const BIPED_FORM = Object.freeze({
  leg: fixed([[0, 0.054, 0.052, 0.047], [0.35, 0.056, 0.048, 0.048], [0.8, 0.042, 0.034, 0.04], [1, 0.05, 0.026, 0.038], [1.16, 0.034, 0.038, 0.037], [1.42, 0.027, 0.054, 0.042], [1.78, 0.026, 0.036, 0.032], [2, 0.028, 0.03, 0.03]]),
  arm: fixed([[0, 0.042, 0.044, 0.041], [0.35, 0.038, 0.04, 0.038], [0.8, 0.03, 0.034, 0.032], [1, 0.024, 0.046, 0.035], [1.2, 0.033, 0.035, 0.034], [1.5, 0.029, 0.031, 0.03], [1.85, 0.022, 0.024, 0.024], [2, 0.025, 0.026, 0.026]]),
  foot: fixed([[-0.042, 0.046], [-0.034, 0.056], [0.024, 0.07], [0.06, 0.05], [0.104, 0.03]]), ball: 0.06, wide: 0.046,
});
/** column k of a form at t @param {ReadonlyArray<ReadonlyArray<number>>} F @param {number} t @param {number} k */
const formAt = (F, t, k) => { let i = 0; while (i < F.length - 2 && t > F[i + 1][0]) i++; const a = F[i], e = F[i + 1], g = Math.min(1, Math.max(0, (t - a[0]) / (e[0] - a[0]))); return a[k] + (e[k] - a[k]) * g; };

/** over this height the body is painted by biped-large.js, on the same skeleton */
const SMALL = 80;

/** the sizes of the solid body @param {any} o a row with its colors @param {number} H */
export function solidSizes(o, H) {
  const hh = Math.max(3, Math.round((o.head ?? (H > SMALL ? 0.185 : 0.175)) * H)), b = (H - hh) / 0.825, bw = o.build ?? 1;
  const odd = (/** @type {number} */ v) => 2 * Math.floor(v / 2) + 1;
  // across: an odd number of px, so that it has a middle; from the side it is a little deeper
  const hw = H < 18 ? 3 : Math.max(5, odd(0.86 * hh)), hd = Math.max(hw - (H < 28 ? 1 : 0), Math.round(0.95 * hh));
  return { H, hh, hw, hd, b, bw, chin: H - hh, hem: (o.hem ?? 0.44) * H, sleeve: o.sleeve === 'short' ? 0.42 : typeof o.sleeve === 'number' ? o.sleeve : 1,
    hipV: HIP * b, shV: (H > SMALL ? 0.755 : SHOULDER) * b, la: (H > SMALL ? 0.174 : UPPER) * b, lf: (H > SMALL ? 0.174 : FORE) * b, slant: o.slant ?? 0 };
}

/** radians a heel goes up at pose.heel 1 */
const HEEL_UP = 0.95;
/** how far the heel of foot i is up in a walk, radians (below 0: the toes are up): it lands on the heel, stands, rolls over the ball, hangs and comes forward @param {any} W @param {number} i @param {number} half */
const rollOf = (W, i, half) => {
  if (W.planted[i]) { const s = Math.min(1, Math.max(0, 0.5 - W.u[i] / (2 * Math.max(1e-6, half)))); return s < 0.12 ? -0.3 * (1 - s / 0.12) : s < 0.56 ? 0 : 0.85 * Math.pow((s - 0.56) / 0.44, 1.4); }
  const w = W.swing[i]; return w < 0.55 ? 0.85 * (1 - w / 0.55) : w < 0.7 ? 0 : -(w - 0.7);
};
/** an angle in steps that move the end of an arm of `r` px by one px @param {number} a @param {number} r */
const inPx = (a, r) => Math.round(a * r) / r;

/**
 * The solid body. lay() puts the parts of one pose into the figure's grid.
 * @param {any} o a row with its colors (biped.js) @param {number} H
 */
export function createSolid(o, H) {
  const D = solidSizes(o, H), { hh, hw, hd, b, bw, chin, hipV, shV, la, lf } = D;
  // a line round the figure takes a px of every edge: its limbs are that much thicker
  const line = o.outline === undefined || o.outline === null ? 0 : 0.7;
  const w = (/** @type {number} */ k) => k * b, flat = o.tone === 'flat', least = (H >= 16 ? 2 : 1) + (line ? 1 : 0);
  const LEGF = o.form?.leg ?? BIPED_FORM.leg, ARMF = o.form?.arm ?? BIPED_FORM.arm, FOOTF = o.form?.foot ?? BIPED_FORM.foot, ballU = o.form?.ball ?? BIPED_FORM.ball, footTop = Math.max(...FOOTF.map((/** @type {ArrayLike<number>} */ q) => q[1]));
  // the foot: whole px behind the ankle's own px and ahead of it, and how high it stands over the sole at each of them
  const heelN = Math.max(H >= 20 ? 1 : 0, Math.round(-FOOTF[0][0] * b - 0.3 + line * 0.5)), toeN = Math.max(H >= 16 ? 2 : 1, Math.round(FOOTF[FOOTF.length - 1][0] * b - 0.3 + line * 0.5)), instep = Math.max(1, Math.round(footTop * b + line * 0.5)), FH = new Float64Array(heelN + toeN + 1);
  for (let e = -heelN; e <= toeN; e++) FH[e + heelN] = Math.max(1, Math.round((formAt(FOOTF, Math.min(FOOTF[FOOTF.length - 1][0], Math.max(FOOTF[0][0], e / b)), 1) / footTop) * instep));
  const shoeW = Math.max(2, Math.round(2 * (o.form?.wide ?? BIPED_FORM.wide) * b + line)), shoeH = Math.max(1, Math.round(0.056 * b + line * 0.5)), ballN = Math.min(toeN - 1, Math.max(0, Math.round(ballU * b)));
  const ankle = shoeH + 0.2, leg = (hipV - ankle) * 0.505, handW = Math.max(1, Math.round(0.054 * b + line)), handH = Math.max(1, Math.round(0.066 * b + line));
  const hairLen = (o.hairLen ?? 0) * H, brim = o.brim ?? 1, show = ((o.show ?? 30) * Math.PI) / 180;
  // numbers that live between the calls (typed: a double in a closure variable is a heap number at every write)
  // C turn width, S front, F facing, BC BS bend, HV hip height now, DROP, LEAN, SHIFT
  const V = new Float64Array(13), C = 0, S = 1, F = 2, BC = 3, BS = 4, HV = 5, DROP = 6, LEAN = 7, SHIFT = 8, HY = 9, HOOD = 10, HOODX = 11, HOODW = 12;
  const P3 = new Float64Array(3), XY = new Float64Array(2), US = new Float64Array(24), VS = new Float64Array(24);
  const HOLD = new Float64Array(4), FIST = new Uint8Array(2);   // where the hands were drawn, and how
  const HAND_PX = new Float64Array(4), FOOT_PX = new Float64Array(4), Zs = new Float64Array(12);   // shoulder, elbow, hand, foot z; near then far
  /** @type {any} */ let G = null;
  let ids = /** @type {any} */ (null);

  /** the figure's parts, back to front @param {Record<string, any>} parts @param {any} t { flat: true } or nothing */
  const partsInto = (parts, t) => {
    if (drape) { const d = o.drape, q = d.inside ?? d.ramp[0]; parts.lining = { ramp: typeof q === 'number' ? [d.inside === undefined ? darker(q) : q, q] : q, base: 0, flat: true, cells: drape.steps }; }
    const top = o.top, legs = o.legs ?? top, shoes = o.shoes ?? legs, far = flat ? 1 : 2;
    parts.armFar = { ramp: top, dim: far, ...t }; parts.handFar = { ramp: o.skin, dim: 1, ...t };
    parts.armMid = { ramp: top, ...t }; parts.handMid = { ramp: o.skin, ...t };
    parts.legFar = { ramp: legs, dim: far, ...t }; parts.shoeFar = { ramp: shoes, dim: o.shoes ? 1 : 2, ...t };
    parts.legNear = { ramp: legs, ...t }; parts.shoeNear = { ramp: shoes, dim: o.shoes ? 0 : 1, ...t };
    if (o.skirt) parts.skirt = { ramp: o.skirt, pattern: (/** @type {number} */ _u, /** @type {number} */ v) => (v < (o.skirtHem ?? 0.27) * H + 1 ? -1 : 0), ...t };
    parts.body = { ramp: top, pattern: folds, ...t };
    if (flat) parts.crease = { ramp: top, dim: 1, flat: true };
    if (o.over) parts.over = { ramp: o.over, ...t };
    if (drape) {
      const ramp = o.drape.ramp, soft = { ramp, flat: true, base: ramp.length < 5 ? ramp.length >> 1 : 2, cells: drape.steps };
      parts.drape = soft; parts.drapeDim = { ...soft, dim: 1 }; if (o.drape.trim !== undefined) parts.trim = { ramp: [o.drape.trim], flat: true };
    }
    if (o.hood) parts.hood = { ramp: top, pattern: cowl, ...t };
    if (o.pack) parts.pack = { ramp: o.pack, pattern: packed, ...t };
  };
  const nFolds = H < 34 ? 0 : Math.min(4, o.folds ?? 2), PU = new Float64Array(2);
  /** steps on the cloth of the top: the hem, a belt, short creases that rise from the waist. (u, v) as the figure hands them */
  const folds = (/** @type {number} */ u, /** @type {number} */ v) => {
    const x = u * Math.max(0.7, V[C]) - V[LEAN] * v * V[C], dv = v - V[HV], c = V[BC], s = V[BS] * V[C];
    PU[0] = x * c - dv * s; PU[1] = x * s + dv * c + V[HV] - V[DROP];
    const a = PU[0] * 0.12 / Math.sqrt((0.12 * V[S]) ** 2 + (0.09 * V[C]) ** 2), y = PU[1];
    if (y < D.hem + 1 && D.hem < 0.6 * H) return -1;
    if (o.belt && Math.abs(y - 0.56 * b) < 0.025 * H) return -2;
    for (let k = 0; k < nFolds; k++) {
      const q = FOLDS[k], t = (y - q[1] * b) / ((q[3] - q[1]) * b);
      if (t >= 0 && t <= 1 && Math.abs(a - (q[0] + (q[2] - q[0]) * t) * b) < q[4]) return -1;
    }
    return 0;
  };
  /** a hood on the shoulders: from behind its shade hangs in a curve, in front it is the notch under the chin */
  const cowl = (/** @type {number} */ u, /** @type {number} */ v) => {
    if (o.hood === 'up') return 0;
    const d = Math.abs(u * Math.max(0.7, V[C]) - V[HOODX]) / V[HOODW], row = v - V[HOOD];
    if (V[S] > 0.4) return d < 0.3 && row < 0 ? -1 : 0;
    if (V[S] < -0.4 && d > 0.55) return row >= 0 && row < 1 && d < 0.95 ? -1 : 0;
    return row < 0 ? -1 : 0;
  };
  const packed = (/** @type {number} */ _u, /** @type {number} */ v) => (Math.abs(v - V[DROP] - 0.7 * b) < 0.6 || v - V[DROP] < 0.55 * b + 1 ? -1 : 0);

  /** px to the right (for a figure that faces right) and px up of a place in the body → XY */
  const project = (/** @type {number} */ u, /** @type {number} */ z, /** @type {number} */ v) => {
    XY[0] = u * V[C] - z * V[S]; XY[1] = v - D.slant * (u * V[S] + z * V[C]);
    return XY;
  };
  /** how near the viewer a place is */
  const near = (/** @type {number} */ u, /** @type {number} */ z) => u * V[S] + z * V[C];
  /** a place on the upright body → where the bend, the drop and the lean put it (u, v into P3; across it only shifts) */
  const bent = (/** @type {number} */ u, /** @type {number} */ v) => {
    const dv = v + V[DROP] - V[HV];
    P3[0] = u * V[BC] + dv * V[BS]; P3[2] = -u * V[BS] + dv * V[BC] + V[HV];
    P3[0] += V[LEAN] * P3[2];
    return P3;
  };
  /** at the height TR[0] of the upright body: half width across, half depth and how far forward the trunk is → TR */
  const TR = new Float64Array(3);
  const trunkAt = () => {
    const y = TR[0] / b; let k = 0; while (k < TRUNK.length - 2 && y < TRUNK[k + 1][0]) k++;
    const a = TRUNK[k], e = TRUNK[k + 1], t = Math.max(0, Math.min(1, (a[0] - y) / (a[0] - e[0])));
    const p = a[2] + (e[2] - a[2]) * t, q = a[3] + (e[3] - a[3]) * t;
    TR[0] = (a[1] + (e[1] - a[1]) * t) * b * bw; TR[1] = (p + q) * 0.5 * b; TR[2] = (p - q) * 0.5 * b;
    return TR;
  };
  /** one px: i to the right, j up from the ground row */
  const put = (/** @type {number} */ i, /** @type {number} */ j, /** @type {number} */ id) => { G.put(G.ox + V[F] * i, G.oy - j, id); };
  const has = (/** @type {number} */ i, /** @type {number} */ j) => { const x = G.ox + V[F] * i, y = G.oy - j; return x < 0 || y < 0 || x >= G.w || y >= G.h ? 0 : G.part[y * G.w + x]; };

  /**
   * A bar from (x0, y0) to (x1, y1), as wide in every row (or in every column where it lies flat) as w0 … w1 say. `side` −1
   * rounds the other way, so a pair is mirror-true. `over` > 0: only px of that part are painted, one px wider on the inner (lower) side.
   * `round` 1: the top row lacks its outer px (a shoulder).
   */
  const bar = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ w0, /** @type {number} */ w1, /** @type {number} */ id, side = 1, over = 0, round = 0) => {
    const dx = x1 - x0, dy = y1 - y0, ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy, len = Math.sqrt(dx * dx + dy * dy);
    const up = ay >= ax * 0.9, k = 1 + ((up ? len / Math.max(ay, 1e-6) : len / Math.max(ax, 1e-6)) - 1) * 0.6, more = over ? 1 : 0;
    if (up) {
      const a = Math.round(Math.min(y0, y1) - 0.5), e = Math.round(Math.max(y0, y1) - 0.5), still = ay > 3 && ax < ay * 0.35;
      for (let j = a; j <= e; j++) {
        const t = ay > 0.01 ? Math.min(1, Math.max(0, (j + 0.5 - y0) / dy)) : 0, W = Math.max(1, Math.round((w0 + (w1 - w0) * t) * (len > 0.5 ? k : 1)));
        // (an end row stands where its neighbour does: a step of one px in the last row reads as a stub)
        const lo = Math.round(side * (x0 + dx * (still ? Math.max(1.5 / ay, Math.min(1 - 1.5 / ay, t)) : t)) - (W - 1) / 2), cut = round && j === e && W > 1 ? round : 0;
        for (let i = lo - more; i < lo + W - cut; i++) if (!over || has(side * i, j) === over) put(side * i, j, id);
      }
    } else {
      const a = Math.round(Math.min(x0, x1)), e = Math.round(Math.max(x0, x1));
      for (let i = a; i <= e; i++) {
        const t = Math.min(1, Math.max(0, (i - x0) / dx)), W = Math.max(1, Math.round((w0 + (w1 - w0) * t) * k));
        const lo = Math.round(y0 + dy * t - 0.5 - (W - 1) / 2);
        for (let j = lo - more; j < lo + W; j++) if (!over || has(i, j) === over) put(i, j, id);
      }
    }
  };
  const CA = new Int32Array(24), CB = new Int32Array(24);
  /** px a limb has ahead of its bone's own px and behind it at row k of form F, into CA[k], CB[k]. c, s: how much of its depth and of its width the picture shows @param {ReadonlyArray<ReadonlyArray<number>>} F @param {number} k @param {number} c @param {number} s @param {number} min */
  const cells = (F, k, c, s, min) => {
    const r = F[k], m = b * (r[0] < 1 ? 1 + (Math.sqrt(bw) - 1) * (1 - r[0]) : 1), y = r[3] * m * s, p = Math.sqrt((r[1] * m * c) ** 2 + y * y), q = Math.sqrt((r[2] * m * c) ** 2 + y * y), n = Math.max(min, Math.round(p + q + line)), g = Math.min(n - 1, Math.max(0, Math.round((q - p + n - 1) / 2 + 0.2)));      // (a tie falls behind: a calf, not a wobble)
    CA[k] = n - 1 - g; CB[k] = g;
  };
  /**
   * A bone of a limb with its flesh, between places t0 and t1 of form F (the whole bone runs from t = j to j + 1): so many whole px ahead of it and
   * so many behind, row by row, column by column where it lies flat, so its edges are clean and it keeps its width while it swings. `side` −1
   * rounds the other way, so a pair is mirror-true. `round` 1: the top row lacks its outer px (a shoulder).
   */
  const flesh = (/** @type {ReadonlyArray<ReadonlyArray<number>>} */ F, /** @type {number} */ j, /** @type {number} */ xa, /** @type {number} */ y0, /** @type {number} */ xb, /** @type {number} */ y1, /** @type {number} */ t0, /** @type {number} */ t1, /** @type {number} */ id, /** @type {number} */ min, side = 1, round = 0) => {
    const x0 = side * xa, x1 = side * xb, dx = x1 - x0, dy = y1 - y0, ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy, len = Math.sqrt(dx * dx + dy * dy), tall = ay >= ax * 0.9, main = Math.max(tall ? ay : ax, 1e-6), k = len > 0.5 ? 1 + (len / main - 1) * 0.6 : 1;
    const c = (tall ? V[C] : 1) * k, s = tall ? (V[S] < 0 ? -V[S] : V[S]) * k : 0, g0 = t0 - j, g1 = t1 - j, lo_ = (tall ? y0 : x0), run = tall ? dy : dx, p0 = lo_ + run * g0, p1 = lo_ + run * g1;
    for (let n = 0; n < F.length; n++) cells(F, n, c, s, min);
    // ahead of a bone that hangs is right of it, of one that lies toward the right over it. Seen from the front both sides are alike: laid round the middle
    const ahead = tall ? (dy <= 0) === (side > 0) : dx >= 0, even = tall && V[C] < 0.15;
    const half = tall ? 0.5 : 0, a = Math.round(Math.min(p0, p1) - half), e = Math.round(Math.max(p0, p1) - half), still = tall && ay > 3 && ax < ay * 0.35;
    let pl = 0, ph = 0;
    for (let i = a; i <= e; i++) {
      const g = main > 0.01 ? Math.min(g1, Math.max(g0, (i + half - lo_) / run)) : g0, t = j + g;
      let q = 0; while (q < F.length - 2 && t > F[q + 1][0]) q++;
      const h = Math.min(1, Math.max(0, (t - F[q][0]) / (F[q + 1][0] - F[q][0]))), up = Math.round(CA[q] + (CA[q + 1] - CA[q]) * h), dn = Math.round(CB[q] + (CB[q + 1] - CB[q]) * h), n = up + dn + 1, cut = round && i === e && n > 1 ? 1 : 0;
      const at = tall ? x0 + dx * (still ? Math.max(1.5 / ay, Math.min(1 - 1.5 / ay, g)) : g) : y0 + dy * g - 0.5, L0 = even ? Math.round(at - (n - 1) / 2) : Math.round(at) - (ahead ? dn : up);
      // (at 45 degrees a row and the next may miss each other by a px: it reaches back to it)
      const lo = i > a && L0 > ph + 1 ? ph + 1 : L0, hi = i > a && L0 + n - cut < pl ? pl - 1 : L0 + n - cut - 1; pl = lo; ph = hi;
      for (let u = lo; u <= hi; u++) if (tall) put(side * u, i, id); else put(side * i, u, id);
    }
  };
  /** a bone is drawn column by column @param {number} dx @param {number} dy */
  const lies = (dx, dy) => (dy < 0 ? -dy : dy) < (dx < 0 ? -dx : dx) * 0.9;
  /** the joint between two bones that meet at an angle: a block of whole px that closes the corner, set off toward (nx, ny) by what the form has there @param {ReadonlyArray<ReadonlyArray<number>>} F */
  const joint = (F, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ nx, /** @type {number} */ ny, /** @type {number} */ id, /** @type {number} */ min, side = 1) => {
    let k = 0; while (k < F.length - 1 && F[k][0] < 1) k++;
    cells(F, k, 1, 0, min); const n = CA[k] + CB[k] + 1, off = (CA[k] - CB[k]) / 2;
    block(x + nx * off, y + ny * off, n, n, id, side);
  };
  /** a block of W × H px round (x, y), its corners cut from 4 px on */
  const block = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ W, /** @type {number} */ T, /** @type {number} */ id, side = 1) => {
    const lo = Math.round(side * x - (W - 1) / 2), j0 = Math.round(y - 0.5 - (T - 1) / 2), cut = W > 2 && T > 2 && W + T > 6 ? 1 : 0;
    for (let j = 0; j < T; j++) for (let i = 0; i < W; i++) if (!cut || (i > 0 && i < W - 1) || (j > 0 && j < T - 1)) put(side * (lo + i), j0 + j, id);
  };

  /** the bones of a limb: joint between (u0, z0, v0) and (u1, z1, v1), bent toward the pole; the end stays where it is asked for → P3 */
  const jointOf = (/** @type {number} */ u0, /** @type {number} */ z0, /** @type {number} */ v0, /** @type {number} */ u1, /** @type {number} */ z1, /** @type {number} */ v1,
    /** @type {number} */ l1, /** @type {number} */ l2, /** @type {number} */ pu, /** @type {number} */ pz, /** @type {number} */ pv) => {
    const du = u1 - u0, dz = z1 - z0, dv = v1 - v0, d = Math.max(1e-6, Math.sqrt(du * du + dz * dz + dv * dv)), nu = du / d, nz = dz / d, nv = dv / d;
    const a = d >= l1 + l2 ? (d * l1) / (l1 + l2) : Math.min(d, Math.max(0, (d * d + l1 * l1 - l2 * l2) / (2 * d))), h = d >= l1 + l2 ? 0 : Math.sqrt(Math.max(0, l1 * l1 - a * a)) * Math.min(1, (1 - d / (l1 + l2)) * 20);     // (a limb with next to no slack is straight: 2 % of it would put the knee a px or two out)
    const q = pu * nu + pz * nz + pv * nv, ku = pu - q * nu, kz = pz - q * nz, kv = pv - q * nv, k = h / Math.max(1e-6, Math.sqrt(ku * ku + kz * kz + kv * kv));
    P3[0] = u0 + nu * a + ku * k; P3[1] = z0 + nz * a + kz * k; P3[2] = v0 + nv * a + kv * k;
    return P3;
  };

  /** where the knee of a leg is → P3 @param {any} J @param {number} i */
  const knee = (J, i) => kneeTo(i, J.footU[i], Zs[6 + i], J.footV[i]);
  /** the same for a foot at (forward, across, up) */
  const kneeTo = (/** @type {number} */ i, /** @type {number} */ fu, /** @type {number} */ fz, /** @type {number} */ fv) => { const s = i ? -1 : 1; return jointOf(V[LEAN] * V[HV], s * w(HIP_Z) * Math.sqrt(bw) + V[SHIFT], V[HV], fu, fz, fv + ankle, leg, leg, 1, s * 0.12, 0.1); };

  /** where the hand of arm i is and how it lies → HOLD, FIST, HAND_PX @param {any} J @param {number} i */
  const palm = (J, i) => {
    project(J.elU[i], Zs[2 + i], J.elV[i]); const x1 = XY[0], y1 = XY[1]; project(J.handU[i], Zs[4 + i], J.handV[i]);
    const dx = XY[0] - x1, dy = XY[1] - y1, len = Math.max(0.01, Math.sqrt(dx * dx + dy * dy)), hx = XY[0] + (dx / len) * w(HAND) * 0.6, hy = XY[1] + (dy / len) * w(HAND);
    HOLD[i * 2] = hx; HOLD[i * 2 + 1] = hy; FIST[i] = ((dx < 0 ? -dx : dx) > (dy < 0 ? -dy : dy) ? 1 : 0) | ((V[S] > 0.9 || V[S] < -0.9) && (i === 0) !== (V[S] < 0) ? 2 : 0);
    HAND_PX[i * 2] = V[F] * Math.round(hx); HAND_PX[i * 2 + 1] = -Math.round(hy - 0.5);
  };
  /** the hand of arm i, where palm() put it: once more over a sleeve that was laid on it @param {number} i @param {number} bare */
  const fist = (i, bare) => { const q = FIST[i] & 1; block(HOLD[i * 2], HOLD[i * 2 + 1], q ? handH : handW, q ? handW : handH, bare, FIST[i] & 2 ? -1 : 1); };

  /** @param {number} i 0 near, 1 far: the arm from J, in front of the trunk or behind it */
  const arm = (/** @type {any} */ J, /** @type {number} */ i, /** @type {number} */ cloth, /** @type {number} */ bare, /** @type {boolean} */ front) => {
    const side = V[S] > 0.9 || V[S] < -0.9 ? (i === 0) === (V[S] < 0) ? 1 : -1 : 1;
    project(J.chestU, 0, J.chestV); const cx = XY[0];
    project(J.shU[i], Zs[i], J.shV[i]); let x0 = XY[0], y0 = XY[1];
    project(J.elU[i], Zs[2 + i], J.elV[i]); const x1 = XY[0], y1 = XY[1];
    // an arm held out to the side is cut square at its shoulder, a column outside the trunk in some strides: it starts a px further in
    if (H >= 40 && (x0 - cx) * (x1 - x0) > 0 && Math.abs(x1 - x0) > 3 * Math.abs(y1 - y0)) x0 += x1 > x0 ? -1 : 1;
    // an arm that crosses over behind the trunk comes out from under it: the end of its shoulder must not show on the other side
    if (!front && (x1 - x0) * (cx - x0) > 0 && Math.abs(x1 - x0) > 0.4 * Math.abs(y1 - y0)) { x0 += (x1 - x0) * 0.25; y0 += (y1 - y0) * 0.25; }
    else if (V[C] < 0.8 && Math.abs(x1 - x0) > Math.abs(y1 - y0)) x0 += (cx - x0) * 0.25;       // (one held out to the side begins in the trunk, not beside it)
    project(J.handU[i], Zs[4 + i], J.handV[i]); const x2 = XY[0], y2 = XY[1];
    const a = Math.max(least, w(0.076) * Math.sqrt(bw) + line), sl = D.sleeve * 2, thin = Math.max(1, least - 1);
    const round = y0 > y1 && (V[S] > 0.6 || V[S] < -0.6) && a >= 1.5 ? 1 : 0;
    const ux = x1 - x0, uy = y1 - y0, dx = x2 - x1, dy = y2 - y1, len = Math.max(0.01, Math.sqrt(dx * dx + dy * dy)), l0 = Math.max(0.01, Math.hypot(ux, uy));
    if (front && flat && ids.crease) {                        // the arm's own shade on the trunk
      const m = Math.max(least, w(0.066) + line); bar(x0, y0, x1, y1, a, m, ids.crease, side, ids.body); bar(x1, y1, x2, y2, m, Math.max(thin, w(0.05) + line), ids.crease, side, ids.body);
    }
    // the elbow lies on the side the forearm turns away from
    const cross = (ux * dy - uy * dx) / (len * l0), bent = Math.abs(cross) > 0.35, nx = ux / l0 - dx / len, ny = uy / l0 - dy / len, nl = Math.max(0.01, Math.hypot(nx, ny)), up = sl < 1 ? bare : cloth;
    flesh(ARMF, 1, x1, y1, x2, y2, Math.max(1, sl - 0.1), 2, bare, thin, side);
    if (sl < 1) flesh(ARMF, 0, x0, y0, x1, y1, Math.max(0, sl - 0.1), 1, bare, least, side, sl > 0 ? 0 : round);     // (from under the sleeve on: at the shoulder it would show at the edge)
    if (sl > 0) flesh(ARMF, 0, x0, y0, x1, y1, 0, Math.min(1, sl), cloth, least, side, round);
    if (bent) joint(ARMF, x1, y1, -nx / nl, -ny / nl, up, least, side);
    if (sl > 1) flesh(ARMF, 1, x1, y1, x2, y2, 1, Math.min(2, sl), cloth, thin, side);
    palm(J, i); fist(i, bare);
  };

  /** @param {number} i 0 near, 1 far */
  const legOf = (/** @type {any} */ J, /** @type {any} */ p, /** @type {number} */ i, /** @type {number} */ cloth, /** @type {number} */ shoe) => {
    const s = i ? -1 : 1, side = V[S] > 0.9 || V[S] < -0.9 ? (i === 0) === (V[S] < 0) ? 1 : -1 : 1;
    const fu = J.footU[i], fz = Zs[6 + i], fv = J.footV[i], hu = V[LEAN] * V[HV], hz = s * w(HIP_Z) * Math.sqrt(bw) + V[SHIFT];
    // the shoe stands on whole px of the picture: the place asked for plus the root's own fraction, rounded once
    project(fu, fz, fv);
    const px = Math.round(XY[0] + V[F] * p.dx), py = Math.round(XY[1] - p.dy);
    FOOT_PX[i * 2] = V[F] * px; FOOT_PX[i * 2 + 1] = -py;
    // with the heel up the ankle rides over the ball of the foot, which keeps its place
    const up = HEEL[i], cp = Math.cos(up), sp = Math.sin(up), ab = ballU * b, au = up > 0 ? fu + ab - ab * cp + ankle * sp * 0.6 : fu, av = up > 0 ? fv + ab * sp + ankle * cp : fv + ankle;
    jointOf(hu, hz, V[HV], au, fz, av, leg, leg, 1, s * 0.12, 0.1);
    const ku = P3[0], kz = P3[1], kv = P3[2];
    project(hu, hz, V[HV]); const x0 = XY[0], y0 = XY[1];
    project(ku, kz, kv); const x1 = XY[0], y1 = XY[1];
    const x2 = px + (au - fu) * V[C], y2 = py + av - fv;
    flesh(LEGF, 0, x0, y0, x1, y1, 0, 1, cloth, least, side);
    const ux = x1 - x0, uy = y1 - y0, dx = x2 - x1, dy = y2 - y1, l0 = Math.max(0.01, Math.hypot(ux, uy)), l1 = Math.max(0.01, Math.hypot(dx, dy));
    if (V[S] > 0.3 && ku - hu > 0.1 * b) { const a = Math.max(least, w(0.094) * Math.sqrt(bw) + line); block(x1, y1 - 0.3, Math.round(a * 1.12), Math.round(a), cloth, side); }   // a knee that points at the viewer: the end of the thigh
    if (Math.abs(ux * dy - uy * dx) > 0.2 * l0 * l1 || lies(ux, uy) !== lies(dx, dy)) { const nx = ux / l0 - dx / l1, ny = uy / l0 - dy / l1, nl = Math.max(0.01, Math.hypot(nx, ny)); joint(LEGF, x1, y1, nx / nl, ny / nl, cloth, least, side); }
    if (up > 0.12) bar(px + ballU * b * V[C], py + 0.5, x2, y2, Math.max(1, w(0.04)), Math.max(1, w(0.05)), shoe, side);       // (the instep, from the ball that stands to the ankle over it)
    flesh(LEGF, 1, x1, y1, x2, y2, 1, 2, cloth, least, side);
    sole(px, py, up, p.toe, i, s, side, shoe, fv);
  };
  /** how far each heel is up, radians (near, far): the walk's own roll of the foot, or what the pose says */
  const HEEL = new Float64Array(2);

  /**
   * A shoe on whole px: heel behind the ankle, instep, toes; the part behind the ball goes up with the heel, the toes stay on the ground they
   * stand on. From in front and behind a wedge, wider than the leg. @param {number} px @param {number} py the ankle's column, the sole's row
   */
  function sole(px, py, /** @type {number} */ up, /** @type {number} */ toe, /** @type {number} */ i, /** @type {number} */ s, /** @type {number} */ side, /** @type {number} */ id, /** @type {number} */ fv) {
    const c = V[C], hang = Math.round(toe * shoeH);
    if (c <= 0.5) {
      const W = Math.max(least, Math.round(Math.sqrt((heelN + toeN + 1) ** 2 * c * c + shoeW * shoeW * V[S] * V[S]))), mid = px + (toeN - heelN) * 0.5 * c + (V[S] < 0 ? s : -s) * 0.012 * b, lo = Math.round(side * mid - (W - 1) / 2), T = shoeH + Math.round(ballU * b * Math.sin(Math.max(0, up)) * (V[S] < 0 ? 0.8 : 0.3)), cut = W > 2 && T > 1 ? 1 : 0;
      for (let j = 0; j < T; j++) for (let q = 0; q < W - (j === T - 1 ? cut : 0); q++) put(side * (lo + q), py + j - (hang && q > W * 0.5 ? hang : 0), id);
      return;
    }
    const cp = Math.cos(up), sp = Math.sin(up), ball = ballN + 0.5, free = fv > 0.6, far = (V[S] < 0 ? -V[S] : V[S]) * shoeW * 0.15;
    // seen half from the front it is shorter by the view and longer by its width
    const e0 = -Math.round(heelN * c + far), e1 = Math.round(toeN * c + far), kb = (heelN + toeN) / Math.max(1, e1 - e0);
    if (up < 0.12 && up > -0.12) {
      for (let e = e0; e <= e1; e++) { const f = (e - e0) * kb - heelN, T = FH[Math.min(heelN + toeN, Math.max(0, Math.round(f) + heelN))]; for (let j = 0; j < T; j++) put(px + e, py + j - (hang && f > (toeN - heelN) * 0.5 ? hang : 0), id); }
      return;
    }
    // turned: the heel up about the ball, the toes flat while they stand; the toes up about the heel
    const pivot = up > 0 ? ball * c : e0, r = heelN + toeN + instep + 1;
    for (let j = -r; j <= r; j++) for (let e = e0 - r; e <= e1 + r; e++) {
      const x = e - pivot, y = j + 0.5;
      let u = x * cp - y * sp, h = x * sp + y * cp;                                     // back into the flat foot
      if (up > 0 && !free && x > 0) { u = x; h = y; }
      const f = Math.round((u + pivot - e0) * kb - heelN);
      if (f < -heelN || f > toeN || h < 0 || h >= FH[f + heelN] || (up > 0 && u > 0.5 && !free && x <= 0)) continue;
      put(px + e, py + j, id);
    }
  }

  /** what of the head a px shows: 1 skin, 2 hair, 3 hat; (nx, ny) −1..1 across and up the head, hy its turn, nod */
  const headAt = (/** @type {number} */ nx, /** @type {number} */ ny, /** @type {number} */ nod) => {
    const nd = Math.sqrt(Math.max(0, 1 - Math.min(1, nx * nx + ny * ny))), c = Math.cos(V[HY]), s = Math.sin(V[HY]);
    // the head's own axes: d forward, e across, h up; a floor seen from above shows more of the crown
    const tip = D.slant * 0.45, t = nd * (1 - tip * tip * 0.5) - ny * tip, up = ny * (1 - tip * tip * 0.5) + nd * tip;
    const d0 = nx * c + t * s, h = up + nod * d0, d = d0 - nod * up, e = -nx * s + t * c, ae = e < 0 ? -e : e;
    const line = 0.52 - 0.5 * ae * ae;                          // the hair line, lower at the temples
    if (ids.hat && (h > 0.2 - 0.1 * d)) return 3;
    if (o.hood === 'up') return d > 0.42 - 0.12 * h && h < 0.6 ? 1 : 4;
    if (!ids.hair) return 1;
    if (hairLen > 0 ? d > 0.32 && h < line : d > (h > -0.25 ? 0.26 : 0.02) && h < line) return 1;
    if (hairLen <= 0 && h < -0.62 && d > -1.2) return 1;        // the nape under short hair
    if (hairLen <= 0 && hh >= 8 && ae > 0.8 && d > -0.22 && d < 0.24 && h > -0.3 && h < 0.12) return 1;   // an ear
    return 2;
  };

  /** the head round (cx, cy), px of the picture; hair that falls is drawn before or after the trunk by lay() */
  const head = (/** @type {number} */ cx, /** @type {number} */ base, /** @type {number} */ nod) => {
    const ch = Math.cos(V[HY]), sh = Math.sin(V[HY]);
    const W = Math.round(Math.sqrt(hd * hd * ch * ch + hw * hw * sh * sh)), rx = W / 2, ry = hh / 2, lo = ch < 0 ? 1 - W - Math.round(-cx - (W - 1) / 2) : Math.round(cx - (W - 1) / 2), mid = lo + (W - 1) / 2;
    for (let j = 0; j < hh; j++) {
      const ny = (j + 0.5 - ry) / ry, ay = ny < 0 ? -ny : ny, room = rx * Math.pow(Math.max(0, 1 - Math.pow(ay, 2.5)), 0.4);
      for (let i = lo; i < lo + W; i++) {
        const q = i - mid, aq = q < 0 ? -q : q;
        if (aq > room + 0.02) continue;
        const k = headAt(q / (rx - 0.2), ny * 0.96, nod);
        put(i, base + j, k === 1 ? ids.face ?? ids.head : k === 2 ? ids.hair : k === 3 ? ids.hat : ids.hood);
      }
    }
    if (ids.hat && brim !== 0) {
      const y = base + Math.round(hh * 0.56), fw = brim < 0 ? 1 : 0;
      for (let k = 1; k <= Math.abs(brim); k++) { if (ch > 0.35 || fw) put(lo + W - 1 + k, y, ids.hat); if (fw) put(lo - k, y, ids.hat); }
      if (sh > 0.35) for (let i = lo; i < lo + W; i++) put(i, y - 1, ids.hat);
    }
    if (hh >= 4 && ch > 0.8 && !ids.hood) put(lo + W, base + Math.round(hh * 0.36), ids.face ?? ids.head);       // the nose
    XY[0] = mid; XY[1] = W;
    return XY;
  };

  /** a slab hung from the head or the shoulders (falling hair, a bag): `aside` px to the right, its middle u, half width across, half depth, from v1 down to v0 */
  const slab = (/** @type {number} */ aside, /** @type {number} */ u, /** @type {number} */ across, /** @type {number} */ deep, /** @type {number} */ v1, /** @type {number} */ v0, /** @type {number} */ id, taper = 1) => {
    const hx = Math.sqrt(across * across * V[S] * V[S] + deep * deep * V[C] * V[C]);
    bent(u, v1); project(P3[0], V[SHIFT] * 0.5, P3[2]); const x1 = XY[0] + aside, y1 = XY[1];
    bent(u, v0); project(P3[0], V[SHIFT] * 0.5, P3[2]); const x0 = XY[0] + aside, y0 = XY[1];
    const a = Math.round(y0 - 0.5), e = Math.round(y1 - 0.5);
    for (let j = a; j <= e; j++) {
      const t = e > a ? (j - a) / (e - a) : 1, r = hx * (taper + (1 - taper) * t) - (j === a && hx > 1.6 ? 1 : 0), cx = x0 + (x1 - x0) * t;
      for (let i = Math.round(cx - r + 0.5); i <= Math.round(cx + r - 0.5); i++) put(i, j, id);
    }
  };

  const kit = { H, b, bw, V, P3, project, put, has, bar, bent, knee, trunkAt, TR, hh, chin, flat, hipV, slant: D.slant, light: o.light ?? [-0.6, -0.8], HV, LEAN, SHIFT, HY, XY, ids: /** @type {any} */ (null), pose: /** @type {any} */ (null) };
  const drape = o.drape ? createDrape(o.drape, kit) : null;
  /** @type {any} */ let figure = null; const BUILD = { A0: true, A1: true, mode: '', nod: 0, breath: 0, hu: 0, hb: 0 };
  const large = H > SMALL ? createLarge(o, H, { D, V, Zs, knee: kneeTo, heel: HEEL, drape, foot: FOOT_PX, hand: HAND_PX, lit: () => figure.lit }) : null;

  /**
   * The parts of one pose into the grid. The figure's frame is set (its yaw or turn); J is filled as biped.js tells.
   * @param {any} fig @param {any} p the pose @param {any} J @param {any} eyes { near, far, on } written: root-relative px
   * @param {(layer: 'back' | 'body' | 'head' | 'front') => void} add
   * @param {any} W the walk's sample for this stride (legs 'walk'), else null
   */
  function lay(fig, p, J, eyes, add, W) {
    G = fig.G; ids = kit.ids = fig.part; kit.pose = p;
    const t = fig.turn, dry = fig.dry, mode = p.legs;
    V[F] = t < 0 ? -1 : 1; V[C] = t < 0 ? -t : t; V[S] = fig.front;
    V[C] = Math.round(V[C] * 1e9) / 1e9; V[S] = Math.round(V[S] * 1e9) / 1e9;     // (cos yaw and cos(π − yaw) differ in the last bit: a mirrored body has mirrored px)
    let hv = hipV, bob = Math.round(p.bob);
    if (mode === 'sit') hv = p.seat === p.seat ? p.seat : 0.27 * H; else if (mode === 'ride') hv = p.seat === p.seat ? p.seat : 0; else if (mode === 'kneel') hv = 0.29 * b;
    if (mode === 'walk') { hv -= 0.012 * b; bob += Math.round(W.body * Math.max(1, 0.024 * b) - 0.3); }
    hv = Math.max(shoeH + 1, hv - p.crouch);
    // a large body takes its pose in steps of a px: between them nothing on it moves, so nothing crawls
    const bow = large ? inPx(p.bow, 0.3 * b) : p.bow;
    if (large) hv = Math.round(hv);
    V[HV] = hv; V[DROP] = hv - hipV + bob; V[BC] = Math.cos(bow); V[BS] = Math.sin(bow); V[LEAN] = large ? inPx(p.lean, 0.8 * b) : p.lean;
    V[SHIFT] = (large ? Math.round(p.shift) : p.shift) + (mode === 'walk' ? Math.round(0.024 * b * Math.cos(TAU * (p.stride - 0.31))) : 0);
    J.bow = bow; J.hipU = V[LEAN] * hv; J.hipV = hv;
    const br = p.breath >= 0.5 ? 1 : p.breath <= -1.5 ? -1 : 0;

    // arms: the shoulder rides on the trunk; the hand goes where it is asked to, or hangs and swings
    for (let i = 0; i < 2; i++) {
      const s = i ? -1 : 1, z0 = s * w(SHOULDER_Z) * bw + V[SHIFT] * 0.4;
      bent(-0.004 * b, shV + br); const su = P3[0], sv = P3[2];
      const tu = large ? Math.round(p.hands[2 * i]) : p.hands[2 * i], tv = large ? Math.round(p.hands[2 * i + 1]) : p.hands[2 * i + 1], tz = large ? Math.round(p.handsZ[i]) : p.handsZ[i];
      J.shU[i] = su; J.shV[i] = sv; Zs[i] = z0;
      if (tu !== tu || tv !== tv) {
        // it hangs with the elbow a little behind and out, the hand before the thigh
        const sw = mode === 'walk' ? p.swing * Math.cos(TAU * p.stride + (i ? 0 : Math.PI)) : 0, swing = large ? inPx(sw, 0.3 * b) : sw, a = swing - (mode === 'walk' ? 0.07 : 0.17) - bow * 0.5, f = a + (mode === 'walk' ? 0.16 + 0.5 * Math.min(1, Math.max(0, swing * 2 + 0.25)) : 0.42);
        J.elU[i] = su + Math.sin(a) * la; J.elV[i] = sv - Math.cos(a) * la; Zs[2 + i] = z0 + s * (large ? 0.04 : 0.022) * b;
        J.handU[i] = J.elU[i] + Math.sin(f) * lf; J.handV[i] = J.elV[i] - Math.cos(f) * lf; Zs[4 + i] = z0 + s * 0.014 * b;
      } else {
        const z1 = tz === tz ? tz : z0, du = tu - su, dz = z1 - z0, dv = tv - sv, d = Math.sqrt(du * du + dz * dz + dv * dv), k = Math.min(1, (la + lf) / Math.max(1e-6, d));
        const hu = su + du * k, hz = z0 + dz * k, hv1 = sv + dv * k, high = Math.min(1, Math.max(0, dv / (0.2 * b) + 0.5));   // the elbow points back and down, and out when the arm is up
        jointOf(su, z0, sv, hu, hz, hv1, la, lf, -0.55 + 0.6 * high, s * (0.35 + 0.75 * high), -0.8 + 0.7 * high);
        J.elU[i] = P3[0]; Zs[2 + i] = P3[1]; J.elV[i] = P3[2]; J.handU[i] = hu; Zs[4 + i] = hz; J.handV[i] = hv1;
      }
      // legs. Who stands has one foot a little ahead: the one that parts them in this view (a small one, from the side, on one line: two legs of 2 px side by side are a skirt)
      let fu = stands(V[C], V[S], i), fv = 0, fz = s * w(0.06) * Math.sqrt(bw), up = 0;
      if (mode === 'walk') { fu = W.u[i]; fv = W.v[i]; fz = s * w(0.045); up = rollOf(W, i, p.halfStride); } else if (mode === 'sit') { fu = (i ? 0.24 : 0.27) * b; fz = s * w(0.09); } else if (mode === 'ride') { fu = 0.05 * b; fv = hv - 0.4 * b; fz = s * w(0.15); } else if (mode === 'kneel') { fu = i ? 0.2 * b : -0.29 * b; if (!i) up = 1.15; }
      if (p.feet[2 * i] === p.feet[2 * i] && p.feet[2 * i + 1] === p.feet[2 * i + 1]) { fu = p.feet[2 * i]; fv = p.feet[2 * i + 1]; }
      if (p.feetZ[i] === p.feetZ[i]) fz = p.feetZ[i];
      HEEL[i] = p.heel[i] ? p.heel[i] * HEEL_UP : up;
      J.footU[i] = fu; J.footV[i] = fv; Zs[6 + i] = fz;
      J.shZ[i] = Zs[i]; J.elZ[i] = Zs[2 + i]; J.handZ[i] = Zs[4 + i]; J.footZ[i] = fz;
    }
    bent(0, 0.7 * b + br); J.chestU = P3[0]; J.chestV = P3[2];
    bent(0.004 * b, chin - 0.5 + br); J.neckU = P3[0]; J.neckV = P3[2];
    const nod = p.nod + bow * 0.6;
    bent(0.012 * b + Math.round(p.look * 0.6), chin + br); const hu = P3[0], hb = P3[2];
    J.headU = hu; J.headV = hb + hh / 2; J.headR = hh / 2;
    // (from the side the head looks a little toward the viewer: a face, not a profile)
    V[HY] = Math.atan2(V[S], V[C]) + show * V[C] * (V[S] < 0 ? Math.max(0, 1 + V[S] * 1.6) : 1 - V[S]) + p.headYaw;
    project(hu, V[SHIFT] * 0.35, hb); const headX = XY[0], headY = Math.round(XY[1]);
    const frontOf = (/** @type {number} */ i) => near((J.elU[i] + J.handU[i]) / 2 - J.chestU, (Zs[2 + i] + Zs[4 + i]) / 2) > -0.035 * b;
    const A0 = frontOf(0), A1 = frontOf(1), backView = V[S] < 0;
    J.behind[0] = A0 ? 0 : 1; J.behind[1] = A1 ? 0 : 1;
    if (dry) return;
    if (large) { figure = fig; BUILD.A0 = A0; BUILD.A1 = A1; BUILD.mode = mode; BUILD.nod = nod; BUILD.breath = br; BUILD.hu = hu; BUILD.hb = hb; large.paint(fig, p, J, add, BUILD, eyes); return; }

    if (drape) drape.shape(G, p, J, Zs, br);
    const U0 = drape ? drape.covered(J, p, 0) : 0, U1 = drape ? drape.covered(J, p, 1) : 0;     // arms that hang under the cloth: 1 where a bit of them can show, 2 nothing

    add('back');
    if (hairLen > 0 && !backView && V[C] < 0.9) hair();
    if (ids.pack && !backView) pack();
    const farSide = V[C] > 0.34;                                // else the two arms are side by side: neither is the far one
    const own = drape && drape.sleeve ? ids.drapeDim : 0;      // the sleeves of the garment over it are all one sees of the arms
    if (!A1 && !U1) { arm(J, 1, own || (farSide ? ids.armFar : ids.armMid), farSide ? ids.handFar : ids.handMid, false); if (drape) { drape.dress(J, Zs, 1, 1); fist(1, farSide ? ids.handFar : ids.handMid); } }
    if (!A0 && !U0) { arm(J, 0, own || (farSide ? ids.armFar : ids.armMid), farSide ? ids.handFar : ids.handMid, false); if (drape) { drape.dress(J, Zs, 0, 1); fist(0, farSide ? ids.handFar : ids.handMid); } add('front'); }     // what this hand holds goes behind the body with it
    if (drape) drape.inside();

    // legs under the trunk, the farther one first; thighs that come toward the viewer lie over it
    if (mode !== 'none') {
      const over = (mode === 'sit' || mode === 'kneel') && V[S] > 0.3, one = near(J.footU[0], Zs[6]) >= near(J.footU[1], Zs[7]) ? 1 : 0;
      const legs = () => { for (let k = 0; k < 2; k++) { const i = k ? 1 - one : one, far = i === 1 && V[C] > 0.34; legOf(J, p, i, far ? ids.legFar : ids.legNear, far ? ids.shoeFar : ids.shoeNear); } };
      if (!over) { legs(); trunk(mode, br); } else { trunk(mode, br); legs(); }
    } else trunk(mode, br);
    add('body');
    if (drape) { if (U1 === 2) palm(J, 1); else if (U1) arm(J, 1, ids.armFar, ids.handFar, false); if (U0 === 2) palm(J, 0); else if (U0) arm(J, 0, ids.armFar, ids.handFar, false); drape.outside(); }
    if (ids.pack && backView) pack();
    else if (ids.pack && V[S] > 0.3 && H >= 26) for (let e = -1; e < 2; e += 2) { bent(0.05 * b, 0.8 * b + br); project(P3[0], e * 0.07 * b, P3[2]); const x = XY[0], y = XY[1]; bent(0.06 * b, 0.64 * b + br); project(P3[0], e * 0.08 * b, P3[2]); bar(x, y, XY[0], XY[1], 1, 1, ids.pack, -e); }
    // the neck, then the head over it
    bent(0, chin - (V[S] < -0.4 ? 0.02 : 0.045) * b + br); project(P3[0], V[SHIFT] * 0.4, P3[2]); const nx = XY[0], ny = XY[1];
    bar(nx, ny, headX - 0.01 * b * V[C], headY + 1.5, Math.max(least, w(0.07)), Math.max(least, w(0.066)), ids.head);
    if (ids.hood && o.hood !== 'up') { bent(-0.035 * b, chin - 0.03 * b + br); project(P3[0], 0, P3[2]); const T = Math.max(2, Math.round(0.065 * b)); V[HOOD] = Math.round(XY[1] - 0.5 - (T - 1) / 2) + 1; const W = Math.max(3, Math.round(Math.sqrt((0.17 * V[S]) ** 2 + (0.1 * V[C]) ** 2) * b) | 1); V[HOODX] = XY[0]; V[HOODW] = W / 2; block(XY[0], XY[1], W, T, ids.hood); }
    const at = head(headX, headY, nod), mid = at[0], wide = at[1];
    if (drape && drape.hood) drape.hood(mid, headY, wide);
    if (hairLen > 0 && (backView || V[C] >= 0.9)) hair();
    // eyes: two places on the face, where this view has them
    for (let i = 0; i < 2; i++) {
      const e = i ? -0.52 : 0.52, d = 0.8, ch = Math.cos(V[HY]), sh = Math.sin(V[HY]), q = d * ch - e * sh, seen = d * sh + e * ch;
      const E = i ? eyes.far : eyes.near;
      E.h = hh >= 9 ? 2 : 1;
      E.x = V[F] * Math.round(mid + q * (wide / 2 - 0.35)) ; E.y = -(headY + Math.round(hh * 0.46 - 0.5)) - (E.h - 1);
      E.on = eyes.show && seen > (i ? 0.3 : 0.12) && sh > -0.35;
    }
    if (eyes.far.x === eyes.near.x) eyes.far.on = false;
    add('head');
    for (let i = 1; i >= 0; i--) if (i ? A1 && !U1 : A0 && !U0) { if (drape) drape.creased(J, Zs, i); arm(J, i, own || ids.armNear, ids.handNear, true); if (drape) { drape.dress(J, Zs, i, 0); fist(i, ids.handNear); } }
    if (A0 || U0) add('front');
  }

  /** falling hair: on the side the face is turned from */
  const hair = () => slab((V[C] - Math.cos(V[HY])) * 0.2 * hw, -0.05 * b, hw / 2, Math.max(1, 0.24 * hh), chin + 0.45 * hh, chin - hairLen, ids.hair, 0.86);
  const pack = () => slab(0, -0.115 * b, 0.092 * b, 0.05 * b, 0.775 * b, 0.55 * b, ids.pack, 1);

  /** the trunk from the neck to the hem, and a skirt under it */
  function trunk(/** @type {string} */ mode, /** @type {number} */ br) {
    const low = mode === 'sit' || mode === 'kneel' || mode === 'ride' ? Math.max(D.hem, hipV - 0.035 * b) : D.hem, c = V[C], s = V[S];
    /** one height of a mass: whole px ahead of the spine's own px and behind it, so it keeps its width while the body sways */
    const row = (/** @type {number} */ v, /** @type {number} */ across, /** @type {number} */ ahead, /** @type {number} */ behind, /** @type {number} */ k, /** @type {number} */ n, lift = 0) => {
      bent(0, v); project(P3[0], V[SHIFT] * (v > 0.6 * b ? 0.4 : 1), P3[2] + lift);
      const y = (across * b * s) ** 2, p = Math.sqrt(y + (ahead * b * c) ** 2) * bw, q = Math.sqrt(y + (behind * b * c) ** 2) * bw, x = c < 0.1 ? Math.round(XY[0]) : XY[0];
      const f = c < 0.1 ? Math.round((p + q) * 0.5 - 0.5) : Math.round(p - 0.5), g = c < 0.1 ? f : Math.round(q - 0.5);
      US[k] = x - g - 0.501; VS[k] = XY[1]; US[n - 1 - k] = x + f + 0.501; VS[n - 1 - k] = XY[1];       // (a hair wider: an edge through the middle of a px takes it, on the left as on the right)
    };
    if (ids.skirt) {
      const to = (o.skirtHem ?? 0.27) * H, sit = mode === 'sit' ? 0.5 : 1;
      row(0.56 * b, 0.1, 0.07, 0.07, 0, 6); row(0.47 * b, 0.112, 0.076, 0.088, 1, 6); row(to + (0.45 * b - to) * (1 - sit), 0.13, mode === 'sit' ? 0.2 : 0.1, mode === 'sit' ? 0 : 0.1, 2, 6);
      fill(6, ids.skirt);
    }
    const sits = mode === 'sit' && s < 0.3 ? 0.02 : 0;          // the seat of the trousers, broader on a bench
    row(hipV + 0.05 * b, 0.1 + sits, 0.062, 0.08, 0, 4); row(hipV - (0.035 + sits) * b, 0.098 + sits, 0.058, 0.076, 1, 4); fill(4, ids.skirt ?? ids.legNear);
    let n = 0;
    for (const q of TRUNK) if (q[0] * b > low + 0.03 * b) n++;
    const m = (n + 1) * 2, flare = (Math.max(0, hipV - low) * 0.16) / b;
    for (let k = 0; k < n; k++) { const q = TRUNK[k]; row(q[0] * b, q[1], q[2], q[3], k, m, q[0] > 0.64 ? br : 0); }
    row(low, 0.108 + flare, 0.066 + flare * 0.8, 0.078 + flare * 0.8, n, m);
    fill(m, ids.body);
    if (ids.over && s > -0.2) {
      const a = (o.overSpan ? o.overSpan[0] : 0.62) * H, e = (o.overSpan ? o.overSpan[1] : (o.hem ?? 0.44) - 0.06) * H;
      row(a, 0.085, 0.1, 0.045, 0, 4); row(e, 0.11, 0.112, 0.045, 1, 4); fill(4, ids.over);
    }
  }
  const fill = (/** @type {number} */ n, /** @type {number} */ id) => {
    for (let k = 0; k < n; k++) { US[k] = G.ox + 0.5 + V[F] * US[k]; VS[k] = G.oy + 1 - VS[k]; }
    G.polyFill(US, VS, n, id);
  };

  /** how far ahead foot i of one who stands is, in the view (c, s) */
  function stands(/** @type {number} */ c, /** @type {number} */ s, /** @type {number} */ i) { return H < 30 && c > 0.9 ? 0 : (i ? 0.06 : -0.045) * b * Math.min(1, Math.max(-1, 1 + 3.3 * Math.min(0, s))); }

  const dims = { stands: (/** @type {any} */ p, /** @type {number} */ i) => stands(Math.abs(p.yaw === p.yaw ? Math.cos(p.yaw) : p.turn), p.yaw === p.yaw ? Math.sin(p.yaw) : 0, i), la, ll: leg, hipV, shV, shNear: -0.004 * b, shFar: -0.004 * b, sw: 0.122 * b * bw, hw: 0.106 * b * bw, headR: hh / 2, shoe: shoeH, across: SHOULDER_Z * b * bw, feet: 0.06 * b };
  return { D, dims, parts: large ? large.parts : partsInto, lay, hand: HAND_PX, foot: FOOT_PX, drape, large };
}
/** creases of the top: from (across, up) to (across, up), shares of the body, and their half width in px */
const FOLDS = Object.freeze([[0.05, 0.53, 0.082, 0.63, 0.6], [-0.085, 0.5, -0.045, 0.545, 0.75], [-0.05, 0.63, -0.08, 0.7, 0.6], [0.01, 0.47, 0.022, 0.55, 0.6]]);
