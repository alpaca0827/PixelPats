// @ts-check
// members/net — for members/walking.js: THROUGH A NET OF WAYS: tunnels, streets, pipes, corridors: who goes where, how they spread over it, and how they keep
// apart on it. `on: { net, … }` of walking() takes these; nothing here is called by a page.
//
//   const nest = createPathNet({ nodes: { hole: [320, 90], fork: [310, 160], store: [180, 210] }, edges: [['hole', 'fork'], ['fork', 'store', [250, 170]]] });   // pathNet.js
//   createMembers({ go: walking({ on: { net: nest, width: 10, trips: [{ from: 'hole', to: 'store', load: 'leaf' }] } }), look: tinySprite({ … }), count: 3000 });
//   nest.close('hole', 'fork'); nest.open('hole', 'fork');             // in play: they find another way; who is inside runs out by the nearer end
//
// on: { net, ... }
//   net        a createPathNet · trips [{ from, to, load, back, share: 1, loaded: .8 }, …] who goes where: between two nodes, `load` in hand one way and `back` the
//              other (so many of them as `loaded` says), `share` against the other trips. Without trips: between all dead ends
//   even       true: as many to a px on every edge, by ways round where the shortest leave one out; or a wish: (edge, from, to) => 2 (twice as many; 0 none)
//   twoWay     false: nobody goes back: who arrives starts again at the `from` of a trip
//   width 0    px across it they spread over · files 0  in so many files each way · side 1  they keep right (-1 left; 0 anywhere)
//   room 10    px before the end of a trip in which they turn round · scale, stands: as on a ground
// rules
//   apart 0    px they keep from the one ahead, from centre to centre along the middle of the way, in each file (`files` counts each way; 1 at the least). They
//              queue and take turns at crossings; who has no room stays out: as many have room as still go at more than half their pace. At a crossing nobody comes nearer
//              than half of it to anybody, but where ways leave it side by side. Several walking() on one net share its roads: between two of them the mean of their
//              distances holds. Give an edge two of them of length: on a shorter one a queue may close up. In play a fright or a gathering may press them together; they
//              draw apart as they go on
//   halts, vary as on a ground. With files and vary 0 a column goes in step
//
// On a net all walk or run. IN A LOOP the edges open at the start are taken, and with `apart` nobody can wait for anybody: they go by a timetable, all at one
// pace, exact at every moment and at the seam, and fewer have room, down to half as many where crossings are close.

import { hash2 } from '../core/rng.js';
import { takes } from '../core/options.js';
import { P2, placeOn } from '../path/shared.js';
import { edgesOn, routeTrack } from '../pathNet.js';

/** what `on` takes when it is a net */
const NET = takes('net', 'net trips even room side width files scale stands twoWay');
/** Refuses what a net does not take. @param {any} on */
export const checkNet = (on) => NET(on);
const TRIP = takes('net: a trip', 'from to load back share loaded');
/** @typedef {import('../pathNet.js').PathNet} PathNet @typedef {import('../pathNet.js').NetEdge} NetEdge @typedef {import('./walking.js').Way} Way */

// ---- the table of one of them, which walking.js fills as well ------------------------------------------------------------

/**
 * Floats per row of `members`: 0 x · 1 y, the ground row · 2 height · 3 facing ±1 (a sprite: heading 0–7) · 4 state, an index
 * into STATES · 5 step phase 0–1 (of who stays in place: the swing of the arms) · 6 which of the looks · 7 lane · 8 load, its index + 1 ·
 * 9 gesture bits, 64 = not drawn
 */
export const STRIDE = 10;
/** names of the state codes in `members` */
export const STATES = Object.freeze(/** @type {import('./walking.js').State[]} */ (['walk', 'run', 'skate', 'idle', 'chat', 'sit', 'cheer']));
export const WALK = 0, RUN = 1, SKATE = 2, IDLE = 3, CHAT = 4, SIT = 5, CHEER = 6;
export const X = 0, Y = 1, HT = 2, FACE = 3, STATE = 4, PHASE = 5, LOOK = 6, LANE = 7, LOAD = 8, BITS = 9;
/** bits of `members` 9 that this file sets: which way one looks, a lamp held up */
export const V_SHIFT = 3, RAISED = 7 << 12;
export const ONE_WAY = 0, RING = 1, TURN = 2, U = 1 / 65536;
/** seconds they rest where they turn round, [least, how much more], unless `halts` says: a net in a loop at its start and its end, a row or path in a loop, a net live */
export const RESTS = [[0.3, 0.5], [0.4, 0.7], [0.5, 1.5], [0.3, 0.7]];
/**
 * Floats that change every tick, kept in one array because a float handed to a call or returned by it is a heap number:
 * stage of a stitch (1 = no tail), gesture clock, loop time 0..1, dt, px moved, seconds since it stopped or until it goes on,
 * how far into a gesture and the share of it one eases over, what a helper found, the heading it came on (−1: it has stood here),
 * × its own pace at which one goes on now
 */
export const LEVEL = 0, CLOCK = 1, TIME = 2, TICK = 3, MOVED = 4, STOOD = 5, INTO = 6, EASE = 7, OUT = 8, CAME = 9, HURRY = 10;

// floats of a member in a loop: where in its lap it is at t = 0, laps per loop, seconds per lap, px/s, px per lap, start of its
// stretch, px behind its leader, px to the side, step cycles per px, how many stops, then (place, seconds) of each
export const K_PH = 0, K_RATE = 1, K_LAP = 2, K_V = 3, K_LEN = 4, K_FROM = 5, K_GAP = 6, K_LAT = 7, K_CYC = 8, K_N = 9, K_S = 10, STOPS = 8, KN = K_S + STOPS * 2;
// floats of a live member: place on its track, own pace, speed now, timer, px to the side, goal (on a net: px to its next stop),
// px walked, gesture clock, px it is drawn to the side of its track, eased (on a net: x and y; else y: px to its next stop),
// fear s (not on a net: s it still stands), the point it watches
// on a road S_CLK is how long it has waited, S_RING the px it still goes together with a ring (untie) · S_KID how far up its child is ·
// S_BEEN s it has been in the state it is in (J_WAS)
export const S_P = 0, S_V = 1, S_NOW = 2, S_T = 3, S_LAT = 4, S_GO = 5, S_RUN = 6, S_CLK = 7, S_OX = 8, S_OY = 9, S_FEAR = 10, S_WX = 11, S_WY = 12, S_RING = 13, S_KID = 14, S_BEEN = 15, SW = 16;
// ints of a member: state, direction, track, what its goal is, seat / partner / node, rolls taken, script offset, gesture beats
// per loop, size of its group, place in it, base facing, watches a point, trip, on the way back, loads out and back (−1 none), lamp, seat it has,
// the first of those who look and move alike in a loop, on a road: its file, the edge it goes on by (−1 not known yet), its turn at a
// crossing (turn · 2 + 1, + 1 when it is over it), the errand it will take up there (−1: goes on with its own); the look of the child it
// has with it + 1, the last cause it has taken notice of (live), is off its place: in a hop, a step to the side; its state a tick ago
export const J_ST = 0, J_DIR = 1, J_TR = 2, J_GK = 3, J_GX = 4, J_ROLL = 5, J_OFF = 6, J_SEG = 7, J_GRP = 8, J_ROLE = 9, J_FACE = 10, J_LOOKS = 11, J_TRIP = 12, J_BACK = 13, J_OUT = 14, J_HOME = 15, J_LAMP = 16, J_SEAT = 17, J_KIN = 18, J_FILE = 19, J_NEXT = 20, J_TURN = 21, J_COME = 22, J_KID = 23, J_TOLD = 24, J_AWAY = 25, J_WAS = 26, JN = 27;
export const G_NONE = 0, G_SEAT = 1, G_TALK = 2, G_AWAIT = 3, G_GATHER = 4, G_FLEE = 5;

/** @param {number} a @param {number} b @returns {number} */
export const gcd = (a, b) => (b ? gcd(b, a % b) : a);

// ---- errands: who goes where ---------------------------------------------------------------------------------------------

/**
 * @typedef {{ a: number, b: number, out: number, home: number, share: number, loaded: number, asked: number, of: number,
 *   way: number[], len: number, per: number, anew: number, step: Int16Array | null, n: number }} Errand
 *   from node a to b · out, home: loads · share: of the lane's members · asked: its share as the lane gives it · of: the
 *   errand it is a way round for, else its own number · way: its edges, as edge · 2 (+ 1 = backwards), [] = shut · len px ·
 *   per: share / len, how often somebody sets out on it · anew: how often one who was not there before (one way) · step: per
 *   node the edge its way goes on by, then the same for the way home (null: by the signposts) · n: how many are on it (`send`)
 * @typedef {{ net: PathNet, trips: Errand[], own: number, named: boolean, wish: ((e: NetEdge, from: string, to: string) => number) | null,
 *   next: Int16Array[], togo: Float64Array[], quota: Float64Array, goal: number, on: Float64Array, sent: number, known: Map<string, number> }} Even
 *   own: how many of the trips are the lane's, the rest are ways round · next, togo: signposts and px to go, [goal][node] ·
 *   quota: the share of the members wished for on each edge · goal: how many there will be · on, sent: how many are on each
 *   edge so far, and on all · known: ways round found so far
 */

/** the node an edge leads to, as edge · 2 (+ 1 = backwards) @param {PathNet} net @param {number} c */
const endOf = (net, c) => (c & 1 ? net.edges[c >> 1].a : net.edges[c >> 1].b);

/** The edges from node a to b by the signposts. @param {Even} l @param {number} a @param {number} b */
function follow(l, a, b) {
  /** @type {number[]} */ const way = [];
  for (let n = a; n !== b;) { const c = l.next[b][n]; if (c < 0) return []; way.push(c); n = endOf(l.net, c); }
  return way;
}
/** the edge an errand goes on by at a node: along its own way, else by the signposts (−1: none) @param {{ net: PathNet | null, next: Int16Array[] }} l @param {Errand} t @param {number} back @param {number} node */
const ahead = (l, t, back, node) => {
  const c = t.step ? t.step[back ? l.next.length + node : node] : -1;
  return c >= 0 && /** @type {PathNet} */ (l.net).edges[c >> 1].open ? c : l.next[back ? t.a : t.b][node];
};

/** Nobody on the net yet, n to come. @param {Even} l @param {number} n */
export function clearNet(l, n) {
  l.on.fill(0); l.goal = n; l.sent = 0;
  for (const t of l.trips) t.n = 0;
}
/** n more of them on errand k @param {Even} l @param {number} k @param {number} n */
export function send(l, k, n) {
  const t = l.trips[k];
  l.trips[t.of].n += n; l.sent += n;
  for (const c of t.way) l.on[c >> 1] += n * l.net.edges[c >> 1].len / t.len;
}
/**
 * The errand for the next n: the one whose way is emptiest, by the mean along it of how many are wanted for each one there.
 * Errands the lane names are all kept going: the same measure of their own share counts for a tenth.
 * @param {Even} l @param {number} n @param {Uint8Array | null} [not] errands that are out of the question
 */
export function roomiest(l, n, not = null) {
  const lack = (/** @type {number} */ has, /** @type {number} */ want) => (want > 0 ? 1 / (has / want + 0.3) : 0);   // (0.3: nobody there is not worth everything)
  let best = -1, top = -Infinity;
  for (let k = 0; k < l.trips.length; k++) {
    const t = l.trips[k], o = l.trips[t.of];
    if (!t.way.length || (not && not[k])) continue;
    let g = 0;
    for (const c of t.way) g += l.net.edges[c >> 1].len * lack(l.on[c >> 1], l.quota[c >> 1] * l.goal);
    g = g / t.len + (l.named ? 0.1 * lack(o.n, o.asked * (l.sent + n)) : 0);
    if (g > top) { top = g; best = k; }
  }
  return best;
}
/** Ways along edge e for the errands it takes least out of their way: up to 4, none twice through one place. → how many @param {Even} l @param {number} e */
function waysRound(l, e) {
  const { net, trips, togo } = l, found = [];
  for (let k = 0; k < l.own; k++) for (let c = e * 2; c < e * 2 + 2; c++) {
    const t = trips[k], len = togo[endOf(net, c ^ 1)][t.a] + net.edges[e].len + togo[t.b][endOf(net, c)];
    if (t.way.length && len < Infinity) found.push({ k, c, len, by: len / t.len });
  }
  found.sort((p, q) => p.by - q.by);
  let n = 0;
  for (const { k, c, len } of found) {
    const t = trips[k], way = [...follow(l, t.a, endOf(net, c ^ 1)), c, ...follow(l, endOf(net, c), t.b)];
    if (new Set(way.map((q) => endOf(net, q))).add(t.a).size <= way.length) continue;
    const key = `${k} ${way}`; let r = l.known.get(key);       // the same number whenever it is found again: members hold it
    if (r === undefined) { l.known.set(key, r = trips.length); trips.push({ ...t, of: k, step: null }); }
    trips[r].way = way; trips[r].len = len;
    if (++n === 4) break;
  }
  return n;
}
/**
 * The errands of an even lane for what is open now: groups are sent one after another, each where there is most room, and
 * where that leaves an edge under half full, again with ways round along it.
 * @param {Even} l
 */
function evenOut(l) {
  const { net, trips, quota } = l, E = net.edges, STEPS = 200;
  for (let k = 0; k < trips.length; k++) { const t = trips[k]; t.way = k < l.own ? follow(l, t.a, t.b) : []; t.len = l.togo[t.b][t.a]; }
  let sum = 0;
  for (let e = 0; e < E.length; e++) sum += quota[e] = E[e].open ? E[e].len * Math.max(0, l.wish ? l.wish(E[e], net.names[E[e].a], net.names[E[e].b]) : 1) : 0;
  if (sum > 0) for (let e = 0; e < E.length; e++) quota[e] /= sum;
  const fill = () => {
    clearNet(l, 1); for (const t of trips) t.share = 0;
    for (let s = 0; s < STEPS; s++) { const k = roomiest(l, 1 / STEPS); if (k < 0) return; send(l, k, 1 / STEPS); trips[k].share += 1 / STEPS; }
  };
  fill();
  let more = 0;
  for (let e = 0; e < E.length; e++) if (l.on[e] < quota[e] / 2) more += waysRound(l, e);
  if (more) fill();
  for (const t of trips) {
    if (!(t.share > 0)) t.way = [];
    const N = net.names.length, step = t.step = t.step ?? new Int16Array(N * 2); step.fill(-1);
    for (const c of t.way) { step[endOf(net, c ^ 1)] = c; step[N + endOf(net, c)] = c ^ 1; }
  }
}
/**
 * New signposts, after a way opened or closed, and what follows from them.
 * One way on an even lane, as many go on from a node as set out there (goOn: that share of those who arrive); the others
 * come in anew where more set out than arrive. Else who arrives goes on wherever an errand begins.
 * @param {any} l the lane
 */
export function post(l) {
  for (let g = 0; g < l.next.length; g++) l.net.ways(g, l.next[g], l.togo[g]);
  if (l.even) evenOut(l.even);
  if (!l.togo.length) return;
  const come = new Float64Array(l.next.length), go = new Float64Array(l.next.length);
  for (const t of l.trips) { const far = l.even ? t.len : l.togo[t.b][t.a]; t.per = far > 0 && far < Infinity ? t.share / far : 0; go[t.a] += t.per; come[t.b] += t.per; }
  for (let n = 0; n < come.length; n++) l.goOn[n] = l.even && come[n] > 0 ? go[n] / come[n] : 1;
  for (const t of l.trips) t.anew = l.even && t.per > 0 ? t.per * Math.max(0, 1 - come[t.a] / go[t.a]) : t.per;
}
/** Who goes where on it, as `trips` and `even` say. @param {any} L what `on` of walking() has @param {readonly string[]} names what they can carry @param {boolean} made by a sprite @param {boolean} oneWay */
export function errandsOf(L, names, made, oneWay) {
  const net = /** @type {PathNet} */ (L.net), dead = net.names.filter((_, i) => net.leaving[i].length === 1);
  const trips = (L.trips ?? dead.flatMap((a, i) => dead.slice(i + 1).map((b) => ({ from: a, to: b })))).map((/** @type {any} */ t) => {
    TRIP(t);
    const load = (/** @type {string | undefined} */ nm) => {
      const i = nm === undefined ? -1 : names.indexOf(nm);
      if (nm !== undefined && i < 0) throw new Error(made ? `walking: the sprite carries no "${nm}"` : `walking: they carry no "${nm}": name it, has: { loads: { ${nm}: 0xRRGGBB } }`);
      return i;
    };
    if (oneWay && t.back !== undefined) throw new Error(`walking: "${t.back}" is brought back on no trip: twoWay is false`);
    return /** @type {Errand} */ ({ a: net.node(t.from), b: net.node(t.to), out: load(t.load), home: load(t.back), share: t.share ?? 1, loaded: t.loaded ?? 0.8, asked: 0, of: 0, way: [], len: 0, per: 0, anew: 0, step: null, n: 0 });
  });
  if (!trips.length) throw new Error('walking: a net needs trips, or at least two dead ends');
  const shares = trips.reduce((/** @type {number} */ s, /** @type {Errand} */ t) => s + t.share, 0);
  trips.forEach((/** @type {Errand} */ t, /** @type {number} */ k) => { t.of = k; t.asked = shares > 0 ? t.share / shares : 0; });
  const next = net.names.map(() => new Int16Array(net.names.length)), togo = L.even || oneWay ? net.names.map(() => new Float64Array(net.names.length)) : [];
  /** @type {Even | null} */
  const even = L.even ? { net, trips, own: trips.length, named: !!L.trips, wish: typeof L.even === 'function' ? L.even : null, next, togo, quota: new Float64Array(net.edges.length), goal: 0, on: new Float64Array(net.edges.length), sent: 0, known: new Map() } : null;
  return { trips, next, togo, even };
}
/** The ways of a loop: each errand from end to end. @param {any} l the lane */
export function lapsOf(l) {
  const net = /** @type {PathNet} */ (l.net);
  l.ways = l.trips.map((/** @type {Errand} */ t, /** @type {number} */ k) => ({ route: l.even ? t.way : net.route(t.a, t.b), k, share: t.share })).filter((/** @type {any} */ w) => w.route.length)
    .map((/** @type {any} */ w) => ({ tr: routeTrack(net, w.route), mode: l.oneWay ? ONE_WAY : TURN, trip: w.k, share: w.share }));
  if (!l.ways.length && l.count) throw new Error('walking: no trip of the net has an open way');
  if (l.even) clearNet(l.even, l.count);
}
/** the way of an errand in a loop @param {any} l the lane @param {number} trip */
export const wayOf = (l, trip) => /** @type {Way} */ (l.ways.find((/** @type {Way} */ w) => w.trip === trip));

// ---- roads: a net on which nobody comes nearer to the one ahead than `apart` -------------------------------------------------

/**
 * @typedef {{ net: PathNet, lanes: any[], files: number, apart: number, arm: Uint8Array, zone: number, stop: Float64Array, later: (Uint16Array | null)[], key: Int32Array, at: Float64Array,
 *   first: Int32Array, line: Int32Array, tail: Float64Array, near: Float64Array, fresh: Uint8Array, hold: Int32Array, holds: Uint8Array, wait: Int32Array, waits: number, next: Int32Array, seen: Int32Array, walks: number, place: number, pace: number }} Road
 *   A file is a line of members, one behind the other: number `file` of an edge in one direction; its key is
 *   (edge · 2 + 1 if backwards) · files + file · apart: the greatest spacing on it · arm: which of the edges that leave its
 *   node an edge · 2 (+ 1) is · later: per node [turn · turns + other turn], how many px after somebody on the one somebody on the
 *   other may come at the soonest, 0 = they do not meet: a turn is arm in · arms + arm out, arm in = arms: it comes from
 *   elsewhere; zone: px around a node in which they may meet; stop: px before the end of an edge · 2 (+ 1) where it is clear of
 *   all other edges ·
 *   per tick: key and `at` (px since it came onto its edge) of a member, line: the members file by file, the foremost first,
 *   from first[key] on; tail: px the last of a file has gone, near: half its spacing, fresh: it came this tick; hold: who is on
 *   a turn at a crossing; wait: who wants one, next: the turn there that no other may cut in before; seen, walks: for untie ·
 *   place, pace: how far a ring goes on at once, and how fast
 */
const SLOTS = 24;                                              // turns under way at once at a crossing
/** in spacings: how near two may pass at a crossing, how much room one needs behind it · s one waits before it looks for another way (a third: before it is stuck) */
const PASS = 0.5, CLEAR = 0.25, PATIENCE = 1;
/** how full, 1 = one right behind the other, a file may be so that they still go at more than half their pace: on its own, next to a crossing, and all that lead to one crossing together */
const FULL = 0.7, FULL_AT = 0.55, FULL_IN = 1.8;

/**
 * How many of a lane have room on its net and still move: by the errands they run, the fullest tenth of the net decides.
 * @param {any} l the lane @param {number} most the greatest spacing on that net
 */
export function roomFor(l, most) {
  const net = /** @type {PathNet} */ (l.net), E = net.edges, files = Math.max(1, l.files), on = new Float64Array(E.length * 2), into = new Float64Array(net.names.length);
  if (l.even) post(l);
  const trips = l.trips.filter((/** @type {any} */ t) => t.share > 0 && (l.even ? t.way : net.route(t.a, t.b)).length), all = trips.reduce((/** @type {number} */ s, /** @type {any} */ t) => s + t.share, 0) * (l.oneWay ? 1 : 2);
  for (const t of trips) {                                     // of one member: how full it makes each edge, each way, and what comes in at each node
    const way = l.even ? t.way : net.route(t.a, t.b), len = way.reduce((/** @type {number} */ s, /** @type {number} */ c) => s + E[c >> 1].len, 0), full = t.share / all * l.apart / len;
    for (const w of way) for (const c of l.oneWay ? [w] : [w, w ^ 1]) { on[c] += full; into[endOf(net, c)] += full; }
  }
  const cross = (/** @type {number} */ n) => net.leaving[n].length > 2;
  const cap = [...on.keys()].filter((c) => on[c] > 0).map((c) => ({ len: E[c >> 1].len, n: Math.min((cross(E[c >> 1].a) || cross(E[c >> 1].b) ? FULL_AT : FULL) * files / on[c], cross(endOf(net, c)) ? FULL_IN / into[endOf(net, c)] : Infinity) }))
    .sort((p, q) => p.n - q.n), tenth = cap.reduce((s, q) => s + q.len, 0) / 10;
  let n = Infinity;
  for (let k = 0, sum = 0; k < cap.length && sum <= tenth; k++) { n = cap[k].n; sum += cap[k].len; }
  const places = cap.reduce((s, q) => s + files * Math.floor((q.len - Math.min(most, q.len / 2)) / l.apart + 0.5), 0);  // (where they can stand at the start)
  return Math.max(1, Math.floor(Math.min(n, places)));
}

/** @param {PathNet} net @param {any[]} lanes those that keep apart on it @param {number} n members of the crowd @param {number} lat px to the side their files walk @returns {Road} */
function roadOf(net, lanes, n, lat) {
  const E = net.edges, files = Math.max(...lanes.map((l) => l.files)), keys = E.length * 2 * files, N = net.names.length, apart = Math.max(...lanes.map((l) => l.apart));
  const arm = new Uint8Array(E.length * 2);
  for (const out of net.leaving) out.forEach((c, k) => { arm[c] = k; });
  const anew = lanes.some((l) => l.oneWay), zone = Math.ceil(apart * 1.5) + 3;     // one way, somebody comes in at a node from nowhere: as from an arm of its own, the last
  const stop = new Float64Array(E.length * 2), close = Math.min(PASS * apart, Math.max(1, lat * 1.6));       // (they pass each other on two files)
  const later = net.leaving.map((out) => {
    const d = out.length, turns = (d + 1) * d, table = new Uint16Array(turns * turns);
    if (d < 3) return d < 2 && !anew ? null : table;
    // the legs of all turns: d along which they come, d along which they leave, px by px from the node
    const legs = Array.from({ length: 2 * d }, (_, k) => Array.from({ length: zone }, (_, u) => {
      const c = out[k % d], e = E[c >> 1], side = k < d ? -lat : lat; placeOn(e, c & 1 ? e.len - u - 1 : u + 1, c & 1 ? -side : side); return [P2[0], P2[1]];
    }));
    // most[p][q]: where one on leg p and one on leg q come too near to each other, by how many px more the first one has gone, at most
    const most = legs.map(() => new Array(2 * d).fill(-1));
    for (let p = 0; p < 2 * d; p++) for (let q = 0; q < 2 * d; q++) {
      if (p % d === q % d) continue;                           // on one edge they follow each other, or meet as anywhere
      for (let u = 0; u < zone; u++) for (let v = 0; v < zone; v++) {
        if (Math.hypot(legs[p][u][0] - legs[q][v][0], legs[p][u][1] - legs[q][v][1]) >= close) continue;
        most[p][q] = Math.max(most[p][q], (p < d ? -1 - u : u + 1) - (q < d ? -1 - v : v + 1));
        if (p < d) stop[out[p] ^ 1] = Math.max(stop[out[p] ^ 1], u + 2);
      }
    }
    for (let s = 0; s < turns; s++) for (let t = 0; t < turns; t++) {
      const from = Math.floor(s / d), other = Math.floor(t / d), a = most[d + s % d];
      if (from === t % d && other === s % d && from !== other) continue;                               // there and back between the same two
      table[s * turns + t] = 1 + Math.max(a[d + t % d], other < d ? a[other] : -1, from < d ? most[from][d + t % d] : -1, from < d && other < d ? most[from][other] : -1);
    }
    return table;
  });
  return { net, lanes, files, apart, arm, zone, stop, later, key: new Int32Array(n), at: new Float64Array(n), first: new Int32Array(keys + 1), line: new Int32Array(n), tail: new Float64Array(keys), near: new Float64Array(keys), fresh: new Uint8Array(keys),
    hold: new Int32Array(N * SLOTS), holds: new Uint8Array(N), wait: new Int32Array(keys), waits: 0, next: new Int32Array(N), seen: new Int32Array(keys), walks: 0, place: Math.min(...lanes.map((l) => l.apart)), pace: 1 };
}
// ---- the traffic -----------------------------------------------------------------------------------------------------------

/**
 * What those of walking.js do on a net, with the tables and the hands of that file (X).
 * @param {{ N: number, seed: number, S: Float32Array, J: Int32Array, K: Float64Array, M: Float32Array, V: Float64Array, lanes: any[], laneOf: Uint8Array } & Record<string, any>} X
 */
export function onNet({ N, seed, S, J, K, M, V, lanes, laneOf, rng, roll, pick, born, mate, twin, pack, sideOf, stride, renew, paceOf, cycleOf, inStep, notice, strides, hailed }) {
  /** something has happened that may matter to somebody (walking.js counts it) */ let stirred = false;
  /** it has said that there is no room */ let told = false;

  // lanes that keep apart on the same net share its road
  const share = () => {
    for (const l of lanes) {
      if (!l.net || !(l.apart > 0) || l.road) continue;
      const on = lanes.filter((q) => q.net === l.net && q.apart > 0);
      for (const q of on) { q.files = Math.max(1, q.files); if (!q.side && (!q.oneWay || bothWays(q))) q.side = 1; }       // a file each way, at least
      const road = roadOf(l.net, on, N, Math.abs(sideOf(l, 1, 0)));
      for (const q of on) q.road = road;
    }
  };
  /** some edge is used in both directions, though nobody turns back @param {any} l */
  const bothWays = (l) => { const net = /** @type {PathNet} */ (l.net), used = new Set(l.trips.flatMap((/** @type {Errand} */ t) => net.route(t.a, t.b))); return [...used].some((c) => used.has(c ^ 1)); };
  /**
   * How like ones share the lap of an errand when one goes `all` px in a loop: q on it, p of them come by any place in a loop.
   * The fewest, with which the lap is nearly the whole way there and back (one way: hardly more than the way) → [p, q, by how
   * much of the way it is not]
   * @param {Way} way @param {number} apart @param {number} all @param {number} most
   */
  const lapOf = (way, apart, all, most) => {
    const back = way.mode === TURN, whole = way.tr.len * (back ? 2 : 1);
    let p = 0, q = 0, off = 1;
    for (let d = 1; all / d > apart && off > Math.max(4 * apart / whole, 0.1); d *= 2) {
      const n = back ? Math.min(most, Math.floor(whole * d / all)) : Math.ceil(whole * d / all), o = Math.abs(1 - n * all / d / whole);
      if (n > 0 && n <= most && (o < off || !p)) { off = o; p = d; q = n; }
    }
    return [p, q, off];
  };
  /**
   * A road in a loop: there nobody can wait for anybody, so it runs to a timetable. All go at one pace, near their own, with
   * which most laps come out even. Like ones follow each other round one errand, all as far apart as one goes in a loop or a 2nd,
   * 4th … of that; and they set out at a moment from which they come onto every file a spacing from everybody, and over every
   * crossing clear of whoever cuts their way.
   * @param {Road} r @param {number} T s
   */
  const timetable = (r, T) => {
    let best = 1, low = Infinity;
    for (let k = 0.9; k < 1.105; k += 0.01) {
      let sum = Math.abs(k - 1) / 5, of = 0;
      for (const l of r.lanes) for (const w of l.ways) { const [p, , off] = lapOf(w, l.apart, T * r.pace * k, Infinity); sum += w.share * (p ? off + Math.log2(p) / 4 : 2); of += w.share; }
      if (sum / of < low) { low = sum / of; best = k; }
    }
    r.pace *= best;
    const { net, files, arm, later } = r, all = T * r.pace, mod = (/** @type {number} */ a, /** @type {number} */ m) => a - Math.floor(a / m) * m;
    /** who comes onto a file: when, as px gone since 0, and half its spacing; over a node: when, and on which turn @type {number[][][]} */
    const busy = Array.from(r.tail, () => []), cross = net.names.map(() => /** @type {number[][]} */ ([]));
    let out = 0;
    for (const l of [...r.lanes].sort((p, q) => q.apart - p.apart)) {
      const own = l.apart / 2, end = l.first + l.count, shut = new Uint8Array(l.trips.length);         // shut: errands with no room on their way
      const routes = l.ways.map((/** @type {Way} */ w) => { const t = l.trips[/** @type {number} */ (w.trip)], route = l.even ? t.way : net.route(t.a, t.b); return { route, at: edgesOn(net, route, w.tr) }; });
      let i = l.first;
      while (i < end) {
        const open = l.ways.filter((/** @type {any} */ w) => !shut[w.trip]);
        if (!open.length) break;
        const way = l.even ? wayOf(l, roomiest(l.even, 1, shut)) : open[pick(open, rng())], w = l.ways.indexOf(way), { route, at } = routes[w], trip = /** @type {number} */ (way.trip), back = way.mode === TURN, L = way.tr.len;
        const [p, q] = lapOf(way, l.apart, all, end - i), gap = all / p, len = q * gap;
        let x = -1, from = 0, file = 0;
        /** px of the lap at which it comes onto each edge @type {number[][]} */ let on = [];
        /** and makes each turn @type {number[][]} */ let turns = [];
        for (let t = p ? 0 : 99; t < 8 * l.files && x < 0; t++) {
          file = t % l.files; from = back ? (L - len / 2) * rng() : 0; on = []; turns = [];
          const to = back ? from + len / 2 : L, turn = (/** @type {number} */ n, /** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ d) => { if (later[n]) turns.push([n, a * net.leaving[n].length + b, d]); };
          for (let k = 0; k < route.length; k++) {
            const c = route[k], [s, e] = at[k], n = endOf(net, c), m = endOf(net, c ^ 1);
            if (e <= from || s >= to) continue;
            on.push([c, s - from]); if (back) on.push([c ^ 1, from + len - e]);
            if (k + 1 < route.length && e < to) { const g = route[k + 1], y = (e + at[k + 1][0]) / 2; turn(n, arm[c ^ 1], arm[g], y - from); if (back) turn(n, arm[g], arm[c ^ 1], from + len - y); }
            else if (back && e - to < own) turn(n, arm[c ^ 1], arm[c ^ 1], len / 2);                    // it turns round at a crossing
            if (!k && (!back || from - s < own)) turn(m, back ? arm[c] : net.leaving[m].length, arm[c], 0);
          }
          // when it may not set out: as pieces of the time from one of them to the next
          /** @type {number[][]} */ const no = [], start = gap * rng(), bar = (/** @type {number} */ s, /** @type {number} */ less, /** @type {number} */ more) => { const a = mod(s - less - start, gap); no.push([a, a + less + more], [a - gap, a + less + more - gap]); };
          for (const [c, d] of on) for (const [s, half] of busy[c * files + file]) bar(s - d, own + half + 0.02, own + half + 0.02);
          for (const [n, k, d] of turns) { const g = net.leaving[n].length * (net.leaving[n].length + 1), table = /** @type {Uint16Array} */ (later[n]); for (const [s, u] of cross[n]) if (table[k * g + u] || table[u * g + k]) bar(s - d, table[k * g + u] + 0.5, table[u * g + k] + 0.5); }
          no.sort((a, b) => a[0] - b[0]);
          let s = 0;
          for (const [a, b] of no) { if (a > s) break; if (b > s) s = b; }
          if (s < gap) x = s + start;
        }
        if (x < 0) { shut[trip] = 1; continue; }
        for (let m = 0; m < p; m++) { for (const [c, d] of on) busy[c * files + file].push([mod(x + d + m * gap, all), own]); for (const [n, k, d] of turns) cross[n].push([mod(x + d + m * gap, all), k]); }
        const b = i * KN, j = i * JN, st = J[j + J_ST], looks = gcd(p, q), lat = sideOf(l, 1, file);
        J[j + J_TR] = w; J[j + J_TRIP] = trip; J[j + J_GK] = way.mode; J[j + J_DIR] = 1; J[j + J_FILE] = file;
        K[b + K_RATE] = p / q; K[b + K_LAP] = T * q / p; K[b + K_V] = r.pace; K[b + K_LEN] = len; K[b + K_FROM] = from; K[b + K_LAT] = lat;
        for (let c = 0; c < q; c++) {
          const a = i + c, z = a * KN;
          if (c >= looks) twin(a, a - looks);
          else { if (c) mate(a, i, l, st); pack(a, l.trips[trip]); K[z + K_CYC] = Math.max(1, Math.round(len / cycleOf(l, st, M[a * STRIDE + HT]))) / len; }
          K[z + K_PH] = mod(c / q - x / len, 1);
        }
        if (l.even) send(l.even, trip, q);
        i += q;
      }
      for (out += end - i; i < end; i++) { J[i * JN + J_GK] = ONE_WAY; J[i * JN + J_LAMP] = 0; K[i * KN + K_GAP] = 1e6; }        // not in the picture
    }
    const n = r.lanes.reduce((/** @type {number} */ s, /** @type {any} */ l) => s + l.count, 0);
    if (out && !told) console.warn(`walking: ${n} members asked for on a net where they keep ${r.lanes.map((l) => l.apart).join(' and ')} px apart, ${n - out} have room in a loop of ${T} s: the others stay out`);
    if (out) told = true;
  };
  /** A trip and what it brings each way. @param {any} l @param {number} i @param {number} k @param {number} back */
  const errand = (l, i, k, back) => {
    const j = i * JN, t = l.trips[k];
    J[j + J_TRIP] = k; J[j + J_BACK] = back; J[j + J_OUT] = U * roll(i) < t.loaded ? t.out : -1; J[j + J_HOME] = U * roll(i) < t.loaded ? t.home : -1;
  };
  /**
   * Somewhere on the way of a trip, at the start.
   * @param {any} l @param {number} i @param {number} [trip] its number, −1 = any @param {number} [at] how much of that trip's time is over, 0..1, there and back @param {number} [file]
   */
  const enter = (l, i, trip = -1, at = 0, file = -1) => {
    const net = /** @type {PathNet} */ (l.net), j = i * JN, q = i * SW, w = l.halts.every, k = trip < 0 ? pick(l.trips, rng()) : trip, t = l.trips[k];
    const back = l.oneWay ? 0 : (trip < 0 ? rng() < 0.5 : at >= 0.5) ? 1 : 0;
    errand(l, i, k, back);
    const route = !t.step ? (back ? net.route(t.b, t.a) : net.route(t.a, t.b)) : back ? t.way.map((/** @type {number} */ c) => c ^ 1).reverse() : t.way, all = route.reduce((/** @type {number} */ s, /** @type {number} */ c) => s + net.edges[c >> 1].len, 0);
    let c = route.length ? route[0] : net.leaving[t.a][0], s = 0, wait = 0;
    if (trip < 0) s = all * rng();
    else {                                                     // it begins with the rest at the end it comes from
      const v = paceOf(l, J[j + J_ST], l.hm), r = l.oneWay ? 0 : inStep(l, J[j + J_ST], l.halts.turn ?? RESTS[3]), u = (l.oneWay ? at : at * 2 - back) * (all / v + r);
      s = Math.max(0, u - r) * v; wait = Math.max(0, r - u); S[q + S_T] = wait; wait *= v;
    }
    for (const r of route) { c = r; if (s <= net.edges[r >> 1].len) break; s -= net.edges[r >> 1].len; }
    const e = net.edges[c >> 1];
    s = Math.min(s, e.len);
    J[j + J_TR] = c >> 1; J[j + J_DIR] = c & 1 ? -1 : 1; S[q + S_P] = c & 1 ? e.len - s : s; S[q + S_LAT] = sideOf(l, 1, file); S[q + S_GO] = w ? (w[0] + w[1]) * rng() : 0; S[q + S_RUN] = file < 0 ? 8 * rng() : wait;
    stride(l, i, J[j + J_ST]);
    const a = placeOn(e, S[q + S_P], 0); S[q + S_OX] = e.sx[a] * S[q + S_LAT] * J[j + J_DIR]; S[q + S_OY] = e.sy[a] * S[q + S_LAT] * J[j + J_DIR];
  };
  /**
   * The members of a road to their places at the start: each somewhere on an errand, on a file that has room for it; then along
   * every file as far from each other as asked.
   * @param {Road} r
   */
  const lineUp = (r) => {
    const { net, files } = r, E = net.edges, on = Array.from(r.tail, () => /** @type {number[]} */ ([]));       // who is on a file
    const line = on.map((_, k) => { const len = E[Math.floor(k / files) >> 1].len; return len - Math.min(r.apart, len / 2); }), room = line.map((s) => s + r.place / 2);   // where it ends, px free (behind the last one it needs none)
    for (const l of r.lanes) for (let i = l.first; i < l.first + l.count; i++) {
      const j = i * JN;
      let k = 0;
      for (let t = 0; t < 40 && (!t || room[k] < l.apart); t++) { J[j + J_FILE] = Math.floor(rng() * l.files); enter(l, i, -1, 0, J[j + J_FILE]); k = (J[j + J_TR] * 2 + (J[j + J_DIR] < 0 ? 1 : 0)) * files + J[j + J_FILE]; }
      if (room[k] < l.apart) {                                 // full there: where there is most room on the ways of all errands
        for (const t of l.trips) for (const w of t.step ? t.way : net.route(t.a, t.b)) for (const c of l.oneWay ? [w] : [w, w ^ 1]) for (let f = 0; f < l.files; f++) if (room[c * files + f] > room[k]) k = c * files + f;
        const c = Math.floor(k / files); J[j + J_TR] = c >> 1; J[j + J_DIR] = c & 1 ? -1 : 1; J[j + J_FILE] = k % files; S[i * SW + S_P] = E[c >> 1].len * rng();
      }
      room[k] -= l.apart; on[k].push(i);
    }
    on.forEach((list, k) => {
      const c = Math.floor(k / files), e = E[c >> 1], from = (/** @type {number} */ i) => (c & 1 ? e.len - S[i * SW + S_P] : S[i * SW + S_P]), half = (/** @type {number} */ i) => lanes[laneOf[i]].apart / 2;
      list.sort((a, b) => from(a) - from(b) || a - b);
      const at = list.map(from);
      for (let a = 0, s = 0; a < list.length; a++) { at[a] = Math.max(at[a], s + half(list[a])); s = at[a] + half(list[a]); }
      for (let a = list.length - 1, s = line[k]; a >= 0; a--) { at[a] = Math.max(0.5, Math.min(at[a], s)); s = at[a] - half(list[a]) - half(list[a - 1] ?? list[a]); }
      list.forEach((i, a) => {
        const q = i * SW, n = placeOn(e, S[q + S_P] = c & 1 ? e.len - at[a] : at[a], 0), side = S[q + S_LAT] = sideOf(lanes[laneOf[i]], 1, J[i * JN + J_FILE]);
        S[q + S_RUN] = 8 * rng(); S[q + S_OX] = e.sx[n] * side * J[i * JN + J_DIR]; S[q + S_OY] = e.sy[n] * side * J[i * JN + J_DIR];
      });
    });
  };
  /** any open edge out of a node, not straight back when there is a choice (−1: shut in) @param {PathNet} net @param {number} i @param {number} node @param {number} from the edge it came by */
  const anyWay = (net, i, node, from) => {
    const out = net.leaving[node], n = out.length, a = Math.floor(U * roll(i) * n);
    let c = -1;
    for (let k = 0; k < n; k++) { const e = out[(a + k) % n]; if (net.edges[e >> 1].open && (c < 0 || c >> 1 === from)) c = e; }
    return c;
  };
  /** 0..1 for a choice that shapes the whole crowd in time: roll() is a short table, on which all members come to walk the same few rounds @param {number} i */
  const chance = (i) => hash2(i, J[i * JN + J_ROLL]++, seed);
  /**
   * An errand at a node, each as often as keeps its share of the members (Errand.per): one that begins here, or on a lane
   * for both ways ends here. One way and none begins here, or enough have gone on already: any, anew. → its number, −1: none
   * @param {any} l @param {number} i @param {number} node
   */
  const another = (l, i, node) => {
    const trips = l.trips, both = !l.oneWay;
    let here = 0, all = 0, k = -1;
    for (let a = 0; a < trips.length; a++) { const t = trips[a]; all += t.anew; if (t.a === node || (both && t.b === node)) here += t.per; }
    const on = here > 0 && (both || !(all > 0) || chance(i) < l.goOn[node]);
    if (!on && (both || !(all > 0))) return -1;
    let v = chance(i) * (on ? here : all);
    for (let a = 0; a < trips.length && v >= 0; a++) { const t = trips[a], p = on ? (t.a === node || (both && t.b === node) ? t.per : 0) : t.anew; if (p > 0) { k = a; v -= p; } }
    return k;
  };
  /** One way, at the end of its trip: on with a trip that starts here, else somebody new at the start of one. → the edge to go on by, −1 = none is open @param {any} l @param {number} i @param {number} node */
  const again = (l, i, node) => {
    const k = another(l, i, node);
    if (k < 0) return -1;
    const c = ahead(l, l.trips[k], 0, l.trips[k].a);
    if (l.road) J[i * JN + J_COME] = k; else begin(l, i, k, c, node);                                  // (on a road it has to wait until it may come in)
    return c;
  };
  /** One way, from `node`: it takes up errand k where that starts, on edge c; elsewhere that is somebody new. @param {any} l @param {number} i @param {number} k @param {number} c @param {number} node */
  const begin = (l, i, k, c, node) => {
    const q = i * SW, e = /** @type {PathNet} */ (l.net).edges[c >> 1], dir = c & 1 ? -1 : 1, a = c & 1 ? e.n - 1 : 0;
    errand(l, i, k, 0);
    if (l.trips[k].a !== node) { renew(l, i); S[q + S_OX] = e.sx[a] * S[q + S_LAT] * dir; S[q + S_OY] = e.sy[a] * S[q + S_LAT] * dir; }
  };
  /** One way: after a fright or a gathering, face the end of the trip again. @param {any} l @param {number} i */
  const aim = (l, i) => {
    const j = i * JN, c = J[j + J_TR] * 2, e = /** @type {PathNet} */ (l.net).edges[J[j + J_TR]], t = l.trips[J[j + J_TRIP]];
    if (ahead(l, t, 0, e.a) === c) face(j, 1); else if (ahead(l, t, 0, e.b) === c + 1) face(j, -1);
  };
  /** On a net, which way it goes: turned round, what it was about to do at the node ahead is off. @param {number} j @param {number} dir */
  const face = (j, dir) => { if (J[j + J_DIR] !== dir) { J[j + J_DIR] = dir; J[j + J_NEXT] = -1; J[j + J_TURN] = 0; } };
  /** At a node: the edge to go on by, −1 when there is none. @param {any} l @param {number} i @param {number} node */
  const turnAt = (l, i, node) => {
    const net = /** @type {PathNet} */ (l.net), j = i * JN, q = i * SW, from = J[j + J_TR];
    if (J[j + J_GK] === G_GATHER) {
      if (node === J[j + J_GX]) { J[j + J_SEG] = 1; S[q + S_NOW] = S[q + S_WX] * (0.2 + 0.8 * U * roll(i)); return anyWay(net, i, node, -1); }   // there: it mills round the node
      J[j + J_SEG] = 0;
      if (l.next[J[j + J_GX]][node] >= 0) return l.next[J[j + J_GX]][node];
      J[j + J_GK] = G_NONE;
    }
    if (J[j + J_GK] === G_FLEE && S[q + S_FEAR] > 0) {
      const out = net.leaving[node]; let c = -1, far = -1;
      for (let k = 0; k < out.length; k++) {
        const e = net.edges[out[k] >> 1]; if (!e.open) continue;
        placeOn(e, out[k] & 1 ? Math.max(0, e.len - 24) : Math.min(e.len, 24), 0);
        const d = (P2[0] - S[q + S_WX]) ** 2 + (P2[1] - S[q + S_WY]) ** 2; if (d > far) { far = d; c = out[k]; }
      }
      return c;
    }
    let t = l.trips[J[j + J_TRIP]];
    if (node === (J[j + J_BACK] ? t.a : t.b)) {                  // done one way: put it down, take the other load
      if (l.oneWay) return again(l, i, node);
      const r = l.halts.turn ?? RESTS[3];
      J[j + J_BACK] ^= 1; S[q + S_T] = l.column ? inStep(l, J[j + J_ST], r) : r[0] + r[1] * U * roll(i);
      if (!l.column && U * roll(i) < 0.3) {
        const k = l.even ? another(l, i, node) : Math.floor(U * roll(i) * l.trips.length), n = l.trips[Math.max(0, k)];
        if (k >= 0) { if (n.a === node) errand(l, i, k, 0); else if (n.b === node) errand(l, i, k, 1); }
      }
    }
    t = l.trips[J[j + J_TRIP]];
    let c = ahead(l, t, J[j + J_BACK], node);
    if (t.step && c >> 1 === from) { const s = l.next[J[j + J_BACK] ? t.a : t.b][node]; if (s >= 0) c = s; }   // its own way leads back where it comes from: by the signposts then
    if (c >= 0) return c;
    for (let n = l.trips.length, k = 0, a = Math.floor(U * roll(i) * n); k < n; k++, a = (a + 1) % n) for (let b = 0; b < (l.oneWay ? 1 : 2); b++) {   // no way there now: another errand
      const g = b ? l.trips[a].a : l.trips[a].b;
      if (g !== node && l.next[g][node] >= 0) { errand(l, i, a, b); return l.next[g][node]; }
    }
    return l.oneWay ? -1 : anyWay(net, i, node, from);          // (one way: it waits until something opens)
  };
  /** Who is where on a road: the files in order, the last of each, the turns under way. @param {Road} r */
  const muster = (r) => {
    const { net, files, first, line, at, key, tail, near, hold, holds } = r, E = net.edges, keys = tail.length;
    first.fill(0); tail.fill(Infinity); holds.fill(0); r.fresh.fill(0);
    for (let a = 0; a < r.lanes.length; a++) for (let i = r.lanes[a].first; i < r.lanes[a].first + r.lanes[a].count; i++) {
      const j = i * JN, c = J[j + J_TR] * 2 + (J[j + J_DIR] < 0 ? 1 : 0), p = S[i * SW + S_P];
      at[i] = c & 1 ? E[c >> 1].len - p : p; key[i] = c * files + J[j + J_FILE]; first[key[i]]++;
    }
    for (let k = 0, sum = 0; k <= keys; k++) { sum += first[k]; first[k] = sum; }                       // the ends of the files, counted down to their starts
    for (let a = 0; a < r.lanes.length; a++) for (let i = r.lanes[a].first; i < r.lanes[a].first + r.lanes[a].count; i++) line[--first[key[i]]] = i;
    for (let k = 0; k < keys; k++) {
      const from = first[k], end = first[k + 1];
      for (let a = from + 1; a < end; a++) { const i = line[a], p = at[i]; let b = a - 1; while (b >= from && (at[line[b]] < p || (at[line[b]] === p && line[b] > i))) { line[b + 1] = line[b]; b--; } line[b + 1] = i; }
      if (end > from) { const i = line[end - 1]; tail[k] = at[i]; near[k] = lanes[laneOf[i]].apart / 2; }
      for (let a = from; a < end; a++) {
        const i = line[a], j = i * JN, t = J[j + J_TURN], c = Math.floor(k / files);
        if (!t) continue;
        if (t & 1 ? a > from : at[i] >= r.zone || !r.later[endOf(net, c ^ 1)]) { J[j + J_TURN] = 0; continue; }       // somebody got before it; it is out of the crossing
        const n = endOf(net, t & 1 ? J[j + J_NEXT] ^ 1 : c ^ 1); if (holds[n] < SLOTS) hold[n * SLOTS + holds[n]++] = i;
      }
    }
  };
  /** whoever comes up from behind within three spacings @param {Road} r @param {number} a its place in `line` */
  const pressed = (r, a) => a + 1 < r.first[r.key[r.line[a]] + 1] && r.at[r.line[a]] - r.at[r.line[a + 1]] < 3 * lanes[laneOf[r.line[a]]].apart;
  /** The turn from edge c into edge `to`, at the node where `to` begins: one way that can be another than the one where c ends (somebody new comes in). @param {Road} r @param {number} c @param {number} to */
  const turnInto = (r, c, to) => { const n = endOf(r.net, to ^ 1), d = r.net.leaving[n].length; return (endOf(r.net, c) === n ? r.arm[c ^ 1] : d) * d + r.arm[to]; };
  /** Before a node: the foremost of every file makes up its mind where to go on, and asks for its turn. @param {Road} r */
  const plan = (r) => {
    const { net, files, first, line, at, later, wait } = r;
    r.waits = 0;
    for (let k = 0; k < r.tail.length; k++) {
      if (first[k] === first[k + 1]) continue;
      const i = line[first[k]], j = i * JN, c = Math.floor(k / files), n = endOf(net, c);
      if (net.edges[c >> 1].len - at[i] > (net.leaving[n].length > 1 ? Math.max((lanes[laneOf[i]].apart + r.apart) / 2, r.stop[c]) + r.apart / 2 : 1) || S[i * SW + S_T] > 0) continue;
      if (J[j + J_NEXT] < 0) {
        J[j + J_COME] = -1; J[j + J_NEXT] = turnAt(lanes[laneOf[i]], i, n);
        if (J[j + J_NEXT] < 0) S[i * SW + S_T] = 0.4; else if (pressed(r, first[k])) S[i * SW + S_T] = 0;                    // no way: it waits. Others behind it: no rest here
      }
      const m = J[j + J_NEXT] >= 0 ? endOf(net, J[j + J_NEXT] ^ 1) : n;
      if (later[m] && J[j + J_NEXT] >= 0 && !(J[j + J_TURN] & 1)) wait[r.waits++] = i;
      else if (S[i * SW + S_CLK] > PATIENCE) untie(r, k);      // at a dead end, or on its turn and stuck
    }
  };
  /**
   * Turns at the crossings: who has waited longest first; only into a file with room to clear the crossing, and past nobody whose
   * turn cuts it. Whoever has waited long for such a one is the next: no other cuts in.
   * @param {Road} r
   */
  const grant = (r) => {
    const { net, files, later, at, tail, near, hold, holds, wait, waits, next } = r, E = net.edges;
    next.fill(-1);
    for (let a = 1; a < waits; a++) { const i = wait[a], s = S[i * SW + S_CLK]; let b = a - 1; while (b >= 0 && S[wait[b] * SW + S_CLK] < s) { wait[b + 1] = wait[b]; b--; } wait[b + 1] = i; }
    for (let a = 0; a < waits; a++) {
      const i = wait[a], j = i * JN, l = lanes[laneOf[i]], to = J[j + J_NEXT], k = to * files + J[j + J_FILE], turn = turnInto(r, J[j + J_TR] * 2 + (J[j + J_DIR] < 0 ? 1 : 0), to);
      const n = endOf(net, to ^ 1), d = net.leaving[n].length, D = (d + 1) * d, table = /** @type {Uint16Array} */ (later[n]), room = tail[k] - near[k] - l.apart / 2 >= l.apart * CLEAR, first = next[n], p = at[i] - E[J[j + J_TR]].len;
      let ok = room && holds[n] < SLOTS && !(first >= 0 && (first % d === turn % d || table[turn * D + first] || table[first * D + turn]));
      for (let b = 0; b < holds[n] && ok; b++) {               // into one file: when the one before is over; else so much after or before it that they do not meet. Whoever is stuck is no reason to wait
        const h = hold[n * SLOTS + b], g = h * JN, t = (J[g + J_TURN] - 1) >> 1, coming = J[g + J_TURN] & 1, q = coming ? at[h] - E[J[g + J_TR]].len : at[h];
        ok = !(coming && t % d === turn % d) && (S[h * SW + S_CLK] > PATIENCE / 3 || (q - p >= table[t * D + turn] || p - q >= table[turn * D + t]));
      }
      if (ok) { J[j + J_TURN] = turn * 2 + 1; hold[n * SLOTS + holds[n]++] = i; }
      else if (room) { if (next[n] < 0 && S[i * SW + S_CLK] > PATIENCE) next[n] = turn; }
      else if (S[i * SW + S_CLK] > PATIENCE / 3 && !untie(r, r.key[i]) && S[i * SW + S_CLK] > PATIENCE && (S[i * SW + S_CLK] + (i & 7) * 0.08) % PATIENCE < V[TICK]) S[i * SW + S_CLK] *= -1;   // stuck: now and then it looks for another way (giveWay)
    }
  };
  /**
   * Files that are full and wait for each other in a ring stand for ever, unless all in them go on at once by one place: then
   * each comes to where the next one was, and nobody nearer to anybody. Such a ring is found from a stuck file on, by who waits for
   * whom. (Over a short edge two may stand nearer than asked: with such a pair in it they wait first whether somebody gives way.) → found
   * @param {Road} r @param {number} k
   */
  const untie = (r, k) => {
    const { net, files, first, line, at, tail, near, later, seen } = r, walk = ++r.walks;
    for (; seen[k] !== walk;) {
      if (first[k] === first[k + 1]) return false;
      const i = line[first[k]], j = i * JN, to = J[j + J_NEXT], t = to * files + J[j + J_FILE], own = lanes[laneOf[i]].apart;
      if (to < 0 || S[i * SW + S_CLK] < PATIENCE / 3 || S[i * SW + S_T] > 0) return false;
      const room = tail[t] - near[t] - own / 2;
      if (room >= own * CLEAR) return false;                   // it goes on by itself
      if (net.edges[Math.floor(k / files) >> 1].len - at[i] + room < -0.05 && (S[i * SW + S_CLK] < PATIENCE * 6 || J[j + J_COME] >= 0)) return false;
      seen[k] = walk; k = t;
    }
    for (let s = k, n = 0; s !== k || !n; n++) {
      const j = line[first[s]] * JN, to = J[j + J_NEXT];
      J[j + J_TURN] = (later[endOf(net, to ^ 1)] ? turnInto(r, Math.floor(s / files), to) : 0) * 2 + 1;
      for (let a = first[s]; a < first[s + 1]; a++) S[line[a] * SW + S_RING] = r.place;
      s = to * files + J[j + J_FILE];
    }
    return true;
  };
  /** One way, at its end and no room where it is to begin again: an errand it can begin now, as often as keeps its share. → the edge, −1 = none @param {Road} r @param {any} l @param {number} i */
  const elsewhere = (r, l, i) => {
    let v = 0;
    for (let pass = 0; pass < 2; pass++) {
      if (pass) v *= chance(i);
      for (let k = 0; k < l.trips.length; k++) {
        const t = l.trips[k], c = t.per > 0 ? ahead(l, t, 0, t.a) : -1, q = c * r.files + J[i * JN + J_FILE];
        if (c < 0 || r.tail[q] - r.near[q] - l.apart / 2 < l.apart * CLEAR) continue;
        if (!pass) v += t.per; else if ((v -= t.per) < 0) { J[i * JN + J_COME] = k; return c; }
      }
    }
    return -1;
  };
  /** the errand of an even lane whose way goes on by edge c at node n, −1 = none @param {any} l @param {number} n @param {number} c */
  const leads = (l, n, c) => { for (let k = 0; k < l.trips.length; k++) { const s = l.trips[k].step; if (s && s[n] === c) return k; } return -1; };
  /**
   * Stuck before a crossing: back the way it came if there is a gap, else on by another edge that has room. One way: on by one
   * that another errand takes, with that errand; who cannot come in where it wants to tries elsewhere.
   * @param {Road} r @param {number} i
   */
  const giveWay = (r, i) => {
    const { net, files, first, line, at, tail, near, hold, holds } = r, j = i * JN, l = lanes[laneOf[i]], c = J[j + J_TR] * 2 + (J[j + J_DIR] < 0 ? 1 : 0), n = endOf(net, c), out = net.leaving[n];
    S[i * SW + S_CLK] = V[TICK] - S[i * SW + S_CLK];
    if (!l.oneWay) {
      const k = (c ^ 1) * files + J[j + J_FILE], p = net.edges[c >> 1].len - at[i];
      let free = !r.fresh[k] && p >= (l.apart + r.apart) / 2 - 0.01;                                    // (or it would be too near to who comes over the node behind it: nobody has just now, or is about to)
      for (let b = 0; b < holds[n] && free; b++) { const t = J[hold[n * SLOTS + b] * JN + J_TURN]; free = !(t & 1 && ((t - 1) >> 1) % out.length === r.arm[c ^ 1]); }
      for (let a = first[k]; a < first[k + 1] && free; a++) free = Math.abs(at[line[a]] - p) >= (l.apart + lanes[laneOf[line[a]]].apart) / 2 + 1;
      if (free) { face(j, -J[j + J_DIR]); J[j + J_BACK] ^= 1; S[i * SW + S_CLK] = 0; return; }
    }
    if (J[j + J_COME] >= 0) { const to = elsewhere(r, l, i); if (to >= 0) J[j + J_NEXT] = to; return; }
    for (let b = 0, a = roll(i) % out.length; b < out.length; b++, a = (a + 1) % out.length) {
      const k = out[a] * files + J[j + J_FILE], t = l.oneWay ? leads(l, n, out[a]) : 0;
      if (out[a] === (c ^ 1) || t < 0 || !net.edges[out[a] >> 1].open || tail[k] - near[k] - l.apart / 2 < l.apart * CLEAR) continue;
      J[j + J_NEXT] = out[a]; if (l.oneWay) J[j + J_TRIP] = t;
      return;
    }
  };
  /**
   * One tick of everybody on a road. File by file the foremost goes first, and the next no nearer to it than the mean of
   * their two spacings, also over a node: there the last of the file it goes on in is the one ahead.
   * @param {Road} r
   */
  const drive = (r) => {
    const { net, files, first, line, at, tail, near, fresh, later } = r, E = net.edges, dt = V[TICK];
    muster(r); plan(r); grant(r);
    let moved = 0;
    for (let k = 0; k < tail.length; k++) {
      const c = Math.floor(k / files), e = E[c >> 1], crossing = net.leaving[endOf(net, c)].length > 1;
      let lead = Infinity, half = 0;                            // the one ahead: where it is, as px from the start of this edge; half its spacing
      for (let a = first[k]; a < first[k + 1]; a++) {
        const i = line[a], j = i * JN, q = i * SW, l = lanes[laneOf[i]], own = l.apart / 2, left = e.len - at[i], to = J[j + J_NEXT], w = l.halts.every;
        let v = 0, room = lead - half - own - at[i];
        V[HURRY] = 1; if (stirred) notice(l, i);
        if (S[q + S_T] > 0) S[q + S_T] -= dt; else v = S[q + S_V] * (S[q + S_FEAR] > 0 ? 2.2 : V[HURRY]) * dt;
        const pace = v, waits = to < 0 || (later[endOf(net, to ^ 1)] !== null && !(J[j + J_TURN] & 1));
        if (S[q + S_RING] > 0) { v = Math.min(S[q + S_RING], r.pace * dt); S[q + S_RING] -= v; room = waits ? left : Infinity; }        // with its ring, all alike
        else if (waits) room = Math.min(room, left - (crossing ? Math.min(Math.max((l.apart + r.apart) / 2, r.stop[c]), e.len / 2) : 0));   // it stops a spacing before a crossing
        else { const t = to * files + J[j + J_FILE]; room = Math.min(room, left + tail[t] - near[t] - own); }
        v = Math.max(0, Math.min(v, room));
        at[i] += v; S[q + S_RUN] += v; S[q + S_GO] -= v; moved += v;
        if (w && S[q + S_GO] < 0) { S[q + S_GO] = w[0] + w[1] * U * roll(i); if (!(S[q + S_FEAR] > 0) && !J[j + J_TURN] && !pressed(r, a)) S[q + S_T] = l.halts.secs[0] + l.halts.secs[1] * U * roll(i); }
        if (S[q + S_CLK] < 0) giveWay(r, i);
        else if (v < pace * 0.2 && ((to >= 0 && a === first[k]) || J[j + J_TURN])) S[q + S_CLK] += dt; else S[q + S_CLK] = 0;
        if (at[i] >= e.len && !waits && J[j + J_NEXT] === to) {                                        // over the node
          const over = at[i] - e.len, t = to * files + J[j + J_FILE];
          if (J[j + J_COME] >= 0) { begin(l, i, J[j + J_COME], to, endOf(net, c)); J[j + J_COME] = -1; }
          J[j + J_TR] = to >> 1; J[j + J_DIR] = to & 1 ? -1 : 1; J[j + J_NEXT] = -1; J[j + J_TURN] = J[j + J_TURN] & 1 ? J[j + J_TURN] + 1 : 0;
          S[q + S_P] = to & 1 ? E[to >> 1].len - over : over; tail[t] = over; near[t] = own; fresh[t] = 1; lead = e.len + over;
        } else {
          S[q + S_P] = J[j + J_DIR] < 0 === !!(c & 1) ? (c & 1 ? e.len - at[i] : at[i]) : S[q + S_P];
          lead = at[i];
          if (J[j + J_SEG] && J[j + J_GK] === G_GATHER) {        // milling: turns back when it is far enough out
            const away = e.a === J[j + J_GX] ? 1 : -1, d = away > 0 ? S[q + S_P] : e.len - S[q + S_P];
            if (d > S[q + S_NOW]) face(j, -away);
          }
        }
        half = own;
        if (!fresh[k] && lead < e.len) { tail[k] = lead; near[k] = own; }
      }
    }
    V[MOVED] += moved;
  };
  /** One tick (V[TICK]) of the traffic on a net. @param {any} l @param {boolean} any does something matter to anybody now? */
  const traffic = (l, any) => {
    stirred = any;
    const dt = V[TICK], net = /** @type {PathNet} */ (l.net), end = l.first + l.count, w = l.halts.every, z = l.halts.secs;
    let moved = 0;
    if (l.rev !== net.rev) {                                   // a way opened or closed: new signposts, and out of what is shut
      const first = l.rev < 0;
      l.rev = net.rev;
      post(l);
      if (!first) for (let i = l.first; i < end; i++) { const e = net.edges[J[i * JN + J_TR]]; if (!e.open && !(J[i * JN + J_GK] === G_FLEE && S[i * SW + S_FEAR] > 0)) { S[i * SW + S_FEAR] = 1.5; S[i * SW + S_T] = 0; face(i * JN, S[i * SW] < e.len / 2 ? -1 : 1); } }
    }
    for (let i = l.first; i < end; i++) {
      const j = i * JN, q = i * SW;
      let e = net.edges[J[j + J_TR]];
      if (S[q + S_FEAR] > 0) { S[q + S_FEAR] -= dt; if (S[q + S_FEAR] <= 0 && J[j + J_GK] === G_FLEE) { J[j + J_GK] = G_NONE; if (l.oneWay) aim(l, i); } }
      V[HURRY] = 1; if (stirred) notice(l, i);
      if (l.road) { const to = J[j + J_NEXT]; if (to >= 0 && !net.edges[to >> 1].open) { J[j + J_NEXT] = -1; if (J[j + J_TURN] & 1) J[j + J_TURN] = 0; } continue; }
      const rests = S[q + S_T] > 0;
      if (rests) S[q + S_T] -= dt;
      else {
        const v = S[q + S_V] * (S[q + S_FEAR] > 0 ? 2.2 : V[HURRY]) * dt;
        S[q + S_P] += J[j + J_DIR] * v; S[q + S_RUN] += v; S[q + S_GO] -= v; moved += v;
        if (w && S[q + S_GO] < 0) { S[q + S_GO] = w[0] + w[1] * U * roll(i); if (!(S[q + S_FEAR] > 0)) S[q + S_T] = z[0] + z[1] * U * roll(i); }   // stops on the way
        if (J[j + J_SEG] && J[j + J_GK] === G_GATHER) {          // milling: turns back when it is far enough out
          const away = e.a === J[j + J_GX] ? 1 : -1, d = away > 0 ? S[q + S_P] : e.len - S[q + S_P];
          if (d > S[q + S_NOW]) face(j, -away);
        }
        for (let k = 0; k < 4 && (S[q + S_P] < 0 || S[q + S_P] > e.len); k++) {
          const low = S[q + S_P] < 0, over = low ? -S[q + S_P] : S[q + S_P] - e.len, c = turnAt(l, i, low ? e.a : e.b);
          if (c < 0) { S[q + S_P] = low ? 0 : e.len; S[q + S_T] = 0.4; break; }                         // shut in: it waits
          J[j + J_TR] = c >> 1; J[j + J_DIR] = c & 1 ? -1 : 1; e = net.edges[c >> 1]; S[q + S_P] = c & 1 ? e.len - over : over;
        }
      }
      put(l, i, rests);
    }
    V[MOVED] += moved;
    if (l.road && l === l.road.lanes[l.road.lanes.length - 1]) {
      drive(l.road);
      for (let a = 0; a < l.road.lanes.length; a++) { const o = l.road.lanes[a]; for (let i = o.first; i < o.first + o.count; i++) put(o, i, S[i * SW + S_T] > 0); }
    }
  };
  /** Member i of a net into the table. @param {any} l @param {number} i @param {boolean} rests */
  const put = (l, i, rests) => {
    const net = /** @type {PathNet} */ (l.net), sp = l.sprite, j = i * JN, q = i * SW, m = i * STRIDE, e = net.edges[J[j + J_TR]];
    const dir = J[j + J_DIR], a = placeOn(e, S[q + S_P], 0), st = J[j + J_ST], c = S[q + S_RUN] / (sp ? sp.step * sp.frames : cycleOf(l, st, l.vary ? M[m + HT] : l.hm));
    S[q + S_OX] += (e.sx[a] * S[q + S_LAT] * dir - S[q + S_OX]) * 0.2; S[q + S_OY] += (e.sy[a] * S[q + S_LAT] * dir - S[q + S_OY]) * 0.2;
    M[m + X] = P2[0] + S[q + S_OX]; M[m + Y] = P2[1] + S[q + S_OY]; M[m + STATE] = st; M[m + PHASE] = c - Math.floor(c);
    M[m + LOAD] = J[j + J_BACK] ? J[j + J_HOME] + 1 : J[j + J_OUT] + 1;
    if (sp) { if (rests) M[m + STATE] = IDLE; M[m + FACE] = dir > 0 ? e.head[a] : (e.head[a] + 4) & 7; M[m + BITS] = 0; }
    else { const vw = e.view[a]; M[m + FACE] = e.face[a] * dir; M[m + BITS] = l.bank ? strides(l, j, dir > 0 ? e.head[a] : (e.head[a] + 4) & 7) : (vw ? (dir > 0 ? vw : 3 - vw) << V_SHIFT : 0) | (J[j + J_LAMP] ? l.arm | RAISED : 0); if (stirred) hailed(i, st); }
  };
  return { share, timetable, lineUp, enter, traffic, aim, face };
}
