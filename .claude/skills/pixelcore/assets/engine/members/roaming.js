// @ts-check
// members/roaming — a way of members.js: EACH ROUND A HOME OF ITS OWN, all over a box: midges over a pool, dust in a beam, glow in deep water, lanterns that
// drift, snow in no wind.
//
//   life.add(createMembers({ go: roaming({ box: [40, 110, 560, 180], roam: 16, speed: 9, wind: 5 }), count: 60, colors: GLOW, emis: { blink: 230 } }));
//   const sea = life.add(createMembers({ go: roaming({ box: [0, 20, 640, 300], speed: 3 }), count: 5000, colors: BLUE, emis: { wake: 220 } }));
//   sea.repel(0, x, y, 15);                                      // every tick: unseen until something stirs it; there it lights up and dies away
//
// roaming({ ... })
//   box      [x, y, w, h] px their homes fill · roam 4 px each strays from its own · speed 20 px/s (a loop: whole rounds)
//   wind     0 px the scene's wind moves them, the near ones farther
//
// Rules (members/flock.js): with `solid` no home lies inside a wall. What the kit can do (members/shared.js): as for every way that keeps a shape.

import { hash2 } from '../core/rng.js';
import { takes } from '../core/options.js';
import { LENGTHS, SIN, SM, SN, TAU, V_T, V_WIND, flock } from './shared.js';

const OPTIONS = takes('roaming', 'box roam speed wind');

/** Each round a home of its own (the header).
 * @param {{ box?: ArrayLike<number>, roam?: number, speed?: number, wind?: number }} [o] */
export const roaming = (o = {}) => ({ ...o, lengths: LENGTHS, make: (/** @type {any} */ h, /** @type {any} */ q) => { OPTIONS(h); return flock(h, q, { kind: 'roaming', form: homes }); } });

/** @param {import('./shared.js').Flight} X @returns {import('./shared.js').Form} */
function homes({ N, V, A, C, R, H, bw, bh, goal, speed, roam, seed }) {
  /** how fast the four waves of each run, cycles / s (whole cycles per loop when there is one) */
  const W = new Float32Array(N * 4);
  const fly = (/** @type {number} */ n, /** @type {import('./shared.js').Places} */ to) => {
    const PX = to.x, PY = to.y, PD = to.d, PU = to.vx, PW = to.vy;
    const t = V[V_T], ox = goal[0], oy = goal[1], wx = V[V_WIND], g = TAU * roam;
    for (let i = 0, k = 0; i < n; i++, k += 4) {
      const own = H[i], a = W[k] * t + own, b = W[k + 1] * t + own * 7, c = W[k + 2] * t + own * 3 + 0.25, d = W[k + 3] * t + own * 11;
      PX[i] = ox + A[i] + wx * (1.4 - 0.8 * C[i]) + roam * (0.75 * SIN[(a * SN) & SM] + 0.35 * SIN[(b * SN) & SM]);
      PY[i] = oy + R[i] + roam * 0.75 * (0.75 * SIN[(c * SN) & SM] + 0.35 * SIN[(d * SN) & SM]);
      PD[i] = C[i] * 0.999;
      PU[i] = g * (0.75 * W[k] * SIN[((a + 0.25) * SN) & SM] + 0.35 * W[k + 1] * SIN[((b + 0.25) * SN) & SM]);
      PW[i] = g * 0.75 * (0.75 * W[k + 2] * SIN[((c + 0.25) * SN) & SM] + 0.35 * W[k + 3] * SIN[((d + 0.25) * SN) & SM]);
    }
  };
  return {
    fly, home: true, own: W,
    sow(i, u, v, w) { A[i] = (u - 0.5) * bw; R[i] = (v - 0.5) * bh; C[i] = w; },
    rates(_T, whole) {
      const f = speed / (TAU * Math.max(0.5, roam) * 0.7);
      for (let i = 0; i < W.length; i += 4) for (let k = 0; k < 4; k++) W[i + k] = whole(f * (0.6 + 0.8 * hash2(i, 11 + k, seed)) * (k & 1 ? 1.7 : 1));
    },
  };
}
