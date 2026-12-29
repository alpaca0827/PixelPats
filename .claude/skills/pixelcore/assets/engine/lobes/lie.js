// @ts-check
// lobes/lie — a way of lobes.js: IT LIES THERE AND TRAVELS. Mist that fills the hollows of a line, smoke under a roof, mist over all of the ground that thins with
// height, low cloud in a band. Its billows go with the scene's wind, its surface rises and falls a little, figures wade in it and part it.
//
//   life.add(createLobes({ moves: lie({ ground: collider, span: [0, worldW], seek: 40 }), look: veil(), colors: [MIST] }));                       // it fills hollows
//   life.add(createLobes({ moves: lie({ ground: top }), plane: createPlane({ layer: stack.planes[1] }), colors: [HAZE[3], HAZE[4], HAZE[5]] }));    // on a far ridge
//   life.add(createLobes({ moves: lie({ ground: collider, under: true, span: [0, worldW], seek: 200 }), look: veil(), colors: [SMOKE] }));          // under a roof
//   life.add(createLobes({ moves: lie({ ground: 'floor', low: 14, banks: [{ x: 160, y: 200, w: 240, h: 60 }] }), look: veil(), colors: [MIST] }));   // over a floor
//   life.add(createLobes({ moves: lie({ box: [0, 20, 700, 60], size: [44, 120, 0.16] }), row: WISPS, plane: far, colors: [LIGHT, BODY, SHADE] }));   // small clouds
//
// lie({ ... })   px of the plane it lives on; what is left out follows the frame. ONE of three:
// 1  A GROUND LINE, AND NO `low`: it finds the hollows, fills each up to a little under its lower rim and leaves the ridges between them clear.
//   ground   the row of the ground's top px per column: an array from span[0] (ridgeline's result), a function of x, or a collider with surfaceY
//   under    true: the line is a ceiling (its lowest px; -Infinity: open sky): it gathers in the domes and hangs from them; a collider needs solidAt
//   span     [first, one past the last] column (the array's; needed for a function or a collider) · seek 0   collider: the row the search starts from
//   depth    [6, 48] px: a shallower hollow stays clear, mist is never deeper than the second · width [16, 640] px of a hollow: a wider one counts as a plain
//   fill .75 share of a hollow's depth that fills; 2 px under the rim always stay clear
//   looks    veil: one soft volume a hollow, just behind the ground, which cuts it to its shape (the default on the play plane; it wants ground as thick as
//            the mist is deep) · solid: opaque px in flat tones up to the line, which move with their plane (the default behind it)
// 2  `low`: IT LIES OVER ALL OF THE GROUND, crests too, and thins with height: what stands in it is veiled at its foot and clear at its top. Look veil.
//   low 12   px over the ground at which a third of it is left; a tenth is left at 2.3 × low
//   ground   a line as above, or a floor seen from above: 'floor' (env.lights.floor: a px's depth is its height over it) · { z } a floor at that depth ·
//            { rows: [[row, z], [row, z]] } depth says the row a thing stands on: two such rows
//   banks    on a floor [{ x, y, w, h, k }]: ellipses, middle and size, k = share of its opacity (1); needed there. On a line [{ x, w, k }]: stretches,
//            shallower toward both ends (all of it)
// 3  `box` [x, y, w, h]: SMALL CLOUDS THAT DRIFT THROUGH A BAND and come in at the other end: make it wider than what its plane ever shows.
//   size     [least, most, share]: px wide, and how tall for that ([44, 120, .16]) · count one to 90 px · shear .5   the top rows go slower, the lower ones faster ·
//            looks: solid (when none is named), veil, or a drawing of yours
// ALL   cell [x, y] px of the billows ([44, 9], over all the ground [48, 12]) · drift px/s, + = right (4; clouds 3, each up to a third off it) · swell 1 px the
//       surface rises and falls, about every 9 s. Of every way: wind .15 the share of the wind added to the drift (clouds: none)
// TRAITS. A veil takes its billows from the edge (torn, strands: long and thin; round: hardly carved) and its light from the scene: inside and foot are refused.
//   What is opaque takes edge, inside and sun like any mass; without them a mist is flat steps by its thickness.
//
// HANDS OUT  1: hollows [{ x0, x1, level, floor, top }], alphas · 2: alphas (for veilTones) · covers(x, y).
// (medium/lie.js, what lies like snow, is another `lie`: a page with both imports one `as` something else.)
// LOOPS. The billows travel whole patterns, at the speed nearest `drift`; one too slow for that (under about three cells a loop) sways round a circle instead. Of
// the wind only the gusts count there. LIMITS. A line is read once: build it again when the terrain changes. findHollows(line) is exported.

import { takes } from '../core/options.js';
import { snapPeriod, stepRate } from '../core/period.js';
import { hash2 } from '../core/rng.js';
import { makeStyle } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';
import { createPlane, instSeed, onPlane, CT, CLOOP } from '../live/core.js';
import { ditherThreshold } from '../paint/dither.js';
import { createSoftFinish, createSoftLobes, evenOut, settleTones } from '../paint/soft-traits.js';
import { TAU, airOf, bare, clamp, noFront, noUse, runsOf, smooth, toRuns, toward, traitsOf } from './shared.js';
import { solid } from './solid.js';

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx @typedef {import('./shared.js').Common} Common
 * @typedef {{ x0: number, x1: number, level: number, floor: number }} Hollow   first and last column, rim row, deepest row
 * @typedef {{ x: number, w: number, y?: number, h?: number, k?: number }} Bank */

const OPTIONS = takes('lobes/lie', 'ground:floor under span seek fill low depth width banks cell drift swell box count shear size'), HOLLOWS = takes('findHollows', 'width depth');

/**
 * It lies there and travels: a way of createLobes (the header).
 * @param {{ ground?: any, under?: boolean, span?: ArrayLike<number>, seek?: number, fill?: number, low?: number, depth?: ArrayLike<number>, width?: ArrayLike<number>, banks?: ReadonlyArray<Bank>,
 *   cell?: ArrayLike<number>, drift?: number, swell?: number, box?: ArrayLike<number>, count?: number, shear?: number, size?: number | ArrayLike<number> }} o
 */
export const lie = (o) => ({ ...o, make });
/** the lengths of a row: of `size` the two widths, its third is a share */
make.lengths = ['low', 'depth', 'width', 'cell', 'drift', 'swell', 'size.0', 'size.1'];

/** @param {any} h @param {Common} q */
function make(h, q) {
  OPTIONS(h); noUse('lie', q, 'foot');
  if (h.box) return clouds(h, q);
  const g = h.ground;
  if (g === undefined || g === null) throw new Error('lie: needs ground (a line, or a floor) or box, the band small clouds drift in');
  noFront(q, 'what lies on a ground');
  return g === 'floor' || typeof g.z === 'number' || g.rows || h.low !== undefined ? over(h, q) : hollows(h, q);
}

/** seconds of one swell of a mist's surface, before a loop snaps it */
const SWELL_S = 9;
/** px a ceiling is looked for */
const LOOK = 256;

/** The lowest row of the ceiling over (x, y), looking up LOOK px, or down out of the rock when y lies in it; open: -Infinity
 *  @param {{ solidAt: (x: number, y: number) => boolean }} col @param {number} x @param {number} y */
function ceilingRow(col, x, y) {
  const inside = col.solidAt(x, y);
  for (let k = 1; k <= LOOK; k++) {
    if (inside) { if (!col.solidAt(x, y + k)) return y + k - 1; } else if (col.solidAt(x, y - k)) return y - k;
  }
  return inside ? y + LOOK : -Infinity;
}

/**
 * A ground line as one row per column (y down), from an array, a function of x or a collider. No ground in reach: Infinity.
 * @param {any} src @param {number | undefined} from0 first column @param {number | undefined} to0 one past the last (the array's length)
 * @param {number} from collider: the row the search starts from @param {boolean} up the line is a ceiling, returned upside
 *   down, as if it were ground: row y is row −1 − y @param {string} who the kit, for its errors @returns {{ g: Float64Array, x0: number, x1: number }}
 */
function readGround(src, from0, to0, from, up, who) {
  const x0 = Math.round(from0 ?? 0), col = !!src && typeof src.surfaceY === 'function', x1 = Math.round(to0 ?? (src && src.length >= 0 && typeof src !== 'function' ? x0 + src.length : NaN));
  if (!(x1 - x0 >= 3) || !(col || typeof src === 'function' || src.length >= x1 - x0)) throw new TypeError(`${who}: \`ground\` needs one row per column of \`span\` (an array, a function of x or a collider with surfaceY; span is required for the last two)`);
  if (up && col && typeof src.solidAt !== 'function') throw new TypeError(`${who}: \`under\` reads a collider with solidAt`);
  const g = new Float64Array(x1 - x0);
  for (let i = 0; i < g.length; i++) {
    const y = col ? (up ? ceilingRow(src, x0 + i, from) : src.surfaceY(x0 + i, from)) : typeof src === 'function' ? src(x0 + i) : src[i];
    g[i] = up ? -1 - Math.round(y) : col && y === from && src.solidAt && !src.solidAt(x0 + i, from) ? Infinity : Math.round(y);
  }
  return { g, x0, x1 };
}

/**
 * How billows travel: `drift` px/s and `share` of the wind at (mx, my). In a loop they go whole patterns, at the speed nearest
 * `drift`; a drift too slow for that (under about three cells a loop) sways round a circle, and of the wind only the gusts
 * count. step(dt, ctx) leaves in `at` the px they have come, x and y, the clock and the period of a swell, and in `wrap` the cells of a
 * pattern.
 * @param {number} drift @param {number} share @param {ArrayLike<number>} cell @param {number} mx @param {number} my
 */
function billowsGo(drift, share, cell, mx, my) {
  const OUT = new Float32Array(2), G = new Float64Array([0, 0, 0, SWELL_S, 0]);        // x, y, t, period, the way come (floats written every tick live in a list)
  let planT = 0, laps = 0, sway = 0;
  const go = {
    wrap: 8, at: G,
    reset() { planT = laps = sway = 0; G.fill(0); go.wrap = 8; G[3] = SWELL_S; },
    /** @param {number} dt @param {LiveCtx} ctx @param {any} own the caller's wind */
    step(dt, ctx, own) {
      const T = ctx.v[CLOOP], w = own ?? /** @type {any} */ (ctx.wind), t0 = ctx.v[CT];
      if (T !== planT) {
        planT = T; laps = sway = 0; go.wrap = 8;
        const way = drift * T, cells = Math.abs(way) / cell[0];
        if (T > 0 && cells < 3) sway = way / TAU;
        else if (T > 0) { const m = Math.max(1, Math.round(cells / 8)); go.wrap = Math.max(3, Math.round(cells / m)); laps = m * Math.sign(way); }
      }
      if (!(T > 0)) {
        if (share && w) { w.sample(mx, my, OUT); G[4] += share * OUT[0] * dt; }
        G[4] += drift * dt;
        G[0] = G[4]; G[1] = 0; G[2] = t0; G[3] = SWELL_S;
        return;
      }
      const t = t0 - Math.floor(t0 / T) * T, a = (TAU * t) / T, q = share && w && typeof w.drift === 'function' ? w.drift(mx, t) : null;
      G[0] = (laps ? (laps * go.wrap * cell[0] * t) / T : sway * Math.sin(a)) + (q === null ? 0 : share * q);
      G[1] = laps ? 0 : cell[1] * 0.35 * (1 - Math.cos(a)); G[2] = t; G[3] = snapPeriod(SWELL_S, T);
    },
  };
  return go;
}

/**
 * The hollows of a ground line, left to right: runs of columns that lie under the lower of the two crests beside them.
 * @param {ArrayLike<number>} g row of the ground per column (y down)
 * @param {{ depth?: number, width?: ArrayLike<number> }} [o] depth: least px from rim to floor (1) · width: [least,
 *   most] columns (1, no limit); a wider hollow is split at the highest crest inside it
 * @returns {Hollow[]}
 */
export function findHollows(g, o = {}) {
  HOLLOWS(o);
  const deep = o.depth ?? 1, w0 = o.width ? o.width[0] : 1, w1 = o.width ? o.width[1] : Infinity;
  /** @type {Hollow[]} */ const out = [];
  const todo = [0, g.length - 1];
  while (todo.length) {
    let b = /** @type {number} */ (todo.pop()), a = /** @type {number} */ (todo.pop());
    while (a < b && g[a + 1] <= g[a]) a++;                      // the sides climb to their crests
    while (b > a && g[b - 1] <= g[b]) b--;
    if (b - a - 1 < w0) continue;
    const level = Math.max(g[a], g[b]);
    let m = a + 1, floor = g[m];
    for (let x = a + 2; x < b; x++) { if (g[x] < g[m]) m = x; if (g[x] > floor) floor = g[x]; }
    if (g[m] <= level || b - a - 1 > w1) todo.push(a, m, m, b);
    else if (floor - level >= deep) out.push({ x0: a + 1, x1: b - 1, level, floor });
  }
  return out.sort((p, q) => p.x0 - q.x0);
}

const mod = (/** @type {number} */ a, /** @type {number} */ n) => { const m = a % n; return m < 0 ? m + n : m; };

/** The billows as a table that repeats every nx × ny px: three octaves of value noise at full contrast, 0 … 255 (what
 *  the veil shader computes per px). @param {number} nx @param {number} ny @param {ArrayLike<number>} cell @param {number} seed */
function billows(nx, ny, cell, seed) {
  const out = new Uint8Array(nx * ny), cols = Math.round(nx / cell[0]), rows = Math.round(ny / cell[1]);
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    let n = 0;
    for (let o = 0, f = 1; o < 3; o++, f *= 2) {
      const u = (x / cell[0]) * f, v = (y / cell[1]) * f, i = Math.floor(u), j = Math.floor(v), a = cols * f, b = rows * f;
      const fx = (u - i) * (u - i) * (3 - 2 * (u - i)), fy = (v - j) * (v - j) * (3 - 2 * (v - j)), i1 = (i + 1) % a, j1 = (j + 1) % b;
      const p = hash2(i, j, seed + o) * (1 - fx) + hash2(i1, j, seed + o) * fx, q = hash2(i, j1, seed + o) * (1 - fx) + hash2(i1, j1, seed + o) * fx;
      n += (p * (1 - fy) + q * fy) * (o === 0 ? 0.55 : o === 1 ? 0.3 : 0.15);
    }
    const t = Math.min(1, Math.max(0, (n - 0.22) / 0.56));
    out[y * nx + x] = Math.round(255 * t * t * (3 - 2 * t));
  }
  return out;
}

const EDGE = 0.9;
/** what a veil is told of its edge: how much its billows are carved, and how long and thin they are, from the numbers of a row; none named: as it was given
 *  @param {Common} q @param {any} v the veil's own numbers @param {number[]} cell altered */
function carved(q, v, cell) {
  if (q.edge === undefined) return v.grain ?? 0.7;
  const { edge: e } = traitsOf(q, { edge: 'round', inside: 'flat', foot: 'none' }), long = Math.sqrt(e.cell[0] / e.cell[1] / 3);
  if (e.tear > 0) { cell[0] = Math.max(2, Math.round(cell[0] * long)); cell[1] = Math.max(2, Math.round(cell[1] / long)); }
  return v.grain ?? clamp(0.3 + 0.03 * e.tear + 0.4 * (e.open ?? 0));
}
/** the caller's wind, as the billows ask for one @param {Common} q @returns {(ctx: LiveCtx) => any} */
function windOf(q) { if (!q.push) return () => undefined; if (typeof q.push.drift === 'function') return () => q.push; const a = airOf(q.push, null, false, q.S.k); return () => a; }

// ---- 1: it fills the hollows of a line ------------------------------------------------------------------------------------------------------------------

/** @param {any} h @param {Common} q */
function hollows(h, q) {
  noUse('lie', h, 'low banks count shear size');
  const S = q.S, seed = q.seed ?? 1, colors = q.colors, up = !!h.under, { g, x0 } = readGround(h.ground, h.span?.[0], h.span?.[1], h.seek ?? 0, up, 'lie'), n = g.length;
  const depth = h.depth ?? [S.px(6), S.px(48)], width = h.width ?? [S.px(16), S.px(640)], fill = Math.min(1, Math.max(0, h.fill ?? 0.75));
  const swell = Math.max(0, h.swell ?? 1), clear = S.px(2) + Math.ceil(swell);
  const pools = findHollows(g, { depth: depth[0], width }).filter((p) => p.floor < Infinity).map((p) => ({
    x0: p.x0 + x0, x1: p.x1 + x0, level: p.level, floor: p.floor,
    top: Math.round(Math.max(p.level + clear, p.floor - (p.floor - p.level) * fill, p.floor - depth[1])),
  })).filter((p) => p.floor - p.top >= 3);

  let plane = null;
  if (q.plane) { const p = createPlane(q.plane); plane = createPlane({ name: p.name, px: p.px, py: p.py, ox: p.ox, oy: p.oy, scale: p.scale, z: Math.min(1, p.z + 2 / 255) }); }
  const look = q.look ?? {}, v = bare(look), opaque = (look.name ?? (plane && plane.behind ? 'solid' : 'veil')) === 'solid', count = pools.length, z = q.z ?? (Z.PROP + Z.WALL) / 2;
  if (look.name && look.name !== 'solid' && look.name !== 'veil') throw new Error('lie: what lies in hollows is a veil() or solid(); a look of your own is for rise() and lie({ box })');
  if (opaque) noUse('lie', v, 'alphas ramp lit blend gain absorb air bands blow rim wade part'); else { if (look.check) look.check(v); noUse('lie', v, 'absorb bands keepOff hz blow air rim part'); noUse('lie', q, 'inside sun'); }
  const cell = [Math.max(2, Math.round(h.cell ? h.cell[0] : S.px(44))), Math.max(2, Math.round(h.cell ? h.cell[1] : S.px(9, 4)))], grain = opaque ? v.grain ?? 0.7 : carved(q, v, cell), seam = v.seam ?? 0.25;
  const drift = h.drift ?? S.len(4), share = q.wind ?? 0.15, own = windOf(q);
  const alphas = v.alphas ?? [0.2, 0.4, 0.6], levels = opaque ? Math.min(4, colors.length) : alphas.length, alpha = alphas[alphas.length - 1], wade = plane ? 0 : clamp(v.wade ?? 0.6);

  // one veil per hollow (x, y, w, h). It goes on behind the walls and under the floor for as far as its rim fades
  const R = new Float32Array(count * 4), seeds = new Int32Array(count), phase = new Float64Array(count), rise = new Int32Array(count);
  let left = Infinity, right = -Infinity, high = Infinity, low = -Infinity;
  for (let i = 0; i < count; i++) {
    const p = pools[i], tall = p.floor - p.top, fade = Math.ceil(EDGE * tall), hidden = p.top - swell;
    let l = 0, r = 0;
    while (l < fade && p.x0 - x0 - l - 1 >= 0 && g[p.x0 - x0 - l - 1] <= hidden) l++;
    while (r < fade && p.x1 - x0 + r + 1 < n && g[p.x1 - x0 + r + 1] <= hidden) r++;
    R[i * 4] = p.x0 - l; R[i * 4 + 1] = p.top; R[i * 4 + 2] = p.x1 - p.x0 + 1 + l + r; R[i * 4 + 3] = tall * 2;
    seeds[i] = Math.floor(hash2(i, 3, seed) * 64); phase[i] = hash2(i, 5, seed) * TAU;
    left = Math.min(left, p.x0 - l); right = Math.max(right, p.x1 + 1 + r); high = Math.min(high, p.top - swell); low = Math.max(low, p.floor);
  }
  const VEIL = { levels, cell, grain, edge: EDGE, dither: seam, wrap: 8, parallax: plane ? plane.px : 1 }, SEED = { seed: 0 }, LK = { blend: v.blend ?? 'alpha', lit: v.lit ?? true, gain: v.gain ?? 1, air: true, ...(v.ramp ? { ramp: v.ramp } : {}) };
  const STYLE = { ...LK, on: null, z }, OVER = { ...LK, on: [Z.HERO - 0.01, Z.ACTOR + 0.01], z: 0 }, stat = new Float32Array(2), mx = count ? (left + right) / 2 : 0, my = count ? (up ? -1 : 1) * ((high + low) / 2) : 0;
  const go = billowsGo(drift, share, cell, mx, my), runs = runsOf(v.keepOff);
  /** px the billows have come */ const AT = new Int32Array(2); let table = new Uint8Array(0), woven = 0;

  // ---- opaque: the billows' table for this wrap, and the runs of one tone it makes
  const traits = traitsOf(q, { edge: 'round', inside: 'flat', foot: 'none' }), worn = opaque && (traits.torn || traits.inside.shade > 0), shaded = traits.inside.shade > 0;
  const style = opaque ? makeStyle({ z, occ: 0, emis: v.emis ?? 0, ...(v.mat ? { mat: v.mat } : {}) }) : null;
  const W = Math.max(1, right - left), H = Math.max(1, Math.ceil(low - high) + 1), top0 = Math.floor(high), M = worn && count ? { mask: new Uint8Array(W * H), light: new Float32Array(W * H), calm: new Float32Array(W * H), thin: new Float32Array(W * H), tmp: new Float32Array(W * H), dens: new Float32Array(W * H), tone: new Int8Array(W * H), next: new Int8Array(W * H), votes: new Uint32Array(8) } : null;
  const [LX, LY] = toward(q.sun, [-0.6, -0.8]), CARRY = M ? [M.light, M.calm, M.dens, M.thin] : [];
  /** @type {ReturnType<typeof createSoftFinish> | null} */ let finish = null;
  let held = -1, HZ = 0, loop = -1;
  /** what each px of the hollows holds: runs of a tone, or the fields its traits are worked out on */
  const compose = () => {
    const nx = VEIL.wrap * cell[0], ny = 8 * cell[1];
    if (woven !== nx) { woven = nx; table = billows(nx, ny, cell, seed); }
    runs.clear(); if (M) M.mask.fill(0);
    for (let i = 0; i < count; i++) {
      const p = pools[i], top = p.top - rise[i], fade = EDGE * (p.floor - p.top), sx = AT[0] + seeds[i] * 37, sy = AT[1] + seeds[i] * 11;
      for (let y = top; y < p.floor; y++) {
        const thick = Math.min(1, (y + 0.5 - top) / fade), body = thick * (1 + 0.5 * grain) - 0.9 * grain, row = mod(y + sy, ny) * nx, py = up ? -1 - y : y;
        let at = 0, tone = 0;
        for (let x = p.x0; x <= p.x1 + 1; x++) {
          let lv = 0;
          const f = x <= p.x1 && y < g[x - x0] ? Math.min(1, body + (0.9 * grain * table[row + mod(x + sx, nx)]) / 255) * levels + 0.5 : 0;
          if (M) {
            if (f < 1) continue;
            const j = (y - top0) * W + x - left, bump = table[row + mod(x + sx, nx)] - table[mod(y + sy + Math.round(LY * cell[1] * 0.3), ny) * nx + mod(x + sx + Math.round(LX * cell[0] * 0.12), nx)];
            M.mask[j] = 1; M.dens[j] = f; M.thin[j] = clamp(1.25 - 1.6 * thick); M.calm[j] = 0.75 - 0.5 * thick; M.light[j] = clamp(0.62 - 0.4 * thick + bump / 300);
            continue;
          }
          if (f > 0) lv = Math.min(levels, Math.max(0, Math.floor(f + (ditherThreshold(x, py) - 0.5) * seam)));
          if (lv === tone) continue;
          if (tone) runs.add(at, py, x - at, tone, 0);
          at = x; tone = lv;
        }
      }
    }
  };
  /** the traits, on the fields of this picture @param {number} u */
  const wear = (u) => {
    const { mask, light, calm, thin, tmp, dens, tone, next, votes } = /** @type {NonNullable<typeof M>} */ (M), F = /** @type {NonNullable<typeof finish>} */ (finish);
    if (shaded) evenOut(calm, calm, mask, W, H, Math.max(1, Math.round(cell[1] * 0.4)), tmp);
    F.edge(mask, u, CARRY, thin);
    if (shaded) { F.inside(mask, light, calm, tone); settleTones(tone, next, W, H, F.tones, votes); settleTones(tone, next, W, H, F.tones, votes); }
    for (let r = 0; r < H; r++) for (let c = 0, at = 0, was = 0; c <= W; c++) {
      const j = r * W + c, y = r + top0; let k = 0;
      if (c < W && mask[j] && c + left - x0 >= 0 && c + left - x0 < n && y < g[c + left - x0]) k = shaded ? tone[j] + 1 : Math.min(levels, Math.floor(dens[j]));
      if (k !== was) { if (was) runs.add(at + left, up ? -1 - y : y, c - at, was, 0); at = c; was = k; }
    }
  };
  /** the colour of a tone: by its thickness, or lit → shaded @param {number} k */
  const colorOf = (k) => (!shaded ? colors[k - 1] : colors[k === 1 ? colors.length - 1 : k === 2 ? Math.min(colors.length - 1, Math.max(1, colors.length - 2)) : Math.max(0, Math.min(colors.length - 1, traits.inside.steps + 2 - k))]);
  /** with traits it moves in held steps, for its edge moves too; its shares are measured on a picture of the start, whenever it is first shown @param {number} T */
  const hold = (T) => {
    if (loop === T) return;
    loop = T; HZ = stepRate(v.hz ?? 5, T); finish = createSoftFinish(W, H, { edge: traits.edge, inside: traits.inside, wind: [drift * 3 + 6, up ? 2 : -2], every: T || 8, seed, unit: q.unit }); held = -1;
    AT[0] = AT[1] = 0; rise.fill(0); compose(); wear(0);
  };
  /** the moment of the step it is held in, in a loop */ const STEP = { v: new Float64Array(16), wind: /** @type {any} */ (null) };
  /** the billows as far on as `go` has come, the surface at its time @param {number} T */
  const pose = (T) => {
    const G = go.at, x = G[0], y = G[1], t = G[2], period = G[3];
    const wx = AT[0], wy = AT[1], wrap = woven;
    let still = 0;
    if (worn) { const k = Math.floor(t * HZ + 1e-6); if (k === held && wrap === VEIL.wrap * cell[0]) { stat[0] = 0; return; } held = k; }
    AT[0] = -Math.round(x); AT[1] = -Math.round(y);
    for (let i = 0; i < count; i++) { const r = Math.round(swell * Math.sin((TAU * t) / period + phase[i])); if (r === rise[i]) still++; rise[i] = r; }
    stat[0] = Math.abs(AT[0] - wx);
    if (!opaque || !count) return;
    if (worn) { compose(); wear(T > 0 ? held / (HZ * T) : held / (HZ * 8)); } else if (wrap !== VEIL.wrap * cell[0] || AT[0] !== wx || AT[1] !== wy || still < count) compose();
  };
  /** @type {any} */
  const kit = {
    kind: 'lie', air: 'mist', bounds: count ? new Float32Array([left, up ? -low : high, right - left, low - high]) : new Float32Array(4), count, reactive: false, always: true, stat, alphas: Array.from({ length: levels }, (_, i) => (alpha * (i + 1)) / levels),
    hollows: up ? pools.map((p) => ({ x0: p.x0, x1: p.x1, level: -1 - p.level, floor: -1 - p.floor, top: -1 - p.top })) : pools,
    /** how deep in it a px is, 0 clear … 1 @param {number} x @param {number} y */
    covers(x, y) { const X = Math.floor(x), Y = up ? -1 - Math.floor(y) : Math.floor(y); for (let i = 0; i < count; i++) { const p = pools[i]; if (X >= p.x0 && X <= p.x1 && Y >= p.top - rise[i] && Y < g[X - x0]) return Math.min(1, (Y + 0.5 - p.top + rise[i]) / (EDGE * (p.floor - p.top))); } return 0; },
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      const T = Math.max(0, ctx.v[CLOOP]);
      if (M) hold(T);
      if (M && T > 0) { STEP.v[CLOOP] = T; STEP.v[CT] = Math.floor(ctx.v[CT] * HZ + 1e-6) / HZ; STEP.wind = ctx.wind; go.step(dt, /** @type {any} */ (STEP), own(ctx)); } else go.step(dt, ctx, own(ctx));
      VEIL.wrap = go.wrap; pose(T);
    },
    /** @param {any} b @param {LiveCtx} _ctx @param {0 | 1} pass */
    draw(b, _ctx, pass) {
      if (!opaque || pass !== 0) return;
      b.style(style);
      const a = runs.data;
      for (let i = 0, s = 0; i < runs.n; i++, s += 5) b.rect(a[s], a[s + 1], a[s + 2], 1, colorOf(a[s + 3]));
    },
    /** @param {any} fx */
    drawFx(fx) {
      if (opaque || fx.skipAir) return;
      const color = colors[colors.length - 1];
      for (let p = 0; p < (wade > 0 ? 2 : 1); p++) {
        fx.style(p ? OVER : STYLE).veilStyle(VEIL);
        for (let i = 0; i < count; i++) {
          const y = R[i * 4 + 1] - rise[i], tall = R[i * 4 + 1] + R[i * 4 + 3] - y;
          SEED.seed = seeds[i];
          fx.veilStyle(SEED).veilRect(R[i * 4], up ? -y - tall : y, R[i * 4 + 2], tall, color, p ? alpha * wade : alpha, AT[0], AT[1]);
        }
      }
    },
    reset() { go.reset(); VEIL.wrap = go.wrap; if (M) hold(0); pose(0); stat.fill(0); },
  };
  kit.reset();
  return onPlane(kit, plane);
}

// ---- 2: it lies over all of the ground ------------------------------------------------------------------------------------------------------------------

/** `low`s over the ground the mist is drawn up to · px of one step of a tapered end */
const REACH = 4, STEP = 6;

/** px the mist's own level lies over the ground per column: the ground evened out over ± R px, so that a kerb or a stair makes no
 *  step in the mist, and never more than `most` px off it. @param {ArrayLike<number>} g @param {number} R @param {number} most */
function settled(g, R, most) {
  const n = g.length, out = new Float64Array(n);
  for (let x = 0; x < n; x++) {
    let t = 0, w = 0;
    for (let e = -R; e <= R; e++) { const y = g[Math.max(0, Math.min(n - 1, x + e))], k = R + 1 - Math.abs(e); if (y < Infinity) { t += k * Math.max(g[x] - 2 * most, Math.min(g[x] + 2 * most, y)); w += k; } }
    out[x] = w ? Math.max(-most, Math.min(most, g[x] - t / w)) : 0;
  }
  return out;
}

/**
 * Columns a … b − 1 as pieces over which the ground and the mist's level on it (`up` px over it) both stay within `tol` px of a
 * straight line: x, width, the row and the rise at the left and at the right end. Columns without ground are left out.
 * @param {ArrayLike<number>} g row per column @param {ArrayLike<number>} up @param {number} a @param {number} b @param {number} [tol] @returns {number[]} six per piece
 */
function straightPieces(g, up, a, b, tol = 0.75) {
  const out = [], own = [-Infinity, Infinity, -Infinity, Infinity], lines = [g, up];
  for (let i = a; i < b;) {
    if (!(g[i] < Infinity)) { i++; continue; }
    let end = i + 1;
    own[0] = own[2] = -Infinity; own[1] = own[3] = Infinity;                                     // slopes from column i that pass every column so far
    for (let j = i + 1; j < b && g[j] < Infinity; j++) {
      const fits = lines.every((f, k) => { const m = (f[j] - f[i]) / (j - i); return m >= own[k * 2] && m <= own[k * 2 + 1]; });
      if (!fits) break;
      lines.forEach((f, k) => { own[k * 2] = Math.max(own[k * 2], (f[j] - tol - f[i]) / (j - i)); own[k * 2 + 1] = Math.min(own[k * 2 + 1], (f[j] + tol - f[i]) / (j - i)); });
      end = j + 1;
    }
    const n = end - 1 - i, m = n ? (g[end - 1] - g[i]) / n : 0, r = n ? (up[end - 1] - up[i]) / n : 0;
    out.push(i, end - i, g[i] - m / 2, g[end - 1] + m / 2, up[i] - r / 2, up[end - 1] + r / 2);
    i = end;
  }
  return out;
}

/** What lies on the ground and thins with height. @param {any} h @param {Common} q */
function over(h, q) {
  const look = q.look ?? {}, v = bare(look);
  if (look.name && look.name !== 'veil') throw new Error('lie: over all of the ground it is a veil: look: veil()');
  if (look.check) look.check(v);
  noUse('lie', h, 'under fill depth width box count shear size'); noUse('lie', v, 'absorb bands keepOff hz blow air wade'); noUse('lie', q, 'inside sun plane');
  const S = q.S, src = h.ground, seed = q.seed ?? 1, low = Math.max(1, h.low ?? S.len(12)), al = v.alphas ?? [0.15, 0.3, 0.45, 0.6], alpha = al[al.length - 1], own = windOf(q);
  const colors = q.colors, dense = colors[Math.min(4, colors.length) - 1];
  const above = src === 'floor' || typeof src.z === 'number' || !!src.rows, banks = h.banks;
  if (above && !(banks && banks.length)) throw new TypeError('lie: a floor seen from above needs `banks`: [{ x, y, w, h }]');
  if (above && src.rows && !(src.rows.length >= 2 && src.rows[0][1] !== src.rows[1][1])) throw new TypeError('lie: `rows` needs two rows of different depth: [[row, z], [row, z]]');
  const cell = [Math.max(2, Math.round(h.cell ? h.cell[0] : S.px(48))), Math.max(2, Math.round(h.cell ? h.cell[1] : S.px(12, 4)))], grain = carved(q, v, cell);

  // the shapes, from above x, y, radii, alpha · from the side x, width, the row and the rise at both ends, alpha, share of `low`
  /** @type {number[]} */ const shapes = [];
  let left = Infinity, right = -Infinity, high = Infinity, deep = -Infinity;
  if (above) for (const b of /** @type {ReadonlyArray<Bank>} */ (banks)) {
    const y = b.y ?? NaN, deepOf = b.h ?? NaN;
    if (!(b.w > 0 && deepOf > 0 && y === y)) throw new TypeError('lie: a bank on a floor is { x, y, w, h }');
    shapes.push(b.x, y, b.w / 2, deepOf / 2, 0, 0, alpha * (b.k ?? 1), 1);
    left = Math.min(left, b.x - b.w / 2); right = Math.max(right, b.x + b.w / 2); high = Math.min(high, y - deepOf / 2 - REACH * low); deep = Math.max(deep, y + deepOf / 2);
  } else {
    const { g, x0, x1 } = readGround(src, h.span?.[0], h.span?.[1], h.seek ?? 0, false, 'lie'), lifts = settled(g, Math.round(low * 1.5), low);
    for (const b of banks ?? [{ x: (x0 + x1) / 2, w: x1 - x0 }]) {
      const a = Math.max(0, Math.round(b.x - b.w / 2) - x0), e = Math.min(x1 - x0, Math.round(b.x + b.w / 2) - x0), taper = banks ? Math.min(b.w * 0.35, low * 5) : 0;
      // toward its ends a stretch gets shallower: short pieces, each a little lower than the one before
      for (let i = a; i < e;) {
        const to = Math.min(i + STEP, e), near = Math.min(i + STEP / 2 - a, e - i - STEP / 2), stop = near < taper ? to : Math.max(to, Math.ceil(e - taper)), u = near < taper ? Math.max(0, near / taper) : 1;
        const line = straightPieces(g, lifts, i, stop);
        for (let q = 0; q < line.length; q += 6) {
          shapes.push(line[q] + x0, line[q + 1], line[q + 2], line[q + 3], line[q + 4], line[q + 5], alpha * (b.k ?? 1), u * (2 - u));
          high = Math.min(high, Math.min(line[q + 2], line[q + 3]) - (REACH + 1) * low); deep = Math.max(deep, line[q + 2], line[q + 3]);
        }
        i = stop;
      }
      left = Math.min(left, a + x0); right = Math.max(right, e + x0);
    }
  }
  const count = shapes.length / 8, swell = Math.min(low * 0.5, Math.max(0, h.swell ?? 1)), phase = hash2(3, 5, seed) * TAU;
  const go = billowsGo(h.drift ?? S.len(4), q.wind ?? 0.15, cell, (left + right) / 2, (high + deep) / 2);
  const STYLE = { blend: v.blend ?? 'alpha', lit: v.lit ?? true, gain: v.gain ?? 1, air: true, on: null, z: q.z ?? (above ? 0 : Z.HERO - 0.01), ...(v.ramp ? { ramp: v.ramp } : {}) };
  const line = [0, 0], rise = [0, 0], LOW = { low, ground: { line, rise } };
  const VEIL = {
    levels: al.length, cell, grain, edge: above ? v.rim ?? 0.8 : 0, dither: v.seam ?? 0.35, wrap: 8, part: v.part ?? 1, seed, low, tones: colors.length > 1 ? colors : null,
    ground: above ? src : LOW.ground,
  };
  const BREATH = new Float64Array(1);
  /** @type {any} */
  const kit = {
    kind: 'lie', air: 'mist', airAmount: 0.6, bounds: count ? new Float32Array([left, high, right - left, deep - high]) : new Float32Array(4), count, reactive: false, always: true, stat: new Float32Array(2),
    alphas: [...new Set(Array.from({ length: count }, (_, i) => shapes[i * 8 + 6]))].flatMap((a) => Array.from({ length: VEIL.levels }, (_, i) => (a * (i + 1)) / VEIL.levels)).sort((a, b) => a - b),
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      go.step(dt, ctx, own(ctx)); VEIL.wrap = go.wrap;
      BREATH[0] = swell * Math.sin((TAU * go.at[2]) / go.at[3] + phase);
    },
    /** @param {any} fx */
    drawFx(fx) {
      if (fx.skipAir) return;
      const ox = -Math.round(go.at[0]), oy = -Math.round(go.at[1]);
      VEIL.low = low + BREATH[0];
      fx.style(STYLE).veilStyle(VEIL);
      for (let i = 0, q = 0; i < count; i++, q += 8) {
        if (above) { fx.veil(shapes[q], shapes[q + 1], shapes[q + 2], shapes[q + 3], dense, shapes[q + 6], ox, oy); continue; }
        LOW.low = Math.max(0.5, (low + BREATH[0]) * shapes[q + 7]);
        line[0] = shapes[q + 2]; line[1] = shapes[q + 3]; rise[0] = shapes[q + 4] * shapes[q + 7]; rise[1] = shapes[q + 5] * shapes[q + 7];
        fx.veilStyle(LOW).veilRect(shapes[q], 0, shapes[q + 1], 1, dense, shapes[q + 6], ox, oy);
      }
    },
    reset() { go.reset(); VEIL.wrap = go.wrap; BREATH[0] = 0; },
  };
  return kit;
}

// ---- 3: small clouds that drift through a band ----------------------------------------------------------------------------------------------------------

/** @param {any} h @param {Common} q */
function clouds(h, q) {
  const S = q.S, k = S.k, look = q.look ?? {};
  noUse('lie', h, 'ground under span seek fill low depth width banks cell swell'); noUse('lie', q, 'wind push');
  if (look.rises) throw new Error(`lie: ${look.name}() has a body of its own, for rise() alone: small clouds take solid(), veil() or a drawing of yours`);
  noUse('lie', look, 'bands keepOff hz blow');
  const lay = /** @type {import('./shared.js').Lay} */ ((look.lays ?? solid().lays)(bare(look), q)), x = Math.round(h.box[0]), y = Math.round(h.box[1]), w = Math.max(8, Math.round(h.box[2])), tall = Math.max(1, Math.round(h.box[3]));
  const seed = instSeed(x, y, q.seed ?? 0), speed = h.drift ?? 3 * k, shear = h.shear ?? 0.5, [lo, hi, share = 0.16] = typeof h.size === 'number' ? [h.size, h.size] : h.size ?? [S.px(44), S.px(120)], n = Math.max(1, Math.min(64, Math.round(h.count ?? w / (90 * k)))), traits = traitsOf(q, { edge: 'strands', inside: 'calm', foot: 'none' });
  const span = w + hi, xs = new Float32Array(n), ys = new Int16Array(n), x0 = new Float32Array(n), sp = new Float32Array(n), lw = new Float32Array(n), la = new Float32Array(n), stat = new Float32Array(2), CS = new Float64Array([-1]), PAD = 3 + Math.ceil(traits.torn ? S.len(traits.edge.tear) : 0);
  let maxH = 1;
  // each is one soft mass (paint/soft-traits.js), made once and carried along
  const made = Array.from({ length: n }, (_, i) => {
    const cw = Math.round(lo + (hi - lo) * hash2(i, 1, seed)), ch = Math.max(3, cw * share), base = Math.ceil(ch * 1.15) + PAD, m = Math.max(2, Math.min(40, Math.round(cw / Math.max(2, ch * 0.5)))), W = cw + PAD * 2, H = base + Math.ceil(ch * 0.3) + PAD;
    ys[i] = y + Math.round(hash2(i, 3, seed) * Math.max(0, tall - 1)); x0[i] = ((i + 0.15 + 0.7 * hash2(i, 4, seed)) / n) * span;
    sp[i] = speed * (1 + 0.35 * (hash2(i, 5, seed) * 2 - 1)) * (1 + shear * ((ys[i] - y) / Math.max(1, tall - 1) - 0.5)); maxH = Math.max(maxH, base);
    const M = createSoftLobes(W, H, { edge: traits.edge, inside: traits.inside, toward: toward(q.sun, [-0.6, -0.8]), even: Math.max(1, ch * 0.25), wind: [speed < 0 ? -40 : 40, -4], seed: seed + i * 31, unit: q.unit, bodies: m }), HEART = new Float32Array(m * 2), runs = runsOf(), top = 0.3 + 0.4 * hash2(i, 6, seed);
    M.clear();
    for (let j = 0; j < m; j++) {
      const u = (j + 0.5) / m, off = u < top ? u / top : (1 - u) / (1 - top), dome = Math.sin((Math.PI / 2) * Math.min(1, off)) ** 0.8, r = ch * (0.18 + 0.42 * dome * (0.7 + 0.5 * hash2(j, 7 + i, seed))), cx = PAD + r * 0.6 + u * (cw - r * 1.2), cy = base - r * 0.62 - ch * 0.22 * dome * hash2(j, 90 + i, seed), old = smooth(1 - off * 2.4);
      M.body(j, cx, cy, r * 1.7); HEART[j * 2] = cx; HEART[j * 2 + 1] = cy; M.ball(cx, cy, r, 0, j, old);
      if (r > 3) M.ball(cx + r * (hash2(j, 40 + i, seed) - 0.5), cy - r * 0.5, r * 0.62, r * 0.25, j, old);
    }
    if (M.finish(hash2(i, 8, seed))) { for (let r = base + 1; r < H; r++) for (let c = 0; c < W; c++) M.tone[r * W + c] = -1; toRuns(M, runs, lay, null); }     // (it is level below)
    return { runs, HEART, base };
  });
  const bounds = new Float32Array([x - hi - PAD, y - maxH, w + (hi + PAD) * 2, tall + maxH + PAD + 4]);
  /** every cloud's x at scene time t; stat[0]: the px they moved @param {Float64Array} v @param {number} dt */
  const place = (v, dt) => {
    const t = v[CT], T = v[CLOOP];
    if (T !== CS[0]) {
      CS[0] = T;
      for (let i = 0; i < n; i++) {
        const laps = T > 0 ? Math.round((sp[i] * T) / span) : 0;
        lw[i] = T > 0 ? (laps * span) / T : sp[i]; la[i] = T > 0 && laps === 0 ? (sp[i] * T) / TAU : 0;         // laps in a loop, or a shuttle
      }
    }
    let moved = 0;
    for (let i = 0; i < n; i++) {
      const u = x0[i] + lw[i] * t + (la[i] !== 0 ? la[i] * Math.sin((TAU * t) / T + i * 2.4) : 0), was = xs[i];
      xs[i] = x - hi + (u - Math.floor(u / span) * span);
      moved += dt > 0 ? Math.abs(lw[i] !== 0 ? lw[i] * dt : xs[i] - was) : 0;
    }
    stat[0] = moved;
  };
  const START = new Float64Array(16);
  place(START, 0); CS[0] = -1; stat[0] = 0;
  /** @type {any} */
  const kit = {
    kind: 'lie', bounds, count: n, reactive: false, stat, /** px of the left end of each */ xs, ys,
    /** @param {number} dt @param {LiveCtx} ctx */ update(dt, ctx) { place(ctx.v, dt); },
    reset() { CS[0] = -1; place(START, 0); CS[0] = -1; stat[0] = 0; },
  };
  if (lay.draw) kit.draw = (/** @type {any} */ b, /** @type {LiveCtx} */ _ctx, /** @type {0 | 1} */ pass) => { for (let i = 0; i < n; i++) /** @type {NonNullable<import('./shared.js').Lay['draw']>} */ (lay.draw)(b, pass, made[i].runs, Math.floor(xs[i]) - PAD, ys[i] - made[i].base, made[i].HEART); };
  if (lay.drawFx) kit.drawFx = (/** @type {any} */ fx) => { for (let i = 0; i < n; i++) /** @type {NonNullable<import('./shared.js').Lay['drawFx']>} */ (lay.drawFx)(fx, made[i].runs, Math.floor(xs[i]) - PAD, ys[i] - made[i].base); };
  return onPlane(kit, q.plane, x, y);
}
