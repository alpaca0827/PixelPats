// @ts-check
// Actors in scenes: closed-form walk cycles, actors on parallax layers, small looping life. Everything here is a PURE
// FUNCTION of time or phase (no state), so it works the same in a game tick, a film replayed from t = 0 and a seamless loop
// (t and t + T give identical output).
//
//   WALK   createWalk({ legs, table, halfStride, stance, lift, bob }) + walkAt(W, phase)
//          every foot (forward offset, height, planted) and the body bob for a stride phase 0..1. Phase from distance
//          (stridePhase) in a game, from a path (createPath in ../path.js: at(t).stride, with halfStride = strideLen × stance / 2)
//          in a film: the feet never slide either way.
//   LAYER  layerToWorldX / layerToWorldY   draw a per-frame actor that LIVES on a parallax layer (a cart on a far road,
//          a light on a far bridge) at the right world position for this frame's camera.
//   LIFE   loopBlink, loopBump, loopSway   blinks, hops, pecks, nods, twitches, breaths as whole-cycle functions of t.
//
// Deterministic, allocation-free, Node-import-safe.

import { footCycle, createFootSample, legPhase, bipedBob, GAITS } from './gait.js';
import { unitOf } from '../core/scale.js';
import { takes } from '../core/options.js';

const TAU = Math.PI * 2;
const frac = (/** @type {number} */ v) => v - Math.floor(v);
/** integer hash → [0, 1) @param {number} i @param {number} k @param {number} seed */
function h01(i, k, seed) {
  let x = (Math.imul(i | 0, 0x9e3779b1) ^ Math.imul((k | 0) + 0x632be5ab, 0x85ebca6b) ^ Math.imul(seed | 0, 0xc2b2ae35)) >>> 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d) >>> 0; x ^= x >>> 15; x = Math.imul(x, 0x846ca68b) >>> 0; x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

// =====================================================================================================
// closed-form walk
// =====================================================================================================

/**
 * @typedef {Object} Walk
 * @property {number} legs
 * @property {ReadonlyArray<number>} table   phase offset per leg (GAITS.*)
 * @property {number} halfStride @property {number} stance @property {number} lift @property {number} bob @property {number} kick
 * @property {Float64Array} u      foot forward offset from the hip / body centre (px, + = ahead)
 * @property {Float64Array} v      foot height (px, + = UP, 0 on the ground)
 * @property {Uint8Array} planted  1 while the foot is on the ground
 * @property {Float64Array} swing  0..1 through the swing (0 while planted)
 * @property {number} body         body bob for this phase, px, + = UP (lowest just after each contact)
 * @property {number} cycleLen     px of travel per cycle at which planted feet do not slide (2·halfStride / stance)
 */

const OPTIONS = takes('createWalk', 'legs table halfStride stance lift bob kick unit');

/**
 * @param {{ legs?: number, table?: ReadonlyArray<number>, halfStride?: number, stance?: number, lift?: number, bob?: number, kick?: number }} [o]
 *   legs 2, table GAITS.biped (4 legs: GAITS.walk), halfStride 3 px, stance 0.6 (run 0.35–0.5), lift 2 px, bob 1 px
 *   (the px at 640 × 360: they follow the frame, core/scale.js; lift and bob never under 1 px; `unit` overrides)
 * @returns {Walk}
 */
export function createWalk(o = {}) {
  OPTIONS(o);
  const legs = o.legs ?? 2;
  const table = o.table ?? (legs === 2 ? GAITS.biped : legs === 4 ? GAITS.walk : GAITS.tripod);
  const UK = /** @type {any} */ (o).unit ?? unitOf();     // the px defaults follow the frame (core/scale.js)
  const halfStride = o.halfStride ?? 3 * UK, stance = o.stance ?? 0.6;
  return {
    legs, table, halfStride, stance, lift: o.lift ?? Math.max(1, 2 * UK), bob: o.bob ?? Math.max(1, UK), kick: o.kick ?? 0,
    u: new Float64Array(legs), v: new Float64Array(legs), planted: new Uint8Array(legs), swing: new Float64Array(legs),
    body: 0, cycleLen: (2 * halfStride) / stance,
  };
}

const FS = createFootSample();

/**
 * Fill W for a stride phase (0..1, any real number is wrapped). Pure: the same phase always gives the same pose.
 * @param {Walk} W @param {number} phase
 * @returns {Walk}
 */
export function walkAt(W, phase) {
  for (let i = 0; i < W.legs; i++) {
    footCycle(FS, legPhase(phase, W.table, i), W.stance, W.halfStride, W.lift, W.kick);
    W.u[i] = FS.x; W.v[i] = -FS.y; W.planted[i] = FS.planted ? 1 : 0; W.swing[i] = FS.swing;
  }
  // two bobs per cycle for a biped / trot, lowest ~0.08 after a contact (bipedBob is + = down)
  W.body = -bipedBob(phase, W.bob * 0.5) - W.bob * 0.5;
  return W;
}

// =====================================================================================================
// actors on parallax layers
// =====================================================================================================

/**
 * World x at which a per-frame primitive lands on layer px `lx` of a layer with parallax p, for this frame's camera
 * (`r.camera.x` inside render). The renderer draws layer px i at view px i − floor(cam·p) and a world px X at
 * X − floor(cam); this solves for X. Draw it at the layer's z (fog and light match the layer).
 * @param {number} lx layer px @param {number} p parallax (x) @param {number} camX camera x (float is fine) @param {number} [layerX] the layer's own x offset (default 0)
 */
export const layerToWorldX = (lx, p, camX, layerX = 0) => lx + layerX - Math.floor(camX * p) + Math.floor(camX);
/** Same for y. @param {number} ly @param {number} p @param {number} camY @param {number} [layerY] */
export const layerToWorldY = (ly, p, camY, layerY = 0) => ly + layerY - Math.floor(camY * p) + Math.floor(camY);

// =====================================================================================================
// small looping life
// =====================================================================================================

/**
 * Blinks that repeat every loop: `n` blinks per loop at hashed (stable) times, each `dur` seconds long. Returns 1 while
 * the eye is shut. Use a different seed per creature.
 * @param {number} t @param {number} T @param {number} seed @param {number} [n] @param {number} [dur]
 */
export function loopBlink(t, T, seed, n = 2, dur = 0.1) {
  if (!(T > 0)) return 0;
  const k = n < 1 ? 1 : Math.round(n), slot = T / k;
  const tt = t - Math.floor(t / T) * T, i = Math.floor(tt / slot);
  const at = (0.15 + 0.7 * h01(i, 11, seed)) * slot;            // somewhere in the middle of its slot
  const dt = tt - i * slot - at;
  return dt >= 0 && dt < dur ? 1 : 0;
}

/**
 * A smooth bump (0 → 1 → 0) `n` times per loop, `width` (0..1 of each cycle) wide, starting at `phase` (cycles):
 * hop heights, pecks, nods, tail flicks, ear twitches. Sharpen it for snappy motion (`Math.pow(b, 0.5)`).
 * @param {number} t @param {number} T @param {number} [n] @param {number} [phase] @param {number} [width]
 */
export function loopBump(t, T, n = 1, phase = 0, width = 0.15) {
  if (!(T > 0) || width <= 0) return 0;
  const c = frac((Math.round(n) * t) / T - phase);
  return c < width ? Math.sin((Math.PI * c) / width) : 0;
}

/**
 * A breathing / idle sway in whole cycles per loop: −1..1 with a slow and a faint fast part, so two idle motions
 * with different `n` never sit still together for long.
 * @param {number} t @param {number} T @param {number} n @param {number} [phase]
 */
export function loopSway(t, T, n, phase = 0) {
  if (!(T > 0)) return 0;
  const u = t / T;
  return 0.8 * Math.sin(TAU * (Math.round(n) * u + phase)) + 0.2 * Math.sin(TAU * (Math.round(n) * 3 * u + phase * 1.7));
}
