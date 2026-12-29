// @ts-check
// fxkit/fracture — a wall, a vase, whatever you painted cracks, comes apart in pieces of its own px and lies as rubble you can stand on.
//
//   const wall = life.add(createFracture({ layer: play, renderer: r, tilemap: map }));   // after bakeScene
//   wall.smash(300, 180, 28, 160, -20, 3);                 // a boulder: tiles break at the centre and crack at the rim
//   map.damageTile(tx, ty);  map.breakTile(tx, ty);        // the game's own damage shows too
//   world.addGround(wall);                                 // actors stand on the rubble (hero.stepUp = 4: walk over it)
//   createCollider({ tilemap: map, heightfields: [wall] }) // and so do particles, weather, pours
//
// The tilemap (8 px a tile) decides WHAT breaks (damageTile, breakTile, breakHits); once a tick this kit shows it:
//   STRUCK   cracks spread from the blow, more with every strike. They only show: a wall that was worn down falls in lumps
//   BROKEN   the px of the tiles that go in one tick leave the layer in lumps with a dark edge, and in chips where a blow
//            lands. None ever covers a tile that still stands
//   FLYING   whole px and quarter turns, drawn on the GPU (r.addLiveLayer). Every px keeps its colour, depth, glow and
//            material, its normal turns with it, and it casts a shadow. No two pieces ever share a px, nor a piece and a
//            solid: they push, stack and roll off edges
//   LANDED   a piece at rest is written back into the layer and is solid; when its ground goes it falls again. A lump that
//            lands faster than `tough` bursts into its blocks, a block into chips
//   CUT OFF  tiles that lose their last hold on solid ground hang for `hang` seconds, then come down too (from the
//            side: leaning the way of the last blow). A block painted floating stays up
//
// ANY PAINTED THING  "Wall" is only the word used here. Give it a tilemap of its own, BREAKABLE where it is painted, and
// as `support` what it stands on, hangs from or sits in: that stays whole, holds it where they touch and stops the
// pieces. All else painted in its tiles goes with it.
//   const own = createTilemap(parseGrid(rows, { x: [TILE.BREAKABLE, 1] }));             // rows from world 0, 0
//   life.add(createFracture({ layer: play, renderer: r, tilemap: own, support: col }));  // col: the table, the floor
//
// SIDE OR FRONT  By default the wall is a cut seen from the side: stones in the middle of a standing wall have no way out.
// `front: [y0, y1]` is a wall seen from the front (a house, a cliff): lumps come off toward the viewer, fall past what still
// stands and heap up on the ground between those two lines, world y, the lower the nearer. They may lie over standing tiles.
//
// OPTIONS  layer       the baked play layer (parallax 1) with the wall's px: a BakedLayer, or a PixelBuf + `name`. Its CPU
//                      arrays must be kept (setLayers `keep`)
//          renderer    draws and re-uploads. Left out: the first life.lights(r) or sync(r) brings it; none = arrays only
//          x, y, w, h  the rectangle pieces can fly and lie in, world px; also picks the tiles. What leaves it is gone.
//                      (every BREAKABLE tile, 180 px to each side, 120 above, down to the layer's end)
//          support     what holds it and is not in its tilemap, anything with solidAt(x, y); asked when a tile breaks (none)
//          collider    what stops the pieces, anything with solidAt(x, y) (the tilemap, and `support`)
//          size        [5, 13 .. 20] px across: chips, and lumps (a big wall falls in bigger ones)
//          pieces      (x, y) => a number per block, world px: createMasonry(...).at(x, y).id. Cracks run along the joints,
//                      and a lump is as many whole blocks as make its size
//          crack       colour of cracks and edges (the darkest one in the wall's art)
//          gravity 520 px/s²  ·  bounce 0.25, share of the speed kept  ·  tough 300 px/s, Infinity: pieces never burst
//          keep        1: share of the pieces that stay as rubble; the others are dust when they land (0.4 in a tunnel
//                      the player has to pass)
//          hang        0.35 s; false = what is cut off stays up
//          overhang    3 px: painted px just outside a tile (a ledge, grass) go with the nearest breakable tile
//          under       a buffer like the layer: the px to show where the wall was (none: the layers behind it)
//          occupied    (x, y, w, h) => boolean: no piece turns solid there yet (world.occupied: nobody is walled in)
//          material    id reported to actors that stand on the rubble (the wall's own)
//          dust        1: amount, 0 = none. Grains have the colours of the wall, opaque and lit. With a fluid no powder flies
//          ps          particle pool for the dust (its own, 700 grains, drawn by draw()). A pool you give is drawn by you,
//                      with drawInto's `solid` style
//          fluid       a mass in moving air in front (lobes/air.js, `z: 0.39`): a cloud where tiles break and big pieces land
//          behind      a second one (default z, `solids: { solidAt: () => false }`): a curtain of dust that rises
//                      where it broke and in its holes. Light colours set off dark pieces
//          onCrack(x, y, tiles) · onBreak(x, y, px) · onLand(x, y, speed, px): sound and shake; at most one of each per
//                      tick, the hardest landing
//          seed        0
//
// Without createLife: wall.update(1 / 60) each tick after the damage, wall.draw(r.batch, null, 1) each frame.
//
// LOOPS  In createLife({ loop }) nothing breaks. createStitch steps the wall; mend it before the end:
//   stitch.add(wall, (u) => { if (u === 90) wall.smash(...); if (u === 60 * T - 45) wall.mend(0.5); wall.update(1 / 60); });
// save(u8) / load(u8) copy the whole state, tiles included: a rewind.
//
// LIMITS  Play plane only. Pieces fall: no floor seen from above. One layer: what hangs on the wall in another layer stays.
// While something breaks the px of the rectangle belong to the kit: no createPainted or createMatter over the wall. Pieces
// do not push actors. The rectangle costs 20 bytes a px in memory and 10 on the GPU: one kit per wall, not one per level.

import { hash2 } from '../core/rng.js';
import { scaleOf } from '../core/scale.js';
import { lightness } from '../core/math.js';
import { stitchPick } from '../core/stitch.js';
import { takes } from '../core/options.js';
import { Z } from '../gfx/depth.js';
import { makeStyle } from '../gfx/batch.js';
import { OCC_CAST } from '../gfx/pixelbuf.js';
import { createProgram, createTexture } from '../gfx/gl.js';
import { createParticles } from '../particles.js';
import { TILE } from '../world/grid.js';
import { instSeed, layerNameOf, CLOOP } from '../live/core.js';

const { BREAKABLE, SOLID, CRUMBLE, SLOPE_L, SLOPE_R } = TILE;
/** a wall px: the piece it went with (0 = it is still in the wall, LOST = it went as dust), and a bit for a crack over it */
const IDS = 0x7fff, LOST = 0x7fff, CRACK = 0x8000;
/** what a piece does */
const HELD = 1, MOVING = 2, REST = 3;
/** the counters in the state: pieces in the air, pieces at rest, the next piece's number, ticks a mend has left and takes,
 *  ticks until a landing may raise the next cloud, the way the last blow went (-1, 1) */
const ACT = 0, LAIN = 1, NEXT = 2, MEND = 3, MENDS = 4, PUFF = 5, LEAN = 6, HEAD = 7;
/** a crack lies this many depth bytes behind the face */
const DEEP = 3;
const TONES = 12, RECTS = 8, NP_CLOUD = 80;                 // (px of a piece that raises a cloud where it lands at 60 px/s)
const DUST = makeStyle({ z: (Z.ACTOR + Z.SURFACE) / 2, occ: 0, emis: 0, emisGI: null, shade: 'flat', outline: null, mat: 0 });      // (every field: a style is sticky)

/** @typedef {{ solidAt: (x: number, y: number) => boolean }} Solid
 * @typedef {{ albedo: Uint8Array, aux: Uint8Array, mat?: Uint8Array | null, name?: string, x?: number, y?: number,
 *   w?: number, h?: number, width?: number, height?: number, parallax?: ArrayLike<number> }} WallLayer
 * @typedef {{ X: Int16Array, Y: Int16Array, SX: Int16Array, SY: Int16Array, SW: Int16Array, SH: Int16Array, Q: Uint8Array,
 *   ST: Uint8Array, DZ: Uint8Array, laid: Uint16Array, pid: Uint16Array }} View   the pieces as drawn: the live ones, or a saved
 *   tail. laid: the ones at rest in the order they came to rest */

const FRACTURE_OPTIONS = takes('createFracture', 'layer name tilemap renderer x y w h support collider size pieces crack gravity bounce tough front keep hang overhang under occupied material '
  + 'dust ps fluid behind onCrack onBreak onLand seed unit');

/**
 * @param {{ layer: WallLayer, name?: string, tilemap: import('../phys/tilemap.js').Tilemap, renderer?: any,
 *   x?: number, y?: number, w?: number, h?: number, support?: Solid | null, collider?: Solid | null, size?: [number, number],
 *   pieces?: (x: number, y: number) => number, crack?: number, gravity?: number, bounce?: number, tough?: number,
 *   front?: [number, number] | null, keep?: number, hang?: number | false, overhang?: number, under?: WallLayer | null,
 *   occupied?: (x: number, y: number, w: number, h: number) => boolean, material?: number, dust?: number,
 *   ps?: import('../particles.js').Particles | null, fluid?: { splat: Function, solids?: Function } | null,
 *   behind?: { splat: Function, solids?: Function } | null,
 *   onCrack?: (x: number, y: number, tiles: number) => void, onBreak?: (x: number, y: number, px: number) => void,
 *   onLand?: (x: number, y: number, speed: number, px: number) => void, seed?: number, unit?: any }} o   (header: OPTIONS)
 */
export function createFracture(o) {
  FRACTURE_OPTIONS(o);
  const S = scaleOf(o.unit), layer = o.layer, tm = o.tilemap, T = tm.tileSize, name = layerNameOf('createFracture', o);
  const LW = (layer.width ?? layer.w ?? 0) | 0, LH = (layer.height ?? layer.h ?? 0) | 0, lx = (layer.x ?? 0) | 0, ly = (layer.y ?? 0) | 0;
  if (layer.parallax && (layer.parallax[0] !== 1 || layer.parallax[1] !== 1)) throw new Error(`createFracture: layer "${name}" is not on the play plane (parallax 1): its tiles are world px`);
  const rect = o.w !== undefined && o.h !== undefined, X0 = o.x ?? 0, Y0 = o.y ?? 0;

  // ---- the tiles, and the rectangle everything happens in (region px = layer px - (gx, gy) = world px - (wx, wy))
  /** @type {number[]} */ const found = [];
  let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
  for (let ty = 0; ty < tm.h; ty++) for (let tx = 0; tx < tm.w; tx++) {
    const x = tx * T, y = ty * T;
    if (tm.room.kinds[ty * tm.w + tx] !== BREAKABLE || x < lx || y < ly || x + T > lx + LW || y + T > ly + LH) continue;
    if (rect && (x < X0 || y < Y0 || x + T > X0 + /** @type {number} */ (o.w) || y + T > Y0 + /** @type {number} */ (o.h))) continue;
    found.push(tx, ty);
    bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x + T); by1 = Math.max(by1, y + T);
  }
  const NT = found.length >> 1, TX = new Int16Array(NT), TY = new Int16Array(NT);
  if (!NT) throw new Error(`createFracture: no BREAKABLE tile of the tilemap lies on layer "${name}"${rect ? ' inside the rectangle' : ''}`);
  for (let t = 0; t < NT; t++) { TX[t] = found[t * 2]; TY[t] = found[t * 2 + 1]; }
  const gx = Math.max(0, Math.round(rect ? X0 : bx0 - S.px(180)) - lx), gy = Math.max(0, Math.round(rect ? Y0 : by0 - S.px(120)) - ly);
  const W = Math.min(LW, Math.round(rect ? X0 + /** @type {number} */ (o.w) : bx1 + S.px(180)) - lx) - gx;
  const H = (rect ? Math.min(LH, Math.round(Y0 + /** @type {number} */ (o.h)) - ly) : LH) - gy, N = W * H, wx = gx + lx, wy = gy + ly;
  if (N > 1 << 22) throw new Error(`createFracture: ${W} x ${H} px is too much for one wall; give x, y, w, h and make one kit per wall`);

  // ---- the art as it was painted, a word per px: albedo r g b occluder, aux z emissive nx ny, material id ao
  const words = (/** @type {Uint8Array} */ a) => new Int32Array(a.buffer, a.byteOffset, LW * LH);
  const pairs = (/** @type {Uint8Array | null | undefined} */ a) => (a instanceof Uint8Array ? new Uint16Array(a.buffer, a.byteOffset, LW * LH) : null);
  const A = words(layer.albedo), U = words(layer.aux), M = pairs(layer.mat), BA = o.under ? words(o.under.albedo) : null, BU = o.under ? words(o.under.aux) : null, BM = o.under ? pairs(o.under.mat) : null;
  const A0 = new Int32Array(N), U0 = new Int32Array(N), M0 = M ? new Uint16Array(N) : null;
  for (let y = 0; y < H; y++) {
    const l = (gy + y) * LW + gx;
    A0.set(A.subarray(l, l + W), y * W); U0.set(U.subarray(l, l + W), y * W);
    if (M && M0) M0.set(M.subarray(l, l + W), y * W);
  }

  // ---- whose px: own = tile + 1. A px outside the tiles goes with the nearest one, unless firm ground is as near. What
  // is solid in `support` is no part of the thing, not even inside its tiles; and then nothing lies past the tilemap's edge
  const support = o.support ?? null;
  const outside = (/** @type {number} */ tx, /** @type {number} */ ty) => support !== null && (tx < 0 || ty < 0 || tx >= tm.w || ty >= tm.h);
  const own = new Uint16Array(N), deep = new Uint8Array(NT), over = Math.max(0, Math.round(o.overhang ?? S.px(3)));
  const firm = (/** @type {number} */ x, /** @type {number} */ y) => {
    if (support !== null && support.solidAt(x, y)) return true;
    const tx = Math.floor(x / T), ty = Math.floor(y / T);
    return !outside(tx, ty) && tm.solidAt(x, y) && tm.kind(tx, ty) !== BREAKABLE;
  };
  const rooted = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ d) => {
    for (let i = 0; i <= d; i++) if (firm(x - i, y) || firm(x + i, y) || firm(x, y - i) || firm(x, y + i)) return true;
    return false;
  };
  for (let d = 0; d <= over; d++) for (let t = 0; t < NT; t++) {
    const x0 = TX[t] * T - wx, y0 = TY[t] * T - wy;
    for (let y = Math.max(0, y0 - d); y < Math.min(H, y0 + T + d); y++) for (let x = Math.max(0, x0 - d); x < Math.min(W, x0 + T + d); x++) {
      const p = y * W + x, z = U0[p] & 255;
      if (z === 0 || own[p] || (support !== null && support.solidAt(wx + x, wy + y)) || (d > 0 && (z > deep[t] + 2 || rooted(wx + x, wy + y, d)))) continue;
      own[p] = t + 1;
      if (d === 0 && z > deep[t]) deep[t] = z;
    }
  }
  let nWall = 0;
  for (let p = 0; p < N; p++) if (own[p]) nWall++;
  const wall = new Int32Array(nWall), queue = new Int32Array(nWall + 1);
  for (let p = 0, k = 0; p < N; p++) if (own[p]) wall[k++] = p;
  /** where it touches `support`: its tile and the world px beside it, three numbers each @type {number[]} */
  const touch = [];
  if (support !== null) for (let i = 0; i < nWall; i++) for (let k = 0; k < 4; k++) {
    const x = wx + (wall[i] % W) + (k === 0 ? 1 : k === 1 ? -1 : 0), y = wy + Math.floor(wall[i] / W) + (k === 2 ? 1 : k === 3 ? -1 : 0);
    if (support.solidAt(x, y)) touch.push(own[wall[i]] - 1, x, y);
  }
  /** the wall px joined to p (it first) for which ok(q) holds, into `queue`; take(q) must make ok(q) false. How many */
  function flood(/** @type {number} */ p, /** @type {(q: number) => boolean} */ ok, /** @type {(q: number) => void} */ take) {
    let n = 1;
    queue[0] = p; take(p);
    for (let i = 0; i < n; i++) {
      const q = queue[i], x = q % W;
      if (x > 0 && own[q - 1] && ok(q - 1)) { take(q - 1); queue[n++] = q - 1; }
      if (x < W - 1 && own[q + 1] && ok(q + 1)) { take(q + 1); queue[n++] = q + 1; }
      if (q >= W && own[q - W] && ok(q - W)) { take(q - W); queue[n++] = q - W; }
      if (q < N - W && own[q + W] && ok(q + W)) { take(q + W); queue[n++] = q + W; }
    }
    return n;
  }

  // ---- the lines it parts on: small cells (cell[p], 1 …), each in a block (parent: `pieces`, or cells of 13 px), and
  // blocks in lumps (lump[f], for each small cell). What comes off is lumps; a small cell is CRUSHED, a piece by itself,
  // near a blow. FINE only shows its lines as cracks: a wall that was worn down still comes off in lumps
  const FINE = 2, CRUSHED = 3;
  const seed = instSeed(bx0, by0, o.seed ?? 0), near = Math.max(3, S.len(o.size ? o.size[0] : 5));
  // (a big wall comes down in bigger lumps than a small one)
  const wide = Math.max(near, o.size ? S.len(o.size[1]) : Math.max(S.len(13), Math.min(S.len(20), Math.sqrt(nWall) / 5))), mids = o.size ? wide : Math.max(near, S.len(13));
  /** the seed of a jittered grid of pitch g that is nearest to a place, as one whole number */
  const nearest = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ g, /** @type {number} */ s) => {
    const cx = Math.floor(x / g), cy = Math.floor(y / g);
    let best = Infinity, id = 0;
    for (let b = cy - 1; b <= cy + 1; b++) for (let a = cx - 1; a <= cx + 1; a++) {
      const dx = (a + 0.1 + 0.8 * hash2(a, b, s)) * g - x, dy = (b + 0.1 + 0.8 * hash2(a, b, s + 1)) * g - y, d = dx * dx + dy * dy;
      if (d < best) { best = d; id = (a & 0xffff) * 65536 + (b & 0xffff); }
    }
    return id;
  };
  const cell = new Uint16Array(N);
  /** fill `cell`; the middle of every cell (x, y at 2 f), and which bigger one it is part of (what this needs on the way is
   *  dropped with it) */
  function divide() {
    const raw = new Float64Array(N), block = o.pieces ? new Uint16Array(N) : null, mid = [0, 0], up = [0];
    let n = 0, at = 0;
    if (o.pieces && block) {
      for (let k = 0; k < nWall; k++) raw[wall[k]] = o.pieces(wx + (wall[k] % W), wy + ((wall[k] / W) | 0));
      for (let k = 0; k < nWall; k++) if (!block[wall[k]]) { n++; at = raw[wall[k]]; flood(wall[k], (q) => !block[q] && raw[q] === at, (q) => { block[q] = n; }); }
    }
    for (let k = 0; k < nWall; k++) { const p = wall[k]; raw[p] = nearest(wx + (p % W), wy + ((p / W) | 0), near, seed) + (block ? block[p] * 2 ** 33 : 0); }
    /** @type {Map<number, number>} */ const parents = new Map();
    n = 0;
    for (let k = 0; k < nWall; k++) {
      if (cell[wall[k]]) continue;
      at = raw[wall[k]]; n++;
      const m = flood(wall[k], (q) => !cell[q] && raw[q] === at, (q) => { cell[q] = n; });
      let sx = 0, sy = 0;
      for (let i = 0; i < m; i++) { sx += queue[i] % W; sy += (queue[i] / W) | 0; }
      mid.push(sx / m, sy / m);
      const id = block ? block[wall[k]] : nearest(wx + sx / m, wy + sy / m, mids, seed + 5);
      let u = parents.get(id);
      if (u === undefined) parents.set(id, u = parents.size + 1);
      up.push(u);
    }
    // the middle of every block: seen from the front nothing shows where a tile ends, so a stone goes or stays as a whole,
    // with the tile its middle is in; and the blocks whose middles lie together are a lump
    const c = new Float64Array((parents.size + 1) * 3), home = new Uint16Array(parents.size + 1), lumps = new Map(), of = new Int32Array(parents.size + 1);
    for (let k = 0; k < nWall; k++) { const p = wall[k], u = up[cell[p]] * 3; c[u] += p % W; c[u + 1] += (p / W) | 0; c[u + 2]++; }
    for (let u = 1; u <= parents.size; u++) {
      const x = c[u * 3] / c[u * 3 + 2], y = c[u * 3 + 1] / c[u * 3 + 2], id = block || wide > mids ? nearest(wx + x, wy + y, wide, seed + 9) : u;
      home[u] = own[Math.round(y) * W + Math.round(x)];
      if (!lumps.has(id)) lumps.set(id, lumps.size + 1);
      of[u] = n + lumps.get(id);
    }
    if (o.front) for (let k = 0; k < nWall; k++) { const p = wall[k], h = home[up[cell[p]]]; if (h) own[p] = h; }
    return { cells: n, CM: new Float32Array(mid), parent: new Uint16Array(up), lump: Int32Array.from(up, (u) => of[u]) };
  }
  const { cells, CM, parent, lump } = divide();

  // ---- the colours of the art: the dust's, and the darkest one for the cracks
  /** @type {Map<number, number>} */ const tones = new Map();
  for (let k = 0; k < nWall; k++) { const c = A0[wall[k]] & 0xffffff; tones.set(c, (tones.get(c) ?? 0) + 1); }
  const rgb = (/** @type {number} */ w) => ((w & 255) << 16) | (w & 0xff00) | ((w >> 16) & 255);            // a word's px as 0xRRGGBB, and back
  const ranked = [...tones].sort((a, b) => b[1] - a[1] || a[0] - b[0]), top = ranked.slice(0, TONES).map((c) => rgb(c[0]));
  const darkest = ranked.reduce((a, b) => (lightness(rgb(b[0])) < lightness(rgb(a[0])) ? b : a), ranked[0] ?? [0, 0])[0];
  const crackW = o.crack !== undefined ? rgb(o.crack) : darkest;
  // powder is paler than the stone it comes from: the lightest colour that is more than a speck; the darkest ones (joints)
  // only count for a piece that has nothing else
  const light = top.map(lightness), dim = Math.max(...light) > Math.min(...light) + 0.1 ? Math.min(...light) + 0.1 : -1;
  let pale = 0;
  for (let i = 0; i < top.length; i++) if (ranked[i][1] > nWall * 0.03 && light[i] > light[pale]) pale = i;
  /** @type {Map<number, number>} */ const toneOf = new Map();
  for (const [c] of ranked) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < top.length; i++) { const e = (((c & 255) - ((top[i] >> 16) & 255)) ** 2) + ((((c >> 8) & 255) - ((top[i] >> 8) & 255)) ** 2) + ((((c >> 16) & 255) - (top[i] & 255)) ** 2); if (e < bd) { bd = e; best = i; } }
    toneOf.set(c, best);
  }
  const tone = new Uint8Array(N);
  for (let k = 0; k < nWall; k++) tone[wall[k]] = /** @type {number} */ (toneOf.get(A0[wall[k]] & 0xffffff));

  // ---- the state, in one buffer: save() and load() are copies
  const least = Math.max(3, Math.round(5 * S.k * S.k)), C = Math.min(LOST, Math.ceil(nWall / least) + 1, cells * 3 + 64);
  const DRAWN = C * 17 + nWall * 2;                          // bytes of what drawing needs
  const MEM = new ArrayBuffer((HEAD * 4 + C * 24 + W * 4 + C * 28 + NT * 2 + nWall * 2 + DRAWN + C * 5 + cells + 1 + NT * 3 + 3) & ~3), BYTES = new Uint8Array(MEM);
  let off = 0;
  const f32 = (n = C) => { const a = new Float32Array(MEM, off, n); off += n * 4; return a; };
  const i16 = (n = C) => { const a = new Int16Array(MEM, off, n); off += n * 2; return a; };
  const u8 = (n = C) => { const a = new Uint8Array(MEM, off, n); off += n; return a; };
  const HD = new Int32Array(MEM, 0, HEAD);
  off = HEAD * 4;
  // speed, the part of a px not moved yet, quarter turns a second, the part of one not turned yet
  const VX = f32(), VY = f32(), FX = f32(), FY = f32(), SP = f32(), AN = f32();
  // seen from the front: how high the rubble is heaped over each column
  const heap = f32(W);
  // place of its box; its box in the wall as painted; px; middle x 2; ticks it still hangs, then ticks it has lain;
  // ticks since it last moved; the line of the ground it falls to, seen from the front
  const X = i16(), Y = i16(), SX = i16(), SY = i16(), SW = i16(), SH = i16(), NP = i16(), MX = i16(), MY = i16(), HOLD = i16(), STILL = i16(), LINE = i16();
  const u16 = (/** @type {number} */ n) => { const a = new Uint16Array(MEM, off, n); off += n * 2; return a; };
  const act = u16(C), laid = u16(C), fall = i16(NT), PW = u16(nWall), OLD = u8(DRAWN);           // OLD: the picture a mend takes away
  const Q = u8(), ST = u8(), DZ = u8(), TONE = u8(), GLOW = u8(), on = u8(cells + 1), gone = u8(NT), stage = u8(NT), cut = u8(NT);
  // derived from it: whose each wall px is now, and which piece is on each px of the rectangle
  const pid = new Uint16Array(N), occ = new Uint16Array(N), touched = new Uint8Array(N);
  /** @type {View} */ const LIVE = { X, Y, SX, SY, SW, SH, Q, ST, DZ, laid, pid };
  for (let f = 1; f <= cells; f++) { const h = hash2(parent[f], 0x33, seed); on[f] = h < 0.04 ? CRUSHED : h < 0.2 ? FINE : 0; }      // (some break small anywhere)
  const on0 = on.slice();

  // what stops the pieces. With `support` the collider need not have the thing's own tiles: what still stands of it stops
  // them px by px, so they fall past the empty corners of a round thing
  const met = o.collider ?? (support === null ? tm : { solidAt: firm }), occupied = o.occupied ?? null;
  const ground = /** @type {Solid} */ (support === null ? met : {
    solidAt(x, y) {
      if (met.solidAt(x, y)) return true;
      const cx = Math.floor(x) - wx, cy = Math.floor(y) - wy, p = cy * W + cx;
      return cx >= 0 && cy >= 0 && cx < W && cy < H && own[p] !== 0 && (pid[p] & IDS) === 0;
    },
  });
  const G = S.len(o.gravity ?? 520), REB = o.bounce ?? 0.25, TOUGH = S.len(o.tough ?? 300), SOFT = S.len(64), FAST = S.len(420), side0 = S.len(9);
  const keep = o.keep ?? 1, hang = o.hang === false ? -1 : Math.max(1, Math.round((o.hang ?? 0.35) * 60)), WAVE = S.len(900) / 60;
  /** seen from the front: the line of the ground at the wall, and how far it reaches toward the viewer */
  const front = o.front ? [Math.round(o.front[0]) - wy, Math.max(1, Math.round(o.front[1] - o.front[0]))] : null;
  // scratch: steps left in this tick, is it held up (always 1 at rest)
  const RX = new Int16Array(C), RY = new Int16Array(C), low = new Uint8Array(C);
  const mate = new Uint8Array(C), pack = new Uint16Array(C), LY = new Int32Array(5), SUP = new Int32Array(3), hist = new Int32Array(TONES), fresh = new Int16Array(NT), reached = new Uint8Array(NT);
  /** the blow of this tick: x, y, vx, vy, power, reach, is there one */
  const BL = new Float64Array(7);
  /** the hardest landing of this tick: x, y, speed, px; and the speed of the one being looked at */
  const HIT = new Float64Array(4), IN = new Float64Array(1);
  const rects = new Int32Array(RECTS * 4), stat = new Float32Array(2);
  let nRects = 0, version = -1, removed = false, moved = false, loose = false, quiet = false, stale = false, flat = false, told = false;

  // ---- px
  /** how piece i lies at quarter q: its width, height, first wall px, and the step in the wall per column and per row */
  function lay(/** @type {View} */ V, /** @type {number} */ i, /** @type {number} */ q) {
    const sw = V.SW[i], sh = V.SH[i], s = V.SY[i] * W + V.SX[i], e = (sh - 1) * W;
    LY[0] = q & 1 ? sh : sw; LY[1] = q & 1 ? sw : sh;
    if (q === 0) { LY[2] = s; LY[3] = 1; LY[4] = W; }
    else if (q === 1) { LY[2] = s + e; LY[3] = -W; LY[4] = 1; }
    else if (q === 2) { LY[2] = s + e + sw - 1; LY[3] = -1; LY[4] = -W; }
    else { LY[2] = s + sw - 1; LY[3] = W; LY[4] = -1; }
  }
  /** aux word with its normal turned by q quarters, clockwise on screen (live/painted.js turnArt, to the byte) */
  function turnN(/** @type {number} */ u, /** @type {number} */ q) {
    const nx = ((u >> 16) & 255) - 128, ny = (u >>> 24) - 128;
    if (q === 0 || (nx === 0 && ny === 0)) return u;
    const a = q === 1 ? -ny : q === 2 ? -nx : ny, b = q === 1 ? nx : q === 2 ? -ny : -nx;
    return (u & 0xffff) | (Math.max(1, Math.min(255, a + 128)) << 16) | (Math.max(1, Math.min(255, b + 128)) << 24);
  }
  /** the look of a wall px under a crack */
  const crackA = (/** @type {number} */ a) => (a & ~0xffffff) | crackW;
  const crackU = (/** @type {number} */ u) => (u & ~0xffff) | Math.min(254, (u & 255) + DEEP);
  /** the albedo word of a piece: solid px (occluder 128 and up: the sign) become a form caster, which throws a shadow and
   *  does not stand in it itself; a slab would come down black */
  const looseA = (/** @type {number} */ a) => (a < 0 ? (a & 0xffffff) | (OCC_CAST << 24) : a);
  /** write a px of the layer as it is without rubble: the wall where it stands, what is behind where it is gone */
  function bare(/** @type {number} */ p, /** @type {Uint16Array} */ ids) {
    if (quiet) { stale = true; return; }
    const l = (gy + ((p / W) | 0)) * LW + gx + (p % W), m = own[p] ? ids[p] : 0;
    if (m & IDS) { A[l] = BA ? BA[l] : 0; U[l] = BU ? BU[l] : 0; if (M) M[l] = BM ? BM[l] : 0; return; }
    A[l] = m ? crackA(A0[p]) : A0[p]; U[l] = m ? crackU(U0[p]) : U0[p];
    if (M && M0) M[l] = M0[p];
  }
  /**
   * Write piece i into a buffer like the layer, a px only where nothing nearer is (as every paint does).
   * @param {View} V @param {number} i @param {Int32Array} TA @param {Int32Array} TU @param {Uint16Array | null} TM
   * @param {number} part 0 = all of it, 1 = its px under `lim` in the order of a hand-over, 2 = the others @param {number} lim
   */
  function paint(V, i, TA, TU, TM, part, lim) {
    const q = V.Q[i], x0 = V.X[i], y0 = V.Y[i], dz = V.DZ[i], ids = V.pid;
    lay(V, i, q);
    const w = LY[0], h = LY[1], du = LY[3], dv = LY[4], mine = TA === A;
    for (let v = 0, r = LY[2]; v < h; v++, r += dv) for (let u = 0, p = r, x = x0; u < w; u++, x++, p += du) {
      const m = ids[p], y = y0 + v;
      if ((m & IDS) !== i || x < 0 || y < 0 || x >= W || y >= H) continue;
      if (part !== 0 && (/** @type {Uint8Array} */ (order)[y * W + x] < lim) !== (part === 1)) continue;
      const l = (gy + y) * LW + gx + x, z = TU[l] & 255, uw = (m & CRACK ? crackU(U0[p]) : U0[p]) - dz;
      if (z !== 0 && z < (uw & 255)) continue;
      TA[l] = looseA(m & CRACK ? crackA(A0[p]) : A0[p]); TU[l] = turnN(uw, q);
      if (TM) TM[l] = M0 ? M0[p] : 0;
      if (mine) touched[y * W + x] = 1;
    }
  }
  /** a rectangle of the layer changed (region px; x1, y1 exclusive): near ones are joined, there are at most RECTS */
  function mark(/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) {
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(W, x1); y1 = Math.min(H, y1);
    if (x1 <= x0 || y1 <= y0) return;
    let k = nRects;
    for (let i = 0; i < nRects && k === nRects; i++) if (x0 <= rects[i * 4 + 2] + 4 && x1 >= rects[i * 4] - 4 && y0 <= rects[i * 4 + 3] + 4 && y1 >= rects[i * 4 + 1] - 4) k = i;
    if (k === RECTS) k = RECTS - 1;
    const r = k * 4;
    if (k === nRects) { nRects++; rects[r] = x0; rects[r + 1] = y0; rects[r + 2] = x1; rects[r + 3] = y1; return; }
    rects[r] = Math.min(rects[r], x0); rects[r + 1] = Math.min(rects[r + 1], y0); rects[r + 2] = Math.max(rects[r + 2], x1); rects[r + 3] = Math.max(rects[r + 3], y1);
  }
  /** the rectangle of piece i as it lies @param {number} i */
  const markPiece = (/** @type {number} */ i) => { const s = Q[i] & 1; mark(X[i], Y[i], X[i] + (s ? SH[i] : SW[i]), Y[i] + (s ? SW[i] : SH[i])); };

  // ---- pieces on the grid: `occ` says which piece is on a px, so no two ever share one
  /** what is in the way of piece i at (x, y) in quarter q: 0 nothing, -1 something that stays, else a piece (its mates
   *  do not count: they go with it) */
  function blocked(/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ q) {
    lay(LIVE, i, q);
    const w = LY[0], h = LY[1], du = LY[3], dv = LY[4];
    let hit = 0;
    for (let v = 0, r = LY[2]; v < h; v++, r += dv) for (let u = 0, p = r; u < w; u++, p += du) {
      if ((pid[p] & IDS) !== i) continue;
      const cx = x + u, cy = y + v;
      if (cx >= 0 && cy >= 0 && cx < W && cy < H) {
        const j = occ[cy * W + cx];
        if (j === i || (j !== 0 && mate[j])) continue;
        if (j !== 0) { if (ST[j] === REST) return -1; hit = j; continue; }
      }
      if (ground.solidAt(wx + cx, wy + cy)) return -1;
    }
    return hit;
  }
  /** what holds piece i up, into SUP: first and last column that touch something that is held up itself (two pieces hooked
   *  into each other hold nothing), and 1 when some of that is ground or rubble */
  function beneath(/** @type {number} */ i) {
    lay(LIVE, i, Q[i]);
    const w = LY[0], h = LY[1], du = LY[3], dv = LY[4], x = X[i], y = Y[i] + 1;
    let a = w, b = -1, f = 0;
    for (let v = 0, r = LY[2]; v < h; v++, r += dv) for (let u = 0, p = r; u < w; u++, p += du) {
      if ((pid[p] & IDS) !== i) continue;
      const cx = x + u, cy = y + v, j = cx >= 0 && cy >= 0 && cx < W && cy < H ? occ[cy * W + cx] : 0;
      if (j === i || (j === 0 ? !ground.solidAt(wx + cx, wy + cy) : ST[j] === HELD ? ST[i] === REST : !low[j])) continue;
      if (j === 0 || ST[j] === REST) f = 1;
      if (u < a) a = u;
      if (u > b) b = u;
    }
    SUP[0] = a; SUP[1] = b; SUP[2] = f;
    return b >= 0;
  }
  /** seen from the front: is there rubble right under piece i when its box starts at row y? */
  function propped(/** @type {number} */ i, /** @type {number} */ y) {
    lay(LIVE, i, Q[i]);
    const w = LY[0], du = LY[3], dv = LY[4], x = X[i];
    for (let v = LY[1] - 1, n = 0; v >= 0; v--) for (let u = 0, p = LY[2] + v * dv; u < w; u++, p += du) {
      const cx = x + u, cy = y + v + 1;
      if ((pid[p] & IDS) === i && cx >= 0 && cy >= 0 && cx < W && cy < H && occ[cy * W + cx] !== 0 && ++n > 1) return true;
    }
    return false;
  }
  /** put number n (its own, or 0) on every px piece i covers */
  function stamp(/** @type {number} */ i, /** @type {number} */ n) {
    lay(LIVE, i, Q[i]);
    const w = LY[0], h = LY[1], du = LY[3], dv = LY[4], x = X[i], y = Y[i];
    for (let v = 0, r = LY[2]; v < h; v++, r += dv) for (let u = 0, p = r; u < w; u++, p += du) {
      if ((pid[p] & IDS) === i && x + u >= 0 && y + v >= 0 && x + u < W && y + v < H) occ[(y + v) * W + x + u] = n;
    }
  }
  function put(/** @type {number} */ i, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ q) {
    stamp(i, 0);
    stat[0] += Math.abs(x - X[i]) + Math.abs(y - Y[i]);
    X[i] = x; Y[i] = y; Q[i] = q; STILL[i] = 0; moved = true;
    stamp(i, i);
  }
  /** a quarter turn about its middle, or standing on the same line, or a little aside: the first that has room */
  function turn(/** @type {number} */ i, /** @type {number} */ d) {
    const q = (Q[i] + d) & 3, s = Q[i] & 1, w0 = s ? SH[i] : SW[i], h0 = s ? SW[i] : SH[i];
    // (the half px of an odd difference goes the other way on the way back: turning to and fro does not walk)
    const x = X[i] + ((w0 - h0 + 1 - (q & 1)) >> 1), y = Y[i] + ((h0 - w0 + 1 - (q & 1)) >> 1), f = Y[i] + h0 - w0;
    if (front) { X[i] = x; Y[i] = STILL[i] ? f : y; Q[i] = q; moved = true; return true; }
    const side = d > 0 ? X[i] + w0 : X[i] - h0;                // fallen over to that side
    for (let k = 0; k < 7; k++) {
      const x1 = k === 2 ? x + d : k === 3 ? x + 2 * d : k === 4 ? x - d : k === 5 ? (x + side) >> 1 : k === 6 ? side : x, y1 = k === 0 ? y : f;
      if (blocked(i, x1, y1, q) === 0) { put(i, x1, y1, q); return true; }
    }
    return false;
  }

  // ---- dust: two kinds per colour, grit that falls and powder that hangs. Opaque, so it is always a colour of the art
  const amount = o.dust ?? 1, ps = amount > 0 ? o.ps ?? createParticles({ capacity: 700, seed: seed ^ 0x5d }) : null, mine = ps !== null && !o.ps;
  /** @type {number[]} */ const grit = [], powder = [];
  if (ps) for (const c of top) {
    grit.push(ps.define({ angle: -90, spread: 150, speed: [S.len(15), S.len(80)], life: [0.3, 0.75], gravity: S.len(430), drag: 1, size: [S.px(2), S.px(1)], colors: [c], alpha: 1, blend: 'solid', collide: 'bounce', bounce: 0.3, friction: 0.5, inherit: 1, area: [S.px(4), S.px(4)] }));
    powder.push(ps.define({ spread: 360, speed: [S.len(3), S.len(26)], life: [0.4, 1.25], gravity: S.len(12), drag: 3, wind: 1, wander: S.len(12), collide: 'stick', size: [S.px(2), S.px(2), S.px(1)], colors: [c], alpha: 1, blend: 'solid', inherit: 1, area: [S.px(11), S.px(7)] }));
  }
  /** what grit bounces on @type {any} */
  const floor = { solidAt: (/** @type {number} */ x, /** @type {number} */ y) => ground.solidAt(x, y) || kit.solidAt(x, y) };
  /** how much powder a piece of m px makes for its size: what comes off whole makes little; and a fluid is powder enough */
  const powdery = (/** @type {number} */ m) => (o.fluid || o.behind ? 0 : m > LUMP ? (LUMP / m) ** 2 : 1), LUMP = 64 * S.k * S.k;
  /** how many grains, and the speed they start with (a float handed to a function is a heap number: they go through here) */
  const GV = new Float64Array(3);
  /** GV[0] grains (a share of one more by chance) of a colour round a place, region px */
  function grains(/** @type {number[]} */ kind, /** @type {number} */ t, /** @type {number} */ x, /** @type {number} */ y) {
    const h = hash2(x, y, HD[NEXT]), m = ps ? Math.floor(GV[0] * amount + h) : 0;
    if (ps && m > 0) ps.burst(kind[kind === powder && h > 0.4 ? pale : t], wx + x, wy + y, m, NaN, GV[1], GV[2]);
  }

  // ---- cracks
  /** the piece a wall px would go with */
  const key = (/** @type {number} */ p) => { const c = cell[p]; return on[c] === CRUSHED ? c : lump[c]; };
  /** the stone it shows as while the wall cracks: finer */
  const face = (/** @type {number} */ p) => { const c = cell[p]; return on[c] ? c : cells + parent[c]; };
  /** does a crack run between a px of stone k and px q? A line of the wall opens as a whole, the likelier the higher GV[0] */
  function parts(/** @type {number} */ q, /** @type {number} */ k) {
    if (!own[q] || (pid[q] & IDS)) return false;
    const n = face(q);
    return n !== k && hash2(Math.min(n, k), Math.max(n, k), seed) < GV[0];
  }
  /**
   * Open the lines in tile t and a little beyond it, fewer the further they are from the blow (or from the tile's middle).
   * frac: the share of the strikes it can take that it has taken
   */
  function crack(/** @type {number} */ t, /** @type {number} */ frac) {
    const B = Math.round(S.len(9) * frac), x0 = TX[t] * T - wx, y0 = TY[t] * T - wy, blow = BL[6] === 1;
    const hx = blow ? BL[0] - wx : x0 + T / 2, hy = blow ? BL[1] - wy : y0 + T / 2, far = S.len(24) + BL[5] * (blow ? 1.2 + frac : 0);
    for (let y = Math.max(0, y0 - B); y < Math.min(H, y0 + T + B); y++) for (let x = Math.max(0, x0 - B); x < Math.min(W, x0 + T + B); x++) {
      const p = y * W + x;
      if (!own[p] || pid[p] !== 0) continue;
      const d = Math.max(x0 - x, x - x0 - T + 1, y0 - y, y - y0 - T + 1, 0), dx = x - hx, dy = y - hy;
      const chance = (0.35 + 0.65 * frac) * (1.15 - Math.sqrt(dx * dx + dy * dy) / far) - (d > 0 ? (0.5 * d) / B : 0), k = face(p);
      // the px left of and above a line: joined corner to corner, so a slanted one is a stair of 2 px runs
      GV[0] = chance;
      let open = (x + 1 < W && parts(p + 1, k)) || (y + 1 < H && parts(p + W, k));
      if (!open && frac >= 1 && d === 0) {                    // some lines gape: they take the px on their other side too
        GV[0] = chance * 0.45;
        open = (x > 0 && parts(p - 1, k)) || (y > 0 && parts(p - W, k));
      }
      if (open) { pid[p] = CRACK; bare(p, pid); }
    }
    mark(x0 - B, y0 - B, x0 + T + B, y0 + T + B);
    dirtyIds = true;
  }
  /** a share of the small cells of a struck tile show their lines as well, so that cracks run through big stones */
  function splinter(/** @type {number} */ t, /** @type {number} */ share) {
    for (let f = 1; f <= cells; f++) {
      const x = CM[f * 2] + wx - TX[t] * T, y = CM[f * 2 + 1] + wy - TY[t] * T;
      if (x >= 0 && y >= 0 && x < T && y < T && hash2(f, 0x71, seed) < share) on[f] |= FINE;
    }
  }
  /** the small cells within r of a place are CRUSHED, or FINE, from now on (region px) */
  function shatter(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r, how = CRUSHED) {
    for (let f = 1; f <= cells; f++) { const dx = CM[f * 2] - x, dy = CM[f * 2 + 1] - y; if (dx * dx + dy * dy <= r * r) on[f] |= how; }
  }

  // ---- pieces come off
  let kk = 0, id = 0;
  const okWall = (/** @type {number} */ q) => !(pid[q] & IDS) && gone[own[q] - 1] === 1 && key(q) === kk;
  /** what a piece that bursts parts into: a lump into its blocks, a block into its small cells */
  const into = (/** @type {number} */ p) => { const c = cell[p]; return lumpy && on[c] !== CRUSHED ? cells + parent[c] : c; };
  let lumpy = false;
  const okPiece = (/** @type {number} */ q) => (pid[q] & IDS) === kk && into(q) === from;
  const take = (/** @type {number} */ q) => { pid[q] = (pid[q] & CRACK) | id; };
  let from = 0;
  /** is px q another part of the wall? (What lies past its outline is not: a dark line there would frame it) */
  const other = (/** @type {number} */ q) => own[q] > 0 && (pid[q] & IDS) !== id;
  /** the px in `queue` (n) read as one stone: the cracks in it close, and a lump is dark where it broke off the others */
  function rim(/** @type {number} */ n) {
    for (let a = 0; a < n; a++) { const q = queue[a]; pid[q] = n > LUMP && (other(q + 1) || other(q - 1) || other(q + W) || other(q - W)) ? id | CRACK : id; }
  }
  /**
   * The px in `queue` (n) become a piece: its box in the wall, middle, colour. Too few that are more than a joint or a
   * crack, or no number left: dust, and false. @param {number} n
   */
  function born(n) {
    let x0 = W, y0 = H, x1 = 0, y1 = 0, sx = 0, sy = 0, glow = 0, stone = 0;
    hist.fill(0);
    for (let a = 0; a < n; a++) {
      const q = queue[a], x = q % W, y = (q / W) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      sx += x; sy += y; hist[tone[q]]++; glow |= (U0[q] >> 8) & 255;
      if (!(pid[q] & CRACK) && light[tone[q]] > dim) stone++;
    }
    let t = -1;
    for (let a = 0; a < top.length; a++) if (hist[a] > 0 && (t < 0 || (light[a] > dim === light[t] > dim ? hist[a] > hist[t] : light[a] > dim))) t = a;
    mark(x0, y0, x1 + 1, y1 + 1);
    if (stone < least || id === LOST) { for (let a = 0; a < n; a++) pid[queue[a]] |= LOST; TONE[0] = t; return false; }
    HD[NEXT] = id + 1;
    SX[id] = x0; SY[id] = y0; SW[id] = x1 - x0 + 1; SH[id] = y1 - y0 + 1; NP[id] = Math.min(32767, n);
    MX[id] = Math.round((2 * sx) / n) - 2 * x0; MY[id] = Math.round((2 * sy) / n) - 2 * y0;
    TONE[id] = t; GLOW[id] = glow ? 1 : 0; Q[id] = 0; ST[id] = MOVING; STILL[id] = 0; HOLD[id] = 0;
    VX[id] = VY[id] = FX[id] = FY[id] = SP[id] = AN[id] = 0; LINE[id] = 0; DZ[id] = 0;
    act[HD[ACT]++] = id;
    return true;
  }
  const nextId = () => (HD[NEXT] < C ? HD[NEXT] : LOST);

  /**
   * The px of `n` tiles of `fresh` leave the wall in pieces, thrown by the blow; `dropped` = nothing struck them, they
   * lost their hold, and they go from the bottom up
   */
  function comeOff(/** @type {number} */ n, /** @type {boolean} */ dropped) {
    let mx = 0, my = 0, bottom = 0, px = 0;
    for (let a = 0; a < n; a++) { const t = fresh[a]; mx += TX[t] * T + T / 2 - wx; my += TY[t] * T + T / 2 - wy; bottom = Math.max(bottom, TY[t] * T + T - wy); }
    mx /= n; my /= n;
    const blow = BL[6] === 1 && !dropped, hx = blow ? BL[0] - wx : mx, hy = blow ? BL[1] - wy : my, power = blow ? BL[4] : dropped ? 0.06 : 0.3;
    if (!blow && !dropped && n <= 2) shatter(mx, my, T * 0.8);
    if (blow && BL[2] !== 0) HD[LEAN] = BL[2] < 0 ? -1 : 1;
    // what is cut off leans the way of the blow, the more the higher up
    const R = S.len(20) * Math.sqrt(Math.max(0.1, power)), burst = S.len(110) * power, lean = !dropped || front ? 0 : HD[LEAN] || (hash2(n, bottom, seed) < 0.5 ? -1 : 1);
    for (let k = 0; k < nWall; k++) {
      const p = wall[k];
      if (gone[own[p] - 1] === 0 || (pid[p] & IDS)) continue;
      kk = key(p); id = nextId();
      const m = flood(p, okWall, take);
      rim(m);
      const whole = born(m), i = id, x = p % W, y = (p / W) | 0;
      px += m;
      for (let b = 0; b < m; b++) bare(queue[b], pid);
      // which way it is thrown: along the blow, and away from where it struck; far ones and big ones less
      const cx = whole ? SX[i] + SW[i] / 2 : x, cy = whole ? SY[i] + SH[i] / 2 : y, dx = cx - hx, dy = cy - hy, d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = (1 / (1 + (d * d) / (R * R))) * Math.max(0.6, Math.min(1.5, side0 / Math.sqrt(m))), h1 = hash2(x, y, seed + 1) - 0.5, h2 = hash2(x, y, seed + 2);
      const vx = (blow ? BL[2] * 0.5 * f : 0) + (dx / d) * burst * f + h1 * S.len(dropped ? 14 : 34) + lean * (S.len(6) + (bottom - cy) * 0.6), vy = (blow ? BL[3] * 0.5 * f : 0) + (dy / d) * burst * f - h2 * S.len(dropped ? 0 : 40) * Math.min(1, power + 0.2);
      const col = whole ? TONE[i] : TONE[0];
      GV[0] = powdery(m) * m / 16; GV[1] = vx * 0.5; GV[2] = vy * 0.4;
      grains(powder, col, Math.round(cx), Math.round(cy));
      if (!whole) { GV[0] = m / 2; GV[1] = vx; GV[2] = vy; grains(grit, col, x, y); continue; }
      X[i] = SX[i]; Y[i] = SY[i];
      if (front) aim(i, h2 * (0.3 + 0.7 * Math.min(1, f + h1 + 0.5))); else stamp(i, i);
      VX[i] = vx; VY[i] = vy;
      HOLD[i] = dropped ? Math.round((bottom - Y[i] - SH[i]) / S.len(5) + h2 * 5) : Math.round(d / WAVE + h2 * 3);
      if (HOLD[i] > 0) ST[i] = HELD;
      roll(i, h1 < 0 ? -1 : 1);
    }
    dirtyIds = moved = loose = true;
    if (o.fluid) {                                            // a puff at the blow, and up to eight over what broke
      if (o.fluid.solids) o.fluid.solids();                    // (it can move there now)
      if (blow) o.fluid.splat(BL[0], BL[1], T * 1.8, BL[2] * 0.2, BL[3] * 0.2 - S.len(8), 0.6, 0);
      if (!o.behind) for (let a = 0, by = Math.ceil(n / 8); a < n; a += by) o.fluid.splat(TX[fresh[a]] * T + T / 2, TY[fresh[a]] * T + T / 2, T * 1.3, S.len(24) * (hash2(a, n, seed) - 0.5), -S.len(10) * hash2(n, a, seed), 0.35, 0);
    }
    if (o.behind) {                                           // from now on dust rises here (rise), and in the holes between: on one tile in eight, at least one
      let any = false, x0 = tm.w, y0 = tm.h, x1 = 0, y1 = 0;
      for (let a = 0; a < n; a++) { const x = TX[fresh[a]], y = TY[fresh[a]]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      for (let t = 0; t < NT; t++) if (gone[t] && fall[t] === 0 && (TX[t] + 3 * TY[t]) % 8 === 0 && TX[t] >= x0 && TX[t] <= x1 && TY[t] >= y0 && TY[t] <= y1) { fall[t] = -RISE; any = true; }
      if (!any) fall[fresh[n >> 1]] = -RISE;
    }
    if (o.onBreak && px) o.onBreak(Math.round(wx + mx), Math.round(wy + my), px);
  }
  /** the curtain behind the pieces thickens for 0.8 s where a tile broke: discs that overlap, each fed again every eighth tick */
  const RISE = 48, DISC = Math.min(T * 2.4, (bx1 - bx0) / 2, (by1 - by0) / 2);
  function rise(/** @type {number} */ t) {
    const a = RISE + fall[t]++;
    if (!o.behind || a % 8 !== (TX[t] * 5 + TY[t]) % 8) return;
    // (inside the outline, so that it comes out as the wall goes and not round it before)
    const x = Math.max(bx0 + DISC, Math.min(bx1 - DISC, TX[t] * T + T / 2)), y = Math.max(by0 + DISC, Math.min(by1 - DISC, TY[t] * T + T / 2));
    o.behind.splat(x, y, DISC, S.len(16) * (hash2(TX[t], TY[t], seed) - 0.5), -S.len(8), 0.3 + a / RISE, 0);
  }
  /** seen from the front: the line of the ground piece i falls to, 0 at the wall … 1 nearest, and so how near it is drawn */
  function aim(/** @type {number} */ i, /** @type {number} */ d) {
    if (!front) return;
    LINE[i] = front[0] + Math.round(Math.max(0, Math.min(1, d)) * front[1]);
    DZ[i] = 1 + Math.floor(((LINE[i] - front[0]) * 7) / (front[1] + 1));
  }
  /** set how fast piece i turns, by its speed: small ones tumble, big ones only turn when they land */
  function roll(/** @type {number} */ i, /** @type {number} */ way) {
    const s = Math.max(SW[i], SH[i]);
    SP[i] = s > side0 * 1.6 ? 0 : way * Math.min(9, (0.3 * Math.abs(VX[i])) / s + 1);
  }
  /** a big piece that hit the ground at IN[0] comes apart into its small cells, which fly on from where they are */
  function burst(/** @type {number} */ i) {
    const speed = IN[0], sx = SX[i], sy = SY[i], sw = SW[i], sh = SH[i], q = Q[i], x0 = X[i], y0 = Y[i], s = q & 1, mx = x0 + (s ? sh : sw) / 2, vx = VX[i], half = (s ? sh : sw) / 2 || 1;
    let one = true;
    lumpy = false;
    for (let y = sy, c = 0; y < sy + sh && !lumpy; y++) for (let x = sx; x < sx + sw; x++) {
      const p = y * W + x;
      if ((pid[p] & IDS) !== i) continue;
      if (c && cell[p] !== c) one = false;
      if (c && parent[cell[p]] !== parent[c]) { lumpy = true; break; }
      c = cell[p];
    }
    if (one) return false;
    if (!front) stamp(i, 0);
    ST[i] = 0; kk = i;
    for (let y = sy; y < sy + sh; y++) for (let x = sx; x < sx + sw; x++) {
      const p = y * W + x;
      if ((pid[p] & IDS) !== i) continue;
      from = into(p); id = nextId();
      const n = flood(p, okPiece, take);
      rim(n);
      const whole = born(n), j = id;
      // where a box a0.. b0.. of the wall lies when the whole piece is turned
      const a0 = whole ? SX[j] - sx : x - sx, b0 = whole ? SY[j] - sy : y - sy, a1 = whole ? a0 + SW[j] - 1 : a0, b1 = whole ? b0 + SH[j] - 1 : b0;
      const px = x0 + (q === 0 ? a0 : q === 1 ? sh - 1 - b1 : q === 2 ? sw - 1 - a1 : b0), py = y0 + (q === 0 ? b0 : q === 1 ? a0 : q === 2 ? sh - 1 - b1 : sw - 1 - a1);
      const h = hash2(x, y, seed + 7), out = (px + (whole ? SW[j] / 2 : 0) - mx) / half;
      if (!whole) { GV[0] = n / 2; GV[1] = out * speed * 0.4; GV[2] = -speed * 0.2; grains(grit, TONE[0], px, py); continue; }
      X[j] = px; Y[j] = py; Q[j] = q;
      if (front) aim(j, (LINE[i] - front[0] + (h - 0.4) * S.len(9)) / front[1]); else stamp(j, j);
      VX[j] = vx * 0.5 + out * speed * 0.35; VY[j] = -speed * (0.05 + 0.3 * h);
      roll(j, out < 0 ? -1 : 1);
    }
    dirtyIds = true;
    return true;
  }
  /** a landing at IN[0]: dust along the line it lands on; the hardest of the tick is reported */
  function thud(/** @type {number} */ i) {
    const speed = IN[0], s = Q[i] & 1, w = s ? SH[i] : SW[i], x = X[i] + w / 2, y = Y[i] + (s ? SW[i] : SH[i]);
    GV[0] = powdery(NP[i]) * Math.min(8, (speed / S.len(100)) * (NP[i] / 24)); GV[1] = 0; GV[2] = -speed * 0.08;
    grains(powder, TONE[i], Math.round(x), y - 1);
    if (speed * NP[i] > HIT[2] * HIT[3]) { HIT[0] = wx + x; HIT[1] = wy + y; HIT[2] = speed; HIT[3] = NP[i]; }
  }

  /** one of those that do not stay (`keep`)? Then it is dust now */
  function crumbles(/** @type {number} */ i) {
    if (keep >= 1 || hash2(SX[i], SY[i], seed + 11) < keep) return false;
    if (!front) stamp(i, 0);
    GV[0] = NP[i] / 7; GV[1] = VX[i] * 0.4; GV[2] = -S.len(8);
    grains(powder, TONE[i], X[i] + (SW[i] >> 1), Y[i] + (SH[i] >> 1));
    ST[i] = 0; moved = loose = true;
    return true;
  }

  // ---- at rest, and off again
  function settle(/** @type {number} */ i) {
    if (crumbles(i)) return;
    ST[i] = REST; laid[HD[LAIN]++] = i; low[i] = 1;
    if (front) {                                             // the heap grows under it, wider than the piece
      const w = Q[i] & 1 ? SH[i] : SW[i], m = X[i] + w / 2, r = w * 0.5 + S.len(5);
      for (let x = Math.max(0, Math.ceil(m - r)); x < Math.min(W, m + r); x++) heap[x] += ((0.45 * NP[i]) / r) * (1 - Math.abs(x + 0.5 - m) / r);
      for (let k = 0; k < 6; k++) for (let x = 0; x < W - 1; x++) {      // and slips where it is steeper than 1 in 1
        const e = heap[x] - heap[x + 1], f = e > 1 ? (e - 1) / 2 : e < -1 ? (e + 1) / 2 : 0;
        heap[x] -= f; heap[x + 1] += f;
      }
      stamp(i, i);
    }
    if (quiet) stale = true; else paint(LIVE, i, A, U, M, 0, 0);
    markPiece(i);
    moved = true;
  }
  function wake(/** @type {number} */ i) {
    let k = 0;
    while (laid[k] !== i) k++;
    laid.copyWithin(k, k + 1, HD[LAIN]);
    laid[--HD[LAIN]] = 0;
    ST[i] = MOVING; low[i] = 0; act[HD[ACT]++] = i;
    VX[i] = VY[i] = FX[i] = FY[i] = SP[i] = 0; STILL[i] = HOLD[i] = 0;
    lay(LIVE, i, Q[i]);
    for (let y = Math.max(0, Y[i]); y < Math.min(H, Y[i] + LY[1]); y++) for (let x = Math.max(0, X[i]); x < Math.min(W, X[i] + LY[0]); x++) {
      const p = y * W + x;
      if (occ[p] === i) { bare(p, pid); touched[p] = 0; }
    }
    markPiece(i);
    moved = true;
  }

  // ---- one tick of the pieces in the air
  let inWay = 0;
  /**
   * Piece i takes one px along y (1) or x (0), and every piece in its way that has a step left there takes it too.
   * Returns how many moved; 0 = none could, and `inWay` is what stopped them (blocked())
   */
  function push(/** @type {number} */ i, /** @type {number} */ y, /** @type {number} */ way) {
    const R = y ? RY : RX, dx = y ? 0 : way, dy = y ? way : 0;
    let n = 1, stop = 0;
    pack[0] = i; mate[i] = 1;
    for (let a = 0; a < n && stop === 0; a++) {
      const p = pack[a];
      for (let j = blocked(p, X[p] + dx, Y[p] + dy, Q[p]); j !== 0; j = blocked(p, X[p] + dx, Y[p] + dy, Q[p])) {
        if (j < 0 || R[j] * way <= 0) { stop = j; break; }
        mate[j] = 1; pack[n++] = j;
      }
    }
    for (let a = 0; a < n; a++) mate[pack[a]] = 0;
    if (stop !== 0) { inWay = stop; return 0; }
    for (let a = 0; a < n; a++) stamp(pack[a], 0);
    for (let a = 0; a < n; a++) { const p = pack[a]; X[p] += dx; Y[p] += dy; R[p] -= way; STILL[p] = 0; stamp(p, p); }
    stat[0] += n; moved = true;
    return n;
  }
  /** piece i met j (-1: something that stays) going `way` along y (up = 1) or x (0) */
  function meet(/** @type {number} */ i, /** @type {number} */ y, /** @type {number} */ way, /** @type {number} */ j) {
    const V = y ? VY : VX, v = V[i], hard = v * way;
    if (y) { RY[i] = 0; FY[i] = 0; } else { RX[i] = 0; FX[i] = 0; }
    if (j > 0 && ST[j] === HELD) { ST[j] = MOVING; HOLD[j] = 0; low[j] = 0; }      // struck: it lets go now
    // two pieces in the air share their speed; one that lies on the ground is ground to what falls on it
    if (j > 0 && !(y && way > 0 && (low[j] || blocked(j, X[j], Y[j] + 1, Q[j]) < 0))) {
      const rel = v - V[j], m = NP[i] + NP[j];
      if (rel * way > 0) { const u = (NP[i] * v + NP[j] * V[j]) / m; V[i] = u - (0.1 * rel * NP[j]) / m; V[j] = u + (0.1 * rel * NP[i]) / m; }
      return;
    }
    if (!y) { V[i] = -v * REB; SP[i] *= -0.5; return; }
    if (way < 0) { V[i] = -v * REB; return; }
    if (hard <= SOFT) { V[i] = 0; return; }
    IN[0] = hard;
    thud(i);
    if (crumbles(i) || (hard > TOUGH && burst(i))) return;
    V[i] = -v * REB * Math.min(1, side0 / Math.sqrt(NP[i]));
    const vx = VX[i];
    VX[i] = vx * 0.7 + (hash2(X[i], Y[i], i) - 0.5) * hard * 0.6;        // no two stones land alike
    // it rolls on, unless it is a slab that came down flat
    const lies = Q[i] & 1 ? SH[i] > 1.4 * SW[i] : SW[i] > 1.4 * SH[i], d = vx < 0 ? -1 : 1;
    if (Math.abs(vx) > S.len(24) && !lies) { turn(i, d); roll(i, d); } else SP[i] = 0;
  }
  /** seen from the front: nothing is in the way of a piece but the line of the ground it falls to, and the heap there */
  function fallInFront(/** @type {number} */ dt) {
    let n = HD[ACT];
    for (let a = 1; a < n; a++) {                              // the ones that land furthest back are drawn first
      const i = act[a];
      let c = a - 1;
      for (; c >= 0 && LINE[act[c]] > LINE[i]; c--) act[c + 1] = act[c];
      act[c + 1] = i;
    }
    for (let a = 0; a < n; a++) {
      const i = act[a];
      if (ST[i] === HELD) { if (--HOLD[i] > 0) continue; ST[i] = MOVING; }
      const x = FX[i] + VX[i] * dt, vy = Math.min(FAST, VY[i] + G * dt), y = FY[i] + vy * dt, sx = Math.trunc(x), sy = Math.trunc(y);
      if (sx || sy) moved = true;
      stat[0] += Math.abs(sx) + Math.abs(sy);
      X[i] += sx; Y[i] += sy; FX[i] = x - sx; FY[i] = y - sy; VY[i] = vy;
      if (SP[i] !== 0) { AN[i] += SP[i] * dt; if (AN[i] >= 1 || AN[i] <= -1) { turn(i, AN[i] > 0 ? 1 : -1); AN[i] = 0; } }
      const s = Q[i] & 1, h = s ? SW[i] : SH[i], c = Math.max(0, Math.min(W - 1, X[i] + ((s ? SH[i] : SW[i]) >> 1)));
      const back = 1 - (0.85 * (LINE[i] - /** @type {number[]} */ (front)[0])) / /** @type {number[]} */ (front)[1], line = LINE[i] - Math.round(heap[c] * back);
      if (vy < 0 || Y[i] + h < line) { STILL[i] = 0; continue; }
      // from the heap's height down it lies where rubble is right under it, or on its own line of the ground
      const end = Math.min(LINE[i], Y[i] + h);
      let b = Math.min(end, Math.max(line, Y[i] + h - Math.max(0, sy)));
      while (b < end && !propped(i, b - h)) b++;
      if (b === end && b < LINE[i] && !propped(i, b - h)) { STILL[i] = 0; continue; }
      if (Y[i] !== b - h) moved = true;
      Y[i] = b - h; FY[i] = 0;
      if (vy > SOFT) { meet(i, 1, 1, -1); STILL[i] = 0; continue; }
      // on the ground: friction, or down the side of the heap
      const d = S.px(4), lean = (heap[Math.max(0, c - d)] - heap[Math.min(W - 1, c + d)]) * back, f = G * 0.8 * dt, vx = VX[i];
      VY[i] = 0;
      VX[i] = Math.abs(lean) > d ? vx * 0.9 + (lean > 0 ? 1 : -1) * G * 0.3 * dt : vx > f ? vx - f : vx < -f ? vx + f : 0;
      if (Math.abs(VX[i]) < S.len(12)) SP[i] = 0;
      if (Math.abs(VX[i]) < S.len(6)) STILL[i]++; else STILL[i] = Math.max(0, STILL[i] - 1);
      if (STILL[i] === 4 && ++HOLD[i] < 3 && h > 1.6 * (s ? SH[i] : SW[i])) turn(i, i & 1 ? 1 : -1);     // (a splinter does not stay on its end)
      if (STILL[i] > 8) settle(i);
    }
    leave();
  }
  function tick(/** @type {number} */ dt) {
    let n = HD[ACT], far = 0;
    // the lowest first, so that what falls together never waits for itself
    for (let a = 1; a < n; a++) {
      const i = act[a], b = Y[i] + (Q[i] & 1 ? SW[i] : SH[i]);
      let c = a - 1;
      for (; c >= 0; c--) { const j = act[c], e = Y[j] + (Q[j] & 1 ? SW[j] : SH[j]); if (e > b || (e === b && X[j] <= X[i])) break; act[c + 1] = j; }
      act[c + 1] = i;
    }
    for (let a = 0; a < n; a++) {
      const i = act[a];
      RX[i] = RY[i] = 0; low[i] = 0;
      if (ST[i] === HELD) { if (--HOLD[i] > 0) low[i] = 1; else ST[i] = MOVING; }
      if (STILL[i] < 1000) STILL[i]++;
    }
    for (let more = true; more;) {                             // from the ground up: who is held up
      more = false;
      for (let a = 0; a < n; a++) { const i = act[a]; if (!low[i] && VY[i] >= -G * dt && VY[i] <= SOFT && beneath(i)) { low[i] = 1; more = true; } }
    }
    for (let a = 0; a < n; a++) {
      const i = act[a];
      if (ST[i] !== MOVING) continue;
      let vy = Math.min(FAST, VY[i] + G * dt);
      if (low[i] && beneath(i)) {
        // it lies on something. Off its balance it slides that way and rolls over once, else friction holds it
        const q = Q[i], w = q & 1 ? SH[i] : SW[i], h = q & 1 ? SW[i] : SH[i], c = q === 0 ? MX[i] : q === 1 ? 2 * (SH[i] - 1) - MY[i] : q === 2 ? 2 * (SW[i] - 1) - MX[i] : MY[i];
        const slack = 1 + (HOLD[i] >> 4);                      // (half px: the longer it lies the less it takes, or it sways on a point)
        const tip = c < 2 * SUP[0] - slack ? -1 : c > 2 * SUP[1] + slack ? 1 : 0, f = G * 0.8 * dt, vx = VX[i], firmly = SUP[2] === 1;
        vy = 0; FY[i] = 0; SP[i] = 0;
        VX[i] = tip ? vx + tip * G * 0.35 * dt : vx > f ? vx - f : vx < -f ? vx + f : 0;
        HOLD[i]++;                                             // (ticks it has lain: whatever it does, it comes to rest)
        if (STILL[i] === 5 && HOLD[i] < 120) {                 // (nor does a slab stay standing on its end, or get up on it: it slides)
          const d = i & 1 ? 1 : -1;
          if (tip ? w <= 1.6 * h && turn(i, tip) : h > 1.6 * w && (turn(i, d) || turn(i, -d))) HOLD[i] += 60;      // (twice at most: no rocking)
        }
        if (firmly && (STILL[i] >= (tip ? 40 : 12) || HOLD[i] > 180) && !(occupied && occupied(wx + X[i], wy + Y[i], w, h))) { VY[i] = 0; settle(i); continue; }
      }
      VY[i] = vy;
      const x = FX[i] + VX[i] * dt, y = FY[i] + vy * dt, sx = Math.trunc(x), sy = Math.trunc(y);
      RX[i] = sx; RY[i] = sy; FX[i] = x - sx; FY[i] = y - sy;
      far = Math.max(far, Math.abs(sx), Math.abs(sy));
      if (SP[i] !== 0) {
        AN[i] += SP[i] * dt;
        if (AN[i] >= 1 || AN[i] <= -1) { const d = AN[i] > 0 ? 1 : -1; if (!turn(i, d)) SP[i] *= 0.5; AN[i] = 0; }
      }
    }
    // px by px, the longer way first. What is in the way and going there as well is pushed along: a pack moves as one
    for (let busy = far > 0; busy;) {
      busy = false;
      n = HD[ACT];
      for (let a = 0; a < n; a++) {
        const i = act[a];
        if (ST[i] !== MOVING || (RX[i] === 0 && RY[i] === 0)) continue;
        busy = true;
        const y = Math.abs(RY[i]) >= Math.abs(RX[i]) ? 1 : 0, way = (y ? RY[i] : RX[i]) > 0 ? 1 : -1, m = push(i, y, way);
        if (m === 0) meet(i, y, way, inWay);
      }
    }
    // rubble whose ground went, and all that lay on it
    if (loose && HD[LAIN] > 0) {
      n = HD[LAIN];
      for (let k = 0; k < n; k++) low[laid[k]] = 0;
      for (let more = true; more;) {
        more = false;
        for (let k = 0; k < n; k++) { const j = laid[k]; if (!low[j] && beneath(j)) { low[j] = 1; more = true; } }
      }
      for (let k = n - 1; k >= 0; k--) if (!low[laid[k]]) wake(laid[k]);
    }
    leave();
  }
  /** who is still in the air */
  function leave() {
    let n = 0;
    loose = false;
    for (let a = 0; a < HD[ACT]; a++) {
      const i = act[a], s = Q[i] & 1;
      if (ST[i] !== MOVING && ST[i] !== HELD) continue;
      if (X[i] >= W || Y[i] >= H || X[i] + (s ? SH[i] : SW[i]) <= 0) { ST[i] = 0; moved = loose = true; continue; }
      act[n++] = i;
    }
    HD[ACT] = n;
  }

  // ---- what the tilemap says
  const tileAt = new Int32Array(tm.w * tm.h).fill(-1);
  for (let t = 0; t < NT; t++) tileAt[TY[t] * tm.w + TX[t]] = t;
  const stands = (/** @type {number} */ t) => tm.kind(TX[t], TY[t]) === BREAKABLE;
  /** the standing tiles that hang on something firm, through each other: into `reached` */
  function reach() {
    let n = 0;
    reached.fill(0);
    for (let t = 0; t < NT; t++) {
      if (!stands(t)) continue;
      for (let k = 0; k < 4; k++) {
        const x = TX[t] + (k === 0 ? 1 : k === 1 ? -1 : 0), y = TY[t] + (k === 2 ? 1 : k === 3 ? -1 : 0), c = tm.kind(x, y);
        if ((c === SOLID || c === CRUMBLE || c === SLOPE_L || c === SLOPE_R) && !outside(x, y)) { reached[t] = 1; fresh[n++] = t; break; }
      }
    }
    if (support !== null) for (let a = 0; a < touch.length; a += 3) {
      const t = touch[a];
      if (!reached[t] && stands(t) && support.solidAt(touch[a + 1], touch[a + 2])) { reached[t] = 1; fresh[n++] = t; }
    }
    for (let a = 0; a < n; a++) for (let k = 0; k < 4; k++) {
      const x = TX[fresh[a]] + (k === 0 ? 1 : k === 1 ? -1 : 0), y = TY[fresh[a]] + (k === 2 ? 1 : k === 3 ? -1 : 0);
      const t = x < 0 || y < 0 || x >= tm.w || y >= tm.h ? -1 : tileAt[y * tm.w + x];
      if (t >= 0 && !reached[t] && stands(t)) { reached[t] = 1; fresh[n++] = t; }
    }
  }
  reach();
  const held = reached.slice();                               // the ones that did when the wall was whole
  /** look at every tile once after the tilemap changed: new breaks, new strikes, tiles that are back */
  function look() {
    version = tm.version;
    let back = false, struck = 0, sx = 0, sy = 0, n = 0;
    for (let t = 0; t < NT; t++) {
      const s = stands(t);
      if (s ? gone[t] || tm.breakStage(TX[t], TY[t]) < stage[t] : false) back = true;
    }
    if (back) whole();
    if (BL[6] === 1) shatter(BL[0] - wx, BL[1] - wy, BL[5]);
    for (let t = 0; t < NT; t++) {
      if (gone[t] || !stands(t)) continue;
      const h = tm.breakStage(TX[t], TY[t]);
      if (h <= stage[t]) continue;
      stage[t] = h; struck++; sx += TX[t] * T + T / 2; sy += TY[t] * T + T / 2;
      const frac = Math.min(1, h / Math.max(1, (tm.breakHits ?? 3) - 1));
      if (BL[6] !== 1) shatter(TX[t] * T + T / 2 - wx, TY[t] * T + T / 2 - wy, T * 0.6, FINE); else splinter(t, 0.45 * frac);
      crack(t, frac);
    }
    if (struck) {
      const x = BL[6] === 1 ? BL[0] : sx / struck, y = BL[6] === 1 ? BL[1] : sy / struck;
      GV[0] = 2 + Math.min(struck, 10); GV[1] = BL[6] === 1 ? -BL[2] * 0.2 : 0; GV[2] = 0;
      grains(grit, pale, Math.round(x - wx), Math.round(y - wy));
      if (o.onCrack) o.onCrack(Math.round(x), Math.round(y), struck);
    }
    for (let pass = 0; pass < 2; pass++) {
      n = 0;
      for (let t = 0; t < NT; t++) if (!gone[t] && !stands(t) && cut[t] === pass) fresh[n++] = t;
      for (let a = 0; a < n; a++) { gone[fresh[a]] = 1; fall[fresh[a]] = 0; }
      if (n) { comeOff(n, pass === 1); struck = -1; }
    }
    if (struck === -1 && hang >= 0) {
      reach();
      for (let t = 0; t < NT; t++) if (held[t] && !reached[t] && !fall[t] && stands(t)) { fall[t] = hang; crack(t, 0.6); }
    }
    loose = true;                                             // the ground under some rubble may be gone
  }
  /** the state of a wall as the tilemap has it now, with nothing in the air and nothing on the ground */
  function clear() {
    HD.fill(0); HD[NEXT] = 1;
    heap.fill(0); laid.fill(0); ST.fill(0); low.fill(0); pid.fill(0); occ.fill(0); fall.fill(0); cut.fill(0); on.set(on0);
    for (let t = 0; t < NT; t++) { gone[t] = stands(t) ? 0 : 1; stage[t] = 0; }
    for (let k = 0; k < nWall; k++) if (gone[own[wall[k]] - 1]) pid[wall[k]] = LOST;
    dirtyIds = moved = true;
  }
  function whole() { clear(); compose(null, 0); }

  // ---- the whole picture at once: for a rewind, a mend and the hand-over of a loop
  /** each px's place 0..63 in the order it changes hands in (stitchPick), for the pattern TURN @type {Uint8Array | null} */
  let order = null;
  const TURN = new Int32Array(2);
  function orderBy(/** @type {number} */ step, /** @type {number} */ turn0) {
    if (order && TURN[0] === step && TURN[1] === turn0) return;
    order = order || new Uint8Array(N); TURN[0] = step; TURN[1] = turn0;
    for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) order[p] = (stitchPick(gx + x, gy + y, step, turn0) * 64) | 0;
  }
  /** a saved drawing as a View */
  function open(/** @type {Uint8Array} */ u) {
    if (!TAIL.pid.length) TAIL.pid = new Uint16Array(N);
    for (let i = 0; i < DRAWN; i++) DRB[i] = u[i];
    for (let k = 0; k < nWall; k++) TAIL.pid[wall[k]] = DP[k];
    return TAIL;
  }
  /** the live state as it shows: with what a mend has not covered yet */
  function show() {
    if (HD[MEND] === 0 || quiet) { compose(null, 0); return; }
    orderBy(2, 0); compose(open(OLD), 64 * (1 - HD[MEND] / HD[MENDS]) - 0.5);
  }
  /** copy what drawing needs @param {Uint8Array} u */
  function keepDrawn(u) {
    for (let k = 0; k < nWall; k++) DP[k] = pid[wall[k]];
    TAIL.X.set(X); TAIL.Y.set(Y); TAIL.SX.set(SX); TAIL.SY.set(SY); TAIL.SW.set(SW); TAIL.SH.set(SH); TAIL.Q.set(Q); TAIL.ST.set(ST); TAIL.DZ.set(DZ); TAIL.laid.set(laid);
    u.set(DRB);
  }
  /** paint the pieces of a view into the layer: the ones at rest in the order they came down, with part > 0 then the others */
  function drawn(/** @type {View} */ V, /** @type {number} */ part, /** @type {number} */ lim) {
    for (let k = 0; k < C && V.laid[k]; k++) if (V.ST[V.laid[k]] === REST) paint(V, V.laid[k], A, U, M, part, lim);
    if (part > 0) for (let i = 1; i < C; i++) if (V.ST[i] === MOVING || V.ST[i] === HELD) paint(V, i, A, U, M, part, lim);
  }
  /** Write every px the kit may have changed: the live state, or with a tail its px where the order is not under `lim`,
   *  and then the pieces in the air as well. @param {View | null} tail @param {number} lim */
  function compose(tail, lim) {
    if (quiet) { stale = true; return; }
    for (let p = 0; p < N; p++) if (touched[p]) { touched[p] = 0; bare(p, pid); }
    for (let k = 0; k < nWall; k++) { const p = wall[k]; bare(p, tail && /** @type {Uint8Array} */ (order)[p] >= lim ? tail.pid : pid); }
    drawn(LIVE, tail ? 1 : 0, lim);
    if (tail) drawn(tail, 2, lim);
    if (flat !== !!tail) { flat = !!tail; moved = true; }
    stale = false;
    mark(0, 0, W, H);
  }

  // ---- drawing
  const inst = new Int16Array(C * 8);
  /** @type {any} */ let R = null, /** @type {any} */ sheet = null, /** @type {any} */ GL = null;
  let dirtyIds = true;
  /** the px of the wall as painted: what the pieces are drawn from */
  const ax = Math.max(0, bx0 - wx - over), ay = Math.max(0, by0 - wy - over), aw = Math.min(W, bx1 - wx + over) - ax, ah = Math.min(H, by1 - wy + over) - ay;
  function drawGL(/** @type {WebGL2RenderingContext} */ gl, /** @type {any} */ t) {
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, W); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, ax); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, ay); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 2);
    if (t.fresh || !GL) {
      const b8 = (/** @type {any} */ a) => new Uint8Array(a.buffer), size = { width: aw, height: ah };
      GL = { gl, prog: createProgram(gl, PIECE_VS, PIECE_FS, 'fracture'), vao: gl.createVertexArray(), buf: gl.createBuffer(), albedo: createTexture(gl, { ...size, data: b8(A0) }), aux: createTexture(gl, { ...size, data: b8(U0) }),
        mat: createTexture(gl, M0 ? { ...size, internalFormat: gl.RG8, format: gl.RG, data: b8(M0) } : { width: 1, height: 1, internalFormat: gl.RG8, format: gl.RG }),
        ids: createTexture(gl, { ...size, internalFormat: gl.R16UI, format: gl.RED_INTEGER, type: gl.UNSIGNED_SHORT, data: pid }) };
      gl.bindVertexArray(GL.vao); gl.bindBuffer(gl.ARRAY_BUFFER, GL.buf); gl.bufferData(gl.ARRAY_BUFFER, inst.byteLength, gl.DYNAMIC_DRAW);
      for (let i = 0; i < 2; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribIPointer(i, 4, gl.SHORT, 16, i * 8); gl.vertexAttribDivisor(i, 1); }
      const l = GL.prog.loc;
      GL.prog.use();
      gl.uniform1i(l.u_albedo, 0); gl.uniform1i(l.u_aux, 1); gl.uniform1i(l.u_mat, 2); gl.uniform1i(l.u_ids, 3); gl.uniform1i(l.u_hasMat, M0 ? 1 : 0);
      gl.uniform2f(l.u_size, W, H); gl.uniform3f(l.u_crack, (crackW & 255) / 255, ((crackW >> 8) & 255) / 255, ((crackW >> 16) & 255) / 255);
      dirtyIds = false;
    }
    let n = 0;
    if (!flat) for (let a = 0; a < HD[ACT]; a++, n += 8) {
      const i = act[a];
      inst[n] = X[i]; inst[n + 1] = Y[i]; inst[n + 2] = SX[i] - ax; inst[n + 3] = SY[i] - ay; inst[n + 4] = SW[i]; inst[n + 5] = SH[i]; inst[n + 6] = Q[i] | (DZ[i] << 2); inst[n + 7] = i;
    }
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, GL.ids);
    if (dirtyIds) { dirtyIds = false; gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, aw, ah, gl.RED_INTEGER, gl.UNSIGNED_SHORT, pid); }
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (n) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, GL.albedo); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, GL.aux); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, GL.mat);
      GL.prog.use();
      if (front) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); }      // (there pieces overlap)
      gl.bindVertexArray(GL.vao); gl.bindBuffer(gl.ARRAY_BUFFER, GL.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, inst, 0, n);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n >> 3);
      if (front) { gl.disable(gl.DEPTH_TEST); gl.depthMask(false); }
    }
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
  }
  const glows = () => { for (let a = 0; a < HD[ACT]; a++) if (GLOW[act[a]]) return true; return false; };
  /** hand the renderer what changed @param {any} r */
  function flush(r) {
    if (removed) return;
    if (r && r !== R && typeof r.addLiveLayer === 'function') { R = r; sheet = r.addLiveLayer(`fracture ${name} ${bx0},${by0}`, { x: wx, y: wy, w: W, h: H, z: Z.SURFACE, depth: !!front, glows, draw: drawGL, mats: M0 ? new Uint8Array(M0.buffer) : [] }); moved = true; } else if (r) R = r;
    if (quiet) return;
    if (stale) show();
    if (!R) return;
    for (let i = 0, k = 0; i < nRects; i++, k += 4) R.updateLayerRect(name, gx + rects[k], gy + rects[k + 1], rects[k + 2] - rects[k], rects[k + 3] - rects[k + 1]);
    nRects = 0;
    if (moved && sheet) sheet.touch();
    moved = false;
  }

  // ---- what drawing needs, saved: the pieces and whose each wall px is
  const DR = new ArrayBuffer(DRAWN), DRB = new Uint8Array(DR), dn = nWall * 2;
  const DP = new Uint16Array(DR, 0, nWall), D16 = (/** @type {number} */ k) => new Int16Array(DR, dn + k * C * 2, C), D8 = (/** @type {number} */ k) => new Uint8Array(DR, dn + C * (14 + k), C);
  /** @type {View} */ const TAIL = { X: D16(0), Y: D16(1), SX: D16(2), SY: D16(3), SW: D16(4), SH: D16(5), Q: D8(0), ST: D8(1), DZ: D8(2), laid: new Uint16Array(DR, dn + C * 12, C), pid: new Uint16Array(0) };
  const stateSize = MEM.byteLength + (mine && ps ? ps.stateBytes : 0), drawSize = DRB.length + (mine && ps ? ps.drawBytes : 0);
  /** the dust pool's part of a saved copy (made once per copy: a view is an object) @type {WeakMap<Uint8Array, Uint8Array>} */
  const poolPart = new WeakMap();
  const partOf = (/** @type {Uint8Array} */ u, /** @type {number} */ from0) => { let v = poolPart.get(u); if (!v) poolPart.set(u, v = u.subarray(from0)); return v; };

  const kit = {
    kind: 'fracture', bounds: new Float32Array([wx, wy, W, H]), reactive: false, stat,
    /** the collapse goes on when it is out of view */
    always: true,
    /** tiles that can break */
    tiles: NT,
    /** pieces in the air (LiveKit count) */
    get count() { return HD[ACT]; },
    /** pieces lying as rubble */
    get rubble() { return HD[LAIN]; },
    /** the dust's particle pool (null: dust 0) */
    ps,
    /** id reported to actors that stand on the rubble */
    material: o.material ?? tm.mat(TX[0], TY[0]),

    /**
     * Say where a blow of this tick lands and how it moves, before the damage: cracks and pieces start from it.
     * @param {number} x @param {number} y world px @param {number} [vx] px/s @param {number} [vy]
     * @param {number} [power] 1 = a boulder; how hard pieces are thrown outward @param {number} [r] px within which the wall
     *   breaks small
     */
    strike(x, y, vx = 0, vy = 0, power = 1, r = S.len(10) * Math.sqrt(power)) { BL[0] = x; BL[1] = y; BL[2] = vx; BL[3] = vy; BL[4] = power; BL[5] = r; BL[6] = 1; },
    /**
     * strike() and the damage: every tile within r px takes `hits` strikes at the centre and fewer toward the rim, at
     * least one. Returns the tiles that broke; the picture follows at the next update().
     * @param {number} x @param {number} y world px @param {number} r @param {number} [vx] px/s @param {number} [vy]
     * @param {number} [hits] @param {number} [power]
     */
    smash(x, y, r, vx = 0, vy = 0, hits = 1, power = 1) {
      let broke = 0;
      kit.strike(x, y, vx, vy, power, Math.max(S.len(7), r * 0.4));
      for (let t = 0; t < NT; t++) {
        const dx = Math.max(TX[t] * T - x, 0, x - TX[t] * T - T), dy = Math.max(TY[t] * T - y, 0, y - TY[t] * T - T), d = Math.sqrt(dx * dx + dy * dy);
        if (d > r) continue;
        for (let k = Math.max(1, Math.round(Math.min(99, hits) * (1 - d / Math.max(1, r)))); k > 0; k--) { const left = tm.damageTile(TX[t], TY[t]); if (left === 0) broke++; if (left <= 0) break; }
      }
      return broke;
    },

    /** Is there rubble on a world px? (a Collider's mask) */
    solidAt(/** @type {number} */ x, /** @type {number} */ y) {
      const cx = Math.floor(x) - wx, cy = Math.floor(y) - wy, j = cx >= 0 && cy >= 0 && cx < W && cy < H ? occ[cy * W + cx] : 0;
      return j !== 0 && ST[j] === REST;
    },
    /** Does a whole-px rect overlap rubble? With yAt, slopeAt and material this is a ground: world.addGround(wall). */
    rectSolid(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h) {
      if (HD[LAIN] === 0) return false;
      const x0 = Math.max(0, x - wx), x1 = Math.min(W, x - wx + w), y1 = Math.min(H, y - wy + h);
      for (let cy = Math.max(0, y - wy); cy < y1; cy++) for (let cx = x0; cx < x1; cx++) { const j = occ[cy * W + cx]; if (j !== 0 && ST[j] === REST) return true; }
      return false;
    },
    /** Top of the highest rubble in column x (NaN: none). */
    yAt(/** @type {number} */ x) {
      for (let y = 0; y < H; y++) if (kit.solidAt(x, wy + y)) return wy + y;
      return NaN;
    },
    /** Rubble is walked on in steps: level. */
    slopeAt() { return 0; },
    /** Write the pieces in the air into a buffer like the layer: a still, a picture without a GPU. @param {WallLayer} buf */
    paintInto(buf) { const TA = words(buf.albedo), TU = words(buf.aux), TM = pairs(buf.mat); for (let a = 0; a < HD[ACT]; a++) paint(LIVE, act[a], TA, TU, TM, 0, 0); },

    /** One tick: what the tilemap reports, then the pieces and the dust. @param {number} dt @param {import('../live/core.js').LiveCtx} [ctx] */
    update(dt, ctx) {
      stat[0] = 0;
      if (ctx && ctx.v[CLOOP] > 0) {                                            // (a stitch steps it, and may be showing a mix)
        if (kit.stitched) return;
        if (!told && tm.version !== version) { told = true; console.warn('[pixelcore] createFracture: it is simulated, so in a seamless loop it stands still. Add it to createStitch({ T }) (core/stitch.js), which steps it and closes the loop.'); }
        flush(R); return;
      }
      HIT[2] = HIT[3] = 0;
      if (HD[PUFF] > 0) HD[PUFF]--;
      for (let t = 0; t < NT; t++) if (fall[t] < 0) rise(t); else if (fall[t] > 0 && --fall[t] === 0) { cut[t] = 1; tm.breakTile(TX[t], TY[t]); }
      if (tm.version !== version) look();
      BL[6] = 0;
      if (HD[MEND] > 0) { HD[MEND]--; show(); }
      if (HD[ACT] > 0 || loose) { if (front) fallInFront(dt); else tick(dt); }
      if (HIT[2] > 0) {
        if (o.fluid && HD[PUFF] === 0 && HIT[3] * HIT[2] > S.len(60) * NP_CLOUD) { HD[PUFF] = 4; o.fluid.splat(HIT[0], HIT[1] - 3, T * 1.1, 0, -S.len(6), 0.3, 0); }
        if (o.onLand) o.onLand(Math.round(HIT[0]), Math.round(HIT[1]), HIT[2], HIT[3]);
      }
      if (mine && ps) ps.update(dt, floor, ctx && ctx.wind ? ctx.wind.sample : null);
      flush(R);
    },
    /** The dust, when it is the kit's own. @param {any} batch @param {any} [_ctx] @param {0|1} [pass] */
    draw(batch, _ctx, pass = 1) { if (mine && ps && pass === 1) ps.drawInto(batch, null, SOLID_DUST); },
    /** Uploads what changed (life.lights(r) calls it). @param {any} r */
    sync(r) { flush(r); },
    /** The wall whole again, in the tilemap too. */
    reset() {
      for (let t = 0; t < NT; t++) tm.mendTile(TX[t], TY[t], 0);
      if (mine && ps) ps.load(/** @type {Uint8Array} */ (calm));
      version = tm.version; BL[6] = 0; whole(); flush(R);
    },
    /**
     * Put the wall back, in the tilemap at once and in the picture px by px over `s` seconds, while the pieces and the
     * rubble go. Tiles something stands in (`occupied`) stay open. @param {number} [s]
     */
    mend(s = 0.5) {
      keepDrawn(OLD);
      for (let t = 0; t < NT; t++) if (stands(t) || !occupied || !occupied(TX[t] * T, TY[t] * T, T, T)) tm.mendTile(TX[t], TY[t], 0);
      version = tm.version; BL[6] = 0; clear();
      HD[MEND] = HD[MENDS] = Math.max(1, Math.round(s * 60));
      show(); flush(R);
    },
    /** Take the kit out: the pieces in the air are gone, the rubble and the hole stay as painted. */
    remove() {
      if (sheet) sheet.remove();
      if (GL) { const gl = GL.gl; gl.deleteProgram(GL.prog.program); gl.deleteVertexArray(GL.vao); gl.deleteBuffer(GL.buf); for (const k of ['albedo', 'aux', 'mat', 'ids']) gl.deleteTexture(GL[k]); }
      sheet = GL = R = null; removed = true;
    },

    // ---- createStitch, and a rewind
    /** set by createStitch: a looping life then leaves the wall alone */
    stitched: false,
    get quiet() { return quiet; },
    set quiet(q) { quiet = q; },
    /** Bytes of a saved state. */
    stateBytes: stateSize,
    /** Copy the full state out. @param {Uint8Array} u stateBytes long */
    save(u) { for (let k = 0; k < nWall; k++) PW[k] = pid[wall[k]]; u.set(BYTES); if (mine && ps) ps.save(partOf(u, MEM.byteLength)); },
    /** Put a saved state back: pieces, cracks, dust, and the tiles in the tilemap. @param {Uint8Array} u what save() wrote */
    load(u) {
      for (let i = 0; i < BYTES.length; i++) BYTES[i] = u[i];
      if (mine && ps) ps.load(partOf(u, MEM.byteLength));
      for (let k = 0; k < nWall; k++) pid[wall[k]] = PW[k];
      for (let t = 0; t < NT; t++) if (gone[t]) tm.breakTile(TX[t], TY[t]); else tm.mendTile(TX[t], TY[t], stage[t]);
      occ.fill(0);
      low.fill(0);
      for (let k = 0; k < HD[LAIN]; k++) { stamp(laid[k], laid[k]); low[laid[k]] = 1; }
      if (!front) for (let a = 0; a < HD[ACT]; a++) stamp(act[a], act[a]);
      version = tm.version; BL[6] = 0;
      dirtyIds = moved = loose = true;
      show(); flush(R);
    },
    /** @param {number} n tick of the loop: the dust draws its numbers from it (createStitch) */
    reseed(n) { if (mine && ps) ps.reseed(n); },
    get settle() { return mine && ps ? ps.settle : 0; },
    /** Bytes of what drawing needs. */
    drawBytes: drawSize,
    /** @param {Uint8Array} u drawBytes long */
    saveDrawn(u) {
      keepDrawn(u);
      if (mine && ps) ps.saveDrawn(partOf(u, DRB.length));
    },
    /**
     * Show the live state where the ordered threshold of a px is under `level`, the saved tail elsewhere (createStitch).
     * @param {Uint8Array} tail @param {number} level @param {any} [at] { cell, turn, tick, ticks }
     */
    blendDrawn(tail, level, at) {
      if (mine && ps) ps.blendDrawn(partOf(tail, DRB.length), level, at);
      if (level >= 1) { if (flat && HD[MEND] === 0) compose(null, 0); flush(R); return; }
      if (at) orderBy(at.cell, at.turn); else orderBy(2, 0);
      compose(open(tail), level * 64 - 0.5); flush(R);
    },
  };
  const SOLID_DUST = { solid: DUST };
  /** the dust pool with nothing in it, for reset() */
  const calm = mine && ps ? new Uint8Array(ps.stateBytes) : null;
  if (calm && ps) ps.save(calm);
  HD[NEXT] = 1;
  version = tm.version;
  for (let t = 0; t < NT; t++) if (!stands(t)) { whole(); break; }          // (a saved game: some of it was broken before)
  for (let t = 0; t < NT; t++) if (!gone[t] && tm.breakStage(TX[t], TY[t])) { stage[t] = tm.breakStage(TX[t], TY[t]); crack(t, Math.min(1, stage[t] / Math.max(1, (tm.breakHits ?? 3) - 1))); }
  if (o.renderer) flush(o.renderer);
  return kit;
}

const PIECE_VS = /* glsl */`#version 300 es
precision highp float; precision highp int;
layout(location = 0) in ivec4 a_at;    // px of the layer: x, y · its box in the wall: x, y
layout(location = 1) in ivec4 a_is;    // that box: w, h · quarter turns + 4 x depth steps nearer · number
uniform vec2 u_size;
flat out ivec4 v_at;
flat out ivec4 v_is;
void main() {
  v_at = a_at; v_is = a_is;
  ivec2 s = (a_is.z & 1) == 1 ? a_is.yx : a_is.xy;
  gl_Position = vec4(vec2(a_at.xy + ivec2(gl_VertexID & 1, gl_VertexID >> 1) * s) / u_size * 2.0 - 1.0, 0.0, 1.0);
}`;

const PIECE_FS = /* glsl */`#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp usampler2D;
uniform sampler2D u_albedo, u_aux, u_mat;   // the wall as it was painted
uniform usampler2D u_ids;                   // which piece each of its px went with; bit 15: a crack
uniform vec3 u_crack;
uniform bool u_hasMat;
flat in ivec4 v_at;
flat in ivec4 v_is;
layout(location = 0) out vec4 o_albedo;
layout(location = 1) out vec4 o_aux;
layout(location = 2) out vec4 o_mat;
void main() {
  ivec2 d = ivec2(gl_FragCoord.xy) - v_at.xy, e = v_is.xy - 1;
  int q = v_is.z & 3;
  ivec2 s = v_at.zw + (q == 0 ? d : q == 1 ? ivec2(d.y, e.y - d.x) : q == 2 ? e - d : ivec2(e.x - d.y, d.x));
  uint m = texelFetch(u_ids, s, 0).r;
  if (int(m & ${IDS}u) != v_is.w) discard;
  vec4 a = texelFetch(u_albedo, s, 0), x = texelFetch(u_aux, s, 0);
  if ((m & ${CRACK}u) != 0u) { a.rgb = u_crack; x.r = min(x.r + ${DEEP}.0 / 255.0, 254.0 / 255.0); x.g = 0.0; }
  x.r -= float(v_is.z >> 2) / 255.0;
  ivec2 n = ivec2(floor(x.ba * 255.0 + 0.5)) - 128;
  if (q != 0 && n != ivec2(0)) {
    n = q == 1 ? ivec2(-n.y, n.x) : q == 2 ? -n : ivec2(n.y, -n.x);
    x.ba = vec2(clamp(n + 128, 1, 255)) / 255.0;
  }
  if (a.a >= 0.5) a.a = ${OCC_CAST}.0 / 255.0;
  gl_FragDepth = x.r;
  o_albedo = a; o_aux = x;
  o_mat = u_hasMat ? vec4(texelFetch(u_mat, s, 0).rg, 0.0, 1.0) : vec4(0.0);
}`;
