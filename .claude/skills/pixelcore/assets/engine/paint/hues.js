// @ts-check
// paint/hues — A PALETTE FROM TWO HUES THAT BEND TOWARDS A THIRD, and the light that belongs to it. Orange light on blue shade is the pair
// every second picture is built on; there are as many others as there are hues. Say which hue the big masses have (`a`), which the second
// thing or the shade has (`b`), and the third (`c`) that the darks of BOTH drift to: shared darks are what makes two colours one picture.
//
//   const C = hueScheme('yellow-magenta', { key: 'high' });                // a row of HUE_PAIRS, or three numbers of your own:
//   const C = hueScheme({ a: 128, b: 12, c: 75, light: 100 }, { key: 'low' });
//   registerPalette('mine', buildPalette({ ramps: C.list }));          // every ramp, 8 steps dark → light (accent and sky too)
//   const ENV = withUrlEnv(STACK.apply({ palette: 'mine', ...C.env }));      // key light, shade, haze and sky of the same family
//   paintSurface(L, s, form, { ramp: C.a, body: 3 });                 // C.a big masses · C.b the second · C.c far things · C.accent rare
//
// Not sure which? `node scripts/tone.mjs start "<subject>" --light "<hour, weather>"` draws three unlike ones on one sheet and prints
// their numbers. Mix the lamps' colours into the ramps as ever (mixRamps).
//
// HUES are degrees as Oklch counts them: 0 rose · 30 red · 55 orange · 85 ochre · 110 yellow · 130 lime · 150 green · 175 mint ·
// 200 cyan · 230 sky · 260 blue · 285 indigo · 305 violet · 330 magenta. A ROW: a, b, c, accent (left out: one that lies far from the three) ·
// light: the key light's hue (left out: between a and yellow) · chroma: [a, b, c], 0 grey … 0.2 loud ([0.09, 0.08, 0.04]).
// KEYS (HUE_KEYS): how light the picture is: high (pale, thin shade) · mid · low (dark, its lights rare). The shade is never black and never
// grey: it is the second hue bent towards the third.

import { oklabToHex } from '../core/math.js';
import { takes } from '../core/options.js';
import { rampFrom } from '../gfx/palette.js';

/** Pairs of hues by their colour names (the head of this file). @type {Readonly<Record<string, Readonly<Record<string, any>>>>} */
export const HUE_PAIRS = Object.freeze({
  'lime-rose': Object.freeze({ a: 128, b: 8, c: 62, light: 100, chroma: [0.08, 0.09, 0.05] }),
  'yellow-magenta': Object.freeze({ a: 96, b: 332, c: 25, light: 85, chroma: [0.08, 0.08, 0.05] }),
  'mint-red': Object.freeze({ a: 172, b: 33, c: 105, light: 150, chroma: [0.07, 0.1, 0.04] }),
  'violet-yellow': Object.freeze({ a: 308, b: 116, c: 30, light: 340, chroma: [0.08, 0.07, 0.04] }),
  'yellow-violet': Object.freeze({ a: 107, b: 300, c: 345, light: 105, chroma: [0.12, 0.09, 0.05] }),
  'rose-green': Object.freeze({ a: 14, b: 158, c: 295, light: 35, chroma: [0.1, 0.06, 0.05] }),
  'ochre-mint': Object.freeze({ a: 80, b: 165, c: 125, light: 95, chroma: [0.05, 0.07, 0.04] }),
  'grey-red': Object.freeze({ a: 70, b: 18, c: 350, light: 60, chroma: [0.018, 0.13, 0.03] }),
  'cyan-lime': Object.freeze({ a: 200, b: 128, c: 165, light: 118, chroma: [0.07, 0.12, 0.05] }),
  'orange-green': Object.freeze({ a: 48, b: 145, c: 95, light: 70, chroma: [0.08, 0.07, 0.05] }),
  'indigo-rose': Object.freeze({ a: 282, b: 352, c: 318, light: 5, chroma: [0.1, 0.12, 0.06] }),
  'blue-ochre': Object.freeze({ a: 250, b: 84, c: 150, light: 90, chroma: [0.03, 0.12, 0.03] }),
  'rose-lime': Object.freeze({ a: 2, b: 140, c: 55, light: 75, chroma: [0.1, 0.04, 0.04] }),
  'sky-ochre': Object.freeze({ a: 228, b: 82, c: 140, light: 100, chroma: [0.07, 0.08, 0.04] }),
  'magenta-ochre': Object.freeze({ a: 322, b: 78, c: 15, light: 65, chroma: [0.06, 0.1, 0.05] }),
  'orange-blue': Object.freeze({ a: 55, b: 255, c: 300, light: 65, chroma: [0.11, 0.08, 0.05] }),
});
/** How light the picture is: Oklab L of a ramp's dark end, middle and light end · the sky's top and foot · the shade near and far · the key's strength */
export const HUE_KEYS = Object.freeze({
  high: Object.freeze({ ramp: [0.36, 0.7, 0.95], sky: [0.76, 0.95], fill: [0.62, 0.78], sun: 0.85 }),
  mid: Object.freeze({ ramp: [0.2, 0.55, 0.88], sky: [0.48, 0.82], fill: [0.42, 0.56], sun: 1 }),
  low: Object.freeze({ ramp: [0.12, 0.38, 0.74], sky: [0.17, 0.42], fill: [0.26, 0.34], sun: 0.7 }),
});

/** The hue `t` of the way from one to another by the shorter way round. @param {number} a @param {number} b @param {number} t */
export function hueMix(a, b, t) { return (a + ((((b - a) % 360) + 540) % 360 - 180) * t + 360) % 360; }
/** How far two hues lie apart, 0 … 180. @param {number} a @param {number} b */
export function hueGap(a, b) { return Math.abs((((b - a) % 360) + 540) % 360 - 180); }

/** A colour inside sRGB: where the chroma does not fit it gives way, the hue stays. @param {number} L @param {number} C @param {number} hue @returns {number} */
export function hueColor(L, C, hue) {
  const ca = Math.cos((hue * Math.PI) / 180), sa = Math.sin((hue * Math.PI) / 180);
  const fits = (/** @type {number} */ c) => {
    const l = (L + 0.3963377774 * c * ca + 0.2158037573 * c * sa) ** 3, m = (L - 0.1055613458 * c * ca - 0.0638541728 * c * sa) ** 3, s = (L - 0.0894841775 * c * ca - 1.291485548 * c * sa) ** 3;
    const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, b = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
    return Math.min(r, g, b) > -0.0005 && Math.max(r, g, b) < 1.0005;
  };
  let lo = 0, hi = C;
  if (fits(C)) lo = C; else for (let i = 0; i < 12; i++) { const k = (lo + hi) / 2; if (fits(k)) lo = k; else hi = k; }
  return oklabToHex(L, lo * ca, lo * sa);
}
const lin = (/** @type {number} */ hex) => [16, 8, 0].map((s) => { const v = ((hex >> s) & 255) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });

const OPTIONS = takes('hueScheme', 'key:high|low|mid steps chroma');
const PAIR_OPTIONS = takes('hueScheme: the pair', 'a b c accent light chroma');

/**
 * A PALETTE AND ITS LIGHT from two hues and a third (the head of this file).
 * @param {string | { a: number, b: number, c?: number, accent?: number, light?: number, chroma?: number[] }} pair a name of HUE_PAIRS or a row like those
 * @param {{ key?: 'high' | 'mid' | 'low', steps?: number, chroma?: number }} [o] key (mid) · steps of a ramp (8) · chroma: × the row's own (1)
 */
export function hueScheme(pair, o = {}) {
  PAIR_OPTIONS(pair);
  OPTIONS(o);
  const P = typeof pair === 'string' ? HUE_PAIRS[pair] : pair;
  if (!P) throw new Error(`hueScheme: no pair "${pair}" (${Object.keys(HUE_PAIRS).join(', ')}), or { a, b, c }`);
  const key = o.key ?? 'mid', K = HUE_KEYS[key], n = o.steps ?? 8, [ca, cb, cc] = (P.chroma ?? [0.09, 0.08, 0.04]).map((/** @type {number} */ v) => v * (o.chroma ?? 1));
  if (!K) throw new Error(`hueScheme: key "${key}" is no key (${Object.keys(HUE_KEYS).join(', ')})`);
  const a = P.a, b = P.b, c = P.c ?? hueMix(a, b, 0.5), light = P.light ?? hueMix(a, 100, 0.5);
  let accent = P.accent;
  if (accent === undefined) {
    const far = Array.from({ length: 24 }, (_, i) => i * 15).map((h) => ({ h, d: Math.min(hueGap(h, a), hueGap(h, b), hueGap(h, c)) })).sort((p, q) => q.d - p.d || p.h - q.h).filter((q, i, all) => q.d > all[0].d * 0.6);
    accent = far[Math.round(a * 3 + b * 7) % far.length].h;
  }
  /** dark end three quarters of the way to the third hue, light end half way to the light's */
  const ramp = (/** @type {number} */ h, /** @type {number} */ C, count = n) => rampFrom([
    hueColor(K.ramp[0], Math.min(0.05, C * 0.6), hueMix(h, c, 0.75)), hueColor((K.ramp[0] + K.ramp[1]) / 2, C * 0.95, hueMix(h, c, 0.3)), hueColor(K.ramp[1], C, h),
    hueColor((K.ramp[1] + K.ramp[2]) / 2, C * 0.85, hueMix(h, light, 0.22)), hueColor(K.ramp[2], C * 0.45, hueMix(h, light, 0.5))], count);
  const A = ramp(a, ca), B = ramp(b, cb), F = ramp(c, cc), X = ramp(/** @type {number} */ (accent), 0.15, 5);
  const [s0, s1] = K.sky, sky = rampFrom([hueColor(s0, cb * 0.7, hueMix(b, c, 0.35)), hueColor((s0 + s1) / 2, cc, c), hueColor(s1, Math.max(0.03, ca * 0.55), light)], n);
  const shade = hueMix(b, c, 0.5), near = hueColor(K.fill[0], 0.035, shade), far = hueColor(K.fill[1], 0.04, hueMix(c, shade, 0.4)), haze = sky[Math.round((n - 1) * 0.6)], sun = lin(hueColor(0.9, 0.07, light)), top = Math.max(...sun);
  return {
    key, hues: { a, b, c, accent: /** @type {number} */ (accent), light, shade }, a: A, b: B, c: F, accent: X, sky, list: [A, B, F, sky, X], colors: { light: hueColor(0.9, 0.07, light), shade: near, haze },
    env: { sun: { color: sun.map((v) => v / top), intensity: K.sun }, ambient: { near: lin(near), far: lin(far) }, fog: { far: lin(haze) }, sky: { top: lin(sky[0]), bottom: lin(sky[n - 1]) } },
  };
}
