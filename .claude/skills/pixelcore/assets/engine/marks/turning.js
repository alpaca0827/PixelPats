// @ts-check
// marks/turning — a way of marks.js: A FIGURE OF LINES THAT TURNS, in a plane of its own or in space: a sign on a floor, a dial and its hands, a radar, the
// rings round a planet, a globe of wire, a chart in the air. Every frame its strokes are turned, tilted and seen from the eye: one px wide, each px once.
//
//   life.add(createMarks({ go: turning({ from: [320, 262], size: 78, floor: 180, lines: [1, 0.78,       // two rings, on a floor whose horizon is row 180
//     { lines: starOf(6, 2, 0.78), turn: -0.1, like: 6 }, { lines: onRing(SIGN, { r: 0.8, high: 0.18 }), turn: 0.05 }] }), colors: COLD, style: { blend: 'add' } }));
//   life.add(createMarks({ go: turning({ from: planet, size: 40, lean: [74, 0, 14], lines: [1.4, 1.7], behind: 0.6 }), colors: ICE, style: { z: 0.4 } }));   // before it, behind it
//   life.add(createMarks({ go: turning({ size: 60, from: [500, 90], lean: [70, 0, 0], back: 0.3, turn: 0.05, lines: [1, ...Array.from({ length: 6 }, (_, i) => poleArc(i / 6))] }) }));
//
// turning({ … })
//   from      its middle: [x, y], or any place that moves (core/plugs.js) · size 40: px of one unit of its lines there, or (t) => px: a sign that opens
//   lines     a list: a number r, a ring of that radius round its axis: it looks the same however it turns, so it stands still, and { ring: r, z } one that
//             far above its plane · a stroke, its points [[x, y], [x, y, z], …] in units: x right, y up (on a floor: away from us), z out of the plane toward us
//             (on a floor: up) · lists of those, as the helpers below give them · a part { lines, turn, like, tone, alpha, shown, width }: its own instead of the figure's
//   turn 0    turns a second round its axis, y toward −x, or (t) => turns. In a loop a speed is rounded to whole turns, or to 1 / `like` of one: a star of six
//             looks the same after a sixth, like: 6
//   floor     the row of the horizon: it lies on the ground (the horizon above it) or on a ceiling (below it), in the perspective of paved() and lying() ·
//             vanish: the column the rows run together at (the middle of the view; its own x: it lies level, as on a floor without lines)
//   lean      instead: [forward, sideways, roll] degrees, or (t, out) => …: [0, 0, 0] faces us; forward 90 lies flat, seen from its edge, and its axis stands
//             upright; sideways turns its right side away; roll turns the picture clockwise
//   focal     px from the eye to its middle (half the view's width): the smaller, the larger is what lies nearer. 0: no perspective (not on a floor)
//   tone      which of `colors`: its place in the ramp (the lightest), [nearest, farthest], or (x, y) => place, px from its middle
//   back 1    how much of its alpha what lies behind its middle keeps (in a picture of few colours its own darker tones are cleaner: tone: [4, 1]) · behind: the depth z of that half (else as the rest): a ring round a body
//   shown 1   the share of each stroke that is drawn, or (t) => share: a sign that is being written · width 1: px · hz 0: steps a second it is held in
//   solid     its z: an object of the picture (a clock's hands) and not light over it
//
// Helpers, all plain lists of strokes: arcOf(r, from, to) part of a ring, in turns, 0 right, .25 up · starOf(corners, skip, r) · raysOf(n, r0, r1) ticks, spokes ·
// onRing(strokes, { r, high, wide, at }) signs and numerals drawn upright, set on a ring · poleArc(at) half a circle from pole to pole of a globe.
//
// kit.spot(x, y, z, part) a place on it, as a path (core/plugs.js): sparks at the tip of a hand, a flame on each corner · kit.on = false hides it.
// alpha 1 (of a part also (t) => 0 … 1: a beat) · level, glow: strokes shine where a front or a lamp passes · style: blend, gain, z, on.
//
// LIMITS. Lines only: nothing is filled and nothing hides what is behind it but by `behind`. A floor in tiles does not turn (paved), a wheel is live/gear.js.

import { takes } from '../core/options.js';
import { pathOf } from '../core/plugs.js';
import { stepRate } from '../core/period.js';
import { makeStyle } from '../gfx/batch.js';
import { FX_POINT_STRIDE } from '../gfx/passes/fx.js';
import { onPlane, CT, CLOOP } from '../live/core.js';
import { DEG, FX_OFF, LIT, TAU, inLight, styleOf } from './shared.js';

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx */
/** @typedef {number[][]} Stroke points [x, y] or [x, y, z] */

const OPTIONS = takes('turning', 'from size lines turn like floor vanish lean focal tone back behind shown width hz solid'), PART = takes('turning: a part', 'lines turn like tone alpha shown width'), ON_RING = takes('onRing', 'r high wide at');

/** Part of a ring round the axis, as one stroke. @param {number} r @param {number} [from] turns: 0 right, .25 up (on a floor: away) @param {number} [to] @param {number} [z] @returns {Stroke} */
export function arcOf(r, from = 0, to = 1, z = 0) {
  const n = Math.max(2, Math.ceil(Math.abs(to - from) * 96));
  return Array.from({ length: n + 1 }, (_, i) => { const a = (from + ((to - from) * i) / n) * TAU; return [r * Math.cos(a), r * Math.sin(a), z]; });
}
/** Corners on a ring, each joined to the one `skip` further on: 1 a polygon, more a star. @param {number} corners @param {number} [skip] @param {number} [r] @param {number} [at] turns, of its first corner @returns {Stroke[]} */
export function starOf(corners, skip = 1, r = 1, at = 0.25) {
  const point = (/** @type {number} */ i) => { const a = (at + i / corners) * TAU; return [r * Math.cos(a), r * Math.sin(a)]; };
  return Array.from({ length: corners }, (_, i) => [point(i), point(i + skip)]);
}
/** Strokes from one radius out to another: the ticks of a dial, spokes, one hand. @param {number} n @param {number} r0 @param {number} r1 @param {number} [at] turns, of the first @returns {Stroke[]} */
export function raysOf(n, r0, r1, at = 0.25) {
  return Array.from({ length: n }, (_, i) => { const a = (at + i / n) * TAU, c = Math.cos(a), s = Math.sin(a); return [[r0 * c, r0 * s], [r1 * c, r1 * s]]; });
}
/** Strokes drawn upright, x −.5 … .5 across and y 0 … 1 up, set on a ring with their foot on radius r and their head outward. @param {Stroke[]} strokes
 * @param {{ r: number, high: number, wide?: number, at?: number }} o units they are high and wide (as high); at: turns (.25, the top) @returns {Stroke[]} */
export function onRing(strokes, o) {
  ON_RING(o);
  const { r, high, wide = high, at = 0.25 } = o;
  return strokes.map((s) => s.map(([x, y]) => { const a = (at - (x * wide) / (TAU * r)) * TAU, q = r + y * high; return [q * Math.cos(a), q * Math.sin(a)]; }));
}
/** Half a circle over a globe, from its lower pole to its upper one, whose axis is that of the figure. @param {number} at turns round the axis @param {number} [r] @returns {Stroke} */
export function poleArc(at, r = 1) {
  const c = Math.cos(at * TAU), s = Math.sin(at * TAU);
  return Array.from({ length: 33 }, (_, i) => { const a = (i / 32 - 0.5) * Math.PI; return [r * Math.cos(a) * c, r * Math.cos(a) * s, r * Math.sin(a)]; });
}

/** Lines that turn (the header).
 * @param {{ from?: any, size?: number | ((t: number) => number), lines?: any[], turn?: number | ((t: number) => number), like?: number, floor?: number, vanish?: number,
 *   lean?: ArrayLike<number> | ((t: number, out: Float64Array) => any), focal?: number, tone?: number | number[] | ((x: number, y: number) => number), back?: number, behind?: number,
 *   shown?: number | ((t: number) => number), width?: number, hz?: number, solid?: number }} [o] */
export const turning = (o = {}) => ({ ...o, make });
make.lengths = ['from.*.0', 'from.*.1', 'size', 'floor', 'vanish', 'focal']; make.specks = ['width', 'lines.width']; make.paths = { from: 2 };
make.word = 'turning'; make.uses = 'colors alpha style level glow plane';

/** @typedef {{ P: Float32Array, S: Int32Array, R: Float32Array, turn: any, rate: number, like: number, tone: any, alpha: any, shown: any, width: number }} Part
 *   P: x, y, z, way from the start of its stroke · S: where each stroke starts · R: radius, z of each ring */

/** What `lines` says, in parts @param {any[]} lines @param {any} own the figure's turn, like, tone, shown, width @returns {Part[]} */
function partsOf(lines, own) {
  /** @type {Part[]} */ const all = [];
  const part = (/** @type {any[]} */ list, /** @type {any} */ o) => {
    const P = /** @type {number[]} */ ([]), S = [0], R = /** @type {number[]} */ ([]), at = all.length;
    all.push(/** @type {any} */ (null));
    const add = (/** @type {any} */ s) => {
      if (typeof s === 'number') R.push(s, 0);
      else if (Array.isArray(s) && Array.isArray(s[0]) && typeof s[0][0] === 'number') {
        let way = 0; s.forEach((p, i) => { const z = p[2] ?? 0; if (i) way += Math.hypot(p[0] - s[i - 1][0], p[1] - s[i - 1][1], z - (s[i - 1][2] ?? 0)); P.push(p[0], p[1], z, way); }); S.push(P.length / 4);
      } else if (Array.isArray(s)) s.forEach(add);
      else if (s && s.ring > 0) R.push(s.ring, s.z ?? 0);
      else if (s && s.lines) { PART(s); part([s.lines], { ...own, ...s }); }
      else throw new Error('turning: lines are radii, strokes [[x, y], …], { ring, z } and parts { lines, turn, … }');
    };
    list.forEach(add);
    all[at] = { P: Float32Array.from(P), S: Int32Array.from(S), R: Float32Array.from(R), turn: o.turn ?? 0, rate: 0, like: Math.max(1, Math.round(o.like ?? 1)), tone: o.tone, alpha: o.alpha ?? 1, shown: o.shown ?? 1, width: Math.max(1, Math.round(o.width ?? 1)) };
  };
  part(lines, own);
  return all;
}

// slots of a pose: its middle, px of a unit, the eye's way to it, cos and sin of forward, sideways, roll
const MX = 0, MY = 1, K = 2, D = 3, CF = 4, SF = 5, CS = 6, SS = 7, CR = 8, SR = 9;

/** @param {any} o its options @param {import('./shared.js').Common} q @returns {any} */
function make(o, q) {
  OPTIONS(o);
  if (!Array.isArray(o.lines) || !o.lines.length) throw new Error('turning: lines: what it is made of, radii and strokes: [1, 0.8, ...starOf(6, 2, 0.8)]');
  if (o.floor !== undefined && o.lean) throw new Error('turning: floor (it lies on the ground) or lean (it hangs in space), one of them');
  const parts = partsOf(o.lines, o), from = pathOf(o.from ?? [q.S.w / 2, q.S.h / 2]), size = o.size ?? q.S.len(40), lean = o.lean ?? null, floor = o.floor === undefined ? null : +o.floor, van = o.vanish ?? q.S.w / 2;
  const focal = o.focal ?? q.S.w / 2, back = o.back ?? 1, behind = o.behind, hz = o.hz ?? 0, solid = o.solid, ramp = /** @type {number[]} */ (q.colors), top = ramp[ramp.length - 1], lit = q.lit, glow = q.glow;
  if (floor !== null && !(focal > 0)) throw new Error('turning: focal must be over 0 on a floor');
  let far = 0;                                                 // units from its axis or its plane to its outermost point
  for (const { P, R } of parts) { for (let i = 0; i < P.length; i += 4) far = Math.max(far, Math.hypot(P[i], P[i + 1], P[i + 2])); for (let i = 0; i < R.length; i += 2) far = Math.max(far, Math.hypot(R[i], R[i + 1])); }
  const STY = styleOf({}, q.style), AWAY = behind === undefined ? STY : { ...STY, z: behind }, SOLID = solid === undefined ? null : makeStyle({ z: solid, occ: 0, emis: 0 }), REAR = solid === undefined || behind === undefined ? SOLID : makeStyle({ z: behind, occ: 0, emis: 0 });

  // floats go from call to call in slots: one handed to a call that is not inlined is a new heap number
  const V = new Float64Array(10), W = new Float64Array(10), PLACE = new Float64Array(3), LEAN = new Float64Array(3), IN = new Float64Array(3), AT = new Float64Array(3), TURN = new Float64Array(2), NOW = new Float64Array(3), stat = new Float32Array(2);
  // the px of this frame: the near ones and the far ones, x, y, size, colour, alpha, kind each
  let near = new Float32Array(512 * FX_POINT_STRIDE), rear = behind === undefined ? near : new Float32Array(512 * FX_POINT_STRIDE), nNear = 0, nRear = 0;
  // which px of the box round it are taken: strokes that cross do not light one twice
  let seen = new Uint16Array(0), stamp = 0, gx = 0, gy = 0, gw = 0, gh = 0, loopT = 0, mx = 0, my = 0, wide = 1, offX = 0, offY = 0;
  /** @type {any} */ let tone = null;
  // the px before the last, the last one, and how many there are: a corner between two px that touch by their corners is left out
  let ax = 0, ay = 0, bx = 0, by = 0, have = 0;

  /** its pose at second NOW[2] @param {Float64Array} v */
  const pose = (v) => {
    from(NOW[2], PLACE); v[MX] = PLACE[0]; v[MY] = PLACE[1]; v[K] = typeof size === 'function' ? Math.max(0, size(NOW[2])) : size; v[D] = focal;
    if (!lean) { v[CF] = v[CS] = v[CR] = 1; v[SF] = v[SS] = v[SR] = 0; return; }
    if (typeof lean === 'function') { const r = lean(NOW[2], LEAN); if (r && r !== LEAN) for (let i = 0; i < 3; i++) LEAN[i] = r[i] ?? 0; } else for (let i = 0; i < 3; i++) LEAN[i] = lean[i] ?? 0;
    v[CF] = Math.cos(LEAN[0] * DEG); v[SF] = Math.sin(LEAN[0] * DEG); v[CS] = Math.cos(LEAN[1] * DEG); v[SS] = Math.sin(LEAN[1] * DEG); v[CR] = Math.cos(LEAN[2] * DEG); v[SR] = Math.sin(LEAN[2] * DEG);
  };
  /** the angle of a part at second NOW[2]: its cosine and sine into TURN @param {Part} p */
  const turnTo = (p) => { const a = (typeof p.turn === 'function' ? +p.turn(NOW[2]) || 0 : p.rate * NOW[2]) * TAU; TURN[0] = Math.cos(a); TURN[1] = Math.sin(a); };
  /** the point IN, turned by TURN, as the eye sees it: AT = px x, y, how far behind the middle (−1 … 1) @param {Float64Array} v */
  const see = (v) => {
    const k = v[K], x = (IN[0] * TURN[0] - IN[1] * TURN[1]) * k, y = (IN[0] * TURN[1] + IN[1] * TURN[0]) * k, z = IN[2] * k, d = v[D];
    if (floor !== null) {
      const s = d / Math.max(0.1 * d, d + y);
      AT[0] = van + (v[MX] - van + x) * s; AT[1] = floor + (v[MY] - floor - z) * s; AT[2] = y / (far * k || 1); return;
    }
    const up = y * v[CF] + z * v[SF], off = y * v[SF] - z * v[CF], side = x * v[CS] - off * v[SS], away = off * v[CS] + x * v[SS], s = d > 0 ? d / Math.max(0.1 * d, d + away) : 1;
    AT[0] = v[MX] + (side * v[CR] + up * v[SR]) * s; AT[1] = v[MY] - (up * v[CR] - side * v[SR]) * s; AT[2] = away / (far * k || 1);
  };
  /** one px of a stroke, NOW[0] behind the middle, at alpha NOW[1] @param {number} x @param {number} y */
  const lay = (x, y) => {
    const c = x - gx, r = y - gy;
    if (c < 0 || r < 0 || c >= gw || r >= gh || seen[r * gw + c] === stamp) return;
    seen[r * gw + c] = stamp;
    const d = NOW[0], n = ramp.length, i = tone === undefined || tone === null ? n - 1 : typeof tone === 'function' ? tone(x - mx, y - my) : typeof tone === 'number' ? tone : Math.round(tone[0] + (tone[1] - tone[0]) * Math.min(1, Math.max(0, (d + 1) / 2)));
    let col = ramp[Math.max(0, Math.min(n - 1, Math.floor(i)))];
    LIT[1] = d > 0 && back < 1 ? NOW[1] * (1 - (1 - back) * Math.min(1, Math.ceil(d * 4) / 2)) : NOW[1];
    if (lit) { lit(x + offX, y + offY); col = inLight(col, glow, top); }
    const rearward = d > 0 && behind !== undefined;
    let to = rearward ? rear : near; const e = (rearward ? nRear++ : nNear++) * FX_POINT_STRIDE;
    if (e >= to.length) { const more = new Float32Array(to.length * 2); more.set(to); to = more; if (rearward) rear = more; else near = more; }
    to[e] = x; to[e + 1] = y; to[e + 2] = 1; to[e + 3] = col; to[e + 4] = LIT[1]; to[e + 5] = 0;
  };
  const block = (/** @type {number} */ x, /** @type {number} */ y) => { for (let j = 0; j < wide; j++) for (let i = 0; i < wide; i++) lay(x + i, y + j); };
  /** the stroke goes on to px x, y */
  const step = (/** @type {number} */ x, /** @type {number} */ y) => {
    if (have && x === bx && y === by) return;
    if (have === 2 && (x - ax === 1 || ax - x === 1) && (y - ay === 1 || ay - y === 1)) { bx = x; by = y; return; }
    if (have) { block(bx, by); ax = bx; ay = by; have = 2; } else have = 1;
    bx = x; by = y;
  };
  /** from the last point seen, W[0 … 2], to the one in AT, half a px at a time */
  const draw = () => {
    const x0 = W[0], y0 = W[1], d0 = W[2], dx = AT[0] - x0, dy = AT[1] - y0, dd = AT[2] - d0, n = Math.min(4000, Math.ceil(Math.max(dx < 0 ? -dx : dx, dy < 0 ? -dy : dy) * 2)) || 1;
    for (let i = 0; i <= n; i++) { const u = i / n; NOW[0] = d0 + dd * u; step(Math.floor(x0 + dx * u), Math.floor(y0 + dy * u)); }
    W[0] = AT[0]; W[1] = AT[1]; W[2] = AT[2];
  };
  const start = () => { W[0] = AT[0]; W[1] = AT[1]; W[2] = AT[2]; have = 0; };
  const end = () => { if (have) block(bx, by); have = 0; };

  /** all of it at second NOW[2] */
  const cast = () => {
    nNear = nRear = 0; pose(V);
    const reach = far * V[K], big = V[D] > 0 ? V[D] / Math.max(0.1 * V[D], V[D] - reach) : 1, e = Math.min(1200, Math.ceil(reach * big) + 3), down = floor === null ? 1 : Math.max(1, Math.abs(V[MY] - floor) / V[D]);
    mx = Math.floor(V[MX]); my = Math.floor(V[MY]); gx = mx - e; gy = my - Math.ceil(e * down); gw = 2 * e + 1; gh = 2 * Math.ceil(e * down) + 1;
    if (seen.length < gw * gh) { seen = new Uint16Array(gw * gh); stamp = 0; }
    if (++stamp > 65535) { seen.fill(0); stamp = 1; }
    if (!(reach > 0)) return;
    for (let k = 0; k < parts.length; k++) {
      const p = parts[k], { P, S, R } = p, shown = typeof p.shown === 'function' ? p.shown(NOW[2]) : p.shown;
      NOW[1] = (q.alpha ?? 1) * (typeof p.alpha === 'function' ? p.alpha(NOW[2]) : p.alpha);
      if (!(shown > 0) || !(NOW[1] > 0)) continue;
      tone = p.tone; wide = p.width;
      // rings: they stand, however it turns
      TURN[0] = 1; TURN[1] = 0;
      for (let i = 0; i < R.length; i += 2) {
        const n = Math.min(240, Math.max(24, Math.ceil(R[i] * V[K] * big * 1.2))), m = shown < 1 ? Math.ceil(n * shown) : n;
        for (let j = 0; j <= m; j++) { const a = 0.25 * TAU - ((j === m && shown < 1 ? shown * n : j) / n) * TAU; IN[0] = R[i] * Math.cos(a); IN[1] = R[i] * Math.sin(a); IN[2] = R[i + 1]; see(V); if (j) draw(); else start(); }
        end();
      }
      turnTo(p);
      for (let s = 0; s + 1 < S.length; s++) {
        const i0 = S[s], i1 = S[s + 1], most = shown < 1 ? shown * P[i1 * 4 - 1] : Infinity;
        for (let i = i0; i < i1; i++) {
          const a = i * 4, cut = P[a + 3] > most, u = cut ? (most - P[a - 1]) / (P[a + 3] - P[a - 1]) : 1;
          for (let j = 0; j < 3; j++) IN[j] = cut ? P[a - 4 + j] + (P[a + j] - P[a - 4 + j]) * u : P[a + j];
          see(V); if (i > i0) draw(); else start();
          if (cut) break;
        }
        end();
      }
    }
  };
  /** the second in NOW[2], inside the loop and held in steps */
  const fold = () => { const t = NOW[2], u = loopT > 0 ? t - Math.floor(t / loopT) * loopT : t, rate = hz > 0 ? stepRate(hz, loopT) : 0; NOW[2] = rate > 0 ? Math.floor(u * rate + 1e-6) / rate : u; };
  /** in a loop a speed is whole turns, or whole shares of one after which it looks the same */
  const snap = (/** @type {number} */ T) => { loopT = T; for (const p of parts) p.rate = typeof p.turn === 'number' ? (T > 0 && p.turn !== 0 ? (Math.sign(p.turn) * Math.max(1, Math.round(Math.abs(p.turn) * T * p.like))) / (T * p.like) : p.turn) : 0; };
  const paint = (/** @type {any} */ fx) => {
    if (nRear) { fx.style(AWAY); fx.points(rear, nRear); }
    if (nNear) { fx.style(STY); fx.points(near, nNear); }
    if (nNear || nRear) fx.style(FX_OFF);
  };

  /** @type {any} */ const kit = {
    kind: 'turning', bounds: new Float32Array(4), count: parts.reduce((n, p) => n + p.S.length - 1 + p.R.length / 2, 0), reactive: false, stat, on: true, time: 0,
    /** @param {number} dt @param {LiveCtx} [ctx] */
    update(dt, ctx) {
      const T = ctx ? Math.max(0, ctx.v[CLOOP]) : loopT;
      if (T !== loopT) snap(T);
      kit.time = ctx ? ctx.v[CT] : kit.time + dt;
      NOW[2] = kit.time; fold(); pose(V);
      const e = Math.ceil(far * V[K] * (V[D] > 0 ? V[D] / Math.max(0.1 * V[D], V[D] - far * V[K]) : 1)) + 3, b = kit.bounds;
      b[0] = V[MX] - e; b[1] = V[MY] - e; b[2] = b[3] = 2 * e;
    },
    /** @param {any} fx @param {LiveCtx} [_ctx] */
    drawFx(fx, _ctx) {
      if (SOLID || !kit.on || (fx.skipAir && STY.air)) return;
      offX = q.plane ? q.plane.off[0] : 0; offY = q.plane ? q.plane.off[1] : 0;
      NOW[2] = kit.time; fold(); cast(); paint(fx);
    },
    /** second t of a loop of T, without a life @param {any} fx @param {number} t @param {number} [T] */
    drawAt(fx, t, T = 0) { if (T !== loopT) snap(T); offX = offY = 0; NOW[2] = t; fold(); cast(); paint(fx); },
    /**
     * A place on it, as a path (core/plugs.js), wherever it turns and leans to. @param {number} x @param {number} y units, as its lines have them @param {number} [z]
     * @param {number} [part] which part's turn it goes with: 0 the figure's own, then the parts in the order they are listed
     * @returns {((t: number, out: { [i: number]: number }) => void) & { now?: boolean }}
     */
    spot(x, y, z = 0, part = 0) {
      const p = parts[part], v = new Float64Array(10);
      if (!p) throw new Error(`turning: spot: it has ${parts.length} parts, 0 to ${parts.length - 1}`);
      /** @type {any} */ const path = (/** @type {number} */ t, /** @type {any} */ out) => { NOW[2] = t; fold(); pose(v); turnTo(p); IN[0] = x; IN[1] = y; IN[2] = z; see(v); out[0] = AT[0]; out[1] = AT[1]; };
      if (/** @type {any} */ (from).now) path.now = true;
      return path;
    },
    reset() { kit.time = 0; kit.on = true; },
  };
  if (SOLID) kit.draw = (/** @type {any} */ b) => {
    if (!kit.on) return;
    offX = q.plane ? q.plane.off[0] : 0; offY = q.plane ? q.plane.off[1] : 0;
    NOW[2] = kit.time; fold(); cast();
    // px of one row and one tone that follow each other go down as one
    for (let side = 0; side < 2; side++) {
      const from = side ? near : rear, n = side ? nNear : behind === undefined ? 0 : nRear;
      if (n) b.style(side ? SOLID : REAR);
      for (let i = 0; i < n;) {
        const a = i * FX_POINT_STRIDE, y = from[a + 1], c = from[a + 3]; let x0 = from[a], x1 = x0; i++;
        for (; i < n; i++) { const e = i * FX_POINT_STRIDE; if (from[e + 1] !== y || from[e + 3] !== c) break; if (from[e] === x1 + 1) x1++; else if (from[e] === x0 - 1) x0--; else break; }
        b.rect(x0, y, x1 - x0 + 1, 1, c);
      }
    }
  };
  snap(0); kit.update(0);
  return onPlane(kit, q.plane, 0, 0);
}
