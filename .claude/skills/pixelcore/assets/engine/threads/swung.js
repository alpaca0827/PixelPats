// @ts-check
// threads/swung — a way of threads.js: ONE THREAD FROM ONE PLACE WITH A WEIGHT AT ITS END. It sways idly, rings when it is pushed, and the
// weight tilts behind the swing.
//
//   const sign = life.add(createThreads({ held: swung({ from: [300, 40], len: 24, link: 'chain' }), colors: WOOD, loads: { w: 16, h: 9, shape: BOARD } }));
//   sign.push(60);                                                       // px/s, sideways
//   createThreads({ held: swung({ from, len: 14 }), row: LANTERN, colors, loads: { light: { color: 0xffc890, radius: 90 } } })     // a lamp on it
//
//   const winch = { level: 0 };   swung({ from: jib, len: [12, 140], level: winch, inertia: 1, ground: quay })     // hoisted and lowered: winch.level = 0 … 1
//
// swung({ ... })
//   from [x, y], or what moves: a mover, a part, a path (core/plugs.js, pathOf), which it follows · link 'line' (it bows a little), 'chain' (two
//                 tones, 3 px each) or 'rod' (stiff) · th 1 px
//   len 24 px, or [drawn in, let out] with level: 0 … 1, a number, a function of t, a motion, a spring, anything with a `level`. The longer it is the
//                 slower it swings, by the root of its length; a chain pays out from above. Drawn in while it swings it swings wider
//   ground        what the weight is set down on (groundOf: a kit, a collider, a number, rows, a function of x): it comes to rest and stays above it
//   amp, period   the idle sway at the end, px and s (by its length) · ring .8 to 2.2 s, decay 1.2 per s: how a push dies away; all four at its longest
//   inertia 0     1: the weight stays behind when its place sets off and swings on when that stops, as a real one; 0: it is carried stiffly. It feels every
//                 step of `from`: hand it the path as it is, not one rounded to px, or it trembles
//   bump true     bodies and impacts that meet the weight push it
// In a loop from and level are functions of t or motions, and the swing they cause closes with it; what tells only where it is now gives no swing.
//
// LOADS: one, at the end: { w 5, h 5 px, shape (rows of boxes: threads/strung.js; a plain box) } in the kit's colours, or draw(b, x, y, angle) with
//   the style set · emissive 0: the glow of its glass; 110 with a light · light: the options of createLamp (live/lamps.js), no fixture: it hangs
//   in the middle of the weight; its spill stays where the weight rests at its lowest, light.spill.dx and dy move it.
// Hands out at(u, out), tip [x, y, vx, vy] of the thread's end, glow [x, y] the middle of the weight, angle, len (now), lamp, lit, push(vx), moveTo(x, y).

import { takes, wordOf } from '../core/options.js';
import { groundOf } from '../core/plugs.js';
import { hash2 } from '../core/rng.js';
import { liveStyle } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';
import { createPendulum, pendulumStep } from '../phys/verlet.js';
import { swing, periodOf, ampOf, instSeed, createPlane, CT, CLOOP, DSTRIDE, D_IMPACT } from '../live/core.js';
import { createLamp } from '../live/lamps.js';
import { FEEL, F_X, F_Y, F_LATE, F_A, F_B, F_OUT, Q_GROUND, cueRung } from '../live/cue.js';
import { ARG, BOX, S, TAU, TOLD, bodyOf, clamp, depthOf, drawBody, follow, heldBy, lengthOf, looped, passOf, seg, stylesOf, tone } from './shared.js';

const OPTIONS = takes('swung', 'from len level link th amp period ring decay bump inertia ground'), LOADS = takes('swung: loads', 'w h shape draw emissive light');

/** the emissive byte of a lit weight's glass at full level (a lamp's body: 90 to 130) */
const LIT_GLASS = 110;
/** how far, in radians, a cue of ground 1 (live/cue.js) swings what hangs right beside it, and the most it swings at all */
const KICKED = 0.55, MOST = 1.2;
/** px above the ground within which a weight comes to rest, and px in one tick from which a place was not moved but set elsewhere */
const CALM = 12, SET = 24;

/** One thread with a weight (the header).
 * @param {{ from: import('./shared.js').Place, len?: number | ArrayLike<number>, level?: any, link?: 'line' | 'chain' | 'rod', th?: number, amp?: number, period?: number, ring?: number, decay?: number,
 *   bump?: boolean, inertia?: number, ground?: any }} o */
export const swung = (o) => ({ ...o, make: swinging });

/** @param {any} h @param {import('./shared.js').Common} q @returns {import('./shared.js').Way} */
function swinging(h, q) {
  OPTIONS(h); LOADS(q.loads);
  const { UK, ramp } = q, F = heldBy(h.from), a0 = F.at0 ?? [0, 0], A = new Float32Array([a0[0], a0[1]]), Q = lengthOf('swung: len', h.len ?? 24 * UK, h.level, 2), len = Q.most, seed = instSeed(A[0], A[1], q.seed), load = q.loads;
  const bw = load.w ?? Math.max(1, Math.round(5 * UK)), bh = load.h ?? Math.max(1, Math.round(5 * UK)), link = wordOf('swung: link', h.link ?? 'line', ['line', 'chain', 'rod']), bumpOn = h.bump !== false;
  const amp = h.amp ?? ampOf(len, q.gain, seed), wv = TAU / (h.period ?? periodOf(len, seed)), ph = hash2(seed & 0xffff, 7, 9) * TAU;
  const ring = h.ring ?? clamp(0.26 * Math.sqrt(len / UK), 0.8, 2.2), grav = len * (TAU / ring) * (TAU / ring), decay = h.decay ?? 1.2;
  const pass = passOf(q), z = depthOf(q, Z.PROP - 0.02), ST = stylesOf({ ...q, z }, z)[0], P = createPendulum(), tilt = new Float32Array(1), tiltV = new Float32Array(1), tip = new Float32Array(4), glow = new Float32Array(2);
  const inertia = h.inertia ?? 0, ground = h.ground === undefined ? null : groundOf(h.ground);
  // the thread: K pieces along the line (a rod 1, a line 2 with a bend, a chain one per 3 px in two tones), those of a chain that pays out counted from the weight
  const K = link === 'rod' ? 1 : link === 'line' ? 2 : Math.max(2, Math.ceil(len / 3)), pays = link === 'chain' && Q.moves, cb = new Float32Array(K * S);
  let shown = K;
  for (let i = 0; i < K; i++) { cb[i * S + 4] = h.th ?? 1; cb[i * S + 5] = tone(ramp, link === 'chain' && i & 1 ? 0.55 : 0.2); }
  const body = load.draw ? null : bodyOf(load.shape ?? BOX, bw, bh, ramp), light = load.light, plane = q.plane ? createPlane(q.plane) : undefined;
  /** @type {any} */ const lamp = light ? createLamp({ preset: 'hanging', ...light, plane, x: light.x ?? A[0], y: light.y ?? A[1] + len + bh * 0.5, follow: glow }) : null;
  const E = load.emissive ?? (lamp ? LIT_GLASS : 0), GL = liveStyle({ z, occ: 0, emis: 0, emisGI: 0, outline: null, mat: q.mat ?? 0 });
  const R = len + bh, bounds = new Float32Array(4);
  /** the context of the stitch that steps this kit @type {import('./shared.js').LiveCtx | null} */ let last = null;
  /** the thread's angle, the weight's tilt on it, px of thread, where it hangs from (now: this tick's; drawn: what a stitched loop shows) */
  const now = new Float64Array([0, 0, Q.at(0), 0, 0]), drawn = new Float64Array(5), live = new Float64Array(10);
  /** thread, tip and glow after `drawn` */
  const lay = () => {
    const a = drawn[0], a2 = a + drawn[1], l = drawn[2], x = drawn[3], y = drawn[4], tx = x + l * Math.sin(a), ty = y + l * Math.cos(a), bend = link === 'line' ? -drawn[1] * l * 0.3 : 0;
    tip[0] = tx; tip[1] = ty; glow[0] = tx + Math.sin(a2) * bh * 0.5; glow[1] = ty + Math.cos(a2) * bh * 0.5;
    if (pays) shown = Math.min(K, Math.ceil(l / 3));
    for (let i = 0; i < shown; i++) {
      const f0 = pays ? Math.max(0, 1 - (3 * i + 3) / l) : i / K, f1 = pays ? 1 - (3 * i) / l : (i + 1) / K;
      seg(cb, i, x + (tx - x) * f0 + bend * 4 * f0 * (1 - f0), y + (ty - y) * f0, x + (tx - x) * f1 + bend * 4 * f1 * (1 - f1), y + (ty - y) * f1);
    }
  };
  /** … and where the tip went in ARG[0] s */
  const place = () => {
    const x0 = tip[0], y0 = tip[1], dt = ARG[0];
    now[1] = tilt[0] * calm; now[3] = A[0]; now[4] = A[1]; drawn.set(now); lay();
    if (dt > 0) { tip[2] = (tip[0] - x0) / dt; tip[3] = (tip[1] - y0) / dt; } else tip[2] = tip[3] = 0;
    live[5] = tip[2]; live[6] = tip[3];
    TOLD[1] = Math.abs(tip[0] - x0) + Math.abs(tip[1] - y0);
  };
  const fit = () => {
    bounds[0] = A[0] - R * 0.8 - bw; bounds[1] = A[1]; bounds[2] = (R * 0.8 + bw) * 2; bounds[3] = R + 2;
    if (lamp) {                                                   // the light and its spill belong to the kit
      const l = lamp.bounds, x1 = Math.max(bounds[0] + bounds[2], l[0] + l[2] + R), y1 = Math.max(bounds[1] + bounds[3], l[1] + l[3] + R);
      bounds[0] = Math.min(bounds[0], l[0] - R); bounds[1] = Math.min(bounds[1], l[1] - R); bounds[2] = x1 - bounds[0]; bounds[3] = y1 - bounds[1];
    }
  };
  /** in `live`: where the thread's place was, px, and the clock of the idle sway, which runs slower the longer the thread is (-1: it starts with the scene's) */
  const WAS = 8, CLOCK = 9;
  /** 1, or less the nearer the weight comes to what it is set down on */ let calm = 1;
  /** it hangs still, on l px of thread @param {number} l */
  const hang = (l) => { P.theta = P.omega = 0; P.len = l; tilt[0] = tiltV[0] = 0; };
  hang(now[2]); live[WAS] = NaN; live[CLOCK] = -1;
  /** One tick of the pendulum. IN: px its place went sideways · a body's push along the swing, px/s2 · px of thread now */
  const IN = new Float64Array(3), OWN = new Float64Array(3);
  const ringOn = (/** @type {number} */ dt) => {
    const l = IN[2], r = P.len / l;
    if (r !== 1) { P.omega *= r * r; P.len = l; }                 // (its momentum stays: drawn in it swings faster)
    if (inertia > 0) P.theta -= (inertia * IN[0] * Math.cos(P.theta)) / l;
    pendulumStep(P, dt, grav, IN[1], decay);
    P.theta = clamp(P.theta, -MOST, MOST);
    ARG[0] = -P.omega * 0.12; follow(tilt, tiltV, 0, 70, 6, dt);
  };
  /** Is the swing of a whole loop known beforehand? Then it is: the clock of the idle sway, and what inertia makes of a place that moves */
  const drags = inertia > 0 && !!F.path && !F.path.now, known = !Q.now && (Q.moves || drags);
  /** @type {ReturnType<typeof looped> | null} */ let round = null;
  /** @param {number} T */
  const bake = (T) => {
    const keep = [P.theta, P.omega, P.len, tilt[0], tiltV[0]], path = /** @type {any} */ (F.path);
    let c = 0, x = 0;
    hang(Q.at(0));
    if (drags) { path(0, ARG); x = ARG[0]; }
    const table = looped(T, drags ? 3 : 1, (t, dt) => {
      const u = t + dt < T - 1e-6 ? t + dt : 0;
      c += dt * Math.sqrt(len / Q.at(t + dt * 0.5));
      if (drags) { path(u, ARG); const dx = ARG[0] - x; IN[0] = Math.abs(dx) < SET * UK * Math.max(1, dt * 60) ? dx : 0; IN[1] = 0; IN[2] = Q.at(u); x = ARG[0]; ringOn(dt); }      // (a way that begins again is a leap, no pull)
    }, (W, o) => { if (o === 0) c = 0; W[o] = c; if (drags) { W[o + 1] = P.theta; W[o + 2] = tilt[0]; } });
    [P.theta, P.omega, P.len, tilt[0], tiltV[0]] = keep;
    return table;
  };
  ARG[0] = 0; place(); fit();
  /** @type {any} */ const out = {
    tip, glow, lamp,
    /** px of thread now */ get len() { return now[2]; },
    at(/** @type {number} */ u, /** @type {any} */ o) { o[0] = A[0] + (tip[0] - A[0]) * u; o[1] = A[1] + (tip[1] - A[1]) * u; },
    /** the thread's angle from straight down, radians (+ toward +x) */ get angle() { return now[0]; },
    get lit() { return lamp ? lamp.lit : false; },
    push(/** @type {number} */ vx) { P.omega += vx / P.len; tiltV[0] += vx * 0.03; this.stat[1]++; },
    moveTo(/** @type {number} */ x, /** @type {number} */ y) { A[0] = x; A[1] = y; fit(); },
  };
  /** the lamp lives on the kit's plane, however the kit got it (its option, life.add(kit, { plane }), a carrier) @param {any} kit */
  const share = (kit) => { if ((kit.plane || null) !== (lamp.plane || null)) lamp.plane = kit.plane || null; };
  /** step the lamp and count its events; simulated inside a loop (`loop` s) it still burns as a looping one @param {any} kit @param {number} dt @param {any} ctx @param {number} loop */
  const burn = (kit, dt, ctx, loop) => {
    const v = ctx.v, T = v[CLOOP], n = lamp.stat[1];
    share(kit); v[CLOOP] = loop;
    lamp.update(dt, ctx); v[CLOOP] = T; kit.stat[1] += Math.max(0, lamp.stat[1] - n);
  };
  if (lamp) Object.assign(out, {
    areas: lamp.areas, important: !!light.important,
    lights(/** @type {any} */ r, /** @type {any} */ ctx) { share(this); return lamp.lights(r, ctx); },
    sync: (/** @type {any} */ r, /** @type {any} */ ctx) => lamp.sync(r, ctx),
    attach(/** @type {any} */ ctx) { share(this); lamp.attach(ctx); },          // the lamp hears its events from life.add() on …
    detach() { lamp.detach(); },                                              // … to life.remove()
  });
  if (lamp) Object.defineProperty(out, 'casts', { get() { share(this); return lamp.casts; }, enumerable: true, configurable: true });
  /** @type {any} */ let self = null;
  return {
    kind: 'swung', bounds, count: 1, origin: A, out,
    always: !!F.path || !!lamp || Q.moves,       // (where its light is depends on the time and the wind, never on the camera)
    step(dt, ctx, kit) {
      const v = ctx.v, T = v[CLOOP], lt = ctx.wind.loopT, loop = T > 0 ? T : lt > 0 ? lt : 0;      // (simulated inside a loop the idle sway still closes)
      let x = A[0], l = Q.moves ? Q.at(v[CT]) : len;
      if (F.path) { F.path(v[CT], ARG); x = ARG[0]; kit.moveTo(Math.round(ARG[0]), Math.round(ARG[1])); }
      const dx = x - live[WAS];
      live[WAS] = x; calm = 1;
      if (ground) { const room = ground.surfaceY(Math.round(x), A[1]) - bh - A[1]; calm = clamp((room - l) / (CALM * UK), 0, 1); if (l > room) l = Math.max(2, room); }
      const slow = Math.sqrt(l / len), wa = ctx.wind.at(A[0], A[1] + l) * q.wind;
      if (loop > 0 && known) {
        if (!round || round.T !== loop) round = bake(loop);
        round.read(v[CT], OWN); IN[0] = swing(v[CT] + (OWN[0] * loop) / round.gain[0], (wv * round.gain[0]) / loop, ph, loop);
      } else if (Q.moves && !(loop > 0)) { live[CLOCK] = live[CLOCK] < 0 ? v[CT] : live[CLOCK] + dt / slow; IN[0] = swing(live[CLOCK], wv, ph, 0); } else IN[0] = swing(v[CT], wv, ph, loop);
      const idle = ((amp * slow) / l) * (IN[0] * (1 + wa) + wa * 0.6);
      self = kit;
      if (kit.stitched) { drawn.set(now); lay(); tip[2] = live[5]; tip[3] = live[6]; }      // on from the live pose, not from a mixed one
      if (T > 0) { now[0] = idle + OWN[1]; tilt[0] = OWN[2]; tiltV[0] = 0; } else {
        let tang = 0;
        const d = ctx.dist.data, bx0 = tip[0] - bw * 0.5 - 2, by0 = tip[1];
        if (bumpOn) for (let r = 0, c = 0; r < ctx.dist.n; r++, c += DSTRIDE) {
          if (d[c] > bx0 + bw + 4 || d[c] + d[c + 2] < bx0 || d[c + 1] > by0 + bh || d[c + 1] + d[c + 3] < by0) continue;
          TOLD[0] = 1;
          if (d[c + 7] === D_IMPACT) { if (!kit.stirred) P.omega += ((tip[0] < d[c] + d[c + 2] * 0.5 ? -1 : 1) * Math.abs(d[c + 5]) * 0.5 * d[c + 6]) / P.len; continue; }
          const rel = clamp(d[c + 4] * d[c + 6] - tip[2], -240, 240);
          if (!kit.stirred) P.omega += (rel * 0.8) / P.len; else tang += rel * 4;
        }
        if (calm === 0) hang(l); else { IN[0] = Math.abs(dx) < SET * UK ? dx : 0; IN[1] = tang; IN[2] = l; ringOn(dt); }              // (what stands swings no more)
        now[0] = idle + P.theta;
      }
      if (ctx.cues && ctx.cues.length) {                          // struck through its hook: it rings on, and the weight tilts behind
        FEEL[F_X] = A[0]; FEEL[F_Y] = A[1]; FEEL[F_LATE] = 0; FEEL[F_A] = ring * slow; FEEL[F_B] = decay * 0.8; cueRung(ctx.cues, Q_GROUND);
        now[0] = clamp(now[0] + FEEL[F_OUT] * (kit.hears ?? 1) * KICKED, -MOST, MOST);
      }
      now[0] *= calm; now[2] = l;
      ARG[0] = dt; place();
      last = kit.stitched ? ctx : null;
      if (lamp) burn(kit, dt, ctx, loop);
    },
    draw(b, ps, ctx) {
      if (lamp && lamp.draw) lamp.draw(b, ctx, ps);
      if (ps !== pass) return;
      b.style(ST);
      if (q.own) { q.own(b, 0, 1, ps); b.style(ST); } else b.lines(cb, shown);
      const a = drawn[0] + drawn[1], X = Math.floor(tip[0]), Y = Math.floor(tip[1]);
      if (!body) { load.draw(b, X, Y, a); return; }
      GL.emis = lamp ? Math.round(E * lamp.level * Math.min(1, lamp.glow) * lamp.flick) : E;
      ARG[0] = Math.sin(a); drawBody(b, body, X, Y, ST, GL.emis > 0 ? GL : null);
    },
    rest() { hang(Q.at(0)); live[CLOCK] = -1; live[WAS] = NaN; calm = 1; now[0] = 0; now[2] = P.len; ARG[0] = 0; place(); if (lamp && lamp.reset) lamp.reset(); },
    state: {
      sim: null, live, now, drawn,
      lay() { lay(); if (last && lamp && lamp.level === 1) burn(self, 0, last, last.wind.loopT || 0); },      // (a stitched loop that jumped or mixes: the lamp follows, at the time it is now)
      get() { live[1] = P.theta; live[2] = P.omega; live[3] = tilt[0]; live[4] = tiltV[0]; live[7] = P.len; },
      set() { P.theta = live[1]; P.omega = live[2]; tilt[0] = live[3]; tiltV[0] = live[4]; P.len = live[7]; A[0] = now[3]; A[1] = now[4]; },
    },
  };
}
