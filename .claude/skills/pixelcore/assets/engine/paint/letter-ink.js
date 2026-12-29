// @ts-check
// paint/letter-ink — flesh on the strokes of a letter, and its px. createLetters (paint/letters.js) calls it; you do not,
// unless you draw signs of your own from strokes (a crest, a rune, an arrow): inkLetter(form, h, style) gives one.
//
//   const ink = inkLetter(LETTER_FORMS.R, 58, LETTER_STYLES.block);      // a row of letter-forms.js, px of cap height, a style
//   ink.w, ink.ink.m      its width, and its px in the box ink.ink.x, y, w, h from the letter's upper left; the value is the stroke, 1 …
//
// HOW IT IS DRAWN, and why it does not look like a scaled outline:
//   1  THE BOX FIRST. The width, the stem, the level bars, the x line and the descender are whole px before anything is
//      drawn; bars grow thin before a counter closes. A stem in the middle makes the width odd or even as it needs.
//   2  FLESH AT THE NODES. A stroke is widened at its nodes and the curves are laid anew through the widened nodes, so
//      a bowl's inside is a curve of its own and stays open in the fattest style. A slanting stroke is as wide in every row.
//   3  EDGES IN STEPS. Each edge is cut where it turns round (its uppermost, lowest and outermost points, its corners, where
//      it changes its bend) and those points are put on whole px. Between them a straight edge takes steps of one length (or
//      two that differ by a px), a bend takes steps that only grow or only shrink. So both halves of an O are alike and
//      nothing jitters.
//   4  FIELDS. Every px knows its stroke, how far along it lies (u) and across (v), and which edge of the letter is
//      nearest and which way that edge faces: what letters.js makes its forms from.
// All of it runs once, at load: about 0.3 ms a letter of 60 px.

import { hash2 } from '../core/rng.js';

/** @typedef {import('./letter-forms.js').LetterForm} LetterForm */
/** @typedef {import('./letter-forms.js').LetterStyle} LetterStyle */
/** @typedef {{ x: number, y: number, how: string, deg: number, k: number, lim: number, pen?: number }} Node */
/** @typedef {{ flag: string, cut: string, cutX: number, dot: string, bare0: boolean, bare1: boolean, nodes: Node[], closed: boolean }} Stroke */

const D2R = Math.PI / 180, ROUND = 0.5523;

/** @type {Map<string, Stroke>} */
const PARSED = new Map();
/** A stroke string (letter-forms.js) as nodes. @param {string} str @returns {Stroke} */
export function parseStroke(str) {
  const had = PARSED.get(str);
  if (had) return had;
  const T = str.trim().split(/\s+/), num = () => { const v = Number(T[++i]); if (!Number.isFinite(v)) throw new Error(`letter stroke '${str}': a number is missing after '${T[i - 1]}'`); return v; };
  /** @type {Stroke} */ const s = { flag: '', cut: '', cutX: 0, dot: '', bare0: false, bare1: false, nodes: [], closed: false };
  let i = 0;
  const more = () => i + 1 < T.length && Number.isFinite(Number(T[i + 1]));
  for (; i < T.length; i++) {
    const t = T[i], c = t[0];
    if (t === 't' || t === 'k' || t === 'f') s.flag = t;
    else if ((c === '<' || c === '>') && t.length > 1) { s.cut = c; s.cutX = Number(t.slice(1)); }
    else if (t === '^') s.bare0 = true;
    else if (t === '_') s.bare1 = true;
    else if (t === '.' || t === ',' || t === '`') { s.dot = t; s.nodes.push({ x: num(), y: num(), how: 'M', deg: NaN, k: NaN, lim: NaN }); }
    else if (t === 'Z') s.closed = true;
    else if (t === '*') s.nodes[s.nodes.length - 1].k = num();
    else if (t === 'M' || t === 'L' || t === 'h' || t === 'v' || t === 's' || t === 'a') {
      const n = { x: num(), y: num(), how: t, deg: NaN, k: NaN, lim: NaN };
      if (t === 'a' || (t === 'M' && more())) n.deg = num();
      if ((t === 'a' || t === 'M') && more()) n.lim = num();
      s.nodes.push(n);
    } else throw new Error(`letter stroke '${str}': '${t}' is not a command (M L h v a s Z * . , \` and t k f < > ^ _ in front)`);
  }
  if (s.closed) {                                       // the last node is the first one again
    const a = s.nodes[0], b = s.nodes[s.nodes.length - 1];
    if (Math.hypot(a.x - b.x, a.y - b.y) > 1e-6) throw new Error(`letter stroke '${str}': Z needs the last point on the first`);
  }
  PARSED.set(str, s);
  return s;
}

/** the measures of a style at a cap height, all whole px */
export function letterMetrics(/** @type {number} */ h, /** @type {LetterStyle} */ st) {
  const H = Math.max(5, Math.round(h)), weight = st.weight ?? 0.2, contrast = Math.max(0, Math.min(0.95, st.contrast ?? 0.1));
  const sw = Math.max(1, Math.round(weight * H)), open = Math.max(1, Math.round(H * 0.07)), xh = Math.max(4, Math.round(H * (st.x ?? 0.72)));
  const bar = (/** @type {number} */ z) => Math.max(1, Math.min(Math.round(sw * (1 - contrast)), Math.floor((z - 2 * Math.min(open, Math.floor(z / 5))) / 3)));
  const desc = Math.max(2, Math.round(H * 0.27)), n = Math.round(1 / Math.tan(Math.max(1e-6, Math.abs(st.slant ?? 0)) * D2R));
  return { H, sw, th: bar(H), thx: Math.min(bar(H), bar(xh)), xh, desc, open, tan: st.slant ? Math.sign(st.slant) / Math.max(1, n) : 0 };
}

/**
 * One letter's px.
 * @param {LetterForm} form @param {number} h cap height, px @param {LetterStyle} st
 * @param {{ warp?: ((x: number, y: number, out: number[]) => void) | null, bent?: boolean, seed?: number, box?: [number, number, number], shift?: [number, number] }} [o]
 *   warp: moves every point of the outline before it is drawn (letter px, y 0 = the cap line) · bent: it does not keep
 *   straight lines straight · box: [width, top, height] px instead of the form's own (an accent) · shift: whole px it is moved by
 */
export function inkLetter(form, h, st, o = {}) {
  let I = ink1(form, h, st, o, 0, 0);
  // a counter that closed: wider by a px or two each way, then thinner
  const want = st.gap || o.box ? 0 : form.holes ?? 0;
  for (let t = 1; t <= 9 && want && counters(I.ink) < want; t++) I = ink1(form, h, st, o, Math.min(t, 6) * Math.max(2, 2 * Math.round(I.H / 60)), Math.max(0, t - 6));
  return I;
}

/** @param {LetterForm} form @param {number} h @param {LetterStyle} st @param {any} o @param {number} wider px @param {number} thinner px @returns {Inked} */
function ink1(form, h, st, o, wider, thinner) {
  const M = letterMetrics(h, st), { H } = M, low = form.zone === 'x', stems = form.s ?? 2, seed = (st.seed ?? 0) + (o.seed ?? 0);
  const ends = form.plain && ['serif', 'slab', 'flared'].includes(st.ends ?? '') ? 'flat' : st.ends ?? 'flat', corner = st.corner ?? 'sharp', K = st.square ?? 0.62;
  if (!['flat', 'round', 'serif', 'slab', 'flared', 'brush'].includes(ends)) throw new Error(`letters: unknown ends '${ends}' (flat, round, serif, slab, flared, brush)`);
  if (!['sharp', 'round', 'cut'].includes(corner)) throw new Error(`letters: unknown corner '${corner}' (sharp, round, cut)`);
  const stress = Math.sin(2 * (st.angle ?? 0) * D2R) * 0.55, pen = Math.min(1, Math.abs(st.angle ?? 0) / 12);
  // a sign with much in it (&, %, #) is drawn thinner in a heavy style
  const lean = 1 - (1 - (form.light ?? 1)) * Math.max(0, Math.min(1, ((st.weight ?? 0.2) - 0.1) / 0.16)), th = Math.max(1, Math.round((low ? M.thx : M.th) * lean));
  const top = o.box ? o.box[1] : low ? H - M.xh : 0, zone = o.box ? o.box[2] : low ? M.xh : H;
  const strokes = form.d.map(parseStroke);

  // ---- 1: the box
  const air = Math.max(0, form.w - 0.16 * stems) * H * (st.width ?? 1) * (1 - 0.7 * Math.max(0, (st.weight ?? 0.2) - 0.16));
  // many stems side by side in a narrow style: they get thinner before the gaps between them close
  let sw = Math.max(1, Math.round(M.sw * lean) - thinner);
  if (stems > 2.5 && !o.box) { const gaps = Math.ceil(stems) - 1; while (sw > 1 && sw > M.sw * 0.72 && air / gaps < sw * 0.55 && Math.round(sw * 0.94) >= th) sw--; }
  const wob = (st.wobble ?? 0) * sw * 0.5;
  let W = o.box ? o.box[0] : wider + Math.max(Math.round(stems * sw + air), Math.round(Math.floor(stems) * sw + Math.max(0, Math.ceil(stems) - 1) * M.open + (stems < 1.5 && form.w > 0.2 ? 2 * M.open : 0)));
  /** the thickness across a stroke that heads (tx, ty): by a level bar's and a stem's, and the pen's angle */
  const thick = (/** @type {number} */ tx, /** @type {number} */ ty, /** @type {string} */ flag, /** @type {number} */ k) => {
    if (flag === 'f') return Math.max(1, Math.round(th * 0.55));
    let q = Math.max(0, Math.min(1, Math.abs(ty) + 2 * stress * tx * ty));
    if (Number.isFinite(k)) q = k; else if (flag) q += ((flag === 'k' ? 1 : 0) - q) * pen;
    return th + (sw - th) * q;
  };
  const upright = (/** @type {number} */ dx, /** @type {number} */ dy) => Math.abs(dy) * 1.7 >= Math.abs(dx);
  /** whole px a slanting line is wide in every row (or, a shallow one, in every column) */
  const across = (/** @type {number} */ dx, /** @type {number} */ dy, /** @type {Stroke} */ s, /** @type {number} */ k) => {
    const l = Math.hypot(dx, dy) || 1, w = thick(dx / l, dy / l, s.flag, k), c = upright(dx, dy) ? Math.abs(dy) / l : Math.abs(dx) / l;
    // as wide in a row as the line moves from one row to the next, or a thin one falls apart into dots
    const least = upright(dx, dy) ? Math.ceil(Math.abs(dx) / Math.max(1e-6, Math.abs(dy)) - 0.05) : 1;
    return Math.max(1, least, Math.round(w / c * (c > 0.995 ? 1 : 0.97)));
  };
  // a stem or a point in the middle: the width is odd or even as its own px are
  if (!o.box || o.box[0] > 2) for (const s of strokes) {
    if (s.dot) { if (s.nodes[0].x === 0.5 && strokes.length < 4) { if ((W - dotSize(sw, ends)) & 1) W++; break; } continue; }
    const i = s.nodes.findIndex((n, q) => n.x === 0.5 && ((q > 0 && n.how === 'L') || s.nodes[q + 1]?.how === 'L'));
    if (i < 0) continue;
    const a = s.nodes[i], b = s.nodes[i + 1]?.how === 'L' ? s.nodes[i + 1] : s.nodes[i - 1], dy = (b.y - a.y) * zone;
    if (Math.abs(dy) < 1e-6) continue;
    for (let t = 0, wide = sw; t < 6; t++) { wide = across((b.x - a.x) * (W - wide), dy, s, a.k); if (t > 2 && (W - wide) & 1) { W++; t = 1; if (W > 4 * H) break; } }
    break;
  }
  W = Math.max(1, W);
  const aspect = W / Math.max(1, form.w * H);
  const mx = (/** @type {number} */ x, /** @type {number} */ hx) => hx + x * (W - 2 * hx);
  /** a whole px, the same from the left as from the right of `span` */
  const snap = (/** @type {number} */ v, /** @type {number} */ span) => (v * 2 <= span ? Math.round(v) : span - Math.round(span - v));
  const my = (/** @type {number} */ y, /** @type {number} */ hy) => (y < 0 && low ? top + hy + y * top : y > 1 ? top + zone - hy + (y - 1) * M.desc : top + hy + y * (zone - 2 * hy));

  // ---- 2: pieces with flesh
  /** @type {Piece[]} */ const pieces = [];
  /** @type {{ pts: number[], closed: boolean, w: number }[]} */ const lines = [];
  let from = 0;                                           // px of stroke before this one: u goes on from stroke to stroke
  strokes.forEach((s, si) => {
    const s0 = from, first = pieces.length;
    if (s.dot) pieces.push(dotPiece(s, si));
    else {
      const parts = splitCorners(s).map((p) => room(p, s));
      for (const p of parts) pieces.push(flesh(p, s, si, p === parts[0], p === parts[parts.length - 1]));
      lines.push(penLine(s, parts));
    }
    for (let i = first; i < pieces.length; i++) { pieces[i].u0 = from; from += pieces[i].length; }
    for (let i = first; i < pieces.length; i++) { pieces[i].s0 = s0; pieces[i].slen = from - s0; }
  });

  /** @param {Stroke} s @param {number} si @returns {Piece} */
  function dotPiece(s, si) {
    const n = s.nodes[0], full = dotSize(sw, ends), d = low && n.y < 0 && !o.box ? Math.max(1, Math.min(full, full - 2 * Math.ceil((full - (top - Math.max(1, Math.round(M.open * 0.7)))) / 2))) : full, hx = d / 2, cx = Math.round(mx(n.x, hx) - hx) + hx;
    let cy = my(n.y, hx);
    cy = Math.round(cy - hx) + hx;
    if (low && n.y < 0 && !o.box) cy = Math.max(hx, Math.min(top - Math.max(1, Math.round(M.open * 0.8)) - hx, cy));
    /** @type {Contour} */ let c;
    const tail = s.dot === '.' ? 0 : Math.max(1, Math.round(d * 0.9)), flip = s.dot === '`' ? -1 : 1;
    if (ends === 'round' || corner === 'round') c = ringOf(cx, cy, hx, hx, 0.58);
    else if (ends === 'brush' || ends === 'flared' || ends === 'serif') c = d < 4 ? boxOf(cx - hx, cy - hx, d, d) : ringOf(cx, cy, hx, hx, ends === 'serif' ? 0.58 : 0.3);
    else c = boxOf(cx - hx, cy - hx, d, d);
    const P = blankPiece(si, [cx - hx, cy, cx + hx, cy], hx), more = [c];
    if (tail) {
      const t = newContour();
      point(t, cx + hx * flip, cy - (flip > 0 ? 0 : 0), true, true); point(t, cx + hx * flip, cy + hx * flip, true, true); point(t, cx + (hx - Math.max(1, d * 0.45)) * flip, cy + (hx + tail) * flip, true, true);
      point(t, cx + (hx - Math.max(1.6, d * 0.8)) * flip, cy + (hx + tail) * flip, true, true); point(t, cx, cy + hx * flip * 0.6, true, true);
      more.push(t);
    }
    P.contours = more; P.length = d; P.dot = true;
    lines.push({ pts: [cx, cy], closed: false, w: d });
    return P;
  }

  /**
   * The free end of a bend (the upper end of an S, a C, a 3) is cut level, clear of its own bend and of what lies beyond.
   * Where there is no room for that the bend stops at its highest point and runs out level.
   * @param {Node[]} p @param {Stroke} s @returns {Node[]}
   */
  function room(p, s) {
    if (s.closed || p.length < 2 || o.box || form.join) return p;
    let out = p;
    for (const last of [0, 1]) {
      const n = last ? p[p.length - 1] : p[0], next = last ? p[p.length - 2] : p[1];
      if (!Number.isFinite(n.deg) || (last ? n.how !== 'a' || next.how !== 'h' : next.how !== 'h') || touches(n, s)) continue;
      const way = Math.sign(n.y - next.y), sick = thick(1, 0, s.flag, NaN), inner = my(next.y, sick / 2) + way * sick / 2, cap = ends === 'round' ? sw / 2 : 0;
      const lim = Number.isFinite(n.lim) ? my(n.lim, 0) - way * (sw / 2 + M.open) : top + zone / 2 - way * M.open * 0.6;
      const want = Math.round(way * Math.max(way * my(n.y, 0), way * (inner + way * (sw * 0.5 + cap * 0.6))));
      if (out === p) out = p.slice();
      const e = { ...n };
      e.pen = way * want + cap <= way * lim ? want - way * th * 0.5 : NaN;       // the pen stops short of the cut
      if (way * want + cap <= way * lim) e.y = want > top + zone ? 1 + (want - top - zone) / M.desc : want < top && low && !o.box ? (want - top) / top : (want - top) / zone; else {
        e.y = next.y; e.deg = NaN;
        if (last) e.how = 'L'; else out[1] = { ...next, how: 'L' };
      }
      out[last ? p.length - 1 : 0] = e;
    }
    return out;
  }

  /** the pen's own way through a stroke, half a thickness inside the box @param {Stroke} s @param {Node[][]} parts */
  function penLine(s, parts) {
    const at = (/** @type {Node} */ n) => shake(n, mx(n.x, sw / 2), n.pen !== undefined && Number.isFinite(n.pen) ? n.pen : my(n.y, th / 2));
    /** @type {number[]} */ const pts = [];
    for (const p of parts) {
      const P = p.map(at), T = headings(p, P);
      if (!pts.length) pts.push(P[0][0], P[0][1]);
      for (let i = 1; i < p.length; i++) { if (p[i].how === 'L') { const n = Math.max(1, Math.round(Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]) / 2)); for (let q = 1; q <= n; q++) pts.push(P[i - 1][0] + (P[i][0] - P[i - 1][0]) * q / n, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * q / n); } else bend(pts, P[i - 1], T[i - 1], P[i], T[i], K); }
    }
    return { pts, closed: s.closed, w: thick(0, 1, s.flag, NaN) };
  }

  /** @param {Node} n @param {number} x @param {number} y */
  function shake(n, x, y) {
    if (!wob) return [x, y];
    const a = Math.round(n.x * 97), b = Math.round(n.y * 97);
    return [x + (hash2(a, b, seed + 31) - 0.5) * 2 * wob, y + (hash2(a, b, seed + 32) - 0.5) * 2 * wob];
  }

  /** the unit heading at every node of a smooth run @param {Node[]} p @param {number[][]} P */
  function headings(p, P) {
    const n = p.length;
    /** @type {number[][]} */ const T = [];
    const line = (/** @type {number} */ i) => { const dx = P[i + 1][0] - P[i][0], dy = P[i + 1][1] - P[i][1], l = Math.hypot(dx, dy) || 1; return [dx / l, dy / l]; };
    for (let i = 0; i < n; i++) {
      const c = p[i], before = i > 0 ? p[i].how : '';
      if (before === 'h') T.push([Math.sign(P[i][0] - P[i - 1][0]) || 1, 0]);
      else if (before === 'v') T.push([0, Math.sign(P[i][1] - P[i - 1][1]) || 1]);
      else if (before === 'L') T.push(line(i - 1));
      else if (before === 's') T.push(i + 1 < n ? line(i) : line(i - 1));
      else if (Number.isFinite(c.deg) && (i === 0 || before === 'a')) { const a = c.deg * D2R, x = Math.cos(a) * aspect, y = Math.sin(a), l = Math.hypot(x, y) || 1; T.push([x / l, y / l]); }
      else T.push(line(Math.min(i, n - 2)));
    }
    return T;
  }

  /** @param {Node[]} p a smooth run of nodes @param {Stroke} s @param {number} si @param {boolean} head it begins the stroke @param {boolean} tail it ends it @returns {Piece} */
  function flesh(p, s, si, head, tail) {
    const n = p.length, closed = s.closed, solo = n === 2 && p[1].how === 'L';
    let P = p.map((c) => [mx(c.x, sw / 2), my(c.y, th / 2)]), T = headings(p, P);
    const h = new Float64Array(n), e0 = closed ? 'none' : endOf(p[0], p[1], s, head && !s.bare0), e1 = closed ? 'none' : endOf(p[n - 1], p[n - 2], s, tail && !s.bare1);
    for (let pass = 0; pass < 3; pass++) {
      P = p.map((c, i) => {
        const [tx, ty] = T[i], end = !closed && (i === 0 || i === n - 1), e = i === 0 ? e0 : e1, level = Math.abs(ty) < 0.02, plumb = Math.abs(tx) < 0.02;
        let hx, hy;
        if (solo && !level && !plumb) {
          const dx = P[1][0] - P[0][0], dy = P[1][1] - P[0][1], w = across(dx, dy, s, c.k), l = Math.hypot(dx, dy) || 1, up = upright(dx, dy);
          h[i] = w * (up ? Math.abs(dy) : Math.abs(dx)) / l / 2;
          if (e === 'round') hx = hy = h[i]; else { hx = up ? w / 2 : 0; hy = up ? 0 : w / 2; }
        } else {
          const w = thick(tx, ty, s.flag, c.k), up = upright(tx, ty);
          h[i] = level ? Math.max(1, Math.round(w)) / 2 : plumb ? Math.max(1, Math.round(w)) / 2 : w / 2;
          if (end && e === 'round') hx = hy = h[i];
          else if (end) { hx = up ? h[i] / Math.max(0.3, Math.abs(ty)) : 0; hy = up ? 0 : h[i] / Math.max(0.3, Math.abs(tx)); } else { hx = h[i] * Math.abs(ty); hy = h[i] * Math.abs(tx); }
        }
        let [x, y] = shake(c, mx(c.x, hx), my(c.y, hy));
        if (plumb) { x = snap(x - h[i], W - 2 * h[i]) + h[i]; y = end && e !== 'round' ? Math.round(y) : Math.round((y - (end ? h[i] : 0)) * 2) / 2 + (end ? h[i] : 0); }
        else if (level) { y = Math.round(y - h[i]) + h[i]; x = end && e !== 'round' ? Math.round(x) : Math.round((x - (end ? h[i] : 0)) * 2) / 2 + (end ? h[i] : 0); }
        else if (solo && e !== 'round') { if (upright(tx, ty)) { x = snap(x - hx, W - 2 * hx) + hx; y = Math.round(y); } else { y = Math.round(y - hy) + hy; x = Math.round(x); } }
        return [x, y];
      });
      if (!closed) for (let i = 1; i < n; i++) loosen(p, P, T, h, i);
      T = headings(p, P);
    }
    // how far each side of the line lies at each node; [left x, y, right x, y]
    const O = P.map((_, i) => {
      const [tx, ty] = T[i], end = !closed && (i === 0 || i === n - 1), e = i === 0 ? e0 : e1;
      if (end && e !== 'round' && e !== 'brush') {
        if (upright(tx, ty)) { const w = solo ? across(P[1][0] - P[0][0], P[1][1] - P[0][1], s, p[i].k) / 2 : h[i] / Math.max(0.3, Math.abs(ty)), q = Math.sign(ty) * w; return [q, 0, -q, 0]; }
        const w = solo && Math.abs(ty) > 0.02 ? across(P[1][0] - P[0][0], P[1][1] - P[0][1], s, p[i].k) / 2 : h[i] / Math.max(0.3, Math.abs(tx)), q = -Math.sign(tx) * w; return [0, q, 0, -q];
      }
      const a = [ty * h[i], -tx * h[i], -ty * h[i], tx * h[i]];
      if (end && e === 'brush') {                          // cut along the edge of the pen, not square
        const pa = -(st.angle ?? 35) * D2R, cx = Math.cos(pa), cy = Math.sin(pa), cr = tx * cy - ty * cx, q = Math.max(-0.7, Math.min(0.7, Math.abs(cr) < 0.15 ? 0 : (tx * cx + ty * cy) / cr));
        a[0] -= tx * h[i] * q; a[1] -= ty * h[i] * q; a[2] += tx * h[i] * q; a[3] += ty * h[i] * q;
      }
      // the pen's angle turns the inside of a bowl: thin at its upper left and lower right
      if (!solo && stress && sw > th && (Math.abs(ty) < 0.02 || Math.abs(tx) < 0.02) && p[i].how !== 'L' && !end) {
        const A = P[(i - 1 + n) % n], B = P[closed && i === n - 1 ? 1 : Math.min(n - 1, i + 1)], turn = Math.sign((P[i][0] - A[0]) * (B[1] - P[i][1]) - (P[i][1] - A[1]) * (B[0] - P[i][0]));
        const d = Math.round(stress * (sw - th) * 2) / 2, q = turn > 0 ? 2 : 0;
        if (Math.abs(ty) < 0.02) a[q] += a[q + 1] > 0 ? -d : d; else a[q + 1] += a[q] < 0 ? d : -d;
      }
      return a;
    });
    const Q = blankPiece(si, [], Math.max(...h));
    // the middle line, for u and v
    Q.pts.push(P[0][0], P[0][1]); Q.half.push(h[0]);
    for (let i = 1; i < n; i++) {
      const at = Q.pts.length >> 1;
      if (p[i].how === 'L') { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]), m = Math.max(1, Math.round(l / 3)); for (let q = 1; q <= m; q++) Q.pts.push(P[i - 1][0] + (P[i][0] - P[i - 1][0]) * q / m, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * q / m); } else bend(Q.pts, P[i - 1], T[i - 1], P[i], T[i], K);
      for (let q = at, m = Q.pts.length >> 1; q < m; q++) Q.half.push(h[i - 1] + (h[i] - h[i - 1]) * (q - at + 1) / (m - at));
    }
    for (let i = 1; i < Q.half.length; i++) Q.length += Math.hypot(Q.pts[i * 2] - Q.pts[i * 2 - 2], Q.pts[i * 2 + 1] - Q.pts[i * 2 - 1]);
    Q.closed = closed; Q.free0 = e0; Q.free1 = e1;
    // the two edges
    const F0 = flare(e0, 0), F1 = flare(e1, n - 1);
    /** @param {number} i a node of the run @param {number} side 0 left, 2 right */
    const pt = (i, side) => [P[i][0] + O[i][side], P[i][1] + O[i][side + 1]];
    /** @param {Contour} c @param {number} side */
    const forth = (c, side) => {
      for (let i = 1; i < n; i++) {
        const a = pt(i - 1, side), b = pt(i, side);
        if (p[i].how !== 'L') {
          const f0 = i === 1 && F0 ? shift(a, 0, side, F0) : a, f1 = i === n - 1 && F1 ? shift(b, n - 1, side, F1) : b;
          if (i === 1 && F0) { c.x[c.x.length - 1] = f0[0]; c.y[c.y.length - 1] = f0[1]; }
          curve(c, f0, T[i - 1], f1, T[i], K, i === n - 1 && !closed, middle(P[i - 1], T[i - 1], P[i], T[i]));
          continue;
        }
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
        if (i === 1 && F0) {
          const d = Math.min(l * 0.48, F0.len), g = shift(a, 0, side, F0), at = [a[0] + ux * d, a[1] + uy * d];
          c.x[c.x.length - 1] = g[0]; c.y[c.y.length - 1] = g[1];
          if (g[0] !== a[0] || g[1] !== a[1]) quad(c, g, [a[0] + ux * d * 0.3, a[1] + uy * d * 0.3], at);
        }
        if (i === n - 1 && F1) {
          const d = Math.min(l * 0.48, F1.len), g = shift(b, n - 1, side, F1);
          if (g[0] !== b[0] || g[1] !== b[1]) { point(c, b[0] - ux * d, b[1] - uy * d, false, true); quad(c, [b[0] - ux * d, b[1] - uy * d], [b[0] - ux * d * 0.3, b[1] - uy * d * 0.3], g); c.c[c.c.length - 1] = 1; continue; }
        }
        point(c, b[0], b[1], i === n - 1 && !closed, true);
      }
    };
    /** a point of an end pushed outward @param {number[]} a @param {number} i @param {number} side @param {{ by: number, one: number }} F */
    const shift = (a, i, side, F) => {
      const x = O[i][side], y = O[i][side + 1], l = Math.hypot(x, y) || 1;
      // a bar on the cap line or the base line keeps that edge: it opens to the inside only
      if (F.one && Math.abs(y) > Math.abs(x) && Math.sign(y) === F.one) return a;
      return [a[0] + (x / l) * F.by, a[1] + (y / l) * F.by];
    };
    /** @param {string} e @param {number} i */
    function flare(e, i) {
      if (e !== 'flared' && e !== 'beak') return null;
      const level = Math.abs(T[i][1]) < 0.4, y = p[i].y, one = level ? (y <= 0.04 ? -1 : y >= 0.96 ? 1 : 0) : 0;
      const by = e === 'beak' ? Math.round(level ? Math.max(1, sw * 0.45) : sw * 0.2) : Math.round(sw * (level ? 0.3 : 0.24));
      return by > 0 ? { by, one, len: Math.max(2, level ? by * 1.7 : ends === 'flared' ? H * 0.42 : sw * 1.2) } : null;
    }
    if (closed) {
      for (const side of [0, 2]) { const c = newContour(), a = pt(0, side); point(c, a[0], a[1], false, false); forth(c, side); drop(c); if (side) reverse(c); Q.contours.push(c); }
    } else {
      const c = newContour(), a = pt(0, 0), back = newContour(), b = pt(0, 2);
      point(c, a[0], a[1], e0 !== 'round', true); forth(c, 0);
      point(back, b[0], b[1], e0 !== 'round', true); forth(back, 2);
      if (e1 === 'round') { c.c[c.c.length - 1] = 0; back.c[back.c.length - 1] = 0; const l = back.x.length - 1; capOf(c, P[n - 1], T[n - 1], h[n - 1], [back.x[l], back.y[l]], 1); }
      reverse(back);
      const skip = e1 === 'round' ? 1 : 0;
      for (let q = skip; q < back.x.length; q++) point(c, back.x[q], back.y[q], !!back.c[q], q === 0 ? true : !!back.l[q]);
      if (e0 === 'round') { capOf(c, P[0], T[0], h[0], [a[0], a[1]], -1); drop(c); } else c.l[0] = 1;
      const r = corner === 'sharp' || ends === 'round' ? 0 : Math.max(sw >= 3 ? 2 : 0, Math.round(sw * 0.3));
      Q.contours.push(r > 1 ? cutCorners(c, r, corner === 'round') : c);
      feet(Q, p, P, T, O, e0, e1);
    }
    if (s.cut) Q.cut = { side: s.cut, x: s.cut === '<' ? Math.round(mx(s.cutX, sw / 2) + sw / 2) : Math.round(mx(s.cutX, sw / 2) - sw / 2) };
    return Q;
  }

  /**
   * A bend needs room for its inside: where the flesh is thicker than the bend is wide or tall, its end moves along the straight
   * line that goes on from there (a hook at the top of an f, the foot of a t).
   * @param {Node[]} p @param {number[][]} P @param {number[][]} T @param {Float64Array} h @param {number} i
   */
  function loosen(p, P, T, h, i) {
    if (p[i].how === 'L') return;
    const a = i - 1, level = Math.abs(T[a][1]) < 0.02, plumb = Math.abs(T[a][0]) < 0.02, level1 = Math.abs(T[i][1]) < 0.02, plumb1 = Math.abs(T[i][0]) < 0.02;
    if (!(level && plumb1) && !(plumb && level1)) return;
    const L = level ? a : i, U = level ? i : a, wy = Math.ceil(h[L] + Math.max(1, sw * 0.3)), wx = Math.ceil(h[U] + Math.max(1, sw * 0.2));
    const on = (/** @type {number} */ q) => (q === i ? i < p.length - 1 && p[i + 1].how === 'L' : a > 0 && p[a].how === 'L');
    const dy = P[U][1] - P[L][1], dx = P[L][0] - P[U][0];
    if (Math.abs(dy) < wy && on(U)) P[U][1] = P[L][1] + (Math.sign(dy) || 1) * wy;
    if (Math.abs(dx) < wx && on(L)) P[L][0] = P[U][0] + (Math.sign(dx) || 1) * wx;
  }

  /** serifs and slabs under a stem's end, a block on a bar's */
  function feet(/** @type {Piece} */ Q, /** @type {Node[]} */ p, /** @type {number[][]} */ P, /** @type {number[][]} */ T, /** @type {number[][]} */ O, /** @type {string} */ e0, /** @type {string} */ e1) {
    const side = Math.ceil(stems) - 1;                    // stems beside this one
    for (const [i, e] of /** @type {[number, string][]} */ ([[0, e0], [p.length - 1, e1]])) {
      if (e !== 'foot') continue;
      const slab = ends === 'slab', way = Math.sign(i ? T[i][1] : -T[i][1]), left = Math.min(P[i][0] + O[i][0], P[i][0] + O[i][2]), right = Math.max(P[i][0] + O[i][0], P[i][0] + O[i][2]), y = P[i][1];
      if (!way) {                                        // a bar's end: a block that hangs from it or stands on it
        const bw = Math.max(1, Math.round(sw * 0.62)), by = Math.max(0, Math.min(Math.round(sw * 0.5), Math.floor(((zone - 3 * th) / 2 - Math.max(M.open, 2)) / 2))), dir = Math.sign(T[i][0]) * (i ? 1 : -1), x1 = P[i][0], x0 = x1 - dir * bw, t = Math.abs(O[i][1]);
        const up = p[i].y >= 0.04 ? by : 0, dn = p[i].y <= 0.96 ? by : 0;
        Q.contours.push(boxOf(Math.min(x0, x1), y - t - (p[i].y >= 0.96 || up && dn ? up : 0), bw, 2 * t + (p[i].y <= 0.04 ? dn : p[i].y >= 0.96 ? up : up + dn)));
        continue;
      }
      const ov = Math.max(1, Math.round(sw * (slab ? 0.42 : 0.4)));
      const ft = slab ? Math.max(1, Math.min(th, Math.round(sw * 0.6))) : Math.max(1, Math.round(sw * 0.2)), br = slab ? 0 : Math.round(sw * 0.45);
      // two feet side by side leave a counter's least width between them
      const free = (/** @type {number} */ d) => Math.max(0, Math.min(ov, Math.floor((d - Math.max(2, M.open)) / 2))), next = (W - sw) / Math.max(1, side) - (right - left + sw) / 2;
      const inL = side > 0 && form.w > 0.45 && p[i].x > 0.1 ? free(side === 1 ? 2 * left - W : next) : ov, inR = side > 0 && form.w > 0.45 && p[i].x < 0.9 ? free(side === 1 ? W - 2 * right : next) : ov;
      const lead = low && way < 0 && p[i].x < 0.6 && (!slab || Math.abs(T[i][0]) < 0.02), l = inL, r = lead ? 0 : inR;   // a small letter's stem starts with a flag to the left
      const c = newContour(), t = -way, x0 = left - l, x1 = right + r;
      // clockwise from the outer left corner on the line
      point(c, x0, y, true, true); point(c, x0, y + t * ft, true, true);
      if (br > 0 && l > 0) curve(c, [x0, y + t * ft], [1, 0], [left, y + t * (ft + br)], [0, t], 0.5, true); else point(c, left, y + t * ft, true, true);
      point(c, right, br > 0 ? y + t * (ft + (r > 0 ? br : 0)) : y + t * ft, true, true);
      if (br > 0 && r > 0) curve(c, [right, y + t * (ft + br)], [0, -t], [x1, y + t * ft], [1, 0], 0.5, true); else point(c, x1, y + t * ft, true, true);
      point(c, x1, y, true, true);
      c.l[0] = 1;
      Q.contours.push(c);
    }
  }

  /**
   * What the style does with an end of a stroke: 'round', 'flared', 'beak', 'foot', 'brush', or 'flat' (a joint, or a plain cut).
   * @param {Node} n @param {Node} m the node before it @param {Stroke} s @param {boolean} own an end of the whole stroke, not a corner of it
   */
  function endOf(n, m, s, own) {
    const edge = n.x <= 0.001 || n.x >= 0.999 || n.y <= 0 || n.y === 1 || n.y >= 2, straight = n.how === 'L' || m.how === 'L' || (n.how === 'M' && s.nodes.length === 2 && !Number.isFinite(n.deg));
    const plumb = Math.abs(n.x - m.x) < 1e-6, level = Math.abs(n.y - m.y) < 1e-6, line = n.y === 0 || n.y === 1 || n.y === -1 || n.y === 2;
    const free = own && (!touches(n, s) || (plumb && line && !touches(n, s, true)));
    if (ends === 'round') return free || (edge && straight) ? 'round' : 'flat';
    if (!free || ends === 'flat') return 'flat';
    if (ends === 'flared' || ends === 'brush') return ends;
    if (ends === 'serif') return straight && !level && line ? 'foot' : 'beak';
    return straight && (line || level) && n.pen === undefined ? 'foot' : 'flat';
  }
  /** does this end lie on another stroke? `mid`: between that stroke's own ends @param {Node} n @param {Stroke} s @param {boolean} [mid] */
  function touches(n, s, mid = false) {
    for (const q of strokes) {
      if (q === s || q.dot) continue;
      for (let i = 1; i < q.nodes.length; i++) {
        const a = q.nodes[i - 1], b = q.nodes[i], dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((n.x - a.x) * dx + (n.y - a.y) * dy) / l)), d = Math.hypot(n.x - a.x - dx * t, n.y - a.y - dy * t);
        const tol = b.how === 'L' ? 0.05 : 0.1;
        if (d < tol && (!mid || (b.how === 'L' && t > 0.1 && t < 0.9))) return true;
      }
    }
    return false;
  }

  // ---- 3: px
  const tan = M.tan, base = H, warp = o.warp ?? null, [shiftX, shiftY] = o.shift ?? [0, 0];
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  const out = [0, 0], place = (/** @type {number} */ x, /** @type {number} */ y) => {
    if (tan) x += (base - y) * tan;
    x += shiftX; y += shiftY;
    if (warp) { warp(x, y, out); return; }
    out[0] = x; out[1] = y;
  };
  for (const p of pieces) for (const c of p.contours) {
    if (warp && o.bent) finer(c);
    for (let i = 0; i < c.x.length; i++) {
      place(c.x[i], c.y[i]);
      const x = c.x[i] = out[0], y = c.y[i] = out[1];
      if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
    }
  }
  for (const p of pieces) for (let i = 0; i < p.pts.length; i += 2) { place(p.pts[i], p.pts[i + 1]); p.pts[i] = out[0]; p.pts[i + 1] = out[1]; }
  for (const l of lines) for (let i = 0; i < l.pts.length; i += 2) { place(l.pts[i], l.pts[i + 1]); l.pts[i] = out[0]; l.pts[i + 1] = out[1]; }
  if (!(bx1 > bx0)) { bx0 = by0 = 0; bx1 = by1 = 1; }
  const X0 = Math.floor(bx0) - 2, Y0 = Math.floor(by0) - 2, w = Math.ceil(bx1) + 2 - X0, hh = Math.ceil(by1) + 2 - Y0, N = w * hh;
  const all = blankInk(X0, Y0, w, hh), D = new Float32Array(N).fill(9), acc = new Float32Array((w + 1) * hh);
  const held = new Uint8Array(N), he0 = { v: new Float32Array((w + 1) * hh), h: new Float32Array(w * (hh + 1)) }, span = (/** @type {Contour} */ c) => Math.max(...c.x) - Math.min(...c.x) + Math.max(...c.y) - Math.min(...c.y);
  /** @type {OwnInk[]} */ const own = [];
  pieces.forEach((p, pi) => {
    const I = blankInk(X0, Y0, w, hh), mine = I.m, ve = new Float32Array((w + 1) * hh), he = new Float32Array(w * (hh + 1));
    ve.fill(NaN); he.fill(NaN);
    for (const c of p.contours) {
      acc.fill(0);
      stairs(c, X0, Y0, w, hh, acc, ve, he);
      // a ring has two lines, one inside the other: what both hold is open
      for (let j = 0; j < hh; j++) { let s = 0; for (let i = 0; i < w; i++) { s += acc[j * (w + 1) + i]; if (s > 0.25 || s < -0.25) mine[j * w + i] = p.closed ? mine[j * w + i] ^ 1 : 1; } }
    }
    // … and it stays closed where its pen is thinnest
    if (p.closed) { for (let q = 0; q < N; q++) held[q] = 0; acc.fill(0); let far = 0; for (const c of p.contours) { const a = span(c); if (a > far) { far = a; acc.fill(0); stairs(c, X0, Y0, w, hh, acc, he0.v, he0.h); } }
      for (let j = 0; j < hh; j++) { let s = 0; for (let i = 0; i < w; i++) { s += acc[j * (w + 1) + i]; if (s > 0.25 || s < -0.25) held[j * w + i] = 1; } }
      for (let q = 0; q < N; q++) if (held[q] && !(held[q - 1] && held[q + 1] && held[q - w] && held[q + w])) mine[q] = 1; else if (!held[q]) mine[q] = 0; }
    // a hairline never breaks: the px under its middle are its own, up to half a px from its ends
    else if (!p.dot && Math.min(...p.half) <= 1.2) {
      const n = p.half.length, len = [0];
      for (let i = 1; i < n; i++) len.push(len[i - 1] + Math.hypot(p.pts[i * 2] - p.pts[i * 2 - 2], p.pts[i * 2 + 1] - p.pts[i * 2 - 1]));
      for (let i = 1, d = 0.5; i < n; i++) for (; d <= len[i] && d <= len[n - 1] - 0.5; d += 0.5) {
        if (p.half[i] > 1.2) continue;
        const t = (d - len[i - 1]) / Math.max(1e-6, len[i] - len[i - 1]), x = Math.floor(p.pts[i * 2 - 2] + (p.pts[i * 2] - p.pts[i * 2 - 2]) * t + 1e-6), y = Math.floor(p.pts[i * 2 - 1] + (p.pts[i * 2 + 1] - p.pts[i * 2 - 1]) * t + 1e-6);
        mine[(y - Y0) * w + x - X0] = 1;
      }
    }
    if (p.cut) for (let j = 0; j < hh; j++) { place(p.cut.x, j + Y0 + 0.5); const cx = Math.round(out[0]) - X0; for (let i = 0; i < w; i++) if (p.cut.side === '<' ? i >= cx : i < cx) mine[j * w + i] = 0; }
    along(p, I, pi + 1);
    // which way its edge runs, where it has one; the whole letter's edge is made of these
    for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) {
      const q = j * w + i, r = q + j;
      if (!mine[q]) continue;
      if (!(i && mine[q - 1])) all.VE[r] = I.VE[r] = ve[r];
      if (!(i < w - 1 && mine[q + 1])) all.VE[r + 1] = I.VE[r + 1] = ve[r + 1];
      if (!(j && mine[q - w])) all.HE[q] = I.HE[q] = he[q];
      if (!(j < hh - 1 && mine[q + w])) all.HE[q + w] = I.HE[q + w] = he[q + w];
    }
    own.push(Object.assign(I, { u0: p.u0, len: p.length, stroke: p.stroke, s0: p.s0, slen: p.slen }));
  });

  /** u, v of a piece's px, and whose px it is where strokes cross: the one whose middle is nearer @param {Piece} p @param {Ink} I @param {number} id */
  function along(p, I, id) {
    const C = p.pts, n = C.length >> 1, len = [0];
    for (let i = 1; i < n; i++) len.push(len[i - 1] + Math.hypot(C[i * 2] - C[i * 2 - 2], C[i * 2 + 1] - C[i * 2 - 1]));
    for (let j = 0; j < hh; j++) for (let i = 0; i < w; i++) {
      const q = j * w + i;
      if (!I.m[q]) continue;
      let best = Infinity, bu = 0, bv = 0, br = 1, ba = 0;
      const px = X0 + i + 0.5, py = Y0 + j + 0.5;
      for (let k = 1; k < n; k++) {
        const ax = C[k * 2 - 2], ay = C[k * 2 - 1], dx = C[k * 2] - ax, dy = C[k * 2 + 1] - ay, l2 = dx * dx + dy * dy || 1e-6;
        const t0 = ((px - ax) * dx + (py - ay) * dy) / l2, t = t0 < 0 ? 0 : t0 > 1 ? 1 : t0, ex = px - ax - dx * t, ey = py - ay - dy * t, d = ex * ex + ey * ey;
        if (d >= best) continue;
        best = d;
        const l = Math.sqrt(l2), open = !p.closed && ((k === 1 && t0 < 0) || (k === n - 1 && t0 > 1)) ? t0 : t;   // past an end the line goes on
        bu = len[k - 1] + l * open; bv = (dx * (py - ay) - dy * (px - ax)) / l; br = p.half[k - 1] + (p.half[k] - p.half[k - 1]) * t; ba = Math.atan2(dy, dx);
      }
      const f = Math.abs(bv) / Math.max(0.5, br);
      I.U[q] = bu; I.V[q] = bv; I.A[q] = ba; I.R[q] = br;
      if (f < D[q] - 1e-4 || !all.m[q]) { D[q] = f; all.U[q] = p.u0 + bu; all.V[q] = bv; all.A[q] = ba; all.R[q] = br; all.m[q] = id; }
    }
  }

  const joined = sw >= 4 && st.ends !== 'brush' && !wob;
  if (joined) dents(all, Math.round(sw * 0.7), sw < 10 ? 1 : Math.max(2, Math.round(sw / 7)));
  plug(all, form.holes ?? (o.box ? 9 : 0), Math.max(2, sw * sw * 0.4));
  if (joined) calm(all, Math.round(sw * 1.5));
  if (form.mirror && !(st.angle ?? 0) && !tan && !wob && !warp) mirror(all, own, W, shiftX);

  // the bridges of a stencil
  if ((st.gap ?? 0) > 0 && form.gap) {
    const g0 = Math.max(1, Math.round(sw * /** @type {number} */ (st.gap)));
    for (const [x, y0, y1] of form.gap) for (let j = 0; j < hh; j++) {
      const yy = j + Y0 + 0.5, a = my(y0, 0), b = my(y1, 0);
      if (yy < a || yy > b) continue;
      const g = x === 0.5 && (W - g0) & 1 ? (g0 > 1 ? g0 - 1 : g0 + 1) : g0, cx = Math.round(x * W - g / 2);
      place(cx, yy);
      const x0 = Math.round(out[0]) - X0;
      for (let i = Math.max(0, x0); i < Math.min(w, x0 + g); i++) { all.m[j * w + i] = 0; for (const s of own) s.m[j * w + i] = 0; }
    }
  }
  return { w: W, H, ink: all, own, lines, joints: jointsOf(pieces, sw), metrics: M };
}

/**
 * @typedef {{ x: number, y: number, w: number, h: number, m: Uint8Array, U: Float32Array, V: Float32Array, A: Float32Array, R: Float32Array, VE: Float32Array, HE: Float32Array }} Ink
 *   px of a letter or of one stroke, in a box at (x, y) from the letter's upper left: m the stroke's number · U px along the stroke · V px
 *   across it · A its heading · R its half thickness · VE, HE: which way the edge runs on the upright and the level sides of the px
 * @typedef {Ink & { u0: number, len: number, stroke: number, s0: number, slen: number }} OwnInk   one stroke, or a part of it between two corners: px of
 *   writing before it, its own length; the stroke it is of, where that one begins and how long it is
 * @typedef {{ w: number, H: number, ink: Ink, own: OwnInk[], lines: { pts: number[], closed: boolean, w: number }[], joints: number[][], metrics: ReturnType<typeof letterMetrics> }} Inked
 */
/** @param {number} x @param {number} y @param {number} w @param {number} h @returns {Ink} */
export function blankInk(x, y, w, h) {
  const n = w * h;
  return { x, y, w, h, m: new Uint8Array(n), U: new Float32Array(n), V: new Float32Array(n), A: new Float32Array(n), R: new Float32Array(n), VE: new Float32Array((w + 1) * h).fill(NaN), HE: new Float32Array(w * (h + 1)).fill(NaN) };
}
/** The right half made the left one's mirror image, px and edges. @param {Ink} I @param {OwnInk[]} own @param {number} W @param {number} x0 where its box begins */
function mirror(I, own, W, x0) {
  const { w, h, m } = I;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = I.x - x0 + i, k = W - 1 - x - I.x + x0, q = j * w + i;
    if (x * 2 + 1 < W) continue;
    const on = k >= 0 && k < w && m[j * w + k] !== 0;
    if (k >= 0 && k < w) {
      const a = I.VE[j * (w + 1) + k], b = I.HE[j * w + k];
      if (!Number.isNaN(a)) I.VE[q + j + 1] = Math.PI - a;
      if (!Number.isNaN(b)) I.HE[q] = Math.PI - b;
    }
    if (on === (m[q] !== 0)) continue;
    if (!on) { m[q] = 0; for (const s of own) s.m[q] = 0; continue; }
    const p = m[q - 1] ? q - 1 : m[q - w] ? q - w : m[q + w] ? q + w : q + 1;
    m[q] = m[p] || 1; I.U[q] = I.U[p]; I.V[q] = I.V[p]; I.A[q] = I.A[p]; I.R[q] = I.R[p] || 1;
    const s = own[m[q] - 1]; s.m[q] = 1; s.U[q] = s.U[p]; s.V[q] = s.V[p]; s.A[q] = s.A[p]; s.R[q] = s.R[p] || 1;
  }
}
/** how many counters are open: holes of 2 px and more @param {Ink} I */
function counters(I) {
  const { w, h, m } = I, n = w * h, seen = new Uint8Array(n);
  /** @type {number[]} */ const st = [];
  let holes = -1;                                          // the outside is the first one found
  for (let q0 = 0; q0 < n; q0++) {
    if (m[q0] || seen[q0]) continue;
    let size = 0;
    st.push(q0); seen[q0] = 1;
    while (st.length) {
      const q = /** @type {number} */ (st.pop()), x = q % w;
      size++;
      if (x && !m[q - 1] && !seen[q - 1]) { seen[q - 1] = 1; st.push(q - 1); }
      if (x < w - 1 && !m[q + 1] && !seen[q + 1]) { seen[q + 1] = 1; st.push(q + 1); }
      if (q >= w && !m[q - w] && !seen[q - w]) { seen[q - w] = 1; st.push(q - w); }
      if (q < n - w && !m[q + w] && !seen[q + w]) { seen[q + w] = 1; st.push(q + w); }
    }
    if (size > 1) holes++;
  }
  return holes;
}
/** Small holes left where strokes meet at a sharp angle are filled: all but the `keep` largest. @param {Ink} I @param {number} keep @param {number} most px of a hole that goes */
function plug(I, keep, most) {
  const { w, h, m } = I, n = w * h, seen = new Uint8Array(n);
  /** @type {number[][]} */ const holes = [];
  /** @type {number[]} */ const st = [];
  for (let q0 = 0; q0 < n; q0++) {
    if (m[q0] || seen[q0]) continue;
    /** @type {number[]} */ const hole = [];
    st.push(q0); seen[q0] = 1;
    while (st.length) {
      const q = /** @type {number} */ (st.pop()), x = q % w;
      hole.push(q);
      if (x && !m[q - 1] && !seen[q - 1]) { seen[q - 1] = 1; st.push(q - 1); }
      if (x < w - 1 && !m[q + 1] && !seen[q + 1]) { seen[q + 1] = 1; st.push(q + 1); }
      if (q >= w && !m[q - w] && !seen[q - w]) { seen[q - w] = 1; st.push(q - w); }
      if (q < n - w && !m[q + w] && !seen[q + w]) { seen[q + w] = 1; st.push(q + w); }
    }
    if (q0) holes.push(hole);                              // the first one is the outside
  }
  holes.sort((a, b) => b.length - a.length);
  holes.forEach((hole, i) => {
    if (hole.length > 1 && (i < keep || hole.length > most)) return;
    for (const q of hole) { const p = m[q - 1] ? q - 1 : m[q - w] ? q - w : m[q + 1] ? q + 1 : q + w; m[q] = m[p] || 1; I.U[q] = I.U[p]; I.V[q] = I.V[p]; I.A[q] = I.A[p]; I.R[q] = I.R[p] || 1; }
  });
}
/**
 * A shallow dent in a level edge, where two strokes end side by side (a bowl and the foot of its stem), is filled: at most `wide` px across and
 * `deep` px into the letter, ink at both ends, nothing further out near it (that would be the notch of a V or an m, which stays). Upright edges
 * are left alone: there it would be the waist of an 8.
 * @param {Ink} I @param {number} wide @param {number} deep
 */
function dents(I, wide, deep) {
  const { w, h, m } = I, ink = (/** @type {number} */ x, /** @type {number} */ y) => y >= 0 && y < h && m[y * w + x] !== 0;
  for (let j = 0; j < h; j++) for (const out of [-1, 1]) for (let i = 1; i < w - 1; i++) {
    if (ink(i, j) || !ink(i - 1, j)) continue;
    let e = i;
    while (e < w && !ink(e, j)) e++;
    let edge = e < w && e - i <= wide, floor = 0;
    for (let x = Math.max(0, i - 1 - wide), x1 = Math.min(w - 1, e + wide); edge && x <= x1; x++) edge = !ink(x, j + out);
    for (let d = 1; edge && !floor && d <= deep; d++) { floor = d; for (let x = i; x < e; x++) if (!ink(x, j - out * d)) floor = 0; }
    if (floor) for (let x = i; x < e; x++) for (let d = floor - 1; d >= 0; d--) {
      const q = (j - out * d) * w + x, p = q - out * w, side = out > 0 ? w : 0;
      if (m[q]) continue;
      m[q] = m[p]; I.U[q] = I.U[p]; I.V[q] = I.V[p]; I.A[q] = I.A[p]; I.R[q] = I.R[p]; I.HE[q + side] = I.HE[j * w + i - 1 + side];
    }
    i = e;
  }
}
/**
 * Where a bowl ends on a stem its edge runs through the stem's for some px. Within a straight row of edge px a curve turns one way only, so a
 * direction that leaves a value and comes back to it is not the letter's: it takes the value. @param {Ink} I @param {number} long px of edge, at most
 */
function calm(I, long) {
  const { w, h, m, VE, HE } = I, W = w + 1;
  /** @param {Float32Array} E @param {number} q @param {number} step @param {number} n edges in a row, `step` apart @param {(k: number) => number} side which side of the k-th has ink: -1, 1, 0 no edge */
  const run = (E, q, step, n, side) => {
    const like = (/** @type {number} */ a, /** @type {number} */ k) => Math.abs(Math.sin(E[q + k * step] - a)) < 0.02;        // as lines: up or down is one
    for (let k = 1; k < n - 1; k++) {
      const a = E[q + (k - 1) * step], s = side(k - 1);
      if (!s || Number.isNaN(a) || side(k) !== s || like(a, k)) continue;
      let e = k + 1;
      while (e < n && e - k <= long && side(e) === s && !like(a, e)) e++;
      if (e < n && e - k <= long && side(e) === s) while (k < e) E[q + k++ * step] = a;
    }
  };
  for (let c = 0; c <= w; c++) run(VE, c, W, h, (j) => (c < w && m[j * w + c] ? 1 : 0) - (c && m[j * w + c - 1] ? 1 : 0));
  for (let r = 0; r <= h; r++) run(HE, r * w, 1, w, (i) => (r < h && m[r * w + i] ? 1 : 0) - (r && m[(r - 1) * w + i] ? 1 : 0));
}
/** which points of a stroke's middle line lie at least half its thickness from its ends @param {Piece} p */
function inner(p) {
  const n = p.pts.length >> 1, len = [0];
  for (let i = 1; i < n; i++) len.push(len[i - 1] + Math.hypot(p.pts[i * 2] - p.pts[i * 2 - 2], p.pts[i * 2 + 1] - p.pts[i * 2 - 1]));
  return len.map((l, i) => p.closed || (l >= p.half[i] * 0.85 && len[n - 1] - l >= p.half[i] * 0.85));
}
/** where the strokes of a letter meet: ends that lie on another stroke, corners and crossings, one point each @param {Piece[]} P @param {number} sw */
function jointsOf(P, sw) {
  /** @type {number[][]} */ const J = [];
  const add = (/** @type {number} */ x, /** @type {number} */ y) => { const had = J.find((q) => Math.hypot(q[0] - x, q[1] - y) < sw * 0.9); if (!had) J.push([x, y]); };
  for (let a = 0; a < P.length; a++) for (let b = a + 1; b < P.length; b++) {
    const A = P[a], B = P[b], ma = A.pts.length >> 1, mb = B.pts.length >> 1;
    if (A.dot || B.dot) continue;
    let best = Infinity, x = 0, y = 0, r = 0;
    // the nearest places of the two middle lines, each kept half its thickness off its own ends: a nail there goes into both
    const inA = inner(A), inB = inner(B);
    for (let i = 0; i < ma; i++) for (let j = 0; j < mb; j++) {
      if (!inA[i] || !inB[j]) continue;
      const d = Math.hypot(A.pts[i * 2] - B.pts[j * 2], A.pts[i * 2 + 1] - B.pts[j * 2 + 1]);
      if (d < best) { best = d; x = (A.pts[i * 2] + B.pts[j * 2]) / 2; y = (A.pts[i * 2 + 1] + B.pts[j * 2 + 1]) / 2; r = A.half[i] + B.half[j]; }
    }
    if (best < r) add(x, y);
  }
  return J;
}

/** a dot is as odd or even as a stem, so it stands in its middle @param {number} sw @param {string} ends */
const dotSize = (sw, ends) => sw + (ends === 'flat' || ends === 'slab' ? 0 : 2 * Math.round(sw * 0.07));

/** a stroke cut into its smooth runs, at its corners @param {Stroke} s @returns {Node[][]} */
function splitCorners(s) {
  const N = s.nodes;
  /** @type {Node[][]} */ const parts = [];
  let run = [N[0]];
  for (let i = 1; i < N.length; i++) {
    run.push(N[i]);
    const next = N[i + 1];
    if (!next || next.how !== 'L' || N[i].how === 's') continue;
    const dx = next.x - N[i].x, dy = next.y - N[i].y, l = Math.hypot(dx, dy) || 1;
    let turn;
    if (N[i].how === 'L') { const ax = N[i].x - N[i - 1].x, ay = N[i].y - N[i - 1].y, m = Math.hypot(ax, ay) || 1; turn = (ax * dx + ay * dy) / m / l < 0.985; }
    else if (N[i].how === 'h') turn = Math.abs(dy) / l > 0.2;
    else if (N[i].how === 'v') turn = Math.abs(dx) / l > 0.2;
    else { const a = N[i].deg * D2R; turn = Math.cos(a) * dx / l + Math.sin(a) * dy / l < 0.85; }
    if (turn) { parts.push(run); run = [N[i]]; }
  }
  parts.push(run);
  return parts;
}

/**
 * @typedef {{ x: number[], y: number[], c: number[], l: number[] }} Contour   points; c: a corner here; l: the way to this point is a straight line
 * @typedef {{ stroke: number, dot: boolean, pts: number[], half: number[], length: number, u0: number, s0: number, slen: number, closed: boolean, r: number, free0: string, free1: string,
 *   contours: Contour[], cut: { side: string, x: number } | null }} Piece
 */
/** @returns {Contour} */
const newContour = () => ({ x: [], y: [], c: [], l: [] });
/** @param {Contour} c @param {number} x @param {number} y @param {boolean} corner @param {boolean} line */
function point(c, x, y, corner, line) { c.x.push(x); c.y.push(y); c.c.push(corner ? 1 : 0); c.l.push(line ? 1 : 0); }
/** the last point of a closed line is its first @param {Contour} c */
function drop(c) { c.l[0] = c.l[c.l.length - 1]; c.x.pop(); c.y.pop(); c.c.pop(); c.l.pop(); }
/** @param {Contour} c */
function reverse(c) { c.x.reverse(); c.y.reverse(); c.c.reverse(); const l = c.l.slice(), n = l.length; for (let i = 0; i < n; i++) c.l[i] = l[(n - i) % n]; }
/** @param {number} si @param {number[]} pts @param {number} r @returns {Piece} */
const blankPiece = (si, pts, r) => ({ stroke: si, dot: false, pts, half: pts.length ? [r, r] : [], length: 0, u0: 0, s0: 0, slen: 0, closed: false, r, free0: 'flat', free1: 'flat', contours: [], cut: null });
/** @param {number} x @param {number} y @param {number} w @param {number} h */
function boxOf(x, y, w, h) { const c = newContour(); point(c, x, y, true, true); point(c, x + w, y, true, true); point(c, x + w, y + h, true, true); point(c, x, y + h, true, true); return c; }
/** @param {number} cx @param {number} cy @param {number} rx @param {number} ry @param {number} k */
function ringOf(cx, cy, rx, ry, k) {
  const c = newContour(), P = [[cx, cy - ry], [cx + rx, cy], [cx, cy + ry], [cx - rx, cy]], T = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  point(c, P[0][0], P[0][1], false, false);
  for (let i = 0; i < 4; i++) curve(c, P[i], T[i], P[(i + 1) & 3], T[(i + 1) & 3], k, false);
  drop(c);
  return c;
}

/** how far the headings of a bend's two ends run until they meet, px from each end; null where they do not meet ahead */
function meet(/** @type {number[]} */ a, /** @type {number[]} */ ta, /** @type {number[]} */ b, /** @type {number[]} */ tb) {
  const dx = b[0] - a[0], dy = b[1] - a[1], cr = ta[0] * tb[1] - ta[1] * tb[0], l = 3 * Math.hypot(dx, dy);
  if (Math.abs(cr) < 0.05) return null;
  const s = (dx * tb[1] - dy * tb[0]) / cr, r = (ta[0] * dy - ta[1] * dx) / cr;
  return s > 0 && r > 0 && s < l && r < l ? [s, r] : null;
}
/**
 * The bend from a (heading ta) to b (heading tb) as points, its first one left out: its handles go k of the way to where the headings
 * meet. `line`: those of the stroke's middle line, for an edge whose own do not meet (both edges then bend alike, so the stroke keeps its thickness).
 */
function bend(/** @type {number[]} */ out, /** @type {number[]} */ a, /** @type {number[]} */ ta, /** @type {number[]} */ b, /** @type {number[]} */ tb, /** @type {number} */ k, /** @type {number[] | null} */ line = null) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), [s0, r0] = (line && line[2] ? line : meet(a, ta, b, tb)) ?? line ?? [l * 0.62, l * 0.62], n = Math.max(6, Math.min(48, Math.ceil(l / 1.5)));
  const ax = a[0] + ta[0] * s0 * k, ay = a[1] + ta[1] * s0 * k, bx = b[0] - tb[0] * r0 * k, by = b[1] - tb[1] * r0 * k;
  for (let i = 1; i <= n; i++) { const t = i / n, s = 1 - t; out.push(s * s * s * a[0] + 3 * s * s * t * ax + 3 * s * t * t * bx + t * t * t * b[0], s * s * s * a[1] + 3 * s * s * t * ay + 3 * s * t * t * by + t * t * t * b[1]); }
}
/** the handles of a stroke's middle line; third: 1 where its headings do not meet */
function middle(/** @type {number[]} */ a, /** @type {number[]} */ ta, /** @type {number[]} */ b, /** @type {number[]} */ tb) {
  const m = meet(a, ta, b, tb), l = Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.62;
  return m ? [m[0], m[1], 0] : [l, l, 1];
}
const BEND = /** @type {number[]} */ ([]);
/** @param {Contour} c @param {number[]} a @param {number[]} ta @param {number[]} b @param {number[]} tb @param {number} k @param {boolean} corner @param {number[] | null} [line] */
function curve(c, a, ta, b, tb, k, corner, line) {
  BEND.length = 0; bend(BEND, a, ta, b, tb, k, line);
  for (let i = 0; i < BEND.length; i += 2) point(c, BEND[i], BEND[i + 1], corner && i === BEND.length - 2, false);
}
/** @param {Contour} c @param {number[]} a @param {number[]} m @param {number[]} b */
function quad(c, a, m, b) { for (let i = 1; i <= 10; i++) { const t = i / 10, s = 1 - t; point(c, s * s * a[0] + 2 * s * t * m[0] + t * t * b[0], s * s * a[1] + 2 * s * t * m[1] + t * t * b[1], false, false); } }
/** a round cap: from where the contour is, round the end, to b */
function capOf(/** @type {Contour} */ c, /** @type {number[]} */ p, /** @type {number[]} */ t, /** @type {number} */ r, /** @type {number[]} */ b, /** @type {number} */ way) {
  const n = c.x.length - 1, a = [c.x[n], c.y[n]], tip = [p[0] + t[0] * r * way, p[1] + t[1] * r * way], d = [t[0] * way, t[1] * way], side = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(side[0], side[1]) || 1;
  side[0] /= l; side[1] /= l;
  curve(c, a, d, tip, side, 0.58, false); curve(c, tip, side, b, [-d[0], -d[1]], 0.58, false);
}
/** every corner cut off, or rounded, r px along both ways @param {Contour} c @param {number} r @param {boolean} round @returns {Contour} */
function cutCorners(c, r, round) {
  const n = c.x.length, o = newContour();
  const walk = (/** @type {number} */ i, /** @type {number} */ way) => {
    let left = r, x = c.x[i], y = c.y[i], k = i, line = 1;
    for (let q = 0; q < n; q++) {
      const j = (k + way + n) % n, dx = c.x[j] - x, dy = c.y[j] - y, l = Math.hypot(dx, dy);
      if (!c.l[way > 0 ? j : k]) line = 0;
      const lim = c.c[j] ? l / 2 : l;
      if (left <= lim || c.c[j]) { const t = l > 0 ? Math.min(left, lim) / l : 0; return { x: x + dx * t, y: y + dy * t, j, line }; }
      left -= l; x = c.x[j]; y = c.y[j]; k = j;
    }
    return { x, y, j: k, line };
  };
  for (let i = 0; i < n; i++) {
    if (!c.c[i]) { point(o, c.x[i], c.y[i], false, !!c.l[i]); continue; }
    const a = walk(i, -1), b = walk(i, 1);
    // points swallowed by the cut fall away
    while (o.x.length && !o.c[o.c.length - 1] && Math.hypot(o.x[o.x.length - 1] - c.x[i], o.y[o.y.length - 1] - c.y[i]) < Math.hypot(a.x - c.x[i], a.y - c.y[i])) { o.x.pop(); o.y.pop(); o.c.pop(); o.l.pop(); }
    point(o, a.x, a.y, !round, !!c.l[i]);
    if (round) quad(o, [a.x, a.y], [c.x[i], c.y[i]], [b.x, b.y]); else point(o, b.x, b.y, true, true);
    while (i + 1 < n && !c.c[i + 1] && Math.hypot(c.x[i + 1] - c.x[i], c.y[i + 1] - c.y[i]) < Math.hypot(b.x - c.x[i], b.y - c.y[i])) i++;
  }
  return o;
}
/** straight ways cut into short ones, for a warp that bends them @param {Contour} c */
function finer(c) {
  const n = c.x.length, o = newContour();
  for (let i = 0; i < n; i++) {
    const j = (i + n - 1) % n, dx = c.x[i] - c.x[j], dy = c.y[i] - c.y[j], k = c.l[i] ? Math.max(1, Math.ceil(Math.hypot(dx, dy) / 3)) : 1;
    for (let q = 1; q < k; q++) point(o, c.x[j] + dx * q / k, c.y[j] + dy * q / k, false, false);
    point(o, c.x[i], c.y[i], !!c.c[i], k === 1 && !!c.l[i]);
  }
  c.x = o.x; c.y = o.y; c.c = o.c; c.l = o.l;
}

/**
 * A contour as steps on the px grid: cut where it turns round, the cuts on whole px, even steps between them. Adds each
 * upright px of it to acc (the winding), and which way the edge runs there to ve and he.
 */
function stairs(/** @type {Contour} */ c, /** @type {number} */ X0, /** @type {number} */ Y0, /** @type {number} */ w, /** @type {number} */ h, /** @type {Float32Array} */ acc, /** @type {Float32Array} */ ve, /** @type {Float32Array} */ he) {
  // no point twice
  /** @type {number[]} */ const x = [], y = [], k = [], l = [];
  for (let i = 0; i < c.x.length; i++) {
    const n = x.length;
    if (n && Math.abs(c.x[i] - x[n - 1]) + Math.abs(c.y[i] - y[n - 1]) < 1e-4) { if (c.c[i]) k[n - 1] = 1; continue; }
    x.push(c.x[i]); y.push(c.y[i]); k.push(c.c[i]); l.push(c.l[i]);
  }
  while (x.length > 1 && Math.abs(x[0] - x[x.length - 1]) + Math.abs(y[0] - y[x.length - 1]) < 1e-4) { if (k[x.length - 1]) k[0] = 1; l[0] = l[x.length - 1]; x.pop(); y.pop(); k.pop(); l.pop(); }
  const n = x.length;
  if (n < 3) return;
  const sg = (/** @type {number} */ v) => (v > 1e-3 ? 1 : v < -1e-3 ? -1 : 0);
  // where it turns round, left to right or up to down; on a stretch that is dead level or upright there, in its middle
  const turns = new Uint8Array(n);
  for (const P of [x, y]) for (let i = 0; i < n; i++) {
    const a = sg(P[(i + 1) % n] - P[i]);
    if (!a) continue;
    let j = i + 1, b = 0;
    while (j < i + n && !(b = sg(P[(j + 1) % n] - P[j % n]))) j++;
    if (b === -a) turns[(i + 1 + ((j - i - 1) >> 1)) % n] = 1;
  }
  /** @type {number[]} */ const at = [], sx = [], sy = [];
  let bendWas = 0;
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n, ax = x[i] - x[a], ay = y[i] - y[a], bx = x[b] - x[i], by = y[b] - y[i], cr = ax * by - ay * bx;
    let cut = k[i] || l[i] !== l[b] || turns[i] || (l[i] && l[b] && Math.abs(cr) > 1e-3 * Math.hypot(ax, ay) * Math.hypot(bx, by));
    if (!l[i] && !l[b]) { const s = Math.abs(cr) > 1e-4 * Math.hypot(ax, ay) * Math.hypot(bx, by) ? Math.sign(cr) : 0; if (s && bendWas && s !== bendWas) cut = true; if (s) bendWas = s; } else bendWas = 0;
    if (!cut) continue;
    const la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1, level = !k[i] && Math.abs(ay / la + by / lb) < 0.3 && Math.abs(ay) / la < 0.3, plumb = !k[i] && Math.abs(ax / la + bx / lb) < 0.3 && Math.abs(ax) / la < 0.3;
    at.push(i);
    sx.push(level ? Math.round(x[i] * 2) / 2 : Math.round(x[i])); sy.push(plumb ? Math.round(y[i] * 2) / 2 : Math.round(y[i]));
  }
  const s = at.length;
  if (s < 2) return;
  for (let q = 0; q < s; q++) { const r = (q + 1) % s; section(x, y, at[q], at[r], n, sx[q], sy[q], sx[r], sy[r], !!l[(at[q] + 1) % n], X0, Y0, w, h, acc, ve, he); }
}

const HR = /** @type {number[]} */ ([]), VR = /** @type {number[]} */ ([]);
/** one stretch between two cuts */
function section(/** @type {number[]} */ x, /** @type {number[]} */ y, /** @type {number} */ i0, /** @type {number} */ i1, /** @type {number} */ n, /** @type {number} */ px, /** @type {number} */ py, /** @type {number} */ qx, /** @type {number} */ qy,
  /** @type {boolean} */ line, /** @type {number} */ X0, /** @type {number} */ Y0, /** @type {number} */ w, /** @type {number} */ h, /** @type {Float32Array} */ acc, /** @type {Float32Array} */ ve, /** @type {Float32Array} */ he) {
  const A = Math.abs(qx - px), B = Math.abs(qy - py), gx = Math.sign(qx - px) || 1, gy = Math.sign(qy - py) || 1, m = ((i1 - i0 + n) % n) || n;
  if (A + B < 1e-6) return;
  HR.length = 0; VR.length = 0;                                       // the steps: HR[0] across, VR[0] down, HR[1] across …, and `fin` across at the end
  let fin = 0;
  /** how steep the bend is over its first px or so (way 1), its last (-1): 0 level, 1 upright */
  const steep = (/** @type {number} */ way) => {
    const a = way > 0 ? i0 : i1;
    let b = a, dx = 0, dy = 0;
    for (let q = 0; q < m && dx + dy < 1.5; q++) { b = (b + way + n) % n; dx = Math.abs(x[b] - x[a]); dy = Math.abs(y[b] - y[a]); }
    return dy / (dx + dy + 1e-9);
  };
  if (A < 1e-6) { HR.push(0); VR.push(B); } else if (B < 1e-6) { HR.push(A); VR.push(0); }
  else if (line) {
    if (B >= A) {                                                       // as many upright runs as there are columns, all alike
      const runs = Math.round(A) + 1; let was = 0;
      for (let q = 0; q < runs; q++) { const to = q === runs - 1 ? B : even(q + 1, runs, B); HR.push(q ? A / (runs - 1) : 0); VR.push(to - was); was = to; }
    } else {
      const runs = Math.round(B) + 1; let was = 0;
      for (let q = 0; q < runs; q++) { const to = q === runs - 1 ? A : even(q + 1, runs, A); if (q < runs - 1) { HR.push(to - was); VR.push(B / (runs - 1)); } else fin = to - was; was = to; }
    }
  } else {
    // where the bend crosses the middle of every row
    const fx = x[i0], fy = y[i0], ex = Math.abs(x[i1] - fx) || 1e-6, ey = Math.abs(y[i1] - fy) || 1e-6;
    const X = (/** @type {number} */ q) => Math.min(A, Math.max(0, Math.abs(x[(i0 + q) % n] - fx) / ex * A)), Y = (/** @type {number} */ q) => Math.min(B, Math.max(0, Math.abs(y[(i0 + q) % n] - fy) / ey * B));
    const flat0 = steep(1), flat1 = steep(-1), off = px % 1 !== 0 ? 0.5 : 0, half0 = py % 1 !== 0;
    let k = 0, was = 0, yy = 0;
    while (yy < B - 1e-6) {
      const tall = yy === 0 && half0 ? 0.5 : Math.min(1, B - yy), mid = yy === 0 && half0 ? 0 : tall < 1 ? B : yy + 0.5;
      while (k < m - 1 && Y(k + 1) < mid) k++;
      const y0 = Y(k), y1 = Y(k + 1), t = y1 > y0 ? Math.max(0, Math.min(1, (mid - y0) / (y1 - y0))) : 0;
      let cx = X(k) + (X(k + 1) - X(k)) * t;
      cx = Math.max(was, Math.min(A, off + Math.round(cx - off)));
      if (yy === 0 && flat0 > 0.9) cx = Math.max(0, Math.min(cx, off));     // it starts upright: the first row stands on the edge
      if (yy + tall > B - 1e-6 && flat1 > 0.9) cx = A;                 // it ends upright: the last one does
      if (!VR.length || cx > was + 1e-6) { HR.push(cx - was); VR.push(tall); } else VR[VR.length - 1] += tall;
      was = cx; yy += tall;
    }
    fin = A - was;
    // steps that only grow, or only shrink
    if (Math.abs(flat0 - flat1) > 0.02 && HR.length > 2) {
      const up = flat0 < flat1, H = HR.slice(1).sort((a, b) => (up ? b - a : a - b)), V = VR.slice(0, -1);
      if (up) { V.sort((a, b) => a - b); for (let q = 0; q < H.length; q++) HR[q + 1] = H[q]; for (let q = 0; q < V.length; q++) VR[q] = V[q]; }
      else { const V2 = VR.slice(1).sort((a, b) => b - a); if (fin > 0) { for (let q = 0; q < H.length; q++) HR[q + 1] = H[q]; } else for (let q = 0; q < H.length; q++) HR[q + 1] = H[q]; for (let q = 0; q < V2.length; q++) VR[q + 1] = V2[q]; }
    }
  }
  // draw them
  let cx = px, cy = py, gone = 0, seg = 0, segAt = 0;
  const T = A + B, L = (/** @type {number} */ q) => { const a = (i0 + q) % n, b = (a + 1) % n; return Math.abs(x[b] - x[a]) + Math.abs(y[b] - y[a]); };
  let total = 0; for (let q = 0; q < m; q++) total += L(q);
  const heading = (/** @type {number} */ g) => {
    const want = (g / T) * total;
    while (seg < m - 1 && segAt + L(seg) < want) { segAt += L(seg); seg++; }
    const a = (i0 + seg) % n, b = (a + 1) % n;
    return Math.atan2(y[b] - y[a], x[b] - x[a]);
  };
  const across = (/** @type {number} */ d) => {
    if (d <= 0) return;
    const row = Math.round(cy) - Y0;
    for (let q = 0; q < d - 1e-6; q += 0.5) { const i = Math.floor(cx + gx * (q + 0.25)) - X0; if (i >= 0 && i < w && row >= 0 && row <= h) he[row * w + i] = heading(gone + q + 0.25); }
    cx += gx * d; gone += d;
  };
  for (let s = 0; s < HR.length; s++) {
    across(HR[s]);
    const col = Math.round(cx) - X0;
    for (let q = 0; q < VR[s] - 1e-6; q += 0.5) { const j = Math.floor(cy + gy * (q + 0.25)) - Y0; if (col >= 0 && col <= w && j >= 0 && j < h) { acc[j * (w + 1) + col] += 0.5 * gy; ve[j * (w + 1) + col] = heading(gone + q + 0.25); } }
    cy += gy * VR[s]; gone += VR[s];
  }
  across(fin);
}
/** the q-th of `runs` cuts through `len` px, the same from both ends */
function even(/** @type {number} */ q, /** @type {number} */ runs, /** @type {number} */ len) { return q * 2 <= runs ? Math.floor(q * len / runs + 0.5 - 1e-9) : len - Math.floor((runs - q) * len / runs + 0.5 - 1e-9); }
