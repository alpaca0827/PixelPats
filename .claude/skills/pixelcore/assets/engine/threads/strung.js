// @ts-check
// threads/strung — a way of threads.js: BETWEEN TWO PLACES, which may move. It sags, sways and heaves, and carries loads.
//
//   const line = life.add(createThreads({ held: strung({ from: [80, 60], to: [240, 72], sag: 14 }), colors: HEMP,
//     loads: [{ u: 0.3, w: 11, h: 13, shape: SHIRT }, { u: 0.6, mark: 'block', emissive: 120 }] }));
//   line.ends(x0, y0, x1, y1);   line.end(1, boat.x, boat.y);             // its two places; mover.tie(line, 1, dx, dy) keeps one on a mover
//   createThreads({ held: strung({ from, to, real: { tear: 1.12, collide: true } }), colors })      // real points: dragged, cut, torn
//   strung({ from: mast, to: pier, sag: [2, 26], level: winch })                                    // drawn tight at 0, let out at 1: what hangs on it goes up
//   strung({ from: quay, to: boat, len: 90 })                                                       // it keeps its length, whatever the boat does
//
// strung({ ... })
//   from, to   [x, y] each, or what moves: a mover, a part, a path (core/plugs.js, pathOf), which it follows · th 1 px · strands 1: more of them hang a little lower
//   sag        px in the middle (an eighth of the length), or len: the px of thread there are: the nearer its places come the deeper it hangs, further
//              apart than that it is tight. Either may be [drawn in, let out] with level: 0 … 1, a number, a function of t, a motion, a spring.
//              The deeper it hangs the slower and the wider it swings; less than 0 px it stands up over its places
//   dangle 0   threads that hang from it · fray 0 stubs near its ends
//   real       points of a simulation in place of a formula: { gravity 300 px/s2, response 4 to the wind, tear 0, collide false, bodies false }
//
// LOADS: a list, or one for all with every: px. Each of them:
//   u 0 … 1 where it rides · len 3: px of thread between the line and it · colors a ramp of its own · color one tone of a mark
//   shape      rows of [x, y, w, h (shares of its box), tone 0..1, 1 = glass], in a box of w x h px (5 x 5); it leans as the line does
//   mark       in place of a shape: 'block' 2 x 3 px · 'tip' the thread's last px · 'dot' 2 x 2 on the line · 'wedge' a point that leans
//   emissive   0: the glow of its glass, or of the mark. It blooms; gi: true: and lights its surroundings as well
//
// TORN. A thread breaks when its load or a blow (an impact of life.impact) has it at more than `tear` times its length. What hangs is stretched
// already, to 1.06: 1.12 is a weak line. Halves hang on from their ends. A piece that comes off falls; `collide` keeps it, and the line,
// out of the scene's solids, else it is put away after 400 px. `bodies`: an actor puts it aside, else he only drags it along.
// Hands out at(u, out), xs, ys, n, sag, rope (the simulation), ends(), end(i, x, y), cut(x0, y0, x1, y1): how many links went, torn(u0, u1): is it torn there?

import { takes } from '../core/options.js';
import { hash2 } from '../core/rng.js';
import { makeStyle } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';
import { makeRope, STICK_DEAD } from '../phys/verlet.js';
import { swing, periodOf, ampOf, instSeed, CT, CLOOP } from '../live/core.js';
import { FEEL, F_X, F_Y, F_LATE, F_A, F_B, F_OUT, Q_GROUND, cueRung } from '../live/cue.js';
import { ARG, S, TAU, TOLD, bodyOf, clamp, deep, drawBody, depthOf, follow, heldBy, lengthOf, looped, passOf, seg, shove, stepSim, stylesOf, tone } from './shared.js';

const OPTIONS = takes('strung', 'from to sag len level th strands dangle fray real'), REAL = takes('strung: real', 'gravity response tear collide bodies');
const LOAD = takes('strung: a load', 'u len w h shape mark:block|tip|dot|wedge colors color emissive gi every');

/** @typedef {{ gravity?: number, response?: number, tear?: number, collide?: boolean, bodies?: boolean }} Real
 * @typedef {{ u?: number, len?: number, w?: number, h?: number, shape?: ReadonlyArray<ReadonlyArray<number>>, mark?: 'block' | 'tip' | 'dot' | 'wedge',
 *   colors?: number[], color?: number, emissive?: number, gi?: boolean, every?: number }} Load */

/** Between two places (the header).
 * @param {{ from: import('./shared.js').Place, to: import('./shared.js').Place, sag?: number | ArrayLike<number>, len?: number | ArrayLike<number>, level?: any, th?: number, strands?: number,
 *   dangle?: number, fray?: number, real?: Real }} o */
export const strung = (o) => ({ ...o, make: string });

/** the loads as they are drawn @param {any} loads @param {number} span @param {import('./shared.js').Common} q @param {number} z */
function ridersOf(loads, span, q, z) {
  /** @type {Load[]} */ const list = Array.isArray(loads) ? loads : loads.u !== undefined ? [loads] : [];
  if (Array.isArray(loads)) loads.forEach(LOAD); else LOAD(loads);
  if (!list.length && loads.every > 0) for (let k = 1, m = Math.floor(span / loads.every); k < m; k++) list.push({ color: tone(q.ramp, k & 1 ? 1 : 0.6), ...loads, u: k / m });
  return list.map((r) => {
    const mark = r.shape ? null : r.mark ?? 'block', e = r.emissive ?? 0;
    return { u: Math.fround(clamp(r.u ?? 0.5, 0, 1)), len: Math.round(r.len ?? 3), color: r.color ?? tone(q.ramp, 1), mark, glow: e > 0 ? makeStyle({ z, occ: 0, emis: e, emisGI: r.gi ? null : 0, outline: null, mat: q.mat ?? 0 }) : null,
      body: r.shape ? bodyOf(r.shape, Math.max(1, Math.round(r.w ?? 5 * q.UK)), Math.max(1, Math.round(r.h ?? 5 * q.UK)), r.colors ?? q.ramp) : null };
  });
}

/** @param {any} h @param {import('./shared.js').Common} q @returns {import('./shared.js').Way} */
function string(h, q) {
  OPTIONS(h); REAL(h.real);
  const { UK, ramp } = q, F = /** @type {any[]} */ ([heldBy(h.from), heldBy(h.to)]), a0 = F[0].at0 ?? [0, 0], a1 = F[1].at0 ?? [a0[0] + 40 * UK, a0[1]], E = new Float32Array([a0[0], a0[1], a1[0], a1[1]]), span = Math.hypot(E[2] - E[0], E[3] - E[1]) || 1;
  const own = h.len !== undefined, Q = own ? lengthOf('strung: len', h.len, h.level, 0) : lengthOf('strung: sag', h.sag ?? span / 8, h.level), sag = own ? deep(Q.most, E[2] - E[0], E[3] - E[1]) : Q.most, th = h.th ?? 1, ns = Math.max(1, Math.round(h.strands ?? 1)), reach = q.reach ?? 10 * UK, real = h.real === true ? {} : h.real || null;
  const seed = instSeed(E[0], E[1], q.seed), pass = passOf(q), z = depthOf(q, Z.PROP - 0.01), ST = stylesOf({ ...q, z }, z)[0], cLine = tone(ramp, 0.25);
  /** px of line where it hangs deepest: a node every 8 of them */ const most = own ? Math.max(span, Q.most) : Q.moves ? Math.hypot(span, 2 * Math.max(Q.most, -Q.least)) : span;
  const n = clamp(Math.round(most / 8) + 1, 5, 24), amp = ampOf(span * 0.5, q.gain, seed), wv = TAU / periodOf(span * 0.5, seed), ph = hash2(seed & 0xffff, 3, 5) * TAU;
  const bx = new Float32Array(n), by = new Float32Array(n), xs = new Float32Array(n * ns), ys = new Float32Array(n * ns), lean = new Float32Array(1), leanV = new Float32Array(1), bounds = new Float32Array(4);
  /** @type {any} */ const rope = real ? makeRope({ x: E[0], y: E[1] }, { x: E[2], y: E[3] }, n - 1, {
    length: span * (1 + (8 / 3) * (sag / span) * (sag / span)), pinB: true, collide: !!real.collide, wrap: !!real.collide, tear: real.tear, windResponse: (real.response ?? 4) * q.wind, gravity: real.gravity ?? 300 * UK, iterations: 30, damping: 0.975 }) : null;
  const loads = ridersOf(q.loads, span, q, z), below = loads.reduce((m, l) => (l.body ? Math.max(m, l.len + l.body.h + 2) : m), 12);       // px the bounds reach under the line
  const nd = Math.max(0, Math.round(h.dangle ?? 0)), nt = nd + Math.max(0, Math.round(h.fray ?? 0)), tu = new Float32Array(nt), tl = new Float32Array(nt), tb = new Float32Array(Math.max(1, nt) * S);
  for (let i = 0; i < nt; i++) {
    const r = hash2(i, 31, seed), e = hash2(i, 32, seed);
    tu[i] = i < nd ? 0.12 + 0.76 * r : e < 0.5 ? 0.02 + 0.1 * r : 0.98 - 0.1 * r; tl[i] = i < nd ? 3 + Math.floor(e * 5) : 1 + (i & 1);
    tb[i * S + 4] = 1; tb[i * S + 5] = tone(ramp, 0.5);
  }
  let L = span, roped = false;
  /** px it hangs now (without its heave), px of thread there are, and how much slower and wider it swings than where it hangs `usual` px */
  let hangs = sag, thread = own ? Q.most : 0, slow = 1;
  const varies = own || Q.moves, usual = sag > 0 ? sag : span / 8, over = own ? 0 : Math.max(0, -Q.least), OWN = new Float64Array(1), PO = new Float64Array(3);
  /** its idle clock is live[CLOCK] (-1: it starts with the scene's); in a loop it is known beforehand @type {ReturnType<typeof looped> | null} */
  let round = null;
  const CLOCK = 3;
  /** @param {number} t @param {number} x @param {number} y px from one place to the other */ const pull = (t, x, y) => {
    if (own) { thread = Q.at(t); hangs = deep(thread, x, y); } else hangs = Q.at(t);
    slow = clamp(Math.sqrt(Math.abs(hangs) / usual), 0.2, 2);
  };
  /** the px an end is at in t s of a loop, as far as one can know @param {number} i @param {number} t @param {number} k */
  const endAt = (i, t, k) => { const f = F[i]; if (!f.path || f.path.now) return (i ? a1 : a0)[k]; f.path(t, PO); return PO[k]; };
  /** @param {number} T */ const bake = (T) => {
    let c = 0;
    return looped(T, 1, (t, dt) => { const m = t + dt * 0.5; pull(m, endAt(1, m, 0) - endAt(0, m, 0), endAt(1, m, 1) - endAt(0, m, 1)); c += dt / slow; }, (W, o) => { if (o === 0) c = 0; W[o] = c; });
  };
  /** sideways lean and heave of the middle and how deep it hangs, px, and its places (now: this tick's; drawn: what a stitched loop shows) */
  const now = new Float64Array(7), drawn = new Float64Array(7), live = new Float64Array(4), AT = new Float32Array(2);
  /** is the line torn between points i and i + 1? @param {number} i */
  const gap = (i) => roped && rope.sim.dead > 0 && rope.sim.stickMode[rope.firstStick + i] === STICK_DEAD;
  /** the point of the line at u, unrounded (beside a tear: its end) @param {number} u @param {Float32Array | number[]} out */
  const at = (u, out) => {
    const f = clamp(u, 0, 1) * (n - 1), i = Math.min(n - 2, Math.floor(f)), k = gap(i) ? Math.round(f - i) : f - i;
    out[0] = bx[i] + (bx[i + 1] - bx[i]) * k; out[1] = by[i] + (by[i + 1] - by[i]) * k;
  };
  /** lean (without the push of a body) and heave at ARG = time, loop length, wind; the heave's swing -1..1 is left in ARG[0] */
  const aim = () => {
    const T = ARG[1], wa = ARG[2], wide = amp * slow;
    if (T > 0 && round) {
      round.read(ARG[0], OWN);
      const t = ARG[0] + (OWN[0] * T) / round.gain[0], w = (wv * round.gain[0]) / T;
      now[0] = swing(t, w, ph, T); ARG[0] = swing(t, w * 1.7, ph + 1.3, T);
    } else {
      const t = live[CLOCK] >= 0 ? live[CLOCK] : ARG[0];
      now[0] = swing(t, wv, ph, T); ARG[0] = swing(t, wv * 1.7, ph + 1.3, T);
    }
    now[0] = wide * (now[0] * (1 + wa) + wa * 0.6); now[1] = 0.35 * wide * ARG[0]; now[2] = hangs;
    for (let k = 0; k < 4; k++) now[3 + k] = E[k];
  };
  /** the line (the formula, or the rope when `roped`), its strands and threads */
  const pose = () => {
    const mid = xs[n >> 1], side = drawn[0], heave = drawn[1], sag = drawn[2], x0 = drawn[3], y0 = drawn[4], x1 = drawn[5], y1 = drawn[6];
    for (let j = 0; j < n; j++) {
      const u = j / (n - 1), b = 4 * u * (1 - u);
      if (roped) { bx[j] = rope.sim.x[rope.first + j]; by[j] = rope.sim.y[rope.first + j]; }
      else { bx[j] = x0 + (x1 - x0) * u + b * side; by[j] = y0 + (y1 - y0) * u + b * (sag + heave); }
      for (let s = 0; s < ns; s++) { xs[s * n + j] = Math.floor(bx[j] + (s ? b * side * 0.3 * s : 0)) + 0.5; ys[s * n + j] = Math.floor(by[j] + b * sag * 0.2 * s) + 0.5; }
    }
    for (let i = 0; i < nt; i++) { at(tu[i], AT); seg(tb, i, AT[0], AT[1] + 1, AT[0] - (i < nd ? side * 0.3 : 0), AT[1] + tl[i]); }
    TOLD[1] = Math.abs(xs[n >> 1] - mid);
  };
  const fit = () => {
    bounds[0] = Math.min(E[0], E[2]) - reach; bounds[1] = Math.min(E[1], E[3]) - 4 - over; bounds[2] = Math.abs(E[2] - E[0]) + reach * 2; bounds[3] = Math.abs(E[3] - E[1]) + (own ? deep(Q.most, E[2] - E[0], E[3] - E[1]) : sag) + amp * 2 + below + 4 + over;
  };
  const rest = () => {
    lean.fill(0); leanV.fill(0); roped = false; live[CLOCK] = -1; if (varies) pull(0, E[2] - E[0], E[3] - E[1]); ARG.fill(0); aim(); drawn.set(now); pose();
    if (!rope) return;
    if (rope.sim.dead) { rope.sim.mend(); for (let j = 1; j + 1 < n; j++) rope.sim.unpin(rope.first + j); }
    for (let j = 0; j < n; j++) { const k = rope.first + j; rope.sim.x[k] = rope.sim.px[k] = bx[j]; rope.sim.y[k] = rope.sim.py[k] = by[j]; }
  };
  fit(); rest();
  return {
    kind: 'strung', bounds, count: ns + loads.length + nt, origin: E,
    out: {
      at, xs, ys, n, rope,
      /** is it torn between the shares u0 and u1? */ torn(/** @type {number} */ u0, /** @type {number} */ u1) { for (let j = Math.floor(u0 * (n - 1)); j < u1 * (n - 1) && j < n - 1; j++) if (gap(j)) return true; return false; },
      /** px it hangs now */ get sag() { return hangs; },
      cut: (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) => (rope ? rope.sim.cut(x0, y0, x1, y1) : 0),
      ends(/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) { this.end(0, x0, y0); this.end(1, x1, y1); },
      end(/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ y) {
        const k = i ? 2 : 0;
        if (E[k] === x && E[k + 1] === y) return;
        E[k] = x; E[k + 1] = y; L = Math.sqrt((E[2] - E[0]) * (E[2] - E[0]) + (E[3] - E[1]) * (E[3] - E[1])) || 1; fit();
        if (rope) { if (i) rope.pinEnd(x, y); else rope.pinStart(x, y); }
      },
    },
    always: !!(F[0].path || F[1].path) || Q.moves,
    step(dt, ctx, kit) {
      for (let i = 0; i < 2; i++) if (F[i].path) { F[i].path(ctx.v[CT], ARG); kit.end(i, Math.round(ARG[0]), Math.round(ARG[1])); }
      const v = ctx.v, T = v[CLOOP], mx = (E[0] + E[2]) * 0.5, my = (E[1] + E[3]) * 0.5, wa = ctx.wind.at(mx, my) * q.wind, lt = ctx.wind.loopT;
      roped = !!rope && !(T > 0);
      if (roped && ctx.dist.n) TOLD[0] = shove(rope.sim, ctx.dist, bounds, reach, dt);
      const loop = T > 0 ? T : lt > 0 ? lt : 0;                     // (simulated inside a loop the idle sway still closes)
      if (varies) {
        if (loop > 0 && !Q.now && (!round || round.T !== loop)) round = bake(loop);
        pull(v[CT], E[2] - E[0], E[3] - E[1]);
        live[CLOCK] = loop > 0 ? -1 : live[CLOCK] < 0 ? v[CT] : live[CLOCK] + dt / slow;
      }
      ARG[0] = v[CT]; ARG[1] = loop; ARG[2] = wa; aim();
      if (T > 0) { lean.fill(0); leanV.fill(0); } else if (rope) {
        // wind along a line that is held at both ends barely shows: its sway in depth is a breathing sag (the rest length follows it)
        const sg = hangs + 0.5 * amp * slow * ARG[0] * (1 + wa);
        rope.setLength(own ? thread + ((8 / 3) * (sg * sg - hangs * hangs)) / L : L * (1 + (8 / 3) * (sg / L) * (sg / L)));
        if (stepSim(rope.sim, ctx, dt, real, bounds[1] + bounds[3], 400 * UK)) TOLD[2] = 1;
      } else {
        const push = ctx.dist.n ? ctx.dist.push(mx, my + hangs, reach + span * 0.25) : 0;
        if (push !== 0) TOLD[0] = 1;
        ARG[0] = clamp(push, -reach, reach) * 0.6; follow(lean, leanV, 0, 60, 6, dt);
      }
      now[0] += lean[0];
      if (ctx.cues && ctx.cues.length && !roped) {                // a jolt: it bounces at a pace of its own
        FEEL[F_X] = mx; FEEL[F_Y] = my; FEEL[F_LATE] = 0; FEEL[F_A] = 0.34 + 0.0022 * (L / UK); FEEL[F_B] = 2.2; cueRung(ctx.cues, Q_GROUND);
        now[0] += FEEL[F_OUT] * (kit.hears ?? 1) * Math.min(9 * UK, hangs * 0.7 + 2);
      }
      drawn.set(now); pose();
    },
    draw(b, ps) {
      if (ps !== pass) return;
      const side = drawn[0];
      b.style(ST);
      if (q.own) q.own(b, 0, 1, ps);
      else {
        for (let s = 0; s < ns; s++) for (let j = 1, from = 0; j <= n; j++) {     // one line, or one a piece
          if (j < n && !gap(j - 1)) continue;
          if (j - from > 1) b.polyline(xs, ys, j - from, th, cLine, s * n + from);
          from = j;
        }
        if (nt) b.lines(tb, nt);
      }
      for (let i = 0; i < loads.length; i++) {
        const l = loads[i];
        at(l.u, AT);
        const X = Math.floor(AT[0]), Y = Math.floor(AT[1]);
        if (l.body) {
          b.style(ST);
          if (l.len > 0) b.rect(X, Y + 1, 1, l.len, cLine);
          ARG[0] = (side * 0.25) / l.body.h; drawBody(b, l.body, X, Y + 1 + l.len, ST, l.glow);
          continue;
        }
        b.style(l.glow ?? ST);
        if (l.mark === 'wedge') b.tri(X - 2, Y + 1, X + 3, Y + 1, X + Math.round(side * 0.25), Y + 2 + l.len, l.color);
        else if (l.mark === 'dot') b.rect(X - 1, Y, 2, 2, l.color);
        else { b.rect(X, Y + 1, 1, l.len, cLine); if (l.mark === 'tip') b.rect(X, Y + l.len, 1, 1, l.color); else b.rect(X - 1, Y + l.len, 2, 3, l.color); }
      }
    },
    rest,
    state: { sim: rope && rope.sim, live, now, drawn, lay: pose, get() { live[1] = lean[0]; live[2] = leanV[0]; }, set() { lean[0] = live[1]; leanV[0] = live[2]; roped = !!rope; for (let k = 0; k < 4; k++) E[k] = now[3 + k]; } },
  };
}
