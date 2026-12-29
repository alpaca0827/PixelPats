// @ts-check
// paint/form-land — LAND FROM ITS CREST LINES, seen by somebody who stands in it: dunes, snow drifts, a ploughed hill, downs, a dyke, the bank
// of a river. Draw every crest in plan and say how steep the land falls on either side of it. Out come the px that are land, the way
// each of them faces under the scene's sun (a lit side, a lee side up to its knife edge, the shade it throws), its place on the
// ground, so that ripples and furrows lie on it, and the row anybody who walks there stands on. The look is yours: any material, wear and pattern.
//
//   const land = formLand({ w: 640, h: 360, view: { horizon: 170, eye: 6 }, sun: env.sun, crests: [     // [right, ahead, high], any unit
//     { line: [[-34, 60, 5], [-6, 42, 7], [5, 30, 5], [0, 21, 2]], left: { fall: 12 }, right: { fall: 33 } },       // sand at rest: 33°
//   ] });
//   paintSurface(layer, land.shape, land, { ramp: SAND, pattern: patternOf('ripples', { cell: 5 }) }, { z: Z.WALL });
//   const M = camel.live({ x: 40, ground: land.walk(0) });                                    // a body on four legs (body/onFour.js) walks along crest 0
//
// It is a FORM (form-frame.js) with its own shape: any material, wear and pattern goes on it. formHeight gives relief to a face whose outline
// you draw; formPlane is one flat ground; ridgeline (world/lanes.js) is a far silhouette. This one is for ground whose PICTURE is its crest.
//
// OPTIONS
//   w, h      px of the picture, required · x 0: its first column (−80 with w 800: ground past both edges)
//   view      { horizon: the row it lies on, required; eye 6: how high the eye is over height 0; mid w / 2: the column it looks at;
//             lens 800: px a thing 1 wide has at a distance of 1 (at 640 × 360, scaled): longer = flatter and nearer, as from afar }
//   crests    [{ line, near, far | left, right, round }]   line: [right of the middle, distance, height] … rounded through its points; or
//             seen: [column, row, distance] …, the points as they are to stand IN THE PICTURE. One point is a heap. A crest that ends in
//             height 0 runs out. Its two sides by where they lie: near and far of a line that runs across, left and right of one that
//             runs into the distance (its first and last point decide):
//               { fall: degrees at the crest (14), soft: 0 … 1 }   soft 0: straight down until it meets something (a lee of sand 33, a cut
//               bank 60, a roof); .6: ever flatter, level after 2.5 times as far (a slope the wind climbs, 6 to 15; a hill); 1: it never
//               quite ends. fall 0: a plateau. Left out: 0 from 25° on, else .6
//             round: units over which the crest is rounded (0 where a side is straight: a knife edge; else a fifth of the slope)
//   ground    0: the height the crests stand on, or (right, distance) => height · blend: units of height over which two soft slopes run
//             into each other (a tenth of the crest) · swell [high, long]: slow unevenness of it all ([0, 1])
//   flood     a height: what lies lower is water. Those px are `water`, another shape, and no land
//   from, to  the distances drawn (from the foot of the picture to 400 × eye). Another plane, another call: the far dunes on a far layer
//   sun       env.sun (dir, face, wrap): the light the px are turned to. front −.9 … .9 (.7 × face): how much it comes from the viewer's side ·
//             relief 3.6: how far apart gentle slopes are drawn (1: as in nature) · bands 8: tones over the whole range · vary .8: how unruly
//             their borders are · shadow true: crests throw their shade over the land · lip 1: bands the lit edge of a knife is lighter
//   drape 1   how far patterns follow the slope (0: they lie as if the land were level) · seed 1 · unit
//
// RESULT, beside what every form has
//   shape         all the land. Its part ids: 1 the ground, side(k, 'near' | 'far' | 'left' | 'right') a side of crest k: paintSurface(…, { part })
//   lee, water    shapes: the sides that fall straight, steeper than 20° (no ripples there: sand slides); what is flooded
//   walk(line, { even: 8 })  → (column) => row, the ground line for legs (`terrain`): along crest k, or along a path of your own, [[right, distance],
//                 …] from left to right in the picture. even: px it is smoothed over. walk(…).size(column): px a unit has there
//   squash        height / width of level ground at the foot of the picture, where patterns have their full size: ripples 4 px apart there
//                 have a cell of [60, 4 / land.squash]
//   heightAt(right, distance) · project(right, distance, height, out) → [column, row, px a unit has there]
//   place(column, row, out) → true and [right, distance, height] of the ground that shows there: to set down a stone, a print, a blade
//
// LIGHT. The normals run along the sun's own axis in whole bands, so every slope takes flat tones: the ramp holds the MATERIAL (body its middle
// step), the key makes light and shade. Give sun.face .5 to .6 and an ambient of a third. A ramp written as it must SHOW on level ground:
// rampFor(SHOWN, lightModel(env), { layer, facing: land.level }).map((a) => a.hex) (gfx/shade.js).
// LIMITS. No overhang. The view is baked: it stands still, or pans along its own layer (x, w). 640 × 360 px with five crests take .3 s.

import { valueNoise } from '../core/rng.js';
import { scaleOf } from '../core/scale.js';
import { takes } from '../core/options.js';

/** @typedef {{ fall?: number, soft?: number }} LandSide
 * @typedef {{ line?: ReadonlyArray<ArrayLike<number>>, seen?: ReadonlyArray<ArrayLike<number>>, near?: LandSide, far?: LandSide, left?: LandSide, right?: LandSide, round?: number }} LandCrest
 * @typedef {import('./form-shape.js').Shape} Shape */

const RAD = Math.PI / 180, PIECES = 24, LEAP = 8, GROW = 0.02, Q = 6;
const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => (v < a ? a : v > b ? b : v);
/** patterns are laid out up to this many surface px to the px; past it the ground is edge-on */
const STRETCH = 40;

/** a rounded line through points of three numbers, PIECES between two of them @param {ReadonlyArray<ArrayLike<number>>} p */
function through(p) {
  if (p.length < 2) return Float64Array.from([p[0][0], p[0][1], p[0][2], p[0][0] + 1e-3, p[0][1], p[0][2]]);
  const out = new Float64Array(((p.length - 1) * PIECES + 1) * 3);
  for (let i = 0, o = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    for (let k = 0; k < PIECES + (i === p.length - 2 ? 1 : 0); k++) for (let q = 0; q < 3; q++) {
      const t = k / PIECES, v = 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      out[o++] = q === 2 ? Math.max(0, v) : v;
    }
  }
  return out;
}

/** … and beside every point the way the line runs there and how much it climbs, evened out over its neighbours: [right, distance, height, tx, tz, climb] × n @param {Float64Array} L */
function along(L) {
  const n = L.length / 3, P = new Float64Array(n * Q);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 2) * 3, b = Math.min(n - 1, i + 2) * 3, dx = L[b] - L[a], dz = L[b + 1] - L[a + 1], l = Math.hypot(dx, dz) || 1;
    P.set([L[i * 3], L[i * 3 + 1], L[i * 3 + 2], dx / l, dz / l, (L[b + 2] - L[a + 2]) / l], i * Q);
  }
  return P;
}

const FORM_LAND_OPTIONS = takes('formLand', 'w h x view crests ground blend swell flood from to sun front relief bands vary shadow lip drape seed unit', '', { view: 'horizon eye mid lens' });
const WALK_OPTIONS = takes('land.walk', 'even');

/**
 * Land from its crest lines (the head of this file has the options).
 * @param {{ w: number, h: number, x?: number, view: { horizon: number, eye?: number, mid?: number, lens?: number }, crests: ReadonlyArray<LandCrest>,
 *   ground?: number | ((x: number, z: number) => number), blend?: number, swell?: ArrayLike<number>, flood?: number, from?: number, to?: number,
 *   sun?: any, front?: number, relief?: number, bands?: number, vary?: number, shadow?: boolean, lip?: number, drape?: number, seed?: number, unit?: any }} o
 */
export function formLand(o) {
  FORM_LAND_OPTIONS(o);
  const S = scaleOf(o.unit), W = Math.round(o.w), H = Math.round(o.h), x0 = Math.round(o.x ?? 0), V = o.view, hor = V?.horizon;
  if (!(W > 0 && H > 0)) throw new Error(`formLand: w and h are the px of the picture (got ${o.w}, ${o.h})`);
  if (!Number.isFinite(hor)) throw new Error('formLand: view.horizon is the row the horizon lies on');
  if (!Array.isArray(o.crests)) throw new Error('formLand: crests is a list of { line, near, far } or { line, left, right }');
  const eye = V.eye ?? 6, mid = V.mid ?? x0 + W / 2, lens = V.lens ?? S.len(800), seed = o.seed ?? 1;
  if (!(eye > 0 && lens > 0)) throw new Error('formLand: view.eye and view.lens are over 0');
  /** the distance at which level ground leaves the picture at its foot: there a unit is drawn at full size for the patterns */
  const foot = (eye * lens) / Math.max(1, H - hor), from = o.from ?? foot * 0.15, to = o.to ?? eye * 400, per = lens / foot;
  if (!(from > 0 && to > from)) throw new Error(`formLand: from (${from}) and to (${to}) are distances, the nearer first`);

  // ---- the crests as the loops read them --------------------------------------------------------------------------------
  let highest = 1e-6;
  const crests = o.crests.map((c, k) => {
    const src = c.seen ? c.seen.map((q) => [((q[0] - mid) * q[2]) / lens, q[2], eye - ((q[1] - hor) * q[2]) / lens]) : c.line;
    if (!src || !src.length || src.some((q) => !(q.length >= 3 && Number.isFinite(q[0] + q[1] + q[2])))) throw new Error(`formLand: crest ${k} needs line: [[right, distance, height], …] or seen: [[column, row, distance], …]`);
    const P = along(through(src)), n = P.length / Q, ex = P[n * Q - Q] - P[0], ez = P[n * Q - Q + 1] - P[1], el = Math.hypot(ex, ez) || 1;
    /** which hand a side lies on for one who walks along the line: 0 left, 1 right (the right hand points along (ez, −ex)) @param {string} w */
    const hand = (w) => {
      const v = w === 'right' ? ez / el : w === 'left' ? -ez / el : w === 'near' ? ex / el : w === 'far' ? -ex / el : 0;
      if (Math.abs(v) < 0.02 && n > 2) throw new Error(`formLand: crest ${k} runs ${Math.abs(ex) > Math.abs(ez) ? 'across the picture: its sides are near and far' : 'straight into the distance: its sides are left and right'} (asked: '${w}')`);
      return v > 0 ? 1 : 0;
    };
    /** @type {(LandSide | undefined)[]} */ const own = [undefined, undefined];
    for (const w of /** @type {const} */ (['near', 'far', 'left', 'right'])) if (c[w]) { const h = hand(w); if (own[h]) throw new Error(`formLand: crest ${k} has two falls for one side ('${w}' is that side too)`); own[h] = c[w]; }
    const sides = own.map((s) => { const fall = s?.fall ?? 14; return { tan: Math.tan(clamp(fall, 0, 85) * RAD), soft: clamp(s?.soft ?? (fall >= 25 ? 0 : 0.6), 0, 1), fall }; });
    let bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9, top = 0;
    for (let i = 0; i < n * Q; i += Q) { bx0 = Math.min(bx0, P[i]); bx1 = Math.max(bx1, P[i]); bz0 = Math.min(bz0, P[i + 1]); bz1 = Math.max(bz1, P[i + 1]); top = Math.max(top, P[i + 2]); }
    highest = Math.max(highest, top);
    const knife = sides.some((s) => s.soft < 0.5), run = Math.min(...sides.map((s) => (s.tan > 1e-6 ? top / s.tan : 1e9))), round = c.round ?? (knife || run > 1e8 ? 0 : run * 0.2);
    let gap = 0; for (let i = 0; i < n - 1; i++) gap += Math.hypot(P[i * Q + Q] - P[i * Q], P[i * Q + Q + 1] - P[i * Q + 1]);
    return { P, n, sides, hand, round, knife, top, gap: (gap / (n - 1)) * LEAP, box: [bx0, bx1, bz0, bz1], least: Math.min(sides[0].tan, sides[1].tan), most: sides[0].soft > sides[1].soft ? sides[0] : sides[1] };
  });
  const ground = o.ground ?? 0, groundAt = typeof ground === 'function' ? ground : null, level = groundAt ? 0 : /** @type {number} */ (ground), blend = o.blend;
  const [wave, long] = o.swell ?? [0, 1], flood = o.flood ?? -1e9;

  /** what is left of a crest's height where it would have fallen `a` of it, going on as steeply as it begins (below 0: straight on, under the ground) @param {number} a @param {{ soft: number }} s */
  const profile = (a, s) => {
    if (s.soft < 0.001) return 1 - a;
    if (s.soft > 0.999) return Math.exp(-a);
    const k = 1 - s.soft, u = 1 - k * a;
    return u <= 0 ? 0 : s.soft === 0.6 ? u * u * Math.sqrt(u) : Math.pow(u, 1 / k);
  };
  /** the land at one place: height, its slope to the right and away, whose side it is, distance to that crest, what is left there of its height */
  const AT = { h: 0, gx: 0, gz: 0, id: 1, d: 0, lee: false, e: 1 }, TIP = { tan: 0, soft: 0, fall: 0 };
  const noise = (/** @type {number} */ x, /** @type {number} */ z) => (valueNoise(x / long + 31.7, z / long + 11.3, seed) - 0.5) * wave;
  /** @param {number} x @param {number} z */
  function probe(x, z) {
    const base = groundAt ? groundAt(x, z) : level; let h = base, gx = 0, gz = 0, id = 1, near_ = 0, lee = false, left = 1;
    if (groundAt) { const e = 0.01 * z; gx = (groundAt(x + e, z) - groundAt(x - e, z)) / (2 * e); gz = (groundAt(x, z + e) - groundAt(x, z - e)) / (2 * e); }
    const bx = gx, bz = gz;
    for (let c = 0; c < crests.length; c++) {
      const q = crests[c], b = q.box, P = q.P, n = q.n;
      // no point of it is nearer than its box: does it matter here at all?
      const ox = x < b[0] ? b[0] - x : x > b[1] ? x - b[1] : 0, oz = z < b[2] ? b[2] - z : z > b[3] ? z - b[3] : 0;
      if (base + (q.top - base) * profile(((Math.sqrt(ox * ox + oz * oz) - q.round) * q.least) / Math.max(1e-6, q.top - base), q.most) < h - (blend ?? q.top * 0.1)) continue;
      // How high is the line here? As its nearest point; farther off as all of it by nearness, or the ground breaks where the low end of a line comes nearer than its height
      let best = 1e18, k0 = 0, sum = 0, sumH = 0, hx = 0, hz = 0, sx = 0, sz = 0;
      for (let k = 0; k < n; k += LEAP) {
        const i = k * Q, dx = x - P[i], dz = z - P[i + 1], d2 = dx * dx + dz * dz + 1e-9, u = 1 / d2, v = u * u, w = v * v, wh = w * P[i + 2];
        if (d2 < best) { best = d2; k0 = k; }
        sum += w; sumH += wh; sx += w * dx * u; sz += w * dz * u; hx += wh * dx * u; hz += wh * dz * u;
      }
      best = 1e18; let px = 0, pz = 0, high = 0, tx = 1, tz = 0, climbs = 0, tip = false, right = false;
      for (let k = Math.max(0, k0 - LEAP), end = Math.min(n - 1, k0 + LEAP); k < end; k++) {
        const i = k * Q, e = i + Q, ax = P[i], az = P[i + 1], ex = P[e] - ax, ez = P[e + 1] - az, l2 = ex * ex + ez * ez || 1e-12, t = clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1), dx = x - ax - ex * t, dz = z - az - ez * t, d2 = dx * dx + dz * dz;
        if (d2 < best) { best = d2; px = dx; pz = dz; high = P[i + 2] + (P[e + 2] - P[i + 2]) * t; right = ex * dz - ez * dx < 0; tx = P[i + 3] + (P[e + 3] - P[i + 3]) * t; tz = P[i + 4] + (P[e + 4] - P[i + 4]) * t; tip = (k === 0 && t === 0) || (k === n - 2 && t === 1); climbs = tip ? 0 : P[i + 5] + (P[e + 5] - P[i + 5]) * t; }
      }
      const d = Math.sqrt(best), all = sumH / sum, m = clamp(d / q.gap - 0.5, 0, 1), f = m * m * (3 - 2 * m), upx = climbs * tx * (1 - f) + ((-8 * (hx - all * sx)) / sum) * f, upz = climbs * tz * (1 - f) + ((-8 * (hz - all * sz)) / sum) * f;
      high += (all - high) * f - base; if (high <= 1e-6) continue;          // its height over the ground there: every slope runs out on it
      let s = q.sides[right ? 1 : 0];
      if (tip && d > 1e-9 && q.sides[0].tan !== q.sides[1].tan) { const f = 0.5 - (0.5 * (tx * pz - tz * px)) / d, [l, r] = q.sides; TIP.tan = l.tan + (r.tan - l.tan) * f; TIP.soft = l.soft + (r.soft - l.soft) * f; TIP.fall = s.fall; s = TIP; }      // round its tip the one side turns into the other
      const r = q.round, rd = r > 0 ? Math.sqrt(best + r * r) : d, a = (r > 0 ? rd - r : d) * (s.tan / high), E = profile(a, s);
      if (E === 0) continue;
      // Which way it falls: off the evened run of the line, or a slope is cut into facets where the line bends; off its tips straight away
      const G = s.soft < 0.001 ? 1 : s.soft > 0.999 ? E : E / (1 - (1 - s.soft) * a), wx = tip && d > 1e-9 ? px / d : right ? tz : -tz, wz = tip && d > 1e-9 ? pz / d : right ? -tx : tx;
      const y = base + high * E, fall = -s.tan * G * (r > 0 && rd > 0 ? d / rd : 1), up = E + a * G, yx = fall * wx + up * upx + bx * (1 - E), yz = fall * wz + up * upz + bz * (1 - E), soft = s.soft >= 0.5 ? Math.min(blend ?? high * 0.1, high * E * 0.6) : 0;
      if (y >= h) { id = 2 + 2 * c + (right ? 1 : 0); near_ = d; lee = s.soft < 0.5 && s.fall >= 20; left = E; }
      if (soft > 0 && Math.abs(y - h) < soft) { const f = 0.5 + (0.5 * (y - h)) / soft; h += (y - h) * f + soft * f * (1 - f); gx += (yx - gx) * f; gz += (yz - gz) * f; } else if (y > h) { h = y; gx = yx; gz = yz; }
    }
    // (where a wave of it would be under a few rows it fades: speckle along a horizon)
    const seen_ = wave > 0 && !lee ? clamp(((long * eye * lens) / (z * z) - 2) / 6, 0, 1) * (id > 1 ? Math.min(1, near_ / (0.25 * long)) : 1) : 0;      // (none at a crest: its two sides must meet)
    if (seen_ > 0) { const e = long * 0.05, m = noise(x, z); h += m * seen_; gx += ((noise(x + e, z) - m) / e) * seen_; gz += ((noise(x, z + e) - m) / e) * seen_; }
    AT.h = h; AT.gx = gx; AT.gz = gz; AT.id = id; AT.d = near_; AT.lee = lee; AT.e = left;
    return h;
  }

  // ---- what shows in every column: from the foot of the picture up, a higher row meets the ground farther off -------------------------------
  const N = W * H, Zs = new Float32Array(N), part = new Uint8Array(N), wet = new Uint8Array(N), lees = new Uint8Array(N);
  const cross = new Float64Array(64);
  const rowOf = (/** @type {number} */ h, /** @type {number} */ z) => hor + ((eye - h) * lens) / z;
  for (let i = 0; i < W; i++) {
    const way = (x0 + i + 0.5 - mid) / lens;
    // the regular looks along the line of sight, and one exactly where it crosses a crest, so that no edge is cut
    let nc = 0;
    for (const c of crests) for (let k = 0, f0 = c.P[0] - way * c.P[1]; k < c.n - 1 && nc < 64; k++) { const i = k * Q, f1 = c.P[i + Q] - way * c.P[i + Q + 1]; if (f0 < 0 !== f1 < 0) { const z = c.P[i + 1] + ((c.P[i + Q + 1] - c.P[i + 1]) * f0) / (f0 - f1); if (z > from && z < to) cross[nc++] = z; } f0 = f1; }
    cross.subarray(0, nc).sort();
    let za = from, ra = rowOf(Math.max(flood, probe(way * za, za)), za), top = H, onA = false;
    for (let j = 1, c = 0; top > 0 && za < to;) {
      const zr = from * Math.pow(1 + GROW, j); let zb = zr, onB = false;
      if (c < nc && cross[c] <= zr) { zb = Math.max(za * 1.0000001, cross[c++]); onB = true; } else j++;
      const h = probe(way * zb, zb), rb = rowOf(Math.max(flood, h), zb);
      for (let y = top - 1; y >= 0 && y + 0.5 >= rb; y--) {
        // (what lies nearer than `from` is not drawn)
        const t = ra > rb ? clamp((ra - y - 0.5) / (ra - rb), 0, 1) : 1;
        if (!(y + 0.5 > ra && za === from)) {
          // (a px that shows a crest itself belongs to the side one sees, not to the one a rounding picks)
          const z = 1 / (1 / za + (1 / zb - 1 / za) * t); Zs[y * W + i] = onB && z > zb * 0.9998 ? zb * 0.9998 : onA && z < za * 1.0002 ? za * 1.0002 : z;
        }
        top = y;
      }
      za = zb; ra = rb; onA = onB;
    }
  }

  // ---- the light on it ----------------------------------------------------------------------------------------------------
  const sun = o.sun ?? {}, dir = sun.dir ?? (sun.length >= 2 ? sun : [0.35, 0.94]), dl = Math.hypot(dir[0], dir[1]) || 1, kx = -dir[0] / dl, ky = -dir[1] / dl;
  const face = sun.face ?? 0.5, wrap = Math.max(0.1, sun.wrap ?? 1), front = clamp(o.front ?? 0.7 * face, -0.9, 0.9), flat = Math.sqrt(1 - front * front), LX = kx * flat, LY = -ky * flat;
  const relief = Math.max(0.01, o.relief ?? 3.6), bands = Math.max(3, Math.round(o.bands ?? 8)), step = 1.8 / bands, vary = o.vary ?? 0.8, lip = o.lip ?? 1, over = LX * LX + front * front, inShade = o.shadow !== false && LY > 0.02 && over > 1e-6;
  /** does a crest stand between a place and the sun? The way to it crosses the line of the crest, and there the crest is higher @param {number} x @param {number} h @param {number} z */
  const shaded = (x, h, z) => {
    for (let c = 0; c < crests.length; c++) {
      const P = crests[c].P, n = crests[c].n, f = (/** @type {number} */ k) => (P[k * Q + 1] - z) * LX + (P[k * Q] - x) * front;
      for (let k = 0, f0 = f(0); k < n - 1;) {
        const e = Math.min(n - 1, k + LEAP), f1 = f(e);
        if (f0 < 0 !== f1 < 0) for (let i = k, a = f0; i < e; i++) {
          const g = f(i + 1); if (a < 0 === g < 0) { a = g; continue; }
          const t = a / (a - g), j = i * Q, m = j + Q, s = ((P[j] + (P[m] - P[j]) * t - x) * LX - (P[j + 1] + (P[m + 1] - P[j + 1]) * t - z) * front) / over;
          if (s > 0 && P[j + 2] + (P[m + 2] - P[j + 2]) * t > h + LY * s + 0.0015 * z) return true;
          a = g;
        }
        k = e; f0 = f1;
      }
    }
    return false;
  };
  const tilt = new Float32Array(N), U = new Float32Array(N), Vv = new Float32Array(N), drape = o.drape ?? 1, wide = 1 / Math.max(eye * 0.9, 1e-6);
  /** how a place turns from what its slope says, −.5 … .5, by swells of the size f 1 or a share of it (across the lattice, or its lines show). Without it light
   *  ends in the straight line of a fall (a slip face is a plane: one light from its edge to its foot) or in a ray from the end of a crest
   *  @param {number} x @param {number} z @param {number} f @param {number} salt */
  const unruly = (x, z, f, salt) => { const u = (x * 0.8 + z * 0.5) * wide * f, v = (z * 0.6 - x * 0.45) * wide * f; return valueNoise(u + 0.38 * Math.sin(v * 2.7 + salt), v + 0.38 * Math.sin(u * 2.3), seed + salt) - 0.5; };
  for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) {
    const p = y * W + i, z = Zs[p];
    if (z === 0) continue;
    const x = ((x0 + i + 0.5 - mid) * z) / lens, h = probe(x, z), hollow = AT.lee ? 1.3 - 0.8 * (1 - AT.e) * (1 - AT.e) : 1, gx = AT.gx * hollow, gz = AT.gz * hollow;      // (a slip face runs out toward its foot)
    if (h <= flood) { wet[p] = 1; Zs[p] = 0; continue; }
    part[p] = AT.id; if (AT.lee) lees[p] = 1;
    const close = clamp(((eye * eye * lens) / (z * z) - 2) / 6, 0, 1) * vary, turns = unruly(x, z, 1, 5) * close;
    const l = 1 / Math.sqrt(1 + gx * gx + gz * gz), lit = (LY - gx * LX + gz * front) * l + (AT.lee ? (0.14 * unruly(x, z, 2, 6) + 0.16 * unruly(x, z, 6, 7)) * close : 0), dark = lit <= 0 || (inShade && shaded(x, h, z));
    // the light a px is to take, as sun.face and sun.wrap make it from a normal along the sun's axis; in shade the key gives nothing, and what is steep has less sky
    // (gentle slopes lie within a few hundredths of level ground in nature: they are drawn apart, steep ones not beyond the range)
    const off = lit - LY, want = dark ? -(0.1 + 0.3 * (1 - l)) * wrap : LY + Math.sign(off) * 0.95 * (1 - Math.exp((-Math.abs(off) * relief) / 0.95));
    tilt[p] = clamp((want - face) / wrap, -0.89, 0.89) + turns * step;
    U[p] = x * per; Vv[p] = -(z + drape * h) * per;
  }
  // the lit edge of a knife: where the slope that takes the light breaks off
  if (lip > 0) for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) {
    const p = y * W + i, id = part[p]; if (id < 2 || lees[p] || !crests[(id - 2) >> 1].knife || tilt[p] < (0.2 - face) / wrap) continue;
    const other = id ^ 1, z = Zs[p];
    let edge = y > 0 && part[p - W] !== id && (part[p - W] === other || Zs[p - W] === 0 || Zs[p - W] > z * 1.15);
    for (let e = -1; e <= 1 && !edge; e += 2) if (i + e >= 0 && i + e < W && part[p + e] === other) edge = true;
    if (edge) tilt[p] = Math.min(0.89, tilt[p] + lip * step);
  }

  // ---- the form ---------------------------------------------------------------------------------------------------------------
  /** @param {Uint8Array} m @returns {Shape} */
  const shapeFrom = (m) => ({ x: x0, y: 0, w: W, h: H, m });
  /** surface px one px covers along u or v, from the neighbours that lie on the same slope @param {Float32Array} A @param {number} p @param {number} i @param {number} y */
  const spread = (A, p, i, y) => {
    const z = Zs[p], on = (/** @type {number} */ q) => Zs[q] > 0 && Math.abs(Zs[q] - z) < 0.25 * z;
    const a = i < W - 1 && on(p + 1) ? A[p + 1] - A[p] : i > 0 && on(p - 1) ? A[p] - A[p - 1] : 0, b = y < H - 1 && on(p + W) ? A[p + W] - A[p] : y > 0 && on(p - W) ? A[p] - A[p - W] : STRETCH;
    return Math.min(STRETCH, Math.sqrt(a * a + b * b));
  };
  return {
    kind: 'land', shape: shapeFrom(part), lee: shapeFrom(lees), water: shapeFrom(wet),
    /** the way level ground faces in the sun: rampFor(SHOWN, model, { layer, facing: land.level }) gives the paints that show SHOWN there */
    level: [kx * clamp((LY - face) / wrap, -0.89, 0.89), ky * clamp((LY - face) / wrap, -0.89, 0.89)],
    /** the frame of a px (form-frame.js) @param {number} x @param {number} y @param {any} F */
    at(x, y, F) {
      const i = x - x0, p = y * W + i;
      if (i < 0 || i >= W || y < 0 || y >= H || Zs[p] === 0) return false;
      F.u = U[p]; F.v = Vv[p]; F.du = Math.max(0.05, spread(U, p, i, y)); F.dv = Math.max(0.05, spread(Vv, p, i, y)); F.dz = 0; F.k = lens / Zs[p] / per; F.ux = 1; F.uy = 0; F.vx = 0; F.vy = 1;
      const t = (Math.floor((tilt[p] + 0.9) / step) + 0.5) * step - 0.9;
      F.nx = kx * t; F.ny = ky * t;
      return true;
    },
    /** how flat level ground looks at the foot of the picture: a ripple that is to lie 4 px apart there has a cell of 4 / squash */
    squash: eye / foot,
    /** a side of crest k as a part id of `shape` @param {number} k @param {'near' | 'far' | 'left' | 'right'} s */
    side: (k, s) => 2 + 2 * k + crests[k].hand(s),
    /** the height at a place of the plan @param {number} right @param {number} distance */
    heightAt: (right, distance) => probe(right, distance),
    /** a place → [column, row, px a unit has there] @param {number} right @param {number} distance @param {number | null} [height] over 0 (the ground's) @param {any} [out] */
    project(right, distance, height, out = [0, 0, 0]) { out[0] = mid + (right * lens) / distance; out[1] = rowOf(height ?? probe(right, distance), distance); out[2] = lens / distance; return out; },
    /** the ground that shows at a px → [right, distance, height] @param {number} column @param {number} row @param {any} [out] @returns {boolean} false: no land there */
    place(column, row, out = [0, 0, 0]) {
      const i = Math.round(column) - x0, y = Math.round(row), z = i >= 0 && i < W && y >= 0 && y < H ? Zs[y * W + i] : 0;
      if (z === 0) return false;
      out[0] = ((x0 + i + 0.5 - mid) * z) / lens; out[1] = z; out[2] = probe(out[0], z); return true;
    },
    /**
     * The ground line of a walk: (column) => row, for `terrain`. It goes on past the ends of the way in their direction.
     * @param {number | ReadonlyArray<ArrayLike<number>>} way a crest by its number, or a path in plan: [[right, distance], …]
     * @param {{ even?: number }} [q] px it is smoothed over (8): a foot goes over a ripple, not into it
     */
    walk(way, q = {}) {
      WALK_OPTIONS(q);
      const P = typeof way === 'number' ? crests[way]?.P : along(through(way.map((p) => [p[0], p[1], 0])));
      if (!P) throw new Error(`formLand: walk(${way}): no such crest (0 to ${crests.length - 1})`);
      const n = P.length / Q, C = new Float64Array(n), R = new Float64Array(n), K = new Float64Array(n);
      for (let i = 0; i < n; i++) { const x = P[i * Q], z = P[i * Q + 1]; C[i] = mid + (x * lens) / z; R[i] = rowOf(probe(x, z), z); K[i] = lens / z; }
      if (C[n - 1] < C[0]) { C.reverse(); R.reverse(); K.reverse(); }
      const first = Math.floor(Math.min(x0, C[0])) - 200, last = Math.ceil(Math.max(x0 + W, C[n - 1])) + 200, raw = new Float64Array(last - first + 1), size = new Float64Array(raw.length), even = Math.max(0, Math.round(q.even ?? S.px(8)));
      for (let c = first, k = 0; c <= last; c++) {
        while (k < n - 2 && C[k + 1] < c) k++;
        const span = C[k + 1] - C[k] || 1e-9, inside = c >= C[0] && c <= C[n - 1], e = clamp((c - C[k]) / span, 0, 1), m = c < C[0] ? 0 : Math.max(0, n - 1 - PIECES), g = (R[Math.min(n - 1, m + PIECES)] - R[m]) / (C[Math.min(n - 1, m + PIECES)] - C[m] || 1e-9);
        raw[c - first] = inside ? R[k] + (R[k + 1] - R[k]) * e : c < C[0] ? R[0] + (c - C[0]) * g : R[n - 1] + (c - C[n - 1]) * g; size[c - first] = K[k] + (K[k + 1] - K[k]) * e;
      }
      const line = new Float64Array(raw.length);
      for (let i = 0; i < raw.length; i++) { let a = 0, m = 0; for (let d = -even; d <= even; d++) { const j = i + d; if (j >= 0 && j < raw.length) { a += raw[j]; m++; } } line[i] = a / m; }
      const read = (/** @type {Float64Array} */ A, /** @type {number} */ x) => { const u = clamp(x - first, 0, A.length - 1.001), i = u | 0; return A[i] + (A[i + 1] - A[i]) * (u - i); };
      const terrain = (/** @type {number} */ x) => read(line, x);
      terrain.size = (/** @type {number} */ x) => read(size, x);
      return terrain;
    },
  };
}
