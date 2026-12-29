// @ts-check
// rows/bending — three unlike rows for long bodies that bend (engine/body/bending.js): a ribbon with one fin round its tail, a heavy one with flippers and
// flukes, a short one that beats with its tail alone.
//
//   createBody({ built: bending(), row: EEL, size: 160 })                                        // px from the nose to the root of the tail
//   createBody({ built: bending(), row: [FISH, { colors: { coat: MOSS }, gill: 0 }], size: 60 })                           // your numbers laid over it
//
// A ROW: the body in shares of its length and its width, its colors, its fins and its wave. Every field: ref.mjs api anim/swim. No code reads these names.
//
// WRITE YOUR OWN, in this order, from a picture taken from the side: how thick it is against its length (girth) · its outline, six to eleven places from the
// nose to the root of the tail: how far the back and the belly stand off the line of its spine (profile) · how it goes: the whole body in more than one wave,
// or the tail alone (wave: k, head, pow) · its fins from the front to the back, each by where it begins, how high it is and its outline · where the belly
// begins, and the line of its jaw · then colors and marks (pattern).
//   What is long: a dragon on a parade, a scarf, a train, a kite on its tail, a boat, a ribbon in the wind. Stiff: wave { amp: 0 }.

// ---- bending: a snake, a moray, a dragon start from the first; a shark, a seal, an airship from the second; a carp, a minnow, a tadpole from the third
export const EEL = {
  colors: { coat: [0x1c1a14, 0x363123, 0x584f36, 0x7e734e, 0xa69b6d, 0xcfc696, 0xf0ecc8], pale: [0x4a4230, 0x7b7154, 0xaba27c, 0xd6cfa8, 0xf4f0d4] },
  girth: 0.08, profile: [[0, 0.3], [0.025, 0.62], [0.07, 0.95], [0.14, 1], [0.5, 0.86], [0.8, 0.56], [1, 0.1]],
  wave: { amp: 0.05, k: 1.2, hz: 0.8, head: 0.12, pow: 1.1 },
  fins: [{ kind: 'dorsal', u: 0.24, to: 1, h: 0.42 }, { kind: 'anal', u: 0.42, to: 1, h: 0.32 }, { kind: 'pectoral', u: 0.15, len: 0.85, half: 0.26 }],
  eyes: { u: 0.05, b: 0.35, size: 0.15 }, mouth: { len: 0.075, b: 0.56 }, backAt: 0.3, bellyAt: 0.66,
};
export const WHALE = {
  colors: { coat: [0x1c2a42, 0x25374f, 0x2e4468, 0x44648e, 0x5676a0, 0x6488b0, 0x9ab8d2], pale: [0x4a5060, 0x6a6e78, 0x8a8c94, 0xa2a09e, 0xb8b4ae, 0xccc4b8, 0xe0d4c0] },
  turned: 0.55, girth: 0.235,
  profile: [[0, 0.2, 0.26], [0.03, 0.34, 0.56], [0.1, 0.46, 0.88], [0.22, 0.54, 1.22], [0.36, 0.58, 1.42], [0.48, 0.6, 1.4], [0.6, 0.58, 1.16], [0.71, 0.52, 0.82], [0.82, 0.42, 0.5], [0.92, 0.29, 0.28], [1, 0.2, 0.18]],
  wave: { amp: 0.09, k: 0.8, hz: 0.25, head: 0.1, pow: 1.8 },
  fins: [{ kind: 'dorsal', u: 0.62, to: 0.7, h: 0.17, rays: 0, shape: [[0, 0], [0.3, 0.16], [0.6, 0.55], [0.8, 1], [0.86, 0.9], [1, 0.12]] },
    { kind: 'pectoral', u: 0.355, b: 0.62, len: 1.42, half: 0.18, angle: 0.85, rays: 0, thick: 0.7, shape: [[0, 0.5], [0.12, 0.95], [0.25, 1], [0.6, 0.72], [0.9, 0.42], [1, 0.15]] },
    { kind: 'tail', shape: 'fluke', len: 0.95, half: 0.17, sweep: 0.85, droop: 0.35, rays: 0, thick: 0.4, lobe: [[0, 0.35], [0.08, 0.8], [0.22, 1], [0.5, 0.74], [0.8, 0.36], [1, 0.05]] }],
  eyes: { u: 0.285, b: 0.43, size: 0.05 }, mouth: { line: [[0, 0.45], [0.15, 0.45], [0.23, 0.49], [0.345, 0.63]] },
  backAt: 0.3, bellyAt: [[0, 0.47], [0.15, 0.47], [0.23, 0.52], [0.345, 0.65], [0.55, 0.7], [0.8, 0.72]], pleats: [0.02, 0.55],
};
export const FISH = {
  colors: { coat: [0x3a0e0a, 0x6a1d0e, 0x9e3815, 0xcb5f24, 0xea8f44, 0xf9c078, 0xfce8c0], pale: [0x4a4230, 0x7b7154, 0xaba27c, 0xd6cfa8, 0xf4f0d4] },
  girth: 0.3, profile: [[0, 0.16], [0.05, 0.46], [0.17, 0.88], [0.34, 1], [0.56, 0.78], [0.78, 0.36], [0.9, 0.24], [1, 0.26]],
  wave: { amp: 0.05, k: 0.7, hz: 1.4, head: 0.05, pow: 2 },
  fins: [{ kind: 'dorsal', u: 0.3, to: 0.66, h: 0.34, shape: 'sail' }, { kind: 'anal', u: 0.62, to: 0.8, h: 0.24, shape: 'sail' }, { kind: 'pectoral', u: 0.3, len: 0.5, half: 0.13 },
    { kind: 'tail', shape: 'fork', len: 0.85, spread: 1, sweep: 0.62 }],
  eyes: { u: 0.1, b: 0.36, size: 0.14 }, mouth: { len: 0.05, b: 0.5 }, gill: 0.21, backAt: 0.3, bellyAt: 0.64,
};
