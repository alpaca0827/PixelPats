// @ts-check
// marks — SHORT LIVES THAT FOLLOW FROM THEIR AGE: marks are born, fly, end and may turn into others, by the hundred. Nothing is remembered from
// tick to tick, so a pause holds them, any second can be drawn by itself and a loop closes. What has to bounce or stick is particles.js.
// The look is yours: `look: (fx, m) => …` draws one mark as you like; the kit gives its place, its age, its size and its colour.
//
//   import { createMarks } from './engine/marks.js';
//   import { falling } from './engine/marks/falling.js';                  // one file a way: a page loads the ones it names
//   import { shed } from './engine/marks/shed.js';
//   import { SNOW } from './rows/marks.js';                               // ready numbers, if you want some
//   life.add(createMarks({ go: falling({ density: 0.6 }), row: SNOW, colors: FLAKES }));
//   life.add(createMarks({ go: shed({ path: tip, rate: 40, life: 0.5, speed: [20, 60], gravity: -40 }), colors: HOT, style: { blend: 'add' } }));
//
// GO: how they go. Each way is a file with options of its own (ref.mjs api marks/<way>)
//   falling({ count, speed, angle })    across the whole view, in sheets at several depths: they lean, land, splash, know a roof
//   shed({ path, rate, life })          off one thing or place, for ever, each from where that was then
//   staged({ stages, schedule })        bursts that turn into the next burst: it climbs, opens, crackles; it swells, falls, splashes
//   drawn({ schedule })                 a drawing of yours for one moment, played from its age where it is fired
//   trailing({ path }) or ({ edge })    the one ribbon a moving thing leaves, or what an edge sweeps
//   hovering({ places })                inside a shaft, round a lamp, out of an opening: where the light is
//   lying({ horizon, base })            on a plane in perspective, row by row
//   paved({ horizon, base, pattern })   the plane itself, laid with a pattern
//   turning({ from, size, lines })      one figure of lines that turns, on a floor or in space: a sign, a dial, rings round a planet, a globe of wire
//
// FOR EVERY WAY; a way that has no use for one says so
//   row      numbers for this mechanism, yours or one of rows/marks.js: { go: { … }, alpha, look, style, air }. Its lengths are px of a 360 px
//            side and follow the frame; what you give beside it wins, and is px of YOUR frame
//   colors   a ramp, dark to light (two greys) · staged, drawn: { name: ramp } · lying: { rows: [one a row] }
//   alpha    0 … 1 · look: what one mark is: a word of the way, rows of a sprite, or yours, (fx, m) => { … }: m its place, age, size, colour
//   push     what moves them beside the scene's wind: a field (live/field.js), a steady [vx, vy] px/s, and in shed(), hovering() and lying() also
//            what only knows how fast it is now, a wind, a flow; on a plane in its place
//   level    what lights them: a lamp, a light, (x, y) => 0 … 1, a list: lighter and more opaque there, in the tones of `glow` (a ramp)
//   ground   what they come down on: a row, (x) => row, a collider (none: the life's) · air: what a beam finds in it (gfx/air.js)
//   style    { blend, lit, gain, z, on, ramp, air } as fx.style · seed · plane: one of its own (live/core.js) · unit: the frame, [w, h]
//
// WHAT IT HANDS OUT, beside a LiveKit: touches, as core/plugs.js has them: kit.touched rows [x, y, px/s, px wide] of what came down in this tick
// (falling, staged) · fire(name, x, y, { … }) (staged, drawn) · drawAt(fx, t, T): second t of a loop of T, without a life (staged, shed,
// turning; drawn: drawAt(batch, t, schedule, T); lying: update(dt), then drawAt(fx, camera.x, camera.y)).
//
// LIMITS. In a loop fire() throws: give a schedule; and what sheds or trails goes by a function of t: a body only knows where it is now, so its
// first round has no past. Only falling and staged marks know a ground; no mark knows another. Nothing is allocated per tick.

import { takes } from './core/options.js';
import { pushOf } from './core/plugs.js';
import { scaleOf, scaleTable } from './core/scale.js';
import { pathGrown } from './path/shared.js';
import { STYLE, litBy } from './marks/shared.js';

const OPTIONS = takes('createMarks', 'go row colors alpha look style push level glow ground air:clean|dust|smoke|mist|rain|snow|spray|water seed unit plane');
/** what only some of the ways take: each says which */
const SOME = ['alpha', 'look', 'style', 'push', 'level', 'glow', 'ground', 'air', 'plane'];
const GREYS = [0xd8d8d8, 0xa8a8a8];

/**
 * Marks (the header).
 * @param {any} o
 * @returns {import('./live/core.js').LiveKit & Record<string, any>}
 */
export function createMarks(o) {
  const { make, ...own } = /** @type {any} */ (o.go ?? {});
  if (!make) throw new Error('createMarks: how do they go? go: falling({ … }), shed({ … }), staged({ … }), drawn({ … }), trailing({ … }), hovering({ … }), lying({ … }), paved({ … }) or turning({ … })');
  let row = o.row ?? {};
  const q = { ...row, ...o, style: { ...row.style, ...o.style } }, S = scaleOf(o.unit), uses = make.uses.split(' ');
  OPTIONS(q);
  for (const k of SOME) if ((k === 'style' ? o.style ?? row.style : q[k]) !== undefined && q[k] !== null && !uses.includes(k)) throw new Error(`createMarks: ${make.word} takes no ${k} (it takes ${make.uses})`);
  for (const k in q.style) if (!STYLE.includes(k)) throw new Error(`createMarks: no style "${k}" (have: ${STYLE.join(' ')}, as fx.style)`);
  const given = q.colors && (Array.isArray(q.colors) || ArrayBuffer.isView(q.colors) ? /** @type {any} */ (q.colors).length : Object.keys(q.colors).length) > 0;
  if (row.go && make.paths) for (const [k, n] of Object.entries(make.paths)) if (row.go[k] && S.k !== 1) row = { ...row, go: { ...row.go, [k]: pathGrown(row.go[k], S.k, /** @type {number} */ (n)) } };
  return make(make.with ? make.with(row.go ?? {}, own, S) : { ...scaleTable(row.go ?? {}, make.lengths ?? [], S, make.whole, make.specks), ...own }, {
    S, colors: given ? q.colors : GREYS, colored: !!given, alpha: q.alpha, look: q.look ?? null, style: q.style, lit: q.level ? litBy(q.level) : null,
    push: q.push ? pushOf(q.push) : null,
    glow: q.glow ?? null, ground: q.ground ?? null, air: q.air ?? null, seed: q.seed ?? 0, seeded: q.seed, plane: q.plane ?? null,
  });
}
