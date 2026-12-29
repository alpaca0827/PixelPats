// @ts-check
// marks/paved — a way of marks.js: THE PLANE ITSELF, laid with a pattern and drawn in perspective every frame: a road that rushes at the viewer, a runway, a
// tiled hall, the beams of a ceiling (`base` ABOVE `horizon`). Every px row shows the strip of the pattern that lies at its distance, in runs of flat colour.
//
//   life.add(createMarks({ go: paved({ horizon: 150, base: 359, far: 0, travel: 240, period: [0, 64], pattern: (u, v) =>      // 240 units a second toward us
//     Math.abs(u) > 130 ? (v < 32 ? 0 : 1) : Math.abs(u) < 3 && v < 32 ? 4 : 2 }), colors: ROAD }));      // verge in bands, tarmac, a broken middle line
//
// paved({ … })
//   horizon, base   layer y of the farthest row and of the nearest · far .25, near 1: parallax there · py 1: y parallax
//   pattern         (u, v) => an index into `colors` (a 0xRRGGBB without them), -1 a hole. u units right of the middle line, v units ahead; 1 unit = 1 px on the
//                   nearest row. Read once per whole unit when the kit is made; a far row shows the tone most of the area behind each px has: nothing shimmers
//   period [pu, pv] units after which it repeats sideways (0: never, a road) and ahead (needed: a loop closes on it) · reach 512 units each side it is read to
//   travel 0        units a second (in a loop rounded to whole periods), or (t) => units ahead: then travel(T) is whole periods past travel(0)
//   side, bend 0    px, or (t) => px: how far right of the middle line the view stands · how far to the right a curve swings the horizon row
//   focal           units from the view to the nearest row (half the view's width): more is flatter and longer
//   x, vanish       world x of the middle line on the nearest row · the view column the rows run together at (both the middle of the view)
//   smooth          the colours run dark to light, so far rows show the MEAN tone of what they cover (a chequered floor fades to its middle step)
//   solid           its z (Z.SURFACE). PLAY BAND OR NEARER only (up to .58): it changes nearly every px of itself as it goes, and a background layer must stay
//                   rigid (rigid.mjs allows 7 %). For a far ground paint a plate (paint/calm.js softField) and lay marks on it: marks/lying.js
//
// It is an object, lit like a plate that faces the viewer. It goes ahead and shears; it does not turn: a turned pattern would be re-sampled. Things on it:
// lying({ solid: the same z }), added after it.

import { takes } from '../core/options.js';
import { scaleTable } from '../core/scale.js';
import { makeStyle } from '../gfx/batch.js';
import { DEPTH, Z } from '../gfx/depth.js';
import { CT, CCAMX, CCAMY, CVW, CLOOP } from '../live/core.js';

const OPTIONS = takes('paved', 'horizon base far near py pattern period reach travel side bend focal x vanish smooth solid');
/** units of a pattern read into its map (one byte a unit) */
const MAX_CELLS = 1 << 20;
/** has a loop seam that jumps been said (once a page) */
let saidSeam = false;

/** The plane itself, in a pattern (the header).
 * @param {{ horizon?: number, base?: number, far?: number, near?: number, py?: number, pattern?: (u: number, v: number) => number, period?: ArrayLike<number>,
 *   reach?: number, travel?: number | ((t: number) => number), side?: number | ((t: number) => number), bend?: number | ((t: number) => number),
 *   focal?: number, x?: number, vanish?: number, smooth?: boolean, solid?: number }} [o] */
export const paved = (o = {}) => ({ ...o, make });
/** a row on this frame, and the caller's over it: a unit is a px of its nearest row, so the whole pattern grows @param {any} row @param {any} own @param {import('../core/scale.js').Scale} S */
make.with = (row, own, S) => {
  const r = scaleTable(row, ['horizon', 'base', 'travel', 'side', 'bend', 'focal', 'x', 'vanish'], S, ['reach', 'period']), [u, v] = [0, 1].map((i) => (row.period?.[i] > 0 ? r.period[i] / row.period[i] : S.k));
  if (row.pattern && S.k !== 1) r.pattern = (/** @type {number} */ x, /** @type {number} */ y) => row.pattern(x / u, y / v);
  return { ...r, ...own };
};
make.word = 'paved'; make.uses = 'colors';

/**
 * The pattern read once per unit, then per px row the runs of flat colour it shows, from the map of the pattern in blocks as coarse as that row needs (2^ku
 * units wide, 2^kv long, each the tone most of it has; of two equally common ones the rarer in the whole pattern, so a thin line lasts as long as it can). A
 * ceiling is the same rows counted upward.
 * @param {any} f @param {ArrayLike<number> | null} ramp @param {number} hY @param {number} bY @param {number} pFar @param {number} pNear @param {number} py @param {number} viewW
 */
function floorOf(f, ramp, hY, bY, pFar, pNear, py, viewW) {
  if (typeof f.pattern !== 'function') throw new Error('paved: pattern must be a function (u, v) => tone');
  const pu = Math.max(0, Math.round((f.period && f.period[0]) || 0)), pv = Math.round((f.period && f.period[1]) || 0);
  if (!(pv > 0)) throw new Error('paved: period is [pu, pv] in units; pv, the length ahead after which the pattern repeats, must be 1 or more (pu 0 = it never repeats sideways)');
  const reach = pu ? 0 : Math.max(1, Math.round(f.reach ?? 512)), nu = pu || reach * 2;
  if (nu * pv > MAX_CELLS) throw new Error(`paved: a pattern of ${nu} × ${pv} units is too large (${MAX_CELLS} at most: a shorter period or a smaller reach)`);
  const focal = f.focal ?? viewW / 2, smooth = !!f.smooth;
  if (smooth && !ramp) throw new Error('paved: smooth needs `colors` that run dark to light');
  if (!(focal > 0)) throw new Error('paved: focal must be over 0');
  const base = new Uint8Array(nu * pv), tones = /** @type {number[]} */ ([]), count = /** @type {number[]} */ ([]), step = /** @type {number[]} */ ([]);
  /** @type {Map<number, number>} */ const ids = new Map();
  for (let v = 0, i = 0; v < pv; v++) for (let u = 0; u < nu; u++, i++) {
    const t = f.pattern(u - reach + 0.5, v + 0.5);
    if (!(t < 0 || t >= 0)) throw new Error(`paved: pattern(${u - reach + 0.5}, ${v + 0.5}) answered ${t}, not a tone`);
    if (ramp && t >= ramp.length) throw new Error(`paved: pattern answered tone ${t}; \`colors\` has ${ramp.length} (0 to ${ramp.length - 1})`);
    const c = t < 0 ? -1 : ramp ? ramp[Math.floor(t)] : Math.floor(t);
    let id = ids.get(c);
    if (id === undefined) {
      if (tones.length === 256) throw new Error('paved: at most 256 colours');
      id = tones.length; tones.push(c); count.push(0); step.push(t < 0 ? -1 : Math.floor(t)); ids.set(c, id);
    }
    base[i] = id; count[id]++;
  }
  const nt = tones.length, hist = new Uint32Array(nt);
  /** @type {Map<number, { sv: number, mv: number, ptr: Int32Array, at: Int32Array, col: Int32Array }>} */ const maps = new Map();
  const mapOf = (/** @type {number} */ ku, /** @type {number} */ kv) => {
    const key = ku * 64 + kv, had = maps.get(key);
    if (had) return had;
    const su = 2 ** ku, sv = 2 ** kv, mu = Math.ceil(nu / su), mv = Math.ceil(pv / sv), ptr = new Int32Array(mv + 1);
    const at = /** @type {number[]} */ ([]), col = /** @type {number[]} */ ([]);
    for (let b = 0; b < mv; b++) {
      ptr[b] = at.length;
      for (let a = 0, prev = -2; a < mu; a++) {
        hist.fill(0);
        const v1 = Math.min(pv, (b + 1) * sv), u1 = Math.min(nu, (a + 1) * su);
        for (let v = b * sv; v < v1; v++) for (let i = v * nu + a * su, e = v * nu + u1; i < e; i++) hist[base[i]]++;
        let best = 0;
        for (let k = 1; k < nt; k++) if (hist[k] > hist[best] || (hist[k] === hist[best] && count[k] < count[best])) best = k;
        let c = tones[best];
        if (smooth && c >= 0) {
          let sum = 0, m = 0;
          for (let k = 0; k < nt; k++) if (step[k] >= 0) { sum += hist[k] * step[k]; m += hist[k]; }
          c = /** @type {any} */ (ramp)[Math.floor(sum / m + 0.5)];
        }
        if (c !== prev || a === 0) { at.push(a * su - reach); col.push(c); prev = c; }
      }
    }
    ptr[mv] = at.length;
    const m = { sv, mv, ptr, at: Int32Array.from(at), col: Int32Array.from(col) };
    maps.set(key, m);
    return m;
  };
  // the px rows: t = 0 at the horizon line, 1 at the middle of the nearest row; a px there covers 1 / t units
  const dir = bY > hY ? 1 : -1, n = (bY - hY) * dir + 1, ku1 = Math.ceil(Math.log2(nu)), kv1 = Math.ceil(Math.log2(pv));
  const rowT = new Float64Array(n), rowP = new Float64Array(n), rowD = new Float64Array(n), rowM = /** @type {any[]} */ ([]);
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / (n - 0.5), deep = k ? focal * ((n - 0.5) / k - (n - 0.5) / (k + 1)) : Infinity;
    rowT[k] = t; rowP[k] = pFar + (pNear - pFar) * t; rowD[k] = focal / t;
    rowM.push(mapOf(Math.min(ku1, Math.ceil(Math.log2(1 / t) - 1e-9)), Math.min(kv1, Math.max(0, Math.ceil(Math.log2(deep) - 1e-9)))));
  }
  const me = {
    /** px rows · units after which it repeats ahead */ rows: n, pv,
    /** Draws it and answers how many rects that took. @param {any} b r.batch @param {Float64Array} F travel, side, bend, camera x, y, view width */
    draw(b, F) {
      const side = F[1], bend = F[2], camX = F[3], camY = F[4], W = F[5], fx = Math.floor(camX), fy = Math.floor(camY) - Math.floor(camY * py), x0 = f.x ?? W / 2, van = f.vanish ?? W / 2, z = F[0];
      let nr = 0;
      for (let k = 0; k < n; k++) {
        const t = rowT[k], p = rowP[k], m = rowM[k], far = 1 - t, y = hY + k * dir + fy;
        // the view column of the middle line: whole-px shifts, so a row slides as one piece
        const C = van + (x0 - van) * p - Math.floor(camX * p) - Math.round(side * t) + Math.round(bend * far * far);
        let v = (z + rowD[k]) % pv;
        if (v < 0) v += pv;
        const r = Math.min(m.mv - 1, Math.floor(v / m.sv)), i0 = m.ptr[r], i1 = m.ptr[r + 1];
        let x = 0, c = m.col[i0], done = i1 - i0 === 1;
        if (!done) for (let q = pu ? Math.floor((0.5 - C) / t / pu) * pu : 0; !done; q += pu) {
          for (let i = i0; i < i1; i++) {
            const xb = Math.ceil(C + (q + m.at[i]) * t - 0.5);
            if (xb >= W) { done = true; break; }
            if (xb > x && m.col[i] !== c) { if (c >= 0) { b.rect(fx + x, y, xb - x, 1, c); nr++; } x = xb; }
            c = m.col[i];
          }
          if (!pu) done = true;
        }
        if (c >= 0) { b.rect(fx + x, y, W - x, 1, c); nr++; }
      }
      return nr;
    },
  };
  return me;
}

/** @param {any} o its options @param {import('./shared.js').Common} q @returns {any} */
function make(o, q) {
  OPTIONS(o);
  const hY = Math.round(o.horizon), bY = Math.round(o.base), viewW = q.S.w, z = o.solid ?? Z.SURFACE, travel = o.travel ?? 0;
  if (!(Math.abs(bY - hY) >= 1)) throw new Error('paved: horizon and base: the layer y of its farthest row and of its nearest: base below it for a ground, above it for a ceiling');
  if (z > DEPTH.behind) {
    throw new Error(`paved: it must lie in the play band or nearer (solid at most ${+DEPTH.behind.toFixed(3)}); this one is at ${z}, on a background layer. It changes nearly every px of itself as it goes, and the light and haze of a background layer must stay rigid (scripts/rigid.mjs allows 7 % of a layer to change per camera move). For a far ground paint a plate (paint/calm.js softField) and lay marks on it (marks/lying.js); a road nearer the viewer takes a play-band z`);
  }
  if (!(z > 0)) throw new Error('paved: solid: its z, over 0');
  const SOLID = makeStyle({ z, occ: 0, emis: 0 }), floor = floorOf(o, q.colored ? q.colors : null, hY, bY, o.far ?? 0.25, o.near ?? 1, o.py ?? 1, viewW), stat = new Float32Array(2);
  // how far it has come (units), the view's px beside its middle line and round its curve, the camera and the view's width: floats go from call to call in
  // slots, for one handed to a call that is not inlined is a new heap number
  const F = new Float64Array(6), TRAVEL = 0, SIDE = 1, BEND = 2, CX = 3, CY = 4, VW = 5;
  let rate = 0, loopT = 0;
  const num = (/** @type {any} */ v, /** @type {number} */ t) => (typeof v === 'function' ? +v(t) || 0 : 0);
  /** where it stands at kit.time */
  const place = () => {
    const t = loopT > 0 ? kit.time - Math.floor(kit.time / loopT) * loopT : kit.time;
    F[TRAVEL] = typeof travel === 'function' ? num(travel, t) : rate * t;
    F[SIDE] = typeof o.side === 'function' ? num(o.side, t) : o.side ?? 0;
    F[BEND] = typeof o.bend === 'function' ? num(o.bend, t) : o.bend ?? 0;
    kit.travel = F[TRAVEL];
  };
  /** in a loop whole periods for a speed; a function must close by itself (said once when it does not) */
  const snap = (/** @type {number} */ T) => {
    const pv = floor.pv;
    loopT = T;
    rate = typeof travel === 'number' ? (T > 0 && travel !== 0 ? (Math.sign(travel) * Math.max(1, Math.round((Math.abs(travel) * T) / pv)) * pv) / T : travel) : 0;
    if (!(T > 0) || saidSeam) return;
    let why = '';
    if (typeof travel === 'function') {
      const d = num(travel, T) - num(travel, 0), off = Math.abs(d - Math.round(d / pv) * pv);
      if (off > 1e-3) why = `travel(${T}) - travel(0) is ${d.toFixed(2)} units, not a whole number of its ${pv} units`;
    }
    for (const k of /** @type {const} */ (['side', 'bend'])) if (!why && typeof o[k] === 'function' && Math.abs(num(o[k], T) - num(o[k], 0)) > 0.5) why = `${k}(${T}) is ${num(o[k], T).toFixed(1)} px and ${k}(0) is ${num(o[k], 0).toFixed(1)} px`;
    if (why) { saidSeam = true; if (typeof console !== 'undefined') console.warn(`[paved] the plane jumps where this ${T} s loop closes: ${why}`); }
  };
  const kit = {
    kind: 'paved', count: floor.rows, reactive: false, stat, time: 0,
    // (fields, no getters: one getter in an object literal makes V8 keep the whole object as a hash table, where each float stored is a new heap number)
    /** px rows · units ahead now · rects drawn last frame */ rows: floor.rows, travel: 0, rects: 0,
    bounds: Float32Array.of(-1e9, -1e9, 2e9, 2e9),   // as wide as the view: always in range
    /** @param {number} dt @param {any} [ctx] LiveCtx; without one it keeps a clock of its own */
    update(dt, ctx) {
      const T = ctx ? ctx.v[CLOOP] : 0, was = F[TRAVEL];
      if (T !== loopT) snap(T);
      kit.time = ctx ? ctx.v[CT] : kit.time + dt;
      place();
      stat[0] = Math.abs(F[TRAVEL] - was);
    },
    /** Into the G-buffer, behind the actors. @param {any} b r.batch @param {any} ctx LiveCtx @param {0|1} [pass] */
    draw(b, ctx, pass = 0) {
      if (pass !== 0) return;
      const v = ctx.v;
      F[CX] = v[CCAMX]; F[CY] = v[CCAMY]; F[VW] = v[CVW] > 0 ? v[CVW] : viewW;
      b.style(SOLID); kit.rects = floor.draw(b, F);
    },
    /** Draw for a camera, without a life. @param {any} b r.batch @param {number} camX @param {number} camY @param {number} [w] view width px */
    drawAt(b, camX, camY, w = viewW) { F[CX] = camX; F[CY] = camY; F[VW] = w > 0 ? w : viewW; b.style(SOLID); kit.rects = floor.draw(b, F); },
    reset() { kit.time = 0; stat.fill(0); place(); },
  };
  snap(0); place();
  return kit;
}
