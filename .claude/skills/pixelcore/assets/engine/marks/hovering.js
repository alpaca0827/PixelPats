// @ts-check
// marks/hovering — a way of marks.js: MARKS WHERE THE LIGHT IS: motes that exist only inside a shaft, dust round a lamp while it burns, spores out of an
// opening, a vent that puffs, specks across the view.
//
//   const amb = life.add(createMarks({ go: hovering({ places: [
//     { in: 'shaft', x: 260, w: 40, y0: 60, y1: 300, rate: 6 },                     // x: the shaft's middle
//     { in: 'light', lamp, rate: 4 },                                             // follows a createLamp
//     { in: 'opening', x: 480, y: 352, w: 34, emit: SPORES, rate: 12, mask: 60 },   // SPORES: a type of createParticles
//     { in: 'point', x: 90, y: 200, puff: [3, 1.9, 4.7] },                        // 3 at a time, every 1.9 to 4.7 s
//     { in: 'view', emit: 'flies', rate: 10 }] }), colors: DUSTS }));              // a name in createLife({ emit })
//   ps.drawInto(r.batch, r.fx, { add: FX_ADD, ...amb.styles });                   // a game: they are particles of its pool, masked by distance
//
// hovering({ places: [{ … }], density 1 })        density times every rate. A PLACE:
//   in        'shaft' (a slanted box: x its middle, w 40, y0, y1, slant px of x per px of y) · 'opening' (x, y the middle of w 24 x h 4) · 'light' (round
//             a lamp, or x, y) · 'point' (x, y) · 'view' (the whole view; y0, y1 a band of the world)
//   emit      a type of createParticles, its id, or a name in createLife({ emit }); none: a plain mote in `colors`. A type of your own has no `area`
//   rate 6 a second (else the type's) · puff [count, min s, max s]: bursts instead · colors · parallax 1: the plane it lies on, x and y are that layer's px
//   mask      px of soft edge (a shaft's: w × .19; an opening's reach past it: 48; a point's: none); false: none · lamp, r: a light's lamp and reach
//   life 3 s, drift [2, -1] px/s, alpha .5: of its specks in a loop
//
// In a GAME each place is an emitter of ctx.particles that this kit moves every tick to a new seeded point inside the place, so nothing is born outside it. It is
// off while the place is out of view or its lamp is dark, and a light's rate follows its level. The mask is keyed by type: a masked place always emits a
// type of its own (amb.types[i]), so the same type elsewhere is never masked. In a LOOP nothing is simulated: drawFx draws the specks from their age (life
// snapped to the loop, same mask, moved by `push`), so t = T is t = 0. colors: the first of a place's own, else of createMarks.
//
// plane: x, y of shaft, opening and point are that layer's px; a place's own parallax wins; a light follows its lamp on the lamp's plane. Give marks behind the
// play plane its tones, a low alpha and no emissive. No allocation in update / draw.

import { hash2 } from '../core/rng.js';
import { takes, wordOf } from '../core/options.js';
import { snapPeriod } from '../core/period.js';
import { scaleTable } from '../core/scale.js';
import { instSeed, createPlane, planeAt, CT, CCAMX, CCAMY, CVW, CVH, CLOOP } from '../live/core.js';
import { AIR_AT, AIR_V, FX_OFF, TAU, carriedBy, styleOf } from './shared.js';

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx */

const OPTIONS = takes('hovering', 'places density');
/** what a place may hold (the header) */
const FIELDS = 'in emit rate x y w h y0 y1 slant parallax mask lamp r puff colors life drift alpha'.split(' ');

const SHAFT = 0, OPENING = 1, VIEW = 2, POINT = 3, LIGHT = 4, PLACES = ['shaft', 'opening', 'view', 'point', 'light'];
// slots of a row
const X0 = 0, Y0 = 1, BW = 2, BH = 3, SLANT = 4, EDGE = 5, RATE = 6, NEXT = 7, LVL = 8, RAD = 9, HX = 10, HY = 11, PAR = 12, NR = 13;
const MOTES = 24, VIEW_PAD = 30;
/** what is born where no type is given */
const MOTE = { spread: 360, speed: [2, 9], life: [1.2, 4], wander: 10, wind: 0.5, size: [1, 1], alpha: [0, 0.5, 0.5, 0.5, 0], blend: 'add' };

/** Marks where the light is (the header).
 * @param {{ places?: any[], density?: number }} [o] */
export const hovering = (o = {}) => ({ ...o, make });
make.lengths = [...'x y w h y0 y1 mask r drift emit.speed emit.gravity emit.wander emit.area'.split(' ').map((k) => `places.${k}`)]; make.specks = ['places.emit.size'];
make.word = 'hovering'; make.uses = 'colors alpha style push plane';

/** @param {any} o its options @param {import('./shared.js').Common} c @returns {any} */
function make(o, c) {
  OPTIONS(o);
  /** @type {any[]} */ const recipe = o.places ?? [];
  if (!recipe.length) throw new Error(`hovering: places: [{ in: ${PLACES.map((p) => `'${p}'`).join(' | ')}, … }]: where they are`);
  const UK = c.S.k, n = recipe.length, density = o.density ?? 1, seed = instSeed(n, recipe[0].x ?? 0, c.seed), push = c.push, carried = push === null ? null : carriedBy(push);
  const plane = c.plane ? createPlane(c.plane) : null, onP = new Uint8Array(n), STY = styleOf({ blend: 'add' }, c.style), FXZ = { z: 0 };
  /** the pool of the life it is in @type {any} */ let ps = null;
  const R = new Float32Array(n * NR), kind = new Uint8Array(n), types = new Int32Array(n).fill(-1), masked = new Uint8Array(n);
  const alphaTypes = new Uint8Array(256), alphaOut = new Float64Array(1), mote = new Float32Array(n * MOTES * 3);
  /** @type {any[]} */ const ems = new Array(n).fill(null);
  /** @type {Map<string, number>} */ const cache = new Map();
  // mulberry32 (the arithmetic of core/rng.js makeRng) on typed state: a float that crosses a call is a heap number
  const RS = new Uint32Array(1), RN = new Float64Array(2);
  const roll = () => {
    let a = RS[0];
    for (let k = 0; k < 2; k++) {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), a | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      RN[k] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    RS[0] = a;
  };
  let bound = false, bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  for (let i = 0, q = 0; i < n; i++, q += NR) {
    const row = recipe[i], lamp = row.lamp, k = kind[i] = PLACES.indexOf(wordOf(`hovering: places[${i}].in`, row.in, PLACES));
    for (const f in row) if (!FIELDS.includes(f)) throw new Error(`hovering: places[${i}]: no field "${f}" (have: ${FIELDS.join(' ')})`);
    const w = row.w ?? (k === SHAFT ? 40 : k === OPENING ? 24 : 0) * UK, h = k === SHAFT ? (row.y1 ?? 0) - (row.y0 ?? 0) : k === OPENING ? row.h ?? 4 * UK : 0;
    const x = row.x ?? (lamp ? lamp.pos[0] : 0), y = row.y ?? (lamp ? lamp.pos[1] : 0);
    R[q + BW] = w; R[q + BH] = h; R[q + X0] = x - w * 0.5; R[q + Y0] = k === SHAFT ? row.y0 ?? 0 : y - h * 0.5; R[q + SLANT] = row.slant ?? 0;
    R[q + RAD] = row.r ?? (lamp && lamp.radius ? lamp.radius * 0.6 : 48); R[q + LVL] = 1;
    R[q + HX] = R[q + X0]; R[q + HY] = R[q + Y0]; R[q + PAR] = k === VIEW || k === LIGHT ? 1 : row.parallax ?? 1;
    onP[i] = plane && k !== VIEW && k !== LIGHT && row.parallax === undefined ? 1 : 0;
    if (onP[i]) R[q + PAR] = plane && plane.px === 1 && plane.py === 1 && !plane.ox && !plane.oy ? 1 : 0.5;   // != 1: "rides a layer" (always in play)
    const edge = row.mask === false ? 0 : row.mask ?? (k === SHAFT ? w * 0.19 : k === OPENING ? 48 : 0);
    R[q + EDGE] = edge; masked[i] = k === LIGHT || (k !== VIEW && edge > 0) ? 1 : 0;
    if (row.mask === false) masked[i] = 0;
    for (let j = 0; j < MOTES * 3; j++) mote[i * MOTES * 3 + j] = hash2(j, i * 7 + 3, seed);
    if (k === VIEW || R[q + PAR] !== 1) { bx0 = by0 = -Infinity; bx1 = by1 = Infinity; continue; }   // always in play
    const pad = k === LIGHT ? R[q + RAD] + 40 : edge + Math.abs(R[q + SLANT]) * h;
    const cx = k === LIGHT ? x : R[q + X0] + w * 0.5, cy = k === LIGHT ? y : R[q + Y0] + h * 0.5;
    bx0 = Math.min(bx0, cx - w * 0.5 - pad); bx1 = Math.max(bx1, cx + w * 0.5 + pad);
    by0 = Math.min(by0, cy - h * 0.5 - pad); by1 = Math.max(by1, cy + h * 0.5 + pad);
  }

  /** types and emitters, once the life is known (its pool; names are looked up in its emit) @param {LiveCtx} ctx */
  const bind = (ctx) => {
    bound = true; ps = ctx.particles;
    if (!ps) throw new Error('hovering: in a game its marks are particles of the life: createLife({ particles: createParticles({ … }) })');
    for (let i = 0; i < n; i++) {
      const row = recipe[i], e = row.emit;
      let id = typeof e === 'number' ? e : -1, shared = typeof e === 'number';
      if (typeof e === 'string') {
        const known = ctx.emit ? ctx.emit[e] : undefined;
        if (typeof known !== 'number') throw new Error(`hovering: places[${i}].emit "${e}" is no name in createLife({ emit }) (have: ${Object.keys(ctx.emit ?? {}).join(', ') || 'none'})`);
        id = known; shared = true;
      } else if (e && typeof e === 'object') id = ps.define(e);
      else if (e === undefined) {
        const colors = row.colors ?? c.colors, key = colors.join(',');
        id = masked[i] ? -1 : cache.get(key) ?? -1; shared = id >= 0;
        if (id < 0) { id = ps.define({ ...scaleTable(MOTE, ['speed', 'wander', 'gravity'], UK), colors, push: push ?? undefined }); if (!masked[i]) cache.set(key, id); }
      }
      if (masked[i] && shared && id >= 0) id = ps.clone(id);      // the mask is by type: a masked place never flags a type others use
      types[i] = id;
      if (id >= 0 && id < 256 && masked[i]) alphaTypes[id] = 1;
      if (id < 0 || row.puff) continue;
      const em = ems[i] = ps.emitter(id, R[i * NR + X0], R[i * NR + Y0]);
      R[i * NR + RATE] = (row.rate ?? (em.rate > 0 ? em.rate : 6)) * density;
      em.rate = R[i * NR + RATE]; em.active = false;
    }
  };
  /** a point of row i from two numbers 0..1, into RN @param {number} i @param {number} u @param {number} v @param {LiveCtx} ctx */
  const point = (i, u, v, ctx) => {
    const q = i * NR, k = kind[i];
    if (k === LIGHT) { const a = u * TAU, rr = R[q + RAD] * 0.8 * Math.sqrt(v); RN[0] = R[q + X0] + Math.cos(a) * rr; RN[1] = R[q + Y0] + Math.sin(a) * rr; return; }
    if (k === VIEW) {
      // a WORLD point that wraps round the view (not a screen point: it must not ride along with the camera)
      const row = recipe[i], left = ctx.v[CCAMX] - VIEW_PAD, sx = ctx.v[CVW] + 2 * VIEW_PAD, a = u * sx - left;
      const top = Math.max(ctx.v[CCAMY] - 10, row.y0 ?? -Infinity), sy = Math.max(1, Math.min(ctx.v[CCAMY] + ctx.v[CVH] + 10, row.y1 ?? Infinity) - top);
      const b = v * sy - top;
      RN[0] = left + a - Math.floor(a / sx) * sx; RN[1] = top + b - Math.floor(b / sy) * sy;
      return;
    }
    const py = R[q + Y0] + v * R[q + BH];
    RN[0] = R[q + X0] + u * R[q + BW] + R[q + SLANT] * (py - R[q + Y0]); RN[1] = py;
  };
  /** is row i's place within 40 px of the view (a view row: always) @param {number} i @param {LiveCtx} ctx */
  const seen = (i, ctx) => {
    const q = i * NR, k = kind[i];
    if (k === VIEW) return true;
    const pad = 40 + (k === LIGHT ? R[q + RAD] : Math.abs(R[q + SLANT]) * R[q + BH]), cx = ctx.v[CCAMX], cy = ctx.v[CCAMY];
    return R[q + X0] + R[q + BW] + pad >= cx && R[q + X0] - pad <= cx + ctx.v[CVW] && R[q + Y0] + R[q + BH] + pad >= cy && R[q + Y0] - pad <= cy + ctx.v[CVH];
  };
  /** 0..1 mask of row i at a point @param {number} i @param {number} x @param {number} y */
  const rowMask = (i, x, y) => {
    const q = i * NR, k = kind[i], e = R[q + EDGE];
    if (!masked[i]) return 1;
    if (k === LIGHT) {
      const dx = x - R[q + X0], dy = y - R[q + Y0], u = (R[q + RAD] - Math.sqrt(dx * dx + dy * dy)) / (R[q + RAD] * 0.4);
      return (u <= 0 ? 0 : u >= 1 ? 1 : u * u) * R[q + LVL];
    }
    if (k === SHAFT) {
      if (y < R[q + Y0] - e || y > R[q + Y0] + R[q + BH] + e) return 0;
      const u = (R[q + BW] * 0.5 - Math.abs(x - R[q + X0] - R[q + BW] * 0.5 - R[q + SLANT] * (y - R[q + Y0]))) / e;
      return u <= 0 ? 0 : u >= 1 ? 1 : u * u;
    }
    const dx = Math.max(R[q + X0] - x, x - R[q + X0] - R[q + BW], 0), dy = Math.max(R[q + Y0] - y, y - R[q + Y0] - R[q + BH], 0);
    const u = 1 - Math.sqrt(dx * dx + dy * dy) / e;
    return u <= 0 ? 0 : u * u;
  };
  /** the best mask of the rows that emit `type` @param {number} type @param {number} x @param {number} y */
  const maskAt = (type, x, y) => {
    let best = -1;
    for (let i = 0; i < n && best < 1; i++) if (types[i] === type) { const m = rowMask(i, x, y); if (m > best) best = m; }
    return best < 0 ? 1 : best;
  };
  const alphaOf = (/** @type {number} */ type, /** @type {number} */ x, /** @type {number} */ y) => { alphaOut[0] = maskAt(type, x, y); };

  const kit = {
    kind: 'hovering', bounds: new Float32Array([bx0, by0, bx1 - bx0, by1 - by0]), count: n, reactive: false, stat: new Float32Array(2),
    /** its marks and births are world px, on a plane too (life.drawFx hands it the fx itself) */
    fxSpace: /** @type {'world'} */ ('world'),
    /** the plane its rows are anchored on (createLife culls and steps it as a plane kit) @type {import('./core.js').Plane | null | undefined} */
    plane: plane || undefined,
    rows: n, types, alphaTypes, alphaOut, alphaOf, maskAt, rowMask, styles: { alphaTypes, alphaOut, alphaOf },
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      const T = ctx.v[CLOOP], t = ctx.v[CT];
      if (!bound && !(T > 0)) bind(ctx);
      if (plane) planeAt(plane, ctx.v[CCAMX], ctx.v[CCAMY]);
      for (let i = 0, q = 0; i < n; i++, q += NR) {
        const lamp = recipe[i].lamp, em = ems[i];
        if (lamp) {                                          // a lamp on a plane: its pos is that plane's layer px
          const lp = lamp.plane || null;
          if (lp && lp !== plane) planeAt(lp, ctx.v[CCAMX], ctx.v[CCAMY]);
          R[q + X0] = lamp.pos[0] + (lp ? lp.off[0] : 0); R[q + Y0] = lamp.pos[1] + (lp ? lp.off[1] : 0); R[q + LVL] = lamp.level;
        } else if (onP[i] && plane) { R[q + X0] = R[q + HX] + plane.off[0]; R[q + Y0] = R[q + HY] + plane.off[1]; }   // the layer's own whole-px step
        else if (R[q + PAR] !== 1) {                         // a place on a far plane: it rides that layer
          R[q + X0] = R[q + HX] + ctx.v[CCAMX] * (1 - R[q + PAR]); R[q + Y0] = R[q + HY] + ctx.v[CCAMY] * (1 - R[q + PAR]);
        }
        const on = !(T > 0) && types[i] >= 0 && R[q + LVL] > 0 && seen(i, ctx);
        if (em) {
          if (em.active !== on) em.active = on;
          if (!on) continue;
          roll(); point(i, RN[0], RN[1], ctx);
          em.x = RN[0]; em.y = RN[1];
          const rate = R[q + RATE] * R[q + LVL];
          if (em.rate !== rate) em.rate = rate;
        } else if (on && t >= R[q + NEXT]) {                 // a puff row
          const pf = /** @type {[number, number, number]} */ (recipe[i].puff);
          roll(); point(i, RN[0], RN[1], ctx);
          ps.burst(types[i], RN[0], RN[1], Math.max(1, Math.round(pf[0] * density)));
          roll(); R[q + NEXT] = t + pf[1] + (pf[2] - pf[1]) * RN[0];
        }
      }
    },
    /** Out of the update range (the manager calls it): every emitter off; the next update switches them on again. */
    sleep() { for (let i = 0; i < n; i++) if (ems[i]) ems[i].active = false; },
    /** Loop mode only: every row's specks, closed-form. @param {any} fx @param {LiveCtx} ctx */
    drawFx(fx, ctx) {
      const T = ctx.v[CLOOP], t = ctx.v[CT];
      if (!(T > 0)) return;
      fx.style(STY);
      if (plane && c.style.z === undefined) { FXZ.z = plane.z; fx.style(FXZ); }           // behind what is nearer than its plane
      for (let i = 0, q = 0; i < n; i++, q += NR) {
        const row = recipe[i];
        if (!(R[q + LVL] > 0) || !seen(i, ctx)) continue;
        const life = snapPeriod(row.life ?? 3, T), cnt = Math.min(MOTES, Math.max(1, Math.round((row.rate ?? 6) * density * life)));
        const a0 = row.alpha ?? c.alpha ?? 0.5, col = (row.colors ?? c.colors)[0];
        const vx = row.drift ? row.drift[0] : 2 * UK, vy = row.drift ? row.drift[1] : -1 * UK;
        for (let j = 0, k = i * MOTES * 3; j < cnt; j++, k += 3) {
          const p = t / life + mote[k + 2], age = p - Math.floor(p);
          point(i, mote[k], mote[k + 1], ctx);
          if (carried !== null) { AIR_AT[0] = t; AIR_AT[1] = age * life; AIR_AT[2] = T; carried(Math.floor(RN[0]) | 0, Math.floor(RN[1]) | 0); RN[0] += AIR_V[0] * age * life; RN[1] += AIR_V[1] * age * life; }
          const x = Math.floor(RN[0] + vx * age * life), y = Math.floor(RN[1] + vy * age * life);
          const a = a0 * Math.sin(age * Math.PI) * (kind[i] === VIEW ? 1 : rowMask(i, x, y));
          if (a > 0.02) fx.rect(x, y, 1, 1, col, a);
        }
      }
      fx.style(FX_OFF);
    },
    reset() {
      RS[0] = seed;
      for (let i = 0, q = 0; i < n; i++, q += NR) { if (ems[i]) ems[i].active = false; R[q + NEXT] = recipe[i].puff ? hash2(i, 77, seed) * recipe[i].puff[2] : 0; }
    },
  };
  kit.reset();
  return kit;
}
