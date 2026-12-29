// @ts-check
// paint/clock — a BAKED layer whose colours change over time: dusk falling over a painted sky, a far plane cooling
// into night, a storm darkening the air, a room's daylight fading. The layer is painted as TONE INDICES on Plates
// (skyGradient, softField, paintLobes, ridgeline… all paint into a Plate), one Plate + one colour list per KEY; the
// clock recolours the layer's px in place between keys and tells you which rows changed, so you re-upload only them
// (renderer.updateLayerRect: no re-freeze, no new scene).
//
// Between two keys each px switches from key A's colour to key B's when its ordered-dither threshold (anchored to the
// px) is passed, and with `sweep` > 0 the change travels through the layer as a narrow dithered seam (dusk comes down
// from the top; a storm front crosses from one side) instead of a uniform dissolve. Every px always shows an exact
// colour of one key: put every key's colours in the palette. Nothing here depends on the camera: the layer stays
// rigid. A layer that changes keeps no light baked in: its LIT planes change through the env (sun colour, ambient),
// its sky through the clock (references/scenes.md §8.23).
//
//   const keys = [{ plate: P, colors: DAY }, { plate: P, colors: DUSK }, { plate: P2, colors: NIGHT }];
//   const clock = createToneClock(BAKED.buffers.sky, keys, { sweep: 0.6, dir: 'down' });
//   // per frame: u runs 0 … keys.length − 1 over the day
//   if (clock.set(u)) r.updateLayerRect('sky', 0, clock.y0, clock.layer.w, clock.y1 - clock.y0);
//
// Also here: TIME IN A LOOP. Pure functions of t that give the same value at 0 and at T (t, T in seconds; hz = steps
// per second). The stepped ones change half a step off the seam, so the last and the first frame show the same step:
//   loopSpan(t, T, on, off, ease = 0)            an event and its reverse: 1 from `on` to `off`, across the seam too
//   flickerIn(age, dur = .3, seed, o)            a thing stuttering on (age: s since it switched on)
//   staggerOn(i, n, t, T, o)                     a rolling relight: about the same number of n lamps lit at any moment
//   seamSteps(t, T, hz)                          which step is showing, 0 … N − 1
//   stepFlicker(t, T, hz, seed = 0, amp = .05)   a stepped flicker, −amp … amp
//   held(t, T, hz = 15)                          t itself in steps: f(held(t, T)) moves on twos (2 frames at 30 fps)
//   swayTable(fn, { T, amp, hz = 15, margin = .25, hold = .2 }) → { at(t, late = 0) }
//                                                a slow signal as WHOLE px that never blink: a strand, a branch, a breath
// ONE CLOCK: steps land on the same frame when the rates are equal or one is an odd number of times the other (15, 5
// and 3; 15 and 7.5 never meet). Every step is held equally long, at 60 fps and in a film at 30: any `hz` you give, here
// or to a kit, becomes the nearest rate that does it (core/period.js stepRate: 15, 10, 7.5, 6, 5, 3 stay; 12 → 10, 8 → 7.5).

import { stepRate } from '../core/period.js';
import { hash2 } from '../core/rng.js';
import { often, takes } from '../core/options.js';

const BAYER4 = Object.freeze([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]);

/**
 * @typedef {{ plate: { w: number, h: number, d: Uint8Array }, colors: ArrayLike<number> }} ToneKey
 *   a px whose plate tone is i (≠ 0) shows colors[i − 1]; tone 0 = this key leaves the px as it is
 */

const TONE_CLOCK_OPTIONS = takes('createToneClock', 'x y sweep dir:left|down|up|right');

/**
 * A recolouring clock for one layer. `set(u)` (u = 0 … keys.length − 1, fractional between keys) rewrites the colour
 * of every px whose state changed since the last call (no allocation) and returns true when something changed; then
 * `y0` / `y1` bound the changed rows (layer px, y1 exclusive). Px the layer leaves empty, or that every key's Plate
 * leaves 0, are never touched (stars or a sun painted straight onto the layer stay, but see §8.23: on a sky that
 * changes, draw those per frame).
 * @param {{ w: number, h: number, albedo: Uint8Array, aux: Uint8Array }} layer the baked PixelBuf (result.buffers.<name>)
 * @param {ToneKey[]} keys at least one; every Plate the same size
 * @param {{ x?: number, y?: number, sweep?: number, dir?: 'down'|'up'|'left'|'right' }} [o]
 *   x / y: where the Plates sit in the layer (0, 0) · sweep 0..0.97: how much the change travels as a front (0 = an
 *   even dissolve of the whole layer; 0.8 = a dithered seam about 1/4 of the layer tall moving through it; 0.95 = a
 *   narrow seam; 0.8) · dir: where the front starts ('down' = top first, 'up', 'left', 'right')
 */
export function createToneClock(layer, keys, o = {}) {
  TONE_CLOCK_OPTIONS(o);
  if (!keys || !keys.length) throw new Error('createToneClock: at least one key');
  const pw = keys[0].plate.w, ph = keys[0].plate.h;
  for (const k of keys) if (k.plate.w !== pw || k.plate.h !== ph) throw new Error('createToneClock: every key plate must be the same size');
  const ox = Math.round(o.x ?? 0), oy = Math.round(o.y ?? 0), sweep = Math.max(0, Math.min(0.97, o.sweep ?? 0.8));
  const dir = o.dir ?? 'down', horiz = dir === 'left' || dir === 'right', lines = horiz ? pw : ph;
  const state = new Int32Array(lines).fill(-1);     // per line (row, or column for a sideways front): key · 17 + level
  const K = keys.length;
  const clock = {
    layer, keys, y0: 0, y1: 0, u: -1,
    /**
     * Move the clock to `u` (clamped to 0 … keys.length − 1). @param {number} u
     * @returns {boolean} true when px changed (y0 / y1 = the changed rows)
     */
    set(u) {
      const uu = Math.max(0, Math.min(K - 1, Number.isFinite(u) ? u : 0));
      clock.u = uu;
      let j = Math.floor(uu), f = uu - j;
      if (j >= K - 1) { j = Math.max(0, K - 2); f = K > 1 ? 1 : 0; }
      let lo = 1 << 30, hi = -1;
      for (let l = 0; l < lines; l++) {
        const r = lines > 1 ? l / (lines - 1) : 0, rd = dir === 'up' || dir === 'left' ? 1 - r : r;
        const fl = Math.max(0, Math.min(1, (f - sweep * rd) / (1 - sweep)));   // each line turns over 1 − sweep of the way
        const level = Math.max(0, Math.min(16, Math.ceil(16 * fl - 0.5)));
        const code = j * 17 + level;
        if (state[l] === code) continue;
        state[l] = code;
        if (horiz) { paintLine(l, j, level, true); lo = 0; hi = ph - 1; } else { paintLine(l, j, level, false); if (l < lo) lo = l; if (l > hi) hi = l; }
      }
      if (hi < 0) return false;
      clock.y0 = Math.max(0, oy + lo); clock.y1 = Math.min(layer.h, oy + hi + 1);
      return clock.y1 > clock.y0;
    },
  };
  /** @param {number} l @param {number} j @param {number} level @param {boolean} col */
  function paintLine(l, j, level, col) {
    const A = keys[j], B = keys[Math.min(K - 1, j + 1)], a = layer.albedo, u = layer.aux, W = layer.w;
    const n = col ? ph : pw;
    for (let m = 0; m < n; m++) {
      const px = col ? l : m, py = col ? m : l, X = px + ox, Y = py + oy;
      if (X < 0 || Y < 0 || X >= W || Y >= layer.h) continue;
      const k = (Y * W + X) * 4;
      if (u[k] === 0) continue;
      const i = py * pw + px, useB = BAYER4[(Y & 3) * 4 + (X & 3)] < level;
      const key = useB ? B : A, t = key.plate.d[i];
      if (!t) continue;
      const c = key.colors[Math.min(key.colors.length - 1, t - 1)];
      a[k] = (c >> 16) & 255; a[k + 1] = (c >> 8) & 255; a[k + 2] = c & 255;
    }
  }
  return clock;
}

// ---- one-time events inside a seamless loop ---------------------------------------------------------------------
// A loop has no "start": anything that happens once (lights coming on, a door opening, a fire catching) must also
// UNHAPPEN somewhere in the loop, or it pops at the seam. Three ways that read as story, not as a reset:
//   loopSpan     the event and its reverse both on screen, far apart (a door opens at 2 s, swings shut at 8 s)
//   staggerOn    a ROLLING relight: each of n things is dark for a short window at its own time, so about the same
//                number is lit at every moment (one lamp goes out, the next one is being lit): no frame where all
//                reset together
//   seamSteps    stepped flicker with the seam INSIDE a step: the last frame and the first frame show the same step
// (references/scenes.md §8.29). Pure functions of t: no state, no allocation.

const fmod = (/** @type {number} */ a, /** @type {number} */ T) => a - Math.floor(a / T) * T;

/**
 * 0..1: 1 between `on` and `off` (seconds, wrapping round the loop: on 8, off 2 = lit across the seam), rising over
 * `ease` s after `on` and falling over `ease` s after `off` (0 = a hard switch).
 * @param {number} t @param {number} T @param {number} on @param {number} off @param {number} [ease]
 */
export function loopSpan(t, T, on, off, ease = 0) {
  const len = fmod(off - on, T), u = fmod(t - on, T);
  if (len <= 0) return 0;
  if (u < len) return ease > 0 ? Math.min(1, u / ease) : 1;
  const v = u - len;
  return ease > 0 && v < ease ? 1 - v / ease : 0;
}

const FLICKER_IN_OPTIONS = often(takes('flickerIn', 'low fps'));

/**
 * The FIRST moments of a thing switching on: two levels (`low`, 1) flickering by frame steps (`fps` per second) for
 * `dur` s, more often on as it settles; 0 before (age < 0), 1 after. A lamp being lit, a sign stuttering on.
 * @param {number} age s since it switched on @param {number} [dur] (0.3) @param {number} [seed]
 * @param {{ low?: number, fps?: number }} [o] low level (0.35) · fps of the stutter (20)
 */
export function flickerIn(age, dur = 0.3, seed = 0, o = {}) {
  FLICKER_IN_OPTIONS(o);
  if (age < 0) return 0;
  if (age >= dur) return 1;
  const k = Math.floor(age * (o.fps ?? 20)), u = age / dur;
  return hash2(k, 0x5f1, seed) < 0.25 + 0.7 * u ? 1 : (o.low ?? 0.35);
}

const STAGGER_ON_OPTIONS = often(takes('staggerOn', 'dark start jitter flick seed'));

/**
 * ROLLING RELIGHT for instance i of n: each is dark for `dark` s starting at start + i · T / n (+ a jitter), then
 * stutters back on (flickerIn) — at most ⌈dark · n / T⌉ are dark at once, so the total stays nearly constant and
 * the seam has nothing to reset. Returns 0 (dark) … 1 (lit).
 * @param {number} i @param {number} n @param {number} t @param {number} T
 * @param {{ dark?: number, start?: number, jitter?: number, flick?: number, seed?: number }} [o]
 *   dark s (0.5 · T / n) · start s (0) · jitter share of the slot (0.3) · flick s of the stutter (0.3) · seed
 */
export function staggerOn(i, n, t, T, o = {}) {
  STAGGER_ON_OPTIONS(o);
  const slot = T / Math.max(1, n), dark = Math.min(o.dark ?? slot * 0.5, T * 0.95), seed = o.seed ?? 0;
  const at = (o.start ?? 0) + i * slot + (hash2(i, 0x3a7, seed) - 0.5) * slot * (o.jitter ?? 0.3);
  const u = fmod(t - at, T);
  if (u < dark) return 0;
  return flickerIn(u - dark, o.flick ?? 0.3, seed + i);
}

/** steps in a loop: a whole number, all held equally long (core/period.js stepRate) @param {number} T @param {number} hz */
const stepsIn = (T, hz) => Math.max(1, Math.round(T * stepRate(hz, T)));

/**
 * Step index of a STEPPED flicker (`hz` steps per second, snapped so a whole number of steps fills the loop) whose
 * steps change half a step off the seam: the last frame of the loop and the first frame are in the SAME step, so a
 * stepped light never jumps on the seam. 0 … N − 1. @param {number} t @param {number} T @param {number} hz
 */
export function seamSteps(t, T, hz) {
  const N = stepsIn(T, hz);
  // (a step often changes exactly ON a tick: without the 1e-6 float error decides the side and steps come out a tick
  // short or long)
  return Math.floor(fmod(t, T) / T * N + 0.5 + 1e-6) % N;
}

/**
 * Loop time held in steps (seamSteps), in seconds: put it into any function of t to move that thing on twos, threes …
 * without a jump on the seam. 0 … T. @param {number} t @param {number} T @param {number} [hz] steps per second (15)
 */
export const held = (t, T, hz = 15) => seamSteps(t, T, hz) * T / stepsIn(T, hz);

/**
 * A stepped flicker value in −amp … amp that is seamless over the loop (seamSteps): multiply a light's intensity by
 * (1 + stepFlicker(…)). Keep amp ≤ 0.05 on a light that covers a big area (scenes.md §8.12).
 * @param {number} t @param {number} T @param {number} hz @param {number} [seed] @param {number} [amp] (0.05)
 */
export function stepFlicker(t, T, hz, seed = 0, amp = 0.05) {
  return amp * (2 * hash2(seamSteps(t, T, hz), 0x2c9, seed) - 1);
}

// ---- steady sway in whole px --------------------------------------------------------------------------------------

const SWAY_TABLE_OPTIONS = takes('swayTable', 'T amp hz margin hold');

/**
 * A slow signal as WHOLE PX that never blink. round(amp × wind) steps out and straight back wherever the wind hovers
 * near a half px; here the loop is solved once into a table. A px is left only when the signal is more than
 * .5 + margin px away from it, and one that would be undone within `hold` s is not taken.
 *   const lean = swayTable((t) => loopWind(x, t, T), { T, amp: 3 });           // once per thing
 *   for (…) x = Math.round(x0 + bend * u + lean.at(t, 0.4 * u) * u);           // u 0 pinned … 1 tip: no point blinks
 * Round the rest pose and the lean TOGETHER, as here: rounded apart they step at different points and the thing zigzags.
 * @param {(t: number) => number} fn the signal; it must repeat after T (it throws when it does not)
 * @param {{ T: number, amp?: number, hz?: number, margin?: number, hold?: number }} o
 *   T: s, the loop · amp: px it reaches at fn's loudest moment, whatever fn's own scale (omitted: fn is in px already;
 *   up to 0.5 + margin px, so 0.75, nothing moves) · hz: poses per second (15) · margin: px (0.25) · hold: s (0.2); a there-and-back faster
 *   than this is dropped, so a flutter you want to keep takes 0
 * @returns {{ at: (t: number, late?: number) => number }} px off rest at t; late: s this point trails the tip's signal,
 *   in whole poses, so every point of a thing steps on the same frames
 */
export function swayTable(fn, o) {
  SWAY_TABLE_OPTIONS(o);
  const T = o.T, hz = o.hz ?? 15, N = stepsIn(T, hz);
  const reach = 0.5 + (o.margin ?? 0.25), short = Math.floor((o.hold ?? 0.2) * N / T + 1e-6);
  const want = new Float64Array(N), px = new Int16Array(N);
  let peak = 0;
  for (let i = 0; i < N; i++) { want[i] = fn(i * T / N); peak = Math.max(peak, Math.abs(want[i])); }
  const end = +fn(T);
  if (!(Math.abs(end - want[0]) <= 0.02 * peak)) {   // (NaN too: an fn without a return)
    throw new Error(`swayTable: fn is ${want[0].toFixed(3)} at 0 and ${end.toFixed(3)} at T = ${T}: give it whole cycles per loop (core/period.js wave, loopWind)`);
  }
  const gain = o.amp === undefined ? 1 : peak > 0 ? o.amp / peak : 0;
  // Each step clamps the px into signal ± reach. A lap of clamps is itself one clamp, so the second lap ends on the px
  // it started from: the table closes. Starting from 0 picks the pose nearest to rest where several would close.
  for (let i = 0, at = 0; i < 2 * N; i++) {
    const c = want[i % N] * gain;
    px[i % N] = at = Math.max(Math.ceil(c - reach), Math.min(Math.floor(c + reach), at));
  }
  // a turn (a run of poses with both neighbours on one side) of at most `short` poses is a blink: level it with the
  // nearer neighbour, the shortest first
  for (let len = 1; len <= short; len++) {
    for (let i = 0; i < N; i++) {
      const v = px[i], before = px[(i + N - 1) % N];
      if (v === before) continue;
      let n = 1;
      while (px[(i + n) % N] === v) n++;
      const after = px[(i + n) % N];
      if (n > len || (v > before) !== (v > after)) continue;
      const to = v > before ? Math.max(before, after) : Math.min(before, after);
      for (let k = 0; k < n; k++) px[(i + k) % N] = to;
    }
  }
  return { at: (t, late = 0) => px[(seamSteps(t, T, hz) + N - Math.round(late * N / T) % N) % N] };
}
