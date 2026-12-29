// @ts-check
// fxkit/matter — stuff as cells that fall, flow, burn, melt, freeze and explode: fifteen materials in your ramps, and any of your own.
// Every px is a cell, simulated on the CPU (gameplay asks it in the same tick) and drawn into a live layer
// (renderer.addLiveLayer), so the engine lights it like baked art.
//
//   const matter = life.add(createMatter({ x: 0, y: 0, w: 640, h: 360, layer: play, renderer: r, colors: { sand: SAND, lava: EMBER } }));
//   matter.fill(40, 200, 120, 60, 'water');                      // now; returns the cells set
//   matter.source({ x: 200, y: 20, w: 5, h: 3, put: 'lava', rate: 0.4 });   // a spout: every tick, until .on = false
//   matter.dig(x, y, 6); matter.paint(x, y, 4, 'fire'); matter.blast(x, y, 30);
//   world.addGround(matter);                                     // actors stand on it (phys/mover.js)
//   ps.update(dt, matter, wind.sample);                          // particles hit it; createCollider({ tilemap: matter })
//
// WHICH ONE   This for stuff that heaps, mixes, finds its own way and can be dug or dammed. A brook or lava river whose
// bed nobody changes, and its fall: createMedium. Smoke that billows: lobes/air.js. A wall that breaks in
// pieces: createFracture. Sparks, rain, dust: createParticles (absorb() turns what lands into matter).
//
// MATERIALS   stone ice wood plant (they never move, nor fall when undercut) · sand gravel ash gunpowder (grains) · water
// oil acid lava (liquids) · steam smoke fire (gases) · wall (nothing changes it, not drawn). What they do to each other:
//   lava + water → rubble and steam; lava keeps its own heat, makes rock glow, freezes to stone where it is chilled
//   oil floats on water and burns along its surface · wood burns down to ash and is put out by water · plants burn fast
//   gunpowder: a trail of it is a fuse, a heap a blast that breaks rock into gravel and throws what is loose
//   acid eats what stands or heaps and is used up; water thins it · a plant beside water drinks it and branches · steam rains down again
//   ice melts from 44, water freezes at 12 and boils at 150, sand and gravel sunk in lava melt (all left alone is at 32)
// YOUR OWN    Every material is a row of data; no rule asks for one by name. MATTER_PRESETS has the rows, MATTER_REACTIONS who
// reacts with whom, the type `Stuff` below says what each field does. `materials` adds or changes some:
//   { gold: { like: 'lava', reacts: 'lava', cold: null, colors: GOLD } }         molten: lights in gold, melts sand, burns wood
//   { blue: { like: 'fire', colors: BLUES }, gas: { like: 'oil', burn: { ...MATTER_PRESETS.oil.burn, fire: 'blue' } } }
//
// OPTIONS   x, y, w, h    the region, world px. Its border is a wall
//           layer         a baked play layer (its CPU arrays kept; `name` when it has none). Its solid px (occluder ≥ 128)
//                         become `as` ('stone') and stay in the layer, light and shade included, until something takes them.
//                         as: (x, y) → material of the px there, or null to leave it alone ('wood' burns)
//           cut           { rim 2, ramps, behind, shade } | false: the rim and the inner shade of a hole in the layer *
//           renderer      r. Without it the layer is made on the first life.lights(r)
//           colors        { sand: [...], ... } your ramps, dark to light, gases thin to thick; fire and hot rock take lava's.
//                         Absent: greys. Ready: MATTER_COLORS, rows/matter.js
//           materials     YOUR OWN, above      reactions   [[a, b, a becomes, b becomes, chance a tick], ...]; a is one that
//                         moves; 'burning' = catches fire; chance 0: off
//           cell          px a cell (1 at 640 × 360, follows the frame)      z   depth (Z.SURFACE)
//           glow          { power 12 x cell, radius 23, color (that of what glows), max 20 } the lamps; false = none *
//           drift         1: how far ctx.wind bends gases; 0 in a cave       casts   true; false when it never holds solids
//           onBlast       (x, y, r) => sound, shake; life.impact is told by itself
//           above         { front, back, inset, round }: a slab seen from above *
//           seed 0, unit, plane (live/core.js: everything is then in that layer's px)      * more at createMatter below
//
// CALLS   fill(x, y, w, h, m, only?) · paint(x, y, r, m, only?, share 1) · dig(x, y, r, only?) · heat(x, y, r, ±degrees) ·
//         blast(x, y, r, leaves 'fire'; null: only throws) · source({ x, y, w, h, put, rate, only, vx, vy, spread }): with a
//         speed (px/s) it throws · drain({ x, y, w, h, only, rate }) · absorb(ps, { [RAIN]: 'water' }). `only`: just what is one
//         of these now. 'fire' lights what burns
// ASK     solidAt (rock, grains that lie still) · waterAt · hazardAt (lava, fire, acid) · at → MATTER.* · tempAt · holds(x, y,
//         w, h) bits · countOf(m) · rectSolid, slopeAt (a ground for actors) · seenAt. World px; outside the region: nothing there
// BODIES  life.actor(box, vx, vy) keeps grains and water out of the box: they pile up beside it, splash, close behind it.
//         Without a life: matter.body(x, y, w, h, vx, vy) before each update
//
// LIGHT   What glows lights the room in its colour, through a steady lamp for every 32 × 32 cells that hold some (lights(r),
// done by life.lights). Its px give the global light nothing, or every wall would flicker. A blast flashes with gi: 0.
//
// LOOPS   Simulated, so it stands still in createLife({ loop }): createStitch({ T, warm }).add(matter) steps and closes it. Give
// each source a drain. save(u8) / load(u8) / stateBytes: a rewind, 4 bytes a cell; holes in the layer close again.
//
// COST    640 × 360 cells: 0.5 to 0.8 ms a tick on a laptop when all of it is busy, 0.1 to 0.2 for a pool with a stream, next to
// nothing at rest (a 16 × 16 chunk where nothing moves is not visited).
// LIMITS  Liquids level but have no pressure: none climbs the other arm of a U. Solids do not topple. The layer's px belong to
// the kit while it runs (no createPainted, createFracture there); a tilemap over the same rock does not follow a hole. In
// the air, grains and gases are drawn just before the back wall: props hide them. dispose() when its scene goes.

import { scaleOf } from '../core/scale.js';
import { hexToLinear } from '../core/math.js';
import { valueNoise } from '../core/rng.js';
import { stitchPick } from '../core/stitch.js';
import { often, takes } from '../core/options.js';
import { DEPTH, zToByte } from '../gfx/depth.js';
import { OCC_CAST } from '../gfx/pixelbuf.js';
import { bakeOcclusion } from '../paint/rimbake.js';
import { materialId } from '../gfx/material.js';
import { createProgram, createTexture, FULLSCREEN_VS } from '../gfx/gl.js';
import { instSeed, layerNameOf, onPlane, CLOOP, DSTRIDE, D_BODY, D_IMPACT } from '../live/core.js';

/** The materials by number. Every call takes a number or a name ('sand'); your own materials get numbers from 16 on. */
export const MATTER = Object.freeze({ EMPTY: 0, STONE: 1, SAND: 2, WATER: 3, OIL: 4, LAVA: 5, STEAM: 6, FIRE: 7, ICE: 8, WOOD: 9, ASH: 10, ACID: 11, GUNPOWDER: 12, PLANT: 13, SMOKE: 14, GRAVEL: 15, WALL: 31 });
/** the most cells of one region */
export const MATTER_MAX = 1 << 21;
const { EMPTY, WALL } = MATTER;
/** not materials: what a reaction sets on fire, a cell somebody stands in, and for `hot` the liquid a cell lies in */
const BURNING = 29, BODY = 30, AROUND = 255, OWN_FROM = 16;

/** for what has no colours of its own */
const GREYS = [0x26262e, 0x3c3c46, 0x54545e, 0x70707a];

/** how a thing moves: not at all · falls and heaps up · runs · rises · is the gap the others move through */
const SOLID = 0, GRAINS = 1, LIQUID = 2, GAS = 3, GAP = 4, KINDS = { solid: SOLID, grains: GRAINS, liquid: LIQUID, gas: GAS, gap: GAP };
// A cell is one whole number: material 0-4 | tone 5-7 | temperature 8-15 | life 16-23 | flags. Life: ticks left (gases,
// things on fire), cells a liquid may still run before it rests; grains and rock: 16-17 ticks until it lies still, 18-20 glow
const LIFE = 0xff0000, ONE = 0x10000, REST = 0x30000, GLOW = 0x1c0000, GLOW1 = 0x40000;
/** runs to the right · lava that has cooled · a px of the layer's own · burns · came down in its last move · its tone is part of
 *  the pattern round it: it has not run since it got it */
const DIR = 1 << 24, DULL = 1 << 25, OWN = 1 << 26, LIT = 1 << 27, FELL = 1 << 28, LAID = 1 << 29, TONES = 0xe0;
/** the temperature of everything left alone, and of a thing on fire */
const MILD = 32, FLAME = 230;
const EMPTY_CELL = MILD << 8, WALL_CELL = WALL | MILD << 8, BODY_CELL = BODY | MILD << 8;
/** a chunk is 16 x 16 cells · thrown cells in the air at most · blasts remembered for their light */
const CH = 16, FLY = 1024, BANGS = 4, RINGS = 16;
/** gunpowder blows up when so many cells catch fire in one tick in one chunk, and so many lie within 6 cells of the
 *  middle of the fire (of 113): a heap does, a trail burns along */
const BOOM = 10, HEAP = 60;
const GRAVITY = 0.11, FASTEST = 6;
/** ticks between two steps of a pattern that is carried along, by the ticks a cell takes. Few and each a part of others, so that
 *  neighbours step together */
const BEATS = Uint8Array.from({ length: 64 }, (_, n) => [2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64].reduce((a, b) => (Math.abs(Math.log(b / Math.max(1, n))) < Math.abs(Math.log(a / Math.max(1, n))) ? b : a)));
/** the fx style as it was before */
const DRY = Object.freeze({ blend: /** @type {'alpha'} */ ('alpha'), lit: false, gain: 1, z: 0, air: false, on: null, absorb: 1, ramp: null });
/** ticks a blast's flash lasts */
const FADE = 14;

/**
 * @typedef {{ like?: string, reacts?: string, kind?: 'solid' | 'grains' | 'liquid' | 'gas', weight?: number, pace?: number,
 *   fall?: number, flow?: number, slide?: number, roll?: number, run?: number, creep?: number, carry?: number, heat?: number, temp?: number, keeps?: number,
 *   hot?: readonly [number, string] | null, soaks?: boolean, cold?: readonly [number, string] | null,
 *   burn?: { ticks: readonly [number, number], flame: number, catches: number, leaves?: string, share?: number, bang?: boolean, fire?: string } | null,
 *   kindles?: boolean, life?: readonly [number, number], then?: readonly [string, string, number], tough?: number,
 *   breaks?: string | null, glows?: boolean | string, crowd?: number, harms?: boolean, look?: 'runs' | 'melt' | 'cloud' | 'blaze' | 'none',
 *   crust?: number, clear?: boolean | string | { ramp?: string, alpha?: number, depth?: number, z?: number }, lights?: number, opaque?: boolean, tints?: string, grain?: readonly [number, number] | null, veins?: boolean,
 *   shades?: readonly number[], rows?: readonly [number, number, number], simmer?: number, cap?: number, shine?: number,
 *   light?: import('../gfx/material.js').LightProps, colors?: readonly number[] }} Stuff
 *   like      start from the row of this material · reacts: and take part in all its reactions, in its place
 *   kind      solid: never moves · grains: falls and heaps up · liquid · gas
 *   weight    grains and liquids sink through a lighter liquid (oil 8, water 10, sand 26, lava 27)
 *   pace      how far it gets in a tick: 2 a cell down, 1 a cell sideways; for a grain 4 a cell down a slope, 8 through a liquid
 *   fall, flow, slide   0..1, the chance in a tick to go when it could: down (a gas: up), sideways, down a slope
 *   roll      0..1: how often a grain that comes down rolls on over a flat cell: flatter heaps
 *   run       cells a liquid runs sideways between two falls (250 at most)
 *   creep     0..1: how often in a tick a liquid that lies on another one goes a cell on. Absent: it runs over it as over
 *             rock, and is everywhere at once; oil 0.6: a film that spreads, with an edge
 *   carry     only the cells at the surface of a liquid run; those under them take the pattern along at so many times the mean
 *             speed of the flow (lava, oil 3; 30 cells a second at most). 0: the body stands, as in quick water, which stirs itself
 *   heat      0..1 how well it conducts · temp 0..255 when it is made (32) · keeps: warms itself up to this
 *   hot, cold [temperature, what it becomes] · soaks: hot counts only for a cell with a liquid made at 100 or more on three
 *             sides; it may then become 'around', that liquid
 *   burn      ticks [at least, more by chance] · flame, catches 0..1 a tick: it throws a flame, it lights a neighbour ·
 *             leaves this in `share` of the cells · bang: a heap of it blows up · fire: the flames it burns with ('fire')
 *   kindles   put on what burns it lights it, instead of taking its place
 *   life      gases: ticks [at least, more by chance]; then [what is left, or else this, how often]
 *   tough     0..1: a blast breaks it within 1 - tough of its reach · breaks: into these grains
 *   crowd     a reaction makes it only where at most so many of the 8 cells round it are the same: it branches
 *   look      a liquid 'runs', or is a 'melt': bright by itself, a `crust` under that temperature, where it lights half ·
 *             a gas is a 'cloud' or a 'blaze' of flames · 'none': not drawn, it still acts and lights; the page draws its own
 *             (flames as tongues, bubbles as sprites) where words() or countOf() finds it
 *   clear     a liquid that `runs`, seen through: only its surface and what falls are drawn, whatever lies in the rest shows in the
 *             steps of the liquid's own ramp, and takes more of its dark ones with depth. true, the name of a ramp of
 *             r.registerRamps, or { ramp, alpha 0.6 at the bottom, depth 72 cells to there, z: what is nearer stays dry (Z.ACTOR
 *             + 0.01: figures; 0: nothing) }. It is drawn by life.drawFx(r.fx), without a life by matter.drawFx(r.fx) each frame
 *   lights    0..1: how much a cell of it, or the flames of what burns, light the room, in its colour; lamps do it
 *   shine     0..255: how bright its px are themselves (they light nothing) · opaque: a solid lets no light through
 *   glows     hot, it glows as bright as this material and in its colours (true: 'lava') · tints: its colours, if none are given
 *   grain     [w, h] cells of one tone (absent: each cell its own) · veins: thin bright lines between them
 *   shades    colours by place, 0 dark .. 7 light: a liquid [surface, under it, body, deep; while it falls: as under it], a solid [darkest, lightest] ·
 *             cap: a solid's top px so many shades lighter · light: gfx/material.js light props
 *   rows      a liquid: the rows under its surface at which the next of its shades begins ([1, 2, 7]; 40 at most), counted from the
 *             top of each column: under a roof that steps down into it they jump at the step (a level roof there, or one shade). The borders
 *             stray from them, by 6 at most, and drift. With rows of your own a melt's veins are two shades over the place
 *             they run through: a dark skin over a bright deep
 *   simmer    0..15 px (0): the pattern of a liquid goes round in circles that wide, so that a body at rest is alive. One
 *             turn takes 8 s; in a createStitch loop a whole number of turns fits. `clear` matter has no pattern: marks on it instead
 */
/** q, frozen all the way down @template T @param {T} q @returns {T} */
const frozen = (q) => { for (const v of Object.values(/** @type {any} */ (q))) if (v && typeof v === 'object') frozen(v); return Object.freeze(q); };
/** The materials, a row each. Copy one into `materials` under a name of its own and change it, or say `like`. */
export const MATTER_PRESETS = frozen(/** @type {Record<string, Stuff>} */ ({
  stone: { kind: 'solid', heat: 0.16, glows: 'lava', tough: 0.5, breaks: 'gravel', opaque: true, grain: [7, 4], shades: [1, 6] },
  gravel: { kind: 'grains', weight: 26, pace: 8, slide: 0.55, roll: 0.5, heat: 0.12, glows: 'lava', tints: 'stone', hot: [190, 'around'], soaks: true },
  sand: { kind: 'grains', weight: 26, pace: 8, slide: 0.75, roll: 0.8, heat: 0.12, glows: 'lava', hot: [200, 'around'], soaks: true },
  ash: { kind: 'grains', weight: 11, pace: 3, fall: 0.6, slide: 0.7, roll: 0.9, heat: 0.06, hot: [200, 'smoke'], soaks: true },
  gunpowder: { kind: 'grains', weight: 17, pace: 8, slide: 0.7, roll: 0.7, heat: 0.1, hot: [110, 'burning'], burn: { ticks: [6, 6], flame: 0.3, catches: 0.5, bang: true } },
  water: { kind: 'liquid', weight: 10, pace: 8, heat: 0.38, hot: [150, 'steam'], cold: [12, 'ice'], grain: [14, 3], shades: [7, 5, 3, 2] },
  oil: { kind: 'liquid', weight: 8, pace: 8, flow: 0.9, heat: 0.19, hot: [145, 'burning'], burn: { ticks: [90, 0], flame: 0.16, catches: 0.5 }, grain: [6, 2], shades: [6, 4, 3, 2], creep: 0.6, carry: 3 },
  acid: { kind: 'liquid', weight: 12, pace: 7, heat: 0.3, hot: [180, 'smoke'], harms: true, grain: [3, 3], shades: [7, 5, 4, 3], shine: 60 },
  lava: { kind: 'liquid', weight: 27, pace: 5, fall: 0.92, flow: 0.5, heat: 0.5, temp: 250, keeps: 250, cold: [110, 'stone'], harms: true, look: 'melt', crust: 170, lights: 1, shine: 150, grain: [9, 5], veins: true, shades: [6, 5, 4, 3], carry: 3 },
  steam: { kind: 'gas', temp: 120, fall: 0.92, flow: 0.5, life: [100, 126], then: ['empty', 'water', 0.27] },
  smoke: { kind: 'gas', fall: 0.8, flow: 0.5, life: [60, 126], then: ['empty', 'empty', 0] },
  fire: { kind: 'gas', heat: 0.47, temp: 220, fall: 0.95, flow: 0.3, life: [12, 30], then: ['empty', 'smoke', 0.16], harms: true, kindles: true, look: 'blaze', lights: 1, shine: 200, tints: 'lava' },
  ice: { kind: 'solid', heat: 0.3, temp: 4, hot: [44, 'water'], tough: 0.2, breaks: null, grain: [7, 3], shades: [2, 5], cap: 2 },
  wood: { kind: 'solid', heat: 0.1, hot: [118, 'burning'], burn: { ticks: [170, 160], flame: 0.13, catches: 0.03, leaves: 'ash', share: 0.35 }, tough: 0.35, breaks: 'ash', grain: [11, 1], shades: [1, 6] },
  plant: { kind: 'solid', heat: 0.1, hot: [100, 'burning'], burn: { ticks: [16, 30], flame: 0.22, catches: 0.6, leaves: 'ash', share: 0.12 }, tough: 0.1, breaks: null, crowd: 3, grain: [3, 2], shades: [1, 4], cap: 2 },
}));

/** Two cells that touch: [a, b, a becomes, b becomes, the chance a tick]. `a` is the one that moves and looks round. */
export const MATTER_REACTIONS = frozen(/** @type {[string, string, string, string, number][]} */ ([
  ['lava', 'water', 'gravel', 'steam', 0.43], ['lava', 'acid', 'gravel', 'smoke', 0.43], ['lava', 'ice', 'lava', 'water', 0.25],
  ['lava', 'oil', 'lava', 'burning', 0.35], ['lava', 'wood', 'lava', 'burning', 0.1], ['lava', 'plant', 'lava', 'burning', 0.3], ['lava', 'gunpowder', 'lava', 'burning', 0.8],
  ['fire', 'oil', 'fire', 'burning', 0.8], ['fire', 'wood', 'fire', 'burning', 0.08], ['fire', 'plant', 'fire', 'burning', 0.5], ['fire', 'gunpowder', 'fire', 'burning', 0.9],
  ['fire', 'water', 'smoke', 'water', 0.47], ['fire', 'ice', 'empty', 'water', 0.15], ['steam', 'ice', 'water', 'ice', 0.1],
  ['water', 'plant', 'plant', 'plant', 0.06], ['acid', 'water', 'water', 'water', 0.02],
  ['acid', 'stone', 'smoke', 'empty', 0.012], ['acid', 'gravel', 'smoke', 'empty', 0.03], ['acid', 'sand', 'smoke', 'empty', 0.03], ['acid', 'ash', 'smoke', 'empty', 0.2],
  ['acid', 'wood', 'smoke', 'empty', 0.05], ['acid', 'plant', 'smoke', 'empty', 0.2], ['acid', 'ice', 'water', 'empty', 0.1], ['acid', 'gunpowder', 'smoke', 'empty', 0.1],
]));

/** 30 bits of a cell, a place or whatever is counted @param {number} x @param {number} y @param {number} s */
function hash3(x, y, s) {
  let h = Math.imul(x, 0x27D4EB2D) ^ Math.imul(y, 0x165667B1) ^ Math.imul(s, 0x9E3779B1);
  h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D);
  h = Math.imul(h ^ (h >>> 12), 0x297A2D39);
  return (h ^ (h >>> 15)) >>> 2;
}
/** soft patches gx x gy cells large, 0..255 @param {number} x @param {number} y @param {number} gx @param {number} gy @param {number} s */
function patch(x, y, gx, gy, s) {
  const a = Math.floor(x / gx), b = Math.floor(y / gy), p = (((x - a * gx) * 256) / gx) | 0, q = (((y - b * gy) * 256) / gy) | 0;
  const u = (p * p * (768 - 2 * p)) >> 16, v = (q * q * (768 - 2 * q)) >> 16;
  const c = hash3(a, b, s) & 255, d = hash3(a, b + 1, s) & 255, e = c + ((((hash3(a + 1, b, s) & 255) - c) * u) >> 8), f = d + ((((hash3(a + 1, b + 1, s) & 255) - d) * u) >> 8);
  return e + (((f - e) * v) >> 8);
}

const SLAB_OPTIONS = often(takes('slabAt', 'front back inset', 'round'));          // (it takes createMatter's `above` as it is)

/**
 * A cross-section with depth, seen a little from above (option `above`): at what depth is something met on the screen at
 * (x, y)? 0 = on its front face, up to front + back = at its far edge, -1 = nothing stands there. What is met at depth k
 * is the cell (x, y - front + k) of the section. Paint the rock of such a scene by it: a front face where it is 0, a top
 * that recedes where it is more, at depth z + SLAB_DEPTH * k / (front + back).
 * @param {(x: number, y: number) => any} stands is there something in the section at (x, y)? @param {number} x @param {number} y
 * @param {{ front?: number, back?: number, inset?: number }} q @param {number} [x0] @param {number} [x1] the first and the last px across, for `inset`
 */
export function slabAt(stands, x, y, q, x0 = -Infinity, x1 = Infinity) {
  SLAB_OPTIONS(q);
  const F = q.front ?? 0, D = F + (q.back ?? 0), I = q.inset ?? 0;
  for (let k = 0; k <= D; k++) {
    const a = D ? Math.floor((I * k) / D) : 0;
    if (x < x0 + a || x > x1 - a) return -1;
    if (stands(x, y - F + k)) return k;
  }
  return -1;
}
/** how much farther (z) the far edge of a slab is than its front face */
export const SLAB_DEPTH = 0.03;

/** The tables of one kit: the materials' columns by number, who reacts with whom, and the sets the rules ask for, as bits.
 *  @param {Record<string, Stuff>} [more] @param {any[]} [reactions] */
function compile(more = {}, reactions = []) {
  const names = new Array(32).fill(''), /** @type {(Stuff | null)[]} */ rows = new Array(32).fill(null), /** @type {Map<string, number>} */ ids = new Map([['burning', BURNING]]);
  for (const [k, m] of Object.entries(MATTER)) { const n = k.toLowerCase(); names[m] = n; ids.set(n, m); rows[m] = MATTER_PRESETS[n] ?? null; }
  rows[EMPTY] = { kind: /** @type {any} */ ('gap') };
  let next = OWN_FROM;
  for (const n of Object.keys(more)) if (!ids.has(n)) { if (next >= BURNING) throw new Error(`createMatter: more than ${BURNING - OWN_FROM} materials of your own`); names[next] = n; ids.set(n, next++); }
  const id = (/** @type {number | string} */ q) => {
    const m = typeof q === 'number' ? q : ids.get(q);
    if (m === undefined || !(m === BURNING || names[m])) throw new Error(`createMatter: no material "${q}" (there are ${names.filter(Boolean).join(', ')})`);
    return m;
  };
  for (const [n, q] of Object.entries(more)) {
    const from = rows[q.like !== undefined ? id(q.like) : id(n)];
    if (!from && (q.like !== undefined || !q.kind)) throw new Error(`createMatter: material "${n}" needs a kind, or \`like\` a material that comes before it`);
    rows[id(n)] = { ...from, ...q };
  }
  const col = (/** @type {(r: Stuff, m: number) => number} */ f) => Uint8Array.from({ length: 32 }, (_, m) => { const r = rows[m]; return r ? f(r, m) : 0; });
  const p = (/** @type {number | undefined} */ v, /** @type {number} */ d) => Math.max(0, Math.min(255, Math.round((v ?? d) * 255)));
  const set = (/** @type {(r: Stuff, m: number) => any} */ f) => { let b = 0; for (let m = 0; m < 29; m++) { const r = rows[m]; if (r && f(r, m)) b |= 1 << m; } return b; };
  const kind = col((r) => /** @type {any} */ (KINDS)[r.kind ?? 'solid']), w = (/** @type {number} */ m) => rows[m]?.weight ?? 10;
  const to = (/** @type {readonly [number, string] | null | undefined} */ q) => (q ? id(q[1]) : 0);
  const RX = new Uint16Array(32 * 32 * 3), partners = new Int32Array(32);
  // `reacts`: the reactions of that material once more with this one in its place, first, so that rows of its own win
  let list = [...MATTER_REACTIONS, ...reactions], copied = 0;
  rows.forEach((r, m) => {
    if (!r || !r.reacts || id(r.reacts) === m) return;
    const more1 = list.filter((q) => q[0] === r.reacts || q[1] === r.reacts).map((q) => /** @type {any} */ (q.map((v) => (v === r.reacts ? names[m] : v))));
    copied += more1.length; list = [...more1, ...list];
  });
  list.forEach(([a, b, a2, b2, c], n) => {
    const i = id(a), j = id(b), at = (i * 32 + j) * 3;
    if (kind[i] !== LIQUID && kind[i] !== GAS && kind[i] !== GRAINS) { if (n < copied) return; throw new Error(`createMatter: reaction ${a} + ${b}: the first has to be one that moves`); }
    if (c > 0 && !(b2 === 'burning' && !rows[j]?.burn)) partners[i] |= 1 << j; else partners[i] &= ~(1 << j);
    RX[at] = id(a2); RX[at + 1] = id(b2); RX[at + 2] = Math.max(1, Math.min(256, Math.round(c * 256)));
  });
  // The picture's codes: eight for each material from 16 on. What is hot and what burns has codes for each colour it can have,
  // ten and three; the first colour of each has a place under 16, any other comes after the materials. A liquid on fire has one
  // of its own, 2 or after all these: its film and its fire have an edge, so a cell has to say what burns there
  const blaze = col((r) => (r.burn ? id(r.burn.fire ?? 'fire') : 0)), glow = col((r, m) => (r.glows && (kind[m] === SOLID || kind[m] === GRAINS) ? id(r.glows === true ? 'lava' : r.glows) : 0));
  let codes = 16 + next * 8;
  const block = (/** @type {Uint8Array} */ of, /** @type {number} */ size, /** @type {number} */ first) => {
    const at = new Map();
    return Uint8Array.from(of, (q) => { if (q && !at.has(q)) { at.set(q, at.size ? codes : first); if (at.size > 1) codes += size; } return q ? at.get(q) : 0; });
  };
  const heatAt = block(glow, 10, 3), fireAt = block(blaze, 3, 13);
  if (codes > 256) throw new Error(`createMatter: ${next - OWN_FROM} materials of your own leave no room for so many colours in \`glows\` and \`burn.fire\``);
  let spare = 2;
  const litAt = blaze.map((q, m) => { if (!q || kind[m] !== LIQUID) return fireAt[m]; const at = spare; spare = codes < 256 ? codes++ : 0; return at || fireAt[m]; });
  return {
    names, rows, id, kind, RX, partners, blaze, glow, heatAt, fireAt, litAt,
    crust: col((r) => r.crust ?? 0), gives: col((r) => Math.round((r.lights ?? 0) * 16)), carry: col((r, m) => (kind[m] === LIQUID ? Math.round((r.carry ?? 0) * 16) : 0)),
    into: Int32Array.from({ length: 32 }, (_, m) => (kind[m] === GRAINS || kind[m] === LIQUID ? set((r, q) => kind[q] === GAP || kind[q] === GAS || (kind[q] === LIQUID && w(q) < w(m))) : 0)),
    pace: col((r) => r.pace ?? 8), go: col((r) => p(r.fall, 1)), ooze: col((r) => p(r.flow, 1)), slide: col((r) => p(r.slide, 0.7)), roll: col((r) => p(r.roll, 0)), creep: col((r, m) => (kind[m] === LIQUID && r.creep !== undefined ? Math.max(1, p(r.creep, 1)) : 0)), fuel: col((r) => r.run ?? 250),
    cond: col((r) => Math.round((r.heat ?? 0) * 128)), t0: col((r) => r.temp ?? MILD), keeps: col((r) => r.keeps ?? 0),
    hot: col((r) => (r.hot ? r.hot[0] : 0)), hotTo: col((r) => (r.hot && r.hot[1] === 'around' ? AROUND : to(r.hot))), soaks: col((r) => (r.soaks || (r.hot && r.hot[1] === 'around') ? 1 : 0)), cold: col((r) => (r.cold ? r.cold[0] : 0)), coldTo: col((r) => to(r.cold)),
    // (a gas and what burns count in steps of two ticks)
    life: col((r) => (r.life ? r.life[0] >> 1 : 0)), lifeR: col((r) => (r.life ? r.life[1] >> 1 : 0)), left: col((r) => (r.then ? id(r.then[0]) : 0)), orElse: col((r) => (r.then ? id(r.then[1]) : 0)), often: col((r) => (r.then ? p(r.then[2], 0) : 0)),
    burn0: col((r) => (r.burn ? Math.max(1, r.burn.ticks[0] >> 1) : 0)), burnR: col((r) => (r.burn ? r.burn.ticks[1] >> 1 : 0)), flame: col((r) => (r.burn ? p(r.burn.flame, 0) : 0)), catches: col((r) => (r.burn ? p(r.burn.catches, 0) : 0)),
    ashTo: col((r) => (r.burn && r.burn.leaves ? id(r.burn.leaves) : 0)), ashP: col((r) => (r.burn ? p(r.burn.share, r.burn.leaves ? 1 : 0) : 0)), bang: col((r) => (r.burn && r.burn.bang ? 1 : 0)),
    tough: col((r) => p(r.tough, 0.3)), breaks: col((r) => (r.breaks ? id(r.breaks) : 0)), crowd: col((r) => r.crowd ?? 8), gx: col((r) => (r.grain ? r.grain[0] : 0)), gy: col((r) => (r.grain ? r.grain[1] : 0)), veins: col((r) => (r.veins ? 1 : 0)),
    FALLS: set((_, m) => kind[m] === GRAINS || kind[m] === LIQUID), LIQUIDS: set((_, m) => kind[m] === LIQUID), RISES: set((_, m) => kind[m] === GAS), LIGHT: set((_, m) => kind[m] === GAS || kind[m] === GAP),
    FUEL: set((r) => r.burn), KINDLES: set((r) => r.kindles), GLOWS: set((_, m) => glow[m]), HARMS: set((r) => r.harms), CHARS: set((r, m) => r.burn && kind[m] === SOLID),
    CARRIED: set((r, m) => kind[m] === LIQUID && r.carry), CREEPS: set((r, m) => kind[m] === LIQUID && r.creep !== undefined), CLEAR: set((r, m) => kind[m] === LIQUID && r.look !== 'melt' && r.look !== 'none' && r.clear), MELTS: set((r, m) => kind[m] === LIQUID && r.look === 'melt'), BLAZES: set((r, m) => kind[m] === GAS && r.look === 'blaze'),
    WET: set((r, m) => kind[m] === LIQUID && (r.temp ?? MILD) < 100), MOLTEN: set((r, m) => kind[m] === LIQUID && (r.temp ?? MILD) >= 100), DOUSE: set((r, m) => kind[m] === LIQUID && !r.harms && !r.burn), WARM: set((r) => (r.temp ?? MILD) !== MILD || r.keeps),
    FIRM: set((_, m) => m !== EMPTY && (kind[m] === SOLID || kind[m] === GRAINS)) | 1 << WALL,
  };
}

const MATTER_OPTIONS = takes('createMatter', 'x y w h cell layer name as renderer colors materials reactions z cut glow casts drift onBlast sleep seed unit above plane', '',
  { cut: 'rim ramps behind shade', glow: 'power radius color max', above: 'front back inset round' });
const DRAIN_OPTIONS = takes('matter.drain', 'x y w h only rate');
const SOURCE_OPTIONS = takes('matter.source', 'x y w h put rate only vx vy spread on remove');

/**
 * `cut`, a hole in the layer, however it came about (dig, blast, melting, fire, acid): the edge of what is left is `rim`
 * steps up its ramp, one px wide, and faces the hole. The ramp is the one of `colors` that holds the px's colour, or of `ramps`
 * (those the layer was painted with). `behind`: the baked layer, or layers, one sees through it. Their occlusion follows the
 * hole, so its walls shade them, and a hole that meets an old cave loses the wall between the two. In the bake:
 * bakeOcclusion(behind, { from: layer, ...shade }), with the same `shade` ({ reach 3, contact 1, crevice 0.6, levels 2 }) here.
 * Shade that was painted into the albedo stays where it is. false: a hole is only a hole.
 * `glow.radius`: from 24 px on each lamp is a pool of light as well in a dark scene, and 12 of them burn the picture out.
 * @typedef {{ x: number, y: number, w: number, h: number, put: number | string, rate: number, only: any, vx: number, vy: number, spread: number, on: boolean, remove: () => void }} MatterSource
 *   writable while it runs
 *
 * `above`: THE REGION AS A SLAB SEEN A LITTLE FROM ABOVE: an aquarium, a cutaway, a trough, a pan. The cells are its middle
 * plane. Its front face lies `front` px lower on the screen, its far edge `back` px higher, its sides come in by `inset` px
 * on the way back; `round`: heaps and plants are so many px lower at the front and at the back than in the middle. A liquid
 * then shows its surface, a heap its top, flames stand in three rows. With `round`, liquid in a dent of a heap is a pond: an
 * oval with the heap all round it. Between walls, or some three times as wide as the slab is deep, it goes through to the front.
 * Rock is the scene's own: paint it with slabAt() and fill its cells with 'wall', which hides what is behind it (so not with
 * `layer`). What is seen at a px of the screen stands in the cell matter.seenAt(x, y).
 * @param {{ x: number, y: number, w: number, h: number, cell?: number, layer?: any, name?: string,
 *   as?: string | number | ((x: number, y: number) => string | number | null) | null, renderer?: any, colors?: Record<string, readonly number[]>,
 *   materials?: Record<string, Stuff>, reactions?: readonly (readonly [string, string, string, string, number])[], z?: number,
 *   cut?: { rim?: number, ramps?: readonly number[][], behind?: any, shade?: { reach?: number, contact?: number, crevice?: number, levels?: number } } | false,
 *   glow?: { power?: number, radius?: number, color?: number, max?: number } | false, casts?: boolean, drift?: number,
 *   onBlast?: ((x: number, y: number, r: number) => void) | null, sleep?: boolean, seed?: number, unit?: number,
 *   above?: { front?: number, back?: number, inset?: number, round?: number } | null,
 *   plane?: import('../live/core.js').PlaneOpts | import('../live/core.js').Plane | null }} o
 */
export function createMatter(o) {
  MATTER_OPTIONS(o);
  const SC = scaleOf(o.unit), cs = Math.max(1, Math.round(o.cell ?? SC.px(1)));
  const X = Math.round(o.x), Y = Math.round(o.y), w = Math.floor(o.w / cs), h = Math.floor(o.h / cs), PW = w * cs, PH = h * cs, sleep = o.sleep !== false, drift = o.drift ?? 1;
  /** the slab: px its front face is lower, its far edge higher, its sides come in, its heaps are round */
  const SB = Int32Array.from([o.above?.front ?? 0, o.above?.back ?? 0, o.above?.inset ?? 0, o.above?.round ?? 0], (v) => Math.max(0, Math.min(63, Math.round(v)))), DEEP = SB[0] + SB[1];
  if (DEEP && o.layer) throw new Error("createMatter: `above` and `layer` do not go together. Paint the rock with slabAt() and fill its cells with 'wall'");
  if (!(w > 0 && h > 0) || w * h > MATTER_MAX) throw new Error(`createMatter: ${w} x ${h} = ${w * h} cells (1 .. ${MATTER_MAX}); raise \`cell\` or take a smaller region`);
  const seed = instSeed(X, Y, o.seed ?? 0) | 0;
  const T = compile(o.materials, o.reactions), id = T.id;
  const { kind, into, RX, partners, pace, go, ooze, slide, roll, creep, fuel, cond, t0, keeps, hot, hotTo, soaks, cold, coldTo, life, lifeR, left, orElse, often, burn0, burnR, flame, blaze, catches, ashTo, ashP, bang, tough, breaks, crowd, crust, gives, carry, gx, gy, veins, heatAt, fireAt, litAt } = T;
  const { FALLS, LIQUIDS, RISES, LIGHT, FUEL, KINDLES, CARRIED, CREEPS, CHARS, GLOWS, HARMS, CLEAR, MELTS, BLAZES, WET, MOLTEN, DOUSE, WARM, FIRM } = T;
  /** what of a cell says that it has not come to rest */
  const STILL = Int32Array.from({ length: 32 }, (_, m) => (kind[m] === GRAINS ? REST : kind[m] === LIQUID ? FELL : 0));
  /** the colours of a material: those given for it, those on its row, those of what it `tints` after or is `like`, greys @returns {readonly number[]} */
  const colours = (/** @type {number} */ m, asked = 0) => {
    const n = T.names[m], own = o.materials?.[n], up = own?.tints ?? (m >= OWN_FROM ? own?.like : undefined) ?? T.rows[m]?.tints;
    return o.colors?.[n] ?? T.rows[m]?.colors ?? (up !== undefined ? o.colors?.[T.names[id(up)]] : undefined) ?? (up !== undefined && !((asked >> m) & 1) ? colours(id(up), asked | 1 << m) : GREYS);
  };
  // The light of what glows has the colour of what glows: a set of lamps for each colour there is, one set for all with glow.color
  const glow = o.glow === false ? null : { power: 12 * cs, radius: 23, max: 20, ...o.glow };
  /** @type {number[]} */ const hues = [], hue = Uint8Array.from({ length: 32 }, (_, m) => {
    if (!gives[m] || !glow) return 0;
    const q = colours(m), c = glow.color ?? q[Math.round((q.length - 1) * 0.6)];
    return hues.includes(c) ? hues.indexOf(c) : hues.push(c) - 1;
  });
  const NH = Math.max(1, hues.length), HUES = hues.map((c) => new Float32Array(hexToLinear(c)));

  // ---- the whole state in one buffer: save() and load() are one copy each
  const S = w + 2, N = S * (h + 2), kw = (w + 15) >> 4, kh = (h + 15) >> 4, K = kw + 2, NK = K * (kh + 2);
  const bw = (kw + 1) >> 1, NB = bw * ((kh + 1) >> 1), NL = NB * NH, LF = 10;   // a light for every 2 x 2 chunks and colour; floats of one
  const words = 8 + N + NK * (3 * NH + 5) + FLY * 5 + BANGS * 5 + NL * LF + w * kh * 2 + RINGS * 4, MEM = new ArrayBuffer(words * 4 + ((NK + 3) & ~3)), BYTES = new Uint8Array(MEM);
  let mem = 0;
  const ints = (/** @type {number} */ n) => { const a = new Int32Array(MEM, mem, n); mem += n * 4; return a; }, floats = (/** @type {number} */ n) => { const a = new Float32Array(MEM, mem, n); mem += n * 4; return a; };
  /** the tick, cells in the air, calls that changed something since the last tick, the next blast's place, 1 after the first tick,
   *  ticks in which the picture changed */
  const HD = ints(8), G = ints(N), TALLY = ints(NK * 3 * NH), FW = ints(FLY), FP = floats(FLY * 4), BL = floats(BANGS * 5), LS = floats(NL * LF);
  /** for every column of cells in a row of chunks: how far liquid fell in it since it was last looked at, and cells a tick */
  const DOWN = ints(w * kh), FALLS_AT = floats(w * kh);
  /** of each chunk, for the body of a liquid that runs (glide): the way its cells went since it was last looked at, how many
   *  there are (0-9; 10-13, 14-17 the first and the last row of them), their speed (cells a tick, to the right), the ticks
   *  between two steps of its pattern (0: it stands), its way */
  const WENT = ints(NK), HELD = ints(NK), SPEED = floats(NK), BEAT = ints(NK), WAY = ints(NK);
  /** rings that run over a liquid from where something fell in: x, y, ticks since then (0: none), how far they get */
  const RING = ints(RINGS * 4), tell = new Uint8Array(MEM, mem, NK);
  G.fill(WALL_CELL);
  for (let y = 1; y <= h; y++) G.fill(EMPTY_CELL, y * S + 1, y * S + 1 + w);

  // ---- what may sleep: a chunk is visited while something in it moved, or could have (1); heat moves in it (2)
  const wake = new Uint8Array(NK).fill(3), now = new Uint8Array(NK), gas = new Uint8Array(NK), dirty = new Uint8Array(NK).fill(1), bangs = new Uint16Array(NK);
  /** the liquids that are seen through: how many there are · code → which of them it shows, from 1 on · how much of each a chunk shows · their outlines changed */
  const NV = kind.filter((_, m) => (CLEAR >>> m) & 1).length, veilOf = new Uint8Array(256), wet = new Uint16Array(NK * NV);
  let stale = true;
  const landed = new Int32Array(S);                                  // the row in which a cell last arrived sideways at x
  let row = 0, moved = 0, anyBang = false, ringing = false, salt = 0, lean = 0;
  const chunk = (/** @type {number} */ x, /** @type {number} */ y) => ((y + 15) >> 4) * K + ((x + 15) >> 4);
  /** cell (x, y), counted from 1, changed: its chunk and the ones it borders are visited next tick */
  function touch(/** @type {number} */ x, /** @type {number} */ y) {
    const a = (x + 14) >> 4, b = (x + 16) >> 4, c = ((y + 14) >> 4) * K, d = ((y + 16) >> 4) * K, k = ((y + 15) >> 4) * K + ((x + 15) >> 4);
    wake[c + a] = 3; wake[c + b] = 3; wake[d + a] = 3; wake[d + b] = 3;
    tell[k] = 1; moved++;
    see(x, y, k);
  }
  /** cell (x, y) of chunk c may show something else now */
  function see(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ c) {
    const v = G[y * S + x];
    show((y - 1) * w + x - 1, v & odd[v & 31] ? codeOf(v) : plain[v & 255], c);
  }
  /** (a slab) how many cells show each liquid, and from 32 on each on fire: the shader looks for films and flames only where there can be some */
  const many = new Int32Array(64), sort = new Uint8Array(256);
  /** (a slab with round heaps: findPonds) for each column of cells the level of the pond in it + 1 (0: there is none), the row under
   *  it, twice the columns to its nearer end (+ 1: that is the right one), how far it reaches toward the viewer (4096: all the way) · code → 1 a liquid that stands, 2 stuff that heaps, 0 neither · cells of
   *  liquid in each chunk · 1 where the heap hides the front of a pond */
  const PONDS = DEEP > 0 && SB[3] > 0, ponds = new Uint16Array(PONDS ? w * 4 : 4), body = new Uint8Array(256), pools = new Uint16Array(PONDS ? NK : 0), hides = new Uint8Array(PONDS ? w : 0);
  /** these have changed · how many ponds there are · they have to go to the GPU */
  let damp = true, dents = 0, pondsNew = true;
  /** px p of the picture, in chunk c, shows this code from now on */
  function show(/** @type {number} */ p, /** @type {number} */ code, /** @type {number} */ c) {
    if (DEEP !== 0) {
      many[sort[shown[p]]]--; many[sort[code]]++;
      if (PONDS) { const a = body[shown[p]], b = body[code]; if (a !== b) { damp = true; if (a === 1) pools[c]--; if (b === 1) pools[c]++; } }
    }
    if (CLEAR !== 0) { const a = veilOf[shown[p]], b = veilOf[code]; if (a !== b) { stale = true; if (a !== 0) wet[c * NV + a - 1]--; if (b !== 0) wet[c * NV + b - 1]++; } }
    shown[p] = code; dirty[c] = 1;
  }
  function heatNear(/** @type {number} */ x, /** @type {number} */ y) {
    const a = (x + 14) >> 4, b = (x + 16) >> 4, c = ((y + 14) >> 4) * K, d = ((y + 16) >> 4) * K;
    wake[c + a] |= 2; wake[c + b] |= 2; wake[d + a] |= 2; wake[d + b] |= 2;
  }
  /** what every draw of this tick is mixed with: the tick alone, so that a loop draws the same in every round */
  const saltNow = () => Math.imul((seed + HD[0]) | 0, 0x2545F491);
  /** a quick draw for cell i in this tick, 30 bits */
  const draw = (/** @type {number} */ i, /** @type {number} */ s) => { let r = Math.imul(i ^ s, 0x9E3779B1); r = Math.imul(r ^ (r >>> 15), 0x2C1B3C6D); return (r ^ (r >>> 13)) >>> 2; };

  /** the tone of a new cell of m: its own, or that of the patch it lies in (py: the row in the pattern, which falls along) */
  function toneOf(/** @type {number} */ m, /** @type {number} */ x, /** @type {number} */ py, /** @type {number} */ r) {
    if (gx[m] === 0) return (r >>> 5) & 7;
    const n = patch(x, py, gx[m], gy[m], seed + m);
    if (veins[m] === 0) return n < 70 ? (r & 3 ? 0 : 1) : n > 186 ? (r & 3 ? 7 : 6) : (((n - 70) * 5) / 117 | 0) + 1 + ((r >>> 4) & 1);
    const d = n < 128 ? 128 - n : n - 128;                           // 6, 7: the vein; 4: beside it; 0, 2: the plates
    return d < 9 ? 7 : d < 20 ? 4 + (r & 1) : (patch(x, py, 5, 4, seed + 77) > 120 ? 2 : 0) + ((r >>> 4) & 1);
  }
  /** a new cell of m at (x, y); was: the temperature of what it replaces, most of which it keeps */
  function make(/** @type {number} */ m, /** @type {number} */ x, /** @type {number} */ py, /** @type {number} */ r, /** @type {number} */ was) {
    if (m === EMPTY) return EMPTY_CELL;
    const t = t0[m] > was - 40 ? t0[m] : was - 40, k = kind[m];
    const l = k === LIQUID ? fuel[m] : k === GAS ? life[m] + (lifeR[m] ? ((r >>> 12) & 255) % (lifeR[m] + 1) : 0) : k === GRAINS ? 3 : 0;
    return m | toneOf(m, x, py, r) << 5 | t << 8 | l << 16 | ((r >>> 20) & 1) << 24 | (k === LIQUID ? LAID : 0);
  }
  /** put m at cell i = (x, y) */
  function set(/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ m, /** @type {number} */ r, /** @type {number} */ was) {
    G[i] = look(make(m, x, y, r, was), 0);
    touch(x, y);
  }
  /**
   * What heat makes of a cell's look, kept in the cell: the glow of rock and grains in five steps, a bit once a melt has its
   * crust. A step changes only when the temperature is `margin` past its edge: heat that flows without end never settles
   * to the last degree, and the rock round a lake that stands still would flicker for ever.
   */
  function look(/** @type {number} */ v, /** @type {number} */ margin) {
    const m = v & 31, t = (v >>> 8) & 255, c = crust[m];
    if ((GLOWS >>> m) & 1 && !(v & LIT)) {
      const l = (v >>> 18) & 7, to = t < 96 ? 0 : (t - 64) >> 5;
      return (to > l && t >= 96 + 32 * l + margin) || (to < l && t < 64 + 32 * l - margin) ? (v & ~GLOW) | to * GLOW1 : v;
    }
    if (c) return t < c - margin ? v | DULL : t >= c + margin ? v & ~DULL : v;
    return (CHARS >>> m) & 1 && t > 92 ? v | DULL : v;                // (wood that was too near a fire stays black)
  }
  /** a liquid cell left the side of cell j: if that is a liquid too, it may run again (f: how far) */
  const stir = (/** @type {number} */ j, /** @type {number} */ f) => { const v = G[j]; if (kind[v & 31] === LIQUID && ((v >>> 16) & 255) < f) G[j] = (v & ~LIFE) | f << 16; };
  /** cells round i that are m, of 8 */
  function near8(/** @type {number} */ i, /** @type {number} */ m) {
    let n = 0;
    for (let d = -S; d <= S; d += S) for (let e = -1; e <= 1; e++) if ((d || e) && (G[i + d + e] & 31) === m) n++;
    return n;
  }
  /** does cell j touch air? A liquid burns only there */
  const aired = (/** @type {number} */ j) => kind[G[j] & 31] !== LIQUID || ((LIGHT >>> (G[j - S] & 31) | LIGHT >>> (G[j - 1] & 31) | LIGHT >>> (G[j + 1] & 31) | LIGHT >>> (G[j + S] & 31)) & 1) === 1;
  /** cell j = (x, y) catches fire */
  function ignite(/** @type {number} */ j, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r) {
    const v = G[j], m = v & 31;
    if (v & LIT) return;
    G[j] = kind[m] === LIQUID ? v | LIT : (v & ~LIFE) | LIT | (burn0[m] + (r & 255) % (burnR[m] + 1)) << 16;
    touch(x, y);
    if (bang[m]) { bangs[chunk(x, y)]++; anyBang = true; }
  }

  /** look at the four neighbours for something to react with; true when cell i itself became something else */
  function react(/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ m, /** @type {number} */ r) {
    const want = partners[m];
    for (let k = 0; k < 4; k++) {
      const e = (k + r) & 3, j = e === 0 ? i + S : e === 1 ? i - 1 : e === 2 ? i + 1 : i - S, n = G[j] & 31;
      if (!((want >>> n) & 1)) continue;
      const at = (m * 32 + n) * 3, a = RX[at], b = RX[at + 1];
      if (b === BURNING ? G[j] & LIT : (a !== m && crowd[a] < 8 && near8(i, a) > crowd[a]) || (b !== n && crowd[b] < 8 && near8(j, b) > crowd[b])) continue;
      wake[chunk(x, y)] |= 1;                                        // it may still happen next tick
      if (((r >>> (6 + k * 5)) & 255) >= RX[at + 2]) continue;
      const nx = e === 1 ? x - 1 : e === 2 ? x + 1 : x, ny = e === 0 ? y + 1 : e === 3 ? y - 1 : y;
      if (b === BURNING) ignite(j, nx, ny, r >>> 7); else if (b !== n) set(j, nx, ny, b, hash3(nx, ny, salt ^ r), (G[j] >>> 8) & 255);
      if (a !== m) { set(i, x, y, a, hash3(x, y, salt ^ r), (G[i] >>> 8) & 255); return true; }
    }
    return false;
  }

  /** is there water within four cells? (as deep as it soaks) */
  function doused(/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ y) {
    for (let k = 1; k < 5; k++) if ((x > k && (DOUSE >>> (G[i - k] & 31)) & 1) || (x + k <= w && (DOUSE >>> (G[i + k] & 31)) & 1) || (y > k && (DOUSE >>> (G[i - k * S] & 31)) & 1) || (y + k <= h && (DOUSE >>> (G[i + k * S] & 31)) & 1)) return true;
    return false;
  }
  /** a cell on fire: it throws flames, lights its neighbours and burns down; true when it is no longer what it was */
  function burn(/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ v) {
    const m = v & 31, r = draw(i, salt ^ 0x3C6EF372), wet = kind[m] === LIQUID, c = chunk(x, y), up = G[i - S] & 31;
    wake[c] |= 3;
    if (!wet && (r & 3) === 0 && doused(i, x, y)) {                  // water puts it out
      G[i] = (v & ~(LIT | LIFE | 0xff00)) | 60 << 8; touch(x, y);
      return false;
    }
    if (wet) { if ((r & 1023) < 1024 / (burn0[m] * 2)) { set(i, x, y, EMPTY, r, 0); return true; } } else if (!((HD[0] + x) & 1)) {
      if (((v >>> 16) & 255) <= 1) {
        set(i, x, y, ((r >>> 10) & 255) < ashP[m] ? ashTo[m] : EMPTY, r, 90);
        return true;
      }
      G[i] = v - ONE; see(x, y, c);
    }
    if (((r >>> 2) & 255) < flame[m]) {
      const e = r & 1024 ? 1 : -1, j = up === EMPTY ? i - S : (G[i + e] & 31) === EMPTY ? i + e : (G[i - e] & 31) === EMPTY ? i - e : 0;
      if (j) set(j, j === i - S ? x : x + j - i, j === i - S ? y - 1 : y, blaze[m], hash3(x, y, salt), 0);
    }
    if (bang[m]) {
      for (let k = 0; k < 4; k++) { const j = k === 0 ? i + S : k === 1 ? i - 1 : k === 2 ? i + 1 : i - S; if (bang[G[j] & 31] && ((r >>> (k * 7)) & 255) < catches[m]) ignite(j, k === 1 ? x - 1 : k === 2 ? x + 1 : x, k === 0 ? y + 1 : k === 3 ? y - 1 : y, r >>> 5); }
    } else if (((r >>> 12) & 255) < catches[m]) {
      // one of the eight round it; along a liquid the flames run faster, up to four cells
      const k = (r >>> 20) & 7, dy = k < 3 ? -1 : k < 5 ? 0 : 1, dx = wet ? (r & 2048 ? 1 : -1) * (1 + (k & 3)) : k < 3 ? k - 1 : k === 3 ? -1 : k === 4 ? 1 : k - 6, nx = x + dx, j = i + dy * S + dx;
      if (nx >= 1 && nx <= w && (FUEL >>> (G[j] & 31)) & 1 && !(G[j] & LIT) && aired(j)) ignite(j, nx, y + dy, r >>> 5);
    }
    return false;
  }

  /** What a grain looks like has nothing to do with whether it moves: a heap that sinks is a heap. Only one with air round it is
   *  loose: of the five places beside and under it, two at least hold nothing firm (one: that is a slope) */
  const lone = (/** @type {number} */ j) => ((FIRM >>> (G[j - 1] & 31)) & 1) + ((FIRM >>> (G[j + 1] & 31)) & 1) + ((FIRM >>> (G[j + S - 1] & 31)) & 1) + ((FIRM >>> (G[j + S] & 31)) & 1) + ((FIRM >>> (G[j + S + 1] & 31)) & 1) < 4;
  /** a grain that lies still counts down; at 0 it is part of the ground: solid, and it blocks light. Not while it lies on
   *  somebody, or on a grain that is not ground itself */
  function settle(/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ v) {
    const c = chunk(x, y), n = v & REST, u = G[i + S];
    if (n === ONE && ((u & 31) === BODY || (kind[u & 31] === GRAINS && u & REST))) { wake[c] |= 1; return; }
    G[i] = n > ONE ? v - ONE : (v - ONE) & ~FELL;
    if (n > ONE) wake[c] |= 1; else see(x, y, c);
  }
  /** it lies still: a grain settles, a liquid is no longer coming down */
  function rest(/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ v) {
    if (kind[v & 31] === GRAINS) settle(i, x, y, v); else { G[i] = v & ~FELL; see(x, y, chunk(x, y)); }
  }
  /** a grain or liquid cell with nothing under it: it is falling itself, so what comes after it follows and does not
   *  overtake it or spread over it */
  const airborne = (/** @type {number} */ j) => (FALLS >>> (G[j] & 31) & 1) === 1 && (G[j + S] & 31) === EMPTY;
  /** does liquid m at j lie on another one, with no way down? (drop() is the hottest code here: what is rare stands outside) */
  function rides(/** @type {number} */ j, /** @type {number} */ m, /** @type {number} */ may) { const b = G[j + S] & 31; return b !== m && ((LIQUIDS >>> b) & 1) === 1 && !slope(j, 1, may) && !slope(j, -1, may); }
  /** may a cell that enters `may` go down the slope on side e? The corner beside it has to be open too. */
  const slope = (/** @type {number} */ i, /** @type {number} */ e, /** @type {number} */ may) => (((may >>> (G[i + S + e] & 31)) & (may >>> (G[i + e] & 31))) & 1) === 1;
  /** may a grain at j roll over the flat cell on side e to the edge behind it? */
  const rolls = (/** @type {number} */ j, /** @type {number} */ e, /** @type {number} */ may) => ((may >>> (G[j + e] & 31)) & 1) === 1 && slope(j + e, e, may);
  /**
   * A grain or a liquid cell. It walks: straight down while it can, else down a slope, else (a liquid) sideways, as long
   * as its pace lasts. What it finds at the end goes to where the walk entered the liquid, or to its start: two or three
   * cells change, however far it went.
   */
  function drop(/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ v, /** @type {number} */ sweep) {
    const m = v & 31, may = into[m], want = partners[m], b = G[i + S] & 31, any = may | want;
    // most cells have nowhere to go and nothing to react with: out at once
    if (!((any >>> b | any >>> (G[i - 1] & 31) | any >>> (G[i + 1] & 31) | may >>> (G[i + S - 1] & 31) | may >>> (G[i + S + 1] & 31) | want >>> (G[i - S] & 31)) & 1)) { if (v & STILL[m]) rest(i, x, y, v); return; }
    const r = draw(i, salt), here = chunk(x, y), wet = kind[m] === LIQUID, fresh = wet ? v & LIFE : v & REST;
    if (want !== 0 && ((want >>> b | want >>> (G[i - 1] & 31) | want >>> (G[i + 1] & 31) | want >>> (G[i - S] & 31)) & 1) === 1 && react(i, x, y, m, r)) return;
    let e = wet ? (v & DIR ? 1 : -1) : r & 256 ? 1 : -1;
    const down = ((may >>> b) & 1) === 1;
    if (airborne(i + S)) { wake[here] |= 1; return; }
    // a grain that has just come down, or came down in the last tick, may roll on
    const loose = !wet && ((r >>> 17) & 255) < roll[m], on = loose && fresh === REST && (rolls(i, 1, may) || rolls(i, -1, may));
    if (!down && !on && !slope(i, e, may) && !slope(i, -e, may) && !(wet && fresh && (may >>> (G[i + 1] & 31) | may >>> (G[i - 1] & 31)) & 1)) { if (v & STILL[m]) rest(i, x, y, v); return; }
    if (((r >>> 9) & 255) > (down ? go[m] : wet ? ooze[m] : on ? 255 : slide[m])) { wake[here] |= 1; return; }   // it could, but not this time
    // on another liquid it creeps. (`film`, not creep[m], in the loop: it runs for every step of every liquid)
    const film = (CREEPS >>> m) & 1, lies = film === 1 && !down && rides(i, m, may);
    if (lies && ((r >>> 22) & 255) >= creep[m]) { wake[here] |= 1; return; }
    let j = i, nx = x, ny = y, much = lies ? 1 : pace[m], fell = 0, ran = 0, k = i, kx = x, ky = y;   // k: the last cell before a liquid
    while (much > 0) {
      if (!((LIQUIDS >>> (G[j] & 31)) & 1)) { k = j; kx = nx; ky = ny; }
      if (airborne(j + S)) break;
      if ((may >>> (G[j + S] & 31)) & 1) j += S;
      else if (slope(j, e, may) || slope(j, -e, may)) {
        if (!slope(j, e, may)) e = -e;
        j += S + e; nx += e; if (!wet) much -= 2;                    // (a grain slides two cells a tick)
      } else if (!wet) {
        if (!loose || !(fell || on)) break;
        if (!rolls(j, e, may)) { if (!rolls(j, -e, may)) break; e = -e; }
        j += S + e + e; nx += e + e; much -= 4;
      } else {
        if (!(fell || fresh) || (film === 1 && j !== i && rides(j, m, may))) break;
        if (!((may >>> (G[j + e] & 31)) & 1)) { if (ran || !((may >>> (G[j - e] & 31)) & 1)) break; e = -e; }
        j += e; nx += e; ran = 1; much--;
        continue;
      }
      ny++; fell = 1; much -= !wet && (LIQUIDS >>> (G[j] & 31)) & 1 ? 8 : 2;   // (grains sink slowly; a liquid that crept through a lighter one would pile up)
    }
    if (wet) {
      const f = fell ? fuel[m] : lies ? Math.max(0, (fresh >>> 16) - 6) : (fresh >>> 16) - 1;   // (a film comes to rest soon)
      v = (v & ~(LIFE | DIR | FELL | LAID)) | f << 16 | (e > 0 ? DIR : 0) | (fell ? FELL : 0);
      if ((CARRIED >>> m) & 1) WENT[here] += (nx - x) * carry[m];
      stir(i - 1, f); stir(i + 1, f);
      if (ny === y && (nx > x) === (sweep > 0)) landed[nx] = row;    // the sweep will come by: it has had its turn
      if (ny - y > Math.abs(nx - x)) { DOWN[((y - 1) >> 4) * w + x - 1] += ny - y; if (ny - y > 1) lands(j + S, nx, ny + 1); }   // (what slides down a slope does not fall)
    } else v = lone(j) ? v | REST | FELL : (v | REST) & ~FELL;
    const q = G[j], dips = (LIQUIDS >>> (q & 31)) & 1, u = dips === 1 ? (q & ~(LIFE | LAID)) | fuel[q & 31] << 16 : q;   // what is pushed aside may run again
    G[j] = v;
    if (dips === 1 && ny > y && !((LIQUIDS >>> (G[j - S] & 31)) & 1) && !(q & (FELL | LIT))) ring(nx, ny);
    if ((RISES >>> (q & 31)) & 1 && (nx - x > 2 || x - nx > 2 || ny - y > 2)) {
      // a flame or a wisp it runs into steps aside where it is: it does not go all the way back that the liquid came
      G[i] = EMPTY_CELL;
      if ((G[j - S] & 31) === EMPTY) { G[j - S] = q; touch(nx, ny - 1); }
    } else if (dips === 1 && k !== i) { G[k] = u; G[i] = EMPTY_CELL; touch(kx, ky); } else G[i] = u;
    touch(x, y); touch(nx, ny);
  }
  /** the ring that was asked for last */
  let latest = 0;
  /** Something falls into the liquid whose surface is at (x, y): a ring runs out from there, a new one every 24 ticks while it
   *  goes on. A drop makes a small one */
  function ring(/** @type {number} */ x, /** @type {number} */ y) {
    const l = latest;                                                // (a stream asks again and again)
    if (RING[l + 2] > 0 && RING[l + 2] < 24 && Math.abs(RING[l] - x) < 6 && Math.abs(RING[l + 1] - y) < 6) return;
    let q = 0;
    for (let i = 0; i < RINGS * 4; i += 4) {
      if (RING[i + 2] > 0 && RING[i + 2] < 24 && Math.abs(RING[i] - x) < 6 && Math.abs(RING[i + 1] - y) < 6) { latest = i; return; }
      if (RING[i + 2] === 0 ? RING[q + 2] !== 0 : RING[i + 2] > RING[q + 2] && RING[q + 2] !== 0) q = i;   // (a free place, else the oldest)
    }
    latest = q;
    RING[q] = x; RING[q + 1] = y; RING[q + 2] = 1; RING[q + 3] = fall[((y - 1) >> 4) * w + x - 1] > 23 || (y > CH && fall[(((y - 1) >> 4) - 1) * w + x - 1] > 23) ? 16 : 8;
  }
  /** a cell has come down on cell i = (x, y) */
  function lands(/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ y) { if ((LIQUIDS >>> (G[i] & 31)) & 1 && !(G[i] & (FELL | LIT))) ring(x, y); }
  /** may gas m rise through what is in cell j? */
  const free = (/** @type {number} */ j, /** @type {number} */ m) => { const n = G[j] & 31; return n === EMPTY || ((into[n] >>> m) & 1) === 1; };
  /** a gas cell, every other tick */
  function rise(/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ v, /** @type {number} */ sweep) {
    const m = v & 31, r = draw(i, salt ^ 0x5bd1e995), l = (v >>> 16) & 255;
    if (l <= 1) { set(i, x, y, ((r >>> 2) & 255) < often[m] ? orElse[m] : left[m], hash3(x, y, salt), (v >>> 8) & 255); return; }
    G[i] = v = v - ONE; see(x, y, chunk(x, y));
    if ((WARM >>> m) & 1 && cond[m]) heatNear(x, y);
    if (partners[m] && react(i, x, y, m, r)) return;
    if ((r & 255) > go[m]) return;
    const blown = lean !== 0 && ((r >>> 18) & 255) < (lean < 0 ? -lean : lean), d = blown ? (lean < 0 ? -1 : 1) : r & 256 ? 1 : -1, e = blown ? d : v & DIR ? 1 : -1;
    let j = i, nx = x, ny = y;
    if (blown && free(i - S + d, m) && kind[G[i + d] & 31] >= GAS) { j = i - S + d; nx += d; ny--; }
    else if (free(i - S, m)) { j = i - S; ny--; }
    else if (free(i - S + d, m) && kind[G[i + d] & 31] >= LIQUID) { j = i - S + d; nx += d; ny--; }
    else if (free(i - S - d, m) && kind[G[i - d] & 31] >= LIQUID) { j = i - S - d; nx -= d; ny--; }
    else if ((G[i + e] & 31) === EMPTY) { if (((r >>> 9) & 255) > ooze[m]) return; j = i + e; nx += e; if (e === sweep) landed[nx] = row; }
    else { G[i] = v ^ DIR; return; }
    const q = G[j], u = kind[q & 31] === LIQUID ? (q & ~LIFE) | fuel[q & 31] << 16 : q;
    G[i] = u; G[j] = v; touch(x, y); touch(nx, ny);
  }

  // between these two a cell has nothing to do but conduct
  const calmLo = Uint8Array.from({ length: 32 }, (_, m) => (keeps[m] ? ((GLOWS >>> m) & 1 ? 255 : Math.max(cold[m], keeps[m] - 1)) : Math.max(cold[m], MILD - 1)));
  const calmHi = Uint8Array.from({ length: 32 }, (_, m) => Math.min(hot[m] || 255, keeps[m] ? 255 : MILD + 22));
  /** the hot liquid that has cell i on three sides at least; 0: none has */
  function bath(/** @type {number} */ i) {
    let n = 0, q = 0;
    for (let k = 0; k < 4; k++) { const m = G[k === 0 ? i - S : k === 1 ? i + S : k === 2 ? i - 1 : i + 1] & 31; if ((MOLTEN >>> m) & 1) { n++; q = m; } }
    return n > 2 ? q : 0;
  }
  /** heat inside a chunk and across its right and lower edge, in whole numbers. True while it still moves. */
  function conduct(/** @type {number} */ cx, /** @type {number} */ cy) {
    const x0 = (cx - 1) * CH + 1, y0 = (cy - 1) * CH + 1, x1 = Math.min(w, x0 + CH - 1), y1 = Math.min(h, y0 + CH - 1), c = cy * K + cx;
    let any = false;
    for (let y = y0; y <= y1; y++) for (let x = x0, i = y * S + x0; x <= x1; x++, i++) {
      const v = G[i], m = v & 31, k = cond[m];
      if (k === 0) continue;
      const was = (v >>> 8) & 255; let t = was;
      for (let e = 0; e < 2; e++) {
        const j = e ? i + S : i + 1, u = G[j], d = t - ((u >>> 8) & 255);
        if (d === 0) continue;
        const n = cond[u & 31], q = n < k ? n : k, f = d >= 0 ? (d * q) >> 7 : -((-d * q) >> 7);
        if (f === 0) continue;
        t -= f; G[j] = u + (f << 8); any = true;
        if (e === 0 ? x === x1 || y === y0 : y === y1 || x === x0) heatNear(e === 0 ? x + 1 : x, e === 0 ? y : y + 1);   // it borders another chunk
      }
      if (t > calmLo[m] && t < calmHi[m] && !(v & (LIT | GLOW | DULL))) { if (t !== was) { G[i] = (v & ~0xff00) | t << 8; if (x === x0 || y === y0) heatNear(x, y); } continue; }
      if (v & LIT) { if (t < FLAME) { t = t + 30 < FLAME ? t + 30 : FLAME; any = true; } }
      else if (keeps[m]) { if (t < keeps[m]) { t = t + 4 < keeps[m] ? t + 4 : keeps[m]; any = true; } }
      else if (t > MILD) { const f = ((t - MILD) * 12) >> 8; if (f) { t -= f; any = true; } } else if (t < MILD) { t++; any = true; }
      if (hot[m] && t >= hot[m]) {
        if (hotTo[m] === BURNING) { if (!(v & LIT) && aired(i)) { G[i] = (G[i] & ~0xff00) | t << 8; ignite(i, x, y, hash3(x, y, salt)); continue; } }
        else { const b = soaks[m] ? bath(i) : 1; if (b) { set(i, x, y, hotTo[m] === AROUND ? b : hotTo[m], hash3(x, y, salt), t); continue; } }
      }
      if (cold[m] && t <= cold[m]) { set(i, x, y, coldTo[m], hash3(x, y, salt), t); continue; }
      const p = G[i], q = look((p & ~0xff00) | t << 8, 6);
      G[i] = q;
      if ((q ^ p) & ~0xff00) see(x, y, c);
      if (t !== was && (x === x0 || y === y0)) heatNear(x, y);
    }
    return any;
  }

  // ---- thrown cells: they fly on their own and are cells again where they hit something
  const V2 = new Float32Array(2);
  /** throw a cell from (x, y) at the speed in V2, cells a tick; false: the air is full */
  function hurl(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ v) {
    const n = HD[1];
    if (n >= FLY) return false;
    FP[n * 4] = x + 0.5; FP[n * 4 + 1] = y + 0.5; FP[n * 4 + 2] = V2[0]; FP[n * 4 + 3] = V2[1]; FW[n] = (v & ~LAID) | STILL[v & 31] | FELL; HD[1] = n + 1;
    return true;
  }
  /** cell v comes to lie at (x, y), or above it when that place was taken meanwhile */
  function land(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ v) {
    for (let q = y; q >= 1 && q > y - 9; q--) {
      const i = q * S + x;
      if (!((LIGHT >>> (G[i] & 31)) & 1)) continue;
      G[i] = v; touch(x, q);
      if ((LIQUIDS >>> (G[i + S] & 31)) & 1) ring(x, q + 1);
      return true;
    }
    return false;
  }
  function fly() {
    for (let q = HD[1] - 1; q >= 0; q--) {
      const f = q * 4, vx = FP[f + 2], vy = Math.min(FASTEST, FP[f + 3] + GRAVITY / cs), n = Math.max(1, Math.ceil(Math.max(Math.abs(vx), Math.abs(vy))));
      let x = FP[f], y = FP[f + 1], cx = Math.floor(x), cy = Math.floor(y), hit = false;
      for (let k = 0; k < n && !hit; k++) {
        const nx = Math.floor(x + vx / n), ny = Math.floor(y + vy / n);
        if (nx < 1 || nx > w || ny > h || (ny >= 1 && !((LIGHT >>> (G[ny * S + nx] & 31)) & 1))) hit = true;
        else { x += vx / n; y += vy / n; cx = nx; cy = ny; }
      }
      if (hit && cy >= 1 && land(cx, cy, FW[q])) {
        const e = --HD[1];
        for (let k = 0; k < 4; k++) FP[f + k] = FP[e * 4 + k];
        FW[q] = FW[e];
        continue;
      }
      FP[f] = x; FP[f + 1] = hit ? y - 1 : y; FP[f + 2] = hit ? 0 : vx; FP[f + 3] = hit ? 0 : vy;
    }
  }

  const ray = new Uint8Array(4 * 64 * 64);
  /** the blasts nobody was told of yet (cell x, y, reach): update() tells them, those set off between two ticks too */
  const NEWS = 32, news = new Int32Array(NEWS * 3);
  let nNews = 0;
  /** a blast at cell (cx, cy) that reaches r cells: what stands firm shields what is behind it. It leaves f in its middle,
   *  and round that what f leaves when it goes out; it is hot when f kindles */
  function burst(/** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ r, /** @type {number} */ f) {
    r = Math.max(2, Math.min(60, r));
    const D = 2 * r + 1, r2 = r * r, burns = ((KINDLES >>> f) & 1) === 1, haze = orElse[f];
    ray.fill(0, 0, D * D);
    for (let a = -r; a <= r; a++) for (let side = 0; side < 4; side++) {
      const ex = side < 2 ? a : side === 2 ? -r : r, ey = side === 0 ? -r : side === 1 ? r : a;
      for (let k = 0; k <= r; k++) {
        const dx = Math.round((ex * k) / r), dy = Math.round((ey * k) / r), x = cx + dx, y = cy + dy, d2 = dx * dx + dy * dy;
        if (d2 > r2 || x < 1 || y < 1 || x > w || y > h) break;
        ray[(dy + r) * D + dx + r] = 1;
        const m = G[y * S + x] & 31, part = 255 - tough[m];
        if (m === WALL || (kind[m] === SOLID && m !== BODY && d2 * 65025 >= r2 * part * part)) break;
      }
    }
    const share = Math.min(130, ((FLY - HD[1]) * 100 / r2) | 0);     // of 256: cells that fly
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (!ray[(dy + r) * D + dx + r]) continue;
      const x = cx + dx, y = cy + dy, i = y * S + x, v = G[i], m = v & 31, k = kind[m], q = hash3(x, y, salt ^ 0x2F6B), d = Math.sqrt((dx * dx + dy * dy) / r2);
      if (m === WALL || m === BODY) continue;
      const p = ((1.1 - d) * r * (90 + (q & 127))) / 1100, l = d * r + 0.5;
      V2[0] = (dx / l) * p + (((q >>> 7) & 63) - 32) / 60; V2[1] = (dy / l) * p - 0.5 - ((q >>> 13) & 63) / 50;
      if (k === SOLID) {
        if (d * 255 < 255 - tough[m]) {                              // broken
          if (breaks[m] && ((q >>> 19) & 255) < share) hurl(x, y, make(breaks[m], x, y, q, burns && d < 0.5 ? 240 : 0));
          set(i, x, y, d < 0.45 ? f : (q & 3) === 0 ? haze : EMPTY, q, 0);
        } else if (!burns) continue; else if ((FUEL >>> m) & 1) { if (d < 0.8) ignite(i, x, y, q >>> 3); } else { G[i] = (v & ~0xff00) | Math.min(250, ((v >>> 8) & 255) + ((1 - d) * 380 | 0)) << 8; heatNear(x, y); }
      } else if (k === GRAINS || k === LIQUID) {
        if (burns && bang[m]) ignite(i, x, y, q >>> 3);
        else if (((q >>> 19) & 255) < share && hurl(x, y, v)) set(i, x, y, d < 0.4 ? f : EMPTY, q, 0);
      } else if ((q & 255) < 230 * (1 - d * 1.15)) { if (m || f) set(i, x, y, f, q, 0); }
      else if (haze && m === EMPTY && ((q >>> 8) & 255) < 46) set(i, x, y, haze, q, 0);
    }
    const b = (HD[3]++ & (BANGS - 1)) * 5;
    BL[b] = cx; BL[b + 1] = cy; BL[b + 2] = r; BL[b + 3] = 0; BL[b + 4] = f;
    if (nNews < NEWS) { news[nNews * 3] = cx; news[nNews * 3 + 1] = cy; news[nNews++ * 3 + 2] = r; }
  }
  /** chunk c = (kx, ky) has more powder on fire than burns quietly: everything of it near goes up at once */
  function detonate(/** @type {number} */ kx, /** @type {number} */ ky) {
    let n = 0, sx = 0, sy = 0, f = 0;
    for (let y = (ky - 1) * CH + 1; y <= Math.min(h, ky * CH); y++) for (let x = (kx - 1) * CH + 1; x <= Math.min(w, kx * CH); x++) { const v = G[y * S + x]; if (v & LIT && bang[v & 31]) { n++; sx += x; sy += y; f = blaze[v & 31]; } }
    if (!n) return false;
    const cx = Math.round(sx / n), cy = Math.round(sy / n), R = 22;
    let near = 0;
    n = 0;
    for (let go = 0; go < 2; go++) {
      for (let y = Math.max(1, cy - R); y <= Math.min(h, cy + R); y++) for (let x = Math.max(1, cx - R); x <= Math.min(w, cx + R); x++) {
        const i = y * S + x, d = (x - cx) * (x - cx) + (y - cy) * (y - cy);
        if (!bang[G[i] & 31] || d > R * R) continue;
        if (go) set(i, x, y, blaze[G[i] & 31], hash3(x, y, salt), 0); else { n++; if (d <= 36) near++; }
      }
      if (near < HEAP) return false;
    }
    burst(cx, cy, Math.round(6 + 1.9 * Math.sqrt(n)), f);
    return true;
  }

  // ---- bodies: for the length of a tick nothing falls into the place somebody stands in, and what was there makes room
  const ROOM = 16, was = new Int32Array(ROOM * 4), stamped = new Int32Array(4096), mine = new Float32Array(ROOM * 6);
  let nWas = 0, nStamped = 0, nMine = 0, pushed = 0;
  const wakeBox = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) => { for (let b = (y0 + 14) >> 4; b <= (y1 + 16) >> 4; b++) for (let a = (x0 + 14) >> 4; a <= (x1 + 16) >> 4; a++) wake[b * K + a] |= 1; };
  /** cell i = (x, y) makes room for a box that moves by (dx, dy) cells a tick */
  function shove(/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ dx, /** @type {number} */ dy) {
    const v = G[i], r = draw(i, salt ^ 0x1B873593);
    let j = 0, nx = x, ny = y;
    if (dy > 1 && (r & 255) < 30 * dy) {                             // a splash
      V2[0] = ((x * 2 - x0 - x1) / (x1 - x0 + 1)) * 0.9 + (((r >>> 8) & 63) - 32) / 40; V2[1] = -dy * (90 + ((r >>> 14) & 127)) / 256;
      if (hurl(x, Math.max(1, y0 - 1), v)) { G[i] = EMPTY_CELL; touch(x, y); return; }
    }
    if (dx) for (let k = 1; k < 5 && !j; k++) { const q = dx > 0 ? x0 - k : x1 + k; if (q >= 1 && q <= w && (G[y * S + q] & 31) === EMPTY) { j = y * S + q; nx = q; } }
    for (let q = y0 - 1; !j && q >= 1 && q > y0 - 80; q--) {
      const m = G[q * S + x] & 31;
      if ((LIGHT >>> m) & 1) { j = q * S + x; ny = q; } else if (kind[m] === SOLID) break;
    }
    if (!j) return;
    G[j] = kind[v & 31] === GRAINS ? v | REST | FELL : (v & ~(LIFE | LAID)) | fuel[v & 31] << 16; G[i] = EMPTY_CELL;
    touch(x, y); touch(nx, ny);
  }
  function stand(/** @type {number} */ q, /** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ dx, /** @type {number} */ dy) {
    const p = q * 4;
    if (q >= nWas || was[p] !== x0 || was[p + 1] !== y0 || was[p + 2] !== x1 || was[p + 3] !== y1) {
      if (q < nWas) wakeBox(was[p], was[p + 1], was[p + 2], was[p + 3]);
      wakeBox(x0, y0, x1, y1);
      was[p] = x0; was[p + 1] = y0; was[p + 2] = x1; was[p + 3] = y1;
    }
    for (let y = y1; y >= y0; y--) for (let x = x0; x <= x1; x++) {
      const i = y * S + x, k = kind[G[i] & 31];
      if (k === GRAINS || k === LIQUID) { shove(i, x, y, x0, y0, x1, dx, dy); pushed++; }
      if ((G[i] & 31) === EMPTY) { if (nStamped < stamped.length) { G[i] = BODY_CELL; stamped[nStamped++] = i; } }
      else if (k === GRAINS) G[i] |= REST;                           // no room: it is no ground in there
    }
  }
  /** a blow from outside at cell (cx, cy): loose cells with air above them jump */
  function kick(/** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ r, /** @type {number} */ power) {
    for (let y = Math.max(2, cy - r); y <= Math.min(h, cy + r); y++) for (let x = Math.max(1, cx - r); x <= Math.min(w, cx + r); x++) {
      const i = y * S + x, v = G[i], k = kind[v & 31], q = draw(i, salt ^ 0x7A3D);
      if ((k !== GRAINS && k !== LIQUID) || !((LIGHT >>> (G[i - S] & 31)) & 1) || (x - cx) * (x - cx) + (y - cy) * (y - cy) > r * r || (q & 255) > power * 60) continue;
      V2[0] = ((x - cx) / r) * (0.4 + power * 0.5) + (((q >>> 8) & 63) - 32) / 60; V2[1] = -(0.4 + (power * ((q >>> 14) & 255)) / 256);
      if (hurl(x, y, v)) { G[i] = EMPTY_CELL; touch(x, y); }
    }
  }
  const cellX = (/** @type {number} */ x) => Math.floor((x - X) / cs) + 1, cellY = (/** @type {number} */ y) => Math.floor((y - Y) / cs) + 1;
  function bodies(/** @type {any} */ ctx) {
    const D = ctx && ctx.dist ? ctx.dist : null, F = D ? D.data : mine, n = D ? D.n : 0;
    let c = 0;
    for (let q = 0; q < n + nMine && c < ROOM; q++) {
      const a = q < n ? q * DSTRIDE : (q - n) * 6, B = q < n ? F : mine, hit = q < n && B[a + 7] === D_IMPACT;
      if (q < n && !hit && B[a + 7] !== D_BODY) continue;
      const x0 = cellX(B[a]), y0 = cellY(B[a + 1]), x1 = cellX(B[a] + B[a + 2] - 0.01), y1 = cellY(B[a + 1] + B[a + 3] - 0.01);
      if (x1 < 1 || y1 < 1 || x0 > w || y0 > h) continue;
      if (hit) { kick((x0 + x1) >> 1, (y0 + y1) >> 1, Math.max(1, (x1 - x0 + 1) >> 1), B[a + 6]); continue; }
      stand(c++, Math.max(1, x0), Math.max(1, y0), Math.min(w, x1), Math.min(h, y1), Math.round(B[a + 4] / (15 * cs)), Math.round(B[a + 5] / (60 * cs)));
    }
    for (let q = c; q < nWas; q++) wakeBox(was[q * 4], was[q * 4 + 1], was[q * 4 + 2], was[q * 4 + 3]);
    nWas = c; nMine = 0;
  }

  /** @type {MatterSource[]} */ const sources = [];
  function pour(/** @type {any} */ s, /** @type {number} */ n) {
    const m = s.m, x0 = Math.max(1, cellX(s.x)), y0 = Math.max(1, cellY(s.y)), x1 = Math.min(w, cellX(s.x + s.w - 1)), y1 = Math.min(h, cellY(s.y + s.h - 1)), much = s.rate * 256, thrown = s.vx !== 0 || s.vy !== 0, swell = s.rate * (y1 - y0 + 1), run = Math.round(HD[0] * (swell < 0.5 ? swell : 4));   // (a spring wells up, a spout falls)
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * S + x, r = hash3(x, y, salt + n * 977);
      if ((r >>> 22) >= much || !((s.bits >>> (G[i] & 31)) & 1) || (G[i] & 31) === WALL) continue;
      const v = make(m, x, y - run, r, 0);
      if (thrown) { V2[0] = (s.vx + s.spread * (((r >>> 8) & 255) / 128 - 1)) / (60 * cs); V2[1] = (s.vy + s.spread * (((r >>> 16) & 255) / 128 - 1)) / (60 * cs); hurl(x, y, v); continue; }
      if ((KINDLES >>> m) & 1) { place(i, x, y, m, r); continue; }
      G[i] = (FALLS >>> m) & 1 ? v | FELL : v; touch(x, y);
    }
  }

  // ---- what falls. A cell that comes down says little about a waterfall: it is there for a tick, and in a shaft full of water
  // it is the holes that move, row by row. What counts is how much comes down through a column, and that is steady
  /** what the GPU gets of it, 0 .. 255: 128 is a cell a tick */
  const fall = new Uint8Array(w * kh);
  let fell = true;
  /** the marks in it come down 6 cells every fourth tick, and the pattern comes round after so many cells: in a loop of n ticks
   *  that has to be a part of their way through it */
  let round = 1400;
  const roundIn = (/** @type {number} */ n) => { const way = Math.ceil(n / 4) * 6; for (let p = 56; p < way; p++) if (way % p === 0) return p; return way; };
  /** the columns of a row of chunks, every eighth tick */
  function gaugeFalls(/** @type {number} */ cy) {
    const a = cy * w, n = a + w;
    let any = false;
    for (let i = a; i < n; i++) {
      const d = DOWN[i], f = FALLS_AT[i];
      if (d === 0 && f === 0) continue;
      const to = f + (d / 128 - f) / 4;
      DOWN[i] = 0; FALLS_AT[i] = to < 0.004 ? 0 : to; any = true;
    }
    if (!any) return;
    // a shaft that is full runs as a whole, though the holes come up along its walls: columns that are liquid all the way share
    for (let q = 0; q < 4; q++) for (let k = 0; k < w - 1; k++) {
      const i = q & 1 ? n - 2 - k : a + k, d = (FALLS_AT[i] - FALLS_AT[i + 1]) / 3;
      if (d !== 0 && brims(i - a, cy) && brims(i - a + 1, cy)) { FALLS_AT[i] -= d; FALLS_AT[i + 1] += d; }
    }
    for (let i = a; i < n; i++) showFall(i, i - a, cy);
  }
  /** is column x of row cy of the chunks full of liquid? (four looks) */
  function brims(/** @type {number} */ x, /** @type {number} */ cy) {
    for (let y = cy * CH + 2, n = Math.min(h, cy * CH + CH); y <= n; y += 4) if (!((LIQUIDS >>> (G[y * S + x + 1] & 31)) & 1)) return false;
    return true;
  }
  /** (a film or a curtain falls as a whole however thin it is: 32 at least, but not for a few cells at the edge of a pool) */
  function showFall(/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ cy) {
    const f = Math.min(255, Math.round(FALLS_AT[i] * 128)), v = f > 5 && f < 32 && !brims(x, cy) ? 32 : f;
    if (fall[i] !== v) { fall[i] = v; fell = true; if (CLEAR !== 0) stale = true; }
  }

  // ---- the body of a liquid that runs. Only the cells at its surface have somewhere to go, so the pattern under them would
  // stand for ever, like paint. It is carried along: every chunk gets the mean speed of the liquid in it, and of what lies
  // over and under that, and moves its tones on by a cell whenever that adds up to one. What comes out of a wall or from
  // under cells that shuffle is new, and belongs to the same pattern
  /** the speed of the chunks in column cx, every eighth tick */
  function gauge(/** @type {number} */ cx) {
    for (let cy = 1, a = K + cx; cy <= kh; cy++, a += K) {
      if (HELD[a] === 0) { WENT[a] = 0; SPEED[a] = 0; BEAT[a] = 0; continue; }
      let b = a, way = 0, n = 0;
      for (;; b += K, cy++) { way += WENT[b]; n += HELD[b] & 1023; WENT[b] = 0; if (cy === kh || HELD[b + K] === 0 || !joined(cx, cy)) break; }
      let s = way === 0 ? SPEED[b] / 2 : SPEED[b] + (way / (128 * n) - SPEED[b]) / 16;   // (what has come to rest stands soon)
      if (Math.abs(s) < 0.001) s = 0;
      // (a film, under 48 cells of the 16 wide chunk, has no body)
      const e = Math.abs(s), at = Math.abs(BEAT[b]), beat = n < 48 || e < (at ? 0.012 : 0.02) ? 0 : e * at > 0.74 && e * at < 1.35 ? at : BEATS[Math.min(63, Math.round(1 / e))], far = WAY[b];
      for (let c = a; c <= b; c += K) { SPEED[c] = s; BEAT[c] = s < 0 ? -beat : beat; WAY[c] = far; }
      a = b;
    }
  }
  /** does the liquid in chunk (cx, cy) go on in the one under it? */
  function joined(/** @type {number} */ cx, /** @type {number} */ cy) {
    for (let x = (cx - 1) * CH + 1, i = cy * CH * S + x, n = Math.min(w, x + CH - 1); x <= n; x++, i++) if ((CARRIED >>> (G[i] & 31)) & (CARRIED >>> (G[i + S] & 31)) & 1) return true;
    return false;
  }
  /** the pattern in chunk c = (cx, cy) goes on by a cell, but for the cells at the very top, which run by themselves */
  function glide(/** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ c) {
    const d = BEAT[c] > 0 ? 1 : -1, x0 = (cx - 1) * CH + 1, x1 = Math.min(w, x0 + CH - 1), way = WAY[c] += d, up = BEAT[c - d] * d, fed = up > 0 && up <= 3 * BEAT[c] * d;   // (not out of a body that stands, or one much slower: it would draw out into lines)
    for (let y = (cy - 1) * CH + 1 + ((HELD[c] >> 10) & 15), y1 = (cy - 1) * CH + 1 + (HELD[c] >> 14); y <= y1; y++) for (let n = x1 - x0, x = d > 0 ? x1 : x0, i = y * S + x; n >= 0; n--, x -= d, i -= d) {
      const v = G[i], m = v & 31, q = G[i - d];
      if (carry[m] === 0 || v & FELL || (G[i - S] & 31) !== m) continue;
      const t = (q & 31) === m && q & LAID && (fed || n > 0) ? q & TONES : toneOf(m, x - way, y, hash3(x - way, y, seed)) << 5, u = (v & ~TONES) | t | LAID;
      if (u === v) continue;
      G[i] = u; shown[(y - 1) * w + x - 1] = u & odd[m] ? codeOf(u) : plain[u & 255];
    }
    dirty[c] = 1;
  }

  // ---- the light of what glows: steady lights, one for every 32 x 32 cells that hold some of it. The px themselves give the
  // room none, or its walls would flicker with every cell that moves. A block keeps a slow average of what shines in it;
  // its light has whole steps, changes only when the average is well past the edge of one, and then takes its time
  const STEPS = 6, FULL = 4000, sums = new Int32Array(NH * 3);
  /** what a chunk gives, colour by colour: what lights by itself, within ten cells of its surface unless it is a gas, and the
   *  flames of what burns */
  function count(/** @type {number} */ cx, /** @type {number} */ cy) {
    let wet = 0, top = 0, end = 0;
    sums.fill(0);
    for (let y = (cy - 1) * CH + 1; y <= Math.min(h, cy * CH); y++) {
      const some = wet;
      for (let x = (cx - 1) * CH + 1, i = y * S + x; x <= Math.min(w, cx * CH); x++, i++) {
        const v = G[i], m = v & LIT ? blaze[v & 31] : v & 31;
        let q = gives[m];
        wet += (CARRIED >>> (v & 31)) & 1;
        if (q === 0) continue;
        if (!(v & LIT)) { if (kind[m] !== GAS && y > 10 && (G[i - 10 * S] & 31) === m) continue; if (v & DULL && crust[m]) q >>= 1; }
        const s = hue[m] * 3;
        sums[s] += q; sums[s + 1] += q * x; sums[s + 2] += q * y;
      }
      if (wet > some) { if (some === 0) top = y; end = y; }
    }
    HELD[cy * K + cx] = wet ? wet | ((top - 1) & 15) << 10 | ((end - 1) & 15) << 14 : 0;
    for (let s = 0, c = (cy * K + cx) * 3; s < NH * 3; s += 3, c += NK * 3) { TALLY[c] = sums[s]; TALLY[c + 1] = sums[s + 1]; TALLY[c + 2] = sums[s + 2]; }
  }
  /** every fourth tick: the averages, and with `jump` at once */
  function weigh(/** @type {boolean} */ jump) {
    let lit = 0;
    const k = jump ? 1 : 0.125;
    for (let b = 0; b < NL; b++) {
      const f = b * LF, e = b % NB, a = ((((b / NB) | 0) * NK) + (((e / bw) | 0) * 2 + 1) * K + (e % bw) * 2 + 1) * 3;
      for (let q = 0; q < 3; q++) LS[f + q] += (TALLY[a + q] + TALLY[a + 3 + q] + TALLY[a + K * 3 + q] + TALLY[a + K * 3 + 3 + q] - LS[f + q]) * k;
      const v = Math.min(STEPS, (LS[f] / FULL) * STEPS), l = LS[f + 3];
      if (jump || Math.abs(v - l) > 0.8) LS[f + 3] = Math.round(v);
      LS[f + 9] = LS[f + 3];
      if (LS[f + 3] === 0 || LS[f] < 8) continue;
      lit++;
      const x = LS[f + 1] / LS[f], y = LS[f + 2] / LS[f];
      if (!l || Math.abs(x - LS[f + 4]) > 6 || Math.abs(y - LS[f + 5]) > 6) {
        // never inside a solid, where it would light nothing: up to the first cell that is none
        let q = Math.round(y);
        LS[f + 4] = Math.round(x);
        while (q > 1 && (FIRM >>> (G[q * S + LS[f + 4]] & 31)) & 1) q--;
        LS[f + 5] = q;
      }
    }
    // too many: the weakest go out, and one that is lit goes before one that is not
    for (const max = glow ? glow.max : 0; lit > max; lit--) {
      let f = -1, low = 1e9;
      for (let b = 0; b < NL * LF; b += LF) { const v = LS[b + 9] * 4 + (LS[b + 6] > 0 ? 6 : 0); if (LS[b + 9] > 0 && v < low) { low = v; f = b; } }
      if (f < 0) break;
      LS[f + 9] = 0;
    }
  }
  /** every tick: what is lit goes over to what was settled */
  function ease(/** @type {boolean} */ jump) {
    for (let f = 0; f < NL * LF; f += LF) {
      const d = LS[f + 9] - LS[f + 6];
      if (d === 0 && LS[f + 6] === 0) continue;
      if (jump || LS[f + 6] === 0) { LS[f + 7] = LS[f + 4]; LS[f + 8] = LS[f + 5]; }
      if (d !== 0) LS[f + 6] = jump || Math.abs(d) <= 1 / 32 ? LS[f + 9] : LS[f + 6] + Math.sign(d) / 32;
      for (let c = 0; c < 2; c++) { const m = LS[f + 4 + c] - LS[f + 7 + c]; if (m !== 0) LS[f + 7 + c] += Math.abs(m) <= 0.25 ? m : Math.sign(m) * 0.25; }
      if ((FIRM >>> (G[Math.round(LS[f + 8]) * S + Math.round(LS[f + 7])] & 31)) & 1) { LS[f + 7] = LS[f + 4]; LS[f + 8] = LS[f + 5]; }   // (not through a rock)
    }
  }

  /** one tick of everything @param {any} ctx */
  function tick(ctx) {
    const t = HD[0];
    salt = saltNow();
    moved = 0; pushed = 0;
    if (row > 1 << 29) { row = 0; landed.fill(0); }
    for (let n = 0; n < sources.length; n++) if (sources[n].on) pour(sources[n], n);
    bodies(ctx);
    lean = 0;
    if (ctx && ctx.wind && drift) { ctx.wind.sample(X + PW * 0.5, Y + PH * 0.25, V2); lean = Math.max(-220, Math.min(220, Math.round(V2[0] * drift * 3))); }
    for (let c = 0; c < NK; c++) { now[c] = sleep ? wake[c] & 1 : 1; wake[c] = sleep ? wake[c] & 2 : 2; gas[c] = 0; }
    let awake = 0, anyGas = false;
    // rows from the bottom up: what falls and runs, and what burns
    for (let cy = kh; cy >= 1; cy--) {
      let any = 0;
      for (let c = cy * K + 1; c <= cy * K + kw; c++) any |= now[c] | (wake[c] & 1);
      if (!any) { row += CH; continue; }
      for (let y = Math.min(h, cy * CH); y > (cy - 1) * CH; y--) {
        const sweep = (t + y) & 1 ? 1 : -1;
        row++;
        for (let k = 0; k < kw; k++) {
          const cx = sweep > 0 ? k + 1 : kw - k, c = cy * K + cx;
          if (!(now[c] | (wake[c] & 1))) continue;                   // (woken in this tick: its neighbour has just moved)
          if ((y & 15) === 1) awake++;
          const x0 = (cx - 1) * CH + 1, x1 = Math.min(w, x0 + CH - 1);
          for (let x = sweep > 0 ? x0 : x1, n = x1 - x0, i = y * S + x; n >= 0; n--, x += sweep, i += sweep) {
            const v = G[i], m = v & 31, b = 1 << m;
            if (b & FALLS) {
              // most cells lie inside a mass of their own kind: out before anything else is looked up
              if ((G[i + S] & 31) === m && (G[i - 1] & 31) === m && (G[i + 1] & 31) === m && (G[i - S] & 31) === m && !(v & (b & LIQUIDS ? LIT | FELL : LIT | REST))) continue;
              if (landed[x] === row) continue;
              if (!(v & LIT)) drop(i, x, y, v, sweep); else if (!burn(i, x, y, v) && b & LIQUIDS) drop(i, x, y, G[i], sweep);
            } else if (b & RISES) { gas[c] = 1; anyGas = true; wake[c] |= 1; } else if (v & LIT) burn(i, x, y, v);
          }
        }
      }
    }
    // rows from the top down, every other tick: gases
    if (anyGas && !(t & 1)) for (let y = 1; y <= h; y++) {
      const cy = ((y + 15) >> 4) * K, sweep = (t + y) & 2 ? 1 : -1;
      row++;
      for (let k = 0; k < kw; k++) {
        const cx = sweep > 0 ? k + 1 : kw - k;
        if (!gas[cy + cx]) continue;
        const x0 = (cx - 1) * CH + 1, x1 = Math.min(w, x0 + CH - 1);
        for (let x = sweep > 0 ? x0 : x1, n = x1 - x0, i = y * S + x; n >= 0; n--, x += sweep, i += sweep) {
          const v = G[i];
          if ((RISES >>> (v & 31)) & 1 && landed[x] !== row) rise(i, x, y, v, sweep);
        }
      }
    }
    if (HD[1]) fly();
    while (nStamped > 0) { const i = stamped[--nStamped]; if ((G[i] & 31) === BODY) G[i] = EMPTY_CELL; }
    if (anyBang) {
      let n = 0;
      for (let c = 0; c < NK; c++) { if (bangs[c] >= BOOM && n < 2 && detonate(c % K, (c / K) | 0)) n++; bangs[c] = 0; }
      anyBang = false;
    }
    // a quarter of the chunks each tick: heat, and the light of what glows
    const first = HD[4] === 0;
    for (let cy = 1; cy <= kh; cy++) for (let cx = 1; cx <= kw; cx++) {
      const c = cy * K + cx, turn = ((cx + cy * 2 + t) & 3) === 0;
      if (turn && wake[c] & 2) { wake[c] &= ~2; if (conduct(cx, cy)) wake[c] |= 2; }
      if ((turn || first) && tell[c]) { tell[c] = 0; count(cx, cy); }
      if (BEAT[c] !== 0 && t % BEAT[c] === 0) glide(cx, cy, c);
    }
    for (let cx = 8 - (t & 7); cx <= kw; cx += 8) gauge(cx);
    for (let cy = 7 - (t & 7); cy < kh; cy += 8) gaugeFalls(cy);
    if (first || (t & 3) === 3) weigh(first);
    ease(first);
    for (let b = 0; b < BANGS * 5; b += 5) if (BL[b + 2] > 0 && ++BL[b + 3] > FADE) BL[b + 2] = 0;
    ringing = false;
    for (let i = 2; i < RINGS * 4; i += 4) if (RING[i] > 0) { ringing = true; if (++RING[i] * 0.4 > RING[i + 1]) RING[i] = 0; }
    HD[4] = 1; HD[2] = 0; HD[0] = t + 1;
    kit.awake = awake;
  }

  // ---- the picture: a byte a cell says what it shows, and the GPU makes px of it. 0 nothing · 1 the px of the layer itself ·
  // from heatAt[m] on 5 for glowing rock and 5 for a glowing grain in flight · from fireAt[m] on 3 for things on fire, litAt[m] a liquid · from
  // 16 on 8 looks a material
  const shown = new Uint8Array(w * h), full = Uint8Array.from({ length: 32 }, (_, m) => life[m] + lifeR[m]);
  function codeOf(/** @type {number} */ v) {
    const m = v & 31, k = kind[m], b = 16 + m * 8, l = (v >>> 16) & 255;
    if (m >= BURNING) return 1;
    if (k === SOLID || k === GRAINS) {
      if (v & LIT) return fireAt[m] + (l * 3 > burn0[m] * 2 ? 0 : l * 3 > burn0[m] ? 1 : 2);
      const g = (v >>> 18) & 7;
      if (g) return heatAt[m] + (k === GRAINS && v & FELL ? 4 : -1) + g;
      if (k === GRAINS) return b + ((v >>> 6) & 3) + (v & FELL ? 4 : 0);
      return v & DULL ? b : v & OWN ? 1 : b + ((v >>> 5) & 7);
    }
    if (k === GAP) return 0;
    if (k === GAS) return b + (l * 5 > full[m] * 3 ? 3 : l * 3 > full[m] ? 2 : l * 7 > full[m] ? 1 : 0);
    if (v & LIT) return litAt[m];
    if ((MELTS >>> m) & 1) return v & DULL ? b + ((v >>> 7) & 1) : v & FELL ? b + 6 + ((v >>> 7) & 1) : b + 2 + ((v >>> 6) & 3);
    return b + ((v >>> 6) & 3) + (v & FELL ? 4 : 0);
  }
  /** the code of a cell none of whose flags in `odd` is set, by its material and tone */
  const plain = Uint8Array.from({ length: 256 }, (_, v) => codeOf(v)), odd = Int32Array.from({ length: 32 }, (_, m) => (kind[m] === SOLID ? LIT | GLOW | DULL | OWN : kind[m] === GRAINS ? LIT | GLOW | FELL : kind[m] === LIQUID ? LIT | DULL | FELL : kind[m] === GAS ? LIFE : 0));
  /** rows that changed since the last upload */
  let picture = shown, lo = 0, hi = h;
  /** cells in the air as they were drawn last */
  const flown = new Int32Array(FLY);
  let nFlown = 0;
  /** all that changed since the last call is in the picture. True when something did */
  function refresh() {
    let any = false;
    while (nFlown > 0) { const p = flown[--nFlown], x = (p % w) + 1, y = ((p / w) | 0) + 1; see(x, y, chunk(x, y)); }
    for (let q = 0; q < HD[1]; q++) {
      const x = Math.floor(FP[q * 4]), y = Math.floor(FP[q * 4 + 1]), p = (y - 1) * w + x - 1;
      if (x < 1 || y < 1 || x > w || y > h || !(shown[p] === 0 || (shown[p] > 15 && (LIGHT >>> ((shown[p] - 16) >> 3)) & 1))) continue;
      show(p, codeOf(FW[q]), chunk(x, y)); flown[nFlown++] = p;
    }
    for (let cy = 1; cy <= kh; cy++) for (let cx = 1; cx <= kw; cx++) {
      const c = cy * K + cx;
      if (!dirty[c]) continue;
      dirty[c] = 0; any = true;
      if ((cy - 1) * CH < lo) lo = (cy - 1) * CH;
      if (cy * CH > hi) hi = Math.min(h, cy * CH);
      if (inked && inked[c]) showArt(cx, cy, shown);
    }
    return any;
  }

  // ---- the px of the layer that matter took over: they stay in it, with all the layer's light and shade, until something
  // digs, melts, burns or eats them; then they are taken out
  const L = o.layer ?? null, LW = L ? (L.width ?? L.w) | 0 : 0, LH = L ? (L.height ?? L.h) | 0 : 0, gx0 = L ? X - ((L.x ?? 0) | 0) : 0, gy0 = L ? Y - ((L.y ?? 0) | 0) : 0, lname = o.name ?? (L && L.name) ?? '';
  /** 0: no px of the layer · 1: they are in it · 2: they are out · 3: in it, as the edge of a hole @type {Uint8Array | null} */ let there = null;
  /** chunks that hold some @type {Uint8Array | null} */ let inked = null;
  /** the region's px as they were: albedo, aux, mat @type {Uint8Array[]} */ let kept = [];
  const RC = new Int32Array(32);
  let nRC = 0;
  /** a rectangle of cells changed in the layer: near ones are joined, there are at most 8 */
  function mark(/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) {
    let best = -1, least = 1e9;
    for (let q = 0; q < nRC; q++) {
      const p = q * 4, a = (Math.max(RC[p + 2], x1) - Math.min(RC[p], x0) + 1) * (Math.max(RC[p + 3], y1) - Math.min(RC[p + 1], y0) + 1) - (RC[p + 2] - RC[p] + 1) * (RC[p + 3] - RC[p + 1] + 1);
      if (a < least) { least = a; best = p; }
    }
    if (best >= 0 && (nRC === 8 || least < (x1 - x0 + 1) * (y1 - y0 + 1) + 256)) { RC[best] = Math.min(RC[best], x0); RC[best + 1] = Math.min(RC[best + 1], y0); RC[best + 2] = Math.max(RC[best + 2], x1); RC[best + 3] = Math.max(RC[best + 3], y1); return; }
    const p = nRC++ * 4;
    RC[p] = x0; RC[p + 1] = y0; RC[p + 2] = x1; RC[p + 3] = y1;
  }
  /** the layer's px of cell p = (x, y), into it or out of it */
  function ink(/** @type {number} */ p, /** @type {number} */ x, /** @type {number} */ y, /** @type {boolean} */ on) {
    /** @type {Uint8Array} */ (there)[p] = on ? 1 : 2;
    for (let q = 0; q < kept.length; q++) {
      const d = q === 0 ? L.albedo : q === 1 ? L.aux : L.mat, n = q < 2 ? 4 : 2;
      for (let j = 0; j < cs; j++) {
        const a = ((gy0 + y * cs + j) * LW + gx0 + x * cs) * n, b = ((y * cs + j) * PW + x * cs) * n;
        for (let k = 0; k < cs * n; k++) d[a + k] = on ? kept[q][b + k] : 0;
      }
    }
  }
  /** the layer's px of a chunk as picture `pic` wants them */
  function showArt(/** @type {number} */ cx, /** @type {number} */ cy, /** @type {Uint8Array} */ pic) {
    const T1 = /** @type {Uint8Array} */ (there), x0 = (cx - 1) * CH, x1 = Math.min(w, x0 + CH), y0 = (cy - 1) * CH, y1 = Math.min(h, y0 + CH);
    let a = x1, b = y1, c = -1, d = -1;
    for (let y = y0; y < y1; y++) for (let x = x0, p = y * w + x0; x < x1; x++, p++) {
      if (T1[p] === 0) continue;
      const q = pic[p], on = q === 1 || (looks[q * 4] >= HOT || looks[q * 4] === MASS ? (G[(y + 1) * S + 1 + x] & OWN) !== 0 : false);
      if (on === (T1[p] !== 2)) continue;
      ink(p, x, y, on);
      if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y;
    }
    if (c >= 0) mark(a, b, c, d);
  }
  // ---- what a hole in those px looks like: the edge of what is left is lighter and turned toward the hole, and the layers
  // seen through it are as dark along its walls as a bake would have made them. Both come from the shape of the hole alone
  const cut = L && o.cut !== false ? { rim: 2, ramps: /** @type {readonly number[][]} */ ([]), behind: /** @type {any} */ (null), shade: /** @type {any} */ (null), ...o.cut } : null;
  /** colour and material → the colour `rim` steps up its ramp @type {Map<number, number>} */ const lifted = new Map();
  function lift(/** @type {number} */ c, /** @type {number} */ m) {
    const had = lifted.get(c * 32 + m);
    if (had !== undefined) return had;
    let r = colours(m), i = r.indexOf(c);
    if (i < 0) for (const q of [...cut.ramps, ...Object.values(o.colors ?? {})]) if ((i = q.indexOf(c)) >= 0) { r = q; break; }
    if (i < 0) { let least = 1e9; r.forEach((q, n) => { const d = ((q >> 16) - (c >> 16)) ** 2 + (((q >> 8) & 255) - ((c >> 8) & 255)) ** 2 + ((q & 255) - (c & 255)) ** 2; if (d < least) { least = d; i = n; } }); }
    const to = r[Math.max(0, Math.min(r.length - 1, i + cut.rim))];
    lifted.set(c * 32 + m, to);
    return to;
  }
  /** the cells (x0, y0) .. (x1, y1) that are the edge of a hole now, or no longer */
  function trim(/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) {
    const T1 = /** @type {Uint8Array} */ (there), A = kept[0], V = kept[1];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const p = y * w + x;
      if ((T1[p] & 1) === 0) continue;                                // (none of the layer's px, or they are out)
      let edge = A[(y * cs * PW + x * cs) * 4 + 3] > 127 && ((x > 0 && T1[p - 1] === 2) || (x < w - 1 && T1[p + 1] === 2) || (y > 0 && T1[p - w] === 2) || (y < h - 1 && T1[p + w] === 2)), nx = 0, ny = 0;
      if (!edge) { if (T1[p] === 3) ink(p, x, y, true); continue; }
      T1[p] = 3;
      for (let b = Math.max(0, y - 2); b <= Math.min(h - 1, y + 2); b++) for (let a = Math.max(0, x - 2); a <= Math.min(w - 1, x + 2); a++) if (T1[b * w + a] === 2) { nx += a - x; ny += b - y; }
      const l = 90 / (Math.hypot(nx, ny) || 1), m = G[(y + 1) * S + x + 1] & 31;
      for (let j = 0; j < cs; j++) for (let i = 0; i < cs; i++) {
        const k = ((y * cs + j) * PW + x * cs + i) * 4, d = ((gy0 + y * cs + j) * LW + gx0 + x * cs + i) * 4;
        if (V[k] === 0) continue;
        const c = lift((A[k] << 16) | (A[k + 1] << 8) | A[k + 2], m);
        L.albedo[d] = c >> 16; L.albedo[d + 1] = (c >> 8) & 255; L.albedo[d + 2] = c & 255;
        L.aux[d + 2] = Math.round(128 + nx * l); L.aux[d + 3] = Math.round(128 + ny * l);
      }
    }
  }
  /** the layers seen through a hole: their occlusion bytes as they were baked, and the share of them the layer in front gave */
  const seen = (cut && cut.behind ? [cut.behind].flat() : []).map((/** @type {any} */ b) => {
    const W1 = (b.width ?? b.w) | 0, H1 = (b.height ?? b.h) | 0, x = X - ((b.x ?? 0) | 0), y = Y - ((b.y ?? 0) | 0), p = b.parallax ?? [1, 1], q = L.parallax ?? [1, 1];
    if (!b.aux || !b.mat) throw new Error('createMatter: a layer in cut.behind needs its px arrays, and occlusion bytes from the bake: bakeOcclusion(behind, { from: layer })');
    if (p[0] !== q[0] || p[1] !== q[1]) throw new Error('createMatter: a layer in cut.behind has to scroll with the layer that is cut (the same parallax)');
    if (x < 0 || y < 0 || x + PW > W1 || y + PH > H1) throw new Error('createMatter: a layer in cut.behind has to reach as far as the region');
    const s = { mat: b.mat, name: b.name ?? '', x, y, w: W1, was: new Uint8Array(PW * PH), gave: new Uint8Array(PW * PH), buf: { w: W1, h: H1, aux: b.aux, mat: b.mat }, opts: { reach: SC.px(3), unit: o.unit, ...cut.shade, from: { w: LW, h: LH, aux: L.aux }, ox: gx0 - x, oy: gy0 - y } };
    for (let j = 0, i = 0; j < PH; j++) for (let k = 0; k < PW; k++, i++) { const d = ((y + j) * W1 + x + k) * 2 + 1; s.was[i] = b.mat[d]; b.mat[d] = 0; }
    bakeOcclusion(/** @type {any} */ (s.buf), { ...s.opts, x, y, w: PW, h: PH });
    for (let j = 0, i = 0; j < PH; j++) for (let k = 0; k < PW; k++, i++) { const d = ((y + j) * W1 + x + k) * 2 + 1; s.gave[i] = b.mat[d]; b.mat[d] = s.was[i]; }
    return s;
  });
  /** the same bytes in a rectangle of the region's px, for the hole as it is now */
  function dim(/** @type {any} */ s, /** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) s.mat[((s.y + y) * s.w + s.x + x) * 2 + 1] = 0;
    bakeOcclusion(s.buf, { ...s.opts, x: s.x + x0, y: s.y + y0, w: x1 - x0 + 1, h: y1 - y0 + 1 });
    // what came from elsewhere stays; what the wall that is gone gave goes with it
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const d = ((s.y + y) * s.w + s.x + x) * 2 + 1, i = y * PW + x, v = s.mat[d], a = s.was[i], g = s.gave[i]; s.mat[d] = v === g ? a : a > g && a > v ? a : v; }
    if (R) R.updateLayerRect(s.name, s.x + x0, s.y + y0, x1 - x0 + 1, y1 - y0 + 1, false);
  }
  function sendArt() {
    for (let q = 0; q < nRC * 4; q += 4) {
      const e = cut ? 2 : 0, x0 = Math.max(0, RC[q] - e), y0 = Math.max(0, RC[q + 1] - e), x1 = Math.min(w - 1, RC[q + 2] + e), y1 = Math.min(h - 1, RC[q + 3] + e);
      if (cut && cut.rim) trim(x0, y0, x1, y1);
      if (R) R.updateLayerRect(lname, gx0 + x0 * cs, gy0 + y0 * cs, (x1 - x0 + 1) * cs, (y1 - y0 + 1) * cs);
      for (const s of seen) { const r = s.opts.reach; dim(s, Math.max(0, RC[q] * cs - r), Math.max(0, RC[q + 1] * cs - r), Math.min(PW - 1, (RC[q + 2] + 1) * cs - 1 + r), Math.min(PH - 1, (RC[q + 3] + 1) * cs - 1 + r)); }
    }
    nRC = 0;
  }

  // ---- how the shader draws each code: class, material, shade, glow
  const OF_LAYER = 1, LOOSE = 2, RUNS = 3, MELT = 4, CLOUD = 5, BLAZE = 6, MASS = 7, HOT = 8, EMBER = 9;
  const looks = new Uint8Array(2048), forms = new Uint8Array(128), ways = new Uint8Array(128), pal = new Uint8Array(1024), solidity = new Uint8Array(32);
  /** the material a code shows, 0 = none; that of glowing cells is the first that glows so · codes of heat and fire */
  const whose = new Uint8Array(256), flares = new Uint8Array(256);
  /** the liquids that are seen through: how each is held to its ramp */
  const veils = /** @type {{ m: number, step: number, color: number, alpha: any[], style: any }[]} */ ([]), ramps = /** @type {Record<string, readonly number[]>} */ ({});
  looks[4] = OF_LAYER;
  /** the second row of `looks`: a cell with this code is of material m, the first of whose codes is .., on fire .. (the same: it does not burn) */
  const says = (/** @type {number} */ a, /** @type {number} */ m) => { const b = 1024 + a * 4; looks[b] = m; looks[b + 1] = 16 + m * 8; looks[b + 2] = blaze[m] ? litAt[m] : 16 + m * 8; if (kind[m] === LIQUID) sort[a] = a === litAt[m] ? 32 + m : m; };
  for (let m = 0; m < 32; m++) {
    const r = T.rows[m];
    if (!r || m === EMPTY) continue;
    const k = kind[m], c = colours(m);
    for (let i = 0; i < 8; i++) {
      const q = c[Math.round((i * (c.length - 1)) / 7)], p = (m * 8 + i) * 4, a = (16 + m * 8 + i) * 4;
      pal[p] = q >> 16; pal[p + 1] = (q >> 8) & 255; pal[p + 2] = q & 255; pal[p + 3] = 255;
      looks[a] = r.look === 'none' ? 0 : k === LIQUID ? ((MELTS >>> m) & 1 ? MELT : RUNS) : k === GAS ? ((BLAZES >>> m) & 1 ? BLAZE : CLOUD) : k === GRAINS && i > 3 ? LOOSE : MASS;
      looks[a + 1] = m; looks[a + 2] = k === GRAINS ? [2, 4, 4, 6][i & 3] : k === SOLID && r.shades ? Math.round(r.shades[0] + ((r.shades[1] - r.shades[0]) * i) / 7) : i; looks[a + 3] = r.shine ?? 0;
      whose[16 + m * 8 + i] = m; says(16 + m * 8 + i, m);
    }
    // hot, in the colours of `glows`, and on fire, in those of its flames
    for (let i = 0; i < 14; i++) {
      const hot = i < 10, q = hot ? T.glow[m] : blaze[m], a = hot ? heatAt[m] + i : i < 13 ? fireAt[m] + i - 10 : litAt[m], g = (i % 5) + 1, s = T.rows[q]?.shine ?? 0;
      if (!q || flares[a]) continue;
      flares[a] = 1; whose[a] = hot ? m : q; says(a, m);
      looks.set(hot ? [i < 5 ? HOT : LOOSE, q, g, Math.round((s * g * g) / 30)] : [EMBER, q, [6, 4, 3, 6][i - 10], Math.round((s * [17, 13, 9, 17][i - 10]) / 20)], a * 4);
    }
    const f = r.shades ?? [7, 5, 3, 2];
    if (k === LIQUID) forms.set(f.slice(0, 4), m * 4); else { forms[m * 4] = r.cap ?? 0; forms[m * 4 + 1] = r.shades?.[0] ?? 0; forms[m * 4 + 2] = r.shades?.[1] ?? 7; }
    forms[m * 4 + 3] = k === LIQUID ? f[3] : 0;
    if ((CLEAR >>> m) & 1) {
      const q = r.clear, c$ = typeof q === 'object' ? q : { ramp: typeof q === 'string' ? q : undefined }, name = c$.ramp ?? `matter ${T.names[m]}`, z = c$.z ?? DEPTH.Z.ACTOR + 0.01;
      if (c$.ramp === undefined) ramps[name] = c;
      // (the first step only holds to the ramp. The numbers stand behind a null: out of an array of doubles each would be a new one)
      veils.push({ m, step: Math.max(4, c$.depth ?? 72) / 4, color: c[Math.round((c.length - 1) / 7)], alpha: [null, 0.02, ...[1, 2, 3].map((i) => ((c$.alpha ?? 0.6) * i) / 3)], style: Object.freeze({ ...DRY, ramp: name, z, lit: true, air: true }) });
      for (let i = 0; i < (DEEP ? 4 : 8); i++) veilOf[16 + m * 8 + i] = veils.length;
    }
    solidity[m] = r.opaque ? 255 : OCC_CAST;
    if (k === LIQUID) { ways.set((r.rows ?? [1, 2, 7]).map((v) => Math.max(1, Math.min(40, v))), m * 4); ways[m * 4 + 3] = Math.max(0, Math.min(15, Math.round(r.simmer ?? 0))) | (r.rows ? 16 : 0) | ((CLEAR >>> m) & 1 ? 32 : 0); }
  }
  for (let c = 16; c < 256; c++) { const k = looks[c * 4], b = looks[c * 4 + 2]; body[c] = k === RUNS ? (b < 4 ? 1 : 0) : k === MELT ? (b < 6 ? 1 : 0) : k === EMBER ? (sort[c] > 31 ? 1 : 2) : k === MASS || k === HOT ? 2 : 0; }
  for (let c = 2; c < 16; c++) { const k = looks[c * 4]; body[c] = k === EMBER ? (sort[c] > 31 ? 1 : 2) : k === HOT ? 2 : 0; }
  /** something in here simmers: the picture is drawn anew every sixth tick, though no cell has moved */
  const simmers = T.rows.some((r, m) => r && kind[m] === LIQUID && r.simmer);

  // ---- a liquid that is seen through leaves its px empty, and marks in fx tint what shows there: rectangles in four flat
  // steps of depth. Rows with the same runs are one, so a pool takes a few dozen
  let runs = new Int16Array(1024 * 5), nRuns = 0;
  /** the depth at which each step ends, column by column: the borders stray from their rows like those the shader draws, stray() */
  const ends = new Int16Array(NV * w * 3);
  let endsAt = -1;
  function bend() {
    endsAt = beatNow();
    const a = (6.2831853 * (endsAt % turnOf)) / turnOf, ox = 0.7 * Math.cos(a), oy = 0.7 * Math.sin(a);
    for (let b = 0; b < 3; b++) for (let x = 0; x < w; x += 2) {
      const n = Math.max(-1, Math.min(1, 3 * valueNoise(x * 0.04 + ox, 9 * b + oy, 50) + 1.4 * valueNoise(x * 0.14 - ox, 9 * b - oy, 90) - 2.2));
      for (let q = 0, i = b * w + x; q < NV; q++, i += w * 3) { ends[i] = Math.ceil(veils[q].step * (b + 1) + n * Math.min(6, 0.7 * (veils[q].step - 1))); if (x + 1 < w) ends[i + 1] = ends[i]; }
    }
  }
  const depths = new Uint16Array(w), found = new Uint8Array(K), line = [new Int16Array(w * 4 + 4), new Int16Array(w * 4 + 4)], long = [0, 0];
  function keepRun(/** @type {Int16Array} */ a, /** @type {number} */ i, /** @type {number} */ y) {
    if (nRuns * 5 === runs.length) { const more = new Int16Array(runs.length * 2); more.set(runs); runs = more; }
    const n = nRuns++ * 5;
    runs[n] = a[i]; runs[n + 1] = a[i + 3]; runs[n + 2] = a[i + 1]; runs[n + 3] = y; runs[n + 4] = a[i + 2];
  }
  /** from the picture on screen, so that it fits it px for px */
  function findRuns() {
    const own = picture === shown;                                   // (while a loop hands over, what is counted is not what is shown)
    if (PONDS && damp) findPonds();
    if (endsAt !== beatNow()) bend();
    stale = false; nRuns = 0; depths.fill(0); long[0] = long[1] = 0;
    for (let y = 0, side = 0; y <= h; y++, side ^= 1) {
      const row = ((y >> 4) + 1) * K, A = line[side], B = line[side ^ 1], nb = long[side ^ 1];
      let na = 0;
      if (y < h) for (let cx = 1; cx <= kw; cx++) {
        const x0 = (cx - 1) * CH, x1 = Math.min(w, x0 + CH), c = (row + cx) * NV;
        if ((y & 15) === 0) {
          // 0: there is none in this chunk · 1: look at each cell · more: all of it is the deep part of one
          let k = own ? 0 : 1;
          for (let i = 0; own && i < NV; i++) if (wet[c + i] > 0) {
            k = wet[c + i] === CH * CH ? i * 4 + 5 : 1;
            for (let x = x0; k > 1 && x < x1; x++) if (depths[x] < veils[i].step * 3 + 6 || fall[(y >> 4) * w + x] > 23) k = 1;
            break;
          }
          found[cx] = k;
          if (k === 0) depths.fill(0, x0, x1);
        }
        if (found[cx] === 0) continue;
        if (found[cx] > 1) {
          const s = found[cx] - 2;
          if (na > 0 && A[na - 3] === x0 && A[na - 2] === s) A[na - 3] = x1; else { A[na] = x0; A[na + 1] = x1; A[na + 2] = s; A[na + 3] = y; na += 4; }
          continue;
        }
        for (let x = x0, p = y * w + x0; x < x1; x++, p++) {
          const q = veilOf[picture[p]];
          // (a slab: what is less than three cells deep there runs down its middle, and has no front face)
          if (q === 0 || (PONDS && hides[x] === 1 && y + 20 > ponds[x * 4] && y < ponds[x * 4 + 1]) || (DEEP && depths[x] === 0 && (y + 2 >= h || veilOf[picture[p + w + w]] === 0))) { depths[x] = 0; continue; }
          // what falls has no depth
          const d = depths[x] = fall[(y >> 4) * w + x] > 23 ? 1 : depths[x] + 1, b = (q - 1) * w * 3 + x, s = (d < ends[b] ? 0 : d < ends[b + w] ? 1 : d < ends[b + w * 2] ? 2 : 3) + (q - 1) * 4;
          if (na > 0 && A[na - 3] === x && A[na - 2] === s) A[na - 3] = x + 1; else { A[na] = x; A[na + 1] = x + 1; A[na + 2] = s; A[na + 3] = y; na += 4; }
        }
      }
      // a run that was there in the row above goes on; the others of that row end here
      for (let i = 0, j = 0; j < nb; j += 4) {
        while (i < na && A[i] < B[j]) i += 4;
        if (i < na && A[i] === B[j] && A[i + 1] === B[j + 1] && A[i + 2] === B[j + 2]) A[i + 3] = B[j + 3]; else keepRun(B, j, y);
      }
      long[side] = na;
    }
  }

  // ---- (a slab with round heaps) a pond is liquid with a level surface in a dent, the heap on both sides of it. The heap goes
  // round it: before and behind a pond stands the heap, and of the pond one sees an oval. Between walls, or when it is some
  // three times as wide as the slab is deep, a liquid goes all the way from the front to the back
  const tops = new Int16Array(PONDS ? w : 0), beds = new Int16Array(PONDS ? w : 0);
  let crest = 0;
  /** the first row of the heap in column x from row q down, five cells thick at least (a lump that sinks is none); -1: rock, or none */
  function heapAt(/** @type {number} */ x, /** @type {number} */ q) {
    for (let p = q * w + x, n = 0; q < h; q++, p += w) { const c = picture[p]; if (body[c] === 2) { if (++n === 5) return q - 4; } else if (c === 1) return -1; else n = 0; }
    return -1;
  }
  /** From column x of a pond to its end on side e: where the heap rises over its level, row y, or the crest of the heap where it runs
   *  over. -1: none in `far` columns. (The surface is never still. The heap is, so the ends of a pond are) */
  function endOf(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ e, /** @type {number} */ far) {
    let at = x;
    crest = beds[x];
    for (let n = 1; n < far; n++) {
      x += e;
      if (x < 0 || x >= w) return -1;
      let dry = tops[x] < 0, bed = beds[x];
      if (dry || tops[x] > y + 3) { const q = heapAt(x, Math.max(0, y - 6)); if (dry || (q >= 0 && q < tops[x])) { dry = true; bed = q; } }   // (what lies under the heap is another matter)
      if (bed < 0) return -1;
      if (bed <= crest) { crest = bed; at = x; }
      if (dry && bed <= y + 1) return x - e;
      if (bed > crest + 2 && (dry || tops[x] > y + 2)) return at;
    }
    return -1;
  }
  function findPonds() {
    const own = picture === shown, far = Math.floor((4 * DEEP) / cs);
    damp = false; dents = 0; pondsNew = true; ponds.fill(0); hides.fill(0);
    // the highest liquid in each column
    for (let cx = 1; cx <= kw; cx++) {
      const x0 = (cx - 1) * CH, x1 = Math.min(w, x0 + CH);
      tops.fill(-1, x0, x1);
      for (let cy = 1, left = x1 - x0; cy <= kh && left > 0; cy++) {
        if (own && pools[cy * K + cx] === 0) continue;
        for (let x = x0, y0 = (cy - 1) * CH, y1 = Math.min(h, y0 + CH); x < x1; x++) if (tops[x] < 0) for (let y = y0, p = y * w + x; y < y1; y++, p += w) if (body[picture[p]] === 1) { tops[x] = y; left--; break; }
      }
    }
    for (let x = 0; x < w; x++) beds[x] = tops[x] < 0 ? -1 : heapAt(x, tops[x]);
    for (let a = 0; a < w; a++) {
      if (tops[a] < 0) continue;
      // what hangs together, over gaps of three columns, and where it is deepest
      let z = a, seat = a, most = 0;
      for (let x = a; x < w && x < z + 4; x++) {
        if (tops[x] < 0 || Math.abs(tops[x] - tops[z]) > 3) continue;
        const n = (beds[x] < 0 ? h : beds[x]) - tops[x];
        if (n > most) { most = n; seat = x; }
        z = x;
      }
      let l = seat, r = seat, sum = 0, n = 0;
      for (let x = Math.max(a, seat - 8); x <= z && x <= seat + 8; x++) if (tops[x] >= 0) { sum += tops[x]; n++; }
      const y = Math.round(sum / n), left = beds[seat] < 0 ? -1 : endOf(seat, y, -1, far), low = crest, right = left < 0 ? -1 : endOf(seat, y, 1, far);
      let foot = 0;
      if (right >= 0) for (let x = left; x <= right; x++) foot = Math.max(foot, beds[x]);
      const rim = Math.max(low, crest);
      if (right >= 0 && right - left < far && foot > rim + 1) {
        l = left; r = right; sum = n = 0;
        for (let x = l; x <= r; x++) if (tops[x] >= 0) { sum += tops[x]; n++; }
        const level = sum / n;
        // It is about as deep as it is wide, and ends before the heap does; a wide valley fills up until it is a pool. The heap round
        // it is as high as its level, two rows over the lower crest at most: what stands higher than that has a side
        const half = (r - l + 1) / 2, wide = ((r - l + 1) * cs) / DEEP, deep = wide < 2.4 ? Math.min(0.8, 0.42 * wide) : 0.8 / Math.max(0.05, 1 - (wide - 2.4) / 1.6), shore = Math.max(Math.round(level), rim - 2);
        for (let x = l, q = l * 4; x <= r; x++, q += 4) {
          const u = 1 - Math.min(x - l + 1, r - x + 1) / half, v = deep * Math.sqrt(Math.max(0, 1 - u * u));
          ponds[q] = shore + 1; ponds[q + 1] = foot + 2; ponds[q + 2] = x - l < r - x ? (x - l + 1) * 2 : (r - x + 1) * 2 + 1; ponds[q + 3] = Math.min(65535, Math.round(v * 4096)); hides[x] = v < 1 ? 1 : 0;
        }
        dents++;
      } else {
        while (l > a && (beds[seat] < 0 ? beds[l - 1] < 0 : tops[l - 1] < 0 || Math.abs(tops[l - 1] - y) < 4)) l--;
        while (r < z && (beds[seat] < 0 ? beds[r + 1] < 0 : tops[r + 1] < 0 || Math.abs(tops[r + 1] - y) < 4)) r++;
        // what runs down a heap is a stream in the middle, and the wider the thicker it is
        if (right >= 0 && right - left < far) {
          let thick = 0, n = 0;
          for (let x = l; x <= r; x++) if (tops[x] >= 0 && beds[x] >= 0) { thick += beds[x] - tops[x]; n++; }
          const v = Math.min(65535, Math.round(4096 * (0.25 + 0.15 * Math.max(0, thick / Math.max(1, n) - 3))));
          for (let x = l, q = l * 4; x <= r; x++, q += 4) if (tops[x] >= 0 && beds[x] >= 0) { ponds[q] = beds[x] + 1; ponds[q + 1] = beds[x] + 1; ponds[q + 2] = 0; ponds[q + 3] = v; hides[x] = v < 4096 ? 1 : 0; }
          dents++;
        }
      }
      tops.fill(-1, l, r + 1); a--;
    }
  }

  // ---- on screen
  /** @type {any} */ let layer = null;
  /** @type {any} */ let R = null;
  /** @type {any} */ let U = null;
  /** The clock of what drifts and simmers: every sixth tick, and how many of them a turn takes: about 8 s, in a loop a whole
   *  share of it. Where nothing simmers and no loop has to close, only ticks count in which something changed: what lies still
   *  is not drawn anew, and has to go on from there when it stirs */
  let turnOf = 80, beatShown = 0;
  const beatNow = () => ((simmers || kit.stitched ? HD[0] : HD[5]) / 6) | 0;
  /** @type {Uint8Array | null} */ let mixed = null;
  /** @type {Uint8Array | null} */ let order = null;
  let orderKey = -1;
  const rings = new Int32Array(RINGS * 4);
  /** 1 more than one liquid · 2 one that is on fire · 4 a ring · 8 a pond. While a loop hands over, two pictures are shown: anything may be there */
  function extras() {
    let n = 0, any = dents > 0 ? 8 : 0;
    for (let i = 2; i < RINGS * 4; i += 4) if (rings[i] > 0) any |= 4;
    if (DEEP === 0) return any;
    if (picture !== shown) return any | 3;
    for (let m = 1; m < 32; m++) { if (many[m] + many[32 + m] > 0) n++; if (many[32 + m] > 0) any |= 2; }
    return n > 1 ? any | 1 : any;
  }
  function drawGL(/** @type {WebGL2RenderingContext} */ gl, /** @type {any} */ t) {
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (t.fresh || !U) {
      const u8 = { internalFormat: gl.RGBA8UI, format: gl.RGBA_INTEGER, type: gl.UNSIGNED_BYTE }, props = new Uint8Array(384);
      props.set(forms); props.set(ways, 256);
      T.rows.forEach((r, m) => { if (r && r.light) props[128 + m * 4] = materialId(r.light); props[129 + m * 4] = solidity[m]; props[130 + m * 4] = kind[m]; if (r && kind[m] === LIQUID) props[131 + m * 4] = r.shades?.[4] === undefined ? 0 : r.shades[4] + 1; });
      U = { prog: createProgram(gl, FULLSCREEN_VS, MATTER_FS, 'matter'), tex: [createTexture(gl, { width: w, height: h, internalFormat: gl.R8UI, format: gl.RED_INTEGER, type: gl.UNSIGNED_BYTE }),
        createTexture(gl, { width: 256, height: 2, ...u8, data: looks }), createTexture(gl, { width: 32, height: 3, ...u8, data: props }), createTexture(gl, { width: 8, height: 32, data: pal }),
        createTexture(gl, { width: w, height: kh, internalFormat: gl.R8UI, format: gl.RED_INTEGER, type: gl.UNSIGNED_BYTE }),
        createTexture(gl, { width: ponds.length / 4, height: 1, internalFormat: gl.RGBA16UI, format: gl.RGBA_INTEGER, type: gl.UNSIGNED_SHORT })] };
      fell = pondsNew = true;
      U.prog.use();
      ['u_cells', 'u_looks', 'u_forms', 'u_pal', 'u_falls', 'u_ponds'].forEach((n, i) => gl.uniform1i(U.prog.loc[n], i));
      gl.uniform3i(U.prog.loc.u_size, w, h, cs); gl.uniform2f(U.prog.loc.u_z, zb / 255, DEEP ? zb / 255 + (SLAB_DEPTH * SB[0]) / DEEP : kit.plane ? zb / 255 : Math.max(zb, zToByte(DEPTH.Z.WALL - 0.01)) / 255);
      gl.uniform4i(U.prog.loc.u_above, SB[0], SB[1], SB[2], SB[3]);
      lo = 0; hi = h;
    }
    U.tex.forEach((/** @type {WebGLTexture} */ x, /** @type {number} */ i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); });
    if (hi > lo) { gl.activeTexture(gl.TEXTURE0); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, lo, w, hi - lo, gl.RED_INTEGER, gl.UNSIGNED_BYTE, picture, lo * w); lo = h; hi = 0; }
    if (fell) { gl.activeTexture(gl.TEXTURE4); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, kh, gl.RED_INTEGER, gl.UNSIGNED_BYTE, fall); fell = false; }
    if (PONDS && damp) findPonds();
    if (pondsNew) { gl.activeTexture(gl.TEXTURE5); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ponds.length / 4, 1, gl.RGBA_INTEGER, gl.UNSIGNED_SHORT, ponds); pondsNew = false; }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    U.prog.use(); gl.uniform1i(U.prog.loc.u_beat, beatNow()); gl.uniform1f(U.prog.loc.u_turn, (beatNow() % turnOf) / turnOf);
    rings.set(litRings); gl.uniform4iv(U.prog.loc.u_rings, rings); gl.uniform1i(U.prog.loc.u_extras, extras());
    gl.uniform2i(U.prog.loc.u_run, ((HD[0] >> 2) * 6) % round, round); gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (let i = 5; i >= 0; i--) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
  }
  function attach(/** @type {any} */ r) {
    if (!r || typeof r.addLiveLayer !== 'function') return;
    if (L) layerNameOf('createMatter', o);                                       // what is dug out of it is uploaded by this name
    R = r;
    if (veils.length && r.registerRamps) r.registerRamps(ramps);
    const pl = kit.plane;
    layer = r.addLiveLayer(`matter@${X},${Y}`, { x: X + (pl ? pl.ox : 0), y: Y - SB[1] + (pl ? pl.oy : 0), w: PW, h: PH + DEEP, z: zb / 255, parallax: pl ? [pl.px, pl.py] : 1, casts: o.casts !== false, draw: drawGL, mats: T.rows.map((q) => q?.light ?? 0) });
  }
  /** what is on screen follows what is there; `same`: the clock stands (a state was loaded, with its own) */
  function flush(same = false) {
    if (quiet) return;
    const any = refresh();
    if (any && !kit.stitched && !same) HD[5]++;
    if (nRC) sendArt();
    const beat = beatNow() !== beatShown, beats = simmers && beat;
    beatShown = beatNow();
    if (beat && NV) stale = true;
    if (picture !== shown) { picture = shown; lo = 0; hi = h; stale = damp = true; } else if (!any && !beats && !ringing) return;
    if (layer) layer.touch();
  }
  /** everything awake: the state was replaced */
  function rouse() { wake.fill(3); landed.fill(0); row = 0; nWas = nMine = nNews = 0; anyBang = false; bangs.fill(0); rev++; nFlown = 0; for (let i = 0; i < fall.length; i++) showFall(i, i % w, (i / w) | 0); for (let y = 1; y <= h; y++) for (let x = 1; x <= w; x++) see(x, y, chunk(x, y)); }

  let quiet = false, warned = false, foot = 0, rev = 0, censusOf = -1;
  const census = new Int32Array(32), RUNG = NL * 3 + BANGS * 5, DRAWN = RUNG + RINGS * 4, drawnF = new Float32Array(DRAWN), drawnB = new Uint8Array(drawnF.buffer), lit = new Float32Array(DRAWN), litRings = lit.subarray(RUNG), drawnRings = drawnF.subarray(RUNG);
  const LAMP = { x: 0, y: 0, color: HUES[0], intensity: 0, radius: glow ? glow.radius : 0, kind: 'plain', gi: 1, name: 'matter' }, FLASH = { x: 0, y: 0, color: HUES[0], intensity: 0, radius: 0, kind: 'point', gi: 0, name: 'blast' };
  /** the lights as they are shown: x, y, share for every block and colour, then x, y, reach, share, material of every blast */
  function lightsNow(/** @type {Float32Array} */ out) {
    for (let b = 0; b < NL; b++) { const f = b * LF; out[b * 3] = LS[f + 7]; out[b * 3 + 1] = LS[f + 8]; out[b * 3 + 2] = LS[f + 6] / STEPS; }
    for (let b = 0; b < BANGS * 5; b += 5) { const p = NL * 3 + b, k = BL[b + 2] > 0 ? 1 - BL[b + 3] / FADE : 0; out[p] = BL[b]; out[p + 1] = BL[b + 1]; out[p + 2] = BL[b + 2]; out[p + 3] = (k * k * gives[BL[b + 4]]) / 16; out[p + 4] = BL[b + 4]; }
    out.set(RING, RUNG);
  }
  const at = (/** @type {number} */ x, /** @type {number} */ y) => { const a = cellX(x), b = cellY(y); return a < 1 || b < 1 || a > w || b > h ? EMPTY_CELL : G[b * S + a]; };
  /** (for seenAt) something that stands: rock, a heap, a liquid */
  const ABOVE = { front: SB[0], back: SB[1], inset: SB[2] }, stood = (/** @type {number} */ x, /** @type {number} */ y) => { const m = at(x, y) & 31; return (kind[m] < GAS && m !== EMPTY) || m === WALL; };
  /** the surface of world column x nearest to where the last ground was found, up to 8 cells away */
  function surface(/** @type {number} */ x) {
    let y = foot;
    if (kit.solidAt(x, y)) { while (y > foot - 8 * cs && kit.solidAt(x, y - 1)) y--; } else while (y < foot + 8 * cs && !kit.solidAt(x, y)) y++;
    return y;
  }
  /** put m at cell i; what kindles lights what burns, and is a flame in the air */
  function place(/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ m, /** @type {number} */ r) {
    if (!((KINDLES >>> m) & (FUEL >>> (G[i] & 31)) & 1)) set(i, x, y, m, r, 0); else if (G[i] & LIT) return false; else ignite(i, x, y, r >>> 8);
    return true;
  }
  /** the bits of `only`: a material, several, or (absent) all; what kindles takes only air and what burns @param {any} q @param {number} m @param {number} d */
  const bitsOf = (q, m, d) => { if (q === undefined || q === null) return (KINDLES >>> m) & 1 ? LIGHT | FUEL : d; if (!Array.isArray(q)) return 1 << id(q); let b = 0; for (let i = 0; i < q.length; i++) b |= 1 << id(q[i]); return b; };
  /** put m into a world rect, or the disc in it, in `share` of the cells whose material is one of `bits`; m < 0: warm them by
   *  `share` degrees. @returns {number} the cells changed */
  function lay(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ rw, /** @type {number} */ rh, /** @type {boolean} */ disc, /** @type {number} */ m, /** @type {number} */ bits, /** @type {number} */ share) {
    const x0 = cellX(x), y0 = cellY(y), x1 = cellX(x + rw - 1), y1 = cellY(y + rh - 1), nx = x1 - x0 + 1, ny = y1 - y0 + 1, s = saltNow() ^ ((HD[2] += 977) * 31);
    let n = 0;
    rev++;
    for (let b = Math.max(1, y0); b <= Math.min(h, y1); b++) for (let a = Math.max(1, x0); a <= Math.min(w, x1); a++) {
      if (disc) { const dx = 2 * (a - x0) + 1 - nx, dy = 2 * (b - y0) + 1 - ny; if (dx * dx * ny * ny + dy * dy * nx * nx > nx * nx * ny * ny) continue; }
      const i = b * S + a, v = G[i], q = v & 31;
      if (m < 0) { if (cond[q]) { G[i] = look((v & ~0xff00) | Math.max(0, Math.min(255, ((v >>> 8) & 255) + Math.round(share))) << 8, 0); see(a, b, chunk(a, b)); heatNear(a, b); n++; } continue; }
      if (!((bits >>> q) & 1) || q === m) continue;
      const r = hash3(a, b, s);
      if ((r >>> 22) < share * 256 && place(i, a, b, m, r)) n++;
    }
    // (grains sprayed into the air are loose from the start)
    if (n > 0 && m >= 0 && kind[m] === GRAINS) for (let b = Math.max(1, y0); b <= Math.min(h, y1); b++) for (let a = Math.max(1, x0); a <= Math.min(w, x1); a++) {
      const i = b * S + a;
      if ((G[i] & 31) === m && (G[i] & REST) === REST && lone(i)) { G[i] |= FELL; see(a, b, chunk(a, b)); }
    }
    return n;
  }
  const ALL = 0x1fffffff;                                            // (every material but `wall`)

  const kit = {
    kind: 'matter', plane: /** @type {import('../live/core.js').Plane | null} */ (null), bounds: new Float32Array([X, Y - SB[1], PW, PH + DEEP]), count: w * h, reactive: true, stat: new Float32Array(2), always: true, lit: false,
    cols: w, rows: h, cell: cs,
    /** chunks of 16 x 16 cells that were visited in the last tick */
    awake: 0,
    /** the number of a material ('sand', or a number) @param {string | number} m */
    id,
    /** the cells as they are: material = value & 31. For tests and tools @param {Uint32Array | Int32Array} [out] */
    words(out = new Int32Array(w * h)) { for (let y = 0; y < h; y++) out.set(G.subarray((y + 1) * S + 1, (y + 1) * S + 1 + w), y * w); return out; },
    /** a byte a cell, what it shows (what the GPU gets) */
    get picture() { return picture; },
    /** a byte for every column of 16 cells: how much liquid falls through it, 128 = a cell a tick (the GPU gets this too) */
    get falls() { return fall; },

    /** Fill a world rect; returns the cells set. `only`: just what is one of these now (a name or several; absent: all).
     *  @param {number} x @param {number} y @param {number} rw @param {number} rh @param {string | number} m @param {any} [only] */
    fill(x, y, rw, rh, m, only) { const q = id(m); return lay(x, y, rw, rh, false, q, bitsOf(only, q, ALL), 1); },
    /** The same for a disc of radius r, in `share` of its cells (0..1). @param {number} x @param {number} y @param {number} r @param {string | number} m @param {any} [only] @param {number} [share] */
    paint(x, y, r, m, only, share = 1) { const q = id(m); return lay(x - r, y - r, 2 * r + 1, 2 * r + 1, true, q, bitsOf(only, q, ALL), share); },
    /** Dig a disc out; returns the cells taken. @param {number} x @param {number} y @param {number} r @param {any} [only] */
    dig(x, y, r, only) { return lay(x - r, y - r, 2 * r + 1, 2 * r + 1, true, EMPTY, bitsOf(only, EMPTY, ALL), 1); },
    /** Warm a disc by d (-255 .. 255; everything left alone is 32): frost, a torch. @param {number} x @param {number} y @param {number} r @param {number} d */
heat(x, y, r, d) { lay(x - r, y - r, 2 * r + 1, 2 * r + 1, true, -1, 0, d); },
    /** A blast that reaches r px: throws what is loose, breaks what is not tough. It leaves m in its middle ('fire'); one that
     *  kindles lights what burns and heats the rest; null: it only throws. @param {number} x @param {number} y @param {number} r @param {string | number | null} [m] */
    blast(x, y, r, m = 'fire') { rev++; salt = saltNow() ^ (HD[2] += 977); burst(cellX(x), cellY(y), Math.round(r / cs), m === null ? EMPTY : id(m)); },
    /**
     * A steady pour into a world rect, every tick until `.on` is false: put (a material), rate (share of the cells a tick,
     * 0.3), only (into what: air), vx, vy, spread px/s (thrown: a jet, an eruption). @param {Partial<MatterSource>} q @returns {MatterSource}
     */
    source(q) {
      SOURCE_OPTIONS(q);
      const s = /** @type {any} */ ({ x: 0, y: 0, w: cs, h: cs, put: 'sand', rate: 0.3, only: undefined, vx: 0, vy: 0, spread: 0, on: true, ...q, m: 0, bits: 0, remove() { const i = sources.indexOf(s); if (i >= 0) sources.splice(i, 1); } });
      s.m = id(s.put); s.bits = bitsOf(s.only, s.m, LIGHT);
      sources.push(s);
      return s;
    },
    /** The opposite: takes `only` (absent: everything) out of a rect, `rate` of it a tick (1). @param {{ x: number, y: number, w: number, h: number, only?: any, rate?: number }} q */
    drain(q) { DRAIN_OPTIONS(q); return kit.source({ rate: 1, ...q, put: EMPTY, only: q.only ?? T.names.filter((n, m) => n && m !== EMPTY && m !== WALL) }); },
    /** Somebody stands here for this tick (createLife does it for life.actor). @param {number} x @param {number} y @param {number} bw @param {number} bh @param {number} [vx] px/s @param {number} [vy] */
    body(x, y, bw, bh, vx = 0, vy = 0) { if (nMine >= ROOM) return; const q = nMine++ * 6; mine[q] = x; mine[q + 1] = y; mine[q + 2] = bw; mine[q + 3] = bh; mine[q + 4] = vx; mine[q + 5] = vy; },
    /** What touched something in this tick becomes matter: absorb(ps, { [DROP]: 'water', [EMBER]: 'fire' }), types with report: true.
     *  @param {import('../core/plugs.js').Touched} ps @param {Record<number, string | number>} map by its `touchedBy` */
    absorb(ps, map) {
      rev++;
      for (let n = 0; n < ps.touched; n++) {
        const m = map[ps.touchedBy[n]];
        if (m === undefined) continue;
        const x = cellX(ps.touches[n * 4]);
        for (let y = cellY(ps.touches[n * 4 + 1]), k = 0, bits = bitsOf(null, id(m), LIGHT); k < 3; k++, y--) if (x >= 1 && x <= w && y >= 1 && y <= h && (bits >>> (G[y * S + x] & 31)) & 1) { place(y * S + x, x, y, id(m), hash3(x, y, HD[0] + n)); if (y < h && (LIQUIDS >>> (G[(y + 1) * S + x] & 31)) & 1) ring(x, y + 1); break; }
      }
    },

    // ---- what gameplay asks: always about the tick that just ran. Outside the region: nothing there
    /** The material at a world px, 0..31 (MATTER). */
    at(/** @type {number} */ x, /** @type {number} */ y) { return at(x, y) & 31; },
    /** Its temperature, 0..255; 32 when left alone. */
    tempAt(/** @type {number} */ x, /** @type {number} */ y) { return (at(x, y) >>> 8) & 255; },
    /** Is there ground: rock, ice, wood, and grains that lie still? A grain on its way down is not in the way. */
    solidAt(/** @type {number} */ x, /** @type {number} */ y) { const v = at(x, y), m = v & 31; return ((FIRM >>> m) & 1) === 1 && !(kind[m] === GRAINS && v & REST); },
    /** Is there a liquid (lava is none)? */
    waterAt(/** @type {number} */ x, /** @type {number} */ y) { return ((WET >>> (at(x, y) & 31)) & 1) === 1; },
    /** What is seen at a px of the screen stands in which cell? The y of it (its x is the same), NaN where there is only air
     *  or gas. Without `above` that is y itself. @param {number} x @param {number} y */
    seenAt(x, y) {
      const F = ABOVE.front, k = slabAt(stood, x, y, ABOVE, X, X + PW - 1);
      if (k < 0) return NaN;
      let v = y - F + k;
      if (PONDS) {
        if (damp) findPonds();
        // before and behind a pond one sees the heap: the one under it, then
        const c = cellX(x) - 1, q = c * 4;
        let r = cellY(v) - 1;
        if (r > ponds[q] - 20 && r < ponds[q + 1] && ponds[q + 3] < 4096 * (k < F ? 1 - k / F : (k - F) / Math.max(1, ABOVE.back))) for (; r < h - 1 && body[picture[r * w + c]] === 1; r++) v += cs;
      }
      return v;
    },
    /** Does it hurt to be there: lava, fire, acid, a thing on fire? */
    hazardAt(/** @type {number} */ x, /** @type {number} */ y) { const v = at(x, y); return ((HARMS >>> (v & 31)) & 1) === 1 || (v & LIT) !== 0; },
    /** What a world rect holds, a bit a material: (holds(...) >> MATTER.LAVA) & 1. */
    holds(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ rw, /** @type {number} */ rh) {
      let b = 0;
      for (let q = Math.max(1, cellY(y)), y1 = Math.min(h, cellY(y + rh - 1)); q <= y1; q++) for (let a = Math.max(1, cellX(x)), x1 = Math.min(w, cellX(x + rw - 1)); a <= x1; a++) b |= 1 << (G[q * S + a] & 31);
      return b;
    },
    rectSolid(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ rw, /** @type {number} */ rh) {
      for (let b = y + rh - 1; b >= y; b--) for (let a = x; a < x + rw; a++) if (kit.solidAt(a, b)) { foot = b; return true; }
      return false;
    },
    /** dy / dx of the ground the last rectSolid() found (+ = down to the right) */
    slopeAt(/** @type {number} */ x) { return (surface(x + 2) - surface(x - 2)) / 4; },
    material: 0,
    /** Cells of a material, those in the air included. @param {string | number} m */
    countOf(m) {
      if (censusOf !== rev) {
        censusOf = rev; census.fill(0);
        for (let y = 1; y <= h; y++) for (let x = 1, i = y * S + 1; x <= w; x++, i++) census[G[i] & 31]++;
        for (let q = 0; q < HD[1]; q++) census[FW[q] & 31]++;
      }
      return census[id(m)];
    },

    /** One tick of 1/60 s. In a loop (createLife({ loop })) it stands still: createStitch steps it. @param {number} dt @param {any} [ctx] */
    update(dt, ctx) {
      if (!(dt > 0)) return;
      if (ctx && ctx.v && ctx.v[CLOOP] > 0) {
        if (!kit.stitched && !warned) { warned = true; console.warn('[pixelcore] createMatter: it is simulated, so in a seamless loop it stands still. Add it to createStitch({ T }) (core/stitch.js), which steps it and closes the loop.'); }
        return;
      }
      tick(ctx);
      rev++;
      kit.stat[0] = moved; kit.stat[1] = pushed ? 1 : 0;
      const n = nNews;                                                 // (what onBlast sets off itself is told in the next tick)
      if (!quiet) for (let b = 0; b < n * 3; b += 3) {
        const x = X + (news[b] - 0.5) * cs, y = Y + (news[b + 1] - 0.5) * cs, r = news[b + 2] * cs;
        if (!kit.stitched && ctx && ctx.dist) ctx.dist.add(x - r, y - r, 2 * r, 2 * r, 0, 160, 2, D_IMPACT);
        if (o.onBlast) o.onBlast(Math.round(x), Math.round(y), Math.round(r));
      }
      if (n) { news.copyWithin(0, n * 3, nNews * 3); nNews -= n; }
      live();
      flush();
    },
    /** (life.lights: a renderer not given at creation is taken from here) @param {any} r */
    sync(r) { if (!layer) { attach(r); if (layer) layer.touch(); } },
    /** What lies in a liquid that is `clear`. createLife does it; without one: call it each frame. @type {((fx: any) => void) | undefined} */
    drawFx: veils.length ? (fx) => {
      if (!layer) return;
      if (stale) findRuns();
      for (let s = 0; s < veils.length * 4; s++) {
        const q = veils[s >> 2];
        let on = false;
        for (let i = 0; i < nRuns * 5; i += 5) if (runs[i + 4] === s) {
          if (!on) { fx.style(q.style); on = true; }
          fx.rect(X + runs[i] * cs, Y + SB[0] + runs[i + 1] * cs, (runs[i + 2] - runs[i]) * cs, (runs[i + 3] - runs[i + 1]) * cs, q.color, q.alpha[(s & 3) + 1]);
        }
      }
      fx.style(DRY);
    } : undefined,
    /** The light of what glows, and the flash of a blast. Without createLife: call it each frame. @param {any} r */
    lights(r) {
      if (!layer) kit.sync(r);
      if (!glow || (kit.plane && kit.plane.behind)) return 0;
      let n = 0;
      for (let b = 0; b < NL * 3; b += 3) if (lit[b + 2] > 0) { LAMP.color = HUES[(b / (NB * 3)) | 0]; LAMP.x = X + (Math.round(lit[b]) - 1) * cs + (cs >> 1); LAMP.y = Y + (Math.round(lit[b + 1]) - 1) * cs + (cs >> 1); LAMP.intensity = /** @type {number} */ (glow.power) * lit[b + 2]; r.addLight(LAMP); n++; }
      for (let b = NL * 3; b < RUNG; b += 5) if (lit[b + 3] > 0 && !(r.lightsFree < 1)) { FLASH.color = HUES[hue[lit[b + 4]]]; FLASH.x = X + (lit[b] - 1) * cs + (cs >> 1); FLASH.y = Y + (lit[b + 1] - 1) * cs + (cs >> 1); FLASH.radius = lit[b + 2] * cs * 4; FLASH.intensity = 3 * lit[b + 3]; r.addLight(FLASH); n++; }
      return n;
    },
    /** Empty but for the px of the layer, which come back; tick 0. The sources stay. */
    reset() { BYTES.set(/** @type {Uint8Array} */ (begin)); HD[1] = 0; rouse(); live(); flush(); },
    /** Take its layer off the renderer and give the baked layer its px back. Call it when the scene goes. */
    dispose() {
      if (there) { for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) if (there[p] > 1) { ink(p, x, y, true); mark(x, y, x, y); } sendArt(); }
      if (layer) { layer.remove(); layer = null; }
      U = null;
    },

    // ---- createStitch (core/stitch.js)
    stitched: false,
    /** ticks of the loop it is in (createStitch) */
    set loopTicks(/** @type {number} */ n) { turnOf = Math.max(1, n / 6 / Math.max(1, Math.round(n / 480))); round = roundIn(n); },
    get quiet() { return quiet; },
    set quiet(on) { quiet = on; },
    /** seconds until the gases there are now are gone */
    settle: T.rows.reduce((a, r) => Math.max(a, r && r.life ? (r.life[0] + r.life[1]) / 60 : 0), 0),
    stateBytes: BYTES.length,
    save(/** @type {Uint8Array} */ u8) { u8.set(BYTES); },
    load(/** @type {Uint8Array} */ u8) { BYTES.set(u8); rouse(); live(); flush(true); },
    /** draw the random numbers of tick n of a loop from now on @param {number} n */
    reseed(n) { if (n < HD[0]) WAY.fill(0); HD[0] = n; },
    drawBytes: w * h + drawnB.length,
    saveDrawn(/** @type {Uint8Array} */ u8) { refresh(); u8.set(shown); lightsNow(drawnF); u8.set(drawnB, w * h); },
    /** Show the live cells where the ordered threshold is under `level`, the saved ones elsewhere; gameplay keeps the live ones.
     *  @param {Uint8Array} tail @param {number} level @param {{ cell: number, turn: number }} [q] */
    blendDrawn(tail, level, q) {
      refresh();
      if (level >= 1) { if (picture !== shown) { picture = shown; stale = damp = true; if (inked) for (let c = 0; c < NK; c++) if (inked[c]) showArt(c % K, (c / K) | 0, shown); } live(); sendArt(); lo = 0; hi = h; if (layer) layer.touch(); return; }
      const cell = q ? q.cell : 2, turn = q ? q.turn : 0;
      if (!order || orderKey !== cell * 64 + turn) { order = order ?? new Uint8Array(w * h); orderKey = cell * 64 + turn; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) order[i] = (stitchPick(x * cs, y * cs, cell, turn) * 64) | 0; }
      const M = mixed = mixed ?? new Uint8Array(w * h), l = level * 64 - 0.5;
      for (let i = 0; i < M.length; i++) M[i] = order[i] < l ? shown[i] : tail[i];
      picture = M; lo = 0; hi = h; stale = damp = true;
      if (inked) for (let c = 0; c < NK; c++) if (inked[c]) showArt(c % K, (c / K) | 0, M);
      sendArt();
      // each light goes from what it was to what it is
      lightsNow(lit); for (let i = 0; i < drawnB.length; i++) drawnB[i] = tail[w * h + i];
      for (let b = 0; b < NL * 3; b += 3) {
        const a = drawnF[b + 2], c = lit[b + 2], s = c > 0 ? (a > 0 ? level : 1) : 0;
        lit[b] = drawnF[b] + (lit[b] - drawnF[b]) * s; lit[b + 1] = drawnF[b + 1] + (lit[b + 1] - drawnF[b + 1]) * s; lit[b + 2] = a + (c - a) * level;
      }
      if (level < 0.5) litRings.set(drawnRings);
      for (let b = NL * 3; b < RUNG; b += 5) if (drawnF[b + 3] * (1 - level) > lit[b + 3] * level) { for (let k = 0; k < 5; k++) lit[b + k] = drawnF[b + k]; lit[b + 3] *= 1 - level; } else lit[b + 3] *= level;
      kit.lit = true;
      if (layer) layer.touch();
    },
    /** the kinds diffDrawn counts one by one */
    drawnKinds: T.names.filter((n, m) => n && m !== EMPTY && m !== WALL),
    /** For createStitch's report: cells drawn in either, those that show another material or glow, how many more b holds; then
     *  each kind's cells in a and in b. @param {Uint8Array} a @param {Uint8Array} b @param {Float64Array} out */
    diffDrawn(a, b, out) {
      for (let i = 0; i < w * h; i++) {
        const p = kinds[a[i]], q = kinds[b[i]];
        if (p) out[1 + p * 2]++;
        if (q) out[2 + q * 2]++;
        if (p === 0 && q === 0) continue;
        out[0]++;
        if (p !== q || (a[i] !== b[i] && flares[a[i]])) out[1]++;
        if (p === 0) out[2]++; else if (q === 0) out[2]--;
      }
    },
  };
  /** code → its place in drawnKinds, from 1 on; 0 = nothing of ours */
  const kinds = Uint8Array.from(whose, (m) => (m ? kit.drawnKinds.indexOf(T.names[m]) + 1 : 0));
  /** the lights are those of the simulation */
  function live() { lightsNow(lit); let any = false; for (let b = 2; b < NL * 3; b += 3) if (lit[b] > 0) any = true; for (let b = NL * 3 + 3; b < RUNG; b += 5) if (lit[b] > 0) any = true; kit.lit = any; }

  if (L) {
    const A = L.albedo, V = L.aux, M = L.mat ?? null, as = o.as ?? 'stone';
    if (!A || !V) throw new Error('createMatter: the layer has no px arrays (setLayers must keep them: { keep: [name] })');
    if (gx0 < 0 || gy0 < 0 || gx0 + PW > LW || gy0 + PH > LH) throw new Error('createMatter: the region must lie inside the layer');
    there = new Uint8Array(w * h); inked = new Uint8Array(NK);
    kept = [new Uint8Array(PW * PH * 4), new Uint8Array(PW * PH * 4)];
    if (M) kept.push(new Uint8Array(PW * PH * 2));
    for (let y = 0; y < PH; y++) for (let q = 0; q < kept.length; q++) { const n = q < 2 ? 4 : 2, p = ((gy0 + y) * LW + gx0) * n; kept[q].set((q === 0 ? A : q === 1 ? V : M).subarray(p, p + PW * n), y * PW * n); }
    for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
      /** @type {number | string | null} */ let m = null;
      for (let j = 0; j < cs && m === null; j++) for (let i = 0; i < cs && m === null; i++) {
        const a = ((gy0 + y * cs + j) * LW + gx0 + x * cs + i) * 4;
        if (V[a] !== 0) m = typeof as === 'function' ? as(X + x * cs + i, Y + y * cs + j) : A[a + 3] >= 128 ? as : null;
      }
      if (m === null) continue;
      const n = id(m), i = (y + 1) * S + 1 + x, c = chunk(x + 1, y + 1);
      G[i] = make(n, x + 1, y + 1, hash3(x, y, seed), 0) | (kind[n] === SOLID ? OWN : 0);
      if (n === EMPTY) G[i] = EMPTY_CELL;
      there[p] = 1; inked[c] = 1;
    }
  }
  /** the state everything began with, for reset() */
  const begin = BYTES.slice();
  onPlane(kit, o.plane);
  const zb = kit.plane ? kit.plane.zb : zToByte(o.z ?? DEPTH.Z.SURFACE);
  if (o.renderer) attach(o.renderer);
  rouse(); flush();
  return kit;
}

const MATTER_FS = /* glsl */`#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp usampler2D;
uniform usampler2D u_cells;   // what each cell shows
uniform usampler2D u_looks;   // 256 x 2: class, material, shade, glow; of what material it is, whatever it shows
uniform usampler2D u_forms;   // 32 x 3: shades by place; the material's light props, its occluder byte, its kind; the rows where a liquid's shades change, px it simmers + 16 when the rows are its own + 32 when it is seen through
uniform sampler2D u_pal;      // 8 x 32: shade 0 dark .. 7 light, material
uniform usampler2D u_ponds;   // of each column: the level of the pond in it + 1 (0: none), the row under it, twice the columns to its nearer end (+ 1: the right one), how far it reaches toward the viewer (4096: all the way)
uniform usampler2D u_falls;   // a row for 16 cells: how much liquid falls through each column, 128 = a cell a tick
uniform ivec2 u_run;          // how far the marks in it have come down; after how many cells they come round
uniform ivec3 u_size;         // cells across and down, px a cell
uniform vec2 u_z;             // depth; that of what is in the air: right in front of the back wall, so that a grain drags no shadow
uniform ivec4 u_above;        // a slab seen from above: px its front face is lower, its far edge higher, its sides come in, its heaps are round
uniform ivec4 u_rings[${RINGS}];   // where something fell into a liquid: cell, ticks since then (0: none), how far its ring gets
uniform int u_extras;         // 1 more than one liquid is there, 2 one that is on fire, 4 a ring, 8 a pond
uniform int u_beat;           // sixths of a tick, and the share of a turn that what simmers has done
uniform float u_turn;
layout(location = 0) out vec4 o_albedo;
layout(location = 1) out vec4 o_aux;
layout(location = 2) out vec4 o_mat;
const uint LAYER = 1u, LOOSE = 2u, RUNS = 3u, MELT = 4u, CLOUD = 5u, BLAZE = 6u, MASS = 7u, HOT = 8u, EMBER = 9u;
const ivec2 NEAR[13] = ivec2[13](ivec2(0), ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1), ivec2(1, 1), ivec2(-1, 1), ivec2(1, -1), ivec2(-1, -1), ivec2(2, 0), ivec2(-2, 0), ivec2(0, 2), ivec2(0, -2));
uvec4 at(ivec2 p) { return texelFetch(u_looks, ivec2(int(texelFetch(u_cells, clamp(p, ivec2(0), u_size.xy - 1), 0).r), 0), 0); }
ivec4 form(uint m, int row) { return ivec4(texelFetch(u_forms, ivec2(int(m), row), 0)); }
bool gap(uint k) { return k == 0u || k == CLOUD || k == BLAZE; }
/** the tone 0 .. 3 of a cell of a liquid that is not falling, else -1 */
int tone(uvec4 c) { return c.r == RUNS && c.b < 4u ? int(c.b) : c.r == MELT && c.b > 1u && c.b < 6u ? int(c.b) - 2 : -1; }
/** a liquid on its way down */
bool falls(uvec4 c) { return (c.r == RUNS || c.r == MELT) && tone(c) < 0 && !(c.r == MELT && c.b < 2u); }
/** how much comes down at p: it changes evenly from one row to the next, and is the most of three columns */
float pours(ivec2 p) {
  float y = (float(p.y) + 0.5) / 16.0 - 0.5, n = 0.0;
  int a = int(floor(y)), hi = textureSize(u_falls, 0).y - 1;
  for (int i = -1; i < 2; i++) {
    int x = clamp(p.x + i, 0, u_size.x - 1);
    n = max(n, mix(float(texelFetch(u_falls, ivec2(x, clamp(a, 0, hi)), 0).r), float(texelFetch(u_falls, ivec2(x, clamp(a + 1, 0, hi)), 0).r), y - float(a)));
  }
  return n;
}
uint chance(int a, int b) { uint h = uint(a) * 0x27D4EB2Du ^ uint(b) * 0x165667B1u; h = (h ^ (h >> 15)) * 0x2C1B3C6Du; return h ^ (h >> 12); }
bool same(uvec4 q, uvec4 c) { return q.r == c.r && q.g == c.g; }
float firm(ivec2 p) { uint k = at(p).r; return k == LAYER || k >= MASS ? 1.0 : 0.0; }
float rnd(ivec3 v) {
  uint h = uint(v.x) * 0x27D4EB2Du ^ uint(v.y) * 0x165667B1u ^ uint(v.z) * 0x9E3779B1u;
  h = (h ^ (h >> 15)) * 0x2C1B3C6Du; h = (h ^ (h >> 12)) * 0x297A2D39u;
  return float((h ^ (h >> 15)) & 4095u) / 4096.0;
}
/** soft patches, 0 .. 1 */
float soft(vec2 p, int s) {
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rnd(ivec3(i, s)), rnd(ivec3(i + ivec2(1, 0), s)), f.x), mix(rnd(ivec3(i + ivec2(0, 1), s)), rnd(ivec3(i + 1, s)), f.x), f.y);
}
/** where the pattern of a liquid that simmers is read: each place goes round in a small circle, with a phase of its own */
ivec2 wander(ivec2 p, uint m) {
  int a = form(m, 2).a & 15;
  if (a == 0) return p;
  float w = 6.2831853 * (u_turn + 0.5 * soft(vec2(p) * 0.03, 7 + int(m)));   // (more of a turn from place to place would tear it into hairs)
  return p + ivec2(round(vec2(cos(w), 0.7 * sin(w)) * float(a)));
}
/** the tone that shows in cell p, when it is of the same liquid as c, else -1: what simmers is read a little way off */
int seen(ivec2 p, uvec4 c) {
  uvec4 q = at(p), o = at(wander(p, c.g));
  return q.g != c.g ? -1 : o.g == c.g && tone(o) >= 0 ? tone(o) : tone(q);
}
/** How far the border under a depth of \`gap\` rows strays from its row in column x: a slow wave that drifts, up to two thirds of that depth and
 *  six cells at most. A border of one row holds still: that is the line of light at the surface */
int stray(int x, int gap, int s) {
  float w = 6.2831853 * u_turn, a = min(6.0, 0.7 * float(gap - 1));
  if (a <= 0.0) return 0;
  vec2 o = 0.7 * vec2(cos(w), sin(w));
  float n = 3.0 * soft(vec2(float(x) * 0.04, 0.0) + o, s) + 1.4 * soft(vec2(float(x) * 0.14, 0.0) - o, s + 40) - 2.2;
  return int(floor(a * clamp(n, -1.0, 1.0) + 0.5));
}
/** 0 nothing that stands (air, gas, what is in flight) · 1 a liquid · 2 a solid, a heap · 3 the scene's own rock */
int stands(uvec4 c) { return c.r == LAYER ? 3 : gap(c.r) || c.r == LOOSE || falls(c) ? 0 : c.r == RUNS || c.r == MELT || c.r == EMBER ? 1 : 2; }
/** what cell p shows, by its number */
uint code(ivec2 p) { return texelFetch(u_cells, clamp(p, ivec2(0), u_size.xy - 1), 0).r; }
/** Of what a cell of a liquid is, on fire or not: the material, the first of its eight codes, its code on fire (one of the eight: it
 *  does not burn). kin(): is cell p of that liquid? */
uvec4 who(ivec2 p) { return texelFetch(u_looks, ivec2(int(code(p)), 1), 0); }
bool kin(ivec2 p, uvec4 me) { uint c = code(p); return c - me.g < 8u || c == me.b; }
/** What stands in cell p, which shows c: as stands(), but a cell of a liquid that has just come down and lies on something is part
 *  of what lies there, unless a fall comes down on it */
int lies(ivec2 p, uvec4 c) { int n = stands(c); return n == 0 && falls(c) && stands(at(p + ivec2(0, 1))) > 0 && pours(p) < 3.0 ? 1 : n; }
/** A film is a liquid nine cells deep at most that lies flat on something, another liquid or a floor. How many columns are there
 *  from cell p to its edge, on the left and on the right? 99: none within \`far\`, a bank, a ledge, or it is no film */
ivec2 rims(ivec2 p, int far) {
  ivec2 r = ivec2(99);
  uvec4 me = who(p);
  int n = 1;
  while (n < 10 && kin(p + ivec2(0, n), me)) n++;
  if (n > 9) return r;
  for (int e = -1; e < 2; e += 2) {
    ivec2 q = p;
    for (int i = 1, miss = 0; i <= far; i++) {
      q.x += e;
      // (it follows the film up and down)
      int o = kin(q, me) ? 0 : kin(q - ivec2(0, 1), me) ? -1 : kin(q + ivec2(0, 1), me) ? 1 : kin(q - ivec2(0, 2), me) ? -2 : kin(q + ivec2(0, 2), me) ? 2 : 9;
      if (o < 9) { q.y += o; miss = 0; continue; }
      if (stands(at(q)) > 1 || (stands(at(q + ivec2(0, 1))) == 0 && stands(at(q + ivec2(0, n))) == 0 && stands(at(q + ivec2(0, n + 1))) == 0)) break;
      if (++miss < 4) continue;
      // (it lies level out to there; the shallow end of a pool on a sloping bank is no edge)
      ivec2 z = q - ivec2(4 * e, 0);
      int c = 0;
      while (c < 12 && kin(z + ivec2(0, c), me)) c++;
      if (abs(z.y + c - p.y - n) < 3) { if (e < 0) r.x = i - 3; else r.y = i - 3; }
      break;
    }
  }
  return r;
}
/** Does a ring run over the surface here, \`back\` cells behind the middle? 0 no, 1 one that fades, 2 a fresh one, -1 the hollow
 *  inside one */
int ringed(ivec2 p, float back) {
  int n = 0;
  if ((u_extras & 4) != 0) for (int i = 0; i < ${RINGS}; i++) {
    ivec4 g = u_rings[i];
    if (g.z == 0 || abs(g.y - 1 - p.y) > 4) continue;
    vec2 v = vec2(float(p.x - g.x + 1), back);
    float old = float(g.z) * 0.4 / float(g.w), wide = 0.55 * (abs(v.x) + 2.2 * abs(v.y)) / max(length(v), 0.1), d = length(v) - float(g.z) * 0.4;
    // (whole when it is fresh, then arcs of an eighth of a turn, fewer and fewer)
    if (d > wide || d < -3.0 * wide || rnd(ivec3(int(floor(atan(v.y, v.x) * 1.2732 + 8.0)), i, g.x)) < old * 1.1 - 0.35) continue;
    if (d > -wide) n = max(n, old < 0.55 ? 2 : 1); else if (n == 0) n = -1;
  }
  return n;
}
/** A liquid in cell p, which shows c, \`more\` rows deeper than that, where so much comes down: its shade; 1 at its surface, 2 in
 *  the air. A fall: lanes two or three cells wide, in each marks 14 long that come down with it, a step lighter or darker than
 *  the body, a few two; its border is lighter, and a lane goes on into the pool to a depth of its own. A body: its surface, what
 *  is just under it, the middle, the deep part, streaked by the tone of its cells. Holes that come up through a fall are no surface */
ivec2 liquid(ivec2 p, uvec4 c, int more, float pour) {
  ivec4 f = form(c.g, 0), rows = form(c.g, 2);
  int s = int(c.b), melt = c.r == MELT ? 1 : 0, air = form(c.g, 1).a - 1;   // (the shade it has in the air, -1: none of its own)
  int lane = p.x * 2 / 5;
  if (pour > 3.0 + float(chance(lane, 3) % 20u)) {
    int y = p.y - u_run.x + int(chance(lane, 7) % 97u), h = int(chance(lane, (y - u_run.y * int(floor(float(y) / float(u_run.y)))) / 14 + 11) % 16u);
    bool side = pours(p - ivec2(3, 0)) < 2.0 || pours(p + ivec2(3, 0)) < 2.0;
    return ivec2((air < 0 ? f.z + melt : air) + (h < 5 ? -1 : h < 9 ? 0 : h < 15 ? 1 : 2) + (side && h > 8 && h < 15 ? 1 : 0), 2);
  }
  // (rows of its own: their edges waver with the tone, so the count goes on by as much as a tone may take off)
  bool own = (rows.a & 16) != 0;
  int over = 0, under = 0, open = pour > 4.0 ? 4 : 0, last = rows.z + 6 + (own ? 3 * rows.z / 14 : 0);
  for (int i = 1, miss = 0; i <= last; i++) { if (same(at(p - ivec2(0, i)), c)) { over = i; miss = 0; } else if (++miss > open) break; }
  for (int i = 1, miss = 0; i < 4; i++) { if (same(at(p + ivec2(0, i)), c)) { under = i; miss = 0; } else if (++miss > open / 2) break; }
  if (falls(c) && over + under == 0) return ivec2((air < 0 ? f.y : air) + (c.b == 7u ? 1 : c.b == 4u ? -1 : 0), 2);   // a drop
  over += more;
  if ((rows.a & 32) != 0 && over > 0) return ivec2(-1, 0);          // (seen through: drawFx tints what shows here)
  // a tone that stands alone gives way to those round it: marks are two cells at least
  int t = tone(c), kin = 0, sum = 0, all = 0;
  if (t >= 0) {
    t = seen(p, c);
    for (int i = 1; i < 5; i++) { int u = seen(p + NEAR[i], c); if (u >= 0) { all++; sum += u; if (u == t) kin++; } }
    if (all > 1 && kin < 2) t = (sum + all / 2) / all;
  } else if (falls(c)) t = melt == 1 ? s - 5 : s - 4;                 // (it came down in this tick, and is in the body)
  int deep = own && over > 0 && t >= 0 ? max(1, over + (3 - 2 * t) * rows.z / 14) : over;
  int border = int(c.g) * 3 + 50;
  int base = deep < rows.x + stray(p.x, rows.x, border) ? f.x : deep < rows.y + stray(p.x, rows.y - rows.x, border + 1) ? f.y : deep < rows.z + stray(p.x, rows.z - rows.y, border + 2) ? f.z : f.w;
  if (melt == 1) s = s < 2 ? 1 + s : over < 2 ? base : t == 3 ? (own ? min(7, base + 2) : 6) : t == 2 ? (own ? min(7, base + 1) : 5) : base - (t == 0 ? 1 : 0);
  else if (over + under < 3) s = over > 0 ? f.z + (t == 3 ? 1 : 0) : t == 3 ? f.x : f.y;   // a film has glints, not a line of light
  else s = base + (over > 0 && t == 3 ? 1 : 0);
  return ivec2(s, over == 0 ? 1 : 0);
}
/** how bright a melt of shade s is itself */
float heat(int s) { return s > 4 ? 1.0 : s == 4 ? 115.0 / 150.0 : s == 3 ? 95.0 / 150.0 : 0.4; }
/** Flames and clouds at p: a cell is as wide as it is young, five px, then two, then one, and what is close together is one shape.
 *  Material, shade, 1 for flames, glow; shade -1: none here */
ivec4 gases(ivec2 p, out vec2 n) {
  float fire = 0.0, thick = 0.0; vec2 g = vec2(0.0); uvec4 near = uvec4(0u); uint m = 0u, c = at(p).r;
  n = vec2(0.0);
  for (int i = 0; i < 13; i++) {
    uvec4 q = at(p + NEAR[i]);
    float a = i == 0 ? 3.0 : i < 5 ? 2.0 : 1.0;
    if (q.r == BLAZE) { fire += a * (0.4 + 0.2 * float(q.b)); if (near.r == 0u) near = q; }
    else if (q.r == CLOUD && (q.b > 1u || i == 0 || (q.b == 1u && (i == 1 || i == 3 || i == 5)))) { thick += a; g -= vec2(NEAR[i]) * a; if (m == 0u) m = q.g; }
  }
  if (c == BLAZE || fire > 1.9) return ivec4(near.g, fire < 1.5 ? 3 : fire < 3.0 ? 4 : fire < 5.0 ? 5 : fire < 8.0 ? 6 : 7, 1, near.a);   // (the flame nearest to it says in which colours)
  if (thick <= 0.9) return ivec4(0, -1, 0, 0);
  if (dot(g, g) > 4.0) n = normalize(g) * 0.55;
  return ivec4(m, thick < 3.5 ? 0 : thick < 9.0 ? 4 : 7, 0, at(p).r == CLOUD ? int(at(p).a) : 0);
}
void put(uint m, int s, float z, float emis, float occ, vec2 n) {
  if (emis > 0.0 && occ < 0.5) occ = 1.0 / 255.0;                  // (occluder byte 1: it glows, but gives the global light none)
  o_albedo = vec4(texelFetch(u_pal, ivec2(clamp(s, 0, 7), int(m)), 0).rgb, occ);
  o_aux = vec4(z, emis, (n * 127.0 + 128.0) / 255.0);
  o_mat = vec4(float(form(m, 1).r) / 255.0, 0.0, 0.0, 0.0);
}
/** the section itself, cell by cell; false: nothing is there */
bool section(ivec2 p) {
  uvec4 c = at(p);
  if (c.r == LAYER) return false;
  float pour = pours(p);
  if (gap(c.r) && pour > 1.0) {
    // the cells of a fall have gaps between them: they are closed
    uvec4 a = c, b = c;
    int i = 1, j = 1;
    for (; i < 8; i++) { a = at(p - ivec2(0, i)); if (!gap(a.r)) break; }
    if (a.r == RUNS || a.r == MELT) {
      for (; j < 8; j++) { b = at(p + ivec2(0, j)); if (!gap(b.r)) break; }
      if (same(a, b) && i + j < 9) c = a;
    }
  }
  uint k = c.r, m = c.g;
  int s = int(c.b);
  float emis = float(c.a) / 255.0, occ = 0.0;
  vec2 n = vec2(0.0);
  bool air = false;
  if (k == RUNS || k == MELT) {
    ivec2 l = liquid(p, c, 0, pour);
    if (l.x < 0) return false;
    s = l.x; air = l.y == 2 && falls(c) || (form(m, 2).a & 32) != 0;   // (a surface that is seen through drags no shadow either)
    if (l.y == 1 && k == RUNS) { ivec2 e = rims(p, 6); if (min(e.x, e.y) < 3) s = 7; }
    if (k == MELT) emis *= heat(s);
    if (l.y == 1) n = vec2(0.0, -0.8);
  } else if (gap(k)) {
    uvec4 u = at(p + ivec2(0, 1));
    if (u.r == RUNS && !falls(u) && pour < 3.0 && ringed(p + ivec2(0, 1), 0.0) > 0) { put(u.g, form(u.g, 0).x, u_z.x, float(u.a) / 255.0, 0.0, vec2(0.0, -0.8)); return true; }
    ivec4 g = gases(p, n);
    if (g.y < 0) return false;
    m = uint(g.x); s = g.y; emis = float(g.a) / 255.0; air = true;
  } else {
    // grains, rock, ice, wood: the side of a mass that faces out, one of eight directions
    float a = firm(p + ivec2(-1, -1)), b = firm(p + ivec2(0, -1)), d = firm(p + ivec2(1, -1)), e = firm(p + ivec2(-1, 0)), f = firm(p + ivec2(1, 0)),
          g = firm(p + ivec2(-1, 1)), h = firm(p + ivec2(0, 1)), l = firm(p + ivec2(1, 1));
    vec2 q = vec2((d + 2.0 * f + l) - (a + 2.0 * e + g), (g + 2.0 * h + l) - (a + 2.0 * b + d));
    if (k >= MASS && dot(q, q) > 1.0) { vec2 u = abs(q); n = -normalize(vec2(u.x > u.y * 0.42 ? sign(q.x) : 0.0, u.y > u.x * 0.42 ? sign(q.y) : 0.0)) * 0.72; }
    if (k == MASS && b < 0.5) s += form(m, 0).r;
    if (k == HOT) occ = 1.0; else if (k == MASS) occ = float(form(m, 1).g) / 255.0;
  }
  put(m, s, air || k == LOOSE ? u_z.y : u_z.x, emis, occ, n);
  return true;
}

// ---- the slab seen from above
/** A lump of grains on its way down, through the air or a liquid: it is thin, there is a gap under it, and it is narrow or the
 *  gap is large. (A heap that sinks has a gap under it too, a small one, and it is wide) */
bool aloft(ivec2 p) {
  int i = 1;
  while (i < 13 && stands(at(p + ivec2(0, i))) > 1) i++;
  if (i == 13) return false;
  bool l = false, r = false, all = true;
  for (int n = 1; n < 9; n++) { if (stands(at(p - ivec2(n, 0))) < 2) l = true; if (stands(at(p + ivec2(n, 0))) < 2) r = true; }
  for (int n = 1; n < 10; n++) if (stands(at(p + ivec2(0, i + n))) > 1) all = false;
  return all || (l && r);
}
/** the nearest cell of a film that lies on the liquid in cell p, up to three columns away on side e; p: there is none */
ivec2 beside(ivec2 p, uvec4 me, int e) {
  for (int i = 1; i < 4; i++) for (int j = -2; j < 2; j++) {
    ivec2 q = p + ivec2(e * i, j);
    uint c = code(q);
    if (c == 0u || c - me.g < 8u || c == me.b || lies(q, at(q)) != 1) continue;
    uvec4 it = who(q);
    int n = 1;
    while (n < 10 && kin(q + ivec2(0, n), it)) n++;
    if (kin(q + ivec2(0, n), me)) return q;
  }
  return p;
}
/** does the liquid in cell p lie on another one, less than ten cells deep? */
bool afloat(ivec2 p, uvec4 me) {
  if ((u_extras & 1) == 0) return false;
  int n = 1;
  while (n < 10 && kin(p + ivec2(0, n), me)) n++;
  return n < 10 && stands(at(p + ivec2(0, n))) == 1;
}
/** 1 where the surface in cell p is a cell higher than one within six columns: rain leaves its top row half full, and the pattern
 *  on a surface goes by the row under it. It shifts with a wave, not with every drop */
int loose(ivec2 p, bool melt) {
  uint first = who(p).g, calm = melt ? 6u : 4u;                       // (its first codes: those of a cell that does not fall)
  for (int i = 1; i < 7; i++) {
    ivec2 l = p - ivec2(i, 0), r = p + ivec2(i, 0);
    if ((code(l) - first >= calm && lies(l, at(l)) == 0) || (code(r) - first >= calm && lies(r, at(r)) == 0)) return 1;
  }
  return 0;
}
/** as many columns from its edge a film fills the depth of the slab */
int reaches() { return min(80, int(1.2 * float(u_above.x + u_above.y) / float(u_size.z)) + 1); }
/** How far inside the edge of a film is a place k px deep in the slab, in px; less than 0: the film does not get there. While it is
 *  small it is an oval, as deep as it is wide; its edge is uneven */
float inside(ivec2 r, int x, int k) {
  if (r.x > 90 && r.y > 90) return 99.0;
  int F = u_above.x, B = max(1, u_above.y);
  int far = reaches();
  float mid = 0.5 * float(F + B), a = 0.5 * float(min(r.x, far) + min(r.y, far)), u = 1.0 - float(min(r.x, r.y)) / a, v = k < F ? float(F - k) / float(F) : float(k - F) / float(B);
  return (min(1.1, 0.42 * a * float(u_size.z) / mid) * sqrt(1.0 - u * u) + 0.18 * (soft(vec2(x, k) * vec2(0.13, 0.12), 5) - 0.5) - v) * mid;
}
/** how far from the middle depth k is, 1: at the front, at the back · px by which a heap is lower there than in the middle */
float off(int k) { return k < u_above.x ? 1.0 - float(k) / float(u_above.x) : float(k - u_above.x) / float(max(u_above.y, 1)); }
int lower(int k) { float d = off(k); return int(float(u_above.w) * d * d + 0.5); }
/** How far from the middle a liquid reaches, px of depth: a pool all the way, a thread that runs down a slope is a thread */
int reach(ivec2 p) { int n = 0; for (int i = 0; i < 13; i++) if (stands(at(p + NEAR[i])) == 1) n++; return n < 6 ? 2 : n < 8 ? 6 : 99; }
/** a mark on a heap: two cells beside each other that are both dark, or both light */
int speck(ivec2 p, uint m) { ivec2 e = ivec2(p.x & ~1, p.y); uvec4 a = at(e), b = at(e + ivec2(1, 0)); return a.g != m || b.g != m || a.r != MASS || b.r != MASS ? 0 : a.b < 3u && b.b < 3u ? -1 : a.b > 5u && b.b > 5u ? 1 : 0; }
/** the row of the ground in column x, near row y */
int ground(int x, int y) { int v = y - 6; while (v < y + 7 && stands(at(ivec2(x, v))) < 2) v++; return v; }
/** flames of the row of them at depth k */
bool flames(ivec2 q, int k, int shift) {
  ivec2 p = ivec2(q.x + shift, q.y - u_above.x + k); vec2 n;
  if (p.y < 0 || p.x < 0 || p.x >= u_size.x * u_size.z || p.y >= u_size.y * u_size.z) return false;
  ivec4 g = gases(p / u_size.z, n);
  if (g.y < 0 || g.z == 0) return false;
  put(uint(g.x), g.y, u_z.x + ${SLAB_DEPTH} * float(k) / float(u_above.x + u_above.y), float(g.a) / 255.0, 0.0, n);
  return true;
}
/** How far inside the edge of a pond is a place k px deep in the slab, px; less than 0: there stands the heap */
float pond(ivec4 w, int x, int k) { return (float(w.w) / 4096.0 + 0.18 * (soft(vec2(x, k) * vec2(0.13, 0.12), 5) - 0.5) - off(k)) * 0.5 * float(u_above.x + u_above.y); }
/** the same for the liquid in cell p; 99: it is no pond */
float pondAt(ivec2 p, int x, int k) {
  if ((u_extras & 8) == 0) return 99.0;
  ivec4 w = ivec4(texelFetch(u_ponds, ivec2(p.x, 0), 0));
  return w.x > 0 && p.y > w.x - 20 && p.y < w.y ? pond(w, x, k) : 99.0;
}
/** Before and behind a pond the heap looks as it does beside it, in the mirror, down to the bed: the cell to show for cell p */
ivec2 beyond(ivec2 p, ivec4 w) {
  int d = w.z / 2, e = (w.z & 1) == 0 ? -1 : 1; ivec2 o = p + ivec2(e * (2 * d - 1), 0);
  for (int i = 0; i < 6 && stands(at(o)) != 2; i++) o = p + ivec2(e * d, i);
  return o;
}
/** Does a heap glow at cell p, k px deep? 1 as far toward the viewer as the liquid beside it that heats it, 0 farther, 2: there is no liquid */
int glows(ivec2 p, int x, int k) {
  int g = 2;
  for (int i = 0; i < 13; i++) { ivec2 t = p + NEAR[i]; if (stands(at(t)) == 1) { g = 0; if (pondAt(t, x, k) >= 0.0 && abs(k - u_above.x) <= reach(t) * u_size.z) return 1; } }
  return g;
}
void slab(ivec2 q) {
  int F = u_above.x, D = F + u_above.y, W = u_size.x * u_size.z, H = u_size.y * u_size.z, hit = D + 1, what = 0, more = 0;
  bool through = false; uint film = 0u; ivec2 ends = ivec2(99); float edge = 99.0, pit = 99.0; int wall = 0; bool heap = false, crest = false;   // (heap: what stands round a pond; crest: its edge toward the viewer)
  uvec4 c = uvec4(0u); ivec2 r = ivec2(0);
  for (int k = 0; k <= D; k++) {
    int side = u_above.z * k / D, y = q.y - F + k;
    if (q.x < side || q.x > W - 1 - side) break;
    if (y < 0) continue;
    if (y >= H) { hit = k; what = 3; break; }
    ivec2 p = ivec2(q.x, y) / u_size.z; uvec4 a = at(p); int b = lies(p, a); more = 0;
    if (b == 0 || (b == 2 && form(a.g, 1).b == 1 && aloft(p))) continue;
    if (b == 1 || (b == 2 && (u_extras & 8) != 0)) {
      float e0 = pondAt(p, q.x, k); ivec4 w = e0 < 0.0 ? ivec4(texelFetch(u_ponds, ivec2(p.x, 0), 0)) : ivec4(0);
      if (b == 1) pit = e0;
      if (e0 < 0.0 && (b == 1 || (w.z > 0 && p.y >= w.x))) {
        // round a pond stands the heap: at the shore as high as the pond is, from there it falls toward the front and the back
        float far = -e0 / (0.5 * float(u_above.x + u_above.y)), t = far / max(0.05, 1.0 - off(k) + far);
        int rim = (w.x - 1) * u_size.z + int(float(u_above.w) * t * t + 0.5);
        if (y < rim) continue;
        ivec2 o = beyond(p, w);
        if (stands(at(o)) == 2) { hit = k; what = 2; c = at(o); r = o; heap = true; crest = y == rim; break; }
      }
    }
    if (b == 2 && u_above.w > 0) {                                 // a heap is round: here it is what the middle is so much higher up
      int l = lower(k); ivec2 o = ivec2(q.x, max(0, y - l)) / u_size.z; uvec4 e = at(o); int g = stands(e);
      if (g == 0) continue;
      if ((u_extras & 8) != 0 && g < 3 && pondAt(o, q.x, k) < 0.0) {   // (under a pond that does not come so far; a stream just ends)
        ivec4 w = ivec4(texelFetch(u_ponds, ivec2(o.x, 0), 0));
        if (w.z == 0 && g == 1) continue;
        if (w.z > 0 && (g == 1 || o.y >= w.x)) { ivec2 t = beyond(o, w); if (stands(at(t)) != 2) t = p; hit = k; what = 2; c = at(t); r = t; heap = true; break; }
      }
      if (g == 1) { more = l / u_size.z; b = 1; }
      if (g < 3) { a = e; p = o; }
    }
    if (b == 1) {
      uvec4 me = who(p);
      if (abs(k - F) > 2 && !afloat(p, me) && abs(k - F) > reach(p) * u_size.z) continue;
      // (a slit in a film, a few columns in which none of it lies just now, is film too)
      if ((u_extras & 1) != 0 && lies(p - ivec2(0, 1), at(p - ivec2(0, 1))) == 0) {
        ivec2 l = beside(p, me, -1), o = l.x == p.x ? p : beside(p, me, 1);
        if (o.x != p.x && o.x - l.x < 5 && who(l).r == who(o).r) {
          ivec2 e = rims(l, reaches());
          int up = k - (p.y - l.y) * u_size.z;
          if (up >= 0 && inside(e, q.x, up) >= 0.0) { k = up; p = l; a = at(p); me = who(p); film = me.r; ends = e; }
        }
      }
      if (me.r != film) { film = me.r; ends = rims(p, reaches()); wall = 0; }
      edge = min(pit, inside(ends, q.x, k));
      if (edge < 0.0) { wall++; continue; }
    }
    if (b == 1 && k == 0 && more == 0 && (form(a.g, 2).a & 32) != 0 && same(at(p - ivec2(0, 1)), a)) through = true;
    if (b == 1 && through) continue;                               // (what stands in it shows, drawFx tints it)
    hit = k; what = b; c = a; r = p;
    break;
  }
  int warm = what == 2 && c.r == HOT && abs(hit - F) > 2 ? heap ? 0 : glows(r, q.x, hit) : 1;
  if (warm != 1) for (int i = 2; i < 10 && c.r == HOT; i++) for (int j = -1; j < 2; j++) {                  // (as it looks beside the glow; a block of metal glows all through)
    uvec4 e = at(r + ivec2(j * i, j == 0 ? i : 0));
    if (stands(e) == 2 && e.r != HOT && (warm == 0 || form(e.g, 1).b == 1)) { c = e; break; }
  }
  // what burns stands in three rows: before the middle, in it, behind it
  if (hit > F * 2 / 5 && F > 0 && flames(q, F * 2 / 5, 9)) return;
  int y = q.y;
  if (hit > F && y >= 0 && y < H) {
    ivec2 p = ivec2(q.x, y) / u_size.z; uvec4 a = at(p);
    if ((lies(p, a) == 0 || (form(a.g, 1).b == 1 && aloft(p))) && section(p)) return;
  }
  if (hit > F + u_above.y / 2 && flames(q, F + u_above.y / 2, -8)) return;
  if (what == 0 || what == 3) return;
  // On a liquid the fire is patches, some ten px wide, brighter inside: the more of the cells round here burn, the more of them.
  // They run over its edge and hang down its front face
  float fire = 0.0;
  uvec4 fuel = who(r);
  if (what == 1 && (u_extras & 2) != 0 && (c.r == EMBER || c.r == RUNS) && fuel.b != fuel.g) {
    ivec2 t = r; int over = 0; float n = 0.0;
    if (hit == 0) while (over < 8 && lies(t - ivec2(0, 1), at(t - ivec2(0, 1))) == 1) { t.y--; over++; }
    if (over < 8) for (int i = -8; i <= 8; i++) for (int j = -1; j < 2; j++) if (code(t + ivec2(i, j)) == fuel.b) { n += 1.0 - abs(float(i)) / 9.0; break; }
    vec2 z = vec2(float(q.x), float((hit + t.y - over) * 2)), o = vec2(float(u_beat) * 0.02, 0.0);
    fire = n / 9.0 * 0.92 - 0.8 * soft(z * vec2(0.1, 0.13) + o, 21) - 0.4 * soft(z * vec2(0.23, 0.31) - o, 22) - 0.1 * float(over);
    if (n > 0.0 && fire > 0.0) c = texelFetch(u_looks, ivec2(int(fuel.b), 0), 0); else if (c.r == EMBER) c = texelFetch(u_looks, ivec2(int(fuel.g) + 2, 0), 0);
  }

  uint k = c.r, m = c.g;
  int s = int(c.b);
  float emis = float(c.a) / 255.0, occ = 0.0, far = float(hit) / float(D);
  vec2 n = vec2(0.0, hit == 0 ? 0.0 : -0.66);
  if (k == EMBER && fire > 0.0) {
    fire += 0.12 * (rnd(ivec3((q.x + hit) >> 2, (q.y + r.y) >> 1, u_beat / 2)) - 0.5);
    s = fire > 0.5 ? 6 : fire > 0.36 ? 5 : fire > 0.23 ? 4 : fire > 0.11 ? 3 : 2;
    emis *= min(1.0, 0.3 + 1.2 * max(0.0, fire));
    n.y = -0.3;
  } else if (k == EMBER) {
    // on fire: streaks of light that run over a dark skin, the brightest along its front edge
    float v = soft(vec2(q.x + u_beat / 2, hit * 2 + r.y * 2) * vec2(0.10 + 0.05 * far, 0.42), 9) + 0.25 * (rnd(ivec3((q.x + u_beat / 3) >> 2, hit / 2, u_beat / 2)) - 0.5);
    s = (v > 0.74 ? 5 : v > 0.62 ? 3 : v > 0.46 ? 1 : 0) + (hit < 2 ? 3 : 0);
    n.y = -0.3;
  }
  else if (what == 1 && hit == 0) { ivec2 l = liquid(r, c, more, 0.0); s = l.x; if (k == MELT) emis *= heat(s); if (l.y == 1) n.y = -0.8; }
  else if (what == 1) {
    // its surface: long low lenses, finer toward the back; they shift where it is raised. A melt: plates and cracks
    ivec4 f = form(m, 0);
    int even = hit + loose(r, k == MELT);
    ivec2 w = wander(ivec2(q.x, even * 4 - hit * 2 + r.y * 2), m);
    if (k == MELT) {
      float v = abs(soft(vec2(w) * vec2(0.10, 0.19), int(m)) - 0.5);
      s = c.b < 2u ? 1 + int(c.b) : f.x + (v < 0.035 ? 3 : v < 0.09 ? 1 : soft(vec2(w) * vec2(0.23, 0.4), 3) > 0.62 ? 1 : 0);
      emis *= heat(s);
    } else {
      float v = soft(vec2(w) * vec2(0.07 + 0.05 * float(even) / float(D), 0.36), int(m)), rim = rnd(ivec3((q.x + r.y * 5) >> 3, hit == 1 ? 1 : 2, int(m)));
      s = f.y + (v > 0.86 ? 2 : v > 0.75 ? 1 : v < 0.3 ? -1 : 0);
      if (hit == 1 && rim > 0.3) s = f.x; else if (hit == D && rim > 0.45) s = f.x - 1;
      if (wall > 1) s = f.z; else if (edge < 1.4) s = hit < F && rnd(ivec3((q.x + r.y) >> 2, int(m), 3)) > 0.35 ? 7 : f.x;
      int g = ringed(r, float(even - F) * 2.2 / float(u_size.z));
      if (g != 0) s = g < 0 ? f.y - 1 : g > 1 ? 7 : f.x;
    }
  } else if (k == MASS) {
    int up = heap ? (crest ? 0 : 2) : stands(at(r - ivec2(0, 1)));
    if (up == 1 && pondAt(r - ivec2(0, 1), q.x, hit) < 0.0) up = 2;  // (the pond over it does not come so far)
    int grains = form(m, 1).b == 1 ? 1 : 0;
    if (hit == 0) {
      s = grains == 1 ? (up == 2 ? 3 + speck(r, m) : 5) : s + (up == 2 ? 0 : form(m, 0).r);
      if (up != 2) n.y = -0.7;
      occ = float(form(m, 1).g) / 255.0;
    } else {
      // (how steeply it climbs from the front to its middle: there it looks at the viewer more than up)
      float slope = heap ? 0.0 : float(ground(r.x + 3, r.y) - ground(r.x - 3, r.y)) / 6.0,
            climb = 2.0 * float(u_above.w) * (hit < F ? (1.0 - float(hit) / float(F)) / float(F) : -float(hit - F) / float(max(1, u_above.y * u_above.y)));
      ivec2 under = ivec2(r.x + hit * 6, r.y + 1 + hit % 3);
      ivec4 f = form(m, 0);
      // (a solid: tufts and lumps between its darkest and its lightest shade)
      s = grains == 1 ? 5 + speck(under, m) : f.r + int(round(mix(float(f.g), float(f.b), clamp(1.5 * soft(vec2(q.x, hit * 2) * vec2(0.3, 0.27), int(m)) - 0.25, 0.0, 1.0)))) - (rnd(ivec3(q.x >> 1, hit, 5)) > 0.8 ? 1 : 0);
      n = vec2(clamp(slope * 0.9, -0.75, 0.75), clamp(-0.66 + 0.4 * climb, -0.75, 0.0));
    }
  }
  if (k == HOT && hit == 0) occ = 1.0;
  put(m, s, u_z.x + ${SLAB_DEPTH} * far, emis, occ, n);
}
void main() {
  o_albedo = vec4(0.0); o_aux = vec4(0.0); o_mat = vec4(0.0);
  ivec2 q = ivec2(gl_FragCoord.xy);
  if (u_above.x + u_above.y > 0) slab(q - ivec2(0, u_above.y)); else section(q / u_size.z);
}`;
