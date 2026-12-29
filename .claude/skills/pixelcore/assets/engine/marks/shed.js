// @ts-check
// marks/shed — a way of marks.js: MARKS THAT COME OFF SOMETHING and are gone after their life: sparks from the point of a tool, smoke along the way a thing
// goes, drips from a gutter, motes, anything sparse that rises, falls or streams for ever. Each is born where its source WAS then and is a function of its
// age: nothing is kept, so it closes in a loop, starts in the middle and may be drawn at any second. They meet nothing: what does is particles.js.
//
//   life.add(createMarks({ go: shed({ path: tip, rate: 60, life: 0.4, speed: [40, 120], angle: -90, spread: 140, gravity: 300 }), colors: HOT, style: { blend: 'add' } }));
//   life.add(createMarks({ go: shed({ path: tip, rate: 14, life: 2.4, speed: [10, 18], angle: -90, spread: 20, size: [2, 6], wind: 1 }), colors: SMOKE, alpha: [0, 0.4, 0.2, 0], push: wind }));
//   const motes = createMarks({ go: shed({ count: 14, life: 3 }), seed: 5, look: (fx, m) => fx.rect(m.a * 640, 200 + m.b * 90, 1, 1, PALE, Math.sin(m.age * 3.14)) });
//   motes.drawAt(r.fx, t, T);                          // without a life: at second t, in a loop of T (0: none)
//
// shed({ … })     px, seconds, degrees (0 right, 90 down); pairs are [least, most] of each mark, or a start and an end
//   path          where they come off: a function (t, out) of px at second t, or any place that moves (core/plugs.js pathOf: a tip, a body, a point of a
//                 thread: its last places are kept, in games), or places [[x, y], …]: each comes off one of them · box [w, h]: how wide it is there
//   count, or rate 12 a second · life 1: of each (in a loop the nearest that divides it)
//   angle -90, spread 360, speed 0 · inherit 0: the share of the source's own speed they keep · gravity 0 px/s² · drag 0 a second · sway 0 px
//   wind 1        the share of `push` they drift with
//   size 1, tones [1, .4]: px, and shares of `colors` (dark → light), over their life: any number of keys
//
// alpha 1, or keys over their life · look (fx, m) => { … } instead of a square: m { x, y, vx, vy px/s, age 0..1, i, cycle, a, b: two numbers 0..1 of its own,
// new in every life, size, color, alpha, level } · push · level, glow: what lights them (marks.js) · style: blend, gain, z, on, ramp, lit, air · plane.
// kit.on = false lets go: what is in the air runs out (of a thing), or it is not drawn (of a function). No allocation in update / draw.

import { hash2 } from '../core/rng.js';
import { takes } from '../core/options.js';
import { snapPeriod } from '../core/period.js';
import { pathOf, placesOf } from '../core/plugs.js';
import { FX_POINT_STRIDE } from '../gfx/passes/fx.js';
import { onPlane, CT, CLOOP } from '../live/core.js';
import { AIR_AT, AIR_V, DEG, FX_OFF, LIT, TAU, carriedBy, inLight, styleOf, told } from './shared.js';

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx */

const OPTIONS = takes('shed', 'path box count rate life angle spread speed inherit gravity drag sway wind size tones');
/** keys over a life, read at u 0..1 @param {ArrayLike<number>} k @param {number} u */
const keyed = (k, u) => { const n = k.length - 1, p = u * n, i = p >= n ? n : Math.floor(p); return i >= n ? k[n] : k[i] + (k[i + 1] - k[i]) * (p - i); };
/** @param {any} v @param {ArrayLike<number>} none @returns {ArrayLike<number>} */
const keys = (v, none) => (v === undefined || v === null ? none : typeof v === 'number' ? [v] : v);

/** Marks that come off something (the header).
 * @param {{ path?: any, box?: number[], count?: number, rate?: number, life?: number, angle?: number, spread?: number, speed?: number | number[], inherit?: number,
 *   gravity?: number, drag?: number, sway?: number, wind?: number, size?: number | number[], tones?: number | number[] }} [o] */
export const shed = (o = {}) => ({ ...o, make });
make.lengths = ['box', 'speed', 'gravity', 'sway', 'path.*.0', 'path.*.1', 'path.*.x', 'path.*.y']; make.specks = ['size']; make.paths = { path: 2 };
make.word = 'shed'; make.uses = 'colors alpha look style push level glow plane';

/** @param {any} o its options @param {import('./shared.js').Common} q @returns {any} */
function make(o, q) {
  OPTIONS(o);
  if (q.look !== null && typeof q.look !== 'function') throw new Error('shed: look: a function (fx, m) that draws one mark');
  const want = o.life ?? 1, n = Math.max(1, Math.min(4000, Math.round(o.count ?? (o.rate ?? 12) * want))), seed = (q.seeded ?? 1) | 0;
  if (!(want > 0)) throw new Error('shed: life: seconds, over 0');
  const spots = o.path && Array.isArray(o.path) && typeof o.path[0] === 'object' ? placesOf(o.path) : null, own = typeof o.path === 'function' && !o.path.now, path = spots || !o.path ? null : own ? o.path : pathOf(o.path), kept = !!path && !!path.now;
  const box = o.box ?? null, angle = (o.angle ?? -90) * DEG, spread = (o.spread ?? 360) * DEG, speed = keys(o.speed, [0]), s0 = speed[0], s1 = speed[speed.length - 1] - s0;
  const inherit = path ? o.inherit ?? 0 : 0, gravity = o.gravity ?? 0, drag = Math.max(0, o.drag ?? 0), sway = o.sway ?? 0, wind = o.wind ?? 1, push = q.push, look = q.look, lit = q.lit, glow = q.glow;
  const size = keys(o.size, [1]), tones = keys(o.tones, [1, 0.4]), alpha = keys(q.alpha, [1]), colors = /** @type {ArrayLike<number>} */ (q.colors), top = colors.length - 1, moves = s0 !== 0 || s1 !== 0 || gravity !== 0 || inherit !== 0;
  const phase = new Float32Array(n), STY = styleOf({}, q.style), PT = new Float64Array(3), WAS = new Float64Array(3), PB = look ? null : new Float32Array(n * FX_POINT_STRIDE);
  for (let i = 0; i < n; i++) phase[i] = hash2(i, 7, seed);
  // of a thing that moves by itself: where it was, tick by tick
  const keepN = kept ? Math.ceil(want * 120) + 3 : 1, HX = new Float32Array(keepN), HY = new Float32Array(keepN).fill(NaN);
  let tick = 0, had = -1, life = want, cycles = 0;
  /** what a look is told; one object, written anew for each */
  const M = { x: 0.5, y: 0.5, vx: 0.5, vy: 0.5, age: 0.5, i: 0, cycle: 0, a: 0.5, b: 0.5, size: 0.5, color: 0, alpha: 0.5, level: 0.5 };
  /** where the source was `back` s before second t, into `out`; false when there was none */
  const source = (/** @type {number} */ t, /** @type {number} */ back, /** @type {number} */ T, /** @type {Float64Array} */ out) => {
    if (kept) {
      const b = Math.round(back * 60), i = (((tick - b) % keepN) + keepN) % keepN;
      out[0] = HX[i]; out[1] = HY[i];
      return b < keepN && tick >= b && out[1] === out[1];
    }
    let s = t - back;
    if (T > 0) s -= Math.floor(s / T) * T; else if (s < 0) return false;
    told(/** @type {any} */ (path)(s, out), out);
    return true;
  };
  /** in play: which life of mark i the air is kept for, and the mean of that it has lived through, px/s, and s of it */
  const LIFE = push !== null && push.blows !== undefined && push.from.every(Array.isArray) ? null : push && new Float64Array(n).fill(NaN), BLEW = new Float64Array(LIFE ? n * 3 : 0), carried = push === null ? null : carriedBy(push);
  /** where mark i is at second AT[9] of a loop of T, the air left out: x, y, age 0..1 and in s, which life, px/s, two numbers of its own */
  const AT = new Float64Array(10);
  const stand = (/** @type {number} */ i, /** @type {number} */ T) => {
    const now = AT[9];
      const v = now / life + phase[i], age = v - Math.floor(v), a = age * life;
      let c = Math.floor(v);
      if (cycles > 0) c = ((c % cycles) + cycles) % cycles;          // the same lives every loop
      const r1 = hash2(i, c * 2 + 1, seed), r2 = hash2(i, c * 2 + 2, seed ^ 0x5bd1);
      let x = 0, y = 0, vx = 0, vy = 0;
      if (spots) { const s = spots[Math.min(spots.length - 1, Math.floor(hash2(i, c, seed ^ 0x2c1b) * spots.length))]; x = s[0]; y = s[1]; }
      else if (path) { if (!source(now, a, T, PT)) return false; x = PT[0]; y = PT[1]; }
      if (box) { x += (r1 - 0.5) * box[0]; y += (r2 - 0.5) * box[1]; }
      if (moves) {
        const g = angle + (hash2(i, c * 2 + 1, seed ^ 0x2545) - 0.5) * spread, s = s0 + s1 * hash2(i, c * 2 + 2, seed ^ 0x1e37);
        vx = Math.cos(g) * s; vy = Math.sin(g) * s;
        if (inherit !== 0 && source(now, a + 1 / 60, T, WAS)) { vx += (PT[0] - WAS[0]) * 60 * inherit; vy += (PT[1] - WAS[1]) * 60 * inherit; }
        const e = drag > 0 ? Math.exp(-drag * a) : 1, far = drag > 0 ? (1 - e) / drag : a;
        x += vx * far; y += vy * far + (drag > 0 ? (gravity / drag) * (a - far) : gravity * a * a * 0.5);
        vx *= e; vy = vy * e + gravity * far;
      }
      if (sway !== 0) x += sway * (Math.sin((r2 + age) * TAU) - Math.sin(r2 * TAU));
    AT[0] = x; AT[1] = y; AT[2] = age; AT[3] = a; AT[4] = c; AT[5] = vx; AT[6] = vy; AT[7] = r1; AT[8] = r2;
    return true;
  };
  /** the lives of a loop of T */
  const looped = (/** @type {number} */ T) => { if (T !== had) { had = T; life = snapPeriod(want, T); cycles = T > 0 ? Math.round(T / life) : 0; } };
  const kit = {
    kind: 'shed', bounds: new Float32Array([-Infinity, -Infinity, Infinity, Infinity]), count: n, reactive: false, stat: new Float32Array(2), on: true,
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      if (!(dt > 0)) return;
      if (kept) { const i = ++tick % keepN; /** @type {any} */ (path)(ctx.v[CT], PT); HX[i] = PT[0]; HY[i] = kit.on ? PT[1] : NaN; }
      if (LIFE === null || wind === 0 || ctx.v[CLOOP] > 0) return;
      // each mark goes on with the air it is in: the mean of all it has lived through (steady air stays what it is to the bit)
      looped(0); AT[9] = ctx.v[CT];
      for (let i = 0, b = 0; i < n; i++, b += 3) {
        if (!stand(i, 0)) continue;
        push.vel(Math.floor(AT[0]) | 0, Math.floor(AT[1]) | 0, AIR_V);
        if (LIFE[i] !== AT[4]) { LIFE[i] = AT[4]; BLEW[b] = AIR_V[0]; BLEW[b + 1] = AIR_V[1]; }
        else if (AT[3] > BLEW[b + 2]) { const k = (AT[3] - BLEW[b + 2]) / AT[3]; BLEW[b] += (AIR_V[0] - BLEW[b]) * k; BLEW[b + 1] += (AIR_V[1] - BLEW[b + 1]) * k; }
        BLEW[b + 2] = AT[3];
      }
    },
    /** @param {any} fx @param {LiveCtx} ctx */
    drawFx(fx, ctx) { kit.drawAt(fx, ctx.v[CT], ctx.v[CLOOP]); },
    /** Draw them as they are at second t, without a life. @param {any} fx @param {number} t @param {number} [T] the loop, s (0: none) */
    drawAt(fx, t, T = 0) {
      if ((fx.skipAir && STY.air) || (!kept && !kit.on)) return;
      looped(T);
      const now = T > 0 ? t - Math.floor(t / T) * T : t;
      let m = 0; AT[9] = now;
      fx.style(STY);
      for (let i = 0; i < n; i++) {
        if (!stand(i, T)) continue;
        const age = AT[2], a = AT[3], c = AT[4], vx = AT[5], vy = AT[6], r1 = AT[7], r2 = AT[8]; let x = AT[0], y = AT[1];
        if (push !== null && wind !== 0) {
          if (T > 0) { AIR_AT[0] = now; AIR_AT[1] = a; AIR_AT[2] = T; /** @type {any} */ (carried)(Math.floor(x) | 0, Math.floor(y) | 0); }
          else if (LIFE !== null && LIFE[i] === c) { AIR_V[0] = BLEW[i * 3]; AIR_V[1] = BLEW[i * 3 + 1]; }
          else push.vel(Math.floor(x) | 0, Math.floor(y) | 0, AIR_V);
          x += AIR_V[0] * wind * a; y += AIR_V[1] * wind * a;
        }
        let col = colors[Math.round(keyed(tones, age) * top)], level = 0;
        LIT[1] = keyed(alpha, age);
        if (lit !== null) { lit(Math.floor(x) | 0, Math.floor(y) | 0); level = LIT[0]; col = inLight(col, glow, colors[top]); }
        if (look !== null) {
          M.x = x; M.y = y; M.vx = vx; M.vy = vy; M.age = age; M.i = i; M.cycle = c; M.a = r1; M.b = r2; M.size = keyed(size, age); M.color = col; M.alpha = LIT[1]; M.level = level;
          look(fx, M);
          continue;
        }
        const b = m++ * FX_POINT_STRIDE, P = /** @type {Float32Array} */ (PB);
        P[b] = x; P[b + 1] = y; P[b + 2] = keyed(size, age); P[b + 3] = col; P[b + 4] = LIT[1]; P[b + 5] = 0;
      }
      if (m > 0) fx.points(PB, m);
      fx.style(FX_OFF);
    },
    reset() { tick = 0; HY.fill(NaN); if (LIFE) LIFE.fill(NaN); kit.on = true; },
  };
  return onPlane(kit, q.plane, 0, 0);
}
