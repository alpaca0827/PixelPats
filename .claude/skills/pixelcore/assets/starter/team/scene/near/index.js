// @ts-check
// scene/__NAME__: how the picture ends at its edges, on the layer 'fore' in front of everything. Owner: __NAME__. The contract is in
// main.js. Open edges are the rule; what closes the picture stands on ONE side, in the scene's own middle tones: closeShape has six
// ways (ref.mjs scenes 8.10). A neutral placeholder: REPLACE ME, or leave the layer empty.
import { closeShape, formRelief, paintSurface, makeStyle, swayTable } from '../../engine/pixelcore.js';
import { T, SEED, W, H, px, RAMP, wind } from '../shared.js';

const { STONE } = RAMP;
/** strands that hang from it, on the same side: x and length as shares of the frame, px their end hangs off the plumb line */
const STRANDS = [[0.03, 0.34, 6], [0.05, 0.25, -4], [0.12, 0.3, 5], [0.19, 0.2, -3]];
/** each tip's lean over the loop, once: whole px that never blink */
const LEAN = STRANDS.map((s) => swayTable((t) => wind(t, s[0] * W), { T, amp: px(3) }));
const POINTS = 8, XS = new Float32Array(POINTS), YS = new Float32Array(POINTS);
const S_STRAND = makeStyle({ z: 0.2, occ: 0, mat: { unlit: true } });

export default {
  /** a mass that comes in from above on the left, deepest off the middle; the right and the foot stay open @param {any} ctx */
  bake(ctx) {
    const L = ctx.layers.fore, s = closeShape('over', { w: W, h: H, on: 'left', size: 0.6, seed: SEED });
    paintSurface(L, s, formRelief({ shape: s, round: px(10), seed: SEED }), { ramp: STONE, body: 3, wear: 0.3, seed: SEED });
  },
  /** pinned at the top; the tip leans most and answers last @param {any} r @param {number} t */
  draw(r, t) {
    r.batch.style(S_STRAND);
    for (let i = 0; i < STRANDS.length; i++) {
      const [x, len, bend] = STRANDS[i];
      for (let j = 0; j < POINTS; j++) {
        const u = j / (POINTS - 1);
        // rest and lean in ONE rounding: rounded apart they step at different points and the strand zigzags.
        // (2 px wide: centred on a px corner; 1 or 3 px wide: + 0.5)
        XS[j] = Math.round(x * W + (px(bend) + LEAN[i].at(t, 0.4 * u)) * u * u);
        YS[j] = Math.round(len * H * u);
      }
      r.batch.polyline(XS, YS, POINTS, 2, STONE[2]);
    }
  },
  /** none */
  lights() {},
  boxes: () => STRANDS.map(([x, len], i) => ({ name: `strand${i + 1}`, kind: 'prop', x: Math.round(x * W) - px(8), y: 0, w: px(16), h: Math.round(len * H) })),
};
