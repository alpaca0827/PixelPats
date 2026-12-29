// @ts-check
// live/gear — running gear: the px of a wheel that has a body, and the rods that hang on its crank pin.
//
//   createRotor({ preset: 'mill', x, y, r: 55, colors: WOOD, trim: IRON })   live/movers.js: the kit that turns a wheel.
//                          Its look 'heavy' is drawn from here; the options of that look are the WHEEL ROW below. By name:
//                          mill, buckets (water wheels), cart, driver (a locomotive's), helm, bicycle, tyre, disc, cog, crank
//   createRod(o)           a bar over the pins of several wheels, or from one pin to a head that slides or an arm that swings
//   bakeWheel(row)         the pictures alone: { steps, at(k), pinAt(k, out) }, for a kit of your own
//
// WHEEL ROW. A size under 1 is a share of the radius `r` (at least 1 px), from 1 up it is px; a `tone` is 0..1 of
// the ramp `colors`, or of the second ramp `trim` where the part says `trim: true` (tyre, bands, pins).
//   r        (14) px from the hub's px to the last px of the rim: the wheel is 2 r + 1 px across
//   rim      (3) its width, or rings from the outside in: [{ w, tone .5, trim, form 'bevel', boards 0, open }]. form: 'bevel' (flat
//            with two edges), 'round' (a tyre, a tube), 'flat'. boards: made of so many planks, with joints that turn
//            with it. open: a gap one sees through. 0 = none
//   blades   (8) spokes, `th` (2) px wide, [hub, rim] = tapered, `spokeTone` (.6)
//   cogs     bars across the rim: { n, out 3, in 0, w 2, skew 0, tone .4, trim, knob 0 }: from `in` px inside its outer edge to `out` px
//            beyond it, leaned by `skew` degrees, with a round end of `knob` px. Paddles and buckets, teeth, tyre lugs, the grips of a helm
//   disc     tone of a plate behind the spokes (none: one sees through)
//   hub      (2) 2 hub - 1 px wide, `hubTone` (.8), `hubTrim`; its cap is a step lighter
//   pin      (0) px from the hub to the crank pin, on the first spoke's line; `pinSize` (1: 3 px wide), `arm` (0) px of the web from hub to pin
//   weight   (0) how deep the balance weight opposite the pin reaches in from the rim
//   light    ([-.6, -.8]) toward the key: faces that look there are a step lighter, those that look away a step darker, and what
//            lies under a nearer part a step darker; null = none. Every px also carries its normal, so lamps shade it
//   squash   (1) under 1: turned away from the viewer · steps  pictures in a full turn (0 = one per px the rim moves, 128 different ones at most)
//   seed     which boards are lighter
//
// The rim stands still while the wheel turns (its circles are the same px in every picture): only joints, spokes, cogs, weight and
// pin move, so nothing crawls. A spoke keeps a whole number of px across at every angle. A picture is worked out when it is
// first shown and kept (0.1 ms at r 18, 0.3 ms at r 54); prepare() makes them all. A wheel that looks the same after
// a part of a turn keeps the pictures of that part only.

import { hash2 } from '../core/rng.js';
import { takes } from '../core/options.js';
import { makeStyle, LINE_STRIDE } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';
import { onPlane } from './core.js';

/** @typedef {import('./core.js').LiveKit} LiveKit @typedef {import('./core.js').LiveCtx} LiveCtx
 * @typedef {{ w?: number, tone?: number, trim?: boolean, form?: 'bevel'|'round'|'flat', boards?: number, open?: boolean }} RimRing
 * @typedef {{ n: number, out?: number, in?: number, w?: number, skew?: number, tone?: number, trim?: boolean, knob?: number }} Cogs
 * @typedef {{ r?: number, rim?: number | ReadonlyArray<RimRing>, blades?: number, th?: number | ArrayLike<number>, spokeTone?: number,
 *   spokeTrim?: boolean, cogs?: Cogs, disc?: number, hub?: number, hubTone?: number, hubTrim?: boolean, pin?: number, pinSize?: number,
 *   arm?: number, weight?: number, light?: ArrayLike<number> | null, squash?: number, steps?: number, seed?: number,
 *   colors?: number[], trim?: number[] }} WheelRow
 * @typedef {{ n: number, x: Int16Array, y: Int16Array, w: Int16Array, h: Int16Array, c: Int32Array, q: Uint16Array }} WheelPicture
 *   runs of px from the hub's px, each with one colour and one normal (as Batch.facet takes them) */

const TAU = Math.PI * 2, GREYS = [0x2c2c2c, 0x4a4a4a, 0x6c6c6c, 0x909090], PICTURES = 128, FLAT = 128 | (128 << 8);
// what a px belongs to, in the order they are laid on each other
const PLATE = 1, COG = 2, SPOKE = 3, WEIGHT = 4, RIM = 5, HUB = 6, ARM = 7, PIN = 8;
const gcd = (/** @type {number} */ a, /** @type {number} */ b) => { while (b) { const t = a % b; a = b; b = t; } return a; };
/** a size of a row in whole px */
const size = (/** @type {number | undefined} */ v, /** @type {number} */ d, /** @type {number} */ r) => { const q = v ?? d; return q <= 0 ? 0 : Math.max(1, Math.round(q < 1 ? q * r : q)); };

const BAKE_WHEEL_OPTIONS = takes('bakeWheel', 'r rim blades th spokeTone spokeTrim cogs disc hub hubTone hubTrim pin pinSize arm weight light squash steps seed colors trim', '',
  { cogs: 'n out in w skew tone trim knob' });

/**
 * The pictures of a wheel (the head of this file), one for every step of its turn, each made when it is first asked for.
 * @param {WheelRow} o
 */
export function bakeWheel(o) {
  BAKE_WHEEL_OPTIONS(o);
  const r = Math.max(2, Math.round(o.r ?? 14)), sq = Math.max(0.05, Math.min(1, o.squash ?? 1)), seed = o.seed ?? 0;
  const main = o.colors && o.colors.length ? o.colors : GREYS, trim = o.trim && o.trim.length ? o.trim : main, na = main.length, nt = trim.length;
  const px = (/** @type {number | undefined} */ v, /** @type {number} */ d) => size(v, d, r);
  // rings from the outside in, as radii that end between two px: every circle is the clean one
  const rows = typeof o.rim === 'object' && o.rim ? o.rim : [{ w: o.rim ?? 3 }];
  /** @type {Array<{ a: number, b: number, form: number, boards: number, open: boolean, key: number, trim: boolean }>} */ const rings = [];
  let edge = r;
  for (const q of rows) {
    const w = Math.min(edge, px(q.w, 0));
    if (!w) continue;
    rings.push({ a: edge - w, b: edge, form: q.form === 'round' ? 2 : q.form === 'flat' ? 0 : 1, boards: Math.max(0, Math.round(q.boards ?? 0)), open: !!q.open, key: toneOf(q.tone ?? 0.5, !!q.trim), trim: !!q.trim });
    edge -= w;
  }
  const n = Math.max(0, Math.round(o.blades ?? 8)), th = typeof o.th === 'object' && o.th ? o.th : [o.th ?? 2, o.th ?? 2], w0 = px(th[0], 2), w1 = px(th[1], 2);
  const C = o.cogs && o.cogs.n > 0 ? o.cogs : null, cOut = C ? size(C.out, 3, r) : 0, cIn = C ? size(C.in, 0, r) : 0, cw = C ? px(C.w, 2) : 0, knob = C ? size(C.knob, 0, r) : 0;
  const hub = o.hub === 0 ? 0 : px(o.hub, 2), pin = o.pin ? Math.min(r, px(o.pin, 0)) : 0, pinR = pin ? px(o.pinSize, 1) : 0, arm = o.arm ? px(o.arm, 0) : 0, weight = o.weight ? px(o.weight, 0) : 0;
  const L = o.light === null ? null : o.light ?? [-0.6, -0.8], ll = L ? Math.hypot(L[0], L[1]) || 1 : 1, lx = L ? L[0] / ll : 0, ly = L ? L[1] / ll : 0;
  // how much of a turn brings the same picture back
  let sym = 0;
  if (n) sym = gcd(n, sym);
  if (C) sym = gcd(Math.round(C.n), sym);
  for (const q of rings) if (q.boards && !q.open) sym = gcd(q.boards, sym);
  if (!sym || pin || weight) sym = 1;
  const M = r + cOut + knob + 1, mx = Math.ceil((M + 1) * sq) + 1, W = mx * 2 + 1, H = M * 2 + 1;
  const still = !n && !C && !pin && !weight && !rings.some((q) => q.boards), per = still ? 1 : Math.min(PICTURES, Math.max(1, o.steps && o.steps > 0 ? Math.ceil(Math.round(o.steps) / sym) : Math.ceil((TAU * (r + cOut)) / sym)));
  const steps = per * sym;
  // the board a px of a ring is on turns with the wheel; everything else about a ring stands still
  const part = new Uint8Array(W * H), tone = new Int8Array(W * H), ramp = new Uint8Array(W * H), nrm = new Uint16Array(W * H), ang = new Float32Array(W * H), ring = new Int8Array(W * H).fill(-1);
  for (let y = -M, i = 0; y <= M; y++) for (let x = -mx; x <= mx; x++, i++) {
    ang[i] = Math.atan2(y, x / sq);
    for (let k = 0; k < rings.length; k++) if (inside(x, y, rings[k].b) && !inside(x, y, rings[k].a)) { ring[i] = k; break; }
  }
  /** a tone 0..1 as a step of its ramp */
  function toneOf(/** @type {number} */ t, /** @type {boolean} */ second) { return Math.max(0, Math.min((second ? nt : na) - 1, Math.round(t * ((second ? nt : na) - 1)))); }
  /** is the px within the circle that ends after radius q? (seen at an angle its sides keep a px of width at least) */
  function inside(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ q) {
    if (q <= 0) return false;
    const R = q + 0.5;
    if (sq === 1) return x * x + y * y <= R * R;
    const rx = q >= r ? R * sq : Math.min(R * sq, (r + 0.5) * sq - Math.max(1, (r - q) * sq));
    return rx > 0 && (x * x) / (rx * rx) + (y * y) / (R * R) <= 1;
  }
  const put = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ p, /** @type {number} */ t, /** @type {boolean} */ second, /** @type {number} */ nx, /** @type {number} */ ny) => {
    if (x < -mx || x > mx || y < -M || y > M) return;
    const i = (y + M) * W + x + mx, s = nx * lx + ny * ly;
    part[i] = p; ramp[i] = second ? 1 : 0; tone[i] = t + (s > 0.3 ? 1 : s < -0.3 ? -1 : 0);
    nrm[i] = (128 + Math.round(Math.round(nx * 4) * 31.75)) | ((128 + Math.round(Math.round(ny * 4) * 31.75)) << 8);
  };
  /**
   * A straight bar from (x0, y0) to (x1, y1), wa px wide there and wb here: as many whole px across every row (or column) as
   * its width comes to at that slant, so its edges are clean lines at every angle. on: only px that belong to this part.
   */
  const bar = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ wa, /** @type {number} */ wb, /** @type {number} */ p, /** @type {number} */ t, /** @type {boolean} */ second, on = 0) => {
    const dx = x1 - x0, dy = y1 - y0, len = Math.sqrt(dx * dx + dy * dy);
    if (len < 1e-6) return;
    const c = dx / len, s = dy / len, flat = Math.abs(c) >= Math.abs(s), lead = flat ? c : s, a0 = flat ? x0 : y0, a1 = flat ? x1 : y1, b0 = flat ? y0 : x0, slope = flat ? s / c : c / s;
    const lo = Math.round(Math.min(a0, a1)), hi = Math.round(Math.max(a0, a1));
    for (let a = lo; a <= hi; a++) {
      const u = Math.max(0, Math.min(1, (a - a0) / (a1 - a0 || 1))), w = Math.max(1, Math.round((wa + (wb - wa) * u) / Math.abs(lead))), mid = b0 + slope * (a - a0), first = Math.floor(mid - w / 2) + 1;
      for (let k = 0; k < w; k++) {
        const x = flat ? a : first + k, y = flat ? first + k : a, e = w === 1 ? 0 : k === 0 ? -1 : k === w - 1 ? 1 : 0;
        if (on && !(Math.abs(x) <= mx && Math.abs(y) <= M && part[(y + M) * W + x + mx] === on)) continue;
        // (across the bar: its first px is on the upper side of a level bar, on the left of an upright one)
        put(x, y, p, t, second, flat ? -s * e * 0.7 * (c < 0 ? -1 : 1) : e * 0.7 * Math.abs(s), flat ? e * 0.7 * Math.abs(c) : -c * e * 0.7 * (s < 0 ? -1 : 1));
      }
    }
  };
  const disc = (/** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ q, /** @type {number} */ p, /** @type {number} */ t, /** @type {boolean} */ second) => {
    for (let y = -q; y <= q; y++) for (let x = -q; x <= q; x++) {
      const d = Math.sqrt(x * x + y * y);
      if (d <= q + 0.5) put(cx + x, cy + y, p, t, second, d > q - 1 && q > 0 && d > 0 ? (x / d) * 0.7 : 0, d > q - 1 && q > 0 && d > 0 ? (y / d) * 0.7 : 0);
    }
  };
  /** @type {Array<WheelPicture | null>} */ const pictures = new Array(per).fill(null);
  const pinPx = new Int16Array(steps * 2), inner = edge;
  for (let k = 0; k < steps; k++) { const a = (k / steps) * TAU; pinPx[k * 2] = Math.round(Math.cos(a) * pin * sq); pinPx[k * 2 + 1] = Math.round(Math.sin(a) * pin); }

  /** @param {number} k @returns {WheelPicture} */
  const draw = (k) => {
    const th0 = (k / steps) * TAU;
    part.fill(0);
    if (o.disc !== undefined) { const t = toneOf(o.disc, false); for (let y = -M, i = 0; y <= M; y++) for (let x = -mx; x <= mx; x++, i++) if (inside(x, y, inner)) put(x, y, PLATE, t, false, 0, 0); }
    if (C) {
      const nc = Math.round(C.n), lean = ((C.skew ?? 0) * Math.PI) / 180, t = toneOf(C.tone ?? 0.4, !!C.trim);
      for (let i = 0; i < nc; i++) {
        const a = th0 + (i / nc) * TAU, b = a + lean, r0 = r - cIn, r1 = r + cOut;
        bar(Math.cos(a) * r0 * sq, Math.sin(a) * r0, Math.cos(b) * r1 * sq, Math.sin(b) * r1, cw, cw, COG, t, !!C.trim);
        if (knob) disc(Math.round(Math.cos(b) * r1 * sq), Math.round(Math.sin(b) * r1), knob, COG, t, !!C.trim);
      }
    }
    const st = toneOf(o.spokeTone ?? 0.6, !!o.spokeTrim);
    for (let i = 0; i < n; i++) { const a = th0 + (i / n) * TAU, c = Math.cos(a), s = Math.sin(a), q = inner + 0.5; bar(0, 0, c * q * sq, s * q, w0, w1, SPOKE, st, !!o.spokeTrim); }
    if (weight) {
      const c = Math.cos(th0), s = Math.sin(th0), cut = inner - weight, t = toneOf(o.spokeTone ?? 0.6, !!o.spokeTrim);
      for (let y = -M; y <= M; y++) for (let x = -mx; x <= mx; x++) {
        const d = -((x / sq) * c + y * s) - cut;
        if (d >= 0 && inside(x, y, inner)) put(x, y, WEIGHT, t, !!o.spokeTrim, d < 1 ? c * 0.6 : 0, d < 1 ? s * 0.6 : 0);
      }
    }
    for (let y = -M, i = 0; y <= M; y++) for (let x = -mx; x <= mx; x++, i++) {
      const j = ring[i];
      if (j < 0 || rings[j].open) continue;
      const q = rings[j], X = x / sq, d = Math.sqrt(X * X + y * y) || 1, w = q.b - q.a, mid = (q.a + q.b + 1) / 2, across = (d - mid) / (w / 2);
      const f = q.form === 0 ? 0 : q.form === 2 ? across * 0.9 : w < 3 ? (w === 1 ? 0.6 : across > 0 ? 0.7 : -0.7) : d > q.b - 0.5 ? 0.7 : d < q.a + 1.5 ? -0.7 : 0;
      let t = q.key;
      if (q.boards) { const v = ang[i] - th0, h = hash2(((Math.floor((v / TAU) * q.boards) % q.boards) + q.boards) % q.boards, j, seed); if (h < 0.3) t--; else if (h > 0.8) t++; }
      put(x, y, RIM, t, q.trim, (X / d) * f, (y / d) * f);
    }
    for (const q of rings) if (q.boards && !q.open) for (let i = 0; i < q.boards; i++) {
      const a = th0 + (i / q.boards) * TAU, c = Math.cos(a), s = Math.sin(a), first = q.a + 1;
      bar(c * first * sq, s * first, c * q.b * sq, s * q.b, 1, 1, RIM, q.key - 2, q.trim, RIM);
    }
    if (hub) {
      const t = toneOf(o.hubTone ?? 0.8, !!o.hubTrim), q = hub - 1;
      for (let y = -q; y <= q; y++) for (let x = -q; x <= q; x++) {
        const d = Math.sqrt(x * x + y * y);
        if (d <= q + 0.5 && Math.abs(x) <= Math.max(1, q * sq + 0.5)) put(x, y, HUB, q >= 2 && d <= q / 2 ? t + 1 : t, !!o.hubTrim, d > q - 1 && q > 1 ? (x / d) * 0.7 : 0, d > q - 1 && q > 1 ? (y / d) * 0.7 : 0);
      }
    }
    if (pin) {
      const X = pinPx[k * 2], Y = pinPx[k * 2 + 1];
      if (arm) bar(0, 0, X, Y, arm + 1, arm, ARM, st, !!o.spokeTrim);
      disc(X, Y, pinR + (arm ? 0 : 1), ARM, st, !!o.spokeTrim);
      disc(X, Y, pinR - (pinR > 1 ? 1 : 0), PIN, toneOf(1, true), true);
    }
    // what lies under a nearer part, on the side the light comes from, is in its shade
    const sx = lx > 0.3 ? 1 : lx < -0.3 ? -1 : 0, sy = ly > 0.3 ? 1 : ly < -0.3 ? -1 : 0;
    if (sx || sy) for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x, p = part[i];
      if (p && p !== PIN && p !== HUB && ((sx && part[i + sx] > p) || (sy && part[i + sy * W] > p))) tone[i]--;
    }
    return runsOf();
  };
  const OX = new Int16Array(W), OW = new Int16Array(W), OI = new Int32Array(W);
  /** the px as runs of one colour and one normal; a run that the next row repeats grows down */
  const runsOf = () => {
    const [X, Y, RW, RH, K, Q] = /** @type {number[][]} */ ([[], [], [], [], [], []]);
    let open = 0;
    for (let y = 0; y < H; y++) {
      let now = 0;
      for (let x = 0; x < W;) {
        const i = y * W + x;
        if (!part[i]) { x++; continue; }
        const T = ramp[i] ? trim : main, c = T[Math.max(0, Math.min(T.length - 1, tone[i]))], q = nrm[i];
        let e = x + 1;
        for (; e < W; e++) { const j = i + e - x, U = ramp[j] ? trim : main; if (!part[j] || nrm[j] !== q || U[Math.max(0, Math.min(U.length - 1, tone[j]))] !== c) break; }
        let on = -1;
        for (let a = 0; a < open; a++) if (OX[a] === x && OW[a] === e - x && K[OI[a]] === c && Q[OI[a]] === q && Y[OI[a]] + RH[OI[a]] === y - M) { on = OI[a]; break; }
        if (on >= 0) RH[on]++; else { on = X.length; X.push(x - mx); Y.push(y - M); RW.push(e - x); RH.push(1); K.push(c); Q.push(q); }
        NX[now] = x; NW[now] = e - x; NI[now++] = on;
        x = e;
      }
      for (let a = 0; a < now; a++) { OX[a] = NX[a]; OW[a] = NW[a]; OI[a] = NI[a]; }
      open = now;
    }
    return { n: X.length, x: Int16Array.from(X), y: Int16Array.from(Y), w: Int16Array.from(RW), h: Int16Array.from(RH), c: Int32Array.from(K), q: Uint16Array.from(Q) };
  };
  const NX = new Int16Array(W), NW = new Int16Array(W), NI = new Int32Array(W);
  const B = {
    /** pictures in a full turn */ steps,
    /** after this share of a turn it looks the same: 1 / sym */ sym,
    /** px it reaches from the hub, sideways and up */ reach: [mx, M], r, pin,
    /** the picture of step k (any whole number) @param {number} k @returns {WheelPicture} */
    at(k) { const i = ((k % per) + per) % per; return pictures[i] || (pictures[i] = draw(i)); },
    /** px from the hub to the crank pin at step k → out[0], out[1] @param {number} k @param {Float32Array | Int32Array | number[]} out */
    pinAt(k, out) { const i = (((k % steps) + steps) % steps) * 2; out[0] = pinPx[i]; out[1] = pinPx[i + 1]; return out; },
    /** make every picture now */
    prepare() { for (let i = 0; i < per; i++) B.at(i); return B; },
  };
  return B;
}

// ---- rods ---------------------------------------------------------------------------------------------------------

const S = LINE_STRIDE;

const ROD_OPTIONS = takes('createRod', 'pins len guide swing w boss head colors z front plane');

/**
 * A ROD that hangs on crank pins and is where they are, every tick, whatever turns them.
 *   createRod({ pins: [w1, w2, w3], colors: STEEL })                       the coupling rod of a row of wheels
 *   createRod({ pins: [w2], len: 44, guide: [90, 120, 1, 0], colors })     to a head that runs on a line: a piston, a saw, a needle
 *   createRod({ pins: [w], len: 30, swing: [140, 60, 26], colors })        to the end of an arm that swings: a pump beam, a treadle
 * `pins`: kits with pin(out) (createRotor) or tip(out) (a part), or functions out => {}, in the order the bar joins them. `guide` [x, y, dx, dy]:
 * a point of the line and the way from the crank to the head; `swing` [x, y, r, side (1)]: the pivot, the arm's length, and which of the two
 * places that fit. `len` (0: the distance at the start) px from the last pin to that far end. A rod too short to reach points at it.
 * tip(out) is the far end, so life.attach(piston, rod) rides it; `angle` is the way the swinging arm points, radians; moveTo(x, y) puts the guide or
 * the pivot there, so a vehicle can carry it (add or carry the rod AFTER the wheels). `w` (2) px across, its upper px lighter; `boss` (1) px a
 * joint is wider on each side, 0 = none; `head` [w, h] px of the block at the far end (none under `pins` alone).
 * @param {{ pins: any[], len?: number, guide?: ArrayLike<number>, swing?: ArrayLike<number>, w?: number, boss?: number, head?: ArrayLike<number>,
 *   colors?: number[], z?: number, front?: number, plane?: import('./core.js').PlaneOpts | import('./core.js').Plane }} o
 * @returns {LiveKit & { tip: (out: any) => any, angle: number, moveTo: (x: number, y: number) => void, always: boolean }}
 */
export function createRod(o) {
  ROD_OPTIONS(o);
  const pins = o && o.pins ? Array.from(o.pins) : [], far = o && (o.guide || o.swing) ? 1 : 0, n = pins.length + far;
  if (n < 2) throw new Error('createRod: `pins` needs two kits with pin(out), or one and a `guide` or a `swing`');
  const read = pins.map((k, i) => {
    const f = typeof k === 'function' ? k : k && typeof k.pin === 'function' ? k.pin : k && typeof k.tip === 'function' ? k.tip : null;
    if (!f) throw new Error(`createRod: pins[${i}] has no pin(out) or tip(out)`);
    return f;
  });
  const ramp = o.colors ?? GREYS, tone = (/** @type {number} */ t) => ramp[Math.max(0, Math.min(ramp.length - 1, Math.round(t * (ramp.length - 1))))];
  const w = Math.max(1, Math.round(o.w ?? 2)), boss = Math.max(0, Math.round(o.boss ?? 1)), hw = o.head ? o.head[0] | 0 : far ? w + 2 : 0, hh = o.head ? o.head[1] | 0 : far ? w + 2 : 0;
  const G = new Float64Array(4), P = new Float32Array(n * 2), O = new Float32Array(2), A = new Float64Array(2), bounds = new Float32Array(4), stat = new Float32Array(2);
  const base = o.guide ?? o.swing ?? [0, 0], side = o.swing && base[3] < 0 ? -1 : 1, last = (pins.length - 1) * 2;
  G[0] = base[0]; G[1] = base[1];
  if (o.guide) { const l = Math.hypot(base[2] ?? 1, base[3] ?? 0) || 1; G[2] = (base[2] ?? 1) / l; G[3] = (base[3] ?? 0) / l; }
  const nl = (n - 1) * w, lb = new Float32Array(nl * S), pass = (o.front ?? 0) >= 0.5 ? 1 : 0;
  const ST = makeStyle({ z: o.z ?? Z.PROP - 0.03, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat' });
  const cw = [tone(1), tone(0.6), tone(0.25)], cBoss = tone(0.45), cPin = tone(1);
  const LEN = 1;                                              // A[0] the arm's angle, A[1] the length of the free rod
  const solve = () => {
    for (let i = 0; i < read.length; i++) { read[i](O); P[i * 2] = O[0]; P[i * 2 + 1] = O[1]; }
    if (far) {
      const x = P[last], y = P[last + 1], gx = G[0], gy = G[1];
      let hx = gx, hy = gy;
      if (o.guide) {
        const ax = x - gx, ay = y - gy, along = ax * G[2] + ay * G[3], off = ax * G[3] - ay * G[2];
        const reach = Math.sqrt(Math.max(0, A[LEN] * A[LEN] - off * off));
        hx = gx + G[2] * (along + reach); hy = gy + G[3] * (along + reach);
      } else {
        const r = base[2], dx = x - gx, dy = y - gy, d = Math.max(1e-6, Math.sqrt(dx * dx + dy * dy)), q = Math.max(-r, Math.min(r, (r * r - A[LEN] * A[LEN] + d * d) / (2 * d)));
        const h = Math.sqrt(Math.max(0, r * r - q * q)) * side;
        hx = gx + (dx * q - dy * h) / d; hy = gy + (dy * q + dx * h) / d;
        A[0] = Math.atan2(hy - gy, hx - gx);
      }
      P[n * 2 - 2] = Math.round(hx); P[n * 2 - 1] = Math.round(hy);
    }
    let x0 = P[0], y0 = P[1], x1 = x0, y1 = y0;
    for (let i = 1; i < n; i++) {
      const ax = P[i * 2 - 2], ay = P[i * 2 - 1], bx = P[i * 2], by = P[i * 2 + 1], level = Math.abs(bx - ax) >= Math.abs(by - ay);
      if (bx < x0) x0 = bx; if (bx > x1) x1 = bx; if (by < y0) y0 = by; if (by > y1) y1 = by;
      for (let k = 0; k < w; k++) {
        const j = ((i - 1) * w + k) * S, e = k - (w >> 1) + 0.5;
        lb[j] = ax + (level ? 0.5 : e); lb[j + 1] = ay + (level ? e : 0.5); lb[j + 2] = bx + (level ? 0.5 : e); lb[j + 3] = by + (level ? e : 0.5);
        lb[j + 4] = 1; lb[j + 5] = w === 1 ? cw[1] : k === 0 ? cw[0] : k === w - 1 && w > 2 ? cw[2] : cw[1];
      }
    }
    const m = w + boss + Math.max(hw, hh) + 1;
    bounds[0] = x0 - m; bounds[1] = y0 - m; bounds[2] = x1 - x0 + m * 2 + 1; bounds[3] = y1 - y0 + m * 2 + 1;
  };
  A[LEN] = o.len ?? 0;
  if (far && !(A[LEN] > 0)) { read[read.length - 1](O); A[LEN] = Math.max(1, o.guide ? Math.hypot(O[0] - G[0], O[1] - G[1]) : Math.hypot(O[0] - G[0], O[1] - G[1])); }
  solve();
  return onPlane(/** @type {any} */ ({
    kind: 'rod', bounds, count: n - 1, reactive: false, stat, always: true,
    /** the way the swinging arm points, radians */
    get angle() { return A[0]; },
    /** the far end (the last pin, the head) → out @param {Float32Array | number[]} out */
    tip(out) { out[0] = P[n * 2 - 2]; out[1] = P[n * 2 - 1]; return out; },
    /** the guide's point, or the pivot, is there now @param {number} x @param {number} y */
    moveTo(x, y) { if (far) { G[0] = x; G[1] = y; } solve(); },
    /** @param {number} _dt @param {LiveCtx} _ctx */
    update(_dt, _ctx) { const x = P[0], y = P[1]; solve(); stat[0] = Math.abs(P[0] - x) + Math.abs(P[1] - y); },
    /** @param {any} b @param {LiveCtx} _ctx @param {0|1} ps */
    draw(b, _ctx, ps) {
      if (ps !== pass) return;
      b.style(ST);
      b.lines(lb, nl);
      const e = w + boss * 2, up = (w >> 1) + boss;
      for (let i = 0; i < pins.length; i++) {
        if (boss) b.rect(P[i * 2] - up, P[i * 2 + 1] - up, e, e, cBoss);
        b.rect(P[i * 2] - (w >> 1), P[i * 2 + 1] - (w >> 1), w, w, cPin);
      }
      if (hw > 0 && hh > 0) { const x = P[n * 2 - 2] - (hw >> 1), y = P[n * 2 - 1] - (hh >> 1); b.rect(x, y, hw, hh, cw[1]); b.rect(x, y, hw, 1, cw[0]); }
    },
    reset() { stat[0] = stat[1] = 0; solve(); },
  }), o.plane, G);
}
