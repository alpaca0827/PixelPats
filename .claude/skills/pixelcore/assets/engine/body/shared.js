// @ts-check
// body/shared — what the ways of createBody (../body.js) have in common: a row laid over a row, the check of the names in it, and the common
// words, which are laid on what a way has made: a place, a heading, joints as paths, feet that tell where they came down.

import { createTouches } from '../core/plugs.js';
import { takes } from '../core/options.js';
import { HERE, hereOn } from '../path/shared.js';

/** What createBody hands to a way: the caller's word, else the row's. colors: every ramp by its name; S: the scale of the frame.
 * @typedef {{ S: import('../core/scale.js').Scale, row: Record<string, any>, size?: number, colors: Record<string, any>, tone?: any, light?: any, outline?: number | null,
 *   edge?: any, slant?: number, mat?: any, shadow?: any, z?: number, name?: string, parts?: any, add?: any }} Common
 * What a way tells of the body it made. joints: name -> how many of them, near first. place: joint i of that name -> out: px right and px down of the root, the
 * way its bone points. foot: foot i -> out[2] px over its ground, out[3] px wide; where it is, joint `foot` says.
 * @typedef {{ way: string, size: number, heading: () => number, turn: (a: number) => void, joints: Record<string, number>,
 *   place: (name: string, i: number, out: Float64Array) => void, feet?: number, foot?: (i: number, out: Float64Array) => void, colors?: ArrayLike<number>,
 *   held?: { keep: () => void, swap: () => void } }} Told   held: of a way that draws from its pose, not from its last build: keep the fields of the pose; change them for the kept ones, and back
 * @typedef {{ x: number, y: number, heading: number, readonly size: number, readonly row: Record<string, any>, readonly colors: ArrayLike<number>,
 *   joint: (name: string, i?: number) => import('../core/plugs.js').Path, set: (pose: any, k?: number, o?: any) => Body, build: () => Body,
 *   draw: (r: any, x?: number, y?: number, z?: number, name?: string) => void, bounds: (x: number, y: number) => ArrayLike<number>
 * } & import('../core/plugs.js').Touched & Record<string, any>} Body */

/** numbers in a list, a function, a plain value: replaced as a whole @param {any} v */
const whole = (v) => !v || typeof v !== 'object' || Array.isArray(v) || ArrayBuffer.isView(v);

/**
 * A row, or several laid one over the other: what a later one names wins, one level deep (the length of a tail, one ramp by its name; of `parts`, one
 * number of the part it names); a list is replaced, null takes a part away. A limb is told by its `form` or by its radii `r`: by the one that came last.
 * @param {any} rows @returns {Record<string, any>}
 */
export function rowOf(rows) {
  const list = (Array.isArray(rows) ? rows : [rows]).filter(Boolean);
  for (const r of list) if (typeof r !== 'object') throw new Error(`createBody: a row is numbers by their names, { … }, or a ready one of assets/rows; got ${JSON.stringify(r)}`);
  if (list.length < 2) return list[0] ?? {};
  const out = { ...list[0] };
  for (const more of list.slice(1)) for (const k of Object.keys(more)) {
    const v = more[k], had = out[k];
    if (v === undefined) continue;
    out[k] = whole(v) || whole(had) ? v : { ...had, ...v };
    if (k === 'parts' && !whole(v) && !whole(had)) for (const p of Object.keys(v)) if (!whole(v[p]) && !whole(had[p])) out[k][p] = { ...had[p], ...v[p] };
    if (!whole(v) && v.r && !v.form && out[k].form) out[k] = { ...out[k], form: undefined };
  }
  return out;
}

/**
 * A check of the names in a row, or in a cue, as takes() is one of options. (A row is one option, however many numbers it has.)
 * @param {string} way @param {string} have @param {string} [what] @param {Record<string, string>} [other] what other drawings of the way take: the refusal says which one has it
 */
export function fields(way, have, what = 'a row', other = {}) {
  const list = new Set(have.split(' ')), who = (/** @type {string} */ k) => Object.keys(other).find((n) => other[n].split(' ').includes(k));
  return (/** @type {Record<string, any>} */ row) => { for (const k in row) if (!list.has(k)) throw new Error(`${way}: ${what} has no "${k}"${who(k) ? `: it is for drawn: '${who(k)}'` : ''} (have: ${have})`); };
}

const TAU = Math.PI * 2;
/** the side a heading looks to in the picture, as a turn @param {number} a */
export const sideOf = (a) => (Math.cos(a) < -1e-9 ? Math.PI : 0);
/** The heading of a pose record that knows a view (yaw) and, without one, a side (turn). @param {{ yaw: number, turn: number }} p */
export const headingOf = (p) => (p.yaw === p.yaw ? p.yaw : p.turn < 0 ? Math.PI : 0);
/** … and written into one: straight to a side it is the side alone. @param {{ yaw: number, turn: number }} p @param {number} a */
export const headFor = (p, a) => { p.turn = Math.cos(a) < -1e-9 ? -1 : 1; p.yaw = Math.abs(Math.sin(a)) < 1e-9 ? NaN : a; };

/** Numbers of one's own, written into the record of a pose: what it does not have is refused. @param {string} way @param {any} pose @param {any} p */
export function fill(way, pose, p) {
  for (const k in p) {
    const had = pose[k];
    if (had === undefined) throw new Error(`${way}: a pose has no "${k}" (have: ${Object.keys(pose).join(' ')})`);
    if (ArrayBuffer.isView(had)) { /** @type {Float64Array} */ (had).fill(NaN); /** @type {Float64Array} */ (had).set(p[k]); } else pose[k] = p[k];
  }
}

/**
 * The common words, laid on what a way has made: B keeps everything it had.
 * @param {any} B @param {Common} q @param {Told} W @returns {Body}
 */
export function bodyOf(B, q, W) {
  const P = new Float64Array(4), n = W.feet ?? 0, up = new Float64Array(n).fill(NaN), T = createTouches(Math.max(1, n)), WAS = new Float64Array([NaN, NaN]);
  const { build, draw, set, bounds } = B, own = 'x' in B, held = W.held;
  /** @type {any} */ let owner = null;
  /** the feet that came down since the last build: how fast is the px they fell in a tick, or the way the body went */
  const tell = () => {
    T.clear();
    if (n === 0) return;
    const dx = B.x - WAS[0], dy = B.y - WAS[1], pace = Math.min(600, Math.sqrt(dx * dx + dy * dy) * 60);
    WAS[0] = B.x; WAS[1] = B.y;
    for (let i = 0; i < n; i++) {
      /** @type {NonNullable<Told['foot']>} */ (W.foot)(i, P);
      const over = P[2], wide = P[3];
      if (over < 0.5 && up[i] >= 0.5) { W.place('foot', i, P); T.add(Math.round(B.x) + P[0], Math.round(B.y) + P[1], Math.max(Math.min(8, up[i]) * 60, pace), wide, i); }
      up[i] = over;
    }
  };
  if (!own) { B.x = 0; B.y = 0; }
  // a take shows its moment, whatever has been written into the pose since
  if (held) B.bounds = (/** @type {number} */ x, /** @type {number} */ y) => { if (!owner) return bounds(x, y); held.swap(); const b = bounds(x, y); held.swap(); return b; };
  return Object.defineProperties(B, {
    heading: { get: W.heading, set(a) { W.turn(a); B.owner = null; }, enumerable: true },
    size: { value: W.size, enumerable: true }, row: { value: q.row, enumerable: true },
    ...('colors' in B ? {} : { colors: { get: () => W.colors ?? B.fig.colors.slice(1), enumerable: true } }),
    joints: { value: W.joints, enumerable: true },
    joint: { enumerable: true, value(/** @type {string} */ name, i = 0) {
      if (!(i < W.joints[name])) throw new Error(`${W.way}: no joint "${name}"${W.joints[name] ? ` ${i} (there are ${W.joints[name]}, near first)` : ''} (have: ${Object.keys(W.joints).join(' ')})`);
      const J = new Float64Array(3), path = /** @type {import('../core/plugs.js').Path} */ ((_, out) => { const h = owner && held; if (h) h.swap(); W.place(name, i, J); if (h) h.swap(); out[0] = Math.round(B.x) + J[0]; out[1] = Math.round(B.y) + J[1]; if (out.length > 2) out[2] = J[2] - TAU * Math.round(J[2] / TAU); });
      path.now = true;
      return path;
    } },
    touches: { value: T.touches, enumerable: true }, touchedBy: { value: T.touchedBy, enumerable: true }, touched: { get: () => T.touched, enumerable: true },
    set: { enumerable: true, value(/** @type {any} */ p, /** @type {number | undefined} */ k, /** @type {any} */ more) {
      if (typeof p !== 'string' && (!p || typeof p !== 'object')) throw new Error(`${W.way}: set() takes a pose by name, or numbers of one: { … }; got ${p}`);
      set(p, k, more); B.owner = null; return B;
    } },
    build: { enumerable: true, value() { build(); tell(); B.owner = null; return B; } },
    draw: { enumerable: true, value(/** @type {any} */ r, x = B.x, y = B.y, /** @type {number | undefined} */ z, /** @type {string | undefined} */ name) { const h = owner && held; B.x = x; B.y = y; if (h) h.swap(); draw(r, x, y, z, name); if (h) h.swap(); } },
    /** it is somewhere else now, or in another second: no foot came down on the way there */
    jump: { value() { up.fill(NaN); T.clear(); } },
    /** whose moment it shows, a take's or a live motion's: they write it after their own build; a pose or a build of anybody else ends it */
    owner: { get: () => owner, set(o) { owner = o; if (o && held) held.keep(); } },
  });
}

/** The shadow of what draws one as a shift: px right and down per px of height. @param {string} way @param {any} v what `shadow` says @param {any} usual that of `true` */
export function shiftOf(way, v, usual) {
  if (v === false || v === undefined || v === null || v === true) return v === false ? null : usual;
  if (whole(v) && v.length === 2 && Number.isFinite(v[0]) && Number.isFinite(v[1])) return v;
  throw new Error(`${way}: shadow is [right, down], px per px of height, true or false; got ${JSON.stringify(v)}`);
}

/**
 * px that what goes along a line jumps from the last moment of its take to the first, its root or its nose: 0 for whole laps of a closed one.
 * @param {any} line @param {number} laps @param {number} phase @param {number} ahead px from its root to its nose, which looks along the line; 0: it does not turn with it
 * @param {number} [past] px it goes on past the end of an open line, which then has both ends out of the picture
 */
export function seamOf(line, laps, phase, ahead, past) {
  const n = line.n - 1, ends = Math.hypot(line.x[n] - line.x[0], line.y[n] - line.y[0]), closed = line.closed || ends < 2, gap = closed || past !== undefined ? 0 : ends;
  if (partOf(laps) === 0) return laps ? gap : 0;
  const total = line.len + (closed ? 0 : past ?? 0), end = phase + laps, whole = partOf(end) === 0;
  // (a lap that ends just at the end of the line has not begun the next)
  HERE[0] = (whole ? (laps > 0 ? 1 : 0) : end - Math.floor(end)) * total; hereOn(line); const x = HERE[1], y = HERE[2], tx = HERE[3], ty = HERE[4];
  HERE[0] = (partOf(phase) === 0 ? (laps > 0 ? 0 : 1) : phase - Math.floor(phase)) * total; hereOn(line);
  const dx = x - HERE[1], dy = y - HERE[2], off = Math.max(Math.hypot(dx, dy), Math.hypot(dx + ahead * (tx - HERE[3]), dy + ahead * (ty - HERE[4])));
  // on its way it may come by the end of an open line, and jumps there
  const by = Math.floor(Math.max(phase, end) - 1e-6) >= Math.ceil(Math.min(phase, end) + 1e-6) ? gap : 0;
  return Math.max(off < 0.5 ? 0 : off, by);
}
/** how far a number is from a whole one @param {number} n */
const partOf = (n) => { const d = Math.abs(n - Math.round(n)); return d < 1e-6 ? 0 : d; };

/**
 * A take of what goes along a line: every second of a loop from `loopAt`, which the way has.
 * @param {any} B @param {(t: number, T: number, way: any, laps: number, phase: number) => void} loopAt @param {{ T: number, laps: number, phase: number }} o @param {any} way
 * @param {number} [seam] px it jumps from its end to its start; 0: it closes
 */
export function along(B, loopAt, o, way, seam = 0) {
  const P = new Float64Array([NaN, 0, 0]);                                     // the second it shows, and where that was
  const take = {
    body: B, T: o.T, seam, get x() { return P[1]; }, get y() { return P[2]; },
    /** Put the body where it is at second t. @param {number} t */
    at(t) {
      const d = Math.abs(t - P[0]);
      if (B.owner !== take || !(d < 0.1 || Math.abs(o.T - d) < 0.1)) B.jump();
      loopAt(t, o.T, way, o.laps, o.phase); B.build(); B.owner = take;
      P[0] = t; P[1] = B.x; P[2] = B.y; return take;
    },
    /** @param {any} r @param {number} [dy] px lower @param {number} [z] @param {string} [name] */
    draw(r, dy = 0, z, name) { if (B.owner !== take && P[0] === P[0]) take.at(P[0]); B.draw(r, P[1], P[2] + dy, z, name); return take; },
  };
  return take;
}

/**
 * What goes on its own legs: a take along a line or on the spot, and one live step. pace(gait): px a whole stride carries it · go(k, gait, off, spot): its pose k 0..1 of a stride on, off:
 * radians its way runs beside its heading, when a take holds that, spot: it stays where it is, its feet go to and fro under it ·
 * still: its pose when it does not go. A lap has whole strides, so it closes; the way it runs is the way it looks, turned by whole `views`.
 * @param {string} way @param {any} B @param {{ pace: (gait?: string) => number, go: (k: number, gait?: string, off?: number, spot?: boolean) => void, still: () => void, slant?: number, views?: number, more?: string }} o
 */
export function walks(way, B, o) {
  const TAKE = takes(`${way}: take along a line or on the spot`, `T path laps phase x y heading pose strides${o.more ? ` ${o.more}` : ''}`), slant = Math.max(0.02, o.slant ?? 0.5), step = TAU / (o.views ?? 8);
  /** strides gone, seconds it has stood */
  let gone = 0, stood = 1, started = false;
  /** the way a px of the picture runs, as a heading @param {number} dx @param {number} dy */
  const looks = (dx, dy) => Math.round(Math.atan2(dy / slant, dx) / step) * step;
  return {
    /** One tick: it goes to (x, y). @param {number} dt @param {number} x @param {number} y */
    step(dt, x, y) {
      const dx = started ? x - B.x : 0, dy = started ? y - B.y : 0, d = Math.sqrt(dx * dx + (dy * dy) / (slant * slant)); started = true; B.x = x; B.y = y;
      if (d > 0.01) {
        gone += d / o.pace(); gone -= Math.floor(gone); stood = 0;
        // (it turns when the way is well past half of the next heading: no flicker between two)
        const off = (Math.atan2(dy / slant, dx) - B.heading) / TAU; if (Math.abs(off - Math.round(off)) * TAU > step * 0.62) B.heading = looks(dx, dy);
        o.go(gone);
      } else if ((stood += dt) > 0.12) o.still();
      return B.build();
    },
    /** @param {{ T: number, path?: any, laps?: number, phase?: number, x?: number, y?: number, heading?: number, pose?: string, strides?: number, gait?: string }} q */
    take(q) {
      TAKE(q);
      const line = q.path?.len > 0, spot = { x: q.x ?? B.x, y: q.y ?? B.y, heading: q.heading ?? B.heading, ...(line ? {} : q.path) }, pose = q.pose ?? 'walk', strides = q.strides ?? Math.max(1, Math.round(q.T));
      return along(B, (t, T, w, laps, phase) => {
        const u = t / T - Math.floor(t / T);
        if (!line) { B.x = w.x; B.y = w.y; B.heading = w.heading; const k = strides * u; if (pose === 'walk') o.go(k - Math.floor(k), q.gait, 0, true); else B.set(pose, 1); return; }
        const n = Math.max(1, Math.round((Math.abs(laps) * w.len) / o.pace(q.gait))) * u, d = laps * u + phase, s = laps < 0 ? -1 : 1;
        HERE[0] = (d - Math.floor(d)) * w.len; hereOn(w); B.x = HERE[1]; B.y = HERE[2]; B.heading = q.heading ?? looks(s * HERE[3], s * HERE[4]); o.go(n - Math.floor(n), q.gait, q.heading === undefined ? 0 : Math.atan2((s * HERE[4]) / slant, s * HERE[3]) - q.heading);
      }, { T: q.T, laps: q.laps ?? 1, phase: q.phase ?? 0 }, line ? q.path : spot, line ? seamOf(q.path, q.laps ?? 1, q.phase ?? 0, q.heading === undefined ? B.size / 2 : 0) : pose === 'walk' ? partOf(strides) * o.pace(q.gait) : 0);
    },
  };
}
