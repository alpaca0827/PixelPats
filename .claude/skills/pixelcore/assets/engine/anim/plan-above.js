// @ts-check
// anim/plan-above — THE DRAWING OF body/fromAbove.js: a row of numbers becomes round masses, each pose at each heading a stamp. createBody
// ({ built: fromAbove() }) is the call; its card has the options, how it goes and what it hands out. This is what a ROW holds.
//
//   const NEWT = { ...MOUSE, wave: { amp: 0.1, k: 0.8, head: 0.1 }, parts: {}, … };            // copy the nearest and change what you measure
//   createBody({ built: fromAbove(), row: [FROG, { colors: { coat: OLIVE }, marks: [] }], size: 26 });                 // or lay your numbers over it
//
// A ROW   Lengths are shares of the size, nose to rump, places [x ahead of the middle, y to its side, z over the ground], angles degrees from
// straight ahead (0) by the side (90) to straight back (180). Pairs are written once, for one side.
//   trunk     [[x, half width, height of the back], …] from the nose (0.5) to the rump (-0.5) · flat .6: how flat its slices are
//   colors    { coat: dark → light, … } · base: ramp step of the body (the middle) · mat how it answers light
//   neck .2   share of the length that turns with the head · look 24: degrees it turns
//   parts     { name: { at, to, r: radius or [r0, r1], flat, ramp, base, pair, soft, head, core: { r, ramp | color, at } } }  a head, an
//             ear, an eye, a wing case. pair: on both sides · soft: melts into the trunk, else a dark line parts them · head: goes
//             with the head (pose.look) · core: what is inside, a pupil, the skin of an ear; never under 1 px
//   limbs     { name: { at: [x, y], len: [2 or 3 bones], r: [radius at each joint], ramp, toes: { n, len, spread, r, web, ramp } } }  pairs
//             form instead of r: [[t, ahead, behind], …] the flesh on either side of the bone (ahead: the head's side of one that points out),
//             t 0 the hip, 1, 2, 3 the joints: a thigh, a knee, a thin ankle · web 0 .. 1: skin between the toes, share of their length
//   tail      { at: x, len, r: [[t, radius], …], ramp, curl: degrees at its tip, sway }
//   fins      { name: { at: [x, y, z], len, half: [[t, half width], …], lean, ramp, rays, pair } }  thin and flat: a fin, an open wing
//   marks     [{ on: names, s: [from, to], v: [from, to], ramp, step, spots: [[s, v, r], …], bars: { every, duty }, mottle: { cell, share } }]
//             s 0 .. 1 along a part, v 0 its middle line .. 1 its rim (a pair of fins: 0 the front edge .. 1 the back); painted in this order
//   poses     { rest: { limb: [angle of each bone], fin: angle or [angle, share of its length], tail: curl, long, wide, low }, … }  the
//             same names for any number of poses; what one leaves out is as in `rest`
//   moves     rest { hz, wave }      · what it does between two frames of nothing
//             step { stride, duty .6, sway }   px of ground a cycle covers, in lengths; limbs step in turn, corner by corner, and a foot
//                                      that stands keeps its place on the ground
//             leap { keys: [[u, pose], …], high, off, down, long }   it leaves the ground at u = off and lands at `down`; long: times the
//                                      seconds it takes by itself: a landing wants poses of its own between stretched and folded
//             swim { keys, stride, wave }
//   wave      { amp, k, head }: the spine bends: share of the length at the tail, waves along it, share of that at the head
//   A move that a row lacks is drawn as `step`, or `rest` where it has no legs.
//
// LIMITS   Stamps are built when first seen, 0.05 to 0.4 ms each, 8 or 12 to a move and heading. Deterministic; step() and draw() allocate nothing else.

import { liveStyle } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';
import { TAU } from '../core/math.js';
import { hash2 } from '../core/rng.js';
import { styled } from '../core/style.js';
import { drawStamp } from '../body/stamps.js';
import { lineAt, linePoint } from '../path/shared.js';
import { actorBox } from './sheet.js';

const RAD = Math.PI / 180, even = (/** @type {number} */ v) => (v < 0 ? -Math.round(-v) : Math.round(v)), clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => (v < a ? a : v > b ? b : v);
const MODES = ['rest', 'step', 'leap', 'swim'], FRAMES = [12, 8, 20, 12];

/** @typedef {{ mode: 'rest' | 'step' | 'leap' | 'swim', phase: number, heading: number, look: number, blink: number, lift: number }} AbovePose */
/** @typedef {import('../body/stamps.js').Stamp & { runs: Int8Array, places: Record<string, number[]> }} AboveStamp   runs: [x, y, w, h, …] of the outline */

/** a smooth line through [t, value, …] rows, t rising or falling @param {number[][]} P @param {number} t @param {number} k */
function curve(P, t, k) {
  const n = P.length, up = P[n - 1][0] >= P[0][0];
  let i = 0; while (i < n - 2 && (up ? t > P[i + 1][0] : t < P[i + 1][0])) i++;
  const a = P[Math.max(0, i - 1)][k], b = P[i][k], c = P[i + 1][k], d = P[Math.min(n - 1, i + 2)][k], u = clamp((t - P[i][0]) / (P[i + 1][0] - P[i][0] || 1), 0, 1);
  const m0 = (c - a) / 2, m1 = (d - b) / 2, lo = Math.min(b, c), hi = Math.max(b, c), u2 = u * u, u3 = u2 * u;
  return clamp((2 * u3 - 3 * u2 + 1) * b + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * c + (u3 - u2) * m1, lo, hi);
}

/**
 * A body seen from above, from the options of body/fromAbove.js.
 * @param {{ row: any, colors: Record<string, ArrayLike<number>>, size?: number, steps?: number, turn?: number, slant?: number, shadow: ArrayLike<number> | null,
 *   shade?: number, mat?: any, outline?: number | null, z?: number, name?: string, idle?: boolean, seed?: number }} o
 */
export function rigAbove(o) {
  const row = o.row;
  if (!Array.isArray(row.trunk)) throw new Error('fromAbove: a row needs a `trunk` (rows/fromAbove.js has three to start from, ref.mjs api anim/plan-above every field)');
  const L = o.size ?? 24, SL = clamp(o.slant ?? 1, 0.3, 1), CS = Math.sqrt(1 - SL * SL), steps = o.steps ?? (L < 14 ? 16 : L < 34 ? 24 : 32);
  const ramps = o.colors, moves = row.moves ?? {}, poses = row.poses ?? { rest: {} }, limbs = Object.entries(row.limbs ?? {}), fins = Object.entries(row.fins ?? {}), solids = Object.entries(row.parts ?? {});
  const idle = o.idle !== false, seed = o.seed ?? 1, turn = (o.turn ?? 480) * RAD, sun = o.shadow, shade = o.shade ?? 0.4;

  // ---- colours: every ramp in one table; a key is a place in it ---------------------------------------------------------
  o = styled(o, .../** @type {any[]} */ (Object.values(ramps)));
  /** @type {number[]} */ const colors = [o.outline ?? 0];
  /** @type {Record<string, [number, number]>} */ const rampAt = {};
  const rampOf = (/** @type {string} */ nm) => {
    if (!rampAt[nm]) { const r = ramps[nm]; if (!r) throw new Error(`fromAbove: the row names the ramp '${nm}', which its \`colors\` do not have (have: ${Object.keys(ramps).join(', ')})`); rampAt[nm] = [colors.length, r.length]; for (let i = 0; i < r.length; i++) colors.push(r[i]); }
    return rampAt[nm];
  };
  const keyOf = (/** @type {string} */ nm, /** @type {number} */ step) => { const [a, n] = rampOf(nm); return a + clamp(step, 0, n - 1); };
  const colorKey = (/** @type {number} */ c) => { const i = colors.indexOf(c, 1); return i > 0 ? i : colors.push(c) - 1; };
  const mid = (/** @type {string} */ nm, /** @type {number | undefined} */ b) => b ?? (nm === 'coat' && row.base !== undefined ? row.base : rampOf(nm)[1] >> 1);

  // ---- the parts of the body: what a px belongs to ------------------------------------------------------------------------
  /** @type {{ name: string, ramp: string, base: number, len: number, wide: number, core: any, marks: any[], soft: boolean, line: number }[]} */ const PT = [/** @type {any} */ (null)];
  const partOf = (/** @type {string} */ name, /** @type {any} */ q, /** @type {number} */ len, /** @type {number} */ wide, soft = false) => {
    const ramp = q.ramp ?? 'coat';
    const marks = (row.marks ?? []).filter((/** @type {any} */ m) => [m.on ?? 'trunk'].flat().includes(name)).map((/** @type {any} */ m) => ({ ...m, key: m.ramp ? mid(m.ramp, m.base) : null }));
    return PT.push({ name, ramp, base: mid(ramp, q.base), len: len * L, wide: wide * L, core: q.core ?? null, marks, soft, line: q.line ?? 2 }) - 1;
  };
  const halfMax = Math.max(...row.trunk.map((/** @type {number[]} */ p) => p[1])), flat = row.flat ?? 0.6;
  const TRUNK = partOf('trunk', { base: row.base }, 1, halfMax);
  const LIMB = limbs.map(([nm, q]) => partOf(nm, q, q.len.reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0), q.form ? Math.max(...q.form.map((/** @type {number[]} */ f) => (f[1] + f[2]) / 2)) : q.r[0]));
  const TOES = limbs.map(([nm, q]) => (q.toes ? partOf(`${nm}Toes`, { ramp: q.toes.ramp ?? q.ramp, base: q.toes.base ?? q.base }, q.toes.len, 0.02) : 0));
  const FIN = fins.map(([nm, q]) => partOf(nm, q, q.len, Math.max(...q.half.map((/** @type {number[]} */ h) => h[1]))));
  const TAIL = row.tail ? partOf('tail', row.tail, row.tail.len, row.tail.r[0][1]) : 0;
  const SOLID = solids.map(([nm, q]) => partOf(nm, q, q.to ? Math.hypot(q.to[0] - q.at[0], q.to[1] - q.at[1]) : 0, [q.r].flat()[0], q.soft === true));
  for (const nm in rampAt) rampOf(nm);

  // ---- room for every pose: how far a px can lie from the root -----------------------------------------------------------
  const far = Math.max(0.5 + halfMax, ...limbs.map(([, q]) => Math.hypot(q.at[0], q.at[1]) + q.len.reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0) + (q.toes?.len ?? 0)), ...fins.map(([, q]) => Math.hypot(q.at[0], q.at[1]) + q.len),
    row.tail ? Math.abs(row.tail.at) + row.tail.len : 0, ...solids.map(([, q]) => Math.max(...[q.at, q.to ?? q.at].map((p) => Math.hypot(p[0], p[1]))) + Math.max(...[q.r].flat())));
  const R = Math.ceil(far * L * (1.02 + (moves.leap?.grow ?? 0.1) + 0.12)) + 4, W = 2 * R + 1, N = W * W;
  const P = new Uint8Array(N), H = new Float32Array(N), U = new Float32Array(N), V = new Float32Array(N), NX = new Float32Array(N), NY = new Float32Array(N), NW = new Float32Array(N), C = new Uint8Array(N), KEY = new Uint8Array(N), box = [W, W, -1, -1];
  // the pose of this build
  let K = L, ca = 1, sa = 0, wAmp = 0, wK = 1, wHead = 0.2, wPh = 0;
  const Q = new Float64Array(3), A2 = new Float64Array(8), blendK = Math.max(1, L * 0.06);
  /** @type {Record<string, number[]>} */ let places = {};

  /** a place of the body, bent with its spine, turned and seen: px from the root, height, all in Q @param {number} x @param {number} y @param {number} z */
  function see(x, y, z) {
    if (wAmp) {
      const env = (/** @type {number} */ q) => { const s = clamp(0.5 - q, 0, 1.6); return wAmp * (wHead + (1 - wHead) * s * s); }, f = (/** @type {number} */ q) => env(q) * Math.sin(TAU * (wK * (0.5 - q) - wPh));
      const d = (f(x + 0.02) - f(x - 0.02)) / 0.04, m = 1 / Math.sqrt(1 + d * d); const y0 = f(x);
      x -= y * d * m; y = y0 + y * m;
    }
    const X = (x * ca - y * sa) * K, Y = (x * sa + y * ca) * K, h = z * K;
    Q[0] = X; Q[1] = Y * SL - h * CS; Q[2] = h * SL + Y * CS;
  }

  /** a tube with round ends, seen from above; u0, u1: where along its part it lies @param {number} part @param {number} chain @param {number[]} a [x, y, z, r] @param {number[]} b @param {number} sq @param {number} u0 @param {number} u1 @param {boolean} soft */
  function tube(part, chain, a, b, sq, u0, u1, soft) {
    see(a[0], a[1], a[2]); const x0 = Q[0], y0 = Q[1], z0 = Q[2]; see(b[0], b[1], b[2]); const x1 = Q[0], y1 = Q[1], z1 = Q[2], r0 = a[3] * K, r1 = b[3] * K;
    if (r0 < 0.8 && r1 < 0.8) { thin(part, x0, y0, z0, x1, y1, z1, u0, u1); return; }
    const ky = Math.sqrt(SL * SL + sq * sq * (1 - SL * SL)), dx = x1 - x0, dy = (y1 - y0) / ky, l2 = dx * dx + dy * dy, l = Math.sqrt(l2) || 1, nux = dx / l, nuy = dy / l, rm = Math.max(r0, r1);
    const xa = Math.max(1, Math.floor(R + Math.min(x0 - r0, x1 - r1))), xb = Math.min(W - 2, Math.ceil(R + Math.max(x0 + r0, x1 + r1))), ya = Math.max(1, Math.floor(R + Math.min(y0 - r0, y1 - r1))), yb = Math.min(W - 2, Math.ceil(R + Math.max(y0 + r0, y1 + r1)));
    // where the widest slice under a px lies: a cone's sides lean toward its thick end
    const lean = l2 > 1e-6 ? clamp((r0 - r1) / l, -0.95, 0.95) : 0, ls = lean / Math.sqrt(1 - lean * lean);
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
      const px = x - R - x0, py = (y - R - y0) / ky, al = px * nux + py * nuy, pe = Math.abs(px * nuy - py * nux), t = l2 > 1e-6 ? clamp((al - pe * ls) / l, 0, 1) : 0;
      const r = r0 + (r1 - r0) * t, ex = px - dx * t, ey = py - dy * t, q = r * r - ex * ex - ey * ey;
      if (q <= 0) continue;
      const i = y * W + x, w = Math.sqrt(q), h = z0 + (z1 - z0) * t + w * sq;
      let nx = ex, ny = ey, nw = w / sq; { const m = 1 / Math.sqrt(nx * nx + ny * ny + nw * nw); nx *= m; ny *= m; nw *= m; }
      if (P[i]) {
        if (soft && PT[P[i]].soft !== false && C[i] !== chain) {
          const g = 0.5 + (0.5 * (h - H[i])) / blendK;
          if (g <= 0) continue;
          if (g < 1) {
            const e = 1 - g; let ax = NX[i] * e + nx * g, ay = NY[i] * e + ny * g, aw = NW[i] * e + nw * g; const m = 1 / Math.sqrt(ax * ax + ay * ay + aw * aw || 1);
            NX[i] = ax * m; NY[i] = ay * m; NW[i] = aw * m; H[i] = H[i] * e + h * g + blendK * g * e; if (g > 0.5) { P[i] = part; C[i] = chain; U[i] = u0 + (u1 - u0) * t; V[i] = (px * nuy - py * nux) / rm; }
            continue;
          }
        } else if (h <= H[i]) continue;
      }
      P[i] = part; C[i] = chain; H[i] = h; NX[i] = nx; NY[i] = ny; NW[i] = nw; U[i] = u0 + (u1 - u0) * t; V[i] = (py * nux - px * nuy) / Math.max(0.5, r);
      if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y;
    }
  }
  /** a line one px wide that never breaks @param {number} part @param {number} x0 @param {number} y0 @param {number} z0 @param {number} x1 @param {number} y1 @param {number} z1 @param {number} u0 @param {number} u1 */
  function thin(part, x0, y0, z0, x1, y1, z1, u0, u1) {
    const ax = even(x0), ay = even(y0), bx = even(x1) - ax, by = even(y1) - ay, n = Math.max(Math.abs(bx), Math.abs(by));
    for (let k = 0; k <= n; k++) {
      const t = n ? k / n : 0, x = R + ax + even(bx * t), y = R + ay + even(by * t), i = y * W + x, h = z0 + (z1 - z0) * t + 0.4;
      if (x < 1 || y < 1 || x > W - 2 || y > W - 2 || (P[i] && H[i] >= h)) continue;
      P[i] = part; C[i] = 255; H[i] = h; NX[i] = 0; NY[i] = 0; NW[i] = 1; U[i] = u0 + (u1 - u0) * t; V[i] = 0;
      if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y;
    }
  }
  /** a flat shape along a line: half its width at each t @param {number} part @param {number} x @param {number} y @param {number} z @param {number} deg @param {number} len @param {number[][]} half @param {number} lean @param {number} side */
  function blade(part, x, y, z, deg, len, half, lean, side, notch = 0, rays = 0) {
    see(x, y, z); const x0 = Q[0], y0 = Q[1], z0 = Q[2], e = deg * RAD; see(x + Math.cos(e) * len, y + Math.sin(e) * len * (side || 1), z); const dx = Q[0] - x0, dy = Q[1] - y0, l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, z1 = Q[2];
    const most = Math.max(...half.map((h) => h[1])) * K * (1 + Math.abs(lean)) + 1, n = Math.max(1, l);
    const xa = Math.max(1, Math.floor(R + Math.min(x0, x0 + dx) - most)), xb = Math.min(W - 2, Math.ceil(R + Math.max(x0, x0 + dx) + most)), ya = Math.max(1, Math.floor(R + Math.min(y0, y0 + dy) - most)), yb = Math.min(W - 2, Math.ceil(R + Math.max(y0, y0 + dy) + most));
    for (let yy = ya; yy <= yb; yy++) for (let xx = xa; xx <= xb; xx++) {
      const px = xx - R - x0, py = yy - R - y0, t = (px * ux + py * uy) / n; if (t < -0.02 || t > 1.02) continue;
      // lean: the outline hangs toward one side of its line: 1 = all of it behind
      const w = Math.max(t > 0.08 && t < 0.9 ? 0.5 : 0, curve(half, clamp(t, 0, 1), 1) * K), v = (py * ux - px * uy) * (side || 1) - lean * w; if (Math.abs(v) > w) continue;
      const vv = w > 0.6 ? v / w : 0; if (notch && t > 1 - notch * (1 - Math.abs(vv))) continue;                                  // a fork: its middle is cut out
      const i = yy * W + xx, h = z0 + (z1 - z0) * t + 0.2; if (P[i] && H[i] >= h) continue;
      P[i] = part; C[i] = 254; H[i] = h; NX[i] = 0; NY[i] = 0; NW[i] = 1; U[i] = clamp(t, 0, 1); V[i] = side ? vv * 0.5 + 0.5 : Math.abs(vv); if (rays && t > 0.25 && Math.abs(((vv * 0.5 + 0.5) * rays) % 1 - 0.5) > 0.36) RAY.push(i);
      if (xx < box[0]) box[0] = xx; if (yy < box[1]) box[1] = yy; if (xx > box[2]) box[2] = xx; if (yy > box[3]) box[3] = yy;
    }
  }

  // ---- a pose: numbers between two rows -----------------------------------------------------------------------------------
  const rest = poses.rest ?? {};
  const num = (/** @type {any} */ a, /** @type {any} */ b, /** @type {number} */ g) => (Array.isArray(a) ? a.map((v, i) => v + ((b[i] ?? v) - v) * g) : a + (b - a) * g);
  const field = (/** @type {any} */ p, /** @type {string} */ k, /** @type {any} */ d) => p?.[k] ?? rest[k] ?? d;
  /** the two poses round phase u of a list of keys, and the share between them @param {any[][]} keys @param {number} u */
  function between(keys, u) {
    let i = 0; while (i < keys.length - 2 && u > keys[i + 1][0]) i++;
    const a = keys[i], b = keys[i + 1] ?? a, g = clamp((u - a[0]) / (b[0] - a[0] || 1), 0, 1), of = (/** @type {any} */ q) => { const p = typeof q === 'string' ? poses[q] : q; if (!p) throw new Error(`fromAbove: a move names the pose '${q}', which the row does not have`); return p; };
    return { a: of(a[1]), b: of(b[1]), g: g * g * (3 - 2 * g) };
  }

  const shapes = new Map();
  /** @param {number} m the move @param {number} f its frame @param {number} head heading step @param {number} look -1 | 0 | 1 @param {number} blink @returns {AboveStamp} */
  function stamp(m, f, head, look, blink) {
    const id = ((((m * 16 + f) * 3 + look + 1) * 2 + blink) * steps + head), had = shapes.get(id);
    if (had) return had;
    const u = f / FRAMES[m], mode = MODES[m], mv = moves[mode] ?? {}, legs = mode === 'step' && limbs.length > 0;
    const keys = mv.keys ?? [[0, 'rest'], [1, 'rest']], at = between(keys, m === 2 ? f / (FRAMES[2] - 1) : u);
    const get = (/** @type {string} */ k, /** @type {any} */ d) => num(field(at.a, k, d), field(at.b, k, d), at.g);
    for (let y = box[1]; y <= box[3]; y++) P.fill(0, y * W + box[0], y * W + box[2] + 1);
    box[0] = box[1] = W; box[2] = box[3] = -1; places = {};
    const an = (head / steps) * TAU, arc = m === 2 ? Math.max(0, Math.sin(Math.PI * clamp((f / (FRAMES[2] - 1) - (mv.off ?? 0.15)) / ((mv.down ?? 0.85) - (mv.off ?? 0.15)), 0, 1))) : 0;
    ca = Math.round(Math.cos(an) * 1e9) / 1e9; sa = Math.round(Math.sin(an) * 1e9) / 1e9; K = L * (1 + (mv.grow ?? 0.1) * arc);
    const wv = row.wave; wAmp = wv ? (wv.amp ?? 0.1) * (mv.wave ?? 0) : 0; wK = wv?.k ?? 0.9; wHead = wv?.head ?? 0.15; wPh = u;
    const long = get('long', 1), wide = get('wide', 1), low = get('low', 1), side = legs ? (mv.sway ?? 0) * Math.sin(TAU * u) : 0, swing = legs ? (mv.sway ?? 0) * 0.6 * Math.cos(TAU * u) : 0;

    // ---- limbs, then the tail and the fins, under the trunk
    for (let l = 0; l < limbs.length; l++) {
      const [nm, q] = limbs[l], ang = get(nm, [90, 90, 90]), n = q.len.length, z0 = q.z ?? 0.1;
      for (let sd = 1; sd >= -1; sd -= 2) {
        const hx = q.at[0] * long, hy = q.at[1] * wide * sd + side, dir = (/** @type {number} */ a) => a * RAD;
        let jx = hx + q.len[0] * Math.cos(dir(ang[0])), jy = hy + q.len[0] * Math.sin(dir(ang[0])) * sd, kx = jx + q.len[1] * Math.cos(dir(ang[1])), ky = jy + q.len[1] * Math.sin(dir(ang[1])) * sd;
        if (legs) {
          // a foot that stands goes back under the body as fast as the body goes on; corner by corner: every limb opposite to its neighbours
          const duty = mv.duty ?? 0.6, reach = (duty * (mv.stride ?? 1)) / 2, ph = (u + (((l + (sd > 0 ? 0 : 1)) & 1) * 0.5)) % 1;
          // (its stride is laid where the leg can reach both ends of it, and nearer the body if it must)
          const m = 0.97 * (q.len[0] + q.len[1]), wide0 = Math.min(Math.abs(ky - hy), reach < m ? Math.sqrt(m * m - reach * reach) : 0), X = Math.sqrt(Math.max(0, m * m - wide0 * wide0)), mid0 = clamp(kx - hx, reach - X, X - reach);
          const go = ph < duty ? reach * (1 - (2 * ph) / duty) : reach * (2 * ((ph - duty) / (1 - duty)) - 1), ax = hx + mid0 + go, ay = hy + wide0 * sd - side * (ph < duty ? 1 : 0), ddx = ax - hx, ddy = ay - hy, a = q.len[0], b = q.len[1], d = clamp(Math.hypot(ddx, ddy), Math.abs(a - b) + 1e-3, a + b - 1e-3), dd = Math.hypot(ddx, ddy) || 1;
          const bend = Math.sign((jx - hx) * (ky - hy) - (jy - hy) * (kx - hx)) || 1, cs = (a * a + d * d - b * b) / (2 * a * d), sn = Math.sqrt(Math.max(0, 1 - cs * cs)) * -bend, gx = ddx / dd, gy = ddy / dd;
          jx = hx + a * (gx * cs - gy * sn); jy = hy + a * (gy * cs + gx * sn); kx = hx + gx * d; ky = hy + gy * d;
        }
        const r = q.r, zt = 0.02, zj = q.knee ?? z0 * 0.7, pr = LIMB[l], tot = q.len.reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0), s1 = q.len[0] / tot, s2 = (q.len[0] + q.len[1]) / tot, ch = 10 + l * 4 + (sd > 0 ? 0 : 2);
        /** bone j from here to there with its flesh, piece by piece of its form */
        const bone = (/** @type {number} */ j, /** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ za, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ zb, /** @type {number} */ u0, /** @type {number} */ u1) => {
          const F = q.form, sq = q.flat ?? 0.9; if (!F) { tube(pr, ch, [x0, y0, za, r[j]], [x1, y1, zb, r[j + 1] ?? r[j]], sq, u0, u1, false); return; }
          const bx = x1 - x0, by = y1 - y0, bl = Math.hypot(bx, by) || 1, at = (/** @type {number} */ t) => { const g = t - j, a = curve(F, t, 1), b = curve(F, t, 2), off = ((a - b) / 2 / bl) * sd; return [x0 + bx * g + by * off, y0 + by * g - bx * off, za + (zb - za) * g, (a + b) / 2]; };
          let t0 = j; for (const t of [...F.map((/** @type {number[]} */ f) => f[0]).filter((/** @type {number} */ t) => t > j && t < j + 1), j + 1]) { tube(pr, ch, at(t0), at(t), sq, u0 + (u1 - u0) * (t0 - j), u0 + (u1 - u0) * (t - j), false); t0 = t; }
        };
        bone(0, hx, hy, z0, jx, jy, zj, 0, s1); bone(1, jx, jy, zj, kx, ky, n > 2 ? zj * 0.5 : zt, s1, s2);
        let ex = kx, ey = ky, ea = ang[1] * sd;
        if (n > 2) { ea = ang[2] * sd; ex = kx + q.len[2] * Math.cos(dir(ea)); ey = ky + q.len[2] * Math.sin(dir(ea)); bone(2, kx, ky, zj * 0.5, ex, ey, zt, s2, 1); }
        const T = q.toes;
        if (T && T.web > 0 && T.n > 1 && T.len * K >= 2.5) for (let i = 0, m = Math.ceil(T.len * K * T.spread * RAD * 1.3); i <= m; i++) {
          // (shorter half way between two toes: a scalloped edge)
          const g = (i / m) * (T.n - 1), far = T.len * T.web * (1 - 0.5 * Math.abs(g - Math.round(g))), a = dir(ea + (T.turn ?? 0) * sd + (i / m - 0.5) * T.spread);
          tube(TOES[l], ch, [ex, ey, 0.01, 0.1 / K], [ex + far * Math.cos(a), ey + far * Math.sin(a), 0.005, 0.1 / K], 0.8, 0, 1, false);
        }
        if (T && T.len * K >= 1.1) for (let i = 0; i < T.n; i++) {
          const a = dir(ea + (T.turn ?? 0) * sd + (T.n > 1 ? (i / (T.n - 1) - 0.5) * T.spread : 0)), tr = Math.min(0.79 / K, T.r ?? 0.01);
          tube(TOES[l], ch, [ex, ey, zt, tr], [ex + T.len * Math.cos(a), ey + T.len * Math.sin(a), 0.01, tr], 0.8, 0, 1, false);
        }
        see(ex, ey, 0); places[sd > 0 ? nm : `${nm}-`] = [Q[0], Q[1]];
      }
    }
    if (row.tail) {
      const q = row.tail, n = Math.max(6, Math.ceil((q.len * K) / 2.5)), curl = get('tail', q.curl ?? 0) + (legs ? (q.sway ?? 0) * Math.sin(TAU * u) : 0), k = q.wind ?? 0;
      let x = q.at * long, y = side, a = 180 + (q.lean ?? 0);
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n, b = a + (curl + k * Math.cos(TAU * (t0 * 1.1 - (legs || mode === 'swim' ? u : 0)))) / n, nx = x + (q.len / n) * Math.cos(b * RAD), ny = y + (q.len / n) * Math.sin(b * RAD);
        tube(TAIL, 3, [x, y, (q.z ?? 0.06) * (1 - t0), Math.max(0.35 / K, curve(q.r, t0, 1))], [nx, ny, (q.z ?? 0.06) * (1 - t1), Math.max(0.35 / K, curve(q.r, t1, 1))], q.flat ?? 0.9, t0, t1, false);
        x = nx; y = ny; a = b;
      }
      see(x, y, 0); places.tail = [Q[0], Q[1]];
    }
    for (let l = 0; l < fins.length; l++) {
      const [nm, q] = fins[l], v = get(nm, q.angle ?? 90), ang = Array.isArray(v) ? v[0] : v, open = Array.isArray(v) ? v[1] ?? 1 : 1;
      if (open * q.len * K < 0.8) continue;
      for (let sd = 1; sd >= (q.pair === false ? 1 : -1); sd -= 2) blade(FIN[l], q.at[0] * long, q.at[1] * wide * sd + side, q.at[2] ?? 0.05, ang, q.len * open, q.half, q.lean ?? 0, q.pair === false ? 0 : sd, q.notch ?? 0, q.rays && q.half.some((/** @type {number[]} */ h) => h[1] * K > 3) ? q.rays : 0);
    }
    // ---- the trunk, then what sits on it
    const T = row.trunk, n = Math.max(8, Math.min(16, Math.round(L / 2.4)));
    for (let i = 0; i < n; i++) {
      const x0 = 0.5 - i / n, x1 = 0.5 - (i + 1) / n, h0 = curve(T, x0, 1) * wide, h1 = curve(T, x1, 1) * wide, t0 = curve(T, x0, 2) * low, t1 = curve(T, x1, 2) * low;
      // (the ends are round: a slice sits half its width inside)
      const in0 = clamp(x0, -0.5 + h0 * 0.9, 0.5 - h0 * 0.9) * long, in1 = clamp(x1, -0.5 + h1 * 0.9, 0.5 - h1 * 0.9) * long, sw = (/** @type {number} */ x) => side + swing * x;
      tube(TRUNK, 1, [in0, sw(in0), t0 - h0 * flat, h0], [in1, sw(in1), t1 - h1 * flat, h1], flat, i / n, (i + 1) / n, true);
    }
    const nk = (row.neck ?? 0.2) * long, la = look * (row.look ?? 24) * RAD, cl = Math.cos(la), sl = Math.sin(la);
    for (let l = 0; l < solids.length; l++) {
      const [nm, q] = solids[l], rr = [q.r].flat(), pr = SOLID[l], to = q.to ?? q.at, sq = q.flat ?? 0.8;
      for (let sd = 1; sd >= (q.pair ? -1 : 1); sd -= 2) {
        const place = (/** @type {number[]} */ p, /** @type {number} */ rad) => { let x = p[0] * long, y = p[1] * wide * sd; if (q.head) { const dx = x - nk; x = nk + dx * cl - y * sl; y = dx * sl + y * cl; } return [x, y + side + swing * x, (p[2] ?? 0.2) * low - rad * sq, rad]; };
        const a = place(q.at, rr[0]), b = place(to, rr[1] ?? rr[0]);
        tube(pr, 100 + l * 2 + (sd > 0 ? 0 : 1), a, b, sq, 0, 1, q.soft === true);
        see(a[0], a[1], a[2]); places[sd > 0 ? nm : `${nm}-`] = [Q[0], Q[1]];
        if (q.core) core(pr, q.core, a, sd, nm, blink);
      }
    }
    const S = finish(); shapes.set(id, S);
    return S;
  }
  /** what lies in the middle of a part, one px at least @param {number} part @param {any} c @param {number[]} a @param {number} sd @param {string} nm @param {number} blink */
  function core(part, c, a, sd, nm, blink) {
    const off = c.at ?? [0, 0], rx = (c.r[0] ?? c.r) * a[3] * K, ry = (c.r[1] ?? c.r[0] ?? c.r) * a[3] * K;
    see(a[0] + off[0] * a[3], a[1] + off[1] * a[3] * sd, a[2]); const X = even(Q[0]), Y = even(Q[1]), n = Math.ceil(Math.max(rx, ry));
    if (a[3] * K < (c.least ?? 0)) return;
    const key = blink && c.lid ? keyOf(c.lid, 1) : c.color !== undefined ? colorKey(c.color) : keyOf(c.ramp, mid(c.ramp, c.base));
    for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) {
      const i = (Y + y + R) * W + X + x + R, u = x * ca + y * sa, v = y * ca - x * sa;
      if ((x || y) && !((u / Math.max(0.5, rx)) ** 2 + (v / Math.max(0.5, ry)) ** 2 < 1)) continue;
      if (P[i] === part) { P[i] = part; CORE.push(i, key); }
    }
  }
  /** @type {number[]} */ const CORE = [], RAY = [], LINK = [], SEEN = new Uint8Array(N);

  /** px to runs: materials, marks, the line between two masses, the outline @returns {AboveStamp} */
  function finish() {
    // a px that hangs on nothing (a fin or a toe thinner than the grid) goes
    const todo = LINK; todo.length = 0;
    for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) if (P[y * W + x] === TRUNK) { todo.push(y * W + x); SEEN[y * W + x] = 1; }
    while (todo.length) { const i = /** @type {number} */ (todo.pop()); for (let dy = -W; dy <= W; dy += W) for (let j = i + dy - 1; j <= i + dy + 1; j++) if (P[j] && !SEEN[j]) { SEEN[j] = 1; todo.push(j); } }
    for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) { const i = y * W + x; if (!SEEN[i]) P[i] = 0; SEEN[i] = 0; }
    const x0 = box[0] - 1, y0 = box[1] - 1, x1 = box[2] + 1, y1 = box[3] + 1;
    for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) {
      const i = y * W + x, p = P[i]; if (!p) continue;
      const T = PT[p], s = U[i], v = Math.abs(V[i]);
      let ramp = T.ramp, step = T.base;
      for (const m of T.marks) {
        if (L < 13 && (m.spots || m.bars || m.mottle)) continue;                    // (a small body has room for its masses only)
        if (m.s && (s < m.s[0] || s > m.s[1])) continue;
        if (m.v) { const w = Math.max(1, T.wide * (p === TRUNK ? curve(row.trunk, 0.5 - s, 1) / halfMax : 1)); if (v * w < m.v[0] * w || v * w > Math.max(0.55, m.v[1] * w)) continue; }
        if (m.spots && !m.spots.some((/** @type {number[]} */ q) => ((s - q[0]) * T.len) ** 2 + ((v - q[1]) * T.wide) ** 2 < Math.max(0.8, q[2] * L) ** 2)) continue;
        if (m.bars) { const e = Math.max(m.bars.every * T.len, 3), c = (s * T.len) / e; if (c - Math.floor(c) > (m.bars.duty ?? 0.5)) continue; }
        if (m.mottle) { const c = Math.max(1.6, m.mottle.cell * L); if (hash2(Math.floor((s * T.len) / c + 40), Math.floor((V[i] * T.wide) / c + 40), m.mottle.seed ?? 1) > m.mottle.share) continue; }
        if (m.ramp) { ramp = m.ramp; step = m.key; }
        step += m.step ?? 0;
      }
      // the line where a lower part goes under a higher one
      const h = H[i] + Math.max(0.35, L * 0.012), under = (/** @type {number} */ j) => (P[j] !== 0 && P[j] !== p && C[j] !== C[i] && H[j] > h && !PT[P[j]].soft ? PT[P[j]].line : 0);
      const line = Math.max(under(i - 1), under(i + 1), under(i - W), under(i + W)); step -= L >= 16 ? line : Math.min(1, line);
      KEY[i] = keyOf(ramp, step);
    }
    for (const i of RAY) if (P[i] && C[i] === 254) KEY[i] = Math.max(rampOf(PT[P[i]].ramp)[0], KEY[i] - 1);
    for (let k = 0; k < CORE.length; k += 2) KEY[CORE[k]] = CORE[k + 1];
    CORE.length = RAY.length = 0;
    if (o.outline !== undefined && o.outline !== null) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x; if (!P[i] && ((P[i - 1] && P[i - 1] < 255) || (P[i + 1] && P[i + 1] < 255) || (P[i - W] && P[i - W] < 255) || (P[i + W] && P[i + W] < 255))) { P[i] = 255; KEY[i] = 0; NX[i] = NY[i] = 0; } }
    const nq = (/** @type {number} */ v) => { const k = Math.round(v * 3) / 3; return Math.max(1, Math.min(255, Math.round(k * 0.94 * 127) + 128)); };
    /** @type {number[]} */ const out = [], sil = [];
    /** @type {number[]} */ let open = [], held = [];
    for (let y = y0; y <= y1; y++) {
      /** @type {number[]} */ const now = [], keep = [];
      for (let x = x0; x <= x1;) {
        const i = y * W + x; if (!P[i]) { x++; continue; }
        const nrm = nq(NX[i]) | (nq(NY[i]) << 8), key = KEY[i]; let e = x + 1;
        while (e <= x1 && e - x < 255 && P[i + e - x] && KEY[i + e - x] === key && (nq(NX[i + e - x]) | (nq(NY[i + e - x]) << 8)) === nrm) e++;
        let hit = -1; for (const a of open) if (out[a] === x - R && out[a + 2] === e - x && out[a + 3] < 255 && out[a + 4] === key && out[a + 5] === nrm) { hit = a; break; }
        if (hit >= 0) { out[hit + 3]++; now.push(hit); } else { now.push(out.length); out.push(x - R, y - R, e - x, 1, key, nrm); }
        x = e;
      }
      for (let x = x0; x <= x1;) { if (!P[y * W + x]) { x++; continue; } let e = x + 1; while (e <= x1 && P[y * W + e]) e++; let hit = -1; for (const a of held) if (sil[a] === x - R && sil[a + 2] === e - x) { hit = a; break; } if (hit >= 0) { sil[hit + 3]++; keep.push(hit); } else { keep.push(sil.length); sil.push(x - R, y - R, e - x, 1); } x = e; }
      open = now; held = keep;
    }
    if (o.outline !== undefined && o.outline !== null) { box[0]--; box[1]--; box[2]++; box[3]++; }
    const n = out.length / 6, pick = (/** @type {any} */ A, /** @type {number} */ k) => A.from({ length: n }, (/** @type {any} */ _, /** @type {number} */ i) => out[i * 6 + k]);
    return /** @type {any} */ ({ n, x: pick(Int16Array, 0), y: pick(Int16Array, 1), w: pick(Uint8Array, 2), h: pick(Uint8Array, 3), key: pick(Uint8Array, 4), nrm: pick(Uint16Array, 5), colors, hand: new Int16Array(4), behind: 0, box: [box[0] - R, box[1] - R, box[2] - box[0] + 1, box[3] - box[1] + 1], runs: Int16Array.from(sil), places });
  }

  // ---- in use ----------------------------------------------------------------------------------------------------------------
  /** @type {AbovePose} */ const pose = { mode: 'rest', phase: 0, heading: 0, look: 0, blink: 0, lift: 0 };
  const S_BODY = liveStyle({ z: o.z ?? Z.ACTOR, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat', mat: o.mat ?? { cast: false } }), S_SHADE = { blend: 'alpha', lit: false, gain: 1, z: (o.z ?? Z.ACTOR) + 0.004, on: null, air: false };
  // clock, way gone, time since it last moved, the drawn heading step; a leap: from, to, second, seconds
  const V_ = new Float64Array(10), CLOCK = 0, WAY = 1, STILL = 2, HEAD = 3, FX = 4, FY = 5, TX = 6, TY = 7, AT = 8, LONG = 9;
  let last = /** @type {AboveStamp | null} */ (null), started = false, leaping = false;
  const near = (/** @type {number} */ a, /** @type {number} */ b) => { const d = (b - a) / TAU; return (d - Math.round(d)) * TAU; };
  const modeOf = (/** @type {string} */ m) => (m === 'leap' && !moves.leap ? (limbs.length ? 1 : 0) : m === 'swim' && !moves.swim ? (limbs.length ? 1 : 0) : m === 'step' && !limbs.length ? (moves.swim ? 3 : 0) : Math.max(0, MODES.indexOf(m)));
  /** the stamp the pose asks for @param {boolean} [free] the nearest heading, whatever was drawn before */
  function now(free) {
    const q = (pose.heading / TAU) * steps, d = q - V_[HEAD] - steps * Math.round((q - V_[HEAD]) / steps);
    if (free || Math.abs(d) > 0.62) V_[HEAD] = ((Math.round(q) % steps) + steps) % steps;
    const m = modeOf(pose.mode), n = FRAMES[m], still = m === 0 && !moves.rest?.wave && !moves.rest?.keys, ph = pose.phase - Math.floor(pose.phase), f = still ? 0 : m === 2 ? Math.min(n - 1, Math.floor(clamp(pose.phase, 0, 1) * n)) : Math.floor(ph * n + 1e-6) % n;
    return stamp(m, f, V_[HEAD], pose.look > 0.33 ? 1 : pose.look < -0.33 ? -1 : 0, pose.blink ? 1 : 0);
  }
  /** what it does while it stands, by the slot of time it is in @param {number} slot @param {number} into s into the slot */
  const fidget = (slot, into) => { if (!idle) return; const h = hash2(slot, seed, 3); pose.look = h < 0.22 ? -1 : h > 0.78 ? 1 : 0; pose.blink = into < 0.12 && hash2(slot, seed, 5) < 0.6 ? 1 : 0; };
  const calm = () => { if (idle) { pose.look = 0; pose.blink = 0; } };
  const strideOf = (/** @type {string} */ m) => ((moves[m]?.stride ?? 1) * L) || L;

  const me = {
    x: 0, y: 0, wet: false, pose, steps, /** how the eye sees it: of a px down the floor so much shows, of a px up so much */ eye: [SL, CS],
    /** the colours it is painted in, for the palette */ colors,
    /** is it in the air, or crouched for it? */ get leaping() { return leaping; },
    /** how hard it stands on what is under it: 1 at rest, 0 in the air, over 1 where it pushes off and where it lands */
    get press() {
      if (!leaping) return 1;
      const a = moves.leap?.off ?? 0.15, b = moves.leap?.down ?? 0.85, u = pose.phase;
      return u < a ? 1 + 0.6 * Math.sin((Math.PI * u) / a) : u < b ? 0 : 1 + 1.5 * Math.sin(Math.PI * Math.min(1, (1.4 * (u - b)) / (1 - b)));
    },
    /** the px drawn last, or to be drawn now @returns {AboveStamp} */ stamp: () => last ?? now(),
    /** build every heading of a move ahead of time (a loading screen) @param {...('rest' | 'step' | 'leap' | 'swim')} which */
    prepare(...which) { for (const w of which.length ? which : /** @type {any[]} */ (['rest', 'step'])) { const m = modeOf(w); for (let f = 0; f < FRAMES[m]; f++) for (let h = 0; h < steps; h++) stamp(m, f, h, 0, 0); } return me; },
    /** put it down there @param {number} x @param {number} y @param {number} [heading] */
    place(x, y, heading = pose.heading) { me.x = x; me.y = y; pose.heading = heading; pose.mode = 'rest'; pose.phase = 0; pose.lift = 0; V_.fill(0); V_[STILL] = 9; leaping = false; started = true; now(true); },
    /** one leap to (x, y), from the next step() on @param {number} x @param {number} y @param {number} [seconds] by its length: 0.45 and up */
    leap(x, y, seconds) { V_[FX] = me.x; V_[FY] = me.y; V_[TX] = x; V_[TY] = y; V_[AT] = 0; V_[LONG] = seconds ?? (0.45 + Math.min(0.5, Math.hypot(x - me.x, y - me.y) / (L * 14))) * (moves.leap?.long ?? 1); leaping = true; },
    /** One tick. @param {number} dt @param {number} [x] where it is to be now @param {number} [y] @param {number} [heading] where it looks while it stands */
    step(dt, x = me.x, y = me.y, heading) {
      if (!started) { if (leaping) { started = true; now(true); } else me.place(x, y, heading ?? pose.heading); }
      V_[CLOCK] += dt;
      if (leaping) {
        calm();
        const mv = moves.leap ?? {}, a = mv.off ?? 0.15, b = mv.down ?? 0.85, u = Math.min(1, (V_[AT] += dt) / V_[LONG]), g = clamp((u - a) / (b - a), 0, 1);
        me.x = V_[FX] + (V_[TX] - V_[FX]) * g; me.y = V_[FY] + (V_[TY] - V_[FY]) * g;
        const want = Math.atan2(V_[TY] - V_[FY], V_[TX] - V_[FX]); pose.heading += clamp(near(pose.heading, want), -turn * dt * 1.5, turn * dt * 1.5);
        pose.mode = 'leap'; pose.phase = u; pose.lift = (mv.high ?? 0.6) * L * 4 * g * (1 - g);
        if (u >= 1) { leaping = false; pose.mode = 'rest'; pose.phase = 0; pose.lift = 0; V_[STILL] = 9; }
        return me;
      }
      const dx = x - me.x, dy = y - me.y, d = Math.sqrt(dx * dx + dy * dy); me.x = x; me.y = y;
      if (d > 0.02) V_[STILL] = 0; else V_[STILL] += dt;
      const moving = V_[STILL] < 0.12, mode = moving ? (me.wet && moves.swim ? 'swim' : limbs.length ? 'step' : 'swim') : me.wet && moves.swim ? 'swim' : 'rest';
      if (d > 0.02) pose.heading += clamp(near(pose.heading, Math.atan2(dy, dx)), -turn * dt, turn * dt); else if (heading !== undefined && !moving) pose.heading += clamp(near(pose.heading, heading), -turn * dt, turn * dt);
      pose.mode = mode; V_[WAY] += d / strideOf(mode);
      if (moving) calm(); else fidget(Math.floor(V_[CLOCK] / 2.2), V_[CLOCK] % 2.2);
      if (mode === 'rest') pose.phase = V_[CLOCK] * (moves.rest?.hz ?? 0.5);
      else if (moving) pose.phase = V_[WAY];
      else { V_[WAY] += dt * (moves.rest?.hz ?? 0.4); pose.phase = V_[WAY]; }
      return me;
    },
    /** Its place, heading and phase at second t of a loop of T, along the closed line of a path (path.js) or standing at { x, y, heading }.
     *  @param {number} t @param {number} T @param {any} path @param {number} [laps] @param {number} [phase] @param {'step' | 'swim'} [mode] */
    loopAt(t, T, path, laps = 1, phase = 0, mode = me.wet || !limbs.length ? 'swim' : 'step') {
      const u = (((t / T) % 1) + 1) % 1; started = true; leaping = false; pose.lift = 0;
      if (!(path.len > 0)) { me.x = path.x; me.y = path.y; pose.heading = path.heading ?? 0; pose.mode = path.mode ?? 'rest'; pose.phase = u * Math.max(1, Math.round(T * (moves.rest?.hz ?? 0.5))) + phase; const n = Math.max(1, Math.round(T / 2.2)), q = u * n + phase; fidget(Math.floor(q) % n, (q % 1) * (T / n)); now(true); return me; }
      calm();
      const w = (((u * laps + phase) % 1) + 1) % 1; lineAt(PS, path, w * path.len); me.x = PS.x; me.y = PS.y; pose.heading = laps < 0 ? Math.atan2(-PS.ty, -PS.tx) : Math.atan2(PS.ty, PS.tx);
      // whole strides to a lap, so the gait closes with the path (a foot then slips by half a stride's px over the whole lap)
      pose.mode = mode; pose.phase = (laps < 0 ? 1 - w : w) * Math.max(1, Math.round(path.len / strideOf(mode))); now(true);
      return me;
    },
    /** px of a part or a limb's tip from the root, as drawn last (a pair: `name` its right one, `name-` its left) @param {string} name @param {ArrayLike<number> & { [k: number]: number }} out */
    at(name, out) { const p = me.peek().places[name]; if (!p) return false; out[0] = p[0]; out[1] = p[1] - pose.lift * CS; return true; },
    /** the picture of the pose as it stands, which draw() will show @returns {AboveStamp} */ peek() { const h = V_[HEAD], S = now(); V_[HEAD] = h; return S; },
    /** (draw() finds its picture by itself) */ build() {},
    /** @param {any} r @param {number} [x] @param {number} [y] @param {number} [z] @param {string} [name] */
    draw(r, x = me.x, y = me.y, z = o.z ?? Z.ACTOR, name = o.name) {
      const S = now(), X = Math.round(x), Y = Math.round(y), top = Math.round(Y - pose.lift * CS), b = r.batch;
      last = S; if (S_BODY.z !== z) { S_BODY.z = z; S_SHADE.z = z + 0.004; }
      if (sun && r.fx) {
        const h = L * 0.07 + pose.lift, ox = X + Math.round(sun[0] * h), oy = Y + Math.round(sun[1] * h), Q = S.runs; r.fx.style(S_SHADE);
        for (let i = 0; i < Q.length; i += 4) r.fx.rect(ox + Q[i], oy + Q[i + 1], Q[i + 2], Q[i + 3], 0x04060a, shade);
      }
      b.style(S_BODY); drawStamp(b, S, X, top);
      if (name) actorBox(name, X + S.box[0], top + S.box[1], S.box[2], S.box[3], r.time ?? 0);
    },
    /** stamps built so far */ get built() { return shapes.size; },
  };
  return me;
}
const PS = linePoint();
