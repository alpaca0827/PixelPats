// @ts-check
// rows/matter — a set of colours for the materials of createMatter (engine/fxkit/matter.js), to begin with. The engine holds none: without `colors` all is grey.
//
//   createMatter({ x, y, w, h, colors: { ...MATTER_COLORS, sand: DUNE } })      // yours laid over it; give buildPalette the ones you keep
//
// Dark to light; gases thin to thick. Fire takes lava's. With a stone of your own give a gravel too: here it has its own ramp. No code reads this name.

// ---- createMatter
export const MATTER_COLORS = {
  stone: [0x26262e, 0x3c3c46, 0x54545e, 0x70707a], gravel: [0x34343c, 0x4c4c56, 0x686872, 0x8a8a92], sand: [0x7e5c34, 0x9c7642, 0xb48c50, 0xdcbc7c],
  water: [0x0c2040, 0x16406c, 0x20609c, 0x3c94c0, 0x7cc8e0, 0xd8f4f4], oil: [0x120e0e, 0x201816, 0x382a22, 0x5c4a38], lava: [0x2a0a0a, 0x5c1410, 0x9c2a10, 0xd85a14, 0xf08020, 0xfcb040, 0xfcd868, 0xfff4c0],
  steam: [0x7e8a98, 0xb4c0c8, 0xe0e8e8], smoke: [0x4e4a50, 0x3a363c, 0x2a272c], ice: [0x5a8cb0, 0x8cbcd8, 0xbce0ee, 0xeefafc], wood: [0x2e1a10, 0x4a2c18, 0x6a4222, 0x8c5e30],
  ash: [0x4a4648, 0x6c686a, 0x908c8c, 0xb8b4b0], acid: [0x1c4a10, 0x3c8a14, 0x7cc81c, 0xc8f050, 0xf4ffb0], gunpowder: [0x1c1c22, 0x2a2a32, 0x3c3c46, 0x54545e], plant: [0x1c3a18, 0x2e5c22, 0x4a842c, 0x7cb43c, 0xb4dc64],
};
