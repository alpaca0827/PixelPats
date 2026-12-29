// @ts-check
// Hands for the large solid body (biped-large.js): a palm, four fingers of three bones and a thumb, posed by rows of numbers and
// turned so that they lie round what they hold.
//
//   R.pose.grip[0] = 'hold'; R.pose.tool.set([0.2, 0, 1]);        // the near fist round something upright that leans ahead
//   R.pose.grip[1] = { ...HANDS.open, f: [0, 0, 1, 1] };          // the far hand: a row of your own
//
// `tool` is the way the thing points out of the thumb's side of the fist (forward, across, up). Without it (NaN) the palm looks at the body's
// middle, turned by R.pose.palm. The hand turns in steps of 12 degrees and holds between them.
// Limits: the size of a hand goes with H and build; a mitten (gloveSize from 1.3) has no fingers.

import { NF, rnd } from './biped-mass.js';

/**
 * How a hand is held. f: how far each finger is curled, first to fourth, 0 straight … 1 in the palm · bend: how that is shared by its
 * three joints (radians at 1) · thumb [toward the fingers, across the palm] · round: it closes round something, whose axis runs
 * through R.hand() · spread: radians between the fingers
 */
export const HANDS = Object.freeze({
  rest: Object.freeze({ f: [0.1, 0.15, 0.19, 0.24], thumb: [1, 0.75], spread: 0.02 }),
  open: Object.freeze({ f: [0.02, 0, 0.02, 0.05], thumb: [0.55, 0], spread: 0.1 }),
  fist: Object.freeze({ f: [1, 1, 1, 1], thumb: [0.9, 1], spread: 0 }),
  hold: Object.freeze({ f: [0.8, 0.82, 0.84, 0.88], thumb: [0.75, 0.95], round: true, spread: 0 }),
  pinch: Object.freeze({ f: [0.56, 0.56, 0.66, 0.74], thumb: [1, 0.6], round: true, spread: 0.02 }),
  press: Object.freeze({ f: [0.55, 0.6, 0.6, 0.55], bend: [0.5, 1.7, 0.9], thumb: [0.6, 0.8], round: true, spread: 0.08 }),
  point: Object.freeze({ f: [0, 0.95, 1, 1], thumb: [0.9, 0.9], spread: 0 }),
});
const BEND = [1.35, 1.75, 1.05];

/** @param {any} o a row with its colors @param {any} D sizes @param {any} M the masses */
export function createHands(o, D, M) {
  const { b } = D, N = M.N, k = 1.05 * Math.pow(o.build ?? 1, 0.35), mitt = o.gloves && (o.gloveSize ?? 1) > 1.3 ? o.gloveSize : 0, glove = o.gloves ? 1 + 0.12 * (o.gloveSize ?? 1) : 1;
  const pitch = 0.0192 * b * k * glove, fr = 0.0108 * b * k * glove, L1 = 0.036 * b * k, L2 = 0.026 * b * k, L3 = 0.021 * b * k;
  // the hand's axes: along the fingers, toward the thumb, out of the palm
  const X = new Float64Array(9), grip = new Float64Array(2), axis = new Float64Array(4), closed = new Uint8Array(2);
  const unit = (/** @type {number} */ a) => { const m = Math.sqrt(X[a] * X[a] + X[a + 1] * X[a + 1] + X[a + 2] * X[a + 2]) || 1; X[a] /= m; X[a + 1] /= m; X[a + 2] /= m; };
  /** axis c = axis a × axis b, times g */
  const cross = (/** @type {number} */ a, /** @type {number} */ e, /** @type {number} */ c, /** @type {number} */ g) => { const x = X[a + 1] * X[e + 2] - X[a + 2] * X[e + 1], y = X[a + 2] * X[e] - X[a] * X[e + 2], z = X[a] * X[e + 1] - X[a + 1] * X[e]; X[c] = x * g; X[c + 1] = y * g; X[c + 2] = z * g; };

  /** a node of the hand: d along the fingers, a toward the thumb, n out of the palm */
  const O = new Float64Array(4), nd = (/** @type {number} */ d, /** @type {number} */ a, /** @type {number} */ n, /** @type {number} */ ra, /** @type {number} */ rb) => {
    const F = O[3], m = M.node(O[0] + F * (X[0] * d + X[3] * a + X[6] * n), O[1] - (X[1] * d + X[4] * a + X[7] * n), O[2] + X[2] * d + X[5] * a + X[8] * n, ra, rb);
    M.axes(m, F * X[3], -X[4], X[5], F * X[6], -X[7], X[8]); return m;
  };

  /** axis a in steps of about 12 degrees: a hand that follows its arm keeps one shape for a while, then takes the next */
  const steps = (/** @type {number} */ a) => { let m = 0; for (let c = 0; c < 3; c++) { const v = X[a + c] < 0 ? -X[a + c] : X[a + c]; if (v > m) m = v; } for (let c = 0; c < 3; c++) X[a + c] = rnd((X[a + c] / m) * 4); unit(a); };

  /** @param {number} i 0 near, 1 far @param {Float64Array} J joints in cells @param {number} e elbow @param {number} w wrist @param {number} h hand: places in J; lift: px nearer than its joint, out of the cloth it hangs before */
  function paint(i, J, e, w, h, /** @type {Float64Array} */ V, /** @type {any} */ p, /** @type {number} */ id, /** @type {number} */ gr, /** @type {number} */ dim, lift = 0) {
    const F = V[2], C = V[0], S = V[1], s = i ? -1 : 1, row = typeof p.grip?.[i] === 'object' ? p.grip[i] : /** @type {any} */ (HANDS)[p.grip?.[i] ?? 'rest'] ?? HANDS.rest;
    // (worked out as the body faces right, up is up; F turns it over at the end)
    let fx = F * (J[h] - J[e]), fy = -(J[h + 1] - J[e + 1]), fz = J[h + 2] - J[e + 2]; { const m = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1; fx /= m; fy /= m; fz /= m; }
    const T = p.tool, q = i * 3, held = T && T[q] === T[q];
    if (held) {
      // the thing held gives the axis of the fist; the fingers point as near to the arm's way as that allows
      X[3] = T[q] * C - T[q + 1] * S; X[4] = T[q + 2]; X[5] = T[q] * S + T[q + 1] * C; steps(3); X[0] = fx; X[1] = fy; X[2] = fz; steps(0); fx = X[0]; fy = X[1]; fz = X[2];
      const d = fx * X[3] + fy * X[4] + fz * X[5]; X[0] = fx - d * X[3]; X[1] = fy - d * X[4]; X[2] = fz - d * X[5];
      if (X[0] * X[0] + X[1] * X[1] + X[2] * X[2] < 0.03) { X[0] = -X[4]; X[1] = X[3]; X[2] = 0.2; }
      unit(0);
    } else {
      // the palm looks at the body's middle and a little down (straight down from an arm held out to the side), turned by p.palm
      const a = p.palm ? p.palm[i] : 0, ca = Math.cos(a), sa = Math.sin(a);
      X[0] = fx; X[1] = fy; X[2] = fz; steps(0); fx = X[0]; fy = X[1]; fz = X[2]; X[6] = s * S; X[7] = -0.5; X[8] = -s * C;
      const d = X[6] * fx + X[7] * fy + X[8] * fz; X[6] -= d * fx; X[7] -= d * fy; X[8] -= d * fz; unit(6);
      cross(0, 6, 3, s); unit(3);
      if (a) { const ax = X[3], ay = X[4], az = X[5]; for (let c = 0; c < 3; c++) X[3 + c] = (c === 0 ? ax : c === 1 ? ay : az) * ca - X[6 + c] * sa; }
    }
    cross(3, 0, 6, s); unit(6);
    O[0] = J[h]; O[1] = J[h + 1]; O[2] = J[h + 2] + lift; O[3] = F;
    // what it closes round: how near its middle lies, and its way on the screen
    grip[i] = O[2] + 0.2; closed[i] = row.round ? 1 : 0; { const m = Math.sqrt(X[3] * X[3] + X[4] * X[4]) || 1; axis[i * 2] = (F * X[3]) / m; axis[i * 2 + 1] = -X[4] / m; }
    if (mitt) {
      const r = 0.05 * b * mitt, c = nd(r * 0.25, 0, 0, r * 0.86, r * 0.8); M.oval(c, r, id, gr, 0.02 * b, dim);
      const t = nd(r * 0.15, r * 0.62, r * 0.35, r * 0.34, r * 0.34); M.oval(t, r * 0.55, id, gr + 5, 0, dim);
      const a = nd(-r * 0.75, 0, 0, r * 0.56, r * 0.52), z = nd(-r * 1.25, 0, 0, r * 0.6, r * 0.56); M.tube(z, a, id, gr + 6, 0, dim); M.tube(a, c, id, gr, 0.02 * b, dim);
      return;
    }
    // the middle of a grip lies before the palm; an open hand is the palm itself
    const round = row.round || row.f[3] > 0.9, back = round ? -0.022 * b * k : 0, along = round ? -0.02 * b * k : 0.01 * b * k;
    O[0] += F * (X[0] * along + X[6] * back); O[1] -= X[1] * along + X[7] * back; O[2] += X[2] * along + X[8] * back;
    const kn = 0.028 * b * k, bend = row.bend ?? BEND;
    const pa = nd(-0.004 * b, 0, 0, pitch * 1.95, 0.0205 * b * k * glove); M.oval(pa, 0.037 * b * k, id, gr, 1.5, dim);
    // the wrist: from the arm into the palm
    { const n = M.node(J[h] + rnd(J[w] - J[h]), J[h + 1] + rnd(J[w + 1] - J[h + 1]), J[h + 2] + rnd(J[w + 2] - J[h + 2]) + lift, 0.026 * b, 0.021 * b); for (let c = 5; c < 11; c++) N[n * NF + c] = N[pa * NF + c]; M.tube(n, pa, id, gr, 1.5, dim); M.oval(n, 0.024 * b, id, gr, 1.5, dim); }
    for (let j = 3; j >= 0; j--) {
      const c = row.f[j], a0 = (1.5 - j) * pitch, sp = (1.5 - j) * (row.spread ?? 0), short = j === 3 ? 0.8 : j === 0 ? 0.94 : 1;
      let d = kn, n = -0.002 * b, a = a0, an = 0, last = nd(d, a, n, fr, fr);
      for (let g = 0; g < 3; g++) {
        an += c * bend[g]; const l = (g === 0 ? L1 : g === 1 ? L2 : L3) * short; d += Math.cos(an) * l; n += Math.sin(an) * l; a += Math.sin(sp) * l;
        const m = nd(d, a, n, fr * (1 - 0.06 * (g + 1)), fr * (1 - 0.06 * (g + 1))); M.tube(last, m, id, gr + 1 + j, 0.5, dim); if (g === 2 || c > 0.4) M.oval(m, fr * (1 - 0.06 * (g + 1)), id, gr + 1 + j, 0.5, dim); last = m;
      }
    }
    // the thumb: from the heel of the hand, across what is held
    const u = row.thumb[0], v = row.thumb[1], t0 = nd(-0.02 * b * k, pitch * 1.5, 0.006 * b, fr * 1.35, fr * 1.3), t1 = nd((-0.02 + 0.03 * u) * b * k, pitch * (2.3 - 0.5 * v), (0.008 + 0.018 * v) * b * k, fr * 1.15, fr * 1.15), t2 = nd((-0.02 + 0.056 * u) * b * k, pitch * (2.3 - 1.7 * v), (0.012 + 0.03 * v) * b * k, fr, fr);
    M.tube(t0, t1, id, gr + 5, 0.5, dim); M.oval(t1, fr * 1.15, id, gr + 5, 0.5, dim); M.tube(t1, t2, id, gr + 5, 0.5, dim); M.oval(t2, fr, id, gr + 5, 0.5, dim);
  }
  return { paint, grip, axis, round: closed };
}
