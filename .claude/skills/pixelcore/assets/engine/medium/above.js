// @ts-check
// medium/above — a way of medium.js: FROM ABOVE, LOOKED INTO. The bottom shows, darker the deeper it lies, and moves with the ripples; nets of light run
// over it; patches of sky lie on top; what touches it leaves rings, what floats throws its shadow on the bottom. Calm without being asked.
//
//   const pond = createMedium({ way: above({ area: [[60, 40], [210, 30], [260, 120], [90, 150]], bed: { colors: PEBBLES } }), row: POND, colors: TEAL });
//   registerPalette('day', buildPalette({ ramps: [GRASS, …], colors: pond.palette }));                                // the bottom as it is seen through it
//   bakeScene({ …, stages: [ground, pond.stage, banks] });                                                            // after the ground it lies in
//   life.add(pond);                                                                                                   // life.drawFx draws it
//
// above({ ... })   px of your frame; a name in a group is given alone: bed: { colors: PEBBLES }
//   area       where it lies, world px: an outline [[x, y], …] (closed by itself), { box: [x, y, w, h] }, { ellipse: [x, y, rx, ry] }, or a box
//              with where: (x, y) => bool
//   bank       { run 44: px from it to full depth (0: upright walls), curve: the outline is a smooth line through its points, ragged 0: px it wanders,
//              wet 3: px of it that are dark with moisture, rim: { colors, w 6, cell 16 } a kerb round it }
//   depth 20   px from the surface to the bottom · clear 14: px in which the bottom loses two thirds of its light
//   bed        { colors: its ramp (null: what the stages before painted there stays, and only sinks), body: the step it sits on, pattern: a Pattern
//              (paint/form-material.js) or { kind, cell }, uneven 0 … 1: how much shallower it lies in places, paint(pb): paints what lies on it, in the
//              ramps of more: [ramp, …] }
//   wall       { high 12: px of the far wall one sees under its rim, for run 0, drop 0: px the surface stands under the rim, colors, pattern, body }
//   sky        { colors [dim, bright]: what lies on it (the two lightest), cover .1: share of the surface that shows it, held whatever the size,
//              patch [58, 13]: how long and high its patches are, edge .4: share of the rim that glints }
//   waves      { bend 1: px the bottom shifts at most, ripple 1: how long they are }
//   net        true or { alpha .32, color, cell [30, 22], width 1, grain .42, period 7 } the net of light, for a bottom under a sun
//   lamps      [{ x, y, rx 26, ry 34, colors: [dim, bright] }] a lamp over it: its light lies there in pieces
//   drops      { every: s between two in 100 x 100 px, r 7, life .7 } rain, rising fish: rings at any place, a function of the time
//   shade      { alpha .5, azimuth 125, elevation 50 }: the shadows on the bottom, which way and how far they fall
//   squash 1   how round a ring is: 1 from straight above, .5 for a floor seen at a slant · layer 'surface', name: of its stage
// Of createMedium: colors: [0] the deep, the last the brightest glint · pace · hz 10 (held evenly: core/period.js stepRate) · z: of the ground (Z.WALL)
//
// HANDS OUT, beside ground, push and touches (at() takes a second t behind out, for a page that asks ahead)
//   carry(thing, { lift 1, wake 0 }) → let go()   thing: { x, y } in world px and one of stamp() (a body, body/fromAbove.js), art (a sprite with a pivot,
//                              createPart), r: [rx, ry]. Its shadow lies on the bottom from then on; lift: px over the surface, less than 0 under it.
//                              wake: px wide: it draws a wake while it moves. What leaps says how high it is, thing.lift or pose.lift
//                              (such a body does): its shadow goes farther off, and meanwhile it leaves no wake
//   depthAt(x, y) · through(ramp, depth)   a ramp (or { name: ramp }) as it looks at that depth: for a fish, weed, a coin. Draw them at z.under
//   z { under, top }           depths for what swims in it and what floats on it · palette, stage, paint(pb)
// Bodies that move in it (life.actor), blows and particles that end in it (a type with report: true) make rings by themselves; touch(x, y, 60) is one.
//
// LOOPS   A function of the time, but for touch() (take drops, or createStitch) and the wake of a live thing: give carry() `at: (t, out) => {}`, its
// place at second t and in out[2] the px it is up; without it a loop draws none, and says so.
// LIMITS   On the play plane, on ground at one depth. What lies in it is bent and netted, never tinted by itself: through(). What stands round it is
// not mirrored.

import { clamp, hexToOklab, oklabToHex, TAU } from '../core/math.js';
import { takes } from '../core/options.js';
import { stepRate } from '../core/period.js';
import { createTouches } from '../core/plugs.js';
import { hash2, valueNoise } from '../core/rng.js';
import { CCAMX, CCAMY, CLOOP, CT, CVH, CVW, DSTRIDE, D_BODY, D_IMPACT } from '../live/core.js';
import { F_AGE, Q_AIR, Q_LINE, FEEL, F_X, F_Y, Q_GROUND, F_LATE, F_REST, Q_ROW, cueReached } from '../live/cue.js';
import { zToByte, Z } from '../gfx/depth.js';
import { maskSurface } from '../world/bake.js';
import { shapeFn } from '../paint/form-shape.js';
import { formFlat, formPlane } from '../paint/form-frame.js';
import { paintSurface } from '../paint/form-surface.js';
import { patternOf } from '../paint/form-material.js';
import { knobs } from './shared.js';

const OPTIONS = takes('above', 'area bank depth clear bed wall sky waves net lamps drops shade squash layer name');
const BANK = takes('above: bank', 'run curve ragged wet rim'), BOTTOM = takes('above: bed', 'colors body pattern uneven paint more'), WALL = takes('above: wall', 'high drop colors pattern body');
const SKY = takes('above: sky', 'colors cover patch edge'), RIPPLES = takes('above: waves', 'bend ripple'), NET = takes('above: net', 'alpha color cell width grain period');
const SHADOW = takes('above: shade', 'alpha azimuth elevation'), DROPS = takes('above: drops', 'every r life');

/** depths in bytes under the ground: the skin of the water, what swims in it, the bottom in three steps down */
const SKIN = 1, SWIM = 2, BED = 3, TINTS = 5, NODE = 8, TOUCH = 40, REC = 4;
const COS = Float32Array.from({ length: 1024 }, (_, i) => Math.cos((i / 1024) * TAU));
/** dir (degrees, 0 right, 90 down), px from crest to crest, px a second, weight; and how far apart its bends lie */
const WAVES = [[72, 36, 8, 0.62], [121, 23, 6.5, 0.42], [28, 15, 5, 0.3]], PATCHES = [[86, 1, 3.6, 1], [99, 1.7, 4.4, 0.8], [74, 0.62, 2.6, 0.55]];
const RUNS = new WeakMap();

/** the outline of a sprite as rects from its pivot @param {any} art @returns {number[]} */
function runsOf(art) {
  let R = RUNS.get(art); if (R) return R;
  const [px, py] = art.pivot ?? [art.w >> 1, art.h >> 1]; R = [];
  for (let y = 0; y < art.h; y++) for (let x = 0; x < art.w;) {
    if (!art.aux[(y * art.w + x) * 4]) { x++; continue; }
    let e = x; while (e < art.w && art.aux[(y * art.w + e) * 4]) e++;
    const n = R.length; if (n && R[n - 4] === x - px && R[n - 2] === e - x && R[n - 3] + R[n - 1] === y - py) R[n - 1]++; else R.push(x - px, y - py, e - x, 1);
    x = e;
  }
  RUNS.set(art, R);
  return R;
}
/** an ellipse as rects @param {number} rx @param {number} ry */
function discRuns(rx, ry) {
  const R = []; for (let y = -Math.round(ry); y <= Math.round(ry); y++) { const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y / (ry + 0.3)) ** 2))); R.push(-w, y, 2 * w + 1, 1); }
  return R;
}
/** a closed smooth line through points, as many more points @param {number[][]} P */
function smoothOutline(P) {
  const n = P.length, out = [];
  for (let i = 0; i < n; i++) { const a = P[(i + n - 1) % n], b = P[i], c = P[(i + 1) % n], d = P[(i + 2) % n]; for (let k = 0; k < 10; k++) { const t = k / 10, t2 = t * t, t3 = t2 * t; out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3))); } }
  return out;
}

/**
 * From above, looked into (the header). Measured with 640 x 360 px of it in view (the scene may be larger):
 * .22 to .29 ms of CPU a tick on the average, 1.1 to 1.6 ms in the one that makes a new picture, 2,300 to 8,200 fx records; 200 x 120 px: .03 ms
 * and 280 to 920. The patches of sky take most of the time (cover 0: .06 ms), the bent bottom 60 to 85 % of the records (bend 0: none), the net
 * is two. To make: 10 to 40 ms, 70 to 120 for a scene of 1920 x 1080; to paint 40 to 50. 25 to 47 colours.
 * @param {{ area: number[][] | { box?: ArrayLike<number>, ellipse?: ArrayLike<number>, where?: (x: number, y: number) => boolean }, depth?: number, clear?: number,
 *   bank?: { run?: number, curve?: boolean, ragged?: number, wet?: number, rim?: { colors?: ArrayLike<number>, w?: number, cell?: number } | null },
 *   bed?: { colors?: ArrayLike<number> | null, body?: number, pattern?: any, uneven?: number, paint?: (pb: any, kit: any) => void, more?: ArrayLike<number>[] },
 *   wall?: { high?: number, drop?: number, colors?: ArrayLike<number>, pattern?: any, body?: number }, waves?: { bend?: number, ripple?: number },
 *   sky?: { colors?: ArrayLike<number>, cover?: number, patch?: ArrayLike<number>, edge?: number },
 *   net?: boolean | null | { alpha?: number, color?: number, cell?: ArrayLike<number>, width?: number, grain?: number, period?: number },
 *   lamps?: { x: number, y: number, rx?: number, ry?: number, colors?: number[] }[], drops?: { every?: number, r?: number, life?: number } | null,
 *   shade?: { alpha?: number, azimuth?: number, elevation?: number }, squash?: number, layer?: string, name?: string }} o
 */
export const above = (o) => ({ ...o, make: aboveKit });

aboveKit.way = 'above';
aboveKit.uses = 'pace hz z';
aboveKit.lengths = ['depth', 'clear', 'bank.run', 'bank.ragged', 'bank.wet', 'bank.rim.w', 'bank.rim.cell', 'bed.pattern.cell', 'wall.high', 'wall.drop', 'wall.pattern.cell', 'sky.patch', 'waves.bend', 'net.cell', 'drops.r'];
aboveKit.specks = ['net.width'];

/** @param {any} o @param {import('./shared.js').Common} q @returns {any} */
function aboveKit(o, q) {
  OPTIONS(o);
  const { S } = q, bank = o.bank ?? {}, bed = o.bed ?? {}, wa = o.wall ?? {}, sk = o.sky ?? {}, wv = o.waves ?? {}, sh = o.shade ?? {}, net$ = knobs(o.net), dr = knobs(o.drops);
  BANK(bank); BOTTOM(bed); WALL(wa); SKY(sk); RIPPLES(wv); SHADOW(sh); NET(net$); DROPS(dr);
  if (!o.area) throw new Error('above: needs `area`: an outline [[x, y], …], { box }, { ellipse } or { box, where: (x, y) => bool }');
  if (!(q.colors && q.colors.length >= 3)) throw new Error('createMedium: above() needs `colors`, three or more from the deep to its brightest glint');
  if (bed.colors === undefined) throw new Error('above: needs `bed: { colors }`, the ramp of its bottom (null: the bottom is painted by a stage before this one)');
  const water = Array.from(q.colors, Number), NW = water.length, sky = sk.colors ?? [water[NW - 2], water[NW - 1]], floor = bed.colors ? Array.from(bed.colors, Number) : null, wallRamp = wa.colors ? Array.from(wa.colors, Number) : floor ?? water;
  const seed = q.seed ?? 1, run = bank.run ?? S.len(44), depth = Math.max(0.5, o.depth ?? S.len(20)), clear = Math.max(0.5, o.clear ?? S.len(14)), wall = run > 0 ? 0 : Math.round(wa.high ?? S.len(12)), drop = run > 0 ? 0 : Math.round(wa.drop ?? 0);
  const wet = bank.wet ?? S.len(3), rim = bank.rim ? { ramp: bank.rim.colors ?? wallRamp, w: Math.round(bank.rim.w ?? S.len(6)), cell: bank.rim.cell ?? S.len(16) } : null, squash = o.squash ?? 1, hz = q.hz ?? 10, pace = q.pace ?? 1;
  const zF = zToByte(q.z ?? Z.WALL), at = (/** @type {number} */ under) => (zF + under) / 255;
  const kz = { azimuth: 125, elevation: 50, ...sh }, kt = Math.tan((clamp(kz.elevation, 8, 88) * Math.PI) / 180), SX = -Math.cos((kz.azimuth * Math.PI) / 180) / kt, SY = Math.sin((kz.azimuth * Math.PI) / 180) / kt;

  // ---- where it lies: its box, a px each, and how far each px is from the bank ----------------------------------------------------------------
  const pts = Array.isArray(o.area) ? (bank.curve ? smoothOutline(o.area) : o.area) : null, el = o.area.ellipse, bx = o.area.box, rag = bank.ragged ?? 0;
  if (!pts && !el && !bx) throw new Error('above: `area` is an outline [[x, y], …], { ellipse } or { box: [x, y, w, h], where }');
  const X0 = Math.floor(pts ? Math.min(...pts.map((/** @type {number[]} */ q) => q[0])) : el ? el[0] - el[2] : bx[0]) - 2 - Math.ceil(rag), Y0 = Math.floor(pts ? Math.min(...pts.map((/** @type {number[]} */ q) => q[1])) : el ? el[1] - el[3] : bx[1]) - 2 - Math.ceil(rag);
  const W = Math.ceil(pts ? Math.max(...pts.map((/** @type {number[]} */ q) => q[0])) : el ? el[0] + el[2] : bx[0] + bx[2]) + 2 + Math.ceil(rag) - X0, H = Math.ceil(pts ? Math.max(...pts.map((/** @type {number[]} */ q) => q[1])) : el ? el[1] + el[3] : bx[1] + bx[3]) + 2 + Math.ceil(rag) - Y0;
  const has = (/** @type {number} */ x, /** @type {number} */ y) => {
    if (rag) { const a = valueNoise(x / 17 + 3, y / 17, seed + 11) - 0.5, b = valueNoise(x / 17, y / 17 + 7, seed + 12) - 0.5; x += a * 2.6 * rag; y += b * 2.6 * rag; }
    if (pts) { let on = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const p = pts[i], q = pts[j]; if (p[1] > y !== q[1] > y && x < ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]) + p[0]) on = !on; } return on; }
    if (el) return ((x - el[0]) / el[2]) ** 2 + ((y - el[1]) / el[3]) ** 2 <= 1;
    return x >= bx[0] && y >= bx[1] && x < bx[0] + bx[2] && y < bx[1] + bx[3] && (!o.area.where || o.area.where(x, y));
  };
  const M = new Uint8Array(W * H); let px = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (has(X0 + x + 0.5, Y0 + y + 0.5)) { M[y * W + x] = 1; px++; }
  if (!px) throw new Error('above: no px in `area`');
  const F = maskSurface(M, W, H), LO = new Int32Array(H).fill(W), HI = new Int32Array(H).fill(-1);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (M[y * W + x]) { if (x < LO[y]) LO[y] = x; HI[y] = x; }
  /** px of water over the bottom @param {number} i */
  const deep = (i) => {
    if (!M[i]) return 0;
    const u = bed.uneven ?? 0, n = u > 0 ? 1 - u * valueNoise(((i % W) + X0) / (58 * S.k), ((i / W) | 0) / (40 * S.k) + 3, seed + 4) : 1;
    if (run <= 0) return depth * n;
    const d = clamp((F.dist[i] - 0.5) / run, 0, 1); return depth * n * d * (0.5 + 0.5 * d * (3 - 2 * d)) + 0.4;
  };

  // ---- the look of things through the water ---------------------------------------------------------------------------------------------------------
  // the light that comes back from the water itself: between its two darkest steps, in the hue of its body. Red goes first: the hue turns well before it gets dark
  const D0 = hexToOklab(water[0]), D1 = hexToOklab(water[1]), D2 = hexToOklab(water[Math.min(2, NW - 1)]), DL = D0[0] * 0.6 + D1[0] * 0.4, DA = (D1[1] + D2[1]) * 0.55, DB = (D1[2] + D2[2]) * 0.55;
  /** @type {Map<number, number>} */ const seen = new Map();
  /** a colour under so many px of water @param {number} hex @param {number} under */
  const sunk = (hex, under) => {
    const d = under / clear, q = 1 - Math.exp(-d), c = 1 - Math.exp(-1.8 * d), [L, a, b] = hexToOklab(hex), dark = 1 - 0.35 * q;
    return oklabToHex(L * (1 - 0.1 * c) * (1 - q) + DL * q, (a * (1 - c) + DA * c) * dark, (b * (1 - c) + DB * c) * dark);
  };
  /** the same in one of TINTS steps down to the bottom, close together where it is shallow @param {number} hex @param {number} step */
  const tint = (hex, step) => { const k = hex * 8 + step; let v = seen.get(k); if (v === undefined) seen.set(k, v = sunk(hex, depth * ((step + 0.5) / TINTS) ** 1.5)); return v; };
  const wetOf = (/** @type {number} */ hex) => { const [L, a, b] = hexToOklab(hex); return oklabToHex(L * 0.76, a * 1.08, b * 1.08); };
  // what the net of light makes of the bottom: its lines and its knots, over the middle step at every depth
  const netted = net$ && floor ? Array.from({ length: TINTS }, (_, k) => [0.55, 1].map((g) => { const c = tint(floor[bed.body ?? floor.length >> 1], k), a = (net$.alpha ?? 0.32) * g * (k > 3 ? 0.5 : 1), n = net$.color ?? sky[sky.length - 1]; return [16, 8, 0].reduce((v, s) => v | (Math.min(255, Math.round((((c >> s) & 255) ** 2.2 + a * ((n >> s) & 255) ** 2.2) ** (1 / 2.2))) << s), 0); })).flat() : [];
  const palette = [...new Set([...netted, ...water, ...sky, ...(o.lamps ?? []).flatMap((/** @type {any} */ l) => Array.from(l.colors ?? [])), ...(rim ? Array.from(rim.ramp) : []), ...(run > 0 ? [] : wallRamp),
    ...Array.from({ length: TINTS }, (_, k) => [...(floor ?? []), ...(run > 0 ? [] : wallRamp), .../** @type {any[]} */ (bed.more ?? []).flatMap((r) => Array.from(r, Number))].map((c) => tint(c, k))).flat()])];

  const pat = (/** @type {any} */ p, /** @type {number} */ s) => { if (typeof p === 'function' || !p) return p || null; const { kind, ...laid } = p; return patternOf(kind, { ...laid, cell: p.cell ?? S.len(12), seed: s }); };
  /** Paint it into a buffer in world px: the rim, the wall, the bottom, and all of it as the water shows it @param {import('../gfx/pixelbuf.js').PixelBuf} pb */
  function paint(pb) {
    const Q = /** @type {any} */ (pb), ox = Q.x | 0, oy = Q.y | 0, up = (/** @type {number} */ x, /** @type {number} */ y) => F.up[(y - Y0 + oy) * W + x - X0 + ox], on = (/** @type {number} */ x, /** @type {number} */ y) => { x += ox - X0; y += oy - Y0; return x >= 0 && y >= 0 && x < W && y < H ? M[y * W + x] : 0; };
    if (rim) {
      const w = rim.w, r2 = (w + 0.4) ** 2, ring = shapeFn(X0 - ox - w, Y0 - oy - w, W + 2 * w, H + 2 * w, (x, y) => { if (on(x, y)) return 0; for (let b = -w; b <= w; b++) for (let a = -w; a <= w; a++) if (a * a + b * b <= r2 && on(x + a, y + b)) return 1; return 0; });
      paintSurface(pb, ring, formFlat(), { ramp: rim.ramp, body: Math.max(1, rim.ramp.length - 2), pattern: patternOf('panels', { cell: [rim.cell, rim.cell], seed }), occ: 0, seed }, { z: at(0), ztest: false });
    }
    const box = /** @type {const} */ ([X0 - ox, Y0 - oy, W, H]), face = wall + drop, wallPat = pat(wa.pattern ?? bed.pattern, seed + 3);
    if (floor) paintSurface(pb, shapeFn(...box, (x, y) => (on(x, y) && !(face && up(x, y) <= face) ? 1 : 0)), formFlat(), { ramp: floor, body: bed.body ?? floor.length >> 1, pattern: pat(bed.pattern, seed + 2), wear: 0.25, occ: 0, seed: seed + 2 }, { z: at(BED), ztest: false });
    if (face) paintSurface(pb, shapeFn(...box, (x, y) => (on(x, y) && up(x, y) <= face ? 1 : 0)), formPlane({ axes: [1, 0, 0, 1], normal: [0, 0.5] }), { ramp: wallRamp, body: wa.body ?? wallRamp.length >> 1, pattern: (Fr, Mt) => { const u = up(Fr.x, Fr.y); return (wallPat ? wallPat(Fr, Mt) : 0) - (u <= 2 || u === drop + 1 ? 1 : 0) - (u >= face - 1 ? 2 : 0); }, occ: 0, seed: seed + 3 }, { z: at(BED), ztest: false });
    if (bed.paint) bed.paint(pb, kit);
    const A = Q.albedo, X = Q.aux, bw = Q.w, bh = Q.h, put = (/** @type {number} */ j, /** @type {number} */ c) => { A[j] = c >> 16; A[j + 1] = (c >> 8) & 255; A[j + 2] = c & 255; };
    const wetPx = Math.ceil(wet) + 1;
    for (let y = Y0 - wetPx; y < Y0 + H + wetPx; y++) for (let x = X0 - wetPx; x < X0 + W + wetPx; x++) {
      const bxx = x - ox, byy = y - oy; if (bxx < 0 || byy < 0 || bxx >= bw || byy >= bh) continue;
      const j = (byy * bw + bxx) * 4, u = x - X0, v = y - Y0, inBox = u >= 0 && v >= 0 && u < W && v < H, i = v * W + u; if (!X[j]) continue;
      const c = (A[j] << 16) | (A[j + 1] << 8) | A[j + 2];
      if (inBox && M[i]) {
        const u1 = face ? F.up[i] : 255;
        if (u1 <= drop) { put(j, u1 === drop ? wetOf(c) : c); X[j] = zF; continue; }                         // the dry wall over the water
        const n = (valueNoise(x / 9, y / 7, seed + 5) - 0.5) * 0.9 + (hash2(x, y, seed) - 0.5) * 0.12, d = u1 <= face ? ((u1 - drop) / Math.max(1, wall)) * depth * 0.7 : deep(i), k = clamp(Math.floor((d / depth) ** 0.6667 * TINTS + (d < depth ? n : n * 0.4 - 0.1)), 0, TINTS - 1);
        put(j, tint(c, k)); A[j + 3] = 0; X[j] = zF + BED + Math.min(2, (k * 3 / TINTS) | 0); X[j + 1] = 0;
        const flat = 1 - 0.7 * (k / TINTS); X[j + 2] = 128 + Math.round((X[j + 2] - 128) * flat); X[j + 3] = 128 + Math.round((X[j + 3] - 128) * flat);
      } else if (wet > 0 && !rim) {
        // the bank, dark where the water has been
        let near = 99; if (inBox) near = F.distOut[i]; else { const cu = clamp(u, 0, W - 1), cv = clamp(v, 0, H - 1); near = F.distOut[cv * W + cu] + Math.max(Math.abs(u - cu), Math.abs(v - cv)); }
        if (near <= wet * (0.55 + 0.9 * valueNoise(x / 7, y / 7, seed + 6)) && X[j] >= zF - 1) put(j, wetOf(c));
      }
    }
  }

  // ---- the surface: trains of small waves, whose bends are fixed and whose phase runs with the time ------------------------------------------------
  const GX = Math.ceil(W / NODE) + 2, GY = Math.ceil(H / NODE) + 2, patch = sk.patch ?? [S.len(58), S.len(13)], rk = S.k * (wv.ripple ?? 1);
  /** cycles at each node of a coarse grid @param {number} dir @param {number} l @param {number} sx @param {number} sy @param {number} bend @param {number} s */
  const train = (dir, l, sx, sy, bend, s) => { const kx = Math.cos((dir * Math.PI) / 180) / l, ky = Math.sin((dir * Math.PI) / 180) / l, A = new Float32Array(GX * GY); for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) { const x = X0 + i * NODE, y = Y0 + j * NODE; A[j * GX + i] = 64 + kx * x + ky * y + bend * valueNoise(x / sx + s, y / sy, seed + s); } return A; };
  const ripples = WAVES.map(([d, l], k) => train(d, l * rk, 40 * rk, 34 * rk, 0.9, 20 + k)), skin = PATCHES.map(([d, m], k) => train(d, patch[1] * 1.5 * m, patch[0] * 0.8, patch[1] * 2.2, 1.5, 30 + k)), gate = train(20, 1e9, patch[0] * 2.4, patch[1] * 6, 1.4, 40);
  const DIR = WAVES.map(([d, , , w]) => [Math.cos((d * Math.PI) / 180) * w, Math.sin((d * Math.PI) / 180) * w]);
  const turns = (/** @type {number} */ perS, /** @type {number} */ t, /** @type {number} */ T) => { const c = T > 0 ? (t * Math.max(1, Math.round(perS * T))) / T : t * perS; return c - Math.floor(c); };
  const speedOf = (/** @type {number} */ k) => (WAVES[k][2] * pace) / WAVES[k][1], skinOf = (/** @type {number} */ k) => (PATCHES[k][2] * pace) / (15 * PATCHES[k][1]);
  const WS = PATCHES[0][3] + PATCHES[1][3] + PATCHES[2][3], mix = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c, /** @type {number} */ g) => ((a * PATCHES[0][3] + b * PATCHES[1][3] + c * PATCHES[2][3]) / WS) * 0.62 + g * 0.58;
  // how high the sum must stand for `cover` of the surface to show the sky: read off its own values
  const bar = (() => { const v = /** @type {number[]} */ ([]); for (let k = 0; k < 4000; k++) { const h = (/** @type {number} */ q) => COS[(hash2(k, q, 9) * 1024) | 0]; v.push(mix(h(1), h(2), h(3), h(4))); } v.sort((a, b) => b - a); return (/** @type {number} */ share) => (share <= 0 ? 9 : v[Math.min(v.length - 1, (share * v.length) | 0)]); })();
  const cover = clamp(sk.cover ?? 0.1, 0, 1), HIGH = bar(cover), PEAK = bar(cover * 0.36), lamps = (o.lamps ?? []).map((/** @type {any} */ l) => ({ rx: 26, ry: 34, colors: [sky[0], sky[1]], ...l }));

  // ---- pictures: records of fx.lines and of fx.refract, made hz times a second for the part in view --------------------------------------------------
  let LN = new Float32Array(7 * 512), nl = 0, RF = new Int16Array(6 * 256), nr = 0;
  const RATE = new Float64Array([-1, 6, 10]);            // the loop it holds for · ticks a picture is held · steps a second of the net of light
  const DONE = new Float64Array(6).fill(-1), RW = [0, 1, 2, 3].map(() => new Float32Array(GX));
  const line = (/** @type {number} */ xa, /** @type {number} */ y, /** @type {number} */ xb, /** @type {number} */ color, /** @type {number} */ alpha) => { if (nl * 7 + 7 > LN.length) { const n = new Float32Array(LN.length * 2); n.set(LN); LN = n; } const q = nl++ * 7; LN[q] = xa + 0.5; LN[q + 1] = y + 0.5; LN[q + 2] = xb + 0.5; LN[q + 3] = y + 0.5; LN[q + 4] = 1; LN[q + 5] = color; LN[q + 6] = alpha; };
  /** where each train stands at this moment, cycles: three of ripples, three of the skin, the gate */ const PH = new Float64Array(7);
  const row = (/** @type {Float32Array} */ to, /** @type {Float32Array} */ A, /** @type {number} */ y, /** @type {number} */ k, /** @type {number} */ g0, /** @type {number} */ g1) => { const j = (y / NODE) | 0, f = (y % NODE) / NODE, c = PH[k]; for (let i = g0, p = j * GX + g0; i <= g1; i++, p++) { const a = A[p]; to[i] = a + (A[p + GX] - a) * f - c; } };

  /** @param {number} t @param {number} T @param {number} x0 view, px of the box @param {number} y0 @param {number} x1 @param {number} y1 */
  function picture(t, T, x0, y0, x1, y1) {
    nl = nr = 0;
    const g0 = (x0 / NODE) | 0, g1 = Math.min(GX - 1, ((x1 / NODE) | 0) + 1), bend = wv.bend ?? 1;
    if (bend > 0) {
      for (let k = 0; k < 3; k++) PH[k] = turns(speedOf(k), t, T);
      const a = RW[0], b = RW[1], c = RW[2], RH = 4, CW = 4;
      for (let y = y0 - (y0 % RH); y < y1; y += RH) {
        const v = Math.min(H - 1, y + 2); if (HI[v] < 0 && HI[Math.max(0, y)] < 0) continue;
        row(a, ripples[0], v, 0, g0, g1); row(b, ripples[1], v, 1, g0, g1); row(c, ripples[2], v, 2, g0, g1);
        const xa = Math.max(x0, Math.min(LO[v], LO[y])) & ~3, xb = Math.min(x1, Math.max(HI[v], HI[y]) + 1); let from = xa, was = 0;
        for (let x = xa; ; x += CW) {
          let k = 0;
          if (x < xb) {
            const i = (x / NODE) | 0, f = (x & 7) / NODE, p = COS[((a[i] + (a[i + 1] - a[i]) * f) * 1024) & 1023], q = COS[((b[i] + (b[i + 1] - b[i]) * f) * 1024) & 1023], s = COS[((c[i] + (c[i + 1] - c[i]) * f) * 1024) & 1023];
            const dx = Math.round(bend * 1.5 * (p * DIR[0][0] + q * DIR[1][0] + s * DIR[2][0])), dy = Math.round(bend * 0.95 * (p * DIR[0][1] + q * DIR[1][1] + s * DIR[2][1])); k = (dx + 8) * 16 + dy + 8;
          } else k = -1;
          if (k !== was) { if (was > 0 && was !== 136) { if (nr * 6 + 6 > RF.length) { const n = new Int16Array(RF.length * 2); n.set(RF); RF = n; } const e = nr++ * 6; RF[e] = from; RF[e + 1] = y; RF[e + 2] = Math.min(x, xb) - from; RF[e + 3] = RH; RF[e + 4] = (was >> 4) - 8; RF[e + 5] = (was & 15) - 8; } from = x; was = k; }
          if (x >= xb) break;
        }
      }
    }
    if (cover > 0 || lamps.length) {
      PH[3] = turns(skinOf(0), t, T); PH[4] = turns(skinOf(1), t, T); PH[5] = 1 - turns(skinOf(2), t, T); PH[6] = turns(pace / 26, t, T);
      const a = RW[0], b = RW[1], c = RW[2], g = RW[3];
      for (let y = y0; y < y1; y++) {
        if (HI[y] < 0) continue;
        row(a, skin[0], y, 3, g0, g1); row(b, skin[1], y, 4, g0, g1); row(c, skin[2], y, 5, g0, g1); row(g, gate, y, 6, g0, g1);
        const xa = Math.max(x0, LO[y]) & ~1, xb = Math.min(x1, HI[y] + 1); let from = xa, was = 0;
        for (let x = xa; ; x += 2) {
          let k = 0;
          if (x < xb) {
            const i = (x / NODE) | 0, f = (x & 7) / NODE, p = ((a[i] + (a[i + 1] - a[i]) * f) * 1024) | 0, q = ((b[i] + (b[i + 1] - b[i]) * f) * 1024) | 0, w = ((c[i] + (c[i + 1] - c[i]) * f) * 1024) | 0, s = mix(COS[p & 1023], COS[q & 1023], COS[w & 1023], COS[((g[i] + (g[i + 1] - g[i]) * f) * 1024) & 1023]);
            k = s > PEAK ? 2 : s > HIGH ? 1 : 0;
            for (let l = 0; l < lamps.length; l++) { const m = lamps[l], u = (X0 + x - m.x) / m.rx, v = (Y0 + y - m.y) / m.ry, e = 1 - u * u - v * v; if (e > 0) { const h = 0.58 * COS[(p * 2) & 1023] + 0.42 * COS[(q * 2 + w) & 1023] + 1.55 * Math.sqrt(e); if (h > 1) k = 4 + l * 2 + (h > 1.36 ? 1 : 0); } }
          } else k = -1;
          if (k !== was) { const xe = Math.min(x, xb); if (was > 0 && xe - from >= 3) { const lamp = was >= 4 ? lamps[(was - 4) >> 1] : null; line(X0 + from, Y0 + y, X0 + xe - 1, lamp ? lamp.colors[was & 1] : sky[was - 1], 1); } from = x; was = k; }
          if (x >= xb) break;
        }
      }
    }
    // the water's edge: pieces of it glint, now these, now those
    const c = turns(pace / 5.5, t, T);
    for (let q = 0; q < EDGE.length; q += 5) { const x = EDGE[q], y = EDGE[q + 1]; if (x < x0 - 6 || x > x1 || y < y0 || y >= y1) continue; if (COS[((EDGE[q + 4] / 1024 + c) * 1024) & 1023] > glint) { if (EDGE[q + 3] > 1) for (let h = 0; h < EDGE[q + 3]; h++) line(X0 + x, Y0 + y + h, X0 + x, sky[0], 1); else line(X0 + x, Y0 + y, X0 + x + EDGE[q + 2] - 1, sky[y > 0 && !M[(y - 1) * W + x] ? 1 : 0], 1); } }
  }
  /** the px along the bank in pieces of up to 5: x, y, w, h, when each has its turn */
  const EDGE = (() => {
    const out = [], mine = (/** @type {number} */ x, /** @type {number} */ y) => { const i = y * W + x; return M[i] && (drop && F.up[i] <= drop + 1 ? F.up[i] === drop + 1 : F.dist[i] === 1 && !(drop && F.up[i] <= drop)); };
    const DX = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mine(x, y) && !DX[y * W + x]) { let w = 1; while (w < 5 && x + w < W && mine(x + w, y) && !DX[y * W + x + w]) w++; let h = 1; if (w === 1) while (h < 5 && y + h < H && mine(x, y + h) && !DX[(y + h) * W + x]) h++; for (let b = 0; b < h; b++) for (let a = 0; a < w; a++) DX[(y + b) * W + x + a] = 1; out.push(x, y, w, h, (hash2(x >> 3, y >> 2, seed + 8) * 700 + valueNoise(x / 26, y / 26, seed + 9) * 1500) & 1023); }
    return Int16Array.from(out);
  })();
  const glint = Math.cos(Math.PI * clamp(sk.edge ?? 0.4, 0, 1));

  // ---- rings, wakes, shadows ----------------------------------------------------------------------------------------------------------------------------
  const LIVE = new Float32Array(TOUCH * REC), SHOW = new Float32Array(TOUCH * REC), HEAD = new Float64Array(2), ringLife = 1.9, ringPace = 17 * S.k;   // x, y, age (under 0: none), power; HEAD: touches so far, the loop's seconds
  LIVE.fill(-1); SHOW.set(LIVE);
  /** hist: the last 32 places it had in the water, rows of x, y, age, 1 where it came down after being in the air (off)
   * @type {{ thing: any, lift: number, wake: number, at: any, hist: Float32Array, n: number, off: boolean }[]} */ const riders = [];
  /** px a thing is over the surface by its own doing @param {any} q */
  const upOf = (q) => q.pose?.lift ?? q.lift ?? 0;
  let told = false;
  const lightX = SX * 1, lightY = SY * 1, lightL = Math.hypot(lightX, lightY) || 1, OUT = new Float32Array(4), HELD = new Float32Array(4);
  const on3 = (/** @type {number} */ a) => [at(a), (zF + BED + 2.4) / 255];
  const BENT = { blend: 'alpha', lit: false, gain: 1, z: 0, on: on3(SWIM - 0.4), air: false }, NETS = [0, 1].map((k) => ({ blend: 'add', lit: true, gain: 1, z: 0, on: k ? [(zF + BED + 1.6) / 255, (zF + BED + 2.4) / 255] : [at(SWIM - 0.4), (zF + BED + 1.5) / 255], air: false }));
  const SHADE = { blend: 'alpha', lit: false, gain: 1, z: 0, on: [at(BED - 0.4), (zF + BED + 2.4) / 255], air: false }, TOP = { blend: 'alpha', lit: false, gain: 1, z: at(SKIN), on: on3(SKIN), air: false }, OFF = { blend: 'alpha', lit: false, gain: 1, z: 0, on: null, air: false };
  const net = net$ ? { alpha: 0.32, color: sky[sky.length - 1], cell: [S.len(30), S.len(22)], width: 1, grain: 0.42, period: 7, ...net$ } : null, KNOBS = net ? [0, 1].map((k) => ({ cell: Array.from(net.cell).map((/** @type {number} */ v) => v * (k ? 1.25 : 1)), width: net.width, grain: net.grain, edge: 0, fade: [1, 1], parallax: 1, seed: seed + k })) : [];

  // rings and wakes as records of fx.lines, so that no float crosses a call by itself
  let MK = new Float32Array(7 * 256), nm = 0;
  const mark = (/** @type {number} */ xa, /** @type {number} */ ya, /** @type {number} */ xb, /** @type {number} */ yb, /** @type {number} */ color, /** @type {number} */ alpha) => { const q = nm * 7; if (q + 7 > MK.length) { const n = new Float32Array(MK.length * 2); n.set(MK); MK = n; } MK[q] = xa; MK[q + 1] = ya; MK[q + 2] = xb; MK[q + 3] = yb; MK[q + 4] = 1; MK[q + 5] = color; MK[q + 6] = alpha; nm++; };

  /** a ring of radius r round (x, y), its side toward the key light, the other dark; `whole` 0..1: how much of it is still there; `tone` 1 the outermost, 0 the dimmer ones in it @param {number} x @param {number} y @param {number} r @param {number} whole @param {number} id @param {number} tone */
  function ring(x, y, r, whole, id, tone) {
    const ry = r * squash, top = Math.ceil(ry); if (r < 1) return;
    for (let v = -top; v <= top; v++) {
      const a = Math.abs(v), out = 1 - ((a - 0.5) / (ry + 0.5)) ** 2, inn = 1 - ((a + 0.5) / (ry + 0.5)) ** 2; if (a > 0 && out <= 0) continue;
      const xb = Math.round(r * Math.sqrt(a ? out : 1)), xa = Math.min(xb, Math.round(r * Math.sqrt(Math.max(0, inn))) + (inn > 0 && a ? 1 : 0));
      for (let sd = -1; sd <= 1; sd += 2) {
        if (hash2((v + 200) >> 2, id * 2 + sd, seed) > whole) continue;
        const lit = (((sd * (xa + xb)) / 2) * lightX + (v / squash) * lightY) / (r * lightL), xs = sd < 0 ? x - xb : x + xa; if (Math.abs(lit) < 0.18) continue;
        mark(xs + 0.5, y + v + 0.5, xs + Math.max(1, xb - xa + 1) - 0.5, y + v + 0.5, lit < 0 ? sky[tone] : water[0], lit < 0 ? 1 : 0.5);
      }
    }
  }
  /** the rings of one touch @param {number} x @param {number} y @param {number} age @param {number} power @param {number} life @param {number} pc @param {number} id */
  function rings(x, y, age, power, life, pc, id) {
    const left = 1 - age / life, r = 2 + pc * age * (1.15 - 0.3 * (age / life)); if (left <= 0) return;
    ring(x, y, r, Math.min(1, left * 2.2) * Math.min(1, 0.5 + power * 0.5), id, 1);
    if (r > 6.5) ring(x, y, r - 4.5, Math.min(1, left * 1.7) * Math.min(1, 0.3 + power * 0.5), id + 7, 0);
    if (r > 11 && power > 0.6) ring(x, y, r - 9, Math.min(1, left * 1.2), id + 13, 0);
  }
  /** the water nearest to a place: asked for (x, y), found (x, y) */
  const SHORE = new Float64Array([NaN, NaN, 0, 0]);
  function nearest(/** @type {number} */ x, /** @type {number} */ y) {
    if (SHORE[0] === x && SHORE[1] === y) return;
    SHORE[0] = x; SHORE[1] = y;
    let best = Infinity;
    for (let v = 1; v < H; v += 3) for (let u = 1; u < W; u += 3) {
      if (!M[v * W + u]) continue;
      const d = (X0 + u - x) ** 2 + (Y0 + v - y) ** 2;
      if (d < best) { best = d; SHORE[2] = X0 + u; SHORE[3] = Y0 + v; }
    }
    if (kit.solidAt(x, y)) { SHORE[2] = Math.round(x); SHORE[3] = Math.round(y); }
  }
  /** px the bottom is shifted sideways at (x, y) now @param {number} x @param {number} y */
  const shiftAt = (x, y) => { for (let q = 0; q < nr * 6; q += 6) if (y >= RF[q + 1] && y < RF[q + 1] + RF[q + 3] && x >= RF[q] && x < RF[q] + RF[q + 2]) return RF[q + 4]; return 0; };
  const DROP = dr ? { every: 1, r: 7, life: 0.7, ...dr } : null, DC = 100, DN = DROP ? Math.ceil(W / DC) * Math.ceil(H / DC) : 0;

  const bounds = new Float32Array([X0, Y0, W, H]), TO = createTouches(), NOW = new Float64Array(1);
  /** a ring from there, `power` 1 for a foot that comes down */
  const ringAt = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ power) => { const q = (HEAD[0]++ % TOUCH) * REC; LIVE[q] = Math.round(x); LIVE[q + 1] = Math.round(y); LIVE[q + 2] = 0; LIVE[q + 3] = power; for (let k = q; k < q + REC; k++) SHOW[k] = LIVE[k]; };
  /** the turns of the to and fro at (x, y) at second t */
  const swayX = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ t) => turns(pace / 9, t, HEAD[1]) + x * 0.0061 + y * 0.0043, swayY = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ t) => turns(pace / 13, t, HEAD[1]) + x * 0.0037 - y * 0.0071;
  /** @type {any} */ const kit = {
    kind: 'above', bounds, count: 1, reactive: true, stat: new Float32Array(2), always: false,
    palette, paint, stage: { name: o.name ?? 'medium', paint: (/** @type {any} */ ctx) => paint(ctx.layers[o.layer ?? 'surface']) },
    z: { bed: at(BED), under: at(SWIM), top: at(-3) }, stitched: false,
    /** Is that px of the floor its surface? @param {number} x @param {number} y */
    solidAt: (x, y) => { const u = Math.floor(x) - X0, v = Math.floor(y) - Y0; return u >= 0 && v >= 0 && u < W && v < H && M[v * W + u] === 1 && !(drop && F.up[v * W + u] <= drop); },
    /** the first row at or below y where it lies; Infinity: none @param {number} x @param {number} [y] */
    surfaceY(x, y = Y0) { for (let v = Math.max(Y0, Math.floor(y)); v < Y0 + H; v++) if (kit.solidAt(x, v)) return Math.max(y, v); return Infinity; },
    depthAt: (/** @type {number} */ x, /** @type {number} */ y) => { const u = Math.floor(x) - X0, v = Math.floor(y) - Y0; return u >= 0 && v >= 0 && u < W && v < H ? deep(v * W + u) : 0; },
    through(/** @type {any} */ ramp, d = depth) { if (ramp && typeof ramp === 'object' && !Array.isArray(ramp) && !ArrayBuffer.isView(ramp)) return Object.fromEntries(Object.entries(ramp).map(([k, v]) => [k, kit.through(v, d)])); return Array.from(ramp, (c) => sunk(Number(c), d)); },
    /** A ring from there: a foot, a drop, a fish's mouth. 60 px/s is a foot that comes down. False: it does not lie there. @param {number} x @param {number} y @param {number} v px/s @param {number} [w] px */
    touch(x, y, v, w = 1) { if (!kit.solidAt(x, y)) return false; ringAt(x, y, Math.abs(v) / 60); TO.add(x, y, v, w); return true; },
    carry(/** @type {any} */ thing, /** @type {{ lift?: number, wake?: number, at?: (t: number, out: Float32Array) => void }} */ c = {}) { const it = { thing, lift: c.lift ?? 1, wake: c.wake ?? 0, at: c.at ?? null, hist: new Float32Array(32 * 4), n: 0, off: true }; riders.push(it); return () => { const i = riders.indexOf(it); if (i >= 0) riders.splice(i, 1); }; },
    /** px a thing that floats there is carried to and fro, now or at second t @param {number} x @param {number} y @param {any} out @param {number} [t] */
    at(x, y, out, t = NOW[0]) { const a = swayX(x, y, t), b = swayY(x, y, t); out[0] = 1.7 * COS[(((a % 1) + 1) * 1024) & 1023]; out[1] = 1.2 * COS[(((b % 1) + 1) * 1024) & 1023]; return out; },
    /** px/s it goes with there @param {number} x @param {number} y @param {any} out */
    vel(x, y, out) {
      const T = HEAD[1], r = T > 0 ? Math.max(1, Math.round((pace / 9) * T)) / T : pace / 9, s = T > 0 ? Math.max(1, Math.round((pace / 13) * T)) / T : pace / 13;
      out[0] = -1.7 * TAU * r * Math.sin(TAU * swayX(x, y, NOW[0])); out[1] = -1.2 * TAU * s * Math.sin(TAU * swayY(x, y, NOW[0]));
    },

    /** @param {number} dt @param {import('../live/core.js').LiveCtx} ctx */
    update(dt, ctx) {
      const T = ctx.v[CLOOP], t = ctx.v[CT];
      if (T > 0 || !kit.stitched) { HEAD[1] = T; NOW[0] = t; }
      if (T > 0 && kit.stitched) return;         // the stitch steps it, on a clock of its own
      TO.clear();
      for (let q = 0; q < LIVE.length; q += REC) if (LIVE[q + 2] >= 0) { LIVE[q + 2] += dt; if (LIVE[q + 2] > ringLife) LIVE[q + 2] = -1; }
      if (T > 0) { if (!told) for (const it of riders) if (it.wake > 0 && !it.at) { told = true; console.warn('[pixelcore] above: in a seamless loop a wake follows carry(thing, { wake, at: (t, out) => {} }), the place at second t. Without `at` none is drawn.'); } } else {
        // what moves in it rings five times a second at its feet, what strikes it once, a drop where it ended while a ring is free
        const D = ctx.dist, ps = ctx.particles, beat = Math.floor(t * 5) !== Math.floor((t - dt) * 5);
        if (D) for (let r = 0, q = 0; r < D.n; r++, q += DSTRIDE) {
          const d = D.data, x = d[q] + d[q + 2] / 2, y = d[q + 1] + d[q + 3];
          if (d[q + 7] === D_IMPACT) { if (kit.solidAt(x, y - d[q + 3] / 2)) { ringAt(x, y - d[q + 3] / 2, d[q + 6]); TO.add(x, y - d[q + 3] / 2, d[q + 5], d[q + 2]); } }
          else if (beat && d[q + 7] === D_BODY && Math.abs(d[q + 4]) + Math.abs(d[q + 5]) > 12 && kit.solidAt(x, y)) { ringAt(x, y, 0.7); TO.add(x, y, Math.abs(d[q + 4]) + Math.abs(d[q + 5]), d[q + 2]); }
        }
        if (ps) for (let r = 0, q = 0; r < ps.touched; r++, q += 4) if (kit.solidAt(ps.touches[q], ps.touches[q + 1])) { if (LIVE[(HEAD[0] % TOUCH) * REC + 2] < 0) ringAt(ps.touches[q], ps.touches[q + 1], 0.4); TO.add(ps.touches[q], ps.touches[q + 1], ps.touches[q + 2], ps.touches[q + 3]); }
        for (const it of riders) if (it.wake > 0 && !it.at) {
          const H = it.hist, x = it.thing.x, y = it.thing.y, k = it.n ? ((it.n - 1) & 31) * 4 : 0, gx = x - H[k], gy = y - H[k + 1], gone = it.n ? Math.sqrt(gx * gx + gy * gy) : 99;
          for (let q = 2; q < 128; q += 4) H[q] += dt;
          if (upOf(it.thing) > 1) it.off = true;
          else if (gone >= 3 || it.off) { const e = (it.n++ & 31) * 4; H[e] = x; H[e + 1] = y; H[e + 2] = 0; H[e + 3] = it.off || gone > 60 ? 1 : 0; it.off = false; }
        }
      }
      SHOW.set(LIVE);
    },

    /** @param {any} fx @param {import('../live/core.js').LiveCtx} ctx */
    drawFx(fx, ctx) {
      const T = ctx.v[CLOOP];
      if (RATE[0] !== T) { RATE[0] = T; RATE[1] = 60 / (stepRate(hz, T) || 60); RATE[2] = stepRate(10, T); }
      const step = RATE[1], raw = Math.round((T > 0 ? ctx.v[CT] - Math.floor(ctx.v[CT] / T + 1e-9) * T : ctx.v[CT]) * 60), t = Math.floor(raw / step + 1e-6) * step / 60, now = raw / 60;
      const x0 = Math.max(0, Math.floor(ctx.v[CCAMX]) - X0 - 4), y0 = Math.max(0, Math.floor(ctx.v[CCAMY]) - Y0 - 4), x1 = Math.min(W, Math.floor(ctx.v[CCAMX]) - X0 + ctx.v[CVW] + 4), y1 = Math.min(H, Math.floor(ctx.v[CCAMY]) - Y0 + ctx.v[CVH] + 4);
      if (x1 <= x0 || y1 <= y0) return;
      if (DONE[0] !== t || DONE[1] !== x0 || DONE[2] !== y0 || DONE[3] !== x1 || DONE[4] !== y1 || DONE[5] !== T) { picture(t, T, x0, y0, x1, y1); DONE[0] = t; DONE[1] = x0; DONE[2] = y0; DONE[3] = x1; DONE[4] = y1; DONE[5] = T; }
      if (nr) { fx.style(BENT); for (let q = 0; q < nr * 6; q += 6) fx.refract(X0 + RF[q], Y0 + RF[q + 1], RF[q + 2], RF[q + 3], RF[q + 4], RF[q + 5]); }
      if (net) {
        const n = Math.max(1, Math.round(RATE[2] * (T > 0 ? T : net.period))), full = T > 0 ? Math.max(1, Math.round(T / net.period)) : 1, s = T > 0 ? Math.floor((t * n) / T + 1e-6) : Math.floor((t * n) / net.period + 1e-6), phase = ((s * full) % n) / n;
        for (let k = 0; k < 2; k++) fx.style(NETS[k]).causticStyle(KNOBS[k]).caustic(X0 + x0, Y0 + y0, x1 - x0, y1 - y0, net.color, net.alpha * (k ? 0.5 : 1), phase);
      }
      if (riders.length && (sh.alpha ?? 0.5) > 0) {
        fx.style(SHADE);
        for (const it of riders) {
          const q = it.thing, R = typeof q.stamp === 'function' ? q.stamp().runs : q.runs ?? (q.art?.aux ? runsOf(q.art) : q.r ? q.disc ?? (q.disc = discRuns(q.r[0], q.r[1])) : null); if (!R) continue;
          if (it.at) { OUT[2] = 0; it.at(T > 0 ? now : ctx.v[CT], OUT); } const qx = Math.round(it.at ? OUT[0] : q.x), qy = Math.round(it.at ? OUT[1] : q.y), h = Math.max(1, it.lift + (it.at ? OUT[2] : upOf(q)) + kit.depthAt(qx, qy)), ox = qx + Math.round(SX * h), oy = qy + Math.round(SY * h);
          for (let i = 0; i < R.length; i += 4) for (let v = 0; v < R[i + 3]; v += 4) { const y = oy + R[i + 1] + v; fx.rect(ox + R[i] + shiftAt(ox + R[i] + (R[i + 2] >> 1) - X0, y - Y0), y, R[i + 2], Math.min(4, R[i + 3] - v), water[0], sh.alpha ?? 0.5); }
        }
      }
      fx.style(TOP); nm = 0;
      if (nl) fx.lines(LN, nl);
      if (DROP) {
        // one drop to a square of 100 x 100 px at a time, each square with its own clock
        const per = DROP.every, N = T > 0 ? Math.max(1, Math.round(T / per)) : 0, p = N ? T / N : per, wide = Math.ceil(W / DC);
        for (let c = 0; c < DN; c++) { const u = now / p + hash2(c, 5, seed), k = Math.floor(u), age = (u - k) * p, w = N ? ((k % N) + N) % N : k; if (age > DROP.life) continue; const x = Math.floor(((c % wide) + hash2(c, w, seed + 1)) * DC), y = Math.floor((((c / wide) | 0) + hash2(c, w, seed + 2)) * DC); if (x < W && y < H && M[y * W + x]) rings(X0 + x, Y0 + y, age, 0.5, DROP.life, DROP.r / DROP.life, c + w * 31); }
      }
      if (ctx.cues) for (let c = 0; c < ctx.cues.length; c++) {      // something happens near by (live/cue.js): rings from where it is, or from the bank nearest to it
        const C = ctx.cues[c].C, R = ctx.cues[c].R, k = C[Q_LINE] !== 0 ? 0 : Math.max(C[Q_GROUND], 0.5 * C[Q_AIR]) * (kit.hears ?? 1);
        if (k > 0) for (let r = 0; r < R.length; r += Q_ROW) {
          if (R[r] < -1e8) continue;
          nearest(R[r + 1], R[r + 2]); FEEL[F_X] = SHORE[2]; FEEL[F_Y] = SHORE[3]; FEEL[F_LATE] = 0;
          if (!cueReached(ctx.cues[c], r) || FEEL[F_AGE] < 0) continue;
          const w = k * FEEL[F_REST], a = FEEL[F_AGE];
          if (w > 0.08) { rings(SHORE[2], SHORE[3], a, w * 1.5, ringLife * 1.25, ringPace * 1.5, 401 + r); if (w > 0.6 && a > 0.3) rings(SHORE[2], SHORE[3], a - 0.3, w * 0.8, ringLife, ringPace * 1.4, 431 + r); }
        }
      }
      for (let q = 0; q < SHOW.length; q += REC) if (SHOW[q + 2] >= 0) rings(SHOW[q], SHOW[q + 1], SHOW[q + 2], SHOW[q + 3], ringLife, ringPace, q);
      for (const it of riders) if (it.wake > 0 && (it.at || !(T > 0))) wake(it, T > 0 ? now : ctx.v[CT], T);
      if (nm) fx.lines(MK, nm);
      fx.style(OFF);
    },
    reset() { LIVE.fill(-1); SHOW.set(LIVE); HEAD[0] = 0; DONE.fill(-1); TO.clear(); for (const it of riders) { it.n = 0; it.off = true; } },

    // ---- a stitched loop (core/stitch.js): the rings that were touched off
    stateBytes: LIVE.byteLength + 8, drawBytes: LIVE.byteLength, settle: ringLife,
    save(/** @type {Uint8Array} */ u8) { u8.set(new Uint8Array(LIVE.buffer)); new DataView(u8.buffer, u8.byteOffset + LIVE.byteLength, 8).setFloat64(0, HEAD[0]); },
    load(/** @type {Uint8Array} */ u8) { new Uint8Array(LIVE.buffer).set(u8.subarray(0, LIVE.byteLength)); HEAD[0] = new DataView(u8.buffer, u8.byteOffset + LIVE.byteLength, 8).getFloat64(0); SHOW.set(LIVE); },
    saveDrawn(/** @type {Uint8Array} */ u8) { u8.set(new Uint8Array(LIVE.buffer)); },
    /** each ring is the live one's or the saved one's, whole @param {Uint8Array} tail @param {number} level */
    blendDrawn(tail, level) { new Uint8Array(SHOW.buffer).set(tail); for (let i = 0; i < TOUCH; i++) if ((i * 0.618034) % 1 < level) for (let k = 0; k < REC; k++) SHOW[i * REC + k] = LIVE[i * REC + k]; },
  };

  /** two arms that run apart behind what moves, and between them the short waves it leaves, from where it was a moment ago @param {any} it @param {number} t @param {number} T */
  function wake(it, t, T) {
    let lx = 0, ly = 0, on = false, ux = 0, uy = 0; HELD.fill(NaN);
    for (let k = 0; k < 24; k++) {
      const age = k * 0.08; let x = 0, y = 0;
      if (it.at) { OUT[2] = 0; it.at(T > 0 ? (((t - age) % T) + T) % T : t - age, OUT); x = OUT[0]; y = OUT[1]; if (OUT[2] > 1) { on = false; HELD.fill(NaN); continue; } } else {
        if (it.n < 2) return;
        // the place it had `age` seconds ago, between two that were kept; none while it was in the air
        let a = -1, b = -1; for (let i = it.n - 1; i >= Math.max(0, it.n - 32); i--) { const q = (i & 31) * 4; if (it.hist[q + 2] >= age) { a = q; break; } b = q; } if (a < 0) break;
        if (b < 0 ? it.off : it.hist[b + 3] > 0) { on = false; HELD.fill(NaN); continue; }
        const xb = b < 0 ? it.thing.x : it.hist[b], yb = b < 0 ? it.thing.y : it.hist[b + 1], tb = b < 0 ? 0 : it.hist[b + 2], f = clamp((age - tb) / (it.hist[a + 2] - tb || 1), 0, 1); x = xb + (it.hist[a] - xb) * f; y = yb + (it.hist[a + 1] - yb) * f;
      }
      if (!on) { lx = x; ly = y; on = true; continue; }
      const dx = lx - x, dy = ly - y, d = Math.sqrt(dx * dx + dy * dy); lx = x; ly = y;
      if (d < 0.3) { HELD.fill(NaN); continue; }
      ux = dx / d; uy = dy / d;
      const w = it.wake * 0.42 + age * 9 * S.k, left = 1 - age / 1.95;
      for (let sd = -1; sd <= 1; sd += 2) {
        const nx = -uy * sd, ny = ux * sd * squash, ax = x + nx * w, ay = y + ny * w, q = sd < 0 ? 0 : 2, lit = nx * lightX + ny * lightY < 0;
        // inside a tight turn the arm would run back over itself: there the waves cross and nothing of it is left (NaN: no arm yet)
        const whole = hash2(k, 11 + sd, seed) < left * 1.5 && !((HELD[q] - ax) * ux + (HELD[q + 1] - ay) * uy < d * 0.35);
        if (k > 1 && HELD[q] === HELD[q] && whole) { mark(HELD[q], HELD[q + 1], ax, ay, sky[lit ? 1 : 0], 1); mark(HELD[q] - nx * 1.4, HELD[q + 1] - ny * 1.4, ax - nx * 1.4, ay - ny * 1.4, water[0], 0.45); }
        // a short crest off the arm, every third step, across the way it went
        if (k > 4 && k % 3 === 0 && left > 0.25 && whole) { const c = w * 0.62; mark(x + nx * c + ux * 1.5, y + ny * c + uy * 1.5, x + nx * (w - 2) - ux * 1.5, y + ny * (w - 2) - uy * 1.5, sky[0], 1); }
        HELD[q] = ax; HELD[q + 1] = ay;
      }
    }
  }
  return TO.on(kit);
}
