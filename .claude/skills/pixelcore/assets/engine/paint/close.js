// @ts-check
// paint/close — HOW A PICTURE ENDS AT ITS EDGES. Most need nothing there: the ground runs out, the sky goes on, and the eye stays with the
// subject because the edges are the calmest place of the frame. When something must hold the eye, take ONE of these six ways, on ONE side, and
// make it of the scene's own stuff: a shape to fill with any material (paintSurface). Two dark corners at the foot are none of them: that
// is the frame every picture of this kind has had.
//
//   const near = layerStack({ planes: […], near: [{ name: 'fore', z: 0.22, parallax: 1.1 }] });      // a near plane the key still reaches
//   const s = closeShape('side', { w: L.w, h: L.h, seed });                                          // left or right, by the seed
//   paintSurface(L, s, formRelief({ shape: s, round: 20 }), { ramp: BARK, body: 3 });                 // the scene's own ramp, its middle steps
//   paintSurface(play, closeShape('lead', { w, h, to: [0.62, 0.71] }), ground, { ramp: SAND, body: 5 });     // a path up to the hero
//
// THE SIX WAYS (CLOSE_WAYS: rows of numbers; a row of your own does as well), what each can be, and the tone it wants
//   side   one upright mass, cut by one side of the frame, the other side open: a trunk, the end of a wall, a curtain        middle tones
//   over   something comes in from above, deepest off the middle, the foot stays open: eaves, a bough, an awning, sails      middle tones
//   foot   the ground itself comes nearer on one side and falls away to nothing: a bank, a table's edge, a snow drift        the ground's own
//   lead   a band enters at a lower corner and narrows toward `to`, where the eye shall go: a path, a furrow, a rail, a wake  a step lighter
//   veil   something pale and soft lies along the foot, its top in lobes, thin in places: mist, spray, blossom, dust          the LIGHTEST steps
//   cast   the shadow of what stands outside the picture falls in: a window's bars, branches, a passer-by                    the play plane, a step down
// Six more that are no shape: quiet edges (fewer marks, less contrast there), a line of the scene that turns back into the picture, a figure at
// the side that looks in, a lit place away from the middle, a colour that is only in the middle, a frame of another aspect.
//
// OPTIONS   w, h: the layer or the view, px (required) · on: 'left' | 'right' (by the seed) · size: × the row's own (1) · to: [x, y] shares, for
// lead ([.55, .62]) · seed (the work's, core/style.js) · unit. Shapes are px of the layer: on a layer that scrolls give the `x` it begins at.
// A ROW   from: 'side' | 'top' | 'foot' | 'corner' · deep: how far it reaches in, a share of the frame's height · long 0 … 1: how much of its edge it takes ·
// lean: how unlike its two ends are · rough: px its edge is broken by, cell: px a break is long · lobes 0 … 1 round and soft instead · holes 0 … 1 ·
// bars: so many slanted strips instead of a mass · narrow: how thin the far end of a band is

import { hash2, valueNoise } from '../core/rng.js';
import { scaleOf } from '../core/scale.js';
import { rowOf, seedOf } from '../core/style.js';
import { takes } from '../core/options.js';
import { shapeCurve, shapeFn } from './form-shape.js';

/** The ways by their names (the head of this file). @type {Readonly<Record<string, Readonly<Record<string, any>>>>} */
export const CLOSE_WAYS = Object.freeze({
  side: Object.freeze({ from: 'side', deep: 0.2, long: 1, lean: 0.35, rough: 5, cell: 26 }),
  over: Object.freeze({ from: 'top', deep: 0.24, long: 0.62, lean: 0.8, rough: 6, cell: 15 }),
  foot: Object.freeze({ from: 'foot', deep: 0.2, long: 0.74, lean: 1, rough: 3, cell: 22 }),
  lead: Object.freeze({ from: 'corner', deep: 0.3, narrow: 0.07 }),
  veil: Object.freeze({ from: 'foot', deep: 0.15, long: 1, lean: 0.45, lobes: 1, cell: 44, holes: 0.3 }),
  cast: Object.freeze({ from: 'foot', deep: 0.46, long: 0.7, lean: 0.4, bars: 5 }),
});

const CLOSE_SHAPE_OPTIONS = takes('closeShape', 'w h x y on:left|right size to seed unit');

/**
 * THE SHAPE THAT CLOSES A PICTURE one way (the head of this file).
 * @param {string | Record<string, any>} way a name of CLOSE_WAYS or a row like those
 * @param {{ w: number, h: number, x?: number, y?: number, on?: 'left' | 'right', size?: number, to?: ArrayLike<number>, seed?: number, unit?: any }} o
 * @returns {import('./form-shape.js').Shape}
 */
export function closeShape(way, o) {
  CLOSE_SHAPE_OPTIONS(o);
  const W = Math.round(o.w), H = Math.round(o.h), X = o.x ?? 0, Y = o.y ?? 0, seed = seedOf(o.seed, 8), R = rowOf(way, CLOSE_WAYS, seed, 'closeShape: the way'), S = scaleOf(o.unit ?? [W, H]);
  const left = o.on ? o.on === 'left' : hash2(seed, 71, 7) < 0.5, size = o.size ?? 1, deep = R.deep * H * size, r = (/** @type {number} */ k) => hash2(k, 72, seed);
  if (R.from === 'corner') {
    // a band that comes in at the lower corner, wide, and ends narrow at `to`, with one bend on the way
    const to = o.to ?? [0.55, 0.62], x1 = to[0] * W, y1 = to[1] * H, x0 = left ? -0.04 * W : 1.04 * W, y0 = H * (1.02 - 0.1 * r(1)), bend = (0.5 + 0.5 * r(2)) * (y0 - y1) * (r(3) < 0.5 ? -0.3 : 0.45);
    const s = shapeCurve([x0, y0, x0 + (x1 - x0) * 0.42, y0 + (y1 - y0) * 0.32 + bend, x0 + (x1 - x0) * 0.8, y0 + (y1 - y0) * 0.8 - bend * 0.25, x1, y1], { width: (t) => Math.max(1, deep * ((1 - t) ** 1.6 * (1 - R.narrow) + R.narrow)) });
    const cut = shapeFn(0, 0, W, H, (x, y) => { const i = x - s.x, j = y - s.y; return i >= 0 && j >= 0 && i < s.w && j < s.h && s.m[j * s.w + i] ? 1 : 0; });
    return { ...cut, x: X, y: Y };
  }
  const side = R.from === 'side', n = side ? H : W, reach = Math.max(1, n * R.long), cell = S.px(R.cell ?? 20), rough = S.len(R.rough ?? 0) * Math.min(1.6, size);
  /** how far it stands in at place i along its edge (0: the end it is deepest at) */
  const depth = (/** @type {number} */ i) => {
    const t = i / reach;
    if (t >= 1) return 0;
    const fall = side ? 1 - R.lean * (0.5 - Math.abs(t - 0.35 - 0.3 * r(4))) * 1.2 * r(5) - R.lean * 0.35 * t : (1 - t ** (1.1 + r(5))) * R.lean + (1 - R.lean) * Math.min(1, (1 - t) * 6);
    let d = deep * fall * (0.86 + 0.28 * valueNoise(i / (cell * 3.1), 1.5, seed + 73));
    if (R.lobes) { const c = i / cell, f = c - Math.floor(c), e = (Math.floor(c) + (f > 0.5 ? 1 : 0)), g = (c - e) * 2; d *= 0.62 + 0.38 * (0.5 + hash2(e, 74, seed)) * Math.sqrt(Math.max(0, 1 - g * g * 0.8)); } else d += rough * (hash2(Math.floor(i / cell + hash2(Math.floor(i / (cell * 2)), 75, seed)), 76, seed) * 2 - 1.2);
    return Math.max(0, d);
  };
  const D = new Float32Array(n); for (let i = 0; i < n; i++) D[i] = depth(i);
  const s = shapeFn(0, 0, W, H, (x, y) => {
    const along = side ? H - 1 - y : left ? x : W - 1 - x, into = side ? (left ? x : W - 1 - x) : R.from === 'top' ? y : H - 1 - y;
    if (R.bars) {
      // strips across the ground, each narrower and nearer to the next toward the back; their feet at the edge they come from
      const v = into / Math.max(1, deep), q = along / reach + v * (0.55 + 0.3 * r(6)), k = q * R.bars * 1.25;
      return v < 1 && q < 1 + 0.4 * v && k - Math.floor(k) < 0.62 - 0.12 * v ? 1 : 0;
    }
    if (into >= D[Math.max(0, Math.min(n - 1, along))]) return 0;
    if (R.holes && into > D[along] * 0.25 && valueNoise(x / (cell * 1.4), y / (cell * 0.3), seed + 77) < R.holes) return 0;
    return 1;
  });
  return { ...s, x: X, y: Y };
}
