// @ts-check
// medium/lie — a way of medium.js: WHAT HAS SETTLED ON THINGS: snow, ash, dust, sand. It piles up while it falls, a gust strips it and carries it off low
// over the ground, it fills again.
//
//   const drift = life.add(createMedium({ way: lie({ on: collider, span: [0, 640, 100] }), colors: SNOW }));
//   const ledge = life.add(createMedium({ way: lie({ on: [[200, 260, 180]], depth: 3 }), colors: SNOW, z: Z.PROP }));     // x0, x1, row
//   drift.falling = 0;                     // it stopped snowing: what lies there stays until the wind takes it
//   drift.touch(hero.x, hero.y, 90, 8);    // a game: a footprint, which fills again
//   drift.depthAt(x)                       // px that lie at x now
//
// Pick it for what builds up in PLACE; what is still in the air is marks (marks/falling.js: its splash: 'rest' lets single flakes lie for a moment).
//
// lie({ ... })
//   on         what it lies on: a ground (core/plugs.js: a collider, the first surface below the row of `span`), a row, (x) => row, or ledges [[x0, x1, row], ...]
//   span       [x0, x1, row]: from where to where (the frame; the ledges), looked for from that row down (0)
//   depth 5    px at most · start 1: how full a game begins · fill 9: s from empty to full
//   strip      { s .9: seconds of full wind that empty it, from .35 of a full gust on, keep .15: the share it leaves }
//   blown 1    how much of what is stripped is seen in the air, 0 none · wind: another wind than the manager's
// Of createMedium: colors: the last is lit, then its body, then its shade: three close tones, not a painted highlight · z (just in front of the surface) ·
// front: before the actors (their feet stand in it) · ramp, lit: of what is blown off · plane: a layer's plane, `on` in its px
//
// HOW IT LIES. The depth of a column is its own most (up to `depth`, thinner toward the ends of a ledge and on slopes, banked up in a corner against a wall)
// times how full it is, 0 … 1. Falling fills it; a gust stronger than strip.from empties it. Gusts are the fronts of the wind (createField('front')), else
// the peaks of its own; in the lee of a rock (createWind({ shelter })) they are weaker, so it stays there. Whole px, never a bump narrower than 3.
// DRAWN with the batch, so the engine lights it: opaque px over the surface, casting nothing (occ 0). It stands in the open air above the surface: laid
// over solid art it would cut a hole in that art's occluder. The top row has a normal that points up, so it takes the sky and the key light by itself.
// What is blown off is fx air (drawFx), so fx.skipAir drops it.
//
// HANDS OUT, beside ground (its top, where any lies: a walker needs what is under it too), push and touches: falling, 0 … 1 (in a loop: set it before the kit is added) · depthAt(x) ·
// refresh(): read `on` again (a wall broke, a crate went).
// In a LOOP it is worked out once for the whole loop (when the kit is added, 2 to 6 ms) as the state it settles into; touch() is for games.
// LIMITS. One surface per column: a floor under a roof takes a second one. No allocation in update / draw.

import { takes } from '../core/options.js';
import { createTouches } from '../core/plugs.js';
import { hash2, valueNoise } from '../core/rng.js';
import { makeStyle } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';
import { FX_LINE_STRIDE } from '../gfx/passes/fx.js';
import { onPlane, instSeed, CT, CDT, CLOOP } from '../live/core.js';
import { groundBelow, NO_GROUND as NONE } from '../fxkit/collide.js';

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx */

const OPTIONS = takes('medium/lie', 'on span depth start fill strip blown wind'), STRIP = takes('medium/lie: strip', 's from keep');

/** the normal of a face that points up, as Batch.facet takes it (nx | ny << 8, 128 = 0; +y down) */
const UP = 128 | (28 << 8);
/** steps a second the depth is worked out and drawn in */
const HZ = 10;
/** at most so many flecks of spindrift in the air; the s each lives */
const FLECKS = 320, LIFE = 0.95;
const OFF = Object.freeze({ blend: /** @type {'alpha'} */ ('alpha'), lit: false, gain: 1, z: 0, air: false, on: null, absorb: 1, ramp: null, thin: 0, parallax: null });

/**
 * What has settled (the header).
 * @param {{ on: number | ((x: number) => number) | number[][] | { surfaceY: (x: number, y: number) => number, solidAt: (x: number, y: number) => boolean },
 *   span?: ArrayLike<number>, depth?: number, start?: number, fill?: number, strip?: { s?: number, from?: number, keep?: number }, blown?: number, wind?: any }} o
 */
export const lie = (o) => ({ ...o, make: lieKit });

lieKit.way = 'lie';
lieKit.uses = 'ramp lit z front plane';
lieKit.lengths = ['depth'];

/** @param {any} o @param {import('./shared.js').Common} q @returns {any} */
function lieKit(o, q) {
  OPTIONS(o);
  if (o.on === undefined || o.on === null) throw new Error('lie: needs `on`: a ground, a row, (x) => row or ledges [[x0, x1, row], ...]');
  if (!q.colors || !q.colors.length) throw new Error('createMedium: lie() needs `colors`, its shade, its body and its lit top');
  const { S } = q, s$ = o.strip ?? {}, span = o.span ?? [], ledges = Array.isArray(o.on) ? /** @type {number[][]} */ (o.on) : null, on = /** @type {any} */ (o.on);
  STRIP(s$);
  const x0 = Math.round(span[0] ?? (ledges ? Math.min(...ledges.map((l) => l[0])) : 0)), n = Math.max(1, Math.round(span[1] ?? (ledges ? Math.max(...ledges.map((l) => l[1])) : S.w)) - x0);
  const top = span[2] ?? 0, max = o.depth ?? S.px(5), keep = Math.max(0, Math.min(1, s$.keep ?? 0.15)), fill = Math.max(0.05, o.fill ?? 9), strip = Math.max(0.02, s$.s ?? 0.9), from = s$.from ?? 0.35, seed = instSeed(x0, n, q.seed ?? 0);
  const cl = q.colors, NC = cl.length, lit = cl[NC - 1], body = cl[Math.max(0, NC - 2)], shade = cl[Math.max(0, NC - 3)];
  const cell = 4, lift = S.px(6), m = Math.ceil(n / cell) + 1;                    // how full it is, every 4 px along x, straight between
  const Y = new Int32Array(n), P = new Float32Array(n), H = new Int8Array(n), W = new Int8Array(n), U = new Float32Array(m), G = new Float32Array(m), YC = new Int32Array(m);
  const ACC = new Float32Array(m), OUT = new Float32Array(2), stat = new Float32Array(2);
  const STY = makeStyle({ z: q.z ?? Z.SURFACE - 0.012, occ: 0, emis: 0, outline: null, shade: 'flat' }), pass0 = q.front ? 1 : 0;
  const AIR = { blend: /** @type {'alpha'} */ ('alpha'), lit: !!q.lit, gain: 1, z: (q.z ?? Z.SURFACE - 0.012) - 0.01, air: true, on: null, absorb: 1, ramp: q.ramp ?? null, thin: 0, parallax: null };
  const more = Math.max(0, o.blown ?? 1), TO = createTouches(), B = new Float32Array(FLECKS * FX_LINE_STRIDE);
  // flecks: place, the second they came off, px/s along the wind, a share of their own; a loop's are all known, a game writes them round
  const F = new Float64Array(FLECKS * 5);
  /** a loop's depths: steps x cells @type {Float32Array | null} */ let table = null;
  const RN = Float32Array.from({ length: 256 }, (_, i) => hash2(i, 0xc0, seed));
  /** the way the fronts blow, when the wind itself has none */ let side = 1;
  let flecks = 0, next = 0, steps = 0, held = -1, loopT = -1, minY = NONE, maxY = -NONE;
  /** @type {any} */ let wind = null;

  /** read the surface, and what each column holds at most */
  function survey() {
    minY = NONE; maxY = -NONE;
    for (let i = 0; i < n; i++) {
      const x = x0 + i;
      let y = NONE;
      if (ledges) { for (const l of ledges) if (x >= l[0] && x < l[1]) y = Math.min(y, l[2]); }
      else if (typeof on === 'number') y = on;
      else if (typeof on === 'function') y = on(x);
      else y = groundBelow(on, x, top);
      Y[i] = Math.round(Math.min(NONE, y));                    // (Infinity: a ground that says there is none)
      if (Y[i] < NONE) { minY = Math.min(minY, Y[i]); maxY = Math.max(maxY, Y[i]); }
    }
    for (let i = 0; i < n; i++) {
      P[i] = 0;
      if (Y[i] >= NONE) continue;
      // px to the nearest end of the ledge (a drop), px to a wall that stands up beside it, and how steep it is here
      let end = 12, wall = 12;
      for (const d of [-1, 1]) for (let k = 1, y = Y[i]; k < 12; k++) {
        const j = i + d * k;
        if (j < 0 || j >= n) break;                              // (the span ends, not the surface)
        if (Y[j] > y + 3) { end = Math.min(end, k - 1); break; }
        if (Y[j] < y - 3) { wall = Math.min(wall, k - 1); break; }
        y = Y[j];
      }
      const a = Y[Math.max(0, i - 3)], b = Y[Math.min(n - 1, i + 3)], steep = Math.min(1, Math.abs((Math.abs(b - Y[i]) > 9 ? Y[i] : b) - (Math.abs(a - Y[i]) > 9 ? Y[i] : a)) / 9);
      const wave = 0.62 + 0.38 * Math.sin(valueNoise((x0 + i) / S.len(26), 0.5, seed) * 6.2832);      // long low swells
      const most = max * Math.min(1, wave) * (1 - 0.85 * steep) + (wall < 7 ? (max * 0.5 * (7 - wall)) / 7 : 0);
      P[i] = Math.min(most, 1.2 + end * 0.75);
    }
    for (let c = 0; c < m; c++) YC[c] = Y[Math.min(n - 1, c * cell)];
  }

  /** how hard the wind blows on each cell at second t of a loop (t < 0: now), 0..1, into G */
  const blow = (/** @type {number} */ t) => {
    const fields = wind && wind.fields ? wind.fields : [], base = wind ? wind.baseX || 0 : 0, full = wind ? Math.abs(wind.gust || 0) : 0;
    let fronts = false;
    for (const f of fields) if (f.gustAt) { fronts = true; if (t >= 0 && f.now) f.now[0] = t; }
    const was = wind ? wind.time : 0;
    if (t >= 0 && wind) wind.time = t;
    for (let c = 0; c < m; c++) {
      const x = x0 + c * cell, y = YC[c] >= NONE ? 0 : YC[c] - lift;
      let g = 0;
      if (YC[c] >= NONE || !wind) g = 0;
      else if (fronts) { for (let k = 0; k < fields.length; k++) if (fields[k].gustAt) g += fields[k].gustAt(x, y); }
      else if (full > 0) { wind.sample(x, y, OUT); g = (Math.abs(OUT[0]) / (Math.abs(base) + full) - 0.6) / 0.35; }        // (its own gusts: their peaks)
      G[c] = g > 1 ? 1 : g < 0 ? 0 : g;
    }
    if (t >= 0 && wind) wind.time = was;
  };
  /** the s of the next step, its second, px that came off in it, flecks per px */ const TM = new Float64Array([0, 0, 0, 0.55 * more]);
  /** a step more of it: U from the wind in G; what comes off goes to spindrift */
  const settle = (/** @type {boolean} */ shed) => {
    const dt = TM[0], t = TM[1], flat = TM[3];
    let moved = 0;
    const d = wind && wind.baseX ? (wind.baseX < 0 ? -1 : 1) : side, fall = Math.max(0, Math.min(1, kit.falling));
    for (let c = 0; c < m; c++) {
      if (YC[c] >= NONE) continue;
      const g = G[c] > from ? (G[c] - from) / (1 - from) : 0, u = U[c], down = Math.min(Math.max(0, u - keep), (g * dt) / strip), up = g > 0 ? 0 : (fall * dt) / fill;
      U[c] = Math.min(1, u - down + up); moved += down;
      if (!shed || down <= 0 || flat <= 0) continue;
      ACC[c] += down * P[Math.min(n - 1, c * cell)] * cell * flat;
      while (ACC[c] >= 1) {
        ACC[c] -= 1;
        const q = next * 5, r = RN[(c * 31 + next * 7) & 255];
        next = (next + 1) % FLECKS; flecks++;
        F[q] = x0 + c * cell + r * cell; F[q + 1] = YC[c] - 1; F[q + 2] = t; F[q + 3] = d * S.k * (70 + 90 * G[c]) * (0.7 + 0.6 * r); F[q + 4] = (r * 7.31 + c * 0.618) % 1;
      }
    }
    TM[2] = moved;
  };
  /** a loop: run it until it repeats, then keep one round of it */
  function lay(/** @type {number} */ T) {
    steps = Math.max(1, Math.round(T * HZ));
    const dt = T / steps, W1 = new Float32Array(steps * m), t1 = new Float32Array((steps + 1) * m);
    const clocks = wind && wind.fields ? wind.fields.map((/** @type {any} */ f) => (f.now ? f.now[0] : 0)) : [];
    for (let k = 0; k < steps; k++) { blow(((k + 0.5) / steps) * T); W1.set(G, k * m); }
    if (wind && wind.fields) wind.fields.forEach((/** @type {any} */ f, /** @type {number} */ i) => { if (f.now) f.now[0] = clocks[i]; });
    U.fill(1); flecks = next = 0;
    const round = (/** @type {boolean} */ shed) => { ACC.fill(0); for (let k = 0; k < steps; k++) { t1.set(U, k * m); G.set(W1.subarray(k * m, k * m + m)); TM[0] = dt; TM[1] = k * dt; settle(shed); } t1.set(U, steps * m); };
    // full or stripped bare once a loop, it is the same every round from then on; else (nothing ever fills or strips it to the end) it creeps
    for (let r = 0; r < 60; r++) { round(false); let same = true; for (let c = 0; c < m && same; c++) same = t1[c] === t1[steps * m + c]; if (same) break; }
    TM[3] = 0.55 * more; round(true);
    if (flecks > FLECKS) { TM[3] *= (0.98 * FLECKS) / flecks; flecks = next = 0; round(true); }      // (all of a loop's are kept: fewer of them)
    flecks = Math.min(flecks, FLECKS);
    // what still differs at the seam is spread over the round
    for (let c = 0; c < m; c++) { const gap = t1[steps * m + c] - t1[c]; if (gap !== 0) for (let k = 0; k <= steps; k++) t1[k * m + c] -= (gap * k) / steps; }
    table = t1; loopT = T; held = -1;
  }

  /** the whole-px depth of every column at the fullness in U; no bump and no dent narrower than 3 px */
  function shape() {
    for (let i = 0; i < n; i++) { const c = i / cell, a = Math.floor(c), u = U[a] + (U[Math.min(m - 1, a + 1)] - U[a]) * (c - a); H[i] = Y[i] >= NONE ? 0 : Math.floor(P[i] * u + 0.35); }
    for (let r = 0; r < 2; r++) {
      W.set(H);
      for (let i = 1; i + 1 < n; i++) {
        if (Y[i] !== Y[i - 1] || Y[i] !== Y[i + 1]) continue;
        const l = W[i - 1], h = W[i], q = W[i + 1], q2 = i + 2 < n && Y[i + 2] === Y[i] ? W[i + 2] : q;
        if ((h > l && h > q) || (h < l && h < q)) H[i] = Math.abs(l - h) < Math.abs(q - h) ? l : q;                     // one px wide
        else if (h === q && ((h > l && h > q2) || (h < l && h < q2))) H[i] = H[i + 1] = l;                               // two
      }
    }
  }

  /** @type {any} */
  const kit = {
    kind: 'lie', bounds: new Float32Array([x0 - 2, 0, n + 4, 1]), count: n, reactive: false, stat, falling: 1, always: true,
    /** px that lie at world x now @param {number} x */
    depthAt(x) { const i = Math.floor(x) - x0; return i >= 0 && i < n ? H[i] : 0; },
    /** the row of its top at x, at or below y; Infinity: it does not lie there @param {number} x @param {number} [y] */
    surfaceY(x, y = -Infinity) { const i = Math.floor(x) - x0; return i >= 0 && i < n && H[i] > 0 && y < Y[i] ? Math.max(y, Y[i] - H[i]) : Infinity; },
    /** Is the px one of what lies there? @param {number} x @param {number} y */
    solidAt(x, y) { const i = Math.floor(x) - x0; return i >= 0 && i < n && y >= Y[i] - H[i] && y < Y[i]; },
    /** It lies still: it carries nothing. @param {number} _x @param {number} _y @param {any} out */
    at(_x, _y, out) { out[0] = 0; out[1] = 0; },
    /** @param {number} _x @param {number} _y @param {any} out */
    vel(_x, _y, out) { out[0] = 0; out[1] = 0; },
    /**
     * A game: something w px wide comes down on it round x: what lies there is pressed down, all of it from 60 px/s on. @param {number} x @param {number} _y
     * @param {number} v px/s @param {number} [w] px @returns {boolean} false where nothing lies
     */
    touch(x, _y, v, w = 1) {
      const mid = Math.floor(x) - x0, a = x - w / 2, k = Math.min(1, Math.abs(v) / 60);
      const under = H[mid] > 0; let i = under ? mid : -1;                             // the column it meets: its middle, else the nearest to that where something lies
      for (let j = Math.max(0, Math.floor(a) - x0); !under && j < n && x0 + j < a + w; j++) if (H[j] > 0 && (i < 0 || Math.abs(j - mid) < Math.abs(i - mid))) i = j;
      if (i < 0) return false;
      TO.add(under ? x : x0 + i, Y[i] - H[i], v, w);
      if (table) return true;
      for (let c = Math.max(0, Math.ceil((a - x0) / cell)); c < m && x0 + c * cell < a + w; c++) U[c] *= 1 - k;
      held = -1;
      return true;
    },
    /** Read the surface again (a wall broke, a crate went); in a loop everything is worked out anew. */
    refresh() { survey(); place(); if (table) lay(loopT); held = -1; },
    /** @param {LiveCtx} ctx */
    attach(ctx) { start(ctx); },
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      TO.clear();
      if ((o.wind ?? ctx.wind) !== wind || Math.max(0, ctx.v[CLOOP]) !== Math.max(0, loopT)) start(ctx);
      const t = ctx.v[CT], T = ctx.v[CLOOP];
      if (T > 0) {
        const tt = t - Math.floor(t / T) * T, k = Math.min(steps - 1, Math.floor((tt / T) * steps + 1e-6));
        if (k === held) { stat[0] = 0; return; }
        held = k; for (let c = 0; c < m; c++) U[c] = /** @type {Float32Array} */ (table)[k * m + c];
        shape(); stat[0] = 1;
        return;
      }
      blow(-1); TM[0] = ctx.v[CDT] || dt; TM[1] = t; settle(true); flecks = Math.min(flecks, FLECKS); stat[0] = TM[2];
      const k = Math.floor(t * HZ);
      if (k !== held) { held = k; shape(); }
    },
    /** @param {any} b r.batch @param {LiveCtx} _ctx @param {0|1} [pass] */
    draw(b, _ctx, pass = 0) {
      if (pass !== pass0) return;
      b.style(STY);
      for (let i = 0; i < n;) {
        const h = H[i], y = Y[i];
        let j = i + 1;
        while (j < n && H[j] === h && Y[j] === y) j++;
        if (h > 0) {
          const x = x0 + i, w = j - i;
          if (h > 1) b.rect(x, y - h + 1, w, h - 1, body);
          if (h > 2) b.rect(x, y - 1, w, 1, shade);
          b.facet(x, y - h, w, 1, lit, UP);
          // past the end of a ledge the cap hangs over by a px
          if (h > 1 && i > 0 && Y[i - 1] > y + 3) b.rect(x - 1, y - h + 1, 1, h, shade);
          if (h > 1 && j < n && Y[j] > y + 3) b.rect(x + w, y - h + 1, 1, h, shade);
        }
        i = j;
      }
    },
    /** @param {any} fx @param {LiveCtx} ctx */
    drawFx(fx, ctx) {
      if (fx.skipAir || flecks === 0) return;
      const T = ctx.v[CLOOP], t = T > 0 ? ctx.v[CT] - Math.floor(ctx.v[CT] / T) * T : ctx.v[CT];
      let q = 0;
      for (let i = 0; i < flecks; i++) {
        const k = i * 5;
        let a = t - F[k + 2];
        if (T > 0 && a < 0) a += T;
        const own = F[k + 4], life = LIFE * (0.55 + 0.45 * own);
        if (a < 0 || a >= life) continue;
        // it leaves with the wind and slows, lifts, and comes down again; each its own height, the last third of them thinned out
        const u = a / life, e = (1 - Math.exp(-1.6 * a)) / 1.6, v = F[k + 3] * Math.exp(-1.6 * a), x = Math.floor(F[k] + F[k + 3] * e), y = Math.floor(F[k + 1] - S.k * (3 + 15 * own * own) * Math.sin(Math.min(1, u * 1.25) * 2.6));
        const L = Math.min(3, Math.floor(Math.abs(v) / 38)), b = q++ * FX_LINE_STRIDE;
        B[b] = x + 0.5; B[b + 1] = y + 0.5; B[b + 2] = x + (v < 0 ? L : -L) + 0.5; B[b + 3] = y + 0.5; B[b + 4] = 1; B[b + 5] = own > 0.45 ? lit : body; B[b + 6] = 1;
      }
      if (q === 0) return;
      fx.style(AIR); fx.lines(B, q); fx.style(OFF);
    },
    reset() { TO.clear(); if (!table) { U.fill(o.start ?? 1); flecks = next = 0; ACC.fill(0); } held = -1; stat[0] = stat[1] = 0; shape(); },
  };
  const place = () => { kit.bounds[1] = (minY < NONE ? minY : 0) - max * 2 - S.len(24); kit.bounds[3] = Math.max(1, (maxY > -NONE ? maxY : 0) - kit.bounds[1] + 2); };
  const start = (/** @type {LiveCtx} */ ctx) => {
    wind = o.wind ?? ctx.wind; loopT = Math.max(0, ctx.v[CLOOP]); side = 1;
    for (const f of wind && wind.fields ? wind.fields : []) if (f.mean && f.mean() < 0) side = -1;
    if (loopT > 0) lay(loopT); else { table = null; U.fill(o.start ?? 1); flecks = next = 0; }
    held = -1; shape();
  };
  survey(); place(); U.fill(o.start ?? 1); shape();
  return TO.on(onPlane(kit, q.plane, x0, minY < NONE ? minY : 0));
}
