// @ts-check
// particles — SHORT LIVES THAT MEET THINGS: dust, sparks, debris, embers, bubbles, spray. A pool steps them tick by tick: they fall, ride the
// wind, bounce, stick, go out in water, and tell where they came down. Marks that are a function of their age, and so close in a loop by
// themselves, are marks.js. The look is yours: `ps.draw((x, y, size, color, …) => …)` hands you every one of them to draw.
//
//   import { createParticles } from './engine/particles.js';
//   import { SPARKS } from './rows/marks.js';                             // ready numbers, if you want some
//   const ps = createParticles({ capacity: 1024, seed, types: { spark: { row: SPARKS, colors: HOT }, dust: { burst: 6, spread: 170, life: 0.4 } } });
//   ps.burst(ps.types.spark, x, y);                       // one-shot · createLife({ particles: ps, emit: ps.types }): the kits find them by name
//   const em = ps.emitter(ps.types.dust, x, y);           // `rate` a second; write em.x, em.y, em.active, em.rate, em.angle
//   ps.emitter(ps.types.spark, pathOf(arm, { dx: 9 }));   // from a place that moves: a path (core/plugs.js), asked in every tick
//   ps.update(dt, ground, wind.sample);                   // each tick · ground: solidAt, waterAt · the air: a push, or a function (x, y, out)
//   ps.drawInto(r.batch, r.fx, { solid, alpha, add, byType });            // each frame, no callback, nothing boxed
//
// A TYPE: ps.define({ … }) → its id, or one of `types`. px, seconds, degrees (0 right, 90 down, -90 up). A number, [min, max] or keys over its life
//   row       a row of rows/marks.js or yours: its px are px of a 360 px side and follow the frame; what stands beside it wins, as px of YOUR frame
//   burst 8 · rate 0 a second · angle -90, spread 360 · speed [10, 40] · area [w, h] the box they are born in · inherit 0: share of the source's speed
//   life [.4, .8] · gravity 0 (under 0 it rises) · drag 0 1/s · wander 0 px/s² aside · wind 0 1/s: how fast it takes on the speed of the air
//   push      a field (live/field.js) or pushOf(…) that carries it, by vel at its place, on top of its own motion · step the field first
//   size [2, 1] · colors [0xffffff] steps over its life, `smooth` mixes them in Oklab · alpha [1, 0] · emissive 0 · blend 'alpha' | 'add' | 'solid'
//   level     a lamp, a light, (x, y) → 0..1, or several: where it shines its marks are brighter: to the lightest of `colors`, or to `glow`, a ramp dark → light
//   collide 'none' | 'die' | 'bounce' | 'stick' · bounce .4 · friction .3 · dieInWater · dieInAir (a bubble at the surface) · report: tell of its landings
//   steady    its light may reach the walls: true with a `rate`, false for bursts (LIGHT)
// An unknown name is refused, with the list of those there are.
//
// WHAT COMES DOWN: a type with report: true tells of each thing it met in this tick, in ps.touches, ps.touchedBy (its type) and ps.touched (core/plugs.js):
//   for (let k = 0; k < ps.touched; k++) pool.touch(ps.touches[k * 4], ps.touches[k * 4 + 1], ps.touches[k * 4 + 2], ps.touches[k * 4 + 3]);
//
// A MARK OF YOUR OWN: ps.draw(cb, blend) calls cb(x, y, size, color, alpha, emissive, blend, type, age 0..1, rnd 0..1 its own for life, vx, vy) once a
// particle: ps.draw((x, y, s, c, a, e, b, t, age, rnd) => { if (t === LEAF) leaf(x, y, (rnd + age * 3) % 1); });
//
// LIGHT ON THE ROOM: drawInto(batch, fx, { …, emit: r, flash: pools }): what glows of steady types goes to r.emitPoints (× `emitGain`), what glows of
// bursts to a createFlashPools (gfx/arealight.js), a few passing lights: pools.commit(r) after the scene's lamps. Not of particles behind the play
// plane, nor of 'solid' ones, which are lit by the scene like anything on the play plane.
//
// LOOPS. A pool simulates, so it loops only through createStitch (core/stitch.js), whose emitters then give a whole number a loop. Draw with draw() or
// drawInto(): during the hand-over the arrays x, y … hold the live pool only. save(u8) / load(u8) copy the whole state (stateBytes); make every
// emitter before the first save and switch it with .active. When the pool is full new ones are dropped (ps.dropped). A seed and a sequence of calls
// always give the same particles; update() and draw() allocate nothing. Keep marks of 2 px and more: 1 px specks turn to noise in the palette.

import { mixHex, rangeOf, lightness } from './core/math.js';
import { hash2 } from './core/rng.js';
import { STEP } from './core/loop.js';
import { often, takes } from './core/options.js';
import { createTouches, pathOf } from './core/plugs.js';
import { REF_SIDE, scaleOf, scaleTable } from './core/scale.js';
import { DEPTH } from './gfx/depth.js';
import { FX_POINT_STRIDE } from './gfx/passes/fx.js';
import { LIT, inLight, litBy } from './marks/shared.js';

const OPTIONS = takes('createParticles', 'capacity seed types unit warm');
/** what a type may hold (the header), and its row */
const FIELDS = 'burst rate angle spread speed area inherit life gravity drag wander wind push size colors smooth alpha emissive blend:add|alpha|solid level glow collide:none|die|bounce|stick bounce friction dieInWater dieInAir report steady';
const TYPE_OPTIONS = takes('particles.define', `row ${FIELDS}`, '', { row: FIELDS });
/** the px-valued fields of a type that follow the frame when they come from a row */
const LENGTHS = ['speed', 'gravity', 'wander', 'area'];
/** a source at least this wide (px at 640 x 360) falls across the frame: its strip follows the frame's width */
const WIDE = 320;

const LUT = 16;           // samples per over-life curve
const DEG = Math.PI / 180;
const NO_STYLES = Object.freeze({});
const PBUF_N = 256;
const pbuf = new Float32Array(PBUF_N * FX_POINT_STRIDE);
const ebuf = new Float32Array(PBUF_N * FX_POINT_STRIDE);   // the glowing ones among them, for styles.emit
const sbuf = new Float32Array(PBUF_N * FX_POINT_STRIDE);   // and those of bursts, for styles.flash
/** doubles per emitter in a saved state: x, y, vx, vy, rate, angle, what it owes, active, type */
const EMITTER_F = 9;
/** an fx style whose marks stay behind the play plane: they may not light it */
const isBehind = (/** @type {any} */ st) => st.z > DEPTH.behind || (!!st.on && Math.min(st.on[0], st.on[1]) > DEPTH.behind);

/** A scalar over the particle's life: a constant, [start, end], or evenly spaced keys [k0, k1, k2, ...]. */
/** @typedef {number | number[]} Curve */

/**
 * @typedef {Object} ParticleDesc
 * @property {number} [rate]        particles per second for emitters (default 0)
 * @property {number} [burst]       particles per burst() call (default 8)
 * @property {number} [angle]       cone centre in degrees: 0 = +x, 90 = down, -90 = up (default -90)
 * @property {number} [spread]      full cone width in degrees (default 360)
 * @property {number | [number, number]} [speed]   px/s, or [min, max] (default [10, 40])
 * @property {number | [number, number]} [life]    seconds, or [min, max] (default [0.4, 0.8])
 * @property {number} [gravity]     px/s², + is down; negative rises (default 0)
 * @property {number} [drag]        velocity lost per second, 1/s (default 0)
 * @property {number} [wind]        wind response 1/s: how quickly it takes on the wind's velocity (default 0)
 * @property {number} [wander]      random sideways flutter acceleration, px/s² (motes, fireflies; default 0)
 * @property {Record<string, any>} [row]   numbers that follow the frame (the header)
 * @property {{ vel: (x: number, y: number, out: Float32Array) => void } | null} [push]   what carries it (see the header)
 * @property {any} [level]          what lights it: a lamp, a light, (x, y) → 0..1, or a list of them (the header)
 * @property {number[]} [glow]      the tones it takes there, dark → light (default: the lightest of `colors`)
 * @property {boolean} [steady]     its glow may light the room through styles.emit (default: true with a `rate`)
 * @property {Curve} [size]         px over life (default [2, 1])
 * @property {number[]} [colors]    0xRRGGBB ramp over life (default [0xffffff])
 * @property {boolean} [smooth]     interpolate the colour ramp in Oklab instead of stepping (default false)
 * @property {Curve} [alpha]        opacity over life (default [1, 0])
 * @property {Curve} [emissive]     0..1 over life: how much it glows / lights the scene (default 0)
 * @property {'none' | 'die' | 'bounce' | 'stick'} [collide]   reaction to solid tiles (default 'none')
 * @property {number} [bounce]      restitution for 'bounce' (default 0.4)
 * @property {number} [friction]    tangential loss per bounce, 0..1 (default 0.3)
 * @property {boolean} [dieInWater] extinguish in water tiles (embers, sparks)
 * @property {boolean} [dieInAir] gone where there is no water: a bubble that reaches the surface
 * @property {'add' | 'alpha' | 'solid'} [blend]   how the renderer should composite it (default 'alpha')
 * @property {[number, number]} [area]  spawn box w, h in px centred on the emit point (default [0, 0])
 * @property {number} [inherit]     fraction of the emitter's / caller's velocity added at birth (default 0)
 * @property {boolean} [report]     tell of what it met in ps.touches (default false; see the header)
 *
 * @typedef {Object} Emitter
 * @property {number} type
 * @property {number} x
 * @property {number} y
 * @property {number} vx            emitter velocity for `inherit`
 * @property {number} vy
 * @property {boolean} active       pause/resume emission
 * @property {number} rate          particles per second (starts at the descriptor's rate)
 * @property {number} angle         cone centre override in degrees (NaN = descriptor's)
 * @property {import('./core/plugs.js').Path | null} path   where it is (x, y and its speed follow it), or null
 * @property {import('./core/plugs.js').Level | null} level   its rate is `rate` times this, 0..1 (a lamp's: levelOf(lamp)), or null
 * @property {() => void} remove
 *
 * @typedef {(x: number, y: number, size: number, color: number, alpha: number, emissive: number,
 *            blend: 'add' | 'alpha' | 'solid', type: number, age: number, rnd: number, vx: number, vy: number) => void} ParticleDraw
 *   age: 0..1 of its life · rnd: 0..1, its own for life · vx, vy: px/s (see the header)
 *
 * @typedef {ReturnType<typeof createParticles>} Particles
 */

/** @param {Curve | undefined} c @param {Curve} dflt @returns {Float32Array} */
function bakeCurve(c, dflt) {
  const v = c === undefined ? dflt : c;
  const keys = typeof v === 'number' ? [v, v] : v.length === 1 ? [v[0], v[0]] : v;
  const out = new Float32Array(LUT);
  for (let i = 0; i < LUT; i++) {
    const f = (i / (LUT - 1)) * (keys.length - 1);
    const k = Math.min(keys.length - 2, Math.floor(f));
    out[i] = keys[k] + (keys[k + 1] - keys[k]) * (f - k);
  }
  return out;
}

const STYLES_OPTIONS = often(takes('particles.drawInto', 'solid alpha add byType alphaTypes alphaOf alphaOut emit emitGain flash'));

/**
 * A pool of particles: types given or defined, burst() or emitter() them, update() once a tick, drawInto() once a frame.
 * @param {{ capacity?: number, seed?: number, types?: Record<string, ParticleDesc>, unit?: any }} [opts] most particles at once (2048); seed 1; types by
 *   name (ps.types: their ids); unit: the frame the px of rows follow (core/scale.js)
 */
export function createParticles(opts = {}) {
  OPTIONS(opts);
  // Allocation (measured): a float passed to a non-inlined call is a heap number, and code that runs only a few times
  // per tick stays in the baseline JIT tier, which boxes every float. So the generator runs on a Uint32Array slot
  // writing into a Float64Array (bit-identical mulberry32), spawn() reads its inputs from a Float64Array, and warm() runs
  // every code path once with throw-away particles before the first real tick, then restores the untouched state.
  const cap = opts.capacity ?? 2048;
  // ONE buffer holds the whole state, so save() and load() are one copy each. What draw() needs comes first (DRAW
  // bytes: the count, x, y, age, life, phase, vx, vy, kind); what only the simulation needs follows.
  const DRAW = 4 + cap * 28 + ((cap * 2 + 3) & ~3);
  const SIZE = (DRAW + 12 + cap + 3) & ~3;
  const MEM = new ArrayBuffer(SIZE), BYTES = new Uint8Array(MEM), DRAWN = BYTES.subarray(0, DRAW);
  let mem = 4;
  const floats = (/** @type {number} */ n) => { const a = new Float32Array(MEM, mem, n); mem += n * 4; return a; };
  const N0 = new Int32Array(MEM, 0, 1);     // the count, as saved
  const x = floats(cap), y = floats(cap), age = floats(cap), life = floats(cap);
  const phase = floats(cap);                // per-particle random 0..1 (wander phase, its turn in a hand-over, draw's rnd)
  const vx = floats(cap), vy = floats(cap);
  const kind = new Uint16Array(MEM, mem, cap);
  mem = DRAW;
  const N1 = new Int32Array(MEM, mem, 2);   // dropped, touched, as saved
  // mulberry32 — the arithmetic of core/rng.js makeRng(), bit for bit, on typed state (see the header)
  const RS = new Uint32Array(MEM, mem + 8, 1);
  mem += 12;
  const seed0 = RS[0] = (opts.seed ?? 1) >>> 0;
  const RN = new Float64Array(8);
  /** the next `n` (<= 8) numbers of the sequence, each in [0, 1), into RN */
  function roll(/** @type {number} */ n) {
    let a = RS[0];
    for (let k = 0; k < n; k++) {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      RN[k] = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    }
    RS[0] = a;
  }
  const stuck = new Uint8Array(MEM, mem, cap);
  const windOut = new Float32Array(2), flowOut = new Float32Array(2);
  // what came down in this tick (ps.touches), and its bytes, a part of a saved state
  const TO = createTouches(64), TB = new Uint8Array(TO.touches.buffer), KB = new Uint8Array(TO.touchedBy.buffer), TSIZE = TB.length + KB.length;
  const HV = new Float64Array(2);           // velocity at the contact (typed: a float argument would be boxed)
  /** one contact of particle i (a type with report: true) at the whole px (hx, hy), moving at HV */
  function hit(/** @type {number} */ i, /** @type {number} */ hx, /** @type {number} */ hy) {
    const f = age[i] / life[i], s = types[kind[i]].size[f >= 1 ? LUT - 1 : (f * (LUT - 1) + 0.5) | 0];
    TO.add(hx, hy, Math.sqrt(HV[0] * HV[0] + HV[1] * HV[1]), Math.max(1, Math.round(s)) | 0, kind[i]);
  }
  // spawn() reads its float inputs from here: a double passed to a function that is not inlined is a heap
  // number per argument — position, base velocity, angle, spread
  const SP = new Float64Array(6);
  const SP_X = 0, SP_Y = 1, SP_VX = 2, SP_VY = 3, SP_ANGLE = 4, SP_SPREAD = 5;

  /** compiled descriptors */
  /** @type {Array<{
   *   rate: number, burst: number, angle: number, spread: number, sp0: number, sp1: number, l0: number, l1: number,
   *   gravity: number, drag: number, wind: number, wander: number, size: Float32Array, color: Uint32Array,
   *   alpha: Float32Array, emissive: Float32Array, collide: number, bounce: number, friction: number,
   *   dieInWater: boolean, dieInAir: boolean, blend: 'add' | 'alpha' | 'solid', aw: number, ah: number, inherit: number,
   *   report: boolean, push: { vel: (x: number, y: number, out: Float32Array) => void } | null, lit: ((x: number, y: number) => void) | null, glow: ArrayLike<number> | null,
   *   top: number, steady: boolean, used: boolean }>} */
  const types = [];
  /** at: x, y, its speed, and what it owes (the share of the next particle) @type {Array<Emitter & { dead: boolean, at: Float64Array }>} */
  const emitters = [];
  // the clock (s since the pool began: what a path is asked at), then the emitters: their part of a saved state (doubles: an f32 would change what
  // they owe)
  let EM = new Float64Array(1), EMB = new Uint8Array(EM.buffer);
  function stateSize() {
    if (EM.length !== 1 + emitters.length * EMITTER_F) { EM = new Float64Array(1 + emitters.length * EMITTER_F); EMB = new Uint8Array(EM.buffer); }
    return SIZE + TSIZE + EMB.length;
  }
  function checkSize(/** @type {Uint8Array} */ u8, /** @type {string} */ what) {
    if (u8.length !== stateSize()) throw new Error(`particles.${what}: ${u8.length} bytes for a state of ${stateSize()}. Was an emitter added or removed since? Make them all first and switch them with .active`);
  }
  /** a saved state's parts (the pool, the touches' rows and types, the emitters) as views, made once per buffer: a loop loads the same few
   *  @type {WeakMap<Uint8Array, Uint8Array[]>} */
  const partsOf = new WeakMap();
  // blendDrawn(): the list that draw() and drawInto() show instead of the pool, and a copy of the saved tail with
  // views of its numbers. Made on first use (createStitch's bake), so a pool outside a loop has none.
  let counting = false;                     // reseed() has put the emitters in step with the loop
  /** @type {any} */ let mix = null;
  let mixN = -1;                            // particles in that list; -1 = the pool itself is shown
  function mixBuffers() {
    const m = new ArrayBuffer(DRAW), f = (/** @type {number} */ k) => new Float32Array(m, 4 + k * cap * 4, cap);
    const g = () => new Float32Array(cap * 2);
    mix = { x: g(), y: g(), age: g(), life: g(), phase: g(), vx: g(), vy: g(),
      kind: new Uint16Array(cap * 2), bytes: new Uint8Array(m), n: new Int32Array(m, 0, 1),
      tx: f(0), ty: f(1), ta: f(2), tl: f(3), tp: f(4), tvx: f(5), tvy: f(6), tk: new Uint16Array(m, 4 + cap * 28, cap) };
  }
  /** views of a saved drawing for diffDrawn() (at load only: it allocates) */
  const drawnOf = (/** @type {Uint8Array} */ u8) => {
    const f = (/** @type {number} */ k) => new Float32Array(u8.buffer, u8.byteOffset + 4 + k * cap * 4, cap);
    return { n: new Int32Array(u8.buffer, u8.byteOffset, 1)[0], x: f(0), y: f(1), age: f(2), life: f(3), phase: f(4) };
  };
  /** the moment a particle changes hands in a hand-over, 0..1: its own for life */
  const turnOf = (/** @type {number} */ ph) => hash2((ph * 16777216) | 0, 0x5717);
  const COLLIDE = { none: 0, die: 1, bounce: 2, stick: 3 };
  /** what a path hands over · the clock (a float kept in a field of an object is boxed at every store) */
  const PT = new Float64Array(3), CLOCK = new Float64Array(1);

  /**
   * One particle of type `t` from SP: position, base velocity, angle and spread in degrees (NaN = the descriptor's).
   * @param {number} t type id
   */
  function spawn(t) {
    if (ps.count >= cap) { ps.dropped++; return; }
    const d = types[t];
    const i = ps.count++;
    const angle = SP[SP_ANGLE], spread = SP[SP_SPREAD];
    roll(6);                                  // six draws per particle, always in the same order
    const a = ((angle === angle ? angle : d.angle) + (RN[0] - 0.5) * (spread === spread ? spread : d.spread)) * DEG;
    const s = d.sp0 + (d.sp1 - d.sp0) * RN[1];
    x[i] = SP[SP_X] + (RN[2] - 0.5) * d.aw;
    y[i] = SP[SP_Y] + (RN[3] - 0.5) * d.ah;
    vx[i] = Math.cos(a) * s + SP[SP_VX] * d.inherit;
    vy[i] = Math.sin(a) * s + SP[SP_VY] * d.inherit;
    age[i] = 0;
    life[i] = d.l0 + (d.l1 - d.l0) * RN[4];
    phase[i] = RN[5];
    kind[i] = t;
    stuck[i] = 0;
    if (!d.used) d.used = true;
  }

  /** @param {number} i */
  function kill(i) {
    const last = --ps.count;
    if (i !== last) {
      x[i] = x[last]; y[i] = y[last]; vx[i] = vx[last]; vy[i] = vy[last];
      age[i] = age[last]; life[i] = life[last]; phase[i] = phase[last];
      kind[i] = kind[last]; stuck[i] = stuck[last];
    }
  }

  /**
   * What a type says, its row's px on this frame and your own fields over them. A row whose source is a strip wider than the reference frame falls
   * across this one: the strip spans it, a particle lives long enough to cross its height, as many are in the air as its area asks for. A source you
   * size yourself gives in proportion to its width, unless you give the rate too.
   * @param {ParticleDesc} desc @returns {any}
   */
  function typeOf(desc) {
    if (!desc.row) return desc;
    const { row, ...own } = desc, S = scaleOf(opts.unit), k = S.k, b = /** @type {any} */ (scaleTable(row, LENGTHS, k, [], ['size'])), ba = row.area;
    if (ba && ba[0] >= WIDE && (S.w !== 640 || S.h !== 360 || k !== 1)) {
      const tall = S.h / REF_SIDE / k;
      b.area = [(ba[0] * S.w) / 640, ba[1] * k];
      if (row.life !== undefined) b.life = typeof row.life === 'number' ? row.life * tall : row.life.map((/** @type {number} */ l) => l * tall);
      if (typeof row.rate === 'number') b.rate = (row.rate * S.area) / tall;
    }
    const d = { ...b, ...own };
    if (own.area && b.area && b.area[0] > 0 && own.rate === undefined && typeof b.rate === 'number' && own.area[0] > 0) d.rate = (b.rate * own.area[0]) / b.area[0];
    return d;
  }

  const ps = {
    /** live particles */
    count: 0,
    capacity: cap,
    /** particles refused because the pool was full */
    dropped: 0,
    /** raw arrays (valid for indices < count) for consumers that want to batch without the callback */
    x, y, vx, vy, age, life, kind,
    /** the types given by name: { name: id } @type {Record<string, number>} */
    types: {},
    /** s since the pool began (in a stitched loop: into the loop): what a path is asked at */
    get time() { return CLOCK[0]; },
    set time(v) { CLOCK[0] = v; },

    /**
     * A type (the header); returns the id used by burst() / emitter().
     * @param {ParticleDesc} type
     * @returns {number}
     */
    define(type) {
      TYPE_OPTIONS(type);
      const desc = typeOf(type);
      if (desc.push && typeof desc.push.vel !== 'function') throw new Error('a type of createParticles: `push` takes what has vel(x, y, out): a field (live/field.js), or pushOf(...)');
      const sp = rangeOf(desc.speed, [10, 40]);
      const lf = rangeOf(desc.life, [0.4, 0.8]);
      const cols = desc.colors && desc.colors.length ? desc.colors : [0xffffff];
      const color = new Uint32Array(LUT);
      for (let i = 0; i < LUT; i++) {
        const f = (i / (LUT - 1)) * (cols.length - 1);
        if (desc.smooth && cols.length > 1) {
          const k = Math.min(cols.length - 2, Math.floor(f));
          color[i] = mixHex(cols[k], cols[k + 1], f - k);
        } else {
          color[i] = cols[Math.min(cols.length - 1, Math.floor((i / LUT) * cols.length))];
        }
      }
      types.push({
        rate: desc.rate ?? 0, burst: desc.burst ?? 8,
        angle: desc.angle ?? -90, spread: desc.spread ?? 360,
        sp0: sp[0], sp1: sp[1], l0: lf[0], l1: lf[1],
        gravity: desc.gravity ?? 0, drag: desc.drag ?? 0, wind: desc.wind ?? 0, wander: desc.wander ?? 0,
        size: bakeCurve(desc.size, [2, 1]), color,
        alpha: bakeCurve(desc.alpha, [1, 0]), emissive: bakeCurve(desc.emissive, 0),
        collide: COLLIDE[desc.collide ?? 'none'], bounce: desc.bounce ?? 0.4, friction: desc.friction ?? 0.3,
        dieInWater: !!desc.dieInWater, dieInAir: !!desc.dieInAir, blend: desc.blend ?? 'alpha',
        aw: desc.area ? desc.area[0] : 0, ah: desc.area ? desc.area[1] : 0, inherit: desc.inherit ?? 0,
        report: !!desc.report, push: desc.push ?? null, steady: desc.steady ?? (desc.rate ?? 0) > 0, used: false,
        lit: desc.level ? litBy(desc.level) : null, glow: desc.glow ?? null, top: cols.reduce((/** @type {number} */ m, /** @type {number} */ c) => (lightness(c) > lightness(m) ? c : m)),
      });
      return types.length - 1;
    },

    /**
     * A second type id with the compiled descriptor of `type` (its tables are shared, never written): a PRIVATE id
     * for a caller that flags its particles by type (drawInto styles.alphaTypes: marks/hovering.js masks by type).
     * @param {number} type @returns {number}
     */
    clone(type) {
      if (!types[type]) throw new Error(`particles.clone: no type ${type}`);
      types.push({ ...types[type] });
      return types.length - 1;
    },

    /**
     * Emit a one-shot burst.
     * @param {number} type @param {number} px @param {number} py
     * @param {number} [count]   default: the descriptor's `burst`
     * @param {number} [angle]   cone centre override, degrees (e.g. along a hit direction)
     * @param {number} [bvx]     base velocity (scaled by the descriptor's `inherit`)
     * @param {number} [bvy]
     * @param {number} [spread]  cone width override, degrees
     */
    burst(type, px, py, count, angle = NaN, bvx = 0, bvy = 0, spread = NaN) {
      const n = count ?? types[type].burst;
      SP[SP_X] = px; SP[SP_Y] = py; SP[SP_VX] = bvx; SP[SP_VY] = bvy; SP[SP_ANGLE] = angle; SP[SP_SPREAD] = spread;
      for (let i = 0; i < n; i++) spawn(type);
    },

    /**
     * Create a continuous emitter (uses the type's `rate`): at (x, y), moved by writing x / y, or on a path (anything pathOf takes: a body, a
     * part, a point of a thread, a function of time), whose speed it then hands on (`inherit`).
     * @param {number} type @param {any} px @param {number} [py]
     * @returns {Emitter}
     */
    emitter(type, px, py) {
      const at = new Float64Array(5), path = typeof px === 'number' ? null : pathOf(px);
      if (path) { path(ps.time, PT); at[0] = PT[0]; at[1] = PT[1]; } else { at[0] = px; at[1] = /** @type {number} */ (py); }
      /** @type {Emitter & { dead: boolean, at: Float64Array }} */
      const e = {
        type, at, get x() { return at[0]; }, set x(v) { at[0] = v; }, get y() { return at[1]; }, set y(v) { at[1] = v; },
        get vx() { return at[2]; }, set vx(v) { at[2] = v; }, get vy() { return at[3]; }, set vy(v) { at[3] = v; },
        active: true, rate: types[type].rate, angle: NaN, path, level: null,
        dead: false,
        remove() { e.dead = true; },
      };
      emitters.push(e);
      return e;
    },

    /**
     * Advance every emitter and particle one step.
     * @param {number} dt
     * @param {{ solidAt: (x: number, y: number) => boolean, waterAt?: (x: number, y: number) => boolean } | null} [ground]   needed for
     *   collide / dieInWater / dieInAir: a tilemap, a createCollider, a kit, groundOf(…); without waterAt nothing is wet
     * @param {import('./phys/verlet.js').WindFn | { vel: import('./phys/verlet.js').WindFn } | null} [wind]
     */
    update(dt, ground = null, wind = null) {
      TO.clear(); mixN = -1; CLOCK[0] += dt;
      const tilemap = ground, blow = typeof wind === 'function' ? null : wind;
      const wet = tilemap !== null && tilemap.waterAt !== undefined ? /** @type {{ waterAt: (x: number, y: number) => boolean }} */ (tilemap) : null;
      for (let e = emitters.length - 1; e >= 0; e--) {
        const em = emitters[e];
        if (em.dead) { emitters.splice(e, 1); continue; }
        const A = em.at;
        if (em.path !== null) {
          em.path(CLOCK[0], PT);
          A[2] = (PT[0] - A[0]) / dt; A[3] = (PT[1] - A[1]) / dt; A[0] = PT[0]; A[1] = PT[1];
        }
        if (!em.active || em.rate <= 0) continue;
        // (every float in an array: one stored to a field of an object, or picked by `level ? float : rate`, is boxed)
        PT[2] = em.rate;
        if (em.level !== null) PT[2] *= em.level(CLOCK[0]);
        let acc = A[4] + PT[2] * dt;
        if (acc >= 1) {
          SP[SP_X] = A[0]; SP[SP_Y] = A[1]; SP[SP_VX] = A[2]; SP[SP_VY] = A[3]; SP[SP_ANGLE] = em.angle; SP[SP_SPREAD] = NaN;
          while (acc >= 1) { acc -= 1; spawn(em.type); }
        }
        A[4] = acc;
      }
      for (let i = 0; i < ps.count; i++) {
        const a = age[i] + dt;
        if (a >= life[i]) { kill(i); i--; continue; }
        age[i] = a;
        if (stuck[i]) continue;
        const d = types[kind[i]];
        let pvx = vx[i], pvy = vy[i];
        pvy += d.gravity * dt;
        // (Math.max / Math.min, not `k < 0 ? 0 : k`: a small integer in one arm of a ternary makes the engine box
        //  the float in the other: two heap numbers per particle and tick)
        if (d.drag > 0) {
          const kk = Math.max(0, 1 - d.drag * dt);
          pvx *= kk; pvy *= kk;
        }
        if (wind && d.wind > 0) {
          // whole pixels on purpose: a non-integer argument is boxed at the call (2 heap numbers per particle and
          // tick); the wind field does not vary inside a pixel
          if (blow) blow.vel(x[i] | 0, y[i] | 0, windOut); else /** @type {import('./phys/verlet.js').WindFn} */ (wind)(x[i] | 0, y[i] | 0, windOut);
          const k = Math.min(1, d.wind * dt);
          pvx += (windOut[0] - pvx) * k;
          pvy += (windOut[1] - pvy) * k;
        }
        if (d.wander > 0) {
          // smooth per-particle flutter: two incommensurate sines keyed by the particle's phase
          const ph = phase[i] * 6.2832;
          pvx += Math.sin(a * 5.3 + ph) * d.wander * dt;
          pvy += Math.cos(a * 4.1 + ph * 1.7) * d.wander * dt * 0.6;
        }
        let nx = x[i] + pvx * dt, ny = y[i] + pvy * dt;
        if (d.push !== null) {               // carried: moved with the field, its own velocity untouched
          d.push.vel(x[i] | 0, y[i] | 0, flowOut);
          nx += flowOut[0] * dt; ny += flowOut[1] * dt;
        }
        if (tilemap && (d.dieInWater || d.dieInAir || d.collide !== 0)) {
          // the tile queries get WHOLE pixels (the pixel that holds the point: the same tile, and an integer is not
          // boxed at the call — two heap numbers per query otherwise)
          const ix = Math.floor(nx) | 0, iy = Math.floor(ny) | 0;
          if (d.dieInWater ? wet !== null && wet.waterAt(ix, iy) : d.dieInAir && !(wet !== null && wet.waterAt(ix, iy))) { if (d.report) { HV[0] = pvx; HV[1] = pvy; hit(i, ix, iy); } kill(i); i--; continue; }
          if (d.collide !== 0 && tilemap.solidAt(ix, iy)) {
            if (d.report) { HV[0] = pvx; HV[1] = pvy; hit(i, ix, iy); }
            if (d.collide === 1) { kill(i); i--; continue; }
            if (d.collide === 3) { stuck[i] = 1; vx[i] = 0; vy[i] = 0; continue; }
            const keep = 1 - d.friction, ox = Math.floor(x[i]) | 0, oy = Math.floor(y[i]) | 0;
            if (!tilemap.solidAt(ix, oy)) { pvy = -pvy * d.bounce; pvx *= keep; ny = y[i]; }
            else if (!tilemap.solidAt(ox, iy)) { pvx = -pvx * d.bounce; pvy *= keep; nx = x[i]; }
            else { pvx = -pvx * d.bounce; pvy = -pvy * d.bounce; nx = x[i]; ny = y[i]; }
          }
        }
        vx[i] = pvx; vy[i] = pvy;
        x[i] = nx; y[i] = ny;
      }
    },

    /**
     * Hand every live particle to `cb(x, y, size, color, alpha, emissive, blend, type, age, rnd, vx, vy)` (the header).
     * Pass `blend` to visit only one blend group (so the renderer can batch per blend mode).
     * @param {ParticleDraw} cb
     * @param {'add' | 'alpha' | 'solid'} [blend]
     */
    draw(cb, blend) {
      const mixed = mixN >= 0, n = mixed ? mixN : ps.count;
      const sx = mixed ? mix.x : x, sy = mixed ? mix.y : y, sa = mixed ? mix.age : age, sl = mixed ? mix.life : life, sk = mixed ? mix.kind : kind;
      const sp = mixed ? mix.phase : phase, sv = mixed ? mix.vx : vx, sw = mixed ? mix.vy : vy;
      for (let i = 0; i < n; i++) {
        const d = types[sk[i]];
        if (blend !== undefined && d.blend !== blend) continue;
        const f = sa[i] / sl[i];
        const k = f >= 1 ? LUT - 1 : (f * (LUT - 1) + 0.5) | 0;
        let al = d.alpha[k], col = d.color[f >= 1 ? LUT - 1 : (f * LUT) | 0];
        if (al <= 0) continue;
        if (d.lit !== null) { d.lit(Math.floor(sx[i]) | 0, Math.floor(sy[i]) | 0); LIT[1] = al; col = inLight(col, d.glow, d.top); al = LIT[1]; }
        cb(sx[i], sy[i], d.size[k], col, al, d.emissive[k], d.blend, sk[i], f, sp[i], sv[i], sw[i]);
      }
    },

    /**
     * Draw every live particle straight into the renderer's batches — no per-particle callback
     * (the callback of draw() boxes its float arguments). Same picture as three draw() calls, in this order:
     *   'solid'  batch.rect, a pixel-snapped size×size square, Batch style `styles.solid`
     *   'alpha'  fx.circle (size >= 2.5) or fx.point, FxBatch style `styles.alpha`
     *   'add'    fx.point, FxBatch style `styles.add`
     * `styles.byType[type]` overrides the FxBatch style of one particle type (steam, motes);
     * `styles.alphaOf(type, x, y)` is called only for the types flagged in `styles.alphaTypes`
     * and multiplies their alpha (<= 0 skips the particle); its x, y are the WHOLE pixel that holds the particle.
     * With `styles.alphaOut` (a Float32Array or Float64Array of length >= 1) alphaOf() writes its factor into
     * `alphaOut[0]` and its return value is ignored — a float returned across a call is a heap number per particle.
     * `styles.emit` (the renderer, or anything with emitPoints(buf, n, gain)) gets the glowing 'alpha' and 'add'
     * particles of the steady types as FX_POINT_STRIDE records, slot 4 = alpha x emissive; `styles.emitGain` (1). It is
     * called at least once, with n = 0 when none glows: that prepares the renderer before the first ember.
     * `styles.flash` (createFlashPools, or anything with addPoints(buf, n)) gets those of every other type.
     * @param {{ rect: Function, style: Function } | null} batch   r.batch (null skips 'solid')
     * @param {{ point: Function, circle: Function, style: Function, rect?: Function, points?: Function } | null} fx   r.fx (null skips 'alpha' / 'add')
     * @param {{ solid?: any, alpha?: any, add?: any, byType?: ArrayLike<any>, alphaTypes?: ArrayLike<any>,
     *           alphaOf?: (type: number, x: number, y: number) => number | void, alphaOut?: Float32Array | Float64Array,
     *           emit?: { emitPoints: (buf: Float32Array, n: number, gain: number) => any } | null, emitGain?: number,
     *           flash?: { addPoints: (buf: Float32Array, n: number) => any } | null }} [styles]
     * @returns {number} particles drawn
     */
    drawInto(batch, fx, styles = NO_STYLES) {
      STYLES_OPTIONS(styles);
      const mixed = mixN >= 0, n = mixed ? mixN : ps.count;
      if (n === 0) { if (fx && styles.emit) styles.emit.emitPoints(ebuf, 0, 1); return 0; }
      const sx = mixed ? mix.x : x, sy = mixed ? mix.y : y, sa = mixed ? mix.age : age, sl = mixed ? mix.life : life, sk = mixed ? mix.kind : kind;
      let drawn = 0;
      if (batch) {
        let styled = false;
        for (let i = 0; i < n; i++) {
          const d = types[sk[i]];
          if (d.blend !== 'solid') continue;
          const f = sa[i] / sl[i];
          const k = f >= 1 ? LUT - 1 : (f * (LUT - 1) + 0.5) | 0;
          if (d.alpha[k] <= 0) continue;
          if (!styled) { styled = true; if (styles.solid) batch.style(styles.solid); }
          const s = Math.max(1, Math.round(d.size[k])) | 0;          // whole numbers: nothing is boxed at the call
          let col = d.color[f >= 1 ? LUT - 1 : (f * LUT) | 0];
          if (d.lit !== null) { d.lit(Math.floor(sx[i]) | 0, Math.floor(sy[i]) | 0); LIT[1] = d.alpha[k]; col = inLight(col, d.glow, d.top); }
          batch.rect(Math.floor(sx[i] - s * 0.5) | 0, Math.floor(sy[i] - s * 0.5) | 0, s, s, col);
          drawn++;
        }
      }
      if (!fx) return drawn;
      const byType = styles.byType, alphaTypes = styles.alphaTypes, alphaOf = styles.alphaOf;
      const alphaOut = styles.alphaOut || null, emit = styles.emit || null, gain = styles.emitGain ?? 1, flash = styles.flash || null;
      // FxBatch.points(buf, n) — records of FX_POINT_STRIDE floats: x, y, size, colour, alpha, kind (0 point,
      // 1 circle of radius size/2) — is the allocation-free path (a float handed to fx.point / fx.circle is boxed
      // at the call: 4 heap numbers per particle). Used when the FxBatch has points(); otherwise the calls below.
      const typed = typeof /** @type {any} */ (fx).points === 'function';
      // …without it a point is handed over as the pixel-snapped square it becomes (the arithmetic of
      // FxBatch.point, done here): fx.rect(x0, y0, s, s) takes whole numbers, so only the alpha is still boxed —
      // one heap number per particle instead of four
      const rects = !typed && typeof /** @type {any} */ (fx).rect === 'function';
      let nb = 0, ne = 0, ns = 0, far = false;
      /** @type {any} */ let cur = null;
      for (let pass = 0; pass < 2; pass++) {
        const want = pass === 0 ? 'alpha' : 'add';
        const base = pass === 0 ? styles.alpha : styles.add;
        for (let i = 0; i < n; i++) {
          const t = sk[i], d = types[t];
          if (d.blend !== want) continue;
          const f = sa[i] / sl[i];
          const k = f >= 1 ? LUT - 1 : (f * (LUT - 1) + 0.5) | 0;
          let al = d.alpha[k];
          if (al <= 0) continue;
          // (whole pixels: a float argument of a callback is a heap number per call)
          if (alphaOf && alphaTypes && alphaTypes[t]) {
            if (alphaOut !== null) { alphaOf(t, Math.floor(sx[i]) | 0, Math.floor(sy[i]) | 0); al *= alphaOut[0]; }
            else al *= /** @type {number} */ (alphaOf(t, Math.floor(sx[i]) | 0, Math.floor(sy[i]) | 0));
            if (al <= 0) continue;
          }
          const st = (byType && byType[t]) || base;
          if (st && st !== cur) {
            if (nb > 0) { /** @type {any} */ (fx).points(pbuf, nb); nb = 0; }
            cur = st; fx.style(st); far = isBehind(st);
          }
          const sz = d.size[k];
          let col = d.color[f >= 1 ? LUT - 1 : (f * LUT) | 0];
          if (d.lit !== null) { d.lit(Math.floor(sx[i]) | 0, Math.floor(sy[i]) | 0); LIT[1] = al; col = inLight(col, d.glow, d.top); al = LIT[1]; }
          if (emit !== null && d.steady && !far && d.emissive[k] > 0) {
            if (ne === PBUF_N) { emit.emitPoints(ebuf, ne, gain); ne = 0; }
            const o = ne++ * FX_POINT_STRIDE;
            ebuf[o] = sx[i]; ebuf[o + 1] = sy[i]; ebuf[o + 2] = sz; ebuf[o + 3] = col; ebuf[o + 4] = al * d.emissive[k]; ebuf[o + 5] = pass === 0 && sz >= 2.5 ? 1 : 0;
          } else if (flash !== null && !d.steady && !far && d.emissive[k] > 0) {
            if (ns === PBUF_N) { flash.addPoints(sbuf, ns); ns = 0; }
            const o = ns++ * FX_POINT_STRIDE;
            sbuf[o] = sx[i]; sbuf[o + 1] = sy[i]; sbuf[o + 2] = sz; sbuf[o + 3] = col; sbuf[o + 4] = al * d.emissive[k]; sbuf[o + 5] = pass === 0 && sz >= 2.5 ? 1 : 0;
          }
          if (typed) {
            if (nb === PBUF_N) { /** @type {any} */ (fx).points(pbuf, nb); nb = 0; }
            const o = nb++ * FX_POINT_STRIDE;
            pbuf[o] = sx[i]; pbuf[o + 1] = sy[i]; pbuf[o + 2] = sz; pbuf[o + 3] = col; pbuf[o + 4] = al; pbuf[o + 5] = pass === 0 && sz >= 2.5 ? 1 : 0;
          } else if (pass === 0 && sz >= 2.5) fx.circle(sx[i], sy[i], sz * 0.5, col, al);
          else if (rects) {
            const sq = sz < 1 ? 1 : Math.round(sz) | 0, h = (sq - 1) * 0.5;
            /** @type {any} */ (fx).rect(Math.floor(sx[i] - h) | 0, Math.floor(sy[i] - h) | 0, sq, sq, col, al);
          } else fx.point(sx[i], sy[i], sz, col, al);
          drawn++;
        }
        if (nb > 0) { /** @type {any} */ (fx).points(pbuf, nb); nb = 0; }
      }
      if (emit !== null) emit.emitPoints(ebuf, ne, gain);
      if (ns > 0 && flash !== null) flash.addPoints(sbuf, ns);
      return drawn;
    },

    /** Bytes of a saved state: the pool, what came down, and 72 per emitter (fixed once every emitter exists). */
    get stateBytes() { return stateSize(); },
    /** Copy the full state out. @param {Uint8Array} u8 stateBytes long */
    save(u8) {
      checkSize(u8, 'save');
      N0[0] = ps.count; N1[0] = ps.dropped; N1[1] = TO.touched; EM[0] = CLOCK[0];
      for (let e = 0, o = 1; e < emitters.length; e++, o += EMITTER_F) {
        const em = emitters[e], A = em.at;
        EM[o] = A[0]; EM[o + 1] = A[1]; EM[o + 2] = A[2]; EM[o + 3] = A[3]; EM[o + 4] = em.rate; EM[o + 5] = em.angle;
        EM[o + 6] = A[4]; EM[o + 7] = em.active ? 1 : 0; EM[o + 8] = em.type;
      }
      u8.set(BYTES); u8.set(TB, SIZE); u8.set(KB, SIZE + TB.length); u8.set(EMB, SIZE + TSIZE);
    },
    /** Put a saved state back: particles, contacts, random numbers, emitters. @param {Uint8Array} u8 what save() wrote */
    load(u8) {
      checkSize(u8, 'load');
      let parts = partsOf.get(u8);
      if (!parts) partsOf.set(u8, parts = [u8.subarray(0, SIZE), u8.subarray(SIZE, SIZE + TB.length), u8.subarray(SIZE + TB.length, SIZE + TSIZE), u8.subarray(SIZE + TSIZE)]);
      BYTES.set(parts[0]); TB.set(parts[1]); KB.set(parts[2]); EMB.set(parts[3]);
      ps.count = N0[0]; ps.dropped = N1[0]; TO.touched = N1[1]; CLOCK[0] = EM[0];
      for (let e = 0, o = 1; e < emitters.length; e++, o += EMITTER_F) {
        const em = emitters[e], A = em.at;
        A[0] = EM[o]; A[1] = EM[o + 1]; A[2] = EM[o + 2]; A[3] = EM[o + 3]; em.rate = EM[o + 4]; em.angle = EM[o + 5];
        A[4] = EM[o + 6]; em.active = EM[o + 7] === 1; em.type = EM[o + 8];
      }
      mixN = -1;
    },
    /**
     * Draw the random numbers of tick n of a loop from now on: the same tick gives the same particles in every loop
     * (createStitch calls it before each tick). At n = 0 the emitters start a new count: round(rate x T) a loop.
     * @param {number} n
     */
    reseed(n) {
      RS[0] = (hash2(n, 0x2f6b, seed0) * 4294967296) >>> 0; CLOCK[0] = n * STEP;
      if (n > 0 && counting) return;
      counting = true;
      for (let e = 0; e < emitters.length; e++) {
        let acc = 0.5;                       // (the first call may be in mid-loop: what ticks 0 .. n - 1 would have left)
        for (let k = 0; k < n; k++) { acc += emitters[e].rate * STEP; acc -= Math.floor(acc); }
        emitters[e].at[4] = acc;
      }
    },
    /** Seconds until nothing is left of how the pool began: the longest life of any type an emitter or a burst has used. */
    get settle() {
      let s = 0;
      for (const d of types) if (d.used) s = Math.max(s, d.l1);
      for (const e of emitters) s = Math.max(s, types[e.type].l1);
      return s;
    },
    /** what createStitch calls it in its report */
    name: 'particles',
    /** Bytes of what drawing needs (places, ages, types). */
    drawBytes: DRAW,
    /** Copy out only what drawing needs: one tick of a stitch's tail. @param {Uint8Array} u8 drawBytes long */
    saveDrawn(u8) { N0[0] = ps.count; u8.set(DRAWN); if (mix === null) mixBuffers(); },

    /**
     * Show a mix of the live pool and a saved tail until the next update() or load(): whole particles, each on one side.
     * With `at` (createStitch hands it over) a particle born since tick 0 is always the live one, a tail particle
     * whose life ends inside the hand-over just lives it out, and only those that outlast it change hands,
     * each at its own moment: with a hand-over as long as the longest life nothing pops. Without `at` every particle
     * changes hands at its own moment.
     * @param {Uint8Array} tail what saveDrawn() wrote @param {number} level 0 = the tail alone, 1 = the live pool alone
     * @param {{ tick: number, ticks: number }} [at] ticks since the hand-over began, and its length
     */
    blendDrawn(tail, level, at) {
      mixN = -1;
      if (level >= 1) return;
      if (mix === null) mixBuffers();
      const m = mix, X = m.x, Y = m.y, A = m.age, L = m.life, P = m.phase, U = m.vx, W = m.vy, K = m.kind;
      const TX = m.tx, TY = m.ty, TA = m.ta, TL = m.tl, TP = m.tp, TU = m.tvx, TW = m.tvy, TK = m.tk;
      m.bytes.set(tail);
      // ages, in seconds: younger than `born` = born since tick 0; less than `rest` to live = gone before it is over
      const born = at && at.tick > 0 ? (at.tick + 0.5) * STEP : -1, rest = at ? (at.ticks - at.tick) * STEP : -1;
      let n = 0;
      for (let i = 0, tn = m.n[0]; i < tn; i++) {
        const a = TA[i];
        if (a < born || (TL[i] - a > rest && turnOf(TP[i]) < level)) continue;
        X[n] = TX[i]; Y[n] = TY[i]; A[n] = a; L[n] = TL[i]; P[n] = TP[i]; U[n] = TU[i]; W[n] = TW[i]; K[n] = TK[i]; n++;
      }
      for (let i = 0; i < ps.count; i++) {
        const a = age[i];
        if (!(a < born || (life[i] - a > rest && turnOf(phase[i]) < level))) continue;
        X[n] = x[i]; Y[n] = y[i]; A[n] = a; L[n] = life[i]; P[n] = phase[i]; U[n] = vx[i]; W[n] = vy[i]; K[n] = kind[i]; n++;
      }
      mixN = n;
    },
    /**
     * Compare two saved drawings at one tick of a hand-over (createStitch.report): out[0] += the particles drawn,
     * out[1] += the ones that change hands and are not the same particle in both, out[2] += how many more b holds.
     * @param {Uint8Array} a @param {Uint8Array} b @param {Float64Array} out @param {{ tick: number, ticks: number }} at
     */
    diffDrawn(a, b, out, at) {
      const p = drawnOf(a), q = drawnOf(b), rest = (at.ticks - at.tick) * STEP, there = new Map();
      // who a particle is: its own random number and its age in ticks (one that lives longer than the loop has a twin)
      const id = (/** @type {typeof p} */ s, /** @type {number} */ i) => Math.round(s.age[i] / STEP) + s.phase[i];
      for (let j = 0; j < q.n; j++) if (q.life[j] - q.age[j] > rest) there.set(id(q, j), j);
      let change = 0;
      for (let i = 0; i < p.n; i++) {
        if (!(p.life[i] - p.age[i] > rest)) continue;
        const j = there.get(id(p, i));
        if (j !== undefined && Math.abs(p.x[i] - q.x[j]) < 0.5 && Math.abs(p.y[i] - q.y[j]) < 0.5) there.delete(id(p, i)); else change++;
      }
      out[0] += (p.n + q.n) / 2; out[1] += (change + there.size) / 2; out[2] += q.n - p.n;
    },

    /** Number of live emitters. */
    emitterCount: () => emitters.length,

    /** Remove every particle (and optionally every emitter) — scene change. */
    clear(alsoEmitters = false) {
      ps.count = 0; mixN = -1; TO.clear();
      if (alsoEmitters) emitters.length = 0;
    },
  };

  /**
   * Run every code path once with throw-away particles, then put the system back exactly as it was created (see
   * the header: complete type feedback before the first real tick). About 1 ms; `opts.warm === false` skips it.
   */
  function warm() {
    const seed0 = RS[0];
    const T = [
      ps.define({ burst: 2, gravity: 60, drag: 3, wind: 1, wander: 20, report: true, collide: 'bounce', bounce: 0.45, friction: 0.25, blend: 'solid', size: [2, 1], inherit: 0.5, area: [4, 4], life: [0.2, 0.6] }),
      ps.define({ burst: 2, gravity: -20.5, wind: 0.8, collide: 'die', dieInWater: true, report: true, blend: 'add', emissive: [1, 0.2], steady: true, push: WARM_FLOW, level: WARM_LAMP, size: [1.5, 1], colors: [0xffffff, 0x808080], smooth: true, life: [0.2, 0.6] }),
      ps.define({ burst: 1, drag: 0.8, collide: 'stick', blend: 'alpha', size: [2, 5], alpha: [0, 0.45, 0.25, 0], life: [0.2, 0.6] }),
      ps.define({ rate: 45, burst: 1, wander: 14, blend: 'add', alpha: [0, 0.8, 0.8, 0], life: [0.05, 0.3], speed: 3.5 }),
      ps.define({ burst: 1, blend: 'alpha', size: 1.25, alpha: 0.5, life: 0.25, spread: 0, angle: 90, speed: [20.5, 60.5], gravity: 400.5, collide: 'bounce' }),
    ];
    const em = ps.emitter(T[3], 0.5, -3.5);
    em.vx = 1.5; em.vy = -0.5;
    for (let k = 0; k < 420; k++) {
      const t = T[k % 5];
      if ((k & 3) === 0) ps.burst(t, (k % 37) - 18.5, (k % 5) - 2.5);
      else if ((k & 3) === 1) ps.burst(t, (k % 29) - 14.5, -1.5, 2, -45.5, 3.5, -2.5, 30.5);
      em.x = (k % 11) - 5.5; em.angle = k & 8 ? NaN : -80.5;
      ps.update(1 / 60, k & 1 ? WARM_TILES : null, k & 2 ? WARM_WIND : null);
      if (k & 4) ps.drawInto(WARM_BATCH, WARM_FX, k & 8 ? WARM_STYLES : WARM_STYLES_OUT);
      else if (k & 16) ps.drawInto(null, k & 32 ? WARM_FX : WARM_FX_OLD, NO_STYLES);
      else ps.draw(WARM_CB, k & 8 ? 'add' : undefined);
    }
    ps.count = 0; ps.dropped = 0; ps.time = 0; TO.clear(); emitters.length = 0; types.length = 0; RS[0] = seed0;
  }
  if (/** @type {any} */ (opts).warm !== false) warm();
  for (const [name, type] of Object.entries(opts.types ?? {})) ps.types[name] = ps.define(type);
  return TO.on(ps);
}

/** a landing of a few drops: what burstType() takes for a row where a kit gives none */
export const LANDING = Object.freeze({ burst: 3, angle: -90, spread: 110, speed: Object.freeze([24, 70]), life: Object.freeze([0.18, 0.4]), gravity: 380, drag: 1, size: Object.freeze([1.6, 1]), alpha: Object.freeze([0.8, 0.6, 0]) });

/**
 * The type a kit bursts from its option, the same forms for every kit: false = none (-1) · a number = that type · a string = that name in
 * ctx.emit (createLife({ emit }), createParticles({ types })) · a row = one of its own, in `colors` · true or nothing = `name` in ctx.emit (only when
 * the kit has no colours of its own), else `row` in `colors`. Call it once, when the kit first sees its pool: it may define a type.
 * @param {boolean | string | number | Record<string, any> | undefined} opt @param {string} name what the kit calls it @param {Record<string, any> | null} row the kit's own (null: LANDING)
 * @param {any} ps createParticles() or null @param {{ emit?: Record<string, number> } | null | undefined} ctx @param {number[]} colors @param {boolean} own the caller gave colours @param {string} who for the error
 * @returns {number} its id, -1: none
 */
export function burstType(opt, name, row, ps, ctx, colors, own, who) {
  if (opt === false || !ps) return -1;
  if (typeof opt === 'number') return opt;
  const named = typeof opt === 'string', known = ctx && ctx.emit ? ctx.emit[named ? /** @type {string} */ (opt) : name] : undefined;
  if (known !== undefined && (named || (!own && (opt === true || opt === undefined || opt === null)))) return known;
  if (named) throw new Error(`${who}: "${opt}" is no name in createLife({ emit }) (have: ${Object.keys(ctx?.emit ?? {}).join(', ') || 'none'}); false | true | a name | a type id`);
  return ps.define({ row: opt && typeof opt === 'object' ? opt : row ?? LANDING, colors });
}

// stand-ins of warm(): a tile field with a floor, two walls and a pool; a breeze; sinks for the draw calls
const WARM_TILES = /** @type {any} */ ({ solidAt: (/** @type {number} */ px, /** @type {number} */ py) => py >= 12 || px <= -22 || px >= 22, waterAt: (/** @type {number} */ px, /** @type {number} */ py) => py >= 6 && px > 8 && px < 14 });
const WARM_WIND = (/** @type {number} */ px, /** @type {number} */ py, /** @type {Float32Array} */ out) => { out[0] = 6.5 - (px & 7); out[1] = -1.5 + (py & 3) * 0.25; };
const WARM_LAMP = (/** @type {number} */ px, /** @type {number} */ _py) => (px & 7) * 0.125;
const WARM_FLOW = { vel: (/** @type {number} */ px, /** @type {number} */ py, /** @type {Float32Array} */ out) => { out[0] = -4.5 + (py & 7); out[1] = 2.5 - (px & 3); } };
const WARM_SINK = () => {};
const WARM_BATCH = { rect: WARM_SINK, style: WARM_SINK };
const WARM_FX = { point: WARM_SINK, circle: WARM_SINK, rect: WARM_SINK, points: WARM_SINK, style: WARM_SINK };
const WARM_FX_OLD = { point: WARM_SINK, circle: WARM_SINK, style: WARM_SINK };
const WARM_OUT = new Float32Array(1);
const WARM_STYLES = { solid: {}, alpha: {}, add: {}, byType: [null, {}], alphaTypes: [0, 1, 0, 1], alphaOf: (/** @type {number} */ _t, /** @type {number} */ px, /** @type {number} */ _py) => 0.25 + (px & 3) * 0.25, emit: { emitPoints: WARM_SINK }, flash: { addPoints: WARM_SINK } };
const WARM_STYLES_OUT = { alpha: {}, add: {}, alphaTypes: [0, 1, 0, 1], alphaOut: WARM_OUT, alphaOf: (/** @type {number} */ _t, /** @type {number} */ px, /** @type {number} */ _py) => { WARM_OUT[0] = 0.25 + (px & 3) * 0.25; } };
const WARM_CB = WARM_SINK;
