// @ts-check
// world/gen — LEVELS FROM A SEED, THE PROOF THAT THEY CAN BE FINISHED, AND THEIR PICTURE. Three generators write ASCII
// rows for parseGrid (world/grid.js). proveGrid plays a platform level with the real controller and autopilot, proveFloor
// floods a top-down map, genProven tries seeds until one passes, gridStage paints the rows in a bake.
//
//   const { grid, proof } = genProven((seed) => genCave({ w: 120, h: 45, seed }), (g) => proveGrid(g, FEEL), { seed: 7 });
//   const baked = bakeScene({ grid, layers: stack.layers, stages: [gridStage({ ramp: ROCK, back: { ramp: WALL } })] });
//   const hero = createPlatformer(createMoverWorld(createTilemap(grid)), proof.start.x, proof.start.y, { feel: FEEL });
//   const pilot = createPilot(hero, proof.route);                      // ?demo=1: the run that was proven, tick for tick
//
// THE ROWS  '#' rock · '.' open · '-' one-way ledge · 'H' ladder · '/' '\' slopes · 'D' doorway (open) · 'S' spawn · 'E'
// exit. Read them with parseGrid(rows, GEN_LEGEND); S, E and D come out as grid.marks. `legend: { rock: 'r' }` on a
// generator writes your char instead (keys: GEN_CHARS). The same options and seed give the same rows. They also carry
// `seed` and `tries`: a try that comes out wrong is listed there with its reason. When none is left the call throws a
// GenError whose `tries` has the whole list, so nothing half made comes out.
//
// genCave({ w, h })  size in tiles. A cellular automaton, closed wherever a body does not fit, in one connected piece
//   seed 1 · fill .47: share of rock it starts from (.43 wide halls, .5 tight) · steps 5 rounds · birth 5, survive 4: rock
//   neighbours, of 8, at which air closes and rock stays · keep 'join' digs to every part, 'largest' keeps the biggest ·
//   rim 2 tiles of rock round it · room [2, 3] tiles: the smallest opening, for a body of 8 × 16 px ([3, 4] for 12 × 22)
//   · climb 4 tiles: the highest step without a ledge or a ladder (less than the hero's jump) · ladders .3: share of the
//   climbs that get a ladder where ledges would do · view 'side', or 'top' for bare rock and floor · tries 8
// genRooms({ w, h })  rooms joined as a tree, plus ways round; spawn and exit in the two that lie furthest apart
//   seed 1 · rooms 9 · size [6, 14] tiles (side view [9, 15]) · loops .15: extra links, as a share of the tree's · tries 8
//   furnish .6: how often a room gets pillars or cut corners (side view: a ledge or a block); 0 leaves them bare
//   view 'top': corridors `hall` 2 tiles wide · view 'side': storeys, doorways `hall` 3 tiles high (4 for a body of 12 × 30),
//   ladders through hatches, rooms tall [hall + 2, hall + 5] · rows.rooms [{ x, y, w, h, kind, depth, links }], rows.doors
//   [{ x, y, w, h, room }], in tiles: kind 'end' has one way in, depth counts rooms from the spawn
// wfc({ sample, w, h })  more of a sample you draw (wave function collapse): every n × n window of it is in the sample
//   n 3 (2 to 5; 4 ties a deck 5 wide to its post) · seed 1 · pin { S: [x, y] }: a char at that tile and nowhere else, [x]:
//   on the highest floor of the column, [[x, y], …]: at least at these · flip false: true adds the sample mirrored · edges
//   true: its borders stay borders · back 400: choices taken back per try before it is given up as a contradiction · tries 8
//   · legend: your chars, as for parseGrid
//   A face n tiles high in the sample can repeat to any height: keep walls under n. It knows windows, not ways through
// genProven(make, prove, { seed 1, tries 12, legend, traps })  make(seed), make(seed + 1) … until prove(grid) is ok and
//   has no holes → { rows, grid, proof, seed, tries } · traps true keeps levels with a pit nobody gets out of
//
// proveGrid(grid, feel, { from 'S', to 'E', body, map, avoid, tries 40 })  → { ok, route, start, goal, ticks, reach, holes }
//   The hero tries the moves out of every floor (walk off, jump a gap or a wall, hop to a ledge, drop through one, climb);
//   ok only when the pilot has walked the quickest chain of them from spawn to exit without getting stuck, slipping off or
//   a hop on the spot. Hand it what the page uses: its feel, and as `map` its createTilemap options (inset …). from, to: a
//   mark or { x, y } feet px · avoid [TILE.HAZARD]: kinds not to touch · tries: routes walked before it gives up
//   reach: per tile 0 · 1 stood on · 2 stood on, but no way on to the exit. holes [{ x, y, why }]: what is wrong and where
//   (a gap of 14 tiles where a jump crosses 10; every trap), also for levels drawn by hand
//   Cost at load: about 0.2 s for a cave of 120 × 45, a few ms for rooms. Rows and route are plain data: store them
// proveFloor(grid, { from, to, body { w 8, h 6 }, avoid })  → { ok, route, start, goal, reach, holes }: a flood fill of the
//   footprint. route: corners [x, y] (feet px), each leg swept free: steerTo(ctl, keys, ...route[i]) of phys/topdown.js
//
// gridStage({ ramp })  a bake stage for ANY grid; no tile repeats. ramp: colours dark → light, or { [material]: ramp }
//   body: its middle step · pattern (paint/form-material.js) instead of broken stones · form(shape) instead of worn lumps ·
//   edge 14 px of worked crust · deep 3 steps darker inside · soft 5, ragged 5 px off corners and undersides (0, 0 for what
//   was built) · back { ramp, body, pattern, form, open(x, y) }: the wall behind (view 'top': the floor), or holes in it · cap { ramp, amount .5 }:
//   moss, snow · hang [body, tip] colours · layer 'surface' · view 'top': walls with `face` 16 px, `tops`, `back` = the floor
//   ledge, ladder: your painter (pb, run { x, y, len, mat }, { solid(x, y), runs, seed, ctx }) for planks and rungs in the
//   ramp `wood` · behind: the look of [TILE.EMPTY, mat] tiles, { form, wobble 1, any field of a Material } · each of the
//   three also per material, { 2: … }, or false: the page draws it
//
// LIMITS. proveGrid knows what createPilot does on the grid: no wall jumps, swimming, riding decks or breaking tiles, so
// ok: false means "not found". gridStage leaves hazards, water and tiles that change to you. Nothing here runs per frame.

import { TILE, TILE_SIZE, DEFAULT_LEGEND, parseGrid, isSolidKind } from './grid.js';
import { maskSurface } from './bake.js';
import { makeRng, valueNoise, hash2, worleyInto, createCellSample } from '../core/rng.js';
import { takes } from '../core/options.js';
import { Z } from '../gfx/depth.js';
import { createTilemap } from '../phys/tilemap.js';
import { createMoverWorld, PLATFORMER_FEEL } from '../phys/mover.js';
import { createPlatformer, createPilot } from '../phys/platformer.js';
import { jumpArc } from '../phys/triggers.js';
import { rampAt } from '../paint/tone.js';
import { hangUnder } from '../paint/hang.js';
import {
  cornerChips, erodeEdge, edgeStep, reliefZ, capColumn, capOwner, capZone, shapeFn, shapeMask, shapeOp, shapeEdge, formFlat, formPlane, formRelief, paintSurface, patternOf, PAT,
} from '../paint/surface.js';

/** The chars the generators write; `legend: { … }` on any of them swaps single ones for your own. */
export const GEN_CHARS = Object.freeze({ rock: '#', open: '.', ledge: '-', ladder: 'H', up: '/', down: '\\', door: 'D', spawn: 'S', exit: 'E' });
/** What parseGrid must be told beyond its own defaults to read generated rows: the two slopes. */
export const GEN_LEGEND = Object.freeze({ '/': /** @type {[number, number]} */ ([TILE.SLOPE_R, 1]), '\\': /** @type {[number, number]} */ ([TILE.SLOPE_L, 1]) });

/**
 * @typedef {Partial<Record<keyof typeof GEN_CHARS, string>>} GenChars
 * @typedef {{ seed: number, ok: boolean, why: string }} GenTry   one attempt: the seed of the call (a generator's own attempts share it and draw other numbers), why it was thrown away
 * @typedef {string[] & { seed: number, tries: GenTry[] }} GenRows   ASCII rows for parseGrid(rows, GEN_LEGEND), with the attempts it took
 * @typedef {{ x: number, y: number, w: number, h: number, kind: 'start' | 'exit' | 'end' | 'hub' | 'room', depth: number, links: number[] }} GenRoom
 *   a room's open cells in tiles · kind: end = one way in, hub = three or more · depth: rooms from the start · links: indices of the rooms it opens to
 * @typedef {{ x: number, y: number, w: number, h: number, room: number }} GenDoor   the cells of one doorway, tiles, and the room it opens
 */

/** Thrown when no attempt made a level: `tries` lists every one with its reason. */
export class GenError extends Error {
  /** @param {string} message @param {GenTry[]} tries */
  constructor(message, tries) { super(message); this.name = 'GenError'; this.tries = tries; }
}

/** @param {string[]} rows @param {number} seed @param {GenTry[]} tries @returns {GenRows} */
const withTries = (rows, seed, tries) => Object.assign(rows, { seed, tries });

/** @param {string} who @param {number} w @param {number} h @param {number} min */
function checkSize(who, w, h, min) {
  if (!(Number.isInteger(w) && Number.isInteger(h) && w >= min && h >= min)) throw new Error(`${who}: w and h are whole tiles, ${min} or more (got ${w} × ${h})`);
}

// ================================================================================================
// Caves
// ================================================================================================

const AIR = 0, ROCK = 1, LEDGE = 2, LADDER = 3, UP = 4, DOWN = 5;

const GEN_CAVE_OPTIONS = takes('genCave', 'w h seed fill steps birth survive keep:join|largest view:top|side rim room climb ladders tries legend', '', { legend: 'down up rock open ledge ladder door spawn exit' });

/**
 * A CAVE from a cellular automaton: noise at density `fill`, `steps` rounds of "rock stays with `survive` rock
 * neighbours, air closes with `birth`", then every place the body does not fit is closed and what is left is one
 * connected cave with a spawn 'S' at its left end and an exit 'E' at the place farthest from it.
 * @param {{ w: number, h: number, seed?: number, fill?: number, steps?: number, birth?: number, survive?: number,
 *   keep?: 'join' | 'largest', view?: 'side' | 'top', rim?: number, room?: [number, number], climb?: number,
 *   ladders?: number, tries?: number, legend?: GenChars }} o
 * @returns {GenRows}
 */
export function genCave(o) {
  GEN_CAVE_OPTIONS(o);
  const w = o.w, h = o.h, seed = o.seed ?? 1, side = (o.view ?? 'side') === 'side', rim = Math.max(1, o.rim ?? 2);
  const room = o.room ?? (side ? [2, 3] : [2, 2]), n = Math.max(1, o.tries ?? 8);
  checkSize('genCave', w, h, 2 * rim + 8);
  /** @type {GenTry[]} */ const tries = [];
  for (let k = 0; k < n; k++) {
    const rng = makeRng(seed).fork(k);
    const c = caveCells(rng, w, h, rim, room, o, seed + k);
    const why = !c ? 'closed up: no opening the body fits' : placeEnds(c, w, h, side, room, rng, o);
    tries.push({ seed, ok: !why, why });
    if (c && !why) return withTries(toRows(c, w, h, { ...GEN_CHARS, ...o.legend }), seed, tries);
  }
  throw new GenError(`genCave: no cave in ${n} tries (seed ${seed}, fill ${o.fill ?? 0.47}): ${tries[n - 1].why}. A lower fill opens it up`, tries);
}

const SPAWN = 6, EXIT = 7, DOOR = 8;
const CODES = /** @type {const} */ (['open', 'rock', 'ledge', 'ladder', 'up', 'down', 'spawn', 'exit', 'door']);

/** @param {Uint8Array} c @param {number} w @param {number} h @param {Record<string, string>} chars */
function toRows(c, w, h, chars) {
  const ch = CODES.map((k) => chars[k]), rows = [];
  for (let y = 0; y < h; y++) { let s = ''; for (let x = 0; x < w; x++) s += ch[c[y * w + x]]; rows.push(s); }
  return rows;
}

/**
 * The automaton, then only what a block of `room` tiles fits through, its parts joined (or the largest kept).
 * @param {ReturnType<typeof makeRng>} rng @param {number} w @param {number} h @param {number} rim @param {number[]} room
 * @param {{ fill?: number, steps?: number, birth?: number, survive?: number, keep?: string }} o @param {number} nseed
 * @returns {Uint8Array | null}
 */
function caveCells(rng, w, h, rim, room, o, nseed) {
  const n = w * h, fill = o.fill ?? 0.47, birth = o.birth ?? 5, survive = o.survive ?? 4, [bw, bh] = room;
  let a = new Uint8Array(n).fill(ROCK), b = new Uint8Array(n).fill(ROCK);
  for (let y = rim; y < h - rim; y++) for (let x = rim; x < w - rim; x++) a[y * w + x] = rng() < fill ? ROCK : AIR;
  for (let s = o.steps ?? 5; s > 0; s--) {
    for (let y = rim; y < h - rim; y++) for (let x = rim; x < w - rim; x++) {
      const i = y * w + x, near = a[i - 1] + a[i + 1] + a[i - w] + a[i + w] + a[i - w - 1] + a[i - w + 1] + a[i + w - 1] + a[i + w + 1];
      b[i] = near >= (a[i] ? survive : birth) ? ROCK : AIR;
    }
    [a, b] = [b, a];
  }
  // rock thinner than two tiles goes: a one-tile spike or wall reads as a leftover, not as rock
  b.fill(AIR);
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) { const i = y * w + x; if (a[i] && a[i + 1] && a[i + w] && a[i + w + 1]) b[i] = b[i + 1] = b[i + w] = b[i + w + 1] = ROCK; }
  a = b;
  // the places the block fits (by its top-left tile), in connected parts
  const X1 = w - rim - bw, Y1 = h - rim - bh, part = new Int32Array(n);
  for (let y = rim; y <= Y1; y++) for (let x = rim; x <= X1; x++) {
    let ok = true;
    for (let j = 0; ok && j < bh; j++) for (let i = 0; i < bw; i++) if (a[(y + j) * w + x + i]) { ok = false; break; }
    if (ok) part[y * w + x] = -1;
  }
  /** @type {number[][]} */ const parts = [];
  for (let i = 0; i < n; i++) if (part[i] === -1) {
    const id = parts.length + 1, q = [i];
    part[i] = id;
    for (let k = 0; k < q.length; k++) for (const m of [q[k] - 1, q[k] + 1, q[k] - w, q[k] + w]) if (part[m] === -1) { part[m] = id; q.push(m); }
    parts.push(q);
  }
  if (!parts.length) return null;
  const order = parts.map((_, i) => i).sort((p, q) => parts[q].length - parts[p].length || p - q);
  const out = new Uint8Array(n).fill(ROCK), main = new Uint8Array(n);
  const take = (/** @type {number} */ i) => { main[i] = 1; for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) out[i + y * w + x] = AIR; };
  parts[order[0]].forEach(take);
  if ((o.keep ?? 'join') !== 'join') return out;
  // dig to the other parts, the nearest first: the block's cheapest way through the rock, level ground before a shaft
  const left = new Set(order.slice(1).filter((p) => parts[p].length >= 12).map((p) => p + 1));
  while (left.size) {
    const cost = new Int32Array(n).fill(1 << 30), from = new Int32Array(n).fill(-1);
    /** @type {number[][]} */ const bucket = [[]];
    for (let i = 0; i < n; i++) if (main[i]) { cost[i] = 0; bucket[0].push(i); }
    let hit = -1;
    for (let c = 0; c < bucket.length && hit < 0; c++) for (const i of bucket[c] ?? []) {
      if (cost[i] !== c) continue;
      if (left.has(part[i])) { hit = i; break; }
      const x = i % w, y = (i / w) | 0;
      for (let d = 0; d < 4; d++) {
        const nx = x + (d === 0 ? 1 : d === 1 ? -1 : 0), ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
        if (nx < rim || ny < rim || nx > X1 || ny > Y1) continue;
        const m = ny * w + nx, e = c + (d < 2 ? 2 : 4) + Math.floor(valueNoise(nx * 0.23, ny * 0.23, nseed + 5) * 6);
        if (e < cost[m]) { cost[m] = e; from[m] = i; (bucket[e] ??= []).push(m); }
      }
    }
    if (hit < 0) break;
    left.delete(part[hit]);
    parts[part[hit] - 1].forEach(take);
    for (let i = from[hit]; i >= 0 && !main[i]; i = from[i]) take(i);
  }
  return out;
}

/**
 * The tile questions of a cell map: what holds a foot, what lets a body through, where a body `tall` tiles high stands.
 * @param {Uint8Array} c @param {number} w @param {number} h @param {number} tall
 */
function tileAsk(c, w, h, tall) {
  const at = (/** @type {number} */ x, /** @type {number} */ y) => (x < 0 || y < 0 || x >= w || y >= h ? ROCK : c[y * w + x]);
  /** is there room for the body over this tile? @param {number} x @param {number} y */
  const open = (x, y) => { for (let j = 0; j < tall; j++) if (at(x, y - j) === ROCK) return false; return true; };
  const holds = (/** @type {number} */ x, /** @type {number} */ y) => { const k = at(x, y); return k === ROCK || k === LEDGE || (k === LADDER && at(x, y - 1) !== LADDER); };
  /** the row the feet come down to in this column @param {number} x @param {number} y */
  const land = (x, y) => { while (y < h - 1 && !holds(x, y + 1)) y++; return y; };
  return { at, open, holds, land, stand: (/** @type {number} */ x, /** @type {number} */ y) => holds(x, y + 1) && open(x, y) };
}

/**
 * Set the ends of a cave: the spawn at the leftmost level place, the exit at the level place that takes the most steps
 * to get to. A side view first gets its floors linked (linkFloors) and its one-tile steps turned into slopes.
 * @param {Uint8Array} c @param {number} w @param {number} h @param {boolean} side @param {number[]} room
 * @param {ReturnType<typeof makeRng>} rng @param {{ climb?: number, ladders?: number }} o @returns {string} why it failed, '' = done
 */
function placeEnds(c, w, h, side, room, rng, o) {
  const climb = Math.max(2, o.climb ?? 4), tall = Math.max(1, room[1] - 1), wide = Math.max(1, room[0] - 1);
  if (side) { linkFloors(c, w, h, room, rng, climb, o.ladders ?? 0.3); slopeSteps(c, w, h, tall); }
  const steps = side ? sideSteps(c, w, h, tall, climb) : topSteps(c, w, h), { at, stand } = tileAsk(c, w, h, tall);
  const level = (/** @type {number} */ i) => {
    const x = i % w, y = (i / w) | 0;
    if (!side) return true;
    for (let d = -wide; d <= wide; d++) if (at(x + d, y) !== AIR || at(x + d, y + 1) !== ROCK || !stand(x + d, y)) return false;
    return true;
  };
  let from = -1;
  for (let x = 1; x < w - 1 && from < 0; x++) for (let y = h - 2; y > 0; y--) if (at(x, y) === AIR && level(y * w + x)) { from = y * w + x; break; }
  if (from < 0) return 'no level place to start on';
  const far = new Int32Array(w * h).fill(-1), q = [from];
  let to = from;
  far[from] = 0;
  for (let k = 0; k < q.length; k++) steps(q[k], (m) => { if (far[m] < 0) { far[m] = far[q[k]] + 1; q.push(m); if (level(m)) to = m; } });
  if (far[to] < w / 4) return `the longest way through is only ${far[to]} tiles`;
  c[from] = SPAWN; c[to] = EXIT;
  return '';
}

/**
 * Side view: make every floor reachable from every other. A LIP is the end of a floor beside a drop. A drop no deeper
 * than `climb` is a way both down and up (a jump); a deeper one is a way down only, so the shallowest of them that
 * still part two floors get ledges to jump up by, or a ladder where ledges would close the shaft. That is a minimum
 * spanning tree of the floors: no pit without a way out, and no ladder that is not needed.
 * @param {Uint8Array} c @param {number} w @param {number} h @param {number[]} room @param {ReturnType<typeof makeRng>} rng
 * @param {number} climb @param {number} ladders
 */
function linkFloors(c, w, h, room, rng, climb, ladders) {
  const { at, open, land, stand } = tileAsk(c, w, h, Math.max(1, room[1] - 1)), n = w * h, pass = room[0], out = pass > 2 ? 1 : 0;
  const up = new Int32Array(n);
  for (let i = 0; i < n; i++) up[i] = i;
  const root = (/** @type {number} */ i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  /** @type {{ x: number, y: number, s: number, yb: number, d: number }[]} */ const lips = [];
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (stand(x, y)) for (let s = -1; s <= 1; s += 2) {
    if (!open(x + s, y)) continue;
    const yb = land(x + s, y);
    if (yb - y <= 1) up[root(y * w + x)] = root(yb * w + x + s); else lips.push({ x, y, s, yb, d: yb - y });
  }
  lips.sort((p, q) => p.d - q.d || p.x - q.x || p.y - q.y || p.s - q.s);
  for (const L of lips) {
    const A = root(L.y * w + L.x), B = root(L.yb * w + L.x + L.s), x0 = L.x + L.s;
    if (A === B) continue;
    up[A] = B;
    if (L.d <= climb) continue;
    // ledges at even heights under the lip, each leaving the shaft open beside it
    const k = Math.ceil(L.d / climb) - 1;
    /** @type {number[][]} */ const plan = [];
    let ok = k <= 3 && rng() >= ladders;
    for (let q = 1; ok && q <= k; q++) {
      const r = L.y + Math.round((q * L.d) / (k + 1)) + 1;
      let free = 0, back = 0;
      while (free < 8 && at(x0 + L.s * free, r) === AIR && open(x0 + L.s * free, r - 1)) free++;
      if (free < pass + 2) { ok = false; break; }
      while (back < 4 && at(x0 - L.s * (back + 1), r) === AIR) back++;          // the wall may fall back under the lip: reach it
      if (back === 4) back = 0;
      plan.push([x0 - L.s * back, r, Math.min(free - pass, 2 + rng.int(0, 2)) + back]);
    }
    if (ok) {
      for (const [x, r, len] of plan) for (let q = 0; q < len; q++) { c[r * w + x + L.s * q] = LEDGE; up[root((r - 1) * w + x + L.s * q)] = root(B); }
      continue;
    }
    // a ladder beside the lip; one tile further out, over a landing, when the body is wider than a tile
    const xl = at(x0 + out * L.s, L.y + 1) === AIR ? x0 + out * L.s : x0, foot = land(xl, L.y);
    if (xl !== x0) c[(L.y + 1) * w + x0] = LEDGE;
    for (let r = L.y + 1; r <= foot; r++) c[r * w + xl] = LADDER;
  }
  // two ladders side by side are one where both go: the taller sets down on a landing at the head of the shorter
  for (let again = true; again;) {
    again = false;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 2; x++) if (at(x, y) === LADDER && at(x + 1, y) === LADDER && (at(x, y - 1) !== LADDER || at(x + 1, y - 1) !== LADDER)) {
      const cut = at(x, y - 1) === LADDER ? x : x + 1, stay = cut === x ? x + 1 : x;      // the head of `stay` is on this row: the other ends here
      c[y * w + cut] = LEDGE;
      for (let r = y + 1; at(cut, r) === LADDER && at(stay, r) === LADDER; r++) c[r * w + cut] = AIR;
      again = true;
    }
  }
}

/** A step one tile high becomes a slope where a body fits over it: walked, not hopped. @param {Uint8Array} c @param {number} w @param {number} h @param {number} tall */
function slopeSteps(c, w, h, tall) {
  const { at, open } = tileAsk(c, w, h, tall + 1);
  for (let y = 2; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    if (at(x, y) !== AIR || at(x, y + 1) !== ROCK) continue;
    const s = at(x + 1, y) === ROCK && at(x + 1, y - 1) === AIR && at(x - 1, y) === AIR ? 1 : at(x - 1, y) === ROCK && at(x - 1, y - 1) === AIR && at(x + 1, y) === AIR ? -1 : 0;
    if (s && (at(x - s, y + 1) === ROCK || at(x - s, y + 2) === ROCK) && open(x, y) && open(x - s, y) && at(x + s, y - tall) !== ROCK) c[y * w + x] = s > 0 ? UP : DOWN;
  }
}

/**
 * The steps a body can take on a side-view map, a tile at a time (a whole-tile model: the proof plays the real thing).
 * @param {Uint8Array} c @param {number} w @param {number} h @param {number} tall @param {number} climb
 */
function sideSteps(c, w, h, tall, climb) {
  const { at, open, land, stand } = tileAsk(c, w, h, tall);
  return (/** @type {number} */ i, /** @type {(m: number) => void} */ go) => {
    const x = i % w, y = (i / w) | 0;
    for (let s = -1; s <= 1; s += 2) {
      if (open(x + s, y)) { const yb = land(x + s, y); if (yb < h - 1) go(yb * w + x + s); }
      for (let d = 1; d <= climb && open(x, y - d); d++) if (stand(x + s, y - d)) { go((y - d) * w + x + s); break; }     // up beside a wall and onto it
    }
    for (let d = 1; d <= climb && open(x, y - d); d++) if (at(x, y - d + 1) === LEDGE && stand(x, y - d)) go((y - d) * w + x);
    let r = y;
    while (at(x, r) === LADDER) r--;
    if (r < y && stand(x, r)) go(r * w + x);
    r = y + 1;
    while (at(x, r) === LADDER) r++;
    if (r > y + 1) go((r - 1) * w + x);
  };
}

/** The four ways of a top-down map. @param {Uint8Array} c @param {number} w @param {number} h */
function topSteps(c, w, h) {
  return (/** @type {number} */ i, /** @type {(m: number) => void} */ go) => {
    const x = i % w, y = (i / w) | 0;
    if (x > 0 && c[i - 1] !== ROCK) go(i - 1);
    if (x < w - 1 && c[i + 1] !== ROCK) go(i + 1);
    if (y > 0 && c[i - w] !== ROCK) go(i - w);
    if (y < h - 1 && c[i + w] !== ROCK) go(i + w);
  };
}

// ================================================================================================
// Rooms
// ================================================================================================

const GEN_ROOMS_OPTIONS = takes('genRooms', 'w h seed view:top|side rooms size tall loops hall furnish tries legend', '', { legend: 'down up rock open ledge ladder door spawn exit' });

/**
 * ROOMS AND CORRIDORS: rooms joined as a tree (every room can be reached) and a share of extra links on top (ways
 * round). The spawn and the exit are in the two rooms that lie furthest apart. The rows also carry `rooms` and `doors`.
 * `hall` is the way a body has between rooms: the width of a corridor from above, the height of a doorway from the side
 * (given, it is kept clear over steps and blocks too). `tall: [n, n]` keeps the floors of a storey level. `furnish` only
 * changes what stands in the rooms: the same seed gives the same rooms, doors and ways at any value. At 0 they are empty,
 * for things of your own: rows.rooms says where.
 * @param {{ w: number, h: number, seed?: number, view?: 'top' | 'side', rooms?: number, size?: [number, number],
 *   tall?: [number, number], loops?: number, hall?: number, furnish?: number, tries?: number, legend?: GenChars }} o
 * @returns {GenRows & { rooms: GenRoom[], doors: GenDoor[] }}
 */
export function genRooms(o) {
  GEN_ROOMS_OPTIONS(o);
  const { w, h } = o, seed = o.seed ?? 1, n = Math.max(1, o.tries ?? 8), side = o.view === 'side', want = Math.max(2, o.rooms ?? 9);
  const size = /** @type {[number, number]} */ (o.size ?? (side ? [9, 15] : [6, 14]));
  const hall = Math.max(1, o.hall ?? (side ? 3 : 2)), tall = o.tall ?? [hall + 2, hall + 5], loops = o.loops ?? 0.15, furnish = o.furnish ?? 0.6;
  checkSize('genRooms', w, h, size[0] + 4);
  if (side && o.hall && tall[0] < hall) throw new Error(`genRooms: rooms ${tall[0]} tiles tall are lower than their doorways (hall ${hall})`);
  /** @type {GenTry[]} */ const tries = [];
  for (let k = 0; k < n; k++) {
    const rng = makeRng(seed).fork(k), c = new Uint8Array(w * h).fill(ROCK);
    const R = side ? sideRooms(c, w, h, rng, want, size, tall, loops, hall, o.hall ? hall : 0, furnish) : topRooms(c, w, h, rng, want, size, loops, hall, furnish);
    const why = typeof R === 'string' ? R : '';
    tries.push({ seed, ok: !why, why });
    if (typeof R === 'string') continue;
    // the two rooms furthest apart, by rooms passed
    const steps = (/** @type {number} */ from) => { const d = R.rooms.map(() => -1), q = [from]; d[from] = 0; for (const i of q) for (const j of R.rooms[i].links) if (d[j] < 0) { d[j] = d[i] + 1; q.push(j); } return d; };
    const last = (/** @type {number[]} */ d) => d.indexOf(Math.max(...d)), a = last(steps(0)), depth = steps(a), b = last(depth);
    R.rooms.forEach((r, i) => { r.depth = depth[i]; r.kind = i === a ? 'start' : i === b ? 'exit' : r.links.length === 1 ? 'end' : r.links.length > 2 ? 'hub' : 'room'; });
    for (const [i, code] of [[a, SPAWN], [b, EXIT]]) {
      const r = R.rooms[i], y = side ? r.y + r.h - 1 : r.y + (r.h >> 1);
      let x = r.x + (r.w >> 1);
      for (let d = 0; d < r.w; d++) { const u = x + (d & 1 ? (d + 1) >> 1 : -(d >> 1)); if (u >= r.x && u < r.x + r.w && c[y * w + u] === AIR && (!side || c[(y + 1) * w + u] === ROCK)) { x = u; break; } }
      c[y * w + x] = code;
    }
    return Object.assign(withTries(toRows(c, w, h, { ...GEN_CHARS, ...o.legend }), seed, tries), R);
  }
  throw new GenError(`genRooms: no plan in ${n} tries (seed ${seed}): ${tries[n - 1].why}. Fewer rooms, a smaller size or a bigger level`, tries);
}

/** @typedef {{ rooms: GenRoom[], doors: GenDoor[] }} RoomPlan */
/** @param {number} x @param {number} y @param {number} w @param {number} h @returns {GenRoom} */
const roomOf = (x, y, w, h) => ({ x, y, w, h, kind: 'room', depth: 0, links: [] });

/**
 * Which rooms open to which: a minimum spanning tree over `cost` (Infinity = these two cannot), then loops × (its links)
 * more, drawn from the cheapest pairs left.
 * @param {number} n @param {(i: number, j: number) => number} cost @param {number} loops @param {ReturnType<typeof makeRng>} rng
 * @returns {[number, number][] | null} null when some room cannot be joined
 */
function linkRooms(n, cost, loops, rng) {
  /** @type {[number, number][]} */ const links = [];
  const inn = new Set([0]);
  while (inn.size < n) {
    let best = Infinity, a = 0, b = 0;
    for (const i of inn) for (let j = 0; j < n; j++) if (!inn.has(j) && cost(i, j) < best) { best = cost(i, j); a = i; b = j; }
    if (best === Infinity) return null;
    inn.add(b); links.push([a, b]);
  }
  /** @type {[number, number, number][]} */ const spare = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (cost(i, j) < Infinity && !links.some(([a, b]) => (a === i && b === j) || (a === j && b === i))) spare.push([cost(i, j), i, j]);
  spare.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
  for (let m = Math.round(loops * (n - 1)); m > 0 && spare.length; m--) { const [s] = spare.splice(rng.int(0, Math.min(spare.length, 2 * m + 2) - 1), 1); links.push([s[1], s[2]]); }
  return links;
}

/**
 * Seen from above: rooms scattered with walls between them, corridors `hall` tiles wide dug along the cheapest way that
 * keeps off the other rooms, a door where a corridor breaks a room's wall.
 * @param {Uint8Array} c @param {number} w @param {number} h @param {ReturnType<typeof makeRng>} rng @param {number} want
 * @param {number[]} size @param {number} loops @param {number} hall @param {number} furnish @returns {RoomPlan | string}
 */
function topRooms(c, w, h, rng, want, size, loops, hall, furnish) {
  /** @type {GenRoom[]} */ const rooms = [];
  const gap = hall + 2;                                     // a corridor and a wall on each side of it fit between any two
  for (let t = 0; t < want * 60 && rooms.length < want; t++) {
    const big = size[1] - Math.floor(((size[1] - size[0]) * t) / (want * 60));      // what does not fit gets smaller
    const rw = rng.int(size[0], big), rh = rng.int(Math.max(3, Math.round(size[0] * 0.7)), Math.max(3, Math.round(big * 0.7)));
    if (rw + 4 > w || rh + 4 > h) continue;
    const x = rng.int(2, w - 2 - rw), y = rng.int(2, h - 2 - rh);
    if (rooms.every((r) => x >= r.x + r.w + gap || r.x >= x + rw + gap || y >= r.y + r.h + gap || r.y >= y + rh + gap)) rooms.push(roomOf(x, y, rw, rh));
  }
  if (rooms.length < want) return `${rooms.length} of ${want} rooms fit`;
  const owner = new Int16Array(w * h);                      // room + 1 inside a room, −(room + 1) on its wall
  rooms.forEach((r, i) => { for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) { const inside = x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h; owner[y * w + x] = inside ? i + 1 : -(i + 1); if (inside) c[y * w + x] = AIR; } });
  const mid = (/** @type {GenRoom} */ r) => [r.x + r.w / 2, r.y + r.h / 2];
  const links = linkRooms(want, (i, j) => { const [ax, ay] = mid(rooms[i]), [bx, by] = mid(rooms[j]); return Math.abs(ax - bx) + Math.abs(ay - by); }, loops, rng);
  if (!links) return 'the rooms cannot be joined';
  for (const [a, b] of links) {
    if (!digHall(c, owner, w, h, rooms, a, b, hall)) return `no way for a corridor between rooms ${a} and ${b}`;
    rooms[a].links.push(b); rooms[b].links.push(a);
  }
  // pillars and cut corners, so that a big room is not a bare box
  rooms.forEach((r) => {
    const put = (/** @type {number} */ x, /** @type {number} */ y) => { c[y * w + x] = ROCK; };
    if (r.w >= 9 && r.h >= 7 && rng.chance(furnish)) for (const x of [r.x + 2, r.x + r.w - 3]) for (const y of [r.y + 2, r.y + r.h - 3]) put(x, y);
    else if (r.w >= 7 && r.h >= 6 && rng.chance(furnish)) for (const [x, y] of [[r.x, r.y], [r.x + r.w - 1, r.y], [r.x, r.y + r.h - 1], [r.x + r.w - 1, r.y + r.h - 1]]) {
      if ([[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].filter(([u, v]) => c[v * w + u] !== ROCK).length === 2) put(x, y);      // not where a corridor comes in
    }
  });
  // doors: runs of open cells in a room's wall
  /** @type {GenDoor[]} */ const doors = [];
  rooms.forEach((r, i) => {
    for (const [x0, y0, dx, dy, n] of [[r.x, r.y - 1, 1, 0, r.w], [r.x, r.y + r.h, 1, 0, r.w], [r.x - 1, r.y, 0, 1, r.h], [r.x + r.w, r.y, 0, 1, r.h]]) for (let k = 0; k < n; k++) {
      let m = k;
      while (m < n && c[(y0 + dy * m) * w + x0 + dx * m] !== ROCK) c[(y0 + dy * m) * w + x0 + dx * m++] = DOOR;
      if (m > k) doors.push({ x: x0 + dx * k, y: y0 + dy * k, w: dx ? m - k : 1, h: dy ? m - k : 1, room: i });
      k = m;
    }
  });
  return { rooms, doors };
}

/**
 * Dig one corridor: a block hall × hall tiles pushed from room a to room b along the cheapest way (rock 3 a tile, an
 * old corridor 1, a turn 6, along a room's wall 12 more, through another room 40).
 * @param {Uint8Array} c @param {Int16Array} owner @param {number} w @param {number} h @param {GenRoom[]} rooms @param {number} a @param {number} b @param {number} hall
 */
function digHall(c, owner, w, h, rooms, a, b, hall) {
  const N = w * h * 4, cost = new Int32Array(N).fill(1 << 30), from = new Int32Array(N).fill(-1), A = rooms[a], B = rooms[b];
  /** @type {number[][]} */ const bucket = [[]];
  const inside = (/** @type {GenRoom} */ r, /** @type {number} */ x, /** @type {number} */ y) => x >= r.x && y >= r.y && x + hall <= r.x + r.w && y + hall <= r.y + r.h;
  const price = (/** @type {number} */ x, /** @type {number} */ y) => {
    let p = 0, walls = 0, other = false;
    for (let j = 0; j < hall; j++) for (let i = 0; i < hall; i++) {
      const q = (y + j) * w + x + i, k = owner[q], r = Math.abs(k) - 1;
      p = Math.max(p, c[q] === ROCK ? 3 : 1);
      if (k > 0 && r !== a && r !== b) other = true;
      if (k < 0) walls++;
    }
    return p + (other ? 40 : 0) + (walls > hall ? 12 : 0);
  };
  for (let y = A.y; y + hall <= A.y + A.h; y++) for (let x = A.x; x + hall <= A.x + A.w; x++) for (let d = 0; d < 4; d++) { const i = (y * w + x) * 4 + d; cost[i] = 0; bucket[0].push(i); }
  for (let v = 0; v < bucket.length; v++) for (const i of bucket[v] ?? []) {
    if (cost[i] !== v) continue;
    const p = i >> 2, d = i & 3, x = p % w, y = (p / w) | 0;
    if (inside(B, x, y)) {
      for (let q = i; q >= 0; q = from[q]) { const u = (q >> 2) % w, t = ((q >> 2) / w) | 0; for (let j = 0; j < hall; j++) for (let k = 0; k < hall; k++) if (c[(t + j) * w + u + k] === ROCK) c[(t + j) * w + u + k] = AIR; }
      return true;
    }
    for (let e = 0; e < 4; e++) {
      const nx = x + (e === 0 ? 1 : e === 1 ? -1 : 0), ny = y + (e === 2 ? 1 : e === 3 ? -1 : 0);
      if (nx < 2 || ny < 2 || nx + hall > w - 2 || ny + hall > h - 2) continue;
      const m = (ny * w + nx) * 4 + e, t = v + price(nx, ny) + (e === d || v === 0 ? 0 : 6);
      if (t < cost[m]) { cost[m] = t; from[m] = i; (bucket[t] ??= []).push(m); }
    }
  }
  return false;
}

/**
 * Seen from the side: storeys of rooms, a passage `hall` tiles high through the wall between neighbours (steps inside the
 * lower room when the floors differ), a ladder through a hatch between a room and the one under it, a ledge or a block
 * in a room that is big enough. `clear`: tiles that steps and blocks must leave free over them (0 = not asked for).
 * @param {Uint8Array} c @param {number} w @param {number} h @param {ReturnType<typeof makeRng>} rng @param {number} want
 * @param {number[]} size @param {number[]} tall @param {number} loops @param {number} hall @param {number} clear @param {number} furnish
 * @returns {RoomPlan | string}
 */
function sideRooms(c, w, h, rng, want, size, tall, loops, hall, clear, furnish) {
  const cw = size[1] + 3, ch = tall[1] + 3, cols = Math.floor((w - 1) / cw), rows = Math.floor((h - 1) / ch);
  if (cols * rows < want) return `${cols} × ${rows} places for ${want} rooms`;
  const ox = (w - cols * cw + 1) >> 1, oy = (h - rows * ch + 1) >> 1, raise = clear ? Math.min(2, tall[0] - clear) : 2;      // most two floors differ by
  const foot = Math.max(1, clear >> 1);                     // level tiles a body this tall needs inside a doorway (its head is still under the lintel) and beside a ladder
  // which places hold a room: a patch grown from one of them
  /** @type {number[]} */ const place = [rng.int(0, cols * rows - 1)];
  while (place.length < want) {
    const p = rng.pick(place), i = p % cols, j = (p / cols) | 0, [di, dj] = rng.pick([[1, 0], [-1, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]);
    const u = i + di, v = j + dj;
    if (u >= 0 && v >= 0 && u < cols && v < rows && !place.includes(v * cols + u)) place.push(v * cols + u);
  }
  place.sort((p, q) => p - q);
  const rooms = place.map((p) => {
    const i = p % cols, j = (p / cols) | 0, rw = rng.int(size[0], size[1]), rh = rng.int(tall[0], tall[1]), x0 = ox + i * cw, mid = x0 + (cw >> 1);
    // every room of a column holds its middle, so that a ladder can go between any two
    const lo = Math.max(x0 + 1, mid + 4 - rw), hi = Math.min(x0 + cw - 2 - rw, mid - 4), floor = oy + (j + 1) * ch - 3 - rng.int(0, Math.min(raise, tall[1] - rh));
    return roomOf(rng.int(Math.min(lo, hi), hi), floor - rh + 1, rw, rh);
  });
  for (const r of rooms) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) c[y * w + x] = AIR;
  const beside = (/** @type {number} */ a, /** @type {number} */ b) => { const p = place[a], q = place[b]; return Math.abs(p - q) === 1 && ((p / cols) | 0) === ((q / cols) | 0) ? 1 : Math.abs(p - q) === cols ? 2 : 0; };
  const mood = makeRng(rng.int(0, 1 << 30));
  const weight = rooms.map(() => rooms.map(() => mood()));
  const links = linkRooms(want, (i, j) => { const k = beside(i, j), a = Math.min(i, j), b = Math.max(i, j); return k ? (k === 2 ? 0.4 : 0) + weight[a][b] : Infinity; }, loops, rng);
  if (!links) return 'the rooms cannot be joined';
  const busy = rooms.map((r) => new Uint8Array(r.w));       // columns that steps, hatches and ladders use
  const floorOf = (/** @type {GenRoom} */ r) => r.y + r.h - 1;
  /** @type {GenDoor[]} */ const doors = [];
  for (const [p, q] of links) {
    const a = Math.min(p, q), b = Math.max(p, q), A = rooms[a], B = rooms[b];
    A.links.push(b); B.links.push(a);
    if (beside(a, b) === 1) {                               // A is on the left
      const f = Math.min(floorOf(A), floorOf(B));
      for (let x = A.x + A.w; x < B.x; x++) for (let y = f - hall + 1; y <= f; y++) c[y * w + x] = x === A.x + A.w || x === B.x - 1 ? DOOR : AIR;
      doors.push({ x: A.x + A.w, y: f - hall + 1, w: 1, h: hall, room: a }, { x: B.x - 1, y: f - hall + 1, w: 1, h: hall, room: b });
      for (const [r, i, s] of /** @type {[GenRoom, number, number][]} */ ([[A, a, -1], [B, b, 1]])) {
        const lift = floorOf(r) - f, x0 = s < 0 ? r.x + r.w - 1 : r.x;
        for (let k = 0; k < lift + foot; k++) busy[i][x0 + s * k - r.x] = 1;
        for (let k = 0; k < lift; k++) for (let y = 0; y < lift - k; y++) c[(floorOf(r) - y) * w + x0 + s * k] = ROCK;
      }
    }
  }
  for (const [p, q] of links) {
    const a = Math.min(p, q), b = Math.max(p, q), A = rooms[a], B = rooms[b];
    if (beside(a, b) !== 2) continue;                       // A is above B: a ladder where neither has a step, a hatch in A's floor
    const spots = [];
    for (let x = Math.max(A.x, B.x) + foot; x < Math.min(A.x + A.w, B.x + B.w) - foot; x++) if ([-1, 0, 1].every((d) => !busy[a][x + d - A.x] && !busy[b][x + d - B.x])) spots.push(x);
    if (!spots.length) return `no place for a ladder between rooms ${a} and ${b}`;
    const x = spots[rng.chance(0.5) ? 0 : spots.length - 1], top = floorOf(A) + 1;      // to one side: another one may have to fit
    for (let d = -1; d <= 1; d++) { busy[a][x + d - A.x] = busy[b][x + d - B.x] = 1; for (let y = top; y < B.y; y++) c[y * w + x + d] = AIR; }
    c[top * w + x - 1] = c[top * w + x + 1] = LEDGE;
    for (let y = top; y <= floorOf(B); y++) c[y * w + x] = LADDER;
  }
  const spare = rng.fork(1);                                // (a stream of its own: the draws below stay where they were)
  rooms.forEach((r, i) => {                                 // something to stand on in the bigger ones: every tall room at 0.6 and up
    const f = floorOf(r), len = rng.int(3, 5), block = rng.int(2, 3), up = Math.min(rng.int(1, 2), clear ? r.h - clear : 2);
    const fits = (/** @type {number} */ n) => { const l = []; for (let k = 1; k + n < r.w; k++) if (busy[i].subarray(k, k + n).every((v) => !v)) l.push(r.x + k); return l; };
    if (r.h >= hall + 4) { const l = spare.chance(furnish / 0.6) ? fits(len) : []; if (l.length) { const x = rng.pick(l); for (let k = 0; k < len; k++) c[(f - 3) * w + x + k] = LEDGE; } }
    else if (r.w >= 9 && rng.chance(furnish)) { const l = fits(block + 2); if (l.length) { const x = rng.pick(l) + 1; for (let k = 0; k < block; k++) for (let y = 0; y < up; y++) c[(f - y) * w + x + k] = ROCK; } }
  });
  slopeSteps(c, w, h, Math.max(2, clear - 1));
  return { rooms, doors };
}

// ================================================================================================
// Wave function collapse
// ================================================================================================

/** @typedef {[number, number] | [number]} PinPlace   a tile [x, y], or a column [x]: its highest floor */
const WFC_OPTIONS = takes('wfc', 'sample w h n seed tries back pin flip edges legend');

/**
 * MORE OF A SAMPLE (wave function collapse, the overlapping model): every n × n window of the result occurs in the
 * sample, about as often as it does there. The sample's edges are learned too: what lies along its bottom row lies
 * along the bottom of the result.
 * A window that no longer fits anywhere is a CONTRADICTION. The last choices are taken back and made again, up to
 * `back` times; then the try is given up and the next one draws other numbers from the same seed. `rows.tries` lists every try with
 * the place and the reason; when none is left it throws a GenError with the same list.
 * A PIN puts a char where you say: `S: [x, y]` there and nowhere else (a start, a boss, the one door), `S: [x]` on the
 * highest floor of that column, and a list of such places, `'=': [[0, 4], [59, 9]]`, at least there (roads, rivers and
 * wires that must come in at a given side; three keys). A char the sample does not have is laid over an open tile.
 * @param {{ sample: readonly string[], w: number, h: number, n?: number, seed?: number, tries?: number, back?: number,
 *   pin?: Record<string, PinPlace | PinPlace[]>, flip?: boolean, edges?: boolean, legend?: Readonly<Record<string, readonly [number, number]>> }} o
 * @returns {GenRows}
 */
export function wfc(o) {
  WFC_OPTIONS(o);
  const { w, h } = o, n = o.n ?? 3, seed = o.seed ?? 1, tries = Math.max(1, o.tries ?? 8), ring = (o.edges ?? true) ? 1 : 0;
  checkSize('wfc', w, h, n);
  if (!Number.isInteger(n) || n < 2 || n > 5) throw new Error(`wfc: n is 2 to 5 tiles (got ${n})`);
  const M = windows(o.sample, n, ring, !!o.flip), W = w + 2 * ring, H = h + 2 * ring, aw = W - n + 1, ah = H - n + 1;
  const { P, words, codes, chars } = M;

  // what each place may start with: windows that hang over the edge exactly where the place does, and the pins
  const start = new Uint32Array(aw * ah * words);
  /** @type {{ ch: string, x: number, y?: number, code: number, sole: boolean }[]} */ const all = [];
  for (const [ch, at] of Object.entries(o.pin ?? {})) {
    const list = /** @type {PinPlace[]} */ (at.length && !Array.isArray(at[0]) ? [at] : at);
    for (const [x, y] of list) {
      if (!(x >= 0 && (y ?? 0) >= 0 && x < w && (y ?? 0) < h)) throw new Error(`wfc: the pin '${ch}' is outside ${w} × ${h}`);
      all.push({ ch, x: x + ring, y: y === undefined ? y : y + ring, code: chars.indexOf(ch), sole: list !== at });
    }
  }
  const pins = /** @type {{ ch: string, x: number, y: number, code: number, sole: boolean }[]} */ (all.filter((q) => q.y !== undefined));
  const legend = /** @type {Record<string, readonly [number, number]>} */ ({ ...DEFAULT_LEGEND, ...GEN_LEGEND, ...(o.legend ?? {}) }), solid = (/** @type {string} */ ch) => !!legend[ch] && isSolidKind(legend[ch][0]);
  const isOpen = chars.map((ch, i) => i > 0 && !solid(ch));
  const sole = new Set(pins.filter((q) => q.sole && q.code > 0).map((q) => q.code));      // chars that stand at their pin and nowhere else
  for (let ay = 0; ay < ah; ay++) for (let ax = 0; ax < aw; ax++) {
    const near = pins.filter((q) => q.x >= ax && q.x < ax + n && q.y >= ay && q.y < ay + n);
    for (let p = 0; p < P; p++) {
      let ok = near.every((q) => { const c = codes[p * n * n + (q.y - ay) * n + q.x - ax]; return q.code > 0 ? c === q.code : isOpen[c]; });
      for (let j = 0; ok && j < n; j++) for (let i = 0; ok && i < n; i++) {
        const x = ax + i, y = ay + j, c = codes[p * n * n + j * n + i];
        if ((c === 0) !== (ring > 0 && (x === 0 || y === 0 || x === W - 1 || y === H - 1))) ok = false;
        else if (sole.has(c) && !near.some((q) => q.code === c && q.x === x && q.y === y)) ok = false;
      }
      if (ok) start[(ay * aw + ax) * words + (p >> 5)] |= 1 << (p & 31);
    }
  }

  /** @type {GenTry[]} */ const log = [];
  const never = collapse(M, start, aw, ah, makeRng(seed), -1);          // what the edges and the pins alone rule out
  if (typeof never === 'string') {
    const hint = sole.size ? `. A pin [x, y] also keeps its char ('${pins.filter((q) => sole.has(q.code)).map((q) => q.ch).join("', '")}') from every other tile; a list, [[x, y]], does not` : '';
    throw new GenError(`wfc: no ${w} × ${h} level can be made of this sample: ${never}. Another size, a free edge (edges: false) or a pin elsewhere may do it${hint}`, [{ seed, ok: false, why: never }]);
  }
  for (let k = 0; k < tries; k++) {
    const got = collapse(M, start, aw, ah, makeRng(seed).fork(k), o.back ?? 400);
    if (typeof got === 'string') { log.push({ seed, ok: false, why: got }); continue; }
    log.push({ seed, ok: true, why: '' });
    /** @type {string[]} */ const rows = [];
    for (let y = ring; y < h + ring; y++) {
      let s = '';
      for (let x = ring; x < w + ring; x++) {
        const ax = Math.min(x, aw - 1), ay = Math.min(y, ah - 1), pin = pins.find((q) => q.code <= 0 && q.x === x && q.y === y);
        s += pin ? pin.ch : chars[codes[got[ay * aw + ax] * n * n + (y - ay) * n + x - ax]];
      }
      rows.push(s);
    }
    const lost = all.find(({ ch, x: at, y: row }) => {       // a column alone: on its highest floor
      if (row !== undefined) return false;
      const x = at - ring;
      let y = 1;
      while (y < h - 1 && !(!solid(rows[y - 1][x]) && !solid(rows[y][x]) && (solid(rows[y + 1][x]) || legend[rows[y + 1][x]]?.[0] === TILE.ONEWAY))) y++;
      if (y < h - 1) rows[y] = rows[y].slice(0, x) + ch + rows[y].slice(x + 1);
      return y >= h - 1;
    });
    if (!lost) return withTries(rows, seed, log);
    log[log.length - 1] = { seed, ok: false, why: `no floor in column ${lost.x - ring} for the pin '${lost.ch}'` };
  }
  throw new GenError(`wfc: no ${w} × ${h} level in ${tries} tries (seed ${seed}): ${log[tries - 1].why}. A sample with more variety, a smaller n or more \`back\` gives it room`, log);
}

/**
 * The n × n windows of a sample, how often each occurs, and which may lie one tile right of / below which.
 * @param {readonly string[]} sample @param {number} n @param {number} ring @param {boolean} flip
 */
function windows(sample, n, ring, flip) {
  const sh = sample.length, sw = Math.max(0, ...sample.map((r) => r.length));
  if (sw < n || sh < n) throw new Error(`wfc: the sample is ${sw} × ${sh}, smaller than its windows (n ${n})`);
  const chars = ['\0'], SW = sw + 2 * ring, SH = sh + 2 * ring;      // code 0 = outside the sample
  const MIRROR = /** @type {Record<string, string>} */ ({ '/': '\\', '\\': '/', '<': '>', '>': '<', '(': ')', ')': '(', '[': ']', ']': '[' });
  /** @type {Map<string, number>} */ const index = new Map();
  /** @type {number[]} */ const codes = [], count = [];
  for (const turned of flip ? [false, true] : [false]) {
    const at = (/** @type {number} */ x, /** @type {number} */ y) => {
      const u = turned ? sw - 1 - (x - ring) : x - ring, v = y - ring;
      if (u < 0 || v < 0 || u >= sw || v >= sh) return 0;
      let ch = sample[v][u] ?? '.';
      if (turned) ch = MIRROR[ch] ?? ch;
      let c = chars.indexOf(ch);
      if (c < 0) c = chars.push(ch) - 1;
      return c;
    };
    for (let y = 0; y + n <= SH; y++) for (let x = 0; x + n <= SW; x++) {
      /** @type {number[]} */ const cells = [];
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) cells.push(at(x + i, y + j));
      const key = cells.join(), p = index.get(key);
      if (p === undefined) { index.set(key, count.length); count.push(1); codes.push(...cells); } else count[p]++;
    }
  }
  const P = count.length, words = Math.ceil(P / 32), agree = [0, 1, 2, 3].map(() => new Uint32Array(P * words));
  for (let p = 0; p < P; p++) for (let q = 0; q < P; q++) {
    let right = true, below = true;
    for (let j = 0; j < n; j++) for (let i = 0; i < n - 1; i++) {
      if (codes[p * n * n + j * n + i + 1] !== codes[q * n * n + j * n + i]) right = false;
      if (codes[p * n * n + (i + 1) * n + j] !== codes[q * n * n + i * n + j]) below = false;
    }
    // [0] q right of p · [1] left · [2] below · [3] above
    if (right) { agree[0][p * words + (q >> 5)] |= 1 << (q & 31); agree[1][q * words + (p >> 5)] |= 1 << (p & 31); }
    if (below) { agree[2][p * words + (q >> 5)] |= 1 << (q & 31); agree[3][q * words + (p >> 5)] |= 1 << (p & 31); }
  }
  return { P, words, codes: Uint16Array.from(codes), weight: Float64Array.from(count), agree, chars };
}

/**
 * One try: pick the place with the least left to choose from, choose by weight, strike out what no longer agrees; take
 * choices back when a place has nothing left. Returns the window at every place, or why it gave up. With back < 0 it
 * makes no choice: it only strikes out of `start` what cannot be, and leaves it there for the tries.
 * @param {ReturnType<typeof windows>} M @param {Uint32Array} start @param {number} aw @param {number} ah
 * @param {ReturnType<typeof makeRng>} rng @param {number} back @returns {Int32Array | string}
 */
function collapse(M, start, aw, ah, rng, back) {
  const { words, weight, agree } = M, N = aw * ah, dom = start.slice(), left = new Int32Array(N), noise = new Float64Array(N);
  const wlog = weight.map((v) => v * Math.log(v)), ent = new Float64Array(N), sup = new Uint32Array(words);
  // the trail of struck-out words (place · words + word, its old value), so that a choice can be taken back
  /** @type {number[]} */ const trail = [];
  /** @type {{ at: number, cell: number, p: number }[]} */ const chosen = [];
  /** @type {number[]} */ const queue = [], waiting = new Uint8Array(N);
  let dead = -1;
  const measure = (/** @type {number} */ c) => {
    let n = 0, sw = 0, sl = 0;
    for (let k = 0; k < words; k++) for (let b = dom[c * words + k]; b; b &= b - 1) { const p = k * 32 + 31 - Math.clz32(b & -b); n++; sw += weight[p]; sl += wlog[p]; }
    left[c] = n; ent[c] = n > 1 ? Math.log(sw) - sl / sw + noise[c] : Infinity;
  };
  const touch = (/** @type {number} */ c) => { if (!waiting[c]) { waiting[c] = 1; queue.push(c); } };
  const strike = (/** @type {number} */ i, /** @type {number} */ v) => { trail.push(i, dom[i]); dom[i] = v; };
  /** strike out until everything agrees; false = a place has nothing left (dead) */
  const spread = () => {
    while (queue.length) {
      const c = /** @type {number} */ (queue.pop()), x = c % aw, y = (c / aw) | 0;
      waiting[c] = 0;
      for (let d = 0; d < 4; d++) {
        const m = d === 0 ? (x < aw - 1 ? c + 1 : -1) : d === 1 ? (x > 0 ? c - 1 : -1) : d === 2 ? (y < ah - 1 ? c + aw : -1) : y > 0 ? c - aw : -1;
        if (m < 0) continue;
        const A = agree[d];
        sup.fill(0);
        for (let k = 0; k < words; k++) for (let b = dom[c * words + k]; b; b &= b - 1) { const p = (k * 32 + 31 - Math.clz32(b & -b)) * words; for (let q = 0; q < words; q++) sup[q] |= A[p + q]; }
        let cut = false, some = 0;
        for (let q = 0; q < words; q++) { const i = m * words + q, v = dom[i] & sup[q]; if (v >>> 0 !== dom[i]) { strike(i, v); cut = true; } some |= v; }
        if (cut) { measure(m); if (!some) { dead = m; for (const z of queue) waiting[z] = 0; queue.length = 0; return false; } touch(m); }
      }
    }
    return true;
  };
  for (let c = 0; c < N; c++) { noise[c] = rng() * 1e-3; measure(c); if (!left[c]) return `nothing fits at ${c % aw}, ${(c / aw) | 0}`; if (back < 0) touch(c); }
  if (back < 0) { const ok = spread(); start.set(dom); return ok ? new Int32Array(0) : `its edges and the pins contradict each other at ${dead % aw}, ${(dead / aw) | 0}`; }
  let undone = 0, deepest = 0, leap = 1;
  for (;;) {
    let c = -1, low = Infinity;
    for (let i = 0; i < N; i++) if (ent[i] < low) { low = ent[i]; c = i; }
    if (c < 0) break;
    // choose one window by weight
    let sum = 0;
    for (let k = 0; k < words; k++) for (let b = dom[c * words + k]; b; b &= b - 1) sum += weight[k * 32 + 31 - Math.clz32(b & -b)];
    let r = rng() * sum, pick = -1;
    for (let k = 0; k < words && r >= 0; k++) for (let b = dom[c * words + k]; b && r >= 0; b &= b - 1) { pick = k * 32 + 31 - Math.clz32(b & -b); r -= weight[pick]; }
    chosen.push({ at: trail.length, cell: c, p: pick });
    for (let k = 0; k < words; k++) { const v = k === pick >> 5 ? (1 << (pick & 31)) >>> 0 : 0; if (dom[c * words + k] !== v) strike(c * words + k, v); }
    measure(c); touch(c);
    let ok = spread();
    while (!ok) {
      if (++undone > back) return `a contradiction at ${dead % aw}, ${(dead / aw) | 0} that ${back} steps back did not solve`;
      // take the last choice back and rule it out; the same trouble again: go back twice as far
      if (chosen.length > deepest) { deepest = chosen.length; leap = 1; } else leap = Math.min(leap * 2, 64);
      let last = /** @type {{ at: number, cell: number, p: number }} */ (chosen.pop());
      for (let j = 1; j < leap && chosen.length; j++) last = /** @type {any} */ (chosen.pop());
      const seen = new Set();
      while (trail.length > last.at) { const v = /** @type {number} */ (trail.pop()), i = /** @type {number} */ (trail.pop()); dom[i] = v; seen.add((i / words) | 0); }
      for (const z of seen) measure(z);
      if (leap > 1) { ok = true; break; }                   // far enough back to choose anew
      const i = last.cell * words + (last.p >> 5);
      strike(i, (dom[i] & ~(1 << (last.p & 31))) >>> 0);
      measure(last.cell);
      if (!left[last.cell]) { dead = last.cell; if (!chosen.length) return `a contradiction at ${dead % aw}, ${(dead / aw) | 0}: nothing is left to choose`; ok = false; continue; }
      touch(last.cell);
      ok = spread();
    }
  }
  const out = new Int32Array(N);
  for (let c = 0; c < N; c++) for (let k = 0; k < words; k++) if (dom[c * words + k]) out[c] = k * 32 + 31 - Math.clz32(dom[c * words + k]);
  return out;
}

// ================================================================================================
// The proof for platformers
// ================================================================================================

const DT = 1 / 60;

/**
 * @typedef {import('../phys/pilot.js').PilotStep} PilotStep
 * @typedef {{ x: number, y: number, why: string }} GenHole   px (feet, or the mark's place) and what is wrong there
 * @typedef {Object} Proof
 * @property {boolean} ok          the pilot has walked `route` from the spawn to the exit in this very level
 * @property {PilotStep[]} route   the steps for createPilot(hero, route): plain data
 * @property {{ x: number, y: number }} start   the body's top-left at the spawn: createPlatformer(world, start.x, start.y, { feel })
 * @property {{ x: number, y: number }} goal    where its feet end up: centre x, y
 * @property {number} ticks        ticks the proven run takes
 * @property {Uint8Array} reach    per tile: 0 never stood on · 1 stood on · 2 stood on, with no way on to the exit
 * @property {GenHole[]} holes     where the level breaks: a missing mark, the place nearest an exit out of reach, every trap
 */

/**
 * @typedef {{ tx: number, ty: number, x: number, y: number, thin: boolean, floor: number, k: number }} Stand
 *   a place to stand: its tile, centre x and feet y (px), whether only a one-way top holds it, its floor and place k in it
 * @typedef {{ from: number, to: number, x0: number, x1: number, v1: number, dir: number, ticks: number, steps: PilotStep[],
 *   walk: boolean, any: boolean, moving: boolean, firm: boolean, rest: { b: Stand, ways: [Stand, PilotStep[], Stand?][], at: number } }} Move
 *   one move between two floors that the pilot has made: from x0 to x1 (centre px; it lands at speed v1), dir = the way it lands moving ·
 *   walk: a plain { to } · any: from anywhere on the floor · moving: also when it arrives at x0 at a run · firm: it can stop
 *   where it lands · rest: the place it was aimed at and the ways there that have not been played
 */

const PROVE_GRID_OPTIONS = takes('proveGrid', 'from to body map avoid tries');

/**
 * PROVE A PLATFORM LEVEL: find a way from the spawn to the exit and have the pilot walk all of it.
 *
 * Floors are the places a body stands, joined where it walks both ways. From every floor the real controller
 * (createPlatformer) and the real autopilot (createPilot) try the moves a player would: walk off the end or over a gap,
 * hop to a floor above, drop through a one-way platform, take a ladder. What lands is a move; the quickest chain of
 * moves is the route; and the route counts only after the pilot has walked it from the spawn to the exit in one run. A
 * route that fails there loses the move that failed it, and the next best is tried.
 * @param {import('./grid.js').Grid} grid
 * @param {Record<string, any>} [feel]  the hero's feel (missing keys: PLATFORMER_FEEL)
 * @param {{ from?: string | { x: number, y: number }, to?: string | { x: number, y: number }, body?: { w: number, h: number },
 *   map?: import('../phys/tilemap.js').TilemapOptions, avoid?: number[], tries?: number }} [o]
 *   from 'S', to 'E': a mark's char, or a point (centre x, feet y in px) · body: over the feel's BODY_W, BODY_H · map: the
 *   options the page gives createTilemap (inset, walls …) · avoid: TILE kinds that must not be touched ([TILE.HAZARD]) ·
 *   tries: chains walked before it gives up (40)
 * @returns {Proof}
 */
export function proveGrid(grid, feel = {}, o = {}) {
  PROVE_GRID_OPTIONS(o);
  const F = /** @type {any} */ ({ ...PLATFORMER_FEEL, ...feel, ...(o.body ? { BODY_W: o.body.w, BODY_H: o.body.h } : {}) });
  const { w, h } = grid, T = TILE_SIZE, bw = F.BODY_W, bh = F.BODY_H, avoid = o.avoid ?? [TILE.HAZARD];
  const tm = createTilemap(grid, o.map), world = createMoverWorld(tm), crumbles = grid.kinds.includes(TILE.CRUMBLE);
  const arc = jumpArc(F), upT = Math.ceil((arc.apex + F.LEDGE_POP) / T), span = Math.ceil(arc.land / T) + 2, HK = bh / 16, TOL = Math.max(2, 3 * HK);
  /** @type {GenHole[]} */ const holes = [];
  /** @type {Proof} */
  const out = { ok: false, route: [], start: { x: 0, y: 0 }, goal: { x: 0, y: 0 }, ticks: 0, reach: new Uint8Array(w * h), holes };
  const left = (/** @type {number} */ x) => Math.round(x - bw / 2);
  const harm = avoid.some((k) => grid.kinds.includes(k));
  /** Does the body, centre x and feet y, touch what it must not? @param {number} x @param {number} y */
  const hurts = (x, y) => {
    if (harm) for (const k of avoid) if (k === TILE.HAZARD ? tm.hazardAt(left(x), y - bh, bw, bh) : tm.overlapKind(left(x), y - bh, bw, bh, k)) return true;
    return false;
  };

  // ---- the places to stand, and the floors they make --------------------------------------------------------------
  /** @type {Stand[]} */ const stands = [];
  /** @type {Stand[][]} */ const floors = [];
  const id = new Int32Array(w * h);                       // stand index + 1 per tile
  const kind = (/** @type {number} */ x, /** @type {number} */ y) => (x < 0 || y < 0 || x >= w || y >= h ? TILE.SOLID : grid.kinds[y * w + x]);
  const slope = (/** @type {number} */ k) => k === TILE.SLOPE_R || k === TILE.SLOPE_L;
  const free = (/** @type {number} */ x, /** @type {number} */ y) => !world.collideRect(left(x), y - bh, bw, bh, null);
  const end = Math.round(F.END_MARGIN) + bw / 2;          // the controller keeps this far from a closed end of the world
  for (let tx = 0; tx < w; tx++) for (let ty = 0; ty < h; ty++) {
    const k = kind(tx, ty);
    if (isSolidKind(k) || (!slope(k) && slope(kind(tx, ty + 1)))) continue;
    for (const off of OFFSETS) {
      const x = tx * T + T / 2 + off;
      if ((x < end && tm.rectSolid(-1, ty * T, 1, T)) || (x > grid.pxW - end && tm.rectSolid(grid.pxW, ty * T, 1, T))) continue;
      let y = (ty + 1) * T;
      if (slope(k)) while (y > ty * T && !free(x, y)) y--;
      if (!free(x, y)) continue;
      const solid = slope(k) ? world.collideRect(left(x), y, bw, 1, null) : world.collideRect(x - 1, y, 2, 1, null);
      if ((solid || tm.oneWayAt(x - 1, y, 2)) && !hurts(x, y)) {
        stands.push({ tx, ty, x, y, thin: !world.collideRect(left(x), y, bw, 1, null), floor: -1, k: 0 });
        id[ty * w + tx] = stands.length;
      }
      break;
    }
  }
  const walker = world.addActor(0, 0, bw, bh);
  world.removeActor(walker);
  /** Does the body walk from one place to the next (the mover's own steps)? @param {Stand} a @param {Stand} b */
  const walks = (a, b) => {
    walker.place(left(a.x), a.y - bh);
    walker.onGround = true; walker.stepUp = F.STEP_UP; walker.stepDown = Math.max(F.STEP_UP, 2);
    return !walker.moveXExact(left(b.x) - left(a.x), null, 0, 0, null) && walker.y + bh === b.y;
  };
  for (const a of stands) {                               // left to right: a floor is a chain of places
    if (a.floor < 0) { a.floor = floors.length; floors.push([a]); }
    for (let ty = a.ty - 1; ty <= a.ty + 1; ty++) {
      const b = a.tx + 1 < w && ty >= 0 && ty < h && id[ty * w + a.tx + 1] ? stands[id[ty * w + a.tx + 1] - 1] : null;
      if (b && b.floor < 0 && Math.abs(b.y - a.y) <= T && walks(a, b) && walks(b, a)) { b.floor = a.floor; b.k = floors[a.floor].length; floors[a.floor].push(b); break; }
    }
  }
  /** The place a body at centre x, feet y stands on, or null. @param {number} x @param {number} y @returns {Stand | null} */
  const standNear = (x, y) => {
    const tx = Math.floor(x / T), ty = Math.floor((y - 1) / T);
    for (const [i, j] of NEAR) {
      const u = tx + i, v = ty + j, s = u >= 0 && v >= 0 && u < w && v < h && id[v * w + u] ? stands[id[v * w + u] - 1] : null;
      if (s && Math.abs(s.y - y) < T) return s;            // (a whole tile lower is another floor)
    }
    return null;
  };

  /** The feet's y a few px beside a place (a slope runs on); NaN where the body cannot be. @param {number} x @param {number} y */
  const settle = (x, y) => {
    let v = y;
    while (v > y - T && !free(x, v)) v--;
    while (v < y + T && free(x, v + 1) && !tm.oneWayAt(left(x), v, bw)) v++;
    return free(x, v) && v < y + T ? v : NaN;
  };

  // ---- playing ------------------------------------------------------------------------------------------------------
  const run = { ticks: 0, x: 0, y: 0, v: 0, why: '' };
  /**
   * Play steps from a place at speed vx, then let go. The place it lands on, or null (run.why says what went wrong): a
   * landing it cannot stop on is none.
   * @param {number} x @param {number} y @param {number} vx @param {PilotStep[]} steps @param {number} cap ticks
   */
  function play(x, y, vx, steps, cap) {
    if (crumbles) tm.reset();
    const hero = createPlatformer(world, left(x), y - bh, { feel: F }), pilot = createPilot(hero, steps, { jumpLog: 1 }), b = hero.body;
    /** @type {Stand | null} */ let on = null;
    hero.vx = vx; run.why = ''; run.ticks = 0;
    for (let rest = 0; !run.why; run.ticks++) {
      if (pilot.done && rest++ === 0) {
        run.x = b.x + bw / 2; run.y = b.y + bh; run.v = hero.vx;
        on = hero.grounded ? standNear(run.x, run.y) : null;
        if (!on) break;
      }
      if (rest && hero.vx === 0) break;
      world.update(DT); pilot.update(DT); hero.update(DT, pilot.input);
      if (b.y > grid.pxH) run.why = 'falls out of the world';
      else if (hurts(b.x + bw / 2, b.y + bh)) run.why = 'touches what it must not';
      else if (run.ticks > cap || pilot.stuck) run.why = 'gets stuck';
    }
    world.removeActor(b);
    if (run.why || !on) { run.x = b.x + bw / 2; run.y = b.y + bh; return null; }
    if (standNear(b.x + bw / 2, b.y + bh)?.floor !== on.floor) { run.why = 'slides off'; return null; }
    return on;
  }
  /** Ticks a move may take: the way there twice over, and the fall or the climb. @param {number} dx @param {number} dy @param {boolean} climbs */
  const capOf = (dx, dy, climbs) => 90 + Math.ceil((120 * Math.abs(dx)) / F.RUN_MAX + (climbs ? (60 * Math.abs(dy)) / Math.min(F.LADDER_UP, F.LADDER_DOWN) : (60 * Math.max(0, dy)) / F.MAX_FALL));

  // how far forward a jump from rest can be when it comes down to a height: the reach of any hop
  const rest = jumpArc(F, { vx: 0, dir: 1 });
  /** @param {number} dy px, positive = lower */
  const hopReach = (dy) => { let k = rest.ticks - 1; while (k > 0 && rest.dy[k] > dy) k--; return rest.dx[k] + (dy > 0 ? (F.RUN_MAX * (dy / F.MAX_FALL + 0.35)) : 0); };
  const local = new Int32Array(w * h);                    // the stamp of the last pocket() that held a tile
  let stamp = 0;
  /**
   * The tiles a body can get to from a place inside a box of tiles: a jump cannot leave the box, so a floor outside the
   * pocket is behind rock. @param {Stand} a @param {number} x0 @param {number} x1 @param {number} y0
   */
  function pocket(a, x0, x1, y0) {
    const q = [a.ty * w + a.tx];
    stamp++; local[q[0]] = stamp;
    for (let i = 0; i < q.length; i++) {
      const x = q[i] % w, y = (q[i] / w) | 0;
      for (const [dx, dy] of WAYS) {
        const u = x + dx, v = y + dy;
        if (u < x0 || u > x1 || v < y0 || u < 0 || u >= w || v < 0 || v >= h || local[v * w + u] === stamp || isSolidKind(grid.kinds[v * w + u])) continue;
        local[v * w + u] = stamp; q.push(v * w + u);
      }
    }
  }

  /** @type {(Move[] | null)[]} */ const cache = floors.map(() => null);
  /** px the hero runs on from speed v when the keys are let go @param {number} v */
  const slideOf = (v) => (v * Math.abs(v)) / (2 * F.RUN_DECEL);
  /** After a play: does the hero come to rest on the floor it landed on? @param {Stand} hit */
  const rests = (hit) => { const x = Math.round(run.x + slideOf(run.v)), y = settle(x, hit.y); return y === y && standNear(x, y)?.floor === hit.floor; };
  /** @typedef {[Stand, PilotStep[], Stand?]} Way  steps to play, the place to play them from, and the place meant when it is not b */
  const kindOf = (/** @type {PilotStep[]} */ steps) => ('climb' in steps[0] ? 3 : 'jump' in steps[0] ? 2 : 'drop' in steps[0] ? 1 : 0);
  /**
   * Play the ways from floor f to place b until one gets there. Whatever lands on another floor is a move and is kept;
   * the ways not played yet stay with it (`rest`), for the day the route shows that this one does not hold.
   * @param {number} f @param {Stand} b aimed at @param {Way[]} ways @param {Move['rest']} [rest] go on with these, and keep second
   *   moves between the same two floors
   */
  function tryWays(f, b, ways, rest) {
    const list = /** @type {Move[]} */ (cache[f]), S = floors[f], left = rest ?? { b, ways, at: 0 };
    while (left.at < ways.length) {
      const [a, steps, aim = b] = ways[left.at++], st = /** @type {any} */ (steps[0]), dir = Math.sign(aim.x - a.x), kind = kindOf(steps);
      if (st.jump && Math.abs(aim.x - a.x) - bw > hopReach(aim.y - a.y)) continue;
      const cap = capOf(aim.x - a.x, aim.y - a.y, !!st.climb), hit = play(a.x, a.y, 0, steps, cap);
      if (!hit || hit.floor === f) continue;
      if (rest || !list.some((m) => m.firm && m.to === hit.floor && m.dir === dir && kindOf(m.steps) === kind && Math.abs(m.x0 - a.x) < 6 * T)) {
        /** @type {Move} */ const m = { from: f, to: hit.floor, x0: a.x, x1: run.x, v1: run.v, dir, ticks: run.ticks, steps, walk: steps.length === 1 && !st.jump && !!st.to, any: !!st.climb, moving: true, firm: rests(hit), rest: left };
        const lands = (/** @type {number} */ x, /** @type {number} */ v) => {
          const y = settle(x, a.y), r = y === y ? play(x, y, v, steps, cap) : hit;
          if (r?.floor !== hit.floor) return false;
          if (y === y && !v) m.firm = m.firm && rests(r);
          return true;
        };
        if (m.walk) {
          const e = dir > 0 ? S[S.length - 1] : S[0];
          m.any = e === a || play(e.x, e.y, 0, steps, cap)?.floor === hit.floor;
          m.moving = lands(a.x, dir * F.RUN_MAX);
        } else if (!m.any) {
          // the hero arrives here a few px early or late: at rest it must land all the same; at a run, or a pause goes before
          if (![-3, 3, -2, 2, -1, 1].every((d) => lands(a.x + d, 0))) continue;
          m.moving = lands(a.x - 2, F.RUN_MAX) && lands(a.x + 2, -F.RUN_MAX);
        }
        list.push(m);
        if (!m.firm) continue;                            // (a surer way there may follow)
      }
      if (hit.floor === b.floor) return;
    }
  }

  /** Every move the pilot makes out of a floor. @param {number} f @returns {Move[]} */
  function movesOf(f) {
    const known = cache[f];
    if (known) return known;
    /** @type {Move[]} */ const list = cache[f] = [];
    const S = floors[f], at = (/** @type {number} */ k) => S[Math.max(0, Math.min(S.length - 1, k))];
    /** the place n further into b's floor @param {Stand} b @param {number} n */
    const into = (b, n) => { const B = floors[b.floor]; return B[Math.max(0, Math.min(B.length - 1, b.k + n))]; };
    /** @param {Stand} a @param {Stand} b @returns {[Stand, PilotStep[]]} */
    const hop = (a, b) => [a, [{ jump: 14, to: b.x }]];

    // past each end: the nearest place of every floor in reach
    for (const s of [1, -1]) {
      const k = s > 0 ? S.length - 1 : 0, e = S[k];
      /** @type {Map<number, Stand>} */ const near = new Map();
      for (let tx = e.tx + s, d = 1; d <= span && tx >= 0 && tx < w; d++, tx += s) for (let ty = Math.max(0, e.ty - upT); ty < h; ty++) {
        const b = id[ty * w + tx] ? stands[id[ty * w + tx] - 1] : null;
        if (b && b.floor !== f && !near.has(b.floor)) near.set(b.floor, b);
        if (b && ty >= e.ty) break;                       // what lies under this floor is reached from it
      }
      if (near.size) pocket(e, Math.min(e.tx, e.tx + s * span) - 4, Math.max(e.tx, e.tx + s * span) + 4, e.ty - upT - 3);
      for (const b of near.values()) {
        if (local[b.ty * w + b.tx] !== stamp || list.some((m) => m.to === b.floor && m.dir === s)) continue;
        const dy = b.y - e.y, d = Math.abs(b.tx - e.tx), b1 = into(b, s);
        /** @type {Way[]} */ const ways = [];
        // step off: far enough past the edge that no heel still holds, near enough that the pilot does not jump the drop
        if (dy > 20 * HK && d <= 2) ways.push([e, [{ to: e.x + 3 * s }, { to: e.x + s * (T / 2 + bw / 2 + TOL + 1) }]]);
        ways.push([at(k - 4 * s), [{ to: b1.x }]]);       // walk: the pilot jumps gaps and walls itself
        if (dy <= T || d <= 4) ways.push(hop(e, b1), hop(e, b), hop(e, into(b, 2 * s)), hop(at(k - s), b1), hop(at(k - 2 * s), b), hop(at(k - 3 * s), b));
        tryWays(f, b, ways);
      }
    }
    // overhead: up through a one-way floor, or round the end of a solid one
    /** @type {Map<number, Stand[]>} */ const over = new Map();
    for (const a of S) for (let ty = a.ty - 1; ty >= Math.max(0, a.ty - upT); ty--) {
      const b = id[ty * w + a.tx] ? stands[id[ty * w + a.tx] - 1] : null;
      if (b && b.floor !== f) { const l = over.get(b.floor); if (l) l.push(a); else over.set(b.floor, [a]); }
    }
    for (const [g, under] of over) {
      const B = floors[g], n = under.length, onto = (/** @type {Stand} */ a) => /** @type {Stand} */ (B.find((q) => q.tx === a.tx));
      for (const c of n < 12 ? [n >> 1] : [n >> 1, 2, n - 3]) {      // (a long one also near its ends)
        /** @type {Way[]} */ const ways = [0, 1, -1, 2, -2].filter((d) => c + d >= 0 && c + d < n).map((d) => [...hop(under[c + d], onto(under[c + d])), onto(under[c + d])]);
        tryWays(f, onto(under[c]), ways);
      }
      if (list.some((m) => m.to === g)) continue;
      for (const s of [1, -1]) {
        const b = s > 0 ? B[0] : B[B.length - 1];
        /** @type {Way[]} */ const ways = [];
        for (let d = 1; d <= 4; d++) { const a = S.find((q) => q.tx === b.tx - s * d); if (a) ways.push(hop(a, b), hop(a, into(b, s))); }
        tryWays(f, b, ways);
      }
    }
    // down through a one-way floor (where no ladder would catch the hero)
    const thin = S.filter((a) => { const l = tm.climbAt(a.x - 1, a.y, 2, 1); return a.thin && l !== l; });
    const drop = (/** @type {Stand} */ a) => tryWays(f, { ...a, y: grid.pxH }, [[a, [{ drop: true }]]]);
    if (thin.length) for (const a of new Set([thin[thin.length >> 1], thin[0], thin[thin.length - 1]])) drop(a);
    if (!list.some((m) => 'drop' in m.steps[0])) for (const a of thin) drop({ ...a, x: a.x + T / 2 });      // (over a stair only the places in between are sure)
    // ladders: from the foot, from the head, off at a floor on the way, on at a platform laid across it
    for (const L of ladders) {
      const x = L.tx * T + T / 2, foot = standNear(x, (L.bot + 1) * T), head = standNear(x, L.top * T);
      for (const up of [true, false]) {
        const a = up ? foot : head, b = up ? head : foot, climb = /** @type {'up' | 'down'} */ (up ? 'up' : 'down');
        if (a && b && a.floor === f) tryWays(f, b, [[a, [{ climb, x }]]]);
        for (let ty = L.top + 1; ty <= L.bot; ty++) for (let d = -3; d <= 3; d++) {
          const u = L.tx + d, m = u >= 0 && u < w && id[ty * w + u] ? stands[id[ty * w + u] - 1] : null;
          if (!m || m === a || (d && id[ty * w + L.tx + Math.sign(d)] && Math.abs(d) > 1)) continue;      // (the nearest place on each side)
          if (m.floor === f && b && b.floor !== f && Math.abs(d) < 3) tryWays(f, b, [[m, [{ climb, x }]]]);
          if (d && a && a.floor === f && m.floor !== f && m.floor !== b?.floor) tryWays(f, m, [[a, [{ climb, x, to: m.y }, { to: into(m, Math.sign(d)).x }]]]);
        }
      }
    }
    return list;
  }
  /** @type {{ tx: number, top: number, bot: number }[]} */ const ladders = [];
  for (let tx = 0; tx < w; tx++) for (let ty = 0; ty < h; ty++) if (kind(tx, ty) === TILE.LADDER) { const top = ty; while (ty + 1 < h && kind(tx, ty + 1) === TILE.LADDER) ty++; ladders.push({ tx, top, bot: ty }); }

  // ---- the ends -----------------------------------------------------------------------------------------------------
  /** A mark's char or a point → px, or null with a hole. @param {string | { x: number, y: number }} m @param {string} what */
  const placeOf = (m, what) => {
    if (typeof m !== 'string') return m;
    const l = grid.marks.get(m);
    if (!l) holes.push({ x: 0, y: 0, why: `no '${m}' in the grid: ${what}` });
    return l ? l[0] : null;
  };
  const S0 = placeOf(o.from ?? 'S', 'the spawn'), E0 = placeOf(o.to ?? 'E', 'the exit');
  if (!S0 || !E0) return out;
  /** The place a mark means: under it, or up to three tiles beside it where a wall keeps the body off. @param {{ x: number, y: number }} m */
  const placeAt = (m) => {
    const tx = Math.floor(m.x / T), ty = Math.floor((m.y - 1) / T);
    for (let d = 0; d <= 3; d++) for (const u of d ? [tx + d, tx - d] : [tx]) for (let v = ty; v < (d ? ty + 2 : h) && !isSolidKind(kind(u, v)); v++) if (id[v * w + u]) return stands[id[v * w + u] - 1];
    return null;
  };
  const spot = free(S0.x, S0.y) ? S0 : placeAt(S0);
  if (!spot) { holes.push({ x: S0.x, y: S0.y, why: `the spawn is in the rock: a body of ${bw} × ${bh} px does not fit there` }); return out; }
  out.start = { x: left(spot.x), y: spot.y - bh };
  const home = play(spot.x, spot.y, 0, [{ run: (/** @type {any} */ _, /** @type {any} */ hero) => hero.grounded }], 60 + Math.ceil((60 * grid.pxH) / F.MAX_FALL)), fell = home ? run.ticks : 0;
  if (!home) { holes.push({ x: spot.x, y: spot.y, why: `no floor under the spawn: the body ${run.why || 'lands on none'}` }); return out; }
  const goal = placeAt(E0);
  if (!goal) { holes.push({ x: E0.x, y: E0.y, why: 'no floor under the exit that the body fits on' }); return out; }
  out.goal = { x: goal.x, y: goal.y };

  // ---- what can be reached, and from where the exit can ---------------------------------------------------------------
  /** Every floor on a chain of moves from f (or, with `back`, to f). @param {number} f @param {boolean} back @returns {Uint8Array} */
  const flood = (f, back) => {
    const seen = new Uint8Array(floors.length), q = [f];
    seen[f] = 1;
    for (let i = 0; i < q.length; i++) {
      if (!back) { for (const m of movesOf(q[i])) if (!seen[m.to]) { seen[m.to] = 1; q.push(m.to); } }
      else for (let g = 0; g < floors.length; g++) if (!seen[g] && cache[g]?.some((m) => m.to === q[i])) { seen[g] = 1; q.push(g); }
    }
    return seen;
  };
  const got = flood(home.floor, false);
  if (!got[goal.floor]) floors.forEach((_, f) => movesOf(f));       // how far back from the exit does the way hold?
  const onward = flood(goal.floor, true);
  for (const p of stands) if (got[p.floor]) out.reach[p.ty * w + p.tx] = onward[p.floor] ? 1 : 2;
  if (!got[goal.floor]) { holes.push(breakIn(got, onward)); return out; }

  // ---- the quickest chain of moves, walked in one run ---------------------------------------------------------------
  /** @type {Set<Move>} */ const bad = new Set();
  let why = '', hx = goal.x, hy = goal.y;
  for (let n = o.tries ?? 40; n > 0 && !out.ok; n--) {
    const chain = chainOf(bad);
    if (!chain) break;
    for (const merge of [true, false]) {
      const R = routeOf(chain, merge), lost = walkRoute(R, chain);
      if (!lost) { out.ok = true; out.route = R.steps; out.ticks = run.ticks; break; }
      if (merge) continue;
      why = lost.why; hx = run.x; hy = run.y;
      if (!lost.move) n = 0;
      else if (lost.move.moving && !lost.move.any) lost.move.moving = false;     // once more, from a standstill
      else if (lost.move.any && lost.move.walk) lost.move.any = false;           // once more, from the place it was made from
      else { bad.add(lost.move); tryWays(lost.move.from, lost.move.rest.b, lost.move.rest.ways, lost.move.rest); }
    }
  }
  if (!out.ok) holes.push({ x: hx, y: hy, why: `there is a way, but the pilot does not finish it: ${why || 'no chain of moves is left'}` });
  holes.push(...trapsOf());
  return out;

  /**
   * The quickest chain of moves from the spawn to the exit without the `ban`ned ones, or null.
   * @param {Set<Move>} ban @returns {Move[] | null}
   */
  function chainOf(ban) {
    const H = /** @type {Stand} */ (home), G = /** @type {Stand} */ (goal), walk = (/** @type {number} */ px) => (60 * Math.abs(px)) / F.RUN_MAX;
    if (H.floor === G.floor) return [];
    /** @type {Map<Move, { cost: number, by: Move | null }>} */ const best = new Map();
    /** @type {Move[]} */ const openSet = [];
    const reach = (/** @type {number} */ f, /** @type {number} */ x, /** @type {number} */ c, /** @type {Move | null} */ by) => {
      for (const m of movesOf(f)) if (!ban.has(m) && (m.moving || !by || by.firm)) {
        const cost = c + (m.any ? 0 : walk(m.x0 - x)) + (m.moving ? 0 : 7) + m.ticks, b = best.get(m);
        if (!b) { best.set(m, { cost, by }); openSet.push(m); } else if (cost < b.cost) { b.cost = cost; b.by = by; }
      }
    };
    reach(H.floor, H.x, 0, null);
    while (openSet.length) {
      let k = 0;
      const whole = (/** @type {Move} */ m) => /** @type {any} */ (best.get(m)).cost + (m.to === G.floor ? walk(G.x - m.x1) : 0);
      for (let i = 1; i < openSet.length; i++) if (whole(openSet[i]) < whole(openSet[k])) k = i;
      const m = openSet.splice(k, 1)[0], c = /** @type {any} */ (best.get(m)).cost;
      if (m.to === G.floor) { /** @type {Move[]} */ const chain = []; for (let q = /** @type {Move | null} */ (m); q; q = /** @type {any} */ (best.get(q)).by) chain.unshift(q); return chain; }
      reach(m.to, m.x1, c, m);
    }
    return null;
  }

  /**
   * Pilot steps for a chain of moves. `merge`: a walk that goes on the way the last one went is the same walk, and a
   * climb walks to its ladder by itself. The hero's place and speed are followed roughly (x, v): they say where a
   * standing jump has to start braking.
   * @param {Move[]} chain @param {boolean} merge @returns {{ steps: PilotStep[], ends: Map<number, Move> }} ends: step → the move it finishes
   */
  function routeOf(chain, merge) {
    /** @type {any[]} */ const steps = [];
    /** @type {Map<number, Move>} */ const ends = new Map();
    let x = /** @type {Stand} */ (home).x, v = 0, dir = 0, plain = NaN;   // plain: where the walk that is the last step began, dir its way
    const wait = () => { if (Math.abs(v) > 1) steps.push({ wait: Math.ceil((Math.abs(v) / F.RUN_DECEL) * 60 + 2) / 60 }); x += slideOf(v); v = 0; plain = NaN; };
    const walk = (/** @type {number} */ to) => {
      const s = Math.sign(to - x) || 1, on = v * s > 0 ? v * v : 0;
      if (merge && plain === plain && dir === s) { ends.delete(steps.length - 1); steps[steps.length - 1].to = to; } else { steps.push({ to }); plain = x; }
      dir = s;
      v = s * Math.min(F.RUN_MAX, Math.sqrt(on + 2 * F.RUN_ACCEL * Math.max(0, Math.abs(to - x) - 2)));
      x = to - 2 * s;
    };
    const stop = (/** @type {number} */ at) => {                        // come to rest at a place
      if (Math.abs(x + slideOf(v) - at) > 2) {
        if ((at - x) * v < 0 || Math.abs(slideOf(v)) > Math.abs(at - x)) wait();
        const s = Math.sign(at - x) || 1, D = Math.abs(at - x), V = F.RUN_MAX * F.RUN_MAX;
        let run = D - V / (2 * F.RUN_DECEL);
        if (run < 0 || v * v + 2 * F.RUN_ACCEL * run < V) run = Math.max(0, (D - (v * v) / (2 * F.RUN_DECEL)) / (1 + F.RUN_ACCEL / F.RUN_DECEL));
        walk(Math.round(x + s * (run + 2)));
      }
      wait();
    };
    if (fell > 2) steps.push({ wait: Math.ceil(fell + 3) / 60 });
    for (const m of chain) {
      const first = /** @type {any} */ (m.steps[0]);
      if (!m.moving) stop(m.x0);
      else if (!m.any && (m.walk ? (x - m.x0) * m.dir > 4 : Math.abs(x - m.x0) > 3)) walk(m.x0);
      if (first.climb && merge && plain === plain && (first.x - plain) * dir > 0) { ends.delete(steps.length - 1); steps.pop(); }
      if (first.to !== undefined && !first.jump && !first.climb) walk(first.to); else steps.push(first);
      if (m.steps.length > 1) steps.push(...m.steps.slice(1));
      if (!m.walk) plain = NaN;
      ends.set(steps.length - 1, m);
      x = m.x1; v = m.v1;
    }
    walk(/** @type {Stand} */ (goal).x);
    return { steps, ends };
  }

  /**
   * Walk a route from the spawn: null when it is done cleanly, else what went wrong and the move that is to blame.
   * @param {{ steps: PilotStep[], ends: Map<number, Move> }} R @param {Move[]} chain @returns {{ move: Move | null, why: string } | null}
   */
  function walkRoute(R, chain) {
    if (crumbles) tm.reset();
    const hero = createPlatformer(world, out.start.x, out.start.y, { feel: F }), pilot = createPilot(hero, R.steps), b = hero.body;
    const G = /** @type {Stand} */ (goal), began = [0];
    const blame = (/** @type {number} */ step) => { for (let i = step; i < R.steps.length; i++) { const m = R.ends.get(i); if (m) return m; } return chain[chain.length - 1] ?? null; };
    let why = '', culprit = -1;
    for (run.ticks = 0; !pilot.done && !why; run.ticks++) {
      const i = pilot.index;
      world.update(DT); pilot.update(DT);
      if (pilot.index !== i) {                            // a step is done: is the hero where its move ends?
        const m = R.ends.get(i);
        if (m && standNear(b.x + bw / 2, b.y + bh)?.floor !== m.to) { why = 'lands somewhere else'; culprit = i; }
        began.push(run.ticks);
      }
      hero.update(DT, pilot.input);
      if (b.y > grid.pxH) why = 'falls out of the world';
      else if (hurts(b.x + bw / 2, b.y + bh)) why = 'touches what it must not';
      else if (pilot.stuck || run.ticks - began[began.length - 1] > 60 * 60) why = 'gets stuck';
    }
    world.removeActor(b);
    run.x = b.x + bw / 2; run.y = b.y + bh;
    if (why) return { move: blame(culprit < 0 ? pilot.index : culprit), why };
    if (standNear(run.x, run.y)?.floor !== G.floor || Math.abs(run.x - G.x) > TOL + 1) return { move: blame(R.steps.length - 1), why: 'ends beside the exit' };
    const issue = pilot.lint()[0];                        // no hop on the spot: a recorded run must not look like a bug
    if (!issue) return null;
    let step = issue.index;
    if (step < 0) { step = 0; while (step + 1 < began.length && began[step + 1] <= issue.tick) step++; }
    return { move: blame(step), why: issue.text };
  }

  /** The nearest pair of places between two sets of floors, and what lies between them. @param {Stand[]} A @param {Stand[]} B */
  function between(A, B) {
    let best = Infinity, a = A[0], b = B[0];
    for (const p of A) for (const q of B) {
      const up = Math.max(0, p.ty - q.ty), across = Math.max(0, Math.abs(p.tx - q.tx) - 1);
      const c = 4 * Math.max(0, up - upT + 1) + 2 * Math.max(0, across - span) + 0.1 * (up + across) + 0.05 * Math.max(0, q.ty - p.ty);
      if (c < best) { best = c; a = p; b = q; }
    }
    if (!b) return { a, text: 'nothing leads to the exit' };
    const up = Math.round((a.y - b.y) / T), across = Math.max(0, Math.abs(a.tx - b.tx) - 1), high = arc.apex / T, far = arc.land / T, say = [];
    const n = (/** @type {number} */ v) => `${v} tile${v === 1 ? '' : 's'}`;
    if (up > 0) say.push(`${n(up)} up (a jump climbs ${high.toFixed(1)})`); else if (up < 0) say.push(`${n(-up)} down`);
    if (across > 0) say.push(`${n(across)} across (a jump crosses ${far.toFixed(1)})`);
    // within a jump and still no way: how high is what stands in between?
    let wall = 0;
    for (let tx = Math.min(a.tx, b.tx); tx <= Math.max(a.tx, b.tx); tx++) { let d = 0; while (a.ty - d >= 0 && !free(tx * T + T / 2, (a.ty - d + 1) * T)) d++; wall = Math.max(wall, a.ty - d < 0 ? Infinity : d); }
    const inWay = up >= high || across >= far ? '' : wall === Infinity ? ', behind solid rock' : wall > Math.max(0, up) ? `, over a wall ${n(wall)} high (a jump climbs ${high.toFixed(1)})` : ', but the hero does not get there: too tight, or it hurts';
    return { a, text: `${say.join(', ') || 'here'}${inWay}` };
  }
  /** Where the way to the exit breaks off. @param {Uint8Array} mine floors reached @param {Uint8Array} its floors the exit is reached from @returns {GenHole} */
  function breakIn(mine, its) {
    const { a, text } = between(stands.filter((p) => mine[p.floor]), stands.filter((p) => its[p.floor]));
    return { x: a.x, y: a.y, why: `the exit is out of reach: from here the way on is ${text}` };
  }
  /** Every pocket of floors that can be entered and not left towards the exit. @returns {GenHole[]} */
  function trapsOf() {
    /** @type {GenHole[]} */ const list = [];
    const seen = new Uint8Array(floors.length), on = stands.filter((p) => onward[p.floor]);
    for (let f = 0; f < floors.length; f++) if (got[f] && !onward[f] && !seen[f]) {
      const q = [f];
      seen[f] = 1;
      for (let i = 0; i < q.length; i++) for (let g = 0; g < floors.length; g++) if (got[g] && !onward[g] && !seen[g] && (movesOf(q[i]).some((m) => m.to === g) || movesOf(g).some((m) => m.to === q[i]))) { seen[g] = 1; q.push(g); }
      const S = q.flatMap((g) => floors[g]), { a, text } = between(S, on);
      list.push({ x: a.x, y: a.y, why: `a trap: ${S.length} tile${S.length > 1 ? 's' : ''} of floor with no way back to the exit; the nearest is ${text}` });
    }
    return list;
  }
}
const WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1]], OFFSETS = [0, 1, -1, 2, -2, 3, -3, 4, -4], NEAR = [[0, 0], [0, 1], [1, 0], [-1, 0], [1, 1], [-1, 1]];

// ================================================================================================
// The proof for top-down maps
// ================================================================================================

/**
 * @typedef {Object} FloorProof
 * @property {boolean} ok        the footprint gets from the spawn to the exit
 * @property {[number, number][]} route   the corners of a short way there: feet px (the middle of the footprint's bottom edge)
 * @property {{ x: number, y: number }} start   the footprint's top-left px at the spawn
 * @property {{ x: number, y: number }} goal    its feet px at the exit
 * @property {Uint8Array} reach  per tile: 1 = the footprint can be on it
 * @property {GenHole[]} holes   why there is no way: a missing mark, the wall or the narrow place in between
 */

const PROVE_FLOOR_OPTIONS = takes('proveFloor', 'from to body avoid');

/**
 * PROVE A TOP-DOWN MAP by flood fill: every place the footprint can walk to from the spawn, and a short way to the exit.
 * Each leg of the way is swept px by px as a controller walks it (both axes together, then the one that is left), so
 * phys/topdown.js steerTo(ctl, keys, ...route[i]) follows it corner by corner.
 * @param {import('./grid.js').Grid} grid
 * @param {{ from?: string | { x: number, y: number }, to?: string | { x: number, y: number }, body?: { w: number, h: number }, avoid?: number[] }} [o]
 *   from 'S', to 'E': a mark's char, or feet px · body: the footprint (8 × 6 px) · avoid: TILE kinds that count as wall ([TILE.HAZARD])
 * @returns {FloorProof}
 */
export function proveFloor(grid, o = {}) {
  PROVE_FLOOR_OPTIONS(o);
  const { w, h } = grid, T = TILE_SIZE, bw = o.body?.w ?? 8, bh = o.body?.h ?? 6, avoid = o.avoid ?? [TILE.HAZARD], N = w * h;
  const nx = Math.ceil(bw / T), ny = Math.ceil(bh / T), px = Math.floor((nx * T - bw) / 2), py = Math.floor((ny * T - bh) / 2);
  const tm = createTilemap(grid, { walls: true });
  /** @type {GenHole[]} */ const holes = [];
  /** @type {FloorProof} */ const out = { ok: false, route: [], start: { x: 0, y: 0 }, goal: { x: 0, y: 0 }, reach: new Uint8Array(N), holes };
  const wall = (/** @type {number} */ x, /** @type {number} */ y) => x < 0 || y < 0 || x >= w || y >= h || isSolidKind(grid.kinds[y * w + x]) || avoid.includes(grid.kinds[y * w + x]);
  /** does a block of a × b tiles stand free with its top-left tile here? */
  const fits = (/** @type {number} */ x, /** @type {number} */ y, a = nx, b = ny) => { for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) if (wall(x + i, y + j)) return false; return true; };
  /** @param {number} i a place (its top-left tile) @returns {[number, number]} the feet px there */
  const feet = (i) => [(i % w) * T + px + bw / 2, ((i / w) | 0) * T + py + bh];
  /** @param {string | { x: number, y: number }} m @param {string} what @returns {number} the place a mark is on, −1 = none */
  const placeOf = (m, what) => {
    const at = typeof m === 'string' ? grid.marks.get(m)?.[0] : m;
    if (!at) { holes.push({ x: 0, y: 0, why: `no '${m}' in the grid: ${what}` }); return -1; }
    const tx = Math.floor(at.x / T), ty = Math.floor((at.y - 1) / T);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (fits(tx - i, ty - j)) return (ty - j) * w + tx - i;
    holes.push({ x: at.x, y: at.y, why: `${what} has no room for a footprint of ${bw} × ${bh} px` });
    return -1;
  };
  const S = placeOf(o.from ?? 'S', 'the spawn'), E = placeOf(o.to ?? 'E', 'the exit');
  if (S < 0) return out;
  out.start = { x: feet(S)[0] - bw / 2, y: feet(S)[1] - bh };
  if (E >= 0) out.goal = { x: feet(E)[0], y: feet(E)[1] };

  /** Steps from a place to every place a block can get to, −1 = never. @param {number} from @param {number} a @param {number} b */
  const flood = (from, a, b) => {
    const d = new Int32Array(N).fill(-1), q = [from];
    d[from] = 0;
    for (const i of q) { const x = i % w, y = (i / w) | 0; for (const [u, v] of WAYS) { const m = (y + v) * w + x + u; if (fits(x + u, y + v, a, b) && d[m] < 0) { d[m] = d[i] + 1; q.push(m); } } }
    return d;
  };
  const got = flood(S, nx, ny);
  for (let i = 0; i < N; i++) if (got[i] >= 0) for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) out.reach[i + b * w + a] = 1;
  if (E < 0) return out;
  if (got[E] < 0) { holes.push(narrow() ?? walled()); return out; }

  // the way back from the exit, then its corners: each leg as long as the footprint sweeps free
  const way = [E];
  for (let i = E; i !== S;) { const x = i % w, y = (i / w) | 0; for (const [u, v] of WAYS) { const m = (y + v) * w + x + u; if (fits(x + u, y + v) && got[m] === got[i] - 1) { i = m; break; } } way.unshift(i); }
  for (let i = 0; i < way.length - 1;) { let k = way.length - 1; while (k > i + 1 && !sweeps(way[i], way[k])) k--; out.route.push(feet(way[k])); i = k; }
  if (!out.route.length) out.route.push(feet(E));
  out.ok = true;
  return out;

  /** Is the way between two places free: both axes together, then the one that is left? @param {number} a @param {number} b */
  function sweeps(a, b) {
    let [x, y] = feet(a);
    const [ex, ey] = feet(b);
    while (x !== ex || y !== ey) { x += Math.sign(ex - x); y += Math.sign(ey - y); if (blocked(x - bw / 2, y - bh)) return false; }
    return true;
  }
  /** @param {number} x @param {number} y top-left px */
  function blocked(x, y) { return tm.rectSolid(x, y, bw, bh) || avoid.some((k) => tm.overlapKind(x, y, bw, bh, k)); }
  /** A way one tile wide leads there: the first place on it that is too tight. @returns {GenHole | null} */
  function narrow() {
    if (nx * ny === 1) return null;
    const d = flood(S, 1, 1);
    if (d[E] < 0) return null;
    let i = E, last = E;
    while (d[i] > 0) { const x = i % w, y = (i / w) | 0; for (const [u, v] of WAYS) { const m = (y + v) * w + x + u; if (fits(x + u, y + v, 1, 1) && d[m] === d[i] - 1) { i = m; break; } } if (!out.reach[i]) last = i; }
    return { x: (last % w) * T + T / 2, y: ((last / w) | 0) * T + T, why: `the exit is out of reach: the way is too tight here for a footprint of ${bw} × ${bh} px` };
  }
  /** The thinnest wall between what is reached and the part the exit is in. @returns {GenHole} */
  function walled() {
    const its = flood(E, nx, ny);
    let best = Infinity, at = S;
    for (let i = 0; i < N; i++) if (got[i] >= 0) for (let j = 0; j < N; j++) if (its[j] >= 0) { const d = Math.abs((i % w) - (j % w)) + Math.abs(((i / w) | 0) - ((j / w) | 0)); if (d < best) { best = d; at = i; } }
    return { x: feet(at)[0], y: feet(at)[1], why: `the exit is out of reach: walled off, ${best - 1} tile${best > 2 ? 's' : ''} of wall between here and the part it is in` };
  }
}

// ================================================================================================
// Until it is proven
// ================================================================================================

const GEN_PROVEN_OPTIONS = takes('genProven', 'seed tries legend traps');

/**
 * Generate until a level passes: make(seed), make(seed + 1) … up to `tries` times, each one parsed and proven. Returns
 * the first that passes, with every attempt in `tries` (its seed and why it was thrown away). When none does it throws a
 * GenError with the same list: an unproven level never leaves here.
 *   const level = genProven((seed) => genCave({ w: 120, h: 45, seed }), (grid) => proveGrid(grid, FEEL), { seed: 7 });
 * @template {{ ok: boolean, holes: GenHole[] }} P
 * @param {(seed: number) => string[]} make @param {(grid: import('./grid.js').Grid) => P} prove
 * @param {{ seed?: number, tries?: number, legend?: Readonly<Record<string, [number, number]>>, traps?: boolean }} [o]
 *   seed 1 · tries 12 · legend: your own chars for parseGrid, over GEN_LEGEND · traps: true = keep a level with a pit
 *   that has no way out (default: it is thrown away)
 * @returns {{ rows: string[], grid: import('./grid.js').Grid, proof: P, seed: number, tries: GenTry[] }}
 */
export function genProven(make, prove, o = {}) {
  GEN_PROVEN_OPTIONS(o);
  const first = o.seed ?? 1, n = Math.max(1, o.tries ?? 12);
  /** @type {GenTry[]} */ const tries = [];
  for (let seed = first; seed < first + n; seed++) {
    /** @type {string[]} */ let rows;
    try { rows = make(seed); } catch (e) {
      if (!(e instanceof GenError)) throw e;
      tries.push({ seed, ok: false, why: e.message });
      continue;
    }
    const grid = parseGrid(rows, { ...GEN_LEGEND, ...(o.legend ?? {}) }, { seed }), proof = prove(grid), ok = proof.ok && (o.traps === true || !proof.holes.length);
    tries.push({ seed, ok, why: ok ? '' : proof.holes[0].why });
    if (ok) return { rows, grid, proof, seed, tries };
  }
  throw new GenError(`genProven: none of ${n} levels from seed ${first} passed. The last: ${tries[n - 1].why}`, tries);
}

// ================================================================================================
// The picture
// ================================================================================================

/**
 * @typedef {number[]} Ramp   colours, dark → light
 * @typedef {(pb: import('../gfx/pixelbuf.js').PixelBuf, run: import('./bake.js').SurfaceRun, at: GridPaint) => void} RunPainter
 *   paints one run of tiles, run { x, y, len, mat … } in px: a ledge from its left end (y = the line that is walked on), a ladder
 *   from its head. The brush is set for it (a ledge is solid and casts, a ladder hangs behind it and does not)
 * @typedef {{ solid: (x: number, y: number) => boolean, runs: import('./bake.js').SurfaceRun[], seed: number, ctx: import('./bake.js').BakeContext }} GridPaint
 *   solid: is there painted rock at this px (outside the level: yes) · runs: all runs of this kind · ctx: the bake's context (ctx.addLight …)
 * @typedef {(shape: import('../paint/form-shape.js').Shape) => import('../paint/form-frame.js').Form} FormOf
 *   which way a surface faces, from its shape (paint/form-frame.js): (s) => formBevel(s, { width: 2 }) for plates, () => formFlat() for none
 * @typedef {Partial<import('../paint/form-material.js').Material> & { form?: FormOf, wobble?: number }} Behind
 *   any field of a material (ramp, body, pattern, wear, emis …) · form · wobble: px its edge wanders (1)
 * @typedef {Object} GridStageOptions
 * @property {Ramp | Record<number, Ramp>} ramp   the rock's ramp, or one per material id of the grid
 * @property {number} [body]      ramp step of the rock's face (the middle)
 * @property {import('../paint/form-material.js').Pattern | null} [pattern]   what it is made of (patternOf('courses', …) for a wall that
 *   was built); default: broken stones, long side down the strata
 * @property {FormOf} [form]      its relief (default: worn lumps, rounded at the edge)
 * @property {number} [edge]      px of worked crust before the rock goes calm (14)
 * @property {number} [deep]      steps darker in the core (3)
 * @property {number} [soft]      px over which the corners of the tiles are rounded off, but for the line that is walked on (5; 0 = square)
 * @property {number} [ragged]    px bitten out of undersides, about half as many out of walls (5; 0 = straight, for what was built)
 * @property {{ ramp: Ramp, body?: number, pattern?: import('../paint/form-material.js').Pattern | null, form?: FormOf, open?: (x: number, y: number) => boolean } | null} [back]
 *   the wall behind the open space (at Z.WALL, casts nothing); open(x, y) true: no wall there, the layers behind show. View 'top':
 *   the floor, and a hole in it with the cut edge of the floor under its far rim
 * @property {Ramp} [wood]        ramp of the built-in ledges and ladders (default: the rock's)
 * @property {RunPainter | false | Record<number, RunPainter | false>} [ledge]    view 'side': who paints the one-way tiles. Default: planks
 *   on struts, ropes or posts
 * @property {RunPainter | false | Record<number, RunPainter | false>} [ladder]   view 'side': who paints the ladders. Default: rails and rungs
 * @property {Behind | false | Record<number, Behind | false>} [behind]   view 'side': how tiles that only stand behind (kind EMPTY with a
 *   material) look. Default: round and streaked upright, like a trunk or a post
 *   (these three: false = not painted, the page draws it; { [material]: … } = one per material id, the rest as built in)
 * @property {{ ramp: Ramp, amount?: number } | null} [cap]   what grows or lies on the tops: moss, snow, sand (amount 0.5: how deep)
 * @property {[number, number] | null} [hang]   colours [body, tip] of what hangs under the overhangs
 * @property {'side' | 'top'} [view]   'top': the map from above. `ramp` paints the walls' faces, `back` the floor (default pattern:
 *   flagstones), `tops` the top of the walls
 * @property {number} [face]      view 'top': px of wall seen from the front, over the floor it stands on (16)
 * @property {boolean} [rise]     view 'top': a px of a wall's face lies one depth byte nearer for every px over the floor, as env.lights.floor
 *   reads it (false: the faces lie at the floor's depth)
 * @property {Ramp} [tops]        view 'top': ramp of the wall tops (default: the rock's, dark)
 * @property {string} [layer]     'surface'  @property {string} [name] 'grid'  @property {number} [seed] the scene's
 */

const GRID_STAGE_OPTIONS = takes('gridStage', 'ramp body pattern form edge deep soft ragged back wood ledge ladder behind cap hang view:top|side face rise tops layer name seed', '', { cap: 'ramp amount' });

/**
 * PAINT A GRID: a bake stage that turns generated (or typed) rows into rock with worked edges, a wall behind it, plank
 * ledges and ladders. There are no tiles in it: every px comes from the grid's surface fields (world/bake.js) and the
 * brushes of paint/surface.js, so no two corners are alike. What is walked on stays on the collision line.
 *   bakeScene({ grid, layers: stack.layers, stages: [gridStage({ ramp: ROCK, back: { ramp: WALL }, wood: WOOD }), …] })
 * Rock and planks are only what it does when it is told nothing else. The hull of a ship in space:
 *   gridStage({ ramp: { 1: STEEL, 2: PIPE }, pattern: patternOf('panels', { cell: [32, 16] }), form: (s) => formBevel(s), soft: 0, ragged: 0, deep: 0, edge: 400,
 *     ledge: (pb, { x, y, len }) => { for (let u = 0; u < len; u++) pb.put(x + u, y, STEEL[8]); }, behind: { 2: { form: (s) => formBevel(s, { profile: 'round' }), pattern: null } } })
 * @param {GridStageOptions} o @returns {import('./bake.js').StageDef}
 */
export function gridStage(o) {
  GRID_STAGE_OPTIONS(o);
  return { name: o.name ?? 'grid', *paint(ctx) {
    const S = ctx.surface, g = ctx.grid, pb = ctx.layers[o.layer ?? 'surface'];
    if (!g || !S || !pb) throw new Error(`gridStage: needs bakeScene({ grid }) and a layer "${o.layer ?? 'surface'}"`);
    const seed = o.seed ?? ctx.seed, W = S.w, H = S.h, N = W * H, edge = o.edge ?? 14, deep = o.deep ?? 3;
    const first = Array.isArray(o.ramp) ? o.ramp : Object.values(o.ramp)[0], rampOf = (/** @type {number} */ m) => /** @type {Ramp} */ (Array.isArray(o.ramp) ? o.ramp : o.ramp[m] ?? first);
    const top = o.view === 'top', m = outline(S, g, seed, o.soft ?? (top ? 0 : 5), top ? 0 : o.ragged ?? 5, top), R = maskSurface(m, W, H, { cell: TILE_SIZE, edgeSolid: true });
    if (ctx.due()) yield;
    if (top) { paintPlan(pb, m, R, o, rampOf, seed); return; }

    // the rock: a worked crust that goes calm and dark towards the core
    const shape = shapeMask(m, W, H), form = o.form ? o.form(shape) : formRelief({ surface: R, round: Math.max(4, edge * 0.6), bumps: [[0.045, 4.4], [0.13, 1.5]], seed, depth: 2 });
    for (const mat of new Set(m)) if (mat) {
      const ramp = rampOf(mat);
      paintSurface(pb, shape, form, { ramp, body: o.body ?? ramp.length >> 1, occ: 255, seed, pattern: crust(R, seed, edge, deep, o.pattern ?? null) }, { z: Z.SURFACE, part: mat });
      if (ctx.due()) yield;
    }
    // what hangs goes on before the wall: it is only laid over empty px
    if (o.hang) hangUnder(pb.brush({ z: Z.SURFACE + 0.008, occ: 0, emis: 0, nx: 0, ny: 0 }), { colors: o.hang, density: 0.4, min: 2, max: 16, seed: seed + 9 });
    for (const mat of new Set(S.back)) if (mat) {         // tiles that only stand behind (kind EMPTY with a material)
      const row = optionOf(o.behind, mat);
      if (row === false) continue;
      const { form, wobble = 1, ...look } = row ?? {};
      const shape = shapeEdge(shapeFn(0, 0, W, H, (x, y) => (S.back[y * W + x] === mat && !m[y * W + x] ? 1 : 0)), { kind: 'wobble', amp: wobble, cell: 9, seed: seed + mat });
      paintSurface(pb, shape, form ? form(shape) : formRelief({ shape, round: 5, bumps: [[0.12, 1.6]], seed }),
        { ramp: rampOf(mat), occ: 0, seed, pattern: patternOf('streaks', { along: 'v', cell: [40, 3], seed: seed + mat }), wear: 0.3, ...look }, { z: Z.PROP + 0.02 });
    }
    if (o.back) {
      const B = o.back, tex = B.pattern ?? patternOf('clumps', { cell: [23, 15], seed: seed + 3 });
      const all = shapeFn(0, 0, W, H, (x, y) => (B.open && B.open(x, y) ? 0 : 1)), V = maskSurface(all.m, W, H, { edgeSolid: true });
      paintSurface(pb, shapeOp(all, shape, 'sub'), B.form ? B.form(all) : formRelief({ surface: V, round: B.open ? 5 : 1, bulge: B.open ? undefined : 0, bumps: [[0.03, 7], [0.09, 2.2]], seed: seed + 5 }), {
        ramp: B.ramp, body: B.body ?? Math.max(1, (B.ramp.length >> 1) - 1), occ: 0, seed,
        // a step darker where the rock stands on it, a worn rim where it is broken through
        pattern: (F, M) => { const i = F.y * W + F.x; return tex(F, M) + Math.round((valueNoise(F.x * 0.02, F.y * 0.026, seed + 7) - 0.5) * 3) - (R.distOut[i] <= 3 ? 1 : 0) + (V.dist[i] <= 2 ? 1 : 0); },
      }, { z: Z.WALL });
      if (ctx.due()) yield;
    }

    if (o.cap) growCap(pb, S, m, seed, o.cap.ramp, o.cap.amount ?? 0.5);
    if (ctx.due()) yield;
    const wood = o.wood ?? first, solid = (/** @type {number} */ x, /** @type {number} */ y) => x < 0 || y < 0 || x >= W || y >= H || m[y * W + x] > 0;
    /** @param {import('./bake.js').SurfaceRun[]} runs @param {GridStageOptions['ledge']} option @param {RunPainter} usual @param {{ z: number, occ: number }} brush */
    const paintRuns = (runs, option, usual, brush) => {
      const at = { solid, runs, seed, ctx };
      for (const run of runs) {
        const own = optionOf(option, run.mat);
        if (own !== false) (typeof own === 'function' ? own : usual)(pb.brush({ ...brush, emis: 0, nx: 0, ny: 0, mat: 0, ao: 0 }), run, at);
      }
    };
    paintRuns(ledgeRuns(g, o.ledge !== undefined), o.ledge, (_, run, at) => paintLedge(pb, run, at, wood), { z: Z.SURFACE - 0.008, occ: 255 });
    paintRuns(S.ladders.map((run) => {                    // up to the underside of a deck laid over its head
      const i = (run.ty - 1) * g.w + run.tx, deck = run.ty < 1 || g.kinds[i] !== TILE.ONEWAY ? 0 : typeof optionOf(o.ledge, g.mats[i]) === 'object' || o.ledge === undefined ? PLANK : TILE_SIZE;
      return { ...run, y: run.y - deck, len: run.len + deck };
    }), o.ladder, (_, run) => paintLadder(pb, run.x, run.y, run.len, wood, seed), { z: Z.PROP - 0.008, occ: 0 });
    pb.brush({ z: Z.SURFACE, occ: 255, emis: 0, nx: 0, ny: 0, mat: 0, ao: 0 });
  } };
}

/** What an option says for one material: itself, or its entry in { [material]: … }, {} where it names others only. @param {any} option @param {number} mat */
const optionOf = (option, mat) => option?.[mat] ?? (option && typeof option === 'object' && /^\d/.test(Object.keys(option)[0]) ? {} : option);

/**
 * The painted outline of a grid: its tiles rounded off over `soft` px, ragged undersides, wandering walls, chipped
 * corners. Rock is taken away, and laid into corners the walls make; the two rows that are walked on stay. A plan
 * (seen from above) is only rounded.
 * @param {import('./bake.js').Surface} S @param {import('./grid.js').Grid} g @param {number} seed @param {number} soft @param {number} ragged
 * @param {boolean} plan @returns {Uint8Array} material per px, 0 = open
 */
function outline(S, g, seed, soft, ragged, plan) {
  const W = S.w, H = S.h, m = new Uint8Array(W * H), chips = cornerChips(S, seed), cut = { under: ragged, side: ragged >> 1 }, r = Math.max(0, Math.round(soft)), keep = plan ? 0 : 2;
  // how much of the (2r + 1) square round a px is rock, from running sums; past the border counts as rock
  const sum = new Int32Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += S.solid[y * W + x] ? 1 : 0; sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + row; } }
  const share = (/** @type {number} */ x, /** @type {number} */ y) => {
    const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(W, x + r + 1), y1 = Math.min(H, y + r + 1), n = (2 * r + 1) * (2 * r + 1), inn = (x1 - x0) * (y1 - y0);
    return (sum[y1 * (W + 1) + x1] - sum[y0 * (W + 1) + x1] - sum[y1 * (W + 1) + x0] + sum[y0 * (W + 1) + x0] + n - inn) / n;
  };
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const k = S.solid[i], near = r > 0 && (k ? S.dist[i] <= r : S.distOut[i] <= 3), n = near ? 0.5 + (valueNoise(x * 0.11, y * 0.11, seed + 41) - 0.5) * 0.12 : 0;
    if (k) { if (!(S.up[i] > keep && ((near && share(x, y) < n) || (ragged > 0 && (chips[i] || erodeEdge(S, i, x, y, seed, cut)))))) m[i] = k; }
    else if (near && share(x, y) > n + 0.04) m[i] = S.solidAt(x - 3, y) || S.solidAt(x + 3, y) || S.solidAt(x, y + 3) || S.solidAt(x, y - 3) || 1;
  }
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const k = g.kinds[(y >> 3) * g.w + (x >> 3)];
    if (k === TILE.CRUMBLE || k === TILE.BREAKABLE) m[i] = 0; else if (m[i] === 255) m[i] = 1;      // (255: from outside the grid)
  }
  return m;
}

/**
 * The rock's texture: broken stones, each of ONE tone that falls with its depth in the rock, cracks between them, a worn
 * line along the tops and a dark one underneath. `pattern` replaces the stones.
 * @param {import('./bake.js').Surface} R fields of the painted outline @param {number} seed @param {number} edge @param {number} deep
 * @param {import('../paint/form-material.js').Pattern | null} pattern @returns {import('../paint/form-material.js').Pattern}
 */
function crust(R, seed, edge, deep, pattern) {
  const W = R.w, H = R.h, cw = 15, ch = 9, cell = createCellSample();
  const zoneAt = (/** @type {number} */ d) => (d < edge * 0.45 ? 0 : d < edge ? 1 : d < edge * 1.9 ? 2 : 3);
  return (F, M) => {
    const x = F.x, y = F.y, i = y * W + x, d = R.dist[i];
    let step = 0, zone = 0;
    if (pattern) { step = pattern(F, M); zone = zoneAt(d + (valueNoise(x * 0.07, y * 0.07, seed + 23) - 0.5) * edge); if (zone > 2) step = 0; } else {
      worleyInto(cell, (x + 5 * valueNoise(x * 0.06, y * 0.09, seed + 2)) / cw, (y + 4 * valueNoise(x * 0.05, y * 0.05, seed + 3)) / ch, seed);
      const cx = Math.max(0, Math.min(W - 1, Math.round(x + cell.dx * cw))), cy = Math.max(0, Math.min(H - 1, Math.round(y + cell.dy * ch))), dc = R.dist[cy * W + cx] || 1;
      zone = zoneAt((dc + d) / 2 + (cell.id - 0.5) * edge * 0.7);
      if (zone < 3) {
        if (cell.f2 - cell.f1 < 0.1) { step--; PAT.dz = 2; } else { PAT.nx = -cell.dx * 0.7; PAT.ny = -cell.dy * 0.7; if (cell.id > 0.86) step++; else if (cell.id < 0.12) step--; }
      }
    }
    PAT.dz += reliefZ(R, i);
    return step + edgeStep(R, i, x, y, seed, { topRows: 2, underRows: 1 }) - Math.min(deep, zone);
  };
}

/**
 * A map from above: the tops of the walls dark with a lit rim, `face` px of wall upright over the floor, the floor. The
 * tops cast (a torch throws their shadow and stays out of the next room); faces and floor do not.
 * @param {any} pb @param {Uint8Array} m @param {import('./bake.js').Surface} R @param {GridStageOptions} o @param {(mat: number) => Ramp} rampOf @param {number} seed
 */
function paintPlan(pb, m, R, o, rampOf, seed) {
  const W = R.w, H = R.h, face = o.face ?? 16, F0 = formFlat();
  const wall = o.pattern ?? patternOf('courses', { cell: [15, 8], seed: seed + 1 }), floor = o.back?.pattern ?? patternOf('courses', { cell: [24, 16], tall: 0.3, seed: seed + 2 });
  const at = (/** @type {any} */ F) => F.y * W + F.x;
  for (const mat of new Set(m)) if (mat) {
    const ramp = rampOf(mat), tops = o.tops ?? ramp, part = (/** @type {boolean} */ front) => shapeFn(0, 0, W, H, (x, y) => (m[y * W + x] === mat && R.dn[y * W + x] <= face === front ? 1 : 0));
    paintSurface(pb, part(false), F0, { ramp: tops, body: Math.min(1, tops.length - 1), occ: 255, seed,
      pattern: (F) => { const i = at(F), rim = R.dn[i] === face + 1 || R.up[i] === 1 || R.lf[i] === 1 || R.rt[i] === 1; return rim ? 2 : 0; } }, { z: Z.SURFACE });
    paintSurface(pb, part(true), formPlane({ axes: [1, 0, 0, 1], normal: [0, 0.5] }), { ramp, body: o.body ?? ramp.length >> 1, occ: 0, seed, wear: 0.3,
      pattern: (F, M) => { const d = R.dn[at(F)]; return wall(F, M) + (d === face ? 1 : d <= 2 ? -2 : d <= 5 ? -1 : 0); } }, { z: o.rise ? (F) => Z.WALL - R.dn[at(F)] / 255 : Z.WALL });
  }
  const B = o.back ?? { ramp: rampOf(0) };                  // (material 0, none: the first ramp)
  // holes in the floor: nothing is painted there but the cut edge of the floor under their far rim, darker as it goes down
  const lip = Math.max(3, Math.round(face * 0.45)), gap = B.open ? new Uint8Array(W * H) : null;
  if (gap && B.open) for (let i = 0, y = 0; y < H; y++) for (let x = 0; x < W; x++, i++) if (!m[i] && B.open(x, y)) gap[i] = Math.min(255, y ? gap[i - W] + 1 : 255);
  const rim = (/** @type {number} */ i) => (gap && (gap[i + 1] || gap[i - 1] || gap[i + W] || gap[i - W]) ? 1 : 0);
  paintSurface(pb, shapeFn(0, 0, W, H, (x, y) => (m[y * W + x] || (gap && gap[y * W + x]) ? 0 : 1)), F0, { ramp: B.ramp, body: B.body ?? (B.ramp.length >> 1) - 1, occ: 0, seed, wear: 0.3,
    pattern: (F, M) => floor(F, M) - (R.distOut[at(F)] <= 2 ? 1 : 0) + rim(at(F)) }, { z: Z.WALL });
  if (gap) paintSurface(pb, shapeFn(0, 0, W, H, (x, y) => { const d = gap[y * W + x]; return d && d <= lip ? 1 : 0; }), formPlane({ axes: [1, 0, 0, 1], normal: [0, 0.5] }), { ramp: rampOf(0), body: o.body ?? rampOf(0).length >> 1, occ: 0, seed, wear: 0.3,
    pattern: (F, M) => wall(F, M) - Math.round((3 * gap[at(F)]) / lip) }, { z: Z.WALL + 0.004 });
}

/** What settles on the tops: lumps with bald gaps (paint/surface.js capColumn), thicker under open sky. @param {any} pb @param {import('./bake.js').Surface} S @param {Uint8Array} m @param {number} seed @param {Ramp} ramp @param {number} amount */
function growCap(pb, S, m, seed, ramp, amount) {
  const body = ramp.length >> 1;
  pb.brush({ z: Z.SURFACE - 0.032, occ: 255, emis: 0, nx: 0, ny: -0.35 });      // nearer than the lip of the rock
  for (const run of [...S.tops, ...S.slopes]) if (run.kind !== TILE.ONEWAY) for (let x = run.x; x < run.x + run.len; x++) {
    let y = run.y;
    if (run.dir) { y -= 8; while (y < S.h && !S.solidAt(x, y)) y++; }
    const t = capColumn(x, run.y, seed, { scale: amount, maxDepth: 18 });
    for (let ue = 0; ue < t; ue++) if (capOwner(x, ue) && m[(y + ue) * S.w + x]) pb.put(x, y + ue, rampAt(ramp, body + capZone(x, ue, seed)));
    if (t > 2 && hash2(x, run.y, seed + 61) < 0.3) pb.put(x, y - 1, rampAt(ramp, body + (hash2(x, run.y, seed + 62) < 0.5 ? 1 : 0)));      // a blade over the line
  }
}

/** Runs of one-way tiles, a ladder that crosses one no gap in it. @param {import('./grid.js').Grid} g @param {boolean} byMat a change of material ends a run */
function ledgeRuns(g, byMat) {
  /** @type {import('./bake.js').SurfaceRun[]} */ const out = [];
  for (let ty = 0; ty < g.h; ty++) for (let tx = 0; tx < g.w; tx++) if (g.kinds[ty * g.w + tx] === TILE.ONEWAY) {
    const x0 = tx, i = ty * g.w, mat = g.mats[i + tx], goes = (/** @type {number} */ u) => u < g.w && g.kinds[i + u] === TILE.ONEWAY && (!byMat || g.mats[i + u] === mat);
    while (goes(tx + 1) || (g.kinds[i + tx + 1] === TILE.LADDER && goes(tx + 2))) tx++;
    out.push({ tx: x0, ty, x: x0 * TILE_SIZE, y: ty * TILE_SIZE, len: (tx - x0 + 1) * TILE_SIZE, mat, kind: TILE.ONEWAY });
  }
  return out;
}

/** px the built-in ledge is thick */
const PLANK = 4;
/**
 * The built-in ledge: planks with butt ends, a lit top and a dark edge. Something always holds it: a strut where it meets
 * a wall; else ropes from the rock or the ledge above; else posts down to the rock below.
 * @param {any} pb @param {import('./bake.js').SurfaceRun} run @param {GridPaint} at @param {Ramp} ramp
 */
function paintLedge(pb, run, { solid, runs, seed }, ramp) {
  const { x, y, len } = run, b = ramp.length >> 1;
  const wallL = solid(x - 1, y + 2) || solid(x - 3, y + 2), wallR = solid(x + len, y + 2) || solid(x + len + 2, y + 2), tone = (/** @type {number} */ s) => rampAt(ramp, s);
  pb.brush({ z: Z.PROP, occ: 0, emis: 0, nx: 0, ny: 0 });
  for (const [there, px, s] of /** @type {[boolean, number, number][]} */ ([[wallL, x - 2, 1], [wallR, x + len + 1, -1]])) if (there) {
    for (let k = 0; k < 9; k++) { pb.put(px + s * k, y + 12 - k, tone(b - 1)); pb.put(px + s * k, y + 13 - k, tone(b - 2)); }
  }
  if (!wallL && !wallR) {
    const ends = [x + 3, x + len - 5].map((px) => {
      let top = y, foot = y;
      while (!solid(px, top - 1)) top--;
      while (!solid(px, foot)) foot++;
      for (const r of runs) if (r.y < y && px >= r.x && px < r.x + r.len) top = Math.max(top, r.y + PLANK);
      return { px, up: top > 0 ? y - top : Infinity, down: foot < pb.h ? foot - y : Infinity };
    }), up = Math.max(ends[0].up, ends[1].up), down = Math.max(ends[0].down, ends[1].down);
    const ropes = up <= Math.max(96, down);
    for (const e of ends) {
      if (ropes && e.up < Infinity) for (let v = y - e.up; v < y; v++) pb.put(e.px, v, tone(((v + e.px) >> 1) % 3 ? b - 1 : b - 2));
      if (!ropes && e.down < Infinity) for (let v = y + PLANK; v < y + e.down; v++) { pb.put(e.px, v, tone(b - 1)); pb.put(e.px + 1, v, tone(b - 2)); }
    }
  }
  const x0 = x - (wallL ? 3 : 0), x1 = x + len + (wallR ? 3 : 0);
  for (let u = x0; u < x1; u++) {
    const board = Math.floor((u + 40 * hash2(y, 3, seed)) / 11), seam = Math.floor((u + 1 + 40 * hash2(y, 3, seed)) / 11) !== board, t = b + (hash2(board, y, seed + 5) < 0.3 ? -1 : hash2(board, y, seed + 5) > 0.8 ? 1 : 0);
    const low = hash2(board, y, seed + 6) < 0.35 ? PLANK + 1 : PLANK;
    for (let v = 0; v < low; v++) {
      pb.brush({ z: Z.SURFACE - 0.008, occ: 255, emis: 0, nx: 0, ny: v === 0 ? -0.7 : v === low - 1 ? 0.6 : 0 });
      pb.put(u, y + v, tone(seam && v ? b - 2 : v === 0 ? t + 1 : v === low - 1 ? t - 2 : t));
    }
  }
}

/** The built-in ladder, in one column of tiles: two rails, a rung every 4 px, one now and then askew. @param {any} pb @param {number} x @param {number} y @param {number} len @param {Ramp} ramp @param {number} seed */
function paintLadder(pb, x, y, len, ramp, seed) {
  const b = ramp.length >> 1;
  for (let v = 0; v < len; v++) {
    const bow = Math.round(Math.sin((v / Math.max(24, len)) * Math.PI) * 0.6 + (hash2(v >> 4, x, seed) < 0.15 ? 1 : 0));
    pb.brush({ z: Z.PROP - 0.008, occ: 0, emis: 0, nx: -0.4, ny: 0 });
    pb.put(x + 1, y + v, rampAt(ramp, b + (v % 23 === 5 ? -1 : 0)));
    pb.brush({ z: Z.PROP - 0.008, occ: 0, emis: 0, nx: 0.4, ny: 0 });
    pb.put(x + 6, y + v, rampAt(ramp, b - 1));
    if (v % 4 !== 2) continue;
    const slip = hash2(v, x, seed + 8) < 0.12 ? 1 : 0;
    pb.brush({ z: Z.PROP - 0.012, occ: 0, emis: 0, nx: 0, ny: -0.6 });
    for (let u = 0; u < 6 + (bow & 1); u++) pb.put(x + 1 + u, y + v + (slip && u > 3 ? 1 : 0), rampAt(ramp, b + 1));
    pb.brush({ z: Z.PROP - 0.004, occ: 0, emis: 0, nx: 0, ny: 0.5 });
    for (let u = 1; u < 5; u++) pb.put(x + 1 + u, y + v + 1 + (slip && u > 3 ? 1 : 0), rampAt(ramp, b - 2));
  }
}
