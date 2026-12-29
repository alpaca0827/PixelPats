// @ts-check
// rows/fromAbove — three unlike rows for bodies seen from above (engine/body/fromAbove.js): four legs that leap and swim, fins and a spine that bends, six
// legs under a case.
//
//   createBody({ built: fromAbove(), row: FROG, size: 26 })                                      // px from nose to rump
//   createBody({ built: fromAbove(), row: [FROG, { colors: { coat: OLIVE }, marks: [] }], size: 30 })                      // a toad: your numbers laid over it
//
// A ROW: the body in shares of its length, its colors, marks, poses and what it can do. Every field: ref.mjs api anim/plan-above. No code reads these names.
//
// WRITE YOUR OWN, in this order, from a picture taken from straight above: the outline of the trunk, eight places from the nose to the rump: half its width, and
// how high its back stands there (trunk) · what tells it from above: eyes that stand out, ears, a bill, a neck shield (parts) · where its legs come out and how they
// lie at rest (limbs, poses.rest), or its fins · tail and spine (tail, wave) · how far a stride goes, whether it leaps or swims (moves) · then colors and marks, along the
// back first.

// ---- fromAbove: a toad, a mouse, a duck, a newt start from the first; a shark, a ray, an eel from the second; a ladybird, a crab from the third
export const FROG = {
  flat: 0.62, base: 4, neck: 0.12,
  colors: { coat: [0x12281c, 0x1c3e24, 0x2a582a, 0x3f7a30, 0x5a9e38, 0x7cc044, 0xa4dc5c, 0xd0f48c], pale: [0x8a8c58, 0xc8c888, 0xf0ecc0], iris: [0x6a3c10, 0xd08c24, 0xffd860] },
  trunk: [[0.5, 0.1, 0.17], [0.42, 0.17, 0.21], [0.26, 0.215, 0.26], [0.08, 0.235, 0.29], [-0.12, 0.225, 0.29], [-0.3, 0.17, 0.25], [-0.43, 0.1, 0.18], [-0.5, 0.05, 0.12]],
  parts: { eye: { at: [0.27, 0.165, 0.36], r: 0.085, flat: 1, ramp: 'iris', pair: true, core: { r: [0.62, 0.24], color: 0x10100c, lid: 'coat' } } },
  limbs: {
    hind: { at: [-0.3, 0.1], len: [0.38, 0.36, 0.3], form: [[0, 0.09, 0.1], [0.35, 0.1, 0.13], [0.75, 0.07, 0.09], [1, 0.05, 0.055], [1.3, 0.055, 0.085], [1.65, 0.036, 0.055], [2, 0.032, 0.03], [2.5, 0.026, 0.026], [3, 0.034, 0.034]], toes: { n: 4, len: 0.2, spread: 66, r: 0.02, web: 0.7 } },
    fore: { at: [0.13, 0.17], len: [0.18, 0.18], form: [[0, 0.06, 0.06], [0.4, 0.058, 0.062], [1, 0.036, 0.04], [1.3, 0.044, 0.046], [2, 0.026, 0.026]], toes: { n: 4, len: 0.1, spread: 100, r: 0.016 } },
  },
  marks: [{ on: 'trunk', s: [0.05, 0.96], v: [0, 0.07], ramp: 'pale' }, { on: 'trunk', spots: [[0.42, 0.55, 0.06], [0.63, 0.5, 0.055], [0.28, 0.62, 0.035]], step: -2 }, { on: 'hind', spots: [[0.16, 0.45, 0.05], [0.43, 0.4, 0.045], [0.6, 0.35, 0.035]], step: -2 }, { on: 'fore', spots: [[0.3, 0.4, 0.035]], step: -2 }],
  poses: {
    rest: { hind: [50, 178, 30], fore: [75, 8] },
    crouch: { hind: [42, 182, 34], fore: [88, 14], long: 0.93, wide: 1.04 },
    push: { hind: [104, 194, 162], fore: [140, 172], long: 1.05, wide: 0.95 },
    fly: { hind: [156, 187, 166], fore: [150, 174], long: 1.1, wide: 0.88 },
    reach: { hind: [104, 187, 148], fore: [36, 10], long: 1.06, wide: 0.92 },
    touch: { hind: [78, 184, 92], fore: [44, 16], wide: 0.98 },
    land: { hind: [36, 182, 24], fore: [84, 40], long: 0.9, wide: 1.1, low: 0.8 },
    tuck: { hind: [62, 186, 74], fore: [64, 30], long: 0.97 },
  },
  moves: {
    step: { stride: 0.7, duty: 0.6, sway: 0.03 },
    leap: { keys: [[0, 'crouch'], [0.14, 'push'], [0.3, 'fly'], [0.52, 'fly'], [0.68, 'reach'], [0.76, 'touch'], [0.84, 'land'], [0.9, 'land'], [1, 'rest']], high: 0.9, off: 0.1, down: 0.71, long: 1.2, grow: 0.12 },
    swim: { keys: [[0, 'tuck'], [0.18, 'push'], [0.34, 'fly'], [0.72, 'fly'], [1, 'tuck']], stride: 2.2 },
  },
};

export const CARP = {
  flat: 1.1, base: 3, neck: 0.2,
  colors: { coat: [0x5c1c0c, 0x8a2c10, 0xb84418, 0xdc6026, 0xf2803c, 0xfca85c, 0xffd090], fin: [0x98401c, 0xc8602c, 0xf08c50, 0xffb888], white: [0x8c8480, 0xb8b0a8, 0xdcd4c8, 0xf4eee4, 0xffffff] },
  trunk: [[0.5, 0.035, 0.12], [0.42, 0.09, 0.18], [0.3, 0.13, 0.22], [0.12, 0.145, 0.24], [-0.1, 0.12, 0.2], [-0.3, 0.07, 0.15], [-0.44, 0.035, 0.1], [-0.5, 0.03, 0.09]],
  parts: { eye: { at: [0.4, 0.085, 0.2], r: 0.03, ramp: 'white', pair: true, core: { r: 0.9, color: 0x14100c } } },
  fins: {
    pectoral: { at: [0.26, 0.1, 0.05], len: 0.2, half: [[0, 0.02], [0.6, 0.055], [1, 0.02]], lean: 0.6, ramp: 'fin', angle: 118 },
    pelvic: { at: [-0.08, 0.08, 0.04], len: 0.11, half: [[0, 0.015], [0.6, 0.03], [1, 0.01]], lean: 0.6, ramp: 'fin', angle: 140 },
    tail: { at: [-0.46, 0, 0.08], len: 0.3, half: [[0, 0.03], [0.4, 0.07], [0.75, 0.13], [1, 0.16]], pair: false, ramp: 'fin', notch: 0.38, rays: 4, angle: 180 },
    back: { at: [0.1, 0, 0.3], len: 0.26, half: [[0, 0.004], [0.5, 0.012], [1, 0.004]], pair: false, ramp: 'fin', angle: 180 },
  },
  wave: { amp: 0.12, k: 0.85, head: 0.16 },
  marks: [{ on: 'trunk', mottle: { cell: 0.17, share: 0.34, seed: 5 }, ramp: 'white' }],
  poses: { rest: {} },
  moves: { rest: { hz: 0.6, wave: 0.35 }, swim: { stride: 1.1, wave: 1 } },
};

export const BEETLE = {
  flat: 0.9, base: 3, neck: 0.3, mat: { cast: false, gloss: 0.7 },
  colors: { coat: [0x0c1020, 0x141e38, 0x1e3256, 0x2a4a78, 0x3a669a, 0x5488ba, 0x84b4d8, 0xc4e4f4], legs: [0x101018, 0x24242e, 0x3c3c48, 0x585866] },
  trunk: [[0.5, 0.06, 0.12], [0.2, 0.23, 0.26], [0.1, 0.3, 0.34], [-0.1, 0.33, 0.4], [-0.28, 0.275, 0.36], [-0.42, 0.16, 0.26], [-0.5, 0.05, 0.16]],
  parts: { head: { at: [0.44, 0, 0.17], r: 0.105, flat: 0.8, base: 2, head: true }, shield: { at: [0.3, 0, 0.27], to: [0.22, 0, 0.3], r: [0.18, 0.235], flat: 0.7, base: 3 } },
  limbs: {
    fore: { at: [0.26, 0.12], len: [0.24, 0.22], form: [[0, 0.02, 0.02], [0.45, 0.038, 0.034], [0.95, 0.024, 0.022], [1.2, 0.018, 0.02], [2, 0.012, 0.012]], ramp: 'legs', toes: { n: 1, len: 0.08, spread: 0, r: 0.012 } },
    mid: { at: [0.06, 0.18], len: [0.26, 0.24], form: [[0, 0.02, 0.02], [0.45, 0.038, 0.034], [0.95, 0.024, 0.022], [1.2, 0.018, 0.02], [2, 0.012, 0.012]], ramp: 'legs', toes: { n: 1, len: 0.08, spread: 0, r: 0.012 } },
    hind: { at: [-0.12, 0.18], len: [0.28, 0.3], form: [[0, 0.02, 0.02], [0.45, 0.044, 0.036], [0.95, 0.026, 0.022], [1.2, 0.018, 0.022], [2, 0.012, 0.012]], ramp: 'legs', toes: { n: 1, len: 0.08, spread: 0, r: 0.012 } },
  },
  fins: { feeler: { at: [0.5, 0.04, 0.12], len: 0.24, half: [[0, 0.004], [0.8, 0.004], [1, 0.02]], ramp: 'legs', angle: 38 } },
  marks: [{ on: 'trunk', s: [0.3, 1], v: [0, 0.02], step: -2 }, { on: 'trunk', s: [0.36, 0.8], v: [0.5, 0.54], step: -1 }],
  poses: { rest: { fore: [58, 8], mid: [88, 118], hind: [122, 158], feeler: 38 } },
  moves: { step: { stride: 0.62, duty: 0.6 } },
};
