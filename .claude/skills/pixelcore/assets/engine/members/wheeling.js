// @ts-check
// members/wheeling — a way of members.js: ROUND AN UPRIGHT AXIS, in rings seen from a little above: the near side goes one way, the far side the
// other. A ball of fish, leaves in an eddy, sparks round a pillar, stones round a planet, a funnel.
//
//   const ball = life.add(createMembers({ go: wheeling({ box: [232, 86, 176, 172] }), count: 900, … }));
//   ball.chase(0, (t, out) => { out[0] = …; out[1] = …; }, 34);              // it opens before a hunter and closes behind it
//
// wheeling({ ... })
//   box      [x, y, w, h] px it fills · tail 0 .. 1 (0): a funnel that hangs from it
//   speed    20 px/s on the ring in the middle (a loop: whole turns) · roam 4 px each strays
//   period   10 s, one round of its leaning and swelling · phase 0 .. 1 · wave 0 .. 1 (0): denser and thinner stretches run round it
//
// Those who go at the eye or away from it are seen shorter. Rules (members/flock.js), what the kit can do (members/shared.js): as for every
// way that keeps a shape. This one is the shortest to copy for a way of your own.

import { hash2 } from '../core/rng.js';
import { takes } from '../core/options.js';
import { GO, LENGTHS, SIN, SM, SN, TAU, V_F1, V_LAP, V_T, flock } from './shared.js';

const OPTIONS = takes('wheeling', `${GO} tail`);

/** Round an upright axis (the header).
 * @param {{ box?: ArrayLike<number>, period?: number, phase?: number, wave?: number, roam?: number, speed?: number, tail?: number }} [o] */
export const wheeling = (o = {}) => ({ ...o, lengths: LENGTHS, make: (/** @type {any} */ h, /** @type {any} */ q) => { OPTIONS(h); return flock(h, q, { kind: 'wheeling', form: (X) => rings(h.tail ?? 0, X) }); } });

/** @param {number} tail @param {import('./shared.js').Flight} X @returns {import('./shared.js').Form} */
function rings(tail, { V, A, C, R, H, by, bw, bh, my, goal, speed, roam, wave, phase, seed }) {
  const ry = (bh * 0.95) / (2 + 1.2 * tail), rx = bw * 0.46;
  const fly = (/** @type {number} */ n, /** @type {import('./shared.js').Places} */ to) => {
    const PX = to.x, PY = to.y, PD = to.d, PU = to.vx, PW = to.vy;
    const t = V[V_T], p1 = V[V_F1] * t + phase, p2 = 2 * p1, ox = goal[0], oy = goal[1] - my + by + bh * 0.025 + ry, lean = 0.16 * SIN[(p1 * SN) & SM], tilt = 0.22;
    const lap = V[V_LAP] * t, turn = TAU * V[V_LAP] * rx;
    for (let i = 0; i < n; i++) {
      const th0 = A[i] + lap, th = th0 + 0.05 * wave * SIN[((th0 - p1) * SN) & SM], h = C[i], own = H[i];
      let c = h, r = R[i] * (1 + 0.1 * SIN[((2 * th - p2) * SN) & SM] + 0.09 * SIN[((0.45 * h + p1) * SN) & SM]), sway = lean * h;
      if (tail > 0 && h > 0.2) {                                 // a funnel hangs from it
        const k = (h - 0.2) / 0.8;
        c = h + 1.2 * tail * k; r *= 1 - 0.82 * tail * k * (2 - k); sway += 0.55 * tail * k * SIN[((0.55 * k - p1) * SN) & SM];
      }
      const cs = SIN[((th + 0.25) * SN) & SM], sn = SIN[(th * SN) & SM], om = turn * r;
      PX[i] = ox + rx * (r * cs + sway) + roam * SIN[((own * 9 + 5 * p1) * SN) & SM];
      PY[i] = oy + ry * c - tilt * rx * r * sn + roam * SIN[((own * 5 + 4 * p1) * SN) & SM];
      const d = 0.5 + 0.48 * r * sn;
      PD[i] = d < 0 ? 0 : d > 0.999 ? 0.999 : d;
      PU[i] = -om * sn; PW[i] = -tilt * om * cs;
    }
  };
  return {
    fly, round: rx, flash: { by: wave * 0.8, r: 0.8, a: 1 },
    sow(i, u, v, w, stray) {                                   // angle round the axis, height, distance from the axis
      const c = 2 * v - 1, rho = stray < 0.04 ? 1.05 + 0.25 * hash2(i, 6, seed) : Math.cbrt(0.12 + 0.88 * w);
      A[i] = u; C[i] = c * rho; R[i] = Math.sqrt(1 - c * c) * rho;
    },
    rates(_T, whole) { V[V_LAP] = whole(speed / (TAU * 0.36 * bw)); },
  };
}
