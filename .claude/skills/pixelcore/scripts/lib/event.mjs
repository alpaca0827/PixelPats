// @ts-check
// event — does anything HAPPEN in a clip? The change of the whole picture over time, as the eye takes it: a grey copy of
// 160 x 90 px every 0.1 s and the mean difference from one to the next. In a clip where nothing happens that curve is flat;
// one with an event has a peak of three times its median or more that can be seen, several things that answer within half a
// second, and rest. Below 10 frames a second every frame is a step.
//
//   const ev = eventWatch(W, H, { fps: 30 });
//   ev.frame(img, i);                                              // every frame, in order; most are passed over
//   const r = ev.result({ loop: true, things: [{ name, box }] });  // eventLines(r), eventMeasure(r)
//
// The limits come from twenty films judged by eye: flat ones came to 1.1 to 2.4, those with an event to 3.5 and more.
// Pure functions over frames; no browser, no files.

/**
 * peak: x the median, from which a change reads as an event · weak: from which there is something, but it is lost in the rest ·
 * least: grey levels the picture has to change by, however still it is otherwise · within: s in which things answer ·
 * step: s between two copies · steps: how many of them it takes to judge · calm: x the median (and `least` / 3) under which the
 * picture is at rest
 */
export const EVENT = Object.freeze({ peak: 3, weak: 2, least: 0.2, within: 0.5, step: 0.1, steps: 8, calm: 1.6, w: 160, h: 90, cols: 16, rows: 9 });

/** @typedef {{ name: string, box: number[], at?: number }} Thing   box: x, y, w, h in px of the frame
 * @typedef {{ name: string, t: number, box: number[], what: 'light' | 'thing' | 'place' }} Answer   t: s it starts to change
 * @typedef {{ steps: number, curve: number[], times: number[][], loop: boolean, light: number[], median: number, peak: number, ratio: number, at: number, from: number, rest: number | null,
 *   calm: number, verdict: 'event' | 'weak' | 'flat' | 'faint' | 'short', answers: Answer[] }} EventReport
 *   curve: grey levels a step, for 0.1 s of it · times: [from, to] of each step, s · light: the mean grey of each copy · at: s of the strongest change · from: s at which it sets in ·
 *   rest: s from which the picture is calm again (null: it never is) · calm: share of the clip at rest */

/** @param {number[]} a */
const middle = (a) => { const q = a.slice().sort((x, y) => x - y); return q.length ? q[(q.length - 1) >> 1] : 0; };

/**
 * @param {number} W @param {number} H @param {{ fps?: number, from?: number }} [o] from: the clip's start, s
 */
export function eventWatch(W, H, o = {}) {
  const fps = o.fps && o.fps > 0 ? o.fps : 30, from = o.from ?? 0, w = Math.min(EVENT.w, W), h = Math.min(EVENT.h, H), { cols, rows } = EVENT;
  /** the column and the row of the copy a px falls into */
  const cx = Uint16Array.from({ length: W }, (_, x) => Math.min(w - 1, Math.floor((x * w) / W))), cy = Uint16Array.from({ length: H }, (_, y) => Math.min(h - 1, Math.floor((y * h) / H)));
  const n = new Float32Array(w * h), tile = Uint8Array.from({ length: w * h }, (_, i) => Math.floor((Math.floor(i / w) * rows) / h) * cols + Math.floor(((i % w) * cols) / w)), inTile = new Float32Array(cols * rows);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) n[cy[y] * w + cx[x]]++;
  for (let i = 0; i < w * h; i++) inTile[tile[i]]++;
  /** @type {Float32Array[]} */ const copies = [];
  /** @type {number[]} */ const when = [];
  let next = 0;
  /** the difference of two copies: over the picture, and per tile with and without its sign @param {Float32Array} a @param {Float32Array} b @param {number} k */
  const step = (a, b, k) => {
    const abs = new Float32Array(cols * rows), sum = new Float32Array(cols * rows), was = new Float32Array(cols * rows);
    let all = 0, one = 0, two = 0;
    for (let i = 0; i < a.length; i++) { const d = b[i] - a[i], m = d < 0 ? -d : d; all += m; one += a[i]; two += b[i]; abs[tile[i]] += m; sum[tile[i]] += d; was[tile[i]] += a[i]; }
    // what a change of light alone would do to each tile: the same share of its brightness everywhere
    const more = Math.abs(two - one) / Math.max(1, one);
    for (let t = 0; t < abs.length; t++) { abs[t] *= k / inTile[t]; sum[t] *= k / inTile[t]; was[t] *= (k * more) / inTile[t]; }
    return { all: (all * k) / a.length, abs, sum, lit: was };
  };
  return {
    /** Frame i of the clip, RGBA8. @param {{ data: Uint8Array | Uint8ClampedArray | Buffer }} img @param {number} i */
    frame(img, i) {
      if (i < Math.round(next * EVENT.step * fps)) return;
      next = Math.max(next + 1, Math.floor(i / (EVENT.step * fps)) + 1);
      const d = img.data, c = new Float32Array(w * h);
      for (let y = 0, p = 0; y < H; y++) { const r = cy[y] * w; for (let x = 0; x < W; x++, p += 4) c[r + cx[x]] += 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]; }
      for (let q = 0; q < c.length; q++) c[q] /= n[q];
      copies.push(c); when.push(i / fps);
    },
    /**
     * @param {{ loop?: boolean, seconds?: number, things?: Thing[] | ((t: number) => Thing[]) }} [q] loop: the clip is a whole loop of `seconds`, so its
     *   last step leads back to the first copy · things: what the page names (its boxes, the kits that hear a cue), so that an answer has a name;
     *   a function gets the second at which it sets in
     * @returns {EventReport}
     */
    result(q = {}) {
      const S = [], /** @type {number[][]} */ times = [];
      for (let k = 1; k < copies.length; k++) { S.push(step(copies[k - 1], copies[k], (EVENT.step) / Math.max(1e-6, when[k] - when[k - 1]))); times.push([from + when[k - 1], from + when[k]]); }
      const gap = q.loop && q.seconds && copies.length > 1 ? q.seconds - when[when.length - 1] : 0;
      if (gap > 1e-6) { S.push(step(copies[copies.length - 1], copies[0], EVENT.step / gap)); times.push([from + when[when.length - 1], from + /** @type {number} */ (q.seconds)]); }
      const curve = S.map((s) => +s.all.toFixed(4)), light = copies.map((c) => c.reduce((a, b) => a + b, 0) / c.length), N = curve.length;
      const none = { steps: N, curve, times, loop: !!q.loop, light, median: 0, peak: 0, ratio: 0, at: from, from, rest: null, calm: 1, answers: [] };
      if (N < EVENT.steps) return { ...none, verdict: 'short' };
      const med = middle(curve), peak = Math.max(...curve), p = curve.indexOf(peak), base = Math.max(med, EVENT.least / 10), ratio = peak / base, quiet = Math.max(EVENT.calm * med, med + EVENT.least / 3);
      const wrap = (/** @type {number} */ k) => ((k % N) + N) % N, round = !!q.loop;
      // how many steps are half a second: five, or fewer at under 10 frames a second
      const reach = Math.max(1, Math.floor(EVENT.within / Math.max(EVENT.step, 1 / fps) + 1e-6));
      // where it sets in: back from the peak, a second at most, while the picture still changes by a quarter of it
      let a = p;
      while (p - a < 2 * reach && (round || a > 0) && curve[wrap(a - 1)] > med + 0.25 * (peak - med)) a--;
      const t0 = times[wrap(a)][0];
      let rest = null;
      for (let k = p + 1; k < p + N && (round || k < N); k++) {
        let still = 0; while (still < reach && (round || k + still < N) && curve[wrap(k + still)] <= quiet) still++;
        if (still >= Math.min(reach, round ? reach : N - k)) { rest = times[wrap(k)][0]; break; }
      }
      const verdict = ratio >= EVENT.peak ? (peak >= EVENT.least ? 'event' : 'faint') : ratio >= EVENT.weak ? 'weak' : 'flat';

      // ---- what answers: tiles that change, within half a second of the start, clearly more than they do at any other time
      const T = cols * rows, seen = new Int8Array(T).fill(-1), tw = W / cols, th = H / rows;
      /** @type {(Answer & { size?: number })[]} */ const answers = [];
      let lit = -1;
      for (let k = a; k <= a + reach && (round || k < N); k++) {
        const s = S[wrap(k)];
        let up = 0, down = 0;
        for (let t = 0; t < T; t++) if (Math.abs(s.sum[t]) > 0.6 && Math.abs(s.sum[t]) > 0.55 * s.abs[t]) { if (s.sum[t] > 0) up++; else down++; }
        if (lit < 0 && Math.max(up, down) >= 0.4 * T) lit = k;
      }
      for (let t = 0; t < T; t++) {
        const own = S.map((s) => s.abs[t]), usual = middle(own), high = own.slice().sort((x, y) => x - y)[Math.floor(0.8 * (N - 1))];
        for (let k = a; k <= a + reach && (round || k < N); k++) {
          // under a change of light a tile answers only by what it does beyond it
          const s = S[wrap(k)], v = own[wrap(k)] - (lit >= 0 ? 1.25 * s.lit[t] : 0);
          if (v < Math.max(usual * 2.5, high * 1.3, usual + 1)) continue;
          seen[t] = k - a; break;
        }
      }
      if (lit >= 0) answers.push({ name: 'the light', t: times[wrap(lit)][0], box: [0, 0, W, H], what: 'light' });
      const used = new Uint8Array(T), over = (/** @type {number[]} */ b, /** @type {number} */ t) => {
        const x = (t % cols) * tw, y = Math.floor(t / cols) * th, ox = Math.min(b[0] + b[2], x + tw) - Math.max(b[0], x), oy = Math.min(b[1] + b[3], y + th) - Math.max(b[1], y);
        return ox > 0 && oy > 0 ? (ox * oy) / Math.min(tw * th, Math.max(1, b[2] * b[3])) : 0;
      };
      for (const g of typeof q.things === 'function' ? q.things(t0) : q.things ?? []) {
        if (!(g.box[2] * g.box[3] < 0.5 * W * H)) continue;                       // (a box as wide as the frame names nothing)
        let first = -1;
        for (let t = 0; t < T; t++) if (seen[t] >= 0 && over(g.box, t) > 0.25) { used[t] = 1; if (first < 0 || seen[t] < first) first = seen[t]; }
        if (first >= 0) answers.push({ name: g.name, t: times[wrap(a + first)][0], box: g.box, what: 'thing' });
      }
      // what has no name: places, the tiles that lie together
      for (let t = 0; t < T; t++) {
        if (seen[t] < 0 || used[t]) continue;
        const open = [t]; let x0 = cols, y0 = rows, x1 = 0, y1 = 0, first = 99, count = 0; used[t] = 1;
        while (open.length) {
          const c = /** @type {number} */ (open.pop()), x = c % cols, y = Math.floor(c / cols);
          count++; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); first = Math.min(first, seen[c]);
          for (const [i, j] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { const m = j * cols + i; if (i >= 0 && j >= 0 && i < cols && j < rows && seen[m] >= 0 && !used[m]) { used[m] = 1; open.push(m); } }
        }
        if (lit >= 0 && count < 3) continue;                                      // (the edge of something that moves shows more in more light)
        const box = [Math.round(x0 * tw), Math.round(y0 * th), Math.round((x1 - x0 + 1) * tw), Math.round((y1 - y0 + 1) * th)];
        answers.push({ name: count >= 0.45 * T ? 'most of the picture' : `a place at ${box.join(',')}`, t: times[wrap(a + first)][0], box, what: 'place', size: count });
      }
      // what has a name first, then the largest places
      const rank = { light: 0, thing: 1, place: 2 };
      answers.sort((x, y) => rank[x.what] - rank[y.what] || (y.size ?? 0) - (x.size ?? 0) || x.t - y.t);
      const calm = curve.filter((v) => v <= quiet).length / N;
      return { steps: N, curve, times, loop: round, light, median: med, peak, ratio, at: (times[p][0] + times[p][1]) / 2, from: t0, rest, calm, verdict, answers };
    },
  };
}

/** What a round and the look list keep of it, in one line. @param {EventReport} r */
export function eventMeasure(r) {
  const x = `${r.ratio.toFixed(1)} x the median`;
  if (r.verdict === 'event') return `at ${r.at.toFixed(1)} s the picture changes ${x}`;
  if (r.verdict === 'faint') return `the strongest change, at ${r.at.toFixed(1)} s, is ${r.peak.toFixed(2)} grey levels over the picture (${EVENT.least} can be seen): what happens is too small`;
  return `${r.verdict === 'flat' ? 'nothing happens' : 'what happens is lost in the rest'}: the strongest change, at ${r.at.toFixed(1)} s, is ${x} (${EVENT.peak} and more reads as an event)`;
}

/** The curve as a row of blocks, `wide` at most: the highest of each. @param {number[]} curve @param {number} [wide] */
export function spark(curve, wide = 60) {
  const top = Math.max(...curve, 1e-9), n = Math.min(wide, curve.length), B = '▁▂▃▄▅▆▇█';
  return Array.from({ length: n }, (_, i) => { let m = 0; for (let k = Math.floor((i * curve.length) / n); k < Math.max(Math.floor((i * curve.length) / n) + 1, Math.floor(((i + 1) * curve.length) / n)); k++) m = Math.max(m, curve[k]); return B[Math.min(7, Math.floor((m / top) * 7.999))]; }).join('');
}

/** like things under one name: "hanger x3" @param {string[]} names */
const counted = (names) => { const m = new Map(); for (const n of names) m.set(n, (m.get(n) ?? 0) + 1); return [...m].map(([n, k]) => (k > 1 ? `${n} x${k}` : n)); };

/**
 * The report in lines, without a prefix. @param {EventReport} r
 * @param {{ cues?: { kind: string, at: number[] }[], moves?: boolean }} [o] cues: what the page says happens · moves: the camera travels, so
 *   all of the picture changes all the time and no answer can be told apart
 */
export function eventLines(r, o = {}) {
  if (r.verdict === 'short') return [`EVENT not judged: the clip holds ${r.steps} step${r.steps === 1 ? '' : 's'} of change (one a frame, ${1 / EVENT.step} a second at most), it takes ${EVENT.steps}: a longer clip`];
  const [begin, end] = [r.times[0][0], r.times[r.steps - 1][1]];
  /** @type {string[]} */ const out = [], names = counted(r.answers.map((a) => a.name)), said = o.cues ?? [];
  out.push(`change over time  ${spark(r.curve)}  a block is ${((end - begin) / Math.min(60, r.steps)).toFixed(1)} s; median ${r.median.toFixed(2)}, most ${r.peak.toFixed(2)} grey levels a tenth of a second`);
  if (r.verdict === 'event') {
    // (places say little: three of them at most, and none beside five things with a name)
    const show = names.filter((n) => !/^a place/.test(n)).slice(0, 8), spots = names.filter((n) => /^a place/.test(n)), more = spots.slice(0, Math.max(0, Math.min(3, 5 - show.length))), left = names.length - show.length - more.length;
    const answered = o.moves ? 'what answered is not read (the camera moves)' : names.length ? `within ${EVENT.within} s of its start: ${[...show, ...more].join(', ')}${left > 0 ? ` and ${left} more` : ''}` : 'no single thing answers it (all of the picture changes at once)';
    out.push(`EVENT OK - ${eventMeasure(r)}; ${answered}; ${r.rest === null ? 'the picture does not come to rest after it' : `at rest again at ${r.rest.toFixed(1)} s`}`);
    if (!o.moves && r.answers.length < 3 && !names.includes('most of the picture')) out.push(`EVENT note - ${r.answers.length ? `only ${names.join(' and ')} answer${r.answers.length > 1 ? '' : 's'}` : 'nothing answers'}: three things that feel it, each a little later than the last, make it one event (life.cue; kit.hears)`);
  } else out.push(`EVENT - ${eventMeasure(r)}`);
  // what the page says happens, against what one sees of it: in a loop at the same second of the turn, else only what the clip shows
  const span = end - begin, apart = (/** @type {number} */ d) => (r.loop ? Math.abs(d - span * Math.round(d / span)) : Math.abs(d));
  for (const c of said) for (const at of c.at) {
    if (!r.loop && (at < begin || at > end)) continue;
    const near = r.curve.filter((_, k) => apart((r.times[k][0] + r.times[k][1]) / 2 - at) <= 0.8), most = near.length ? Math.max(...near) : 0, x = most / Math.max(r.median, EVENT.least / 10);
    if (x < EVENT.weak) out.push(`EVENT note - the cue "${c.kind}" at ${at.toFixed(1)} s changes the picture only ${x.toFixed(1)} x the median: nothing big enough stands near it. Give it more to move (kits near it, lamps: light; dust; a nudge), or a stronger row`);
  }
  return out;
}
