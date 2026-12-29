// @ts-check
// rows/beating — three unlike rows for hoods (engine/body/beating.js): of glass, that beats and trails its strands; of cloth between ribs; of bronze, standing still.
//
//   createBody({ built: beating(), row: JELLYFISH, size: 28 })                                   // px across, open
//   createBody({ built: beating(), row: [PARACHUTE, { ribs: 6, under: 0.12, lip: 1 }], size: 56 })                         // your numbers laid over it
//
// A ROW: the hood in shares of half its width, its colors, its strands and its stroke. Every field: ref.mjs api anim/swim rigBeating. No code reads these names.
//
// WRITE YOUR OWN, in this order, from a picture taken from the side: how high the dome is against its width, and how square its shoulders are (bell, dome) ·
// what comes under its widest place, and whether that narrows or flares (skirt, open) · whether you look into it (under) · its lower edge: level, in lappets,
// in arches between points (hem, lip) · what divides it: ribs, gores, a painted band (ribs, pattern) · then what streams from it and how it beats (threads,
// ribbons, hz).
//   Standing still: an umbrella, a balloon (open 0.25, skirt 1), a toadstool, a lampshade, a dome on a roof. What hangs from it: joint('hem', i).

// ---- beating: a comb jelly, a hovering lantern, a ghost start from the first; an umbrella, a tent, a balloon from the second; a cap, a lampshade from the third
export const JELLYFISH = {
  colors: { coat: [0x18142e, 0x2c2450, 0x4a3c80, 0x7060b0, 0xa094dc, 0xd8d0fa] },
  hem: [5, 0.09], lip: 1, pattern: 'glass', hz: 0.38,
  threads: { n: [4, 6, 8], long: 3 }, ribbons: { n: [1, 3, 3], long: 2.2 }, glow: { emis: 56 }, mat: { transl: 0.5 },
};
export const PARACHUTE = {
  colors: { coat: [0x3a0e0a, 0x6a1d0e, 0x9e3815, 0xcb5f24, 0xea8f44, 0xf9c078, 0xfce8c0] },
  bell: 0.7, dome: 2.2, skirt: 0.1, open: 1, hem: [8, -0.08], ribs: 8, pattern: [-1, 2],
};
export const BELL = {
  colors: { coat: [0x4a4230, 0x7b7154, 0xaba27c, 0xd6cfa8, 0xf4f0d4] },
  bell: 0.9, dome: 2.6, skirt: 1.1, open: 1.45, under: 0.16, lip: 3,
};
