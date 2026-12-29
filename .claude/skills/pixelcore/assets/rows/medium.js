// @ts-check
// rows/medium — three unlike rows for createMedium (engine/medium.js): a still one looked into, one that breaks, one that hardly flows.
//
//   createMedium({ way: above({ area, bed: { colors: PEBBLES } }), row: POND, colors: TEAL })
//   createMedium({ way: slant({ layer, view, foam: { colors: FOAM } }), row: STORM, colors: SEA })
//   createMedium({ way: bed({ layer, path }), row: { way: { ...HONEY.way, speed: 20 } }, colors: SYRUP })
//
// A ROW: way: options of its way, group by group · pace, hz and what else createMedium takes. Lengths are px of a 360 px side and follow the frame. No
// colours: they are yours. No code reads these names.
//
// WRITE YOUR OWN, in this order: how does the eye meet it (the way) · how deep is it, against what stands in it (depth, clear) · how rough: how high the
// longest wave is against that, and how far from crest to crest, ten to twenty times as much (swell, chop, streaks) · how fast: a wave four times as long
// takes twice as long, thick stuff creeps (speed, pace) · what it shows of what is over it (sky, mirror, lamps) · where it is torn (foam, rolls).

// ---- above
export const POND = { way: { depth: 20, clear: 14, bank: { run: 44, curve: true, ragged: 2.5, wet: 3 }, bed: { pattern: { kind: 'clumps', cell: [9, 6] }, uneven: 0.6 }, net: { alpha: 0.3, grain: 0.55 }, sky: { cover: 0.1 } } };

// ---- slant
export const STORM = { way: { swell: { high: 32, len: 250 }, chop: { high: 12, len: 66, spread: 38 }, foam: { caps: 0.95 }, tones: { patches: 1 } } };

// ---- bed
export const HONEY = { way: { speed: 11, bank: { slow: 1, round: 0.45 }, streaks: { amp: 1.5, len: 9, lane: 20, even: 0.75, bow: 7 } } };
