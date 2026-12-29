// @ts-check
// threads/placed — a way of threads.js: MANY, EACH HELD AT PLACES OF ITS OWN: at both ends, or at one and free below. Each has its own length, pull
// and phase. Some are lifted in the middle, others are put aside by what goes through them; what is let go rings on. Sixty cost a tenth of sixty kits.
//
//   const top = Array.from({ length: 48 }, (_, i) => [150 + i * 3, 40]), low = top.map(([x]) => [x, 180]);
//   const sheet = life.add(createThreads({ held: placed({ from: top, to: low, lift: [
//     { which: (i) => i % 2 === 0, u: 0.4, by: [0, -14], level: one }, { which: (i) => i % 2 === 1, u: 0.45, by: [0, -14], level: other }] }), colors: WOOL }));
//   placed({ from: top, to: arch, ring: (i) => 0.08 + 0.004 * i, aside: { path: hand, r: 3 } })        // tuned, and touched one after the other
//   createThreads({ held: placed({ from: top, len: 90 }), loads: { every: 5, w: 3, tone: (i, k) => PICTURE[k][i] }, colors })        // a picture of beads
//   for (let r = 0; r < sheet.touched; r++) play(sheet.touchedBy[r], sheet.touches[r * 4 + 2]);        // each that was let go: which, how hard
//
// EACH ITS OWN: what has a * is one for all, or (i) => one for thread i.
//
// placed({ ... })
//   from     places, one a thread: [[x, y, size], …] (placesOf: along a kit, a path), any of them a thing that moves (a mover, a part, a path); or
//            one place for all · to: their other ends, the same way. Without it they hang. size 1: times the len or the sag of its thread
//   len*     px of thread: 32 for what hangs; between two places in place of sag: each hangs as deep as its places leave it
//   sag* 0   px in the middle between two places: how tight it is. 0 neither sags nor sways and rings fast, 14 px slowly
//   ring*    s of one swing when it is let go (by its sag .1 to 1.2, by its length .5 to 2.2) · decay 4 per s
//   phase    of the idle sway: each its own; a number: rad from one to the next, a wave that runs through them; or (i) => rad
//   th* 1 px · tone* .35: which of the colours
//   lift     what holds some of them in the middle, one or a list: { which: (i) => true …, u* .5: where, by*: [dx, dy] px at level 1, level (levelOf),
//            front: true: they are drawn at zFront while they are up }. A thread belongs to the first that takes it. Lowered faster than it falls, it rings
//   aside    what goes through them, one or a list: { path (pathOf), r 4 px, level 1: how much of r }: they part round it and spring back behind it
//
// LOADS, on each of them, one or a list: { every: px from one to the next, or u*: where } · w 2 px, round from 4 on · tone 1: a number, or (i, k) => 0 … 1,
//   less than 0 for none · colors a ramp of its own · emissive 0, one for all. For what is more than a bead: pathOf(kit, { i, u }) is a place on thread i.
// Bodies and blows part them as `aside` does; reach: px beyond them (9, between two places 2). front: a share, or (i) => true.
// Hands out at(u, out, i), xs, ys (all nodes, thread after thread), touches (core/plugs.js; touchedBy: the thread), push(v, i) px/s, end(k, x, y, i), moveTo(x, y).
// In a loop lift and aside ring on as in play, when their level and path are functions of t or motions; what tells only where it is now holds without a ring.

import { takes } from '../core/options.js';
import { createTouches, levelOf, pathOf } from '../core/plugs.js';
import { hash2 } from '../core/rng.js';
import { makeStyle } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';
import { ampOf, CLOOP, CT, DSTRIDE, D_GUST, instSeed, periodOf } from '../live/core.js';
import { ARG, S, TAU, TOLD, clamp, deep, heldBy, looped, stylesOf, tone } from './shared.js';

const OPTIONS = takes('placed', 'from to len sag ring decay phase th tone lift aside'), LOADS = takes('placed: loads', 'every u w tone colors emissive');
const LIFT = takes('placed: lift', 'which u by level front'), ASIDE = takes('placed: aside', 'path r level');
/** px/s2 a thread falls with (what its sag says of its pace) · bodies met at once · px from which one that is let go is heard · px of swing that are none */
const FALL = 584, BODIES = 16, HEARD = 0.75, STILL = 0.2;
/** a turn of a sine in 4096 steps, a tenth of the time of Math.sin; read between two of them it is right to 3e-7 */
const SIN = Float32Array.from({ length: 4097 }, (_, k) => Math.sin((k * TAU) / 4096)), STEPS = 4096 / TAU;

/** Many, each at places of its own (the header).
 * @typedef {import('./shared.js').Place} Place @typedef {number | ((i: number) => number)} Each   one for all, or one for each
 * @typedef {{ which?: (i: number) => any, u?: Each, by: ArrayLike<number> | ((i: number) => ArrayLike<number>), level?: any, front?: boolean }} Lift @typedef {{ path: any, r?: number, level?: any }} Aside
 * @param {{ from: Place | Place[], to?: Place | Place[], len?: Each, sag?: Each, ring?: Each, decay?: number, phase?: Each, th?: Each, tone?: Each, lift?: Lift | Lift[], aside?: Aside | Aside[] }} o */
export const placed = (o) => ({ ...o, make: place });

/** @param {any} v @param {number} i @param {number} d @returns {number} */
const each = (v, i, d) => {
  if (v && typeof v === 'object') throw new Error('placed: one number for all of them, or (i) => number');
  return typeof v === 'function' ? v(i) : v ?? d;
};
/** the middle of the px at v. The threads are held there, so that half a px to either side is none */
const mid = (/** @type {number} */ v) => Math.floor(v) + 0.5;
const some = (/** @type {any} */ v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
/** does it know only this moment (a spring, a lamp), so that nothing can be told of a loop? @param {any} src */
const onlyNow = (src) => src !== undefined && typeof src !== 'number' && typeof src !== 'function' && typeof src.value !== 'function';

/** @param {any} h @param {import('./shared.js').Common} q @returns {import('./shared.js').Way} */
function place(h, q) {
  OPTIONS(h);
  const { UK, ramp } = q, free = h.to === undefined, places = (/** @type {any} */ v) => (Array.isArray(v) && typeof v[0] !== 'number' ? v : [v]).map((p) => ({ ...heldBy(p), size: typeof p?.[2] === 'number' ? p[2] : 1 }));
  const F = places(h.from), G = free ? F : places(h.to), n = Math.max(F.length, G.length);
  if (h.from === undefined || !F.length) throw new Error('placed: from: the places they are held at, [[x, y], …]');
  if ((F.length !== n && F.length !== 1) || (G.length !== n && G.length !== 1)) throw new Error(`placed: ${F.length} places in from, ${G.length} in to: as many on both sides, or one for all`);
  /** @param {number} k @param {number} i */ const holdOf = (k, i) => { const l = k ? G : F; return l[l.length > 1 ? i : 0]; };
  /** x, y of both ends of each, in the middle of their px */ const E = new Float32Array(n * 4);
  for (let i = 0; i < n * 2; i++) { const p = holdOf(i & 1, i >> 1).at0 ?? [0, 0]; E[i * 2] = mid(p[0]); E[i * 2 + 1] = mid(p[1]); }
  const seed = instSeed(E[0], E[1], q.seed), own = h.len !== undefined, reach = q.reach ?? (free ? 9 : 2) * UK, decay = h.decay ?? 4, roams = F.some((f) => f.path) || G.some((f) => f.path);

  // ---- each its own: px of thread, how deep it hangs, how far it sways at the most and now, how fast; how fast it rings. What its places make of it:
  // the way it runs, the way across, px from end to end
  const long = new Float32Array(n), sag = new Float32Array(n), wide = new Float32Array(n), amp = new Float32Array(n), wv = new Float32Array(n), ph = new Float64Array(n), ring = new Float32Array(n), stiff = new Float32Array(n);
  const along = new Float32Array(n * 2), across = new Float32Array(n * 2), span = new Float32Array(n);
  let sways = false;
  /** @param {number} i */
  const stretch = (i) => {
    const o = i * 4, k = i * 2;
    if (free) { E[o + 2] = E[o]; E[o + 3] = E[o + 1] + long[i]; }
    const x = E[o + 2] - E[o], y = E[o + 3] - E[o + 1], L = Math.sqrt(x * x + y * y) || 1, flip = y > 0 || (y === 0 && x < 0) ? 1 : -1;      // (across: to the right, or down)
    span[i] = L; along[k] = x / L; along[k + 1] = y / L; across[k] = (flip * y) / L; across[k + 1] = (-flip * x) / L;
    if (own && !free) sag[i] = deep(long[i], x, y);
    amp[i] = free ? wide[i] : wide[i] * Math.min(1, Math.sqrt((8 * Math.max(0, sag[i])) / L)); sways ||= amp[i] > 0;
    const s = ring[i] || (free ? clamp(0.26 * Math.sqrt(L / UK), 0.5, 2.2) : clamp(Math.sqrt((32 * Math.max(0, sag[i])) / (FALL * UK)), 0.1, 1.2));
    stiff[i] = (TAU / s) * (TAU / s);
  };
  let most = 0, deepest = 0;
  for (let i = 0; i < n; i++) {
    const { size } = holdOf(0, i), s = h.phase === undefined ? seed + i : seed, L = Math.hypot(E[i * 4 + 2] - E[i * 4], E[i * 4 + 3] - E[i * 4 + 1]) / 2;      // (a wave needs one pace)
    long[i] = Math.max(2, each(h.len, i, 32 * UK) * size); sag[i] = free ? 0 : each(h.sag, i, 0) * size; ring[i] = each(h.ring, i, 0);
    wide[i] = ampOf(free ? long[i] : L, q.gain, s); wv[i] = TAU / periodOf(free ? long[i] : L, s); ph[i] = typeof h.phase === 'number' ? h.phase * i : each(h.phase, i, hash2(i, 15, seed) * TAU);
    stretch(i);
    most = Math.max(most, span[i]); deepest = Math.max(deepest, own && !free ? long[i] / 2 + wide[i] * 2.5 : sag[i] + amp[i] * 2.5);      // (its places may come together)
  }

  // ---- what holds them: the lift each belongs to, where, which way it gives and how far; what goes through them
  const lifts = some(h.lift).map((l) => { LIFT(l); if (!l.by) throw new Error('placed: lift: by: [dx, dy], px it holds them away at level 1'); return { ...l, up: levelOf(l.level ?? 1) }; });
  const passes = some(h.aside).map((a) => { ASIDE(a); return { path: pathOf(a.path), r: a.r ?? 4 * UK, up: levelOf(a.level ?? 1), now: onlyNow(a.level) }; });
  const known = !lifts.some((l) => onlyNow(l.level)) && !passes.some((a) => a.now || a.path.now), LV = new Float64Array(lifts.length), TH = new Float64Array((passes.length + BODIES) * DSTRIDE);
  const lift = new Int16Array(n), at0 = new Float32Array(n), way = new Float32Array(n * 2), away = new Float32Array(n), rest0 = free ? 1 : 0.5;
  /** thread i gives along `by`, or across */ const face = (/** @type {number} */ i) => {
    const l = lift[i], by = l < 0 ? null : typeof lifts[l].by === 'function' ? lifts[l].by(i) : lifts[l].by, px = by ? Math.hypot(by[0], by[1]) || 1 : 0;
    away[i] = px; way[i * 2] = by ? by[0] / px : across[i * 2]; way[i * 2 + 1] = by ? by[1] / px : across[i * 2 + 1];
  };
  for (let i = 0; i < n; i++) {
    const l = lift[i] = lifts.findIndex((k) => !k.which || k.which(i));
    at0[i] = l < 0 ? rest0 : clamp(each(lifts[l].u, i, 0.5), 0.02, free ? 1 : 0.98);
    face(i);
  }

  // ---- the threads: K pieces each; when one is bent the nearest node goes where it is. base: the nodes at rest, share: where on the thread they are
  const K = free ? clamp(Math.ceil(most / (24 * UK)), 2, 5) : clamp(Math.ceil(Math.sqrt(2 * deepest)), 2, 8), per = K + 1;
  const xs = new Float32Array(n * per), ys = new Float32Array(n * per), base = new Float32Array(n * per * 2), share = new Float32Array(n * per), bow = new Float32Array(per), late = new Float32Array(free ? n * per * 4 : 0);
  for (let j = 0; j < per; j++) bow[j] = free ? Math.pow(j / K, 1.25) : (4 * j * (K - j)) / (K * K);
  /** the pace of their sway: their own, or in a loop of T s the nearest that closes it; what hangs follows from above, .45 s late at its end */
  const w1 = new Float64Array(n), w2 = new Float64Array(n);
  let T0 = -1;
  const pace = (/** @type {number} */ T) => {
    T0 = T;
    for (let i = 0; i < n; i++) {
      const k = TAU / T, m = Math.max(1, Math.round(wv[i] / k));
      w1[i] = T > 0 ? m * k : wv[i]; w2[i] = T > 0 ? Math.max(1, Math.round(0.41 * m)) * k : 0.41 * wv[i];
      if (free) for (let j = 0, o = i * per * 4; j < per; j++, o += 4) { const d = (0.45 * j) / K; late[o] = Math.cos(d * w1[i]); late[o + 1] = Math.sin(d * w1[i]); late[o + 2] = Math.cos(d * w2[i]); late[o + 3] = Math.sin(d * w2[i]); }
    }
  };

  // ---- drawing: those behind, those in front, those of each lift that brings them to the front; a group is one lines(), and one for its beads
  const front = /** @type {any} */ (q.front ?? 0), rows = some(Array.isArray(q.loads) || Object.keys(q.loads).length ? q.loads : undefined), glow = rows.reduce((m, r) => { LOADS(r); return Math.max(m, r.emissive ?? 0); }, 0), groups = 2 + lifts.length;
  const group = Int16Array.from({ length: n }, (_, i) => (lift[i] >= 0 && lifts[lift[i]].front ? 2 + lift[i] : (typeof front === 'function' ? front(i) : hash2(i, 9, seed) < front) ? 1 : 0));
  /** the beads, thread after thread: where on it, px wide, colour @type {number[][]} */ const beads = [];
  const bead0 = new Int32Array(n + 1), rec = new Int32Array(n), buf = new Float32Array(n * K * S), from = new Int32Array(groups * 4);
  for (let i = 0; i < n; i++) {
    for (const r of rows) {
      const m = !(r.every > 0) ? 1 : free ? Math.floor(span[i] / r.every + 1e-6) : Math.max(0, Math.round(span[i] / r.every) - 1), w = Math.max(1, Math.round(r.w ?? 2 * UK));
      for (let k = 0; k < m; k++) {
        const c = typeof r.tone === 'function' ? r.tone(i, k) : r.tone ?? 1;
        if (c >= 0) beads.push([!(r.every > 0) ? clamp(each(r.u, i, 1), 0, 1) : free ? ((k + 1) * r.every) / span[i] : (k + 1) / (m + 1), w, tone(r.colors ?? ramp, c)]);
      }
    }
    bead0[i + 1] = beads.length;
  }
  const beadU = Float32Array.from(beads, (b) => b[0]), beadW = Uint8Array.from(beads, (b) => b[1]), beadRec = new Int32Array(beads.length), bb = new Float32Array(Math.max(1, beads.length) * S), thick = Math.max(1, ...beadW);
  for (let g = 0, a = 0, b = 0; g < groups; g++) {
    const a0 = a, b0 = b;
    for (let i = 0; i < n; i++) if (group[i] === g) {
      rec[i] = a;
      for (let k = 0; k < K; k++, a++) { buf[a * S + 4] = each(h.th, i, 1); buf[a * S + 5] = tone(ramp, each(h.tone, i, 0.35)); }
      for (let k = bead0[i]; k < bead0[i + 1]; k++, b++) { beadRec[k] = b; bb[b * S + 4] = beadW[k]; bb[b * S + 5] = beads[k][2]; }
    }
    from.set([a0, a - a0, b0, b - b0], g * 4);
  }
  const ST = stylesOf(q, Z.PROP - 0.01), GL = glow > 0 ? [q.z ?? Z.PROP - 0.01, q.zFront ?? Z.FRONT].map((z) => makeStyle({ z, occ: 0, emis: glow, emisGI: 0, outline: null, mat: q.mat ?? 0 })) : null;

  // ---- the state: px each is held or swings aside, its speed, where it is bent, on which side it is held (2: it changed sides), is it one straight line; NOW: time, tick (numbers handed to a function are new ones)
  const off = new Float32Array(n), vel = new Float32Array(n), kink = new Float32Array(n), had = new Int8Array(n), lined = new Int8Array(n), was = new Float32Array(n * 2), TO = createTouches(48), NOW = new Float64Array(2), bounds = new Float32Array(4);
  let busy = false;
  /** What a loop knows beforehand: off and kink in every tick, and [tick, thread, px] of each that is let go @type {ReturnType<typeof looped> | null} */ let round = null;
  /** @type {number[]} */ let plucks = [], told = /** @type {any} */ (null);
  const ROW = new Float64Array(n * 2), ROW_OFF = ROW.subarray(0, n), ROW_KINK = ROW.subarray(n);
  const quiet = () => { off.fill(0); vel.fill(0); kink.fill(rest0); had.fill(0); busy = false; };
  /** End k of thread i is at (x, y). @param {number} k @param {number} i @param {number} x @param {number} y */
  const set = (k, i, x, y) => {
    const o = i * 4 + k * 2;
    if (E[o] === mid(x) && E[o + 1] === mid(y)) return;
    E[o] = mid(x); E[o + 1] = mid(y); stretch(i); face(i); was[i * 2] = NaN;
  };
  /** the ends that move, at NOW */
  const roam = () => {
    for (let i = 0; i < n; i++) for (let k = 0; k < (free ? 1 : 2); k++) {
      const f = holdOf(k, i);
      if (f.path) { f.path(NOW[0], ARG); set(k, i, Math.round(ARG[0]), Math.round(ARG[1])); }
    }
  };
  /** What holds them at NOW: how far the lifts are up; the boxes of what goes through (the middle, half its size, speed, strength, kind), the bodies last. How many. @param {any} dist */
  const holders = (dist) => {
    let m = 0;
    for (let l = 0; l < lifts.length; l++) LV[l] = lifts[l].up(NOW[0]);
    for (let a = 0; a < passes.length; a++, m++) {
      const p = passes[a], o = m * DSTRIDE;
      p.path(NOW[0], ARG); TH.fill(0, o, o + DSTRIDE); TH[o] = ARG[0]; TH[o + 1] = ARG[1]; TH[o + 2] = TH[o + 3] = p.r * p.up(NOW[0]); TH[o + 6] = 1;
    }
    if (dist) for (let r = 0, d = dist.data, k = 0; r < dist.n && m < passes.length + BODIES; r++, k += DSTRIDE) {
      if (d[k] > bounds[0] + bounds[2] || d[k] + d[k + 2] < bounds[0] || d[k + 1] > bounds[1] + bounds[3] || d[k + 1] + d[k + 3] < bounds[1]) continue;
      const o = m++ * DSTRIDE;
      for (let c = 2; c < DSTRIDE; c++) TH[o + c] = c < 4 ? d[k + c] * 0.5 : d[k + c];
      TH[o] = d[k] + TH[o + 2]; TH[o + 1] = d[k + 1] + TH[o + 3];
    }
    return m;
  };
  const letGo = (/** @type {number} */ i, /** @type {number} */ px) => {
    const u = kink[i], o = i * 4;
    TO.add(E[o] + (E[o + 2] - E[o]) * u + way[i * 2] * px, E[o + 1] + (E[o + 3] - E[o + 1]) * u + way[i * 2 + 1] * px, Math.abs(px) * Math.sqrt(stiff[i]), 1, i);
  };
  /**
   * One tick (NOW[1] s) of all: each swings back at a pace of its own, but no nearer than what holds it lets it. In 0 s: held or at rest, no swing.
   * @param {number} m what goes through
   */
  const react = (m) => {
    const dt = NOW[1];
    let any = m > 0 || busy;
    for (let l = 0; l < lifts.length; l++) any ||= LV[l] > 0;
    if (!any) return;
    busy = false;
    for (let i = 0; i < n; i++) {
      const l = lift[i], a = i * 2, nx = across[a], ny = across[a + 1], tx = along[a], ty = along[a + 1], x0 = off[i];
      let p = l < 0 ? 0 : LV[l] * away[i], u = at0[i], firm = p > 0;
      for (let k = 0, o = 0; k < m; k++, o += DSTRIDE) {                 // a box: how far along the thread, how far from it (r: half its width, seen along the thread)
        const cx = TH[o] - E[i * 4], cy = TH[o + 1] - E[i * 4 + 1], hw = TH[o + 2], hh = TH[o + 3];
        const s = cx * tx + cy * ty, half = Math.abs(tx) * hw + Math.abs(ty) * hh, r = Math.abs(nx) * hw + Math.abs(ny) * hh, d = -(cx * nx + cy * ny), far = Math.abs(d);
        if (far >= r + reach || r === 0 || s + half <= 0 || s - half >= span[i]) continue;
        const right = TH[o + 7] === D_GUST ? TH[o + 4] * nx + TH[o + 5] * ny >= 0 : d >= 0, px = (right ? 1 : -1) * r * (1 - far / (r + reach)) * TH[o + 6] * (nx * way[a] + ny * way[a + 1]);
        if (k >= passes.length) TOLD[0] = 1;
        if (Math.abs(px) > Math.abs(p)) { p = px; firm = false; u = free ? clamp((s - half) / span[i] + 0.08, 0.12, 1) : clamp(s / span[i], 0.08, 0.92); }      // (what hangs lies over its upper edge)
      }
      let x = x0, v = vel[i];
      if (x !== 0 || v !== 0) { v += (-stiff[i] * x - decay * v) * dt; x += v * dt; }
      const side = p > 0 ? 1 : p < 0 ? -1 : 0, holds = side !== 0 && (dt === 0 || x * side <= p * side);
      if (holds) { x = firm || dt === 0 ? p : x + (p - x) * 0.5; v = 0; kink[i] = u; } else if (dt === 0) x = v = 0; else kink[i] += (rest0 - kink[i]) * 0.06;
      const h = had[i], over = holds && h !== 0 && side !== Math.sign(h);           // (what went through it has it on its other side now: one touch, told once)
      if ((over || (!holds && Math.abs(h) === 1)) && Math.abs(x0) >= HEARD && dt > 0) { if (told) told.push(i, x0); else letGo(i, x0); }
      had[i] = !holds ? 0 : over || Math.abs(h) === 2 ? side * 2 : side;
      if (!holds && x * x + (v * v) / stiff[i] < STILL * STILL) { x = v = 0; kink[i] = rest0; }
      off[i] = x; vel[i] = v; busy ||= x !== 0;
    }
  };
  /** Their swing in a loop of T s. @param {number} T */
  const bake = (T) => {
    const N = Math.round(T * 60);
    /** @type {number[]} */ let all = [];
    let k = 0;
    quiet();
    const table = looped(T, n * 2, (t, dt) => {
      k = (k + 1) % N; NOW[0] = k ? t + dt : 0; NOW[1] = dt; told = [];
      if (roams) roam();
      react(holders(null));
      for (let e = 0; e < told.length; e += 2) all.push(k, told[e], told[e + 1]);
    }, (W, o) => { if (o === 0) { k = 0; all = []; } W.set(off, o); W.set(kink, o + n); });
    told = /** @type {any} */ (null); plucks = all; quiet();
    return table;
  };

  /** The records of thread i; straight: it is one line. @param {number} i @param {boolean} straight */
  const write = (i, straight) => {
    const o = i * per, e = o + K;
    for (let j = 0, r = rec[i] * S; j < K; j++, r += S) {
      const a = straight ? (j ? e : o) : o + j, b = straight ? e : a + 1;
      buf[r] = xs[a]; buf[r + 1] = ys[a]; buf[r + 2] = xs[b]; buf[r + 3] = ys[b];
    }
    for (let k = bead0[i], j = o; k < bead0[i + 1]; k++) {
      const s = beadU[k], r = beadRec[k] * S, d = beadW[k] & 1 ? 0.5 : 1;
      if (s < share[j]) j = o;
      while (j < e - 1 && share[j + 1] < s) j++;
      const a = straight ? o : j, b = straight ? e : j + 1, f = (s - share[a]) / (share[b] - share[a] || 1);
      bb[r] = bb[r + 2] = Math.floor(xs[a] + (xs[b] - xs[a]) * f) + d; bb[r + 1] = bb[r + 3] = Math.floor(ys[a] + (ys[b] - ys[a]) * f) + d;
    }
  };
  /** Every node where it is at NOW. @param {any} ctx */
  const pose = (ctx) => {
    const t = NOW[0];
    let wa = 0;
    for (let i = 0; i < n; i++) {
      const a = amp[i], x = off[i], u = kink[i], o = i * per, same = was[i * 2] === x && was[i * 2 + 1] === u;
      if (sways && (i & 7) === 0 && ctx) wa = ctx.wind.at(E[i * 4], E[i * 4 + 1] + span[i] * 0.5) * q.wind;
      if (a === 0 && same) continue;
      let s1 = 0, c1 = 0, s2 = 0, c2 = 0, side = 0, heave = 0, moved = false;
      const f = a * (1 + wa), add = a * wa * 0.6;
      if (a !== 0) {
        const p1 = (t * w1[i] + ph[i]) * STEPS, p2 = (t * w2[i] + 2.3 * ph[i]) * STEPS, k1 = Math.floor(p1), k2 = Math.floor(p2), r1 = p1 - k1, r2 = p2 - k2;
        let k = k1 & 4095;
        s1 = SIN[k] + (SIN[k + 1] - SIN[k]) * r1; k = k2 & 4095; s2 = SIN[k] + (SIN[k + 1] - SIN[k]) * r2;
        if (free) { k = (k1 + 1024) & 4095; c1 = SIN[k] + (SIN[k + 1] - SIN[k]) * r1; k = (k2 + 1024) & 4095; c2 = SIN[k] + (SIN[k + 1] - SIN[k]) * r2; }
        else { side = f * (0.8 * s1 + 0.2 * s2) + add; heave = 0.35 * a * s2; }
      }
      if (same && x === 0) {                                               // it only sways
        for (let j = 1, k = o + 1; j < per; j++, k++) {
          if (free) { const l = k * 4; side = f * (0.8 * (s1 * late[l] - c1 * late[l + 1]) + 0.2 * (s2 * late[l + 2] - c2 * late[l + 3])) + add; }
          const X = mid(base[k * 2] + bow[j] * side), Y = free ? ys[k] : mid(base[k * 2 + 1] + bow[j] * heave);
          if (xs[k] !== X || ys[k] !== Y) { TOLD[1] += Math.abs(X - xs[k]); xs[k] = X; ys[k] = Y; moved = true; }
        }
      } else {                                                             // it is bent, or was; or its ends moved
        const e = i * 4, X0 = E[e], Y0 = E[e + 1], dx = E[e + 2] - X0, dy = E[e + 3] - Y0, ox = way[i * 2] * x, oy = way[i * 2 + 1] * x, J = x === 0 ? -1 : clamp(Math.round(u * K), 1, free ? K : K - 1);
        const high = free && x !== 0 ? u * long[i] - Math.sqrt(Math.max(0, u * u * long[i] * long[i] - x * x)) : 0;          // (what is put aside hangs higher)
        const bu = Math.min(1, Math.abs(x) / 3) * (free ? u * Math.sqrt(Math.sqrt(u)) : 4 * u * (1 - u));                     // (where it is held it does not sway)
        was[i * 2] = x; was[i * 2 + 1] = u;
        for (let j = 0, k = o; j < per; j++, k++) {
          const s = j === J ? u : j / K, w = x === 0 ? 0 : s < u ? s / u : free ? 1 : (1 - s) / (1 - u), arc = j !== J ? bow[j] : free ? s * Math.sqrt(Math.sqrt(s)) : 4 * s * (1 - s), b = arc - w * bu;
          if (free) { const l = k * 4; side = f * (0.8 * (s1 * late[l] - c1 * late[l + 1]) + 0.2 * (s2 * late[l + 2] - c2 * late[l + 3])) + add; }
          base[k * 2] = X0 + dx * s; base[k * 2 + 1] = Y0 + dy * s + arc * sag[i];
          const X = mid(base[k * 2] + b * side + w * ox), Y = mid(base[k * 2 + 1] + b * heave + w * (oy - high));
          if (xs[k] !== X || ys[k] !== Y || share[k] !== Math.fround(s)) { TOLD[1] += Math.abs(X - xs[k]); xs[k] = X; ys[k] = Y; share[k] = s; moved = true; }
        }
      }
      const line = x === 0 && a === 0 && sag[i] === 0 ? 1 : 0;
      if (moved || line !== lined[i]) { lined[i] = line; write(i, line === 1); }
    }
  };

  const fit = () => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, far = deepest;
    for (let i = 0; i < n; i++) far = Math.max(far, away[i]);
    for (const p of passes) far = Math.max(far, p.r);
    for (let i = 0; i < n * 4; i += 2) { x0 = Math.min(x0, E[i]); x1 = Math.max(x1, E[i]); y0 = Math.min(y0, E[i + 1]); y1 = Math.max(y1, E[i + 1]); }
    far += reach + thick;
    bounds[0] = x0 - far; bounds[1] = y0 - far; bounds[2] = x1 - x0 + far * 2; bounds[3] = y1 - y0 + far * 2;
  };
  const rest = () => { quiet(); TO.clear(); was.fill(NaN); pace(0); NOW.fill(0); pose(null); TOLD[1] = 0; };
  fit(); rest();
  /** @type {any} */ const out = {
    xs, ys,
    at(/** @type {number} */ u, /** @type {any} */ to, i = 0) {
      const f = clamp(u, 0, 1), e = i * per + K;
      let j = i * per;
      while (j < e - 1 && share[j + 1] < f) j++;
      const r = (f - share[j]) / (share[j + 1] - share[j] || 1);
      to[0] = xs[j] + (xs[j + 1] - xs[j]) * r; to[1] = ys[j] + (ys[j + 1] - ys[j]) * r;
    },
    /** Set thread i swinging, v px/s to the right (or down), as if it had been struck. */
    push(/** @type {number} */ v, i = 0) { vel[i] += v * (across[i * 2] * way[i * 2] + across[i * 2 + 1] * way[i * 2 + 1] || 1); busy = true; this.stat[1]++; },
    /** End k (0 | 1) of thread i is held at (x, y) from now on. */
    end(/** @type {number} */ k, /** @type {number} */ x, /** @type {number} */ y, i = 0) { set(k ? 1 : 0, i, x, y); fit(); },
    /** All of them go along: the first place of the first is at (x, y). */
    moveTo(/** @type {number} */ x, /** @type {number} */ y) {
      const dx = mid(x) - E[0], dy = mid(y) - E[1];
      if (dx === 0 && dy === 0) return;
      for (let i = 0; i < n * 4; i += 2) { E[i] += dx; E[i + 1] += dy; }
      was.fill(NaN); bounds[0] += dx; bounds[1] += dy;
    },
  };
  TO.on(out);
  return {
    kind: 'placed', bounds, count: n, origin: E, out, always: roams,
    step(dt, ctx) {
      const T = ctx.v[CLOOP];
      TO.clear();
      if (T !== T0) { pace(T); round = null; }
      NOW[0] = ctx.v[CT];
      if (T > 0 && known && !round && (lifts.length || passes.length)) { round = bake(T); NOW[0] = ctx.v[CT]; }
      if (roams) { roam(); fit(); }
      NOW[1] = T > 0 ? 0 : dt;
      const m = holders(T > 0 || !ctx.dist.n ? null : ctx.dist);
      if (!round) react(m); else {
        round.read(NOW[0], ROW); off.set(ROW_OFF); kink.set(ROW_KINK);
        for (let e = 0, k = Math.round(NOW[0] * 60) % Math.round(T * 60); e < plucks.length; e += 3) if (plucks[e] === k) letGo(plucks[e + 1], plucks[e + 2]);
      }
      pose(ctx);
    },
    draw(b, pass) {
      for (let g = 0; g < groups; g++) {
        const o = g * 4;
        if (!from[o + 1] || (g < 2 ? g : LV[g - 2] > 0.5 ? 1 : 0) !== pass) continue;
        b.style(ST[pass]);
        if (q.own) { for (let i = 0; i < n; i++) if (group[i] === g) q.own(b, i, i + 1, pass); b.style(ST[pass]); } else b.lines(buf, from[o + 1], -1, from[o]);
        if (from[o + 3]) (GL ? b.style(GL[pass]) : b).lines(bb, from[o + 3], -1, from[o + 2]);
      }
    },
    rest,
  };
}
