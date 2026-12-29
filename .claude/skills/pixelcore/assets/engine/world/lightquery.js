// @ts-check
// world/lightquery — how lit is this place? Light as a rule of the game: guards who see you in it, moths that fly to a
// lamp, beasts that shun one, things that show only while they are lit. It reads the light records the renderer shades
// with and does the composite's arithmetic on the CPU: no read-back, the same answer on every quality tier, in Node, and
// WHEREVER THE CAMERA IS.
//
//   const lq = createLightQuery({ env: ENV, solid: collider, dark: () => r.darkMap }), OUT = new Float32Array(5);
//   // each tick, after life.update():
//   lq.clear();  lq.kits(life, r);  lq.add({ x: torch.x, y: torch.y, radius: 60, kind: 'point' });
//   if (lq.litAt(hero.x, hero.y) > 0.5) guard.alarm();            // how light it is there, sky and sun included
//   if (lq.brightest(x, y, 240, OUT)) steerTo(ctl, keys, OUT[0], OUT[1]);    // the strongest lamp it can see within 240 px
//   if (lq.nearest(x, y, OUT)) …                                  // the closest lamp that gives (x, y) 0.1 or more: is it in one's light?
//   lq.slope(x, y, OUT)                                           // unit vector toward more light; minus it = flee
//   lq.readAll(xs, ys, n, levels);                                // litAt for a flock, typed arrays in and out
//
// createLightQuery(o)
//   env       the LightEnv, or () => the one in use
//   solid     what blocks light: anything with solidAt(x, y), a createCollider, a tilemap (default: nothing does)
//   dark      the darkness map as r.darkMap gives it ({ data, cols, rows, x, y, tile }), or () => it. Without one env.dark
//             holds everywhere
//   sun true  the key light counts where no solid stands between it and the point within env.sun.cast.dist px ·
//             false: it never does · (x, y) => 0 … 1: your own answer (a baked roof)
//   z 0.36    the depth asked about (Z.HERO), for lights that light only a range of depths (`on`)
//   cap 64    lights held (lq.dropped counts the others)       view   the frame [w, h] (createApp's)
//
// THE LEVEL is the strongest channel of the light on a surface that faces the camera, 1 = its painted tone in full:
//   fill       env.ambient.near × (1 − darkAmbient × dark)
//   key        env.sun × (1 − dark), or its shadow's floor
//   each lamp  the falloff, steps, reach and strength of its kind under env.lights, and its direct share of the global light
//              (all a 'plain' lamp gives outside the dark), dimmed by the solids on the way as in the picture: 3 px pass
//              free, 8 px leave a third, 16 px next to nothing (lights.shadowMin is the floor)
// Darkness dims fill and key, never a lamp. A 'point' lamp of intensity 1 gives 3.7 at a quarter of its radius, 1.5 at 0.6 ×,
// 0.6 at its radius, under 0.1 past 1.5 ×; a fill is 0.1 to 0.3. So over 0.5 reads as "in the light of a lamp" at night;
// by day the key alone is more.
//
// LIGHTS. add(l) takes what r.addLight takes and copies it: one object may serve all. A 'spot' lights its cone, a 'tube' the
// ground along it. It is there as addLight too, so whatever lights a renderer lights a query: shots.lights(lq).
// kits(life, r) asks every kit of a life manager for its lights, in or out of range, past the manager's limit of lit kits. It
// leaves out what would change with the camera: kits on another parallax, kits that cast none, and a kit that sleeps out
// of view (named once on the console; set kit.always = true to have it stepped, and counted, everywhere).
//
// FLOOR. With env.lights.floor a point is a place on the floor, where a thing's foot stands, and `solid` its footprints; a
// lamp's `lift` counts, and brightest() and nearest() answer with the lamp's foot. `solid.heightAt(x, y)`, where there is
// one, says how many px a footprint stands there: light that passes higher goes on (without it none does).
//
// LIMITS. Not in the level: bounce, sky light, glowing px (add() a light for a lava pool), a spot's cookie, the ripples of the
// look (wobble, dither, levels, breath, the 9 ticks a lamp takes to come on). Held against the picture, half of all px are
// within 0.006 and 95 of 100 within 0.05 (a tube 0.1; the soft edge of a sun shadow 0.3); within a few px of a lamp the
// picture is brighter still. A question costs one ray per lamp in reach (a tube 4), under 1 µs each; nothing allocates.

import { createResolvedEnv, resolveEnv } from '../gfx/renderer.js';
import { Z, zToByte } from '../gfx/depth.js';
import { checkLight } from '../gfx/lightenv.js';
import { LIGHT_NAMES, TUBE_MIN, createLightShape, paneArea, paneRadius, paneShare, setLightShape, tubeSpan } from '../gfx/passes/composite.js';
import { SPOT_AHEAD, discRadius, softRadius, tubeShare } from '../gfx/passes/extract.js';
import { TUBE_TAPS } from '../gfx/shaders/composite.glsl.js';
import { scaleOf } from '../core/scale.js';
import { takes } from '../core/options.js';

/** @typedef {{ solidAt: (x: number, y: number) => boolean, heightAt?: (x: number, y: number) => number }} Solid
 * @typedef {{ data: ArrayLike<number>, cols: number, rows: number, x?: number, y?: number, tile?: number }} DarkMap
 * @typedef {{ x?: number, y?: number, color?: ArrayLike<number>, intensity?: number, radius?: number, kind?: string | number,
 *   soft?: boolean, aspect?: number, gi?: number, on?: ArrayLike<number> | null, dir?: number, angle?: number, edge?: number,
 *   x0?: number, y0?: number, x1?: number, y1?: number }} Light */

/** one light: place, strength, falloff length, reach, aspect, soft, a pool, global light at 1 px, its disc, depth range, and … */
const STRIDE = 22, X = 0, Y = 1, G = 2, FALL = 3, CUT = 4, ASP = 5, SOFT = 6, POOL = 7, GI = 8, DISC = 9, ZA = 10, ZB = 11;
/** … its shape. A spot: axis, cos and sin of the half angle, half the rim. A tube: direction, half length, px of core it adds up to */
const SHAPE = 12, AX = 13, AY = 14, CA = 15, SA = 16, RIM = 17, HALF = 15, SPAN = 16, SPOT = 1, TUBE = 2, PANE = 3;
/** On a floor seen from above (env.lights.floor) X, Y is the lamp's foot; px it hangs over it, and what that counts for along the floor */
const LIFT = 18, UP = 19;
/** … a wide spot: px from its glass back to the tip of its cone; px round any lamp that are its own housing (addLight width, front) */
const BACK = 20, FRONT = 21;
/** px of the asker's own footprint that take nothing (the composite's pointVis) */
const SKIN = 3;
/** taps of a shadow ray at most (the composite's PT_TAPS) */
const TAPS = 72;
/** px at which the direct global light of a lamp is half of what 1 / d would leave (measured against the 'high' tier) */
const GI_HALF = 118;
/** a soft light's global light: the glow inside its wide disc, what is left of 1 / d outside it (measured likewise) */
const SOFT_NEAR = 19, SOFT_FAR = 0.22;
/** what a lamp must give at a point to reach it (nearest) */
const REACHES = 0.1;
const WHITE = [1, 1, 1], NONE = Object.freeze({});
const num = (/** @type {any} */ v, /** @type {number} */ d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const smooth = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => { const u = Math.min(1, Math.max(0, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
const top3 = (/** @type {ArrayLike<number>} */ c) => Math.max(c[0], c[1], c[2]);

const OPTIONS = takes('createLightQuery', 'env solid dark sun z cap view');

/**
 * @param {{ env?: any, solid?: Solid | null, dark?: DarkMap | null | (() => DarkMap | null), sun?: boolean | ((x: number, y: number) => number),
 *   z?: number, cap?: number, view?: any }} [o] see the head of this file
 */
export function createLightQuery(o = {}) {
  OPTIONS(o);
  const cap = Math.max(1, Math.round(o.cap ?? 64)), L = new Float64Array(cap * STRIDE), solid = o.solid ?? null;
  const S = scaleOf(o.view), E = createResolvedEnv(), zb = zToByte(o.z ?? Z.HERO), read = createLightShape();
  /** the shapes of the panes held, by number (made when one first comes) @type {ReturnType<typeof createLightShape>[]} */ const held = [];
  let n = 0;
  // floats travel through typed arrays: one handed to a call that is not inlined is a heap number
  /** the point asked about (px centre), its darkness, the answer */
  const P = new Float64Array(5), PX = 0, PY = 1, DK = 2, OUT = 3;
  /** … and the falloff u in work */
  const U = 4;
  /** a ray's end; its transmittance for a lamp and for its global light */
  const R = new Float64Array(6), HOUSE = 5, RX = 0, RY = 1, SEEN = 2, SEENG = 3;
  /** … and px the light climbs over the floor from P to the lamp (0: every footprint stops it) */
  const CLIMB = 4;
  /** what clear() read from the env: fill, key, darkness, share of the fill it dims, key's floor in shade, its reach */
  const V = new Float64Array(6), FILL = 0, KEY = 1, DARK = 2, DIMS = 3, FLOOR = 4, SUNPX = 5;

  const sync = () => {
    const env = (typeof o.env === 'function' ? o.env() : o.env) || NONE, given = typeof o.dark === 'function' ? o.dark() : o.dark, m = E.darkMap;
    // (a renderer without a GPU answers any question with a stand-in function: that is no map)
    const map = /** @type {any} */ (given && typeof given === 'object' && given.data ? given : null);
    m.on = !!map; m.data = map ? map.data : null;
    if (map) { m.cols = map.cols; m.rows = map.rows; m.x = num(map.x, 0); m.y = num(map.y, 0); m.tile = Math.max(1, num(map.tile, 8)); m.mean = 1; }
    resolveEnv(env, E, /** @type {any} */ (null), S.w, S.h);
    const cast = (env.sun && env.sun.cast) || NONE;
    V[FILL] = top3(E.ambNear0); V[KEY] = top3(E.sunColor0) * E.sun[3]; V[DARK] = E.darkU[0]; V[DIMS] = E.darkU[1];
    V[FLOOR] = Math.min(1, Math.max(0, num(cast.floor, 0.2))); V[SUNPX] = num(cast.dist, 160 * S.k);
  };

  /** darkness 0 … 1 of the place P → P[DK]: the map read between its texels, as the composite does */
  const darkness = () => {
    const m = E.darkMap;
    if (!m.on || !m.data) { P[DK] = V[DARK]; return; }
    const d = m.data, w = m.cols, h = m.rows;
    const fx = Math.min(w - 1, Math.max(0, (P[PX] - m.x) / m.tile - 0.5)), fy = Math.min(h - 1, Math.max(0, (P[PY] - m.y) / m.tile - 0.5));
    const ix = Math.floor(fx) | 0, iy = Math.floor(fy) | 0, jx = ix + 1 < w ? ix + 1 : ix, jy = iy + 1 < h ? iy + 1 : iy, u = fx - ix, v = fy - iy;
    const a = d[iy * w + ix] * (1 - u) + d[iy * w + jx] * u, b = d[jy * w + ix] * (1 - u) + d[jy * w + jx] * u;
    P[DK] = V[DARK] * (a * (1 - v) + b * v) / 255;
  };

  /**
   * The ray from P to R: what the solids on it let through (composite.glsl.js pointVis, step for step). Its first px may lie
   * in the asker's own solid, which light soaks into; any other solid shades, the global light at once.
   */
  const ray = () => {
    // (the lamp's own housing stops nothing: the march ends in front of it)
    const all = Math.sqrt((R[RX] - P[PX]) ** 2 + (R[RY] - P[PY]) ** 2), dist = all - R[HOUSE];
    if (!solid || (R[HOUSE] > 0 && dist <= 0)) { R[SEEN] = R[SEENG] = 1; return; }
    const part = all > 0 ? dist / all : 1, dx = (R[RX] - P[PX]) * part, dy = (R[RY] - P[PY]) * part, k = Math.min(TAPS, Math.max(1, Math.ceil(dist / E.ptN[1])));
    const step = dist / k, free = E.ptOpt[3], fade = E.ptOpt[2];
    // (the global light knows no heights: for it every solid is one, so its own run and what stands behind are kept apart)
    const high = R[CLIMB] > 0 && typeof solid.heightAt === 'function';
    let own = 0, other = 0, home = solid.solidAt(Math.floor(P[PX]) | 0, Math.floor(P[PY]) | 0), run = 0, wall = false, inside = home;
    for (let i = 0; i < k; i++) {
      const t = (i + 0.75) / k, x = Math.floor(P[PX] + dx * t) | 0, y = Math.floor(P[PY] + dy * t) | 0;
      if (solid.solidAt(x, y)) {
        if (inside) run += step; else wall = true;
        if (high && /** @type {any} */ (solid).heightAt(x, y) <= R[CLIMB] * t) home = false;
        else if (home) own += step; else { other += step; if (other > free + 4 * fade) break; }
      } else home = inside = false;
    }
    const skin = E.floor[0] > 0.5 ? SKIN : 0, soak = Math.exp(-Math.max(own - skin, 0) / E.ptOpt[1]);
    R[SEEN] = other > free + 4 * fade ? soak * E.ptOpt[0] : soak * Math.max(Math.exp(-Math.max(other - free, 0) / fade), E.ptOpt[0]);
    R[SEENG] = wall ? 0 : high ? Math.exp(-Math.max(run - skin, 0) / E.ptOpt[1]) : soak;
  };

  /** the point of the light at q that is nearest to P → R (a tube is as long as it is; any other is a point) */
  const locate = (/** @type {number} */ q) => {
    R[RX] = L[q + X]; R[RY] = L[q + Y]; R[CLIMB] = L[q + UP] > 0 ? L[q + LIFT] : 0; R[HOUSE] = L[q + FRONT];
    if (L[q + BACK] > 0) {
      // (a wide spot: the light of a place leaves the glass where the ray from the tip of the cone does)
      const vx = P[PX] - R[RX], vy = P[PY] - R[RY], al = vx * L[q + AX] + vy * L[q + AY], k = al / (al + L[q + BACK]);
      if (al > 0) { R[RX] = P[PX] - (vx + L[q + AX] * L[q + BACK]) * k; R[RY] = P[PY] - (vy + L[q + AY] * L[q + BACK]) * k; }
      return;
    }
    if (L[q + SHAPE] !== TUBE) return;
    const h = L[q + HALF], t = Math.min(h, Math.max(-h, (P[PX] - R[RX]) * L[q + AX] + (P[PY] - R[RY]) * L[q + AY]));
    R[RX] += L[q + AX] * t; R[RY] += L[q + AY] * t;
  };

  /** the three steps of every lamp: P[U] → P[OUT] */
  const steps = () => {
    const u = P[U], T = E.ptT, W = E.ptV, end = T[2] * E.ptQ[1];
    P[OUT] = u >= T[0] ? W[0] : u >= T[1] ? W[1] + (W[0] - W[1]) * (u - T[1]) / (T[0] - T[1])
      : u >= T[2] ? W[2] + (W[1] - W[2]) * (u - T[2]) / (T[1] - T[2]) : W[2] * Math.min(1, Math.max(0, (u - end) / Math.max(T[2] - end, 1e-4)));
  };

  /** the tube at q: the steps averaged over the stretch in reach (composite.glsl.js tubeLight), 1 at its core → P[OUT] */
  const along = (/** @type {number} */ q) => {
    const h = L[q + HALF], ax = L[q + AX], ay = L[q + AY], fall = L[q + FALL], end = E.ptT[2] * E.ptQ[1], rr = Math.min(L[q + CUT], -fall * Math.log(end));
    const rx = P[PX] - L[q + X], ry = P[PY] - L[q + Y], t = rx * ax + ry * ay, off = rx * ay - ry * ax, past = Math.max(Math.abs(t) - h, 0);
    let sum = 0;
    P[OUT] = 0;
    if (off * off + past * past >= rr * rr) return;
    const half = Math.sqrt(rr * rr - off * off), a = Math.max(-h, t - half), w = Math.min(h, t + half) - a;
    for (let k = 0; k < TUBE_TAPS; k++) {
      if (k % 3 === 0) { const c = a + w * (k + 1.5) / TUBE_TAPS; R[RX] = L[q + X] + ax * c; R[RY] = L[q + Y] + ay * c; ray(); }
      const c = a + w * (k + 0.5) / TUBE_TAPS - t;
      P[U] = Math.exp(-Math.sqrt(off * off + c * c) / fall);
      if (P[U] < end) continue;
      P[U] *= R[SEEN]; steps(); sum += P[OUT];
    }
    P[OUT] = sum * w / (TUBE_TAPS * L[q + SPAN]);
  };

  /** what light i gives at P (its darkness known) → P[OUT] */
  const one = (/** @type {number} */ i) => {
    const q = i * STRIDE, shape = L[q + SHAPE];
    P[OUT] = 0;
    if (zb < L[q + ZA] || zb > L[q + ZB]) return;
    locate(q);
    const dx = R[RX] - P[PX], dy = R[RY] - P[PY], dist = Math.sqrt(dx * dx + dy * dy), ay = dy / (L[q + ASP] * E.floor[1]), up = L[q + UP], de = Math.sqrt(dx * dx + ay * ay + up * up);
    const T = E.ptT, end = T[2] * E.ptQ[1], fall = L[q + FALL], sy = dy - L[q + LIFT];   // (its global light comes from where the lamp is seen)
    let u = 0, part = 1, far = Math.sqrt(dx * dx + sy * sy), g = 0;
    if (shape === PANE) { const a = L[q + DISC], gx = dx + held[i].hx - L[q + AX] * a, gy = dy + held[i].hy - L[q + AY] * a; part = paneShare(held[i], -dx, -dy); far = Math.sqrt(gx * gx + gy * gy); }
    else if (shape !== TUBE && L[q + G] > 0 && de < L[q + CUT]) {
      if (L[q + SOFT] > 0) { const s = de / (-Math.log(T[2]) * fall), h2 = 1 / (Math.pow(T[2] / T[1], -2 / 3) - 1); u = T[1] * Math.pow(1 + s * s / h2, -1.5); }
      else u = Math.exp(-de / fall);
      if (u < end) u = 0;
    }
    if (shape === SPOT) {
      const al = -dx * L[q + AX] - dy * L[q + AY], ac = Math.abs(dx * L[q + AY] - dy * L[q + AX]), b = L[q + BACK], e = b > 0 ? (al > 0 ? (L[q + SA] * al - L[q + CA] * ac) * ((al + b) / al) : -Infinity) : L[q + SA] * al - L[q + CA] * ac;   // px inside the cone's edge
      part = e < -L[q + RIM] ? 0 : e < L[q + RIM] ? 0.5 : 1;
      if (part === 0) u = 0;
      // its global light starts down the beam
      const d = L[q + CUT] * SPOT_AHEAD / E.pt[2], bx = dx + L[q + AX] * d, by = sy + L[q + AY] * d;
      far = Math.sqrt(bx * bx + by * by);
    }
    // the direct part of the global light: a small disc, a wide soft one, the angle a tube fills seen from here (its length, or end on)
    const a = L[q + DISC];
    if (shape === TUBE) {
      const h = L[q + HALF] + a, rx = P[PX] - L[q + X], ry = P[PY] - L[q + Y] + L[q + LIFT], t = rx * L[q + AX] + ry * L[q + AY], off = Math.abs(rx * L[q + AY] - ry * L[q + AX]);
      g = L[q + GI] / (2 * a) * Math.max(Math.atan2(h - t, off) + Math.atan2(h + t, off), 2 * Math.asin(a / Math.max(dist, a)));
      far = (dist + Math.sqrt(rx * rx + ry * ry)) / 2;
    } else if (shape === SPOT || L[q + SOFT] > 0) {
      const b = Math.max(0, 1 - far * far / (a * a));
      g = L[q + GI] * (SOFT_FAR / Math.max(far, a) + SOFT_NEAR * b * b / a);
    } else g = L[q + GI] / Math.max(far, a);
    g /= 1 + far * far / (GI_HALF * GI_HALF);
    if (u > 0 || g >= 0.004) ray(); else if (shape !== TUBE && !(shape === PANE && part > 0)) return;
    const seen = R[SEENG];
    if (shape === TUBE) along(q); else { P[U] = u * R[SEEN]; steps(); }
    let v = (shape === PANE ? E.ptV[0] : P[OUT]) * E.pt[0] * L[q + G] * part;
    if (L[q + POOL] > 0 && E.darkMap.on) v *= smooth(P[DK], 0.05, 0.3);      // a pool grows with the darkness of the place it lights
    P[OUT] = v + g * seen;
  };

  /** share of the key that reaches P → P[OUT] */
  const sunny = () => {
    P[OUT] = 1;
    if (typeof o.sun === 'function') { P[OUT] = o.sun(P[PX] - 0.5, P[PY] - 0.5); return; }
    if (!solid) return;
    const sx = E.sun[0] * 2, sy = E.sun[1] * 2, far = V[SUNPX] / 2;
    let x = P[PX], y = P[PY], home = solid.solidAt(Math.floor(x) | 0, Math.floor(y) | 0);
    for (let i = 0; i < far; i++) {
      x += sx; y += sy;
      if (!solid.solidAt(Math.floor(x) | 0, Math.floor(y) | 0)) home = false; else if (!home) { P[OUT] = V[FLOOR]; return; }
    }
  };

  /** the level at P → P[OUT] */
  const level = () => {
    darkness();
    let s = V[FILL] * (1 - V[DIMS] * P[DK]);
    if (V[KEY] > 0 && o.sun !== false) { sunny(); s += V[KEY] * (1 - P[DK]) * P[OUT]; }
    for (let i = 0; i < n; i++) { one(i); s += P[OUT]; }
    P[OUT] = s;
  };
  const ask = (/** @type {number} */ x, /** @type {number} */ y) => { P[PX] = Math.floor(x) + 0.5; P[PY] = Math.floor(y) + 0.5; };

  /** the renderer kits() was last given, and a stand-in whose addLight adds here @type {any} */ let proxyOf = null;
  /** @type {any} */ let proxy = null;
  /** px the kit whose lights come in now is drawn from where it was built */
  const O = new Int32Array(2);
  /** @type {Set<string>} */ const named = new Set();

  /** what add() does once its options are looked at (apart, or the compiler leaves a helper out of line and boxes a float for every lamp) @param {any} l */
  function hold(l) {
    const I = num(l.intensity, 1), k = l.kind, c = l.color && l.color.length >= 3 ? l.color : WHITE;
    let rad = num(l.radius, 64 * S.k);
    if (!(I > 0) || !(rad > 0)) return -1;
    if (n >= cap) { lq.dropped++; return -1; }
    const kind = typeof k === 'number' ? (k >= 1 && k < LIGHT_NAMES.length ? k : 0) : Math.max(0, LIGHT_NAMES.indexOf(/** @type {string} */ (k)));
    const q = n * STRIDE, pool = E.pool, pane = kind === 6, sh = pane ? held[n] ?? (held[n] = createLightShape()) : read;
    setLightShape(sh, l, kind);
    if (!sh.land || (pane && !(paneArea(sh) > 0))) return -1;                   // for the air alone, or a pane folded flat: it lights no surface
    if (pane) rad = paneRadius(sh);
    // strength and reach of each kind: composite.js gatherPoints
    let g = I, reach = rad;
    if (kind === 2) { g = E.spark[0] * Math.min(1.6, Math.max(I, E.spark[2] * Math.min(1, I * 10))); reach = rad * E.spark[1]; }
    else if (kind === 3) { g = I * E.glowL[0]; reach = rad * E.glowL[1]; }
    else if (kind === 0) { g = pool[0] > 0 && I >= pool[2] && rad >= 24 ? pool[0] * Math.min(1.5, I) : 0; reach = rad * pool[1]; }
    const lc = E.ptColor[3] > 0.5 && kind !== 3 && (kind !== 0 || pool[3] <= 0.5) ? E.ptColor : c, t = E.ptTint, wide = l.soft || kind === 4;
    L[q + X] = num(l.x, 0) + O[0]; L[q + Y] = num(l.y, 0) + O[1];
    L[q + G] = E.pt[0] > 0 ? g * Math.max(lc[0] * t[0], lc[1] * t[1], lc[2] * t[2]) : 0;
    L[q + FALL] = Math.max(1, reach * E.pt[1]); L[q + CUT] = reach * E.pt[2];
    L[q + ASP] = Math.min(8, Math.max(0.125, num(l.aspect, 1))); L[q + SOFT] = l.soft ? 1 : 0; L[q + POOL] = kind === 0 ? 1 : 0;
    // the direct part of the global light (gfx/passes/extract.js): intensity × lightGain × radius / (π d)
    L[q + GI] = I * top3(c) * Math.min(4, Math.max(0, num(l.gi, 1))) * E.lightGain * rad / Math.PI * E.gi[0];
    L[q + DISC] = wide ? softRadius(rad) : discRadius(rad);
    L[q + ZA] = sh.on ? sh.on >> 8 : 0; L[q + ZB] = sh.on ? sh.on & 255 : 255;
    L[q + SHAPE] = 0; L[q + BACK] = 0; L[q + FRONT] = E.floor[0] > 0.5 ? 0 : sh.front;
    if (pane) {
      L[q + SHAPE] = PANE; L[q + X] = sh.mx + O[0]; L[q + Y] = sh.my + O[1]; L[q + AX] = sh.dx; L[q + AY] = sh.dy; L[q + SOFT] = 1; L[q + DISC] = softRadius(rad);
      L[q + GI] *= sh.lit * sh.share * (l.gi === undefined ? 0.2 : 1);
    } else if (kind === 4) {
      L[q + BACK] = sh.back; L[q + SHAPE] = SPOT; L[q + AX] = sh.dx; L[q + AY] = sh.dy; L[q + CA] = sh.ca; L[q + SA] = Math.sqrt(Math.max(0, 1 - sh.ca * sh.ca));
      L[q + RIM] = (sh.cookie >> 17) * 0.25; L[q + GI] *= sh.share;
    } else if (kind === 5) {
      const h = Math.sqrt(sh.hx * sh.hx + sh.hy * sh.hy);
      L[q + X] = sh.mx + O[0]; L[q + Y] = sh.my + O[1];
      if (h >= TUBE_MIN / 2) {
        L[q + SHAPE] = TUBE; L[q + AX] = sh.hx / h; L[q + AY] = sh.hy / h; L[q + HALF] = h; L[q + SOFT] = 0; L[q + DISC] = discRadius(rad);
        L[q + SPAN] = tubeSpan(h, L[q + FALL], L[q + CUT], E.ptT, E.ptV, E.ptT[2] * E.ptQ[1]); L[q + GI] *= tubeShare(h, rad);
      }
    }
    const lift = E.floor[0] > 0.5 ? sh.lift : 0;
    L[q + Y] += lift; L[q + LIFT] = lift; L[q + UP] = kind > 3 ? 0 : lift / Math.sqrt(Math.max(1 - E.floor[1] * E.floor[1], 0.04));
    return n++;
  }

  const lq = {
    /** lights held */
    get count() { return n; },
    /** lights that did not fit (cap) since the last clear() */
    dropped: 0,

    /** Forget every light and read env and darkness map again: the start of a tick. */
    clear() { n = 0; lq.dropped = 0; sync(); return lq; },

    /**
     * One light, as r.addLight takes it. @param {Light} l @returns {number} its number until clear(), -1 = it is out or full
     */
    add(l) { checkLight(l); return hold(l); },
    /** @param {Light} l */
    addLight(l) { lq.add(l); },

    /**
     * The lights of every kit of a life manager, wherever the camera is (see the head).
     * @param {any} life createLife() @param {any} r the renderer: a lamp with baked emitters steps them on it @returns {number} lights added
     */
    kits(life, r) {
      if (proxyOf !== r) {
        proxyOf = r; proxy = Object.create(r);
        proxy.addLight = lq.addLight;
      }
      const from = n;
      for (let i = 0; i < life.kits.length; i++) {
        const k = life.kits[i], p = k.plane;
        if (!k.lights || k.lit === false || k.casts === false || (p && (p.behind || p.px !== 1 || p.py !== 1))) continue;
        if (!k.always && !k.areas) {
          if (!named.has(k.kind)) { named.add(k.kind); console.warn(`[pixelcore] lightquery: a "${k.kind}" kit lights, but it sleeps out of view: its light would depend on the camera and is left out. Set kit.always = true on it.`); }
          continue;
        }
        life.offsetOf(k, O);                                   // a kit that is carried but was built elsewhere
        k.lights(proxy, life.ctx);
      }
      O[0] = O[1] = 0;
      return n - from;
    },

    /** The level at (x, y), 0 … about 4 (see THE LEVEL in the head). @param {number} x @param {number} y world px */
    litAt(x, y) { ask(x, y); level(); return P[OUT]; },

    /** litAt for n points: xs, ys → out. @param {ArrayLike<number>} xs @param {ArrayLike<number>} ys @param {number} m how many @param {{ [k: number]: number }} out */
    readAll(xs, ys, m, out) { for (let i = 0; i < m; i++) { P[PX] = Math.floor(xs[i]) + 0.5; P[PY] = Math.floor(ys[i]) + 0.5; level(); out[i] = P[OUT]; } },

    /**
     * The strongest light within r px that can be seen from (x, y) (strength × reach decides, then the nearer one):
     * out = [x, y of the light, what it gives here, px to it, its number]. False = none.
     * @param {number} x @param {number} y @param {number} r px @param {{ [k: number]: number }} out a Float32Array(3 … 5)
     */
    brightest(x, y, r, out) {
      ask(x, y);
      let best = -1, power = 0, bd = 0;
      for (let i = 0, q = 0; i < n; i++, q += STRIDE) {
        locate(q);
        const dx = R[RX] - P[PX], dy = R[RY] - P[PY], d = dx * dx + dy * dy, w = Math.max(L[q + G] * E.pt[0] * L[q + FALL], L[q + GI]);
        if (d > r * r || w < power || (w === power && best >= 0 && d >= bd)) continue;
        ray();
        if (R[SEENG] <= 0) continue;
        best = i; power = w; bd = d;
      }
      return best >= 0 && report(best, Math.sqrt(bd), out);
    },

    /** The closest light that gives (x, y) 0.1 or more: out as brightest(). False = none does. @param {number} x @param {number} y @param {{ [k: number]: number }} out */
    nearest(x, y, out) {
      ask(x, y); darkness();
      let best = -1, bd = Infinity;
      for (let i = 0, q = 0; i < n; i++, q += STRIDE) {
        locate(q);
        const dx = R[RX] - P[PX], dy = R[RY] - P[PY], d = dx * dx + dy * dy;
        if (d >= bd) continue;
        one(i);
        if (P[OUT] >= REACHES) { best = i; bd = d; }
      }
      return best >= 0 && report(best, Math.sqrt(bd), out);
    },

    /**
     * Which way it gets lighter: out = the unit vector (0, 0 on even ground). Returns how much per px.
     * @param {number} x @param {number} y @param {{ [k: number]: number }} out @param {number} [d] px it looks to each side
     */
    slope(x, y, out, d = 6) {
      const gx = lq.litAt(x + d, y) - lq.litAt(x - d, y), gy = lq.litAt(x, y + d) - lq.litAt(x, y - d), g = Math.sqrt(gx * gx + gy * gy);
      out[0] = g > 1e-6 ? gx / g : 0; out[1] = g > 1e-6 ? gy / g : 0;
      return g / (2 * d);
    },
  };
  const report = (/** @type {number} */ i, /** @type {number} */ d, /** @type {{ [k: number]: number }} */ out) => {
    locate(i * STRIDE); out[0] = R[RX]; out[1] = R[RY];
    darkness(); one(i); out[2] = P[OUT]; out[3] = d; out[4] = i;
    return true;
  };
  sync();
  return lq;
}
