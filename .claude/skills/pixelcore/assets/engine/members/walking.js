// @ts-check
// members/walking — a way of members.js: ON A GROUND, A PATH OR A NET OF WAYS, each with something to do: they walk, run, skate, stand, talk in pairs, sit,
// cheer, halt on the way, and take up a mood when something happens (members/moods.js). A street, a queue, an ant hill, traffic, a herd of sheep on a track.
//
//   life.add(createMembers({ go: walking({ on: { y: 212, depth: 6 } }), count: 60, colors: COATS }));                      // a street
//   life.add(createMembers({ go: walking({ on: { path: POND, width: 40, tilt: 0.4 }, mix: { skate: 1 } }), count: 30 }));  // a rink
//   life.add(createMembers({ go: walking({ on: { net: NEST, width: 12, trips: [{ from: 'hole', to: 'store', load: 'leaf' }] } }), look: tinySprite({ … }), count: 3000 }));
//   createMembers({ go: [walking({ on: ROAD, look: CART, count: 6 }), walking({ on: PATHWAY })], count: 40, … })      // one kit, sorted among each other
//
// walking({ ... })
//   on       where: a row of the ground { y, x, depth, seats, … }, a path { path, width, files, tilt, … }, a net of ways { net, trips, … }
//            (members/net.js); or just the number y
//     y        the ground row: a number, y(x), or a ground (core/plugs.js), read once · x [from, to] (20 px past the frame)
//     depth 0  px of floor behind y they spread over, drawn back to front · seats [[x, y, 1, turn?], …] y = the top of the seat, turn 0 looks right,
//              Math.PI left (else either); without seats they sit on the ground
//     path     points [[x, y], …] it runs through (first = last: a ring), or what createPath() made · width 0  px across it they spread over
//     files 0  they walk in so many files, not spread at random · tilt 1  a path on a floor seen at a slant: the share of its depth left
//     scale 1  their size; [far, near]: by the row they stand on, from the top of the lane to its bottom
//     stands   true: each is sorted into the picture by its own row (batch.pinZ; z is the floor's)
//     ends     'wrap' (out at one end, others in at the other: hide the ends) or 'turn' (back again) · twoWay false: nobody goes back (a ring's default)
//   mix      { walk .6, idle .2, chat .1, sit .1 } shares; also run, skate, cheer (of a sprite: all walk)
//   speed 1  x a natural pace: a walk covers .9 of their height a second, a run 2.4, a skater 2.8; a sprite has its own
//   watch    [x, y] those who stand look at. Up the picture = they show their backs
//   mood     what those who stand or sit do all day, a row (members/moods.js). Without one: small things, by a script
//   cheer    { hands: .3, beat: s }: those who `cheer` keep time (a concert); else each goes at a pace of its own
//   has      { kids: 0, the share with a child by the hand · lamp: the share that carries one, or { share .1, color, emis 210, hold: 'hold' | 'wave',
//            lights 0: so many light the scene, radius 34, intensity .5 } · loads { sack: 0xd8c8a0 }: what they carry through a net, a block in the hand }
//   floor    { shade: { width .32, alpha .36, from: [x, y], length .9, slant, color }: under their feet, or away from a lamp · mirror: { alpha .5, tint,
//            reach 1, gap .2, fade .6, jitter 0 }: ice, a wet floor }; both need life.drawFx and the play band
//   count, look, colors, size, rules, z, plane   of these alone, where createMembers says something else (count: the rest is shared out by length)
// rules        { apart: 5 px to the one ahead (in play; on a net 0) · vary .14 how far their paces differ; 0: one pace, with files a column in step · halts
//              stops on the way: 0 never, or { every: px, secs, turn: s at the ends }, each a number or [least, most] }
// look         a small figure by default (anim/tiny.js, 4 - 16 px, `colors` its outfits), a sprite (its pace, its load), createStamps(…) of 14 - 50 px, or (b, m) => …:
//              m.size px high, m.colors, m.from what it does (Doing), fit for drawTiny, which sets m.from.hand
// size         [9, 12] px high, of stamps [28, 33]
//
// THE KIT ALSO HAS gather, scatter, release, stir, cheer (their comments), members (STRIDE floats for each) · planes · lit.
// IN A LOOP nobody walks 640 px in 12 s: some look alike, spaced so that after T each stands where the next one stood; who fits in none paces a stretch there
// and back. A loop cannot gather, scatter or reroute: core/stitch.js does.
// LIMITS. A sit or a turn is a change of pose, not an animation. Allocates when added, in reset, and when a way of a net opens or shuts.

import { hash2, makeRng } from '../core/rng.js';
import { frameScale } from '../core/scale.js';
import { hexToLinear } from '../core/math.js';
import { takenBy, takes, wordOf } from '../core/options.js';
import { createTouches } from '../core/plugs.js';
import { makeStyle } from '../gfx/batch.js';
import { Z, zToByte } from '../gfx/depth.js';
import { drawTiny } from '../anim/tiny.js';
import { ARM, AWAY, BUSY, CAUSE, CHEERING, COME, C_MOOD, C_NO, C_X, C_Y, HAS_KID, KNEES, LEFT, MOVE, MX, MY, NOW, RISE, SHOWS, SIDE, SINCE, SITS, SPAN, STANCE, STANDS, STARTS, SWING, WALKS, ONE, current, dice as toss, doing, gesture as gestureOf, joins, reached, readMood, setCause } from './moods.js';
import { P2, curveThrough, lineFrom, placeOn, straight, trackOf } from '../path/shared.js';
import { createPlane, planeAt, CT, CCAMX, CCAMY, CVW, CVH, CLOOP, DSTRIDE, D_IMPACT } from '../live/core.js';
import { airOf } from './flock.js';
import { castOf, isStamps, isSprite, lookOver, newMember, setsOf } from './look.js';
import {
  BITS, CAME, CHAT, CHEER, CLOCK, EASE, errandsOf, FACE, G_AWAIT, G_FLEE, G_GATHER, G_NONE, G_SEAT, G_TALK, gcd, RAISED, HT, HURRY, IDLE, INTO, J_AWAY, J_DIR, J_FACE, J_GK,
  J_GRP, J_GX, J_HOME, J_KID, J_KIN, J_LAMP, J_LOOKS, J_NEXT, J_OFF, J_OUT, J_ROLE, J_ROLL, J_SEAT, J_SEG, J_ST, J_TOLD, J_TR, J_TRIP, J_WAS, JN, K_CYC, K_FROM, K_GAP, K_LAP,
  K_LAT, K_LEN, K_N, K_PH, K_RATE, K_S, K_V, KN, LANE, lapsOf, LEVEL, LOAD, LOOK, MOVED, checkNet, ONE_WAY, onNet, OUT, PHASE, post, RESTS, RING, roomFor, roomiest, RUN, S_BEEN,
  S_CLK, S_FEAR, S_GO, S_KID, S_LAT, S_NOW, S_OX, S_OY, S_P, S_RUN, S_T, S_V, S_WX, S_WY, send, SIT, SKATE, SW, STATE, STATES, STOOD, STOPS, STRIDE, TICK, TIME, TURN, U,
  V_SHIFT, WALK, wayOf, X, Y,
} from './net.js';
export { STATES, STRIDE } from './net.js';

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx @typedef {import('../live/core.js').Plane} Plane
 * @typedef {import('../path/shared.js').Track} Track @typedef {import('../pathNet.js').PathNet} PathNet @typedef {import('./moods.js').MoodRow} MoodRow @typedef {import('./moods.js').Cause} Cause
 * @typedef {import('./net.js').Road} Road @typedef {'walk'|'run'|'skate'|'idle'|'chat'|'sit'|'cheer'} State
 * @typedef {{ i: number, state: State, phase: number, beat: number, facing: number, heading: number, frame: number,
 *   view: 'side'|'front'|'back', arm: 'down'|'point'|'hold'|'fold'|'wave'|'up'|'clap'|'hips'|'wide'|'cover'|'lift', dip: number, seat: number,
 *   load: string, hand: Int32Array, pose: 'walk'|'run'|'skate'|'sit', walk: number, light: number, lift: number, wag: number, aim: number, rise: number,
 *   stance: number, kid: any, kidArm: 'down'|'up', kidRise: number, head: number, breath: number, shift: number }} Doing
 *   what one of them is doing (m.from of a look), as drawTiny takes it (y is always the ground row, also while it is `rise` px over it), and: i its
 *   number (its row in `members`) · state · heading 0–7 · frame of its steps, 0–3 · load: the name of what it carries, '' = nothing ·
 *   beat: beats so far (`cheer`), whole ones per loop · for stamps also head −1..1, breath, shift (createStamps' draw)
 * @typedef {{ tr: Track, mode: number, trip: number, share: number }} Way   a track, how it ends, the trip it is for */

const OPTIONS = takes('walking', 'on mix speed watch mood cheer has floor count look colors size rules z plane');
const ROW = takes('walking: on', 'y x depth seats path width files tilt scale stands ends twoWay'), HALTS = takes('walking: halts', 'every secs turn loop'), RULES = takes('walking: rules', 'apart vary halts'), HAS = takes('walking: has', 'kids lamp loads');
const LAMP = takes('walking: has.lamp', 'share color emis hold:hold|wave lights radius intensity'), FLOOR = takes('walking: floor', 'shade mirror'), SHADE = takes('walking: floor.shade', 'width alpha from length slant color'), MIRROR = takes('walking: floor.mirror', 'alpha tint reach gap fade jitter'), BEATS = takes('walking: cheer', 'hands beat');

// gesture bits. All: arm 0–2 · hidden 6 · who sits: seat px 7–11, who does not: px over the ground 7–10, the arm's fourth bit 11 · lift 12–14
// tiny people: view 3–4 · dip 5 · feet apart 15 · their child hops 16, has its arms up 18 · points upwards 17
// stamps: dip 3–5 · head 15–17 · heading 18–20 · breath 21 · shift 22–23 (whole in a float)
const ARMS = /** @type {const} */ (['down', 'point', 'hold', 'fold', 'wave', 'up', 'clap', 'pockets', 'hips', 'wide', 'cover', 'lift']), VIEWS = /** @type {const} */ (['side', 'front', 'back']);
const A_POINT = 1, A_HOLD = 2, A_FOLD = 3, A_WAVE = 4, A_UP = 5, A_CLAP = 6, A_POCKETS = 7, A_WIDE = 9, A_LIFT = 11, DIP = 32, HIDDEN = 64, S_SHIFT = 7, HIGH = 11;
const LIFT = 12, HEADS = 15, WAY = 18, BREATH = 21, WEIGHT = 22, UPRIGHT = (3 << 15) | (1 << 22), APART = 1 << 15, KID_HOPS = 1 << 16, AIMS = 1 << 17, KID_WAVES = 1 << 18;
const POSES = /** @type {const} */ (['walk', 'run', 'skate', 'walk', 'walk', 'sit', 'walk']);
/** headings of two who talk: across the picture, half to us, half away; the one who looks right, the one who looks left */
const TURNED = [0, 1, 7, 4, 3, 5];
/** natural pace, heights per second, and px per step cycle in heights: walk, run, skate */
const PACE = [0.9, 2.4, 2.8], CYCLE = [0.95, 1.5, 3.2];

/** live: causes they keep in mind at once; the next one takes the place of the oldest */
const RINGS = 16;

/** [from, width] of a range or a number (rounded: 0.3 − 0.1 is not 0.2) @param {any} v */
const spread = (v) => (typeof v === 'number' ? [v, 0] : [v[0], Math.round((v[1] - v[0]) * 1e9) / 1e9]);

/** how those with legs of their own (no sprite) stop on their way where nobody says: on a net, and on a row or a path in a loop */
const HABITS = { net: { every: [30, 160], secs: [0.08, 0.28], loop: { n: 2, secs: [0.1, 0.3] } }, row: { loop: { n: [0.45, 0.7], secs: [1.6, 4.6] } } };
/** `halts` made ready. n: stops per lap of a loop (−1: as many as `every` gives, a list: the odds) · lap: how long those are · turn null: RESTS @param {any} h */
const habitsOf = (h) => {
  const every = h && h.every ? spread(h.every) : null, secs = spread(h?.secs ?? 1), lp = h?.loop;
  return { every, secs, n: lp?.n ?? (every ? -1 : 0), lap: lp?.secs === undefined ? secs : spread(lp.secs), turn: h?.turn === undefined ? null : spread(h.turn) };
};

/** an outfit for whoever has none */
const PLAIN = [{ skin: 0x909090, hair: 0x2c2c2c, top: 0x6c6c6c, topLit: 0x909090, legs: 0x4a4a4a }];
/** the errands of those who are on no net */
const NOWHERE = { trips: [], next: [], togo: [], even: null };

/** the sprites of a lane, each in each set of colours @param {any[]} kinds @param {any} colors */
const castSprites = (kinds, colors) => kinds.flatMap((s) => setsOf(s, colors).map((c) => (c ? s.tint(c) : s)));

/** the px of a row of it */
const LENGTHS = 'on on.y on.x on.depth on.width on.path.*.0 on.path.*.1 on.seats.*.0 on.seats.*.1 watch size rules.apart rules.halts.every has.lamp.radius floor.shade.from'.split(' ');
/** a ground of a row that is a function of x: x grows with the frame as its y does @param {any} row @param {number} k */
const across = (row, k) => (typeof row.on?.y === 'function' ? { ...row, on: { ...row.on, y: (/** @type {number} */ x) => row.on.y(x / k) } } : row);
/** On a ground, a path or a net (the header).
 * @param {{ on: any, mix?: Partial<Record<State, number>>, speed?: number, watch?: ArrayLike<number>, mood?: MoodRow, cheer?: { hands?: number, beat?: number },
 *   has?: { kids?: number, lamp?: number | Record<string, any>, loads?: Record<string, number | null> }, floor?: { shade?: Record<string, any>, mirror?: Record<string, any> },
 *   count?: number, look?: any, colors?: ArrayLike<any>, size?: ArrayLike<number> | number, rules?: Record<string, any>, z?: number | ((x: number, y: number) => number),
 *   plane?: import('../live/core.js').PlaneOpts | Plane }} o */
export const walking = (o) => ({ ...o, many: true, lengths: LENGTHS, across, make: walk });

const STIR_OPTIONS = takes('walking.stir', 'at every speed secs share reach late');

/** @param {any} hs one for each lane, or the one @param {import('../members.js').Common} q */
function walk(hs, q) {
  const UK = q.UK, seed = q.seed;
  if (Object.keys(q.emis).some((k) => k !== 'base')) throw new Error('walking: emis is one number: they glow all the time');
  const lanes = [hs].flat().map(compile), planes = [...new Set(lanes.flatMap((l) => (l.plane ? [l.plane] : [])))];
  if (q.plane && planes.length) throw new Error('walking: give createMembers a plane, or its lanes, not both');

  // what happens to them, and how they take it (moods.js). A gesture may name an arm of the stamps' own as well
  const armNames = [...ARMS];
  /** the causes there is a time for (stir with `at`), and what is needed of each when it is due @type {Cause[]} */ const schedule = [];
  /** @type {{ mood: number, far: number }[]} */ const due = [];
  /** the moods made ready, each once @type {import('./moods.js').Mood[]} */ const moods = [];
  /** @type {Map<string, number>} */ const known = new Map();
  const numberOf = (/** @type {MoodRow} */ m) => {
    const key = JSON.stringify(m) ?? ''; let n = known.get(key);
    if (n !== undefined) return n;
    for (const a of m?.acts ?? []) if (a.arm && !armNames.includes(/** @type {any} */ (a.arm)) && armNames.length < 16 && lanes.some((l) => l.bank?.arms?.includes(a.arm))) armNames.push(/** @type {any} */ (a.arm));
    moods.push(readMood(m, armNames)); known.set(key, n = moods.length - 1);
    for (const l of lanes) if (l.bank) l.arms = armsOf(l.bank);
    return n;
  };
  /** px from where it happens to whoever is farthest from there @param {Cause} c */
  const farthest = (c) => 60 + Math.max(...lanes.map(({ box: b }) => Math.hypot(Math.max(Math.abs(c.x - b[0]), Math.abs(c.x - b[2])), Math.max(Math.abs(c.y - b[1]), Math.abs(c.y - b[3])))));
  /** what stamps make of the arms they do not know @param {any} bank */
  const armsOf = (bank) => armNames.map((n) => (bank.arms && !bank.arms.includes(n) ? { wide: 'up', cover: 'up', lift: 'up', hips: 'pockets' }[/** @type {string} */ (n)] ?? 'down' : n));
  const CHEERS = moods[numberOf(CHEERING)];
  for (const l of lanes) if (l.says) l.mood = moods[numberOf(l.says)];
  for (const l of lanes) if (l.bank) l.arms = armsOf(l.bank);
  /** one colour of a ramp (dark to light): its middle @param {any} c */
  const plainOf = (c) => (typeof c === 'number' ? c : c ? c[c.length >> 1] : undefined);
  /** the looks of the stamps for drawTiny: a child under 12 px */
  for (const l of lanes) if (l.bank && l.kids > 0) l.tints = l.looks.map((/** @type {any} */ c) => ({ skin: plainOf(c.skin), hair: plainOf(c.hair) ?? 0x2a1c1c, top: plainOf(c.over ?? c.top), legs: plainOf(c.legs) ?? 0x2a2a36 }));

  /** One lane: where it is, who is on it. @param {any} h */
  function compile(h) {
    OPTIONS(h);
    const L = typeof h.on === 'number' || typeof h.on === 'function' || typeof h.on?.surfaceY === 'function' ? { y: h.on } : h.on ?? {}, has = h.has ?? {}, floor = h.floor ?? {}, rules = { ...q.rules, ...h.rules };
    (L.net ? checkNet : ROW)(L); RULES(rules); HAS(has); FLOOR(floor);
    if (floor.shade) SHADE(floor.shade);
    if (floor.mirror) MIRROR(floor.mirror);
    const look = h.look === undefined ? q.look : lookOver(q.look, h.look), kinds = [look.draw ?? look.body ?? look.poses].flat(), colors = h.colors ?? q.colors;
    const plane = h.plane ? createPlane(h.plane) : null, net = L.net ?? null, z = h.z ?? q.z ?? Z.ACTOR;
    // what draws them: a sprite, stamps, the small figure, or what else can draw itself
    if (kinds.length > 1 && kinds.some(isStamps)) throw new Error('walking: createStamps(…) is a look alone (it has several): give it to one walking() of a list');
    const bank = isStamps(kinds[0]) ? kinds[0] : null, draw = !kinds[0] || bank || kinds.every(isSprite) ? null : castOf(look, typeof kinds[0] === 'function' ? colors ?? PLAIN : colors).flat(2);
    const sprite = draw ? look.gait ?? null : bank ? null : kinds[0] ?? null, looks = draw ?? (bank ? bank.looks : sprite ? castSprites(kinds, colors) : colors ?? PLAIN);
    const [h0, h1] = [h.size ?? q.size ?? (bank ? [28 * UK, 33 * UK] : [Math.max(8, 9 * UK), Math.max(10, 12 * UK)])].map((v) => (typeof v === 'number' ? [v, v] : v))[0];
    const sc = L.scale ?? 1, tilt = L.tilt ?? 1, ends = wordOf('walking: ends', L.ends ?? 'wrap', ['wrap', 'turn']);
    // `twoWay: false` is a promise that nobody goes back (a ring is only one way round by default)
    const oneWay = L.twoWay === false, vary = Math.max(0, rules.vary ?? 0.14), files = Math.max(0, Math.round(L.files ?? 0));
    // where it stops: the word of the lane, else the sprite's or those of legs (in step nobody stops unasked); one row, or one by the kind of lane
    const said = rules.halts, habit = /** @type {any} */ (said !== undefined ? said || { turn: 0 } : !vary ? null : sprite ? sprite.halts : HABITS);
    const halts = habit && (habit.net || habit.row) ? habit[net ? 'net' : 'row'] ?? null : habit;
    if (halts) HALTS(halts);
    /** @type {Way[]} */ let ways = [];
    if (!net) {
      let P, closed = false;
      if (L.path) {
        const made = !Array.isArray(L.path), pts = made ? null : L.path, m = pts ? pts.length : L.path.n;
        const [ax, ay, bx, by] = pts ? [pts[0][0], pts[0][1], pts[m - 1][0], pts[m - 1][1]] : [L.path.x[0], L.path.y[0], L.path.x[m - 1], L.path.y[m - 1]];
        closed = m > 2 && Math.hypot(bx - ax, by - ay) < 1.5;
        P = pts ? curveThrough(closed ? pts.slice(0, -1) : pts, closed) : L.path;
      } else {
        const y = typeof L.y?.surfaceY === 'function' ? (/** @type {number} */ x) => L.y.surfaceY(Math.round(x), 0) : L.y ?? 0, [x0, x1] = L.x ?? [-20, frameScale().w + 20];
        if (typeof y === 'function') { P = lineFrom(x0, y(x0), Math.ceil((x1 - x0) / 2) + 2); for (let x = x0 + 2; x < x1 + 2; x += 2) straight(P, Math.min(x, x1), y(Math.min(x, x1)), 1); }
        else { P = lineFrom(x0, y, 2); straight(P, x1, y, 1); }
      }
      ways = [{ tr: trackOf(P, closed, L.path ? tilt : 1, !L.path), mode: closed ? RING : ends === 'turn' ? TURN : ONE_WAY, trip: -1, share: 1 }];
    }
    // what they can carry: a sprite's loads; else what `has.loads` names
    const bags = has.loads ?? {}, names = sprite ? sprite.loads ?? [] : Object.keys(bags);
    const { trips, next, togo, even } = net ? errandsOf(L, names, !!sprite, oneWay) : NOWHERE;
    /** @type {Partial<Record<State, number>>} */
    const mix = h.mix ?? (sprite ? { walk: 1 } : { walk: 0.6, idle: 0.2, chat: 0.1, sit: 0.1 });
    for (const k of Object.keys(mix)) if (!STATES.includes(/** @type {any} */ (k))) throw new Error(`walking: mix: no "${k}" (have: ${STATES.join(', ')}): a look of your own can make one of these look like it`);
    const w = STATES.map((k) => Math.max(0, mix[k] ?? 0)), sum = w.reduce((s, v) => s + v, 0);
    if (net) for (let k = IDLE; k < w.length; k++) { w[WALK] += w[k]; w[k] = 0; }                // on a net everybody is on the move
    if (!(sum > 0)) throw new Error('walking: mix needs a share above 0 for one of ' + STATES.join(', '));
    const half = (L.width ?? 0) / 2, all = net ? net.edges : ways.map((q) => q.tr);
    const len = all.reduce((/** @type {number} */ s, /** @type {Track} */ t) => s + t.len, 0);
    // the box they stay in, and the rows a [far, near] scale runs between
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const t of all) for (let i = 0; i < t.n; i++) for (const e of [-half, half]) {
      const x = t.x[i] + t.sx[i] * e, y = t.y[i] + t.sy[i] * e;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const carry = typeof has.lamp === 'number' ? { share: has.lamp } : has.lamp ?? null, seats = L.seats ?? [], kids = sprite ? 0 : has.kids ?? 0;
    if (carry) LAMP(carry);
    if (h.cheer) BEATS(h.cheer);
    if (!L.path && !net) y0 -= L.depth ?? 0;
    for (const q of seats) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const far = typeof sc === 'number' ? sc : sc[0], near = typeof sc === 'number' ? sc : sc[1];
    return {
      says: /** @type {MoodRow | null} */ (h.mood ?? null), mood: /** @type {import('./moods.js').Mood | null} */ (null), kids, cheers: !!mix.cheer, arms: /** @type {readonly string[]} */ (ARMS), tints: /** @type {any[]} */ ([]),
      net, ways, trips, sprite, looks, plane, h0, h1, half, depth: L.path || net ? 0 : L.depth ?? 0, row: !L.path && !net, len, box: [x0, y0, x1, y1],
      room: net ? L.room ?? 10 * UK : 0, files, far, near, zb: plane ? plane.zb : zToByte(typeof z === 'function' ? Z.ACTOR : z), zAt: typeof z === 'function' ? z : null, stands: !!L.stands, bank, shadow: floor.shade ?? null,
      flat: !!sprite && sprite.dirs >= 8,                      // seen from above: no one stands in front of another
      draw, names, bags: names.map((/** @type {string} */ k) => bags[k]), arm: carry && carry.hold === 'wave' ? A_WAVE : A_HOLD, reach: 0, wide: 0, tall: 0,
      halts: habitsOf(halts), asked: said !== undefined || !!sprite, oneWay, side: Math.sign(L.side ?? (oneWay ? 0 : 1)),   // asked: stops for all who move, not only (those of legs) for who walks by
      vary, slow: 1 - vary, more: 2 * vary, hm: (h0 + h1) / 2, column: files > 0 && !vary && !(!L.path && !net),   // column: files that stay together
      mix: w.map((v) => v / sum), speed: h.speed ?? 1, twoWay: L.twoWay ?? !(ways[0] && ways[0].mode === RING),
      carry, seats, taken: new Int32Array(seats.length), watch: h.watch ?? null, mirror: floor.mirror ?? null, want: h.count, first: 0, count: 0, /** so many of them, the first ones, pass in front */ fore: 0, rev: -1,
      next, togo, goOn: new Float64Array(next.length), even,
      apart: rules.apart ?? (net ? 0 : 5 * UK), road: /** @type {Road | null} */ (null),       // px to the one ahead: about, on a net at the least (0 = it does not matter)
      off: new Int32Array(2), cheer: h.cheer, light: look.light ?? -1,
    };
  }
  /** @typedef {ReturnType<typeof compile>} Lane */
  /** px one may reach from its place, for what is in view (0: a figure, at most 14 px); what a mirror shows of it: px to either side, px up (at least its height + 2) @param {boolean} lively */
  const measure = (lively) => {
    for (const l of lanes) {
      // how high one may come, × its height: arms up; off the ground as well; a child on the shoulders
      const high = l.kids > 0 ? 2 : l.says || lively || l.cheers ? 1.7 : 1.3, big = l.draw || l.bank || high > 1.3, s = l.sprite;
      l.reach = Math.max(s ? s.reach : 0, big ? Math.ceil((l.draw ? 2 : high) * l.h1 * Math.max(l.far, l.near)) : 0);
      l.wide = Math.max(6, s ? s.wide : big ? Math.ceil(0.6 * l.h1 * Math.max(l.far, l.near)) : 0);
      l.tall = s ? Math.ceil(s.tall * high / 1.3) : big ? Math.ceil((l.draw ? Math.max(1.6, high) : high > 1.3 ? high : 1.25) * l.h1 * Math.max(l.far, l.near)) : 0;
    }
  };
  measure(false);

  // how many on each lane: the counts asked for, the rest of `count` by length
  {
    const named = lanes.reduce((s, l) => s + (l.want ?? 0), 0), rest = Math.max(0, (q.count ?? Math.max(40, named)) - named);
    const free = lanes.filter((l) => l.want === undefined), len = free.reduce((s, l) => s + l.len, 0);
    let at = 0, given = 0, run = 0;
    for (const l of lanes) {
      if (l.want === undefined) { run += l.len; const upto = Math.round(rest * run / len); l.count = upto - given; given = upto; } else l.count = l.want;
      l.count = Math.max(0, Math.round(l.count));
    }
    // on a net where they keep apart: no more than have room
    for (const n of new Set(lanes.filter((l) => l.net && l.apart > 0).map((l) => l.net))) {
      const on = lanes.filter((l) => l.net === n && l.apart > 0 && l.count > 0), most = Math.max(...on.map((l) => l.apart)), asked = on.reduce((s, l) => s + l.count, 0), full = on.reduce((s, l) => s + l.count / roomFor(l, most), 0);
      if (!(full > 1)) continue;
      for (const l of on) l.count = Math.max(1, Math.floor(l.count / full));
      console.warn(`walking: ${asked} members asked for on a net where they keep ${on.map((l) => l.apart).join(' and ')} px apart, ${on.reduce((s, l) => s + l.count, 0)} have room: the others stay out`);
    }
    for (const l of lanes) { l.first = at; at += l.count; l.fore = Math.round((q.front ?? 0) * l.count); }
  }
  const N = lanes.reduce((s, l) => s + l.count, 0);
  // the whole state in one buffer (save, load): live floats, ints, what is drawn
  const HEAD = 2 + RINGS * CAUSE, FROM = HEAD * 8, MEM = new ArrayBuffer(FROM + (N * (SW + JN + STRIDE) + 3) * 4), BYTES = new Uint8Array(MEM);
  // live: seconds played, causes so far, and the last of them
  const PAST = new Float64Array(MEM, 0, 2), RING_OF = new Float64Array(MEM, 16, RINGS * CAUSE), CLOCKED = 0, COUNT = 1;
  const S = new Float32Array(MEM, FROM, N * SW), J = new Int32Array(MEM, FROM + N * SW * 4, N * JN), M = new Float32Array(MEM, FROM + N * (SW + JN) * 4, N * STRIDE);
  const DRAWN = new Uint8Array(MEM, FROM + N * (SW + JN) * 4, N * STRIDE * 4), C = new Float32Array(MEM, FROM + N * (SW + JN + STRIDE) * 4, 3), HANDS = 0, BEAT = 1, PLAYED = 2;   // cheer: hands up 0..1 (NaN: as the mood says), beat now (NaN: none is given), beats played (live)
  /** all that happens (live: the last of it), how many; and of this what can matter to anybody at this tick */
  let ALL = RING_OF, nAll = 0, causes = new Float64Array(RINGS * CAUSE), nCauses = 0;
  const K = new Float64Array(N * KN), MIXED = new Float32Array(N * STRIDE), TAIL = new Float32Array(N * STRIDE), TAILB = new Uint8Array(TAIL.buffer);
  const order = new Int32Array(N), byPlace = new Int32Array(N), scratch = new Int32Array(N);
  const yMin = Math.floor(Math.min(...lanes.map((l) => l.box[1]))) - 24, rows = Math.ceil(Math.max(...lanes.map((l) => l.box[3]))) + 24 - yMin;
  const bin = new Int32Array(Math.max(2, rows + 2)), script = new Uint8Array(256), dice = new Uint16Array(1021);
  /** floats that change every tick (LEVEL … in net.js) */
  const V = new Float64Array([1, 0, 0, 0, 0, 1e9, 0, 1, 0, -1, 1]), time = lanes.find((l) => l.cheer)?.cheer ?? {}, beatS = time.beat ?? 0.5;
  C[HANDS] = time.hands ?? NaN; C[BEAT] = NaN;
  /** those who cheer keep time: a beat is given, now or for good (a concert). Else everybody goes at a pace of his own */
  const inTime = () => C[BEAT] === C[BEAT] || time.beat !== undefined;
  /** lane of a member, and the live state's counters @type {Uint8Array} */ const laneOf = new Uint8Array(N);
  for (const [i, l] of lanes.entries()) laneOf.fill(i, l.first, l.first + l.count);

  const plain = { occ: 0, emis: q.emis.base ?? 0, emisGI: null, outline: null, shade: /** @type {const} */ ('flat'), mat: q.mat ?? 0 };   // every sticky field: another kit may have left its own
  const ST = makeStyle({ z: Z.ACTOR, ...plain }), lamps = lanes.map((l) => (l.carry ? makeStyle({ z: Z.ACTOR, ...plain, emis: l.carry.emis ?? 210, emisGI: 0 }) : ST));
  const TO = createTouches(), /** the half of its step each is in, -1: it stands */ HALF = new Int8Array(N).fill(-1);
  const foreZ = zToByte(q.zFront ?? Z.FRONT + 0.012), HAND = new Int32Array(2);
  /** the one pose every one of them is drawn with (Doing, which drawTiny takes as its options) @type {any} */
  const D = { phase: 0, facing: 1, walk: 0, light: -1, pose: 'walk', arm: 'down', view: 'side', seat: 0, dip: 0, hand: HAND, i: 0, state: 'walk', beat: 0, heading: 0, frame: 0, load: '', wind: 0, lift: 0, head: 0, breath: 0, shift: 0, wag: 0, aim: 0, rise: 0, stance: 0, kid: null, kidArm: 'down', kidRise: 0 };
  const lit = new Int32Array(N);
  let nLit = 0, T = -1, rng = makeRng(seed), carried = false, live = false, told = false;
  // ---- who is where ------------------------------------------------------------------------------------------------

  /** a member's own next random number, 0..65535 (× U: 0..1): a table and a counter, so the whole state can be saved @param {number} i */
  const roll = (i) => dice[(J[i * JN + J_ROLL]++ * 7 + i * 131) % 1021];
  const pick = (/** @type {ArrayLike<{ share: number }>} */ list, /** @type {number} */ u) => {
    let sum = 0; for (let i = 0; i < list.length; i++) sum += list[i].share;
    let v = u * sum, i = 0; while (i < list.length - 1 && (v -= list[i].share) >= 0) i++;
    return i;
  };
  const paceOf = (/** @type {Lane} */ l, /** @type {number} */ st, /** @type {number} */ h) => (l.sprite ? l.sprite.pace * UK : PACE[st] * h) * l.speed;
  const sizeAt = (/** @type {Lane} */ l, /** @type {number} */ y) => (l.far === l.near ? l.far : l.far + (l.near - l.far) * Math.min(1, Math.max(0, (y - l.box[1]) / Math.max(1, l.box[3] - l.box[1]))));

  /** what everybody has: a look, a height, a script, perhaps a lamp @param {number} i @param {Lane} l @param {number} st */
  const born = (i, l, st) => {
    const j = i * JN, m = i * STRIDE;
    J.fill(0, j, j + JN); S.fill(0, i * SW, i * SW + SW); K.fill(0, i * KN, i * KN + KN); M.fill(0, m, m + STRIDE);
    J[j + J_ST] = st; J[j + J_DIR] = !l.twoWay || rng() < 0.5 ? 1 : -1; J[j + J_FACE] = rng() < 0.5 ? 1 : -1; J[j + J_OFF] = Math.floor(rng() * 256); J[j + J_GRP] = 1; J[j + J_TOLD] = -1;
    J[j + J_OUT] = J[j + J_HOME] = -1; J[j + J_TRIP] = -1; J[j + J_SEAT] = -1; J[j + J_GX] = -1; J[j + J_NEXT] = -1; J[j + J_KIN] = i;
    J[j + J_LAMP] = l.carry && rng() < (l.carry.share ?? 0.1) ? 1 : 0;
    if (l.kids > 0) J[j + J_KID] = rng() < l.kids ? 1 + Math.floor(rng() * l.looks.length) : 0;
    M[m + HT] = l.h0 + (l.h1 - l.h0) * rng(); M[m + LOOK] = Math.floor(rng() * l.looks.length); M[m + LANE] = lanes.indexOf(l);
    if (l.watch) { J[j + J_LOOKS] = 1; S[i * SW + S_WX] = l.watch[0]; S[i * SW + S_WY] = l.watch[1]; }
  };
  /** @param {number} to @param {number} from the member it looks like */
  const twin = (to, from) => { S.copyWithin(to * SW, from * SW, from * SW + SW); J.copyWithin(to * JN, from * JN, from * JN + JN); K.copyWithin(to * KN, from * KN, from * KN + KN); M.copyWithin(to * STRIDE, from * STRIDE, from * STRIDE + STRIDE); };
  /** a member that moves like another and looks like itself @param {number} to @param {number} from @param {Lane} l @param {number} st */
  const mate = (to, from, l, st) => {
    const m = to * STRIDE, j = to * JN;
    born(to, l, st); const look = M[m + LOOK], ht = M[m + HT], lamp = J[j + J_LAMP], kid = J[j + J_KID];
    twin(to, from); M[m + LOOK] = look; M[m + HT] = ht; J[j + J_LAMP] = lamp; J[j + J_KID] = kid; J[j + J_KIN] = to;
  };
  /** what it carries each way of a trip, in a loop @param {number} i @param {Lane['trips'][0]} t */
  const pack = (i, t) => { J[i * JN + J_OUT] = rng() < t.loaded ? t.out : -1; J[i * JN + J_HOME] = rng() < t.loaded ? t.home : -1; };

  /** px to the side of the track (down the screen on a row, on a net: right of travel) @param {Lane} l @param {number} dir @param {number} [file] a file of a column; −1: any */
  const sideOf = (l, dir, file = -1) => {
    if (l.row && l.depth < 2) return l.depth >= 1 && l.twoWay && dir > 0 ? -1 : 0;
    const u = file < 0 ? rng() : (file + 0.5) / l.files, v = l.files ? (Math.floor(u * l.files) + 0.5) / l.files : u;     // in files, or anywhere
    if (l.net && l.side) return l.side * (Math.min(1, l.half) + Math.max(0, l.half - 1) * v);
    if (!l.row) return (v * 2 - 1) * l.half;
    return -(2 * Math.floor(u * Math.ceil(l.depth / 2)) + (dir > 0 && l.twoWay ? 1 : 0));   // who pass each other are never on one row
  };

  /** places for people who stay where they are, far from each other: the best of a few throws @type {number[]} */ let spots = [];
  const spotFor = (/** @type {Lane} */ l) => {
    const tr = l.ways[0].tr, pad = tr.closed ? 0 : Math.min(28 * UK, tr.len * 0.1);
    let best = -1, bs = 0, bl = 0;
    for (let k = 0; k < 14; k++) {
      const s = pad + (tr.len - 2 * pad) * rng(), lat = sideOf(l, rng() < 0.5 ? 1 : -1);
      // folk keep off the border too, as if the crowd went on behind it: else they would line up along it
      let near = !l.bank ? 1e9 : Math.min(tr.closed ? 1e9 : 2 * Math.min(s - pad, tr.len - pad - s), 5 * Math.min(lat + (l.row ? l.depth : l.half), (l.row ? 0 : l.half) - lat) + 6);
      for (let q = 0; q < spots.length; q += 2) near = Math.min(near, Math.hypot(spots[q] - s, (spots[q + 1] - lat) * 2.5));
      if (near > best) { best = near; bs = s; bl = lat; }
    }
    spots.push(bs, bl);
    return spots.length - 2;
  };

  /** which way on screen the track of a member runs where it is @param {Lane} l @param {number} i */
  const faceAt = (l, i) => { const tr = l.ways[0].tr; return tr.face[placeOn(tr, S[i * SW + S_P], 0)]; };

  /** the ones that stand, talk, sit or cheer: k of them from member i on @param {Lane} l @param {number} st @param {number} i @param {number} k */
  const settle = (l, st, i, k) => {
    for (const end = i + k; i < end;) {
      const seat = st === SIT && l.seats.length ? l.taken.indexOf(0) : -1;
      const group = st === CHAT && end - i > 1 ? (end - i === 3 || (end - i > 4 && rng() < 0.3) ? 3 : 2) : 1;
      const kind = (st === CHAT && group === 1) || (st === SIT && l.seats.length && seat < 0) ? IDLE : st;    // no partner, no seat left: stand
      if (seat >= 0) {
        const q = l.seats[seat], tr = l.ways[0].tr;
        born(i, l, SIT); l.taken[seat] = 1; J[i * JN + J_SEAT] = seat;
        let s = 0; for (let d = 1e9, a = 0; a <= tr.len; a += 1) { placeOn(tr, a, 0); const e = Math.abs(P2[0] - q[0]) + 0.2 * Math.abs(P2[1] - q[1]); if (e < d) { d = e; s = a; } }
        S[i * SW + S_P] = s; S[i * SW + S_T] = 16 * rng(); S[i * SW + S_CLK] = 20 * rng(); if (q[3] !== undefined) J[i * JN + J_FACE] = Math.cos(q[3]) < 0 ? -1 : 1;
        i++; continue;
      }
      const at = spotFor(l), off = Math.floor(rng() * 256), secs = 2 + 8 * rng(), clock = 20 * rng(), gap = Math.max(3, Math.round((l.h0 + l.h1) * 0.3));
      for (let g = 0; g < group; g++, i++) {
        const j = i * JN, q = i * SW;
        born(i, l, kind);
        S[q + S_P] = spots[at] + (g === 1 ? gap : g === 2 ? gap * 0.5 : 0); S[q + S_LAT] = spots[at + 1] - (g === 2 ? (l.depth >= 2 ? 2 : 1) : 0);
        J[j + J_GRP] = group; J[j + J_ROLE] = g;
        if (group > 1) { J[j + J_OFF] = off; J[j + J_FACE] = (g === 1 ? -1 : 1) * (l.flat ? 1 : faceAt(l, i)); J[j + J_LOOKS] = 0; }
        S[q + S_OX] = S[q + S_LAT]; S[q + S_T] = secs; S[q + S_CLK] = clock;
      }
    }
  };

  /**
   * The ones on the move in a loop: k of them from member i on.
   * @param {Lane} l @param {number} st @param {number} i @param {number} k
   * @param {Way | null} [only] all of them on this way @param {number} [file] they are this file of a column
   */
  const conveyor = (l, st, i, k, only = null, file = -1) => {
    const most = l.vary ? Math.max(1, Math.floor(k / 2)) : k;  // of one look: never the whole lane, unless they keep one pace
    const w = l.halts, any = () => (l.vary ? rng() : 0.5);     // who keep one pace also rest equally long
    /** the last group of single ones @type {{ i: number, q: number, want: number, rest: number, len: number } | null} */ let last = null;
    for (const end = i + k; i < end;) {
      const way = only ?? (l.even ? wayOf(l, roomiest(l.even, 1)) : l.ways[pick(l.ways, rng())]), tr = way.tr, left = end - i, b = i * KN;
      born(i, l, st);
      const h = l.vary ? M[i * STRIDE + HT] : l.hm, own = paceOf(l, st, h) * (l.slow + l.more * rng()), back = way.mode === TURN;
      // two who walk together: the second a step behind
      let duo = st === WALK && !l.sprite && l.vary > 0 && left > 11 && rng() < 0.35 ? 2 : 1;
      const gap = duo > 1 ? Math.max(3, Math.round(h * 0.6)) : 0;
      // where it stops and for how long: at the ends of its stretch, and on the way
      /** @type {number[][]} */ let stops = [];
      let len = back ? 2 * tr.len : tr.len, from = 0;
      if (back && l.net && l.vary) {                           // it turns round somewhere in the room at either end
        from = Math.min(l.room, tr.len / 3) * rng(); len -= 2 * (from + Math.min(l.room, tr.len / 3) * rng());
      } else if (back) { from = gap; len -= 2 * gap; }
      if (back) for (let e = 0; e < 2; e++) { const [a, r] = w.turn ?? RESTS[l.net ? e : 2]; if (a + r > 0) stops.push([e * len / 2, a + r * any()]); }
      let n = l.net || l.asked || (st === WALK && !back) ? w.n : 0;
      if (typeof n !== 'number') { const odds = n; n = 0; while (n < odds.length && rng() >= odds[n]) n++; }
      else if (n < 0) n = Math.round(len / (/** @type {number[]} */ (w.every)[0] + /** @type {number[]} */ (w.every)[1] / 2));
      n = Math.min(n, STOPS - stops.length);
      for (let u = 0; u < n; u++) { const at = file < 0 ? rng() : (u + 0.5) / n; stops.push([back ? len * at : tr.len * (0.12 + 0.76 * at), w.lap[0] + w.lap[1] * any()]); }
      let rest = stops.reduce((s, q) => s + q[1], 0);
      // q alike, spaced 1/q of the lap, each going p/q of it in T: the pair p, q nearest its own pace
      const want = T / (len / own + rest);
      let q = 0, p = 1, best = 1e9;
      for (let c = 1; file < 0 && c <= (l.vary ? 24 : k) && c * duo <= Math.min(left, most); c++) {
        if (!l.vary && k % c) continue;                        // one pace for all: groups of one size, nobody left over
        const d = Math.max(1, Math.round(want * c)), v = len / Math.max(1e-6, T * c / d - rest), e = Math.abs(Math.log(v / own));
        if (T * c / d > rest && e < 0.35 && e + 0.01 * c < best) { best = e + 0.01 * c; q = c; p = d; }
      }
      let mode = way.mode;
      if (!q && last && ((l.oneWay && !back) || w.n === 0)) {  // who is left over joins the last group: on a one-way lane at whatever pace that takes, else, if it never stops, near its own
        const Q = last.q + left, a = last.i, ph = K[a * KN + K_PH];
        let d = Math.max(1, Math.round(last.want * Q)); while (d > 1 && T * Q / d <= last.rest) d--;
        const lap = T * Q / d, v = last.len / (lap - last.rest);
        if ((l.oneWay && !back) || Math.abs(Math.log(v / own)) < 0.35) {
          for (let c = 0; c < Q; c++) {
            const to = c < last.q ? a + c : i + c - last.q, z = to * KN;
            if (to !== a) twin(to, a);
            K[z + K_RATE] = d / Q; K[z + K_LAP] = lap; K[z + K_V] = v; K[z + K_PH] = ph + c / Q;
          }
          if (l.even) send(l.even, J[a * JN + J_TRIP], left);
          return;
        }
      }
      if (!q && (file >= 0 || (l.oneWay && !back))) {          // a file of a column is one group; so are too few for a one-way lane
        duo = 1; q = left; p = Math.max(1, Math.round(want * q)); while (p > 1 && T * q / p <= rest) p--;
        if (T * q / p <= rest) { stops = []; rest = 0; }
        const far = own * (T * q / p - rest);
        if (back && far < len * 0.7) { for (const s of stops) s[0] *= far / len; len = far; from = (tr.len - len / 2) / 2; }   // not enough for all of it: a stretch
        else if (!back && far < len * 0.4) { p = 0; stops = []; rest = 0; }                         // they would have to race: they stand
      }
      if (!q) {                                                // it cannot: there and back over as much of the lane as T allows
        const [a, r] = w.turn ?? (w.n === 0 ? [0, 0] : [0.4, 0.5]);
        stops = stops.length && T > 6 && a + r > 0 ? [[0, Math.min(T / 3, a + r * rng())]] : []; rest = stops.length ? stops[0][1] : 0;
        const span = Math.min(tr.len - gap, own * (T - rest) / 2);
        p = Math.max(1, Math.round((T - rest) * own / (2 * span) * 0.999)); q = 1; mode = TURN; len = 2 * span; from = gap + (tr.len - gap - span) * rng();
      }
      const lap = p ? T * q / p : len / own, v = len / Math.max(1e-6, lap - rest);
      const cycle = st === SKATE && !l.sprite && !l.bank ? v * 1.15 : cycleOf(l, st, h);
      const cyc = file < 0 ? Math.max(1, Math.round(len / cycle)) / len : Math.max(1, Math.round(lap * v / cycle / q)) * q / (lap * v);   // a column: whole steps from one to the next, all on one foot
      stops.sort((x, y) => x[0] - y[0]);
      K[b + K_PH] = file < 0 ? rng() : 0; K[b + K_RATE] = p / q; K[b + K_LAP] = lap; K[b + K_V] = v; K[b + K_LEN] = len; K[b + K_FROM] = from; K[b + K_CYC] = cyc; K[b + K_N] = stops.length;
      stops.forEach((s, a) => { K[b + K_S + a * 2] = s[0]; K[b + K_S + a * 2 + 1] = s[1]; });
      const j = i * JN;
      if (file >= 0) J[j + J_DIR] = marches(l, file);
      const dir = J[j + J_DIR];
      J[j + J_TR] = l.ways.indexOf(way); J[j + J_TRIP] = way.trip; J[j + J_GK] = mode; J[j + J_GRP] = duo;
      if (mode === TURN) J[j + J_DIR] = 1;
      K[b + K_LAT] = sideOf(l, dir, file);
      if (l.bank) for (let a = 0, e = b + K_S; a < K[b + K_N]; a++, e += 2) if (mode !== TURN || (K[e] > 0 && Math.abs(K[e] - len / 2) > 0.01)) K[e] = Math.round(K[e] * K[b + K_CYC] * 2) / (2 * K[b + K_CYC]);
      if (l.bank && l.row && l.far !== l.near && file < 0) K[b + K_CYC] = Math.max(1, Math.round(len / cycleOf(l, st, h * sizeAt(l, tr.y[0] + K[b + K_LAT])))) / len;   // steps of the size it has on its row
      if (way.trip >= 0) pack(i, l.trips[way.trip]);
      if (duo > 1) {                                           // the same lap, its own look
        mate(i + 1, i, l, st); J[j + JN + J_ROLE] = 1;
        K[b + KN + K_GAP] = gap; if (l.depth >= 4) K[b + KN + K_LAT] += K[b + K_LAT] < -1 ? 2 : -2;
      }
      // the others of the group look as the one whose place they take at T; in a column the places in between are free
      const looks = file < 0 && p ? 1 : gcd(p, q), ph = K[b + K_PH];
      for (let c = 1; c < q; c++) for (let g = 0; g < duo; g++) {
        const to = i + c * duo + g;
        if (c < looks) { mate(to, i, l, st); if (way.trip >= 0) pack(to, l.trips[way.trip]); } else twin(to, i + (c - looks) * duo + g);
        K[to * KN + K_PH] = ph + c / q;
      }
      if (duo === 1) last = { i, q, want, rest, len };
      if (l.even) send(l.even, way.trip, q * duo);
      i += q * duo;
    }
  };
  /** the bits of folk on the move, on one of eight headings @param {Lane} l @param {number} j @param {number} way */
  const strides = (l, j, way) => {
    if (J[j + J_LAMP]) return UPRIGHT | (way << WAY) | l.arm | (7 << LIFT);
    if (!live) return UPRIGHT | (way << WAY);
    const i = j / JN, was = M[i * STRIDE + BITS] | 0, u = (was & 7) && !(was & HIDDEN) ? Math.max(0, ((was >> LIFT) & 7) - pace(i, 30)) : 0, o = (was >> WAY) & 7;     // an arm that was up sinks while it walks off
    if (V[TICK] > 0 && !(was & HIDDEN) && !lanes[laneOf[i]].net) way = turned(o, way, pace(i, 20) ? 100 / Math.max(1, Math.abs(((way - o + 12) & 7) - 4)) : 0);
    return UPRIGHT | (way << WAY) | (u ? (was & 7) | (u << LIFT) : 0);
  };
  /** 1 on hz ticks a second of a member's own clock, live: a gesture has seven steps, half a turn four @param {number} i @param {number} hz */
  const pace = (i, hz) => (((S[i * SW + S_CLK] * hz) | 0) !== (((S[i * SW + S_CLK] - V[TICK]) * hz) | 0) ? 1 : 0);
  /** The heading of folk on a stretch there and back, d px into their lap: where they do not rest at an end they turn while they walk. @param {number} b @param {number} d @param {number} on the heading there @param {number} dir */
  const wayRound = (b, d, on, dir) => {
    const len = K[b + K_LEN], half = len / 2, w = Math.max(2, K[b + K_V] * 0.16), off = (on + 4) & 7, x = d > len - w ? d - len : d;
    let far = Math.abs(d - half) < w, near = Math.abs(x) < w;
    for (let a = 0, e = b + K_S; a < K[b + K_N]; a++, e += 2) { if (K[e] < 0.01) near = false; else if (Math.abs(K[e] - half) < 0.01) far = false; }
    return far ? turned(on, off, (50 + ((d - half) / w) * 50) | 0) : near ? turned(off, on, (50 + (x / w) * 50) | 0) : dir > 0 ? on : off;
  };
  /** px of ground one cycle of steps covers @param {Lane} l @param {number} st @param {number} h */
  const cycleOf = (l, st, h) => (l.sprite ? l.sprite.step * l.sprite.frames : l.bank ? l.bank.cycle(STATES[st], h) : CYCLE[st] * h);
  /** which way a file of a column goes: on a path for both ways every other one comes back @param {Lane} l @param {number} file */
  const marches = (l, file) => (l.twoWay && !l.net && file & 1 ? -1 : 1);

  // lanes that keep apart on the same net share its road

  /** seconds a column rests where it turns round, a range r made whole steps: so it is in step again @param {Lane} l @param {number} st @param {number[]} r */
  const inStep = (l, st, r) => {
    const s = r[0] + r[1] * 0.5, step = cycleOf(l, st, l.hm) / paceOf(l, st, l.hm);
    return s > 0 ? Math.max(1, Math.round(s / step)) * step : 0;
  };

  /**
   * As many on every way (live on a net: on every trip) as its share says, evenly spaced: a column, rank by rank, and in a
   * loop whoever may not turn back or keeps one pace.
   * @param {Lane} l @param {number} st @param {number} i @param {number} k
   */
  const byWay = (l, st, i, k) => {
    const list = live && l.net ? l.trips : l.ways, all = list.reduce((/** @type {number} */ s, /** @type {{ share: number }} */ w) => s + w.share, 0), F = l.column ? Math.min(l.files, k) : 1, end = i + k;
    const ranks = Math.floor(k / F), more = k - ranks * F;     // (more: live they make a last rank that is not full; a loop has no place for one)
    let run = 0, given = 0;
    for (let w = 0; w < list.length; w++) {
      run += list[w].share; const n = Math.round(ranks * run / all) - given, last = live && w === 0 ? more : 0; given += n;
      for (let f = 0; f < F; f++) {
        if (!live) { conveyor(l, st, i, n, l.ways[w], l.column ? f : -1); i += n; continue; }
        for (let a = 0; a < n + (f < last ? 1 : 0); a++, i++) { const at = (a + 0.5) / (n + (last ? 1 : 0)); born(i, l, st); if (l.net) nets.enter(l, i, w, at, f); else stroll(l, i, at, f); }
      }
    }
    for (; i < end; i++) { born(i, l, st); J[i * JN + J_GK] = ONE_WAY; K[i * KN + K_GAP] = 1e6; }     // not in the picture
  };


  /** the number of the k-th cause (what somebody does goes by it); −1: of what he does when nothing has happened @param {number} k */
  const numbered = (k) => (Math.imul(seed, 1009) + k) & 0x3fffffff;
  /** the schedule of a loop as a table of causes: `every` makes several, a whole number of them */
  const planned = () => {
    const rows = schedule.flatMap((c, a) => { const n = c.every && c.every > 0 ? Math.max(1, Math.round(T / c.every)) : 1; return Array.from({ length: n }, (_, k) => ({ c, d: due[a], at: (c.at ?? 0) + (k * T) / n })); });
    const E = new Float64Array(rows.length * CAUSE);
    rows.forEach(({ c, d, at }, k) => setCause(E, k * CAUSE, c, at, d.mood, numbered(k), T, d.far));
    return E;
  };
  /** a cue as a cause: the stronger, the more join in @param {any} c @param {number} k @param {number} x @param {number} y @returns {Cause} */
  const causeOf = (c, k, x, y) => ({ x, y, mood: c.row.mood, speed: c.row.speed, secs: Math.max(0.6, c.row.settle * 0.75), share: Math.min(1, 0.3 + 0.8 * k), late: 0.4, ...(c.row.reach > 0 ? { reach: c.row.reach } : {}), ...(c.row.every > 0 ? { every: c.row.every } : {}) });
  /** Live: something happens, now or at a time that has just gone by @param {Cause} c @param {number} at @param {{ mood: number, far: number }} d */
  const happen = (c, at, d) => {
    const k = PAST[COUNT]++;
    setCause(RING_OF, (k % RINGS) * CAUSE, c, at, d.mood, numbered(k), 0, d.far); nAll = Math.min(RINGS, k + 1);
  };
  /** What can matter to anybody at this tick → causes */
  const happens = () => { MOVE[NOW] = T > 0 ? V[TIME] * T : PAST[CLOCKED]; nCauses = nAll ? current(ALL, nAll, causes) : 0; };

  /** Everybody to their places for a loop of T seconds, or for live play (T = 0). @param {number} loop */
  const start = (loop) => {
    T = loop; live = !(T > 0); rng = makeRng(seed); nLit = 0; V[LEVEL] = 1; HALF.fill(-1);
    for (let i = 0; i < 256; i++) script[i] = Math.floor(rng() * 256);
    for (let i = 0; i < 1021; i++) dice[i] = Math.floor(rng() * 65536);
    for (const l of lanes) {
      l.taken.fill(0); l.rev = -1; spots = [];
      if (l.net && l.even) { post(l); l.rev = l.net.rev; }
      if (l.net && !live) lapsOf(l);
      let i = l.first, sum = 0;
      for (let st = 0, given = 0; st < 7; st++) {              // the shares of the mix, to the member
        sum += l.mix[st]; const upto = Math.round(l.count * sum), k = upto - given; given = upto;
        if (k <= 0) continue;
        if (l.road) for (let a = i; a < i + k; a++) born(a, l, st);                                     // (their places: lineUp, timetable)
        else if (st > SKATE) settle(l, st, i, k);
        else if (l.column || (!live && l.net && !l.even && (l.oneWay || !l.vary))) byWay(l, st, i, k);
        else if (!live) conveyor(l, st, i, k);
        else for (let a = i; a < i + k; a++) { born(a, l, st); if (l.net) nets.enter(l, a); else stroll(l, a); }
        i += k;
      }
      for (let a = l.first; a < l.first + l.count; a++) {
        const j = a * JN;
        if (!live) J[j + J_SEG] = Math.max(1, Math.round(T / (2.1 + 0.6 * (J[j + J_OFF] & 3))));       // whole gestures per loop
        if (J[j + J_ST] > SKATE || live) show(l, a);
      }
    }
    for (const r of new Set(lanes.map((l) => l.road))) if (r) { r.pace = Math.min(...r.lanes.map((/** @type {Lane} */ l) => paceOf(l, mover(l), l.hm) * l.slow)); if (live) nets.lineUp(r); else nets.timetable(r, T); }
    // who lights the scene: about `lights` of the carriers on the play plane, spread over all of them. In a loop those who
    // look alike do it together or not at all: where one of them stands at T another stood at 0, and so must its light
    for (const c of new Set(lanes.map((l) => l.carry))) {
      /** @type {Map<number, number[]>} */ const kin = new Map();
      for (let i = 0; i < N; i++) {
        const l = lanes[laneOf[i]], k = J[i * JN + J_KIN];
        if (c && l.carry === c && J[i * JN + J_LAMP] && !(l.plane && l.plane.behind)) kin.set(k, [...(kin.get(k) ?? []), i]);
      }
      let left = c?.lights ?? 0; const all = [...kin.values()], fit = all.filter((q) => q.length <= left);
      if (!fit.length && left > 0 && all.length) fit.push(all.reduce((q, r) => (r.length < q.length ? r : q)));
      fit.sort((q, r) => ((q[0] * 40503) & 65535) - ((r[0] * 40503) & 65535));                  // from everywhere, not the first lane alone
      for (const q of fit) if (q.length <= left || left === c?.lights) { for (const i of q) lit[nLit++] = i; left -= q.length; }
    }
    for (let i = 0; i < N; i++) byPlace[i] = i;
    kit.lit = nLit > 0; C[PLAYED] = 0;
    PAST[CLOCKED] = -1e-6; PAST[COUNT] = 0; RING_OF.fill(0); ALL = live || !schedule.length ? RING_OF : planned(); nAll = ALL === RING_OF ? 0 : ALL.length / CAUSE; if (causes.length < ALL.length) causes = new Float64Array(ALL.length);
    V[TICK] = V[TIME] = 0; if (live) liveStep(); else loopStep();   // a frame drawn before the first tick is right
  };

  // ---- what happens to them (moods.js) -----------------------------------------------------------------------------------

  /** Member i, who is at M's place, and the time → MOVE @param {number} i */
  const now = (i) => { MOVE[MX] = M[i * STRIDE + X]; MOVE[MY] = M[i * STRIDE + Y]; MOVE[NOW] = T > 0 ? V[TIME] * T : PAST[CLOCKED]; MOVE[SPAN] = T > 0 ? T : 0; };
  /** by which mood somebody goes when nothing has happened; null: by the script @param {Lane} l @param {number} st */
  const ownOf = (l, st) => (st === CHEER ? (inTime() ? null : CHEERS) : st === CHAT || st <= SKATE ? null : l.mood);
  /**
   * What member i does now, if a mood says so → MOVE, and the row of the cause; −1: it is in that mood all day; −2: none does, the
   * script goes on, its arms as far up as V[EASE] says: one drops what he is doing before he takes notice, and takes it up again later.
   * @param {number} i @param {number} st @param {number} can
   */
  const moved = (i, st, can) => {
    const own = ownOf(lanes[laneOf[i]], st);
    V[EASE] = 1; J[i * JN + J_AWAY] = 0;
    if (!own && !nCauses) return -2;
    now(i); MOVE[BUSY] = NaN; MOVE[SINCE] = 1e9; if (st === CHEER) MOVE[BUSY] = C[HANDS]; if (live) MOVE[SINCE] = S[i * SW + S_BEEN];
    const row = doing(causes, nCauses, moods, own, i, numbered(-1), J[i * JN + J_KID] > 0 ? can | HAS_KID : can);
    V[EASE] = MOVE[SHOWS];
    return row;
  };
  /** Does member i turn to where that comes from? @param {number} i @param {number} row */
  const turns = (i, row) => row >= 0 && toss(i, 8, causes[row * CAUSE + C_NO] | 0) < moods[causes[row * CAUSE + C_MOOD]].look * ONE;
  /** The code of the arms of who is about to be written, with what a lamp in the hand leaves of it; how far they have come (0–7) → V[INTO] @param {Lane} l @param {number} i */
  const armsNow = (l, i) => { V[INTO] = Math.round(MOVE[COME] * 7); if (J[i * JN + J_LAMP]) { V[INTO] = 7; return l.arm; } return V[INTO] > 0 ? MOVE[ARM] | 0 : 0; };
  /** A step to the side, and px over the ground: the bits for them @param {number} i @param {Lane} l */
  const lifted = (i, l) => {
    const h = M[i * STRIDE + HT] * sizeAt(l, M[i * STRIDE + Y]), side = Math.round(MOVE[SIDE] * h), up = Math.min(15, Math.round(MOVE[RISE] * h));
    M[i * STRIDE + X] += side; J[i * JN + J_AWAY] = side || up ? 1 : 0;
    return up << S_SHIFT;
  };
  /** Somebody who stays in place does what MOVE says: tiny people, and sprites as far as they can @param {number} i @param {number} st @param {number} face @param {number} row */
  const acted = (i, st, face, row) => {
    const l = lanes[laneOf[i]], j = i * JN, m = i * STRIDE, there = turns(i, row), looks = there || J[j + J_LOOKS] > 0;
    let view = 0, aim = 0;
    if (looks) {
      const dx = (there ? causes[row * CAUSE + C_X] : S[i * SW + S_WX]) - M[m + X], dy = (there ? causes[row * CAUSE + C_Y] : S[i * SW + S_WY]) - M[m + Y], ax = Math.abs(dx);
      if (ax > 3) face = dx < 0 ? -1 : 1;
      if (ax < 1.4 * Math.abs(dy)) view = dy < 0 ? 2 : 1;
      if (dy < -0.4 * ax - M[m + HT]) aim = AIMS;
    }
    if (MOVE[AWAY] > 0.5 || MOVE[AWAY] < -0.5) { if (view) view = 0; else face = -face; }         // looks to a neighbour, or the other way
    if (l.sprite) { M[m + BITS] = lifted(i, l); M[m + FACE] = face < 0 ? 4 : 0; return; }
    const sits = st === SIT && !(MOVE[STANDS] > 0 && MOVE[COME] > 0.2), arm = armsNow(l, i);
    if (st === SIT && !sits) M[m + STATE] = IDLE;
    let bits = (arm & 7) | (view << V_SHIFT) | (MOVE[KNEES] > 0.5 ? DIP : 0) | (V[INTO] << LIFT) | aim;
    if (sits) bits |= J[j + J_SEAT] >= 0 ? seatPx(i) << S_SHIFT : 0; else bits |= lifted(i, l) | ((arm >> 3) << HIGH) | (MOVE[STANCE] > 0 ? APART : 0);
    M[m + PHASE] = MOVE[SWING]; M[m + FACE] = face;
    const its = row >= 0 ? moods[causes[row * CAUSE + C_MOOD]] : ownOf(l, st);
    if (its && J[j + J_KID] > 0 && arm !== A_LIFT) {           // the child is in the same mood, in its own way
      gestureOf(its, i, (row >= 0 ? causes[row * CAUSE + C_NO] | 0 : numbered(-1)) ^ 0x2a5a5, row >= 0 ? STARTS : 0);
      if (MOVE[RISE] > 0.04) bits |= KID_HOPS;
      if (MOVE[COME] > 0.5 && MOVE[ARM] >= A_WAVE && MOVE[ARM] !== A_POCKETS && MOVE[ARM] <= A_WIDE) bits |= KID_WAVES;
    }
    M[m + BITS] = bits;
  };
  /** Somebody on the move has only the arms for it (`go`) @param {number} i @param {number} st */
  const hailed = (i, st) => {
    const row = nCauses ? moved(i, st, WALKS) : -2, l = lanes[laneOf[i]], m = i * STRIDE;
    if (row < 0 || J[i * JN + J_LAMP]) return;
    const arm = armsNow(l, i);
    if (arm) M[m + BITS] = (M[m + BITS] & ~(7 | RAISED | (1 << HIGH))) | (arm & 7) | ((arm >> 3) << HIGH) | (V[INTO] << LIFT);
  };

  // ---- what they do with their hands and heads -------------------------------------------------------------------------

  /**
   * Facing, view, arms and knees of somebody who stays in place: by a mood, or from the script (whole gestures: V[CLOCK] counts them).
   * @param {number} i @param {number} st @param {number} face
   */
  const gesture = (i, st, face) => {
    const j = i * JN, m = i * STRIDE, q = V[CLOCK], seg = Math.floor(q), f = q - seg, off = J[j + J_OFF], g = script[(off + seg) & 255];
    if (lanes[laneOf[i]].flat) { M[m + BITS] = 0; return; }    // seen from above: show() has turned it
    if (lanes[laneOf[i]].bank) { act(i, st, face); return; }
    const row = moved(i, st, st === SIT ? SITS : 0);
    if (row > -2) { acted(i, st, face, row); return; }
    let arm = 0, view = 0, dip = 0, seat = 0;
    if (J[j + J_LOOKS]) {                                      // towards what they watch: from the side at the flanks, else the back or the face
      const dx = S[i * SW + S_WX] - M[m + X], dy = S[i * SW + S_WY] - M[m + Y];
      if (dx > 3 || dx < -3) face = dx < 0 ? -1 : 1;
      if (Math.abs(dx) < 1.4 * Math.abs(dy)) view = dy < 0 ? 2 : 1;
    }
    if (st === CHAT) {
      const grp = J[j + J_GRP], role = J[j + J_ROLE];
      if (role === 2) view = 1;                                // the third stands behind the two, facing us
      if (script[(off + seg) & 255] % grp === role) { const a = script[(off + seg * 5 + Math.floor(f * 6)) & 255]; arm = a & 1 ? A_POINT : a & 2 ? A_FOLD : 0; }
      else if ((script[(off + seg * 3 + role) & 255] & 3) === 0 && f > 0.4 && f < 0.52) dip = DIP;                                                        // a nod
    } else if (st === CHEER) {
      const beat = C[BEAT] === C[BEAT] ? C[BEAT] : live ? C[PLAYED] : V[TIME] * Math.max(1, Math.round(T / beatS));
      const u = beat + M[m + X] * 0.013 + (off & 7) * 0.02;    // in time: the beat runs through the crowd as a wave, and the raised hands swing with it
      if (u - Math.floor(u) < 0.4) dip = DIP;
      M[m + PHASE] = u - Math.floor(u);
      if ((off & 127) / 127 < (C[HANDS] === C[HANDS] ? C[HANDS] : 0.3)) arm = off & 128 ? A_UP : A_WAVE;
    } else if (st === SIT) {
      seat = J[j + J_SEAT] >= 0 ? 1 : 0;
      if ((g & 7) < 2 && f < 0.7) arm = g & 1 ? A_POINT : A_FOLD;
    } else {
      const k = g & 15;
      if (k < 2 && !J[j + J_LOOKS] && f > 0.12 && f < 0.8) face = -face;               // looks the other way
      else if (k === 2 && f < 0.85) arm = A_FOLD;
      else if (k < 5) { if (f > 0.2 && f < 0.34) dip = DIP; }                  // shifts its weight
      else if (k === 5 && !J[j + J_LOOKS]) view = 1;
      else if (k === 6 && g > 200 && f < 0.5) arm = A_WAVE;
    }
    const sp = lanes[laneOf[i]].sprite;
    let up = Math.round(7 * V[EASE]);
    if (J[j + J_LAMP]) { arm = lanes[laneOf[i]].arm; up = 7; }
    M[m + FACE] = sp ? (face < 0 ? 4 : 0) : face; M[m + BITS] = sp ? 0 : (arm && up ? arm | (up << LIFT) : 0) | (view << V_SHIFT) | dip | (seat ? seatPx(i) << S_SHIFT : 0);
  };
  /**
   * The heading k (0..1) of the way from heading a to heading b: the short way round, and half a turn past the viewer.
   * @param {number} a @param {number} b @param {number} k hundredths
   */
  const turned = (a, b, k) => { const d = ((b - a + 12) & 7) - 4, n = d < 0 ? -d : d, to = d === -4 ? (((2 - a) & 7) < 4 ? 1 : -1) : d < 0 ? -1 : 1; return (a + to * Math.round((n * k) / 100)) & 7; };
  /** the leg somebody has the weight on in his k-th gesture: −1, 0 (both), 1 @param {number} off @param {number} k */
  const sway = (off, k) => (script[(off + 11 + k * 3) & 255] % 3) - 1;
  /** 1 → V[OUT] while a gesture is between a and b hundredths of its time, eased in and out @param {number} a @param {number} b */
  const swell = (a, b) => { V[OUT] = Math.max(0, Math.min(1, (V[INTO] - a / 100) / V[EASE], (b / 100 - V[INTO]) / V[EASE])); };
  /**
   * The same for folk, who are large enough to see how they move: eight headings, arms that rise and sink, a head that turns, the
   * weight on one leg and then the other, a breath. In a loop whole gestures and whole beats, so it closes.
   * @param {number} i @param {number} st @param {number} face
   */
  const act = (i, st, face) => {
    const l = lanes[laneOf[i]], j = i * JN, m = i * STRIDE, q = V[CLOCK], seg = Math.floor(q), f = q - seg, off = J[j + J_OFF], n = live ? 0 : J[j + J_SEG];
    const g = script[(off + seg) & 255], own = script[(off * 7 + 3) & 255], e = Math.min(0.25, 0.34 * (live ? 1 / 2.7 : n / T));
    let arm = 0, lift = 0, way = face < 0 ? 4 : 0, head = 0, dip = 0, seat = 0, wag = q * 5, does = 0;
    const from = Math.ceil(e * 100), to = 100 - from;
    const row = moved(i, st, st === SIT ? SITS : 0), back = V[EASE];
    let bits = 0;
    V[INTO] = f; V[EASE] = e;
    if (J[j + J_LOOKS]) way = Math.round(Math.atan2((S[i * SW + S_WY] - M[m + Y]) / (l.bank.slant || 1), S[i * SW + S_WX] - M[m + X]) / (Math.PI / 4)) & 7;
    // how it stands by itself: hands in the pockets, arms folded, something in its hand, or hanging
    let rests = own < 46 ? A_POCKETS : own < 78 ? A_FOLD : own < 118 ? A_HOLD : 0;
    if (row > -2) {                                            // a mood says what they do
      if (turns(i, row)) way = Math.round(Math.atan2((causes[row * CAUSE + C_Y] - M[m + Y]) / (l.bank.slant || 1), causes[row * CAUSE + C_X] - M[m + X]) / (Math.PI / 4)) & 7;
      const sits = st === SIT && !(MOVE[STANDS] > 0 && MOVE[COME] > 0.2);
      if (st === SIT && !sits) M[m + STATE] = IDLE;
      rests = 0; does = 0; arm = armsNow(l, i); lift = MOVE[COME]; wag = MOVE[SWING]; dip = MOVE[KNEES] * 0.7; head = MOVE[AWAY];
      if (sits) seat = J[j + J_SEAT] >= 0 ? 1 : 0; else bits = lifted(i, l) | ((arm >> 3) << HIGH);
    } else if (st === CHAT) {
      const grp = J[j + J_GRP], role = J[j + J_ROLE], turned = script[(off + 5) & 255] % 3;              // the pair stands across the picture, or half turned to us or from us
      way = role === 2 ? 2 : TURNED[(face < 0 ? 3 : 0) + turned];
      if (g % grp === role) { does = script[(off + seg * 5) & 255] & 1 ? A_POINT : A_HOLD; }
      else if ((script[(off + seg * 3 + role) & 255] & 3) === 0) { swell(40, 62); head = V[OUT] * (role ? 0.5 : -0.5); }
    } else if (st === CHEER) {
      const beat = C[BEAT] === C[BEAT] ? C[BEAT] : live ? C[PLAYED] : V[TIME] * Math.max(2, 2 * Math.round(T / beatS / 2));
      const u = beat + M[m + X] * 0.006 + (off & 7) * 0.02, p = 0.5 - 0.5 * Math.cos((u - Math.floor(u)) * 2 * Math.PI);  // the beat runs through the crowd as a wave
      dip = p * p; wag = u / 2; rests = 0;
      const up = ((C[HANDS] === C[HANDS] ? C[HANDS] : 0.3) - (off & 127) / 127) / 0.08 + 1;                          // arms go up one after the other as `hands` grows
      does = up > 0 ? (off & 128 ? A_UP : own & 1 ? A_WAVE : A_CLAP) : own < 60 ? A_POCKETS : 0; arm = does; lift = up > 0 ? Math.min(1, up) * (1 - 0.2 * p) : Math.min(1, -up);
    } else if (st === SIT) {
      seat = J[j + J_SEAT] >= 0 ? 1 : 0; rests = own < 90 ? A_HOLD : 0;
      if ((g & 7) < 2) does = g & 1 ? A_POINT : A_WAVE; else if ((g & 7) < 5) { swell(15, 85); head = V[OUT] * (g & 64 ? 1 : -1); }
    } else {
      const k = g & 15;
      if (k < 7) { swell(12, 88); head = V[OUT] * (g & 64 ? 1 : -1); }
      else if (k === 7) does = A_POINT; else if (k === 8 && g > 128) does = A_WAVE; else if (k === 9) does = A_FOLD;
    }
    if (does === rests) does = 0;
    if (row === -2 && (st !== CHEER || !does)) {               // one gesture sinks before the other rises
      if (does && f * 100 > from && f * 100 < to) { arm = does; swell(from, to); lift = V[OUT]; } else if (rests) { arm = rests; lift = does ? Math.min(1, (f * 100 <= from ? from - f * 100 : f * 100 - to) / (e * 100)) : 1; }
    }
    if (row === -2) lift *= back;                              // (in a mood MOVE has seen to it)
    // who has just stopped, or is about to go on, lets the arms sink and looks ahead
    const calm = live ? 1 : Math.max(0, Math.min(1, V[STOOD] / 0.3));
    let up = arm ? Math.round(lift * calm * 7) : 0, turn = Math.round(head * calm * 3);
    if (live && V[TICK] > 0) {                                 // live, anything may cut in at any time: one gesture sinks from where it is, then the next one rises
      const was = M[m + BITS] | 0, a = (was & 7) | (st === SIT ? 0 : ((was >> HIGH) & 1) << 3), u = (was >> LIFT) & 7, h = ((was >> HEADS) & 7) - 3, by = pace(i, row >= 0 ? 60 : 30);
      if (a !== arm && u > 0) { arm = a; up = u - by; } else { const o = a === arm ? u : 0; up = o + Math.max(-by, Math.min(by, up - o)); }
      turn = h + Math.max(-by, Math.min(by, turn - h));
    }
    if (J[j + J_LAMP]) { arm = l.arm; up = 7; }
    if (bits || arm > 7) bits = (bits & (15 << S_SHIFT)) | ((arm >> 3) << HIGH);
    const was = sway(off, n ? (seg + n - 1) % n : seg - 1), now = sway(off, n ? seg % n : seg), weight = (was + (now - was) * Math.min(1, f / (2 * e))) * calm, b = q + (off & 15) / 16;
    if (live) { if (V[TICK] > 0) way = turned((M[m + BITS] >> WAY) & 7, way, pace(i, 20) ? 100 / Math.max(1, Math.abs(((way - ((M[m + BITS] >> WAY) & 7) + 12) & 7) - 4)) : 0); } else if (V[CAME] >= 0) way = st === CHAT ? turned(V[CAME], way, Math.min(100, (V[STOOD] * 350) | 0)) : V[CAME];
    M[m + PHASE] = wag - Math.floor(wag); M[m + FACE] = way > 2 && way < 6 ? -1 : 1;
    M[m + BITS] = (arm & 7) | bits | (Math.round(dip * 7) << 3) | (seat ? Math.min(31, seatPx(i)) << S_SHIFT : 0) | (up << LIFT) | ((turn + 3) << HEADS) | (way << WAY)
      | ((b - Math.floor(b) < 0.45 ? 1 : 0) << BREATH) | ((st === SIT ? 1 : Math.round(weight) + 1) << WEIGHT);
  };
  /** px of leg between a seat and the ground it is over: to the lane when that is right below, else hanging free @param {number} i */
  const seatPx = (i) => {
    const l = lanes[laneOf[i]], h = Math.max(2, Math.round(M[i * STRIDE + HT] * 0.3)), q = l.seats[J[i * JN + J_SEAT]], d = Math.round(M[i * STRIDE + Y]) - Math.round(q[1]);
    return d >= 2 && d <= h + 1 ? d : h;
  };

  /** Put a member that stays in place where it is. @param {Lane} l @param {number} i */
  const show = (l, i) => {
    const j = i * JN, q = i * SW, m = i * STRIDE;
    if (l.net) return;
    const tr = l.ways[0].tr, k = placeOn(tr, S[q + S_P], S[q + S_OX]);
    M[m + X] = P2[0]; M[m + Y] = P2[1]; M[m + STATE] = J[j + J_ST];
    if (l.flat) {                                              // seen from above it stands along its way, or turned to what it watches
      if (J[j + J_LOOKS]) M[m + FACE] = Math.round(Math.atan2(S[q + S_WY] - P2[1], S[q + S_WX] - P2[0]) / (Math.PI / 4)) & 7;
      else M[m + FACE] = (tr.head[k] + ((J[j + J_GRP] > 1 ? J[j + J_FACE] : J[j + J_DIR]) > 0 ? 0 : 4)) & 7;
    }
    if (J[j + J_ST] === SIT && J[j + J_SEAT] >= 0) {
      // y is where the shins end: on the lane's ground, or hanging over an edge
      const s = l.seats[J[j + J_SEAT]], h = Math.max(2, Math.round(M[m + HT] * 0.3)), d = Math.round(P2[1]) - Math.round(s[1]);
      M[m + X] = s[0]; M[m + Y] = d >= 2 && d <= h + 1 ? P2[1] : s[1] + h;
    }
  };

  // ---- a loop: closed form ---------------------------------------------------------------------------------------------

  /** Everybody at time V[TIME] of the loop. */
  const loopStep = () => {
    const u = V[TIME], dt = V[TICK];
    let moved = 0; happens();
    for (let i = 0; i < N; i++) {
      const j = i * JN, m = i * STRIDE, b = i * KN, st = J[j + J_ST], rate = K[b + K_RATE];
      V[CLOCK] = u * J[j + J_SEG];
      const l = lanes[laneOf[i]];
      if (st > SKATE) { V[STOOD] = 1e9; V[CAME] = -1; if (nCauses || l.mood || st === CHEER) { show(l, i); M[m + PHASE] = 0; } gesture(i, st, J[j + J_FACE]); continue; }
      const tr = l.ways[J[j + J_TR]].tr, mode = J[j + J_GK], v = K[b + K_V], len = K[b + K_LEN];
      const ph = K[b + K_PH] + rate * u, lap = (ph - Math.floor(ph)) * K[b + K_LAP] * v;                    // how far it would be had it never stopped
      let d = lap, rest = rate > 0 ? -1 : 0, hold = 0;
      for (let a = 0, e = b + K_S; a < K[b + K_N]; a++, e += 2) {
        if (d < K[e]) break;
        const w = K[e + 1] * v;
        if (d < K[e] + w) { rest = (d - K[e]) / v; hold = K[e + 1]; d = K[e]; break; }
        d -= w;
      }
      if (rest < 0) moved += v;
      const half = len * 0.5, back = mode === TURN && (d > half || (d === half && rest > hold * 0.5));
      let dir = J[j + J_DIR], s = d - K[b + K_GAP], lat = K[b + K_LAT];
      if (mode === TURN) { s = K[b + K_FROM] + (d > half ? len - d : d) - K[b + K_GAP]; if (back) dir = -dir; }
      else if (mode === RING) { if (s < 0) s += tr.len; if (dir < 0) s = tr.len - s; }
      else if (dir < 0) s = tr.len - s;
      if (l.net) {                                              // on its side of the way, on the middle line where it turns round
        const e = mode === TURN ? Math.min(s - K[b + K_FROM], K[b + K_FROM] + len * 0.5 - s) : 9;
        lat *= dir * Math.min(1, e / (l.road ? 3 : 9)) * (l.files ? 1 : 0.78 + 0.22 * Math.sin(6.283185307179586 * (3 * d / len) + (J[j + J_OFF] & 255)));
      }
      const a = placeOn(tr, s, lat), c = d * K[b + K_CYC] + (l.bank ? 0.31 + J[j + J_ROLE] * 0.5 : J[j + J_ROLE] * 0.4);   // (folk stop with one foot beside the other)
      M[m + X] = P2[0]; M[m + Y] = P2[1]; M[m + PHASE] = c - Math.floor(c); M[m + STATE] = st;
      M[m + LOAD] = back ? J[j + J_HOME] + 1 : J[j + J_OUT] + 1;
      if (l.sprite) { if (rest >= 0) M[m + STATE] = IDLE; M[m + FACE] = dir > 0 ? tr.head[a] : (tr.head[a] + 4) & 7; M[m + BITS] = mode === ONE_WAY && (s < 0 || s > tr.len) ? HIDDEN : 0; continue; }
      const duo = J[j + J_GRP] > 1, face = tr.face[a] * (l.bank && duo && rest >= 0 ? J[j + J_DIR] : dir), vw = tr.view[a];                // (two who talk keep facing each other while they rest)
      if (rest >= 0) {                                         // it stands: looks about, or the two turn to each other
        M[m + STATE] = duo ? CHAT : IDLE;
        if (l.bank) {                                          // folk keep to their way, and turn round in the middle of a rest at its end
          const on = tr.head[a], off = (on + 4) & 7, near = mode === TURN && d < 0.01, far = mode === TURN && Math.abs(d - half) < 0.01;
          V[STOOD] = rate > 0 ? Math.min(rest, hold - rest) : 1e9;
          V[CAME] = rate <= 0 ? -1 : near || far ? turned(near ? off : on, near ? on : off, Math.max(0, Math.min(100, 50 + ((rest - hold / 2) * 330 | 0)))) : dir > 0 ? on : off;
        }
        gesture(i, duo ? CHAT : IDLE, duo && J[j + J_ROLE] === 0 ? -face : face);
        if (mode === ONE_WAY && (s < 0 || s > tr.len)) M[m + BITS] = HIDDEN;
        continue;
      }
      M[m + FACE] = face;
      M[m + BITS] = (l.bank ? strides(l, j, mode === TURN ? wayRound(b, d | 0, tr.head[a], dir) : dir > 0 ? tr.head[a] : (tr.head[a] + 4) & 7) : (vw ? (dir > 0 ? vw : 3 - vw) << V_SHIFT : 0) | (J[j + J_LAMP] ? l.arm | RAISED : 0)) | (mode === ONE_WAY && (s < 0 || s > tr.len) ? HIDDEN : 0);
      if (nCauses) hailed(i, st);
    }
    V[MOVED] = moved * dt;
  };

  // ---- live: they decide for themselves --------------------------------------------------------------------------------

  /** usual seconds of each state */
  const LAST = [9, 5, 12, 5, 8, 16, 8];
  /** a new pace, side, look: somebody new comes in @param {Lane} l @param {number} i */
  const renew = (l, i) => {
    M[i * STRIDE + LOOK] = Math.floor(U * roll(i) * l.looks.length); M[i * STRIDE + HT] = l.h0 + (l.h1 - l.h0) * U * roll(i);
    J[i * JN + J_OFF] = Math.floor(U * roll(i) * 256);
    if (l.kids > 0) J[i * JN + J_KID] = U * roll(i) < l.kids ? 1 + Math.floor(U * roll(i) * l.looks.length) : 0;
  };
  const stride = (/** @type {Lane} */ l, /** @type {number} */ i, /** @type {number} */ st) => { S[i * SW + S_V] = (l.sprite ? l.sprite.pace * UK : PACE[st] * (l.vary ? M[i * STRIDE + HT] : l.hm)) * l.speed * (l.slow + l.more * U * roll(i)); };
  /** the row of a walker: right-goers on odd ones, left-goers on even ones, all on the one there is without depth @param {Lane} l @param {number} i */
  const row = (l, i) => {
    if (!l.row) return;
    const d = J[i * JN + J_DIR] > 0 && l.twoWay ? 1 : 0;
    S[i * SW + S_LAT] = l.depth < 1 ? 0 : -(l.depth < 2 ? d : 2 * Math.floor(U * roll(i) * Math.ceil(l.depth / 2)) + d);
  };
  const mover = (/** @type {Lane} */ l) => (l.mix[WALK] > 0 || l.mix[RUN] + l.mix[SKATE] === 0 ? WALK : l.mix[SKATE] > 0 ? SKATE : RUN);

  /** A walker somewhere on its lane at the start. @param {Lane} l @param {number} i @param {number} [at] 0..1 of the lane, −1 = anywhere @param {number} [file] */
  const stroll = (l, i, at = -1, file = -1) => {
    const q = i * SW, j = i * JN, w = l.halts.every;
    if (file >= 0) J[j + J_DIR] = marches(l, file);
    S[q + S_P] = (at < 0 ? rng() : at) * l.ways[0].tr.len; S[q + S_OX] = S[q + S_LAT] = sideOf(l, J[j + J_DIR], file); S[q + S_T] = 12 * rng(); S[q + S_CLK] = 20 * rng();
    if (w) S[q + S_OY] = (w[0] + w[1]) * rng();
    stride(l, i, J[j + J_ST]);
  };

  /** What now? @param {Lane} l @param {number} i @param {number} a its place in byPlace */
  const choose = (l, i, a) => {
    const j = i * JN, q = i * SW;
    if (J[j + J_SEAT] >= 0) { l.taken[J[j + J_SEAT]] = 0; J[j + J_SEAT] = -1; }
    J[j + J_GK] = G_NONE; J[j + J_GRP] = 1; J[j + J_ROLE] = 0; J[j + J_LOOKS] = l.watch ? 1 : 0;
    let sum = 0, st = 0;
    for (let k = 0; k < 7; k++) sum += l.mix[k] / LAST[k];
    for (let v = U * roll(i) * sum; st < 6 && (v -= l.mix[st] / LAST[st]) >= 0;) st++;
    S[q + S_T] = LAST[st] * (0.6 + 0.8 * U * roll(i));
    if (st === SIT && l.seats.length) {
      let best = -1, bd = 1e9;
      for (let k = 0; k < l.seats.length; k++) { const d = Math.abs(l.seats[k][0] - M[i * STRIDE + X]); if (!l.taken[k] && d < bd && (!l.oneWay || seatAt(l, k) >= S[q])) { bd = d; best = k; } }
      if (best < 0) st = IDLE;
      else { l.taken[best] = 1; J[j + J_GK] = G_SEAT; J[j + J_GX] = best; S[q + S_GO] = seatAt(l, best); st = mover(l); }
    } else if (st === CHAT) {
      const gap = Math.max(3, Math.round(M[i * STRIDE + HT] * 0.6)), least = l.oneWay ? gap : -1e9;   // one way: with somebody ahead
      let mate = -1;
      for (let k = 1; k < 8 && mate < 0; k++) for (let e = -1; e < 2; e += 2) {
        const b = a + e * k;
        if (mate >= 0 || b < l.first || b >= l.first + l.count) continue;
        const p = byPlace[b];
        if (p !== i && J[p * JN + J_GK] === G_NONE && (J[p * JN + J_ST] === WALK || J[p * JN + J_ST] === IDLE) && Math.abs(S[p * SW] - S[q]) < 60 * UK && S[p * SW] - S[q] >= least) mate = p;
      }
      if (mate < 0) st = IDLE;
      else {
        const p = mate * JN;
        J[p + J_ST] = IDLE; J[p + J_GK] = G_AWAIT; J[p + J_GX] = i; S[mate * SW + S_T] = 12;
        J[j + J_GK] = G_TALK; J[j + J_GX] = mate; S[q + S_GO] = S[mate * SW] + (S[q] < S[mate * SW] ? -gap : gap); S[q + S_LAT] = S[mate * SW + S_LAT]; st = mover(l);
      }
    }
    if (st <= SKATE && J[j + J_GK] === G_NONE) { if (l.oneWay) J[j + J_DIR] = 1; else if (l.twoWay && !l.column && U * roll(i) < 0.4) J[j + J_DIR] = -J[j + J_DIR]; row(l, i); }
    if (st <= SKATE) stride(l, i, st); else J[j + J_FACE] = (U * roll(i) < 0.7 ? J[j + J_DIR] : -J[j + J_DIR]) * faceAt(l, i);
    J[j + J_ST] = st;
  };
  /** the place on the lane nearest a seat @param {Lane} l @param {number} k */
  const seatAt = (l, k) => {
    const tr = l.ways[0].tr; let s = 0, d = 1e9;
    for (let a = 0; a <= tr.len; a += 2) { placeOn(tr, a, 0); const e = Math.abs(P2[0] - l.seats[k][0]) + 0.2 * Math.abs(P2[1] - l.seats[k][1]); if (e < d) { d = e; s = a; } }
    return s;
  };

  /** It is where it wanted to be. @param {Lane} l @param {number} i */
  const arrive = (l, i) => {
    const j = i * JN, q = i * SW, gk = J[j + J_GK], x = J[j + J_GX];
    if (gk === G_SEAT) { J[j + J_ST] = SIT; J[j + J_SEAT] = x; J[j + J_GK] = G_NONE; S[q + S_T] = LAST[SIT] * (0.6 + 0.8 * U * roll(i)); if (l.seats[x][3] !== undefined) J[j + J_FACE] = Math.cos(l.seats[x][3]) < 0 ? -1 : 1; }
    else if (gk === G_TALK) {
      const p = x * JN, ok = J[p + J_GK] === G_AWAIT && J[p + J_GX] === i, left = l.flat ? S[q] < S[x * SW] : M[i * STRIDE + X] < M[x * STRIDE + X];
      J[j + J_GK] = G_NONE; J[j + J_ST] = ok ? CHAT : IDLE; S[q + S_T] = LAST[CHAT] * (0.6 + 0.8 * U * roll(i));
      if (ok) {
        J[p + J_GK] = G_NONE; J[p + J_ST] = CHAT; S[x * SW + S_T] = S[q + S_T]; S[x * SW + S_CLK] = S[q + S_CLK]; J[p + J_OFF] = J[j + J_OFF];
        J[j + J_GRP] = J[p + J_GRP] = 2; J[j + J_ROLE] = 0; J[p + J_ROLE] = 1; J[j + J_LOOKS] = J[p + J_LOOKS] = 0; J[j + J_FACE] = left ? 1 : -1; J[p + J_FACE] = left ? -1 : 1;
      }
    } else { J[j + J_ST] = l.mix[CHEER] > 0 || U * roll(i) < 0.25 ? CHEER : IDLE; J[j + J_LOOKS] = 1; S[q + S_T] = 1e9; }   // gathered: it stays and watches
  };

  /** Something has reached member i for the first time: does he stop for it, if he walks? Who stands stays until it is over. How fast he goes on → V[HURRY] @param {Lane} l @param {number} i */
  const notice = (l, i) => {
    const j = i * JN, q = i * SW; now(i); const row = reached(causes, nCauses, i);
    if (row < 0) return;
    const no = causes[row * CAUSE + C_NO], mood = moods[causes[row * CAUSE + C_MOOD]], gk = J[j + J_GK];
    V[HURRY] = mood.pace;
    if (J[j + J_TOLD] === no) return;
    J[j + J_TOLD] = no;
    if (l.net) { if (gk !== G_FLEE && gk !== G_GATHER && toss(i, 9, no) < mood.halt * ONE) S[q + S_T] = Math.max(S[q + S_T], MOVE[LEFT]); return; }
    const secs = MOVE[LEFT] + (J[j + J_KID] > 0 ? 1 : 0.2);     // (a child on the shoulders is put down first)
    if (J[j + J_ST] > SKATE) { S[q + S_T] = Math.max(S[q + S_T], secs); return; }
    if (gk !== G_NONE || toss(i, 9, no) >= mood.halt * ONE) return;
    J[j + J_ST] = IDLE; J[j + J_GRP] = 1; J[j + J_ROLE] = 0; J[j + J_FACE] = J[j + J_DIR] * faceAt(l, i); S[q + S_T] = secs; S[q + S_CLK] = 0;
  };

  /** One tick (V[TICK]) of the people of a lane. @param {Lane} l */
  const onLine = (l) => {
    const dt = V[TICK], way = l.ways[0], tr = way.tr, len = tr.len, end = l.first + l.count, w = l.halts.every, turn = way.mode === TURN ? l.halts.turn : null;
    let moved = 0;
    for (let a = l.first + 1; a < end; a++) {                  // nearly in order already: one pass
      const i = byPlace[a], s = S[i * SW]; let b = a - 1;
      while (b >= l.first && S[byPlace[b] * SW] > s) { byPlace[b + 1] = byPlace[b]; b--; }
      byPlace[b + 1] = i;
    }
    for (let a = l.first; a < end; a++) {
      const i = byPlace[a], j = i * JN, q = i * SW, m = i * STRIDE;
      S[q + S_CLK] += dt; S[q + S_T] -= dt; V[HURRY] = 1;
      if (nCauses) notice(l, i);
      if (J[j + J_ST] > SKATE && S[q + S_T] <= 0 && !J[j + J_AWAY]) choose(l, i, a);
      const st = J[j + J_ST], gk = J[j + J_GK];
      if (st === J[j + J_WAS]) S[q + S_BEEN] += dt; else { S[q + S_BEEN] = 0; J[j + J_WAS] = st; }
      if (st > SKATE) { S[q + S_NOW] = 0; show(l, i); M[m + PHASE] = 0; V[CLOCK] = S[q + S_CLK] / 2.7; gesture(i, st, J[j + J_FACE]); continue; }
      let dir = J[j + J_DIR], v = S[q + S_V] * V[HURRY], here = false, up = 0;
      if (gk === G_FLEE) {
        if (S[q + S_T] > S[q + S_GO]) { v = 0; up = A_UP | RAISED; }   // the moment before it runs
        else if (S[q + S_T] <= 0) { J[j + J_GK] = G_NONE; J[j + J_ST] = mover(l); if (l.oneWay) J[j + J_DIR] = 1; stride(l, i, J[j + J_ST]); row(l, i); S[q + S_T] = 3 + 6 * U * roll(i); }
      } else if (gk !== G_NONE) {
        let d = S[q + S_GO] - S[q + S_P];
        if (tr.closed) d -= Math.round(d / len) * len;
        dir = J[j + J_DIR] = d < 0 ? -1 : 1;
        if (Math.abs(d) <= v * dt + 0.01) { S[q + S_P] = S[q + S_GO]; here = true; }
      } else if (S[q + S_T] <= 0 && (!l.bank || Math.abs(2 * S[q + S_RUN] - Math.floor(2 * S[q + S_RUN]) - 0.64) < 0.1)) { choose(l, i, a); a--; S[q + S_CLK] -= dt; S[q + S_T] += dt; continue; }
      if (here) { arrive(l, i); a--; S[q + S_CLK] -= dt; S[q + S_T] += dt; continue; }
      if (gk !== G_FLEE) for (let b = a + dir; b >= l.first && b < end; b += dir) {   // slow down behind somebody on the same row
        const p = byPlace[b], d = (S[p * SW] - S[q]) * dir;
        if (d > l.apart) break;
        if (J[p * JN + J_DIR] === dir && J[p * JN + J_ST] <= SKATE && Math.abs(S[p * SW + S_LAT] - S[q + S_LAT]) < 2) { v = Math.min(v, S[p * SW + S_NOW] * (d > l.apart * 0.6 ? 1 : 0.8)); break; }
      }
      if ((w || turn) && gk === G_NONE && v > 0) {             // stops on the way, and where it turns round
        if (S[q + S_FEAR] > 0) { S[q + S_FEAR] -= dt; v = 0; } else if (w) {
          S[q + S_OY] -= v * dt;
          if (S[q + S_OY] < 0) { S[q + S_OY] = w[0] + w[1] * U * roll(i); S[q + S_FEAR] = l.halts.secs[0] + l.halts.secs[1] * U * roll(i); }
        }
      }
      S[q + S_NOW] = v; S[q + S_P] += dir * v * dt; S[q + S_RUN] += v * dt; moved += v * dt;
      if (tr.closed) S[q + S_P] -= Math.floor(S[q + S_P] / len) * len;
      else if (S[q + S_P] < 0 || S[q + S_P] > len) {
        const over = l.vary ? 0 : dir < 0 ? -S[q + S_P] : S[q + S_P] - len;                         // who keep one pace keep their distance
        if (way.mode === TURN) { S[q + S_P] = dir < 0 ? over : len - over; if (gk === G_FLEE) S[q + S_NOW] = 0; else { J[j + J_DIR] = -dir; row(l, i); if (turn) S[q + S_FEAR] = l.column ? inStep(l, st, turn) : turn[0] + turn[1] * U * roll(i); } }
        else {                                                 // gone; somebody else comes in
          const d = l.column ? dir : l.twoWay && U * roll(i) < 0.5 ? -1 : 1;
          if (gk === G_FLEE) { J[j + J_GK] = G_NONE; J[j + J_ST] = mover(l); }
          J[j + J_DIR] = d; S[q + S_P] = d > 0 ? over : len - over; renew(l, i); row(l, i); stride(l, i, J[j + J_ST]); S[q + S_T] = 6 + 8 * U * roll(i); S[q + S_OX] = S[q + S_LAT];
        }
      }
      S[q + S_OX] += Math.max(-9 * dt, Math.min(9 * dt, S[q + S_LAT] - S[q + S_OX]));
      const k = placeOn(tr, S[q + S_P], S[q + S_OX]), vw = tr.view[k], sp = l.sprite;
      const gait = st === WALK && V[HURRY] > 1.5 ? RUN : st;     // who is in a hurry runs
      if (l.bank) S[q + S_RUN] += (v * dt) / cycleOf(l, gait, (l.vary ? M[m + HT] : l.hm) * sizeAt(l, P2[1])) - v * dt;
      const c = l.bank ? S[q + S_RUN] : S[q + S_RUN] / (sp ? sp.step * sp.frames : CYCLE[gait] * (l.vary ? M[m + HT] : l.hm));
      M[m + X] = P2[0]; M[m + Y] = P2[1]; M[m + STATE] = v > 0 ? gait : IDLE; M[m + PHASE] = c - Math.floor(c);
      if (sp) { M[m + FACE] = dir > 0 ? tr.head[k] : (tr.head[k] + 4) & 7; M[m + BITS] = 0; continue; }
      M[m + FACE] = tr.face[k] * dir;
      M[m + BITS] = l.bank ? (up ? UPRIGHT | (tr.head[k] << WAY) | up : strides(l, j, dir > 0 ? tr.head[k] : (tr.head[k] + 4) & 7)) : up || ((vw ? (dir > 0 ? vw : 3 - vw) << V_SHIFT : 0) | (J[j + J_LAMP] ? l.arm | RAISED : 0));
      if (nCauses && gk !== G_FLEE) hailed(i, st);
    }
    V[MOVED] += moved;
  };

  /** Anything may cut in at any moment, a fright, a way to go: a child on the shoulders comes down in its own time all the same. @param {Lane} l */
  const shoulders = (l) => {
    for (let i = l.first; i < l.first + l.count; i++) if (J[i * JN + J_KID] > 0) {
      const q = i * SW + S_KID, m = i * STRIDE, bits = M[m + BITS] | 0, stands = M[m + STATE] !== SIT, up = stands && ((bits & 7) | (((bits >> HIGH) & 1) << 3)) === A_LIFT ? (bits >> LIFT) & 7 : 0;
      S[q] = V[TICK] > 0 ? Math.max(S[q] - V[TICK] * 9, Math.min(up, S[q] + V[TICK] * 14)) : up;
      if (stands && S[q] >= 0.5) M[m + BITS] = (bits & ~(7 | RAISED | (1 << HIGH))) | (A_LIFT & 7) | ((A_LIFT >> 3) << HIGH) | (Math.round(S[q]) << LIFT);
    }
  };
  /** One tick of everybody. */
  const liveStep = () => { happens(); for (let i = 0; i < lanes.length; i++) { const l = lanes[i]; if (l.net) nets.traffic(l, nCauses > 0); else onLine(l); if (l.kids > 0) shoulders(l); } };

  const nets = onNet({ N, seed, S, J, K, M, V, lanes, laneOf, rng: () => rng(), roll, pick, born, mate, twin, pack, sideOf, stride, renew, paceOf, cycleOf, inStep, notice, strides, hailed });
  nets.share();

  // ---- the kit ---------------------------------------------------------------------------------------------------------

  const FS = { blend: 'alpha', lit: false, gain: 1, z: 0.4 }, MS = { row: 1, stretch: 1, src: [0, 0], gap: 0.2, fade: 0.6, jitter: 0, smear: 0, dx: 0 };
  const L = { x: 0.5, y: 0.5, color: [1, 1, 1], intensity: 0.5, radius: 34, kind: 'point', gi: 0, name: 'crowd' };
  const lampColor = lanes.map((l) => (l.carry ? hexToLinear(l.carry.color ?? 0xffc46a) : L.color));
  const box = planes.length ? [-Infinity, -Infinity, Infinity, Infinity]
    : lanes.reduce((b, l) => [Math.min(b[0], l.box[0]), Math.min(b[1], l.box[1]), Math.max(b[2], l.box[2]), Math.max(b[3], l.box[3])], [1e9, 1e9, -1e9, -1e9]);
  const bounds = new Float32Array(4);
  /** (lanes on planes of their own: always near, and the kit leaves out who is off the view) */
  const bound = () => {
    const far = Math.max(...lanes.map((l) => l.reach)), sideways = Math.max(16, far), over = Math.max(20, far);
    bounds.set(planes.length ? box : [box[0] - sideways, box[1] - over, box[2] - box[0] + 2 * sideways, box[3] - box[1] + over + Math.max(12, far)]);
  };
  bound();
  const dueOf = (/** @type {Cause} */ c) => { setCause(new Float64Array(CAUSE), 0, c, c.at ?? 0, 0, 0, 0, 0); return { mood: numberOf(c.mood), far: farthest(c) }; };
  /** something that has its time: a mistake in it shows now @param {Cause} c */
  const scheduled = (c) => { due.push(dueOf(c)); schedule.push(c); measure(true); bound(); if (T >= 0) start(T); };
  /** what each cue has put into the schedule @type {Map<any, Cause[]>} */ const ears = new Map();
  /** a cue that is no longer in the scene: nobody waits for it @param {any} c */
  const forget = (c) => {
    for (const q of ears.get(c) ?? []) { const i = schedule.indexOf(q); schedule.splice(i, 1); due.splice(i, 1); }
    ears.delete(c);
  };

  // ---- what others take from them
  /** 0–7, eighths of a turn from right by down: the way one goes or looks @param {number} i @param {number} m its row */
  const headed = (i, m) => { if (lanes[laneOf[i]].sprite) return M[m + FACE]; const v = (M[m + BITS] >> V_SHIFT) & 3; return v === 1 ? 2 : v === 2 ? 6 : M[m + FACE] < 0 ? 4 : 0; };
  /** px/s it goes now @param {number} i @param {number} m its row */
  const paceNow = (i, m) => (M[m + STATE] > SKATE || M[m + BITS] & HIDDEN ? 0 : T > 0 ? K[i * KN + K_V] : !lanes[laneOf[i]].net ? S[i * SW + S_NOW] : S[i * SW + S_T] > 0 ? 0 : S[i * SW + S_V]);
  const F = { x: new Float32Array(N), y: new Float32Array(N), vx: new Float32Array(N), vy: new Float32Array(N) }, swept = airOf(F, () => N);
  /** the air is that of this tick */ let aired = false;
  /** a foot comes down where a half of a step begins (a sprite has wheels, or six feet: none) */
  const feet = () => {
    TO.clear(); aired = false;
    for (const l of lanes) if (!l.sprite || l.draw) for (let i = l.first, m = i * STRIDE; i < l.first + l.count; i++, m += STRIDE) {
      const half = M[m + STATE] <= RUN && !(M[m + BITS] & HIDDEN) ? (M[m + PHASE] * 2) | 0 : -1;
      if (half >= 0 && HALF[i] >= 0 && half !== HALF[i]) TO.add(M[m + X], M[m + Y], paceNow(i, m), Math.max(1, Math.round(M[m + HT] * sizeAt(l, M[m + Y]) * 0.15)), i);
      HALF[i] = half;
    }
  };

  const kit = {
    kind: 'walking', count: N, reactive: true, members: M, planes, lit: false,
    bounds, stat: new Float32Array(2), /** they are heard by their mood (life.cue) */ answers: ['ear', null],

    /** @param {LiveCtx} ctx */
    attach(ctx) {
      if (/** @type {any} */ (kit).plane && planes.length) throw new Error('walking: these have lanes on planes of their own; they cannot be put on another');
      const loop = ctx.v[CLOOP] > 0 ? ctx.v[CLOOP] : 0;
      if (loop !== T) start(loop);
    },
    /** life.attach: it rides something @param {any} _by */
    carried(_by) { carried = true; },
    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      const loop = ctx.v[CLOOP] > 0 ? ctx.v[CLOOP] : 0;
      if (ctx.cues && ears.size) { const n = ears.size; for (const c of ears.keys()) if (!ctx.cues.includes(c)) forget(c); if (ears.size < n && loop > 0) start(loop); }
      if (loop !== T) start(loop);
      V[LEVEL] = 1; V[TICK] = dt; V[MOVED] = 0;
      if (T > 0) { const u = ctx.v[CT] / T; V[TIME] = u - Math.floor(u); loopStep(); feet(); kit.stat[0] = V[MOVED]; return; }
      const d = ctx.dist;
      for (let r = 0, k = 0; d && r < d.n; r++, k += DSTRIDE) {   // an impact: whoever stands in it runs
        if (d.data[k + 7] === D_IMPACT) kit.scatter(d.data[k] + d.data[k + 2] * 0.5, d.data[k + 1] + d.data[k + 3] * 0.5, d.data[k + 2] * 0.5);
      }
      C[PLAYED] += dt / beatS;
      const was = PAST[CLOCKED], now = PAST[CLOCKED] = Math.max(0, was) + (was < 0 ? 0 : dt);
      for (let k = 0; k < schedule.length; k++) {                // what is due since the last tick
        const c = schedule[k], at = c.at ?? 0, every = c.every ?? 0, n = every > 0 ? Math.floor((now - at) / every + 1e-9) : now >= at ? 0 : -1;
        if (n >= 0 && n > (every > 0 ? Math.floor((was - at) / every + 1e-9) : was >= at ? 0 : -1)) happen(c, at + n * every, due[k]);
      }
      liveStep(); feet();
      kit.stat[0] = V[MOVED];
    },
    /** Where member i is and which way it goes or looks, by eighths: x, y of its feet, radians. Without i the one at share u of them. @param {number} u @param {any} out @param {number} [i] */
    at(u, out, i = Math.min(N - 1, Math.floor(u * N))) { const m = i * STRIDE; out[0] = M[m + X]; out[1] = M[m + Y]; if (out.length > 2) out[2] = (headed(i, m) * Math.PI) / 4; },
    /** The air they carry along: px/s at (x, y). A WindFn. @param {number} x @param {number} y @param {any} out */
    wind(x, y, out) {
      if (!aired) {
        aired = true;
        for (let i = 0, m = 0; i < N; i++, m += STRIDE) { const v = paceNow(i, m), a = (headed(i, m) * Math.PI) / 4; F.x[i] = M[m + X]; F.y[i] = M[m + Y]; F.vx[i] = v * Math.cos(a); F.vy[i] = v * Math.sin(a); }
        swept.moved();
      }
      swept(x, y, out);
    },

    /**
     * Live: the n nearest on the play plane come to (x, y) and stay round it, watching (y picks the lane, and the node of a net, round which they mill;
     * left out, or NaN: the nearest along x); on a net with `load` in hand. Returns how many are on their way.
     * @param {number} x @param {number} [at] y px @param {number} [r] px @param {number} [n] @param {string} [load] a name from the loads they have
     */
    gather(x, at, r = 24 * UK, n = 12, load) {
      const y = at === at && at !== null ? at : undefined;
      if (T !== 0) return 0;
      let got = 0;
      // the lane this is on: the one that passes nearest
      let l = null, near = 1e9, s0 = 0;
      for (const q of lanes) {
        if (q.plane || !q.count) continue;
        if (q.net) { for (let k = 0; k < q.net.names.length; k++) { const d = Math.abs(q.net.x[k] - x) + Math.abs(q.net.y[k] - (y ?? q.net.y[k])); if (d < near) { near = d; l = q; s0 = k; } } continue; }
        const tr = q.ways[0].tr;
        for (let s = 0; s <= tr.len; s += 2) { placeOn(tr, s, 0); const d = Math.abs(P2[0] - x) + Math.abs(P2[1] - (y ?? P2[1])); if (d < near) { near = d; l = q; s0 = s; } }
      }
      if (!l) return 0;
      const brings = load !== undefined && l.net ? l.names.indexOf(load) : -1;
      if (load !== undefined && brings < 0) throw new Error(`walking: gather with "${load}" needs a net, and a sprite or others who carry it (has.loads)`);
      const wy = y ?? (l.net ? l.net.y[s0] : (placeOn(l.ways[0].tr, s0, 0), P2[1] - l.depth / 2));
      for (; got < n; got++) {                                 // the nearest that are free
        let best = -1, bd = 1e12;
        for (let i = l.first; i < l.first + l.count; i++) {
          const gk = J[i * JN + J_GK]; if (gk === G_GATHER || gk === G_FLEE || gk === G_TALK || gk === G_AWAIT) continue;
          const d = (M[i * STRIDE + X] - x) ** 2 + (M[i * STRIDE + Y] - wy) ** 2;
          if (d < bd) { bd = d; best = i; }
        }
        if (best < 0) break;
        J[best * JN + J_GK] = G_GATHER; scratch[got] = best;
      }
      for (let a = 1; a < got; a++) { const i = scratch[a]; let b = a - 1; while (b >= 0 && S[scratch[b] * SW] > S[i * SW]) { scratch[b + 1] = scratch[b]; b--; } scratch[b + 1] = i; }
      for (let a = 0; a < got; a++) {
        const i = scratch[a], j = i * JN, q = i * SW;
        S[q + S_WX] = x; S[q + S_WY] = wy;
        if (l.net) { J[j + J_GX] = s0; J[j + J_SEG] = 0; S[q + S_WX] = r; S[q + S_T] = 0; S[q + S_FEAR] = Math.max(S[q + S_FEAR], 2.5); if (load !== undefined) J[j + J_OUT] = J[j + J_HOME] = brings; continue; }
        leave(l, i);
        // places in the order they stand in now, so that nobody has to pass another; a little room in the middle
        const u = got > 1 ? (a / (got - 1)) * 2 - 1 : -1, room = Math.min(r * 0.4, 6 * UK), s = s0 + Math.sign(u || 1) * (room + (r - room) * Math.abs(u)), len = l.ways[0].tr.len;
        S[q + S_GO] = l.ways[0].tr.closed ? ((s % len) + len) % len : Math.min(len, Math.max(0, s));
        J[j + J_GK] = G_GATHER; J[j + J_ST] = mover(l); stride(l, i, J[j + J_ST]); S[q + S_V] *= 1.4; S[q + S_T] = 1e9;
      }
      kit.stat[1] += got;
      return got;
    },
    /**
     * Live: all within r px of (x, y) run away from it for 1.5 to 3.5 s (y NaN: within r px along x; without arguments: all of them). Returns how many.
     * @param {number} [x] @param {number} [y] @param {number} [r]
     */
    scatter(x = NaN, y = NaN, r = 60 * UK) {
      if (T !== 0) return 0;
      let got = 0;
      for (const l of lanes) {
        if (l.plane) continue;
        for (let i = l.first; i < l.first + l.count; i++) {
          const j = i * JN, q = i * SW, dx = M[i * STRIDE + X] - x, dy = M[i * STRIDE + Y] - y, d = Math.sqrt((dx === dx ? dx * dx : 0) + (dy === dy ? dy * dy : 0));
          if (x === x && !(d <= r)) continue;
          got++;
          S[q + S_WX] = x === x ? x : M[i * STRIDE + X] + J[j + J_DIR]; S[q + S_WY] = y === y ? y : M[i * STRIDE + Y];
          if (l.net) {
            const e = l.net.edges[J[j + J_TR]], a = placeOn(e, S[q + S_P], 0), dir = J[j + J_DIR], b = Math.min(e.n - 1, a + 1);
            if (((e.x[b] - e.x[a]) * dx + (e.y[b] - e.y[a]) * (dy === dy ? dy : 0)) * dir < 0) nets.face(j, -dir);
            J[j + J_GK] = G_FLEE; S[q + S_FEAR] = 1.5 + 2 * U * roll(i); S[q + S_T] = 0; J[j + J_SEG] = 0;
            continue;
          }
          leave(l, i);
          const tr = l.ways[0].tr, k = placeOn(tr, S[q + S_P], 0), side = (x === x ? dx : J[j + J_DIR]) * (tr.sy[k] < 0 ? -1 : 1);
          J[j + J_DIR] = side < 0 ? -1 : 1; J[j + J_ST] = mover(l) === SKATE ? SKATE : RUN; J[j + J_GK] = G_FLEE; row(l, i); stride(l, i, RUN);
          S[q + S_GO] = 1.5 + 2 * U * roll(i); S[q + S_T] = S[q + S_GO] + d / 400 + 0.2 * U * roll(i);
        }
      }
      kit.stat[1] += got;
      return got;
    },
    /**
     * Live: the gathered go on with their day; returns how many. With a place only those who were called to within r px of it: a crew that is done, while
     * the others stay at work. @param {number} [x] @param {number} [y] left out: along x alone @param {number} [r] px
     */
    release(x = NaN, y = NaN, r = 24 * UK) {
      let got = 0;
      if (T === 0) for (const l of lanes) for (let i = l.first; i < l.first + l.count; i++) {
        const j = i * JN, q = i * SW;
        if (J[j + J_GK] !== G_GATHER) continue;
        if (x === x) {
          // (on a net they are called to a node, on a lane to the place itself)
          const dx = (l.net ? l.net.x[J[j + J_GX]] : S[q + S_WX]) - x, dy = y === y ? (l.net ? l.net.y[J[j + J_GX]] : S[q + S_WY]) - y : 0;
          if (dx * dx + dy * dy > r * r) continue;
        }
        got++; J[j + J_GK] = G_NONE; J[j + J_SEG] = 0;
        if (l.net) { if (l.oneWay) nets.aim(l, i); continue; }
        leave(l, i); J[j + J_ST] = IDLE; S[q + S_T] = 0.2 + 2.5 * U * roll(i);                        // not all at once
      }
      return got;
    },
    /**
     * Something happens at (x, y), and from there a mood spreads through them (moods.js): now, in play, or with `at` at that second of the loop or film, and
     * with `every` again and again. Returns how many it reaches of those who stand there now.
     * @param {number} x @param {number} y @param {MoodRow} mood @param {{ at?: number, every?: number, speed?: number, secs?: number, share?: number, reach?: number, late?: number }} [how]
     */
    stir(x, y, mood, how) {
      STIR_OPTIONS(how);
      const c = { ...how, x, y, mood };
      if (how?.at !== undefined) { scheduled(c); return 0; }
      if (T > 0) throw new Error('walking: stir() cannot close in a loop: say when it happens, stir(x, y, mood, { at: 4.6 })');
      if (T < 0) throw new Error('walking: add them to a life before you stir them, or say when it happens: { at: 4.6 }');
      happen(c, PAST[CLOCKED], { mood: numberOf(mood), far: farthest(c) });
      let n = 0; const e = ((PAST[COUNT] - 1) % RINGS) * CAUSE;
      for (let i = 0; i < N; i++) { MOVE[MX] = M[i * STRIDE + X]; MOVE[MY] = M[i * STRIDE + Y]; if (joins(RING_OF, e, i)) n++; }
      kit.stat[1] += n;
      return n;
    },
    // life.cue calls these two (live/cue.js): the mood of its row runs through them, as a row of `schedule` does; fired in a game, as stir() does
    hear(/** @type {any} */ c) {
      const k = c.power('ear') * (/** @type {any} */ (kit).hears ?? 1);
      forget(c);                                                 // (they may have been taken out of the scene and put back)
      if (!(k > 0) || !c.row.mood || !c.at.length) return;
      ears.set(c, c.at.map((/** @type {number} */ at) => { const q = causeOf(c, k, c.x, c.y); q.at = at + c.row.late; return q; }));
      for (const q of /** @type {Cause[]} */ (ears.get(c))) { schedule.push(q); due.push(dueOf(q)); }
      if (T >= 0) start(T);
    },
    heard(/** @type {any} */ c, /** @type {number} */ r) {
      const k = c.power('ear') * (/** @type {any} */ (kit).hears ?? 1) * c.R[r + 3];
      if (k > 0 && c.row.mood && T === 0) { const q = causeOf(c, k, c.R[r + 1], c.R[r + 2]); kit.stir(q.x, q.y, q.mood, takenBy('walking.stir', q)); }
    },
    /**
     * Drive those who cheer from outside, every tick. @param {number} hands 0..1: how many have their arms up
     * @param {number} [beats] the beat now: they keep time with it (a concert). Without one, and without `beat`, each goes at a pace of his own
     */
    cheer(hands, beats = NaN) { C[HANDS] = hands; C[BEAT] = beats; },

    /** @param {any} b @param {LiveCtx} ctx @param {0|1} pass */
    draw(b, ctx, pass) {
      if (T < 0 || (pass && !q.front)) return;
      const R = V[LEVEL] < 1 ? mixed() : M, v = ctx.v, own = /** @type {any} */ (kit).plane;
      // the view in each lane's own px (somebody carried is not where these say: draw them all)
      for (const l of lanes) { if (l.plane) { planeAt(l.plane, v[CCAMX], v[CCAMY]); l.off[0] = l.plane.off[0]; l.off[1] = l.plane.off[1]; } }
      const vx = Math.floor(v[CCAMX]) - (own ? own.off[0] : 0), vy = Math.floor(v[CCAMY]) - (own ? own.off[1] : 0), vw = v[CVW], vh = v[CVH];
      bin.fill(0);
      let k = 0;
      for (const l of lanes) {
        const flat = l.flat, r = l.reach, sp = /** @type {any[]} */ (l.looks), nf = l.sprite ? l.sprite.frames : 1;
        const x0 = vx - l.off[0] - Math.max(12, r), y0 = vy - l.off[1] - Math.max(4, r), x1 = vx - l.off[0] + vw + Math.max(12, r), y1 = vy - l.off[1] + vh + Math.max(20, r);
        const zb = pass ? foreZ : l.zb, end = l.first + (pass ? l.fore : l.count);
        if (flat && l.count) b.styleZ(ST, zb);
        for (let i = l.first + (pass ? 0 : l.fore), m = i * STRIDE; i < end; i++, m += STRIDE) {
          const x = Math.round(R[m + X]), y = Math.round(R[m + Y]);
          if ((R[m + BITS] & HIDDEN) || (!carried && (x < x0 || x > x1 || y < y0 || y > y1))) continue;
          if (flat && l.draw) drawOwn(b, R, l, i, x + l.off[0], y + l.off[1], zb);
          else if (flat) sp[R[m + LOOK] | 0].draw(b, x + l.off[0], y + l.off[1], R[m + FACE] | 0, (R[m + PHASE] * nf) | 0, (R[m + LOAD] | 0) - 1);
          else { scratch[k++] = i; bin[clampRow(y + l.off[1]) + 1]++; }
        }
      }
      if (!k) return;
      // back to front: by the row they stand on, in a fixed order on one row
      for (let r = 1; r < bin.length; r++) bin[r] += bin[r - 1];
      for (let a = 0; a < k; a++) { const i = scratch[a]; order[bin[clampRow(Math.round(R[i * STRIDE + Y]) + lanes[laneOf[i]].off[1])]++] = i; }
      let zb = -1;
      for (let a = 0; a < k; a++) {
        const i = order[a], m = i * STRIDE, l = lanes[laneOf[i]];
        const x = Math.round(R[m + X]) + l.off[0], y = Math.round(R[m + Y]) + l.off[1];
        const at = pass ? foreZ : l.zAt ? zToByte(l.zAt(x, y)) : l.zb, st = R[m + STATE] | 0;
        if (at !== zb) { zb = at; b.styleZ(ST, zb); }
        if (l.stands) b.pinZ(zb, y + 1);                       // sorted into the picture by its own row
        if (l.sprite && !l.draw) { l.looks[R[m + LOOK] | 0].draw(b, x, y - ((R[m + BITS] >> S_SHIFT) & 15), R[m + FACE] | 0, (R[m + PHASE] * l.sprite.frames) | 0, (R[m + LOAD] | 0) - 1); continue; }
        const h = Math.round(R[m + HT] * sizeAt(l, R[m + Y])); let under = false;
        if (l.draw) { drawOwn(b, R, l, i, x, y, zb); zb = -1; } else if (l.bank) {
          posed(R, l, i); if (l.bank.windy && ctx.wind) D.wind = ctx.wind.at(x, y - h * 0.5);              // cloth that hangs from them takes the wind where they are
          const px = D.walk ? (along(l, h, st, i), Math.round(R[m + X] - V[OUT]) + l.off[0]) : x, look = R[m + LOOK] | 0, up = y - D.rise, kid = J[i * JN + J_KID], high = kid > 0 && D.arm === l.arms[A_LIFT] && D.lift > 0.5;
          under = (J[i * JN + J_LAMP] > 0 || R[m + LOAD] > 0) && l.bank.hold(px, up, h, look, D);    // seen from behind the body hides what it carries ahead
          if (under) burden(b, R, l, i, h, at);
          if (high) child(b, l, px, up, h, kid - 1);
          l.bank.draw(b, px, up, h, look, D);
          if (kid > 0 && !high) child(b, l, px, up, h, kid - 1);
        } else { posed(R, l, i); drawTiny(b, x, y, h, l.looks[R[m + LOOK] | 0], D); }
        if (l.sprite) { if (l.stands) b.pinZ(0); continue; }
        if (!under) burden(b, R, l, i, h, at);
        if (l.stands) b.pinZ(0);
      }
    },

    /** What lies under the people of a lane with `shadow` or `mirror`. @param {any} fx @param {LiveCtx} ctx */
    drawFx(fx, ctx) {
      if (T < 0) return;
      const R = V[LEVEL] < 1 ? MIXED : M, v = ctx.v;
      for (const l of lanes) if (l.shadow && !(l.plane && l.plane.behind)) shade(fx, R, l, v);
      for (const l of lanes) {
        const q = l.mirror, z = l.zb / 255;
        if (!q || (l.plane && l.plane.behind)) continue;
        // it copies only what stands at the lane's own depth, and lands behind that: on the floor, never on a figure
        MS.src[0] = z - 0.003; MS.src[1] = z + 0.003; MS.gap = q.gap ?? 0.2; MS.fade = q.fade ?? 0.6; MS.jitter = q.jitter ?? 0; FS.z = z + 0.02;
        fx.style(FS); fx.mirrorStyle(MS);
        for (let i = l.first + l.fore, m = i * STRIDE; i < l.first + l.count; i++, m += STRIDE) {
          const x = Math.round(R[m + X]) + l.off[0], y = Math.round(R[m + Y]) + l.off[1], h = Math.round(R[m + HT] * sizeAt(l, R[m + Y])), wide = l.wide, tall = Math.max(h + 2, l.tall);
          if ((R[m + BITS] & HIDDEN) || (!carried && (x < v[CCAMX] - wide - 3 || x > v[CCAMX] + v[CVW] + wide + 3 || y < v[CCAMY] - tall + 2 || y > v[CCAMY] + v[CVH]))) continue;
          fx.mirror(x - wide, y, 2 * wide + 1, Math.round(tall * (q.reach ?? 1)), y, q.tint ?? 0xffffff, q.alpha ?? 0.5, 0);
        }
      }
    },

    /** The lamps that light the scene (`carry.lights`). @param {any} r @param {LiveCtx} ctx */
    lights(r, ctx) {
      let n = 0;
      if (T < 0 || (/** @type {any} */ (kit).plane && /** @type {any} */ (kit).plane.behind)) return 0;
      const own = /** @type {any} */ (kit).plane;
      for (let a = 0; a < nLit; a++) {
        const i = lit[a], m = i * STRIDE, l = lanes[laneOf[i]], c = /** @type {any} */ (l.carry), h = M[m + HT] * sizeAt(l, M[m + Y]), rad = c.radius ?? 34 * UK;
        const ox = l.off[0] + (own ? own.off[0] : 0), oy = l.off[1] + (own ? own.off[1] : 0);
        L.x = Math.round(M[m + X] + M[m + FACE] * (h * 0.35 + 1)) + ox;         L.y = Math.round(M[m + Y] - h * (c.hold === 'wave' ? 1.1 : 0.45)) + oy - (M[m + STATE] === SIT ? 0 : (M[m + BITS] >> S_SHIFT) & 15);
        const x = L.x - ctx.v[CCAMX], y = L.y - ctx.v[CCAMY];
        if ((M[m + BITS] & HIDDEN) || (!carried && (x < -rad || x > ctx.v[CVW] + rad || y < -rad || y > ctx.v[CVH] + rad))) continue;
        // at the ends of a lane people come and go: the light with them, in steps
        const w = l.row && l.ways[0].mode === ONE_WAY ? Math.min(M[m + X] - l.box[0], l.box[2] - M[m + X]) / 20 : 1;
        L.intensity = (c.intensity ?? 0.5) * Math.max(0, Math.min(8, Math.floor(w * 8))) / 8; L.radius = rad; L.color = lampColor[laneOf[i]];
        if (L.intensity > 0) { r.addLight(L); n++; }
      }
      return n;
    },

    /** Back to the start, the same as the first time. */
    reset() { C[HANDS] = time.hands ?? NaN; C[BEAT] = NaN; if (T >= 0) start(T); kit.stat[0] = kit.stat[1] = 0; },

    // createStitch (core/stitch.js): a live crowd, with what happens to it, inside a loop
    stateBytes: BYTES.length,
    /** @param {Uint8Array} to */ save(to) { to.set(BYTES); },
    /** @param {Uint8Array} from */ load(from) { BYTES.set(from); V[LEVEL] = 1; if (live) nAll = Math.min(RINGS, PAST[COUNT]); for (const l of lanes) retake(l); HALF.fill(-1); },
    drawBytes: DRAWN.length,
    /** @param {Uint8Array} to */ saveDrawn(to) { to.set(DRAWN); },
    /** Until the next tick: member by member the live state (below `level`) or the tail. @param {Uint8Array | null} tail @param {number} level */
    blendDrawn(tail, level) { if (tail) TAILB.set(tail); V[LEVEL] = tail ? level : 1; },
  };
  /** px to the side somebody has gone since the px of way his stamp was made for: drawn there, a planted foot stays on its px → V[OUT] @param {Lane} l @param {number} h @param {number} st @param {number} i */
  const along = (l, h, st, i) => { const c = (V[LEVEL] < 1 ? MIXED : M)[i * STRIDE + PHASE] * (st === SKATE ? 24 : l.bank.cycle(STATES[st], h)), w = D.heading; V[OUT] = st === SKATE || w === 2 || w === 6 ? 0 : (c - Math.floor(c + 1e-6)) * (w > 2 && w < 6 ? -1 : 1) * (w & 1 ? 0.7071 : 1); };
  const FD = { blend: 'alpha', lit: false, gain: 1, z: 0.4, on: null, onMat: false, ramp: null, thin: 0 };
  /** The shadows of a lane's people on the floor: under the feet, and away from a lamp. @param {any} fx @param {Float32Array} R @param {Lane} l @param {ArrayLike<number>} v */
  const shade = (fx, R, l, v) => {
    const q = /** @type {any} */ (l.shadow), from = q.from, alpha = q.alpha ?? 0.36, color = q.color ?? 0x05060c, sl = q.slant ?? ((l.bank && l.bank.slant) || 0.3), long = q.length ?? 0.9;
    let z = -1;
    for (let i = l.first + l.fore, m = i * STRIDE; i < l.first + l.count; i++, m += STRIDE) {
      const x = Math.round(R[m + X]) + l.off[0], y = Math.round(R[m + Y]) + l.off[1], h = Math.round(R[m + HT] * sizeAt(l, R[m + Y])), far = Math.ceil(h * (from ? long : 0.4));
      if ((R[m + BITS] & HIDDEN) || (!carried && (x < v[CCAMX] - far || x > v[CCAMX] + v[CVW] + far || y < v[CCAMY] - far || y > v[CCAMY] + v[CVH] + far))) continue;
      const at = (l.zAt ? zToByte(l.zAt(x, y)) : l.zb) + (l.stands ? -0.5 : 1);
      if (at !== z) { z = at; FD.z = z / 255; fx.style(FD); }
      if (from) {
        const dx = x - from[0], dy = (y - from[1]) / sl, d = Math.sqrt(dx * dx + dy * dy) || 1, ux = (dx / d) * long * h, uy = (dy / d) * long * h * sl;
        fx.band(x + 0.5, y + 0.5, x + 0.5 + ux * 0.55, y + 0.5 + uy * 0.55, 0.2 * h, 0.26 * h, color, alpha * 0.7); fx.band(x + 0.5 + ux * 0.55, y + 0.5 + uy * 0.55, x + 0.5 + ux, y + 0.5 + uy, 0.26 * h, 0.12 * h, color, alpha * 0.45);
      }
      const rx = Math.max(1, Math.round(((q.width ?? 0.32) * h) / 2)), ry = Math.max(1, Math.round(rx * Math.min(0.5, sl)));
      for (let e = l.stands || sl > 0.2 ? -ry : 0; e <= ry; e++) { const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (e * e) / ((ry + 0.5) * (ry + 0.5))))); fx.rect(x - w, y + e, 2 * w + 1, 1, color, alpha); }
    }
  };
  const clampRow = (/** @type {number} */ y) => (y < yMin ? 0 : y - yMin >= rows ? rows - 1 : y - yMin);
  /**
   * What a member has in its hand: a lantern hangs from it, a torch burns over it, a load lies in it.
   * @param {any} b @param {Float32Array} R @param {Lane} l @param {number} i @param {number} h @param {number} at the depth of its row
   */
  const burden = (b, R, l, i, h, at) => {
    const m = i * STRIDE;
    if (J[i * JN + J_LAMP]) {
      const c = /** @type {any} */ (l.carry), up = c.hold === 'wave' ? 0 : 1, wears = l.looks[R[m + LOOK] | 0];
      const legs = (l.draw ? l.draw[R[m + LOOK] | 0].colors : wears)?.legs ?? 0x16141c, big = l.bank ? Math.max(2, Math.round(h * 0.09)) : 2;
      if (up && h > 8) b.rect(HAND[0], HAND[1], big, 1, typeof legs === 'number' ? legs : legs[0]);
      b.styleZ(lamps[laneOf[i]], at); b.rect(HAND[0], HAND[1] + (up && h > 8 ? 1 : 0), big, big > 2 ? big + 1 : big, c.color ?? 0xffc46a); b.styleZ(ST, at);
    } else if (R[m + LOAD] > 0) { const c = l.bags[(R[m + LOAD] | 0) - 1]; if (typeof c === 'number') { const big = l.bank ? Math.max(2, Math.round(h * 0.11)) : 2; b.rect(HAND[0], HAND[1], big, big, c); } }
  };
  /** What member i is doing → D @param {Float32Array} R @param {Lane} l @param {number} i */
  const posed = (R, l, i) => {
    const m = i * STRIDE, bits = R[m + BITS] | 0, st = R[m + STATE] | 0, f = R[m + FACE] | 0, n = R[m + LOAD] | 0;
    D.i = i; D.light = l.light; D.state = STATES[st]; D.pose = POSES[st]; D.walk = st <= RUN ? 1 : 0; D.phase = R[m + PHASE]; D.load = n > 0 ? l.names[n - 1] : '';
    const sits = st === SIT;
    D.arm = l.arms[(bits & 7) | (sits ? 0 : ((bits >> HIGH) & 1) << 3)]; D.seat = sits ? (bits >> S_SHIFT) & 31 : 0; D.rise = sits ? 0 : (bits >> S_SHIFT) & 15; D.lift = ((bits >> LIFT) & 7) / 7;
    if (l.bank) {
      const w = (bits >> WAY) & 7;
      D.dip = ((bits >> 3) & 7) / 7; D.head = (((bits >> HEADS) & 7) - 3) / 3; D.breath = (bits >> BREATH) & 1; D.shift = ((bits >> WEIGHT) & 3) - 1;
      D.heading = w; D.facing = w > 2 && w < 6 ? -1 : 1; D.view = w > 0 && w < 4 ? 'front' : w > 4 ? 'back' : 'side'; D.frame = (R[m + PHASE] * 4) | 0;
      D.beat = st <= SKATE ? 2 * R[m + PHASE] : R[m + PHASE]; if (st <= SKATE) D.walk = 1;                         // (who walks swings his arms by his steps)
      return;
    }
    D.dip = bits & DIP ? 1 : 0; D.stance = bits & APART ? 1 : 0; D.aim = bits & AIMS ? 1 : 0;
    const swing = Math.sin(6.283185307179586 * D.phase * (st <= SKATE ? 2 : 1)), kid = J[i * JN + J_KID];              // (who walks swings his arms by his steps)
    D.wag = swing > 0.4 ? 1 : swing < -0.4 ? -1 : 0;
    D.kid = kid > 0 ? (l.draw ? l.draw[kid - 1].colors : l.looks[kid - 1]) : null; D.kidRise = bits & KID_HOPS ? 1 : 0; D.kidArm = bits & KID_WAVES ? 'up' : 'down';
    if (l.sprite) { D.heading = f; D.facing = f > 2 && f < 6 ? -1 : 1; D.view = f === 2 ? 'front' : f === 6 ? 'back' : 'side'; D.frame = (R[m + PHASE] * l.sprite.frames) | 0; }
    else { const v = (bits >> V_SHIFT) & 3; D.facing = f < 0 ? -1 : 1; D.view = VIEWS[v]; D.heading = v === 1 ? 2 : v === 2 ? 6 : f < 0 ? 4 : 0; D.frame = (R[m + PHASE] * 4) | 0; }
  };
  /** what the child of one of the folk is told @type {any} */
  const KD = { phase: 0, facing: 1, walk: 0, light: D.light, pose: 'walk', arm: 'down', view: 'side', lift: 0, beat: 0, wag: 0, heading: 0, dip: 0, head: 0, breath: 0, shift: 0, seat: 0, stance: 0 };
  /** Where it is as it is taken up, × the height of who does it: ahead, over the ground, at a third of the way each: beside him, before the chest, over the head, on the shoulders */
  const TAKEN = [[0.3, 0], [0.2, 0.26], [0, 0.98], [0, 0.77]];
  /** The child of one of the folk, whose pose is in D. @param {any} b @param {Lane} l @param {number} x @param {number} y @param {number} h @param {number} look */
  const child = (b, l, x, y, h, look) => {
    const k = D.arm === l.arms[A_LIFT] ? D.lift * 3 : 0, n = Math.min(2, Math.floor(k)), f = k - n, p = TAKEN[n], q = TAKEN[n + 1], kh = Math.max(5, Math.round(h * 0.52));
    const way = D.heading === 2 || D.heading === 6 ? D.facing : D.heading > 2 && D.heading < 6 ? -1 : 1, at = x + way * Math.round(h * (p[0] + (q[0] - p[0]) * f)), up = y + (k > 0 ? 0 : D.rise) - Math.round(h * (p[1] + (q[1] - p[1]) * f));
    KD.light = D.light; KD.heading = D.heading; KD.facing = D.facing; KD.view = D.view; KD.walk = k > 0 || D.pose === 'sit' ? 0 : D.walk; KD.phase = D.phase * 2; KD.breath = D.breath;
    KD.arm = k > 1 || (k === 0 && D.lift > 0.6 && D.arm === 'up') ? 'up' : 'down'; KD.lift = 1;
    if (kh > 11) l.bank.draw(b, at, up, kh, look, KD); else drawTiny(b, at, up, kh, l.tints[look], KD);
  };
  const A = newMember();
  /** Member i by a look of one's own, which may change D and the style: both are set anew for the next. @param {any} b @param {Float32Array} R @param {Lane} l @param {number} i @param {number} x @param {number} y @param {number} zb */
  const drawOwn = (b, R, l, i, x, y, zb) => {
    const m = i * STRIDE, h = Math.round(R[m + HT] * sizeAt(l, R[m + Y]));
    posed(R, l, i);
    D.beat = C[BEAT] === C[BEAT] ? C[BEAT] : live ? C[PLAYED] : V[TIME] * Math.max(1, Math.round(T / beatS));
    HAND[0] = x + D.facing * Math.round(h * 0.35) - (D.facing < 0 ? 1 : 0); HAND[1] = y - D.rise - Math.round(h * 0.45);      // until drawTiny says better
    const one = /** @type {import('./look.js').Drawer[]} */ (l.draw)[R[m + LOOK] | 0];
    A.x = x; A.y = y; A.size = h; A.turn = (D.heading * Math.PI) / 4; A.face = D.facing; A.frame = D.frame; A.i = i; A.level = 1; A.colors = one.colors; A.from = D;
    one.draw(b, A);
    b.styleZ(ST, zb);
  };
  /** give up a seat, a talk (the others do not go on talking to nobody), a point to watch @param {Lane} l @param {number} i */
  const leave = (l, i) => {
    const j = i * JN;
    if (J[j + J_ST] === CHAT) for (let p = l.first; p < l.first + l.count; p++) if (J[p * JN + J_ST] === CHAT && J[p * JN + J_OFF] === J[j + J_OFF]) S[p * SW + S_T] = Math.min(S[p * SW + S_T], 0.6);
    if (J[j + J_SEAT] >= 0) { l.taken[J[j + J_SEAT]] = 0; J[j + J_SEAT] = -1; } else if (J[j + J_GK] === G_SEAT) l.taken[J[j + J_GX]] = 0;
    J[j + J_GRP] = 1; J[j + J_ROLE] = 0; J[j + J_GK] = G_NONE; J[j + J_LOOKS] = l.watch ? 1 : 0;
    if (l.watch) { S[i * SW + S_WX] = l.watch[0]; S[i * SW + S_WY] = l.watch[1]; }
  };
  /** the seats somebody has, from the members @param {Lane} l */
  const retake = (l) => { l.taken.fill(0); for (let i = l.first; i < l.first + l.count; i++) { const j = i * JN, k = J[j + J_GK] === G_SEAT ? J[j + J_GX] : J[j + J_SEAT]; if (k >= 0 && k < l.taken.length) l.taken[k] = 1; } };
  const mixed = () => {
    for (let i = 0; i < N; i++) { const u = i * 0.6180339887, from = u - Math.floor(u) < V[LEVEL] ? M : TAIL; for (let m = i * STRIDE, e = m + STRIDE; m < e; m++) MIXED[m] = from[m]; }
    return MIXED;
  };
  return { kit: TO.on(kit), origin: [(box[0] + box[2]) / 2, box[3]] };
}
