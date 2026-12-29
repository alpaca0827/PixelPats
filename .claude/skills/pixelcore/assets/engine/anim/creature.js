// @ts-check
// Creature helpers: the generic motion pieces for things drawn with batch primitives in a local body frame.
// Content-free; every number is a parameter. Allocation-free per tick, deterministic.
//
//   BODY FRAME   setBodyFrame / bodyToWorld: body-local (x forward, y UP, z toward the camera) → world, with a
//                YAW so a turn passes through a real front view (both leg rows visible) instead of a mirror flip;
//                facesCamera() culls camera-side details by the sign of the rotated depth.
//   STRANDS      createStrandBank: independent damped pendulums (fringe, hair, hanging moss, tassels) driven
//                by the ACCELERATION of their root; kick them on footfalls.
//   TENTACLE     createTentacle: 3 sprung control points → cubic Bézier from the root, resampled to N nodes by
//                arc length, plus a travelling wave; draw with batch.polyline(xs, ys, n, widths, colour).
//   WINGS        wingPhase(tick, ticksPerPose): two hand-picked poses toggled at ~10 Hz read better than a
//                smooth flap at this resolution.
//   TELEGRAPH    createTelegraph / telegraphStart / telegraphTick: a wind-up with a lock moment and a minimum
//                duration. Tells must ADD visibility (change the silhouette, brighten the accent).

import { unitOf } from '../core/scale.js';
import { hash1 } from '../core/rng.js';
import { takes } from '../core/options.js';

const TAU = Math.PI * 2;

// =====================================================================================================
// body frame with yaw
// =====================================================================================================

/**
 * @typedef {Object} BodyFrame
 * @property {number} x0 @property {number} y0   world pivot
 * @property {number} s                          scale
 * @property {number} cos @property {number} sin yaw (θ = 0 faces +x, π faces −x, π/2 = front view)
 * @property {number} pc @property {number} ps  pitch (rotation in the screen plane about the pivot)
 */

/** @returns {BodyFrame} */
export const createBodyFrame = () => ({ x0: 0, y0: 0, s: 1, cos: 1, sin: 0, pc: 1, ps: 0 });

/**
 * Yaw angle from a smoothed facing −1…+1: +1 → 0, −1 → π, 0 → π/2 (front view).
 * @param {number} faceS
 */
export const yawFromFacing = (faceS) => ((1 - (faceS < -1 ? -1 : faceS > 1 ? 1 : faceS)) * Math.PI) / 2;

/**
 * @param {BodyFrame} F @param {number} x0 @param {number} y0 world pivot
 * @param {number} yaw radians @param {number} [pitch] radians (+ = nose down on screen when facing +x)
 * @param {number} [scale]
 */
export function setBodyFrame(F, x0, y0, yaw, pitch = 0, scale = 1) {
  F.x0 = x0; F.y0 = y0; F.s = scale;
  F.cos = Math.cos(yaw); F.sin = Math.sin(yaw);
  F.pc = Math.cos(pitch); F.ps = Math.sin(pitch);
  return F;
}

/**
 * Body-local point → world px (out[0], out[1]); out[2] = depth toward the camera after the yaw (use it for
 * draw order: far legs first, 1–2 shades darker).
 * @param {BodyFrame} F @param {number} x @param {number} y @param {number} z @param {Float64Array | number[]} out
 */
export function bodyToWorld(F, x, y, z, out) {
  const rx = F.cos * x - F.sin * z;           // horizontal on screen after yaw
  const rz = F.sin * x + F.cos * z;           // toward the camera after yaw
  const px = F.pc * rx + F.ps * y, py = -F.ps * rx + F.pc * y;   // pitch in the screen plane
  out[0] = F.x0 + F.s * px;
  out[1] = F.y0 - F.s * py;
  out[2] = rz;
  return out;
}

/** True if a body-local surface normal (nx, nz) faces the camera after the yaw. @param {BodyFrame} F @param {number} nx @param {number} nz */
export const facesCamera = (F, nx, nz) => F.sin * nx + F.cos * nz > 0;

// =====================================================================================================
// pendulum strands
// =====================================================================================================

/**
 * @typedef {Object} StrandBank
 * @property {number} n
 * @property {Float32Array} len   length px
 * @property {Float32Array} a     angle from straight down, radians (+ swings toward +x)
 * @property {Float32Array} w     angular velocity
 * @property {Float32Array} om    natural frequency ω (rad/s)
 * @property {number} zeta        damping ratio
 * @property {number} g           gravity px/s² the root acceleration is compared with
 * @property {number} maxAngle    swing limit, radians (a hanging strand never flips over its root)
 * @property {number} prevVx @property {number} prevVy @property {boolean} init
 */

const STRAND_BANK_OPTIONS = takes('createStrandBank', 'zeta fHz gravity maxAngle unit');

/**
 * Independent pendulums. Each strand's frequency comes from its length: f = fHz(len) (default 4.5 − 0.62·len Hz,
 * clamped ≥ 0.8 — short strands flick, long ones sway), so a fringe never moves as one block.
 * @param {ArrayLike<number>} lengths
 * @param {{ zeta?: number, fHz?: (len: number) => number, gravity?: number, maxAngle?: number }} [o]
 *        zeta default 0.12, gravity 900 (px/s² at 640 × 360, following the frame, as does the default fHz), maxAngle 1.3
 * @returns {StrandBank}
 */
export function createStrandBank(lengths, o = {}) {
  STRAND_BANK_OPTIONS(o);
  const n = lengths.length;
  // lengths are px of the frame: the default pitch (shorter = quicker) and gravity are for 640 × 360 and follow the frame (core/scale.js)
  const UK = /** @type {any} */ (o).unit ?? unitOf();
  const fHz = o.fHz ?? ((/** @type {number} */ L) => Math.max(0.8, 4.5 - (0.62 * L) / UK));
  const B = { n, len: new Float32Array(n), a: new Float32Array(n), w: new Float32Array(n), om: new Float32Array(n), zeta: o.zeta ?? 0.12, g: o.gravity ?? 900 * UK, maxAngle: o.maxAngle ?? 1.3, prevVx: 0, prevVy: 0, init: false };
  for (let i = 0; i < n; i++) { B.len[i] = lengths[i]; B.om[i] = TAU * fHz(lengths[i]); }
  return B;
}

/**
 * Step every strand. The root moves with the body: pass the body's velocity (px/s); its change is the
 * acceleration that drives the strands (they lag behind starts, fling forward on stops).
 * @param {StrandBank} B @param {number} dt @param {number} vx @param {number} vy @param {number} [windX] px/s² sideways push
 */
export function strandStep(B, dt, vx, vy, windX = 0) {
  if (!B.init) { B.prevVx = vx; B.prevVy = vy; B.init = true; }
  const ax = (vx - B.prevVx) / dt, ay = (vy - B.prevVy) / dt;
  B.prevVx = vx; B.prevVy = vy;
  const z = B.zeta, gx = (windX - ax) / B.g, gy = 1 + ay / B.g;
  for (let i = 0; i < B.n; i++) {
    const om = B.om[i], a = B.a[i];
    // pendulum in the root's accelerating frame (ω² = g / L): θ'' = ω²·(gx·cosθ − gy·sinθ) − 2ζω·θ'
    const acc = om * om * (gx * Math.cos(a) - gy * Math.sin(a)) - 2 * z * om * B.w[i];
    B.w[i] += acc * dt;
    let na = a + B.w[i] * dt;
    if (na > B.maxAngle) { na = B.maxAngle; if (B.w[i] > 0) B.w[i] = 0; }
    else if (na < -B.maxAngle) { na = -B.maxAngle; if (B.w[i] < 0) B.w[i] = 0; }
    B.a[i] = na;
  }
}

/** Angular impulse on all strands (footfall, hit): rad/s, jittered per strand from `seed`. @param {StrandBank} B @param {number} dw @param {number} [seed] */
export function strandKick(B, dw, seed = 0) {
  for (let i = 0; i < B.n; i++) B.w[i] += dw * (0.6 + 0.8 * hash1(i, seed));
}

/** Tip of strand i hanging from (rx, ry): out[0..1]. @param {StrandBank} B @param {number} i @param {number} rx @param {number} ry @param {Float64Array | number[]} out */
export function strandTip(B, i, rx, ry, out) {
  out[0] = rx + B.len[i] * Math.sin(B.a[i]);
  out[1] = ry + B.len[i] * Math.cos(B.a[i]);
  return out;
}

// =====================================================================================================
// sprung Bézier tentacle
// =====================================================================================================

/**
 * @typedef {Object} Tentacle
 * @property {number} n                 nodes
 * @property {Float32Array} x @property {Float32Array} y   resampled nodes, root → tip (world px)
 * @property {Float32Array} cx @property {Float32Array} cy @property {Float32Array} cvx @property {Float32Array} cvy
 *           the three sprung control points (p1, p2, tip)
 * @property {number} f @property {number} z   control-point spring
 * @property {number} length            arc length of the last resample
 * @property {boolean} init
 */

const TENTACLE_OPTIONS = takes('createTentacle', 'f z');

/**
 * @param {number} [n] nodes (default 20) @param {{ f?: number, z?: number }} [o]  defaults 1.6 Hz / 0.75
 * @returns {Tentacle}
 */
export function createTentacle(n = 20, o = {}) {
  TENTACLE_OPTIONS(o);
  return {
    n, x: new Float32Array(n), y: new Float32Array(n),
    cx: new Float32Array(3), cy: new Float32Array(3), cvx: new Float32Array(3), cvy: new Float32Array(3),
    f: o.f ?? 1.6, z: o.z ?? 0.75, length: 0, init: false,
  };
}

const SAMPLES = 48;
const SX = new Float64Array(SAMPLES + 1), SY = new Float64Array(SAMPLES + 1), SL = new Float64Array(SAMPLES + 1);

/**
 * Spring the control points toward goals (semi-implicit), then rebuild the nodes: cubic Bézier root → p1 →
 * p2 → tip, resampled by arc length. goals = [p1x, p1y, p2x, p2y, tipX, tipY]. For a strike, do NOT spring:
 * rotate the straightened arm as one lever about the root (set the control points directly, then call with dt 0).
 * @param {Tentacle} T @param {number} dt @param {number} rootX @param {number} rootY @param {ArrayLike<number>} goals
 */
export function tentacleStep(T, dt, rootX, rootY, goals) {
  if (!T.init) {
    for (let k = 0; k < 3; k++) { T.cx[k] = goals[k * 2]; T.cy[k] = goals[k * 2 + 1]; }
    T.init = true;
  } else if (dt > 0) {
    const w = TAU * T.f, kk = w * w, c = 2 * T.z * w;
    for (let k = 0; k < 3; k++) {
      T.cvx[k] += (kk * (goals[k * 2] - T.cx[k]) - c * T.cvx[k]) * dt;
      T.cvy[k] += (kk * (goals[k * 2 + 1] - T.cy[k]) - c * T.cvy[k]) * dt;
      T.cx[k] += T.cvx[k] * dt; T.cy[k] += T.cvy[k] * dt;
    }
  }
  const x0 = rootX, y0 = rootY, x1 = T.cx[0], y1 = T.cy[0], x2 = T.cx[1], y2 = T.cy[1], x3 = T.cx[2], y3 = T.cy[2];
  SX[0] = x0; SY[0] = y0; SL[0] = 0;
  for (let i = 1; i <= SAMPLES; i++) {
    const t = i / SAMPLES, u = 1 - t;
    const b0 = u * u * u, b1 = 3 * u * u * t, b2 = 3 * u * t * t, b3 = t * t * t;
    SX[i] = b0 * x0 + b1 * x1 + b2 * x2 + b3 * x3;
    SY[i] = b0 * y0 + b1 * y1 + b2 * y2 + b3 * y3;
    const dx = SX[i] - SX[i - 1], dy = SY[i] - SY[i - 1];
    SL[i] = SL[i - 1] + Math.sqrt(dx * dx + dy * dy);
  }
  const total = SL[SAMPLES];
  T.length = total;
  let j = 1;
  for (let k = 0; k < T.n; k++) {
    const want = T.n > 1 ? (total * k) / (T.n - 1) : 0;
    while (j < SAMPLES && SL[j] < want) j++;
    const seg = SL[j] - SL[j - 1];
    const f = seg > 1e-9 ? (want - SL[j - 1]) / seg : 0;
    T.x[k] = SX[j - 1] + (SX[j] - SX[j - 1]) * f;
    T.y[k] = SY[j - 1] + (SY[j] - SY[j - 1]) * f;
  }
}

/**
 * Travelling wave along the nodes (in place), perpendicular to the local direction:
 * offset = amp · 4u(1 − u) · sin(t·speed − k·u + phase), u = node / (n − 1). Root and tip stay put.
 * @param {Tentacle} T @param {number} t seconds @param {number} amp px @param {number} [speed] rad/s @param {number} [k] rad over the length @param {number} [phase]
 */
export function tentacleWave(T, t, amp, speed = 3.1, k = 5, phase = 0) {
  const n = T.n;
  if (n < 3) return;
  let px = T.x[0], py = T.y[0];
  for (let i = 1; i < n - 1; i++) {
    const u = i / (n - 1);
    const dx = T.x[i + 1] - px, dy = T.y[i + 1] - py;
    const L = Math.sqrt(dx * dx + dy * dy) || 1;
    const off = amp * 4 * u * (1 - u) * Math.sin(t * speed - k * u + phase);
    px = T.x[i]; py = T.y[i];
    T.x[i] += (-dy / L) * off; T.y[i] += (dx / L) * off;
  }
}

/**
 * Taper widths root → tip into `out` (for batch.polyline widths).
 * @param {Float32Array} out @param {number} w0 @param {number} w1
 */
export function taper(out, w0, w1) {
  const n = out.length;
  for (let i = 0; i < n; i++) out[i] = w0 + (w1 - w0) * (n > 1 ? i / (n - 1) : 0);
  return out;
}

// =====================================================================================================
// wings, telegraph
// =====================================================================================================

/**
 * Two-pose wing toggle: 0 or 1, switching every `ticksPerPose` ticks (3 → 10 Hz), offset per creature.
 * @param {number} tick @param {number} [ticksPerPose] @param {number} [offset]
 */
export const wingPhase = (tick, ticksPerPose = 3, offset = 0) => (Math.floor((tick + offset) / ticksPerPose) & 1);

/**
 * @typedef {Object} Telegraph
 * @property {number} t @property {number} dur @property {number} lockAt @property {boolean} locked
 * @property {number} min        minimum duration (s)
 */

/** @param {number} [minDur] seconds a tell lasts at least (default 0.3: readable at 60 Hz) @returns {Telegraph} */
export const createTelegraph = (minDur = 0.3) => ({ t: 0, dur: minDur, lockAt: 0, locked: false, min: minDur });

/** Telegraph phases returned by telegraphTick. */
export const TG_RUNNING = 0, TG_LOCK = 1, TG_DONE = 2;

/**
 * Start a wind-up of `dur` s (clamped up to the minimum); the target is locked at `lockAt` s (before the end).
 * @param {Telegraph} tg @param {number} dur @param {number} [lockAt]
 */
export function telegraphStart(tg, dur, lockAt = 0) {
  tg.t = 0;
  tg.dur = dur < tg.min ? tg.min : dur;
  tg.lockAt = lockAt < tg.dur ? lockAt : tg.dur - 1 / 60;
  tg.locked = false;
}

/**
 * Advance: TG_LOCK on the tick the aim must be fixed, TG_DONE when the action may start, else TG_RUNNING.
 * @param {Telegraph} tg @param {number} dt
 */
export function telegraphTick(tg, dt) {
  tg.t += dt;
  if (!tg.locked && tg.t >= tg.lockAt - 1e-6) { tg.locked = true; return tg.t >= tg.dur - 1e-6 ? TG_DONE : TG_LOCK; }
  return tg.t >= tg.dur - 1e-6 ? TG_DONE : TG_RUNNING;
}

/** 0..1 progress of a telegraph (drive the tell's brightness / silhouette change). @param {Telegraph} tg */
export const telegraphProgress = (tg) => (tg.dur > 0 ? Math.min(1, tg.t / tg.dur) : 1);
