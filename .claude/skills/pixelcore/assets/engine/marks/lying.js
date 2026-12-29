// @ts-check
// marks/lying — a way of marks.js: MARKS THAT LIE IN PERSPECTIVE on a flat ground seen at a glancing angle (a sea, a plain, a meadow) or under a ceiling
// (`base` ABOVE `horizon`: a cave's roof, a deck of cloud). Rows from the horizon to the base, each scrolling at its own parallax, short and dense far away,
// long and sparse up close: near rows slide past far ones, and the plate under them gains depth when the camera moves.
//
//   life.add(createMarks({ go: lying({ horizon: 210, base: 330, far: 0.25, near: 0.9, count: 180 }), colors: [SEA[6], SEA[5]], seed: 4,
//     style: { z: Z.BG3 - 0.035, on: [Z.BG3 - 0.03, Z.BG3 + 0.03] } }));       // crests: air over a plate, one step lighter than it
//   life.add(createMarks({ go: lying({ horizon: 210, base: 330, count: 14, len: [5, 24], solid: Z.BG2 }), colors: HULLS, look: (t, m) => {
//     const h = m.len >> 2; t.rect(m.x, m.y - h, m.len, h, m.color); t.rect(m.x + h, m.y - m.len, h, m.len - h, SAIL); } }));      // boats at anchor
//
// lying({ … })     px, seconds; pairs are [far, near] or [min, max]
//   horizon, base   layer y of the farthest and of the nearest row · far .25, near 1: parallax there (far: the plate's own) · py: y parallax (far)
//   rows            how many (one per 5 px of height, 3 … 40), or their y, far → near: the crests YOU painted
//   count, or perRow 10 · len [3, 12] foreshortened, each .6 to 1.4 of it · period [2.4, 5] s of its cycle, in steps of 1/10 s · drift .25 px/s per px/s
//                   of wind at parallax 1 (0: it stands)
//   solid           the plate's own z: OBJECTS in the G-buffer, lit and hazed as the px they cover, `colors` its albedo tones; none: fx air over it
//   span, margin    px after which a row repeats (the view and both margins), px out of view it wraps at (24, or what the longest needs)
//   step            over 0: parallax rounded to multiples of it, for a camera that pans in a loop (with span: loopPan.span)
//
// look   'dash' holds, shortens and goes (crests, glitter) · 'clump' a body with a top row that leans (heaps, grass) · 'bar' steady (swell, blown snow) · or
//        (t, m) => { … }, far rows first: t r.fx, or r.batch when solid; m { x, y its left end, whole px · i its number, the same in every frame · row, near 0 at
//        the horizon … 1 · len: take every size from it · age 0..1 through its period · sway -1..1 · up -1 (they stand), 1 (they hang) · color, color2 the next
//        one · alpha to hand on · solid }
// colors one picked per mark, or { rows: [far … near] }: one a row · alpha · push instead of the life's wind · style: z behind nearer px, `on` the plate's band.
//
// SEEN AT 640 x 360: a flat mark differs from the px under it by a palette step and is long enough to be seen moving; the plate's two lightest tones, len [2, 6],
// period [3, 6] suit a plate without rows. A solid plane with near > far shears line by line: rigid.mjs says 'rows' and caps what may change (keep 2 × kit.cover
// under 4 % of the plate); marks over 4 px both ways want near = far. Without a life: marks.update(dt); marks.drawAt(r.fx or r.batch, camera.x, camera.y).

import { hash2 } from '../core/rng.js';
import { takes, wordOf } from '../core/options.js';
import { snapPeriod } from '../core/period.js';
import { scaleTable } from '../core/scale.js';
import { makeStyle } from '../gfx/batch.js';
import { instSeed, CT, CCAMX, CCAMY, CLOOP } from '../live/core.js';
import { FX_OFF, TAU, styleOf } from './shared.js';

const OPTIONS = takes('lying', 'horizon base far near py rows count perRow len period drift solid span margin step thick');
const OUT = new Float32Array(2), PO = new Float64Array(2);
/** the marks' cycles advance this many times a second (held steps; the drift moves every tick) */
const STEP_HZ = 10;
/** rows crowd toward the horizon by v = u ^ this */
const PACK = 1.8;

/** a flat bar on the plane, h px thick toward the viewer @param {any} t @param {any} m @param {number} x @param {number} w @param {number} h @param {number} c */
function bar(t, m, x, w, h, c) {
  const y = m.up < 0 ? m.y : m.y - h + 1;
  if (m.solid) t.rect(x, y, w, h, c); else t.rect(x, y, w, h, c, m.alpha);
}
/** px a dash is tall: `thick` makes the near ones 2 @param {any} m */
const tall = (m) => (m.thick && m.len >= 6 && m.near > 0.45 ? 2 : 1);
/** the looks by name: draw one · px: the px it covers at most · sways: it reads m.sway */
const LOOKS = {
  dash: {
    sways: false, px: (/** @type {any} */ m) => m.len * tall(m),
    draw(/** @type {any} */ t, /** @type {any} */ m) {
      if (m.age >= 0.76) return;                                              // gone
      const going = m.age >= 0.62;                                            // half as long
      bar(t, m, going ? m.x + (m.len >> 2) : m.x, going ? (m.len + 1) >> 1 : m.len, tall(m), m.color);
    },
  },
  clump: {
    sways: true, px: (/** @type {any} */ m) => m.len * (m.len >= 5 ? 2 : 1) + Math.max(0, m.len - 2),
    draw(/** @type {any} */ t, /** @type {any} */ m) {
      bar(t, m, m.x, m.len, m.len >= 5 ? 2 : 1, m.color);
      if (m.len < 3) return;
      const x = m.x + 1 + (m.len >= 5 ? Math.round(m.sway * 0.9) : 0), y = m.y + m.up;   // the top row, off the plane
      if (m.solid) t.rect(x, y, m.len - 2, 1, m.color2); else t.rect(x, y, m.len - 2, 1, m.color2, m.alpha);
    },
  },
  bar: {
    sways: false, px: (/** @type {any} */ m) => m.len,
    draw(/** @type {any} */ t, /** @type {any} */ m) { bar(t, m, m.x, m.len, 1, m.color); },
  },
};

/** Marks on a plane seen at a glancing angle (the header).
 * @param {{ horizon?: number, base?: number, far?: number, near?: number, py?: number, rows?: number | ArrayLike<number>, count?: number, perRow?: number,
 *   len?: ArrayLike<number>, period?: ArrayLike<number>, drift?: number, solid?: number, span?: number, margin?: number, step?: number, thick?: boolean }} [o] */
export const lying = (o = {}) => ({ ...o, make });
/** a row's numbers on this frame, and the caller's over them (`rows` is how many, or the y of each) @param {any} row @param {any} own @param {import('../core/scale.js').Scale} S */
make.with = (row, own, S) => ({ ...scaleTable(row, ['horizon', 'base', 'len', 'span', 'margin', ...(typeof row.rows === 'number' ? [] : ['rows'])], S), ...own });
make.word = 'lying'; make.uses = 'colors alpha look style push';

/** @param {any} o its options @param {import('./shared.js').Common} q @returns {any} */
function make(o, q) {
  OPTIONS(o);
  const hY = Math.round(o.horizon), bY = Math.round(o.base), deep = Math.abs(bY - hY), up = bY > hY ? -1 : 1;
  if (!(deep >= 1)) throw new Error('lying: horizon and base: the layer y of its farthest row and of its nearest: base below it for a ground, above it for a ceiling');
  const own = typeof q.look === 'function', K = own ? null : LOOKS[/** @type {keyof typeof LOOKS} */ (wordOf('lying: look', q.look ?? 'dash', Object.keys(LOOKS)))];
  const drawMark = K ? K.draw : q.look, pxOf = K ? K.px : LOOKS.bar.px, sways = !K || K.sways;
  const pFar = o.far ?? 0.25, pNear = o.near ?? 1, py = o.py ?? pFar, UK = q.S.k;
  // marks of the caller's own may be large and few: the margin holds the longest, and there are no more rows than marks
  const longest = own && o.len ? Math.ceil(1.4 * Math.max(o.len[0], o.len[1])) : 0, few = own ? o.count ?? 40 : 40;
  const margin = Math.max(8, o.margin ?? Math.max(24 * UK, longest));
  const rowsIn = typeof o.rows === 'object' && o.rows && o.rows.length ? o.rows : null;
  const rows = rowsIn ? rowsIn.length : Math.max(1, Math.round(typeof o.rows === 'number' ? o.rows : Math.min(40, few, Math.max(3, deep / (5 * UK)))));
  const span = Math.round(o.span ?? q.S.w + 2 * margin), step = o.step ?? 0, rowsOf = q.colors.rows ?? null;
  const colors = Uint32Array.from(rowsOf ?? q.colors), rowCol = rowsOf ? colors : null, nrc = colors.length;
  const solid = o.solid !== undefined && o.solid !== null, SOLID = solid ? makeStyle({ z: o.solid, occ: 0, emis: 0 }) : null;
  if (solid && !(o.solid > 0)) throw new Error('lying: solid: the z of the plate they lie on');
  const len = o.len ?? [Math.max(1, 3 * UK), Math.max(1, 12 * UK)], alpha = q.alpha ?? 1, per = o.period ?? [2.4, 5], gain = o.drift ?? 0.25;
  const count = Math.max(rows, Math.min(2000, Math.round(o.count ?? rows * (o.perRow ?? 10))));
  const seed = instSeed(hY, bY, q.seeded ?? 1);

  // rows: far → near
  const rowY = new Int16Array(rows), rowP = new Float32Array(rows), rowV = new Float32Array(rows);
  const rowOff = new Float64Array(rows), rowLoop = new Float64Array(rows), rowN = new Uint16Array(rows);
  let wsum = 0;
  for (let k = 0; k < rows; k++) {
    const yk = rowsIn ? Math.round(rowsIn[k]) : 0;
    if (rowsIn && k > 0 && (yk - rowY[k - 1]) * up > 0) throw new Error(`lying: rows must run far to near (${up < 0 ? 'ascending y' : 'descending y under a ceiling'})`);
    const v = rowsIn ? Math.min(1, Math.max(0, (yk - hY) / (bY - hY))) : Math.pow((k + 0.5) / rows, PACK), p = pFar + (pNear - pFar) * v;
    rowV[k] = v; rowY[k] = rowsIn ? yk : Math.round(hY + (bY - hY) * v);
    rowP[k] = step > 0 ? Math.round(p / step) * step : p;
    wsum += 1.5 - v;
  }
  let left = count, wl = wsum;
  for (let k = 0; k < rows; k++) {            // more marks on the far rows, every row at least one
    const w = 1.5 - rowV[k], c = k === rows - 1 ? left : Math.max(1, Math.min(left - (rows - 1 - k), Math.round((left * w) / wl)));
    rowN[k] = c; left -= c; wl -= w;
  }
  const mRow = new Uint16Array(count), mX = new Float32Array(count), mLen = new Uint16Array(count);
  const mCol = new Uint8Array(count), mPh = new Float32Array(count), mPer = new Float32Array(count), mPer0 = new Float32Array(count);
  for (let k = 0, i = 0; k < rows; k++) {
    const L = len[0] + (len[1] - len[0]) * rowV[k];
    for (let j = 0; j < rowN[k]; j++, i++) {
      mRow[i] = k;
      mX[i] = ((j + hash2(i, k, seed)) / rowN[k]) * span;
      mLen[i] = Math.max(1, Math.min(margin, Math.round(L * (0.6 + 0.8 * hash2(i, k, seed + 1)))));
      mCol[i] = Math.min(colors.length - 1, (hash2(i, k, seed + 2) * colors.length) | 0);
      mPh[i] = hash2(i, k, seed + 3);
      mPer0[i] = mPer[i] = Math.max(0.25, per[0] + (per[1] - per[0]) * hash2(i, k, seed + 4));
    }
  }
  const push = q.push, STY = styleOf({}, q.style);
  let loopT = -1;
  // the camera and the held time of the draw going on: floats that would cross a call are handed over in typed slots, or a call that is not inlined makes
  // a heap number of each (so swing() of live/core.js and wrapSpan() are written out below: they were left out of line in long runs, 100 B a mark)
  const F = new Float64Array(3), CX = 0, CY = 1, HELD = 2;
  /** periods and drifts for a loop of T s (0 = free running); runs when T changes, not per tick */
  const resnap = (/** @type {number} */ T, /** @type {any} */ wind) => {
    loopT = T;
    for (let i = 0; i < count; i++) mPer[i] = T > 0 ? snapPeriod(mPer0[i], T) : mPer0[i];
    if (push) push.vel(0, bY, PO); else PO[0] = wind ? +wind.baseX || 0 : 0;
    for (let k = 0; k < rows; k++) rowLoop[k] = T > 0 ? (Math.round((PO[0] * gain * rowP[k] * T) / span) * span) / T : 0;
  };

  const stat = new Float32Array(2);
  // what a look is told. alpha starts as null, so that its field keeps the very number it is given: a float read out of a float field and handed to a call
  // is a new heap number
  const M = { x: 0, y: 0, i: 0, row: 0, near: 0.5, len: 0, age: 0.5, sway: 0.5, up, color: 0, color2: 0, alpha: /** @type {any} */ (null), thick: !!o.thick, solid: false };
  /** tell M about mark i at the held time @param {number} i */
  const tell = (i) => {
    const k = mRow[i], t = F[HELD], u = t / mPer[i] + mPh[i], c = rowCol ? rowCol[k % nrc] : colors[mCol[i]];
    M.i = i; M.row = k; M.near = rowV[k]; M.len = mLen[i]; M.age = u - Math.floor(u);
    if (sways) {
      const w = TAU / mPer[i], ph = mPh[i] * TAU;
      if (loopT > 0) {
        const q = TAU / loopT, n = Math.max(1, Math.round(w / q)), tt = t - Math.floor(t / loopT) * loopT;
        M.sway = 0.8 * Math.sin(tt * n * q + ph) + 0.2 * Math.sin(tt * Math.max(1, Math.round(0.41 * n)) * q + 2.3 * ph);
      } else M.sway = 0.8 * Math.sin(t * w + ph) + 0.2 * Math.sin(0.41 * t * w + 2.3 * ph);
    }
    M.color = c; M.color2 = rowCol ? c : colors[Math.min(colors.length - 1, mCol[i] + 1)];
  };
  /** every mark for a camera (F[CX], F[CY]): to the fx or, solid, to the batch @param {any} t */
  const emit = (t) => {
    const camX = F[CX], camY = F[CY], fy = Math.floor(camY) - Math.floor(camY * py), tc = loopT > 0 ? kit.time - Math.floor(kit.time / loopT) * loopT : kit.time;
    F[HELD] = Math.floor(tc * STEP_HZ + 1e-6) / STEP_HZ;   // cycles change in held steps
    M.solid = solid;
    if (solid) M.alpha = 0; else M.alpha = alpha;      // (two stores: `solid ? 0 : alpha` is a new heap number)
    for (let i = 0; i < count; i++) {
      tell(i);
      const k = mRow[i], s = mX[i] + rowOff[k] - Math.floor(camX * rowP[k]) + margin;
      M.x = Math.floor(Math.floor(camX) + (s - Math.floor(s / span) * span) - margin); M.y = rowY[k] + fy;
      drawMark(t, M);
    }
  };
  let cover = 0;
  for (let i = 0; i < count; i++) { tell(i); cover += pxOf(M); }
  const kit = {
    kind: 'lying', count, reactive: false, stat, rows, rowY, rowP, span, time: 0, /** px one span of marks covers */ cover,
    bounds: Float32Array.of(-1e9, -1e9, 2e9, 2e9),   // wrapped round the view: always in range
    /** @param {number} dt @param {any} [ctx] LiveCtx (its clock, loop and wind); without one it keeps a clock of its own */
    update(dt, ctx) {
      const T = ctx ? ctx.v[CLOOP] : 0, wind = ctx ? ctx.wind : null;
      if (T !== loopT) resnap(T, wind);
      kit.time = ctx ? ctx.v[CT] : kit.time + dt;
      if (T > 0) {
        const tt = kit.time - Math.floor(kit.time / T) * T;
        for (let k = 0; k < rows; k++) rowOff[k] = rowLoop[k] * tt;
        stat[0] = Math.abs(rowLoop[rows - 1]) * dt;
        return;
      }
      PO[0] = 0;
      if (push) push.vel(ctx ? ctx.v[CCAMX] : 0, bY, PO); else if (wind) { wind.sample(ctx.v[CCAMX], bY, OUT); PO[0] = OUT[0]; }
      const w = PO[0] * (gain * dt);
      for (let k = 0; k < rows; k++) rowOff[k] += w * rowP[k];
      stat[0] = Math.abs(w * rowP[rows - 1]);
    },
    /** @param {any} fx r.fx @param {any} ctx LiveCtx */
    drawFx(fx, ctx) { if (!solid) kit.drawAt(fx, ctx.v[CCAMX], ctx.v[CCAMY]); },
    /** solid: the marks into the G-buffer, behind the actors. @param {any} b r.batch @param {any} ctx LiveCtx @param {0|1} [pass] */
    draw(b, ctx, pass = 0) { if (solid && pass === 0) kit.drawAt(b, ctx.v[CCAMX], ctx.v[CCAMY]); },
    /** Draw for a camera, without a life. @param {any} t r.fx, or r.batch when solid @param {number} camX @param {number} camY its float top left */
    drawAt(t, camX, camY) {
      F[CX] = camX; F[CY] = camY;
      t.style(solid ? SOLID : STY);
      emit(t);
      if (!solid) t.style(FX_OFF);
    },
    reset() { rowOff.fill(0); kit.time = 0; stat.fill(0); },
  };
  return kit;
}
