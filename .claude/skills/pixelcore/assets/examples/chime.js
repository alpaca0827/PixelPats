// @ts-check
// EXAMPLE: a wind chime under an eave. No call of the engine is named after one: it is THREADS held three ways, a GUST they all feel, a NOTE.
//   strung    the three cords of the ring
//   swung     six tubes, the clapper and the sail under it: a weight is rows of boxes, and in short pieces it leans in steps
//   standing  the plumes before the porch
//   gust      one createField('front') in the wind: plumes, sail, clapper and tubes answer as it reaches them
//   between   what a kit hands out goes into the next: the sail hangs at the clapper's tip and pulls it; a clapper that is far enough out pushes
//             a tube, is pushed back, and sounds that tube's note
// Start from it: new-project.mjs <dir> --example chime. Another subject: other WEIGHTS, held elsewhere.
import { createApp, setFrame, setStyle, layerStack, bakeScene, buildPalette, registerPalette, hexToLinear, rampFrom, valueNoise, Z,
  shapeRect, formBevel, patternOf, paintSurface, createWind, createField, createLife } from './engine/pixelcore.js';
import { createThreads } from './engine/threads.js';
import { standing } from './engine/threads/standing.js';
import { strung } from './engine/threads/strung.js';
import { swung } from './engine/threads/swung.js';

const FRAME = { width: 640, height: 360 };                   // px:size  (new-project --size rewrites this line)
const SEED = 1;                                              // px:seed
const { width: W, height: H } = FRAME, px = setFrame(W, H).px; setStyle({ seed: SEED });
const WOOD = rampFrom([0x140d18, 0x3a2230, 0x7c4838, 0xd89058], 9), REED = rampFrom([0x101a28, 0x24443c, 0x7c8440, 0xe8c878], 8), HILL = rampFrom([0x2c3050, 0x6c5c80, 0xb08894], 5);
const METAL = rampFrom([0x202440, 0x4c5c84, 0xa8b4c0, 0xfff4d8], 7), PAPER = rampFrom([0x6c2c3c, 0xc85c4c, 0xffc890], 5);
registerPalette('chime', buildPalette({ ramps: [WOOD, REED, HILL, METAL, PAPER, rampFrom([0x4c4c80, 0xb87890, 0xf8b888, 0xffe8b8], 14)] }));
const stack = layerStack({ planes: 2, near: 0, haze: { color: 0xe0a090, from: 0.1, to: 0.25, daylight: false } });      // (dusk: the far planes may lift)
const EAVE = px(34), FLOOR = H - px(30), X = Math.round(W * 0.56), RING = px(84), HELD = RING + px(5);

// ---- the weights: rows of [x, y, w, h (shares of the box), tone 0..1]
const pieces = (/** @type {number} */ n, /** @type {number[][]} */ rows) => Array.from({ length: n }, (_, k) => rows.map(([x, w, tone]) => [x, k / n, w, 1.2 / n, tone])).flat();
const TUBE = [...pieces(16, [[0, 1, 0.5], [0, 0.2, 0.15], [0.6, 0.2, 1]]), [0, 0, 1, 0.02, 0.1]], SAIL = [...pieces(6, [[0, 1, 0.8], [0, 0.1, 0.4]]), [0.3, 0.34, 0.4, 0.3, 0.1]];
const TUBES = [122, 104, 86, 95, 113, 132].map((h, i) => ({ x: X + px((i - 2.5) * 11), h: px(h), note: [62, 67, 74, 71, 64, 57][i] })), GLINT = hexToLinear(0xffe0b0);

/** @param {any} app */
const scene = (app) => {
  const wind = createWind({ x: -6, gust: 6, seed: SEED, fields: [createField('front', { every: 5, t0: 0.6, gust: 70, speed: 260 })] }), life = createLife({ wind, view: [W, H], seed: SEED });
  const hang = (/** @type {number} */ x, /** @type {number} */ y, /** @type {any} */ held, /** @type {any} */ o) => life.add(createThreads({ held: swung({ from: [x, y], ...held }), ...o }));
  for (const dx of [-24, 0, 24]) life.add(createThreads({ held: strung({ from: [X, EAVE], to: [X + px(dx), RING], sag: 1 }), colors: WOOD, gain: 0.2 }));
  const tubes = TUBES.map((t, i) => hang(t.x, HELD, { len: px(12), decay: 0.7 }, { colors: i % 2 ? METAL.slice(1) : METAL.slice(0, 5), loads: { w: px(5), h: t.h, shape: TUBE }, wind: 0.3, seed: i, front: i % 2 }));
  const clap = hang(X, HELD, { len: px(66), decay: 0.5 }, { colors: WOOD.slice(3), loads: { w: px(24), h: px(6) }, seed: 7 });
  const sail = hang(X, HELD + px(72), { len: px(84) }, { colors: PAPER, loads: { w: px(18), h: px(30), shape: SAIL }, wind: 2.5, seed: 9 });
  life.add(createThreads({ held: standing({ edge: [W * 0.66, H + px(4), W * 0.36], high: px(96), gap: px(5), headW: [1, 2, 2, 3, 3, 3, 2, 2, 1] }), colors: REED, wind: 0.8, front: 1 }));
  const lit = TUBES.map(() => ({ x: 0, y: 0, color: GLINT, intensity: 0, radius: px(46), kind: 'point' }));               // the light of a tube that was struck: it fades
  let side = 0, hits = 0;
  return {
    camera: { x: 0, y: 0 },
    enter() {
      const ridge = (/** @type {any} */ L, /** @type {number} */ at, /** @type {number} */ rough, /** @type {number} */ c) => { for (let x = 0; x < L.w; x++) { const y = Math.round(H * (at + 0.13 * valueNoise(x / px(120), at * 9, SEED)) - px(rough) * valueNoise(x / px(5), 3, SEED)); L.rect(x, y, 1, L.h - y, c); } };
      const wood = (/** @type {any} */ L, /** @type {number[]} */ [x, y, w, h], /** @type {number} */ body, z = Z.SURFACE) => { const s = shapeRect(x, y, w, h); paintSurface(L, s, formBevel(s, { width: 2 }), { ramp: WOOD, body, pattern: patternOf('streaks', { seed: x }), wear: 0.2, seed: SEED }, { z }); };
      const baked = bakeScene({ seed: SEED, view: [W, H], size: [W, H], layers: stack.layers, stages: [{ name: 'all', paint(/** @type {any} */ { layers: L }) {
        ridge(L.bg2, 0.52, 2, HILL[2]); ridge(L.bg1, 0.66, 12, HILL[0]);
        wood(L.surface, [px(118), EAVE, px(16), FLOOR - EAVE], 3); wood(L.surface, [0, FLOOR, W, H - FLOOR], 3);
        for (let x = px(-10); x < W; x += px(74)) wood(L.surface, [x, px(20), px(14), px(20)], 2);
        wood(L.surface, [0, px(-4), W, px(28)], 2, Z.SURFACE - 0.01);
      } }] });
      app.renderer.setEnvironment(stack.apply({ palette: 'chime', sky: { top: hexToLinear(0x585888), bottom: hexToLinear(0xf89c80), glow: { x: 0.84, y: 0.6, radius: 0.5, color: [0.5, 0.3, 0.12] } },
        ambient: { near: [0.2, 0.18, 0.3], far: [0.4, 0.36, 0.44] }, sun: { dir: [-0.8, 0.6], color: hexToLinear(0xffc890), intensity: 1.2 }, rim: { plane: true, gain: 1.2 } }));
      app.renderer.preloadPalette('chime'); app.setLayers(baked.layers);
    },
    update(/** @type {number} */ dt) {
      sail.moveTo(clap.tip[0], clap.tip[1] + px(6)); clap.push((sail.tip[0] - clap.tip[0]) * 6 * dt);
      life.update(dt, this.camera);
      const out = clap.tip[0] - X, now = Math.abs(out) > px(9) ? Math.sign(out) : 0;
      if (now && now !== side) {                             // it reaches the tubes of that side: one of three rings
        const i = now > 0 ? 3 + (hits++ % 3) : 2 - (hits++ % 3);
        tubes[i].push(now * px(26)); clap.push(-now * px(44)); lit[i].intensity = 0.8; app.audio?.note('bell', TUBES[i].note, { gain: 0.5 });
      }
      side = now; for (const l of lit) l.intensity *= 0.93;
    },
    render(/** @type {any} */ r) {
      life.draw(r.batch, 0, r.camera); r.batch.style({ z: Z.PROP - 0.03, occ: 0 }).rect(X - px(32), RING, px(64), px(3), WOOD[7]).rect(X - px(32), RING + px(3), px(64), px(2), WOOD[2]);
      for (let i = 0; i < lit.length; i++) if (lit[i].intensity > 0.08) { lit[i].x = tubes[i].glow[0]; lit[i].y = tubes[i].glow[1]; r.addLight(lit[i]); }
      life.draw(r.batch, 1);
    },
  };
};
const app = await createApp({ canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('view')), ...FRAME, seed: SEED, rendererOptions: { depth: stack.depth }, scenes: { main: scene }, initial: 'main', audio: { manifest: {} } });
app.start();
