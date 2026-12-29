// @ts-check
// marks/drawn — a way of marks.js: A DRAWING FROM ITS AGE, the designed shape of ONE thing that happens: a slash, an impact, a nova, a ward that flares, a kick-off, a
// stamp, a glyph that writes itself. You draw it; it is fired where and when it happens, or stands in a schedule. Its age counts in ticks: a hit-pause
// holds the frame, a replay repeats it, a loop closes. What flies off it and meets things: particles.js. What turns into something else: staged.
//
//   const clash = { life: 0.3, flash: [42, 0.9], draw(b, e) { e.layer('body');
//     for (let i = 0; i < 12; i++) if (e.keep(i)) { const a = i * 0.52, r = (4 + 40 * e.u) * (0.6 + 0.4 * e.rand(i)); e.shard(Math.cos(a) * r, Math.sin(a) * r, Math.cos(a) * r * 1.4, Math.sin(a) * r * 1.4, 3 * (1 - e.u), e.tone(5 - e.u * 4)); } } };
//   const marks = life.add(createMarks({ go: drawn(), look: { clash }, colors: { hot: EMBER, cold: ICE } }));
//   marks.fire('clash', x, y, { dir: -30, ramp: 'cold' });      bridgeLife(app.events, life, { hit: { strike: 'clash' } });
//
// drawn({ … })
//   schedule  the events of a loop or a film: [{ at (s), type, x, y, and what fire() takes }]: drawn across the seam too, once without a loop
//   cap 64 alive at once, a fire past it takes the oldest one's place · limit 5000 shapes a frame: over it the oldest are thinned (keep() says which marks go)
//   light     { most 3, gain 1 }: flashes a frame, the newest first ('low' quality: 1), and their strength
//   fall 1    the pull on flying marks, down the screen: 0 seen from above, 0.3 under water, -1 upside down
//
// fire(type, x, y, { … })   face 1 | -1 (left, mirrored) · dir degrees instead, 0 right, 90 down · ramp, accent: names of `colors` · size 1 · pace 1: how
// fast it plays · fall · seed (counts up) · variant 0 · path: what it rides (a body, any place that moves): x, y are then the offset from it.
//
// look: { name: a drawing }, a drawing { life s, draw(b, e), flash?, reach 120 px round it (culling), cost shapes (counted when absent) } and any option
// of fire but `path`, its defaults. draw(b, e): b the Batch, e { x, y, k (px scale), age s, u 0..1, seed, variant, face, tone(0..5), accent(0..5), rand(i, j)
// 0..1, keep(i), layer('back' | 'body' | 'edge' | 'lit') and, in LOCAL px (u forward, v down, radians from forward): arc(u, v, ru, rv, from, span, width, c),
// shard(u0, v0, u1, v1, width, c), line(u0, v0, u1, v1, c), dot(u, v, c), drop(px): lowers the next marks by px × fall }. flash: [radius, intensity] (fades
// out) or (e, out) => { out = [u, v, radius, intensity] }: a light at the play plane, gi 0; out of a solid it moves to the nearest open px.
//
// colors: { name: [dark … light] }, each of 2 steps or more; a ramp named after a drawing is that one's, the first is everybody else's; or one ramp for all.
// Marks lie between FRONT and SURFACE and are unlit px of the ramp ('lit': matter that the scene lights). Behind the play plane no flash. HANDS OUT besides:
// define(name, drawing), recipe(name), has(name), drawAt(b, t, schedule, T), lightsAt(r, t, schedule, T). No allocation in update / draw / lights.

import { hash2 } from '../core/rng.js';
import { hexToLinear, lightness } from '../core/math.js';
import { takes } from '../core/options.js';
import { pathOf } from '../core/plugs.js';
import { STEP } from '../core/loop.js';
import { Batch, LINE_STRIDE, makeStyle } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';
import { materialId } from '../gfx/material.js';
import { CT, CCAMX, CCAMY, CVW, CVH, CLOOP, onPlane } from '../live/core.js';

/** @typedef {{ face?: number, dir?: number, ramp?: string, accent?: string, size?: number, seed?: number, variant?: number,
 *   pace?: number, fall?: number, path?: any }} StrikeOpts
 * @typedef {StrikeOpts & { at: number, type: string, x: number, y: number }} StrikeRow   at: seconds into the loop or film
 * @typedef {Omit<StrikeOpts, 'path'> & { life: number, draw: (b: any, e: StrikeEvent) => void, cost?: number, reach?: number,
 *   flash?: [number, number] | ((e: StrikeEvent, out: Float64Array) => void) }} StrikeRecipe
 * @typedef {typeof EV} StrikeEvent */

const OPTIONS = takes('drawn', 'schedule cap limit light fall');
/** what fire() takes, what a row of a schedule may hold besides, and what a drawing may */
const FIRE = 'face dir ramp accent size pace fall seed variant path'.split(' '), SCHED = ['at', 'type', 'x', 'y'], DRAWING = 'life draw flash reach cost'.split(' ');

const { sin, cos, sqrt, PI, ceil, floor, round, min, max, abs } = Math;
const TONES = 6, DEAD = 255;

// The strike being drawn, and the marks it is made of. Every float travels in a typed array: as an argument, a return value
// or an object field it is a heap object wherever the call is not inlined (19 KB a frame for one nova, measured).
const V = new Float64Array(14), VX = 0, VY = 1, K = 2, A = 3, U = 4, FX = 5, FY = 6, SX = 7, SY = 8, DET = 9, DROP = 10, LIFE = 11, FALL = 12, WS = 13;
const I = new Int32Array(4), SEED = 0, VAR = 1, FACE = 2;
/** tones 0..5 of the ramp, 6..11 of the accent */
const T = new Int32Array(TONES * 2);
/** the next straight mark: from local (0, 1) to (2, 3), 4 = its width */
const M = new Float64Array(5);
/** the next arc: centre u, v, radii, start, span (radians from forward), width; [7] 1 = the same width all along */
const P = new Float64Array(8);
/** a flash: u, v, radius, intensity */
const F = new Float64Array(4);
/** the moment a schedule is read at: seconds, and the length of the loop (0 = it plays once) */
const NOW = new Float64Array(2);
const X = new Float32Array(130), Y = new Float32Array(130), W = new Float32Array(130), TRI = new Float32Array(6);
const L = new Float32Array(LINE_STRIDE * 128);
let ln = 0;
/** the kit's styles by layer @type {Record<string, any>} */ let S = {};
/** @type {any} */ let B = null;

/** hash2, looked up: 0..1 for (i, j) of a strike; I[SEED] is where the strike reads the table */
const N = Float64Array.from({ length: 4096 }, (_, i) => hash2(i, 0x7e1, 0x51));
const h = (/** @type {number} */ i, /** @type {number} */ j) => N[(i * 61 + j * 977 + I[SEED]) & 4095];
/** mark i is drawn at this strike's share of the shape limit */
const keep = (/** @type {number} */ i) => V[DET] >= 1 || h(i, 15) < V[DET];
// A built-in reads its age as V[A] * (its own life / V[LIFE]): a copy with another life plays the same drawing over that one.

/** queue the mark in M as a line; flush() draws the queue */
function line(/** @type {number} */ c) {
  if (ln === 128) flush();
  const o = ln++ * LINE_STRIDE, x = V[VX], y = V[VY] + V[DROP];
  L[o] = x + M[0] * V[FX] + M[1] * V[SX]; L[o + 1] = y + M[0] * V[FY] + M[1] * V[SY];
  L[o + 2] = x + M[2] * V[FX] + M[3] * V[SX]; L[o + 3] = y + M[2] * V[FY] + M[3] * V[SY];
  L[o + 4] = M[4]; L[o + 5] = c;
}
function flush() { if (ln) { B.lines(L, ln); ln = 0; } }

/** draw the mark in M as a splinter: its width at the start, a point at the end */
function shard(/** @type {number} */ c) {
  const x = V[VX], y = V[VY] + V[DROP];
  X[0] = x + M[0] * V[FX] + M[1] * V[SX]; Y[0] = y + M[0] * V[FY] + M[1] * V[SY]; W[0] = M[4] * V[WS];
  X[1] = x + M[2] * V[FX] + M[3] * V[SX]; Y[1] = y + M[2] * V[FY] + M[3] * V[SY]; W[1] = 0;
  B.polyline(X, Y, 2, W, c);
}

/** draw the arc in P: a third of a px off the true curve at most; thinned, it keeps at least half its segments */
function arc(/** @type {number} */ c) {
  const n = min(128, max(3, ceil(abs(P[5]) * sqrt(max(1, P[2], P[3])) * 0.75 * max(0.5, V[DET])))), x = V[VX], y = V[VY] + V[DROP];
  for (let i = 0; i <= n; i++) {
    const p = i / n, a = P[4] + p * P[5], u = P[0] + P[2] * cos(a), v = P[1] + P[3] * sin(a);
    X[i] = x + u * V[FX] + v * V[SX]; Y[i] = y + u * V[FY] + v * V[SY];
    W[i] = (P[7] ? P[6] : P[6] * sin(p * PI)) * V[WS];
  }
  B.polyline(X, Y, n + 1, W, c);
}

/** M = [reach, width, turn]: eight tapered rays, long and short in turn, and a hot core */
function star(/** @type {number} */ c, /** @type {number} */ hot) {
  const s = M[0], w = M[1], turn = M[2];
  M[0] = M[1] = 0; M[4] = w;
  for (let i = 0; i < 8; i++) { const a = turn + i * PI / 4, l = i & 1 ? s * 0.52 : s; M[2] = cos(a) * l; M[3] = sin(a) * l; shard(c); }
  M[2] = M[3] = 0; M[4] = w * 1.25; line(hot);
  M[0] = -s * 0.5; M[2] = s * 0.5; M[4] = 1; line(hot);
  M[0] = M[2] = 0; M[1] = -s * 0.5; M[3] = s * 0.5; line(hot);
  flush();
}

/** what a recipe is handed: the strike being drawn, and the brushes (see the head of this file) */
const EV = {
  get x() { return V[VX]; }, get y() { return V[VY]; }, get k() { return V[K]; }, get age() { return V[A]; }, get u() { return V[U]; },
  get seed() { return I[3]; }, get variant() { return I[VAR]; }, get face() { return I[FACE]; },
  /** @param {number} i 0 dark .. 5 light, of the strike's ramp */ tone: (i) => T[i < 0 ? 0 : i > 5 ? 5 : i | 0],
  /** @param {number} i 0 dark .. 5 light, of its accent ramp */ accent: (i) => T[TONES + (i < 0 ? 0 : i > 5 ? 5 : i | 0)],
  /** 0..1, the same for the same (i, j) of this strike @param {number} i @param {number} [j] */ rand: (i, j = 0) => h(i | 0, j | 0),
  keep,
  /** @param {'back' | 'body' | 'edge' | 'lit'} name behind the actor, before it, on top; lit: matter, before the ground */
  layer(name) { const s = S[name]; if (!s) throw new Error(`drawn: no layer "${name}" (back, body, edge, lit)`); B.style(s); },
  /** @param {number} px world px the next marks are lowered by, × fall (gravity, whatever way the strike points) */ drop(px) { V[DROP] = px * V[FALL]; },
  /** a crescent (width 0 at both ends) @param {number} u @param {number} v @param {number} ru @param {number} rv @param {number} from @param {number} span @param {number} width @param {number} color */
  arc(u, v, ru, rv, from, span, width, color) { P[0] = u; P[1] = v; P[2] = ru; P[3] = rv; P[4] = from; P[5] = span; P[6] = width; P[7] = width < 1.5 ? 1 : 0; arc(color); },
  /** width at (u0, v0), a point at (u1, v1) @param {number} u0 @param {number} v0 @param {number} u1 @param {number} v1 @param {number} width @param {number} color */
  shard(u0, v0, u1, v1, width, color) { M[0] = u0; M[1] = v0; M[2] = u1; M[3] = v1; M[4] = width; shard(color); },
  /** 1 px wide @param {number} u0 @param {number} v0 @param {number} u1 @param {number} v1 @param {number} color */
  line(u0, v0, u1, v1, color) { M[0] = u0; M[1] = v0; M[2] = u1; M[3] = v1; M[4] = 1; line(color); flush(); },
  /** @param {number} u @param {number} v @param {number} color */
  dot(u, v, color) { B.pixel(V[VX] + u * V[FX] + v * V[SX], V[VY] + V[DROP] + u * V[FY] + v * V[SY], color); },
};

/**
 * The brushes underneath, for a drawing of yours that is drawn hundreds of times a frame: the strike in V, I and T, the next mark in
 * M or P, all in typed slots, because a float that crosses a call is a heap object. Its lines wait in a queue: flush() before a change of layer.
 */
export const PEN = {
  V, I, T, M, P, F, X, Y, W, TRI, h, keep, line, flush, shard, arc, star,
  /** the Batch and the styles by layer, inside draw() */ get batch() { return B; }, get styles() { return S; },
  at: Object.freeze({ VX, VY, K, A, U, FX, FY, SX, SY, DET, DROP, LIFE, FALL, WS, SEED, VAR, FACE, TONES }),
};

// ---- the kit -------------------------------------------------------------------------------

const NONE = /** @type {StrikeOpts} */ (Object.freeze({}));
/** nowhere near any view: the bounds of a kit with nothing to draw */
const AWAY = 1e9;

/** the strikes of a ring or of a schedule, one column per field @param {number} n */
const table = (n) => ({
  n, type: new Uint8Array(n).fill(DEAD), at: new Int32Array(n), x: new Float32Array(n), y: new Float32Array(n), fx: new Float32Array(n), fy: new Float32Array(n),
  face: new Int8Array(n), ramp: new Uint8Array(n), accent: new Uint8Array(n), variant: new Uint8Array(n), size: new Float32Array(n), seed: new Int32Array(n), base: new Int32Array(n),
  pace: new Float64Array(n), fall: new Float64Array(n),
  path: /** @type {Array<import('../core/plugs.js').Path | null>} */ (new Array(n).fill(null)),
});
/** where a path is now */
const PT = new Float64Array(3);

/** Drawings from their age (the header).
 * @param {{ schedule?: StrikeRow[] | null, cap?: number, limit?: number, light?: { most?: number, gain?: number } | null, fall?: number }} [o] */
export const drawn = (o = {}) => ({ ...o, make });
make.lengths = ['schedule.x', 'schedule.y'];
make.word = 'drawn'; make.uses = 'colors look plane';

const DEFINE_OPTIONS = takes('drawn.define', 'face dir ramp accent size seed variant pace fall life draw cost reach flash');

/** @param {any} o its options @param {import('./shared.js').Common} q @returns {any} */
function make(o, q) {
  OPTIONS(o);
  const one = Array.isArray(q.colors) || ArrayBuffer.isView(q.colors), names = one ? [''] : Object.keys(q.colors), lamp = o.light ?? {};
  const cap = max(1, min(1024, round(o.cap ?? 64))), limit = max(64, round(o.limit ?? 5000)), flashes = max(0, round(lamp.most ?? 3));
  const gain = lamp.gain ?? 1, fall0 = o.fall ?? 1, seed0 = (q.seeded ?? 1) | 0, unit = q.S.k;
  if (!q.look || typeof q.look !== 'object' || Array.isArray(q.look)) throw new Error('drawn: look: { name: { life, draw(b, e) } }: what it can draw, by name');
  if (!q.colored) throw new Error('drawn: colors is required: { name: [0xRRGGBB, …] }, dark to light, palette colours');

  // six tones and one light colour per ramp
  const tones = new Int32Array(names.length * TONES), glow = names.map(() => new Float32Array(3));
  names.forEach((name, i) => {
    const r = one ? q.colors : q.colors[name], m = r ? r.length : 0;
    if (!(m >= 2)) throw new Error(`drawn: colors${one ? '' : `.${name}`} needs at least 2 colours, dark to light`);
    if (lightness(r[0]) > lightness(r[m - 1])) throw new Error(`drawn: colors${one ? '' : `.${name}`} runs light to dark; give it dark to light`);
    for (let j = 0; j < TONES; j++) tones[i * TONES + j] = r[round(j * (m - 1) / (TONES - 1))];
    const c = hexToLinear(tones[i * TONES + 3]), top = max(c[0], c[1], c[2], 1e-3);
    for (let j = 0; j < 3; j++) glow[i][j] = c[j] / top;
  });

  const unlit = materialId({ unlit: true });
  const style = (/** @type {number} */ z, lit = false) => makeStyle({ z, occ: 0, emis: 0, emisGI: null, outline: null, shade: lit ? 'round' : 'flat', mat: lit ? 0 : unlit });
  const styles = { back: style(Z.ACTOR + 0.01), body: style(Z.FRONT + 0.02), edge: style(Z.FRONT + 0.012), lit: style(Z.SURFACE - 0.012, true) };

  /** recipes by id @type {Array<StrikeRecipe & { cost: number, reach: number }>} */ const recipes = [];
  /** @type {Record<string, number>} */ const ids = Object.create(null);
  /** @type {number[]} default ramp, by id */ const ramps0 = [];

  const R = table(cap);
  /** the kit's own schedule, compiled @type {ReturnType<typeof table> | null} */ let own = null;
  /** the tables handed to drawAt / lightsAt, compiled @type {WeakMap<StrikeRow[], ReturnType<typeof table>>} */ const lent = new WeakMap();
  let fired = 0, clock = 0, live = 0;
  /** the manager's context while the kit is in one @type {any} */ let ctx = null;

  // the strikes of the frame, newest first
  const list = new Int32Array(cap), ages = new Int32Array(cap), share = new Int32Array(cap);
  /** @type {any[]} */ const from = new Array(cap).fill(null);
  let n = 0;

  const rampId = (/** @type {string | undefined} */ name, /** @type {number} */ dflt) => {
    if (name === undefined) return dflt;
    const i = names.indexOf(name);
    if (i < 0) throw new Error(`drawn: no ramp "${name}" (${names.join(', ')})`);
    return i;
  };
  const idOf = (/** @type {string} */ type) => {
    const id = ids[type];
    if (id === undefined) throw new Error(`drawn: no drawing "${type}" (${Object.keys(ids).join(', ')}; add one with define)`);
    return id;
  };

  /** write one strike into row j of a table: its own options, else those of its recipe's row, else the kit's */
  function put(/** @type {ReturnType<typeof table>} */ t, /** @type {number} */ j, /** @type {string} */ type, /** @type {number} */ x, /** @type {number} */ y, /** @type {StrikeOpts} */ e, /** @type {number} */ seed, sched = false) {
    const id = idOf(type), d = recipes[id], ramp = rampId(e.ramp ?? d.ramp, ramps0[id]), accent = rampId(e.accent ?? d.accent, ramp);
    const side = e.face ?? d.face, dir = e.dir ?? d.dir, pace = e.pace ?? d.pace ?? 1;
    for (const f in e) if (!FIRE.includes(f) && !(sched && SCHED.includes(f))) throw new Error(`drawn: "${type}": no option "${f}" (have: ${FIRE.join(' ')})`);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error(`drawn: "${type}" needs a finite x, y (got ${x}, ${y})`);
    if (!(pace > 0)) throw new Error(`drawn: "${type}" needs a pace above 0 (got ${pace})`);
    const face = (side ?? 1) < 0 ? -1 : 1, turned = dir !== undefined, g = (dir ?? 0) * PI / 180;
    t.x[j] = round(x); t.y[j] = round(y);
    t.fx[j] = turned ? round(cos(g) * 1e6) / 1e6 : face; t.fy[j] = turned ? round(sin(g) * 1e6) / 1e6 : 0;
    t.face[j] = turned && side === undefined ? (t.fx[j] < 0 ? -1 : 1) : face;
    t.ramp[j] = ramp; t.accent[j] = accent; t.variant[j] = e.variant ?? d.variant ?? 0; t.size[j] = e.size ?? d.size ?? 1;
    t.pace[j] = pace; t.fall[j] = e.fall ?? d.fall ?? fall0; t.seed[j] = e.seed ?? d.seed ?? seed; t.base[j] = floor(hash2(t.seed[j], id, 0x2f) * 4096);
    t.path[j] = e.path ? pathOf(e.path) : null; t.type[j] = id;
  }

  /** @param {StrikeRow[]} rows */
  function compile(rows) {
    const t = table(rows.length);
    rows.forEach((r, j) => {
      if (!Number.isFinite(r.at)) throw new Error(`drawn: schedule[${j}] needs at (seconds)`);
      put(t, j, r.type, r.x, r.y, r, seed0 * 7919 + j * 31, true);
      t.at[j] = round(r.at * 60);
    });
    return t;
  }

  /** ticks a strike lives, read from its recipe now: define() may have changed it */
  const endOf = (/** @type {ReturnType<typeof table>} */ t, /** @type {number} */ j) => max(1, round(recipes[t.type[j]].life * 60 / t.pace[j])) | 0;

  /** newest first, at most cap: the oldest fall off the end */
  function insert(/** @type {any} */ t, /** @type {number} */ j, /** @type {number} */ age) {
    if (n === cap) { if (ages[n - 1] <= age) return; n--; }
    let i = n++;
    for (; i > 0 && ages[i - 1] >= age; i--) { list[i] = list[i - 1]; ages[i] = ages[i - 1]; from[i] = from[i - 1]; }
    list[i] = j; ages[i] = age; from[i] = t;
  }

  /** collect what is alive: the ring, and a schedule at the moment in NOW */
  function gather(/** @type {boolean} */ ring, /** @type {ReturnType<typeof table> | null} */ sch) {
    n = 0;
    if (ring && live) for (let j = 0; j < cap; j++) if (R.type[j] !== DEAD) insert(R, j, R.at[j]);
    if (!sch) return;
    const N = NOW[1] > 0 ? max(1, round(NOW[1] * 60)) : 0, now = floor(NOW[0] * 60 + 0.5 + 1e-6);
    for (let j = 0; j < sch.n; j++) {
      const end = endOf(sch, j);
      let age = now - sch.at[j];
      if (N) { age = ((age % N) + N) % N; for (; age < end; age += N) insert(sch, j, age); } else if (age >= 0 && age < end) insert(sch, j, age);
    }
  }

  /** make list[i] the strike the recipes read */
  function load(/** @type {number} */ i) {
    const t = from[i], j = list[i], f = t.path[j], id = t.type[j], rec = recipes[id], a = ages[i] * STEP * t.pace[j];
    if (f) f(NOW[0], PT);
    V[VX] = t.x[j] + (f ? round(PT[0]) : 0); V[VY] = t.y[j] + (f ? round(PT[1]) : 0);
    V[K] = unit * t.size[j]; V[A] = a; V[U] = min(1, a / rec.life); V[LIFE] = rec.life; V[FALL] = t.fall[j]; V[DET] = V[WS] = 1; V[DROP] = 0;
    const m = t.face[j], fx = V[FX] = t.fx[j], fy = V[FY] = t.fy[j];
    V[SX] = -fy * m; V[SY] = fx * m;
    I[SEED] = t.base[j]; I[3] = t.seed[j]; I[VAR] = t.variant[j]; I[FACE] = m;
    for (let c = 0; c < TONES; c++) { T[c] = tones[t.ramp[j] * TONES + c]; T[TONES + c] = tones[t.accent[j] * TONES + c]; }
    return rec;
  }

  /** drop what the view cannot show, so it takes no share of the limit */
  function cull(/** @type {Float64Array} */ v, /** @type {number} */ margin) {
    const p = kit.plane, s = p ? p.scale : 1, x0 = v[CCAMX] - (p ? p.off[0] : 0), y0 = v[CCAMY] - (p ? p.off[1] : 0);   // the view in the kit's own px
    let m = 0;
    for (let i = 0; i < n; i++) {
      const rec = load(i), r = rec.reach * V[K] * s + margin;
      if (V[VX] + r < x0 || V[VX] - r > x0 + v[CVW] || V[VY] + r < y0 || V[VY] - r > y0 + v[CVH]) continue;
      list[m] = list[i]; ages[m] = ages[i]; from[m] = from[i]; m++;
    }
    n = m;
  }

  /** draw the list; returns the shapes queued */
  function paint(/** @type {any} */ b) {
    S = styles; B = b; ln = 0;
    // the Batch itself under any offset stand-in: it counts the shapes
    let root = b;
    for (let i = 0; i < 4 && typeof root.count !== 'number' && root.target; i++) root = root.target;
    const counts = typeof root.count === 'number', c0 = counts ? root.count : 0;
    // every strike gets a floor, the rest of the limit goes to the newest first
    const floor0 = floor(limit / (2 * max(1, n)));
    let rest = limit, thinned = 0;
    for (let i = 0; i < n; i++) { const c = costOf(i); share[i] = min(c, floor0); rest -= share[i]; }
    for (let i = 0; i < n; i++) { const c = costOf(i), more = min(c - share[i], rest); share[i] += more; rest -= more; if (share[i] < c) thinned++; }
    // a plane's batch sizes all it is given about ONE point, the kit's origin (and leaves lists of widths as they are)
    const s = kit.plane ? kit.plane.scale : 1, gx = kit.origin[0] * (1 - s), gy = kit.origin[1] * (1 - s);
    // oldest first, so the newest lies on top
    for (let i = n - 1; i >= 0; i--) {
      const c = costOf(i), rec = load(i);
      V[DET] = min(1, share[i] / c);
      if (s !== 1) { V[VX] = (V[VX] - gx) / s; V[VY] = (V[VY] - gy) / s; V[WS] = s; }   // each strike lands on its own place, at that size
      const c1 = counts ? root.count : 0;
      B.style(styles.body);
      rec.draw(b, EV); flush();
      // a recipe that ignores keep(), or costs more than it said, is cut at its share (plus what nobody claimed)
      if (counts) { const over = root.count - c1 - share[i]; if (over > 0) { const cut = max(0, over - rest); root.count -= cut; rest -= over - cut; } }
    }
    if (n) b.resetStyle();
    stats.live = n; stats.thinned = thinned; stats.shapes = counts ? root.count - c0 : 0;
    B = null;
    return stats.shapes;
  }
  /** arcs take more segments as they grow */
  const costOf = (/** @type {number} */ i) => { const t = from[i], j = list[i], k = unit * t.size[j], c = recipes[t.type[j]].cost; return k > 1 ? ceil(c * sqrt(k)) : c; };

  const light = { x: 0, y: 0, radius: 0, intensity: 0, color: /** @type {any} */ (glow[0]), kind: 'glow', gi: 0, name: 'strike' };
  /**
   * A hit lands ON things, and a light inside a solid draws a hard star and leaves the wall round it dark: move it to
   * the nearest open px, back along the blow first, then up, sideways, down. False: it is buried, there is no light.
   */
  function clear(/** @type {any} */ col) {
    if (!col.solidAt(light.x, light.y)) return true;
    const x = light.x, y = light.y, bx = -round(V[FX]), by = -round(V[FY]);
    for (let d = 4; d <= 20; d += 4) for (let q = 0; q < 5; q++) {
      light.x = x + d * (q === 0 ? bx : q === 2 ? 1 : q === 3 ? -1 : 0); light.y = y + d * (q === 0 ? by : q === 1 ? -1 : q === 4 ? 1 : 0);
      if (!col.solidAt(light.x, light.y)) return true;
    }
    return false;
  }
  /** submit the flashes of the list, newest first @param {any} r @param {any} [col] what is solid */
  function shine(r, col) {
    // behind the play plane there is nothing a lamp could light: the marks alone are the flash
    const p = kit.plane, s = p ? p.scale : 1, ox = p ? p.off[0] : 0, oy = p ? p.off[1] : 0, most = p && p.behind ? 0 : r.quality === 'low' ? min(1, flashes) : flashes;
    let c = 0;
    for (let i = 0; i < n && c < most; i++) {
      const rec = load(i), f = rec.flash;
      if (!f) continue;
      F[0] = F[1] = F[2] = F[3] = 0;
      if (typeof f === 'function') f(EV, F); else { F[2] = f[0]; F[3] = f[1] * (1 - V[U]) * (1 - V[U]); }
      const power = F[3] * gain, k = V[K] * s;
      if (!(power >= 0.03) || !(F[2] > 0)) continue;
      const u = F[0] * k, v = F[1] * k;
      light.x = round(V[VX] + u * V[FX] + v * V[SX]) + ox; light.y = round(V[VY] + u * V[FY] + v * V[SY]) + oy;
      light.radius = F[2] * k; light.intensity = power; light.color = glow[from[i].ramp[list[i]]];
      if (col && !clear(col)) continue;
      r.addLight(light); c++;
    }
    stats.flashes = c;
    return c;
  }

  const stats = { live: 0, shapes: 0, thinned: 0, flashes: 0 };
  const bounds = new Float32Array([AWAY, AWAY, 0, 0]);
  /** the box round every live strike, and the places of the schedule; far away when there is none */
  function fit() {
    const s = kit.plane ? kit.plane.scale : 1;
    let x0 = AWAY, y0 = AWAY, x1 = -AWAY, y1 = -AWAY;
    for (let q = 0; q < 2; q++) {
      const t = q ? own : R;
      if (!t || (!q && !live)) continue;
      for (let j = 0; j < t.n; j++) {
        if (t.type[j] === DEAD) continue;
        const f = t.path[j], r = recipes[t.type[j]].reach * unit * t.size[j] * s;
        if (q && f) { bounds[0] = bounds[1] = 0; bounds[2] = bounds[3] = Infinity; return; }     // it goes where its body goes
        if (f) f(NOW[0], PT);
        const x = t.x[j] + (f ? PT[0] : 0), y = t.y[j] + (f ? PT[1] : 0);
        if (x - r < x0) x0 = x - r; if (x + r > x1) x1 = x + r; if (y - r < y0) y0 = y - r; if (y + r > y1) y1 = y + r;
      }
    }
    bounds[0] = x0; bounds[1] = y0; bounds[2] = max(0, x1 - x0); bounds[3] = max(0, y1 - y0);
  }

  const loopOf = (/** @type {any} */ c) => (c ? c.v[CLOOP] : 0);
  /** NOW = the manager's clock, or the kit's own ticks without one */
  const clockOf = (/** @type {any} */ c) => { NOW[0] = c ? c.v[CT] : clock * STEP; NOW[1] = c ? c.v[CLOOP] : 0; };
  const lend = (/** @type {StrikeRow[] | null | undefined} */ rows) => {
    if (!rows) return own;
    let t = lent.get(rows);
    if (!t || t.n !== rows.length) lent.set(rows, t = compile(rows));
    return t;
  };

  const kit = {
    kind: 'drawn', bounds, count: 0, reactive: false, always: true, stat: new Float32Array(2), stats,
    plane: /** @type {import('../live/core.js').Plane | null} */ (null), origin: new Float32Array(2),
    /** lit while a strike lives: only then does it take one of the manager's light slots */
    get lit() { return live > 0 || (own !== null && (clockOf(ctx), gather(false, own), n > 0)); },

    /** Start a strike now. @param {string} type @param {number} x world px (on a plane: its layer's) @param {number} y @param {StrikeOpts} [e] */
    fire(type, x, y, e = NONE) {
      if (loopOf(ctx) > 0) throw new Error(`drawn: fire("${type}"): this scene is a loop of ${loopOf(ctx)} s, and what an event fires cannot close it. Give the hits as drawn({ schedule: [{ at: seconds, type, x, y }] })`);
      let j = 0;
      for (let i = 0; i < cap; i++) { if (R.type[i] === DEAD) { j = i; break; } if (R.at[i] > R.at[j]) j = i; }
      const free = R.type[j] === DEAD;
      put(R, j, type, x, y, e, seed0 * 7919 + fired * 31);                     // (throws on a wrong name or place: nothing has changed then)
      if (free) live++;
      R.at[j] = 0; fired++; kit.count = live; kit.stat[1]++;
      fit();
    },
    /** @param {string} type */ has: (type) => type in ids,
    /** The whole row of a recipe, to copy and change, with the ramp it wears by its name. @param {string} type @returns {StrikeRecipe & { cost: number, reach: number }} */
    recipe(type) { const row = recipes[idOf(type)]; return names.includes(type) ? { ramp: type, ...row } : { ...row }; },

    /** Add or replace a recipe of this kit. @param {string} name @param {StrikeRecipe} recipe */
    define(name, recipe) {
      DEFINE_OPTIONS(recipe);
      if (!recipe || typeof recipe.draw !== 'function' || !(recipe.life > 0)) throw new Error(`drawn: look.${name}: needs { life: seconds, draw(b, e) }`);
      for (const f in recipe) if (!FIRE.includes(f) && !DRAWING.includes(f)) throw new Error(`drawn: look.${name} has no field "${f}" (have: ${DRAWING.join(' ')}, and what fire() takes: ${FIRE.join(' ')})`);
      let id = ids[name];
      if (id === undefined) {
        id = recipes.length;
        if (id >= DEAD) throw new Error('drawn: at most 255 drawings');
        ids[name] = id;
      }
      ramps0[id] = max(0, names.indexOf(name));
      recipes[id] = { ...recipe, cost: recipe.cost ?? 1, reach: recipe.reach ?? 120 };
      put(table(1), 0, name, 0, 0, NONE, 0);                                   // (a wrong option in the row is named here, not at the first hit)
      if (recipe.cost === undefined) recipes[id].cost = measure(name);
      return kit;
    },

    /** One tick: every fired strike ages. @param {number} [_dt] @param {any} [_ctx] */
    update(_dt, _ctx) {
      clock++; live = 0;
      for (let j = 0; j < cap; j++) {
        if (R.type[j] === DEAD) continue;
        if (++R.at[j] >= endOf(R, j)) { R.type[j] = DEAD; R.path[j] = null; } else live++;
      }
      kit.count = live; kit.stat[0] = live;
      fit();
    },

    /** The life manager calls this in both passes; everything is drawn in the front one. @param {any} b @param {any} [c] @param {0|1} [pass] */
    draw(b, c, pass) {
      if (pass === 0) return;
      clockOf(c); gather(true, own);
      // (a kit that a body carries, life.attach, is drawn away from the place it gives: nothing is left out of it here)
      if (c && (kit.plane ? b.target && typeof b.target.count === 'number' : c === ctx)) cull(c.v, 32);
      paint(b);
    },
    /** Submit the flashes. @param {any} r the renderer @param {any} [c] */
    lights(r, c) {
      clockOf(c); gather(true, own);
      const here = c && c === ctx && !kit.plane;
      if (here) cull(c.v, 160);
      return shine(r, here ? c.collider : null);
    },

    /** Draw a schedule at t seconds and nothing else; returns the shapes drawn. @param {any} b @param {number} t @param {StrikeRow[] | null} [schedule] the kit's own @param {number} [loop] seconds, 0 = it plays once */
    drawAt(b, t, schedule, loop = loopOf(ctx)) { NOW[0] = t; NOW[1] = loop; gather(false, lend(schedule)); return paint(b); },
    /** The flashes of drawAt; returns how many. @param {any} r @param {number} t @param {StrikeRow[] | null} [schedule] @param {number} [loop] */
    lightsAt(r, t, schedule, loop = loopOf(ctx)) { NOW[0] = t; NOW[1] = loop; gather(false, lend(schedule)); return shine(r); },

    /** The manager's hook: bridgeLife's `strike` fires life.ctx.strikes, the last such kit added without a plane (its events are in world px). @param {any} c */
    attach(c) { ctx = c; if (!kit.plane) c.strikes = kit; fit(); },
    /** Forget every fired strike and start the clock over. */
    reset() { R.type.fill(DEAD); R.path.fill(null); fired = 0; clock = 0; live = 0; kit.count = 0; kit.stat[0] = kit.stat[1] = 0; fit(); },
  };

  /** the most shapes a recipe draws, sampled over its life */
  function measure(/** @type {string} */ name) {
    const b = new Batch(512), rows = [0, 1, 2].map((v) => ({ at: 0, type: name, x: 0, y: 0, seed: v + 1, variant: v, size: 1 / unit }));
    let most = 1;
    const id = ids[name];
    recipes[id].cost = 1e6;                                                  // nothing is thinned while it is counted
    for (const row of rows) {
      const t = compile([row]), end = endOf(t, 0);
      for (let q = 0; q < 16; q++) {
        n = 0; insert(t, 0, floor(q * (end - 1) / 15)); b.clear();
        S = styles; B = b; ln = 0;
        const rec = load(0);
        b.style(styles.body); rec.draw(b, EV); flush();
        if (b.count > most) most = b.count;
      }
    }
    B = null;
    return most + ceil(most * 0.1);
  }

  for (const [name, drawing] of Object.entries(q.look)) kit.define(name, drawing);
  if (o.schedule) { own = compile(o.schedule); fit(); }
  return onPlane(/** @type {any} */ (kit), q.plane);
}
