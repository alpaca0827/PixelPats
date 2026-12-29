// @ts-check
// anim/swim — the insides of two ways of createBody (../body.js): a long body that bends along a line (body/bending.js) and a bell that beats
// (body/beating.js). Both are put together px by px. Every px carries the true normal of a round body, so the key, the lamps and the bounce model it and no
// joint shows. Paint no light into the ramps: give 6 or 7 steps, dark to light.
//
// A ROW FOR bending(). u runs 0 head to 1 tail, b runs round the body: 0 back, 0.5 flank, 1 belly. "Points" are [[x, y], ...] with x rising: a smooth line
// runs through them. What a row leaves out is a plain tube's, without fins, eyes or mouth
//   girth    width at its widest / length (0.1) · profile [[u, half width toward the back, toward the belly], ...] in halves of the width
//   colors   coat, dark -> light · pale: the belly (two steps up the coat) · fin (the coat) · fade: what it goes into as pose.bright falls (coat[0])
//   base     middle step of the coat (1 of 4 colours, 2 of 6, 3 of more)
//   backAt, bellyAt   b where the darker back ends (0.3) and the belly begins (0.66), or points [u, b]
//   mouth    { line: points [u, b] }: the jaw line from the tip of the nose, an arch or a grin; or straight { len, b, drop }
//   pleats   [u0, u1, n = 8]: folds between the belly line and the keel, dark with a light lip (none)
//   pattern  (u, b) => steps to add: stripes, a saddle, a mask. Asked once, when it is made
//   wave     { amp: share of the length (0 = stiff), k: waves along the body, hz, head: share of amp at the head, pow }
//   fins     a list; h (0.5), len (1), half (0.2), spread (1) in widths · shape: a name, or an outline of your own as points or (q) => 0..1 · rays: how
//            many lines (by size; 0 none). A fast body drops them: they would flicker
//            { kind: 'dorsal' | 'anal', u, to, h, shape: 'ribbon' | 'crest' | 'sail', spiny: 0..1 }   along the back or the belly; q along the fin: plates,
//              spikes, a tower
//            { kind: 'pectoral', u, b, len, half, angle, flap, shape: 'paddle' | 'blade' }   a pair: flippers, legs, oars
//            { kind: 'tail', shape: 'fork' | 'fan' | 'leaf' | 'fluke', len, spread, sweep, notch, droop: radians toward the belly, lobe: the shape of each
//              half of a fork or fluke }   of these two, q from root to tip, the value half the breadth; thick 0..1: how round they are, to be lit like a limb
//   eyes     { u, b, size (widths) or px, color, pupil, glint, emis } or null · gill u or 0
//   spots    { every, b, from, to, px, color, emis }: a row of lights along the flank, or null. A glow lights nothing (emisGI 0): add a lamp
//   roll     where the back points. 'up': up, and toward the camera while it climbs, dives or turns round, so it never swims belly up · 'left' | 'right' of
//            its travel: coils seen flat · 'camera': seen from above
//   turned   0..1 how far a body seen from the side is turned to the viewer (0): the far flipper shows ahead of the near one, the near fluke hangs, the far
//            one trails, and the stroke bends both
//
// A ROW FOR beating() stands with rigBeating below: ref.mjs api anim/swim rigBeating.
//
// LIMITS   Curves tighter than about 0.7 widths fold the inner side. A body under 5 px wide has no dark back, one under 3 px no belly. One batch instance per
// shaded px: about 1,700 for one of 160 px (0.1 ms), 10,000 for one of 460 px (0.9 ms). Deterministic; a tick and a draw leave under 0.4 KB of garbage.

import { createChain, chainReset, chainFollow, chainVerletStep } from './chain.js';
import { actorBox } from './sheet.js';
import { createWaveStrands, waveStrandsAt } from './cloth.js';
import { liveStyle } from '../gfx/batch.js';
import { liveRamp } from '../gfx/palette.js';
import { Z, zToByte } from '../gfx/depth.js';
import { hash2 } from '../core/rng.js';
import { outlineOf } from '../core/style.js';
import { wordOf } from '../core/options.js';
import { HERE, hereOn } from '../path/shared.js';

const TAU = Math.PI * 2;
const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => (v < a ? a : v > b ? b : v);

// =====================================================================================================
// the cell sheet: a creature is put together px by px here, then sent to the batch at once, so one sheet serves all
// =====================================================================================================

let CELLS = 0;
let K = new Uint8Array(0);        // tone key, 0 = empty
let S = new Uint16Array(0);       // place along the body + 1: which strand owns the cell
let NX = new Int8Array(0), NY = new Int8Array(0);   // the px's normal × 127
let ZB = new Uint8Array(0);       // depth byte
/** the sheet's place and size: world px of cell (0, 0), width, height */
const B = new Int32Array(4);
/** the longest normal, × 127: the px that carries it must stay inside its half px dome */
const NMAX = 122;

/** @param {number} n cells */
function reserve(n) {
  if (n <= CELLS) return;
  CELLS = n;
  K = new Uint8Array(n); S = new Uint16Array(n); NX = new Int8Array(n); NY = new Int8Array(n); ZB = new Uint8Array(n);
}

/** Clear a sheet over the world px in BB (x0, y0, x1, y1). */
const BB = new Float64Array(4);
function open() {
  B[0] = Math.floor(BB[0]); B[1] = Math.floor(BB[1]); B[2] = Math.ceil(BB[2]) - B[0]; B[3] = Math.ceil(BB[3]) - B[1];
  const n = B[2] * B[3];
  reserve(n);
  K.fill(0, 0, n); S.fill(0, 0, n);
}

/**
 * Send the sheet to the batch. A px with a normal is a half px dome set off its centre by it: the 'round' shade of an
 * ellipse is then exactly that normal at the px, so a body has one smooth surface and nothing shows where its pieces
 * meet. A run of px that face the camera is one rect.
 * @param {any} b r.batch (or an offset batch) @param {Int32Array} pal key → colour @param {Uint8Array} cls key → style pair
 * @param {ReadonlyArray<any>} flat @param {ReadonlyArray<any>} round styles by class
 */
function emit(b, pal, cls, flat, round) {
  const x0 = B[0], y0 = B[1], w = B[2], h = B[3], k_ = K, nx_ = NX, ny_ = NY, z_ = ZB;
  let now = -1;
  for (let y = 0, row = 0; y < h; y++, row += w) {
    for (let x = 0; x < w;) {
      const c = row + x, k = k_[c];
      if (k === 0) { x++; continue; }
      const nx = nx_[c], ny = ny_[c], zb = z_[c], e = cls[k], want = (zb << 8) | (e << 1) | (nx !== 0 || ny !== 0 ? 1 : 0);
      if (want !== now) { now = want; b.styleZ(want & 1 ? round[e] : flat[e], zb); }
      if (nx !== 0 || ny !== 0) { b.ellipse(x0 + x + 0.5 - nx / 254, y0 + y + 0.5 - ny / 254, 0.5, 0.5, 0, pal[k]); x++; continue; }
      let q = x + 1;                                     // (whole numbers only: a fraction handed to rect() is garbage)
      while (q < w && k_[row + q] === k && nx_[row + q] === 0 && ny_[row + q] === 0 && z_[row + q] === zb) q++;
      b.rect(x0 + x, y0 + y, q - x, 1, pal[k]);
      x = q;
    }
  }
}

/** The box round what is on the sheet: world px, then width and height (0 if it is empty). */
const BOX = new Int32Array(4);
function measure() {
  const w = B[2], h = B[3];
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0, c = 0; y < h; y++) for (let x = 0; x < w; x++, c++) if (K[c] !== 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
  if (x1 < 0) { x0 = 0; y0 = 0; y1 = -1; }
  BOX[0] = B[0] + x0; BOX[1] = B[1] + y0; BOX[2] = x1 - x0 + 1; BOX[3] = y1 - y0 + 1;
}
/** That box as an actor box of kind 'creature' (the figure checks are for people: they skip it). */
function report(/** @type {string} */ name, /** @type {number} */ t) {
  measure();
  if (BOX[2] > 0) /** @type {any} */ (actorBox(name, BOX[0], BOX[1], BOX[2], BOX[3], t)).kind = 'creature';
}

/**
 * Where one strand crosses another, the lower one is darkest along the upper one's edge.
 * @param {number} gap places along the body that count as another strand @param {number} key the contact tone
 */
function contact(gap, key) {
  const w = B[2], h = B[3], k_ = K, s_ = S, z_ = ZB;
  for (let y = 1; y < h - 1; y++) for (let x = 1, c = y * w + 1; x < w - 1; x++, c++) {
    const s = s_[c];
    if (s === 0) continue;
    for (let q = 0; q < 4; q++) {
      const d = q === 0 ? c - 1 : q === 1 ? c + 1 : q === 2 ? c - w : c + w, r = s_[d];
      if (r === 0 || (r > s ? r - s : s - r) <= gap) continue;
      if (z_[d] < z_[c] || (z_[d] === z_[c] && r < s)) { k_[c] = key; NX[c] = 0; NY[c] = 0; break; }
    }
  }
}

/** One px of ink round the outside of everything on the sheet. @param {number} key */
function ink(key) {
  const w = B[2], h = B[3], k_ = K, z_ = ZB;
  for (let y = 1; y < h - 1; y++) for (let x = 1, c = y * w + 1; x < w - 1; x++, c++) {
    if (k_[c] !== 0) continue;
    for (let q = 0; q < 4; q++) {
      const d = q === 0 ? c - 1 : q === 1 ? c + 1 : q === 2 ? c - w : c + w;
      if (k_[d] !== 0 && k_[d] !== key) { k_[c] = key; NX[c] = 0; NY[c] = 0; z_[c] = z_[d]; break; }
    }
  }
}

// ---- a fin or a lobe that stands off the body -----------------------------------------------------------------------
/** root x, y · unit direction · length · half width · bend (share of the length the tip is off the axis) · notch · lines on it
 *  (−1: by its size) · how round its section is, 0..1 */
const LF = new Float64Array(10);
/** outlines leaf() knows; CUT is one of the caller's own, FORK and FLUKE are tails of two blades */
const PADDLE = 0, BLADE = 1, FAN = 2, CUT = 3, FORK = 4, FLUKE = 5;
/** the outline of a CUT: half width 0..1 at 65 places from the root to the tip (and one more, to blend with) */
let EDGE = new Float64Array(66);
/**
 * @param {number} shape PADDLE .. CUT @param {number} own place along the body + 1 @param {number} zb depth byte
 * @param {number} key @param {number} ray tone of the rays (0 = none) @param {number} edge tone of the rim (0 = none)
 */
function leaf(shape, own, zb, key, ray, edge) {
  const x = LF[0], y = LF[1], ax = LF[2], ay = LF[3], len = LF[4], half = LF[5], bend = LF[6], notch = LF[7], thick = LF[9] * NMAX;
  if (!(len > 0.5)) return;
  const w = B[2], h = B[3], r = Math.max(half, 0.5) + Math.abs(bend) * len + 1;
  const ex = x + ax * len, ey = y + ay * len, ox = B[0], oy = B[1];
  const xa = Math.max(0, Math.floor(Math.min(x, ex) - r) - ox), xb = Math.min(w - 1, Math.ceil(Math.max(x, ex) + r) - ox);
  const ya = Math.max(0, Math.floor(Math.min(y, ey) - r) - oy), yb = Math.min(h - 1, Math.ceil(Math.max(y, ey) + r) - oy);
  const nr = LF[8] >= 0 ? LF[8] : half > 2.2 ? Math.max(2, Math.round(half / 1.6)) : 0;
  for (let cy = ya; cy <= yb; cy++) {
    // the stretch of this row that can touch the fin: most of the box round a slanting one is empty
    const dy = cy + oy + 0.5 - y, x_ = x - ox - 0.5;
    let from = xa, to = xb;
    if (ay > 0.01 || ay < -0.01) { const m = x_ + dy * ax / ay, d = r / (ay < 0 ? -ay : ay) + 1; from = Math.max(from, Math.floor(m - d)); to = Math.min(to, Math.ceil(m + d)); }
    if (ax > 0.01 || ax < -0.01) { const m = x_ + (len * 0.5 - dy * ay) / ax, d = len * 0.5 / (ax < 0 ? -ax : ax) + 1; from = Math.max(from, Math.floor(m - d)); to = Math.min(to, Math.ceil(m + d)); }
    for (let cx = from; cx <= to; cx++) {
      const dx = cx + ox + 0.5 - x, p = (dx * ax + dy * ay) / len;
      if (p < 0 || p > 1) continue;
      const q = dy * ax - dx * ay - bend * len * p * p, a = q < 0 ? -q : q;
      let c = shape === FAN ? 0.2 + 0.8 * p : shape === BLADE ? (p < 0.25 ? 0.7 + 1.2 * p : Math.sqrt(1 - ((p - 0.25) / 0.75) * ((p - 0.25) / 0.75) * 0.96))
        : shape === CUT ? EDGE[(p * 64) | 0] + (EDGE[((p * 64) | 0) + 1] - EDGE[(p * 64) | 0]) * (p * 64 - ((p * 64) | 0))
          : p < 0.4 ? 0.4 + 1.5 * p : Math.sqrt(1 - ((p - 0.4) / 0.6) * ((p - 0.4) / 0.6) * 0.98);
      c *= half; if (c < 0.5) c = 0.5;
      if (!(q >= -c && q < c)) continue;
      const end = 1 - notch * (1 - a / c) - (shape === FAN ? 0.12 * (a / c) * (a / c) : 0);
      if (p > end) continue;
      const i = cy * w + cx;
      if (K[i] !== 0 && ZB[i] < zb) continue;
      let k = key;
      if (edge !== 0 && (end - p) * len < 1) k = edge;
      else if (ray !== 0 && nr !== 0 && p > 0.15) { const f = (q / c * 0.5 + 0.5) * nr; if (f - Math.floor(f) < nr / (2 * c)) k = ray; }
      K[i] = k; S[i] = own; ZB[i] = zb; NX[i] = Math.round(-ay * q / c * thick); NY[i] = Math.round(ax * q / c * thick);
    }
  }
}

// =====================================================================================================
// a long body that bends
// =====================================================================================================

/**
 * A smooth line through points [x, y], x rising: y at any x, level beyond the ends, and never past the two points around it.
 * @param {number[][]} p
 */
function through(p) {
  const e = p.length - 1, d = (/** @type {number} */ i) => (p[i + 1][1] - p[i][1]) / (p[i + 1][0] - p[i][0]);
  const m = p.map((_, i) => { const a = d(Math.max(0, Math.min(e, i) - 1)), b = d(Math.min(e - 1, i)); return a * b > 0 ? 2 * a * b / (a + b) : 0; });
  return (/** @type {number} */ x) => {
    let j = 1; while (j < e && p[j][0] < x) j++;
    const h = p[j][0] - p[j - 1][0], t = clamp((x - p[j - 1][0]) / h, 0, 1), y = p[j - 1][1];
    return y + (p[j][1] - y) * t * t * (3 - 2 * t) + h * t * (1 - t) * (m[j - 1] * (1 - t) - m[j] * t);
  };
}

/** what a row may leave out: a plain tube without fins, eyes or mouth */
const TUBE = { girth: 0.1, profile: [[0, 1], [1, 1]], wave: { amp: 0.05, k: 1, hz: 0.5, head: 0.1, pow: 1 }, fins: [], gill: 0, backAt: 0.3, bellyAt: 0.66, roll: 'up', turned: 0 };

/**
 * Fin shapes by kind; the first is the default. Along the body: height 0..1 at q = 0..1 of the fin's length (level, an
 * arch, a swept triangle). Standing off it: an outline of leaf().
 * @type {Record<string, (q: number) => number>}
 */
const ALONG = {
  ribbon: (/** @type {number} */ q) => Math.min(1, q / 0.16) ** 0.7 * Math.min(1, (1 - q) / 0.1 + 0.35),
  crest: (/** @type {number} */ q) => Math.sin(Math.PI * q) ** 0.7,
  sail: (/** @type {number} */ q) => (q < 0.3 ? q / 0.3 : (1 - (q - 0.3) / 0.7) ** 1.6),
};
/** @type {Record<string, Record<string, any>>} */
const FINS = { dorsal: ALONG, anal: ALONG, pectoral: { paddle: PADDLE, blade: BLADE }, tail: { fork: FORK, fan: FAN, leaf: PADDLE, fluke: FLUKE } };
/** what a shape stands for: the caller's own function or points, or the entry of that name @param {any} v @param {Record<string, any>} known @param {string} what */
function shapeOf(v, known, what) {
  if (typeof v === 'function') return v;
  if (Array.isArray(v)) return through(v);
  const e = v === undefined ? Object.values(known)[0] : known[v];
  if (e === undefined) throw new Error(`bending: shape '${v}' of a ${what} is not one of ${Object.keys(known).join(', ')}, nor points [q, 0..1], nor a function (q) => 0..1`);
  return e;
}
/** an outline as leaf() takes it: [its number, the samples of a CUT] @param {any} form @returns {[number, Float64Array | null]} */
const cutOf = (form) => (typeof form === 'function' ? [CUT, Float64Array.from({ length: 66 }, (_, i) => clamp(form(Math.min(1, i / 64)), 0, 1))] : [form, null]);

const RAMP = [0x101c22, 0x1c3038, 0x2c4a52, 0x46707a, 0x74a0a4, 0xb0d0cc];

/**
 * A long body that bends, `size` px from the nose to the root of its tail. What a row says: the header of this module.
 * @param {{ row: Record<string, any>, size: number, colors: Record<string, any>, width?: number, n?: number, facing?: number, cruise?: number,
 *   zAt?: (x: number, y: number, s: number) => number, outline?: number | null, z?: number, mat?: any, name?: string }} o
 */
export function rigBending(o) {
  /** @type {any} */ const q = { ...TUBE, ...o.row }, C = o.colors, L = o.size, W = o.width ?? q.girth * L, wv = { ...TUBE.wave, ...q.wave };
  const n = Math.round(clamp(o.n ?? L / clamp(W * 0.3, 1.5, 4), 8, 160)) + 1, ds = L / (n - 1);
  const view = wordOf('bending: roll', q.roll, ['up', 'left', 'right', 'camera']), facing = (o.facing ?? 1) < 0 ? -1 : 1;

  // ---- tones: keys into one colour table ----
  const ramp = C.coat ?? RAMP, m = ramp.length, line = outlineOf(o.outline, ramp), mid = q.base ?? (m <= 4 ? 1 : m <= 6 ? 2 : 3);
  /** @type {number[]} */ const pal = [0], cls = [0];
  const tone = (/** @type {number} */ c, e = 0) => { pal.push(c); cls.push(e); return pal.length - 1; };
  const step = (/** @type {number} */ s) => clamp(Math.round(s), 0, m - 1);
  const K0 = pal.length; for (let i = 0; i < m; i++) tone(ramp[i]);
  const bl = C.pale ?? null, KB = bl ? pal.length : 0; if (bl) for (let i = 0; i < bl.length; i++) tone(bl[i]);
  const bm = bl ? bl.length : 0, bmid = bl ? (bm <= 3 ? 1 : bm >> 1) : 0;
  const fr = C.fin ?? null, KF = fr ? pal.length : K0; if (fr) for (let i = 0; i < fr.length; i++) tone(fr[i]);
  const fm = fr ? fr.length : m, fmid = fr ? fm >> 1 : step(mid);
  const F_MID = KF + fmid, F_RAY = KF + Math.max(0, fmid - 1), F_EDGE = KF + Math.min(fm - 1, fmid + 1), F_FAR = KF + Math.max(0, fmid - 1), F_FARR = KF + Math.max(0, fmid - 2);
  const K_DARK = K0, K_INK = line !== null ? tone(line) : 0;
  const ey = q.eyes ? { u: 0.05, b: 0.35, size: 0.15, ...q.eyes } : null, mouth = q.mouth ? { len: 0.075, b: 0.56, drop: 0, ...q.mouth } : null;
  const sp = q.spots ? { every: 0.03, b: 0.46, from: 0.16, to: 0.9, ...q.spots } : null;
  const eSize = ey ? Math.max(1, Math.round(ey.px ?? ey.size * W)) : 0;
  const E_BALL = ey ? tone(ey.color ?? 0xe8e4c8, ey.emis ? 1 : 0) : 0, E_PUP = ey ? tone(ey.pupil ?? 0x08080c) : 0, E_GLINT = ey ? tone(ey.glint ?? 0xffffff, ey.emis ? 1 : 0) : 0;
  const sSize = sp ? Math.max(1, Math.round(sp.px ?? W * 0.09)) : 0, SPOT = sp ? tone(sp.color ?? ramp[m - 1], sp.emis ? 2 : 0) : 0;
  const PAL = liveRamp(pal, C.fade ?? ramp[0]), CLS = Uint8Array.from(cls);
  const zz = o.z ?? Z.ACTOR, mat = o.mat ?? 0;
  /** the glow of the body, the eyes, the spots at full brightness, and their styles */
  const GLOW = [0, ey?.emis ?? 0, sp?.emis ?? 0], style = (/** @type {'flat' | 'round'} */ shade) => GLOW.map((emis) => liveStyle({ z: zz, occ: 0, emis, emisGI: emis ? 0 : null, outline: null, shade, mat }));
  const FLAT = style('flat'), ROUND = style('round');

  /** half width in px at u: c 1 toward the back, 2 toward the belly */
  const halfAt = (/** @type {number} */ u, /** @type {number} */ c) => {
    const pr = q.profile;
    let j = 1; while (j < pr.length - 1 && pr[j][0] < u) j++;
    const a = pr[j - 1], b = pr[j], t = clamp((u - a[0]) / Math.max(1e-6, b[0] - a[0]), 0, 1), p = a[c] ?? a[1];
    return Math.max(0.5, (p + ((b[c] ?? b[1]) - p) * t) * W * 0.5);
  };

  // ---- the skin: a key for every px along the body × step round it, baked once ----
  // (finer round the body where the belly line slopes: there coarse steps would show as teeth)
  const NBK = Math.round(clamp(Math.PI * W * 0.75, 8, typeof q.bellyAt === 'number' && typeof q.backAt === 'number' ? 64 : 254)), SL = Math.ceil(L) + 2, SKIN = new Uint8Array(SL * NBK);
  const pat = q.pattern ?? null, lineOf = (/** @type {any} */ v) => (typeof v === 'number' ? () => v : through(v)), bellyLine = lineOf(q.bellyAt), backLine = lineOf(q.backAt);
  /** where the belly begins at every px along the body, b */
  const BELLY = new Float64Array(SL);
  for (let i = 0; i < SL; i++) {
    const u = Math.min(1, (i + 0.5) / L), hw = halfAt(u, 1) + halfAt(u, 2), bAt = BELLY[i] = bellyLine(u), kAt = backLine(u);
    for (let j = 0; j < NBK; j++) {
      const b = (j + 0.5) / NBK, add = pat ? pat(u, b) : 0;
      SKIN[i * NBK + j] = b > bAt && hw >= 2.4 ? (bl ? KB + clamp(bmid + add, 0, bm - 1) : K0 + step(mid + 2 + add))
        : K0 + step(mid + (b < kAt && hw >= 4.5 ? -1 : b > bAt - 0.09 && hw >= 8 ? 1 : 0) + add);
    }
  }
  // pleats: folds between the belly line and the keel, so the first runs along the jaw and the last along the outline
  const pl = q.pleats ?? null, P0 = pl ? pl[0] * L : 0, P1 = pl ? pl[1] * L : -1, FOLDS = pl ? pl[2] ?? 8 : 0;

  // ---- the body along its length ----
  const F = () => new Float64Array(n);
  const BX = F(), BY = F(), X = F(), Y = F(), FX = F(), FY = F(), CR = F(), SR = F(), BW = F(), VW = F(), HD = F(), HV = F(), NF = F(), EA = F(), PS = F();
  const ZN = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    BW[i] = halfAt(u, 1); VW[i] = halfAt(u, 2);
    EA[i] = wv.amp * L * (wv.head + (1 - wv.head) * u ** wv.pow);
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dw = (BW[b] + VW[b] - BW[a] - VW[a]) * 0.5 / (ds * (b - a));
    NF[i] = clamp(dw / Math.sqrt(1 + dw * dw), -0.9, 0.9);
  }
  /** px the round nose reaches past the first node */
  const CAP = (BW[0] + VW[0]) * 0.5;
  /** @type {any[]} */ const ribbons = [], limbs = [], tails = [];
  for (const f of q.fins ?? []) {
    const known = FINS[f.kind];
    if (!known) throw new Error(`bending: fin kind '${f.kind}' is not one of ${Object.keys(FINS).join(', ')}`);
    // what a fin need not say (sizes in widths)
    const { u = 0.3, b = 0.62, h = 0.5, len = 1, half = 0.2, spread = 1, angle = 0.6, flap = 0.18, sweep = 0.6, notch = 0, droop = 0, thick = 0, rays: lines = -1 } = f;
    const own = shapeOf(f.shape, known, f.kind + ' fin');
    if (known === ALONG) { ribbons.push({ ...f, u, h, form: own }); continue; }
    const [form, cut] = cutOf(own), [lobe, lobeCut] = cutOf(shapeOf(f.lobe ?? 'blade', FINS.pectoral, 'lobe'));
    (f.kind === 'tail' ? tails : limbs).push({ u, b, len, half, spread, angle, flap, sweep, notch, droop, thick, lines, breadth: f.half ?? spread * 0.16, form, cut, lobe, lobeCut });
  }
  const rayPx = Math.max(3, Math.round(W * 0.16)), WEB = F();
  /** lines on the fins along the body: px between them by group (0: none), and the group of each node's fin, back and belly */
  const GAP = [rayPx], RD = new Uint8Array(n), RV = new Uint8Array(n);
  // a fin along the body has a height at every node. One with an outline of the caller's own has a height at every px, for its
  // edges may be sharp: [toward the back, toward the belly], and TOP the highest of them along each segment
  /** @type {Array<Float64Array | null>} */ const OWN = [null, null];
  const TOP = F();
  for (const f of ribbons) {
    const low = f.kind === 'anal', H = low ? HV : HD, G = low ? RV : RD, u1 = f.to ?? Math.min(1, f.u + 0.3), own = f.form !== ALONG[f.shape ?? 'ribbon'];
    const g = f.rays === undefined ? 0 : GAP.push(f.rays > 0 ? Math.max(2, (u1 - f.u) * L / f.rays) : 0) - 1;
    for (let i = 0; i < n; i++) {
      const p = (i / (n - 1) - f.u) / (u1 - f.u), v = own || p <= 0 || p >= 1 ? 0 : f.form(p) * f.h * W;
      if (v > H[i]) { H[i] = v; G[i] = g; if (!low) WEB[i] = f.spiny ?? 0; }
    }
    if (!own) continue;
    const P = OWN[low ? 1 : 0] ?? (OWN[low ? 1 : 0] = new Float64Array(SL));
    for (let k = 0; k < SL; k++) {
      const p = ((k + 0.5) / L - f.u) / (u1 - f.u), v = p <= 0 || p >= 1 ? 0 : clamp(f.form(p), 0, 1) * f.h * W, i = Math.min(n - 2, Math.floor((k + 0.5) / ds));
      if (v > P[k]) { P[k] = v; G[i] = g; if (!low) WEB[i] = f.spiny ?? 0; }
      for (let j = Math.max(0, i - 1); j <= Math.min(n - 1, i + 1); j++) TOP[j] = Math.max(TOP[j], v);
    }
  }
  const OWND = OWN[0], OWNV = OWN[1];
  const at = (/** @type {number} */ u) => clamp(Math.round(u * (n - 1)), 0, n - 2);
  // which segment a limb goes with: the far one is under the body px it lies along, the near one over them
  const limbNear = limbs.map((f) => at(f.u)), limbFar = limbs.map((f) => clamp(at(f.u) + Math.ceil((f.len * W) / ds) + 1, 0, n - 2));
  /** spots: place along the body and the segment after which each one is painted */
  const nSpot = sp ? Math.max(0, Math.floor((sp.to - sp.from) / sp.every) + 1) : 0, SU = new Float64Array(nSpot), SI = new Int16Array(nSpot);
  for (let i = 0; i < nSpot; i++) { SU[i] = sp.from + i * sp.every; SI[i] = Math.max(0, at(SU[i]) - Math.ceil(sSize / ds) - 1); }

  const half = 0.5 * Math.max(1, ...q.profile.flatMap((/** @type {number[]} */ p) => p.slice(1)));
  const reach = W * Math.max(1, half, ...ribbons.map((f) => half + f.h), ...limbs.map((f) => half + Math.hypot(f.len, f.half)), ...tails.map((f) => Math.hypot(f.len * 1.2, f.spread / 2, f.breadth))) + wv.amp * L + 4;
  reserve(Math.ceil(L * 0.71 + 2 * reach) ** 2);

  const chain = createChain(n, ds), maxBend = ds / Math.max(2, W * 0.62);
  /** to write, any tick: bank rolls it, radians; bright 1 as made .. 0 gone. To read: its pace, px/s */
  const pose = { bank: 0, bright: 1, speed: 0 };
  /** arguments and results that must not cross a call as doubles: u, b → x, y, how far the point faces the camera */
  const OUT = new Float64Array(5);
  /** wave phase (cycles), its gain, last head place, smoothed speed, the bank the frames were set with, the root (where its line begins), the way it looks */
  const V = new Float64Array(9), PH = 0, GAIN = 1, LX = 2, LY = 3, RUN = 4, BANK = 5, RX = 6, RY = 7, DIR = 8;
  /** started: the chain lies somewhere · byHand: a pose or a heading was set, and it does not lie that way yet · moved: the root was, the nodes were not */
  let started = false, byHand = true, moved = false;
  const hz = wv.hz, cruise = o.cruise ?? 0.6 * L;

  /** which rays show: all, every 2nd, or (NONE) none. Rays that pass a px in under three frames are not seen, they flicker */
  const NONE = 1 << 20, SKIP = new Int32Array(GAP.length).fill(1), SPACE = Float64Array.from(GAP, (g) => g || rayPx);
  const rays = (/** @type {number} */ g) => { const v = pose.speed / (10 * GAP[g]); SKIP[g] = v <= 1 ? 1 : v <= 2 ? 2 : NONE; };
  for (let g = 0; g < GAP.length; g++) if (GAP[g] === 0) SKIP[g] = NONE;

  /** Bend the base line by the wave, then set each node's frame: forward, roll, depth. */
  function frame() {
    V[BANK] = pose.bank; moved = false;
    const cb = Math.cos(V[BANK]), sb = Math.sin(V[BANK]), dx = V[RX] - BX[0], dy = V[RY] - BY[0];
    for (let i = 0; i < n; i++) {
      const a = i > 0 ? i - 1 : 0, b = i < n - 1 ? i + 1 : i;
      let tx = BX[a] - BX[b], ty = BY[a] - BY[b];
      const l = Math.sqrt(tx * tx + ty * ty) || 1; tx /= l; ty /= l;
      const off = EA[i] * V[GAIN] * Math.sin(TAU * (V[PH] - wv.k * (i / (n - 1))));
      X[i] = BX[i] + dx - ty * off; Y[i] = BY[i] + dy + tx * off;
      const cr = view === 'up' ? tx : view === 'camera' ? 0 : view === 'left' ? 1 : -1, sr = view === 'up' ? Math.sqrt(Math.max(0, 1 - tx * tx)) : view === 'camera' ? 1 : 0;
      CR[i] = cr * cb - sr * sb; SR[i] = sr * cb + cr * sb;
    }
    for (let i = 0; i < n; i++) {
      const a = i > 0 ? i - 1 : 0, b = i < n - 1 ? i + 1 : i;
      const tx = X[a] - X[b], ty = Y[a] - Y[b], l = Math.sqrt(tx * tx + ty * ty) || 1;
      FX[i] = tx / l; FY[i] = ty / l;
    }
  }

  /** Straight, in place: the head at the root, looking along V[DIR]. */
  function lay() {
    const cx = Math.cos(V[DIR]), cy = Math.sin(V[DIR]);
    for (let i = 0; i < n; i++) { BX[i] = V[RX] - cx * i * ds; BY[i] = V[RY] - cy * i * ds; PS[i] = -i * ds; }
    pose.speed = 0; for (let g = 0; g < GAP.length; g++) if (GAP[g] > 0) rays(g);
    byHand = false; frame();
  }
  /** what was set by hand since the last tick, done: before anything is read off it */
  const settle = () => { if (byHand) lay(); else if (moved || pose.bank !== V[BANK]) frame(); };

  /** the px between node i and the next one toward the tail: body, and the fins that run along it */
  function segment(/** @type {number} */ i) {
    const j = i + 1, x0 = X[i], y0 = Y[i], x1 = X[j], y1 = Y[j], ax = FX[i], ay = FY[i], bx = FX[j], by = FY[j];
    const c0 = CR[i], dc = CR[j] - c0, s0 = SR[i], dS = SR[j] - s0, b0 = BW[i], db = BW[j] - b0, v0 = VW[i], dv = VW[j] - v0;
    const h0 = HD[i], dh = HD[j] - h0, g0 = HV[i], dg = HV[j] - g0, f0 = NF[i], df = NF[j] - f0;
    const r = Math.max(b0 + h0, BW[j] + HD[j], v0 + g0, VW[j] + HV[j], Math.max(b0, BW[j], v0, VW[j]) + TOP[i]) + 1, w = B[2], ox = B[0], oy = B[1];
    const hx = i === 0 ? ax * CAP : 0, hy = i === 0 ? ay * CAP : 0;
    const xa = Math.max(0, Math.floor(Math.min(x0 - Math.abs(ay) * r, x1 - Math.abs(by) * r) + Math.min(0, hx)) - ox), xb = Math.min(w - 1, Math.ceil(Math.max(x0 + Math.abs(ay) * r, x1 + Math.abs(by) * r) + Math.max(0, hx)) - ox);
    const ya = Math.max(0, Math.floor(Math.min(y0 - Math.abs(ax) * r, y1 - Math.abs(bx) * r) + Math.min(0, hy)) - oy), yb = Math.min(B[3] - 1, Math.ceil(Math.max(y0 + Math.abs(ax) * r, y1 + Math.abs(bx) * r) + Math.max(0, hy)) - oy);
    const own = j, zb = ZN[i], nose = i === 0 ? CAP : 0, web = WEB[i];
    // (the stretch where a fin begins has it at its far end only)
    const gd = RD[HD[i] > 0 || HD[j] === 0 ? i : j], gv = RV[HV[i] > 0 || HV[j] === 0 ? i : j], gapD = SPACE[gd], gapV = SPACE[gv], skipD = SKIP[gd], skipV = SKIP[gv];
    for (let cy = ya; cy <= yb; cy++) {
      const py = cy + oy + 0.5;
      for (let cx = xa; cx <= xb; cx++) {
        const px = cx + ox + 0.5, a0 = (px - x0) * ax + (py - y0) * ay;
        if (a0 > nose) continue;
        const a1 = (px - x1) * bx + (py - y1) * by;
        if (a1 <= 0) continue;
        // where along and across the body this px lies: the frames of the two nodes are blended, so nothing jumps.
        // px ahead of the first node are the round nose
        const cap = a0 > 0 ? a0 / nose : 0, round = cap > 0 ? Math.sqrt(1 - cap * cap) : 1, t = a0 > 0 ? 0 : a0 / (a0 - a1);
        let fx = ax + (bx - ax) * t, fy = ay + (by - ay) * t;
        const fl = 1 / Math.sqrt(fx * fx + fy * fy); fx *= fl; fy *= fl;
        const l = (py - y0 - (y1 - y0) * t) * fx - (px - x0 - (x1 - x0) * t) * fy;
        const cr = c0 + dc * t, sr = s0 + dS * t, bk = b0 + db * t, bv = v0 + dv * t;
        const wu = (bv + (bk - bv) * (1 + cr) * 0.5) * round, wd = (bk + (bv - bk) * (1 + cr) * 0.5) * round, s = (i + t) * ds;
        let key = 0, nx = 0, ny = 0;
        if (l >= -wu && l < wd) {
          const v = l < 0 ? l / wu : l / wd, zc = Math.sqrt(1 - v * v), ca = clamp(zc * sr - v * cr, -1, 1);
          let u = (Math.acos(ca) / Math.PI * NBK) | 0; if (u >= NBK) u = NBK - 1;
          key = SKIN[(s | 0) * NBK + u];
          if (s > P0 && s < P1) {
            // Between two folds runs a groove, dark, with a light lip below it. A px is in the groove when the px next to it toward the back
            // lies on another fold: so a groove has no gaps, whatever way the body is turned. Where folds crowd, every other one ends;
            // where there is room, groove and lip are wider than one px
            const edge = BELLY[s | 0], many = FOLDS / (1 - edge), p0 = (Math.acos(ca) / Math.PI - edge) * many, h_ = l < 0 ? wu : wd, wide = Math.PI * h_ * zc / many;
            if (p0 > 0) {
              const k = wide >= 2.5 ? 1 : wide >= 1.25 ? 0.5 : 0.25, up = (v * sr + cr * zc > 0 ? -1 : 1) * Math.max(1, Math.floor(wide * 0.28)) / h_, v1 = clamp(v + up, -1, 1), v2 = clamp(v1 + up, -1, 1), z1 = Math.sqrt(1 - v1 * v1);
              const p1 = (Math.acos(clamp(z1 * sr - v1 * cr, -1, 1)) / Math.PI - edge) * many, p2 = (Math.acos(clamp(Math.sqrt(1 - v2 * v2) * sr - v2 * cr, -1, 1)) / Math.PI - edge) * many;
              // (none along the very outline: it would fray)
              const a = Math.floor(p0 * k), a1 = Math.floor(Math.max(0, p1) * k), d = a !== a1 ? (zc > 0.3 ? -1 : 0) : z1 > 0.3 && a1 !== Math.floor(Math.max(0, p2) * k) ? 1 : 0, late = ((a * 2) % 3) * 0.03 * L;
              // (they start and end one after the other)
              if (d !== 0 && s > P0 + late * 0.4 && s < P1 - late) key = bl ? clamp(key + d, KB, KB + bm - 1) : clamp(key + d, K0, K0 + m - 1);
            }
          }
          const tf = Math.max(f0 + df * t, cap), tl = Math.sqrt(1 - tf * tf) * v;
          nx = Math.round((tf * fx - tl * fy) * NMAX); ny = Math.round((tf * fy + tl * fx) * NMAX);
        }
        let hd = h0 + dh * t;
        if (OWND !== null && OWND[s | 0] > hd) hd = OWND[s | 0];
        if (hd > 0.4 && (key === 0 || sr > 0.15)) {
          const d = cr > 0 ? -cr * bk - l : l + cr * bk, rp = (s - d * 0.7) / gapD, f = rp - Math.floor(rp);
          // a spiny fin: the web sags between every fourth ray
          const ex = hd * (cr < 0 ? -cr : cr) * (web > 0 && hd > 7 ? 1 - web * Math.sin(Math.PI * (rp * 0.25 - Math.floor(rp * 0.25))) : 1);
          if (ex < 1 ? d >= -0.5 && d < 0.5 : d >= 0 && d < ex) {
            key = hd < 2 ? F_MID : ex - d < 1 ? F_EDGE : f < 1 / gapD && skipD !== NONE && Math.floor(rp) % skipD === 0 ? F_RAY : F_MID;
            nx = 0; ny = 0;
          }
        }
        let hv = g0 + dg * t;
        if (OWNV !== null && OWNV[s | 0] > hv) hv = OWNV[s | 0];
        if (key === 0 && hv > 0.4) {
          const ex = hv * (cr < 0 ? -cr : cr), d = cr > 0 ? l - cr * bv : -cr * -bv - l;
          if (d >= 0 && d < ex) {
            const rp = (s - d * 0.7) / gapV;
            key = hv < 2 ? F_RAY : ex - d < 1 ? F_MID : rp - Math.floor(rp) < 1 / gapV && skipV !== NONE && Math.floor(rp) % skipV === 0 ? F_FARR : F_RAY;
          }
        }
        if (key === 0) continue;
        const c = cy * w + cx;
        if (K[c] !== 0 && ZB[c] < zb) continue;
        K[c] = key; S[c] = own; ZB[c] = zb; NX[c] = nx; NY[c] = ny;
      }
    }
  }

  /** Under a sharp bend at node i: a ball, so its outer side is round where the two slabs leave a gap. */
  function joint(/** @type {number} */ i) {
    const x = X[i], y = Y[i], fx = FX[i], fy = FY[i], cr = CR[i], sr = SR[i], zb = ZN[i], w = B[2];
    const wu = VW[i] + (BW[i] - VW[i]) * (1 + cr) * 0.5, wd = BW[i] + (VW[i] - BW[i]) * (1 + cr) * 0.5, r = Math.max(wu, wd), row = Math.min(SL - 1, Math.floor(i * ds)) * NBK;
    for (let cy = Math.max(0, Math.floor(y - r) - B[1]); cy <= Math.min(B[3] - 1, Math.ceil(y + r) - B[1]); cy++) for (let cx = Math.max(0, Math.floor(x - r) - B[0]); cx <= Math.min(w - 1, Math.ceil(x + r) - B[0]); cx++) {
      const dx = cx + B[0] + 0.5 - x, dy = cy + B[1] + 0.5 - y, l = dy * fx - dx * fy, h = l < 0 ? wu : wd, v = l / h, a = (dx * fx + dy * fy) / h, d = v * v + a * a;
      if (d >= 1) continue;
      const c = cy * w + cx;
      if (K[c] !== 0 && ZB[c] < zb) continue;
      const u = Math.min(NBK - 1, Math.floor((Math.acos(clamp(Math.sqrt(1 - d) * sr - v * cr, -1, 1)) / Math.PI) * NBK));
      K[c] = SKIN[row + u]; S[c] = i + 1; ZB[c] = zb; NX[c] = Math.round((dx / h) * NMAX); NY[c] = Math.round((dy / h) * NMAX);
    }
  }

  /** screen place of a point on the skin, OUT[3] along (below 0: on the round of the nose) and OUT[4] round it: OUT = x, y, how
   *  far it faces the camera (−1..1) */
  function surface(/** @type {number} */ side) {
    const p = clamp(OUT[3], 0, 1) * (n - 1), i = Math.min(n - 2, Math.floor(p)), t = p - i, j = i + 1, a = OUT[4] * Math.PI;
    const cr = CR[i] + (CR[j] - CR[i]) * t, sr = SR[i] + (SR[j] - SR[i]) * t, bk = BW[i] + (BW[j] - BW[i]) * t, bv = VW[i] + (VW[j] - VW[i]) * t;
    const ca = Math.cos(a), sa = Math.sin(a) * side, nl = sr * sa - cr * ca;
    const nose = OUT[3] < 0 ? Math.min(1, -OUT[3] * L / CAP) : 0, w = nl < 0 ? bv + (bk - bv) * (1 + cr) * 0.5 : bk + (bv - bk) * (1 + cr) * 0.5, l = nl * w * Math.sqrt(1 - nose * nose);
    const fx = FX[i] + (FX[j] - FX[i]) * t, fy = FY[i] + (FY[j] - FY[i]) * t;
    OUT[0] = X[i] + (X[j] - X[i]) * t - fy * l + fx * CAP * nose; OUT[1] = Y[i] + (Y[j] - Y[i]) * t + fx * l + fy * CAP * nose; OUT[2] = sr * ca + cr * sa;
  }

  /** a tone over a px of the body: only where strand `own` is on top */
  function mark(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ own, /** @type {number} */ key) {
    const cx = x - B[0], cy = y - B[1];
    if (cx < 0 || cy < 0 || cx >= B[2] || cy >= B[3]) return;
    const c = cy * B[2] + cx, s = S[c];
    if (s === 0 || s - own > spanN || own - s > spanN) return;
    K[c] = key; NX[c] = 0; NY[c] = 0;
  }
  const spanN = Math.ceil(W * 0.8 / ds) + 2;

  /** the places [u, b, u, b, ...] of a line over the skin from (u0, b0) to (u1, b1), half a px apart */
  const straight = (/** @type {number} */ u0, /** @type {number} */ b0, /** @type {number} */ u1, /** @type {number} */ b1) => {
    const cnt = Math.max(2, Math.ceil((Math.abs(u1 - u0) * L + Math.abs(b1 - b0) * W * 1.6) * 2)), P = new Float64Array(2 * cnt + 2);
    for (let i = 0; i <= cnt; i++) { P[2 * i] = u0 + (u1 - u0) * (i / cnt); P[2 * i + 1] = b0 + (b1 - b0) * (i / cnt); }
    return P;
  };
  /** the same through points [u, b]. One that starts at the head's end (u 0) starts at the very tip of the nose @param {number[][]} p */
  const curved = (p) => {
    const f = through(p), out = [];
    if (p[0][0] <= 0) for (let c = CAP; c > 0; c -= 0.4) out.push(-c / L, p[0][1]);
    for (let j = 1; j < p.length; j++) {
      const u0 = p[j - 1][0], du = p[j][0] - u0, cnt = Math.ceil((du * L + Math.abs(p[j][1] - p[j - 1][1]) * W * 1.6) * 4);
      for (let i = j > 1 ? 1 : 0; i <= cnt; i++) out.push(u0 + du * i / cnt, f(u0 + du * i / cnt));
    }
    return Float64Array.from(out);
  };
  const JAW = !mouth || W < 5 ? null : mouth.line ? curved(mouth.line) : straight(0, mouth.b, mouth.len, mouth.b + mouth.drop), GILL = q.gill > 0 && W >= 8 ? straight(q.gill, 0.3, q.gill + 0.012, 0.74) : null;

  /** a line over the skin, `thick` px deep, without the doubled px of a stair */
  function crease(/** @type {Float64Array} */ P, /** @type {number} */ key, thick = 1) {
    for (let e = 1; e >= -1; e -= 2) {
      let px = 1e9, py = 1e9, qx = 1e9, qy = 1e9;
      for (let i = 0; i < P.length; i += 2) {
        OUT[3] = P[i]; OUT[4] = P[i + 1]; surface(e);
        if (OUT[2] <= 0.05) continue;
        const x = Math.floor(OUT[0]), y = Math.floor(OUT[1]);
        if (x === px && y === py) continue;
        if (px < 1e9 && !(Math.abs(x - qx) === 1 && Math.abs(y - qy) === 1)) { for (let j = 0; j < thick; j++) mark(px, py + j, at(P[i]) + 1, key); qx = px; qy = py; }
        px = x; py = y;
      }
      if (px < 1e9) for (let j = 0; j < thick; j++) mark(px, py + j, at(P[P.length - 2]) + 1, key);
    }
  }

  /** a paired fin on one side of the body (+1, −1): drawn when that side is near (or far) */
  function limb(/** @type {any} */ f, /** @type {boolean} */ near) {
    for (let e = 1; e >= -1; e -= 2) {
      OUT[3] = f.u; OUT[4] = f.b; surface(e);
      if ((OUT[2] > 0) !== near) continue;
      const i = at(f.u), rx = OUT[0], ry = OUT[1];
      const ang = f.angle + f.flap * Math.sin(TAU * V[PH] + 1), cr = CR[i], sr = SR[i];
      const dn = (sr * Math.sin(2.45) * e - cr * Math.cos(2.45)) * Math.sin(ang), db = Math.cos(ang), fx = FX[i], fy = FY[i];
      const vx = -fx * db - fy * dn, vy = -fy * db + fx * dn, vl = Math.sqrt(vx * vx + vy * vy) || 1;
      // a body turned a little to the viewer (`turned`) shows its far flipper ahead of the near one, shorter
      const ahead = near ? 0 : q.turned * W * 0.8;
      LF[0] = rx + fx * ahead; LF[1] = ry + fy * ahead; LF[2] = vx / vl; LF[3] = vy / vl; LF[4] = f.len * W * Math.max(0.55, vl) * (near ? 1 : 1 - 0.3 * q.turned); LF[5] = f.half * W; LF[6] = 0.12 * (dn < 0 ? 1 : -1); LF[7] = 0; LF[8] = f.lines; LF[9] = f.thick;
      if (f.cut !== null) EDGE = f.cut;
      leaf(f.form, i + 1, ZN[i], near ? F_MID : F_FAR, near ? F_RAY : F_FARR, near ? F_EDGE : 0);
    }
  }

  /** the tail fin, from the last node backward */
  function tail(/** @type {any} */ f) {
    const i = n - 1, fx = FX[i], fy = FY[i], cr = CR[i], sr = SR[i], len = f.len * W, zb = ZN[n - 2];
    const up = cr < 0 ? -cr : cr, hang = f.droop * cr;
    LF[8] = f.lines; LF[9] = f.thick;
    if (f.form <= CUT) {
      const a = Math.cos(hang), b = Math.sin(hang);
      LF[0] = X[i] + fx; LF[1] = Y[i] + fy; LF[2] = -fx * a - fy * b; LF[3] = -fy * a + fx * b; LF[4] = len; LF[5] = Math.max(0.7, f.spread * W * 0.5 * Math.max(0.25, up)); LF[6] = 0; LF[7] = f.notch;
      if (f.cut !== null) EDGE = f.cut;
      leaf(f.form, n - 1, zb, F_MID, F_RAY, F_EDGE);
      return;
    }
    // two lobes: a fork stands in the plane of the back; flukes lie across it and are seen a little from above. With `turned` the near lobe
    // comes toward the viewer and hangs, the far one trails, and the stroke bends both (an even fork reads as a fish's tail)
    const flat = f.form === FLUKE, open_ = flat ? Math.max(0.42, sr) : Math.max(0.22, up), sw = f.sweep, side = cr < 0 ? -1 : 1;
    const come = flat ? q.turned * (1 - Math.abs(sr)) : 0, bend = come * 0.42 * Math.sin(TAU * V[PH] + 0.6) * V[GAIN];
    for (let k = -1; k <= 1; k += 2) {
      const e = come ? k * side : k, a = Math.cos(sw) - Math.sin(sw) * come * e * side, b = Math.sin(sw) * open_ * e + bend * side + hang, vx = -fx * a - fy * b, vy = -fy * a + fx * b, vl = Math.sqrt(vx * vx + vy * vy) || 1;
      LF[0] = X[i] + fx * 1.5; LF[1] = Y[i] + fy * 1.5; LF[2] = vx / vl; LF[3] = vy / vl; LF[4] = len * vl * 1.15; LF[5] = Math.max(0.6, f.breadth * W); LF[6] = -0.16 * e; LF[7] = 0;
      const far = flat && e * cr < -0.15;                 // (from above both lobes are as near)
      if (f.lobeCut !== null) EDGE = f.lobeCut;
      leaf(f.lobe, n - 1, zb, far ? F_RAY : F_MID, far ? F_FARR : F_RAY, far ? F_MID : F_EDGE);
    }
  }

  /** an eye of eSize px at whole px, the pupil in its middle, a glint on the upper side */
  function eye() {
    for (let e = 1; e >= -1; e -= 2) {
      OUT[3] = ey.u; OUT[4] = ey.b; surface(e);
      if (OUT[2] <= 0.2) continue;
      const x = Math.floor(OUT[0] - eSize * 0.5 + 0.5), y = Math.floor(OUT[1] - eSize * 0.5 + 0.5), own = at(ey.u) + 1;
      if (eSize < 3) { for (let j = 0; j < eSize; j++) for (let i = 0; i < eSize; i++) mark(x + i, y + j, own, eSize === 2 && i === (FX[0] > 0 ? 1 : 0) && j === 1 ? E_PUP : E_BALL); continue; }
      const c = (eSize - 1) * 0.5, r2 = (eSize * 0.5) * (eSize * 0.5), pr = Math.max(0.8, eSize * 0.24);
      for (let j = -1; j <= eSize; j++) for (let i = -1; i <= eSize; i++) {
        const dx = i - c, dy = j - c, d = dx * dx + dy * dy;
        if (d > (eSize * 0.5 + 0.8) * (eSize * 0.5 + 0.8)) continue;
        mark(x + i, y + j, own, d > r2 ? K_DARK : d <= pr * pr ? E_PUP : E_BALL);
      }
      mark(x + Math.floor(c) - (eSize > 4 ? 1 : 0), y + Math.floor(c) - 1, own, E_GLINT);
    }
  }

  /** The whole body on the sheet, whose place and size it finds by itself. @param {number} z */
  function paint(z) {
    settle();
    const zAt = o.zAt, base = zToByte(z);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, turn = 0;
    for (let i = 0; i < n; i++) {
      ZN[i] = zAt ? zToByte(zAt(X[i], Y[i], PS[i]) || z) : base;
      x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); y0 = Math.min(y0, Y[i]); y1 = Math.max(y1, Y[i]);
      if (i) turn += Math.abs(FX[i - 1] * FY[i] - FY[i - 1] * FX[i]);
    }
    const m_ = reach - wv.amp * L;
    BB[0] = x0 - m_; BB[1] = y0 - m_; BB[2] = x1 + m_; BB[3] = y1 + m_;
    open();
    // from the tail to the head: where the body crosses itself, the part nearer the head lies over
    for (let i = 0; i < tails.length; i++) tail(tails[i]);
    let sI = nSpot - 1;
    for (let i = n - 2; i >= 0; i--) {
      for (let j = 0; j < limbs.length; j++) if (limbFar[j] === i) limb(limbs[j], false);
      if (i > 0 && FX[i - 1] * FX[i + 1] + FY[i - 1] * FY[i + 1] < 0.8) joint(i);
      segment(i);
      for (let j = 0; j < limbs.length; j++) if (limbNear[j] === i) limb(limbs[j], true);
      while (sI >= 0 && SI[sI] === i) { spot(sI); sI--; }
    }
    if (GILL) crease(GILL, K_DARK);
    if (JAW) crease(JAW, K_DARK, mouth.line ? Math.max(1, Math.round(W / 48)) : 1);
    if (ey) eye();
    if (turn > 2.2) contact(Math.ceil((W * 1.6) / ds) + 1, K_DARK);
    if (K_INK) ink(K_INK);
  }

  return {
    pose, n, width: W, nodes: { x: X, y: Y }, colors: pal.slice(1),
    /** where its line begins: the head, before the wave moves it */
    get x() { return V[RX]; }, set x(v) { if (v !== V[RX]) { V[RX] = v; moved = true; } },
    get y() { return V[RY]; }, set y(v) { if (v !== V[RY]) { V[RY] = v; moved = true; } },
    /** the way it looks */ looks: () => V[DIR], turn(/** @type {number} */ a) { V[DIR] = a; byHand = true; },
    /** the wave, 0..1 of a stroke, and how much of it there is @param {number} phase @param {number} gain */
    wave(phase, gain) { V[PH] = phase - Math.floor(phase); V[GAIN] = gain; byHand = true; },
    build: settle,
    /** One tick: the head goes to (x, y) and the body follows its track. */
    step(/** @type {number} */ dt, /** @type {number} */ x, /** @type {number} */ y) {
      if (!started) { chainReset(chain, x, y, -facing, 0); V[LX] = x; V[LY] = y; started = true; }
      const dx = x - V[LX], dy = y - V[LY];
      V[LX] = x; V[LY] = y;
      if (dt > 0) V[RUN] += (Math.sqrt(dx * dx + dy * dy) / dt - V[RUN]) * Math.min(1, dt * 6);
      chainFollow(chain, x, y, maxBend);
      const e = Math.min(1.8, V[RUN] / cruise);
      V[PH] += dt * hz * (0.35 + 0.65 * e); V[PH] -= Math.floor(V[PH]);
      V[GAIN] = 0.45 + 0.55 * Math.min(1, e);
      for (let i = 0; i < n; i++) { BX[i] = chain.x[i]; BY[i] = chain.y[i]; PS[i] = -i * ds; }
      pose.speed = V[RUN];
      // (a margin on both sides, so they do not come and go at one speed)
      for (let g = 0; g < GAP.length; g++) if (GAP[g] > 0 && (SKIP[g] !== NONE ? pose.speed > 11.5 * GAP[g] * SKIP[g] || (SKIP[g] === 2 && pose.speed < 8 * GAP[g]) : pose.speed < 17 * GAP[g])) rays(g);
      seat();
    },
    /** Seamless: the whole pose at time t of a loop of T seconds. */
    loopAt(/** @type {number} */ t, /** @type {number} */ T, /** @type {any} */ path, laps = 1, phase = 0) {
      const u = (t - Math.floor(t / T) * T) / T, beats = Math.max(1, Math.round(hz * T));
      V[PH] = beats * u; V[PH] -= Math.floor(V[PH]); V[GAIN] = 1; started = false;
      if (!path.s) { V[RX] = path.x; V[RY] = path.y; V[DIR] = path.heading ?? 0; lay(); return; }
      const e = path.n - 1, gx = path.x[e] - path.x[0], gy = path.y[e] - path.y[0], closed = gx * gx + gy * gy < 4;
      const total = closed ? path.len : path.len + L;
      let hd = laps * u + phase; hd -= Math.floor(hd); hd *= total;
      for (let i = 0; i < n; i++) {
        let s = hd - i * ds;
        if (closed) s -= Math.floor(s / total) * total;
        HERE[0] = s; hereOn(path);
        BX[i] = HERE[1]; BY[i] = HERE[2]; PS[i] = s;
      }
      pose.speed = (Math.abs(laps) * total) / T; for (let g = 0; g < GAP.length; g++) if (GAP[g] > 0) rays(g);
      seat();
    },
    /** world px of a point on the skin: u along the body, b round it (0 back … 1 belly), the side nearer the camera; out[2]: the way the body goes there */
    at(/** @type {number} */ u, /** @type {number} */ b, /** @type {Float64Array | number[]} */ out) {
      settle();
      OUT[3] = u; OUT[4] = b; surface(1);
      const x = OUT[0], y = OUT[1], c = OUT[2];
      surface(-1);
      if (c >= OUT[2]) { out[0] = x; out[1] = y; } else { out[0] = OUT[0]; out[1] = OUT[1]; }
      if (out.length > 2) { const i = Math.round(clamp(u, 0, 1) * (n - 1)); out[2] = Math.atan2(FY[i], FX[i]); }
      return out;
    },
    /** the box of its px, [x, y, w, h], were its root at (x, y) */
    bounds(/** @type {number} */ x, /** @type {number} */ y) { paint(zz); measure(); return [BOX[0] + Math.round(x - V[RX]), BOX[1] + Math.round(y - V[RY]), BOX[2], BOX[3]]; },
    draw(/** @type {any} */ r, /** @type {number} */ _x, /** @type {number} */ _y, z = zz, name = o.name) {
      const bright = clamp(pose.bright, 0, 1);
      if (!(bright > 0)) return;
      if (bright !== PAL.bright) for (let i = 1; i < 3; i++) FLAT[i].emis = ROUND[i].emis = Math.round(GLOW[i] * bright);
      paint(z);
      emit(r.batch, PAL.set(bright), CLS, FLAT, ROUND);
      if (name) report(name, r.time ?? 0);
    },
  };

  /** the root and the way it looks, off the line it lies along now */
  function seat() { V[RX] = BX[0]; V[RY] = BY[0]; byHand = false; frame(); V[DIR] = Math.atan2(FY[0], FX[0]); }

  function spot(/** @type {number} */ k) {
    for (let e = 1; e >= -1; e -= 2) {
      OUT[3] = SU[k]; OUT[4] = sp.b; surface(e);
      if (OUT[2] <= 0.15) continue;
      const x = Math.floor(OUT[0] - sSize * 0.5 + 0.5), y = Math.floor(OUT[1] - sSize * 0.5 + 0.5), own = at(SU[k]) + 1;
      for (let j = 0; j < sSize; j++) for (let i = 0; i < sSize; i++) mark(x + i, y + j, own, SPOT);
    }
  }
}

// =====================================================================================================
// a bell that beats
// =====================================================================================================

const GLASS = [0x18142e, 0x2c2450, 0x4a3c80, 0x7060b0, 0xa094dc, 0xd8d0fa];
/** the bell's stroke at phase 0..1: a quick squeeze over the first quarter, held for a moment, a slow opening after it */
const squeezeAt = (/** @type {number} */ p) => { const k = p < 0.26 ? p / 0.26 : p < 0.38 ? 1 : (1 - p) / 0.62; return k * k * (3 - 2 * k); };
/** how far a stroke has pushed the bell along, 0..1: fast while it squeezes, drifting back while it opens */
const pushAt = (/** @type {number} */ p) => (p < 0.42 ? 0.5 - 0.5 * Math.cos(Math.PI * p / 0.42) : 0.5 + 0.5 * Math.cos(Math.PI * (p - 0.42) / 0.58));

/**
 * pattern 'glass': a light edge all round, a darker band inside it, a light heart high in the dome, pleats toward the hem. (Steps added at u 0..1 across,
 * v 0 hem .. 1 crown, e px in from the outline.)
 * @param {number} r
 */
const glass = (r) => (/** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ e) => {
  if (e < 1.1) return 2;
  if (r >= 7 && e < 1.1 + r * 0.14) return -1;
  const hx = (u - 0.44) / 0.3, hy = (v - 0.62) / 0.27, h = hx * hx + hy * hy;
  return h < 1 ? (h < 0.4 && r >= 8 ? 2 : 1) : v < 0.34 && r >= 8 && Math.floor(u * Math.round(r * 0.75) + 0.5) & 1 ? 1 : 0;
};

/**
 * A dome over a rim that squeezes and opens, with threads and ribbons that trail its stroke. What a row says; r is half the px across the open bell. What it
 * leaves out makes a plain dome that stands still:
 *   bell     height of the dome / r (0.66) · dome: its shoulders, 1.5 a tent, 2 round, 3 square (1.6; rounder while it squeezes) · skirt: height under the
 *            widest row / r (0.16) · open: width at the hem / the widest (1.06; a balloon 0.25, a church bell 1.4)
 *   colors   coat, dark -> light · rim: one colour, of the beads (the lightest step) · fade: what it goes into as pose.bright falls from 1 to 0, a colour
 *            or one for each step of the coat (coat[0]) · base: middle step of the coat, as in bending
 *   under    the opening seen from below: half its height / r (0.2: you look into the dark inside); below 0 from above; 0 level
 *   hem      [n, depth / r]: n lappets on the near side; a depth below 0: arches between points, as on an umbrella; or (u) => how far it hangs / r, u 0..1
 *            across (none)
 *   hz       strokes a second (0: it stands open and still) · squeeze: share of its width a stroke takes (0.26; the hem gives a little more) · bob: how far
 *            each throws it ahead / r (0.5)
 *   pattern  'glass' · [-1, 2]: steps to add, one after the other across the gores between its ribs · or (u, v, e) => steps: u 0..1 across, v 0 hem .. 1
 *            crown, e px in from the outline: a painted band (none). What comes out 2 steps over the base glows as the strands do
 *   lip      px of light edge along the hem (0) · beads on it (0) · ribs on the near side (0) · hollow: half width / r of a thin middle (0) · ring: of a
 *            ring in it (0)
 *   threads  { n, long: the longest / r (3) } · ribbons { n, long (2.2) } that turn over and over (none). n: a number, or [under 16 px across, under 36, over]
 *   spread   how far the outer ones stand off, radians (0.2) · order 0..1: they move in step (1) · fade: steps darker at the tip (3), as in createWaveStrands
 *            (cloth.js)
 *   lean     the current they stream in, radians from straight down, + to the right. Left out they stream back from the way it goes, or against the heading
 *            you give it; standing still 0.45. The bell tips the other way unless you give it a heading
 *   glow     { emis: 56 }: heart, edge and strands glow, more while it squeezes (none). It lights nothing (emisGI 0): r.addLight at its middle with gi: 0 does
 * @param {{ row: Record<string, any>, size: number, colors: Record<string, any>, k?: number, seed?: number, beat?: number, z?: number, mat?: any, name?: string }} o
 *   size: px across, open · k: the scale of the frame · beat: where in its stroke a take begins (cycles; from the seed, so that neighbours beat apart)
 */
export function rigBeating(o) {
  const q = o.row, UK = o.k ?? 1, r = o.size / 2, seed = o.seed ?? 1, ramp = o.colors.coat ?? GLASS, m = ramp.length, mid = q.base ?? (m <= 4 ? 1 : m <= 6 ? 2 : 3);
  /** how many there are at this size @param {number | number[] | undefined} n */
  const many = (n) => Math.round((typeof n === 'object' ? n[r < 8 ? 0 : r < 18 ? 1 : 2] : n) ?? 0);
  const nT = many(q.threads?.n), nA = many(q.ribbons?.n), tLen = (q.threads?.long ?? 3) * r, aLen = (q.ribbons?.long ?? 2.2) * r;
  const tall = q.bell ?? 0.66, dome = q.dome ?? 1.6, skirt = q.skirt ?? 0.16, mouth = q.open ?? 1.06, under = q.under ?? 0.2, sq = q.squeeze ?? 0.26, hz = q.hz ?? 0, bob = (q.bob ?? 0.5) * r;
  const hollow = q.hollow ?? 0, ring = q.ring ?? 0, wire = r < 18 ? 0.55 : 0.8, ribs = Math.round(q.ribs ?? 0), lip = q.lip ?? 0, beads = Math.round(q.beads ?? 0);
  const paintOf = (/** @type {any} */ p) => (typeof p === 'string' ? wordOf('beating: pattern', p, ['glass']) && glass(r) : Array.isArray(p) ? (/** @type {number} */ u) => p[Math.floor(u * (ribs || p.length)) % p.length] : p ?? null);
  const pattern = paintOf(q.pattern), fade = q.fade ?? 3;
  /** a bell tips against the way its strands stream, by this share of their lean */
  const TIP = 0.45, still = nT + nA > 0 ? 0.45 : 0;
  const gl = q.glow ? { emis: 56, ...q.glow } : null;
  /** how far the hem hangs, px, at 64 places across the near side */
  const hem = q.hem ?? null, HEM = Float64Array.from({ length: 65 }, (_, i) => r * (!hem ? 0 : typeof hem === 'function' ? hem(i / 64) : hem[1] * Math.abs(Math.sin((Math.PI * hem[0] * i) / 64))));

  // ---- tones: a key per step and per part; parts glow by their share ----
  /** @type {number[]} */ const pal = [0], part = [0];
  const tones = (/** @type {number} */ p) => { const k = pal.length; for (let i = 0; i < m; i++) { pal.push(ramp[i]); part.push(p); } return k; };
  const K_BELL = tones(1), K_CORE = tones(2), K_LINE = tones(2), K_LIP = pal.length;
  pal.push(o.colors.rim ?? ramp[m - 1]); part.push(3);
  const st = (/** @type {number} */ k0, /** @type {number} */ s) => k0 + clamp(s, 0, m - 1);
  const dark = o.colors.fade ?? ramp[0], PAL = liveRamp(pal, typeof dark === 'number' ? dark : pal.map((_, i) => dark[Math.min((i - 1 + m) % m, dark.length - 1)])), CLS = Uint8Array.from(part);
  // ---- the painting, asked once for every place it is wanted at: u × v × e, the last in eighths of a px up to 4, then in px. (Asked for
  // every px of every frame it left 26 KB of boxed floats a frame)
  const NU = clamp(Math.ceil(r * 2.4), 16, 64), NV = clamp(Math.ceil(r * 1.6), 12, 64), NE = 48, NEW = -128, PAINT = new Int8Array(pattern ? NU * NV * NE : 0).fill(NEW);
  const ask = (/** @type {number} */ i) => {
    const e = i % NE, v = ((i / NE) | 0) % NV, u = (i / (NE * NV)) | 0;
    return (PAINT[i] = clamp(Math.round(/** @type {any} */ (pattern)((u + 0.5) / NU, (v + 0.5) / NV, e < 32 ? (e + 0.5) / 8 : e - 27.5)), -127, 127));
  };
  const zz = o.z ?? Z.ACTOR, mat = o.mat ?? 0;
  /** share of the glow by part: the bell stays dim enough to be modelled by the light */
  const SHARE = [0, 0.18, 0.6, 1];
  const style = (/** @type {'flat' | 'round'} */ shade) => SHARE.map(() => liveStyle({ z: zz, occ: 0, emis: 0, emisGI: gl ? 0 : null, outline: null, shade, mat }));
  const FLAT = style('flat'), ROUND = style('round');

  // ---- the strands: points in px from the bell's middle ----
  const nodes = Math.max(6, Math.min(24, Math.round(tLen / 3))), T_ = createWaveStrands({ n: Math.max(1, nT), len: tLen, vary: 0.5, nodes, seed }), A_ = createWaveStrands({ n: Math.max(1, nA), len: aLen, vary: 0.3, nodes, seed: seed + 1 });
  /** how they stream; `from` and `to` are written every tick */
  const FLOW = { from: 0, to: 0, bend: 0.45, spread: q.spread ?? 0.2, sway: 0.42, waves: 0.9, order: q.order ?? 1 };
  /** the place of thread i on the rim: radians round it from the middle */
  const LAM = Float64Array.from({ length: Math.max(1, nT) }, (_, i) => (nT > 1 ? (i / (nT - 1) - 0.5) * 2.5 : 0) + (hash2(i, 5, seed) - 0.5) * 0.16);
  /** @type {any[]} */ const chains = [];
  /** to write, any tick: bright 1 as made .. 0 gone, lean. To read: how far it is squeezed, 0..1 */
  const pose = { pulse: 0, bright: 1, lean: q.lean ?? NaN };
  /** its middle, and how far its crown is tipped to the right, radians */
  const V = new Float64Array(3), X_ = 0, Y_ = 1, TILT = 2;
  /** how the strands stream, radians: as told, else against the tilt the page gives the bell */
  const leaning = (/** @type {number | undefined} */ tilt) => (pose.lean === pose.lean ? pose.lean : tilt === undefined ? still : clamp(-tilt / TIP, -1, 1));
  const reach = Math.ceil(Math.max(nT ? tLen : 0, nA ? aLen : 0) * 1.05 + r * Math.max(2, 1.2 * tall, Math.hypot(Math.max(1, mouth), skirt + Math.abs(under) + 0.4)) + bob + 6);
  reserve((2 * reach) ** 2);
  /** live: the strands are chains · byHand: a pose or a heading was set and the strands do not know yet · told: the heading was */
  let ph = 0, live = false, byHand = true, told = false;

  /** the bell at squeeze p, px: half width, height of the dome, from the widest row to the rim, half width there, half height of the
   *  opening; and how round the dome is */
  const FORM = new Float64Array(6);
  function form(/** @type {number} */ p) {
    const R = r * (1 - sq * p), Rm = R * (mouth - 0.25 * sq * p);
    FORM[0] = R; FORM[1] = r * tall * (1 + 0.25 * sq * p); FORM[2] = r * (skirt + 0.15 * sq * p); FORM[3] = Rm; FORM[4] = under * Rm; FORM[5] = dome + 2 * sq * p;
  }

  /** fix the strands to the rim as it is now (form() first), in a bell tilted by cs, sn */
  function fix(/** @type {number} */ cs, /** @type {number} */ sn) {
    const M = FORM[2], Rm = FORM[3], E = FORM[4];
    // the threads from the lower edge, so that the opening stays clear; the ribbons from under the near hem, or hidden by it if seen from above
    for (let i = 0; i < nT; i++) { const x = Rm * Math.sin(LAM[i]) * 0.95, y = M + Math.abs(E) * Math.cos(LAM[i]) - 0.5; T_.rootX[i] = x * cs - y * sn; T_.rootY[i] = x * sn + y * cs; }
    for (let i = 0; i < nA; i++) { const x = Rm * 0.24 * A_.side[i], y = E > 0 ? M - E * 0.9 : M * 0.4; A_.rootX[i] = x * cs - y * sn; A_.rootY[i] = x * sn + y * cs; }
  }

  /** closed form: the strands stream from the rim, and every stroke runs down them */
  function trail(/** @type {number} */ beat, /** @type {number} */ sway) {
    const cs = Math.cos(V[TILT]), sn = Math.sin(V[TILT]), now = hz > 0 ? pushAt(beat - Math.floor(beat)) : 0;
    form(pose.pulse); fix(cs, sn);
    const wide = FORM[3];
    FLOW.from = -V[TILT];
    for (let q = 0; q < 2; q++) {
      const S = q ? A_ : T_, n = q ? nA : nT;
      if (n === 0) continue;
      waveStrandsAt(S, 0, 0, sway + 0.13 * q, FLOW);
      if (hz > 0) for (let j = 1; j < nodes; j++) {
        const v = j / (nodes - 1), p = beat - 0.5 * v, f = p - Math.floor(p), lag = (now - pushAt(f)) * bob * 0.9;
        form(squeezeAt(f)); const out = (FORM[3] - wide) * (1 - 0.4 * v);
        for (let i = 0, k = j; i < n; i++, k += nodes) { const x = out * (q ? 0.24 * S.side[i] : Math.sin(LAM[i])); S.xs[k] += x * cs - lag * sn; S.ys[k] += x * sn + lag * cs; }
      }
    }
  }

  /** one px of a strand */
  function dot(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ key, /** @type {number} */ zb) {
    if (x < 0 || y < 0 || x >= B[2] || y >= B[3]) return;
    const c = y * B[2] + x;
    K[c] = key; ZB[c] = zb; NX[c] = 0; NY[c] = 0;
  }

  /**
   * Strand i of a bundle, from tone s0 at the root to `fade` steps darker at the tip. wide 0: a 1 px thread without doubled
   * corners. wide > 0: a ribbon that wide at its root which turns over and over, light on one face, dark on the other.
   */
  function strand(/** @type {import('./cloth.js').WaveStrands} */ S, /** @type {number} */ i, /** @type {number} */ ox, /** @type {number} */ oy, /** @type {number} */ wide, /** @type {number} */ s0, /** @type {number} */ zb) {
    let qx = 1e9, qy = 1e9, px = 1e9, py = 1e9, lk = 0;
    for (let j = 0; j < nodes - 1; j++) {
      const a = i * nodes + j, x0 = S.xs[a], y0 = S.ys[a], dx = S.xs[a + 1] - x0, dy = S.ys[a + 1] - y0, c = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dy * dy) * 2));
      for (let k = 0; k < c; k++) {
        const v = (j + k / c) / (nodes - 1), x = Math.floor(ox + x0 + dx * (k / c)), y = Math.floor(oy + y0 + dy * (k / c));
        if (x === px && y === py) continue;
        if (wide > 0) {
          const turn = Math.cos(TAU * (1.6 * v + S.own[i]) + 2.2 * Math.sin(TAU * ph)), w = Math.max(1, Math.round((wide * (1 - v) + 0.6) * (0.4 + 0.6 * Math.abs(turn)))), s_ = Math.round(s0 + (turn > 0 ? 0 : -1) - fade * v), x_ = x - (w >> 1), rim_ = turn > 0 ? 0 : w - 1;
          for (let e = 0; e < w; e++) dot(x_ + e, y, st(K_LINE, w > 1 && e === rim_ ? s_ + 1 : s_), zb);
        } else {
          if (px < 1e9 && !(Math.abs(x - qx) === 1 && Math.abs(y - qy) === 1)) { dot(px, py, lk, zb); qx = px; qy = py; }
          lk = st(K_LINE, Math.round(s0 - fade * v));
        }
        px = x; py = y;
      }
    }
  }

  /** the bell: a dome over a rim that is seen from below, from above or level */
  function bell(/** @type {number} */ ox, /** @type {number} */ oy, /** @type {number} */ zb) {
    const cs = Math.cos(V[TILT]), sn = Math.sin(V[TILT]), w = B[2], h = B[3];
    form(pose.pulse);
    const R = FORM[0], H = FORM[1], M = FORM[2], Rm = FORM[3], E = FORM[4], X = FORM[5], sag = Math.abs(E), deepH = 0.86 * (hollow / 0.74) * H, rw = ring * R, flat = Math.max(1.6, 0.14 * H);
    let hang = 0; for (let i = 0; i < 65; i++) if (HEM[i] > hang) hang = HEM[i];
    const low = M + sag + hang, e = Math.ceil(Math.max(R, H, Rm) + low) + 1;
    for (let cy = Math.max(0, Math.floor(oy) - e); cy <= Math.min(h - 1, Math.ceil(oy) + e); cy++) for (let cx = Math.max(0, Math.floor(ox) - e); cx <= Math.min(w - 1, Math.ceil(ox) + e); cx++) {
      const dx = cx + 0.5 - ox, dy = cy + 0.5 - oy, x = dx * cs + dy * sn, y = dy * cs - dx * sn;
      if (y < -H || y > low) continue;
      const k = y < 0 ? y / H : 0, W = y < 0 ? R * Math.sqrt(1 - Math.abs(k) ** X) : R + (Rm - R) * (y < M ? y / M : 1) ** 2;
      if (W < 0.5) continue;
      const v = x / W;
      if (v < -1 || v >= 1) continue;
      const deep = Math.sqrt(1 - v * v), lam = Math.asin(v) / Math.PI + 0.5;       // the meridian, 0..1 over the near half
      const foot = M - E * deep + HEM[(lam * 64) | 0] - y;                          // px up from the near hem
      let key, nx = 0, ny = 0;
      if (foot < 0) {
        // under the near hem you look into the bell, as far as the far hem
        const far = M + E * deep - y;
        if (E <= 0 || far < 0) continue;
        key = lip > 0 && (far < 1 || (1 - Math.abs(v)) * W < 1) ? st(K_CORE, mid + 1) : st(K_BELL, mid - 1);
        nx = Math.round(-0.6 * v * cs * NMAX); ny = Math.round(-0.6 * v * sn * NMAX);
      } else if (foot < lip) key = foot < 1 && beads > 0 && (Math.floor(lam * beads) & 1) === 0 ? K_LIP : st(K_CORE, mid + (foot < 1 && lip > 1 ? 1 : 2));
      else {
        const hx = x / (hollow * R), hy = (y - 0.12 * H) / deepH, thin = hollow > 0 && hx * hx + hy * hy < 1;
        let s = mid + (r >= 16 && (v < -0.86 || v > 0.86) ? 1 : thin ? -1 : 0), core = false;
        if (ring > 0) {
          // (px from the ellipse's line: a ring without gaps at any size)
          const a = x / rw, b = (y + 0.3 * H) / flat, d2 = a * a + b * b, off = (d2 - Math.sqrt(d2)) / Math.max(1e-3, Math.sqrt((a / rw) * (a / rw) + (b / flat) * (b / flat)));
          if (off > -wire && off < wire) { core = true; s = mid + (b > 0 ? 2 : 1); }
        }
        if (ribs > 0 && !core && y > -0.66 * H) {
          const f = lam * ribs, g = Math.abs(f - Math.floor(f) - 0.5);
          if (g < (0.5 * ribs) / (Math.PI * W * Math.max(0.3, deep))) s += thin ? 1 : -1;
        }
        if (r >= 8 && lip > 1 && foot < lip + 1) s = mid - 1;                       // (a thick lip stands off)
        if (pattern) {
          // px in from the outline: the dome's own curve over its slope; under the widest row the side alone
          const ax = Math.abs(x) / R, ay = Math.abs(k), f = 1 - ax * ax - ay ** X, side = (1 - Math.abs(v)) * W;
          const gx = 2 * ax / R, gy = X * ay ** (X - 1) / H, e = y < 0 ? Math.min(side, f / Math.max(1e-3, Math.sqrt(gx * gx + gy * gy))) : side;
          const i = (((lam * NU) | 0) * NV + Math.min(NV - 1, (foot / (foot + y + H) * NV) | 0)) * NE + (e < 4 ? (e * 8) | 0 : Math.min(NE - 1, 28 + (e | 0)));
          s += PAINT[i] !== NEW ? PAINT[i] : ask(i);
          core ||= s >= mid + 2;
        }
        key = st(core ? K_CORE : K_BELL, s);
        const ex = v * (y < 0 ? Math.sqrt(1 - k * k) : 0.95), ey = y < 0 ? k : 0.15;
        nx = Math.round((ex * cs - ey * sn) * NMAX); ny = Math.round((ex * sn + ey * cs) * NMAX);
      }
      const c = cy * w + cx;
      K[c] = key; ZB[c] = zb; NX[c] = nx; NY[c] = ny;
    }
  }

  /** what was set by hand since the last tick, done: the strands hang as the current and its heading say */
  function settle() {
    if (!byHand) return;
    byHand = false; live = false; FLOW.to = leaning(told ? V[TILT] : undefined);
    if (!told) V[TILT] = -TIP * FLOW.to;
    trail(ph, ph);
  }

  /** the whole of it on the sheet @param {number} z */
  function paint(z) {
    settle();
    const rx = Math.round(V[X_]), ry = Math.round(V[Y_]), zb = zToByte(z);
    BB[0] = rx - reach; BB[1] = ry - reach; BB[2] = rx + reach; BB[3] = ry + reach;
    open();
    // (the exact place, not the rounded one: a bell that swells round a rounded root rounds twice and its edges jitter)
    const ox = V[X_] - B[0], oy = V[Y_] - B[1], inside = under > 0;
    for (let k = 0; k < 2; k++) for (let i = k; i < nT; i += 2) strand(T_, i, ox, oy, 0, mid + 1 + k, zb);     // every other one farther off
    if (!inside) for (let i = 0; i < nA; i++) strand(A_, i, ox, oy, r * 0.2, mid + 1, zb);
    bell(ox, oy, zb);
    if (inside) for (let i = 0; i < nA; i++) strand(A_, i, ox, oy, r * 0.2, mid + 1, zb);
  }

  return {
    pose, threads: nT, ribbons: nA, colors: pal.slice(1),
    /** the middle of the bell */
    get x() { return V[X_]; }, set x(v) { V[X_] = v; },
    get y() { return V[Y_]; }, set y(v) { V[Y_] = v; },
    /** where its crown points, 0 right, PI / 2 down */
    looks: () => V[TILT] - Math.PI / 2, turn(/** @type {number} */ a) { const t = a + Math.PI / 2; V[TILT] = t - TAU * Math.round(t / TAU); told = true; byHand = true; },
    /** where it is in its stroke, 0..1, and how much of the stroke there is @param {number} phase @param {number} gain */
    wave(phase, gain) { ph = phase - Math.floor(phase); pose.pulse = squeezeAt(ph) * gain; byHand = true; },
    build: settle,
    /** One tick: the bell is at (x, y), its strands trail after it. */
    step(/** @type {number} */ dt, /** @type {number} */ x, /** @type {number} */ y) {
      const dx = x - V[X_], first = !live;
      ph += dt * hz; ph -= Math.floor(ph);
      pose.pulse = hz > 0 ? squeezeAt(ph) : 0;
      const lean = leaning(undefined), want = -TIP * lean + (first || !(dt > 0) ? 0 : clamp((dx / dt) * 0.02 / UK, -0.6, 0.6));
      V[TILT] += (want - V[TILT]) * (first ? 1 : Math.min(1, dt * 3));
      V[X_] = x; V[Y_] = y - (hz > 0 ? (pushAt(ph) - 0.5) * bob : 0); live = true; byHand = false; told = false;
      form(pose.pulse); fix(Math.cos(V[TILT]), Math.sin(V[TILT]));
      for (let i = 0; i < nT + nA; i++) {
        const S = i < nT ? T_ : A_, k = i < nT ? i : i - nT, ax = V[X_] + S.rootX[k], ay = V[Y_] + S.rootY[k], way_ = clamp(lean + FLOW.spread * S.side[k], -1.3, 1.3);
        if (!chains[i]) chains[i] = createChain(nodes, S.lens[k] / (nodes - 1), { gravity: 34 * UK, drag: 5, maxStretch: 1.02 });
        const c = chains[i];
        c.gravityX = c.gravity * Math.tan(way_);
        if (first) chainReset(c, ax, ay, Math.sin(way_), Math.cos(way_));
        c.ax = ax; c.ay = ay; c.dt = dt;
        c.windX = 7 * UK * Math.sin(TAU * (ph + FLOW.order * 0.07 * S.side[k] + (1 - FLOW.order) * S.own[k]));
        chainVerletStep(c, null, null);
        for (let j = 0, a = k * nodes; j < nodes; j++, a++) { S.xs[a] = c.x[j] - V[X_]; S.ys[a] = c.y[j] - V[Y_]; }
      }
    },
    /** Seamless: the whole pose at time t of a loop of T seconds, at a place { x, y, tilt } or along a closed line. */
    loopAt(/** @type {number} */ t, /** @type {number} */ T, /** @type {any} */ path, laps = 1, phase = 0) {
      const u = (t - Math.floor(t / T) * T) / T, beats = Math.max(1, Math.round(hz * T));
      const b = beats * u + (o.beat ?? hash2(3, 7, seed)); ph = b - Math.floor(b);
      live = false; byHand = false; told = false; pose.pulse = hz > 0 ? squeezeAt(ph) : 0;
      const push = hz > 0 ? (pushAt(ph) - 0.5) * bob : 0;
      if (path.s) {
        let s = laps * u + phase; s = (s - Math.floor(s)) * path.len + push; s -= Math.floor(s / path.len) * path.len;
        HERE[0] = s; hereOn(path); V[X_] = HERE[1]; V[Y_] = HERE[2]; V[TILT] = clamp(HERE[3] * 0.7, -0.6, 0.6);
        // on its way the air or the water comes toward it: they stream back, the more the faster it goes against how fast they sink (12 px/s)
        const v = (laps * path.len) / T, sink = 12 * UK;
        FLOW.to = Math.atan2(sink * Math.tan(pose.lean === pose.lean ? pose.lean : 0) - v * HERE[3], sink + Math.max(0, -v * HERE[4]));
      } else {
        FLOW.to = leaning(path.tilt); V[TILT] = path.tilt ?? -TIP * FLOW.to;
        V[X_] = path.x + push * Math.sin(V[TILT]); V[Y_] = path.y - push * Math.cos(V[TILT]);
      }
      trail(b, Math.max(1, Math.round(beats * 0.5)) * u);
    },
    /** px from the middle to a point of the near hem, u 0..1 across it @param {number} u @param {Float64Array | number[]} out */
    hem(u, out) {
      form(pose.pulse);
      const a = Math.PI * (u - 0.5), cs = Math.cos(V[TILT]), sn = Math.sin(V[TILT]), x = FORM[3] * Math.sin(a), y = FORM[2] - FORM[4] * Math.cos(a) + HEM[Math.round(clamp(u, 0, 1) * 64)];
      out[0] = x * cs - y * sn; out[1] = x * sn + y * cs;
    },
    /** px from the middle to the crown @param {Float64Array | number[]} out */
    crown(out) { form(pose.pulse); out[0] = FORM[1] * Math.sin(V[TILT]); out[1] = -FORM[1] * Math.cos(V[TILT]); },
    /** px from the middle to the tip of a thread or a ribbon, and the way it points @param {boolean} wide @param {number} i @param {Float64Array | number[]} out */
    tip(wide, i, out) { settle(); const S = wide ? A_ : T_, a = i * nodes + nodes - 1; out[0] = S.xs[a]; out[1] = S.ys[a]; out[2] = Math.atan2(S.ys[a] - S.ys[a - 1], S.xs[a] - S.xs[a - 1]); },
    /** the box of its px, [x, y, w, h], were its middle at (x, y) */
    bounds(/** @type {number} */ x, /** @type {number} */ y) { paint(zz); measure(); return [BOX[0] + Math.round(x) - Math.round(V[X_]), BOX[1] + Math.round(y) - Math.round(V[Y_]), BOX[2], BOX[3]]; },
    draw(/** @type {any} */ rr, /** @type {number} */ _x, /** @type {number} */ _y, z = zz, name = o.name) {
      const bright = clamp(pose.bright, 0, 1);
      if (!(bright > 0)) return;
      paint(z);
      if (gl) for (let i = 1; i < 4; i++) FLAT[i].emis = ROUND[i].emis = Math.round(gl.emis * SHARE[i] * (0.55 + 0.45 * pose.pulse) * bright);
      emit(rr.batch, PAL.set(bright), CLS, FLAT, ROUND);
      if (name) report(name, rr.time ?? 0);
    },
  };
}
