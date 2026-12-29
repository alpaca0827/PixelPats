// @ts-check
// live/painted — art of your own that MOVES: a hull, an envelope, a lift cage, a row of cloud billows painted once with
// the paint kits (buildHull, buildCanvas, paintLobes ... into a sprite, or lifted out of the baked layer itself) and
// then moved in whole px inside the baked layer it belongs to. The batch draws primitives only; a painted body has
// normals, depth, occluder and emissive bytes per pixel, so it lives where those live: in the layer's own buffer.
//
//   const art = createSprite(160, 90, { z: Z.WALL, occ: 0 });  buildCanvas(art, ...);          // paint once
//   const env = createPainted({ layer: baked.buffers.surface, name: 'surface', art, x: 436, y: 230 });
//   const ship = life.add(createBobber({ x: 436, y: 230, shape: 'none', bob: { amp: 2 } }));
//   ship.carry(env, 0, 0);                                    // or createBobber({ ..., art: { layer, name, art } })
//   // frame: life.lights(r) calls kit.sync(r) for every kit: the changed px are written and re-uploaded
//
//   liftArt(layer, x, y, w, h, o)   cut what the bake painted in a rect out of the layer, as a sprite to move
//   createPainted(o)                the sprite as a LiveKit: moveTo / follow / carried; tiltTo (whole-px shear); flip; show
//   createRowDrift(o)               bands of a baked layer (billow rows, far water rows) that slide at their own speeds
//   turnArt(art, deg, pivot, o)     the art turned about a pivot, as new art (its outline, rim and lines re-drawn on
//                                   the px grid, no new colours, normals turned with it)
//   createPart(o)                   art with a PIVOT and a PARENT: turns in pre-turned steps, follows with a spring, carries
//   createWarp(o)                   painted px moved by a FIELD (live/field.js) in whole-px rows or columns, one edge pinned,
//                                   or every px both ways (`axis: 'both'`: a mass that billows, a strip that slides);
//                                   `pieces`: many paintings in one kit, each moved on its own (a bed of reeds, bunting)
//
// A PICTURE PER STATE. What shows another picture instead of moving (a door in five steps, a sign that blinks, a flower
// that opens, a bag that fills, a body in poses) is a LIST of paintings in place of one: `art: [a, b, c]`, on
// createPainted and on createPart. `state` picks: a number, a function of scene time, or anything with value(t);
// kit.show(i) picks by hand. Frames, not a blend: paint as many as the change needs.
//
// PARTS AND WARPS: how any painted thing moves without a kit named after it. Cut the thing into the pieces that move
// against each other (paint each into its own createSprite, or liftArt them out of the bake), give each piece the px
// it turns about and the piece it hangs from, and drive the angles (turnTo from a motion, follow a field with a
// spring). What bends instead of turning (cloth, a membrane, fronds, a hanging mass, a reflection band) is one piece
// under createWarp: its rows or columns shift by a field, the pinned edge stays where it is painted.
//
// COST. All kits of a layer share one stage (live/part-stage.js): it keeps the layer px UNDER the art and writes anew
// only the px that change, so everything may live in ONE layer however it overlaps: 110 floating leaves, 45 tufts
// that sway and an animal take about 0.4 ms of script a frame. Between two whole-px places nothing is written. The
// nearer or equal z byte wins, then the kit made later. Art with occ 0 leaves the sun's caster map alone.
//
// Rules this kit keeps: every place is a whole px of the layer's own buffer, so on a background layer the art
// scrolls, is lit, hazed and fogged exactly as the layer is (rigid: it IS the layer); its motion is a function of
// scene time or of its carrier, never of the camera. Coordinates are the kit coordinates of live/core.js: world px
// on the play plane (the layer's own x / y offset is taken off), the layer's own px with `plane`. A carried kit
// takes its carrier's plane: give the carrier `plane: createPlane({ layer })` for a body behind the play plane.
// On the play layer art with occ >= 128 casts and blocks light as any wall does; under a low sun paint a big body
// with occ OCC_CAST (gfx/pixelbuf.js: it keeps its own light and throws a short shadow), or occ 0 for none: at occ 255
// it would shade itself and what stands behind it. update() allocates nothing; compose() and sync()
// allocate nothing (rects live in typed arrays, copies are loops).

import { PixelBuf } from '../gfx/pixelbuf.js';
import { zToByte } from '../gfx/depth.js';
import { stepRate } from '../core/period.js';
import { scaleOf } from '../core/scale.js';
import { takes } from '../core/options.js';
import { layerNameOf, onPlane, CT, CLOOP } from './core.js';
import { FEEL, F_A, F_AGE, F_LATE, F_OUT, F_X, F_Y, cueBlow } from './cue.js';
import { M_OVER, M_UNDER, M_Z, cutPic, matOf, picOf, px as putPx, span, stageOf } from './part-stage.js';

/** @typedef {import('./core.js').LiveKit} LiveKit @typedef {import('./core.js').LiveCtx} LiveCtx
 * @typedef {import('./part-stage.js').LayerLike} LayerLike @typedef {import('./part-stage.js').ArtLike} ArtLike @typedef {import('./part-stage.js').Pic} Pic
 * @typedef {number | ((t: number) => number) | { value: (t: number, channel?: number) => number }} StateLike */

const TAU = Math.PI * 2;
const WARP_PINS = ['top', 'bottom', 'left', 'right', 'ends', 'none'];
/** what this module has said on the console (each notice once a page) */
const SAID = { stretch: 0, cadence: 0, flat: 0 };
/** the share of a part's art that carries no normal from which a steady turn is said to show one tone (flatNotice) */
const FLAT_ART = 0.6;
const MODES = { z: M_Z, over: M_OVER, under: M_UNDER };

/**
 * Art that carries light props (a material id, baked occlusion) on a layer that has no material bytes yet: the layer gets them here,
 * or a glossy, see-through or `cast: false` painting would lose its answer to the light without a word.
 * @param {any} layer @param {any} art
 */
function takeMaterials(layer, art) {
  if (!layer || layer.mat instanceof Uint8Array || !art) return;
  const M = matOf(art, art.w | 0, art.h | 0);
  if (!M || !M.some((v) => v !== 0)) return;
  if (typeof layer.needMat === 'function') layer.needMat(); else layer.mat = new Uint8Array(layer.albedo.length >> 1);
}

const isArt = (/** @type {any} */ a) => !!a && a.albedo instanceof Uint8Array && a.aux instanceof Uint8Array && a.w > 0 && a.h > 0;

/** the paintings of a kit: `art` as a list, one per state @param {string} who @param {any} o @returns {any[]} */
function artsOf(who, o) {
  const list = Array.isArray(o.art) ? o.art : [o.art], own = typeof list[0]?.artAt === 'function', of = (/** @type {number} */ i) => (list.length > 1 ? `\`art\`[${i}]` : '`art`');
  if (!list.length) throw new Error(`${who}: \`art\` is an empty list: give one painting per state`);
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (who === 'createPart' && a && (own || typeof a.artAt === 'function' || a.steps !== undefined)) { checkSteps(a, `${who}: ${of(i)}`, list[0]); takeMaterials(o.layer, a.artAt(0)); continue; }
    if (!isArt(a)) throw new Error(`${who}: ${of(i)} needs { w, h, albedo, aux } (createSprite / liftArt)${who === 'createPart' ? ', or { steps, artAt(k) } (bakeStack)' : ''}`);
    takeMaterials(o.layer, a);
  }
  return list;
}

/** art with its own steps: what a part asks of it, and the name of what is missing. @param {any} a @param {string} who @param {any} first */
function checkSteps(a, who, first) {
  const say = (/** @type {string} */ field, /** @type {string} */ what) => { throw new Error(`${who} is art with its own steps and needs \`${field}\`: ${what}`); };
  if (typeof a.artAt !== 'function' || typeof first.artAt !== 'function') say('artAt', '(k) => the art of step k, 0 … steps - 1 (every entry of a list has its own steps, or none has)');
  if (!(a.steps >= 1)) say('steps', `how many steps a full turn has, 1 or more (got ${a.steps})`);
  if (a.pitch !== undefined && !(a.pitch >= 0 && a.pitch <= Math.PI / 2 + 1e-9)) say('pitch', `how far the view looks down on it, radians, 0 … PI / 2 (got ${a.pitch})`);
  if (a.steps !== first.steps) say('steps', `the same number in every entry of the list (${a.steps} here, ${first.steps} in the first)`);
  if ((a.pitch ?? 0) !== (first.pitch ?? 0)) say('pitch', `the same in every entry of the list (${a.pitch} here, ${first.pitch} in the first)`);
  stepArt(a, 0, who);
}

/** the views of art that others keep (a solid's steps), one per art however many parts show it @type {WeakMap<any, Pic>} */
const PICS = new WeakMap();
/** step k of art with its own steps, ready to be written @param {any} a @param {number} k @returns {Pic} */
function stepPic(a, k) {
  const s = stepArt(a, k, 'createPart'), had = PICS.get(s);
  if (had) { had.px = s.pivot[0]; had.py = s.pivot[1]; return had; }
  const q = picOf(s, s.pivot[0], s.pivot[1]);
  PICS.set(s, q);
  return q;
}

/** the art of step k of such art, checked @param {any} a @param {number} k @param {string} who */
function stepArt(a, k, who) {
  const s = a.artAt(k);
  if (!isArt(s)) throw new Error(`${who}: artAt(${k}) must answer art, { w, h, albedo, aux, pivot }`);
  if (!s.pivot || !(s.pivot.length >= 2)) throw new Error(`${who}: artAt(${k}) answered art without \`pivot\`: [x, y], the px of that art it turns about`);
  return s;
}

/** how to read `state`: 0 a number (by hand from then on), 2 a function of time, 3 value(t) @param {string} who @param {any} s @returns {number} */
function pickKind(who, s) {
  if (s === undefined || s === null || typeof s === 'number') return 0;
  if (typeof s === 'function') return 2;
  if (typeof s.value === 'function') return 3;
  throw new Error(`${who}: \`state\` picks a painting of the list: a number, a function of scene time, or anything with value(t)`);
}
/** the picture a number asks for: its whole part, held to 0 … n - 1 @param {number} v @param {number} n */
const pickOf = (v, n) => (v >= n ? n - 1 : v >= 1 ? v | 0 : 0);
/** the picture `state` asks for at the scene time of this tick (a loop's time runs 0 … T) @param {any} s @param {number} kind @param {LiveCtx} ctx @param {number} n */
const stateAt = (s, kind, ctx, n) => {
  const T = ctx.v[CLOOP];
  let t = ctx.v[CT];
  if (T > 0) t -= Math.floor(t / T + 1e-9) * T;
  return pickOf(kind === 2 ? s(t) : s.value(t, 0), n);
};

const LIFT_ART_OPTIONS = takes('liftArt', 'z where keep');

/**
 * Cut a rect of a baked layer out as a sprite: what the bake painted there (a hull with its cabin and rails, a row
 * of billows) becomes art that createPainted can move. Only px whose depth lies in `z` ([near, far], 0..1) and that
 * `where(x, y, zByte)` accepts are taken; they are erased from the layer unless `keep`. Coordinates are the layer
 * buffer's own px. Returns a PixelBuf (paint on it further if you like).
 * @param {LayerLike} layer @param {number} x @param {number} y @param {number} w @param {number} h
 * @param {{ z?: ArrayLike<number>, where?: (x: number, y: number, zb: number) => boolean, keep?: boolean }} [o]
 * @returns {PixelBuf}
 */
export function liftArt(layer, x, y, w, h, o = {}) {
  LIFT_ART_OPTIONS(o);
  const A = layer.albedo, U = layer.aux, W = (layer.w ?? layer.width ?? 0) | 0, H = (layer.h ?? layer.height ?? 0) | 0;
  x = Math.round(x); y = Math.round(y); w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  const art = new PixelBuf(w, h), z0 = o.z ? zToByte(Math.min(o.z[0], o.z[1])) : 1, z1 = o.z ? zToByte(Math.max(o.z[0], o.z[1])) : 255;
  const LM = matOf(layer, W, H), AM = LM ? (/** @type {any} */ (art).mat = new Uint8Array(w * h * 2)) : null;
  for (let j = 0; j < h; j++) {
    const ly = y + j;
    if (ly < 0 || ly >= H) continue;
    for (let i = 0; i < w; i++) {
      const lx = x + i;
      if (lx < 0 || lx >= W) continue;
      const s = (ly * W + lx) * 4, zb = U[s];
      if (zb === 0 || zb < z0 || zb > z1 || (o.where && !o.where(lx, ly, zb))) continue;
      const d = (j * w + i) * 4;
      art.albedo[d] = A[s]; art.albedo[d + 1] = A[s + 1]; art.albedo[d + 2] = A[s + 2]; art.albedo[d + 3] = A[s + 3];
      art.aux[d] = zb; art.aux[d + 1] = U[s + 1]; art.aux[d + 2] = U[s + 2]; art.aux[d + 3] = U[s + 3];
      if (LM && AM) { AM[d >> 1] = LM[s >> 1]; AM[(d >> 1) + 1] = LM[(s >> 1) + 1]; if (!o.keep) LM[s >> 1] = LM[(s >> 1) + 1] = 0; }
      if (!o.keep) { A[s] = A[s + 1] = A[s + 2] = A[s + 3] = 0; U[s] = U[s + 1] = 0; U[s + 2] = U[s + 3] = 128; }
    }
  }
  return art;
}

const PAINTED_OPTIONS = takes('createPainted', 'layer name art state x y anchor mode:z|over|under z tilt flip follow dx dy pad plane');

/**
 * Painted art as a LiveKit. `art`: a PixelBuf painted once (createSprite + the paint kits, or liftArt). `layer`: the
 * buffer it lives in (bakeScene().buffers[name], or a BakedLayer) and `name` that layer's name in r.setLayers. The
 * art's `anchor` px (default its centre, floored) sits at (x, y). It moves by `moveTo(x, y)`, by `follow` (anything
 * with `pos`, a [x, y] array or { x, y }, read every tick, + `dx`, `dy`), or carried: `drifter.carry(painted, dx, dy)`,
 * `bobber.carry(...)`, `hanger`, a floater — every carrier moves a kit that has moveTo, hands it its plane and its
 * facing (`flip: false` keeps the art's face). `mode`: 'z' (default: nearer or equal depth wins, as PixelBuf paints),
 * 'over' (the art replaces what is there), 'under' (only where the layer is empty: an envelope behind its rigging).
 * `z`: draw every art px at this depth instead of its own. `tiltTo(slope)` rocks it by shearing columns in whole px
 * about the anchor, at most `tilt` px at the ends (0 = off; the collision of a deck on it stays flat).
 * Made BEFORE r.setLayers the art is part of the first upload; made after, the first sync uploads its rect.
 *
 * A PICTURE PER STATE. `art` may be a list, one painting per state: a door in five steps, a sign that blinks, a bag that
 * fills. `state` picks the one that shows, its whole part held to 0 … last: a number (0), a function of scene time
 * (seconds; in a loop time runs 0 … T, so a function of it closes the loop), or anything with value(t) (a Motion).
 *   createPainted({ layer, name, x, y, art: [SHUT, AJAR, OPEN], state: (t) => 3 * swing(t) })   // swing: 0 … 1
 *   door.show(2)          by hand, from now on; door.state: the one that shows
 * Paint them all on one size of sprite and they stay in register. Where sizes differ each is held at `anchor`, or at its
 * own `pivot` ([x, y], a property of that art), or at its middle.
 * @param {{ layer: LayerLike, name?: string, art: ArtLike | ArtLike[], state?: StateLike, x?: number, y?: number, anchor?: ArrayLike<number>,
 *   mode?: 'z'|'over'|'under', z?: number, tilt?: number, flip?: boolean, follow?: any, dx?: number, dy?: number,
 *   pad?: number, plane?: import('./core.js').PlaneOpts | import('./core.js').Plane }} o
 * @returns {LiveKit & { pos: Float32Array, at: Int32Array, w: number, h: number, art: ArtLike, slope: number, state: number, states: number,
 *   moveTo: (x: number, y: number) => void, tiltTo: (slope: number) => void, setFace: (face: number) => void, show: (state: number) => void,
 *   compose: () => number, sync: (r: any, ctx?: LiveCtx) => void, remove: () => void, uploads: number }}
 */
export function createPainted(o) {
  PAINTED_OPTIONS(o);
  const S = stageOf(o.layer), name = layerNameOf('createPainted', o), arts = artsOf('createPainted', o), np = arts.length;
  const pics = arts.map((a) => { const at = o.anchor ?? (np > 1 && a.pivot ? a.pivot : null); return picOf(a, Math.round(at ? at[0] : Math.floor(a.w / 2)), Math.round(at ? at[1] : Math.floor(a.h / 2))); });
  const mode = MODES[o.mode ?? 'z'] ?? M_Z, zb = o.z !== undefined ? zToByte(o.z) : 0, sh = Math.max(0, Math.round(o.tilt ?? 0)), canFlip = o.flip !== false;
  const lox = (o.layer.x ?? 0) | 0, loy = (o.layer.y ?? 0) | 0, pad = o.pad ?? 2;
  const follow = o.follow ? (o.follow.pos ? o.follow.pos : o.follow) : null, fArr = !!follow && typeof follow.length === 'number', fdx = o.dx ?? 0, fdy = o.dy ?? 0;
  const R = new Float32Array([o.x ?? 0, o.y ?? 0]), P = new Float32Array(2), at = new Int32Array(2), stat = new Float32Array(2), bounds = new Float32Array(4);
  // wanted: slope in 1/4096 px per px, mirrored, picture · in the layer now: the same, and the place
  const LK = new Int32Array(8), WS = 0, WF = 1, WP = 2, CS = 3, CF = 4, CP = 5, CX = 6, CY = 7;
  const first = pickOf(typeof o.state === 'number' ? o.state : 0, np), kind = pickKind('createPainted', o.state);
  let pick = kind;
  // the px every picture reaches from the anchor: left, right, up, down; and the longer arm of the tilt
  let left = -Infinity, right = -Infinity, up = -Infinity, down = -Infinity, arm = 1;
  for (const q of pics) { left = Math.max(left, q.px); right = Math.max(right, q.w - 1 - q.px); up = Math.max(up, q.py); down = Math.max(down, q.h - 1 - q.py); arm = Math.max(arm, q.px, q.w - 1 - q.px); }
  /** columns from the art's left edge as drawn to its anchor column (a mirrored art keeps its anchor px where the kit is) */
  const fa = (/** @type {Pic} */ q, /** @type {number} */ face) => (face ? q.w - 1 - q.px : q.px);
  const fit = () => {
    const pl = /** @type {any} */ (kit).plane, q = pics[LK[WP]], X = Math.round(P[0]), Y = Math.round(P[1]), l = LK[WF] ? right : left;
    at[0] = X - fa(q, LK[WF]) - (pl ? 0 : lox); at[1] = Y - q.py - (pl ? 0 : loy);
    bounds[0] = X - l - pad; bounds[1] = Y - up - sh - pad; bounds[2] = left + right + 1 + pad * 2; bounds[3] = up + down + 1 + (sh + pad) * 2;
    if (changed()) S.stale = true;
  };
  const changed = () => at[0] !== LK[CX] || at[1] !== LK[CY] || LK[WS] !== LK[CS] || LK[WF] !== LK[CF] || LK[WP] !== LK[CP];
  /** px column c of the drawn art is sheared down, about the anchor column a */
  const shear = (/** @type {number} */ c, /** @type {number} */ a) => Math.max(-sh, Math.min(sh, Math.round(((c - a) * LK[CS]) / 4096)));
  const item = S.add({
    changed,
    commit(b) {
      LK[CS] = LK[WS]; LK[CF] = LK[WF]; LK[CP] = LK[WP]; LK[CX] = at[0]; LK[CY] = at[1];
      const q = pics[LK[CP]], a = fa(q, LK[CF]), s0 = LK[CS] ? shear(0, a) : 0, s1 = LK[CS] ? shear(q.w - 1, a) : 0;
      b[0] = at[0]; b[1] = at[1] + Math.min(s0, s1); b[2] = at[0] + q.w; b[3] = at[1] + q.h + Math.max(s0, s1);
    },
    draw(T, x0, y0, x1, y1) {
      const q = pics[LK[CP]], w = q.w, flip = LK[CF] !== 0, X = LK[CX], Y = LK[CY], W = T.W;
      if (LK[CS] === 0) {
        for (let y = y0; y < y1; y++) span(T, y * W + x0 + T.org, 1, x1 - x0, q, (y - Y) * w + (flip ? w - 1 - x0 + X : x0 - X), flip ? -1 : 1, mode, zb, flip);
        return;
      }
      const a = fa(q, LK[CF]);
      for (let x = x0; x < x1; x++) {
        const c = x - X, sc = flip ? w - 1 - c : c, top = Y + shear(c, a), ya = Math.max(y0, top), yb = Math.min(y1, top + q.h);
        if (yb > ya) span(T, ya * W + x + T.org, W, yb - ya, q, (ya - top) * w + sc, w, mode, zb, flip);
      }
    },
  });
  let uploads = 0;
  const kit = {
    kind: 'painted', family: 'painted', bounds, count: 1, reactive: false, stat, pos: P, at, states: np,
    /** the painting that shows (of a list: the one of the state now), its size */
    get art() { return arts[LK[WP]]; }, get w() { return pics[LK[WP]].w; }, get h() { return pics[LK[WP]].h; },
    /** its place is its carrier's or a function of scene time: stepped when culled too */
    always: true,
    /** @type {import('./core.js').Plane | null | undefined} */ plane: undefined,
    /** the tilt asked for, px of y per px of x (+ = the +x end lower) */
    get slope() { return LK[WS] / 4096; },
    /** rect uploads handed to a renderer so far */
    get uploads() { return uploads; },
    /** the number of the painting that shows */
    get state() { return LK[WP]; },
    /** Show painting `i` of the list from now on (`state` lets go). @param {number} i */
    show(i) { pick = 0; LK[WP] = pickOf(i, np); fit(); },
    /** Put the art's anchor at (x, y) (kit coordinates; rounded when it is written). */
    moveTo(/** @type {number} */ x, /** @type {number} */ y) { P[0] = x; P[1] = y; fit(); },
    /** Rock it: px of y per px of x about the anchor, held to `tilt` px at the far end. @param {number} slope */
    tiltTo(slope) { kit.tiltQ(Math.round((slope || 0) * 4096)); },
    /** The same in 1/4096 px per px (what a carrier calls: an int crosses the call unboxed). @param {number} q */
    tiltQ(q) { const m = Math.round((sh * 4096) / arm); LK[WS] = q < -m ? -m : q > m ? m : q | 0; if (LK[WS] !== LK[CS]) S.stale = true; },
    /** -1 mirrors the art about its anchor column (a carrier calls it with its facing). @param {number} face */
    setFace(face) { LK[WF] = canFlip && face < 0 ? 1 : 0; fit(); },
    /** @param {number} _dt @param {LiveCtx} ctx */
    update(_dt, ctx) {
      const x0 = at[0], y0 = at[1], p0 = LK[WP];
      if (follow) { P[0] = (fArr ? follow[0] : follow.x) + fdx; P[1] = (fArr ? follow[1] : follow.y) + fdy; }
      if (pick) LK[WP] = stateAt(o.state, pick, ctx, np);
      fit();
      stat[0] = Math.abs(at[0] - x0) + Math.abs(at[1] - y0) + (LK[WP] !== p0 ? 1 : 0);
    },
    /** Write the layer's CPU arrays now (sync does it; call it yourself without a renderer). Returns how many things changed. */
    compose() { fit(); return S.flush(); },
    /** Compose and hand the renderer what changed. life.lights(r) calls it for every kit, in view or not. @param {any} r */
    sync(r) { fit(); S.flush(); uploads += S.upload(r, name); },
    /** Take the art out of the layer for good (the px under it come back). */
    remove() { item.live = false; S.stale = true; S.flush(); },
    reset() { P[0] = R[0]; P[1] = R[1]; LK[WS] = 0; LK[WF] = 0; LK[WP] = first; pick = kind; stat[0] = stat[1] = 0; fit(); },
  };
  onPlane(/** @type {any} */ (kit), o.plane, P);
  kit.reset();
  S.flush();
  return /** @type {any} */ (kit);
}

const ROW_DRIFT_OPTIONS = takes('createRowDrift', 'layer name x w tile:mirror|repeat field gain rows plane unit');

/**
 * Rows of a baked layer that slide: each row { y, h, speed } is lifted out of the layer (px in its `z` band, or all
 * of the band x .. x + w) and written back shifted by round(speed * t) px, wrapping — a floor of heaps whose billow rows
 * creep past each other, far water whose bands drift, so a large painted mass is never dead. Speeds are px/s in the
 * layer's own px (- = toward -x; default 1, 1.75, 2.5 ... down the list at 640 x 360, following the frame); rows that differ by 1..3 px/s read as one mass in slow relative motion. `tile`:
 * 'mirror' (default) lays the row down as strip + its mirror image, seamless for any painting whose light is the
 * engine's (normals are mirrored; light BAKED into the albedo would flip on the mirrored half: use 'repeat' and
 * paint the row to tile at w). `phase` (0) of a row: how far along it is at second 0, a share of its period (w px, 2 w with
 * 'mirror'). Rows that overlap in y must be told apart by `z` and listed far to near. Closed-form
 * in scene time; in a loop every row does a whole number of periods, or shuttles when it is too slow for one.
 * Rigid: the rows are the layer's own px, moved by time alone. Options as createPainted (`layer`, `name`, `plane`).
 * `field`: a Field (live/field.js) read on top of the drift: every row is also pushed by the field's held sideways
 * shift at the row's own middle, x `gain` whole (1): a gust that runs through the rows, a swell, a pulse that passes.
 * @param {{ layer: LayerLike, name?: string, x?: number, w?: number, tile?: 'mirror'|'repeat', field?: any, gain?: number,
 *   rows: Array<{ y: number, h: number, speed?: number, z?: ArrayLike<number>, phase?: number }>,
 *   plane?: import('./core.js').PlaneOpts | import('./core.js').Plane }} o
 * @returns {LiveKit & { offsets: Int32Array, compose: () => number, sync: (r: any, ctx?: LiveCtx) => void, remove: () => void }}
 */
export function createRowDrift(o) {
  ROW_DRIFT_OPTIONS(o);
  const S = stageOf(o.layer), name = layerNameOf('createRowDrift', o);
  if (!o.rows || !o.rows.length) throw new Error('createRowDrift: `rows` needs at least one { y, h, speed }');
  const x = Math.max(0, Math.round(o.x ?? 0)), w = Math.max(2, Math.min(S.W - x, Math.round(o.w ?? S.W - x))), mirror = (o.tile ?? 'mirror') !== 'repeat', P = mirror ? w * 2 : w;
  const RK = scaleOf(/** @type {any} */ (o).unit ?? /** @type {any} */ (o.layer)).k;   // default speeds follow the frame (core/scale.js)
  const n = o.rows.length, offsets = new Int32Array(n), cur = new Int32Array(n).fill(0x7fffffff), sp = new Float64Array(n), ph = new Float64Array(n);
  const LS = new Float64Array(n * 2 + 1).fill(-1), stat = new Float32Array(2);
  /** @type {any[]} */ const items = [];
  let y0 = Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    const row = o.rows[i], ry = Math.max(0, Math.round(row.y)), rh = Math.max(1, Math.min(S.H - ry, Math.round(row.h)));
    S.lift();                                                   // what is on the stage (painted art, the rows before this one) must not be lifted with the row
    const strip = picOf(liftArt(o.layer, x, ry, w, rh, { z: row.z }), 0, 0);
    S.note(x, ry, w, rh);
    sp[i] = row.speed ?? (1 + 0.75 * i) * RK; ph[i] = Math.round((row.phase ?? 0) * P);
    y0 = Math.min(y0, ry); y1 = Math.max(y1, ry + rh);
    items.push(S.add({
      changed: () => cur[i] !== offsets[i],
      commit(b) { cur[i] = offsets[i]; b[0] = x; b[1] = ry; b[2] = x + w; b[3] = ry + rh; },
      draw(D, xa, ya, xb, yb) {
        const off = ((cur[i] % P) + P) % P;
        for (let c = xa - x; c < xb - x;) {                      // runs of the strip, then of its mirror image
          let s = c - off; if (s < 0) s += P;
          const flip = s >= w, m = Math.min((flip ? P : w) - s, xb - x - c);
          for (let y = ya; y < yb; y++) span(D, y * D.W + x + c + D.org, 1, m, strip, (y - ry) * w + (flip ? P - 1 - s : s), flip ? -1 : 1, M_Z, 0, flip);
          c += m;
        }
      },
    }));
  }
  /** every row's whole-px offset at scene time (loop: whole periods, or a shuttle) */
  const place = (/** @type {Float64Array} */ v) => {
    const t = v[CT], T = v[CLOOP];
    if (T !== LS[n * 2]) {
      LS[n * 2] = T;
      for (let i = 0; i < n; i++) {
        const k = T > 0 ? Math.round((sp[i] * T) / P) : 0;
        LS[i * 2] = T > 0 ? (k * P) / T : sp[i]; LS[i * 2 + 1] = T > 0 && k === 0 ? (sp[i] * T) / TAU : 0;
      }
    }
    let moved = 0;
    for (let i = 0; i < n; i++) {
      const u = ph[i] + LS[i * 2] * t + (LS[i * 2 + 1] !== 0 ? LS[i * 2 + 1] * Math.sin((TAU * t) / T) : 0);
      let q = Math.round(u);
      // a FIELD on top of the drift: the row's whole-px sideways push at its own middle, as the field holds it
      if (field) { field.rows(mid[i], 1, fx, FR); q += FR[0] * fgain; }
      if (q !== offsets[i]) { moved += Math.abs(q - offsets[i]); offsets[i] = q; }
    }
    if (moved > 0) S.stale = true;
    stat[0] = moved;
  };
  /** @type {any} */ const field = /** @type {any} */ (o).field ?? null;
  const fgain = Math.round(/** @type {any} */ (o).gain ?? 1), FR = new Int16Array(1), mid = new Int32Array(n);
  const fx = x + (w >> 1) + (o.plane ? 0 : (o.layer.x ?? 0) | 0);
  for (let i = 0; i < n; i++) mid[i] = Math.round(o.rows[i].y + o.rows[i].h / 2) + (o.plane ? 0 : (o.layer.y ?? 0) | 0);
  const V0 = new Float64Array(8);
  let uploads = 0;
  const kit = {
    kind: 'rowdrift', family: 'painted', bounds: new Float32Array([x + (o.plane ? 0 : (o.layer.x ?? 0) | 0), y0 + (o.plane ? 0 : (o.layer.y ?? 0) | 0), w, y1 - y0]), count: n, reactive: false, stat, offsets,
    always: true,
    get uploads() { return uploads; },
    /** @param {number} _dt @param {LiveCtx} ctx */
    update(_dt, ctx) { if (field && field.update) field.update(_dt, ctx); place(ctx.v); },
    compose() { return S.flush(); },
    /** @param {any} r */
    sync(r) { S.flush(); uploads += S.upload(r, name); },
    /** Put every row back as it was baked and stop. */
    remove() { offsets.fill(0); for (const it of items) S.settle(it); },   // written at offset 0: the bake's own px
    reset() { LS[n * 2] = -1; place(V0); LS[n * 2] = -1; stat[0] = stat[1] = 0; },
  };
  kit.reset();
  S.flush();
  return onPlane(/** @type {any} */ (kit), o.plane, x, y0);
}

// ---- parts: art with a pivot and a parent ---------------------------------------------------------------------------

const DEG = Math.PI / 180;
const O2 = new Float32Array(2);

/** scratch of turnArt, grown on demand and kept: source mask and ring depth, and per output px its source px, its
 *  place in the art (u, v), its mask and ring depth. A turn allocates only its result. */
const TS = { n: 0, m: new Uint8Array(0), d: new Uint8Array(0), use: new Uint8Array(0), on: 0, src: new Int32Array(0), u: new Float32Array(0), v: new Float32Array(0), om: new Uint8Array(0), od: new Uint8Array(0) };

/** ring depth of every px of a mask (w × h, 1 = filled), written to D: 1 on the rim (a 4-neighbour is empty or off
 *  the mask), 2 … K inward, K + 1 for everything deeper, 0 where empty */
function ringDepth(/** @type {Uint8Array} */ M, /** @type {Uint8Array} */ D, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ K) {
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    D[i] = !M[i] ? 0 : x === 0 || y === 0 || x === w - 1 || y === h - 1 || !M[i - 1] || !M[i + 1] || !M[i - w] || !M[i + w] ? 1 : K + 1;
  }
  for (let k = 2; k <= K; k++) for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
    if (D[i] === K + 1 && (D[i - 1] === k - 1 || D[i + 1] === k - 1 || D[i - w] === k - 1 || D[i + w] === k - 1)) D[i] = k;
  }
}

/** do two art px show the same thing: colour, normal, emissive @returns {boolean} */
const samePx = (/** @type {ArtLike} */ art, /** @type {number} */ a, /** @type {number} */ b) => art.albedo[a] === art.albedo[b] && art.albedo[a + 1] === art.albedo[b + 1] && art.albedo[a + 2] === art.albedo[b + 2]
  && art.aux[a + 1] === art.aux[b + 1] && art.aux[a + 2] === art.aux[b + 2] && art.aux[a + 3] === art.aux[b + 3];

const TURN_ART_OPTIONS = takes('turnArt', 'rim clean');

/**
 * The art turned by `deg` (+ = clockwise on screen) about `pivot` (art px; default its centre), as new art big enough
 * to hold it. No new colours and no blur: every px of the result is one px of the art, with its normal turned and its
 * emissive, depth and material bytes kept. The result's `pivot` is where the pivot px landed. Turns of 90, 180 and
 * 270 are exact. In between the art is re-drawn on the px grid in three steps:
 *   · OUTLINE. A px is filled where the art covers half of it or more (the art's edge taken through the middle of
 *     its stair steps), so a straight edge comes out as the stair of that slope and nothing else: no spur at a
 *     corner, no bump where a slanted edge of the art met the grid twice. A px of the art with fewer than two filled
 *     neighbours (a dot, the end of a 1 px line) is never dropped.
 *   · RIM. The outermost `rim` rings of the result (2; 0 … 4) take the art's own rings, ring for ring: a 1 px outline
 *     stays 1 px along every stair and a bevel keeps its rows, where nearest px alone leaves the band 2 px thick at
 *     every few steps of the stair. What lies deeper is the nearest px of the art's inside. A ring is 1 px of
 *     the GRID, so at 45° a 2 px bevel is 2 rows of the stair: 1.4 px across, thinner than at 0°. A piece no thicker
 *     than 2 × rim px is all rim and keeps the nearest px.
 *   · LONE PX. A px the turn left without a like neighbour, though it had one in the art, takes what most of its
 *     neighbours show; a dot of the art itself (a rivet, an eye) that no px of the turn would show is put back.
 * An edge at an angle is still a stair of whole px (at 15° its runs are 3 and 4 px long): that is the grid. A line
 * 1 px wide inside the art stays whole and may be 2 px thick for a px here and there. `clean: false` gives the plain
 * nearest px of every place (`rim: 0` only leaves the rings out).
 * @param {ArtLike} art @param {number} deg @param {ArrayLike<number>} [pivot]
 * @param {{ rim?: number, clean?: boolean }} [o]
 * @returns {PixelBuf & { pivot: number[] }}
 */
export function turnArt(art, deg, pivot, o = {}) {
  TURN_ART_OPTIONS(o);
  const w = art.w | 0, h = art.h | 0, px = pivot ? pivot[0] : Math.floor(w / 2), py = pivot ? pivot[1] : Math.floor(h / 2);
  const q = ((Math.round(deg * 1000) % 360000) + 360000) % 360000;
  const c = q === 90000 || q === 270000 ? 0 : q === 180000 ? -1 : Math.cos(deg * DEG), s = q === 0 || q === 180000 ? 0 : q === 90000 ? 1 : q === 270000 ? -1 : Math.sin(deg * DEG);
  let x0 = 0, x1 = 0, y0 = 0, y1 = 0;
  for (let k = 0; k < 4; k++) {
    const dx = (k & 1 ? w - 1 : 0) - px, dy = (k & 2 ? h - 1 : 0) - py, X = dx * c - dy * s, Y = dx * s + dy * c;
    x0 = Math.min(x0, Math.floor(X)); x1 = Math.max(x1, Math.ceil(X)); y0 = Math.min(y0, Math.floor(Y)); y1 = Math.max(y1, Math.ceil(Y));
  }
  const ow = x1 - x0 + 1, oh = y1 - y0 + 1, out = /** @type {any} */ (new PixelBuf(ow, oh)), on = ow * oh;
  const sM = matOf(art, w, h), oM = sM ? (out.mat = new Uint8Array(on * 2)) : null;
  out.pivot = [-x0, -y0];
  const clean = o.clean !== false && q % 90000 !== 0, K = clean ? Math.max(0, Math.min(4, Math.round(o.rim ?? 2))) : 0;
  if (TS.n < w * h) { TS.n = w * h; TS.m = new Uint8Array(TS.n); TS.d = new Uint8Array(TS.n); TS.use = new Uint8Array(TS.n); }
  if (TS.on < on) { TS.on = on; TS.src = new Int32Array(on); TS.u = new Float32Array(on); TS.v = new Float32Array(on); TS.om = new Uint8Array(on); TS.od = new Uint8Array(on); }
  const M = TS.m, SRC = TS.src, U = TS.u, V = TS.v, OM = TS.om;
  for (let i = 0; i < w * h; i++) M[i] = art.aux[i * 4] !== 0 ? 1 : 0;
  const at = (/** @type {number} */ x, /** @type {number} */ y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : M[y * w + x]);
  // 1. the outline: where the art covers half of the px or more (clean), or where the nearest art px is filled
  for (let j = 0, d = 0; j < oh; j++) {
    for (let i = 0; i < ow; i++, d++) {
      const dx = i + x0, dy = j + y0, u = dx * c + dy * s + px, v = -dx * s + dy * c + py;
      let sx = Math.round(u), sy = Math.round(v);
      SRC[d] = -1; OM[d] = 0; U[d] = u; V[d] = v;
      if (!clean) { if (at(sx, sy)) { SRC[d] = sy * w + sx; OM[d] = 1; } continue; }
      const fx = Math.floor(u), fy = Math.floor(v), tx = u - fx, ty = v - fy;
      const cov = at(fx, fy) * (1 - tx) * (1 - ty) + at(fx + 1, fy) * tx * (1 - ty) + at(fx, fy + 1) * (1 - tx) * ty + at(fx + 1, fy + 1) * tx * ty;
      if (at(sx, sy)) {
        // under half covered: a corner is cut, a dot or a line's end is not
        if (cov < 0.5 - 1e-6 && at(sx - 1, sy) + at(sx + 1, sy) + at(sx, sy - 1) + at(sx, sy + 1) >= 2) continue;
      } else {
        if (cov < 0.5 + 1e-6) continue;
        let best = 1e9;                                       // the nearest filled px of the four round the place
        for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
          if (!at(fx + a, fy + b)) continue;
          const e = (fx + a - u) * (fx + a - u) + (fy + b - v) * (fy + b - v);
          if (e < best) { best = e; sx = fx + a; sy = fy + b; }
        }
      }
      SRC[d] = sy * w + sx; OM[d] = 1;
    }
  }
  // 2. the rim: ring k of the result takes ring k of the art (the nearest such px within 2 px of the place); a px
  // deeper than the rings never takes a ring px. Only where the art has an inside behind its rings there: a piece
  // 2 × rim px thin or less is all rim, and keeps the nearest px (its bands keep their shares of its thickness)
  if (K > 0) {
    const DS = TS.d, DO = TS.od, R = K > 2 ? K : 2;
    ringDepth(M, DS, w, h, K); ringDepth(OM, DO, ow, oh, K);
    for (let d = 0; d < on; d++) {
      if (!OM[d] || DS[SRC[d]] === DO[d]) continue;
      const u = U[d], v = V[d], cx = Math.round(u), cy = Math.round(v), want = DO[d];
      let best = 5.3, bi = -1, inside = false;
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) {
        const xx = cx + a, yy = cy + b;
        if (!at(xx, yy)) continue;
        const k = DS[yy * w + xx];
        if (k > K) inside = true;
        if (k !== want) continue;
        const e = (xx - u) * (xx - u) + (yy - v) * (yy - v);
        if (e < best) { best = e; bi = yy * w + xx; }
      }
      if (bi >= 0 && inside) SRC[d] = bi;
    }
  }
  // 3. lone px: one the turn left with no like px among its 8 neighbours, though the art px it shows has one, takes
  // the px most of its 4 neighbours show (the first of them on a tie). Decided for every px, then written.
  if (clean) {
    const FIX = TS.od;
    for (let j = 0, d = 0; j < oh; j++) for (let i = 0; i < ow; i++, d++) {
      FIX[d] = 0;
      if (!OM[d]) continue;
      const a = SRC[d] * 4;
      let like = false;
      for (let b = -1; b <= 1 && !like; b++) for (let e = -1; e <= 1; e++) {
        if (!(b || e) || i + e < 0 || j + b < 0 || i + e >= ow || j + b >= oh) continue;
        const n = d + b * ow + e;
        if (OM[n] && samePx(art, a, SRC[n] * 4)) { like = true; break; }
      }
      if (like) continue;
      const ax = SRC[d] % w, ay = (SRC[d] / w) | 0;
      let had = false;
      for (let b = -1; b <= 1 && !had; b++) for (let e = -1; e <= 1; e++) if ((b || e) && at(ax + e, ay + b) && samePx(art, a, ((ay + b) * w + ax + e) * 4)) { had = true; break; }
      if (!had) continue;                                     // a lone px of the art itself: kept as painted
      let bestN = 0, pick = 0;
      for (let k = 0; k < 4; k++) {
        const ni = i + (k === 0 ? -1 : k === 1 ? 1 : 0), nj = j + (k === 2 ? -1 : k === 3 ? 1 : 0);
        if (ni < 0 || nj < 0 || ni >= ow || nj >= oh || !OM[nj * ow + ni]) continue;
        const na = SRC[nj * ow + ni] * 4;
        let m = 0;
        for (let k2 = 0; k2 < 4; k2++) {
          const mi = i + (k2 === 0 ? -1 : k2 === 1 ? 1 : 0), mj = j + (k2 === 2 ? -1 : k2 === 3 ? 1 : 0);
          if (mi >= 0 && mj >= 0 && mi < ow && mj < oh && OM[mj * ow + mi] && samePx(art, na, SRC[mj * ow + mi] * 4)) m++;
        }
        if (m > bestN) { bestN = m; pick = k + 1; }
      }
      FIX[d] = pick;
    }
    for (let j = 0, d = 0; j < oh; j++) for (let i = 0; i < ow; i++, d++) {
      const k = FIX[d];
      if (k) U[d] = SRC[k === 1 ? d - 1 : k === 2 ? d + 1 : k === 3 ? d - ow : d + ow]; else U[d] = -1;
    }
    for (let d = 0; d < on; d++) if (OM[d] && U[d] >= 0) SRC[d] = U[d];
    // 4. dots: a px of the art with no like px among its 8 neighbours (a rivet, an eye, a lone light) is shown by
    // 0, 1 or 2 px of a turn, whatever the method. One that would be gone is put at the px its centre turns to.
    const USE = TS.use;
    USE.fill(0, 0, w * h);
    for (let d = 0; d < on; d++) if (OM[d]) USE[SRC[d]] = 1;
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      if (!M[i] || USE[i]) continue;
      let like = false;
      for (let b = -1; b <= 1 && !like; b++) for (let e = -1; e <= 1; e++) if ((b || e) && at(x + e, y + b) && samePx(art, i * 4, ((y + b) * w + x + e) * 4)) { like = true; break; }
      if (like) continue;
      const dx = x - px, dy = y - py, ox = Math.round(dx * c - dy * s) - x0, oy = Math.round(dx * s + dy * c) - y0;
      if (ox >= 0 && oy >= 0 && ox < ow && oy < oh) { OM[oy * ow + ox] = 1; SRC[oy * ow + ox] = i; }
    }
  }
  for (let d4 = 0, n = 0; n < on; n++, d4 += 4) {
    if (!OM[n]) continue;
    const a = SRC[n] * 4, d = d4;
    out.albedo[d] = art.albedo[a]; out.albedo[d + 1] = art.albedo[a + 1]; out.albedo[d + 2] = art.albedo[a + 2]; out.albedo[d + 3] = art.albedo[a + 3];
    out.aux[d] = art.aux[a]; out.aux[d + 1] = art.aux[a + 1];
    const nx = art.aux[a + 2] - 128, ny = art.aux[a + 3] - 128;
    if (nx === 0 && ny === 0) { out.aux[d + 2] = out.aux[d + 3] = 128; }
    else { out.aux[d + 2] = Math.max(1, Math.min(255, Math.round(nx * c - ny * s) + 128)); out.aux[d + 3] = Math.max(1, Math.min(255, Math.round(nx * s + ny * c) + 128)); }
    if (oM && sM) { oM[d >> 1] = sM[a >> 1]; oM[(d >> 1) + 1] = sM[(a >> 1) + 1]; }
  }
  return out;
}

/** The one console line about a steadily turning part whose steps are held unequal times (allocates; once a page).
 * @param {number} angles @param {number} lo @param {number} hi ticks */
function cadenceNotice(angles, lo, hi) {
  SAID.cadence = 1;
  if (typeof console !== 'undefined') console.warn(`[painted] createPart: a part with angles ${angles} turns steadily and holds its steps ${lo} to ${hi} ticks in turn: an uneven cadence (the turn limps). ` +
    'Pick `angles` so one step lasts a whole number of frames at the rate you deliver (frames per step = fps × seconds per turn / angles): loopAngles(secondsPerTurn, { fps }) answers such a count.');
}

const LOOP_ANGLES_OPTIONS = takes('loopAngles', 'fps turns near min max');

/**
 * The `angles` (steps in a full turn) that give a steadily turning part an EVEN CADENCE: every step is held the same
 * whole number of delivered frames, which is the case when fps × T / (turns × angles) is whole.
 *   createPart({ ..., angles: loopAngles(6, { fps: 30 }) })     // one turn in a 6 s loop at 30 fps → 20 (9 frames a step)
 * Of the counts that divide the frames of one turn it answers the one nearest `near` (the larger of two equally
 * near). When fps × T / turns is not a whole number of frames no count is even: it answers for the nearest whole
 * number, and one step of each turn is held a frame longer or shorter.
 * @param {number} T seconds the `turns` take (the loop length; with turns 1 the time of one turn)
 * @param {{ fps?: number, turns?: number, near?: number, min?: number, max?: number }} [o] fps: the frame rate you
 *   DELIVER at (30; the engine ticks at 60) · turns in T (1) · near: the count you would have picked (24) · min, max: the
 *   counts looked at (8 … 120)
 * @returns {number} steps in a full turn (0 when no count in min … max divides the turn)
 */
export function loopAngles(T, o = {}) {
  LOOP_ANGLES_OPTIONS(o);
  const fps = o.fps ?? 30, turns = Math.max(1e-6, o.turns ?? 1), near = o.near ?? 24;
  const frames = Math.max(1, Math.round((fps * T) / turns)), lo = Math.max(1, Math.round(o.min ?? 8)), hi = Math.max(lo, Math.round(o.max ?? 120));
  let best = 0;
  for (let a = lo; a <= hi && a <= frames; a++) {
    if (frames % a !== 0) continue;
    if (!best || Math.abs(a - near) <= Math.abs(best - near)) best = a;
  }
  return best;
}

/** The one console line about a steadily turning part whose face is flat (allocates; once a page).
 * @param {string} name @param {number} share 0..1 of its art px with no normal */
function flatNotice(name, share) {
  SAID.flat = 1;
  if (typeof console !== 'undefined') console.warn(`[painted] createPart '${name}': ${Math.round(100 * share)} % of its art carries no normal (a flat face), and it turns steadily: the key gives that face one tone at every step, so the turn shows as an outline only. ` +
    'Give the face relief that turns with it: formRidged across its length, a bevel of 2 px or more, or a round form (motion.md §2).');
}

const PART_OPTIONS = takes('createPart', 'layer name art state x y pivot parent at angles angle inherit tip mode:z|over|under z tilt react pad turn plane unit', '', { turn: 'rim clean' });
const FOLLOW_OPTIONS = takes('part.follow', 'f z gain drag channel');

/**
 * A PART: art of your own with a pivot, that may hang from another part. It is the general rigid mover: a sign on its
 * bracket, a crane's jib, a lid, a limb, a wing, a flag pole, a door, a wheel, a pointer on a dial.
 *
 *   const arm  = life.add(createPart({ layer, name, art: ARM,  x: 120, y: 80, pivot: [2, 3], angles: 24 }));
 *   const sign = life.add(createPart({ layer, name, art: SIGN, parent: arm, at: [30, 0], pivot: [9, 0], angles: 24 }));
 *   sign.follow(air, { f: 0.9, z: 0.12, gain: 5, drag: 0.3 });   // swings in the wind field, and when the arm jerks
 *   arm.turnTo(BOB.value(t, 0));                                  // or life.add(createDriver({ motion: BOB, to: (v) => arm.turnTo(v[0]) }))
 *   life.attach(lamp, sign, 0, 4);                                // any kit rides its tip (live/life.js)
 *
 * `pivot`: the art px it turns about (default its centre). `parent` + `at`: its pivot sits at `at` px from the PARENT'S
 * pivot, in the parent's un-turned art px, and turns with the parent (`inherit: false` keeps its own angle). `angles`:
 * steps in a full turn (16 … 32 read well for a part that swings; 0 = the art never turns: a cage under a turning arm
 * stays upright). Each step is the art pre-turned once (turnArt: its outline, rim and lines re-drawn on the px grid;
 * `turn: { rim, clean }` are turnArt's options) and kept; the part changes step only when the angle
 * has moved well into the next one, so nothing flickers on a boundary (in a seamless loop that rule is run round the
 * whole loop, so frame T is frame 0; what follows a function of time or a Motion is also the same frame opened cold
 * as played to). Everything is whole px.
 * A part that TURNS STEADILY (a wheel, a rotor, a hand on a dial) holds every step the same time only when one step
 * lasts a whole number of frames: frames per step = fps × seconds per turn / angles. loopAngles(seconds, { fps })
 * answers a count that does (one turn in 6 s at 30 fps: 20, 30, 36, 45 or 60; with 16, 24, 32 or 48 the holds alternate
 * and the turn limps). A part whose steady turn holds its steps for unequal ticks says so once on the console, and
 * so does one that turns steadily with a flat face (FLAT_ART of its art px carry no normal: one tone at every step).
 *   moveTo(x, y)            the pivot of a root part (a child is placed by its parent)
 *   turnTo(deg)             its angle, + = clockwise; with follow() on, the angle it rests at
 *   follow(src, o)          secondary motion: the angle chases `src` with a spring. src: a Field (live/field.js: the
 *                           sideways push at the pivot, x `gain` degrees per px; art that lies above its pivot leans with
 *                           the push, art that hangs below it swings its foot with it), a Motion (anim/motion.js; o.channel),
 *                           a function t => deg, or null (off). o: f Hz (1.2), z damping ratio (0.25: a few swings),
 *                           gain (4), drag = degrees/s it is thrown back per px/s the pivot accelerates (0.2: a hung
 *                           thing lags the thing it hangs from); both at 640 x 360, x 1 / k at another frame. In a seamless loop it goes straight to the target.
 *   tiltTo(slope) flip(on)  a whole-px shear about the pivot (at most `tilt` px at the ends); mirror about the pivot column
 *   point(dx, dy, out)      where a px `dx, dy` from the pivot is drawn now (kit coordinates) · tip(out): the `tip` px
 *                           (default: the point opposite the pivot through the art's centre) · pos: the pivot
 * Other options as createPainted (`mode`, `z`, `plane`, `pad`). `react: gain` makes it give way to bodies and impacts
 * (degrees/s of swing per px/s of what passes, the way it is pushed; needs follow()). On a plane it lives in that plane's layer px (rigid).
 * `angle`: its angle at the start and after reset() (0).
 *
 * ANY OF N PICTURES AT ANY ANGLE. `art` may be a list, one painting per state or pose (a jaw shut and open, a bird at
 * rest, stepping, in flight). `state` picks the one that shows as in createPainted (a number, a function of scene time,
 * anything with value(t)), `kit.show(i)` by hand, `kit.state` reads it; turnTo() turns whichever shows. Each is held at
 * `pivot`, or at its own `pivot` property, or at its middle. `tip` may be a list too, a point per picture, so that what
 * rides the part follows the change.
 *
 * ART WITH ITS OWN STEPS: a picture per step of the turn, instead of a bitmap that is turned: a solid seen at every
 * heading (paint/stack.js bakeStack; createStackProp in live/stack.js is this part), or frames of your own. It is any
 * object with
 *   steps          how many steps a full turn has · step k shows at the angle k × 360 / steps
 *   artAt(k)       the art of step k, 0 … steps - 1: { w, h, albedo, aux, pivot: [x, y] }, `pivot` = the px it turns about.
 *                  Asked when the step is first drawn: make it then, and keep it
 * and, where points on it matter (point(), `tip`, a child's `at`),
 *   pitch          how far the view looks down on it, radians (PI / 2: from straight above, or flat in the picture)
 *   h, pivot       its height and the point it turns about, [x, y, z]: the default `tip` is the top of its axis (0, 0)
 *   grid           [x, y]: where px centres sit from the pivot, 0 or 0.5 (0, 0)
 * `angles`, `pivot` and `turn` do not apply to it. point(dx, dy, out, dz) and `tip: [dx, dy, dz]` take px of the SOLID
 * from its pivot (x right, y toward the viewer, z up at angle 0) and answer where they are drawn at this step. A
 * child's `at: [dx, dy, dz]` is read the same way: a second solid on it (a turret) turns with it; a flat part on it (a
 * flag) needs `inherit: false`. A list of such art is N poses at `steps` headings; all have the same `steps` and `pitch`.
 * @param {{ layer: LayerLike, name?: string, art: ArtLike | ArtLike[] | any, state?: StateLike, x?: number, y?: number, pivot?: ArrayLike<number>,
 *   parent?: any, at?: ArrayLike<number>, angles?: number, angle?: number, inherit?: boolean, tip?: ArrayLike<number> | ArrayLike<number>[], mode?: 'z'|'over'|'under',
 *   z?: number, tilt?: number, react?: number, pad?: number, turn?: { rim?: number, clean?: boolean },
 *   plane?: import('./core.js').PlaneOpts | import('./core.js').Plane }} o
 * @returns {LiveKit & Record<string, any>}
 */
export function createPart(o) {
  PART_OPTIONS(o);
  const S = stageOf(o.layer), name = layerNameOf('createPart', o), arts = artsOf('createPart', o), np = arts.length;
  // art that knows its own steps (a solid baked at every step of a turn) answers artAt(k) itself
  const turns = typeof arts[0].artAt === 'function' ? arts[0] : null, art = turns ? turns.artAt(0) : arts[0];
  /** the px each flat painting is held at @type {number[][]} */
  const holds = turns ? [] : arts.map((a) => { const at = o.pivot ?? (np > 1 && a.pivot ? a.pivot : null); return [Math.round(at ? at[0] : Math.floor(a.w / 2)), Math.round(at ? at[1] : Math.floor(a.h / 2))]; });
  const w = art.w | 0, h = art.h | 0, pvx = turns ? art.pivot[0] : holds[0][0], pvy = turns ? art.pivot[1] : holds[0][1];
  const NA = turns ? Math.floor(turns.steps) : Math.max(0, Math.round(o.angles ?? 0)), stepDeg = NA ? 360 / NA : 0, inherit = o.inherit !== false;
  const PK = scaleOf(/** @type {any} */ (o).unit ?? /** @type {any} */ (o.layer)).k;
  const parent = o.parent ?? null, atx = o.at ? o.at[0] : 0, aty = o.at ? o.at[1] : 0, atz = o.at && o.at.length > 2 ? o.at[2] : 0;
  if (parent && typeof parent.point !== 'function') throw new Error('createPart: `parent` must be a part (createPart)');
  const mode = MODES[o.mode ?? 'z'] ?? M_Z, zb = o.z !== undefined ? zToByte(o.z) : 0, sh = Math.max(0, Math.round(o.tilt ?? 0)), pad = o.pad ?? 2;
  const lox = (o.layer.x ?? 0) | 0, loy = (o.layer.y ?? 0) | 0;
  // the tip of every picture, 3 numbers each, px from the pivot. A solid: its default tip is the top of its axis, and how
  // a point of it lies on screen: sin and cos of the view's pitch, and where px centres sit from the pivot (2 numbers a
  // picture); 1, 0 and Math.round for art in the picture plane
  const TIP = new Float64Array(np * 3), HG = new Float64Array(np * 2), tips = o.tip && /** @type {any} */ (o.tip)[0]?.length >= 2 ? /** @type {any[]} */ (o.tip) : null;
  if (tips && tips.length !== np) throw new Error(`createPart: \`tip\` lists ${tips.length} points for ${np} painting${np > 1 ? 's' : ''}: one each, or one [x, y] for all`);
  for (let i = 0; i < np; i++) {
    const a = arts[i], q = tips ? tips[i] : o.tip;
    if (q) { TIP[i * 3] = q[0]; TIP[i * 3 + 1] = q[1]; TIP[i * 3 + 2] = turns && q.length > 2 ? q[2] : 0; }
    else if (turns) TIP[i * 3 + 2] = (a.h ?? 0) - (a.pivot?.[2] ?? 0);
    else { TIP[i * 3] = a.w - 1 - 2 * holds[i][0]; TIP[i * 3 + 1] = a.h - 1 - 2 * holds[i][1]; }
    if (turns) { HG[i * 2] = 0.5 - (a.grid?.[0] ?? 0); HG[i * 2 + 1] = 0.5 - (a.grid?.[1] ?? 0); }
  }
  const pitch = turns ? turns.pitch ?? Math.PI / 2 : Math.PI / 2, psp = turns ? Math.sin(pitch) : 1, pcp = pitch >= Math.PI / 2 ? 0 : Math.cos(pitch);
  // hx, hy: px from the pivot to the edge of the box that holds every picture at every turn, either face (a solid is
  // boxed by the step it shows: hx only says how far out its tilt reaches)
  let hx = 0, hy = 0;
  if (turns) for (const a of arts) hx = Math.max(hx, a.reach ?? (a.box ? Math.max(-a.box[0], a.box[2]) : Math.max(art.pivot[0], w - 1 - art.pivot[0])));
  else for (let i = 0; i < np; i++) {
    const [ax, ay] = holds[i], bx = Math.max(ax, arts[i].w - 1 - ax), by = Math.max(ay, arts[i].h - 1 - ay), r = Math.ceil(Math.sqrt(bx * bx + by * by)) + 1;
    hx = Math.max(hx, NA ? r : bx); hy = Math.max(hy, NA ? r : by);
  }
  hy += sh;
  // every picture at every step, ready to be written: made when it is first drawn (own steps: by whoever keeps them)
  /** @type {Array<Pic | null>} */ const made = turns ? [] : new Array(np * Math.max(1, NA)).fill(null);
  if (!turns) for (let i = 0; i < np; i++) made[i * Math.max(1, NA)] = picOf(arts[i], holds[i][0], holds[i][1]);
  const picAt = (/** @type {number} */ i, /** @type {number} */ k) => {
    if (turns) return stepPic(arts[i], k);
    const n = i * Math.max(1, NA) + k;
    if (made[n]) return /** @type {Pic} */ (made[n]);
    const T = turnArt(arts[i], k * stepDeg, holds[i], o.turn);
    return (made[n] = cutPic(picOf(T, T.pivot[0], T.pivot[1])));
  };
  // how much of the art is a flat face (px that are there and carry no normal)
  let artPx = 0, flatPx = 0;
  if (NA) for (let i = 0, n = w * h * 4; i < n; i += 4) if (art.aux[i]) { artPx++; if (art.aux[i + 2] === 128 && art.aux[i + 3] === 128) flatPx++; }
  const flatShare = artPx ? flatPx / artPx : 0;
  // floats: place asked for (root), own angle, rest angle, spring speed, last pivot x and its speed, follow f, z, gain, drag
  const P = new Float32Array(2), F = new Float64Array(14), LOOPT = 13, ANG = 0, REST = 1, VEL = 2, LPX = 3, LVX = 4, FF = 5, FZ = 6, FG = 7, FD = 8, HOME_X = 9, HOME_Y = 10, KICK = 11, HOME_A = 12;
  F[HOME_X] = o.x ?? 0; F[HOME_Y] = o.y ?? 0; F[HOME_A] = o.angle ?? 0;
  // ints: wanted step, face, slope q · drawn step, face, slope q · total angle in 1/64 deg
  // · the cadence watch: the last total, its change per tick as the run began, ticks this step is held, steps watched,
  // the shortest and the longest hold · in a loop: its ticks (0 = no loop), the tick now, 1 = take the nearest step anew
  // · wanted picture, drawn picture · where the pivot is drawn
  const N = new Int32Array(21), WI = 0, WFc = 1, WS = 2, CI = 3, CFc = 4, CS = 5, TOT = 6, OWNF = 7, LTOT = 8, LDA = 9, HOLD = 10, RUN = 11, HMIN = 12, HMAX = 13, LOOPN = 14, TICK = 15, ANEW = 16, WP = 17, CP = 18, CX = 19, CY = 20;
  const at = new Int32Array(2), stat = new Float32Array(2), bounds = new Float32Array(4);
  const first = pickOf(typeof o.state === 'number' ? o.state : 0, np), kind = pickKind('createPart', o.state);
  let pick = kind;
  // the angle it is drawn at, degrees, as a typed slot (children, point() and carried kits read it: a getter's float
  // that crosses a call that is not inlined is a heap number)
  const TD = new Float64Array(1);
  /** @type {any} */ let src = null;
  let srcKind = 0, channel = 0;
  // WHICH WAY A PUSH TO THE RIGHT TURNS IT (+1: its angle grows, clockwise). What stands on its pivot leans with the push;
  // what hangs from it swings its foot with the push, so its angle goes the other way. Judged at rest, by where the middle
  // of the art lies above or below the pivot, its own turn and its parent's included. Within a px of the pivot (a wheel,
  // a needle) it is neither: +1. A mirrored part is drawn turning the other way.
  const midX = turns ? 0 : (w - 1) / 2 - pvx, midY = turns ? 0 : (h - 1) / 2 - pvy;
  const way = () => {
    const a = (F[REST] + (parent && inherit ? parent.td[0] : 0)) * DEG, low = midX * Math.sin(a) + midY * Math.cos(a);
    return Math.abs(low) <= 1 || low > 0 === (N[WFc] !== 0) ? 1 : -1;
  };
  // THE STEPS OF A LOOP. A step is left only well inside the next one, so the step shown depends on the angles before it:
  // the end of a loop could show another step than its start. When the angle is a function of time alone (follow() of
  // a function, a Motion or a number, under a parent that is one too) the step of every tick of the loop is worked
  // out once, the rule run round it twice so it starts as it ends. Else (a field, turnTo every tick) the step starts anew
  // from the nearest one where the loop starts: frame T is still frame 0, and a frame opened cold may be a step off.
  const LP = { T: 0, n: 0, rest: 0, src: /** @type {any} */ (null), par: 0, ver: 0, tab: /** @type {Uint16Array | null} */ (null) };
  const near = (/** @type {number} */ tot) => ((Math.floor(tot / stepDeg + 0.5 + 1e-6) % NA) + NA) % NA;
  const step = (/** @type {number} */ w, /** @type {number} */ tot) => {
    let d = tot - w * stepDeg; d -= Math.round(d / 360) * 360;
    return Math.abs(d) > stepDeg * 0.6 ? ((Math.round(tot / stepDeg) % NA) + NA) % NA : w;
  };
  const parVer = () => (parent && inherit ? parent.loopVer : 0);
  /** the step of every tick of a loop of T s in n ticks, or null (built when the source changes: may allocate) */
  const loopSteps = (/** @type {number} */ T, /** @type {number} */ n) => {
    const par = parVer(), same = LP.T === T && LP.n === n && LP.src === src && LP.par === par;
    if (same && LP.rest === F[REST]) return LP.tab;
    LP.T = T; LP.n = n; LP.src = src; LP.par = par; LP.rest = F[REST]; LP.tab = null; LP.ver++;
    if (same || (srcKind !== 1 && srcKind !== 2 && srcKind !== 3)) return null;   // (same: only its rest angle moved: turned by hand)
    const own = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const p = parent && inherit ? parent.angleAt(i, T, n) : 0, t = (i * T) / n;
      if (p !== p) return null;
      own[i] = F[REST] + (srcKind === 1 ? src : srcKind === 2 ? src(t) : src.value(t, channel)) + p;
    }
    const tab = new Uint16Array(n);
    for (let k = 0, w = near(own[0]); k < n * 2; k++) { w = step(w, own[k % n]); tab[k % n] = w; }
    return (LP.tab = tab);
  };
  const angleAt = (/** @type {number} */ i, /** @type {number} */ T, /** @type {number} */ n) => {
    if (!NA) return parent && inherit ? parent.angleAt(i, T, n) : 0;
    const tab = loopSteps(T, n);
    return tab ? tab[i] * stepDeg : NaN;
  };
  const fit = () => {
    let tot = F[ANG], face = N[OWNF], X = P[0], Y = P[1];
    if (parent) {
      parent.settle();
      face = parent.face < 0 ? 1 : 0;
      if (inherit) tot += parent.td[0];
      parent.point(atx, aty, O2, atz); X = O2[0]; Y = O2[1];
      P[0] = X; P[1] = Y;
    }
    N[TOT] = Math.round(tot * 64);
    if (NA) {
      const tab = N[LOOPN] === 0 ? null : LP.T === F[LOOPT] && LP.n === N[LOOPN] && LP.rest === F[REST] && LP.src === src && LP.par === parVer() ? LP.tab : loopSteps(F[LOOPT], N[LOOPN]);
      if (tab) N[WI] = tab[N[TICK]];
      else if (N[ANEW]) N[WI] = near(tot);
      else N[WI] = step(N[WI], tot);
    }
    TD[0] = NA ? N[WI] * stepDeg : parent && inherit ? parent.td[0] : 0;
    N[WFc] = face;
    const pl = /** @type {any} */ (kit).plane, RX = Math.round(X), RY = Math.round(Y);
    at[0] = RX - (pl ? 0 : lox); at[1] = RY - (pl ? 0 : loy);
    if (turns) {
      const q = picAt(N[WP], N[WI]);
      bounds[0] = RX - (face ? q.w - 1 - q.px : q.px) - pad; bounds[1] = RY - q.py - sh - pad; bounds[2] = q.w + pad * 2; bounds[3] = q.h + (sh + pad) * 2;
    } else { bounds[0] = RX - hx - pad; bounds[1] = RY - hy - pad; bounds[2] = hx * 2 + 1 + pad * 2; bounds[3] = hy * 2 + 1 + pad * 2; }
    if (changed()) S.stale = true;
  };
  const changed = () => at[0] !== N[CX] || at[1] !== N[CY] || N[WI] !== N[CI] || N[WFc] !== N[CFc] || N[WS] !== N[CS] || N[WP] !== N[CP];
  /** the px column `rel` from the pivot is sheared down */
  const shear = (/** @type {number} */ rel) => Math.max(-sh, Math.min(sh, Math.round((rel * N[CS]) / 4096)));
  /** the picture that is in the layer @type {Pic} */
  let shown = picAt(0, 0);
  const item = S.add({
    changed,
    commit(b) {
      const q = shown = picAt(N[WP], N[WI]);
      N[CI] = N[WI]; N[CFc] = N[WFc]; N[CS] = N[WS]; N[CP] = N[WP]; N[CX] = at[0]; N[CY] = at[1];
      const l = N[CFc] ? q.px - q.w + 1 : -q.px, s0 = N[CS] ? shear(l) : 0, s1 = N[CS] ? shear(l + q.w - 1) : 0;
      b[0] = at[0] + l; b[1] = at[1] - q.py + Math.min(s0, s1); b[2] = at[0] + l + q.w; b[3] = at[1] + q.h - q.py + Math.max(s0, s1);
    },
    draw(T, x0, y0, x1, y1) {
      const q = shown, qw = q.w, flip = N[CFc] !== 0, X = N[CX], Y = N[CY] - q.py, W = T.W;
      if (N[CS] === 0) {
        for (let y = y0; y < y1; y++) span(T, y * W + x0 + T.org, 1, x1 - x0, q, (y - Y) * qw + (flip ? q.px - x0 + X : x0 - X + q.px), flip ? -1 : 1, mode, zb, flip);
        return;
      }
      for (let x = x0; x < x1; x++) {
        const rel = x - X, top = Y + shear(rel), ya = Math.max(y0, top), yb = Math.min(y1, top + q.h);
        if (yb > ya) span(T, ya * W + x + T.org, W, yb - ya, q, (ya - top) * qw + (flip ? q.px - rel : rel + q.px), qw, mode, zb, flip);
      }
    },
  });
  let uploads = 0;
  const kit = {
    kind: 'part', family: 'painted', bounds, count: 1, reactive: (o.react ?? 0) !== 0, stat, pos: P, at, w, h, parent, states: np,
    /** the painting, or the solid, that shows (of a list: the one of the state now) */
    get art() { return arts[N[WP]]; },
    /** the number of the picture that shows */
    get state() { return N[WP]; },
    /** Show picture `i` of the list from now on (`state` lets go). @param {number} i */
    show(i) { pick = 0; N[WP] = pickOf(i, np); fit(); },
    always: true,
    /** @type {import('./core.js').Plane | null | undefined} */ plane: undefined,
    /** its own angle, degrees (what turnTo set or the spring holds) */
    get angle() { return F[ANG]; },
    /** the angle it is DRAWN at, degrees: its step, parents included (children and attached kits use this one) */
    get turned() { return TD[0]; },
    /** `turned` as a typed slot (td[0]) */
    td: TD,
    /** 1, or -1 when mirrored (a child has its root's face) */
    get face() { return N[WFc] ? -1 : 1; },
    get x() { return P[0]; },
    get y() { return P[1]; },
    get uploads() { return uploads; },
    /** every picture at every step, made now (else each is made the first time it is drawn) */
    prepare() { for (let i = 0; i < np; i++) for (let k = 0; k < Math.max(1, NA); k++) picAt(i, k); return kit; },
    /** @param {number} x @param {number} y */
    moveTo(x, y) { if (!parent) { P[0] = x; P[1] = y; } },
    /** @param {number} deg */
    turnTo(deg) { F[REST] = deg; if (!srcKind) F[ANG] = deg; },
    /** @param {number} slope px of y per px of x about the pivot, held to `tilt` px */
    tiltTo(slope) { kit.tiltQ(Math.round((slope || 0) * 4096)); },
    /** @param {number} q */
    tiltQ(q) { const m = Math.round((sh * 4096) / Math.max(1, hx)); N[WS] = q < -m ? -m : q > m ? m : q | 0; if (N[WS] !== N[CS]) S.stale = true; },
    /** @param {boolean | number} on */
    flip(on) { N[OWNF] = on === true || /** @type {number} */ (on) < 0 ? 1 : 0; },
    /** @param {number} face */
    setFace(face) { N[OWNF] = face < 0 ? 1 : 0; },
    /** @param {any} s @param {{ f?: number, z?: number, gain?: number, drag?: number, channel?: number }} [q] */
    follow(s, q = {}) {
      FOLLOW_OPTIONS(q);
      src = s ?? null; channel = q.channel ?? 0;
      srcKind = !s && s !== 0 ? 0 : typeof s === 'number' ? 1 : typeof s === 'function' ? 2 : typeof s.value === 'function' ? 3 : typeof s.at === 'function' ? 4 : 0;
      // gain is degrees per px of push and drag degrees/s per px/s: at a smaller frame the same swing comes from
      // fewer px, so both defaults go with 1 / k (core/scale.js)
      F[FF] = q.f ?? 1.2; F[FZ] = q.z ?? 0.25; F[FG] = q.gain ?? 4 / PK; F[FD] = q.drag ?? 0.2 / PK;
      return kit;
    },
    /** Where the px (dx, dy) from the pivot (un-turned art px; a solid: its own px, `dz` up) is drawn now.
     * @param {number} dx @param {number} dy @param {Float32Array | number[]} out @param {number} [dz] */
    point(dx, dy, out, dz = 0) {
      const a = TD[0] * DEG, c = Math.cos(a), s = Math.sin(a), X = dx * c - dy * s, Y = dx * s + dy * c;
      if (turns) {
        const V = Y * psp - dz * pcp, q = N[WP] * 2;
        out[0] = Math.round(P[0]) + Math.floor((N[WFc] ? -X : X) + HG[q]); out[1] = Math.round(P[1]) + Math.floor(V + HG[q + 1]);
        return out;
      }
      out[0] = Math.round(P[0]) + Math.round(N[WFc] ? -X : X); out[1] = Math.round(P[1]) + Math.round(Y);
      return out;
    },
    /** @param {Float32Array | number[]} out */
    tip(out) { const q = N[WP] * 3; return kit.point(TIP[q], TIP[q + 1], out, TIP[q + 2]); },
    /** place and step now (a child calls its parent's before its own) */
    settle: fit,
    /** the angle drawn at tick i of a loop of T s in n ticks, degrees; NaN = not a function of time alone (a child asks) */
    angleAt,
    get loopVer() { return LP.ver; },
    /** a body or an impact passes: the spring is kicked (needs `react` and follow()) */
    bump(/** @type {number} */ _x, /** @type {number} */ _y, /** @type {number} */ vx, /** @type {number} */ vy) {
      if (!kit.reactive || !srcKind) return false;
      F[KICK] += (Math.abs(vx) > Math.abs(vy) ? vx : vy) * way() * (o.react ?? 0);
      return true;
    },
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      const x0 = at[0], y0 = at[1], i0 = N[WI], p0 = N[WP], T = ctx.v[CLOOP];
      if (T > 0) {
        const u = ctx.v[CT] / T, n = Math.max(1, Math.round(T * 60)), i = Math.min(n - 1, Math.floor((u - Math.floor(u)) * n + 1e-6));
        // the first tick of the loop (or the first one seen) takes the nearest step, for as long as it lasts: what
        // turns the part by hand may come after its update
        N[ANEW] = i < N[TICK] || N[LOOPN] !== n || F[LOOPT] !== T ? 1 : 0;
        N[TICK] = i; N[LOOPN] = n; F[LOOPT] = T;
      } else N[LOOPN] = 0;
      if (srcKind) {
        let t = ctx.v[CT];
        if (T > 0) t -= Math.floor(t / T) * T;
        const dir = way();
        let target = F[REST];
        if (srcKind === 1) target += src; else if (srcKind === 2) target += src(t); else if (srcKind === 3) target += src.value(t, channel);
        else { src.at(P[0], P[1], O2); target += O2[0] * F[FG] * dir; }
        if (T > 0 || !(dt > 0)) { F[ANG] = target; F[VEL] = 0; }
        else {
          const om = TAU * F[FF], vx = (P[0] - F[LPX]) / dt, ax = vx - F[LVX];
          F[VEL] += ((target - F[ANG]) * om * om - F[VEL] * 2 * F[FZ] * om) * dt - F[FD] * ax * dir + F[KICK];
          F[ANG] += F[VEL] * dt; F[LVX] = vx;
        }
      }
      F[KICK] = 0; F[LPX] = P[0];
      if (pick) N[WP] = stateAt(o.state, pick, ctx, np);
      fit();
      stat[0] = Math.abs(at[0] - x0) + Math.abs(at[1] - y0) + (N[WI] !== i0 ? 1 : 0) + (N[WP] !== p0 ? 1 : 0);
      // CADENCE: a part that turns steadily (the same angle every tick) should hold every step the same number of
      // ticks. Watched until it has been said once (integers only; the first hold of a steady run is partial: skipped)
      if (NA && (!SAID.cadence || (!SAID.flat && flatShare >= FLAT_ART)) && dt > 0) {
        const dA = N[TOT] - N[LTOT], steady = dA !== 0 && dA - N[LDA] <= 1 && N[LDA] - dA <= 1;
        N[LTOT] = N[TOT];
        if (!steady) { N[LDA] = dA; N[RUN] = 0; N[HOLD] = 0; }   // (a slow swing changes its speed too, by little a tick)
        else {
          N[HOLD]++;
          if (N[WI] !== i0) {
            const hold = N[HOLD];
            N[HOLD] = 0;
            if (N[RUN] === 1) { N[HMIN] = hold; N[HMAX] = hold; } else if (N[RUN] > 1) { if (hold < N[HMIN]) N[HMIN] = hold; if (hold > N[HMAX]) N[HMAX] = hold; }
            N[RUN]++;
            if (N[RUN] >= 12 && N[HMAX] > N[HMIN] && !SAID.cadence) cadenceNotice(NA, N[HMIN], N[HMAX]);
            if (N[RUN] >= 12 && !SAID.flat && flatShare >= FLAT_ART) flatNotice(name, flatShare);
          }
        }
      }
    },
    compose() { fit(); return S.flush(); },
    /** @param {any} r */
    sync(r) { fit(); S.flush(); uploads += S.upload(r, name); },
    remove() { item.live = false; S.stale = true; S.flush(); },
    reset() {
      P[0] = F[HOME_X]; P[1] = F[HOME_Y]; F[ANG] = F[REST] = F[HOME_A]; F[VEL] = F[LVX] = F[KICK] = 0; F[LPX] = P[0];
      N[WI] = N[WS] = N[OWNF] = N[LOOPN] = N[TICK] = 0; N[WP] = first; pick = kind; stat[0] = stat[1] = 0; fit(); F[LPX] = P[0];
    },
  };
  onPlane(/** @type {any} */ (kit), o.plane ?? (parent ? parent.plane : undefined), P);
  kit.reset();
  S.flush();
  return /** @type {any} */ (kit);
}

// ---- warps: painted px moved by a field ----------------------------------------------------------------------------

/**
 * A layer is one px deep: lifting a thing out of it leaves a hole where it stood, and a warp that moves the thing
 * would show that hole at its edges. Fill each lifted px that is now empty with the layer px nearest to it on its own
 * row (or, for a warp whose COLUMNS move, its own column) outside the lifted run: the backdrop carried on behind the
 * thing, with its depth, its normal and its material bytes. Never nearer than what was lifted: beside a cloth that goes
 * on past the rect the nearest px is a fold of it, and it would cut off the folds that lie deeper. Where the run ends at
 * the edge of the layer the thing goes on past it, and its own last px does. At rest the art covers every healed px, so
 * the bake is unchanged; a backdrop with detail of its own behind the thing is better served by painting the thing as
 * separate art (createSprite) and passing `art`.
 * `reach`: how many lines away the art of a line may come to lie.
 */
function healRows(/** @type {any} */ S, /** @type {ArtLike} */ art, /** @type {number} */ lx, /** @type {number} */ ly, cols = false, reach = 0) {
  const A = S.A, U = S.U, M = S.M, W = S.W, H = S.H, w = art.w | 0, h = art.h | 0, AM = matOf(art, w, h);
  // along rows (a thing that slides sideways) or along columns (`cols`: a thing whose columns slide up and down):
  // a = the axis the run lies on, b = the other one
  const na = cols ? h : w, nb = cols ? w : h, LA = cols ? H : W, LB = cols ? W : H, oa = cols ? ly : lx, ob = cols ? lx : ly;
  const at = (/** @type {number} */ a, /** @type {number} */ b) => (cols ? a * W + b : b * W + a);     // layer index of (a, b)
  const src = (/** @type {number} */ a, /** @type {number} */ b) => (cols ? a * w + b : b * w + a) * 4;   // art offset of (a, b)
  const far = new Uint8Array(nb);                             // the farthest px of the art on each line
  for (let r = 0; r < nb; r++) for (let c = 0; c < na; c++) far[r] = Math.max(far[r], art.aux[src(c, r)]);
  for (let r = 0; r < nb; r++) {
    const pb = ob + r;
    if (pb < 0 || pb >= LB) continue;
    let behind = far[r];
    for (let q = Math.max(0, r - reach); q <= Math.min(nb - 1, r + reach); q++) if (far[q] > behind) behind = far[q];
    for (let c = 0; c < na; c++) {
      if (art.aux[src(c, r)] === 0 || U[at(oa + c, pb) * 4] !== 0) continue;
      let e = c;
      while (e + 1 < na && art.aux[src(e + 1, r)] !== 0 && U[at(oa + e + 1, pb) * 4] === 0) e++;
      // what lies at each end of the run: 1 a px of the layer, 2 the end of the layer (the art's own last px, for the half next to it), 0 nothing
      const al = oa + c - 1, ar = oa + e + 1, endL = al < 0 ? 2 : U[at(al, pb) * 4] !== 0 ? 1 : 0, endR = ar >= LA ? 2 : U[at(ar, pb) * 4] !== 0 ? 1 : 0;
      for (let q = c; q <= e; q++) {
        const toL = q - c <= e - q, near = toL ? endL : endR;
        if (near === 0 && (toL ? endR : endL) !== 1) continue;
        const left = near !== 0 ? toL : !toL, own = near === 2, di = at(oa + q, pb), d = di * 4;
        const s = own ? src(left ? c : e, r) : at(left ? al : ar, pb) * 4, fA = own ? art.albedo : A, fU = own ? art.aux : U, fM = own ? AM : M;
        A[d] = fA[s]; A[d + 1] = fA[s + 1]; A[d + 2] = fA[s + 2]; A[d + 3] = fA[s + 3];
        U[d] = Math.max(fU[s], behind); U[d + 1] = 0; U[d + 2] = fU[s + 2]; U[d + 3] = fU[s + 3];
        if (M) { M[di * 2] = fM ? fM[s >> 1] : 0; M[di * 2 + 1] = fM ? fM[(s >> 1) + 1] : 0; }   // the material and occlusion carry on too
      }
      c = e;
    }
  }
}

/** createWarp with axis 'both': every px of the painting carried by the field at its own place, and the whole of it sliding when it tiles.
 * @param {any} o @param {import('./part-stage.js').Stage} S its layer's stage @param {string} name @returns {LiveKit & Record<string, any>} */
function warpBoth(o, S, name) {
  const pin = o.pin ?? 'none', lox = o.plane ? 0 : (o.layer.x ?? 0) | 0, loy = o.plane ? 0 : (o.layer.y ?? 0) | 0;
  if (WARP_PINS.indexOf(pin) < 0 || pin === 'ends') throw new Error(`createWarp: pin "${pin}" does not go with axis 'both': none, or the edge that stays (top | bottom | left | right)`);
  for (const k of ['pieces', 'stretch', 'volume', 'react']) if (o[k]) throw new Error(`createWarp: \`${k}\` moves lines, and axis 'both' has none: use axis 'rows' or 'cols' for it`);
  const kx = Math.round(o.x ?? 0), ky = Math.round(o.y ?? 0), lx = kx - lox, ly = ky - loy;
  /** @type {any} */ let art = o.art; takeMaterials(o.layer, art);
  if (!art) {
    if (!(o.w > 0) || !(o.h > 0)) throw new Error('createWarp: give `art`, or the rect `w`, `h` to lift out of the layer');
    S.lift();
    art = liftArt(o.layer, lx, ly, o.w, o.h, { z: o.z });
    if (o.heal !== false) healRows(S, art, lx, ly, false, Math.round(o.amp ?? Math.max(1, 3 * scaleOf(o.unit ?? o.layer).k)));
    S.note(lx, ly, art.w, art.h);
  }
  const w = art.w | 0, h = art.h | 0, span0 = o.art && o.w > 0 ? Math.round(o.w) : w, drift = +(o.drift ?? 0), tiles = span0 !== w || drift !== 0;
  const UK = scaleOf(o.unit ?? o.layer).k, amp = Math.max(0, Math.min(120, Math.round(o.amp ?? Math.max(1, 3 * UK)))), gain = o.gain ?? 1, bend = o.bend ?? 1.5;
  const hz0 = o.hz ?? 10, late = (o.phase ?? 0) - Math.floor(o.phase ?? 0), cell = Math.max(2, Math.round(o.cell ?? 8 * UK)), field = o.field ?? null;
  // the footprint, and the push at every node of the grid over it (a strip that tiles fills its width and no more)
  const px = tiles ? 0 : amp, fw = span0 + 2 * px, fh = h + 2 * amp, nx = Math.ceil(fw / cell) + 1, ny = Math.ceil(fh / cell) + 1, D = new Float32Array(nx * ny * 2);
  const wt = new Float32Array(nx * ny).fill(1);
  if (pin !== 'none') for (let q = 0; q < wt.length; q++) {
    const u = pin === 'top' || pin === 'bottom' ? (((q / nx) | 0) * cell - amp) / Math.max(1, h - 1) : ((q % nx) * cell - px) / Math.max(1, span0 - 1);
    wt[q] = Math.pow(Math.min(1, Math.max(0, pin === 'bottom' || pin === 'right' ? 1 - u : u)), bend);
  }
  const V = new Float64Array(6), VER = 0, CUR = 1, STEP = 2, SLIDE = 3, HZ = 4, LT = 5, stat = new Float32Array(2), pic = picOf(art, 0, 0);
  V[STEP] = V[LT] = -1; V[HZ] = hz0;
  const item = S.add({
    changed: () => V[VER] !== V[CUR],
    commit(b) {
      V[CUR] = V[VER];
      // as far out as the push takes it now, not as far as `amp` would let it
      let l = 0, r = 0, u = 0, d = 0;
      for (let q = 0; q < D.length; q += 2) { const x = D[q], y = D[q + 1]; if (x < l) l = x; if (x > r) r = x; if (y < u) u = y; if (y > d) d = y; }
      b[0] = tiles ? lx : lx - Math.ceil(-l); b[1] = ly - Math.ceil(-u); b[2] = lx + span0 + (tiles ? 0 : Math.ceil(r)); b[3] = ly + h + Math.ceil(d);
    },
    draw(T, x0, y0, x1, y1) {
      const slide = V[SLIDE], c0 = x0 - lx + px, c1 = x1 - lx + px, i0 = (c0 / cell) | 0;
      for (let y = y0; y < y1; y++) {
        const r = y - ly + amp, j = (r / cell) | 0, v = r / cell - j, o0 = y * T.W + lx - px + T.org;
        for (let i = i0, c = c0, p = (j * nx + i0) * 2, q = p + nx * 2; c < c1; i++, p += 2, q += 2) {
          // the push at both ends of this span of the row; each px is FETCHED from where it came from, so there are no holes
          const ax = D[p] + (D[q] - D[p]) * v, ay = D[p + 1] + (D[q + 1] - D[p + 1]) * v, bx = D[p + 2] + (D[q + 2] - D[p + 2]) * v - ax, by = D[p + 3] + (D[q + 3] - D[p + 3]) * v - ay;
          const z = Math.min(c1, (i + 1) * cell), ta = c / cell - i, tz = (z - 1) / cell - i, dy = Math.round(ay + by * ta), dx = Math.round(ax + bx * ta);
          if (!tiles && dy === Math.round(ay + by * tz) && dx === Math.round(ax + bx * tz)) {
            // one push for the whole span: a run of the art's row
            const sy = r - amp - dy, a = Math.max(c, px + dx), b = Math.min(z, px + dx + w);
            if (sy >= 0 && sy < h && b > a) span(T, o0 + a, 1, b - a, pic, sy * w + a - px - dx, 1, M_Z, 0, false);
            c = z; continue;
          }
          for (; c < z; c++) {
            const t = c / cell - i, sy = r - amp - Math.round(ay + by * t);
            if (sy < 0 || sy >= h) continue;
            let sx = c - px - Math.round(ax + bx * t);
            if (tiles) { sx = (sx - slide) % w; if (sx < 0) sx += w; } else if (sx < 0 || sx >= w) continue;
            putPx(T, o0 + c, pic, sy * w + sx, M_Z, 0, false);
          }
        }
      }
    },
  });
  const solve = (/** @type {number} */ st, /** @type {number} */ T) => {
    let moved = 0;
    if (field) for (let j = 0, q = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) {
      field.at(kx - px + i * cell, ky - amp + j * cell, O2);     // whole px: a float handed over would be a heap number
      for (let e = 0; e < 2; e++) {
        const d = O2[e] * gain * wt[q], s = d > amp ? amp : d < -amp ? -amp : d;
        moved += Math.abs(s - D[q * 2 + e]); D[q * 2 + e] = s;
      }
    }
    if (drift !== 0) {
      const t = V[HZ] > 0 ? st / V[HZ] : st / 1e4, go = T > 0 ? (Math.sign(drift) * Math.max(1, Math.round((Math.abs(drift) * T) / w)) * w * t) / T : drift * t, to = Math.round(go) % w;
      if (to !== V[SLIDE]) { moved += Math.abs(to - V[SLIDE]) * nx * ny; V[SLIDE] = to; }
    }
    if (moved > 0) { V[VER]++; S.stale = true; }
    stat[0] = moved / (nx * ny);
  };
  let uploads = 0;
  const kit = {
    kind: 'warp', family: 'painted', bounds: new Float32Array([kx - px, ky - amp, fw, fh]), count: nx * ny, reactive: false, stat, field, art, w: span0, h, always: true,
    /** @type {import('./core.js').Plane | null | undefined} */ plane: undefined,
    get x() { return kx; }, get y() { return ky; }, get uploads() { return uploads; },
    /** px the painting has slid, 0 … its width */ get slid() { return V[SLIDE]; },
    /** Where the px that was painted at (x, y) is drawn now: a path, for what sits on it or hangs from it. @param {number} x @param {number} y */
    spot(x, y) {
      const c0 = Math.round(x) - kx, r0 = Math.round(y) - ky;
      const path = /** @type {import('../core/plugs.js').Path} */ ((_, out) => {
        // a drawn px was fetched from where it came from: the other way round in a few steps
        const from = tiles ? (((c0 + V[SLIDE]) % w) + w) % w : c0; let c = from, r = r0;
        for (let k = 0; k < 8; k++) {
          const gx = Math.max(0, Math.min(nx - 1.001, (c + px) / cell)), gy = Math.max(0, Math.min(ny - 1.001, (r + amp) / cell)), i = gx | 0, j = gy | 0, u = gx - i, v = gy - j, p = (j * nx + i) * 2, q = p + nx * 2;
          const ax = D[p] + (D[q] - D[p]) * v, ay = D[p + 1] + (D[q + 1] - D[p + 1]) * v, bx = D[p + 2] + (D[q + 2] - D[p + 2]) * v, by = D[p + 3] + (D[q + 3] - D[p + 3]) * v;
          const C = from + Math.round(ax + (bx - ax) * u), R = r0 + Math.round(ay + (by - ay) * u);
          if (C === c && R === r) break;
          c = C; r = R;
        }
        out[0] = kx + c; out[1] = ky + r; if (out.length > 2) out[2] = 0;
      });
      path.now = true;
      return path;
    },
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      const T = ctx.v[CLOOP];
      let t = ctx.v[CT];
      if (T !== V[LT]) { V[LT] = T; V[HZ] = stepRate(hz0, T); V[STEP] = -1; }
      if (T > 0) t -= Math.floor(t / T) * T;
      if (field && field.update) field.update(dt, ctx);         // a field nobody added to the manager still steps (once a tick)
      const st = V[HZ] > 0 ? Math.floor(t * V[HZ] + late + 1e-6) : Math.round(t * 1e4);
      if (st !== V[STEP]) { V[STEP] = st; solve(st, T); } else stat[0] = 0;
    },
    compose() { return S.flush(); },
    /** @param {any} r */
    sync(r) { S.flush(); uploads += S.upload(r, name); },
    /** Stop: a rect that was lifted goes back as it was painted, art of your own goes out of the layer (what lay under it comes back). */
    remove() { if (o.art) { item.live = false; S.stale = true; S.flush(); } else { D.fill(0); V[SLIDE] = 0; S.settle(item); } },
    reset() { D.fill(0); V[SLIDE] = 0; V[STEP] = -1; V[VER]++; S.stale = true; stat[0] = stat[1] = 0; },
  };
  S.flush();
  return onPlane(/** @type {any} */ (kit), o.plane, kx, ky);
}

const WARP_OPTIONS = takes('createWarp', 'layer name x y w h art z pieces field axis pin amp gain heal bend hz phase cell drift stretch volume bulge react unit plane', '', { react: 'reach gain f z' });

/**
 * A WARP: a rect of px you painted, whose rows (or columns) are shifted by a displacement FIELD, in whole px, with one edge
 * held still. It is the general soft mover: a drape, a banner, an awning's skirt, a frond, a hanging mass, a tent
 * wall, a membrane, a soft body, the mirrored band under a waterline. No re-bake: the px are lifted once and written
 * back shifted when the field's held step changes (`hz` times a second), so the layer uploads one rect per step.
 * MANY OF THEM all repaint on the same tick, a spike `hz` times a second. `phase` (0..1 of a step) moves a kit's steps to
 * another tick: give each its own (hash2(i, 1)) and the work lies evenly over the ticks, whether they overlap or not.
 *
 *   const w = life.add(createWarp({ layer, name, x, y, w, h, field: air, axis: 'rows', pin: 'top', amp: 3 }));
 *
 * `art`: what to warp (its top-left at x, y); without it the rect x, y, w, h is LIFTED out of the layer (only px in the
 * depth band `z`: [near, far], when given) and the hole it leaves is healed, behind the thing, from the backdrop on either
 * side of it; at the layer's edge, where the thing goes on past the frame, from its own last px (`heal: false` leaves it
 * empty: the layers behind show through where the thing moves away). A cloth with detail up to the frame's edge: paint it as
 * `art`, `amp` px wider on either side. `axis`: 'rows' = each row slides sideways by the field's dx (a thing that
 * hangs or stands); 'cols' = each column slides up and down by its dy (a thing stretched sideways: a banner on a
 * pole, a surface). `pin`: the edge that stays as painted. It is an edge the lines are STACKED from: top | bottom
 * with axis 'rows' (default top), left | right with axis 'cols' (default left); or ends (both ends of the stack
 * still, the middle moves most) | none, with either axis. A pin across the axis (bottom with 'cols', left with
 * 'rows') or an unknown axis or pin throws, naming the pairs that go together. The shift grows from the pinned edge
 * as (distance)^`bend` (1.5). `gain`
 * multiplies the field (1); `amp` is the most px a line may leave its place (3 at 640x360: it also sizes the
 * footprint). Neighbouring lines never differ by more than 1 px, so the painting never tears.
 * `stretch`: how many extra LINES the stack may take: ROWS with axis 'rows' (the painting grows or shrinks in
 * HEIGHT, from pin top | bottom), COLUMNS with axis 'cols' (it grows or shrinks in WIDTH, from pin left | right).
 * stretchTo(s) then squashes or stretches the painting by repeating or dropping whole lines from the pinned edge
 * (s 0.5 … 1 + stretch / lines): a squash on landing, a breath, a pulse. A thing that breathes or squashes UP AND
 * DOWN is axis 'rows', pin 'bottom'. ONE LINE IS 1 PX of travel, and under 2 px a move does not read at 1×: a breath
 * or a pulse moves the free edge 2 lines or more between its two ends (`stretch: 2` and stretchTo between 1 and
 * 1 + 2 / lines, or `stretch: 1` and stretchTo between 1 − 1 / lines and 1 + 1 / lines); a one-line stretch from
 * rest is a 1 px flicker. A stretchTo past what `stretch` allows is held there, and said once on the
 * console. `volume` 0..1 (0): how much of its volume the painting keeps while it does: at 1 a stack squashed to half
 * its lines draws every line twice as long about its middle (nearest px), a stretched one thinner; `bulge` = the most
 * px a line may grow each side (a quarter of its length), which the footprint is sized for. `react: { reach, gain, f, z }`: what passes near (on a plane: your bump()) pushes it, a spring returns it.
 * `pieces`: MANY THINGS IN ONE KIT that move apart: a bed of reeds, bunting, a row of flags, roots, streamers. Each piece
 * reads the field at its own middle, is pinned at the edge of its own px, moves by its own length (the longest reaches
 * `amp`) and has its own `react` spring. All of them step on one tick; for things far apart, or steps spread over the
 * ticks (`phase`), a kit each costs no more.
 *   [{ art, x, y }, …]   a painting each (x, y from the kit's x, y; default 0), drawn in this order; they may cross
 *   (x, y) => id         splits the ONE painting (art px): px with the same whole number are a piece, a negative number
 *                        stays as painted. A number n = strips n px wide. What lies behind shows where two part
 * `axis: 'both'`: A MASS THAT BILLOWS. No lines: every px is carried by the field's dx and dy at its own place (a bank of
 * cloud, a crust of lava, smoke that hangs, the surface of a pond, a body seen face on). Bake the mass once and carry it:
 * baked again for every step its facets jump and it boils. `field`: long and slow, two waves across each other
 * (fieldSum) with `length` over 4 × `amp`, or it folds. It is read every `cell` px (8) and bent evenly between. `pin`
 * (none): an edge that stays, top | bottom | left | right. The outline moves too: paint past what the frame shows.
 * `drift`: px a second the painting also SLIDES sideways, coming back in at the other end, for art that tiles across its own
 * width; `w` = the width to fill with it (default: the art's). In a loop it goes a whole number of widths, one at least, so
 * the speed that can be kept is a multiple of width / loop. Steps of 1 px (`hz` = the speed: 5, 6, 7.5, 10 or 15) slide smoothest.
 * Reads the field with the coordinates the kit is given: world px, or the plane's own layer px with `plane` (rigid).
 * @param {{ layer: LayerLike, name?: string, x?: number, y?: number, w?: number, h?: number, art?: ArtLike, z?: ArrayLike<number>,
 *   pieces?: number | ((x: number, y: number) => number) | Array<{ art: ArtLike, x?: number, y?: number }>,
 *   field?: any, axis?: 'rows'|'cols'|'both', pin?: 'top'|'bottom'|'left'|'right'|'ends'|'none', amp?: number, gain?: number, heal?: boolean,
 *   bend?: number, hz?: number, phase?: number, cell?: number, drift?: number, stretch?: number, volume?: number, bulge?: number, react?: { reach?: number, gain?: number, f?: number, z?: number } | null,
 *   unit?: any, plane?: import('./core.js').PlaneOpts | import('./core.js').Plane }} o
 * @returns {LiveKit & Record<string, any>}
 */
export function createWarp(o) {
  WARP_OPTIONS(o);
  const S = stageOf(o.layer), name = layerNameOf('createWarp', o);
  const axis = o.axis ?? 'rows';
  if (axis === 'both') return warpBoth(o, S, name);
  if (axis !== 'rows' && axis !== 'cols') throw new Error(`createWarp: axis "${axis}" is not 'rows' (lines slide sideways), 'cols' (lines slide up and down) or 'both' (every px goes its own way)`);
  const rows = axis !== 'cols', lox = o.plane ? 0 : (o.layer.x ?? 0) | 0, loy = o.plane ? 0 : (o.layer.y ?? 0) | 0;
  const pin0 = o.pin ?? (rows ? 'top' : 'left');
  if (WARP_PINS.indexOf(pin0) < 0) throw new Error(`createWarp: pin "${pin0}" is not one of ${WARP_PINS.join(' | ')}`);
  if (pin0 !== 'ends' && pin0 !== 'none' && rows !== (pin0 === 'top' || pin0 === 'bottom')) {
    throw new Error(`createWarp: pin '${pin0}' does not go with axis '${axis}': the lines of axis 'rows' are stacked from 'top' or 'bottom' (they slide sideways; stretch adds rows: height), the lines of axis 'cols' from 'left' or 'right' (they slide up and down; stretch adds columns: width). 'ends' and 'none' go with both`);
  }
  const own = Array.isArray(o.pieces) ? o.pieces : null;
  let kx = Math.round(o.x ?? 0), ky = Math.round(o.y ?? 0), w = 0, h = 0;
  /** @type {ArtLike | null} */ let art = null;
  if (own) {
    if (!own.length || own.some((p) => !p || !p.art || !(p.art.albedo instanceof Uint8Array) || !(p.art.w > 0))) throw new Error('createWarp: `pieces` as a list needs at least one { art, x, y }, each with its own art (createSprite / liftArt)');
    for (const p of own) takeMaterials(o.layer, p.art);
    const xs = own.map((p) => Math.round(p.x ?? 0)), ys = own.map((p) => Math.round(p.y ?? 0)), x0 = Math.min(...xs), y0 = Math.min(...ys);
    w = Math.max(...own.map((p, i) => xs[i] + p.art.w)) - x0; h = Math.max(...own.map((p, i) => ys[i] + p.art.h)) - y0;
    kx += x0; ky += y0;
  }
  const lx = kx - lox, ly = ky - loy;
  if (!own) {
    if (o.art) { art = o.art; takeMaterials(o.layer, art); }
    else {
      if (!(/** @type {number} */ (o.w) > 0) || !(/** @type {number} */ (o.h) > 0)) throw new Error('createWarp: give `art`, `pieces`, or the rect `w`, `h` to lift out of the layer');
      S.lift();
      art = liftArt(o.layer, lx, ly, /** @type {number} */ (o.w), /** @type {number} */ (o.h), { z: o.z });
      if (o.heal !== false) healRows(S, art, lx, ly, !rows, Math.round(o.stretch ?? 0));
      S.note(lx, ly, art.w, art.h);
    }
    w = art.w | 0; h = art.h | 0;
  }
  const n = rows ? h : w, len = rows ? w : h, parts = warpPieces(o, art, rows, kx, ky, n), np = parts.length;
  const UK = scaleOf(o.unit ?? /** @type {any} */ (o.layer)).k;
  const amp = Math.max(0, Math.min(120, Math.round(o.amp ?? Math.max(1, 3 * UK)))), gain = o.gain ?? 1, bend = o.bend ?? 1.5, hz0 = o.hz ?? 10, late = (o.phase ?? 0) - Math.floor(o.phase ?? 0);
  const pin = pin0, grow = Math.max(0, Math.round(o.stretch ?? 0));
  const fromEnd = pin === 'bottom' || pin === 'right', field = o.field ?? null;
  // weight of every line of every piece: 0 at the pinned edge; a piece shorter than the longest moves less, by its length
  const wt = new Float32Array(n * np), long = parts.reduce((m, p) => Math.max(m, p.l1 - p.l0), 0);
  for (let p = 0; p < np; p++) {
    const { l0, l1, still } = parts[p], tall = l1 - l0;
    if (!still) for (let i = l0; i <= l1; i++) {
      const u = long > 0 ? (i - l0) / long : 1, full = long > 0 ? tall / long : 1;
      wt[p * n + i] = pin === 'ends' ? Math.sin(Math.PI * (tall > 0 ? (i - l0) / tall : 1)) * (tall === long ? 1 : Math.pow(full, bend)) : pin === 'none' ? 1 : Math.pow(fromEnd ? full - u : u, bend);
    }
  }
  // squash and stretch KEEP THE VOLUME when `volume` > 0: lines get longer about their middle as the stack gets
  // shorter (and thinner as it grows), by (1 / s)^volume, held to `bulge` px a side
  const vol = Math.max(0, Math.min(1, o.volume ?? 0)), bulge = vol > 0 ? Math.max(0, Math.round(o.bulge ?? len * 0.25)) : 0;
  const px = (rows ? amp : grow) + (rows ? bulge : 0), py = (rows ? grow : amp) + (rows ? 0 : bulge), fw = w + px * 2, fh = h + py * 2;
  const shifts = new Int8Array(n * np), V = new Float64Array(9), VER = 0, CUR = 1, STEP = 2, WANT = 3, HZ = 4, LT = 5, BLOW = 6, FLAP = 7, WILD = 8;
  const PX = new Float64Array(np), PV = new Float64Array(np);   // the push spring of every piece: place, speed
  const NL = new Int32Array(2);                                 // lines drawn now, lines wanted
  NL[0] = NL[1] = n; V[STEP] = -1; V[WANT] = 1; V[HZ] = hz0; V[LT] = -1;
  const re = o.react || null, rReach = re ? re.reach ?? 14 * UK : 0, rGain = re ? re.gain ?? 0.5 : 0, rF = re ? re.f ?? 1.6 : 0, rZ = re ? re.z ?? 0.3 : 0;
  const stat = new Float32Array(2), REACH = new Int32Array(np * 2);   // REACH: how far along the lines each piece is drawn now, from, to
  /** where a line's length goes when its stack is squashed or stretched and keeps its volume: k = (n / m)^volume, held to the footprint */
  const longer = () => { const m = NL[0], k = vol > 0 && m !== n ? Math.pow(n / m, vol) : 1; return k > 1 + (2 * bulge) / len ? 1 + (2 * bulge) / len : k; };
  const extOf = (/** @type {number} */ kv) => (kv === 1 ? 0 : Math.max(-(len >> 1) + 1, Math.round((len * (kv - 1)) / 2)));
  const item = S.add({
    changed: () => V[VER] !== V[CUR],
    commit(b) {
      V[CUR] = V[VER]; NL[0] = NL[1];
      // across the lines: as many as are drawn now; along them: as far as the shifts reach now, not as far as `amp` would let them
      const m = NL[0], ext = Math.abs(extOf(longer())), a0 = fromEnd ? n - m : 0;   // (longer lines push a piece away from the middle, shorter ones pull it in)
      let lo = Infinity, hi = -Infinity;
      for (let p = 0; p < np; p++) {
        const { oc, c0, c1, l0, l1 } = parts[p], base = p * n;
        let a = 0, z = 0;
        for (let i = l0; i <= l1; i++) { const d = shifts[base + i]; if (d < a) a = d; if (d > z) z = d; }
        a += oc + c0 - ext; z += oc + c1 + ext;
        REACH[p * 2] = a; REACH[p * 2 + 1] = z;
        if (a < lo) lo = a; if (z > hi) hi = z;
      }
      if (rows) { b[0] = lx + lo; b[1] = ly + a0; b[2] = lx + hi; b[3] = ly + a0 + m; } else { b[0] = lx + a0; b[1] = ly + lo; b[2] = lx + a0 + m; b[3] = ly + hi; }
    },
    draw(T, x0, y0, x1, y1) {
      // u runs across the lines, v along them; dv: words from px to px of the sheet that way
      const W = T.W, m = NL[0], s = m / n, kv = longer(), ext = extOf(kv), half = (len - 1) / 2, dv = rows ? 1 : W;
      const ua = rows ? y0 - ly : x0 - lx, ub = rows ? y1 - ly : x1 - lx, va = rows ? x0 - lx : y0 - ly, vb = rows ? x1 - lx : y1 - ly, org = ly * W + lx + T.org;
      for (let p = 0; p < np; p++) {
        if (REACH[p * 2] >= vb || REACH[p * 2 + 1] <= va) continue;
        // a piece: its art, where that art starts in the kit (along a line `oc`, across the lines `ol`), the px of it that count
        const { pic, lab, id, oc, ol, c0, c1, l0, l1 } = parts[p], sw = pic.w, ds = rows ? 1 : sw;
        for (let u = ua; u < ub; u++) {
          // line j of the drawn stack (counted from the pinned edge) shows source line si
          const j = fromEnd ? n - 1 - u : u;
          if (j < 0 || j >= m) continue;
          const k = Math.min(n - 1, Math.floor(j / s)), si = fromEnd ? n - 1 - k : k, at = org + (rows ? u * W : u);
          if (si < l0 || si > l1) continue;
          const d = shifts[p * n + si] + oc, s0 = rows ? (si - ol) * sw : si - ol;
          if (ext !== 0) {
            for (let v = Math.max(va, d - oc - ext), e = Math.min(vb, d - oc + len + ext); v < e; v++) {
              const c = Math.round((v - d + oc - half) / kv + half) - oc;
              if (c >= c0 && c < c1 && (lab === null || lab[s0 + c * ds] === id)) putPx(T, at + v * dv, pic, s0 + c * ds, M_Z, 0, false);
            }
            continue;
          }
          const a = Math.max(va, d + c0), z = Math.min(vb, d + c1);
          if (lab === null) { if (z > a) span(T, at + a * dv, dv, z - a, pic, s0 + (a - d) * ds, ds, M_Z, 0, false); continue; }
          for (let v = a; v < z; v++) { const c = s0 + (v - d) * ds; if (lab[c] === id) putPx(T, at + v * dv, pic, c, M_Z, 0, false); }
        }
      }
    },
  });
  /** the shift of every line of every piece from the field (and its push spring), continuous from the pinned edge */
  const solve = () => {
    let moved = 0;
    for (let p = 0; p < np; p++) {
      const { l0, l1, at, still } = parts[p], base = p * n;      // `at`: whole px, a float handed to field.at would be a heap number
      if (still) continue;
      for (let q = 0, prev = 0; q <= l1 - l0; q++) {
        const i = fromEnd ? l1 - q : l0 + q;
        let d = PX[p];
        if (field) { if (rows) field.at(at, ky + i, O2); else field.at(kx + i, at, O2); d += (rows ? O2[0] : O2[1]) * gain; }
        // a gust of a cue takes it past its usual sway: aside and shaken where its lines lie one over the other, shaken alone where they stand
        if (V[WILD] > 0) d += rows ? V[BLOW] * (1 + 0.32 * Math.sin(V[FLAP] - q * 0.2)) : V[WILD] * 0.45 * Math.sin(V[FLAP] - q * 0.24);
        const most = Math.min(120, amp + V[WILD]);
        let s = Math.round(d * wt[base + i]);
        s = s > most ? most : s < -most ? -most : s;
        if (q > 0) s = s > prev + 1 ? prev + 1 : s < prev - 1 ? prev - 1 : s;   // never tears
        if (s !== shifts[base + i]) { moved += Math.abs(s - shifts[base + i]); shifts[base + i] = s; }
        prev = s;
      }
    }
    const m = Math.max(1, Math.min(n + grow, Math.round(n * V[WANT])));
    if (m !== NL[1]) { moved += Math.abs(m - NL[1]); NL[1] = m; }
    if (moved) { V[VER]++; S.stale = true; }
    stat[0] = moved;
  };
  let uploads = 0;
  const kit = {
    /** `shifts`: n per piece, piece after piece */
    kind: 'warp', family: 'painted', bounds: new Float32Array([kx - px, ky - py, fw, fh]), count: n, pieces: np, reactive: !!re, stat, shifts, field, art, w, h,
    always: true,
    /** @type {import('./core.js').Plane | null | undefined} */ plane: undefined,
    get x() { return kx; },
    get y() { return ky; },
    get uploads() { return uploads; },
    /** lines drawn now along the stretch axis (n at rest) */
    get lines() { return NL[1]; },
    /** Where the px that was painted at (x, y) is drawn now: a path, for what sits on it or hangs from it. @param {number} x @param {number} y */
    spot(x, y) {
      const line = Math.max(0, Math.min(n - 1, Math.round(rows ? y - ky : x - kx))), v = Math.round(rows ? x - kx : y - ky), half = (len - 1) / 2;
      // (of the pieces that reach over it the one that is drawn last)
      let own = 0; for (let p = 0; p < np; p++) { const { oc, c0, c1, l0, l1 } = parts[p]; if (line >= l0 && line <= l1 && v >= oc + c0 && v < oc + c1) own = p; }
      const path = /** @type {import('../core/plugs.js').Path} */ ((_, out) => {
        const s = NL[1] / n, kv = longer(), k = fromEnd ? n - 1 - line : line, j = Math.ceil(k * s), u = fromEnd ? n - 1 - j : j, to = (kv === 1 ? v : Math.round((v - half) * kv + half)) + shifts[own * n + line];
        out[0] = kx + (rows ? to : u); out[1] = ky + (rows ? u : to); if (out.length > 2) out[2] = 0;
      });
      path.now = true;
      return path;
    },
    /** Squash (< 1) or stretch (> 1) the stack of lines from the pinned edge (rows: its height, cols: its width); held
     *  to what `stretch` allows (1 + stretch / lines), and said once when it is asked for more. @param {number} s */
    stretchTo(s) {
      V[WANT] = s > 0 ? s : 1;
      if (!SAID.stretch && Math.round(n * V[WANT]) > n + grow) {
        SAID.stretch = 1;
        if (typeof console !== 'undefined') console.warn(`[painted] createWarp.stretchTo(${s}): this warp has ${n} ${rows ? 'rows' : 'columns'} and \`stretch: ${grow}\`, so it is held at ${n + grow} lines (stretchTo ${Math.round((1 + grow / n) * 1000) / 1000}); give createWarp \`stretch\` the extra ${rows ? 'rows' : 'columns'} it may take (${Math.round(n * V[WANT]) - n} for this call)`);
      }
    },
    /** a body or an impact passes (the manager calls it): the push spring is kicked, of the pieces it is near */
    bump(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ vx, /** @type {number} */ vy) {
      if (!re) return false;
      for (let p = 0; p < np; p++) if (np === 1 || Math.abs((rows ? x : y) - parts[p].at) <= rReach + (parts[p].c1 - parts[p].c0) / 2) PV[p] += (rows ? vx : vy) * rGain * 0.25;
      return true;
    },
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      let t = ctx.v[CT];
      const T = ctx.v[CLOOP];
      if (T !== V[LT]) { V[LT] = T; V[HZ] = stepRate(hz0, T); V[STEP] = -1; }
      if (T > 0) t -= Math.floor(t / T) * T;
      if (field && field.update) field.update(dt, ctx);         // a field nobody added to the manager still steps (once a tick)
      if (re && !(T > 0) && dt > 0) {
        const om = TAU * rF;
        for (let p = 0; p < np; p++) {
          const P = parts[p], mid = (P.l0 + P.l1 + 1) * 0.5, target = (np === 1 ? ctx.dist.push(kx + w * 0.5, ky + h * 0.5, rReach) : rows ? ctx.dist.push(P.at, ky + mid, rReach) : ctx.dist.push(kx + mid, P.at, rReach)) * rGain;
          PV[p] += ((target - PX[p]) * om * om - PV[p] * 2 * rZ * om) * dt; PX[p] += PV[p] * dt;
        }
      } else if (T > 0) { PX.fill(0); PV.fill(0); }
      const st = V[HZ] > 0 ? Math.floor(t * V[HZ] + late + 1e-6) : Math.round(t * 1e4);
      if (st === V[STEP]) { stat[0] = 0; return; }
      V[STEP] = st;
      if (field && ctx.cues && ctx.cues.length) {                // something happens (live/cue.js): read at this step's own time, so that a jump shows the same
        FEEL[F_X] = kx + w * 0.5; FEEL[F_Y] = ky + h * 0.5; FEEL[F_LATE] = V[HZ] > 0 ? t - (st - late) / V[HZ] : 0; FEEL[F_A] = 1.1; cueBlow(ctx.cues);
        const most = Math.min(40 * UK, Math.max(8 * UK, 0.2 * n)) * (/** @type {any} */ (kit).hears ?? 1);     // (a fifth of its lines: a long cloth goes farther)
        V[BLOW] = FEEL[F_OUT] * most; V[WILD] = Math.abs(V[BLOW]); V[FLAP] = TAU * 3.3 * FEEL[F_AGE];
      }
      solve();
    },
    compose() { return S.flush(); },
    /** @param {any} r */
    sync(r) { S.flush(); uploads += S.upload(r, name); },
    /** Stop: a rect that was lifted goes back as it was painted, art of your own goes out of the layer (what lay under it comes back). */
    remove() { if (o.art || own) { item.live = false; S.stale = true; S.flush(); } else { shifts.fill(0); NL[1] = n; S.settle(item); } },
    reset() { shifts.fill(0); NL[1] = n; V[WANT] = 1; PX.fill(0); PV.fill(0); V[STEP] = -1; V[VER]++; S.stale = true; stat[0] = stat[1] = 0; },
  };
  S.flush();
  return onPlane(/** @type {any} */ (kit), o.plane, kx, ky);
}

/**
 * The pieces of a warp. pic: what it is painted with · lab, id: the px of it that belong to the piece (lab null = all) ·
 * oc, ol: where the art starts in the kit, along a line and across the lines · c0 … c1: its px along a line (art
 * coordinates) · l0 … l1: its first and last line (kit coordinates) · at: where along the line it reads the field (the
 * field's own coordinates) · still: it stays as painted.
 * @param {any} o @param {ArtLike | null} art @param {boolean} rows @param {number} kx @param {number} ky @param {number} n
 * @returns {Array<{ pic: Pic, lab: Int32Array | null, id: number, oc: number, ol: number, c0: number, c1: number, l0: number, l1: number, at: number, still: boolean }>}
 */
function warpPieces(o, art, rows, kx, ky, n) {
  const base = rows ? kx : ky;
  if (art && o.pieces == null) {
    const len = (rows ? art.w : art.h) | 0;
    return [{ pic: picOf(art, 0, 0), lab: null, id: 0, oc: 0, ol: 0, c0: 0, c1: len, l0: 0, l1: n - 1, at: base + (len >> 1), still: false }];
  }
  /** @type {any[]} */ const out = [];
  /** the extent of the px of `src` that `mine` takes, as a piece (an art without such px makes none) */
  const add = (/** @type {ArtLike} */ src, /** @type {Int32Array | null} */ lab, /** @type {number} */ id, /** @type {number} */ ox, /** @type {number} */ oy) => {
    const sw = src.w | 0, sh = src.h | 0, U = src.aux;
    let c0 = Infinity, c1 = -1, l0 = Infinity, l1 = -1;
    for (let y = 0, i = 0; y < sh; y++) for (let x = 0; x < sw; x++, i++) {
      if (U[i * 4] === 0 || (lab !== null && lab[i] !== id)) continue;
      const c = rows ? x : y, l = rows ? y : x;
      if (c < c0) c0 = c; if (c > c1) c1 = c; if (l < l0) l0 = l; if (l > l1) l1 = l;
    }
    if (c1 < 0) return;
    const oc = rows ? ox : oy, ol = rows ? oy : ox;
    out.push({ pic: picOf(src, 0, 0), lab, id, oc, ol, c0, c1: c1 + 1, l0: l0 + ol, l1: l1 + ol, at: base + oc + ((c0 + c1 + 1) >> 1), still: lab !== null && id < 0 });
  };
  if (!art) {
    const x0 = kx - Math.round(o.x ?? 0), y0 = ky - Math.round(o.y ?? 0);
    for (const p of o.pieces) add(p.art, null, 0, Math.round(p.x ?? 0) - x0, Math.round(p.y ?? 0) - y0);
  } else {
    const w = art.w | 0, h = art.h | 0, lab = new Int32Array(w * h), ids = new Set();
    if (typeof o.pieces !== 'function' && !(o.pieces >= 1)) throw new Error('createWarp: `pieces` is a list of { art, x, y }, a function (x, y) => id, or the width of strips in px (1 or more)');
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      if (art.aux[i * 4] === 0) continue;
      const id = typeof o.pieces === 'function' ? Math.floor(o.pieces(x, y)) : Math.floor((rows ? x : y) / o.pieces);
      ids.add(lab[i] = id >= 0 ? id : -1);
    }
    for (const id of [...ids].sort((a, b) => a - b)) add(art, lab, id, 0, 0);
  }
  if (!out.length) throw new Error('createWarp: the pieces have no painted px');
  return out;
}
