// @ts-check
// threads/shared — what the ways of threads.js have in common: a sway, a spring, what rides on a thread, the state a stitched loop asks
// for. A page does not import it; a way of your own does.

import { levelOf, pathOf } from '../core/plugs.js';
import { LINE_STRIDE, makeStyle } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';
import { swing, CT, CLOOP, DSTRIDE, D_IMPACT } from '../live/core.js';

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx @typedef {import('../live/core.js').Disturbers} Disturbers */
/**
 * What createThreads hands to a way: the options common to all of them, with their defaults.
 * @typedef {{ UK: number, ramp: number[], seed: number, gain: number, wind: number, reach?: number, front?: number, z?: number, zFront?: number,
 *   mat?: any, loads: any, plane: any, own: ((b: any, from: number, to: number, front: 0 | 1) => void) | null }} Common   own: the caller's `look`, which a way calls in
 *   place of its own lines, its style set, for its threads from … to - 1
 * What a way gives back. step() leaves in TOLD what happened. out: what the kit hands to others (points, at(), cut() …).
 * @typedef {{ kind: string, bounds: Float32Array, count: number, origin: number | ArrayLike<number>, originY?: number, still?: boolean, always?: boolean,
 *   out: Record<string, any>, step: (dt: number, ctx: LiveCtx, kit: any) => void, draw: (b: any, pass: 0 | 1, ctx: LiveCtx) => void,
 *   rest: () => void, state?: { sim: any, live: Float64Array, now: Float64Array, drawn: Float64Array, get: () => void, set: () => void, lay: () => void } }} Way
 * (always: stepped out of view too, for what has a light or follows something)
 * @typedef {[number, number, number]} Edge   x, y and width of the line they are held along
 * @typedef {ArrayLike<number> | import('../core/plugs.js').Path | Record<string, any>} Place   [x, y], or what moves (a mover, a part, a path)
 */

export const TAU = Math.PI * 2, S = LINE_STRIDE;
export const GREYS = [0x2c2c2c, 0x4a4a4a, 0x6c6c6c, 0x909090];
/** tone of a ramp at t in 0..1 @param {number[]} ramp @param {number} t */
export const tone = (ramp, t) => ramp[Math.max(0, Math.min(ramp.length - 1, Math.round(t * (ramp.length - 1))))];
export const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => (v < lo ? lo : v > hi ? hi : v);
/** The styles of the two passes, every sticky field set: the kit before may have left a glow. @param {Common} q @param {number} z the default */
export const stylesOf = (q, z) => [q.z ?? z, q.zFront ?? Z.FRONT].map((at) => makeStyle({ z: at, occ: 0, emis: 0, emisGI: null, outline: null, mat: q.mat ?? 0 }));
/** The pass of a kit that is drawn in one. @param {Common} q @returns {0 | 1} */
export const passOf = (q) => ((q.front ?? 0) >= 0.5 ? 1 : 0);
/** The depth of such a kit. @param {Common} q @param {number} z the default behind the actors */
export const depthOf = (q, z) => (passOf(q) ? q.zFront ?? Z.FRONT : q.z ?? z);
/** Refuse loads in a way that carries none. @param {string} who @param {Common} q */
export function noLoads(who, q) { if (Array.isArray(q.loads) || Object.keys(q.loads).length) throw new Error(`createThreads: ${who}() has no use for "loads" (they ride on strung, swung and placed)`); }
/**
 * The widths of a head's rows, px, from the tip inward; none for a head as wide as the thread (`thin`), which is one line.
 * @param {{ head?: number, headW?: number | ArrayLike<number> }} h @param {number} UK @param {number} thin @returns {number[]}
 */
export function headRows(h, UK, thin) {
  const w = /** @type {any} */ (h.headW ?? thin);
  if (typeof w === 'number') return w > thin ? new Array(Math.max(0, Math.round(h.head ?? 0))).fill(Math.round(w)) : [];
  const n = Math.max(1, Math.round(h.head ?? w.length * UK));
  return Array.from({ length: n }, (_, r) => Math.max(1, Math.round(w[Math.floor((r * w.length) / n)])));
}

/**
 * What an end is held by: a place that stays, or one that is asked again in every step (`path`; path.now: it knows only this moment); at0: where
 * it is at the start.
 * @param {Place | undefined} src @returns {{ at0: ArrayLike<number> | null, path: import('../core/plugs.js').Path | null }}
 */
export function heldBy(src) {
  if (src && typeof src !== 'function' && src.length && typeof src[0] === 'object') throw new Error('threads: this way holds one thread at one place; many, each at places of its own: held: placed({ from, to }) (threads/placed.js)');
  if (!src || (typeof src !== 'function' && typeof src.length === 'number')) return { at0: /** @type {any} */ (src) ?? null, path: null };
  const path = pathOf(src), at0 = [0, 0];
  path(0, at0);
  return { at0: at0.map(Math.round), path };
}

/**
 * Px of thread that may change while it runs: a number, or with `level` (0 … 1: a number, a function of t, a motion, a spring: core/plugs.js,
 * levelOf) [drawn in, let out]; one number is then what is let out, of 0. at(t): the px now · least, most: the ends of its range · moves: does it
 * change · now: its level knows only this moment, so nothing can be told of the rest of a loop.
 * @param {string} what for the message @param {number | ArrayLike<number>} v @param {any} level @param {number} [least] px it never falls below
 */
export function lengthOf(what, v, level, least = -Infinity) {
  const one = typeof v === 'number', a = Math.max(least, one ? 0 : v[0]), b = Math.max(least, one ? v : v[1]);
  if (level === undefined) {
    if (!one) throw new Error(`${what} [${Array.from(v).join(', ')}] is drawn in and let out: say how far, level: 0 … 1 (a number, a function of t, a motion, a spring)`);
    return { at: () => b, least: b, most: b, moves: false, now: false };
  }
  const f = levelOf(level);
  return { at: (/** @type {number} */ t) => a + (b - a) * f(t), least: Math.min(a, b), most: Math.max(a, b), moves: true, now: typeof level !== 'function' && typeof level !== 'number' && typeof level.value !== 'function' };
}

/** How deep a thread of `len` px hangs between two places x, y px apart: 0 when it is tight. @param {number} len @param {number} x @param {number} y */
export function deep(len, x, y) {
  const L = Math.sqrt(x * x + y * y);
  if (len <= L) return 0;
  let lo = Math.sqrt((len - L) * (len / 4 + L / 8)), hi = len / 2;            // (lo: right for places at one height; the steeper, the deeper)
  for (let k = 0; k < 8; k++) {
    const s = (lo + hi) / 2;
    let l = 0, y0 = 0;
    for (let j = 1; j <= 8; j++) { const u = j / 8, y1 = y * u + 4 * u * (1 - u) * s; l += Math.sqrt((x * x) / 64 + (y1 - y0) * (y1 - y0)); y0 = y1; }
    if (l < len) lo = s; else hi = s;
  }
  return lo;
}

/**
 * What a small simulation does in a loop of T s, as numbers for every tick of it: step(t, dt) goes round until a lap adds to them what the one
 * before added (12 laps at most), put(W, o) leaves n of them in W from o on, o = 0 where a lap begins. Where they do not meet at T the rest is
 * spread over the loop. read(t, out): the numbers at t · gain: what a lap adds to each, which is taken out (a clock that runs on).
 * @param {number} T @param {number} n @param {(t: number, dt: number) => void} step @param {(W: Float64Array, o: number) => void} put
 */
export function looped(T, n, step, put) {
  const M = Math.max(2, Math.round(T * 60)), dt = T / M, W = new Float64Array((M + 1) * n), gain = new Float64Array(n);
  for (let lap = 0, open = true; open && lap < 12; lap++) {
    put(W, 0);
    for (let k = 1; k <= M; k++) { step((k - 1) * dt, dt); put(W, k * n); }
    open = false;
    for (let c = 0; c < n; c++) { const d = W[M * n + c] - W[c]; if (Math.abs(d - gain[c]) > 1e-4) open = true; gain[c] = d; }
  }
  for (let k = 1; k <= M; k++) for (let c = 0; c < n; c++) W[k * n + c] -= (gain[c] * k) / M;
  return {
    T, gain,
    read(/** @type {number} */ t, /** @type {Float64Array} */ out) {
      const f = (t - Math.floor(t / T) * T) / dt, g = Math.round(f), on = Math.abs(f - g) < 1e-6, k = on ? g : Math.floor(f), r = on ? 0 : f - k;
      for (let c = 0, o = k * n; c < n; c++, o++) out[c] = r > 0 ? W[o] + (W[o + n] - W[o]) * r : W[o];
    },
  };
}

/** Floats for the helpers inside a kit: an argument of a call that is not inlined would be a heap number. */
export const ARG = new Float64Array(3);
/** What a step tells the kit: [0] 1 while something touches it, [1] px it moved, [2] times it tore. */
export const TOLD = new Float64Array(3);

/** One thin segment between two pixels, as record k of a lines() buffer. */
export function seg(/** @type {Float32Array} */ buf, /** @type {number} */ k, /** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) {
  const o = k * S;
  buf[o] = Math.floor(x0) + 0.5; buf[o + 1] = Math.floor(y0) + 0.5; buf[o + 2] = Math.floor(x1) + 0.5; buf[o + 3] = Math.floor(y1) + 0.5;
}

/** One tick of spring i of X (its speed: V) toward ARG[0]. @param {Float32Array} X @param {Float32Array} V @param {number} i @param {number} k @param {number} c @param {number} dt */
export function follow(X, V, i, k, c, dt) {
  V[i] += ((ARG[0] - X[i]) * k - V[i] * c) * dt;
  X[i] += V[i] * dt;
}

/** 1 when a disturber lies over the bounds grown by pad: dist.push is asked per thread only then. */
export function over(/** @type {Disturbers} */ dist, /** @type {Float32Array} */ b, /** @type {number} */ pad) {
  const d = dist.data;
  for (let r = 0, q = 0; r < dist.n; r++, q += DSTRIDE) {
    if (d[q] <= b[0] + b[2] + pad && d[q] + d[q + 2] >= b[0] - pad && d[q + 1] <= b[1] + b[3] + pad && d[q + 1] + d[q + 3] >= b[1] - pad) return 1;
  }
  return 0;
}

/**
 * n threads of `per` nodes that sway: node j of thread i is off its rest by off[i * per + j] = kf · (its swing, `lag` s late, and the wind's lean + near[i]).
 * @param {number} n @param {number} nodes all of them
 */
export const swaying = (n, nodes) => ({
  n, from: new Uint16Array(n), len: new Uint8Array(n), ax: new Float32Array(n), amp: new Float32Array(n), wv: new Float32Array(n), ph: new Float32Array(n),
  near: new Float32Array(n), nv: new Float32Array(n), kf: new Float32Array(nodes), lag: new Float32Array(nodes), off: new Float64Array(nodes),
});
/** The offsets of all nodes now, in the wind of row y. @param {ReturnType<typeof swaying>} G @param {LiveCtx | null} ctx @param {number} y @param {number} gain of the wind */
export function sway(G, ctx, y, gain) {
  const t = ctx ? ctx.v[CT] : 0, T = ctx ? ctx.v[CLOOP] : 0, { off, kf, lag } = G;
  for (let i = 0; i < G.n; i++) {
    const wa = ctx ? ctx.wind.at(G.ax[i], y) * gain : 0, a = G.amp[i] * (1 + wa), add = G.near[i] + wa * G.amp[i] * 0.6, w = G.wv[i], p = G.ph[i], o = G.from[i], e = o + G.len[i];
    if (T > 0) for (let j = o; j < e; j++) off[j] = kf[j] * (a * swing(t - lag[j], w, p, T) + add);
    else for (let j = o; j < e; j++) {                               // (swing() written out: a double handed to it would be a heap number)
      const q = (t - lag[j]) * w;
      off[j] = kf[j] * (a * (0.8 * Math.sin(q + p) + 0.2 * Math.sin(0.41 * q + 2.3 * p)) + add);
    }
  }
}

/**
 * Disturbers onto a sim of points: a body or a gust over `bounds` drags the points near it along (6 / s of its velocity), an impact
 * shoves them away from itself once. 1 when anything was over the bounds.
 * @param {any} sim @param {Disturbers} dist @param {Float32Array} bounds @param {number} reach @param {number} dt
 */
export function shove(sim, dist, bounds, reach, dt) {
  const d = dist.data;
  let hit = 0;
  for (let r = 0, q = 0; r < dist.n; r++, q += DSTRIDE) {
    if (d[q] > bounds[0] + bounds[2] + reach || d[q] + d[q + 2] < bounds[0] - reach || d[q + 1] > bounds[1] + bounds[3] + reach || d[q + 1] + d[q + 3] < bounds[1] - reach) continue;
    const cx = d[q] + d[q + 2] * 0.5, cy = d[q + 1] + d[q + 3] * 0.5, rad = Math.max(d[q + 2], d[q + 3]) * 0.5 + reach, st = d[q + 6];
    hit = 1;
    if (d[q + 7] === D_IMPACT) {
      const ax = bounds[0] + bounds[2] * 0.5 - cx, ay = bounds[1] + bounds[3] * 0.5 - cy, l = Math.hypot(ax, ay) || 1, v = Math.abs(d[q + 5]) * 0.5 * st;
      sim.disturb(cx, cy, rad, (ax / l) * v, (ay / l) * v, dt);
    } else sim.disturb(cx, cy, rad, d[q + 4] * 6 * dt * st, d[q + 5] * 6 * dt * st, dt);
  }
  return hit;
}
const ENV = { wind: /** @type {any} */ (null), tilemap: /** @type {any} */ (null), bodies: /** @type {any} */ (null) };
/**
 * One tick of a sim in the scene's wind and against what it was told to meet. True when something tore. What was torn off and fell `drop`
 * px below y1 is put away: its points stop.
 * @param {any} sim @param {LiveCtx} ctx @param {number} dt @param {{ collide?: boolean, bodies?: boolean }} o @param {number} y1 @param {number} drop
 */
export function stepSim(sim, ctx, dt, o, y1, drop) {
  ENV.wind = ctx.wind.sample; ENV.tilemap = o.collide ? ctx.collider : null; ENV.bodies = o.bodies ? ctx.dist : null;
  sim.step(dt, ENV);
  if (sim.dead) for (let i = 0; i < sim.count; i++) if (sim.y[i] > y1 + drop && sim.invMass[i] > 0) sim.pin(i);
  return sim.tornCount > 0;
}

/** The body of a load that names none. */
export const BOX = [[0, 0, 1, 1, 0.5, 0]];
/**
 * A load's body in px, from the middle of its top edge: rows of [x, y, w, h (shares of its box), tone 0..1 of its colours, 1 = glass: it glows].
 * @param {ReadonlyArray<ReadonlyArray<number>>} rows @param {number} w @param {number} h @param {number[]} ramp
 */
export const bodyOf = (rows, w, h, ramp) => ({
  w, h, boxes: rows.map((r) => ({ x: Math.round(r[0] * w) - (w >> 1), y: Math.round(r[1] * h), w: Math.max(1, Math.round(r[2] * w)), h: Math.max(1, Math.round(r[3] * h)), c: tone(ramp, r[4]), glass: r[5] === 1 })),
});
/** Draw a body with the middle of its top edge at (X, Y), leaning by ARG[0] px a row; its glass in style `glow` (null: as the rest). */
export function drawBody(/** @type {any} */ b, /** @type {ReturnType<typeof bodyOf>} */ q, /** @type {number} */ X, /** @type {number} */ Y, /** @type {any} */ plain, /** @type {any} */ glow) {
  for (let i = 0; i < q.boxes.length; i++) {
    const k = q.boxes[i], lit = k.glass && glow;
    if (lit) b.style(glow);
    b.rect(X + k.x + Math.round(ARG[0] * (k.y + k.h * 0.5)), Y + k.y, k.w, k.h, k.c);
    if (lit) b.style(plain);
  }
}

/**
 * The methods a stitched loop (core/stitch.js) asks of a kit. Its full state: the sim, if it has one, and `live`, whose first slot is
 * kit.stirred; what it draws: the sim's drawn state and `now`, which draw() reads from `drawn`. get / set carry the way's own variables into
 * `live` and back; lay() places the drawing after the sim's points or `drawn` changed.
 * @param {any} kit @param {NonNullable<Way['state']>} s
 */
export function stitchable(kit, s) {
  const sim = s.sim, L = new Uint8Array(s.live.buffer), N = new Uint8Array(s.now.buffer), tail = new Float64Array(s.now.length), T = new Uint8Array(tail.buffer);
  const put = (/** @type {Uint8Array} */ to, /** @type {number} */ at, /** @type {Uint8Array} */ from) => { for (let i = 0; i < from.length; i++) to[at + i] = from[i]; };
  const take = (/** @type {Uint8Array} */ from, /** @type {number} */ at, /** @type {Uint8Array} */ to) => { for (let i = 0; i < to.length; i++) to[i] = from[at + i]; };
  Object.defineProperties(kit, {
    stateBytes: { get: () => (sim ? sim.stateBytes : 0) + L.length + N.length, enumerable: true },
    drawBytes: { get: () => (sim ? sim.drawBytes : 0) + N.length, enumerable: true },
  });
  kit.save = (/** @type {Uint8Array} */ u8) => { const k = sim ? sim.stateBytes : 0; if (sim) sim.save(u8); s.live[0] = kit.stirred; s.get(); put(u8, k, L); put(u8, k + L.length, N); };
  kit.load = (/** @type {Uint8Array} */ u8) => { const k = sim ? sim.stateBytes : 0; if (sim) sim.load(u8); take(u8, k, L); take(u8, k + L.length, N); kit.stirred = s.live[0]; s.set(); s.drawn.set(s.now); s.lay(); };
  kit.saveDrawn = (/** @type {Uint8Array} */ u8) => { if (sim) sim.saveDrawn(u8); put(u8, sim ? sim.drawBytes : 0, N); };
  kit.blendDrawn = (/** @type {Uint8Array} */ u8, /** @type {number} */ level) => {
    if (sim) sim.blendDrawn(u8, level);
    if (level >= 1) s.drawn.set(s.now);
    else { take(u8, sim ? sim.drawBytes : 0, T); for (let i = 0; i < tail.length; i++) s.drawn[i] = tail[i] + (s.now[i] - tail[i]) * level; }
    s.lay();
  };
  kit.diffDrawn = (/** @type {Uint8Array} */ a, /** @type {Uint8Array} */ b, /** @type {any} */ out) => { if (sim) sim.diffDrawn(a, b, out); else out[0]++; };
}
