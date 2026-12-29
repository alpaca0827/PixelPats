// @ts-check
// members/streaming — a way of members.js: ALONG A PATH, or round a box: a column that rolls as it goes, or even rows: a shoal, traffic, sparks in a
// draught, leaves on a stream, a procession, blood in a vessel.
//
//   const shoal = life.add(createMembers({ go: streaming({ path: [[-60, 110, 0.7], [320, 168, 0.1], [700, 170, 0.6]], width: 32 }), count: 800, … }));
//   shoal.repel(0, 300, 168, 40);                                                       // they part round a rock and close behind it
//   createMembers({ go: streaming({ path: ROAD, rows: 2, width: 7, speed: 11 }), look: [CART, COACH], count: 48 })
//
// streaming({ ... })
//   path     [[x, y, depth?], …] px it runs through (depth 0 near .. 1 far), or what createPath() made. Without one: laps of the box
//   box      [x, y, w, h] px, for the laps · closed: the path comes round to where it began (false with a path: put both its ends out of sight)
//   fill     .6, the share of a closed path they cover
//   width    16 px, half its thickness (of laps .13 of the height of the box)
//   rows     0; n: in n even rows. A row holds a multiple of 12, as near to `count` as that allows, and those 12 places apart look the same (sprite,
//            colour, beat): so a loop moves a row on by 12 places or a multiple, the one nearest to `speed`, and a slow stream closes in a short loop. For an
//            open path, or a closed one with `fill: 1`. A lower `density` drops whole rows, the outer ones first
//   speed    20 px/s along it (a loop: whole laps, but for rows) · roam 4 px each strays
//   wave     0 .. 1 (0): denser and thinner stretches run through it, and a pale flank with them · period 10 s, one round of them · phase
//
// Rules (members/flock.js), what the kit can do (members/shared.js): as for every way that keeps a shape.

import { hash2 } from '../core/rng.js';
import { takes } from '../core/options.js';
import { GO, LENGTHS, KINDS, PATH, PT, SIN, SM, SN, TAU, V_F1, V_LAP, V_T, flock, pointsOf, stationsOf } from './shared.js';

const OPTIONS = takes('streaming', `${GO} path closed fill width rows`);

/** Along a path (the header).
 * @param {{ box?: ArrayLike<number>, period?: number, phase?: number, wave?: number, roam?: number, speed?: number, path?: any, closed?: boolean, fill?: number,
 *   width?: number, rows?: number }} [o] */
export const streaming = (o = {}) => ({ ...o, lengths: LENGTHS, make: (/** @type {any} */ h, /** @type {any} */ q) => {
  OPTIONS(h);
  const path = pointsOf(h.path), closed = h.closed ?? !path;
  return flock(h, q, { kind: 'streaming', marks: path, rows: !closed || h.fill >= 1 ? Math.max(0, Math.round(h.rows ?? 0)) : 0, form: (X) => column(h, path, closed, X) });
} });

/** @param {any} h @param {number[][] | null} path @param {boolean} closed @param {import('./shared.js').Flight} X @returns {import('./shared.js').Form} */
function column(h, path, closed, { UK, V, A, B, R, H, WHO, mx, my, bw, bh, goal, speed, roam, wave, phase, seed, rows, places1 }) {
  const fill = h.fill ?? (path && !closed ? 1 : 0.6);
  const { way, len: pathLen } = stationsOf(path ? path.map((p) => [p[0] - mx, p[1] - my, p[2] ?? 0.5])
    : Array.from({ length: 12 }, (_, i) => { const a = (TAU * i) / 12; return [bw * 0.42 * Math.cos(a), bh * (0.26 * -Math.sin(a) + 0.1 * Math.sin(2 * a + 1)), 0.5 + 0.45 * Math.sin(a)]; }), closed);
  const girth = h.width ?? (path ? 16 * UK : bh * 0.13), waist = closed ? 2 : 1.6, roll = closed ? 1 : 1.4;       // (whole numbers: a closed path meets itself)
  const fly = (/** @type {number} */ n, /** @type {import('./shared.js').Places} */ to) => {
    const PX = to.x, PY = to.y, PD = to.d, PU = to.vx, PW = to.vy;
    const t = V[V_T], lap = V[V_LAP] * t, v = V[V_LAP] * pathLen, p1 = V[V_F1] * t + phase, ox = goal[0], oy = goal[1], whole = closed ? fill >= 1 : true;
    if (rows) {
      for (let i = 0; i < n; i++) {
        const u0 = A[i] + lap, u1 = u0 + (0.12 / places1) * wave * SIN[((3 * u0 - 2 * p1) * SN) & SM], u = u1 - Math.floor(u1), q = u * PATH, m = q | 0, f = q - m, e = m * PT, j = e + PT;
        const w = girth * (closed ? 1 : Math.sqrt(4 * u * (1 - u))) * (1 + 0.3 * SIN[((waist * u + p1) * SN) & SM]) * B[i] + roam * SIN[((2 * u + H[i] + (2 + (WHO[i] & 1)) * p1) * SN) & SM];
        const tx = way[e + 2] + (way[j + 2] - way[e + 2]) * f, ty = way[e + 3] + (way[j + 3] - way[e + 3]) * f, d = way[e + 4] + (way[j + 4] - way[e + 4]) * f + 0.12 * R[i];
        PX[i] = ox + way[e] + (way[j] - way[e]) * f - ty * w; PY[i] = oy + way[e + 1] + (way[j + 1] - way[e + 1]) * f + tx * w; PD[i] = d < 0 ? 0 : d > 0.999 ? 0.999 : d;
        PU[i] = tx * v; PW[i] = ty * v;
      }
      return;
    }
    for (let i = 0; i < n; i++) {
      const a = A[i], u0 = a * fill + lap + 0.015 * wave * SIN[((2 * a - 2 * p1) * SN) & SM], u = u0 - Math.floor(u0), q = u * PATH, m = q | 0, f = q - m, e = m * PT, j = e + PT;
      const lens = whole ? (closed ? 1 : Math.sqrt(4 * u * (1 - u))) : Math.sqrt(a) * (1.15 - 0.85 * a * a);
      const w = girth * lens * (1 + 0.35 * SIN[((waist * u + p1) * SN) & SM]) * R[i], own = H[i];
      const th = B[i] + roll * u, cs = SIN[((th + 0.25) * SN) & SM], sn = SIN[(th * SN) & SM];
      const tx = way[e + 2] + (way[j + 2] - way[e + 2]) * f, ty = way[e + 3] + (way[j + 3] - way[e + 3]) * f;
      const zig = roam * SIN[((own * 7 + (2 + (i & 1)) * p1 * 2) * SN) & SM];
      PX[i] = ox + way[e] + (way[j] - way[e]) * f - ty * (w * cs + zig); PY[i] = oy + way[e + 1] + (way[j + 1] - way[e + 1]) * f + tx * (w * cs + zig);
      const d = way[e + 4] + (way[j + 4] - way[e + 4]) * f + 0.3 * sn * R[i] * lens;
      PD[i] = d < 0 ? 0 : d > 0.999 ? 0.999 : d;
      PU[i] = tx * v; PW[i] = ty * v;
    }
  };
  return {
    fly, len: pathLen, girth, hops: !closed, flash: { by: wave, r: 0, a: 2 },
    sow(i, u, v, w, stray) {
      if (rows) {                                              // (the middle rows come first: a lower density drops the outer ones)
        const r = Math.floor(i / places1), at = i % places1, row = (rows >> 1) + (r & 1 ? -1 : 1) * Math.ceil(r / 2), who = WHO[i] = r * KINDS + (at % KINDS);
        A[i] = (at + 0.5 * (row & 1) + 0.3 * (hash2(who, 1, seed) - 0.5)) / places1; B[i] = ((row + 0.5 + 0.4 * (hash2(who, 2, seed) - 0.5)) / rows) * 2 - 1; R[i] = hash2(who, 3, seed) - 0.5; H[i] = hash2(who, 4, seed);
        return;
      }
      A[i] = u; B[i] = v; R[i] = stray < 0.05 ? 1 + 0.5 * hash2(i, 6, seed) : Math.sqrt(w) * 0.95;      // along, round and out from the middle of the path
    },
    rates(T, whole) {
      const lap = speed / Math.max(1, pathLen);
      V[V_LAP] = whole(lap);
      if (rows && T > 0) V[V_LAP] = (Math.max(1, Math.round((lap * T * places1) / KINDS)) * KINDS) / places1 / T;      // on by whole places, not by whole laps
    },
  };
}
