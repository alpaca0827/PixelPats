// @ts-check
// paint/backdrop — SILHOUETTE generators for the planes behind the play plane: ridgelines, skylines, crown bands,
// columns / ruins. (Banks of cloud and fog, heaped and puffed masses: paintLobes, lobes.js, on a Plate as on a layer.) They write TONE INDICES into a Plate (paint/plate.js), so a plane
// stays at the 2–4 tones that survive fog + palette snap, and you can carve / hang / shade before flushing.
//
// Depth-aware value: a farther plane gets FEWER tones, CLOSER to the haze and to each other, and smaller detail
// (planeTones() picks them from your ramp; pass `detail` < 1 to shrink features with distance). The renderer's fog
// adds its layer-anchored term on top. Rules measured on the style:
//   * per-plane tones ≥ ~0.15 albedo L apart, or fog + palette merge them;
//   * no stretch wider than ~180 px of a mid plane left empty; one set piece per screen and plane, no kind twice in a
//     row — a repeated silhouette is spotted at once (template correlation ≥ 0.8 reads as copy-paste);
//   * compose the masses WITH the light openings (carveOpening): far plane inside the opening, mid on its rim;
//   * everything is painted in LAYER px (ctx.toLayer for world anchors): rigid background, never screen-derived.
//
//   const tones = planeTones(ramp, 0.8, hazeColor, 3);                 // three tones for a z 0.80 plane
//   const P = new Plate(L.w, L.h);
//   ridgeline(P, { base: 0.62, amp: 0.22, tone: 2, lit: 3, seed });
//   P.flush(L.brush({ z: 0.8, occ: 0, emis: 0 }), tones);

import { hash2, valueNoise } from '../core/rng.js';
import { scaleOf } from '../core/scale.js';
import { rowOf, seedOf } from '../core/style.js';
import { takes } from '../core/options.js';

/** the frame unit a plate painter's px defaults scale by: `o.unit` (a k, [w, h] or a Scale), the plate's own view, or
 *  the ambient frame (core/scale.js). Sizes are written as at 640 × 360; a size you pass is px of your plate.
 *  @param {any} P @param {any} o */
const unitK = (P, o) => scaleOf(o && o.unit !== undefined && o.unit !== null ? o.unit : P).k;
import { Plate, softCap } from './plate.js';
import { compressTones, hazeAmount, rampAt } from './tone.js';

export { Plate };

const PLANE_TONES_OPTIONS = takes('planeTones', 'strength minDL from to');

/**
 * `n` tones for a plane at depth z: your ramp compressed toward `haze` by hazeAmount(z) (× `haze` strength), steps
 * that merged dropped, then `n` picked spread across what is left (dark → light). Tone index k in a Plate = entry k − 1.
 * @param {number[]} ramp @param {number} z @param {number} haze haze colour (0xRRGGBB, usually your sky/fog tone)
 * @param {number} n @param {{ strength?: number, minDL?: number, from?: number, to?: number }} [o]
 *   strength scales the haze (1) · from/to = 0..1 slice of the ramp to pick from (0.15 / 0.75: no black, no highlight)
 */
export function planeTones(ramp, z, haze, n, o = {}) {
  PLANE_TONES_OPTIONS(o);
  const lo = Math.round((o.from ?? 0.15) * (ramp.length - 1)), hi = Math.round((o.to ?? 0.75) * (ramp.length - 1));
  const slice = ramp.slice(Math.min(lo, hi), Math.max(lo, hi) + 1);
  const c = compressTones(slice, haze, hazeAmount(z) * (o.strength ?? 1), { minDL: o.minDL ?? 0.03 });
  if (c.length <= n) return c;
  /** @type {number[]} */ const out = [];
  for (let i = 0; i < n; i++) out.push(rampAt(c, Math.round((i * (c.length - 1)) / Math.max(1, n - 1))));
  return out;
}

/**
 * THE CRESTS OF HILLS by a word: rows for ridgeline's `crest`, px as at 640 × 360. One row of summits is drawn after them: one high, some of
 * a middle height, many low, at unequal distances.
 *   every  px from summit to summit · up, down: how steep the two sides are, px a px (the seed says which one faces left) · flat: px of level
 *   top · round: px over which a summit is rounded · step 0 … 1: at which height a ledge runs round it (0 none) · rough 0 … 1 small breaks ·
 *   low 0 … 1: how far the valleys fill up (.12)
 * @type {Readonly<Record<string, Readonly<Record<string, number>>>>}
 */
export const CRESTS = Object.freeze({
  rolling: Object.freeze({ every: 150, up: 0.34, down: 0.42, flat: 10, round: 26, rough: 0.02, low: 0.27 }),
  downs: Object.freeze({ every: 270, up: 0.13, down: 0.17, flat: 70, round: 34, rough: 0.015, low: 0.36 }),
  alps: Object.freeze({ every: 64, up: 1.15, down: 1.5, flat: 0, round: 0, rough: 0.13, low: 0.28 }),
  scarps: Object.freeze({ every: 118, up: 0.36, down: 2.8, flat: 8, round: 1, rough: 0.05, low: 0.24 }),
  mesas: Object.freeze({ every: 190, up: 2.4, down: 3, flat: 84, round: 0, step: 0.45, rough: 0.02, low: 0.27 }),
  towers: Object.freeze({ every: 46, up: 3.4, down: 4.2, flat: 15, round: 5, rough: 0.05, low: 0.27 }),
  dunes: Object.freeze({ every: 128, up: 0.27, down: 0.6, flat: 0, round: 3, rough: 0, low: 0.25 }),
  domes: Object.freeze({ every: 96, up: 1.5, down: 1.7, flat: 18, round: 22, rough: 0.02, low: 0.27 }),
});

const RIDGELINE_OPTIONS = takes('ridgeline', 'base amp tone seed crest freq ridge slope lit dark litW lightX x0 x1 detail period unit');

/**
 * RIDGELINE: a mountain / hill / drift / roof-mass profile filled down to the bottom. WHAT HILLS THEY ARE says `crest`, a word or a row; left out,
 * the seed picks one, so that two works do not have the same hills. With `freq`, `ridge` or `slope` it is the plain noise profile instead: height =
 * base + amp·(smooth fbm + a ridged term that makes peaks), slope-capped so it never jumps. Optional `lit` tone on the slopes that face
 * the light (a band `litW` px deep, broken into runs) and a `dark` tone on the opposite flank.
 * @param {Plate} P
 * @param {{ base: number, amp: number, tone: number, seed?: number, crest?: string | Record<string, number>, freq?: number, ridge?: number, slope?: number,
 *           lit?: number, dark?: number, litW?: number, lightX?: number, x0?: number, x1?: number, detail?: number,
 *           period?: number }} o
 *   base / amp as fractions of the plate height (top = 0) · crest: a name of CRESTS (rolling, downs, alps, scarps, mesas, towers, dunes, domes) or a
 *   row like those · freq: features per px (0.006) · ridge 0..1 sharpness (0.5)
 *   · slope: max rise px per px (2) · lightX: −1 light from the left, +1 from the right · detail: feature scale (1) ·
 *   period: px after which the profile repeats exactly (0 = never): a layer of a looping pan (water.js tileLayer) · seed (the work's, core/style.js)
 * @returns {Int16Array} the top y per column (for placing things on the ridge)
 */
export function ridgeline(P, o) {
  RIDGELINE_OPTIONS(o);
  const W = P.w, H = P.h, seed = seedOf(o.seed, 7), f = (o.freq ?? 0.006 / unitK(P, o)) / (o.detail ?? 1), rg = o.ridge ?? 0.5;
  const plain = o.freq !== undefined || o.ridge !== undefined || o.slope !== undefined, C = o.crest || !plain ? rowOf(o.crest, CRESTS, seed, 'ridgeline: the crest') : null;
  const x0 = Math.max(0, o.x0 ?? 0), x1 = Math.min(W - 1, o.x1 ?? W - 1), per = Math.round(o.period ?? 0);
  const hills = C ? summits(C, H * o.amp * 1.6, unitK(P, o) * (o.detail ?? 1), seed, (x0 + x1) / 2, x1 - x0) : null;
  const raw = (/** @type {number} */ x) => {
    if (hills) return H * (o.base - o.amp * (hills(x) - 0.35) * 1.6);
    const s = valueNoise(x * f, 0.5, seed) * 0.6 + valueNoise(x * f * 2.3, 1.5, seed + 1) * 0.3 + valueNoise(x * f * 6.1, 2.5, seed + 2) * 0.1;
    const r = 1 - Math.abs(valueNoise(x * f * 1.4, 3.5, seed + 3) * 2 - 1);
    return H * (o.base - o.amp * (s * (1 - rg) + r * r * rg - 0.35) * 1.6);
  };
  // period: the profile repeats every `per` px — the last B px of each period blend into the start of the next
  const B = per > 0 ? Math.max(1, Math.min(per / 3, C ? C.every * unitK(P, o) * (o.detail ?? 1) * 0.7 : 0.6 / f)) : 0;
  const prof = (/** @type {number} */ x) => {
    if (!(per > 0)) return raw(x);
    const m = ((x % per) + per) % per;
    if (m <= per - B) return raw(m);
    const t = (m - (per - B)) / B, e = t * t * (3 - 2 * t);
    return raw(m) * (1 - e) + raw(m - per) * e;
  };
  // envelope from below = limit how fast the profile may RISE (negate: softCap limits increases). With a period the
  // envelope runs over one extra period first, so the copy that is kept has its full left context.
  const ext = per > 0 ? per : 0, top = new Float32Array(W + ext).fill(-H);
  for (let x = x0 - ext; x <= x1; x++) top[x + ext] = -prof(x);
  softCap(top, o.slope ?? (C ? Math.max(2, C.up, C.down) * 1.2 : 2));
  const yAt = (/** @type {number} */ x) => -top[per > 0 ? ext + (((x % per) + per) % per) : x];
  const out = new Int16Array(W).fill(-1);
  const lx = o.lightX ?? -1, litW = o.litW ?? 3;
  for (let x = x0; x <= x1; x++) {
    const y = Math.round(yAt(x));
    if (y >= H) continue;
    out[x] = Math.max(0, y);
    P.vspan(x, y, H - 1, o.tone);
    if (o.lit || o.dark) {
      const xm = per > 0 ? ((x % per) + per) % per : x;
      const dy = yAt(per > 0 ? x + 1 : Math.min(x1, x + 1)) - yAt(per > 0 ? x - 1 : Math.max(x0, x - 1));   // > 0: falling toward +x
      const facing = dy * -lx;                                           // > 0: the slope faces the light
      const run = valueNoise(xm * 0.05, 7.7, seed + 9) > 0.35;
      if (o.lit && facing > 0.35 && run) P.vspan(x, y, y + litW - 1 + ((hash2(xm >> 1, 3, seed) * 2) | 0), o.lit);
      else if (o.dark && facing < -0.6 && run) P.vspan(x, y, y + Math.round(litW * 2.5), o.dark);
    }
  }
  return out;
}

/**
 * A row of summits after a row of CRESTS: x → 0 … 1, the height there. @param {Record<string, number>} C @param {number} high px from 0 to 1 @param {number} k px a unit
 * @param {number} seed @param {number} mid the middle of what is seen @param {number} wide its width: one high summit stands in it
 * @returns {(x: number) => number}
 */
function summits(C, high, k, seed, mid, wide) {
  const every = Math.max(4, C.every * k), flat = (C.flat ?? 0) * k * 0.5, round = Math.max(0, (C.round ?? 0) * k), swap = hash2(seed, 22, 7) < 0.5, up = swap ? C.down : C.up, down = swap ? C.up : C.down, low = C.low ?? 0.12, rough = C.rough ?? 0, reach = Math.max(2, Math.ceil(high / Math.min(up, down) / every) + 1);
  const first = Math.floor((mid + wide * 0.6 * (hash2(seed, 30, 7) - 0.5)) / every);
  /** summit i: where, how high, how wide its top */
  const at = (/** @type {number} */ i) => { const q = i === first ? 0 : hash2(i, 23, seed); return [(i + 0.12 + 0.76 * hash2(i, 24, seed)) * every, q < 0.17 ? 0.84 + 0.16 * hash2(i, 25, seed) : q < 0.5 ? 0.5 + 0.16 * hash2(i, 25, seed) : 0.18 + 0.2 * hash2(i, 25, seed), flat * (0.45 + 1.1 * hash2(i, 26, seed))]; };
  const memo = new Map(), summit = (/** @type {number} */ i) => { let s = memo.get(i); if (!s) memo.set(i, s = at(i)); return s; };
  const hard = (/** @type {number} */ x) => {
    let v = low * (0.4 + 0.6 * valueNoise(x / (every * 1.7), 6.5, seed + 27));
    const c = Math.floor(x / every);
    for (let i = c - reach; i <= c + reach; i++) {
      const [p, h, f] = summit(i), d = x - p, e = Math.max(0, Math.abs(d) - f) * (d < 0 ? up : down) / Math.max(1, high);
      let y = h - e;
      // a ledge: the side stands still for a while at that height
      if (C.step && y < h * C.step) y = Math.min(h * C.step, y + (0.5 * flat * (d < 0 ? up : down)) / Math.max(1, high));
      if (y > v) v = y;
    }
    return v;
  };
  return (x) => {
    let v = hard(x);
    if (round > 0.5) { v = v * 0.4 + 0.2 * (hard(x - round * 0.5) + hard(x + round * 0.5)) + 0.1 * (hard(x - round) + hard(x + round)); }
    return rough > 0 ? v + rough * (valueNoise(x / (every * 0.16), 7.5, seed + 28) - 0.5 + 0.5 * (valueNoise(x / (every * 0.06), 8.5, seed + 29) - 0.5)) : v;
  };
}

const SKYLINE_OPTIONS = takes('skyline', 'base tone seed minW maxW minH maxH gap setback roof spire edge x0 x1 detail even unit');

/**
 * SKYLINE: a row of blocky masses (buildings, stacks, crates, cliffs, machines) standing on `base`, sown (scatter.js): many low ones, some
 * of a middle height, a few high ones that stand in a cluster; they touch in quarters, with open places between those
 * (`even: true`: widths and heights long-tailed, a gap after any of them); optional setbacks (a narrower block on top), pitched roofs, thin spires / masts.
 * Returns each main block as [x, y, w, h] so you can add windows / signs / lights (paint/emissive.js) per block.
 * @param {Plate} P
 * @param {{ base: number, tone: number, seed: number, minW?: number, maxW?: number, minH?: number, maxH?: number,
 *           gap?: number, setback?: number, roof?: number, spire?: number, edge?: number, x0?: number, x1?: number, detail?: number, even?: boolean }} o
 *   base (fraction of the height: the ground line) · minW/maxW px (14 / 56) · minH/maxH px (30 / 140) · gap: how open it is, 0 a wall of them
 *   (0.3) · setback / roof / spire: chances 0..1 (0.35 / 0.2 / 0.15) · edge: tone index for a 1 px
 *   lighter edge on one side of each block (0 = none) · detail: scales sizes (smaller on far planes)
 * @returns {Array<[number, number, number, number]>}
 */
export function skyline(P, o) {
  SKYLINE_OPTIONS(o);
  const H = P.h, seed = o.seed, k = (o.detail ?? 1) * unitK(P, o), yb = Math.round(H * o.base);
  const minW = (o.minW ?? 14) * k, maxW = (o.maxW ?? 56) * k, minH = (o.minH ?? 30) * k, maxH = (o.maxH ?? 140) * k;
  const x1 = Math.min(P.w, o.x1 ?? P.w);
  /** @type {Array<[number, number, number, number]>} */ const blocks = [];
  let x = o.x0 ?? 0, i = 0;
  while (x < x1) {
    const w = Math.round(minW + Math.pow(hash2(i, 1, seed), 1.3) * (maxW - minW));
    // (where the high ones stand: one slow field for the whole row)
    const near = valueNoise(x / (maxW * 4) + 3.3, 0.5, seed + 15), hq = hash2(i, 2, seed), tall = o.even ? Math.pow(hq, 1.8) : hq < 0.45 * Math.max(0, near * 2 - 0.75) ? 0.72 + 0.28 * hash2(i, 16, seed) : hq < 0.2 + 0.5 * near ? 0.3 + 0.18 * hash2(i, 16, seed) : 0.14 * hash2(i, 16, seed);
    const h = Math.round(minH + tall * (maxH - minH));
    const y = yb - h;
    P.rect(x, y, w, h + (H - yb), o.tone);
    blocks.push([x, y, w, h]);
    if (o.edge) P.vspan(hash2(i, 9, seed) < 0.5 ? x : x + w - 1, y, yb, o.edge);
    if (hash2(i, 3, seed) < (o.setback ?? 0.35) && w > 10) {
      const sw = Math.round(w * (0.4 + 0.35 * hash2(i, 4, seed))), sh = Math.round(h * (0.12 + 0.25 * hash2(i, 5, seed)));
      const sx = x + Math.round((w - sw) * hash2(i, 6, seed));
      P.rect(sx, y - sh, sw, sh, o.tone);
    } else if (hash2(i, 7, seed) < (o.roof ?? 0.2) && w > 8) {
      const rh = Math.round(w * (0.25 + 0.3 * hash2(i, 8, seed)));
      for (let j = 0; j < rh; j++) { const hw = (w / 2) * (1 - j / rh); P.hspan(x + w / 2 - hw, x + w / 2 + hw - 1, y - j - 1, o.tone); }
    }
    if (hash2(i, 10, seed) < (o.spire ?? 0.15)) {
      const sx = x + Math.round(w * (0.2 + 0.6 * hash2(i, 11, seed))), sl = Math.round((8 + 30 * hash2(i, 12, seed)) * k);
      P.rect(sx, y - sl, 2, sl, o.tone);
    }
    x += w;
    const gap = o.gap ?? 0.3;
    if (o.even ? hash2(i, 13, seed) < gap : hash2(i, 13, seed) < gap * 0.6) x += Math.round((o.even ? 4 + 26 * hash2(i, 14, seed) : 6 + 90 * hash2(i, 14, seed) ** 2) * k);
    i++;
  }
  return blocks;
}

/**
 * One lump of a crown band, overlapping round tufts: each tuft gets
 * a CAP (a smaller disc pushed toward the light) and an UNDER crescent; tufts are painted bottom → top so an upper
 * tuft's dark underside lies over the cap of the one below — a lobed outline with dark pockets, never a flat blob.
 * @param {Plate} P @param {number} cx @param {number} cy @param {number} rx @param {number} ry
 * @param {{ under: number, body: number, cap: number }} t tone indices @param {number} seed
 * @param {{ puff?: number, shade?: number, lightX?: number }} [o] puff = mean tuft radius (from the size, 3–5.5) ·
 *   shade 0..1 how much of the far-from-light side gets no cap (0.5) · lightX −1 light from the left (default) / +1
 */
function puffMass(P, cx, cy, rx, ry, t, seed, o = {}) {
  const pr = Math.min(Math.max(rx, ry), o.puff ?? Math.max(3, Math.min(5.5 * Math.max(1, unitK(P, o)), Math.min(rx, ry) * 0.34)));
  const n = Math.max(5, Math.round((rx * ry * 2.6) / (pr * pr)));
  const shade = o.shade ?? 0.5, lx = o.lightX ?? -1;
  const xs = new Float32Array(n), ys = new Float32Array(n), rs = new Float32Array(n), order = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const a = hash2(i, 1, seed) * 6.2832, lobe = 0.74 + 0.36 * valueNoise(Math.cos(a) * 1.5 + 4, Math.sin(a) * 1.5 + 4, seed + 7);
    const d = Math.sqrt(hash2(i, 2, seed)) * lobe;
    xs[i] = cx + Math.cos(a) * rx * d; ys[i] = cy + Math.sin(a) * ry * d; rs[i] = pr * (0.72 + 0.56 * hash2(i, 3, seed)); order[i] = i;
  }
  order.sort((p, q) => ys[q] - ys[p] || p - q);
  for (let k = 0; k < n; k++) {
    const i = order[k], x = xs[i], y = ys[i], r = rs[i];
    const u = (x - cx) / rx * -lx, v = (y - cy) / ry;                  // u > 0: away from the light
    const low = v * 0.8 + u * 0.35 > 1 - shade * 1.3;
    const body = low ? t.under : t.body, cap = low ? t.body : t.cap;
    const cxp = x + lx * r * 0.3, cyp = y - r * 0.42, cr2 = r * r * 0.4, ur2 = r * r * 0.86 * 1.5, r2 = r * r;
    for (let py = Math.floor(y - r); py <= Math.ceil(y + r); py++) {
      for (let px = Math.floor(x - r); px <= Math.ceil(x + r); px++) {
        const dx = px + 0.5 - x, dy = py + 0.5 - y;
        if (dx * dx + dy * dy > r2) continue;
        const ex = px + 0.5 - cxp, ey = py + 0.5 - cyp, e2 = ex * ex + ey * ey;
        P.put(px, py, e2 <= cr2 ? cap : e2 > ur2 ? t.under : body);
      }
    }
  }
}

const CROWN_BAND_OPTIONS = takes('crownBand', 'edge depth tones seed up size gaps x0 x1 lightX unit');

/**
 * CROWN BAND: a band of puff masses along x hanging down from the top (or standing on `base` with `up`),
 * lumps of varying size with gaps, so the edge is lobed; detail scales with distance.
 * @param {Plate} P
 * @param {{ edge: number, depth: number, tones: { under: number, body: number, cap: number }, seed: number,
 *           up?: boolean, size?: number, gaps?: number, x0?: number, x1?: number, lightX?: number }} o
 *   edge: y of the band's lower edge (hanging) or its upper edge (up) · depth px of mass behind the edge ·
 *   size: mean puff-mass radius px (18) · gaps 0..1 chance of a gap between masses (0.2)
 */
export function crownBand(P, o) {
  CROWN_BAND_OPTIONS(o);
  const seed = o.seed, sz = o.size ?? Math.max(4, Math.round(18 * unitK(P, o))), x1 = Math.min(P.w + sz, o.x1 ?? P.w + sz);
  const t = o.tones;
  // the solid band behind the edge
  if (o.up) P.rect(o.x0 ?? 0, o.edge + sz * 0.5, (o.x1 ?? P.w) - (o.x0 ?? 0), P.h, t.under);
  else P.rect(o.x0 ?? 0, 0, (o.x1 ?? P.w) - (o.x0 ?? 0), Math.max(0, o.edge - o.depth * 0.5), t.body);
  let x = (o.x0 ?? 0) - sz, i = 0;
  while (x < x1) {
    const r = sz * (0.6 + 0.8 * Math.pow(hash2(i, 1, seed), 1.4));
    if (hash2(i, 2, seed) >= (o.gaps ?? 0.2)) {
      const y = o.up ? o.edge + r * 0.6 : o.edge - r * (0.4 + 0.3 * hash2(i, 3, seed));
      puffMass(P, x + r, y, r * 1.25, r * 0.85, t, seed + i * 13, { lightX: o.lightX });
    }
    x += r * (1.1 + 0.8 * hash2(i, 4, seed));
    i++;
  }
}

const COLUMN_OPTIONS = takes('column', 'x w top bottom tone seed seam drum base capital broken lean');

/**
 * COLUMN / PILLAR / POST / TOWER (and its ruin): a shaft from `top` to `bottom` with an optional base and capital
 * (wider bands), drum seams (tone `seam` every `drum` px, 1 px), and a BROKEN top (ragged stepped break) when `broken`.
 * @param {Plate} P
 * @param {{ x: number, w: number, top: number, bottom: number, tone: number, seed: number, seam?: number, drum?: number,
 *           base?: number, capital?: number, broken?: boolean, lean?: number }} o
 *   base / capital: px height of the wider foot / head (0 = none) · lean: px over the height
 */
export function column(P, o) {
  COLUMN_OPTIONS(o);
  const seed = o.seed, h = o.bottom - o.top;
  let top = o.top;
  if (o.broken) top += Math.round(h * (0.08 + 0.25 * hash2(1, 2, seed)));
  for (let y = top; y < o.bottom; y++) {
    const f = (y - o.top) / Math.max(1, h), xs = o.x + (o.lean ?? 0) * (1 - f);
    let w = o.w;
    if (o.base && y >= o.bottom - o.base) w = o.w + 4;
    if (o.capital && !o.broken && y < o.top + o.capital) w = o.w + (y < o.top + Math.ceil(o.capital / 2) ? 6 : 4);
    let xl = xs - w / 2, xr = xs + w / 2 - 1;
    if (o.broken && y < top + 10) {                                       // ragged break: steps of 2 px
      const cut = Math.max(0, (10 - (y - top)) * (0.4 + 0.5 * valueNoise(y * 0.3, 1, seed)));
      if (hash2(3, 4, seed) < 0.5) xl += Math.round(cut * 1.4); else xr -= Math.round(cut * 1.4);
      if (xr - xl < 2) continue;
    }
    const seam = o.seam && o.drum && (y - o.top) % o.drum === 0 && y > top + 1;
    P.hspan(xl, xr, y, seam ? o.seam : o.tone);
  }
}
