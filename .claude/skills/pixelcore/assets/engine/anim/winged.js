// @ts-check
// anim/winged — THE DRAWING OF body/winged.js: masses and wings are worked out in space from a row of numbers, so near and far are right in every
// phase; a picture is built when it is first asked for and kept as runs. createBody({ built: winged() }) is the call; its card has the options, how
// it goes and what it hands out. This is what a ROW holds.
//
//   createBody({ built: winged(), row: [CROW, { colors: { coat: DOVE }, tail: { len: 0.5 } }], size: 40 })     // a dove: the rest stays a crow's
//   … row: [CROW, { tail: { shape: [[0, 0.5], [1, 1.5]], len: 0.7 }, wings: [{ … }] }]                        // a swallow: a forked tail, long wings
//
// A ROW   Lengths are shares of the TRUNK, breast to rump; angles degrees. Copy the nearest and change what you measure.
//   trunk    [[s, top, belly, half], …]   s 0 rump … 1 breast: back and belly over and under the middle line, half the width
//   neck     { at: [s, height], len, r: [[t, radius], …] } · head { r: [half length, half height, half width], eye: [f, g, z] }
//            f along the beak, g up, z to the side, from the middle of the skull · head.beak { len, r: [root, tip], drop, hook, lower }
//   ground, air  how it carries itself: { pitch, neck: [base, middle, end], head, tail, spread, sweep, flex, reach, tuck }
//   wings    one pair or two, of one of two kinds
//     bones  { at: [s, height, z], arm, hand, feathers: [[u, angle, length], …] }   u 0 at the body … 1 the outermost; angle out from
//            straight back. wrist .5: the u that hangs from the wrist · tips .14: round ends; below 0 a skin, hollow between its
//            bones · slots 0: share of the outer ones that stand apart as fingers, primaries 7 of them at most · cover [.52, .44, .34]:
//            how far the coverts reach · camber .1 · fold { at, len, high, drop }: the wrist and the size of the folded wing
//     pane   { at, pane: [[out, ahead], …], rest: [up, sweep, twist, off] }   a stiff outline from the front edge round the tip to the
//            back; rest: where it goes when folded, `off` the flank · veins n, cell (the u of a vein across), lines [[u0, v0, u1, v1, least px], …],
//            in ramp `line`, `lineStep` · rim { ramp, step, wide, from } · haze: the ramp of a blurred wing
//   tail     { at, len, half, fan: [shut, open], shape: [[0 middle … 1 side, share of len], …], tent, droop, feathers }: a fork is
//            longer at its sides, a wedge in the middle; tent 60 folds it upright as a hen's
//   legs     { at, len: [2], r, thigh: [r0, r1], toes: [ahead, behind], foot: [ahead, side], stand .93 }, or a list of pairs; pole: the
//            way the joint points, least: px a trunk must have to show them · hangs: true: it rests upside down
//   parts    { name: { on: 'head' | 'trunk', path: [[f, g, z], …], r: [r0, r1], ramp, pair, half, comb } }   comb, crest, ear, feeler, sting
//   colors   { coat: dark → light, … } · base { wing, cover, arm, hand, fore, hind, tail, beak, leg, head, … : the name of one } · step { … }
//   marks    [{ on, face, ramp, step, s | u: [from, to], b | v: [from, to], bars: { every, duty, along: 'v', skew }, spots: [[a, b, r], …], clear, when }]
//            painted in this order. on: trunk neck head thigh, body for these; cover arm hand (feathers: the last two), fore hind,
//            wing for all; tail, or a list. On a wing u runs from the body to the tip, v from the front edge to the back; on
//            the tail u goes across; on a mass s runs along it (head: 0 the beak … 1 the nape) and b from its back (0) to its belly
//            (1). They stay with the wing as it beats and turns. face 'top' | 'under' · clear: one sees through it
//   beat, flight, walk, poses   anim/winged-poses.js, anim/winged-move.js · metres: from tip to tip in life · thin 0 … 1: how much light comes through the
//            wings · clear .16: how much a pane shows · eyeColor, pupilColor, eyeSize, glint · look 34, blink, turn, wind: what it does by itself
//
// Cost: 0.06 ms a picture at 24 px, 0.2 at 64, 0.7 at 140; 60 to 400 rects. Angles go in steps of about a px at the tip. Deterministic.

import { createMass } from './biped-mass.js';
import { curve } from './quad-solid.js';
import { contactShadow } from './shadow.js';
import { actorBox } from './sheet.js';
import { liveStyle } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';
import { hash2 } from '../core/rng.js';
import { styled } from '../core/style.js';
import { clamp } from '../core/math.js';
import { WV, wingedPose, wingedPoseData, wingedBeat, wingedBeatData } from './winged-poses.js';

const PI = Math.PI, TAU = PI * 2, RAD = PI / 180;
const smooth = (/** @type {number} */ t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** groups of px that melt into each other or part from each other (biped-mass.js) */
const BODY = 1, BEAK = 3, TAIL = 18, FARW = 20, NEARW = 24, LEG = 28;

/**
 * The grids bodies are worked out on, by size: a flock of one size shares one, nothing in it outlives a build.
 * @type {Map<number, any>}
 */
const GRIDS = new Map();
function gridOf(/** @type {number} */ size) {
  let g = GRIDS.get(size);
  if (g) return g;
  const n = size * size, f = () => new Float32Array(n);
  g = { G: { w: size, h: size, ox: size >> 1, oy: size >> 1, part: new Uint8Array(n), tone: new Uint8Array(n), bb: new Int32Array([size, size, -1, -1]) }, M: createMass(), serial: 0,
    SM: new Int32Array(n), SK: new Uint8Array(n), SI: new Uint8Array(n), ST: new Int8Array(n), SF: new Int8Array(n), SU: f(), SV: f(), SZ: f(), SX: f(), SY: f(), SW: f(), MS: new Int8Array(n), PK: new Uint16Array(n), HZ: new Uint8Array(n), PZ: f(), KEY: new Uint8Array(n), NRM: new Uint16Array(n), box: new Int32Array(4), panes: false };
  GRIDS.set(size, g);
  return g;
}

/**
 * A body with wings, from the options of body/winged.js.
 * @param {{ row: any, colors: Record<string, ArrayLike<number>>, size?: number, tone?: 'form' | 'lit', light?: ArrayLike<number>, outline?: number | null, slant?: number,
 *   shadow?: ArrayLike<number> | boolean, mat?: any, z?: number, name?: string, steps?: number, keep?: number, only?: string }} o
 */
export function rigWinged(o) {
  const row = o.row;
  if (!Array.isArray(row.wings) || !Array.isArray(row.trunk)) throw new Error('winged: a row needs a `trunk` and `wings` (rows/winged.js has three to start from, ref.mjs api anim/winged every field)');
  const L = 1, tr = row.trunk;

  // ===================================================================================================
  // the row, in shares of the trunk's length, and how many px one is
  // ===================================================================================================

  const topAt = (/** @type {number} */ s) => curve(tr, s, 1), lowAt = (/** @type {number} */ s) => curve(tr, s, 2), halfAt = (/** @type {number} */ s) => curve(tr, s, 3);
  /** one pair of wings: a chain of two bones that feathers or a skin hang from, or one stiff pane */
  const WINGS = row.wings.map((/** @type {any} */ w, /** @type {number} */ i) => {
    const pane = w.pane ?? null;
    if (!pane && !(w.arm > 0 && w.hand > 0 && Array.isArray(w.feathers))) throw new Error('winged: a wing has `arm`, `hand` and `feathers`, or it is one stiff `pane`');
    const reach = pane ? Math.max(...pane.map((/** @type {number[]} */ p) => p[0])) : w.arm + w.hand * 0.92 + w.feathers[w.feathers.length - 1][2] * Math.sin(w.feathers[w.feathers.length - 1][1] * RAD);
    return { ...w, pane, reach, i, name: i ? 'hind' : 'fore', long: pane ? 0 : curve(w.feathers, 0.8, 2), deep: pane ? 0 : curve(w.feathers, (w.wrist ?? 0.5) * 0.6, 2) };
  });
  const half = Math.max(...WINGS.map((/** @type {any} */ w) => (w.at[2] ?? 0) + w.reach)), hd = row.head, nk = row.neck ?? { at: [0.92, 0.1], len: 0.1, r: [[0, 0.2], [1, 0.18]] }, tl = row.tail, bk = hd.beak;
  if (tl && !(tl.fan && tl.shape && tl.len >= 0)) throw new Error(`winged: a tail is { len, shape, fan }, and this one has no ${['len', 'shape', 'fan'].filter((k) => tl[k] === undefined).join(', no ')} (the row under it has no tail)`);
  for (const [nm, p] of Object.entries(row.parts ?? {})) if (p && !(/** @type {any} */ (p).path || /** @type {any} */ (p).at)) throw new Error(`winged: parts.${nm} lies nowhere: it needs a path, or at`);
  const long = 1 + nk.len + hd.r[0] * 1.5 + (bk?.len ?? 0) + (tl?.len ?? 0);
  const k = (o.size ?? 48) / (2 * half), span = 2 * half * k, size = Math.max(span, long * k);
  // what a small body needs larger to read: 0 from 44 px up, 1 at 14 px and under
  const small = clamp((44 - size) / 30, 0, 1), hk = 1 + 0.32 * small * (hd.grow ?? 1), slant = clamp(o.slant ?? 0.16, -1, 1), CE = Math.sqrt(1 - slant * slant), SE = slant;
  const lit = o.tone === 'lit', li = o.light ?? [-0.6, -0.8], lm = Math.hypot(li[0], li[1]) || 1, LV = [(li[0] / lm) * 0.84, (li[1] / lm) * 0.84, 0.54];

  const inside = (/** @type {number[]} */ p) => { const q = clamp(p[0], 0, 1), t = topAt(q), l = lowAt(q), m = (t + l) / 2, r = Math.hypot((p[1] - m) / Math.max(0.01, (t - l) / 2), p[2] / Math.max(0.01, halfAt(q))), c = r > 0.8 ? 0.8 / r : 1; return [p[0], m + (p[1] - m) * c, p[2] * c]; };
  // (a joint written a little outside the trunk is taken in, or the leg would hang in the air beside it)
  const legs = (row.legs ? [row.legs].flat() : []).map((/** @type {any} */ l) => ({ ...l, at: inside(l.at), all: l.len[0] + l.len[1] }));
  // (legs too small to be drawn hold nothing up: the belly lies on the perch)
  const main = legs[0], stands = !!main && !(main.least && k < main.least), onFoot = stands ? main.all * (main.stand ?? 0.93) : 0;

  // ===================================================================================================
  // colours: every ramp in one table, a part of the body is a place in it
  // ===================================================================================================

  const ramps = o.colors;
  o = styled(o, .../** @type {any[]} */ (Object.values(ramps)));
  /** @type {number[]} */ const colors = [o.outline ?? 0];
  /** @type {Record<string, [number, number]>} */ const rampAt = {};
  const rampOf = (/** @type {string} */ nm) => {
    if (!rampAt[nm]) { const r = ramps[nm]; if (!r) throw new Error(`winged: the row names the ramp '${nm}', which its \`colors\` do not have (have: ${Object.keys(ramps).join(', ')})`); rampAt[nm] = [colors.length, r.length]; for (let i = 0; i < r.length; i++) colors.push(r[i]); }
    return rampAt[nm];
  };
  const colorKey = (/** @type {number} */ c) => { const i = colors.indexOf(c, 1); return i > 0 ? i : colors.push(c) - 1; };
  const mid = (/** @type {number} */ n) => (n <= 4 ? 1 : n === 5 ? 2 : 3);
  // KINDS of parts: the masses, the tail, what a wing is made of, and what the row adds under names of its own
  const KIND = /** @type {string[]} */ (['trunk', 'neck', 'head', 'beak', 'thigh', 'leg', 'foot', 'tail', 'cover', 'arm', 'hand', 'fore', 'hind', 'feeler', ...Object.keys(row.parts ?? {})]);
  const SAME = /** @type {Record<string, string[]>} */ ({ body: ['trunk', 'neck', 'head', 'thigh'], wing: ['cover', 'arm', 'hand', 'fore', 'hind'], feathers: ['arm', 'hand'], legs: ['thigh', 'leg', 'foot'] });
  const START = [0], COUNT = [1], BASE = [0], OF = [0];
  /** @type {Map<string, number>} */ const ids = new Map();
  const baseOf = (/** @type {string} */ kind) => row.base?.[kind] ?? (kind === 'thigh' ? row.base?.trunk : kind === 'foot' ? row.base?.leg : kind === 'arm' || kind === 'hand' || kind === 'fore' || kind === 'hind' ? row.base?.wing ?? row.base?.cover : kind === 'cover' ? row.base?.wing : undefined) ?? row.parts?.[kind]?.ramp ?? 'coat';
  const partOf = (/** @type {string} */ kind, /** @type {string} */ ramp) => {
    const nm = `${kind}/${ramp}`; let id = ids.get(nm);
    if (id === undefined) { const [a, n] = rampOf(ramp); id = START.length; START.push(a); COUNT.push(n); BASE.push(mid(n) + (row.step?.[kind] ?? 0)); OF.push(KIND.indexOf(kind)); ids.set(nm, id); }
    return id;
  };
  /** the part of every kind */ const ID = Object.fromEntries(KIND.map((n) => [n, partOf(n, baseOf(n))]));
  for (const [nm, p] of Object.entries(row.parts ?? {})) if (/** @type {any} */ (p).ramp) partOf(nm, /** @type {any} */ (p).ramp);

  // marks: s, b on a mass (along it, back to belly), u, v on a wing or the tail (body to tip, front edge to back edge)
  /** @type {Record<string, any[]>} */ const marks = Object.fromEntries(KIND.map((n) => [n, []]));
  for (const m of row.marks ?? []) for (const on of [m.on].flat()) for (const kind of SAME[on] ?? [on]) {
    if (!marks[kind]) throw new Error(`winged: a mark on '${kind}' (have: ${[...KIND, ...Object.keys(SAME)].join(', ')})`);
    const a = m.s ?? m.u ?? [-9, 9], b = m.b ?? m.v ?? [-9, 9];
    marks[kind].push({ a0: a[0], a1: a[1], b0: b[0], b1: b[1], id: m.ramp ? partOf(kind, m.ramp) : 0, step: m.step ?? 0, face: m.face === 'top' ? 1 : m.face === 'under' ? -1 : 0, bars: m.bars ?? null, spots: m.spots ?? null, wave: m.wave ?? 0, clear: !!m.clear, from: m.from ?? 0, when: m.when ?? null });
  }
  const eyeKey = colorKey(row.eyeColor ?? 0x120c12), pupilKey = row.pupilColor !== undefined ? colorKey(row.pupilColor) : 0, glintKey = row.glint === false ? 0 : colorKey(row.glint ?? 0xf4f6ee);
  if (colors.length > 250) throw new Error('winged: more than 250 colours in one row');

  // ===================================================================================================
  // the grid, scratch, places
  // ===================================================================================================

  const reachAll = Math.max(half * 1.02, ...WINGS.filter((/** @type {any} */ w) => w.pane).map((/** @type {any} */ w) => Math.hypot(w.at[0] - 0.5, w.at[1]) + Math.max(...w.pane.map((/** @type {number[]} */ p) => Math.hypot(p[0], p[1])))), 0.55 + nk.len + hd.r[0] * 2 * hk + (bk?.len ?? 0) * 1.4, 0.55 + (tl?.len ?? 0) * 1.05, onFoot + 0.7, ...Object.values(row.parts ?? {}).map((/** @type {any} */ p) => 0.6 + nk.len + hd.r[0] + Math.hypot(...(p.path ? p.path[p.path.length - 1] : p.to ?? p.at))));
  const OPEN_A = new Int32Array(1024), OPEN_B = new Int32Array(1024);
  const SIZE = Math.ceil((2 * (reachAll * k + 4) + 1) / 16) * 16;
  const T = new Float64Array(9), HF = new Float64Array(9), P = new Float64Array(3), Q = new Float64Array(3), O2 = new Int32Array(2), vec = new Float64Array(WV.SIZE), use = new Float64Array(WV.SIZE);
  const NU = clamp(Math.round(span / 9), 7, 15), VS = [0, 0.32, 0.66, 1], MESH = new Float64Array(5 * 40 * 6);
  /** angle and length of the feather at every step of the mesh */
  const RAYS = WINGS.map((/** @type {any} */ w) => { const a = new Float64Array(NU * 2); if (!w.pane) for (let i = 0; i < NU; i++) { a[i * 2] = curve(w.feathers, i / (NU - 1), 1) * RAD; a[i * 2 + 1] = curve(w.feathers, i / (NU - 1), 2); } return a; });
  /** places after a build: [px right, px up, px toward the viewer] from the root */
  const J = { head: new Float64Array(3), beak: new Float64Array(3), eye: new Float64Array(3), back: new Float64Array(3), belly: new Float64Array(3), tail: new Float64Array(3), tips: [new Float64Array(3), new Float64Array(3)], feet: [new Float64Array(3), new Float64Array(3)], middle: new Float64Array(3), shoulder: new Float64Array(3) };
  const PLACES = [J.head, J.beak, J.eye, J.back, J.belly, J.tail, J.tips[0], J.tips[1], J.feet[0], J.feet[1], J.middle, J.shoulder];

  /** the axes of a body or a head: X ahead, Y up, Z to its right, each as px right, down, near @param {Float64Array} M9 @param {number} yaw @param {number} pitch @param {number} bank */
  function frame(M9, yaw, pitch, bank) {
    const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cb = Math.cos(bank), sb = Math.sin(bank);
    const put = (/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => { M9[i] = x; M9[i + 1] = -y * CE + z * SE; M9[i + 2] = y * SE + z * CE; };
    const ux = -sp * c, uy = cp, uz = -sp * s;
    put(0, cp * c, sp, cp * s); put(3, cb * ux - sb * s, cb * uy, cb * uz + sb * c); put(6, -cb * s - sb * ux, -sb * uy, cb * c - sb * uz);
  }
  /** a place of the body (ahead, up, right; shares) → px from its middle in P */
  function see(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) { P[0] = (T[0] * x + T[3] * y + T[6] * z) * k; P[1] = (T[1] * x + T[4] * y + T[7] * z) * k; P[2] = (T[2] * x + T[5] * y + T[8] * z) * k; }

  /** the grid of this build, its mass raster and the middle of the trunk in it */
  /** @type {any} */ let W = null;
  let ox = 0, oy = 0, cx = 0, cy = 0;
  const node = (/** @type {number} */ ra, /** @type {number} */ rb) => W.M.node(P[0], P[1] + oy + 0.5, P[2], Math.max(ra * k, 0.74), Math.max(rb * k, 0.74));
  const tell = (/** @type {Float64Array} */ out) => { out[0] = P[0] + cx; out[1] = -(P[1] + cy); out[2] = P[2]; };

  // ===================================================================================================
  // sheets: a mesh of places with u, v; every px of it asks what it is painted as
  // ===================================================================================================

  let nI = 0, nJ = 0;
  const vertex = (/** @type {number} */ i, /** @type {number} */ j, /** @type {number} */ u, /** @type {number} */ v) => { const c = (i * nJ + j) * 5; MESH[c] = P[0]; MESH[c + 1] = P[1]; MESH[c + 2] = P[2]; MESH[c + 3] = u; MESH[c + 4] = v; };
  /** the px of a mesh that `paint` does not leave open. sd: 1, or −1 for a mesh that is mirrored @param {(u: number, v: number, face: number) => number} paint */
  function sheet(paint, /** @type {number} */ sd) {
    const { SM, SK, SI, ST, SF, SU, SV, SZ, SX, SY, SW } = W, w = SIZE, id = ++W.serial, B = W.box;
    B[0] = w; B[1] = w; B[2] = -1; B[3] = -1;
    const put = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {number} */ u, /** @type {number} */ v, /** @type {number} */ face, /** @type {number} */ nx, /** @type {number} */ ny, /** @type {number} */ nz, /** @type {boolean} */ line) => {
      if (x < 2 || y < 2 || x > w - 3 || y > w - 3) return;
      const c = y * w + x; if (SM[c] === id && (line || SZ[c] >= z)) return;
      const kind = paint(u, v, face); if (kind === 0 && !line) return;
      SM[c] = id; SK[c] = kind || 1; SI[c] = O2[0]; ST[c] = O2[1]; SF[c] = face; SU[c] = u; SV[c] = v; SZ[c] = z; SX[c] = nx; SY[c] = ny; SW[c] = nz;
      if (x < B[0]) B[0] = x; if (y < B[1]) B[1] = y; if (x > B[2]) B[2] = x; if (y > B[3]) B[3] = y;
    };
    const tri = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c) => {
      a *= 5; b *= 5; c *= 5;
      const x0 = MESH[a], y0 = MESH[a + 1], z0 = MESH[a + 2], x1 = MESH[b], y1 = MESH[b + 1], z1 = MESH[b + 2], x2 = MESH[c], y2 = MESH[c + 1], z2 = MESH[c + 2];
      const ax = x1 - x0, ay = y1 - y0, az = z1 - z0, bx = x2 - x0, by = y2 - y0, bz = z2 - z0, area = ax * by - ay * bx;
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = area; const m = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1), f = area < 0 ? -m : m; nx *= f; ny *= f; nz *= f;
      const o3 = ((a / 5) / nJ) | 0; NORM[o3 * 3] = nx; NORM[o3 * 3 + 1] = ny; NORM[o3 * 3 + 2] = nz;
      if (Math.abs(area) < 1e-4) return;
      const face = area * sd > 0 ? 1 : -1, ia = 1 / area, e = -1e-5;
      const xa = Math.max(2, Math.ceil(ox + Math.min(x0, x1, x2) - 0.001)), xb = Math.min(w - 3, Math.floor(ox + Math.max(x0, x1, x2) + 0.001)), ya = Math.max(2, Math.ceil(oy + Math.min(y0, y1, y2) - 0.001)), yb = Math.min(w - 3, Math.floor(oy + Math.max(y0, y1, y2) + 0.001));
      const it = by * ia, iq = -ay * ia, ir = -it - iq, far = xb - xa > 3;
      for (let y = ya; y <= yb; y++) {
        const py = y - oy - y0; let from = xa, to = xb;
        // (from side to side of the triangle on this row; the test below is the one that counts)
        if (far) for (let g = 0; g < 3; g++) {
          const d = g === 0 ? it : g === 1 ? iq : ir, h = g === 0 ? py * bx * ia : g === 1 ? -ax * py * ia : -1 + (ax * py - py * bx) * ia; if (Math.abs(d) < 1e-9) continue;
          const at = (h + e) / d + ox + x0; if (d > 0) { if (at > from) from = Math.ceil(at - 1e-6); } else if (at < to) to = Math.floor(at + 1e-6);
        }
        for (let x = from, on = false; x <= to; x++) {
        const px = x - ox - x0, t = (px * by - py * bx) * ia, q = (ax * py - ay * px) * ia; if (t < e || q < e || t + q > 1 - e) { if (on) break; continue; }
        on = true;
        const o1 = y * w + x, z = z0 + az * t + bz * q; if (SM[o1] === id && SZ[o1] >= z) continue;
        const r = 1 - t - q, u = MESH[a + 3] * r + MESH[b + 3] * t + MESH[c + 3] * q, v = MESH[a + 4] * r + MESH[b + 4] * t + MESH[c + 4] * q, kind = paint(u, v, face); if (kind === 0) continue;
        SM[o1] = id; SK[o1] = kind; SI[o1] = O2[0]; ST[o1] = O2[1]; SF[o1] = face; SU[o1] = u; SV[o1] = v; SZ[o1] = z; SX[o1] = nx; SY[o1] = ny; SW[o1] = nz;
        if (x < B[0]) B[0] = x; if (y < B[1]) B[1] = y; if (x > B[2]) B[2] = x; if (y > B[3]) B[3] = y;
      }
      }
    };
    for (let i = 0; i < nI - 1; i++) for (let j = 0; j < nJ - 1; j++) { const a = i * nJ + j, b = a + nJ; tri(a, b, b + 1); tri(a, b + 1, a + 1); }
    // seen edge-on a sheet has no px of its own: its front edge, and the way out to its tip, are always there
    const edge = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ o3) => {
      a *= 5; b *= 5; const x0 = Math.round(MESH[a]), y0 = Math.round(MESH[a + 1]), dx = Math.round(MESH[b]) - x0, dy = Math.round(MESH[b + 1]) - y0, n = Math.max(Math.abs(dx), Math.abs(dy), 1);
      for (let q = 0; q <= n; q++) { const t = q / n; put(ox + x0 + even(dx * t), oy + y0 + even(dy * t), MESH[a + 2] + (MESH[b + 2] - MESH[a + 2]) * t, MESH[a + 3] + (MESH[b + 3] - MESH[a + 3]) * t, MESH[a + 4] + (MESH[b + 4] - MESH[a + 4]) * t, NORM[o3 * 3 + 2] >= 0 ? 1 : -1, NORM[o3 * 3], NORM[o3 * 3 + 1], NORM[o3 * 3 + 2], true); }
    };
    return { edge, id, B };
  }
  const NORM = new Float64Array(3 * 48);
  const even = (/** @type {number} */ v) => (v < 0 ? -Math.round(-v) : Math.round(v));
  /** the place of (u, v) on the mesh → P */
  function onMesh(/** @type {number} */ u, /** @type {number} */ v) {
    let i = 0; while (i < nI - 2 && MESH[(i + 1) * nJ * 5 + 3] < u) i++;
    let j = 0; while (j < nJ - 2 && MESH[(i * nJ + j + 1) * 5 + 4] < v) j++;
    const a = (i * nJ + j) * 5, b = a + nJ * 5, u0 = MESH[a + 3], u1 = MESH[b + 3], v0 = MESH[a + 4], v1 = MESH[a + 9], t = u1 > u0 ? clamp((u - u0) / (u1 - u0), 0, 1) : 0, q = v1 > v0 ? clamp((v - v0) / (v1 - v0), 0, 1) : 0;
    for (let e = 0; e < 3; e++) P[e] = (MESH[a + e] * (1 - q) + MESH[a + 5 + e] * q) * (1 - t) + (MESH[b + e] * (1 - q) + MESH[b + 5 + e] * q) * t;
  }
  /** a line 1 px wide on the sheet, from (u0, v0) to (u1, v1): steps darker or lighter, or a part of its own; what is clear glass becomes solid under it */
  function vein(/** @type {number} */ id, /** @type {number} */ u0, /** @type {number} */ v0, /** @type {number} */ u1, /** @type {number} */ v1, /** @type {number} */ part, /** @type {number} */ step, n = 3, glass = false) {
    const { SM, SK, SI, ST, SZ } = W, w = SIZE;
    onMesh(u0, v0); let ax = Math.round(P[0]), ay = Math.round(P[1]), az = P[2];
    for (let i = 1; i <= n; i++) {
      onMesh(u0 + ((u1 - u0) * i) / n, v0 + ((v1 - v0) * i) / n);
      const bx = Math.round(P[0]), by = Math.round(P[1]), dx = bx - ax, dy = by - ay, m = Math.max(Math.abs(dx), Math.abs(dy));
      for (let q = i === 1 ? 0 : 1; q <= m; q++) {
        const x = ox + ax + even((dx * q) / (m || 1)), y = oy + ay + even((dy * q) / (m || 1)), c = y * w + x; if (x < 2 || y < 2 || x > w - 3 || y > w - 3 || SM[c] !== id || SZ[c] > az + ((P[2] - az) * q) / (m || 1) + 1.6 || (glass && SK[c] !== 2)) continue;
        SK[c] = 1; if (part) { SI[c] = part; ST[c] = step; } else ST[c] += step;
      }
      ax = bx; ay = by; az = P[2];
    }
  }
  /** the sheet into the picture: the rim first, then every px that nothing nearer has. pane: what a clear px is written as (0: left open) */
  function lay(/** @type {{ id: number, B: Int32Array }} */ S, /** @type {number} */ gr, /** @type {number} */ dim, /** @type {any} */ rim, bias = 0) {
    const { SM, SK, SI, ST, SU, SZ, SX, SY, SW, MS, PK, PZ, M } = W, w = SIZE, B = S.B, id = S.id;
    if (rim) for (let ring = 1; ring <= rim.wide; ring++) for (let y = B[1]; y <= B[3]; y++) for (let x = B[0]; x <= B[2]; x++) {
      const c = y * w + x; if (SM[c] !== id || SK[c] > 2 || (ring > 1 && SU[c] < rim.from)) continue;
      const out = ring === 1 ? SM[c - 1] !== id || SM[c + 1] !== id || SM[c - w] !== id || SM[c + w] !== id : SK[c - 1] === ring + 1 || SK[c + 1] === ring + 1 || SK[c - w] === ring + 1 || SK[c + w] === ring + 1;
      if (out) {
        SK[c] = ring + 2; SI[c] = rim.id; ST[c] = rim.step;
        // (an edge looks outward: the one that faces the light catches it)
        const ex = (SM[c + 1] !== id ? 1 : 0) - (SM[c - 1] !== id ? 1 : 0), ey = (SM[c + w] !== id ? 1 : 0) - (SM[c - w] !== id ? 1 : 0);
        if (ring === 1 && (ex || ey)) { const m = 0.72 / Math.sqrt(ex * ex + ey * ey); SX[c] = ex * m; SY[c] = ey * m; SW[c] = 0.7; }
      }
    }
    for (let y = B[1]; y <= B[3]; y++) for (let x = B[0]; x <= B[2]; x++) {
      const c = y * w + x; if (SM[c] !== id) continue;
      if (SK[c] === 2) { if (PK[c] === 0 || PZ[c] < SZ[c]) { PK[c] = SI[c] | 256; PZ[c] = SZ[c]; W.panes = true; } continue; }
      if (M.put(x, y, SZ[c] + bias, SX[c], SY[c], SW[c], SI[c], gr, dim)) MS[c] = ST[c];
    }
  }

  // ===================================================================================================
  // what a px of a wing is
  // ===================================================================================================

  /** numbers of the wing that is painted now */
  const F = { w: /** @type {any} */ (null), nArm: 3, nHand: 4, wrist: 0.5, slot: 0, gap: 0, chord: 1, out: 1, tips: 0, cover: [0.5, 0.42, 0.3], kinds: [0, 0, 0], deep: 1, rows: 1, tiles: 8, wide: [0, 0], skin: false };
  /** the marks of a kind over (id, step) in O2 @param {any[]} list @param {number} a @param {number} b @param {number} face @param {number} wide px of the whole way a @param {number} high px of the whole way b @returns {number} 1 solid, 2 clear */
  function marked(list, a, b, face, wide, high) {
    let kind = 1;
    for (let i = 0; i < list.length; i++) {
      const m = list[i]; if (m.face && m.face !== face) continue;
      const w = m.wave ? m.wave * (hash2(Math.floor(b * 7), 3, 5) - 0.5) : 0;
      // a band under one px wide is one px wide
      const ga = Math.max(0, (1 / wide - (m.a1 - m.a0)) / 2), gb = Math.max(0, (1 / high - (m.b1 - m.b0)) / 2);
      if (a < m.a0 - ga + w || a > m.a1 + ga + w || b < m.b0 - gb || b > m.b1 + gb) continue;
      if (m.bars) { const along = m.bars.along === 'v', len = along ? high : wide, e = Math.max(m.bars.every * len, 3.2), q = ((along ? b : a) * len) / e + (m.bars.skew ?? 0) * (along ? a : b); if (q - Math.floor(q) > (m.bars.duty ?? 0.5)) continue; }
      if (m.spots) { let in_ = false; for (const s of m.spots) { const da = (a - s[0]) * wide, db = (b - s[1]) * high, r = Math.max(s[2] * k, 0.6); if (da * da + db * db < r * r) { in_ = true; break; } } if (!in_) continue; }
      if (m.when && !m.when(a, b, face)) continue;
      if (m.clear) { kind = 2; if (m.id) O2[0] = m.id; continue; }
      if (m.id) { O2[0] = m.id; kind = 1; }
      O2[1] += m.step;
    }
    return kind;
  }
  /** feathers or skin @param {number} u @param {number} v @param {number} face */
  function plume(u, v, face) {
    const hand = u > F.wrist, n = hand ? F.nHand : F.nArm, g = (hand ? (u - F.wrist) / (1 - F.wrist) : u / F.wrist) * n, f = g - Math.floor(g), e = 2 * f - 1, e2 = e * e;
    if (F.tips > 0 ? v > 1 - F.tips * e2 : v > 1 + F.tips * (1 - e2)) return 0;
    if (hand && F.slot > 0 && v > 1 - F.slot && Math.abs(e) > 1 - F.gap * smooth((v - 1 + F.slot) / F.slot + 0.25)) return 0;
    const q = u / F.wrist, cov = q < 1 ? F.cover[0] + (F.cover[1] - F.cover[0]) * q : F.cover[1] + ((F.cover[2] - F.cover[1]) * (u - F.wrist)) / (1 - F.wrist), px = F.deep, under = face < 0 ? 1 : 0;
    let i = v < cov ? 0 : hand ? 2 : 1, st = i === 0 ? 0 : -1;
    if (F.rows > 0 && cov > 0) {
      // the coverts lie in rows like tiles: each row ends in round edges, lighter toward the front, a line of shade under it
      const m = u * F.tiles; i = hand ? 2 : 1; st = -1;
      for (let r = F.rows; r >= 1; r--) {
        const at = (cov * r) / F.rows, h = m + (r & 1) * 0.5, d = 2 * (h - Math.floor(h)) - 1, end = at - (1.7 / px) * d * d;
        if (v < end) { i = 0; st = F.rows > 1 && r === 1 ? 1 : 0; } else if (v < end + 1.15 / px) { if (r === F.rows) st = -2; else st -= 1; break; } else break;
      }
    }
    // a feather is lit along the side that lies on top, where there is room to show it
    const w = F.wide[hand ? 1 : 0]; if (i > 0 && w >= 5.5 && f * w > 1 && f * w < 2.3 && v < 0.96) st += 1;
    O2[0] = F.kinds[i]; O2[1] = st - under;
    return marked(marks[KIND[OF[F.kinds[i]]]], u, v, face, F.out, F.chord);
  }
  /** one stiff pane @param {number} u @param {number} v @param {number} face */
  function pane(u, v, face) {
    O2[0] = F.kinds[0]; O2[1] = face < 0 ? -1 : 0;
    return marked(marks[KIND[OF[F.kinds[0]]]], u, v, face, F.out, F.chord * Math.max(0.2, u));
  }

  // ===================================================================================================
  // the wings of a pose
  // ===================================================================================================

  const A1 = new Float64Array(9), A2 = new Float64Array(9);
  /** the axes of a bone: out along it, back across it, up off its face @param {Float64Array} A @param {number} up @param {number} sweep @param {number} twist @param {number} sd @param {number} flex */
  function bone(A, up, sweep, twist, sd, flex) {
    const ce = Math.cos(up), se = Math.sin(up), cw = Math.cos(sweep), sw = Math.sin(sweep), dx = sw * ce, dy = se, dz = cw * ce * sd;
    // across the bone in the plane of the wing, then turned about it by the twist
    let bx = -cw, by = 0, bz = sw * sd, nx = sd * (by * dz - bz * dy), ny = sd * (bz * dx - bx * dz), nz = sd * (bx * dy - by * dx); { const m = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); nx *= m; ny *= m; nz *= m; }
    const ct = Math.cos(twist), st = Math.sin(twist), tx = ct * bx - st * nx, ty = ct * by - st * ny, tz = ct * bz - st * nz, mx = ct * nx + st * bx, my = ct * ny + st * by, mz = ct * nz + st * bz;
    const cf = Math.cos(flex), sf = Math.sin(flex);
    A[0] = cf * dx + sf * tx; A[1] = cf * dy + sf * ty; A[2] = cf * dz + sf * tz; A[3] = cf * tx - sf * dx; A[4] = cf * ty - sf * dy; A[5] = cf * tz - sf * dz; A[6] = mx; A[7] = my; A[8] = mz;
  }
  /** how far the trunk's skin stands out to the side at (ahead, up) */
  function flank(/** @type {number} */ x, /** @type {number} */ y) {
    const s = clamp(x + 0.5, 0, 1), t = topAt(s), l = lowAt(s), q = clamp((y - (t + l) / 2) / Math.max(0.02, (t - l) / 2), -0.96, 0.96), h = halfAt(s) * Math.sqrt(1 - q * q);
    return x < -0.5 ? h * clamp(1 + (x + 0.5) * 2.2, 0.25, 1) : h;
  }
  /** the mesh of a wing of bones and feathers, or of skin @param {any} w @param {number} sd 1 its right one @param {number} open @param {Float64Array} v */
  function feathered(w, sd, open, v, rows = VS) {
    const at = w.at, sx = at[0] - 0.5, up = v[WV.UP], hand = up + v[WV.HAND], flex = v[WV.FLEX] * 1.15, tw = v[WV.TWIST], fan = v[WV.FAN], bend = v[WV.BEND], uw = w.wrist ?? 0.5, out = smooth(open), fl = w.fold ?? {}, pf = 1 + 0.12 * v[WV.PUFF];
    bone(A1, up + flex * 0.12, v[WV.SWEEP] + flex * 0.35, tw * 0.6, sd, 0); bone(A2, hand, v[WV.SWEEP], tw, sd, flex);
    const ray = RAYS[w.i], wx = sx + A1[0] * w.arm, wy = at[1] + A1[1] * w.arm, wz = at[2] * sd + A1[2] * w.arm, tipA = ray[(NU - 1) * 2];
    const fx = (fl.at?.[0] ?? 0.9) - 0.5, fy = fl.at?.[1] ?? 0.04, fL = fl.len ?? 1.1, fh = fl.high ?? 0.3, fd = fl.drop ?? -0.04;
    nI = NU; nJ = rows.length;
    for (let i = 0; i < nI; i++) {
      const u = i / (nI - 1), ph = ray[i * 2], len = ray[i * 2 + 1], h = smooth((u - uw + 0.16) / 0.32), inHand = u > uw ? (u - uw) / (1 - uw) : 0, inArm = u < uw ? u / uw : 1;
      // spread: the place it hangs from, and the way it points between the axes of the arm and of the hand
      const a = u > uw * 0.8 ? tipA - (tipA - ph) * (0.42 + 0.58 * fan) : ph, c = Math.cos(a), s = Math.sin(a);
      const rx = sx + (wx - sx) * inArm + A2[0] * w.hand * inHand * 0.92, ry = at[1] + (wy - at[1]) * inArm + A2[1] * w.hand * inHand * 0.92, rz = at[2] * sd + (wz - at[2] * sd) * inArm + A2[2] * w.hand * inHand * 0.92;
      let dx = (c * A1[3] + s * A1[0]) * (1 - h) + (c * A2[3] + s * A2[0]) * h, dy = (c * A1[4] + s * A1[1]) * (1 - h) + (c * A2[4] + s * A2[1]) * h, dz = (c * A1[5] + s * A1[2]) * (1 - h) + (c * A2[5] + s * A2[2]) * h; { const m = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1); dx *= m; dy *= m; dz *= m; }
      const nx = A1[6] + (A2[6] - A1[6]) * h, ny = A1[7] + (A2[7] - A1[7]) * h, nz = A1[8] + (A2[8] - A1[8]) * h;
      // folded: feathers side by side along the flank, the innermost on top, their front ends round the wrist
      const q0 = fy + fh * (0.6 - u), x0 = fx - 0.2 * (1 - u) ** 2 - 0.1 * u * u, fl_ = fL * (u < uw ? 0.5 + (0.26 * u) / uw : 0.76 + 0.24 * smooth((u - uw) / (1 - uw))), q1 = fy + fd + (q0 - fy) * 0.18;
      for (let j = 0; j < nJ; j++) {
        const t = rows[j], cam = (w.camber ?? 0.1) * 4 * t * (1 - t) * len * 0.5, b = bend * 0.34 * len * t * t * (0.25 + 0.75 * h);
        let x = rx + dx * len * t + nx * (cam + b), y = ry + dy * len * t + ny * (cam + b), z = rz + dz * len * t + nz * (cam + b);
        if (out < 1) {
          const ex = x0 - fl_ * t, ey = q0 + (q1 - q0) * t, ez = (flank(ex, ey) * pf + 0.03 + 0.03 * (1 - u)) * sd; x = ex + (x - ex) * out; y = ey + (y - ey) * out; z = ez + (z - ez) * out;
        }
        see(x, y, z); vertex(i, j, u, t);
      }
    }
    // the numbers its paint asks for: how long and how deep it is in px, how many feathers show
    const handPx = (w.hand + w.long * 0.8) * k;
    F.w = w; F.wrist = uw; F.out = w.reach * k; F.chord = w.deep * k; F.cover = w.cover ?? [0.52, 0.44, 0.34]; F.tips = (w.tips ?? 0.14) * (open > 0.4 ? 1 : 0.4);
    F.nArm = w.rays?.[0] ?? clamp(Math.round((w.arm * k) / 5), 1, 9); F.nHand = w.rays?.[1] ?? clamp(Math.round(handPx / 4.4), 2, w.primaries ?? 7);
    // fingers where there is room for them and for the gaps between them, as the wing is seen now
    const pitch = way(uw, 1, 0.92, 5) / F.nHand; F.slot = open > 0.5 && fan > 0.2 && pitch >= 3 ? w.slots ?? 0 : 0; F.gap = clamp(1.3 / pitch, 0.24, 0.44);
    F.kinds[0] = ID.cover; F.kinds[1] = ID.arm; F.kinds[2] = ID.hand; F.skin = (w.tips ?? 0.14) < 0;
    // as deep as it is seen now, from the front edge to the back; the coverts get a second and a third row where there is room
    onMesh(uw * 0.6, 0); const ax = P[0], ay = P[1]; onMesh(uw * 0.6, 1); F.deep = Math.max(1, Math.sqrt((P[0] - ax) ** 2 + (P[1] - ay) ** 2)); const c = F.deep * F.cover[0];
    F.rows = F.skin || F.chord < 9 ? 0 : clamp(Math.floor(c / 5), 1, 4); F.tiles = Math.max(2, Math.round((open < 0.5 ? way(0, 1, 0.3) : F.out * 0.85) / 5.5)); F.wide[0] = F.skin || open < 0.5 ? 0 : way(0, uw, 0.85) / F.nArm; F.wide[1] = F.skin || open < 0.5 ? 0 : pitch;
  }
  /** px of the way over the mesh from u0 to u1 at v, in n pieces */
  function way(/** @type {number} */ u0, /** @type {number} */ u1, /** @type {number} */ v, n = 3) { onMesh(u0, v); let x = P[0], y = P[1], l = 0; for (let i = 1; i <= n; i++) { onMesh(u0 + ((u1 - u0) * i) / n, v); l += Math.sqrt((P[0] - x) ** 2 + (P[1] - y) ** 2); x = P[0]; y = P[1]; } return l; }
  /** @param {any} w @param {number} sd @param {number} open @param {Float64Array} v @param {number} far @param {number} dim */
  function wing(w, sd, open, v, far, dim) {
    feathered(w, sd, open, v);
    const uw = F.wrist, S = sheet(plume, sd), skin = (w.tips ?? 0.14) < 0;
    for (let i = 0; i < nI - 1; i++) S.edge(i * nJ, (i + 1) * nJ, i);
    for (let j = 0; j < nJ - 1; j++) S.edge((nI - 1) * nJ + j, (nI - 1) * nJ + j + 1, nI - 2);
    // where one feather ends and the next begins: a line from under the coverts to the open end, none where they lie too close
    const run = (/** @type {number} */ n, /** @type {number} */ u0, /** @type {number} */ u1, /** @type {number} */ top) => {
      const every = Math.max(1, Math.ceil((skin ? 2.6 : 3.4) / Math.max(0.01, way(u0, u1, 0.8) / n))); if (every >= n) return;
      for (let i = every; i < n; i += every) { const u = u0 + ((u1 - u0) * i) / n, cov = u < uw ? F.cover[0] + ((F.cover[1] - F.cover[0]) * u) / uw : F.cover[1] + ((F.cover[2] - F.cover[1]) * (u - uw)) / (1 - uw); vein(S.id, u, skin ? 0.02 : cov + 0.06, u, top, 0, skin ? w.bones ?? 1 : -1); }
    };
    if (span >= 30) { run(F.nArm, 0, uw, 1); run(F.nHand, uw, 1, 1 - F.slot * 0.8); if (skin) vein(S.id, uw, 0, uw, 1, 0, w.bones ?? 1); }
    lay(S, (far ? FARW : NEARW) + w.i, dim, null, w.i ? -0.15 : 0);
    if (w.i === 0) { onMesh(1, 1); tell(J.tips[far]); }
  }
  /** the mesh of a stiff pane on its hinge @param {any} w @param {number} sd @param {number} open @param {Float64Array} v @param {number} more angle it is raised above the pose @param {Float64Array[]} rim its outline, fine or coarse */
  function hinged(w, sd, open, v, more = 0, rim = EDGE, across = 4) {
    const at = w.at, second = w.i > 0, r = w.rest ?? [0, 0, 0], up = (second ? v[WV.UP2] : v[WV.UP]) + more, sw = second ? v[WV.SWEEP2] : v[WV.SWEEP], tw = second ? v[WV.TWIST2] : v[WV.TWIST], q = smooth(open);
    bone(A1, r[0] * RAD + (up - r[0] * RAD) * q, r[1] * RAD + (sw + (w.sweep ?? 0) * RAD - r[1] * RAD) * q, r[2] * RAD + (tw - r[2] * RAD) * q, sd, 0);
    const sx = at[0] - 0.5, root = ((at[2] ?? 0) + (r[3] ?? 0) * (1 - q)) * sd, bend = v[WV.BEND] * (w.give ?? 0.12) * q * w.reach;
    const line = rim[w.i]; nI = across; nJ = line.length >> 1;
    for (let j = 0; j < nJ; j++) {
      const t = j / (nJ - 1), a = line[j * 2], b = line[j * 2 + 1];
      for (let i = 0; i < nI; i++) { const u = i / (nI - 1), g = 0.06 + 0.94 * u, n = bend * u * u + (w.camber ?? 0.03) * w.reach * Math.sin(PI * u); see(sx + (A1[0] * a - A1[3] * b) * g + A1[6] * n, at[1] + (A1[1] * a - A1[4] * b) * g + A1[7] * n, root + (A1[2] * a - A1[5] * b) * g + A1[8] * n); vertex(i, j, u, t); }
    }
    F.w = w; F.out = w.reach * k; F.chord = Math.max(1, RIM[w.i] * k); F.kinds[0] = second ? ID.hind : ID.fore;
  }
  /** @param {any} w @param {number} sd @param {number} open @param {Float64Array} v @param {number} far @param {number} dim */
  function plate(w, sd, open, v, far, dim) {
    hinged(w, sd, open, v);
    const kind = w.i > 0 ? 'hind' : 'fore', S = sheet(pane, sd), last = nI - 1, tip = Math.round(TIP[w.i] * (nJ - 1));
    for (let i = 0; i < last; i++) S.edge(i * nJ + tip, (i + 1) * nJ + tip, i);
    // a pane seen at a slant has less room for its lines
    const glass = marks[kind].some((/** @type {any} */ m) => m.clear), flat = Math.abs(A1[6] * T[2] + A1[7] * T[5] + A1[8] * T[8]), n = flat > 0.4 ? w.veins ?? 0 : 0, part = w.line ? partOf(kind, w.line) : 0;
    if (n && F.out >= 9) {
      const wide = F.chord * Math.sqrt(flat), e = Math.max(1, Math.ceil((2.9 * n) / wide)), from = Math.max(0.1, (2.7 * n) / (e * wide));
      for (let i = e; i < n; i += e) if (from < 0.8) vein(S.id, from, i / n, 1, i / n, part, w.lineStep ?? -1, 2, glass);
      // a vein across, which closes the cell in the middle
      if (w.cell && F.out >= 20 && flat > 0.55 && from < w.cell) for (let i = 0; i < 4; i++) vein(S.id, w.cell, 0.12 + i * 0.19, w.cell, 0.12 + (i + 1) * 0.19, part, w.lineStep ?? -1, 1, glass);
    }
    for (const l of w.lines ?? []) if (F.out >= (l[4] ?? 0)) vein(S.id, l[0], l[1], l[2], l[3], part, w.lineStep ?? -1, 3, glass);
    lay(S, (far ? FARW : NEARW) + w.i, dim, w.rim && F.out >= 9 ? { id: partOf(kind, w.rim.ramp ?? baseOf(kind)), step: w.rim.step ?? 0, wide: F.out >= 26 && flat > 0.5 ? w.rim.wide ?? 1 : 1, from: w.rim.from ?? 0.7 } : null, w.i > 0 ? -0.2 : 0);
    if (w.i === 0) { onMesh(1, TIP[w.i]); tell(J.tips[far]); }
  }
  /** a wing too quick to see: the room it sweeps, thicker where it turns back. v[BLUR] 1 or 2: which end of the stroke it is seen at @param {any} w @param {number} sd @param {Float64Array} v */
  const ENDS = [0, 1], all = () => 1, LINE = new Float64Array(7 * 9);
  function haze(w, sd, v) {
    const { SM, SZ, PK, PZ, HZ } = W, w_ = SIZE, n = clamp(Math.round((F.out = w.reach * k) / 3), 3, 7), amp = v[WV.HAND], first = v[WV.BLUR] < 1.5 ? 1 : -1;
    HZ.fill(0); let xa = w_, ya = w_, xb = -1, yb = -1; const keep = v[WV.UP];
    const sum = (/** @type {any} */ S, /** @type {number} */ more) => {
      const B = S.B; for (let y = B[1]; y <= B[3]; y++) for (let x = B[0]; x <= B[2]; x++) { const c = y * w_ + x; if (SM[c] === S.id) { HZ[c] += more; if (PK[c] === 0 || SZ[c] > PZ[c]) PZ[c] = SZ[c]; } }
      if (B[0] < xa) xa = B[0]; if (B[1] < ya) ya = B[1]; if (B[2] > xb) xb = B[2]; if (B[3] > yb) yb = B[3];
    };
    for (let i = 0; i < n; i++) {
      const a = amp * Math.cos((PI * i) / (n - 1));
      if (w.pane) hinged(w, sd, 1, v, a, SOFT, 2); else { v[WV.UP] = keep + a; v[WV.HAND] = 0; feathered(w, sd, 1, v, ENDS); v[WV.UP] = keep; v[WV.HAND] = amp; }
      const S = sheet(all, sd); if (w.pane) for (let e = 0, tip = Math.round(TIP[w.i] * (nJ - 1)); e < nI - 1; e++) S.edge(e * nJ + tip, (e + 1) * nJ + tip, e); else for (let e = 0; e < nI - 1; e++) S.edge(e * nJ, (e + 1) * nJ, e);
      sum(S, i === (first > 0 ? 0 : n - 1) ? 2 : 1);
      for (let e = 0; e < 3; e++) { const at = (Math.round((e * (nI - 1)) / 2) * nJ + (w.pane ? Math.round(TIP[w.i] * (nJ - 1)) : e === 2 ? nJ - 1 : 0)) * 5; for (let g = 0; g < 3; g++) LINE[(i * 3 + e) * 3 + g] = MESH[at + g]; }
    }
    // and all of the way its bone sweeps, or a wing seen from the front would fall apart into blades
    nI = n; nJ = 3; for (let i = 0; i < n; i++) for (let e = 0; e < 3; e++) { for (let g = 0; g < 3; g++) P[g] = LINE[(i * 3 + e) * 3 + g]; vertex(i, e, 0, 0); }
    sum(sheet(all, sd), 1);
    const id = partOf(w.i ? 'hind' : 'fore', w.haze ?? baseOf(w.pane ? (w.i ? 'hind' : 'fore') : 'cover'));
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) { const c = y * w_ + x, h = HZ[c]; if (h) PK[c] = id | (Math.min(3, Math.max(PK[c] >> 8, h > 3 ? 3 : h > 1 ? 2 : 1)) << 8); }
    W.panes = true; if (w.i === 0) tell(J.tips[sd * T[8] >= 0 ? 0 : 1]);
  }
  // the outline of each pane by the way round it: [share of the way, out, ahead], how far that is, and where it is farthest from the hinge
  const RIM = WINGS.map(() => 0), TIP = WINGS.map(() => 0.4);
  const OUT = WINGS.map((/** @type {any} */ w, /** @type {number} */ i) => {
    if (!w.pane) return []; const p = w.pane; let d = 0, best = 0; const at = p.map((/** @type {number[]} */ q, /** @type {number} */ j) => (d += j ? Math.hypot(q[0] - p[j - 1][0], q[1] - p[j - 1][1]) : 0));
    RIM[i] = d; p.forEach((/** @type {number[]} */ q, /** @type {number} */ j) => { const r = Math.hypot(q[0], q[1]); if (r > best) { best = r; TIP[i] = at[j] / d; } });
    return p.map((/** @type {number[]} */ q, /** @type {number} */ j) => [at[j] / d, q[0], q[1]]);
  });
  const outline = (/** @type {number} */ px, /** @type {number} */ least, /** @type {number} */ most) => WINGS.map((/** @type {any} */ w, /** @type {number} */ i) => { const n = w.pane ? clamp(Math.round((w.reach * k) / px), least, most) : 0, a = new Float64Array(n * 2); for (let j = 0; j < n; j++) { a[j * 2] = curve(OUT[i], j / (n - 1), 1); a[j * 2 + 1] = curve(OUT[i], j / (n - 1), 2); } return a; }), EDGE = outline(2, 9, 25), SOFT = outline(4, 8, 13);
  // (what a wing is painted in belongs to the table of colours from the start)
  for (const w of WINGS) { const n = w.i ? 'hind' : 'fore'; if (w.line) partOf(n, w.line); if (w.rim?.ramp) partOf(n, w.rim.ramp); if (w.haze) partOf(n, w.haze); }

  /** the tail: a fan of feathers from the rump */
  function fan(/** @type {Float64Array} */ v) {
    const open = v[WV.SPREAD], a = v[WV.TAIL], ca = Math.cos(a), sa = Math.sin(a), wide = (tl.fan[0] + (tl.fan[1] - tl.fan[0]) * open) * RAD, tent = (tl.tent ?? 0) * RAD, x0 = -0.5 + (tl.at?.[0] ?? 0.04), y0 = tl.at?.[1] ?? (topAt(0) + lowAt(0)) / 2, root = tl.half ?? halfAt(0.05);
    nI = 7; nJ = 3;
    for (let i = 0; i < nI; i++) {
      const u = i / (nI - 1), e = u * 2 - 1, g = e * wide, len = tl.len * curve(tl.shape, Math.abs(e), 1), c = Math.cos(g), s = Math.sin(g), td = Math.cos(tent), th = -Math.sin(tent) * Math.abs(s);
      for (let j = 0; j < nJ; j++) { const t = j / (nJ - 1), l = len * t, droop = (tl.droop ?? 0) * t * t * tl.len, by = l * th - droop, z = e * root * (0.75 + 0.25 * t) + l * s * td; see(x0 - l * c * ca + by * sa, y0 + l * c * sa + by * ca, z); vertex(i, j, u, t); }
    }
    F.w = tl; F.wrist = 2; F.nArm = 1; F.out = Math.max(2, (root * 2 + tl.len * Math.sin(wide) * 2) * k); F.chord = tl.len * k; F.tips = 0; F.slot = 0;
    const n = clamp(Math.round(F.out / 3.6), 1, tl.feathers ?? 6), S = sheet((u, t, face) => { const g = u * n, f = 2 * (g - Math.floor(g)) - 1; if (n > 1 && t > 1 - (tl.tips ?? 0.08) * f * f) return 0; O2[0] = ID.tail; O2[1] = face < 0 ? -1 : 0; return marked(marks.tail, u, t, face, F.out, F.chord); }, 1);
    for (let j = 0; j < nJ - 1; j++) S.edge(3 * nJ + j, 3 * nJ + j + 1, 3);
    if (size >= 40 && n > 2) for (let i = 1; i < n; i++) vein(S.id, i / n, 0.3, i / n, 1, 0, -1, 1);
    lay(S, TAIL, 0, null);
    onMesh(0.5, 1); tell(J.tail);
  }

  // ===================================================================================================
  // trunk, neck, head, legs
  // ===================================================================================================

  const NT = clamp(Math.round(k / 3), 4, 8), NN = clamp(Math.round((nk.len * k) / 3), 2, 7);
  /** a line of whole px, w wide, into the picture @param {number} x0 @param {number} y0 @param {number} z0 @param {number} x1 @param {number} y1 @param {number} z1 */
  function bar(x0, y0, z0, x1, y1, z1, /** @type {number} */ w, /** @type {number} */ id, /** @type {number} */ gr, /** @type {number} */ dim, step = 0) {
    const ax = even(x0), ay = even(y0), dx = even(x1) - ax, dy = even(y1) - ay, n = Math.max(Math.abs(dx), Math.abs(dy)), tall = Math.abs(dy) >= Math.abs(dx);
    for (let q = 0; q <= n; q++) {
      const t = n ? q / n : 0, x = ox + ax + even(dx * t), y = oy + ay + even(dy * t), z = z0 + (z1 - z0) * t + 0.4;
      for (let e = 0; e < w; e++) { const xx = tall ? x + e - (w >> 1) : x, yy = tall ? y : y + e - (w >> 1), c = yy * SIZE + xx; if (W.M.put(xx, yy, z, tall ? (e + 0.5 - w / 2) * 0.8 : 0, tall ? 0 : (e + 0.5 - w / 2) * 0.8, 0.8, id, gr, dim)) W.MS[c] = step; }
    }
  }
  /** px of the masses drawn so far: what their marks say. `first`: the masses since the last call */
  function paintMass(/** @type {Float64Array} */ hc) {
    const { M, G, MS } = W, w = SIZE, B = M.box, ID_ = M.id, GR = M.group, ZB = M.Z;
    for (let y = B[1]; y <= B[3]; y++) for (let x = B[0]; x <= B[2]; x++) {
      const c = y * w + x, id = ID_[c]; if (id === 0) continue; MS[c] = 0;
      const kind = KIND[OF[id]], list = marks[kind]; if (GR[c] !== BODY || list.length === 0) continue;
      const X = x - ox, Y = y - oy, D = ZB[c]; let a = 0, b = 0;
      if (kind === 'head') {
        const p = X - hc[0], q = Y - hc[1], r = D - hc[2], f = (p * HF[0] + q * HF[1] + r * HF[2]) / hd.r[0], g = (p * HF[3] + q * HF[4] + r * HF[5]) / hd.r[1], h = (p * HF[6] + q * HF[7] + r * HF[8]) / hd.r[2];
        a = Math.acos(clamp(f / (Math.sqrt(f * f + g * g + h * h) || 1), -1, 1)) / PI; b = Math.atan2(Math.abs(h), g) / PI;
      } else {
        const bx = (X * T[0] + Y * T[1] + D * T[2]) / k, by = (X * T[3] + Y * T[4] + D * T[5]) / k, bz = (X * T[6] + Y * T[7] + D * T[8]) / k;
        a = bx + 0.5; const s = clamp(a, 0, 1), t = topAt(s), l = lowAt(s); b = Math.atan2(Math.abs(bz) / Math.max(0.02, halfAt(s)), (by - (t + l) / 2) / Math.max(0.02, (t - l) / 2)) / PI;
        if (kind === 'neck') a = clamp(Math.hypot(X - nb[0], Y - nb[1], D - nb[2]) / (nk.len * k || 1), 0, 1);
      }
      O2[0] = id; O2[1] = 0; marked(list, a, b, 0, k, k * 0.5);
      if (O2[0] !== id) { ID_[c] = O2[0]; G.part[c] = O2[0]; } MS[c] = O2[1];
    }
  }
  const nb = new Float64Array(3), HC = new Float64Array(3), HIP = new Float64Array(3);

  function masses(/** @type {Float64Array} */ v) {
    const M = W.M, pf = 1 + 0.14 * v[WV.PUFF], melt = Math.max(0.8, k * 0.09), first = M.nodes;
    for (let i = 0; i < NT; i++) { const s = i / (NT - 1), t = topAt(s), l = lowAt(s); see((s - 0.5) * L, (t + l) / 2, 0); const n = node(halfAt(s) * pf, ((t - l) / 2) * pf); M.axes(n, T[6], T[7], T[8], T[3], T[4], T[5]); }
    M.flow(first, first + NT - 1);
    const along = Math.abs(T[2]);
    if (along < 0.9) for (let i = 0; i < NT - 1; i++) M.tube(first + i, first + i + 1, ID.trunk, BODY, melt);
    for (let i = 0; i < NT; i++) if (along > 0.5 || i === 0 || i === NT - 1) { const s = i / (NT - 1), r = Math.min(halfAt(s), (topAt(s) - lowAt(s)) / 2) * k; M.oval(first + i, Math.max(0.74, i && i < NT - 1 ? Math.max(r * 0.6, (k / (NT - 1)) * 0.9) : r * 0.9), ID.trunk, BODY, melt); }
    // the neck runs in the plane of the body, by three angles
    const th = v[WV.PITCH], st = nk.len / NN; let x = nk.at[0] - 0.5, y = nk.at[1]; const n0 = M.nodes, a0 = v[WV.NECK], a1 = v[WV.NECK + 1], a2 = v[WV.NECK + 2];
    see(x, y, 0); nb[0] = P[0]; nb[1] = P[1]; nb[2] = P[2];
    for (let i = 0; i <= NN; i++) {
      const t = i / NN, a = (t < 0.5 ? a0 + (a1 - a0) * smooth(t * 2) : a1 + (a2 - a1) * smooth(t * 2 - 1)) - th, r = curve(nk.r, t, 1);
      if (i) { x += Math.cos(a) * st; y += Math.sin(a) * st; }
      see(x, y, 0); const n = node(r * (nk.half ?? 0.9) * (1 + (pf - 1) * (1 - t)), r * (1 + (pf - 1) * (1 - t))), c = Math.cos(a), s = Math.sin(a); M.axes(n, T[6], T[7], T[8], -s * T[0] + c * T[3], -s * T[1] + c * T[4], -s * T[2] + c * T[5]);
    }
    M.flow(n0, n0 + NN); for (let i = 0; i < NN; i++) M.tube(n0 + i, n0 + i + 1, ID.neck, BODY, melt);
    if (along > 0.5 && nk.len > 0.1) for (let i = 0; i <= NN; i++) M.oval(n0 + i, Math.max(0.74, Math.max(st, curve(nk.r, i / NN, 1) * 0.7) * k), ID.neck, BODY, melt);
    // the head: its own axes, held level by the pose whatever the trunk does
    frame(HF, use[WV.YAW] + v[WV.LOOK], v[WV.HEAD], v[WV.TILT] + v[WV.BANK] * 0.35);
    const rl = hd.r[0] * hk, rh = hd.r[1] * hk, rw = hd.r[2] * hk, off = (hd.off ?? 0.3) * rl, lift = (hd.lift ?? 0.2) * rh;
    for (let e = 0; e < 3; e++) HC[e] = P[e] + (HF[e] * off + HF[3 + e] * lift) * k;
    P.set(HC); tell(J.head); { const n = node(rw, rh); M.axes(n, HF[6], HF[7], HF[8], HF[3], HF[4], HF[5]); M.oval(n, Math.max(0.9, rl * k), ID.head, BODY, melt * 0.8); }
    beak(v, rl, rh);
    for (const nm of NAMED) part(nm, v, rl, rh, rw);
    // the thighs are part of the body until the shank comes out of it
    for (let q = 0; q < 2 && main?.thigh; q++) { const sd = q ? -1 : 1, t = main.thigh; see(main.at[0] - 0.5, main.at[1], main.at[2] * sd); const a = node(t[0], t[0]); hipTo(v, 0, sd); P[0] += (KNEE[0] - P[0]) * 0.55; P[1] += (KNEE[1] - P[1]) * 0.55; P[2] += (KNEE[2] - P[2]) * 0.55; const b = node(t[1], t[1]); M.flow(a, b); M.tube(a, b, ID.thigh, BODY, melt); M.oval(b, Math.max(0.74, t[1] * k), ID.thigh, BODY, melt); }
  }
  /** a place of the head (ahead, up, to its right; shares of the trunk) → P */
  function onHead(/** @type {number} */ f, /** @type {number} */ g, /** @type {number} */ h) { for (let e = 0; e < 3; e++) P[e] = HC[e] + (HF[e] * f + HF[3 + e] * g + HF[6 + e] * h) * k * hk; }
  function beak(/** @type {Float64Array} */ v, /** @type {number} */ rl, /** @type {number} */ rh) {
    onHead(rl / hk, 0, 0); tell(J.beak);
    if (!bk) return;
    const M = W.M, len = (bk.len * (1 + 0.25 * small)) / hk, r0 = bk.r[0] / hk, r1 = bk.r[1] / hk, f0 = (rl / hk) * (bk.at?.[0] ?? 0.82), g0 = (rh / hk) * (bk.at?.[1] ?? -0.12), drop = (bk.drop ?? 0) / hk, half_ = bk.half ?? 0.8, gape = v[WV.GAPE];
    const seg = (/** @type {number} */ fa, /** @type {number} */ ga, /** @type {number} */ ra, /** @type {number} */ fb, /** @type {number} */ gb, /** @type {number} */ rb) => {
      if (Math.max(ra, rb) * hk * k < 0.8) { onHead(fa, ga, 0); const x = P[0], y = P[1], z = P[2]; onHead(fb, gb, 0); bar(x, y, z, P[0], P[1], P[2], 1, ID.beak, BEAK, 0); return; }
      onHead(fa, ga, 0); const a = W.M.node(P[0], P[1] + oy + 0.5, P[2], Math.max(0.55, ra * half_ * hk * k), Math.max(0.55, ra * hk * k)); onHead(fb, gb, 0); const b = W.M.node(P[0], P[1] + oy + 0.5, P[2], Math.max(0.5, rb * half_ * hk * k), Math.max(0.5, rb * hk * k));
      for (const n of [a, b]) M.axes(n, HF[6], HF[7], HF[8], HF[3], HF[4], HF[5]);
      M.tube(a, b, ID.beak, BEAK, 0.5); M.oval(b, Math.max(0.5, rb * hk * k), ID.beak, BEAK, 0.5);
    };
    const open = gape * 0.5, hook = bk.hook ?? 0, fm = f0 + len * (hook ? 0.62 : 1), gm = g0 - drop * 0.4;
    if (hook) { seg(f0, g0, r0, fm, gm, r0 + (r1 - r0) * 0.5); seg(fm, gm, r0 + (r1 - r0) * 0.5, f0 + len, gm - hook / hk - drop, r1); } else seg(f0, g0 + r0 * 0.2, r0, f0 + len, g0 - drop, r1);
    if (gape > 0.1 || (bk.lower && k * r0 * hk > 1.6)) seg(f0, g0 - r0 * 0.75, r0 * 0.6, f0 + len * 0.72 * Math.cos(open), g0 - r0 * 0.75 - len * 0.72 * Math.sin(open) - drop * 0.3, r1);
    onHead(f0 + len, g0 - drop - hook / hk, 0); tell(J.beak);
  }
  const NAMED = Object.keys(row.parts ?? {});
  /** what the row adds: a comb, a crest, a feeler, an ear, a sting: a tube along a path, or a line where that is under one px */
  function part(/** @type {string} */ nm, /** @type {Float64Array} */ v, /** @type {number} */ rl, /** @type {number} */ rh, /** @type {number} */ rw) {
    void rl; void rh; void rw;
    const q = row.parts[nm], M = W.M, path = q.path ?? [q.at, q.to ?? q.at], r = [q.r].flat(), least = q.least ?? 0; if (k < least) return;
    for (let sd = 1; sd >= (q.pair ? -1 : 1); sd -= 2) {
      let had = -1, px = 0, py = 0, pz = 0;
      for (let i = 0; i < path.length; i++) {
        const p = path[i], z = (p[2] ?? 0) * sd; if ((q.on ?? 'head') === 'head') onHead(p[0], p[1], z); else see(p[0] - 0.5, p[1], z);
        const rr = r[0] + ((r[1] ?? r[0]) - r[0]) * (path.length > 1 ? i / (path.length - 1) : 0), rp = rr * k * (q.on === undefined || q.on === 'head' ? hk : 1), head = (q.on ?? 'head') === 'head';
        if (rp < 0.8 && !q.blob) { if (i) bar(px, py, pz, P[0], P[1], P[2], 1, ID[nm], q.soft ? BODY : BEAK + 1, 0, q.step ?? 0); }
        else {
          const x = P[0], y = P[1], z2 = P[2], n = M.node(x, y + oy + 0.5, z2, Math.max(0.6, rp * (q.half ?? 1)), Math.max(0.6, rp)); if (head) M.axes(n, HF[6], HF[7], HF[8], HF[3], HF[4], HF[5]); else M.axes(n, T[6], T[7], T[8], T[3], T[4], T[5]);
          if (had >= 0) M.tube(had, n, ID[nm], q.soft ? BODY : BEAK + 1, q.soft ? k * 0.08 : 0.5);
          if (i === path.length - 1 || i === 0) M.oval(n, Math.max(0.6, rp * (q.flat ?? 1)), ID[nm], q.soft ? BODY : BEAK + 1, q.soft ? k * 0.08 : 0.5);
          had = n; P[0] = x; P[1] = y; P[2] = z2;
        }
        px = P[0]; py = P[1]; pz = P[2];
      }
      // a feather or a comb along a feeler: short strokes to both sides
      if (q.comb && k * hk * q.comb >= 1.2) for (let i = 1; i < path.length; i++) for (let e = 0, room = Math.max(1, Math.round((Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1], (path[i][2] ?? 0) - (path[i - 1][2] ?? 0)) * k * hk) / 2.4)); e < room; e++) {
        const a = path[i - 1], b = path[i], t = (e + 0.5) / room, f = a[0] + (b[0] - a[0]) * t, g = a[1] + (b[1] - a[1]) * t, h = ((a[2] ?? 0) + ((b[2] ?? 0) - (a[2] ?? 0)) * t) * sd, dx = b[0] - a[0], dz = ((b[2] ?? 0) - (a[2] ?? 0)) * sd, l = Math.hypot(dx, dz) || 1, c = q.comb * (1 - 0.4 * Math.abs(((i - 1 + t) / (path.length - 1)) * 2 - 1));
        for (const s of [1, -1]) { onHead(f, g, h); const x = P[0], y = P[1], z = P[2]; onHead(f + (dx / l) * c * 0.5 - (dz / l) * c * s, g, h + (dz / l) * c * 0.5 + (dx / l) * c * s); bar(x, y, z, P[0], P[1], P[2], 1, ID[nm], BEAK + 1, 0, q.step ?? 0); }
      }
    }
  }

  const KNEE = new Float64Array(3), FOOT = new Float64Array(3);
  /** the joint and the foot of a leg, px from the middle: KNEE, FOOT @param {Float64Array} v @param {number} n which pair @param {number} sd */
  function hipTo(v, n, sd) {
    const l = legs[n], keepX = P[0], keepY = P[1], keepZ = P[2], f = n * 2 + (sd > 0 ? 0 : 1), air = v[WV.AIR];
    see(l.at[0] - 0.5, l.at[1], l.at[2] * sd); HIP.set(P);
    // on the ground: where the pose puts the foot, under the hip or beside it
    const c = Math.cos(use[WV.YAW]), s = Math.sin(use[WV.YAW]), u = (l.foot?.[0] ?? 0) + (n === 0 ? v[WV.FEET + (sd > 0 ? 0 : 2)] * main.all : 0), w = (l.foot?.[1] ?? l.at[2]) * sd, h = n === 0 ? v[WV.FEET + (sd > 0 ? 1 : 3)] * main.all : 0;
    const gx = (u * c - w * s) * k - cx, gy = -h * k * CE + (u * s + w * c) * k * SE - cy, gz = h * k * SE + (u * s + w * c) * k * CE - cz;
    // in the air: along a direction of the body
    const a = v[WV.REACH] + (l.air ?? 0) * RAD, d = l.all * v[WV.TUCK]; see(l.at[0] - 0.5 + Math.cos(a) * d, l.at[1] - Math.sin(a) * d, l.at[2] * sd * (l.splay ?? 1));
    FOOT[0] = gx + (P[0] - gx) * air; FOOT[1] = gy + (P[1] - gy) * air; FOOT[2] = gz + (P[2] - gz) * air;
    // the joint between: behind a bird's shank, up and out on an insect
    const dx = FOOT[0] - HIP[0], dy = FOOT[1] - HIP[1], dz = FOOT[2] - HIP[2], D = Math.min(Math.sqrt(dx * dx + dy * dy + dz * dz), l.all * k * 0.999) || 1, l1 = l.len[0] * k, l2 = l.len[1] * k, al = (l1 * l1 + D * D - l2 * l2) / (2 * D), hi = Math.sqrt(Math.max(0, l1 * l1 - al * al));
    const pole = l.pole ?? [-1, 0, 0]; let qx = T[0] * pole[0] + T[3] * pole[1] + T[6] * pole[2] * sd, qy = T[1] * pole[0] + T[4] * pole[1] + T[7] * pole[2] * sd, qz = T[2] * pole[0] + T[5] * pole[1] + T[8] * pole[2] * sd; const ux = dx / D, uy = dy / D, uz = dz / D, pd = qx * ux + qy * uy + qz * uz; qx -= pd * ux; qy -= pd * uy; qz -= pd * uz; const m = Math.sqrt(qx * qx + qy * qy + qz * qz) || 1;
    KNEE[0] = HIP[0] + ux * al + (qx / m) * hi; KNEE[1] = HIP[1] + uy * al + (qy / m) * hi; KNEE[2] = HIP[2] + uz * al + (qz / m) * hi;
    P[0] = keepX; P[1] = keepY; P[2] = keepZ; void f;
  }
  let cz = 0;
  function limbs(/** @type {Float64Array} */ v) {
    for (let n = 0; n < legs.length; n++) for (let sd = 1; sd > -2; sd -= 2) {
      const l = legs[n]; if (l.least && k < l.least) continue;
      hipTo(v, n, sd); const far = T[8] * sd < 0 ? 1 : 0, wide = Math.max(1, Math.round((l.r ?? 0.02) * 2 * k)), dim = far && !lit ? 1 : 0;
      if (n === 0) { P.set(FOOT); tell(J.feet[far]); }
      const lies = v[WV.AIR] < 0.5 && v[WV.HIGH] >= 0 && v[WV.HIGH] < 0.3;
      if (lies) continue;
      bar(HIP[0], HIP[1], HIP[2], KNEE[0], KNEE[1], KNEE[2], wide, ID.leg, LEG, dim); bar(KNEE[0], KNEE[1], KNEE[2], FOOT[0], FOOT[1], FOOT[2], wide, ID.leg, LEG, dim);
      if (!l.toes) continue;
      // toes: three ahead, one behind; in the air they hang closed, stretched to land they open
      const air = v[WV.AIR], c = Math.cos(use[WV.YAW]), s = Math.sin(use[WV.YAW]), grip = air * clamp(1.3 - v[WV.REACH] / 1.6, 0, 1), many = l.toes[0] * k >= 3 && Math.abs(SE) > 0.3 ? 3 : l.toes[0] * k >= 4.2 ? 2 : 1;
      for (let t = 0; t < many + 1; t++) {
        const back = t === many, len = (back ? -l.toes[1] : l.toes[0]) * k, a = back || many === 1 ? 0 : (t / (many - 1) - 0.5) * 1.3, ca = Math.cos(a), sa = Math.sin(a), px = (c * ca - s * sa) * len, pz = (s * ca + c * sa) * len;
        let tx = px, ty = pz * SE, tz = pz * CE;
        if (air) { const dx = FOOT[0] - KNEE[0], dy = FOOT[1] - KNEE[1], dz = FOOT[2] - KNEE[2], m = len / (Math.hypot(dx, dy, dz) || 1), w = air * (1 - grip * 0.6); tx += (dx * m * 0.8 - tx) * w; ty += (dy * m * 0.8 - ty) * w; tz += (dz * m * 0.8 - tz) * w; }
        if (Math.abs(len) < 0.7) continue;
        bar(FOOT[0], FOOT[1], FOOT[2] + 0.2, FOOT[0] + tx, FOOT[1] + ty, FOOT[2] + tz + 0.2, 1, ID.foot, LEG, dim);
      }
    }
  }

  // ===================================================================================================
  // px → runs
  // ===================================================================================================

  const K = new Float64Array(4 * 256), soft = new Uint8Array(256);
  for (let i = 0; i < 256; i++) { K[i * 4] = 0.78; K[i * 4 + 1] = 0.95; K[i * 4 + 2] = 0.2; K[i * 4 + 3] = -0.2; }
  const TONE = { K, jump: Math.max(1.1, k * 0.09), reach: lit ? 0 : clamp(Math.round(k * 0.4), 0, 8), isle: Math.round(clamp(k * 0.3, 3, 18)), form: !lit, side: 1, soft, calm: TAIL };
  const nq = (/** @type {number} */ v) => Math.max(1, Math.min(255, Math.round((Math.round(v * 3) / 3) * 0.94 * 127) + 128)), FLAT = 128 | (128 << 8);

  function raster(/** @type {Float64Array} */ v) {
    const yaw = use[WV.YAW]; W = gridOf(SIZE);
    const { G, M } = W; ox = G.ox; oy = G.oy; W.panes = false;
    { const b = G.bb; for (let y = b[1]; y <= b[3]; y++) { const a = y * SIZE + b[0], e = y * SIZE + b[2] + 1; G.part.fill(0, a, e); } b[0] = SIZE; b[1] = SIZE; b[2] = -1; b[3] = -1; W.PK.fill(0); }
    frame(T, yaw, v[WV.PITCH], v[WV.BANK]);
    // the middle of the trunk over the feet, in whole px: what stands on them does not shiver when it breathes
    const th = v[WV.PITCH], hip = main ? Math.sin(th) * (main.at[0] - 0.5) + Math.cos(th) * main.at[1] : 0; let low = 0; for (let i = 0; i <= 6; i++) { const s = i / 6; low = Math.max(low, -(Math.sin(th) * (s - 0.5) + Math.cos(th) * lowAt(s))); }
    const lie = low, up = stands ? onFoot - hip : low, hC = (v[WV.HIGH] < 0 ? v[WV.HIGH] * (Math.abs(hip) + onFoot) : lie + (up - lie) * Math.min(1.2, v[WV.HIGH])) * k, sh = v[WV.SHIFT] * k, wx = sh * Math.cos(yaw), wz = sh * Math.sin(yaw);
    cx = even(wx); cy = even(-hC * CE + wz * SE); cz = hC * SE + wz * CE;
    M.begin(G, LV);
    if (o.only !== 'wings') { masses(v); paintMass(HC); }
    P[0] = P[1] = P[2] = 0; tell(J.middle); see(WINGS[0].at[0] - 0.5, WINGS[0].at[1], 0); tell(J.shoulder); see(0, topAt(0.5), 0); tell(J.back); see(0, lowAt(0.5), 0); tell(J.belly);
    if (tl && o.only !== 'wings') fan(v);
    // the wing on the far side first: the nearer one hides it, whatever the beat
    const near = T[8] >= 0 ? 1 : -1;
    for (const sd of [-near, near]) for (let i = WINGS.length - 1; i >= 0; i--) { const w = WINGS[i], one = v[WV.ONE], open = clamp(v[WV.OPEN] + (one * sd > 0 ? Math.abs(one) : 0), 0, 1); if (v[WV.BLUR] > 0.5) haze(w, sd, v); else (w.pane ? plate : wing)(w, sd, open, v, sd === near ? 0 : 1, sd !== near && T[8] * near > 0.35 && !lit ? 1 : 0); }
    if (o.only !== 'wings') limbs(v);
    if (size >= 14) M.tone(TONE);
    return stamp(v);
  }

  /** what the eye is: whole px on the head, wherever that has got to @param {Float64Array} v */
  function eyes(v) {
    const { G, M, KEY, NRM } = W, e = hd.eye; if (!e || o.only === 'wings') return;
    const r = (row.eyeSize ?? 1) * hd.r[1] * hk * k * 0.26, D = Math.max(1, Math.round(r * 2)), shut = v[WV.EYE] > 0.5;
    for (let q = 0; q < 2; q++) {
      const sd = q ? -1 : 1; onHead(e[0], e[1], e[2] * sd);
      // it shows while its side of the head looks this way and nothing stands before it
      const nx = e[0] / hd.r[0] ** 2, ny = e[1] / hd.r[1] ** 2, nz = (e[2] * sd) / hd.r[2] ** 2, look = (HF[2] * nx + HF[5] * ny + HF[8] * nz) / Math.hypot(nx, ny, nz); if (look < 0.22) continue;
      if (sd * HF[8] >= 0) { tell(J.eye); }
      const w = look < 0.6 && D > 1 ? D - 1 : D, x0 = Math.round(ox + P[0] - (w - 1) / 2), y0 = Math.round(oy + P[1] - (D - 1) / 2);
      for (let y = 0; y < D; y++) for (let x = 0; x < w; x++) {
        const c = (y0 + y) * SIZE + x0 + x, kind = KIND[OF[M.id[c]]]; if (G.part[c] === 0 || (kind !== 'head' && kind !== 'neck') || M.Z[c] > P[2] + hd.r[2] * k * 0.8) continue;
        if (D > 2 && (x === 0 || x === w - 1) && (y === 0 || y === D - 1)) continue;
        if (shut) { if (y !== (D >> 1)) continue; KEY[c] = START[M.id[c]]; continue; }
        const inner = pupilKey && D > 1 && x >= (w > 2 ? 1 : HF[0] > 0 ? w - 1 : 0) && x <= (w > 2 ? w - 2 : HF[0] > 0 ? w - 1 : 0) && y >= (D > 2 ? 1 : 0) && y <= (D > 2 ? D - 2 : D - 1);
        KEY[c] = inner ? pupilKey : eyeKey; NRM[c] = FLAT;
        if (w > 2 && glintKey && x === (w > 3 ? 1 : 0) + (LV[0] > 0 ? w - 3 : 0) && y === 1) KEY[c] = glintKey;
      }
    }
  }

  function stamp(/** @type {Float64Array} */ v) {
    const { G, M, MS, KEY, PK, PZ } = W, w = SIZE, bb = G.bb, part = G.part, cells = M.steps.cells; const NRM = W.NRM;
    const ring = o.outline !== undefined && o.outline !== null ? 1 : 0, x0 = bb[0], y0 = bb[1], x1 = bb[2], y1 = bb[3];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const c = y * w + x, id = part[c]; if (id === 0) continue;
      const st = BASE[id] + MS[c] + cells[c]; KEY[c] = START[id] + clamp(st, 0, COUNT[id] - 1);
      if (!lit) { NRM[c] = FLAT; continue; }
      const m = 1 / (Math.sqrt(M.nx[c] ** 2 + M.ny[c] ** 2 + M.nz[c] ** 2) || 1); NRM[c] = nq(M.nx[c] * m) | (nq(M.ny[c] * m) << 8);
    }
    eyes(v);
    if (ring) {
      const add = []; for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) { const c = y * w + x; if (part[c] === 0 && (part[c - 1] || part[c + 1] || part[c - w] || part[c + w])) add.push(c); }
      for (const c of add) { part[c] = 255; KEY[c] = 0; NRM[c] = FLAT; } if (x1 >= x0) { bb[0]--; bb[1]--; bb[2]++; bb[3]++; }
    }
    // runs of one colour and one normal; rows that go on under each other are one piece
    /** @type {number[][]} */ const lists = [[], [], []]; /** @type {number[]} */ const see_ = [];
    const GR = M.group, xa = bb[0], xb = bb[2]; let nO = 0, nN_ = 0, A = OPEN_A, B = OPEN_B;
    for (let y = bb[1]; y <= bb[3]; y++) {
      nN_ = 0;
      for (let x = xa; x <= xb;) {
        const c = y * w + x; if (part[c] === 0) { x++; continue; }
        const g = GR[c], kind = part[c] === 255 ? 0 : g >= NEARW && g < LEG ? 2 : g >= FARW && g < NEARW ? 1 : 0, key = KEY[c], nrm = NRM[c]; let e = x + 1;
        while (e <= xb) { const q = c + e - x; if (part[q] === 0 || KEY[q] !== key || NRM[q] !== nrm) break; const h = GR[q]; if ((part[q] === 255 ? 0 : h >= NEARW && h < LEG ? 2 : h >= FARW && h < NEARW ? 1 : 0) !== kind) break; e++; }
        const L_ = lists[kind], v = key | (nrm << 8); let hit = -1; for (let i = 0; i < nO; i += 2) if (A[i] === kind) { const p = A[i + 1]; if (L_[p] === x && L_[p + 2] === e - x && L_[p + 4] === v) { hit = p; break; } }
        if (hit >= 0) L_[hit + 3]++; else { hit = L_.length; L_.push(x, y, e - x, 1, v); }
        B[nN_++] = kind; B[nN_++] = hit; x = e;
      }
      const t = A; A = B; B = t; nO = nN_;
    }
    if (W.panes) for (let y = 2; y < w - 2; y++) for (let x = 2; x < w - 2;) {
      const c = y * w + x, v = PK[c], on = (/** @type {number} */ q) => PK[q] === v && (part[q] === 0 || M.Z[q] < PZ[q]); if (v === 0 || !on(c)) { x++; continue; }
      let e = x + 1; while (e < w - 2 && on(c + e - x)) e++; see_.push(x, y, e - x, 1, v);
      if (x < bb[0]) bb[0] = x; if (y < bb[1]) bb[1] = y; if (e - 1 > bb[2]) bb[2] = e - 1; if (y > bb[3]) bb[3] = y; x = e;
    }
    const body = lists[0].length / 5, far = body + lists[1].length / 5, n = far + lists[2].length / 5, X = new Int16Array(n), Y = new Int16Array(n), WW = new Uint8Array(n), HH = new Uint8Array(n), key = new Uint8Array(n), nrm = new Uint16Array(n);
    { let i = 0; for (const l of lists) for (let p = 0; p < l.length; p += 5, i++) { X[i] = l[p] - ox + cx; Y[i] = l[p + 1] - oy + cy; WW[i] = l[p + 2]; HH[i] = l[p + 3]; key[i] = l[p + 4] & 255; nrm[i] = l[p + 4] >> 8; } }
    const shift = (/** @type {number[]} */ a, /** @type {number} */ m) => { const r = new Int16Array(a.length); for (let i = 0; i < a.length; i++) r[i] = a[i] + (i % m === 0 ? cx - ox : i % m === 1 ? cy - oy : 0); return r; };
    const places = new Float32Array(PLACES.length * 3); PLACES.forEach((p, i) => places.set(p, i * 3));
    return { n, body, far, x: X, y: Y, w: WW, h: HH, key, nrm, colors, sil: /** @type {Int16Array | null} */ (null), clear: shift(see_, 5), places, box: [bb[0] - ox + cx, bb[1] - oy + cy, bb[2] - bb[0] + 1, bb[3] - bb[1] + 1] };
  }

  // ===================================================================================================
  // in use
  // ===================================================================================================

  /** headings in a turn, and the step every angle is held to: about one px at the tip of a wing */
  const steps = o.steps ?? clamp(Math.round((TAU * span) / 2 / 1.3 / 8) * 8, 24, 160), STEP = new Float64Array(WV.SIZE).fill(1 / 16);
  { const a = TAU / steps; for (const i of [WV.PITCH, WV.BANK, WV.NECK, WV.NECK + 1, WV.NECK + 2, WV.HEAD, WV.LOOK, WV.TILT, WV.UP, WV.HAND, WV.SWEEP, WV.TWIST, WV.UP2, WV.SWEEP2, WV.TWIST2, WV.TAIL, WV.REACH, WV.YAW]) STEP[i] = a; const p = 0.5 / k; for (const i of [WV.HIGH, WV.SHIFT, WV.FEET, WV.FEET + 1, WV.FEET + 2, WV.FEET + 3]) STEP[i] = Math.min(0.2, p); STEP[WV.AIR] = 1 / 8; STEP[WV.EYE] = STEP[WV.BLUR] = 1; }
  const NOW = new Int16Array(WV.SIZE), pose = { heading: 0 };
  /** @type {Map<number, { q: Int16Array, S: any }>} */ const kept = new Map();
  let last = /** @type {any} */ (null);
  /** The stamp of the pose in `vec` at pose.heading. Angles are held to steps, so a beat comes back to stamps it has. */
  function build() {
    let h = 2166136261;
    for (let i = 0; i < WV.SIZE; i++) {
      let q = Math.round((i === WV.YAW ? pose.heading : vec[i]) / STEP[i]); if (i === WV.YAW) q = ((q % steps) + steps) % steps; 
      NOW[i] = q; h = Math.imul(h ^ (q & 65535), 16777619);
    }
    const id = h & 0x3fffffff, had = kept.get(id);
    if (had) { let same = true; for (let i = 0; i < WV.SIZE && same; i++) same = had.q[i] === NOW[i]; if (same) { last = had.S; back(); return me; } }
    for (let i = 0; i < WV.SIZE; i++) use[i] = NOW[i] * STEP[i];
    last = raster(use);
    if (kept.size >= me.keep) { const first = kept.keys().next().value; kept.delete(/** @type {number} */ (first)); }
    kept.set(id, { q: NOW.slice(), S: last });
    return me;
  }
  const back = () => { const p = last.places; for (let i = 0; i < PLACES.length; i++) for (let e = 0; e < 3; e++) PLACES[i][e] = p[i * 3 + e]; };

  const zz = o.z ?? Z.ACTOR, plain = { occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat' }, mat = o.mat ?? 0, thin = row.thin ?? 0;
  const S_BODY = liveStyle({ ...plain, z: zz, mat }), S_WING = liveStyle({ ...plain, z: zz, mat: typeof mat === 'object' || thin > 0 ? { transl: thin, ...(typeof mat === 'object' ? mat : {}) } : mat }), S_SHADE = { blend: 'alpha', lit: false, gain: 1, z: zz + 0.004, on: null, air: false }, S_PANE = { blend: 'alpha', lit: true, gain: 1, z: zz - 0.002, on: null };
  const sun = o.shadow === false ? null : Array.isArray(o.shadow) ? o.shadow : slant > 0.6 ? [0.6, 0.5] : null;

  const span_ = (/** @type {any} */ b, /** @type {any} */ S, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ from, /** @type {number} */ to) => { const { x: X, y: Y, w, h, key, nrm } = S; for (let i = from; i < to; i++) b.facet(x + X[i], y + Y[i], w[i], h[i], colors[key[i]], nrm[i]); };
  /** what one sees through: clear panes, and wings in a blur, in three thicknesses */
  const glass = (/** @type {any} */ fx, /** @type {any} */ S, /** @type {number} */ x, /** @type {number} */ y) => { const C = S.clear, a = row.clear ?? 0.16; for (let i = 0; i < C.length; i += 5) { const id = C[i + 4] & 255, n = C[i + 4] >> 8; fx.rect(x + C[i], y + C[i + 1], C[i + 2], C[i + 3], colors[START[id] + Math.max(0, COUNT[id] - 1 - (3 - n > 1 ? 1 : 0))], a * (0.6 + 0.55 * n)); } };

  /** the picture: what a take or a live motion has built stands until the body is posed or built by hand */
  const now = () => { if (!(/** @type {any} */ (me).owner)) build(); return last; };
  /** how high the tip of the beak is over the ground in a pose, in shares, seen from the side */
  function tipOf(/** @type {Float64Array} */ v) {
    const th = v[WV.PITCH], c = Math.cos(th), n = Math.sin(th), h = v[WV.HEAD], hc = Math.cos(h), hn = Math.sin(h), hip = main ? n * (main.at[0] - 0.5) + c * main.at[1] : 0; let low = 0; for (let i = 0; i <= 6; i++) low = Math.max(low, -(n * (i / 6 - 0.5) + c * lowAt(i / 6)));
    let y = low + (stands ? onFoot - hip - low : 0) * Math.max(0, v[WV.HIGH]) + n * (nk.at[0] - 0.5) + c * nk.at[1];
    for (let i = 1; i <= NN; i++) { const t = i / NN; y += (nk.len / NN) * Math.sin(t < 0.5 ? v[WV.NECK] + (v[WV.NECK + 1] - v[WV.NECK]) * smooth(t * 2) : v[WV.NECK + 1] + (v[WV.NECK + 2] - v[WV.NECK + 1]) * smooth(t * 2 - 1)); }
    const rl = hd.r[0] * hk, rh = hd.r[1] * hk, f = (hd.off ?? 0.3) * rl + rl * (bk?.at?.[0] ?? 0.82) + (bk?.len ?? 0) * (1 + 0.25 * small), g = (hd.lift ?? 0.2) * rh + rh * (bk?.at?.[1] ?? -0.12) - (bk?.drop ?? 0) - (bk?.hook ?? 0);
    return y + f * hn + g * hc;
  }
  /** @type {Map<any, Float64Array>} */ const solved = new Map();
  /** A pose as numbers of this body, worked out once: read only. With `beak`, trunk and neck go down (or up) until its tip is so high over the ground. @param {string | any} p @returns {Float64Array} */
  function poseOf(p) {
    let v = solved.get(p); if (v) return v;
    v = wingedPose(new Float64Array(WV.SIZE), row, p); const at = (typeof p === 'string' ? wingedPoseData(row, p) : p).beak;
    if (at !== undefined && bk) { const w = v.slice(), put = (/** @type {number} */ e) => { w.set(/** @type {Float64Array} */ (v)); w[WV.PITCH] += e * 0.7; for (let i = 0; i < 3; i++) w[WV.NECK + i] += e; return tipOf(w); }; let a = -2.2, b = 1.2; for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (put(m) > at) b = m; else a = m; } put((a + b) / 2); v.set(w); }
    if (typeof p === 'string' || Object.isFrozen(p)) solved.set(p, v);
    return v;
  }
  /** the outline of a picture as runs of px, for its shadow */
  function rows_(/** @type {any} */ S) {
    const [bx, by, bw, bh] = S.box, m = new Uint8Array(bw * bh); /** @type {number[]} */ const out = [];
    for (let i = 0; i < S.n; i++) for (let y = 0; y < S.h[i]; y++) m.fill(1, (S.y[i] + y - by) * bw + S.x[i] - bx, (S.y[i] + y - by) * bw + S.x[i] - bx + S.w[i]);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw;) { if (!m[y * bw + x]) { x++; continue; } let e = x + 1; while (e < bw && m[y * bw + e]) e++; let hit = -1; for (let i = out.length - 4; i >= 0 && out[i + 1] + out[i + 3] >= y + by; i -= 4) if (out[i] === x + bx && out[i + 2] === e - x && out[i + 1] + out[i + 3] === y + by) { hit = i; break; } if (hit >= 0) out[hit + 3]++; else out.push(x + bx, y + by, e - x, 1); x = e; }
    return Int16Array.from(out);
  }

  const me = {
    pose, vec, J, row, k, span, slant, /** pictures it keeps; a take adds its own number */ keep: o.keep ?? 600, /** the picture of the pose as it is now */ get stamp() { return now(); }, colors, steps, SIZE,
    /** Take a pose at once: a name (the row's own `poses`, then WINGED_POSES) or numbers. @param {string | any} p */
    set(p) { vec.set(poseOf(p)); return me; },
    poseOf,
    /** The wings at a moment of a beat over the pose in the air that is set. @param {number} phase in beats, 0 = top @param {any} [b] a name of WINGED_BEATS or numbers (the row's own) @param {number} [amount] */
    beat(phase, b = row.beat ?? 'steady', amount = 1) { return wingedBeat(vec, wingedBeatData(b), phase, amount); },
    build,
    /** @param {any} r @param {number} x @param {number} y the ground or the perch under its feet @param {number} [z] @param {string} [name] */
    draw(r, x, y, z = zz, name = o.name) {
      const S = now(), X = Math.round(x), Y = Math.round(y), b = r.batch;
      if (S_BODY.z !== z) { S_BODY.z = z; S_WING.z = z; S_SHADE.z = z + 0.004; S_PANE.z = z - 0.002; }
      b.style(S_BODY); span_(b, S, X, Y, 0, S.body); b.style(S_WING); span_(b, S, X, Y, S.body, S.n);
      if (r.fx && S.clear.length) { r.fx.style(S_PANE); glass(r.fx, S, X, Y); }
      if (name) actorBox(name, X + S.box[0], Y + S.box[1], S.box[2], S.box[3], r.time ?? 0);
    },
    /** The wings on another body: the far ones behind it, the near ones before it. (x, y): the place between the shoulders @param {any} r @param {number} x @param {number} y @param {number} z the body's own depth */
    carry(r, x, y, z = zz) {
      const S = now(), b = r.batch, m = S.places, X = Math.round(x - m[33]), Y = Math.round(y + m[34]);
      S_WING.z = z + 0.004; b.style(S_WING); span_(b, S, X, Y, S.body, S.far); S_WING.z = z - 0.004; b.style(S_WING); span_(b, S, X, Y, S.far, S.n); S_BODY.z = NaN;
      if (r.fx && S.clear.length) { S_PANE.z = z - 0.004; r.fx.style(S_PANE); glass(r.fx, S, X, Y); }
    },
    /** Its shadow. @param {any} r @param {number} x @param {number} y @param {number} floor the row of the ground; seen from above: px it is over the ground */
    shade(r, x, y, floor) { if (!r.fx) return; if (sun) { const S = now(), Q4 = S.sil ??= rows_(S), h = Math.max(0, floor) + 2, X = Math.round(x + sun[0] * h), Y = Math.round(y + sun[1] * h); r.fx.style(S_SHADE); for (let i = 0; i < Q4.length; i += 4) r.fx.rect(X + Q4[i], Y + Q4[i + 1], Q4[i + 2], Q4[i + 3], 0x04060a, 0.4); } else { const S = now(); contactShadow(r.fx, Math.round(x + S.box[0] + S.box[2] / 2), floor, Math.max(3, S.box[2] * 0.6), zz + 0.004, Math.max(0, floor - y)); } },
    /** the drawn box at a place: [x, y, w, h] @param {number} x @param {number} y */
    bounds(x, y, out = [0, 0, 0, 0]) { const S = now(); out[0] = Math.round(x) + S.box[0]; out[1] = Math.round(y) + S.box[1]; out[2] = S.box[2]; out[3] = S.box[3]; return out; },
    /** stamps kept */ get built() { return kept.size; },
  };
  me.set('perch');
  return me;
}
