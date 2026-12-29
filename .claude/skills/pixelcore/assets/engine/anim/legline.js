// @ts-check
// anim/legline — A LINE FOR THIN LEGS that stands off the ground they are seen on. A leg of 2 or 3 px is nearly all outline, so its line is what one reads: dark
// ink on a pale path, a pale line on dark planks. The bodies of createBody take it by the option legsOn (a colour: the tone behind the legs).

import { colorDistance } from './readable.js';

/**
 * The line a thin limb is drawn with, chosen against the tone it is seen on: the ink `outline` while that stands at
 * least `min` (colorDistance) off `ground`; else `light` (a limb ramp's lightest step) lifted toward white until it
 * does; and where white itself is nearer than `min` (a pale ground under a pale ink), the outline taken down toward
 * black until it does. A 2–3 px leg is nearly all outline, so its line is what reads: dark ink on a pale path, a pale
 * line on dark planks. One of the two ends always stands 0.5 off, so with `min` up to 0.5 the line stands `min` off;
 * with a larger `min` that neither reaches it is the farthest of the three. It is never nearer the ground than the
 * outline it replaces.
 * @param {number} ground 0xRRGGBB the tone behind the legs @param {number} outline @param {number} light @param {number} [min] default 0.3
 */
export function lineAgainst(ground, outline, light, min = 0.3) {
  const d0 = colorDistance(outline, ground);
  if (d0 >= min) return outline;
  let r = (light >> 16) & 255, g = (light >> 8) & 255, b = light & 255, c = light;
  for (let k = 0; k < 16 && colorDistance(c, ground) < min; k++) {  // (16 steps end on white)
    r += (255 - r) * 0.25 + 1; g += (255 - g) * 0.25 + 1; b += (255 - b) * 0.25 + 1;
    c = (Math.min(255, r | 0) << 16) | (Math.min(255, g | 0) << 8) | Math.min(255, b | 0);
  }
  const dl = colorDistance(c, ground);
  if (dl >= min) return c;
  // lifting did not get there (white is under `min` off this ground): the other end, from the ink down
  let d = outline;
  r = (outline >> 16) & 255; g = (outline >> 8) & 255; b = outline & 255;
  for (let k = 0; k < 16 && colorDistance(d, ground) < min; k++) {  // (16 steps end on black)
    r -= r * 0.25 + 1; g -= g * 0.25 + 1; b -= b * 0.25 + 1;
    d = (Math.max(0, r | 0) << 16) | (Math.max(0, g | 0) << 8) | Math.max(0, b | 0);
  }
  const dd = colorDistance(d, ground);
  if (dd >= min) return d;
  return dd >= dl ? (dd > d0 ? d : outline) : dl > d0 ? c : outline;
}

/**
 * Give the silhouette line of the parts marked in `ap` (per part id) the colour key `key`, then list the figure
 * again. Called after fig.finish(); the cells keep their part, so a part mask now holds the line it reads by.
 * @param {import('./figure.js').Figure} fig @param {Uint8Array} ap @param {number} key @param {Uint8Array} order
 */
export function apartLine(fig, ap, key, order) {
  const G = fig.G, bb = G.bb, W = G.w, tone = G.tone, part = G.part;
  if (bb[2] < bb[0]) return;
  for (let y = bb[1]; y <= bb[3]; y++) for (let i = y * W + bb[0], e = y * W + bb[2]; i <= e; i++) if (tone[i] === 1 && ap[part[i]]) tone[i] = key;
  G.emit(1, order);
}
