// @ts-check
// live/flipbook — PICTURES TOO DEAR FOR ONE FRAME: a moving thing you PAINT, every picture of it whole, and that comes round again. A wall of
// dust that rolls, a lava lake, a crown in the wind, a face of water behind glass, a banner of a hundred folds. Each picture is painted
// a slice per tick while the ones before it show, kept, and shown again on every later round: dear for one round, then a copy of px.
//
//   const book = createFlipbook({ layer: baked.layers.find((l) => l.name === 'back'), x: 0, y: 40, w: 640, h: 180, every: 12, hz: 8,
//     *paint(pb, u) {                                            // u 0 … 1: how far through its round. pb: a PixelBuf of w × h, empty
//       const A = TAU * u;                                       // whatever is a function of A closes by itself
//       for (const lobe of lobes) { stamp(pb, lobe, A); yield; }         // each yield ends a slice
//     } });
//   life.add(book);                                              // life.update(dt) turns the leaves, life.lights(r) sends the px that changed
//
// WHICH TOOL. A thing of ten px that has a few states: createSheet (anim/sheet.js), drawn through the batch. Something that a kit moves (water, flames,
// cloth, crowds): the kit. A mass that rolls: createLobes with roll() (lobes/roll.js), which stands on this. Flipbook is for a picture of thousands of px that no kit
// paints and that takes 3 to 60 ms: painted in the tick it is due, that is a hitch eight times a second.
//
// OPTIONS
//   layer, name   the baked layer whose px it takes the place of (its name where the layer has none)
//   x, y, w, h    the rect it paints in, whole px of that layer
//   paint(pb, u, k, n)  one picture: k of n, u = k / n. A plain function (the picture is one slice) or a generator. It must be a function
//                 of u alone, and end at 1 where it began at 0: seeds from core/rng.js, nothing carried over from the picture before. z is the depth of
//                 the plane (pb.brush({ z })): px of the baked layer that lie nearer stay in front; an empty px shows the baked one
//   every 4       seconds of a round. With a loop (life.update's, or `loop`) it is evened to a whole share of it
//   hz 8          pictures per second, evened so that each is held as long as the next (core/period.js stepRate: 8 becomes 7.5). 8 to 12 for a
//                 mass of vapour or water; every × hz of them are kept
//   solid false   true: its px block light (occ ≥ 128) and the sky map is to follow them
//   plane         the plane it lies on where that is not the play plane (live/core.js createPlane; life.add asks for it) · loop 0
//
// THE KIT (LiveKit: life.add) — update(dt, ctx) · sync(r) · time(t, T): the picture of any moment · remove() gives the baked px back · reset(): second 0
//   prepare(n)    paint n more pictures now (all: behind a loading screen, on a title card) → how many are still missing
//   n, kept, bytes   pictures of a round, how many of them are painted, what they take (some 20 to 60 KB each)
//
// THE PICTURE SHOWN IS ALWAYS THE RIGHT ONE. A tick in play works ahead on the next missing picture, as many slices as it needs to be done
// in time. Should one be due that is not finished (the first tick, a jump in time, a recording that steps by seconds) it is finished there and
// then: a recording and the play of it are the same px. Give even slices of 1 ms or less, some 5 to 30 to a picture.
//
// LIMITS. Px of one baked layer: nothing with alpha, no glow of its own beyond pb's emis. A game with no loop sees the same round over and over: make `every` long.

import { stepRate } from '../core/period.js';
import { takes } from '../core/options.js';
import { PixelBuf } from '../gfx/pixelbuf.js';
import { layerNameOf, onPlane, CT, CLOOP } from './core.js';

/** @typedef {import('./core.js').LiveCtx} LiveCtx */

const FLIPBOOK_OPTIONS = takes('createFlipbook', 'layer name x y w h paint every hz solid plane loop kind');

/**
 * A moving picture painted a slice per tick, kept and shown again (the head of this file has the options).
 * @param {{ layer: any, name?: string, x: number, y: number, w: number, h: number, paint: (pb: PixelBuf, u: number, k: number, n: number) => any,
 *   every?: number, hz?: number, solid?: boolean, plane?: any, loop?: number, kind?: string }} o
 */
export function createFlipbook(o) {
  FLIPBOOK_OPTIONS(o);
  if (!o.layer) throw new Error('createFlipbook: layer is the baked layer it paints on. One with nothing on it yet is left out of a bake: give it keep: true among the layers there');
  const name = layerNameOf('createFlipbook', o), L = o.layer, LW = (L.w ?? L.width) | 0, LH = (L.h ?? L.height) | 0, X = Math.round(o.x), Y = Math.round(o.y), W = Math.round(o.w), H = Math.round(o.h);
  if (typeof o.paint !== 'function') throw new Error('createFlipbook: paint(pb, u, k, n) paints one picture');
  if (!(W > 0 && H > 0) || X < 0 || Y < 0 || X + W > LW || Y + H > LH) throw new Error(`createFlipbook: the rect ${X}, ${Y}, ${W} × ${H} does not lie in the layer '${name}' (${LW} × ${LH})`);
  const hz = o.hz ?? 8, every = o.every ?? 4;
  if (!(hz > 0 && every > 0)) throw new Error('createFlipbook: hz and every are over 0');
  const view = (/** @type {Uint8Array} */ a, /** @type {any} */ T) => new T(a.buffer, a.byteOffset, a.byteLength / T.BYTES_PER_ELEMENT);
  const A = view(L.albedo, Uint32Array), U = view(L.aux, Uint32Array), N = W * H;
  /** @type {any} */ let M = L.mat ? view(L.mat, Uint16Array) : null;
  // the baked px under it, and the buffer a picture is painted in
  const bedA = new Uint32Array(N), bedU = new Uint32Array(N), bedM = new Uint16Array(N);
  for (let y = 0; y < H; y++) { const i = (Y + y) * LW + X; bedA.set(A.subarray(i, i + W), y * W); bedU.set(U.subarray(i, i + W), y * W); if (M) bedM.set(M.subarray(i, i + W), y * W); }
  const pb = new PixelBuf(W, H), pbA = view(pb.albedo, Uint32Array), pbU = view(pb.aux, Uint32Array);

  // ---- a picture kept: per row its runs of like px, [first column, columns, which] — a mass in flat tones has some thousand of them -------------------------
  /** @typedef {{ rows: Uint32Array, runs: Uint16Array }} Leaf */
  /** the different px there are: albedo + occ, aux, material · @type {Map<string, number>} */ const which = new Map();
  let PA = new Uint32Array(256), PU = new Uint32Array(256), PM = new Uint16Array(256), runs = new Uint16Array(3 * 4096);
  const colour = (/** @type {number} */ a, /** @type {number} */ u, /** @type {number} */ m) => {
    const key = `${a},${u},${m}`; let i = which.get(key);
    if (i === undefined) {
      i = which.size; which.set(key, i); if (i > 65535) throw new Error('createFlipbook: more than 65536 different px over the round: paint in tones (a ramp, whole bands of normals)');
      if (i >= PA.length) { const grow = (/** @type {any} */ B) => { const G = new B.constructor(B.length * 2); G.set(B); return G; }; PA = grow(PA); PU = grow(PU); PM = grow(PM); }
      PA[i] = a; PU[i] = u; PM[i] = m;
    }
    return i;
  };
  /** @returns {Leaf} */
  const press = () => {
    const rows = new Uint32Array(H + 1), m16 = pb.mat ? view(pb.mat, Uint16Array) : null; let n = 0;
    if (m16 && !M && m16.some((/** @type {number} */ v) => v !== 0)) { if (L.needMat) L.needMat(); else L.mat = new Uint8Array(LW * LH * 2); M = view(L.mat, Uint16Array); }
    for (let y = 0; y < H; y++) {
      rows[y] = n; const at = y * W;
      for (let x = 0; x < W;) {
        const i = at + x, a = pbA[i], u = pbU[i], m = m16 ? m16[i] : 0; let e = x + 1;
        while (e < W && pbA[at + e] === a && pbU[at + e] === u && (!m16 || m16[at + e] === m)) e++;
        if ((u & 255) !== 0) { if (n + 3 > runs.length) { const G = new Uint16Array(runs.length * 2); G.set(runs); runs = G; } runs[n++] = x; runs[n++] = e - x; runs[n++] = colour(a, u, m); }
        x = e;
      }
    }
    rows[H] = n; return { rows, runs: runs.slice(0, n) };
  };

  // ---- painting: one picture at a time, slice by slice --------------------------------------------------------------------
  /** @type {(Leaf | null)[]} */ let book = []; let n = 1, kept = 0, bytes = 0;
  /** the picture under way, its rest, slices done; slices the longest one took · @type {any} */ let rest = null; let under = -1, done = 0, most = 1;
  /** one slice of picture k; true when it is whole @param {number} k */
  const slice = (k) => {
    if (under !== k) { pb.clear(); if (pb.relief) pb.relief.fill(0); pb.brush({ z: 0.5, occ: 0, emis: 0, nx: 0, ny: 0, ztest: true, mat: 0, ao: 0 }); under = k; done = 0; const g = o.paint(pb, k / n, k, n); rest = g && typeof g.next === 'function' ? g : null; if (rest === null) return keep(k); }
    done++; return rest.next().done ? keep(k) : false;
  };
  const keep = (/** @type {number} */ k) => { const leaf = press(); book[k] = leaf; kept++; bytes += leaf.runs.byteLength + leaf.rows.byteLength; most = Math.max(most, done); under = -1; rest = null; return true; };
  const whole = (/** @type {number} */ k) => { while (book[k] === null) slice(k); };
  /** the next one missing from k on, −1: none */
  const missing = (/** @type {number} */ k) => { if (under >= 0) return under; if (kept < n) for (let i = 0; i < n; i++) { const j = (k + i) % n; if (book[j] === null) return j; } return -1; };

  // ---- showing --------------------------------------------------------------------------------------------------------------
  let shown = -1, top = H, foot = 0;
  /** the runs of a leaf: the baked px again, or its own @param {Leaf} leaf @param {boolean} own */
  const lay = (leaf, own) => {
    const { rows, runs } = leaf;
    for (let y = 0; y < H; y++) {
      const a = rows[y], b = rows[y + 1]; if (a === b) continue;
      if (y < top) top = y; if (y >= foot) foot = y + 1;
      const at = (Y + y) * LW + X, bed = y * W;
      for (let r = a; r < b; r += 3) {
        const c = runs[r + 2], z = PU[c] & 255;
        for (let x = runs[r], e = x + runs[r + 1]; x < e; x++) {
          const i = at + x, j = bed + x, bz = bedU[j] & 255;
          if (own && (bz === 0 || bz >= z)) { A[i] = PA[c]; U[i] = PU[c]; if (M !== null) M[i] = PM[c]; } else { A[i] = bedA[j]; U[i] = bedU[j]; if (M !== null) M[i] = bedM[j]; }
        }
      }
    }
  };
  const stat = new Float32Array(2), own = Math.max(0, o.loop ?? 0);
  let loopT = -1, period = every;
  const weave = (/** @type {number} */ T) => {
    loopT = T; const P = T > 0 ? T / Math.max(1, Math.round(T / every)) : every, m = Math.max(1, Math.round(P * stepRate(hz, P)));
    if (shown >= 0) { lay(/** @type {Leaf} */ (book[shown]), false); shown = -1; }
    if (m !== n || book.length === 0) { n = m; book = new Array(n).fill(null); kept = bytes = 0; under = -1; rest = null; }      // (as many pictures over another time are the same pictures)
    period = P;
  };
  /** the picture of the moment t; with dt, seconds of a tick in play, a share of the next missing one too @param {number} t @param {number} T @param {number} dt */
  const turn = (t, T, dt) => {
    if (T !== loopT) weave(T);
    const u = t / period, k = Math.floor((u - Math.floor(u)) * n + 1e-6) % n;
    stat[0] = 0;
    if (k !== shown) { whole(k); if (shown >= 0) lay(/** @type {Leaf} */ (book[shown]), false); lay(/** @type {Leaf} */ (book[k]), true); shown = k; stat[0] = 1; }
    else if (dt > 0 && kept < n) { const j = missing((k + 1) % n), ticks = Math.max(1, Math.round(period / n / dt) - 1); for (let s = Math.ceil((most + 1) / ticks); s > 0 && !slice(j); s--); }
  };

  /** @type {any} */ let R = null;
  const solid = o.solid === true;
  /** @type {any} */
  const kit = {
    kind: o.kind ?? 'flipbook', bounds: new Float32Array([X + (L.x ?? 0), Y + (L.y ?? 0), W, H]), count: N, reactive: false, stat, lit: false,
    get n() { return n; }, get kept() { return kept; }, get bytes() { return bytes; }, get shown() { return shown; },
    update(/** @type {number} */ dt, /** @type {LiveCtx} */ ctx) { turn(ctx.v[CT], ctx.v[CLOOP] > 0 ? ctx.v[CLOOP] : own, dt); },
    time(/** @type {number} */ t, T = Math.max(0, loopT)) { turn(t, T, 0); },
    prepare(count = Infinity) { for (let c = 0, j = missing(0); j >= 0 && c < count; c++, j = missing(0)) whole(j); return n - kept; },
    sync(/** @type {any} */ r) { R = r; if (foot > top) { r.updateLayerRect(name, X, Y + top, W, foot - top, solid); top = H; foot = 0; } },
    remove() { if (shown >= 0) lay(/** @type {Leaf} */ (book[shown]), false); shown = -1; if (R) kit.sync(R); },
    reset() { turn(0, loopT, 0); },
  };
  onPlane(kit, o.plane);
  turn(0, own, 0);
  return kit;
}
