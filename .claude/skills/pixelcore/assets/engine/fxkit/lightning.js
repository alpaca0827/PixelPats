// @ts-check
// fxkit/lightning — a lightning strike as ONE event that everything reads: the forking bolt, the flash on the whole
// frame, the light where it lands, the cloud it leaves lit, the push of air, and the thunder that comes late. Or an ARC
// between two ends that stand or move. The look is yours: colours, forks, what it leaves (`land`).
//
//   const bolt = life.add(createLightning({ env: ENV, plane: LAYERS[0], from: [200, 440, 20], to: 220,
//     every: [4, 9], distance: 700, colors: BOLT, land: 'water', audio: app.audio }));   // far off, on the sky's layer
//   r.setEnvironment(bolt.env);                  // once: your ENV, lifted while a strike is on
//   // frame: life.drawFx(r.fx); life.lights(r); life.areas(bolt.env);
//   createScore({ loop: 6, cues: bolt.cues() })                            // a loop or film: the thunder as cues
//   arc.strike({ from: coil, to: drone, hold: 0.6 });      // two bodies { x, y }; its own kit: every: 0, flash: 0, cloud: null
//
// A STRIKE BY ITS AGE. The leader steps down in 6 ticks. It lands: channel and forks burn white for 0.17 s, and the frame
// is lit. It dips and flares again, or dies down; light, glow and forks go with the channel, which breaks into beads: gone
// after 0.53 s. Shape and place come from hash(seed, its number): a frame depends on time alone. In a loop of T s
// a whole number of strikes falls per T and ages wrap over the seam.
//
// WHEN    every   s between strikes: a number (regular) or [min, max] ([4, 9]); 0 = only strike()
//         at      [s, …] the times they land instead, s of the scene or into the loop. A row { at, from, to, hold,
//                 arc } has what strike() takes: its own ends, `hold` s more to burn (an arc keeps changing its shape, a
//                 strike does not), also over a loop's seam
// WHERE   from    [x, y], or [x0, x1, y]: a stretch each strike picks from (the middle of the frame, at its top)
//         to      y, [x, y], [x0, x1, y], (x) => y, or a Collider (its surface). Default: the scene's collider on the play
//                 plane, else the bottom of the frame · lean px it may land left or right of its start (40)
//                 Either end may be a thing that moves, { x, y } or a kit with `pos`: read every tick, the bolt stays on it
//         arc     a row or strike() with its own `from` is an arc: both ends lit, short forks, no thunder. arc: false undoes it
//         plane   the plane it lives on (createPlane; as an option, not in life.add): from and to are that layer's px,
//                 nearer layers hide it, it scrolls with the layer. A storm far off belongs on the SKY's plane. None: the
//                 play plane at depth z (0.39: over ground and walls, behind the actors)
//         size    [w, h] px of a scene wider than the view: places the cloud light on a far plane
// LOOK    colors  [core, hot, glow, dim] light to dark, from your palette (greys) · width px at the root (3) · taper (1; an arc 0)
//                 how much it thins downward · branches forks (6, at most 8) · reach how far they go (1.35) · jag
//                 how crooked (0.35) · halo the glow round it (1; 0 none) · edge px of solid glow beside it (0)
//         land    what it leaves there: 'sparks' (out of the floor, ceiling or wall it hit) | 'water' (bright dashes on it) |
//                 'none' (sparks; on a plane behind: none) | (fx, hit) => {} your own, each frame until it is gone. hit: x, y,
//                 age s, level 0..1, nx, ny out of the surface (0, -1: a floor), dx, dy the way it came, i (hash2), colors
//         ramp    a ramp of yours (r.registerRamps) that the glow is held to: one clean hue over any sky
// LIGHT   env     the scene's LightEnv. bolt.env is it, but for the fields a flash lifts: ambient near / far / bg1..3, the
//                 sun's strength and colour (if env has a sun), sky.gain, gi.sky (if it has one), fog colours. Each is
//                 one constant per layer: the background stays rigid. Not touched: shafts, well, sun.dir, dark, emitters
//         flash   its strength (1; 0 none). Your own: blendEnv(env, ENV, FLASHED, bolt.level)
//         light   { radius: 200, intensity: 1.4, color } where it lands, play plane only; null none. gi 0, kind 'glow'
//         on      [z0, z1] what it lands on: the depths its light falls on and `land` is drawn on, also in front of the
//                 bolt's own plane (a far strike on a near sea)
//         key     { reach: 150, gain: 1 } (none) in a flash the key behind the play plane stands at the bolt's root
//         cloud   { w: 260, h: 120, gain: 0.5, on, after: 0 } lit round the root; null none. A pool on every layer behind
//                 (life.areas), a broken glow on the bolt's own. after: s it glows on when the bolt is gone
//         sheet   0..1 share of strikes that stay in the cloud (0): half a flash and thunder, no bolt
// SOUND   distance m (100; 900 on a plane behind; an arc 0): heard distance / 343 s after the flash, softer and lower
//         claps   [[s, gain, pitch], …] of one strike, as at 0 m ([0, 1, 1.2], [0.4, 0.55, 1.02], [0.95, 0.3, 0.84]; an arc: one)
//         audio   plays `sound` at every clap ('thunder'; an arc: only a sound you name)
//         events  ctx.events gets 'lightning' as it lands and, but for an arc, 'thunder' as it is heard. name: yours
// AIR     bolt.field, a Field: a ring pushed out from where it lands, closed-form in a loop too. kick { amp: 5 px, speed:
//                 220 px/s, width: 28 px, decay: 2 /s }. Read it like any field, or as a wind: sumWind(wind, bolt.field)
// OTHER   seed (1) · loop s, without a manager · unit (core/scale.js; px defaults are as at 640 × 360)
//
// PALETTE: give it bolt.tones with steps between (rampFrom), bolt.flashed(colours) of a painted sky and what the
// materials show in a flash: bolt.time = 1.5 (a strike), rampShown(ROCK, lightModel(bolt.env), { z }) (gfx/shade.js).
// LIMITS: a strike lifts the frame at most twice: `every` over 1 stays within three flashes a second, the
// photosensitive limit; offer flash: 0. Four at once.
// fx.mirror does not see the bolt. No allocation per frame. A new shape costs 0.1 ms: every tick on moving ends.
// Without a manager: bolt.time = t; bolt.drawFx(r.fx); bolt.lights(r).

import { hash2, valueNoise } from '../core/rng.js';
import { scaleOf } from '../core/scale.js';
import { hexToLinear, linearToHex } from '../core/math.js';
import { takes } from '../core/options.js';
import { Z } from '../gfx/depth.js';
import { groundBelow, NO_GROUND } from './collide.js';
import { fieldOf } from '../live/field.js';
import { createPlane, createOffsetFx, onPlane, CT, CVW, CVH, CLOOP } from '../live/core.js';

/** @typedef {import('../live/core.js').LiveKit} LiveKit @typedef {import('../live/core.js').LiveCtx} LiveCtx
 * @typedef {{ x: number, y: number } | { pos: ArrayLike<number> }} Thing   something that moves, read every tick
 * @typedef {{ from?: ArrayLike<number> | Thing, to?: any, hold?: number, arc?: boolean }} Bolt   a strike with ends of its own
 * @typedef {{ x: number, y: number, age: number, level: number, nx: number, ny: number, dx: number, dy: number, i: number, colors: number[] }} Hit
 *   a landing: the px (of the bolt's plane) · s since it landed · 0..1 how bright the channel is · one step out of the surface: up from
 *   a floor (0, -1), down from a ceiling, back from a wall · the way the strike came, a unit vector · a whole number of its own, for
 *   hash2 · core, hot, glow, dim */

const GREYS = [0xffffff, 0xd8d8d8, 0x9a9a9a, 0x606060];
/** ticks the leader takes to come down; ticks each entry of the tables below lasts */
const LEAD = 6, HOLD = 2, HZ = 60, LEAD_S = LEAD / HZ;
/** three ways a strike can go: how bright its channel is, in eighths, one entry per HOLD ticks from the moment it lands. All
 *  burn at full for the first FULL entries (0.17 s: of a shorter one the eye keeps a flash and no shape). Two dip and have a
 *  second stroke, one dies down without */
const WAYS = 3, LEN = 16, FULL = 5;
const CHANNEL = Uint8Array.from([8, 8, 8, 8, 8, 4, 7, 7, 5, 4, 3, 3, 2, 2, 1, 1, 8, 8, 8, 8, 8, 5, 3, 7, 6, 4, 3, 3, 2, 2, 1, 1, 8, 8, 8, 8, 8, 6, 5, 5, 4, 4, 3, 3, 2, 2, 1, 1]);
/** the forks burn with the first stroke only: from there they cool, never brighter than the channel, and go with it */
const FORKS = CHANNEL.slice();
for (let i = 1; i < FORKS.length; i++) if (i % LEN) FORKS[i] = Math.min(FORKS[i - 1], FORKS[i]);
/** the frame keeps step with the channel in three levels only: every change is one cut, and the palette needs no more. They
 *  rise at most twice a strike */
const FRAME = CHANNEL.map((c) => (c > 7 ? 8 : c > 4 ? 5 : c > 2 ? 2 : 0)), LEVELS = [2, 5, 8];
/** what is left of the glow at every level of the channel, for its three rings: it draws in as it fades, and it is out before
 *  the channel breaks into beads */
const RINGS = [[0, 0, 0, 0.25, 0.5, 0.8, 1, 1, 1], [0, 0, 0, 0, 0.35, 0.7, 1, 1, 1], [0, 0, 0, 0, 0, 0.4, 1, 1, 1]];
/** ticks a strike shows, from the first step of its leader */
const SHOWN = LEAD + LEN * HOLD;
/** entries at full that an arc has had while it was held (at least two are left for the end) */
const spared = (/** @type {boolean} */ arc, /** @type {number} */ stay) => (arc ? Math.min(FULL - 2, stay >> 1) : 0);
/** The entry of the tables it is in `b` ticks after it landed, held for `stay` of them; −1: it is being held. An arc is held
 *  from the moment it lands, and burns up once more when it is let go; a strike burns at full, and then on */
const entryOf = (/** @type {boolean} */ arc, /** @type {number} */ b, /** @type {number} */ stay) => (arc
  ? b < stay ? -1 : ((b - stay) >> 1) + spared(arc, stay)
  : b < FULL * HOLD ? b >> 1 : b < FULL * HOLD + stay ? -1 : (b - stay) >> 1);
/** how much brighter the sky is at full flash (× sky.gain, + 1) */ const GLARE = 1.3;
/** m/s · the claps of one thunder and the sound of an arc: s after the first, gain, pitch, as heard at 0 m */
const SOUND = 343, THUNDER = [[0, 1, 1.2], [0.4, 0.55, 1.02], [0.95, 0.3, 0.84]], ONCE = [[0, 1, 1]];
/** the open side of a surface, 1 up · 2 down · 3 left · 4 right (0: there is none), as px steps */
const OX = [0, 0, 0, -1, 1], OY = [0, -1, 1, 0, 0];

/** bolts on screen at once */
const SLOTS = 4;
/** segments of one bolt, and the Int32 row of each: x0, y0, x1, y1, generation, px from the root at its two ends, share
 *  of its branch at its start (0 … 255), hash (0 … 255) */
const SEGS = 192, G = 9;
const G_GEN = 4, G_D0 = 5, G_D1 = 6, G_Q = 7, G_H = 8;
/** the corners of the line being built */
const PX = new Float64Array(65), PY = new Float64Array(65);
/** what the makers of a shape hand each other: the two ends of a line, the fork's course (rad) and length, the way the strike
 *  goes (unit) and how far, px from the root, random numbers */
const D = new Float64Array(16), AX = 0, AY = 1, BX = 2, BY = 3, COURSE = 4, LONG = 5, UX = 6, UY = 7, SPAN = 8, RUN = 9, DICE = 10;
/** √(x² + y²), to the bit what V8's Math.hypot gives, and nothing allocated */
const dist = (/** @type {number} */ x, /** @type {number} */ y) => { const m = Math.max(Math.abs(x), Math.abs(y)), p = x / m, q = y / m; return m > 0 ? Math.sqrt(p * p + q * q) * m : 0; };

const FX_OFF = Object.freeze({ blend: /** @type {'alpha' | 'add'} */ ('alpha'), lit: false, gain: 1, z: 0, air: false, on: null, absorb: 1, ramp: /** @type {string | null} */ (null), thin: 0 });

/**
 * One bolt that can be on screen: where it runs, its segments and the outline of its glow. Made once, refilled.
 * @param {number} rows px of its longer side the glow table holds
 */
const makeSlot = (rows) => ({
  key: NaN, roll: -1, used: 0, x0: 0, y0: 0, x1: 0, y1: 0, /** an end hangs on a thing · the evaluate() its ends were last read in */ moves: false, seen: 0,
  /** the way out of what it hit, and to its lights from its two ends: 1 … 4 of OX, OY · it does not start on a surface */ out: 1, lamp0: 1, lamp1: 1, open: true,
  way: 0, sheet: false, arc: false, seed: 0,
  /** segments · the channel's · px along it, root to end · is it taller than wide · the side of its second fork */ n: 0, trunk: 0, len: 1, tall: true, flip: 1,
  seg: new Int32Array(SEGS * G),
  /** the glow's outline: per row (per column of a flat bolt) and radius, its near and far edge · first row · rows */
  halo: new Int32Array(rows * 6), h0: 0, hn: 0,
  /** px each edge of it is frayed by, for the first `frayed` rows */ fray: new Uint8Array(rows * 6), frayed: 0,
});

const OPTIONS = takes('createLightning', 'loop from to lean every at seed sheet colors width taper reach branches jag halo edge ramp land z env flash light cloud on key distance audio '
  + 'sound claps name kick size unit plane', '', { light: 'radius intensity color', cloud: 'w h gain after on', key: 'reach gain', kick: 'amp speed width decay' });
const CUES_OPTIONS = takes('lightning.cues', 'seconds gain');
const STRIKE_OPTIONS = takes('lightning.strike', 'from to hold arc');

/**
 * Lightning: see the head of this file for what a strike does and every option. More on some of them:
 *   on           without it the light falls on every depth, and `land` is drawn at the depth of the bolt, where nearer px hide it
 *   edge         keeps a bolt readable in front of something pale, where `halo` only lifts what is behind it: 1 or 2, `halo` low
 *   key          through env.sun.at: masses with normals (cloud, hills) turn their lit side to the strike. reach: px at which that
 *                key has fallen to half; gain × what a flash adds to the key. Not for a view that scrolls: sun.at is a place in it
 *   cloud.after  sinks in eighths, from the level of the second flash
 *   events       'lightning' { name, x, y, arc, sheet }, 'thunder' { name, x, y, distance, gain, pitch }. name ('lightning') tells kits
 *                apart. bridgeLife and createFeel rows make wind, sparks and shake of them
 * @param {{ loop?: number, from?: ArrayLike<number> | Thing, to?: number | ArrayLike<number> | Thing | ((x: number) => number) | { surfaceY: (x: number, y: number) => number },
 *   lean?: number, every?: number | ArrayLike<number>, at?: ArrayLike<number | ({ at: number } & Bolt)>, seed?: number, sheet?: number,
 *   colors?: ArrayLike<number>, width?: number, taper?: number, reach?: number, branches?: number, jag?: number, halo?: number, edge?: number, ramp?: string,
 *   land?: 'sparks' | 'water' | 'none' | ((fx: any, hit: Hit) => void), z?: number, env?: any, flash?: number,
 *   light?: { radius?: number, intensity?: number, color?: ArrayLike<number> } | null,
 *   cloud?: { w?: number, h?: number, gain?: number, after?: number, on?: ArrayLike<number> } | null, on?: ArrayLike<number>, key?: { reach?: number, gain?: number } | null, distance?: number, audio?: any, sound?: string, claps?: ArrayLike<ArrayLike<number>>, name?: string,
 *   kick?: { amp?: number, speed?: number, width?: number, decay?: number }, size?: ArrayLike<number>, unit?: any,
 *   plane?: import('../live/core.js').PlaneOpts | import('../live/core.js').Plane | null }} [o]
 */
export function createLightning(o = {}) {
  OPTIONS(o);
  const S = scaleOf(o.unit), seed = (o.seed ?? 1) | 0, own = o.plane ? createPlane(o.plane) : null, back = !!own && own.behind;
  const pal = o.colors && o.colors.length ? o.colors : GREYS, TONE = [0, 1, 2, 3].map((i) => pal[Math.min(i, pal.length - 1)]);
  const CORE = TONE[0], HOT = TONE[1], GLOW = TONE[2], DIM = TONE[3];
  // the bolt
  const width = Math.max(1, Math.round(o.width ?? S.px(3))), thin = Math.max(1, width - 1), stem = Math.max(1, width >> 1), edge = Math.max(0, Math.round(o.edge ?? 0)), forks = Math.max(0, Math.min(8, Math.round(o.branches ?? 6)));
  const reach = o.reach ?? 1.35, NEAR = 90 + 170 * (reach - 1), FAR = 180 + 100 * (reach - 1);
  const jag = o.jag ?? 0.35, REACH = 16 * S.k, SEG = Math.max(6, 8 * S.k), lean = o.lean ?? S.len(40), TIP = S.px(16), WAVE = S.len(7);
  const from = o.from ?? [S.fx(0.3), S.fx(0.7), 0], air = Math.max(0, o.halo ?? 1);
  const R0 = S.px(5), R1 = S.px(12), R2 = S.px(22);
  /** the strength of each ring of the glow at every level (the null keeps the numbers as objects: read from an array of floats,
   *  each would be a new one) */
  const AIR = [0.16, 0.1, 0.06].map((a, j) => [...RINGS[j].map((left) => a * air * left), null]);
  const foot = S.px(4), spray = S.px(34);
  // when it strikes: `at`, or slots of one mean length with the strike anywhere in the middle of its own
  const ev = o.every ?? [4, 9], one = typeof ev === 'number', mean = one ? ev : (ev[0] + ev[1]) / 2, jit = one || !(mean > 0) ? 0 : (ev[1] - ev[0]) / (ev[1] + ev[0]);
  /** `hold` s in ticks, whole steps */ const stays = (/** @type {number | undefined} */ s) => Math.min(1e9, Math.round(((s ?? 0) * HZ) / HOLD) * HOLD);
  /** is it an arc, between two hands: both ends lit, short forks, no thunder? One with a `from` of its own, unless it says */
  const isArc = (/** @type {Bolt} */ r) => r.arc ?? !!r.from;
  /** the rows of `at`: ends of their own, and the ticks each is held */
  const rows = /** @type {({ at: number } & Bolt)[]} */ (o.at ? Array.from(o.at, (r) => (typeof r === 'number' ? { at: r } : r)) : []), held = Int32Array.from(rows, (r) => stays(r.hold));
  // what comes after it
  const K = o.kick ?? {}, kAmp = K.amp ?? S.len(5), kSpeed = K.speed ?? S.len(220), kWide = Math.max(1, K.width ?? S.len(28)), kDecay = K.decay ?? 2;
  const kLife = Math.min(12, 5 / Math.max(0.05, kDecay));
  /** what one strike sounds like: the id it plays (null: none), m away, s the sound is late; of every clap s, gain, pitch */
  const voice = (/** @type {string | null} */ sound, /** @type {number} */ far, /** @type {ArrayLike<ArrayLike<number>>} */ claps) => {
    const away = Math.max(0, o.distance ?? far), near = 1 / (1 + away / 500), C = Array.from(o.claps ?? claps);
    return { sound: o.sound ?? sound, away, late: away / SOUND, at: C.map((c) => c[0]), gain: C.map((c) => (c[1] ?? 1) * (0.3 + 0.7 * near)), pitch: C.map((c) => ((c[2] ?? 1) / 1.2) * (0.7 + 0.5 * near)) };
  };
  const SKY = voice('thunder', back ? 900 : 100, THUNDER), ARC = voice(null, 0, ONCE);
  /** s after it lands until nothing of a strike is left to see, feel or hear */
  const GONE = Math.max((SHOWN - LEAD) / HZ, kLife, o.cloud?.after ?? 0, ...[SKY, ARC].flatMap((v) => v.at.map((t) => v.late + t + 0.1)));
  /** share of the strikes that stay in the cloud */ const sheet = o.sheet ?? 0;

  const slots = Array.from({ length: SLOTS }, () => makeSlot(Math.ceil(Math.max(S.w, S.h) * 1.3) + 2 * R2));
  const LO = new Int32Array(slots[0].halo.length / 6), HI = new Int32Array(LO.length), NONE = 1 << 30;
  /** the three radii of the glow, and how far a disc of each reaches at every row off its middle */
  const RADII = [R0, R1, R2], RIMS = RADII.map((R) => Int32Array.from({ length: 2 * R + 1 }, (_, k) => Math.round(Math.sqrt(R * R - (k - R) * (k - R)))));
  // now, loop length, mean s between strikes as they fall (a loop holds a whole number of them), view, frame level
  // (and the landing time of the strike in hand: a float handed to a callback is a heap number)
  const V = new Float64Array(8), NOW = 0, LOOP = 1, MEAN = 2, VW = 3, VH = 4, LEVEL = 5, LANDS = 6, TICK = 7;
  V[VW] = S.w; V[VH] = S.h; V[MEAN] = mean;
  /** landing times: the list `at`, or the strikes of one loop; empty: endless slots */ let AT = new Float64Array(0);
  /** strikes asked for by strike(): landing time (NaN = free), ticks held, number, s left, 1 = an arc, x, y it landed at ·
   *  and where each starts and goes */
  const EV = 8, ES = 7, E = new Float64Array(EV * ES).fill(NaN), E_HELD = 1, E_NO = 2, E_LEFT = 3, E_ARC = 4, E_X = 5, E_Y = 6;
  const ENDS = Array.from({ length: EV }, () => ({ from: /** @type {any} */ (null), to: /** @type {any} */ (null) }));
  let stamp = 0, moment = 0, nShow = 0, nRing = 0, nLit = 0;
  /** what shows now: slot, ticks since its leader left, its entry in the tables (−1: held), its shape */ const SHOW = new Int32Array(SLOTS * 4);
  /** the rings on their way: x, y, the time they left */ const RING = new Float64Array(SLOTS * 2 * 3);
  /** the collider of the scene (attach) @type {any} */ let ground = null;

  // ---- when and where -------------------------------------------------------------------------------------------

  /** V[LANDS] = landing time of strike k when they fall in endless (or a loop's) slots: a whole tick */
  const slotTime = (/** @type {number} */ k) => { V[LANDS] = Math.round((k + 0.5 + (hash2(k, 3, seed) - 0.5) * jit) * V[MEAN] * HZ) / HZ; };
  /** the loop is T s long (0 = none): lay the strikes out for it */
  function retime(/** @type {number} */ T) {
    V[LOOP] = T; V[MEAN] = mean;
    for (const q of slots) q.key = NaN;
    GHOST.key = NaN;
    if (o.at) AT = Float64Array.from(rows, (r) => { const u = Math.round(r.at * HZ) / HZ; return T > 0 ? u - Math.floor(u / T) * T : u; });
    else if (T > 0 && mean > 0) {
      const n = Math.max(1, Math.round(T / mean));
      V[MEAN] = T / n;
      AT = Float64Array.from({ length: n }, (_, k) => { slotTime(k); return V[LANDS]; });
    } else AT = new Float64Array(0);
  }

  /** what an end is fixed to, if it is a thing that moves: a body { x, y }, or the live `pos` of a kit */
  const thing = (/** @type {any} */ p) => (p && typeof p === 'object' && p.length === undefined && !p.surfaceY ? p.pos ?? p : null);
  const thingX = (/** @type {any} */ p) => Math.round(p.length === undefined ? p.x : p[0]), thingY = (/** @type {any} */ p) => Math.round(p.length === undefined ? p.y : p[1]);

  /** px under the frame in which a strike still finds its ground */ const DEEPER = S.len(256);
  /** where strike k starts and lands: q.x0 … q.y1. from: a thing, [x, y] or [x0, x1, y]; to: see the head of this file */
  function aim(/** @type {any} */ q, /** @type {number} */ k, /** @type {any} */ from, /** @type {any} */ to) {
    const a = thing(from), b = thing(to);
    q.moves = !!(a || b);
    if (a) { q.x0 = thingX(a); q.y0 = thingY(a); } else {
      // neighbours in time stand apart: steps of the golden ratio along the stretch
      const u = hash2(5, 14, seed) + k * 0.618034, wide = from.length > 2;
      q.x0 = Math.round(wide ? from[0] + (from[1] - from[0]) * (u - Math.floor(u)) : from[0]); q.y0 = Math.round(from[wide ? 2 : 1]);
    }
    let x = Math.round(q.x0 + (hash2(k, 15, seed) * 2 - 1) * lean), y = V[VH];
    if (b) { x = thingX(b); y = thingY(b); }
    else if (typeof to === 'number') y = to;
    else if (typeof to === 'function') y = to(x);
    else if (to && to.length) { x = to.length > 2 ? Math.min(to[1], Math.max(to[0], x)) : to[0]; y = to[to.length > 2 ? 2 : 1]; }
    else {
      // (the ground may lie a little under the frame)
      const c = to || ground, top = q.y0 + 2;
      y = o.size ? Math.max(V[VH], o.size[1]) : V[VH];
      if (c && c.solidAt) { const g = top < y ? groundBelow(c, x, top, y - top + DEEPER) : NO_GROUND; if (g !== NO_GROUND) y = g; }
      // what has a surface alone is asked again further down until it answers
      else for (let s = top; c && s < y; s += 64) { const g = c.surfaceY(x, s); if (g !== s && g < Infinity) { y = g; break; } }
    }
    q.x1 = Math.round(x); q.y1 = Math.round(y);
    // the way out of what it hit: up from a floor, down from a ceiling, back from a wall. Where the scene's collider has no
    // surface the strike itself tells: it came down, up, or level (within 27°)
    const dx = q.x0 - q.x1, dy = q.y0 - q.y1, side = openAt(q.x1, q.y1);
    q.out = side || (Math.abs(dx) > 2 * Math.abs(dy) ? (dx < 0 ? 3 : 4) : dy > 0 ? 2 : 1);
    // its lights stand off it: an arc's over its two ends, unless they hang under something
    const root = openAt(q.x0, q.y0);
    q.lamp1 = q.arc ? side || 1 : q.out; q.lamp0 = root || 1; q.open = !q.arc && !(OX[root] * dx + OY[root] * dy < 0);
  }
  /** the side the air is on (OX, OY) at a px on a surface of the scene's collider; 0: no surface there. (The edge of a map is
   *  none, though a tilemap says that all beyond it is solid) */
  function openAt(/** @type {number} */ x, /** @type {number} */ y) {
    const c = ground, w = (c && c.pxW) || 1e9, h = (c && c.pxH) || 1e9;
    if (!c || !c.solidAt || kit.plane || x < 0 || y < 0 || x >= w || y >= h) return 0;
    const up = y > 0 && c.solidAt(x, y - 1), down = y + 1 < h && c.solidAt(x, y + 1), left = x > 0 && c.solidAt(x - 1, y), right = x + 1 < w && c.solidAt(x + 1, y);
    return up !== down ? (down ? 1 : 2) : left !== right ? (right ? 3 : 4) : 0;
  }
  /** is strike k an arc? (`row` ≥ 0: one asked for, its row of E) */
  const arcing = (/** @type {number} */ k, /** @type {number} */ row) => (row >= 0 ? E[row + E_ARC] === 1 : k < rows.length && isArc(rows[k]));
  /** where strike k is now. Ends that hang on things move with them, and a bolt that moved is shaped anew */
  function place(/** @type {any} */ q, /** @type {number} */ k, /** @type {number} */ row) {
    q.seen = moment;
    const own = row >= 0 ? ENDS[row / ES] : k < rows.length ? rows[k] : null, x0 = q.x0, y0 = q.y0, x1 = q.x1, y1 = q.y1;
    aim(q, k, (own && own.from) ?? from, (own && own.to) ?? o.to);
    if (x0 !== q.x0 || y0 !== q.y0 || x1 !== q.x1 || y1 !== q.y1) q.roll = -1;
    return q;
  }
  /** strike k into q: its seed, the way it goes and its two ends */
  function fill(/** @type {any} */ q, /** @type {number} */ k, /** @type {number} */ row) {
    q.key = k; q.roll = -1; q.frayed = 0;
    q.seed = (hash2(k, 11, seed) * 2147483647) | 0; q.way = Math.floor(hash2(k, 12, seed) * WAYS); q.arc = arcing(k, row); q.sheet = row < 0 && !q.arc && hash2(k, 13, seed) < sheet;
    return place(q, k, row);
  }
  /** the slot of a strike on screen; its shape is made when it is first drawn */
  function slotOf(/** @type {number} */ k, /** @type {number} */ row) {
    let at = -1, old = 0;
    for (let i = 0; i < SLOTS; i++) { if (slots[i].key === k) at = i; if (slots[i].used < slots[old].used) old = i; }
    if (at < 0) { at = old; fill(slots[at], k, row); } else if (slots[at].moves && slots[at].seen !== moment) place(slots[at], k, row);
    slots[at].used = ++stamp;
    return at;
  }
  /** a strike that is only felt or heard now (it takes no slot from one on screen) */
  const GHOST = { key: NaN, roll: -1, x0: 0, y0: 0, x1: 0, y1: 0, moves: false, seen: 0, out: 1, lamp0: 1, lamp1: 1, open: true, way: 0, sheet: false, arc: false, seed: 0, frayed: 0 };
  const find = (/** @type {number} */ k, /** @type {number} */ row) => {
    for (let i = 0; i <= SLOTS; i++) { const q = i < SLOTS ? slots[i] : GHOST; if (q.key === k) return q.moves && q.seen !== moment ? place(q, k, row) : q; }
    return fill(GHOST, k, row);
  };

  // ---- the shape ------------------------------------------------------------------------------------------------
  // (an arc between things that move takes a shape every tick: the floats that cross a call go through D)

  /** a crooked line into PX, PY from D[AX], D[AY] to D[BX], D[BY]: every midpoint pushed aside by up to jag · √(16 px · its
   *  length), corners on whole px. Returns its segments */
  function crook(/** @type {number} */ sd) {
    const x0 = D[AX], y0 = D[AY], x1 = D[BX], y1 = D[BY], n = 1 << Math.max(0, Math.min(5, Math.round(Math.log2(Math.max(1, dist(x1 - x0, y1 - y0)) / SEG))));
    PX[0] = x0; PY[0] = y0; PX[n] = x1; PY[n] = y1;
    for (let s = n; s > 1; s >>= 1) for (let i = 0; i < n; i += s) {
      const m = i + (s >> 1), dx = PX[i + s] - PX[i], dy = PY[i + s] - PY[i], l = dist(dx, dy) || 1, r = hash2(m, s, sd) * 2 - 1;
      const off = (r < 0 ? r * 0.7 - 0.3 : r * 0.7 + 0.3) * jag * Math.sqrt(l * REACH);
      PX[m] = PX[i] + dx * 0.5 - (dy / l) * off; PY[m] = PY[i] + dy * 0.5 + (dx / l) * off;
    }
    for (let i = 0; i <= n; i++) { PX[i] = Math.round(PX[i]); PY[i] = Math.round(PY[i]); }
    return n;
  }
  /** n segments of PX, PY as generation `gen`, starting `d` px from the root; D[RUN]: px from the root at their end */
  function lay(/** @type {any} */ q, /** @type {number} */ n, /** @type {number} */ gen, /** @type {number} */ d) {
    const A = q.seg;
    D[RUN] = d;
    for (let i = 0; i < n && q.n < SEGS; i++) {
      const g = q.n * G;
      A[g] = PX[i]; A[g + 1] = PY[i]; A[g + 2] = PX[i + 1]; A[g + 3] = PY[i + 1]; A[g + G_GEN] = gen; A[g + G_D0] = D[RUN];
      D[RUN] += dist(PX[i + 1] - PX[i], PY[i + 1] - PY[i]);
      A[g + G_D1] = D[RUN]; A[g + G_Q] = (i * 255) / n; A[g + G_H] = hash2(q.n, 21, q.seed) * 256;
      q.n++;
    }
  }
  /** a fork from the start of segment i toward D[COURSE] (rad), D[LONG] px; it stops short of the ground. Returns its segments */
  function fork(/** @type {any} */ q, /** @type {number} */ i, /** @type {number} */ gen, /** @type {number} */ sd) {
    const A = q.seg, g = i * G, x = A[g], y = A[g + 1], cx = Math.cos(D[COURSE]), cy = Math.sin(D[COURSE]);
    const down = cx * D[UX] + cy * D[UY], room = 0.92 * D[SPAN] - ((x - q.x0) * D[UX] + (y - q.y0) * D[UY]);
    const l = down > 0.05 ? Math.min(D[LONG], room / down) : D[LONG];
    if (l < 5) return 0;
    D[AX] = x; D[AY] = y; D[BX] = x + cx * l; D[BY] = y + cy * l;
    const m = crook(sd);
    lay(q, m, gen, A[g + G_D0]);
    return m;
  }
  /** n random numbers of thing a, number j and on, into D[DICE] and on */
  function dice(/** @type {number} */ a, /** @type {number} */ j, /** @type {number} */ n, /** @type {number} */ sd) { for (let i = 0; i < n; i++) D[DICE + i] = hash2(a, j + i, sd); }
  /** fork b of a slot and its twigs */
  function branch(/** @type {any} */ q, /** @type {number} */ b, /** @type {number} */ sd) {
    dice(b, 32, 6, sd);
    // the forks leave the channel at 25 … 55°; the first of a strike that starts in the open runs out sideways at the root,
    // along the cloud. An arc between two hands throws them half as long
    const A = q.seg, n = q.trunk, past = q.open ? 1 : 0, crawl = b < past, u = crawl ? 0 : 0.1 + (0.72 * (b - past + D[DICE])) / Math.max(1, forks - past);
    const i = Math.min(n - 1, Math.round(u * n)), side = b & 1 ? q.flip : -q.flip, two = D[DICE + 3] < 0.4, turn = D[DICE + 5] < 0.5 ? 1 : 0;
    const i0 = Math.max(0, i - 2) * G, i1 = Math.min(n - 1, i + 2) * G + 2, here = Math.atan2(A[i1 + 1] - A[i0 + 1], A[i1] - A[i0]);
    const course = here + side * (crawl ? 1.1 + 0.4 * D[DICE + 1] : 0.44 + 0.52 * D[DICE + 1]), len = D[SPAN] * (q.arc ? 0.08 + 0.14 * D[DICE + 2] : (0.2 + 0.3 * D[DICE + 2]) * (1 - 0.4 * u) * reach);
    D[COURSE] = course; D[LONG] = len;
    const first = q.n, m = fork(q, i, 1, sd + 100 + b * 13), twigs = m > 1 ? (two ? 2 : 1) : 0;
    for (let c = 0; c < twigs; c++) {
      dice(b * 4 + c, 36, 4, sd);
      D[COURSE] = course + ((c + turn) & 1 ? 1 : -1) * (0.45 + 0.5 * D[DICE + 2]); D[LONG] = len * (0.3 + 0.3 * D[DICE + 3]);
      fork(q, first + 1 + Math.floor(D[DICE] * (m - 1)), 2, sd + 300 + b * 13 + c * 5);
    }
  }
  /** channel, forks and twigs of a slot, and the outline of its glow. `roll`: a held arc takes a new shape */
  function shape(/** @type {any} */ q, /** @type {number} */ roll) {
    const sd = q.seed + roll * 7919, dx = q.x1 - q.x0, dy = q.y1 - q.y0, L = Math.max(1, dist(dx, dy));
    D[SPAN] = L; D[UX] = dx / L; D[UY] = dy / L;
    q.roll = roll; q.n = 0;
    D[AX] = q.x0; D[AY] = q.y0; D[BX] = q.x1; D[BY] = q.y1;
    lay(q, crook(sd), 0, 0); q.len = D[RUN]; q.trunk = q.n; q.flip = hash2(1, 31, sd) < 0.5 ? -1 : 1;
    for (let b = 0; b < forks && q.trunk > 1; b++) branch(q, b, sd);
    glowOf(q);
  }
  /** the glow's outline: the channel's extent in every row (every column of a flat bolt), grown by three radii */
  function glowOf(/** @type {any} */ q) {
    const A = q.seg, tall = q.tall = Math.abs(q.y1 - q.y0) >= Math.abs(q.x1 - q.x0), a = tall ? 1 : 0, b = tall ? 0 : 1;
    let lo = 1e9, hi = -1e9;
    for (let g = 0; g < q.trunk * G; g += G) { lo = Math.min(lo, A[g + a], A[g + a + 2]); hi = Math.max(hi, A[g + a], A[g + a + 2]); }
    const m = Math.min(LO.length, hi - lo + 1 + 2 * R2);
    q.h0 = lo - R2; q.hn = m;
    LO.fill(NONE); HI.fill(-NONE);
    for (let g = 0; g < q.trunk * G; g += G) {
      const d0 = A[g + a], e0 = A[g + b], dd = A[g + a + 2] - d0, de = A[g + b + 2] - e0, st = Math.max(1, Math.abs(dd), Math.abs(de));
      for (let i = 0; i <= st; i++) {
        const r = Math.round(d0 + (dd * i) / st) - q.h0, e = Math.round(e0 + (de * i) / st);
        if (r >= 0 && r < m) { if (e < LO[r]) LO[r] = e; if (e > HI[r]) HI[r] = e; }
      }
    }
    // a ragged rim, each side its own: lit air, not a tube round the channel. It is the strike's, whatever shape it takes
    for (const F = q.fray; q.frayed < m; q.frayed++) for (let j = 0; j < 3; j++) for (let k = 0; k < 2; k++) {
      F[q.frayed * 6 + j * 2 + k] = Math.round(RADII[j] * 0.6 * valueNoise(q.frayed / WAVE, j + 9 * k, q.seed));
    }
    for (let j = 0; j < 3; j++) {
      const R = RADII[j], W = RIMS[j];
      for (let i = 0; i < m; i++) {
        let l = NONE, r = -NONE;
        for (let k = Math.max(-R, -i), k1 = Math.min(R, m - 1 - i); k <= k1; k++) if (HI[i + k] >= LO[i + k]) {
          const w = W[k + R];
          if (LO[i + k] - w < l) l = LO[i + k] - w;
          if (HI[i + k] + w > r) r = HI[i + k] + w;
        }
        if (r > l) { l += q.fray[i * 6 + j * 2]; r -= q.fray[i * 6 + j * 2 + 1]; }
        q.halo[i * 6 + j * 2] = l; q.halo[i * 6 + j * 2 + 1] = r;
      }
    }
  }

  // ---- the frame's light ----------------------------------------------------------------------------------------

  const SRC = o.env ?? null, white = hexToLinear(HOT), strength = o.flash ?? 1;
  /** bolt.env: the caller's env, with the few fields a flash lifts as its own; everything else is the caller's object */
  const LIT = /** @type {any} */ ({});
  /** the colours it lifts: { out, src, k }: out = src + the flash's colour · k · level */
  const lifts = /** @type {{ out: number[], src: ArrayLike<number>, k: number }[]} */ ([]);
  /** the light of the source where it leaves a field out: the renderer's own defaults */
  const FILL_NEAR = [0.3, 0.3, 0.3], FILL_FAR = [0.4, 0.4, 0.4], WHITE = [1, 1, 1];
  /** where the key of a flash stands: the root of the strike that lifts the frame, view px */
  const ROOT = { x: 0, y: 0, reach: o.key?.reach ?? S.len(150) };
  /** the fields it had when it was last taken over @type {string[]} */
  let had = [];
  /** its own spills where it brings none: one list for good (life.areas fills it in place, whoever copied the env since) @type {any[]} */
  const SPILLS = [];
  /** take the source over: its blocks that hold a lifted field are copied, the others shared, and what it has no more goes */
  function graft() {
    if (!SRC) return;
    lifts.length = 0;
    for (const key of had) if (!SRC[key]) delete LIT[key];
    had = Object.keys(SRC);
    const lift = (/** @type {any} */ to, /** @type {string} */ key, /** @type {any} */ src, /** @type {number} */ k) => { if (src) lifts.push({ out: (to[key] = [src[0], src[1], src[2]]), src, k: k * strength }); };
    for (const key in SRC) if (key !== 'ambient' && key !== 'sky' && key !== 'sun' && key !== 'gi' && key !== 'fog') LIT[key] = SRC[key];
    LIT.areas ??= SPILLS;
    const a = SRC.ambient ?? {}, f = SRC.fog;
    LIT.ambient = { ...a };
    lift(LIT.ambient, 'near', a.near ?? FILL_NEAR, 0.2); lift(LIT.ambient, 'far', a.far ?? FILL_FAR, 0.3);
    lift(LIT.ambient, 'bg1', a.bg1, 0.26); lift(LIT.ambient, 'bg2', a.bg2, 0.3); lift(LIT.ambient, 'bg3', a.bg3, 0.34);
    LIT.sky = { ...SRC.sky, gain: 0.5 };
    // a key and a skylight are lifted, never invented: a closed room stays closed
    if (SRC.sun) LIT.sun = { ...SRC.sun, intensity: 0.5, color: [0.5, 0.5, 0.5] };
    if (SRC.gi) LIT.gi = SRC.gi.sky ? { ...SRC.gi, sky: [0.5, 0.5, 0.5] } : SRC.gi;
    if (f) {
      LIT.fog = { ...f };
      lift(LIT.fog, 'near', f.near, 0.14); lift(LIT.fog, 'far', f.far, 0.2);
      if (f.layers) {
        LIT.fog.layers = { ...f.layers };
        for (const n of ['bg1', 'bg2', 'bg3']) if (f.layers[n] && f.layers[n].color) lift(LIT.fog.layers[n] = { ...f.layers[n] }, 'color', f.layers[n].color, 0.17);
      }
    }
  }
  /** the lifted fields at this moment's level, from what the source says now */
  function relight() {
    if (!SRC) return;
    const v = V[LEVEL], sun = SRC.sun, gi = SRC.gi;
    for (let i = 0; i < lifts.length; i++) { const f = lifts[i], k = f.k * v; f.out[0] = f.src[0] + white[0] * k; f.out[1] = f.src[1] + white[1] * k; f.out[2] = f.src[2] + white[2] * k; }
    LIT.sky.gain = ((SRC.sky && SRC.sky.gain) ?? 1) * (1 + GLARE * strength * v);
    if (gi && gi.sky) for (let c = 0; c < 3; c++) LIT.gi.sky[c] = gi.sky[c] * (1 + 1.5 * strength * v);
    if (sun) {
      const i0 = sun.intensity ?? 1, i1 = sun.enabled === false ? 0 : 0.9 * strength * v * (o.key ? o.key.gain ?? 1 : 1), from = sun.color ?? WHITE;
      LIT.sun.intensity = i0 + i1;
      if (o.key) LIT.sun.at = v > 0 ? ROOT : sun.at;
      for (let c = 0; c < 3; c++) LIT.sun.color[c] = i1 > 0 ? (from[c] * i0 + white[c] * i1) / (i0 + i1) : from[c];
    }
  }
  graft();

  const L = o.light === null ? null : o.light ?? {}, Lk = L ? L.intensity ?? 1.4 : 0;
  // (kind 'glow': a 'point' light takes 9 ticks to come on)
  const LIT_MAX = 4, LAMPS = Array.from({ length: LIT_MAX }, () => ({ x: 0, y: 0, color: (L && L.color) || white, intensity: 0, radius: (L && L.radius) || S.len(200), kind: 'glow', gi: 0, on: o.on ?? null, important: true, name: o.name ?? 'lightning' }));
  const Q = o.cloud === null ? null : o.cloud ?? {}, cw = Q ? Q.w ?? S.len(260) : 0, ch = Q ? Q.h ?? S.len(120) : 0;
  /** s the cloud goes on glowing · two strikes that burn, then two that have burnt out: x, y, seed of their roots */
  const after = Q ? Math.max(0, Q.after ?? 0) : 0, EMBER = new Int32Array(6); let nEmber = 0;
  /** @type {import('../live/core.js').SpillArea[] | undefined} */
  const areas = Q ? (after > 0 ? [0, 1, 2, 3] : [0, 1]).map(() => ({ x: 0, y: 0, w: cw, h: ch, color: /** @type {any} */ (Float32Array.from(hexToLinear(GLOW))), gain: Q.gain ?? 0.5, shape: /** @type {'pool'} */ ('pool'), level: 0, falloff: 0.9, onMaterial: 0.7, on: Q.on })) : undefined;
  /** the world anchor of an area that shows round px l of the kit's plane (axis 0 x, 1 y): the renderer puts an area on
   *  a layer where the two line up with the anchor in the middle of the view, as far as the scene scrolls */
  function anchor(/** @type {number} */ l, /** @type {0 | 1} */ axis) {
    const p = kit.plane, v = V[VW + axis], half = v / 2;
    if (!p) return l;
    const par = axis ? p.py : p.px, travel = o.size ? Math.max(0, o.size[axis] - v) : 0;
    l += axis ? p.oy : p.ox;
    return l <= half || par >= 1 ? l : par > 0 && l < half + travel * par ? half + (l - half) / par : l + travel * (1 - par);
  }

  // ---- now ------------------------------------------------------------------------------------------------------

  /** ticks since the leader of the strike in hand left the cloud (< 0: it has not) */
  const ticks = () => {
    let a = V[NOW] - V[LANDS] + LEAD_S + 1e-6;
    if (V[LOOP] > 0) a -= Math.floor(a / V[LOOP]) * V[LOOP];
    return Math.floor(a * HZ);
  };
  /** what the strike in hand is at this moment: number k, row of E (−1: of the schedule) */
  function see(/** @type {number} */ k, /** @type {number} */ row) {
    const a = ticks(), stay = row >= 0 ? E[row + E_HELD] : k < held.length ? held[k] : 0;
    if (a < 0) return;
    // the cloud when the bolt is gone: from the second flash's level down to nothing
    const arc = arcing(k, row), shown = SHOWN + stay - spared(arc, stay) * HOLD, burnt = (a - LEAD - stay) / HZ, ember = after > 0 && burnt >= 0 && burnt < after ? Math.round(5 * (1 - burnt / after) ** 1.5) : 0;
    if (areas && ember > 0 && a >= shown && nEmber < 2) {
      const q = find(k, row), c = areas[2 + nEmber], e = nEmber++ * 3;
      c.x = anchor(q.x0, 0); c.y = anchor(q.y0, 1); c.level = ember / 8; EMBER[e] = q.x0; EMBER[e + 1] = q.y0; EMBER[e + 2] = q.seed & 1023;
    }
    if (a < shown && nShow < SLOTS) {
      const s = slotOf(k, row), q = slots[s], i = a < LEAD ? 0 : entryOf(arc, a - LEAD, stay), at = q.way * LEN + i;
      SHOW[nShow * 4] = s; SHOW[nShow * 4 + 1] = a; SHOW[nShow * 4 + 2] = i;
      // (an arc takes a new shape 15 times a second while it is held; a strike stays in the way it has burnt)
      SHOW[nShow * 4 + 3] = arc && a > LEAD ? Math.min(a - LEAD, stay) >> 2 : 0; nShow++;
      const frame = a < LEAD ? 0 : i < 0 ? (arc ? 2 : 5) : FRAME[at], chan = a < LEAD ? 0 : i < 0 ? 7 : CHANNEL[at], lit = q.sheet ? Math.min(5, frame) : frame;
      if (lit > V[LEVEL] * 8) { V[LEVEL] = lit / 8; ROOT.x = q.x0 + (kit.plane ? kit.plane.ox : 0); ROOT.y = q.y0 + (kit.plane ? kit.plane.oy : 0); }
      if (L && !q.sheet && chan > 0) for (let j = q.arc ? 0 : 1; j < 2 && nLit < LIT_MAX; j++) {
        const l = LAMPS[nLit++], w = j ? q.lamp1 : q.lamp0;
        l.x = (j ? q.x1 : q.x0) + OX[w] * R1; l.y = (j ? q.y1 : q.y0) + OY[w] * R1; l.intensity = (Lk * chan) / 8;
      }
      if (areas && nShow <= 2) { const c = areas[nShow - 1]; c.x = anchor(q.x0, 0); c.y = anchor(q.y0, 1); c.level = Math.max(frame, ember, a < LEAD || (chan > 1 && chan < 7) ? 2 : chan > 1 ? 5 : 0) / 8; }
    }
    if (row >= 0 && (a <= LEAD || E[row + E_X] !== E[row + E_X])) { const q = find(k, row); E[row + E_X] = q.x1; E[row + E_Y] = q.y1; }
    if (kAmp === 0) return;
    for (let g = a - LEAD; g <= kLife * HZ && nRing < SLOTS * 2; g += V[LOOP] * HZ) {
      if (g >= 0) { const n = nRing++ * 3; landed(k, row); RING[n] = FOOT[0]; RING[n + 1] = FOOT[1]; RING[n + 2] = V[NOW] - g / HZ; }
      if (!(V[LOOP] > 0)) break;
    }
  }
  /** FOOT = where it landed. (One of the schedule whose end hangs on a thing: where that is now, or a loop would not close) */
  const FOOT = new Int32Array(2);
  function landed(/** @type {number} */ k, /** @type {number} */ row) {
    if (row >= 0) { FOOT[0] = E[row + E_X]; FOOT[1] = E[row + E_Y]; } else { const q = find(k, row); FOOT[0] = q.x1; FOOT[1] = q.y1; }
  }
  /** take every strike in hand that may still be seen, felt or heard: fn(k, row), its landing time in V[LANDS] */
  function each(/** @type {(k: number, row: number) => void} */ fn) {
    if (AT.length) for (let k = 0; k < AT.length; k++) { V[LANDS] = AT[k]; fn(k, -1); }
    else if (V[MEAN] > 0 && !o.at) for (let k = Math.floor((V[NOW] + LEAD_S) / V[MEAN]); k >= 0; k--) { slotTime(k); if (V[NOW] - V[LANDS] > GONE) break; fn(k, -1); }
    for (let r = 0; r < EV * ES; r += ES) if (E[r] === E[r]) { V[LANDS] = E[r]; fn(-1 - E[r + E_NO], r); }
  }
  /** everything that shows at V[NOW]: a pure function of it (and of what strike() was asked) */
  function evaluate() {
    nShow = nRing = nLit = nEmber = 0; V[LEVEL] = 0; moment++;
    if (areas) for (let i = 0; i < areas.length; i++) areas[i].level = 0;
    each(see);
    relight();
  }

  /** when they land, in order: all, or only the arcs (true), or only the others (false) */
  function landings(/** @type {number} */ seconds = Infinity, /** @type {boolean | undefined} */ arcs = undefined) {
    const out = Array.from(AT).filter((t, k) => t < seconds && (arcs === undefined || arcs === arcing(k, -1)));
    if (!o.at && mean > 0 && !(V[LOOP] > 0) && !arcs) {
      if (!(seconds < Infinity)) throw new Error('createLightning: how long? times(seconds) and cues({ seconds }) need the length of a film (a loop knows its own: `loop`, or add the kit to createLife({ loop }) first)');
      for (let k = 0; ; k++) { slotTime(k); if (!(V[LANDS] < seconds)) break; out.push(V[LANDS]); }
    }
    return out.sort((a, b) => a - b);
  }

  /** the payload of the events (one object: read it, do not keep it) */
  const FACT = { name: o.name ?? 'lightning', x: 0, y: 0, arc: false, sheet: false, distance: 0, gain: 1, pitch: 1 }, PLAY = { gain: 1, pitch: 1 };
  /** @type {any} */ let bus = null;
  /** what is due in the tick that ends now: j −1 the landing, 0 … the claps */
  const tell = (/** @type {number} */ k, /** @type {number} */ row) => {
    const arc = arcing(k, row), v = arc ? ARC : SKY;
    for (let j = -1; j < v.at.length; j++) {
      let g = V[NOW] - V[LANDS] - (j < 0 ? 0 : v.late + v.at[j]) + 1e-6;
      if (V[LOOP] > 0) g -= Math.floor(g / V[LOOP]) * V[LOOP];
      if (!(g >= 0 && g < V[TICK])) continue;
      if (j >= 0 && o.audio && v.sound) { PLAY.gain = v.gain[j]; PLAY.pitch = v.pitch[j]; o.audio.play(v.sound, PLAY); }
      if (j > 0 || !bus || (j === 0 && arc)) continue;                 // (an arc is no thunder)
      const p = kit.plane;
      landed(k, row);
      FACT.x = FOOT[0] + (p ? p.off[0] : 0); FACT.y = FOOT[1] + (p ? p.off[1] : 0); FACT.arc = arc; FACT.sheet = find(k, row).sheet;
      FACT.distance = v.away; FACT.gain = v.gain[0] ?? 0; FACT.pitch = v.pitch[0] ?? 1;
      bus.emit(j < 0 ? 'lightning' : 'thunder', FACT);
    }
  };

  const field = fieldOf((x, y, t, out) => {
    out[0] = out[1] = 0;
    for (let g = 0; g < nRing * 3; g += 3) {
      const age = t - RING[g + 2], dx = x - RING[g], dy = y - RING[g + 1], d = Math.sqrt(dx * dx + dy * dy), e = 1 - Math.abs(d - kSpeed * age) / kWide;
      if (e <= 0 || !(age >= 0) || age > kLife) continue;
      const m = (kAmp * e * e * (3 - 2 * e) * Math.exp(-kDecay * age)) / Math.max(1, d);
      out[0] += dx * m; out[1] += dy * m;
    }
  });

  // ---- drawing --------------------------------------------------------------------------------------------------

  const z = o.z ?? Z.ACTOR + 0.01, sty = (/** @type {'alpha' | 'add'} */ blend, /** @type {number} */ gain, /** @type {string | null} */ ramp = null) => ({ ...FX_OFF, blend, gain, z, ramp });
  /** the channel at its brightest (over 1: the bloom takes it) · everything else in the ramp's own colours · the glow, held to
   *  `ramp` · its outermost ring, so faint that what is behind keeps its hue */
  const S_CORE = sty('alpha', 1.6), S_LINE = sty('alpha', 1), S_GLOW = sty('add', 1, o.ramp ?? null), S_WIDE = sty('add', 1);
  /** the landing mark on what `on` names: moved with the bolt's plane, tested against that range and not at its depth */
  const S_LAND = { ...S_LINE, z: 0, on: o.on ?? null }, GROUND = o.on ? createOffsetFx() : null;
  const VEIL = { levels: 3, cell: [S.len(34), S.len(13)], grain: 0.85, edge: 0.9, dither: 0.2, parallax: 1, seed: 0 };
  const V1 = 0.14 * (Q ? 2 * (Q.gain ?? 0.5) : 0), V2 = V1 * 2, V3 = V1 * 3;

  /** segment g, `w` px thick across its run */
  function stroke(/** @type {any} */ fx, /** @type {Int32Array} */ A, /** @type {number} */ g, /** @type {number} */ w, /** @type {number} */ color) {
    const x0 = A[g], y0 = A[g + 1], x1 = A[g + 2], y1 = A[g + 3], tall = Math.abs(y1 - y0) >= Math.abs(x1 - x0);
    for (let i = -((w - 1) >> 1); i <= w >> 1; i++) if (tall) fx.line(x0 + i, y0, x1 + i, y1, 1, color); else fx.line(x0, y0 + i, x1, y1 + i, 1, color);
  }
  /** the glow within radius j of a channel at level c, in runs of equal rows */
  function aura(/** @type {any} */ fx, /** @type {any} */ q, /** @type {0 | 1 | 2} */ j, /** @type {number} */ color, /** @type {number} */ c) {
    const H = q.halo, n = q.hn, a = j * 2, b = a + 1, alpha = AIR[j][c];
    for (let i = 0, e = 0; i < n; i = e) {
      const l = H[i * 6 + a], r = H[i * 6 + b];
      for (e = i + 1; e < n && H[e * 6 + a] === l && H[e * 6 + b] === r;) e++;
      if (r < l) continue;
      if (q.tall) fx.rect(l, q.h0 + i, r - l + 1, e - i, color, alpha); else fx.rect(q.h0 + i, l, e - i, r - l + 1, color, alpha);
    }
  }
  /** the leader: thin and dim, brightest at the tips that grow; `front` px from the root are there */
  function leader(/** @type {any} */ fx, /** @type {any} */ q, /** @type {number} */ front) {
    const A = q.seg;
    fx.style(S_LINE);
    for (let i = q.n - 1; i >= 0; i--) {
      const g = i * G, tip = A[g + G_D1] > front - TIP;
      if (A[g + G_D0] < front && A[g + G_GEN] < 2) stroke(fx, A, g, 1, A[g + G_GEN] === 0 ? (tip ? HOT : GLOW) : tip ? GLOW : DIM);
    }
  }
  /** the channel at level c, `more` px wider than its core on either side */
  function channel(/** @type {any} */ fx, /** @type {any} */ q, /** @type {number} */ c, /** @type {number} */ more, /** @type {number} */ color) {
    const A = q.seg, w0 = (c >= 7 ? width : c >= 5 ? thin : 1) + more * 2, w1 = (c >= 5 ? thin : 1) + more * 2, half = q.len * 0.5, taper = o.taper ?? (q.arc ? 0 : 1);
    let was = true;
    for (let i = 0; i < q.trunk; i++) {
      const g = i * G, near = A[g + G_D0], w = taper > 0 && c >= 5 ? Math.max(1, Math.round((c >= 7 ? width : thin) * (1 + taper * (0.45 - 0.95 * near / q.len)))) + more * 2 : near < half ? w0 : w1, tall = Math.abs(A[g + 3] - A[g + 1]) >= Math.abs(A[g + 2] - A[g]);
      if (c <= 2 && A[g + G_H] > (c === 2 ? 170 : 90)) continue;      // it breaks into beads
      stroke(fx, A, g, w, color);
      if (w > 1 && i > 0 && tall !== was) fx.rect(A[g] - ((w - 1) >> 1), A[g + 1] - ((w - 1) >> 1), w, w, color);
      was = tall;
    }
  }
  /** the bolt: channel level c, fork level f, eighths */
  function bolt(/** @type {any} */ fx, /** @type {any} */ q, /** @type {number} */ c, /** @type {number} */ f) {
    const A = q.seg;
    if (air > 0 && c > 2) {
      if (RINGS[2][c] > 0) { fx.style(S_WIDE); aura(fx, q, 2, GLOW, c); }
      fx.style(S_GLOW);
      if (RINGS[1][c] > 0) aura(fx, q, 1, GLOW, c);
      if (RINGS[0][c] > 0) aura(fx, q, 0, c >= 5 ? HOT : GLOW, c);
    }
    fx.style(S_LINE);
    // forks: a step down the ramp toward the tip, and one more for every two eighths they have cooled
    for (let i = q.n - 1; i >= q.trunk; i--) {
      const g = i * G, s = A[g + G_Q], t = (A[g + G_GEN] === 1 ? (s < NEAR ? 0 : s < FAR ? 1 : 2) : s < 128 ? 1 : 2) + ((8 - f) >> 1);
      if (f > 0 && t < 4) stroke(fx, A, g, f >= 5 && s < NEAR && A[g + G_GEN] === 1 ? stem : 1, t === 0 ? CORE : t === 1 ? HOT : t === 2 ? GLOW : DIM);
    }
    if (edge > 0 && c >= 3) channel(fx, q, c, edge, c >= 5 ? GLOW : DIM);
    if (c >= 5) fx.style(S_CORE);
    channel(fx, q, c, 0, c >= 5 ? CORE : c >= 3 ? HOT : c === 2 ? GLOW : DIM);
  }
  /** row r of E is done: let go of the things it hung on */
  const free = (/** @type {number} */ r) => { E.fill(NaN, r, r + ES); ENDS[r / ES].from = ENDS[r / ES].to = null; };

  /** what a mark at the landing is told (one object: read it, do not keep it) */
  const HIT = /** @type {Hit} */ ({ x: 0, y: 0, age: 0, level: 0, nx: 0, ny: -1, dx: 0, dy: 1, i: 0, colors: TONE });
  /** a flash along the surface and sparks thrown out of it that fall down the screen */
  const sparks = (/** @type {any} */ fx, /** @type {Hit} */ hit) => {
    const { x, y, nx, ny } = hit, t = Math.round(hit.age * HZ), c = hit.level * 8;
    if (c >= 6) fx.rect(ny ? x - foot : x + nx, ny ? y + ny : y - foot, ny ? foot * 2 + 1 : 1, ny ? 1 : foot * 2 + 1, CORE);
    if (c >= 3) fx.rect(ny ? x - foot * 2 : x, ny ? y : y - foot * 2, ny ? foot * 4 + 1 : 1, ny ? 1 : foot * 4 + 1, HOT);
    for (let i = 0; i < 11; i++) {
      const s = t / HZ, along = (hash2(i, 51, hit.i) * 2 - 1) * 95 * S.k * s, off = (50 + 120 * hash2(i, 52, hit.i)) * S.k, fall = 230 * S.k * s * s;
      const dx = ny ? along : nx * off * s, dy = ny ? ny * off * s + fall : along + fall;
      if (t < 14 + i * 2 && (ny ? dy * ny : dx * nx) > 0) fx.rect(Math.round(x + nx + dx), Math.round(y + ny + dy), 1, 1, t < 8 ? CORE : t < 18 ? HOT : GLOW);
    }
  };
  /** broken dashes on the water, thinning away from the foot; a new pattern every other step */
  const dashes = (/** @type {any} */ fx, /** @type {Hit} */ hit) => {
    const { x, y } = hit, t = Math.round(hit.age * HZ), c = hit.level * 8;
    for (let j = 0; j < 10 && c > 0; j++) for (let i = 0; i < 3; i++) {
      const h = hash2(j * 3 + i, 41 + (t >> 2), hit.i), w = 1 - j / 11, dx = Math.round((hash2(j * 3 + i, 71 + (t >> 2), hit.i) * 2 - 1) * spray * w);
      if (h * 8 < c) fx.rect(x + dx - (foot >> 1), y + j + ((j * j) >> 4), Math.max(2, Math.round((2 + h * 9) * w * S.k)), 1, c > 5 && Math.abs(dx) < spray * 0.4 ? CORE : c > 2 ? HOT : GLOW);
    }
  };
  /** the marks a strike can leave, by name: `land` takes one of these or a function of the same form */
  const LANDINGS = /** @type {Record<string, ((fx: any, hit: Hit) => void) | null>} */ ({ sparks, water: dashes, none: null });
  const land = o.land ?? (back ? 'none' : 'sparks'), mark = typeof land === 'function' ? land : LANDINGS[land];
  if (mark === undefined) throw new Error(`createLightning: land "${land}" is none of ${Object.keys(LANDINGS).join(', ')}, and no function (fx, hit) => {}`);

  const kit = {
    kind: 'lightning', bounds: new Float32Array([-Infinity, -Infinity, Infinity, Infinity]), count: 1, reactive: false, stat: new Float32Array(2),
    /** (the frame's light, the air and the thunder do not wait for the camera) */ always: true,
    areas, important: true, plane: /** @type {import('../live/core.js').Plane | null} */ (null),
    /** the LightEnv to render with: `env`, lifted while a strike is on (null without `env`). One object for good */
    env: SRC ? LIT : null,
    /** the ring of air as a Field (live/field.js) */ field,
    /** every 0xRRGGBB it draws, light to dark: for the scene's palette */ tones: TONE.slice(),
    /** 0 … 1: how far the frame is lifted now */
    get level() { return V[LEVEL]; },
    /** strikes on screen now */
    get showing() { return nShow; },
    get lit() { return nLit > 0; },
    get casts() { return !(kit.plane && kit.plane.behind); },
    /** Scene time, s: setting it shows that moment (for a page without a life manager; update() does it from ctx) */
    get time() { return V[NOW]; },
    set time(t) { V[NOW] = V[LOOP] > 0 ? t - Math.floor(t / V[LOOP]) * V[LOOP] : t; evaluate(); field.time = V[NOW]; },

    /**
     * Strike now: the leader starts at this tick, it lands 6 ticks later. Returns nothing; needs no schedule (every: 0).
     * @param {Bolt} [s] from, to: as the options (default: theirs). A place is copied, a thing { x, y } or a kit with `pos` is
     *   followed. hold: s more that it burns (0; Infinity: until reset()), an arc in ever new shapes, a strike in its own. arc:
     *   false: a strike from the sky although it has a `from`
     */
    strike(s = {}) {
      STRIKE_OPTIONS(s);
      // its number is the tick it was asked at: the next loop asks at the same tick and gets the same bolt. A free row, else
      // the one that is nearest its end
      const at = V[NOW] + LEAD_S, q = /** @type {any} */ ({ arc: false }), T = V[LOOP];
      let r = 0, n = Math.round(V[NOW] * HZ) * EV;
      for (let i = 0; i < EV * ES; i += ES) { if (E[i] === at) n++; if (E[r] === E[r] && !(E[i + E_LEFT] >= E[r + E_LEFT])) r = i; }
      // a place is copied, a thing is followed
      aim(q, -1 - n, s.from ?? from, s.to ?? o.to);
      const a = s.from ?? from, b = s.to ?? o.to;
      ENDS[r / ES].from = thing(a) ? a : [q.x0, q.y0]; ENDS[r / ES].to = thing(b) ? b : [q.x1, q.y1];
      for (const p of [...slots, GHOST]) if (p.key === -1 - n) p.key = NaN;            // (a bolt of that number, a loop ago)
      E[r] = at; E[r + E_HELD] = stays(s.hold); E[r + E_NO] = n; E[r + E_ARC] = isArc(s) ? 1 : 0; E[r + E_X] = NaN;
      E[r + E_LEFT] = GONE + LEAD_S + E[r + E_HELD] / HZ;
      if (T > 0) E[r + E_LEFT] = Math.min(E[r + E_LEFT], T);
      evaluate();
    },

    /** The times strikes land, s: of one loop, of the list `at`, or of the first `seconds` of a film. @param {number} [seconds] @returns {number[]} */
    times(seconds) { return landings(seconds); },
    /**
     * The sound as cues of a score (audio/score.js): a loop, or a film of `seconds`. Use it INSTEAD of `audio`.
     * @param {{ seconds?: number, gain?: number }} [c] gain: × its own (1)
     */
    cues(c = {}) {
      CUES_OPTIONS(c);
      return [SKY, ARC].flatMap((v) => {
        const at = landings(c.seconds, v === ARC);
        return at.length && v.sound ? v.at.map((d, j) => ({ at: at.map((t) => t + v.late + d), play: v.sound, gain: v.gain[j] * (c.gain ?? 1), pitch: v.pitch[j] })) : [];
      });
    },
    /** What a painted sky's colours become at the three levels of the flash (× sky.gain): for the scene's palette.
     *  @param {ArrayLike<number>} colors 0xRRGGBB @returns {number[]} */
    flashed(colors) { return LEVELS.flatMap((l) => Array.from(colors, (c) => linearToHex(/** @type {any} */ (hexToLinear(c, 1 + (GLARE * strength * l) / 8))))); },

    /** (life.add) @param {LiveCtx} ctx */
    attach(ctx) {
      ground = ctx.collider; V[VW] = ctx.v[CVW]; V[VH] = ctx.v[CVH];
      retime(ctx.v[CLOOP] || (o.loop ?? 0)); kit.time = ctx.v[CT];
    },
    /** @param {number} step s @param {LiveCtx} ctx */
    update(step, ctx) {
      const T = ctx.v[CLOOP] || (o.loop ?? 0);
      if (T !== V[LOOP]) retime(T);
      V[VW] = ctx.v[CVW]; V[VH] = ctx.v[CVH]; ground = ctx.collider;
      for (let r = 0; r < EV * ES; r += ES) if (E[r] === E[r] && (E[r + E_LEFT] -= step) < 1e-6) free(r);
      V[NOW] = T > 0 ? ctx.v[CT] - Math.floor(ctx.v[CT] / T) * T : ctx.v[CT];
      evaluate();
      if (step > 0) { V[TICK] = step; bus = ctx.events; each(tell); }
      field.update(step, ctx);
    },
    /** Take `env` over again. The fields a flash lifts and the blocks bolt.env shares follow their source every tick by
     *  themselves; after any other change to it in play (env.dark, a blendEnv into it) call this. */
    follow() { graft(); relight(); },

    /** @param {any} fx */
    drawFx(fx) {
      if (areas && kit.plane && kit.plane.behind) for (let i = 0; i < nEmber; i++) {
        VEIL.parallax = kit.plane.px; VEIL.seed = EMBER[i * 3 + 2]; fx.style(S_GLOW); fx.veilStyle(VEIL);
        fx.veil(EMBER[i * 3], EMBER[i * 3 + 1], cw >> 1, ch >> 1, GLOW, areas[2 + i].level > 0.25 ? V2 : V1);
      }
      for (let i = 0; i < nShow; i++) {
        const q = slots[SHOW[i * 4]], a = SHOW[i * 4 + 1], e = SHOW[i * 4 + 2], roll = SHOW[i * 4 + 3], b = a - LEAD, at = q.way * LEN + e;
        const p = kit.plane, lv = areas && i < 2 ? Math.round(areas[i].level * 8) : 0;
        if (p && p.behind && lv > 0) {
          // the cloud round the root, lit from inside: broken by noise in the plane's own px
          VEIL.parallax = p.px; VEIL.seed = q.seed & 1023;
          fx.style(S_GLOW); fx.veilStyle(VEIL);
          fx.veil(q.x0, q.y0, cw >> 1, ch >> 1, GLOW, lv > 5 ? V3 : lv > 2 ? V2 : V1);
        }
        if (q.sheet) continue;
        if (q.roll !== roll) shape(q, roll);
        if (b < 0) { leader(fx, q, (q.len * ((a >> 1) + 1)) / 3.2); continue; }
        // held, the channel flickers: an arc fast, a strike hardly
        const c = e >= 0 ? CHANNEL[at] : q.arc ? 6 + ((b >> 1) % 3) : 6 + ((b >> 2) & 1), f = e >= 0 ? FORKS[at] : q.arc ? 5 + ((b >> 2) & 1) * 2 : 6;
        if (c > 0) bolt(fx, q, c, f);
        if (mark) {
          const dx = q.x1 - q.x0, dy = q.y1 - q.y0, l = dist(dx, dy) || 1;
          HIT.x = q.x1; HIT.y = q.y1; HIT.age = b / HZ; HIT.level = c / 8; HIT.nx = OX[q.out]; HIT.ny = OY[q.out]; HIT.dx = dx / l; HIT.dy = dy / l; HIT.i = q.seed;
          if (GROUND) { const near = p && fx.target; mark(GROUND.bind(near || fx, near ? p.off[0] : 0, near ? p.off[1] : 0).style(S_LAND), HIT); fx.resetStyle(); }
          else { fx.style(S_LINE); mark(fx, HIT); if (mark === o.land) fx.resetStyle(); }
        }
      }
      fx.style(FX_OFF);
    },

    /** The light where it lands (play plane only; gi 0). @param {any} r @returns {number} lights submitted */
    lights(r) {
      if (!kit.casts) return 0;
      for (let i = 0; i < nLit; i++) r.addLight(LAMPS[i]);
      return nLit;
    },

    /** Forget the strikes asked for, back to t = 0. */
    reset() { for (let r = 0; r < EV * ES; r += ES) free(r); for (const q of slots) q.key = NaN; GHOST.key = NaN; field.reset(); kit.time = 0; },
  };
  if (own) { const p = /** @type {any} */ (from), t = thing(p); onPlane(kit, own, t ? thingX(t) : p[0], t ? thingY(t) : p[p.length > 2 ? 2 : 1]); }
  retime(o.loop ?? 0);
  kit.time = 0;
  return kit;
}
