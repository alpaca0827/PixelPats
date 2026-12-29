// @ts-check
// rows/onFour — three unlike rows for bodies on four legs (engine/body/onFour.js): light on small paws with a tail as long as the trunk, tall on hoofs with a
// mane, heavy on flat feet with hardly a neck.
//
//   createBody({ built: onFour(), row: FOX, size: 28 })                                          // px at the withers
//   createBody({ built: onFour(), row: [FOX, { colors: { coat: GREY }, tail: { len: 0.5 } }], size: 32 })                  // your numbers laid over it
//
// A ROW: the standing animal in shares of its height at the withers, its colors, its marks. Every field: ref.mjs api anim/quad-solid. No code reads these names.
//
// WRITE YOUR OWN, in this order, from a photograph taken from the side, the animal standing; count everything in heights of its withers: how long the trunk is
// (length), and at eight places from the rump to the breast how high the back and the belly stand there, half its width (trunk) · where shoulder and hip lie,
// and the three joints under each (fore, hind: at, joints), how thick the flesh is ahead of the bone and behind it (form) · paws, or hoofs, how long and how
// high (foot, hoof) · neck: where it leaves the trunk, how long, at which angle (neck) · the head from the side: skull, muzzle, cheek, eye; the ears; horns ·
// the tail: how long, how thick, how it is carried · then colors, and the marks from the large ones to the small.
//   metres is the height at the withers in life: for one scale in a picture, size = metres x px per metre.
//   What tells kinds apart at 20 px: how long the legs are against the trunk, how the head is carried, the ears, the tail. A mane, a hump, horns, an udder: mane,
//   lumps, horns. null takes a part away: { horns: null }.

// ---- onFour: a dog, a cat, a wolf, a lion start from the first; a deer, a cow, a camel, a goat, a zebra from the second; a pig, a boar, a bison from the third
export const FOX = {
  metres: 0.4,
  colors: {
    coat: [0x3a1518, 0x6b2618, 0xa33f1c, 0xd4622a, 0xee8c44, 0xf8b878],
    pale: [0x4e4350, 0x85767c, 0xbdaea8, 0xe4d9cc, 0xf8f1e2, 0xffffff],
    dark: [0x120c12, 0x20161c, 0x33242a, 0x4a363a, 0x6a5050, 0x8a6c66],
  },
  length: 1.36,
  //        s, height of the back, height of the belly, half the width
  trunk: [[0, 0.88, 0.68, 0.06], [0.07, 0.945, 0.6, 0.1], [0.18, 0.975, 0.54, 0.12], [0.36, 0.965, 0.55, 0.11], [0.56, 0.96, 0.51, 0.115], [0.74, 0.975, 0.46, 0.125], [0.88, 0.98, 0.47, 0.12], [1, 0.88, 0.58, 0.08]],
  hind: { at: [0.15, 0.77, 0.075], joints: [[0.13, 0.5], [-0.13, 0.27], [-0.05, 0.05]], track: 0.07,
    form: [[0, 0.17, 0.175, 0.11], [0.5, 0.135, 0.145, 0.095], [1, 0.08, 0.105, 0.07], [1.4, 0.05, 0.055, 0.045], [1.8, 0.03, 0.036, 0.031], [1.95, 0.03, 0.052, 0.032], [2.08, 0.032, 0.044, 0.032], [2.4, 0.029, 0.031, 0.03], [3, 0.031, 0.031, 0.033]],
    foot: { form: [[-0.04, 0.035], [-0.02, 0.055], [0.04, 0.06], [0.085, 0.045], [0.11, 0.02]], wide: 0.115, toes: 4 } },
  fore: { at: [0.825, 0.64, 0.075], joints: [[-0.13, 0.49], [-0.05, 0.18], [-0.035, 0.05]], blade: [-0.06, 0.17], track: 0.07,
    form: [[0, 0.12, 0.13, 0.1], [0.6, 0.08, 0.09, 0.088], [1, 0.054, 0.072, 0.076], [1.4, 0.042, 0.044, 0.044], [1.8, 0.029, 0.031, 0.029], [1.95, 0.031, 0.038, 0.033], [2.1, 0.029, 0.036, 0.031], [2.5, 0.028, 0.03, 0.03], [3, 0.031, 0.031, 0.033]],
    foot: { form: [[-0.04, 0.035], [-0.02, 0.055], [0.04, 0.06], [0.085, 0.045], [0.11, 0.02]], wide: 0.115, toes: 4 } },
  neck: { at: [0.9, 0.78], len: 0.32, a: [48, 32], r: [[0, 0.19], [0.5, 0.155], [1, 0.135]], half: 0.8 },
  head: { r: [0.17, 0.148, 0.14], pitch: -12, muzzle: { len: 0.13, r: [0.088, 0.045], up: 0.01, drop: 0.015, half: 0.85 }, cheek: [-0.02, -0.06, 0.06, 0.1], eye: [0.09, 0.02, 0.1] },
  ear: { at: [-0.05, 0.09, 0.085], len: 0.27, r: 0.1, tip: 0.01, back: 8, out: 18 },
  tail: { at: [0.02, 0.84], len: 0.98, r: [[0, 0.055], [0.2, 0.09], [0.6, 0.13], [0.85, 0.1], [1, 0.03]], carry: -38, curl: 28 },
  marks: [
    { on: 'trunk', b: [0.74, 2], ramp: 'pale' },
    { on: 'trunk', s: [0.85, 2], b: [0.58, 2], ramp: 'pale' }, { on: 'trunk', s: [0.93, 2], b: [0.3, 2], ramp: 'pale' },
    { on: 'neck', b: [0.62, 2], ramp: 'pale' },
    { on: 'head', b: [0.62, 2], ramp: 'pale' },
    { on: 'muzzle', b: [0.45, 2], ramp: 'pale' },
    { on: 'legs', s: [0.6, 2], ramp: 'dark' },
    { on: 'foot', ramp: 'dark' },
    { on: 'tail', s: [0.8, 2], ramp: 'pale' },
    { on: 'ear', s: [0.6, 2], ramp: 'dark' }, { on: 'ear', s: [0.1, 0.6], b: [0.74, 2], ramp: 'pale', step: -1 },
  ],
  eyeColor: 0x1a0e0c, noseColor: 0x140c10,
};
export const HORSE = {
  metres: 1.6,
  turn: 0.5, up: 1.2,
  poses: { lie: 'loaf', curl: 'nap', stretch: 'reach' },
  rise: 'fore', sink: 'fore',
  colors: {
    coat: [0x25101a, 0x471c1c, 0x743221, 0xa1522e, 0xc67c48, 0xe6ab74],
    pale: [0x4e4350, 0x85767c, 0xbdaea8, 0xe4d9cc, 0xf8f1e2, 0xffffff],
    dark: [0x0e0a10, 0x18121a, 0x261c26, 0x3a2c36, 0x54424a, 0x725c60],
  },
  length: 1.04,
  trunk: [[0, 0.9, 0.68, 0.1], [0.08, 0.97, 0.59, 0.15], [0.2, 1.0, 0.54, 0.17], [0.42, 0.945, 0.53, 0.16], [0.6, 0.935, 0.5, 0.165], [0.78, 0.985, 0.48, 0.16], [0.9, 0.965, 0.5, 0.15], [1, 0.86, 0.6, 0.11]],
  hind: { at: [0.17, 0.8, 0.1], joints: [[0.1, 0.57], [-0.14, 0.37], [-0.08, 0.09]], hoof: true, track: 0.09,
    form: [[0, 0.175, 0.185, 0.14], [0.5, 0.165, 0.17, 0.12], [1, 0.1, 0.125, 0.085], [1.4, 0.062, 0.068, 0.055], [1.8, 0.034, 0.042, 0.035], [1.95, 0.034, 0.06, 0.036], [2.06, 0.034, 0.056, 0.036], [2.25, 0.028, 0.034, 0.028], [2.62, 0.025, 0.03, 0.026], [2.8, 0.03, 0.044, 0.032], [3, 0.034, 0.02, 0.028]],
    foot: { form: [[-0.05, 0.045], [-0.03, 0.065], [0.02, 0.085], [0.062, 0.03]], wide: 0.105 } },
  fore: { at: [0.86, 0.7, 0.09], joints: [[-0.175, 0.55], [-0.065, 0.31], [-0.05, 0.09]], hoof: true, blade: [-0.06, 0.2], track: 0.09,
    form: [[0, 0.15, 0.165, 0.12], [0.6, 0.1, 0.11, 0.115], [1, 0.07, 0.085, 0.1], [1.4, 0.055, 0.055, 0.055], [1.8, 0.035, 0.036, 0.034], [1.95, 0.05, 0.04, 0.042], [2.08, 0.048, 0.04, 0.04], [2.25, 0.026, 0.032, 0.026], [2.62, 0.024, 0.029, 0.025], [2.8, 0.03, 0.044, 0.032], [3, 0.034, 0.02, 0.028]],
    foot: { form: [[-0.05, 0.045], [-0.03, 0.065], [0.02, 0.085], [0.062, 0.03]], wide: 0.11 } },
  neck: { at: [0.9, 0.82], len: 0.52, a: [40, 56], r: [[0, 0.21], [0.35, 0.16], [1, 0.108]], half: 0.6 },
  head: { r: [0.15, 0.115, 0.09], pitch: -40, muzzle: { len: 0.19, r: [0.088, 0.064], up: 0.0, drop: 0, half: 0.85 }, cheek: [-0.01, -0.03, 0.03, 0.09], eye: [0.075, 0.03, 0.085] },
  ear: { at: [-0.055, 0.09, 0.045], len: 0.12, r: 0.036, tip: 0.01, back: 6, out: 12 },
  base: { foot: 'dark' },
  mane: { ramp: 'dark', h: 0.09, from: 0.02, to: 1, fall: 0.6, lock: true },
  tail: { at: [-0.025, 0.9], len: 0.74, r: [[0, 0.04], [0.3, 0.07], [0.7, 0.085], [1, 0.035]], carry: -74, curl: -6 },
  marks: [
    { on: 'tail', ramp: 'dark' }, { on: 'legs', s: [0.62, 2], ramp: 'dark' }, { on: 'muzzle', s: [0.55, 2], ramp: 'dark' },
  ],
  eyeColor: 0x0e0a10, noseColor: 0x0e0a10,
  gaits: { walk: { nod: 5 }, gallop: { table: 'transverse', flex: 0.03, rock: 0.07 } },
};
export const BEAR = {
  metres: 1.1,
  turn: 0.5, up: 1,
  poses: { curl: 'doze' },
  colors: {
    coat: [0x160d12, 0x2c1a18, 0x4a2d22, 0x6e4730, 0x946744, 0xbb9062],
    pale: [0x3e2a26, 0x64463a, 0x8f6b52, 0xb8946e, 0xd6b88e, 0xecd8b4],
    dark: [0x0e0a0e, 0x1a1214, 0x2a1c1c, 0x3e2b28, 0x584038, 0x745a4c],
  },
  length: 1.3,
  trunk: [[0, 0.84, 0.54, 0.12], [0.08, 0.92, 0.42, 0.18], [0.2, 0.95, 0.37, 0.22], [0.42, 0.945, 0.35, 0.23], [0.62, 0.97, 0.35, 0.23], [0.79, 1.04, 0.38, 0.22], [0.91, 0.98, 0.42, 0.19], [1, 0.84, 0.54, 0.13]],
  // it walks on its whole sole, heel and all
  hind: { at: [0.16, 0.66, 0.13], joints: [[0.13, 0.41], [-0.07, 0.16], [0.02, 0.06]], track: 0.12,
    form: [[0, 0.2, 0.21, 0.15], [0.5, 0.17, 0.18, 0.13], [1, 0.135, 0.15, 0.115], [1.5, 0.098, 0.104, 0.09], [1.85, 0.078, 0.092, 0.08], [2, 0.074, 0.1, 0.082], [2.4, 0.07, 0.085, 0.08], [3, 0.07, 0.07, 0.085]],
    foot: { form: [[-0.12, 0.06], [-0.09, 0.095], [0.02, 0.105], [0.09, 0.08], [0.14, 0.04]], wide: 0.17, toes: 5 } },
  fore: { at: [0.86, 0.62, 0.13], joints: [[-0.1, 0.42], [-0.055, 0.16], [-0.03, 0.06]], blade: [-0.05, 0.2], track: 0.12,
    form: [[0, 0.175, 0.185, 0.155], [0.6, 0.14, 0.15, 0.15], [1, 0.112, 0.138, 0.135], [1.4, 0.095, 0.102, 0.1], [1.85, 0.075, 0.08, 0.08], [2, 0.076, 0.09, 0.082], [2.4, 0.073, 0.08, 0.082], [3, 0.076, 0.076, 0.088]],
    foot: { form: [[-0.075, 0.06], [-0.05, 0.09], [0.03, 0.105], [0.1, 0.08], [0.145, 0.04]], wide: 0.17, toes: 5 } },
  neck: { at: [0.92, 0.79], len: 0.27, a: [8, 0], r: [[0, 0.27], [0.5, 0.235], [1, 0.19]], half: 0.85 },
  head: { r: [0.2, 0.178, 0.175], pitch: -14, muzzle: { len: 0.11, r: [0.11, 0.075], up: 0.0, drop: 0.015, half: 0.9 }, cheek: [-0.02, -0.05, 0.08, 0.13], eye: [0.13, 0.03, 0.1] },
  ear: { at: [-0.06, 0.13, 0.13], len: 0.055, r: 0.06, tip: 0.052, back: 4, out: 26 },
  tail: { at: [0.01, 0.76], len: 0.08, r: [[0, 0.055], [1, 0.04]], carry: -50, curl: 0 },
  marks: [{ on: 'muzzle', ramp: 'pale' }, { on: 'legs', s: [0.5, 2], ramp: 'dark' }, { on: 'foot', ramp: 'dark' }],
  eyeColor: 0x0c080a, noseColor: 0x0c080a,
};
