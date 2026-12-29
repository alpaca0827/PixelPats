// @ts-check
// scene/__NAME__: what closes the view, on the layer 'far'. Owner: __NAME__. The contract is in main.js.
// A neutral placeholder: REPLACE ME.
import { paintSurface, shapeFn, formRelief, patternOf, valueNoise, makeStyle, held, wave } from '../../engine/pixelcore.js';
import { createLobes } from '../../engine/lobes.js';
import { lie } from '../../engine/lobes/lie.js';
import { T, SEED, W, H, S, px, P, RAMP } from '../shared.js';

const { STONE, WARM } = RAMP;
/** the ridge's top row at x */
const top = (/** @type {number} */ x) => Math.round(H * (0.58 - 0.22 * valueNoise((x * 0.011) / S.k, 0, SEED) - 0.05 * valueNoise((x * 0.05) / S.k, 3, SEED)));
const BEACON = [Math.round(W * 0.7), top(Math.round(W * 0.7)) - px(9)];
const S_BEACON = makeStyle({ z: P.far.z - 0.005, occ: 0, emis: 90, emisGI: 0 });

export default {
  /** @param {any} ctx */
  bake(ctx) {
    const L = ctx.layers.far, rows = Array.from({ length: L.w }, (_, x) => top(x));
    const ridge = shapeFn(0, 0, L.w, L.h, (x, y) => (y >= rows[x] ? 1 : 0));
    paintSurface(L, ridge, formRelief({ shape: ridge, round: px(36), bumps: [[0.012 / S.k, S.len(24)], [0.04 / S.k, S.len(10)]], seed: SEED }),
      { ramp: STONE, body: 8, pattern: patternOf('grain', { cell: [px(56), px(5)], small: 0, seed: SEED }), detail: P.far.detail, seed: SEED });
    L.brush({ z: P.far.z });
    L.rect(BEACON[0], BEACON[1] + 2, 2, px(10), STONE[3]);
  },
  /** @param {any} life */
  kits(life) {
    life.add(createLobes({ moves: lie({ box: [-px(60), Math.round(H * 0.07), W + px(120), Math.round(H * 0.2)], count: 7, drift: S.len(5), size: [px(40), px(90), 0.1] }),
      colors: [STONE[7], STONE[6], STONE[5]], plane: P.far, seed: SEED }));
  },
  /** a beacon that swells and fades in held steps @param {any} r @param {number} t */
  draw(r, t) {
    r.batch.style(S_BEACON);
    r.batch.rect(BEACON[0], BEACON[1], 2, 2, WARM[Math.round(1.5 + 1.5 * wave(held(t, T, 5), T, 2))]);
  },
  /** none per frame: r.addLight reaches the play plane and what is in front of it. A lamp that stands on this layer is an entry of env.lamps */
  lights() {},
  boxes: () => [{ name: 'beacon', kind: 'light', x: BEACON[0] - 2, y: BEACON[1] - 2, w: 6, h: 6 }],
};
