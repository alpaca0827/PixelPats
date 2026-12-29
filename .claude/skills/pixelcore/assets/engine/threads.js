// @ts-check
// threads — POINTS IN A ROW, HELD AT ONE END, AT BOTH OR ALONG AN EDGE: what hangs, what stands and bends, what is strung between two places,
// what is joined to a sheet. They sag, sway in the scene's wind, give way to whoever passes, tear, and carry things.
// The look is yours: `look: (b, t) => …` draws each thread as you like (a braid, a paper chain, wet hair); the kit holds, moves, tears and loops it.
//
//   import { createThreads } from './engine/threads.js';
//   import { standing } from './engine/threads/standing.js';              // one file a way: a page loads the ones it names
//   import { strung } from './engine/threads/strung.js';
//   import { REEDS, BULBS } from './rows/threads.js';                     // ready numbers, if you want some
//   life.add(createThreads({ held: standing({ edge: [0, 304, 640] }), row: REEDS, colors: STRAW }));
//   const beads = (b, t) => { for (let k = 0; k < t.n; k++) b.rect(Math.round(t.x[k]), Math.round(t.y[k]), 2, 2, t.colors[k % 3]); };
//   life.add(createThreads({ held: strung({ from: [90, 20], to: [210, 26], sag: 18 }), look: beads, colors: JADE }));
//   const line = life.add(createThreads({ held: strung({ from: [80, 60], to: [240, 72] }), row: BULBS, colors: HEMP }));
//   line.at(0.5, OUT);                                                    // its middle, now: a place for a lamp, a bird, a drop
//
// HELD: how. Each way is a file with options of its own (ref.mjs api threads/<way>)
//   standing({ edge: [x, y, w], high })   rooted along a line, each on a spring of its own: 48 at most, in tufts
//   hanging({ edge: [x, y, w], len })     from an edge; w 0 is one thread; some may come back up as loops
//   massed({ edge: [x, y, w], len, cut }) from an edge, so close that they are one mass with a torn, toothed or arched rim
//   strung({ from, to, sag, len, level }) between two places, which may move; drawn tight, let out, or as long as it is
//   swung({ from, len, level })           one, with a weight at its end that rings when it is pushed; hoisted and lowered
//   placed({ from: places, to: places })  many, each at places of its own, or free at one end; lifted, parted, let go: sixty in one kit
//   joined({ box, pins })                 crosswise too: a net or a cloth
//
// FOR EVERY WAY
//   row      numbers for this mechanism, yours or one of rows/threads.js: { gain, held: {...}, loads: {...} }. Its lengths are px of a 360 px
//            side and follow the frame; what you give beside it wins, and is px of YOUR frame
//   look     a drawing of yours for each thread, in place of its line: (b, t) => …, or { draw, points 12 }. t, used again (Strand, core/plugs.js): t.n points
//            t.x, t.y from where it is held, t.torn[k] (torn between k and k + 1), t.i its number, t.front, t.colors. What rides on it is drawn all the same.
//            (joined: each row of the sheet; massed: each section)
//   colors   a ramp, dark to light (greys) · mat how they answer light (gfx/material.js: { transl: .5 } lets a sun behind them through)
//   gain 1   how far they sway · wind 1: how much of the wind they take, 0 calm · reach: px at which somebody who passes moves them (9)
//   front    0.5 and more: before the actors; for `standing`, `hanging` and `placed` the share of the threads that are
//   z, zFront   depth (just behind the props; Z.FRONT) · seed · plane (a plane of its own, live/core.js) · unit
//   loads    what rides on a thread (strung, swung, placed): threads/strung.js
//
// WHAT IT HANDS OUT, beside a LiveKit: at(u, out, i) the place at share u of thread i, 0 where it is held · bounds · stat[1] counts how often
// something touched or tore it. A lamp, a part or another kit rides on it: life.attach(kit, { get x() …, get y() … }).
//
// LOOPS. With createLife({ loop }) every way is a function of time: nothing is pushed, dragged or torn. core/stitch.js keeps the push and the
// tear of strung, swung and joined in a loop. LIMITS. Drawn through the Batch, whole px; nothing is allocated per tick. A thread hides no light.

import { takes } from './core/options.js';
import { scaleOf, scaleTable } from './core/scale.js';
import { onPlane, CLOOP } from './live/core.js';
import { GREYS, TOLD, stitchable } from './threads/shared.js';

/** @typedef {import('./live/core.js').LiveKit} LiveKit @typedef {import('./live/core.js').LiveCtx} LiveCtx
 * @typedef {{ make: (h: any, q: import('./threads/shared.js').Common) => import('./threads/shared.js').Way }} Held   what standing(), hanging() … return */

const OPTIONS = takes('createThreads', 'held row look colors loads gain wind reach front z zFront mat seed unit plane'), LOOK = takes('createThreads: look', 'draw points');
/** the lengths of a row's `held`, which follow the frame, those that stay whole px, and the px of a mark (core/scale.js); the same of its `loads` */
const LENGTHS = ['len', 'amp', 'loopsPer', 'sag', 'high', 'gap', 'arc', 'real.gravity', 'lift.by', 'aside.r'], WHOLE = ['head', 'headW', 'tooth', 'between'], SPECKS = ['th', 'markSize'];
const LOADS = ['every', 'light.radius', 'light.spill.w', 'light.spill.h', 'light.spill.dx', 'light.spill.dy', 'light.proximity.radius'], LOADS_WHOLE = ['w', 'h', 'len'];

/**
 * The caller's `look` as a way calls it: every thread from … to - 1 read off at even shares, then drawn.
 * @param {any} look @param {ArrayLike<number>} colors @param {() => Record<string, any>} hands what the way hands out: at(), torn()
 */
function drawnBy(look, colors, hands) {
  if (typeof look === 'function') look = { draw: look };
  LOOK(look);
  const n = Math.max(2, Math.round(look.points ?? 12)), P = [0, 0], T = { i: 0, n, x: new Float32Array(n), y: new Float32Array(n), torn: new Uint8Array(n), front: false, colors };
  return (/** @type {any} */ b, /** @type {number} */ from, /** @type {number} */ to, /** @type {0 | 1} */ front) => {
    const { at, torn } = hands();
    T.front = front === 1;
    for (let i = from; i < to; i++) {
      T.i = i;
      for (let k = 0; k < n; k++) { at(k / (n - 1), P, i); T.x[k] = P[0]; T.y[k] = P[1]; if (torn && k + 1 < n) T.torn[k] = torn(k / (n - 1), (k + 1) / (n - 1), i) ? 1 : 0; }
      look.draw(b, T);
    }
  };
}

/**
 * Threads (the header).
 * @param {{ held: Held, row?: Record<string, any>, look?: import('./core/plugs.js').DrawStrand | { draw: import('./core/plugs.js').DrawStrand, points?: number }, colors?: number[], loads?: any, gain?: number, wind?: number, reach?: number, front?: number | ((i: number) => any), z?: number,
 *   zFront?: number, mat?: number | import('./gfx/material.js').LightProps, seed?: number, unit?: any,
 *   plane?: import('./live/core.js').PlaneOpts | import('./live/core.js').Plane }} o
 * @returns {LiveKit & { at: (u: number, out: Float32Array | number[], i?: number) => void } & Record<string, any>}
 */
export function createThreads(o) {
  const { make, ...own } = /** @type {any} */ (o.held ?? {});
  if (!make) throw new Error('createThreads: how are they held? held: standing({ edge }), hanging({ edge }), massed({ edge }), strung({ from, to }), swung({ from }), placed({ from, to }) or joined({ box })');
  const UK = scaleOf(o.unit).k, row = scaleTable(o.row ?? {}, ['reach'], UK), q = { gain: 1, wind: 1, seed: 0, ...row, ...o };
  OPTIONS(q);
  if (own.headW?.length && own.head === undefined) own.head = own.headW.length;      // (a list of the caller's is as long as it is, whatever the row says)
  // (loads are a list or one group of options; a group of the caller's goes over that of the row, name by name)
  const its = scaleTable({ loads: row.loads }, LOADS.map((k) => `loads.${k}`), UK, LOADS_WHOLE.map((k) => `loads.${k}`)).loads, loads = Array.isArray(o.loads) || (o.loads && Array.isArray(its)) ? o.loads : Array.isArray(its) ? its : { ...its, ...o.loads };
  const scaled = scaleTable(row.held ?? {}, LENGTHS, UK, WHOLE, SPECKS), held = { ...scaled, ...own };
  if (own.real && row.held?.real) held.real = { ...scaled.real, ...own.real };
  const ramp = q.colors ?? GREYS, way = make(held, { ...q, UK, loads, ramp, plane: q.plane, own: q.look ? drawnBy(q.look, ramp, () => way.out) : null });
  const stat = new Float32Array(2);
  const kit = /** @type {any} */ ({
    kind: way.kind, bounds: way.bounds, count: way.count, reactive: !way.still, always: !!way.always, stat,
    /** set by a stitched loop that steps this kit (core/stitch.js) */ stitched: false,
    /** 1 while something passes through it */ stirred: 0,
    update(/** @type {number} */ dt, /** @type {LiveCtx} */ ctx) {
      if (way.still || (ctx.v[CLOOP] > 0 && kit.stitched)) return;          // (stitched: the stitch steps it, with a clock of its own)
      TOLD.fill(0);
      way.step(dt, ctx, kit);
      if (TOLD[0] && !kit.stirred) stat[1]++;
      kit.stirred = TOLD[0]; stat[0] = TOLD[1]; stat[1] += TOLD[2];
    },
    draw(/** @type {any} */ b, /** @type {LiveCtx} */ ctx, /** @type {0 | 1} */ pass) { way.draw(b, pass, ctx); },
    reset() { kit.stirred = 0; stat[0] = 0; way.rest(); },
  });
  Object.defineProperties(kit, Object.getOwnPropertyDescriptors(way.out));
  if (way.state) stitchable(kit, way.state);
  return onPlane(kit, q.plane, /** @type {any} */ (way.origin), way.originY);
}

