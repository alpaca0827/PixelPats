// @ts-check
// How much of the frame changes at each frame step of a recording, as numbers: the mean, the median, the 95th
// percentile, the largest steps with their frames and times, and a comb detector that names a beat every N frames
// (a stepped light, a palette swap, an animation on held frames). Pure functions over the changed-px counts that
// record.mjs's motion map makes; no browser, no files.
//
// And the PLACES that change in one frame while all is calm round them, which those counts hide (jumpWatch).
//
//   import { changeReport, changeLines } from './lib/change.mjs';
//   const r = changeReport(counts, { fps: 30, px: 640 * 360, seam });
//   for (const l of changeLines(r)) console.log(l);

/**
 * Limits of the report.
 *   top       how many of the largest steps are listed
 *   ratio     a beat is a step that changes this many times the mean of the steps between it and its neighbours
 *   floor     and at least this share of the frame (0.0005 = 0.05 %), 16 px at the least
 *   beats     a comb is this many beats in a row, N frames apart, or more
 *   maxEvery  the longest spacing looked for, in frames (never over a third of the clip)
 *   pulse     a comb whose beats change this share of the frame or more is a PULSE: a large part of the picture
 *             re-tones on one frame (a light or palette step), which the eye reads as a flash
 *   spike     a single step this many times the median of the clip (and over `pulse` of the frame) is named too;
 *             one that falls on a beat of the comb is still named when it is this many times the comb's median beat
 */
import { linearToOklab, srgbToLinear } from './image.mjs';

export const CHANGE = Object.freeze({ top: 5, ratio: 2.5, floor: 0.0005, beats: 4, maxEvery: 120, pulse: 0.08, spike: 6 });

/**
 * @typedef {{ frame: number, t: number, px: number, share: number }} ChangeStep  frame: the LATER frame of the step
 *   (step i -> i + 1 is frame i + 1; the seam, last -> first, is no step of the list: it is kept apart as `seam`); t: its
 *   scene time, seconds (the clip's start time added); share: % of the frame
 * @typedef {{ every: number, phase: number, beats: number, from: number, to: number, runs: number, on: number, off: number,
 *   ratio: number, share: number, pulse: boolean }} ChangeComb  every: frames between beats; phase: the first beat's frame
 *   mod every; beats: how many, over `runs` unbroken runs; from, to: the frames of the first and last beat; on / off:
 *   mean px of a beat and of a step between beats; share: % of the frame a beat changes. A lone large step that falls on
 *   a beat frame (a cut on a held frame) is counted in `beats` and left out of `on`, `share` and `pulse`: it is a spike
 */

/**
 * The per-frame change report of a clip.
 * @param {ArrayLike<number>} counts changed px per frame step: counts[i] is the change from frame i to frame i + 1
 * @param {{ fps?: number, px?: number, from?: number, seam?: number | null }} [o] px: px in a frame (shares need it);
 *   from: the clip's start time, seconds (every time of the report is scene time: from + frame / fps); seam: the change
 *   from the last frame back to the first (a loop), in px. It is returned as `seam` and is not one of the steps: no
 *   entry of `largest` or `spikes` stands for it
 * @returns {{ steps: number, px: number, fps: number, from: number, mean: number, median: number, p95: number, max: number,
 *   largest: ChangeStep[], comb: ChangeComb | null, spikes: ChangeStep[], seam: number | null, counts: number[] }}
 */
export function changeReport(counts, o = {}) {
  const c = Array.from(counts, Number), n = c.length, fps = o.fps && o.fps > 0 ? o.fps : 30, px = o.px && o.px > 0 ? o.px : 0, from = o.from || 0;
  const sorted = c.slice().sort((a, b) => a - b);
  const at = (/** @type {number} */ q) => (n ? sorted[Math.min(n - 1, Math.floor(q * (n - 1)))] : 0);
  const mean = n ? c.reduce((a, b) => a + b, 0) / n : 0, median = at(0.5), p95 = at(0.95), max = n ? sorted[n - 1] : 0;
  const share = (/** @type {number} */ v) => (px ? +((100 * v) / px).toFixed(2) : 0);
  const step = (/** @type {number} */ i) => ({ frame: i + 1, t: +(from + (i + 1) / fps).toFixed(3), px: c[i], share: share(c[i]) });
  const order = c.map((_, i) => i).sort((a, b) => c[b] - c[a] || a - b);
  const largest = order.slice(0, CHANGE.top).filter((i) => c[i] > 0).map(step);
  const seam = o.seam === null || o.seam === undefined ? null : Number(o.seam);
  // the comb: for every spacing, the beats that stand out of the steps on both sides of them
  const floor = Math.max(16, px * CHANGE.floor);
  /** @type {ChangeComb | null} */ let comb = null;
  /** the steps (indices into counts) that are beats of `comb`: the ones found, not every step on its phase */
  /** @type {Set<number>} */ let combBeats = new Set();
  // a lone large step: far over the clip's median and a large share of the frame
  const large = (/** @type {number} */ i) => px > 0 && c[i] >= CHANGE.pulse * px && c[i] >= CHANGE.spike * Math.max(median, 1);
  const maxEvery = Math.min(CHANGE.maxEvery, Math.floor(n / 3));
  let best = 0;
  for (let every = 2; every <= maxEvery; every++) {
    for (let phase = 0; phase < every; phase++) {
      // runs of beats: steps `every` apart that each stand out of the steps on both sides
      let beats = 0, runs = 0, first = -1, last = -1, off = 0, offN = 0;
      /** @type {number[]} */ let run = [];
      /** @type {number[]} */ const found = [];
      const close = () => {
        if (run.length >= CHANGE.beats) {
          beats += run.length; runs++;
          if (first < 0) first = run[0];
          last = run[run.length - 1];
          for (const i of run) found.push(i);
          // the steps between the beats of this run, and the ones just outside its two ends
          for (let k = Math.max(0, run[0] - every + 1); k < Math.min(n, last + every); k++) if ((k - phase) % every !== 0) { off += c[k]; offN++; }
        }
        run = [];
      };
      for (let i = phase; i < n; i += every) {
        let before = 0, bn = 0, after = 0, an = 0;
        for (let k = Math.max(0, i - every + 1); k < i; k++) { before += c[k]; bn++; }
        for (let k = i + 1; k < Math.min(n, i + every); k++) { after += c[k]; an++; }
        const stands = bn + an > 0 && c[i] >= floor && (!bn || c[i] >= CHANGE.ratio * Math.max(before / bn, 1)) && (!an || c[i] >= CHANGE.ratio * Math.max(after / an, 1));
        if (stands) run.push(i); else close();
      }
      close();
      if (!beats) continue;
      // the px of a beat: the mean of the beats found, without a lone large step that fell on a beat frame (a cut on a
      // held frame is `spike` times the comb's median beat or more: averaged in, it would be told as the beat's size, and a
      // spacing that strings one cut with three small beats would outscore the real comb)
      const byPx = found.map((i) => c[i]).sort((a, b) => a - b), mid = byPx[(byPx.length - 1) >> 1];
      const lone = (/** @type {number} */ i) => large(i) && c[i] >= CHANGE.spike * Math.max(mid, 1);
      let on = 0, onN = 0;
      for (const i of found) if (!lone(i)) { on += c[i]; onN++; }
      const mOn = on / onN, mOff = offN ? off / offN : 0, ratio = mOn / Math.max(mOff, 1);
      // the comb that explains the most change: the px its beats add over the steps between them. Twice the true
      // spacing finds half the beats and counts the others as "between"; half of it finds no run at all
      const score = beats * (mOn - mOff);
      if (ratio < CHANGE.ratio || score <= best) continue;
      best = score;
      combBeats = new Set(found.filter((i) => !lone(i)));
      comb = { every, phase: (phase + 1) % every, beats, from: first + 1, to: last + 1, runs, on: Math.round(mOn), off: Math.round(mOff), ratio: +Math.min(ratio, 9999).toFixed(2), share: share(mOn), pulse: px > 0 && mOn >= CHANGE.pulse * px };
    }
  }
  // lone large steps: far over the clip's median and a large share of the frame, and not one of the beats the comb
  // found. (Membership, not "on the comb's phase between its first and last beat": a step in the gap between two runs
  // of beats is no beat, wherever it falls.)
  const spikes = order.filter((i) => large(i) && !combBeats.has(i)).slice(0, 3).map(step);
  return { steps: n, px, fps, from, mean: +mean.toFixed(1), median, p95, max, largest, comb, spikes, seam, counts: c };
}

/**
 * The report as lines to print (no prefix): the summary, the largest steps, the comb and the lone large steps.
 * @param {ReturnType<typeof changeReport>} r @returns {string[]}
 */
export function changeLines(r) {
  if (!r.steps) return ['change per frame: one frame, nothing to compare'];
  const pc = (/** @type {number} */ v) => (r.px ? ` (${((100 * v) / r.px).toFixed(2)} %)` : '');
  // scene time, as on the lines beside it: the clip's start time added
  const tm = (/** @type {number} */ f) => ((r.from || 0) + f / r.fps).toFixed(2);
  const lines = [`change per frame over ${r.steps} steps: mean ${Math.round(r.mean)} px${pc(r.mean)}, median ${r.median}${pc(r.median)}, p95 ${r.p95}${pc(r.p95)}, max ${r.max}${pc(r.max)}`];
  if (r.largest.length) lines.push(`largest steps: ${r.largest.map((s) => `frame ${s.frame} (t ${s.t.toFixed(2)} s) ${s.px} px${r.px ? ` = ${s.share} %` : ''}`).join(', ')}`);
  const k = r.comb;
  if (k) {
    const where = `frames ${k.from} to ${k.to} (t ${tm(k.from)} to ${tm(k.to)} s${k.runs > 1 ? `, in ${k.runs} runs` : ''})`;
    const what = `a beat every ${k.every} frames (${(k.every / r.fps).toFixed(3).replace(/\.?0+$/, '')} s): ${k.beats} beats, ${where}, each ${k.on} px${r.px ? ` = ${k.share} % of the frame` : ''} against ${k.off} px on the steps between (${k.ratio >= 9999 ? 'nothing moves between' : `${k.ratio} x`})`;
    lines.push(k.pulse
      ? `PULSE - ${what}. A step that re-tones this much of the frame on one frame reads as a flash: a light or palette that changes in held stops. Spread each stop over its frames or make the stops smaller; --strip ${k.from} shows the frames round the first beat`
      : `comb: ${what}${k.share < 2 ? ' (a part that moves in held steps)' : ''}`);
  } else lines.push('comb: no beat (no step stands out of its neighbours at a steady spacing)');
  for (const s of r.spikes) lines.push(`LARGE STEP - frame ${s.frame} (t ${s.t.toFixed(2)} s) changes ${s.px} px = ${s.share} % of the frame, ${r.median > 0 ? `${(s.px / r.median).toFixed(1)} x the median step` : 'in a clip whose median step is 0'}: a cut, a light switch or a palette swap on one frame; --strip ${s.frame} shows it`);
  return lines;
}

/**
 * PLACES that change their tone in ONE frame and keep the new one: a lamp that switches, a body that appears or vanishes, a
 * shadow that leaps. The count over the whole frame hides them. The frame is cut into tiles; a tile jumps when its mean colour
 * holds still for `near` frames, moves by `min` or more (Oklab x 100) in one step, and holds still again for `near` frames, each
 * of them within 1 / `over` of the step. A flash that dies away, a fade, a spark and a thing that passes do not.
 * @param {number} W @param {number} H @param {{ tile?: number }} [o] tile: px, a thirtieth of the height
 */
export function jumpWatch(W, H, o = {}) {
  const LIN = Float32Array.from({ length: 256 }, (_, c) => srgbToLinear(c));
  const S = o.tile ?? Math.max(6, Math.round(H / 30)), cols = Math.floor(W / S), rows = Math.floor(H / S), T = cols * rows;
  /** @type {Float32Array[]} */ const M = [];
  return {
    /** Take the next frame, in order. @param {{ data: Uint8Array }} img RGBA8, W x H */
    frame(img) {
      const m = new Float32Array(T * 3), d = img.data;
      for (let y = 0; y < rows * S; y++) for (let x = 0, i = y * W * 4, r = Math.floor(y / S) * cols; x < cols * S; x++, i += 4) { const t = (r + Math.floor(x / S)) * 3; m[t] += LIN[d[i]]; m[t + 1] += LIN[d[i + 1]]; m[t + 2] += LIN[d[i + 2]]; }
      for (let t = 0; t < T * 3; t += 3) { const c = linearToOklab(m[t] / (S * S), m[t + 1] / (S * S), m[t + 2] / (S * S)); m[t] = c[0] * 100; m[t + 1] = c[1] * 100; m[t + 2] = c[2] * 100; }
      M.push(m);
    },
    /**
     * @param {{ fps?: number, from?: number, loop?: boolean, min?: number, over?: number, near?: number }} [p] loop: the last
     *   frame runs on into the first
     * @returns {{ x: number, y: number, w: number, h: number, by: number, frames: number[], t: number[] }[]} the strongest
     *   first; frames: the LATER frame of every step in which this place jumps (0: the seam)
     */
    places(p = {}) {
      const n = M.length, loop = !!p.loop, min = p.min ?? 1.1, over = p.over ?? 4, near = p.near ?? 5, fps = p.fps || 30, steps = loop ? n : n - 1;
      const apart = (/** @type {number} */ f, /** @type {number} */ g, /** @type {number} */ t) => { const a = M[f], b = M[g]; return Math.hypot(a[t] - b[t], a[t + 1] - b[t + 1], a[t + 2] - b[t + 2]); };
      /** @type {{ x: number, y: number, w: number, h: number, by: number, sum: number, frame: number }[]} */ const hits = [];
      const D = new Float32Array(T), on = new Uint8Array(T);
      for (let f = loop ? 0 : near - 1; f < (loop ? n : n - near) && n > 2 * near; f++) {
        let count = 0;
        const g = (f + 1) % n;
        for (let t = 0; t < T; t++) {
          const d = D[t] = apart(f, g, t * 3); on[t] = 0;
          if (d < min) continue;
          let calm = true;                                     // the frames before are as frame f is, those after as frame f + 1
          for (let k = 1; k < near && calm; k++) calm = apart(f, (f - k + n) % n, t * 3) * over <= d && apart(g, (g + k) % n, t * 3) * over <= d;
          if (calm) { on[t] = 1; count++; }
        }
        if (!count || count > T * 0.4) continue;               // (nearly all of it at once is a cut: the largest steps name it)
        for (let t = 0; t < T; t++) {                          // tiles that touch are one place
          if (!on[t]) continue;
          const queue = [t]; on[t] = 0;
          let x0 = cols, y0 = rows, x1 = 0, y1 = 0, by = 0, sum = 0;
          while (queue.length) {
            const q = /** @type {number} */ (queue.pop()), x = q % cols, y = Math.floor(q / cols), d = D[q];
            x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); by = Math.max(by, d); sum += d;
            for (let j = Math.max(0, y - 1); j <= Math.min(rows - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(cols - 1, x + 1); i++) if (on[j * cols + i]) { on[j * cols + i] = 0; queue.push(j * cols + i); }
          }
          hits.push({ x: x0 * S, y: y0 * S, w: (x1 - x0 + 1) * S, h: (y1 - y0 + 1) * S, by, sum, frame: (f + 1) % n });
        }
      }
      hits.sort((a, b) => b.sum - a.sum || a.frame - b.frame);
      /** @type {ReturnType<ReturnType<typeof jumpWatch>['places']>} */ const out = [];
      for (const q of hits) {                                  // the same place again (a lamp that blinks) is one row; a lamp inside a large flash is not
        const cx = q.x + q.w / 2, cy = q.y + q.h / 2, same = out.find((r) => cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h && q.w * q.h * 4 >= r.w * r.h);
        if (same) same.frames.push(q.frame); else out.push({ x: q.x, y: q.y, w: q.w, h: q.h, by: +q.by.toFixed(1), frames: [q.frame], t: [] });
      }
      for (const r of out) { r.frames.sort((a, b) => a - b); r.t = r.frames.map((f) => +((p.from || 0) + (f || n) / fps).toFixed(2)); }
      return out;
    },
  };
}

/**
 * The places of jumpWatch worth a look, as one line, or none: large enough to be a thing (four tiles), by 2.5 or more, and seldom
 * (what jumps in more than 3 % of the steps flickers or goes with a beat: the blink figure is about that). All are in the facts file.
 * @param {ReturnType<ReturnType<typeof jumpWatch>['places']>} places @param {{ steps: number, height: number }} o @returns {string[]}
 */
export function jumpLines(places, o) {
  const S = Math.max(6, Math.round(o.height / 30)), rows = places.filter((r) => r.w * r.h >= 4 * S * S && r.by >= 2.5 && r.frames.length <= Math.max(2, 0.03 * o.steps));
  if (!rows.length) return [];
  return [`JUMP - ${rows.slice(0, 3).map((r) => `${r.w}x${r.h} px at ${r.x},${r.y} (t ${r.t.slice(0, 3).join(', ')}${r.t.length > 3 ? ', ...' : ''} s)`).join('; ')}${rows.length > 3 ? ` and ${rows.length - 3} more places` : ''} take another tone in one frame and keep it. A lamp switched on purpose, or a thing that pops in or out? --strip ${rows[0].frames[0]} shows the first`];
}

/**
 * Which frames a strip of consecutive frames shows: `n` frames round `at` (two before it where there are any), held
 * inside the clip. @param {number} at @param {number} count frames in the clip @param {number} [n]
 * @returns {number[]}
 */
export function stripFrames(at, count, n = 6) {
  const len = Math.max(1, Math.min(n, count)), start = Math.max(0, Math.min(count - len, Math.round(at) - 2));
  return Array.from({ length: len }, (_, i) => start + i);
}

/**
 * Where two frames of one size differ: the px that do, and the boxes that hold them, most px first. Px closer than `join`
 * fall into one box, so a box is one thing on the picture. @param {{ width: number, height: number, data: Uint8Array }} a
 * @param {{ width: number, height: number, data: Uint8Array }} b RGBA8 @param {{ join?: number, top?: number }} [o] join 12 px, top 4 boxes
 * @returns {{ px: number, boxes: { x: number, y: number, w: number, h: number, px: number }[], more: number }} more: boxes left out
 */
export function whereDiffer(a, b, o = {}) {
  const c = Math.max(1, o.join ?? 12), W = a.width, H = a.height, cw = Math.ceil(W / c), ch = Math.ceil(H / c);
  /** @type {(null | { x0: number, y0: number, x1: number, y1: number, px: number })[]} */ const cell = new Array(cw * ch).fill(null);
  let px = 0;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
    if (a.data[i] === b.data[i] && a.data[i + 1] === b.data[i + 1] && a.data[i + 2] === b.data[i + 2]) continue;
    px++;
    const k = Math.floor(y / c) * cw + Math.floor(x / c), q = cell[k];
    if (!q) cell[k] = { x0: x, y0: y, x1: x, y1: y, px: 1 };
    else { q.x0 = Math.min(q.x0, x); q.x1 = Math.max(q.x1, x); q.y0 = Math.min(q.y0, y); q.y1 = Math.max(q.y1, y); q.px++; }
  }
  const boxes = [];
  for (let k = 0; k < cell.length; k++) {
    if (!cell[k]) continue;
    const g = { x0: W, y0: H, x1: 0, y1: 0, px: 0 }, open = [k];
    while (open.length) {
      const n = /** @type {number} */ (open.pop()), q = cell[n];
      if (!q) continue;
      cell[n] = null;
      g.x0 = Math.min(g.x0, q.x0); g.x1 = Math.max(g.x1, q.x1); g.y0 = Math.min(g.y0, q.y0); g.y1 = Math.max(g.y1, q.y1); g.px += q.px;
      const cx = n % cw, cy = (n - cx) / cw;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (cx + dx >= 0 && cx + dx < cw && cy + dy >= 0 && cy + dy < ch) open.push(n + dy * cw + dx);
    }
    boxes.push({ x: g.x0, y: g.y0, w: g.x1 - g.x0 + 1, h: g.y1 - g.y0 + 1, px: g.px });
  }
  boxes.sort((p, q) => q.px - p.px || p.y - q.y || p.x - q.x);
  const top = o.top ?? 4;
  return { px, boxes: boxes.slice(0, top), more: Math.max(0, boxes.length - top) };
}

/** One line for a person. @param {ReturnType<typeof whereDiffer>} d */
export function whereLine(d) {
  if (!d.px) return 'no px differs';
  return `${d.px} px differ, in ${d.boxes.length + d.more} place${d.boxes.length + d.more === 1 ? '' : 's'} (x,y wxh): ${d.boxes.map((q) => `${q.x},${q.y} ${q.w}x${q.h} (${q.px} px)`).join(' · ')}${d.more ? ` · ${d.more} smaller` : ''}`;
}
