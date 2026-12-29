// @ts-check
// Colour quantisation helpers: weighted k-means in Oklab, palette ramps,
// nearest-colour search, ordered dithering, luminance statistics.

import { rgbToOklab, oklabToRgb, toHex, parseColor } from './pixels.mjs';
import { getPaletteLUT } from '../../assets/engine/gfx/palette.js';

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Collapse an image, or several frames, into weighted Oklab points via a 6-bit/channel RGB histogram (each occupied
// bin becomes one point at the bin's mean colour). The bins are the cells of the renderer's snap table (palette.js), so
// px of one bin always show one palette entry.
export function colorPoints(img, { alphaMin = 128 } = {}) {
  const BINS = 1 << 18;
  const cnt = new Uint32Array(BINS);
  const sr = new Float64Array(BINS), sg = new Float64Array(BINS), sb = new Float64Array(BINS);
  let total = 0;
  for (const { width, height, data: d } of Array.isArray(img) ? img : [img]) {
    for (let s = 0, e = width * height * 4; s < e; s += 4) {
      if (d[s + 3] < alphaMin) continue;
      const k = ((d[s] >> 2) << 12) | ((d[s + 1] >> 2) << 6) | (d[s + 2] >> 2);
      cnt[k]++; sr[k] += d[s]; sg[k] += d[s + 1]; sb[k] += d[s + 2];
      total++;
    }
  }
  let m = 0;
  for (let k = 0; k < BINS; k++) if (cnt[k]) m++;
  const lab = new Float64Array(m * 3), w = new Float64Array(m), cell = new Uint32Array(m);
  let j = 0;
  for (let k = 0; k < BINS; k++) {
    const c = cnt[k];
    if (!c) continue;
    const [L, A, B] = rgbToOklab(Math.round(sr[k] / c), Math.round(sg[k] / c), Math.round(sb[k] / c));
    lab[j * 3] = L; lab[j * 3 + 1] = A; lab[j * 3 + 2] = B;
    cell[j] = k;
    w[j++] = c;
  }
  return { lab, w, cell, n: m, total };
}

// Weighted k-means with k-means++ seeding (deterministic for a given seed).
// fixed: Oklab triples that stay where they are (colours a palette has anyway): the points nearest to one of them are
// left to it, so the k centres go where nothing is yet. tries: draws per seeded centre, of which the one that leaves
// the least error is kept (1: plain k-means++). Returns { centers: Float64Array(k*3), weight: Float64Array(k) (sum of
// point weights), k }.
export function kmeans(points, k, { seed = 1, iters = 60, fixed = null, tries = 1 } = {}) {
  const { lab, w, n } = points;
  k = Math.max(1, Math.min(k, n));
  const rnd = mulberry32(seed);
  const centers = new Float64Array(k * 3);
  // the distance to the nearest fixed colour, squared: a point nearer to one than to every centre does not count
  const near = fixed ? fixedDistance(lab, n, fixed) : null;
  const dist = near ? Float64Array.from(near) : new Float64Array(n).fill(Infinity);
  const assign = new Int32Array(n);
  let totalW = 0;
  for (let i = 0; i < n; i++) totalW += w[i];

  const pickWeighted = (weights, sum) => {
    let r = rnd() * sum;
    for (let i = 0; i < n; i++) { r -= weights[i]; if (r <= 0) return i; }
    return n - 1;
  };
  // seeding
  const d2w = new Float64Array(n);
  for (let i = 0; i < n; i++) d2w[i] = near ? near[i] * w[i] : w[i];
  let idx = pickWeighted(d2w, d2w.reduce((s, v) => s + v, 0));
  for (let c = 0; c < k; c++) {
    centers[c * 3] = lab[idx * 3]; centers[c * 3 + 1] = lab[idx * 3 + 1]; centers[c * 3 + 2] = lab[idx * 3 + 2];
    if (c === k - 1) break;
    let sum = 0;
    const cl = centers[c * 3], ca = centers[c * 3 + 1], cb = centers[c * 3 + 2];
    for (let i = 0; i < n; i++) {
      const dl = lab[i * 3] - cl, da = lab[i * 3 + 1] - ca, db = lab[i * 3 + 2] - cb;
      const dd = dl * dl + da * da + db * db;
      if (dd < dist[i]) dist[i] = dd;
      d2w[i] = dist[i] * w[i];
      sum += d2w[i];
    }
    idx = sum > 0 ? pickWeighted(d2w, sum) : Math.floor(rnd() * n);
    for (let t = 1, least = tries > 1 ? left(idx) : 0; t < tries && sum > 0; t++) {
      const j = pickWeighted(d2w, sum), e = left(j);
      if (e < least) { least = e; idx = j; }
    }
  }
  /** the weighted error that is left when point j becomes the next centre */
  function left(j) {
    const cl = lab[j * 3], ca = lab[j * 3 + 1], cb = lab[j * 3 + 2];
    let s = 0;
    for (let i = 0; i < n; i++) {
      const dl = lab[i * 3] - cl, da = lab[i * 3 + 1] - ca, db = lab[i * 3 + 2] - cb;
      s += Math.min(dist[i], dl * dl + da * da + db * db) * w[i];
    }
    return s;
  }
  // Lloyd iterations
  const acc = new Float64Array(k * 4);
  const weight = new Float64Array(k);
  for (let it = 0; it < iters; it++) {
    acc.fill(0);
    for (let i = 0; i < n; i++) {
      const pl = lab[i * 3], pa = lab[i * 3 + 1], pb = lab[i * 3 + 2];
      let best = 0, bd = Infinity;
      for (let c = 0; c < k; c++) {
        const dl = pl - centers[c * 3], da = pa - centers[c * 3 + 1], db = pb - centers[c * 3 + 2];
        const dd = dl * dl + da * da + db * db;
        if (dd < bd) { bd = dd; best = c; }
      }
      assign[i] = best; dist[i] = bd;
      if (near && near[i] <= bd) { dist[i] = near[i]; continue; }
      const wi = w[i];
      acc[best * 4] += pl * wi; acc[best * 4 + 1] += pa * wi; acc[best * 4 + 2] += pb * wi; acc[best * 4 + 3] += wi;
    }
    let moved = 0;
    for (let c = 0; c < k; c++) {
      const cw = acc[c * 4 + 3];
      weight[c] = cw;
      if (cw <= 0) {
        // empty cluster: re-seed at the point with the largest weighted error
        let far = 0, fd = -1;
        for (let i = 0; i < n; i++) if (dist[i] * w[i] > fd) { fd = dist[i] * w[i]; far = i; }
        centers[c * 3] = lab[far * 3]; centers[c * 3 + 1] = lab[far * 3 + 1]; centers[c * 3 + 2] = lab[far * 3 + 2];
        dist[far] = 0; moved = 1;
        continue;
      }
      const nl = acc[c * 4] / cw, na = acc[c * 4 + 1] / cw, nb = acc[c * 4 + 2] / cw;
      moved = Math.max(moved, Math.abs(nl - centers[c * 3]), Math.abs(na - centers[c * 3 + 1]), Math.abs(nb - centers[c * 3 + 2]));
      centers[c * 3] = nl; centers[c * 3 + 1] = na; centers[c * 3 + 2] = nb;
    }
    if (moved < 1e-5) break;
  }
  return { centers, weight, k, totalW };
}

export function colorEntry(L, a, b, share) {
  const rgb = oklabToRgb(L, a, b);
  const [L2, a2, b2] = rgbToOklab(...rgb); // values of the actual (gamut-clipped, 8-bit) colour
  const C = Math.hypot(a2, b2);
  let h = (Math.atan2(b2, a2) * 180) / Math.PI;
  if (h < 0) h += 360;
  return { hex: toHex(rgb), rgb, share, oklab: [L2, a2, b2], lch: [L2, C, h] };
}

/** px per 8-bit colour over frames (RGBA; px with alpha under 128 are left out): a Uint32Array(2^24) and the px in it. */
function countColors(frames) {
  const count = new Uint32Array(1 << 24);
  let px = 0;
  for (const { width, height, data: d } of frames) {
    for (let s = 0, e = width * height * 4; s < e; s += 4) if (d[s + 3] >= 128) { count[(d[s] << 16) | (d[s + 1] << 8) | d[s + 2]]++; px++; }
  }
  return { count, px };
}

/**
 * Points (colorPoints) with their say shared out: a neighbourhood of colours that holds N px weighs N^power, not N. So
 * a face or a lamp of 20 px counts 3.3 against the 69 of a wall of 40 000 px, not 1 against 2 000, and keeps tones of
 * its own.
 * @param {ReturnType<typeof colorPoints>} points @param {{ power?: number, reach?: number }} [o] power 0.4 (1: every px
 *   counts alike; lower: small areas count for more, large ones get fewer tones) · reach 0.02: the Oklab distance that
 *   is one neighbourhood
 * @returns {ReturnType<typeof colorPoints> & { px: Float64Array, near: Float64Array }} the same points, weighted; px: how
 *   many px each stands for · near: how many its neighbourhood holds
 */
export function shareWeights(points, { power = 0.4, reach = 0.02 } = {}) {
  const { lab, w: px, n } = points, w = new Float64Array(n), mass = new Float64Array(n), G = Math.ceil(1 / reach) + 2, r2 = reach * reach;
  // buckets of side `reach` over L 0..1, a and b -0.5..0.5: a neighbourhood lies in the 27 round a point
  /** @type {Map<number, number[]>} */ const box = new Map();
  const at = (/** @type {number} */ i, /** @type {number} */ k) => Math.floor((lab[i * 3 + k] + (k ? 0.5 : 0)) / reach) + 1;
  for (let i = 0; i < n; i++) { const q = at(i, 0) + G * (at(i, 1) + G * at(i, 2)), b = box.get(q); if (b) b.push(i); else box.set(q, [i]); }
  for (let i = 0; i < n; i++) {
    const l = at(i, 0), a = at(i, 1), b = at(i, 2);
    let near = 0;
    for (let z = b - 1; z <= b + 1; z++) for (let y = a - 1; y <= a + 1; y++) for (let x = l - 1; x <= l + 1; x++) {
      const js = box.get(x + G * (y + G * z));
      if (js) for (const j of js) if ((lab[i * 3] - lab[j * 3]) ** 2 + (lab[i * 3 + 1] - lab[j * 3 + 1]) ** 2 + (lab[i * 3 + 2] - lab[j * 3 + 2]) ** 2 <= r2) near += px[j];
    }
    mass[i] = near;
    w[i] = px[i] * near ** (power - 1);
  }
  return { ...points, w, px, near: mass };
}

/** a smooth gradient, Oklab x 100: from px to px the light changes by `step` at most, over `reach` px to either side by `drift`
 *  or more · seen: a step between two entries that shows there as the edge of a ring */
const GRADIENT = Object.freeze({ step: 1, reach: 4, drift: 0.6, seen: 2.5 });

/**
 * The smooth gradients of frames before the snap, along rows and columns: a glow, fog, deep water, a lamp's pool on a plain
 * wall. A coarse step of the palette shows there as a ring or a stripe; a busy surface hides it. A px with no paint (alpha under
 * 128) is none of the picture: it counts nowhere and no gradient runs over it.
 * @param {Array<{ width: number, height: number, data: ArrayLike<number> }>} frames
 * @returns {{ share: number, cells: Uint32Array, steps: (palette: ArrayLike<number>) => { share: number, widest: FlatStep | null } }}
 *   share: how much of the px lies in one · cells: those px by the cells of the snap table (colorPoints) · steps: the flat
 *   steps a palette makes of them, runs of one entry whose light goes on changing and that end in a step of 2.5 or more:
 *   the share of all px that lies in one, and the widest
 * @typedef {{ px: number, down: boolean, frame: number, x: number, y: number, shows: number, from: number, to: number, step: number }} FlatStep
 *   px: its width, along a row or `down` a column · x, y: its middle · shows: the entry · from, to: the light at its two ends
 *   before the snap · step: the larger one it ends in
 */
export function smoothGradients(frames) {
  // every colour of the frames once
  /** @type {Map<number, number>} */ const index = new Map();
  /** @type {number[]} */ const labs = [];
  const far = (/** @type {number} */ a, /** @type {number} */ b) => (a === b ? 0 : 100 * Math.hypot(labs[a * 3] - labs[b * 3], labs[a * 3 + 1] - labs[b * 3 + 1], labs[a * 3 + 2] - labs[b * 3 + 2]));
  const cells = new Uint32Array(1 << 18), NONE = 0xffffffff;
  let inside = 0, total = 0;
  const parts = frames.map(({ width: W, height: H, data: d }) => {
    const id = new Uint32Array(W * H), hit = new Uint8Array(W * H);
    for (let i = 0, s = 0; i < id.length; i++, s += 4) {
      if (d[s + 3] < 128) { id[i] = NONE; continue; }
      total++;
      const k = (d[s] << 16) | (d[s + 1] << 8) | d[s + 2];
      let c = index.get(k);
      if (c === undefined) { index.set(k, (c = index.size)); labs.push(...rgbToOklab(d[s], d[s + 1], d[s + 2])); }
      id[i] = c;
    }
    // lines of px, along the rows and then down the columns; links: how many px before this one lead up to it smoothly
    const lines = [{ n: W, m: H, along: 1, across: W }, { n: H, m: W, along: W, across: 1 }].map((l) => {
      const links = new Uint16Array(W * H);
      for (let r = 0; r < l.m; r++) {
        const o = r * l.across;
        for (let q = 1, i = o + l.along; q < l.n; q++, i += l.along) if (id[i - l.along] !== NONE && id[i] !== NONE && far(id[i - l.along], id[i]) <= GRADIENT.step) links[i] = links[i - l.along] + 1;
        for (let q = 0; q < l.n; q++) {
          const a = Math.max(0, q - GRADIENT.reach), b = Math.min(l.n - 1, q + GRADIENT.reach);
          if (links[o + b * l.along] >= b - a && far(id[o + a * l.along], id[o + b * l.along]) >= GRADIENT.drift) hit[o + q * l.along] = 1;
        }
      }
      return { ...l, links };
    });
    for (let i = 0, s = 0; i < hit.length; i++, s += 4) if (hit[i]) { inside++; cells[((d[s] >> 2) << 12) | ((d[s + 1] >> 2) << 6) | (d[s + 2] >> 2)]++; }
    return { W, id, lines };
  });
  const colors = Uint32Array.from(index.keys());

  const steps = (/** @type {ArrayLike<number>} */ palette) => {
    const { size: N, data } = /** @type {import('../../assets/engine/gfx/palette.js').PaletteLUT} */ (getPaletteLUT(palette)), at = (/** @type {number} */ v) => Math.min(N - 1, ((v * N) / 255) | 0);
    const entry = Uint8Array.from(colors, (k) => data[(at(k >> 16) + N * (at((k >> 8) & 255) + N * at(k & 255))) * 4]);
    const P = palette.length, own = Array.from(palette, (k) => rgbToOklab(k >> 16, (k >> 8) & 255, k & 255)), apart = new Float32Array(P * P);
    for (let a = 0; a < P; a++) for (let b = 0; b < P; b++) apart[a * P + b] = 100 * Math.hypot(own[a][0] - own[b][0], own[a][1] - own[b][1], own[a][2] - own[b][2]);
    /** @type {FlatStep | null} */ let widest = null;
    let cut = 0;
    parts.forEach(({ W, id, lines }, frame) => {
      const hit = new Uint8Array(id.length);
      for (const { n, m, along, across, links } of lines) for (let r = 0; r < m; r++) {
        const o = r * across;
        for (let a = 0, b; a < n; a = b + 1) {
          const i = o + a * along, e = entry[id[i]];
          b = a;
          while (b + 1 < n && links[o + (b + 1) * along] && entry[id[o + (b + 1) * along]] === e) b++;
          // it goes on smoothly at both ends, to one entry and to another beyond (not back: that is dither, or a speck)
          if (!links[i] || b + 1 >= n || !links[o + (b + 1) * along]) continue;
          const j = o + b * along, p = entry[id[i - along]], q = entry[id[j + along]], up = apart[p * P + e], on = apart[e * P + q], step = Math.max(up, on);
          if (step < GRADIENT.seen || apart[p * P + q] <= step || far(id[i], id[j]) < 0.4 * Math.min(up, on)) continue;
          for (let k = i; k <= j; k += along) if (!hit[k]) { hit[k] = 1; cut++; }
          if (!widest || b - a + 1 > widest.px) { const mid = o + ((a + b) >> 1) * along; widest = { px: b - a + 1, down: along > 1, frame, x: mid % W, y: Math.floor(mid / W), shows: palette[e], from: colors[id[i]], to: colors[id[j]], step }; }
        }
      }
    });
    return { share: total ? cut / total : 0, widest };
  };
  return { share: total ? inside / total : 0, cells, steps };
}

/** the fewest colours that will do (fitColors): p95 of the distances they leave, Oklab x 100, over all px and over the px of
 *  small areas (colours whose neighbourhood holds under `small` of the px): 2 is about what the eye tells apart · moved: the
 *  share of the px that may change hue · flat: the share that may lie in flat steps of smooth gradients */
export const FIT_LIMITS = Object.freeze({ p95: 2, small: 3e-4, smallP95: 3.5, moved: 3e-3, flat: 0.02 });

/** how much a step of hue (Oklab a, b) counts against one of lightness when colours are gathered: Oklab makes the small ones
 *  too small, and a dark red thing on dark stone would lose its red to the stone's many tones */
const HUE = 1.5;

/**
 * Colours for the light that is in the frames, beside colours that stay (`keep`).
 * @param {ReturnType<typeof shareWeights>} points
 * @param {{ n?: number, max?: number, keep?: ArrayLike<number>, seed?: number, moves?: (a: ArrayLike<number>, b: ArrayLike<number>) => any, flat?: (palette: number[]) => number }} [o]
 *   n: this many (at most) · max 256: with no n, as few as keep to FIT_LIMITS, at most this many less the kept ones ·
 *   moves: does a colour change hue when b is shown for a (Oklab)? · flat: the share of the px that lies in flat steps of
 *   smooth gradients (smoothGradients). Without them hues and steps are not asked about
 * @returns {number[]} 0xRRGGBB, none of them in `keep`
 */
export function fitColors(points, { n, max = 256, keep = [], seed = 1, moves, flat } = {}) {
  const have = new Set(Array.from(keep)), room = Math.max(0, max - have.size);
  if (!points.n || !(n ?? room)) return [];
  const labs = Array.from(keep, (k) => rgbToOklab(k >> 16, (k >> 8) & 255, k & 255));
  const wide = (/** @type {ArrayLike<number>} */ lab) => Float64Array.from(lab, (v, i) => (i % 3 ? v * HUE : v)), seen = { ...points, lab: wide(points.lab) }, fixed = labs.length ? wide(labs.flat()) : null;
  const run = (/** @type {number} */ k) => {
    const { centers, weight, k: got } = kmeans(seen, k, { seed, iters: 40, fixed, tries: 6 }), used = new Set(have);
    /** @type {number[]} */ const out = [];
    for (let c = 0; c < got; c++) {
      if (!(weight[c] > 0)) continue;
      const [r, g, b] = oklabToRgb(centers[c * 3], centers[c * 3 + 1] / HUE, centers[c * 3 + 2] / HUE), hex = (r << 16) | (g << 8) | b;
      if (!used.has(hex)) { used.add(hex); out.push(hex); }
    }
    return out;
  };
  if (n !== undefined) return run(Math.min(n, room));
  const holds = (/** @type {number[]} */ c) => {
    const e = pointError(points, [...labs, ...c.map((k) => rgbToOklab(k >> 16, (k >> 8) & 255, k & 255))], moves);
    return e.p95 <= FIT_LIMITS.p95 && e.small <= FIT_LIMITS.smallP95 && e.moved <= FIT_LIMITS.moved && (!flat || flat([...keep, ...c]) <= FIT_LIMITS.flat);
  };
  // the count: halving the span, to steps of 8
  let best = run(room), lo = 0, hi = Math.min(room, points.n);
  if (!holds(best)) return best;
  while (hi - lo > 8) {
    const mid = (lo + hi) >> 1, c = run(mid);
    if (holds(c)) { best = c; hi = mid; } else lo = mid;
  }
  return best;
}

/**
 * Colours for the light in frames before the snap, beside colours that stay (`keep`): fitColors with a say for smooth
 * gradients. They have their part of it by area, a glow needs its tones where its px are; the rest is shared out among all
 * colours (shareWeights).
 * @param {Array<{ width: number, height: number, data: ArrayLike<number> }>} frames
 * @param {{ n?: number, keep?: number[], moves?: (a: ArrayLike<number>, b: ArrayLike<number>) => any, smooth?: number }} [o] n, keep, moves:
 *   as fitColors · smooth 0..1: that part. Without it from the picture: three times the share of the px in smooth gradients,
 *   0.6 at most; 0.15 more when over FIT_LIMITS.flat of the px still lie in flat steps, if that takes a fifth of them away
 *   and small areas can spare the colours
 * @returns {{ colors: number[], smooth: number, gradients: ReturnType<typeof smoothGradients> }}
 */
export function fitFrames(frames, { n, keep = [], moves, smooth } = {}) {
  const points = shareWeights(colorPoints(frames)), gradients = smoothGradients(frames), { cells } = gradients;
  const all = points.w.reduce((s, v) => s + v, 0), area = points.cell.reduce((s, k) => s + cells[k], 0), flat = (/** @type {number[]} */ p) => gradients.steps(p).share;
  const run = (/** @type {number} */ s, /** @type {number | undefined} */ k) => fitColors({ ...points, w: area ? points.w.map((v, i) => ((1 - s) * v) / all + (s * cells[points.cell[i]]) / area) : points.w }, { n: k, keep, moves, flat });
  let say = smooth ?? Math.min(0.6, Math.round(300 * gradients.share) / 100), colors = run(say, n);
  // (with no n given, the flat steps are over their limit only when 256 colours do not hold it)
  const cut = smooth === undefined ? flat([...keep, ...colors]) : 0;
  if (cut > FIT_LIMITS.flat) {
    const more = Math.round(100 * say + 15) / 100, c = run(more, n ?? colors.length), all = [...keep, ...c];
    if (flat(all) <= 0.8 * cut && pointError(points, all.map((k) => rgbToOklab(k >> 16, (k >> 8) & 255, k & 255)), moves).small <= FIT_LIMITS.smallP95) { colors = c; say = more; }
  }
  return { colors, smooth: say, gradients };
}

/** Points shown as their nearest colour: p95 of the distances (Oklab x 100) over all px and over those of small areas, and the
 *  share of the px that change hue. @param {ReturnType<typeof shareWeights>} points @param {number[][]} labs @param {((a: ArrayLike<number>, b: ArrayLike<number>) => any) | undefined} moves */
function pointError({ lab, px, near, n, total }, labs, moves) {
  /** @type {Array<[number, number]>} */ const all = [], small = [];
  let moved = 0;
  for (let i = 0; i < n; i++) {
    let d = Infinity, k = 0;
    for (let c = 0; c < labs.length; c++) { const q = labs[c], e = (lab[i * 3] - q[0]) ** 2 + (lab[i * 3 + 1] - q[1]) ** 2 + (lab[i * 3 + 2] - q[2]) ** 2; if (e < d) { d = e; k = c; } }
    const row = /** @type {[number, number]} */ ([100 * Math.sqrt(d), px[i]]);
    all.push(row); if (near[i] < FIT_LIMITS.small * total) small.push(row);
    if (moves?.(lab.subarray(i * 3, i * 3 + 3), labs[k])) moved += px[i];
  }
  const p95 = (/** @type {Array<[number, number]>} */ v) => {
    v.sort((a, b) => a[0] - b[0]);
    const sum = v.reduce((s, r) => s + r[1], 0);
    let acc = 0;
    for (const [d, c] of v) { acc += c; if (acc >= 0.95 * sum) return d; }
    return 0;
  };
  return { p95: p95(all), small: p95(small), moved: moved / total };
}

/** px a side of the patches worstPatch() looks at */
export const PATCH = 12;
/**
 * The patch of the frames the snap changes most to the eye: over tiles of PATCH px, the sum of what each px moves past the least the eye
 * tells apart, a change of hue counted twice. A mean over all px does not show it: a fold gone green is one px in a thousand. A px
 * with no paint (alpha under 128) is passed over.
 * @param {Array<{ width: number, height: number, data: ArrayLike<number> }>} frames unsnapped @param {ArrayLike<number>} palette 0xRRGGBB
 * @param {(a: ArrayLike<number>, b: ArrayLike<number>) => any} moves does the snap from a to b change the hue (Oklab)?
 * @returns {{ frame: number, x: number, y: number, px: number, from: number, shows: number, d: number } | null} px of the patch that move past it ·
 *   from → shows: the pair of colours most of them have · d: how far that is (Oklab x 100); null: nothing moves that far
 */
export function worstPatch(frames, palette, moves) {
  const lut = /** @type {import('../../assets/engine/gfx/palette.js').PaletteLUT} */ (getPaletteLUT(palette)), N = lut.size, at = (/** @type {number} */ v) => Math.min(N - 1, ((v * N) / 255) | 0);
  /** colour → [its entry, how far (Oklab x 100), what it counts] @type {Map<number, [number, number, number]>} */ const memo = new Map();
  const snap = (/** @type {number} */ k) => {
    let e = memo.get(k);
    if (e) return e;
    const r = k >> 16, g = (k >> 8) & 255, b = k & 255, to = palette[lut.data[(at(r) + N * (at(g) + N * at(b))) * 4]], p = rgbToOklab(r, g, b), q = rgbToOklab(to >> 16, (to >> 8) & 255, to & 255), d = 100 * Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    memo.set(k, (e = [to, d, d > SEEN ? (d - SEEN) * (moves(p, q) ? 2 : 1) : 0]));
    return e;
  };
  let best = 0, where = /** @type {number[] | null} */ (null);
  frames.forEach(({ width: W, height: H, data: D }, f) => {
    const nx = Math.ceil(W / PATCH), sums = new Float64Array(nx * Math.ceil(H / PATCH));
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) if (D[i + 3] >= 128) sums[((y / PATCH) | 0) * nx + ((x / PATCH) | 0)] += snap((D[i] << 16) | (D[i + 1] << 8) | D[i + 2])[2];
    sums.forEach((s, k) => { if (s > best) { best = s; where = [f, (k % nx) * PATCH, Math.floor(k / nx) * PATCH]; } });
  });
  if (!where) return null;
  const [f, x0, y0] = where, { width: W, height: H, data: D } = frames[f];
  /** @type {Map<number, number>} */ const n = new Map();
  let px = 0;
  for (let y = y0; y < Math.min(H, y0 + PATCH); y++) for (let x = x0; x < Math.min(W, x0 + PATCH); x++) { const i = (y * W + x) * 4, k = (D[i] << 16) | (D[i + 1] << 8) | D[i + 2]; if (D[i + 3] >= 128 && snap(k)[2] > 0) { px++; n.set(k, (n.get(k) ?? 0) + snap(k)[2]); } }
  const from = [...n].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0];
  return { frame: f, x: x0, y: y0, px, from, shows: snap(from)[0], d: snap(from)[1] };
}
/** the least shift the eye tells apart, Oklab x 100 */
const SEEN = 2;

/**
 * How far the palette snap moves the px of frames (Oklab distance × 100), by the renderer's own table.
 * @param {Array<{ width: number, height: number, data: ArrayLike<number> }>} frames unsnapped @param {ArrayLike<number>} palette 0xRRGGBB
 * @returns {{ mean: number, p95: number, px: number }}
 */
export function snapError(frames, palette) {
  const { count, px } = countColors(frames), lut = /** @type {import('../../assets/engine/gfx/palette.js').PaletteLUT} */ (getPaletteLUT(palette)), N = lut.size;
  const at = (/** @type {number} */ v) => Math.min(N - 1, ((v * N) / 255) | 0), bins = new Float64Array(2001);
  let sum = 0;
  for (let k = 0; k < count.length; k++) {
    const c = count[k];
    if (!c) continue;
    const e = lut.data[(at(k >> 16) + N * (at((k >> 8) & 255) + N * at(k & 255))) * 4] * 4, p = lut.palette;
    const a = rgbToOklab(k >> 16, (k >> 8) & 255, k & 255), b = rgbToOklab(p[e], p[e + 1], p[e + 2]), d = 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    sum += d * c; bins[Math.min(2000, Math.round(d * 20))] += c;
  }
  let acc = 0, p95 = 0;
  while (p95 < 2000 && (acc += bins[p95]) < 0.95 * px) p95++;
  return { mean: px ? sum / px : 0, p95: p95 / 20, px };
}

/** Squared Oklab distance of every point to the nearest of `fixed` (Oklab triples). */
function fixedDistance(lab, n, fixed) {
  const out = new Float64Array(n).fill(Infinity);
  for (let i = 0; i < n; i++) for (let f = 0; f < fixed.length; f += 3) {
    const dl = lab[i * 3] - fixed[f], da = lab[i * 3 + 1] - fixed[f + 1], db = lab[i * 3 + 2] - fixed[f + 2], d = dl * dl + da * da + db * db;
    if (d < out[i]) out[i] = d;
  }
  return out;
}

// Accent colours: small but distinct colour groups that share-weighted k-means ignores (glows, HUD reds ...).
// Greedy: repeatedly take the colour farthest (Oklab) from the current palette among colours covering at
// least `minShare` of the image, replace it by the mean of its dE<0.05 neighbourhood, and add it.
function findAccents(pts, centers, count, { minShare = 0.0002, minDist = 0.06 } = {}) {
  const { lab, w, n, total } = pts;
  const pal = centers.map((c) => [...c]);
  const out = [];
  const R = 0.05;
  for (let k = 0; k < count; k++) {
    const cand = [];
    for (let i = 0; i < n; i++) {
      let d = Infinity;
      for (const c of pal) d = Math.min(d, Math.hypot(lab[i * 3] - c[0], lab[i * 3 + 1] - c[1], lab[i * 3 + 2] - c[2]));
      if (d >= minDist) cand.push([i, d]);
    }
    let best = null;
    // evaluate at most the 1500 heaviest candidates as neighbourhood centres (bounds the cost on noisy images)
    const centres = cand.length > 1500 ? cand.slice().sort((p, q) => w[q[0]] - w[p[0]]).slice(0, 1500) : cand;
    for (const [i, d] of centres) {
      let m = 0, sl = 0, sa = 0, sb = 0;
      for (const [j] of cand) {
        if (Math.hypot(lab[i * 3] - lab[j * 3], lab[i * 3 + 1] - lab[j * 3 + 1], lab[i * 3 + 2] - lab[j * 3 + 2]) <= R) {
          m += w[j]; sl += lab[j * 3] * w[j]; sa += lab[j * 3 + 1] * w[j]; sb += lab[j * 3 + 2] * w[j];
        }
      }
      if (m / total < minShare) continue;
      const score = d * Math.sqrt(m / total);
      if (!best || score > best.score) best = { score, c: [sl / m, sa / m, sb / m], share: m / total };
    }
    if (!best) break;
    pal.push(best.c);
    out.push(best);
  }
  return out;
}

// k-means palette of an image: [{ hex, rgb, share, oklab, lch }] sorted by share (descending).
// opts.accents = N reserves N of the n slots for accent colours (see findAccents).
export function extractPalette(img, n = 16, opts = {}) {
  const pts = opts.points ?? colorPoints(img);
  if (!pts.n) return [];
  let accents = Math.max(0, Math.min(n - 1, opts.accents | 0));
  let out, found;
  for (;;) {
    const km = kmeans(pts, n - accents, opts);
    out = [];
    const centers = [];
    for (let c = 0; c < km.k; c++) {
      if (km.weight[c] <= 0) continue;
      centers.push([km.centers[c * 3], km.centers[c * 3 + 1], km.centers[c * 3 + 2]]);
      out.push(colorEntry(km.centers[c * 3], km.centers[c * 3 + 1], km.centers[c * 3 + 2], km.weight[c] / km.totalW));
    }
    found = accents ? findAccents(pts, centers, accents) : [];
    if (found.length === accents) break;
    accents = found.length; // fewer distinct accents exist than requested: give the spare slots back to k-means
  }
  for (const a of found) out.push({ ...colorEntry(a.c[0], a.c[1], a.c[2], a.share), accent: true });
  // merge exact duplicates after 8-bit rounding
  const byHex = new Map();
  for (const c of out) {
    const e = byHex.get(c.hex);
    if (e) e.share += c.share; else byHex.set(c.hex, c);
  }
  return [...byHex.values()].sort((p, q) => q.share - p.share);
}

// Oklab hue angles: red ~29, orange ~55-70, yellow ~110, green ~142, cyan ~195, blue ~264, magenta ~328.
const HUE_NAMES = [
  [15, 'pink'], [45, 'red'], [80, 'orange'], [118, 'yellow'], [135, 'lime'], [165, 'green'], [190, 'teal'],
  [225, 'cyan'], [280, 'blue'], [310, 'purple'], [345, 'magenta'], [360, 'pink'],
];
export function hueName(h) {
  for (const [lim, name] of HUE_NAMES) if (h < lim) return name;
  return 'pink';
}

// Group palette colours into ramps: neutrals (low chroma) first, then hue groups
// (split at hue gaps), each sorted dark -> light. Adds .ramp to every colour.
export function buildRamps(colors, { neutralChroma = 0.025, hueGap = 22, maxSpan = 70 } = {}) {
  const neutral = colors.filter((c) => c.lch[1] < neutralChroma);
  const chroma = colors.filter((c) => c.lch[1] >= neutralChroma).sort((p, q) => p.lch[2] - q.lch[2]);
  const groups = [];
  if (chroma.length) {
    // start after the largest circular hue gap
    let startIdx = 0, maxGap = -1;
    for (let i = 0; i < chroma.length; i++) {
      const prev = chroma[(i - 1 + chroma.length) % chroma.length].lch[2];
      const gap = (chroma[i].lch[2] - prev + 360) % 360 || (chroma.length === 1 ? 360 : 0);
      if (gap > maxGap) { maxGap = gap; startIdx = i; }
    }
    const ordered = [...chroma.slice(startIdx), ...chroma.slice(0, startIdx)];
    let cur = [ordered[0]];
    let spanStart = ordered[0].lch[2];
    for (let i = 1; i < ordered.length; i++) {
      const gap = (ordered[i].lch[2] - ordered[i - 1].lch[2] + 360) % 360;
      const span = (ordered[i].lch[2] - spanStart + 360) % 360;
      if (gap > hueGap || span > maxSpan) { groups.push(cur); cur = []; spanStart = ordered[i].lch[2]; }
      cur.push(ordered[i]);
    }
    groups.push(cur);
  }
  const ramps = [];
  if (neutral.length) ramps.push({ name: 'neutral', hue: null, colors: neutral });
  const used = new Map();
  for (const g of groups) {
    // circular mean hue weighted by share
    let sx = 0, sy = 0;
    for (const c of g) { const r = (c.lch[2] * Math.PI) / 180; sx += Math.cos(r) * (c.share + 1e-6); sy += Math.sin(r) * (c.share + 1e-6); }
    let hue = (Math.atan2(sy, sx) * 180) / Math.PI;
    if (hue < 0) hue += 360;
    let name = hueName(hue);
    const cnt = (used.get(name) || 0) + 1;
    used.set(name, cnt);
    if (cnt > 1) name += cnt;
    ramps.push({ name, hue: Math.round(hue), colors: g });
  }
  for (const r of ramps) {
    r.colors.sort((p, q) => p.lch[0] - q.lch[0]);
    r.share = r.colors.reduce((s, c) => s + c.share, 0);
    for (const c of r.colors) c.ramp = r.name;
  }
  return ramps;
}

/**
 * Colours as ramps of at most `steps` each, from dark to light: grouped by hue as buildRamps does, a group with more
 * than that into bands from dull to vivid (blue_1, blue_2 …), so every ramp is one that effects can be held to.
 * @param {ArrayLike<number>} colors 0xRRGGBB @param {{ steps?: number }} [o] steps 16 (r.registerRamps takes no more)
 * @returns {Array<{ name: string, colors: number[] }>}
 */
export function hueRamps(colors, { steps = 16 } = {}) {
  const entries = Array.from(colors, (k) => ({ ...colorEntry(...rgbToOklab(k >> 16, (k >> 8) & 255, k & 255), 0), k }));
  /** @type {Array<{ name: string, colors: number[] }>} */ const out = [];
  for (const r of buildRamps(entries)) {
    const bands = Math.ceil(r.colors.length / steps), by = [...r.colors].sort((p, q) => p.lch[1] - q.lch[1] || p.k - q.k);
    for (let i = 0; i < bands; i++) {
      const band = by.slice(Math.floor((i * by.length) / bands), Math.floor(((i + 1) * by.length) / bands));
      out.push({ name: bands > 1 ? `${r.name}_${i + 1}` : r.name, colors: band.sort((p, q) => p.lch[0] - q.lch[0] || p.k - q.k).map((c) => c.k) });
    }
  }
  return out;
}

// Read a palette from JSON text: refkit palette.json, a plain array of hex strings,
// { colors: [...] } with hex strings or { hex } objects; or plain text with one hex per line.
export function parsePalette(text) {
  let list;
  try {
    const j = JSON.parse(text);
    list = Array.isArray(j) ? j : j.colors ?? j.palette;
  } catch {
    list = text.split(/[\s,;]+/).filter((t) => /^#?[0-9a-fA-F]{6}$/.test(t));
  }
  if (!Array.isArray(list) || !list.length) throw new Error('palette file has no colours');
  return list.map((c) => {
    const [r, g, b] = parseColor(typeof c === 'string' || Array.isArray(c) ? c : c.hex ?? c.rgb);
    return { hex: toHex(r, g, b), rgb: [r, g, b], oklab: rgbToOklab(r, g, b) };
  });
}

export function bayerMatrix(n) {
  let m = [[0]];
  for (let size = 1; size < n; size *= 2) {
    const next = [];
    for (let y = 0; y < size * 2; y++) {
      next.push([]);
      for (let x = 0; x < size * 2; x++) {
        const base = 4 * m[y % size][x % size];
        next[y].push(base + (y < size ? (x < size ? 0 : 2) : x < size ? 3 : 1));
      }
    }
    m = next;
  }
  return m.map((row) => row.map((v) => (v + 0.5) / (n * n)));
}

// Map every pixel to the nearest palette colour (Oklab). dither: 'none' | 'bayer2' | 'bayer4' | 'bayer8'
// (ordered dithering between the two nearest palette colours). Returns { image, counts }.
export function quantizeImage(img, palette, { dither = 'none', strength = 1 } = {}) {
  const k = palette.length;
  const pl = new Float64Array(k * 3);
  palette.forEach((c, i) => { pl[i * 3] = c.oklab[0]; pl[i * 3 + 1] = c.oklab[1]; pl[i * 3 + 2] = c.oklab[2]; });
  const size = dither === 'bayer8' ? 8 : dither === 'bayer4' ? 4 : dither === 'bayer2' ? 2 : 0;
  if (dither !== 'none' && !size) throw new Error(`unknown dither mode "${dither}" (none|bayer2|bayer4|bayer8)`);
  const bayer = size ? bayerMatrix(size) : null;
  const out = { width: img.width, height: img.height, data: new Uint8Array(img.data.length) };
  const counts = new Uint32Array(k);
  const cache = new Map(); // rgb key -> [nearest, second, t]
  const d = img.data;
  for (let y = 0, s = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++, s += 4) {
      const key = (d[s] << 16) | (d[s + 1] << 8) | d[s + 2];
      let e = cache.get(key);
      if (!e) {
        const [L, A, B] = rgbToOklab(d[s], d[s + 1], d[s + 2]);
        let i1 = 0, i2 = 0, d1 = Infinity, d2 = Infinity;
        for (let c = 0; c < k; c++) {
          const dl = L - pl[c * 3], da = A - pl[c * 3 + 1], db = B - pl[c * 3 + 2];
          const dd = dl * dl + da * da + db * db;
          if (dd < d1) { d2 = d1; i2 = i1; d1 = dd; i1 = c; } else if (dd < d2) { d2 = dd; i2 = c; }
        }
        let t = 0;
        if (k > 1 && size) {
          const vl = pl[i2 * 3] - pl[i1 * 3], va = pl[i2 * 3 + 1] - pl[i1 * 3 + 1], vb = pl[i2 * 3 + 2] - pl[i1 * 3 + 2];
          const len2 = vl * vl + va * va + vb * vb;
          if (len2 > 0) t = Math.max(0, Math.min(1, ((L - pl[i1 * 3]) * vl + (A - pl[i1 * 3 + 1]) * va + (B - pl[i1 * 3 + 2]) * vb) / len2));
        }
        e = [i1, i2, t];
        cache.set(key, e);
      }
      const pick = bayer && e[2] * strength > bayer[y % size][x % size] ? e[1] : e[0];
      counts[pick]++;
      const rgb = palette[pick].rgb;
      out.data[s] = rgb[0]; out.data[s + 1] = rgb[1]; out.data[s + 2] = rgb[2]; out.data[s + 3] = d[s + 3];
    }
  }
  return { image: out, counts };
}

// Statistics over Oklab L (0-1) values taken from an [L,a,b,...] Float32Array.
export function lumaStats(lab) {
  const n = lab.length / 3;
  const hist = new Uint32Array(1001);
  let sum = 0, csum = 0, dark = 0, bright = 0;
  for (let i = 0; i < n; i++) {
    const L = lab[i * 3];
    sum += L;
    csum += Math.hypot(lab[i * 3 + 1], lab[i * 3 + 2]);
    if (L < 0.2) dark++;
    if (L > 0.8) bright++;
    hist[Math.max(0, Math.min(1000, Math.round(L * 1000)))]++;
  }
  const pct = (p) => {
    const target = (p / 100) * n;
    let acc = 0;
    for (let i = 0; i <= 1000; i++) { acc += hist[i]; if (acc >= target) return i / 1000; }
    return 1;
  };
  const r = { mean: sum / n, p5: pct(5), p25: pct(25), p50: pct(50), p75: pct(75), p95: pct(95) };
  r.contrast = r.p95 - r.p5;
  r.chromaMean = csum / n;
  r.darkShare = dark / n;
  r.brightShare = bright / n;
  return r;
}
