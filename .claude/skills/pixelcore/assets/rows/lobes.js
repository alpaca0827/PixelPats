// @ts-check
// rows/lobes — three unlike rows for createLobes and paintLobes (engine/lobes.js): one that rises from a point, one that rolls on, one that stands.
//
//   createLobes({ moves: rise({ from: [420, 130] }), row: WOODSMOKE, colors: [LIT, BODY, SHADE] })
//   createLobes({ moves: roll({ layer, strings: oncoming({ from: 0, to: 640, foot: 250, top: 60 }) }), row: SANDWALL, colors: SAND, sun: env.sun })
//   paintLobes(layer, { laid: heaped(), row: FAIR, box: [0, 10, layer.w, 100], colors: [LIT, SHADE], sun: env.sun })
//
// A ROW: edge, inside, foot, wind · moves, or laid for a painted one: options of its way, look: options of its look. Lengths are px of a 360 px side and follow the
// frame; what you give beside the row wins. No colours: they are yours. No code reads these names.
//
// WRITE YOUR OWN, in this order: what is it made of: wet and hot opens and is calm, dry and heavy is torn, on a skirt, and shows its lit third, oily shows its rims
// (edge, inside, foot) · how large is a lump against the whole: a fifth to a third, few of them large (size, puffs) · how far does it get before it is gone, and in
// how many seconds: a breath 1, a chimney 3, a front rolls over once in 8 to 12 (len, speed, every) · does it come whole or in beats (beats) · what carries it: what
// is light goes with the wind, what is heavy hardly (wind, drift).

// ---- rise
export const WOODSMOKE = { edge: 'strands', inside: 'third', wind: 1.0185, moves: { len: 54, speed: 16.875, size: [2, 3, 5, 6], sway: 3, grow: 0.62 } };

// ---- roll
export const SANDWALL = { edge: 'torn', inside: 'third', foot: 'skirt', moves: { every: 12, turns: 2, hz: 8, puffs: 11, small: 7, crease: 0.8, fold: 0.2, silver: 0.3 } };

// ---- heaped
export const FAIR = { laid: { cover: 0.36, size: [0.5, 1.5], rows: 1, wisps: 0.7, puff: 4 } };
