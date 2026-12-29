// @ts-check
// members — MANY THAT FOLLOW SIMPLE RULES AND KEEP APART: in the air or in water as one shape, along a path, over ground, through a net of ways, or
// each at a place of its own. Three of them or ten thousand.
// The look is yours: `look: (b, m) => …` draws one of them as you like, in any style; the kit gives its place, its heading and its beat.
//
//   import { createMembers } from './engine/members.js';
//   import { folding } from './engine/members/folding.js';                 // one file a way: a page loads the ones it names
//   import { walking } from './engine/members/walking.js';
//   import { STARLINGS } from './rows/members.js';                         // ready numbers, if you want some
//   const flock = life.add(createMembers({ go: folding({ box: [40, 12, 560, 176] }), row: STARLINGS, colors: INK }));
//   const street = life.add(createMembers({ go: walking({ on: { y: 212, depth: 6 } }), count: 60, colors: COATS }));
//   const kite = (b, m) => { b.tri(m.x - 3, m.y, m.x + 3, m.y, m.x, m.y - 5, m.colors); b.rect(m.x - m.face * 4, m.y + 1, 2, 1, m.colors); };
//   life.add(createMembers({ go: folding({ box: [40, 12, 560, 90] }), count: 9, look: kite, colors: PAPER }));    // drawn by you, flown by the kit
//   flock.at(0, OUT, 12);                                                  // number 12, now: x, y and the way it goes
//
// GO: what they do. Each way is a file with options of its own (ref.mjs api members/<way>)
//   folding({ box })            as one sheet that bends, twists and swells, or takes the shapes you draw: thousands
//   streaming({ path })         along a path or round a box: a column, or even rows
//   ranked({ path, angle })     three to fifteen in good order behind a leader
//   wheeling({ box })           in rings round an upright axis
//   roaming({ box })            each round a home of its own
//   shaped({ box, at })         where your function says
//   walking({ on, mix })        on a ground, a path or a net of ways: each walks, halts, sits, talks, and takes up a mood. A list of these is
//                               one kit: [walking(…), walking(…)], sorted among each other
//   homing({ spots })           each sits at a spot, flees what comes near, and comes back
// A few with one goal and no shape: flockStep alone (members/flock.js).
//
// FOR EVERY WAY
//   row      numbers for this mechanism, yours or one of rows/members.js: { count, size, look, rules, emis, go: {…} }. Its lengths and speeds are px
//            of a 360 px side and follow the frame, a \`box\` in it is in shares of the frame; what you give beside it wins, and is px of YOUR frame
//   look     what one of them looks like: a drawing (b, m) => …, a sprite, a list of these, a body, poses (members/look.js)
//   colors   its colours: numbers, nearest first, or sets by name for what has names · mat how they answer light (gfx/material.js)
//   size     [far, near] px of a body; [least, most] px of what walks · count how many
//   emis     how much they glow, 0 .. 255, or { base, blink, wake, … } (members/shared.js)
//   rules    how they keep apart, together, and what scares them:
//              of what keeps a shape { apart, align, cohere, hold, scare, solid, … }: members/flock.js · walking { apart, vary, halts } ·
//              homing { scare, back, wait }
//   front    0 .. 1: the share of them, the nearest first, that passes in front of the actors · z, zFront depth · seed · plane (live/core.js) · unit
//
// WHAT IT HANDS OUT, beside a LiveKit
//   at(u, out, i)      the place of member i and the way it goes: x, y, radians. pathOf(kit, { i }) makes it a path for a lamp, a rope, a camera;
//                      placesOf(kit, { n }) n of them, or all, as they are now, for what is set out once
//   wind(x, y, out)    the air or water they carry along, px/s: pushOf(kit), createWind({ fields: [pushOf(kit)] }): reeds bend as they pass
//   touches            of walking and homing: each step and each landing, rows of x, y, px/s, px wide (core/plugs.js): dust, rings, a line that dips
//   scatter(x, y, r)   a loud event: those within r px flee (in play), how many · count · stat[1] counts how often something scared them
//   and what the way adds: slots that draw them or part them, gather, stir, stateOf …
//
// LOOPS. With createLife({ loop }) every way is a function of time: frame T is frame 0, and nothing is chased but by paths. In play they decide for
// themselves, the same way for a seed. core/stitch.js keeps play in a loop (all but homing). life.cue scares or moves all of them.
// LIMITS. Whole px; figures pass through each other but on a net with \`apart\`. Nothing is allocated per tick.

import { takes } from './core/options.js';
import { scaleOf, scaleTable } from './core/scale.js';
import { onPlane } from './live/core.js';
import { lookOver, lookRow } from './members/look.js';
import { pathGrown } from './path/shared.js';

/** @typedef {import('./live/core.js').LiveKit} LiveKit
 * @typedef {{ make: (h: any, q: Common) => { kit: any, origin: ArrayLike<number> }, lengths?: string[], across?: (row: any, k: number) => any }} Going   what folding(), walking() … return
 * What createMembers hands to a way: S, UK the scale of the frame · own, row: the options as they were given · rowBody: the body in the row · box: px, the
 * row's or a tenth from every side · size, count: the caller's, else the row's; the rest with row and caller merged.
 * @typedef {{ S: import('./core/scale.js').Scale, UK: number, own: Record<string, any>, row: Record<string, any>, rowBody: any, box: number[], size?: ArrayLike<number>,
 *   count?: number, look: Record<string, any>, rules: Record<string, any>, emis: Record<string, number>, colors?: any, mat?: any, seed: number, front?: number,
 *   z?: any, zFront?: number, plane?: any }} Common */

const OPTIONS = takes('createMembers', 'go row rules look colors size count emis mat seed front z zFront unit plane'), EMIS = takes('emis', 'base blink wake fade every levels gi');
/** the lengths in a row's rules, which follow the frame */
const LENGTHS = ['apart', 'radius', 'scare', 'maxSpeed', 'accel', 'noise', 'halts.every'];
/** [far, near] or [least, most], out of one number too @param {any} v */
const both = (v) => (typeof v === 'number' ? [v, v] : v);

/** the options that are given (one that is undefined leaves the row's alone) @param {any} o @returns {Record<string, any>} */
const given = (o) => Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== undefined));
/** @param {any} e @returns {Record<string, number>} */
const glow = (e) => { const q = typeof e === 'number' ? { base: e } : given(e); EMIS(q); return q; };

/**
 * Members (the header).
 * @param {{ go: Going | Going[], row?: Record<string, any>, rules?: Record<string, any>, look?: any, colors?: ArrayLike<any>, size?: ArrayLike<number>, count?: number,
 *   emis?: number | Record<string, number>, mat?: any, seed?: number, front?: number, z?: any, zFront?: number, unit?: any,
 *   plane?: import('./live/core.js').PlaneOpts | import('./live/core.js').Plane }} o
 * @returns {LiveKit & { at: (u: number, out: any, i?: number) => void, places: (n?: number) => import('./core/plugs.js').Places, wind: (x: number, y: number, out: any) => void,
 *   scatter: (x?: number, y?: number, r?: number) => number, count: number } & Record<string, any>}
 */
export function createMembers(o) {
  const own = given(o), row = { ...own.row }, all = /** @type {any[]} */ ([own.go].flat()), make = all[0]?.make;
  OPTIONS(own); OPTIONS(row);
  if (own.size) own.size = both(own.size); if (row.size) row.size = both(row.size);
  if (!make) throw new Error('createMembers: what do they do? go: folding({ box }), streaming({ path }), ranked({ path }), wheeling({ box }), roaming({ box }), shaped({ at }), walking({ on }) or homing({ spots })');
  const S = scaleOf(own.unit), UK = S.k, { box: share, ...numbers } = row.go ?? {};
  if (share && share.some((/** @type {number} */ v) => Math.abs(v) > 9)) throw new Error('createMembers: the box of a row is in shares of the frame; one in px goes into the way, folding({ box })');
  const [x, y, w, h] = share ?? [0.1, 0.1, 0.8, 0.8];
  /** @type {Common} */ const q = {
    seed: 0, ...given({ seed: row.seed, colors: row.colors, mat: row.mat, front: row.front, z: row.z, zFront: row.zFront, count: row.count }), ...own,
    S, UK, own, row, rowBody: lookRow(row.look).body, box: [S.fx(x), S.fy(y), S.fx(w), S.fy(h)], size: own.size ?? (row.size ? Array.from(row.size, (/** @type {number} */ v) => v * UK) : undefined),
    look: lookOver(row.look, own.look), rules: { ...scaleTable(given(row.rules), LENGTHS, UK), ...given(own.rules) }, emis: { ...glow(row.emis), ...glow(own.emis) },
  };
  if (all.length > 1 && !all.every((g) => g.make === make && g.many)) throw new Error('createMembers: go takes a list only of walking(…); two that go in other ways are two kits');
  if (UK !== 1) { if (numbers.path) numbers.path = pathGrown(numbers.path, UK); if (numbers.on?.path) numbers.on = { ...numbers.on, path: pathGrown(numbers.on.path, UK) }; }
  const hs = all.map(({ make: _, many, lengths = [], across, ...h }) => ({ ...scaleTable(across ? across(given(numbers), UK) : given(numbers), lengths, UK), ...given(h) }));
  const { kit, origin } = make(Array.isArray(own.go) ? hs : hs[0], q);
  kit.places = (/** @type {number} */ n = kit.count) => { const m = Math.min(n, kit.count); return Array.from({ length: m }, (_, k) => { const P = [0, 0, 0]; kit.at(0, P, Math.floor(((k + 0.5) * kit.count) / m)); return [P[0], P[1], 1, P[2]]; }); };
  return onPlane(kit, q.plane, origin[0], origin[1]);
}
