// @ts-check
// EXAMPLE: a bamboo tube in a winter garden: a spout fills it, it tips over, pours out and knocks on a stone. No call of the engine is named after
// one: it is ONE SURFACE seen three ways, and what each hands to the next.
//   fall      the water from the spout and the water out of the tube: the first lands on a row that moves, the tube's mouth, or the pond beside it
//   cut       the pond: it rings where either of them comes down
//   lie       snow on whatever is painted, column by column: the knock shakes it off, the sky fills it again
//   the tube  a weight that swings: filled by what lands in it, it goes over; empty, its tail drops. Three lines a tick
//   between   `touches`: what came down in this tick is a ripple in the next kit; the knock is a touch on the snow, a note, birds that fly up
// Start from it: new-project.mjs <dir> --example tipping. Another subject: other colours, another body between two falls.
import { createApp, setFrame, setStyle, layerStack, bakeScene, buildPalette, registerPalette, hexToLinear, rampFrom, hash2, Z, shapeRect, shapePoly, formBevel,
  formRelief, patternOf, paintSurface, createWind, createLife } from './engine/pixelcore.js';
import { createMarks } from './engine/marks.js'; import { falling } from './engine/marks/falling.js'; import { createMembers } from './engine/members.js'; import { homing } from './engine/members/homing.js';
import { createMedium } from './engine/medium.js';
import { cut } from './engine/medium/cut.js';
import { fall } from './engine/medium/fall.js';
import { lie } from './engine/medium/lie.js';

const FRAME = { width: 640, height: 360 };                   // px:size  (new-project --size rewrites this line)
const SEED = 1;                                              // px:seed
const { width: W, height: H } = FRAME, px = setFrame(W, H, Math.min(W / 640, H / 360)).px; setStyle({ seed: SEED });          // px:landscape  drawn on 640 by 360: what a frame has beyond it is more sky, or more fence
const Y = (/** @type {number} */ y) => H - px(360) + px(y);                                                                    // a row of the drawing in the frame
const SNOW = rampFrom([0x5c7090, 0x9cb4cc, 0xdce4ec, 0xfffcf4], 6), CANE = rampFrom([0x1c2418, 0x4c5c2c, 0x94944c, 0xdccc84], 8), STONE = rampFrom([0x14161e, 0x30323c, 0x5c5c60, 0x98948c], 8);
const WATER = rampFrom([0x0c2030, 0x1c4454, 0x44808c, 0xa4d4d0, 0xf4fcf4], 9), WOOD = rampFrom([0x20161a, 0x4c342c, 0x845c44, 0xb88c64], 7), FAR = rampFrom([0x4c5c74, 0x8090a4, 0xb8c0cc], 6), FIRE = [0x8c3c30, 0xd07048, 0xf8c080, 0xfff0c8];
registerPalette('tipping', buildPalette({ ramps: [SNOW, CANE, STONE, WATER, WOOD, FAR, FIRE, rampFrom([0x7484a0, 0xa8b0c0, 0xe0d4d0, 0xf8e4d0], 10)] }));
const stack = layerStack({ planes: 2, near: 0, haze: { color: 0xc4c4cc, from: 0.15, to: 0.4, daylight: false } });      // (snow in the air: the far planes may lift)
const LINE = Y(276), PIN = [px(324), Y(184)], SPOUT = [px(259), Y(96)], MOUTH = px(72), TAIL = px(66), REST = 0.42, OVER = -0.62, STOP = [px(384), Y(212)], RAIL = Y(150), LAMP = [px(556), Y(196)], GLOW = { x: LAMP[0], y: LAMP[1] + px(6), color: hexToLinear(0xffb060), intensity: 1.1, radius: px(110), kind: 'point' };

/** @param {any} app */
const scene = (app) => {
  const wind = createWind({ x: 8, gust: 6, seed: SEED }), life = createLife({ wind, view: [W, H], seed: SEED });
  const pond = life.add(createMedium({ way: cut({ edge: [0, LINE, W], depth: H - LINE, swell: { high: 0.7 }, clear: { tint: 'WATER' }, net: { alpha: 0.2 }, mirror: { alpha: 0.4, depth: px(40) } }), colors: WATER }));
  let lean = REST, speed = 0, full = 0.4, over = false, knock = 0, /** @type {any} */ snow = null;
  const end = (/** @type {number} */ r) => [PIN[0] - Math.cos(lean) * r, PIN[1] - Math.sin(lean) * r];                  // px along the tube from its pin
  const mouth = (/** @type {number} */ x) => { const [mx, my] = end(MOUTH); return x > mx - px(4) && x < mx + px(20) ? my : LINE; };
  const spout = life.add(createMedium({ way: fall({ from: [...SPOUT, px(3)], onto: mouth, rate: 6 }), colors: WATER.slice(5), splash: 'ring' }));
  const poured = life.add(createMedium({ way: fall({ from: [PIN[0] - Math.cos(OVER) * MOUTH, PIN[1] - Math.sin(OVER) * MOUTH, px(9)], sheet: { loose: 0.3 }, onto: pond, flow: 0, rate: 20 }), colors: WATER.slice(4), splash: { mark: 'froth' } }));
  life.add(createMarks({ go: falling({ count: 77, sway: 6, rate: 1.1 }), colors: [SNOW[5], SNOW[4]], air: 'snow' }));
  const birds = life.add(createMembers({ go: homing({ spots: [[px(478), RAIL - px(3)], [px(497), RAIL - px(3)]] }), colors: [FIRE[0], WOOD[1], FIRE[2]], row: {go: {speed: 54, kick: -62, lift: -40, away: 150, gone: true, from: [130, -90]}, look: {beat: 3.5, poses: {rest: [1, -6, 2, 0, 1, -5, 2, 0, 3, -5, 1, 2, 0, -4, 3, 0, -1, -3, 4, 0, -1, -3, 2, 1, -2, -2, 3, 0, 0, -1, 1, 1], alt: [-1, -4, 3, 0, -2, -3, 5, 0, -1, -2, 2, 0, 2, -2, 1, 0, 3, -1, 1, 2, 0, -1, 1, 1], fly: [[-2, -1, 4, 0, -2, 0, 4, 0, 2, -1, 1, 0, 3, -1, 1, 2, -3, 0, 1, 0, -1, -3, 2, 1, -1, -2, 2, 1], [-2, -1, 4, 0, -2, 0, 4, 0, 2, -1, 1, 0, 3, -1, 1, 2, -3, 0, 1, 0, -3, -1, 5, 1], [-2, -1, 4, 0, -2, 0, 4, 0, 2, -1, 1, 0, 3, -1, 1, 2, -3, 0, 1, 0, -1, 1, 2, 1, -1, 2, 2, 1]]}}} }));
  return {
    camera: { x: 0, y: 0 },
    enter() {
      const put = (/** @type {any} */ L, /** @type {any} */ s, /** @type {any} */ form, /** @type {number[]} */ ramp, /** @type {number} */ body, /** @type {string} */ kind, z = Z.SURFACE) => paintSurface(L, s, form, { ramp, body, pattern: patternOf(kind, { cell: px(7), seed: s.x }), wear: 0.2, seed: s.x }, { z });
      const pole = (/** @type {any} */ L, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, /** @type {number[]} */ ramp, /** @type {number} */ body, z = Z.SURFACE) => { const s = shapeRect(x, y, w, h); put(L, s, formBevel(s, { width: 3 }), ramp, body, 'streaks', z); };
      const rock = (/** @type {any} */ L, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ body) => { const j = (/** @type {number} */ i) => px(12 * hash2(i, x, 7)), s = shapePoly([[px(x), H], [px(x) + j(1), Y(y + 30)], [px(x + w * 0.16), Y(y) + j(2)], [px(x + w * 0.4), Y(y)], [px(x + w * 0.72), Y(y + 1)], [px(x + w) - j(3), Y(y + 16)], [px(x + w), H]]); put(L, s, formRelief({ shape: s, round: 6, bumps: [[0.12, 24]], seed: x }), STONE, body, 'grain'); };
      const baked = bakeScene({ seed: SEED, view: [W, H], size: [W, H], layers: stack.layers, stages: [{ name: 'all', paint(/** @type {any} */ { layers: L }) {
        for (const [layer, at, c, wide] of /** @type {[any, number, number, number][]} */ ([[L.bg2, 0.32, FAR[4], 30], [L.bg1, 0.46, FAR[2], 23]])) for (let x = 0; x < layer.w; x++) { const k = Math.floor(x / px(wide)), top = Math.round(H * (at + 0.16 * hash2(k, 1, at * 9)) + Math.abs(x - (k + 0.5) * px(wide)) * 2.4); layer.rect(x, Math.min(top, Math.round(H * (at + 0.24))), 1, layer.h, c); layer.rect(x, top, 1, px(3), FAR[5]); }
        L.surface.brush({ z: Z.WALL, occ: 0 }).rect(0, LINE + px(1), W, H, WATER[2]);
        for (let i = 0, x; (x = px(440 + i * 24)) < W; i++) pole(L.surface, x, RAIL + px(4 + 5 * (i % 3)), px(9), H, CANE, 2 + (i % 3)); pole(L.surface, px(434), RAIL, W, px(7), WOOD, 3);
        for (const [x, y, w, b] of [[-30, 150, 120, 2], [44, 214, 88, 3], [100, 300, 90, 2], [180, 312, 80, 3], [262, 304, 70, 2], [430, 232, 92, 2], [496, 212, 170, 3], [360, 212, 64, 4]]) rock(L.surface, x, y, w, b);
        pole(L.surface, 0, SPOUT[1] - px(6), SPOUT[0], px(12), CANE, 5); L.surface.brush({ z: Z.SURFACE - 0.002 }); for (const x of [96, 176, 236]) L.surface.rect(px(x), SPOUT[1] - px(6), px(2), px(12), CANE[2]);
        for (const d of [-9, 5]) pole(L.surface, px(324 + d), PIN[1] - px(12), px(5), H, WOOD, 3); pole(L.surface, px(540), LAMP[1] - px(12), px(34), px(8), STONE, 6); pole(L.surface, px(545), LAMP[1] - px(4), px(24), px(22), STONE, 4);
        L.surface.brush({ z: Z.SURFACE - 0.002, emis: 120 }).rect(LAMP[0] - px(6), LAMP[1], px(13), px(12), FIRE[2]).rect(LAMP[0] - px(3), LAMP[1] + px(2), px(7), px(8), FIRE[3]);
      } }] });
      const S = baked.buffers.surface, top = Array.from({ length: W }, (_, x) => { let y = 0; while (y < LINE && !S.has(x, y)) y++; return y < LINE ? y : Infinity; });      // the first px painted in each column
      snow = life.add(createMedium({ way: lie({ on: (/** @type {number} */ x) => top[x] ?? Infinity, depth: px(6), fill: 14 }), colors: SNOW, ramp: 'SNOW' }));
      app.renderer.registerRamps({ SNOW, WATER });
      app.renderer.setEnvironment(stack.apply({ palette: 'tipping', sky: { top: hexToLinear(0x7c8ca8), bottom: hexToLinear(0xf4dcd0) }, ambient: { near: [0.42, 0.46, 0.56], far: [0.62, 0.64, 0.72] }, sun: { dir: [0.6, 0.7], color: hexToLinear(0xffe4c4), intensity: 0.8 } }));
      app.renderer.preloadPalette('tipping'); app.setLayers(baked.layers);
    },
    update(/** @type {number} */ dt) {
      let into = 0; for (let i = 0; i < spout.touched * 4; i += 4) if (spout.touches[i + 1] < LINE) into = 0.05; else pond.touch(spout.touches[i], LINE, 60, px(3));        // from the spout: into the tube, or into the pond
      if (!over) full += into; if (full >= 1) over = true; else if (full <= 0) over = false;
      speed += (over ? -7 : 9) * dt; lean += speed * dt; if (over && lean <= OVER) { lean = OVER; speed = 0; full -= dt / 1.3; }
      if (lean > REST) { lean = REST; if (speed > 2) { knock = 1; snow.touch(STOP[0], STOP[1], 200, px(30)); birds.scatter(STOP[0], STOP[1], px(260)); app.audio?.play('land', { pitch: 1.8 }); app.audio?.note('pluck', 50, { len: 0.12, gain: 0.7 }); } speed = speed > 2 ? speed * -0.25 : 0; }
      poured.flow(over && lean <= OVER ? Math.min(1, full * 3) : 0); knock *= 0.9;
      if (poured.touched) app.audio?.play('splash', { gain: 0.2, pitch: 1.3 });
      life.update(dt, this.camera);
    },
    render(/** @type {any} */ r) {
      life.draw(r.batch, 0, r.camera); const b = r.batch, shake = Math.round(knock * 1.4), [mx, my] = end(MOUTH), [tx, ty] = end(-TAIL), nx = Math.sin(lean), ny = -Math.cos(lean);
      const stroke = (/** @type {number} */ d, /** @type {number} */ w, /** @type {number} */ c) => b.line(mx + nx * px(d), my + ny * px(d) + shake, tx + nx * px(d), ty + ny * px(d) + shake, px(w), CANE[c]);
      b.style({ z: Z.PROP, occ: 200 }); stroke(0, 15, 3); stroke(5, 4, 5); stroke(-5, 4, 1); stroke(6, 1, 7);
      for (const u of [-0.5, 0.12, 0.66]) { const [x, y] = end(u < 0 ? u * TAIL : u * MOUTH); b.line(x + nx * px(7), y + ny * px(7) + shake, x - nx * px(7), y - ny * px(7) + shake, px(2), CANE[2]); }
      b.ellipse(mx, my + shake, px(3), px(7), lean, CANE[0]); b.circle(PIN[0] + 0.5, PIN[1] + 0.5, px(3), WOOD[5]);
      life.draw(b, 1); life.drawFx(r.fx); r.addLight(GLOW);
    },
  };
};
const app = await createApp({ canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('view')), ...FRAME, seed: SEED, rendererOptions: { depth: stack.depth }, scenes: { main: scene }, initial: 'main', audio: { manifest: {} } });
app.start();
