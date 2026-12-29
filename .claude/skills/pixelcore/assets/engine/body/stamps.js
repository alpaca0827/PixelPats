// @ts-check
// body/stamps — A BODY BUILT ONCE FOR EACH POSE AND THEN STAMPED BY THE HUNDRED, with the normals of its form: a lamp behind a row of backs lights their edges, a lamp beside it
// their sides, every frame and without a line of paint.
//
//   const S = stampFigure(R);                                       // the last build of a body of onTwo(), onFour(), onMany(), or of a createFigure()
//   b.style(S_STAMP); drawStamp(b, S, x, y);                        // feet at (x, y), whole px; S_STAMP = makeStyle({ z, occ: 0, emis: 0, … })
//
//   const crowd = createStamps({ looks: [{ row: { hairLen: 0.1 }, colors: { skin, top: COAT, legs: JEANS, hair } }, …], face: FLOOR_FACE });
//   life.add(createMembers({ go: walking({ on: { y: 300, depth: 90 }, watch: [320, 120] }), look: crowd, size: [28, 34] }));    // each with a day of its own
//   crowd.draw(b, x, y, 40, 2, { view: 'back', arm: 'up', lift: 1 });                                    // or one by one: look 2, 40 px tall
//
// ONE STAMP. stampFigure(R, o) copies the px of the last build, eyes included, as runs of one colour and one normal: a herd is one body on four legs and a stamp for each pose
//   round 2    px over which an edge turns away (its normal points out of the silhouette; half as much where a part lies over another)
//   face       [nx, ny] of all other px. [0, 0] (default) faces the viewer and takes every lamp in full. FLOOR_FACE = [0, 0.97]: an upright
//              thing on a floor seen from above: what faces us faces DOWN the picture, so a lamp behind it (higher up) reaches its edges only
// A stamp holds colour KEYS: drawStamp(b, S, x, y, colors) puts another table in place of the body's own (R.fig.colors of one with the same parts).
//
// A BANK. createStamps({ looks, slant, face, round, poses }) holds bodies on two legs (onTwo) and builds a stamp when it is first asked for: one for each cut, whole height,
// heading, pose and step of a gesture. Looks that differ in colour only share them.
//   looks     [{ row, colors }, …]: a row of onTwo, its cut (a drape trails and swings with the step, and takes p.wind, -1.5..1.5, in halves; walking() hands on life.wind);
//             colors: ramps, 3 steps are enough, or single colours, from which three are made (topLit: the lit one of top). Left out: some plain ones
//   slant 0   how the floor is seen (onTwo) · poses   gestures by name beside BIPED_POSES · limit 6000 stamps, then it starts anew
//   draw(b, x, y, H, look, pose) → true. H px tall, 12 to 96: another is drawn as the nearest of these. pose, every field optional: view 'side' | 'front' | 'back' and facing ±1, or heading 0-7 (0 right,
//             2 to the viewer, 4 left, 6 away; the odd ones between) · pose 'walk' | 'run' | 'skate' | 'sit' with walk 0 (stands) or 1 and
//             phase 0-1 · arm a gesture's name, lift 0-1 how far it has come, beat its wag · dip 0-1 knees · head -1..1 the head turned left or
//             right in the picture · breath 0-1 · shift -1..1 the weight on one leg · seat px from the seat to the ground. hand (Int32Array 2)
//             is written: the px of the hand that acts, for a lamp or a load
//   cycle(state, H)   px of ground one cycle of steps covers. phase = way / cycle, there is a stamp for every px of the way, and a foot keeps its px
//             while the body goes by (to the side; towards us, away and between it may be 1 px off: for one body use path/stepping.js)
//   size, built, palette   stamps kept, stamps built since the start, every colour they can be painted in, at any height
//
// Cost: about 0.15 ms to build a stamp of 30 px, once; to draw it 60 to 150 rects of the batch.
// Deterministic: the same calls give the same px, in whatever order the stamps were built. Allocates only when it builds.

import { rigTwo } from '../anim/biped.js';
import { poseBiped, clearBiped, BIPED_POSES } from '../anim/biped-poses.js';
import { takes } from '../core/options.js';
import { outlineOf } from '../core/style.js';
import { rowOf } from './shared.js';

/** the normal of an upright thing on a floor seen from above, as batch.pinZ gives it */
export const FLOOR_FACE = Object.freeze([0, 0.97]);

/** @typedef {{ n: number, x: Int16Array, y: Int16Array, w: Uint8Array, h: Uint8Array, key: Uint8Array, nrm: Uint16Array, colors: ArrayLike<number>, hand: Int16Array,
 *   behind: number, box: [number, number, number, number] }} Stamp   runs from the root (between the feet, the ground row) · hand: near x, y, far
 *   x, y · behind: bit 0 the near one, bit 1 the far one lies behind the body · box x, y, w, h */

const nb = (/** @type {number} */ v) => Math.max(1, Math.min(255, Math.round(v * 127) + 128));
/** eight ways an edge can face, and none: light then falls in planes */
const turn3 = (/** @type {number} */ v) => (v > 0.38 ? 1 : v < -0.38 ? -1 : 0);
let N = new Uint16Array(0), T = new Uint8Array(0);

const STAMP = takes('stampFigure', 'round face');

/**
 * The px of the last build of a figure as runs of one colour and one normal.
 * @param {any} R a body (createBody) or a createFigure, built
 * @param {{ round?: number, face?: ArrayLike<number> }} [o] (the head of this file) @returns {Stamp}
 */
export function stampFigure(R, o = {}) {
  STAMP(o);
  const fig = R?.fig ?? R, G = fig?.G;
  if (!G) throw new Error('stampFigure: takes a body of onTwo(), onFour() or onMany(), or a createFigure(). One of fromAbove() gives its own stamp(), one of winged() its own `stamp`; bending() and beating() have none');
  const W = G.w, H = G.h, P = G.part, bb = G.bb, r = Math.max(1, Math.min(4, Math.round(o.round ?? 2))), f = o.face ?? NONE;
  if (N.length < W * H) { N = new Uint16Array(W * H); T = new Uint8Array(W * H); }
  const plain = nb(f[0]) | (nb(f[1]) << 8); let x0 = bb[0], y0 = bb[1], x1 = bb[2], y1 = bb[3], colors = fig.colors.slice();
  T.set(G.tone.subarray(0, W * H));
  // eyes, nose and mouth are drawn over a body: here they are px of it, in a colour it has or in one more. (A tongue hangs out over its edge)
  const M = R.faceMarks;
  if (M) for (let k = 0; k < M.n; k++) {
    let key = colors.lastIndexOf(M.c[k]); if (key < 1) key = colors.push(M.c[k]) - 1;
    for (let j = 0; j < M.h[k]; j++) for (let i = 0; i < M.w[k]; i++) {
      const x = G.ox + M.x[k] + i, y = G.oy + M.y[k] + j;
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      T[y * W + x] = key; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * W + x, p = P[i];
    if (!p) { N[i] = plain; continue; }
    let sx = 0, sy = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (!dx && !dy) continue;
      const xx = x + dx, yy = y + dy, q = xx < 0 || yy < 0 || xx >= W || yy >= H ? 0 : P[yy * W + xx];
      const open = q === 0 ? 1 : q < p && (dx * dx + dy * dy) <= 2 ? 0.5 : 0;        // over the edge, or down on a part that lies behind
      if (open) { const k = open / (dx * dx + dy * dy); sx += dx * k; sy += dy * k; }
    }
    const len = Math.sqrt(sx * sx + sy * sy), s = len > 1e-4 ? Math.min(1, (len * 1.15) / r) / len : 0, nx = turn3(sx * s), ny = turn3(sy * s);
    // an edge to one side still looks a little the way the rest does
    const m = nx && ny ? 0.62 : 0.86;
    N[i] = nx || ny ? nb(nx ? nx * m : f[0] * 0.35) | (nb(ny ? ny * m : f[1] * 0.35) << 8) : plain;
  }
  /** @type {number[]} */ const out = [];
  /** @type {number[]} */ let open = [];                        // runs of the row above that may grow down: index into out
  for (let y = y0; y <= y1; y++) {
    /** @type {number[]} */ const now = [];
    for (let x = x0; x <= x1;) {
      const i = y * W + x;
      if (!T[i]) { x++; continue; }
      let e = x + 1; while (e <= x1 && e - x < 255 && T[y * W + e] === T[i] && N[y * W + e] === N[i]) e++;
      let hit = -1; for (const a of open) if (out[a] === x - G.ox && out[a + 2] === e - x && out[a + 3] < 255 && out[a + 4] === T[i] && out[a + 5] === N[i]) { hit = a; break; }
      if (hit >= 0) { out[hit + 3]++; now.push(hit); } else { now.push(out.length); out.push(x - G.ox, y - G.oy, e - x, 1, T[i], N[i]); }
      x = e;
    }
    open = now;
  }
  const n = out.length / 6, pick = (/** @type {any} */ A, /** @type {number} */ k) => A.from({ length: n }, (/** @type {any} */ _, /** @type {number} */ i) => out[i * 6 + k]), at = [0, 0], hand = new Int16Array(4);
  if (R.hand) for (let i = 0; i < 2; i++) { R.hand(i, at); hand[i * 2] = at[0]; hand[i * 2 + 1] = at[1]; }
  const hid = R.J?.behind;
  return { n, x: pick(Int16Array, 0), y: pick(Int16Array, 1), w: pick(Uint8Array, 2), h: pick(Uint8Array, 3), key: pick(Uint8Array, 4), nrm: pick(Uint16Array, 5), colors, hand, behind: hid ? hid[0] | (hid[1] << 1) : 0,
    box: [x0 - G.ox, y0 - G.oy, x1 - x0 + 1, y1 - y0 + 1] };
}

/**
 * Draw a stamp with its root at (x, y), in the batch's style of the moment.
 * @param {any} b r.batch @param {Stamp} S @param {number} x whole px @param {number} y the ground row @param {ArrayLike<number>} [colors] another table for its keys; what it does not have keeps its colour
 */
export function drawStamp(b, S, x, y, colors = S.colors) {
  const { n, x: X, y: Y, w, h, key, nrm } = S;
  for (let i = 0; i < n; i++) b.facet(x + X[i], y + Y[i], w[i], h[i], colors[key[i]] ?? S.colors[key[i]], nrm[i]);
}

// ---- a bank --------------------------------------------------------------------------------------------------------------

/** what of a look is colour; the rest is its cut */
const COLOURS = /** @type {const} */ (['skin', 'top', 'legs', 'shoes', 'hair', 'over', 'hat', 'pack', 'skirt']);
/** three steps round one colour: shade, itself, light @param {number} c @param {number} [lit] */
function threeOf(c, lit) {
  const ch = (/** @type {number} */ s) => (c >> s) & 255, mix = (/** @type {number} */ k, /** @type {number[]} */ to) => ([16, 8, 0].reduce((v, s, i) => v | (Math.round(ch(s) + (to[i] - ch(s)) * k) << s), 0));
  return [mix(0.42, [10, 10, 24]), c, lit ?? mix(0.24, [255, 236, 208])];
}
const DEFAULT_LOOKS = Object.freeze([
  { colors: { skin: 0xb07a5c, hair: 0x241a1c, top: 0x3c5a74, legs: 0x2a2e3a } }, { row: { hood: 'down' }, colors: { skin: 0x7a5038, hair: 0x181216, top: 0x8a3a30, legs: 0x343038 } },
  { row: { sleeve: 'short' }, colors: { skin: 0xc08a6c, hair: 0x5a3a24, top: 0x4c6248, legs: 0x3a3430 } }, { row: { hairLen: 0.07, build: 0.92 }, colors: { skin: 0xa8745a, hair: 0x2c2024, top: 0x7a6a48, legs: 0x2c3444 } },
  { row: { hairLen: 0.14, build: 0.9 }, colors: { skin: 0xc4947a, hair: 0x6a4a34, top: 0x5a4668, legs: 0xc4947a, skirt: 0x2c2a34 } },
]);
/** share of a cycle a foot stands: walk, run; and px of ground per cycle in heights: walk, run, skate */
const STANCE = 0.62, RUN_STANCE = 0.36, CYCLES = Object.freeze({ walk: 0.78, run: 1.5, skate: 3.2 });
const NONE = Object.freeze([0, 0]), YAW = [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4, Math.PI, (-3 * Math.PI) / 4, -Math.PI / 2, -Math.PI / 4];
/** steps in which lift, head, beat, breath … are drawn */
const LIFTS = 6, BEATS = 4;

const OPTIONS = takes('createStamps', 'looks slant face round poses limit'), LOOK = takes('createStamps: a look', 'row colors');

/**
 * A bank of bodies on two legs (the head of this file).
 * @param {{ looks?: ReadonlyArray<{ row?: any, colors?: Record<string, any> }>, slant?: number, face?: ArrayLike<number>, round?: number, poses?: Record<string, import('../anim/biped-poses.js').BipedPose>, limit?: number }} [o]
 */
export function createStamps(o = {}) {
  OPTIONS(o);
  const looks = o.looks ?? DEFAULT_LOOKS, limit = o.limit ?? 6000, POSES = /** @type {Record<string, any>} */ ({ ...BIPED_POSES, down: null, ...o.poses });
  if (!looks.length) throw new Error('createStamps: needs a look');
  const arms = Object.keys(POSES), mine = Object.keys(o.poses ?? {}).filter((k) => k !== 'down' && !(k in BIPED_POSES)).length;
  if (arms.length > 30) throw new Error(`createStamps: room for ${30 - (arms.length - mine)} gestures of your own beside the ready ones; got ${mine}`);
  /** @type {Map<string, { q: any, rigs: any[], id: number }>} */ const cuts = new Map();
  let windy = false;
  /** a look made ready: its cut, its own table of colours, and what it wears as it was told */
  const rows = looks.map((/** @type {any} */ l) => {
    LOOK(l);
    const { colors: own, ...row } = rowOf(l.row), wears = { ...own, ...l.colors }, C = { ...wears };
    if (C.skin === undefined || C.top === undefined) throw new Error('createStamps: the colors of a look need at least skin and top');
    for (const k of COLOURS) if (typeof C[k] === 'number') C[k] = threeOf(C[k], k === 'top' ? C.topLit : undefined);
    if (row.drape) { windy = true; const c = row.drape.ramp, v = typeof c === 'string' ? C[c] : c; row.drape = { ...row.drape, ramp: typeof v === 'number' ? threeOf(v) : v }; }
    delete C.topLit; C.shoes ??= threeOf(0x1c1a20);
    // what is drawn over a head in a colour of its own has no key in a table: a look with such a colour is a cut for itself
    const f = row.face, marks = [C.brow, f?.eye, f?.white, f?.mouth].filter((v) => typeof v === 'number');
    const key = JSON.stringify([Object.entries(row).map(([k, v]) => [k, k === 'drape' ? { ...v, ramp: v.ramp.length, inside: v.inside === undefined ? 0 : v.inside.length ?? 1, trim: v.trim === undefined ? 0 : 1 } : v]).sort(), Object.entries(C).map(([k, v]) => [k, marks.length ? v : v && v.length]).sort()]);
    let cut = cuts.get(key);
    if (!cut) cuts.set(key, cut = { q: { row, colors: C, drawn: 'solid', tone: 'flat', slant: o.slant ?? 0, shadow: false }, rigs: [], id: cuts.size });
    /** its table at a size: over 80 px a body has other parts, so other keys */
    const at = (/** @type {number} */ size) => Int32Array.from(rigTwo({ ...cut.q, colors: C, row, size }).fig.colors);
    return { cut, wears, colors: at(14), at, marks, /** @type {Int32Array | null} */ large: null };
  });
  const colorsOf = (/** @type {number} */ look, /** @type {number} */ h) => { const r = rows[look % rows.length]; return h > 80 ? (r.large ??= r.at(96)) : r.colors; };
  /** the whole height a body is built at @param {number} H */
  const tall = (H) => Math.max(12, Math.min(96, Math.round(H)));
  /** two whole numbers make the key, so a lookup makes no heap number @type {Map<number, Map<number, Stamp>>} */ const bank = new Map();
  const st = { face: o.face ?? NONE, round: o.round ?? 2 };
  /** the pose in whole steps, as numbers: what the key is made of and what is built, so nothing else can matter */
  const Q = new Int32Array(13), HEAD = 0, MODE = 1, FRAME = 2, ARM = 3, LIFT = 4, BEAT = 5, DIP = 6, LOOKS = 7, BREATH = 8, SHIFT = 9, SEAT = 10, SIDE = 11, WIND = 12;

  const cycle = (/** @type {string} */ state, /** @type {number} */ H) => Math.max(8, Math.round(/** @type {any} */ (CYCLES)[state] * tall(H)));

  /** @param {any} p @param {number} H */
  function read(p, H) {
    const left = (p.facing ?? 1) < 0, mode = p.pose === 'sit' ? 4 : (p.walk ?? (p.phase === undefined ? 0 : 1)) || p.pose === 'skate' ? (p.pose === 'run' ? 2 : p.pose === 'skate' ? 3 : 1) : 0;
    Q[HEAD] = p.heading !== undefined ? p.heading & 7 : p.view === 'front' ? 2 : p.view === 'back' ? 6 : left ? 4 : 0;
    Q[MODE] = mode;
    const F = mode === 1 ? cycle('walk', H) : mode === 2 ? cycle('run', H) : mode === 3 ? 24 : 1, ph = p.phase ?? 0;
    Q[FRAME] = mode && mode < 4 ? Math.floor((ph - Math.floor(ph)) * F + 1e-6) % F : 0;
    const a = p.arm ? arms.indexOf(p.arm) : -1;
    if (p.arm && a < 0) throw new Error(`createStamps: no gesture "${p.arm}" (${arms.join(', ')}): give it in poses`);
    Q[ARM] = a >= 0 && POSES[arms[a]] ? a + 1 : 0;
    Q[LIFT] = Q[ARM] ? Math.round(Math.max(0, Math.min(1, p.lift ?? 1)) * LIFTS) : 0;
    if (!Q[LIFT]) Q[ARM] = 0;
    const wag = Q[ARM] && POSES[arms[Q[ARM] - 1]].wag, bt = p.beat ?? 0;
    Q[BEAT] = wag ? Math.floor((bt - Math.floor(bt)) * 2 * BEATS + 1e-6) % (2 * BEATS) : 0;
    Q[DIP] = Math.round(Math.max(0, Math.min(1, p.dip ?? 0)) * Math.max(1, Math.round(H * 0.05)));
    Q[LOOKS] = Math.round(Math.max(-1, Math.min(1, p.head ?? 0)) * 3); Q[BREATH] = (p.breath ?? 0) > 0.5 ? 1 : 0; Q[SHIFT] = mode ? 0 : Math.round(Math.max(-1, Math.min(1, p.shift ?? 0)) * Math.max(1, Math.round(H * 0.024)));
    Q[SEAT] = mode === 4 ? Math.max(0, Math.min(31, Math.round(p.seat ?? 0))) : 0; Q[SIDE] = p.side === -1 ? 1 : 0;
    Q[WIND] = Math.round(Math.max(-1.5, Math.min(1.5, p.wind ?? 0)) * 2) + 3;
  }

  /** the pose Q on a body @param {any} R @param {number} H */
  function put(R, H) {
    const p = R.pose, m = Q[MODE], h = Q[HEAD], b = R.dims.hipV / 0.487;
    clearBiped(R);                                              // first: it takes back what the last gesture added
    p.yaw = YAW[h]; p.bow = 0; p.nod = 0; p.crouch = Q[DIP]; p.bob = 0; p.breath = Q[BREATH]; p.shift = Q[SHIFT]; p.seat = NaN; p.feet.fill(NaN); p.feetZ.fill(NaN); p.lean = 0; p.swing = 0.4;
    // the head turns left or right in the PICTURE: toward the near side that is the right from behind, the left from the front
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), turn = Q[LOOKS] * 0.36;
    p.headYaw = s < -0.35 ? turn : s > 0.35 ? -turn : Math.abs(turn) * (Q[LOOKS] * c < 0 ? 1.4 : 0.5);
    p.legs = m === 1 ? 'walk' : m === 4 ? 'sit' : m ? 'free' : 'stand';
    if (m === 1) { p.stride = Q[FRAME] / cycle('walk', H); p.halfStride = (cycle('walk', H) * STANCE) / 2; }
    else if (m === 2) running(p, H, Q[FRAME] / cycle('run', H), b); else if (m === 3) skating(p, Q[FRAME] / 24, b);
    else if (m === 4) {
      // on a seat Q[SEAT] px over the ground, the shins down to it; without one on the ground itself, knees drawn up
      const seat = Q[SEAT];
      if (seat) { p.seat = seat + 0.02 * H; for (let i = 0; i < 2; i++) { p.feet[2 * i] = (i ? 0.23 : 0.27) * b; p.feet[2 * i + 1] = 0; p.feetZ[i] = (i ? -1 : 1) * 0.09 * b; } if (!Q[ARM]) poseBiped(R, 'lap', 1); }
      else { p.seat = 0.07 * b; for (let i = 0; i < 2; i++) { p.feet[2 * i] = (i ? 0.25 : 0.3) * b; p.feet[2 * i + 1] = 0; p.feetZ[i] = (i ? -1 : 1) * 0.075 * b; } p.bow = 0.12; if (!Q[ARM]) { p.hands[0] = 0.22 * b; p.hands[1] = 0.22 * b; p.hands[2] = 0.18 * b; p.hands[3] = 0.21 * b; p.handsZ[0] = 0.07 * b; p.handsZ[1] = -0.07 * b; } }
    }
    if (R.drape) { p.stride = m && m < 4 ? Q[FRAME] / (m === 1 ? cycle('walk', H) : m === 2 ? cycle('run', H) : 24) : 0; R.drape.steady(m === 1 ? 0.9 : m === 2 ? 2.4 : m === 3 ? 1.8 : 0, (Q[WIND] - 3) / 2); }
    if (Q[ARM]) poseBiped(R, POSES[arms[Q[ARM] - 1]], Q[LIFT] / LIFTS, { side: Q[SIDE] ? -1 : 1, beat: Math.sin((Q[BEAT] / BEATS) * Math.PI), aim: [c < -0.1 || (Math.abs(c) <= 0.1 && Q[SIDE]) ? -1 : 1, 0.14] });
  }

  /** the first colour of a table that is drawn: 1 is the line, if the work has one (core/style.js) */ const first = outlineOf(undefined, [0]) === null ? 2 : 1;
  /** @type {readonly number[] | null} */ let paints = null;
  const kit = {
    /** what each wears: the colours it was given */ looks: rows.map((r) => r.wears), arms: Object.freeze(arms), slant: o.slant ?? 0, size: 0, built: 0, cycle, windy,
    /** every colour they are painted in, for the scene's palette (what a lamp makes of them: litRamp, shownHex) */
    get palette() { return paints ??= Object.freeze([...new Set([...rows.flatMap((r) => [...r.colors].slice(first)), ...rows.flatMap((r, i) => [...colorsOf(i, 96)].slice(first)), ...rows.flatMap((r) => r.marks)])]); },
    /** the stamp of a pose @param {number} look @param {number} H @param {any} p @returns {Stamp} */
    stamp(look, H, p) {
      const cut = rows[look % rows.length].cut, h = tall(H);
      read(p, h);
      const a = (((cut.id * 128 + h) * 8 + Q[HEAD]) * 5 + Q[MODE]) * 160 + Q[FRAME];
      const b = ((((((((Q[ARM] * 8 + Q[LIFT]) * 8 + Q[BEAT]) * 6 + Q[DIP]) * 7 + Q[LOOKS] + 3) * 2 + Q[BREATH]) * 9 + Q[SHIFT] + 4) * 32 + Q[SEAT]) * 2 + Q[SIDE]) * 7 + (rows[look % rows.length].cut.q.row.drape ? Q[WIND] : 3);
      let of = bank.get(a), S = of && of.get(b);
      if (!S) {
        if (kit.size >= limit) kit.clear();
        if (!(of = bank.get(a))) bank.set(a, of = new Map());
        const R = cut.rigs[h] ??= rigTwo({ ...cut.q, size: h });
        put(R, h); R.build(); S = stampFigure(R, st); of.set(b, S); kit.built++; kit.size++;
      }
      return S;
    },
    /** @param {any} b @param {number} x @param {number} y @param {number} H @param {number} look @param {any} [p] the pose (the head of this file) */
    draw(b, x, y, H, look, p = STAND) {
      const S = kit.stamp(look, H, p), i = Q[SIDE] * 2;
      drawStamp(b, S, x, y, colorsOf(look, tall(H)));
      if (p.hand) { p.hand[0] = x + S.hand[i]; p.hand[1] = y + S.hand[i + 1]; }
      return true;
    },
    /**
     * The hand of a pose, not drawn yet: p.hand is written. True when the body hides it in this view: draw what it holds first, then the body.
     * @param {number} x @param {number} y @param {number} H @param {number} look @param {any} p
     */
    hold(x, y, H, look, p) {
      const S = kit.stamp(look, H, p), i = Q[SIDE];
      p.hand[0] = x + S.hand[i * 2]; p.hand[1] = y + S.hand[i * 2 + 1];
      return ((S.behind >> i) & 1) === 1;
    },
    /** forget every stamp (a page that changes scenes) */
    clear() { bank.clear(); kit.size = 0; },
  };
  return kit;
}
const STAND = Object.freeze({});

/** a run: 0.36 of the cycle on the ground, both feet off it between the steps @param {any} p @param {number} H @param {number} c 0..1 @param {number} b */
function running(p, H, c, b) {
  const hs = (Math.round(CYCLES.run * H) * RUN_STANCE) / 2;
  for (let i = 0; i < 2; i++) {
    let q = c + i * 0.5; q -= Math.floor(q);
    if (q < RUN_STANCE) { p.feet[2 * i] = hs * (1 - (2 * q) / RUN_STANCE); p.feet[2 * i + 1] = 0; } else {
      const u = (q - RUN_STANCE) / (1 - RUN_STANCE), e = u * u * (3 - 2 * u);
      p.feet[2 * i] = hs * (2 * e - 1); p.feet[2 * i + 1] = Math.sin(Math.PI * Math.pow(u, 0.75)) * 0.2 * b;
    }
    const a = Math.cos((c + i * 0.5) * Math.PI * 2);                                     // elbows bent, each hand against its leg
    p.hands[2 * i] = (0.09 - 0.16 * a) * b; p.hands[2 * i + 1] = (0.6 - 0.07 * a) * b; p.handsZ[i] = (i ? -1 : 1) * 0.1 * b;
  }
  p.bow = 0.2; p.bob = Math.round(0.03 * b * Math.abs(Math.sin(c * Math.PI * 2))); p.crouch += 0.02 * b;
}
/** a skater: one leg glides bent, the other pushes out behind and comes back @param {any} p @param {number} c 0..1 @param {number} b */
function skating(p, c, b) {
  for (let i = 0; i < 2; i++) {
    let q = c + i * 0.5; q -= Math.floor(q);
    const push = q < 0.5 ? 0 : Math.sin((q - 0.5) * 2 * Math.PI), s = i ? -1 : 1;
    p.feet[2 * i] = (0.04 - 0.3 * push) * b; p.feet[2 * i + 1] = Math.max(0, push - 0.35) * 0.16 * b; p.feetZ[i] = s * (0.05 + 0.12 * push) * b;
    const a = Math.cos(c * Math.PI * 2) * s;
    p.hands[2 * i] = 0.2 * a * b; p.hands[2 * i + 1] = 0.5 * b; p.handsZ[i] = s * 0.24 * b;
  }
  p.bow = 0.26; p.crouch += 0.05 * b;
}
