// @ts-check
// path/shared — THE LINE UNDER A PATH: points joined by straight pieces, curves, hops and circles, and the px gone at each; and a line as a
// track, one entry a px, for who asks for places on it many times a tick. A page does not import it: path.js and pathNet.js do.

import { pathOf } from '../core/plugs.js';
/**
 * A line: n points, s px from the first to each, len px in all.
 * @typedef {{ x: Float64Array, y: Float64Array, s: Float64Array, n: number, len: number }} Line
 * A point of one: tx, ty the way it runs there, one px long, y down · curv 1/px, + = clockwise on screen.
 * @typedef {{ x: number, y: number, tx: number, ty: number, curv: number }} LinePoint
 * A line sampled every `step` px of its length: sx, sy where one px to the right of travel lies on screen · head 0..7 (0 right, 2 down) ·
 * face ±1 · view 0 side, 1 front, 2 back.
 * @typedef {{ n: number, len: number, step: number, closed: boolean, x: Float32Array, y: Float32Array, sx: Float32Array,
 *   sy: Float32Array, head: Uint8Array, face: Int8Array, view: Uint8Array }} Track
 */

/** The slots of a path's `q`: run() reads the second and writes the place, px along the line, px gone (never wrapped, for what rolls), the way it goes
 * along the line (1, -1), 1 while it moves, the stop it stands at or left last, and the piece of the line it is on (its dx, dy). */
export const Q_T = 0, Q_X = 1, Q_Y = 2, Q_D = 3, Q_GONE = 4, Q_DIR = 5, Q_GO = 6, Q_STOP = 7, Q_DX = 8, Q_DY = 9, Q_SIZE = 10;

const smooth = (/** @type {number} */ k) => k * k * (3 - 2 * k);

/** A line that begins at a place. @param {number} x @param {number} y @param {number} [room] points it has room for before it grows @returns {Line} */
export function lineFrom(x, y, room = 64) {
  const L = { x: new Float64Array(room), y: new Float64Array(room), s: new Float64Array(room), n: 0, len: 0 };
  addPoint(L, x, y);
  return L;
}
/** … on to a place, straight. @param {Line} L @param {number} x @param {number} y */
export function addPoint(L, x, y) {
  const i = L.n;
  if (i >= L.x.length) for (const k of /** @type {const} */ (['x', 'y', 's'])) { const more = new Float64Array(i * 2); more.set(L[k]); L[k] = more; }
  L.x[i] = x; L.y[i] = y; L.s[i] = i ? L.s[i - 1] + Math.hypot(x - L.x[i - 1], y - L.y[i - 1]) : 0;
  L.n = i + 1; L.len = L.s[i];
}
/** … straight on in `steps` equal pieces. @param {Line} L @param {number} x1 @param {number} y1 @param {number} [steps] */
export function straight(L, x1, y1, steps = 8) {
  const x0 = L.x[L.n - 1], y0 = L.y[L.n - 1];
  for (let i = 1; i <= steps; i++) addPoint(L, x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps);
}
/** … in a curve (a quadratic Bézier) that bends toward (cx, cy). @param {Line} L @param {number} cx @param {number} cy @param {number} x1 @param {number} y1 @param {number} [steps] */
export function bent(L, cx, cy, x1, y1, steps = 24) {
  const x0 = L.x[L.n - 1], y0 = L.y[L.n - 1];
  for (let i = 1; i <= steps; i++) {
    const k = i / steps, a = (1 - k) * (1 - k), b = 2 * k * (1 - k), c = k * k;
    addPoint(L, a * x0 + b * cx + c * x1, a * y0 + b * cy + c * y1);
  }
}
/** … in a hop that rises h px over the higher end (h < 0 dips under the lower). @param {Line} L @param {number} x1 @param {number} y1 @param {number} h @param {number} [steps] */
export function hop(L, x1, y1, h, steps = 24) {
  const x0 = L.x[L.n - 1], y0 = L.y[L.n - 1], top = h >= 0 ? Math.min(y0, y1) - h : Math.max(y0, y1) - h;
  // the control point that puts the curve's extreme exactly at `top`: y_ext = (y0·y1 − cy²) / (y0 − 2cy + y1)
  const r = Math.sqrt(Math.max(0, (top - y0) * (top - y1)));
  bent(L, (x0 + x1) / 2, h >= 0 ? top - r : top + r, x1, y1, steps);
}
/**
 * … round an ellipse about (cx, cy) from the angle of where it is, `turns` times, dir 1 clockwise on screen, -1 the other way. From off the
 * ellipse it eases onto it in the first eighth of a turn.
 * @param {Line} L @param {number} cx @param {number} cy @param {number} rx @param {number} ry @param {number} [turns] @param {number} [dir] @param {number} [steps] a turn
 */
export function circled(L, cx, cy, rx, ry, turns = 1, dir = 1, steps = 64) {
  const x0 = L.x[L.n - 1], y0 = L.y[L.n - 1], a0 = Math.atan2((y0 - cy) / ry, (x0 - cx) / rx), n = Math.max(4, Math.ceil(steps * Math.abs(turns)));
  const ex = cx + rx * Math.cos(a0), ey = cy + ry * Math.sin(a0), blendN = Math.max(1, Math.round(n / (8 * Math.abs(turns))));
  for (let i = 1; i <= n; i++) {
    const a = a0 + (dir < 0 ? -1 : 1) * Math.PI * 2 * turns * i / n, w = i < blendN ? 1 - smooth(i / blendN) : 0;
    addPoint(L, cx + rx * Math.cos(a) + (x0 - ex) * w, cy + ry * Math.sin(a) + (y0 - ey) * w);
  }
}
/** A smooth curve through places (centripetal Catmull-Rom; two places: a line). @param {ArrayLike<ArrayLike<number>>} pts @param {boolean} closed back to the first @returns {Line} */
export function curveThrough(pts, closed) {
  const n = pts.length, last = closed ? n : n - 1;
  const at = (/** @type {number} */ i, /** @type {0|1} */ a) => (closed ? pts[((i % n) + n) % n][a]
    : i < 0 ? 2 * pts[0][a] - pts[1][a] : i >= n ? 2 * pts[n - 1][a] - pts[n - 2][a] : pts[i][a]);
  let room = 2;
  for (let i = 0; i < last; i++) room += Math.ceil(Math.hypot(at(i + 1, 0) - at(i, 0), at(i + 1, 1) - at(i, 1)) / 2) + 1;
  const L = lineFrom(at(0, 0), at(0, 1), room);
  for (let i = 0; i < last; i++) {
    const gap = (/** @type {number} */ j) => Math.max(1e-3, Math.sqrt(Math.hypot(at(j + 1, 0) - at(j, 0), at(j + 1, 1) - at(j, 1))));
    const t1 = gap(i - 1), t2 = t1 + gap(i), t3 = t2 + gap(i + 1), steps = n < 3 ? 1 : Math.ceil(Math.hypot(at(i + 1, 0) - at(i, 0), at(i + 1, 1) - at(i, 1)) / 2);
    const on = (/** @type {number} */ t, /** @type {0|1} */ a) => {
      const p0 = at(i - 1, a), p1 = at(i, a), p2 = at(i + 1, a), p3 = at(i + 2, a);
      const a1 = p0 + (p1 - p0) * t / t1, a2 = p1 + (p2 - p1) * (t - t1) / (t2 - t1), a3 = p2 + (p3 - p2) * (t - t2) / (t3 - t2);
      const b1 = a1 + (a2 - a1) * t / t2, b2 = a2 + (a3 - a2) * (t - t1) / (t3 - t1);
      return b1 + (b2 - b1) * (t - t1) / (t2 - t1);
    };
    for (let k = 1; k <= steps; k++) { const t = t1 + (t2 - t1) * k / steps; straight(L, on(t, 0), on(t, 1), 1); }
  }
  return L;
}

/** @returns {LinePoint} */
export const linePoint = () => ({ x: 0, y: 0, tx: 1, ty: 0, curv: 0 });
/** The point d px along a line (held to its ends), the way it runs there and how it bends. @param {LinePoint} out @param {Line} L @param {number} d @returns {LinePoint} */
export function lineAt(out, L, d) {
  const n = L.n;
  if (n < 2) { out.x = L.x[0]; out.y = L.y[0]; out.tx = 1; out.ty = 0; out.curv = 0; return out; }
  d = d < 0 ? 0 : d > L.len ? L.len : d;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (L.s[m] < d) lo = m; else hi = m; }
  const seg = L.s[hi] - L.s[lo], k = seg > 1e-9 ? (d - L.s[lo]) / seg : 0;
  out.x = L.x[lo] + (L.x[hi] - L.x[lo]) * k; out.y = L.y[lo] + (L.y[hi] - L.y[lo]) * k;
  // the way and the bend from a few points around: smooth on a sampled line
  const a = lo > 2 ? lo - 2 : 0, b = hi + 2 < n ? hi + 2 : n - 1;
  let tx = L.x[b] - L.x[a], ty = L.y[b] - L.y[a];
  const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
  out.tx = tx; out.ty = ty;
  const ax = L.x[lo] - L.x[a], ay = L.y[lo] - L.y[a], bx = L.x[b] - L.x[lo], by = L.y[b] - L.y[lo];
  const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
  out.curv = la > 1e-6 && lb > 1e-6 ? (2 * (ax * by - ay * bx)) / (la * lb * (la + lb)) : 0;
  return out;
}

/** in: px along a line · out: x, y, the way it runs there, one px long, and where the next search begins */
export const HERE = new Float64Array(6);
/**
 * The place HERE[0] px along a line, past the ends of an open one straight on, and the way of the very piece it lies on: neither smoothed nor garbage, for a
 * body that asks for a hundred places a tick, each near the last, or that turns on the spot.
 * @param {Line} L
 */
export function hereOn(L) {
  const x = L.x, y = L.y, s = L.s, e = L.n - 1, d = HERE[0];
  let i = Math.min(e - 1, HERE[5] | 0);
  while (i > 0 && s[i] > d) i--;
  while (i < e - 1 && s[i + 1] <= d) i++;                 // the last point not past d, wherever the search began
  HERE[5] = i;
  const dx = x[i + 1] - x[i], dy = y[i + 1] - y[i], l = Math.sqrt(dx * dx + dy * dy) || 1, k = (d - s[i]) / l;
  HERE[1] = x[i] + dx * k; HERE[2] = y[i] + dy * k; HERE[3] = dx / l; HERE[4] = dy / l;
}

const PT = linePoint();
/** where placeOn() puts its answer: x, y */
export const P2 = new Float64Array(2);
/** Sample a line every px (a level row: its two ends are enough). @param {Line} L @param {boolean} closed @param {number} [tilt] px of the picture a px of floor away from us is @param {boolean} [row] @returns {Track} */
export function trackOf(L, closed, tilt = 1, row = false) {
  if (!(L.len > 0)) throw new Error('a path needs a length: give it two places');
  const n = row && L.n === 2 ? 2 : Math.max(2, Math.ceil(L.len) + 1), f32 = () => new Float32Array(n);
  /** @type {Track} */
  const tr = { n, len: L.len, step: L.len / (n - 1), closed, x: f32(), y: f32(), sx: f32(), sy: f32(), head: new Uint8Array(n), face: new Int8Array(n), view: new Uint8Array(n) };
  let head = -1, face = 1, view = 0;
  for (let pass = closed ? 0 : 1; pass < 2; pass++) for (let i = 0; i < n; i++) {   // a ring runs twice: its headings meet at the seam
    lineAt(PT, L, i * tr.step);
    // the direction on the floor (tilt undone), its right-hand side back on screen
    const fx = PT.tx, fy = PT.ty / tilt, l = Math.hypot(fx, fy) || 1, a = Math.atan2(PT.ty, PT.tx) / (Math.PI / 4);
    tr.x[i] = PT.x; tr.y[i] = PT.y; tr.sx[i] = -fy / l; tr.sy[i] = (fx / l) * tilt;
    // headings change late, so a path along the border between two does not flicker
    const d = Math.abs(((a - head + 12) % 8) - 4);
    if (head < 0 || d > 0.62) head = Math.round(a + 8) & 7;
    if (Math.abs(fx) > 0.2 * l) face = fx < 0 ? -1 : 1;
    view = Math.abs(fy) > (view ? 1.5 : 2.2) * Math.abs(fx) ? (fy > 0 ? 1 : 2) : 0;
    tr.head[i] = head; tr.face[i] = face; tr.view[i] = view;
  }
  return tr;
}
/** The place s px along a track, `lat` px to its right → P2; returns the sample index. @param {Track} tr @param {number} s @param {number} lat */
export function placeOn(tr, s, lat) {
  const f = s / tr.step, i = f <= 0 ? 0 : f >= tr.n - 1 ? tr.n - 2 : Math.floor(f), k = f - i;
  P2[0] = tr.x[i] + (tr.x[i + 1] - tr.x[i]) * k + tr.sx[i] * lat;
  P2[1] = tr.y[i] + (tr.y[i + 1] - tr.y[i]) * k + tr.sy[i] * lat;
  return i;
}

/** Out of a call that writes px into `out` or gives them back, the same k times as large. @param {any} f @param {number} k @param {number} n so many of them */
const written = (f, k, n) => (/** @type {any} */ t, /** @type {any} */ out) => {
  const r = f(t, out);
  if (r && r !== out && typeof r === 'object') { const list = Array.isArray(r) || ArrayBuffer.isView(r), names = ['x', 'y', 'x1', 'y1']; for (let i = 0; i < n; i++) out[i] = (list ? /** @type {any} */ (r)[i] : r[names[i]]) * k; } else for (let i = 0; i < n; i++) out[i] *= k;
};
/**
 * The path of a row on a frame k times as large: a function of t, a line (createPath, a way through a net) with all it hands out, or a thing that has a
 * place. That it only knows where it is now (`now`) stays true. A list is scaleTable's.
 * @param {any} src @param {number} k @param {number} [n] 4 for both ends of an edge
 */
export function pathGrown(src, k, n = 2) {
  if (k === 1 || !src || Array.isArray(src) || ArrayBuffer.isView(src)) return src;
  const line = src.n > 0 && src.x?.length > 0;
  if (!line && typeof src !== 'function' && n === 4) return { get x() { return src.x * k; }, get y() { return src.y * k; }, get x1() { return src.x1 * k; }, get y1() { return src.y1 * k; } };
  const from = line || typeof src === 'function' ? src : pathOf(src), grow = (/** @type {ArrayLike<number>} */ a) => Array.from({ length: src.n }, (_, i) => a[i] * k);
  /** @type {any} */ const way = typeof from === 'function' ? written(from, k, n) : {};
  if (from.now) way.now = true;
  if (!line) return way;
  Object.assign(way, { x: grow(src.x), y: grow(src.y), s: grow(src.s), n: src.n, len: src.len * k });
  if (src.on) way.on = (/** @type {number} */ d, /** @type {any} */ out) => { src.on(d / k, out); out[0] *= k; out[1] *= k; return out; };
  if (src.fit) way.fit = src.fit;
  if (src.at) { /** @type {any} */ const S = {}; way.at = (/** @type {number} */ t) => { Object.assign(S, src.at(t)); for (const q of ['x', 'y', 'd', 'gone', 'speed', 'strideLen']) S[q] *= k; return S; }; }
  return way;
}
