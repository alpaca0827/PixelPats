// @ts-check
// scene/__NAME__: what lives on the play plane. Owner: __NAME__. The contract is in main.js.
// A neutral placeholder: REPLACE ME (people, animals: characters.md; grass, lamps, birds, weather as kits: life.md).
import { makeStyle, wave, Z } from '../../engine/pixelcore.js';
import { createThreads } from '../../engine/threads.js';
import { standing } from '../../engine/threads/standing.js';
import { swung } from '../../engine/threads/swung.js';
import { LANTERN } from '../../rows/threads.js';
import { T, SEED, px, R, RAMP, LAMP } from '../shared.js';

const { STONE, WARM } = RAMP;
const S_BODY = makeStyle({ z: Z.ACTOR, occ: 0 });
const STRIDE = px(6);
/** the mark a foot stands on under a body at x: it stays put until the body has passed it, then steps two strides on. A
 *  PLANTED foot does not slide, and none of its px shows for one frame only @param {number} x */
const mark = (x) => (Math.floor(x / (2 * STRIDE)) + 1) * 2 * STRIDE + 1;
/** the walker at loop time t: to and fro once a loop, bobbing 1 px with each step. One reused object */
const WALKER = { x: 0, y: 0, w: px(16), h: px(14), step: 0, face: 1 };
function walker(/** @type {number} */ t) {
  const [x, y, w, h] = R.walk;
  WALKER.x = Math.round(x + (w - WALKER.w) * (0.5 - 0.5 * wave(t, T, 1, 0.25)));
  WALKER.step = Math.floor(WALKER.x / STRIDE) & 1;
  WALKER.face = wave(t, T, 1) >= 0 ? 1 : -1;
  WALKER.y = y + h - WALKER.h;
  return WALKER;
}

export default {
  /** the hook the lantern hangs from @param {any} ctx */
  bake(ctx) {
    const L = ctx.layers.surface;
    L.brush({ z: Z.PROP, occ: 0 });
    L.rect(R.hook[0], R.hook[1], R.hook[2], R.hook[3], STONE[4]);
  },
  /** kits take the wind, the loop and the camera from the one manager; a kit's lamp stays on under ?solo @param {any} life */
  kits(life) {
    life.add(createThreads({ held: standing({ edge: [R.wall[0] + px(4), R.floor[1], px(64)] }), row: { held: { high: 7, vary: 0.35, gap: 3, stiff: 65 } }, colors: STONE.slice(6, 11), seed: SEED }));
    life.add(createThreads({ held: swung({ from: [R.hook[0] + R.hook[2] - 2, R.hook[1] + R.hook[3]], len: px(12) }), row: LANTERN, colors: [STONE[2], STONE[4], STONE[6], WARM[2]],
      loads: { light: { color: LAMP.color, radius: px(60), model: 'flame' } } }));
  },
  /** @param {any} r @param {number} t */
  draw(r, t) {
    const { x, y, w, h, step, face } = walker(t), b = r.batch, leg = px(3), top = y + step, body = h - leg - 1;
    b.style(S_BODY);
    b.rect(mark(x), y + h - leg - 1, px(2), leg + 1, STONE[1]);
    b.rect(mark(x + STRIDE) - STRIDE, y + h - leg - 1, px(2), leg + 1, STONE[1]);
    b.rect(x + 2, top, w - 4, body, STONE[3]);                  // a body in three rects: its corners are cut, its back is lighter
    b.rect(x, top + 2, w, body - 3, STONE[3]);
    b.rect(x + 2, top, w - 4, px(2), STONE[6]);
    b.rect(face > 0 ? x + w - px(4) : x + px(2), top + px(4), px(2), px(2), WARM[4]);
  },
  /** none by hand: the lantern's lamp is its kit's */
  lights() {},
  boxes(/** @type {number} */ t) { const a = walker(t); return [{ name: 'walker', kind: 'prop', x: a.x, y: a.y, w: a.w, h: a.h }]; },
};
