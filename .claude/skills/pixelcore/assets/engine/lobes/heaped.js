// @ts-check
// lobes/heaped — a form for paintLobes (lobes.js): LUMPS HEAPED ON A ROW, every lump with smaller ones on it, lit as ONE VOLUME: cloud, snow drifts,
// foam, wool, smoke that stands, a far wood. Some that you place, or a bank of them along the box.
//
//   // in a bake stage; the brush's z is the layer's own. Masses on the same layer: paint them nearer
//   const bank = paintLobes(L.brush({ z: Z.BG2 }), { laid: heaped({ cover: 0.6 }), box: [0, 60, L.w, 130], colors: [0xc6c8d0, 0x8a90a4], sun: env.sun });
//   paintLobes(play, { laid: heaped({ places: [[120, 304, 90, 36], [178, 304, 44, 16]] }), colors: SNOW, sun: env.sun });      // two drifts
//   paintLobes(plate, { laid: heaped({ cover: 0.4 }), box: [0, 130, plate.w, 60], colors: [3, 2, 1] });      // on a Plate: its tones, lit to shaded
//   // behind the play plane: env sun { dir, face: .5, wrap: 1, farShadow: .15 }, ambient { form: .6 }, litClamp: 1, fog { form: .6, layers: { bg2: { amount: .25 } } }
//   life.add(createRowDrift({ layer: L, name: 'bg2', ...bank.drift(4) }));      // it slides 4 px/s and tiles at its width
//
// HOW. A heap is some large lobes and a broken crest. Up to nine puffs high it wears two generations of puffs; a larger one gets more
// puffs, not larger ones: its lobes are a scaffold for puffs of fixed sizes, from towers down to a crust along every edge. From the front of
// that form a ray runs toward the sun and counts the px of the mass in its way: past `soak[0]` px the key is half gone, past `soak[1]` all of it. Lit px
// lie in bands along the sun's axis, shaded ones in bands from straight above. No dither, no lone px. A large bank is lit as one: a lit
// side, a calm shaded side.
//
// heaped({ ... })   px of the layer; what is left out follows the frame. Give nothing at all, and the seed decides what sky it is
//   places  [[x, y, w, h, z], …] in place of cover, size and rows: x = middle, y = the row it stands on, z = px it stands nearer the viewer (0: a small
//           one beside a big one is swallowed by it; .3 × its height shows)
//   cover .6   share of the box's width under them; 1 and more closes the bank
//   size    [least, most] width of one in heights of the box ([1.1, 2.6]); few large, many small
//   rows 2  1 … 4 depth rows; the ones behind are smaller, higher, one depth byte farther each
//   puff 5  px across the smallest puffs, whatever the size of the heap. More = a bolder mass, scalloped edges, shallow creases
//   detail  0 … 3: exactly so many generations of puffs, each a share of the one before, so that they grow with the heap (by `puff`)
//   flat 3  how flat the undersides are: 1 = hanging bellies, 3 = a level base
//   wisps   0 … 1: loose shreds beside them (.5; none beside places)
//   front   −.9 … .9: where the sun stands in depth. > 0 on the viewer's side, < 0 BEHIND the bank: a dark body with a bright edge (.7 × sun.face, else .35)
//   soak    [half, full] px (6, 16; a heap over 9 puffs high adds .03 and .1 of the rest of its height) · reach: px the ray runs (70)
//   dense   0 … 1: share of a heap, from its base up, in the later of the colours; in a large one more on its shaded side (.4)
//   silver  0 … 1: light through lit edges ≤ 2 px deep, material `transl` (.75; 0 none). It shows under sun.face < 1
//   ownSun  a light for this bank alone, given like `sun` (`at` in the layer's px): it decides which side is lit; the scene's still brings the light
//   wrap    true: the bank TILES at the box's width. false: it ENDS there, smaller toward its ends over the share `taper` (.3) of the width; places end so
//
// A FLOOR OF THEM seen from above: one call a row, far → near, each row lower and larger; a whole one to the horizon: massField (paint/compose-field.js).
// COLOURS thin → dense. The sun makes the white: a body near luma .55 – .6 (0xc6c8d0) under a key of 1.2 – 1.5 has room for five tones, 0xffffff for one.
// SUN env.sun, or the way its light travels. With `at` every px is lit from that place; a bank that tiles turns to `dir` toward both ends.
// THE TRAITS (paint/soft-traits.js), as they come: round, whole, none. `whole` is the light described above; another inside cuts the same light by its
// shares, so that a third of the lobes shows and the rest lies calm. A foot runs along the lowest base row.
// RESULT { count, lit, half, shade, thin (px of each), y, h (rows painted), drift(speed): the options of createRowDrift }.
// LIMITS. The sun's direction is baked: bake again when it turns by more than 20°. Behind the play plane it needs sun.farShadow. A bank that drifts wants a
// layer without farther art on it. On the SKY layer it is painted one byte before the sky: fine for a still one. 640 × 130 px take 50 ms.

import { takes } from '../core/options.js';
import { rangeOf } from '../core/math.js';
import { hash2 } from '../core/rng.js';
import { seedOf } from '../core/style.js';
import { DEPTH } from '../gfx/depth.js';
import { materialId } from '../gfx/material.js';
import { bandOf, bandShare, bandTilt } from '../paint/surface.js';
import { createSoftFinish } from '../paint/soft-traits.js';
import { clamp, toward, traitsOf } from './shared.js';

const OPTIONS = takes('heaped', 'places cover size rows puff detail flat wisps front soak reach dense silver ownSun wrap taper');
/** @typedef {{ x: number, y: number, w: number, h: number, z?: number }} Heap   x = middle, y = base row, z = px nearer the viewer */

/** floats per puff: x, y, z (toward the viewer), r, x radius / r, parent (−1 = a lobe), generation, heap */
const PUFF = 8;
/** how far the form of a px follows the lobe, the puff on it, the puff on that … · in a large heap: its own puff, the
 *  one that stands on, … down to the lobe */
const FOLLOW = Object.freeze([0.3, 0.45, 0.35, 0.25]), CLOSE = Object.freeze([0.05, 0.2, 0.6, 0.45, 0.2]);
const KIDS = Object.freeze([16, 9, 5]), STEPS = 5, GOLDEN = 2.399963;
const HALF = 1, FULL = 2;
/** what says which sky it is: with none of them the seed does */
const SHAPED = ['places', 'cover', 'size', 'rows', 'puff', 'detail', 'flat', 'wisps', 'dense'];

/** a size factor in 0..1 that is never near the one before it (`prev`; −1 = none): neighbours differ by ≥ `gap` */
function unlike(/** @type {number} */ h, /** @type {number} */ prev, /** @type {number} */ gap) {
  if (prev < 0 || Math.abs(h - prev) >= gap) return h;
  const up = prev + gap + h * (1 - gap), q = up > 1 ? prev - gap - h * (prev - gap) : up;
  return q < 0 ? Math.min(1, prev + gap) : q;
}

/**
 * The lobes of one heap of w × h px that stands on row 0, its middle at 0: [x, y, x radius, y radius, tier], back to front. A few lobes of clearly
 * unequal size under an arch (tier 1), small ones round the upper rim of each and behind it, so that the outline is a broken line of big and
 * small arcs and the inside stays calm (0), a row along the base that joins them (2).
 * @param {number} w @param {number} h @param {number} seed @returns {number[][]}
 */
export function heapOf(w, h, seed) {
  const n = Math.max(2, Math.min(12, Math.round(w / (h * 0.55)))), gap = 0.35, x0 = 0 - w / 2, K = 1.13;      // K: room for the outline's own wobble
  const arch = (/** @type {number} */ u) => Math.pow(Math.sin(Math.PI * Math.min(1, Math.max(0, u))), 0.7);
  /** @type {number[][]} */ const out = [];
  const push = (/** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ rx, /** @type {number} */ ry, /** @type {number} */ tier) => { out.push([cx, cy, Math.max(1.5, rx), Math.max(1.5, ry), tier].map(Math.fround)); };
  // the big ones: a walk across the width, each step as long as the two radii ask for; then fitted to the width
  const R = new Float32Array(n), U = new Float32Array(n);
  let prev = -1, acc = 0, top = 0;
  for (let k = 0; k < n; k++) {
    const q = unlike(hash2(k, 2, seed), prev, gap); prev = q;
    R[k] = 0.2 + 0.3 * q;
    acc += k ? (R[k - 1] + R[k]) * (0.6 + 0.25 * hash2(k, 1, seed)) : R[k];
    U[k] = acc;
  }
  acc += R[n - 1];
  for (let k = 0; k < n; k++) { U[k] /= acc; if (arch(U[k]) * R[k] > arch(U[top]) * R[top]) top = k; }
  for (let k = 0; k < n; k++) {
    const e = arch(U[k]), ry = Math.min(h / 2 / K, Math.max(3, h * R[k] * (0.55 + 0.45 * e))), rx = Math.min(w / 2 / K, ry * (1.15 + 0.3 * hash2(k, 4, seed)));
    const lift = k === top ? h - ry * K : ry * 0.45 + e * Math.max(0, h - ry * 1.6) * (0.3 + 0.6 * hash2(k, 3, seed));
    const cx = Math.min(w / 2 - rx * K, Math.max(x0 + rx * K, x0 + U[k] * w)), cy = 0 - Math.min(h - ry * K, lift);
    // the bumps round its upper rim, behind it: unequal, some of them half its size
    const nc = Math.floor(4.5 + hash2(k, 5, seed));
    let pq = -1;
    for (let j = 0; j < nc; j++) {
      const a = -Math.PI * (0.06 + 0.88 * ((j + 0.15 + 0.7 * hash2(k, 8 + j, seed)) / nc));
      const q = unlike(hash2(k, 20 + j, seed), pq, gap); pq = q;
      const sry = Math.max(2.5, ry * (0.24 + 0.34 * q)), srx = sry * (1.05 + 0.4 * hash2(k, 30 + j, seed)), rr = 0.86 + 0.2 * hash2(k, 40 + j, seed);
      push(Math.min(w / 2 - srx * K, Math.max(x0 + srx * K, cx + Math.cos(a) * rx * rr)), Math.max(0 - h + sry * K, Math.min(0 - sry * 0.3, cy + Math.sin(a) * ry * rr)), srx, sry, 0);
    }
    push(cx, cy, rx, ry, 1);
  }
  // the base row: unequal, overlapping from end to end, in front
  let bx = x0; prev = -1;
  for (let i = 0; bx < w / 2 - 1 && i < 64; i++) {
    const q = unlike(hash2(i, 50, seed), prev, gap); prev = q;
    const ry = Math.max(3, h * (0.13 + 0.15 * q) * (0.6 + 0.4 * arch((bx - x0) / w))), rx = Math.min(w / 2 / K, Math.max(ry * (1.4 + 0.6 * hash2(i, 51, seed)), 4));
    const cx = Math.min(w / 2 - rx * K, Math.max(x0 + rx * K, bx + rx * 0.8));
    push(cx, 0 - ry * 0.3, rx, ry, 2);
    bx = cx + rx * (0.55 + 0.25 * hash2(i, 52, seed));
  }
  return out;
}

/** `detail` generations of puffs over the side that faces the viewer, on the puffs from `start` to the end of `out`.
 * @param {number[]} out @param {number} start @param {number} seed @param {number} detail
 * @param {number} least smallest puff radius @param {number} low puffs lower than this on their parent are left out */
function sprout(out, start, seed, detail, least, low) {
  let from = start;
  for (let g = 1; g <= detail; g++) {
    const to = out.length, m = KIDS[g - 1];
    for (let q = from; q < to; q += PUFF) {
      const r = out[q + 3], kx = out[q + 4], p = (q - start) / PUFF, turn = hash2(p, 3, seed + g) * 6.283;
      if (r * 0.45 < least) continue;
      for (let j = 0; j < m; j++) {
        const h1 = hash2(p, j * 5 + 1, seed + g), h2 = hash2(p, j * 5 + 2, seed + g), h3 = hash2(p, j * 5 + 3, seed + g);
        const off = Math.sqrt((j + 0.3 + 0.7 * h1) / m), a = turn + j * GOLDEN + (h2 - 0.5) * 0.9, ux = Math.cos(a) * off, uy = Math.sin(a) * off;
        if (uy > low) continue;
        const kr = Math.max(least, r * (0.26 + 0.29 * h3 * h3)), d = r - kr * 0.6;
        out.push(out[q] + ux * d * kx, out[q + 1] + uy * d, out[q + 2] + Math.sqrt(Math.max(0, 1 - off * off)) * d, kr, 1 + (kx - 1) * 0.5, q / PUFF, out[q + 6] + 1, out[q + 7]);
      }
    }
    from = to;
  }
}

/** One heap: its lobes and `detail` generations of puffs on them (sprout), appended to `out`.
 * @param {number[]} out @param {Heap} c @param {number} id @param {number} seed @param {number} detail @param {number} least @param {number} low */
function heap(out, c, id, seed, detail, least, low) {
  const start = out.length;
  heapOf(c.w, c.h, seed).forEach(([x, y, rx, r, tier], k) => {           // the bumps of the crest and the base row stand behind the big lobes
    out.push(x, y, (tier !== 1 ? -r * 0.5 : (hash2(k * 10, 77, seed) - 0.5) * c.h * 0.2) + (c.z ?? 0), r, rx / r, -1, 0, id);
  });
  sprout(out, start, seed, detail, least, low);
  // puffs stand out past the lobes: bring the crest back to the height asked for, then put the heap in its place
  let crest = 0;
  for (let q = start; q < out.length; q += PUFF) crest = Math.min(crest, out[q + 1] - out[q + 3]);
  const f = -crest > c.h ? c.h / -crest : 1;
  for (let q = start; q < out.length; q += PUFF) { out[q] = c.x + out[q] * f; out[q + 1] = c.y + out[q + 1] * f; out[q + 2] *= f; out[q + 3] *= f; }
}

/** Heaps along one row of the bank: widths no neighbour repeats, gaps that add up to what `cover` leaves, closed at w.
 * @param {number} w @param {number} base @param {number} high @param {number} cover @param {ArrayLike<number>} size @param {number} seed
 * @returns {Heap[]} */
function along(w, base, high, cover, size, seed) {
  const mean = size[0] + 0.38 * (size[1] - size[0]), n = Math.max(1, Math.round((cover * w) / mean)), /** @type {number[][]} */ at = [];
  let sum = 0, gaps = 0;
  for (let i = 0; i < n; i++) {
    // (few large ones, some of a middle size, many small; most gaps narrow, some wide)
    const u = (i * 0.618 + hash2(i, 1, seed) * 0.5 + hash2(9, 2, seed)) % 1, k = i === 0 || u > 0.86 ? 0.8 + 0.2 * hash2(i, 5, seed) : u > 0.5 ? 0.38 + 0.2 * hash2(i, 5, seed) : 0.24 * hash2(i, 5, seed), cw = size[0] + (size[1] - size[0]) * k, gap = 0.15 + 1.7 * hash2(i, 3, seed) ** 2;
    at.push([cw, gap]); sum += cw; gaps += gap;
  }
  const fit = Math.min(1.4, (cover * w) / sum), free = (w - sum * fit) / gaps, peak = at.reduce((b, q, i) => (q[0] > at[b][0] ? i : b), 0);   // the widest rises to the top
  let x = hash2(7, 4, seed) * w;
  return at.map(([cw, gap], i) => {
    const wide = cw * fit, up = Math.round(hash2(i, 5, seed) * high * 0.06), c = { x: x + wide / 2, y: base - up, w: wide, h: 0 };
    c.h = Math.min((high - up) * (i === peak ? 1 : 0.72 + 0.26 * hash2(i, 6, seed)), wide * (i === peak ? 0.75 : 0.42 + 0.2 * hash2(i, 7, seed)));
    x += wide + gap * free;
    return c;
  });
}

/** Heaps along one row of a bank that ends: from end to end, each as wide as its place allows, none past an end.
 * @param {number} w @param {number} base @param {number} high @param {number} cover @param {ArrayLike<number>} size @param {number} seed
 * @param {number} taper share of w over which they grow to full size @returns {Heap[]} */
function ended(w, base, high, cover, size, seed, taper) {
  /** @type {Heap[]} */ const out = [];
  for (let x = 0, i = 0; x < w; i++) {
    const h = (/** @type {number} */ n) => hash2(i, n, seed), full = size[0] + (size[1] - size[0]) * ((i * 0.618 + h(1) * 0.5) % 1);
    let wide = taper > 0 ? full * 0.2 : full;
    if (taper > 0) for (let n = 0; n < 6; n++) wide = full * (0.2 + 0.8 * Math.max(0, Math.min(1, Math.min(x + wide * 0.25, w - x - wide * 0.75) / (w * taper))));
    if (x + wide > w) { if (w - x < wide * 0.6 && i) break; wide = Math.min(wide, w - x); }
    const up = Math.round(h(5) * high * 0.06);
    out.push({ x: x + wide / 2, y: base - up, w: wide, h: Math.min((high - up) * (0.8 + 0.2 * h(6)), wide * (0.44 + 0.22 * h(7))) });
    x += wide * Math.max(0.3, 1 + ((1 - cover) / cover) * (0.6 + 0.8 * h(3)));
  }
  return out;
}

/** What a bank is whose maker says nothing of it: scattered or closed, flat or with hanging bellies, by its seed. @param {number} seed */
function bySeed(seed) {
  const h = (/** @type {number} */ n) => hash2(seed * 13 + 5, 41 + n, 7), k = h(0), small = 0.5 + 1.1 * h(1), closed = k > 0.84;
  return { cover: closed ? 1.15 : 0.34 + 0.45 * k, size: [small, small + 0.5 + 1.6 * h(2)], rows: closed ? 3 : 1 + Math.floor(1.99 * h(3)), flat: closed ? 1 : 1.4 + 2.2 * h(4), wisps: 0.2 + 0.8 * h(5) ** 1.5, puff: 3.4 + 2.6 * h(6) };
}

/**
 * Lumps heaped on a row, for paintLobes (the header).
 * @param {{ places?: ReadonlyArray<ArrayLike<number> | Heap>, cover?: number, size?: number | ArrayLike<number>, rows?: number, puff?: number, detail?: number, flat?: number, wisps?: number,
 *   front?: number, soak?: ArrayLike<number>, reach?: number, dense?: number, silver?: number, ownSun?: any, wrap?: boolean, taper?: number }} [o]
 */
export const heaped = (o = {}) => ({ ...o, paint });
paint.lengths = ['puff', 'soak', 'reach'];

/** @param {any} pb a PixelBuf, whose brush's z places the bank, or a Plate @param {any} o @param {import('./shared.js').Painted} q */
function paint(pb, o, q) {
  OPTIONS(o);
  const S = q.S, seed = seedOf(q.seed, 1), ramp = q.colors, plate = pb.albedo === undefined, /** @type {Heap[] | null} */ own = o.places ? Array.from(o.places, (/** @type {any} */ p) => (p.w === undefined ? { x: p[0], y: p[1], w: p[2], h: p[3], z: p[4] ?? 0 } : p)) : null;
  if (SHAPED.every((k) => o[k] === undefined)) { const R = bySeed(seed); o = { ...R, ...o, puff: Math.max(2, S.len(R.puff)) }; }
  if (!q.box && !own) throw new Error('paintLobes: heaped() needs a box [x, y, w, h] for its bank, or places');
  const flat = Math.max(1, o.flat ?? 3), box = q.box ?? spanOf(/** @type {Heap[]} */ (own), flat), from = box[1], to = box[1] + box[3], high = Math.max(4, to - from);
  const open = o.wrap === undefined ? own !== null : !o.wrap, from0 = Math.round(box[0]), X0 = open ? from0 : Math.max(0, from0);
  const wide = Math.round(box[2] ?? pb.w - X0), X1 = X0 + (open ? wide : Math.min(pb.w - X0, wide));
  const Y0 = Math.max(0, Math.floor(from)), Y1 = Math.min(pb.h, Math.ceil(to)), H = Y1 - Y0;
  if (!(H > 3 && X1 - X0 > 3 && X1 > 0 && X0 < pb.w)) throw new RangeError(`paintLobes: rows ${from} … ${to} and columns ${X0} … ${X1} hold no bank on a ${pb.w} × ${pb.h} layer`);
  const nRows = own ? 1 : clamp(Math.round(o.rows ?? 2), 1, 4);
  // 255 is sky: unlit. In the play band the shade byte would block light: there the shade is in the colour and the normals
  const zb = plate ? 0 : Math.min(pb.zb, 255 - nRows), play = !plate && zb / 255 <= (q.depth ?? DEPTH).behind;

  const face = o.ownSun?.face ?? q.sun?.face, front = clamp(o.front ?? (typeof face === 'number' ? 0.7 * face : 0.35), -0.9, 0.9);
  const step = S.px(2), across = Math.sqrt(1 - front * front) * step, near = front * step, soft = S.len(3);
  const reach = o.reach ?? S.px(70);
  // The field the bank is worked out in, column 0 at the layer's column L0. A bank that tiles goes round in it. An open
  // one has room at both ends: what stands past them still shades it, and no ray comes round
  const room = S.px(40), ends = own ? own.map((c) => [c.x - X0 - c.w * 0.62, c.x - X0 + c.w * 0.62]) : [];
  const F0 = open ? Math.floor(Math.min(0, ...ends.map((e) => e[0]))) - room : 0, L0 = X0 + F0;
  const W = open ? Math.ceil(Math.max(X1 - X0, ...ends.map((e) => e[1]))) + room + Math.ceil(reach) - F0 : X1 - X0;
  // Where a bank goes on round its wrap both sides of the seam need one light: over `turn` px toward it the way to a sun with a
  // place becomes the way of its `dir` (0: nothing crosses the wrap)
  let turn = 0;
  /** the way toward a sun: `v`, or, with env.sun.at (the layer's px), another from every px: `aim(x, y)` sets `v`. (An array of
   *  two numbers is a direction, and has a method `at`) @param {any} sun */
  const course = (sun) => {
    const v = toward(sun, [-0.35, -0.94]), [fx, fy] = v, at = sun && !(sun.length >= 2) ? sun.at : null, ax = at ? at.x ?? at[0] : 0, ay = at ? at.y ?? at[1] : 0;
    return { v, aim: at ? (/** @type {number} */ x, /** @type {number} */ y) => {
      const dx = ax - L0 - x - 0.5, dy = ay - Y0 - y - 0.5, l = Math.max(1, Math.hypot(dx, dy)), u = Math.min(x + 0.5, W - x - 0.5) / turn;
      v[0] = dx / l; v[1] = dy / l;
      if (!(u < 1)) return;
      const f = u * u * (3 - 2 * u), vx = v[0] * f + fx * (1 - f), vy = v[1] * f + fy * (1 - f), m = Math.hypot(vx, vy) || 1;
      v[0] = vx / m; v[1] = vy / m;
    } : null };
  };
  const scene = course(q.sun), lamp = o.ownSun ? course(o.ownSun) : scene, L = lamp.v, K = scene.v;      // L shapes the light, K is where the key comes from
  const cover = o.cover ?? 0.6, size = o.size === undefined ? [H * 1.1, H * 2.6] : Array.from(rangeOf(o.size), (/** @type {number} */ s) => s * high), low = flat > 1.5 ? 0.55 : 1;
  const puff = Math.max(2, o.puff ?? Math.max(5, S.len(5))), least = Math.max(1.2, puff * 0.44), tower = puff * 2.8, wisps = o.wisps ?? (own ? 0 : 0.5);
  const detail = clamp(Math.round(o.detail ?? 2), 0, 3);
  const dense = ramp.length > 1 ? o.dense ?? 0.4 : 0, tilt = bandTilt(STEPS), island = Math.max(5, Math.round(12 * S.k * S.k));
  const silver = o.silver ?? 0.75, glow = silver > 0 && !plate ? materialId({ transl: silver }) : 0;
  if (glow) pb.needMat();

  const N = W * H, Z = new Float32Array(N), who = new Int32Array(N), shade = new Uint8Array(N), key = new Uint8Array(N), tmp = new Uint8Array(N);
  const seen = new Uint8Array(N), list = new Int32Array(N), votes = new Uint16Array(FULL * 8 + 8);
  const wrap = (/** @type {number} */ x) => { const m = x % W; return m < 0 ? m + W : m; };
  /** every px takes the value most of its 3 × 3 neighbours in the mass have; a tie keeps its own @param {Uint8Array} a */
  const settle = (a) => {
    for (let pass = 0; pass < 2; pass++) {
      tmp.set(a);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (who[i] < 0) continue;
        const j0 = Math.max(0, y - 1), j1 = Math.min(H - 1, y + 1), l = x ? x - 1 : W - 1, r = x < W - 1 ? x + 1 : 0, mine = tmp[i];
        let mixed = false;
        for (let q = j0 * W; q <= j1 * W && !mixed; q += W) mixed = (who[q + l] >= 0 && tmp[q + l] !== mine) || (who[q + x] >= 0 && tmp[q + x] !== mine) || (who[q + r] >= 0 && tmp[q + r] !== mine);
        if (!mixed) continue;
        votes.fill(0);
        for (let q = j0 * W; q <= j1 * W; q += W) { if (who[q + l] >= 0) votes[tmp[q + l]] += 2; if (who[q + x] >= 0) votes[tmp[q + x]] += 2; if (who[q + r] >= 0) votes[tmp[q + r]] += 2; }
        votes[mine]++;
        let best = mine;
        for (let v = 0; v < votes.length; v++) if (votes[v] > votes[best]) best = v;
        a[i] = best;
      }
    }
  };
  /** islands of one value smaller than `few` px join the neighbour they touch most @param {Uint8Array} a */
  const merge = (a, few = island) => {
    seen.fill(0);
    for (let i0 = 0; i0 < N; i0++) {
      if (who[i0] < 0 || seen[i0]) continue;
      const v = a[i0];
      let n = 1;
      list[0] = i0; seen[i0] = 1; votes.fill(0);
      for (let q = 0; q < n; q++) {
        const p = list[q], x = p % W, y = (p - x) / W;
        for (let e = 0; e < 4; e++) {
          const yy = y + (e === 0 ? 1 : e === 1 ? -1 : 0), j = yy * W + wrap(x + (e === 2 ? 1 : e === 3 ? -1 : 0));
          if (yy < 0 || yy >= H || who[j] < 0) continue;
          if (a[j] !== v) votes[a[j]]++; else if (!seen[j]) { seen[j] = 1; list[n++] = j; }
        }
      }
      if (n >= few) continue;
      let best = v;
      for (let b = 0; b < votes.length; b++) if (votes[b] > (best === v ? 0 : votes[best])) best = b;
      for (let q = 0; q < n; q++) a[list[q]] = best;
    }
  };

  /** a field of the mass evened out over R px, and the share of mass round each px @param {number} R @param {Float32Array} F */
  const even = (R, F) => {
    const a = new Float32Array(N), m = new Float32Array(N), t = new Float32Array(N), sum = new Float64Array(W), all = (2 * R + 1) ** 4;
    for (let i = 0; i < N; i++) if (who[i] >= 0) { a[i] = F[i]; m[i] = 1; }
    for (const f of [a, m]) for (let pass = 0; pass < 2; pass++) {
      for (let q = 0; q < N; q += W) {
        let n = 0;
        for (let x = -R; x <= R; x++) n += f[q + wrap(x)];
        for (let x = 0, on = wrap(R + 1), off = wrap(-R); x < W; x++) { t[q + x] = n; n += f[q + on] - f[q + off]; if (++on === W) on = 0; if (++off === W) off = 0; }
      }
      sum.fill(0);
      for (let q = 0; q < Math.min(N, (R + 1) * W); q += W) for (let x = 0; x < W; x++) sum[x] += t[q + x];
      for (let q = 0; q < N; q += W) {
        const on = q + (R + 1) * W, off = q - R * W;
        for (let x = 0; x < W; x++) f[q + x] = sum[x];
        if (on < N) for (let x = 0; x < W; x++) sum[x] += t[on + x];
        if (off >= 0) for (let x = 0; x < W; x++) sum[x] -= t[off + x];
      }
    }
    for (let i = 0; i < N; i++) if (who[i] >= 0) { a[i] /= m[i]; m[i] /= all; }
    return { a, m };
  };
  const traits = traitsOf(q), finish = traits.torn || traits.shared || traits.stands ? createSoftFinish(W, H, { edge: traits.edge, inside: traits.inside, foot: traits.foot, seed, unit: S }) : null;
  /** the light of every px, unbroken, for a mass that is cut by shares */ const lum = finish ? new Float32Array(N) : null;

  const out = { count: 0, lit: 0, half: 0, shade: 0, thin: 0 };
  let yMin = Y1, yMax = Y0;
  const was = plate ? null : { zb: pb.zb, occ: pb.occ, emis: pb.emis, nx: pb.nx, ny: pb.ny, matId: pb.matId };
  for (let row = 0; row < nRows; row++) {                                                       // the farthest first
    const back = nRows - 1 - row, s = seed + row * 7919, high = H * (1 - 0.42 * (back / Math.max(1, nRows - 1)) ** 0.8);
    const k = high / H, sag = Math.ceil((0.3 * high) / flat), base = Y1 - sag - Math.round(back * H * 0.16);
    const share = Math.min(1.6, cover * (back ? 1.15 : 1)), tall = Math.min(high, base - Y0), sized = [size[0] * k, size[1] * k];
    /** @type {Heap[]} */
    const boxes = own ? own.map((c) => ({ ...c, x: c.x - X0, h: Math.min(c.h, c.y - Y0) })) : open ? ended(X1 - X0, base, tall, share, sized, s, o.taper ?? 0.3) : along(W, base, tall, share, sized, s);
    if (open) for (const c of boxes) c.x -= F0;
    /** @type {number[]} */ const puffs = [];
    const heaps = boxes.length;
    // a heap up to nine puffs high wears two generations of puffs. A larger one gets more puffs, not larger
    // ones: its lobes are the scaffold for puffs of fixed sizes strewn over it (`sizes`: their radii, down to `tower`,
    // which carry two generations again)
    const sizes = boxes.map((c) => {
      /** @type {number[]} */ const list = [];
      if (o.detail === undefined && c.h > 9 * puff) for (let q = tower; q === tower || q < 0.24 * c.h; q *= 2.3) list.unshift(q);
      return list;
    });
    const over = boxes.map((c, i) => (sizes[i].length ? c.h - 9 * puff : 0));
    const half = boxes.map((_, i) => (o.soak ? o.soak[0] : S.len(6) + 0.03 * over[i])), full = boxes.map((_, i) => Math.max(1, o.soak ? o.soak[1] : S.len(16) + 0.1 * over[i]));
    for (let i = 0; i < heaps; i++) {
      const c = boxes[i], first = puffs.length, grow = 0.95 * sizes[i].reduce((t, q) => t + q, 0);      // what the strewn puffs will add
      if (grow) heap(puffs, { ...c, w: Math.max(c.w * 0.5, c.w - 1.7 * grow), h: c.h - grow }, i, s + i * 131, 0, least, low); else heap(puffs, c, i, s + i * 131, detail, least, low);
      if (!open || own) continue;
      let l = Infinity, r = -Infinity;                                                          // it moves in until no puff of it crosses an end
      for (let q = first; q < puffs.length; q += PUFF) { const rx = puffs[q + 3] * puffs[q + 4]; l = Math.min(l, puffs[q] - rx); r = Math.max(r, puffs[q] + rx); }
      const more = grow ? 1.6 * grow + 1.1 * puff : 1, by = Math.max(0, more - F0 - l) - Math.max(0, r + more - (X1 - X0 - F0));
      c.x += by;
      for (let q = first; q < puffs.length; q += PUFF) puffs[q] += by;
    }
    // shreds beside each heap, near its base: five puffs, the middle one the biggest, flat below
    for (let i = 0; i < heaps; i++) for (let j = 0; j < Math.round(wisps * 5); j++) {
      const c = boxes[i], h = (/** @type {number} */ n) => hash2(i, j * 9 + 60 + n, s), r = S.len(1.8 + 2.6 * h(0) ** 1.5);
      let at = c.x + (h(1) < 0.5 ? -1 : 1) * (c.w * 0.46 + r * 5 * h(2));
      if (open && !own) { const half = 2.5 * r + Math.max(1.7, 0.8 * r) + 1; at = Math.max(half - F0, Math.min(X1 - X0 - half - F0, at)); }
      const y = Math.max(Y0 + r * 2, c.y - c.h * 0.5 * h(3) ** 1.5);
      for (let e = -2; e <= 2; e++) { const q = Math.max(1.2, r * (1 - 0.27 * Math.abs(e)) * (0.75 + 0.5 * h(6 + e))); puffs.push(at + e * r * 1.25, y - q * 0.3, -r, q, 1.35, -1, 0, boxes.length); }
      boxes.push({ x: at, y, w: r * 6, h: r * 2 }); sizes.push([]); half.push(half[i]); full.push(full[i]);
    }

    // 1. the front of the form, and whose px it is
    Z.fill(0); who.fill(-1);
    /** the puffs from index `from` on @param {number} from */
    const stamp = (from) => {
      for (let q = from; q < puffs.length; q += PUFF) {
        const cx = puffs[q], cy = puffs[q + 1] - Y0, cz = puffs[q + 2], r = puffs[q + 3], rx = r * puffs[q + 4], b = boxes[puffs[q + 7]].y - Y0;
        const last = cy + r > b ? b + (cy + r - b) / flat : cy + r, deep = sizes[puffs[q + 7]].length && puffs[q + 6] === 0 ? Math.min(r, 8 * puff) : r;      // a scaffold bulges no more than a small heap
        for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(H - 1, last); y++) {
          const v = y + 0.5, dy = ((v > b ? b + (v - b) * flat : v) - cy) / r;
          if (dy * dy >= 1) continue;
          for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
            const dx = (x + 0.5 - cx) / rx, d2 = dx * dx + dy * dy;
            if (d2 >= 1) continue;
            const i = y * W + wrap(x), z = cz + deep * Math.sqrt(1 - d2);
            if (who[i] < 0 || z > Z[i]) { Z[i] = z; who[i] = q; }
          }
        }
      }
    };
    /** a puff of radius r on px (x, y) of heap i, z its middle; it and `spare` px more stay under the heap's crest line
     *  @param {number} i @param {number} x @param {number} y @param {number} r @param {number} z @param {number} spare */
    const place = (i, x, y, r, z, spare) => {
      const on = who[y * W + wrap(x)];
      puffs.push(x + 0.5, Math.max(y + Y0 + 0.5, boxes[i].y - boxes[i].h + r + spare), z, r, 1.12, on / PUFF, puffs[on + 6] + 1, i);
    };
    stamp(0);
    const most = sizes.reduce((n, list) => Math.max(n, list.length), 0);
    for (let g = most; g > 0; g--) {                                                            // the largest puffs first, on a jittered grid
      const from = puffs.length;
      for (let i = 0; i < heaps; i++) {
        const c = boxes[i], size = sizes[i][sizes[i].length - g];
        if (size === undefined) continue;
        const cell = size * 1.3, salt = s + i * 131 + g * 1009, nx = Math.ceil(c.w / 2 / cell) + 1, ny = Math.ceil(c.h / cell) + 1;
        for (let gy = 0; gy <= ny; gy++) for (let gx = -nx; gx <= nx; gx++) {
          const x = Math.floor(c.x + (gx + 0.15 + 0.7 * hash2(gx, gy, salt) + (gy & 1) / 2) * cell), y = Math.floor(c.y - Y0 - (gy + 0.1 + 0.7 * hash2(gx, gy, salt + 1)) * cell), j = y * W + wrap(x);
          if (y < 0 || y >= H || who[j] < 0 || puffs[who[j] + 7] !== i) continue;
          const r = size * (0.7 + 0.6 * hash2(gx, gy, salt + 2));
          place(i, x, y, r, Z[j] - r * 0.45 + (g === 1 ? 0.12 * (y + Y0 - c.y + c.h) : 0), puff * 1.4);     // of the last size the lower ones stand a little in front
        }
      }
      if (g === 1) sprout(puffs, from, s, 2, least, low);
      stamp(from);
    }
    if (most) {                                                                                 // and a crust of the smallest: one in every cell that an edge of a large heap crosses
      const cell = Math.max(3, Math.round(puff * 1.3)), from = puffs.length;
      for (let y0 = 0; y0 < H; y0 += cell) for (let x0 = 0; x0 < W; x0 += cell) {
        let bx = -1, by = 0, best = 2;
        for (let y = y0; y < Math.min(H, y0 + cell); y++) for (let x = x0; x < Math.min(W, x0 + cell); x++) {
          const j = y * W + x, i = who[j] < 0 ? -1 : puffs[who[j] + 7];
          if (i < 0 || !sizes[i].length || (flat > 1.5 && y + Y0 > boxes[i].y - puff)) continue;
          const l = y * W + wrap(x - 1), r = y * W + wrap(x + 1), drop = Z[j] - puff;
          if (y > 0 && who[j - W] >= 0 && Z[j - W] >= drop && who[l] >= 0 && Z[l] >= drop && who[r] >= 0 && Z[r] >= drop) continue;      // no edge
          const h = hash2(x, y, s + 77);
          if (h < best) { best = h; bx = x; by = y; }
        }
        if (bx < 0) continue;
        const r = puff * (0.45 + 0.45 * hash2(bx, by, s + 78)), j = by * W + bx;
        place(puffs[who[j] + 7], bx, by, r, Z[j] - r * 0.3, 0);
      }
      stamp(from);
    }
    turn = 0;
    for (let y = 0; y < H && !open && !turn; y++) if (who[y * W] >= 0 && who[y * W + W - 1] >= 0) turn = W * 0.3;
    // a large heap is lit as ONE mass: the light crosses a front without the bumps of its puffs (`plain`), and most of what a px
    // shows is the way the whole bank faces there (`broad`), so it has one lit side and one calm shaded side
    let plain = Z, broad = Z;
    const tallest = boxes.reduce((n, c, i) => (i < heaps ? Math.max(n, c.h) : n), 0), whole = o.detail === undefined && tallest > 9 * Math.max(5, S.len(5)), faces = whole ? new Float32Array(N) : null;
    if (whole) {
      const R = Math.max(4, Math.round(tallest * 0.16)), { a, m } = even(R, Z);
      plain = even(Math.max(1, Math.round(puff * 1.6)), Z).a; broad = a;
      for (let i = 0; i < N; i++) if (who[i] >= 0) { plain[i] += 0.3 * tallest * m[i]; a[i] += R * m[i]; }      // it stands out in the middle and falls away to its edges
    }
    // 2. px of the mass between each px and the sun
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (who[i] < 0) continue;
      if (lamp.aim) lamp.aim(x, y);
      const deep = full[puffs[who[i] + 7]];
      let t = 0, z = plain[i];
      for (let n = 1; n * step <= reach && t < deep * 1.25; n++) {
        const yy = Math.round(y + L[1] * across * n);
        if (yy < 0 || yy >= H) break;
        z += near;
        const j = yy * W + wrap(Math.round(x + L[0] * across * n)), d = who[j] < 0 ? 0 : plain[j] - Math.abs(z);
        if (d > 0) t += step * Math.min(1, d / soft);
      }
      key[i] = Math.min(255, (t * 200) / deep);                                                 // 200 = full shade
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (who[i] < 0) continue;
      let t = 0, n = 0;
      for (let j = Math.max(0, y - 1); j <= Math.min(H - 1, y + 1); j++) for (let e = -1; e <= 1; e++) { const p = j * W + wrap(x + e); if (who[p] >= 0) { t += key[p]; n++; } }
      const c = puffs[who[i] + 7], deep = full[c];
      t = (t * deep) / (n * 200);
      shade[i] = t > deep ? FULL : t > half[c] ? HALF : 0;
    }
    settle(shade);
    // 3. bands that follow the form: along the sun's axis where it reaches, from straight above where it does not
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (who[i] < 0) continue;
      const c = puffs[who[i] + 7], big = sizes[c].length > 0, b = boxes[c].y - Y0, v = y + 0.5, yy = v > b ? b + (v - b) * flat : v, dark = shade[i] === FULL;
      if (lamp.aim) lamp.aim(x, y);
      let nx = 0, ny = 0, sum = 0;
      for (let q = who[i], up = 0; q >= 0; q = puffs[q + 5] * PUFF, up++) {
        let dx = x + 0.5 - puffs[q];
        dx = (dx - W * Math.round(dx / W)) / (puffs[q + 3] * puffs[q + 4]);
        const dy = (yy + Y0 - puffs[q + 1]) / puffs[q + 3], part = big ? CLOSE[up] ?? 0 : FOLLOW[puffs[q + 6]], f = part / Math.max(1, Math.hypot(dx, dy));
        nx += dx * f; ny += dy * f; sum += part;
      }
      const gain = big ? 1.4 : 1.25;
      nx = (nx * gain) / sum; ny = (ny * gain) / sum;
      if (faces) {
        let l = y * W + (x > 1 ? x - 2 : x - 2 + W), r = y * W + (x < W - 2 ? x + 2 : x + 2 - W), u = y > 1 ? i - 2 * W : i, d = y < H - 2 ? i + 2 * W : i;
        if (who[l] < 0) l = i; if (who[r] < 0) r = i; if (who[u] < 0) u = i; if (who[d] < 0) d = i;
        const gx = (broad[l] - broad[r]) / (l === i || r === i ? 2 : 4), gy = (broad[u] - broad[d]) / (u === i || d === i ? 2 : 4);
        const m = 1.1 / Math.sqrt(1 + gx * gx + gy * gy), k = dark ? 0.7 : 0.35;
        nx = nx * (1 - k) + gx * m * k; ny = ny * (1 - k) + gy * m * k;
        faces[i] = (gx * L[0] + gy * L[1]) * m;
      }
      const part = bandShare(nx, ny, dark ? 0 : L[0], dark ? -1 : L[1], dark ? 0.4 : 0.6), band = bandOf(part, STEPS);
      if (lum) lum[i] = dark ? 0.22 * (1 - part) : shade[i] === HALF ? 0.26 + 0.24 * (1 - part) : 0.5 + 0.5 * (1 - part);
      key[i] = shade[i] * 8 + (big && !dark ? Math.min(3, band) : band);                        // creases inside a large heap stay shallow
    }
    settle(key); merge(key); merge(key);
    /** which of the colours px i has. Density is a puff's, not a px's: the darker material comes in whole puffs, in a large
     *  heap in whole towers, and there it sinks on the lit side and climbs on the shaded one @param {number} i */
    const density = (i) => {
      const q = who[i], c = boxes[puffs[q + 7]], large = sizes[puffs[q + 7]].length > 0;
      let p = puffs[q + 5] >= 0 && puffs[q + 6] > 1 ? puffs[q + 5] * PUFF : q;
      if (large) while (puffs[p + 5] >= 0 && puffs[p + 3] < tower * 0.69) p = puffs[p + 5] * PUFF;
      let up = (c.y - puffs[p + 1]) / c.h + (hash2(p, 91, s) - 0.5) * (large || faces ? 0.12 : 0.25);
      if (faces) {
        const y = Math.floor(puffs[p + 1] - Y0), j = y < 0 || y >= H ? i : y * W + wrap(Math.floor(puffs[p]));
        up += 0.4 * faces[who[j] < 0 ? i : j];
      }
      return dense > 0 && up < dense ? Math.min(ramp.length - 1, 1 + Math.floor((1 - Math.max(0, up) / dense) * (ramp.length - 1))) : 0;
    };
    const thick = (whole && dense > 0) || finish ? new Uint8Array(N) : null;
    if (thick) { for (let i = 0; i < N; i++) if (who[i] >= 0) thick[i] = density(i); if (whole && dense > 0) { settle(thick); merge(thick); merge(thick); } }
    if (finish) wear(boxes, thick);
    // 4. paint: material, normals, the key-shade byte
    if (was) { pb.zb = zb + back; pb.emis = 0; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (who[i] < 0 || (open && (L0 + x < X0 || L0 + x >= X1 || L0 + x < 0 || L0 + x >= pb.w))) continue;
      const lv = key[i] >> 3, band = key[i] & 7, t = tilt[band], deep = thick ? thick[i] : density(i);
      if (was === null) { pb.put(L0 + x, Y0 + y, ramp[toneOf(lv, band, ramp.length)]); count(lv, false, y); continue; }
      if (scene.aim) scene.aim(x, y);
      let thin = false;
      if (glow && lv < FULL) for (let j = -2; j <= 2 && !thin; j++) for (let e = -2; e <= 2 && !thin; e++) if (y + j >= 0 && y + j < H && who[(y + j) * W + wrap(x + e)] < 0) thin = true;
      const down = play && lv === FULL ? -0.88 : play && lv === HALF ? tilt[4] : lv === FULL ? 0 : t, up = !play && lv === FULL ? t : 0;
      if (!play) pb.occ = lv === FULL ? 255 : lv === HALF ? 128 : 0;
      pb.nx = Math.round(128 + 127 * (K[0] * down)); pb.ny = Math.round(128 + 127 * (up ? -up : K[1] * down));
      pb.matId = thin ? glow : 0;
      const had = pb.rejected;
      pb.put(L0 + x, Y0 + y, ramp[play && lv ? Math.max(deep, lv === FULL ? ramp.length - 1 : Math.min(1, ramp.length - 1)) : deep]);
      if (pb.rejected === had) count(lv, thin, y);                                                // (else something nearer is there)
    }
  }
  /** one px more @param {number} lv @param {boolean} thin @param {number} y */
  function count(lv, thin, y) {
    out.count++; if (thin) out.thin++;
    if (lv === FULL) out.shade++; else if (lv === HALF) out.half++; else out.lit++;
    if (Y0 + y < yMin) yMin = Y0 + y; if (Y0 + y > yMax) yMax = Y0 + y;
  }
  /** the traits, on the px of a row that is lit already @param {Heap[]} boxes @param {Uint8Array | null} thick the colour of every px */
  function wear(boxes, thick) {
    const F = /** @type {ReturnType<typeof createSoftFinish>} */ (finish), D = /** @type {Uint8Array} */ (thick), mask = Uint8Array.from(who, (v) => (v >= 0 ? 1 : 0)), at = Float32Array.from(who, (_, i) => i), light = /** @type {Float32Array} */ (lum), tone = new Int8Array(N).fill(-2);
    if (traits.torn) {
      // it is thin along its rim, and whole at the wrap: a streak that is cut there would show
      const { m } = even(Math.max(3, S.px(9)), light), rim = (/** @type {number} */ x) => (open ? 1 : clamp(Math.min(x, W - 1 - x) / S.len(40)));
      F.edge(mask, 0, [at], Float32Array.from(m, (v, i) => (who[i] < 0 ? rim(i % W) : clamp((0.97 - v) / 0.42) * rim(i % W))));
      const from = who.slice(), was = key.slice(), of = D.slice(), l = light.slice(); for (let i = 0; i < N; i++) if (mask[i]) { const j = at[i]; who[i] = from[j]; key[i] = was[j]; D[i] = of[j]; light[i] = l[j]; } else who[i] = -1;
    }
    if (traits.shared) {
      F.inside(mask, light, even(Math.max(3, Math.round(Math.max(...boxes.map((c) => c.h)) * 0.14)), light).a, tone);
      const lit = traits.inside.steps > 3 ? [3, 2, 1, 0] : traits.inside.steps > 2 ? [3, 2, 0] : [2, 0];
      for (let i = 0; i < N; i++) if (mask[i]) key[i] = tone[i] > 1 ? lit[Math.min(lit.length, tone[i] - 1) - 1] : FULL * 8 + (tone[i] ? 1 : 3);
      settle(key); merge(key, traits.inside.drawn < 0.6 ? island * 5 : island);
    }
    if (traits.stands) {
      const foot = Math.max(...boxes.map((c) => c.y)) - Y0; tone.fill(-2);
      F.foot(mask, tone, () => foot, 0);
      for (let i = 0; i < N; i++) if (tone[i] !== -2) { if (who[i] < 0) { who[i] = 0; D[i] = 0; } key[i] = tone[i] > 2 ? 0 : 3; }
    }
  }
  if (was) Object.assign(pb, was);
  const y = Math.min(yMin, yMax), h = yMax - y + 1, x0 = Math.max(0, X0);
  return { ...out, y, h, drift: (/** @type {number} */ speed) => ({ x: x0, w: Math.min(pb.w, X1) - x0, tile: /** @type {const} */ ('repeat'), rows: [{ y, h, z: [zb / 255, (zb + nRows - 1) / 255], ...(speed === undefined ? {} : { speed }) }] }) };
}

/** the rows heaps take that somebody placed: from the highest crest to the deepest belly @param {Heap[]} own @param {number} flat @returns {[number, number, undefined, number]} */
function spanOf(own, flat) {
  const top = Math.min(...own.map((c) => c.y - c.h)) - 2, foot = Math.max(...own.map((c) => c.y + Math.ceil((0.3 * c.h) / flat) + 1));
  return [0, top, undefined, foot - top];
}

/** Which of n tones, lit → shaded, a px has on a Plate, where no light will come @param {number} lv @param {number} band @param {number} n */
const toneOf = (lv, band, n) => (lv === FULL ? n - 1 : lv === HALF ? Math.max(0, n - 2) : n > 3 ? Math.min(n - 2, (band + 1) >> 1) : band > 1 ? Math.min(1, n - 1) : 0);
