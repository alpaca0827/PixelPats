// @ts-check
// lib/hues — three starting palettes for a subject and its light (`tone.mjs start`). The words of the subject give the hues its things have, the
// words of the light how light the picture is and which hues that light can have; the three are chosen as far apart as they will go:
//   1  the thing's own colours, lit as the words say
//   2  the light's colour over everything, another reading of the same hour
//   3  against both: a pair nobody expects of the subject, still with its key
// Orange light on blue shade is left out unless it is all the words allow, and then it says so. Rows of numbers, no pictures.
import { HUE_PAIRS, hueGap, hueMix, hueScheme } from '../../assets/engine/paint/hues.js';
import { drawLabel, createImage, fillRect, saveImage } from './image.mjs';
import { mulberry32 } from './quant.mjs';

/** What things are made of, by their words: [words, hue (Oklch degrees), chroma]. A word may stand in several rows. */
export const THING_HUES = /** @type {[RegExp, number, number][]} */ ([
  [/\b(moss|fern|ivy|jungle|forest|wood|woods|thicket|frog|lizard|cact\w+)\b/, 138, 0.09], [/\b(grass|meadow|field|lawn|pasture|leaf|leaves|garden|vine\w*|hedge|tea|parrot)\b/, 128, 0.1],
  [/\b(reed\w*|marsh|swamp|bog|olive\w*|toad)\b/, 115, 0.06], [/\b(wheat|corn|straw|hay|barley|harvest|honey|bee\w*|amber|beer|lion|autumn)\b/, 88, 0.1],
  [/\b(sand|dune\w*|desert|beach|bread|bak\w+|flour|parchment|book\w*|library|camel\w*|savanna\w*|giraffe\w*)\b/, 78, 0.06], [/\b(gold\w*|brass|lemon\w*|sunflower\w*|canary|taxi)\b/, 100, 0.13],
  [/\b(rust\w*|copper|fox\w*|pottery|potter|clay|brick\w*|canyon|kiln|squirrel|carrot\w*)\b/, 42, 0.1], [/\b(oak|cabin|barn|boat\w*|workshop|carpent\w+|violin|cello|piano|leather|saddle\w*|horse\w*|deer|bear|owl\w*|sparrow\w*|coffee|chocolate)\b/, 62, 0.06],
  [/\b(lava|volcano\w*|forge|smith\w*|furnace|fire\w*|ember\w*|dragon\w*|blood|poppy|poppies|tomato\w*|cherry|cherries|lobster|theatre|circus)\b/, 28, 0.15],
  [/\b(rose\w*|blossom\w*|flamingo\w*|pig\w*|candy|peach\w*|sakura|shell\w*|coral\w*|orchard)\b/, 5, 0.1], [/\b(orchid\w*|heather|plum\w*|grape\w*|wine|vineyard|lavender|lilac|thistle\w*|velvet|octopus|nebula)\b/, 325, 0.09],
  [/\b(wizard\w*|witch\w*|magic|crystal\w*|amethyst|ghost\w*|dream\w*|iris|violet\w*|cave\w*|galaxy|space\w*|star\w*)\b/, 298, 0.08], [/\b(night|raven\w*|crow\w*|ink|whale\w*|midnight|police)\b/, 275, 0.05],
  [/\b(sea|ocean|wave\w*|lighthouse\w*|harbour|harbor|port|ship\w*|sailor\w*|sail\w*|fjord|lake|river|rain\w*|swimm\w+|pool|tuna|dolphin\w*)\b/, 225, 0.07], [/\b(ice|iceberg\w*|glacier\w*|penguin\w*|polar|frost\w*|snow\w*|winter|swan\w*)\b/, 215, 0.03],
  [/\b(lagoon|turquoise|kingfisher|mermaid\w*|aquarium|turtle\w*|jade|dragonfl\w+|copper roof\w*|verdigris)\b/, 185, 0.08],
  [/\b(stone\w*|rock\w*|castle\w*|ruin\w*|cathedral|temple\w*|statue\w*|mountain\w*|cliff\w*|quarry|street|city|town|village|tower\w*|bridge\w*|wall\w*)\b/, 72, 0.025],
  [/\b(robot\w*|machine\w*|factory|steel|iron|train\w*|station|engine\w*|knight\w*|submarine\w*|hangar|garage|lab\w*)\b/, 240, 0.025], [/\b(neon|arcade|club|disco|cyber\w*|hologram\w*)\b/, 340, 0.15],
]);

/** What a light is like, by its words: [words, the keys it is seen in (likeliest first), the hues it can have, the picture's chroma ×]. */
export const LIGHT_HUES = /** @type {[RegExp, ('high' | 'mid' | 'low')[], number[], number][]} */ ([
  [/\b(dawn|daybreak|first light|sunrise)\b/, ['mid', 'high', 'low'], [10, 100, 340, 160], 0.9], [/\b(morning|early)\b/, ['high', 'mid', 'high'], [105, 60, 190], 0.9],
  [/\b(noon|midday|day|daylight|summer|sunny|sun)\b/, ['high', 'high', 'mid'], [105, 90, 140], 1.1], [/\b(afternoon|late)\b/, ['mid', 'high', 'mid'], [88, 110, 45], 1.05],
  [/\b(sunset|evening|golden hour|gold\w* light)\b/, ['mid', 'mid', 'low'], [15, 95, 340, 60], 1.1], [/\b(dusk|twilight|blue hour)\b/, ['mid', 'low', 'low'], [345, 120, 300, 20], 0.95],
  [/\b(night|midnight|moon\w*|starr?y|stars)\b/, ['low', 'low', 'mid'], [165, 95, 300, 230], 0.85], [/\b(lamp\w*|candle\w*|lantern\w*|hearth|torch\w*|firelight|fire)\b/, ['low', 'mid', 'low'], [80, 35, 110], 1.05],
  [/\b(neon|disco|sign\w*|screen\w*)\b/, ['low', 'low', 'mid'], [345, 165, 125, 305], 1.3], [/\b(overcast|cloud\w*|grey|gray|dull|drizzle)\b/, ['mid', 'high', 'mid'], [120, 200, 330], 0.6],
  [/\b(fog\w*|mist\w*|haze|hazy|smoke|steam)\b/, ['high', 'mid', 'high'], [130, 30, 200], 0.65], [/\b(rain\w*|storm\w*|thunder\w*|wet)\b/, ['mid', 'low', 'mid'], [150, 110, 320], 0.8],
  [/\b(snow\w*|frost\w*|winter|ice)\b/, ['high', 'high', 'mid'], [20, 190, 100], 0.7], [/\b(underwater|deep sea|under the sea|sunken)\b/, ['mid', 'low', 'mid'], [150, 190, 120], 1], [/\b(shade|under trees|indoors?|room|window)\b/, ['mid', 'high', 'low'], [120, 70, 200], 0.9],
]);

/** Shares of a list of colours that lie in orange-brown (0–60°) and in blue-teal (150–250°), hues as HSV has them, among the coloured ones (saturation over .25): most pictures of this kind sit in the two almost whole. @param {number[]} colors @returns {[number, number]} 0 … 1 */
export function bandShares(colors) {
  let all = 0, warm = 0, cool = 0;
  for (const hex of colors) {
    const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255, mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
    if (!mx || d / mx <= 0.25) continue;
    const h = 60 * (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4);
    all++; if (h <= 60) warm++; else if (h >= 150 && h <= 250) cool++;
  }
  return all ? [warm / all, cool / all] : [0, 0];
}
/** Is a pair the one every second picture has: one hue of orange to ochre, the other of teal to blue? @param {number} a @param {number} b */
export const isUsual = (a, b) => (hueGap(a, 60) < 28 && hueGap(b, 235) < 40) || (hueGap(b, 60) < 28 && hueGap(a, 235) < 40);
const hash = (/** @type {string} */ s) => { let h = 7; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0; return h; };

/**
 * Three unlike palettes for a subject and its light (the head of this file). The same words give the same three; a seed gives three others, each its own.
 * @param {string} subject @param {{ light?: string, key?: 'high' | 'mid' | 'low', hues?: number[], seed?: number }} [o] hues: the subject's own, when you know better than its words
 */
export function startPalettes(subject, o = {}) {
  const text = `${subject} ${o.light ?? ''}`.toLowerCase(), at = (/** @type {RegExp} */ re, /** @type {string} */ s) => s.toLowerCase().search(re);
  const things = o.hues ? o.hues.map((h) => ({ hue: h, chroma: 0.09 })) : THING_HUES.map((r) => ({ hue: r[1], chroma: r[2], i: at(r[0], subject) })).filter((r) => r.i >= 0).sort((p, q) => p.i - q.i);   // the first thing named leads
  const lights = LIGHT_HUES.map((r) => ({ r, i: at(r[0], text) })).filter((q) => q.i >= 0).sort((p, q) => p.i - q.i).map((q) => q.r), L = lights[0] ?? [/./, ['mid', 'high', 'low'], [100, 20, 170, 320], 1], tie = hash(text) % 997, rand = o.seed === undefined ? null : mulberry32(hash(`${text} ${o.seed}`)), own = things.length ? things : [{ hue: (hash(text) % 24) * 15, chroma: 0.08 }];
  const tints = [...new Set(lights.length > 1 ? [lights[0][2][0], lights[1][2][0], ...lights[0][2].slice(1), ...lights[1][2].slice(1)] : L[2])], keyOf = (/** @type {number} */ i) => o.key ?? L[1][i], loud = L[3], h0 = own[0], h1 = own[1];
  const rows = Object.entries(HUE_PAIRS).map(([name, p]) => ({ name, ...p, chroma: [...p.chroma], light: /** @type {number} */ (p.light) }));
  /** @type {any[]} */ const out = [];
  const pick = (/** @type {any[]} */ list, /** @type {(p: any) => number} */ cost) => {
    const ranked = list.filter((p) => !out.some((q) => q.name === p.name)).map((p) => ({ p, c: cost(p) + (isUsual(p.a, p.b) ? 400 : 0) + out.reduce((s, q) => s + Math.max(0, 60 - hueGap(q.a, p.a)) * 1.2 + Math.max(0, 50 - hueGap(q.b, p.b)) * 0.8, 0) })).sort((x, y) => x.c - y.c);
    // without a seed the best one, or of two as good the one the words fall on; a seed takes any that fits, its hues a little turned
    if (!rand) return ranked[Math.min(ranked.length - 1, ranked.length > 1 && ranked[1].c < ranked[0].c + 22 ? (tie >> out.length) & 1 : 0)].p;
    const apart = ranked.filter((r) => out.every((q) => hueGap(q.a, r.p.a) + hueGap(q.b, r.p.b) >= 84)), fit = (apart.length ? apart : ranked).filter((r, i, all) => i < 5 && r.c < all[0].c + 70), p = fit[Math.floor(rand() * fit.length)].p, turn = (rand() - 0.5) * 24, q = { ...p, a: (p.a + turn + 360) % 360, b: (p.b + turn + 360) % 360, c: (p.c + turn + 360) % 360 };
    return isUsual(q.a, q.b) ? p : q;
  };
  // 1: the big masses in the first thing's hue, the second thing's in the other; the row lends the rest
  const one = pick(rows, (p) => hueGap(p.a, h0.hue) + (h1 ? hueGap(p.b, h1.hue) * 0.7 : 0));
  const first = { ...one, a: h0.hue, b: h1 && hueGap(h1.hue, h0.hue) > 40 && !isUsual(h0.hue, h1.hue) ? h1.hue : one.b, light: tints[0], chroma: [Math.max(h0.chroma, 0.02), one.chroma[1], one.chroma[2]] };
  if (isUsual(first.a, first.b)) first.b = hueMix(first.a, first.b + 95, 0.9);
  if (hueGap(first.a, first.b) < 40) first.b = (first.a + 150) % 360;
  first.c = hueGap(first.a, first.b) > 150 ? one.c : hueMix(first.a, first.b, 0.5); out.push(first);
  // 2: the light's own hue over the masses · 3: as far from both as the table goes
  const t2 = tints[1 % tints.length], two = pick(rows, (p) => Math.min(hueGap(p.a, t2), hueGap(p.b, t2) + 12)); out.push({ ...two, light: t2 });
  const three = pick(rows, (p) => 200 - Math.min(hueGap(p.a, first.a), hueGap(p.a, two.a)) - 0.5 * Math.min(hueGap(p.b, first.b), hueGap(p.b, two.b))); out.push({ ...three, light: tints[2 % tints.length] });
  const why = [things.length ? 'the colours its things have' : 'no word of the subject is known here: a hue by its letters (--hues 140,20 says its own)', lights.length ? 'the light\'s own colour over everything' : 'another light over everything (--light "dusk, fog" says which)', 'against both: a pair nobody expects of it'];
  return out.map((p, i) => {
    const row = { a: Math.round(p.a), b: Math.round(p.b), c: Math.round(p.c), light: Math.round(p.light), chroma: p.chroma.map((/** @type {number} */ v) => Math.round(v * loud * 1000) / 1000) }, scheme = hueScheme(row, { key: keyOf(i) });
    return { name: hueNames(row), why: why[i], row, scheme, bands: bandShares(scheme.list.slice(0, 4).flat()), common: isUsual(row.a, row.b) };
  });
}

const NAMES = /** @type {[number, string][]} */ ([[0, 'rose'], [30, 'red'], [55, 'orange'], [82, 'ochre'], [108, 'yellow'], [130, 'lime'], [150, 'green'], [175, 'mint'], [200, 'teal'], [230, 'sky blue'], [260, 'blue'], [285, 'indigo'], [308, 'violet'], [332, 'magenta']]);
/** the names of a row's hues @param {{ a: number, b: number, c: number, chroma: number[] }} r */
function hueNames(r) { const n = (/** @type {number} */ h, /** @type {number} */ c) => (c < 0.035 ? 'greyish ' : '') + NAMES.reduce((p, q) => (hueGap(q[0], h) < hueGap(p[0], h) ? q : p))[1]; return `${n(r.a, r.chroma[0])} and ${n(r.b, r.chroma[1])}, bent towards ${n(r.c, 1)}`; }

/**
 * The three on one sheet: a sample picture of masses (nobody's subject) in each, with its ramps, key light, shade and haze below.
 * @param {ReturnType<typeof startPalettes>} three @param {string} file
 */
export function paletteSheet(three, file) {
  const CW = 300, CH = 262, pad = 8, img = createImage(three.length * (CW + pad) + pad, CH + pad * 2, [24, 24, 28, 255]), rgb = (/** @type {number} */ c) => /** @type {[number, number, number, number]} */ ([(c >> 16) & 255, (c >> 8) & 255, c & 255, 255]);
  const lum = (/** @type {number} */ c) => 0.2126 * ((c >> 16) & 255) + 0.7152 * ((c >> 8) & 255) + 0.0722 * (c & 255);
  three.forEach(({ scheme: S, name }, k) => {
    const X = pad + k * (CW + pad), Y = pad, box = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ c) => fillRect(img, X + x, Y + y, w, h, rgb(c)), n = S.sky.length;
    for (let i = 0; i < n; i++) box(0, i * 13, CW, 14, S.sky[i]);
    const hill = (/** @type {number} */ base, /** @type {number} */ amp, /** @type {number} */ f, /** @type {number[]} */ r, /** @type {number} */ s) => { for (let x = 0; x < CW; x++) { const y = Math.round(base + amp * (Math.sin(x * f + s) + 0.45 * Math.sin(x * f * 2.7 + s * 3))), sun = -(Math.cos(x * f + s) + 0.45 * 2.7 * Math.cos(x * f * 2.7 + s * 3)); box(x, y, 1, 150 - y, r[4]); if (sun > 0) box(x, y, 1, Math.min(150 - y, Math.round(sun * 9)), r[5]); } };
    hill(84, 11, 0.021, S.c, k + 0.4); hill(104, 8, 0.034, S.b, k + 2.1);
    box(0, 122, CW, 50, S.a[4]); box(0, 122, CW, 2, S.a[6]); box(0, 152, CW, 20, S.a[3]); for (let i = 0; i < 26; i++) box((i * 67 + 13) % (CW - 14), 128 + ((i * 29) % 38), 5 + (i % 3) * 4, 2, S.a[i % 3 ? 3 : 5]);
    // a block, a round body and a small bright thing, lit from the left, their shadows on the ground
    box(112, 128, 78, 6, S.a[2]); box(84, 56, 30, 74, S.a[5]); box(114, 60, 20, 70, S.a[2]); box(84, 56, 30, 3, S.a[7]);
    for (let y = -20; y <= 20; y++) for (let x = -20; x <= 20; x++) if (x * x + y * y <= 400) { const q = (-x * 0.75 - y * 0.6) / 20; box(204 + x, 112 + y, 1, 1, S.b[q > 0.72 ? 7 : q > 0.35 ? 6 : q > -0.05 ? 5 : q > -0.5 ? 3 : 2]); }
    box(212, 132, 44, 4, S.a[2]); box(256, 118, 8, 14, S.accent[3]); box(264, 118, 4, 14, S.accent[1]); box(258, 116, 4, 2, S.accent[4]);
    [S.a, S.b, S.c, S.sky, S.accent].forEach((r, j) => r.forEach((/** @type {number} */ c, /** @type {number} */ i) => box(i * (CW * 0.62 / r.length), 176 + j * 13, Math.ceil(CW * 0.62 / r.length), 12, c)));
    [['LIGHT', S.colors.light], ['SHADE', S.colors.shade], ['HAZE', S.colors.haze]].forEach(([t, c], j) => { box(196, 176 + j * 22, 104, 20, /** @type {number} */ (c)); drawLabel(img, X + 200, Y + 181 + j * 22, /** @type {string} */ (t), lum(/** @type {number} */ (c)) < 110 ? [235, 235, 240, 255] : [16, 16, 20, 255], 1, [0, 0, 0, 0]); });
    drawLabel(img, X, Y + 246, `${k + 1} ${name.toUpperCase()}`, [230, 230, 236, 255], 1, [0, 0, 0, 0]);
  });
  saveImage(file, img);
  return file;
}
