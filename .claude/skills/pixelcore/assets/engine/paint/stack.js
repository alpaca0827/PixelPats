// @ts-check
// paint/stack — a SOLID that can turn: a small volume (a ship, a car, a tower, a turret) baked as pixel art seen from
// a fixed height, once for every step of a full turn. Every px of every step is worked out from the volume itself:
// nothing is a turned copy of a bitmap, so an edge comes out as the clean stair of its own slope at each step, and
// every px has the normal of the solid, turned with it: sun, lamps and global light shade it as a round body.
//
//   const HULL = [0x2a2f3a, 0x46506a, 0x6d7c98, 0xa3b3c4];                          // your ramp, dark to light
//   const ship = bakeStack({ w: 40, d: 16, h: 14, ramp: HULL, steps: 32,
//     at: (x, y, z) => {                                                            // tone index, or -1 for air
//       const u = (x - 20) / 20, v = (y - 8) / 8, half = 1 - u * u;                 // a boat hull: narrower to the ends
//       if (z < 7) return v * v < half * (0.4 + 0.6 * z / 7) ? (z < 2 ? 0 : 2) : -1;
//       return x > 16 && x < 26 && v * v < 0.3 ? 3 : -1; } });                      // the cabin
//   const kit = life.add(createStackProp({ stack: ship, layer: buffers.play, name: 'play', x: 200, y: 140 }));
//   kit.turnTo(45);                                                                 // live/stack.js: the prop that turns
//
// THE VOLUME. A box w × d × h px: x runs right, y toward the viewer (the front face is y = d), z up from the ground.
// `at(x, y, z)` answers what stands at a point of it: the index of a tone in `ramp`, or a 0xRRGGBB colour when there
// is no `ramp`; -1 = air. It is asked at FRACTIONAL points (0 <= x < w ...), so write shapes as formulas; for a grid of
// your own (a slice per level, a voxel model) index it with x | 0, y | 0, z | 0. It must answer the same for the same
// point (hash2, not chance). Or give `height: (x, y) => h` instead: solid from the ground up to that height (0 = nothing),
// coloured by `tone: (x, y, z, top) => index` (default: the middle tone of the ramp).
//   steps   steps in a full turn (32). 16 reads for a small prop, 32 for one 30 px and wider. For a steady turn pick a
//           count that divides the frames of one turn (live/painted.js loopAngles), else the turn limps
//   pitch   how far the view looks down, radians: 0 = from the side, 0.55 (default) = the usual game view,
//           PI / 2 = straight from above (top-down)
//   pivot   [x, y, z] the point it turns about and stands on: [w / 2, d / 2, 0]
//   round   px over which an edge of the solid is rounded for the light (1.25): 0.75 = crisp machinery, 2 = soft
//   emis    (x, y, z) => 0..255: glow of the px at that point (lit windows, engines)
//   z, occ  depth and occluder byte of every px (Z.PROP, 0). occ OCC_CAST makes a big body cast a sun shadow and block
//           lamps (gfx/pixelbuf.js); createStackProp's `z` puts it at another depth
//   mat     material of every px (gfx/material.js props, e.g. { gloss: 0.6 })
//
// Yaw is in degrees, + = clockwise seen from above: at 90 what pointed right points at the viewer.
// Returned: { steps, artAt(k) (the art of step k, cut to the px it fills, baked on first use and kept), prepare() (bake them
//   all now), project(dx, dy, dz, yaw, out) (where a point `dx, dy, dz` px from the pivot is on screen, px from the pivot),
//   box [left, top, right, bottom], the px round the pivot that the steps fill between them (asking for it bakes every
//   step, as prepare() does), w, d, h, pitch, pivot }
//
// COST. One step of a 40 × 16 × 14 ship takes about a millisecond the first time it shows and about 15 KB. Call
// prepare() while the scene loads when it will turn through many steps in play.
// LIMITS. Turns about the upright axis only (it does not roll or pitch; createStackProp's `tilt` rocks it by a
// whole-px shear). The underside is never seen. Parts thinner than half a px may be missed. Colours are the ramp's,
// flat: light comes from the engine, never from `at`.

import { takes } from '../core/options.js';
import { PixelBuf } from '../gfx/pixelbuf.js';
import { Z } from '../gfx/depth.js';

const DEG = Math.PI / 180;
/** px between two looks along a sight line; the hit is then narrowed down by halving */
const MARCH = 0.5, HALVE = 5;
/** every point is asked this far off its place, so an edge that runs exactly through px centres falls on one side */
const NUDGE = 1e-5;
/** the 26 directions the normal is felt out in, as unit vectors (x, y, z per entry) */
const DIRS = (() => {
  const a = [];
  for (let z = -1; z <= 1; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    if (!x && !y && !z) continue;
    const l = Math.sqrt(x * x + y * y + z * z);
    a.push(x / l, y / l, z / l);
  }
  return Float64Array.from(a);
})();

/**
 * @typedef {Object} StackOpts
 * @property {number} w @property {number} d @property {number} h   the box, px (x right, y toward the viewer, z up)
 * @property {(x: number, y: number, z: number) => number} [at]     tone index into `ramp` (or a colour), -1 = air
 * @property {(x: number, y: number) => number} [height]            instead of `at`: solid up to this height
 * @property {(x: number, y: number, z: number, top: number) => number} [tone]   with `height`: its tone index
 * @property {ArrayLike<number>} [ramp]                             0xRRGGBB, dark to light
 * @property {number} [steps] @property {number} [pitch] @property {ArrayLike<number>} [pivot] @property {number} [round]
 * @property {(x: number, y: number, z: number) => number} [emis] @property {number} [z] @property {number} [occ]
 * @property {number | import('../gfx/material.js').LightProps | null} [mat]
 *
 * @typedef {PixelBuf & { pivot: number[] }} StepArt
 * @typedef {{ kind: 'stack', steps: number, w: number, d: number, h: number, pitch: number, pivot: number[],
 *   readonly box: Int32Array, grid: number[], reach: number, artAt: (k: number) => StepArt, prepare: () => Stack,
 *   project: (dx: number, dy: number, dz: number, yaw: number, out: Float32Array | number[]) => Float32Array | number[] }} Stack
 */

const OPTIONS = takes('bakeStack', 'w d h at height tone ramp steps pitch pivot round emis z occ mat');

/**
 * A volume baked into every step of a full turn (see the head of this file).
 * @param {StackOpts} o @returns {Stack}
 */
export function bakeStack(o) {
  OPTIONS(o);
  const w = +o.w, d = +o.d, h = +o.h;
  if (!(w > 0 && d > 0 && h > 0 && w <= 512 && d <= 512 && h <= 512)) throw new Error(`bakeStack: w, d, h must be sizes in px, 1 to 512 (got ${o.w}, ${o.d}, ${o.h})`);
  const steps = Math.max(1, Math.round(o.steps ?? 32)), pitch = o.pitch ?? 0.55;
  if (!(pitch >= 0 && pitch <= Math.PI / 2 + 1e-9)) throw new Error(`bakeStack: pitch is in radians, 0 (from the side) to PI / 2 (from above); got ${o.pitch}`);
  const ramp = o.ramp && o.ramp.length ? o.ramp : null, nr = ramp ? ramp.length : 0;
  /** @type {(x: number, y: number, z: number) => number} */ let at;
  if (typeof o.at === 'function') at = o.at;
  else if (typeof o.height === 'function') {
    const hf = o.height, tf = o.tone, mid = nr >> 1;
    if (!tf && !ramp) throw new Error('bakeStack: `height` needs a `ramp`, or a `tone` that answers colours');
    at = (x, y, z) => { const top = hf(x, y); return top > 0 && z < top ? (tf ? tf(x, y, z, top) : mid) : -1; };
  } else throw new Error('bakeStack: give the volume as `at(x, y, z)` (tone index or -1) or as `height(x, y)`');
  const pv = o.pivot, pvx = pv ? +pv[0] : w / 2, pvy = pv ? +pv[1] : d / 2, pvz = pv && pv.length > 2 ? +pv[2] : 0;
  const rad = Math.max(0.25, Math.min(8, o.round ?? 1.25)), emis = o.emis ?? null, depth = o.z ?? Z.PROP, occ = o.occ ?? 0, mat = o.mat ?? null;
  const sp = Math.sin(pitch), cp = pitch >= Math.PI / 2 ? 0 : Math.cos(pitch);
  // px centres sit half a px off the pivot when the box is an even number of px across (then it stays symmetric)
  const gx = Math.round(w) % 2 ? 0 : 0.5, gy = Math.round(d) % 2 ? 0 : 0.5;

  /** is there anything at a point of the volume (below the ground counts as the ground: nobody sees the underside) */
  const solid = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => x >= 0 && y >= 0 && x < w && y < d && z < h && at(x, y, z < 0 ? 0 : z) >= 0;
  const colorOf = (/** @type {number} */ t, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => {
    if (!ramp) return t;
    const i = Math.floor(t);
    if (!(i < nr)) throw new Error(`bakeStack: at(${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)}) answered tone ${t}; the ramp has ${nr} (0 to ${nr - 1})`);
    return ramp[i];
  };

  /** @param {number} k @returns {StepArt} */
  const bake = (k) => {
    const q = (k * 360) / steps, quarter = q % 90 === 0 ? q / 90 : -1;
    const c = quarter >= 0 ? [1, 0, -1, 0][quarter] : Math.cos(q * DEG), s = quarter >= 0 ? [0, 1, 0, -1][quarter] : Math.sin(q * DEG);
    // the box of this step on screen, px round the pivot
    let X0 = Infinity, X1 = -Infinity, Y0 = Infinity, Y1 = -Infinity;
    for (let n = 0; n < 4; n++) {
      const dx = (n & 1 ? w : 0) - pvx, dy = (n & 2 ? d : 0) - pvy, X = dx * c - dy * s, Y = (dx * s + dy * c) * sp;
      X0 = Math.min(X0, X); X1 = Math.max(X1, X); Y0 = Math.min(Y0, Y - (h - pvz) * cp); Y1 = Math.max(Y1, Y + pvz * cp);
    }
    const x0 = Math.floor(X0 - gx), x1 = Math.ceil(X1 - gx), y0 = Math.floor(Y0 - gy), y1 = Math.ceil(Y1 - gy);
    const art = /** @type {StepArt} */ (new PixelBuf(x1 - x0 + 1, y1 - y0 + 1));
    art.pivot = [-x0, -y0];
    art.brush({ z: depth, occ, emis: 0, nx: 0, ny: 0, mat });
    let i0 = art.w, i1 = 0, j0 = art.h, j1 = 0;                 // the px it fills
    // along a sight line (toward the viewer, step t): x, y, z change by bx, by, bz per px
    const bx = cp * s, by = cp * c, bz = sp;
    for (let j = 0; j < art.h; j++) for (let i = 0; i < art.w; i++) {
      const sx = i + x0 + gx, sy = j + y0 + gy, Y = sy * sp;
      const ax = pvx + sx * c + Y * s + NUDGE, ay = pvy - sx * s + Y * c + NUDGE, az = pvz - sy * cp + NUDGE;
      // where the line is inside the box
      let t0 = -Infinity, t1 = Infinity;
      if (bx > 1e-12 || bx < -1e-12) { const a = -ax / bx, b = (w - ax) / bx; t0 = Math.max(t0, a < b ? a : b); t1 = Math.min(t1, a < b ? b : a); } else if (ax < 0 || ax >= w) continue;
      if (by > 1e-12 || by < -1e-12) { const a = -ay / by, b = (d - ay) / by; t0 = Math.max(t0, a < b ? a : b); t1 = Math.min(t1, a < b ? b : a); } else if (ay < 0 || ay >= d) continue;
      if (bz > 1e-12) { const a = -az / bz, b = (h - az) / bz; t0 = Math.max(t0, a < b ? a : b); t1 = Math.min(t1, a < b ? b : a); } else if (az < 0 || az >= h) continue;
      if (!(t1 > t0)) continue;
      // from the viewer's end inward: the first look that finds something
      let t = t1 - 1e-6, air = t1, found = false;
      for (;;) {
        if (solid(ax + bx * t, ay + by * t, az + bz * t)) { found = true; break; }
        air = t;
        if (t <= t0) break;
        t = t - MARCH > t0 ? t - MARCH : t0;
      }
      if (!found) continue;
      let hit = t;
      for (let n = 0; n < HALVE; n++) { const m = (hit + air) / 2; if (solid(ax + bx * m, ay + by * m, az + bz * m)) hit = m; else air = m; }
      const x = ax + bx * hit, y = ay + by * hit, z = az + bz * hit < 0 ? 0 : az + bz * hit;
      // the normal: away from where the solid is, felt out `rad` px round the hit
      let gxv = 0, gyv = 0, gzv = 0;                          // volume axes: x, y, up
      for (let n = 0; n < 78; n += 3) {
        const u = DIRS[n], v = DIRS[n + 1], e = DIRS[n + 2];
        if (solid(x + u * rad, y + v * rad, z + e * rad)) { gxv -= u; gyv -= v; gzv -= e; }
      }
      // turned with the step, then seen from the view: right, down the screen, toward the viewer
      const NX = gxv * c - gyv * s, NY = gxv * s + gyv * c, ny = NY * sp - gzv * cp, nz = Math.max(0, NY * cp + gzv * sp);
      const l = Math.sqrt(NX * NX + ny * ny + nz * nz);
      art.nx = l > 1e-6 ? Math.round((NX / l) * 127) + 128 : 128;
      art.ny = l > 1e-6 ? Math.round((ny / l) * 127) + 128 : 128;
      if (emis) { const e = emis(x, y, z); art.emis = e > 255 ? 255 : e > 0 ? e | 0 : 0; }
      art.put(i, j, colorOf(at(x, y, z), x, y, z));
      if (i < i0) i0 = i; if (i >= i1) i1 = i + 1; if (j < j0) j0 = j; j1 = j + 1;
    }
    if (i1 === 0) i0 = j0 = 0;                                   // nothing there: one empty px
    if (i1 - i0 === art.w && j1 - j0 === art.h) return art;
    const cut = /** @type {StepArt} */ (new PixelBuf(Math.max(1, i1 - i0), Math.max(1, j1 - j0)));
    cut.blit(art, -i0, -j0); cut.pivot = [-x0 - i0, -y0 - j0];
    return cut;
  };

  /** @type {Array<StepArt | null>} */ const cache = new Array(steps).fill(null);
  const artAt = (/** @type {number} */ k) => { const i = ((Math.round(k) % steps) + steps) % steps; return cache[i] || (cache[i] = bake(i)); };
  let far = 0;                                                  // how far the farthest corner of the plan sweeps
  for (let n = 0; n < 4; n++) far = Math.max(far, Math.hypot((n & 1 ? w : 0) - pvx, (n & 2 ? d : 0) - pvy));
  /** @type {Int32Array | null} */ let box = null;
  /** @type {Stack} */
  const stack = {
    kind: 'stack', steps, w, d, h, pitch, pivot: [pvx, pvy, pvz], grid: [gx, gy], artAt,
    /** px from the pivot that no step goes beyond, sideways (no bake needed to know it) */
    reach: Math.ceil(far) + 1,
    get box() {
      if (box) return box;
      box = Int32Array.of(0, 0, 0, 0);
      for (let k = 0; k < steps; k++) {
        const a = artAt(k), x = -a.pivot[0], y = -a.pivot[1];
        box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x + a.w - 1); box[3] = Math.max(box[3], y + a.h - 1);
      }
      return box;
    },
    prepare() { for (let i = 0; i < steps; i++) artAt(i); return stack; },
    project(dx, dy, dz, yaw, out) {
      const a = yaw * DEG, cs = Math.cos(a), sn = Math.sin(a);
      out[0] = dx * cs - dy * sn; out[1] = (dx * sn + dy * cs) * sp - dz * cp;
      return out;
    },
  };
  return stack;
}
