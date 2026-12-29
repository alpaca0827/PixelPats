// @ts-check
// Light helpers: area lights from the outline of a big emitter (a lit window, a backlit disc, a screen, a fire pit, a glowing
// doorway) and the picture an opening throws on floor and wall, pools of light under bursts of sparks (createFlashPools), baked emitters that switch on and off during play
// (createEmitterSwitch), an environment that blends over time (blendEnv: day → dusk → night) and the stops of an ordered
// spread laid out on the frame clock (spreadStops).
//
//   addAreaLight(r, { shape: 'disc', x, y, r: 94, offset: 2, color, intensity: 0.5, radius: 170 });
//   addAreaLight(r, { shape: 'rect', x, y, w: 60, h: 40, edges: 'lrb', offset: 2, color, intensity: 0.5, radius: 120 });
//   addAreaLight(r, { shape: 'rect', x, y, w: 60, h: 40, color, intensity: 0, floor: 212, through: [2, 3] });   // an opening: its panes, lying on the floor
//
// One point light at the centre of a big emitter sits inside the emitter's own frame (bars, glazing, the object behind
// it), is soaked by those occluders and lights almost nothing. So the light comes from its outline, `offset` px OUTSIDE it.
// A RECT is a line of light along every edge that shines (addLight 'tube'): the wall is as bright all along a window, no
// row of round pools shows, and it takes one place of env.lights.budget an edge. A DISC is a ring of soft samples, as many as
// it takes to be even. Put the outline ON the frame (offset 0–2, frame occ 0) (light.md §7).
//
// - intensity / radius / color are those of ONE SAMPLE of a row spaced radius × 0.3 (autoSamples), so a longer window sheds
//   more; start with intensity ≈ 0.55 × what a single central light would need, then tune by eye. `samples` (rarely needed)
//   shares the power of that many out along the outline: fewer = dimmer, never blotchy.
// - weights, an arc, another `kind` or `soft: false` (plain point lights): samples, each a light of its own in the budget.
// - Bake the emitter's frame / bars with occ 0 where they must not soak their own light.
// - `gi` (1) scales its share of the bounce like addLight's (lower it when the bounce under the opening is too hot).
// - Called per frame between begin() and end(); allocates nothing.
// - WITH `floor` (the row where the wall meets it) the sun outside throws the opening's own picture into the room, along the light of the scene and in one
//   strength, softer the farther: `through` says what of it is open (the layer it is painted on, panes, a function, rows), `from` which side it is on.
//
// THE OTHER HELPERS OF THIS FILE, every option (the doc comment at each function says the same at length):
//   createFlashPools({ cell, max, minPower, radius, hold, gain, kind, on, name, unit }) → { add(x, y, color, power),
//     addPoints(buf, n, gain), commit(r) }: what bursts lights its surroundings with a few lights, not one per spark
//     cell: px, about the size of one burst (48) · max: lights at once (4) · minPower: a weaker cluster gets none (0.15;
//     1 = a 1 px spark at full glow) · radius: [least, most] px of a pool (24, 90) · hold: ticks a pool keeps its
//     strength (4) · gain: × every power (1) · kind, on, name: addLight's ('glow', every depth, 'flash') · unit: the
//     frame the px defaults scale with. The lights have gi: 0 and take only places the lamps leave (r.lightsFree)
//   createEmitterSwitch(r, layer, rects, { steps, off, start }) → { count, set(i, level), level(i), setAll(fn) }
//     layer: the baked layer the emitters are on (the same arrays given to setLayers) · rects: [{ x, y, w, h }, …] in
//     that layer's texels, one per emitter · steps: levels a rect is quantised to (4) · off: 0xRRGGBB the emitting px
//     show at level 0 (none: the baked albedo) · start: the level every rect starts at (0 = dark)
//   blendEnv(out, a, b, t) → out      two full LightEnvs mixed at t 0 … 1 (numbers and numeric arrays mix, the rest
//     switches at 0.5); `out` is reused: no allocation after the first call
//   spreadStops({ count, frames, swap, fps, every, loop, light, palette }) → the table of an ordered spread
//     count: stops · frames: frames per stop (8) · swap: frames of a palette-swap stop (frames) · fps: the clock the
//     frames are counted on (60) · every: frames per level step (1) · loop: the last stop is followed by the first
//     light / palette: the KEY each stop wants, an array or a function of the stop index. A key is any value compared
//     with ===: a number you hand to your own makeEnv(key, palette), a palette array (what env.palette takes), a name.
//     Default: every stop a new light (its index), one palette. → { period, total, start, light, palette, prev, kind,
//     held, at(t) → { stop, prev, level, frame } }. Lamps (addLight), emitters and fx are NOT part of a spread: they
//     change on every px at once, so step them in held levels on the same clock (createEmitterSwitch above).
//   areasFromEmitters(layer, { max, minPx, gain, shape, join, spread, minEmis, parallax, view, falloff, onMaterial,
//     unit }) → env.areas entries, one per cluster of emissive px of a baked buffer, the largest first
//     max: areas kept (8) · minPx: emissive px a cluster needs (6 at 640 × 360, by area) · gain: × the cluster's mean
//     emissive (1) · shape: 'pool' | 'column' ('pool') · join: px between emitters of one cluster (8, scaled) · spread:
//     pool size / the cluster's box (3) · minEmis: emissive byte that counts (24) · parallax: the buffer's, a number or
//     [x, y] (the layer's own, else 1) · view: [w, h] that parallax is taken about (the layer's own, else the frame's)
//     · falloff, onMaterial: handed to every entry as they are (0.75, 0.6) · unit: the frame the px defaults scale
//     with (the view)

const TAU = Math.PI * 2;
const SCRATCH = { x: 0, y: 0, color: /** @type {ArrayLike<number> | undefined} */ (undefined), intensity: 1, radius: 64, kind: /** @type {string | number} */ ('point'), soft: true, gi: 1, important: false, name: '' };

import { unitOf, scaleOf } from '../core/scale.js';
import { often, takes, wordOf } from '../core/options.js';
import { DEPTH } from './depth.js';
import { lightFall } from './lightenv.js';
import { hexToLinear } from './palette.js';
import { MASK_MAX } from './shaders/composite.glsl.js';

/**
 * @typedef {Object} AreaLight
 * @property {'disc' | 'rect'} [shape]   default 'disc'
 * @property {number} x                  disc: centre · rect: left (world px)
 * @property {number} y                  disc: centre · rect: top
 * @property {number} [r]                disc radius (x)
 * @property {number} [ry]               disc radius y (default r)
 * @property {[number, number]} [arc]    disc: only this arc [from, to] radians (0 = +x, y down), samples spread over it
 * @property {number} [angle]            disc: angle of the first sample (default: a quarter step, so 4 samples sit on
 *                                       the diagonals)
 * @property {number} [w]                rect width
 * @property {number} [h]                rect height
 * @property {string} [edges]            rect: which edges carry samples, any of 't' 'b' 'l' 'r' (default 'tblr')
 * @property {number} [samples]          how many samples' power it has (default: autoSamples — one per radius × 0.3 px of lit outline, 3–12)
 * @property {number} [offset]           px outside the outline (default 4)
 * @property {ArrayLike<number>} [color] linear rgb
 * @property {number} [intensity]        per sample (default 1)
 * @property {number} [radius]           per sample (default 64)
 * @property {string | number} [kind]    addLight kind (default 'point')
 * @property {ArrayLike<number>} [weights] per-sample intensity multipliers
 * @property {boolean} [soft]            no hot core / bloom halo per sample (default true)
 * @property {number} [gi]               each sample's GI share (addLight `gi`, default 1)
 * @property {boolean} [important]       every sample ahead of the light budget (addLight `important`): a window that is
 *                                       the room's key must not be the light that fades when the budget fills
 * @property {string} [name]             label of the samples in the renderer's budget / occluder warnings
 *
 * WHAT FALLS THROUGH IT (a rect that is an opening: a window, a door ajar, a grate, a gap in the leaves):
 * @property {number} [floor]            the row where the wall meets the floor. With it the sun outside throws the opening's own picture there, px for
 *                                       px, along the light of the scene (env.sun, as shadows fall: lightEnv lightFall), one light of the budget a plane
 * @property {string[] | ArrayLike<number> | ((x: number, y: number) => number | boolean) | { aux: Uint8Array }} [through]  what is open of it (all):
 *                                       [across, down, bar] panes with bars `bar` px thick (2 up) between · (x, y) => 0 … 1, px from its upper left · the
 *                                       baked layer it is on: the px that are empty or shine, so bars, a pot on the sill and a cat throw their shapes ·
 *                                       rows, '#' open, '+' half (for what moves in it, one set a state: a wheel's spokes, a door)
 * @property {'back' | 'left' | 'right' | 'front' | 'top'} [from]  the side it is on: in the wall behind (default: its light lies on the floor) · in a side
 *                                       wall at column x, w px deep, or before the viewer (its light climbs the back wall) · in a ceiling at row y, h px deep
 * @property {number} [gap]              px from the back wall to it (left, right: w / 4; top: 0; front: so that a third lies on the floor)
 * @property {ArrayLike<number>} [fall]  [px down the picture, px sideways] per px of height, over the scene's own (long evening light: [0.6, 1.4])
 * @property {number} [sunlight]         strength where it lands (1.5)
 * @property {number} [blur]             px its edges go soft for each px of height the light came down by (0.03: sharp at the sill, soft far from it)
 * @property {{ y: number, on: ArrayLike<number> }[]} [bodies]  who stands in it: the row under the feet and the depths [z0, z1] of each: it lies on them upright
 */

/**
 * Place the sample positions (world px) into out (flat x, y pairs; at most out.length / 2). Returns the count written.
 * @param {AreaLight} a @param {Float32Array | number[]} out @param {number} [count] samples (a.samples, else autoSamples)
 */
export function areaLightSamples(a, out, count = a.samples ?? autoSamples(a)) {
  const n = Math.max(1, Math.min(out.length >> 1, Math.round(count))), off = a.offset ?? 4;
  if ((a.shape ?? 'disc') === 'disc') {
    const rx = (a.r ?? 16) + off, ry = (a.ry ?? a.r ?? 16) + off;
    if (a.arc) {
      const a0 = a.arc[0], a1 = a.arc[1];
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0.5 : i / (n - 1), ang = a0 + (a1 - a0) * t;
        out[i * 2] = a.x + Math.cos(ang) * rx; out[i * 2 + 1] = a.y + Math.sin(ang) * ry;
      }
    } else {
      const start = a.angle ?? (TAU / n) * 0.5;
      for (let i = 0; i < n; i++) {
        const ang = start + (TAU * i) / n;
        out[i * 2] = a.x + Math.cos(ang) * rx; out[i * 2 + 1] = a.y + Math.sin(ang) * ry;
      }
    }
    return n;
  }
  // rect: walk the chosen edges by arc length, samples at the centres of n equal stretches
  const w = a.w ?? 16, h = a.h ?? 16, edges = a.edges ?? 'tblr';
  const T = edges.includes('t'), B = edges.includes('b'), L = edges.includes('l'), R = edges.includes('r');
  onlySides(edges, T, B, L, R);
  const total = (T ? w : 0) + (B ? w : 0) + (L ? h : 0) + (R ? h : 0);
  if (total <= 0) { out[0] = a.x + w / 2; out[1] = a.y + h / 2; return 1; }
  for (let i = 0; i < n; i++) {
    let s = ((i + 0.5) / n) * total, x = a.x + w / 2, y = a.y + h / 2;
    if (T && s >= 0) { if (s < w) { x = a.x + s; y = a.y - off; s = -1; } else s -= w; }
    if (R && s >= 0) { if (s < h) { x = a.x + w + off; y = a.y + s; s = -1; } else s -= h; }
    if (B && s >= 0) { if (s < w) { x = a.x + w - s; y = a.y + h + off; s = -1; } else s -= w; }
    if (L && s >= 0) { if (s < h) { x = a.x - off; y = a.y + h - s; s = -1; } else s -= h; }
    out[i * 2] = x; out[i * 2 + 1] = y;
  }
  return n;
}

/**
 * The sample count an area light gets when `samples` is not given: one sample per `spacing` px of lit outline, where
 * spacing = radius × 0.3 for soft samples (their flat tops then overlap: one even light, no row of pools) and radius ×
 * 0.15 for plain ones; at least 3, at most 12 (every sample counts against env.lights.budget).
 * @param {AreaLight} a @returns {number}
 */
export function autoSamples(a) {
  let len;
  if ((a.shape ?? 'disc') === 'disc') {
    const rx = (a.r ?? 16) + (a.offset ?? 4), ry = (a.ry ?? a.r ?? 16) + (a.offset ?? 4);
    const full = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));   // ellipse perimeter (Ramanujan)
    len = a.arc ? full * Math.abs(a.arc[1] - a.arc[0]) / TAU : full;
  } else {
    const w = a.w ?? 16, h = a.h ?? 16, e = a.edges ?? 'tblr';
    len = (e.includes('t') ? w : 0) + (e.includes('b') ? w : 0) + (e.includes('l') ? h : 0) + (e.includes('r') ? h : 0);
  }
  const spacing = Math.max(4, (a.radius ?? 64 * unitOf()) * (a.soft === false ? 0.15 : 0.3));
  return Math.max(3, Math.min(12, Math.round(len / spacing)));
}

const POS = new Float32Array(128);

/** Refuses edges that are none: every letter has to be one of the four (a count, for this is asked in every frame). @param {string} e @param {boolean} T @param {boolean} B @param {boolean} L @param {boolean} R */
function onlySides(e, T, B, L, R) { if (e.length !== +T + +B + +L + +R) wordOf('addAreaLight: edges', e, ['t', 'b', 'l', 'r', 'tblr']); }

const AREA_OPTIONS = often(takes('addAreaLight', 'shape:disc|rect x y r ry arc angle w h edges samples offset color intensity radius kind weights soft gi important name floor through from:left|top|back|front|right gap fall '
  + 'sunlight blur bodies'));

/**
 * Add an area light (between r.begin() and r.end()): lines of light along the edges of a rect, soft samples round a disc; with `floor`, what
 * falls through it as well. Returns the number of lights added.
 * @param {{ addLight: (l: any) => void, environment?: any, fx?: any }} r renderer @param {AreaLight} a
 */
export function addAreaLight(r, a) {
  AREA_OPTIONS(a);
  const even = a.soft !== false && !a.weights && !a.arc && (a.kind === undefined || a.kind === 'point' || a.kind === 1);
  const fell = a.floor === undefined ? 0 : throwPicture(r, a);
  if (fell && a.from !== undefined && a.from !== 'back') return fell;       // (only an opening in the wall behind has its frame in the picture)
  if (even && a.shape === 'rect') return fell + outline(r, a);
  const auto = autoSamples(a), n = areaLightSamples(a, POS, even ? Math.max(auto, a.samples ?? 0) : a.samples ?? auto);      // (at most 64 samples)
  const k = a.intensity ?? 1, wts = a.weights;
  SCRATCH.color = a.color; SCRATCH.radius = a.radius ?? 64 * unitOf(); SCRATCH.kind = a.kind ?? 'point'; SCRATCH.soft = a.soft !== false; SCRATCH.gi = a.gi ?? 1;
  SCRATCH.important = !!a.important; SCRATCH.name = a.name ?? '';
  const share = even && a.samples !== undefined && n > a.samples ? a.samples / n : 1;
  for (let i = 0; i < n; i++) {
    SCRATCH.x = POS[i * 2]; SCRATCH.y = POS[i * 2 + 1];
    SCRATCH.intensity = k * share * (wts && i < wts.length ? wts[i] : 1);
    r.addLight(SCRATCH);
  }
  return fell + n;
}

/** A line's radius ÷ a soft sample's: with it a line of light falls off beside an edge as the row of samples does. Its strength ÷ theirs: what a row of
 *  one sample a px adds up to at its middle, ÷ the core of a line, in sample radii (an edge shorter than WIDE radii: by its length) */
const LINE_R = 1.4, LINE_K = 0.66, WIDE = 1.6, LINE_GI = 0.45;
const LINE = { kind: 'tube', x0: 0, y0: 0, x1: 0, y1: 0, color: /** @type {ArrayLike<number> | undefined} */ (undefined), intensity: 1, radius: 64, gi: 1, scatter: 0, important: false, name: '' };
/** a rect's lit edges as lines of light that meet at its corners @param {{ addLight: (l: any) => void }} r @param {AreaLight} a */
function outline(r, a) {
  const w = a.w ?? 16, h = a.h ?? 16, off = a.offset ?? 4, e = a.edges ?? 'tblr', T = e.includes('t'), B = e.includes('b'), L = e.includes('l'), R = e.includes('r');
  onlySides(e, T, B, L, R);
  const total = (T ? w : 0) + (B ? w : 0) + (L ? h : 0) + (R ? h : 0), rad = a.radius ?? 64 * unitOf(), x0 = a.x - off, y0 = a.y - off, x1 = a.x + w + off, y1 = a.y + h + off;
  if (!(total > 0)) return 0;
  const per = ((a.intensity ?? 1) * (a.samples ?? autoSamples(a))) / total;
  LINE.color = a.color; LINE.radius = rad * LINE_R; LINE.gi = (a.gi ?? 1) * LINE_GI; LINE.important = !!a.important; LINE.name = a.name ?? '';
  if (!(per > 0)) return 0;
  const across = per * LINE_K * rad * Math.tanh(w / (WIDE * rad)), down = per * LINE_K * rad * Math.tanh(h / (WIDE * rad));
  if (T) shine(r, x0, y0, x1, y0, across);
  if (R) shine(r, x1, y0, x1, y1, down);
  if (B) shine(r, x0, y1, x1, y1, across);
  if (L) shine(r, x0, y0, x0, y1, down);
  return (T ? 1 : 0) + (B ? 1 : 0) + (L ? 1 : 0) + (R ? 1 : 0);
}
/** @param {{ addLight: (l: any) => void }} r @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 @param {number} k */
function shine(r, x0, y0, x1, y1, k) { LINE.x0 = x0; LINE.y0 = y0; LINE.x1 = x1; LINE.y1 = y1; LINE.intensity = k; r.addLight(LINE); }

// ---- what falls through an opening ------------------------------------------------------------------------------

const PANE = { kind: 'pane', x: 0, y: 0, across: new Float64Array(2), up: new Float64Array(2), rows: /** @type {string[] | null} */ (null), blur: new Float64Array(3), below: NaN, above: NaN, dir: 0,
  color: /** @type {ArrayLike<number> | undefined} */ (undefined), intensity: 1, gi: 0.2, on: /** @type {ArrayLike<number> | null} */ (null), important: false, name: '' };
const FELL = new Float64Array(2), ON = new Float64Array(2);
/** the depths a floor and a wall take it at where the renderer does not say what is baked there: from solids back */
const GROUND = (DEPTH.Z.PROP + DEPTH.Z.WALL) / 2 - 0.03;

/** One plane of an opening's light. (x, y): where its lower left corner lands · ax, ay, ux, uy: from there to its lower right and its upper left
 *  @param {any} r @param {number} x @param {number} y @param {number} ax @param {number} ay @param {number} ux @param {number} uy
 *  @param {number} b0 @param {number} bx @param {number} by its blur there, more of it across, more of it up @param {number} row where the plane ends @param {boolean} below it lies under that row
 *  @param {ArrayLike<number>} on */
function lay(r, x, y, ax, ay, ux, uy, b0, bx, by, row, below, on) {
  PANE.x = x; PANE.y = y; PANE.across[0] = ax; PANE.across[1] = ay; PANE.up[0] = ux; PANE.up[1] = uy; PANE.blur[0] = b0; PANE.blur[1] = bx; PANE.blur[2] = by;
  PANE.below = below ? row : NaN; PANE.above = below ? NaN : row; PANE.on = on;
  r.addLight(PANE);
}
/** from the depth of what is baked at a place on back: a floor or a wall takes the light, what stands before it does not @param {any} r @param {number} x @param {number} y */
function backFrom(r, x, y) {
  const zb = r.fx && r.fx.groundAt ? r.fx.groundAt(Math.round(x), Math.round(y)) : 0;
  ON[0] = zb > 0 ? (zb - 6) / 255 : GROUND; ON[1] = 1;
  return ON;
}

/**
 * The sun outside throws the opening's picture into the room. Heights are px over the floor, depths px before the back wall; for every px it comes
 * down by the light runs `skew` px sideways and one px of depth (toward the viewer from behind the wall, else toward the wall; through a side wall as
 * far in as along it), and a px of depth on the floor is `flat` px down the picture. @param {any} r @param {AreaLight} a @returns {number} lights
 */
function throwPicture(r, a) {
  const F = a.fall ?? lightFall(r.environment?.sun, FELL, a.x, a.y), flat = Math.max(F[0], 0.05), skew = F[1], w = a.w ?? 16, h = a.h ?? 16, floor = /** @type {number} */ (a.floor), from = a.from ?? 'back';
  const sill = Math.max(0, floor - a.y - h), b = a.blur ?? 0.03, side = from === 'left' ? 1 : from === 'right' ? -1 : 0, run = Math.min(1.5, Math.max(1, Math.abs(skew)));
  PANE.rows = pictureOf(a.through, a.x, a.y, w, h); PANE.color = a.color; PANE.intensity = a.sunlight ?? 1.5; PANE.gi = 0.2 * (a.gi ?? 1); PANE.important = !!a.important; PANE.name = a.name ?? '';
  PANE.dir = Math.atan2(1, side ? side * run : skew);
  if (!(PANE.intensity > 0)) return 0;
  let n = 0;
  if (from === 'top') {
    // the first row of the picture is next to the wall
    const high = floor - a.y, gap = a.gap ?? 0, x = a.x + skew * high, y = floor + flat * (gap + h);
    lay(r, x, y, w, 0, 0, -flat * h, b * high, 0, 0, floor, true, backFrom(r, x + w / 2, y - (flat * h) / 2));
    n++;
  } else if (from === 'back') {
    lay(r, a.x + skew * sill, floor + flat * sill, w, 0, skew * h, flat * h, b * sill, 0, b * h, floor, true, backFrom(r, a.x + w / 2 + skew * (sill + h / 2), floor + flat * (sill + h / 2)));
    n++;
  } else {
    const gap = a.gap ?? (side ? w / 4 : sill + 0.3 * h), deep = side ? w : 0, near = side ? run : 1;      // (px it goes toward the wall for a px down)
    if (gap < (sill + h) * near) { climb(r, a, w, h, sill, gap, side, run, skew, b, floor, null); n++; }
    // what comes down before it gets to the wall
    if (gap + deep > sill * near) {
      const u = side > 0 ? gap + w : gap, x = a.x + (side ? side * run : skew) * sill, y = floor + flat * (u - sill * near), d = -side * flat * w;
      lay(r, x, y, side ? 0 : w, d, (side ? side * run : skew) * h, -flat * h * near, b * sill, 0, b * h, floor, true, backFrom(r, x + (side ? 0 : w / 2), floor + 2));
      n++;
    }
  }
  const list = a.bodies;
  if (list && from !== 'top') for (let i = 0; i < list.length; i++) {
    const q = list[i], deep = (q.y - floor) / flat;                          // px it stands before the wall
    if (from === 'back') lay(r, a.x + skew * deep, q.y - sill + deep, w, 0, 0, -h, b * deep, 0, 0, q.y, false, q.on);
    else climb(r, a, w, h, sill, (a.gap ?? (side ? w / 4 : sill + 0.3 * h)) - deep, side, run, skew, b, q.y, q.on);
    n++;
  }
  return n;
}
/** an upright plane `gap` px behind the opening, its foot on row `foot`: the wall behind, or a body before it
 *  @param {any} r @param {AreaLight} a @param {number} w @param {number} h @param {number} sill @param {number} gap @param {number} side @param {number} run px in for a px down
 *  @param {number} skew @param {number} b @param {number} foot @param {ArrayLike<number> | null} on */
function climb(r, a, w, h, sill, gap, side, run, skew, b, foot, on) {
  if (!side) { lay(r, a.x + skew * gap, foot - sill + gap, w, 0, 0, -h, b * gap, 0, 0, foot, false, on ?? backFrom(r, a.x + skew * gap + w / 2, foot - sill + gap - h / 2)); return; }
  // seen from inside the room: the first char of a row is the edge on the left of who faces the opening
  const u = side > 0 ? gap + w : gap, d = -side * w, down = 1 / run;
  lay(r, a.x + side * u, foot - sill + down * u, side * d, down * d, 0, -h, b * down * u, b * down * d, 0, foot, false, on ?? backFrom(r, a.x + side * (gap + w / 2), foot - sill + down * (gap + w / 2) - h / 2));
}

/** the pictures read so far: of an object by that object (a layer: with the rect it was asked for), of panes by their numbers */
const READ = /** @type {WeakMap<object, { x: number, y: number, w: number, h: number, rows: string[] | null }[]>} */ (new WeakMap()), PANES = /** @type {Map<number, string[]>} */ (new Map());
/** The rows of an opening's picture, made once. @param {any} t @param {number} x @param {number} y @param {number} w @param {number} h @returns {string[] | null} */
function pictureOf(t, x, y, w, h) {
  if (!t) return null;
  if (typeof t[0] === 'string') return t;
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  if (typeof t[0] === 'number') {
    const nx = Math.max(1, Math.round(t[0])), ny = Math.max(1, Math.round(t[1] ?? 1)), bar = t[2] ?? Math.max(2, Math.round(Math.min(w, h) * 0.05)), key = ((((nx & 31) * 32 + (ny & 31)) * 32 + (Math.round(bar) & 31)) * 1024 + (w & 1023)) * 1024 + (h & 1023);
    let p = PANES.get(key);
    if (!p) PANES.set(key, (p = rowsOf(w, h, (i, j) => barred(i, w, nx, bar) && barred(j, h, ny, bar))));
    return p;
  }
  let list = READ.get(t);
  if (!list) READ.set(t, (list = []));
  for (const q of list) if (q.w === w && q.h === h && (typeof t === 'function' || (q.x === x && q.y === y))) return q.rows;
  const W = t.width ?? t.w, H = t.height ?? t.h, x0 = Math.round(x) - (t.x ?? 0), y0 = Math.round(y) - (t.y ?? 0);
  const rows = typeof t === 'function' ? rowsOf(w, h, (i, j) => t(i + 0.5, j + 0.5))
    : t.aux ? rowsOf(w, h, (i, j) => { const p = x0 + i < 0 || y0 + j < 0 || x0 + i >= W || y0 + j >= H ? -1 : ((y0 + j) * W + x0 + i) * 4; return p < 0 || t.aux[p] === 0 || t.aux[p + 1] > 0; }) : null;
  list.push({ x, y, w, h, rows });
  return rows;
}
/** px i of n is glass, not a bar, where k panes stand side by side @param {number} i @param {number} n @param {number} k @param {number} bar */
const barred = (i, n, k, bar) => { const q = ((i + 0.5) * k) / n, d = Math.abs(q - Math.round(q)) * (n / k); return Math.round(q) <= 0 || Math.round(q) >= k || d >= bar / 2; };
/** w × h px → at most MASK_MAX rows and columns of '#', '+' and '.', by how much of each cell is open @param {number} w @param {number} h @param {(x: number, y: number) => number | boolean} open */
function rowsOf(w, h, open) {
  const W = Math.min(MASK_MAX, w), H = Math.min(MASK_MAX, h), out = [];
  for (let j = 0; j < H; j++) {
    let s = '';
    for (let i = 0; i < W; i++) {
      let sum = 0, n = 0;
      for (let y = Math.floor((j * h) / H); y < Math.ceil(((j + 1) * h) / H); y++) for (let x = Math.floor((i * w) / W); x < Math.ceil(((i + 1) * w) / W); x++) { sum += +open(x, y); n++; }
      s += sum > 0.6 * n ? '#' : sum > 0.3 * n ? '+' : '.';
    }
    out.push(s);
  }
  return out;
}

// ---- emitters that switch on during play ------------------------------------------------------------------------

/**
 * @typedef {Object} EmitterSwitch
 * @property {number} count                          number of rects
 * @property {(i: number, level: number) => boolean} set   level 0..1 of rect i (quantised to `steps`); true when it re-uploaded
 * @property {(i: number) => number} level           the rect's current (quantised) level
 * @property {(fn: (i: number) => number) => number} setAll   level per rect from a function; returns rects re-uploaded
 */

const EMITTER_SWITCH_OPTIONS = takes('createEmitterSwitch', 'steps off start');

/**
 * BAKED EMITTERS THAT SWITCH: lit windows coming on one by one at dusk, a sign that flickers on, a row of lamps lit in
 * turn, a screen that wakes up. Bake each emitter at its FULL emissive value as usual, then hand the rects (layer
 * texels) to this switch: it remembers every px's baked emissive byte, and `set(i, level)` rewrites that rect's
 * emissive bytes to baked × level and re-uploads just that rect (renderer.updateLayerRect — no re-freeze). The GI,
 * bloom and the emitter's own glow follow on the next frame. Optional `off` colour: while a rect is at level 0 its
 * emitting px show that albedo instead (a dark pane rather than pale glass lit by the fill).
 * Levels are quantised to `steps` (default 4) and a rect is re-uploaded only when its step changes, so a slow ramp
 * costs a few uploads per rect, not one per frame. Deterministic: drive it from scene time (core/period.js).
 *
 *   const sw = createEmitterSwitch(r, baked.layers.find((l) => l.name === 'bg1'), windows, { off: 0x1c1820 });
 *   // per frame (render): window i comes on at dusk time 2 + i × 0.7 s, over 0.4 s
 *   sw.setAll((i) => clamp01((t - 2 - i * 0.7) / 0.4));
 *
 * @param {{ updateLayerRect: (name: string, x: number, y: number, w: number, h: number) => boolean }} r renderer
 * @param {{ name: string, width: number, height: number, albedo: Uint8Array, aux: Uint8Array }} layer a baked layer
 *   (the SAME arrays handed to setLayers)
 * @param {ReadonlyArray<{ x: number, y: number, w: number, h: number }>} rects layer texels
 * @param {{ steps?: number, off?: number, start?: number }} [o] steps of a level (4) · off colour 0xRRGGBB for level 0
 *   (none: the baked albedo) · start level of every rect (0: the scene starts dark — call set/setAll before the
 *   first frame)
 * @returns {EmitterSwitch}
 */
export function createEmitterSwitch(r, layer, rects, o = {}) {
  EMITTER_SWITCH_OPTIONS(o);
  const W = layer.width, H = layer.height, steps = Math.max(1, Math.round(o.steps ?? 4));
  const n = rects.length, box = new Int32Array(n * 4), cur = new Int16Array(n).fill(-1);
  /** @type {number[]} */ const offs = [];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const q = rects[i], x0 = Math.max(0, Math.floor(q.x)), y0 = Math.max(0, Math.floor(q.y));
    const x1 = Math.min(W, Math.ceil(q.x + q.w)), y1 = Math.min(H, Math.ceil(q.y + q.h));
    box[i * 4] = x0; box[i * 4 + 1] = y0; box[i * 4 + 2] = Math.max(x0, x1); box[i * 4 + 3] = Math.max(y0, y1);
    offs.push(total); total += Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  }
  // baked emissive byte and albedo of every px of every rect (once)
  const emis = new Uint8Array(total), alb = new Uint8Array(total * 3);
  for (let i = 0; i < n; i++) {
    let k = offs[i];
    for (let y = box[i * 4 + 1]; y < box[i * 4 + 3]; y++) for (let x = box[i * 4]; x < box[i * 4 + 2]; x++, k++) {
      const p = (y * W + x) * 4;
      emis[k] = layer.aux[p + 1]; alb[k * 3] = layer.albedo[p]; alb[k * 3 + 1] = layer.albedo[p + 1]; alb[k * 3 + 2] = layer.albedo[p + 2];
    }
  }
  const offR = o.off === undefined ? -1 : (o.off >> 16) & 255, offG = (o.off ?? 0) >> 8 & 255, offB = (o.off ?? 0) & 255;
  /** @param {number} i @param {number} step */
  const write = (i, step) => {
    const lv = step / steps;
    let k = offs[i];
    const x0 = box[i * 4], y0 = box[i * 4 + 1], x1 = box[i * 4 + 2], y1 = box[i * 4 + 3];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++, k++) {
      if (!emis[k]) continue;
      const p = (y * W + x) * 4;
      layer.aux[p + 1] = Math.round(emis[k] * lv);
      if (offR >= 0) {
        const dark = step === 0;
        layer.albedo[p] = dark ? offR : alb[k * 3]; layer.albedo[p + 1] = dark ? offG : alb[k * 3 + 1]; layer.albedo[p + 2] = dark ? offB : alb[k * 3 + 2];
      }
    }
    cur[i] = step;
    return r.updateLayerRect(layer.name, x0, y0, x1 - x0, y1 - y0);
  };
  /** @param {number} i @param {number} level */
  const set = (i, level) => {
    if (i < 0 || i >= n) return false;
    const st = Math.max(0, Math.min(steps, Math.round((level > 0 ? level : 0) * steps)));
    if (st === cur[i]) return false;
    write(i, st);
    return true;
  };
  const start = o.start ?? 0;
  for (let i = 0; i < n; i++) set(i, start);
  return {
    count: n,
    set,
    level: (i) => (cur[i] < 0 ? 0 : cur[i] / steps),
    setAll(fn) { let c = 0; for (let i = 0; i < n; i++) if (set(i, fn(i))) c++; return c; },
  };
}

// ---- an environment that changes over time ---------------------------------------------------------------------

/**
 * BLEND TWO LIGHT ENVIRONMENTS into `out` (in place, no allocation after the first call): every number and every
 * numeric array of `a` and `b` mixes by `t` (0 = a, 1 = b), nested blocks too; anything else (strings, booleans, the
 * palette name) comes from `t < 0.5 ? a : b`. Keep `out` as the renderer's env (setEnvironment(out) once — the renderer
 * reads it every frame) and call this per frame from scene time: day → dusk → night, a storm rolling in, a room whose
 * lamps take over from the window.
 *
 *   const env = blendEnv({}, DAY, DUSK, 0); r.setEnvironment(env);
 *   // per frame: blendEnv(env, DAY, DUSK, smoothstep(10, 30, t));         // 20 s from day to dusk
 *
 * Cheap to blend: colours and intensities (sun, ambient, fog colours, sky top / bottom / gain, gi.sky, bloom, grade,
 * dark / darkFar). Give both envs the SAME `shafts` shape, `well`, `sky.glow` geometry and fog start / density
 * shape, or the frozen background light re-freezes while they move (a stall each frame; light.md §5). The palette
 * must hold both ends: build it from both envs' ramps (light.md §14), or cross-fade two palettes with env.paletteB /
 * paletteMix.
 * @template T
 * @param {T} out @param {any} a @param {any} b @param {number} t 0..1 (clamped)
 * @returns {T}
 */
export function blendEnv(out, a, b, t) {
  const k = t <= 0 ? 0 : t >= 1 ? 1 : t;
  blendInto(/** @type {any} */ (out), a, b, k);
  return out;
}

// ---- stops for an ordered spread, from time alone ------------------------------------------------------------------

const SPREAD_STOPS_OPTIONS = takes('spreadStops', 'count frames swap fps every loop light palette');

/**
 * STOPS FOR AN ORDERED SPREAD (renderer.setEnvironmentSpread). A light that changes over time is best moved in whole
 * STOPS (one environment object per stop, held for a few frames) with each stop spread over its frames a few px at a
 * time. This lays the stops out on the frame clock and answers, for any time, which stop is on, which stop it is
 * crossing from, and how far:
 *
 *   const stops = spreadStops({ count: 24, frames: 8, loop: true, palette: (i) => (i < 12 ? 'day' : 'dusk') });
 *   const envOf = (i) => ENVS[i] || (ENVS[i] = makeEnv(stops.light[i], stops.palette[i]));   // ONE object per stop
 *   // per frame, from scene time t (seconds):
 *   const s = stops.at(t);
 *   r.setEnvironment(envOf(s.stop));
 *   r.setEnvironmentSpread(s.prev < 0 ? null : envOf(s.prev), s.level);
 *
 * `light` and `palette` give the key each stop WANTS (an array or a function of the stop index; any values compared
 * with ===; default: every stop a new light, one palette). The table it returns is the key each stop GETS:
 *   * a stop on which the palette changes keeps the light of the stop before it (`light[i]` is then the previous
 *     stop's key), so a light step and a palette swap never land on one frame; the light moves on at the next stop;
 *   * a stop equal to the one before it is a HOLD: `prev` is −1 and `level` 1 (no spread, one run of the passes).
 * Within a stop of `frames` frames the level rises by one step every `every` frames (default 1) and reaches 1 on
 * the stop's last step, so every stop ends on its own plain frame: with frames 8, an eighth of the px that differ
 * cross per frame. A pure function of its input and of t: the same time gives the same answer on any machine.
 * `swap` gives a PALETTE-SWAP stop its own length in frames (default: `frames`): a swap re-tones far more px than a
 * light stop, so `swap: 2 * frames` halves what it changes per frame; the table is then longer by (swap − frames)
 * per swap (`period` says how long). A frame is the time span [k / fps, (k + 1) / fps), and a time a HAIR under
 * k / fps counts as frame k, so a frame time that was rounded to six decimals or held in a float32 does not fall
 * into the frame before (which would cross two steps on one frame and none on the next). The hair is a thousandth of
 * a frame, and from frame 8,334 on 1.2e-7 of the frame count (twice what a float32 can be off by: 0.03 of a frame
 * after an hour at 60 fps, 0.05 at 120), a quarter of a frame at most (9.6 hours at 60 fps). Checked for float32
 * times to 3,600 s at 24, 30, 50, 60 and 120 fps. A time that is no finite number is time 0 on a loop.
 * FPS: `fps` is the clock the frames are counted on (default 60, the engine's tick). A clip captured at another rate
 * samples it: at 30 it shows every second step, at 25 two or three steps a frame in turn (an uneven beat). Give the
 * capture's rate (`fps: 30, frames: 5`) or record at this one.
 *
 * @param {{ count: number, frames?: number, swap?: number, fps?: number, every?: number, loop?: boolean,
 *           light?: ArrayLike<any> | ((i: number) => any), palette?: ArrayLike<any> | ((i: number) => any) }} o
 *   count: stops · frames: frames per stop (default 8) · swap: frames of a palette-swap stop (default: frames) · fps:
 *   frames per second (default 60) · every: frames per level step (default 1) · loop: the last stop is followed by
 *   the first (default false: time outside the table clamps) · light / palette: see above
 * @throws {Error} count, frames, swap or every not a whole number of 1 or more (2.7 is refused, not cut to 2; '8' is 8); fps not
 *   a number above 0; light or palette a string or anything else that is neither a list nor a function ('day' would
 *   be read letter by letter: write ['day']); more than a million stops or 2,147,483,647 frames; a loop whose
 *   palette changes on every stop
 * @returns {{ count: number, frames: number, swap: number, fps: number, every: number, loop: boolean, period: number,
 *            total: number, start: Int32Array, light: any[], palette: any[], prev: Int32Array, kind: Uint8Array, held: number,
 *            at: (t: number, out?: { stop: number, prev: number, level: number, frame: number }) => { stop: number, prev: number, level: number, frame: number } }}
 *   period: seconds the table lasts · total: its frames · start: the first frame of each stop · light / palette: the
 *   key each stop gets · prev: the stop each stop crosses from (−1 = a hold) · kind: 0 hold, 1 light stop, 2 palette
 *   swap · held: stops whose light waited for a palette swap · at(t, out): { stop, prev, level, frame (frame within
 *   the stop) }; without `out` it returns one shared object: read it, do not keep it. `start` and `prev` are copies:
 *   writing to them does not change what at() answers.
 */
export function spreadStops(o) {
  SPREAD_STOPS_OPTIONS(o);
  if (!o || typeof o !== 'object') throw new Error('spreadStops: give an object of options; count must be a whole number of stops, 1 or more');
  // (a number written as a string, '8' from a query string, is that number)
  const n = (/** @type {any} */ v, /** @type {any} */ d) => (v === undefined ? d : typeof v === 'string' && v.trim() !== '' ? Number(v) : v);
  const count = n(o.count, undefined), frames = n(o.frames, 8), every = n(o.every, 1), swap = n(o.swap, frames), fps = n(o.fps, 60), loop = !!o.loop;
  // (a whole number is asked for, not cut to one: swap: frames * 1.5 would lose half a frame a swap, and the period with it)
  const whole = (/** @type {any} */ v) => typeof v === 'number' && v >= 1 && v <= 0x7fffffff && Math.floor(v) === v;
  const got = (/** @type {any} */ v) => (typeof v === 'string' ? `the string '${v}'` : String(v));
  if (!whole(count)) throw new Error(`spreadStops: count must be a whole number of stops, 1 or more (got ${got(o.count)})`);
  if (!whole(frames) || !whole(every)) throw new Error(`spreadStops: frames and every must be whole numbers, 1 or more (got frames ${got(o.frames)}, every ${got(o.every)})`);
  if (!(typeof fps === 'number' && fps > 0 && fps < Infinity)) throw new Error(`spreadStops: fps must be a number above 0 (got ${got(o.fps)})`);
  if (!whole(swap)) throw new Error(`spreadStops: swap (the frames of a palette-swap stop) must be a whole number, 1 or more (got ${got(o.swap)})`);
  if (count > 1e6 || count * Math.max(frames, swap) > 0x7fffffff) throw new Error(`spreadStops: the table is too long (${count} stops of up to ${Math.max(frames, swap)} frames): at most 1,000,000 stops and 2,147,483,647 frames`);
  for (const name of ['light', 'palette']) {
    const v = /** @type {any} */ (o)[name];
    if (v === undefined || v === null || typeof v === 'function' || (typeof v === 'object' && typeof v.length === 'number')) continue;
    throw new Error(`spreadStops: ${name} must be a list with a key per stop or a function of the stop index (got ${got(v)}${typeof v === 'string' ? `: one key for every stop is ['${v}']` : ''})`);
  }
  const want = (/** @type {any} */ src, /** @type {number} */ i, /** @type {any} */ d) => (typeof src === 'function' ? src(i) : src && src.length ? src[i % src.length] : d);
  /** @type {any[]} */ const wl = [], /** @type {any[]} */ pal = [], /** @type {any[]} */ light = [];
  for (let i = 0; i < count; i++) { wl.push(want(o.light, i, i)); pal.push(want(o.palette, i, 0)); light.push(wl[i]); }
  // a stop on which the palette changes keeps the light of the stop before it. A loop starts the walk at a stop whose
  // palette does not change, so the rule closes round the seam.
  let start = 0, held = 0;
  if (loop && count > 1) {
    start = -1;
    for (let i = 0; i < count && start < 0; i++) if (pal[i] === pal[(i + count - 1) % count]) start = i;
    if (start < 0) throw new Error('spreadStops: the palette changes on every stop of the loop, so the light could never move: give at least one stop the palette of the stop before it');
  }
  for (let n = 1; n < count; n++) {
    const i = (start + n) % count, b = (i + count - 1) % count;
    if (pal[i] !== pal[b] && light[i] !== light[b]) { light[i] = light[b]; held++; }
  }
  const prev = new Int32Array(count).fill(-1), kind = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    if (i === 0 && !loop) continue;
    const b = (i + count - 1) % count;
    if (b === i) continue;
    if (pal[i] !== pal[b]) { prev[i] = b; kind[i] = 2; } else if (light[i] !== light[b]) { prev[i] = b; kind[i] = 1; }
  }
  // every stop lasts `frames`, a palette swap `swap`: start[i] = the first frame of stop i, start[count] = the total
  const first = new Int32Array(count + 1), even = swap === frames;
  for (let i = 0; i < count; i++) first[i + 1] = first[i] + (kind[i] === 2 ? swap : frames);
  const total = first[count];
  const scratch = { stop: 0, prev: -1, level: 1, frame: 0 };
  // (`first` and `prev` stay in here: at() reads them, so the table hands out copies)
  return Object.freeze({
    count, frames, swap, fps, every, loop, period: total / fps, total, start: first.slice(), light, palette: pal, prev: prev.slice(), kind, held,
    at(/** @type {number} */ t, out = scratch) {
      // the hair (see above): 1e-3 of a frame; 1.2e-7 of the frame count where that is more; 0.25 at most
      const x = (+t || 0) * fps, g = (x < 0 ? -x : x) * 1.2e-7;
      let k = Math.floor(x + (g > 1e-3 ? (g < 0.25 ? g : 0.25) : 1e-3));
      k = loop ? (Number.isFinite(k) ? ((k % total) + total) % total : 0) : k < 0 ? 0 : k >= total ? total - 1 : k;
      let e = (k / frames) | 0;
      if (!even) { let lo = 0, hi = count - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (first[m] <= k) lo = m; else hi = m - 1; } e = lo; }
      const j = k - first[e], len = first[e + 1] - first[e];
      out.stop = e; out.prev = prev[e]; out.frame = j;
      out.level = prev[e] < 0 ? 1 : Math.min(1, (((j / every) | 0) + 1) / Math.ceil(len / every));
      return out;
    },
  });
}

/** @param {any} out @param {any} a @param {any} b @param {number} k */
function blendInto(out, a, b, k) {
  if (!a || !b) return;
  for (const key in a) blendKey(out, a, b, key, k);                    // for…in: no key arrays per frame
  for (const key in b) if (!(key in a)) out[key] = b[key];
}

/** @param {any} out @param {any} a @param {any} b @param {string} key @param {number} k */
function blendKey(out, a, b, key, k) {
  const va = a[key], vb = b[key];
  if (typeof va === 'number' && typeof vb === 'number') { out[key] = va + (vb - va) * k; return; }
  if (isNumArray(va) && isNumArray(vb) && va.length === vb.length) {
    let o = out[key];
    if (!isNumArray(o) || o.length !== va.length || o === va || o === vb) o = out[key] = new Array(va.length);
    for (let i = 0; i < va.length; i++) o[i] = va[i] + (vb[i] - va[i]) * k;
    return;
  }
  if (va && vb && typeof va === 'object' && typeof vb === 'object' && !Array.isArray(va) && !Array.isArray(vb)) {
    let o = out[key];
    if (!o || typeof o !== 'object' || o === va || o === vb) o = out[key] = {};
    blendInto(o, va, vb, k);
    return;
  }
  out[key] = vb === undefined ? va : k < 0.5 ? va : vb;
}

/** @param {any} v */
const isNumArray = (v) => (Array.isArray(v) || ArrayBuffer.isView(v)) && v.length > 0 && typeof v[0] === 'number';

const AREAS_FROM_EMITTERS_OPTIONS = takes('areasFromEmitters', 'max minPx gain shape:pool|column join spread minEmis parallax view falloff onMaterial unit');

/**
 * SPILLS FROM WHAT GLOWS: the clusters of emissive px of a baked buffer → env.areas entries, so a lit opening, a
 * sign, a fire or a row of panes throws its pool on the planes behind without a hand-placed area. Each cluster of
 * emitters (px within `join` px of each other) becomes one spill at its centre, in its own mean colour, sized from its
 * box; the largest `max` are kept. Positions are WORLD px (what env.areas takes): a buffer with a parallax is mapped
 * back through its own view (layer px L = X · p + view / 2 · (1 − p)). The result is a constant of the bake: rigid.
 * @param {{ w?: number, h?: number, width?: number, height?: number, albedo: Uint8Array, aux: Uint8Array,
 *   parallax?: ArrayLike<number>, view?: ArrayLike<number> | null, x?: number, y?: number }} layer a PixelBuf or a BakedLayer
 * @param {{ max?: number, minPx?: number, gain?: number, shape?: 'pool' | 'column', join?: number, spread?: number,
 *   minEmis?: number, parallax?: ArrayLike<number> | number, view?: ArrayLike<number>, falloff?: number,
 *   onMaterial?: number, unit?: any }} [o]
 *   max areas (8) · minPx emissive px a cluster needs (6 at 640 × 360, by area) · gain (1) × the cluster's mean
 *   emissive · shape ('pool') · join px (8, scaled) · spread: pool size / the cluster's box (3) · minEmis byte (24)
 * @returns {Array<{ x: number, y: number, w: number, h: number, color: number[], gain: number, shape: string,
 *   falloff: number, onMaterial: number, px: number }>}
 */
export function areasFromEmitters(layer, o = {}) {
  AREAS_FROM_EMITTERS_OPTIONS(o);
  const W = (layer.w ?? layer.width) | 0, H = (layer.h ?? layer.height) | 0, a = layer.albedo, u = layer.aux;
  const view = o.view || layer.view || null, S = scaleOf(o.unit ?? (view || undefined));
  const cell = Math.max(2, Math.round(o.join ?? S.px(8))), minPx = o.minPx ?? S.count(6), minE = o.minEmis ?? 24;
  const cols = Math.ceil(W / cell), rows = Math.ceil(H / cell);
  // per cell: emissive px, sums of x, y, linear-ish r, g, b (sRGB bytes weighted by emis) and emis
  const n = new Float64Array(cols * rows * 7);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4, e = u[i + 1];
    if (u[i] === 0 || e < minE) continue;
    const c = (Math.floor(y / cell) * cols + Math.floor(x / cell)) * 7;
    n[c]++; n[c + 1] += x; n[c + 2] += y; n[c + 3] += a[i] * e; n[c + 4] += a[i + 1] * e; n[c + 5] += a[i + 2] * e; n[c + 6] += e;
  }
  // clusters: 8-connected cells that hold emitters
  const seen = new Uint8Array(cols * rows), stack = new Int32Array(cols * rows);
  const lin = (/** @type {number} */ v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const par = o.parallax ?? layer.parallax ?? 1, px = typeof par === 'number' ? par : par[0], py = typeof par === 'number' ? par : par[1];
  const vw = view ? view[0] : S.w, vh = view ? view[1] : S.h, lx = layer.x || 0, ly = layer.y || 0;
  const out = [];
  for (let s = 0; s < cols * rows; s++) {
    if (seen[s] || n[s * 7] === 0) continue;
    let sp = 0, cnt = 0, sx = 0, sy = 0, r = 0, g = 0, b = 0, es = 0, c0 = cols, c1 = -1, r0 = rows, r1 = -1;
    stack[sp++] = s; seen[s] = 1;
    while (sp > 0) {
      const k = stack[--sp], cx = k % cols, cy = (k / cols) | 0, q = k * 7;
      cnt += n[q]; sx += n[q + 1]; sy += n[q + 2]; r += n[q + 3]; g += n[q + 4]; b += n[q + 5]; es += n[q + 6];
      if (cx < c0) c0 = cx; if (cx > c1) c1 = cx; if (cy < r0) r0 = cy; if (cy > r1) r1 = cy;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
        const j = ny * cols + nx;
        if (!seen[j] && n[j * 7] > 0) { seen[j] = 1; stack[sp++] = j; }
      }
    }
    if (cnt < minPx) continue;
    const mx = sx / cnt + lx, my = sy / cnt + ly, spread = o.spread ?? 3;
    out.push({
      // layer px → world px at the point's own home (the inverse of world/bake.js worldToLayer1)
      x: Math.round(px !== 1 && px > 0 ? (mx - (vw / 2) * (1 - px)) / px : mx), y: Math.round(py !== 1 && py > 0 ? (my - (vh / 2) * (1 - py)) / py : my),
      w: Math.round((c1 - c0 + 1) * cell * spread), h: Math.round((r1 - r0 + 1) * cell * spread),
      color: [lin(r / es), lin(g / es), lin(b / es)], gain: Math.round((o.gain ?? 1) * (es / cnt / 255) * 1000) / 1000,
      shape: o.shape ?? 'pool', falloff: o.falloff ?? 0.75, onMaterial: o.onMaterial ?? 0.6, px: cnt,
    });
  }
  out.sort((p, q) => q.px - p.px || p.x - q.x || p.y - q.y);
  out.length = Math.min(out.length, Math.max(0, o.max ?? 8));
  return out;
}

/** squares of marks a frame can hold, floats of one; places their light can gather in, floats of one */
const FP_BINS = 512, FP_F = 6, FP_PLACES = 64, FP_P = 7;

const FLASH_POOLS_OPTIONS = takes('createFlashPools', 'cell max minPower radius hold gain kind on name unit');

/**
 * FLASH POOLS: the light of what BURSTS or strikes: a shower of sparks, a hammer blow, a shell that opens, a spell that
 * lands. It cannot go into the GI (a light that comes and goes makes far walls boil: steady glow is renderer.emit), and
 * one light per spark would take the place of every lamp. So the marks of a frame are gathered into the few places where
 * most of their light is, and each gets one light with gi: 0.
 *
 *   const pools = createFlashPools();
 *   // per frame, in render(), after the scene's own lamps:
 *   pools.addPoints(buf, n);                          // records of fx.points, slot 4 = alpha × emissive
 *   pools.add(hit.x, hit.y, 0xffc070, 12 * fade);     // or one by one
 *   pools.commit(r);                                  // the lights; empties the list
 *
 * A pool stands in the middle of its burst, wherever that is: there is no grid it could jump on, and a burst that flies
 * on takes it along px by px. Bursts up to `cell` px apart share one pool. From there to 3 × cell, two of a strength
 * slide apart, and the pool of a weaker one comes up in its place. The same marks in another order give the same lights.
 * Power counts marks: 1 = a 1 px spark at full glow (size × alpha × emissive). 0.15 gives a pool of intensity 1/8, 1 one
 * of 2/8, 16 one of 10/8 at the widest radius, which is all a pool gets. Strength moves in eighths, the radius by 4 px.
 * `hold`: strengths are worked out anew every 4th tick, and at once when a burst adds to the light, so a flash comes on
 * with its burst and fades in small steps; between, a pool only moves, when its burst has got 2 px away. In a loop
 * (r.loop) the count of ticks starts again with it.
 * Lights are added strongest first and only while r.lightsFree says there is room: no lamp fades for a flash. So call
 * commit() after the scene's own lights. No allocation after creation.
 * @param {{ cell?: number, max?: number, minPower?: number, radius?: ArrayLike<number>, hold?: number, gain?: number,
 *   kind?: string|number, on?: ArrayLike<number>|null, name?: string, unit?: any }} [o]
 *   cell px, about the size of one burst (48) · max lights (4, at most 8) · minPower a burst needs (0.15) · radius
 *   [least, most] px (24, 90) · hold ticks (4; 1 = every tick) · gain × every power (1) · kind, on, name: addLight's
 *   ('glow', which ranks behind the lamps and comes on at once; null; 'flash') · unit: what the px defaults scale with
 */
export function createFlashPools(o = {}) {
  FLASH_POOLS_OPTIONS(o);
  const K = scaleOf(o.unit).k, cell = Math.max(6, o.cell ?? 48 * K), bin = cell / 2, max = Math.min(8, Math.max(1, Math.round(o.max ?? 4)));
  const least = o.radius ? o.radius[0] : 24 * K, most = Math.max(least, o.radius ? o.radius[1] : 90 * K);
  const hold = Math.max(1, Math.round(o.hold ?? 4)), minPower = Math.max(0.01, o.minPower ?? 0.15), gain0 = o.gain ?? 1;
  const LIN = new Int32Array(256).map((_, i) => Math.round(hexToLinear(i)[2] * 4095));
  // the frame's marks, summed per square of `bin` px of the world: power, x, y, r, g, b (× power). Whole numbers (power
  // in 1024ths, place in 16ths of a px), so that a sum does not depend on the order of its parts
  const HASH = FP_BINS * 2 - 1, table = new Int16Array(FP_BINS * 2), slot = new Int16Array(FP_BINS);
  const S = new Float64Array(FP_BINS * FP_F), KX = new Int32Array(FP_BINS), KY = new Int32Array(FP_BINS);
  /** the squares in reading order (every sum below runs over them alike, whatever came first), their middle and power */
  const order = new Int16Array(FP_BINS), CX = new Float64Array(FP_BINS), CY = new Float64Array(FP_BINS), CW = new Float64Array(FP_BINS);
  /** places: the peak the climbs to them end on · the sums of their marks: x, y (× power), power, r, g, b, x² + y² (×
   *  power) · the same once neighbours have shared · the lights that makes: x, y, intensity, radius, r, g, b */
  const PX = new Float64Array(FP_PLACES), PY = new Float64Array(FP_PLACES);
  const P = new Float64Array(FP_PLACES * FP_P), G = new Float64Array(FP_PLACES * FP_P), A = new Float64Array(FP_PLACES * FP_P);
  /** what a place gives each other one (as odds against keeping it) · the power round each place */
  const ODDS = new Float64Array(FP_PLACES), ROUND = new Float64Array(FP_PLACES);
  // (numbers kept in typed arrays: a float in a variable that a closure captures is a heap number per assignment)
  const IN = new Float64Array(7), SUM = new Float64Array(2), Q = new Float64Array(2), AT = new Int32Array(2);
  /** where each light's burst has its middle (the light itself stands in the nearest air) */
  const AX = new Int32Array(max), AY = new Int32Array(max), AI = new Float64Array(max);
  const lights = Array.from({ length: max }, () => ({ x: 0, y: 0, color: new Float32Array(3), intensity: 0, radius: 0, kind: o.kind ?? 'glow', gi: 0, on: o.on ?? null, name: o.name ?? 'flash' }));
  let bins = 0, held = 0, beat = NaN;
  const smooth = (/** @type {number} */ x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

  /** the mark in IN joins its square */
  function take() {
    const w = Math.round(IN[6] * 1024);
    if (!(w > 0)) return;
    const bx = Math.floor(IN[0] / bin), by = Math.floor(IN[1] / bin);
    let h = (Math.imul(bx, 73856093) ^ Math.imul(by, 19349663)) & HASH, i = table[h] - 1;
    while (i >= 0 && (KX[i] !== bx || KY[i] !== by)) { h = (h + 1) & HASH; i = table[h] - 1; }
    if (i < 0) {
      if (bins === FP_BINS) return;
      i = bins++; table[h] = i + 1; slot[i] = h; KX[i] = bx; KY[i] = by;
      S.fill(0, i * FP_F, i * FP_F + FP_F);
    }
    const s = i * FP_F;
    S[s] += w; S[s + 1] += w * Math.round((IN[0] - bx * bin) * 16); S[s + 2] += w * Math.round((IN[1] - by * bin) * 16);
    S[s + 3] += w * IN[3]; S[s + 4] += w * IN[4]; S[s + 5] += w * IN[5];
    SUM[0] += w;
  }

  /** Climb from (Q[0], Q[1]) to the middle of the marks round it: the mean of what lies within a cell, near marks first,
   *  again and again, to a px or so (it says which burst a square belongs to, not where the light stands).
   *  @param {number} n places known so far @returns {number} the known place it runs into, or −1 */
  function climb(n) {
    for (let it = 0; it < 12; it++) {
      let w = 0, x = 0, y = 0, lo = 0, hi = bins;
      // (reading order: only the rows of squares a cell up and down count)
      while (lo < hi) { const c = (lo + hi) >> 1; if (CY[c] < Q[1] - cell - bin) lo = c + 1; else hi = c; }
      for (let i = lo; i < bins; i++) {
        const dy = CY[i] - Q[1];
        if (dy > cell + bin) break;
        const dx = CX[i] - Q[0], u = 1 - (dx * dx + dy * dy) / (cell * cell);
        if (u <= 0) continue;
        const k = CW[i] * u * u;
        w += k; x += k * dx; y += k * dy;
      }
      x /= w; y /= w;
      Q[0] += x; Q[1] += y;
      for (let k = 0; k < n; k++) if (Math.abs(PX[k] - Q[0]) + Math.abs(PY[k] - Q[1]) < 3) return k;
      if (Math.abs(x) + Math.abs(y) < 1) break;
    }
    return -1;
  }

  /** The lights the marks ask for → A. @returns {number} how many */
  function gather() {
    for (let i = 0; i < bins; i++) {
      let j = i;
      for (; j > 0; j--) { const q = order[j - 1]; if (KY[q] < KY[i] || (KY[q] === KY[i] && KX[q] < KX[i])) break; order[j] = q; }
      order[j] = i;
    }
    for (let i = 0; i < bins; i++) {
      const c = order[i], s = c * FP_F;
      CX[i] = KX[c] * bin + S[s + 1] / S[s] / 16; CY[i] = KY[c] * bin + S[s + 2] / S[s] / 16; CW[i] = S[s] / 1024;
    }
    // places: every square belongs to the one its climb ends on, or to one 3/4 of a cell off (a ring or a row of sparks
    // has no peak, its squares end anywhere along it)
    let n = 0;
    for (let i = 0; i < bins; i++) {
      Q[0] = CX[i]; Q[1] = CY[i];
      let k = climb(n);
      if (k < 0) {
        let d = 0.5625 * cell * cell;
        for (let j = 0; j < n; j++) { const dx = PX[j] - Q[0], dy = PY[j] - Q[1], e = dx * dx + dy * dy; if (e < d) { d = e; k = j; } }
      }
      if (k < 0) {
        if (n === FP_PLACES) continue;
        k = n++; PX[k] = Q[0]; PY[k] = Q[1];
        P.fill(0, k * FP_P, k * FP_P + FP_P);
      }
      const p = k * FP_P, s = order[i] * FP_F, w = CW[i], x = CX[i], y = CY[i];
      P[p] += w * x; P[p + 1] += w * y; P[p + 2] += w; P[p + 3] += S[s + 3]; P[p + 4] += S[s + 4]; P[p + 5] += S[s + 5]; P[p + 6] += w * (x * x + y * y);
    }
    // Neighbours share: fully up to a cell apart, not at all from three on. The weaker hands its light to the stronger
    // and fades where it is, equals meet in the middle. So the places of one burst are one light, one that parts slides
    // apart, and a strong one that flies past a weak one does not drag the other's light along. (As odds, so that a
    // neighbour that comes near counts by how near it is, however strong it is)
    G.fill(0, 0, n * FP_P);
    for (let k = 0; k < n; k++) {
      const p = k * FP_P, w = P[p + 2], x = P[p] / w, y = P[p + 1] / w;
      let odds = 1, round = 1;
      for (let j = 0; j < n; j++) {
        ODDS[j] = 0;
        if (j === k) continue;
        const q = j * FP_P, v = P[q + 2], dx = P[q] / v - x, dy = P[q + 1] / v - y, s = 1 - smooth((Math.sqrt(dx * dx + dy * dy) / cell - 1) / 2);
        if (s <= 0) continue;
        const f = v / w, share = Math.min(1 - 1e-6, s * (1 - 1 / (1 + f * f * f * f))), u = 1 - s * (1 - 1 / Math.sqrt(1 + f));
        ODDS[j] = share / (1 - share);
        odds += ODDS[j]; round += 1 / (u * u) - 1;
      }
      ODDS[k] = 1; ROUND[k] = w * round;
      for (let j = 0; j < n; j++) if (ODDS[j] > 0) for (let c = 0; c < FP_P; c++) G[j * FP_P + c] += ODDS[j] / odds * P[p + c];
    }
    // lights: as strong as all the power round the place makes it, by the part of it that is here
    let m = 0;
    for (let k = 0; k < n; k++) {
      const p = k * FP_P, a = m * FP_P, w = G[p + 2], all = ROUND[k];
      if (all < minPower) continue;
      const x = G[p] / w, y = G[p + 1] / w, X = Math.round(x), Y = Math.round(y), I = Math.min(1.25, 0.3 * Math.sqrt(all)) * w / all;
      let j = 0;
      while (j < m && Math.abs(A[j * FP_P] - X) + Math.abs(A[j * FP_P + 1] - Y) > 2) j++;
      if (j < m) { A[j * FP_P + 2] += I; continue; }
      const top = Math.max(G[p + 3], G[p + 4], G[p + 5], 1);
      A[a] = X; A[a + 1] = Y; A[a + 2] = I; A[a + 4] = G[p + 3] / top; A[a + 5] = G[p + 4] / top; A[a + 6] = G[p + 5] / top;
      // as wide as its power makes it (the widest at 16), and never narrower than its marks lie apart
      A[a + 3] = Math.max(least + (most - least) * Math.min(1, Math.sqrt(all) / 4), 1.6 * Math.sqrt(Math.max(0, G[p + 6] / w - x * x - y * y)));
      m++;
    }
    return m;
  }
  /** The strongest of the `m` in A → lights[0 … held − 1]. What gets no light of its own adds to the nearest of them
   *  (whole within a cell, nothing from two on), so a ring of sparks does not go dark as it opens. */
  function pick(/** @type {number} */ m) {
    held = Math.min(m, max);
    for (let i = 0; i < held; i++) {
      let t = 0;
      for (let j = 1; j < m; j++) if (A[j * FP_P + 2] > A[t * FP_P + 2]) t = j;
      const a = t * FP_P, l = lights[i];
      AX[i] = A[a]; AY[i] = A[a + 1]; AI[i] = A[a + 2];
      l.radius = Math.min(most, Math.max(least, Math.round(A[a + 3] / 4) * 4));
      l.color[0] = A[a + 4]; l.color[1] = A[a + 5]; l.color[2] = A[a + 6];
      A[a + 2] = 0;
    }
    if (m > held) for (let j = 0; j < m; j++) {
      const a = j * FP_P;
      if (A[a + 2] <= 0) continue;
      let t = 0, d = Infinity;
      for (let i = 0; i < held; i++) { const dx = A[a] - AX[i], dy = A[a + 1] - AY[i], e = dx * dx + dy * dy; if (e < d) { d = e; t = i; } }
      AI[t] += A[a + 2] * (1 - smooth(Math.sqrt(d) / cell - 1));
    }
    for (let i = 0; i < held; i++) lights[i].intensity = Math.round(Math.min(1.25, AI[i]) * 8) / 8;
  }
  /** Between two picks a light keeps its strength, and its column and its row until its burst has got 2 px off them
   *  (each on its own: a burst that flies level must not make its pool tremble up and down). One light per burst. */
  function follow(/** @type {number} */ m) {
    for (let i = 0; i < held; i++) {
      let t = -1, d = cell;
      for (let j = 0; j < m; j++) { if (A[j * FP_P + 2] <= 0) continue; const e = Math.abs(A[j * FP_P] - AX[i]) + Math.abs(A[j * FP_P + 1] - AY[i]); if (e < d) { d = e; t = j; } }
      if (t < 0) continue;
      const a = t * FP_P;
      if (Math.abs(A[a] - AX[i]) > 1) AX[i] = A[a];
      if (Math.abs(A[a + 1] - AY[i]) > 1) AY[i] = A[a + 1];
      A[a + 2] = 0;
    }
  }

  return {
    /** One mark. @param {number} x @param {number} y world px @param {number|ArrayLike<number>} color 0xRRGGBB, or linear rgb @param {number} power 1 = a 1 px spark at full glow */
    add(x, y, color, power) {
      IN[0] = x; IN[1] = y; IN[6] = power * gain0;
      if (typeof color === 'number') { IN[3] = LIN[(color >> 16) & 255]; IN[4] = LIN[(color >> 8) & 255]; IN[5] = LIN[color & 255]; }
      else { IN[3] = Math.round(color[0] * 4095); IN[4] = Math.round(color[1] * 4095); IN[5] = Math.round(color[2] * 4095); }
      take();
    },
    /** `n` records of fx.points (FX_POINT_STRIDE: x, y, size, 0xRRGGBB, alpha × emissive, unused). @param {ArrayLike<number>} buf @param {number} n @param {number} [gain] × every power (1) */
    addPoints(buf, n, gain = 1) {
      for (let i = 0, a = 0; i < n; i++, a += 6) {
        const c = buf[a + 3];
        IN[0] = buf[a]; IN[1] = buf[a + 1]; IN[6] = Math.max(1, buf[a + 2]) * buf[a + 4] * gain * gain0;
        IN[3] = LIN[(c >> 16) & 255]; IN[4] = LIN[(c >> 8) & 255]; IN[5] = LIN[c & 255];
        take();
      }
    },
    /** Add the lights of what was gathered since the last call (call it once a frame, after the scene's own lamps).
     *  @param {{ time: number, addLight: (l: any) => void, lightsFree?: number, loop?: number, openNear?: (x: number, y: number, out: any) => boolean }} r the renderer @returns {number} lights added */
    commit(r) {
      let tick = Math.floor(r.time * 60 + 1e-3);
      const T = r.loop > 0 ? Math.round(r.loop * 60) : 0;
      if (T > 0) tick -= Math.floor(tick / T) * T;
      const now = Math.floor(tick / hold);
      const m = gather();
      if (now !== beat || SUM[0] > SUM[1] * 1.25 + 128) { pick(m); beat = now; SUM[1] = SUM[0]; } else follow(m);
      for (let i = 0; i < bins; i++) table[slot[i]] = 0;
      bins = 0; SUM[0] = 0;
      const room = r.lightsFree ?? max;
      let n = 0;
      for (let i = 0; i < held && n < room; i++) {
        const l = lights[i];
        if (l.intensity <= 0) continue;
        l.x = AX[i]; l.y = AY[i];
        // (a burst round an anvil or on the floor may have its middle in the solid: the light goes to the nearest air)
        if (r.openNear) { if (!r.openNear(l.x, l.y, AT)) continue; l.x = AT[0]; l.y = AT[1]; }
        r.addLight(l); n++;
      }
      return n;
    },
  };
}

// the key light in one call (lightenv.js), reachable from the barrel through this file
export { keyLight, keyFace } from './lightenv.js';
// the light on the CPU, in both directions (tools, palettes, tests)
export { lightModel, shown, shownHex, albedoFor, rampShown, rampFor, shownRange, snapEntry, lampLight, giFromView, shadeBuffer, glossLevel } from './shade.js';
