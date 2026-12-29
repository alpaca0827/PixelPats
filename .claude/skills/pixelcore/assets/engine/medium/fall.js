// @ts-check
// medium/fall — a way of medium.js: OVER AN EDGE AND DOWN to what it lands on: a column off a ledge, a wide sheet, a thread that breaks into drops; sand,
// molten metal, honey, oil. Or a ledge of white lumps that tumble and come apart (rolls): rapids, a weir, the foot of a fall.
//
//   const curtain = life.add(createMedium({ way: fall({ from: [512, 96, 40], lip: true, sheet: { loose: 0.3 }, onto: sea }), colors: SEA, splash: { mark: 'froth' } }));
//   createMedium({ way: fall({ from: brook.end([]), width: 18 }), colors: SEA });                    // it takes over what runs along a bed
//   createMedium({ way: fall({ from: [90, 60, 3], thread: { len: 40 }, speed: 9, gravity: 16, rate: 1 }), colors: HONEY });
//   createMedium({ way: fall({ rolls: { edge: [[60, 120], [90, 126], [130, 122]], run: 40 }, speed: 50 }), colors: FOAM });
//   curtain.flow(0.5)                                                                                  // 0 shut … 1 open
//
// fall({ ... })
//   from       [x, y, width] the middle of its edge, or where it arrives: the eight numbers of end(): [x, y (the middle of the bed's last px), dir x, dir y,
//              width, level, deep 0, px/s]. It then comes over a lip, and x and y follow · width px (4; a thread 2; that of the bed)
//   onto       what it lands on: a medium it ripples, or a ground (core/plugs.js, groundOf; a function (x) => row is asked every tick, so it may move); else the scene's
//              collider · drop: px it falls when neither says (160)
//   speed      30 px/s at the lip · gravity 520 px/s². They set the scale: far away it falls slowly (a man 12 px tall: gravity about 60, speed 14)
//   flow 1     0 … 1, how much of it comes, or a level (t) => 0 … 1 · rate: loose drops per second at full flow (18; a thread: all its drops, 10)
//   lip        true, the px in which it rounds the edge, or { bend (up to 4 px; deep water from the side: its depth), crest 1: how much of it turns to foam there
//              (0: glass), colors: what it has on arrival, from the left bank to the right one looking down it }. It comes as it came, rounds the edge in a bright
//              crest whose lower side frays into fingers, and only then falls; a flow under 1 also runs narrower
//   sheet      true or { strand [1, 3] px, beat .4 s between two marks of a strand, fray .15 of the drop in which strands end, loose 0: the share of the drop, from
//              the foot up, in which they come apart into falling clots }. WIDE WATER is a sheet: from about 8 px on the even dashes of a spout read as a barcode
//   thread     true, its len in px, or { len 18, waver 1 px it swings to either side (two and a half times that in a full gust), wind .12: the share of the wind it is
//              carried by, swell 0: how much longer and thicker a full gust makes it, side -1 | 1 | 0: where its light edge is }. LIQUID THAT RUNS THIN: it hangs
//              together for len px, then breaks into drops; a gust runs down it as a wave. len 0: it drips
//   streaks    { gap 12, len 5, speed } the bright dashes that run down a column; false: a plain body (honey, molten glass) · flare 0: px it gets wider on its way
//   drops      the loose drops that fall beside it in a game, fields of a particle type: { size: [1, 1] } for sand; false: none · alpha
//   rolls      in place of a column: { edge [[x, y], ...] from left to right, dir 90: degrees the way it goes, fan 0: degrees the outer ends turn away from that,
//              fall 8: px it tumbles down, dense, run 26: px it needs to come apart after that, squash .5: how flat the run lies (1: a wall), size [8, 5] px of a
//              lump, where (x, y) => false: none there }. Of the others it takes speed (46 at the lip, a third at the end) and flow
// Of createMedium: colors, dark to light: a column takes the last two, a sheet up to four (its shade, its body, its marks, their crests) · ramp · lit · z · plane
//   splash     what it leaves where it lands: false | true (a burst) | a name in createLife({ emit }) or a type id (that burst) | 'crown' | 'ring' | 'froth' | 'rest' |
//              (fx, s) => {} | { mark, size, colors, share, places: how many at once, scatter [0, 0]: px round the foot, ... } | several: these are drawn, in games too; a
//              loop spawns nothing and draws the crown for a burst
//   glow       0 … 255, or { emis, light: { color (LINEAR rgb), radius 48, intensity, gi } }: it is drawn unlit, with a lamp at its head and one at its foot
//
// HANDS OUT, beside ground, push and touches (where its drops come down, and how fast): flow(k) · of a column landY · x, y. Its foot belongs in spray: a soft mass over it (lobes/rise.js, foot 'free').
// A loop holds the full column and spawns no particle: the foot is drawn by the clock.
// LIMIT. A sheet under some 20 px wide comes out coarse: there bed.js down a steep place reads better.

import { takes } from '../core/options.js';
import { createTouches, groundOf, levelOf } from '../core/plugs.js';
import { stepRate } from '../core/period.js';
import { hash2, valueNoise } from '../core/rng.js';
import { makeStyle } from '../gfx/batch.js';
import { materialId } from '../gfx/material.js';
import { instSeed, onPlane, CT, CLOOP } from '../live/core.js';
import { HELD, LAND, SPLASH_MARKS, drawRest, drawSplash, isDrawn, landingOf } from '../marks/shared.js';
import { burstType } from '../particles.js';
import { TAU, clamp, glowOf, knobs } from './shared.js';

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx @typedef {import('../live/core.js').Collider} Collider */

const OPTIONS = takes('fall', 'from width onto drop speed gravity flow rate lip sheet thread streaks flare drops alpha rolls');
const LIP = takes('fall: lip', 'bend crest colors'), SHEET = takes('fall: sheet', 'strand beat fray loose'), THREAD = takes('fall: thread', 'len waver wind swell side');
const STREAKS = takes('fall: streaks', 'gap len speed'), ROLLS = takes('fall: rolls', 'edge dir fan fall run squash size where'), ROLLING = takes('fall with rolls', 'rolls speed flow');
const GLOW = takes('fall: glow', 'emis light'), LIGHT = takes('fall: glow.light', 'color radius intensity gi');
const PALE = [0xe8e8e8, 0xc0c0c0];
/** loose drops of a pour and the spray they throw up: types of a pool, px at 640 x 360 */
const DRIP = Object.freeze({ rate: 0.7, angle: 90, spread: 0, speed: [4, 10], life: [1.5, 2.5], gravity: 520, size: [2, 2], alpha: [0.9, 0.9], collide: 'die', dieInWater: true, report: true });
const SPRAY = Object.freeze({ rate: 30, burst: 4, angle: -90, spread: 70, speed: [30, 90], life: [0.3, 0.7], gravity: 260, drag: 1.2, wind: 1, size: [2, 1], alpha: [0.7, 0.4, 0] });
const FX_OFF = Object.freeze({ blend: /** @type {'alpha'} */ ('alpha'), lit: false, gain: 1, z: 0, air: false, on: null, absorb: 1, ramp: null, thin: 0, parallax: null });

const P_LVL = 0, P_HEAD = 1, P_HV = 2, P_TAIL = 3, P_TV = 4, P_LAND = 5, P_ACC = 6, P_FLOW = 7, P_ON = 8, P_LY = 9, P_STEP = 10, P_TICK = 11, P_FROM = 12, P_TILL = 13;
/** the lip: px of it the water has reached, px it has left again, the share of the width it runs in */
const P_LH = 14, P_LT = 15, P_WIDE = 16;
const DASH_V = 96;
/** s it takes to fall h px from v px/s under g px/s² */
const fallTime = (/** @type {number} */ v, /** @type {number} */ g, /** @type {number} */ h) => (g > 0 ? (Math.sqrt(v * v + 2 * g * h) - v) / g : v > 0 ? h / v : 1e9);

/** floats per strand of a sheet: px from the left, width, 0 body / 1 shade, px it ends short of the foot, share of the speed, s between marks, phase */
const STRAND = 7;
/** The strands of a sheet `width` px wide. @param {number} width @param {number} drop @param {number} seed @param {{ strand?: ArrayLike<number>, beat?: number, fray?: number }} o */
function strandsOf(width, drop, seed, o) {
  const [w0, w1] = o.strand ? [o.strand[0], o.strand[1]] : [1, 3], beat = o.beat ?? 0.4, fray = (o.fray ?? 0.15) * drop;
  /** @type {number[]} */ const a = [];
  for (let x = 0, k = 0; x < width; k++) {
    const h = (/** @type {number} */ n) => hash2(k, n, seed), w = Math.min(width - x, Math.max(1, Math.round(w0 + (w1 - w0) * h(1)))), rim = x === 0 || x + w >= width ? 1 : 0;
    a.push(x, w, h(2) < 0.35 ? 1 : 0, Math.round(fray * (0.15 + 0.85 * h(3)) * (1 + rim)), 0.82 + 0.36 * h(4), beat * (0.6 + 0.9 * h(5)), h(6));
    x += w;
  }
  return new Float32Array(a);
}

/**
 * The bend of a lip, px by px. A lane goes on the way the water came, rounds the edge within `bend` px and ends straight down over its own px column. The
 * bank on the left looking down the water stays the left one, so water that comes from the side has its long way round on the outside.
 * @param {ArrayLike<number>} f where it arrives: x, y, dir x, dir y, its width there @param {number} x0 the first px column of the fall @param {number} width
 * @param {number} bend @param {ArrayLike<number>} group columns with one number begin to fall on one row
 * @returns y the first row of the fall, `top` rows under it by column, `most` px of the longest lane; and by px: X, Y, its column C, the px it has COME from the
 *   bed and those it has to go until it falls, S (<= 0), Q 0..1 through the bend, N -1..1 from bank to bank
 */
function bendOf(f, x0, width, bend, group) {
  const m = Math.hypot(f[2], f[3]) || 1, ux = f[2] / m, uy = f[3] / m, aside = Math.abs(ux) >= 0.35, wide = f[4], P = new Float64Array(6);
  /** lane n: its start, its corner, its end */
  const lane = (/** @type {number} */ n) => {
    P[0] = f[0] - (uy * n * wide) / 2; P[1] = f[1] + (ux * n * wide) / 2; P[4] = x0 + ((1 - n) * width) / 2;
    const go = aside ? Math.max(0, Math.min(4 * (wide + width + bend), (P[4] - P[0]) / ux)) : bend / 2;
    P[2] = P[0] + ux * go; P[3] = P[1] + uy * go; P[5] = P[3] + (aside ? bend : bend / 2);
  };
  /** along it in steps of a quarter px; its length */
  const walk = (/** @type {((x: number, y: number, s: number, q: number) => void) | null} */ visit) => {
    const go = Math.hypot(P[2] - P[0], P[3] - P[1]), turn = Math.min(go, bend), kx = P[2] - ux * turn, ky = P[3] - uy * turn, a = Math.ceil((go - turn) * 4), b = Math.ceil((turn + bend) * 4) + 1;
    let s = 0, lx = P[0], ly = P[1];
    for (let i = 0; i <= a + b; i++) {
      const q = i <= a ? 0 : (i - a) / b, r = 1 - q, k = a ? Math.min(1, i / a) : 1;
      const x = q > 0 ? r * r * kx + 2 * r * q * P[2] + q * q * P[4] : P[0] + (kx - P[0]) * k, y = q > 0 ? r * r * ky + 2 * r * q * P[3] + q * q * P[5] : P[1] + (ky - P[1]) * k;
      s += Math.hypot(x - lx, y - ly); lx = x; ly = y;
      if (visit) visit(x, y, s, q);
    }
    return s;
  };
  const end = new Int32Array(width), top = new Int32Array(width), len = new Float32Array(width), /** @type {Map<number, number[]>} */ px = new Map();
  let most = 0;
  /** is it a px of the bed? */
  const lies = (/** @type {number} */ X, /** @type {number} */ Y) => { const ax = X + 0.5 - f[0], ay = Y + 0.5 - f[1]; return ax * ux + ay * uy <= 0.5 && Math.abs(ay * ux - ax * uy) <= wide / 2 + 1e-6; };
  for (let c = 0; c < width; c++) { lane(1 - (2 * c + 1) / width); end[c] = Math.round(P[5]); len[c] = walk(null); for (let k = 0; k < 4 * wide && lies(x0 + c, end[c]); k++) end[c]++; }
  for (let c = 0; c < width; c++) { top[c] = end[c]; for (let k = 0; k < width; k++) if (group[k] === group[c]) top[c] = Math.max(top[c], end[k]); }
  const y = Math.min(...top), J = 4 * Math.ceil(Math.max(wide, width));
  for (let j = 0; j < J; j++) {
    const n = (2 * j + 1) / J - 1, c = Math.max(0, Math.min(width - 1, Math.floor(((1 - n) / 2) * width)));
    lane(n);
    const L = walk(null);
    walk((lx, ly, s, q) => {
      const X = Math.floor(lx), Y = Math.floor(ly), k = X - x0;
      const ax = X + 0.5 - f[0], ay = Y + 0.5 - f[1], falls = k >= 0 && k < width;
      // (not the px of the bed and of what lies under it, nor those of the fall; as far as it runs straight its edge is that of the bed)
      if (lies(X, Y) || (falls ? Y >= top[k] : ax * ux + ay * uy <= 0.5) || (q === 0 && Math.abs(ay * ux - ax * uy) > wide / 2 + 1e-6)) return;
      // (its own are the px whose middle it runs over, not those it only touches)
      const d = (lx - X - 0.5) ** 2 + (ly - Y - 0.5) ** 2, id = Y * 16384 + X, was = px.get(id);
      if (d < 0.1 && (!was || d < was[0])) { px.set(id, [d, X, Y, c, s - L, q, n, s]); most = Math.max(most, s); }
    });
  }
  // (columns that wait for the lowest of their strand)
  for (let c = 0; c < width; c++) for (let Y = end[c]; Y < top[c]; Y++) { const id = Y * 16384 + x0 + c; if (!px.has(id)) px.set(id, [0, x0 + c, Y, c, Y + 0.5 - top[c], 1, 1 - (2 * c + 1) / width, len[c]]); }
  const all = [...px.values()].sort((p, q) => p[2] - q[2] || p[1] - q[1]), of = (/** @type {number} */ i) => all.map((p) => p[i]);
  return { y, top: top.map((v) => v - y), most: Math.ceil(Math.max(most, ...len)) + 1, n: all.length, COME: Float32Array.from(of(7)), X: Int32Array.from(of(1)), Y: Int32Array.from(of(2)), C: Int32Array.from(of(3)), S: Float32Array.from(of(4)), Q: Float32Array.from(of(5)), N: Float32Array.from(of(6)), outer: aside ? Math.sign(ux) : 0 };
}

/** ticks a thread remembers in a game: the wind and the flow of its last 8.5 s */
const MEMORY = 512;
/** the past of a thread at HQ[0] s, into HQ: px the wind has carried the air since the start, how much was poured, how hard it gusted */
const HQ = new Float64Array(4);

/**
 * Over an edge and down (the header). What left the lip s seconds ago has fallen speed * s + gravity * s² / 2 px, and the wind since then has carried a
 * thread aside.
 * @param {{ from?: ArrayLike<number>, width?: number, onto?: any, drop?: number, speed?: number, gravity?: number, flow?: number | ((t: number) => number) | Record<string, any>, rate?: number,
 *   lip?: boolean | number | { bend?: number, crest?: number, colors?: number[] }, sheet?: boolean | { strand?: ArrayLike<number>, beat?: number, fray?: number, loose?: number },
 *   thread?: boolean | number | { len?: number, waver?: number, wind?: number, swell?: number, side?: number }, streaks?: boolean | { gap?: number, len?: number, speed?: number },
 *   flare?: number, drops?: false | Record<string, any>, alpha?: number,
 *   rolls?: { edge: number[][], dir?: number, fan?: number, fall?: number, run?: number, squash?: number, size?: ArrayLike<number>, where?: ((x: number, y: number) => boolean) | null } }} o
 */
export const fall = (o) => ({ ...o, make: fallKit });

fallKit.way = 'fall';
fallKit.uses = 'mat glow ramp lit splash hz z plane';
fallKit.lengths = ['width', 'drop', 'speed', 'gravity', 'lip', 'lip.bend', 'sheet.strand', 'thread', 'thread.len', 'thread.waver', 'streaks.gap', 'streaks.len', 'streaks.speed', 'flare', 'drops.speed', 'drops.gravity', 'drops.wander', 'drops.area',
  'rolls.fall', 'rolls.run', 'rolls.size'];
fallKit.specks = ['drops.size'];

/** @param {any} o @param {import('./shared.js').Common} q @returns {any} */
function fallKit(o, q) {
  OPTIONS(o);
  if (o.rolls) return rollKit(o, q);
  if (!(o.from?.length >= 2)) throw new Error('fall: needs `from`: [x, y, width], or what end() of a bed gives; or `rolls`: { edge }');
  const U = q.S.k, TQ = o.thread === undefined || o.thread === null || o.thread === false ? null : typeof o.thread === 'object' ? o.thread : typeof o.thread === 'number' ? { len: o.thread } : {};
  const come = o.from.length > 3 && o.lip !== false ? o.from : null, side = TQ ? TQ.side ?? -1 : 0, from = come;
  const LQ = o.lip === undefined || o.lip === null || o.lip === false ? (come ? {} : null) : typeof o.lip === 'object' ? o.lip : typeof o.lip === 'number' ? { bend: o.lip } : {}, g$ = glowOf(q.glow, GLOW), at = come ? [] : o.from;
  THREAD(TQ); LIP(LQ); LIGHT(g$.light);
  const width = Math.max(1, Math.round(o.width ?? (at.length === 3 ? at[2] : undefined) ?? (from && from[4] > 0 ? from[4] : TQ ? 2 : 4))), edge = Math.round(at[1] ?? from[1]);
  // the px in which it rounds the edge (deep water that comes from the side needs the longer way), and the fall beside the lower corner of the bed's end, or under it
  const bend = LQ ? Math.max(1, LQ.bend ?? Math.max(Math.min(4 * U, 1.4 + 0.35 * width), from && from[4] * 1.5 > width && Math.abs(from[2]) > Math.abs(from[3]) ? from[4] + 1.5 : 0)) : 0, gm = from ? Math.hypot(from[2], from[3]) || 1 : 1, gx = from ? from[2] / gm : 0, gw = from && from[4] > 0 ? from[4] : width, low = from ? from[0] - (Math.sign(gx) * ((from[3] / gm) * gw - Math.max(0, (Math.abs(from[3]) / gm) * gw - width))) / 2 : 0;
  const x = Math.round(/** @type {number} */ (at[0] ?? (Math.abs(gx) < 0.35 ? from[0] + (gx * bend) / 2 - (width & 1) / 2 : (gx > 0 ? Math.floor(low) + 1 : Math.ceil(low) - 1 - width) + (width >> 1)))), x0 = x - (width >> 1);
  const rate = o.rate ?? (TQ ? 10 : 18), g = o.gravity ?? 520 * U, v0 = o.speed ?? (from && from[7] > 0 ? from[7] : 30 * U), emis = g$.emis ? g$.emis[g$.emis.length - 1] / 255 : 0;
  const ramp = q.colors && q.colors.length ? Array.from(q.colors).reverse() : PALE, streak = ramp[0], body = ramp[Math.min(1, ramp.length - 1)];      // (light to dark in here)
  // what it lands on: a medium is touched, a ground is only met. A level opens and shuts it
  const onto = o.onto ?? null, water = onto && typeof onto.touch === 'function' ? onto : null, ground = onto && !water ? groundOf(onto) : null, moves = typeof o.onto === 'function', tap = typeof o.flow === 'function' || (o.flow && typeof o.flow === 'object') ? levelOf(o.flow) : null;
  const alpha = o.alpha ?? (emis > 0 || from ? 1 : 0.8), L = g$.light ?? null, Li = L ? L.intensity ?? 1 : 0;
  const STY = { blend: /** @type {'alpha'} */ ('alpha'), lit: q.lit ?? emis <= 0, gain: 1 + emis * 1.5, z: q.z ?? 0, air: false, on: null, absorb: 1, ramp: q.ramp ?? null, thin: 0, parallax: null };
  const S = new Float32Array(17), stat = new Float32Array(2), TO = createTouches(), RS = new Uint32Array(1), whole = o.drop ?? 160 * U;
  RS[0] = instSeed(x, edge, q.seed ?? 0) | 1;
  const SQ = knobs(o.sheet) ?? {}, SH = o.sheet ? strandsOf(width, whole, RS[0], SQ) : null, loose = SQ.loose ?? 0;
  // the lip. GROUP: the strand of each px column; what falls begins under the bend, and `drop` is counted from the edge
  const GROUP = new Int32Array(width);
  for (let c = 0, k = 0; c < width; c++) { if (SH) while (k + STRAND < SH.length && SH[k + STRAND] <= c) k += STRAND; GROUP[c] = SH ? k : TQ ? 0 : c; }
  const B = LQ ? bendOf(from ? [from[0], from[1], from[2], from[3], from[4] > 0 ? from[4] : width] : [x0 + width / 2, edge - 0.5, 0, 1, width], x0, width, bend, GROUP) : null;
  const y = B ? B.y : edge, drop = B ? whole - (y - edge) : whole;
  SHEET(SQ);
  const L0 = L ? { x, y, color: L.color, intensity: 0, radius: L.radius ?? 48 * U, kind: 'spark', gi: 0 } : null;
  const L1 = L ? { x, y, color: L.color, intensity: 0, radius: Math.round((L.radius ?? 48 * U) * 1.3), kind: 'spark', gi: L.gi ?? 0.3 } : null;
  const n4 = ramp.length - 1, DICE = SH || TQ ? Float32Array.from({ length: 256 }, (_, i) => hash2(i, 7, RS[0])) : null;   // one throw per mark
  const crest = ramp[0], glint = ramp[Math.min(1, n4)], fill = ramp[Math.min(2, n4)], dim = ramp[n4];
  // the dashes: their pace is that of the fall, against the one the 96 px/s belong to
  const dq = o.streaks === false ? null : knobs(o.streaks) ?? {}, gap = Math.max(1, dq && dq.gap ? dq.gap : 12), dashLen = Math.max(1, Math.round(dq && dq.len ? dq.len : 5));
  const pace = dq && dq.speed !== undefined ? dq.speed : DASH_V * (fallTime(30 * U, 520 * U, 160 * U) / fallTime(v0, g, 160 * U));
  STREAKS(dq);
  // what it leaves where it lands: drawn by the clock, or a burst of the pool; a loop and a plane have no pool and draw the crown
  const drawn = isDrawn(q.splash), foot = q.splash === false ? null : landingOf(drawn ? q.splash : 'crown', null, { colors: [body, streak], sty: STY, alpha }, new Map([[JSON.stringify(STY), STY]]));
  const cycle = foot ? Math.max(...(foot.any ?? [foot]).map((/** @type {any} */ e) => (e.mark === 'crown' ? 0.4 : e.life * 1.5))) : 1;
  S[P_FLOW] = Math.max(0, Math.min(1, tap ? tap(0) : o.flow ?? 1)); S[P_LAND] = y + drop; S[P_HEAD] = S[P_TAIL] = S[P_LY] = y; S[P_HV] = S[P_TV] = v0; S[P_FROM] = 1e9; S[P_TILL] = -1e9;
  let [ps, em] = /** @type {any[]} */ ([null, null]);
  let tDrop = -1, tSpray = -1, wet = false;
  const ALL = Float64Array.of(fallTime(v0, g, drop), Math.sqrt(v0 * v0 + 2 * g * drop), 0);      // s from the lip to where it lands; px/s there; the last dt
  const jitter = () => { RS[0] ^= RS[0] << 13; RS[0] ^= RS[0] >>> 17; RS[0] ^= RS[0] << 5; return (RS[0] % width) - (width >> 1); };
  // a fall that gets wider: from band to band every px column moves aside by whole px (AWAY), quickly at first (ROWS: where a band begins)
  const flare = Math.max(0, o.flare ?? 0), bands = Math.round(flare * 2), ROWS = new Int32Array(bands + 1), AWAY = new Int32Array(bands * (width + 1));
  for (let i = 0; i < AWAY.length; i++) { const v = ((2 * (i % (width + 1))) / width - 1) * flare * ((Math.floor(i / (width + 1)) + 0.5) / bands); AWAY[i] = Math.sign(v) * Math.round(Math.abs(v)); }
  /** rows a to b of the columns p .. p + w of the fall */
  const slab = (/** @type {any} */ fx, /** @type {number} */ p, /** @type {number} */ w, /** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c) => {
    if (b <= a) return;
    if (!bands) { fx.rect(x0 + p, a, w, b - a, c, alpha); return; }
    for (let i = 0; i < bands; i++) {
      const r0 = Math.max(a, y + ROWS[i]), r1 = Math.min(b, y + ROWS[i + 1]), l = AWAY[i * (width + 1) + p];
      if (r1 > r0) fx.rect(x0 + p + l, r0, w + AWAY[i * (width + 1) + p + w] - l, r1 - r0, c, alpha);
    }
  };
  // what the lip needs by px column: how deep the water is there; the px under the bend its foam ends at (more than 0: a finger down the fall), how fast that edge moves
  const deep = from && from[6] ? Math.max(-1, Math.min(1, from[6])) : 0, foam = LQ ? LQ.crest ?? 1 : 0, DEEP = new Float32Array(width).fill(1), REACH = new Float32Array(width), EDGE = new Float32Array(width), BEAT = new Float32Array(width * 2), FOAM = new Int32Array(width);
  // and by px of the bend: its colour, and whether the crest may lie there
  const TONE = new Int32Array(B ? B.n : 0), CREST = new Uint8Array(B ? B.n : 0);
  if (B) {
    const come = LQ && LQ.colors && LQ.colors.length ? LQ.colors : null, own = SH ? fill : body, starts = new Float32Array(width), wider = from && from[4] > 0 ? width / from[4] : 1;
    // (water that comes from the side and falls edge on to us has the light on its outside only; the more its fall turns to face us, the more of it)
    const shaded = (/** @type {number} */ n) => B.outer !== 0 && n * B.outer > 1.1 * wider - 1;
    for (let c = 0; c < width; c++) {
      const n = 1 - (2 * c + 1) / width, h = (/** @type {number} */ k) => hash2(GROUP[c], 20 + k, RS[0]), h1 = h(1), h2 = h(2);
      DEEP[c] = n < deep ? (n + 1) / (deep + 1) : (1 - n) / (1 - deep);
      REACH[c] = foam <= 0 || shaded(n) ? -1e3 : bend * foam * (h1 < 0.35 ? 0.6 + 1.5 * h2 : h1 < 0.75 ? 0.1 + 0.5 * h2 : -0.35 * h2);
      starts[c] = 0.05 + 0.5 * h(3); BEAT[c * 2] = 0.35 + 0.6 * h(4); BEAT[c * 2 + 1] = h(5); FOAM[c] = h(6) < 0.35 ? glint : crest;
    }
    for (let i = 0; i < B.n; i++) {
      const c = B.C[i], n = B.N[i], q = B.Q[i], fresh = q < 0.3 || B.COME[i] < 1.5;      // (as it came: until the bend begins, and on the px beside the bed)
      TONE[i] = fresh && come ? come[n < -0.4 ? 0 : n > 0.4 ? come.length - 1 : (come.length - 1) >> 1] : TQ && side !== 0 ? (c === (side < 0 ? 0 : width - 1) ? streak : body) : SH && !fresh && SH[GROUP[c] + 2] ? dim : own;
      // (1: the crest may lie here; 2: many columns still share few px, their marks would be noise)
      CREST[i] = q >= starts[c] && !shaded(n) ? 1 : q < 0.3 && wider > 1.5 ? 2 : 0;
    }
  }
  /** The bend, as far as the water has come and not yet gone: runs of one colour, row by row. A mark that is on its way to the fall is where it was w seconds before. */
  function lipNow(/** @type {any} */ fx) {
    const t = HERE[1], T = HERE[2], vd = HERE[3], b = /** @type {NonNullable<typeof B>} */ (B), s = SH, low = 1 - S[P_WIDE], swing = Math.min(1.2, bend * 0.25 * foam);
    let rx = 0, ry = 0, rw = 0, rc = -1;
    for (let c = 0; c < width; c++) EDGE[c] = REACH[c] + swing * Math.sin(TAU * ((T > 0 ? (t / T) * Math.max(1, Math.round(T * BEAT[c * 2])) : t * BEAT[c * 2]) + BEAT[c * 2 + 1]));
    fx.style(STY);
    for (let i = 0; i < b.n; i++) {
      const c = b.C[i], w = b.S[i], come = b.COME[i];
      let col = -1;
      if (come <= S[P_LH] && come >= S[P_LT] && DEEP[c] > low) {
        let hit = 0;                                             // 1: in a mark; 2: in a bright one
        if (CREST[i] === 2) hit = 0;
        else if (s) {
          const k = GROUP[c], n = T > 0 ? Math.max(1, Math.round(T / s[k + 5])) : 0, per = n ? T / n : s[k + 5], u = t / per + s[k + 6] - w / (v0 * s[k + 4] * per), j = Math.floor(u);
          if (u - j <= 0.42) { const h = /** @type {Float32Array} */ (DICE)[((n ? ((j % n) + n) % n : j) * 5 + k * 11) & 255]; hit = h < 0.26 ? 2 : h < 0.86 ? 1 : 0; }
        } else if (dq && !TQ && (c & 1) === 0 && (((w - t * vd - c * 5) % gap) + gap) % gap < dashLen) hit = 2;
        col = CREST[i] === 1 && w < EDGE[c] ? (hit === 1 ? glint : hit === 2 ? crest : FOAM[c]) : hit === 2 ? crest : hit ? glint : TONE[i];
      }
      if (col === rc && b.Y[i] === ry && b.X[i] === rx + rw) { rw++; continue; }
      if (rc >= 0) fx.rect(rx, ry, rw, 1, rc, alpha);
      rx = b.X[i]; ry = b.Y[i]; rw = 1; rc = col;
    }
    if (rc >= 0) fx.rect(rx, ry, rw, 1, rc, alpha);
    fx.style(FX_OFF);
  }
  /** the first row of a px column; whether the water is too low to run in it */
  const under = (/** @type {number} */ c) => (B ? y + B.top[c] : y), dry = (/** @type {number} */ c) => B !== null && DEEP[c] <= 1 - S[P_WIDE];
  /** the foam that hangs over the bend into the fall, down to row `yb` */
  const fingers = (/** @type {any} */ fx, /** @type {number} */ yb) => {
    for (let c = 0; c < width; c++) {
      if ((c > 0 && GROUP[c] === GROUP[c - 1]) || EDGE[c] < 0.5 || dry(c)) continue;
      slab(fx, c, c + 1 < width && GROUP[c + 1] === GROUP[c] ? 2 : 1, under(c), Math.min(yb, under(c) + Math.round(EDGE[c])), FOAM[c]);
    }
  };
  /** where the column lands: the water line, else the collider's surface under the spout, else y + drop */
  function probe(/** @type {{ surfaceY: (x: number, y: number) => number } | null} */ col) {
    let land = y + drop;
    // (one cut through has a line at rest; one looked at from above is met `drop` px down, where you say)
    const row = !water ? 0 : water.w > 0 ? (x >= water.x && x < water.x + water.w ? water.y : 0) : o.drop === undefined ? water.surfaceY(x, y + 2) : land;
    if (row > y && row < Infinity) land = row;
    // (a scene's collider holds the ledge it runs over as well: 2 px under the lip are not looked at. A row you name has none)
    else if (col) { const gap = moves || typeof o.onto === 'number' ? 0 : 2, sy = col.surfaceY(x, y + gap); if (sy > y + gap && sy < Infinity) land = sy; }
    S[P_LAND] = land; kit.bounds[3] = land - kit.bounds[1] + 10; ALL[0] = fallTime(v0, g, Math.max(0, land - y)); ALL[1] = Math.sqrt(v0 * v0 + 2 * g * Math.max(0, land - y)); spread(land);
  }
  /** the bands of a fall that lands on row `land` */
  const spread = (/** @type {number} */ land) => { for (let i = 0; i <= bands && bands; i++) ROWS[i] = i < bands ? Math.round((land - y) * (i / bands) ** 2) : 1 << 20; };
  spread(y + drop);
  /** Strand k from row `end` on, come apart: clots that get shorter and rarer on their way to the foot. */
  function clots(/** @type {any} */ fx, /** @type {number} */ k, /** @type {number} */ end, /** @type {number} */ ya, /** @type {number} */ yb) {
    const t = HERE[1], T = HERE[2], s = /** @type {Float32Array} */ (SH), D = /** @type {Float32Array} */ (DICE), p = s[k + 5] * 0.5, n = T > 0 ? Math.max(1, Math.round(T / p)) : 0, per = n ? T / n : p;
    const v = v0 * s[k + 4], a = g * s[k + 4] * 0.5, u = t / per + s[k + 6] * 3, y1 = under(s[k]);
    let i = Math.floor(u), age = (u - i) * per;
    for (; ; age += per, i--) {
      const low = y1 + Math.round(v * age + a * age * age), f = Math.max(0, Math.min(1, (low - end) / Math.max(1, yb - end))), old = Math.max(0, age - per * (0.95 - 0.6 * f)), high = y1 + Math.round(v * old + a * old * old);
      if (high >= yb) break;
      const h = D[((n ? ((i % n) + n) % n : i) * 7 + k * 5 + 3) & 255];
      if (low <= end || h <= 0.4 * f) continue;
      // (a wide one is round at both ends)
      const w = h > 0.8 && s[k + 1] > 1 ? s[k + 1] - 1 : s[k + 1], r0 = Math.max(high, end, ya), r1 = Math.min(low, yb), c = h > 0.72 ? glint : s[k + 2] ? dim : fill, cut = w > 2 && r1 - r0 > 2 ? 1 : 0;
      slab(fx, s[k], w, r0 + (high > end ? cut : 0), r1 - cut, c);
      if (cut) { slab(fx, s[k] + 1, w - 2, r1 - 1, r1, c); if (high > end) slab(fx, s[k] + 1, w - 2, r0, r0 + 1, c); }
    }
  }
  /** The strands and the marks that run down them: a mark is `y = v t + g t² / 2` at two moments, so it stretches as it falls. */
  function sheet(/** @type {any} */ fx, /** @type {number} */ ya, /** @type {number} */ yb, /** @type {number} */ t, /** @type {number} */ T) {
    const s = /** @type {Float32Array} */ (SH), H = yb - y;
    for (let k = 0; k < s.length; k += STRAND) {
      if (dry(s[k])) continue;
      let end = yb - s[k + 3];
      if (loose > 0) { end = Math.min(end, yb - Math.round(loose * H * (0.35 + 0.65 * /** @type {Float32Array} */ (DICE)[(k * 3 + 9) & 255]))); clots(fx, k, Math.max(end, under(s[k])), ya, yb); }
      slab(fx, s[k], s[k + 1], Math.max(ya, under(s[k])), end, s[k + 2] ? dim : fill);
    }
    if (B && ya === y) fingers(fx, yb);
    for (let k = 0; k < s.length; k += STRAND) {
      if (dry(s[k])) continue;
      const y = under(s[k]), n = T > 0 ? Math.max(1, Math.round(T / s[k + 5])) : 0, per = n ? T / n : s[k + 5], v = v0 * s[k + 4], a = g * s[k + 4] * 0.5, u = t / per + s[k + 6];
      let i = Math.floor(u), age = (u - i) * per;
      for (; ; age += per, i--) {
        // (where the strands come apart the marks get shorter too)
        const f = loose > 0 ? Math.max(0, Math.min(1, 1 - (H - v * age - a * age * age) / (loose * H))) : 0, old = Math.max(0, age - per * 0.42 * (1 - 0.7 * f)), top = v * old + a * old * old;
        if (top >= H) break;
        const y0 = Math.max(ya, y + Math.round(top)), y1 = Math.min(yb, y + Math.round(v * age + a * age * age) + 1);
        const h = /** @type {Float32Array} */ (DICE)[((n ? ((i % n) + n) % n : i) * 5 + k * 11) & 255];
        if (y1 > y0 && h < 0.86) slab(fx, s[k], h > 0.5 && s[k + 1] > 1 ? s[k + 1] - 1 : s[k + 1], y0, y1, h < 0.26 ? crest : glint);
      }
    }
    if (ya === y && !B) fx.rect(x0, y, width, 1, glint, alpha);
  }
  /** landing e at the px (px, py): in the kit's own style, or its own */
  const splashAt = (/** @type {any} */ fx, /** @type {any} */ e, /** @type {number} */ px, /** @type {number} */ py, /** @type {number} */ i, /** @type {number} */ stage, /** @type {number} */ size, /** @type {number} */ variant) => {
    if (e.sty !== STY) fx.style(e.sty);
    if (stage < 0) drawRest(fx, e, px, py, i, 0, streak, Math.min(2, width), 1);
    else { const c = Math.min(stage * 3, e.tones.length - 3); drawSplash(fx, e.mark, px, py, stage, e.sized ? e.near : size, variant, 0, e.tones[c], e.tones[c + 1], e.tones[c + 2], e.al[0], e.al[1]); }
    if (e.sty !== STY) fx.style(STY);
  };
  /** the foot by the clock: a few places, each with one landing after another, each somewhere else (a game: from when it landed to when it stopped) */
  function splashes(/** @type {any} */ fx, /** @type {number} */ yb) {
    const t = HERE[1], T = HERE[2], m = foot.places || Math.max(2, Math.min(24, Math.round(width / 3))), n = T > 0 ? Math.max(1, Math.round(T / cycle)) : 0;
    for (let i = 0; i < m; i++) {
      const u = (n ? (t / T) * n : t / cycle) + i * 0.382, k = Math.floor(u), f = u - k, h = Math.imul((n ? k % n : k) * 97 + i * 13 + 7, 0x9e3779b1) >>> 0;
      if (!n && (t - f * cycle < S[P_FROM] || t - f * cycle > S[P_TILL])) continue;
      const e = foot.any ? foot.any[(h >>> 13) % foot.any.length] : foot;
      if (e.share >= 0 && (h >>> 3 & 1023) >= e.share * 1024) continue;
      const lies = e.fn || e.mark === 'rest', stage = lies ? -1 : Math.floor(f * ((cycle * 60) / HELD[e.mark]));
      LAND[0] = f * cycle;
      if (lies ? LAND[0] >= e.life : stage >= SPLASH_MARKS[e.mark]) continue;
      splashAt(fx, e, x0 - 1 - e.sx + ((h >>> 9) % (width + 2 + 2 * e.sx)), yb - 1 - e.sy + ((h >>> 17) % (2 * e.sy + 1)), (n ? k % n : k) * m + i, stage, h >>> 31, (h >>> 5) & 3);
    }
  }

  // ---- a thread. What its water met on the way: per tick, px the wind has blown since the start, how much was poured, how hard it gusted
  // (T4: its length, waver, share of the wind, swell; the s in which it goes 10 px half way down, one swing of the waver, so honey swings slowly)
  const T4 = TQ ? Float64Array.of(TQ.len ?? 18 * U, TQ.waver ?? 1, TQ.wind ?? 0.12, TQ.swell ?? 0, (10 * U) / Math.max(1, Math.sqrt(v0 * v0 + g * (TQ.len ?? 18 * U)))) : null, per = 1 / Math.max(0.01, rate);
  let AIR = new Float64Array(TQ ? MEMORY : 0), POUR = new Float32Array(TQ ? MEMORY : 0), GUSTS = new Float32Array(TQ ? MEMORY : 0), wind = /** @type {any} */ (null), loopT = -1, tick = 0;
  const WO = new Float32Array(2), BLOWN = new Float64Array(2);      // px the wind has blown by the last tick (a loop: in one round); how hard it gusts, as the liquid feels it: a quarter of a second behind
  /** the wind at the lip, px/s, into HQ[1], and how hard it gusts, 0..1, into HQ[3] */
  const blow = () => {
    HQ[1] = HQ[3] = 0;
    if (!wind) return;
    const q = kit.plane ? wind.open ?? wind : wind, full = Math.abs(q.gust || 0); q.sample(x, y, WO); HQ[1] = WO[0];
    HQ[3] = Math.min(1, Math.abs(WO[0] - (q.baseX || 0)) / (full > 0 ? full : 30 * U));
  };
  /** in a loop all of it is known beforehand */
  const remember = (/** @type {LiveCtx} */ ctx) => {
    loopT = ctx.v[CLOOP]; wind = ctx.wind; tick = 0; BLOWN[0] = BLOWN[1] = 0;
    const n = loopT > 0 ? Math.round(loopT * 60) : MEMORY;
    AIR = new Float64Array(n); POUR = new Float32Array(n); GUSTS = new Float32Array(n);
    if (!(loopT > 0) || !wind) return;
    const was = wind.time;
    for (let i = -n; i < n; i++) {               // (a round before, so that the lag is the same at both ends)
      wind.time = (i < 0 ? i + n : i) / 60; blow(); BLOWN[1] += (HQ[3] - BLOWN[1]) * 0.07;
      if (i >= 0) { AIR[i] = BLOWN[0]; BLOWN[0] += HQ[1] / 60; GUSTS[i] = BLOWN[1]; }
    }
    wind.time = was;
  };
  const past = () => {
    const n = AIR.length, i = Math.floor(HQ[0] * 60) | 0, f = HQ[0] * 60 - i;
    if (loopT > 0) {
      let a = i % n, round = (i - a) / n | 0;
      if (a < 0) { a += n; round--; }
      const A = AIR[a], B = a + 1 === n ? BLOWN[0] : AIR[a + 1];
      HQ[1] = round * BLOWN[0] + A + (B - A) * f; HQ[2] = S[P_FLOW]; HQ[3] = GUSTS[a];
    } else {
      // (before the first tick nothing was poured; what is older than the memory counts as its oldest)
      const a = Math.max(tick - n + 1, Math.min(tick, i)), b = Math.min(tick, a + 1), A = AIR[((a % n) + n) % n], B = AIR[((b % n) + n) % n];
      HQ[1] = A + (B - A) * f; HQ[2] = i < 0 || a < 0 ? 0 : POUR[a % n]; HQ[3] = a < 0 ? 0 : GUSTS[a % n];
    }
  };
  /** px aside of what left the lip at HQ[0] and has fallen d px, now that the wind has blown HQ[1] of `here` px, into HQ[1] */
  const aside = (/** @type {number} */ d) => {
    const T = loopT, D = /** @type {Float32Array} */ (DICE), W = /** @type {Float64Array} */ (T4), m = T > 0 ? Math.max(1, Math.round(T / W[4])) : 0, u = HQ[0] / (m ? T / m : W[4]), i = Math.floor(u), f = u - i, e = f * f * (3 - 2 * f);
    const a = D[((m ? ((i % m) + m) % m : i) * 7 + 3) & 255], b = D[((m ? (((i + 1) % m) + m) % m : i + 1) * 7 + 3) & 255];
    HQ[1] = Math.round(W[2] * (HERE[0] - HQ[1]) + W[1] * (1 + 1.5 * HQ[3]) * 2 * (a + (b - a) * e - 0.5) * (d < 6 ? d / 6 : 1));
  };
  const HERE = new Float64Array(4);              // what the wind has blown by now; the time; the loop (0: none); px/s of the dashes
  /** h rows of it from row d under the lip on, dx px aside, w px wide: a light edge on one side, the body behind it */
  const bar = (/** @type {any} */ fx, /** @type {number} */ d, /** @type {number} */ h, /** @type {number} */ dx, /** @type {number} */ w) => {
    if (h <= 0) return;
    const e = w > 1 || side === 0 ? 0 : 1;
    if (w > 1 || side === 0) fx.rect(x0 + dx + (side < 0 ? 1 : 0), y + d, side === 0 ? w : w - 1, h, body, alpha);
    if (side !== 0) fx.rect(x0 + dx + (e || side < 0 ? 0 : w - 1), y + d, 1, h, streak, alpha);
  };
  /** the thread, its drops and what they leave on row `yb` */
  function threadNow(/** @type {any} */ fx, /** @type {number} */ yb) {
    const t = HERE[1], T = loopT, W = /** @type {Float64Array} */ (T4), H = yb - y, n = T > 0 ? Math.max(1, Math.round(T / per)) : 0, P = n ? T / n : per, all = ALL[0], stay = foot ? foot.life : 0;
    HQ[0] = t; past(); HERE[0] = HQ[1];
    // whole, row by row; rows that stand alike go in one
    let end = 0, from = 0, dx = 0, w = width;
    for (let d = 0; d <= H; d++) {
      const s = g > 0 ? (Math.sqrt(v0 * v0 + 2 * g * d) - v0) / g : d / v0;
      HQ[0] = t - s; past();
      const more = 1 + W[3] * HQ[3], on = d < H && d < W[0] * HQ[2] * more, w1 = more > 1.5 ? width + 1 : width;
      if (on) aside(d);
      if (!on || HQ[1] !== dx || w1 !== w) { bar(fx, from, d - from, dx, w); from = d; dx = HQ[1] | 0; w = w1; }
      if (!on) { end = d; break; }
    }
    // broken: a drop leaves the lip every P s, none quite on the beat
    for (let k = Math.floor(t / P) + 1; ; k--) {
      const q = n ? ((k % n) + n) % n : k, t0 = (k - 0.5 * /** @type {Float32Array} */ (DICE)[(q * 5 + 1) & 255]) * P, s = t - t0;
      if (s > all + stay + P || (!n && t0 < -P)) break;
      if (s < 0) {
        // (nothing hangs there: the next one swells at the lip before it lets go)
        const swells = Math.min(0.6 * P, 0.7);
        if (W[0] < 2 && s > -swells && S[P_FLOW] > 0 && S[P_LVL] > 0.05) bar(fx, 0, s > -0.45 * swells ? 2 : 1, 0, s > -0.75 * swells ? width : 1);
        continue;
      }
      HQ[0] = t0; past();
      if (HQ[2] < 0.05) continue;
      if (s < all) {
        const d = Math.floor(v0 * s + 0.5 * g * s * s), v = v0 + g * s;
        if (d < end) continue;
        const len = Math.max(1, Math.min(6 * U, 2 + v / (90 * U), 0.7 * v * P)) | 0, top = Math.max(end, d - len + 1);
        aside(d); bar(fx, top, Math.min(H, d + 1) - top, HQ[1] | 0, width);
        continue;
      }
      if (!foot || !(drawn || T > 0 || kit.plane)) continue;
      const h = Math.imul(q * 97 + 7, 0x9e3779b1) >>> 0, e = foot.any ? foot.any[(h >>> 13) % foot.any.length] : foot;
      LAND[0] = s - all;
      if (LAND[0] >= e.life || (h >>> 3 & 1023) >= (e.share >= 0 ? e.share : 4 * P) * 1024) continue;
      const lies = e.fn || e.mark === 'rest', stage = lies ? -1 : Math.floor((LAND[0] * 60 + 1e-6) / HELD[e.mark]);
      const now = HERE[0]; HQ[0] = t0 + all; past(); HERE[0] = HQ[1]; HQ[0] = t0; past(); aside(H); HERE[0] = now;      // (it stays where it came down)
      splashAt(fx, e, x + (HQ[1] | 0) + ((h >>> 9) % 3) - 1, yb - 1, q, stage, h >>> 31, (h >>> 5) & 3);
    }
  }
  /** what of it comes down between t - dt and t in a loop of T s (in a game: arrive() and the foot of the column) */
  const lands = (/** @type {LiveCtx} */ ctx) => {
    const t = ctx.v[CT], dt = ALL[2], T = ctx.v[CLOOP];
    if (!(dt > 0) || S[P_ON] !== 1) return;
    if (T4) {
      const n = Math.max(1, Math.round(T / per)), P = T / n, all = ALL[0];
      for (let k = Math.floor((t - all) / P), e = k + 1; k <= e; k++) {
        const q = ((k % n) + n) % n, a = t - all - (k - 0.5 * /** @type {Float32Array} */ (DICE)[(q * 5 + 1) & 255]) * P;
        if (a >= 0 && a < dt - 1e-9) TO.add(x, S[P_LAND], ALL[1], width);
      }
      return;
    }
    const n = Math.max(1, Math.round(rate * 0.5 * S[P_FLOW] * T)), u = (t / T) * n, k = Math.floor(u + 1e-9);
    if (k !== Math.floor(((t - dt) / T) * n + 1e-9)) TO.add(x0 + Math.floor(hash2(((k % n) + n) % n, 41, RS[0]) * width), S[P_LAND], ALL[1]);
  };
  /** @type {any} */
  const kit = {
    kind: 'fall', bounds: new Float32Array([x0 - 10, y - 2, width + 20, drop + 12]), count: 1, reactive: false, stat,
    lit: !!L, x, y, state: S,
    /** Is the px in it now? @param {number} wx @param {number} wy */
    solidAt(wx, wy) { return wy < S[P_HEAD] && wy >= kit.surfaceY(wx); },
    /** the row it hangs from now at x, at or below y; Infinity: none @param {number} wx @param {number} [wy] */
    surfaceY(wx, wy = -Infinity) { return S[P_ON] === 1 && wx >= x0 && wx < x0 + width && wy < S[P_HEAD] && S[P_TAIL] < S[P_HEAD] ? Math.max(wy, S[P_TAIL]) : Infinity; },
    /** What is in it goes down with it. @param {number} _x @param {number} _y @param {any} out */
    at(_x, _y, out) { out[0] = 0; out[1] = 0; },
    /** px/s it falls with there @param {number} wx @param {number} wy @param {any} out */
    vel(wx, wy, out) { out[0] = 0; out[1] = kit.solidAt(wx, wy) ? Math.sqrt(v0 * v0 + 2 * g * Math.max(0, wy - y)) : 0; },
    /** Something gets into it: it is only told on. @param {number} wx @param {number} wy @param {number} v px/s @param {number} [w] px */
    touch(wx, wy, v, w = 1) { if (!kit.solidAt(wx, wy)) return false; TO.add(wx, wy, v, w); return true; },
    /** Open or close the pour: 0 = dry, 1 = full. @param {number} k */
    flow(k) { S[P_FLOW] = Math.max(0, Math.min(1, k)); if (em) { em.active = S[P_FLOW] > 0; em.rate = rate * S[P_FLOW]; } },
    /** Out of the update range (the manager calls it): the loose drops stop; the next update starts them again. */
    sleep() { if (em) em.active = false; },
    /** world y the column lands at (after the first update) */
    get landY() { return S[P_LAND]; },

    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      TO.clear();
      if (tap) kit.flow(tap(ctx.v[CT]));
      const loop = ctx.v[CLOOP] > 0, flow = S[P_FLOW];
      if ((S[P_TICK]++ & 31) === 0 || moves) probe(ground ?? ctx.collider);
      const land = S[P_LAND];
      S[P_LVL] += (flow - S[P_LVL]) * Math.min(1, 6 * dt);
      if (T4 && (ctx.v[CLOOP] !== loopT || ctx.wind !== wind)) remember(ctx);
      if (loop) {                                // a loop holds the full column: no head, no tail, no particles (drawFx splashes its foot)
        S[P_ON] = flow > 0 ? 1 : 0; S[P_HEAD] = land; S[P_TAIL] = y; S[P_LVL] = flow; S[P_LY] = y + (land - y) * 0.4;
        S[P_LH] = B && flow > 0 ? B.most : 0; S[P_LT] = 0; S[P_WIDE] = flow;
        ALL[2] = dt; lands(ctx);                  // (a number handed over by itself would be boxed)
      } else {
        let open = flow > 0;
        if (B) {                                 // the lip fills first, and the fall ends when it has run dry (what comes after waits for the last of it to land)
          const more = flow > 0 && !(S[P_ON] === 1 && S[P_TAIL] > y);
          if (more) { S[P_WIDE] = S[P_LVL]; S[P_LT] = 0; }
          if (more || S[P_LH] > 0) S[P_LH] = Math.min(B.most, S[P_LH] + v0 * dt);
          if (flow <= 0 && S[P_LH] > 0) { S[P_LT] += v0 * dt; if (S[P_LT] >= B.most) S[P_LH] = S[P_LT] = 0; }
          open = S[P_LH] >= B.most;
        }
        if (open && S[P_ON] === 0) { S[P_ON] = 1; S[P_HEAD] = y; S[P_HV] = v0; S[P_LY] = y; }
        if (S[P_ON] === 1) {
          if (S[P_HEAD] < land) { S[P_HV] += g * dt; S[P_HEAD] = Math.min(land, S[P_HEAD] + S[P_HV] * dt); } else S[P_HEAD] = land;
          if (open) { S[P_TAIL] = y; S[P_TV] = v0; }
          else { S[P_TV] += g * dt; S[P_TAIL] += S[P_TV] * dt; if (S[P_TAIL] >= land) { S[P_ON] = 0; S[P_HEAD] = S[P_TAIL] = y; } }
        }
        const landed = S[P_ON] === 1 && S[P_HEAD] >= land;
        S[P_LY] = landed ? Math.max(y + (land - y) * 0.4, S[P_LY] - 60 * dt) : S[P_HEAD];
        if (landed) { if (!wet) S[P_FROM] = ctx.v[CT]; S[P_TILL] = ctx.v[CT]; }
        wet = landed;
        if (T4 && dt > 0) {
          tick++; blow(); BLOWN[0] += HQ[1] * dt; BLOWN[1] += (HQ[3] - BLOWN[1]) * 0.07;
          const i = tick % AIR.length; AIR[i] = BLOWN[0]; GUSTS[i] = BLOWN[1]; POUR[i] = open ? Math.max(0.2, S[P_LVL]) : 0;
        }
        if (ps !== ctx.particles) {              // first tick with these particles: the loose drops and the spray
          ps = ctx.particles; em = null;
          if (ps) {
            const fall = (-v0 + Math.sqrt(v0 * v0 + 2 * g * (land - y))) / g, glow = emis > 0 ? { emissive: emis, blend: /** @type {'add'} */ ('add') } : {};
            // (over water the drops all fall alike and live exactly the fall: they end on the line without a collider)
            const how = water && land === water.y ? { spread: 0, speed: v0, life: fall } : { spread: 14, speed: /** @type {[number, number]} */ ([v0 * 0.6, v0 * 1.4]), life: fall + 0.4 };
            const loose = !T4 && o.drops !== false;
            if (loose) tDrop = ps.define({ row: DRIP, rate, colors: [streak, body], area: [width, 2], gravity: g, ...how, ...glow, ...(o.drops || {}) });
            tSpray = drawn || q.splash === false ? -1 : q.splash === undefined || q.splash === true ? ps.define({ row: SPRAY, colors: [streak, body], ...glow }) : burstType(q.splash, 'spray', SPRAY, ps, ctx, [streak, body], true, 'createMedium: splash');
            if (loose) { em = ps.emitter(tDrop, x, y); em.rate = rate * flow; }
          }
        }
        if (em && em.active !== (flow > 0)) em.active = flow > 0;   // (awake again after sleep())
        if (T4) arrive(dt, land);
        else if (landed && flow > 0) {          // the foot of the column: spray, and ripples on what it lands on
          S[P_ACC] += rate * S[P_LVL] * dt * 0.5;
          while (S[P_ACC] >= 1) {
            S[P_ACC] -= 1;
            const jx = x + jitter();
            if (tSpray >= 0) ps.burst(tSpray, jx, land - 2, 1, -90);
            if (water) water.touch(jx, land, 26);
            TO.add(jx, land, ALL[1]);
          }
        }
        if (ps && tSpray >= 0 && ps.touched) {                 // loose drops that died on the collider: a fleck of spray each second one
          const H = ps.touches;
          for (let r = 0, q = 0; r < ps.touched; r++, q += 4) if (ps.touchedBy[r] === tDrop && (r & 1) === 0) ps.burst(tSpray, H[q], H[q + 1] - 1, 1, -90);
        }
      }
      const step = S[P_ON] === 1 ? Math.round(S[P_LVL] * 8) : 0;
      if (step !== S[P_STEP]) {                  // light in eighths: a store only when the step changes
        S[P_STEP] = step;
        if (L0 && L1) { L0.intensity = Li * step / 8; L1.intensity = Li * step / 8; }
      }
      stat[0] = S[P_ON] === 1 ? pace * dt : 0;
    },

    /** @param {any} fx @param {LiveCtx} ctx */
    drawFx(fx, ctx) {
      const T = ctx.v[CLOOP], t0 = ctx.v[CT], t = T > 0 ? t0 - Math.floor(t0 / T) * T : t0, clock = foot && rate > 0 && (T > 0 || drawn || !!kit.plane);
      const vd = T > 0 ? Math.max(1, Math.round(pace * T / gap)) * gap / T : pace;
      HERE[1] = T4 && !(T > 0) ? tick / 60 : t; HERE[2] = T; HERE[3] = vd;
      if (B && S[P_LH] > 0) lipNow(fx);
      if (T4) {
        if (T > 0 && S[P_ON] !== 1) return;
        fx.style(STY); threadNow(fx, Math.round(S[P_LAND]) | 0); fx.style(FX_OFF);
        return;
      }
      if (S[P_ON] !== 1) {                       // dry; what it left last is still there for a moment
        if (clock && T <= 0 && t - S[P_TILL] < cycle) { fx.style(STY); splashes(fx, Math.round(S[P_LAND]) | 0); fx.style(FX_OFF); }
        return;
      }
      const ya = Math.round(S[P_TAIL]) | 0, yb = Math.round(S[P_HEAD]) | 0;
      if (yb <= ya) return;
      fx.style(STY);
      if (SH) sheet(fx, ya, yb, t, T);
      else if (B) { for (let c = 0; c < width; c++) if (!dry(c)) slab(fx, c, 1, Math.max(ya, under(c)), yb, body); if (ya === y) fingers(fx, yb); }
      else slab(fx, 0, width, ya, yb, body);
      for (let s = 0; s < width && !SH && dq; s += 2) {       // every other px column carries bright dashes that run down
        const off = (t * vd + s * 5) % gap, top = under(s);
        for (let yy = top + off - gap; yy < yb && !dry(s); yy += gap) slab(fx, s, 1, Math.max(ya, top, Math.round(yy)) | 0, Math.min(yb, Math.round(yy) + dashLen) | 0, streak);
      }
      if (clock) splashes(fx, T > 0 ? yb : Math.round(S[P_LAND]) | 0);
      fx.style(FX_OFF);
    },

    /** @param {any} r @returns {number} lights submitted */
    lights(r) {
      if (!L0 || !L1 || S[P_STEP] === 0 || (kit.plane && kit.plane.behind)) return 0;
      L0.y = Math.round(S[P_LY]) | 0;
      r.addLight(L0);
      if (S[P_HEAD] < S[P_LAND]) return 1;
      L1.y = (Math.round(S[P_LAND]) | 0) - 3;
      r.addLight(L1);
      return 2;
    },

    reset() {
      const f = S[P_FLOW]; kit.sleep(); TO.clear(); S.fill(0); S[P_FLOW] = f; S[P_LAND] = y + drop; S[P_HEAD] = S[P_TAIL] = S[P_LY] = y; S[P_HV] = S[P_TV] = v0; S[P_FROM] = 1e9; S[P_TILL] = -1e9; loopT = -1; wet = false;
      if (L0 && L1) L0.intensity = L1.intensity = 0;
    },
  };
  /** a game: the drops of a thread that came down in this tick: a burst, a ripple */
  const arrive = (/** @type {number} */ dt, /** @type {number} */ land) => {
    if (!(dt > 0)) return;
    const now = tick / 60, all = ALL[0];
    for (let k = Math.floor((now - all) / per) - 1, e = k + 3; k <= e; k++) {
      const t0 = (k - 0.5 * /** @type {Float32Array} */ (DICE)[(k * 5 + 1) & 255]) * per, a = now - all - t0;
      if (a < 0 || a >= dt - 1e-9) continue;
      HQ[0] = t0; past(); if (HQ[2] < 0.05) continue;
      HERE[0] = BLOWN[0]; aside(land - y);
      if (tSpray >= 0 && ps) ps.burst(tSpray, x + HQ[1], land - 2, 2, -90);
      if (water) water.touch(x + HQ[1], land, 18);
      TO.add(x + HQ[1], land, ALL[1], width);
    }
  };
  if (T4) { const p = 10 + Math.ceil(2.5 * T4[1] + T4[2] * 90 * U * Math.min(4, fallTime(v0, g, drop))); kit.bounds[0] = x0 - p; kit.bounds[2] = width + p * 2; }
  if (flare > 0) { kit.bounds[0] -= Math.ceil(flare); kit.bounds[2] += 2 * Math.ceil(flare); }
  if (B && B.n) {
    const b = kit.bounds, l = Math.min(b[0], Math.min(...B.X) - 2), r = Math.max(b[0] + b[2], Math.max(...B.X) + 3), u = Math.min(b[1], B.Y[0] - 2);
    b[3] += b[1] - u; b[0] = l; b[1] = u; b[2] = r - l;
  }
  if (onto) probe(ground);
  return TO.on(onPlane(kit, q.plane, x, y));
}

const smooth = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/**
 * Lumps that roll: born along an edge, they tumble down, break up into patches and lace, and die. Drawn over whatever lies there (runs of px through the
 * batch), so what is under them can be any kit or none.
 * @param {any} o @param {import('./shared.js').Common} q @returns {any}
 */
function rollKit(o, q) {
  const c = o.rolls;
  ROLLING(o); ROLLS(c);
  if (!c.edge || c.edge.length < 2) throw new Error('fall: rolls need `edge`: two or more points [x, y], from left to right');
  if (!q.colors || q.colors.length < 2) throw new Error('createMedium: fall({ rolls }) needs `colors`: two or more palette colours of foam from dark to light');
  const { S } = q, lip = c.edge, colors = q.colors, N = colors.length, dir = ((c.dir ?? 90) * Math.PI) / 180, fan = ((c.fan ?? 0) * Math.PI) / 180, fall = c.fall ?? S.len(8), run = c.run ?? S.len(26), all = fall + run, sq = clamp(c.squash ?? 0.5, 0.05, 1), speed = o.speed ?? S.len(46), size = c.size ?? [S.len(8), S.len(5)];
  const seed = instSeed(Math.round(lip[0][0]), Math.round(lip[0][1]), q.seed ?? 0) & 0xffff, hz0 = clamp(q.hz ?? 15, 1, 60), TW = 128, tap = o.flow === undefined || typeof o.flow === 'number' ? null : levelOf(o.flow);
  /** how much of it comes, 0 … 1 */ let open = tap ? 0 : clamp(o.flow ?? 1, 0, 1);
  // every px it can cover: how far along the lip it was born, how far it has come. Thrown forward from the lip, the shortest way wins
  const px = new Map(); let len = 0; const cut = [0]; for (let i = 1; i < lip.length; i++) cut.push((len += Math.hypot(lip[i][0] - lip[i - 1][0], lip[i][1] - lip[i - 1][1])));
  for (let u = 0, k = 1; u <= len; u += 0.5) {
    while (k < cut.length - 1 && u > cut[k]) k++;
    const f = (u - cut[k - 1]) / (cut[k] - cut[k - 1] || 1), ax = lip[k - 1][0] + (lip[k][0] - lip[k - 1][0]) * f, ay = lip[k - 1][1] + (lip[k][1] - lip[k - 1][1]) * f, turn = dir + fan * (1 - (2 * u) / len), cx = Math.cos(turn), cy = Math.sin(turn), end = all * (0.72 + 0.5 * valueNoise(u / 9, 1.5, seed));
    for (let d = (fall < 6 ? 3.6 : 1.2) * valueNoise(u / 3.4, 9.5, seed); d <= end; d += 0.45) { const m = Math.max(0, d - fall), x = Math.round(ax + cx * (Math.min(d, fall) + m)), y = Math.round(ay + cy * (Math.min(d, fall) + m * sq)), key = (y + 4096) * 16384 + x + 4096, was = px.get(key); if (was === undefined || d < was[1]) px.set(key, [u, d, end]); }
  }
  const keys = [...px.keys()].sort((a, b) => a - b).filter((k) => !c.where || c.where((k % 16384) - 4096, Math.floor(k / 16384) - 4096)), n = keys.length, X = new Int16Array(n), Y = new Int16Array(n), TU = new Uint8Array(n), TV = new Float32Array(n), KEEP = new Float32Array(n), BASE = new Float32Array(n), WAY = new Float32Array(n);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (let i = 0; i < n; i++) {
    const [u, d, end] = /** @type {number[]} */ (px.get(keys[i])), f = d / end; X[i] = (keys[i] % 16384) - 4096; Y[i] = Math.floor(keys[i] / 16384) - 4096; x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); y0 = Math.min(y0, Y[i]); y1 = Math.max(y1, Y[i]);
    // it slows down on its way, so its lumps crowd together
    TU[i] = Math.round(u) & (TW - 1); TV[i] = (-all * 1.5 * Math.log(Math.max(0.05, 1 - (0.66 * d) / all))) / 1; const g = clamp((d - fall) / Math.max(1, end - fall), 0, 1), edge = smooth(0, 5, u) * smooth(0, 5, len - u);
    WAY[i] = 1 - (0.66 * d) / all; KEEP[i] = (1.12 - 1.02 * g ** 0.75) * (0.55 + 0.45 * edge); BASE[i] = 0.84 - 0.3 * f - (d < fall ? (0.16 * d) / Math.max(1, fall) : 0.05);
  }
  // how thick it is and how its lumps are lit, on a sheet that runs with it and comes round once in the loop
  let tall = 0, stepPx = 0, steps = 0, HZT = hz0, loopT = -1, at = -1, TH = new Float32Array(0), LI = new Float32Array(0);
  function weave(/** @type {number} */ T) {
    loopT = T; HZT = stepRate(hz0, T); steps = T > 0 ? Math.max(1, Math.round(T * HZT)) : 0; at = -1; const cells = Math.max(6, Math.round((T > 0 ? speed * T : 512) / size[1]));
    tall = Math.round(cells * size[1]); stepPx = T > 0 ? tall / steps : speed / HZT; TH = new Float32Array(tall * TW); LI = new Float32Array(tall * TW);
    const wide = Math.max(3, Math.round(TW / size[0])), cell = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ q, /** @type {number} */ m) => hash2(((x % (wide * m)) + wide * m) % (wide * m), ((y % (cells * m)) + cells * m) % (cells * m), seed + q);
    const soft = (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ q, /** @type {number} */ m) => { const a = Math.floor(u), b = Math.floor(v); let f = u - a, g = v - b; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const p = cell(a, b, q, m), r = cell(a, b + 1, q, m), t = p + (cell(a + 1, b, q, m) - p) * f; return t + (r + (cell(a + 1, b + 1, q, m) - r) * f - t) * g; };
    for (let y = 0; y < tall; y++) for (let x = 0; x < TW; x++) {
      const u = (x / TW) * wide, v = (y / tall) * cells, p = u + 1.2 * (soft(u, v, 1, 1) - 0.5), q = v + 1.1 * (soft(u, v, 2, 1) - 0.5);
      TH[y * TW + x] = 0.6 * (1 - Math.abs(2 * soft(p, q, 3, 1) - 1)) + 0.4 * soft(p * 2, q * 2, 4, 2);
    }
    for (let y = 0; y < tall; y++) for (let x = 0; x < TW; x++) LI[y * TW + x] = TH[((y + 1) % tall) * TW + x] - TH[((y + tall - 1) % tall) * TW + x] + 0.5 * (TH[y * TW + ((x + 1) & (TW - 1))] - TH[y * TW + ((x + TW - 1) & (TW - 1))]);
  }
  const RUN = new Int16Array(n * 4), ON = new Uint8Array(n), OF = new Map(keys.map((k, i) => [k, i])), stat = new Float32Array(2), TO = createTouches(), style = makeStyle({ z: q.z ?? 0.45, occ: 0, outline: null, ...(q.mat ? { mat: materialId(q.mat) } : {}) }); let m = 0;
  const pxAt = (/** @type {number} */ x, /** @type {number} */ y) => OF.get((Math.floor(y) + 4096) * 16384 + Math.floor(x) + 4096) ?? -1;
  function turnTo(/** @type {number} */ t, /** @type {number} */ T) {
    if (T !== loopT) weave(T);
    const u = T > 0 ? t - Math.floor(t / T) * T : t, k = T > 0 ? Math.floor((u / T) * steps + 1e-6) % steps : Math.max(0, Math.floor(t * HZT + 1e-6)); stat[0] = 0; if (k === at) return;
    at = k; const sh = Math.floor(k * stepPx + 1e-6) % tall, level = open = tap ? tap(k / HZT) : open; m = 0; let was = -1;
    for (let i = 0; i < n; i++) {
      let v = Math.round(TV[i]) - sh; v %= tall; if (v < 0) v += tall;
      const j = v * TW + TU[i], th = TH[j]; let c = -1;
      if (th > 1 - KEEP[i] * level) { const e = (BASE[i] + LI[j] * 2.3 + (th - 0.5) * 0.7) * N; c = e <= 0 ? 0 : e >= N ? N - 1 : e | 0; }
      ON[i] = c >= 0 ? 1 : 0;
      if (c >= 0 && was === c && RUN[m * 4 - 3] === Y[i] && RUN[m * 4 - 4] + RUN[m * 4 - 2] === X[i]) RUN[m * 4 - 2]++;
      else if (c >= 0) { RUN[m * 4] = X[i]; RUN[m * 4 + 1] = Y[i]; RUN[m * 4 + 2] = 1; RUN[m * 4 + 3] = c; m++; }
      was = c;
    }
    stat[0] = m;
  }
  /** @type {any} */
  const kit = {
    kind: 'fall', bounds: new Float32Array([x0, y0, x1 - x0 + 1, y1 - y0 + 1]), count: n, reactive: false, stat,
    time(/** @type {number} */ t, T = Math.max(0, loopT)) { turnTo(t, T); },
    update(/** @type {number} */ _dt, /** @type {LiveCtx} */ ctx) { TO.clear(); turnTo(ctx.v[CT], Math.max(0, ctx.v[CLOOP])); },
    /** Open or close it: 0 dry, 1 full. @param {number} k */
    flow(k) { k = clamp(k, 0, 1); if (k !== open) { open = k; at = -1; } },
    /** Is there a lump on that px now? @param {number} x @param {number} y */
    solidAt(x, y) { const i = pxAt(x, y); return i >= 0 && ON[i] === 1; },
    /** the first row at or below y with a lump on it; Infinity: none @param {number} x @param {number} [y] */
    surfaceY(x, y = y0) { for (let v = Math.max(y0, Math.floor(y)); v <= y1; v++) if (kit.solidAt(x, v)) return Math.max(y, v); return Infinity; },
    /** @param {number} _x @param {number} _y @param {any} out */
    at(_x, _y, out) { out[0] = 0; out[1] = 0; },
    /** px/s a lump there goes with @param {number} x @param {number} y @param {any} out */
    vel(x, y, out) { const i = pxAt(x, y), v = i < 0 || ON[i] === 0 ? 0 : speed * WAY[i]; out[0] = v * Math.cos(dir); out[1] = v * Math.sin(dir); },
    /** Something gets into it: it is only told on. @param {number} x @param {number} y @param {number} v px/s @param {number} [w] px */
    touch(x, y, v, w = 1) { if (!kit.solidAt(x, y)) return false; TO.add(x, y, v, w); return true; },
    draw(/** @type {any} */ b, /** @type {LiveCtx} */ _ctx, /** @type {number} */ pass) { if (pass !== 0) return; b.style(style); for (let i = 0; i < m; i++) b.rect(RUN[i * 4], RUN[i * 4 + 1], RUN[i * 4 + 2], 1, colors[RUN[i * 4 + 3]]); },
    reset() { at = -1; TO.clear(); },
  };
  onPlane(kit, q.plane, lip[0][0], lip[0][1]);
  turnTo(0, 0);
  return TO.on(kit);
}
