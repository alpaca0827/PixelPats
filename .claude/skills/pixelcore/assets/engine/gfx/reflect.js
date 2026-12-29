// @ts-check
// REFLECTION — any surface, on any plane, mirrors what stands across a LINE. One operator in two forms:
//
//   bakeReflection(dst, src, o)   BAKED into a buffer's own px (rigid: the way every plane behind the play plane gets
//                                 its mirror, and the way a still play-plane surface does)
//   createReflection(o)           PER FRAME, a live kit: what moves on the play plane (actors, lamps, anything a kit
//                                 draws) shows in the surface as the frame has it. A lamp over it (neon, a street lamp)
//                                 throws its long streak with kit.light(x, y, color, radius), once a frame
//
// The line is a ROW (`axis: 'y'`: a floor, a liquid, wet ground, a polished ceiling) or a COLUMN (`axis: 'x'`: a pane,
// a polished wall, a mirror). The region lies on one side of it and shows the other side, flipped. Shared knobs:
//   stretch   source px per reflected px across the line (1). > 1 COMPRESSES the image toward the line: more of the
//             scene in fewer rows, as on a surface seen at a shallow angle; < 1 draws it taller (each source row
//             repeated). A surface h px deep shows only the h × stretch px beyond its line: a thin strip seen in
//             section (a trough, a puddle, a canal a few px deep) sets stretch = px of scene to show / px of strip
//   row       px per broken row (column), jitter px of sideways slip per row, gap share of rows dropped at the far
//             edge: ROUGHNESS as breaks      · smear px a row is held over at the far edge: roughness as a smear
//   run       px along the line one break or slip is long; 0: the whole row. A row that drops out whole is gone from what
//             stands over the surface at its full width, however high or squeezed that is: a ripple under a person, a ruled
//             line (a bar that flashes, per frame) under a skyline, a bridge or a row of lamps. So the default is mirrorRun():
//             14 px on a surface four times as long or longer (from there on no row goes whole), 0 on a shorter one
//   roll      per frame: how often a second a break is thrown anew, EACH AT A MOMENT OF ITS OWN: the surface moves a little on
//             every frame and never jumps. Not given: 1.5, calm water, and one more for every 20 px/s of steady wind (ctx.wind),
//             at most 8. 4 to 8 glitters, 0 stands. streak: { roll } is the same for the streaks of lamps alone.
//             hz is not that: it is how often the FIELD is read. (Without a field an hz you give still throws all breaks at once,
//             hz times a second, as it did before roll was there)
//   still     ICE, polished stone, black glass: true = no row missing, none slipped, and per frame no step of its own: the
//             image moves only where what is mirrored moves. It sets the defaults of gap, jitter, hz and roll to 0, for the
//             streaks of lamps too; one you give still counts ({ still: true, gap: 0.2 }: old ice, broken but at rest)
//   fade      share of the reflection lost at the far edge (an ordered dither when baked: tones stay ramp tones)
//   field     a displacement Field (live/field.js, or any object with rows() / cols()): its whole-px answer shifts
//             the rows, so the surface moves with whatever drives the field (wind, a wave, a ripple, a pulse)
//   onMat     only where the px's MATERIAL reflects (gfx/material.js: reflect > 0), by that share
//   tint      per frame: one tint, or a list from the line to the far edge ([0xd4dce8, 0x9fb0c8, 0x7088a8]: water that darkens
//             toward the eye). Baked: `tone` is told how far a px lies from its line, 0..1
//
// MORE THAN ONE LINE. What stands ON the surface is mirrored at its own foot, not at the far shore: people on ice, posts in
// a wet street, a queue on a polished floor. Per frame: kit.stand(x, foot, w, h, z), once a frame for each (at most 64), and
// kit.light(x, y, color, radius, foot) for a lamp that stands on it; leave `line` out when there is nothing else to mirror.
// Baked: `line` may be a CURVE, (x) => row, the edge of a pond or a bank: each column shows what stands above its own row, and
// the px before the curve stay as they are.
//
// EACH PLANE MIRRORS ITSELF. A plane behind the play plane bakes its own reflection into its own px:
//     bakeReflection(L, L, { line: ctx.toLayerY(name, lineWorldY), tone })
// so it scrolls with the plane and never re-forms. The surface on a NEARER plane leaves those px open (or lays a tint
// over them with fx `on`). Only what stands in the play band is mirrored per frame: createReflection({ src: play band }).
// A baked reflection that must move in time is a row warp over the baked band (live/painted.js createWarp), not a
// re-bake. THE LINE MOVES TOO: a field answers twice — rows() shifts the copy ALONG the line (the breaks slide), cols()
// LIFTS the line itself per column (per row on a column mirror: rows() at the line), so the image rides the surface's
// own swell in whole-px runs; `lift` scales it (0 / false = a still line). The lift does not grow with `stretch`: where
// the line dips n px the EDGE of the image dips n px (those px show the surface itself), and the image under it slides
// by no more than 2 n source rows at any stretch (exactly 2 n at stretch 1, where the copy mirrors about the lifted
// line; none under a 1 px lift from stretch 1.5 up), so a compressed mirror of a banded source (a sky, strata, a
// tide line) keeps its bands in line from run to run. Lights: kit.light(x, y, color, radius) per
// frame for each light on the far side of the line draws its streak from the line into the surface — down a floor, up a
// ceiling, sideways across a pane or a wall — in the LIGHT'S OWN colour (additive, flat rows) — give the surface material a low
// `receive` and the lamp no longer multiplies into the albedo: the surface stays in its own ramp and the light reads
// as light.

/** core/rng.js hash2, copied bit for bit (gfx/ imports nothing outside itself but core/scale.js): the rows of
 *  paint/water.js reflectBand, a preset of this operator, depend on it. @param {number} x @param {number} y @param {number} seed */
function hash2(x, y, seed) {
  let h = (Math.imul(x | 0, 0x27D4EB2D) ^ Math.imul(y | 0, 0x165667B1) ^ Math.imul(seed | 0, 0x9E3779B1)) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D) >>> 0;
  h = Math.imul(h ^ (h >>> 12), 0x297A2D39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
import { stepRate } from '../core/period.js';
import { scaleOf } from '../core/scale.js';
import { takes } from '../core/options.js';
import { materialField } from './material.js';

const BAYER4 = Uint8Array.of(0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
const CT = 0, CCAMX = 2, CCAMY = 3, CLOOP = 6;     // LiveCtx.v slots (live/core.js; no import: gfx stands alone)

/**
 * @typedef {Object} BakeReflectOptions
 * @property {'x'|'y'} [axis]     'y' (default): the line is the ROW `line`; 'x': the COLUMN `line`
 * @property {number | ((along: number) => number)} line   the mirror line in src px (row or column; the first px PAST it when the
 *                                region lies below / right of it); a function of the column (row): a line that bends. The image
 *                                then starts at the curve in every column, and the region only cuts it
 * @property {number} [x] @property {number} [y] @property {number} [w] @property {number} [h]
 *   the region of dst that shows the reflection. Default: from the line to the buffer's far edge, the full other
 *   extent. Its edge nearest the line is the mirror's foot: px d from that edge shows the source px d·stretch from
 *   the line. A region whose centre lies before the line (above a row, left of a column) shows the far side instead.
 * @property {number} [shift]     src px along the line of dst px 0 along it (0: the same column / row)
 * @property {(c: number, under: number, reflect: number, far: number, x: number, y: number) => number} [tone]  reflected colour →
 *                                the colour written (a ramp step down, a mix toward `under`, the surface's own colour there, by
 *                                `reflect`, the px's material share with onMat, else 1; by `far`, 0 at the line .. 1 at the far
 *                                edge); identity when omitted
 * @property {number} [gap]       0..1 share of rows dropped at the far edge (0.45)
 * @property {number} [jitter]    px a row slips sideways, growing to the far edge (2)
 * @property {number} [row]       px per row (1)
 * @property {number} [run]       px along the line one break or slip is long; 0 = whole rows. Default mirrorRun(): 14 px where
 *                                the region is 56 px long or longer, else 0
 * @property {boolean} [still]    ice, polished stone, black glass: gap and jitter are 0 unless given
 * @property {number} [stretch]   source px per reflected px across the line (1)
 * @property {number} [smear]     px a row is held over along the line at the far edge (0)
 * @property {number} [fade]      0..1 share lost at the far edge, as an ordered dither (0)
 * @property {number} [strength]  0..1 share of px that take the reflection, as an ordered dither (1)
 * @property {number} [emis]      share of the source's emissive the reflection keeps (0.5)
 * @property {{ rows: Function, cols: Function, update?: Function } | null} [field]  displacement field: rows() shift
 *                                the rows of an axis-'y' mirror, cols() the columns of an axis-'x' one, in whole px
 * @property {number} [t]         seconds the field is stepped to before it is read (0: as it stands)
 * @property {(x: number, y: number) => boolean} [keep]   false = leave that dst px alone
 * @property {boolean} [onMat]    only dst px whose material has reflect > 0 (default false); the share goes to `tone`
 * @property {'tint'|'put'} [mode]  'tint' (default): recolour dst px that EXIST, keeping their depth, normal, occluder
 *                                and material (paint the surface first); 'put': write with dst's brush, empty px too
 * @property {'past'|'before'} [side]  which side of the line the region lies on (default: by its centre)
 * @property {number} [seed]
 */

const BAKE_REFLECTION_OPTIONS = takes('bakeReflection', 'axis:x|y line x y w h shift tone gap jitter row run still stretch smear fade strength emis field t keep onMat mode:put|tint side:past|before seed');

/**
 * Mirror what stands across a line of `src` into a region of `dst` (the same buffer, or the plane it reflects), in
 * dst's own px: see the header. @param {import('./pixelbuf.js').PixelBuf} dst
 * @param {import('./pixelbuf.js').PixelBuf} src @param {BakeReflectOptions} o
 * @returns {number} px written
 */
export function bakeReflection(dst, src, o) {
  BAKE_REFLECTION_OPTIONS(o);
  const ax = o.axis === 'x', from = Math.round((ax ? o.y : o.x) ?? 0), many = Math.max(0, Math.round((ax ? o.h : o.w) ?? (ax ? dst.h : dst.w) - from));
  // a line that bends: its row (column) for each px along it; `line` is then the one that comes first, `mid` their mean
  const bends = typeof o.line === 'function' ? Int16Array.from({ length: many }, (_, i) => Math.round(/** @type {(a: number) => number} */ (o.line)(from + i))) : null;
  const line = bends ? bends.reduce((a, b) => Math.min(a, b), 32767) : Math.round(/** @type {number} */ (o.line)), mid = bends ? bends.reduce((a, b) => a + b, 0) / Math.max(1, many) : line;
  const seed = o.seed ?? 1, gap = o.gap ?? (o.still ? 0 : 0.45), jit = o.jitter ?? (o.still ? 0 : 2), rowH = Math.max(1, Math.round(o.row ?? 1));
  const stretch = o.stretch ?? 1, ek = o.emis ?? 0.5, tone = o.tone, smear = o.smear ?? 0, fade = o.fade ?? 0;
  const strength = o.strength ?? 1, put = o.mode === 'put', onMat = !!o.onMat, keep = o.keep;
  // region, then (along, across) extents
  const rx = Math.round(o.x ?? (ax ? line : 0)), ry = Math.round(o.y ?? (ax ? 0 : line));
  const rw = Math.round(o.w ?? dst.w - rx), rh = Math.round(o.h ?? dst.h - ry);
  if (!(rw > 0 && rh > 0)) return 0;
  const a0 = ax ? ry : rx, aN = ax ? rh : rw, c0 = ax ? rx : ry, cN = ax ? rw : rh;
  const past = o.side ? o.side === 'past' : c0 + cN / 2 >= mid, sh = o.shift ?? 0, run = o.run ?? mirrorRun(aN, gap);
  // how far the far edge lies from the line, where that is most
  const deep = Math.max(1, bends ? (past ? c0 + cN - 1 - line : bends.reduce((a, b) => Math.max(a, b), 0) - 1 - c0) : cN - 1);
  const srcA = ax ? src.h : src.w, srcC = ax ? src.w : src.h;
  // the field's whole-px shift per row (axis y) or column (axis x) of the region
  /** @type {Int16Array | null} */ let fs = null;
  const fld = o.field;
  if (fld) {
    if (o.t && fld.update) fld.update(o.t);
    fs = new Int16Array(cN);
    if (ax) {
      const lift = new Float32Array(cN);
      fld.cols(c0, cN, 1, a0 + (aN >> 1), lift);
      for (let j = 0; j < cN; j++) fs[j] = Math.round(lift[j]);
    } else fld.rows(c0, cN, a0 + (aN >> 1), fs);
  }
  const brushEmis = dst.emis;
  let n = 0;
  for (let j = 0; j < cN; j++) {
    const row = Math.floor(j / rowH), moved = fs ? fs[past ? j : cN - 1 - j] : 0;
    let t = j / deep, slip = jit * (0.3 + 0.7 * t);
    // a row drops out and slips whole, or in runs: a length and a start of its own, then each run by itself (as fx.mirror does)
    const len = run > 0 ? Math.max(1, run * (0.5 + hash2(row, 3, seed))) : 0, off = len > 0 ? run * hash2(row, 4, seed) : 0;
    let gone = hash2(row, 2, seed) < gap * t, dx = Math.round(slip * (hash2(row, 1, seed) * 2 - 1)) + moved, at = NaN;
    if (len === 0 && gone && !bends) continue;
    let sc = past ? line - 1 - Math.floor(j * stretch) : line + Math.floor(j * stretch), d = 0;
    if (!bends && (sc < 0 || sc >= srcC)) break;
    const C = past ? c0 + j : c0 + cN - 1 - j;
    let sm = smear > 1 ? Math.max(1, Math.round(smear * t)) : 1, kRow = strength * (1 - fade * t);
    for (let i = 0; i < aN; i++) {
      const A = a0 + i;
      if (bends) {
        // the breaks stay level, as ripples do; how much of them there is goes by the px's way from its own line
        d = past ? C - bends[i] : bends[i] - 1 - C;
        if (d < 0) continue;
        t = d / deep; slip = jit * (0.3 + 0.7 * t); kRow = strength * (1 - fade * t); if (smear > 1) sm = Math.max(1, Math.round(smear * t));
        if (len === 0) { if (hash2(row, 2, seed) < gap * t) continue; dx = Math.round(slip * (hash2(row, 1, seed) * 2 - 1)) + moved; }
      }
      if (len > 0) {
        const q = Math.floor((A + off) / len);
        if (q !== at) { at = q; gone = hash2(row, 6 + 2 * q, seed) < gap * t; dx = Math.round(slip * (hash2(row, 5 + 2 * q, seed) * 2 - 1)) + moved; }
        if (gone) continue;
      }
      let sa = sh + A + dx;
      if (sm > 1) sa = Math.floor(sa / sm) * sm + (sm >> 1);
      if (sa < 0 || sa >= srcA) continue;
      if (bends) {
        // (as far above the line of the column it is read from: a slip never reads the surface itself)
        const b = bends[Math.max(0, Math.min(aN - 1, sa - sh - a0))]; sc = past ? b - 1 - Math.floor(d * stretch) : b + Math.floor(d * stretch);
        if (sc < 0 || sc >= srcC) continue;
      }
      const X = ax ? C : A, Y = ax ? A : C, sx = ax ? sc : sa, sy = ax ? sa : sc;
      if (!src.has(sx, sy) || (keep && !keep(X, Y))) continue;
      // a reflective material only GATES a baked reflection (a dither by its share would stipple the whole surface):
      // how strong it reads is the caller's `tone`, which gets the surface's own colour to mix toward on its ramp
      const rf = onMat ? materialField(dst.matAt(X, Y), 3) : 1;
      if (rf <= 0) continue;
      if (kRow < 1 && (BAYER4[(X & 3) + (Y & 3) * 4] + 0.5) / 16 >= kRow) continue;
      const c = src.colorAt(sx, sy), e = src.aux[(sy * src.w + sx) * 4 + 1], col = tone ? tone(c, put ? c : dst.colorAt(X, Y), rf, t, X, Y) : c;
      if (put) { dst.emis = Math.round(e * ek); dst.put(X, Y, col); }
      else {
        if (!dst.has(X, Y)) continue;
        dst.tint(X, Y, col);
        if (e > 0) dst.setEmis(X, Y, Math.round(e * ek));
      }
      n++;
    }
  }
  dst.emis = brushEmis;
  return n;
}

const MAX_LIGHTS = 16, MAX_STAND = 64, MAX_RUNS = 64, MAX_LIFTS = 24, MAX_RECORDS = 192;

/** the default run at full size and in a small frame, px; how many of them a surface is long before its rows break in runs */
const RUN = 14, RUN_MIN = 8, RUNS = 4;

/**
 * The `run` (px one break is long, 0 = whole rows) that keeps ruled lines out of a mirror: see the header. Both forms here,
 * paint/water.js reflectBand and the mirror of createMedium (cut) use it when none is given; for fx.mirrorStyle({ run }) of
 * your own call it yourself.
 * @param {number} along px of the whole surface along the line, not of one record of it @param {number} [gap] its share of dropped rows
 * @param {any} [unit] the frame (core/scale.js scaleOf) @returns {number}
 */
export function mirrorRun(along, gap = 0.35, unit) {
  if (!(gap > 0) || along < RUNS * RUN_MIN) return 0;                // (and the frame is not asked for)
  const run = Math.max(RUN_MIN, Math.round(RUN * scaleOf(unit).k));
  return along >= RUNS * run ? run : 0;
}

/** rolls a second in calm water, px/s of steady wind (in a frame of the default size) for one more, the most; steps before a mirror without a loop comes round */
const CALM = 1.5, WIND = 20, MOST = 8, ROUND = 65536;

/**
 * How often a second a break of a mirror is thrown anew when nobody says (`roll` in the header): 1.5 in calm water, more in the wind.
 * @param {{ mean?: () => number } | null} [wind] ctx.wind @param {any} [unit] the frame (core/scale.js scaleOf) @returns {number}
 */
export function mirrorRoll(wind, unit) {
  const w = wind && wind.mean ? Math.abs(wind.mean()) : 0;
  return w > 0 ? Math.min(MOST, CALM + w / (WIND * scaleOf(unit).k)) : CALM;
}

/**
 * One tick of the clock of a mirror's breaks: out becomes [phase, steps], for fx.mirrorStyle({ roll: out }) and streakStyle({ roll: out }).
 * In a loop the phase is a function of the time, and the last step meets the first.
 * @param {Float64Array} out kept between ticks @param {number} dt s @param {any} ctx LiveCtx (its clock and loop) or nothing
 * @param {number} roll how often a second a break is thrown anew (0: never) @returns {Float64Array} out
 */
export function rollBreaks(out, dt, ctx, roll) {
  const T = ctx ? ctx.v[CLOOP] : 0;
  if (!(roll > 0)) { out[0] = 0; out[1] = 1; }
  else if (T > 0) { out[1] = Math.max(1, Math.round(T * roll)); out[0] = (ctx.v[CT] / T - Math.floor(ctx.v[CT] / T)) * out[1]; }
  else { out[1] = ROUND; out[0] = (out[0] + dt * roll) % ROUND; }
  return out;
}

const REFLECTION_OPTIONS = takes('createReflection', 'axis:x|y line x y w h on onMat src tint alpha field hz roll streaks plane gap jitter row run still stretch fade smear seed z lift streak unit', '',
  { streak: 'gain len alpha glint roll' });

/**
 * A reflective surface per frame: the region (x, y, w, h; world px, or the plane's own layer px with `plane`) shows
 * the frame across the line, broken, tinted and faded as asked, moved by `field`, on the px `on` / `onMat` allow.
 * It mirrors what is drawn, whatever drew it. What stands IN the surface, each at a depth of its own (legs, posts, boats), has its own line:
 *
 *   const lake = life.add(createReflection({ x: 0, y: 210, w: W, h: H - 210, line: 210, field: air }));      // the far shore
 *   for (const f of feet) lake.stand(f.x, f.y, 26, 60, f.z);      // every frame, before life.drawFx: 26 px wide, 60 px up from its foot, drawn at depth f.z
 *
 * Without `line` it shows only what stands, inside its region.
 * Add it to a life manager (life.add) or call update(dt) and drawFx(r.fx, ctx) yourself; drawFx needs ctx only for
 * a `plane`. Lengths are px of your frame; the defaults of jitter and row stay whole px.
 * @param {{ axis?: 'x'|'y', line?: number, x: number, y: number, w: number, h: number, on?: ArrayLike<number> | null,
 *   onMat?: boolean, src?: ArrayLike<number> | null, tint?: number | number[], alpha?: number, field?: any, hz?: number, roll?: number,
 *   streaks?: boolean, plane?: { z?: number, parallax?: number | ArrayLike<number> } | null, gap?: number,
 *   jitter?: number, row?: number, run?: number, still?: boolean, stretch?: number, fade?: number, smear?: number, seed?: number, z?: number,
 *   lift?: number | boolean, streak?: { gain?: number, len?: number, alpha?: number, glint?: boolean, roll?: number }, unit?: any }} o
 *   on: depth band [z0, z1] the reflection may land on · onMat: only on reflective materials · src: depth band of
 *   what is mirrored (the play band; null = anything) · tint 0xRRGGBB multiplier, or a list of them from the line to the far
 *   edge, in bands of equal depth · alpha · hz: how often a second
 *   the field is read (6; 0 = once) · roll: how often a second a break is thrown anew, each at a moment of its own (mirrorRoll():
 *   1.5, more in the wind; 0 = they stand) · still: ice, polished stone, black glass: gap, jitter, hz and roll are 0 unless
 *   given, and the streaks of lamps are whole · streaks: draw the lights given to light() (true) · z: hidden behind
 *   anything nearer · stretch: source px per reflected px across the line (1): > 1 compresses the image (a region h px
 *   deep shows the h × stretch px beyond the line: what a thin strip seen in section needs), < 1 draws it taller ·
 *   gap 0..1 share of rows dropped at the far edge (0.35) · jitter px a row slips along the line (1) · row px per
 *   broken row (1) · run px: the breaks come in runs about this long along the line, not in whole rows (0 = whole rows; default
 *   mirrorRun(): 14 from 56 px of surface on) · fade 0..1 share lost at the far edge (0) · smear px a row is held over at the
 *   far edge (0) ·
 *   lift: how far the field moves the LINE (1; a gain on field.cols for a row mirror, on field.rows at
 *   the line for a column mirror; 0 / false = the line stands still, only the copy shifts). The image's edge follows
 *   the lifted line px for px at any stretch; the image under it slides by at most twice the lift in source rows (see
 *   the header) · streak.glint: a column mirror also shows the light's mirror image as a flat glint (true)
 */
export function createReflection(o) {
  REFLECTION_OPTIONS(o);
  // (the frame's scale is read when a streak is first drawn, not here: a kit built at a module's top level, before the
  // app has set its frame, still takes its one scaled default from the right frame)
  /** @type {import('../core/scale.js').Scale | null} */ let S = o.unit !== undefined && o.unit !== null ? scaleOf(o.unit) : null;
  const ax = o.axis === 'x', still = !!o.still, hz = (o.hz ?? (still ? 0 : 6)) > 0 ? Math.max(0.5, o.hz ?? 6) : 0, tints = Array.isArray(o.tint) ? o.tint : [o.tint ?? 0xffffff], alpha = o.alpha ?? 1;
  /** no line of its own: it shows what stand() and light() name */
  const open = o.line === undefined || o.line === null, LINE = open ? 0 : /** @type {number} */ (o.line);
  const field = o.field || null, plane = o.plane || null;
  if (field && typeof (ax ? field.cols : field.rows) !== 'function') throw new Error("createReflection: `field` is a Field with rows() and cols(), createField('wind', { amp: 2 }): a Wind is not one");
  const pp = plane ? plane.parallax ?? 1 : 1, ppx = typeof pp === 'number' ? pp : pp[0], ppy = typeof pp === 'number' ? pp : pp[1];
  const across = ax ? o.w : o.h;
  const ON = { blend: /** @type {'alpha'} */ ('alpha'), lit: false, gain: 1, absorb: 1, air: false, z: o.z ?? 0, on: o.on ?? null, onMat: !!o.onMat };
  const ADD = { blend: /** @type {'add'} */ ('add'), lit: false, gain: o.streak?.gain ?? 1, air: false, z: o.z ?? 0, on: o.on ?? null, onMat: !!o.onMat };
  const OFF = { blend: /** @type {'alpha'} */ ('alpha'), gain: 1, z: 0, on: null, onMat: false };
  const MS = { row: o.row ?? 1, jitter: o.jitter ?? (still ? 0 : 1), gap: o.gap ?? (still ? 0 : 0.35), stretch: o.stretch ?? 1, src: o.src ?? null, seed: o.seed ?? 0,
    axis: /** @type {'x'|'y'} */ (ax ? 'x' : 'y'), dx: 0, fade: o.fade ?? 0, smear: o.smear ?? 0, depth: across, run: o.run ?? -1, from: 0,
    roll: /** @type {Float64Array | null} */ (null) };
  const MS0 = { row: 1, jitter: 1, gap: 0.35, stretch: 1, src: null, seed: 0, axis: /** @type {'y'} */ ('y'), dx: 0, fade: 0, smear: 0, depth: 0, run: 0, from: 0, roll: null };
  const DX = { dx: 0 };
  const SK = { gap: still ? 0 : 0.6, from: 0, jitter: still ? 0 : 1, taper: 0.6, row: 1, dir: /** @type {'down'|'up'|'left'|'right'} */ ('down'), roll: /** @type {Float64Array | null} */ (null) };
  const SK0 = { dir: /** @type {'down'} */ ('down'), roll: null };
  // an hz that has no field to read throws all breaks at once (the older form); else they have a clock of their own, or stand
  const once = o.roll === undefined && !still && !field && o.hz !== undefined, own = o.roll !== undefined || !(once || still || o.hz === 0), lamp = o.streak?.roll;
  if (own) MS.roll = SK.roll = new Float64Array(2);
  if (lamp !== undefined) SK.roll = new Float64Array(2);
  const RATE = Float64Array.of(o.roll ?? CALM);              // (a number kept in a closure would be a new one on every tick)
  const liftK = o.lift === false ? 0 : o.lift === true || o.lift === undefined ? 1 : +o.lift || 0;
  // the field's answer for the LINE along the region, as runs of equal whole-px lift: start, length, lift
  const along = Math.max(1, Math.ceil(ax ? o.h : o.w));
  const lineF = field && liftK !== 0 && !ax && !open ? new Float32Array(along) : null, lineI = field && liftK !== 0 && !open ? new Int16Array(along) : null;
  const lruns = new Int16Array(MAX_LIFTS * 3);
  let nLifts = 0;
  // the field's answer for the region's rows, held between steps, as runs of equal shift: start, length, shift
  const shifts = new Int16Array(Math.max(1, Math.ceil(across))), lifts = ax ? new Float32Array(shifts.length) : null;
  const runs = new Int16Array(MAX_RUNS * 3);
  let nRuns = 0, phase = -1;
  const lights = new Float32Array(MAX_LIGHTS * 5);
  let nLights = 0;
  // what stands on it: middle, foot, width, height, depth (below 0: any); the style of its image
  const things = new Float32Array(MAX_STAND * 5), OWN = { dx: 0, depth: 0, seed: 0, src: /** @type {ArrayLike<number> | null} */ (null) }, BAND = new Float64Array(2);
  let nThings = 0;
  const streakLen = o.streak?.len ?? 0, streakA = o.streak?.alpha ?? 0.6;

  const readField = () => {
    const n = shifts.length;
    if (ax) { field.cols(o.x, n, 1, o.y + o.h / 2, lifts); for (let i = 0; i < n; i++) shifts[i] = Math.round(/** @type {Float32Array} */ (lifts)[i]); }
    else field.rows(o.y, n, o.x + o.w / 2, shifts);
    nRuns = 0;
    for (let i = 0; i < n;) {
      let e = i + 1;
      while (e < n && shifts[e] === shifts[i]) e++;
      if (nRuns === MAX_RUNS - 1) e = n;                    // out of runs: the rest takes the last shift
      runs[nRuns * 3] = i; runs[nRuns * 3 + 1] = e - i; runs[nRuns * 3 + 2] = shifts[i];
      nRuns++; i = e;
    }
    // the line itself: per column of a row mirror the field's lift there (+ = up: the line moves to a smaller y), per
    // row of a column mirror its sideways shift at the line. Runs of equal whole px; none when it is flat
    nLifts = 0;
    if (lineI) {
      let any = false;
      if (lineF) { field.cols(o.x, along, 1, LINE, lineF); for (let i = 0; i < along; i++) { lineI[i] = 0 - Math.round(lineF[i] * liftK); if (lineI[i]) any = true; } }
      else { field.rows(o.y, along, LINE, lineI); for (let i = 0; i < along; i++) { lineI[i] = Math.round(lineI[i] * liftK); if (lineI[i]) any = true; } }
      // (with rows AND lifts every pair is one record: the runs are held to MAX_RECORDS in all)
      const cap = Math.max(1, Math.min(MAX_LIFTS, Math.floor(MAX_RECORDS / Math.max(1, nRuns))));
      for (let i = 0; any && i < along;) {
        let e = i + 1;
        while (e < along && lineI[e] === lineI[i]) e++;
        if (nLifts === cap - 1) e = along;
        lruns[nLifts * 3] = i; lruns[nLifts * 3 + 1] = e - i; lruns[nLifts * 3 + 2] = lineI[i];
        nLifts++; i = e;
      }
    }
  };
  // which side of the line the region lies on, as the fx pass decides it for the unlifted record
  const pastSide = open || (ax ? o.x + o.w : o.y + o.h) > LINE;
  /** the rows a .. a + len of the region, cut where the tint changes */
  const bands = (/** @type {any} */ fx, /** @type {number} */ ox, /** @type {number} */ oy, /** @type {number} */ line, /** @type {number} */ a, /** @type {number} */ len) => {
    const n = tints.length;
    if (n === 1) { emit(fx, ox, oy, line, a, len, tints[0]); return; }
    for (let b = 0; b < n; b++) {
      const near = Math.round((across * b) / n), far = Math.round((across * (b + 1)) / n), lo = Math.max(a, pastSide ? near : across - far), hi = Math.min(a + len, pastSide ? far : across - near);
      if (hi > lo) emit(fx, ox, oy, line, lo, hi - lo, tints[b]);
    }
  };
  /** one mirror record per (run of rows, run of lifts): a, len = the run across the line; dx its shift */
  const emit = (/** @type {any} */ fx, /** @type {number} */ ox, /** @type {number} */ oy, /** @type {number} */ line, /** @type {number} */ a, /** @type {number} */ len, /** @type {number} */ tint) => {
    if (nLifts === 0) {
      if (ax) fx.mirror(o.x + ox + a, o.y + oy, len, o.h, line, tint, alpha, once ? phase : 0);
      else fx.mirror(o.x + ox, o.y + oy + a, o.w, len, line, tint, alpha, once ? phase : 0);
      return;
    }
    const c0 = (ax ? o.x + ox : o.y + oy) + a, st = MS.stretch;
    for (let q = 0; q < nLifts; q++) {
      const b = lruns[q * 3], bl = lruns[q * 3 + 1], lr = lruns[q * 3 + 2];
      // THE LIFT DOES NOT GROW WITH THE STRETCH. A record that mirrors about a line moved by c px slides its image by
      // c × (1 + stretch) source rows, so the line the COPY mirrors about moves only by the whole px that keep that
      // slide within 2 × |lift| rows (all of the lift at stretch ≤ 1, none of a 1 px lift from stretch 1.5 up), while
      // the image's EDGE follows the lifted line itself: the rows between the two lines are cut from the record
      const m = lr < 0 ? -lr : lr, cm = Math.min(m, Math.floor((2 * m) / (1 + st) + 1e-9)), ln = line + (lr < 0 ? -cm : cm), edge = line + lr;
      let s0 = c0, s1 = c0 + len;
      if (pastSide) { const lo = edge > ln ? edge : ln; if (s0 < lo) s0 = lo; } else { const hi = edge < ln ? edge : ln; if (s1 > hi) s1 = hi; }
      if (s1 <= s0) continue;
      if (ax) fx.mirror(s0, o.y + oy + b, s1 - s0, bl, ln, tint, alpha, once ? phase : 0);
      else fx.mirror(o.x + ox + b, s0, bl, s1 - s0, ln, tint, alpha, once ? phase : 0);
    }
  };

  const kit = {
    kind: 'reflection', count: 1, reactive: false, stat: new Float32Array(2), time: 0, plane,
    bounds: Float32Array.of(o.x, o.y, o.w, o.h), field,
    /** runs of rows the last field read gave (tests, debug) */ get runs() { return nRuns; },
    /** runs along the line with an equal lift, 0 while the line is flat (tests, debug) */ get lifts() { return nLifts; },
    /** @param {number} dt @param {any} [ctx] LiveCtx (its clock and loop) or nothing (own clock) */
    update(dt, ctx) {
      kit.time = ctx ? ctx.v[CT] : kit.time + dt;
      const T = ctx ? ctx.v[CLOOP] : 0;
      // held steps; in a loop a whole number of them, so the last step meets the first
      const rate = stepRate(hz, T), tt = T > 0 ? kit.time - Math.floor(kit.time / T) * T : kit.time;
      const p = hz > 0 ? Math.floor(tt * rate + 1e-6) : 0;
      if (p !== phase) { phase = p; if (field) readField(); }
      if (own) {
        if (o.roll === undefined) RATE[0] = mirrorRoll(ctx && ctx.wind, S ?? undefined);
        rollBreaks(/** @type {Float64Array} */ (MS.roll), dt, ctx, RATE[0]);
      }
      if (lamp !== undefined) rollBreaks(/** @type {Float64Array} */ (SK.roll), dt, ctx, lamp);
    },
    /**
     * A light on the far side of the line, this frame (call before drawFx; at most 16): its streak along the surface
     * in its own colour. @param {number} x @param {number} y world px (plane px with `plane`)
     * @param {number} color 0xRRGGBB @param {number} radius px the light reaches
     * @param {number} [foot] the row (column) it is mirrored at, when it stands on the surface; else the `line`
     */
    light(x, y, color, radius, foot) {
      if (nLights === MAX_LIGHTS) return kit;
      const i = nLights++ * 5;
      lights[i] = x; lights[i + 1] = y; lights[i + 2] = color; lights[i + 3] = radius; lights[i + 4] = foot === undefined ? NaN : foot;
      return kit;
    },
    /**
     * Something that stands ON the surface, this frame (call before drawFx, in the same order each time; at most 64): its image
     * hangs from its own foot, broken and faded over its own height, and ends with the region. A row mirror's.
     * @param {number} x its middle @param {number} foot the first row under it @param {number} w px it is wide @param {number} h px it is high
     * @param {number} [z] the depth it is drawn at: nothing that stands before or behind it gets into its image (default: `src`)
     */
    stand(x, foot, w, h, z = -1) {
      if (nThings === MAX_STAND || ax) return kit;
      const i = nThings++ * 5;
      things[i] = x; things[i + 1] = foot; things[i + 2] = w; things[i + 3] = h; things[i + 4] = z;
      return kit;
    },
    /** @param {any} fx r.fx @param {any} [ctx] LiveCtx (needed for a `plane`: the camera) */
    drawFx(fx, ctx) {
      if (phase < 0) { phase = 0; if (field) readField(); }
      const cx = ctx ? ctx.v[CCAMX] : 0, cy = ctx ? ctx.v[CCAMY] : 0;
      // a plane's layer px → world px for this camera, in whole px (the plane's own scroll)
      const ox = plane ? Math.floor(cx) - Math.floor(cx * ppx) : 0, oy = plane ? Math.floor(cy) - Math.floor(cy * ppy) : 0;
      const line = LINE + (ax ? ox : oy);
      fx.style(ON);
      if (MS.run < 0) { if (!S) S = scaleOf(); MS.run = mirrorRun(along, MS.gap, S); }      // (not given: read with the frame, as above)
      MS.from = ax ? oy : ox;                                    // (the runs of a break stay on the plane when it scrolls)
      fx.mirrorStyle(MS);
      if (open) { /* only what stands on it */ }
      else if (!field || nRuns === 0) bands(fx, ox, oy, line, 0, across);
      else {
        for (let r = 0; r < nRuns; r++) {
          DX.dx = runs[r * 3 + 2];
          fx.mirrorStyle(DX);
          bands(fx, ox, oy, line, runs[r * 3], runs[r * 3 + 1]);
        }
      }
      for (let i = 0; i < nThings; i++) {
        const q = i * 5, z = things[q + 4], foot = Math.round(things[q + 1]) + oy, deep = Math.ceil(things[q + 3] / MS.stretch), left = Math.round(things[q] - things[q + 2] / 2) + ox;
        const x0 = Math.max(left, o.x + ox), x1 = Math.min(left + Math.round(things[q + 2]), o.x + o.w + ox), y0 = Math.max(pastSide ? foot : foot - deep, o.y + oy), y1 = Math.min(pastSide ? foot + deep : foot, o.y + o.h + oy);
        if (x1 <= x0 || y1 <= y0) continue;
        OWN.depth = deep; OWN.seed = MS.seed + (i + 1) * 17; OWN.src = MS.src;
        if (z >= 0) { BAND[0] = Math.max(0, z - 1 / 255); BAND[1] = z + 1 / 255; OWN.src = BAND; }
        fx.mirrorStyle(OWN);
        // (its tint is that of the place it stands on)
        const far = (pastSide ? foot - o.y - oy : o.y + oy + o.h - foot) / o.h, n = tints.length;
        fx.mirror(x0, y0, x1 - x0, y1 - y0, foot, tints[Math.max(0, Math.min(n - 1, Math.floor(far * n)))], alpha, once ? phase : 0);
      }
      nThings = 0;
      fx.mirrorStyle(MS0);
      if (nLights > 0 && o.streaks !== false) {
        fx.style(ADD);
        fx.streakStyle(SK);
        const past = pastSide;                                   // as the fx pass decides it: wholly before the line, or past it
        for (let i = 0; i < nLights; i++) {
          const q = i * 5, lx = lights[q] + ox, ly = lights[q + 1] + oy, col = lights[q + 2], rad = lights[q + 3], own = lights[q + 4], line = (own !== own ? LINE : own) + (ax ? ox : oy);
          if (own !== own && open) continue;                     // (no line of the surface's and none of its own)
          // px of surface from its line on
          const reach = own !== own ? (ax ? o.w : o.h) : past ? (ax ? o.x + o.w + ox : o.y + o.h + oy) - line : line - (ax ? o.x + ox : o.y + oy);
          if (!(reach > 0)) continue;
          // how far the light stands from the line, on the side the region shows (≤ 0: on the region's own side)
          const off = ax ? (past ? line - lx : lx - line) : (past ? line - ly : ly - line);
          if (ax && o.streak?.glint !== false) {
            // a pane: the light's mirror image, a flat glint at its place across the line
            const mx = 2 * line - lx;
            if (mx >= o.x + ox && mx < o.x + ox + o.w) fx.glow(mx, ly, Math.max(2, rad * 0.35), col, streakA, 2);
          }
          if (!(off > 0)) continue;
          // a broken streak from the line into the surface at the light's place along it, shorter the farther the
          // light stands off: down a floor or a liquid, up a ceiling, sideways across a pane or a wall
          if (!S) S = scaleOf();
          const len = Math.min(reach, streakLen > 0 ? streakLen : Math.max(S.px(6), rad - 0.5 * off));
          SK.dir = ax ? (past ? 'right' : 'left') : (past ? 'down' : 'up');
          fx.streakStyle(SK);
          if (ax) fx.streak(line, ly, len, Math.max(1, Math.round(rad * 0.06)), col, streakA, (o.seed ?? 0) + i * 17, once ? phase : 0);
          else fx.streak(lx, line, len, Math.max(1, Math.round(rad * 0.06)), col, streakA, (o.seed ?? 0) + i * 17, once ? phase : 0);
        }
        fx.streakStyle(SK0);
      }
      nLights = 0;
      fx.style(OFF);
    },
    reset() { kit.time = 0; phase = -1; nLights = nThings = 0; if (MS.roll) MS.roll.fill(0); if (SK.roll) SK.roll.fill(0); },
  };
  return kit;
}
