// @ts-check
// lobes/sheeted — a form for paintLobes (lobes.js): LONG TORN BODIES IN A FEW SHEETS, one in front of the other, whole where they hang and ragged
// where they end: a storm deck, smoke under a ceiling, fog in a valley, scud, weed under a raft. Few large shapes of one tone while nothing lights them; folds
// that lie in the normals alone, so that a flash inside it, a low sun or a lamp on that layer brings out ledges and torn edges.
//
//   // in a bake stage; the brush's z is the layer's own (BG1 … BG3)
//   const deck = paintLobes(L.brush({ z: Z.BG2 }), { laid: sheeted({ from: 'top' }), box: [0, 0, L.w, 130], colors: [0x5d7c88, 0x47626f, 0x374e5a, 0x2c404c], seed: 5 });
//   life.add(createRowDrift({ layer: L, name: 'bg2', ...deck.drift(3) }));        // slides whole, 3 px/s, tiles at its width
//   // a flash inside it: for a few frames env.sun = { ...sun, at: { x: 440, y: 86, reach: 150 }, intensity: 6 }
//
// HOW. Every sheet ends along a long wave, bent by a slower noise so that parts of it hang over and come loose. Its end is then drawn out sideways into
// tatters. One tone a sheet, thin → dense from the farthest to the nearest, with strokes of the next thinner tone where it ends and a few large areas of
// the next denser one inside. Patches smaller than `least` join what surrounds them: no dither, no lone px. The folds are ledges that turn over toward
// the torn end and are flat behind it.
//
// sheeted({ ... })   px of the layer; what is left out follows the frame
//   from     the side it hangs from: 'top' (a deck, smoke under a ceiling), 'bottom' (fog on water or in a valley), 'middle' (free on both sides) ('top')
//   sheets   1 … 6 (4). The nearest ends first, the farthest reaches almost to the other side
//   cell     [x, y] px of its large shapes (120, 44): wider = calmer and flatter · cover 0 … 1 how far the sheets reach (.5)
//   shape    (x, y) => −1 … 1 in the layer's px: > 0 closes or thickens it there, < 0 tears it open (none)
//   torn     0 … 1 how ragged the ends are (.6) · least px of the smallest patch (160) · lean px sideways per px down, swept by the wind (.4)
//   fold     px from ledge to ledge (48) · relief 0 … 1 how far they turn over (.4; 0 = flat, no flash shows them; more = a stronger flash, and
//            more to see in calm light)
//   silver   0 … 1 light through the thin strokes: material `transl` (.3; 0 none)
//
// COLOURS two or more, thin → dense, close to each other: they are all that shows in calm light. On a Plate they are its tones.
// THE TRAITS (paint/soft-traits.js) as they come: round, whole, none. Another edge opens or frays its ends, another inside cuts each sheet by its ledges, a
// foot runs along the row of the box where it does not hang.
// RESULT { count, y, h (rows painted), drift(speed): the options of createRowDrift }.
// LIMITS. A bank that drifts wants a layer without farther art on it. All its sheets move as one; for a deck over a slower bank paint two on two layers.
// The key models the folds most (env.sun.at for a flash), a lamp on the layer (env.lamps) softly, env.areas pools not at all: those draw flat ovals. Behind
// the play plane only. 640 × 130 px with four sheets bake in some 70 ms.

import { takes, wordOf } from '../core/options.js';
import { hash2 } from '../core/rng.js';
import { seedOf } from '../core/style.js';
import { DEPTH } from '../gfx/depth.js';
import { materialId } from '../gfx/material.js';
import { createSoftFinish } from '../paint/soft-traits.js';
import { clamp, traitsOf } from './shared.js';

const OPTIONS = takes('sheeted', 'from sheets cell cover shape torn least lean fold relief silver');
/** ways a ledge can face */
const WAYS = 8, TAU = Math.PI * 2;
const smooth = (/** @type {number} */ t) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };

/** Value noise −.5 … .5 over a table: it repeats every `w` px in x, its cells are about cw × ch px, rows y0 … y1.
 * @param {number} w @param {number} cw @param {number} ch @param {number} y0 @param {number} y1 @param {number} seed
 * @returns {(x: number, y: number) => number} */
function noiseOver(w, cw, ch, y0, y1, seed) {
  const cols = Math.max(1, Math.round(w / cw)), r0 = Math.floor(y0 / ch) - 1, rows = Math.ceil(y1 / ch) + 2 - r0, T = new Float32Array(cols * rows), k = cols / w;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) T[j * cols + i] = hash2(i, j + r0, seed) - 0.5;
  return (x, y) => {
    const u = x * k, v = clamp(y / ch - r0, 0, rows - 1.001), i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j, a = fu * fu * (3 - 2 * fu), b = fv * fv * (3 - 2 * fv);
    let i0 = i % cols;
    if (i0 < 0) i0 += cols;
    const i1 = i0 + 1 === cols ? 0 : i0 + 1, q = j * cols, p = T[q + i0], r = T[q + cols + i0], top = p + (T[q + i1] - p) * a, low = r + (T[q + cols + i1] - r) * a;
    return top + (low - top) * b;
  };
}

/**
 * Long torn bodies in a few sheets, for paintLobes (the header).
 * @param {{ from?: 'top' | 'bottom' | 'middle', sheets?: number, cell?: ArrayLike<number>, cover?: number, shape?: (x: number, y: number) => number, torn?: number, least?: number,
 *   lean?: number, fold?: number, relief?: number, silver?: number }} [o]
 */
export const sheeted = (o = {}) => ({ ...o, paint });
paint.lengths = ['fold', 'least', 'least'];                               // (twice: an area)
paint.whole = ['cell'];

/** @param {any} pb a PixelBuf, whose brush's z places the bank, each nearer sheet one depth byte in front, or a Plate @param {any} o @param {import('./shared.js').Painted} q */
function paint(pb, o, q) {
  OPTIONS(o);
  const S = q.S, seed = seedOf(q.seed, 1), ramp = q.colors, from = wordOf('sheeted: from', o.from ?? 'top', ['top', 'bottom', 'middle']), n = clamp(Math.round(o.sheets ?? 4), 1, 6), plate = pb.albedo === undefined, box = q.box;
  if (!box) throw new Error('paintLobes: sheeted() needs a box [x, y, w, h]');
  const X0 = Math.max(0, Math.round(box[0])), W = Math.min(pb.w - X0, Math.round(box[2] ?? pb.w - X0)), Y0 = Math.max(0, Math.floor(box[1])), Y1 = Math.min(pb.h, Math.ceil(box[1] + box[3])), H = Y1 - Y0;
  if (!(H > 7 && W > 7)) throw new RangeError(`paintLobes: rows ${box[1]} … ${box[1] + box[3]} and columns ${X0} … ${X0 + W} hold no bank on a ${pb.w} × ${pb.h} layer`);
  if (ramp.length < 2) throw new TypeError('paintLobes: sheeted() needs two colours or more, thin → dense');
  const zb = plate ? 254 : Math.min(pb.zb, 254), behind = (q.depth ?? DEPTH).behind, tones = ramp.length;                  // 255 is sky: unlit
  if ((zb - n + 1) / 255 <= behind) throw new RangeError(`paintLobes: z ${(pb.zb / 255).toFixed(2)} is not behind the play plane (${behind.toFixed(2)}) by ${n} depth bytes. Paint the bank on a background layer`);
  const cx = o.cell ? o.cell[0] : S.len(120), cy = o.cell ? o.cell[1] : S.len(44), lean = o.lean ?? 0.4, amp = (o.torn ?? 0.6) * S.len(20), reach = ((o.cover ?? 0.5) - 0.5) * 1.6 * cy;
  const fold = o.fold ?? S.len(48), relief = clamp(o.relief ?? 0.4, 0, 1), least = Math.round(o.least ?? 160 * S.k * S.k), shape = o.shape;
  const silver = o.silver ?? 0.3, glow = silver > 0 && !plate ? materialId({ transl: silver }) : 0, G = Math.max(2, S.px(6));
  if (glow) pb.needMat();

  const N = W * H, D = new Float32Array(N), Q = new Float32Array(N), T = new Int8Array(N), K = new Int8Array(N), seen = new Uint8Array(N), list = new Int32Array(N), votes = new Int32Array(Math.max(tones, WAYS + 1) + 1);
  const wrap = (/** @type {number} */ x) => { const m = x % W; return m < 0 ? m + W : m; };
  const at = (/** @type {Float32Array} */ f, /** @type {number} */ x, /** @type {number} */ y) => f[clamp(y, 0, H - 1) * W + wrap(x)];
  /** patches of `a` smaller than `least` px take the value they touch most: −1 (no cloud) … @param {Int8Array} a */
  const join = (a) => {
    seen.fill(0);
    for (let i0 = 0; i0 < N; i0++) {
      if (seen[i0]) continue;
      const v = a[i0];
      let m = 1;
      list[0] = i0; seen[i0] = 1; votes.fill(0);
      for (let q = 0; q < m; q++) {
        const p = list[q], x = p % W, y = (p - x) / W;
        for (let e = 0; e < 4; e++) {
          const yy = y + (e === 0 ? 1 : e === 1 ? -1 : 0), j = yy * W + wrap(x + (e === 2 ? 1 : e === 3 ? -1 : 0));
          if (yy < 0 || yy >= H) continue;
          if (a[j] !== v) votes[a[j] + 1]++; else if (!seen[j]) { seen[j] = 1; list[m++] = j; }
        }
      }
      if (m >= least) continue;
      let best = v + 1;
      for (let b = 0; b < votes.length; b++) if (votes[b] > (best === v + 1 ? 0 : votes[best])) best = b;
      for (let q = 0; q < m; q++) a[list[q]] = best - 1;
    }
  };

  let count = 0, yMin = Y1, yMax = Y0;
  const was = plate ? null : { zb: pb.zb, occ: pb.occ, emis: pb.emis, nx: pb.nx, ny: pb.ny, matId: pb.matId };
  const traits = traitsOf(q), finish = traits.torn || traits.shared || traits.stands ? createSoftFinish(W, H, { edge: traits.edge, inside: traits.inside, foot: traits.foot, wind: [-40 * Math.sign(lean || 1), 0], seed, unit: S }) : null;
  for (let k = 0; k < n; k++) {                                                                 // the farthest first
    const s = seed + k * 1013, near = n > 1 ? k / (n - 1) : 0, room = from === 'middle' ? H / 2 : H;
    const end = Math.max(room * 0.18, room - 1.1 * cy) * (1 - near) + room * 0.18 * near + reach, base = tones > 2 ? 1 + Math.round(near * (tones - 3)) : Math.round(near);
    const over = 2 * cy, bendX = noiseOver(W, cx * 0.75, cy * 1.5, 0, H, s + 5), bendY = noiseOver(W, cx * 0.75, cy * 1.5, 0, H, s + 6), wave = noiseOver(W, cx, 1, 0, 3, s), chop = noiseOver(W, cx * 0.42, 1, 0, 3, s + 1);
    const loose = noiseOver(W, cx * 0.42, cy * 0.6, -over, H + over, s + 2), ledge = noiseOver(W, cx * 0.9, cy * 0.55, 0, H, s + 31);
    // 1. the body: px / cy inside its end, 0 there
    for (let y = 0; y < H; y++) {
      const low = from === 'middle' && y > H / 2 ? 1 : 0, yy = from === 'top' ? y : from === 'bottom' ? H - 1 - y : Math.abs(y + 0.5 - H / 2);
      for (let x = 0; x < W; x++) {
        const lx = x + lean * y, u = lx + bendX(lx, y) * cx * 0.45, v = yy + bendY(lx, y) * cy * 0.8;
        let d = Math.min((end + (wave(u, low) * 2 + chop(u, low) * 0.6) * cy - v) / cy, (room - amp - yy - (chop(u, low) + 0.5) * cy * 0.7) / (cy * 0.35));
        d += loose(u, v) * 1.5 * smooth(1.3 - Math.abs(d)) + (shape ? shape(x + X0, y + Y0) : 0);
        D[y * W + x] = d;
        Q[y * W + x] = (d * cy) / fold + ledge(lx, y) * 2.2;
      }
    }
    // 2. its end drawn out into tatters, and its tones: strokes of a thinner one there, a few large areas of a denser one inside
    const long = noiseOver(W, S.len(20), S.len(4.2), 0, H, s + 11), fine = noiseOver(W, S.len(8), S.len(2.4), 0, H, s + 12), stroke = noiseOver(W, cx * 0.42, cy * 0.4, 0, H, s + 21), area = noiseOver(W, cx, cy * 0.7, 0, H, s + 22);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const a = long(x, y), d = at(D, Math.round(x + a * amp * 1.4), Math.round(y + (a * 1.6 + fine(x, y) * 0.8) * amp));
      T[y * W + x] = d <= 0 ? -1 : d < 0.22 && stroke(x, y) > -0.08 ? base - 1 : d > 0.55 && area(x + lean * y, y) > 0.02 ? Math.min(tones - 1, base + 1) : base;
    }
    join(T); join(T);
    // 3. the ledge a px lies on: which of WAYS ways it turns over, 0 = flat
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      K[i] = T[i] < 0 ? -1 : relief && Q[i] - Math.floor(Q[i]) < 0.4 ? 1 + ((Math.round((Math.atan2(at(Q, x, y - G) - at(Q, x, y + G), at(Q, x - G, y) - at(Q, x + G, y)) * WAYS) / TAU) + WAYS) % WAYS) : 0;
    }
    join(K); join(K);
    if (finish) wear(base, k === n - 1);
    // 4. paint
    if (was) { pb.zb = zb - k; pb.occ = pb.emis = 0; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, lv = T[i], way = ((K[i] - 1) * TAU) / WAYS, t = K[i] > 0 ? relief : 0;
      if (lv < 0) continue;
      if (was === null) { pb.put(X0 + x, Y0 + y, ramp[lv]); count++; if (Y0 + y < yMin) yMin = Y0 + y; if (Y0 + y > yMax) yMax = Y0 + y; continue; }
      pb.nx = Math.round(128 + 127 * Math.cos(way) * t); pb.ny = Math.round(128 + 127 * Math.sin(way) * t);
      pb.matId = lv < base ? glow : 0;
      const had = pb.rejected;
      pb.put(X0 + x, Y0 + y, ramp[lv]);
      if (pb.rejected !== had) continue;                                                        // something nearer is there
      count++;
      if (Y0 + y < yMin) yMin = Y0 + y; if (Y0 + y > yMax) yMax = Y0 + y;
    }
  }
  /** the traits, on the px of a sheet that is cut already @param {number} base its tone @param {boolean} last the nearest one, which has the foot */
  function wear(base, last) {
    const F = /** @type {ReturnType<typeof createSoftFinish>} */ (finish), mask = Uint8Array.from(T, (v) => (v < 0 ? 0 : 1)), at = Float32Array.from(T, (_, i) => i), tone = new Int8Array(N).fill(-2);
    // (whole at the wrap: a streak that is cut there would show)
    F.edge(mask, 0, [at], Float32Array.from(D, (d, i) => clamp(1.1 - d * 1.5) * clamp(Math.min(i % W, W - 1 - (i % W)) / S.len(40))));
    const t = T.slice(), l = K.slice(); for (let i = 0; i < N; i++) if (mask[i]) { T[i] = t[at[i]]; K[i] = l[at[i]]; } else T[i] = K[i] = -1;
    if (traits.shared) {
      const light = Float32Array.from(K, (v, i) => clamp(0.62 - 0.4 * clamp(D[at[i]] * 0.7) + (v > 0 ? 0.3 * Math.sin(((v - 1) * TAU) / WAYS + Math.PI) : 0))), calm = Float32Array.from(D, (d) => clamp(0.7 - 0.5 * clamp(d * 0.7)));
      F.inside(mask, light, calm, tone);
      for (let i = 0; i < N; i++) if (mask[i]) T[i] = clamp(base + 1 - tone[i], 0, tones - 1);
      join(T);
    }
    if (traits.stands && last) { tone.fill(-2); F.foot(mask, tone, () => H - 1, 0); for (let i = 0; i < N; i++) if (tone[i] !== -2) { T[i] = clamp(base - (tone[i] > 2 ? 1 : 0), 0, tones - 1); K[i] = 0; } }
  }
  if (was) Object.assign(pb, was);
  const y = Math.min(yMin, yMax), h = yMax - y + 1;
  return { count, y, h, drift: (/** @type {number} */ speed) => ({ x: X0, w: W, tile: /** @type {const} */ ('repeat'), rows: [{ y, h, z: [(zb - n + 1) / 255, zb / 255], ...(speed === undefined ? {} : { speed }) }] }) };
}
