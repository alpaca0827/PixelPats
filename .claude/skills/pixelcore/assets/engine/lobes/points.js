// @ts-check
// lobes/points — a look for rise (lobes/rise.js) that brings a body of its own: SOFT POINTS IN A STREAM, that fan out, fade and fall back: a hose, a fountain, the
// lance of a burner, a hiss of air. For what is thin and fast; what has a body is one mass (rise with its other looks).
//
//   life.add(createLobes({ moves: rise({ from: [60, 200], dir: -20, len: 90, speed: 150, bend: [0, 40] }), look: points(), colors: WATER }));
//   const vent = life.add(createLobes({ moves: rise({ from: [300, 240], len: 60, level: (t) => pulse(t, 8, 3, 0, 0.6) }), look: points({ blend: 'add', gain: 1.6, shimmer: 1, blow: 120 }), colors: HOT }));
//   vent.vel(hero.x, hero.y, out); hero.vx += out[0] * dt;                                                         // it pushes what stands in it
//
// points({ ... })
//   count 16  points on its way · alpha .7 · blend 'alpha' | 'add' · gain 1 (over 1 feeds the bloom) · ramp   a name given to r.registerRamps: every px stays on it
//   shimmer 0 px of hot air while it blows · blow 0   px/s it gives a body in it and, when it begins, the scene's wind; or [px/s, seconds of that push]
// Of rise it takes: from · dir −90 · len 48 · speed 150 px/s · size [2, 2] px of a point at the source and at the end · spread .18 share of its way it fans out ·
//   bend [x, y] px its end is off its way ([0, 0]; [0, 40] falls back) · level: 0 shut, up to .5 a hiss (that share of its way, dimmer), over .5 open. A
//   function of the second is asked for the moment a point was born, so the stream grows out and trails off by itself.
//   Of every way: colors thin → dense (what it has at its end … at the source) · z 0 · seed · unit. It is no mass: edge, inside and foot are refused.
//
// HANDS OUT  level · now · vel(x, y, out) px/s it blows with there · moveTo(x, y) · at(u, out).
// COST  one point each, no light.

import { takes } from '../core/options.js';
import { snapPeriod } from '../core/period.js';
import { makeRng } from '../core/rng.js';
import { FX_POINT_STRIDE } from '../gfx/passes/fx.js';
import { instSeed, onPlane, CDT, CT, CLOOP } from '../live/core.js';
import { TAU, amount, handOut, heldBy, memoryOf, meterOf, noUse } from './shared.js';

const OPTIONS = takes('points', 'count alpha blend:add|alpha|mix gain ramp shimmer blow');
const OFF = Object.freeze({ blend: /** @type {'alpha'} */ ('alpha'), lit: false, gain: 1, z: 0, air: false, on: null, absorb: 1, ramp: null, thin: 0, parallax: null });

/**
 * Soft points in a stream: a look for rise (the header).
 * @param {{ count?: number, alpha?: number, blend?: 'alpha' | 'add' | 'mix', gain?: number, ramp?: string | null, shimmer?: number, blow?: number | ArrayLike<number> }} [o]
 */
export const points = (o = {}) => { OPTIONS(o); return { ...o, name: 'points', rises: stream, check: OPTIONS }; };

/** @param {any} m what rise was given @param {any} o @param {import('./shared.js').Common} q */
function stream(m, o, q) {
  OPTIONS(o); noUse('points', m, 'to w grow sway drift beats along dens'); noUse('points', q, 'edge inside foot sun wind push front');
  const k = q.S.k, held = heldBy(m.from, 'points'), x = Math.round(held.at0[0]), y = Math.round(held.at0[1]), len = m.len ?? 48 * k, a = ((m.dir ?? -90) * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
  const speed = m.speed ?? 150 * k, size = m.size ?? [Math.max(1, 2 * k), Math.max(1, 2 * k)], s0 = size[0] ?? size, s1 = size[1] ?? s0, spread = m.spread ?? 0.18, ux = m.bend ? m.bend[0] : 0, uy = m.bend ? m.bend[1] : 0;
  const n = o.count ?? 16, alpha = o.alpha ?? 0.7, shimmer = o.shimmer ?? 0, C = q.colors, nc = C.length, comes = amount(m.level), mem = memoryOf(comes), pad = Math.max(s0, s1) + len * spread;
  const SHIM = { row: 1, cell: k === 1 ? 16 : Math.max(4, Math.round(16 * k)), edge: 0.4, parallax: 1 };
  const STY = { blend: o.blend ?? 'alpha', lit: false, gain: o.gain ?? 1, z: q.z ?? 0, air: true, on: null, absorb: 1, ramp: o.ramp ?? null, thin: 0, parallax: null };
  const PH = new Float32Array(n), PB = new Float32Array(n * FX_POINT_STRIDE), stat = new Float32Array(2), rng = makeRng(instSeed(x, y, (q.seed ?? 0) + 0x1e7));
  for (let i = 0; i < n; i++) PH[i] = rng() * TAU;
  /** seconds on its way in this loop, that loop */ const C0 = new Float64Array([len / speed, -1]), at = [0, 0];
  /** @type {any} */
  const kit = {
    kind: 'rise', bounds: new Float32Array([Math.min(x, x + dx * len) + Math.min(0, ux) - pad, Math.min(y, y + dy * len) + Math.min(0, uy) - pad, Math.abs(dx * len) + pad * 2 + Math.abs(ux), Math.abs(dy * len) + pad * 2 + Math.abs(uy)]),
    count: n, reactive: false, stat,
    at(/** @type {number} */ u, /** @type {any} */ out) { out[0] = x + at[0] + dx * len * u + ux * u * u; out[1] = y + at[1] + dy * len * u + uy * u * u; },
    /** @param {number} dt @param {import('../live/core.js').LiveCtx} ctx */
    update(dt, ctx) {
      const T = ctx.v[CLOOP], t = ctx.v[CT], was = kit.now;
      if (C0[1] !== T) { C0[1] = T; C0[0] = snapPeriod(len / speed, T); }
      if (comes.now) kit.level = comes.now(t);
      mem.note(t, kit.level); kit.now = mem.at(t, T, kit.level);
      if (held.path) kit.follow(t);
      kit.stirs(ctx, was);
      stat[0] = kit.now > 0 ? speed * ctx.v[CDT] * (kit.now > 0.5 ? 1 : 0.25) : 0;
    },
    /** @param {any} fx @param {import('../live/core.js').LiveCtx} ctx */
    drawFx(fx, ctx) {
      if (fx.skipAir) return;
      const T = ctx.v[CLOOP], t0 = ctx.v[CT], t = T > 0 ? t0 - Math.floor(t0 / T) * T : t0, tp = C0[0], hot = shimmer > 0 && kit.now > 0.5 && !kit.plane;
      let i = 0;
      for (let j = 0; j < n; j++) {
        const f = t / tp + j / n, u = f - Math.floor(f), born = mem.at(t0 - u * tp, T, kit.level);
        if (!(born > 0.02) || (born <= 0.5 && u > born)) continue;
        const al = alpha * Math.min(1, u * 8) * (1 - u) * (born > 0.5 ? 1 : 0.6);
        if (!(al > 0)) continue;
        const along = u * len, wob = Math.sin(PH[j] + u * 5) * along * spread, s = s0 + (s1 - s0) * u, b = i++ * FX_POINT_STRIDE;
        PB[b] = x + at[0] + dx * along - dy * wob + ux * u * u; PB[b + 1] = y + at[1] + dy * along + dx * wob + uy * u * u;
        PB[b + 2] = s; PB[b + 3] = C[nc - 1 - Math.min(nc - 1, (u * nc) | 0)]; PB[b + 4] = al; PB[b + 5] = s >= 2.5 ? 1 : 0;
      }
      if (i === 0) return;
      fx.style(STY); fx.points(PB, i);
      if (hot) { const B = kit.bounds; fx.shimmerStyle(SHIM); fx.shimmer(Math.round(B[0]), Math.round(B[1]), Math.round(B[2]), Math.round(B[3]), shimmer, T > 0 ? t * Math.max(1, Math.round(1.3 * T)) / T : t * 1.3); }
      fx.style(OFF);
    },
    reset() { mem.clear(); kit.level = comes.start; kit.now = 0; stat[0] = stat[1] = 0; },
  };
  meterOf(kit, comes.start); handOut(kit, held, at, o.blow ?? 0, pad, len);
  return onPlane(kit, q.plane, x, y);
}
