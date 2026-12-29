// @ts-check
// medium/bed — a way of medium.js: ALONG A BED YOU GIVE IT: a path with a width at every point, or a pool it spreads in. A brook, a gutter, molten metal
// in a runner, honey down a board, sewage, meltwater with ice on it.
//
//   const race = life.add(createMedium({ way: bed({ layer: play, path: [[40, 90, 14], [220, 96, 12], [260, 170, 9, 2]] }), colors: WATER }));
//   createMedium({ way: bed({ layer, flow: (s, t) => flowBetween(s, 60 * (t - 6), 60 * t), runs: [      // it comes, and it runs dry
//     { path: [[20, 40, 10], [200, 52, 9]] }, { path: [[120, 47, 7], [130, 120, 7]] }, { pool: [130, 132, 40, 14] }] }),      // forks, joins, pools
//     colors: METAL, glow: [50, 165] });
//
// HOW IT RUNS   It repaints px of a baked layer, so the scene lights and hazes them as the art they lie in. Streaks travel down it in lanes, by whole px,
// hz times a second, slower along the banks; round a bend each lane counts its own length. Where runs overlap they flow into one another, tones and
// streaks alike, and only the outline of the whole has a rim. px nearer than `z`, and those `where` refuses, are left alone, and the streaks part round
// them: stones, posts, islands; behind what covers it from bank to bank they run straight on. Closed form: a jump to any t shows what playing there does.
// LOOK   Let the streaks carry the contrast (streaks.amp), not the way from bank to bank (tones.across): a tone that only follows the distance from the
// middle looks like a neon tube. Few colours, well apart, give marks with hard edges.
//
// bed({ ... })   steps count in the ramp from 0
//   layer, name    the baked layer it lies in, or its buffer with a name · where (x, y) => bool: which px it may have
//   runs           [{ path | pool, … }] from the source down; what is given beside runs holds for all of them. to: what the last one ends in, anything with
//                  flow(k): a fall at its lip
// Of each run:
//   path           [[x, y, width, pace 1], ...] down it; pace 2: twice as fast there and the streaks twice as long (a fall, a narrows)
//   pool           [x, y, rx, ry], an outline [[x, y], ...], (x, y) => bool, or { area: one of these, squash .4: height / width as seen, reach: px from its rim to
//                  the tone of its middle, from [x, y] }. Fed where a run ends in it, else at `from`
//   bank           { slow .5: the share of the speed along it, rough .12: how uneven, rim: step of the outermost px, or [left, right] (a pool: [far, near]),
//                  curve true: a smooth line through the points, never more than a third of its width beside the straight way; false: straight pieces,
//                  round 0 .. 1: domed, like honey }
//   tones          { across: steps from the left bank over the middle to the right, looking down it ([.36, .45, .36] of the ramp), lean 0: steps it rises
//                  toward the near (lower) bank, grain .5: steps by which places differ for good }
//   speed 30 px/s  · streaks { amp: steps they add and take (a fifth of the ramp), len 14, lane 2.6: a streak's length and width, even 0 .. 1: evenly spaced
//                  (ripples, folds), bow 0: px the middle of a mark runs ahead of its ends (a wide lane, a short even mark and a bow: the folds of a
//                  thick liquid), part true: they part round what is not its own; false: that lies over it (a ledge, a bridge at a slant, reeds) }
//   plates         { size [9, 3], share .35, speed .5, colors, melt .3, bank 3, gap, emis } a second layer that floats on it at that share of its speed: crust, ice,
//                  leaves, scum. colors [body, edge]; each step of heat takes `melt` of those still there; they keep `bank` px off the banks
//   flecks         { per 4 (on 100 px), colors, size [1, 3], spread .8, emis } specks that ride at its speed: foam, sparks of slag
//   flow           (s, t) => 0 .. 1, how much runs s px down the line at second t, or { level: that, deep }. Below 1 it shrinks toward its deepest line (deep
//                  -1 .. 1: 0 the middle, 1 the right bank); at 0 the bed shows. s goes on through forks and into pools (s0: where a run's begins)
//   heat           (s, t) => steps added there
// Of createMedium: colors · z: its depth; without it each px keeps that of its bed · mat (plain; when it glows { receive: .2 }) · hz 15 · plane
//   glow           [of the darkest step, of the lightest], or { emis, lamps: { power 5, radius 23, every 24, max 16, color } }: the steady lamps that stand
//                  for its light on the play plane (false: none); the px themselves give the global light nothing
//
// HANDS OUT, beside ground, push and touches: along(s, across, out, run) and end(out, run): places on a path; a fall takes what end() gives (`from`) ·
// length(run) · remove(): the bed comes back
// LIMITS   Its px are its own: no art of createPainted, createWarp or createFracture on them (beside them it may sway). At most two runs meet in one px. In a loop a lane repeats
// after the px it travels in it; tones.grain hides that. What falls into it leaves no mark: touch() is only told on.

import { takes } from '../core/options.js';
import { createTouches } from '../core/plugs.js';
import { hash2, valueNoise } from '../core/rng.js';
import { hexToLinear } from '../core/math.js';
import { stepRate } from '../core/period.js';
import { DEPTH, zToByte } from '../gfx/depth.js';
import { materialId } from '../gfx/material.js';
import { instSeed, layerNameOf, onPlane, CT, CLOOP } from '../live/core.js';
import { TAU, clamp, glowOf } from './shared.js';

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx
 * @typedef {{ path?: number[][], pool?: number[] | number[][] | ((x: number, y: number) => boolean) | { area: any, squash?: number, reach?: number, from?: ArrayLike<number> },
 *   bank?: { slow?: number, rough?: number, rim?: number | ArrayLike<number> | null, curve?: boolean, round?: number }, tones?: { across?: number[], lean?: number, grain?: number },
 *   speed?: number, streaks?: { amp?: number, len?: number, lane?: number, even?: number, bow?: number, part?: boolean },
 *   plates?: { size?: ArrayLike<number>, share?: number, speed?: number, colors?: number[] | null, emis?: number, melt?: number, bank?: number, gap?: number } | null,
 *   flecks?: { per?: number, colors: number[], size?: ArrayLike<number>, spread?: number, emis?: number } | null,
 *   flow?: ((s: number, t: number) => number) | { level?: (s: number, t: number) => number, deep?: number } | null, heat?: ((s: number, t: number) => number) | null }} Run */

const OPTIONS = takes('bed', 'layer name where runs to path pool bank tones speed streaks plates flecks flow heat');
const RUN = takes('bed: a run', 'path pool bank tones speed streaks plates flecks flow heat s0'), POOL = takes('bed: pool', 'area squash reach from'), BANK = takes('bed: bank', 'slow rough rim curve round');
const TONES = takes('bed: tones', 'across lean grain'), STREAKS = takes('bed: streaks', 'amp len lane even bow part'), FLOW = takes('bed: flow', 'level deep');
const PLATES = takes('bed: plates', 'size share speed colors emis melt bank gap'), FLECKS = takes('bed: flecks', 'per colors size spread emis'), LAMPS = takes('bed: glow.lamps', 'power radius every max color'), GLOW = takes('bed: glow', 'emis lamps');

/** px of a run between two looks at flow() and heat() */
const LOOK = 4;
/** a side of the tiles whose changed px are uploaded together, and the most rectangles one step hands over */
const TILE = 32, RECTS = 8;
/** px after which a lane comes round in a game (in a loop: the px it travels) */
const ROUND = 768;
/** in place of a tone: the px shows its bed; it was never painted */
const DRY = 255, NEW = 254;
const smooth = (/** @type {number} */ v) => v * v * (3 - 2 * v);
/** the entry at p, 0..1, of a list, straight between two */
const between = (/** @type {ArrayLike<number>} */ l, /** @type {number} */ p) => { const a = clamp(p, 0, 1) * (l.length - 1), i = Math.max(0, Math.min(l.length - 2, Math.floor(a))); return l.length === 1 ? l[0] : l[i] + (l[i + 1] - l[i]) * (a - i); };

/**
 * For `flow`: the level, 0..1, s px down the line, of a liquid that has come as far as `head` and has left all before `tail`: 1 in between,
 * with round ends `nose` px long.
 * @param {number} s @param {number} tail @param {number} head px @param {number} [nose] px
 */
export function flowBetween(s, tail, head, nose = 14) {
  const a = Math.min(s - tail, head - s) / nose;
  return a <= 0 ? 0 : a >= 1 ? 1 : Math.sqrt(a * (2 - a));
}

/** Both banks of an odd width on a whole number run through the middle of a px. This hair gives one of the two rows away, whichever way the liquid
 *  runs, so that it is `width` px wide; end() hands it on, and what takes over there decides alike. */
const HAIR = 1e-3;

/** A path as samples a px apart: place, half width, pace, px so far, px as the streaks count them (length / pace), direction, turn so far
 * @param {number[][]} pts [x, y, width, pace] @param {boolean} curve */
function trace(pts, curve) {
  const n = pts.length, /** @type {number[][]} */ out = [], len = pts.slice(1).map((p, i) => Math.max(1e-3, Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]))), dir = len.map((l, i) => [(pts[i + 1][0] - pts[i][0]) / l, (pts[i + 1][1] - pts[i][1]) / l]);
  /** the way it takes through point i: between those of the two pieces, more like the shorter one (of either no more than three widths count) */
  const way = (/** @type {number} */ i) => {
    const u = dir[Math.max(0, i - 1)], v = dir[Math.min(n - 2, i)], m = 3 * pts[i][2], p = Math.min(len[Math.max(0, i - 1)], m), q = Math.min(len[Math.min(n - 2, i)], m);
    return [(v[0] * p + u[0] * q) / (p + q), (v[1] * p + u[1] * q) / (p + q)];
  };
  for (let i = 0; i + 1 < n; i++) {
    const p = pts[i], q = pts[i + 1], l = len[i], e = dir[i], A = curve ? way(i) : e, B = curve ? way(i + 1) : e, a0 = e[0] * A[1] - e[1] * A[0], b0 = e[0] * B[1] - e[1] * B[0];
    // A gentle bend is one sweep from point to point. Where that would lie more than a third of the width beside the straight way, out of the bed, the
    // bend keeps to three widths round its point and the liquid runs straight in between
    let far = 0; for (let k = 1; k < 10; k++) { const t = k / 10; far = Math.max(far, Math.abs(a0 * (1 - t) - b0 * t) * t * (1 - t) * l); }
    const cut = far * 3 > Math.min(p[2], q[2]) ? [0, Math.min(0.5, (3 * p[2]) / l), Math.max(0.5, 1 - (3 * q[2]) / l), 1] : [0, 1];
    for (let c = 0; c + 1 < cut.length; c++) {
      const g = cut[c], L = l * (cut[c + 1] - g), S = c ? e : A, E = c + 2 < cut.length ? e : B, m = Math.max(1, Math.ceil(L));
      if (L <= 0) continue;
      for (let k = out.length ? 1 : 0; k <= m; k++) {
        const t = k / m, u = smooth(t), v = smooth(g + (cut[c + 1] - g) * t), at = (/** @type {number} */ a) => p[a] + e[a] * (l * g + L * u) + L * t * (1 - t) * (S[a] * (1 - t) - E[a] * t);
        out.push([at(0), at(1), (p[2] + (q[2] - p[2]) * v) / 2, p[3] + (q[3] - p[3]) * v]);
      }
    }
  }
  const N = out.length, col = () => new Float32Array(N), T = { n: N, x: col(), y: col(), h: col(), pace: col(), d: col(), s: col(), ux: col(), uy: col(), turn: col() };
  let d = 0, s = 0, turn = 0, was = 0;
  for (let i = 0; i < N; i++) {
    const p = out[i], a = out[Math.max(0, i - 2)], b = out[Math.min(N - 1, i + 2)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (i) { const e = Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]), g = ang - was; d += e; s += e / p[3]; turn += g - Math.round(g / TAU) * TAU; }
    was = ang;
    T.x[i] = p[0] + HAIR; T.y[i] = p[1] + HAIR; T.h[i] = p[2]; T.pace[i] = p[3]; T.d[i] = d; T.s[i] = s; T.ux[i] = (b[0] - a[0]) / l; T.uy[i] = (b[1] - a[1]) / l; T.turn[i] = turn;
  }
  return T;
}

/** The px of a pool. @param {any} shape @param {number} W @param {number} H @param {number} ox @param {number} oy the layer's own offset */
function maskOf(shape, W, H, ox, oy) {
  const M = new Uint8Array(W * H);
  if (typeof shape === 'function' || typeof shape[0] === 'number') {
    const f = typeof shape === 'function' ? shape : (/** @type {number} */ x, /** @type {number} */ y) => ((x + 0.5 - shape[0]) / shape[2]) ** 2 + ((y + 0.5 - shape[1]) / shape[3]) ** 2 <= 1;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) if (f(x + ox, y + oy)) M[i] = 1;
    return M;
  }
  for (let y = 0; y < H; y++) {
    const /** @type {number[]} */ cut = [], v = y + oy + 0.5;
    for (let i = 0; i < shape.length; i++) { const a = shape[i], b = shape[(i + 1) % shape.length]; if (a[1] <= v !== b[1] <= v) cut.push(a[0] - ox + ((v - a[1]) / (b[1] - a[1])) * (b[0] - a[0])); }
    cut.sort((p, q) => p - q);
    for (let i = 0; i + 1 < cut.length; i += 2) for (let x = Math.max(0, Math.ceil(cut[i] - 0.5)); x < Math.min(W, cut[i + 1] - 0.5); x++) M[y * W + x] = 1;
  }
  return M;
}

/** What a run says of itself, checked and in one row; what it does not say is left out, null says "none of it". @param {Run & { s0?: number }} g @returns {Record<string, any>} */
function lookOf(g) {
  const t = g.tones ?? {}, s = g.streaks ?? {}, b = g.bank ?? {}, f = /** @type {any} */ (typeof g.flow === 'function' ? { level: g.flow } : g.flow === null ? { level: null } : g.flow ?? {});
  const p = /** @type {any} */ (g.pool && typeof g.pool === 'object' && !Array.isArray(g.pool) ? g.pool : { area: g.pool });
  TONES(t); STREAKS(s); BANK(b); FLOW(f); POOL(p); PLATES(g.plates); FLECKS(g.flecks);
  const all = { path: g.path, pool: p.area, squash: p.squash, reach: p.reach, from: p.from, tone: t.across, lean: t.lean, grain: t.grain, rim: b.rim, rough: b.rough, slow: b.slow, curve: b.curve, round: b.round,
    speed: g.speed, amp: s.amp, len: s.len, lane: s.lane, even: s.even, bow: s.bow, part: s.part, plates: g.plates, flecks: g.flecks, flow: f.level, deep: f.deep, heat: g.heat, s0: g.s0 };
  return Object.fromEntries(Object.entries(all).filter(([, v]) => v !== undefined));
}

/**
 * Along a bed (the header).
 * COST   15 to 30 ns a px and step (plates and glow the most): 5000 px take 0.07 to 0.15 ms, 15 times a second.
 * @param {Run & { layer: any, name?: string, runs?: (Run & { s0?: number })[], where?: ((x: number, y: number) => boolean) | null, to?: { flow: (k: number) => void } | null }} o
 */
export const bed = (o) => ({ ...o, make: bedKit });

bedKit.way = 'bed';
bedKit.uses = 'mat glow hz z plane';
bedKit.lengths = ['pool.reach', 'speed', 'streaks.len', 'streaks.lane', 'streaks.bow', 'plates.size', 'plates.bank'];
bedKit.specks = ['flecks.size'];

/** @param {any} o @param {import('./shared.js').Common} q @returns {any} */
function bedKit(o, q) {
  OPTIONS(o);
  const layer = o.layer, W = layer ? (layer.w ?? layer.width) | 0 : 0, H = layer ? (layer.h ?? layer.height) | 0 : 0;
  if (!layer || !(layer.albedo instanceof Uint8Array) || !(W > 0 && H > 0)) throw new Error('bed: `layer` needs { albedo, aux, w, h }: a baked layer, or its buffer (bakeScene().buffers[name])');
  const name = layerNameOf('bed', o), g$ = glowOf(q.glow, GLOW);
  LAMPS(g$.lamps);
  if (!q.colors || q.colors.length < 2) throw new Error('createMedium: bed() needs `colors`, two or more palette colours from dark to light');
  const S = q.S, colors = q.colors, top = colors.length - 1, ox = q.plane ? 0 : layer.x | 0, oy = q.plane ? 0 : layer.y | 0;
  const hz0 = clamp(q.hz ?? 15, 1, 60), LOOKS = { tone: [0.36 * top, 0.45 * top, 0.36 * top], lean: 0, rim: null, rough: 0.12, grain: 0.5, speed: S.len(30), slow: 0.5, amp: clamp(0.22 * top, 0.9, 2), len: S.len(14), lane: 2.6, even: 0, bow: 0,
    flow: null, heat: null, deep: 0, plates: null, flecks: null, curve: true, squash: 0.4, reach: 0, from: null, part: true, round: 0 };
  const { layer: _l, name: _n, where, runs: given, to, ...all } = o, shared = lookOf(all);
  /** @type {any[]} */
  const runs = (given ?? [{ path: o.path, pool: o.pool }]).map((/** @type {any} */ r) => { RUN(r); return { ...LOOKS, ...shared, path: undefined, pool: undefined, s0: undefined, ...lookOf(r) }; });
  if (!runs.length || runs.some((r) => !r.pool && !(r.path && r.path.length > 1))) throw new Error('bed: a run needs `path` ([[x, y, width], ...], two points or more) or `pool`');
  const p0 = runs[0].path ? runs[0].path[0] : [W, H], seed = instSeed(Math.round(p0[0]), Math.round(p0[1]), q.seed ?? 0), zb = q.z === undefined ? 0 : zToByte(q.z), A = layer.albedo, U = layer.aux;

  // ---- which px each run has, and where in it they lie. An entry: run, px down the line, 0 at the rim .. 1 in the middle, half width,
  // -1 .. 1 from bank to bank, px/s as a share of the speed, -1 .. 1 from the far bank to the near one (low); its taps: the lanes it lies between, how far down them, how much of each
  const E = { q: /** @type {number[]} */ ([]), d: /** @type {number[]} */ ([]), e: /** @type {number[]} */ ([]), h: /** @type {number[]} */ ([]), n: /** @type {number[]} */ ([]), vx: /** @type {number[]} */ ([]), vy: /** @type {number[]} */ ([]), tap: /** @type {number[]} */ ([]), row: /** @type {number[]} */ ([]), u: /** @type {number[]} */ ([]), low: /** @type {number[]} */ ([]) };
  const tapL = /** @type {number[]} */ ([]), tapU = /** @type {number[]} */ ([]), tapW = /** @type {number[]} */ ([]), lanes = /** @type {{ q: number, id: number, k: number }[]} */ ([]), laneOf = new Map();
  const first = new Int32Array(W * H).fill(-1), second = new Int32Array(W * H).fill(-1), mouth = new Uint8Array(W * H);
  /** a px between two lanes (side: a pool's halves have lanes of their own); each lane tells how far down it the px lies and how fast it is */
  const tap = (/** @type {number} */ q, /** @type {number} */ side, /** @type {number} */ a, /** @type {number} */ w, /** @type {(j: number) => number} */ u, /** @type {(j: number) => number} */ fast) => {
    const j0 = Math.floor(a), f = smooth(a - j0);
    for (let j = j0; j < j0 + 2; j++) {
      const g = w * (j > j0 ? f : 1 - f), key = (q * 8 + side) * 65536 + j + 32768;
      if (g < 0.04) continue;
      let l = laneOf.get(key);
      if (l === undefined) { laneOf.set(key, l = lanes.length); lanes.push({ q, id: side * 977 + j, k: fast(j) }); }
      tapL.push(l); tapU.push(u(j)); tapW.push(g);
    }
  };
  const add = (/** @type {number} */ i, /** @type {number} */ q, /** @type {number} */ d, /** @type {number} */ e, /** @type {number} */ h, /** @type {number} */ n, /** @type {number} */ vx, /** @type {number} */ vy, /** @type {number} */ row, /** @type {number} */ u, /** @type {number} */ low) => {
    const k = E.q.length;
    E.q.push(q); E.d.push(d); E.e.push(e); E.h.push(h); E.n.push(n); E.vx.push(vx); E.vy.push(vy); E.tap.push(tapL.length); E.row.push(row); E.u.push(u); E.low.push(low);
    if (first[i] < 0) first[i] = k; else if (e > E.e[first[i]]) { second[i] = first[i]; first[i] = k; } else if (second[i] < 0 || e > E.e[second[i]]) second[i] = k;
  };
  /** px of the shape the liquid does not get: something nearer lies there, or it is not wanted */
  const taken = (/** @type {number} */ i) => (zb > 0 && U[i * 4] !== 0 && U[i * 4] < zb) || (!!where && !where((i % W) + ox, ((i / W) | 0) + oy));
  const lines = runs.map((r) => (r.pool ? null : trace(r.path.map((/** @type {number[]} */ p) => [p[0] - ox, p[1] - oy, p[2] ?? S.len(8), p[3] ?? 1]), r.curve)));
  const masks = runs.map((r) => (r.pool ? maskOf(r.pool, W, H, ox, oy) : null));
  const holds = (/** @type {number} */ q, /** @type {number} */ x, /** @type {number} */ y) => {
    const L = lines[q], M = masks[q], a = Math.floor(x), b = Math.floor(y);
    if (M) return a >= 0 && b >= 0 && a < W && b < H && M[b * W + a] === 1;
    for (let i = 0; L && i < L.n; i++) if ((L.x[i] - x) ** 2 + (L.y[i] - y) ** 2 < L.h[i] ** 2) return true;
    return false;
  };
  /** px down the line where each run starts and ends, and rows of its plates */
  const S0 = new Float32Array(runs.length), S1 = new Float32Array(runs.length), ROWS = new Int32Array(runs.length);

  /** a path: every px to its nearest sample; free ends are cut straight, those that lie in another run are round */
  function lay(/** @type {any} */ r, /** @type {number} */ q, /** @type {ReturnType<typeof trace>} */ L) {
    const z = L.n - 1, from = lines.findIndex((_, p) => p < q && holds(p, L.x[0], L.y[0])), to = lines.findIndex((_, p) => p !== q && holds(p, L.x[z], L.y[z]));
    const root = from >= 0 ? first[Math.floor(L.y[0]) * W + Math.floor(L.x[0])] : -1, s0 = r.s0 ?? (root >= 0 ? E.d[root] : 0), phase = s0 % 9973;
    S0[q] = s0; S1[q] = s0 + L.d[z];
    let x0 = W, y0 = H, x1 = -1, y1 = -1, wide = 0, most = 0;
    for (let i = 0; i <= z; i++) { const m = L.h[i] * (1 + r.rough) + 1.5; x0 = Math.min(x0, L.x[i] - m); x1 = Math.max(x1, L.x[i] + m); y0 = Math.min(y0, L.y[i] - m); y1 = Math.max(y1, L.y[i] + m); wide += L.h[i] / L.n; most = Math.max(most, Math.ceil(m)); }
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0)); x1 = Math.min(W - 1, Math.ceil(x1)); y1 = Math.min(H - 1, Math.ceil(y1));
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (bw <= 0 || bh <= 0) return;
    ROWS[q] = 2 * most + 1;
    const best = new Float32Array(bw * bh).fill(1e9), near = new Int32Array(bw * bh).fill(-1);
    for (let i = 0; i <= z; i++) {
      const m = L.h[i] * (1 + r.rough) + 1.5, cx = L.x[i], cy = L.y[i];
      for (let y = Math.max(y0, Math.floor(cy - m)); y <= Math.min(y1, cy + m); y++) for (let x = Math.max(x0, Math.floor(cx - m)), k = (y - y0) * bw + x - x0; x <= Math.min(x1, cx + m); x++, k++) {
        const d = (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2;
        if (d < best[k]) { best[k] = d; near[k] = i; }
      }
    }
    // px across (C), half width there (F); 1 in the liquid, 2 where something stands in it, 3 where something lies over it
    const C = new Float32Array(bw * bh), F = new Float32Array(bw * bh), IN = new Uint8Array(bw * bh);
    let stones = 0;
    for (let k = 0; k < bw * bh; k++) {
      const i = near[k];
      if (i < 0) continue;
      const x = x0 + (k % bw), y = y0 + ((k / bw) | 0), ux = L.ux[i], uy = L.uy[i], dx = x + 0.5 - L.x[i], dy = y + 0.5 - L.y[i], along = dx * ux + dy * uy, over = dy * ux - dx * uy, side = over >= 0 ? 1 : -1;
      const d = Math.abs(along) < 1 ? Math.abs(over) : Math.sqrt(best[k]), even = clamp(Math.min(from < 0 ? L.d[i] - 2 : 8, to < 0 ? L.d[z] - L.d[i] - 2 : 8) / 8, 0, 1), half = Math.max(0.72, L.h[i] * (1 + even * r.rough * 2 * (valueNoise((s0 + L.d[i] + clamp(along, -1, 1)) / S.len(9), side * 7.5, seed + q * 13) - 0.5)));
      if (d > half) continue;
      if ((i === 0 && along < -0.5 && from < 0) || (i === z && along > 0.5 && to < 0)) { mouth[y * W + x] = 1; continue; }
      C[k] = side * d; F[k] = half; IN[k] = !taken(y * W + x) ? 1 : r.part ? 2 : 3;
      if (IN[k] === 2) stones++;
    }
    const lanesOf = stones ? part(C, F, IN, bw, bh) : C, fast = (/** @type {number} */ j) => 1 - (1 - r.slow) * Math.min(1, ((j * r.lane) / Math.max(1, wide)) ** 2);
    for (let k = 0; k < bw * bh; k++) {
      if (IN[k] === 3) mouth[(y0 + ((k / bw) | 0)) * W + x0 + (k % bw)] = 1;      // (no bank there)
      if (IN[k] !== 1) continue;
      const i = near[k], x = x0 + (k % bw), y = y0 + ((k / bw) | 0), ux = L.ux[i], uy = L.uy[i], dx = x + 0.5 - L.x[i], dy = y + 0.5 - L.y[i], along = dx * ux + dy * uy, side = C[k] >= 0 ? 1 : -1, far = Math.sqrt(best[k]);
      // round the outside of a bend the way is that of the px, not of the sample in the corner. A lane at c counts its own length: s - c * turn
      let turn = L.turn[i], vx = ux, vy = uy;
      if (far > 1.5 && Math.abs(along) >= 1) { vx = (side * dy) / far; vy = (-side * dx) / far; turn += Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy); }
      const pace = L.pace[i], n = C[k] / F[k], c = lanesOf[k], s = L.s[i] + clamp(along, -1, 1) / pace + phase + r.bow * n * n;
      add(y * W + x, q, s0 + L.d[i] + clamp(along, -1, 1), 1 - Math.abs(n), F[k], n, vx * pace, vy * pace, Math.round(c) + most, s, n * vx);
      tap(q, 0, c / r.lane, 1, (j) => s - (j * r.lane * turn) / pace, fast);
    }
  }

  /** px across again, so that the lanes part round what stands in the liquid: each thing holds one value, that of its middle (or of the bank it
   *  leans on), the banks keep theirs, and between them it is even. @returns {Float32Array} */
  function part(/** @type {Float32Array} */ C, /** @type {Float32Array} */ F, /** @type {Uint8Array} */ IN, /** @type {number} */ bw, /** @type {number} */ bh) {
    const V = Float32Array.from(C), fixed = new Uint8Array(bw * bh), seen = new Uint8Array(bw * bh), near = new Uint8Array(bw * bh), /** @type {number[]} */ q = [];
    const at = (/** @type {number} */ x, /** @type {number} */ y) => (x < 0 || y < 0 || x >= bw || y >= bh ? 0 : IN[y * bw + x]);
    for (let k = 0; k < bw * bh; k++) {
      if (IN[k] === 1) { const x = k % bw, y = (k / bw) | 0; if (!at(x - 1, y) || !at(x + 1, y) || !at(x, y - 1) || !at(x, y + 1)) fixed[k] = 1; continue; }
      if (IN[k] !== 2 || seen[k]) continue;
      q.length = 0; q.push(k); seen[k] = 1;
      let sum = 0, left = 0, right = 0, x0 = bw, x1 = 0, y0 = bh, y1 = 0;
      for (let h = 0; h < q.length; h++) {
        const i = q[h], x = i % bw, y = (i / bw) | 0;
        sum += C[i]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        if (F[i] - Math.abs(C[i]) < 1) { if (C[i] < 0) left = -F[i]; else right = F[i]; }
        for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (at(a, b) === 2 && !seen[b * bw + a]) { seen[b * bw + a] = 1; q.push(b * bw + a); }
      }
      // (what reaches from bank to bank lies over the liquid, not in it: a bridge, a ledge, a pool drawn before its fall. The streaks run on behind it)
      if (left && right) { for (const i of q) IN[i] = 3; continue; }
      for (const i of q) { V[i] = left || right || sum / q.length; fixed[i] = 1; }
      const m = 2 * Math.max(x1 - x0, y1 - y0) + 6;            // (how far up and down the stream it is felt)
      for (let y = Math.max(0, y0 - m); y <= Math.min(bh - 1, y1 + m); y++) near.fill(1, y * bw + Math.max(0, x0 - m), y * bw + Math.min(bw, x1 + m + 1));
    }
    const /** @type {number[]} */ list = []; for (let k = 0; k < bw * bh; k++) if (near[k] && IN[k] === 1 && !fixed[k]) list.push(k);
    for (let it = 0; it < 90; it++) for (const k of list) V[k] += 1.6 * ((V[k - 1] + V[k + 1] + V[k - bw] + V[k + bw]) / 4 - V[k]);
    return V;
  }

  /** a pool: outward from where it is fed, slower as it spreads */
  function fill(/** @type {any} */ r, /** @type {number} */ q, /** @type {Uint8Array} */ M) {
    const fed = lines.findIndex((L) => !!L && holds(q, L.x[L.n - 1], L.y[L.n - 1])), K = fed >= 0 ? lines[fed] : null, tall = 1 / clamp(r.squash, 0.05, 1);
    let sx = 0, sy = 0, m = 0, y0 = H, y1 = 0;
    for (let i = 0; i < W * H; i++) if (M[i]) { const y = (i / W) | 0; sx += i % W; sy += y; m++; y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (!m) return;
    const fx = r.from ? r.from[0] - ox : K ? K.x[K.n - 1] : sx / m, fy = r.from ? r.from[1] - oy : K ? K.y[K.n - 1] : sy / m, s0 = r.s0 ?? (K ? S1[fed] : 0), phase = s0 % 9973;
    // px to the rim, a row counted as deep as it is on the ground: two sweeps
    const D = new Float32Array(W * H), dg = Math.hypot(1, tall), at = (/** @type {number} */ x, /** @type {number} */ y) => (x < 0 || y < 0 || x >= W || y >= H ? 1e6 : D[y * W + x]);
    let deep = 0;
    for (let i = 0; i < W * H; i++) D[i] = M[i] ? 1e6 : 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (M[y * W + x]) D[y * W + x] = Math.min(at(x - 1, y) + 1, at(x, y - 1) + tall, at(x - 1, y - 1) + dg, at(x + 1, y - 1) + dg);
    for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) if (M[y * W + x]) { const v = Math.min(D[y * W + x], at(x + 1, y) + 1, at(x, y + 1) + tall, at(x + 1, y + 1) + dg, at(x - 1, y + 1) + dg); D[y * W + x] = v; if (v < 1e6 && v > deep) deep = v; }
    const reach = r.reach || Math.max(1, deep * 0.8), spread = Math.max(8, reach * 2.5), one = () => 1, rows = y1 - y0 + 1, slant = smooth(clamp((r.squash - 0.5) / 0.4, 0, 1));
    S0[q] = S1[q] = s0; ROWS[q] = rows * 2;
    for (let i = 0; i < W * H; i++) {
      if (!M[i]) continue;
      if (taken(i)) { if (!r.part) mouth[i] = 1; continue; }
      const x = i % W, y = (i / W) | 0, dx = x + 0.5 - fx, dy = y + 0.5 - fy, rho = Math.hypot(dx, dy * tall), l = Math.hypot(dx, dy) || 1, e = Math.min(1, D[i] / reach), pace = 1 / (1 + rho / spread), u = rho + (rho * rho) / (2 * spread) + phase;
      add(i, q, s0 + rho, e, reach, 1 - e, (dx / l) * pace, (dy / l) * pace, y - y0 + (dx < 0 ? rows : 0), u, clamp((2 * (y - y0)) / rows - 1, -1, 1) * (1 - e));
      if (s0 + rho > S1[q]) S1[q] = s0 + rho;
      // lanes are rows, to the left and to the right, one into the other over the place where it is fed; seen from above they run up and down too
      const up = slant * (dy * dy) / (l * l), right = smooth(clamp((dx + 6 * (valueNoise(y / 2, 3.5, seed) - 0.5)) / (1.4 * r.len + 0.3 * rho) + 0.5, 0, 1));
      for (const [side, a, w] of [[1, y, (1 - up) * right], [2, y, (1 - up) * (1 - right)], [3, x, up * (dy < 0 ? 1 : 0)], [4, x, up * (dy < 0 ? 0 : 1)]]) if (w > 0.03) tap(q, side, a / r.lane, w, () => u, one);
    }
  }
  runs.forEach((r, q) => { const L = lines[q], M = masks[q]; if (L) lay(r, q, L); else if (M) fill(r, q, M); });
  E.tap.push(tapL.length);

  // ---- what of it does not change with the time ---------------------------------------------------------------------------------
  // (the px that only have streaks come first: most of them, and the quickest)
  const /** @type {number[]} */ list = [], /** @type {number[]} */ rest = []; let kx0 = W, ky0 = H, kx1 = 0, ky1 = 0;
  for (let i = 0; i < W * H; i++) {
    if (first[i] < 0) continue;
    const x = i % W, y = (i / W) | 0, r = runs[E.q[first[i]]];
    (second[i] < 0 && !r.flow && !r.heat && !r.plates && r.rim === null ? list : rest).push(i); kx0 = Math.min(kx0, x); kx1 = Math.max(kx1, x + 1); ky0 = Math.min(ky0, y); ky1 = Math.max(ky1, y + 1);
  }
  const plain = list.length, n = plain + rest.length, I = Int32Array.from(list.concat(rest)), KW = Math.max(1, kx1 - kx0), KH = Math.max(1, ky1 - ky0), KOF = new Int32Array(KW * KH).fill(-1);
  const BASE = new Float32Array(n), MORE = new Float32Array(n), WA = new Float32Array(n), WB = new Float32Array(n), RIM = new Float32Array(n), EDGE = new Uint8Array(n), RA = new Int16Array(n), RB = new Int16Array(n), SA = new Float32Array(n), SB = new Float32Array(n), EA = new Float32Array(n), EB = new Float32Array(n);
  const THIN = new Float32Array(n), VX = new Float32Array(n), VY = new Float32Array(n), NB = new Int32Array(n * 4), PROW = new Int16Array(n).fill(-1), PU = new Int32Array(n), NEAR = new Float32Array(n), NX = new Uint8Array(n).fill(128), NY = new Uint8Array(n).fill(128);
  const TS = new Int32Array(n + 1), TM = new Int32Array(n), /** @type {number[]} */ tl = [], /** @type {number[]} */ tu = [], /** @type {number[]} */ tw = [];
  for (let k = 0; k < n; k++) KOF[(((I[k] / W) | 0) - ky0) * KW + (I[k] % W) - kx0] = k;
  const kOf = (/** @type {number} */ x, /** @type {number} */ y) => (x < kx0 || y < ky0 || x >= kx1 || y >= ky1 ? -1 : KOF[(y - ky0) * KW + x - kx0]);
  const bank = (/** @type {number} */ x, /** @type {number} */ y) => x >= 0 && y >= 0 && x < W && y < H && kOf(x, y) < 0 && mouth[y * W + x] === 0;
  const inside = (/** @type {number} */ x, /** @type {number} */ y) => { const k = kOf(x, y); return k < 0 ? (bank(x, y) ? 0 : 1) : E.e[first[I[k]]]; };
  const toneOf = (/** @type {number} */ f) => between(runs[E.q[f]].tone, 0.5 + E.n[f] / 2) + runs[E.q[f]].lean * E.low[f];
  /** 0 at the rim .. 1 on the line the liquid sinks to when less of it runs */
  const depthOf = (/** @type {number} */ f) => { const r = runs[E.q[f]], d = r.deep, m = E.n[f]; return r.pool || !d ? E.e[f] : m < d ? (m + 1) / (d + 1) : (1 - m) / (1 - d + 1e-6); };
  for (let k = 0; k < n; k++) {
    const i = I[k], x = i % W, y = (i / W) | 0, a = first[i], b = second[i], r = runs[E.q[a]], wa = E.e[a] ** 2 + 1e-5, wb = b >= 0 ? E.e[b] ** 2 + 1e-5 : 0;
    RA[k] = E.q[a]; SA[k] = E.d[a]; EA[k] = depthOf(a); THIN[k] = 1 / Math.max(1, E.h[a]); WA[k] = wa; WB[k] = wb; VX[k] = E.vx[a] * r.speed; VY[k] = E.vy[a] * r.speed;
    RB[k] = -1; if (b >= 0) { RB[k] = E.q[b]; SB[k] = E.d[b]; EB[k] = depthOf(b); }
    const still = 2 * (valueNoise((x + ox) / S.len(9), (y + oy) / S.len(4), seed + 71) - 0.5);
    BASE[k] = toneOf(a) + r.grain * still; if (b >= 0) MORE[k] = toneOf(b) + runs[E.q[b]].grain * still;
    const up = bank(x, y - 1), dn = bank(x, y + 1), side = r.pool ? (dn && !up ? 1 : 0) : E.n[a] < 0 ? 0 : 1;
    if (up || dn || bank(x - 1, y) || bank(x + 1, y)) EDGE[k] = 1;
    RIM[k] = r.rim === null ? NaN : typeof r.rim === 'number' ? r.rim : r.rim[side];
    NB[k * 4] = kOf(x - 1, y); NB[k * 4 + 1] = kOf(x + 1, y); NB[k * 4 + 2] = kOf(x, y - 1); NB[k * 4 + 3] = kOf(x, y + 1);
    if (r.plates && wa > 4 * wb) {
      PROW[k] = E.row[a]; PU[k] = Math.round(E.u[a]);
      // px to the nearest bank, as far as it matters to them
      const far = Math.ceil(r.plates.bank ?? S.len(3)) + 2; let d2 = (far + 1) ** 2;
      for (let v = -far; v <= far; v++) for (let u = -far; u <= far; u++) if (u * u + v * v < d2 && bank(x + u, y + v)) d2 = u * u + v * v;
      NEAR[k] = Math.sqrt(d2) - 0.5;
    }
    if (r.round) {                                             // tilted away from the middle, more the nearer the bank
      const gx = inside(x - 1, y) - inside(x + 1, y), gy = inside(x, y - 1) - inside(x, y + 1), l = Math.hypot(gx, gy), v = l > 1e-4 ? (r.round * 0.85 * (1 - E.e[a]) ** 1.4) / l : 0;
      NX[k] = Math.round(128 + 127 * gx * v); NY[k] = Math.round(128 + 127 * gy * v);
    }
    TS[k] = tl.length;
    for (const f of b >= 0 ? [a, b] : [a]) {
      let q2 = 0;
      for (let j = E.tap[f]; j < E.tap[f + 1]; j++) q2 += tapW[j] * tapW[j];
      const g = runs[E.q[f]].amp / Math.sqrt(q2 || 1);        // (lanes that mix keep the strength of one)
      for (let j = E.tap[f]; j < E.tap[f + 1]; j++) { tl.push(tapL[j]); tu.push(Math.round(tapU[j])); tw.push(tapW[j] * g); }
      if (f === a) TM[k] = tl.length;
    }
  }
  TS[n] = tl.length;
  const TL = Uint16Array.from(tl), TR = Int32Array.from(tu), TU = new Int32Array(tl.length), TW = Float32Array.from(tw);

  // ---- the lanes: a row of tones each, that comes round once in the loop; and the plates, a map of when each px of them is there ------
  const nl = lanes.length, OF = new Int32Array(nl), LN = new Int32Array(nl), PS = new Float64Array(nl), SH = new Int32Array(nl), nr = runs.length;
  let P = new Float32Array(0), steps = 0, loopT = -1, HZ = hz0, at = -1;
  /** ticks its steps lie behind the beat, so that several streams do not all repaint on the same tick */
  const LATE = (seed % Math.round(60 / stepRate(hz0))) / 60;
  /** px a step for px/s: whole, or one px every so many steps @param {number} v */
  const stride = (v) => { const p = Math.abs(v) / HZ; return p <= 0 ? 0 : p >= 1 ? Math.round(p) : 1 / Math.round(1 / p); };
  /** px after which what goes p px a step comes round */
  const roundOf = (/** @type {number} */ p) => (steps && p > 0 ? Math.max(2, Math.round(p * steps)) : ROUND);
  const PL = runs.map((r) => (r.plates ? { size: [S.len(9), S.len(3)], share: 0.35, speed: 0.5, colors: null, melt: 0.3, bank: S.len(3), gap: 0.8, ...r.plates } : null));
  const pMap = /** @type {(Uint8Array | null)[]} */ (runs.map(() => null)), pLit = /** @type {(Uint8Array | null)[]} */ (runs.map(() => null)), pLn = new Int32Array(nr), pStep = new Float64Array(nr), pSh = new Int32Array(nr);
  /** what heat (steps, from -4 to 12) leaves of the plates of a run: every step takes `melt` of those still there */
  const MELT = PL.map((K) => (K ? Float32Array.from({ length: 257 }, (_, i) => Math.min(1e3, Math.max(0, 1 - K.melt) ** (i / 16 - 4))) : null));
  function weave(/** @type {number} */ T) {
    loopT = T; HZ = stepRate(hz0, T); steps = T > 0 ? Math.max(1, Math.round(T * HZ)) : 0; at = -1;
    let size = 0;
    for (let l = 0; l < nl; l++) { const r = runs[lanes[l].q]; PS[l] = stride(r.speed * lanes[l].k); LN[l] = roundOf(PS[l]); OF[l] = size; size += LN[l]; }
    P = new Float32Array(size);
    for (let l = 0; l < nl; l++) {
      const { q, id } = lanes[l], r = runs[q], s = seed + q * 131 + id * 7, ln = LN[l], m = Math.max(2, Math.round(ln / (r.len * (1 + (1 - r.even) * (0.7 * hash2(id, q, seed + 2) - 0.25))))), from = (1 - r.even) * hash2(id, q, seed + 3) * ln;
      const cell = (/** @type {number} */ i, /** @type {number} */ g) => { const h = hash2(i, g, s); return g ? h : h + ((i & 1 ? 0.92 : 0.08) - h) * r.even; };
      for (let u = 0; u < ln; u++) {
        let v = 0;
        for (let g = 0; g < 2; g++) { const M = g ? 2 * m : r.even > 0 ? m + (m & 1) : m, c = ((u + from) / ln) * M, i = Math.floor(c), f = smooth(c - i), a = cell(i % M, g), b = cell((i + 1) % M, g); v += (g ? 0.3 * (1 - r.even) : 0.7 + 0.3 * r.even) * (a + (b - a) * f); }
        P[OF[l] + u] = (v - 0.5) * (2.6 - r.even);
      }
    }
    for (let j = 0; j < TL.length; j++) { const ln = LN[TL[j]]; TU[j] = ((TR[j] % ln) + ln) % ln; }
    for (let q = 0; q < nr; q++) if (PL[q]) raft(q, PL[q]);
    strew();
  }
  /** cells of unlike size and shape; a px of one is there when the share of plates is over its byte: its middle first, its border last */
  function raft(/** @type {number} */ q, /** @type {any} */ K) {
    const r = runs[q], rows = ROWS[q], s = seed + q * 57 + 5; pStep[q] = stride(r.speed * K.speed);
    const ln = pLn[q] = roundOf(pStep[q]), mu = Math.max(1, Math.round(ln / (K.size[0] * 1.15))), du = ln / mu, dc = Math.max(1, K.size[1] * 1.15), map = pMap[q] = new Uint8Array(rows * ln).fill(255), lit = pLit[q] = new Uint8Array(rows * ln);
    for (let row = 0; row < rows; row++) for (let u = 0; u < ln; u++) {
      const c = row, cu = Math.floor(u / du), cc = Math.floor(c / dc); let f1 = 9, f2 = 9, id = 0, up = 0;
      for (let j = cc - 1; j <= cc + 1; j++) for (let i = cu - 1; i <= cu + 1; i++) {
        const w = ((i % mu) + mu) % mu, au = (i + 0.2 + 0.6 * hash2(w, j, s)) * du - u - 0.5, ac = (j + hash2(w, j, s + 1)) * dc - c - 0.5, d = Math.hypot(au / du, ac / dc);
        if (d < f1) { f2 = f1; f1 = d; id = hash2(w, j, s + 2); up = ac; } else if (d < f2) f2 = d;
      }
      const edge = (f2 - f1) * dc;                             // px to the next cell, about
      map[row * ln + u] = edge < K.gap ? 255 : Math.min(254, Math.round(255 * (id * 0.8 + 0.2 * Math.min(1, f1 * 1.6))));
      lit[row * ln + u] = up > dc * 0.18 ? 1 : 0;
    }
  }

  // ---- how much runs and how hot it is, looked up every few px of a run -----------------------------------------------------------
  const table = (/** @type {number} */ q) => new Float32Array(Math.ceil((S1[q] - S0[q]) / LOOK) + 3);
  const flows = runs.map((r, q) => (r.flow ? table(q) : null)), heats = runs.map((r, q) => (r.heat ? table(q) : null));
  const read = (/** @type {Float32Array} */ t, /** @type {number} */ d) => { const a = d > 0 ? d / LOOK : 0, i = a | 0; return i + 1 >= t.length ? t[t.length - 1] : t[i] + (t[i + 1] - t[i]) * (a - i); };

  // ---- its bed, and what the liquid's px have but the tone --------------------------------------------------------------------------
  const glows = g$.emis, mat = q.mat !== undefined ? materialId(q.mat) : glows ? materialId({ receive: 0.2 }) : 0;
  const bedA = new Uint8Array(n * 4), bedU = new Uint8Array(n * 4), bedM = new Uint8Array(n * 2), had = layer.mat ?? null, OCC = new Uint8Array(n), CUR = new Uint8Array(n).fill(NEW), LAST = new Uint8Array(n).fill(NEW);
  if (mat && !had) { if (layer.needMat) layer.needMat(); else layer.mat = new Uint8Array(W * H * 2); }
  const TX = Math.ceil(W / TILE), tiles = TX * Math.ceil(H / TILE), TI = new Uint32Array(n), dirty = new Uint8Array(tiles), box = new Int32Array(tiles * 4), zBare = zb || zToByte(q.plane ? layer.z ?? DEPTH.Z.WALL : DEPTH.Z.WALL);
  for (let i = 0; i < tiles; i++) { box[i * 4] = box[i * 4 + 1] = 1e9; box[i * 4 + 2] = box[i * 4 + 3] = -1; }
  for (let k = 0; k < n; k++) {
    const i = I[k], x = i % W, y = (i / W) | 0, t = ((y / TILE) | 0) * TX + ((x / TILE) | 0), b = t * 4;
    for (let c = 0; c < 4; c++) { bedA[k * 4 + c] = A[i * 4 + c]; bedU[k * 4 + c] = U[i * 4 + c]; }
    if (had) { bedM[k * 2] = had[i * 2]; bedM[k * 2 + 1] = had[i * 2 + 1]; }
    TI[k] = t; OCC[k] = glows ? 1 : A[i * 4 + 3];
    box[b] = Math.min(box[b], x); box[b + 1] = Math.min(box[b + 1], y); box[b + 2] = Math.max(box[b + 2], x); box[b + 3] = Math.max(box[b + 3], y);
  }
  // every tone it can have: the ramp, then the colours of plates and specks
  const inks = colors.slice(), glow = colors.map((_, i) => (glows ? glows[0] + ((glows[1] - glows[0]) * i) / Math.max(1, top) : 0));
  const ink = (/** @type {number[] | null | undefined} */ list, /** @type {number} */ e) => { const i = inks.length; for (const c of list ?? []) { inks.push(c); glow.push(e); } return i; };
  const pInk = PL.map((K) => (K && K.colors ? ink(K.colors, K.emis ?? 0) : Math.round(top / 7))), pEdge = PL.map((K, q) => (K && K.colors ? pInk[q] + Math.min(1, K.colors.length - 1) : Math.max(pInk[q] + 1, Math.round((2 * top) / 7))));
  const FL = runs.map((r, q) => (r.flecks && lines[q] ? { per: 4, size: [1, 3], spread: 0.8, emis: glows ? glows[1] : 0, ...r.flecks } : null)), fInk = FL.map((K) => (K ? ink(K.colors, K.emis) : 0));
  if (inks.length >= NEW) throw new Error(`bed: ${inks.length} colours, at most ${NEW - 1} with those of plates and flecks`);
  const CR = Uint8Array.from(inks, (c) => (c >> 16) & 255), CG = Uint8Array.from(inks, (c) => (c >> 8) & 255), CB = Uint8Array.from(inks, (c) => c & 255), EM = Uint8Array.from(glow, (e) => clamp(Math.round(e), 0, 255));
  /** the sample of a path at each px as the streaks count */
  const sampleAt = lines.map((L, q) => { if (!L || !FL[q]) return null; const m = Math.ceil(L.s[L.n - 1]) + 1, a = new Int32Array(m); for (let u = 0, i = 0; u < m; u++) { while (i + 1 < L.n && L.s[i] < u) i++; a[u] = i; } return a; });
  /** five bands of specks across a run, each at the pace of the lanes there: px a step, px to the next round, and rows of [px down, across, size, tone] */
  const bands = /** @type {{ q: number, p: number, ln: number, rows: Float32Array }[]} */ ([]);
  function strew() {
    bands.length = 0;
    for (let q = 0; q < nr; q++) for (let b = 0; b < 5 && FL[q]; b++) {
      const K = /** @type {any} */ (FL[q]), r = runs[q], s = seed + q * 211 + 17, a = ((b + 0.5) / 5) * 2 - 1, p = stride(r.speed * (1 - (1 - r.slow) * a * a)), ln = roundOf(p), m = Math.round((K.per * ln) / 500 + hash2(b, 3, s) * 0.99), rows = new Float32Array(m * 4);
      for (let i = 0; i < m; i++) { rows[i * 4] = Math.floor(hash2(i, b + 27, s) * ln); rows[i * 4 + 1] = (a + (hash2(i, b, s) - 0.5) * 0.4) * K.spread; rows[i * 4 + 2] = Math.round(K.size[0] + (K.size[1] - K.size[0]) * hash2(i, b + 9, s)); rows[i * 4 + 3] = fInk[q] + Math.floor(hash2(i, b + 18, s) * K.colors.length); }
      bands.push({ q, p, ln, rows });
    }
  }
  function specks(/** @type {number} */ step) {
    for (let b = 0; b < bands.length; b++) {
      const B = bands[b], q = B.q, R4 = B.rows, L = /** @type {any} */ (lines[q]), of = /** @type {Int32Array} */ (sampleAt[q]), X = L.x, Y = L.y, UX = L.ux, UY = L.uy, HW = L.h, m = of.length, sh = Math.floor(step * B.p + 1e-6) % B.ln;
      for (let i = 0; i < R4.length; i += 4) for (let u = R4[i] + sh - B.ln; u < m + R4[i + 2]; u += B.ln) for (let v = u; v > u - R4[i + 2]; v--) {
        if (v < 0 || v >= m) continue;
        const g = of[v], c = R4[i + 1] * HW[g], x = Math.floor(X[g] - UY[g] * c), y = Math.floor(Y[g] + UX[g] * c);
        if (x < kx0 || y < ky0 || x >= kx1 || y >= ky1) continue;
        const k = KOF[(y - ky0) * KW + x - kx0];
        if (k >= 0 && CUR[k] !== DRY && RA[k] === q) CUR[k] = R4[i + 3];
      }
    }
  }

  const stat = new Float32Array(2);
  let solids = false, any = false;
  /** the scene's second, the loop, the second of the step on show (in a typed array: a float handed to a function is a heap number) */
  const NOW = new Float64Array(3);
  function paint(/** @type {number} */ step) {
    const t = NOW[2] = step / HZ;
    for (let l = 0; l < nl; l++) SH[l] = Math.floor(step * PS[l] + 1e-6) % LN[l];
    for (let q = 0; q < nr; q++) {
      const f = flows[q], h = heats[q], r = runs[q], s0 = S0[q];
      if (f) for (let i = 0; i < f.length; i++) f[i] = r.flow(s0 + i * LOOK, t);
      if (h) for (let i = 0; i < h.length; i++) h[i] = r.heat(s0 + i * LOOK, t);
      if (PL[q]) pSh[q] = Math.floor(step * pStep[q] + 1e-6) % pLn[q];
    }
    for (let k = 0; k < plain; k++) {
      let v = BASE[k];
      for (let e = TS[k], z = TS[k + 1]; e < z; e++) { const l = TL[e]; let u = TU[e] - SH[l]; if (u < 0) u += LN[l]; v += TW[e] * P[OF[l] + u]; }
      CUR[k] = v <= 0 ? 0 : v >= top ? top : (v + 0.5) | 0;
    }
    for (let k = plain; k < n; k++) {
      const ra = RA[k], rb = RB[k], da = SA[k] - S0[ra], fa = flows[ra], ha = heats[ra];
      let wet = 9, wa = 1, wb = 0, hot = 0, b = BASE[k], v = 0;
      if (fa !== null) { wa = read(fa, da); if (wa < 1) wet = EA[k] + wa - 1; }
      if (rb >= 0) {                                           // two runs: each counts by how far inside it the px lies, and how much of it runs
        const fb = flows[rb], db = SB[k] - S0[rb], hb = heats[rb];
        wb = fb !== null ? read(fb, db) : 1;
        const w = wb < 1 ? EB[k] + wb - 1 : 9, x = wa * WA[k], y = wb * WB[k], all = x + y;
        if (w > wet) wet = w;
        if (wet <= 0 || !(all > 0)) { CUR[k] = DRY; continue; }
        wa = x / all; wb = y / all; b = b * wa + MORE[k] * wb;
        if (hb !== null) hot = read(hb, db) * wb;
      } else if (wet <= 0) { CUR[k] = DRY; continue; }
      if (ha !== null) hot += read(ha, da) * (rb >= 0 ? wa : 1);
      const rim = RIM[k] === RIM[k] && (EDGE[k] === 1 || wet < THIN[k]);
      if (PROW[k] >= 0 && !rim) {
        const K = /** @type {any} */ (PL[ra]), ln = pLn[ra], u = (((PU[k] - pSh[ra]) % ln) + ln) % ln, i = PROW[k] * ln + u, full = rb >= 0 || fa === null ? 1 : wa, e = hot - 2 * (1 - full);
        // (they keep off the bank, or what of them lies there would be a dotted line along it; a narrow run has less room for that)
        const off = Math.min(NEAR[k], wet / THIN[k]) - Math.min(K.bank, 0.45 / THIN[k]) + 1, room = off >= 2 || K.bank <= 0 ? 1 : off <= 0 ? 0 : off / 2;
        if (/** @type {Uint8Array} */ (pMap[ra])[i] < 255 * K.share * room * (e === 0 ? 1 : /** @type {Float32Array} */ (MELT[ra])[e <= -4 ? 0 : e >= 12 ? 256 : ((e + 4) * 16) | 0])) { CUR[k] = /** @type {Uint8Array} */ (pLit[ra])[i] ? pEdge[ra] : pInk[ra]; continue; }
      }
      const m = TM[k], z = TS[k + 1];
      for (let e = TS[k]; e < m; e++) { const l = TL[e]; let u = TU[e] - SH[l]; if (u < 0) u += LN[l]; v += TW[e] * P[OF[l] + u]; }
      if (rb >= 0) { let v2 = 0; for (let e = m; e < z; e++) { const l = TL[e]; let u = TU[e] - SH[l]; if (u < 0) u += LN[l]; v2 += TW[e] * P[OF[l] + u]; } v = (v * wa + v2 * wb) / Math.sqrt(wa * wa + wb * wb); }
      if (rim) { b = RIM[k]; v *= 0.5; }
      v += b + hot;
      CUR[k] = v <= 0 ? 0 : v >= top ? top : (v + 0.5) | 0;
    }
    // no px alone: one lighter or darker than all round it takes the tone of the nearest to it
    for (let k = 0; k < n; k++) {
      const c = CUR[k];
      if (c === DRY) continue;
      let lo = 999, hi = -1;
      for (let e = k * 4; e < k * 4 + 4; e++) { const j = NB[e], v = j >= 0 ? CUR[j] : DRY; if (v === DRY) continue; if (v < lo) lo = v; if (v > hi) hi = v; }
      if (hi >= 0 && c > hi) CUR[k] = hi; else if (hi >= 0 && c < lo) CUR[k] = lo;
    }
    specks(step);
    show();
  }
  /** the px that changed, into the layer */
  function show() {
    const M = layer.mat ?? null;
    let changed = 0;
    for (let k = 0; k < n; k++) {
      const c = CUR[k], was = LAST[k];
      if (c === was) continue;
      const i = I[k], j = i * 4;
      LAST[k] = c; dirty[TI[k]] = 1; changed++;
      if (c === DRY) {
        if (was === NEW) continue;
        if (((A[j + 3] | bedA[k * 4 + 3]) & 128) !== 0 && (A[j + 3] !== bedA[k * 4 + 3] || U[j] !== bedU[k * 4])) solids = true;
        for (let e = 0; e < 4; e++) { A[j + e] = bedA[k * 4 + e]; U[j + e] = bedU[k * 4 + e]; }
        if (M !== null) { M[i * 2] = bedM[k * 2]; M[i * 2 + 1] = bedM[k * 2 + 1]; }
        continue;
      }
      if (was >= NEW) {
        const z = zb || bedU[k * 4] || zBare;
        if (((A[j + 3] | OCC[k]) & 128) !== 0 && (A[j + 3] !== OCC[k] || U[j] !== z)) solids = true;
        A[j + 3] = OCC[k]; U[j] = z; U[j + 2] = NX[k]; U[j + 3] = NY[k];
        if (M !== null) { M[i * 2] = mat; M[i * 2 + 1] = 0; }
      }
      A[j] = CR[c]; A[j + 1] = CG[c]; A[j + 2] = CB[c]; U[j + 1] = EM[c];
    }
    stat[0] = changed; if (changed > 0) any = true;
  }

  // ---- to the GPU: the tiles that changed, side by side ones in one rectangle ------------------------------------------------------
  const RC = new Int32Array(tiles * 4);
  const join = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ to) => { const x0 = Math.min(RC[a], RC[b]), y0 = Math.min(RC[a + 1], RC[b + 1]), x1 = Math.max(RC[a + 2], RC[b + 2]), y1 = Math.max(RC[a + 3], RC[b + 3]); RC[to] = x0; RC[to + 1] = y0; RC[to + 2] = x1; RC[to + 3] = y1; };
  function upload(/** @type {any} */ r) {
    let m = 0;
    for (let ty = 0, t = 0; t < tiles; ty++) for (let tx = 0, run = false; tx < TX; tx++, t++) {
      if (dirty[t] === 0) { run = false; continue; }
      dirty[t] = 0;
      for (let c = 0; c < 4; c++) RC[m * 4 + c] = box[t * 4 + c];
      if (run) join(m * 4 - 4, m * 4, m * 4 - 4); else m++;
      run = true;
    }
    for (; m > RECTS; m = (m + 1) >> 1) for (let i = 0; i * 2 < m; i++) join(i * 8, Math.min(i * 8 + 4, m * 4 - 4), i * 4);
    for (let i = 0; i < m * 4; i += 4) r.updateLayerRect(name, RC[i], RC[i + 1], RC[i + 2] - RC[i] + 1, RC[i + 3] - RC[i + 1] + 1, solids);
    any = solids = false;
  }

  // ---- its light: small steady lamps along it, that feed the global light and take no place in the budget -----------------------------
  const G = g$.lamps === false || !glows ? null : { power: 5, radius: S.len(23), every: S.len(24), max: 16, color: colors[Math.round(top * 0.6)], ...g$.lamps };
  const spots = /** @type {number[]} */ ([]);                  // x, y, run, px down the line, how wide it is there
  if (G) {
    const /** @type {number[]} */ all = [];
    runs.forEach((_, q) => {
      const L = lines[q], M = masks[q];
      if (L) for (let i = Math.round(G.every / 2); i < L.n; i += Math.max(1, Math.round((G.every * L.n) / Math.max(1, L.d[L.n - 1])))) all.push(L.x[i], L.y[i], q, L.d[i], Math.min(1.5, L.h[i] / S.len(5)));
      if (M) for (let y = ky0 + (S.px(6) >> 1); y < ky1; y += Math.round(G.every * 0.6)) for (let x = kx0 + (((y - ky0) & 1) * G.every) / 2; x < kx1; x += G.every) { const k = kOf(Math.floor(x), y); if (k >= 0 && RA[k] === q) all.push(x, y, q, SA[k] - S0[q], 1); }
    });
    const m = all.length / 5, keep = Math.min(m, G.max);
    for (let i = 0; i < keep; i++) { const a = Math.floor(((i + 0.5) * m) / keep) * 5; for (let c = 0; c < 5; c++) spots.push(all[a + c]); }
    G.power *= Math.min(3, m / Math.max(1, keep));
  }
  const strong = new Float32Array(spots.length / 5);
  const LAMP = { x: 0, y: 0, color: hexToLinear(G ? G.color : 0), intensity: 0, radius: G ? G.radius : 0, kind: 'plain', gi: 1, name: 'bed' };
  /** 0..1: how much runs d px down run q now @param {number} q @param {number} d */
  const level = (q, d) => { const f = flows[q]; return f ? clamp(read(f, d), 0, 1) : 1; };

  /** the step of NOW, if it is another than the one on show */
  function turn() {
    const t = NOW[0], T = NOW[1];
    if (T !== loopT) weave(T);
    const u = T > 0 ? t - Math.floor(t / T) * T : t, k = T > 0 ? ((Math.floor(((u - LATE) / T) * steps + 1e-6) % steps) + steps) % steps : Math.max(0, Math.floor((t - LATE) * HZ + 1e-6));
    if (k === at) { stat[0] = 0; return; }
    at = k; paint(k);
    for (let i = 0, j = 0; i < strong.length; i++, j += 5) { const q = spots[j + 2], h = heats[q]; strong[i] = Math.round(level(q, spots[j + 3]) * spots[j + 4] * (h ? clamp(1 + read(h, spots[j + 3]) * 0.25, 0, 2) : 1) * 8) / 8; }
    if (to) to.flow(Math.round(level(nr - 1, S1[nr - 1] - S0[nr - 1] - 1) * 8) / 8);
  }

  const TO = createTouches();
  /** @type {any} */
  const kit = {
    kind: 'bed', bounds: new Float32Array([kx0 + ox, ky0 + oy, KW, KH]), count: n, reactive: false, stat, runs: nr, lit: false,
    /** px a run is long @param {number} [q] */
    length: (q = 0) => S1[q] - S0[q],
    /** Show it at second t (the manager does it by update). @param {number} t @param {number} [T] the loop, s */
    time(t, T = Math.max(0, loopT)) { NOW[0] = t; NOW[1] = T; turn(); },
    /** @param {number} _dt @param {LiveCtx} ctx */
    update(_dt, ctx) { NOW[0] = ctx.v[CT]; NOW[1] = Math.max(0, ctx.v[CLOOP]); TO.clear(); turn(); },
    /** @param {any} r */
    sync(r) { R = r; if (any) upload(r); },
    /** @param {any} r */
    lights(r) {
      if (!G || (kit.plane && kit.plane.behind)) return 0;
      let m = 0;
      for (let i = 0; i < strong.length; i++) if (strong[i] > 0) { LAMP.x = Math.round(spots[i * 5]) + ox; LAMP.y = Math.round(spots[i * 5 + 1]) + oy; LAMP.intensity = G.power * strong[i]; r.addLight(LAMP); m++; }
      return m;
    },
    /** The liquid's own speed at (x, y), px/s → out [vx, vy]; 0 beside it. @param {number} x @param {number} y @param {any} out */
    vel(x, y, out) { const k = kOf(Math.floor(x) - ox, Math.floor(y) - oy), on = k >= 0 && LAST[k] !== DRY; out[0] = on ? VX[k] : 0; out[1] = on ? VY[k] : 0; },
    /** What rests in it goes with it, it is not carried to and fro. @param {number} _x @param {number} _y @param {any} out */
    at(_x, _y, out) { out[0] = 0; out[1] = 0; },
    /** Is the px liquid now? @param {number} x @param {number} y */
    solidAt(x, y) { const k = kOf(Math.floor(x) - ox, Math.floor(y) - oy); return k >= 0 && LAST[k] !== DRY; },
    /** the first row at or below y where it runs now; Infinity: none @param {number} x @param {number} [y] */
    surfaceY(x, y = ky0 + oy) { for (let v = Math.max(ky0 + oy, Math.floor(y)); v < ky1 + oy; v++) if (kit.solidAt(x, v)) return Math.max(y, v); return Infinity; },
    /** Something falls into it: it leaves no mark, it is only told on. @param {number} x @param {number} y @param {number} v px/s @param {number} [w] px */
    touch(x, y, v, w = 1) { if (!kit.solidAt(x, y)) return false; TO.add(x, y, v, w); return true; },
    /** The place s px down a path, across it from -1 (left bank) to 1: out = [x, y, dir x, dir y]. @param {number} s @param {number} across @param {any} out @param {number} [q] run @returns {boolean} false: past its ends */
    along(s, across, out, q = 0) {
      const L = lines[q]; if (!L) return false;
      let a = 0, b = L.n - 1; while (b - a > 1) { const m = (a + b) >> 1; if (L.d[m] <= s) a = m; else b = m; }
      const c = across * L.h[a]; out[0] = L.x[a] - L.uy[a] * c + ox; out[1] = L.y[a] + L.ux[a] * c + oy; out[2] = L.ux[a]; out[3] = L.uy[a];
      return s >= 0 && s <= L.d[L.n - 1];
    },
    /** Where a path ends, for what takes over there: out = [x, y, dir x, dir y, width, level 0..1, deep, px/s]. @param {any} out @param {number} [q] run (the last) */
    end(out, q = nr - 1) { const L = lines[q]; if (!L) return out; const i = L.n - 1; out[0] = L.x[i] + ox; out[1] = L.y[i] + oy; out[2] = L.ux[i]; out[3] = L.uy[i]; out[4] = L.h[i] * 2; out[5] = level(q, L.d[i] - 1); out[6] = runs[q].deep; out[7] = runs[q].speed * L.pace[i]; return out; },
    /** Give the bed back; the kit is done with. */
    remove() { CUR.fill(DRY); show(); if (R && any) upload(R); },
    reset() { at = -1; TO.clear(); },
  };
  /** @type {any} */ let R = null;
  onPlane(kit, q.plane);
  kit.time(0, 0);
  return TO.on(kit);
}
