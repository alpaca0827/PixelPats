// @ts-check
// lobes/roll — a way of lobes.js: IT TURNS OVER AND OVER, a mass as large as a house: a wall of dust that comes on, an avalanche from the side, the smoke
// of a great fire, a pyroclastic flow, foam that boils in a lock. Lobes come up at its foot, climb its face, turn over its crest and go down behind;
// every lobe wears puffs, the puffs smaller ones, and all of them turn with it. After a round each lobe stands where the next one stood: it closes to the px.
//
//   const wall = life.add(createLobes({ moves: roll({ layer: baked.layers.find((l) => l.name === 'bg1'), strings: oncoming({ from: 0, to: 640, foot: 250, top: (x) => 60 + 0.1 * x }) }),
//     row: DUST, colors: [0xd9a878, 0xb98058, 0x8a5a48], sun: env.sun, z: Z.BG1 }));                // life.lights(r) sends the px that changed
//   // palette: lobeTones({ row: DUST, colors, sun: env.sun, z: Z.BG1 }, lightModel(env, { layers }), { layer: 'bg1' })
//
// roll({ ... })
//   layer      the baked layer it paints on, required. One with nothing on it yet is left out of a bake: give it keep: true there · name   where the layer has none
//   strings    WHERE IT GOES, required: paths lobes travel along one behind the other
//     oncoming({ from, to, foot, top, size, lean, deep, seed })   seen from the front, it comes at the viewer. foot, top, size: a number or
//                (x) => row / row / px radius of a lobe
//     passing({ nose, tail, foot, top, back, size, deep, seed })  seen from the side: nose and tail are columns (which is left of which is the way
//                it goes), top the row over the nose, back the row where it ends
//     rising({ x, foot, top, wide: [foot, top], lean, size, seed })   a column that rises from a place and spreads; lean: px sideways at its top
//     or your own [{ path: [[x, y, z, r, turn], …], face, n, seed, stands }]: column, row, px nearer the viewer, radius, and which way the outside of the
//                lobe looks there in degrees (0 along `face`, 90 up, 180 back) · face: 0 toward the viewer, 90 to the right, −90 to the left · n: lobes on
//                it · stands: it reaches the ground, no light under it
//   ground     row of the ground, or (x) => row: its foot runs along it (the lowest foot of the strings)
//   every 8    seconds of a round · turns 2   places a lobe moves on in one: as many kinds of lobe follow each other on a string · hz 8   pictures a second
//   puffs 12   on a lobe · small 8   smaller ones on each · crease 1   how deep the shade is between lobes · fold .1   and in the pleats that run from the foot
//              to the crest · silver 0   light through its lit rim (behind the play plane; 0 … 1)
//   box        [x, y, w, h] on the layer (all the strings reach)
// Of what every way takes: colors  what it is made of, thin → dense (1 to 3; dark ones hold less light). The sun makes the light on it · sun  required ·
//   push  [px/s, px/s]: which way its edge is torn and its foot runs ([44, −10]; blow it back over an avalanche) · z  its depth on that layer (the layer's own)
//
// RESULT: a flipbook (live/flipbook.js: update, sync, time, prepare, remove, n, kept): each picture is painted over the ticks before it is due, kept, and
// shown again in every later round. 5 to 25 ms a picture, by its size.
// LIGHT. On a background layer it is lit like heaped() (lobes/heaped.js): normals in whole bands, its own shadow in the key-shade byte. Give the env
// sun { face: .5, wrap: 1, farShadow: .15 }, ambient { form: .6 }, litClamp: 1 and fog { form: .6 }. In the play band shade is in the normals and the colours.
// LIMITS. The sun is baked into the shadows; one camera angle. It does not move from its place: a front that comes nearer is a longer path, or
// a layer that slides (parallax). Things in it: draw them behind, or give strings that go round them.

import { takes } from '../core/options.js';
import { makeRng, valueNoise } from '../core/rng.js';
import { scaleOf } from '../core/scale.js';
import { PLAY_Z_MAX } from '../gfx/depth.js';
import { materialId } from '../gfx/material.js';
import { createFlipbook } from '../live/flipbook.js';
import { createSoftFinish, evenOut, settleTones } from '../paint/soft-traits.js';
import { TAU, clamp, noUse, tonesOf, traitsOf } from './shared.js';

const OPTIONS = takes('roll', 'layer name strings ground every turns hz puffs small crease fold silver box');
const ONCOMING = takes('oncoming', 'from to foot top size lean deep seed unit'), PASSING = takes('passing', 'nose tail foot top back size deep seed'), RISING = takes('rising', 'x foot top wide lean size seed');
/** @typedef {{ path: ReadonlyArray<ArrayLike<number>>, face?: number, n?: number, seed?: number, stands?: boolean }} Str   one of `strings` */

const RAD = Math.PI / 180, GOLDEN = 2.39996, LOOKS = 48, Q = 6;
const smooth = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const at = (/** @type {any} */ v, /** @type {number} */ x) => (typeof v === 'function' ? v(x) : v);

// ---- strings ---------------------------------------------------------------------------------------------------------------------------------

/**
 * A front that comes at the viewer: out of the foot, up the face, over the top, away behind; one string beside the other.
 * @param {{ from: number, to: number, foot: any, top: any, size?: any, lean?: number, deep?: number, seed?: number, unit?: any }} o
 *   size: px radius of its large lobes (a quarter of its height) · lean .35: how far the crest hangs over the foot · deep .36: half its depth / height
 * @returns {Str[]}
 */
export function oncoming(o) {
  ONCOMING(o);
  const S = scaleOf(o.unit), rng = makeRng(o.seed ?? 1), lean = o.lean ?? 0.35, deep = o.deep ?? 0.36, size = o.size ?? ((/** @type {number} */ x) => (at(o.foot, x) - at(o.top, x)) * 0.25), out = [];
  // three ranks: the great lobes, smaller ones between them, and here and there a small one before them
  for (const [k, gap, front, chance] of [[1.25, 1.12, 0, 1], [0.7, 2.1, 0.25, 0.75], [0.4, 3.4, 0.5, 0.6]]) for (let x = o.from - at(size, o.from) * (0.4 + rng()); x < o.to + at(size, o.to);) {
    const R = Math.max(3, at(size, x)) * k, foot = at(o.foot, x), tall = foot - at(o.top, x), r = R * (0.72 + rng() * 0.62), reach = 0.84 + 0.2 * rng() - (k < 0.5 ? 0.3 * rng() : 0);
    if (rng() < chance && tall > 2) {
      const high = Math.max(r, tall * reach), sway = (rng() - 0.5) * R * (k > 1 ? 1.2 : 2.6), turn = rng() * TAU, path = [];
      for (let i = 0; i <= 10; i++) {
        const f = i / 10, a = (-100 + 224 * f) * RAD, up = 0.5 + 0.5 * Math.sin(a);
        path.push([x + sway * Math.sin(f * 3 + turn), foot - up * (high - r * 0.9), Math.cos(a) * deep * high + lean * up * high * 0.5 + front * tall * 0.3, r * (0.35 + 0.65 * smooth(0, 0.42, f)) * (1 - 0.35 * smooth(0.86, 1, f)), a / RAD]);
      }
      out.push({ path, stands: true, face: (rng() - 0.5) * 40, n: Math.max(3, Math.round((high * 2.2) / (r * (k > 1 ? 1.75 : 2.9)))), seed: Math.floor(rng() * 1e6) });
    }
    x += R * gap * (0.6 + rng() * 0.8);
  }
  return out.length ? out : [{ path: [[S.len(0), 0, 0, 1, 0]], n: 1 }];
}

/**
 * A mass seen from the side that runs along the ground: lobes rise at the foot of its nose, turn over it and are left behind along its back.
 * @param {{ nose: number, tail: number, foot: any, top: number, back?: number, size?: number, deep?: number, seed?: number }} o
 *   back: the row of its back where it ends (over the foot by a third of its height) · size: px radius of a lobe at the nose (a third of its height)
 * @returns {Str[]}
 */
export function passing(o) {
  PASSING(o);
  const rng = makeRng(o.seed ?? 1), dir = o.nose > o.tail ? 1 : -1, foot = at(o.foot, o.nose), tall = foot - o.top, long = Math.abs(o.nose - o.tail), size = o.size ?? tall / 3, back = o.back ?? at(o.foot, o.tail) - tall * 0.34, deep = o.deep ?? 0.5, out = [];
  // sheets from the crest line, in the picture's plane, down to the side of it that looks at the viewer
  const sheets = 6;
  for (let k = 0; k < sheets; k++) for (let twin = 0; twin < (k ? 2 : 1); twin++) {
    const share = 1 - (k / sheets) * 0.86 - twin * 0.09, z = (1 - share) * deep * tall + (rng() - 0.5) * size * 0.5, r = size * (0.6 + rng() * 0.6) * (0.62 + 0.38 * share), path = [], start = rng() * 0.12 * long;
    // up round the nose: half a turn from under it to its top …
    const ay = Math.max(r, (tall * share) / 2), ax = Math.min(ay * 1.05, long * 0.3), cx = o.nose - dir * (ax + start * 0.4 + (1 - share) * tall * 0.42), cy = foot - ay;
    for (let i = 0; i <= 5; i++) { const a = (-78 + 168 * (i / 5)) * RAD; path.push([cx + dir * ax * Math.cos(a), cy - (ay - r * 0.55) * Math.sin(a), z, r * (0.4 + 0.6 * smooth(0, 0.6, i / 5)), a / RAD]); }
    // … and back along the crest, ever lower
    const y0 = cy - ay + r * 0.55, run = Math.abs(cx - o.tail);
    for (let i = 1; i <= 8; i++) { const f = i / 8, g = at(o.foot, cx - dir * run * f), y = g + (y0 - foot) * (1 - f) + (back - g) * share * f; path.push([cx - dir * run * f, y + Math.sin(f * 9 + k * 2) * r * 0.22, z, r * (1 - 0.5 * f * f), 90 + 46 * f]); }
    out.push({ path, stands: true, face: dir * (90 - 62 * (1 - share)), n: Math.max(4, Math.round((run + ay * 3) / (r * 1.15))), seed: Math.floor(rng() * 1e6) });
  }
  return out;
}

/**
 * A column that rises from a place and spreads; its lobes roll outward as they climb.
 * @param {{ x: number, foot: number, top: number, wide?: ArrayLike<number>, lean?: number, size?: number, seed?: number }} o
 *   wide [px at its foot, px at its top] (a quarter and all of its height) · size: px radius of a lobe near the top (an eighth of the width there)
 * @returns {Str[]}
 */
export function rising(o) {
  RISING(o);
  const rng = makeRng(o.seed ?? 1), tall = o.foot - o.top, wide = o.wide ?? [tall * 0.22, tall * 0.8], size = o.size ?? wide[1] * 0.13, lean = o.lean ?? 0, out = [], count = Math.max(7, Math.round((wide[1] / size) * 1.8));
  for (let i = 0; i < count; i++) {
    // (every third one near its middle: the column is full)
    const a = ((i + rng() * 0.7) / count) * 300 - 150, s = Math.sin(a * RAD), c = Math.cos(a * RAD), in_ = i % 3 === 1 ? 0.3 + rng() * 0.2 : 0.76 + rng() * 0.32, path = [], turn = rng() * 6;
    for (let k = 0; k <= 9; k++) {
      const f = k / 9, w = (wide[0] + (wide[1] - wide[0]) * f ** 1.25) * 0.5, r = (0.42 * wide[0] + (size - 0.42 * wide[0]) * f ** 0.8) * (0.8 + 0.3 * Math.sin(turn + f * 4));
      path.push([o.x + lean * f ** 1.5 + s * Math.max(0, w * in_ - r * 0.6) + Math.sin(turn + f * 5) * r * 0.3, o.foot - tall * f ** 0.92 + r * 0.4, c * w * in_, Math.max(1.5, r) * (1 - 0.25 * smooth(0.9, 1, f)), 46 - 92 * f]);
    }
    out.push({ path, face: a, n: Math.max(4, Math.round(tall / (size * 1.25))), seed: Math.floor(rng() * 1e6) });
  }
  return out;
}

// ---- the mass ---------------------------------------------------------------------------------------------------------------------------------

/** a path as LOOKS + 1 places evenly in time: x, y, z, r, sin and cos of its turn @param {ReadonlyArray<ArrayLike<number>>} p @param {string} who */
function wayOf(p, who) {
  if (!p || p.length < 1 || Array.from(p).some((q) => !(q.length >= 5 && Number.isFinite(q[0] + q[1] + q[2] + q[3] + q[4])))) throw new Error(`roll: ${who} needs path: [[x, y, z, r, turn], …]`);
  const out = new Float32Array((LOOKS + 1) * Q), n = p.length;
  for (let i = 0; i <= LOOKS; i++) {
    const t = (i / LOOKS) * (n - 1), k = Math.min(n - 2, Math.floor(t)), f = n > 1 ? t - k : 0, V = [0, 0, 0, 0, 0];
    for (let q = 0; q < 5; q++) { const a = p[Math.max(0, k - 1)], b = p[Math.max(0, k)], c = p[Math.min(n - 1, k + 1)], d = p[Math.min(n - 1, k + 2)]; V[q] = 0.5 * (2 * b[q] + (c[q] - a[q]) * f + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * f * f + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * f * f * f); }
    out.set([V[0], V[1], V[2], Math.max(0.5, V[3]), Math.sin(V[4] * RAD), Math.cos(V[4] * RAD)], i * Q);
  }
  return out;
}
const gcd = (/** @type {number} */ a, /** @type {number} */ b) => { while (b) [a, b] = [b, a % b]; return a; };

/**
 * It turns over and over: a way of createLobes (the header).
 * @param {{ layer: any, strings: ReadonlyArray<Str>, name?: string, ground?: number | ((x: number) => number), every?: number, turns?: number, hz?: number, puffs?: number,
 *   small?: number, crease?: number, fold?: number, silver?: number, box?: ArrayLike<number> }} o
 */
export const roll = (o) => ({ ...o, make: turn });

/** @param {any} h @param {import('./shared.js').Common} q */
function turn(h, q) {
  OPTIONS(h); noUse('roll', q, 'look wind front');
  if (!Array.isArray(h.strings) || !h.strings.length) throw new Error('roll: strings is a list of paths: oncoming(…), passing(…), rising(…) or your own');
  if (!h.layer) throw new Error('roll: layer is the baked layer it paints on. One with nothing on it yet is left out of a bake: give it keep: true among the layers there');
  const S = q.S, L = h.layer, LW = (L.w ?? L.width) | 0, LH = (L.h ?? L.height) | 0, R = { puffs: 12, small: 8, crease: 1, fold: 0.1, silver: 0, ...h }, grounded = h.strings.some((/** @type {Str} */ s) => s.stands), seed = q.seed ?? 1, turns = Math.max(1, Math.round(h.turns ?? 2));
  const traits = traitsOf(q), z = q.z ?? L.z, d = q.sun?.dir ?? q.sun ?? [0.4, 0.9], dl = Math.hypot(d[0], d[1]) || 1, KX = -d[0] / dl, KY = -d[1] / dl, LZ = 0.34, LX = KX * 0.94, LY = KY * 0.94;

  // ---- the lobes, and where they can be ---------------------------------------------------------------------------------------
  let bx0 = 1e9, bx1 = -1e9, by0 = 1e9, by1 = -1e9;
  const strings = h.strings.map((/** @type {Str} */ s, /** @type {number} */ k) => {
    const way = wayOf(s.path, `string ${k}`), rng = makeRng((s.seed ?? k * 131) + seed * 977), n = Math.max(1, Math.round((s.n ?? 4) / turns)) * turns, face = (s.face ?? 0) * RAD, looks = [];
    for (let i = 0; i <= LOOKS; i++) { const x = way[i * Q], y = way[i * Q + 1], r = way[i * Q + 3] * 1.5; bx0 = Math.min(bx0, x - r); bx1 = Math.max(bx1, x + r); by0 = Math.min(by0, y - r); by1 = Math.max(by1, y + r); }
    // lobe j ends where lobe j + turns began: as many looks as come round with that
    for (let v = 0; v < gcd(turns, n); v++) {
      const side = Math.abs(Math.sin(face)), all = 1 + 0.55 * side, kids = [], m = Math.max(4, Math.round(R.puffs * all * (0.8 + rng() * 0.5)));
      // puffs over the half of a lobe that looks outward (seen from the side: farther round, to the face it turns to the viewer): [sideways, along its way, outward, radius, a phase]; few are large
      for (let i = 0; i < m; i++) { const a = i * GOLDEN + rng() * 0.9, q = 0.03 + (all - 0.05) * ((i + 0.5) / m), e = Math.sqrt(1 - (1 - q) * (1 - q)); kids.push(Math.cos(a) * e, Math.sin(a) * e, 1 - q, 0.24 + rng() * rng() * 0.5, rng() * 100); }
      looks.push({ kids: Float32Array.from(kids), m, k: 0.62 + rng() * 0.62, late: (rng() - 0.5) * 0.5 });
    }
    return { way, n, looks, off: rng(), hx: Math.sin(face), hz: Math.cos(face) };
  });
  const rim = Math.ceil(S.len(16)), box = h.box ?? [], x0 = Math.max(0, Math.round(box[0] ?? Math.floor(bx0 - rim * 2))), y0 = Math.max(0, Math.round(box[1] ?? Math.floor(by0 - rim))), line = h.ground ?? by1;
  let low = 0; for (let x = x0; x < LW; x += 4) low = Math.max(low, at(line, x));
  const W = Math.min(LW - x0, Math.round(box[2] ?? Math.ceil(bx1 + rim * 2) - x0)), H = Math.min(LH - y0, Math.round(box[3] ?? Math.ceil(Math.min(by1, low + 1)) + 1 - y0)), N = W * H;
  if (!(W > 4 && H > 4)) throw new Error('roll: its strings lie outside the layer');

  // ---- fields of a picture --------------------------------------------------------------------------------------------------------
  const zb = new Float32Array(N), own = new Float32Array(N), who = new Uint16Array(N), soft = new Float32Array(N), tmp = new Float32Array(N), light = new Float32Array(N), calm = new Float32Array(N), mask = new Uint8Array(N), tone = new Int8Array(N), next = new Int8Array(N);
  const hw = (W + 1) >> 1, hh = (H + 1) >> 1, shade = new Float32Array(hw * hh), crest = new Float32Array(W), stands = new Uint8Array(W), sum = new Float32Array(W + 1), all = strings.reduce((/** @type {number} */ n, /** @type {any} */ s) => n + s.n, 0) + 1, LOBE = new Float32Array(all * 3), votes = new Uint32Array(16);
  const period = Math.max(0.1, h.every ?? 8), soften = createSoftFinish(W, H, { edge: traits.edge, inside: traits.inside, foot: traits.foot, wind: q.push ?? [44, -10], every: period, seed, unit: S });
  const ground = (/** @type {number} */ x) => at(line, x + x0) - y0, tones = tonesOf({ inside: traits.inside, colors: q.colors, z }), glow = R.silver > 0 && (z ?? 1) > PLAY_Z_MAX ? materialId({ transl: R.silver }) : 0;
  /** broad pleats that stand still while the lobes climb through them */ const fold = new Float32Array(N); if (R.fold > 0) for (let i = 0; i < N; i++) fold[i] = (valueNoise(((i % W) + x0) / (46 * S.k), (Math.floor(i / W) + y0) / (170 * S.k) + 5, seed) - 0.5) * R.fold;
  const least = Math.max(1.6, S.len(2)), r1 = Math.max(2, Math.round(S.len(7))), bump = 9 * S.k;
  /** px the shade is evened out over: a good part of a lobe */ const broad = Math.round(clamp((0.36 * strings.reduce((/** @type {number} */ n, /** @type {any} */ s) => n + s.way[(LOOKS >> 1) * Q + 3], 0)) / strings.length, r1, r1 * 3));

  /** one ball into the depth buffer; where it is nearest it leaves its light: of its own form, its lobe's and its puff's
   * @param {number} cx @param {number} cy @param {number} cz @param {number} r @param {number} px @param {number} py @param {number} pr @param {number} gx @param {number} gy @param {number} gr @param {number} a0 @param {number} a1 @param {number} a2 @param {number} id */
  const ball = (cx, cy, cz, r, px, py, pr, gx, gy, gr, a0, a1, a2, id) => {
    const xa = Math.max(0, Math.ceil(cx - r)), xb = Math.min(W - 1, Math.floor(cx + r)), ya = Math.max(0, Math.ceil(cy - r)), yb = Math.min(H - 1, Math.floor(cy + r)), rr = r * r;
    const k0 = a0 / r, k1 = a1 / pr, k2 = a2 / gr, l = k0 + k1 + k2, lx = l * LX, ly = l * LY, l0 = -(k0 * (cx * LX + cy * LY) + k1 * (px * LX + py * LY) + k2 * (gx * LX + gy * LY)), n0 = LZ * k0, n1 = LZ * a1, n2 = LZ * a2, i1 = 1 / (pr * pr), i2 = 1 / (gr * gr);
    for (let y = ya; y <= yb; y++) {
      const dy = y - cy, a = rr - dy * dy;
      for (let x = xa, i = y * W + xa; x <= xb; x++, i++) {
        const dx = x - cx, q = a - dx * dx; if (q <= 0) continue;
        const f = Math.sqrt(q), z = cz + f; if (z <= zb[i]) continue;
        zb[i] = z; who[i] = id;
        let v = lx * x + ly * y + l0 + n0 * f;
        if (n1 > 0) { const e = 1 - ((x - px) * (x - px) + (y - py) * (y - py)) * i1; if (e > 0) v += n1 * Math.sqrt(e); }
        if (n2 > 0) { const e = 1 - ((x - gx) * (x - gx) + (y - gy) * (y - gy)) * i2; if (e > 0) v += n2 * Math.sqrt(e); }
        own[i] = v;
      }
    }
  };
  /** lobe j of a string, u through the round, with all it wears @param {typeof strings[0]} s @param {number} j @param {number} u @param {number} id */
  const lobe = (s, j, u, id) => {
    const look = s.looks[j % s.looks.length], f = ((j + s.off + look.late + u * turns) / s.n + 1) % 1, t = f * LOOKS, k = Math.min(LOOKS - 1, t | 0), g = t - k, a = k * Q, w = s.way, v = (/** @type {number} */ q) => w[a + q] + (w[a + Q + q] - w[a + q]) * g;
    const r = v(3) * look.k, x = v(0) - x0, y = v(1) - y0, z = v(2); let sn = v(4), cs = v(5); const l = Math.hypot(sn, cs) || 1; sn /= l; cs /= l;
    if (x + r * 1.5 < 0 || x - r * 1.5 > W || y + r * 1.5 < 0 || y - r * 1.5 > H || r < 1) return;
    LOBE[id * 3] = x; LOBE[id * 3 + 1] = y; LOBE[id * 3 + 2] = r;
    ball(x, y, z, r, x, y, r, x, y, r, 1, 0, 0, id);
    // the lobe's own frame: O outward, B the way it turns, C sideways
    const { hx, hz } = s, Ox = hx * cs, Oy = -sn, Oz = hz * cs, Bx = -hx * sn, By = -cs, Bz = -hz * sn, Cx = hz, Cz = -hx, K = look.kids;
    for (let i = 0; i < look.m; i++) {
      const q = i * 5, c = K[q], b = K[q + 1], e = K[q + 2], life = (f * 2 + K[q + 4]) % 1, pr = r * K[q + 3] * (0.72 + 0.28 * smooth(0, 0.4, life) * (1 - smooth(0.8, 1, life)));
      if (pr < least) continue;
      const m = r - pr * 0.5, nx = c * Cx + b * Bx + e * Ox, ny = b * By + e * Oy, nz = c * Cz + b * Bz + e * Oz, kx = x + nx * m, ky = y + ny * m, kz = z + nz * m;
      ball(kx, ky, kz, pr, x, y, r, x, y, r, 0.4, 0.6, 0, id);
      if (pr < least * 2.4) continue;
      for (let h = 0; h < R.small; h++) {
        const an = h * GOLDEN + K[q + 4], up = 0.12 + 0.88 * ((h + 0.5) / R.small), st = Math.sqrt(1 - (1 - up) * (1 - up)), sr = pr * (0.26 + 0.24 * (((h * 7 + i * 3) % 5) / 4)); if (sr < least * 0.8) continue;
        const ga = Math.cos(an) * st, gb = Math.sin(an) * st, gd = 1 - up, ox = nx * gd + ga * Cx + gb * Bx, oy = ny * gd + gb * By, oz = nz * gd + ga * Cz + gb * Bz, n = (pr - sr * 0.45) / Math.sqrt(ox * ox + oy * oy + oz * oz + 1e-6);
        ball(kx + ox * n, ky + oy * n, kz + oz * n, sr, kx, ky, pr, x, y, r, 0.18, 0.32, 0.5, id);
      }
    }
  };
  const even = (/** @type {Float32Array} */ F, /** @type {Float32Array} */ out, /** @type {number} */ r) => evenOut(F, out, mask, W, H, r, tmp), settle = () => settleTones(tone, next, W, H, tones.length, votes);
  const seen = new Uint8Array(N), list = new Int32Array(N), few = Math.max(6, Math.round(14 * S.k * S.k)), lone = soften.rows.inside.drawn < 0.6 ? 6 : 1;      // (where the shade is to be calm no small light stands in it, and no dark spot)
  /** islands of a few px join what they lie in */
  const merge = () => {
    seen.fill(0);
    for (let s = 0; s < N; s++) {
      if (seen[s]) continue; const t = tone[s]; let n = 1; list[0] = s; seen[s] = 1; votes.fill(0); let air = 0;
      for (let q = 0; q < n; q++) { const p = list[q], x = p % W; for (let e = 0; e < 4; e++) { const j = e === 0 ? p - W : e === 1 ? p + W : e === 2 ? (x > 0 ? p - 1 : -1) : x < W - 1 ? p + 1 : -1; if (j < 0 || j >= N) continue; if (tone[j] !== t) { if (tone[j] < 0) air++; else votes[tone[j]]++; } else if (!seen[j]) { seen[j] = 1; list[n++] = j; } } }
      if (n >= (t < 0 ? few * 6 : air > 0 ? few : t > 1 ? few * lone : lone > 1 ? few * lone * 4 : few)) continue;
      let best = -1, most = t < 0 ? 0 : air; for (let v = 0; v < tones.length; v++) if (votes[v] > most) { most = votes[v]; best = v; }
      if (best < 0 && (t < 0 || air === 0)) continue;      // (what lay round it has just taken its tone)
      for (let q = 0; q < n; q++) { tone[list[q]] = best; mask[list[q]] = best < 0 ? 0 : 1; }
    }
  };

  /** one picture, in some twenty slices @param {import('../gfx/pixelbuf.js').PixelBuf} pb @param {number} u */
  function* paint(pb, u) {
    zb.fill(-1e6); own.fill(0);
    let id = 1, work = 0;
    for (const s of strings) for (let j = 0; j < s.n; j++) { const r = s.way[(LOOKS >> 1) * Q + 3]; lobe(s, j, u, id++); work += r * r; if (work > 9000) { work = 0; yield; } }
    let top = H; crest.fill(H);
    for (let y = 0; y < H; y++) for (let x = 0, i = y * W; x < W; x++, i++) { const on = zb[i] > -1e5 && y <= ground(x) ? 1 : 0; mask[i] = on; if (on && y < crest[x]) { crest[x] = y; if (y < top) top = y; } }
    if (top >= H) return;
    // What stands on the ground has no holes: between its lobes, under the lowest where they come near it, and wherever it stands on both sides
    if (grounded) {
      const wide = Math.round(S.len(40)); let left = -1e6;
      for (let x = 0; x < W; x++) { const g = Math.min(H - 1, Math.floor(ground(x))); let y = g; while (y >= 0 && !mask[y * W + x]) y--; stands[x] = y >= 0 && g - y <= 0.14 * (g - crest[x]) ? 1 : 0; }
      for (let x = 0; x < W; x++) {
        if (stands[x] === 1) left = x; else { if (crest[x] >= H || x - left > wide) continue; let e = x + 1; while (e < W && e - x <= wide && stands[e] !== 1) e++; if (e >= W || e - x > wide) continue; }
        const g = Math.min(H - 1, Math.floor(ground(x))); for (let i = crest[x] * W + x, from = i; i <= g * W + x; i += W) if (mask[i]) from = i; else { mask[i] = 1; zb[i] = zb[from] - bump; own[i] = -0.4; who[i] = who[from]; }
      }
    }
    // the crest over every column, evened out: how high a px lies in the mass
    for (let pass = 0; pass < 2; pass++) { const r = r1 * 4; sum[0] = 0; for (let x = 0; x < W; x++) sum[x + 1] = sum[x] + crest[x]; for (let x = 0; x < W; x++) { const a = Math.max(0, x - r), b = Math.min(W, x + r + 1); crest[x] = (sum[b] - sum[a]) / (b - a); } }
    yield; even(zb, soft, r1); yield;
    // what stands between a place and the sun, on the evened form, every other px
    for (let q = 0; q < hh; q++) {
      for (let p = 0; p < hw; p++) {
        const x = Math.min(W - 1, p * 2), y = Math.min(H - 1, q * 2), i = y * W + x; let hit = 0;
        if (mask[i]) for (let s = 4 * S.k; s < 90 * S.k && hit < 1; s *= 1.35) { const X = Math.round(x + LX * s), Y = Math.round(y + LY * s); if (X < 0 || X >= W || Y < 0 || Y >= H) break; const j = Y * W + X; if (mask[j]) { const over = soft[j] - soft[i] - s * 0.4; if (over > 0) hit = Math.max(hit, clamp(over / bump)); } }
        shade[q * hw + p] = hit;
      }
      if (q === hh >> 1) yield;
    }
    yield;
    for (let y = 0; y < H; y++) {
      for (let x = 0, i = y * W; x < W; x++, i++) {
        if (!mask[i]) continue;
        const b = who[i] * 3, r = LOBE[b + 2]; let dx = (x - LOBE[b]) / r, dy = (y - LOBE[b + 1]) / r; const l2 = dx * dx + dy * dy; if (l2 > 1) { const m = 1 / Math.sqrt(l2); dx *= m; dy *= m; }
        const form = dx * LX + dy * LY + LZ * Math.sqrt(Math.max(0, 1 - l2)), g = ground(x), up = clamp((g - y) / Math.max(12, g - crest[x])), hit = shade[(y >> 1) * hw + (x >> 1)], crease = clamp((soft[i] - zb[i]) / bump);
        light[i] = 0.27 + 0.6 * own[i] - 0.22 * R.crease * crease + 0.24 * (up - 0.5) + fold[i] - 0.3 * hit;
        calm[i] = 0.3 + 0.32 * form + 0.55 * (up - 0.5) + fold[i] * 1.2 - 0.34 * hit - 0.08 * R.crease * crease;
      }
      if (y === H >> 1) yield;
    }
    yield; even(calm, soft, broad); yield; even(soft, calm, broad);
    yield; yield* soften.edgeParts(mask, u, [light, calm]);
    for (let x = 0; x < W; x++) for (let y = Math.max(0, Math.floor(ground(x)) + 1); y < H; y++) mask[y * W + x] = 0;      // (nothing is torn into the ground)
    yield; soften.inside(mask, light, calm, tone); yield; settle(); yield; settle(); yield; merge();
    yield; soften.foot(mask, tone, ground, u);
    // px: what it is made of, the way it looks, its own shadow
    pb.brush({ z: z ?? 0.5, emis: 0 }); const zbyte = pb.zb;
    for (let y = 0; y < H; y++) {
      for (let x = 0, i = y * W; x < W; x++, i++) {
        const t = tone[i]; if (t < 0) continue;
        const T = tones[t]; let thin = 0;
        if (glow !== 0 && t > 1) for (let e = 1; e <= 2 && thin === 0; e++) if ((y >= e && tone[i - e * W] < 0) || (x >= e && tone[i - e] < 0) || (x + e < W && tone[i + e] < 0)) thin = glow;
        pb.zb = zbyte; pb.occ = T.occ; pb.matId = thin; pb.nx = Math.round(128 + 127 * KX * T.along); pb.ny = Math.round(128 + 127 * (KY * T.along - T.up)); pb.put(x, y, T.hex);
      }
      if (y === H >> 1) yield;
    }
  }
  const kit = createFlipbook({ layer: L, name: h.name, x: x0, y: y0, w: W, h: H, every: period, hz: h.hz, paint, plane: q.plane, kind: 'roll' });
  return Object.assign(kit, { tones });
}
