// @ts-check
// audio/scoremotion — movement that plays the score. scoreMotion() reads the events of a score (audio/score.js) or of
// a step sequencer and answers "how far is this move, now": 0 at rest, 1 ON the event. A lantern that dips on every
// kick, flags that snap on the clap, a fountain as high as the melody, a sign that beats with the bass.
//
//   const score = createScore({ loop: T, cues: [...], parts: [BEAT] });
//   const DANCE = scoreMotion(score, [
//     { on: 'kick', rise: 0.12, fall: 0.3 },          // 0: swings up BEFORE the kick and lands on it, then settles
//     { on: ['snare', 'clap'], fall: 0.2 },           // 1: jumps on either
//     { on: 'pluck', pitch: true, glide: 0.08 },      // 2: the melody: 0 its lowest note, 1 its highest
//     { beat: 4, fall: 0.6 },                         // 3: the first beat of every four
//   ]);
//   life.add(createDriver({ motion: DANCE, to: (v) => { hop = Math.round(v[0] * 6); jet = 20 + v[2] * 40; } }));
//   const y = 120 - Math.round(DANCE.value(t - i * 0.04, 0) * 5);      // a row of things, each a little later
//
// Nothing listens to sound. A score is a function of time, so the motion is one too: the same t gives the same value
// in the page, in a recording, muted, and in every pass of the loop, and at(0) and at(T) are the same numbers. That is
// also why a move can start before its note (`rise`), which no analyser of a playing sound can do: a foot is lifted
// first and comes down on the beat.
//
// SOURCE: a score (its cues and its sequencers; beds make no events), or a sequencer alone (a game's music: its
// pattern repeats, times are its own clock). A score with loop: 0 (a film) needs `seconds`, the length to read.
//
// A CHANNEL says which events it follows, and how a value moves around each of them:
//   on       the event's id: a synth voice of a note ('kick', 'pluck'), the id of a sound ('hit'), 'step*' for every
//            id that starts so, or a list of these. An id the score never plays throws, with the ids it has
//   note     with `on`: only these notes, 'E4' or a list (a lantern for each note of a tune)
//   every    instead of `on`: a pulse every so many seconds (snapped to divide the loop, as a cue's `every` is)
//   beat     instead of `on`: a pulse every so many beats of the score's first sequencer (1 = each, 4 = each bar of 4)
//   at       the first pulse of `every` (s) or of `beat` (beats): 0. { beat: 1, at: 0.5 } is the off-beat
//   rise     s before the event in which the value climbs, ever faster, to reach 1 on it (0: it jumps there)
//   hold     s it stays at 1 (0)
//   fall     s in which it drops back to 0, fast and then slower (0.25)
//   accent   how much the event's loudness counts: 1 = a hit half as loud as the channel's loudest reaches 0.5,
//            0 = all reach 1 (1)
//   amp, bias   the value is bias + amp * (0..1) (1, 0)
//   pitch    true: the value is the height of the last note between the channel's lowest (0) and highest (1), held
//            until the next. `glide` s (0) moves it to the next note so that it ARRIVES with it. rise, hold, fall and
//            accent are not used; drums have no pitch
//   Moves that overlap do not add up: the highest one shows.
//
// OPTIONS: hz (60): poses a second. Each event is moved to the pose nearest to it, so the value 1 is always shown: the
// error is half a pose, 8 ms at 60 and 42 ms at 12 (drawn on twos). In a loop hz is snapped to a whole number of poses.
// A sequencer alone counts them from each event, so its pattern closes at any bpm.
// Set it here and not on createDriver, which would sample between the events.
//
// The motion has what motionOf's has (anim/motion.js): at(t, out), value(t, i), channels, period, duration, once,
// snap(). hits(i) lists the events of channel i, [{ at, level }] in seconds, for what is fired and not moved: a
// schedule of bursts, a lamp's flash. LIGHT that beats must not feed the global lighting: give that lamp gi: 0.
// at() allocates nothing; a channel costs one search of its events. Build the motion once, at load.

import { createScore } from './score.js';
import { noteMidi } from './synth.js';
import { loopT, snapPeriod, stepRate } from '../core/period.js';
import { takes } from '../core/options.js';

/**
 * @typedef {Object} ScoreChannel   one value that follows some events of a score (see the head of this file)
 * @property {string | string[]} [on]  @property {string | number | Array<string | number>} [note]
 * @property {number} [every]  @property {number} [beat]  @property {number} [at]
 * @property {number} [rise]  @property {number} [hold]  @property {number} [fall]  @property {number} [accent]
 * @property {number} [amp]  @property {number} [bias]  @property {boolean} [pitch]  @property {number} [glide]
 *
 * @typedef {import('../anim/motion.js').Motion & { hits: (i: number) => Array<{ at: number, level: number }> }} ScoreMotion
 */

const gcd = (/** @type {number} */ a, /** @type {number} */ b) => { while (b) { const r = a % b; a = b; b = r; } return a; };
const lcm = (/** @type {number} */ a, /** @type {number} */ b) => (a / gcd(a, b)) * b;

/** Seconds after which a sequencer plays exactly the same again: every pattern, every walked note list, every pulse. */
function patternSeconds(/** @type {any} */ seq, /** @type {ScoreChannel[]} */ channels) {
  let n = 2;                                                                              // swing goes by odd and even steps
  for (const tr of seq.tracks) n = lcm(n, tr.n * (tr.hits > 0 ? tr.list.length / gcd(tr.list.length, tr.hits) : 1));
  for (const c of channels) if (c.beat !== undefined && c.beat > 0) n = lcm(n, Math.max(1, Math.round(c.beat * seq.stepsPerBeat)));
  return n * seq.stepDur;
}

/** Every event of a sequencer in [t0, t1), times from t0; a sequencer that is playing goes on where it was. */
function sequencerEvents(/** @type {any} */ seq, /** @type {number} */ t0, /** @type {number} */ t1) {
  const at = seq.cursor, played = seq.played, out = createScore({ parts: [seq] }).events(t0, t1);
  seq.seek(at); seq.played = played;
  return out;
}

const SCORE_MOTION_OPTIONS = takes('scoreMotion', 'hz seconds');

/**
 * Motion channels that follow the events of a score or a sequencer.
 * @param {any} source a score (createScore) or a sequencer (createSequencer)
 * @param {ScoreChannel[]} channels @param {{ hz?: number, seconds?: number }} [o] seconds: how much of a film's score to read
 * @returns {ScoreMotion}
 */
export function scoreMotion(source, channels, o = {}) {
  SCORE_MOTION_OPTIONS(o);
  const seq = source && typeof source.events !== 'function' && source.tracks ? source : null;
  if (!seq && !(source && typeof source.events === 'function')) throw new Error('scoreMotion: the first argument is a score (createScore) or a sequencer (createSequencer)');
  if (!Array.isArray(channels) || !channels.length) throw new Error('scoreMotion: needs a list of channels, [{ on: \'kick\' }, …]');
  const T = seq ? patternSeconds(seq, channels) : source.loop > 0 ? source.loop : 0, start = seq ? seq.start : 0;
  const span = T || (o.seconds ?? 0);
  if (!(span > 0)) throw new Error('scoreMotion: a score without a loop needs { seconds }: how much of it to read');
  const want = o.hz ?? 60;
  if (!(want > 0)) throw new Error('scoreMotion: hz must be over 0 (60 = every tick)');
  const hz = stepRate(want, seq ? 0 : T), N = seq ? T * hz : Math.round(T * hz);       // N: poses in a loop (0 = no loop)
  /** @type {any[]} */
  const events = (seq ? sequencerEvents(seq, start, start + span) : source.events(0, span)).filter((/** @type {any} */ e) => e.op === 'play' || e.op === 'note');
  const beatOf = seq ?? (source.parts ?? []).find((/** @type {any} */ p) => p.stepDur && p.stepsPerBeat);

  /** the events of a channel: [{ t, gain, midi }], t in [0, span) */
  const pick = (/** @type {ScoreChannel} */ c, /** @type {number} */ i) => {
    const pulse = c.beat !== undefined ? 'beat' : c.every !== undefined ? 'every' : '';
    if (pulse) {
      if (!(/** @type {number} */ (c[pulse]) > 0)) throw new Error(`scoreMotion channel ${i}: ${pulse} must be over 0`);
      if (pulse === 'beat' && !beatOf) throw new Error(`scoreMotion channel ${i}: beat needs a sequencer in the score's parts (use every: seconds)`);
      const beat = pulse === 'beat' ? beatOf.stepDur * beatOf.stepsPerBeat : 1;
      const P = snapPeriod(/** @type {number} */ (c[pulse]) * beat, T), t0 = (c.at ?? 0) * beat + (seq || pulse === 'every' ? 0 : beatOf.start ?? 0);
      const first = t0 - Math.floor(t0 / P + 1e-9) * P, out = [];
      for (let k = T ? 0 : Math.round((t0 - first) / P); first + k * P < span - 1e-6; k++) out.push({ t: first + k * P, gain: 1, midi: 0 });
      return out;
    }
    const names = c.on === undefined ? [] : Array.isArray(c.on) ? c.on : [c.on];
    if (!names.length) throw new Error(`scoreMotion channel ${i}: say which events: on: 'kick' (an id), beat: 1 or every: seconds`);
    const has = (/** @type {string} */ id) => names.some((n) => (n.endsWith('*') ? id.startsWith(n.slice(0, -1)) : id === n));
    const none = names.filter((n) => !events.some((e) => (n.endsWith('*') ? e.id.startsWith(n.slice(0, -1)) : e.id === n)));
    if (none.length) throw new Error(`scoreMotion channel ${i}: the score never plays "${none.join(', ')}" (it plays: ${[...new Set(events.map((e) => e.id))].join(', ') || 'nothing'})`);
    const mine = events.filter((e) => has(e.id)).map((e) => ({ t: e.t, gain: e.o && e.o.gain !== undefined ? Math.abs(e.o.gain) : 1, midi: e.op === 'note' ? noteMidi(e.a) : 0 }));
    const only = c.note === undefined ? null : (Array.isArray(c.note) ? c.note : [c.note]).map(noteMidi);
    const list = mine.filter((e) => (only ? only.includes(e.midi) : !c.pitch || e.midi > 0));
    if (!list.length) throw new Error(`scoreMotion channel ${i}: "${names.join(', ')}" ${only ? `never plays ${c.note}` : 'has no pitch'}`);
    return list;
  };

  const rows = channels.map((c, i) => {
    const list = pick(c, i).sort((a, b) => a.t - b.t);
    /** one entry per moment: of the events that fall together the loudest counts, and the highest note */
    const E = [];
    for (const e of list) {
      const q = E[E.length - 1];
      if (q && e.t - q.t < 1e-6) { q.gain = Math.max(q.gain, e.gain); q.midi = Math.max(q.midi, e.midi); } else E.push({ ...e });
    }
    let top = 0, lo = Infinity, hi = -Infinity;
    for (const e of E) { top = Math.max(top, e.gain); lo = Math.min(lo, e.midi); hi = Math.max(hi, e.midi); }
    const accent = c.accent ?? 1;
    return {
      n: E.length, times: E.map((e) => e.t),
      at: Float64Array.from(E, (e) => e.t * hz),                                          // in poses
      level: Float64Array.from(E, (e) => (c.pitch ? (hi > lo ? (e.midi - lo) / (hi - lo) : 0) : 1 - accent + (top > 0 ? accent * e.gain / top : 0))),
      pitch: !!c.pitch, glide: Math.max(0, c.glide ?? 0) * hz,
      rise: Math.max(0, c.rise ?? 0) * hz, hold: Math.max(0, c.hold ?? 0) * hz, fall: Math.max(0, c.fall ?? 0.25) * hz,
      amp: c.amp ?? 1, bias: c.bias ?? 0,
    };
  });
  const scratch = new Float64Array(rows.length);

  /** @type {ScoreMotion} */
  const M = {
    period: span, duration: span, once: !T, channels: rows.length,
    at(t, out) {
      t -= start;
      const rest = !!seq && t < -1e-9;                                                     // before the sequencer's start
      // the pose shown at t: a whole number, but of a bare sequencer the place itself, for its pattern is no whole number of poses (they
      // are then counted from each event: Math.round(k - at) below)
      const p = (T ? loopT(t, T) : t) * hz, k = seq ? p : Math.floor(p + 1e-6);
      for (let c = 0; c < rows.length; c++) {
        const R = rows[c], at = R.at, level = R.level, n = R.n;
        if (rest) { out[c] = R.bias; continue; }
        // j: the last event whose own pose is this one or an earlier one (an event half way between two shows on the first)
        let j = 0;
        for (let b = n; j < b;) { const m = (j + b) >> 1; if (at[m] <= k + 0.500001) j = m + 1; else b = m; }
        j--;
        let v = 0;
        if (R.pitch) {
          const a = j < 0 ? (T ? n - 1 : 0) : j, b = j + 1 < n ? j + 1 : T ? 0 : n - 1;
          const ta = at[a] - (j < 0 && T ? N : 0), tb = at[b] + (j + 1 >= n && T ? N : 0), g = Math.min(R.glide, tb - ta), d = seq ? Math.round(tb - k) : tb - k;
          const u = b !== a && d <= 0.5 ? 1 : g > 0 ? 1 - d / g : 0;
          v = level[a] + (u > 0 ? (level[b] - level[a]) * u * u * (3 - 2 * u) : 0);
        } else {
          // every event still falling, then every one already rising: the highest shows
          for (let m = j, off = 0, left = n; left > 0; left--, m--) {
            if (m < 0) { if (!T) break; m = n - 1; off += N; }
            const d = Math.round(k - at[m] + off + 1e-6);
            if (d > R.hold && d >= R.hold + R.fall) break;
            const u = d <= R.hold ? 1 : 1 - (d - R.hold) / R.fall;
            if (level[m] * u * u > v) v = level[m] * u * u;
          }
          for (let m = j + 1, off = 0, left = n; left > 0; left--, m++) {
            if (m >= n) { if (!T) break; m = 0; off += N; }
            const d = Math.round(at[m] + off - k - 1e-6);
            if (d > 0 && d >= R.rise) break;
            const u = d > 0 ? 1 - d / R.rise : 1;                                          // 0: the first event of a bare sequencer's next pass
            if (level[m] * u * u > v) v = level[m] * u * u;
          }
        }
        out[c] = R.bias + R.amp * v;
      }
      return out;
    },
    value(t, i = 0) { M.at(t, scratch); return scratch[i]; },
    snap() { return M; },                                                                  // it has the score's own loop
    hits(i) { const R = rows[i]; return R.times.map((at, k) => ({ at: at + start, level: R.level[k] })); },
  };
  return M;
}
