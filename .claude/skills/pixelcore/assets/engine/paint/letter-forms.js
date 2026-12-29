// @ts-check
// paint/letter-forms — THE ALPHABET AS STROKES, and the styles that put flesh on them: rows of data for createLetters
// (paint/letters.js). No outline and no picture is stored here: a letter is the lines a hand would write, in writing order,
// on a box of its own width; letter-ink.js gives them weight and draws the px.
//
//   LETTER_FORMS    { A: { w, s, d: [...] }, ... }   A to Z, a to z, 0 to 9, the punctuation of a title, æ œ ø ß ð þ ł đ ı
//   LETTER_MARKS    the accents, by combining character: every letter with a mark (é, Ž, ő, ç, ą, ț) is put together
//   LETTER_STYLES   named styles as rows to copy
//
// A FORM   w  its width over the cap height, at a weight of 0.16 · s  how many stems stand side by side in it (what a heavier
//             weight adds to its width) · zone 'x' for small letters, 'cap' (default) for all others · d  its strokes
//          light  what is left of a heavy style's weight in a sign with much in it (1) · holes  how many counters it has: where one
//             would close at a small size or a heavy weight the letter gets wider, then thinner · mirror  its two halves are alike
//             (in a style whose pen has no angle) · plain  a sign that never carries serifs
//          Units of a stroke: x 0 … 1 from the left edge to the right one. y 0 the cap line (small letters: the x line), 1 the
//          base line, 2 the descender line; small letters: -1 the ascender line. The flesh stays inside: a stem at x 0
//          has its left edge on the box, a bar at y 1 its lower edge on the base line.
// A STROKE is a string:
//          M x y [deg]   starts there (deg: where it is heading, for a curve; 0 right, 90 down)
//          L x y         a straight line · a change of direction is a corner
//          h x y         a curve that arrives level · v x y  one that arrives upright · a x y deg  one that arrives at an angle
//          s x y         a curve that arrives in line with the point after it · Z  closes the stroke smoothly
//          * k           how thick it is at this point: 0 as a level bar, 1 as a stem (left out: by its direction and the
//                        style's contrast)
//          . x y         a dot
//          in front: t or k  the whole stroke thin or thick, f  fine: a line through a letter · <x or >x  cut at the far side of a stem that stands at x · ^ or _
//                        its start, its end stays plain (no serif, no flare)
//          Curves leave in the direction the stroke has reached, so they join without a kink.
//   const THORN = { w: 0.7, s: 1.6, d: ['M 0 0 L 0 1', 'M 0 .24 L .5 .24 v 1 .5 h .5 .76 L 0 .76'] };
//   createLetters('AB\u00de', { forms: { '\u00de': THORN } })            // your own letters, runes, a crest: more rows
// gap: [x, y0, y1] …  where a stencil's bridges cut the letter (a style with `gap`); left out: it has none.

/** @typedef {{ w: number, s?: number, light?: number, holes?: number, mirror?: boolean, plain?: boolean, join?: string, zone?: 'cap' | 'x', d: string[], gap?: number[][] }} LetterForm */

const RING = 'M .5 0 180 v 0 .5 h .5 1 v 1 .5 h .5 0 Z', S = 'M .97 .2 -100 .48 h .5 0 v 0 .27 a .5 .5 24 * 1 v 1 .73 h .5 1 a .03 .8 -80 .52';
const V = [[0.5, 0, 1]];

/** @type {Record<string, LetterForm>} */
export const LETTER_FORMS = {
  A: { w: 0.9, s: 2, d: ['M .5 0 L 0 1', 'M .5 0 L 1 1', 't M .16 .68 L .84 .68'], gap: [[0.5, 0, 1]] },
  B: { w: 0.76, s: 2, d: ['M 0 0 L 0 1', 'M 0 0 L .42 0 v .93 .24 h .42 .48 L 0 .48', 'M 0 .48 L .46 .48 v 1 .74 h .46 1 L 0 1'], gap: [[0.42, 0, 1]] },
  C: { w: 0.8, s: 2, d: ['M 1 .23 -98 h .52 0 v 0 .5 h .52 1 a 1 .77 -82'], gap: V },
  D: { w: 0.82, s: 2, d: ['M 0 0 L 0 1', 'M 0 0 L .38 0 v 1 .5 h .38 1 L 0 1'], gap: [[0.42, 0, 1]] },
  E: { w: 0.66, s: 1, d: ['M 0 0 L 0 1', 'M 0 0 L 1 0', 'M 0 .48 L .88 .48', 'M 0 1 L 1 1'] },
  F: { w: 0.62, s: 1, d: ['M 0 0 L 0 1', 'M 0 0 L 1 0', 'M 0 .5 L .86 .5'] },
  G: { w: 0.85, s: 2, d: ['M .98 .22 -100 .5 h .52 0 v 0 .5 h .52 1 v 1 .74 L 1 .56', 'M .56 .56 L 1 .56'], gap: V },
  H: { w: 0.84, s: 2, d: ['M 0 0 L 0 1', 'M 1 0 L 1 1', 'M 0 .48 L 1 .48'] },
  I: { w: 0.16, s: 1, d: ['M .5 0 L .5 1'] },
  J: { w: 0.58, s: 1.7, d: ['M 1 0 L 1 .66 h .46 1 a 0 .74 -88'] },
  K: { w: 0.84, s: 2, d: ['M 0 0 L 0 1', '>0 t M 1 0 L -.15 .72', 'k M .328 .421 L 1 1'] },
  L: { w: 0.62, s: 1, d: ['M 0 0 L 0 1 L 1 1'] },
  M: { w: 1.04, s: 2.7, d: ['t M 0 0 L 0 1', 'k M 0 0 L .5 .78', 't M 1 0 L .5 .78', 'M 1 0 L 1 1'] },
  N: { w: 0.85, s: 2.3, d: ['t M 0 0 L 0 1', 'k M 0 0 L 1 1', 't M 1 0 L 1 1'] },
  O: { w: 0.88, s: 2, d: [RING], gap: V },
  P: { w: 0.74, s: 2, d: ['M 0 0 L 0 1', 'M 0 0 L .42 0 v 1 .28 h .42 .56 L 0 .56'], gap: [[0.44, 0, 0.6]] },
  Q: { w: 0.88, s: 2, d: [RING, 'k M .58 .7 L 1.02 1.1'], gap: V },
  R: { w: 0.8, s: 2, d: ['M 0 0 L 0 1', 'M 0 0 L .42 0 v .95 .27 h .42 .54 L 0 .54', 'k M .42 .54 L 1 1'], gap: [[0.44, 0, 0.58]] },
  S: { w: 0.72, s: 2, d: [S], gap: V },
  T: { w: 0.76, s: 1, d: ['M 0 0 L 1 0', 'M .5 0 L .5 1'] },
  U: { w: 0.83, s: 2, d: ['M 0 0 L 0 .6 h .5 1 v 1 .6 L 1 0'], gap: [[0.5, 0.7, 1]] },
  V: { w: 0.88, s: 2, d: ['M 0 0 L .5 1', 'M 1 0 L .5 1'] },
  W: { w: 1.28, s: 3.2, d: ['M 0 0 L .27 1', 'M .5 0 L .27 1', 'M .5 0 L .73 1', 'M 1 0 L .73 1'] },
  X: { w: 0.86, s: 2, d: ['M 0 0 L 1 1', 'M 1 0 L 0 1'] },
  Y: { w: 0.86, s: 2, d: ['<.5 M 0 0 L .62 .72', '>.5 M 1 0 L .38 .72', 'M .5 .5 L .5 1'] },
  Z: { w: 0.74, s: 1, d: ['M 0 0 L 1 0', 'k M 1 0 L 0 1', 'M 0 1 L 1 1'] },

  a: { zone: 'x', w: 0.6, s: 2, d: ['M .06 .2 -80 .44 h .5 0 v 1 .36 L 1 1', 'M 1 .44 L .46 .44 v 0 .72 h .44 1 v 1 .68'] },
  b: { zone: 'x', w: 0.66, s: 2, d: ['M 0 -1 L 0 1', 'M 0 .5 -90 h .52 0 v 1 .5 h .52 1 v 0 .5'], gap: V },
  c: { zone: 'x', w: 0.6, s: 2, d: ['M 1 .27 -100 h .52 0 v 0 .5 h .52 1 a 1 .73 -80'] },
  d: { zone: 'x', w: 0.66, s: 2, d: ['M 1 .5 -90 h .48 0 v 0 .5 h .48 1 v 1 .5', 'M 1 -1 L 1 1'], gap: V },
  e: { zone: 'x', w: 0.64, s: 2, d: ['t M 0 .5 L 1 .5', 'M 1 .5 -90 h .5 0 v 0 .5 h .52 1 a .97 .8 -80 .5'], gap: V },
  f: { zone: 'x', w: 0.44, s: 1, d: ['^ M 1 -1 L .74 -1 v .28 -.5 L .28 1', 'M 0 0 L 1 0'] },
  g: { zone: 'x', w: 0.66, s: 2, d: ['M 1 .5 -90 h .48 0 v 0 .5 h .48 1 v 1 .5', 'M 1 0 L 1 1.36 h .48 2 a .02 1.72 -90 1'], gap: [[0.5, 0, 1]] },
  h: { zone: 'x', w: 0.64, s: 2, d: ['M 0 -1 L 0 1', 'M 0 .5 -90 * 0 h .54 0 v 1 .44 L 1 1'] },
  i: { zone: 'x', w: 0.16, s: 1, d: ['M .5 0 L .5 1', '. .5 -.62'] },
  j: { zone: 'x', w: 0.34, s: 1, d: ['M 1 0 L 1 1.4 h .1 2 L 0 2', '. 1 -.62'] },
  k: { zone: 'x', w: 0.64, s: 2, d: ['M 0 -1 L 0 1', '>0 t M .96 0 L -.2 .78', 'k M .31 .437 L 1 1'] },
  l: { zone: 'x', w: 0.16, s: 1, d: ['M .5 -1 L .5 1'] },
  m: { zone: 'x', w: 1, s: 3, d: ['M 0 0 L 0 1', 'M 0 .5 -90 * 0 h .27 0 v .5 .44 L .5 1', 'M .5 .5 -90 * 0 h .77 0 v 1 .44 L 1 1'] },
  n: { zone: 'x', w: 0.64, s: 2, d: ['M 0 0 L 0 1', 'M 0 .5 -90 * 0 h .54 0 v 1 .44 L 1 1'] },
  o: { zone: 'x', w: 0.66, s: 2, d: [RING], gap: V },
  p: { zone: 'x', w: 0.66, s: 2, d: ['M 0 0 L 0 2', 'M 0 .5 -90 h .52 0 v 1 .5 h .52 1 v 0 .5'], gap: [[0.5, 0, 1]] },
  q: { zone: 'x', w: 0.66, s: 2, d: ['M 1 .5 -90 h .48 0 v 0 .5 h .48 1 v 1 .5', 'M 1 0 L 1 2'], gap: [[0.5, 0, 1]] },
  r: { zone: 'x', w: 0.42, s: 1, d: ['M 0 0 L 0 1', 'M 0 .5 -90 * 0 h .8 0 L 1 0'] },
  s: { zone: 'x', w: 0.56, s: 2, d: ['M .97 .22 -100 .48 h .5 0 v 0 .28 a .5 .5 22 * 1 v 1 .72 h .5 1 a .03 .78 -80 .52'] },
  t: { zone: 'x', w: 0.42, s: 1, d: ['M .3 -.76 L .3 .6 h .8 1 L 1 1', 'M 0 0 L 1 0'] },
  u: { zone: 'x', w: 0.64, s: 2, d: ['M 0 0 L 0 .56 h .46 1 v 1 .5 * 0', 'M 1 0 L 1 1'] },
  v: { zone: 'x', w: 0.64, s: 2, d: ['M 0 0 L .5 1', 'M 1 0 L .5 1'] },
  w: { zone: 'x', w: 0.96, s: 3.2, d: ['M 0 0 L .27 1', 'M .5 0 L .27 1', 'M .5 0 L .73 1', 'M 1 0 L .73 1'] },
  x: { zone: 'x', w: 0.64, s: 2, d: ['M 0 0 L 1 1', 'M 1 0 L 0 1'] },
  y: { zone: 'x', w: 0.66, s: 2, d: ['M 0 0 L .497 .786', 'M 1 0 L .12 2'] },
  z: { zone: 'x', w: 0.56, s: 1, d: ['M 0 0 L 1 0', 'k M 1 0 L 0 1', 'M 0 1 L 1 1'] },

  0: { w: 0.72, s: 2, d: [RING], gap: V },
  1: { w: 0.42, s: 1, d: ['_ M .7 0 L 0 .27', '^ M .7 0 L .7 1'] },
  2: { w: 0.68, s: 2, d: ['M .02 .27 -88 h .5 0 v 1 .28 s .72 .58 L 0 1 L 1 1'] },
  3: { w: 0.68, s: 2, d: ['M .03 .19 -80 .48 h .48 0 v .94 .25 h .46 .48', '^ M .32 .48 L .46 .48 v 1 .74 h .48 1 a 0 .79 -100 .48'] },
  4: { w: 0.78, s: 2, d: ['t M .78 0 L 0 .7', '_ M 0 .7 L 1 .7', '^ M .78 0 L .78 1'], gap: [[0.54, 0.4, 1]] },
  5: { w: 0.67, s: 2, d: ['_ M .06 0 L .94 0', 'M .06 0 L .06 .46', 'M .06 .5 -40 * .4 h .5 .37 v 1 .68 h .48 1 a 0 .83 -100 .5'] },
  6: { w: 0.7, s: 2, d: ['M .96 .16 -100 .39 h .54 0 v 0 .5 L 0 .69 h .5 1 v 1 .69 h .5 .39 v 0 .69'], gap: [[0.5, 0.3, 1]] },
  7: { w: 0.66, s: 1.4, d: ['M 0 0 L 1 0', 'k M 1 0 L .26 1'] },
  8: { w: 0.7, s: 2, d: ['M .5 0 180 v .06 .24 h .5 .48 v .94 .24 h .5 0 Z', 'M .5 .48 180 v 0 .74 h .5 1 v 1 .74 h .5 .48 Z'], gap: V },
  9: { w: 0.7, s: 2, d: ['M 1 .31 90 h .5 .61 v 0 .31 h .5 0 v 1 .31 L 1 .5 h .46 1 a .04 .84 -80 .61'], gap: [[0.5, 0, 0.7]] },

  '.': { w: 0.16, s: 1, d: ['. .5 1'] },
  ',': { w: 0.16, s: 1, d: [', .5 1'] },
  ':': { w: 0.16, s: 1, d: ['. .5 .42', '. .5 1'] },
  ';': { w: 0.16, s: 1, d: ['. .5 .42', ', .5 1'] },
  '!': { w: 0.16, s: 1, d: ['M .5 0 L .5 .66', '. .5 1'] },
  '\u00a1': { w: 0.16, s: 1, d: ['. .5 0', 'M .5 .34 L .5 1'] },
  '?': { w: 0.62, s: 2, d: ['M .02 .26 -88 h .5 0 v 1 .26 s .74 .45 v .5 .68', '. .5 1'] },
  '\u00bf': { w: 0.62, s: 2, d: ['. .5 0', 'M .5 .32 90 s .26 .55 v 0 .74 h .5 1 v .98 .74'] },
  "'": { w: 0.14, s: 1, d: ['M .5 0 L .5 .26'] },
  '"': { w: 0.46, s: 2, d: ['M 0 0 L 0 .26', 'M 1 0 L 1 .26'] },
  '\u2019': { w: 0.16, s: 1, d: [', .5 .12'] },
  '\u2018': { w: 0.16, s: 1, d: ['` .5 .12'] },
  '\u201d': { w: 0.44, s: 2, d: [', 0 .12', ', 1 .12'] },
  '\u201c': { w: 0.44, s: 2, d: ['` 0 .12', '` 1 .12'] },
  '\u201e': { w: 0.44, s: 2, d: [', 0 1', ', 1 1'] },
  '\u201a': { w: 0.16, s: 1, d: [', .5 1'] },
  '-': { w: 0.36, s: 0, d: ['M 0 .56 L 1 .56'] },
  '\u2013': { w: 0.56, s: 0, d: ['M 0 .56 L 1 .56'] },
  '\u2014': { w: 0.9, s: 0, d: ['M 0 .56 L 1 .56'] },
  _: { w: 0.6, s: 0, d: ['M 0 1 L 1 1'] },
  '+': { w: 0.6, s: 1, d: ['M 0 .54 L 1 .54', 'M .5 .24 L .5 .84'] },
  '=': { w: 0.6, s: 0, d: ['M 0 .38 L 1 .38', 'M 0 .7 L 1 .7'] },
  '\u00d7': { w: 0.56, s: 2, light: 0.8, d: ['M 0 .28 L 1 .84', 'M 1 .28 L 0 .84'] },
  '*': { w: 0.46, s: 1, light: 0.6, d: ['M .5 0 L .5 .44', 'M 0 .1 L 1 .34', 'M 1 .1 L 0 .34'] },
  '/': { w: 0.5, s: 1, d: ['M 1 0 L 0 1'] },
  '(': { w: 0.32, s: 1, d: ['M 1 0 162 v 0 .5 a 1 1 18'] },
  ')': { w: 0.32, s: 1, d: ['M 0 0 18 v 1 .5 a 0 1 162'] },
  '[': { w: 0.32, s: 1, d: ['M 1 0 L 0 0 L 0 1 L 1 1'] },
  ']': { w: 0.32, s: 1, d: ['M 0 0 L 1 0 L 1 1 L 0 1'] },
  '#': { w: 0.84, s: 2, light: 0.7, d: ['M .24 0 L .24 1', 'M .76 0 L .76 1', 'M 0 .3 L 1 .3', 'M 0 .7 L 1 .7'] },
  '%': { w: 1.02, s: 3, light: 0.62, d: ['M .2 0 180 v 0 .22 h .2 .44 v .42 .22 h .2 0 Z', 'M .84 0 L .18 1', 'M .78 .56 180 v .58 .78 h .78 1 v 1 .78 h .78 .56 Z'] },
  '&': { w: 1, s: 2.4, light: 0.66, d: ['k M 1 1 L .2 .32 v .12 .18 h .38 0 v .66 .19 s .56 .36 L .14 .55 v 0 .74 h .38 1 v .9 .56'] },
  '\u2026': { w: 0.84, s: 3, d: ['. 0 1', '. .5 1', '. 1 1'] },
  '\u00b7': { w: 0.16, s: 1, d: ['. .5 .56'] },
  '\u00ab': { w: 0.56, s: 1.4, light: 0.62, d: ['M .46 .3 L 0 .58 L .46 .86', 'M 1 .3 L .54 .58 L 1 .86'] },
  '\u00bb': { w: 0.56, s: 1.4, light: 0.62, d: ['M 0 .3 L .46 .58 L 0 .86', 'M .54 .3 L 1 .58 L .54 .86'] },
  '\u2039': { w: 0.32, s: 1, light: 0.62, d: ['M 1 .3 L 0 .58 L 1 .86'] },
  '\u203a': { w: 0.32, s: 1, light: 0.62, d: ['M 0 .3 L 1 .58 L 0 .86'] },

  '\u00c6': { w: 1.18, s: 2, d: ['M .52 0 L 0 1', 'M .52 0 L .52 1', 'M .52 0 L 1 0', 'M .52 .48 L .94 .48', 'M .52 1 L 1 1', 't M .18 .68 L .52 .68'] },
  '\u0152': { w: 1.2, s: 2, d: ['M .52 0 L .36 0 v 0 .5 h .36 1 L .52 1', 'M .52 0 L .52 1', 'M .52 0 L 1 0', 'M .52 .48 L .94 .48', 'M .52 1 L 1 1'] },
  '\u00d8': { w: 0.88, s: 2, d: [RING, 'f M .96 -.08 L .04 1.08'] },
  '\u00d0': { w: 0.88, s: 2, d: ['M .1 0 L .1 1', 'M .1 0 L .44 0 v 1 .5 h .44 1 L .1 1', 'M 0 .48 L .46 .48'] },
  '\u0141': { w: 0.66, s: 1, d: ['M .1 0 L .1 1 L 1 1', 'f M .56 .32 L 0 .64'] },
  '\u00de': { w: 0.72, s: 2, d: ['M 0 0 L 0 1', 'M 0 .22 L .42 .22 v 1 .49 h .42 .76 L 0 .76'], gap: [[0.44, 0.1, 0.9]] },
  '\u1e9e': { w: 0.82, s: 2, d: ['M 0 1 L 0 .34 h .5 0 L .94 0 L .56 .4 v 1 .72 h .56 1 L .36 1'] },
  '\u00e6': { zone: 'x', w: 1.02, s: 3, light: 0.8, d: ['M .04 .2 -72 h .27 0 v .5 .36 L .5 .7', 'M .5 .44 L .26 .44 v 0 .72 h .25 1 v .5 .68', 't M .5 .5 L 1 .5', 'M 1 .5 -90 h .75 0 v .5 .5 h .76 1 a .98 .8 -52'] },
  '\u0153': { zone: 'x', w: 1.08, s: 3, light: 0.8, d: ['M .27 0 180 v 0 .5 h .27 1 v .5 .5 h .27 0 Z', 't M .5 .5 L 1 .5', 'M 1 .5 -90 h .75 0 v .5 .5 h .76 1 a .98 .8 -52'] },
  '\u00f8': { zone: 'x', w: 0.66, s: 2, d: [RING, 'f M .98 -.12 L .02 1.12'] },
  '\u00f0': { zone: 'x', w: 0.66, s: 2, d: [RING, 'M .22 -.92 20 * .6 v 1 .5', 'f M .24 -.42 L .84 -.76'] },
  '\u00fe': { zone: 'x', w: 0.66, s: 2, d: ['M 0 -1 L 0 2', 'M 0 .5 -90 h .52 0 v 1 .5 h .52 1 v 0 .5'], gap: [[0.5, 0, 1]] },
  '\u00df': { zone: 'x', w: 0.68, s: 2, d: ['M 0 1 L 0 -.5 h .46 -1 v .9 -.54 h .5 -.1', 'M .34 -.1 L .5 -.1 v 1 .44 h .52 1 L .36 1'] },
  '\u0142': { zone: 'x', w: 0.36, s: 1, d: ['M .5 -1 L .5 1', 'f M 1 -.26 L 0 .26'] },
  '\u0111': { zone: 'x', w: 0.66, s: 2, d: ['M 1 .5 -90 h .48 0 v 0 .5 h .48 1 v 1 .5', 'M 1 -1 L 1 1', 'f M .52 -.6 L 1.2 -.6'], gap: V },
  '\u0126': { w: 0.84, s: 2, d: ['M 0 0 L 0 1', 'M 1 0 L 1 1', 'M 0 .52 L 1 .52', 'f M -.14 .22 L 1.14 .22'] },
  '\u0127': { zone: 'x', w: 0.64, s: 2, d: ['M 0 -1 L 0 1', 'M 0 .5 -90 * 0 h .54 0 v 1 .44 L 1 1', 'f M -.24 -.6 L .5 -.6'] },
  '\u0131': { zone: 'x', w: 0.16, s: 1, d: ['M .5 0 L .5 1'] },
  '\u0237': { zone: 'x', w: 0.34, s: 1, d: ['M 1 0 L 1 1.4 h .1 2 L 0 2'] },
};
for (const [n, all] of /** @type {[number, string][]} */ ([[1, 'ADOPQRabdegopq0469#\u00d0\u00de\u00f0\u00fe\u00c6\u0111\u0126'], [2, 'B8&%\u00d8\u00f8\u00e6\u0153']])) for (const c of all) LETTER_FORMS[c].holes = n;
for (const c of 'AHIMOTUVWXYilovwx08.:!-_+=*"\'\u2013\u2014\u00d7\u00b7\u2026\u0131') LETTER_FORMS[c].mirror = true;
for (const c of '\'"-\u2013\u2014_+=\u00d7*/()[]#%\u00ab\u00bb\u2039\u203a') LETTER_FORMS[c].plain = true;

/**
 * A HAND THAT DOES NOT LEAVE THE LINE: small letters whose last stroke runs into the first one of the next (join: 'l' takes one from the
 * left, 'r' hands one on). Rows like the others, laid over the alphabet by a style (`forms`): the row `script` has them.
 * @type {Record<string, LetterForm>}
 */
export const LETTER_SCRIPT = (() => {
  const OUT = 'a 1 .7 -56', FOOT = 'h .8 1 ' + OUT, BOWL = 'M .66 .5 -90 h .38 0 v .05 .5 h .38 1 v .66 .5', DOWN = 'L .66 1.4 h .32 2 v .02 1.68 a 1 .7 -46', ARCH = 'h .46 0 v .66 .42 L .66 .7 ' + FOOT;
  const loop = (/** @type {number} */ x, /** @type {number} */ w) => `M 0 .7 -46 v ${x + w} -.6 h ${x + w * 0.52} -1 v ${x} -.5`;
  /** @type {[string, number, string, ...string[]][]} */ const rows = [
    ['a', 0.56, 'lr', BOWL, 'M .66 0 L .66 .7 ' + FOOT], ['b', 0.54, 'l', loop(0.18, 0.42) + ' L .18 .6 h .5 1 v .94 .52 h .56 .04 a .24 .4 128'], ['c', 0.48, 'lr', 'M .8 .2 -110 h .5 0 v .05 .5 h .48 1 ' + OUT],
    ['d', 0.56, 'lr', BOWL, 'M .66 -1 L .66 .7 ' + FOOT], ['e', 0.5, 'lr', 'M 0 .7 -10 v .78 .28 h .44 0 v .07 .5 h .48 1 ' + OUT], ['f', 0.46, 'l', loop(0.34, 0.44) + ' L .34 1.4 h .14 2 a -.12 1.76 -100', 'M .04 .04 L .84 .04'],
    ['g', 0.56, 'lr', BOWL, 'M .66 0 ' + DOWN], ['h', 0.6, 'lr', loop(0.16, 0.36) + ' L .16 1', 'M .16 .5 -80 ' + ARCH], ['i', 0.36, 'lr', 'M 0 .7 L .3 0 L .3 .7 h .56 1 ' + OUT, '. .3 -.58'],
    ['j', 0.36, 'lr', 'M 0 .7 L .46 0 L .46 1.4 h .06 2 v -.34 1.7 a 1 .7 -42', '. .46 -.58'], ['k', 0.58, 'lr', loop(0.16, 0.36) + ' L .16 1', 'M .66 .04 L .16 .6', 'M .34 .4 42 ' + FOOT], ['l', 0.4, 'lr', loop(0.24, 0.52) + ' L .24 .7 h .5 1 ' + OUT],
    ['m', 0.88, 'lr', 'M 0 .7 L .11 0 L .11 1', 'M .11 .5 -80 h .29 0 v .44 .42 L .44 1', 'M .44 .5 -80 h .62 0 v .77 .42 L .77 .7 h .86 1 ' + OUT], ['n', 0.6, 'lr', 'M 0 .7 L .16 0 L .16 1', 'M .16 .5 -80 ' + ARCH], ['o', 0.54, 'lr', 'M .46 0 180 v .05 .5 h .44 1 v .82 .5 h .46 0 Z', 'M .6 .1 70 h .84 .4 a 1 .3 -40'],
    ['p', 0.56, 'l', 'M 0 .7 L .18 0 L .18 2', 'M .18 .5 -80 h .56 0 v .96 .5 h .56 1 a .18 .78 -140'], ['q', 0.54, 'l', BOWL, 'M .66 0 L .66 2'], ['r', 0.46, 'l', 'M 0 .7 L .2 0 L .2 1', 'M .2 .46 -80 h .72 0 a 1 .14 56'],
    ['s', 0.46, 'lr', 'M 0 .7 L .46 .02 s .52 .24 v .78 .7 h .42 1 a .06 .8 -120', 'M .46 1 0 ' + OUT], ['t', 0.42, 'lr', 'M 0 .7 L .32 .02', 'M .32 -.7 L .32 .7 h .58 1 ' + OUT, 'M .04 0 L .76 0'], ['u', 0.6, 'lr', 'M 0 .7 L .16 0 L .16 .6 h .4 1 v .66 .5 L .66 0', 'M .66 0 L .66 .7 ' + FOOT],
    ['v', 0.52, 'l', 'M 0 .7 L .17 0 L .17 .5 h .44 1 v .86 .4 a .7 .04 -130'], ['w', 0.82, 'l', 'M 0 .7 L .12 0 L .12 .6 h .3 1 v .51 .5 L .51 .06', 'M .51 .5 90 h .7 1 v .93 .4 a .82 .04 -130'], ['x', 0.62, 'lr', 'M 0 .7 -58 h .27 0 v .5 .5 h .76 1 ' + OUT, 'M .94 0 L .2 1'],
    ['y', 0.6, 'lr', 'M 0 .7 L .16 0 L .16 .6 h .4 1 v .66 .5 L .66 0', 'M .66 0 ' + DOWN], ['z', 0.6, 'lr', 'M 0 .7 -58 h .3 0 L .86 0 L .3 1 L .7 1 ' + OUT],
  ];
  /** @type {Record<string, LetterForm>} */ const out = {};
  for (const [ch, w, join, ...d] of rows) out[ch] = { zone: 'x', w, s: ch === 'm' || ch === 'w' ? 3 : 'fijlt'.includes(ch) ? 1 : 2, join, d };
  return out;
})();

/** letters that are another one with a bar through it, or that look like another */
export const LETTER_ALIKE = Object.freeze({ '\u0110': '\u00d0', '\u2212': '\u2013', '`': '\u2018', '\u00a0': ' ' });

/**
 * THE ACCENTS, by combining character. `at`: 'over' the letter, 'under' it, or 'after' it (the d, t, l of Czech and Slovak). Strokes as
 * above, in a box of its own: w its width over the cap height, h its height over the cap height; y 0 its top, 1 its foot.
 * @type {Record<string, { at: 'over' | 'under' | 'after', w: number, h: number, s?: number, mirror?: boolean, d: string[] }>}
 */
export const LETTER_MARKS = {
  '\u0300': { at: 'over', w: 0.24, h: 0.2, d: ['M 0 0 L 1 1'] },
  '\u0301': { at: 'over', w: 0.24, h: 0.2, d: ['M 1 0 L 0 1'] },
  '\u0302': { at: 'over', w: 0.44, h: 0.19, s: 1, d: ['M .5 0 L 0 1', 'M .5 0 L 1 1'] },
  '\u030c': { at: 'over', w: 0.44, h: 0.19, s: 1, d: ['M 0 0 L .5 1', 'M 1 0 L .5 1'] },
  '\u0303': { at: 'over', w: 0.48, h: 0.15, s: 0, d: ['M 0 1 -80 h .28 0 a .5 .5 30 h .72 1 v 1 0'] },
  '\u0308': { at: 'over', w: 0.44, h: 0.13, s: 1, d: ['. 0 .5', '. 1 .5'] },
  '\u0307': { at: 'over', w: 0.16, h: 0.13, s: 1, d: ['. .5 .5'] },
  '\u030a': { at: 'over', w: 0.28, h: 0.24, s: 1, d: ['t ' + RING] },
  '\u0304': { at: 'over', w: 0.42, h: 0.1, s: 0, d: ['M 0 .5 L 1 .5'] },
  '\u0306': { at: 'over', w: 0.42, h: 0.17, s: 1, d: ['t M 0 0 90 h .5 1 v 1 0'] },
  '\u030b': { at: 'over', w: 0.46, h: 0.2, s: 1, d: ['M .46 0 L 0 1', 'M 1 0 L .54 1'] },
  '\u0327': { at: 'under', w: 0.24, h: 0.24, s: 1, d: ['t M .5 0 L .5 .3 v 1 .66 h .5 1 L 0 1'] },
  '\u0328': { at: 'under', w: 0.24, h: 0.24, s: 1, d: ['t M .7 0 130 v 0 .6 h .66 1 L 1 1'] },
  '\u0326': { at: 'under', w: 0.16, h: 0.22, s: 1, d: [', .5 .5'] },
  '\u0315': { at: 'after', w: 0.16, h: 0.26, s: 1, d: [', .5 .5'] },
};

for (const c of '\u0302\u030c\u0308\u0307\u030a\u0304\u0306') LETTER_MARKS[c].mirror = true;

/**
 * @typedef {{ weight?: number, contrast?: number, angle?: number, width?: number, slant?: number, corner?: 'sharp' | 'round' | 'cut',
 *   ends?: 'flat' | 'round' | 'serif' | 'slab' | 'flared' | 'brush', square?: number, gap?: number, wobble?: number, x?: number,
 *   space?: number, seed?: number, forms?: Record<string, LetterForm> }} LetterStyle   see STYLE in paint/letters.js
 */
/**
 * STYLES AS ROWS: hand one in by name, or copy it and change a number: `style: { ...LETTER_STYLES.poster, weight: 0.24 }`. No
 * code asks for a name.
 * @type {Record<string, LetterStyle>}
 */
export const LETTER_STYLES = {
  block: { weight: 0.2, contrast: 0.1, square: 0.62 },
  carved: { weight: 0.17, contrast: 0.45, angle: 24, ends: 'serif', square: 0.56, width: 1.06 },
  flared: { weight: 0.16, contrast: 0.35, angle: 16, ends: 'flared', square: 0.56 },
  fat: { weight: 0.3, contrast: 0.2, corner: 'round', ends: 'round', square: 0.62, x: 0.76 },
  poster: { weight: 0.2, contrast: 0.2, width: 0.42, square: 0.86, x: 0.76 },
  slab: { weight: 0.22, contrast: 0.35, ends: 'slab', square: 0.66 },
  brush: { weight: 0.17, contrast: 0.55, angle: 35, ends: 'brush', slant: 14, wobble: 0.25, square: 0.58 },
  stencil: { weight: 0.26, contrast: 0.3, gap: 0.3, square: 0.66 },
  tube: { weight: 0.07, contrast: 0, corner: 'round', ends: 'round', square: 0.62 },
  script: { weight: 0.1, contrast: 0.5, angle: 38, width: 1.5, ends: 'round', slant: 18, square: 0.6, x: 0.56, space: 0.45, forms: LETTER_SCRIPT },
};
