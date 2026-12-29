// @ts-check
// threads/joined — a way of threads.js: THREADS JOINED CROSSWISE, a net or a cloth. Real points: wind, bodies and gusts pull at it, it rips.
//
//   const sail = life.add(createThreads({ held: joined({ box: [400, 30, 80, 60], pins: 'corners', fill: true, real: { response: 6, tear: 1.5 } }), colors: CLOTH }));
//   sail.cut(x0, y0, x1, y1);                                            // a blade, a claw: how many threads went
//
// joined({ ... })
//   box      [x, y, w, h] px at rest · cols (w / 6 + 1), rows (square cells): points each way, 24 at most
//   pins     where it is held: 'top' the whole edge · 'corners' the two upper ones · 'sides' · 'four' corners · slack how much wider than its
//            box it is (0; .06 between two sides)
//   fill     false: the threads show (a net) · true: its cells do, in `stripes` 1 bands of two tones
//   real     { gravity 600 px/s2, response 4 to the wind, tear 0, shear false, collide false, bodies false }
//
// TORN: as for strung(). Its own weight stretches a net or a banner to 1.1, one that hangs between two sides to 1.25, from two corners to 1.3, a big
// one to 1.6: so 1.3 is a net that a blow opens. shear: diagonals, which keep a cloth in shape round a hole. No cell is filled across a rip;
// the threads round it hang on as lines. cut() right after building gives a cloth that is ragged from the start, in a loop too.
// Hands out at(u, out, i): along row i, the last one at i = rows - 1 · cloth (its sim.x, sim.y), pins (their points), cols, rows, cut(), torn(u0, u1, i), moveTo(x, y).

import { takes, wordOf } from '../core/options.js';
import { hash2 } from '../core/rng.js';
import { Z } from '../gfx/depth.js';
import { makeCloth } from '../phys/verlet.js';
import { swing, periodOf, ampOf, instSeed, CT, CLOOP } from '../live/core.js';
import { S, TAU, TOLD, clamp, depthOf, noLoads, passOf, seg, shove, stepSim, stylesOf, tone } from './shared.js';

const OPTIONS = takes('joined', 'box cols rows pins slack fill stripes real'), REAL = takes('joined: real', 'gravity response tear shear collide bodies');

/** A net or a cloth (the header).
 * @param {{ box: ArrayLike<number>, cols?: number, rows?: number, pins?: 'top' | 'corners' | 'sides' | 'four', slack?: number, fill?: boolean, stripes?: number, real?: import('./strung.js').Real & { shear?: boolean } }} o */
export const joined = (o) => ({ ...o, make: sheet });

/** @param {any} h @param {import('./shared.js').Common} q @returns {import('./shared.js').Way} */
function sheet(h, q) {
  OPTIONS(h); REAL(h.real); noLoads('joined', q);
  const { UK, ramp } = q, box = h.box ?? [], O = new Float32Array([box[0] ?? 0, box[1] ?? 0]), w = box[2] ?? 40 * UK, hi = box[3] ?? 30 * UK, held = wordOf('joined: pins', h.pins ?? 'top', ['top', 'corners', 'sides', 'four']), real = h.real ?? {}, seed = instSeed(O[0], O[1], q.seed);
  const cols = clamp(Math.round(h.cols ?? w / 6 + 1), 2, 24), sp = w / (cols - 1), rows = clamp(Math.round(h.rows ?? hi / sp + 1), 2, 24);
  const slack = h.slack ?? (held === 'sides' || held === 'four' ? 0.06 : 0), reach = q.reach ?? 8 * UK, N = cols * rows;
  const cloth = makeCloth(cols, rows, { x: O[0], y: O[1], spacing: sp * (1 + slack), pinTop: held === 'top', pinCorners: held === 'corners', windResponse: (real.response ?? 4) * q.wind * q.gain, gravity: real.gravity ?? 600 * UK, tear: real.tear, shear: !!real.shear, wrap: !!real.collide });
  const sim = cloth.sim, first = cloth.first, wt = new Float32Array(N);
  /** @type {number[]} */ const pl = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const u = c / (cols - 1), v = r / (rows - 1), side = c === 0 || c === cols - 1, i = r * cols + c;
    const pinned = held === 'top' ? r === 0 : held === 'corners' ? r === 0 && side : held === 'sides' ? side : side && (r === 0 || r === rows - 1);
    wt[i] = pinned ? 0 : held === 'top' ? v : held === 'corners' ? Math.max(v, 0.3 * 4 * u * (1 - u)) : held === 'sides' ? 4 * u * (1 - u) : Math.max(4 * u * (1 - u), 4 * v * (1 - v));
    if (pinned) pl.push(i);
  }
  const pins = new Uint16Array(pl), fill = !!h.fill, pass = passOf(q), ST = stylesOf({ ...q, z: depthOf(q, Z.PROP - 0.02) }, 0)[0], stripes = Math.max(1, h.stripes ?? 1), cA = tone(ramp, 0.75), cB = tone(ramp, 0.4);
  const amp = ampOf(hi, q.gain, seed) * 1.5, wv = TAU / periodOf(hi, seed), ph = hash2(seed & 0xffff, 4, 6) * TAU, all = (cols - 1) * rows + cols * (rows - 1), lb = new Float32Array(all * S);
  for (let i = 0; i < all; i++) { lb[i * S + 4] = 1; lb[i * S + 5] = cB; }
  const bounds = new Float32Array(4), none = new Float64Array(0);
  let nl = 0;
  /** rest place of point i (pins sit there for good) */
  const restX = (/** @type {number} */ i) => O[0] + (i % cols) * sp, restY = (/** @type {number} */ i) => O[1] + Math.floor(i / cols) * sp;
  const fit = () => { bounds[0] = O[0] - reach - 6; bounds[1] = O[1] - 4; bounds[2] = w + (reach + 6) * 2; bounds[3] = (rows - 1) * sp * (1 + slack) + 12; };
  const pin = () => { for (let k = 0; k < pins.length; k++) sim.pin(first + pins[k], restX(pins[k]), restY(pins[k])); };
  const settle = () => {
    if (sim.dead) { sim.mend(); for (let i = 0; i < N; i++) if (wt[i] > 0) sim.unpin(first + i); }
    for (let i = 0; i < N; i++) { sim.x[first + i] = sim.px[first + i] = restX(i); sim.y[first + i] = sim.py[first + i] = restY(i); }
    pin(); fit();
  };
  /** the tone of column c of the cells @param {number} c */
  const band = (c) => (Math.floor((c * stripes) / (cols - 1)) & 1 ? cB : cA);
  /** the whole threads as line records: a net's, and those of a torn cloth (under its cells: the loose ones show) */
  const mesh = () => {
    const X = sim.x, Y = sim.y;
    nl = 0;
    if (fill && !sim.dead) return;
    const f = fill ? 0.5 : 0;                                    // the cells' corners are rounded, a net's knots floored
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = first + r * cols + c, x = X[i] + f, y = Y[i] + f;
      if (fill) { const t = band(Math.min(c, cols - 2)); lb[nl * S + 5] = t; if (nl + 1 < all) lb[nl * S + S + 5] = t; }
      if (c + 1 < cols && cloth.thread(c, r, false)) seg(lb, nl++, x, y, X[i + 1] + f, Y[i + 1] + f);
      if (r + 1 < rows && cloth.thread(c, r, true)) seg(lb, nl++, x, y, X[i + cols] + f, Y[i + cols] + f);
    }
  };
  settle(); mesh();
  return {
    kind: 'joined', bounds, count: N, origin: O,
    out: {
      cloth, pins, cols, rows,
      at(/** @type {number} */ u, /** @type {any} */ out, i = 0) {
        const f = clamp(u, 0, 1) * (cols - 1), c = Math.min(cols - 2, Math.floor(f)), k = first + clamp(i, 0, rows - 1) * cols + c, r = f - c;
        out[0] = sim.x[k] + (sim.x[k + 1] - sim.x[k]) * r; out[1] = sim.y[k] + (sim.y[k + 1] - sim.y[k]) * r;
      },
      torn(/** @type {number} */ u0, /** @type {number} */ u1, i = 0) { for (let c = Math.floor(u0 * (cols - 1)); c < u1 * (cols - 1) && c < cols - 1; c++) if (!cloth.thread(c, i, false)) return true; return false; },
      cut(/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) { const k = sim.cut(x0, y0, x1, y1); mesh(); return k; },
      moveTo(/** @type {number} */ x, /** @type {number} */ y) { O[0] = x; O[1] = y; fit(); pin(); },
    },
    step(dt, ctx) {
      const T = ctx.v[CLOOP], X = sim.x, Y = sim.y, low = first + N - cols;
      if (T > 0) {
        const wa = ctx.wind.at(O[0] + w * 0.5, O[1]) * q.wind, t = ctx.v[CT];
        for (let i = 0; i < N; i++) {
          const k = wt[i], lag = 0.5 * k + (i % cols) * 0.07;
          const nx = restX(i) + k * amp * (swing(t - lag, wv, ph, T) * (1 + wa) + wa * 0.6), ny = restY(i) + k * amp * 0.35 * swing(t - lag, wv, ph + 1.7, T);
          if (i >= N - cols) TOLD[1] += Math.abs(nx - X[first + i]) + Math.abs(ny - Y[first + i]);   // the bottom row, as the sim
          X[first + i] = nx; Y[first + i] = ny;
        }
      } else {
        if (ctx.dist.n) TOLD[0] = shove(sim, ctx.dist, bounds, reach, dt);
        if (stepSim(sim, ctx, dt, real, bounds[1] + bounds[3], 400 * UK)) TOLD[2] = 1;
        for (let i = low; i < low + cols; i++) TOLD[1] += Math.abs(X[i] - sim.px[i]) + Math.abs(Y[i] - sim.py[i]);
      }
      mesh();
    },
    draw(b, ps) {
      if (ps !== pass) return;
      b.style(ST);
      if (q.own) { q.own(b, 0, rows, ps); return; }
      if (nl) b.lines(lb, nl);
      if (!fill) return;
      const X = sim.x, Y = sim.y, torn = sim.dead > 0;
      for (let r = 0; r + 1 < rows; r++) for (let c = 0; c + 1 < cols; c++) {
        if (torn && !cloth.whole(c, r)) continue;
        const i = first + r * cols + c, j = i + cols;
        b.quad(Math.round(X[i]), Math.round(Y[i]), Math.round(X[i + 1]), Math.round(Y[i + 1]), Math.round(X[j + 1]), Math.round(Y[j + 1]), Math.round(X[j]), Math.round(Y[j]), band(c));
      }
    },
    rest() { settle(); mesh(); },
    state: { sim, live: new Float64Array(1), now: none, drawn: none, lay: mesh, get() {}, set() {} },
  };
}
