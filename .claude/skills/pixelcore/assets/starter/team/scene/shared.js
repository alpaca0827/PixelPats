// @ts-check
// scene/shared: THE ONE SOURCE every module reads. Owner: the lead; builders import it and never edit it. What two
// modules must agree on is said here and nowhere else: the length, the frame, the camera, the planes, where things stand,
// the ramps, the light, the lamps, the wind. Neither this file nor a module touches the DOM when it loads, so each also runs in Node.
// The values are a neutral placeholder: REPLACE ME, from your brief or plan, before the builders start.
import { setFrame, layerStack, keyLight, mergeEnv, withUrlEnv, rampFrom, mixRamps, buildPalette, registerPalette, hexToLinear,
  lightModel, createWind } from '../engine/pixelcore.js';

/** THE LENGTH, seconds. In a loop what moves makes whole cycles in it (core/period.js) or steps through it (paint/clock.js) */
export const T = 8;
/** t = T is t = 0 again. false: a film. The kits then run as in a game (ropes swing, birds flee), and T is a cut */
export const LOOP = true;
/** true: a still. The scene stays at second 0, kits, camera and lamps too */
export const STILL = false;
export const SEED = 7; // px:seed  (new-project writes the project's own)
const FRAME = { width: 640, height: 360 };  // px:size
export const W = FRAME.width, H = FRAME.height;
/** px(n): n px as at 640 x 360, in whole px of this frame · S.len(n): the same for speeds and float lengths */
export const S = setFrame(W, H), px = S.px;
/** the scene, px: the frame, or larger for a camera that moves */
export const SIZE = [W, H];
const CAM = [0, 0];
/** THE CAMERA: the view's top left corner in the scene at time t, whole px, one reused pair. As it stands: over a wider scene
 *  and back, once. REPLACE ME: a pan to one side, a push up; a cut is another place from some t on @param {number} t */
export function camera(t) {
  CAM[0] = Math.round((SIZE[0] - W) * (0.5 - 0.5 * Math.cos((2 * Math.PI * t) / T)));
  return CAM;
}

// ---- planes: 'far' and 'mid' lie behind the play plane ('surface'), 'fore' in front of it (lit form at z .22)
export const STACK = layerStack({
  planes: [{ name: 'mid', z: 0.8 }, { name: 'far', z: 0.92 }],
  near: [{ name: 'fore', z: 0.22, parallax: 1.1 }],
  haze: { color: [0.12, 0.135, 0.17], near: [0.06, 0.07, 0.095], to: 0.62 },
});
/** a plane behind the play plane, by name: P.mid.z (draw at it), P.mid.detail (hand it to a material) */
export const P = /** @type {Record<string, (typeof STACK.planes)[number]>} */ (Object.fromEntries(STACK.planes.map((p) => [p.name, p])));

// ---- where things stand
const FLOOR = Math.round(H * 0.84);
/** [x, y, w, h], px of the frame. Two modules that meet read the same row */
export const R = Object.freeze({
  floor: [0, FLOOR, SIZE[0], SIZE[1] - FLOOR],
  wall: [Math.round(W * 0.42), FLOOR - px(84), px(180), px(84)],
  hook: [Math.round(W * 0.42) + px(34), FLOOR - px(66), px(10), 2],
  walk: [Math.round(W * 0.4), FLOOR - px(14), Math.round(W * 0.24), px(14)],
});

// ---- ramps (dark to light, unlit material colour), the lamp, and the palette they give
export const RAMP = Object.freeze({
  STONE: rampFrom([0x0a0c11, 0x2b313c, 0x5f6878, 0xa9b3c2, 0xe6ebf2], 20),
  WARM: rampFrom([0x8a5530, 0xe0a060, 0xffd9a6, 0xfff6e8], 5),
});
export const LAMP = Object.freeze({ x: Math.round(W * 0.42) + px(112), y: FLOOR - px(48), color: hexToLinear(0xffb36b), intensity: 1.6, radius: px(130) });
// the stone as the lamp shows it, up to the middle of its pool: without these steps the pool breaks into rings
const STONE_LIT = mixRamps([RAMP.STONE.slice(4, 16)], [0.3, 0.65, 1].map((u) => LAMP.color.map((c) => c * u * LAMP.intensity * 1.5)), { fill: [0.15, 0.16, 0.19], steps: 8 });
registerPalette('scene', buildPalette({ ramps: [RAMP.STONE, RAMP.WARM, ...STONE_LIT] }));

// ---- the light (main.js sets it; modules only add lamps)
export const ENV = withUrlEnv(STACK.apply(mergeEnv({
  palette: 'scene', loop: LOOP && !STILL ? T : 0,
  sky: { top: [0.02, 0.025, 0.04], bottom: [0.08, 0.09, 0.12] },
  ambient: { near: [0.15, 0.16, 0.19], far: [0.28, 0.31, 0.36] },
  sun: { color: [0.74, 0.84, 1.0], intensity: 1.0, cast: { floor: 0.22, floorFar: 0.5 } },
  gi: { sky: [0.09, 0.11, 0.15], skyBelow: 0.15, emissiveGain: 2 },
  areas: [],  // the kits' lamps write their spill on the planes behind here
  bloom: { threshold: 0.9, intensity: 1.4, radius: S.len(8), halo: 0, quant: 0.05 },
  lights: { wobble: 0.2, dither: 0.02, ...(STILL ? { breathPeriod: Infinity } : {}) }, grade: { dither: 0.04, ditherFar: 0 },
  toe: [0.02, 0.022, 0.03, 5], actorLight: [0.13, 0.14, 0.17], litClamp: 0.65, emissiveGain: 0.5,
}, keyLight({ azimuth: 103, elevation: 60 }))));
/** this light on the CPU. A colour read off a picture is a LIT colour: albedoFor(0x9c6a48, MODEL, { layer: 'mid', facing: 'key' }).hex
 *  is the albedo to paint there so that #9c6a48 shows (gfx/shade.js; scripts/tone.mjs from the shell) */
export const MODEL = lightModel(ENV, { layers: STACK.layers, depth: STACK.depth });

// ---- the wind: ONE, read by the kits (main.js hands it to them) and by whatever a module moves by hand
export const WIND = createWind({ x: S.len(10), gust: S.len(16), seed: SEED, loop: LOOP ? T : 0 });
/** the wind at time t over x, about -1 … 1: a swayTable turns it into px. In a film its last second leads back to the first, for
 *  a table closes at T @param {number} t @param {number} x */
export function wind(t, x) {
  const now = WIND.time, back = LOOP ? 0 : Math.max(0, t - T + 1);
  WIND.time = t;
  let v = WIND.at(x, 0);
  if (back > 0) { WIND.time = 0; v += (WIND.at(x, 0) - v) * back; }
  WIND.time = now;
  return v;
}
