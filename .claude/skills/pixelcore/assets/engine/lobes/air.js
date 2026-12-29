// @ts-check
// lobes/air — a way of lobes.js: IT IS CARRIED BY AIR THAT IS REALLY SIMULATED. Heat rises, eddies roll up, shelves and walls turn the air aside, a runner drags it
// along, a blast pushes it apart; the mass is a pool of lumps riding on it, drawn on the GPU as overlapping lobes into a live layer (r.addLiveLayer), in your
// colours and with normals: bright on the side of the key or a lamp, dark under a roof, and in the shade of its own mass where the key has to pass through it.
//
//   const smoke = life.add(createLobes({ moves: air({ box: [0, 40, 640, 272], solids: collider, renderer: r }), colors: [ASH[4], ASH[5], ASH[6]] }));
//   smoke.source({ x: 163, y: 222, r: 8, vy: -46 });             // runs until .on = false; level: (t) => pulse(t, 8, 3) runs it on a clock
//   smoke.splat(300, 280, 30, 0, -30, 1.4, 1.3);                 // one blast
//   ps.update(dt, collider, smoke.wind);                         // sparks and leaves drift in its air; or give smoke.wind to anything that takes `push`
//
// WHEN. Where it meets things: a shelf, a wall, a runner, a blast, fire that lights the room. What only has to rise and loop: rise(); what lies in hollows: lie().
//
// air({ ... })
//   box        [x, y, w, h], required: where air moves and the mass can be, px (snapped to whole cells). Leave room round it: near its edge the mass thins
//              out. Air flows in and out there freely
//   hot        glow colours, coolest first: the coolest shows as given, the hottest burns; a step out of `colors` does not glow, so [ASH[6], RED, ORANGE, GOLD]
//              is warm smoke that reddens. It lights the scene with one steady lamp (life.lights), light 1: its strength. Without: heat only lifts
//   smooth 0   0 … 1, how the heat runs from lobe to lobe. 0: every lobe has a share of its own (coals, a rolling fireball); 1: one heat for the whole, in even bands
//   solids     solidAt(x, y): what the air flows round; else the one of createLife. Read again a few rows a tick (all once a second); kit.solids() reads it now
//   renderer   r. Without it the layer is made on the first life.lights(r) · name   of its layer
//   buoy 110   px/s² a heat of 1 rises with · vort .3   how hard eddies are kept rolling, 0 … 1 · fade .18   share of a lump lost a second: inside a mass it lasts
//              1 / fade s, alone about half of that · cool .55   share of the heat lost a second · size 20   px, the radius a lump grows to
//   cell 4     px of a grid cell · iters 16   pressure sweeps a tick · max 640   lumps; a new one past that takes the place of the thinnest
// Of what every way takes: colors thin → dense, 1 to 8 steps of ONE ramp (the step nearest to the backdrop first) · edge: where little is left lobes
//   of it are gone (opens, strands) or drawn out into tongues: upward, or the way of a push given in numbers (torn), or each its own (frayed) · inside: how much its lobes show, and how dark its own shade is · wind 1 share of the wind that carries it · push:
//   that wind · z .44: behind actors and terrain, before props and the back wall · plane: box is then px of that layer · seed · unit
//
// HANDS OUT
//   splat(x, y, r, vx, vy, dens, heat)   once: the disc takes the velocity (px/s) and is filled up to `dens` (1 = thick, 2 lasts twice as long, 0 = a push of air
//                          alone). heat 1 = a chimney, 1.3 = fire. What is hot takes room, so a blast blows itself up
//   source({ x, y, r, vx, vy, dens, heat, on, level })   a splat a tick; the object it returns may be written, .remove() ends it. level: a function of the second
//                          or what has a level: under .02 it is shut, under .5 it gives a third of it
//   wind(x, y, out)        the air's own speed, px/s; 0 outside the box · covers(x, y) 0 clear … 1 thick · puffs, reset(), dispose() (takes the layer off)
// Bodies and impacts of the manager (life.actor, life.impact) move the air.
//
// LOOPS. It is simulated, so in createLife({ loop }) it stands still: hand it to createStitch({ T, blend }), with a looping wind. A blast that is gone before the
// loop ends closes exactly. A steady plume comes back in another shape: give it a blend of 4 s or more (`settle` is a lump's whole life).
// COST. About .5 ms a tick for a whole 640 × 360 view full of moving air; clear air at rest costs nothing. The same on every quality tier. LIMITS. Two fires far
// apart in one box cost all the air between them: make two. It throws no shadow but a short one, and does not stop lamp light.

import { takes } from '../core/options.js';
import { levelOf } from '../core/plugs.js';
import { hash2 } from '../core/rng.js';
import { DEPTH, zToByte } from '../gfx/depth.js';
import { createProgram, createTexture } from '../gfx/gl.js';
import { spreadThreshold } from '../gfx/passes/lut.js';
import { instSeed, onPlane, CLOOP, CT, DSTRIDE, D_IMPACT } from '../live/core.js';
import { airOf, clamp, noUse, traitsOf } from './shared.js';

const OPTIONS = takes('air', 'box hot smooth cell iters buoy vort fade cool size max solids renderer light name');

/** floats of a puff: x, y (cells), radius (cells), mass 0..1, heat, turn (rad), age (ticks), depth 0..1 */
const PF = 8, PX = 0, PY = 1, PR = 2, PM = 3, PH = 4, PT = 5, PA = 6, PZ = 7;
/** floats before the puffs in what is drawn: x, y (px) and level of the light its heat gives, unused */
const LF = 4;
const TICK = 1 / 60;
/** cells of air moved round the smoke, and the density from which packed smoke pushes apart */
const MARGIN = 10, PACKED = 1.5;
/** rotation by the golden angle, as numbers (no sine in the simulation) */
const GC = -0.7373688780783197, GS = 0.6754902942615238;
/** how many were made: each names a layer of its own */
let made = 0;

/**
 * @typedef {{ x: number, y: number, r: number, vx: number, vy: number, dens: number, heat: number, on: boolean, level?: any,
 *   remove: () => void }} Source   writable while it runs
 */

/**
 * It is carried by air that is really simulated: a way of createLobes (the header).
 * @param {{ box: ArrayLike<number>, hot?: ArrayLike<number> | null, smooth?: number, cell?: number, iters?: number, buoy?: number, vort?: number, fade?: number, cool?: number, size?: number,
 *   max?: number, solids?: { solidAt: (x: number, y: number) => boolean } | null, renderer?: any, light?: number, name?: string }} o
 */
export const air = (o) => ({ ...o, make });
make.lengths = ['cell', 'size', 'buoy'];

/** @param {any} h @param {import('./shared.js').Common} q */
function make(h, q) {
  OPTIONS(h); noUse('air', q, 'look foot sun front');
  if (!h.box) throw new Error('air: needs box, [x, y, w, h]: where the air moves');
  const S0 = q.S, cell = Math.max(2, Math.round(h.cell ?? S0.px(4)));
  const cw = Math.max(4, Math.round(h.box[2] / cell)), ch = Math.max(4, Math.round(h.box[3] / cell));
  const X = Math.round(h.box[0]), Y = Math.round(h.box[1]), W = cw * cell, H = ch * cell;
  const S = cw + 2, N = S * (ch + 2), cap = Math.max(16, Math.round(h.max ?? 640)), sweeps = 2 * Math.max(1, Math.round(h.iters ?? 16));
  const V = 1 / (60 * cell), PXS = 60 * cell;                 // px/s → cells a tick, and back
  const buoy = (h.buoy ?? S0.len(110)) * V * TICK, vort = (h.vort ?? 0.3) / 6, fade = Math.max(0, h.fade ?? 0.18) * TICK, cool = 1 - Math.max(0, h.cool ?? 0.55) * TICK;
  const drag = 1 - 0.4 * TICK, gain = (q.wind ?? 1) * V, stray = S0.len(9) * V, rMax = (h.size ?? S0.len(20)) / cell;
  const seed = instSeed(X, Y, q.seed ?? 0);
  let collider = h.solids ?? null;
  const colors = q.colors, hot = h.hot && h.hot.length ? h.hot : null, light = hot ? h.light ?? 1 : 0, smooth = hot ? clamp(h.smooth ?? 0) : 0;
  const blown = q.push ? airOf(q.push, null, false, S0.k) : null, ownWind = blown ? blown.sample : null;
  // its traits, as the shader takes them: how much the lobes show, how dark its own shade is · where it is thin: the share of its lobes that is gone, how far the
  // others are drawn out, and whether all one way (0) or each its own (1)
  const T = traitsOf(q, { edge: 'round', inside: 'whole', foot: 'none' }), LOBED = 0.55 * Math.min(1, T.inside.drawn * T.inside.steps * 0.275) * (T.inside.shade > 0 ? 1 : 0), RAKED = clamp(T.inside.shade / 0.4);
  // (a push given as numbers draws the tongues out its way, anything else upward, as hot air goes)
  const WAY = [q.push && typeof q.push[0] === 'number' ? q.push[0] : 0, (q.push && typeof q.push[1] === 'number' ? q.push[1] : 0) - 40], WL = Math.hypot(WAY[0], WAY[1]) || 1;
  const OPENS = [T.edge.open ?? 0, Math.min(1, T.edge.tear / 12), T.edge.side ?? 0];

  // ---- the whole state in one buffer: save() and load() are copies
  // head: tick, number of the next puff, 2 unused, then the BOX of cells where air is moved: i0, i1, j0, j1 (i1 < i0: none)
  const HD = 8, st = new Float32Array(HD + 3 * N + LF + cap * PF), stBytes = new Uint8Array(st.buffer);
  const u = st.subarray(HD, HD + N), v = st.subarray(HD + N, HD + 2 * N), p = st.subarray(HD + 2 * N, HD + 3 * N);
  const LIVE = st.subarray(HD + 3 * N), LB = new Uint8Array(st.buffer, LIVE.byteOffset, LIVE.byteLength), P = LIVE.subarray(LF);
  // ---- scratch, made again every tick
  const u1 = new Float32Array(N), v1 = new Float32Array(N), d = new Float32Array(N), curl = new Float32Array(N), mag = new Float32Array(N);
  const den = new Float32Array(N), het = new Float32Array(N), grow = new Float32Array(N);
  // ---- solids: open faces, 1 / open neighbours, solid cells
  const fu = new Float32Array(N), fv = new Float32Array(N), inv = new Float32Array(N), sol = new Uint8Array(N);
  // ---- the scene's wind, one sample per 8 x 8 cells
  const gw = (cw >> 3) + 1, gh = (ch >> 3) + 1, wx = new Float32Array(gw * gh), wy = new Float32Array(gw * gh);
  const O2 = new Float32Array(2);
  /** the box in use, and the cells smoke, splats and bodies touched since the last tick (i0, i1, j0, j1) */
  const B = new Int32Array([0, -1, 0, -1]), want = new Int32Array([cw, -1, ch, -1]);
  const reach = (/** @type {number} */ i0, /** @type {number} */ i1, /** @type {number} */ j0, /** @type {number} */ j1) => {
    if (i1 < 0 || j1 < 0 || i0 >= cw || j0 >= ch) return;
    if (i0 < want[0]) want[0] = i0; if (i1 > want[1]) want[1] = i1; if (j0 < want[2]) want[2] = j0; if (j1 > want[3]) want[3] = j1;
  };
  /** @type {Source[]} */ const sources = [];
  let count = 0, warned = false;

  /** Read the collider for the rows j0 .. j1 of cells: 4 looks a cell, solid from 2. @returns {boolean} something changed */
  function readRows(/** @type {number} */ j0, /** @type {number} */ j1) {
    let diff = false;
    for (let j = j0; j <= j1; j++) for (let i = 0; i < cw; i++) {
      let n = 0;
      if (collider) for (let q = 0; q < 4; q++) if (collider.solidAt((X + (i + 0.25 + 0.5 * (q & 1)) * cell) | 0, (Y + (j + 0.25 + 0.5 * (q >> 1)) * cell) | 0)) n++;
      const k = (j + 1) * S + i + 1, s = n >= 2 ? 1 : 0;
      if (sol[k] !== s) { sol[k] = s; diff = true; }
    }
    return diff;
  }
  function masks() {
    for (let j = 1; j <= ch + 1; j++) for (let i = 1, k = j * S + 1; i <= cw + 1; i++, k++) {
      fu[k] = j <= ch && !sol[k] && !sol[k - 1] ? 1 : 0;
      fv[k] = i <= cw && !sol[k] && !sol[k - S] ? 1 : 0;
      if (i > cw || j > ch) continue;
      inv[k] = sol[k] ? 0 : 1 / Math.max(1, 4 - sol[k - 1] - sol[k + 1] - sol[k - S] - sol[k + S]);
      if (sol[k]) p[k] = 0;
    }
  }

  /** The smoke as a coarse field: den = how much is there, het = its heat, grow = the room new and hot smoke takes. */
  function raster(/** @type {Float32Array} */ L, /** @type {number} */ n) {
    const own = L === P;                                       // (a saved picture says nothing about the box)
    den.fill(0); het.fill(0); grow.fill(0);
    for (let q = 0, a = 0; q < n; q++, a += PF) {
      const m = L[a + PM];
      if (!(m > 0)) continue;
      const x = L[a + PX] - 0.5, y = L[a + PY] - 0.5, r = L[a + PR] * 1.2 + 0.4, ir = 1 / (r * r), h = L[a + PH] * m, age = L[a + PA];
      const g = age < 12 ? (1 - age / 12) * (0.02 + 0.1 * L[a + PH]) : 0;
      const x0 = Math.max(0, Math.ceil(x - r)), x1 = Math.min(cw - 1, Math.floor(x + r)), y0 = Math.max(0, Math.ceil(y - r)), y1 = Math.min(ch - 1, Math.floor(y + r));
      if (own) { if (x0 < want[0]) want[0] = x0; if (x1 > want[1]) want[1] = x1; if (y0 < want[2]) want[2] = y0; if (y1 > want[3]) want[3] = y1; }
      for (let j = y0; j <= y1; j++) {
        const dy = j - y;
        for (let i = x0, k = (j + 1) * S + x0 + 1; i <= x1; i++, k++) {
          const dx = i - x, w0 = 1 - (dx * dx + dy * dy) * ir;
          if (!(w0 > 0)) continue;
          const w = w0 * w0;
          den[k] += w * m; het[k] += w * h;
          const o1 = grow[k] + w * g; grow[k] = o1 < 0.1 ? o1 : 0.1;
        }
      }
    }
  }

  /**
   * Where air is moved this tick: round the smoke, the splats and the bodies with MARGIN cells to spare. It grows at once
   * and shrinks a cell a tick; air it leaves is at rest. @returns {boolean} false: nothing to do
   */
  function box() {
    const o0 = B[0], o1 = B[1], o2 = B[2], o3 = B[3], had = o1 >= o0, any = want[1] >= want[0];
    let i0 = any ? Math.max(0, want[0] - MARGIN) : cw, i1 = any ? Math.min(cw - 1, want[1] + MARGIN) : -1, j0 = any ? Math.max(0, want[2] - MARGIN) : ch, j1 = any ? Math.min(ch - 1, want[3] + MARGIN) : -1;
    if (had && o1 - o0 > 2 && o3 - o2 > 2) { i0 = Math.min(i0, o0 + 1); i1 = Math.max(i1, o1 - 1); j0 = Math.min(j0, o2 + 1); j1 = Math.max(j1, o3 - 1); }
    if (i1 < i0 || j1 < j0) { i0 = 0; i1 = -1; j0 = 0; j1 = -1; }
    if (had && (i0 > o0 || i1 < o1 || j0 > o2 || j1 < o3)) {
      for (let j = o2; j <= o3 + 1; j++) for (let i = o0, k = (j + 1) * S + o0 + 1; i <= o1 + 1; i++, k++) if (i < i0 || i > i1 + 1 || j < j0 || j > j1 + 1 || i1 < i0) { u[k] = 0; v[k] = 0; p[k] = 0; }
    }
    B[0] = i0; B[1] = i1; B[2] = j0; B[3] = j1;
    want[0] = cw; want[1] = -1; want[2] = ch; want[3] = -1;
    return i1 >= i0;
  }

  function forces(/** @type {any} */ ctx) {
    const i0 = B[0], i1 = B[1], j0 = B[2], j1 = B[3];
    // heat rises
    for (let j = j0; j <= j1 + 1; j++) for (let i = i0, k = (j + 1) * S + i0 + 1; i <= i1; i++, k++) {
      const h = 0.5 * (het[k] + het[k - S]);
      if (h > 0) v[k] -= buoy * (h < 1.5 ? h : 1.5) * fv[k];
    }
    // curls keep their strength (vorticity confinement): at the cells' corners, pushed round where they turn hardest
    for (let j = j0; j <= j1 + 1; j++) for (let i = i0, k = (j + 1) * S + i0 + 1; i <= i1 + 1; i++, k++) {
      const c = v[k] - v[k - 1] - u[k] + u[k - S];
      curl[k] = c; mag[k] = c < 0 ? -c : c;
    }
    if (vort > 0) for (let j = j0 + 1; j <= j1; j++) for (let i = i0 + 1, k = (j + 1) * S + i0 + 2; i <= i1; i++, k++) {
      if (mag[k] < 1e-4) continue;
      const gx = mag[k + 1] - mag[k - 1], gy = mag[k + S] - mag[k - S], l = Math.sqrt(gx * gx + gy * gy);
      if (l < 1e-5) continue;
      const f = (vort * curl[k]) / l, fx = gy * f, fy = -gx * f;
      u[k] += fx; u[k - S] += fx; v[k] += fy; v[k - 1] += fy;
    }
    // bodies take the air along, impacts push it apart
    const D = ctx && ctx.dist;
    if (D) for (let q = 0; q < D.n; q++) {
      const a = q * DSTRIDE, F = D.data, x0 = (F[a] - X) / cell, y0 = (F[a + 1] - Y) / cell, x1 = x0 + F[a + 2] / cell, y1 = y0 + F[a + 3] / cell;
      if (x1 < 0 || y1 < 0 || x0 > cw || y0 > ch) continue;
      const hit = F[a + 7] === D_IMPACT, cx = (x0 + x1) / 2 - 0.5, cy = (y0 + y1) / 2 - 0.5, ir = 4 / Math.max(4, (x1 - x0) * (x1 - x0));
      const bu = F[a + 4] * V, bv = F[a + 5] * V, e = Math.min(cw - 1, Math.floor(x1)), g = Math.min(ch - 1, Math.floor(y1));
      for (let j = Math.max(0, Math.floor(y0)); j <= g; j++) for (let i = Math.max(0, Math.floor(x0)); i <= e; i++) {
        const k = (j + 1) * S + i + 1;
        if (hit) { const w = 1 - ((i - cx) * (i - cx) + (j - cy) * (j - cy)) * ir; if (w > 0) grow[k] += 0.16 * w * F[a + 6]; } else { u[k] += (bu - u[k]) * 0.5; v[k] += (bv - v[k]) * 0.5; }
      }
    }
  }

  /** The air carried by itself and by the wind (each face looks back to where its air was a tick ago). */
  function advect() {
    const xu = cw - 0.001, yu = ch - 1.001, xv = cw - 1.001, yv = ch - 0.001, i0 = B[0], i1 = B[1], j0 = B[2], j1 = B[3];
    for (let j = j0; j <= j1; j++) {
      const wj = (j >> 3) * gw;
      for (let i = i0, k = (j + 1) * S + i0 + 1; i <= i1 + 1; i++, k++) {
        if (fu[k] === 0) { u1[k] = 0; continue; }
        const q = wj + (i >> 3);
        let x = i - u[k] - wx[q], y = j - 0.25 * (v[k - 1] + v[k] + v[k - 1 + S] + v[k + S]) - wy[q];
        if (!(x > 0)) x = 0; else if (x > xu) x = xu;
        if (!(y > 0)) y = 0; else if (y > yu) y = yu;
        const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, a = (iy + 1) * S + ix + 1, b = a + S;
        u1[k] = ((u[a] + (u[a + 1] - u[a]) * fx) * (1 - fy) + (u[b] + (u[b + 1] - u[b]) * fx) * fy) * drag;
      }
    }
    for (let j = j0; j <= j1 + 1; j++) {
      const wj = (j >> 3) * gw;
      for (let i = i0, k = (j + 1) * S + i0 + 1; i <= i1; i++, k++) {
        if (fv[k] === 0) { v1[k] = 0; continue; }
        const q = wj + (i >> 3);
        let x = i - 0.25 * (u[k - S] + u[k - S + 1] + u[k] + u[k + 1]) - wx[q], y = j - v[k] - wy[q];
        if (!(x > 0)) x = 0; else if (x > xv) x = xv;
        if (!(y > 0)) y = 0; else if (y > yv) y = yv;
        const ix = x | 0, iy = y | 0, fx = x - ix, fy = y - iy, a = (iy + 1) * S + ix + 1, b = a + S;
        v1[k] = ((v[a] + (v[a + 1] - v[a]) * fx) * (1 - fy) + (v[b] + (v[b + 1] - v[b]) * fx) * fy) * drag;
      }
    }
    for (let j = j0; j <= j1; j++) for (let i = i0, k = (j + 1) * S + i0 + 1; i <= i1 + 1; i++, k++) u[k] = u1[k];
    for (let j = j0; j <= j1 + 1; j++) for (let i = i0, k = (j + 1) * S + i0 + 1; i <= i1; i++, k++) v[k] = v1[k];
  }

  /** Air keeps its volume, but where smoke makes room: new and hot smoke (grow), and smoke packed too thick, which is what
   *  keeps the puffs apart. Red-black sweeps over a pressure kept from the last tick; outside the box the pressure is 0:
   *  air comes and goes there. */
  function project() {
    const om = 1.7, o1 = 1 - om, i0 = B[0], i1 = B[1], j0 = B[2] + 1, j1 = B[3] + 1, s = S;
    for (let j = j0; j <= j1; j++) for (let i = i0, k = j * s + i0 + 1; i <= i1; i++, k++) {
      const g = den[k] > PACKED ? 0.035 * (den[k] - PACKED) : 0;
      d[k] = u[k + 1] - u[k] + v[k + s] - v[k] - grow[k] - (g < 0.06 ? g : 0.06);
    }
    for (let it = 0; it < sweeps; it++) for (let j = j0; j <= j1; j++) {
      let k = j * s + i0 + 1 + ((i0 + j + it) & 1), l = p[k - 1];
      for (const e = j * s + i1 + 1; k <= e; k += 2) { const r = p[k + 1]; p[k] = p[k] * o1 + om * inv[k] * (l + r + p[k - s] + p[k + s] - d[k]); l = r; }
    }
    for (let j = j0; j <= j1; j++) for (let i = i0, k = j * s + i0 + 1; i <= i1 + 1; i++, k++) u[k] = (u[k] - p[k] + p[k - 1]) * fu[k];
    for (let j = j0; j <= j1 + 1; j++) for (let i = i0, k = j * s + i0 + 1; i <= i1; i++, k++) v[k] = (v[k] - p[k] + p[k - s]) * fv[k];
  }

  /** The air's own velocity at (Q[0], Q[1]) in cells, written over it, cells a tick. Numbers cross in a typed array: a
   *  float handed to a call is a heap number. */
  function velAt(/** @type {Float32Array} */ Q) {
    const qx = Q[0], qy = Q[1];
    let a = qx, b = qy - 0.5;
    if (!(a > 0)) a = 0; else if (a > cw - 0.001) a = cw - 0.001;
    if (!(b > 0)) b = 0; else if (b > ch - 1.001) b = ch - 1.001;
    let ix = a | 0, iy = b | 0, fx = a - ix, fy = b - iy, k = (iy + 1) * S + ix + 1;
    Q[0] = (u[k] + (u[k + 1] - u[k]) * fx) * (1 - fy) + (u[k + S] + (u[k + S + 1] - u[k + S]) * fx) * fy;
    a = qx - 0.5; b = qy;
    if (!(a > 0)) a = 0; else if (a > cw - 1.001) a = cw - 1.001;
    if (!(b > 0)) b = 0; else if (b > ch - 0.001) b = ch - 0.001;
    ix = a | 0; iy = b | 0; fx = a - ix; fy = b - iy; k = (iy + 1) * S + ix + 1;
    Q[1] = (v[k] + (v[k + 1] - v[k]) * fx) * (1 - fy) + (v[k + S] + (v[k + S + 1] - v[k + S]) * fx) * fy;
  }

  /** The puffs go with the air, stray a little of their own, grow, cool and thin out. */
  function carry(/** @type {any} */ wind) {
    let n = 0, gl = 0, gx = 0, gy = 0, gm = 0, mx = 0, my = 0;
    const Q = O2, xe = cw - 0.01, ye = ch - 0.01;
    for (let q = 0, a = 0; q < cap; q++, a += PF) {
      if (!(P[a + PM] > 0)) continue;
      const x = P[a + PX], y = P[a + PY], r = P[a + PR], age = P[a + PA];
      Q[0] = x; Q[1] = y; velAt(Q);
      let dx = Q[0], dy = Q[1];
      if (wind) { wind((X + x * cell) | 0, (Y + y * cell) | 0, Q); dx += Q[0] * gain; dy += Q[1] * gain; }
      // what a coarse grid cannot show of the turbulence: a slow stray of its own, turning every 32 ticks
      const g0 = (age | 0) >> 5, gf = (age - g0 * 32) / 32, id = (P[a + PZ] * 65536) | 0, s0 = Math.min(1, age / 40) * stray * 2;
      const hx = hash2(id, g0, seed), hy = hash2(id, g0 + 512, seed);
      dx += (hx + (hash2(id, g0 + 1, seed) - hx) * gf - 0.5) * s0; dy += (hy + (hash2(id, g0 + 513, seed) - hy) * gf - 0.5) * s0 * 0.7;
      let nx = x + dx, ny = y + dy;
      const i0 = nx < 0 ? 0 : nx > xe ? cw - 1 : nx | 0, j0 = ny < 0 ? 0 : ny > ye ? ch - 1 : ny | 0;
      if (sol[(j0 + 1) * S + i0 + 1]) {                        // never into a solid: along it, or not at all
        const ix = x < 0 ? 0 : x > xe ? cw - 1 : x | 0, iy = y < 0 ? 0 : y > ye ? ch - 1 : y | 0;
        if (!sol[(iy + 1) * S + i0 + 1]) ny = y; else if (!sol[(j0 + 1) * S + ix + 1]) nx = x; else { nx = x; ny = y; }
      }
      const kc = ((ny < 0 ? 0 : ny > ye ? ch - 1 : ny | 0) + 1) * S + (nx < 0 ? 0 : nx > xe ? cw - 1 : nx | 0) + 1;
      P[a + PX] = nx; P[a + PY] = ny; P[a + PA] = age + 1;
      P[a + PT] += 0.5 * curl[kc];                             // it rolls with the air round it
      const h = P[a + PH] * cool;
      P[a + PH] = h;
      P[a + PR] = r + 0.011 * r * (1 - r / rMax);
      // inside the mass it lasts, on its own it goes 1.7 times as fast; near the border of the region it is thinned
      // away before it is cut
      const m0 = P[a + PM], more = den[kc] - m0, e = Math.min(nx, ny, cw - nx, ch - ny);
      const m = m0 - fade * (more > 1 ? 1 : 1.7 - 0.7 * (more > 0 ? more : 0)) - (e < 4 ? 0.012 * (4 - e) : 0);
      P[a + PM] = m > 0.02 ? m : 0;
      if (m > 0.02) n++;
      if (h > 0.4) { const w = (h - 0.4) * r * r * m; gl += w; gx += w * nx; gy += w * ny; if (w > gm) { gm = w; mx = nx; my = ny; } }
    }
    count = n;
    // the light of the heat follows it slowly, so what it falls on does not flicker
    const L = LIVE, want = gl > 0 ? Math.min(1.5, gl / 60) : 0;
    if (gl > 0) {
      gx /= gl; gy /= gl;                                      // the middle of the heat, or its hottest puff when that is in a solid
      if (gx < 0 || gy < 0 || gx > xe || gy > ye || sol[((gy | 0) + 1) * S + (gx | 0) + 1]) { gx = mx; gy = my; }
      const s = L[2] > 0.02 ? 0.1 : 1;
      L[0] += (X + gx * cell - L[0]) * s; L[1] += (Y + gy * cell - L[1]) * s;
    }
    L[2] += (want - L[2]) * (want > L[2] ? 0.25 : 0.05);
    if (L[2] < 0.01) L[2] = 0;
  }

  /** What a splat does, from A7 = x, y, r, vx, vy, dens, heat (world px, px/s). */
  const A7 = new Float64Array(7);
  function emit() {
    const cx = (A7[0] - X) / cell, cy = (A7[1] - Y) / cell, rr = Math.max(0.6, A7[2] / cell), ir = 1 / (rr * rr), U = A7[3] * V, Q = A7[4] * V, dens = A7[5], heat = A7[6];
    const x0 = Math.max(0, Math.floor(cx - rr)), x1 = Math.min(cw, Math.ceil(cx + rr)), y0 = Math.max(0, Math.floor(cy - rr)), y1 = Math.min(ch, Math.ceil(cy + rr));
    if (x1 < x0 || y1 < y0) return;
    reach(x0, Math.min(cw - 1, x1), y0, Math.min(ch - 1, y1));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const k = (j + 1) * S + i + 1;
      let w = 1 - ((i - cx) * (i - cx) + (j + 0.5 - cy) * (j + 0.5 - cy)) * ir;
      if (w > 0 && j < ch) u[k] += (U - u[k]) * w * fu[k];
      w = 1 - ((i + 0.5 - cx) * (i + 0.5 - cx) + (j - cy) * (j - cy)) * ir;
      if (w > 0 && i < cw) v[k] += (Q - v[k]) * w * fv[k];
    }
    if (!(dens > 0)) return;
    const pr = Math.min(rMax * 0.6, Math.max(0.8, rr * 0.66)), n = Math.max(2, Math.round((rr / pr) * (rr / pr) * 4)), h0 = hash2(st[0], 11, seed);
    let ax = hash2(st[0], 12, seed) - 0.5, ay = hash2(st[0], 13, seed) - 0.5;
    const l = Math.sqrt(ax * ax + ay * ay) || 1;
    ax /= l; ay /= l;
    for (let q = 0; q < n; q++) {
      const s = Math.sqrt((q + h0) / n) * Math.max(0.1, rr - pr * 0.5), x = cx + ax * s, y = cy + ay * s, t = ax * GC - ay * GS;
      ay = ax * GS + ay * GC; ax = t;
      if (x < 0 || y < 0 || x >= cw || y >= ch) continue;
      const k = ((y | 0) + 1) * S + (x | 0) + 1;
      if (sol[k] || den[k] > dens * 1.4) continue;             // a source fills its mouth and no more
      // a free place in the pool, else that of the thinnest puff
      let a = 0, low = 1e9;
      for (let i = 0; i < cap; i++) { const w = P[i * PF + PM]; if (w < low) { low = w; a = i * PF; if (!(w > 0)) break; } }
      const id = st[1]++, h1 = hash2(id, 7, seed), r = pr * (0.75 + 0.5 * h1), m = (dens < 2 ? dens : 2) * (0.85 + 0.3 * hash2(id, 8, seed));
      if (!(low > 0)) count++;
      P[a + PX] = x; P[a + PY] = y; P[a + PR] = r; P[a + PM] = m; P[a + PH] = heat * (1.15 - 0.3 * h1); P[a + PA] = 0;
      P[a + PT] = hash2(id, 3, seed) * 6.2831853; P[a + PZ] = hash2(id, 5, seed);
      // it counts at once for the next one
      const e = r * 1.2 + 0.4, ie = 1 / (e * e), i0 = Math.max(0, Math.ceil(x - 0.5 - e)), i1 = Math.min(cw - 1, Math.floor(x - 0.5 + e)), j1 = Math.min(ch - 1, Math.floor(y - 0.5 + e));
      for (let j = Math.max(0, Math.ceil(y - 0.5 - e)); j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const w = 1 - ((i + 0.5 - x) * (i + 0.5 - x) + (j + 0.5 - y) * (j + 0.5 - y)) * ie;
        if (w > 0) den[(j + 1) * S + i + 1] += w * w * m;
      }
    }
  }

  /** the tick, and the number the first puff made in it gets: what is random is a function of the two */
  function clock(/** @type {number} */ t) { st[0] = t; st[1] = (t & 4095) * 1024; }

  function step(/** @type {any} */ ctx) {
    if (!collider && ctx && ctx.collider) { collider = ctx.collider; kit.solids(); }
    const wind = gain > 0 ? ownWind || (ctx && ctx.wind ? ctx.wind.sample : null) : null;
    for (let i = 0; i < sources.length; i++) { const s = /** @type {any} */ (sources[i]), l = s.on ? (s.comes ? s.comes(ctx && ctx.v ? ctx.v[CT] : st[0] * TICK) : 1) : 0; if (!(l > 0.02)) continue; const low = l < 0.5; A7[0] = s.x; A7[1] = s.y; A7[2] = s.r; A7[3] = low ? s.vx * 0.4 : s.vx; A7[4] = low ? s.vy * 0.4 : s.vy; A7[5] = low ? s.dens * 0.3 : s.dens; A7[6] = low ? s.heat * 0.5 : s.heat; emit(); }
    if (collider) {                                           // a solid that came or went is seen within a second
      const n = Math.ceil(ch / 60), j0 = (st[0] * n) % ch;
      if (readRows(j0, Math.min(ch - 1, j0 + n - 1))) masks();
    }
    clock((st[0] | 0) + 1);
    const D = ctx && ctx.dist;
    if (D) for (let q = 0; q < D.n; q++) { const a = q * DSTRIDE, F = D.data, i = Math.floor((F[a] - X) / cell), j = Math.floor((F[a + 1] - Y) / cell); reach(i, i + Math.ceil(F[a + 2] / cell), j, j + Math.ceil(F[a + 3] / cell)); }
    const was = count;
    if (!box()) return was > 0;                               // clear air at rest: it sleeps
    st[4] = B[0]; st[5] = B[1]; st[6] = B[2]; st[7] = B[3];
    for (let j = 0, q = 0; j < gh; j++) for (let i = 0; i < gw; i++, q++) {
      if (wind) { wind(X + Math.min(W, (i * 8 + 4) * cell), Y + Math.min(H, (j * 8 + 4) * cell), O2); wx[q] = O2[0] * gain; wy[q] = O2[1] * gain; } else wx[q] = wy[q] = 0;
    }
    forces(ctx); advect(); project(); carry(wind);
    raster(P, cap);
    return true;
  }

  // ---- drawing ------------------------------------------------------------------------------------------------------
  /** @type {any} */ let layer = null;
  /** @type {any} */ let R = null;
  /** @type {any} */ let G = null;
  /** what is on screen: the live puffs, or (the hand-over of a loop) live and saved ones @type {Float32Array} */
  let shown = P;
  let nShown = cap, mixed = false;
  /** @type {Float32Array | null} */ let mixP = null;
  const lamp = new Float32Array(3), LAMP = { x: 0, y: 0, radius: S0.len(150), intensity: 0, color: new Float32Array(3), kind: 'point', soft: true, gi: 0, name: 'air' };
  const inst = new Float32Array(cap * 2 * 8), field = new Uint8Array(cw * ch * 4), T0 = new Float32Array(Math.max(cw, ch) + 1), T1 = new Float32Array(Math.max(cw, ch) + 1);
  const rgb = (/** @type {number[]} */ cs) => { const f = new Float32Array(24); for (let i = 0; i < 8; i++) { const c = cs[Math.min(i, cs.length - 1)]; f[i * 3] = ((c >> 16) & 255) / 255; f[i * 3 + 1] = ((c >> 8) & 255) / 255; f[i * 3 + 2] = (c & 255) / 255; } return f; };
  const FULL = S0.len(45), cBody = rgb(Array.from(colors)), cHot = rgb(Array.from(hot || [0]));
  // how much of itself each glow colour gives off, 0 .. 1. It is added to the light that falls on it, four times over: with much of it the coolest
  // shows a step or two paler than it is, and smoke that is only warm paler than cold smoke. So a tone of the smoke itself gives off none, the
  // coolest glow just what makes it show as given, the hottest burns
  const glow = new Float32Array(8);
  if (hot) { const eight = Array.from(hot).slice(0, 8), fires = eight.filter((c) => !Array.from(colors).includes(c)); eight.forEach((c, i) => { const k = fires.indexOf(c); glow[i] = k < 0 ? 0 : fires.length > 1 ? 0.12 + (0.68 * k) / (fires.length - 1) : 0.8; }); }
  if (hot) for (let i = 0; i < 3; i++) { const c = cHot[Math.min(7, Math.max(0, hot.length - 2)) * 3 + i]; LAMP.color[i] = c * c; }

  /**
   * The coarse picture the lobes read: density, the share of the key its own mass takes, and (smooth) the mean heat. The mass between a cell and
   * the sun is swept once across the grid, line by line, away from the light: each line looks back at the one before.
   */
  function shadeField() {
    const env = R && R.environment, sun = env && env.sun, sd = sun && sun.dir;
    // as far as the key rakes: a frontal one (keyLight: a short shadowLength) goes in, not across
    const rake = Math.min(1, (sun && sun.shadowLength !== undefined ? +sun.shadowLength : FULL * 2) / FULL) * (sun && sun.shadowStrength !== undefined ? +sun.shadowStrength : 1) * RAKED;
    let sx = sd ? +sd[0] || 0 : 0.35, sy = sd ? +sd[1] || 0 : 0.94;
    const rows = Math.abs(sy) >= Math.abs(sx), n = rows ? ch : cw, m = rows ? cw : ch, fwd = (rows ? sy : sx) >= 0;
    const slope = rows ? sx / Math.max(1e-3, Math.abs(sy)) : sy / Math.max(1e-3, Math.abs(sx)), len = Math.sqrt(1 + slope * slope), top = m - 1.001;
    T0.fill(0);
    for (let a = 0; a < n; a++) {
      const line = fwd ? a : n - 1 - a;
      for (let b = 0; b < m; b++) {
        let x = b - slope; if (!(x > 0)) x = 0; else if (x > top) x = top;
        const ix = x | 0, t = (T0[ix] + (T0[ix + 1] - T0[ix]) * (x - ix)) * 0.94, i = rows ? b : line, j = rows ? line : b, D = den[(j + 1) * S + i + 1], q = (j * cw + i) * 4;
        T1[b] = t + (D < 1.2 ? D : 1.2) * len;
        field[q] = D < 2 ? D * 127 : 254;
        field[q + 1] = (t / (t + 5)) * 255 * rake;
        if (smooth > 0) { const h = D > 0.02 ? het[(j + 1) * S + i + 1] / D : 0; field[q + 2] = h < 2 ? h * 127.5 : 255; }
      }
      T0.set(T1);
    }
  }

  function drawGL(/** @type {WebGL2RenderingContext} */ gl, /** @type {any} */ t) {
    if (t.fresh || !G) {
      G = { gl, prog: createProgram(gl, PUFF_VS, PUFF_FS, 'lobes.air'), vao: gl.createVertexArray(), buf: gl.createBuffer(), tex: createTexture(gl, { width: cw, height: ch, filter: gl.LINEAR }) };
      gl.bindVertexArray(G.vao); gl.bindBuffer(gl.ARRAY_BUFFER, G.buf); gl.bufferData(gl.ARRAY_BUFFER, inst.byteLength, gl.DYNAMIC_DRAW);
      for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16); gl.vertexAttribDivisor(i, 1); }
    }
    let n = 0;
    for (let q = 0, a = 0; q < nShown; q++, a += PF) {
      const m = shown[a + PM];
      if (!(m > 0)) continue;
      const b = n++ * 8, r = shown[a + PR] * cell * (m < 0.4 ? 0.4 + 1.5 * m : 1);          // the thin ones shrink away
      inst[b] = Math.floor(shown[a + PX] * cell); inst[b + 1] = Math.floor(shown[a + PY] * cell); inst[b + 2] = Math.max(1.5, Math.round(r * 2) / 2);
      inst[b + 3] = Math.round(shown[a + PT] * 12) / 12; inst[b + 4] = m; inst[b + 5] = shown[a + PH]; inst[b + 6] = shown[a + PZ]; inst[b + 7] = 0;
    }
    if (n === 0) return;
    if (mixed) raster(shown, nShown);
    shadeField();
    if (mixed) raster(P, cap);                                 // (the simulation goes on from its own)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cw, ch, gl.RGBA, gl.UNSIGNED_BYTE, field);
    gl.bindVertexArray(G.vao); gl.bindBuffer(gl.ARRAY_BUFFER, G.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst, 0, n * 8);
    const l = G.prog.loc;
    G.prog.use();
    gl.uniform1i(l.u_field, 0); gl.uniform2f(l.u_size, W, H); gl.uniform1f(l.u_z, zb / 255);
    gl.uniform3fv(l.u_col, cBody); gl.uniform1i(l.u_nCol, Math.min(8, colors.length)); gl.uniform3fv(l.u_hot, cHot); gl.uniform1fv(l.u_glow, glow); gl.uniform1i(l.u_nHot, hot ? Math.min(8, hot.length) : 0); gl.uniform1f(l.u_smooth, smooth); gl.uniform1f(l.u_lobes, LOBED); gl.uniform3f(l.u_open, OPENS[0], OPENS[1], OPENS[2]); gl.uniform2f(l.u_way, WAY[0] / WL, WAY[1] / WL);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
  }
  function attach(/** @type {any} */ r) {
    if (!r || typeof r.addLiveLayer !== 'function') return;
    R = r;
    const pl = kit.plane;
    layer = r.addLiveLayer(h.name ?? `air ${++made}`, { x: X + (pl ? pl.ox : 0), y: Y + (pl ? pl.oy : 0), w: W, h: H, z: zb / 255, parallax: pl ? [pl.px, pl.py] : 1, depth: true, shade: true, casts: false, glows: () => false, mats: [], draw: drawGL });
  }

  const kit = {
    kind: 'air', plane: /** @type {import('../live/core.js').Plane | null} */ (null), bounds: new Float32Array([X, Y, W, H]), count: cap, reactive: false, stat: new Float32Array(2), always: true, lit: false,
    cols: cw, rows: ch, cell,
    /** puffs in the air now */
    get puffs() { return count; },
    /** Put smoke and speed into the air, once: a disc of radius r takes the velocity and is filled up to `dens` (0..1; 0 =
     *  air alone). */
    splat(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r, vx = 0, vy = 0, dens = 1, heat = 0) {
      A7[0] = x; A7[1] = y; A7[2] = r; A7[3] = vx; A7[4] = vy; A7[5] = dens; A7[6] = heat;
      emit();
    },
    /** A steady source: splat() on every tick until `on` is false, or as its `level` says. @param {Partial<Source>} s @returns {Source} */
    source(s) {
      const q = { x: 0, y: 0, r: S0.len(8), vx: 0, vy: -S0.len(40), dens: 1, heat: 1, on: true, ...s, /** what `level` says at a second */ comes: s.level === undefined ? null : levelOf(s.level), remove() { const i = sources.indexOf(q); if (i >= 0) sources.splice(i, 1); } };
      sources.push(q);
      return q;
    },
    /** The air's own velocity at a world px, px/s; 0 outside the region. @type {import('../live/core.js').WindFn} */
    wind(x, y, out) {
      const a = (x - X) / cell, b = (y - Y) / cell;
      if (!(a > 0 && b > 0 && a < cw && b < ch)) { out[0] = 0; out[1] = 0; return; }
      out[0] = a; out[1] = b; velAt(out);
      out[0] *= PXS; out[1] *= PXS;
    },
    /** How much of it is at a world px: 0 none, 1 thick. @param {number} x @param {number} y */
    covers(x, y) { const i = Math.floor((x - X) / cell), j = Math.floor((y - Y) / cell); return i < 0 || j < 0 || i >= cw || j >= ch ? 0 : Math.min(1, den[(j + 1) * S + i + 1]); },
    /** Read the collider again now (it is also read a few rows a tick, all of it once a second). */
    solids() { readRows(0, ch - 1); masks(); },

    /** One tick of 1/60 s. In a loop (createLife({ loop })) it stands still: createStitch steps it. @param {number} dt @param {any} [ctx] */
    update(dt, ctx) {
      if (!(dt > 0)) return;
      if (ctx && ctx.v && ctx.v[CLOOP] > 0) {
        if (!kit.stitched && !warned) { warned = true; console.warn('[pixelcore] air: it is simulated, so in a seamless loop it stands still. Add it to createStitch({ T }) (core/stitch.js), which steps it and closes the loop.'); }
        return;
      }
      if (!step(ctx)) return;
      live();
      if (layer && !kit.quiet) layer.touch();
    },
    /** The manager's hook: bridgeLife finds it as life.ctx.fluid (the last one added in the play band). @param {any} c */
    attach(c) { c.fluid = kit; },
    /** (life.lights: a renderer not given at creation is taken from here) @param {any} r */
    sync(r) { if (!layer) { attach(r); if (layer) layer.touch(); } },
    /** The light its heat gives: one steady lamp, held in eighths. @param {any} r */
    lights(r) {
      if (kit.plane && kit.plane.behind) return 0;             // (a lamp behind the play plane lights nothing)
      const v8 = Math.round(Math.min(1.5, lamp[2]) * 8) / 8 * light;
      if (!(v8 > 0)) return 0;
      LAMP.x = Math.round(lamp[0] / 4) * 4; LAMP.y = Math.round(lamp[1] / 4) * 4; LAMP.intensity = 1.6 * v8;
      r.addLight(LAMP);
      return 1;
    },
    /** Clear air, tick 0. The sources stay. */
    reset() { st.fill(0); st[5] = st[7] = -1; boxFrom(); count = 0; den.fill(0); het.fill(0); grow.fill(0); lamp.fill(0); show(P, cap, false); if (layer) layer.touch(); },
    /** Take its layer off the renderer and free what it holds on the GPU; the next life.lights(r) brings it back. */
    dispose() {
      if (layer) { layer.remove(); layer = null; }
      if (G) { const gl = G.gl; gl.deleteTexture(G.tex); gl.deleteBuffer(G.buf); gl.deleteVertexArray(G.vao); gl.deleteProgram(G.prog.program); G = null; }
    },

    // ---- createStitch (core/stitch.js)
    stitched: false, quiet: false,
    /** seconds until it has forgotten how it began: the life of a puff */
    settle: fade > 0 ? Math.min(12, (TICK / fade) * 1.2) : 12,
    stateBytes: stBytes.length, drawBytes: LB.length,
    save(/** @type {Uint8Array} */ u8) { u8.set(stBytes); },
    load(/** @type {Uint8Array} */ u8) {
      stBytes.set(u8);
      boxFrom();
      count = 0; for (let q = 0; q < cap; q++) if (P[q * PF + PM] > 0) count++;
      raster(P, cap); live();
    },
    /** draw this tick's random numbers from u */
    reseed(/** @type {number} */ q) { clock(q); },
    saveDrawn(/** @type {Uint8Array} */ u8) { if (!mixP) mixP = new Float32Array(2 * cap * PF); u8.set(LB); },
    /**
     * A mix of the live smoke and the saved smoke of a loop's end, until the next tick or load: whole puffs, each from one
     * side. With `at` (createStitch hands it over) a puff made since tick 0 is always the live one, and of the older ones
     * those that are gone before the crossing ends are always the saved ones and live out their lives; only what outlasts
     * the crossing changes hands, each puff at its own moment, the saved one shrinking while the live one of the same place
     * in the pool grows. So with a crossing as
     * long as a puff lasts (`settle`) nothing is seen of it. level 0 = the saved smoke alone, 1 = the live smoke alone.
     * @param {Uint8Array} tail @param {number} level @param {{ tick: number, ticks: number, turn: number }} [at]
     */
    blendDrawn(tail, level, at) {
      if (level >= 1) { live(); if (layer) layer.touch(); return; }
      if (!mixP) mixP = new Float32Array(2 * cap * PF);
      const F = view(tail), turn = at ? at.turn : 0, M = mixP, since = at ? at.tick : -1, left = at ? (at.ticks - at.tick) * fade * 1.3 : -1;
      for (let i = 0; i < 3; i++) lamp[i] = F[i] + (LIVE[i] - F[i]) * level;
      if (!(F[2] > 0)) { lamp[0] = LIVE[0]; lamp[1] = LIVE[1]; } else if (!(LIVE[2] > 0)) { lamp[0] = F[0]; lamp[1] = F[1]; }
      let n = 0;
      for (let q = 0; q < cap; q++) {
        let s = (level * 1.3 - spreadThreshold(q & 7, q >> 3, 1, turn)) / 0.3;
        s = s < 0 ? 0 : s > 1 ? 1 : s;
        for (let k = 0; k < 2; k++) {
          const from = k ? P : F, a = q * PF + (k ? 0 : LF), m = from[a + PM];
          if (!(m > 0)) continue;
          const g = from[a + PA] <= since ? k : m <= left ? 1 - k : k ? s : 1 - s;
          if (!(g > 0.05)) continue;
          const b = n++ * PF;
          for (let i = 0; i < PF; i++) M[b + i] = from[a + i];
          M[b + PR] *= g;
        }
      }
      show(M, n, true);
      if (layer) layer.touch();
    },
    /** For createStitch's report, at one tick of the crossing: out[0] += puffs drawn, out[1] += those that change hands and
     *  are not the same puff in both, out[2] += how many more b has. */
    diffDrawn(/** @type {Uint8Array} */ a, /** @type {Uint8Array} */ b, /** @type {Float64Array} */ out, /** @type {{ tick: number, ticks: number }} */ at) {
      const A = view(a), F = view(b), left = (at.ticks - at.tick) * fade * 1.3, /** @type {Map<number, number>} */ there = new Map();
      let na = 0, nb = 0, change = 0;
      for (let q = 0, i = LF; q < cap; q++, i += PF) {
        if (!(F[i + PM] > 0)) continue;
        nb++;
        if (F[i + PA] > at.tick && F[i + PM] > left) there.set(F[i + PZ], i);
      }
      for (let q = 0, i = LF; q < cap; q++, i += PF) {
        if (!(A[i + PM] > 0)) continue;
        na++;
        if (A[i + PA] <= at.tick || A[i + PM] <= left) continue;
        const j = there.get(A[i + PZ]);
        if (j !== undefined && Math.abs(A[i + PX] - F[j + PX]) < 0.5 && Math.abs(A[i + PY] - F[j + PY]) < 0.5) there.delete(A[i + PZ]); else change++;
      }
      out[0] += (na + nb) / 2; out[1] += (change + there.size) / 2; out[2] += nb - na;
    },
  };
  /** the box of a state that was loaded; what smoke needs of it comes with the raster */
  function boxFrom() { for (let i = 0; i < 4; i++) B[i] = st[4 + i]; want[0] = cw; want[1] = -1; want[2] = ch; want[3] = -1; }
  /** the picture is that of the simulation */
  function live() { lamp[0] = LIVE[0]; lamp[1] = LIVE[1]; lamp[2] = LIVE[2]; show(P, cap, false); }
  function show(/** @type {Float32Array} */ L, /** @type {number} */ n, /** @type {boolean} */ mix) { shown = L; nShown = n; mixed = mix; kit.lit = light > 0 && lamp[2] > 0; }
  /** the floats of a saved picture (one view per buffer, kept) @type {Map<Uint8Array, Float32Array>} */
  const views = new Map();
  function view(/** @type {Uint8Array} */ u8) {
    let f = views.get(u8);
    if (!f) views.set(u8, f = new Float32Array(u8.buffer, u8.byteOffset, u8.byteLength >> 2));
    return f;
  }
  onPlane(kit, q.plane);
  const zb = kit.plane ? kit.plane.zb : zToByte(q.z ?? (DEPTH.Z.SURFACE + DEPTH.Z.PROP) / 2);
  st[5] = st[7] = -1;
  kit.solids();
  if (h.renderer) attach(h.renderer);
  return kit;
}

const PUFF_VS = /* glsl */`#version 300 es
precision highp float;
layout(location = 0) in vec4 a_p;   // centre px, radius px, turn
layout(location = 1) in vec4 a_q;   // mass, heat, depth 0..1 (its own number too), unused
uniform vec2 u_size; uniform vec3 u_open;
flat out vec4 v_p;
flat out vec4 v_q;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  v_p = a_p; v_q = a_q;
  gl_Position = vec4((a_p.xy + 0.5 + c * (a_p.z * (1.2 + 1.3 * u_open.y) + 1.0)) / u_size * 2.0 - 1.0, 0.0, 1.0);
}`;

/** A puff: a middle, four lobes of unlike size on its rim and two on its face. The nearest surface wins the px (depth
 *  buffer), so the lobes of all puffs overlap with crisp edges. */
const PUFF_FS = /* glsl */`#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D u_field;    // coarse smoke: density / 2, share of the key its own mass takes, mean heat / 2
uniform vec2 u_size;
uniform float u_z;
uniform vec3 u_col[8]; uniform int u_nCol;
uniform vec3 u_hot[8]; uniform float u_glow[8]; uniform int u_nHot; uniform float u_smooth;
uniform float u_lobes;        // how much a lobe's own side shows
uniform vec3 u_open;          // where it is thin: share of the lobes that is gone, how far the rest is drawn out, all one way 0 … 1 each its own
uniform vec2 u_way;           // which way
flat in vec4 v_p;
flat in vec4 v_q;
layout(location = 0) out vec4 o_albedo;
layout(location = 1) out vec4 o_aux;
layout(location = 2) out vec4 o_mat;
// a number 0..1 of puff id and n: integers, so every GPU draws the same lobes
float h1(uint id, int n) {
  uint h = id * 0x9E3779B9u ^ uint(n) * 0x85EBCA6Bu;
  h ^= h >> 15; h *= 0x2C1B3C6Du; h ^= h >> 12; h *= 0x297A2D39u; h ^= h >> 15;
  return float(h >> 8) / 16777216.0;
}
void main() {
  vec2 p = gl_FragCoord.xy - v_p.xy - 0.5;
  float r = v_p.z, best = -1.0;
  uint id = uint(v_q.z * 65535.0);
  bool worn = u_open.x + u_open.y > 0.0;
  vec3 n = vec3(0.0);
  float own = 0.0;
  for (int i = 0; i < 7; i++) {
    float a = v_p.w + float(i) * 1.9 + 1.7 * h1(id, i), rr = i == 0 ? r * 0.84 : r * (0.3 + 0.38 * h1(id, i + 16));
    vec2 q = i == 0 ? p : p - vec2(cos(a), sin(a)) * (i < 5 ? r * 1.1 - rr : r * (0.15 + 0.3 * h1(id, i + 32)));
    if (worn) {                                    // where little is left a lobe is gone, or drawn out into a tongue: both go along with their puff
      vec2 at = gl_FragCoord.xy - q, w = normalize(mix(u_way, vec2(cos(a), sin(a)), u_open.z) + vec2(1e-3, 0.0)), v = vec2(-w.y, w.x);
      if (h1(id, i + 64) < u_open.x * (1.0 - smoothstep(0.3, 1.25, min(v_q.x * 1.3, texture(u_field, at / u_size).r * 2.2)))) continue;
      float g = h1(id, i + 80), k = u_open.y * (0.1 + 1.1 * g * g) * (1.0 - smoothstep(0.1, 0.9, min(v_q.x * 1.3, texture(u_field, (at + w * rr * 1.4) / u_size).r * 2.2)));   // (thin where its tip is)
      float x = dot(q, w) / (1.0 + step(0.0, dot(q, w)) * 1.8 * k);                                          // drawn out at its far end only, and pointed there
      q = w * x + v * dot(q, v) / (1.0 - 0.85 * min(1.0, 1.6 * k) * clamp(x / rr, 0.0, 1.0));
    }
    float d2 = dot(q, q);
    if (d2 > rr * rr) continue;
    float s = sqrt(rr * rr - d2), h = s + (i == 0 ? 0.0 : i < 5 ? 0.16 * r : 0.45 * r);
    if (h > best) { best = h; n = vec3(q, s) / rr; own = h1(id, i + 48); }
  }
  if (best < 0.0) discard;
  vec2 uv = gl_FragCoord.xy / u_size, e = 1.6 / vec2(textureSize(u_field, 0));
  vec3 f = texture(u_field, uv).rgb;
  vec2 g = vec2(texture(u_field, uv + vec2(e.x, 0.0)).r - texture(u_field, uv - vec2(e.x, 0.0)).r, texture(u_field, uv + vec2(0.0, e.y)).r - texture(u_field, uv - vec2(0.0, e.y)).r);
  // the whole mass gives the form, the lobe its detail
  vec2 m = -g * 1.8;
  float ml = length(m), nl = length(n.xy);
  if (ml > 0.9) m *= 0.9 / ml;
  vec2 nn = m * 0.6 + n.xy * (u_lobes * smoothstep(0.25, 0.95, nl));
  float t = clamp(0.62 * v_q.x + 0.38 * min(1.0, f.x * 2.0), 0.0, 0.999);
  vec3 col = u_col[min(int(t * float(u_nCol)), u_nCol - 1)];
  float em = 0.0;
  if (u_nHot > 0) {
    // each lobe has a heat of its own (u_smooth: less and less so, the mass's instead); the rim of the mass cools first,
    // the last glow is deep in it
    float h = mix(v_q.y, f.b * 2.0, u_smooth), ht = h - 0.3 + (own - 0.5) * 0.4 * (1.0 - u_smooth) - 0.35 * (1.0 - min(1.0, f.x * 1.6)) * clamp(1.3 - h, 0.0, 1.0);
    if (ht > 0.0) { int hi = min(int(ht / 0.75 * float(u_nHot)), u_nHot - 1); col = u_hot[hi]; em = u_glow[hi]; }
  }
  o_albedo = vec4(col, em > 0.0 ? 1.0 / 255.0 : 0.0);          // (occluder byte 1: it glows, but not into the global light)
  o_aux = vec4(u_z, em, (nn * 127.0 + 128.0) / 255.0);
  o_mat = vec4(0.0, 0.0, floor(f.y * 5.0 + 0.5) / 5.0, 0.0);
  gl_FragDepth = clamp(0.5 - (v_q.z * 12.0 + best) / 128.0, 0.0, 1.0);
}`;
