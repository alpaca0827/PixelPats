// @ts-check
// paint/letters — BIG TEXT, LARGE LETTERS AS SHAPES: a title, a logo, a headline, a shop sign, neon lettering, a carved name. Of any material,
// lit by the scene and drawn for its size, 12 to 140 px high: the title screen or title card of a game, an engraved inscription, words of ice,
// planks or glass, a line written by hand in light. Text to READ (menus, dialogue, HUD, labels, letters that type or wave) is ui/font; never
// enlarge a small font for a title. The look is yours: a style is a row of numbers, `forms` letters you draw in strokes.
//
//   const T = createLetters('HOLLOW', { h: 58, x: 240, y: 90, align: 'center', style: 'carved' });
//   paintSurface(L, T.shape, T.form({ profile: 'vee' }), { ramp: STONE, occ: 0 }, { z: 0.47 });            // cut into a wall
//   paintSurface(L, T.shape, T.form({ profile: 'bevel', width: 2 }), { ramp: WOOD, pattern: patternOf('grain', { cell: [30, 4] }) }, { z });
//
// A letter is a few STROKES on a box of its own; the style gives them flesh, and the px are drawn for the size you ask for: stems of
// one whole width, bends whose steps only grow or shrink, counters that stay open, gaps set by eye (AV, LT, To).
//
// OPTIONS  h      px of a capital (40) · x, y  where it stands (0, 0): y = the top of the first line's capitals, x = its left end,
//                 middle or right end by `align` ('left') · '\n' starts a line, `lead` px between two (by what hangs and stands there)
//          style  a name in LETTER_STYLES (block) or a row like those, see STYLE
//          track  px more between letters (0)
//          fit    every line as wide as this, px, or { w, by }: 'space' (letters move apart), 'width' (they get wider or narrower),
//                 'size' (each line as tall as it takes: a poster)
//          bend   { arc: r } each letter turned on a circle of r px (< 0: a smile) · { arch: px } upright, the middle higher · { wave: px,
//                 period, phase } · { swell: px } the middle taller · { depth: 0.5, side: 'right', eye: 0.5 } receding: how much
//                 smaller that end is; eye: the height that stays level (0 the top, 1 the base) · or (x, y, out) => {}: px from the
//                 block's upper left to where they go. Stems stay upright and whole px wide in all but arc
//          slots  { '*': 30 }: the sign '*' in the text is 30 px left free for a thing of yours (a lamp for an I): its box is in `letters`
//          each   (i, ch, p) => {}: change p.h, p.style, p.dx, p.dy of the i-th sign (a tall first letter, letters of all sorts)
//          forms  { sign: row }: letters of your own (letter-forms.js) · seed (0)
// STYLE    weight 0.2 a stem over the height · contrast 0 … 0.95 how much thinner level bars are · angle 0 … 45 the pen's angle: thick
//          falling, thin rising strokes · width 1 of the counters · square 0.5 (an ellipse) … 0.95 (a box) the bends · slant degrees,
//          set to a step a row can keep · ends 'flat' | 'round' | 'serif' | 'slab' | 'flared' | 'brush' · corner 'sharp' | 'round' |
//          'cut' · gap: a stencil's bridges, over the stem · wobble 0 … 1 a hand's · x 0.72 the height of small letters · space 1 ·
//          forms: an alphabet of its own over the standard one (`script`: small letters that join)
//
// WHAT YOU GET (all px are the buffer's)
//   T.shape            the px as a Shape: m = the letter, 1 …: paintSurface(..., { part: 3 }) paints the third. The line round it is the work's
//                      (setStyle({ outline }), core/style.js); cut into a wall it wants none: { line: null }
//   T.form(o)          a Form: u runs ALONG the strokes, v ACROSS them (0 the middle, < 0 left of the pen's way), so boards, veins, rungs,
//                      cracks follow the letter. `profile` is what its edge does, with a normal that is true to each edge:
//                      'flat' · 'bevel' (a worked edge `width` 2 px) · 'round' (pillowed) · 'ridge' (rises to its middle: chiselled) ·
//                      'groove' (a sunk letter) · 'vee' (cut to its middle, as in stone) · 'bar' (every stroke round: tubing, rope,
//                      dough). tilt 0.75 · depth bytes · facets 16. Other forms go over it: formRidged(T.form(), ...)
//   T.lines            the pen's way: [{ pts: [x0, y0, x1, y1, ...], closed, w }], a stroke each, in writing order
//   T.pairs(o)         the same as [[x, y], ...] lists: growPlant({ stems: T.pairs(), inTurn: true }); the dark bottom of a cut ('vee'),
//                      drawn a few steps down so that carved letters stay clear right under a lamp
//   T.tubes(n)         at most n straight pieces { x0, y0, x1, y1 } along the lines: r.addLight({ kind: 'tube', ...t, ... })
//   T.edge(o)          the outline: closed lists of [x, y], holes too; smooth 1 px, 0 = every step
//   T.pen(p, out)      written by hand: where the pen is at 0 … 1 of the way · T.written(p) the Shape the hand has written by then
//   T.box, T.base      [x, y, w, h] of the px; the base line of the first line
//   T.letters[i]       { ch, i, line, slot, box, x, base } and shape (m: a stroke), form, edge, lines, pairs, tubes, with
//     .strokes         every stroke as a thing of its own (planks that overlap, bones): shape, form, edge
//     .joints          [[x, y], ...] where strokes meet: nails, rivets, bolts
//     .at(x, y)        the same letter with the upper left corner of its box there
//     .art(paint, o)   it as a sprite: paint(sprite, letter) draws it; art.x, art.y, art.pivot place it:
//                        const A = T.letters.map((l) => l.art((s, m) => paintSurface(s, m.shape, m.form(), GOLD)));
//                        A.map((art) => life.add(createPart({ layer, name, art, x: art.x, y: art.y })))      moves, turns, drops, beats
//   shapeRows(shape, { w, h, cell: 8 })   a shape as tile rows ('x' where it has px): the tilemap createFracture breaks
//   shapeSide(shape, dx, dy)              { shape, form() }: its thick side, pushed back so many px (block letters): paint it before the face
//
// LIMITS  12 px is the least that reads, 16 with serifs, 24 for 'script' (below it the loops fill). 255 letters. Latin, with every European
// accent; others: `forms`. Made once, at load: 0.4 ms a letter of 58 px, 3 ms at 140.

import { takes } from '../core/options.js';
import { createSprite } from './prop.js';
import { blankInk, inkLetter } from './letter-ink.js';
import { LETTER_ALIKE, LETTER_FORMS, LETTER_MARKS, LETTER_STYLES } from './letter-forms.js';

export { LETTER_FORMS, LETTER_MARKS, LETTER_STYLES } from './letter-forms.js';

/** @typedef {import('./letter-ink.js').Ink} Ink */
/** @typedef {import('./letter-ink.js').Inked} Inked */
/** @typedef {import('./letter-forms.js').LetterStyle} LetterStyle */
/** @typedef {import('./letter-forms.js').LetterForm} LetterForm */
/** @typedef {import('./form-shape.js').Shape} Shape */
/** @typedef {import('./form-frame.js').Form} Form */
/** @typedef {{ pts: number[], closed: boolean, w: number }} PenLine */
/**
 * @typedef {{ arc?: number, arch?: number, wave?: number, period?: number, phase?: number, swell?: number, depth?: number, side?: 'left' | 'right', eye?: number }} LetterBend
 * @typedef {{ profile?: 'flat' | 'bevel' | 'round' | 'ridge' | 'groove' | 'vee' | 'bar', width?: number, tilt?: number, depth?: number, facets?: number }} LetterProfile
 */
/**
 * What a line, a letter and a stroke have in common.
 * @typedef {{ shape: Shape, form: (o?: LetterProfile) => Form, edge: (o?: { smooth?: number }) => number[][][] }} LetterThing
 * @typedef {LetterThing & { lines: PenLine[], pairs: (o?: { step?: number }) => number[][][], tubes: (n?: number) => { x0: number, y0: number, x1: number, y1: number }[] }} LetterPen
 * @typedef {LetterPen & { ch: string, i: number, line: number, slot: boolean, box: number[], x: number, base: number, h: number, strokes: LetterThing[], joints: number[][],
 *   at: (x: number, y: number) => Letter, art: (paint: (s: import('../gfx/pixelbuf.js').PixelBuf, l: Letter) => void, o?: { pad?: number, z?: number, occ?: number }) => LetterArt }} Letter
 * @typedef {import('../gfx/pixelbuf.js').PixelBuf & { x: number, y: number, pivot: number[] }} LetterArt
 * @typedef {LetterPen & { text: string, box: number[], base: number, bases: number[], letters: Letter[], length: number,
 *   pen: (p: number, out: Float32Array | number[]) => boolean, written: (p: number) => Shape }} Letters
 */

/** @param {string | LetterStyle | undefined} s @returns {LetterStyle} */
function styleOf(s) {
  if (s === undefined) return LETTER_STYLES.block;
  if (typeof s !== 'string') return s;
  if (!LETTER_STYLES[s]) throw new Error(`createLetters: unknown style '${s}' (${Object.keys(LETTER_STYLES).join(', ')}, or a row like those)`);
  return LETTER_STYLES[s];
}

const LETTERS_OPTIONS = takes('createLetters', 'h x y align style track lead fit bend slots each forms seed', '',
  { style: 'weight contrast angle width slant corner ends square gap wobble x space seed forms', fit: 'w by', bend: 'arc arch wave period phase swell depth side:left|right eye' });

/**
 * A line or several of large letters as shapes. Every option, and what comes back: the head of this file.
 * @param {string} text
 * @param {{ h?: number, x?: number, y?: number, align?: 'left' | 'center' | 'right', style?: string | LetterStyle, track?: number, lead?: number,
 *   fit?: number | { w: number, by?: 'space' | 'width' | 'size' }, bend?: LetterBend | ((x: number, y: number, out: number[]) => void), slots?: Record<string, number>,
 *   each?: (i: number, ch: string, p: { h: number, style: string | LetterStyle, dx: number, dy: number }) => void, forms?: Record<string, LetterForm>, seed?: number }} [o]
 * @returns {Letters}
 */
export function createLetters(text, o = {}) {
  LETTERS_OPTIONS(o);
  const h0 = Math.max(5, Math.round(o.h ?? 40)), base0 = styleOf(o.style), seed = o.seed ?? 0, forms = o.forms ?? {}, slots = o.slots ?? {}, rows = String(text).split('\n');
  const fit = typeof o.fit === 'number' ? { w: o.fit, by: 'space' } : o.fit ?? null;
  if (fit && !['space', 'width', 'size'].includes(fit.by ?? 'space')) throw new Error(`createLetters: fit by '${fit.by}' (space, width, size)`);
  /** @typedef {{ ch: string, i: number, line: number, ink: Inked | null, x: number, w: number, h: number, st: LetterStyle, dx: number, dy: number, seed: number, L: Int16Array | null, R: Int16Array | null, top: number, low: number, join: string }} Sign */
  let count = 0;
  const starts = rows.map((r) => { const at = count; count += r.length + 1; return at; });

  /** a line laid out from x 0 @param {number} li @param {number} h @param {number} width @param {number} more px between all letters */
  const lay = (li, h, width, more) => {
    /** @type {Sign[]} */ const out = [];
    let x = 0, k = 0;
    /** @type {Sign | null} */ let last = null;
    let gap = 0;
    for (const ch0 of rows[li].normalize('NFC')) {
      const i = starts[li] + k, p = { h, style: /** @type {string | LetterStyle} */ (base0), dx: 0, dy: 0 };
      k += ch0.length;
      if (o.each) o.each(i, ch0, p);
      let st = styleOf(p.style);
      if (width !== 1) st = { ...st, width: (st.width ?? 1) * width };
      const ch = LETTER_ALIKE[/** @type {keyof typeof LETTER_ALIKE} */ (ch0)] ?? ch0, H = Math.max(5, Math.round(p.h)), air = airOf(H, st);
      if (ch === ' ') { gap += Math.round(H * 0.26 * Math.sqrt(st.width ?? 1) + air * 0.5) + (o.track ?? 0) + more; continue; }
      const slot = slots[ch0] !== undefined;
      /** @type {Sign} */ const s = { ch: ch0, i, line: li, ink: null, x: 0, w: slot ? Math.round(slots[ch0]) : 0, h: H, st, dx: Math.round(p.dx), dy: Math.round(p.dy), seed: (seed + i * 7) | 0, L: null, R: null, top: 0, low: H, join: (forms[ch] ?? st.forms?.[ch])?.join ?? '' };
      if (!slot) { s.ink = inkOf(ch, H, st, forms, st.wobble ? s.seed : 0, null, false); s.w = s.ink.w; profiles(s); }
      if (last) x += (gap ? gap + Math.max(1, Math.round((airOf(last.h, last.st) + air) / 2)) : apart(last, s) + (o.track ?? 0) + more);
      s.x = x; x += s.w; gap = 0; last = s;
      out.push(s);
    }
    const n = out.length;
    // the px, not the boxes, are what is as wide as asked
    const left = n ? edgeOf(out[0], -1) : 0, right = n ? edgeOf(out[n - 1], 1) : 0;
    for (const s of out) s.x -= left;
    return { signs: out, w: Math.max(0, right - left) };
  };

  // ---- the lines
  const hs = rows.map(() => h0), laid = rows.map((_, li) => {
    let a = lay(li, h0, 1, 0);
    if (!fit || a.signs.length < 1) return a;
    const by = fit.by ?? 'space';
    if (by === 'size' || (by === 'space' && a.w > fit.w)) {
      let lo = 6, hi = Math.max(8, Math.ceil((h0 * fit.w) / Math.max(1, a.w) * 1.3) + 4);
      if (by === 'space') hi = h0;
      while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (lay(li, mid, 1, 0).w <= fit.w) lo = mid; else hi = mid; }
      hs[li] = lo; a = lay(li, lo, 1, 0);
    } else if (by === 'width') {
      let lo = 0.2, hi = 4;
      for (let q = 0; q < 12; q++) { const mid = (lo + hi) / 2; if (lay(li, h0, mid, 0).w <= fit.w) lo = mid; else hi = mid; }
      a = lay(li, h0, lo, 0);
    }
    // what is left over goes between the letters, the same everywhere but for a px, from the middle outward
    const n = a.signs.length - 1, over = Math.round(fit.w - a.w);
    if (n > 0 && over > 0) for (let q = 1; q <= n; q++) a.signs[q].x += share(q, n, over);
    a.w += n > 0 ? over : 0;
    return a;
  });
  const block = fit ? fit.w : Math.max(1, ...laid.map((l) => l.w)), align = o.align ?? 'left';
  if (!['left', 'center', 'right'].includes(align)) throw new Error(`createLetters: align '${align}' (left, center, right)`);
  const X = Math.round(o.x ?? 0) - (align === 'center' ? Math.round(block / 2) : align === 'right' ? block : 0), Y = Math.round(o.y ?? 0);
  /** @type {number[]} */ const tops = [];
  laid.forEach((l, li) => {
    if (!li) { tops.push(Y); return; }
    const was = laid[li - 1], below = Math.max(0, ...was.signs.map((s) => s.low - s.h + s.dy)), above = Math.max(0, ...l.signs.map((s) => s.h - hs[li] - Math.min(0, s.top) - s.dy)), H = Math.max(hs[li - 1], hs[li]);
    tops.push(tops[li - 1] + hs[li - 1] + Math.round(o.lead ?? Math.max(H * 0.28, below + above + Math.max(1, H * 0.07))));
  });
  const bottom = tops.length ? tops[tops.length - 1] + hs[hs.length - 1] : Y + h0;

  // ---- the letters, bent if asked
  const bend = bendOf(o.bend, X, Y, block, bottom - Y, h0);
  /** @type {Letter[]} */ const letters = [];
  laid.forEach((l, li) => {
    const off = X + (align === 'center' ? Math.round((block - l.w) / 2) : align === 'right' ? block - l.w : 0);
    for (const s of l.signs) {
      const x = off + s.x + s.dx, top = tops[li] + hs[li] - s.h + s.dy;
      const put = bend ? bend(x + s.w / 2, tops[li] + hs[li]) : null;
      let ink = s.ink, sx = x, sy = top;
      if (put && put.dy !== undefined) sy += put.dy;
      else if (put && ink) {
        const map = /** @type {(x: number, y: number, out: number[]) => void} */ (put.map);
        ink = inkOf(LETTER_ALIKE[/** @type {keyof typeof LETTER_ALIKE} */ (s.ch)] ?? s.ch, s.h, s.st, forms, s.st.wobble ? s.seed : 0, (px, py, out) => { map(px + x, py + top, out); out[0] -= x; out[1] -= top; }, !!put.bent);
      }
      letters.push(letterOf(ink, sx, sy, s, li, sy + s.h));
    }
  });

  return lineOf(String(text), letters, tops.map((t, li) => t + hs[li]));
}

/** the gap between two stems of a style: a share of the room inside its H @param {number} H @param {LetterStyle} st */
function airOf(H, st) {
  const w = st.weight ?? 0.2, inside = Math.max(1, (0.84 - 0.32) * H * (st.width ?? 1) * (1 - 0.7 * Math.max(0, w - 0.16)));
  return Math.max(H < 24 ? 1 : 2, inside * 0.36 * (st.space ?? 1));
}

/** how far in the px of a sign begin and end in each row, from its box @param {Sign0} s */
function profiles(s) {
  const I = /** @type {Inked} */ (s.ink).ink, W = s.w, y0 = I.y, n = I.h, L = new Int16Array(n).fill(9999), R = new Int16Array(n).fill(9999);
  let top = 9999, low = -9999;
  for (let j = 0; j < n; j++) for (let i = 0; i < I.w; i++) if (I.m[j * I.w + i]) {
    const x = I.x + i;
    if (x < L[j]) L[j] = x;
    if (W - x - 1 < R[j]) R[j] = W - x - 1;
    if (y0 + j < top) top = y0 + j;
    if (y0 + j + 1 > low) low = y0 + j + 1;
  }
  s.L = L; s.R = R; s.top = top; s.low = low;
}
/** @typedef {{ ink: Inked | null, w: number, h: number, st: LetterStyle, L: Int16Array | null, R: Int16Array | null, top: number, low: number, x: number, dy: number, join: string }} Sign0 */
/** the outermost px of a sign, on the line @param {Sign0} s @param {number} side */
function edgeOf(s, side) {
  const P = side < 0 ? s.L : s.R;
  if (!P) return side < 0 ? s.x : s.x + s.w;
  let m = 9999;
  for (let i = 0; i < P.length; i++) if (P[i] < m) m = P[i];
  return side < 0 ? s.x + m : s.x + s.w - m;
}

/**
 * The gap between two letters, by eye: the white between two stems is the measure, and what a letter leaves open at that side (the
 * slope of an A, the space under a T, a bend) counts toward it, up to a fifth of its height; px never come nearer than a counter's
 * least width. @param {Sign0} a @param {Sign0} b
 */
function apart(a, b) {
  const H = Math.min(a.h, b.h), want = (airOf(a.h, a.st) + airOf(b.h, b.st)) / 2;
  if (!a.R || !b.L || !a.ink || !b.ink) return Math.round(want);
  // a hand: the last stroke of one letter ends where the next one's begins
  if (a.join.includes('r') && b.join.includes('l') && a.h === b.h) return -Math.max(1, a.ink.metrics.th);
  const deep = H * 0.2, near = Math.max(H < 24 ? 1 : 2, Math.round(want * 0.55));
  // rows counted from the base line up
  const ya = a.ink.ink.y - a.h + a.dy, yb = b.ink.ink.y - b.h + b.dy, y0 = Math.max(a.top - a.h + a.dy, b.top - b.h + b.dy, -Math.max(a.h, b.h)), y1 = Math.min(a.low - a.h + a.dy, b.low - b.h + b.dy, 0);
  let sum = 0, n = 0, tight = 9999;
  for (let y = y0; y < y1; y++) {
    const ra = a.R[y - ya] ?? 9999, lb = b.L[y - yb] ?? 9999;
    sum += Math.min(deep, Math.max(0, ra)) + Math.min(deep, Math.max(0, lb)); n++;
  }
  const from = Math.min(a.top - a.h + a.dy, b.top - b.h + b.dy), to = Math.max(a.low - a.h + a.dy, b.low - b.h + b.dy);
  for (let y = from; y < to; y++) {
    const ra = a.R[y - ya] ?? 9999;
    if (ra > 9000) continue;
    for (let q = -near; q <= near; q++) { const lb = b.L[y + q - yb] ?? 9999; if (lb < 9000) { const d = ra + lb + Math.floor(Math.abs(q) * 0.7); if (d < tight) tight = d; } }
  }
  if (!n) return Math.round(want);
  return Math.max(near - (tight > 9000 ? 0 : tight), Math.round(want - (sum / n) * 0.8));
}

/** px of `over` that lie before the q-th of n gaps, spread evenly and the same from both ends @param {number} q @param {number} n @param {number} over */
const share = (q, n, over) => (q * 2 <= n ? Math.floor((q * over) / n + 0.5 - 1e-9) : over - Math.floor(((n - q) * over) / n + 0.5 - 1e-9));

/** a style as a key: its numbers, and which alphabet it brings @param {LetterStyle} st */
function rowKey(st) {
  const { forms, ...rest } = st;
  if (forms && !ALPHABETS.has(forms)) ALPHABETS.set(forms, ALPHABETS.size + 1);
  return JSON.stringify(rest) + (forms ? ALPHABETS.get(forms) : '');
}
/** @type {Map<object, number>} */
const ALPHABETS = new Map();
/** @type {Map<string, Inked>} */
const KEPT = new Map();
/** @param {string} ch @param {number} h @param {LetterStyle} st @param {Record<string, LetterForm>} forms @param {number} seed @param {((x: number, y: number, out: number[]) => void) | null} warp @param {boolean} bent @returns {Inked} */
function inkOf(ch, h, st, forms, seed, warp, bent) {
  const own = forms[ch] ?? st.forms?.[ch], key = warp || forms[ch] ? '' : `${ch}|${h}|${seed}|${rowKey(st)}`, had = key ? KEPT.get(key) : undefined;
  if (had) return had;
  let I;
  const form = own ?? LETTER_FORMS[ch];
  if (form) I = inkLetter(form, h, st, { warp, bent, seed });
  else {
    const parts = ch.normalize('NFD'), marks = [...parts.slice(1)];
    let b = parts[0];
    if (marks.length && (b === 'i' || b === 'j') && LETTER_MARKS[marks[0]]?.at === 'over') b = b === 'i' ? '\u0131' : '\u0237';
    const row = forms[b] ?? st.forms?.[b] ?? LETTER_FORMS[b];
    if (!row || !marks.length || marks.some((m) => !LETTER_MARKS[m])) throw new Error(`createLetters: no letter for '${ch}'. Give it a row: createLetters(text, { forms: { '${ch}': { w: 0.8, d: ['M 0 0 L 0 1', ...] } } }), or its place to a thing of yours: { slots: { '${ch}': 30 } }`);
    I = marked(row, b, marks, h, st, seed, warp, bent);
  }
  if (key) { if (KEPT.size > 600) KEPT.clear(); KEPT.set(key, I); }
  return I;
}

/** a letter with its accents @param {LetterForm} row @param {string} b @param {string[]} marks @param {number} h @param {LetterStyle} st @param {number} seed @param {any} warp @param {boolean} bent */
function marked(row, b, marks, h, st, seed, warp, bent) {
  const I = inkLetter(row, h, st, { warp, bent, seed }), M = I.metrics, H = M.H, plain = warp ? inkLetter(row, h, st, { seed }) : I;
  // the letter's own top and foot, without the bend
  let top = 9999, low = -9999;
  for (let j = 0; j < plain.ink.h; j++) for (let i = 0; i < plain.ink.w; i++) if (plain.ink.m[j * plain.ink.w + i]) { top = Math.min(top, plain.ink.y + j); low = Math.max(low, plain.ink.y + j + 1); }
  const own = I.own.slice(), lines = I.lines.slice(), light = { ...st, gap: 0, ends: st.ends === 'round' ? 'round' : st.ends === 'brush' ? 'brush' : 'flat' };
  let over = 0, all = I.ink, w = I.w;
  for (const m0 of marks) {
    let m = m0;
    // Czech and Slovak: the hook on d, t, l, L is an apostrophe beside it; Latvian and Romanian: a comma under k, l, n, r, s, t
    if (m === '\u030c' && 'dtlL'.includes(b)) m = '\u0315';
    if (m === '\u0327' && 'gGkKlLnNrR'.includes(b)) m = '\u0326';
    const R = LETTER_MARKS[m], dot = /[.,]/.test(R.d[0][0]), full = Math.max(1, Math.round(M.sw * 0.82)), gap = Math.max(1, Math.round(H * 0.07));
    const mh = Math.max(R.at === 'over' ? Math.min(3, full + 1) : 3, Math.round(R.h * H + full * 0.2)), stems = R.s ?? 1;
    // a mark is low: in a heavy style its strokes are thinner than the letter's, or they would run together
    const sw = dot ? full : Math.max(1, Math.min(full, Math.round(mh * (R.d.length > 1 || R.d[0].includes('Z') ? 0.36 : 0.5)))), thin = { ...light, weight: sw / H };
    let mw = Math.max(R.w <= 0.16 ? sw : sw * (stems + 0.4) + Math.max(1, H * 0.05), Math.round(R.w * H * Math.min(1.15, 0.45 + 0.55 * (st.width ?? 1))));
    mw = Math.round(mw); if ((mw ^ I.w) & 1) mw++;
    const x = R.at === 'after' ? I.w + Math.max(1, Math.round(H * 0.03)) : m === '\u0328' ? Math.round(I.w * 0.62) : Math.round((I.w - mw) / 2);
    const y = R.at === 'over' ? top - gap - mh - over : R.at === 'under' ? (m === '\u0327' || m === '\u0328' ? low - Math.max(1, Math.round(sw * 0.3)) : low + gap) : 0;
    if (R.at === 'over') over += mh + gap;
    // it leans with the letter: as far to the side as the slant has come at its height
    const at = Math.round(x);
    const K = inkLetter({ w: mw / H, s: stems, d: R.d, mirror: R.mirror }, h, { ...thin, contrast: Math.min(0.4, st.contrast ?? 0.1) }, { box: [mw, 0, mh], seed, bent, warp, shift: [at - Math.round(M.tan * y), y] });
    // its strokes are written after the ones before them
    let u0 = 0; for (const q of own) u0 = Math.max(u0, q.u0 + q.len);
    for (let q = 0; q < K.ink.U.length; q++) K.ink.U[q] += u0;
    all = join(all, K.ink, own.length);
    for (const q of K.own) { q.u0 += u0; q.s0 += u0; q.stroke += lines.length; own.push(q); }
    lines.push(...K.lines);
    if (R.at === 'after') w = Math.max(w, at + mw);
  }
  return { ...I, w, ink: all, own, lines };
}

/** two inks in one box @param {Ink} a @param {Ink} b @param {number} ids added to the stroke numbers of b @returns {Ink} */
function join(a, b, ids) {
  const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), x1 = Math.max(a.x + a.w, b.x + b.w), y1 = Math.max(a.y + a.h, b.y + b.h), w = x1 - x0, h = y1 - y0, t = blankInk(x0, y0, w, h);
  for (const [s, add] of /** @type {[Ink, number][]} */ ([[a, 0], [b, ids]])) for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) {
    const q = j * s.w + i, X = s.x - x0 + i, Y = s.y - y0 + j, p = Y * w + X, r = q + j;
    if (!Number.isNaN(s.VE[r])) t.VE[p + Y] = s.VE[r];
    if (!Number.isNaN(s.VE[r + 1])) t.VE[p + Y + 1] = s.VE[r + 1];
    if (!Number.isNaN(s.HE[q])) t.HE[p] = s.HE[q];
    if (!Number.isNaN(s.HE[q + s.w])) t.HE[p + w] = s.HE[q + s.w];
    if (!s.m[q]) continue;
    t.m[p] = s.m[q] + add; t.U[p] = s.U[q]; t.V[p] = s.V[q]; t.A[p] = s.A[q]; t.R[p] = s.R[q];
  }
  return t;
}

/**
 * Where the letters of a line go: for a letter whose middle stands at (cx, base): { dy } whole px, or { map, bent } for its points.
 * @param {LetterBend | ((x: number, y: number, out: number[]) => void) | undefined} b @param {number} X @param {number} Y @param {number} W @param {number} H @param {number} h
 * @returns {((cx: number, base: number) => { dy?: number, map?: (x: number, y: number, out: number[]) => void, bent?: boolean }) | null}
 */
function bendOf(b, X, Y, W, H, h) {
  if (!b) return null;
  const mid = X + W / 2, q = (/** @type {number} */ x) => (x - mid) / Math.max(1, W / 2);
  if (typeof b === 'function') return () => ({ bent: true, map: (x, y, out) => { b(x - X, y - Y, out); out[0] += X; out[1] += Y; } });
  if (b.arc) {
    const r = b.arc, foot = Y + h;
    return (cx, base) => {
      const a = (cx - mid) / r, s = Math.sin(a), c = Math.cos(a), rr = r - (base - foot), ax = mid + rr * s, ay = foot + r - rr * c;
      return { map: (x, y, out) => { const dx = x - cx, dy = y - base; out[0] = ax + dx * c - dy * s; out[1] = ay + dx * s + dy * c; } };
    };
  }
  if (b.arch) return (cx) => ({ dy: -Math.round(/** @type {number} */ (b.arch) * (1 - q(cx) ** 2)) });
  if (b.wave) return (cx) => ({ dy: Math.round(/** @type {number} */ (b.wave) * Math.sin(((cx - X) / (b.period ?? W * 0.7)) * Math.PI * 2 + (b.phase ?? 0))) });
  if (b.swell) return () => ({ bent: true, map: (x, y, out) => { const k = 1 + (/** @type {number} */ (b.swell) / H) * (1 - q(x) ** 2); out[0] = x; out[1] = Y + H - (Y + H - y) * k; } });
  if (b.depth) {
    const left = b.side === 'left', k = 1 / Math.max(0.05, 1 - Math.min(0.95, b.depth)) - 1, eye = Y + H * (b.eye ?? 0.5), x0 = left ? X + W : X;
    return () => ({ map: (x, y, out) => { const s = 1 / (1 + (k * Math.abs(x - x0)) / W); out[0] = x0 + (x - x0) * s; out[1] = eye + (y - eye) * s; } });
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// What is handed out
// ---------------------------------------------------------------------------------------------

/** the nearest edge of every px: how far, and which way it faces @param {Ink & { f?: any }} I */
function edges(I) {
  if (I.f) return I.f;
  const { w, h, m, VE, HE } = I, n = w * h, EX = new Float32Array(n), EY = new Float32Array(n), NX = new Float32Array(n), NY = new Float32Array(n), UP = new Uint8Array(n), D = new Float32Array(n).fill(1e9);
  const has = (/** @type {number} */ i, /** @type {number} */ j) => i >= 0 && j >= 0 && i < w && j < h && m[j * w + i] !== 0;
  const off = (/** @type {number} */ q, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ up) => { const i = q % w, j = (q / w) | 0, dx = Math.abs(i + 0.5 - x), dy = Math.abs(j + 0.5 - y); return up ? Math.hypot(dx, Math.max(0, dy - 0.5)) : Math.hypot(Math.max(0, dx - 0.5), dy); };
  const seedOf = (/** @type {number} */ q, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ up, /** @type {number} */ a, /** @type {number} */ ox, /** @type {number} */ oy) => {
    if (Number.isNaN(a)) a = up ? Math.PI / 2 : 0;
    let nx = -Math.sin(a), ny = Math.cos(a);
    if (nx * ox + ny * oy < 0) { nx = -nx; ny = -ny; }
    const d = 0.5 - 0.02 * Math.abs(nx * ox + ny * oy);              // of two sides of one px the one its edge really faces
    if (d < D[q]) { D[q] = d; EX[q] = x; EY[q] = y; UP[q] = up; NX[q] = nx; NY[q] = ny; }
  };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const q = j * w + i;
    if (!m[q]) continue;
    if (!has(i - 1, j)) seedOf(q, i, j + 0.5, 1, VE[q + j], -1, 0);
    if (!has(i + 1, j)) seedOf(q, i + 1, j + 0.5, 1, VE[q + j + 1], 1, 0);
    if (!has(i, j - 1)) seedOf(q, i + 0.5, j, 0, HE[q], 0, -1);
    if (!has(i, j + 1)) seedOf(q, i + 0.5, j + 1, 0, HE[q + w], 0, 1);
  }
  const take = (/** @type {number} */ q, /** @type {number} */ i, /** @type {number} */ j) => {
    if (i < 0 || j < 0 || i >= w || j >= h) return;
    const p = j * w + i;
    if (D[p] > 1e8) return;
    const d = off(q, EX[p], EY[p], UP[p]);
    if (d < D[q] - 1e-4) { D[q] = d; EX[q] = EX[p]; EY[q] = EY[p]; UP[q] = UP[p]; NX[q] = NX[p]; NY[q] = NY[p]; }
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const q = j * w + i; if (m[q]) { take(q, i - 1, j); take(q, i, j - 1); take(q, i - 1, j - 1); take(q, i + 1, j - 1); } }
    for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) { const q = j * w + i; if (m[q]) { take(q, i + 1, j); take(q, i, j + 1); take(q, i + 1, j + 1); take(q, i - 1, j + 1); } }
  }
  // the px in the very middle of an odd stem belongs to neither side
  const MID = new Uint8Array(n);
  let max = 0;
  for (let q = 0; q < n; q++) {
    if (!m[q]) continue;
    if (D[q] > max) max = D[q];
    const i = (q % w) - Math.round(NX[q]), j = ((q / w) | 0) - Math.round(NY[q]);
    if (!has(i, j)) continue;
    const p = j * w + i;
    if (NX[p] * NX[q] + NY[p] * NY[q] < -0.3 && D[p] < D[q] - 0.4) MID[q] = 1;
  }
  return (I.f = { D, NX, NY, MID, max });
}

const PROFILES = ['flat', 'bevel', 'round', 'ridge', 'groove', 'vee', 'bar'];
/**
 * u, v of an ink, and the normals of a profile, for px (i, j) of it.
 * @param {LetterProfile} o @returns {(I: Ink, q: number, F: typeof import('./form-frame.js').FRAME, u0: number) => void}
 */
function filler(o) {
  const prof = o.profile ?? 'flat', width = Math.max(1, o.width ?? 2), tilt = o.tilt ?? 0.75, facets = o.facets ?? 16, step = (Math.PI * 2) / facets;
  if (!PROFILES.includes(prof)) throw new Error(`letters: unknown profile '${prof}' (${PROFILES.join(', ')})`);
  const depth = o.depth ?? (prof === 'vee' || prof === 'ridge' || prof === 'bar' ? 3 : 2), deep = prof === 'vee' || prof === 'ridge', way = prof === 'vee' || prof === 'groove' ? -1 : 1;
  return (I, q, F, u0) => {
    const a = I.A[q], ca = Math.cos(a), sa = Math.sin(a);
    F.u = u0 + I.U[q]; F.v = I.V[q]; F.du = 1; F.dv = 1; F.nx = 0; F.ny = 0; F.dz = 0; F.k = 1; F.ux = ca; F.uy = sa; F.vx = -sa; F.vy = ca;
    if (prof === 'flat') return;
    if (prof === 'bar') {
      const r = I.R[q], e = Math.min(1, Math.abs(I.V[q]) / r), nb = Math.max(1, Math.min(4, Math.round(r))), k = ((Math.ceil(e * nb - 1e-6) - 0.5) / nb) * tilt * 1.13, s = I.V[q] < 0 ? -1 : 1;
      if (e > 0.02) { F.nx = -sa * s * k; F.ny = ca * s * k; }
      F.dz = -Math.round(Math.sqrt(Math.max(0, 1 - e * e)) * depth);
      F.v = s * Math.asin(e) * r; F.dv = Math.min(8, 1 / Math.sqrt(Math.max(1e-3, 1 - e * e)));
      return;
    }
    const f = edges(I), d = f.D[q] + 0.5;                              // 1 at the edge
    const t = deep ? Math.min(1, (d - 1) / Math.max(1, f.max - 0.5)) : Math.min(1, (d - 1) / width);
    F.dz = way < 0 ? Math.round((deep ? t : t) * depth) : -Math.round(t * depth);
    if (deep ? f.MID[q] : d > width + 0.45 || (f.MID[q] && d > 1)) return;
    const b = Math.round(Math.atan2(f.NY[q], f.NX[q]) / step) * step, k = tilt * way * (prof === 'round' && d > width / 2 + 0.45 ? 0.5 : 1);
    F.nx = Math.cos(b) * k; F.ny = Math.sin(b) * k;
  };
}

/** @param {Ink} I @param {number} x @param {number} y @returns {Shape} */
const inkShape = (I, x, y) => ({ x: I.x + x, y: I.y + y, w: I.w, h: I.h, m: I.m, f: null });

const EDGE_OPTIONS = takes('letters.edge', 'smooth');
const PROFILE_OPTIONS = takes('letters.form', 'profile width tilt depth facets');

/** the calls of one ink at (x, y) @param {Ink} I @param {number} x @param {number} y @returns {LetterThing} */
function thingOf(I, x, y) {
  const shape = inkShape(I, x, y);
  return {
    shape,
    form(o = {}) {
      PROFILE_OPTIONS(o);
      const fill = filler(o);
      return { kind: 'letter', at(px, py, F) { const i = px - shape.x, j = py - shape.y; if (i < 0 || j < 0 || i >= I.w || j >= I.h || !I.m[j * I.w + i]) return false; fill(I, j * I.w + i, F, 0); return true; } };
    },
    edge: (o = {}) => { EDGE_OPTIONS(o); return outline(shape, o.smooth ?? 1); },
  };
}

const PAIRS_OPTIONS = takes('letters.pairs', 'step');

/** @param {PenLine[]} lines @returns {Pick<LetterPen, 'lines' | 'pairs' | 'tubes'>} */
const penOf = (lines) => ({ lines, pairs: (o = {}) => { PAIRS_OPTIONS(o); return lines.map((l) => pairsOf(l, o.step ?? 3)); }, tubes: (n = 12) => tubesOf(lines, n) });

/** @param {PenLine} l @param {number} step */
function pairsOf(l, step) {
  const P = l.pts, n = P.length >> 1, out = [[P[0], P[1]]];
  let gone = 0;
  for (let i = 1; i < n; i++) { gone += Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]); if (gone >= step || i === n - 1) { out.push([P[i * 2], P[i * 2 + 1]]); gone = 0; } }
  return out;
}

/** straight pieces along the lines, as few as asked: the ones that leave the line least @param {PenLine[]} lines @param {number} max */
function tubesOf(lines, max) {
  const all = lines.filter((l) => l.pts.length > 2);
  for (let tol = 0.6; ; tol *= 1.35) {
    /** @type {{ x0: number, y0: number, x1: number, y1: number }[]} */ const out = [];
    for (const l of all) { const q = thin(l.pts, tol); for (let i = 2; i < q.length; i += 2) out.push({ x0: q[i - 2], y0: q[i - 1], x1: q[i], y1: q[i + 1] }); }
    if (out.length <= max || tol > 400) return out.length <= max ? out : out.sort((a, b) => Math.hypot(b.x1 - b.x0, b.y1 - b.y0) - Math.hypot(a.x1 - a.x0, a.y1 - a.y0)).slice(0, max);
  }
}

/** a line of points with those left out that lie within `tol` px of it @param {number[]} P @param {number} tol @returns {number[]} */
function thin(P, tol) {
  const n = P.length >> 1, keep = new Uint8Array(n), stack = [[0, n - 1]];
  keep[0] = keep[n - 1] = 1;
  while (stack.length) {
    const [a, b] = /** @type {number[]} */ (stack.pop());
    let far = tol, at = -1;
    const ax = P[a * 2], ay = P[a * 2 + 1], dx = P[b * 2] - ax, dy = P[b * 2 + 1] - ay, l = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const t = l > 1e-9 ? Math.max(0, Math.min(1, ((P[i * 2] - ax) * dx + (P[i * 2 + 1] - ay) * dy) / l)) : 0, d = Math.hypot(P[i * 2] - ax - dx * t, P[i * 2 + 1] - ay - dy * t);
      if (d > far) { far = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  /** @type {number[]} */ const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(P[i * 2], P[i * 2 + 1]);
  return out;
}

/** the closed lines round the px of a shape, holes too @param {Shape} s @param {number} smooth @returns {number[][][]} */
function outline(s, smooth) {
  const { w, h, m } = s, has = (/** @type {number} */ i, /** @type {number} */ j) => i >= 0 && j >= 0 && i < w && j < h && m[j * w + i] !== 0, W = w + 1;
  // one way to go from each corner of the grid: px on the right hand; bit 1 right, 2 down, 4 left, 8 up
  const go = new Uint8Array(W * (h + 1));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (has(i, j)) {
    if (!has(i, j - 1)) go[j * W + i] |= 1;
    if (!has(i + 1, j)) go[j * W + i + 1] |= 2;
    if (!has(i, j + 1)) go[(j + 1) * W + i + 1] |= 4;
    if (!has(i - 1, j)) go[(j + 1) * W + i] |= 8;
  }
  /** @type {number[][][]} */ const out = [];
  const DX = [1, 0, -1, 0], DY = [0, 1, 0, -1];
  for (let q0 = 0; q0 < go.length; q0++) while (go[q0]) {
    let q = q0, d = go[q] & 1 ? 0 : go[q] & 2 ? 1 : go[q] & 4 ? 2 : 3;
    /** @type {number[]} */ const P = [];
    do {
      go[q] &= ~(1 << d);
      P.push(q % W, (q / W) | 0);
      q += DX[d] + DY[d] * W;
      const right = (d + 1) & 3, left = (d + 3) & 3;
      d = go[q] & (1 << right) ? right : go[q] & (1 << d) ? d : left;
    } while (q !== q0 || (go[q] & (1 << d)) !== 0);
    P.push(P[0], P[1]);
    // corners only; then, smooth, the line through the middle of its steps
    let C = thin(P, 0.01);
    if (smooth > 0) { const M = [P[0], P[1]]; for (let i = 2; i < P.length; i += 2) M.push((P[i - 2] + P[i]) / 2, (P[i - 1] + P[i + 1]) / 2); M.push(P[0], P[1]); C = thin(M, smooth * 0.75); }
    /** @type {number[][]} */ const L = [];
    for (let i = 0; i + 2 < C.length; i += 2) L.push([C[i] + s.x, C[i + 1] + s.y]);
    out.push(L);
  }
  return out;
}

const ART_OPTIONS = takes('letters.art', 'pad z occ');

/** @param {Inked | null} ink @param {number} x where its box stands @param {number} y the cap line of its box @param {any} s @param {number} line @param {number} base @returns {Letter} */
function letterOf(ink, x, y, s, line, base) {
  const empty = blankInk(0, 0, 1, 1), I = ink ? ink.ink : empty, thing = thingOf(I, x, y);
  /** @type {any} */ (thing.shape).thing = true;                              // a letter follows the work's one rule for outlines (paintSurface `line`)
  // the box of its px; a slot's is what was left free
  let x0 = 0, y0 = 0, x1 = s.w, y1 = s.h;
  if (ink) { x0 = 9999; y0 = 9999; x1 = -9999; y1 = -9999; for (let j = 0; j < I.h; j++) for (let i = 0; i < I.w; i++) if (I.m[j * I.w + i]) { if (i < x0) x0 = i; if (i >= x1) x1 = i + 1; if (j < y0) y0 = j; if (j >= y1) y1 = j + 1; } x0 += I.x; x1 += I.x; y0 += I.y; y1 += I.y; }
  const lines = ink ? ink.lines.map((l) => ({ pts: l.pts.map((v, i) => v + (i & 1 ? y : x)), closed: l.closed, w: l.w })) : [], box = [x + x0, y + y0, x1 - x0, y1 - y0];
  /** @type {Letter} */ const L = {
    ch: s.ch, i: s.i, line, slot: !ink, box, x, base, h: s.h, ...thing, ...penOf(lines),
    get strokes() { return ink ? ink.own.map((q) => thingOf(q, x, y)) : []; },
    joints: ink ? ink.joints.map((p) => [Math.round(p[0] + x), Math.round(p[1] + y)]) : [],
    at: (ax, ay) => letterOf(ink, x + Math.round(ax) - box[0], y + Math.round(ay) - box[1], s, line, base + Math.round(ay) - box[1]),
    art(paint, q = {}) {
      ART_OPTIONS(q);
      const pad = q.pad ?? 2, a = /** @type {LetterArt} */ (createSprite(box[2] + 2 * pad, box[3] + 2 * pad, { z: q.z, occ: q.occ }));
      paint(a, L.at(pad, pad));
      a.pivot = [(box[2] >> 1) + pad, (box[3] >> 1) + pad]; a.x = box[0] - pad + a.pivot[0]; a.y = box[1] - pad + a.pivot[1];
      return a;
    },
  };
  Object.defineProperty(L, 'ink', { value: ink, enumerable: false });
  return L;
}

/** @param {string} text @param {Letter[]} letters @param {number[]} bases @returns {Letters} */
function lineOf(text, letters, bases) {
  const inked = letters.filter((l) => !l.slot);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of letters) { x0 = Math.min(x0, l.box[0]); y0 = Math.min(y0, l.box[1]); x1 = Math.max(x1, l.box[0] + l.box[2]); y1 = Math.max(y1, l.box[1] + l.box[3]); }
  if (!(x1 > x0)) { x0 = y0 = 0; x1 = y1 = 1; }
  const w = x1 - x0, h = y1 - y0, m = new Uint8Array(w * h);
  if (letters.length > 255) throw new Error('createLetters: 255 letters at most in one call');
  letters.forEach((l, li) => {
    if (l.slot) return;
    const s = l.shape;
    for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) if (s.m[j * s.w + i]) { const X = s.x + i - x0, Y = s.y + j - y0; m[Y * w + X] = li + 1; }
  });
  const shape = { x: x0, y: y0, w, h, m, f: null }, lines = inked.flatMap((l) => l.lines);
  // u goes on from letter to letter; the pen's px too
  const U0 = [0]; for (const l of letters) { const I = /** @type {any} */ (l).ink; U0.push(U0[U0.length - 1] + (I ? I.own.reduce((/** @type {number} */ s, /** @type {any} */ q) => s + q.len, 0) : 0)); }
  const lens = lines.map((l) => { let s = l.w * 0.5; for (let i = 2; i < l.pts.length; i += 2) s += Math.hypot(l.pts[i] - l.pts[i - 2], l.pts[i + 1] - l.pts[i - 1]); return s; }), length = lens.reduce((a, b) => a + b, 0);
  /** @type {Float32Array | null} */ let order = null;
  /** px of writing until each px is reached */
  const orders = () => {
    if (order) return order;
    order = new Float32Array(w * h).fill(Infinity);
    let li = 0, before = 0;
    letters.forEach((l) => {
      const I = /** @type {any} */ (l).ink;
      if (!I) return;
      const from = I.lines.map((/** @type {any} */ _, /** @type {number} */ k) => { const at = before; before += lens[li + k]; return at; }), s = l.shape;
      for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) {
        const q = j * s.w + i, id = s.m[q];
        if (!id) continue;
        const p = I.own[id - 1], t = Math.max(0, Math.min(1, (I.ink.U[q] - p.s0) / Math.max(1, p.slen)));
        const at = (s.y + j - y0) * w + s.x + i - x0, v = from[p.stroke] + t * lens[li + p.stroke];
        if (v < /** @type {Float32Array} */ (order)[at]) /** @type {Float32Array} */ (order)[at] = v;
      }
      li += I.lines.length;
    });
    return order;
  };
  /** @type {any} */ (shape).thing = true;
  return {
    text, shape, box: [x0, y0, w, h], base: bases[0] ?? 0, bases, letters, length, ...penOf(lines),
    form(o = {}) {
      PROFILE_OPTIONS(o);
      const fill = filler(o);
      return { kind: 'letter', at(px, py, F) {
        const i = px - x0, j = py - y0;
        if (i < 0 || j < 0 || i >= w || j >= h) return false;
        const k = m[j * w + i];
        if (!k) return false;
        const l = letters[k - 1], s = l.shape;
        fill(/** @type {any} */ (l).ink.ink, (py - s.y) * s.w + px - s.x, F, U0[k - 1]);
        return true;
      } };
    },
    edge: (o = {}) => { EDGE_OPTIONS(o); return outline(shape, o.smooth ?? 1); },
    pen(p, out) {
      let d = Math.max(0, Math.min(1, p)) * length, k = 0;
      while (k < lines.length - 1 && d > lens[k]) { d -= lens[k]; k++; }
      const P = lines[k]?.pts;
      if (!P) return false;
      let i = 2;
      for (; i < P.length; i += 2) { const s = Math.hypot(P[i] - P[i - 2], P[i + 1] - P[i - 1]); if (d <= s || i === P.length - 2) { const t = s > 0 ? Math.min(1, d / s) : 0; out[0] = P[i - 2] + (P[i] - P[i - 2]) * t; out[1] = P[i - 1] + (P[i + 1] - P[i - 1]) * t; return true; } d -= s; }
      out[0] = P[0]; out[1] = P[1];
      return true;
    },
    written(p) {
      const O = orders(), at = Math.max(0, Math.min(1, p)) * length + (p >= 1 ? 1 : 0), t = new Uint8Array(w * h);
      if (p > 0) for (let q = 0; q < t.length; q++) if (O[q] <= at) t[q] = m[q];
      return { x: x0, y: y0, w, h, m: t, f: null };
    },
  };
}

const SHAPE_ROWS_OPTIONS = takes('shapeRows', 'w h cell least sign');

/**
 * A shape as the rows of a tile grid that starts at world 0, 0: `sign` where a tile holds at least `least` of its px, '.' elsewhere.
 * What a tilemap of breakable tiles is made from, for letters or any painted thing:
 *   const own = createTilemap(parseGrid(shapeRows(T.shape, { w: 480, h: 270 }), { x: [TILE.BREAKABLE, 1] }));
 *   life.add(createFracture({ layer, renderer: r, tilemap: own, support: ground }));
 * @param {Shape} s @param {{ w: number, h: number, cell?: number, least?: number, sign?: string }} o px of the world, px a tile (8), px in it (1)
 * @returns {string[]}
 */
export function shapeRows(s, o) {
  SHAPE_ROWS_OPTIONS(o);
  const c = o.cell ?? 8, W = Math.ceil(o.w / c), H = Math.ceil(o.h / c), n = new Uint16Array(W * H), sign = o.sign ?? 'x', out = [];
  for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) if (s.m[j * s.w + i]) { const X = Math.floor((s.x + i) / c), Y = Math.floor((s.y + j) / c); if (X >= 0 && Y >= 0 && X < W && Y < H) n[Y * W + X]++; }
  for (let j = 0; j < H; j++) { let r = ''; for (let i = 0; i < W; i++) r += n[j * W + i] >= (o.least ?? 1) ? sign : '.'; out.push(r); }
  return out;
}

const SHAPE_SIDE_OPTIONS = takes('shapeSide', 'facets tilt');

/**
 * The thick side of a flat thing: the px a shape passes over when it is pushed back by (dx, dy), without its face. Block letters, a shield, a
 * cog, a board: paint the side, then the shape over it.
 *   const B = shapeSide(T.shape, 5, 6);
 *   paintSurface(L, B.shape, B.form(), { ramp: RED, body: 2 }, { z });
 * Each px faces the way the edge it came from faces: a right side, an under side, a bend in `facets` flat pieces. u runs along that edge, v from
 * the face back. The parts of the shape stay (paintSurface `part`: one letter).
 * @param {Shape} s @param {number} dx @param {number} dy px, right and down @param {{ facets?: number, tilt?: number }} [o] 16, 0.9
 * @returns {{ shape: Shape, form: () => Form }}
 */
export function shapeSide(s, dx, dy, o = {}) {
  SHAPE_SIDE_OPTIONS(o);
  const X = Math.round(dx), Y = Math.round(dy), n = Math.max(Math.abs(X), Math.abs(Y)), step = (Math.PI * 2) / (o.facets ?? 16), tilt = o.tilt ?? 0.9;
  if (!n) throw new Error('shapeSide: dx, dy say how far the shape goes back, in px: not both 0');
  const x0 = Math.min(0, X), y0 = Math.min(0, Y), w = s.w + Math.abs(X), h = s.h + Math.abs(Y), m = new Uint8Array(w * h), A = new Float32Array(w * h), U = new Float32Array(w * h), V = new Float32Array(w * h), long = Math.hypot(X, Y) / n;
  const has = (/** @type {number} */ i, /** @type {number} */ j) => (i >= 0 && j >= 0 && i < s.w && j < s.h ? s.m[j * s.w + i] : 0);
  for (let j = 0, q = 0; j < h; j++) for (let i = 0; i < w; i++, q++) {
    if (has(i + x0, j + y0)) continue;
    for (let k = 1; k <= n; k++) {
      const a = i + x0 - Math.round((X * k) / n), b = j + y0 - Math.round((Y * k) / n), part = has(a, b);
      if (!part) continue;
      // out of the shape at the px it came from; where a thin stroke has air on both sides, the side that is seen
      let nx = 0, ny = 0, sx = 0, sy = 0;
      for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) if ((u || v) && !has(a + u, b + v)) { const g = 1 / (u * u + v * v); nx += u * g; ny += v * g; if (u * X + v * Y > 0) { sx += u * g; sy += v * g; } }
      if (nx * X + ny * Y < 0.2 * n) { nx = sx; ny = sy; }
      m[q] = part; A[q] = Math.round(Math.atan2(ny, nx) / step) * step; V[q] = k * long; U[q] = (s.y + b) * Math.cos(A[q]) - (s.x + a) * Math.sin(A[q]);
      break;
    }
  }
  const shape = { x: s.x + x0, y: s.y + y0, w, h, m, f: null };
  return {
    shape,
    form: () => ({ kind: 'side', at(px, py, F) {
      const i = px - shape.x, j = py - shape.y, q = j * w + i;
      if (i < 0 || j < 0 || i >= w || j >= h || !m[q]) return false;
      const c = Math.cos(A[q]), d = Math.sin(A[q]);
      F.u = U[q]; F.v = V[q]; F.du = 1; F.dv = 1; F.nx = c * tilt; F.ny = d * tilt; F.dz = 0; F.k = 1; F.ux = -d; F.uy = c; F.vx = c; F.vy = d;
      return true;
    } }),
  };
}
