// @ts-check
// scene/__NAME__: the play plane the others stand on (ground, a wall, the lamp). Owner: __NAME__. The contract is in main.js.
// A neutral placeholder: REPLACE ME.
import { paintSurface, shapeRect, formRelief, formPlane, formFlat, patternOf, makeStyle, stepFlicker, bakeOcclusion, Z } from '../../engine/pixelcore.js';
import { T, SEED, S, px, R, RAMP, LAMP } from '../shared.js';

const { STONE, WARM } = RAMP;
/** the light is STEADY, only the glass flickers: a pool that flickers re-tones every px it lies on, five times a second */
const LIGHT = { name: 'lamp', kind: 'point', ...LAMP };
const S_GLASS = makeStyle({ z: Z.PROP - 0.01, occ: 0, emis: 110 });

export default {
  /** @param {any} ctx */
  bake(ctx) {
    const L = ctx.layers.surface, [x, y, w, h] = R.floor, ground = shapeRect(x, y, w, h);
    // occ 255 blocks lamps (the ground); a wall seen face-on takes 0, so the lamp's pool lands on it
    paintSurface(L, ground, formRelief({ shape: ground, round: px(8), bumps: [[0.02 / S.k, S.len(9)], [0.06 / S.k, S.len(4)]], seed: SEED }),
      { ramp: STONE, body: 6, pattern: patternOf('courses', { cell: [px(46), px(7)], seed: SEED }), wear: 0.35, occ: 255, seed: SEED }, { z: Z.SURFACE });
    paintSurface(L, shapeRect(x, y, w, 2), formPlane({ pitch: 60 }), { ramp: STONE, body: 9, occ: 255 }, { z: Z.SURFACE, ztest: false });
    paintSurface(L, shapeRect(R.wall[0], R.wall[1], R.wall[2], R.wall[3]), formFlat({ origin: [R.wall[0], R.wall[1]] }),
      { ramp: STONE, body: 6, pattern: patternOf('courses', { cell: [px(18), px(7)], seed: SEED + 1 }), wear: 0.3, occ: 0, seed: SEED + 1 }, { z: Z.WALL });
    L.brush({ z: Z.PROP, occ: 0 });
    L.rect(LAMP.x - 1, LAMP.y + 2, 2, y - LAMP.y - 2, STONE[4]);
    L.rect(LAMP.x - 3, LAMP.y - 4, 6, 2, STONE[4]);
    bakeOcclusion(L);
  },
  /** @param {any} r @param {number} t */
  draw(r, t) {
    r.batch.style(S_GLASS);
    r.batch.rect(LAMP.x - 2, LAMP.y - 2, 4, 4, WARM[stepFlicker(t, T, 5, 3) > 0 ? 3 : 1]);
  },
  /** @param {any} r */
  lights(r) { r.addLight(LIGHT); },
  boxes: () => [{ name: 'lamp', kind: 'light', x: LAMP.x - 3, y: LAMP.y - 4, w: 6, h: 8 }],
};
