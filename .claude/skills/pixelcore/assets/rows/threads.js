// @ts-check
// rows/threads — three unlike rows for createThreads (engine/threads.js): one that stands, one that is strung, one that swings.
//
//   createThreads({ held: standing({ edge: [0, 304, 640] }), row: REEDS, colors: STRAW })
//   createThreads({ held: strung({ from, to }), row: { ...BULBS, loads: { ...BULBS.loads, every: 20 } }, colors: HEMP })
//
// A ROW: gain (how far it sways) and what else createThreads takes · held: options of its way · loads: what rides on it. Lengths are px of a
// 360 px side and follow the frame. No colours: they are yours. No code reads these names.
//
// WRITE YOUR OWN, in this order: how long is it, against the thing beside it (len, high) · how dense (gap, density) · how soft: grass takes a
// push and stands again in half a second (stiff 65), a reed in one (48) · how far it sways: a chain .5, a rope .7, a ribbon 1.6 (gain) · what one
// sees at its end (head, headW, loads).

// ---- standing
export const REEDS = { held: { high: 16, gap: 6, stiff: 48, damp: 5, head: 3 } };

// ---- strung
export const BULBS = { loads: { every: 14, mark: 'block', len: 2, emissive: 120 } };

// ---- swung
// a shape is rows of [x, y, w, h (shares of the box), tone 0..1, 1 = glass]
export const LANTERN = { held: { link: 'chain' }, loads: { w: 6, h: 8, shape: [[0.17, 0, 0.66, 0.15, 0.1], [0, 0.13, 1, 0.74, 0.3], [0.17, 0.25, 0.66, 0.5, 1, 1], [0.17, 0.87, 0.66, 0.13, 0.1]] } };
