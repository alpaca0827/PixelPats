// @ts-check
// rows/winged — three unlike rows for bodies with wings (engine/body/winged.js): feathers on two bones, soft panes in two pairs, a skin between fingers.
//
//   createBody({ built: winged(), row: CROW, size: 48 })                                         // px from wing tip to wing tip
//   createBody({ built: winged(), row: [CROW, { colors: { coat: DOVE }, tail: { len: 0.5 } }], size: 40 })                 // your numbers laid over it
//
// A ROW: the body in shares of its trunk, its colors, its marks, how it carries itself, beats and walks. Every field: ref.mjs api anim/winged. No code
// reads these names.
//
// WRITE YOUR OWN, in this order, from a picture in flight and one at rest: the trunk from the side, five places from the rump to the breast (trunk) · head and
// beak against it, for that is what one knows it by (head) · the wings spread: how long against the trunk, where they are widest, round, pointed or cut into
// fingers (feathers, slots; pane) · the tail: a fork, a wedge, a fan (shape) · how it stands and how it holds its neck (ground, air) · how often it beats and what
// it does between (beat, flight) · then colors, and no more than three marks: under 16 px the outline says it all.
//   Long narrow wings glide, broad ones with fingers soar, short round ones whirr. A big head without a neck, a neck folded back in flight with legs that
//   trail, flippers. A flat bill, a needle with the beat 'hum'. A pair of wings alone: winged({ only: 'wings' }).

// ---- winged: an owl, a gull, an eagle, a hen, a dove, a parrot start from the first; a butterfly, a dragonfly, a bee from the second
export const CROW = {
  colors: { coat: [0x0a0a12, 0x15161f, 0x222531, 0x353b4c, 0x515a70, 0x7d8aa4], bill: [0x2a2430, 0x4a4248, 0x766a62, 0xa89a82] },
  trunk: [[0, 0.07, -0.06, 0.08], [0.22, 0.17, -0.16, 0.17], [0.52, 0.21, -0.23, 0.21], [0.8, 0.19, -0.21, 0.2], [1, 0.11, -0.1, 0.13]],
  neck: { at: [0.94, 0.07], len: 0.18, r: [[0, 0.17], [1, 0.15]] },
  head: { r: [0.18, 0.145, 0.13], eye: [0.08, 0.03, 0.1], beak: { len: 0.26, r: [0.065, 0.026], drop: 0.04 } },
  ground: { pitch: 24, neck: [64, 64, 24], head: -4, tail: -6 },
  air: { pitch: 2, neck: [4, 2, 0], head: -6, reach: 176, tuck: 0.45 },
  wings: [{ at: [0.78, 0.11, 0.13], arm: 0.72, hand: 0.52, wrist: 0.5, feathers: [[0, -2, 0.78], [0.3, 0, 0.8], [0.5, 13, 0.76], [0.66, 40, 0.85], [0.82, 64, 0.98], [0.94, 80, 0.92], [1, 88, 0.72]], tips: 0.08, slots: 0.34, primaries: 5, fold: { at: [0.92, 0.03], len: 1.3, high: 0.34 } }],
  tail: { len: 0.66, half: 0.08, tent: 8, fan: [6, 26], shape: [[0, 1], [1, 0.86]], feathers: 6 },
  legs: { at: [0.4, -0.14, 0.08], len: [0.27, 0.26], r: 0.026, thigh: [0.1, 0.05], toes: [0.17, 0.1], foot: [0.06, 0.08], stand: 0.96 },
  base: { beak: 'bill', leg: 'bill' },
  beat: { like: 'steady', hz: 3.4 }, flight: { speed: 2.4, run: [6, 2] }, metres: 0.95,
  eyeColor: 0x05050a, glint: 0xb8c0cc,
};

export const MOTH = {
  colors: { coat: [0x33211f, 0x57382c, 0x835a42, 0xae8462, 0xd4b28c, 0xefdabb], dark: [0x1a1014, 0x30201f, 0x4c332c, 0x6e4e40], pale: [0x8a7664, 0xc2ae92, 0xece0c8, 0xfffaf0], rose: [0x5c2430, 0x9a4448, 0xcf7a6c, 0xf0b09a] },
  trunk: [[0, 0.04, -0.03, 0.04], [0.3, 0.11, -0.1, 0.12], [0.6, 0.13, -0.12, 0.14], [0.82, 0.17, -0.14, 0.17], [1, 0.12, -0.1, 0.13]],
  neck: { at: [0.99, 0.01], len: 0.03, r: [[0, 0.11], [1, 0.1]] },
  head: { r: [0.1, 0.095, 0.11], eye: [0.05, 0, 0.09] },
  parts: { feeler: { path: [[0.06, 0.05, 0.03], [0.22, 0.12, 0.16], [0.36, 0.14, 0.32]], r: 0.012, pair: true, comb: 0.075, ramp: 'coat', step: 1 } },
  ground: { pitch: 6, neck: [6, 6, 6], head: -6 },
  air: { pitch: 16, neck: [10, 10, 10], head: 0, reach: 140, tuck: 0.5 },
  wings: [
    { at: [0.82, 0.08, 0.08], pane: [[0.03, 0.1], [0.5, 0.36], [1.0, 0.54], [1.36, 0.58], [1.43, 0.44], [1.32, 0.1], [1.12, -0.14], [0.7, -0.24], [0.3, -0.2], [0.03, -0.1]], rest: [-24, -44, 0], veins: 7, cell: 0.4, rim: { step: -2, wide: 1 } },
    { at: [0.62, 0.05, 0.07], pane: [[0.03, 0.1], [0.4, 0.1], [0.82, -0.02], [1.0, -0.24], [0.92, -0.52], [0.68, -0.68], [0.38, -0.62], [0.16, -0.42], [0.03, -0.14]], rest: [-20, -34, 0], veins: 6, rim: { step: -2, wide: 1 } },
  ],
  legs: [{ at: [0.86, -0.1, 0.08], len: [0.128, 0.16], r: 0.01, foot: [0.472, 0.224], pole: [0.3, 1, 0.7], air: -20, least: 14 }, { at: [0.78, -0.1, 0.08], len: [0.128, 0.16], r: 0.01, foot: [0.28, 0.224], pole: [0, 1, 0.7], air: 6, least: 14 },
    { at: [0.7, -0.1, 0.08], len: [0.128, 0.16], r: 0.01, foot: [0.088, 0.224], pole: [-0.3, 1, 0.7], air: 32, least: 14 }],
  base: { leg: 'dark' },
  marks: [
    { on: 'wing', u: [0.7, 0.76], ramp: 'dark', step: 1 }, { on: 'wing', u: [0.76, 0.82], ramp: 'pale' }, { on: 'wing', u: [0.82, 0.94], ramp: 'rose' }, { on: 'wing', u: [0.3, 0.35], ramp: 'dark', step: 1 },
    { on: 'fore', spots: [[0.55, 0.45, 0.13]], ramp: 'pale' }, { on: 'fore', spots: [[0.55, 0.45, 0.095]], ramp: 'dark' }, { on: 'hind', spots: [[0.55, 0.5, 0.14]], ramp: 'pale' }, { on: 'hind', spots: [[0.55, 0.5, 0.1]], ramp: 'dark' },
    { on: 'trunk', s: [0, 0.62], step: -1, bars: { every: 0.15, duty: 0.4 } }, { on: 'trunk', s: [0.9, 2], ramp: 'pale' }, { on: 'wing', face: 'under', step: 1 },
  ],
  beat: { like: 'flutter', hz: 9, up: 68, down: -42, bob: 0.12 }, thin: 0.55, flight: { speed: 1.8, glide: 0, wander: 0.18, hover: true }, metres: 0.12,
  eyeColor: 0x0c0808,
};

export const BAT = {
  colors: { coat: [0x1c1218, 0x352329, 0x55393a, 0x7a564e, 0xa37c6c, 0xc8a690], skin: [0x160e16, 0x281a24, 0x3e2a34, 0x5a4048, 0x7c5c60], pink: [0x5c3038, 0x96585a, 0xc48a80] },
  trunk: [[0, 0.07, -0.06, 0.08], [0.25, 0.14, -0.14, 0.15], [0.55, 0.17, -0.18, 0.18], [0.85, 0.17, -0.16, 0.18], [1, 0.12, -0.1, 0.13]],
  neck: { at: [0.97, 0.03], len: 0.06, r: [[0, 0.13], [1, 0.13]] },
  head: { r: [0.15, 0.135, 0.135], eye: [0.09, 0.03, 0.08], beak: { len: 0.07, r: [0.075, 0.05], drop: 0, at: [0.75, -0.2] } },
  parts: { ear: { path: [[-0.03, 0.09, 0.08], [-0.03, 0.2, 0.12], [-0.05, 0.33, 0.15]], r: [0.075, 0.02], half: 0.7, pair: true, ramp: 'pink' } },
  ground: { pitch: 30, neck: [40, 40, 30], head: 0, up: 0 },
  air: { pitch: 8, neck: [10, 10, 5], head: 0, reach: 168, tuck: 0.7, sweep: 10, flex: 0.1 },
  wings: [{ at: [0.86, 0.1, 0.13], arm: 0.8, hand: 0.36, wrist: 0.45, feathers: [[0, -32, 0.6], [0.2, -10, 0.78], [0.45, 14, 0.95], [0.63, 40, 1.12], [0.82, 64, 1.3], [1, 84, 1.26]], tips: -0.2, rays: [2, 3], cover: [0, 0, 0], camber: 0.2, bones: 2, fold: { at: [0.86, -0.02], len: 1.0, high: 0.3 } }],
  legs: { at: [0.12, -0.06, 0.09], len: [0.13, 0.13], r: 0.02, foot: [0, 0.09], toes: [0.07, 0.02] },
  base: { wing: 'skin', beak: 'pink', leg: 'skin' },
  marks: [{ on: 'feathers', face: 'top', step: 1 }, { on: 'feathers', face: 'under', step: 1 }],
  hangs: true, poses: { perch: 'hang', crouch: { on: 'roof', pitch: -70, necks: [-60, -50, -30], head: -20, open: 0.3 }, sleep: { on: 'roof', pitch: -88, necks: [-90, -100, -110], eye: 1, puff: 0.6, head: -80 } },
  beat: { like: 'quick', hz: 5, up: 58, down: -44, hand: 26, flex: 0.7 }, thin: 0.6, flight: { speed: 2.4, glide: 0.1, wander: 0.08 }, metres: 0.35,
  eyeColor: 0x08060a,
};
