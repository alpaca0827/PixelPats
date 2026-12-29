// @ts-check
// rows/onMany — three unlike rows for bodies on many limbs, or on two (engine/body/onMany.js): eight thin legs round a small trunk, four legs and a pair of arms
// under a raised chest, a machine on backward knees with an arm that slides out.
//
//   createBody({ built: onMany(), row: SPIDER, size: 24 })                                       // px from the floor to the top of the trunk
//   createBody({ built: onMany(), row: [SPIDER, { marks: [] }], colors: { coat: TAR, legs: RUST }, size: 30 })             // your numbers laid over it
//
// A ROW: the trunk, the limbs and the smaller masses in px as the body is written, its colors, its gait. Every field: ref.mjs api anim/plan. No code reads
// these names.
//
// WRITE YOUR OWN, in this order, from a picture of its side and one of its front: how high the trunk hangs and how deep, high and wide it is (body) · where
// its limbs come out, how long their two bones are, which way the knee points, how far out the foot stands (limbs) · whether it has a head, or eyes on the
// trunk · how it goes: which feet are up together, how far a stride goes (gait) · then what tells it from its kind: an abdomen, horns, claws, a pipe
// (parts, shapes), a pale belly, stripes (marks).
//   Under 24 px two masses and the legs say it all. A leg thinner than a px is no leg: give it 0.5 of a px at the tip.

// ---- onMany: a beetle, an ant, a crab, a table that walks start from the first; a grasshopper, a centaur's trunk from the second; a robot, a wading bird, a hopper from the third
export const SPIDER = {
  outline: 0x0a080a, colors: { coat: [0x120c10, 0x2a1c22, 0x4a3034, 0x744c48, 0xa87860, 0xdcb48c] },
  body: { u: 3, v: 9, ru: 4.6, rv: 3.3, across: 1 }, eyes: { u: 2.6, v: 1, spread: 1.5, w: 1, h: 1, color: 0xf0d890 },
  limbs: [
    { kind: 'leg', at: [2.8, 1, 2], len: [11.5, 14.5], bend: 1, home: 15, splay: 5, r: [1.4, 1, 0.6] },
    { kind: 'leg', at: [1.3, 1.3, 2.6], len: [10.5, 13], bend: 1, home: 8.5, splay: 10, r: [1.4, 1, 0.6] },
    { kind: 'leg', at: [-0.8, 1.3, 2.6], len: [10.5, 13], bend: -1, home: -8, splay: 10, r: [1.4, 1, 0.6] },
    { kind: 'leg', at: [-2.4, 1, 2], len: [12, 15], bend: -1, home: -15.5, splay: 5, r: [1.4, 1, 0.6] },
  ],
  gait: { table: 'tetrapod', stance: 0.6, halfStride: 3.6, lift: 3, bob: 0 },
  parts: { abdomen: { layer: 'body', finish: 'gloss' }, palp: { layer: 'front', dim: 1 } },
  shapes: [{ part: 'abdomen', side: 'rear', line: [[-3.4, 0.4], [-6, 1]], r: 1.4 }, { part: 'abdomen', side: 'rear', ball: [-11, 2.2], r: [6.8, 5.4], across: 1.05, tilt: 0.12 },
    { part: 'palp', side: 'fore', pair: true, line: [[4, -0.8, 1.1], [6.4, -3.4, 1.4]], r: [0.9, 0.6] }],
  marks: [{ on: 'abdomen', above: 9, every: [4, 1.2], bent: [12, 0.7], step: 1 }],
};
export const MANTIS = {
  outline: 0x0c120a, colors: { coat: [0x12200e, 0x264018, 0x416a24, 0x6a9a38, 0xa4cc60, 0xdcf0a4] },
  body: { u: -5, v: 12, ru: 9.5, rv: 2.9, across: 0.7, tilt: 0.12 }, head: { u: 15.5, v: 13, ru: 2.7, rv: 2.3, across: 1.5 }, eyes: { u: 0.7, v: 0.8, spread: 2.6, w: 1, h: 2, color: 0xf8f0c0 },
  limbs: [
    { kind: 'leg', at: [6.4, 1.4, 1.4], len: [8.5, 10], bend: 1, home: 5, splay: 4, r: [1.1, 0.85, 0.55] },
    { kind: 'leg', at: [3.6, 0.6, 1.4], len: [8.5, 10], bend: -1, home: -6, splay: 4, r: [1.1, 0.85, 0.55] },
    { kind: 'arm', at: [12, 7.4, 1.5], len: [6.6, 6.6], bend: -1, r: [1.2, 1.6, 0.7] },
  ],
  hands: [13.4, 22.4, 14.6, 21.2],
  gait: { table: 'walk', stance: 0.7, halfStride: 2.6, lift: 2, bob: 0 },
  parts: { chest: { layer: 'body' }, feeler: { layer: 'head', flat: true, seam: false } },
  shapes: [{ part: 'chest', on: ['body', 'head'], line: [[7.4, 0.8], [-1.6, -1.8]], r: [1.9, 1.5] }, { part: 'feeler', on: 'head', side: 'fore', pair: true, line: [[1, 1.8, 0.8], [[5.8, 4.2], 7, 2.6]], r: 0 }],
  marks: [{ on: 'body', above: 13.4, step: 1 }],
};
export const LOADER = {
  outline: 0x0e0c12,
  colors: {
    coat: [0x2a1608, 0x54300e, 0x865016, 0xb87822, 0xe0a23a, 0xf4ca6c, 0xfdeeb4], legs: [0x14161c, 0x262a34, 0x3e4552, 0x5c6674, 0x828e9c, 0xb2bec8], trim: [0x241c18, 0x4a3c34, 0x7a6858, 0xae9c86, 0xdccfb8],
  },
  body: { v: 27, ru: 9, rv: 8, across: 1.2, finish: 'metal', base: 3 }, head: { ramp: 'legs', u: 8, v: 1.5, ru: 4.6, rv: 4.4, across: 1.25, finish: 'metal', base: 2 },
  eyes: { u: 2.6, v: 0.8, spread: 0, w: 3, h: 2, color: 0xffd27a, glint: 0xfffbe6, emis: 110 },
  limbs: [
    { kind: 'leg', at: [-2, -5, 7], len: [11, 12.5], bend: -1, r: [2.8, 1.7, 1.5], foot: [7, 1.6, 7], caps: true },
    { kind: 'arm', at: [5, -4, 7.5], len: [6, 6], bend: -1, r: [1.9, 1.5, 1.2], hand: 2, extend: 14, finish: 'metal', caps: true },
  ],
  hands: [17, 19, 18, 18],
  gait: { table: 'biped', stance: 0.62, halfStride: 5, lift: 3, bob: 1 },
  parts: { pipe: { ramp: 'legs', layer: 'back', finish: 'metal' }, band: { ramp: 'trim', layer: 'body', finish: 'metal' } },
  shapes: [{ part: 'pipe', line: [[-6, 5, -4], [-7.5, 12, -4], [-9, 13.4, -4]], r: 1.3 }, { part: 'band', line: [[-4.5, 7.6], [4.5, 7.2]], r: 1.2 }],
  marks: [{ on: 'body', below: 22.5, step: -1 }],
};
