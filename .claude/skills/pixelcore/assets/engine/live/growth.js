// @ts-check
// live/growth — a plant of paint/grow.js that GROWS (a LiveKit, live/core.js): tips run on px by px and sway, stems
// widen, leaves swing out of their buds, flowers open. In a game its ripe parts are written into the layer they grow on;
// in a loop it grows and wilts, or runs ahead of a panning camera. The look is yours: ramps, the shape of a leaf, petals.
//
//   const G = growPlant({ root: [212, 300], cling: collider, seed: 3, flower: true });
//   const vine = life.add(createGrowth(G, { ramp: BARK, leafRamp: LEAF, petals: ROSE, core: 0xffe28a, layer: play, renderer: app.renderer }));
//   vine.to(0.5);  vine.to(1, 40);  vine.wilt();             // on an event: grow so far; on, at 40 px/s; back into the ground
//   life.add(createGrowth(G, { ...LOOK, layer: play, loop: 'tide' }));               // createLife({ loop: 12 }): grow and wilt
//
// OPTIONS: the look of growPaint (all of it but upTo, dried and shed), and
//   rate      px of growth per second (12): how fast every tip runs, how soon leaves open behind it
//   start, goal   0..1: how grown it is at first (0) and how far it grows (1; to() changes it)
//   layer     the baked layer it grows on, with its arrays (setLayers keep). It is READ always: a px over a solid takes
//             that solid's depth and occluder, so light and shadow do not change because a plant grew (unless it `casts`).
//             Without it the plant blocks no light and lies at one depth
//   renderer  with `layer`, outside loops: ripe parts are WRITTEN into the layer (one updateLayerRect per 2 px of
//             growth) and leave the batch, which then holds the young front only, and leaves that a rising `bare` will take. Not given: everything stays live, and
//             ripe leaves go on moving in the wind
//   casts     false. true: parts BLOCK light from the moment they are written (as a cover: gfx/pixelbuf.js OCC_COVER), so
//             the shade under the plant grows with it, a few leaves at a time. Needs `renderer`, and as `layer` the play
//             layer (another parallax-1 layer: name it in setLayers({ casters }); the sky map then does not follow). The
//             shade reaches env.sun.cast.casterDist px down the light, 48 unless you set it: give casterDist and
//             cast.dist the drop from the plant to the ground (192 px is the most at 360 p; keyLight({ caster })). The
//             plant is drawn at least 9 depth bytes in front of the art behind it, or the gaps between its leaves would
//             shade too. What glows blocks nothing. to() and wilt() take the shade back in the same steps.
//             IN A LOOP NOTHING IS WRITTEN, SO `casts` DOES NOTHING THERE: under a 'tide' or a 'conveyor' plant, and under
//             one that stands in a loop, the light stays as if it were not there. A shade that has to grow needs a game
//             or a film, without `loop`
//   sway      px a young tip swings (2; 0 for what must not move: a crack, writing); a plant that stands free (no cling, no mask) and is not written sways with its
//             height too
//   windGain  1 · flutter true: open leaves turn in the gusts · front 0 | 1: the pass it is drawn in · plane (live/core.js)
//   loop      'tide' or { mode: 'tide', T, rise 0.42, hold 0.16, fall 0.34, phase 0 }: shares of T in which it grows,
//             stands and wilts; the rest it is gone. With `dry` its leaves turn one by one before they fold
//             'conveyor' or { mode: 'conveyor', T, front }: a growPlant({ period }) runner whose tip advances one period
//             per T, px `front` at t = 0 (the middle of the first period); give the camera loopPan({ T, dx: period })
//             T defaults to the loop of createLife, and must divide it. In a loop without this option the plant stands
//             at `goal` and moves in the wind
// THE KIT: progress 0..1 · to(share, rate) · wilt(rate) · written (px in the layer) · drawn (blocks of the last draw) ·
//   shed(seconds 3, 'petals' | 'leaves', share 1): the open flowers drop their petals (a green head stays), or the stems
//   their open leaves, one after another. They sail down with the wind at `fall` px/s (20) to the row `ground` (the root's;
//   or (x) => row), lie there `lie` s (0.8; Infinity: a carpet) and are gone. Not in a loop ·
//   lift() takes the plant out of the layer (call it before other code repaints those px; the next 2 px of growth write
//   it again, the next tick if it casts) · reset() does that and starts again. Going back (to() a lower share, wilt())
//   lifts it too, but not one that casts: that one shrinks inside the layer. It grows whether or not the camera is near.
//
// NOTHING POPS. Live px and written px come from one function, byte for byte: colour, normal, depth, occluder, glow,
// material. A part is written only after it has come to rest; where parts overlap, one rank decides in both. (One that
// `casts` gets its occluder as it is written: that is the shade it adds.)
// A pure function of time in a loop: no stitch needed. Limits: 65 000 parts (stem px, leaves, flowers) per plant; a live
// px just outside the view throws no shadow into it, as with every mover (2 or 3 px at the rim, until it is written);
// a carried plant (life.attach) takes no `layer`. Cost, measured under load: a vine up 250 px of wall 0.01 ms a frame and
// 200 blocks while it is written, 0.14 ms and 4 100 blocks when it is all live (a loop); ivy over a facade of 330 x 256 px
// 0.06 ms against 1.1 ms and 29 000 blocks: in a loop give a plant the wall it needs, not the whole house. A write adds
// about 0.3 ms to its tick in the renderer, casting or not. With `mass` a leaf the others close over is written again, a
// step darker, and in a loop every leaf is looked at each frame. A plant that casts also has the sky map made again, at most
// every 30 ticks: about 3 ms on one tick per screen of play layer.

import { hash2 } from '../core/rng.js';
import { scaleOf } from '../core/scale.js';
import { takes } from '../core/options.js';
import { liveStyle } from '../gfx/batch.js';
import { DEPTH } from '../gfx/depth.js';
import { OCC_COVER } from '../gfx/pixelbuf.js';
import { plantArt, stemAt, organAt, shedAt, leafToneAt, dimsOf, tone, rest, REST, PLANT_AT, FLAT, glowOcc, depthOf, frameOf, BEAT } from '../paint/grow.js';
import { periodOf, createPlane, layerNameOf, onPlane, CT, CCAMX, CVW, CLOOP } from './core.js';

/** @typedef {import('./core.js').LiveKit} LiveKit @typedef {import('./core.js').LiveCtx} LiveCtx @typedef {import('../paint/grow.js').Plant} Plant */

const TAU = Math.PI * 2;
/** `casts`: ticks between two looks of the sky map at a plant that grows (half a second) */
const SKY_EVERY = 30;
const ease = (/** @type {number} */ u) => 0.5 - 0.5 * Math.cos(Math.PI * (u < 0 ? 0 : u > 1 ? 1 : u));

/**
 * `casts`: depth bytes a plant at depth byte z must come nearer to keep clear of the art behind it. Art within 8 bytes of
 * a cover, between two of its px, counts as part of it (passes/sun.js, slots) and would shade as if the gap were closed:
 * the glass between two leaves. Art well in front of the plant stays in front.
 * @param {any} layer @param {Plant} G @param {number} z
 */
function clearance(layer, G, z) {
  if (!layer) return 0;
  const Q = frameOf(layer), [x, y, w, h] = G.box;
  let near = 255;
  for (let j = Math.max(0, y - Q.y); j < Math.min(Q.h, y - Q.y + h); j++) for (let i = Math.max(0, x - Q.x); i < Math.min(Q.w, x - Q.x + w); i++) {
    const p = (j * Q.w + i) * 4, a = layer.aux[p];
    if (a > z - 9 && a < near && layer.albedo[p + 3] < 128) near = a;
  }
  return Math.max(0, z - (near - 9));
}

const GROWTH_OPTIONS = takes('createGrowth', 'unit ramp leafRamp petals dry round relief mass core emis petalEmis leafEmis stemEmis gi mat leafMat petalMat marks loop plane layer renderer '
  + 'z lift casts front sway windGain flutter name fall lie ground start goal rate');

/**
 * @param {Plant} G growPlant() @param {any} [o] see the head of this file
 * @returns {LiveKit & { progress: number, written: number, drawn: number, to: (share: number, rate?: number) => void, wilt: (rate?: number) => void, lift: () => void, reset: () => void }}
 */
export function createGrowth(G, o = {}) {
  GROWTH_OPTIONS(o);
  const K = scaleOf(o.unit), A = plantArt(G, o), n = G.n, span = G.span, L = G.leaf, F = G.flower, limp = G.limp;
  const loop = typeof o.loop === 'string' ? { mode: o.loop } : o.loop || null, tide = !!loop && loop.mode === 'tide', belt = !!loop && loop.mode === 'conveyor';
  if (loop && !tide && !belt) throw new Error(`createGrowth: loop '${loop.mode}' ('tide', 'conveyor')`);
  if (belt && !G.period) throw new Error('createGrowth: a conveyor needs a plant that repeats: growPlant({ period: px })');
  const plane = o.plane ? createPlane(o.plane) : null, flat = !!plane;
  const layer = o.layer && o.layer.albedo && o.layer.aux ? o.layer : null, r = o.renderer ?? null;
  if (plane && layer && plane.scale !== 1) throw new Error('createGrowth: a plant that lies on a layer is drawn at plane scale 1');
  const al = layer ? layer.albedo : null, ax = layer ? layer.aux : null, Q = layer ? frameOf(layer) : { w: 0, h: 0, x: 0, y: 0 }, LW = Q.w, LH = Q.h, LX = Q.x, LY = Q.y;
  const zAuto = plane ? plane.zb : depthOf(layer, G, o), z0 = o.casts && !loop && !plane && o.z === undefined ? zAuto - clearance(layer, G, zAuto) : zAuto;
  const gi = A.gi, front = o.front ? 1 : 0;
  const sway = o.sway ?? K.len(2), gain = o.windGain ?? 1, flutter = o.flutter !== false;
  const birth = new Float32Array(n);
  for (let i = 0; i < n; i++) birth[i] = G.wt[G.wo[i]];

  // ---- the state of a plant that grows with the scene (a loop has none) ----
  // growth px · where to · px/s · how many leaves have turned · the most it has grown since it was nothing
  const S = new Float64Array(5), S_G = 0, S_GOAL = 1, S_RATE = 2, S_DRY = 3, S_TOP = 4;
  // what falls, petals [0] and leaves [1]: ticks since it began (-1: it has not) · ticks over which it does · share that falls · share that has, as shown · growth when it began
  const FT = new Int32Array([-1, -1]), OVER = new Int32Array(2), SHARE = new Float64Array(2), GONE = new Float64Array(2), SINCE = new Float64Array(2);
  let writes = !!layer && !loop && (!!r || o.renderer === null), wilting = false, started = false;
  const lname = writes && r ? layerNameOf('createGrowth', o) : '';
  // what is written blocks light too (a loop writes nothing: there `casts` does nothing)
  const casts = !!o.casts && writes;
  if (o.casts && !loop && !writes) throw new Error('createGrowth: casts needs `layer` and `renderer`: only px that are written into the layer block light');
  if (casts && (z0 < DEPTH.playMin * 255 || z0 > DEPTH.playMax * 255 || (plane && plane.px !== 1))) throw new Error(`createGrowth: casts needs a plant on the play plane (depth ${DEPTH.playMin} to ${DEPTH.playMax}, not ${(z0 / 255).toFixed(2)})`);
  let iS = 0, iW = 0, iL = 0, iF = 0, iD = 0;                                     // what is written: stem px, widenings, leaves, flowers, parts a step darker

  // ---- px written into the layer: whose they are, and what was there ----
  const [BX, BY, BW, BH] = G.box, keys = n + L.n + F.n;
  if (keys > 65000) throw new Error(`createGrowth: ${keys} parts (65000 at most)`);
  const own = writes ? new Uint16Array(BW * BH) : null;                           // 1 + the rank of the part on top
  const slot = casts ? new Int32Array(BW * BH) : null;                            // where in `had` a px taken is
  /** @type {Int32Array} */ let had = new Int32Array(0);                          // the px taken, in order ...
  /** @type {Uint8Array} */ let was = new Uint8Array(0);                          // ... and their 10 bytes
  let nHad = 0;
  const D = new Int32Array(4);
  const clean = () => { D[0] = LW; D[1] = LH; D[2] = -1; D[3] = -1; };
  const touch = (/** @type {number} */ x, /** @type {number} */ y) => { if (x < D[0]) D[0] = x; if (y < D[1]) D[1] = y; if (x > D[2]) D[2] = x; if (y > D[3]) D[3] = y; };
  // the sky map follows a plant that casts: asked for at most every SKY_EVERY ticks, and not again before the renderer has
  // begun the last one (it starts 24 frames after the LAST edit it is told of, so asking at every write would hold it off)
  let ticks = 0, skyAt = -SKY_EVERY, skySeen = -1, skyOwed = false;
  const askSky = () => {
    const m = r && r.stats ? r.stats.skyMap : null;
    if (!skyOwed || !r || ticks - skyAt < SKY_EVERY || (m && m.ready && m.partial === skySeen)) return;
    skyOwed = false; skyAt = ticks; skySeen = m ? m.partial : -1;
    r.updateLayerRect(lname, Math.max(0, BX - LX), Math.max(0, BY - LY), 1, 1, true);
  };
  const upload = () => {
    if (D[2] < 0) return true;
    if (casts) skyOwed = true;
    const ok = !r || r.updateLayerRect(lname, D[0], D[1], D[2] - D[0] + 1, D[3] - D[1] + 1, false) !== false;
    clean();
    return ok;
  };
  const ink = { put(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ c, /** @type {number} */ nb, /** @type {number} */ emis, /** @type {number} */ dz, /** @type {number} */ mat, /** @type {number} */ key) {
    const z = flat ? z0 : Math.max(1, z0 - dz), O = /** @type {Uint16Array} */ (own), M = layer.mat;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) {
      const a = i - LX, b = j - LY;
      if (a < 0 || b < 0 || a >= LW || b >= LH) continue;
      const p = b * LW + a, k = p * 4, q = (j - BY) * BW + i - BX;
      if (slot && O[q]) {                                                         // over a part that casts: ask the art under both
        const s = slot[q] * 10;
        rest(z, was[s + 4], was[s + 3], was[s + 5], flat);
        if (REST[0] > ax[k]) continue;
      } else rest(z, ax[k], al[k + 3], ax[k + 1], flat);
      if (REST[0] < 0 || (O[q] > key + 1 && REST[0] === ax[k])) continue;          // behind the art, or under a part of higher rank
      if (!O[q]) {
        const s = nHad * 10;
        if (slot) slot[q] = nHad;
        had[nHad++] = p;
        for (let e = 0; e < 4; e++) { was[s + e] = al[k + e]; was[s + 4 + e] = ax[k + e]; }
        if (M) { was[s + 8] = M[p * 2]; was[s + 9] = M[p * 2 + 1]; }
      }
      O[q] = key + 1;
      al[k] = (c >> 16) & 255; al[k + 1] = (c >> 8) & 255; al[k + 2] = c & 255; al[k + 3] = casts && emis === 0 && REST[1] < 128 ? OCC_COVER : glowOcc(REST[1], emis, gi);
      ax[k] = REST[0]; ax[k + 1] = emis; ax[k + 2] = nb & 255; ax[k + 3] = nb >> 8;
      if (M) { M[p * 2] = mat; M[p * 2 + 1] = 0; }
      touch(a, b);
    }
  } };
  /** @type {Float32Array} */ let wideT = new Float32Array(0);                    // every widening after the first px: when, and of which stem px
  /** @type {Int32Array} */ let wideI = new Int32Array(0);
  const dims = writes && A.mass ? dimsOf(A) : null;
  if (writes) {
    if ((A.mat || A.leafMat || A.petalMat) && !layer.mat) layer.mat = new Uint8Array(LW * LH * 2);
    /** @type {number[]} */ const id = [];
    for (let i = 0; i < n; i++) for (let k = G.wo[i] + 1; k < G.wo[i + 1]; k++) id.push(k);
    const of = new Int32Array(G.wt.length);
    for (let i = 0; i < n; i++) for (let k = G.wo[i]; k < G.wo[i + 1]; k++) of[k] = i;
    id.sort((a, b) => G.wt[a] - G.wt[b] || a - b);
    wideT = Float32Array.from(id, (k) => G.wt[k]); wideI = Int32Array.from(id, (k) => of[k]);
    // room for the px of the grown plant
    let room = 0;
    const O = /** @type {Uint16Array} */ (own), tally = { put(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h) { for (let j = y - BY; j < y - BY + h; j++) for (let i = x - BX; i < x - BX + w; i++) if (!O[j * BW + i]) { O[j * BW + i] = 1; room++; } } };
    PLANT_AT[0] = PLANT_AT[4] = span; PLANT_AT[1] = PLANT_AT[2] = PLANT_AT[3] = 0;
    for (let i = 0; i < n; i++) stemAt(A, i, 0, 0, tally);
    for (let k = 0; k < L.n; k++) organAt(A, false, k, 0, 0, 0, tally);
    for (let k = 0; k < F.n; k++) organAt(A, true, k, 0, 0, 0, tally);
    O.fill(0); had = new Int32Array(room); was = new Uint8Array(room * 10);
    clean();
  }
  /** put the layer's own px back; everything is live again (until the next beat of growth writes it anew) */
  function lift() { const any = nHad > 0; restore(); if (any) upload(); }
  function restore() {
    if (!nHad) { iS = iW = iL = iF = iD = 0; return; }
    const M = layer.mat;
    for (let s = nHad - 1; s >= 0; s--) {
      const p = had[s], k = p * 4, e = s * 10;
      for (let q = 0; q < 4; q++) { al[k + q] = was[e + q]; ax[k + q] = was[e + 4 + q]; }
      if (M) { M[p * 2] = was[e + 8]; M[p * 2 + 1] = was[e + 9]; }
      touch(p % LW, (p - (p % LW)) / LW);
    }
    nHad = 0; iS = iW = iL = iF = iD = 0;
    /** @type {Uint16Array} */ (own).fill(0);
  }
  /** write what has come to rest by growth g */
  function settle(/** @type {number} */ g) {
    PLANT_AT[0] = g; PLANT_AT[1] = casts ? S[S_DRY] : 0; PLANT_AT[2] = GONE[0]; PLANT_AT[3] = GONE[1]; PLANT_AT[4] = S[S_TOP];
    while (iS < n && birth[iS] + limp <= g) { ox[iS] = oy[iS] = 0; stemAt(A, iS++, 0, 0, ink); }   // (it may not have been drawn since it last swayed)
    while (iW < wideT.length && wideT[iW] <= g) { const i = wideI[iW++]; if (i < iS) stemAt(A, i, 0, 0, ink); }   // a written stem widens in the layer
    while (iL < L.keep && L.ripe[iL] * span <= g) organAt(A, false, iL++, 0, 0, 0, ink);
    while (iF < F.n && F.ripe[iF] * span <= g) organAt(A, true, iF++, 0, 0, 0, ink);
    if (dims) while (iD < dims.at.length && dims.at[iD] <= g) { const q = dims.part[iD++]; if (q >= n) { if (q - n < iL) organAt(A, false, q - n, 0, 0, 0, ink); } else if (q < iS) stemAt(A, q, 0, 0, ink); }
    if (!upload()) { writes = false; lift(); }                                    // the layer's arrays were released: the plant stays live
  }

  // ---- sway: whole px, passed on from px to px so that a stem never breaks ----
  const stems = n ? G.branch.reduce((/** @type {number} */ a, /** @type {number} */ b) => Math.max(a, b), 0) + 1 : 0;
  const ox = new Int8Array(n), oy = new Int8Array(n), endAt = new Int32Array(stems), rate = new Float32Array(stems), phase = new Float32Array(stems);
  const leanX = new Float32Array(stems), leanY = new Float32Array(stems), beatL = new Float32Array(L.n), phL = new Float32Array(L.n);
  for (let i = 0; i < n; i++) endAt[G.branch[i]] = i;
  for (let b = 0; b < stems; b++) { rate[b] = TAU / periodOf(K.len(14 + 20 * hash2(b, 81, G.seed)), G.seed + b, K.k); phase[b] = hash2(b, 82, G.seed) * TAU; }
  for (let k = 0; k < L.n; k++) { beatL[k] = TAU / (1.1 + 1.3 * hash2(k, 83, G.seed)); phL[k] = hash2(k, 84, G.seed) * TAU; }
  const loose = !writes && !G.held;                                               // a free plant sways with its height
  // the wind is asked once per 48 px cell that holds a stem's end
  /** @type {number[]} */ const cells = [];
  const cellOf = new Int32Array(stems), side = K.px(48);
  for (let b = 0; b < stems; b++) { const c = Math.floor(G.y[endAt[b]] / side) * 4096 + Math.floor(G.x[endAt[b]] / side); let q = cells.indexOf(c); if (q < 0) q = cells.push(c) - 1; cellOf[b] = q; }
  const cellX = Int32Array.from(cells, (c) => (c - Math.floor((c + 2048) / 4096) * 4096) * side + (side >> 1)), cellY = Int32Array.from(cells, (c) => Math.floor((c + 2048) / 4096) * side + (side >> 1)), gust = new Float32Array(cells.length);
  // live/core.js swing() at the rates of this scene: two sines, a whole number of turns per loop. Written out in the
  // loops below: per px and per leaf a call would box its numbers
  const sX = new Float64Array(stems * 2), sY = new Float64Array(stems * 2), sL = new Float64Array(L.n * 2);
  let tuned = -1;
  const tune = (/** @type {number} */ T) => {
    const k = TAU / T, set = (/** @type {Float64Array} */ a, /** @type {number} */ i, /** @type {number} */ w) => { const q = Math.max(1, Math.round(w / k)); a[i * 2] = T > 0 ? q * k : w; a[i * 2 + 1] = T > 0 ? Math.max(1, Math.round(0.41 * q)) * k : 0.41 * w; };
    for (let b = 0; b < stems; b++) { set(sX, b, rate[b]); set(sY, b, rate[b] * 1.3); }
    for (let i = 0; i < L.n; i++) set(sL, i, beatL[i]);
    tuned = T;
  };
  function pose(/** @type {number} */ t, /** @type {any} */ wind, /** @type {number} */ i0, /** @type {number} */ i1) {
    const g = PLANT_AT[0];
    for (let c = 0; c < gust.length; c++) gust[c] = wind.at(cellX[c], cellY[c]) * gain;
    for (let b = 0; b < stems; b++) {
      const w = gust[cellOf[b]], p = phase[b], q = p + 1.9;
      leanX[b] = sway * (0.6 * (0.8 * Math.sin(t * sX[b * 2] + p) + 0.2 * Math.sin(t * sX[b * 2 + 1] + 2.3 * p)) * (1 + w) + 0.7 * w);
      leanY[b] = sway * 0.6 * (0.8 * Math.sin(t * sY[b * 2] + q) + 0.2 * Math.sin(t * sY[b * 2 + 1] + 2.3 * q));
    }
    for (let i = i0; i < i1; i++) {
      const p = G.parent[i];
      if (p < 0) { ox[i] = 0; oy[i] = 0; continue; }
      const b = G.branch[i], dx = G.x[i] - G.x[p], dy = G.y[i] - G.y[p];
      let u = 1 - (g - birth[i]) / limp, a = ox[p], c = oy[p];
      u = u > 0 ? u * u : 0;
      if (loose && G.flex[i] > u) u = G.flex[i];
      // a step along an axis may shift one px across it, a diagonal one only if that straightens it: no gap, ever
      const sx = Math.sign(Math.round(u * leanX[b]) - a), sy = Math.sign(Math.round(u * leanY[b]) - c);
      if (sx && dy && (dx === 0 || sx === -dx)) a += sx; else if (sy && dx && (dy === 0 || sy === -dy)) c += sy;
      ox[i] = a; oy[i] = c;
    }
  }

  // ---- drawing: blocks of px with the bytes the layer would get ----
  /** @type {any} */ let B = null;
  let DX = 0, sz = -1, so = -1, se = -1, sm = -1, drawn = 0;
  const ST = liveStyle({ z: 0.4, occ: 0, emis: 0, outline: null, shade: 'flat', mat: 0 });
  const wear = (/** @type {number} */ z, /** @type {number} */ occ, /** @type {number} */ emis, /** @type {number} */ mat) => {
    if (z === sz && occ === so && emis === se && mat === sm) return;
    sz = z; so = occ; se = emis; sm = mat;
    const q = /** @type {any} */ (ST);
    q.zb = z; q.occ = occ; q.emis = emis; q.emisGI = emis > 0 && occ === 0 ? gi : null; q.mat = mat;
    B.style(ST);
  };
  const show = { put(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ c, /** @type {number} */ nb, /** @type {number} */ emis, /** @type {number} */ dz, /** @type {number} */ mat, /** @type {number} */ key) {
    const z = flat ? z0 : Math.max(1, z0 - dz);
    x += DX;
    if (!layer) { wear(z, 0, emis, mat); B.facet(x, y, w, h, c, nb); drawn++; return; }
    for (let j = y; j < y + h; j++) {
      const b = j - LY;
      if (b < 0 || b >= LH) continue;
      let from = x, rz = -1, ro = 0;                                              // the stretch being gathered: px of one depth and occluder
      for (let i = x; i <= x + w; i++) {
        let pz = -1, po = 0;
        const a = i - LX;
        if (i < x + w && a >= 0 && a < LW) {
          const k = (b * LW + a) * 4, qx = i - BX, qy = j - BY, q = nHad && qx >= 0 && qy >= 0 && qx < BW && qy < BH ? qy * BW + qx : -1, top = q >= 0 ? /** @type {Uint16Array} */ (own)[q] : 0;
          if (slot && top) {                                                      // over a written part that casts: ask the art under both, and go on blocking what it blocks
            const s = slot[q] * 10;
            rest(z, was[s + 4], was[s + 3], was[s + 5], flat);
            if (emis === 0 && al[k + 3] >= 128) REST[1] = al[k + 3];
          } else rest(z, ax[k], al[k + 3], ax[k + 1], flat);
          pz = REST[0]; po = REST[1];
          if (top > key + 1 && pz >= 0 && pz === ax[k]) pz = -1;                  // a written part of higher rank stays on top
        }
        if (pz === rz && po === ro && i < x + w) continue;
        if (rz >= 0 && i > from) { wear(rz, ro, emis, mat); B.facet(from, j, i - from, 1, c, nb); drawn++; }
        from = i; rz = pz; ro = po;
      }
    }
  } };
  /** px of growth the slowest organ takes from bud to rest: how far ahead of the ripe ones a live one can lie in the list */
  let longest = 0;
  for (const X of [L, F]) for (let k = 0; k < X.n; k++) longest = Math.max(longest, (X.ripe[k] - X.birth[k]) * span);
  function organs(/** @type {boolean} */ bloom, /** @type {number} */ k, /** @type {number} */ to, /** @type {number} */ t) {
    const X = bloom ? F : L, g = PLANT_AT[0], order = bloom || !A.mass ? null : A.mass.order;
    for (let j = order ? 0 : k, m = order ? L.n : to; j < m; j++) {               // (a mass: all its leaves, back to front)
      if (order) { k = order[j]; if (k < iL) continue; } else k = j;
      const e = X.ripe[k] * span;
      if (e - longest > g) { if (order) continue; break; }
      if (X.birth[k] * span > g) continue;
      const i = X.at[k];
      let turn = 0;
      if (flutter && !bloom) {
        const calm = writes ? (e - g) / G.settle : 1, p = phL[k], v = (0.62 * (0.8 * Math.sin(t * sL[k * 2] + p) + 0.2 * Math.sin(t * sL[k * 2 + 1] + 2.3 * p)) + 0.75 * gust[cellOf[G.branch[i]]]) * (calm > 1 ? 1 : calm < 0 ? 0 : calm);
        turn = v > 0.62 ? 1 : v < -0.62 ? -1 : 0;
      }
      organAt(A, bloom, k, ox[i], oy[i], turn, show);
    }
  }
  /** the plant at PLANT_AT, at scene time t (loops: 0 .. T) */
  function frame(/** @type {number} */ t, /** @type {any} */ wind) {
    const g = PLANT_AT[0];
    let lo = iS, hi = n;                                                          // stem px born by now
    while (lo < hi) { const m = (lo + hi) >> 1; if (birth[m] <= g) lo = m + 1; else hi = m; }
    if (lo === 0) return;
    pose(t, wind, iS, lo);
    for (let i = iS; i < lo; i++) stemAt(A, i, ox[i], oy[i], show);
    organs(false, iL, L.keep, t);
    if (!A.mass) organs(false, L.keep, L.n, t);                                   // leaves that will go are never written
    organs(true, iF, F.n, t);
    if (FT[0] > 0) falling(true);
    if (FT[1] > 0) falling(false);
  }
  // ---- what falls: whole px marks that turn over as they sail, carried as far as the wind has blown since they let go ----
  const FALL = Math.max(1, o.fall ?? K.px(20)) / 60, SWING = K.px(4), DRIFT = K.px(9) / 60, LIE = (o.lie ?? 0.8) * 60, floorOf = typeof o.ground === 'function' ? o.ground : null, floorY = floorOf ? 0 : o.ground ?? G.root[1];
  const BLOWN = new Float32Array(1024), midX = BX + BW / 2, midY = BY + BH / 2;   // px blown sideways by each tick of a fall (17 s of it)
  let blownAt = 0;
  function falling(/** @type {boolean} */ bloom) {
    const e = bloom ? 0 : 1, X = bloom ? F : L, over = OVER[e], since = FT[e], now = BLOWN[blownAt & 1023];
    for (let k = 0; k < X.n; k++) {
      const h = shedAt(G, bloom, k);
      if (h >= GONE[e] || X.ripe[k] * span > PLANT_AT[0] || (X.end !== null && X.end[k] * span <= SINCE[e])) continue;
      const i = X.at[k], size = X.size[k], out = size * 0.5, x0 = G.x[i] + (bloom ? 0 : Math.round(Math.cos(X.dir[k] * TAU / 16) * out)), y0 = G.y[i] + (bloom ? -1 : Math.round(Math.sin(X.dir[k] * TAU / 16) * out));
      const land = Math.max(0, ((floorOf ? floorOf(x0) : floorY) - y0) / FALL), marks = bloom ? F.petals : 1;
      for (let j = 0; j < marks; j++) {
        const a = since - Math.floor((h * over) / SHARE[e]) - 1 - j * 9;          // ticks since it let go
        if (a < 0 || a > land + LIE) continue;
        const u = Math.min(a, land), s = u / 60, ph = h * 40 + j * 2.1;
        const blown = (a > land ? BLOWN[(blownAt - Math.min(1023, Math.floor(a - land))) & 1023] : now) - BLOWN[(blownAt - Math.min(1023, a)) & 1023];
        const x = x0 + SWING * Math.sin(s * 2.7 + ph) * Math.min(1, s * 2) + blown;
        const y = floorOf ? Math.min(y0 + FALL * u, floorOf(Math.round(x))) : y0 + FALL * u;
        const wide = Math.max(2, Math.round(size * (bloom ? 0.4 : 0.6))), tall = Math.max(1, Math.round(size * 0.25)), flat = a >= land || Math.sin(s * 5.4 + ph) > 0;
        const dead = !bloom && A.dry !== null && PLANT_AT[1] > 0 && hash2(k, 64, G.seed) < PLANT_AT[1];
        const c = bloom ? tone(A.petals, A.petal0 + (j & 1)) : dead ? tone(/** @type {Int32Array} */ (A.dry), A.dry0) : tone(A.leafRamp, A.leaf0 + leafToneAt(A, k, PLANT_AT[0]));
        show.put(Math.round(x) - (flat ? wide >> 1 : tall >> 1), Math.round(y), flat ? wide : tall, flat ? tall : wide, c, FLAT, bloom || dead ? 0 : A.leafEmis, A.relief * 3, bloom ? A.petalMat : A.leafMat, G.n + (bloom ? L.n + k : k));
      }
    }
  }

  // ---- loops: how grown it is at time t ----
  const rise = loop?.rise ?? 0.42, hold = loop?.hold ?? 0.16, fall = loop?.fall ?? 0.34, shift = loop?.phase ?? 0;
  let ahead = 0, checked = false;
  if (tide && !(rise > 0 && fall > 0 && hold >= 0 && rise + hold + fall <= 1 + 1e-9)) throw new Error(`createGrowth: rise ${rise} + hold ${hold} + fall ${fall} must be 1 or less`);
  if (belt) {
    const at = Math.round(loop.front ?? G.root[0] + G.period / 2), lap = Math.floor((at - G.root[0]) / G.period), x = at - lap * G.period;
    for (let i = 0; i < n; i++) if (G.branch[i] === 0 && G.x[i] === x) { ahead = birth[i] + lap * G.lap; break; }
  }
  const lengthOf = (/** @type {number} */ T) => {
    const own = loop.T ?? T;
    if (checked) return own;
    if (!(own > 0)) throw new Error('createGrowth: this loop needs its length: createLife({ loop: T }) or loop: { mode, T }');
    if (T > 0 && Math.abs(T / own - Math.round(T / own)) > 1e-6) throw new Error(`createGrowth: loop T ${own} must divide the scene's loop of ${T} s`);
    checked = true;
    return own;
  };
  const phaseOf = (/** @type {number} */ t, /** @type {number} */ T) => { const u = t / lengthOf(T) + shift; return u - Math.floor(u); };
  const grownAt = (/** @type {number} */ u) => (u < rise ? ease(u / rise) : u < rise + hold ? 1 : u < rise + hold + fall ? ease(1 - (u - rise - hold) / fall) : 0) * span;
  const driedAt = (/** @type {number} */ u) => { const a = rise + hold * 0.4, b = rise + hold + fall * 0.35; return u <= a ? 0 : u >= b ? 1 : (u - a) / (b - a); };

  const m = Math.ceil(sway) + 2, stat = new Float32Array(2);
  /** @type {any} */
  const kit = {
    kind: 'growth', count: stems + L.n + F.n, reactive: false, stat, casts: false,
    always: !loop,                                                                // it grows out of view too
    pans: !!belt,                                                                 // (a runner repeats itself along the camera's way)
    bounds: Float32Array.from(belt ? [0, 0, Infinity, Infinity] : [BX - m, BY - m, BW + 2 * m, BH + 2 * m]),
    /** how grown it is, 0..1 (in a loop: at the last draw) */
    get progress() { return S[S_G] / span; },
    /** px of it that are in the layer now */
    get written() { return nHad; },
    /** blocks the last draw() put in the batch */
    get drawn() { return drawn; },
    /** Grow (or go back) to a share of the whole. @param {number} share 0..1 @param {number} [speed] px of growth per second */
    to(share, speed) {
      S[S_GOAL] = Math.min(1, Math.max(0, share)) * span; wilting = false;
      if (speed !== undefined) S[S_RATE] = speed;
      if (S[S_GOAL] < S[S_G] && !casts) lift();                                    // (one that casts goes back in the layer, with its shade)
    },
    /** The open flowers drop their petals, or the stems their open leaves, one after another.
     * @param {number} [seconds] over how long (3) @param {'petals' | 'leaves'} [what] ('petals') @param {number} [share] how many of them, 0..1 (1) */
    shed(seconds = 3, what = 'petals', share = 1) {
      if (what !== 'petals' && what !== 'leaves') throw new Error(`createGrowth: shed(${what}): 'petals' or 'leaves'`);
      const e = what === 'leaves' ? 1 : 0;
      if (FT[e] >= 0) return;
      FT[e] = 0; SINCE[e] = S[S_TOP]; OVER[e] = Math.max(0, Math.round(seconds * 60)); SHARE[e] = Math.min(1, Math.max(0, share));
    },
    /** Go back into the ground; with a `dry` ramp the leaves turn first. @param {number} [speed] px of growth per second */
    wilt(speed) { kit.to(0, speed); wilting = true; },
    lift() { lift(); if (casts) started = false; },                               // (a plant that casts is written again on the next tick)
    reset() {
      lift(); ticks = 0; skyAt = -SKY_EVERY; skySeen = -1;
      S[S_G] = Math.min(1, Math.max(0, o.start ?? 0)) * span; S[S_GOAL] = Math.min(1, Math.max(0, o.goal ?? 1)) * span; S[S_RATE] = o.rate ?? K.len(12); S[S_DRY] = 0; S[S_TOP] = S[S_G]; FT.fill(-1); GONE.fill(0);
      wilting = false; started = false;
    },
    /** one tick of growth (called out of view too) @param {number} dt @param {LiveCtx} ctx */
    tick(dt, ctx) {
      stat[0] = 0;
      if (loop) return;
      if (ctx.v[CLOOP] > 0) { writes = false; S[S_G] = S[S_TOP] = S[S_GOAL]; return; }       // in a loop nothing may depend on what came before
      const g = S[S_G], end = S[S_GOAL], by = S[S_RATE] * dt, was0 = S[S_DRY];
      let to = g < end ? Math.min(end, g + by) : Math.max(end, g - by);
      const grows = g <= end;
      if (wilting) {
        S[S_DRY] = A.dry ? Math.min(1, S[S_DRY] + dt / 1.5) : 0;
        if (A.dry && S[S_DRY] < 0.6) to = g;                                      // the leaves turn, then it folds
      } else if (S[S_DRY] > 0) S[S_DRY] = Math.max(0, S[S_DRY] - dt / 1.5);
      if (to === 0) S[S_DRY] = 0;
      S[S_G] = to; stat[0] = Math.abs(to - g);
      if (to === 0 || to > S[S_TOP]) S[S_TOP] = to;
      if (FT[0] >= 0 || FT[1] >= 0) {
        BLOWN[(blownAt + 1) & 1023] = BLOWN[blownAt & 1023] + DRIFT * gain * ctx.wind.at(midX, midY); blownAt++;
        let less = false;
        for (let e = 0; e < 2; e++) if (FT[e] >= 0) {
          const g1 = OVER[e] > 0 ? Math.min(1, ++FT[e] / OVER[e]) * SHARE[e] : (FT[e]++, SHARE[e]);
          // a plant in the layer is written anew without them, every 6th tick at most: what falls lets go on that tick
          if (g1 > GONE[e] && (!nHad || FT[e] % 6 === 0 || g1 >= SHARE[e])) { GONE[e] = g1; less = nHad > 0; }
        }
        if (less) { restore(); settle(to); }
      }
      if (casts) {
        ticks++;
        const beat = !started || Math.floor(to / BEAT) !== Math.floor(g / BEAT) || (to === end && g !== end), turns = S[S_DRY] !== was0;
        if (writes && ((beat && (grows || nHad)) || (turns && nHad && ticks % 6 === 0))) {
          if (!grows || turns) restore();                                         // back, or with other leaves: written anew as it is at this moment
          settle(to);
        }
        askSky();
      } else if (writes && grows && S[S_DRY] === 0 && (!started || Math.floor(to / BEAT) !== Math.floor(g / BEAT) || (to === end && g !== end))) settle(to);
      started = true;
    },
    update(/** @type {number} */ dt, /** @type {LiveCtx} */ ctx) { kit.tick(dt, ctx); },
    draw(/** @type {any} */ b, /** @type {LiveCtx} */ ctx, /** @type {0|1} */ pass) {
      if (pass !== front) return;
      const v = ctx.v, T = v[CLOOP], t = T > 0 ? v[CT] - Math.floor(v[CT] / T) * T : v[CT];
      if (tuned !== T) tune(T);
      B = b; sz = so = se = sm = -1; drawn = 0;
      if (belt) {
        // the laps in view: each is the same plant one period on and one lap of growth younger
        const g = ahead + (G.lap * v[CT]) / lengthOf(T), x0 = v[CCAMX] - (plane ? plane.off[0] : 0), x1 = x0 + v[CVW];
        const first = Math.ceil((x0 - m - BX - BW) / G.period), last = Math.min(Math.floor((x1 + m - BX) / G.period), Math.floor(g / G.lap));
        for (let k = first; k <= last; k++) { DX = k * G.period; PLANT_AT[0] = PLANT_AT[4] = g - k * G.lap; PLANT_AT[1] = PLANT_AT[2] = PLANT_AT[3] = 0; frame(t, ctx.wind); }
        DX = 0;
      } else if (tide) {
        const u = phaseOf(t, T);
        PLANT_AT[0] = S[S_G] = grownAt(u); PLANT_AT[1] = driedAt(u); PLANT_AT[2] = PLANT_AT[3] = 0; PLANT_AT[4] = u < rise ? PLANT_AT[0] : span;
        frame(t, ctx.wind);
      } else { PLANT_AT[0] = S[S_G]; PLANT_AT[1] = S[S_DRY]; PLANT_AT[2] = GONE[0]; PLANT_AT[3] = GONE[1]; PLANT_AT[4] = S[S_TOP]; frame(t, ctx.wind); }
      B = null;
    },
  };
  kit.reset();
  return onPlane(kit, plane, G.root[0], G.root[1]);
}
