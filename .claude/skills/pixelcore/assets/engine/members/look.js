// @ts-check
// members/look — WHAT ONE OF THEM LOOKS LIKE: `look` of createMembers, for every way.
//
//   look: (b, m) => b.rect(m.x, m.y, 2, 1, m.colors)            // a drawing of your own; m is one record, used again (Member, core/plugs.js):
//          x, y px · turn radians · face 1 or -1 · size px (`size`) · frame of its beat · colors: the one of `colors` it was dealt · i its number
//   look: tinySprite({ … })                                     // rows of letters (anim/tiny.js) · createStamps(…), for walking
//   look: [A, B, [FAR, NEAR]]                                   // a list is dealt in turn; a list in it is one thing at several sizes, far to near
//   look: 'dot'                                                 // a body: rects by size, heading and picture. 'dot', 'dash' or a row
//   look: { rest, alt, fly }                                    // poses: runs of px, for homing
//   look: { draw: A, beat: 2, deal: 'depth' }                   // or a row of all that can be said:
//
//   draw | body | poses   what draws it, as above
//   beat 0        rounds of its pictures a second: wings, tails, the frames of a sprite. [5, 1]: from how many px on (a wing beat of one px
//                 cannot be seen as one, and thousands of them shimmer; smaller ones keep one picture for life)
//   dirs 8        headings a drawing of your own has: 1 (never turned, any look), 8, 16 or 32 · frames 1: pictures in its beat · reach 16: px
//                 from (x, y) to its farthest px
//   deal          'depth' the nearest have the first of `colors` (bodies) · 'own' each keeps the one it was dealt (all others)
//   gait          for walking: how what you draw yourself gets along, as a sprite has it: { pace px/s, step px of ground to a frame, frames, dirs, halts, loads }
//   light -1      for walking: the side the light comes from, of the small figures
//
// COLORS (`colors` of createMembers): of a body one number each, nearest first, or a list of its tones; of what has names for its colours (a
// sprite, a figure) sets of them, [{ coat: 0x… }, …]; of poses the numbers its runs name; of a drawing of your own anything: it gets one.
//
// A BODY is a row: { sizes: [{ right, diag, down }, …], beats: 1, fixed: false }: one drawing for each size from 1 px on, 7 at most (the last serves
// for those after it), of the heading right, down-right and down (the others are these mirrored; without diag and down it faces left and
// right only), each in one to three pictures (a beat runs through the first, second, third, second). A picture is a flat list of rects
// [dx, dy, w, h, step of its tones, …]. beats: from how many px on it beats. fixed: a row's size stays in px when the frame is another.
// POSES are { rest, alt, fly: [up, level, down] }, each a flat list of runs [dx, dy, w, number of a colour, …], facing right from (0, 0).

import { takes, wordOf } from '../core/options.js';

/** @typedef {{ x: number, y: number, turn: number, size: number, face: number, frame: number, age: number, level: number, i: number, colors: any, from: any }} Member
 * @typedef {{ draw: (b: any, m: Member) => any, frames: number, dirs: number, reach: number, colors: any }} Drawer
 * @typedef {{ right: ArrayLike<ArrayLike<number>>, diag?: ArrayLike<ArrayLike<number>>, down?: ArrayLike<ArrayLike<number>> }} Drawing
 * @typedef {{ sizes: ArrayLike<Drawing>, fixed?: boolean, beats?: number }} Body
 * @typedef {{ rest: ArrayLike<number>, alt?: ArrayLike<number>, fly?: ArrayLike<ArrayLike<number>> }} Poses */

const LOOK = takes('look', 'draw body poses beat frames dirs reach deal light gait');
/** the order in which a beat runs through three pictures */
export const FLAP = [0, 1, 2, 1];

/** a made thing that draws itself: a tinySprite, stamps @param {any} v */
const made = (v) => typeof v.draw === 'function' && (v.def !== undefined || typeof v.cycle === 'function');
/** A look, however it is given, as the row it is short for. @param {any} v @returns {Record<string, any>} */
export function lookRow(v) {
  if (v === undefined || v === null) return {};
  if (typeof v === 'function' || Array.isArray(v) || made(v)) return { draw: v };
  if (typeof v === 'string' || v.sizes) return { body: v };
  if (v.rest || v.fly) return { poses: v };
  LOOK(v);
  if (v.deal !== undefined) wordOf('look: deal', v.deal, ['depth', 'own']);
  return v;
}
/** The caller's look over that of a row: another drawing takes the place of the row's, whatever kind that is. @param {any} row @param {any} own */
export function lookOver(row, own) {
  const r = { ...lookRow(row) }, o = Object.fromEntries(Object.entries(lookRow(own)).filter(([, v]) => v !== undefined));
  if (o.poses) o.poses = { ...r.poses, ...o.poses };
  if (o.draw || o.body || o.poses) r.draw = r.body = r.poses = undefined;
  return { ...r, ...o };
}
/** is it a tinySprite? @param {any} s */
export const isSprite = (s) => !!s && s.def !== undefined && typeof s.tint === 'function';
/** is it what createStamps gave? @param {any} s */
export const isStamps = (s) => !!s && typeof s.cycle === 'function';

/** @returns {Member} */
export const newMember = () => ({ x: 0, y: 0, turn: 0, size: 1, face: 1, frame: 0, age: 0, level: 1, i: 0, colors: null, from: null });
/** a heading in eighths of a turn, in halves and quarters where there are 16 or 32 (exact, whatever the radians were rounded to) @param {number} turn */
const eighths = (turn) => Math.round((turn * 16) / Math.PI) / 4;

// ---- what draws itself -----------------------------------------------------------------------------------------------

/** One drawing in one set of colours. @param {any} s @param {Record<string, any>} L the look it is in @param {any} colors @returns {Drawer} */
export function drawer(s, L, colors) {
  if (typeof s === 'function') return { draw: s, frames: L.frames ?? 1, dirs: L.dirs ?? 8, reach: L.reach ?? 16, colors };
  if (isSprite(s)) {
    const t = colors ? s.tint(colors) : s;
    return { draw: (b, m) => t.draw(b, m.x, m.y, eighths(m.turn), m.frame, -1), frames: t.frames, dirs: L.dirs ?? t.dirs, reach: t.reach, colors };
  }
  if (isStamps(s)) throw new Error('look: createStamps(…) is for members that walk');
  const q = lookRow(s);
  return q.draw ? drawer(q.draw, { ...L, ...q }, colors) : q.poses ? posesDrawer(q.poses, colors) : bodyDrawer(q.body, colors);
}
/** what each of `colors` is for a drawing: one of them each, but the runs of a pose name the numbers of one list @param {any} s @param {ArrayLike<any> | null | undefined} colors @returns {any[]} */
export function setsOf(s, colors) {
  if (!colors?.length) return [null];
  const sets = Array.from(colors);
  if (isSprite(s) && typeof sets[0] !== 'object') throw new Error('look: the colours of a sprite are sets of its names: colors: [{ coat: 0x… }, …]');
  return typeof sets[0] === 'number' && lookRow(s).poses ? [sets] : sets;
}
/**
 * What draws them, however many kinds there are: [kind][size, far to near][set of colours].
 * @param {Record<string, any>} L @param {ArrayLike<any> | null | undefined} colors @returns {Drawer[][][]}
 */
export const castOf = (L, colors) => [L.draw ?? L.poses ?? L.body].flat().map((e) => [e].flat().map((s) => setsOf(s, colors).map((c) => drawer(s, L, c))));

// ---- bodies ----------------------------------------------------------------------------------------------------------

/** sizes a body has a drawing for, at most */
export const BODY_SIZES = 7;
const UPTO = Array.from({ length: BODY_SIZES }, (_, k) => k + 1), sized = (/** @type {number[][][][]} */ a) => a.map(([right, diag, down]) => ({ right, diag, down }));
/** the two that are no thing's: a speck, and a stroke along its way @type {Record<string, Body>} */
const PLAIN = {
  dot: { sizes: sized(UPTO.map((n) => { const c = Math.ceil(n / 2), all = [[0, 0, c, c, 0]]; return [all, all, all]; })), fixed: true },
  dash: { sizes: sized(UPTO.map((n) => {
    const a = -(n >> 1), m = Math.max(1, Math.round(n * 0.75)), step = UPTO.slice(0, m).flatMap((k) => [k - 1 - (m >> 1), k - 1 - (m >> 1), 1, 1, 0]);
    return [[[a, 0, n, 1, 0]], [step], [[0, a, 1, n, 0]]];
  })) },
};
/** a body from its word or from a row @param {any} b @returns {Body} */
export function bodyRow(b) {
  const row = typeof b === 'string' ? PLAIN[b] : b;
  if (!row?.sizes?.length || !Array.from(row.sizes).every((s) => s.right?.length)) throw new Error(`look: no body "${typeof b === 'string' ? b : typeof b}" (dot, dash, or a row { sizes: [{ right: [[dx, dy, w, h, tone]] }] }; what draws itself is a look as it is)`);
  return row;
}
/** rects for every heading, pose and size: [heading | pose << 3 | size << 5] @param {Body} body @returns {Int8Array[]} */
export function bodyTables(body) {
  /** @type {Int8Array[]} */ const out = [];
  for (let h = 0; h < 8; h++) for (let pose = 0; pose < 3; pose++) for (let size = 0; size <= BODY_SIZES; size++) {
    const { right, diag, down } = body.sizes[Math.min(Math.max(1, size), body.sizes.length) - 1], turns = !!(diag && down), mx = h >= 3 && h <= 5, my = turns && h >= 5;
    const of = /** @type {any} */ (!turns ? right : h & 1 ? diag : h === 2 || h === 6 ? down : right), a = Int8Array.from(of[Math.min(pose, of.length - 1)]);
    for (let k = 0; k < a.length; k += 5) { if (mx) a[k] = 1 - a[k] - a[k + 2]; if (my) a[k + 1] = 1 - a[k + 1] - a[k + 3]; }
    out[h | pose << 3 | size << 5] = a;
  }
  return out;
}
/** a body as something that draws itself, one at a time @param {any} body @param {any} colors @returns {Drawer} */
function bodyDrawer(body, colors) {
  const T8 = bodyTables(bodyRow(body)), own = colors ?? 0x909090;
  return { frames: 4, dirs: 8, reach: BODY_SIZES + 1, colors: own, draw(b, m) {
    const T = T8[(Math.round((m.turn * 4) / Math.PI) & 7) | FLAP[m.frame & 3] << 3 | Math.max(1, Math.min(BODY_SIZES, Math.round(m.size))) << 5], c = m.colors ?? own;
    for (let k = 0; k < T.length; k += 5) b.rect(m.x + T[k], m.y + T[k + 1], T[k + 2], T[k + 3], typeof c === 'number' ? c : c[Math.min(c.length - 1, T[k + 4])]);
  } };
}

// ---- poses -----------------------------------------------------------------------------------------------------------

/** the runs of a pose at whole px, mirrored for face -1 */
export const runs = (/** @type {any} */ b, /** @type {ArrayLike<number>} */ T, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ f, /** @type {ArrayLike<number>} */ colors) => {
  for (let k = 0; k < T.length; k += 4) b.rect(f > 0 ? x + T[k] : x - T[k] - T[k + 2] + 1, y + T[k + 1], T[k + 2], 1, colors[T[k + 3]]);
};
/** Poses with nothing left out. @param {any} p @returns {{ rest: ArrayLike<number>, alt: ArrayLike<number>, fly: ArrayLike<number>[] }} */
export function posesOf(p) {
  if (!p?.rest) throw new Error('look: poses need { rest }, and may have alt and fly');
  const fly = p.fly ?? [p.rest];
  return { rest: p.rest, alt: p.alt ?? p.rest, fly: [fly[0], fly[1] ?? fly[0], fly[2] ?? fly[0]] };
}
/** poses as something that draws itself on the wing @param {any} p @param {any} colors @returns {Drawer} */
function posesDrawer(p, colors) {
  const { fly } = posesOf(p), own = colors ?? [0x303030, 0x1c1c1c, 0x9a9a9a];
  return { frames: 4, dirs: 8, reach: 12, colors: own, draw: (b, m) => runs(b, fly[FLAP[(m.frame + 1) & 3]], m.x, m.y, m.face, m.colors ?? own) };
}
