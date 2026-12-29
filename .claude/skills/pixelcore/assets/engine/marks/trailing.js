// @ts-check
// marks/trailing — a way of marks.js: WHAT A MOVING THING LEAVES BEHIND: a ribbon after a comet, a thrown torch, a rune on its orbit; the solid smear of
// an edge that goes fast, a hammer, a bat, a wing, a slammed door, in the two or three ticks before it lands.
//
//   life.add(createMarks({ go: trailing({ path: (t, out) => { out[0] = …; out[1] = …; } }), colors: GOLD }));     // a function of time: it closes in a loop
//   life.add(createMarks({ go: trailing({ path: pathOf(torch, { dy: -9 }) }), colors: FIRE }));                 // of a thing: its last places are kept (games)
//   life.add(createMarks({ go: trailing({ edge: (t, out) => { const h = hammer.at(t); out[0] = h.x0; out[1] = h.y0; out[2] = h.x1; out[3] = h.y1; } }), colors: IRON }));
//
// trailing({ … })
//   path      a function (t, out) of px at second t: drawn from where it WAS, nothing kept, whole cycles a loop; or any place that moves (core/plugs.js
//             pathOf: a body, a part, a point of a thread): then its places are kept, tick by tick. A function may answer NaN: nowhere now (torn off, not
//             yet thrown); say it for `step` ticks at least between two places it does not go between
//   edge      instead: both ends of an edge, (t, out) → [x0, y0, x1, y1] with (x1, y1) the tip, or a thing { x, y, x1, y1 }. It smears where the tip goes
//             fast, and thins out toward it: a swing leaves a crescent, a tool at rest nothing
//   len 12 pieces, step 2 ticks each: how long it is in time (an edge: 3, 1) · long: the most px it may trail, for what speeds up or goes round
//   width [2, 1] px, head → tail · dash 1: the share of each piece that is drawn, fixed in the air · fall 0: px/s its old end sinks
//   taper [1, .3]: the share of an edge that marks, head → tail, from the tip · fast 6: px a tick the tip must go
//
// colors: dark → light, the head in the lightest · alpha 1 · style: blend 'add', gain 1.3 (an edge 'alpha', 1), z, on, ramp, lit, air · plane: a layer's plane.
// kit.on = false lets go: what is in the air runs out (of a thing), or it is not drawn (of a function).

import { takes } from '../core/options.js';
import { pathOf } from '../core/plugs.js';
import { FX_LINE_STRIDE } from '../gfx/passes/fx.js';
import { onPlane, CT, CLOOP } from '../live/core.js';
import { FX_OFF, styleOf, told } from './shared.js';

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx */

const OPTIONS = takes('trailing', 'path edge len step long width taper fast dash fall');

/** Behind something that moves (the header).
 * @param {{ path?: any, edge?: any, len?: number, step?: number, long?: number, width?: number[], taper?: number[], fast?: number, dash?: number, fall?: number }} [o] */
export const trailing = (o = {}) => ({ ...o, make });
make.lengths = ['long', 'fall', 'fast']; make.specks = ['width']; make.paths = { path: 2, edge: 4 };
make.word = 'trailing'; make.uses = 'colors alpha style plane';

/** @param {any} o its options @param {import('./shared.js').Common} q @returns {any} */
function make(o, q) {
  OPTIONS(o);
  if (!o.path === !o.edge) throw new Error('trailing: path (what it goes behind) or edge (what it sweeps), one of them');
  if (o.edge) return swept(o, q);
  // (a function of time is asked for the moments themselves; of a thing that moves the last places are kept)
  // (asked at every piece of every frame: a function of yours is called as it is, or each second handed over would be a heap object)
  const own = typeof o.path === 'function' && !o.path.now ? o.path : null, from = own ? null : pathOf(o.path), path = own ?? (/** @type {any} */ (from).now ? null : from);
  const n = Math.max(1, Math.min(200, o.len ?? 12)), every = Math.max(1, Math.round(o.step ?? 2)), w = o.width ?? [2, 1], C = Array.from(/** @type {number[]} */ (q.colors)).reverse(), keepN = (n + 2) * every;
  const cut = Math.max(0, Math.min(1, o.dash ?? 1)), fall = o.fall ?? 0, OUT = new Float32Array(2), B = new Float32Array(n * FX_LINE_STRIDE), HX = new Float32Array(keepN), HY = new Float32Array(keepN).fill(NaN);
  const STY = styleOf({ blend: 'add', gain: 1.3 }, q.style), stat = new Float32Array(2), alpha = q.alpha ?? 1, PT = new Float64Array(3);
  const long = /** @type {number} */ (o.long) > 0 ? +/** @type {number} */ (o.long) : 0, RUN = long ? new Float32Array(n + 1) : null;      // RUN: px of way from the head to each joint
  let tick = 0;
  /** the place at `back` ticks ago (a function of time: at t - back / 60) into OUT; false when there was none */
  const at = (/** @type {number} */ back, /** @type {LiveCtx} */ ctx) => {
    if (!path) { const i = (((tick - back) % keepN) + keepN) % keepN; OUT[0] = HX[i]; OUT[1] = HY[i]; return back < keepN && tick >= back && OUT[1] === OUT[1]; }
    const T = ctx.v[CLOOP]; let t = ctx.v[CT] - back / 60;
    if (T > 0) t -= Math.floor(t / T) * T; else if (t < 0) return false;
    told(path(t, OUT), OUT); return OUT[0] === OUT[0];
  };
  const kit = {
    kind: 'trailing', bounds: new Float32Array([-Infinity, -Infinity, Infinity, Infinity]), count: n, reactive: false, stat, on: true,
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      if (path || !(dt > 0)) return;
      tick++; const i = tick % keepN;
      /** @type {any} */ (from)(ctx.v[CT], PT); HX[i] = PT[0]; HY[i] = kit.on ? PT[1] : NaN;
    },
    /** @param {any} fx @param {LiveCtx} ctx */
    drawFx(fx, ctx) {
      if ((fx.skipAir && STY.air) || (path && !kit.on)) return;
      // pieces stand at whole multiples of `step` of the clock: they stay where they are while the head runs on
      const now = path ? Math.round(ctx.v[CT] * 60) : tick, over = now % every || every;
      let q = 0, last = n - 1, end = 0;
      if (RUN) {                                                 // back along the way until it is `long` px
        if (!at(0, ctx)) return;
        let x = OUT[0], y = OUT[1];
        for (last = 0; last < n; last++) {
          if (!at(over + last * every, ctx)) break;
          RUN[last + 1] = RUN[last] + Math.hypot(OUT[0] - x, OUT[1] - y); x = OUT[0]; y = OUT[1];
          if (RUN[last + 1] >= long) { last++; break; }
        }
        last--; end = Math.min(long, RUN[last + 1]) || 1;
      }
      for (let k = last; k >= 0; k--) {                          // the tail first
        const b1 = k === 0 ? 0 : over + (k - 1) * every, b0 = over + k * every;
        if (b0 <= b1) continue;
        const whole = !RUN || RUN[k + 1] <= long ? 1 : (long - RUN[k]) / (RUN[k + 1] - RUN[k]), b = b1 + (b0 - b1) * whole, to = cut >= 1 ? b1 : b - (b - b1) * cut;
        if (!at(path ? b : Math.round(b), ctx)) continue;
        const x0 = Math.floor(OUT[0]), y0 = Math.floor(OUT[1] + (fall * b) / 60);
        if (!at(path ? to : Math.round(to), ctx)) continue;
        const e = q++ * FX_LINE_STRIDE, u = RUN ? RUN[k] / end : k / n, W1 = w[0] + (w[w.length - 1] - w[0]) * u;
        B[e] = x0 + 0.5; B[e + 1] = y0 + 0.5; B[e + 2] = Math.floor(OUT[0]) + 0.5; B[e + 3] = Math.floor(OUT[1] + (fall * to) / 60) + 0.5;
        B[e + 4] = W1 < 1.5 ? 1 : Math.round(W1); B[e + 5] = C[Math.min(C.length - 1, Math.floor(u * C.length))]; B[e + 6] = alpha;
      }
      if (!q) return;
      fx.style(STY); fx.lines(B, q); fx.style(FX_OFF);
    },
    reset() { tick = 0; HY.fill(NaN); kit.on = true; },
  };
  return onPlane(kit, q.plane, 0, 0);
}

/** { edge }: the px an edge has swept in the last ticks @param {any} o @param {import('./shared.js').Common} c @returns {any} */
function swept(o, { colors, style, alpha = 1, plane }) {
  const n = Math.max(1, Math.min(60, o.len ?? 3)), every = Math.max(1, Math.round(o.step ?? 1)), C = Array.from(/** @type {number[]} */ (colors)).reverse(), keepN = (n + 2) * every, taper = o.taper ?? [1, 0.3], fast = o.fast ?? 6;
  const STY = styleOf({}, style), edge = typeof o.edge === 'function' ? o.edge : null;
  const A = new Float32Array(4), B = new Float32Array(4), PAST = new Float32Array(keepN * 4).fill(NaN), stat = new Float32Array(2);
  let tick = 0;
  /** the edge `back` ticks ago into `out`; false when there was none @param {number} back @param {LiveCtx} ctx @param {Float32Array} out */
  const at = (back, ctx, out) => {
    if (!edge) { const i = (((tick - back) % keepN) + keepN) % keepN; for (let k = 0; k < 4; k++) out[k] = PAST[i * 4 + k]; return back < keepN && tick >= back && out[0] === out[0]; }
    const T = ctx.v[CLOOP]; let t = ctx.v[CT] - back / 60;
    if (T > 0) t -= Math.floor(t / T) * T; else if (t < 0) return false;
    edge(t, out); return out[0] === out[0];
  };
  const kit = {
    kind: 'trailing', bounds: new Float32Array([-Infinity, -Infinity, Infinity, Infinity]), count: n, reactive: false, stat, on: true,
    /** @param {number} dt @param {LiveCtx} _ctx */
    update(dt, _ctx) {
      if (edge || !(dt > 0)) return;
      const i = (++tick % keepN) * 4, f = o.edge;
      PAST[i] = kit.on ? f.x : NaN; PAST[i + 1] = f.y; PAST[i + 2] = f.x1; PAST[i + 3] = f.y1;
    },
    /** @param {any} fx @param {LiveCtx} ctx */
    drawFx(fx, ctx) {
      if ((fx.skipAir && STY.air) || (edge && !kit.on)) return;
      const now = edge ? Math.round(ctx.v[CT] * 60) : tick, first = now % every || every;
      let styled = false;
      for (let k = n - 1; k >= 0; k--) {                         // the tail first; pieces stand still between whole steps, as the ribbon's do
        const b1 = k === 0 ? 0 : first + (k - 1) * every, b0 = first + k * every;
        if (!at(b0, ctx, A) || !at(b1, ctx, B)) continue;
        const way = Math.hypot(B[2] - A[2], B[3] - A[3]);
        if (way < fast * (b0 - b1)) continue;
        if (!styled) { fx.style(STY); styled = true; }
        // a fast tip draws an arc, not a chord: short pieces of the way (what a game keeps is one place a tick)
        const m = edge ? Math.min(12, Math.max(1, Math.ceil(way / 6))) : 1, c = C[Math.min(C.length - 1, Math.floor((k / n) * C.length))];
        for (let j = 1; j <= m; j++) {
          if (m > 1 && !at(b0 - ((b0 - b1) * j) / m, ctx, B)) break;
          const u0 = (k + 1 - (j - 1) / m) / n, u1 = (k + 1 - j / m) / n, s0 = taper[0] + (taper[taper.length - 1] - taper[0]) * u0, s1 = taper[0] + (taper[taper.length - 1] - taper[0]) * u1;
          fx.quad(A[2] + (A[0] - A[2]) * s0, A[3] + (A[1] - A[3]) * s0, A[2], A[3], B[2], B[3], B[2] + (B[0] - B[2]) * s1, B[3] + (B[1] - B[3]) * s1, c, alpha);
          A.set(B);
        }
      }
      if (styled) fx.style(FX_OFF);
    },
    reset() { tick = 0; PAST.fill(NaN); kit.on = true; },
  };
  return onPlane(kit, plane, 0, 0);
}
