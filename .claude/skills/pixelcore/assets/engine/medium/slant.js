// @ts-check
// medium/slant — a way of medium.js: OPAQUE, SEEN AT A SLANT, from the horizon to the shore: from a quay, from a ship, from a cliff, in a calm or a storm.
//
//   const V = slantView({ horizon: 126, near: 360, squash: 0.2 });          // before the bake: V.z(y) is the depth of what stands in it at row y
//   const sea = life.add(createMedium({ way: slant({ layer, view: V, swell: { high: 16, len: 220 }, foam: { colors: FOAM, caps: 0.6 }, glass: GREEN }), colors: SEA }));
//   sea.float(ship.x, ship.y, 30, OUT);                                     // draw the ship OUT[0] px higher, tilted by OUT[1], at depth V.z(ship.y)
//
// HOW IT RUNS   A height for every 2 px of every row, drawn from near to far: a crest hides what lies behind it. It repaints px of a baked layer (one of
// its own, `keep: true`, is best) hz times a second, so the scene lights them: their normals follow the waves. What is painted in the layer as near as
// it is there, or nearer, stays and parts it (paint a rock with the depth V.z of its foot); a crest in front of it covers it. Work for the next picture
// is spread over the ticks before it. Closed form: a jump to any second shows what playing there does.
//
// UNITS   Lengths and heights are px at row `near`; farther rows are smaller. Directions are degrees on the water: 0 right, 90 toward the viewer.
//
// slant({ ... })
//   layer, name    the baked layer it lies in, or its buffer with a name · box: [x, y, w, h] of it (all)
//   view           slantView or its options: horizon (a row, or none: seen from above, the same size everywhere) · near (the layer's height) · squash (.22, .5
//                  without a horizon): how flat a circle on it looks at `near` · mid: column it vanishes at · z [.55, .36] far and near depth
//   swell, chop    { high, len, dir 75, spread, sharp } long waves (0) and short ones (2, 36): trough to crest, crest to crest, where they go, degrees they
//                  differ by, 0..1 how sharp the crests are. With a low eye give chop a len over 10 / squash, or it is too fine to have a shape
//   foam           { colors, caps 0..1: how many crests turn white, life 3.5 s, mat }, or its ramp · glass: { colors, mat }, or the ramp of light through a crest
//   tones          { patches .7: slow light and dark, gusts .5: how unlike rough and smooth places are, contrast 1 (a steeper sea has more by itself),
//                  relief 1: how much light models the waves, steps: [far, near] steps of the ramp }
//   current        px/s sideways: the sea under a camera that goes with a ship
//   mirror         { of: [{ from: layer, line, box, stretch, tone }], share [1, .55], sway 1 }, or the list: what stands over it, upside down from row `line`,
//                  later ones in front; needs few colours (tone(c) => c maps them); how much of it far and near, how far waves shift it
//   lamps          [{ x, y, width 5, reach 160, solid .7, colors, emis, mat, level }] a streak under a lamp or a low sun whose foot is at (x, y); solid 0: scattered
//                  glints; level 0 … 1, a number, (t) => …, or the lamp itself (one that has a level): what glows and fades
//   shore          { land: (x, y) => bool, a closed outline, or a line from left to right (land on its near side, far: true the other), deep 130: units to full
//                  depth, bands [{ to, colors }] ramps of the shallows, run 20: units the surf runs up (0: a cliff, a quay, a hill behind the water: never over it), wet: (c, 0..2) => c land soaked .. nearly dry, wetFor 5 s,
//                  surf { every 5 s, high 7, breaks 46: units from the shore, speed 24, skew, front 9, vary .85 } waves that come in to it, break, run up }
//   breakers       [{ road: [line, line, ...], at, life 8, high 14, every, breaks: { x, at .4, spread 60 }, front 12, vary }] one great wave: where its crest lies
//                  from birth to end, the second it is born, its life; it starts to break at column x, `at` of its life, and spreads so many px/s
//   stands         [{ x, y, rx, ry, ring 1, spray 0, lean 14, every, at 0 }] what stands in it: a ring of foam, calm behind it, spray up to so many px high
//                  when a breaker meets it, or every so many s from second `at` on
//   hulls          [{ x, y, half, way 1, speed 0..1, path }] foam at the stem, along the side and in the wake (way -1: bow to the left); path: where it is at second t
// Of createMedium: colors, 5 to 8 steps · mat { receive .6 } · hz 10 · pace · plane
//
// HANDS OUT, beside ground, push and touches (a breaker that meets what stands in it): float(x, y, half, out): px to lift a thing, its slope, px/s it
// drifts · rise(x, y) px · view · remove(): the layer as it was. Call it before you make one anew, or the old px count as painted art and stand still.
// What lies on the flat place (x, y) is seen on row y - rise(x, y). life.lights(r) uploads each picture: without it none shows.
// LIMITS   The view stands still (current moves the water instead). What moves over it is not mirrored: createReflection. Its px are its own.
//          A breaker's face reads as water up to some 30 px high. A larger one gets a toothed crest and an upright edge where it breaks: draw that one
//          wave yourself and leave the rest of the sea to this.

import { takes } from '../core/options.js';
import { createTouches, levelOf, pathOf } from '../core/plugs.js';
import { hash2, valueNoise } from '../core/rng.js';
import { stepRate } from '../core/period.js';
import { zToByte } from '../gfx/depth.js';
import { materialId } from '../gfx/material.js';
import { layerNameOf, onPlane, instSeed, CT, CLOOP } from '../live/core.js';
import { TAU, clamp } from './shared.js';

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx
 * @typedef {{ high?: number, len?: number, dir?: number, spread?: number, sharp?: number }} WaveBand
 * @typedef {{ horizon: number | null, near: number, squash: number, up: number, mid: number | null, size: (y: number) => number, z: (y: number) => number, ahead: (y: number) => number }} SlantView */

const OPTIONS = takes('slant', 'layer name view box swell chop foam glass tones current mirror lamps shore breakers stands hulls');
const WAVE = takes('slant: swell, chop', 'high len dir spread sharp'), FOAM = takes('slant: foam', 'colors caps life mat'), GLASS = takes('slant: glass', 'colors mat');
const VIEW = takes('slantView', 'horizon near squash mid far z');
const TONES = takes('slant: tones', 'patches gusts contrast relief steps'), MIRROR = takes('slant: mirror', 'of share sway'), SHORE = takes('slant: shore', 'land far deep bands run wet wetFor surf');
const SURF = takes('slant: surf', 'every high breaks speed skew front vary'), BREAKER = takes('slant: a breaker', 'road at life high every breaks front vary');
const STAND = takes('slant: a stand', 'x y rx ry ring spray lean every at'), HULL = takes('slant: a hull', 'x y half way speed path'), LAMP = takes('slant: a lamp', 'x y width reach solid colors emis mat level');
/** a ramp, or a group with one @param {any} v */
const ramped = (v) => (v && !Array.isArray(v) && !ArrayBuffer.isView(v) ? v : { colors: v ?? undefined });
const smooth = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** px a cell of the water is wide; it is one row tall */
const CW = 2;
/** seconds a wave 1 px long takes to pass: it grows with the root of the length */
const PASS = 0.283;

/**
 * How it lies in the picture: rows to places on it. Use it before the bake too: `size(y)` px a unit has at row y (1 at `near`), `z(y)` the depth
 * of what stands there.
 * @param {{ horizon?: number | null, near?: number, squash?: number, mid?: number, far?: number, z?: ArrayLike<number> }} [o]
 * @returns {SlantView}
 */
export function slantView(o = {}) {
  VIEW(o);
  const near = o.near ?? 360, hz = o.horizon ?? null, q = clamp(o.squash ?? (hz === null ? 0.5 : 0.22), 0.03, 1), R = hz === null ? 1 : near - hz, top = hz ?? o.far ?? 0, z = o.z ?? [0.55, 0.36];
  if (!(near > top)) throw new Error('slantView: `near` has to lie under the horizon (or `far`)');
  return {
    horizon: hz, near, squash: q, up: Math.sqrt(1 - q * q), mid: o.mid ?? null,
    size: (y) => (hz === null ? 1 : Math.max(0, (y - hz) / R)),
    z: (y) => z[0] + (z[1] - z[0]) * clamp((y - top) / (near - top), 0, 1),
    ahead: (y) => (hz === null ? (y - near) / q : (R / q) * (1 - R / Math.max(0.25, y - hz))),
  };
}

// ---- noise for what boils, in whole numbers all through (places in 1/256 of a cell, 0..1023 out), so that no call of it leaves garbage ----------------
const NZ = Int16Array.from({ length: 4096 }, (_, i) => hash2(i & 63, i >> 6, 77) * 1024), EASE = Int16Array.from({ length: 256 }, (_, i) => Math.round((i / 256) ** 2 * (3 - i / 128) * 256));
/** smooth noise, round after 64 cells @param {number} u @param {number} v */
function noise(u, v) {
  const a = EASE[u & 255], b = EASE[v & 255], x0 = (u >> 8) & 63, x1 = (x0 + 1) & 63, y0 = ((v >> 8) & 63) << 6, y1 = (y0 + 64) & 4095;
  return ((NZ[y0 + x0] * (256 - a) + NZ[y0 + x1] * a) * (256 - b) + (NZ[y1 + x0] * (256 - a) + NZ[y1 + x1] * a) * b) >> 16;
}
/** how thick boiling foam is: round masses with smaller ones on them, bent so that no two are alike @param {number} u @param {number} v @param {number} s */
function boil(u, v, s) {
  const p = u + (((noise(((u * 9) >> 4) + 1792, ((v * 9) >> 4) + s) - 512) * 3) >> 3), q = v + (((noise(((u * 5) >> 3) + s, ((v * 5) >> 3) + 5376) - 512) * 9) >> 5), n = 2 * noise(p, q) - 1023;
  return ((1023 - (n < 0 ? -n : n)) * 635 + noise(((p * 37) >> 4) + 768, (q * 37) >> 4) * 389) >> 10;
}

/**
 * At a slant (the header).
 * COST   For 640 x 360 px of it, a tick on the average: calm .6 ms, open sea 1.1, surf 1.9, storm 1.5; half as much again on a busy machine. The tick
 * that shows a new picture takes about twice that, and its upload. .1 to .6 s to make.
 * @param {{ layer: any, name?: string, view?: SlantView | Parameters<typeof slantView>[0], box?: ArrayLike<number>, swell?: WaveBand, chop?: WaveBand,
 *   foam?: number[] | { colors?: number[], caps?: number, life?: number, mat?: any }, glass?: number[] | { colors?: number[], mat?: any } | null,
 *   tones?: { patches?: number, gusts?: number, contrast?: number, relief?: number, steps?: ArrayLike<number> }, current?: number,
 *   mirror?: any, lamps?: Record<string, any>[], shore?: Record<string, any> | null, breakers?: Record<string, any>[], stands?: Record<string, any>[], hulls?: Record<string, any>[] }} o
 */
export const slant = (o) => ({ ...o, make: slantKit });

slantKit.way = 'slant';
slantKit.uses = 'mat hz pace plane';
slantKit.lengths = ['swell.high', 'swell.len', 'chop.high', 'chop.len', 'current', 'shore.deep', 'shore.run', 'shore.bands.to', 'shore.surf.high', 'shore.surf.breaks', 'shore.surf.speed', 'shore.surf.front'];

/** @param {any} o @param {import('./shared.js').Common} q @returns {any} */
function slantKit(o, q) {
  OPTIONS(o);
  const layer = o.layer, W = layer ? (layer.w ?? layer.width) | 0 : 0, LH = layer ? (layer.h ?? layer.height) | 0 : 0;
  if (!layer || !(layer.albedo instanceof Uint8Array) || !(W > 0 && LH > 0)) throw new Error('slant: `layer` needs { albedo, aux, w, h }: a baked layer, or its buffer (bakeScene().buffers[name])');
  const name = layerNameOf('slant', o), f$ = ramped(o.foam), g$ = ramped(o.glass), t$ = o.tones ?? {}, m$ = Array.isArray(o.mirror) ? { of: o.mirror } : o.mirror ?? {};
  if (!q.colors || q.colors.length < 3) throw new Error('createMedium: slant() needs `colors`, three or more palette colours from dark to light');
  WAVE(o.swell); WAVE(o.chop); FOAM(f$); GLASS(g$); TONES(t$); MIRROR(m$); SHORE(o.shore); SURF(o.shore?.surf);
  for (const [list, check] of [[o.breakers, BREAKER], [o.stands, STAND], [o.hulls, HULL], [o.lamps, LAMP]]) for (const one of list ?? []) check(one);
  const S = q.S, V = /** @type {SlantView} */ (typeof o.view?.size === 'function' ? o.view : slantView({ near: LH, ...o.view })), ox = q.plane ? 0 : layer.x | 0, oy = q.plane ? 0 : layer.y | 0;
  const swell = { high: 0, len: 150, dir: 75, spread: 26, sharp: 0.5, ...o.swell }, chop = { high: 2, len: 36, dir: swell.dir, spread: 60, sharp: 0.7, ...o.chop };
  const caps = f$.caps ?? 0, patches = t$.patches ?? 0.7, gusts = t$.gusts ?? 0.5, contrast = t$.contrast ?? 1, relief = t$.relief ?? 1, drift = o.current ?? 0, pace = q.pace ?? 1;
  const colors = q.colors, N = colors.length, foam = f$.colors ?? [colors[N - 2], colors[N - 1]], glass = g$.colors ?? null, hz0 = clamp(q.hz ?? 10, 1, 60), life = f$.life ?? 3.5;
  const surf$ = o.shore?.surf ?? null, box = o.box ?? [ox, oy, W, LH], X0 = clamp(Math.floor(box[0] - ox), 0, W), X1 = clamp(Math.ceil(box[0] + box[2] - ox), 0, W), Y1 = clamp(Math.ceil(box[1] + box[3] - oy), 0, LH), HZ = V.horizon === null ? -1e9 : V.horizon - oy;
  const seed = instSeed(Math.round(box[0]), Math.round(box[1]), q.seed ?? 0) & 0xffff, BW = X1 - X0, up = V.up;
  const tall = 0.7 * (swell.high + chop.high) + (surf$ ? surf$.high ?? 8 : 0) + (o.breakers ? Math.max(0, ...o.breakers.map((/** @type {any} */ b) => b.high ?? 14)) : 0);
  // (rows a little beyond the picture, far and near: a trough at its edge shows what lies behind, a crest comes in from below)
  const Y0 = Math.max(clamp(Math.floor(box[1] - oy), 0, LH), HZ + 1), G0 = Math.max(HZ + 1, Y0 - Math.ceil(0.6 * tall * up * V.size(Y0 + oy)) - 2), G1 = Y1 + Math.ceil(tall * up * V.size(Y1 + oy)) + 3, NR = G1 - G0, GW = (BW >> 1) + 2, GN = GW * NR;
  if (!(BW > 0 && Y1 > Y0)) throw new Error('slant: nothing of it in the picture: look at `view.horizon` and `box`');
  const mid = (V.mid ?? ox + W / 2) - ox, focal = V.horizon === null ? 400 : (V.near - V.horizon) / V.squash;

  // ---- each row of the water: px a unit has there, units ahead, depth ----------------------------------------------------------------------
  const SZ = new Float64Array(NR), AH = new Float64Array(NR), UP = new Float64Array(NR), ZB = new Uint8Array(NR), DV = new Float64Array(NR);
  for (let r = 0; r < NR; r++) { const y = G0 + r + oy; SZ[r] = V.size(y + 0.5); AH[r] = V.ahead(y + 0.5); DV[r] = V.ahead(y + 1) - V.ahead(y); UP[r] = SZ[r] * up; ZB[r] = zToByte(V.z(y)); }
  const placeX = (/** @type {number} */ c, /** @type {number} */ r) => (X0 + c * CW - mid) / SZ[r];

  // ---- the shore: units of open water to it at every cell, less than 0 on land ----------------------------------------------------------------
  const shore = o.shore ? { deep: S.len(130), run: S.len(20), wetFor: 5, bands: [], ...o.shore } : null, DS = shore ? distances(landOf(shore.land)) : null;
  /** a mask, a line from left to right (land on its near side, or `far`), or a closed outline as a mask */
  function landOf(/** @type {any} */ l) {
    if (typeof l === 'function') return l;
    if (!Array.isArray(l) || l.length < 2) throw new Error('slant: `shore.land` is (x, y) => true on land, or a line [[x, y], ...]');
    const z = l.length - 1;
    if (l[0][0] === l[z][0] && l[0][1] === l[z][1]) return (/** @type {number} */ x, /** @type {number} */ y) => { let on = false; for (let i = 0; i < z; i++) { const [ax, ay] = l[i], [bx, by] = l[i + 1]; if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) on = !on; } return on; };
    return (/** @type {number} */ x, /** @type {number} */ y) => { let i = 0; while (i < z - 1 && x > l[i + 1][0]) i++; const f = clamp((x - l[i][0]) / (l[i + 1][0] - l[i][0] || 1), 0, 1); return y > l[i][1] + (l[i + 1][1] - l[i][1]) * f !== !!(/** @type {any} */ (shore).far); };
  }
  function distances(/** @type {(x: number, y: number) => boolean} */ land) {
    const on = new Uint8Array(GN), D = new Float32Array(GN), far = 1e6;
    for (let r = 0; r < NR; r++) for (let c = 0; c < GW; c++) on[r * GW + c] = land(X0 + c * CW + ox, G0 + r + oy) ? 1 : 0;
    const at = new Int32Array(GN);
    for (let side = 0; side < 2; side++) {                    // from each cell to the nearest of the other side: neighbours tell each other theirs
      const E = new Float32Array(GN).fill(far); for (let i = 0; i < GN; i++) { at[i] = i; if (on[i] === side) E[i] = 0; }
      const see = (/** @type {number} */ c, /** @type {number} */ r, /** @type {number} */ j) => {
        if (E[j] >= far) return; const i = r * GW + c, q = at[j], qr = (q / GW) | 0, w = ((c - (q % GW)) * CW * 2) / (SZ[r] + SZ[qr]), e = Math.sqrt(w * w + (AH[r] - AH[qr]) ** 2); if (e < E[i]) { E[i] = e; at[i] = q; }
      };
      for (let it = 0; it < 2; it++) for (let q = 0; q < 2; q++) for (let k = 0; k < NR; k++) {
        const r = q ? NR - 1 - k : k, b = q ? r + 1 : r - 1, has = b >= 0 && b < NR;
        for (let c = 0; c < GW; c++) { if (c) see(c, r, r * GW + c - 1); if (has) { see(c, r, b * GW + c); if (c) see(c, r, b * GW + c - 1); if (c < GW - 1) see(c, r, b * GW + c + 1); } }
        for (let c = GW - 2; c >= 0; c--) see(c, r, r * GW + c + 1);
      }
      for (let i = 0; i < GN; i++) if (on[i] !== side) D[i] = side ? E[i] : -E[i];
    }
    // farther out the lines of equal distance get rounder: the sea does not follow every corner of the land
    for (let it = 0; it < 24; it++) for (let q = 0; q < 2; q++) for (let r = q ? NR - 2 : 1; q ? r > 0 : r < NR - 1; r += q ? -1 : 1) for (let c = 1; c < GW - 1; c++) { const i = r * GW + c; if (D[i] > 6 && D[i] < far / 2) { const k = Math.min(0.8, D[i] / 90); D[i] += k * ((D[i - 1] + D[i + 1] + D[i - GW] + D[i + GW]) / 4 - D[i]); } }
    return D;
  }
  // ---- what stands in the water ------------------------------------------------------------------------------------------------------------------
  const stands = /** @type {any[]} */ ((o.stands ?? []).map((/** @type {any} */ q) => ({ rx: 6, ry: 2, ring: 1, spray: 0, lean: 14, every: 0, ...q })));
  /** what the waves lose behind a thing that stands in their way, and before the shore */
  const calm = (/** @type {number} */ x, /** @type {number} */ g, /** @type {number} */ i) => {
    let k = DS ? smooth(-2, shore ? shore.deep * 0.8 : 1, DS[i]) * 0.9 + 0.1 : 1;
    for (const q of stands) { const ux = Math.cos((swell.dir * Math.PI) / 180), uy = Math.sin((swell.dir * Math.PI) / 180) * V.squash, m = Math.hypot(ux, uy), dx = x - (q.x - ox), dy = g - (q.y - oy), along = (dx * ux + dy * uy) / m, over = Math.abs(dx * uy - dy * ux) / m; k *= 1 - 0.6 * smooth(-q.rx * 0.3, q.rx, along) * Math.exp(-Math.max(0, along) / (q.rx * 3)) * smooth(q.rx * 1.4, q.rx * 0.5, over); }
    return k;
  };

  // ---- waves: a train is a phase and a height at every cell; a moment turns the phase and reads the profile. A train ends where its waves get too small to see
  /** @type {{ ph: Uint16Array, M: Float32Array, G: Float32Array, r0: number, w: number }[]} */
  const trains = [];
  const still = DS || stands.length ? new Float32Array(GN) : null; if (still) for (let r = 0; r < NR; r++) for (let c = 0; c < GW; c++) still[r * GW + c] = calm(X0 + c * CW, G0 + r, r * GW + c);
  const lost = new Float64Array(NR), gustAt = (/** @type {number} */ X, /** @type {number} */ v) => 1 + gusts * 2 * (smooth(0.3, 0.7, valueNoise(X / S.len(210) + 9.7, v / S.len(210), seed + 5)) - 0.5);
  /** a wave from crest to crest, -1..1: a sine, or a sharp crest over a round trough that leans the way it goes */
  const profile = (/** @type {number} */ sharp) => Float32Array.from({ length: 4096 }, (_, i) => { const p = i / 4096, c = Math.cos(TAU * p + sharp * 0.45 * Math.sin(TAU * p)); return c * (1 - sharp) + sharp * (1.27 - 2 * Math.sqrt((1 - c) / 2)); });
  function train(/** @type {number} */ a, /** @type {number} */ L, /** @type {number} */ deg, /** @type {Float32Array} */ G, /** @type {number} */ id, /** @type {boolean} */ small) {
    const k = TAU / L, e = (deg * Math.PI) / 180, kx = k * Math.cos(e), kv = k * Math.sin(e), ph = new Uint16Array(GN), M = new Float32Array(GN); let r0 = NR;
    for (let r = 0; r < NR; r++) {
      const s = SZ[r], rate = s > 0 ? Math.max(Math.abs(kv) * DV[r], (Math.abs(kx) * CW) / s) : 99, lod = 1 - smooth(0.7, 1.7, rate); lost[r] += (k * a) ** 2 * (1 - lod * lod);
      if (lod < 0.02) continue;
      if (r < r0) r0 = r;
      for (let c = 0; c < GW; c++) {
        const X = placeX(c, r), v = AH[r], i = r * GW + c;
        M[i] = a * lod * (0.35 + 1.3 * valueNoise(X / (L * 2.6) + id * 13.7, v / (L * 2.6), seed + id)) * (small ? gustAt(X, v) : 1) * (still ? still[i] : 1);
        ph[i] = Math.round((((kx * X + kv * v) / TAU) + 0.6 * (valueNoise(X / (L * 2.9), v / (L * 2.9) + id * 7.3, seed + id + 50) - 0.5) + id * 0.382) * 4096) & 4095;
      }
    }
    trains.push({ ph, M, G, r0, w: TAU / (PASS * Math.sqrt(L) / pace) + kx * drift });
  }
  const LEN = [1, 0.61, 1.47, 0.79, 1.23, 0.52], TURN = [0, 0.8, -0.55, -1, 0.45, 0.95], PART = [1, 0.62, 0.6, 0.5, 0.45, 0.35];
  const band = (/** @type {any} */ b, /** @type {number} */ n, /** @type {number} */ id, /** @type {boolean} */ small) => { if (!(b.high > 0)) return; const G = profile(clamp(b.sharp, 0, 1)); let all = 0; for (let i = 0; i < n; i++) all += PART[i]; for (let i = 0; i < n; i++) train((b.high / 2) * (PART[i] / all) * 1.5, b.len * LEN[i], b.dir + b.spread * TURN[i], G, id + i, small); };
  band(swell, 3, 1, false); band(chop, 5, 11, true);

  // ---- waves that break: when their crest passes each cell, how high it is there and how far it has broken --------------------------------------
  /** @typedef {{ T0: Float32Array, C: Float32Array, HI: Float32Array, BK: Float32Array, c0: Int16Array, c1: Int16Array, every: number, front: number, vary: number, P: number, n: number, id: number }} Crest */
  const crests = /** @type {Crest[]} */ ([]);
  const crest = (/** @type {number} */ every, /** @type {number} */ front, /** @type {number} */ vary) => { const q = { T0: new Float32Array(GN).fill(NaN), C: new Float32Array(GN), HI: new Float32Array(GN), BK: new Float32Array(GN), c0: new Int16Array(NR).fill(GW), c1: new Int16Array(NR), every, front, vary, P: every, n: 0, id: crests.length }; crests.push(q); return q; };
  const surf = shore && surf$ ? { every: 5, high: S.len(7), breaks: S.len(46), speed: S.len(24), skew: 0.006, front: S.len(9), vary: 0.85, ...surf$ } : null, SB = surf ? new Float32Array(GN) : null;
  if (surf && DS && SB) {
    const q = crest(surf.every, surf.front, surf.vary), deep = /** @type {any} */ (shore).deep;
    // it goes slower the shallower it gets: seconds from d units out to the shore
    const way = new Float32Array(1024); for (let i = 1; i < 1024; i++) way[i] = way[i - 1] + 1 / (surf.speed * (0.42 + 0.58 * smooth(0, deep, i)));
    for (let r = 0; r < NR; r++) for (let c = 0; c < GW; c++) {
      const i = r * GW + c, d = DS[i], X = placeX(c, r), v = AH[r], w = surf.skew * X + 1.5 * (valueNoise(X / S.len(110), v / S.len(110), seed + 31) - 0.5) * surf.every * 0.3; SB[i] = w;
      if (d <= 0 || d > 1000) continue;
      const at = surf.breaks * (0.55 + 0.9 * valueNoise(X / S.len(64) + 3.3, v / S.len(64), seed + 32));
      const e = Math.min(1022, d), j = Math.floor(e); q.T0[i] = w - way[j] - (way[j + 1] - way[j]) * (e - j); q.C[i] = surf.speed * (0.42 + 0.58 * smooth(0, deep, d)); q.BK[i] = (at - d) / (surf.breaks * 0.3);
      q.HI[i] = surf.high * (0.3 + 0.7 * smooth(surf.breaks * 3, surf.breaks, d)) * (0.2 + 0.8 * smooth(0, surf.breaks * 0.8, d)) * smooth(deep * 2.4, deep * 1.1, d);
      if (q.HI[i] > 0.05) { q.c0[r] = Math.min(q.c0[r], c); q.c1[r] = Math.max(q.c1[r], c + 1); }
    }
  }
  for (const b0 of o.breakers ?? []) {
    const b = { at: 0, life: 8, high: S.len(14), every: 0, front: S.len(12), vary: 0.35, ...b0, breaks: { x: 0, at: 0.4, spread: S.len(60), ...b0.breaks } }, road = b.road, J = road.length - 1, q = crest(b.every, b.front, b.vary);
    if (!(J > 0)) throw new Error('slant: a breaker needs `road`: two or more lines [[x, y], ...], where its crest lies from birth to end');
    const rowOf = (/** @type {number[][]} */ l, /** @type {number} */ x) => { let i = 0; while (i < l.length - 2 && x > l[i + 1][0]) i++; const f = (x - l[i][0]) / (l[i + 1][0] - l[i][0] || 1), e = clamp(f, -0.5, 1.5); return l[i][1] + (l[i + 1][1] - l[i][1]) * (e + (e > 0 && e < 1 ? (e * (1 - e) * (1 - 2 * e)) * 0.6 : 0)); };
    const x0 = Math.min(...road.map((/** @type {number[][]} */ l) => l[0][0])), x1 = Math.max(...road.map((/** @type {number[][]} */ l) => l[l.length - 1][0]));
    for (let c = 0; c < GW; c++) {
      const x = X0 + c * CW + ox, rows = road.map((/** @type {number[][]} */ l) => rowOf(l, x) - oy), e = (x - x0) / (x1 - x0), side = smooth(0, 0.2, e) * smooth(1, 0.8, e); if (side <= 0) continue;
      for (let r = 0; r < NR; r++) {
        const g = G0 + r; let j = 0; while (j < J - 1 && g > rows[j + 1]) j++;
        const f = (g - rows[j]) / (rows[j + 1] - rows[j] || 1); if (f < -0.05 || f > 1.05) continue;
        const u = clamp((j + f) / J, 0, 1), i = r * GW + c, s = u * b.life, near = 0.12 * (valueNoise(x / 40, b.at, seed + 33) - 0.5);
        q.T0[i] = b.at + s; q.C[i] = Math.max(6, ((V.ahead(rows[j + 1] + oy) - V.ahead(rows[j] + oy)) * J) / b.life); q.HI[i] = b.high * side * smooth(0, 0.36, u) * (1 - 0.8 * smooth(0.62, 1, u));
        q.BK[i] = (s - (b.breaks.at + near) * b.life - Math.abs(x - b.breaks.x) / b.breaks.spread) / 1.3;
        if (q.HI[i] > 0.05) { q.c0[r] = Math.min(q.c0[r], c); q.c1[r] = Math.max(q.c1[r], c + 1); }
      }
    }
  }
  /** a breaker from its crest down its front, 0..1 of its width, and down its back, 0..3 */
  const FRONT = Float32Array.from({ length: 258 }, (_, i) => Math.max(0, 1 - i / 256) ** 1.3), BACK = Float32Array.from({ length: 258 }, (_, i) => 1 / (1 + ((3 * i) / 256) ** 2.3) - 0.074 * (i / 256));

  /** 0 on the borders of cells of unlike size, 1 in their middle */
  const lace = (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ q) => {
    const iu = Math.floor(u), iv = Math.floor(v); let a = 9, b = 9;
    for (let y = iv - 1; y <= iv + 1; y++) for (let x = iu - 1; x <= iu + 1; x++) { const e = Math.hypot(x + hash2(x, y, q) - u, y + hash2(y, x, q + 9) - v); if (e < a) { b = a; a = e; } else if (e < b) b = e; }
    return clamp((b - a) * 1.9, 0, 1);
  };
  // ---- what of a place does not change: its tone, slow patches, ripples too fine to draw as waves, how long foam lasts there ----------------
  const tone = t$.steps ?? [0.72 * (N - 1), 0.36 * (N - 1)], E0 = new Float32Array(GN), PA = new Float32Array(GN), PB = new Float32Array(GN), MA = new Float32Array(GN), MB = new Float32Array(GN), WEB = new Uint8Array(GN);
  for (let r = 0; r < NR; r++) {
    const s = SZ[r], g = G0 + r, d = V.horizon === null ? 400 : g - HZ, lane = d < 34 ? g : Math.floor(g / (1 + d / 85)), long = 5 + d * 0.14, rough = Math.sqrt(lost[r]) * (0.3 + 0.6 * smooth(0, 70, d)), f = V.horizon === null ? 1 - (g - G0) / (Y1 - G0) : 0.55 * Math.exp(-d / 26) + 0.45 * (1 - smooth(0, 1, clamp(d / (Y1 - HZ), 0, 1)));
    const lu = Math.max(0, Math.ceil(Math.log2(11 / (S.len(17) * s)))), lv = Math.max(0, Math.ceil(Math.log2((4.2 * DV[r]) / S.len(13)))), mu = 2 ** lu, mv = 2 ** lv, lev = lu * 7 + lv * 31;
    for (let c = 0; c < GW; c++) {
      const i = r * GW + c, X = placeX(c, r), v = AH[r], x = X0 + c * CW, b = S.len(130);
      const p = valueNoise(X / b, v / (b * 0.8), seed + 70) - 0.5, q = valueNoise(X / b + 31.4, v / (b * 0.8) + 5.2, seed + 71) - 0.5;
      E0[i] = tone[1] + (tone[0] - tone[1]) * f + patches * 1.5 * (valueNoise(X / (b * 1.9), v / (b * 1.3), seed + 72) - 0.5); PA[i] = patches * 1.6 * p; PB[i] = patches * 1.6 * q;
      const g1 = gustAt(X, v) * rough; MA[i] = g1 * 2 * (valueNoise(x / long + lane * 37.7, lane * 3.7, seed + 73) - 0.5); MB[i] = g1 * 2 * (valueNoise(x / (long * 0.8) + lane * 17.3, lane * 5.1 + 0.5, seed + 74) - 0.5);
      // foam goes first in the middle of cells, last along their borders: patches, then lace, then dashes
      const bend = 1.3 * (valueNoise(X / (S.len(21) * mu), v / (S.len(16) * mv), seed + 85) - 0.5), wide = lace(X / (S.len(21) * mu) + bend, v / (S.len(15) * mv) - bend * 0.8, seed + 80 + lev), fine = lace(X / (S.len(8) * mu) + bend, v / (S.len(6) * mv), seed + 81 + lev);
      WEB[i] = clamp(255 * (0.82 * Math.min(wide * (0.7 + 1.1 * valueNoise(X / (S.len(30) * mu) + 3, v / (S.len(24) * mv), seed + 86)), 0.3 + 0.85 * fine) + 0.55 * (valueNoise(X / (S.len(44) * mu), v / (S.len(34) * mv), seed + 83) - 0.3) + 0.34 * (valueNoise(c / 2.6, r / 1.6, seed + 84) - 0.5)), 0, 255);
    }
  }
  const IV = new Float64Array(NR), IX = new Float64Array(NR); for (let r = 0; r < NR; r++) { IV[r] = 1 / Math.max(1e-6, AH[Math.min(NR - 1, r + 1)] - AH[Math.max(0, r - 1)]); IX[r] = SZ[r] / (2 * CW); }
  // how steep the water is on the average: tones and glints go by it, so that contrast stays as asked whatever the sea
  let steep = 0; for (const [b, n] of /** @type {[any, number][]} */ ([[swell, 3], [chop, 5]])) { let all = 0; for (let i = 0; i < n; i++) all += PART[i]; for (let i = 0; i < n; i++) steep += (((b.high * 0.75 * PART[i]) / all) * (TAU / (b.len * LEN[i]))) ** 2 / 2; }
  steep = Math.max(0.004, Math.sqrt(steep));

  // ---- colours: every tone a px can have ------------------------------------------------------------------------------------------------------
  const /** @type {number[]} */ inks = [], /** @type {number[]} */ mats = [], /** @type {number[]} */ glow = [];
  const ink = (/** @type {ArrayLike<number>} */ list, /** @type {number} */ m, e = 0) => { const i = inks.length; for (let k = 0; k < list.length; k++) { inks.push(list[k]); mats.push(m); glow.push(e); } return i; };
  const MB0 = materialId(q.mat ?? { receive: 0.6 }), MG = materialId(g$.mat ?? { receive: 0.4 }), MF = materialId(f$.mat ?? null), ML = materialId({ unlit: true });
  const OB = ink(colors, MB0), OG = glass ? ink(glass, MG) : OB, NG = glass ? glass.length : 1, OF = ink(foam, MF), NF = foam.length;

  // ---- the mirror: what stands over the water, upside down, and lamps ----------------------------------------------------------------------------
  const mirror = m$.of ?? null;
  /** @type {any} */ let MIR = null;
  const lights = /** @type {any[]} */ ((o.lamps ?? []).map((/** @type {any} */ l) => ({ x: 0, y: 0, width: 5, reach: 160, solid: 0.7, emis: 0, ...l, ink: 0 })));
  const lit = lights.map((l) => (l.level === undefined ? null : levelOf(l.level))), ON = new Float32Array(lights.length).fill(1);
  for (const l of lights) l.ink = ink(l.colors, l.mat !== undefined ? materialId(l.mat) : l.emis ? 0 : ML, l.emis);
  if (mirror) {
    MIR = new Uint8Array(BW * (G1 - G0)).fill(255);
    const seen = new Map(), list = Array.isArray(mirror) ? mirror : [mirror];
    const inkOf = (/** @type {number} */ c, /** @type {number} */ m, /** @type {number} */ e) => { const key = c * 1024 + m * 2 + (e > 0 ? 1 : 0); let i = seen.get(key); if (i === undefined) { i = ink([c], m, e); seen.set(key, i); if (i > 253) throw new Error('slant: the mirror shows too many colours (253 with those of the ramps): give it a `tone` that has fewer'); } return i; };
    for (const q of list) {
      const B = q.from.buf ?? q.from, bw = B.w ?? B.width, bh = B.h ?? B.height, line = (q.line ?? HZ + oy) - oy, stretch = q.stretch ?? 1, bx = q.box ?? null, dx = (q.from.x ?? 0) - (layer.x ?? 0), dy = (q.from.y ?? 0) - (layer.y ?? 0);
      for (let g = Math.max(G0, line); g < G1; g++) for (let x = 0; x < BW; x++) {
        const sx = X0 + x - dx, sy = Math.floor(line - 1 - (g - line) * stretch) - dy; if (sx < 0 || sx >= bw || sy < 0 || sy >= bh || (bx && (sx + dx < bx[0] || sx + dx >= bx[0] + bx[2] || sy + dy < bx[1] || sy + dy >= bx[1] + bx[3]))) continue;
        const j = (sy * bw + sx) * 4, z = B.aux[j]; if (z === 0) continue;
        const sky = z === 255 || B.aux[j + 1] > 20; let c = (B.albedo[j] << 16) | (B.albedo[j + 1] << 8) | B.albedo[j + 2]; if (q.tone) c = q.tone(c, z === 255);
        MIR[(g - G0) * BW + x] = inkOf(c, sky ? ML : MB0, 0);
      }
    }
  }
  // ---- land px, wet sand, bands of depth, rings round what stands, hulls ---------------------------------------------------------------------------
  const bandTo = /** @type {number[]} */ (shore ? shore.bands.map((/** @type {any} */ q) => q.to) : []), BO = bandTo.map((_, i) => ink(/** @type {any} */ (shore).bands[i].colors, MB0)).concat(OB), BM = bandTo.map((_, i) => /** @type {any} */ (shore).bands[i].colors.length - 1).concat(N - 1);
  const hulls = /** @type {any[]} */ (o.hulls ?? []), ways = hulls.map((l) => (l.path ? pathOf(l.path) : null)), HERE = [0, 0], RI = /** @type {number[]} */ ([]), RW = /** @type {number[]} */ ([]);
  for (const q of stands) if (q.ring > 0) {
    const x = q.x - ox - X0, r = q.y - oy - G0, m = 4;
    for (let rr = Math.max(0, Math.floor(r - q.ry - m)); rr <= Math.min(NR - 1, r + q.ry + m); rr++) for (let c = Math.max(0, Math.floor((x - q.rx * 1.6 - m) / CW)); c <= Math.min(GW - 1, (x + q.rx * 1.6 + m) / CW); c++) {
      const dx = c * CW - x, dy = rr - r, e = Math.hypot(dx / q.rx, dy / q.ry), far = (e - 1) * Math.min(q.rx, q.ry * 2.4); if (far < -1.5 || far > 3.4) continue;
      RI.push(rr * GW + c); RW.push(255 * q.ring * clamp(1.15 - Math.max(0, far) * 0.3, 0, 1));
    }
  }
  if (inks.length > 254) throw new Error(`slant: ${inks.length} colours, at most 254`);
  const sway = m$.sway ?? 1, share = m$.share ?? [1, 0.55];

  const le = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1; if (!le) throw new Error('slant: needs a little-endian machine');
  const C32 = Uint32Array.from(inks, (c) => (((c >> 16) & 255) | (c & 0xff00) | ((c & 255) << 16)) >>> 0), EM = Uint32Array.from(glow, (e) => (e & 255) << 8), MT = Uint16Array.from(mats);
  const plainMat = mats.every((m) => m === 0); if (!plainMat && !layer.mat) { if (layer.needMat) layer.needMat(); else layer.mat = new Uint8Array(W * LH * 2); }
  if ((layer.albedo.byteOffset & 3) || (layer.aux.byteOffset & 3)) throw new Error('slant: the arrays of `layer` have to start on a multiple of 4 bytes');
  const A32 = new Uint32Array(layer.albedo.buffer, layer.albedo.byteOffset, W * LH), U32 = new Uint32Array(layer.aux.buffer, layer.aux.byteOffset, W * LH), M16 = layer.mat ? new Uint16Array(layer.mat.buffer, layer.mat.byteOffset, W * LH) : null;
  const bedA = A32.slice(), bedU = U32.slice(), bedM = M16 ? M16.slice() : null, WET = new Uint8Array(W * LH), BZ = Uint8Array.from(bedU, (u) => u & 255);
  /** land as it looks when wet, three steps from soaked to nearly dry */
  const WETA = shore && shore.wet ? [0, 1, 2].map((l) => Uint32Array.from(bedA, (c) => { const h = ((c & 255) << 16) | (c & 0xff00) | ((c >> 16) & 255), w = shore.wet(h, l); return ((((w >> 16) & 255) | (w & 0xff00) | ((w & 255) << 16)) | (c & 0xff000000)) >>> 0; })) : null;
  // land px the surf runs up to are the sea's as well as the land's, whatever their depth; the others keep theirs, and with `run` 0 (a cliff, a quay) all of them do
  if (DS && /** @type {any} */ (shore).run > 0) {
    const land = landOf(/** @type {any} */ (shore).land), reach = -1.7 * /** @type {any} */ (shore).run;
    for (let y = Math.max(0, G0); y < Y1; y++) for (let x = X0; x < X1; x++) if (land(x + ox, y + oy)) { const i = Math.min(NR - 1, y - G0) * GW + Math.min(GW - 2, ((x - X0) / CW) | 0); if (DS[i] > reach || DS[i + 1] > reach) BZ[y * W + x] = 0; }
  }

  // ---- a moment ------------------------------------------------------------------------------------------------------------------------------
  let H = new Float32Array(GN), HS = new Float32Array(GN);
  const E = new Float32Array(GN), SV = new Float32Array(GN), SX = new Float32Array(GN), F = new Uint8Array(GN), LG = new Uint8Array(lights.length ? GN : 0), GS = new Uint8Array(glass ? GN : 0);
  const nc = crests.length ? GN : 0, FV = new Uint8Array(nc), BI = new Uint8Array(nc), HX = new Float32Array(nc), FB = new Float32Array(nc), FH = new Float32Array(nc), FS = new Float32Array(nc);
  const nd = DS ? GN : 0, RD = new Float32Array(nd), WS = new Uint8Array(nd), KB = new Uint8Array(nd), SH = new Float32Array(nd), NI = new Uint8Array(GN), ST = new Float32Array(GN), TC = new Uint8Array(GN); for (let i = 0; i < nd; i++) SH[i] = (noise((i % GW) * CW * 11, ((i / GW) | 0) * 28) - 512) / 114;
  const TOP = new Int16Array(BW), LAST = new Int16Array(BW).fill(LH), YB = new Float32Array(BW), VB = new Float32Array(BW);
  let HZT = hz0, steps = 0, loopT = -1, shown = -1, made = -1, foamAt = -2, piece = 0, dirtyTop = LH, any = false;
  /** the scene's second, the loop, the second on show, the second being made */
  const NOW = new Float64Array(4), WC = new Int32Array(trains.length), Q = new Float64Array(4), stat = new Float32Array(2);
  /** whole turns in the loop of what takes `w` a second */
  const turns = (/** @type {number} */ w) => Math.max(1, Math.round((Math.abs(w) * loopT) / TAU)) * (w < 0 ? -1 : 1);
  const fade = () => Math.max(1, Math.round(255 / (life * HZT))), dry = () => (shore ? Math.max(1, Math.round(255 / (shore.wetFor * HZT))) : 255);
  const RUNUP = Float32Array.from({ length: 257 }, (_, i) => { const p = i / 256; return p < 0.27 ? Math.sin((p / 0.27) * TAU / 4) : p < 0.9 ? Math.cos((((p - 0.27) / 0.63) * TAU) / 4) ** 1.5 : 0; });
  function begin(/** @type {number} */ k) {
    for (let m = 0; m < trains.length; m++) WC[m] = steps ? Math.round((4096 * ((turns(trains[m].w) * k) % steps)) / steps) : Math.round((trains[m].w * k * 4096) / (TAU * HZT)) % 4096;
    NOW[3] = k / HZT; for (let j = 0; j < lit.length; j++) { const at = lit[j]; if (at !== null) ON[j] = at(NOW[3]); }
    for (let j = 0; j < 2; j++) { const w = TAU / (j ? 1.7 : 13), a = steps ? (TAU * ((turns(w) * k) % steps)) / steps : (w * k) / HZT; Q[j * 2] = Math.cos(a); Q[j * 2 + 1] = Math.sin(a); }
  }
  function heights(/** @type {number} */ ra, /** @type {number} */ rb) {
    H.fill(0, ra * GW, rb * GW);
    for (let m = 0; m < trains.length; m++) {
      const { ph, M, G, r0 } = trains[m], sh = 8192 - WC[m], z = rb * GW;
      for (let i = Math.max(ra, r0) * GW; i < z; i++) H[i] += M[i] * G[(ph[i] + sh) & 4095];
    }
    if (nc) { FV.fill(0, ra * GW, rb * GW); BI.fill(0, ra * GW, rb * GW); HX.fill(0, ra * GW, rb * GW); }
    for (let j = 0; j < crests.length; j++) roll(crests[j], ra, rb);
  }
  /** a breaking wave where it is now: height, its face, the foam it is born with */
  const UNEVEN = Float32Array.from({ length: 1024 }, (_, i) => 1.9 * smooth(0.22, 0.75, i / 1024));
  function roll(/** @type {Crest} */ q, /** @type {number} */ ra, /** @type {number} */ rb) {
    const { T0, C, HI, BK, vary, P, n } = q, t = NOW[3];
    for (let r = ra; r < rb; r++) {
      const row = DV[r], least = row * 1.6;
      for (let c = q.c0[r], i = r * GW + c; c < q.c1[r]; c++, i++) {
        let a = t - T0[i]; if (a !== a) continue;
        const m = Math.floor(a / P + 0.5); a -= m * P; const u = a * C[i], e = -0.5 * BK[i], front = Math.max(least, q.front * (1 + 1.8 * (e < 0 ? 0 : e > 1 ? 1 : e))), back = front * 3; if (u < -front || u > back) continue;    // (it steepens before it breaks)
        // every wave of a row is another one: higher here, gone there, some parts of it late to break
        const k = n ? ((m % n) + n) % n : m & 1023, x = c * CW, w = noise(x * 4 + k * 2483, q.id * 1280 + k * 794 + r * 3), h = HI[i] * (1 - vary + vary * UNEVEN[w]); if (h < 0.12) continue;
        const b = BK[i] + 0.00127 * (noise(x * 9 + k * 1357, 10240 + k * 1971) - 512), tall = h * UP[r];
        if (u < 0) {
          const p = FRONT[((-u / front) * 256) | 0]; H[i] += h * p; HX[i] += h * p;
          if (tall > 1.2 && (tall > 6 || b > -0.9)) { FV[i] = (1 + (1 - p) * 254) | 0; FB[i] = b; FH[i] = h; FS[i] = T0[i] + k * 1.7; }
          if (b > 1 && p > 0.4) BI[i] = 210;
        } else {
          const p = h * BACK[((u / back) * 256) | 0]; H[i] += p; HX[i] += p;
          if (u < row && tall > 1.2 && (tall > 6 || b > -0.9)) { FV[i] = 1; FB[i] = b; FH[i] = h; FS[i] = T0[i] + k * 1.7; }
          if (b > 0 && a < 0.4) BI[i] = Math.max(BI[i], Math.min(250, 120 + b * 90));
        }
      }
    }
  }
  // (a sea is as rich in contrast as it is steep, up to a point)
  const HN = 1 / Math.max(0.5, 0.36 * (swell.high + chop.high)), WILD = contrast * Math.min(1, Math.sqrt(steep / 0.11)), KV = (0.8 * WILD) / steep, KH = 0.45 * WILD * HN, KC = (0.62 * WILD) / steep, KB2 = 1.5 * contrast, GL = glass !== null;
  function shades(/** @type {number} */ ra, /** @type {number} */ rb) {
    const D = fade(), thr = 1.7 - caps * 0.95, white = caps > 0;
    for (let r = ra; r < rb; r++) {
      const iv = IV[r], ix = IX[r], u = r > 0 ? GW : 0, d = r < NR - 1 ? GW : 0;
      if (drift !== 0) {                                        // foam goes with the water, by whole cells
        const w = (drift * SZ[r]) / (HZT * CW), k = Math.round(NOW[3] * HZT), m = Math.floor((k + 1) * w) - Math.floor(k * w), a = r * GW, b = a + GW;
        if (m > 0) { F.copyWithin(a + m, a, b - m); F.fill(0, a, a + m); } else if (m < 0) { F.copyWithin(a, a - m, b); F.fill(0, b + m, b); }
      }
      for (let c = 0, i = r * GW; c < GW; c++, i++) {
        const h = H[i], hd = H[i + d], hu = H[i - u], hl = H[c > 0 ? i - 1 : i], hr = H[c < GW - 1 ? i + 1 : i], mu = MA[i] * Q[2] + MB[i] * Q[3], sv = (hd - hu) * iv + mu, sx = (hr - hl) * ix + 0.3 * mu, bv = nc ? (HX[i + d] - HX[i - u]) * iv : 0;
        SV[i] = sv; SX[i] = sx; NI[i] = (sx < -0.64 ? 0 : sx > 0.64 ? 8 : (sx * 6.25 + 4.5) | 0) * 9 + (sv < -0.64 ? 0 : sv > 0.64 ? 8 : (sv * 6.25 + 4.5) | 0);
        // light on the backs, dark down the faces, and a line where the crest is sharp
        let t = KV * (sv - bv), e = KC * ((h + h - hd - hu - (nc ? HX[i] * 2 - HX[i + d] - HX[i - u] : 0)) * iv * 2 + (h + h - hl - hr - (nc ? HX[i] * 2 - HX[c > 0 ? i - 1 : i] - HX[c < GW - 1 ? i + 1 : i] : 0)) * ix) - 0.75; t = (t > 1.5 ? 1.5 : t < -1.6 ? -1.6 : t) + KB2 * bv; e = e < 0 ? 0 : e > 1.7 ? 1.7 : e; ST[i] = t;
        const n = (nc ? h - HX[i] : h) * HN; E[i] = E0[i] + PA[i] * Q[0] + PB[i] * Q[1] + t + e + KH * (n > 1.6 ? 1.6 : n) / HN;
        if (GL) { const g = (n - 0.85) * 1.5 - t * 0.8 - e * 0.25 - 0.45; GS[i] = g <= 0 ? 0 : g >= 1 ? 255 : g * 255; }
        let f = F[i] - D; if (f < 0) f = 0;
        if (white) { const q = n + mu * 1.6 + e * 0.35 - thr; if (q > 0) { const v = 90 + q * 420 - WEB[i] * 0.9; if (v > f) f = v > 255 ? 255 : v; } }
        if (nc && BI[i] !== 0) { const v = BI[i] - WEB[i] * 0.85; if (v > f) f = v; }
        F[i] = f;
      }
      if (DS) beach(r);
    }
  }
  /** a row where the sea meets the land: how far the surf is up, what is wet, how deep the water */
  function beach(/** @type {number} */ r) {
    const q = surf ? crests[0] : null, t = NOW[3], D = dry(), gone = fade(), edge = S.len(2.6), run = /** @type {any} */ (shore).run, dD = /** @type {Float32Array} */ (DS);
    for (let c = 0, i = r * GW; c < GW; c++, i++) {
      const d = dD[i]; let up = 0;
      if (d > -run * 1.7 && d < run && q && SB) {
        const a = (t - SB[i]) / q.P, m = Math.floor(a), k = q.n ? ((m % q.n) + q.n) % q.n : m & 1023, x = c * CW + r * 0.7;
        up = run * RUNUP[((a - m) * 256) | 0] * (0.35 + 0.00093 * noise((x * 8 + k * 1869) | 0, k * 947 + 2304) + 0.00034 * (noise((x * 28 + k * 1306) | 0, k * 589 + 7680) - 512));
        const over = d + up, rises = a - m < 0.29, f = F[i] - gone; F[i] = f < 0 ? 0 : f;
        if (over > 0 && over < edge * 3 && up > 0.5) { const v = over < edge ? (rises ? 250 - WEB[i] * 0.3 : 128 - WEB[i] * 0.7) : rises ? 205 - WEB[i] : 0; if (v > F[i]) F[i] = v; }
      }
      RD[i] = d + up; let w = WS[i] - D; if (w < 0) w = 0; if (d + up > 0) w = 255; WS[i] = w;
      const e = d + (7 * SV[i]) / steep + SH[i]; let b = 0; while (b < bandTo.length && e > bandTo[b]) b++; KB[i] = b;
    }
  }
  /** foam that things wear: the ring round what stands in the water, the bow wave and the wake of a hull */
  function marks() {
    for (let j = 0; j < RI.length; j++) { const i = RI[j], v = RW[j] * (0.62 + 0.5 * Math.max(-0.6, Math.min(1, H[i] * HN * 0.6 + (nc && BI[i] ? 1 : 0)))) - WEB[i] * 0.35; if (v > F[i]) F[i] = v > 255 ? 255 : v; }
    for (let j = 0; j < hulls.length; j++) {
      const q = hulls[j], go = ways[j]; if (go) { go(NOW[3], HERE); q.x = HERE[0]; q.y = HERE[1]; }
      const x = q.x - ox - X0, r = Math.round(q.y - oy - G0), s = SZ[Math.max(0, Math.min(NR - 1, r))], way = q.way ?? 1, fast = q.speed ?? 0.5;
      const wide = q.half * 0.3, k = Math.max(0.5, s);
      for (let dr = -2; dr < 9; dr++) {
        const rr = r + dr; if (rr < 0 || rr >= NR) continue;
        // a curl at the stem, highest where the bow cuts in; foam along the side; a line thrown out from the bow that falls back
        for (let e = -q.half * (1 + 0.5 * fast); e <= q.half + wide; e += CW) {
          const c = Math.round((x + e * way) / CW); if (c < 0 || c >= GW) continue;
          const i = rr * GW + c, back = (q.half - e) / q.half, bow = Math.abs(e - q.half * 0.94) / wide, line = 1.5 + back * 4.2 * k;
          let v = bow < 1 ? fast * (1.25 - 0.75 * bow * bow - Math.abs(dr - 1 - 1.6 * bow) * 0.2) : 0; if (back > 0 && Math.abs(dr - line) < 1) v = Math.max(v, fast * (0.95 - back * 0.24)); if (dr === 0 && e < q.half) v = Math.max(v, 0.26 + 0.34 * fast);
          const f = 255 * v - WEB[i] * 0.62; if (f > F[i]) F[i] = f > 255 ? 255 : f; if (e < q.half && dr >= 0 && dr < 4) E[i] -= 1.6 - dr * 0.4;
        }
      }
    }
  }
  /** streaks under the lamps, a row of them: a column that the backs of the waves widen and their faces cut */
  function glints(/** @type {number} */ r) {
    LG.fill(0, r * GW, r * GW + GW);
    for (let j = 0; j < lights.length; j++) {
      if (!(ON[j] > 0)) continue;
      const l = lights[j], dim = (1 - ON[j]) * (0.35 + 0.65 * l.solid), lx = l.x - ox - X0, n = l.colors.length, down = (r - Math.max(0, Math.round(l.y - oy - G0))) / l.reach; if (down < 0 || down >= 1) continue;
      // (no two rows are equally wide, and the widths trade places slowly)
      const lane = 0.5 + 0.5 * Q[0], w = l.width * (0.7 + 0.9 * down) * (0.5 + ((noise(r * 140 + j * 977, 300) * lane + noise(r * 140 + j * 977, 9000) * (1 - lane)) / 1023) * 1.05), c0 = Math.max(0, Math.floor((lx - w * 4) / CW)), c1 = Math.min(GW - 1, Math.ceil((lx + w * 4) / CW));
      for (let c = c0; c <= c1; c++) {
        const i = r * GW + c, a = Math.max(-1.5, Math.min(1.5, SV[i] / (steep * 1.6))), e = (c * CW - lx + Math.max(-2, Math.min(2, SX[i] / steep)) * w * 0.35) / w;
        const v = l.solid * (1 - 0.75 * down) + a * (0.35 + 0.5 * down) + (1 - l.solid) * -0.55 - e * e * 0.55 - dim;
        if (v > 0) { const t = l.ink + Math.min(n - 1, Math.floor(v * n * 1.15)) + 1; if (LG[i] < t) LG[i] = t; }
      }
    }
  }
  const FN = NF / 225, LO = lights.length > 0, mx = sway * 2, my = sway * 2 * focal;
  /** the colour of the px x of row r, in cell i */
  function pick(/** @type {number} */ x, /** @type {number} */ r, /** @type {number} */ i) {
    const odd = x & 1, f = odd ? (F[i] + F[i + 1]) >> 1 : F[i];
    if (f > 34) { const e = 0.55 + f * FN - WEB[i] * 0.0036 + 0.5 * ST[i] + (noise(x * 47, r * 115) - 512) * 0.0021; return OF + (e <= 0 ? 0 : e >= NF ? NF - 1 : e | 0); }
    if (LO && LG[i] !== 0) return LG[i] - 1;
    if (MIR !== null) {
      const sv = SV[i], part = share[1] + ((share[0] - share[1]) * (NR - 1 - r)) / NR;
      if (sv < (part * 2.6 - 1.3) * steep) { const v = my * sv, h = mx * (V.horizon === null ? 120 : G0 + r - HZ) * SX[i], a = Math.max(0, Math.min(BW - 1, Math.round(x + Math.max(-24, Math.min(24, h))))), b = Math.max(0, Math.min(NR - 1, Math.round(r + Math.max(-60, Math.min(60, v))))), k = MIR[b * BW + a]; if (k !== 255) return k; }
    }
    if (GL && GS[i] > 0) return OG + ((GS[i] * NG) >> 8);
    const e = (odd ? (E[i] + E[i + 1]) * 0.5 : E[i]) + (f > 0 ? 0.6 : 0), b = nd ? KB[i] : 0, m = BM[b];
    return BO[b] + (e <= 0 ? 0 : e >= N - 1 ? m : ((e * (m + 1)) / N) | 0);
  }
  function tones(/** @type {number} */ ra, /** @type {number} */ rb) { for (let r = ra; r < rb; r++) { if (LO) glints(r); for (let c = 0, i = r * GW; c < GW - 1; c++, i++) TC[i] = pick(c * CW, r, i); TC[r * GW + GW - 1] = TC[r * GW + GW - 2]; } }

  const nxy = (/** @type {number} */ x, /** @type {number} */ y) => (((128 + Math.round(clamp(x, -1, 1) * 126)) << 16) | ((128 + Math.round(clamp(y, -1, 1) * 126)) << 24)) >>> 0;
  /** normals by slope, in steps: sideways 9, toward the eye 9; foam on a face */
  const NT = new Uint32Array(81), NF0 = nxy(-0.1, -0.78 * up), NF1 = nxy(0.2, -0.35); for (let a = 0; a < 9; a++) for (let b = 0; b < 9; b++) { const sx = (a - 4) * 0.16 * relief, sv = (b - 4) * 0.16 * relief, m = Math.hypot(1, sx, sv); NT[a * 9 + b] = nxy(-sx / m, (-(up + sv * V.squash) / m) * 0.9 + (sv < 0 ? -sv * 0.8 : 0)); }

  let shaded = 0;
  /** what goes from picture() to breaking() and face(): v, span, broken, seconds | y, y of the row before, v, v before, px of a unit */
  const AT = new Float64Array(9);
  /** a px on the front of a breaker, in cell i: v 0 at the crest .. 1 at the foot of `span` px */
  function face(/** @type {number} */ x, /** @type {number} */ i) {
    const v = AT[0], span = AT[1], b = AT[2], s = AT[3], d = v * span, big = span < 12 ? span / 12 : 1;
    if (b > 0) {                                                // white water: from the crest down, as far as it has fallen, with a ragged foot
      const w = b < 1 ? b * b * (3 - 2 * b) : 1, rag = ((noise(x * 21 + 3328, (s * 400) | 0) - 512) * 0.0088 + (noise(x * 107, (s * 768 + 10240) | 0) - 512) * 0.0024) * big * (w < 0.4 ? w * 2.5 : 1);
      if (d < w * (span + 4) + rag) {
        // it rolls: lumps that travel down the face, lit from above, the foot in shade. Late in its life it has holes
        const p = (span > 14 ? x * 34 : (x * (17 + span * 1.2)) | 0) + 4352, q = ((d - s * 13) * 49) | 0, m = (s * 205) | 0, old = b < 1.2 ? 0 : b > 2.3 ? 1 : (b - 1.2) * 0.9, th = boil(p, q, m);
        if (th > 307 + old * 307 - (d < 3 ? 205 : 0)) {
          const lit = boil(p + 13, q + 61, m) - boil(p - 13, q - 61, m), t = 0.62 + lit * 0.0016 + (th - 512) * 0.0006 - (0.4 * d) / (span > 4 ? span : 4) + (d < 2.5 ? 0.16 : 0);
          shaded = lit < -40 ? NF1 : NF0; return OF + (t <= 0 ? 0 : t >= 1 ? NF - 1 : (t * NF) | 0);
        }
        if (old < 0.45) return OF + (th > 200 && NF > 2 ? 1 : 0);                                          // hollows between the lumps, while it is fresh
      }
    } else if (d < Math.max(0, Math.min(1, (0.55 + b * 1.4 - noise(x * 13, (s * 128) | 0) / 1023) * 4)) * Math.min(2.2, span * 0.3)) return OF + Math.max(0, NF - 1 - (noise(x * 51 + 7936, (s * 256) | 0) > 512 ? 0 : 1));       // not broken yet: a line along the crest, in stretches
    // glass where it is thin, dark down to the foot
    const n = (0.7 * noise(x * 10, (d * 28 - s * 102 + 5120) | 0) + 0.3 * noise(((x + d) * 23 + 1280) | 0, (d * 64 + s * 154) | 0)) / 1023, o = v > 1 ? 0 : 1 - v, l = Math.min(1, Math.max(0, (span - 5.5) / 6, ((span - 2) / 7) * (b > 0 ? 1 : b < -0.8 ? 0 : 1 + b * 1.25))), thin = o * l * (2 - l);
    if (GL && thin > (b < -0.6 ? 0.6 : b > 0.4 ? 0.3 : 0.42 - b * 0.3) + (n - 0.5) * 0.6 + (noise(x * 4 + 9000, (s * 60) | 0) - 480) * 0.0016) { const t = (thin * 1.05 + (n - 0.5) * 1.1 - 0.1) * NG; return OG + (t <= 0 ? 0 : t >= NG ? NG - 1 : t | 0); }
    const q = nd ? KB[i] : 0, m = BM[q], e = ((E0[i] - 1.7 + (n - 0.5) * 1.6 + thin * 1.2 + (v > 0.85 ? 0.7 : 0)) * (m + 1)) / N; return BO[q] + (e <= 0 ? 0 : e >= m ? m : e | 0);
  }
  const rest = (/** @type {number} */ j) => { WET[j] = 0; A32[j] = bedA[j]; U32[j] = bedU[j]; if (M16) M16[j] = /** @type {Uint16Array} */ (bedM)[j]; };

  /** px tp - 1 up to yi of column x on the front of a breaker, between the row before and this one */
  function breaking(/** @type {number} */ x, /** @type {number} */ tp, /** @type {number} */ yi, /** @type {number} */ i, /** @type {number} */ zb) {
    const y = AT[4], yb = AT[5], v = AT[6], vb = AT[7], q = FV[i] !== 0 ? i : FV[i + 1] !== 0 ? i + 1 : i + GW + 1 >= GN ? i : FV[i + GW] !== 0 ? i + GW : i + GW + 1; const rise = FV[q] !== 0 ? FH[q] * AT[8] : 0, b = rise > 0 ? FB[q] : -9; AT[1] = Math.max(2.5, rise); AT[2] = b; AT[3] = rise > 0 ? FS[q] : 0;
    // a face begins as a line under the crest and grows down from there, so that it runs out in a point
    const w0 = Math.max((b + 0.9) / 0.9, (rise - 6) / 6), much = w0 >= 1 ? 9 : w0 * w0 * (3 - 2 * w0), low = TC[i];
    for (let py = tp - 1; py >= yi; py--) {
      const j = py * W + X0 + x, bz = BZ[j]; if (bz !== 0 && bz <= zb) { if (WET[j] !== 0) rest(j); continue; }
      const w = yb - y > 0.5 ? (yb - py) / (yb - y) : 1; AT[0] = vb + (v - vb) * (w < 0 ? 0 : w > 1 ? 1 : w);
      shaded = NF0; const k = AT[0] > much ? low : face(x + X0, q); WET[j] = 1; A32[j] = C32[k]; U32[j] = (zb | shaded) >>> 0; if (M16 !== null) M16[j] = MT[k];
    }
  }
  /** land: its own px, darker while they are wet, with what foam was left there */
  function shoreline(/** @type {number} */ x, /** @type {number} */ g, /** @type {number} */ tp, /** @type {number} */ i) {
    const w = WS[i] - (WEB[i] >> 3), l = w > 165 ? 0 : w > 80 ? 1 : 2, f = F[i];
    for (let py = tp - 1; py >= g; py--) {
      const j = py * W + X0 + x; if (w <= 0 || !WETA || bedU[j] === 0) { if (WET[j] !== 0) rest(j); continue; }
      WET[j] = 1; A32[j] = f > 60 && l === 0 ? C32[OF + Math.min(NF - 1, (f * NF) >> 8)] : WETA[l][j]; U32[j] = bedU[j]; if (M16) M16[j] = /** @type {Uint16Array} */ (bedM)[j];
    }
  }

  // ---- spray: a fan of water thrown up where a breaker meets a thing. All of it left the same place, so the way a px of it was thrown follows from where
  // it is and how long ago that was; what is thrown at like speed stays together, comes apart as it opens, and falls ------------------------------------
  const PULSES = 3, bursts = /** @type {{ x: number, y: number, r: number, t: number, P: number, id: number, v: number, lean: number, zb: number }[]} */ ([]), AIR = new Int32Array(4).fill(-1), G = S.len(150);
  for (const q of stands) {
    if (!(q.spray > 0)) continue;
    const x = q.x - ox - X0, y = q.y - oy, i = clamp(Math.round(y - G0), 0, NR - 1) * GW + clamp(Math.round(x / CW), 0, GW - 1), b = { x, y, r: q.rx, t: q.at ?? 0, P: q.every, id: 0, v: Math.sqrt(2 * G * q.spray), lean: Math.tan((q.lean * Math.PI) / 180), zb: zToByte(V.z(q.y - 1.5)) };
    if (q.every) bursts.push({ ...b, id: bursts.length }); else for (const c of crests) if (c.T0[i] === c.T0[i] && c.HI[i] > 1) bursts.push({ ...b, t: c.T0[i] - 0.35, P: c.every, id: bursts.length, v: b.v * Math.sqrt(clamp(c.HI[i] / 14, 0.35, 1.3)) });
  }
  function spray() {
    for (let e = 0; e < bursts.length; e++) {
      const B = bursts[e], P = steps ? loopT / Math.max(1, Math.round(loopT / (B.P || loopT))) : B.P || 14, w = (NOW[3] - B.t) / P, n = Math.floor(w), a = (w - n) * P; if (a > 3.6) continue;
      const k = ((steps ? n % Math.max(1, Math.round(loopT / P)) : n % 97) + 97) % 97, v0 = B.v * (0.86 + 0.28 * hash2(k, B.id, seed + 91)), zb = B.zb;
      for (let p = PULSES - 1; p >= 0; p--) {
        const s = a - p * 0.2; if (s < 0.04) continue;
        const v = v0 * (1 - 0.16 * p), fly = (2 * v) / G; if (s > fly) continue;
        const drop = 0.5 * G * s * s, wide = B.r * 0.5 + v * s * 0.3, old = s / fly, id = B.id * 1971 + k * 794 + p * 2893, y0 = Math.max(0, Math.floor(B.y - Math.max(v * 1.1 * s - drop, 2))), x0 = Math.max(0, Math.floor(B.x - wide)) & ~1, x1 = Math.min(BW - 1, Math.ceil(B.x + wide + B.lean * v * s)), y1 = Math.min(Y1 - 1, Math.floor(B.y));
        AIR[0] = AIR[0] < 0 ? x0 : Math.min(AIR[0], x0); AIR[1] = AIR[1] < 0 ? y0 : Math.min(AIR[1], y0); AIR[2] = Math.max(AIR[2], x1); AIR[3] = Math.max(AIR[3], y1);
        const fine = 2 ** Math.round(Math.log2(Math.max(4, wide / 2.6))), gone = 1.05 * old ** 2.2;    // (the finest grain stays some 3 px wide while it opens)
        for (let y = y0; y <= y1; y++) {
          const vy = (B.y - y + drop) / (s * v); if (vy > 1.1) continue;
          for (let x = x0; x <= x1; x++) {
            // how far to the side it was thrown; the fan reaches higher in some places than in others
            const vx = (x - B.x - B.lean * v * s * vy) / wide; if (vx > 1 || vx < -1) continue;
            const top = 0.5 + 0.00073 * noise((vx * 691) | 0, id) * (1 - 0.5 * vx * vx), h = vy / top, dens = 1.18 - 0.78 * h * h * h - 0.5 * vx * vx - gone; if (dens < 0.14) continue;
            const j = y * W + X0 + x, bz = BZ[j]; if (bz !== 0 && bz <= zb) continue;
            const g = noise((vx * 2304 + id) | 0, (vy * 1280) | 0) / 1023, q = 0.00041 * noise((vx * 1024 + id * 3) | 0, (vy * 486) | 0) + 0.3 * g + 0.000274 * noise((vx * fine * 256 + id * 7) | 0, (vy * fine * 205) | 0);
            if (q > dens) continue;
            const t = 0.66 + (dens - q) * 0.42 + (g - 0.5) * 0.9 - vx * 0.18 - (1 - Math.min(1, vy)) * 0.22 - old * 0.22, c = OF + (t <= 0 ? 0 : t >= 1 ? NF - 1 : (t * NF) | 0);
            WET[j] = 2; A32[j] = C32[c]; U32[j] = (zb | NF0) >>> 0; if (M16) M16[j] = MT[c];
          }
        }
      }
    }
  }

  /** the picture of the moment on the grid, near rows first: what rises over the rows drawn so far is painted */
  function picture() {
    TOP.fill(Y1); if (nc) { YB.fill(1e6); VB.fill(1); } let y0 = LH;
    for (let r = NR - 1; r >= 0; r--) {
      const g = G0 + r, hu = UP[r], zb = ZB[r], i0 = r * GW;
      for (let x = 0; x < BW; x++) {
        const i = i0 + (x >> 1), odd = x & 1, tp = TOP[x]; let h = odd ? (H[i] + H[i + 1]) * 0.5 : H[i];
        if (nd) {
          const over = odd ? (RD[i] + RD[i + 1]) * 0.5 : RD[i];
          if (over <= 0) { if (g < tp && g >= Y0) { shoreline(x, g, tp, i); TOP[x] = g; } if (nc) { YB[x] = g; VB[x] = 1; } continue; }
          if (/** @type {Float32Array} */ (DS)[i] < 0) h = 0;
        }
        const y = g - h * hu, yi = y < Y0 ? Y0 : (y + 0.5) | 0; let front = false, v = 1, vb = 1, yb = y;
        if (nc) {
          let fv = FV[i]; const f2 = odd !== 0 ? FV[i + 1] : fv;
          if (fv !== f2) { const e = HX[i + 1] > HX[i]; fv = ((fv !== 0 ? fv : e ? 255 : 1) + (f2 !== 0 ? f2 : e ? 1 : 255)) >> 1; }      // (between two cells: half way down the face)
          vb = VB[x]; yb = YB[x]; if (fv !== 0) { v = (fv - 1) / 254; front = true; } else { v = 0; front = vb < 1; } YB[x] = y; VB[x] = fv !== 0 ? v : 1; }
        if (yi >= tp) continue;
        TOP[x] = yi;
        if (front) { AT[4] = y; AT[5] = yb; AT[6] = v; AT[7] = vb; AT[8] = hu; breaking(x, tp, yi, i, zb); continue; }
        let k = TC[i]; if (odd !== 0 && TC[i + 1] !== k) k = pick(x, r, i);
        let bits = (zb | EM[k] | NT[NI[i]]) >>> 0, col = C32[k], m = MT[k], py = tp - 1, j = py * W + X0 + x;
        if (tp - yi > 1 && r < NR - 1) {                          // a steep front: its lower half is the row before
          const q = i + GW, k2 = TC[q], b2 = (ZB[r + 1] | EM[k2] | NT[NI[q]]) >>> 0, c2 = C32[k2], m2 = MT[k2];
          for (const half = yi + ((tp - yi + 1) >> 1); py >= half; py--, j -= W) {
            const bz = BZ[j]; if (bz !== 0 && bz <= zb) { if (WET[j] !== 0) rest(j); continue; }
            WET[j] = 1; A32[j] = c2; U32[j] = b2; if (M16 !== null) M16[j] = m2;
          }
        }
        for (; py >= yi; py--, j -= W) {
          const bz = BZ[j]; if (bz !== 0 && bz <= zb) { if (WET[j] !== 0) rest(j); continue; }
          WET[j] = 1; A32[j] = col; U32[j] = bits; if (M16 !== null) M16[j] = m;
        }
      }
    }
    for (let x = 0; x < BW; x++) { const t = TOP[x]; for (let py = LAST[x]; py < t; py++) { const j = py * W + X0 + x; if (WET[j]) rest(j); } y0 = Math.min(y0, t, LAST[x]); LAST[x] = t; }
    if (bursts.length) {
      if (AIR[2] >= 0) { for (let y = AIR[1]; y <= AIR[3]; y++) for (let x = AIR[0]; x <= AIR[2]; x++) { const j = y * W + X0 + x; if (WET[j] === 2) rest(j); } y0 = Math.min(y0, AIR[1]); }
      AIR.fill(-1); spray(); if (AIR[2] >= 0) y0 = Math.min(y0, AIR[1]);
    }
    dirtyTop = Math.min(dirtyTop, y0); any = true;
  }

  // ---- when -------------------------------------------------------------------------------------------------------------------------------------
  const wrap = (/** @type {number} */ k) => (steps ? ((k % steps) + steps) % steps : k);
  const units = NR * 3, lasting = caps > 0 || crests.length > 0 || RI.length > 0 || hulls.length > 0 || DS !== null;
  /** units a..b of the work on a step: its heights row by row, then its shades */
  function work(/** @type {number} */ a, /** @type {number} */ b) { if (a < NR) heights(a, Math.min(b, NR)); if (b > NR && a < 2 * NR) { shades(Math.max(0, a - NR), Math.min(NR, b - NR)); if (b >= 2 * NR) marks(); } if (b > 2 * NR) tones(Math.max(0, a - 2 * NR), b - 2 * NR); }
  function prepare(/** @type {number} */ k) {
    if (foamAt < -1 || foamAt !== wrap(k - 1)) {              // foam is what the seconds before have left
      F.fill(0); WS.fill(0); const n = lasting ? Math.ceil(255 / Math.min(fade(), dry())) + 1 : 0;
      for (let j = n; j > 0; j--) if (steps || k - j >= 0) { begin(wrap(k - j)); work(0, 2 * NR); }
    }
    made = k; piece = 0; foamAt = -2; begin(k);
  }
  function weave(/** @type {number} */ T) { loopT = T; HZT = stepRate(hz0, T); steps = T > 0 ? Math.max(1, Math.round(T * HZT)) : 0; shown = made = -1; foamAt = -3; for (const q of crests) { q.n = steps ? Math.max(1, Math.round(T / (q.every || T))) : 0; q.P = steps ? T / q.n : q.every || 14; } }
  function turn() {
    const t = NOW[0], T = NOW[1]; if (T !== loopT) weave(T);
    const u = T > 0 ? t - Math.floor(t / T) * T : t, k = T > 0 ? Math.floor((u / T) * steps + 1e-6) % steps : Math.max(0, Math.floor(t * HZT + 1e-6)), parts = Math.max(1, Math.round(60 / HZT) - 1);
    if (k !== shown) {
      if (made !== k) prepare(k);
      work(piece, units); piece = units; foamAt = k; picture(); stat[0] = 1; const h = HS; HS = H; H = h; shown = k; made = -1; NOW[2] = k / HZT;
    } else {
      stat[0] = 0; if (made < 0) prepare(wrap(k + 1));
      if (piece < units) { const b = Math.min(units, piece + Math.ceil(units / parts)); work(piece, b); piece = b; if (piece >= units) foamAt = made; }
    }
  }
  /** px the water shown stands over the flat place (x, y), into LIFT[k] */
  const LIFT = new Float64Array(4);
  function lift(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ k) {
    const u = Math.max(0, Math.min(GW - 1.001, (x - ox - X0) / CW)), v = Math.max(0, Math.min(NR - 1.001, y - oy - G0)), a = Math.floor(u), b = Math.floor(v), f = u - a, g = v - b, i = b * GW + a, p = HS[i] + (HS[i + 1] - HS[i]) * f, q = HS[i + GW] + (HS[i + GW + 1] - HS[i + GW]) * f;
    LIFT[k] = (p + (q - p) * g) * UP[b]; LIFT[3] = SZ[b] * drift;
  }

  // a breaker meets what stands in it: where, how fast the spray goes up, how wide
  const TO = createTouches();
  const struck = (/** @type {number} */ t, /** @type {number} */ dt) => {
    for (let e = 0; e < bursts.length && dt > 0; e++) {
      const B = bursts[e], P = steps ? loopT / Math.max(1, Math.round(loopT / (B.P || loopT))) : B.P || 14, a = (t - B.t) / P;
      if (Math.floor(a + 1e-9) !== Math.floor((t - dt - B.t) / P + 1e-9)) TO.add(B.x + X0 + ox, B.y + oy, B.v, 2 * B.r, e);
    }
  };
  /** @type {any} */ let R = null;
  /** @type {any} */
  const kit = {
    kind: 'slant', bounds: new Float32Array([X0 + ox, Math.max(0, Y0 - 60) + oy, BW, Y1 - Y0 + 60]), count: BW * (Y1 - Y0), reactive: false, stat, lit: false, view: V, hulls,
    /** Show it at second t (the manager does it by update). @param {number} t @param {number} [T] the loop, s */
    time(t, T = Math.max(0, loopT)) { NOW[0] = t; NOW[1] = T; turn(); },
    update(/** @type {number} */ dt, /** @type {LiveCtx} */ ctx) { NOW[0] = ctx.v[CT]; NOW[1] = Math.max(0, ctx.v[CLOOP]); TO.clear(); struck(NOW[0], dt); turn(); },
    sync(/** @type {any} */ r) { R = r; if (any) { r.updateLayerRect(name, X0, dirtyTop, BW, Y1 - dirtyTop, false); any = false; dirtyTop = LH; } },
    /** px the water stands over its flat row at the place that would lie on (x, y) */
    rise(/** @type {number} */ x, /** @type {number} */ y) { lift(x, y, 0); return LIFT[0]; },
    /** Is the flat place (x, y) of it, not of the land or beside it? @param {number} x @param {number} y */
    solidAt(x, y) { const c = (x - ox - X0) / CW, r = Math.floor(y - oy - G0); return c >= 0 && c < BW / CW && y - oy >= Y0 && y - oy < Y1 && !(DS && DS[r * GW + Math.floor(c)] < 0); },
    /** the first row at or below y where it lies flat; Infinity: none @param {number} x @param {number} [y] */
    surfaceY(x, y = Y0 + oy) { for (let v = Math.max(Y0 + oy, Math.floor(y)); v < Y1 + oy; v++) if (kit.solidAt(x, v)) return Math.max(y, v); return Infinity; },
    /** px it has carried what lies there @param {number} x @param {number} y @param {any} out */
    at(x, y, out) { lift(x, y, 0); out[0] = 0; out[1] = -LIFT[0]; },
    vel(/** @type {number} */ x, /** @type {number} */ y, /** @type {any} */ out) { lift(x, y, 0); out[0] = LIFT[3]; out[1] = 0; },
    /** What falls into it leaves no ring of its own, it is only told on. @param {number} x @param {number} y @param {number} v px/s @param {number} [w] px */
    touch(x, y, v, w = 1) { if (!kit.solidAt(x, y)) return false; TO.add(x, y, v, w); return true; },
    /** How a thing lies in the water whose middle is over the flat place (x, y), `half` px to each side: out = [px to lift it, dy/dx along it, px/s sideways].
     * @param {number} x @param {number} y @param {number} half @param {any} out */
    float(x, y, half, out) { lift(x - half, y, 0); lift(x, y, 1); lift(x + half, y, 2); out[0] = (LIFT[0] + LIFT[1] * 2 + LIFT[2]) / 4; out[1] = (LIFT[0] - LIFT[2]) / (2 * half); out[2] = LIFT[3]; return out; },
    remove() { for (let j = 0; j < WET.length; j++) if (WET[j]) rest(j); if (R) R.updateLayerRect(name, 0, 0, W, LH, false); },
    reset() { shown = made = -1; foamAt = -3; TO.clear(); },
  };
  onPlane(kit, q.plane);
  kit.time(0, 0);
  return TO.on(kit);
}
