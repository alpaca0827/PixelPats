// @ts-check
// paint/trees — TREES BY THEIR HABIT: how a kind holds its boughs, where its trunk is bare, how its crown is built of masses. One general
// tree drawn after a row of numbers, so that a spruce, a birch, a willow and a palm are four rows and not four painters, and no two
// trees of a kind have one outline.
//
//   paintTree(L, { x: 300, y: 330, h: 120, kind: 'spruce', ramp: NEEDLES, bark: BARK, seed });       // one
//   paintWood(L, { x: 0, y: 300, w: 640, h: 90, ramp: LEAF, bark: BARK, seed });                     // a wood along a ground line, sown
//   paintWood(far, { x: 0, y: (x) => top[x], w: 640, h: 22, stand: 'north', ramp: HAZE, detail: 0.2 });   // on the crest of a far hill
//
// WHICH TREE PAINTER. This one for a tree that stands in a picture. growPlant (grow.js): one that grows, climbs, sheds its leaves. crownMass
// (tree.js): one mass of leaves by itself. crownBand (backdrop.js): the edge of a wood as a band.
//
// OPTIONS of paintTree (px are your buffer's)
//   x, y     the middle of its foot, the ground row                                                                     (required)
//   h        px from the ground to its top                                                                              (required)
//   ramp     leaves or needles, dark to light, 4 steps and more · bark: the trunk (the two darkest of `ramp`)           (ramp required)
//   kind     a name of TREE_KINDS or a row of your own ({ ...TREE_KINDS.oak, forks: 6 }). Left out: one of the `stand`, by the seed
//   seed     (the work's, core/style.js) every tree of a kind is another one
//   snow     a ramp: what lies on it · snowy 0 … 1: how much (.6)
//   light    the way toward the key ([-.5, -1]) · body: the ramp step its middle tone sits on (the middle)
//   detail   0 … 1: under .34 two tones and no bark, for a far plane (1) · lean: px its top stands off its foot (by the row)
// paintWood: the same, and
//   stand    a name of TREE_STANDS (north, slope, heath, park, river, south, coast) or a list of kinds. Left out: one of the first five, by
//            the seed, so that two works do not stand in the same wood
//   x, w     the strip it stands on; y a row, or (x) => row · h: the height of a middle one; it is sown (scatter.js): one large among many small,
//            in groups with clearings. minDist (.42 × h), empty, density, even, sizes, max: as sow · places: rows x, y, k of your own instead
// Both return what stands there: { kind, x, y, h, top: [x, y], box: [x0, y0, x1, y1], tips: [x, y, …] }, a wood a list, far (small) first.
//
// A ROW of TREE_KINDS (shares are of the height)
//   thick    the trunk at its foot · bare: how far up it has no crown · lean, bow: how far its top and its middle may stand off the foot
//   boughs   { tiers, wide, taper 1 a cone, less a bulge, more a spire, droop degrees, curl 0 … 1 tips that rise, deep how far a bough
//            hangs over the next (1), ragged 0 … 1, miss 0 … 1 boughs that are gone }                                  a conifer
//   masses   { n, wide, high, flat 0 … 1, gaps 0 … 1 sky between, leaf px, loose 0 … 1 how far apart they stand, hang share of the height that
//            trails from them }                                                                                        a crown of leaves
//   fronds   { n, long, droop }                                                                                         a palm, a tree fern
//   forks    limbs from the trunk into the crown · twigs 0 … 3: how often they part again
//
// LIGHT. Every px has its normal, turned as the whole crown is and as its bough or mass is, so the key models it; the paint itself holds only the
// step between the top of a bough and its shade. LIMITS. Baked, it does not sway: createWarp on its box moves it. Under 14 px it is a mark.

import { hash2, valueNoise } from '../core/rng.js';
import { scaleOf } from '../core/scale.js';
import { rowOf, seedOf } from '../core/style.js';
import { takes, takenBy } from '../core/options.js';
import { rampAt } from './tone.js';
import { quantNormal, SHAPE_N } from './surface.js';
import { sow } from './scatter.js';

const frozen = (/** @type {Record<string, Record<string, any>>} */ t) => { for (const r of Object.values(t)) { for (const v of Object.values(r)) if (typeof v === 'object') Object.freeze(v); Object.freeze(r); } return Object.freeze(t); };
/** Trees that go by a name: rows of the head of this file. @type {Readonly<Record<string, Readonly<Record<string, any>>>>} */
export const TREE_KINDS = frozen({
  spruce: { thick: 0.035, bare: 0.04, lean: 0.02, boughs: { tiers: 15, wide: 0.19, taper: 0.9, droop: 26, curl: 0.45, deep: 1.25, ragged: 0.8, miss: 0.04 } },
  fir: { thick: 0.045, bare: 0.09, lean: 0.01, boughs: { tiers: 10, wide: 0.21, taper: 1.05, droop: 4, curl: 0.5, deep: 0.85, ragged: 0.35, miss: 0 } },
  larch: { thick: 0.03, bare: 0.12, lean: 0.05, boughs: { tiers: 13, wide: 0.2, taper: 0.75, droop: 12, curl: 0.6, deep: 0.5, ragged: 0.9, miss: 0.2 } },
  pine: { thick: 0.04, bare: 0.42, lean: 0.1, bow: 0.06, forks: 6, masses: { n: 8, wide: 0.26, high: 0.3, flat: 0.86, gaps: 0.24, leaf: 2, loose: 1 } },
  juniper: { thick: 0.03, bare: 0.05, lean: 0.03, masses: { n: 3, wide: 0.085, high: 0.5, flat: 0, gaps: 0.02, leaf: 1, loose: 0.1 } },
  poplar: { thick: 0.035, bare: 0.12, lean: 0.03, forks: 3, masses: { n: 6, wide: 0.13, high: 0.44, flat: 0, gaps: 0.16, leaf: 2, loose: 0.35 } },
  oak: { thick: 0.095, bare: 0.24, lean: 0.05, bow: 0.04, forks: 5, masses: { n: 8, wide: 0.5, high: 0.34, flat: 0.2, gaps: 0.2, leaf: 2, loose: 0.45 } },
  birch: { thick: 0.028, bare: 0.3, lean: 0.07, bow: 0.05, forks: 5, masses: { n: 8, wide: 0.22, high: 0.36, flat: 0, gaps: 0.5, leaf: 2, loose: 0.6, hang: 0.08 } },
  willow: { thick: 0.08, bare: 0.3, lean: 0.08, bow: 0.05, forks: 5, masses: { n: 6, wide: 0.44, high: 0.26, flat: 0.15, gaps: 0.25, leaf: 2, loose: 0.4, hang: 0.42 } },
  umbrella: { thick: 0.045, bare: 0.62, lean: 0.12, bow: 0.05, forks: 6, masses: { n: 6, wide: 0.42, high: 0.09, flat: 0.8, gaps: 0.12, leaf: 2, loose: 0.6 } },
  palm: { thick: 0.03, bare: 0.86, lean: 0.2, bow: 0.12, fronds: { n: 11, long: 0.36, droop: 0.9 } },
  snag: { thick: 0.06, bare: 0.3, lean: 0.12, bow: 0.05, forks: 6, twigs: 3 },
});
/** Woods that go by a name: which kinds stand together, the commonest more than once. @type {Readonly<Record<string, readonly string[]>>} */
export const TREE_STANDS = Object.freeze({
  north: Object.freeze(['spruce', 'spruce', 'spruce', 'fir', 'larch', 'snag']), slope: Object.freeze(['fir', 'fir', 'pine', 'larch']),
  heath: Object.freeze(['pine', 'pine', 'birch', 'birch', 'snag']), park: Object.freeze(['oak', 'oak', 'birch', 'poplar']),
  river: Object.freeze(['willow', 'poplar', 'poplar', 'birch']), south: Object.freeze(['juniper', 'juniper', 'umbrella', 'oak']), coast: Object.freeze(['palm', 'palm', 'umbrella']),
});

/** @typedef {{ kind: string, x: number, y: number, h: number, top: number[], box: number[], tips: number[] }} Tree */
const RING = Object.freeze([0.45, 0.8]);

const PAINT_TREE_OPTIONS = takes('paintTree', 'x y h ramp bark kind stand seed snow snowy light body detail lean unit');

/**
 * ONE TREE (the head of this file).
 * @param {import('../gfx/pixelbuf.js').PixelBuf} pb
 * @param {{ x: number, y: number, h: number, ramp: ArrayLike<number>, bark?: ArrayLike<number>, kind?: string | Record<string, any>, stand?: string | readonly string[],
 *   seed?: number, snow?: ArrayLike<number> | null, snowy?: number, light?: ArrayLike<number>, body?: number, detail?: number, lean?: number, unit?: any }} o
 * @returns {Tree}
 */
export function paintTree(pb, o) {
  PAINT_TREE_OPTIONS(o);
  if (!o.ramp || o.ramp.length < 3) throw new Error('paintTree: needs a ramp of at least 3 steps, dark → light');
  const seed = seedOf(o.seed, 11), name = o.kind ?? pick(standOf(o.stand, seed), seed), row = rowOf(name, TREE_KINDS, seed, 'paintTree: the kind');
  const r = (/** @type {number} */ k) => hash2(k, 91, seed), H = Math.max(6, o.h), S = scaleOf(o.unit ?? pb), far = (o.detail ?? 1) < 0.34;
  const L0 = o.light ?? [-0.5, -1], ll = Math.hypot(L0[0], L0[1]) || 1, lx = L0[0] / ll, ly = L0[1] / ll;
  const ramp = o.ramp, body = o.body ?? ramp.length >> 1, bark = o.bark ?? [ramp[0], ramp[1], ramp[1]], snow = o.snow ?? null, snowy = o.snowy ?? 0.6;
  const lean = o.lean ?? (r(1) - 0.5) * 2 * (row.lean ?? 0) * H, bow = (r(2) - 0.5) * 2 * (row.bow ?? 0) * H, wide = Math.max(1, (row.thick ?? 0.05) * H * (0.85 + 0.3 * r(3)));
  const box = [Infinity, Infinity, -Infinity, -Infinity], tips = /** @type {number[]} */ ([]);
  /** the middle of the trunk at share t of the height */
  const mid = (/** @type {number} */ t) => o.x + lean * t + bow * Math.sin(Math.PI * t);
  const put = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ c, nx = 0, ny = 0) => {
    if (y >= o.y) return;                                                                 // (nothing hangs into the ground it stands on)
    if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y;
    if (nx || ny) { quantNormal(nx, ny, 8, RING, true); pb.brush({ nx: SHAPE_N.nx, ny: SHAPE_N.ny }); } else pb.brush({ nx: 0, ny: 0 });
    pb.put(x, y, c);
  };
  /** a limb from (x0, y0) to (x1, y1), w0 to w1 px wide, sagging or rising by `arc` px in its middle */
  const limb = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ w0, /** @type {number} */ w1, /** @type {number} */ arc) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.3)), upright = Math.abs(y1 - y0) >= Math.abs(x1 - x0);
    for (let i = 0; i <= n; i++) {
      const t = i / n, cx = x0 + (x1 - x0) * t, cy = y0 + (y1 - y0) * t - arc * Math.sin(Math.PI * t), w = Math.max(1, Math.round(w0 + (w1 - w0) * t));
      for (let k = 0; k < w; k++) {
        const q = w > 1 ? (k + 0.5) / w * 2 - 1 : 0, X = Math.floor(upright ? cx - w / 2 + k + 0.5 : cx), Y = Math.floor(upright ? cy : cy - w / 2 + k + 0.5);
        const lit = (upright ? q * lx : q * ly) > 0.3 ? 1 : (upright ? q * lx : q * ly) < -0.3 ? 0 : 1;
        put(X, Y, rampAt(bark, far ? 0 : lit + (hash2(X >> 1, Y >> 2, seed + 5) < 0.16 ? 1 : 0)), upright ? q * 0.8 : 0, upright ? 0 : q * 0.8);
      }
    }
  };
  // ---- the trunk, up into the crown
  const bare = Math.min(0.95, (row.bare ?? 0.2) * (0.8 + 0.4 * r(4))), reach = row.boughs ? 0.97 : row.fronds ? 1 : row.twigs ? 0.8 : bare + (1 - bare) * 0.55, rows = Math.round(H * reach), flare = wide * 0.55;
  for (let j = 0; j < rows; j++) {
    const t = j / H, w = Math.max(1, wide * (1 - 0.72 * t / reach) + flare * Math.exp((-j / Math.max(2, wide * 1.3)) * 1.6)), cx = mid(t);
    for (let x = Math.round(cx - w / 2); x < Math.round(cx - w / 2) + Math.max(1, Math.round(w)); x++) {
      const q = w >= 2 ? ((x + 0.5 - cx) / w) * 2 : 0, crack = !far && w >= 4 && hash2(Math.floor((x - cx) * 0.7 + 40), Math.floor(j / (5 + 9 * hash2(x, 3, seed))), seed + 6) < 0.28;
      put(x, Math.round(o.y - 1 - j), rampAt(bark, far ? 0 : 1 + (q * lx > 0.35 ? 1 : 0) - (crack || q * lx < -0.45 ? 1 : 0)), Math.max(-1, Math.min(1, q)) * 0.9, 0);
    }
  }
  const B = row.boughs, M = row.masses, F = row.fronds, yTop = o.y - H, yLow = o.y - H * bare;
  if (B) {
    // ---- a conifer: tiers of boughs from the lowest up, so that each lies over the one below; behind them the dark inside
    const tall = yLow - yTop, tiers = Math.max(3, Math.round(Math.min(B.tiers, tall / 4) * (0.85 + 0.3 * r(5)))), step = tall / tiers, fall = Math.tan(((B.droop + (r(6) - 0.5) * 10) * Math.PI) / 180);
    const half = (/** @type {number} */ t) => B.wide * H * Math.pow(Math.max(0, t), B.taper) * (0.86 + 0.28 * r(7));
    if (B.deep > 0.6) for (let j = Math.round(step); j < tall - step * 0.4; j++) { const w = half(j / tall) * 0.5, cx = mid(1 - (j / H)); for (let x = Math.ceil(cx - w); x <= cx + w; x++) put(x, Math.round(yTop + j), rampAt(ramp, body - 2), 0, 0.3); }
    for (let k = tiers - 1; k >= 0; k--) for (const side of r(20 + k) < 0.5 ? [-1, 1] : [1, -1]) {
      const id = k * 2 + (side > 0 ? 1 : 0), h = (/** @type {number} */ q) => hash2(id, q, seed + 7);
      if (k > 1 && h(1) < B.miss) continue;
      const t = (k + 0.55 + (h(2) - 0.5) * 0.7) / tiers, y0 = yTop + t * tall, W = Math.max(1.5, half(t) * (0.68 + 0.5 * h(3))), cx = mid((o.y - y0) / H), deep = Math.max(1.2, step * B.deep * (0.8 + 0.4 * h(4)));
      for (let u = 0; u <= W; u++) {
        const f = u / W, x = Math.round(cx + side * u), yc = y0 + fall * u * (1 - B.curl * f * 1.15), under = deep * Math.pow(1 - f, 0.65) + (hash2(x, id, seed + 8) < B.ragged * 0.6 ? 1 + deep * 0.35 * hash2(x, id, seed + 9) : 0);
        const y1 = Math.round(yc - (hash2(x >> 1, id, seed + 10) < 0.35 ? 1 : 0)), y2 = Math.round(yc + under);
        for (let y = y1; y <= y2; y++) {
          const g = (y - y1) / Math.max(1, y2 - y1), s = side * f * lx, tone = g < 0.3 ? (s > -0.35 ? 1 : 0) + (s > 0.25 && g === 0 ? 1 : 0) : g > 0.72 ? -1 : 0;
          const lies = snow && g <= 0.36 * snowy + 0.02 && hash2(x >> 1, id, seed + 12) < 0.35 + snowy * 0.65;
          put(x, y, lies ? rampAt(/** @type {ArrayLike<number>} */ (snow), snow.length - 1 - (s < -0.2 || g > 0.2 ? 1 : 0)) : rampAt(ramp, far ? body - (g > 0.6 ? 1 : 0) : body + tone), side * (0.25 + 0.45 * f), g < 0.4 ? -0.65 : 0.45);
        }
      }
      if (W > 4) tips.push(Math.round(cx + side * W), Math.round(y0 + fall * W * (1 - B.curl)));
    }
    for (let j = 0; j < Math.max(2, step * 0.8); j++) put(Math.round(mid(1)), Math.round(yTop + j), rampAt(ramp, body), 0, -0.4);
  }
  /** @type {number[][]} */ const balls = [];
  const RX = M ? M.wide * H * (0.86 + 0.28 * r(8)) : 0, RY = M ? M.high * H * (0.9 + 0.2 * r(9)) : 0, CX = mid(0.85), CY = Math.max(yTop + RY, Math.min(yLow - RY * 0.6, yTop + RY));
  if (M) {
    // ---- where the masses stand: round the crown's middle, unequal, the largest near it, none like its neighbour
    const n = Math.max(1, Math.round(M.n * (0.8 + 0.4 * r(10)))), turn = r(11) * 6.283;
    for (let i = 0; i < n; i++) {
      const a = turn + i * 2.39996, d = i === 0 ? 0.12 : Math.sqrt(i / n) * (0.55 + 0.45 * M.loose), s = (i === 0 ? 0.72 : 0.62 - 0.32 * (i / n)) * (0.8 + 0.4 * hash2(i, 14, seed)) * (1.12 - 0.35 * M.loose);
      balls.push([CX + Math.cos(a) * d * RX * 0.8, CY + Math.sin(a) * d * RY * 0.8, Math.max(2, s * RX * 1.05), Math.max(2, s * (Math.max(RY, RX * 0.7) * (1 - M.flat) + RX * 0.24 * M.flat))]);
    }
  }
  // ---- limbs from the trunk into the crown, and what parts from them
  const forks = Math.round((row.forks ?? 0) * (0.8 + 0.4 * r(12)));
  const part = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ a, /** @type {number} */ len, /** @type {number} */ w, /** @type {number} */ left, /** @type {number} */ id) => {
    const x1 = x0 + Math.cos(a) * len, y1 = y0 + Math.sin(a) * len;
    limb(x0, y0, x1, y1, w, Math.max(1, w * 0.45), len * 0.08 * (hash2(id, 15, seed) - 0.3));
    if (left <= 0 || len < 4) { tips.push(Math.round(x1), Math.round(y1)); return; }
    const m = 2 + (hash2(id, 16, seed) < 0.35 ? 1 : 0);
    for (let i = 0; i < m; i++) part(x0 + (x1 - x0) * (i ? 0.62 : 1), y0 + (y1 - y0) * (i ? 0.62 : 1), a + (i - (m - 1) / 2) * (0.5 + 0.5 * hash2(id, 17 + i, seed)) + (hash2(id, 20 + i, seed) - 0.5) * 0.4 - (Math.cos(a) > 0 ? 0.1 : -0.1), len * (0.5 + 0.25 * hash2(id, 23 + i, seed)), w * 0.5, left - 1, id * 5 + i + 1);
  };
  for (let i = 0; i < forks; i++) {
    const t = bare * 0.92 + (reach - bare * 0.92) * ((i + 0.3 + 0.5 * hash2(i, 26, seed)) / forks), side = (i + (seed & 1)) % 2 ? 1 : -1, x0 = mid(t), y0 = o.y - t * H, w = Math.max(1, wide * 0.5 * (1 - 0.5 * (i / forks)));
    if (M) { const b = balls[i % balls.length]; limb(x0, y0, b[0], b[1] + b[3] * 0.25, w, 1, (b[1] < y0 ? -1 : 1) * 0.08 * Math.abs(b[0] - x0)); }
    else part(x0, y0, -Math.PI / 2 + side * (0.45 + 0.7 * hash2(i, 27, seed)), H * (0.16 + 0.16 * hash2(i, 28, seed)) * (1.15 - 0.5 * (i / forks)), w, row.twigs ?? 0, i + 1);
  }
  if (M) {
    const leaf = Math.max(1, S.px(M.leaf ?? 2)), clump = leaf * 3.4, hang = (M.hang ?? 0) * H;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const b of balls) { x0 = Math.min(x0, b[0] - b[2] * 1.25); x1 = Math.max(x1, b[0] + b[2] * 1.25); y0 = Math.min(y0, b[1] - b[3] * 1.25); y1 = Math.max(y1, b[1] + b[3] * 1.25); }
    /** in the crown? how far in (< 1), and by which mass */
    let who = 0;
    const depth = (/** @type {number} */ x, /** @type {number} */ y) => { let m = 9; for (let i = 0; i < balls.length; i++) { const b = balls[i], d = Math.hypot((x - b[0]) / b[2], (y - b[1]) / b[3]); if (d < m) { m = d; who = i; } } return m; };
    // what trails from it hangs behind it
    if (hang > 1) for (let x = Math.floor(x0); x <= x1; x++) {
      if (hash2(x >> 1, 31, seed) < 0.38) continue;
      let y = Math.floor(y1); while (y > y0 && depth(x, y) > 0.86) y--;
      if (y <= y0) continue;
      const len = hang * (0.35 + 0.65 * valueNoise(x / (leaf * 4), 3.3, seed + 32)) * (0.7 + 0.5 * hash2(x >> 1, 33, seed)), end = Math.min(o.y - 2, y + len), out = (x - CX) / Math.max(1, RX);
      for (let j = y; j < end; j++) if (hash2(x, j >> 1, seed + 34) > 0.14) put(x + Math.round(out * 1.6 * Math.sin((j - y) / Math.max(4, len))), j, rampAt(ramp, body - 1 + (out * lx > 0.2 || hash2(x >> 1, j >> 2, seed + 35) < 0.22 ? 1 : 0)), out * 0.6, 0);
    }
    for (let y = Math.floor(y0); y <= y1; y++) for (let x = Math.floor(x0); x <= x1; x++) {
      const d = depth(x + 0.5, y + 0.5), i = who, mass = valueNoise(x / clump, y / clump, seed + 41), cell = hash2(Math.floor(x / leaf), Math.floor(y / leaf), seed + 42);
      if (d + (mass - 0.5) * 0.42 + (cell - 0.5) * 0.24 > 1) continue;                       // a ragged edge, in leaves
      if (d > 0.5 && mass < (M.gaps ?? 0.2) * 0.62 * (0.55 + d * 0.5) + 0.06) continue;        // the sky between the masses
      const b = balls[i], u = (x - CX) / RX, v = (y - CY) / Math.max(1, RY), p = (x - b[0]) / b[2], q = (y - b[1]) / b[3];
      // the whole crown first, its mass second, the leaves last: a lit side, a shade side, not a heap of balls
      const s = (u * lx + v * ly) * 0.62 + (p * lx + q * ly) * 0.42 + (mass - 0.5) * 0.75 + (cell - 0.5) * 0.34;
      const top = snow && q < -0.25 && depth(x + 0.5, y - 2 - 3 * snowy) + (mass - 0.5) * 0.4 > 1 - 0.12 * snowy;
      depth(x + 0.5, y + 0.5);
      put(x, y, top ? rampAt(/** @type {ArrayLike<number>} */ (snow), snow.length - 1 - (s < 0.1 ? 1 : 0)) : rampAt(ramp, far ? body - (s < -0.15 ? 1 : 0) : body + (s > 0.78 ? 2 : s > 0.34 ? 1 : s < -0.62 ? -2 : s < -0.18 ? -1 : 0)), u * 0.5 + p * 0.4, v * 0.5 + q * 0.4);
    }
  }
  if (F) {
    // ---- fronds: arcs from the top, the low ones behind, each a comb of leaflets that hang
    const n = Math.max(4, Math.round(F.n * (0.85 + 0.3 * r(13)))), X = mid(1), Y = yTop + H * 0.06;
    for (let k = 0; k < n; k++) {
      const q = k % 2 ? 1 - (k >> 1) / n : (k >> 1) / n, up = -Math.PI * (0.02 + 0.96 * q) + (hash2(k, 51, seed) - 0.5) * 0.3, side = Math.cos(up) + (hash2(k, 54, seed) - 0.5) * 0.02 < 0 ? -1 : 1, a = Math.atan2(Math.sin(up), side * Math.max(0.42, Math.abs(Math.cos(up)))), len = F.long * H * (0.75 + 0.4 * hash2(k, 52, seed)), m = Math.ceil(len), back = k < n * 0.4;
      for (let i = 0; i <= m; i++) {
        const t = i / m, x = Math.round(X + Math.cos(a) * len * t), y = Math.round(Y + Math.sin(a) * len * t * (1 - 0.35 * t) + F.droop * len * t * t * 0.55), hangs = Math.round((1 - Math.abs(t - 0.45) * 1.5) * len * 0.17 * (0.6 + 0.5 * hash2(x, k, seed + 53)));
        const lit = Math.cos(a) * t * lx > -0.1 && !back ? 1 : 0;
        put(x, y, rampAt(ramp, far ? body : body + lit), Math.cos(a) * 0.5, -0.6);
        for (let j = 1; j <= hangs; j++) if ((x + j + k) % 3 !== 0 || j === 1) put(x + Math.round(Math.cos(a) * j * 0.4), y + j, rampAt(ramp, body - (far ? 1 : j > hangs * 0.6 || back ? 1 : 0)), Math.cos(a) * 0.4, 0.3);
      }
      tips.push(Math.round(X + Math.cos(a) * len), Math.round(Y + Math.sin(a) * len * 0.65 + F.droop * len * 0.62));
    }
  }
  pb.brush({ nx: 0, ny: 0 });
  return { kind: typeof name === 'string' ? name : 'own', x: o.x, y: o.y, h: H, top: [Math.round(mid(1)), Math.round(yTop)], box, tips };
}
const pick = (/** @type {readonly string[]} */ list, /** @type {number} */ seed) => list[Math.floor(hash2(seed * 13 + 5, 61, 7) * list.length)];
/** @param {string | readonly string[] | undefined} stand @param {number} seed @returns {readonly string[]} */
function standOf(stand, seed) {
  if (Array.isArray(stand)) return stand;
  return rowOf(/** @type {any} */ (stand), TREE_STANDS, seed, 'paintWood: the stand', COOL);
}
/** the stands the seed may choose: the two of a warm land come by their names */
const COOL = Object.freeze(['north', 'slope', 'heath', 'park', 'river']);

const PAINT_WOOD_OPTIONS = takes('paintWood', 'ramp h x y w places stand kind minDist empty density even sizes max bark seed snow snowy light body detail unit lean');

/**
 * A WOOD (the head of this file): trees sown along a ground line, or on places of your own, painted small to large.
 * @param {import('../gfx/pixelbuf.js').PixelBuf} pb
 * @param {{ ramp: ArrayLike<number>, h: number, x?: number, y?: number | ((x: number) => number), w?: number, places?: ArrayLike<number>, stand?: string | readonly string[],
 *   kind?: string | Record<string, any>, minDist?: number, empty?: number, density?: number, even?: boolean, sizes?: any, max?: number, bark?: ArrayLike<number>, seed?: number,
 *   snow?: ArrayLike<number> | null, snowy?: number, light?: ArrayLike<number>, body?: number, detail?: number, unit?: any }} o places: rows of five,
 *   x, y, k, u, v (sow, scatterSurface)
 * @returns {Tree[]}
 */
export function paintWood(pb, o) {
  PAINT_WOOD_OPTIONS(o);
  const seed = seedOf(o.seed, 12), list = o.kind ? null : standOf(o.stand, seed), at = typeof o.y === 'function' ? o.y : () => /** @type {number} */ (o.y ?? pb.h);
  let rows = o.places;
  if (!rows) {
    const r = sow({ x: o.x ?? 0, y: 0, w: o.w ?? pb.w, h: 1, minDist: o.minDist ?? o.h * 0.42, empty: o.empty ?? 0.35, density: o.density, even: o.even, sizes: o.sizes, max: o.max, seed });
    for (let i = 0; i < r.length; i += 5) r[i + 1] = at(Math.round(r[i]));
    rows = r;
  }
  /** @type {Tree[]} */ const out = [], own = takenBy('paintTree', o);
  const n = (rows.length / 5) | 0, order = Array.from({ length: n }, (_, i) => i).sort((a, b) => rows[a * 5 + 2] - rows[b * 5 + 2] || a - b);
  for (const i of order) {
    const x = Math.round(rows[i * 5]), y = Math.round(rows[i * 5 + 1]);
    if (!(y > 0)) continue;
    out.push(paintTree(pb, { ...own, x, y, h: o.h * rows[i * 5 + 2] * (0.88 + 0.24 * hash2(i, 63, seed)), kind: o.kind ?? /** @type {readonly string[]} */ (list)[Math.floor(hash2(i, 64, seed) * /** @type {readonly string[]} */ (list).length)], seed: seed + i * 131 + 1 }));
  }
  return out;
}
