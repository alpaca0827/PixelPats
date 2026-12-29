// @ts-check
// body — MASSES ON JOINTS THAT STAND, STEP, FLY AND SWIM: one body, 8 to 160 px, made from a row of numbers. It takes poses, turns, goes its way as
// a function of time, and a foot stays where it is put. Many at once that follow simple rules: members.js.
// The look is yours: proportions, parts, ramps and outline are numbers of a row you write; or draw it all yourself on its joints (`joint(name)`), which
// stand, step and fly as before.
//
//   import { createBody } from './engine/body.js';
//   import { winged } from './engine/body/winged.js';                      // one file a way: a page loads the ones it names
//   import { CROW } from './rows/winged.js';                               // ready numbers, if you want some
//   const bird = createBody({ built: winged(), row: CROW, size: 48 });
//   bird.set('perch'); bird.heading = 0.6; bird.build(); bird.draw(r, 120, 200);         // a still: a pose, the way it looks, a place
//   const trip = bird.take({ T: 9, x: 120, y: 200, cues: [{ t: 1, fly: [300, 140], in: 2 }, { t: 5, fly: [120, 200], in: 2 }] });
//   trip.at(r.time).draw(r);                                                // a function of time; trip.seam is 0 where it closes
//   life.add(createThreads({ held: swung({ from: bird.joint('foot'), len: 9 }) }));       // what hangs on it
//   for (let i = 0; i < bird.touched; i++) dust(bird.touches[i * 4], bird.touches[i * 4 + 1]);     // a foot that came down
//
// BUILT: what for. Each way is a file with options of its own (ref.mjs api body/<way>), and with rows (ref.mjs rows <way>)
//   onTwo()       on two legs, upright, with hands: it walks, sits, kneels, points, carries, wears a coat, a hood, a skirt; over 80 px it has a face
//   onFour()      on four legs that end in paws or hoofs, from every side: it sits, lies, gets up, turns, walks, gallops, leaps
//   onMany()      on any number of limbs, each bent as you say: six, eight, three; claws, arms, wheels' forks; stiff or soft
//   winged()      with wings, from any side, on the ground, on a branch and in the air
//   bending()     long and without legs: it lies along a line and follows its own head, with fins, flippers, a crest, or bare
//   beating()     a hood that beats, with strands that stream from it; or stands still: a dome, a bell, a parachute
//   fromAbove()   on or in a floor one looks down on, at any heading
//
// FOR EVERY WAY; a way that has no use for one says so
//   row      the body in numbers: yours, one of the way's rows, or a list of them, each laid over the one before: [CROW, { tail: { len: .5 } }]
//   size     px; each way says of what · colors   its ramps by name, dark to light, over the row's; one ramp alone is its main one
//   tone     'form': light and shade painted in steps of the ramps, from `light` ([-0.6, -0.8], toward the key on the screen) · 'lit': every px has the way
//            it looks, and the key and the lamps of the scene model it (onTwo: over 80 px; up to that it is 'form') · onTwo: 'flat', neither
//   outline  a colour: a 1 px line round it (none; core/style.js: a rule for the whole work) · slant how far the eye looks down on it
//   mat      how it answers light (gfx/material.js) · shadow · z depth · name: an actor box for the checks · unit: the frame (core/scale.js)
//
// WHAT IT HANDS OUT, in every way
//   x, y          its root: where it stands, or what stands in for that. Yours to write; draw(r, x, y) writes them too
//   heading       the way it looks, radians: 0 right, PI / 2 to you or down the picture, PI left, -PI / 2 away (VIEWS, anim/sheet.js)
//   set(pose, k)  a pose by name, or numbers of your own; k how far it is · pose: the record behind it, whose fields are yours to write
//   build()       the pose as px: joints, box and touches are those of the last build · draw(r, x, y, z, name) · bounds(x, y) → [x, y, w, h]
//   joint(name, i)   that joint as a \`path\` (core/plugs.js), the near one first: for a lamp, a rope, a trail, a hand on something. joints lists them
//   touches       a row x, y, px/s, px wide for each foot that came down since the last build; touched: how many, touchedBy: which foot
//   take({ T, … })   what it does in T seconds, once and for all: take.at(t).draw(r), any second in any order; take.x, take.y, take.seam
//   row, size, colors   its numbers, its px, every colour it is painted in (for the palette)
//   and what the way adds. Under a player: createHero (anim/states.js).

import { takes } from './core/options.js';
import { scaleOf } from './core/scale.js';
import { rowOf } from './body/shared.js';

/** @typedef {import('./body/shared.js').Body} Body
 * @typedef {{ make: ((h: any, q: import('./body/shared.js').Common) => Body) & { way: string, uses: string, main: string[], tones?: string } }} Built   what winged(), bending() … return */

const OPTIONS = takes('createBody', 'built row size colors tone:form|lit|flat light outline edge slant mat shadow:full|spot z name parts add unit');
/** what only some of the ways take: each says which */
const SOME = ['size', 'colors', 'tone', 'light', 'outline', 'edge', 'slant', 'mat', 'shadow', 'z', 'name', 'parts', 'add'];
/** what a row may say of these */
const ROWS = ['tone', 'outline', 'slant', 'mat', 'shadow'];

/**
 * One body (the header).
 * @param {{ built: Built, row?: Record<string, any> | Record<string, any>[], size?: number, colors?: ArrayLike<number> | Record<string, any>, tone?: 'form' | 'lit' | 'flat',
 *   light?: ArrayLike<number>, outline?: number | null, edge?: any, slant?: number, mat?: any, shadow?: any, z?: number, name?: string, parts?: Record<string, any>,
 *   add?: Function, unit?: any }} o
 * @returns {Body}
 */
export function createBody(o) {
  const { make, ...own } = /** @type {any} */ (o.built ?? {});
  if (!make) throw new Error('createBody: what is it built for? built: onTwo(), onFour(), onMany(), winged(), bending(), beating() or fromAbove()');
  OPTIONS(o);
  if (o.size !== undefined && !(typeof o.size === 'number' && o.size > 0 && o.size < 1e5)) throw new Error(`createBody: size is px, a number above 0; got ${o.size}`);
  const row = rowOf(o.row), S = scaleOf(o.unit), uses = make.uses.split(' '), c = /** @type {any} */ (o.colors ?? {}), q = /** @type {any} */ ({ S });
  for (const k of SOME) {
    const v = /** @type {any} */ (o)[k];
    if (v !== undefined && !uses.includes(k)) throw new Error(`createBody: ${make.way}() has no use for "${k}" (it takes: ${uses.join(' ')})`);
    q[k] = v === undefined && ROWS.includes(k) ? row[k] : v;
  }
  if (typeof q.tone === 'string' && make.tones && !make.tones.split(' ').includes(q.tone)) throw new Error(`createBody: ${make.way}() has no tone "${q.tone}" (it has: ${make.tones})`);
  q.size = o.size ?? (row.size === undefined ? undefined : row.size * S.k);
  q.colors = { ...row.colors, ...(Array.isArray(c) || ArrayBuffer.isView(c) ? Object.fromEntries(make.main.map((/** @type {string} */ n) => [n, c])) : c) };
  q.row = { ...row, colors: q.colors };
  return make(own, q);
}
