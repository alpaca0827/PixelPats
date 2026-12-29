// @ts-check
// scene/__NAME__: a thing of its own on the play plane. Owner: __NAME__. The contract is in main.js.
// A neutral placeholder: REPLACE ME.
import { paintSurface, shapeRect, formBevel, patternOf, makeStyle, swayTable, OCC_CAST, Z } from '../../engine/pixelcore.js';
import { T, SEED, W, px, R, RAMP, wind } from '../shared.js';

const { STONE } = RAMP;
/** where it stands (a place another module reads belongs in R, shared.js) */
const X = Math.round(W * __AT__) - px(20), WIDE = px(40), TALL = px(34), Y = R.floor[1] - TALL;
/** a pennant on a pole: its lean over the loop, once, as whole px that never blink */
const POLE = X + (WIDE >> 1), LIFT = swayTable((t) => wind(t, X), { T, amp: px(2) });
const S_FLAG = makeStyle({ z: Z.PROP - 0.01, occ: 0 });

export default {
  /** a solid with its own normals that throws a shadow and keeps its own light: OCC_CAST @param {any} ctx */
  bake(ctx) {
    const L = ctx.layers.surface, box = shapeRect(X, Y, WIDE, TALL);
    paintSurface(L, box, formBevel(box, { width: 2 }), { ramp: STONE, body: 7, pattern: patternOf('boards', { cell: [px(40), px(6)], seed: SEED }), wear: 0.3, occ: OCC_CAST, seed: SEED }, { z: Z.PROP });
    L.brush({ z: Z.PROP, occ: 0 });
    L.rect(POLE, Y - px(26), 1, px(26), STONE[4]);
  },
  /** column by column: made fast at the pole, the far end rides highest and answers last @param {any} r @param {number} t */
  draw(r, t) {
    const len = px(16);
    r.batch.style(S_FLAG);
    for (let k = 1; k <= len; k++) {
      const u = k / len, high = Math.round(px(8) * (1 - u));
      if (high > 0) r.batch.rect(POLE + k, Y - px(25) + ((px(8) - high) >> 1) - Math.round(LIFT.at(t, 0.4 * u) * u), 1, high, STONE[10]);
    }
  },
  /** none yet: r.addLight({ kind: 'point', x, y, color, radius, intensity }) @param {any} _r @param {number} _t */
  lights(_r, _t) {},
  boxes: () => [{ name: '__NAME__', kind: 'prop', x: POLE, y: Y - px(28), w: px(18), h: px(14) }],
};
