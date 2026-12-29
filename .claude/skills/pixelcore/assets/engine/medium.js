// @ts-check
// medium — THE SURFACE BETWEEN TWO MEDIA: it ripples, carries, mirrors, lets one look in, tears into foam or lies still. What tells one from another
// is first of all how the eye meets it, and that is the way you name; colours and numbers make the rest.
// The look is yours: its ramp, how fast and how rough it runs, what you paint on its bed; and a drawing of your own rides on what it hands out
// (the row of its surface, its push, what touched it).
//
//   import { createMedium } from './engine/medium.js';
//   import { cut } from './engine/medium/cut.js';                         // one file a way: a page loads the ones it names
//   import { above } from './engine/medium/above.js';
//   import { POND } from './rows/medium.js';                              // ready numbers, if you want some
//   const sea = life.add(createMedium({ way: cut({ edge: [0, 320, 960], mirror: true }), colors: SEA }));
//   const pond = createMedium({ way: above({ area: [[60, 40], [210, 30], [260, 120], [90, 150]], bed: { colors: PEBBLES } }), row: POND, colors: TEAL });
//
// WAY: how the eye meets it. Each is a file with options of its own (ref.mjs api medium/<way>)
//   cut({ edge: [x, y, w] })     from the side, cut through: a row of springs that things fall into and float on; opaque, or clear over what lies in it
//   above({ area, bed })         from above, looked INTO: the bottom shows, darker where it is deep; ripples, shadows and a net of light move on it
//   slant({ layer, view })       over it, to a horizon or a shore: waves that hide what lies behind them, turn white, break and run up
//   bed({ layer, path })         along a bed you give it: streaks run down it, crust and specks ride on it, it spreads in a pool
//   fall({ from: [x, y, w] })    over an edge and down: a column, a sheet, a thread that breaks into drops, or lumps that roll over a ledge
//   lie({ on })                  what has settled: it fills up while it falls, a gust strips it, it fills again
// Liquid that finds its own way, fills, mixes and burns: createMatter. A mirror or a bend alone: createReflection, r.lens.
//
// FOR EVERY WAY (a way that has no use for one of them says so)
//   row      numbers for this mechanism, yours or one of rows/medium.js: { way: {...}, pace, hz, … }. Its lengths are px of a 360 px side and follow
//            the frame; what you give beside it wins, name by name also within a group, and is px of YOUR frame
//   colors   a ramp, dark to light · seed · unit (core/scale.js)
//   mat      how it answers light (gfx/material.js) · lit: what is drawn in fx takes the light of the scene · ramp: a name given to r.registerRamps:
//            what is drawn in fx stays in it
//   glow     light of its own: 0 … 255, [of the darkest step, of the lightest], or { emis, … }
//   splash   what it throws up: where something falls in (cut), where it lands (fall)
//   pace 1   how fast it runs · hz: pictures a second · z, front: its depth, before the actors · plane: a plane of its own (live/core.js)
//
// WHAT IT HANDS OUT, beside a LiveKit, in every way (the forms are those of core/plugs.js)
//   ground    surfaceY(x, y): the first row of it at x, at or below y; Infinity: none · solidAt(x, y): is that px in it? groundOf(kit), a walker, a grain take it
//   push      at(x, y, out): px it has carried what rests there · vel(x, y, out): px/s it goes with. pushOf(wind, kit), the `push` of a particle
//   touches   touches, touchedBy, touched: what came down on it in this tick, what broke on it or, for `fall`, where it came down itself
//   touch(x, y, v, w)   something w px wide comes down on it there at v px/s. True when there was something to touch. What another kit lets fall on
//             it in the same tick counts when this one was added to the life before it
// and what belongs to a way: places on a bed, the lift and the tilt of a hull, the depth of what lies (the way's header).
//
// LOOPS. With createLife({ loop }) every way is a function of time, frame T is frame 0 to the byte. What was touched off is kept in a loop by
// core/stitch.js. LIMITS. A medium has one surface: a wave does not curl over. Two media that meet each need a row or a kind of their own.

import { takes } from './core/options.js';
import { scaleOf, scaleTable } from './core/scale.js';

/** @typedef {import('./medium/shared.js').Medium} Medium */

const OPTIONS = takes('createMedium', 'way row colors mat glow ramp lit splash pace hz z front plane seed unit');
/** what every way has a use for */
const ALWAYS = ['way', 'row', 'colors', 'seed', 'unit'];
/** the lengths a row has beside those of its way, which follow the frame too */
const LENGTHS = ['glow.light.radius', 'glow.lamps.radius', 'glow.lamps.every', 'splash.scatter'];

/** @param {any} v */
const group = (v) => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
/** one set of options over another: a group goes over a group name by name, `true` over a group leaves it, all else takes the place of what was there */
const over = (/** @type {Record<string, any>} */ a, /** @type {Record<string, any>} */ b) => {
  const out = { ...a };
  for (const k in b) if (b[k] !== undefined) out[k] = group(a[k]) && group(b[k]) ? { ...a[k], ...b[k] } : group(a[k]) && b[k] === true ? a[k] : b[k];
  return out;
};

/**
 * The surface between two media (the header).
 * @param {{ way: any, row?: Record<string, any>, colors?: number[], mat?: number | import('./gfx/material.js').LightProps | null, glow?: number | ArrayLike<number> | Record<string, any>,
 *   ramp?: string | null, lit?: boolean, splash?: any, pace?: number, hz?: number, z?: number, front?: boolean,
 *   plane?: import('./live/core.js').PlaneOpts | import('./live/core.js').Plane | null, seed?: number, unit?: any }} o
 * @returns {Medium}
 */
export function createMedium(o) {
  const { make, ...own } = /** @type {{ make?: import('./medium/shared.js').Way } & Record<string, any>} */ (o.way ?? {});
  if (!make) throw new Error('createMedium: how does the eye meet it? way: cut({ edge }), above({ area, bed }), slant({ layer, view }), bed({ layer, path }), fall({ from }) or lie({ on })');
  const S = scaleOf(o.unit), row = scaleTable(o.row ?? {}, LENGTHS, S), q = /** @type {any} */ (over(row, o)), uses = make.uses.split(' ');
  OPTIONS(q);
  for (const k in q) if (q[k] !== undefined && !ALWAYS.includes(k) && !uses.includes(k)) throw new Error(`createMedium: ${make.way}() has no use for "${k}" (it takes: ${[...ALWAYS, ...uses].join(' ')})`);
  return make(over(scaleTable(row.way ?? {}, make.lengths, S, [], make.specks), own), { ...q, S });
}
