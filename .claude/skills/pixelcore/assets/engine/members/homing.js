// @ts-check
// members/homing — a way of members.js: EACH AT A SPOT OF ITS OWN: it sits there or mills about, flees when a body or an impact comes near, stays away
// until the coast is clear, then comes home. Sparrows on a wire, moths at a lamp, minnows: a handful gives a place away as lived in.
//
//   const perched = life.add(createMembers({ go: homing({ spots: [[500, 212], [512, 212]], kick: -62, lift: -40, gone: true, from: [130, -90] }), look: SPARROW, colors: INK }));
//   life.add(createMembers({ go: homing({ spots: [120, 300], gap: 18, perch: 'none', roam: 10 }), count: 5, look: { poses: FISH, beat: 2.2 }, colors: SILVER }));
//   perched.scatter(x, y, 90);                    // a loud event: all that sit within 90 px take off
//
// homing({ ... })
//   spots     [[x, y], …] a home for each (any places: core/plugs.js), or [x, y] of the first: then `count` (2) of them every `gap` 14 px along x, y following
//             `slope` 0
//   perch     'top': it sits on top of a surface; 'under': it hangs under a ceiling; 'none': in the open. Perches snap to ctx.collider on the first tick
//             (the surface within -10 .. +14 px, the ceiling), so nothing floats or sinks into what it sits on
//   speed     50 px/s across · kick 0: px/s up (-) or down at the start · lift 0: the climb (-) or fall it settles into
//   away      100 px from home at which it has got away · gone false: it stays there, in view; true: it is out of sight, and comes back from `from`
//             [0, 0]: px on the far side, px down
//   roam      0 px it mills round its spot; 0: it sits, looks round, hops, pecks
// rules       { scare: 56 px at which it flees, back: 1.7 (it returns when nothing is within scare * back), wait: [2.5, 5.5] s it stays away after that }
// look        poses { rest, alt, fly: [up, level, down] } (members/look.js), `beat`: wing beats a second; 0: the picture of `fly` follows the climb, rising, level,
//             falling. Whatever else a look can be: m.level is 0 while it sits and 1 on its way, m.frame runs through the beat
//
// ON FOOT. With perch 'top' and lift > 0 it comes down again: it leaves in hops as high as `kick` takes it (0: at a run), over the ground of ctx.collider, or the
// line through the homes; a wall or a drop that is higher than its hop stops it. It hops on while something is near it, back past it when it is twice `away`
// from home, and in the end home: { speed: 90, kick: -90, lift: 320, away: 120 }.
// THE KIT ALSO HAS stateOf(i): 0 at home, 1 flees, 2 away, 3 on its way back · data: `stride` floats for each · touches: who comes home, and each hop as it lands.
// What scares: rows of ctx.dist, body or impact, and in play a cue (live/cue.js). Seeded: the same ticks give the same flight. IN A LOOP the milling is closed
// form with whole cycles, and what scares them is a cue: they fly up as it reaches them, wheel round in sight and are home before the loop is round (gone and wait
// count in play). That flight is played once and kept (14 bytes a tick and member). Nothing is allocated per tick.

import { makeRng, hash2 } from '../core/rng.js';
import { takes, wordOf } from '../core/options.js';
import { createTouches, placesOf } from '../core/plugs.js';
import { makeStyle } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';
import { instSeed, CT, CLOOP, CSIZE, DSTRIDE, D_GUST } from '../live/core.js';
import { F_AGE, Q_EAR, FEEL, F_X, F_Y, F_LATE, F_REST, Q_ROW, cueReached } from '../live/cue.js';
import { airOf } from './flock.js';
import { castOf, newMember, posesOf, runs } from './look.js';

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx */
const OPTIONS = takes('homing', 'spots gap slope perch speed kick lift away gone from roam'), RULES = takes('homing: rules', 'scare back wait');
const PERCH = 0, FLEE = 1, AWAY = 2, RETURN = 3;
// slots of one of them
const X = 0, Y = 1, VX = 2, VY = 3, TIMER = 4, HOP = 5, ALT = 6, FLAP = 7, WAIT = 8, HX = 9, HY = 10, STATE = 11,
  FACE = 12, PH = 13, W1 = 14, W2 = 15, EASE = 16;
/** floats of each in `data`: x, y first */
const STRIDE = 17;
const TAU = Math.PI * 2;
/** how fast the climb settles into `lift`, 1/s */
const SETTLE = 1.6;
/** px/s at which one that flies comes down on its place */
const LANDS = 18;

/** px of a pose in its row `y`: what it stands or hangs by @param {ArrayLike<number>} runs @param {number} y */
function feetOf(runs, y) { let n = 0; for (let k = 1; k < runs.length; k += 4) if (runs[k] === y) n += runs[k + 1]; return n || 1; }

/** Each at a spot of its own (the header).
 * @param {{ spots: any, gap?: number, slope?: number, perch?: 'top'|'under'|'none', speed?: number, kick?: number, lift?: number, away?: number, gone?: boolean,
 *   from?: ArrayLike<number>, roam?: number }} o */
export const homing = (o) => ({ ...o, lengths: ['speed', 'kick', 'lift', 'roam', 'away', 'from', 'gap', 'spots.*.0', 'spots.*.1', 'spots.*.x', 'spots.*.y'], make: home });

/** @param {any} h @param {import('../members.js').Common} q */
function home(h, q) {
  OPTIONS(h); RULES(q.rules);
  if (!h.spots) throw new Error('homing: spots are [[x, y], …], or [x, y] of the first of `count`');
  const UK = q.UK, list = typeof h.spots[0] === 'number' && h.spots.length < 4 ? null : placesOf(h.spots), slope = h.slope ?? 0, rules = q.rules, look = q.look;
  const perch = wordOf('homing: perch', h.perch ?? 'top', ['top', 'under', 'none']), speed = h.speed ?? 50 * UK, kick = h.kick ?? 0, lift = h.lift ?? 0, roam = h.roam ?? 0, away = h.away ?? 100 * UK, gone = h.gone ?? false, from = h.from ?? [0, 0];
  const [x0, y0] = list ? list[0] : h.spots, count = list ? list.length : Math.max(1, Math.round(q.count ?? 2)), flap = (typeof look.beat === 'number' ? look.beat : 0) * TAU;
  const seed = instSeed(x0, y0, q.seed), scare = rules.scare ?? 56 * UK, scare2 = scare * scare, back = rules.back ?? 1.7;
  const [wait0, wait1] = rules.wait ?? [2.5, 5.5], away2 = away * away, under = perch === 'under';
  const poses = look.poses ? posesOf(look.poses) : null, cast = poses ? null : castOf({ ...look, body: look.body ?? 'dot' }, q.colors), cols = q.colors && q.colors.length >= 3 ? q.colors : [0x303030, 0x1c1c1c, 0x9a9a9a];
  if (poses && q.own.size) throw new Error('homing: poses are drawn px by px and have no size');
  const nFront = Math.round((q.front ?? 0) * count), emis = q.emis.base ?? 0, mat = q.mat !== undefined ? { mat: q.mat } : {};
  if (Object.keys(q.emis).some((k) => k !== 'base')) throw new Error('homing: emis is one number: they glow all the time');
  const ST = [makeStyle({ z: q.z ?? Z.PROP - 0.03, occ: 0, emis, outline: null, shade: 'flat', ...mat }),
    makeStyle({ z: q.zFront ?? Z.FRONT + 0.012, occ: 0, emis, outline: null, shade: 'flat', ...mat })];
  const S = new Float32Array(count * STRIDE), homes = new Float32Array(count * 2), M = newMember(), size = q.size ? q.size[1] : 1;
  /** px/s of each, as they went in this tick */ const U = new Float32Array(count), W = new Float32Array(count);
  /** who comes down on something, and px of it that do */ const TO = createTouches(), sole = poses ? feetOf(poses.rest, under ? 0 : -1) : Math.max(1, Math.round(size / 2));
  let rng = makeRng(seed), snapped = false, wT = -1, fled = 0, idle = flap * 0.4;
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (let i = 0; i < count; i++) {
    const hx = Math.round(list ? list[i][0] : x0 + i * (h.gap ?? 14 * UK) + (hash2(i, 1, seed) - 0.5) * 4);
    const hy = Math.round(list ? list[i][1] : y0 + (hx - x0) * slope);
    homes[i * 2] = hx; homes[i * 2 + 1] = hy;
    bx0 = Math.min(bx0, hx); by0 = Math.min(by0, hy); bx1 = Math.max(bx1, hx); by1 = Math.max(by1, hy);
  }
  // on foot: ticks in the air, px across and px up of one hop (a run is a hop of one tick); the ground under each critter
  const foot = perch === 'top' && lift > 0, low = new Float32Array(foot ? count : 0);
  let air = 0, high = 0;
  if (foot) for (let v = kick, y = 0; air < 600 && (air === 0 || y < 0); air++) { v += (lift - v) * SETTLE / 60; y += v / 60; high = Math.max(high, -y); }
  const stride = speed * air / 60, climb = Math.max(3, Math.round(high)), seen = foot && !gone;
  const m = Math.max(seen ? 2 * away + stride : away, Math.abs(from[0]), Math.abs(from[1])) + 24 * UK;

  const start = () => {
    rng = makeRng(seed); fled = 0; wT = -1; S.fill(0);
    for (let i = 0, q = 0; i < count; i++, q += STRIDE) {
      S[q + X] = S[q + HX] = homes[i * 2]; S[q + Y] = S[q + HY] = homes[i * 2 + 1];
      S[q + TIMER] = 1 + hash2(i, 3, seed) * 3; S[q + FLAP] = hash2(i, 4, seed) * 6; S[q + PH] = hash2(i, 5, seed) * TAU;
      S[q + FACE] = hash2(i, 2, seed) < 0.3 ? -1 : 1; S[q + EASE] = 1;
    }
    kit.stat[0] = kit.stat[1] = 0;
  };
  /** homes onto the collider (once) @param {import('../live/core.js').Collider} col */
  const snap = (col) => {
    for (let i = 0, q = 0; i < count; i++, q += STRIDE) {
      const hx = homes[i * 2], hy = homes[i * 2 + 1];
      if (perch === 'top') {
        const sy = Math.round(col.surfaceY(hx, hy - 10));
        if (sy <= hy + 14 && col.solidAt(hx, sy)) homes[i * 2 + 1] = sy;
      } else if (under) {
        for (let y = hy + 10; y >= hy - 14; y--) if (!col.solidAt(hx, y) && col.solidAt(hx, y - 1)) { homes[i * 2 + 1] = y; break; }
      }
      if (S[q + STATE] === PERCH) S[q + Y] = homes[i * 2 + 1];
      S[q + HY] = homes[i * 2 + 1];
    }
  };
  /** take off, away from x @param {number} q @param {number} fromX */
  const flee = (q, fromX) => {
    if (foot) { S[q + HOP] = S[q + ALT] = 0; if (S[q + STATE] === PERCH) low[q / STRIDE] = S[q + HY] + (S[q + X] - S[q + HX]) * slope; }
    S[q + STATE] = FLEE; S[q + FACE] = fromX < S[q + X] ? 1 : -1;
    S[q + VX] = S[q + FACE] * speed * haste * (0.67 + rng() * 0.37); S[q + VY] = kick * (0.85 + rng() * 0.3);
    S[q + WAIT] = (wait0 + rng() * (wait1 - wait0)) * patience;
    fled++;
  };
  // ---- a cue (live/cue.js)
  /** in a loop: how fast they go, how much of the way out they fly, how long they wait there (of `wait`); wheel: they turn round in
   *  an arc, in sight. In play 1, 1, 1, false */
  let haste = 1, share = 1, patience = 1, wheel = false;
  /** does member i start at row r of cue c, and how late: into FEEL. The farther off and the fainter, the fewer @param {any} c @param {number} r @param {number} i */
  const minds = (c, r, i) => {
    const k = c.C[Q_EAR] * (/** @type {any} */ (kit).hears ?? 1);
    FEEL[F_X] = homes[i * 2]; FEEL[F_Y] = homes[i * 2 + 1]; FEEL[F_LATE] = 0.04 + 0.34 * hash2(i, 11, seed);
    return k > 0 && cueReached(c, r) && hash2(i, 12, seed) < 1.6 * k * FEEL[F_REST];
  };
  /** the loop's flight, a row of KEPT whole numbers for each tick and member; what it was played for @type {Int16Array | null} */ let take = null;
  let takeT = 0, /** the cues it was played with @type {any[]} */ takeOf = [];
  const others = (/** @type {any[]} */ cues) => { for (let i = 0; i < cues.length; i++) if (cues[i] !== takeOf[i]) return true; return cues.length !== takeOf.length; };
  const KEPT = 7;
  /** play the loop once from the moment the first one starts, and keep it @param {number} T @param {LiveCtx} ctx */
  const rehearse = (T, ctx) => {
    const cues = /** @type {any[]} */ (ctx.cues), N = Math.round(T * 60), v = new Float64Array(CSIZE), at = [];
    v[CLOOP] = T;
    for (const c of cues) {
      const was = c.C[4];
      for (let r = 0; r < c.R.length; r += Q_ROW) for (let i = 0; i < count; i++) {
        c.clock(c.R[r]);                                     // (asked at the second of its peak: how long it still needs to get here)
        FEEL[F_X] = homes[i * 2]; FEEL[F_Y] = homes[i * 2 + 1]; FEEL[F_LATE] = 0;
        const way = c.when(homes[i * 2], homes[i * 2 + 1], 0.04 + 0.34 * hash2(i, 11, seed)) - c.at[0] + c.R[r] - (c.row.late ?? 0);
        c.clock(way - Math.floor(way / T) * T + 1e-6);
        if (minds(c, r, i)) at.push([Math.round((way - Math.floor(way / T) * T) * 60) % N, i, c.R[r + 1]]);
      }
      c.clock(was);
    }
    take = null;
    if (!at.length) return;
    // from the start after the longest rest, so that whoever is up has the whole of it to come home
    at.sort((a, b) => a[0] - b[0]);
    let first = 0, rest = -1;
    for (let k = 0; k < at.length; k++) { const gap = at[k][0] - (k ? at[k - 1][0] : at[at.length - 1][0] - N); if (gap > rest) { rest = gap; first = at[k][0]; } }
    const own = { ...ctx, v, dist: null }, K = new Int16Array(N * count * KEPT);
    // home when the loop ends, if there is time for that; else before the next one starts. Each try is a shorter, quicker trip
    const last = at.reduce((m, a) => Math.max(m, (a[0] - first + N) % N), 0), ends = first + last < N && N - first - last > 120 ? N - first - 6 : N;
    wheel = !foot;
    for (let go = 0; go < 16; go++) {
      const late = go >= 8, by = late ? N : ends, g = go & 7;
      if (late && ends === N) break;
      start(); patience = foot ? 0.5 ** g : gone ? 0 : 0.4 * 0.5 ** g; share = Math.max(0.35, 1 - 0.1 * g); haste = 1 + 0.09 * g;
      let home1 = -1;
      for (let k = 0; k < N; k++) {
        const u = (first + k) % N;
        v[CT] = u / 60;
        for (const a of at) if (a[0] === u) { const q = a[1] * STRIDE; if (S[q + STATE] === PERCH || S[q + STATE] === RETURN || (seen && S[q + STATE] === AWAY)) flee(q, a[2]); }
        step(1 / 60, /** @type {any} */ (own));
        for (let i = 0, q = 0, z = u * count * KEPT; i < count; i++, q += STRIDE, z += KEPT) {
          K[z] = Math.round((S[q + X] - S[q + HX]) * 16); K[z + 1] = Math.round((S[q + Y] - S[q + HY]) * 16); K[z + 2] = Math.round(S[q + VY]);
          K[z + 3] = Math.round((S[q + FLAP] % TAU) * 1000); K[z + 4] = S[q + STATE] * 2 + (S[q + FACE] > 0 ? 1 : 0); K[z + 5] = Math.round(S[q + HOP] * 1000); K[z + 6] = Math.round(S[q + ALT] * 1000);
          if (S[q + STATE] !== PERCH || (roam > 0 && S[q + EASE] < 1)) home1 = k;
        }
      }
      let out = 0;
      for (let i = 0; i < count; i++) if (S[i * STRIDE + STATE] !== PERCH || (roam > 0 && S[i * STRIDE + EASE] < 1)) out++;
      if (!out && home1 < by) break;
      if (out && (go === 15 || (go === 7 && ends === N))) console.warn(`[pixelcore] homing: ${out} of ${count} are not home when the loop of ${T} s is round, so they jump back. Give the loop more time after the cue, or them a shorter way (away, speed)`);
    }
    // back on their perch they look the way they did before
    for (let i = 0; i < count; i++) {
      const was = hash2(i, 2, seed) < 0.3 ? 0 : 1;
      if (!(roam > 0)) for (let k = N - 1, still = 0; k >= 0; k--) { const z = ((first + k) % N) * count * KEPT + i * KEPT; if (K[z + 4] >> 1 !== PERCH) { for (let j = 1; j <= Math.min(24, still >> 1); j++) { const w = ((first + k + j) % N) * count * KEPT + i * KEPT; K[w + 4] = K[z + 4] & 1; } break; } still++; K[z + 4] = was; }
    }
    haste = share = patience = 1; wheel = false; take = K; start();
  };
  /** the kept flight at the loop's time into S @param {LiveCtx} ctx */
  const replay = (ctx) => {
    const t = ctx.v[CT], T = ctx.v[CLOOP], K = /** @type {Int16Array} */ (take), N = Math.round(T * 60), u = Math.floor((t - Math.floor(t / T) * T) * 60 + 1e-6) % N;
    let moved = 0;
    for (let i = 0, q = 0, z = u * count * KEPT; i < count; i++, q += STRIDE, z += KEPT) {
      const x = S[q + HX] + K[z] / 16, y = S[q + HY] + K[z + 1] / 16, st = K[z + 4] >> 1, was = (z - count * KEPT + K.length) % K.length, dx = (K[z] - K[was]) / 16, dy = (K[z + 1] - K[was + 1]) / 16;
      const leaps = Math.abs(dx) + Math.abs(dy) > away * 0.5;             // (out of sight it changes sides)
      U[i] = leaps ? 0 : dx * 60; W[i] = leaps ? 0 : dy * 60;
      if (!(gone && st === AWAY)) moved += Math.abs(x - S[q + X]) + Math.abs(y - S[q + Y]);
      if (foot ? K[was + 2] > 0 && K[z + 2] <= 0 : st === PERCH && K[was + 4] >> 1 !== PERCH) TO.add(x, y, foot ? K[was + 2] : LANDS, sole, i);
      S[q + X] = x; S[q + Y] = y; S[q + VY] = K[z + 2]; S[q + FLAP] = K[z + 3] / 1000; S[q + STATE] = st; S[q + FACE] = K[z + 4] & 1 ? 1 : -1; S[q + HOP] = K[z + 5] / 1000; S[q + ALT] = K[z + 6] / 1000;
    }
    kit.stat[0] = moved;
  };

  /** One of them as its look draws it, at rest or on its way @param {any} b @param {number} i @param {number} x @param {number} y @param {0 | 1} moves @param {any} style */
  const one = (b, i, x, y, moves, style) => {
    const q = i * STRIDE, kinds = /** @type {any[]} */ (cast), sets = kinds[i % kinds.length][0], d = sets[(i % kinds.length + ((i / kinds.length) | 0)) % sets.length], beats = S[q + FLAP] / TAU;
    M.x = x; M.y = y; M.face = S[q + FACE]; M.turn = d.dirs === 1 ? 0 : moves && d.dirs > 2 ? Math.atan2(W[i], U[i]) : M.face > 0 ? 0 : Math.PI;
    M.size = size; M.frame = moves ? ((beats - Math.floor(beats)) * d.frames) | 0 : 0; M.level = moves; M.i = i; M.colors = d.colors;
    b.style(style); d.draw(b, M);                            // (its draw may change the style)
  };
  const P = { x: new Float32Array(count), y: new Float32Array(count), vx: U, vy: W }, swept = airOf(P, () => count);
  let known = false;

  /** One tick of all of them: what sits, flees, waits and comes home @param {number} dt @param {LiveCtx} ctx */
  const step = (dt, ctx) => {
    const T = ctx.v[CLOOP], t = ctx.v[CT], dd = ctx.dist ? ctx.dist.data : null, dn = ctx.dist ? ctx.dist.n : 0;
    if (wT !== T) {                                          // milling rates: whole cycles per loop when there is one
      wT = T;
      idle = T > 0 ? Math.max(1, Math.round(flap * 0.4 * T / TAU)) * TAU / T : flap * 0.4;
      for (let i = 0, q = 0; i < count; i++, q += STRIDE) {
        const w = TAU / (2.6 + 2.2 * hash2(i, 6, seed)), k = T > 0 ? TAU / T : 0, n1 = k > 0 ? Math.max(1, Math.round(w / k)) : 0;
        S[q + W1] = k > 0 ? n1 * k : w; S[q + W2] = k > 0 ? Math.max(1, Math.round(0.63 * n1)) * k : 0.63 * w;
      }
    }
    let moved = 0;
    for (let i = 0, q = 0; i < count; i++, q += STRIDE) {
      const st = S[q + STATE], hx = S[q + HX], hy = S[q + HY], ox = S[q + X], oy = S[q + Y];
      // the nearest thing that scares: squared distance to the home (to itself on the way back, and where it waits on foot), and its x
      let near2 = Infinity, sx = hx;
      const self = st === RETURN || (seen && st === AWAY), rx = self ? ox : hx, ry = self ? oy : hy;
      if (!(T > 0)) for (let r = 0, k = 0; r < dn; r++, k += DSTRIDE) {
        if (/** @type {Float32Array} */ (dd)[k + 7] === D_GUST) continue;
        const cx = /** @type {Float32Array} */ (dd)[k] + /** @type {Float32Array} */ (dd)[k + 2] * 0.5;
        const dx = cx - rx, dy = /** @type {Float32Array} */ (dd)[k + 1] + /** @type {Float32Array} */ (dd)[k + 3] * 0.5 - ry;
        if (dx * dx + dy * dy < near2) { near2 = dx * dx + dy * dy; sx = cx; }
      }
      if (st === PERCH) {
        if (near2 < scare2) { flee(q, sx); continue; }
        if (roam > 0) {                                    // mill round the spot (closed form), wings / tail going
          if (S[q + EASE] < 1) S[q + EASE] = Math.min(1, S[q + EASE] + dt);
          const a = t * S[q + W1] + S[q + PH], e = S[q + EASE] * roam;
          S[q + X] = hx + Math.sin(a) * e; S[q + Y] = hy + (foot ? (S[q + X] - hx) * slope : Math.sin(t * S[q + W2] + S[q + PH] * 1.7) * e * 0.5);
          S[q + FACE] = Math.cos(a) >= 0 ? 1 : -1; S[q + FLAP] = t * idle + S[q + PH];
        } else {                                           // sit; and, but for a loop, look round, hop, peck: a twitch every 2..6 s
          S[q + X] = hx; S[q + Y] = hy;
          if (S[q + HOP] > 0) S[q + HOP] = Math.max(0, S[q + HOP] - dt * 5);
          if (S[q + ALT] > 0) S[q + ALT] = Math.max(0, S[q + ALT] - dt * 3.5);
          if (!(T > 0) && (S[q + TIMER] -= dt) <= 0) {
            const k = rng();
            if (k < 0.45) S[q + FACE] = -S[q + FACE]; else if (k < 0.7) S[q + HOP] = 1; else S[q + ALT] = 1;
            S[q + TIMER] = 2 + rng() * 4;
          }
        }
      } else if (st === AWAY) {
        if (seen && near2 < scare2 * 0.64) { flee(q, Math.abs(ox - hx) > 2 * away ? 2 * ox - hx : sx); continue; }   // (far enough: back past it)
        if (!gone) S[q + FLAP] += dt * flap * 0.4;
        if (near2 > scare2 * back * back) S[q + WAIT] -= dt;
        if (S[q + WAIT] <= 0) {                              // back: from out of view on the far side, or from where it waits
          S[q + STATE] = RETURN;
          if (wheel) continue;                               // (a loop: it turns in the air, as fast as it was)
          S[q + VX] = S[q + VY] = 0;
          if (gone) {
            S[q + FACE] = -S[q + FACE]; S[q + X] = hx - S[q + FACE] * from[0]; S[q + Y] = hy + from[1];
            if (foot) low[i] = ctx.collider ? ctx.collider.surfaceY(Math.round(S[q + X]), Math.round(S[q + Y]) - climb) : hy + (S[q + X] - hx) * slope;
            continue;
          }
        }
      } else if (foot) {                                   // away or home in hops
        const homing = st === RETURN, col = ctx.collider;
        if (homing && near2 < scare2 * 0.64) { flee(q, sx); continue; }
        if (!homing && S[q + VX] !== 0) S[q + VX] += S[q + FACE] * (speed - Math.abs(S[q + VX])) * Math.min(1, dt * 2);
        S[q + VY] += (lift - S[q + VY]) * Math.min(1, dt * SETTLE);
        S[q + X] += S[q + VX] * dt; S[q + Y] += S[q + VY] * dt; S[q + FLAP] += dt * flap;
        if (col) {                                         // the ground there. What it could not jump back over stops it on the way out (VX 0)
          const x = Math.round(S[q + X]), y = low[i] - climb - 1, g = col.surfaceY(x, y);
          if (!col.solidAt(x, y) && g <= low[i] + climb && col.solidAt(x, g)) low[i] = g;
          else if (!homing) { S[q + X] = ox; S[q + VX] = 0; }
        } else low[i] = hy + (S[q + X] - hx) * slope;
        if (S[q + Y] >= low[i]) {
          const dx = hx - S[q + X], far = Math.abs(dx);
          S[q + Y] = low[i];
          if (S[q + VY] > 0 && oy < low[i]) TO.add(S[q + X], low[i], S[q + VY], sole, i);
          if (S[q + VY] <= 0) { /* going up over a step */ }
          else if (!homing) { if (far > away || S[q + VX] === 0) { S[q + STATE] = AWAY; S[q + VX] = S[q + VY] = 0; } else S[q + VY] = kick * (0.85 + rng() * 0.3); }
          else if (far < 1.5) { S[q + STATE] = PERCH; S[q + X] = hx; S[q + Y] = hy; S[q + EASE] = 0; S[q + TIMER] = 1 + rng() * 2; }
          else { S[q + VX] = dx / (Math.max(1, Math.round(far / stride)) * air * dt); S[q + VY] = kick; S[q + FACE] = dx > 0 ? 1 : -1; }   // the hops that are left end at home
        }
      } else if (st === FLEE) {
        S[q + FLAP] += dt * flap;
        S[q + VY] += (lift - S[q + VY]) * Math.min(1, dt * SETTLE);
        S[q + VX] += S[q + FACE] * (speed - Math.abs(S[q + VX])) * Math.min(1, dt * 2);
        S[q + X] += S[q + VX] * dt; S[q + Y] += S[q + VY] * dt + (flap > 0 ? Math.sin(S[q + FLAP] * 0.5) * 0.15 : 0);
        const ex = S[q + X] - hx, ey = S[q + Y] - hy;
        if (ex * ex + ey * ey > away2 * share * share) S[q + STATE] = AWAY;
      } else {
        if (near2 < scare2 * 0.64) { flee(q, sx); continue; }
        S[q + FLAP] += dt * flap * 0.77;
        const dx = hx - ox, dy = hy - oy, d = Math.sqrt(dx * dx + dy * dy), sp = Math.min(speed * 1.3, 18 + d * 1.1);
        if (wheel && d > 26 * UK) {                          // an arc: it bears round to its perch, and comes in from a little above it
          const w = sp * haste, up = perch === 'top' ? Math.min(14 * UK, d * 0.2) : 0;
          S[q + VX] += ((dx / d) * w - S[q + VX]) * Math.min(1, dt * 2.6); S[q + VY] += (((dy - up) / d) * w - S[q + VY]) * Math.min(1, dt * 2.6);
          S[q + X] += S[q + VX] * dt; S[q + Y] += S[q + VY] * dt; if (Math.abs(S[q + VX]) > 4) S[q + FACE] = S[q + VX] > 0 ? 1 : -1;
        } else if (d < 1.5) { TO.add(hx, hy, LANDS, sole, i); S[q + STATE] = PERCH; S[q + X] = hx; S[q + Y] = hy; S[q + HOP] = 0.6; S[q + EASE] = 0; S[q + TIMER] = 1 + rng() * 2; }
        else { S[q + X] += dx / d * sp * dt; S[q + Y] += dy / d * sp * dt + (flap > 0 ? Math.sin(S[q + FLAP] * 0.5) * 0.12 : 0); S[q + FACE] = dx > 0 ? 1 : -1; }
      }
      if (!(gone && st === AWAY)) moved += Math.abs(S[q + X] - ox) + Math.abs(S[q + Y] - oy);
      if (dt > 0) { U[i] = (S[q + X] - ox) / dt; W[i] = (S[q + Y] - oy) / dt; }
    }
    kit.stat[0] = moved; kit.stat[1] = fled;
  };

  const kit = {
    kind: 'homing', bounds: new Float32Array([bx0 - m, by0 - m, bx1 - bx0 + 2 * m, by1 - by0 + 2 * m]), count, reactive: true,
    /** what one hears when they start (live/cue.js): wings that leave a perch; what mills about in the open is silent */ answers: ['ear', perch === 'none' ? null : ['flap', 0.22, 1.3]],
    stat: new Float32Array(2), data: S, stride: STRIDE,
    /** 0 at home, 1 flees, 2 away, 3 on its way back @param {number} i */
    stateOf: (i) => S[i * STRIDE + STATE],
    /** Where member i is and which way it goes (it looks, when it sits): x, y, radians. Without i the one at share u of them. @param {number} u @param {any} out @param {number} [i] */
    at(u, out, i = Math.min(count - 1, Math.floor(u * count))) {
      const q = i * STRIDE;
      out[0] = S[q + X]; out[1] = S[q + Y];
      if (out.length > 2) out[2] = Math.abs(U[i]) + Math.abs(W[i]) > 1 ? Math.atan2(W[i], U[i]) : S[q + FACE] > 0 ? 0 : Math.PI;
    },
    /** The air they carry along: px/s at (x, y). A WindFn. @param {number} x @param {number} y @param {any} out */
    wind(x, y, out) { if (!known) { known = true; for (let i = 0, q = 0; i < count; i++, q += STRIDE) { P.x[i] = S[q + X]; P.y[i] = S[q + Y]; } swept.moved(); } swept(x, y, out); },
    /** Startle all that sit or come home within r of (x, y) (no r: all of them); returns how many left. */
    scatter(x = NaN, y = NaN, r = 0) {
      let n = 0;
      if (wT > 0) return 0;
      for (let i = 0, q = 0; i < count; i++, q += STRIDE) {
        if (S[q + STATE] !== PERCH && S[q + STATE] !== RETURN && !(seen && S[q + STATE] === AWAY)) continue;
        const dx = S[q + X] - x, dy = S[q + Y] - y;
        if (r > 0 && x === x && !(dx * dx + dy * dy <= r * r)) continue;
        flee(q, x === x ? x : S[q + X] - S[q + FACE]); n++;
      }
      return n;
    },
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      const T = ctx.v[CLOOP];
      known = false; TO.clear();
      if (!snapped) { snapped = true; if (ctx.collider && perch !== 'none') snap(ctx.collider); }
      if (ctx.cues && ctx.cues.length) {
        if (T > 0) {
          if (takeT !== T || others(ctx.cues)) { takeT = T; takeOf = [...ctx.cues]; rehearse(T, ctx); }
          if (take) { replay(ctx); return; }
        } else for (let c = 0; c < ctx.cues.length; c++) for (let r = 0; r < ctx.cues[c].R.length; r += Q_ROW) for (let i = 0, q = 0; i < count; i++, q += STRIDE) {
          if (S[q + STATE] !== PERCH && S[q + STATE] !== RETURN) continue;
          if (minds(ctx.cues[c], r, i) && FEEL[F_AGE] >= 0 && FEEL[F_AGE] < dt) flee(q, ctx.cues[c].R[r + 1]);
        }
      }
      step(dt, ctx);
    },
    /** @param {any} b @param {LiveCtx} _ctx @param {0|1} pass */
    draw(b, _ctx, pass) {
      const i0 = pass === 1 ? 0 : nFront, i1 = pass === 1 ? nFront : count;
      if (i1 <= i0) return;
      b.style(ST[pass]);
      for (let i = i0, q = i0 * STRIDE; i < i1; i++, q += STRIDE) {
        const st = S[q + STATE];
        if (st === AWAY && gone) continue;
        const x = Math.round(S[q + X]), f = S[q + FACE];
        if ((st === PERCH && !(roam > 0)) || (st === AWAY && foot)) {
          const y = Math.round(S[q + Y]) - Math.round(Math.sin(S[q + HOP] * Math.PI) * 2) * (under ? -1 : 1);
          if (poses) runs(b, S[q + ALT] > 0.15 && S[q + ALT] < 0.85 ? poses.alt : poses.rest, x, y, f, cols); else one(b, i, x, y, 0, ST[pass]);
        } else {
          const w = flap > 0 ? Math.sin(S[q + FLAP]) : kick !== 0 ? -S[q + VY] / Math.abs(kick) : 0;
          if (poses) runs(b, poses.fly[w > 0.3 ? 0 : w < -0.3 ? 2 : 1], x, Math.round(S[q + Y]), f, cols); else one(b, i, x, Math.round(S[q + Y]), 1, ST[pass]);
        }
      }
    },
    reset() { start(); },
  };
  start();
  return { kit: TO.on(kit), origin: [x0, y0] };
}
