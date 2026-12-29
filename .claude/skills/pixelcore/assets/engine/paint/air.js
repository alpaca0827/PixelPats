// @ts-check
// paint/air — SKY and AIR building blocks baked into a layer (usually the sky layer at z 1.0: unlit, unfogged, exact
// colours), plus the palette helper every translucent volume needs. Everything is a function of the layer px and a
// seed; nothing holds a colour.
//
//   skyGradient(pb, x, y, w, h, tones, o)   banded sky: undulating band edges, narrow dithered seams, an optional glow
//                                           round the sun / moon that lifts the bands near it — never a flat field
//   starField(pb, x, y, w, h, colors, o)    1 px stars (the one allowed lone-px exception) in three brightnesses, in clusters
//                                           with empty stretches; `sky`: few, clear, deep, river (STAR_SKIES)
//   lightCurtain(pb, o)                     a hanging sheet of light (any glowing band in the sky): bright hem, streaks
//                                           that fade away from it in flat levels with dithered seams
//   discBody(pb, cx, cy, r, ramp, o)        a lit disc (moon, planet, sun): phase, tilt and face by a word, a number or
//                                           the seed, haze painted INTO it (never chopped)
//   discCover(disc, front, cx, cy, r, ramp) does the disc still read whole behind what is in front of it: share
//                                           covered, visible pieces, covering px too close to its value
//   veilTones(behind, color, amounts, mode) the colours a translucent (or additive) volume makes over what it covers:
//                                           push them into the palette or the snap turns them into unrelated hues;
//                                           mode 'mix' = mixAir, the hue-safe Oklab mix of fx blend 'mix'
//   mixAir(behind, color, a)                one hue-safe mix (no third hue between far-apart hues)
//
//   // clouds on that sky: paintLobes, laid: heaped, sheeted or mottled (lobes.js)

import { hash2, valueNoise } from '../core/rng.js';
import { scaleOf } from '../core/scale.js';
import { AIR_KINDS, AIR_LAST, AIR_STEPS, addAirStep, airPower, airRow, airStrength, airTint, airTones, createLitAir, layLitAir } from '../gfx/air.js';

/** the Scale a painter's px defaults go through: `o.unit` (a k, [w, h] or a Scale), the buffer's own view, or the
 *  ambient frame (core/scale.js). Defaults are written as at 640 × 360; a size you pass is px of your own buffer.
 *  @param {any} pb @param {any} o */
const SC = (pb, o) => scaleOf(o && o.unit !== undefined && o.unit !== null ? o.unit : pb);
import { hexToLinear, linearToHex, rgbToOklab, oklabToRgb, rgbToHex } from '../core/math.js';
import { ditherStep, ditherThreshold } from './dither.js';
import { scatter } from './scatter.js';
import { rowOf, seedOf } from '../core/style.js';
import { takes } from '../core/options.js';

/** 3-octave value noise stretched to full contrast (the sum clusters round 0.5): 0..1 */
const fbm3 = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ seed) => {
  const n = valueNoise(x, y, seed) * 0.55 + valueNoise(x * 2.03 + 7.1, y * 2.03 + 3.3, seed + 1) * 0.3 + valueNoise(x * 4.1 + 1.7, y * 4.1 + 9.2, seed + 2) * 0.15;
  const t = Math.min(1, Math.max(0, (n - 0.22) / 0.56));
  return t * t * (3 - 2 * t);
};

/** Oklab-ish lightness of a 0xRRGGBB colour (relative luminance, cube root): enough to tell the bright end. */
const lightness = (/** @type {number} */ c) => { const l = hexToLinear(c); return Math.cbrt(0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]); };

/**
 * +1 when a glow should move toward the END of `tones`, −1 toward the start.
 * @param {ArrayLike<number>} tones @param {'bright'|'dark'|'end'|'start'} [toward]
 */
function glowDir(tones, toward = 'bright') {
  if (toward === 'end') return 1;
  if (toward === 'start') return -1;
  const n = tones.length;
  if (n < 2) return 1;
  const endBrighter = lightness(tones[n - 1]) >= lightness(tones[0]);
  return (toward === 'dark' ? !endBrighter : endBrighter) ? 1 : -1;
}

const SKY_GRADIENT_OPTIONS = takes('skyGradient', 'seam warp warpFreq curve seed glow kind:bayer4|bayer8|ign unit', '', { glow: 'x y r ry steps toward:bright|dark|end|start' });

/**
 * Banded sky over n tones (first at the top). Band edges undulate (low-frequency noise, `warp` px), every pair of
 * neighbours meets in a dithered seam about `seam` px tall, and an optional glow moves the tone index near a light
 * (sun, moon, a city's glow on low cloud, the bright patch under a water surface) by up to `glow.steps` steps TOWARD
 * THE BRIGHTER END of `tones`, elliptical, falling off as (1 − d)². Any tone order works: dark-at-top (an open sky),
 * bright-at-top (under a surface, a cave mouth, fog lit from above) or bright in the middle. The brighter end is found
 * from the colours; with TONE INDICES (a Plate) the list is just numbers, so say it: `glow.toward` 'end' | 'start'.
 * Solves: skies that are one flat colour or a few wide straight stripes; a glow that darkens a bright-top gradient.
 * @param {import('../gfx/pixelbuf.js').PixelBuf | import('./plate.js').Plate} pb a layer, or a Plate (tones = indices)
 * @param {number} x @param {number} y @param {number} w @param {number} h
 * @param {ArrayLike<number>} tones first at the top (use 6–10 for a full-height sky)
 * @param {{ seam?: number, warp?: number, warpFreq?: number, curve?: number, seed?: number,
 *           glow?: { x: number, y: number, r: number, ry?: number, steps?: number, toward?: 'bright'|'dark'|'end'|'start' },
 *           kind?: 'bayer4'|'bayer8'|'ign' }} [o]
 *   seam px (5) · warp px of band undulation (6) · warpFreq features per px (0.006) · curve > 1 packs the bands toward the
 *   bottom (1) · glow: centre (layer px), radius px, ry (= r), steps (2), toward ('bright': the end of `tones` with the
 *   higher lightness; 'dark' the other one — a storm core, a shadow; 'end' / 'start' by position)
 */
export function skyGradient(pb, x, y, w, h, tones, o = {}) {
  SKY_GRADIENT_OPTIONS(o);
  const n = tones.length;
  if (!n) return;
  const S_ = SC(pb, o);
  const seed = o.seed ?? 1, warp = o.warp ?? S_.px(6), f = o.warpFreq ?? 0.006 / S_.k, curve = o.curve ?? 1;
  const bandH = h / Math.max(1, n - 1), width = Math.min(1, (o.seam ?? S_.px(5, 2)) / bandH), g = o.glow;
  const gry = g ? (g.ry ?? g.r) : 1, gst = g ? (g.steps ?? 2) * glowDir(tones, g.toward) : 0;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const X = x + i, Y = y + j;
    const wy = j + warp * (valueNoise(X * f, 0.5, seed) * 2 - 1 + 0.5 * (valueNoise(X * f * 2.7, Y * 0.004 + 3, seed + 1) * 2 - 1));
    let v = Math.pow(Math.min(1, Math.max(0, wy / Math.max(1, h - 1))), curve) * (n - 1);
    if (g) {
      const dx = (X - g.x) / g.r, dy = (Y - g.y) / gry, d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1) v = Math.max(0, Math.min(n - 1, v + gst * (1 - d) * (1 - d)));
    }
    const s = ditherStep(X, Y, v, { width, kind: o.kind });
    pb.put(X, Y, tones[s < 0 ? 0 : s >= n ? n - 1 : s]);
  }
}

/**
 * Skies full of stars by a word: rows of starField's options, for `sky` (or a row of your own).
 *   few    a town's sky, dusk, a veil of haze: hardly any, a good part of them bright, none low down
 *   clear  a plain clear night
 *   deep   far from every lamp: many, small, down to the horizon
 *   river  a band of small ones runs across, the rest of the sky is quiet
 * @type {Readonly<Record<string, Readonly<Record<string, any>>>>}
 */
export const STAR_SKIES = Object.freeze({
  few: Object.freeze({ density: 5, empty: 0.4, bright: 0.2, fade: 0.95 }),
  clear: Object.freeze({ density: 13, empty: 0.5, bright: 0.07, fade: 0.7 }),
  deep: Object.freeze({ density: 22, empty: 0.4, bright: 0.04, fade: 0.35 }),
  river: Object.freeze({ density: 24, empty: 0.55, bright: 0.04, fade: 0.3, river: 0.68 }),
});

const STAR_FIELD_OPTIONS = takes('starField', 'sky density bright emis seed mask fade empty clump river unit');

/**
 * STARS in three brightnesses: most of them dim px, some clear ones, a few bright (a 2×2 or a 5-px cross with `emis`: they bloom a
 * little, and never stand near each other). They lie in patches with empty stretches between. Which sky it is comes from the seed, or
 * from a word: `sky`. Returns the bright stars as a flat [x0, y0, x1, y1, …] array (twinkle them per frame with fx, see
 * references/scenes.md §8.9). Stars are the one lone-pixel exception of the style; keep them off lit cloud and away from the horizon glow.
 * @param {import('../gfx/pixelbuf.js').PixelBuf} pb @param {number} x @param {number} y @param {number} w @param {number} h
 * @param {ArrayLike<number>} colors dim → bright
 * @param {{ sky?: string | Record<string, any>, density?: number, bright?: number, emis?: number, seed?: number, mask?: (x: number, y: number) => boolean,
 *           fade?: number, empty?: number, clump?: number, river?: number, unit?: any }} [o] sky: a name of STAR_SKIES or a row like those (with none, and no
 *   `density`: the seed picks one) · density: stars per 10 000 px (14) · bright share (0.06) · emis of bright ones (90) ·
 *   mask(x, y) false = no star · fade 0..1: more stars at the top of the rect, fewer at the bottom, same mean (0.7) · empty: share of the
 *   sky left clear (.5) · clump: px across a patch (60) · river 0..1: share of them in a band that crosses the rect, its way by the seed (0) ·
 *   seed (the work's, core/style.js)
 * @returns {number[]}
 */
export function starField(pb, x, y, w, h, colors, o = {}) {
  STAR_FIELD_OPTIONS(o);
  const seed = seedOf(o.seed, 3), row = rowOf(o.sky ?? (o.density === undefined ? null : 'clear'), STAR_SKIES, seed, 'starField: the sky');
  const q = { ...row, ...o }, dens = (q.density ?? 14) / 10000, bright = q.bright ?? 0.06, fade = q.fade ?? 0.7, river = q.river ?? 0, nc = colors.length, S = SC(pb, o);
  const mask = o.mask, many = Math.round(dens * w * h);
  // the river: a line through the rect at 15 to 60 degrees, either way, and how far a px lies from it
  const turn = (0.26 + 0.8 * hash2(seed, 72, 5)) * (hash2(seed, 73, 5) < 0.5 ? -1 : 1), ox = x + w * (0.3 + 0.4 * hash2(seed, 74, 5)), oy = y + h * (0.3 + 0.3 * hash2(seed, 75, 5)), wide = Math.min(w, h) * 0.13;
  const inRiver = (/** @type {number} */ X, /** @type {number} */ Y) => { const d = ((X - ox) * Math.sin(turn) - (Y - oy) * Math.cos(turn)) / (wide * (0.6 + 0.9 * valueNoise(X / (wide * 1.7), Y / (wide * 1.7), seed + 76))); return Math.exp(-d * d); };
  /** @type {number[][]} */ const all = [];
  const add = (/** @type {Float32Array} */ p, /** @type {number} */ n, /** @type {(X: number, Y: number) => number} */ weight, /** @type {number} */ s, /** @type {number} */ dim) => {
    /** @type {number[][]} */ const c = [];
    for (let i = 0; i < p.length; i += 2) {
      const X = Math.floor(p[i]), Y = Math.floor(p[i + 1]);
      if (mask && !mask(X, Y)) continue;
      const v = weight(X, Y);
      if (v > 0) c.push([X, Y, Math.log(1e-9 + hash2(X, Y, s)) / v, dim]);     // (a draw by weight: the largest win)
    }
    c.sort((a, b) => b[2] - a[2]);
    all.push(...c.slice(0, n));
  };
  const down = (/** @type {number} */ Y) => 1 - fade * ((2 * (Y - y)) / Math.max(1, h) - 1), field = { x, y, w, h, seed };
  add(scatter({ ...field, minDist: 5, clump: q.clump ?? S.px(60), empty: q.empty ?? 0.5 }), Math.round(many * (1 - river)), (_, Y) => Math.max(0.02, down(Y)), seed + 3, 0);
  if (river > 0) add(scatter({ ...field, minDist: 3, clump: S.px(26), empty: 0.35, seed: seed + 77 }), Math.round(many * river), (X, Y) => { const v = inRiver(X, Y); return v > 0.12 ? v : 0; }, seed + 78, 1);
  // the bright ones first, each far from the last; then the clear ones; the rest is dim
  const order = all.map((_, i) => i).sort((a, b) => all[a][3] - all[b][3] || hash2(all[a][0], all[a][1], seed + 4) - hash2(all[b][0], all[b][1], seed + 4)), apart = S.px(34) ** 2, half = colors[Math.max(0, nc - 2)];
  /** @type {number[]} */ const out = [], emis0 = pb.emis;
  let left = Math.round(all.length * bright), clear = Math.round(all.length * 0.24);
  for (const i of order) {
    const [X, Y, , dim] = all[i];
    let far = left > 0 && !dim;
    for (let k = 0; far && k < out.length; k += 2) far = (out[k] - X) ** 2 + (out[k + 1] - Y) ** 2 >= apart;
    if (far) {
      left--;
      pb.brush({ emis: o.emis ?? 90 });
      if (hash2(X, Y, seed + 5) < 0.5) pb.rect(X, Y, 2, 2, colors[nc - 1]);
      else { pb.put(X, Y, colors[nc - 1]); pb.brush({ emis: 0 }); pb.put(X - 1, Y, half); pb.put(X + 1, Y, half); pb.put(X, Y - 1, half); pb.put(X, Y + 1, half); }
      pb.brush({ emis: emis0 });
      out.push(X, Y);
    } else if (!dim && clear-- > 0) pb.put(X, Y, half);
    else pb.put(X, Y, colors[Math.floor(hash2(X, Y, seed + 6) * Math.max(1, nc - 2))]);
  }
  return out;
}

const LIGHT_CURTAIN_OPTIONS = takes('lightCurtain', 'x0 x1 y len tones seed amp freq dir streak gaps slant emis unit');

/**
 * A hanging sheet of light: a hem line y(x) = y + amp · noise, streaks running `len` px away from the hem (up with
 * dir −1, down with dir +1), their length and strength varying along x; strength falls with distance from the hem
 * and is resolved to tones[0 … n−1] (faint → bright) with dithered seams. Paint it on the sky layer (its material as the
 * sky's; make the tones with veilTones(…, 'add') over the sky behind). For a moving sheet use fx.plume / fx.veilRect with a
 * tall, narrow noise cell instead (references/scenes.md §8.18).
 * @param {import('../gfx/pixelbuf.js').PixelBuf} pb
 * @param {{ x0: number, x1: number, y: number, len: number, tones: ArrayLike<number>, seed: number, amp?: number,
 *           freq?: number, dir?: number, streak?: number, gaps?: number, slant?: number, emis?: number }} o
 *   amp px of hem wave (18) · freq waves per px (0.008) · dir −1 streaks rise from the hem (default) / +1 hang ·
 *   streak px between streaks (3) · gaps 0..1 share of the sheet left dark (0.25) · slant px of sideways lean per px
 *   of length (0) · emis (0)
 */
export function lightCurtain(pb, o) {
  LIGHT_CURTAIN_OPTIONS(o);
  const n = o.tones.length, seed = o.seed, S_ = SC(pb, o), amp = o.amp ?? S_.px(18), f = o.freq ?? 0.008 / S_.k, dir = (o.dir ?? -1) < 0 ? -1 : 1;
  const sw = Math.max(1, o.streak ?? S_.px(3)), gaps = o.gaps ?? 0.25, slant = o.slant ?? 0, emis0 = pb.emis;
  if (!n) return;
  pb.brush({ emis: o.emis ?? emis0 });
  for (let X = Math.max(0, o.x0); X < Math.min(pb.w, o.x1); X++) {
    const u = (X - o.x0) / Math.max(1, o.x1 - o.x0), ends = Math.min(1, u / 0.15, (1 - u) / 0.15);
    const hem = Math.round(o.y + amp * (valueNoise(X * f, 0.5, seed) * 2 - 1) + amp * 0.35 * Math.sin(X * f * 9.1 + seed));
    // strength of the sheet along x: smooth folds, never a hard cut
    const sheet = fbm3(X * f * 1.7, 4.5, seed + 1), fold = Math.min(1, Math.max(0, (sheet - gaps) / 0.3));
    if (fold <= 0) continue;
    const st = fbm3(X / sw, 8.5, seed + 2), st2 = valueNoise(X / (sw * 4), 6.5, seed + 4);      // fine and coarse streaks
    const s0 = ends * fold * (0.35 + 0.4 * st + 0.25 * st2);
    const L = o.len * (0.3 + 0.7 * fbm3(X * 0.03, 2.5, seed + 3)) * (0.55 + 0.45 * st) * (0.4 + 0.6 * ends);
    for (let k = 0; k < L; k++) {
      const fall = 1 - k / L, v = s0 * (k < 2 ? 1.15 : fall * fall * 0.6 + fall * 0.4) * n;   // bright hem, long soft fall
      const Y = hem + dir * k, s = ditherStep(X, Y, v, { width: 0.45 });                     // level 0 = no light
      if (s <= 0) continue;
      pb.put(X + Math.round(slant * k), Y, o.tones[Math.min(n - 1, s - 1)]);
    }
  }
  pb.brush({ emis: emis0 });
}

/** How much of a disc is dark, by a word: 0 full … 1 new, for discBody's `phase`. @type {Readonly<Record<string, number>>} */
export const DISC_PHASES = Object.freeze({ full: 0, gibbous: 0.22, half: 0.5, crescent: 0.72, thin: 0.88 });
/**
 * What is on the face of a disc, by a word: rows for discBody's `face` (or a row of your own).
 *   seas 0..1 share of it under large dark plains, most of them on one side · craters: how many, each with a lit and a shaded rim · spots: how
 *   many round dark patches · bands: how many stripes along its equator · ring [from, to, how open]: a ring round it, in radii
 * @type {Readonly<Record<string, Readonly<Record<string, any>>>>}
 */
export const DISC_FACES = Object.freeze({
  plain: Object.freeze({}), seas: Object.freeze({ seas: 0.36 }), cratered: Object.freeze({ seas: 0.14, craters: 9 }), spotted: Object.freeze({ spots: 5 }),
  banded: Object.freeze({ bands: 6 }), ringed: Object.freeze({ bands: 5, ring: Object.freeze([1.35, 2, 0.28]) }),
});
/** what the seed may choose for a disc nobody described: a moon, in any phase, never a planet with a ring */
const DISC_ANY = Object.freeze(['full', 'gibbous', 'half', 'crescent', 'thin']), FACE_ANY = Object.freeze(['seas', 'cratered', 'plain', 'seas', 'spotted']);

const DISC_BODY_OPTIONS = takes('discBody', 'light tilt phase face ash squash spots seed from seam haze hazeTo markings');

/**
 * A lit disc: a moon, a planet, a sun. Tone by the angle to the light, in whole ramp steps with a dithered terminator. A disc described by
 * nothing but its place is ANOTHER MOON FOR EVERY SEED: its phase, the way it leans, what is on its face, with r 0 its size too. Say what
 * you want of it by a word or a number, and only the rest is chosen.
 * HAZE in front of it (a fog bank, a cloud wisp, a smoke drift) is painted INTO the disc, never over it as opaque
 * patches: `haze(x, y)` → 0..1 pulls that px's step toward ramp index `hazeTo` by that share, so the disc stays one
 * whole body, dimmed where the haze lies (scenes.md §8.9).
 * @param {import('../gfx/pixelbuf.js').PixelBuf} pb @param {number} cx @param {number} cy @param {number} r px; 0: by the seed, from a small high one to
 *   a large low one
 * @param {ArrayLike<number>} ramp dark → light
 * @param {{ light?: ArrayLike<number>, tilt?: number, phase?: number | string, face?: string | Record<string, any>, ash?: number | boolean, squash?: number,
 *           spots?: number, seed?: number, from?: number, seam?: number,
 *           haze?: (x: number, y: number) => number, hazeTo?: number, markings?: boolean }} [o]
 *   phase: 0 full … 1 new, or a word of DISC_PHASES (full, gibbous, half, crescent, thin): the dark part is left empty, the sky shows · tilt: degrees, where
 *   the lit side points: 0 right, 90 up, 180 left, −90 down · light: the same as a direction TOWARD the light ([-1, -1]) · face: a name of
 *   DISC_FACES (plain, seas, cratered, spotted, banded, ringed) or a row like those · spots: that many round patches; 0 or `markings: false` = a clean
 *   disc · ash: the dark part shows faintly, in this ramp step (true: 0) · squash 0..1: how much flatter than round, as low over a
 *   horizon (0) · from: lowest ramp index used (1) · seam: dither width in steps (0.35) · haze(x, y) 0..1 · hazeTo: the ramp index the haze
 *   pulls toward (`from`) · seed (the work's, core/style.js)
 * @returns {{ r: number, phase: number, tilt: number, face: Record<string, any> }} what it became, for a second one, a reflection, a light
 */
export function discBody(pb, cx, cy, r, ramp, o = {}) {
  DISC_BODY_OPTIONS(o);
  const seed = seedOf(o.seed, 5), h = (/** @type {number} */ k) => hash2(k, 81, seed), free = o.light === undefined && o.tilt === undefined && o.phase === undefined;
  if (!(r > 0)) r = SC(pb, null).px(6 + 30 * h(1) ** 2);
  const word = typeof o.phase === 'string' ? o.phase : free ? DISC_ANY[Math.floor(h(2) * DISC_ANY.length)] : '';
  if (word && DISC_PHASES[word] === undefined) throw new Error(`discBody: no phase '${word}' (${Object.keys(DISC_PHASES).join(', ')}, or 0 … 1)`);
  const phase = word ? DISC_PHASES[word] + (word === 'full' ? 0 : (h(3) - 0.5) * 0.08) : /** @type {number} */ (o.phase ?? 0);
  // (nobody said which way: lit from the right or from the left, leaning up to 65 degrees either way)
  const tilt = o.tilt ?? (free || (o.light === undefined && phase > 0) ? (h(4) < 0.5 ? 0 : 180) + (h(5) - 0.5) * 130 : Math.atan2(-(o.light ? o.light[1] : -1), o.light ? o.light[0] : -1) * (180 / Math.PI));
  const own = o.markings === false ? 'plain' : o.face ?? (o.spots !== undefined ? { spots: o.spots } : free ? FACE_ANY[Math.floor(h(6) * FACE_ANY.length)] : { spots: 4 });
  const face = /** @type {Record<string, any>} */ (typeof own === 'string' ? DISC_FACES[own] : own);
  if (!face) throw new Error(`discBody: no face '${own}' (${Object.keys(DISC_FACES).join(', ')}, or a row like those)`);
  const still = o.light && !o.light[0] && !o.light[1], a0 = (tilt * Math.PI) / 180, lx = still ? 0 : Math.cos(a0), ly = still ? 0 : -Math.sin(a0);
  // the light stands off the line of sight by the angle that leaves `phase` of the disc dark
  const cosA = 1 - 2 * phase, sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA)), from = o.from ?? 1, n = ramp.length, top = n - 1;
  const ash = o.ash === undefined ? (free && phase > 0.6 && h(7) < 0.5 ? 0 : -1) : o.ash === true ? 0 : o.ash === false ? -1 : o.ash, ry = r * (1 - Math.min(0.6, Math.max(0, o.squash ?? 0)));
  const side = h(8) * 6.283, bands = face.bands ?? 0, ring = face.ring, lean = ring || bands ? (h(9) - 0.5) * 1.2 : 0, cl = Math.cos(lean), sl = Math.sin(lean);
  /** @type {number[][]} */ const round = [], pits = [];
  for (let k = 0; k < (face.spots ?? 0); k++) round.push([(hash2(k, 1, seed) * 1.3 - 0.65) * r, (hash2(k, 2, seed) * 1.3 - 0.65) * r, r * (0.12 + 0.18 * hash2(k, 3, seed))]);
  for (let k = 0; k < (face.craters ?? 0) && r >= 8; k++) { const a = hash2(k, 11, seed) * 6.283, d = Math.sqrt(hash2(k, 12, seed)) * 0.86; pits.push([Math.cos(a) * d * r, Math.sin(a) * d * r, Math.max(1.5, r * (0.07 + 0.13 * hash2(k, 13, seed) ** 2))]); }
  const R = ring ? r * ring[1] : r;
  for (let y = Math.floor(cy - Math.max(ry, R * (ring ? 0.8 : 1))); y <= Math.ceil(cy + Math.max(ry, R * (ring ? 0.8 : 1))); y++) for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++) {
    const X = x + 0.5 - cx, Y = y + 0.5 - cy, dx = X / r, dy = Y / ry, d2 = dx * dx + dy * dy;
    let v;
    if (ring) {                                                        // (its near half passes before the disc)
      const u = X * cl + Y * sl, w = -X * sl + Y * cl, q = Math.hypot(u / r, w / (r * ring[2]));
      if (q >= ring[0] && q <= ring[1] && (d2 > 1 || w > 0)) { const gap = Math.abs((q - ring[0]) / (ring[1] - ring[0]) - 0.62) < 0.07; if (!gap) pb.put(x, y, ramp[Math.max(0, Math.min(top, from + Math.round((top - from) * (q < ring[0] + (ring[1] - ring[0]) * 0.62 ? 0.75 : 0.45))))]); continue; }
    }
    if (d2 > 1) continue;
    const nz = Math.sqrt(1 - d2), along = dx * lx + dy * ly;
    if (phase > 0) {
      const lam = along * sinA + nz * cosA;                            // (and the horns end before they fall into single px)
      if (lam <= 0 || (phase > 0.6 && Math.abs(dx * ly - dy * lx) > 0.95)) { if (ash >= 0) pb.put(x, y, ramp[Math.min(top, /** @type {number} */ (ash))]); continue; }
      v = from + (top - from) * Math.min(1, 0.4 + 1.7 * lam);          // (one or two steps at the terminator, then the full light)
    } else v = from + (top - from) * Math.max(0, Math.min(1, (along + nz * 0.55) * 0.62 + 0.38));      // the light slightly in front
    for (const s of round) if ((X - s[0]) ** 2 + (Y - s[1]) ** 2 < s[2] * s[2]) { v -= 1; break; }
    if (face.seas) {
      const m = valueNoise((X / r) * 1.7 + 9, (Y / r) * 1.7 + 4, seed + 83) * 0.7 + valueNoise((X / r) * 4.3, (Y / r) * 4.3, seed + 84) * 0.3 + 0.16 * (dx * Math.cos(side) + dy * Math.sin(side));
      if (m > 0.5 + (0.5 - face.seas) * 0.5) v -= 1;
    }
    if (bands) { const b = -dx * sl + dy * cl; if (valueNoise(dx * 1.3, b * bands * 1.4, seed + 85) > 0.52) v -= 1; }
    for (const p of pits) {
      const ex = X - p[0], ey = Y - p[1], q = Math.hypot(ex, ey) / p[2];
      if (q < 1) { const f = (ex * lx + ey * ly) / p[2]; v += q > 0.5 ? (f > 0.25 ? 0.9 : f < -0.25 ? -1 : 0) : -0.6; break; }
    }
    if (o.haze) { const a = o.haze(x, y); if (a > 0) v += ((o.hazeTo ?? from) - v) * Math.min(1, a); }
    const s = ditherStep(x, y, v, { width: o.seam ?? 0.35 });
    pb.put(x, y, ramp[Math.max(0, Math.min(top, s))]);
  }
  return { r, phase, tilt, face };
}

const DISC_SEEN = { visible: 0, covered: 0, pieces: 0, nearValue: 0 };
const AIR_GLOW_OPTIONS = takes('airGlow', 'color strength disc ry air seed keep unit');

/**
 * A LIGHT IN THE AIR, PAINTED: the glow round a low sun, a moon behind thin cloud, a lamp on a far quay, laid over what the layer
 * holds already, as lamps show in the air (gfx/air.js): light one sees through, in fainter and fainter steps outward, their borders bent by what
 * floats there. What stands there keeps its light and dark. A colour that is hardly one (a
 * noon sun, a moon) lifts the tones behind it and leaves their hue. It stands still, as light on a far layer must; a lamp on the play plane
 * makes its own (addLight, env.air).
 *   const made = airGlow(sky, 420, 96, 70, { color: 0xffa040, disc: 11 }); // before or after discBody: the disc keeps its tones
 *   registerPalette('dusk', buildPalette({ ramps: [SKY, made] }));
 * @param {import('../gfx/pixelbuf.js').PixelBuf} pb @param {number} cx @param {number} cy layer px
 * @param {number} r px from the middle to where the glow ends
 * @param {{ color: number | ArrayLike<number>, strength?: number, disc?: number, ry?: number, air?: any, seed?: number, keep?: (x: number, y: number) => boolean }} o
 *   color: 0xRRGGBB or linear rgb · strength: as a lamp's intensity (1) · disc: px round the middle that are the light itself: left as
 *   they are (0) · ry: its height, for a glow flattened along a horizon (= r) · air: a row of AIR_KINDS, for its grain, rough and hue
 *   ('mist') · seed 1 · keep: px left as they are (what stands in front of the light)
 * @returns {number[]} the colours it made, dark to bright
 */
export function airGlow(pb, cx, cy, r, o) {
  AIR_GLOW_OPTIONS(o);
  const row = /** @type {any} */ ({ ...AIR_KINDS.dust, ...(airRow(o.air ?? 'mist') ?? {}) }), S_ = SC(pb, o), grain = [row.grain].flat(), gx = grain[0] * S_.k, gy = (grain[1] ?? grain[0]) * S_.k, lean = grain[2] ?? 0, disc = o.disc ?? 0, flat = (o.ry ?? r) / r;
  const c = typeof o.color === 'number' ? hexToLinear(o.color) : o.color, seed = o.seed ?? 1, tones = airTones(c[0], c[1], c[2]), tint = airTint(row.hue, [0, 0]);
  const p = airStrength((0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) * 0.35 * (o.strength ?? 1)), reach = Math.log(airPower(p) / AIR_LAST[0]);
  if (!(reach > 0)) return [];
  const f = Math.max(1, (r - disc) / reach), rough = Math.min(row.rough * S_.k, 0.5 * f), seam = Math.min(AIR_STEPS.seam * S_.k, f), far = r + rough + seam, air = createLitAir(), px = [0, 0, 0];
  /** @type {Map<number, number>} */ const made = new Map();
  for (let y = Math.max(0, Math.floor(cy - far * flat)); y <= Math.min(pb.h - 1, Math.ceil(cy + far * flat)); y++) for (let x = Math.max(0, Math.floor(cx - far)); x <= Math.min(pb.w - 1, Math.ceil(cx + far)); x++) {
    const d = Math.hypot(x - cx, (y - cy) / flat) - disc;
    if (d < 0 || !pb.has(x, y) || (o.keep && o.keep(x, y))) continue;
    const gu = (x - lean * y) / gx, gv = y / gy, thr = ditherThreshold(x, y), n = row.rough > 0 ? 0.6 * valueNoise(gu, gv, seed) + 0.4 * valueNoise(gu * 2.3 + 17.7, gv * 2.3 + 17.7, seed) - 0.5 : 0;
    air.fill(0);
    addAirStep(air, tones, p, Math.exp(-d / f), false, 0, 1 + (2 * n * rough + (thr - 0.5) * seam) / f);
    if (!(air[4] > 0)) continue;
    const i = (y * pb.w + x) * 4, was = (pb.albedo[i] << 16) | (pb.albedo[i + 1] << 8) | pb.albedo[i + 2], l = hexToLinear(was);
    px[0] = l[0]; px[1] = l[1]; px[2] = l[2]; layLitAir(px, air, tint);
    const h = linearToHex(px);
    if (h === was) continue;
    made.set(h, (made.get(h) ?? 0) + 1);
    pb.albedo[i] = h >> 16; pb.albedo[i + 1] = (h >> 8) & 255; pb.albedo[i + 2] = h & 255;
  }
  return [...made.keys()].sort((a, b) => lightness(a) - lightness(b));
}

/**
 * How whole a disc (moon, sun, planet) still reads once the layers in front of it are painted: the share of the disc
 * they cover, the number of separate visible PIECES (4-connected), and the share of covering px whose value is
 * within 0.12 luma of the disc's own mean (those read as holes or blotches IN the disc, not as things in front of
 * it). A disc that reads whole: pieces ≤ 2, nearValue ≤ 0.1 (scenes.md §8.9). Bake-time check; returns a shared
 * object (copy what you keep).
 * @param {import('../gfx/pixelbuf.js').PixelBuf} disc the layer the disc is on
 * @param {Array<import('../gfx/pixelbuf.js').PixelBuf>} front the layers drawn in front of it (nearer)
 * @param {number} cx @param {number} cy @param {number} r
 * @param {ArrayLike<number>} [ramp] the disc's ramp: a px of the disc layer inside the disc whose colour is not in it
 *   counts as covered too (clouds or fog painted over the disc on its own layer)
 * @returns {{ visible: number, covered: number, pieces: number, nearValue: number }}
 */
export function discCover(disc, front, cx, cy, r, ramp) {
  const x0 = Math.floor(cx - r), y0 = Math.floor(cy - r), n = Math.ceil(cx + r) - x0 + 1, m = Math.ceil(cy + r) - y0 + 1;
  const seen = new Int32Array(n * m).fill(-1);                        // -1 outside / covered, 0 visible, >0 piece id
  const luma = (/** @type {number} */ c) => (0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255)) / 255;
  let inDisc = 0, cov = 0, sumL = 0, nL = 0;
  /** @type {number[]} */ const covL = [];
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    const x = x0 + i, y = y0 + j, dx = x + 0.5 - cx, dy = y + 0.5 - cy;
    if (dx * dx + dy * dy > r * r || !disc.has(x, y)) continue;
    inDisc++;
    let c = -1;
    for (const f of front) if (f.has(x, y)) { c = f.colorAt(x, y); break; }
    if (c < 0 && ramp) { const own = disc.colorAt(x, y); let inRamp = false; for (let k = 0; k < ramp.length; k++) if (ramp[k] === own) inRamp = true; if (!inRamp) c = own; }
    if (c >= 0) { cov++; covL.push(luma(c)); } else { seen[j * n + i] = 0; sumL += luma(disc.colorAt(x, y)); nL++; }
  }
  let pieces = 0;
  const stack = [];
  for (let k = 0; k < n * m; k++) {
    if (seen[k] !== 0) continue;
    pieces++; seen[k] = pieces; stack.push(k);
    while (stack.length) {
      const q = /** @type {number} */ (stack.pop()), i = q % n, j = (q / n) | 0;
      if (i > 0 && seen[q - 1] === 0) { seen[q - 1] = pieces; stack.push(q - 1); }
      if (i < n - 1 && seen[q + 1] === 0) { seen[q + 1] = pieces; stack.push(q + 1); }
      if (j > 0 && seen[q - n] === 0) { seen[q - n] = pieces; stack.push(q - n); }
      if (j < m - 1 && seen[q + n] === 0) { seen[q + n] = pieces; stack.push(q + n); }
    }
  }
  const mean = nL ? sumL / nL : 0;
  let near = 0;
  for (const l of covL) if (Math.abs(l - mean) < 0.12) near++;
  DISC_SEEN.visible = inDisc ? (inDisc - cov) / inDisc : 0; DISC_SEEN.covered = inDisc ? cov / inDisc : 0;
  DISC_SEEN.pieces = pieces; DISC_SEEN.nearValue = cov ? near / cov : 0;
  return DISC_SEEN;
}

/**
 * HUE-SAFE AIR MIX of a veil colour over what it covers, amount a (0..1) — the colour fx blend 'mix' draws. In Oklab:
 * lightness mixes linearly; when the two hues are close (within ~60°) or either is near grey, a, b mix linearly too
 * (pale mist over a blue wall stays bluish); when they are far apart (rust-red smoke over a blue sky, a cyan beam over
 * violet) the result takes the VEIL's hue at (0.35 + 0.65·a) of its chroma, so no grey-violet or other third hue
 * appears midway; in between, a blend of the two. Pure function, same numbers as the shader.
 * @param {number} behind 0xRRGGBB @param {number} color 0xRRGGBB @param {number} a 0..1 @returns {number} 0xRRGGBB
 */
export function mixAir(behind, color, a) {
  const t = Math.max(0, Math.min(1, a));
  const B = rgbToOklab((behind >> 16) & 255, (behind >> 8) & 255, behind & 255), V = rgbToOklab((color >> 16) & 255, (color >> 8) & 255, color & 255);
  const cb = Math.hypot(B[1], B[2]), cv = Math.hypot(V[1], V[2]);
  const cosd = cb > 0.02 && cv > 0.02 ? (B[1] * V[1] + B[2] * V[2]) / (cb * cv) : 1;
  const k = Math.max(0, Math.min(1, 0.5 - cosd)), tc = 0.35 + 0.65 * t;
  const A = (B[1] + (V[1] - B[1]) * t) * (1 - k) + V[1] * tc * k, Bb = (B[2] + (V[2] - B[2]) * t) * (1 - k) + V[2] * tc * k;
  const [r, g, b] = oklabToRgb(B[0] + (V[0] - B[0]) * t, A, Bb);
  return rgbToHex(r, g, b);
}

/**
 * The colours a volume of `color` makes over each colour it covers, at each amount, the way the fx pass draws it:
 * 'alpha' (mist, smoke: behind·(1 − a) + color·a in LINEAR rgb), 'add' (light, shafts, glints: behind + color·a),
 * 'mix' (fx blend 'mix': mixAir, the hue-safe Oklab mix) or 'scatter' (fx blend 'alpha' with style absorb < 1:
 * behind·(1 − a·absorb) + color·a: steam, spray, dust in a beam). Push the result into the palette; without it the
 * snap sends a thin volume over a saturated colour to an unrelated hue. With lit: true pass `color` as it looks
 * under the light where the volume shows most (colour × that light), or one set per light.
 * Which mode: a veil whose colour is far in hue from what it covers (orange smoke over blue-green water, a cyan beam over deep
 * violet) mixes to a grey-violet midway in linear rgb — draw it with `fx.style({ blend: 'mix' })` and give the
 * palette 'mix' tones. Same-family veils (pale mist over a blue-grey wall) are fine as 'alpha'. The ENGINE's air
 * (env shafts, depth fog) over a painted sky or water has its own helper: airRamps (gfx/palette.js).
 * @param {ArrayLike<number>} behind colours as they appear in the frame (sky px are exact; lit planes ≈ albedo × light)
 * @param {number} color @param {ArrayLike<number>} amounts e.g. [0.33, 0.67, 1] = the veil's levels × its alpha
 * @param {'alpha'|'add'|'mix'|'scatter'} [mode]
 * @param {number} [absorb] 'scatter' only: the fx style's absorb (default 0.35)
 * @returns {number[]} unique colours, ordered behind-major
 */
export function veilTones(behind, color, amounts, mode = 'alpha', absorb = 0.35) {
  const c = hexToLinear(color), out = [], seen = new Set();
  for (let i = 0; i < behind.length; i++) {
    const b = hexToLinear(behind[i]);
    for (let k = 0; k < amounts.length; k++) {
      const a = amounts[k];
      const keep = mode === 'add' ? 1 : mode === 'scatter' ? 1 - a * absorb : 1 - a;
      const h = mode === 'mix' ? mixAir(behind[i], color, a)
        : linearToHex([b[0] * keep + c[0] * a, b[1] * keep + c[1] * a, b[2] * keep + c[2] * a]);
      if (!seen.has(h)) { seen.add(h); out.push(h); }
    }
  }
  return out;
}

