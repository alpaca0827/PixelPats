// @ts-check
// marks/staged — a way of marks.js: ONE AFTER ANOTHER. A burst of particles flies, and each turns into the next burst: fireworks, whose shell climbs, opens,
// crackles; a drop that swells, falls and splashes; sparks; confetti. Drawn from their age: no pool, no history, so a pause holds them and a loop closes.
//
//   const sky = life.add(createMarks({ go: staged({ schedule: [{ at: 0.4, type: 'shell', x: 120, y: 300, to: [150, 90], ramp: 'gold' },     // it opens AT `to`
//     { opens: 3, type: 'shell', x: 400, y: 300, to: [380, 70], ramp: 'rose' }] }), row: FLOWER, colors: { gold: GOLD, rose: ROSE }, style: { z: Z.BG3 } }));
//   sky.fire('shell', x, y, { to: [x1, y1] });              // a game: now. fire(type, x, y, { to, angle, speed, ramp, then, size, seed })
//
// staged({ … })
//   stages    { name: a stage }. A name the row has too is that one with your changes; { like: 'shell', … } another of the set with yours. A STAGE is a burst:
//     burst 1 · angle -90, spread 360 (evenly round) · speed [a, b] · gravity · drag 1/s · wind 0: share of the wind it takes · inherit 0: of its parent's speed
//     life      s, [a, b], 'apex' (until it stops rising) or 'land' (until it meets the ground)
//     size [start, end] 1 · tones [start, end] of its ramp, 0 dark … 1 light ([1, .35]) · blend 'add', gain 1.3, alpha 1 · blink 0: share of the frames it is
//               out in its last 40 %
//     trail     { every 3 ticks, dash .6, life, fall 0, width 1, jitter 0, tones }: dashes it leaves, fixed in the air. Without a life they stay as long as it
//               does and go out one by one round its end; jitter: how far apart the particles break their lines
//     light     { radius, intensity, life, tone }: what the burst throws on the play plane, fading in eighths
//     aura      true | { radius, life, alpha, tone, colors, ramp }: lit air round it. A burst with a light has one; false: none
//     mark      'dot' | 'none' | 'crown' | 'ring' | 'froth' (a landing) | (fx, m) => {}, m { x, y, vx, vy, age, u 0..1, i, seed, color, size }
//     then      'name', { type, at, share } or several: what each particle turns into, at 'end', 'apex', 'land' or 0..1 of its life, for a share of them
//   schedule  the events of a loop or a film: [{ at (s) or opens (the second its first stage ends), every (s: again each, a whole number a loop), jitter
//             0..1, type, x, y, and what fire() takes }]. In a loop fire() throws: a state cannot close
//   light     { most 3, gain 1, steps 8, spill: { y, w, h, gain, falloff, onMaterial, slots 3 } }: bursts that light the play plane at once, the strongest
//             first; held steps they fade in (0: smooth); pools of light on the layers behind, at row y (life.areas(env))
//   mirror    { y, z, on, alpha .5, squash, gap .35, run, roll, wobble 2, blend }: their picture under the waterline y, broken by ripples
//   top 0 (a collider's ground is read once, downward from this row; refresh() reads it again) · limit 8000 marks a frame: the oldest are thinned beyond
//
// colors: { name: [dark … light] }: a ramp named after a stage is that stage's, the first is everybody else's; or one ramp for all. ground: what 'land'
// meets: a number, (x) => row, a collider; what lands in a tick is in kit.touches, touchedBy kit.kindOf(name). path in a row of the schedule: where it
// starts, at its second. Behind the play plane no burst lights: add kit.flash [r, g, b, level] to the sky and the far fill, each frame. HANDS OUT besides:
// fire, clear, refresh, live (events burning), has(name), drawAt(fx, t, T). No allocation in update / draw.

import { hash2 } from '../core/rng.js';
import { STEP } from '../core/loop.js';
import { TAU, hexToLinear, linearToHex } from '../core/math.js';
import { takes } from '../core/options.js';
import { createTouches, groundOf, pathOf } from '../core/plugs.js';
import { scaleTable } from '../core/scale.js';
import { FX_LINE_STRIDE, FX_POINT_STRIDE } from '../gfx/passes/fx.js';
import { mirrorRoll, mirrorRun, rollBreaks } from '../gfx/reflect.js';
import { onPlane, CT, CLOOP } from '../live/core.js';
import { groundBelow, NO_GROUND } from '../fxkit/collide.js';
import { FX_OFF, SPLASH_MARKS, drawSplash, steadyOf, styleOf } from './shared.js';

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx
 * @typedef {{ type: string, at?: number | 'end' | 'apex' | 'land', share?: number }} StageLink
 * @typedef {{ like?: string, burst?: number, angle?: number, spread?: number, speed?: number | number[], gravity?: number, drag?: number, wind?: number,
 *   life?: number | number[] | 'apex' | 'land', size?: number | number[], tones?: number[], blend?: 'add' | 'alpha' | 'solid', gain?: number, alpha?: number | number[],
 *   blink?: number, trail?: { life?: number, every?: number, dash?: number, fall?: number, width?: number, jitter?: number, tones?: number[] } | null, light?: { radius: number, intensity?: number, life?: number, tone?: number } | null,
 *   aura?: boolean | { radius?: number, life?: number, alpha?: number, gain?: number, tone?: number, colors?: number[], ramp?: string | Record<string, string> | null } | null,
 *   inherit?: number, mark?: string | ((fx: any, m: any) => void), colors?: number[], then?: string | StageLink | Array<string | StageLink> | null }} StageDef
 * @typedef {{ angle?: number, speed?: number, to?: ArrayLike<number>, ramp?: string, then?: string, seed?: number, size?: number }} StageOpts
 *   angle, speed: of the first stage; to: the place it flies to, for a first stage of one particle: where it is when its life in seconds ends
 *   (level, down, against the wind, with or without gravity), or its highest point for a life of 'apex' or 'land'; then: another name for what the
 *   first stage turns into; size: scales speeds and gravity (1)
 * @typedef {StageOpts & { at?: number, opens?: number, every?: number, jitter?: number, type: string, x?: number, y?: number, path?: any }} StageRow */

const OPTIONS = takes('staged', 'stages schedule light mirror top limit');
/** what a stage may hold (the header), what fire() takes, and what a row of the schedule may hold besides */
const FIELDS = 'like burst angle spread speed gravity drag wind inherit life size tones colors blend gain alpha blink trail light aura mark then'.split(' ');
const FIRE = 'to angle speed ramp then size seed'.split(' '), ROW = ['at', 'opens', 'every', 'jitter', 'type', 'x', 'y', 'path', ...FIRE];
/** the px of a stage, and of the rest of a row */
const LENGTHS = ['speed', 'gravity', 'light.radius', 'aura.radius', 'trail.fall'], ROWS = ['top', 'light.spill.y', 'light.spill.w', 'light.spill.h', 'mirror.y', 'mirror.run', 'mirror.wobble', 'schedule.x', 'schedule.y', 'schedule.to', 'schedule.speed'];
const DEPTH = 5, LANDS = 64, CAP = 64;
/** marks that stay with what drew them go out between these shares of its life; each is there for LAST of it at least */
const GO = 0.7, GONE = 1.1, LAST = 0.12;
/** the light an aura adds by level, thin -> dense (linear luminance): alike for every colour, near the dark steps of a ramp */
const GLOW = [0.006, 0.02, 0.045];
/** has it been said that a flash found no lamp free (once a page) */
let saidDark = false;
/** the knobs of an aura's veil, all of them, and those of a frame that has not touched them */
const AIR = { levels: 3, cell: 24, grain: 0, streaks: 0, edge: 1, dither: 1, shade: 0, parallax: 1, wrap: 0, seed: 0, core: 0, turn: 0, hem: 0, soft: 0, part: 0, low: 0, tones: /** @type {number[] | null} */ (null) };
const AIR_OFF = Object.freeze({ levels: 3, cell: 24, grain: 0.6, streaks: 0, edge: 0.5, dither: 0.25, shade: 0, parallax: 1, wrap: 0, seed: 0, core: 0, turn: 0, hem: 0, soft: 0, part: 0, low: 0, tones: null });

// ---- one particle's path, in slots (a float handed to a call that is not inlined is a heap object) -------------------------------------
const Q = new Float64Array(15), X0 = 0, Y0 = 1, VX = 2, VY = 3, K = 4, G = 5, W = 6, T0 = 7, AGE = 8, X = 9, Y = 10, UX = 11, UY = 12, END = 13, FLOOR = 14;
/** the gusts' drift, px, over the loop at [0, 1] (null: no loop) @type {Float64Array | null} */ let GUST = null;
/** the drift at Q[T0] loops, into Q[T0] */
const gustAt = () => { const g = /** @type {Float64Array} */ (GUST), n = g.length - 1, u = Q[T0], x = (u - Math.floor(u)) * n, k = Math.min(n - 1, Math.floor(x)); Q[T0] = g[k] + (g[k + 1] - g[k]) * (x - k); };
/** where the particle in Q is at Q[AGE], and its speed there, into X, Y, UX, UY */
function move() {
  const t = Q[AGE], k = Q[K], q = k > 0 ? Math.exp(-k * t) : 1, e = k > 0 ? (1 - q) / k : t;
  Q[X] = Q[X0] + Q[VX] * e + Q[W] * (k > 0 ? t - e : t);
  Q[Y] = Q[Y0] + Q[VY] * e + (k > 0 ? (Q[G] / k) * (t - e) : 0.5 * Q[G] * t * t);
  Q[UX] = Q[VX] * q; Q[UY] = Q[VY] * q + (k > 0 ? (Q[G] / k) * (1 - q) : Q[G] * t);
}
/** move() read backwards: the start speed, into VX and VY, that brings the particle in Q to the place in X, Y at Q[AGE] */
function aim() {
  const t = Math.max(1e-6, Q[AGE]), k = Q[K], e = k > 0 ? (1 - Math.exp(-k * t)) / k : t;
  Q[VX] = (Q[X] - Q[X0] - Q[W] * (k > 0 ? t - e : t)) / e;
  Q[VY] = (Q[Y] - Q[Y0] - (k > 0 ? (Q[G] / k) * (t - e) : 0.5 * Q[G] * t * t)) / e;
}
/** the age at which the particle in Q stops rising, into END (0: it falls from the start; no gravity: never, 1e9) */
function apex() {
  const v = -Q[VY], g = Q[G], k = Q[K];
  Q[END] = v <= 0 ? 0 : g <= 0 ? 1e9 : k > 0 ? Math.log(1 + (v * k) / g) / k : v / g;
}

/** The tones of an aura's veil: the light of level i of n, given or made from one colour. (A veil draws level i at i / n of its alpha.) @param {number[] | null} colors @param {number} from */
function airOf(colors, from) {
  const L = hexToLinear(from), y = Math.max(1e-4, 0.2126 * L[0] + 0.7152 * L[1] + 0.0722 * L[2]), light = colors ? colors.map((c) => hexToLinear(c)) : GLOW.map((g) => L.map((v) => (v * g) / y));
  return light.map((c, i) => linearToHex(c.map((v) => (v * light.length) / (i + 1))));
}


/** One after another (the header).
 * @param {{ stages?: Record<string, StageDef>, schedule?: StageRow[], top?: number, limit?: number,
 *   light?: { most?: number, gain?: number, steps?: number, spill?: { y: number, w?: number, h?: number, gain?: number, falloff?: number, onMaterial?: number, slots?: number } | null } | null,
 *   mirror?: { y: number, z?: number, on?: ArrayLike<number> | null, alpha?: number, blend?: 'add' | 'alpha', squash?: number, gap?: number, run?: number, roll?: number, wobble?: number } | null }} [o] */
export const staged = (o = {}) => ({ ...o, make });
make.word = 'staged'; make.uses = 'colors style push ground plane';
/** a row's stages on this frame, and the caller's over them, name by name @param {any} row @param {any} own @param {import('../core/scale.js').Scale} S */
make.with = (row, own, S) => {
  const from = /** @type {Record<string, any>} */ ({}), set = /** @type {Record<string, any>} */ (own.stages ?? {});
  for (const [n, s] of Object.entries(row.stages ?? {})) from[n] = scaleTable(s, LENGTHS, S, [], ['trail.width', ...(SPLASH_MARKS[s.mark] > 0 ? [] : ['size'])]);     // (the size of a landing is 0, 1 or 2)
  const stages = { ...from };
  for (const [n, { like = n, ...q }] of Object.entries(set)) {
    const base = from[like] ?? (like === n ? {} : set[like]);
    if (!base) throw new Error(`staged: stages.${n} is like "${like}", and there is no such stage (have: ${Object.keys({ ...from, ...set }).join(', ')})`);
    stages[n] = { ...base, ...q };
  }
  return { ...scaleTable(row, ROWS, S), ...own, stages };
};

/** @param {any} o its options @param {import('./shared.js').Common} q @returns {any} */
function make(o, q) {
  OPTIONS(o);
  const one = Array.isArray(q.colors) || ArrayBuffer.isView(q.colors), STAGES = /** @type {Record<string, any>} */ (o.stages ?? {}), LAMPS = o.light ?? {};
  for (const n in STAGES) for (const f in STAGES[n]) if (!FIELDS.includes(f)) throw new Error(`staged: stages.${n} has no field "${f}" (have: ${FIELDS.join(' ')})`);
  /** px/s a steady push moves every one of them by, for as long as it lives */ const [pushX, pushY] = steadyOf(q.push, 'staged');
  const names = one ? [''] : Object.keys(q.colors), Z0 = q.style.z ?? 0, ON = q.style.on ?? null, HELD_IN = q.style.ramp ?? null;
  const S = q.S, ramps = names.map((n) => Int32Array.from(one ? q.colors : q.colors[n])), glows = ramps.map((r) => hexToLinear(r[r.length - 1]));
  /** @type {any[]} */ const defs = []; /** @type {Map<string, number>} */ const ids = new Map();
  const pair = (/** @type {any} */ v, /** @type {number} */ d) => (v === undefined ? [d, d] : typeof v === 'number' ? [v, v] : v);
  /** a stage by name as numbers; what follows it is compiled first (a stage may lead back to itself: DEPTH ends it) */
  const stage = (/** @type {string} */ name) => {
    const had = ids.get(name);
    if (had !== undefined) return had;
    const d = STAGES[name];
    if (!d) throw new Error(`staged: no stage "${name}" (have: ${Object.keys(STAGES).join(', ') || 'none: stages: { name: { … } }, or a row'})`);
    const id = defs.length, speed = pair(d.speed, 0), life = d.life === 'apex' || d.life === 'land' ? null : pair(d.life, 1), size = pair(d.size, 1), alpha = pair(d.alpha, 1), t = d.trail, k = d.drag ?? 0, g = d.gravity ?? 0;
    const many = (d.burst ?? 1) > 1, au = d.aura === undefined ? (many && d.light ? {} : null) : d.aura === true ? {} : d.aura || null, half = ((d.spread ?? 360) * TAU) / 720, mine = d.colors ? Int32Array.from(d.colors).reverse() : null;
    /** @type {any} */ const c = { name, n: Math.max(1, d.burst ?? 1), angle: (d.angle ?? -90) * TAU / 360, spread: (d.spread ?? 360) * TAU / 360, s0: speed[0], s1: speed[1], g, k, wind: Math.min(1, d.wind ?? 0),
      ends: life ? 0 : d.life === 'apex' ? 1 : 2, l0: life ? life[0] : 0, l1: life ? life[1] : 0, z0: size[0], z1: size[size.length - 1], a0: alpha[0], a1: alpha[alpha.length - 1],
      t0: (d.tones ?? [1, 0.35])[0], t1: (d.tones ?? [1, 0.35])[1], blink: d.blink ?? 0, inherit: d.inherit ?? 0,
      tl: t ? t.life ?? -1 : 0, te: t ? Math.max(1, Math.round(t.every ?? 3)) / 60 : 1, td: t ? Math.min(1, t.dash ?? 0.6) : 0, tf: t ? t.fall ?? 0 : 0,
      tw: t ? Math.max(1, Math.round(t.width ?? 1)) : 1, tj: t ? Math.max(0, Math.min(1, t.jitter ?? 0)) : 0, tn: t && t.tones ? t.tones[0] : 1, to: t && t.tones ? t.tones[1] : 0.35,
      // the aura: px past the particles, s (0: as long as its one particle), how dense, its tones by ramp; the share of their speed the particles have in common, and across that
      ar: au ? au.radius ?? (d.light ? d.light.radius * 0.15 : S.len(24)) : 0, al: au ? au.life ?? (many ? (d.light ? d.light.life ?? 0.6 : life ? life[1] : 1) : 0) : 0, aa: au ? Math.max(0, Math.min(1, au.alpha ?? (d.light ? d.light.intensity ?? 1 : 1))) : 0,
      at: au ? ramps.map((r) => airOf(au.colors ?? null, (mine ?? r)[Math.round(Math.max(0, Math.min(1, au.tone ?? 0.5)) * ((mine ?? r).length - 1))])) : null,
      mid: half > 1e-6 ? Math.abs(Math.sin(half)) / half : 1, wide: 0,
      lr: d.light ? d.light.radius : 0, li: d.light ? d.light.intensity ?? 1 : 0, ll: d.light ? Math.max(1 / 60, d.light.life ?? 0.6) : 1,
      glow: d.light && d.light.tone !== undefined ? ramps.map((r) => hexToLinear(r[Math.round(Math.max(0, Math.min(1, d.light.tone)) * (r.length - 1))])) : glows,
      fn: typeof d.mark === 'function' ? d.mark : null, splash: SPLASH_MARKS[d.mark] > 0 ? d.mark : null, big: Math.max(0, Math.min(2, Math.round(size[0]))), none: d.mark === 'none', colors: mine,
      sty: styleOf(q.style, { blend: d.blend === 'alpha' || d.blend === 'solid' ? 'alpha' : 'add', gain: d.gain ?? (d.blend === 'alpha' ? 1 : 1.3) }),
      asty: au ? names.map((n) => ({ blend: /** @type {'add'} */ ('add'), lit: false, gain: au.gain ?? 1, air: true, on: ON, absorb: 1, z: Z0, ramp: (au.ramp && typeof au.ramp === 'object' ? au.ramp[n] : au.ramp) ?? HELD_IN, thin: 0, parallax: null })) : null,
      then: [], lit: false, lands: d.life === 'land', dur: 0, cost: 0, ramp: names.indexOf(name) };
    defs.push(c); ids.set(name, id);
    for (const q of d.then ? (Array.isArray(d.then) ? d.then : [d.then]) : []) {
      const l = typeof q === 'string' ? { type: q } : q, at = l.at ?? 'end';
      c.then.push({ to: stage(l.type), at: typeof at === 'number' ? at : -1, on: at === 'apex' ? 1 : at === 'land' ? 2 : 0, share: l.share ?? 1 });
    }
    // how long one of these burns at most, what comes after it included, and the marks it draws at its fullest
    const pull = g + pushY * k, up = c.s1 - pushY, rise = pull > 0 && up > 0 ? (k > 0 ? Math.log(1 + (up * k) / pull) / k : up / pull) : up > 0 ? 1 : 0, own1 = c.ends === 0 ? c.l1 : c.ends === 1 ? rise : rise + 3;
    c.wide = Math.sqrt(Math.max(0, 1 - c.mid * c.mid));
    let after = c.tl < 0 ? LAST * own1 : c.tl, marks = 1 + (c.tl < 0 ? GO * (c.ends === 0 ? (c.l0 + c.l1) / 2 : own1) : c.tl) / c.te;
    for (const l of c.then) { const e = defs[l.to]; after = Math.max(after, e.dur); marks = Math.max(marks, l.share * e.cost); if (e.lit) c.lit = true; if (e.lands || l.on === 2) c.lands = true; }
    if (c.li > 0) c.lit = true;
    c.own = own1; c.dur = own1 + after; c.cost = c.n * marks;
    return id;
  };
  for (const n of Object.keys(STAGES)) stage(n);
  const seed0 = q.seed | 0, R = Float64Array.from({ length: 4096 }, (_, i) => hash2(i, 0x57a6e, seed0));

  // ---- the events: rows of the schedule, and what fire() started. Doubles: x, y, speed (vx, vy; NaN: its stage's own; or the place it flies to), when,
  // period, repeats, size, the age its first stage ends at, how long all of it lasts; ints: stage, ramp, seed, what follows instead (-1), 1 = a place
  const FS = 10, IS = 5, E_X = 0, E_Y = 1, E_VX = 2, E_VY = 3, E_AT = 4, E_P = 5, E_N = 6, E_K = 7, E_FIRST = 8, E_DUR = 9;
  const PATHS = (o.schedule ?? []).map((r) => (r.path ? pathOf(r.path) : null)), PT = new Float64Array(3), WO = new Float32Array(2), push = q.push, TO = createTouches(32);
  const rows = o.schedule ?? [], F = new Float64Array(CAP * FS), I = new Int32Array(CAP * IS), SF = new Float64Array(rows.length * FS), SI = new Int32Array(rows.length * IS);
  let made = 0, live = 0, loopT = 0, ln = 0, pn = 0;
  let [sty, fxNow] = /** @type {any[]} */ ([null, null]);
  const event = (/** @type {Float64Array} */ f, /** @type {Int32Array} */ n, /** @type {number} */ r, /** @type {string} */ type, /** @type {number} */ x, /** @type {number} */ y, /** @type {any} */ q, /** @type {number} */ s) => {
    const id = ids.get(type) ?? stage(type), d = defs[id], a = r * FS, b = r * IS, k = q.size ?? 1, ramp = q.ramp !== undefined ? names.indexOf(q.ramp) : -1;   // (-1: every stage has its own)
    if (q.ramp !== undefined && ramp < 0) throw new Error(`staged: no ramp "${q.ramp}" (have: ${names.join(', ')})`);
    n[b] = id; n[b + 1] = ramp; n[b + 2] = s & 4095; n[b + 3] = q.then !== undefined ? ids.get(q.then) ?? stage(q.then) : -1;
    f[a + E_X] = x; f[a + E_Y] = y; f[a + E_K] = k; f[a + E_VX] = f[a + E_VY] = NaN; f[a + E_AT] = q.at ?? 0; f[a + E_P] = q.every ?? 0;
    let first = d.own;
    n[b + 4] = q.to && d.ends === 0 ? 1 : 0;
    if (n[b + 4]) { f[a + E_VX] = q.to[0] + 1e-6; f[a + E_VY] = q.to[1] + 1e-6; }      // (its life may differ from one repeat to the next: run() works out the start)
    else if (q.to) {                                             // the start that has its highest point there
      const g = Math.max(1e-6, d.g * k + pushY * d.k), h = Math.max(1, y - q.to[1]), kd = d.k;
      let t = Math.sqrt((2 * h) / g), vy = -g * t, e = t;
      if (kd > 0) {
        let lo = 0, hi = t * 8 + 1;
        for (let i = 0; i < 48; i++) { t = (lo + hi) / 2; const u = Math.exp(kd * t) - 1, w = (1 - Math.exp(-kd * t)) / kd; if ((g / kd) * (u * w - (t - w)) < h) lo = t; else hi = t; }
        vy = (-g / kd) * (Math.exp(kd * t) - 1); e = (1 - Math.exp(-kd * t)) / kd;
      }
      f[a + E_VX] = (q.to[0] - x - pushX * (t - e)) / e - pushX; f[a + E_VY] = vy - pushY; first = d.ends === 1 ? t : d.own;
    } else if (q.angle !== undefined || q.speed !== undefined) {
      const w = q.angle !== undefined ? (q.angle * TAU) / 360 : d.angle, v = (q.speed ?? (d.s0 + d.s1) / 2) * k;
      f[a + E_VX] = Math.cos(w) * v; f[a + E_VY] = Math.sin(w) * v;
      const vy = f[a + E_VY] + pushY, g = d.g * k + pushY * d.k;
      if (d.ends === 1) first = vy < 0 && g > 0 ? (d.k > 0 ? Math.log(1 - (vy * d.k) / g) / d.k : -vy / g) : 0;
    }
    const next = n[b + 3] >= 0 ? defs[n[b + 3]].dur : d.dur - d.own;
    f[a + E_FIRST] = first; f[a + E_DUR] = first + Math.max(d.tl < 0 ? LAST * first : d.tl, next);
    if (q.opens !== undefined) f[a + E_AT] = q.opens - first;
  };
  rows.forEach((r, i) => {
    const from = PATHS[i];
    for (const f in r) if (!ROW.includes(f)) throw new Error(`staged: schedule[${i}] has no field "${f}" (have: ${ROW.join(' ')})`);
    if (from) from(r.at ?? 0, PT);
    event(SF, SI, i, r.type, from ? PT[0] : /** @type {number} */ (r.x), from ? PT[1] : /** @type {number} */ (r.y), r, r.seed ?? Math.floor(hash2(i, 0x3f, seed0) * 4096));
  });

  // ---- the floor: a row per column, read once from a collider: the one given, or that of the life, when the first of them comes down
  /** @type {any} */ let fl = null; const top = o.top ?? 0;
  /** @type {Int32Array | null} */ let map = null;
  let read = false;
  const readFloor = () => {
    read = true; map = null;
    if (!fl || typeof fl.surfaceY !== 'function') return;
    const w = Math.max(S.w, /** @type {any} */ (fl).pxW || 0) + 256;
    map = Int32Array.from({ length: w >> 1 }, (_, i) => Math.min(NO_GROUND, groundBelow(fl, i * 2 - 128, top)));
  };
  const standOn = (/** @type {any} */ g) => { fl = g && typeof g !== 'number' && typeof g !== 'function' ? groundOf(g) : g; read = false; };
  /** the life's, as it was given @type {any} */ let under = null;
  standOn(q.ground); if (fl !== null) readFloor();
  const floorAt = () => { if (!read) readFloor(); const x = Math.floor(Q[X]); Q[FLOOR] = typeof fl === 'number' ? fl : map ? map[Math.max(0, Math.min(map.length - 1, (x + 128) >> 1))] : typeof fl === 'function' ? fl(x) : NO_GROUND; };
  /** the age at which the particle in Q meets the floor, into END (40 s: never) */
  const landing = () => {
    apex();
    let lo = Math.min(Q[END], 20), hi = lo;
    const keep = Q[AGE];
    for (let i = 0; i < 40; i++) { hi = lo + 0.1 * (1 + i); Q[AGE] = hi; move(); floorAt(); if (Q[Y] >= Q[FLOOR]) break; lo = hi; if (i === 39) { Q[END] = 40; Q[AGE] = keep; return; } }
    for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; Q[AGE] = m; move(); floorAt(); if (Q[Y] >= Q[FLOOR]) hi = m; else lo = m; }
    Q[END] = hi; Q[AGE] = keep;
  };

  // ---- drawing: marks go to two buffers, a change of style empties them
  const PB = new Float32Array(LANDS * 4 * FX_POINT_STRIDE), LB = new Float32Array(LANDS * 4 * FX_LINE_STRIDE), M = o.mirror ?? null, MB = M ? new Float32Array(LANDS * 4 * FX_LINE_STRIDE) : null;
  const mir = M ? { y: M.y, squash: M.squash ?? Math.min(0.9, Math.max(0.05, (S.h - M.y) / Math.max(1, M.y))), gap: M.gap ?? 0.35, wobble: M.wobble ?? 2, run: M.run ?? mirrorRun(S.w, M.gap ?? 0.35, S), sty: { blend: /** @type {'add' | 'alpha'} */ (M.blend === 'alpha' ? 'alpha' : 'add'), lit: false, gain: 1, air: true, on: M.on ?? null, absorb: 1, z: M.z ?? Z0, ramp: HELD_IN, thin: 0, parallax: null }, alpha: M.alpha ?? 0.5 } : null;
  let mn = 0;
  /** the clock of its breaks (rollBreaks: how far it is, the steps it comes round in), and how often a second one is thrown anew */
  const TURN = new Float64Array([0, 1]), RATE = new Float64Array([M && M.roll !== undefined ? M.roll : mirrorRoll(null, S)]), ALONE = { v: new Float64Array(Math.max(CT, CLOOP) + 1) };
  const empty = () => { if (pn) { fxNow.points(PB, pn); pn = 0; } if (ln) { fxNow.lines(LB, ln); ln = 0; } };
  const use = (/** @type {any} */ s) => { if (s !== sty) { empty(); fxNow.style(s); sty = s; } };
  const spillMirror = () => { if (mir && mn) { empty(); fxNow.style(mir.sty); fxNow.lines(MB, mn); mn = 0; sty = mir.sty; } };
  /** Row r of the picture in the water, px l to e of it, moved and broken by the ripples: in runs, each row's of a length and a start of its own, so
   *  that several bursts side by side do not lose the same rows and turn to bars (run 0: whole rows) */
  const ripple = (/** @type {number} */ r, /** @type {number} */ l, /** @type {number} */ e, /** @type {number} */ c) => {
    if (!mir || !MB) return;
    const row = r * 113, len = mir.run > 0 ? mir.run * (0.5 + R[(row + 1409) & 4095]) : 1e9, off = mir.run > 0 ? mir.run * R[(row + 2617) & 4095] : 0;
    for (let k = Math.floor((l + off) / len), n = Math.floor((e + off) / len); k <= n; k++) {
      const turn = (Math.floor(TURN[0] + R[(row + k * 733 + 3181) & 4095]) % TURN[1]) * 57;     // (each at a moment of its own: all at once the picture would jump)
      if (R[(row + k * 389 + turn) & 4095] < mir.gap) continue;
      if (mn === LANDS * 4) { const keep = sty; spillMirror(); if (keep) use(keep); }
      const b = mn++ * FX_LINE_STRIDE, dx = Math.round((R[(r * 41 + k * 151 + turn) & 4095] * 2 - 1) * mir.wobble);
      MB[b] = Math.max(l, Math.ceil(k * len - off)) + dx + 0.5; MB[b + 1] = r + 0.5; MB[b + 2] = Math.min(e, Math.ceil((k + 1) * len - off) - 1) + dx + 0.5; MB[b + 3] = r + 0.5; MB[b + 4] = 1; MB[b + 5] = c; MB[b + 6] = mir.alpha;
    }
  };
  /** the row of the water the last dash of a ray ended on, and its px there: the next dash adds no light to the same px */
  const WET = new Int32Array([-1, 0, 0]);
  /** a line in the water: every row its picture crosses, as far as it runs there */
  const reflect = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ w, /** @type {number} */ c) => {
    if (!mir || (y0 >= mir.y && y1 >= mir.y)) return;
    const a = mir.y + (mir.y - y0) * mir.squash, b = mir.y + (mir.y - y1) * mir.squash, ra = Math.floor(a), way = b < a ? -1 : 1, over = way < 0 ? 1 : 0;
    for (let r = ra, m = Math.abs(Math.floor(b) - ra), one = m === 0; m >= 0; m--, r += way) {
      if (r < mir.y) continue;
      const u = one ? 0 : Math.max(0, Math.min(1, (r + over - a) / (b - a))), v = one ? 1 : Math.max(0, Math.min(1, (r + 1 - over - a) / (b - a))), p = Math.floor(x0 + (x1 - x0) * u), q = Math.floor(x0 + (x1 - x0) * v);
      let l = Math.min(p, q) - 1, e = Math.max(p, q) + w;
      if (r === WET[0]) { if (l >= WET[1] && l <= WET[2]) l = WET[2] + 1; else if (e >= WET[1] && e <= WET[2]) e = WET[1] - 1; }
      if (e < l) continue;
      ripple(r, l, e, c);
      if (r === WET[0]) { WET[1] = Math.min(WET[1], l); WET[2] = Math.max(WET[2], e); } else { WET[0] = r; WET[1] = l; WET[2] = e; }
    }
  };
  const AL = new Float64Array(1), AG = new Float64Array(2);      // the alpha of the next mark; the age and the life of the particle in hand
  const dot = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ s, /** @type {number} */ c) => {
    if (pn === LANDS * 4) empty();
    const b = pn++ * FX_POINT_STRIDE;
    PB[b] = x; PB[b + 1] = y; PB[b + 2] = s; PB[b + 3] = c; PB[b + 4] = AL[0]; PB[b + 5] = 0;
    if (mir && y < mir.y) ripple(Math.floor(mir.y + (mir.y - y) * mir.squash), x - 1, x + s, c);
  };
  const dash = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ w, /** @type {number} */ c) => {
    if (ln === LANDS * 4) empty();
    const b = ln++ * FX_LINE_STRIDE;
    LB[b] = x0 + 0.5; LB[b + 1] = y0 + 0.5; LB[b + 2] = x1 + 0.5; LB[b + 3] = y1 + 0.5; LB[b + 4] = w; LB[b + 5] = c; LB[b + 6] = AL[0];
    if (mir) reflect(x0, y0, x1, y1, w, c);
  };
  let aired = false;
  /** of the aura in hand: how far out the particles are, px it goes past them, how dense it is of 1 */ const LIT = new Float64Array(3);
  /** The lit air round the place in Q[X], Q[Y]: it gets thinner from the middle on and is gone some px past the particles, in flat tones whose seams are
   *  dithered away: it has no rim. Round a small burst it stays dense up to its edge */
  const air = (/** @type {any} */ D, /** @type {number} */ ramp) => {
    const reach = LIT[0], more = LIT[1], left = LIT[2];
    if (left < 0.02) return;
    use(D.asty[ramp]); aired = true;
    AIR.edge = 1 / (left * Math.min(1.3, 1 + reach / more)); AIR.tones = D.at[ramp]; AIR.levels = D.at[ramp].length; AIR.parallax = kit.plane ? kit.plane.px : 1;
    const x = Math.floor(Q[X]) | 0, y = Math.floor(Q[Y]) | 0, r = Math.round(reach + more) | 0;
    fxNow.veilStyle(AIR); fxNow.veil(x, y, r, r, D.at[ramp][0], 1);
  };

  // ---- running: one row per depth of what is burning: x, y, the parent's speed, age, size, its birth in loops; ints: stage, ramp, seed, what follows
  // instead (the first row also: 1 = its speed is a place). Everything below it is a function of these.
  const DF = 9, PATH = 7, H = new Float64Array(DEPTH * DF), J = new Int32Array(DEPTH * 5), OWN = new Float64Array(DEPTH * PATH), mk = { x: 0, y: 0, vx: 0, vy: 0, age: 0, u: 0, i: 0, seed: 0, color: 0, size: 1 };
  const stops = Math.max(0, Math.round(LAMPS.steps ?? 8));
  const LT = new Float64Array(CAP * 5), LI = new Int32Array(CAP), LC = new Array(CAP).fill(glows[0]);   // bursts that shine: x, y, radius, intensity, how far its light has faded; its row; its colour
  let nl = 0, row = 0;
  /** the time on screen, the steady wind px/s, the share of the marks an event keeps */ const NOW = new Float64Array([0, 0, 1]);
  /** draw the burst in row `d` of H and J, and what its particles turned into; shine: gather its lights instead */
  const run = (/** @type {number} */ d, /** @type {boolean} */ shine, falls = false) => {
    const h = d * DF, j0 = d * 5, D = defs[J[j0]], age = H[h + 4], k = H[h + 5], s = J[j0 + 2], ramp = D.ramp >= 0 && J[j0 + 1] < 0 ? D.ramp : Math.max(0, J[j0 + 1]), C = D.colors ?? ramps[ramp], top1 = C.length - 1;
    if (shine && D.li > 0 && age < D.ll && nl < CAP) {
      const f = 1 - age / D.ll, l = nl++ * 5;
      LT[l] = H[h]; LT[l + 1] = H[h + 1]; LT[l + 2] = D.lr; LT[l + 3] = D.li; LT[l + 4] = stops > 0 ? Math.max(1, Math.ceil(f * stops - 1e-9)) / stops : f; LI[nl - 1] = row; LC[nl - 1] = D.glow[ramp];
    }
    if ((shine && !D.lit) || (falls && !D.lands)) return;
    const n = D.n;
    if (!shine && !falls && D.aa > 0 && n > 1 && age < D.al) {             // round the middle of them, as far as the fastest have come and a little more
      const v = ((D.s0 + D.s1) / 2) * k * D.mid;
      Q[X0] = H[h]; Q[Y0] = H[h + 1]; Q[K] = D.k; Q[G] = D.g * k; Q[W] = D.wind * NOW[1]; air0(D); Q[VX] = Math.cos(D.angle) * v + (d > 0 ? H[h + 2] * D.inherit : 0); Q[VY] = Math.sin(D.angle) * v + (d > 0 ? H[h + 3] * D.inherit : 0); air1();
      Q[AGE] = age; move(); blow(d);
      LIT[0] = D.s1 * k * D.wide * (D.k > 0 ? (1 - Math.exp(-D.k * age)) / D.k : age); LIT[1] = D.ar * k; LIT[2] = D.aa * (1 - age / D.al); air(D, ramp);
    }
    for (let i = 0; i < n; i++) {
      if (NOW[2] < 1 && n > 4 && R[(s + i * 61 + 8793) & 4095] >= NOW[2]) continue;
      // its start: evenly round the circle or across the fan, never two on one ray
      const turn = n === 1 ? (R[(s + 977) & 4095] - 0.5) * D.spread * (D.spread < TAU - 1e-6 ? 1 : 0) : ((i + 0.7 * (R[(s + i * 61 + 977) & 4095] - 0.5)) / n - 0.5 + (D.spread < TAU - 1e-6 ? 0.5 / n : 0)) * D.spread, w = D.angle + turn, v = (D.s0 + (D.s1 - D.s0) * R[(s + i * 61 + 1954) & 4095]) * k;
      Q[X0] = H[h]; Q[Y0] = H[h + 1]; Q[K] = D.k; Q[G] = D.g * k; Q[W] = D.wind * NOW[1]; air0(D);
      let end = D.l0 + (D.l1 - D.l0) * R[(s + i * 61 + 2931) & 4095];
      if (d === 0 && n === 1 && H[h + 2] === H[h + 2]) {                                                     // (aimed by its row: a speed, or a place)
        if (J[j0 + 3] === 0) { Q[VX] = H[h + 2]; Q[VY] = H[h + 3]; air1(); } else { Q[AGE] = end; Q[X] = 0; blow(d); Q[X] = H[h + 2] - Q[X]; Q[Y] = H[h + 3]; aim(); }
      } else { Q[VX] = Math.cos(w) * v + (d > 0 ? H[h + 2] * D.inherit : 0); Q[VY] = Math.sin(w) * v + (d > 0 ? H[h + 3] * D.inherit : 0); air1(); }
      if (D.ends === 1) { apex(); end = Q[END]; } else if (D.ends === 2) { landing(); end = Q[END]; if (falls) lands(age, end, J[j0]); }
      const life = Math.max(1e-6, end), done = age >= end;
      if (!shine && !falls && D.aa > 0 && n === 1 && !done && !(D.al > 0 && age >= D.al)) { Q[AGE] = age; move(); blow(d); LIT[0] = 0; LIT[1] = D.ar * k; LIT[2] = D.aa * (D.al > 0 ? 1 - age / D.al : 1); air(D, ramp); }
      if (!shine && !falls && !D.none) { AG[0] = age; AG[1] = life; marks(D, d, i, s, done, C, top1); }
      const links = D.then;
      for (let q = 0; q < links.length; q++) {
        const l = links[q], sh = l.share < 1 ? R[(s + i * 61 + (5 + q) * 977) & 4095] : 0;
        if (sh >= l.share && l.share < 1) continue;
        if (l.on === 1) apex(); else if (l.on === 2) { landing(); if (falls && D.ends !== 2) lands(age, Q[END], J[j0]); } else Q[END] = l.at >= 0 ? l.at * end : end;
        const at = Q[END], next = d === 0 && J[j0 + 4] >= 0 ? J[j0 + 4] : l.to, e = defs[next];
        if (age < at || age - at >= e.dur || at > end + 1e-9 || d + 1 >= DEPTH || (shine && !e.lit) || (falls && !e.lands)) continue;
        // (what it turns into is drawn with the same slots: its own path, Q[0 .. PATH), is wanted again by the next link)
        const more = q + 1 < links.length, own = d * PATH;
        if (more) for (let a = 0; a < PATH; a++) OWN[own + a] = Q[a];
        Q[AGE] = at; move(); blow(d);
        const H1 = h + DF, J1 = j0 + 5;
        H[H1] = Q[X]; H[H1 + 1] = Q[Y]; H[H1 + 2] = Q[UX] - pushX * (D.k > 0 ? Math.exp(-D.k * at) : 1); H[H1 + 3] = Q[UY] - pushY; H[H1 + 4] = age - at; H[H1 + 5] = k; H[H1 + 6] = H[h + 6] + at;
        J[J1] = next; J[J1 + 1] = J[j0 + 1]; J[J1 + 2] = (s * 31 + i * 7 + q * 3 + 17) & 4095; J[J1 + 3] = 0; J[J1 + 4] = -1;
        run(d + 1, shine, falls);
        if (more) for (let a = 0; a < PATH; a++) Q[a] = OWN[own + a];
      }
    }
  };
  /** the particle in Q (of stage id) meets the ground at `at` s of its life: does it in this tick? */
  const lands = (/** @type {number} */ age, /** @type {number} */ at, /** @type {number} */ id) => {
    if (age < at || age - at >= STEP - 1e-9 || at >= 40) return;
    const keep = Q[AGE], D = defs[id];
    Q[AGE] = at; move();
    TO.add(Math.floor(Q[X]), Math.floor(Q[Y]), Math.hypot(Q[UX], Q[UY]), Math.max(1, Math.round(D.z1)), id); Q[AGE] = keep;
  };
  /** a steady push: air that goes at it for good, and carries what flies in it from its start. First what the air does to the particle in Q, of stage D … */
  const air0 = (/** @type {any} */ D) => { if (D.k > 0) { Q[W] += pushX; Q[G] += pushY * D.k; } };
  /** … then its start (not when aim() works that out) */
  const air1 = () => { Q[VX] += pushX; Q[VY] += pushY; };
  /** px the push moves it by, there */
  const shove = () => { if (push === null) return; push.at(Math.floor(Q[X]) | 0, Math.floor(Q[Y]) | 0, WO); Q[X] += WO[0]; Q[Y] += WO[1]; };
  /** the gusts since its birth moved the particle in Q too (loops: the wind's own closed form): at row d, at the age in Q[AGE] */
  const blow = (/** @type {number} */ d) => {
    const w = defs[J[d * 5]].wind;
    if (!GUST || w <= 0 || loopT <= 0) return;
    const born = H[d * DF + 6];
    Q[T0] = (born + Q[AGE]) / loopT; gustAt(); Q[X] += w * Q[T0];
    Q[T0] = born / loopT; gustAt(); Q[X] -= w * Q[T0];
  };
  /** particle i now, and the dashes it has left */
  const marks = (/** @type {any} */ D, /** @type {number} */ d, /** @type {number} */ i, /** @type {number} */ s, /** @type {boolean} */ done, /** @type {any} */ C, /** @type {number} */ top1) => {
    const age = AG[0], life = AG[1];
    if (D.splash) {
      if (done) return;
      use(D.sty);
      const n = SPLASH_MARKS[D.splash];
      drawSplash(fxNow, D.splash, Math.floor(Q[X0]) | 0, (Math.floor(Q[Y0] + 1e-6) | 0) - 1, Math.min(n - 1, Math.floor((age / life) * n)), D.big, D.splash === 'froth' ? s : s % 3, 0, C[Math.max(0, top1 - 1)], C[top1], -1);
      return;
    }
    if (D.tl !== 0) {
      // marks stand where the particle was at whole multiples of `every` after its birth: they do not crawl along with it
      // (with `jitter` each particle counts from a moment of its own before its birth: its first dash is cut at the start)
      const own = D.tl < 0, last = Math.min(age, life), late = D.tj > 0 ? R[(s + i * 61 + 6862) & 4095] * D.tj * D.te : 0, n1 = Math.floor((last + late) / D.te + 1e-9);
      let px = 1e9, py = 1e9;
      WET[0] = -1;
      for (let n = own ? 0 : Math.max(0, Math.ceil((age - D.tl + late) / D.te)); n <= n1; n++) {
        const b = Math.max(0, n * D.te - late), stay = own ? Math.max(LAST * life, life * (GO + (GONE - GO) * R[(s + i * 61 + n * 1231 + 4397) & 4095]) - b) : D.tl, old = (age - b) / stay, e = Math.min(last, n * D.te - late + D.te * D.td), u = b / life, sink = D.tf * (age - b);
        if (old >= 1 || b >= last - 1e-9 || (late > 0 && e <= b)) continue;              // (worn out, or the particle itself stands there)
        Q[AGE] = b; move(); blow(d); shove();
        const x0 = Math.floor(Q[X]) | 0, y0 = Math.floor(Q[Y] + sink) | 0;
        if (x0 === px && y0 === py) continue;                    // (slowed down: two marks on one px would add up)
        px = x0; py = y0;
        const c = C[Math.max(0, Math.min(top1, Math.round((D.t0 + (D.t1 - D.t0) * u) * (D.tn + (D.to - D.tn) * old) * top1)))];
        AL[0] = D.a0; use(D.sty);
        if (D.td > 0) { Q[AGE] = e; move(); blow(d); shove(); dash(x0, y0, Math.floor(Q[X]) | 0, Math.floor(Q[Y] + sink) | 0, D.tw, c); } else dot(x0, y0, D.tw, c);
      }
    }
    if (done) return;
    const u = age / life;
    if (D.blink > 0 && u > 0.6 && R[(s + (i + Math.floor(age * 20) * 5) * 61 + 3908) & 4095] < D.blink) return;
    Q[AGE] = age; move(); blow(d); shove();
    const x = Math.floor(Q[X]) | 0, y = Math.floor(Q[Y]) | 0, c = C[Math.max(0, Math.min(top1, Math.round((D.t0 + (D.t1 - D.t0) * u) * top1)))];
    AL[0] = D.a0 + (D.a1 - D.a0) * u; use(D.sty);
    if (D.fn) { empty(); mk.x = x; mk.y = y; mk.vx = Q[UX]; mk.vy = Q[UY]; mk.age = age; mk.u = u; mk.i = i; mk.seed = s; mk.color = c; D.fn(fxNow, mk); return; }
    dot(x, y, Math.max(1, Math.round(D.z0 + (D.z1 - D.z0) * u)), c);
  };
  /** run every event that burns at NOW[0]; past `limit` marks the ones that come later here lose some */
  const each = (/** @type {boolean} */ shine, falls = false) => {
    const t = NOW[0], T = loopT;
    let cost = 0;
    live = 0;
    for (let r = 0; r < rows.length + (T > 0 ? 0 : made); r++) {
      const sch = r < rows.length, f = sch ? SF : F, n = sch ? SI : I, q = sch ? r : rows.length + made - 1 - r;     // (what was fired last first)
      const a = q * FS, b = q * IS, every = f[a + E_P], N = T > 0 ? Math.max(1, every > 0 ? Math.round(T / every) : 1) : 0, P = T > 0 ? T / N : every, dt = t - f[a + E_AT], D = defs[n[b]];
      for (let c = P > 0 ? Math.floor(dt / P) : 0; ; c--) {
        if (T <= 0 && c < 0) break;
        const wait = P > 0 && sch && rows[r].jitter ? /** @type {number} */ (rows[r].jitter) * P * 0.8 * R[(n[b + 2] + (N ? ((c % N) + N) % N : c) * 37) & 4095] : 0, age = dt - c * P - wait;
        if (age >= f[a + E_DUR] || c < -64) break;
        if (age >= 0) {
          live++;
          cost += D.cost + (n[b + 3] >= 0 ? defs[n[b + 3]].cost : 0);
          NOW[2] = cost > limit ? Math.max(0.15, limit / cost) : 1;
          H[0] = f[a]; H[1] = f[a + 1]; H[2] = f[a + 2]; H[3] = f[a + 3]; H[4] = age; H[5] = mk.size = f[a + E_K]; H[6] = t - age;
          const from = sch ? PATHS[r] : null;
          if (from !== null) { const u = t - age; from(T > 0 ? u - Math.floor(u / T) * T : u, PT); H[0] = PT[0]; H[1] = PT[1]; }      // (where it was at its second)
          J[0] = n[b]; J[1] = n[b + 1]; J[2] = (n[b + 2] + (N ? ((c % N) + N) % N : Math.max(0, c)) * 131) & 4095; J[3] = n[b + 4]; J[4] = n[b + 3];
          row = r;
          run(0, shine, falls);
        }
        if (!(P > 0)) break;
      }
    }
  };
  const limit = o.limit ?? 8000, most = LAMPS.most ?? 3, gain = LAMPS.gain ?? 1, sp = LAMPS.spill ?? null;
  const L = Array.from({ length: most }, () => ({ x: 0, y: 0, color: glows[0], radius: 0, intensity: 0, kind: 'spark', gi: 0 })), order = new Int32Array(CAP);
  const areas = sp ? Array.from({ length: sp.slots ?? 3 }, () => ({ x: 0, y: sp.y, w: sp.w ?? S.len(300), h: sp.h ?? S.len(140), color: glows[0], gain: (sp.gain ?? 2.3) * gain, shape: /** @type {'pool'} */ ('pool'), falloff: sp.falloff ?? 0.15, onMaterial: sp.onMaterial ?? 1, level: 0 })) : undefined;
  const flash = new Float32Array(4), stat = new Float32Array(2);
  const clock = (/** @type {number} */ t, /** @type {number} */ T) => { loopT = T; NOW[0] = T > 0 ? t - Math.floor(t / T) * T : t; };
  const draw = (/** @type {any} */ fx) => { fxNow = fx; sty = null; mn = 0; aired = false; each(false); spillMirror(); empty(); if (aired) fx.veilStyle(AIR_OFF); };

  /** the open wind and, in a loop, px its gusts have carried @type {any} */ let wind = null, gusts = /** @type {Float64Array | null} */ (null);
  /** the wind the stages with `wind` take: the steady part, and in a loop what the gusts carry @param {any} open @param {number} T */
  const inWind = (open, T) => {
    NOW[1] = open ? open.baseX || 0 : 0; wind = open;
    if (T > 0 && open && open.drift && defs.some((d) => d.wind > 0)) { const n = Math.round(T * 60), g = new Float64Array(n + 1); for (let k = 0; k <= n; k++) g[k] = open.drift(S.w >> 1, k === n ? 0 : (k / n) * T); gusts = g; } else gusts = null;
    GUST = null;
  };
  // what comes down in a tick is worked out when it is asked for: finding the ground is most of the work
  let counted = true;
  const fell = () => { if (!counted) { counted = true; GUST = gusts; each(false, true); } };

  /** @type {any} */
  const kit = {
    get touches() { fell(); return TO.touches; }, get touchedBy() { fell(); return TO.touchedBy; }, get touched() { fell(); return TO.touched; },
    /** the number touchedBy gives a stage @param {string} name */
    kindOf: (name) => ids.get(name) ?? -1,
    kind: 'staged', bounds: new Float32Array([-Infinity, -Infinity, Infinity, Infinity]), count: rows.length, reactive: false, stat, always: !!areas, areas, flash, casts: most > 0,
    get live() { return live; },
    has: (/** @type {string} */ n) => ids.has(n),
    /** Start `type` at (x, y) now (a game or a film; a loop takes a schedule). @param {string} type @param {number} x @param {number} y @param {StageOpts} [q] */
    fire(type, x, y, q = {}) {
      if (loopT > 0) throw new Error('staged: fire() cannot close in a loop: give the events as schedule: [{ at, type, x, y }]');
      for (const f in q) if (!FIRE.includes(f)) throw new Error(`staged: fire("${type}"): no option "${f}" (have: ${FIRE.join(' ')})`);
      const r = made < CAP ? made++ : ((F.copyWithin(0, FS), I.copyWithin(0, IS)), CAP - 1);
      event(F, I, r, type, x, y, q, q.seed ?? Math.floor(R[(kit.fired * 37 + 11) & 4095] * 4096)); F[r * FS + E_AT] = NOW[0]; F[r * FS + E_P] = 0; kit.fired++;
    },
    /** events fired so far */ fired: 0,
    /** Put out everything that was fired. */
    clear() { made = 0; },
    /** Read the floor from the collider again (a wall fell, a gate closed). */
    refresh() { read = false; },
    /** @param {LiveCtx} ctx */
    attach(ctx) {
      const T = ctx.v[CLOOP], w = /** @type {any} */ (ctx.wind), open = w ? w.open ?? w : null;
      if (q.ground === null) { under = ctx.collider ?? null; standOn(under); }
      clock(ctx.v[CT], T); inWind(open, T);
    },
    /** out of view nothing comes down */
    sleep() { TO.clear(); counted = true; },
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      const w = /** @type {any} */ (ctx.wind), open = w ? w.open ?? w : null;
      if (ctx.v[CLOOP] !== loopT || open !== wind || (q.ground === null && (ctx.collider ?? null) !== under)) kit.attach(ctx);
      if (open) NOW[1] = open.baseX || 0;
      clock(ctx.v[CT], ctx.v[CLOOP]);
      GUST = gusts; TO.clear(); counted = !defs.some((d) => d.lands);
      if (M) { if (M.roll === undefined) RATE[0] = mirrorRoll(ctx.wind, S); rollBreaks(TURN, dt, ctx, RATE[0]); }
      // what fire() started and is over makes room
      if (loopT <= 0) for (let r = 0; r < made;) { if (NOW[0] - F[r * FS + E_AT] >= F[r * FS + E_DUR]) { made--; F.copyWithin(r * FS, (r + 1) * FS, (made + 1) * FS); I.copyWithin(r * IS, (r + 1) * IS, (made + 1) * IS); } else r++; }
      nl = 0; each(true);
      let sum = 0; flash.fill(0);
      if (areas) for (const a of areas) a.level = 0;
      for (let i = 0; i < nl; i++) {
        const l = i * 5, v = LT[l + 3] * LT[l + 4] * gain, g = LC[i];
        flash[0] += g[0] * v; flash[1] += g[1] * v; flash[2] += g[2] * v; sum += v; order[i] = i;
        // a burst keeps one pool for as long as it shines: its row says which
        if (areas) { const a = areas[LI[i] % areas.length]; if (LT[l + 4] > a.level) { a.x = Math.round(LT[l]); a.color = g; a.level = LT[l + 4]; } }
      }
      flash[3] = Math.min(8, Math.max(0, Math.ceil(sum * 8 - 1e-9))) / 8;
      stat[0] = live;
    },
    /** @param {any} fx @param {LiveCtx} ctx */
    drawFx(fx, ctx) {
      if (fx.skipAir) return;
      GUST = gusts; clock(ctx.v[CT], ctx.v[CLOOP]);
      draw(fx); if (sty) fx.style(FX_OFF); sty = null;
    },
    /** @param {any} r @returns {number} lights submitted */
    lights(r) {
      if (kit.plane && kit.plane.behind) return 0;
      const want = Math.min(most, nl), n = Math.min(want, typeof r.lightsFree === 'number' ? Math.max(0, r.lightsFree) : most);
      if (n < want && !saidDark) {
        saidDark = true;
        if (typeof console !== 'undefined') console.warn('[staged] a flash lights nothing: all lamps of this frame are taken (env.lights.budget, 16 at most). Let steady lamps share one, or put those of a far layer into env.lamps');
      }
      for (let s = 0; s < n; s++) {
        let b = s;
        for (let i = s + 1; i < nl; i++) { const p = order[i] * 5, q = order[b] * 5; if (LT[p + 3] * LT[p + 4] > LT[q + 3] * LT[q + 4]) b = i; }
        const i = order[b]; order[b] = order[s]; order[s] = i;
        const l = L[s], q = i * 5;
        l.x = Math.round(LT[q]); l.y = Math.round(LT[q + 1]); l.radius = LT[q + 2]; l.intensity = LT[q + 3] * LT[q + 4] * gain; l.color = LC[i];
        r.addLight(l);
      }
      return n;
    },
    /** What burns at second t of a loop of T s (0: a film from 0), without a manager. @param {any} fx @param {number} t @param {number} [T] */
    drawAt(fx, t, T = 0) {
      GUST = gusts; clock(t, T);
      if (M) { ALONE.v[CT] = t; ALONE.v[CLOOP] = T; TURN[0] = 0; rollBreaks(TURN, t, ALONE, RATE[0]); }
      draw(fx); if (sty) fx.style(FX_OFF); sty = null;
    },
    reset() { made = 0; nl = 0; kit.fired = 0; NOW[0] = 0; TURN[0] = 0; stat[0] = stat[1] = 0; flash.fill(0); TO.clear(); counted = true; },
  };
  return onPlane(kit, q.plane, 0, 0);
}


