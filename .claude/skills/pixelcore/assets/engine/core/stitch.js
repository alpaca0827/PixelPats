// @ts-check
// core/stitch — makes SIMULATED things loop without a seam: matter, particles, ropes, smoke.
//
// A closed-form effect (core/period.js) repeats by itself. A simulation does not: after T seconds it is in another
// state, and the loop jumps. The stitch closes it in two ways. It gives a tick of the loop the same random numbers every
// time round, so whatever forgets its past within `warm` (particles, smoke, a stream) comes back exactly. And for the
// rest (the surface of a pool, a rope in the wind) it runs the simulation once at load, a little past the end of the
// loop, and keeps that extra piece, the TAIL: a new round shows the tail first and hands over to the start cell by cell,
// particle by particle, during `blend` seconds. The frame at T is the frame at 0 to the byte, and the frame before it
// leads straight into it. Nothing is faded: a cell or a particle is wholly from one side, so no colour appears that is
// not in the art, and light and shadow are computed on the finished picture.
//
//   const wind = createWind({ x: 12, gust: 20, loop: T });
//   const stitch = createStitch({ T, blend: 0.5, warm: 2 });
//   stitch.add(wind);                                                    // what the kits read comes first (Fields too)
//   stitch.add(matter);                                                  // a kit's own tick, its sources and drains in it
//   stitch.add(ps, () => ps.update(1 / 60, matter, wind.sample));        // your own tick of a kit
//   stitch.bake();                                                       // once, at load
//   // the scene:  update() { stitch.step(); }    time(t) { stitch.seek(t); }    render: draw as always
//
// OPTIONS   T       loop length, seconds: a whole number of 1/60 s ticks
//           blend   0.5 s: how long the hand-over takes. Particles hide it completely when it is their longest life
//           warm    2 s: simulated before the loop starts, so that a flow is already running at t = 0. Raised by itself
//                   to the longest life of a particle (15 s at most), and by whole rounds while a round ends with more or
//                   less than it began with (a source that pulses once a loop, a basin that fills), up to 60 s
//           every   1 s: how often a full state is kept; seek(t) replays at most this much
//           cell    2 px, turn 0 (0..63): the ordered pattern grids hand over in (stitchPick), and its start. Each
//                   further kit gets its turn + 23, so that two kits do not change hands in step
//
// add(kit, tick?)   in the order they depend on each other. tick(u, kit, ctx) makes tick u of the loop (0 .. 60 T - 1; its
//                   time is u / 60) and may use only u, the kits of this stitch and closed-form values: no clock and
//                   no random generator of its own (hash2(u, i, seed) is fine). Without it: a LiveKit gets
//                   kit.update(1/60, ctx), anything else kit.step(1/60) or kit.update(1/60).
//                   A looping wind or a Field has no state: added, its clock is set to the loop before every tick.
// bake()            runs warm + T + blend seconds of ticks, then replays the start: it throws when that gives other
//                   bytes (a tick that is not repeatable), and warns in the console when the hand-over will show. When
//                   it had to warm up for longer it says so once, with the number to set: that saves the extra rounds.
// step()            the next tick, wrapping at T. seek(t) goes to any time; the picture is the same either way. Nothing
//                   else may update the kits. `stitch.tick` is the tick on screen.
// report()          { ok, share, grow, warm, warnings, bytes, kits }. share: the part of what is drawn that visibly
//                   changes at the hand-over; warned about over 0.2. grow: how much more there is of the thing that grows
//                   most (matter: per material) at the end of the loop than at its start; warned about over 0.05 when it
//                   is more than chance. warm: the seconds that really ran before the loop.
//
// WHEN IT WORKS     Steady flows: waterfalls, lava, fire, smoke, rain, fountains, and swinging things under a looping
//                   wind. WHEN IT SHOWS   Things that pile up or run out (a growing heap, a rising pool: give the
//                   source a drain), a single thing the eye follows (one falling log: make it closed-form, or let it
//                   start and end inside the loop), a big front that moves as one.
// LIMITS            Gameplay asks the live state (solidAt), also while a tail is on screen. A kit in the stitch may
//                   stay in createLife({ loop }) for drawing: life then does not step it. After life.reset() call seek.
//
// FOR KIT AUTHORS   A kit works here when it has: stateBytes, save(u8), load(u8): the full state, so that the same
// ticks from a loaded state give the same bytes. drawBytes, saveDrawn(u8): only what drawing needs. blendDrawn(tail,
// level, at): draw the live state where the threshold is below level and the saved tail elsewhere, until the next tick
// or load; level 0 is the tail alone, level 1 the live state alone (the tail is then not read). `at` = { tick, ticks,
// cell, turn }: ticks since the loop began, length of the hand-over, the pattern. None of these may allocate. add()
// sets `stitched` = true on the kit. Optional: reseed(u), called before each tick: draw this tick's random numbers from
// u and the kit's own seed. The same tick then draws the same numbers in every loop, so whatever has forgotten its past
// after `warm` repeats exactly and there is nothing left to hide. `settle`: seconds until it has; warm is raised to it.
// `quiet`: true while ticks run that nobody sees (skip painting and uploads; blendDrawn follows). diffDrawn(a, b, out,
// at), at load only, for report(): add to out[0] the things drawn, to out[1] those that visibly change from a to b, to
// out[2] how many more b has; with `drawnKinds` (names) also each kind's number in a and in b, from out[3] on.

import { STEP } from './loop.js';
import { CT, CDT, CVW, CVH, CLOOP, CSIZE, createDisturbers, createWind } from '../live/core.js';
import { frameScale } from './scale.js';
import { takes } from './options.js';
import { spreadThreshold } from '../gfx/passes/lut.js';

/**
 * @typedef {{ tick: number, ticks: number, cell: number, turn: number }} StitchAt
 * @typedef {{ stateBytes: number, save: (u8: Uint8Array) => void, load: (u8: Uint8Array) => void, drawBytes: number,
 *   saveDrawn: (u8: Uint8Array) => void, blendDrawn: (tail: Uint8Array, level: number, at?: StitchAt) => void,
 *   diffDrawn?: (a: Uint8Array, b: Uint8Array, out: Float64Array, at: StitchAt) => void, drawnKinds?: ArrayLike<string>,
 *   reseed?: (u: number) => void, settle?: number, quiet?: boolean, stitched?: boolean }} StitchKit
 * @typedef {{ name: string, share: number | null, grow: number | null, what: string, bytes: number }} StitchRow
 *   null: not judged; what: the kind that grows most, '' when the kit draws one kind of thing
 * @typedef {{ ok: boolean, share: number, grow: number, warm: number, warnings: string[], bytes: number, kits: StitchRow[] }} StitchReport
 * @typedef {{ rel: number, by: number, from: number, to: number, what: string, bad: boolean }} Growth   of one kit over a
 *   round: rel as a share, by in things, from .. to their numbers, bad: more than chance and more than GROW_MAX
 */

/** The ordered threshold of a px, 0..1: a cell is live once it is under the level (the pattern of setEnvironmentSpread). */
export const stitchPick = spreadThreshold;

const NEEDS = ['stateBytes', 'save', 'load', 'drawBytes', 'saveDrawn', 'blendDrawn'];
/** report(): what may change at the hand-over; how much more of a thing the end of the loop may hold than its start, and
 *  from how many things on that is growth and not chance: grains of a grid, and whole things (puffs, members) */
const SHARE_MAX = 0.2, GROW_MAX = 0.05, GROW_MIN = 8, GROW_MIN_THINGS = 4;
/** seconds: warm is raised to what the kits need to settle, but not past this; and by whole rounds, but not past that */
const SETTLE_MAX = 15, WARM_MAX = 60;
/** what settles grows by less in every round, a heap by the same: under SHRINKS of the round before, one more is worth it;
 *  over SAME it never ends */
const SHRINKS = 0.9, SAME = 0.98;
const pct = (/** @type {number} */ v) => `${Math.round(Math.abs(v) * 100)} %`;

const STITCH_OPTIONS = takes('createStitch', 'T blend warm every cell turn');

/**
 * A stitch for a loop of T seconds: add() the simulated kits, bake() once at load, then step() or seek(t).
 * @param {{ T: number, blend?: number, warm?: number, every?: number, cell?: number, turn?: number }} o seconds; cell in px
 */
export function createStitch(o) {
  STITCH_OPTIONS(o);
  const T = o.T, blend = o.blend ?? 0.5, warm = o.warm ?? 2, N = Math.round(T * 60);
  if (!(N >= 2) || Math.abs(T * 60 - N) > 1e-6) throw new Error(`createStitch: T must be a whole number of 1/60 s ticks (got ${T} s; ${Math.max(2, N || 0)} ticks are ${Math.max(2, N || 0) / 60} s)`);
  const D = Math.round(blend * 60), W = Math.round(warm * 60), E = Math.max(1, Math.round((o.every ?? 1) * 60));
  if (!(D >= 1 && D <= N)) throw new Error(`createStitch: blend must be between one tick and T (got ${blend} s with T = ${T} s)`);
  if (!(W >= 0)) throw new Error(`createStitch: warm must be 0 s or more (got ${warm})`);

  // what a kit's update(dt, ctx) gets: a game's context (it simulates), in still air until a wind is added; a Field
  // gets the loop's (it is closed-form)
  const v = new Float64Array(CSIZE), size = frameScale();
  v[CDT] = STEP; v[CVW] = size.w; v[CVH] = size.h;
  const lv = v.slice();
  lv[CLOOP] = T;
  const ctx = /** @type {any} */ ({ v, wind: createWind({ x: 0, y: 0, gust: 0, loop: T }), dist: createDisturbers(1), events: null, particles: null, collider: null, emit: {} });
  const loopCtx = { ...ctx, v: lv };

  /** everything that has a tick, in order; kit = null: a clock without a state
   *  @type {{ kit: any, tick: (u: number, kit: any, ctx?: any) => any }[]} */
  const parts = [];
  /** @type {{ kit: any, name: string, quiet: boolean, reseed: boolean, at: StitchAt, marks: Uint8Array[], roll: Uint8Array, tail: Uint8Array[] }[]} */
  const kits = [];
  /** level of the hand-over at each of its ticks. Kept as objects (the leading null does it): a number read out of an
   *  array of plain doubles would be a new heap number at every call @type {any[]} */
  const levels = [null];
  for (let u = 0; u <= D; u++) levels.push(u / D);
  let cur = -1, roll = -1;                    // the tick shown (-1: not baked), and the one the rolling state is of
  /** @type {StitchReport | null} */ let rep = null;

  /** one tick of everything: it makes tick u of the loop out of the one before */
  function run(/** @type {number} */ u) {
    v[CT] = lv[CT] = u / 60;
    for (let i = 0; i < kits.length; i++) if (kits[i].reseed) kits[i].kit.reseed(u);
    for (let i = 0; i < parts.length; i++) parts[i].tick(u, parts[i].kit, ctx);
  }
  /** the clocks alone, at tick u (a state was loaded, no tick ran) */
  function setClocks(/** @type {number} */ u) {
    v[CT] = lv[CT] = u / 60;
    for (let i = 0; i < parts.length; i++) if (parts[i].kit === null) parts[i].tick(u, null);
  }
  function hush(/** @type {boolean} */ on) { for (let i = 0; i < kits.length; i++) if (kits[i].quiet) kits[i].kit.quiet = on; }
  /** the picture of tick u; from the end of the hand-over on that is the live state */
  function show(/** @type {number} */ u) {
    const d = u < D ? u : D;
    for (let i = 0; i < kits.length; i++) {
      const k = kits[i];
      k.at.tick = d;
      k.kit.blendDrawn(k.tail[d < D ? d : D - 1], levels[d + 1], k.at);
    }
  }
  const ready = () => { if (cur < 0) throw new Error('createStitch: bake() comes before step(), seek() and report()'); };

  /** what one kit holds more (or less) of at the end of a round than at its start, from the sums of diffDrawn over the ticks
   *  of the hand-over @param {any} k @param {Float64Array} s @returns {Growth} */
  function growth(k, s) {
    /** @type {Growth} */ let g = { rel: 0, by: 0, from: 0, to: 0, what: '', bad: false };
    if (typeof k.kit.diffDrawn !== 'function') return g;
    const kinds = k.kit.drawnKinds || null;
    for (let i = 0; i < (kinds ? kinds.length : 1); i++) {
      const a = (kinds ? s[3 + i * 2] : s[0] - s[2] / 2) / D, b = (kinds ? s[4 + i * 2] : s[0] + s[2] / 2) / D, root = Math.sqrt(Math.max(a, b));
      // (a few bits of gravel or a puff come and go by chance: what differs by less than that does not count)
      const real = Math.abs(b - a) >= (kinds ? Math.max(GROW_MIN, 2 * root) : Math.max(GROW_MIN_THINGS, root));
      const rel = kinds ? (b - a) / Math.max(a, b, 1) : s[2] / Math.max(1, s[0]);
      if ((real || !kinds) && Math.abs(rel) > Math.abs(g.rel)) g = { rel, by: b - a, from: Math.round(a), to: Math.round(b), what: kinds ? kinds[i] : '', bad: real && Math.abs(rel) > GROW_MAX };
    }
    return g;
  }
  /** what the hand-over will look like. hint: per kit, what to do about its growth
   *  @param {Float64Array[]} sums @param {Growth[]} gaps @param {string[]} hints @param {number} ran ticks before the loop */
  function judge(sums, gaps, hints, ran) {
    /** @type {StitchReport} */ const r = { ok: true, share: 0, grow: 0, warm: ran / 60, warnings: [], bytes: 0, kits: [] };
    kits.forEach((k, i) => {
      const s = sums[i], g = gaps[i], bytes = k.marks.length * k.roll.length + k.roll.length + k.tail.length * k.tail[0].length;
      r.bytes += bytes;
      if (typeof k.kit.diffDrawn !== 'function') { r.kits.push({ name: k.name, share: null, grow: null, what: '', bytes }); return; }
      const share = s[1] / Math.max(1, s[0]);
      r.kits.push({ name: k.name, share, grow: g.rel, what: g.what, bytes });
      r.share = Math.max(r.share, share);
      if (Math.abs(g.rel) > Math.abs(r.grow)) r.grow = g.rel;
      if (g.bad) r.warnings.push(`${k.name}: ${g.what ? `${g.what} goes from ${g.from} at the start of the loop to ${g.to} at its end` : `${pct(g.rel)} ${g.rel > 0 ? 'more' : 'less'} at the end of the loop than at its start`}, so it jumps back every time. ${hints[i]}`);
      else if (share > SHARE_MAX) r.warnings.push(`${k.name}: ${pct(share)} of what it draws changes during the hand-over, which will show. Raise \`blend\` (${blend} s; for particles: their longest life), or make the flow steadier`);
    });
    r.ok = r.warnings.length === 0;
    return r;
  }

  const stitch = {
    /** the loop length (s) and the tick shown now, 0 .. 60 T - 1 (-1 before bake) */
    T, get tick() { return cur; },

    /**
     * Put a simulated kit into the loop, or a clock it reads (a looping wind, a Field). Returns it.
     * @template K
     * @param {K} kit @param {(u: number, kit: K, ctx: any) => any} [tick] makes tick u (see the header)
     * @returns {K}
     */
    add(kit, tick) {
      const k = /** @type {any} */ (kit);
      if (cur >= 0) throw new Error('createStitch: add() everything before bake()');
      if (typeof k.save !== 'function') {
        /** @type {(u: number) => any} */ let set;
        if (typeof k.sample === 'function' && 'loopT' in k) {
          if (!(Math.abs(k.loopT - T) < 1e-9)) throw new Error(`createStitch: this wind does not repeat every ${T} s; use createWind({ loop: ${T} })`);
          ctx.wind = loopCtx.wind = k;
          set = (u) => { k.time = u / 60; };
        } else if (typeof k.at === 'function' && typeof k.update === 'function') set = () => k.update(STEP, loopCtx);
        else throw new Error('createStitch: add() takes a kit with save, load, saveDrawn and blendDrawn, a looping wind or a Field');
        parts.push({ kit: null, tick: tick ? (u) => tick(u, kit, loopCtx) : set });
        return kit;
      }
      const missing = NEEDS.filter((n) => k[n] === undefined);
      if (missing.length) throw new Error(`createStitch: this kit has no ${missing.join(', ')}`);
      const run1 = tick ?? (k.bounds ? () => k.update(STEP, ctx) : typeof k.step === 'function' ? () => k.step(STEP) : () => k.update(STEP));
      parts.push({ kit: k, tick: run1 });
      const i = kits.length;
      kits.push({ kit: k, name: typeof k.kind === 'string' ? k.kind : typeof k.name === 'string' ? k.name : `kit ${i + 1}`, quiet: 'quiet' in k, reseed: typeof k.reseed === 'function',
        at: { tick: 0, ticks: D, cell: o.cell ?? 2, turn: ((o.turn ?? 0) + i * 23) & 63 }, marks: [], roll: new Uint8Array(0), tail: [] });
      k.stitched = true; if ('loopTicks' in k) k.loopTicks = N;
      return kit;
    },

    /** Simulate the loop once and keep what it takes to close it. Call it at load, after the kits are filled. */
    bake() {
      if (cur >= 0) throw new Error('createStitch: already baked');
      if (!kits.length) throw new Error('createStitch: add() a kit before bake()');
      const probe = Math.min(N - 1, Math.max(D, 60));        // the replay below runs this far
      const settled = () => kits.reduce((w, k) => Math.max(w, Math.ceil(Math.min(k.kit.settle || 0, SETTLE_MAX) * 60)), W);
      const checks = kits.map((k) => {
        const s = k.kit.stateBytes;
        k.roll = new Uint8Array(s);
        return { state: new Uint8Array(s), ahead: new Uint8Array(s), drawn: new Uint8Array(k.kit.drawBytes) };
      });
      /** room for the kept states and the tail of a round */
      const room = () => kits.forEach((k) => {
        k.marks = []; k.tail = [];
        for (let c = 0; c < N; c += E) k.marks.push(new Uint8Array(k.roll.length));
        for (let j = 0; j < D; j++) k.tail.push(new Uint8Array(k.kit.drawBytes));
      });
      /** the round just kept, closed: on past its end for the tail, then once more from its start. The same ticks have to
       *  give the same bytes, and its first ticks against the tail are the hand-over: their sums of diffDrawn, per kit */
      const close = () => {
        const sums = kits.map((k) => new Float64Array(3 + (k.kit.drawnKinds ? k.kit.drawnKinds.length * 2 : 0)));
        for (let u = 0; u < D; u++) {
          if (u > 0) run(u);
          kits.forEach((k) => k.kit.saveDrawn(k.tail[u]));
        }
        kits.forEach((k) => k.kit.load(k.marks[0]));
        setClocks(0);
        for (let u = 0; u <= probe; u++) {
          if (u > 0) run(u);
          if (u < D) {
            kits.forEach((k, i) => {
              if (typeof k.kit.diffDrawn !== 'function') return;
              k.at.tick = u;
              k.kit.saveDrawn(checks[i].drawn);
              k.kit.diffDrawn(checks[i].drawn, k.tail[u], sums[i], k.at);
            });
          }
        }
        kits.forEach((k, i) => {
          const was = checks[i].state, now = k.roll;
          k.kit.save(now);
          for (let b = 0; b < was.length; b++) {
            if (was[b] !== now[b]) throw new Error(`createStitch: ${k.name} did not repeat: the same ${probe} ticks from the same state gave other bytes. Its tick may use only u, the kits of this stitch and closed-form values (createWind({ loop: ${T} }), hash2), and save() must hold the whole state`);
          }
        });
        return sums;
      };
      hush(true);
      room();
      // the loop has always been running: the ticks before 0 are those of the end of the loop
      let ran = settled();
      for (let n = 1 - ran; n <= 0; n++) run(((n % N) + N) % N);
      if (ran === 0) setClocks(0);
      // One round with its states kept. Again while something longer-lived turned up in it (a burst of a rare type), and
      // while it ends with more than it began with and that shrinks: the kits had not yet seen all that the loop brings
      /** the round before the last, while one more is tried @type {{ marks: Uint8Array[][], tail: Uint8Array[][], sums: Float64Array[], gaps: Growth[], ran: number } | null} */
      let kept = null;
      /** @type {Float64Array[]} */ let sums = [];
      /** @type {Growth[]} */ let gaps = [];
      /** the growth in the first round, when there was any @type {Growth[]} */ let first = [];
      /** per kit, its growth in the last round tried as a part of the one before it @type {number[]} */ let falls = [];
      for (;;) {
        kits.forEach((k) => k.kit.save(k.marks[0]));
        for (let n = 1; n < N; n++) {
          run(n);
          if (n % E === 0) kits.forEach((k) => k.kit.save(k.marks[n / E]));
          if (n === probe) kits.forEach((k, i) => k.kit.save(checks[i].state));
        }
        run(0);
        if (settled() > ran) { ran += N; continue; }
        kits.forEach((k, i) => k.kit.save(checks[i].ahead));
        sums = close();
        gaps = kits.map((k, i) => growth(k, sums[i]));
        const last = kept;
        if (last) {
          falls = last.gaps.map((g, i) => (g.bad ? Math.abs(gaps[i].by / g.by) : 0));
          if (!last.gaps.some((g, i) => g.bad && falls[i] <= SHRINKS)) {
            // it grows on much as before: a round more is not what it lacks, so the round before stands
            kits.forEach((k, i) => { k.marks = last.marks[i]; k.tail = last.tail[i]; });
            ({ sums, gaps, ran } = last);
            break;
          }
        }
        if (!last) first = gaps;
        if (!gaps.some((g) => g.bad) || (last && ran + N > WARM_MAX * 60)) break;
        kept = { marks: kits.map((k) => k.marks), tail: kits.map((k) => k.tail), sums, gaps, ran };
        room();
        kits.forEach((k, i) => k.kit.load(checks[i].ahead));
        setClocks(0);
        ran += N;
      }
      /** the seconds to set as `warm` for so many ticks (two decimals are the tick) */
      const secs = (/** @type {number} */ ticks) => Number((ticks / 60).toFixed(2));
      const hints = gaps.map((g, i) => {
        if (!g.bad || falls[i] > SAME) return 'It grows as much again in every round: balance what comes in with what goes out';
        const more = Math.max(1, Math.ceil(Math.log((GROW_MAX * Math.max(g.from, g.to)) / Math.abs(g.by)) / Math.log(falls[i])));
        return `It is still settling after ${secs(ran)} s of warm-up: set \`warm: ${secs(ran + more * N)}\`, or fill it before bake()`;
      });
      // the kit the extra rounds were for: the one that grew most in the first of them and does not any more, or far less
      const cured = first.reduce((w, g, i) => (g.bad && Math.abs(gaps[i].by) <= SHRINKS * Math.abs(g.by) && (w < 0 || Math.abs(g.rel) > Math.abs(first[w].rel)) ? i : w), -1);
      if (cured >= 0 && typeof console !== 'undefined') console.info(`[stitch] ${kits[cured].name}: ${first[cured].what || 'it'} went from ${first[cured].from} to ${first[cured].to} in the first round, so it was warmed up for ${secs(ran)} s. Set \`warm: ${secs(ran)}\` to save the extra rounds.`);
      cur = 0;
      stitch.seek(0);
      rep = judge(sums, gaps, hints, ran);
      if (!rep.ok && typeof console !== 'undefined') for (const w of rep.warnings) console.warn(`[stitch] ${w}.`);
      return stitch;
    },

    /** The next tick; after the last one the loop starts again. */
    step() {
      ready();
      const u = cur + 1 === N ? 0 : cur + 1;
      if (u <= D) hush(true);
      if (u === 0) { for (let i = 0; i < kits.length; i++) kits[i].kit.load(kits[i].marks[0]); setClocks(0); } else run(u);
      cur = u;
      if (u <= D) { hush(false); show(u); }
    },

    /** Go to time t (seconds, any value: it wraps). @param {number} t */
    seek(t) {
      ready();
      const n = Math.round(t * 60) % N, u = n < 0 ? n + N : n, c = Math.floor(u / E), near = roll >= c * E && roll <= u;
      // always from a kept state, never on from what the kits hold now: something may have reset them
      hush(true);
      for (let i = 0; i < kits.length; i++) kits[i].kit.load(near ? kits[i].roll : kits[i].marks[c]);
      const from = near ? roll : c * E;
      if (from === u) setClocks(u); else for (let k = from + 1; k <= u; k++) run(k);
      if (from !== u) { for (let i = 0; i < kits.length; i++) kits[i].kit.save(kits[i].roll); roll = u; }
      hush(false);
      cur = u;
      show(u);
    },

    /** How well the loop closes (the header says what the numbers mean). @returns {StitchReport} */
    report() { ready(); return /** @type {StitchReport} */ (rep); },
  };
  return stitch;
}
