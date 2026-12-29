// @ts-check
// Procedural sounds (oscillators + filtered noise). audio.js uses these whenever a requested sfx id has no
// asset (missing from the manifest, file failed to load, or not decoded yet), so a project is never silent —
// and a project with no audio files at all gets placeholder sound by NAMING CONVENTION: an id is matched to a
// recipe exactly, then by alias, then by keyword ('door_slam' → hit, 'coin_get' → pickup, 'ui_tick' → ui_move),
// else a generic blip pitched from the id's hash (different unknown sounds stay distinguishable).
// Deterministic: the only "randomness" is a seeded noise buffer.
//
// One-shot recipes: jump land land_hard whoosh hit hurt pickup ignite ui_move ui_select ui_back dash step blip
//                   error death splash growl explosion generic
// Loop beds (startSynthLoop): hum rain wind water machine fire, anything else → a soft filtered-noise bed.
//
//   resolveSynth(id)                         -> [recipe, pitch] for any id (exact, alias, keyword, 'generic')
//   playSynth(ctx, dest, id, { gain, pitch, when }) -> duration in seconds (0 if nothing was scheduled)
//   startSynthLoop(ctx, dest, id, { gain, pitch }) -> { stop(fade) }   sustained bed for looped ids
//   SYNTH_RECIPES, SYNTH_LOOPS               the names (to list or audition them)
//
// Pitched voices for music without files (audio.note / sequencer.js use these):
//   playVoice(ctx, dest, voice, freq, { len, gain, when }) -> seconds   one note of a voice at freq Hz
//   SYNTH_VOICES   pluck bass lead saw pad bell organ bowed (pitched) · kick snare clap hat crash riser (SYNTH_DRUMS: freq > 0 tunes
//                  them, 0 = default). riser: a noise that swells for the note's whole length and stops dead
//   noteFreq('A4') = 440 · noteFreq(69) = 440 (a number is MIDI, fractions allowed) · noteMidi('C#3') = 49
//
// SOUNDS OF YOUR OWN. The names above are only the rows that ship. Define an instrument, a one-shot or a bed once, as
// the page loads (before the sequencer or score that names it), and every place that takes a name takes yours:
// audio.play, audio.loop and a score's beds, audio.note, a sequencer's track, a score's cue. Recordings have it too.
//
//   defineVoice('flute', { len: 0.5, play(ctx, out, t, f, len, g) {   // f Hz from time t, held len s, loudness g
//     const end = t + len + 0.12, e = synthEnv(ctx, out, t, 0.06, 0.12 * g, len, 0.12);  // up in .06 s, held, gone in .12
//     const o = synthOsc(ctx, e, 'sine', f, t, end);
//     synthOsc(ctx, e, 'sine', f * 2, t, end, 0, 0.2);                                    // the octave above, much quieter
//     synthLfo(ctx, o.frequency, 5, f * 0.008, t, end, 0.4, 0.2);                         // vibrato: from .2 s, full at .4
//     synthNoise(ctx, e, 'bandpass', t, f * 2, f * 2, 1.5, len, 0.3, 0.05);               // breath
//     return len + 0.12;                                                                  // seconds until it is silent
//   } });                              // drum: true in the row: a pattern's x plays it with f = 0, its own tuning
//   defineSound('bark', (ctx, out, t, pitch, g) => { synthTone(…); synthNoise(…); return 0.2; }, { words: /woof|yap/ });
//   defineBed('engine', { tone: 42, wave: 'sawtooth', filter: 'lowpass', hz: 420, lfo: 11, depth: 160, level: 0.2 });
//   SYNTH.voices.bell · SYNTH.sounds.hit · SYNTH.beds.wind   the rows there are: copy one, change it, define it
//
// The blocks: synthTone and synthNoise are struck and die away, synthEnv holds, synthOsc is a steady wave, synthLfo makes
// a value waver. Join nodes of your own with plug(from, to) (mix.js), never .connect(): an offline render is then the
// same bytes every time.
//
// All of it only touches the BaseAudioContext passed in, so it also runs on an OfflineAudioContext.

import { makeRng } from '../core/rng.js';
import { takes } from '../core/options.js';
import { plug } from './mix.js';

/** @typedef {{ gain?: number, pitch?: number, when?: number }} SynthOpts */
/** @typedef {(ctx: BaseAudioContext, out: AudioNode, t: number, p: number, g: number) => number} Recipe   from time t, pitch factor p, loudness g; returns the seconds until it is silent */

/** @type {WeakMap<BaseAudioContext, AudioBuffer>} */
const noiseCache = new WeakMap();

/** One second of deterministic white noise per context. @param {BaseAudioContext} ctx */
export function noiseBuffer(ctx) {
  let b = noiseCache.get(ctx);
  if (b) return b;
  const n = Math.floor(ctx.sampleRate);
  b = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = b.getChannelData(0);
  const rng = makeRng(0x5EED);
  for (let i = 0; i < n; i++) d[i] = rng() * 2 - 1;
  noiseCache.set(ctx, b);
  return b;
}

// ---- building blocks ------------------------------------------------------------------------

/**
 * A struck tone: a wave that goes from f0 to f1 Hz while it dies away over `dur` seconds. Returns its oscillator.
 * @param {BaseAudioContext} ctx @param {AudioNode} out @param {OscillatorType} type
 * @param {number} t start @param {number} f0 @param {number} f1 @param {number} dur
 * @param {number} peak loudness (0.05 quiet .. 0.7 a drum) @param {number} [attack] s
 */
export function synthTone(ctx, out, type, t, f0, f1, dur, peak, attack = 0.004) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(Math.max(1, f0), t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  plug(o, g); plug(g, out);
  o.start(t); o.stop(t + dur + 0.02);
  return o;
}

/**
 * Struck noise: through a filter that goes from f0 to f1 Hz while it dies away over `dur` seconds.
 * @param {BaseAudioContext} ctx @param {AudioNode} out @param {BiquadFilterType} ftype
 * @param {number} t @param {number} f0 @param {number} f1 @param {number} q @param {number} dur
 * @param {number} peak @param {number} [attack] s @param {number} [offset] where in the noise it starts, 0..0.9 s: give two bursts
 *   that sound together different ones
 */
export function synthNoise(ctx, out, ftype, t, f0, f1, q, dur, peak, attack = 0.003, offset = 0) {
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuffer(ctx);
  s.loop = true;
  f.type = ftype; f.Q.value = q;
  f.frequency.setValueAtTime(Math.max(10, f0), t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  plug(s, f); plug(f, g); plug(g, out);
  s.start(t, offset % 0.9); s.stop(t + dur + 0.02);
}

/**
 * A loudness that holds: a gain, plugged into `out`, that is up in `a` s, holds until t + len and is gone in `rel` s.
 * Put waves into it.
 * @param {BaseAudioContext} ctx @param {AudioNode} out @param {number} t @param {number} a @param {number} peak
 * @param {number} len @param {number} rel
 */
export function synthEnv(ctx, out, t, a, peak, len, rel) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  if (len > a) g.gain.setValueAtTime(peak, t + len);
  g.gain.setTargetAtTime(0, Math.max(t + a, t + len), rel / 4);
  plug(g, out);
  return g;
}

/**
 * A steady wave from t to `stop`; Infinity = until you stop it (a bed). Returns its oscillator.
 * @param {BaseAudioContext} ctx @param {AudioNode} out @param {OscillatorType} type @param {number} f
 * @param {number} t @param {number} stop @param {number} [detune] cents @param {number} [level] its share beside others in the same `out`
 */
export function synthOsc(ctx, out, type, f, t, stop, detune = 0, level = 1) {
  const o = ctx.createOscillator();
  o.type = type; o.frequency.setValueAtTime(Math.max(1, f), t);
  if (detune) o.detune.setValueAtTime(detune, t);
  if (level === 1) plug(o, out);
  else { const g = ctx.createGain(); g.gain.value = level; plug(o, g); plug(g, out); }
  o.start(t);
  if (stop < Infinity) o.stop(stop);
  return o;
}

/**
 * Make a value waver: `param` (an oscillator's frequency, a gain, a filter's frequency; or a list of them) goes `depth` up
 * and down round where it stands, `hz` times a second, from t to `stop` (Infinity = until you stop it). Returns its oscillator.
 * @param {BaseAudioContext} ctx @param {AudioParam | AudioParam[]} param @param {number} hz @param {number} depth in the param's own unit
 * @param {number} t @param {number} stop @param {number} [full] s from t until it has its full depth (0 = at once)
 * @param {number} [wait] s from t before it begins to grow
 */
export function synthLfo(ctx, param, hz, depth, t, stop, full = 0, wait = 0) {
  const l = ctx.createOscillator(), lg = ctx.createGain();
  l.frequency.value = hz;
  if (full > 0) {
    lg.gain.setValueAtTime(0, t);
    if (wait > 0) lg.gain.setValueAtTime(0, t + wait);
    lg.gain.linearRampToValueAtTime(depth, t + full);
  } else lg.gain.value = depth;
  plug(l, lg);
  for (const p of Array.isArray(param) ? param : [param]) lg.connect(p);
  l.start(t);
  if (stop < Infinity) l.stop(stop);
  return l;
}

const tone = synthTone, noise = synthNoise, env = synthEnv, osc = synthOsc;   // as the rows below write them

/** An id of a sound or a bed as the tables spell it: 'ui-move' is 'ui_move'. @param {string} id */
const spelled = (id) => id.replace(/-/g, '_');

// ---- recipes --------------------------------------------------------------------------------
// (ctx, out, t, pitch, gain) -> duration

/** @type {Record<string, Recipe>} */
const R = {
  // short rising blip
  jump(ctx, out, t, p, g) {
    tone(ctx, out, 'square', t, 250 * p, 540 * p, 0.10, 0.10 * g);
    tone(ctx, out, 'triangle', t, 500 * p, 1080 * p, 0.08, 0.10 * g);
    return 0.12;
  },
  // soft thud: sine drop + dull noise tick
  land(ctx, out, t, p, g) {
    tone(ctx, out, 'sine', t, 130 * p, 48 * p, 0.14, 0.5 * g, 0.002);
    noise(ctx, out, 'lowpass', t, 900, 220, 0.7, 0.07, 0.22 * g);
    return 0.16;
  },
  land_hard(ctx, out, t, p, g) {
    tone(ctx, out, 'sine', t, 110 * p, 36 * p, 0.24, 0.7 * g, 0.002);
    noise(ctx, out, 'lowpass', t, 1600, 180, 0.7, 0.16, 0.4 * g);
    return 0.26;
  },
  // air swish: band-passed noise sweeping up
  whoosh(ctx, out, t, p, g) {
    noise(ctx, out, 'bandpass', t, 700 * p, 3200 * p, 1.4, 0.17, 0.5 * g, 0.03, 0.31);
    return 0.19;
  },
  // crunchy impact
  hit(ctx, out, t, p, g) {
    noise(ctx, out, 'highpass', t, 900, 2400, 0.7, 0.07, 0.42 * g, 0.001, 0.12);
    tone(ctx, out, 'square', t, 210 * p, 80 * p, 0.09, 0.22 * g, 0.001);
    tone(ctx, out, 'sine', t, 95 * p, 50 * p, 0.12, 0.4 * g, 0.001);
    return 0.13;
  },
  // falling buzz with a wobble
  hurt(ctx, out, t, p, g) {
    const o = tone(ctx, out, 'sawtooth', t, 330 * p, 110 * p, 0.28, 0.2 * g, 0.004);
    synthLfo(ctx, o.frequency, 28, 26, t, t + 0.3);
    noise(ctx, out, 'bandpass', t, 1200, 400, 1, 0.16, 0.22 * g, 0.002, 0.5);
    return 0.3;
  },
  // two-note chime
  pickup(ctx, out, t, p, g) {
    tone(ctx, out, 'sine', t, 1175 * p, 1175 * p, 0.22, 0.2 * g, 0.002);
    tone(ctx, out, 'sine', t + 0.06, 1760 * p, 1760 * p, 0.32, 0.2 * g, 0.002);
    tone(ctx, out, 'triangle', t + 0.06, 3520 * p, 3520 * p, 0.14, 0.05 * g, 0.002);
    return 0.4;
  },
  // ignition: rising noise + warm swell + a small chime on top (something lights up / powers on)
  ignite(ctx, out, t, p, g) {
    noise(ctx, out, 'bandpass', t, 240, 2600, 0.9, 0.55, 0.45 * g, 0.12, 0.2);
    tone(ctx, out, 'sine', t, 196 * p, 392 * p, 0.7, 0.22 * g, 0.15);
    tone(ctx, out, 'sine', t + 0.22, 784 * p, 784 * p, 0.5, 0.12 * g, 0.01);
    tone(ctx, out, 'sine', t + 0.30, 1175 * p, 1175 * p, 0.5, 0.10 * g, 0.01);
    return 0.85;
  },
  ui_move(ctx, out, t, p, g) {
    tone(ctx, out, 'triangle', t, 700 * p, 700 * p, 0.045, 0.22 * g, 0.002);
    return 0.06;
  },
  ui_select(ctx, out, t, p, g) {
    tone(ctx, out, 'triangle', t, 660 * p, 660 * p, 0.06, 0.22 * g, 0.002);
    tone(ctx, out, 'triangle', t + 0.055, 990 * p, 990 * p, 0.12, 0.22 * g, 0.002);
    return 0.19;
  },
  ui_back(ctx, out, t, p, g) {
    tone(ctx, out, 'triangle', t, 560 * p, 560 * p, 0.06, 0.2 * g, 0.002);
    tone(ctx, out, 'triangle', t + 0.055, 392 * p, 392 * p, 0.12, 0.2 * g, 0.002);
    return 0.19;
  },
  dash(ctx, out, t, p, g) {
    noise(ctx, out, 'bandpass', t, 500, 2600, 0.8, 0.2, 0.5 * g, 0.012, 0.66);
    tone(ctx, out, 'sawtooth', t, 420 * p, 140 * p, 0.16, 0.08 * g, 0.004);
    return 0.22;
  },
  step(ctx, out, t, p, g) {
    noise(ctx, out, 'lowpass', t, 1400 * p, 500 * p, 0.8, 0.045, 0.22 * g, 0.001, 0.4);
    return 0.05;
  },
  blip(ctx, out, t, p, g) {
    tone(ctx, out, 'square', t, 440 * p, 420 * p, 0.04, 0.09 * g, 0.002);
    return 0.05;
  },
  error(ctx, out, t, p, g) {
    tone(ctx, out, 'square', t, 150 * p, 140 * p, 0.07, 0.14 * g, 0.002);
    tone(ctx, out, 'square', t + 0.1, 120 * p, 110 * p, 0.1, 0.14 * g, 0.002);
    return 0.22;
  },
  death(ctx, out, t, p, g) {
    tone(ctx, out, 'sawtooth', t, 420 * p, 55 * p, 0.9, 0.2 * g, 0.006);
    tone(ctx, out, 'sine', t, 210 * p, 40 * p, 0.9, 0.3 * g, 0.006);
    noise(ctx, out, 'lowpass', t, 3000, 200, 0.7, 0.7, 0.25 * g, 0.01, 0.05);
    return 0.95;
  },
  splash(ctx, out, t, p, g) {
    noise(ctx, out, 'lowpass', t, 3800 * p, 500 * p, 0.6, 0.36, 0.45 * g, 0.006, 0.77);
    tone(ctx, out, 'sine', t, 300 * p, 90 * p, 0.12, 0.2 * g, 0.002);
    return 0.4;
  },
  growl(ctx, out, t, p, g) {
    const o = tone(ctx, out, 'sawtooth', t, 90 * p, 60 * p, 0.6, 0.3 * g, 0.05);
    synthLfo(ctx, o.frequency, 17, 14, t, t + 0.62);
    noise(ctx, out, 'lowpass', t, 500, 260, 1, 0.5, 0.2 * g, 0.05, 0.6);
    return 0.62;
  },
  // boom: low noise burst with a long lowpass tail + a sub sine drop + a bright crack on top
  explosion(ctx, out, t, p, g) {
    noise(ctx, out, 'lowpass', t, 2400 * p, 120 * p, 0.8, 0.9, 0.7 * g, 0.004, 0.1);
    tone(ctx, out, 'sine', t, 90 * p, 30 * p, 0.7, 0.8 * g, 0.003);
    noise(ctx, out, 'highpass', t, 2500, 1200, 0.7, 0.08, 0.3 * g, 0.001, 0.45);
    return 0.95;
  },
  generic(ctx, out, t, p, g) {
    tone(ctx, out, 'sine', t, 520 * p, 480 * p, 0.08, 0.2 * g, 0.003);
    return 0.1;
  },
};

/** Names of the one-shot sounds, your own (defineSound) included. */
export const SYNTH_RECIPES = Object.keys(R);

/** Common alternative ids → [recipe, pitch multiplier]. Extend with registerSynthAlias(). */
/** @type {Record<string, [string, number]>} */
const ALIAS = {
  land_soft: ['land', 1], land_heavy: ['land_hard', 1], double_jump: ['jump', 1.5], wall_jump: ['jump', 1.18],
  swing: ['whoosh', 1], swish: ['whoosh', 1.2], throw: ['whoosh', 1.3], flap: ['whoosh', 0.6], gust: ['whoosh', 0.4],
  footstep: ['step', 1], footstep_stone: ['step', 1.2], footstep_metal: ['step', 1.6], footstep_wood: ['step', 1],
  footstep_soft: ['step', 0.8], footstep_water: ['splash', 2.2], ladder_step: ['step', 1.4],
  break: ['hit', 0.8], smash: ['hit', 0.7], crumble: ['hit', 0.6], coin: ['pickup', 1.2], save: ['pickup', 0.75],
  power_on: ['ignite', 1], power_up: ['ignite', 1.3], ui_pause: ['ui_select', 0.75], ui_open: ['ui_select', 1.25],
  ui_close: ['ui_back', 1], splash_in: ['splash', 1], splash_out: ['splash', 1.3], drip: ['pickup', 2.2],
  thunder: ['explosion', 0.5], boom: ['explosion', 1], roar: ['growl', 0.8], creak: ['growl', 1.8],
};

/**
 * Map an id to a recipe (project-specific names: registerSynthAlias('portal_open', 'ignite', 0.8)).
 * @param {string} id @param {string} recipe @param {number} [pitch]
 */
export function registerSynthAlias(id, recipe, pitch = 1) {
  if (!R[recipe]) throw new Error(`registerSynthAlias: no recipe "${recipe}"`);
  ALIAS[spelled(id)] = [recipe, pitch];
  resolved.clear();
}

/** Keyword → recipe, checked in order for ids that are neither a recipe nor an alias. */
/** @type {[RegExp, string, number][]} */
const KEYWORDS = [
  [/step|foot/, 'step', 1], [/jump|bounce|boing|hop/, 'jump', 1], [/land|thud|drop/, 'land', 1],
  [/explo|boom|blast|thunder/, 'explosion', 1],
  [/swing|whip|swish|whoosh|throw|gust|flap|puff|vent|slash|swipe/, 'whoosh', 1], [/hit|smash|break|clank|fire|impact|punch|slam|knock/, 'hit', 1],
  [/hurt|pain|damage/, 'hurt', 1], [/pickup|chime|coin|gem|collect|get|recover|read/, 'pickup', 1],
  [/ignite|light|power|burn|activate/, 'ignite', 1], [/select|confirm|open/, 'ui_select', 1], [/back|cancel|close/, 'ui_back', 1],
  [/^ui|move|tick|hover/, 'ui_move', 1], [/dash|charge|rush/, 'dash', 1], [/die|death/, 'death', 1],
  [/splash|water|drip|swim/, 'splash', 1], [/blip|talk|voice/, 'blip', 1], [/fail|error|deny/, 'error', 1],
  [/roar|growl|rumble|creak/, 'growl', 1],
];

/** @type {Map<string, [string, number]>} */
const resolved = new Map();

const DEFINE_SOUND_OPTIONS = takes('defineSound', 'words');

/**
 * A one-shot sound of your own: audio.play(name) and a score's `play` find it by its name (a built-in of that name is
 * replaced). `play` gets the time, a pitch factor and a loudness, and returns the seconds until it is silent.
 * @param {string} name @param {Recipe} play
 * @param {{ words?: RegExp }} [o]   words: other ids that play it too, asked before the built-in keywords
 */
export function defineSound(name, play, o = {}) {
  DEFINE_SOUND_OPTIONS(o);
  if (typeof play !== 'function') throw new Error(`defineSound "${name}": needs play(ctx, out, t, pitch, gain), which returns seconds`);
  const id = spelled(name);
  R[id] = play;
  if (!SYNTH_RECIPES.includes(id)) SYNTH_RECIPES.push(id);
  if (o.words) KEYWORDS.unshift([o.words, id, 1]);
  resolved.clear();
}

/**
 * Recipe + pitch for any sound id (never fails: unknown ids get a pitched generic blip).
 * @param {string} id @returns {[string, number]}
 */
export function resolveSynth(id) {
  let r = resolved.get(id);
  if (r) return r;
  const key = spelled(id);
  if (key !== id) { r = resolveSynth(key); resolved.set(id, r); return r; }
  if (R[id]) r = [id, 1];
  else if (ALIAS[id]) r = ALIAS[id];
  else {
    for (const [re, name, p] of KEYWORDS) if (re.test(id)) { r = [name, p]; break; }
    if (!r) {
      // stable pseudo-pitch from the id so different unknown sounds are at least distinguishable
      let h = 0;
      for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
      r = ['generic', 0.7 + (h % 13) / 12];
    }
  }
  resolved.set(id, r);
  return r;
}

/** True when `id` has a purpose-made recipe or alias (not just the generic blip). @param {string} id */
export function hasSynth(id) { return resolveSynth(id)[0] !== 'generic'; }

const PLAY_SYNTH_OPTIONS = takes('playSynth', 'gain pitch when');

/**
 * Schedule a procedural sound into `dest`. Returns its duration in seconds.
 * @param {BaseAudioContext} ctx @param {AudioNode} dest @param {string} id @param {SynthOpts} [opts]
 */
export function playSynth(ctx, dest, id, opts) {
  PLAY_SYNTH_OPTIONS(opts);
  const [name, pitch] = resolveSynth(id);
  const g = opts && opts.gain !== undefined ? opts.gain : 1;
  if (g <= 0) return 0;
  const p = pitch * (opts && opts.pitch !== undefined ? opts.pitch : 1);
  const t = Math.max(ctx.currentTime, opts && opts.when !== undefined ? opts.when : 0) + 0.001;
  return R[name](ctx, dest, t, p, g) || 1;
}

/**
 * A bed: a steady sound for a looped id. Noise through a filter, a steady tone, or both; `play` for anything else, alone or on top.
 * @typedef {object} Bed
 * @property {number} [level]             loudness of it all (0.1)
 * @property {BiquadFilterType} [filter]  noise through this filter (none: no noise) ...
 * @property {number} [hz]                ... at this frequency (800)
 * @property {number} [q]                 ... with this resonance (0.7)
 * @property {number} [lfo]               the filter's frequency goes up and down this often a second (0) ...
 * @property {number} [depth]             ... by this many Hz (0)
 * @property {number} [tone]              a steady tone of this many Hz (0 = none)
 * @property {OscillatorType} [wave]      its wave ('triangle')
 * @property {number} [toneLevel]         its loudness beside the noise (0.5)
 * @property {(ctx: BaseAudioContext, out: AudioNode, t: number, pitch: number) => AudioScheduledSourceNode[]} [play]
 *   start sources of your own into `out` at t and return them (stop() ends them); pitch = the loop's `pitch`, which only play hears
 */

/** The loop beds; `default` is what an id that names none of them gets. @type {Record<string, Bed>} */
const LOOPS = {
  hum: { filter: 'lowpass', hz: 260, q: 1.2, level: 0.14, tone: 55 },
  machine: { filter: 'lowpass', hz: 320, q: 1.5, level: 0.18, tone: 48, lfo: 3.3, depth: 80 },
  rain: { filter: 'highpass', hz: 2400, q: 0.5, level: 0.12 },
  wind: { filter: 'bandpass', hz: 520, q: 0.8, level: 0.16, lfo: 0.13, depth: 320 },
  water: { filter: 'lowpass', hz: 900, q: 0.7, level: 0.12, lfo: 0.4, depth: 260 },
  fire: { filter: 'bandpass', hz: 1300, q: 0.6, level: 0.1, lfo: 7, depth: 500 },
  default: { filter: 'lowpass', hz: 800, q: 0.6, level: 0.1 },
};

/** Names of the loop beds, your own (defineBed) included. */
export const SYNTH_LOOPS = Object.keys(LOOPS).filter((k) => k !== 'default');
/** the names that came through defineBed */
const ownBeds = new Set();

const BED_OPTIONS = takes('defineBed', 'level filter:allpass|bandpass|highpass|highshelf|lowpass|lowshelf|notch|peaking hz q lfo depth tone wave:custom|sawtooth|sine|square|triangle toneLevel play');

/**
 * A bed of your own: audio.loop(name) and a score's beds find it by its name, or by an id that contains it ('engine_2').
 * @param {string} name @param {Bed} bed   a built-in of that name is replaced
 */
export function defineBed(name, bed) {
  BED_OPTIONS(bed);
  if (!bed || !(bed.filter || bed.tone || bed.play)) throw new Error(`defineBed "${name}": needs filter (noise), tone (Hz) or play(ctx, out, t, pitch)`);
  const id = spelled(name);
  LOOPS[id] = { ...bed };
  ownBeds.add(id);
  if (!SYNTH_LOOPS.includes(id)) SYNTH_LOOPS.push(id);
}

/** The bed of a looped id: of that name, else one the id contains (yours first, the longest name of them). @param {string} id */
function loopFor(id) {
  const k = spelled(id);
  if (LOOPS[k]) return LOOPS[k];
  let hit = '';
  for (const name of SYNTH_LOOPS) if (k.includes(name) && (!hit || (ownBeds.has(name) && !(ownBeds.has(hit) && hit.length >= name.length)))) hit = name;
  return LOOPS[hit || 'default'];
}

const START_SYNTH_LOOP_OPTIONS = takes('startSynthLoop', 'gain pitch');

/**
 * Sustained procedural bed for a looped sound id (exact name, or an id containing one of SYNTH_LOOPS).
 * @param {BaseAudioContext} ctx @param {AudioNode} dest @param {string} id @param {{ gain?: number, pitch?: number }} [opts]
 * @returns {{ stop: (fade?: number) => void }}
 */
export function startSynthLoop(ctx, dest, id, opts) {
  START_SYNTH_LOOP_OPTIONS(opts);
  const bed = loopFor(id);
  const g = (opts && opts.gain !== undefined ? opts.gain : 1) * (bed.level ?? 0.1);
  const t = ctx.currentTime + 0.001;
  const out = ctx.createGain();
  out.gain.setValueAtTime(0, t);
  out.gain.linearRampToValueAtTime(g, t + 0.08);
  plug(out, dest);
  /** @type {AudioScheduledSourceNode[]} */
  const sources = [];
  /** @type {BiquadFilterNode | null} */
  let f = null;
  if (bed.filter) {
    const s = ctx.createBufferSource();
    f = ctx.createBiquadFilter();
    s.buffer = noiseBuffer(ctx); s.loop = true;
    f.type = bed.filter; f.frequency.value = bed.hz ?? 800; f.Q.value = bed.q ?? 0.7;
    plug(s, f); plug(f, out);
    s.start(t);
    sources.push(s);
  }
  if (bed.tone) {
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.type = bed.wave ?? 'triangle'; o.frequency.value = bed.tone; og.gain.value = bed.toneLevel ?? 0.5;
    plug(o, og); plug(og, out); o.start(t);
    sources.push(o);
  }
  if (f && bed.lfo) sources.push(synthLfo(ctx, f.frequency, bed.lfo, bed.depth ?? 0, t, Infinity));
  if (bed.play) sources.push(...bed.play(ctx, out, t, (opts && opts.pitch) ?? 1));
  let stopped = false;
  return {
    stop(fade = 0.1) {
      if (stopped) return;
      stopped = true;
      const now = ctx.currentTime;
      out.gain.cancelScheduledValues(now);
      out.gain.setTargetAtTime(0, now, Math.max(0.005, fade / 4));
      for (const s of sources) s.stop(now + fade + 0.05);
    },
  };
}

// ---- pitched voices (music without files) ---------------------------------------------------

const NOTE_INDEX = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/**
 * A note as a MIDI number: a name ('C4', 'f#2', 'Bb3'; octave 4 holds A4 = 69) or a number (returned as is).
 * Throws on a malformed name.
 * @param {string | number} n
 */
export function noteMidi(n) {
  if (typeof n === 'number') return n;
  const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(String(n).trim());
  if (!m) throw new Error(`note "${n}" is not a note (C4, F#3, Bb2 or a MIDI number)`);
  const semi = /** @type {Record<string, number>} */ (NOTE_INDEX)[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return (Number(m[3]) + 1) * 12 + semi;
}

/** A note name or MIDI number as Hz (A4 = 69 = 440 Hz). @param {string | number} n */
export const noteFreq = (n) => 440 * Math.pow(2, (noteMidi(n) - 69) / 12);

/**
 * An instrument. play: a note of f Hz (0 for a drum = its own tuning) from time t, held `len` s, at loudness g; returns the
 * seconds until it is silent.
 * @typedef {object} VoiceRow
 * @property {(ctx: BaseAudioContext, out: AudioNode, t: number, f: number, len: number, g: number) => number} play
 * @property {number} [len]     how long a note is held when nobody says so, s (0.3)
 * @property {boolean} [drum]   a pattern that names no note plays it with f = 0, not at C4
 */

/** The voices. @type {Record<string, VoiceRow>} */
const V = {
  // plucked string: bright attack, a low-pass that closes as it decays
  pluck: { len: 0.3, play(ctx, out, t, f, len, g) {
    const rel = 0.18, end = t + len + rel;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
    lp.frequency.setValueAtTime(Math.min(16000, f * 8), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(80, f * 1.5), t + len + rel);
    plug(lp, env(ctx, out, t, 0.004, 0.16 * g, 0.02, len + rel));
    osc(ctx, lp, 'sawtooth', f, t, end + 0.05); osc(ctx, lp, 'triangle', f * 2, t, end + 0.05);
    return len + rel;
  } },
  // round bass: saw under a low low-pass, plus a sine an octave down
  bass: { len: 0.28, play(ctx, out, t, f, len, g) {
    const rel = 0.08, end = t + len + rel;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 4;
    lp.frequency.setValueAtTime(Math.min(4000, f * 6), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(60, f * 2), t + Math.min(0.2, len));
    const e = env(ctx, out, t, 0.006, 0.22 * g, len, rel);
    plug(lp, e);
    osc(ctx, lp, 'sawtooth', f, t, end + 0.05); osc(ctx, e, 'sine', f / 2, t, end + 0.05);
    return len + rel;
  } },
  // square lead with a slow vibrato
  lead: { len: 0.25, play(ctx, out, t, f, len, g) {
    const rel = 0.06, end = t + len + rel;
    const o = osc(ctx, env(ctx, out, t, 0.01, 0.09 * g, len, rel), 'square', f, t, end + 0.05);
    synthLfo(ctx, o.frequency, 5.5, f * 0.012, t, end + 0.05, Math.min(0.3, len));
    return len + rel;
  } },
  // saw: three detuned saws under an open low-pass, a hard attack: the chords and hooks of dance music
  saw: { len: 0.2, play(ctx, out, t, f, len, g) {
    const rel = 0.12, end = t + len + rel;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1;
    lp.frequency.setValueAtTime(Math.min(14000, f * 14), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(200, f * 4), end);
    plug(lp, env(ctx, out, t, 0.004, 0.06 * g, len, rel));
    for (const d of [-12, 0, 12]) osc(ctx, lp, 'sawtooth', f, t, end + 0.05, d);
    return len + rel;
  } },
  // soft pad: two detuned saws, slow attack and release
  pad: { len: 1.2, play(ctx, out, t, f, len, g) {
    const rel = 0.6, end = t + len + rel;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.7; lp.frequency.value = Math.min(6000, f * 3);
    plug(lp, env(ctx, out, t, Math.min(0.35, len * 0.4), 0.07 * g, len, rel));
    osc(ctx, lp, 'sawtooth', f, t, end + 0.05, -7); osc(ctx, lp, 'sawtooth', f, t, end + 0.05, 7);
    return len + rel;
  } },
  // bell: a sine plus an inharmonic partial, long decay
  bell: { len: 0.1, play(ctx, out, t, f, len, g) {
    const dec = 1.4 + len, end = t + dec;
    const e1 = env(ctx, out, t, 0.002, 0.14 * g, 0.002, dec), e2 = env(ctx, out, t, 0.002, 0.06 * g, 0.002, dec * 0.4);
    osc(ctx, e1, 'sine', f, t, end + 0.05); osc(ctx, e2, 'sine', f * 2.76, t, end + 0.05);
    return dec;
  } },
  // organ: octave-stacked sines, flat sustain
  organ: { len: 0.4, play(ctx, out, t, f, len, g) {
    const rel = 0.05, end = t + len + rel;
    const e = env(ctx, out, t, 0.01, 0.08 * g, len, rel);
    osc(ctx, e, 'sine', f, t, end + 0.05); osc(ctx, e, 'sine', f * 2, t, end + 0.05); osc(ctx, e, 'triangle', f / 2, t, end + 0.05);
    return len + rel;
  } },
  // bowed string: a saw through a body resonance, slow bow attack, delayed vibrato, a little bow noise
  bowed: { len: 0.6, play(ctx, out, t, f, len, g) {
    const rel = 0.16, end = t + len + rel;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.2; lp.frequency.value = Math.min(9000, f * 5);
    const body = ctx.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 900; body.Q.value = 1.4; body.gain.value = 5;
    const e = env(ctx, out, t, Math.min(0.09, len * 0.3), 0.1 * g, len, rel);
    plug(lp, body); plug(body, e);
    const o = osc(ctx, lp, 'sawtooth', f, t, end + 0.05), o2 = osc(ctx, lp, 'sawtooth', f, t, end + 0.05, 4);
    synthLfo(ctx, [o.frequency, o2.frequency], 5.2, f * 0.009, t, end + 0.05, Math.min(0.4, len), Math.min(0.15, len * 0.5));
    noise(ctx, e, 'bandpass', t, f * 3, f * 3, 1.5, len + rel * 0.5, 0.05, Math.min(0.08, len * 0.3));
    return len + rel;
  } },
  // drums, and noises that behave like them: freq (if > 0) tunes the body
  kick: { len: 0.25, drum: true, play(ctx, out, t, f, len, g) {
    const f0 = f > 0 ? f : 140;
    tone(ctx, out, 'sine', t, f0, f0 * 0.32, len, 0.75 * g, 0.002);
    noise(ctx, out, 'lowpass', t, 2400, 300, 0.7, 0.03, 0.2 * g, 0.001);
    return len;
  } },
  snare: { len: 0.16, drum: true, play(ctx, out, t, f, len, g) {
    noise(ctx, out, 'bandpass', t, 2600, 1400, 0.8, len, 0.45 * g, 0.001, 0.4);
    tone(ctx, out, 'triangle', t, f > 0 ? f : 200, (f > 0 ? f : 200) * 0.7, len * 0.6, 0.25 * g, 0.001);
    return len;
  } },
  // hand clap: three quick noise bursts a few ms apart, then a short room tail
  clap: { len: 0.14, drum: true, play(ctx, out, t, f, len, g) {
    const fc = f > 0 ? f : 1500;
    for (let k = 0; k < 3; k++) noise(ctx, out, 'bandpass', t + k * 0.011, fc, fc, 1.1, 0.02, 0.38 * g, 0.001, 0.13 * k);
    noise(ctx, out, 'bandpass', t + 0.03, fc, fc * 0.7, 0.9, len, 0.2 * g, 0.002, 0.5);
    return len + 0.03;
  } },
  hat: { len: 0.05, drum: true, play(ctx, out, t, f, len, g) {
    noise(ctx, out, 'highpass', t, f > 0 ? f : 7000, f > 0 ? f : 7000, 0.9, len, 0.22 * g, 0.001, 0.7);
    return len;
  } },
  // crash cymbal: a splash of noise over a ring of squares that share no harmonic, and a long fall
  crash: { len: 1.8, drum: true, play(ctx, out, t, f, len, g) {
    const f0 = f > 0 ? f : 5000;
    noise(ctx, out, 'highpass', t, f0, f0 * 0.8, 0.6, len, 0.3 * g, 0.001, 0.3);
    noise(ctx, out, 'bandpass', t, f0 * 0.7, f0 * 0.5, 0.8, len * 0.4, 0.22 * g, 0.001, 0.6);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = f0; hp.Q.value = 0.7;
    const e = ctx.createGain();
    e.gain.setValueAtTime(0.035 * g, t); e.gain.exponentialRampToValueAtTime(0.0008, t + len * 0.7);
    plug(hp, e); plug(e, out);
    for (const k of [0.41, 0.57, 0.83]) osc(ctx, hp, 'square', f0 * k, t, t + len * 0.7 + 0.02);
    return len;
  } },
  // riser: noise that opens and swells for `len` s and stops dead: the beat after it falls. With a pitch, a saw climbs an
  // octave inside it
  riser: { len: 2, drum: true, play(ctx, out, t, f, len, g) {
    const end = t + len, stop = end + 0.03;
    const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), e = ctx.createGain();
    s.buffer = noiseBuffer(ctx); s.loop = true;
    bp.type = 'bandpass'; bp.Q.value = 1.1;
    bp.frequency.setValueAtTime(320, t); bp.frequency.exponentialRampToValueAtTime(7200, end);
    e.gain.setValueAtTime(0.004 * g, t); e.gain.exponentialRampToValueAtTime(Math.max(0.0008, 0.34 * g), end); e.gain.linearRampToValueAtTime(0, stop);
    plug(s, bp); plug(bp, e); plug(e, out);
    s.start(t, 0.2); s.stop(stop);
    if (f > 0) {
      const lp = ctx.createBiquadFilter(), v = ctx.createGain();
      lp.type = 'lowpass'; lp.frequency.setValueAtTime(f * 3, t); lp.frequency.exponentialRampToValueAtTime(Math.min(12000, f * 24), end);
      v.gain.setValueAtTime(0.002 * g, t); v.gain.exponentialRampToValueAtTime(Math.max(0.0008, 0.09 * g), end); v.gain.linearRampToValueAtTime(0, stop);
      plug(lp, v); plug(v, out);
      for (const d of [-9, 9]) osc(ctx, lp, 'sawtooth', f, t, stop, d).frequency.exponentialRampToValueAtTime(f * 2, end);
    }
    return len;
  } },
};
/** Voice names for audio.note / the sequencer, your own (defineVoice) included. */
export const SYNTH_VOICES = Object.keys(V);
/** The voices with `drum` in their row: they play their own tuning when a pattern names no note. */
export const SYNTH_DRUMS = SYNTH_VOICES.filter((k) => V[k].drum);

const VOICE_OPTIONS = takes('defineVoice', 'play len drum');

/**
 * An instrument of your own: audio.note, a sequencer's track and a score's cue find it by its name (a built-in of that
 * name is replaced). See the head of this file for one written out.
 * @param {string} name @param {VoiceRow} row
 */
export function defineVoice(name, row) {
  VOICE_OPTIONS(row);
  if (!row || typeof row.play !== 'function') throw new Error(`defineVoice "${name}": needs play(ctx, out, t, f, len, gain), which returns seconds`);
  V[name] = { ...row };
  if (!SYNTH_VOICES.includes(name)) SYNTH_VOICES.push(name);
  const at = SYNTH_DRUMS.indexOf(name);
  if (row.drum && at < 0) SYNTH_DRUMS.push(name);
  else if (!row.drum && at >= 0) SYNTH_DRUMS.splice(at, 1);
}

/** The rows behind the names: read one, copy it, change it, and define it under a name of yours. */
export const SYNTH = Object.freeze({ sounds: R, beds: LOOPS, voices: V });

/** Voices asked for that nobody defined (each is warned about once). @type {Set<string>} */
const unknown = new Set();
/** @param {string} name */
function voiceOf(name) {
  if (V[name]) return V[name];
  if (!unknown.has(name)) {
    unknown.add(name);
    console.warn(`synth: no voice "${name}": it plays as a pluck (have: ${SYNTH_VOICES.join(' ')}; defineVoice adds one)`);
  }
  return V.pluck;
}

/** Default note length (s) of a voice (unknown voice: the pluck's). @param {string} voice */
export const voiceLength = (voice) => voiceOf(voice).len ?? 0.3;

const PLAY_VOICE_OPTIONS = takes('playVoice', 'len gain when');

/**
 * One note. `len` = seconds the note is held (default per voice); the release follows. Returns the seconds until it
 * is silent. An unknown voice plays as a pluck, with one warning.
 * @param {BaseAudioContext} ctx @param {AudioNode} dest @param {string} voice @param {number} freq Hz (drums: 0 = default)
 * @param {{ len?: number, gain?: number, when?: number }} [o]
 */
export function playVoice(ctx, dest, voice, freq, o = {}) {
  PLAY_VOICE_OPTIONS(o);
  const v = voiceOf(voice), len = Math.max(0.01, o.len ?? v.len ?? 0.3);
  const t = Math.max(ctx.currentTime, o.when ?? ctx.currentTime);
  return v.play(ctx, dest, t, freq, len, o.gain ?? 1) || len;
}
