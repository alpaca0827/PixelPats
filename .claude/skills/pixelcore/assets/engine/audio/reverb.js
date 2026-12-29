// @ts-check
// audio/reverb — the room the sound is in: one tail for the whole mix, so a step, a blade and a bell die away in the
// same cave. It is an option of createAudio, inside the engine's own graph: the page plays it, and record.mjs --audio
// writes the same room into the file, from a score and from a game's trace alike.
//
//   createApp({ …, audio: { manifest: {}, reverb: 'cave' } });                       // a room by name
//   createAudio({ manifest: {}, reverb: { room: 'hall', len: 2.4, sends: { sfx: 0.4, music: 0.2 } } });
//   audio.setReverb('room', 1.5);   audio.setReverb(null);                          // walk into another room, or outside
//
// The manifest may name the room of a scene, scenes: { crypt: { music, sfx, reverb: 'cave' } }: setScene changes it
// with the music (a scene that says nothing keeps the room, `reverb: null` is the open air).
//
// OPTIONS (a name alone is { room: name }; anything given replaces the room's own value):
//   room       'room' (furnished, close: 0.5 s), 'hall' (stone, large: 1.9 s; the default), 'cave' (long and dark:
//              2.8 s), 'canyon' (single echoes off far walls: 3.2 s)
//   len        s until the tail has fallen by 60 dB
//   predelay   s before the first echo: the distance to the walls. A longer one keeps a hit crisp in front of its tail
//   early      0..1: the share of the sound that comes back as single echoes; the rest is the smooth tail
//   spread     s over which the single echoes are strewn
//   bright, dark   Hz the tail reaches up to when it starts and when it ends (hard stone 8000, cloth and earth 2000)
//   sends      how much of each bus goes in: { sfx: 0.3, music: 0.15, ambience: 0, ui: 0 }. The tail is made as loud as
//              what goes in, so 0.3 puts it 10 dB under the sound itself. Over 0.5 steps and words turn to mud; beds of
//              rain or wind are a tail already; menus are in no room
//   gain       loudness of all of it (1)
//   seed       another room of the same size and matter (1)
//
// WHERE IT SITS: each bus after its volume -> its send -> the room -> master -> limiter. So volumes, ducking and mute
// reach the tail; the pause and underwater low-pass is on the music and ambience sends too, as on those buses.
//
// The room is built from core/rng.js: the same options give the same samples, and an offline render of the same
// events gives the same file (every connection goes through mix.js plug()). A render of a loop starts early enough for
// the tails of the end to be sounding at its first sample.
//
// COST: nothing without the option. With it: one stereo ConvolverNode (a few per cent of the audio thread for a 3 s
// room) and 2 to 6 ms on the main thread when the room is made: at the first gesture, and at each setReverb.
// LIMITS: one room at a time for the whole mix. A sound cannot be in another room than the listener.

import { makeRng } from '../core/rng.js';
import { takes } from '../core/options.js';
import { plug } from './mix.js';
import { makeFader } from './looper.js';

/**
 * @typedef {Object} ReverbOptions   see the head of this file
 * @property {string} [room]  @property {number} [len]  @property {number} [predelay]  @property {number} [early]
 * @property {number} [spread]  @property {number} [bright]  @property {number} [dark]
 * @property {{ sfx?: number, music?: number, ambience?: number, ui?: number }} [sends]  @property {number} [gain]
 * @property {number} [seed]
 */

/** The rooms by name. */
export const REVERB_ROOMS = Object.freeze({
  room: Object.freeze({ len: 0.5, predelay: 0.006, early: 0.5, spread: 0.03, bright: 7000, dark: 2600 }),
  hall: Object.freeze({ len: 1.9, predelay: 0.026, early: 0.25, spread: 0.07, bright: 6500, dark: 1800 }),
  cave: Object.freeze({ len: 2.8, predelay: 0.045, early: 0.3, spread: 0.16, bright: 4200, dark: 700 }),
  canyon: Object.freeze({ len: 3.2, predelay: 0.16, early: 0.65, spread: 0.9, bright: 3800, dark: 900 }),
});
const SENDS = Object.freeze({ sfx: 0.3, music: 0.15, ambience: 0, ui: 0 });
const ECHOES = 9;             // single early echoes per ear
const LOW_CUT = 110;          // Hz: a room's rumble under this only muddies a mix

const OPTIONS = takes('reverb', 'room len predelay early spread bright dark sends gain seed');

/**
 * Every value of a room, from a name, options or nothing (null: no reverb). Plain data: it goes into an audio trace.
 * @param {string | ReverbOptions | null | undefined} o
 * @returns {{ room: string, len: number, predelay: number, early: number, spread: number, bright: number, dark: number, gain: number, seed: number, sends: Record<string, number> } | null}
 */
export function resolveReverb(o) {
  if (!o) return null;
  if (typeof o !== 'string') OPTIONS(o);
  const q = typeof o === 'string' ? { room: o } : o, room = q.room ?? 'hall';
  const R = /** @type {Record<string, any>} */ (REVERB_ROOMS)[room];
  if (!R) throw new Error(`reverb: no room "${room}" (have: ${Object.keys(REVERB_ROOMS).join(', ')})`);
  for (const k of Object.keys(q.sends ?? {})) if (!(k in SENDS)) throw new Error(`reverb: no bus "${k}" to send from (have: ${Object.keys(SENDS).join(', ')})`);
  return { room, gain: 1, seed: 1, ...R, ...Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined)), sends: { ...SENDS, ...q.sends } };
}

/** Seconds a sound goes on sounding in a room: the first echo's delay and the tail. @param {string | ReverbOptions | null | undefined} o */
export function reverbSeconds(o) { const R = resolveReverb(o); return R ? R.predelay + R.len : 0; }

/** A one-pole low-pass's coefficient. @param {number} hz @param {number} sr */
const pole = (hz, sr) => 1 - Math.exp(-2 * Math.PI * Math.min(hz, sr * 0.45) / sr);

/**
 * What the room answers to one click, two ears: strewn single echoes, then noise that falls by 60 dB in `len` s and
 * gets darker as it falls. Each ear carries the energy of the click.
 * @param {BaseAudioContext} ctx @param {NonNullable<ReturnType<typeof resolveReverb>>} R
 */
function impulse(ctx, R) {
  const sr = ctx.sampleRate, pre = Math.round(R.predelay * sr), n = Math.max(64, Math.ceil(R.len * sr)), rng = makeRng(R.seed * 7919 + 17);
  const buf = ctx.createBuffer(2, pre + n, sr), low = pole(LOW_CUT, sr), wide = Math.max(1, R.spread * sr);
  const echo = new Float32Array(n);
  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch), r = rng.fork(ch + 1), tail = out.subarray(pre);
    echo.fill(0);
    // later echoes are weaker; the first one comes after `predelay` in both ears, a hair apart
    for (let k = 0; k < ECHOES; k++) {
      const at = k === 0 ? Math.round(r() * 0.0008 * sr) : Math.round(wide * (k - 0.5 + r()) / ECHOES);
      if (at < n) echo[at] += (r() < 0.5 ? -1 : 1) * (1 - 0.8 * k / ECHOES);
    }
    // tail and echoes each go through the same air: two one-pole low-passes that close as time passes, one low cut
    let a = 0, e0 = 0, e1 = 0, e2 = 0, t0 = 0, t1 = 0, t2 = 0, sumE = 0, sumT = 0, fall = 1, level = 1;
    const build = Math.min(n, wide), drop = Math.pow(10, -3 * 64 / n);
    for (let i = 0; i < n; i++) {
      if ((i & 63) === 0) {
        if (i) fall *= drop;
        a = pole(R.bright * Math.pow(R.dark / R.bright, i / n), sr);
        const b2 = (1 - a) * (1 - a);                               // what the closing filters take from noise is given back,
        level = fall / Math.sqrt(a ** 4 * (1 + b2) / (1 - b2) ** 3);   // so `len` holds for a dark room as for a bright one
      }
      // the smooth tail grows out of the echoes, and the last tenth runs out to nothing
      const w = (i < build ? i / build : 1) * (i > n * 0.9 ? (n - i) / (n * 0.1) : 1);
      t0 += a * ((r() * 2 - 1) * w - t0); t1 += a * (t0 - t1); t2 += low * (t1 - t2);
      e0 += a * (echo[i] - e0); e1 += a * (e0 - e1); e2 += low * (e1 - e2);
      const t = (t1 - t2) * level, e = e1 - e2;
      tail[i] = t; echo[i] = e;
      sumT += t * t; sumE += e * e;
    }
    const gt = sumT > 0 ? Math.sqrt((1 - R.early) / sumT) : 0, ge = sumE > 0 ? Math.sqrt(R.early / sumE) : 0;
    for (let i = 0; i < n; i++) tail[i] = tail[i] * gt + echo[i] * ge;
  }
  return buf;
}

/**
 * The nodes of one room on `ctx`. createAudio makes and connects it (its `reverb` option, setReverb); on a graph of
 * your own: plug(yourBus, room.inputs.sfx), plug(room.out, yourMaster).
 * @param {BaseAudioContext} ctx @param {string | ReverbOptions} o
 * @returns {{ inputs: Record<string, GainNode>, out: GainNode, lowpass: BiquadFilterNode, seconds: number,
 *   fade: (on: boolean, at: number, dur: number) => void, dispose: () => void }}
 *   inputs: a send per bus that has one · lowpass: on the music and ambience sends · fade: the whole room in or out
 */
export function createReverb(ctx, o) {
  const R = /** @type {NonNullable<ReturnType<typeof resolveReverb>>} */ (resolveReverb(o));
  const conv = ctx.createConvolver(), out = ctx.createGain(), lowpass = ctx.createBiquadFilter();
  conv.normalize = false;
  conv.buffer = impulse(ctx, R);
  lowpass.type = 'lowpass'; lowpass.frequency.value = 20000; lowpass.Q.value = 0.7;
  plug(lowpass, conv); plug(conv, out);
  const fader = makeFader(out.gain, R.gain);
  /** @type {Record<string, GainNode>} */
  const inputs = {};
  for (const [bus, v] of Object.entries(R.sends)) {
    if (!(v > 0)) continue;
    const g = inputs[bus] = ctx.createGain();
    g.gain.value = v;
    plug(g, bus === 'music' || bus === 'ambience' ? lowpass : conv);
  }
  return {
    inputs, out, lowpass, seconds: R.predelay + R.len,
    fade(on, at, dur) { fader.fade(on ? R.gain : 0, at, dur); },
    dispose() { for (const g of Object.values(inputs)) g.disconnect(); lowpass.disconnect(); conv.disconnect(); out.disconnect(); },
  };
}
