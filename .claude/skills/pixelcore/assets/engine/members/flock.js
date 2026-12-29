// @ts-check
// members/flock — THE RULES by which many keep apart, take on each other's heading and stay together, and the solver that flies them. The ways that
// keep a shape run on it (rules of createMembers); alone it does for a few with one goal and no shape: a handful, or ten thousand.
//
//   const F = createFlock({ n: 9, x: 380, y: 240, spread: 12 });
//   flockStep(F, dt, { goal: [380, 230], orbit: 22, maxSpeed: 40, t });      // every tick; draw them at F.x, F.y, along F.vx, F.vy
//   flockStep(F, dt, { goal: home, apart: 9, align: 0.4, cohere: 1.2, solid: (x, y) => map.solidAt(x, y), fear: F.fear, t });
//
// RULES, of flockStep and, as `rules`, of createMembers with folding, streaming, ranked, wheeling, roaming or shaped (the number after the bar)
//   apart 7 | 0      px they keep from their neighbours · separate 14 | 10: how firmly
//   align 0          0 .. 1: the share of its speed one takes from those around it · cohere 0: 1/s, how fast it closes on their middle
//   radius 24 | 14   px: how far "around it" reaches
//   hold 3           1/s: how fast one closes on its place
//   maxSpeed 60 | 2.4 x their speed      px/s · accel 520 | 9 x their speed: px/s2, how hard they turn · noise 40 | 0: px/s2 of wavering
// and of createMembers alone
//   scare 34         px round the bodies and impacts of life.actor and life.impact at which they part and bolt; 0: nothing scares them
//   rim              .26 .. .95 of the radius of a hole (about .4): how far beyond its edge they come to go who would have grazed it. The wider
//                    the band, the farther out the others make room for them, up to 1 / (1 - sqrt(rim)) radii
//   solid true       the collider's walls stop them, and no home lies inside one
//
// FLOCKSTEP takes besides
//   goal [x, y]      where they want to go · orbit px: they circle it at this distance
//   places           { x, y, vx, vy }: a place for each, and how fast it moves, in place of the one goal
//   n  only the first n of them · t  s, for the wavering · solid (x, y) => boolean · fear  0 .. 1 for each: up to twice the speed, three
//   times the steering
// Decide what they want every few ticks, not one by one. From FLOCK_GRID of them on, those near are found on a grid: 10,000 are fine.
// airOf(F) is the air they carry along, for whatever reads a wind. Nothing is allocated per tick. px defaults follow the frame (core/scale.js).

import { unitOf } from '../core/scale.js';
import { hash1 } from '../core/rng.js';
import { takes } from '../core/options.js';

const TAU = Math.PI * 2, NEW = takes('createFlock', 'n x y spread seed');
/** what `rules` takes with a way that keeps a shape */
const RULES = takes('flock', 'apart separate align cohere radius hold maxSpeed accel noise scare rim solid');
/** Refuses a rule there is not. @param {any} rules */
export const checkRules = (rules) => RULES(rules);
const OPTIONS = takes('flockStep', 'goal orbit places n t fear solid apart separate align cohere radius hold maxSpeed accel noise');

/**
 * @typedef {Object} Flock
 * @property {number} n
 * @property {Float32Array} x @property {Float32Array} y @property {Float32Array} vx @property {Float32Array} vy
 * @property {Float32Array} ph   0..1 for each (its wavering, its wing beat)
 * @property {any} [g]           scratch of flockStep (the neighbour grid)
 * @property {any} [asked]       the options it was last asked with: another object is looked at once
 */

/** Where they are and how fast they go, all of them within `spread` px of (x, y). @param {{ n?: number, x?: number, y?: number, spread?: number, seed?: number }} [o] @returns {Flock} */
export function createFlock(o = {}) {
  NEW(o);
  const { n = 9, x = 0, y = 0, spread = 12, seed = 1 } = o, F = { n, x: new Float32Array(n), y: new Float32Array(n), vx: new Float32Array(n), vy: new Float32Array(n), ph: new Float32Array(n) };
  for (let i = 0; i < n; i++) {
    F.x[i] = x + (hash1(i, seed) - 0.5) * 2 * spread;
    F.y[i] = y + (hash1(i, seed + 1) - 0.5) * 2 * spread;
    F.ph[i] = hash1(i, seed + 2);
  }
  return F;
}

/**
 * The rules (the header) as flockStep takes them.
 * @typedef {{ goal?: ArrayLike<number>, orbit?: number, maxSpeed?: number, accel?: number, apart?: number, separate?: number, noise?: number, t?: number,
 *   solid?: ((x: number, y: number) => boolean) | null, n?: number, align?: number, cohere?: number, radius?: number, hold?: number, fear?: Float32Array | null,
 *   places?: { x: Float32Array, y: Float32Array, vx: Float32Array, vy: Float32Array } | null }} FlockRules
 */

/** boids from which the neighbour grid is built; below it every pair is looked at (cheaper, and no scratch arrays) */
export const FLOCK_GRID = 64;
/** pairs one boid looks at, at most: a crush costs no more than a crowd */
const PAIRS = 32;
/** cells a side of the coarse grid that holds the averages */
const MEAN = 64;

/** The solver's scratch, made on the first tick that needs it and kept on the flock. @param {Flock} F */
function flockScratch(F) {
  let bits = 5;
  while (bits < 8 && 1 << (2 * bits) < F.n) bits++;
  return F.g = {
    bits, start: new Int32Array((1 << (2 * bits)) + 1), cell: new Int32Array(F.n),
    x: new Float32Array(F.n), y: new Float32Array(F.n), id: new Int32Array(F.n),
    mean: new Float32Array(MEAN * MEAN * 5), blur: new Float32Array(MEAN * MEAN * 5), at: new Float64Array(3), w: 0, h: 0,
  };
}

/** Sort the first n boids by cell (cells `size` px, wrapped into a fixed table) with one counting sort. */
function sortFlock(/** @type {Flock} */ F, /** @type {any} */ G, /** @type {number} */ n, /** @type {number} */ size) {
  const { start, cell, x: SX, y: SY, id } = G, X = F.x, Y = F.y, inv = 1 / size, bits = G.bits, mask = (1 << bits) - 1;
  start.fill(0);
  for (let i = 0; i < n; i++) {
    const c = ((Math.floor(Y[i] * inv) & mask) << bits) | (Math.floor(X[i] * inv) & mask);
    cell[i] = c; start[c]++;
  }
  let sum = 0;
  for (let c = 0; c < start.length; c++) { sum += start[c]; start[c] = sum; }
  for (let i = n - 1; i >= 0; i--) { const k = --start[cell[i]]; SX[k] = X[i]; SY[k] = Y[i]; id[k] = i; }   // stable: by index inside a cell
}

/** Sums of count, velocity and place per coarse cell over the first n boids, blurred 3 × 3: what a boid sees around it. */
function meanFlock(/** @type {Flock} */ F, /** @type {any} */ G, /** @type {number} */ n, /** @type {number} */ radius) {
  const X = F.x, Y = F.y, VX = F.vx, VY = F.vy, M = G.mean, B = G.blur;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = X[i], y = Y[i];
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const size = Math.max(radius / 1.5, 1, (x1 - x0) / (MEAN - 2), (y1 - y0) / (MEAN - 2)), inv = 1 / size;
  const w = Math.floor((x1 - x0) * inv) + 1, h = Math.floor((y1 - y0) * inv) + 1, row = w * 5, end = row * h;
  M.fill(0, 0, end);
  for (let i = 0; i < n; i++) {
    const x = X[i] - x0, y = Y[i] - y0, c = (Math.floor(y * inv) * w + Math.floor(x * inv)) * 5;
    M[c]++; M[c + 1] += VX[i]; M[c + 2] += VY[i]; M[c + 3] += x; M[c + 4] += y;
  }
  for (let c = 0; c < end; c += row) for (let k = 0; k < row; k++) {
    B[c + k] = M[c + k] + (k >= 5 ? M[c + k - 5] : 0) + (k < row - 5 ? M[c + k + 5] : 0);
  }
  for (let k = 0; k < end; k++) M[k] = B[k] + (k >= row ? B[k - row] : 0) + (k < end - row ? B[k + row] : 0);
  G.at[0] = x0; G.at[1] = y0; G.at[2] = inv; G.w = w; G.h = h;
}

/**
 * One tick for every one: it seeks or circles the goal (or keeps its own place) + keeps apart (`(apart − d) · separate` inside `apart`) + the
 * heading and the middle of its neighbours (`align`, `cohere`) + a wavering, steered by `accel` at most, `maxSpeed` at most.
 * @param {Flock} F @param {number} dt @param {FlockRules} p
 */
export function flockStep(F, dt, p) {
  if (F.asked !== p) { OPTIONS(p); F.asked = p; }
  const UK = unitOf();                                      // px defaults at 640 × 360, following the frame (core/scale.js)
  const maxV = p.maxSpeed ?? 60 * UK, acc = p.accel ?? 520 * UK, sd = p.apart ?? Math.max(2, 7 * UK), sk = p.separate ?? 14, nz = p.noise ?? 40 * UK, t = p.t ?? 0;
  const orbit = p.orbit ?? 0, tx = p.goal ? p.goal[0] : 0, ty = p.goal ? p.goal[1] : 0, n = Math.min(F.n, p.n ?? F.n), solid = p.solid ?? null;
  const align = p.align ?? 0, cohere = p.cohere ?? 0, hold = p.hold ?? 3, fear = p.fear ?? null, at = p.places ?? null;
  const GX = at ? at.x : null, GY = at ? at.y : F.y, GVX = at ? at.vx : F.vx, GVY = at ? at.vy : F.vy, X = F.x, Y = F.y, VX = F.vx, VY = F.vy, PH = F.ph;
  const crowd = align > 0 || cohere > 0, grid = n >= FLOCK_GRID && sd > 0;
  const G = crowd || grid ? F.g ?? flockScratch(F) : null;
  if (grid) sortFlock(F, G, n, sd);
  if (crowd) meanFlock(F, G, n, p.radius ?? 24 * UK);
  const start = G ? G.start : null, SX = G ? G.x : X, SY = G ? G.y : Y, id = G ? G.id : null, bits = G ? G.bits : 0, mask = (1 << bits) - 1, inv = 1 / sd;
  const M = G ? G.mean : X, mx0 = G ? G.at[0] : 0, my0 = G ? G.at[1] : 0, mi = G ? G.at[2] : 0, mw = G ? G.w : 0;
  for (let i = 0; i < n; i++) {
    const x = X[i], y = Y[i], f = fear ? fear[i] : 0, top = maxV * (1 + f), rush = 1 + 2 * f;
    let gx, gy;
    if (GX) {
      gx = (GX[i] - x) * hold * rush + GVX[i]; gy = (GY[i] - y) * hold * rush + GVY[i];
      const g = Math.sqrt(gx * gx + gy * gy);
      if (g > top) { gx *= top / g; gy *= top / g; }
    } else {
      const dx = tx - x, dy = ty - y, d = Math.sqrt(dx * dx + dy * dy) || 1;
      if (orbit > 0) {
        const radial = (d - orbit) / orbit;          // inward when outside the ring
        gx = (dx / d) * radial * maxV - (dy / d) * maxV;
        gy = (dy / d) * radial * maxV + (dx / d) * maxV;
      } else { gx = (dx / d) * maxV; gy = (dy / d) * maxV; }
    }
    if (crowd) {
      const c = (Math.floor((y - my0) * mi) * mw + Math.floor((x - mx0) * mi)) * 5, k = 1 / M[c];
      gx += (M[c + 1] * k - gx) * align + (M[c + 3] * k - (x - mx0)) * cohere;
      gy += (M[c + 2] * k - gy) * align + (M[c + 4] * k - (y - my0)) * cohere;
    }
    let sx = 0, sy = 0;
    if (grid) {
      const cx = Math.floor(x * inv), cy = Math.floor(y * inv), a = (cx - 1) & mask, b = (cx + 1) & mask, back = i & 1;
      let left = PAIRS;
      for (let r = 0; r < 3 && left > 0; r++) {
        const row = ((cy + (r === 0 ? 0 : (r === 1) === (back === 1) ? 1 : -1)) & mask) << bits;
        for (let part = a <= b ? 1 : 0; part < 2 && left > 0; part++) {       // two parts where the row wraps round the table
          const lo = start[row | (part && a > b ? 0 : a)], hi = start[(row | (part ? b : mask)) + 1];
          for (let j = lo; j < hi && left > 0; j++) {
            const k = back ? lo + hi - 1 - j : j;            // every other boid reads backwards: a cut list favours no side
            if (id[k] === i) continue;
            left--;
            const ex = x - SX[k], ey = y - SY[k], e2 = ex * ex + ey * ey;
            if (e2 < sd * sd && e2 > 1e-6) { const e = Math.sqrt(e2); sx += (ex / e) * (sd - e) * sk; sy += (ey / e) * (sd - e) * sk; }
          }
        }
      }
    } else if (sd > 0) {
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const ex = x - X[j], ey = y - Y[j];
        const e2 = ex * ex + ey * ey;
        if (e2 < sd * sd && e2 > 1e-6) { const e = Math.sqrt(e2); sx += (ex / e) * (sd - e) * sk; sy += (ey / e) * (sd - e) * sk; }
      }
    }
    let wantX = gx + sx, wantY = gy + sy;
    if (nz !== 0) {
      wantX += Math.sin(t * 5.1 + PH[i] * TAU) * nz * 0.25;
      wantY += Math.cos((PH[i] + t * 0.8) * TAU) * nz * 0.25;
    }
    let dx = wantX - VX[i], dy = wantY - VY[i];
    const dv = Math.sqrt(dx * dx + dy * dy), lim = acc * dt * rush;
    if (dv > lim) { dx *= lim / dv; dy *= lim / dv; }
    VX[i] += dx; VY[i] += dy;
    const v = Math.sqrt(VX[i] * VX[i] + VY[i] * VY[i]);
    if (v > top) { VX[i] *= top / v; VY[i] *= top / v; }
    const nx = x + VX[i] * dt, ny = y + VY[i] * dt;
    if (solid) {
      if (!solid(nx, y)) X[i] = nx; else VX[i] = -VX[i] * 0.3;
      if (!solid(X[i], ny)) Y[i] = ny; else VY[i] = -VY[i] * 0.3;
    } else { X[i] = nx; Y[i] = ny; }
  }
}

/** half of their speed is in the air where so many are near */
const HALF = 4;
/**
 * The air (the water) they carry along, as anything that reads a wind takes it: air(x, y, out) puts the px/s at (x, y) into out: the mean speed of
 * those near there, the more of it the more they are (half of it with four). Reckoned once a tick, when somebody asks: call `moved()` when they have moved.
 * @param {{ x: Float32Array, y: Float32Array, vx: Float32Array, vy: Float32Array }} F @param {() => number} count how many of them @param {number} [radius] px (24)
 */
export function airOf(F, count, radius) {
  /** @type {any} */ let G = null;
  let old = true;
  const air = (/** @type {number} */ x, /** @type {number} */ y, /** @type {any} */ out) => {
    const n = count();
    out[0] = out[1] = 0;
    if (!n) return;
    if (!G) G = flockScratch(/** @type {any} */ ({ n: 1 }));
    if (old) { old = false; meanFlock(/** @type {any} */ (F), G, n, radius ?? 24 * unitOf()); }
    const cx = Math.floor((x - G.at[0]) * G.at[2]), cy = Math.floor((y - G.at[1]) * G.at[2]);
    if (cx < 0 || cy < 0 || cx >= G.w || cy >= G.h) return;
    const c = (cy * G.w + cx) * 5, k = 1 / (G.mean[c] + HALF);
    out[0] = G.mean[c + 1] * k; out[1] = G.mean[c + 2] * k;
  };
  air.moved = () => { old = true; };
  return air;
}
