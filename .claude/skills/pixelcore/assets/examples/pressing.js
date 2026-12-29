// @ts-check
// EXAMPLE: a steam press in a laundry: it shuts on a shirt, steam shoots out at both ends, the shirts on the rail swing, and what has cooled hangs under
// the beams. No call of the engine is named after one: it is ONE SOFT MASS five times, each told apart by how it goes and what it is made of.
//   rise      out of the press, sideways, for as long as it hisses: `level` is the same function of the second that shuts the press; `blow` pushes the room's wind,
//             and the shirts, which know nothing of steam, swing in it
//   lie       under a ceiling with beams: it fills the bays between them, as mist fills hollows
//   tongues   the fire behind the boiler's door, with the one lamp that stands for it · points   its valve, which lets go while the press is open
//   solid     a chimney far off behind the window, on a plane of its own
// Start from it: new-project.mjs <dir> --example pressing. Another subject: another function for `level`, other matter in `edge` and `inside`.
import { createApp, setFrame, setStyle, layerStack, bakeScene, buildPalette, registerPalette, hexToLinear, rampFrom, Z, shapeRect, formFlat, formBevel, formRound,
  patternOf, paintSurface, createWind, createLife } from './engine/pixelcore.js';
import { createLobes } from './engine/lobes.js'; import { rise } from './engine/lobes/rise.js'; import { lie } from './engine/lobes/lie.js';
import { veil } from './engine/lobes/veil.js'; import { tongues } from './engine/lobes/tongues.js'; import { points } from './engine/lobes/points.js';
import { createThreads } from './engine/threads.js'; import { joined } from './engine/threads/joined.js';
import { WOODSMOKE } from './rows/lobes.js';

const FRAME = { width: 640, height: 360 };                   // px:size  (new-project --size rewrites this line)
const SEED = 1;                                              // px:seed
const { width: W, height: H } = FRAME, px = setFrame(W, H, Math.min(W / 640, H / 360)).px; setStyle({ seed: SEED });          // px:landscape  drawn on 640 by 360: what a frame has beyond it is more wall
const X = (/** @type {number} */ x) => ((W - px(640)) >> 1) + px(x), Y = (/** @type {number} */ y) => H - px(360) + px(y);          // a place of the drawing in the frame
const TILE = rampFrom([0x10201f, 0x24423f, 0x4b7a70, 0x9cc0ac], 9), IRON = rampFrom([0x15131a, 0x352f3a, 0x665c62, 0xb3a69c], 8), LINEN = rampFrom([0x5a5866, 0xa09aa0, 0xe0d6c8, 0xfff8ea], 7);
const STEAM = rampFrom([0x4b6a6c, 0x86a6a2, 0xc6d8ce, 0xf4faf0], 8), FIRE = [0x9c2f1c, 0xe0662a, 0xffb450, 0xfff0b8], DAWN = rampFrom([0x7c94ac, 0xb8c4c4, 0xf0dcb8, 0xfff2d8], 7), WOOD = rampFrom([0x1e1512, 0x473226, 0x7a583c, 0xb58c5e], 7);
const BRASS = rampFrom([0x2a1a12, 0x6e4622, 0xb8823c, 0xf6d88e], 7), DYED = [rampFrom([0x2a2038, 0x54406c, 0x9478a0], 5), rampFrom([0x3c1830, 0x7c3050, 0xb86878], 5)];
registerPalette('pressing', buildPalette({ ramps: [TILE, IRON, LINEN, STEAM, FIRE, DAWN, WOOD, BRASS, ...DYED] }));
const stack = layerStack({ planes: 1, near: 0, haze: { color: 0xb8c4c4, from: 0.1, to: 0.3 } });
const FLOOR = H - px(52), BED = [X(262), Y(236), px(150), px(12)], DOOR = [X(540), Y(302)], VALVE = [X(572), Y(160)], BAY = px(128), ROUND = 6;
const beams = (/** @type {number} */ x) => px((x - X(0) + 9 * BAY) % BAY < px(18) ? 46 : 26);                                  // the ceiling's lowest px in each column
const shut = (/** @type {number} */ t) => { const u = t % ROUND, k = u < 3.4 ? (u - 1) / 0.2 : 1 - (u - 3.4) / 0.5; return Math.max(0, Math.min(1, k)); };         // 0 open … 1 on the shirt
const hiss = (/** @type {number} */ t) => { const u = (t % ROUND) - 1.15; return u < 0 || u > 1.9 ? 0 : 1.4 * Math.min(1, u / 0.4) * (1 - u / 1.9); };           // from the moment it is shut

/** @param {any} app */
const scene = (app) => {
  const life = createLife({ wind: createWind({ x: 2, gust: 2, seed: SEED }), view: [W, H], seed: SEED }), wet = { edge: 'opens', inside: 'calm', colors: STEAM.slice(4, 7).reverse() };
  let clock = 0, was = 0;
  life.add(createLobes({ moves: rise({ from: [X(118), Y(150)], len: px(70) }), row: WOODSMOKE, colors: [DAWN[4], DAWN[3], DAWN[2]], plane: stack.planes[0] }));            // far off, solid
  for (const [side, x] of [[180, BED[0]], [0, BED[0] + BED[2]]]) life.add(createLobes({ ...wet, moves: rise({ from: [x, BED[1] - px(3)], dir: side, len: px(128), w: px(16), size: px(15), speed: px(84), spread: 2.4, bend: [0, -px(58)], level: hiss }),
    look: veil({ ramp: 'STEAM', alphas: [0.35, 0.6, 0.85], blow: side ? [-px(240), 0.6] : 0 }), z: 0.3 }));
  life.add(createLobes({ moves: lie({ ground: beams, under: true, span: [0, W], depth: [px(6), px(26)], drift: px(5) }), look: veil({ ramp: 'STEAM', alphas: [0.25, 0.45, 0.6] }), colors: STEAM.slice(3, 6).reverse() }));
  life.add(createLobes({ moves: rise({ from: DOOR, w: px(44), len: px(27) }), look: tongues({ sparks: 3, light: { radius: px(120), intensity: 0.5, color: [1, 0.6, 0.3], breath: 0.04 } }), colors: FIRE, z: Z.SURFACE - 0.02 }));
  life.add(createLobes({ moves: rise({ from: VALVE, dir: -78, len: px(52), size: [px(2), px(5)], level: (t) => (shut(t) < 0.5 ? 0.9 : 0) }), look: points({ ramp: 'STEAM' }), colors: STEAM.slice(4, 7).reverse() }));
  for (let i = 0; i < 4; i++) life.add(createThreads({ held: joined({ box: [X(56 + i * 42), Y(92), px(30), px(46 + (i % 2) * 6)], pins: 'top', fill: true }), wind: 4, colors: i === 2 ? LINEN.slice(1, 5) : DYED[i & 1], z: Z.PROP, seed: i }));
  return {
    camera: { x: 0, y: 0 },
    enter() {
      const slab = (/** @type {any} */ L, /** @type {number[]} */ [x, y, w, h], /** @type {number[]} */ ramp, /** @type {number} */ body, z = Z.SURFACE, kind = 'streaks', width = 3) => { const s = shapeRect(x, y, w, h); paintSurface(L, s, width ? formBevel(s, { width: px(width) }) : formFlat({ origin: [0, 0] }), { ramp, body, pattern: patternOf(kind, { cell: kind === 'tiles' ? [px(16), px(10)] : px(8), seed: x }), wear: kind === 'tiles' ? 0 : 0.12, seed: x + y }, { z }); };
      const box = (/** @type {any} */ L, /** @type {number[]} */ [x, y, w, h], /** @type {number[]} */ ramp, /** @type {number} */ body, z = Z.SURFACE, kind = 'streaks', width = 3) => slab(L, [X(x), Y(y), px(w), px(h)], ramp, body, z, kind, width);
      const baked = bakeScene({ seed: SEED, view: [W, H], size: [W, H], layers: stack.layers, stages: [{ name: 'all', paint(/** @type {any} */ { layers: L }) {
        const far = L.bg1; for (let y = 0; y < far.h; y++) far.rect(0, y, far.w, 1, DAWN[Math.min(6, 2 + Math.floor((y / far.h) * 7))]);                          // the sky before the sun is over the roofs
        for (const [x, y, w] of [[20, 168, 60], [70, 150, 14], [96, 176, 90], [112, 150, 11], [190, 160, 70]]) far.rect(X(x), Y(y), px(w), far.h, DAWN[1]);
        const S = L.surface; for (const part of [[0, 0, W, Y(62)], [0, Y(62), X(48), px(132)], [X(224), Y(62), W - X(224), px(132)], [0, Y(194), W, H - Y(194)]]) slab(S, part, TILE, 3, Z.WALL, 'tiles', 0);
        for (const k of [0, 1, 2, 3]) box(S, [44 + k * 59, 58, 6, 140], WOOD, 3, Z.WALL - 0.01); for (const y of [56, 122, 192]) box(S, [42, y, 188, 6], WOOD, 4, Z.WALL - 0.01);
        slab(S, [0, FLOOR, W, H - FLOOR], TILE, 2, Z.SURFACE, 'boards', 2); slab(S, [0, 0, W, px(26)], WOOD, 2, Z.SURFACE); for (let x = X(0) % BAY - BAY; x < W; x += BAY) if (x + px(18) > 0) slab(S, [x, 0, px(18), px(46)], WOOD, 3, Z.SURFACE - 0.004);
        box(S, [40, 88, 190, 4], IRON, 5, Z.PROP + 0.01); box(S, [288, 246, 96, 14], IRON, 3); box(S, [316, 260, 40, 48], IRON, 2); box(S, [398, 140, 16, 168], IRON, 3, Z.SURFACE - 0.002); box(S, [410, 152, 156, 8], IRON, 5, Z.WALL - 0.02);
        const drum = shapeRect(X(468), Y(172), px(146), px(86)); paintSurface(S, drum, formRound({ of: 'cylinderX', box: [drum.x, drum.y, drum.w, drum.h] }), { ramp: BRASS, body: 3, pattern: patternOf('panels', { cell: [px(49), px(29)] }), seed: 4 }, { z: Z.SURFACE });
        box(S, [478, 254, 126, 56], WOOD, 2, Z.SURFACE - 0.002, 'courses'); S.brush({ z: Z.SURFACE - 0.012, occ: 0 }).rect(DOOR[0] - px(26), DOOR[1] - px(34), px(52), px(36), IRON[0]); box(S, [565, 154, 14, 20], WOOD, 5); box(S, [262, 236, 150, 12], LINEN, 3, Z.SURFACE - 0.006);
      } }] });
      app.renderer.registerRamps({ STEAM });
      app.renderer.setEnvironment(stack.apply({ palette: 'pressing', ambient: { near: [0.3, 0.36, 0.4], far: [0.8, 0.82, 0.84] }, sun: { dir: [0.75, 0.62], color: hexToLinear(0xffe6c0), intensity: 0.9 } }));
      app.renderer.preloadPalette('pressing'); app.setLayers(baked.layers); life.update(0, this.camera);          // (0 s: the fire burns in the first frame)
    },
    update(/** @type {number} */ dt) {
      clock += dt; const now = shut(clock); life.update(dt, this.camera);
      if (now === 1 && was < 1) { app.audio?.play('land', { pitch: 0.6 }); app.audio?.play('splash', { gain: 0.25, pitch: 0.7 }); } was = now;
    },
    render(/** @type {any} */ r) {
      const b = r.batch, y = BED[1] - px(44) + Math.round(px(34) * shut(clock));                                               // the head comes down on the bed
      life.draw(b, 0, r.camera); b.style({ z: Z.PROP, occ: 200 });
      b.rect(BED[0] + px(4), y, BED[2] - px(8), px(10), IRON[4]).rect(BED[0] + px(4), y, BED[2] - px(8), px(2), IRON[6]).rect(BED[0] + px(10), y + px(10), BED[2] - px(20), px(2), IRON[1]);
      b.line(X(406), Y(150), BED[0] + BED[2] / 2, y, px(6), IRON[3]); b.line(X(406), Y(149), BED[0] + BED[2] / 2, y - px(2), px(1), IRON[6]); b.circle(X(406) + 0.5, Y(150) + 0.5, px(7), WOOD[5]);
      life.draw(b, 1); life.drawFx(r.fx); life.lights(r);
    },
  };
};
const app = await createApp({ canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('view')), ...FRAME, seed: SEED, rendererOptions: { depth: stack.depth }, scenes: { main: scene }, initial: 'main', audio: { manifest: {} } });
app.start();
