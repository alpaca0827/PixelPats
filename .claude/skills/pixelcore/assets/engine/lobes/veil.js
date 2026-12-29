// @ts-check
// lobes/veil — a look for createLobes (lobes.js): ONE LOOKS THROUGH IT. Flat steps of colour and opacity, no gradient: steam over a bath, breath, powder, cold
// air on a stair, mist, ink that sinks in water.
//
//   life.add(createLobes({ moves: rise({ from: [478, 262], w: 40, len: 90 }), look: veil({ ramp: 'MIST' }), colors: MIST.slice(3, 6) }));
//   life.add(createLobes({ moves: lie({ ground: land, span: [0, 640] }), look: veil({ alphas: [0.2, 0.4, 0.6] }), colors: [MIST[4]] }));
//
// veil({ ... })
//   alphas   how opaque each colour is, thin → dense ([.22, .4, .6]; lying: [.2, .4, .6], in even steps up to the last)
//   ramp     a name given to r.registerRamps: every px it touches stays a step of that ramp (the way to keep it off foreign colours); so do sparks and glow that
//            cross it, which turn grey: no ramp where fire passes through. Without one: palette entries from veilTones(what lies behind, colour, alphas)
//   lit      true: the scene's light falls on it (false; lying: true) · blend 'alpha' · gain 1 · absorb 1, as fx.style · air true: fx.skipAir drops it
//   RISING   bands [{ to: .2, colors, alphas }]: other tones up to that share of the way, from the source: the glow of what it comes out of ·
//            keepOff [[x, y, w, h], …]: places it never covers · hz 7.5 (from a point 12): pictures a second · blow 0, as solid()
//   LYING    seam 0 … 1: how far the step from one to the next is dithered (.25, over all the ground .35; 0 a clean edge, for a thin one whose dots would show) ·
//            grain 0 … 1: how much its billows carve it (.7) · wade 0 … 1: share of it that also lies over actors, in hollows (.6) · part 0 … 1: how far it gives
//            way where r.fx.part() opens it (1) · rim .8: share of a bank on a floor that fades toward its edge

import { takes } from '../core/options.js';
import { Z } from '../gfx/depth.js';
import { RUN, noFront, noUse } from './shared.js';

const OPTIONS = takes('veil', 'alphas ramp lit blend:add|alpha|mix gain absorb air bands keepOff hz blow seam grain wade part rim');
const OFF = Object.freeze({ blend: /** @type {'alpha'} */ ('alpha'), lit: false, gain: 1, z: 0, air: false, on: null, absorb: 1, ramp: null, thin: 0, parallax: null });

/**
 * See-through flat steps (the header).
 * @param {{ alphas?: ArrayLike<number>, ramp?: string | null, lit?: boolean, blend?: 'alpha' | 'add' | 'mix', gain?: number, absorb?: number, air?: boolean, bands?: ReadonlyArray<{ to: number, colors?: ArrayLike<number>, alphas?: ArrayLike<number> }>,
 *   keepOff?: ReadonlyArray<ArrayLike<number>>, hz?: number, blow?: number | ArrayLike<number>, seam?: number, grain?: number, wade?: number, part?: number, rim?: number }} [o]
 */
export const veil = (o = {}) => { OPTIONS(o); return { ...o, name: 'veil', lays, check: OPTIONS }; };

/** What rises, drawn so. @param {any} own @param {import('./shared.js').Common} q @returns {import('./shared.js').Lay} */
function lays(own, q) {
  OPTIONS(own); noUse('rise', own, 'seam grain wade part rim'); noFront(q);
  const C = q.colors, A0 = own.alphas ?? [0.22, 0.4, 0.6], bands = [...(own.bands ?? []), { to: 1e9, colors: C, alphas: A0 }], pass0 = 0;
  /** tone and alpha by band x 3 + level - 1 */
  const tones = new Int32Array(bands.length * 3), alphas = new Float64Array(bands.length * 3);
  bands.forEach((b, i) => { for (let l = 0; l < 3; l++) { const c = b.colors ?? C, a = b.alphas ?? A0; tones[i * 3 + l] = c[Math.min(c.length - 1, l)]; alphas[i * 3 + l] = a[Math.min(a.length - 1, l)]; } });
  const STY = { blend: own.blend ?? 'alpha', lit: !!own.lit, gain: own.gain ?? 1, z: q.z ?? Z.PROP - 0.02, air: own.air ?? true, on: null, absorb: own.absorb ?? 1, ramp: own.ramp ?? null, thin: 0, parallax: null };
  return {
    hz: own.hz, keepOff: own.keepOff ?? [], thins: true, levels: Math.min(3, C.length), bands, pass0,
    drawFx(fx, runs, X, Y) {
      if ((fx.skipAir && STY.air) || runs.n === 0) return;
      fx.style(STY);
      const a = runs.data;
      for (let i = 0, s = 0; i < runs.n; i++, s += RUN) { const id = a[s + 3]; if (a[s + 4] < 0) fx.rect(X + a[s + 1], Y + a[s], 1, a[s + 2], tones[id], alphas[id]); else fx.rect(X + a[s], Y + a[s + 1], a[s + 2], 1, tones[id], alphas[id]); }
      fx.style(OFF);
    },
  };
}
