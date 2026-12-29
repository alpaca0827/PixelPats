// @ts-check
// members/folding — a way of members.js: AS ONE SHEET that bends, twists, pinches to a line and swells into a ball. Hundreds or thousands: birds before
// they roost, a shoal of silver, sparks, smoke of grains, a sign written in the air.
//
//   const flock = life.add(createMembers({ go: folding({ box: [40, 12, 560, 176] }), row: STARLINGS, colors: [INK[0], INK[1], DUSK[2]] }));
//   flock.chase(0, hawk.x, hawk.y, 36);                              // every tick: they part before it and close behind it
//   createMembers({ go: folding({ poses: [{ path: S }, { ball: [320, 120, 60] }] }), count: 2000 })       // your shapes, in turn
//
// folding({ ... })
//   box      [x, y, w, h] px the sheet fills (a tenth from every side of the frame; with `poses` the box round them)
//   period   10 s, one round of its changes (a loop: whole rounds) · phase 0 .. 1 where it starts
//   fold     1, how much it bends and twists · bloom 1, how far it swells (0 never; roundest half a period in)
//   wave     0 .. 1 (0) how strongly density pulses run through it: a dark band, wings broadside
//   speed    20 px/s with which they circle inside it; 0: each keeps its place in the sheet and it is the sheet that moves, which is calmest
//   roam     4 px each strays from its place
//   poses    the shapes it takes, and when: to match a picture, to write a sign, to hit a beat. One or more, each with its moment `at`,
//            0 .. 1 of the round (evenly spread when left out):
//     { at, path: [[x, y, half, depth], …] }   it lies along this curve, tail first: px, half its breadth there (a tenth of the height of the
//                                              box), depth 0 near .. 1 far (.5)
//     { at, ball: [x, y, r], turn }            it is a ball; turn: degrees its far side leads by. It can be a hollow shell with a dense belt round
//        it, and roll: belt 0 .. 1 the share of them in the belt (0) | width .3 half its breadth, of the radius | hollow 0 .. 1 how empty the inside is
//        (as `belt`) | turns whole turns a round (0) | axis [0, 75, 0] degrees: which way the axis of the turn points in the picture (0 right, 90
//        down), how far it leans to the eye, how far the turn is at the start | lean 50 degrees from that axis to the belt's own: 0 an equator,
//        90 a hoop over both poles. `wave` sends a denser stretch round the belt
//   Between two poses it bends from one into the other and keeps its length, and the last leads back into the first. `fold` still twists it
//   (0: flat to the eye); `bloom` is not read.
//
// Dense ones should be calm: neighbours stay together and wings beat slowly, since thousands of small things that pass one another shimmer.
// Rules (members/flock.js), what the kit can do (members/shared.js): as for every way that keeps a shape.

import { hash2 } from '../core/rng.js';
import { takes } from '../core/options.js';
import { lineAt, lineFrom, linePoint, straight } from '../path/shared.js';
import { clamp01 } from '../core/math.js';
import { GO, LENGTHS, SIN, SM, SN, TAU, V_F1, V_LAP, V_T, eased, flock, frac } from './shared.js';

const OPTIONS = takes('folding', `${GO} fold bloom poses`);
// stations along the sheet, floats per station, how far past its ends strays may sit
const STATIONS = 56, ST = 13, SPAN = 1.5;

// a pose at a moment: half length px, how much of a ball, middle x, y; then per station heading, half breadth px, depth px
const POSE_L = 0, POSE_K = 1, POSE_X = 2, POSE_Y = 3, POSE_N = 4, REACH = 0.88, FULL = 1.2;     // (members fill .82 of the sheet, the last few are strays)
/** The poses of a ribbon, each read once into rows of numbers; at(p) mixes the ones round p (rounds) into `now`.
 *  Lengths and headings are mixed, never places: a curve on its way into another keeps its length and its smoothness.
 *  @param {ArrayLike<any>} poses @param {number} mx @param {number} my @param {number} bh the middle and the height of the box */
function poseTable(poses, mx, my, bh) {
  const n = poses.length, size = POSE_N + (STATIONS + 1) * 3, rows = /** @type {Float64Array[]} */ ([]), when = new Float64Array(n), now = new Float64Array(size), wide = bh * 0.1;
  if (n < 1) throw new Error('folding: poses is a list of one pose or more');
  const belts = Array.from(poses, beltOf), belt = belts.some((b) => b && b.on) ? new Float64Array(BELT_N) : null;
  for (let i = 0; i < n; i++) {
    const { path, ball, turn = 0, at = i / n } = poses[i], row = new Float64Array(size);
    when[i] = at;
    if (i && !(at > when[i - 1]) || at < 0 || at >= 1) throw new Error(`folding: poses[${i}].at is a share of the round, 0 .. 1, later than the pose before it`);
    if (ball) {
      row[POSE_L] = ball[2] * 1.05 * FULL; row[POSE_K] = 1; row[POSE_X] = ball[0] - mx; row[POSE_Y] = ball[1] - my;
      for (let m = 0; m <= STATIONS; m++) { row[POSE_N + m * 3] = (turn * Math.PI) / 180; row[POSE_N + m * 3 + 1] = ball[2] * FULL; }
    } else {
      if (!path || path.length < 2) throw new Error(`folding: poses[${i}] is { path: [[x, y, width?, depth?], ...] } with two points or more, or { ball: [x, y, r] }`);
      const F = lineFrom(path[0][0], path[0][1], (path.length - 1) * 16 + 2), S = linePoint(), W = [wide], D = [0], pt = (/** @type {number} */ j) => path[Math.min(path.length - 1, Math.max(0, j))];
      const of = (/** @type {number} */ j, /** @type {number} */ k, /** @type {number} */ none) => pt(j)[k] ?? none;
      W[0] = of(0, 2, wide); D[0] = of(0, 3, 0.5);
      for (let j = 0; j < path.length - 1; j++) for (let q = 1; q <= 16; q++) {
        const u = q / 16, u2 = u * u, u3 = u2 * u, cr = (/** @type {number} */ k, none = 0) => { const a = of(j - 1, k, none), b = of(j, k, none), c = of(j + 1, k, none), d = of(j + 2, k, none);
          return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (3 * b - a - 3 * c + d) * u3); };
        straight(F, cr(0), cr(1), 1); W.push(cr(2, wide)); D.push(cr(3, 0.5));
      }
      const len = F.len, h = (2 * SPAN) / STATIONS;
      row[POSE_L] = len / (2 * REACH);
      lineAt(S, F, len / 2); row[POSE_X] = S.x - mx; row[POSE_Y] = S.y - my;
      for (let m = 0, was = NaN; m <= STATIONS; m++) {
        const d = clamp01(((m * h - SPAN) / REACH + 1) / 2) * len, e = POSE_N + m * 3;
        lineAt(S, F, d);
        let a = Math.atan2(S.ty, S.tx), j = 0;
        if (was === was) a += TAU * Math.round((was - a) / TAU);
        while (j < F.n - 2 && F.s[j + 1] < d) j++;
        const f = clamp01((d - F.s[j]) / Math.max(1e-6, F.s[j + 1] - F.s[j]));
        row[e] = was = a; row[e + 1] = Math.max(1, W[j] + (W[j + 1] - W[j]) * f) * FULL; row[e + 2] = (D[j] + (D[j + 1] - D[j]) * f - 0.5) * bh * 0.96;
      }
    }
    rows.push(row);
  }
  // headings: each pose takes the whole turn nearest to the one before it, and the round may close a turn further on
  const mean = (/** @type {Float64Array} */ r) => { let a = 0; for (let m = 0; m <= STATIONS; m++) a += r[POSE_N + m * 3]; return a / (STATIONS + 1); };
  for (let i = 1; i < n; i++) { const by = TAU * Math.round((mean(rows[i - 1]) - mean(rows[i])) / TAU); for (let m = 0; by && m <= STATIONS; m++) rows[i][POSE_N + m * 3] += by; }
  const lap = TAU * Math.round((mean(rows[n - 1]) - mean(rows[0])) / TAU);
  const time = (/** @type {number} */ i) => when[((i % n) + n) % n] + Math.floor(i / n), WT = [0, 0, 0, 0];
  return { now, belt, at: (/** @type {number} */ p) => {
    const f = frac(p);
    let i = n - 1;
    while (i >= 0 && when[i] > f) i--;                          // i = -1: between the last pose of a round and the first
    const t0 = time(i - 1), t1 = time(i), t2 = time(i + 1), t3 = time(i + 2), d = t2 - t1, u = (f - t1) / d, u2 = u * u, u3 = u2 * u;
    const g1 = (u3 - 2 * u2 + u) * d, g2 = (u3 - u2) * d, a = g1 / (t2 - t0), b = g2 / (t3 - t1);      // a smooth curve through the poses in time
    WT[0] = -a; WT[1] = 2 * u3 - 3 * u2 + 1 - b; WT[2] = -2 * u3 + 3 * u2 + a; WT[3] = b;
    now.fill(0);
    for (let j = 0; j < 4; j++) {
      const m = i - 1 + j, r = rows[((m % n) + n) % n], w = WT[j], more = lap * Math.floor(m / n) * w;
      for (let q = 0; q < size; q++) now[q] += r[q] * w;
      if (more) for (let q = POSE_N; q < size; q += 3) now[q] += more;
    }
    now[POSE_K] = clamp01(now[POSE_K]);
    if (!belt) return;
    belt.fill(0);
    let sum = 0;                                                // the balls of now alone say how a ball is filled and stands
    for (let j = 0; j < 4; j++) if (belts[(((i - 1 + j) % n) + n) % n]) sum += WT[j];
    if (sum < 1e-6) return;
    for (let j = 0; j < 4; j++) {
      const b = belts[(((i - 1 + j) % n) + n) % n], w = WT[j] / sum;
      if (!b) continue;
      belt[BELT] += b.belt * w; belt[BREADTH] += b.width * w; belt[HOLLOW] += b.hollow * w;
      const f = TAU * (b.turns * p + b.start), cs = Math.cos(f), sn = Math.sin(f);
      for (let c = 0; c < 3; c++) {                             // its frame, turned about its axis (Rodrigues), column by column
        const [x, y, z] = b.frame[c], [ax, ay, az] = b.axis, on = (ax * x + ay * y + az * z) * (1 - cs);
        belt[FRAME + c * 3] += w * (x * cs + (ay * z - az * y) * sn + ax * on);
        belt[FRAME + c * 3 + 1] += w * (y * cs + (az * x - ax * z) * sn + ay * on);
        belt[FRAME + c * 3 + 2] += w * (z * cs + (ax * y - ay * x) * sn + az * on);
        belt[SPIN + c] += w * TAU * b.turns * b.axis[c];
      }
    }
    square(belt, FRAME);
  } };
}

// How a ball is filled and how it turns: the share of the members in its belt, half the breadth of the belt and how empty
// the inside is (0 .. 1), then a frame of three columns (two in the plane of the belt, its normal) and the turn, rad a
// round, all as they are seen: x right, y down, z away from the eye
const BELT = 0, BREADTH = 1, HOLLOW = 2, FRAME = 3, SPIN = 12, BELT_N = 15;
/** @param {any} pose @returns {{ on: boolean, belt: number, width: number, hollow: number, turns: number, start: number, axis: number[], frame: number[][] } | null} */
function beltOf(pose) {
  if (!pose.ball) return null;
  const { belt = 0, width = 0.3, hollow = belt, turns = 0, lean = 50 } = pose, [az, el, from] = [0, 1, 2].map((k) => ((pose.axis?.[k] ?? [0, 75, 0][k]) * Math.PI) / 180), l = (lean * Math.PI) / 180;
  if (turns !== Math.round(turns)) throw new Error(`folding: a ball turns a whole number of times a round (turns: ${turns})`);
  const w = [Math.cos(el) * Math.cos(az), Math.cos(el) * Math.sin(az), -Math.sin(el)];
  const cross = (/** @type {number[]} */ a, /** @type {number[]} */ b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (/** @type {number[]} */ a) => { const m = Math.hypot(...a); return a.map((v) => v / m); };
  const side = unit(cross(w, Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), up = cross(side, w);                  // two directions square to the axis
  const normal = w.map((v, k) => v * Math.cos(l) + up[k] * Math.sin(l));
  return { on: belt > 0 || hollow > 0 || turns !== 0, belt, width, hollow, turns, start: from / TAU, axis: w, frame: [side, cross(normal, side), normal] };
}
/** three columns made square to each other and one long, the third first @param {Float64Array} m @param {number} o */
function square(m, o) {
  const scale = (/** @type {number} */ c) => { const q = 1 / (Math.sqrt(m[c] * m[c] + m[c + 1] * m[c + 1] + m[c + 2] * m[c + 2]) || 1); m[c] *= q; m[c + 1] *= q; m[c + 2] *= q; };
  const x = o, y = o + 3, z = o + 6;
  scale(z);
  const d = m[x] * m[z] + m[x + 1] * m[z + 1] + m[x + 2] * m[z + 2];
  m[x] -= d * m[z]; m[x + 1] -= d * m[z + 1]; m[x + 2] -= d * m[z + 2]; scale(x);
  m[y] = m[z + 1] * m[x + 2] - m[z + 2] * m[x + 1]; m[y + 1] = m[z + 2] * m[x] - m[z] * m[x + 2]; m[y + 2] = m[z] * m[x + 1] - m[z + 1] * m[x];
}

/** As one sheet (the header).
 * @param {{ box?: ArrayLike<number>, period?: number, phase?: number, wave?: number, roam?: number, speed?: number, fold?: number, bloom?: number,
 *   poses?: ArrayLike<{ path?: ArrayLike<ArrayLike<number>>, ball?: ArrayLike<number>, turn?: number, at?: number,
 *     belt?: number, width?: number, hollow?: number, turns?: number, axis?: ArrayLike<number>, lean?: number }> }} [o] */
export const folding = (o = {}) => ({ ...o, lengths: LENGTHS, make: (/** @type {any} */ h, /** @type {any} */ q) => {
  OPTIONS(h);
  const marks = h.poses ? Array.from(h.poses).flatMap((/** @type {any} */ { path, ball: b }) => (b ? [[b[0] - b[2], b[1] - b[2]], [b[0] + b[2], b[1] + b[2]]] : Array.from(path ?? []))) : null;
  return flock(h, q, { kind: 'folding', marks, form: (X) => sheet(h, X) });
} });

/** @param {any} h @param {import('./shared.js').Flight} X @returns {import('./shared.js').Form} */
function sheet(h, { V, A, B, C, R, H, mx, my, bw, bh, goal, speed, roam, wave, phase, seed }) {
  const fold = h.fold ?? 1, bloom = h.bloom ?? 1, ph = new Float64Array(8);
  for (let k = 0; k < 8; k++) ph[k] = (hash2(k, 21, seed) - 0.5) * 0.16;
  const Lr = bw * 0.55, ball = Math.min(bh * 0.42, bw * 0.4), Wr = Math.min(bh * 0.24, ball), Dr = bh * 0.05, Zr = bh * 0.24;

  // a sheet along a curve that bends (its heading is a sum of slow waves), twists and swells into a ball
  const Q = new Float64Array((STATIONS + 1) * ST), Q0 = Q.slice(), PSI = new Float64Array(STATIONS + 1), G = new Float64Array(12);
  const drawn = h.poses ? poseTable(h.poses, mx, my, bh) : null;
  const table = (/** @type {Float64Array} */ q, /** @type {number} */ t) => {
    const p = V[V_F1] * t + phase, p1 = TAU * p, p2 = 2 * p1, h = (2 * SPAN) / STATIONS, mid = STATIONS >> 1;
    if (drawn) drawn.at(p);
    const k = drawn ? drawn.now[POSE_K] : eased(0.25, 0.95, 0.5 - 0.5 * Math.cos(p1)) * 0.95 * bloom, flat = (1 - k) * fold;
    const L = drawn ? drawn.now[POSE_L] : Lr + (ball * 1.05 - Lr) * k, W0 = Wr + (ball - Wr) * k, D0 = Dr + (ball * 0.9 - Dr) * k;
    const right = 5 * (0.55 + 0.45 * Math.cos(p1 - 0.3 + TAU * ph[4])), left = 1.3 * (0.5 + 0.5 * Math.sin(p1 + 1 + TAU * ph[5]));
    for (let m = 0; m <= STATIONS; m++) {
      const s = m * h - SPAN, r = s > 0.15 ? s - 0.15 : 0, l = s < -0.4 ? -s - 0.4 : 0;
      PSI[m] = drawn ? drawn.now[POSE_N + m * 3] : flat * (0.25 * Math.sin(p1 + 0.4 + TAU * ph[0]) + 0.85 * Math.sin(2.2 * s + p1 + 2.2 + TAU * ph[1])
        + 0.35 * Math.sin(4.1 * s - p2 + 0.5 + TAU * ph[2]) - right * Math.pow(r, 1.6) + left * Math.pow(l, 1.6));
    }
    q[mid * ST] = q[mid * ST + 1] = 0;
    for (let m = mid + 1; m <= STATIONS; m++) { const a = (PSI[m] + PSI[m - 1]) / 2; q[m * ST] = q[(m - 1) * ST] + Math.cos(a) * h * L; q[m * ST + 1] = q[(m - 1) * ST + 1] + Math.sin(a) * h * L; }
    for (let m = mid - 1; m >= 0; m--) { const a = (PSI[m] + PSI[m + 1]) / 2; q[m * ST] = q[(m + 1) * ST] - Math.cos(a) * h * L; q[m * ST + 1] = q[(m + 1) * ST + 1] - Math.sin(a) * h * L; }
    if (drawn) {                                               // the curve as it was drawn, sheet and depth with it
      const N0 = drawn.now, deep = bh * 0.17;
      if (drawn.belt && q === Q) {                             // the ball as it stands, told in its own three directions (along, across, through)
        const F = drawn.belt, a = PSI[mid], ca = Math.cos(a), sa = Math.sin(a), tw = flat * 0.6 * (1.15 * Math.sin(0.3 - p1 + TAU * ph[3]) + 0.6 * Math.sin(p2)) + k * 1.2, ct = Math.cos(tw), st = Math.sin(tw);
        for (let c = 0; c < 4; c++) {
          const x = F[FRAME + c * 3], y = F[FRAME + c * 3 + 1], z = F[FRAME + c * 3 + 2], s = c === 3 ? V[V_F1] : 1;
          G[c] = (x * ca + y * sa) * s; G[4 + c] = ((y * ca - x * sa) * ct + z * st) * s; G[8 + c] = ((x * sa - y * ca) * st + z * ct) * s;
        }
      }
      for (let m = 0; m <= STATIONS; m++) {
        const s = m * h - SPAN, a = PSI[m], ca = Math.cos(a), sa = Math.sin(a), e = m * ST, w = Math.max(1, N0[POSE_N + m * 3 + 1]), d = w * (0.28 + 0.62 * k);
        const tw = flat * 0.6 * (1.15 * Math.sin(2.4 * s - p1 + 0.3 + TAU * ph[3]) + 0.6 * Math.sin(p2 + 1.2 * s)) + k * 1.2, ct = Math.cos(tw), st = Math.sin(tw);
        q[e] += N0[POSE_X]; q[e + 1] += N0[POSE_Y]; q[e + 2] = N0[POSE_N + m * 3 + 2];
        q[e + 3] = -w * ct * sa; q[e + 4] = w * ct * ca; q[e + 5] = w * st;
        q[e + 6] = d * st * sa; q[e + 7] = -d * st * ca; q[e + 8] = (d + deep * flat) * ct;      // (as deep as a flock is: near and far ones mix)
        q[e + 9] = L * ca; q[e + 10] = L * sa;
      }
      return k;
    }
    let cx = 0, cy = 0, cw = 0, yy = 0;
    for (let m = 0; m <= STATIONS; m++) { const s = m * h - SPAN, w = Math.exp(-1.6 * s * s), y = q[m * ST + 1]; cx += q[m * ST] * w; cy += y * w; yy += y * y * w; cw += w; }
    cx /= cw; cy /= cw;
    const tall = (yy / cw - cy * cy) / (bh * bh * 0.05), low = 1 / Math.sqrt(1 + tall * tall);      // a curve too tall for the box leans away from the eye
    cx = bw * 0.07 * Math.sin(p1 + 1.1) - cx; cy = bh * 0.06 * Math.sin(p2) - cy * low;
    for (let m = 0; m <= STATIONS; m++) {
      const s = m * h - SPAN, a = PSI[m], tx = Math.cos(a), ty = Math.sin(a) * low, tl = Math.sqrt(tx * tx + ty * ty) || 1, ca = tx / tl, sa = ty / tl, e = m * ST;
      const tw = fold * (1.15 * Math.sin(2.4 * s - p1 + 0.3 + TAU * ph[3]) + 0.6 * Math.sin(p2 + 1.2 * s)) + k * 1.2;
      const w = W0 * (1 + flat * 0.45 * Math.sin(3.4 * s + p1 + 1.7)), ct = Math.cos(tw), st = Math.sin(tw);
      q[e] += cx; q[e + 1] = q[e + 1] * low + cy; q[e + 2] = (1 - k) * Zr * Math.sin(1.9 * s + p1 + 0.6);
      q[e + 3] = -w * ct * sa; q[e + 4] = w * ct * ca; q[e + 5] = w * st;
      q[e + 6] = D0 * st * sa; q[e + 7] = -D0 * st * ca; q[e + 8] = D0 * ct;
      q[e + 9] = L * tx; q[e + 10] = L * ty;
    }
    return k;
  };
  const fly = (/** @type {number} */ n, /** @type {import('./shared.js').Places} */ to) => {
    const PX = to.x, PY = to.y, PD = to.d, PU = to.vx, PW = to.vy;
    const t = V[V_T], k = table(Q, t), dt = 1 / 60;
    table(Q0, t - dt);
    for (let e = 0; e < Q.length; e += ST) { Q[e + 11] = (Q[e] - Q0[e]) / dt; Q[e + 12] = (Q[e + 1] - Q0[e + 1]) / dt; }
    const lap = V[V_LAP] * t, p1 = V[V_F1] * t + phase, p2 = 2 * p1, p3 = 3 * p1, om = TAU * V[V_LAP], stray = V[V_F1] * 5 * t;
    // two waves of density: one runs along the curve, one round with the members. In a ball it is the second that shows: the
    // first would cut the ball into upright slices and dent its outline
    const crowd = (0.055 + 0.055 * k) * wave, pulse = 0.085 * (1 - 0.7 * k) * wave, wob = bh * 0.033 * fold, S1 = STATIONS / (2 * SPAN);
    const zk = 0.5 / (Zr + Wr), ox = goal[0], oy = goal[1], soft = drawn ? 1 - k : 0;
    const band = drawn?.belt, kb = band ? eased(0, 1, k) : 0, share = band ? band[BELT] * 1.12 : 0, breadth = band ? band[BREADTH] : 0, hollow = band ? clamp01(band[HOLLOW]) : 0;
    for (let i = 0; i < n; i++) {
      const th0 = A[i] + lap, th = th0 + crowd * SIN[((th0 - p1) * SN) & SM], g = 1 + k * B[i], rr = R[i] * g;
      let c = C[i] * g, a0 = rr * SIN[((th + 0.25) * SN) & SM], b = rr * SIN[(th * SN) & SM];
      if (soft > 0) {                                            // a drawn curve: even to its ends, thick along its middle, thin at its edges
        const m = a0 < 0 ? -a0 : a0, e = b < 0 ? -b : b;
        a0 = m < 0.82 ? a0 * (1 + soft * (0.22 - 0.33 * a0 * a0)) : (a0 < 0 ? -1 : 1) * (0.82 + (m - 0.82) * (1 - 0.6 * soft));
        b *= 1 - soft * (0.62 - 0.76 * e);
      }
      let va = -om * b, vb = om * a0, vc = 0;                    // what it does in the shape, by the second
      if (kb > 0) {                                              // out of the inside to the shell, the belt's own into the belt, and all of it turned
        const rho = Math.sqrt(R[i] * R[i] + C[i] * C[i]), x = H[i] * 13;
        let r = rho * g, lat = C[i] / rho;
        if (rho < 0.83) {                                        // (the few strays stay outside)
          const q = (rho - 0.02) * 1.25, m = clamp01((share - x + Math.floor(x)) * 8), off = lat < 0 ? -lat : lat;
          const shell = 0.74 + 0.12 * q + m * (0.06 - 0.12 * q + 0.5 * breadth * (q - 0.5));
          r += (shell - r) * (m > hollow ? m : hollow); lat += m * (breadth * lat * Math.sqrt(off) - lat);
        }
        const h = r * lat, w = r * Math.sqrt(Math.max(0, 1 - lat * lat)), q1 = w * SIN[((th + 0.25) * SN) & SM], q2 = w * SIN[(th * SN) & SM], u1 = -om * q2, u2 = om * q1;
        const a1 = G[0] * q1 + G[1] * q2 + G[2] * h, b1 = G[4] * q1 + G[5] * q2 + G[6] * h, c1 = G[8] * q1 + G[9] * q2 + G[10] * h;
        va += (G[0] * u1 + G[1] * u2 + G[7] * c1 - G[11] * b1 - va) * kb; vb += (G[4] * u1 + G[5] * u2 + G[11] * a1 - G[3] * c1 - vb) * kb; vc = (G[8] * u1 + G[9] * u2 + G[3] * b1 - G[7] * a1) * kb;
        a0 += (a1 - a0) * kb; b += (b1 - b) * kb; c += (c1 - c) * kb;
      }
      const a = a0 + pulse * SIN[((1.3 * a0 + 0.35 * b - p1) * SN) & SM];
      let u = (a + SPAN) * S1; u = u < 0 ? 0 : u > STATIONS - 0.001 ? STATIONS - 0.001 : u;
      const m = u | 0, f = u - m, e = m * ST, j = e + ST, own = H[i];
      const ux = Q[e + 3] + (Q[j + 3] - Q[e + 3]) * f, uy = Q[e + 4] + (Q[j + 4] - Q[e + 4]) * f;
      PX[i] = ox + Q[e] + (Q[j] - Q[e]) * f + b * ux + c * (Q[e + 6] + (Q[j + 6] - Q[e + 6]) * f)
        + wob * (SIN[((0.49 * a + 0.37 * b + p2) * SN) & SM] + 0.5 * SIN[((1.32 * a - 0.81 * b - p3) * SN) & SM]) + roam * SIN[((own * 9 + (1 + (i & 1)) * stray) * SN) & SM];
      PY[i] = oy + Q[e + 1] + (Q[j + 1] - Q[e + 1]) * f + b * uy + c * (Q[e + 7] + (Q[j + 7] - Q[e + 7]) * f)
        + wob * (SIN[((0.59 * a - 0.46 * b - p1 + 0.3) * SN) & SM] + 0.5 * SIN[((p2 - 1.13 * a - b) * SN) & SM]) + roam * SIN[((own * 5 + (1 + (i & 2)) * stray) * SN) & SM];
      const z = Q[e + 2] + (Q[j + 2] - Q[e + 2]) * f + b * (Q[e + 5] + (Q[j + 5] - Q[e + 5]) * f) + c * (Q[e + 8] + (Q[j + 8] - Q[e + 8]) * f), d = 0.5 + z * zk;
      PD[i] = d < 0 ? 0 : d > 0.999 ? 0.999 : d;
      PU[i] = Q[e + 11] + va * Q[e + 9] + vb * ux + vc * Q[e + 6]; PW[i] = Q[e + 12] + va * Q[e + 10] + vb * uy + vc * Q[e + 7];
    }
  };
  return {
    fly, runs: true, flash: { by: wave, r: 0.8, a: 1, wide: true },
    sow(i, u, v, w, stray) {                                   // a ball: angle, radius in its plane, height; strays outside
      const c = 2 * v - 1, rho = stray < 0.07 ? 0.85 + 0.45 * hash2(i, 6, seed) : 0.02 + 0.8 * Math.pow(w, 0.55);
      A[i] = u; R[i] = Math.sqrt(1 - c * c) * rho; C[i] = c * rho; B[i] = 0.42 * (1 / rho - 1);
    },
    // (it moves by itself: less than half a lap is none)
    rates(T, whole) { const lap = speed / (4 * bw * 0.5); V[V_LAP] = T > 0 ? Math.round(lap * T) / T : whole(lap); },
  };
}
