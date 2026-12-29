// @ts-check
// medium/cut — a way of medium.js: FROM THE SIDE, CUT THROUGH AT ITS SURFACE, on the play plane. A row of springs that ripples under bodies, blows and
// particles, drawn as an opaque body or CLEAR, so that it bends what lies in it; the frame's reflection, a net of light on its bed, a current that
// carries things, foam on the crests that break.
//
//   const sea = life.add(createMedium({ way: cut({ edge: [0, 320, 960], mirror: true }), colors: SEA }));
//   const pool = createMedium({ way: cut({ edge: [80, 200, 300], depth: 70, clear: true, net: true, current: 12, foam: true }), colors: SEA });
//   sea.touch(x, y, v)                         // a thing falls into it at x at v px/s (negative: it leaves)
//   sea.line(x)                                // the row of the line at x: floats, a wading actor's waist
//   sea.press(x0, x1, vDown, dt)               // a hull lying on it heaves: what is under it goes down, at its ends up
//   sea.wake(x0, x1, vx, dt)                   // a hull moving along it: a bow wave ahead, a trough behind
//
// cut({ ... })
//   edge       [x, y, w] the line at rest · depth: px of body drawn under it (amp + the swell in full wind + 1: 8); clear: how deep the pool is (40)
//   swell      { high 1, len 92 }, or high alone: px, and px from crest to crest (a longer one runs slower); 0: glass. Heavy: { high: 8, len: 190 }
//   amp 5      px a column leaves the line at most · gain 1: how hard pushes land · spring { tension 18, damping 2.4, spread 26, cols w / 4 }
//   clear      true or { bend 1, tint }: no body, only the crest and the row under it. What the play plane has under the line shifts by whole px, `bend`
//              at most, in cells that travel with the swell; the shift changes hz (10) times a second. A swell under .6 px does not bend.
//              tint: 'SEA' or { ramp, from 0, to depth, color, alpha .35 }: from `from` px under the line on, all that is seen through it, far planes
//              too, is held to a ramp of r.registerRamps, and takes more of `color` in four flat steps. ORDER: it repaints the px it bends, so fx
//              drawn before it are lost there: add it before the kits whose fx live in it, and draw particles after life.drawFx
//   net        true or { color, alpha .3, cell [48, 17], width 2, grain .3, fade [1, .5], floor [y0, y1], on, lit true, period 5, rate 10, seed, body true }
//              the net of light: on the opaque body (body: false = not there) and on the play plane in the rows `floor` (clear: all under the line;
//              rows above it: light thrown on a wall). A knot circles once in `period` s, in `rate` steps a second. It is brighter while the line is
//              rough, and as bright as the fill, the key and the bounce where it falls. Under a lamp set lit: false and a `floor`
//   current    px/s (+ = right) or { speed 12, surge |speed| / 2, period 4, length 120, depth }
//   foam       true or { color, crest .7, hit 90, life 1.2, thick 2 + high / 2, spray true, emis, mat }: where the swell stands higher than `crest` of its height,
//              or a column moves faster than `hit` px/s, it breaks: a cap `thick` px deep that thins out over `life` s, drifts with the current and
//              throws drops
//   mirror     true or { alpha .35, depth 24, tint, row 1, jitter 1, gap .35, stretch 1, src, run, roll } (run, roll: gfx/reflect.js; rate: all breaks at once,
//              so many times a second)
// Of createMedium: colors: the last is the crest, the one before it the body, the first what the mirror is tinted with · front: false: behind the
// actors · splash: the burst of touch() at 60 px/s or more (false | true | a name in createLife({ emit }) or a type id) · mat · glow: [body, crest] or
// { emis, gi }: the rows no swell reaches light the scene at `gi` (the body's own), what moves with it only glows, or every wall would flicker.
//
// HOW IT RUNS. Per column a height h (+ = up, px) and a speed v:   v += (spread² (h[i-1] + h[i+1] - 2 h[i]) - tension h - damping v) dt;   h += v dt.
// Every push is ZERO-SUM (the hit column goes down, its neighbours up), so its level never drifts. Bodies (life.actor), blows (life.impact) and
// particles that end near the line (types with report: true) push it by themselves. On top runs a swell of two sines, stronger in the wind. In a loop
// the swell runs alone; springs in a loop: createStitch, stitch.add(sea, (u, sea, ctx) => { if (u === 90) sea.touch(200, 0, 300); sea.update(1 / 60, ctx); }).
//
// HANDS OUT, beside ground, push and touches: x, y, w, cols, colW, h, v (the springs) · current: a Field (live/field.js), null without the option: vel()
// is the drift, the surges and the circles under each swell. What stands in it and reads the wind: createWind({ fields: [sea.current], shelter:
// sea.shelter }), weed with a `wind` of 3 or more · field: the line as a Field, for a mirror or a warp that moves with it · contains(x, y).
// LIMITS. Nothing is drawn below the band. It leaves the fx style reset. Far away paint it: this way reads the frame.

import { takes } from '../core/options.js';
import { createTouches } from '../core/plugs.js';
import { makeStyle } from '../gfx/batch.js';
import { materialId } from '../gfx/material.js';
import { mirrorRoll, mirrorRun, rollBreaks } from '../gfx/reflect.js';
import { Z } from '../gfx/depth.js';
import { snapPeriod, stepRate } from '../core/period.js';
import { hash2 } from '../core/rng.js';
import { instSeed, CT, CLOOP, DSTRIDE, D_GUST } from '../live/core.js';
import { F_AGE, Q_AIR, Q_LINE, FEEL, F_X, F_Y, Q_GROUND, F_LATE, F_REST, Q_ROW, Q_SETTLE, cueReached } from '../live/cue.js';
import { burstType } from '../particles.js';
import { TAU, glowOf, knobs } from './shared.js';

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx */

const OPTIONS = takes('cut', 'edge depth swell amp gain spring clear net current foam mirror');
const SPRING = takes('cut: spring', 'tension damping spread cols'), CLEAR = takes('cut: clear', 'bend tint'), SWELL = takes('cut: swell', 'high len');
const NET = takes('cut: net', 'color alpha cell width grain fade floor on body lit period rate seed'), CURRENT = takes('cut: current', 'speed surge period length depth');
const FOAM = takes('cut: foam', 'color crest hit life thick spray emis mat'), MIRROR = takes('cut: mirror', 'alpha depth tint row jitter gap stretch src roll rate run'), GLOW = takes('cut: glow', 'emis gi');
const GREYS = [0x606060, 0x8c8c8c, 0xe0e0e0];
/** px per second of a body's fall that one column takes per second of contact; share of |vx| a wader's bow wave takes */
const K_FALL = 0.3, K_WADE = 0.5;
/** px/s a particle hit pushes per px/s of its speed, and its cap */
const K_HIT = 0.12, HIT_MAX = 60;
/** the fx style at its default; what the tint sets beside it, off again */
const FX_OFF = Object.freeze({ blend: /** @type {'alpha'} */ ('alpha'), lit: false, gain: 1, z: 0, air: false, on: null, absorb: 1 }), TINT_OFF = Object.freeze({ ramp: null, thin: 0 });
/** slots of the simulated head: bodies on the line · the held step shown (-1: none) · roughness 0..4 · next free drop */
const TOUCH = 0, STEP = 1, ROUGH = 2, NEXT = 3;
/** words of one crest's spray: held step, x, y, strength 1..255 (0: free) */
const DW = 4;
/** fall of a drop, px/s^2 at 640 x 360 */
const FALL = 260;
/** flat bands the tint deepens in; px drop out of its first rows in this many steps of SEAM px */
const TINTS = 4, SEAMS = 3, SEAM = 2;

/**
 * The water under the line as a Field (live/field.js): at() is where the swell and the surges have carried what rests at
 * (x, y), px; vel() how fast the water passes there, px/s, with the drift. Closed form but for the height of the springs.
 * @param {any} q the option `current` @param {any} W the surface: { x0, y0, n, cw, depth, unit, SW, amp, h, hz, snap }
 */
function currentOf(q, W) {
  const { x0, y0, n, cw, unit, SW, amp, h, snap } = W, o = typeof q === 'number' ? { speed: q } : knobs(q);
  CURRENT(o);
  const speed = o.speed ?? 12 * unit, surge = o.surge ?? Math.abs(speed) / 2, deep = Math.max(1, o.depth ?? W.depth);
  const p1 = Math.max(0.1, o.period ?? 4), p2 = p1 * 0.53, k1 = ((speed < 0 ? -1 : 1) * TAU) / Math.max(1, o.length ?? 120 * unit), k2 = k1 * 1.7;
  const NOW = new Float64Array(1), HELD = new Float64Array(1), IN = new Float64Array(3), OV = new Float32Array(2);
  const R = new Float64Array([TAU / p1, TAU / p2]);          // rates of the two surges, rad/s, as the loop snaps them
  /** the point in IN (x, y, and 1 when it floats on the line at x, whatever y is) at time tt[0] → OV */
  const read = (/** @type {Float64Array} */ tt, /** @type {boolean} */ moving) => {
    const f = (IN[0] - x0) / cw, i = f - 0.5, c = Math.floor(f) | 0, d = IN[2] > 0 ? 0 : IN[1] - y0, t = tt[0];      // (| 0: a -0 throws the optimised code away)
    OV[0] = 0; OV[1] = 0;
    if (c < 0 || c >= n || d > deep) return;
    const p = i * SW[0] - t * SW[1] + SW[2], s = i * SW[3] + t * SW[4] + SW[5];
    if (IN[2] === 0 && d < -amp[0] * (0.6 * Math.sin(p) + 0.4 * Math.sin(s)) - h[c]) return;            // the air over it
    // under a wave the water goes round in circles that shrink with the depth: with its crest, back under its trough.
    // The surges sway the whole depth, the bed a little later; near it the stream is slower and does not rise
    const e = Math.max(0, d), g = e / deep, slow = 1 - 0.5 * g * g, rise = 0.25 * (1 - g);
    const a = amp[0] * 0.6 * Math.exp((-e * SW[0]) / cw), b = amp[0] * 0.4 * Math.exp((-e * SW[3]) / cw);
    const u = IN[0] * k1 + e * 0.03 / unit - t * R[0] + SW[2], v = IN[0] * k2 + e * 0.05 / unit - t * R[1] + SW[5];
    if (moving) {
      const w1 = a * SW[1], w2 = b * SW[4], u1 = surge * 0.7 * slow, u2 = surge * 0.3 * slow;
      OV[0] = speed * slow + w1 * Math.sin(p) - w2 * Math.sin(s) + u1 * Math.sin(u) + u2 * Math.sin(v);
      OV[1] = w1 * Math.cos(p) - w2 * Math.cos(s) + rise * (u1 * Math.cos(u) + u2 * Math.cos(v));
    } else {
      const u1 = (surge * 0.7 * slow) / R[0], u2 = (surge * 0.3 * slow) / R[1];
      OV[0] = a * Math.cos(p) + b * Math.cos(s) + u1 * Math.cos(u) + u2 * Math.cos(v);
      OV[1] = 0 - a * Math.sin(p) - b * Math.sin(s) - rise * (u1 * Math.sin(u) + u2 * Math.sin(v));
    }
  };
  const F = {
    kind: 'current', bounds: new Float32Array([-Infinity, -Infinity, Infinity, Infinity]), count: 0, reactive: false,
    stat: new Float32Array(2), always: true, loopT: 0, hz: W.hz, now: NOW, held: HELD,
    /** the steady drift, px/s, + = right; how far under the line it reaches, px */
    speed, deep,
    get time() { return NOW[0]; },
    set time(t) { NOW[0] = t; HELD[0] = Math.floor(t * F.hz + 1e-6) / F.hz; },
    /** the clock at t seconds in a loop of L (0 = none) @param {number} t @param {number} L */
    clock(t, L) {
      snap(L);
      if (L !== F.loopT) { F.loopT = L; F.hz = stepRate(W.hz, L); R[0] = TAU / snapPeriod(p1, L); R[1] = TAU / snapPeriod(p2, L); }
      F.time = L > 0 ? t - Math.floor(t / L) * L : t;
    },
    /** @param {number} x @param {number} y @param {Float32Array} out */
    at(x, y, out) { IN[0] = x; IN[1] = y; read(NOW, false); out[0] = OV[0]; out[1] = OV[1]; },
    /** @param {number} x @param {number} y @param {Float32Array | number[]} out */
    vel(x, y, out) { IN[0] = x; IN[1] = y; read(NOW, true); out[0] = OV[0]; out[1] = OV[1]; },
    /** What floats on the line at x goes with: out[0] px/s along it, out[1] px the waves and surges have carried it.
     *  @param {number} x @param {Float32Array | Float64Array} out */
    afloat(x, out) { IN[0] = x; IN[2] = 1; read(NOW, true); out[0] = OV[0]; read(NOW, false); out[1] = OV[0]; IN[2] = 0; },
    /** @param {number} ya @param {number} nr @param {number} x @param {Int16Array} out */
    rows(ya, nr, x, out) { for (let i = 0; i < nr; i++) { IN[0] = x; IN[1] = ya + i; read(HELD, false); out[i] = Math.round(OV[0]); } },
    /** @param {number} xa @param {number} nc @param {number} st @param {number} y @param {Float32Array} out */
    cols(xa, nc, st, y, out) { for (let i = 0; i < nc; i++) { IN[0] = xa + i * st; IN[1] = y; read(HELD, false); out[i] = -OV[1]; } },
    /** @param {number} dt @param {LiveCtx} [ctx] */
    update(dt, ctx) { if (ctx) F.clock(ctx.v[CT], ctx.v[CLOOP] > 0 ? ctx.v[CLOOP] : ctx.wind.loopT || 0); else F.time = NOW[0] + dt; },
    attach(/** @type {LiveCtx} */ ctx) { F.update(0, ctx); },
    reset() { NOW[0] = HELD[0] = 0; },
  };
  return F;
}

/**
 * From the side, cut through (the header).
 * @param {{ edge: ArrayLike<number>, depth?: number, swell?: number | { high?: number, len?: number }, amp?: number, gain?: number,
 *   spring?: { tension?: number, damping?: number, spread?: number, cols?: number },
 *   clear?: boolean | { bend?: number, tint?: string | { ramp: string, from?: number, to?: number, color?: number, alpha?: number } | null },
 *   net?: boolean | { color?: number, alpha?: number, cell?: number | ArrayLike<number>, width?: number, grain?: number, fade?: ArrayLike<number>, floor?: ArrayLike<number>,
 *     on?: ArrayLike<number>, body?: boolean, lit?: boolean, period?: number, rate?: number, seed?: number },
 *   current?: number | boolean | { speed?: number, surge?: number, period?: number, length?: number, depth?: number },
 *   foam?: boolean | { color?: number, crest?: number, hit?: number, life?: number, thick?: number, spray?: boolean, emis?: number },
 *   mirror?: boolean | { alpha?: number, depth?: number, tint?: number, row?: number, jitter?: number, gap?: number, stretch?: number, src?: ArrayLike<number> | null,
 *     roll?: number, rate?: number, run?: number } }} o
 */
export const cut = (o) => ({ ...o, make: cutKit });

cutKit.way = 'cut';
cutKit.uses = 'mat glow splash hz z front';
cutKit.lengths = ['depth', 'amp', 'swell', 'swell.high', 'swell.len', 'clear.bend', 'clear.tint.from', 'clear.tint.to', 'net.cell', 'current', 'current.speed', 'current.surge', 'current.length', 'current.depth', 'foam.hit', 'foam.thick',
  'mirror.depth', 'mirror.jitter', 'mirror.run'];
cutKit.specks = ['net.width', 'mirror.row'];

/** @param {any} o @param {import('./shared.js').Common} q @returns {any} */
function cutKit(o, q) {
  OPTIONS(o);
  if (!(o.edge?.length >= 3)) throw new Error('cut: needs `edge`: [x, y, w], the line at rest');
  const s$ = o.spring ?? {}, w$ = typeof o.swell === 'number' ? { high: o.swell } : o.swell ?? {}, g$ = glowOf(q.glow, GLOW);
  SPRING(s$); SWELL(w$);
  const x0 = Math.round(o.edge[0]), y0 = Math.round(o.edge[1]), w = Math.max(4, Math.round(o.edge[2])), unit = q.S.k;
  const n = Math.max(2, Math.round(s$.cols ?? w / 4)), cw = w / n;
  const tension = s$.tension ?? 18, damping = s$.damping ?? 2.4, spread = s$.spread ?? 26, gain = o.gain ?? 1;
  const clear = !!o.clear, body$ = knobs(o.clear) ?? {};
  CLEAR(body$);
  // (the swell grows to 1.75 x in the strongest wind: wind.at is 1.5 at most)
  const amp = o.amp ?? Math.max(1, 5 * unit), swell = w$.high ?? 1, dip = Math.ceil(swell * 1.75), long = Math.max(0.1, (w$.len ?? 92) / 92);
  const depth = Math.max(1, Math.round(o.depth ?? (clear ? 40 * unit : Math.ceil(amp + swell * 1.75) + 1))), hz = stepRate(Math.max(1, q.hz ?? 10));
  const ramp = q.colors && q.colors.length ? q.colors : GREYS;
  const crest = ramp[ramp.length - 1], body = ramp[Math.max(0, ramp.length - 2)], pass = q.front === false ? 0 : 1;
  const skin = clear ? Math.min(depth, Math.ceil(amp + dip) + 2) : depth;        // a hit deeper than this is not one on the surface
  const z = q.z ?? Z.FRONT, seed = instSeed(x0, y0, q.seed ?? 0), f$ = knobs(o.foam);
  FOAM(f$);
  // ---- the styles of its parts. What moves with the waves (the crest, the body as deep as the swell reaches, the foam)
  // glows and feeds the light nothing, or every wall would flicker with it; the rows below, which stand still, light the
  // scene. The more a part glows, the less it takes of the light of the place: its own light would else fall on the still
  // rows alone, and end in a line where the waves begin
  const em = g$.emis ?? [0, 0], eCrest = em[em.length - 1], eBody = em[0], eFoam = (f$ && f$.emis) ?? eCrest, still = y0 + dip + 1;
  // (water that casts no shadow has foam that casts none)
  const fMat = f$ && f$.mat !== undefined ? f$.mat : q.mat && /** @type {any} */ (q.mat).cast === false ? { receive: Math.max(0, 1 - eFoam / 64), cast: false } : undefined;
  const special = eCrest > 0 || eBody > 0 || eFoam > 0 || q.mat !== undefined || fMat !== undefined;
  const part = (/** @type {number} */ emis, /** @type {number | null} */ gi, /** @type {any} */ mat) => makeStyle({ z, occ: 0, emis, emisGI: emis > 0 ? gi : null, ...(special ? { mat: materialId(mat ?? { receive: Math.max(0, 1 - emis / 64) }) } : {}) });
  const S = part(eCrest, 0, q.mat), SB = eBody === eCrest ? S : part(eBody, 0, q.mat), SL = eBody > 0 && !clear ? part(eBody, g$.gi ?? null, q.mat) : null;
  const SF = eFoam === eCrest && q.mat === undefined && fMat === undefined ? S : part(eFoam, 0, fMat), END = special ? makeStyle({ emis: 0, emisGI: null, mat: 0 }) : null;
  // ---- what draws in fx: the bend and its tint, the net, the mirror
  const under = pass ? 0 : Z.ACTOR + 0.01;       // water behind the actors leaves them alone
  const bend = clear ? Math.max(0, Math.round(body$.bend ?? 1)) : 0, bh = Math.max(4, Math.round(Math.max(6 * unit, Math.min(12 * unit, depth / 10))));
  const nb = bend > 0 ? Math.max(1, Math.ceil(depth / bh)) : 0;                            // rows of cells
  const BS = Object.freeze({ ...FX_OFF, z: under });
  const tq = clear && body$.tint ? (typeof body$.tint === 'string' ? { ramp: body$.tint } : body$.tint) : null;
  const tFrom = tq ? Math.round(tq.from ?? 0) : 0, tTo = tq ? Math.max(tFrom + TINTS, Math.round(tq.to ?? depth)) : 0, tCol = tq ? tq.color ?? body : 0;
  // its bands, top to bottom: style, alpha, first row and the row after the last. The colour goes over to the ramp at
  // `from`, in a few rows that lose px in the ordered pattern when that is in open water, then it deepens in flat steps.
  // (Alphas behind a null: a number out of an array of plain doubles, or out of a field, is a new one at every call.)
  /** @type {any[]} */ const TS = [], /** @type {any[]} */ TA = [null], /** @type {number[]} */ TY = [];
  if (tq) {
    const seam = tFrom > 0 ? SEAMS * SEAM : 0, band = (/** @type {number} */ thin, /** @type {number} */ k, /** @type {number} */ ya, /** @type {number} */ yb) => {
      TS.push(Object.freeze({ ...FX_OFF, ramp: tq.ramp, thin, z: under, lit: !(eBody > 0), air: true })); TA.push(Math.max(0.02, ((tq.alpha ?? 0.35) * k) / TINTS)); TY.push(ya, yb);
    };
    for (let k = 0; k < SEAMS && seam; k++) band(1 - (k + 1) / (SEAMS + 1), 0, tFrom + k * SEAM, tFrom + (k + 1) * SEAM);
    for (let k = 0; k < TINTS; k++) band(0, k, k ? Math.round(tFrom + ((tTo - tFrom) * k) / TINTS) : tFrom + seam, k === TINTS - 1 ? depth : Math.round(tFrom + ((tTo - tFrom) * (k + 1)) / TINTS));
  }
  const c$ = knobs(o.net); NET(c$);
  const cAlpha = c$ ? c$.alpha ?? 0.3 : 0, cCol = c$ ? c$.color ?? crest : 0, cPer = c$ ? c$.period ?? 5 : 0, cRate = c$ ? c$.rate ?? 10 : 0;
  const floor = c$ ? c$.floor ?? (clear ? [y0 + dip + 2, y0 + depth] : null) : null;
  const CS = Object.freeze({ ...FX_OFF, blend: 'add', lit: !c$ || c$.lit !== false, z: under, on: (c$ && c$.on) ?? [Z.FRONT - 0.05, Z.WALL + 0.02] }), CB = Object.freeze({ ...CS, z: 0, on: [z, z] });
  const CK = c$ ? { cell: c$.cell ?? [48 * unit, 17 * unit], width: c$.width ?? 2, grain: c$.grain ?? 0.3, edge: 0.12, fade: c$.fade ?? [1, 0.5], parallax: 1, seed: c$.seed ?? seed & 1023 } : null;
  const m = knobs(o.mirror); MIRROR(m);
  const mAlpha = m ? m.alpha ?? 0.35 : 0, mDepth = m ? Math.round(m.depth ?? 24 * unit) : 0, mRate = m && m.roll === undefined ? m.rate ?? 0 : 0;
  const mTint = m ? m.tint ?? ramp[0] : 0;
  const MS = m ? { row: m.row ?? 1, jitter: m.jitter ?? 1, gap: m.gap ?? 0.35, stretch: m.stretch ?? 1, src: m.src ?? null, seed: (q.seed ?? 0) | 0, run: m.run ?? mirrorRun(w, m.gap ?? 0.35, q.S),
    roll: mRate > 0 ? null : new Float64Array(2) } : null, ROLL = Float64Array.of(m ? m.roll ?? 0 : 0);
  const MS_OFF = { row: 1, jitter: 1, gap: 0.35, stretch: 1, src: null, seed: 0, run: 0, roll: null };      // the defaults, in the shape of MS
  /** the clock of the mirror's breaks @param {number} dt @param {LiveCtx} ctx */
  const breaks = (dt, ctx) => { if (!MS || !m || !MS.roll) return; if (m.roll === undefined) ROLL[0] = mirrorRoll(ctx.wind, q.S); rollBreaks(MS.roll, dt, ctx, ROLL[0]); };
  // ---- foam: how far up and down the cap reaches at each level 1 .. 255, the grain it breaks up by, the drops
  const fCol = f$ ? f$.color ?? crest : 0, fCrest = f$ ? f$.crest ?? 0.7 : 0, fHit = f$ ? f$.hit ?? 90 * unit : 0;
  /**
   * What a cue (live/cue.js) does to the line, px a column, closed form in play as in a loop: a jolt sends two waves out from the
   * place nearest to it, a gust that crosses the frame roughs up what it passes. False: nothing now.
   */
  const J = new Float32Array(n), HIGH = Math.min(amp, 4.5 * unit);
  const jolted = (/** @type {any[]} */ cues) => {
    let on = false;
    for (let c = 0; c < cues.length; c++) {
      const cue = cues[c], C = cue.C, line = C[Q_LINE] !== 0, k = (line ? 0.55 * C[Q_AIR] : Math.max(C[Q_GROUND], 0.6 * C[Q_AIR])) * (kit.hears ?? 1);
      if (!(k > 0)) continue;
      for (let r = 0; r < cue.R.length; r += Q_ROW) {
        FEEL[F_LATE] = 0; FEEL[F_Y] = y0;
        if (line) {
          for (let i = 0; i < n; i++) {
            FEEL[F_X] = x0 + (i + 0.5) * cw;
            if (!cueReached(cue, r) || FEEL[F_AGE] <= 0) continue;
            if (!on) { on = true; J.fill(0); }
            const a = FEEL[F_AGE] / C[Q_SETTLE], e = Math.min(1, a * 5) * (1 - a) * (1 - a);
            J[i] += k * HIGH * e * (0.6 * Math.sin((TAU * i * cw) / (13 * unit) - FEEL[F_AGE] * 15) + 0.4 * Math.sin((TAU * i * cw) / (29 * unit) - FEEL[F_AGE] * 9));
          }
          continue;
        }
        const from = FEEL[F_X] = Math.max(x0, Math.min(x0 + w, cue.R[r + 1]));
        if (!cueReached(cue, r) || FEEL[F_AGE] <= 0) continue;
        if (!on) { on = true; J.fill(0); }
        const a = FEEL[F_AGE], u = a / C[Q_SETTLE], high = k * FEEL[F_REST] * HIGH * Math.exp(-0.9 * a) * (1 - u * u * u), front = 74 * unit * a, long = 26 * unit;
        for (let i = 0; i < n; i++) {
          const s = Math.abs(x0 + (i + 0.5) * cw - from) - front, e = 1 - (s * s) / (long * long * 2.2);
          if (e > 0) J[i] += high * e * Math.cos((TAU * s) / long);
        }
      }
    }
    return on;
  };
  const life = f$ ? Math.max(0.1, f$.life ?? 1.2) : 0, thick = f$ ? Math.max(1, Math.round(f$.thick ?? 2 * unit + swell * 0.5)) : 0, spray = !!f$ && f$.spray !== false && swell > 0;
  const fade = f$ ? Math.ceil(255 / (life * hz)) : 0, flight = Math.ceil(2.3 * Math.sqrt((2 + 2.6 * 1.75 * swell) / FALL) * hz);   // held steps a drop flies at most
  const back = f$ ? Math.max(Math.ceil(255 / fade), flight) + 1 : 0;                         // held steps after which nothing is left of a crest
  const fw = f$ ? w : 0, UP = new Uint8Array(256), DN = new Uint8Array(256), GR = new Uint8Array(fw), PC = new Uint16Array(fw), RND = new Float32Array(64);
  if (f$) {
    for (let k = 1; k < 256; k++) { const q = k / 255; DN[k] = Math.ceil(Math.max(0, (q - 0.12) / 0.88) * thick); UP[k] = Math.ceil(Math.max(0, (q - 0.6) / 0.4) * thick * 0.5); }
    for (let x = 0; x < w; x++) GR[x] = 70 * hash2(x >> 1, 5, seed) + 40 * hash2(x, 6, seed);         // (clumps of 1 to 3 px)
    for (let i = 0; i < n; i++) for (let x = Math.round(i * cw); x < Math.min(w, Math.round((i + 1) * cw)); x++) PC[x] = i;
    for (let k = 0; k < 64; k++) RND[k] = hash2(k, 7, seed);
  }
  // ---- memory: all that is simulated lies in one buffer (save and load copy it), its last part is what draw() needs;
  // draw() itself reads SHOW, which a stitched loop mixes from this and the end of the loop
  const sprays = spray ? Math.max(6, Math.ceil(w / (50 * long))) : 0;                       // crests that spray at once
  const D0 = 40 + 12 * n + sprays * DW * 4, DB = 3 * n + nb * n + fw, MEM = new ArrayBuffer(D0 + DB + n), ALL = new Uint8Array(MEM);
  const HD = new Float64Array(MEM, 0, 4), AMP = new Float64Array(MEM, 32, 1), h = new Float32Array(MEM, 40, n), v = new Float32Array(MEM, 40 + 4 * n, n), peak = new Float32Array(MEM, 40 + 8 * n, n);
  const DR = new Int32Array(MEM, 40 + 12 * n, sprays * DW), LIVE = new Uint8Array(MEM, D0, DB), broke = new Uint8Array(MEM, D0 + DB, n), SHOW = new Uint8Array(DB);
  const views = (/** @type {ArrayBuffer} */ b, /** @type {number} */ at) => ({ top: new Int16Array(b, at, n), by: new Int8Array(b, at + 2 * n, n), bx: new Int8Array(b, at + 3 * n, nb * n), foam: new Uint8Array(b, at + 3 * n + nb * n, fw) });
  const live = views(MEM, D0), show = views(SHOW.buffer, 0), top = show.top;               // top: drawn height per column, whole px
  HD[STEP] = -1; AMP[0] = swell;                                                           // AMP: the swell's height now, px
  const wave = new Float32Array(n);                                                        // scratch: the swell of a held step, 1 = its full height
  // the swell: wave numbers per column, rates rad/s, phases — [k1, w1, p1, k2, w2, p2, loop they were snapped for]
  const SW = new Float64Array(7), slow = Math.sqrt(long);                                  // (a wave 4 times as long takes twice as long)
  SW[0] = TAU / 23 * (cw / 4) / long; SW[1] = TAU / (3.1 * slow); SW[2] = (seed & 255) / 255 * TAU;
  SW[3] = TAU / 9 * (cw / 4) / long; SW[4] = TAU / (1.9 * slow); SW[5] = ((seed >>> 8) & 255) / 255 * TAU; SW[6] = 0;
  const snap = (/** @type {number} */ L) => { if (SW[6] !== L) { SW[6] = L; SW[1] = TAU / snapPeriod(3.1 * slow, L); SW[4] = TAU / snapPeriod(1.9 * slow, L); } };
  const current = o.current ? currentOf(o.current, { x0, y0, n, cw, depth, unit, SW, amp: AMP, h, hz, snap }) : null;
  const drift = current ? current.speed : 0, wet = Math.max(depth, current ? current.deep : 0);
  const stat = new Float32Array(2), TO = createTouches();
  /** @type {any} */ let ps = null;
  let burst = -1;
  const PA = new Float64Array(5);                 // press() / wake() hand their arguments on in this
  const colOf = (/** @type {number} */ wx) => Math.floor((wx - x0) / cw);
  const cl = (/** @type {number} */ i) => (i < 0 ? 0 : i >= n ? n - 1 : i);
  const edge = (/** @type {number} */ i) => x0 + Math.round(i * cw);                        // the first px of a column

  /** zero-sum push: column c takes -s px/s, its four neighbours share +s */
  function push(/** @type {number} */ c, /** @type {number} */ s) {
    v[c] -= s;
    v[cl(c - 1)] += s * 0.3; v[cl(c + 1)] += s * 0.3; v[cl(c - 2)] += s * 0.2; v[cl(c + 2)] += s * 0.2;
  }

  /** `wave` at the time of held step j (N steps in a loop of L s; N = 0: hz steps a second, for ever) → that time in WT */
  const WT = new Float64Array(1);
  function waveAt(/** @type {number} */ j, /** @type {number} */ N, /** @type {number} */ L) {
    const t = WT[0] = N > 0 ? ((((j % N) + N) % N) * L) / N : j / hz;
    for (let i = 0; i < n; i++) wave[i] = 0.6 * Math.sin(i * SW[0] - t * SW[1] + SW[2]) + 0.4 * Math.sin(i * SW[3] + t * SW[4] + SW[5]);
  }

  /** the shift of every cell: a slanted wave that runs with the swell, plus the ripples, weaker with the depth */
  function bendAt() {
    const t = WT[0], a = Math.min(1, AMP[0]) * bend, k = (12 * bend) / (4 * cw);
    const calm = a < 0.55;                        // (under that single columns would flick at the crests)
    for (let i = 0; i < n; i++) {
      const p = i * SW[0] - t * SW[1] + SW[2], r = (h[cl(i + 2)] - h[cl(i - 2)]) * k;
      live.by[i] = Math.max(-bend, Math.min(bend, Math.round(calm ? 0 : 0.8 * a * Math.sin(p - 1))));
      for (let b = 0; b < nb; b++) live.bx[b * n + i] = Math.max(-bend, Math.min(bend, Math.round((calm ? 0 : a * Math.sin(p + b * 0.55)) + r / (1 + b * 0.5))));
    }
  }

  /** foam, one held step on: it thins out, drifts, and lies anew where the water breaks */
  function foamAt(/** @type {number} */ j, /** @type {number} */ N, /** @type {number} */ L, /** @type {boolean} */ ripples) {
    const F = live.foam, q = N > 0 ? Math.round(drift * L) / N : drift / hz, jj = N > 0 ? ((j % N) + N) % N : j, by = Math.floor(jj * q) - Math.floor((jj - 1) * q);
    if (by > 0) { F.copyWithin(by, 0, w - by); F.fill(0, 0, Math.min(w, by)); } else if (by < 0) { F.copyWithin(0, -by, w); F.fill(0, Math.max(0, w + by), w); }
    for (let x = 0; x < w; x++) F[x] = Math.max(0, F[x] - fade);
    for (let k = 0; k < sprays * DW; k += DW) { const ago = jj - DR[k]; if ((ago < 0 ? ago + N : ago) > flight) DR[k + 3] = 0; }
    const rise = AMP[0] / Math.max(1e-6, swell);
    let first = -1, best = 0, bestAt = 0;
    for (let i = 0; i <= n; i++) {                // `wave` becomes how hard column i breaks, 0 .. 1
      const c = i < n && swell > 0 ? Math.min(1, Math.max(0, (wave[i] * rise - fCrest) / (1 - Math.min(0.99, fCrest)))) : 0;
      if (c > 0) { if (first < 0) { first = i; best = 0; } if (c > best) { best = c; bestAt = i; } }
      else if (first >= 0) {                      // the end of a breaking crest: a new one throws drops
        if (spray && best > 0.15) {
          let old = 0;
          for (let k = cl(first - 3); k <= cl(i + 2); k++) old |= broke[k];
          if (!old) { const s = HD[NEXT] * DW; DR[s] = jj; DR[s + 1] = edge(bestAt); DR[s + 2] = y0 - Math.round(AMP[0]); DR[s + 3] = Math.ceil(best * 255); HD[NEXT] = (HD[NEXT] + 1) % sprays; }
        }
        first = -1;
      }
      if (i < n) { wave[i] = c; if (ripples && peak[i] > fHit) wave[i] = Math.max(c, Math.min(1, 0.4 + peak[i] / fHit / 8)); }
    }
    for (let i = 0; i < n; i++) broke[i] = wave[i] > 0 ? 1 : 0;
    for (let x = 0; x < w; x++) {
      const f = (x + 0.5) / cw - 0.5, i = Math.floor(f), a = wave[cl(i)], s = a + (wave[cl(i + 1)] - a) * (f - i);
      if (s > 0) F[x] = Math.max(F[x], 135 + 120 * s - GR[x]);      // (the grain goes with it, and parts it as it thins)
    }
  }

  /** the caps that break and the drops they throw */
  function foamInto(/** @type {any} */ b, /** @type {LiveCtx} */ ctx) {
    const F = show.foam;
    for (let x = 0; x < w;) {                      // a run of px of one thickness on one height is one rect
      const u = UP[F[x]], d = DN[F[x]], tp = top[PC[x]];
      let e = x + 1;
      while (e < w && UP[F[e]] === u && DN[F[e]] === d && top[PC[e]] === tp) e++;
      if (d > 0) b.rect(x0 + x, y0 - tp - u, e - x, Math.min(u + d + 1, u + depth + tp), fCol);
      x = e;
    }
    if (!spray) return;
    const t = ctx.v[CT], T = ctx.v[CLOOP], lt = ctx.wind.loopT, L = T > 0 ? T : lt > 0 ? lt : 0;
    const dts = 1 / stepRate(hz, L), tt = L > 0 ? t - Math.floor(t / L) * L : t, G = FALL * unit;
    for (let k = 0; k < sprays * DW; k += DW) {
      const q = DR[k + 3], j = DR[k], x = DR[k + 1];
      if (q === 0) continue;
      const since = tt - j * dts, age = L > 0 && since < -1e-6 ? since + L : since, V = Math.sqrt(2 * G * (1 + 1.3 * AMP[0]) * unit * (0.5 + q / 510));
      for (let i = 0; i < 3 + (q >> 6); i++) {
        const vy = V * (0.55 + 0.6 * RND[(j * 5 + x + i * 11) & 63]);
        if (age * G > 2 * vy) continue;            // back in the water
        b.rect(Math.round(x + ((RND[(j * 3 + x * 7 + i * 17 + 31) & 63] - 0.5) * 44 + 14) * unit * age), Math.round(DR[k + 2] - vy * age + 0.5 * G * age * age) - 1, 1, 1, fCol);
      }
    }
  }

  /** something falls in at world x at vDown px/s: its column goes down, its neighbours up, and from 60 px/s on it throws drops */
  const enter = (/** @type {number} */ wx, /** @type {number} */ vDown) => {
    const c = colOf(wx);
    if (c < 0 || c >= n) return false;
    const s = Math.max(-600, Math.min(600, vDown)) * gain;
    push(c, s);
    if (ps && burst >= 0 && Math.abs(s) >= 60) ps.burst(burst, Math.round(wx), y0 - 2, Math.min(10, 2 + (Math.abs(s) / 60 | 0)), -90);
    return true;
  };

  /** @type {any} */ const kit = {
    kind: 'cut', bounds: new Float32Array([x0, y0 - amp - 3, w, amp + 3 + Math.max(depth, mDepth)]), count: n,
    reactive: true, stat, x: x0, y: y0, w, cols: n, colW: cw, depth, h, v, top,
    /** the water under the line as a Field, null without the option `current` */
    current,
    /** for createWind({ shelter }): the wind stops at the line */
    shelter: { level: (/** @type {number} */ x, /** @type {number} */ y) => (x >= x0 && x < x0 + w && y >= y0 && y < y0 + wet ? 4 : 0) },
    /** set by createStitch: it steps the springs, also inside a loop */
    stitched: false,

    /** Is the world point in the band the kit draws or just above it? @param {number} wx @param {number} wy */
    contains(wx, wy) { return wx >= x0 && wx < x0 + w && wy >= y0 - amp && wy < y0 + depth; },

    /**
     * Something falls in at x, at vDown px/s (negative: it leaves), w px wide. It throws drops once the kit knows the particles, after its first update.
     * @param {number} x @param {number} _y @param {number} vDown px/s @param {number} [w] px @returns {boolean} false beside it
     */
    touch(x, _y, vDown, w = 1) {
      if (!enter(x, vDown)) return false;
      TO.add(x, kit.line(x), vDown, w);
      return true;
    },

    /**
     * A hull lying on the water from xa to xb moves DOWN at vDown px/s this tick (negative: it lifts): the columns
     * under it are pushed down and the water at both ends rises by the same amount (zero-sum, as a body falling in).
     * `k` scales it (1 = what a body that wide does; a hull displaces more than a wader).
     * @param {number} xa @param {number} xb @param {number} vDown px/s @param {number} [dt] @param {number} [k] @returns {boolean} false off the surface
     */
    press(xa, xb, vDown, dt = 1 / 60, k = 1) { PA[0] = xa; PA[1] = xb; PA[2] = vDown; PA[3] = dt; PA[4] = k; return kit.pressv(PA); },
    /** press() with its arguments in a typed array [xa, xb, vDown, dt, k] (for a caller that must not allocate:
     *  a float handed to a call is a heap number). @param {Float64Array} a */
    pressv(a) {
      const xa = a[0], xb = a[1];
      if (xb <= x0 || xa >= x0 + w) return false;
      const c0 = cl(colOf(xa)), c1 = cl(colOf(xb - 1)), m = c1 - c0 + 1;
      const s = Math.max(-400, Math.min(400, a[2])) * K_FALL * gain * a[4] * a[3] * 60 / m;
      for (let c = c0; c <= c1; c++) v[c] -= s;
      v[cl(c0 - 1)] += s * m * 0.5; v[cl(c1 + 1)] += s * m * 0.5;
      return true;
    },

    /**
     * A hull from xa to xb moves ALONG the water at vx px/s this tick: a bow wave ahead of it and a trough behind
     * (zero-sum; what a wading body does, for something that is not a disturber). `k` scales it (1 = a wader's).
     * @param {number} xa @param {number} xb @param {number} vx px/s @param {number} [dt] @param {number} [k] @returns {boolean} false off the surface
     */
    wake(xa, xb, vx, dt = 1 / 60, k = 1) { PA[0] = xa; PA[1] = xb; PA[2] = vx; PA[3] = dt; PA[4] = k; return kit.wakev(PA); },
    /** wake() with its arguments in a typed array [xa, xb, vx, dt, k]. @param {Float64Array} a */
    wakev(a) {
      const xa = a[0], xb = a[1], vx = a[2];
      if (xb <= x0 || xa >= x0 + w || vx === 0) return false;
      const c0 = cl(colOf(xa)), c1 = cl(colOf(xb - 1)), bow = Math.min(240, Math.abs(vx)) * K_WADE * gain * a[4] * a[3] * 60 * 0.1;
      v[cl(vx > 0 ? c1 + 1 : c0 - 1)] += bow; v[cl(vx > 0 ? c0 - 1 : c1 + 1)] -= bow;
      return true;
    },

    /** The row of its line at world x, as it is drawn; beside its ends the line at rest. @param {number} wx */
    line(wx) {
      const f = (wx - x0) / cw - 0.5, i = Math.floor(f);
      if (i < -1 || i >= n) return y0;
      const a = top[cl(i)], b = top[cl(i + 1)];
      return y0 - (a + (b - a) * (f - i));
    },
    /** the first row of it at x, at or below y; Infinity: none @param {number} wx @param {number} [wy] */
    surfaceY(wx, wy = -Infinity) { return wx >= x0 && wx < x0 + w && wy < y0 + wet ? Math.max(wy, kit.line(wx)) : Infinity; },
    /** Is the px under the line? @param {number} wx @param {number} wy */
    solidAt(wx, wy) { return wx >= x0 && wx < x0 + w && wy >= kit.line(wx) && wy < y0 + wet; },
    /** px it has carried what rests at (x, y): along with the swell and the surges, up and down with the line. @param {number} x @param {number} y @param {any} out */
    at(x, y, out) {
      out[0] = 0; out[1] = 0;
      const row = kit.line(x);
      if (x < x0 || x >= x0 + w || y < row - 1) return;
      if (current) current.at(x, Math.max(y, y0), out);
      if (y < row + 1) out[1] = row - y0;
    },
    /** px/s what is there goes with: the current, and the line where it rises. @param {number} x @param {number} y @param {any} out */
    vel(x, y, out) {
      out[0] = 0; out[1] = 0;
      const row = kit.line(x);
      if (x < x0 || x >= x0 + w || y < row - 1) return;
      if (current) current.vel(x, Math.max(y, y0), out);
      if (y < row + 1) out[1] -= v[cl(colOf(x))];
    },

    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      const T = ctx.v[CLOOP], t = ctx.v[CT];
      if (T > 0 && kit.stitched) return;         // the stitch steps it, on a clock of its own
      TO.clear();
      const lt = ctx.wind.loopT, L = T > 0 ? T : lt > 0 ? lt : 0;       // simulated inside a loop the swell still closes
      if (ps !== ctx.particles) {                // first tick with these particles: find or define the spray type
        ps = ctx.particles;
        burst = burstType(q.splash, 'splash', null, ps, ctx, [crest, body], !!q.colors, 'createMedium: splash');
      }
      snap(L);
      if (current) current.clock(t, L);
      if (!(T > 0)) {
        if (MS) breaks(dt, ctx);
        // bodies and impacts on the line
        const d = ctx.dist.data;
        let now = 0;
        for (let r = 0, q = 0; r < ctx.dist.n; r++, q += DSTRIDE) {
          if (d[q + 7] === D_GUST) continue;
          const bx = d[q], by = d[q + 1], bw = d[q + 2], bh = d[q + 3];
          if (bx + bw <= x0 || bx >= x0 + w || by > y0 + 2 || by + bh < y0 - 2) continue;
          now++;
          const c0 = cl(colOf(bx)), c1 = cl(colOf(bx + bw - 1)), vx = d[q + 4], vy = Math.max(-400, Math.min(400, d[q + 5]));
          const s = vy * K_FALL * gain * dt * 60 / (c1 - c0 + 1);
          for (let c = c0; c <= c1; c++) v[c] -= s;
          v[cl(c0 - 1)] += s * (c1 - c0 + 1) * 0.5; v[cl(c1 + 1)] += s * (c1 - c0 + 1) * 0.5;
          const bow = Math.min(240, Math.abs(vx)) * K_WADE * gain * dt * 60 * 0.1;
          if (bow > 0) { v[cl(vx > 0 ? c1 + 1 : c0 - 1)] += bow; v[cl(vx > 0 ? c0 - 1 : c1 + 1)] -= bow; }
          if (now > HD[TOUCH]) { TO.add(bx + bw * 0.5, y0, vy, bw); if (Math.abs(vy) >= 60) enter(bx + bw * 0.5, vy * 0.35); }   // it just came in
        }
        if (now > HD[TOUCH]) stat[1]++;
        HD[TOUCH] = now;
        // particles that died or bounced on the line
        if (ps && ps.touched) {
          const H = ps.touches;
          for (let r = 0, q = 0; r < ps.touched; r++, q += 4) {
            const c = colOf(H[q]);
            if (c >= 0 && c < n && H[q + 1] >= y0 - amp - 2 && H[q + 1] <= y0 + skin) { push(c, Math.min(HIT_MAX, H[q + 2] * K_HIT) * gain); TO.add(H[q], y0, H[q + 2], H[q + 3]); }
          }
        }
        // the springs (reflecting ends; the wave speed is capped where the step would stop being stable)
        const c2 = Math.min(spread * spread, 0.49 / (dt * dt));
        for (let i = 0; i < n; i++) {
          const l = h[i > 0 ? i - 1 : 0], r = h[i < n - 1 ? i + 1 : n - 1];
          v[i] += (c2 * (l + r - 2 * h[i]) - tension * h[i] - damping * v[i]) * dt;
        }
        for (let i = 0; i < n; i++) { h[i] = Math.max(-amp, Math.min(amp, h[i] + v[i] * dt)); peak[i] = Math.max(peak[i], Math.abs(v[i])); }
      }
      // what is drawn: springs + swell, whole px. (The wind over the water: read above the line, where no current is.)
      const tt = L > 0 ? t - Math.floor(t / L) * L : t;
      const sw = AMP[0] = swell * (T > 0 ? 1 : 1 + 0.5 * Math.min(1.5, Math.abs(ctx.wind.at(x0 + w * 0.5, current ? y0 - 1 - Math.ceil(amp + dip) : y0))));
      let moved = 0;
      const struck = !!ctx.cues && ctx.cues.length > 0 && jolted(ctx.cues);
      for (let i = 0; i < n; i++) {
        const a = sw > 0 ? sw * (0.6 * Math.sin(i * SW[0] - tt * SW[1] + SW[2]) + 0.4 * Math.sin(i * SW[3] + tt * SW[4] + SW[5])) : 0;
        const y = Math.max(1 - depth, Math.round((T > 0 ? 0 : h[i]) + a + (struck ? J[i] : 0)));   // never below the band's last row
        if (y !== live.top[i]) { moved += Math.abs(y - live.top[i]); live.top[i] = y; }
      }
      stat[0] = moved;
      // what is held: hz steps a second, a whole number of them in a loop
      if (nb || f$ || c$) {
        const N = L > 0 ? Math.max(1, Math.round(stepRate(hz, L) * L)) : 0, j = N > 0 ? Math.floor((tt * N) / L + 1e-6) % N : Math.floor(t * hz + 1e-6), was = HD[STEP];
        if (j !== was) {
          HD[STEP] = j;
          if (f$) {                              // not the next step (a seek, a kit that slept): what still shows, from nothing
            const next = was >= 0 && (j === was + 1 || (N > 0 && was === N - 1 && j === 0));
            if (!next) { live.foam.fill(0); broke.fill(0); DR.fill(0); HD[NEXT] = 0; for (let k = back; k > 0; k--) { waveAt(j - k, N, L); foamAt(j - k, N, L, false); } }
            waveAt(j, N, L); foamAt(j, N, L, !(T > 0));
          } else waveAt(j, N, L);
          if (nb) bendAt();
          let sum = 0;
          for (let i = 0; i < n; i++) sum += peak[i];
          HD[ROUGH] = Math.min(4, Math.round(sum / n / unit)); peak.fill(0);
        }
      }
      SHOW.set(LIVE);
    },

    /** @param {any} b @param {LiveCtx} ctx @param {0|1} p */
    draw(b, ctx, p) {
      if (p !== pass) return;
      b.style(S);
      for (let i = 0; i < n;) {
        let j = i + 1;
        while (j < n && top[j] === top[i]) j++;
        const xa = edge(i), xb = edge(j), ys = y0 - top[i];
        const yb = Math.min(y0 + depth, clear ? ys + 2 : y0 + depth), ym = SL ? Math.min(yb, Math.max(ys + 1, still)) : yb;     // body: ys + 1 .. yb (no row at the deepest dip), still from ym on
        if (SB !== S) b.style(SB);
        if (ym > ys + 1) b.rect(xa, ys + 1, xb - xa, ym - ys - 1, body);
        if (SL && yb > ym) { b.style(SL); b.rect(xa, ym, xb - xa, yb - ym, body); }
        if (SB !== S || SL) b.style(S);
        b.rect(xa, ys, xb - xa, 1, crest);
        i = j;
      }
      if (f$) { if (SF !== S) b.style(SF); foamInto(b, ctx); }
      if (END) b.style(END);                       // (styles are sticky: what is drawn next is plain again)
    },

    /** @param {any} fx @param {LiveCtx} ctx */
    drawFx(fx, ctx) {
      if (!nb && !tq && !c$ && !MS) return;
      const T = ctx.v[CLOOP], t = ctx.v[CT];
      if (nb) {
        fx.style(BS);
        for (let b = 0; b < nb; b++) {
          const ya = b ? y0 + b * bh : -Infinity, yb = Math.min(y0 + depth, y0 + (b + 1) * bh), X = b * n;
          for (let i = 0; i < n;) {               // a run: one shift, one first row (two under the drawn line)
            const dx = show.bx[X + i], dy = show.by[i], r = Math.max(ya, y0 - top[i] + 2);
            let j = i + 1;
            while (j < n && show.bx[X + j] === dx && show.by[j] === dy && Math.max(ya, y0 - top[j] + 2) === r) j++;
            if (yb > r && (dx !== 0 || dy !== 0)) fx.refract(edge(i), r, edge(j) - edge(i), yb - r, dx, dy);
            i = j;
          }
        }
      }
      for (let k = 0; k < TS.length; k++) {
        const ya = y0 + TY[k * 2], yb = Math.min(y0 + depth, y0 + TY[k * 2 + 1]);
        fx.style(TS[k]);
        for (let i = 0; i < n;) {                 // one rect, but where the line dips into the band
          const r = Math.max(ya, y0 - top[i] + 2);
          let j = i + 1;
          while (j < n && Math.max(ya, y0 - top[j] + 2) === r) j++;
          if (yb > r) fx.rect(edge(i), r, edge(j) - edge(i), yb - r, tCol, TA[k + 1]);
          i = j;
        }
      }
      if (tq) fx.style(TINT_OFF);
      if (c$) {
        // whole steps on the circle, a whole number of circles in a loop
        const N = Math.max(1, Math.round(cRate * (T > 0 ? T : cPer))), turns = T > 0 ? Math.max(1, Math.round(T / cPer)) : 1;
        const s = T > 0 ? Math.floor(((t - Math.floor(t / T) * T) * N) / T + 1e-6) : Math.floor((t * N) / cPer + 1e-6), phase = ((s * turns) % N) / N;
        const a = Math.min(1, cAlpha * (1 + 0.2 * HD[ROUGH]));
        if (!clear && c$.body !== false) fx.style(CB).causticStyle(CK).caustic(x0, y0 - Math.ceil(amp + dip), w, depth + Math.ceil(amp + dip), cCol, a, phase);
        if (floor) fx.style(CS).causticStyle(CK).caustic(x0, floor[0], w, floor[1] - floor[0], cCol, a, phase);
      }
      if (MS) {
        const phase = mRate > 0 ? (T > 0 ? Math.floor((t - Math.floor(t / T) * T) * Math.max(1, Math.round(mRate * T)) / T) : Math.floor(t * mRate)) | 0 : 0;
        if (T > 0) breaks(0, ctx);               // (a function of the time: no tick needed)
        fx.style(FX_OFF); fx.mirrorStyle(MS);
        for (let i = 0; i < n;) {
          let j = i + 1;
          while (j < n && top[j] === top[i]) j++;
          const xa = edge(i), xb = edge(j), ys = y0 - top[i];
          fx.mirror(xa, ys + 1, xb - xa, mDepth, ys, mTint, mAlpha, phase);
          i = j;
        }
        fx.mirrorStyle(MS_OFF);                  // (a mirror the page draws after it keeps its own rows and phase)
      }
      fx.style(FX_OFF);
    },

    /** Flat and still. */
    reset() { ALL.fill(0); SHOW.fill(0); HD[STEP] = -1; AMP[0] = swell; stat[0] = 0; stat[1] = 0; TO.clear(); if (MS && MS.roll) MS.roll.fill(0); },

    // ---- a stitched loop (core/stitch.js): the state, and the drawn mix of the live water and the end of the loop
    stateBytes: MEM.byteLength, drawBytes: DB, settle: 6 / Math.max(0.5, damping),
    save(/** @type {Uint8Array} */ u8) { u8.set(ALL); },
    load(/** @type {Uint8Array} */ u8) { ALL.set(u8); SHOW.set(LIVE); },
    saveDrawn(/** @type {Uint8Array} */ u8) { u8.set(LIVE); },
    /** the heights go over from the saved water to the live one, its foam thins out while the live foam comes @param {Uint8Array} tail @param {number} level */
    blendDrawn(tail, level) {
      if (level >= 1) { SHOW.set(LIVE); return; }
      SHOW.set(tail);
      for (let i = 0; i < n; i++) top[i] = Math.round(top[i] + (live.top[i] - top[i]) * level);
      if (level >= 0.5) { show.by.set(live.by); show.bx.set(live.bx); }
      for (let x = 0; x < fw; x++) show.foam[x] = Math.max(0, show.foam[x] - 255 * level, live.foam[x] - 255 * (1 - level));
    },
    /** columns drawn, columns that jump by more than a px, foam gained @param {Uint8Array} a @param {Uint8Array} b @param {Float64Array} out */
    diffDrawn(a, b, out) {
      const A = views(a.slice().buffer, 0), B = views(b.slice().buffer, 0);
      out[0] += n;
      for (let i = 0; i < n; i++) if (Math.abs(A.top[i] - B.top[i]) > 1) out[1]++;
      for (let x = 0; x < fw; x++) out[2] += ((B.foam[x] > 0 ? 1 : 0) - (A.foam[x] > 0 ? 1 : 0)) / cw;
    },
  };
  if (f$) { kit.bounds[1] -= 12 * unit; kit.bounds[3] += 12 * unit; }                     // (caps and drops)
  if (floor) {
    const ya = Math.min(kit.bounds[1], floor[0]), yb = Math.max(kit.bounds[1] + kit.bounds[3], floor[1]);
    kit.bounds[1] = ya; kit.bounds[3] = yb - ya;
  }
  // the surface as a Field (live/field.js): what a reflection operator, a warp or a part reads to move with THIS
  // water. at(): the lift of the line at x as dy (- = up); cols(): the lift of n columns; rows(): the drawn heights
  // outward from x, one column per row (a ripple runs down what mirrors the line). Whole px, as drawn: the kit's own
  // held column tops, so it changes only when the picture does. update() does nothing: the kit steps the springs.
  // vel(): how fast the line rises there, and the current under it.
  /** @type {any} */ (kit).field = {
    kind: 'ripple', hz: 0, loopT: 0, time: 0, bounds: kit.bounds, count: 0, reactive: false, stat: new Float32Array(2), always: false,
    at(/** @type {number} */ x, /** @type {number} */ _y, /** @type {Float32Array} */ out) { out[0] = 0; out[1] = kit.line(x) - y0; },
    vel(/** @type {number} */ x, /** @type {number} */ y, /** @type {Float32Array} */ out) { if (current) current.vel(x, y, out); else { out[0] = 0; out[1] = 0; } out[1] -= v[cl(colOf(x))]; },
    rows(/** @type {number} */ _y, /** @type {number} */ nr, /** @type {number} */ x, /** @type {Int16Array} */ out) { const c = colOf(x); for (let i = 0; i < nr; i++) out[i] = top[cl(c + 1 + i)]; },
    cols(/** @type {number} */ xa, /** @type {number} */ nc, /** @type {number} */ st, /** @type {number} */ _y, /** @type {Float32Array} */ out) { for (let i = 0; i < nc; i++) out[i] = top[cl(colOf(xa + i * st))]; },
    update() {}, reset() {},
  };
  return TO.on(kit);
}
