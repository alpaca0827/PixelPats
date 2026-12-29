// @ts-check
// members/moods — WHAT THEY TAKE UP WHEN SOMETHING HAPPENS: gestures and moods as rows of numbers, and how a mood runs through many: from its cause, at a speed,
// taken up by each a little sooner or later, and out again one by one. For members that walk (members/walking.js), which have arms and knees.
//
//   const UP = { w: 3, arm: 'up', wag: 1.5, go: true }, HOP = { w: 4, arm: 'up', hop: 0.24, stand: true };
//   const JOY = { look: 1, halt: 0.8, busy: 0.85, secs: [0.7, 2.1], acts: [UP, HOP] };                       // a mood
//   const street = life.add(createMembers({ go: walking({ on: 212, mood: CALM }), count: 60 }));                // all day
//   street.stir(300, 80, JOY, { at: 4.6, secs: 2.4 });                                                          // in a loop, or a film: at 4.6 s
//   events.on('blast', (e) => street.stir(e.x, e.y, DUCK, { speed: 180 }));                                     // in play: now
//
// A GESTURE is a row. It comes, stays a while and sinks again:
//   w 1      how often it comes, against the others of its mood
//   arm      where the arms go, by drawTiny's names: 'up' 'wave' 'clap' 'wide' 'hips' 'fold' 'point' 'cover' 'lift' … or one of the `poses` given to createStamps
//   come 0.14  s until it is there
//   wag 0    times a second the raised hands swing to and fro · pump 0  times a second the arms drop half way and rise again
//   hop 0    how high the feet leave the ground, × height · every 0.5  s from one hop to the next
//   side 0   a step to the side and back, × height
//   dip 0    1: the knees bend · turn 0  1: looks the other way
//   kid      true: takes up the child it has with it (`has.kids` of walking); nobody else does this one
//   stay     true: it lasts as long as the mood, and on into the next one if that has it too, for the same members (arms and wag
//            only). One such gesture to a mood
//   go       true: also while walking (the arms) · stand  true: who sits gets up for it
// A MOOD is a row:
//   acts     the gestures, a list of rows
//   busy 0.6  0..1 how much of the time one is at one of them · secs [0.8, 2]  how long one takes: [least, most]
//   look 0   0..1 how many turn to where it comes from · halt 0  0..1 how many of those walking by stop for it (in play)
//   pace 1   how fast the others walk on meanwhile (in play), × their own
// A CAUSE is a call: stir(x, y, mood, { … }):
//   at       s into the loop or film; left out: now, in play · every  again each so many s (in a loop a whole number of times)
//   speed 300  px a second it travels · late 0.5  s the last ones take to notice
//   secs 3   how long it holds them (each ± 30 %) · share 1  how many join in · reach 0  px at which nobody does any more,
//            fewer and fewer on the way there (0: everywhere)
// Whoever is reached by a second cause drops what he is doing and takes up the new mood, and goes back to the first after it if
// that still lasts: a clap of thunder in the rain.
//
// NO METRONOME. Each has a time of its own: the gestures of one follow each other unevenly, hops differ in height, and no two keep time with each
// other. For a concert, where they do, a walking kit has cheer(hands, beats).
// Limits: a gesture is for one of them (nobody hugs) · a mood does not move anybody from his place but for a step to the side: gather() and scatter() do.
// Pure: the same row, member and time give the same gesture, so a loop closes and a cold start shows the same. Allocates nothing.

import { takes } from '../core/options.js';

/**
 * @typedef {{ w?: number, arm?: string, come?: number, wag?: number, pump?: number, hop?: number, every?: number, side?: number, dip?: number,
 *   turn?: number, kid?: boolean, stay?: boolean, go?: boolean, stand?: boolean }} Gesture
 * @typedef {{ acts: ReadonlyArray<Gesture>, busy?: number, secs?: ReadonlyArray<number> | number, look?: number, halt?: number, pace?: number }} MoodRow
 * @typedef {{ x: number, y: number, mood: MoodRow, at?: number, every?: number, speed?: number, secs?: number, share?: number, reach?: number, late?: number }} Cause
 * @typedef {{ arm: number, come: number, wag: number, pump: number, hop: number, every: number, side: number, dip: number, turn: number,
 *   kid: boolean, stay: boolean, go: boolean, stand: boolean, w: number }} Act   a gesture made ready · arm: its code · w: its weight in the mood
 * @typedef {{ acts: Act[], stay: Act | null, stays: number, often: number, mid: number, uneven: number, look: number, halt: number, pace: number }} Mood
 *   a mood made ready · acts: without stay, the gesture that lasts, of which stays are the odds for who can · often: the square root of busy
 */

const MOOD = takes('moods', 'acts busy secs look halt pace'), GESTURE = takes('moods: a gesture', 'w arm come wag pump hop every side dip turn kid stay go stand'), CAUSED = takes('moods: a cause', 'x y mood at every speed secs share reach late');
/** what those who cheer do where no beat is given, each at a pace of its own @type {MoodRow} */
export const CHEERING = { look: 1, halt: 0.8, busy: 0.85, secs: [0.7, 2.1], acts: [{ w: 3, arm: 'up', wag: 1.5, go: true }, { w: 4, arm: 'up', hop: 0.24, every: 0.5, stand: true }, { w: 3, arm: 'wave', wag: 2.1, go: true },
  { w: 2, arm: 'clap', wag: 2.8 }, { w: 1, side: 0.3 }, { w: 26, arm: 'lift', kid: true, stay: true, come: 0.55 }] };


/**
 * Where the sums are done: a float handed to a call or returned by it would be allocated.
 * Given: where somebody is, the time (s), the length of the loop (0: none), of his own mood `busy` if it is not what the row says (else
 * NaN) and how long he has been at it. Found by reached(): how long he has been in the mood, how long that will last, how much of it
 * shows (one gesture sinks before the next one rises). Found by doing() and gesture(): the code of the arms, how far they have come
 * 0..1, their swing 0..1, height over the ground and step to the side (× height), feet apart, knees 0..1, looks away −1..1, gets up.
 */
export const MOVE = new Float64Array(20);
export const MX = 0, MY = 1, NOW = 2, SPAN = 3, BUSY = 4, SINCE = 5, AGE = 6, LEFT = 7, SHOWS = 8, ARM = 9, COME = 10, SWING = 11, RISE = 12, SIDE = 13, STANCE = 14, KNEES = 15, AWAY = 16, STANDS = 17;
/** of the cause just asked about: s since it got here, s it goes on (below 0: it is over) */ const HAD = 18, MORE = 19;
/** a row of a table of causes: when, where, speed, s it lasts, share, reach, late, number of the mood, number of the cause, the loop it is in (0: none), s after which it is over for everybody */
export const CAUSE = 12, C_AT = 0, C_X = 1, C_Y = 2, C_SPEED = 3, C_SECS = 4, C_SHARE = 5, C_REACH = 6, C_LATE = 7, C_MOOD = 8, C_NO = 9, C_LOOP = 10, C_OVER = 11;
/** s one takes to drop what he is doing when something reaches him, and to take it up again when that is over; how much longer a gesture takes to sink than to come; s it matters that something is just over */
const SINK = 0.12, AGAIN = 0.25, SLOWER = 1.4, AFTER = 1.5;
/** what somebody can do: has a child with him, is on the move, sits; the mood begins with a gesture */
export const HAS_KID = 1, WALKS = 2, SITS = 4, STARTS = 8;

/** A mood made ready. @param {MoodRow} m @param {readonly string[]} arms the code of an arm is its place here @returns {Mood} */
export function readMood(m, arms) {
  if (!m || !Array.isArray(m.acts)) throw new Error('moods: a mood is a row { acts: [{ arm: \'up\', w: 3 }, …], busy, secs, … }');
  MOOD(m);
  const list = m.acts.filter((a) => (a.w ?? 1) > 0).map((a) => {
    GESTURE(a);
    if (!(a.arm || a.dip || a.turn || a.side || a.hop)) throw new Error('moods: a gesture without a movement: it has an arm, dip, turn, side or hop');
    const arm = a.arm ? arms.indexOf(a.arm) : 0;
    if (arm < 0) throw new Error(`moods: no arm "${a.arm}" (${arms.join(', ')})`);
    return { arm, come: Math.max(0.01, a.come ?? 0.14), wag: a.wag ?? 0, pump: a.pump ?? 0, hop: a.hop ?? 0, every: Math.max(0.2, a.every ?? 0.5), side: a.side ?? 0, dip: a.dip ?? 0, turn: a.turn ?? 0,
      kid: !!a.kid, stay: !!a.stay, go: !!a.go, stand: !!a.stand, w: a.w ?? 1 };
  });
  const stay = list.find((a) => a.stay) ?? null, rest = list.filter((a) => !a.stay), all = rest.reduce((s, a) => s + a.w, 0), s = m.secs ?? [0.8, 2], lo = typeof s === 'number' ? s : s[0], hi = typeof s === 'number' ? s : s[1];
  if (!(lo > 0) || !(hi >= lo)) throw new Error('moods: a mood needs secs: [least, most]');
  return { acts: rest, stay, stays: stay ? stay.w / (stay.w + all) : 0, often: Math.sqrt(Math.max(0, Math.min(1, m.busy ?? 0.6))), mid: (lo + hi) / 2, uneven: Math.min(0.8, (hi - lo) / (hi + lo)), look: m.look ?? 0, halt: m.halt ?? 0, pace: m.pace ?? 1 };
}

/** what dice() stays under */
export const ONE = 2 ** 30;
/**
 * A throw for somebody: hash2 of core/rng.js, but a whole number, because a float that a call gives back is allocated.
 * @param {number} i who @param {number} k what for (1–9; of the n-th gesture n · 8 + 1–7) @param {number} no the cause
 */
export const dice = (i, k, no) => {
  let h = Math.imul(i, 0x27D4EB2D) ^ Math.imul(k, 0x165667B1) ^ Math.imul(no, 0x9E3779B1);
  h = Math.imul(h ^ (h >>> 15), 0x2C1B3C6D); h = Math.imul(h ^ (h >>> 12), 0x297A2D39);
  return (h ^ (h >>> 15)) >>> 2;
};

/** A cause into row e of a table. @param {Float64Array} E @param {number} e @param {Cause} c @param {number} at s @param {number} mood its number @param {number} no the number of the cause, under 2^30 @param {number} T the loop, 0 = none @param {number} far px it has to go at most */
export function setCause(E, e, c, at, mood, no, T, far) {
  CAUSED(c);
  if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) throw new Error('moods: a mood spreads from a place: give x and y');
  const speed = c.speed ?? 300, secs = c.secs ?? 3;
  if (!(speed > 0) || !(secs > 0)) throw new Error('moods: the speed and the secs of a cause are above 0');
  E[e + C_AT] = T > 0 ? at - Math.floor(at / T) * T : at; E[e + C_X] = c.x; E[e + C_Y] = c.y; E[e + C_SPEED] = speed; E[e + C_SECS] = secs; E[e + C_SHARE] = c.share ?? 1; E[e + C_REACH] = c.reach ?? 0; E[e + C_LATE] = c.late ?? 0.5;
  E[e + C_MOOD] = mood; E[e + C_NO] = no; E[e + C_LOOP] = T; E[e + C_OVER] = far / speed + E[e + C_LATE] + 1.3 * secs + AFTER;
}
/** Of the first n causes in E those that can matter to anybody at the time MOVE[NOW], into F → how many @param {Float64Array} E @param {number} n @param {Float64Array} F */
export function current(E, n, F) {
  let m = 0;
  for (let e = 0; e < n * CAUSE; e += CAUSE) {
    const T = E[e + C_LOOP], over = E[e + C_OVER]; let t = MOVE[NOW] - E[e + C_AT];
    if (T > 0) t -= Math.floor(t / T) * T;
    if (t >= 0 && (t < over || (T > 0 && over >= T))) { for (let k = 0; k < CAUSE; k++) F[m + k] = E[e + k]; m += CAUSE; }
  }
  return m / CAUSE;
}

/** Does member i, who is at MOVE[MX], MOVE[MY], join in when it gets there? @param {Float64Array} E @param {number} e the row's place @param {number} i */
export function joins(E, e, i) {
  const dx = MOVE[MX] - E[e + C_X], dy = MOVE[MY] - E[e + C_Y], reach = E[e + C_REACH];
  return dice(i, 1, E[e + C_NO] | 0) / ONE < E[e + C_SHARE] * (reach > 0 ? 1 - Math.sqrt(dx * dx + dy * dy) / reach : 1);
}
/** Has the cause at e got to member i by now? → MOVE[HAD], [MORE] @param {Float64Array} E @param {number} e @param {number} i */
const asks = (E, e, i) => {
  const dx = MOVE[MX] - E[e + C_X], dy = MOVE[MY] - E[e + C_Y], T = E[e + C_LOOP], secs = E[e + C_SECS], late = E[e + C_LATE], over = late + 1.3 * secs + AFTER;
  let t = MOVE[NOW] - E[e + C_AT] - Math.sqrt(dx * dx + dy * dy) / E[e + C_SPEED];
  if (T > 0) t -= Math.floor(t / T) * T;
  if (t < 0 || (t > over && (T === 0 || over < T)) || !joins(E, e, i)) return false;
  const no = E[e + C_NO] | 0, q = dice(i, 2, no) / ONE, holds = secs * (0.7 + 0.6 * dice(i, 3, no) / ONE);
  t -= late * (0.1 + 0.9 * q * q);                             // most notice soon, a few late
  if (t < 0) t += T;
  MOVE[HAD] = t; MOVE[MORE] = (T > 0 && holds > T ? T : holds) - t;
  return t >= 0;
};
/**
 * Which of the first n causes has a hold on member i, who is at MOVE[MX], MOVE[MY] at the time MOVE[NOW] → its number, −1 = none. The
 * one that got to him last counts, and when it is over the one before it, if that still lasts → MOVE[AGE], [LEFT], [SHOWS].
 * @param {Float64Array} E @param {number} n @param {number} i
 */
export function reached(E, n, i) {
  let row = -1, age = 1e9, left = 0, free = 1e9, sink = 0;
  for (let k = 0; k < n; k++) if (asks(E, k * CAUSE, i)) {
    if (MOVE[MORE] <= 0) free = Math.min(free, -MOVE[MORE]);
    else if (MOVE[HAD] < SINK) sink = Math.max(sink, MOVE[HAD]);                                   // (just here: first he drops what he is doing)
    else if (MOVE[HAD] < age) { row = k; age = MOVE[HAD]; left = MOVE[MORE]; }
  }
  if (row >= 0 && free < AGAIN) {                              // just over: did it come after this one, or before it?
    free = 1e9;
    for (let k = 0; k < n; k++) if (asks(E, k * CAUSE, i) && MOVE[MORE] <= 0 && MOVE[HAD] < age) free = Math.min(free, -MOVE[MORE]);
  }
  MOVE[SHOWS] = Math.min(1 - sink / SINK, free / AGAIN); MOVE[AGE] = age - SINK; MOVE[LEFT] = left;
  return row;
}

/** how early or late the k-th gesture begins (a half: in time, like the first and what comes after the n-th) @param {number} i @param {number} k @param {number} n @param {number} no */
const late = (i, k, n, no) => (k === 0 || k === n ? ONE / 2 : dice(i, k * 8 + 7, no));
/** @param {Act} a @param {number} can */
const fits = (a, can) => !(a.kid && !(can & HAS_KID)) && !(can & WALKS && !a.go) && !(can & SITS && !a.stand && (a.kid || a.arm > 7 || a.hop > 0 || a.side > 0 || a.dip > 0));

/** Does member i keep up what lasts in mood q? In every mood that has it the same people do. @param {Mood} q @param {number} i @param {number} me @param {number} can */
const keeps = (q, i, me, can) => q.stay !== null && fits(q.stay, can) && dice(i, 6, me) < q.stays * ONE;
/**
 * What member i keeps up, whatever moods come and go: it sinks when one comes that has nothing of the kind, and rises again after
 * that → the gesture (null: none), how far it has come in MOVE[COME].
 * @param {Float64Array} E @param {number} n @param {ReadonlyArray<Mood>} moods @param {Mood | null} own @param {number} i @param {number} me @param {number} can
 */
function keeping(E, n, moods, own, i, me, can) {
  /** @type {Act | null} */ let act = null;
  let up = 0;
  for (let k = own !== null && MOVE[BUSY] !== 0 ? -1 : 0; k < n; k++) {
    const q = k < 0 ? /** @type {Mood} */ (own) : moods[E[k * CAUSE + C_MOOD]];
    if (!keeps(q, i, me, can) || (k >= 0 && !asks(E, k * CAUSE, i))) continue;
    const a = /** @type {Act} */ (q.stay), down = SLOWER * a.come, since = k < 0 ? 1e9 : MOVE[HAD];
    let u = 1, ago = -1;                                       // how far up it is; s since it was down again
    if (k >= 0) { u = Math.min(1, (since - SINK) / a.come, 1 + MOVE[MORE] / down); ago = -MOVE[MORE] - down; }
    for (let j = 0; j < n; j++) {                              // what came after it and has nothing of the kind
      if (keeps(moods[E[j * CAUSE + C_MOOD]], i, me, can) || !asks(E, j * CAUSE, i) || MOVE[HAD] > since) continue;
      if (MOVE[MORE] > 0) ago = Math.max(ago, MOVE[HAD] - down);
      u = Math.min(u, Math.max(0, 1 - Math.min(MOVE[HAD], MOVE[HAD] + MOVE[MORE]) / down) + Math.max(0, -MOVE[MORE]) / a.come);
    }
    if (u > up) { up = u; act = a; } else if (u <= 0 && ago >= 0) MOVE[SHOWS] = Math.min(MOVE[SHOWS], ago / AGAIN);
  }
  MOVE[COME] = up;
  return act;
}

/**
 * What member i does now → the gesture in MOVE, and the number of the cause that has a hold on him. −1: none has, he does it by his own
 * mood · −2: nor has he got one, whatever else he does goes on, as far as MOVE[SHOWS] lets it.
 * @param {Float64Array} E @param {number} n @param {ReadonlyArray<Mood>} moods all of them, by number @param {Mood | null} own @param {number} i
 * @param {number} me the number his own gestures go by, like that of a cause @param {number} can HAS_KID | WALKS | SITS
 */
export function doing(E, n, moods, own, i, me, can) {
  let row = -1; MOVE[SHOWS] = 1;
  if (n > 0) row = reached(E, n, i);
  if (row < 0) { MOVE[AGE] = MOVE[NOW]; MOVE[LEFT] = 1e9; MOVE[SHOWS] = Math.min(MOVE[SHOWS], MOVE[SINCE] / AGAIN); }
  const act = keeping(E, n, moods, own, i, me, can);
  if (act) {
    const T = MOVE[SPAN], own = act.wag * (0.85 + 0.3 * dice(i, 7, me) / ONE), w = MOVE[NOW] * (T > 0 && own > 0 ? Math.max(1, Math.round(own * T)) / T : own), come = MOVE[COME];
    clear(); MOVE[ARM] = act.arm; MOVE[COME] = come; MOVE[SWING] = w - Math.floor(w); MOVE[STANDS] = act.stand ? 1 : 0;
  } else if (row >= 0) gesture(moods[E[row * CAUSE + C_MOOD]], i, E[row * CAUSE + C_NO] | 0, can | STARTS);
  else if (own) gesture(own, i, me, can);
  else return -2;
  return row;
}
const clear = () => { for (let m = ARM; m <= STANDS; m++) MOVE[m] = 0; };

/**
 * One gesture after the other, by mood q → what member i does MOVE[AGE] s into it when it lasts another MOVE[LEFT] s, as far as
 * MOVE[SHOWS] lets it. A mood with a cause starts with a gesture (STARTS); one's own has no beginning and closes after MOVE[SPAN] s.
 * @param {Mood} q @param {number} i @param {number} no the cause (what somebody does differs from one to the next) @param {number} can HAS_KID | WALKS | SITS | STARTS
 */
export function gesture(q, i, no, can) {
  const starts = (can & STARTS) !== 0, span = starts ? 0 : MOVE[SPAN], shows = MOVE[SHOWS], often = starts || MOVE[BUSY] !== MOVE[BUSY] ? q.often : Math.sqrt(Math.max(0, Math.min(1, MOVE[BUSY])));
  let P = q.mid * (0.8 + 0.4 * dice(i, 4, no) / ONE), n = 0, since = MOVE[AGE], left = MOVE[LEFT];
  clear();
  if (span > 0) { n = Math.max(1, Math.round(span / P)); P = span / n; since += (dice(i, 5, no) / ONE) * span; since -= Math.floor(since / span) * span; }
  // the k-th: no two of them take equally long
  const f = since / P; let k = Math.floor(f);
  if (f < k + q.uneven * (late(i, k, n, no) / ONE - 0.5)) k--; else if (f >= k + 1 + q.uneven * (late(i, k + 1, n, no) / ONE - 0.5)) k++;
  const from = k + q.uneven * (late(i, k, n, no) / ONE - 0.5), to = k + 1 + q.uneven * (late(i, k + 1, n, no) / ONE - 0.5), first = starts && k === 0;
  if (!first && dice(i, k * 8 + 2, no) / ONE >= often) return;
  since = (f - from) * P; left = Math.min(left, (to - from) * P * (first ? 1 : often) - since);
  if (left <= 0) return;
  /** @type {Act | null} */ let act = null;
  let sum = 0;
  for (let a = 0; a < q.acts.length; a++) if (fits(q.acts[a], can)) sum += q.acts[a].w;
  let v = (dice(i, k * 8 + 1, no) / ONE) * sum;
  for (let a = 0; a < q.acts.length; a++) if (fits(q.acts[a], can)) { act = q.acts[a]; if ((v -= act.w) < 0) break; }
  if (!act) return;
  const own = 0.85 + 0.3 * dice(i, k * 8 + 3, no) / ONE, way = dice(i, k * 8 + 5, no) < ONE / 2 ? -1 : 1, up = shows * Math.max(0, Math.min(1, since / act.come, left / (SLOWER * act.come))), w = since * act.wag * own;
  MOVE[ARM] = act.arm; MOVE[COME] = up; MOVE[SWING] = w - Math.floor(w); MOVE[STANDS] = act.stand ? 1 : 0;
  const e = Math.max(0, Math.min(1, since / 0.3, left / 0.3)), soft = shows * e * e * (3 - 2 * e);
  MOVE[KNEES] = act.dip * soft; MOVE[AWAY] = act.turn * way * soft;
  if (act.side > 0) { MOVE[SIDE] = act.side * way * soft; MOVE[RISE] = shows * 0.24 * e * (1 - e); MOVE[STANCE] = e > 0.02 && e < 0.98 ? 1 : 0; }      // (it lifts its feet)
  if (act.pump > 0) MOVE[COME] = up * (0.72 + 0.28 * Math.cos(6.283185307179586 * since * act.pump * own));
  if (act.hop > 0) {                                           // down on the knees, off the ground, down on the knees, and again; the last one lands in time
    const every = act.every / own, u = since / every - 0.36, j = Math.floor(u), s = (u - j) / 0.6;
    if (s >= 1) MOVE[KNEES] = shows * Math.min(1, since / 0.12, left / 0.12) * Math.sin(Math.PI * (s - 1) * 1.5);
    else if (u > 0 && (j + 0.96) * every < since + left) { MOVE[RISE] = shows * act.hop * (0.65 + 0.7 * dice(i + 977 * (j + 1), k * 8 + 4, no) / ONE) * 4 * s * (1 - s); MOVE[STANCE] = 1; }
  }
}
