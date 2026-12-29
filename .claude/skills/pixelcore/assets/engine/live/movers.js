// @ts-check
// live/movers — the large, slow movers of a scene (LiveKits, see live/core.js): what turns, what travels, what rides
// at a mooring. They are what keeps the part of a frame above and behind the play band alive. The look is yours: painted `art`, rows of a
// `shape`, or `draw: (b, x, y, kit) => …` for what drifts or bobs; a wheel you painted yourself turns as a part (createPart).
//
//   createRotor(o)        arms round a hub: cloth sails on spars, a propeller, a wheel (a thin ring, or one with a body: a mill
//                         wheel, a cart wheel, a helm, a crank); speed fixed, led by the wind, or turned by hand
//   createDrifter(o)      a body that travels a path (wrap or back and forth) with a slow bob, carrying kits and lights
//   createBobber(o)       a body at a mooring: it bobs, leans with the wind, dips under a load; its lines sag and,
//                         when they run out of slack, go taut and pull it back
//   (small clouds that drift through a band: lobes/lie.js, box)
//
//   life.add(createRotor({ x: 400, y: 90, r: 34, speed: 0.4, windGain: 0.5, colors: WOOD }));                 // cloth sails; look: 'blade', 'rim'
//   life.add(createDrifter({ path: [[-40, 80], [680, 60]], speed: 12, w: 40, h: 14, shape: 'hull', colors: WOOD }));
//   life.add(createBobber({ x: 210, y: 300, w: 56, h: 18, shape: 'hull', moor: [{ x: 170, y: 292, dx: -24, dy: -6 }], colors: WOOD }));
//
// Shared options: `seed`, `z`, `front` (>= 0.5 = pass 1), `colors` (a ramp of 0xRRGGBB, dark to light; neutral greys
// by default), `preset`, `plane` (live/core.js: the kit lives in a background or fore plane's own layer px; createLife
// draws it there at that plane's depth, so far rotors and far vessels scroll with their layer to
// the pixel and scripts/rigid.mjs passes with them on screen). Give a kit on a plane the tones of that plane.
// Presets are rows of data: ROTOR_PRESETS and, for a body, BODY_SHAPES. `preset` (a body: `shape`) takes a
// name or a row of your own (presetRow in live/core.js): a turnstile is { blades: 3, speed: .4, hub: 2 }.
//
// Rules these kits keep: a mover's place is a function of scene time (a drifter is closed-form,
// so it is where it should be whenever the camera comes back); with ctx.v[CLOOP] > 0 everything is closed-form
// and seamless (speeds snap to whole turns or laps per loop; a drifter too slow for one lap per loop
// shuttles instead of travelling: say so in the notes). Every coordinate handed to the batch is a whole pixel (a
// pixel centre for thin lines); update and draw allocate nothing and never hash. A mover casts no light and writes
// no spill of its own: a carried lamp lights from where it is carried, its spill is NOT carried (a spill is a fixed
// anchor: rigid), and behind the play plane a carried lamp is its glass only. A carried kit lives on its CARRIER'S
// plane, whatever plane it was built with (carry() and every step hand it over), so a lamp built without `plane` and
// carried by a far drifter casts nothing and one on a fore drifter lights from where it is drawn. A culled drifter
// still steps what it carries that sets `always` (a lamp's fuse and timer do not wait for the camera).
//
// PAINTED BODIES. The batch draws primitives; a hull or an envelope painted with the paint kits moves as a
// createPainted kit (live/painted.js) that the mover CARRIES: `art: { layer, name, art }` on a drifter, a bobber or a
// floater (live/rides.js) makes one and carries it at the body's centre (then `shape` defaults to 'none': nothing is
// drawn by the batch), or `mover.carry(createPainted({ ... }), dx, dy)` for more than one piece (an envelope 2 px
// over a hull 1 px: two movers). What rides along: any kit with moveTo() (lamp, rotor, a swung or joined thread, painted art, a
// createDeck collision deck), any other kit drawn moved (build it round 0, 0), and `mover.tie(thread, end, dx, dy)`
// keeps one end of a thread (threads/strung.js) on the body (a mooring line, a gangway rope: add it to the manager AFTER the
// mover). A carried kit is told its carrier (`carried(owner)`), its facing (`setFace(face)`, when it turns) and its tilt
// (`tiltQ(q)`, q = 4096 x px of y per px of x, when it changes): painted art shears with it, a deck stands riders on it.
//
// SHADE PER PRIMITIVE. `shade` ('flat' | 'round' | 'bevel') is the style set before `draw(b, x, y, kit, ctx)` runs,
// so it shades EVERY primitive of that draw: a seam on a round-shaded envelope becomes a stud, a crown ellipse a dark
// cap. Switch inside the draw with the ready styles of the kit, all at the body's depth:
//   draw(b, x, y, kit) { b.style(kit.styles.round); b.ellipse(x, y, 30, 14, 0, CLOTH);      // the volume
//                        b.style(kit.styles.flat);  b.rect(x - 20, y, 40, 1, SEAM); }        // seams, patches, lines

import { hash2 } from '../core/rng.js';
import { makeStyle, LINE_STRIDE } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';
import { scaleOf, scaleTable } from '../core/scale.js';
import { outlineOf } from '../core/style.js';
import { takes, takenBy } from '../core/options.js';
import { periodOf, instSeed, onPlane, createOffsetBatch, createOffsetFx, presetRow, presetTable, CT, CLOOP } from './core.js';
import { createPainted } from './painted.js';
import { bakeWheel } from './gear.js';

/** @typedef {import('./core.js').LiveKit} LiveKit @typedef {import('./core.js').LiveCtx} LiveCtx
 * @typedef {{ seed?: number, z?: number, front?: number, colors?: number[],
 *   plane?: import('./core.js').PlaneOpts | import('./core.js').Plane }} MoverCommon
 * @typedef {string | ReadonlyArray<ReadonlyArray<number>>} BodyShape   a name of BODY_SHAPES, or rows of your own */

const TAU = Math.PI * 2, S = LINE_STRIDE;
const GREYS = [0x2c2c2c, 0x4a4a4a, 0x6c6c6c, 0x909090];
/** tone of a ramp at t in 0..1 @param {number[]} ramp @param {number} t */
const tone = (ramp, t) => ramp[Math.max(0, Math.min(ramp.length - 1, Math.round(t * (ramp.length - 1))))];
const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => (v < lo ? lo : v > hi ? hi : v);
const PLAIN = { occ: 0, emis: 0, emisGI: null, outline: null };   // every sticky field: the last kit may have left a glow set
const pc = (/** @type {number} */ v) => Math.floor(v) + 0.5;      // the centre of the pixel under v
/** swing() (live/core.js) at the context's time and loop, into out[k]. The arithmetic is written out HERE: a float
 *  handed to a call that is not inlined (the time, the loop length) is a heap number, 16 B a tick each, and whether
 *  swing() gets inlined depends on what else the process has run. @param {Float64Array} v ctx.v */
const swingInto = (v, /** @type {number} */ w, /** @type {number} */ ph, /** @type {Float64Array} */ out, /** @type {number} */ k) => {
  const t = v[CT], T = v[CLOOP];
  if (!(T > 0)) { out[k] = 0.8 * Math.sin(t * w + ph) + 0.2 * Math.sin(0.41 * t * w + 2.3 * ph); return; }
  const q = TAU / T, n = Math.max(1, Math.round(w / q)), tt = t - Math.floor(t / T) * T;
  out[k] = 0.8 * Math.sin(tt * n * q + ph) + 0.2 * Math.sin(tt * Math.max(1, Math.round(0.41 * n)) * q + 2.3 * ph);
};
const V0 = new Float64Array(8);                                   // a context at t = 0, no loop (build and reset)

// ---- rotor ------------------------------------------------------------------------------------------------------

/**
 * The rotors that go by a name: rows for createRotor. A row holds any of its options. From `mill` on they are wheels with
 * a body (look 'heavy'); their sizes under 1 are shares of the radius, so a row holds at any size.
 * @type {Readonly<Record<string, Readonly<Record<string, any>>>>}
 */
export const ROTOR_PRESETS = presetTable({
  sail: { look: 'panel', blades: 4, width: 0.3, inner: 0.25, speed: 0.5, windGain: 0.9, hub: 1 },
  prop: { look: 'blade', blades: 2, width: 0.3, inner: 0, speed: 9, windGain: 0, hub: 1 },
  wheel: { look: 'rim', blades: 8, width: 0, inner: 0, speed: 0.8, windGain: 0, hub: 1 },
  mill: { look: 'heavy', r: 48, speed: 0.4, blades: 8, th: 0.09, rim: [{ w: 0.17, boards: 16 }], cogs: { n: 24, out: 0.16, in: 0.05, w: 0.06, tone: 0.6 }, hub: 0.15, hubTone: 0.6 },
  buckets: { look: 'heavy', r: 48, speed: 0.4, blades: 8, th: 0.08, rim: [{ w: 0.07, boards: 16, tone: 0.6 }, { w: 0.13, open: true }, { w: 0.07, boards: 8 }],
    cogs: { n: 24, out: 0, in: 0.24, w: 0.045, skew: 9, tone: 0.8 }, hub: 0.15, hubTone: 0.6 },
  cart: { look: 'heavy', r: 14, blades: 10, th: [0.15, 0.1], rim: [{ w: 1, trim: true, tone: 0.4 }, { w: 0.18, boards: 5, tone: 0.6 }], hub: 0.24 },
  driver: { look: 'heavy', r: 16, blades: 14, th: 0.06, rim: [{ w: 0.08, trim: true, tone: 0.75 }, { w: 0.1, tone: 0.5 }], hub: 0.18, pin: 0.42, arm: 0.2, weight: 0.24, spokeTone: 0.5 },
  helm: { look: 'heavy', r: 16, speed: 0, blades: 8, th: 0.12, rim: [{ w: 0.2, boards: 8, form: 'round', tone: 0.6 }], cogs: { n: 8, out: 0.36, w: 0.13, tone: 0.75 }, hub: 0.24, hubTrim: true },
  bicycle: { look: 'heavy', r: 16, blades: 12, th: 1, spokeTone: 0.7, rim: [{ w: 0.1, trim: true, tone: 0.2, form: 'round' }, { w: 1, tone: 0.9 }], hub: 2 },
  tyre: { look: 'heavy', r: 11, blades: 5, th: [0.24, 0.3], rim: [{ w: 0.3, trim: true, tone: 0.3, form: 'round' }, { w: 1, tone: 0.9 }], disc: 0.1, hub: 0.18, spokeTone: 0.8 },
  disc: { look: 'heavy', r: 6, blades: 4, th: 0.5, disc: 0.1, rim: [{ w: 1, trim: true, tone: 0.7 }, { w: 0.14, tone: 0.5 }], hub: 0.3, spokeTone: 0.4 },
  cog: { look: 'heavy', r: 16, blades: 5, th: 0.16, rim: [{ w: 0.2 }], cogs: { n: 15, out: 0.16, in: 0.1, w: 0.18, tone: 0.5 }, hub: 0.24 },
  crank: { look: 'heavy', r: 12, blades: 0, rim: 0, pin: 0.99, arm: 0.2, hub: 0.24 },
});
/** what a row of the caller's may leave out */
const ROTOR = { look: 'blade', blades: 4, width: 0, inner: 0, speed: 1, windGain: 0, hub: 1 };
const LOOKS = ['panel', 'blade', 'rim', 'heavy'];

const ROTOR_OPTIONS = takes('createRotor', 'seed z front colors plane preset look x y r blades speed windGain inertia phase squash steps width inner hub th pin rim spokeTone spokeTrim '
  + 'cogs disc hubTone hubTrim pinSize arm weight light trim unit', '', { cogs: 'n out in w skew tone trim knob' });

/**
 * Arms round the hub (x, y), `r` px long: `blades` of them (4). `preset` is a name of ROTOR_PRESETS ('sail') or a row of
 * your own. `look` says what an arm carries: 'panel' = a spar with a cloth on its trailing side, from `inner` (0) of the
 * radius out (a mill); 'blade' (the default of a row) = a blade that is widest in the middle (a propeller, a fan);
 * 'rim' = spokes inside a ring 1 px wide (a far or a light wheel); 'heavy' = a wheel with a body, below. `width` (0) is that
 * of the cloth or the blade, as a share of the radius: below 1.5 px the bare arms are left (a turnstile, the hands of a
 * clock); under 'rim' it is the length in px of a paddle at the end of each spoke. `hub` (1): the hub is 2 hub - 1 px wide, 0 = none.
 * `speed` (1) is the turning rate in rad/s, + = clockwise on screen; `windGain` (0) adds the scene's wind to it (rad/s at
 * wind.at = 1; the rotor follows over `inertia` s, and a gust turns it faster).
 * `squash` < 1 turns the disc away from the viewer (0.2 = a propeller seen almost from the side); `steps` > 0 holds
 * the angle in that many steps per turn. In a loop the speed snaps to a whole number of blade spacings per loop and
 * the wind is left out. `spin(dw)` kicks it; `moveTo(x, y)` carries the hub (a rotor on a drifter). turnTo(a) holds it at
 * angle a (radians), every look: a crank that a key loop turns, a wheel that rolls as far as its cart goes; turnTo(null) lets it run.
 * HEAVY wheels: the rows mill (paddles), buckets, cart, driver, helm, bicycle, tyre, disc, cog, crank of ROTOR_PRESETS, or `look: 'heavy'` with a wheel row of
 * your own (live/gear.js has every option: ref.mjs api live/gear). `rim` px wide or rings from the outside in, boarded, round or bevelled;
 * spokes `th` px thick; `cogs` = paddles, buckets, teeth or grips; `disc`, `weight`; `colors` the ramp it is made of, `trim` the second one
 * (tyre, bands, pins). `rim` given to another row makes it heavy too.
 *   life.add(createRotor({ preset: 'mill', x: 300, y: 200, r: 52, colors: WOOD, trim: IRON }));
 * CRANK PIN. `pin` px from the hub on the first arm (the arm's end when it is left out): pin(out) says which px it is on NOW, for a rod
 * (createRod in live/gear.js) or a hand; with `pin` given, life.attach(kit, wheel) rides the pin too.
 * @param {MoverCommon & { preset?: string | Record<string, any>, look?: 'panel'|'blade'|'rim'|'heavy', x?: number, y?: number, r?: number,
 *   blades?: number, speed?: number, windGain?: number, inertia?: number, phase?: number, squash?: number, steps?: number,
 *   width?: number, inner?: number, hub?: number, th?: number | ArrayLike<number>, pin?: number } & Omit<import('./gear.js').WheelRow, 'th'>} [o]
 *   colors: [spar, panel, hub] (the ramp's dark, mid and light) · th: spar width px (1)
 * @returns {LiveKit & { angle: number, omega: number, spin: (dw: number) => void, moveTo: (x: number, y: number) => void,
 *   turnTo: (a: number | null) => void, roll: (A: Float64Array, i: number) => void, pin: (out: any) => any, r: number, sym: number,
 *   steps?: number, prepare?: () => any }}   sym: it looks the same after 1 / sym of a turn
 */
export function createRotor(o = {}) {
  ROTOR_OPTIONS(o);
  const UK = scaleOf(o.unit).k, row = presetRow('createRotor', ROTOR_PRESETS, o.preset ?? 'sail'), look = o.look ?? (o.rim !== undefined ? 'heavy' : row.look ?? ROTOR.look);
  if (!LOOKS.includes(look)) throw new Error(`createRotor: no look "${look}" (have: ${LOOKS.join(', ')})`);
  if (look === 'heavy') return heavyRotor({ ...row, r: (row.r ?? 14) * UK, ...o });
  const rim = look === 'rim', p = { ...ROTOR, ...scaleTable(row, rim ? ['r', 'width'] : ['r'], UK), ...o };   // (a paddle is px, a blade a share)
  const H = new Float32Array([Math.round(p.x ?? 0), Math.round(p.y ?? 0)]), r = Math.max(2, p.r ?? 14 * UK), n = Math.max(1, Math.round(p.blades));
  const seed = instSeed(H[0], H[1], p.seed ?? 0), sq = clamp(p.squash ?? 1, 0.05, 1), steps = Math.max(0, Math.round(p.steps ?? 0));
  const bw = rim ? p.width : p.width * r, r0 = p.inner * r, hub = Math.max(0, Math.round(p.hub)), inertia = Math.max(0.05, p.inertia ?? 1.5);
  const ramp = p.colors ?? GREYS, cSpar = tone(ramp, 0.15), cPanel = tone(ramp, 0.6), cHub = tone(ramp, 1);
  const pass = (p.front ?? 0) >= 0.5 ? 1 : 0, ST = makeStyle({ z: p.z ?? Z.PROP - 0.02, ...PLAIN, shade: 'flat' });
  const quads = !rim && bw >= 1.5, seg = rim ? clamp(Math.round(r * 0.9), 8, 24) : 0, pad = rim && bw > 0 ? n : 0;
  const nl = n + seg + pad, lb = new Float32Array(nl * S), Q = new Int16Array(quads ? n * 8 : 0);
  const stat = new Float32Array(2), bounds = new Float32Array(4), ph0 = p.phase ?? hash2(seed & 0xffff, 5, 3) * TAU;
  for (let i = 0; i < nl; i++) { lb[i * S + 4] = i < n ? p.th ?? 1 : 1; lb[i * S + 5] = i < n || i >= n + seg ? cSpar : cPanel; }
  // angle, rate, loop length, loop rate: doubles in closure variables are boxed on every write (16 B a tick each)
  const RS = new Float64Array([ph0, p.speed, 0, p.speed]), TH = 0, OM = 1, LT = 2, LW = 3;
  let held = false;
  const PN = new Int32Array(2), crank = p.pin ? Math.min(r, p.pin) : r;
  const fit = () => {
    const m = r + Math.abs(bw) + 2;
    bounds[0] = H[0] - m; bounds[1] = H[1] - m; bounds[2] = bounds[3] = m * 2;
    for (let j = 0; j < seg; j++) {                              // the rim does not turn: it is drawn where it stands
      const a0 = (j / seg) * TAU, a1 = ((j + 1) / seg) * TAU, k = (n + j) * S;
      lb[k] = pc(H[0] + Math.cos(a0) * r * sq); lb[k + 1] = pc(H[1] + Math.sin(a0) * r);
      lb[k + 2] = pc(H[0] + Math.cos(a1) * r * sq); lb[k + 3] = pc(H[1] + Math.sin(a1) * r);
    }
  };
  const pose = () => {
    const th = RS[TH], a0 = steps > 0 ? (Math.round((th * steps) / TAU) * TAU) / steps : th, x = H[0], y = H[1];
    PN[0] = Math.floor(x + Math.cos(a0) * sq * crank); PN[1] = Math.floor(y + Math.sin(a0) * crank);
    for (let i = 0; i < n; i++) {
      const a = a0 + (i * TAU) / n, c = Math.cos(a), s = Math.sin(a), dx = c * sq, nx = -s * sq, k = i * S;
      lb[k] = pc(x); lb[k + 1] = pc(y); lb[k + 2] = pc(x + dx * r); lb[k + 3] = pc(y + s * r);
      if (quads) {
        const q = i * 8;
        if (look === 'panel') {
          Q[q] = Math.round(x + dx * r0); Q[q + 1] = Math.round(y + s * r0); Q[q + 2] = Math.round(x + dx * r); Q[q + 3] = Math.round(y + s * r);
          Q[q + 4] = Math.round(x + dx * r + nx * bw); Q[q + 5] = Math.round(y + s * r + c * bw);
          Q[q + 6] = Math.round(x + dx * r0 + nx * bw); Q[q + 7] = Math.round(y + s * r0 + c * bw);
        } else {
          const m = r * 0.55, h = bw * 0.5;
          Q[q] = Math.round(x); Q[q + 1] = Math.round(y); Q[q + 2] = Math.round(x + dx * m + nx * h); Q[q + 3] = Math.round(y + s * m + c * h);
          Q[q + 4] = Math.round(x + dx * r); Q[q + 5] = Math.round(y + s * r); Q[q + 6] = Math.round(x + dx * m - nx * h); Q[q + 7] = Math.round(y + s * m - c * h);
        }
      }
      if (pad) {
        const e = (n + seg + i) * S, h = bw * 0.5;
        lb[e] = pc(x + dx * r - nx * h); lb[e + 1] = pc(y + s * r - c * h); lb[e + 2] = pc(x + dx * r + nx * h); lb[e + 3] = pc(y + s * r + c * h);
      }
    }
  };
  fit(); pose();
  const kit = {
    kind: 'rotor', bounds, count: n, reactive: false, stat, r,
    /** it looks the same after 1 / sym of a turn */ sym: p.pin ? 1 : n,
    /** the angle of the first blade, radians (0 = pointing +x, growing clockwise on screen) */
    get angle() { return RS[TH]; },
    /** the turning rate now, rad/s */
    get omega() { return RS[OM]; },
    /** Kick the turning rate by dw rad/s (it settles back over `inertia`). @param {number} dw */
    spin(dw) { RS[OM] += dw; stat[1]++; },
    /** @param {number} x @param {number} y */
    moveTo(x, y) { H[0] = Math.round(x); H[1] = Math.round(y); fit(); pose(); },
    /** Hold it at angle `a`, radians, until the next call; null = let it run. @param {number | null} a */
    turnTo(a) { held = a !== null; if (a !== null) { RS[TH] = a; pose(); } },
    /** turnTo(A[i]): the angle read out of a typed array (what a carrier calls every tick: no float crosses the call) @param {Float64Array} A @param {number} i */
    roll(A, i) { held = true; RS[TH] = A[i]; pose(); },
    /** the px the crank pin is on now → out[0], out[1] @param {Float32Array | number[]} out */
    pin(out) { out[0] = PN[0]; out[1] = PN[1]; return out; },
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      const T = ctx.v[CLOOP], was = RS[TH];
      if (held) RS[OM] = 0;
      else if (T > 0) {
        if (T !== RS[LT]) { RS[LT] = T; const k = Math.round((p.speed * T * n) / TAU); RS[LW] = ((p.speed !== 0 && k === 0 ? (p.speed < 0 ? -1 : 1) : k) * TAU) / (n * T); }
        RS[OM] = RS[LW]; RS[TH] = ph0 + RS[OM] * ctx.v[CT];
      } else {
        const want = p.speed + (p.windGain !== 0 ? p.windGain * ctx.wind.at(H[0], H[1]) : 0);
        RS[OM] += (want - RS[OM]) * Math.min(1, dt / inertia);
        RS[TH] += RS[OM] * dt;
        if (RS[TH] > TAU * 64 || RS[TH] < -TAU * 64) RS[TH] -= Math.round(RS[TH] / TAU) * TAU;
      }
      stat[0] = Math.abs(RS[TH] - was) * r;
      pose();
    },
    /** @param {any} b @param {LiveCtx} _ctx @param {0|1} ps */
    draw(b, _ctx, ps) {
      if (ps !== pass) return;
      b.style(ST);
      for (let i = 0, q = 0; i < (quads ? n : 0); i++, q += 8) b.quad(Q[q], Q[q + 1], Q[q + 2], Q[q + 3], Q[q + 4], Q[q + 5], Q[q + 6], Q[q + 7], cPanel);
      b.lines(lb, nl);
      if (hub > 0) b.rect(H[0] - hub + 1, H[1] - hub + 1, hub * 2 - 1, hub * 2 - 1, cHub);
    },
    reset() { held = false; RS[TH] = ph0; RS[OM] = p.speed; RS[LT] = 0; stat[0] = 0; pose(); },
  };
  if (p.pin) /** @type {any} */ (kit).tip = kit.pin;          // what life.attach reads: a kit on it rides the pin
  return /** @type {any} */ (onPlane(kit, p.plane, H));
}

/** createRotor with a body: the pictures of live/gear.js, one per step of the turn. @param {any} p @returns {any} */
function heavyRotor(p) {
  const H = new Float32Array([Math.round(p.x ?? 0), Math.round(p.y ?? 0)]), seed = instSeed(H[0], H[1], p.seed ?? 0);
  const B = bakeWheel({ ...takenBy('bakeWheel', p), seed: p.seed ?? seed & 0xffff }), steps = B.steps, m = B.reach;
  // (wheels with a pin start alike: a rod joins them)
  const speed = p.speed ?? 1, wg = p.windGain ?? 0, inertia = Math.max(0.05, p.inertia ?? 1.5), ph0 = p.phase ?? (p.pin ? 0 : hash2(seed & 0xffff, 5, 3) * TAU);
  const pass = (p.front ?? 0) >= 0.5 ? 1 : 0, ST = makeStyle({ z: p.z ?? Z.PROP - 0.02, ...PLAIN, shade: 'flat' });
  const RS = new Float64Array([ph0, speed, 0, speed]), TH = 0, OM = 1, LT = 2, LW = 3, PN = new Int32Array(2), stat = new Float32Array(2), bounds = new Float32Array(4);
  let step = 0, held = false;
  const fit = () => { bounds[0] = H[0] - m[0] - 1; bounds[1] = H[1] - m[1] - 1; bounds[2] = m[0] * 2 + 3; bounds[3] = m[1] * 2 + 3; };
  const pose = () => { step = Math.round((RS[TH] / TAU) * steps) | 0; };
  fit(); pose();
  const kit = {
    kind: 'rotor', bounds, count: B.steps, reactive: false, stat, r: B.r, sym: B.sym,
    /** pictures in a full turn */ steps,
    get angle() { return RS[TH]; },
    get omega() { return RS[OM]; },
    /** @param {number} dw */
    spin(dw) { RS[OM] += dw; stat[1]++; },
    /** @param {number} x @param {number} y */
    moveTo(x, y) { H[0] = Math.round(x); H[1] = Math.round(y); fit(); },
    /** @param {number | null} a */
    turnTo(a) { held = a !== null; if (a !== null) { RS[TH] = a; pose(); } },
    /** @param {Float64Array} A @param {number} i */
    roll(A, i) { held = true; RS[TH] = A[i]; pose(); },
    /** @param {Float32Array | number[]} out */
    pin(out) { B.pinAt(step, PN); out[0] = H[0] + PN[0]; out[1] = H[1] + PN[1]; return out; },
    /** make every picture now (else each when it is first shown) */
    prepare() { B.prepare(); return kit; },
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      const T = ctx.v[CLOOP], was = RS[TH];
      if (held) RS[OM] = 0;
      else if (T > 0) {                                        // a loop: a whole number of the turns after which it looks the same
        if (T !== RS[LT]) { RS[LT] = T; const k = Math.round((speed * T * B.sym) / TAU); RS[LW] = ((speed !== 0 && k === 0 ? (speed < 0 ? -1 : 1) : k) * TAU) / (B.sym * T); }
        RS[OM] = RS[LW]; RS[TH] = ph0 + RS[OM] * ctx.v[CT];
      } else {
        const want = speed + (wg !== 0 ? wg * ctx.wind.at(H[0], H[1]) : 0);
        RS[OM] += (want - RS[OM]) * Math.min(1, dt / inertia);
        RS[TH] += RS[OM] * dt;
        if (RS[TH] > TAU * 64 || RS[TH] < -TAU * 64) RS[TH] -= Math.round(RS[TH] / TAU) * TAU;
      }
      stat[0] = Math.abs(RS[TH] - was) * B.r;
      pose();
    },
    /** @param {any} b @param {LiveCtx} _ctx @param {0|1} ps */
    draw(b, _ctx, ps) {
      if (ps !== pass) return;
      const P = B.at(step), X = H[0] | 0, Y = H[1] | 0;
      b.style(ST);
      for (let i = 0; i < P.n; i++) b.facet(X + P.x[i], Y + P.y[i], P.w[i], P.h[i], P.c[i], P.q[i]);
    },
    reset() { held = false; RS[TH] = ph0; RS[OM] = speed; RS[LT] = 0; stat[0] = 0; pose(); },
  };
  if (p.pin) /** @type {any} */ (kit).tip = kit.pin;
  return onPlane(/** @type {any} */ (kit), p.plane, H);
}

// ---- bodies that carry ------------------------------------------------------------------------------------------

/**
 * The bodies a drifter, a bobber and a floater know by name: rows of [x, y, w, h (shares of the body's box), tone 0..1 of
 * `colors`], drawn in order. `shape` takes a name or such rows of your own: [[0, .6, 1, .4, .2], [.3, 0, .4, .6, .7]].
 * @type {Readonly<Record<string, ReadonlyArray<ReadonlyArray<number>>>>}
 */
export const BODY_SHAPES = presetTable({
  none: [],
  crate: [[0, 0, 1, 1, 0.5], [0, 0, 1, 0.15, 0.7], [0, 0.85, 1, 0.15, 0.25]],
  hull: [[0, 0, 1, 0.2, 0.7], [0.04, 0.2, 0.92, 0.3, 0.45], [0.1, 0.5, 0.8, 0.28, 0.3], [0.2, 0.78, 0.6, 0.22, 0.15]],
  pod: [[0.22, 0, 0.56, 0.1, 0.85], [0.08, 0.1, 0.84, 0.14, 0.75], [0, 0.24, 1, 0.2, 0.6], [0.08, 0.44, 0.84, 0.14, 0.45], [0.22, 0.58, 0.56, 0.1, 0.3],
    [0.44, 0.68, 0.12, 0.12, 0.15], [0.34, 0.8, 0.32, 0.2, 0.35]],
  buoy: [[0.4, 0, 0.2, 0.3, 0.85], [0.2, 0.3, 0.6, 0.4, 0.55], [0, 0.7, 1, 0.3, 0.3]],
});

/**
 * What a drifter, a bobber and a floater share: the drawn body (rows of a `shape`, `draw`, or nothing under
 * painted `art`) and the kits it carries. For a mover of your own: B = bodyOf(opts); B.owner = kit; B.paint(); each
 * tick B.step(dt, ctx, X, Y, face) with whole px; B.draw(b, ctx, pass, X, Y, face, kit); kit.carry = B.carry ...
 * @param {any} p options @returns {any}
 */
export function bodyOf(p) {
  const w = Math.max(1, Math.round(p.w ?? 24 * scaleOf(p.unit).k)), h = Math.max(1, Math.round(p.h ?? 12 * scaleOf(p.unit).k)), ramp = p.colors ?? GREYS, left = -(w >> 1), top = -(h >> 1);
  const shape = p.shape ?? p.preset ?? (p.art ? 'none' : 'crate');
  if (typeof shape === 'string' && !p.draw && !Object.hasOwn(BODY_SHAPES, shape)) throw new Error(`no body shape "${shape}" (have: ${Object.keys(BODY_SHAPES).join(', ')}), or give rows of your own, or draw(b, x, y, kit, ctx)`);
  const rows = p.draw ? [] : typeof shape === 'string' ? BODY_SHAPES[shape] : shape, nb = rows.length;
  const rx = new Int16Array(nb), ry = new Int16Array(nb), rw = new Int16Array(nb), rh = new Int16Array(nb), rc = new Int32Array(nb);
  for (let i = 0; i < nb; i++) {
    const r = rows[i];
    rx[i] = left + Math.round(r[0] * w); ry[i] = top + Math.round(r[1] * h); rw[i] = Math.max(1, Math.round(r[2] * w)); rh[i] = Math.max(1, Math.round(r[3] * h));
    rc[i] = tone(ramp, r[4]);
  }
  const zS = p.z ?? Z.PROP - 0.02, ST = makeStyle({ z: zS, ...PLAIN, outline: outlineOf(p.outline, ramp), shade: p.shade ?? 'flat' });
  /** styles for a `draw` that shades per primitive: body = the one set before draw; flat / round / bevel at the same depth */
  const styles = { body: ST, flat: makeStyle({ z: zS, ...PLAIN, shade: 'flat' }), round: makeStyle({ z: zS, ...PLAIN, shade: 'round' }), bevel: makeStyle({ z: zS, ...PLAIN, shade: 'bevel' }) };
  const pass = (p.front ?? 0) >= 0.5 ? 1 : 0, ob = createOffsetBatch();
  /** @type {any[]} */ const kids = [];
  /** @type {number[]} */ const kd = [];
  /** @type {any[]} */ const ties = [];
  /** @type {number[]} */ const td = [];
  /** @type {LiveCtx | null} */ let actx = null;
  /** @type {any} */ let of = null;
  /** a carried kit lives on its carrier's plane (or on none): it is drawn through the carrier, so its light must agree */
  const share = () => {
    const pl = B.owner ? B.owner.plane || null : null;
    for (let i = 0; i < kids.length; i++) if ((kids[i].plane || null) !== pl) kids[i].plane = pl;
  };
  const B = {
    w, h, pass, kids, share, styles,
    /** the body's tilt this tick in 1/4096 px of y per px of x (set by the owner before step(); an int, so it crosses
     *  the call to a carried kit's tiltQ unboxed) and the tilt the carried kits were last told */
    tilt: new Int32Array(2),
    /** px the ends of the body move at most, when what it carries is to stay on its px of the leaning body (live/vehicle.js sets
     *  it); 0: only what takes tiltQ leans */
    glue: 0,
    /** px the body is lower `dx` px to the right of its middle: what its painted art is sheared by there */
    lift(/** @type {number} */ dx) { const m = B.glue; if (m === 0) return 0; const y = Math.round((dx * B.tilt[1]) / 4096); return y < -m ? -m : y > m ? m : y; },
    /** whole-px place and facing of the body at its last step (the owner sets it once before paint() / the first carry) */
    at: new Int32Array([0, 0, 1]),
    /** `art`: painted pieces made and carried at the body's centre (+ their own dx, dy) @type {any[]} */
    arts: [],
    /** make and carry the `art` option (after `owner` and `at` are set): each piece is composed where the body is */
    paint() {
      const list = !p.art ? [] : Array.isArray(p.art) ? p.art : [p.art];
      for (let i = 0; i < list.length; i++) {
        const a = list[i], dx = Math.round(a.dx ?? 0), dy = Math.round(a.dy ?? 0);
        const k = typeof a.moveTo === 'function' ? a : createPainted({ ...a, x: B.at[0] + dx, y: B.at[1] + dy, plane: (B.owner && B.owner.plane) || undefined, follow: undefined });
        B.arts.push(B.carry(k, dx, dy));
      }
    },
    /** Keep end `end` (0 | 1) of a thread (anything with end(i, x, y): threads/strung.js) at (dx, dy) from the body's centre. */
    tie(/** @type {any} */ span, end = 1, dx = 0, dy = 0) {
      if (!span || typeof span.end !== 'function') throw new Error('tie: needs a kit with end(i, x, y) (createThreads, strung)');
      ties.push(span); td.push(end ? 1 : 0, Math.round(dx), Math.round(dy));
      return span;
    },
    /** the carrying kit (set by the factory): its `plane` is what the carried kits get @type {any} */
    owner: null,
    /** Carry a kit at (dx, dy) from the body's centre: a kit with moveTo() is moved there every tick (build it
     *  anywhere), any other is drawn moved by the body's place (build it round 0, 0). Returns the carried kit. */
    carry(/** @type {any} */ kit, dx = 0, dy = 0) {
      kids.push(kit); kd.push(Math.round(dx), Math.round(dy));
      share();
      if (kit.carried) kit.carried(B.owner);
      if (kit.setFace) kit.setFace(B.at[2]);
      if (kit.tiltQ) kit.tiltQ(B.tilt[1]);
      if (kit.moveTo) kit.moveTo(B.at[0] + Math.round(dx) * B.at[2], B.at[1] + Math.round(dy) + B.lift(Math.round(dx) * B.at[2]));   // where the body is now
      if (kit.compose) kit.compose();                         // painted art: in the layer's arrays before the first upload
      if (actx && kit.attach) kit.attach(actx);
      return kit;
    },
    attach(/** @type {LiveCtx} */ ctx) { actx = ctx; share(); for (let i = 0; i < kids.length; i++) if (kids[i].attach) kids[i].attach(ctx); },
    detach() { actx = null; for (let i = 0; i < kids.length; i++) if (kids[i].detach) kids[i].detach(); },
    /** px the carried kits moved in the last step() (a typed slot: a double returned from a closure is boxed) */
    moved: new Float64Array(1),
    /** move and step the carried kits; B.moved[0] = the px they moved */
    step(/** @type {number} */ dt, /** @type {LiveCtx} */ ctx, /** @type {number} */ X, /** @type {number} */ Y, /** @type {number} */ face) {
      const turned = face !== B.at[2], tq = B.tilt[0], tilted = tq !== B.tilt[1];
      let moved = 0;
      B.at[0] = X; B.at[1] = Y; B.at[2] = face; B.tilt[1] = tq;
      share();
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i];
        if (turned && k.setFace) k.setFace(face);
        if (tilted && k.tiltQ) k.tiltQ(tq);
        if (k.moveTo) k.moveTo(X + kd[i * 2] * face, Y + kd[i * 2 + 1] + B.lift(kd[i * 2] * face));
        k.update(dt, ctx);
        moved += k.stat[0];
      }
      for (let i = 0, q = 0; i < ties.length; i++, q += 3) ties[i].end(td[q], X + td[q + 1] * face, Y + td[q + 2] + B.lift(td[q + 1] * face));
      B.moved[0] = moved;
    },
    /** the carrier is culled: carried kits whose state is a function of scene time (`always`, or a spill) still step */
    tick(/** @type {number} */ dt, /** @type {LiveCtx} */ ctx, /** @type {number} */ X, /** @type {number} */ Y, /** @type {number} */ face) {
      const turned = face !== B.at[2], tq = B.tilt[0], tilted = tq !== B.tilt[1];
      B.at[0] = X; B.at[1] = Y; B.at[2] = face; B.tilt[1] = tq;
      share();
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i];
        if (turned && k.setFace) k.setFace(face);
        if (tilted && k.tiltQ) k.tiltQ(tq);
        if (!k.always && !k.areas) continue;
        if (k.moveTo) k.moveTo(X + kd[i * 2] * face, Y + kd[i * 2 + 1] + B.lift(kd[i * 2] * face));
        if (k.tick) k.tick(dt, ctx); else k.update(dt, ctx);
      }
      for (let i = 0, q = 0; i < ties.length; i++, q += 3) ties[i].end(td[q], X + td[q + 1] * face, Y + td[q + 2] + B.lift(td[q + 1] * face));
    },
    draw(/** @type {any} */ b, /** @type {LiveCtx} */ ctx, /** @type {number} */ ps, /** @type {number} */ X, /** @type {number} */ Y, /** @type {number} */ face, /** @type {any} */ kit) {
      if (ps === pass) {
        b.style(ST);
        if (p.draw) p.draw(b, X, Y, kit, ctx);
        else if (nb) for (let i = 0; i < nb; i++) { const x = face < 0 ? 2 * left + w - rx[i] - rw[i] : rx[i]; b.rect(X + x, Y + ry[i] + B.lift(x + (rw[i] >> 1)), rw[i], rh[i], rc[i]); }
      }
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i];
        if (!k.draw) continue;
        if (k.moveTo) k.draw(b, ctx, ps); else k.draw(ob.bind(b, X + kd[i * 2] * face, Y + kd[i * 2 + 1] + B.lift(kd[i * 2] * face)), ctx, ps);
      }
    },
    /** what the carried kits draw with r.fx (smoke, air): an owner that has it hands it on */
    drawFx(/** @type {any} */ fx, /** @type {LiveCtx} */ ctx, /** @type {number} */ X, /** @type {number} */ Y, /** @type {number} */ face) {
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i];
        if (!k.drawFx) continue;
        if (k.moveTo || k.fxSpace === 'world') k.drawFx(fx, ctx); else k.drawFx((of ?? (of = createOffsetFx())).bind(fx, X + kd[i * 2] * face, Y + kd[i * 2 + 1] + B.lift(kd[i * 2] * face)), ctx);
      }
    },
    lights(/** @type {any} */ r, /** @type {LiveCtx} */ ctx) {
      let n = 0;
      share();
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i];
        if (!k.lights || !k.moveTo) continue;
        const got = k.lights(r, ctx);
        n += typeof got === 'number' ? got : k.lit !== false ? 1 : 0;
      }
      return n;
    },
    sync(/** @type {any} */ r, /** @type {LiveCtx} */ ctx) { for (let i = 0; i < kids.length; i++) if (kids[i].sync) kids[i].sync(r, ctx); },
    lit() { for (let i = 0; i < kids.length; i++) if (kids[i].lights && kids[i].moveTo && kids[i].lit !== false) return true; return false; },
    reset() {
      B.tilt[0] = B.tilt[1] = 0; B.at[2] = 1;
      for (let i = 0; i < kids.length; i++) {
        const k = kids[i];
        if (k.reset) k.reset(); if (k.setFace) k.setFace(1); if (k.tiltQ) k.tiltQ(0);
        // back ON the body (the owner sets `at` before it calls this): a kit's own reset puts it where it was BUILT,
        // which for a carried kit is often 0, 0 — a deck's solid, a painted hull or a lamp would sit there until the next step
        if (k.moveTo) k.moveTo(B.at[0] + kd[i * 2], B.at[1] + kd[i * 2 + 1]);
      }
    },
  };
  return B;
}

const DRIFTER_OPTIONS = takes('createDrifter', 'seed z front colors plane path x y dx dy speed mode:wrap|ping phase flip w h pad shape preset shade outline art bob draw unit', '', { bob: 'amp period' });

/**
 * A body w x h px (centre at its place) that travels `path` at `speed` px/s: `mode: 'wrap'` runs it start to end
 * and starts again (put both ends where nothing shows them), 'ping' goes there and back, easing at the turns and
 * facing the way it goes (`flip: false` keeps its face). `bob` adds a slow rise and fall. Its place is closed-form
 * in scene time, and the manager keeps it stepping when it is culled (`always`), so its bounds travel with it.
 * The body is `shape` ('crate', 'hull', 'pod', 'buoy' of BODY_SHAPES or rows of your own, in your `colors`) or `draw(b, x, y, kit, ctx)` (the
 * style is set; x, y whole px of the centre; kit.face is -1 when it is turned). `carry(kit, dx, dy)` rides a kit on
 * it: a rotor, a lamp, a swung or joined thread is moved along (moveTo), anything else is drawn moved (build it round
 * 0, 0). `pos` = [x, y, vx, vy]. In a loop the lap snaps to a whole number per loop; slower than one lap per loop
 * it shuttles +- speed x T / 2 pi about `phase` of the path instead.
 * `art`: painted pieces ({ layer, name, art, dx, dy, ... } as createPainted, or a list) carried at the centre (see
 * the header); `kit.styles` { body, flat, round, bevel } for a `draw` that shades per primitive; `tie(span, end, dx, dy)`.
 * @param {MoverCommon & { path?: ArrayLike<number> | ArrayLike<ArrayLike<number>>, x?: number, y?: number,
 *   dx?: number, dy?: number, speed?: number, mode?: 'wrap'|'ping', phase?: number, flip?: boolean, w?: number,
 *   h?: number, pad?: number, shape?: BodyShape, preset?: BodyShape, shade?: string, outline?: number | null, art?: any,
 *   bob?: { amp?: number, period?: number }, draw?: (b: any, x: number, y: number, kit: any, ctx: LiveCtx) => void }} [o]
 *   path: [[x, y], ...] or flat [x, y, ...]; or x, y + dx, dy (one leg) · phase 0..1 of the lap · pad: px the bounds
 *   reach past the body (8; make it cover what is carried) · preset: another word for `shape`
 * @returns {LiveKit & { pos: Float32Array, face: number, length: number, carry: <K>(kit: K, dx?: number, dy?: number) => K,
 *   lights: (r: any, ctx: LiveCtx) => number, lit: boolean }}
 */
export function createDrifter(o = {}) {
  DRIFTER_OPTIONS(o);
  const p = { ...o }, B = bodyOf(p), UK = scaleOf(o.unit).k;
  const raw = /** @type {any} */ (p.path ?? [p.x ?? 0, p.y ?? 0, (p.x ?? 0) + (p.dx ?? 120 * UK), (p.y ?? 0) + (p.dy ?? 0)]);
  const flat = typeof raw[0] === 'number', np = flat ? raw.length >> 1 : raw.length;
  if (np < 2) throw new Error('createDrifter: a path needs two points or more');
  const P = new Float32Array(np * 2), cum = new Float32Array(np);
  for (let i = 0; i < np; i++) {
    P[i * 2] = flat ? raw[i * 2] : raw[i][0]; P[i * 2 + 1] = flat ? raw[i * 2 + 1] : raw[i][1];
    if (i) cum[i] = cum[i - 1] + Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]);
  }
  const len = cum[np - 1] || 1, speed = p.speed ?? 8 * UK, ping = (p.mode ?? 'ping') === 'ping', ph0 = p.phase ?? 0, flip = p.flip !== false;
  const seed = instSeed(P[0], P[1], p.seed ?? 0), pad = p.pad ?? 8 * UK, lap = speed !== 0 ? ((ping ? 2 : 1) * len) / Math.abs(speed) : 0;
  const bobA = p.bob ? p.bob.amp ?? 1.5 : 0, bobW = TAU / (p.bob && p.bob.period ? p.bob.period : periodOf(B.w * 2, seed) * 1.6), bobP = hash2(seed & 0xffff, 9, 2) * TAU;
  const pos = new Float32Array(4), stat = new Float32Array(2), bounds = new Float32Array(4);
  // loop length, lap time, shuttle reach and centre, px moved by the last place(): typed (a double in a closure
  // variable, or returned from a closure, is boxed on every write)
  const DS = new Float64Array([-1, lap, 0, 0, 0, 0]), LT = 0, LAP = 1, SHUT = 2, S0 = 3, MV = 4, SW = 5;
  let face = 1, first = true;
  /** the body's place at scene time t (loop length T); DS[MV] = the px it moved */
  const place = (/** @type {Float64Array} */ v, /** @type {number} */ dt) => {
    const t = v[CT], T = v[CLOOP];
    if (T !== DS[LT]) {                                          // once per loop length: laps per loop, or the shuttle
      DS[LT] = T; DS[LAP] = lap; DS[SHUT] = 0;
      if (T > 0 && lap > 0) {
        const k = Math.round(T / lap);
        if (k >= 1) DS[LAP] = T / k;
        else { DS[SHUT] = Math.min((Math.abs(speed) * T) / TAU, len * 0.5); DS[S0] = clamp(ph0 * len, DS[SHUT], len - DS[SHUT]); }
      }
    }
    const shut = DS[SHUT], lapT = DS[LAP];
    let s = ph0 * len, dir = speed < 0 ? -1 : 1;
    if (shut > 0) { const a = (TAU * t) / T; s = DS[S0] + shut * Math.sin(a) * dir; if (Math.cos(a) < 0) dir = -dir; }
    else if (lapT > 0) {
      const u = t / lapT + ph0, f = u - Math.floor(u);
      if (ping) { s = len * (0.5 - 0.5 * Math.cos(TAU * f)); if (speed < 0) s = len - s; if (f >= 0.5) dir = -dir; }
      else s = (speed < 0 ? 1 - f : f) * len;
    }
    let i = 1;
    while (i < np - 1 && cum[i] < s) i++;
    const sl = cum[i] - cum[i - 1], u = sl > 0 ? (s - cum[i - 1]) / sl : 0, sx = P[i * 2] - P[i * 2 - 2];
    if (bobA !== 0) swingInto(v, bobW, bobP, DS, SW); else DS[SW] = 0;
    const x = P[i * 2 - 2] + sx * u, y = P[i * 2 - 1] + (P[i * 2 + 1] - P[i * 2 - 1]) * u + bobA * DS[SW];
    const mx = first ? 0 : Math.abs(x - pos[0]) + Math.abs(y - pos[1]);
    if (dt > 0 && !first) { pos[2] = (x - pos[0]) / dt; pos[3] = (y - pos[1]) / dt; } else pos[2] = pos[3] = 0;
    pos[0] = x; pos[1] = y; first = false;
    if (flip && sx !== 0) face = (sx < 0) === (dir < 0) ? 1 : -1;
    bounds[0] = x - B.w * 0.5 - pad; bounds[1] = y - B.h * 0.5 - pad; bounds[2] = B.w + pad * 2; bounds[3] = B.h + pad * 2;
    DS[MV] = mx;
  };
  place(V0, 0); DS[LT] = -1;
  const kit = {
    kind: 'drifter', bounds, count: 1, reactive: false, stat, pos, length: len,
    /** its place is a function of scene time: the manager steps it (tick) when it is culled too */
    always: true,
    /** 1, or -1 while it travels toward -x */
    get face() { return face; },
    /** true while a carried light is lit */
    get lit() { return B.lit(); },
    carry: B.carry, tie: B.tie, attach: B.attach, detach: B.detach, lights: B.lights, sync: B.sync, styles: B.styles, arts: B.arts,
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      place(ctx.v, dt);
      B.step(dt, ctx, Math.round(pos[0]) | 0, Math.round(pos[1]) | 0, face);   // | 0: an int, not a boxed double, crosses the call
      stat[0] = DS[MV] + B.moved[0];
    },
    /** culled: the place alone @param {number} dt @param {LiveCtx} ctx */
    tick(dt, ctx) { place(ctx.v, dt); stat[0] = DS[MV]; B.tick(dt, ctx, Math.round(pos[0]) | 0, Math.round(pos[1]) | 0, face); },
    /** @param {any} b @param {LiveCtx} ctx @param {0|1} ps */
    draw(b, ctx, ps) { B.draw(b, ctx, ps, Math.round(pos[0]) | 0, Math.round(pos[1]) | 0, face, kit); },
    reset() { first = true; face = 1; DS[LT] = -1; place(V0, 0); DS[LT] = -1; stat[0] = 0; B.at[0] = Math.round(pos[0]); B.at[1] = Math.round(pos[1]); B.reset(); },
  };
  B.owner = kit;
  onPlane(/** @type {any} */ (kit), p.plane, pos);
  B.at[0] = Math.round(pos[0]); B.at[1] = Math.round(pos[1]);
  B.paint();
  return /** @type {any} */ (kit);
}

const NL = 7;   // points of a drawn mooring line

const BOBBER_OPTIONS = takes('createBobber', 'seed z front colors plane x y w h pad shape preset shade art outline bob sway lean windGain stiff damp pull press moor draw unit', '',
  { bob: 'amp period', sway: 'amp period' });

/**
 * A body w x h px at rest at (x, y) (its centre) that rides there: it rises and falls `bob.amp` px, sways `sway.amp`
 * px and leans `lean` px per unit of wind, on a spring (`stiff`, `damp`). `moor`: lines from fixed anchors
 * `{ x, y }` to points `{ dx, dy }` of the body, each with `slack` (0.08 = 8 % longer than the distance at rest). A
 * line hangs in a curve while it has slack; when the body rides away far enough it is TAUT (tension[i] = 1), is
 * drawn straight and pulls the body back toward its anchor (`pull`): the hull snubs at its lines. A body or an
 * impact on it (createLife actors) pushes it down and along (`press` px/s^2 while loaded); `push(vx, vy)` kicks it.
 * Body and carried kits as createDrifter (`shape` / `draw`, `carry`). In a loop it is closed-form: the idle motion
 * only, lines drawn from where it is. `pos` = [x, y, vx, vy]; `moveTo(x, y)` moves the rest point.
 * `art`, `styles`, `tie` as createDrifter. With a createDeck carried on it (live/rides.js) it is a RIDE: the deck's
 * collision moves with the body, whoever stands on it is carried, and their weight dips it (`load`).
 * @param {MoverCommon & { x?: number, y?: number, w?: number, h?: number, pad?: number, shape?: BodyShape, preset?: BodyShape, shade?: string,
 *   art?: any, outline?: number | null, bob?: { amp?: number, period?: number }, sway?: { amp?: number, period?: number },
 *   lean?: number, windGain?: number, stiff?: number, damp?: number, pull?: number, press?: number,
 *   moor?: Array<{ x: number, y: number, dx?: number, dy?: number, slack?: number, color?: number, th?: number }>,
 *   draw?: (b: any, x: number, y: number, kit: any, ctx: LiveCtx) => void }} [o]
 * @returns {LiveKit & { pos: Float32Array, tension: Float32Array, face: number, carry: <K>(kit: K, dx?: number, dy?: number) => K,
 *   lights: (r: any, ctx: LiveCtx) => number, lit: boolean, push: (vx: number, vy?: number) => void,
 *   moveTo: (x: number, y: number) => void, bump: (x: number, y: number, vx: number, vy: number) => boolean }}
 */
export function createBobber(o = {}) {
  BOBBER_OPTIONS(o);
  const p = { ...o }, B = bodyOf(p);
  const R = new Float32Array([p.x ?? 0, p.y ?? 0]), seed = instSeed(R[0], R[1], p.seed ?? 0), ramp = p.colors ?? GREYS;
  const bobA = p.bob ? p.bob.amp ?? 1.5 : 1.5, bobW = TAU / (p.bob && p.bob.period ? p.bob.period : periodOf(B.w * 2, seed) * 1.4), bobP = hash2(seed & 0xffff, 9, 2) * TAU;
  const swA = p.sway ? p.sway.amp ?? 2 : 2, swW = TAU / (p.sway && p.sway.period ? p.sway.period : periodOf(B.w * 2, seed + 1) * 2.1), swP = hash2(seed & 0xffff, 9, 3) * TAU;
  const lean = p.lean ?? 3, wg = p.windGain ?? 1, k = p.stiff ?? 6, c = p.damp ?? 1.6, kt = p.pull ?? 60, press = p.press ?? 18, pad = p.pad ?? 8;
  const ms = p.moor ?? [], nm = ms.length;
  const ax = new Float32Array(nm), ay = new Float32Array(nm), mdx = new Float32Array(nm), mdy = new Float32Array(nm), mL = new Float32Array(nm), mD = new Float32Array(nm);
  const tension = new Float32Array(nm), xs = new Float32Array(Math.max(1, nm) * NL), ys = new Float32Array(Math.max(1, nm) * NL), mc = new Int32Array(nm), mt = new Float32Array(nm);
  for (let i = 0; i < nm; i++) {
    const m = ms[i];
    ax[i] = m.x; ay[i] = m.y; mdx[i] = m.dx ?? 0; mdy[i] = m.dy ?? 0; mc[i] = m.color ?? tone(ramp, 0.2); mt[i] = m.th ?? 1;
    mD[i] = Math.hypot(R[0] + mdx[i] - m.x, R[1] + mdy[i] - m.y) || 1; mL[i] = mD[i] * (1 + (m.slack ?? 0.08));
  }
  const ST = makeStyle({ z: p.z ?? Z.PROP - 0.02, ...PLAIN, shade: 'flat' });
  const pos = new Float32Array(4), stat = new Float32Array(2), bounds = new Float32Array(4), load = new Float32Array(3), SWB = new Float64Array(2);
  const fit = () => {
    let x0 = R[0] - B.w * 0.5 - pad - swA - Math.abs(lean), y0 = R[1] - B.h * 0.5 - pad - bobA, x1 = R[0] + B.w * 0.5 + pad + swA + Math.abs(lean), y1 = R[1] + B.h * 0.5 + pad + bobA;
    for (let i = 0; i < nm; i++) { x0 = Math.min(x0, ax[i] - 2); y0 = Math.min(y0, ay[i] - 2); x1 = Math.max(x1, ax[i] + 2); y1 = Math.max(y1, ay[i] + mL[i] * 0.4); }
    bounds[0] = x0; bounds[1] = y0; bounds[2] = x1 - x0; bounds[3] = y1 - y0;
  };
  /** the lines from where the body is: tension and the drawn curve */
  const lines = () => {
    for (let i = 0; i < nm; i++) {
      const px = pos[0] + mdx[i], py = pos[1] + mdy[i], d = Math.sqrt((px - ax[i]) * (px - ax[i]) + (py - ay[i]) * (py - ay[i])) || 1, L = mL[i];
      tension[i] = d >= L ? 1 : clamp(1 - (L - d) / Math.max(1e-3, L - mD[i]), 0, 1);
      const sag = d >= L ? 0 : d * Math.sqrt(0.375 * (L / d - 1));      // a rope of length L over a span d (the span kit's rule, inverted)
      for (let j = 0; j < NL; j++) {
        const u = j / (NL - 1);
        xs[i * NL + j] = pc(ax[i] + (px - ax[i]) * u); ys[i * NL + j] = pc(ay[i] + (py - ay[i]) * u + 4 * u * (1 - u) * sag);
      }
    }
  };
  const rest = () => { pos[0] = R[0]; pos[1] = R[1]; pos[2] = pos[3] = 0; load.fill(0); lines(); };
  fit(); rest();
  let hits = 0;
  const kit = {
    kind: 'bobber', bounds, count: 1 + nm, reactive: true, stat, pos, tension,
    get face() { return 1; },
    get lit() { return B.lit(); },
    carry: B.carry, tie: B.tie, attach: B.attach, detach: B.detach, lights: B.lights, sync: B.sync, styles: B.styles, arts: B.arts,
    /** `n` riders stand on a deck it carries (createDeck reports every tick): it rides lower and is dragged along by `vx`. */
    load(/** @type {number} */ n, /** @type {number} */ _off, /** @type {number} */ vx) { if (n > 0) kit.bump(0, 0, vx, 0); },
    /** Kick the body, px/s. @param {number} vx @param {number} [vy] */
    push(vx, vy = 0) { pos[2] += vx; pos[3] += vy; hits++; },
    /** Move the rest point (the anchors stay; slack is kept as built). @param {number} x @param {number} y */
    moveTo(x, y) { R[0] = x; R[1] = y; fit(); },
    /** A body or an impact on it (createLife): the first touch kicks it, a standing load presses it down. */
    bump(/** @type {number} */ _x, /** @type {number} */ _y, /** @type {number} */ vx, /** @type {number} */ vy) {
      if (load[0] === 0 && load[2] === 0) { pos[2] += vx * 0.05; pos[3] += Math.max(0, vy) * 0.08; }
      load[0] = 1; load[1] = vx;
      return true;
    },
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      const v = ctx.v, T = v[CLOOP], wa = ctx.wind.at(R[0], R[1]) * wg, x0 = pos[0], y0 = pos[1];
      swingInto(v, swW, swP, SWB, 0); swingInto(v, bobW, bobP, SWB, 1);
      const tx = R[0] + swA * SWB[0] * (1 + wa) + wa * lean, ty = R[1] + bobA * SWB[1];
      if (T > 0) { pos[0] = tx; pos[1] = ty; pos[2] = pos[3] = 0; }
      else {
        let fx = (tx - x0) * k - pos[2] * c, fy = (ty - y0) * k - pos[3] * c;
        if (load[0] > 0) { fy += press; fx += clamp(load[1], -60, 60) * 0.2; }
        for (let i = 0; i < nm; i++) {
          const px = x0 + mdx[i], py = y0 + mdy[i], d = Math.sqrt((px - ax[i]) * (px - ax[i]) + (py - ay[i]) * (py - ay[i]));
          if (d > mL[i]) { const f = ((d - mL[i]) * kt) / d; fx += (ax[i] - px) * f; fy += (ay[i] - py) * f; }
        }
        pos[2] += fx * dt; pos[3] += fy * dt; pos[0] = x0 + pos[2] * dt; pos[1] = y0 + pos[3] * dt;
      }
      load[2] = load[0]; load[0] = 0;
      lines();
      B.step(dt, ctx, Math.round(pos[0]) | 0, Math.round(pos[1]) | 0, 1);
      stat[0] = Math.abs(pos[0] - x0) + Math.abs(pos[1] - y0) + B.moved[0];
      stat[1] += hits; hits = 0;
    },
    /** @param {any} b @param {LiveCtx} ctx @param {0|1} ps */
    draw(b, ctx, ps) {
      if (ps === B.pass && nm) { b.style(ST); for (let i = 0; i < nm; i++) b.polyline(xs, ys, NL, mt[i], mc[i], i * NL); }
      B.draw(b, ctx, ps, Math.round(pos[0]) | 0, Math.round(pos[1]) | 0, 1, kit);
    },
    reset() { rest(); hits = 0; stat[0] = stat[1] = 0; B.at[0] = Math.round(pos[0]); B.at[1] = Math.round(pos[1]); B.reset(); },
  };
  B.owner = kit;
  onPlane(/** @type {any} */ (kit), p.plane, R);
  B.at[0] = Math.round(pos[0]); B.at[1] = Math.round(pos[1]);
  B.paint();
  return /** @type {any} */ (kit);
}
