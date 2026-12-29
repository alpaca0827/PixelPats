// @ts-check
// rows/onTwo — three unlike rows for bodies on two legs (engine/body/onTwo.js, drawn 'solid'): broad, in boots and an apron, with a beard; slight, with a knot of hair and a skirt
// that shows the legs; tall in a robe to the floor that hides them, a hood over the head.
//
//   createBody({ built: onTwo(), row: SMITH, size: 40 })                                          // px it stands tall
//   createBody({ built: onTwo(), row: [DANCER, { colors: { skirt: TEAL }, skirtHem: 0.12 }], size: 112 })                   // your numbers laid over it
//
// A ROW: how somebody is built and dressed, in shares of the height, and the colors. Every field: ref.mjs api anim/biped, over 80 px anim/biped-large and anim/biped-head. No code
// reads these names.
//
// WRITE YOUR OWN, in this order: how large the head is against the whole (head: a grown-up 0.175, a child 0.24 to 0.28) and how broad the shoulders are (build) · the outline of
// what is worn, which tells people apart at 20 px where no face does: where the top ends (hem), what falls from the waist or the shoulders (skirtHem, drape), what stands on the
// head (hat and brim, hood, hairLen) · how much of the arm and the leg shows (sleeve, pants, boots) · then the colors: the value of the top against the legs and against the
// wall behind comes first; the skin is the lightest or the darkest of them, or the hands are lost.
//   Over 80 px: the cut of the hair (hairCut), a beard, a collar, buttons, a belt; belly, bust, muscle; the skull (face: nose, jaw, brow, age).
//   null takes a part away: { drape: null }.

// ---- onTwo: a cook, a farmer, a sailor, a boxer start from the first; a child, a runner, a waitress from the second; a monk, a wizard, a shepherd, a ghost from the third
export const SMITH = {
  build: 1.16, hem: 0.42, sleeve: 0.5, roll: true, overSpan: [0.72, 0.2], belt: true, boots: 0.1, beard: 0.45, belly: 0.25, muscle: 0.8, face: { nose: 1.2, brow: 1.2, thick: true },
  colors: {
    skin: [0x4a2420, 0x7e4434, 0xb46e4c, 0xdc9c6e, 0xf4c89a],
    top: [0x33333c, 0x5a5a62, 0x8a8884, 0xb9b4a6, 0xded8c4],
    legs: [0x1c1a24, 0x2e2c3a, 0x444252, 0x5e5c6c, 0x7c7a88],
    shoes: [0x1a1012, 0x2c1a18, 0x442820, 0x5e3a2a, 0x7c5238],
    hair: [0x160e0e, 0x2a1a16, 0x44281e, 0x603a28],
    over: [0x2a1614, 0x4c2a1e, 0x74432a, 0x9c623a, 0xc08a56],
  },
};
export const DANCER = {
  build: 0.86, hem: 0.5, sleeve: 0.3, skirtHem: 0.2, bust: 0.4, muscle: 0.2, folds: 1, hairCut: { line: [0.3, 0.29, 0.62], grow: [0.04, 0.045, 0.03], knot: [-0.5, 0.3, 0.17] }, face: { nose: 0.9, lash: true },
  colors: {
    skin: [0x3a1e1a, 0x6a3a2c, 0x9a6044, 0xc48a62, 0xe6b488],
    legs: [0x3a1e1a, 0x6a3a2c, 0x9a6044, 0xc48a62, 0xe6b488],
    top: [0x2c1230, 0x541c44, 0x882c54, 0xbc4860, 0xe47c78],
    skirt: [0x3a1424, 0x6c2232, 0xa4383e, 0xd86450, 0xf49c70],
    shoes: [0x1a1018, 0x34202c, 0x543444, 0x7a5060],
    hair: [0x120c12, 0x221620, 0x382430, 0x523644],
  },
};
export const MONK = {
  head: 0.17, hem: 0.1, sleeve: 'long', folds: 3, belt: true, drape: { ramp: 'robe', length: 'floor', hood: 'up', sleeves: true, open: 0 }, face: { age: 0.7, nose: 1.25 },
  colors: {
    skin: [0x4c2c24, 0x80503c, 0xb47c58, 0xdaa87c, 0xf2d0a4],
    top: [0x241c1c, 0x3c302c, 0x5a4a40, 0x7c6a58, 0xa08c72],
    legs: [0x1e181a, 0x342a2a, 0x4e4240, 0x6c5e58],
    shoes: [0x1c1412, 0x34261e, 0x523e2e, 0x745a42],
    robe: [0x2a1c18, 0x483026, 0x6c4a36, 0x94694a, 0xbc9064],
  },
};
