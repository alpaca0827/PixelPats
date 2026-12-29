// @ts-check
// lobes/mottled — a form for paintLobes (lobes.js): FLAT PATCHES CUT OUT OF A NOISE, for the unlit sky layer and for what lies far off: streets and
// scales of cloud, bars at evening, smoke over a town, foam on dark water. The side that faces the light is lit, the far side and the belly lie in shade.
//
//   paintLobes(plate, { laid: mottled({ cell: [120, 18], cover: 0.4 }), box: [0, 120, plate.w, 80], colors: [4, 3, 2, 1], sun: [-1, -0.8], seed });
//   plate.flush(sky, [SKY[3], SKY[4], SKY[6], SKY[8]]);                     // on a Plate the colours are its tones; on a layer they are colours
//
// mottled({ ... })   px of the target; what is left out follows the frame. Give nothing at all, and the seed decides what sky it is
//   cell   [across, down] px of the large shapes ([90, 22]): [230, 9] bars, [84, 36] heaps, [19, 9] scales, [64, 11] with slant 5.5 mares' tails
//   cover .45   share of the box that is covered · soft .6   0 … 1: how much it thins toward the top and the foot of the box · fade 0   share of its
//               height over which it ends at the top: .14, and a high cover ends in no line there
//   belly 4     px of shade along the underside · slant 0   px a patch leans per px of its height · patch 0   0 … 1: how much they gather in one part of it
//   at     (x, y) => about −.5 … .5, added to the density there: a bank over one place, a clear sky over another
//
// COLOURS thin → dense: [rim, lit, body, shade], or three without a rim. The rim is the outermost px of the lit edge.
// SUN the way its light travels ([1, .5]), env.sun, or { at: { x, y } }: a light that stands in the picture, a moon among them, a fire under them.
// THE TRAITS (paint/soft-traits.js) as they come: round, whole, none. The box may be wider than one wants to see: it is cut there in a straight line.

import { takes } from '../core/options.js';
import { hash2, valueNoise } from '../core/rng.js';
import { seedOf } from '../core/style.js';
import { createSoftFinish } from '../paint/soft-traits.js';
import { clamp, traitsOf } from './shared.js';

const OPTIONS = takes('mottled', 'cell cover soft fade belly slant patch at');

/** 3-octave value noise stretched to full contrast (the sum clusters round 0.5): 0..1 */
const fbm3 = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ seed) => {
  const n = valueNoise(x, y, seed) * 0.55 + valueNoise(x * 2.03 + 7.1, y * 2.03 + 3.3, seed + 1) * 0.3 + valueNoise(x * 4.1 + 1.7, y * 4.1 + 9.2, seed + 2) * 0.15;
  const t = Math.min(1, Math.max(0, (n - 0.22) / 0.56));
  return t * t * (3 - 2 * t);
};

/** What a sky is whose maker says nothing of it: low bars or round heaps, scattered or closed, upright or swept, by its seed. @param {number} seed */
function bySeed(seed) {
  const h = (/** @type {number} */ n) => hash2(seed * 13 + 5, 41 + n, 7), flat = h(0), wide = 20 + 260 * h(1) ** 1.4, swept = h(2) > 0.7;
  return { cell: [wide, Math.max(8, wide * (0.05 + 0.42 * (1 - flat) ** 2))], cover: 0.32 + 0.4 * h(3) ** 1.6, soft: 0.2 + 0.6 * h(4), fade: 0.14, belly: 1 + 7 * (1 - flat), slant: swept ? 1 + 4 * h(5) : 0, patch: 0.5 * h(6) };
}

/**
 * Flat patches cut out of a noise, for paintLobes (the header).
 * @param {{ cell?: ArrayLike<number>, cover?: number, soft?: number, fade?: number, belly?: number, slant?: number, patch?: number, at?: (x: number, y: number) => number }} [o]
 */
export const mottled = (o = {}) => ({ ...o, paint });
paint.whole = ['cell', 'belly'];

/** @param {any} pb a Plate or a PixelBuf @param {any} o @param {import('./shared.js').Painted} q */
function paint(pb, o, q) {
  OPTIONS(o);
  const S_ = q.S, seed = seedOf(q.seed, 9), R = Object.keys(o).every((k) => o[k] === undefined) ? bySeed(seed) : null, C = q.colors, n = C.length, box = q.box;
  if (!box) throw new Error('paintLobes: mottled() needs a box [x, y, w, h]');
  const cover = o.cover ?? R?.cover ?? 0.45, cx = o.cell ? o.cell[0] : S_.px(R?.cell[0] ?? 90), cy = o.cell ? o.cell[1] : S_.px(R?.cell[1] ?? 22), slant = o.slant ?? R?.slant ?? 0, patch = o.patch ?? R?.patch ?? 0;
  const x0 = Math.max(0, box[0]), x1 = Math.min(pb.w, box[2] === undefined ? pb.w : box[0] + box[2]), top = Math.max(0, box[1]), bot = Math.min(pb.h, box[1] + box[3]);
  // (toward the light: its own way turned round; one that stands in the picture, another from every px. An array is a direction, and has a method `at`)
  const sun = q.sun ?? [1, 0.5], stood = sun.length >= 2 ? null : sun.at ?? null, d = stood ? [0, 0] : sun.dir ?? sun, L = [-d[0], -d[1]], k = Math.max(2, Math.min(cx, cy) * 0.18), px = stood ? stood.x ?? stood[0] : 0, py = stood ? stood.y ?? stood[1] : 0;
  let ll = stood ? 1 : Math.hypot(L[0], L[1]) || 1, lx = stood ? 0 : (L[0] / ll) * k, ly = stood ? 0 : (L[1] / ll) * k;
  const soft = o.soft ?? R?.soft ?? 0.6, fade = o.fade ?? R?.fade ?? 0, belly = o.belly ?? S_.px(R?.belly ?? 4), thr = 1 - cover, band = Math.max(1, bot - top), at = o.at;
  /** the light that comes, which of the colours: rim, lit, body, shade */
  const RIM = n > 3 ? 0 : -1, LIT = n > 3 ? 1 : 0, BODY = Math.min(n - 1, LIT + 1), SHADE = n - 1;
  const dens = (/** @type {number} */ X, /** @type {number} */ Y) => {
    const v = (Y - top) / band;                                       // 0 top … 1 bottom
    if (v <= 0 || v >= 1) return 0;
    const prof = Math.min(1, v / 0.55) * Math.min(1, (1 - v) / 0.12);  // grows down to a firm belly
    const open = fade > 0 ? Math.min(1, v / fade) : 1;               // (and does not end in a line at the top)
    const lean = slant ? slant * (bot - Y) : 0, near = patch ? patch * (valueNoise((X + lean) / S_.len(170), Y / S_.len(70), seed + 7) * 1.6 - 0.95) : 0;
    return fbm3((X + lean) / cx, Y / cy, seed) * (1 - soft + soft * prof) * open + near + (at ? at(X, Y) : 0);
  };
  const T = traitsOf(q), W = Math.max(1, Math.ceil(x1 - x0)), H = Math.max(1, Math.ceil(bot - top)), N = W * H, plain = !(T.torn || T.shared || T.stands);
  const tone = new Int8Array(plain ? 0 : N).fill(-1), mask = new Uint8Array(tone.length), light = new Float32Array(tone.length), calm = new Float32Array(tone.length), thin = new Float32Array(tone.length), was = new Float32Array(tone.length);
  let count = 0;
  for (let Y = top, i = 0; Y < bot; Y++) for (let X = x0; X < x1; X++, i++) {
    const d = dens(X, Y);
    if (d <= thr) { if (!plain) thin[i] = 1; continue; }
    if (stood) { ll = Math.hypot(px - X, py - Y) || 1; lx = ((px - X) / ll) * k; ly = ((py - Y) / ll) * k; }
    const toward = dens(X + lx, Y + ly), away = dens(X - lx, Y - ly);
    let t = BODY;
    if (toward < d - 0.035) t = LIT;
    else if (away < d - 0.05 || dens(X, Y + belly) <= thr) t = SHADE;
    if (RIM === 0 && t === LIT && dens(X + lx * 0.4, Y + ly * 0.4) <= thr) t = RIM;
    count++;
    if (plain) { pb.put(X, Y, C[t]); continue; }
    mask[i] = 1; was[i] = t; light[i] = clamp(0.5 + (d - toward) * 4); calm[i] = clamp(0.5 + (d - toward) * 1.6 + 0.3 * (0.5 - (Y - top) / band)); thin[i] = clamp(1 - (d - thr) * 5);
  }
  if (plain) return { count };
  // the traits: the same patches, torn, cut by shares, or with something under them
  const F = createSoftFinish(W, H, { edge: T.edge, inside: T.inside, foot: T.foot, wind: [Math.sign(slant) * -40 || 40, 0], seed, unit: S_ });
  F.edge(mask, 0, [was, light, calm], thin);
  if (T.shared) F.inside(mask, light, calm, tone); else for (let i = 0; i < N; i++) tone[i] = mask[i] ? 3 - Math.round(was[i] + (n > 3 ? 0 : 1)) : -1;
  if (T.stands) F.foot(mask, tone, () => H - 1, 0);
  const most = T.shared ? F.tones - 1 : 3;
  count = 0;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) if (tone[i] >= 0) { count++; pb.put(x0 + x, top + y, C[clamp(Math.round(((most - tone[i]) / most) * (n - 1)), 0, n - 1)]); }
  return { count };
}
