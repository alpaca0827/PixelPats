// @ts-check
// path/stepping — a timetable of path.js, WALKED ON FEET THAT STAY WHERE THEY ARE PUT: from the front of a field to its back, round a square, up
// to a door, over ground that is seen at a slant or in perspective. The footfalls are laid down first, on whole px of the picture, one for each
// step of the way; the body then goes between them. So no planted foot ever slides, also where the walker gets smaller with every row, turns,
// starts or stands still.
//
//   const way = createPath({ through: [[80, 330, 0], [300, 262, 5], [300, 262, 6], [80, 330, 11]], every: 12,      // x, y on the ground, second
//     steps: stepping({ height: (x, y) => 0.26 * (y - HORIZON), slant: 0.4 }) });
//   // each tick, with one body for every whole height, built when it is first asked for:
//   const s = way.at(t), R = men[s.H] ??= createBody({ built: onTwo(), ...LOOK, slant: 0.4, size: s.H }), y = Math.round(s.y);
//   way.pose(R); R.build(); R.draw(r, Math.round(s.x), y, zOf(y));             // gestures go on top: way.pose(R); R.set('wave', k)
//
// The way is straight and even between two places (the same place twice: it stands). It walks on through a corner, and speeds up and slows down
// over the path's `ease` (0.25 s) beside a stand. In a loop (every) it ends where it starts.
// stepping({ ... })
//   height   px a person is tall there: a number (30), or (x, y) => px. Perspective: k × (y − horizon)
//   slant    how much of a step into the picture shows as px up the picture (0.5): that of the floor, and of the body
//   step     length of a step in body heights (0.39), fitted so that a walk begins and ends on both feet
//   width    half the distance between the feet, body heights (0.05)
//   views    headings the body turns to (8), as the way runs: 16 for a large figure on a curve
//   stand    the way it looks while it stands, by the number of the stand: [VIEWS.front, …], radians; default: as it came
//
// It adds to way.at(t): H (whole px tall there), moving 0..1 (how far into a walk: arms swing by it), stride 0..1, heights (body heights gone), feet:
// Float64Array, right x, y, lift, left x, y, lift, in px of the picture, down [right, left]: 1 while that foot stands; turn is the way it looks.
//   way.pose(R)   writes the last at() into a body on two legs (onTwo, solid): legs, feet, stride, swing, yaw, dx and dy
//   way.falls     every footfall, in order of time: { t, x, y, side (1 right, −1 left), H, turn }: prints in snow, dust, a sound, rings in a puddle
// Limits: the solid body only · a run is legs 'free' with feet of your own (createStamps has one) · ground is flat along each step: add the rise of a
// hill to y in the path, not to the feet.

import { takes } from '../core/options.js';

/** share of a step before and after the body passes over it in which a foot stands */
const STANCE = 0.62;
const OPTIONS = takes('stepping', 'height slant step width views stand');

/** @typedef {{ t: number, x: number, y: number, side: number, H: number, turn: number }} Footfall */
/** one straight piece of the way: seconds, both ends, body heights before it and in it, its heading @typedef {{ t0: number, t1: number, x0: number, y0: number, x1: number, y1: number, n0: number, n: number, yaw: number, ease0: number, ease1: number }} Leg */
/** a walk without a stop, or a stand (steps 0): its legs, body heights and steps in it, whether the right foot goes first, and where each foot stands: [step, x, y]
 * @typedef {{ t0: number, t1: number, legs: Leg[], n0: number, n: number, m: number, first: boolean, R: number[][], L: number[][] }} Stretch */

/**
 * On feet (the header).
 * @param {{ height?: number | ((x: number, y: number) => number), slant?: number, step?: number, width?: number, views?: number, stand?: ArrayLike<number> }} [o]
 */
export const stepping = (o = {}) => { OPTIONS(o); return { walk: (/** @type {any} */ way, /** @type {number[][]} */ rows, /** @type {number} */ every, /** @type {number | number[] | undefined} */ ease, phase = 0) => walk(o, way, rows, every, ease, phase) }; };

/** @param {any} o @param {any} way @param {number[][]} rows @param {number} loop @param {number | number[]} [ramp] */
function walk(o, way, rows, loop, ramp, phase = 0) {
  /** s it is ahead */ const lead = phase * (loop || rows[rows.length - 1][2] + 1 / 60);
  const P = rows.map((p) => [p[2], p[0], p[1]]), flat = (o.slant ?? 0.5) < 0.02, sl = flat ? 1 : o.slant ?? 0.5, step = o.step ?? 0.39, wide = o.width ?? 0.05, views = o.views ?? 8, [ease0, ease1] = typeof ramp === 'object' ? ramp : [ramp ?? 0.25, ramp ?? 0.25], base = way.at;
  for (let k = 1; k < P.length; k++) if (!(P[k][0] >= P[k - 1][0])) throw new Error(`stepping: place ${k} of through comes before the one it follows (${P[k][0]} s after ${P[k - 1][0]} s)`);
  const z = P[P.length - 1];
  if (loop && (Math.hypot(P[0][1] - z[1], P[0][2] - z[2]) > 0.01 || z[0] > loop + 1e-6)) throw new Error('stepping: a loop ends where it starts, and in time');
  const hAt = (/** @type {number} */ x, /** @type {number} */ y) => Math.max(8, typeof o.height === 'function' ? o.height(x, y) : o.height ?? 30);

  // ---- the way: straight pieces, joined to walks without a stop. A loop is told from a stand on, so no walk crosses its seam
  /** @type {Leg[]} */ let legs = [];
  const add = (/** @type {number} */ t0, /** @type {number} */ t1, /** @type {ArrayLike<number>} */ a, /** @type {ArrayLike<number>} */ b) => { if (t1 > t0) legs.push({ t0, t1, x0: a[1], y0: a[2], x1: b[1], y1: b[2], n0: 0, n: 0, yaw: NaN, ease0: 0, ease1: 0 }); };
  const goes = (/** @type {Leg} */ q) => Math.hypot(q.x1 - q.x0, q.y1 - q.y0) >= 0.5;
  add(0, P[0][0], P[0], P[0]);
  for (let k = 1; k < P.length; k++) add(P[k - 1][0], P[k][0], P[k - 1], P[k]);
  add(z[0], loop || z[0] + 1, z, z);
  const from = loop ? legs.findIndex((q) => !goes(q)) : 0, ring = from < 0, shift = from > 0 ? legs[from].t0 : 0;
  if (shift) { for (let k = 0; k < from; k++) { legs[k].t0 += loop; legs[k].t1 += loop; } legs = [...legs.slice(from), ...legs.slice(0, from)]; for (const q of legs) { q.t0 -= shift; q.t1 -= shift; } }
  /** body heights gone in the first share f of a leg: the ground's px over the height, which runs evenly along a line in perspective @param {Leg} q @param {number} f */
  const gone = (q, f) => {
    const a = hAt(q.x0, q.y0), x = q.x0 + (q.x1 - q.x0) * f, y = q.y0 + (q.y1 - q.y0) * f, b = hAt(x, y), d = Math.hypot(x - q.x0, flat ? 0 : (y - q.y0) / sl);
    return Math.abs(b - a) < 0.01 ? d / a : (d * Math.log(b / a)) / (b - a);
  };
  /** @type {Stretch[]} */ const S = [];
  let n0 = 0;
  for (const q of legs) {
    const go = goes(q), last = S[S.length - 1];
    if (go) { const w = (2 * Math.PI) / views; q.yaw = Math.round(Math.atan2(flat ? 0 : (q.y1 - q.y0) / sl, q.x1 - q.x0) / w) * w; q.n = gone(q, 1); }
    if (go && last && last.n > 0) { q.n0 = last.n; last.legs.push(q); last.n += q.n; last.t1 = q.t1; } else if (!go && last && !last.n) last.t1 = last.legs[0].t1 = q.t1;
    else S.push({ t0: q.t0, t1: q.t1, legs: [q], n0: 0, n: q.n, m: 0, first: true, R: [], L: [] });
  }
  let stands = 0, yaw = NaN;
  for (const q of loop ? S.slice().reverse() : S) if (q.n) { yaw = q.legs[loop ? q.legs.length - 1 : 0].yaw; break; }
  if (yaw !== yaw) yaw = 0;
  for (const q of S) {
    q.n0 = n0; n0 += q.n;
    if (!q.n) { const f = o.stand && o.stand[stands++]; if (f !== undefined && f === f) yaw = f; q.legs[0].yaw = yaw; continue; }
    yaw = q.legs[q.legs.length - 1].yaw; q.m = Math.max(1, Math.round(q.n / step)); if (ring) q.m = Math.max(2, 2 * Math.round(q.m / 2));
    if (!ring) { const a = q.legs[0], b = q.legs[q.legs.length - 1]; a.ease0 = Math.min(ease0, (a.t1 - a.t0) * 0.45); b.ease1 = Math.min(ease1, (b.t1 - b.t0) * 0.45); }
  }

  /** where a foot stands when the body has gone n heights of a stretch: beside its way, on whole px. side 1 the right one @param {Stretch} q @param {number} n @param {number} side */
  const beside = (q, n, side) => {
    let k = 0; while (k < q.legs.length - 1 && n > q.legs[k + 1].n0 - 1e-9) k++;
    const g = q.legs[k], u = n - g.n0; let a = 0, b = 1;
    for (let i = 0; i < 40; i++) { const c = (a + b) / 2; if (gone(g, c) < u) a = c; else b = c; }
    const f = q.n ? (a + b) / 2 : 0, x = g.x0 + (g.x1 - g.x0) * f, y = g.y0 + (g.y1 - g.y0) * f, w = side * wide * hAt(x, y);
    return [Math.round(x - Math.sin(g.yaw) * w), Math.round(y + (flat ? 0 : Math.cos(g.yaw) * w * sl))];
  };
  // ---- the footfalls. Place j of a walk lies where the body passes over it, j steps in. A foot stands there from 0.62 of a step before to
  // 0.62 after; its next place is two steps on, so it is in the air for 0.76 of a step, and one foot always stands
  let R0 = beside(S[0], 0, 1), L0 = beside(S[0], 0, -1);
  for (let pass = 0; pass < (loop ? 2 : 1); pass++) for (const q of S) {     // (a loop twice: where its feet stand at the end they stand at the start)
    if (!q.m) {
      // it stands: where it looks another way than it came, one foot is put there, then the other
      const r = beside(q, 0, 1), l = beside(q, 0, -1); q.R = [[-9, R0[0], R0[1]]]; q.L = [[-9, L0[0], L0[1]]];
      if (r[0] !== R0[0] || r[1] !== R0[1]) q.R.push([1, r[0], r[1]]); if (l[0] !== L0[0] || l[1] !== L0[1]) q.L.push([2, l[0], l[1]]);
      R0 = r; L0 = l; continue;
    }
    const at = (/** @type {number} */ j, /** @type {number} */ side) => [j, ...beside(q, (ring ? (((j % q.m) + q.m) % q.m) : Math.min(j, q.m)) * (q.n / q.m), side)];
    q.R = ring ? [at(-1, 1)] : [[q.first ? -1 : 0, R0[0], R0[1]]]; q.L = ring ? [at(-2, -1), at(0, -1)] : [[q.first ? 0 : -1, L0[0], L0[1]]];
    for (let j = 1; j <= q.m + (ring ? 2 : 1); j++) { const right = (j & 1) === (q.first ? 1 : 0), a = at(j, right ? 1 : -1); (right ? q.R : q.L).push(a); if (right) R0 = [a[1], a[2]]; else L0 = [a[1], a[2]]; }
  }

  /** the share of a leg gone at second t @param {Leg} q @param {number} t */
  const along = (q, t) => {
    const T = q.t1 - q.t0, a = q.ease0, b = q.ease1, full = T - (a + b) / 2, u = Math.min(T, Math.max(0, t - q.t0));
    return Math.min(1, (u < a ? (u * u) / (2 * a) : u > T - b ? full - ((T - u) * (T - u)) / (2 * b) : u - a / 2) / full);
  };
  const st = { d: 0, gone: 0, speed: 0, stop: 0, still: 0, turned: 0, strideLen: 0, x: 0, y: 0, turn: 0, face: 1, H: 0, moving: 0, stride: 0, heights: 0, feet: new Float64Array(6), down: new Uint8Array(2) };
  /** the piece of a stretch it is on at second t @param {Stretch} q @param {number} t */
  const legAt = (q, t) => { let k = 0; while (k < q.legs.length - 1 && t >= q.legs[k].t1) k++; return q.legs[k]; };
  /** steps into a stretch at second t (a stand: into its two small ones) @param {Stretch} q @param {number} t */
  const stepsAt = (q, t) => { if (!q.m) return Math.min(3, (t - q.t0) / 0.14); const g = legAt(q, t); return Math.min(q.m, ((g.n0 + gone(g, along(g, t))) / q.n) * q.m); };

  /** a foot of stretch q, p steps in → st.feet @param {Stretch} q @param {number} i 0 right, 1 left @param {number} p */
  const foot = (q, i, p) => {
    const A = i ? q.L : q.R, F = st.feet, on = q.m ? STANCE : 0, end = ring || !q.m ? 1e9 : q.m;
    let k = 0; while (k < A.length - 1 && p >= Math.min(end, A[k + 1][0] - on)) k++;
    const a = A[k], b = A[k + 1];
    let u = 0;
    if (b) { const t0 = q.m ? (ring ? a[0] + STANCE : Math.max(0, a[0] + STANCE)) : b[0] - 0.7, t1 = Math.min(end, b[0] - on); u = t1 > t0 ? Math.min(1, Math.max(0, (p - t0) / (t1 - t0))) : 0; }
    st.down[i] = u > 0 && u < 1 ? 0 : 1;
    if (!b || u <= 0) { F[i * 3] = a[1]; F[i * 3 + 1] = a[2]; F[i * 3 + 2] = 0; return; }
    const e = u * u * (3 - 2 * u), far = Math.hypot(b[1] - a[1], (b[2] - a[2]) / sl) / (0.78 * st.H);
    F[i * 3] = a[1] + (b[1] - a[1]) * e; F[i * 3 + 1] = a[2] + (b[2] - a[2]) * e; F[i * 3 + 2] = Math.sin(Math.PI * Math.pow(u, 0.8)) * 0.075 * st.H * Math.min(1, 0.35 + far);
  };

  /** Where the walker is at second t, and its feet. @param {number} t */
  way.at = (t) => {
    const on = base(t); st.d = on.d; st.gone = on.gone; st.speed = on.speed; st.stop = on.stop; st.still = on.still; st.turned = on.turned; t += lead;
    if (loop) { t -= shift; t -= Math.floor(t / loop) * loop; } else if (t < 0) t = 0;
    let k = 0; while (k < S.length - 1 && t >= S[k].t1) k++;
    const q = S[k], g = legAt(q, t), f = q.m ? along(g, t) : 0, p = stepsAt(q, t);
    st.x = g.x0 + (g.x1 - g.x0) * f; st.y = g.y0 + (g.y1 - g.y0) * f;
    st.H = Math.round(hAt(st.x, st.y)); st.turn = g.yaw; st.face = Math.cos(g.yaw) < -1e-9 ? -1 : 1; st.heights = q.n0 + (q.m ? (p / q.m) * q.n : 0);
    st.moving = q.m ? (ring ? 1 : Math.max(0, Math.min(1, p / 0.7, (q.m - p) / 0.7))) : 0;
    foot(q, 0, p); foot(q, 1, p);
    const c = q.m ? (p - (q.first ? 1 : 2) + STANCE) / 2 : 0;           // the cycle: 0 where the right foot comes down
    st.stride = c - Math.floor(c);
    st.strideLen = q.m ? (2 * q.n * st.H) / q.m : 0;
    return st;
  };

  /** Put the last at() on a solid body, whose root is on whole px. @template T @param {T} R @returns {T} */
  way.pose = (R) => {
    const p = /** @type {any} */ (R).pose, c0 = Math.cos(st.turn), f = c0 < -1e-9 ? -1 : 1, c = Math.abs(c0) < 1e-9 ? 0 : Math.abs(c0), s = Math.sin(st.turn);
    p.yaw = st.turn; p.dx = st.x - Math.round(st.x); p.dy = st.y - Math.round(st.y); p.legs = st.moving > 0 ? 'walk' : 'free'; p.swing = 0.4 * st.moving; p.stride = f > 0 ? st.stride : (st.stride + 0.5) % 1;
    for (let i = 0; i < 2; i++) {
      // the right foot is the near one of a body that looks to the right, the far one of a body that looks to the left
      const to = (i === 0) === f > 0 ? 0 : 1, X = f * (st.feet[i * 3] - st.x), D = (st.feet[i * 3 + 1] - st.y) / sl;
      p.feet[2 * to] = flat ? X : X * c + D * s; p.feet[2 * to + 1] = st.feet[i * 3 + 2]; p.feetZ[to] = flat ? (to ? -1 : 1) * wide * st.H : D * c - X * s;
    }
    return R;
  };

  /** @type {Footfall[]} */ const falls = way.falls = [];
  for (const q of S) for (const side of [1, -1]) {
    const A = side > 0 ? q.R : q.L;
    for (let k = 1; k < A.length; k++) {
      const to = q.m ? (ring ? A[k][0] - STANCE : Math.min(q.m, A[k][0] - STANCE)) : A[k][0];
      if (to <= 0 || to > (q.m || 9) || (A[k][1] === A[k - 1][1] && A[k][2] === A[k - 1][2])) continue;
      let a = q.t0, b = q.t1; for (let n = 0; n < 34; n++) { const c = (a + b) / 2; if (stepsAt(q, c) < to) a = c; else b = c; }
      const t = b + shift - lead; if (!loop && t < 0) continue; falls.push({ t: loop ? t - Math.floor(t / loop + 1e-9) * loop : t, x: A[k][1], y: A[k][2], side, H: Math.round(hAt(A[k][1], A[k][2])), turn: legAt(q, b).yaw });
    }
  }
  falls.sort((a, b) => a.t - b.t);
  way.heights = n0;
}
