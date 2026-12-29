// @ts-check
// scene/__NAME__: the masses between the far plane and the play plane, on the layer 'mid'. Owner: __NAME__. The contract is in main.js.
// A neutral placeholder: REPLACE ME.
import { paintSurface, shapeRect, formRound, patternOf, hash1, makeStyle, swayTable } from '../../engine/pixelcore.js';
import { T, SEED, W, H, px, P, RAMP, wind } from '../shared.js';

const { STONE } = RAMP;
/** a cloth that hangs in front of the columns: x, y, w, h */
const CLOTH = [Math.round(W * 0.17), Math.round(H * 0.44), px(30), px(58)];
/** its lean, once for the whole loop: whole px that never blink */
const LEAN = swayTable((t) => wind(t, CLOTH[0]), { T, amp: px(4) });
const Z_CLOTH = P.mid.z - 0.03;   // (a round form stands a few depth steps in front of its plane: clear of the columns)
const S_CLOTH = makeStyle({ z: Z_CLOTH, occ: 0 });

export default {
  /** @param {any} ctx */
  bake(ctx) {
    const L = ctx.layers.mid;
    for (let i = 0, x = px(12); x < L.w; i++) {
      const w = Math.round(L.w * (0.022 + 0.016 * hash1(i, SEED))), h = Math.round(L.h * (0.4 + 0.26 * hash1(i + 50, SEED))), box = [x, L.h - h, w, h];
      paintSurface(L, shapeRect(x, L.h - h, w, h), formRound({ of: 'cylinder', box, tilt: [0.9, -0.8] }),
        { ramp: STONE, body: 5, pattern: patternOf('courses', { cell: [px(12), px(6)], seed: SEED + i }), wear: 0.3, detail: P.mid.detail, seed: SEED + i });
      x += w + Math.round(L.w * (0.03 + 0.03 * hash1(i + 7, SEED)));
    }
    L.brush({ z: Z_CLOTH });
    L.rect(CLOTH[0] - px(6), CLOTH[1] - 2, CLOTH[2] + px(12), 2, STONE[2]);
  },
  /** the cloth, row by row: pinned at the top, the hem leans most and answers last @param {any} r @param {number} t */
  draw(r, t) {
    const [x, y, w, h] = CLOTH, b = r.batch;
    b.style(S_CLOTH);
    for (let k = 0; k < h; k += 2) {
      const u = k / h, dx = Math.round(LEAN.at(t, 0.5 * u) * u);
      b.rect(x + dx, y + k, w, 2, STONE[15]);
      b.rect(x + dx + w - px(8), y + k, px(8), 2, STONE[11]);
    }
  },
  /** none per frame: r.addLight reaches the play plane and what is in front of it. A lamp that stands on this layer is an entry of env.lamps */
  lights() {},
  boxes: () => [{ name: 'cloth', kind: 'prop', x: CLOTH[0] - px(4), y: CLOTH[1], w: CLOTH[2] + px(8), h: CLOTH[3] }],
};
