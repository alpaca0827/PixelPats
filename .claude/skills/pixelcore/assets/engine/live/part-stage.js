// @ts-check
// live/part-stage — the compositor under live/painted.js: every painted thing that moves in one baked layer. You do not
// call it: createPainted, createPart, createWarp and createRowDrift put their art on the stage of the layer they are
// given, and life.lights(r) (kit.sync) brings the layer up to date. Read on when you write such a kit yourself.
//
// WHAT MOVES REWRITES ONLY WHAT IT TOUCHES. The stage keeps the px that lie under the art. The layer is cut into blocks
// of 32 x 32 px; a thing that moved, turned or changed its picture marks the part of each block it left and the part it
// takes, and only those px are composed again: the bare px first, then every thing that lies there, in the order they
// were made, cut to that part. A thing that only touches a moving one, or lies under it, is drawn there and nowhere
// else. So the cost follows the px that change, not how many things the layer holds or how they hang together; one layer
// for everything is right, and between two whole-px places nothing is done at all.
//
// WHAT THE RENDERER GETS. Every composed px is compared with what the layer shows. For each thing that changed, the rectangle it
// takes and the strip it left are handed over, cut to the px that really differ; many of them are joined where one call
// is cheaper than two. `solids` (updateLayerRect's sixth argument) is true for a rectangle only when a px in it that was
// or is a solid (occluder byte 128 or more) changed: art painted with occ 0 over px that block no light never makes the
// sky map or the marks of the sun's caster map anew (the map takes its new depths, which throw the soft shadow under it).
//
//   const S = stageOf(layer)             the one stage of a layer: { albedo, aux, w, h } (a PixelBuf or a BakedLayer)
//   const it = S.add({ changed, commit, draw })
//     changed()                          does it want another place or look than the layer shows?
//     commit(box)                        take the wanted state over; write box = [x0, y0, x1, y1] (layer px, ends open)
//     draw(T, x0, y0, x1, y1)            draw its px inside that clip (it lies inside the box) on the sheet T, by span() or
//                                        px(): layer px (x, y) is word y * T.W + x + T.org of it
//   S.stale = true                       something changed: the next flush() looks
//   S.flush() · S.upload(r, name)        bring the arrays up to date · hand the changed rectangles over
//   S.lift()                             take everything off, so the layer holds the bake alone; the next flush puts it back
//   S.settle(it)                         write its px into the bake for good and forget it · it.live = false: take it out
//
// LIMITS. Whole px only. A px edited from outside while art covers it is lost when the art moves on: edit it while the
// art is elsewhere, or on another layer. (Beside the art, where its rect is empty, an edit stays.) No allocation per frame once every block has been visited.

/** @typedef {{ albedo: Uint8Array, aux: Uint8Array, w?: number, h?: number, width?: number, height?: number, x?: number,
 *   y?: number, name?: string }} LayerLike   a PixelBuf (bakeScene's buffers[name]) or a BakedLayer
 * @typedef {{ w: number, h: number, albedo: Uint8Array, aux: Uint8Array }} ArtLike   a PixelBuf / createSprite
 * @typedef {{ A: Int32Array, U: Int32Array, M: Uint16Array | null, w: number, h: number, px: number, py: number }} Pic
 *   a painting as 32-bit px (as a Sheet's), and the px of it that is held at the kit's place
 * @typedef {{ A: Int32Array, U: Int32Array, M: Uint16Array | null, W: number, org: number }} Sheet   px to draw on, as 32-bit
 *   words (colour + occluder byte; depth, glow, normal; material): a block being composed, or the layer itself
 * @typedef {{ changed: () => boolean, commit: (box: Int32Array) => void, draw: (T: Sheet, x0: number, y0: number, x1: number, y1: number) => void }} ItemOpts
 * @typedef {{ A: Uint8Array, U: Uint8Array, M: Uint8Array | null, M2: Uint16Array | null, W: number, H: number, items: Item[], stale: boolean,
 *   add: (o: ItemOpts) => Item, flush: () => number, lift: () => void, settle: (it: Item) => void, upload: (r: any, name: string) => number,
 *   note: (x: number, y: number, w: number, h: number) => void }} Stage */

/** how a px of the art meets the px that is there: the nearer or equal depth wins · always · only where nothing is */
export const M_Z = 0, M_OVER = 1, M_UNDER = 2;

/** a block is 32 px a side */
const SH = 5, BS = 1 << SH, BM = BS - 1, BN = BS * BS;
/** how many things lie on a px, when the last of them has just left and its bare px is not back yet */
const GONE = 0xffff;
/** rectangles that wait for the renderer: at most PEND; the first few go as they are, of more two are joined when that hands
 *  over fewer than WASTE px for nothing (a call costs about as much as so many px); at most SOLIDS of them may make the
 *  caster map follow (the renderer rebuilds the whole map from 13 a frame on) */
const PEND = 64, FEW = 4, WASTE = 4096, SOLIDS = 6;

/** @type {WeakMap<Uint8Array, Stage>} */
const STAGES = new WeakMap();

/** the material bytes of a layer or of art (2 per px: id, ao), or null @returns {Uint8Array | null} */
export const matOf = (/** @type {any} */ b, /** @type {number} */ w, /** @type {number} */ h) => (b && b.mat instanceof Uint8Array && b.mat.length >= w * h * 2 ? b.mat : null);

/** px bytes as 32-bit words (a view; bytes that do not start at a multiple of 4 are copied) */
const words = (/** @type {Uint8Array} */ a, /** @type {number} */ n) => (a.byteOffset % 4 === 0 ? new Int32Array(a.buffer, a.byteOffset, n) : new Int32Array(a.slice(0, n * 4).buffer));
/** material bytes as 16-bit words */
const halves = (/** @type {Uint8Array | null} */ a, /** @type {number} */ n) => (!a ? null : a.byteOffset % 2 === 0 ? new Uint16Array(a.buffer, a.byteOffset, n) : new Uint16Array(a.slice(0, n * 2).buffer));

/**
 * A painting ready to be drawn: its px as 32-bit words that share its memory (what is painted on it later shows the next
 * time it is drawn), and the px it is held at.
 * @param {ArtLike} art @param {number} px @param {number} py @returns {Pic}
 */
export function picOf(art, px, py) {
  const w = art.w | 0, h = art.h | 0, n = w * h;
  return { A: words(art.albedo, n), U: words(art.aux, n), M: halves(matOf(art, w, h), n), w, h, px, py };
}

/** The same painting cut to the px it fills, in memory of its own (art that is empty: 0 x 0). @param {Pic} P @returns {Pic} */
export function cutPic(P) {
  const { U, w, h } = P;
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    if ((U[i] & 255) === 0) continue;
    if (x < x0) x0 = x; if (x >= x1) x1 = x + 1; if (y < y0) y0 = y; y1 = y + 1;
  }
  if (x1 === 0) x0 = y0 = 0;
  const cw = x1 - x0, ch = y1 - y0;
  const cut = (/** @type {any} */ a) => { const c = new a.constructor(cw * ch); for (let y = 0; y < ch; y++) c.set(a.subarray((y0 + y) * w + x0, (y0 + y) * w + x1), y * cw); return c; };
  return { A: cut(P.A), U: cut(U), M: P.M && cut(P.M), w: cw, h: ch, px: P.px - x0, py: P.py - y0 };
}

/** the normal of a mirrored px: its x byte turned about 128 */
const mirrored = (/** @type {number} */ u) => { const n = (u >>> 16) & 255; return (u & 0xff00ffff) | ((n === 0 ? 255 : 256 - n) << 16); };

/**
 * Draw one px of art (word s of P) on word d of a sheet. mode: M_Z, M_OVER, M_UNDER · zb: a depth byte for every px
 * (0: the art's own) · flip: the px is drawn mirrored.
 * @param {Sheet} T @param {number} d @param {Pic} P @param {number} s @param {number} mode @param {number} zb @param {boolean} flip
 */
export function px(T, d, P, s, mode, zb, flip) {
  let u = P.U[s];
  const sz = u & 255;
  if (sz === 0) return;
  const z = zb > 0 ? zb : sz, dz = T.U[d] & 255;
  if (dz !== 0 && (mode === M_UNDER || (mode === M_Z && dz < z))) return;
  if (zb > 0) u = (u & ~255) | zb;
  T.A[d] = P.A[s]; T.U[d] = flip ? mirrored(u) : u;
  if (T.M !== null) T.M[d] = P.M !== null ? P.M[s] : 0;
}

/**
 * Draw a run of n px: from word s of the art on (ds: 1 along a row, -1 mirrored, its width down a column) to word d of
 * the sheet on (dd: 1, or T.W down a column). The rest as px().
 * @param {Sheet} T @param {number} d @param {number} dd @param {number} n @param {Pic} P @param {number} s @param {number} ds
 * @param {number} mode @param {number} zb @param {boolean} flip
 */
export function span(T, d, dd, n, P, s, ds, mode, zb, flip) {
  const A = T.A, U = T.U, M = T.M, sA = P.A, sU = P.U, sM = P.M;
  for (; n > 0; n--, d += dd, s += ds) {
    let u = sU[s];
    const sz = u & 255;
    if (sz === 0) continue;
    const z = zb > 0 ? zb : sz, dz = U[d] & 255;
    if (dz !== 0 && (mode === M_UNDER || (mode === M_Z && dz < z))) continue;
    if (zb > 0) u = (u & ~255) | zb;
    A[d] = sA[s]; U[d] = flip ? mirrored(u) : u;
    if (M !== null) M[d] = sM !== null ? sM[s] : 0;
  }
}

/** one moving thing on a stage (one shape for all of them, so the calls below stay fast) */
class Item {
  /** @param {ItemOpts} o */
  constructor(o) {
    /** the layer px it holds, x0, y0, x1, y1 (ends open, cut to the layer) */
    this.box = new Int32Array(4);
    /** is it in the layer now · should it be */
    this.on = false; this.live = true;
    this.changed = o.changed; this.commit = o.commit; this.draw = o.draw;
  }
}

/** The stage of one layer buffer, shared by every painted kit of that layer. @param {LayerLike} layer @returns {Stage} */
export function stageOf(layer) {
  const A = layer && layer.albedo, U = layer && layer.aux, W = layer ? (layer.w ?? layer.width ?? 0) | 0 : 0, H = layer ? (layer.h ?? layer.height ?? 0) | 0 : 0;
  if (!(A instanceof Uint8Array) || !(U instanceof Uint8Array) || W <= 0 || H <= 0 || A.length < W * H * 4) {
    throw new Error('painted: `layer` needs { albedo, aux, w, h } (a PixelBuf: bakeScene().buffers[name], or a BakedLayer)');
  }
  const had = STAGES.get(A);
  if (had) return had;
  if (A.byteOffset % 4 || U.byteOffset % 4) throw new Error('painted: the arrays of `layer` must start at a multiple of 4 bytes (a PixelBuf\'s do)');
  const A4 = words(A, W * H), U4 = words(U, W * H), BW = (W + BM) >> SH, NB = BW * ((H + BM) >> SH);
  /** @type {Item[]} */ const items = [];
  // per block something lies on: the bare px under it { a, u, m }, what was written there last { la, lu }, how many things lie on
  // each px { n }, on how many px of it any does { on }. A block nothing lies on any more goes to `spare`, so what travels far does
  // not keep its whole track. (Written last and bare the same: no art covers that px, a rect only reaches over it. What stands in the
  // layer instead by now somebody else has painted, a brook that flows by: that is the bare px from then on)
  /** @typedef {{ a: Int32Array, u: Int32Array, la: Int32Array, lu: Int32Array, m: Uint16Array | null, n: Uint16Array, on: number }} Block */
  /** @type {Array<Block | null>} */ const store = new Array(NB).fill(null);
  /** @type {Block[]} */ const spare = [];
  // the blocks to write anew (`list`, nd of them), the part of each (x0, y0, x1, y1 inside it) and the things that lie there:
  // a chain per block through (what, next), in the order they were made
  const list = new Int32Array(NB), part = new Uint8Array(NB * 4), dirty = new Uint8Array(NB), head = new Int32Array(NB), tail = new Int32Array(NB);
  let nd = 0, what = new Int32Array(256), next = new Int32Array(256);
  // the sheet a block is composed on, and per block the part of it that then differed (as `part`), a solid's px among it
  /** @type {Sheet} */ const tile = { A: new Int32Array(BN), U: new Int32Array(BN), M: null, W: BS, org: 0 };
  const tM = new Uint16Array(BN), diff = new Uint8Array(NB * 4), hard = new Uint8Array(NB);
  // the rectangles this flush touched (4 numbers each) · those that wait for the renderer: x0, y0, x1, y1, 1 = a solid changed in it
  let touched = new Int32Array(256), nt = 0;
  const pend = new Int32Array(PEND * 5);
  let np = 0;

  /** the layer's material words now (null: it has none); a layer may get them after the stage was made */
  const mats = () => { const M = matOf(layer, W, H); if (M !== S.M) { S.M = M; S.M2 = halves(M, W * H); } };

  /** a thing now lies on these px (on), or has left them: the bare px are kept when the first one comes */
  const tally = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {boolean} */ on) => {
    if (x1 <= x0 || y1 <= y0) return;
    const M = S.M2;
    for (let by = y0 >> SH; by << SH < y1; by++) for (let bx = x0 >> SH; bx << SH < x1; bx++) {
      const k = by * BW + bx, ox = bx << SH, oy = by << SH, u0 = Math.max(0, x0 - ox), n = Math.min(BS, x1 - ox) - u0, v1 = Math.min(BS, y1 - oy);
      const K = store[k] ?? (store[k] = spare.pop() ?? { a: new Int32Array(BN), u: new Int32Array(BN), la: new Int32Array(BN), lu: new Int32Array(BN), m: null, n: new Uint16Array(BN), on: 0 });
      const N = K.n, a = K.a, u = K.u, la = K.la, lu = K.lu, m = M === null ? null : (K.m ??= new Uint16Array(BN));   // (px kept before the layer had materials had none)
      for (let v = Math.max(0, y0 - oy); v < v1; v++) {
        let i = (v << SH) + u0, l = (oy + v) * W + ox + u0;
        const e = i + n;
        if (!on) { for (; i < e; i++) { const c = N[i]; N[i] = c === 1 ? GONE : c - 1; } continue; }
        for (; i < e; i++, l++) {
          const c = N[i];
          if (c === 0) { a[i] = la[i] = A4[l]; u[i] = lu[i] = U4[l]; if (M !== null && m !== null) m[i] = M[l]; N[i] = 1; K.on++; } else N[i] = c === GONE ? 1 : c + 1;
        }
      }
    }
  };
  /** what lies in box (x0 … y1) and not in the box (hx0 … hy1), a strip or two for a thing that moved by a px: taken, or left and written anew */
  const rest = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ hx0, /** @type {number} */ hy0, /** @type {number} */ hx1, /** @type {number} */ hy1, /** @type {boolean} */ on) => {
    const one = on ? take : leave;
    if (hx0 >= x1 || hx1 <= x0 || hy0 >= y1 || hy1 <= y0 || hx1 <= hx0 || hy1 <= hy0) { one(x0, y0, x1, y1); return; }
    const a = Math.max(y0, hy0), b = Math.min(y1, hy1);
    one(x0, y0, x1, a); one(x0, b, x1, y1);
    one(x0, a, hx0, b); one(hx1, a, x1, b);
  };
  const take = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) => tally(x0, y0, x1, y1, true);
  const leave = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) => { tally(x0, y0, x1, y1, false); mark(x0, y0, x1, y1); };
  /** these px are written anew by paint() */
  const mark = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) => {
    if (x1 <= x0 || y1 <= y0) return;
    if (nt + 4 > touched.length) { const g = new Int32Array(nt * 2); g.set(touched); touched = g; }
    touched[nt++] = x0; touched[nt++] = y0; touched[nt++] = x1; touched[nt++] = y1;
    for (let by = y0 >> SH; by << SH < y1; by++) for (let bx = x0 >> SH; bx << SH < x1; bx++) {
      const k = by * BW + bx, q = k * 4, ox = bx << SH, oy = by << SH, a = Math.max(0, x0 - ox), b = Math.max(0, y0 - oy), c = Math.min(BS, x1 - ox), d = Math.min(BS, y1 - oy);
      if (dirty[k] === 0) { dirty[k] = 1; list[nd++] = k; head[k] = -1; part[q] = a; part[q + 1] = b; part[q + 2] = c; part[q + 3] = d; continue; }
      if (a < part[q]) part[q] = a; if (b < part[q + 1]) part[q + 1] = b; if (c > part[q + 2]) part[q + 2] = c; if (d > part[q + 3]) part[q + 3] = d;
    }
  };

  /** the px of a rectangle changed (`solid`: 1 when a px that was or is a solid did): it waits for upload() */
  const note = (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ solid) => {
    if (x1 <= x0 || y1 <= y0) return;
    for (let q = 0; q < np * 5; q += 5) if (x0 >= pend[q] && y0 >= pend[q + 1] && x1 <= pend[q + 2] && y1 <= pend[q + 3] && solid <= pend[q + 4]) return;
    if (np >= FEW) {
      // into the waiting one it fits best; a full list takes it wherever that costs least
      let at = -1, least = WASTE;
      for (let pass = 0; pass < 2 && at < 0 && (pass === 0 || np === PEND); pass++) {
        if (pass) least = Infinity;
        for (let i = 0, q = 0; i < np; i++, q += 5) {
          if (!pass && pend[q + 4] !== solid) continue;
          const w = waste(q, x0, y0, x1, y1);
          if (w < least) { least = w; at = q; }
        }
      }
      if (at >= 0) { join(at, x0, y0, x1, y1, solid); return; }
    }
    const q = np++ * 5;
    pend[q] = x0; pend[q + 1] = y0; pend[q + 2] = x1; pend[q + 3] = y1; pend[q + 4] = solid;
  };
  /** px handed over for nothing when the rectangle joins the one waiting at q */
  const waste = (/** @type {number} */ q, /** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) =>
    (Math.max(pend[q + 2], x1) - Math.min(pend[q], x0)) * (Math.max(pend[q + 3], y1) - Math.min(pend[q + 1], y0)) - (pend[q + 2] - pend[q]) * (pend[q + 3] - pend[q + 1]) - (x1 - x0) * (y1 - y0);
  const join = (/** @type {number} */ q, /** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ solid) => {
    if (x0 < pend[q]) pend[q] = x0; if (y0 < pend[q + 1]) pend[q + 1] = y0; if (x1 > pend[q + 2]) pend[q + 2] = x1; if (y1 > pend[q + 3]) pend[q + 3] = y1;
    pend[q + 4] |= solid;
  };
  /** join waiting rectangles, the best pair first, while a pair saves something or too many solid ones wait */
  const joinAll = () => {
    for (;;) {
      let a = -1, b = -1, least = Infinity, solids = 0;
      for (let i = 0; i < np; i++) solids += pend[i * 5 + 4];
      for (let i = 1, q = 5; i < np; i++, q += 5) for (let p = 0; p < q; p += 5) {
        if (pend[p + 4] !== pend[q + 4]) continue;
        const w = waste(p, pend[q], pend[q + 1], pend[q + 2], pend[q + 3]);
        if (w < least && (w < WASTE || (pend[q + 4] === 1 && solids > SOLIDS))) { least = w; a = p; b = q; }
      }
      if (a < 0) return;
      join(a, pend[b], pend[b + 1], pend[b + 2], pend[b + 3], pend[b + 4]);
      pend.copyWithin(b, --np * 5, np * 5 + 5);
    }
  };

  /** compose the marked part of every marked block anew, and write what differs into the layer */
  const paint = () => {
    // which things lie in the marked parts, block by block, in the order they were made
    let ne = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i], b = it.box, x0 = b[0], y0 = b[1], x1 = b[2], y1 = b[3];
      if (!it.on || x1 <= x0 || y1 <= y0) continue;
      for (let by = y0 >> SH; by << SH < y1; by++) for (let bx = x0 >> SH; bx << SH < x1; bx++) {
        const k = by * BW + bx, q = k * 4, ox = bx << SH, oy = by << SH;
        if (dirty[k] === 0 || ox + part[q] >= x1 || ox + part[q + 2] <= x0 || oy + part[q + 1] >= y1 || oy + part[q + 3] <= y0) continue;
        if (ne === what.length) { const g = new Int32Array(ne * 2), h = new Int32Array(ne * 2); g.set(what); h.set(next); what = g; next = h; }
        what[ne] = i; next[ne] = -1;
        if (head[k] < 0) head[k] = ne; else next[tail[k]] = ne;
        tail[k] = ne++;
      }
    }
    const M = S.M2, tA = tile.A, tU = tile.U;
    tile.M = M === null ? null : tM;
    for (let j = 0; j < nd; j++) {
      const k = list[j], q = k * 4, bx = k % BW, ox = bx << SH, oy = ((k - bx) / BW) << SH, u0 = part[q], v0 = part[q + 1], u1 = part[q + 2], v1 = part[q + 3], n = u1 - u0;
      const K = /** @type {any} */ (store[k]), N = K.n, a = K.a, u = K.u, la = K.la, lu = K.lu, m = M === null ? null : (K.m ??= new Uint16Array(BN));
      dirty[k] = 0;
      for (let v = v0; v < v1; v++) {                            // the bare px: kept where something lies on them, else the layer's
        let i = (v << SH) + u0, l = (oy + v) * W + ox + u0;
        for (const e = i + n; i < e; i++, l++) {
          const c = N[i];
          if (c === 0) { tA[i] = A4[l]; tU[i] = U4[l]; if (M !== null) tM[i] = M[l]; continue; }
          const wa = A4[l], wu = U4[l];
          if ((wa !== la[i] || wu !== lu[i]) && la[i] === a[i] && lu[i] === u[i]) { a[i] = wa; u[i] = wu; if (M !== null) m[i] = M[l]; }      // (somebody else's, beside the art)
          tA[i] = a[i]; tU[i] = u[i]; if (M !== null) tM[i] = m[i];
          if (c === GONE) { N[i] = 0; K.on--; }
        }
      }
      if (K.on === 0) { spare.push(K); store[k] = null; }
      const X0 = ox + u0, Y0 = oy + v0, X1 = ox + u1, Y1 = oy + v1;
      tile.org = -(oy * BS + ox);
      for (let e = head[k]; e >= 0; e = next[e]) {
        const it = items[what[e]], b = it.box;
        it.draw(tile, X0 > b[0] ? X0 : b[0], Y0 > b[1] ? Y0 : b[1], X1 < b[2] ? X1 : b[2], Y1 < b[3] ? Y1 : b[3]);
      }
      let x0 = BS, x1 = 0, y0 = BS, y1 = 0, solid = 0;           // what changed, and is it a solid
      for (let v = v0; v < v1; v++) {
        let i = (v << SH) + u0, l = (oy + v) * W + ox + u0, first = -1, last = 0;
        for (const e = i + n; i < e; i++, l++) {
          const na = tA[i], nu = tU[i], wa = A4[l], da = na ^ wa, du = nu ^ U4[l], dm = M !== null ? tM[i] ^ M[l] : 0;
          la[i] = na; lu[i] = nu;
          if ((da | du | dm) === 0) continue;
          if (first < 0) first = i & BM;
          last = i & BM;
          // a solid is told by its occluder byte, its depth and the "casts" of its material: colour and normals are no matter
          if ((na | wa) < 0 && ((da & 0xff000000) | (du & 255) | (dm & 255)) !== 0) solid = 1;
          A4[l] = na; U4[l] = nu; if (M !== null) M[l] = tM[i];
        }
        if (first < 0) continue;
        if (v < y0) y0 = v; y1 = v + 1; if (first < x0) x0 = first; if (last >= x1) x1 = last + 1;
      }
      diff[q] = x0; diff[q + 1] = y0; diff[q + 2] = x1; diff[q + 3] = y1; hard[k] = solid;
    }
    nd = 0;
    // the rectangles that were touched, each cut to what differs in it
    for (let t = 0; t < nt; t += 4) {
      const X0 = touched[t], Y0 = touched[t + 1], X1 = touched[t + 2], Y1 = touched[t + 3];
      let x0 = W, y0 = H, x1 = 0, y1 = 0, solid = 0;
      for (let by = Y0 >> SH; by << SH < Y1; by++) for (let bx = X0 >> SH; bx << SH < X1; bx++) {
        const k = by * BW + bx, q = k * 4, ox = bx << SH, oy = by << SH;
        const a = Math.max(X0, ox + diff[q]), b = Math.max(Y0, oy + diff[q + 1]), c = Math.min(X1, ox + diff[q + 2]), d = Math.min(Y1, oy + diff[q + 3]);
        if (c <= a || d <= b) continue;
        if (a < x0) x0 = a; if (b < y0) y0 = b; if (c > x1) x1 = c; if (d > y1) y1 = d; solid |= hard[k];
      }
      note(x0, y0, x1, y1, solid);
    }
    nt = 0;
  };

  /** @type {Stage} */
  const S = {
    A, U, W, H, items,
    /** the layer's material bytes and the same as 16-bit words, or null */
    M: null, M2: null,
    /** set it when a thing may want to be written anew: flush() looks at them all, once */
    stale: false,
    /** Put a thing on the stage, over all that is there. */
    add(o) { const it = new Item(o); items.push(it); S.stale = true; return it; },
    /** Bring the layer's arrays up to date. Returns the number of things that were written elsewhere or anew. */
    flush() {
      if (!S.stale) return 0;
      S.stale = false; mats();
      let n = 0, left = false;
      for (let i = 0; i < items.length; i++) {
        const it = items[i], b = it.box, was = it.on, is = it.live;
        if (was === is && !(is && it.changed())) continue;
        const x0 = b[0], y0 = b[1], x1 = b[2], y1 = b[3];
        if (is) {
          it.commit(b);
          if (b[0] < 0) b[0] = 0; if (b[1] < 0) b[1] = 0; if (b[2] > W) b[2] = W; if (b[3] > H) b[3] = H;
          if (was) { rest(b[0], b[1], b[2], b[3], x0, y0, x1, y1, true); rest(x0, y0, x1, y1, b[0], b[1], b[2], b[3], false); } else take(b[0], b[1], b[2], b[3]);
          mark(b[0], b[1], b[2], b[3]);
        } else { leave(x0, y0, x1, y1); left = true; }
        it.on = is; n++;
      }
      if (nd) paint();
      if (left) for (let i = items.length - 1; i >= 0; i--) if (!items[i].live) items.splice(i, 1);
      return n;
    },
    /**
     * Take everything off the layer, so that its arrays hold the bake alone; the next flush() puts it back. For a kit that
     * must READ the bake (art lifted out of it) or change it.
     */
    lift() {
      mats();
      for (let i = 0; i < items.length; i++) {
        const b = items[i].box;
        if (items[i].on) { leave(b[0], b[1], b[2], b[3]); items[i].on = false; S.stale = true; }
      }
      if (nd) paint();
    },
    /** Its px as they are now become part of the bake (what lies on it or under it is put back over them); it is forgotten. */
    settle(it) {
      const k = items.indexOf(it), b = it.box;
      if (k < 0) return;
      S.lift();
      it.commit(b);
      const x0 = Math.max(0, b[0]), y0 = Math.max(0, b[1]), x1 = Math.min(W, b[2]), y1 = Math.min(H, b[3]);
      if (x1 > x0 && y1 > y0) { it.draw({ A: A4, U: U4, M: S.M2, W, org: 0 }, x0, y0, x1, y1); note(x0, y0, x1, y1, 1); }
      items.splice(k, 1); it.live = false;
      S.stale = true; S.flush();
    },
    /** The px of a rectangle were changed by hand (art lifted out of the bake, a hole healed): hand them over too. */
    note(x, y, w, h) { note(Math.max(0, x), Math.max(0, y), Math.min(W, x + w), Math.min(H, y + h), 1); },
    /** Hand the renderer the rectangles that changed since the last call; returns how many. */
    upload(r, name) {
      if (np === 0 || !r || typeof r.updateLayerRect !== 'function') return 0;
      if (np > FEW) joinAll();
      const n = np;
      for (let i = 0, q = 0; i < n; i++, q += 5) r.updateLayerRect(name, pend[q], pend[q + 1], pend[q + 2] - pend[q], pend[q + 3] - pend[q + 1], pend[q + 4] === 1);
      np = 0;
      return n;
    },
  };
  mats();
  STAGES.set(A, S);
  return S;
}
