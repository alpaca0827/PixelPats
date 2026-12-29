// @ts-check
// lib/seam — is the step over a loop's seam one more step of the motion?
//
// The frame at t = T equal to the frame at t = 0 does not say so: a page that reads its clock modulo T passes that whatever it
// draws. A pan whose copied stretch lost its materials passed it, and so does a snowfall that jumps with the camera. And the number
// of px that change says little in a pan, where a third of them change in every step.
//
// So each step is asked another question: how many px hold a colour that stood NOWHERE NEAR them the frame before, or had one that
// is gone from their surroundings the frame after (`strangers`)? What moves, turns or scrolls brings its colours along, a held step
// included; what jumps, appears or is lit another way does not. The camera's travel is taken out: near means within `reach` px of any
// place a plane could have moved from. A seam with clearly more strangers than every step inside the clip is a jump.
//
// What it does not see: a jump of `reach` px or less, a mark whose colours stand all round it (one star among many), and frames
// without a palette, where every px is a stranger. A thing that starts at t = 0 on purpose (a flash) is a jump too.

/** reach: px a thing may go in a frame, over the camera's travel · by: times the largest step inside · floor: share of the frame it must exceed that step by */
export const SEAM = Object.freeze({ reach: 4, by: 1.5, floor: 0.0002 });

/**
 * The px of two frames that have no counterpart near them in the other one.
 * @param {{ width: number, height: number, data: Uint8Array | Uint8ClampedArray }} a the frame before @param {{ width: number, height: number, data: Uint8Array | Uint8ClampedArray }} b the frame after, RGBA8
 * @param {number} dx the camera's move between them, whole px: a plane moves by none to 1.5 times this @param {number} dy
 * @param {{ reach?: number, mark?: Uint8Array | null }} [o] mark: one byte per px, set to 1 where one is found (in place b, or in place a where it is gone)
 * @returns {number}
 */
export function strangers(a, b, dx, dy, o = {}) {
  const W = b.width, H = b.height, R = o.reach ?? SEAM.reach, mark = o.mark ?? null, moved = dx !== 0 || dy !== 0;
  const words = (/** @type {any} */ f) => (f.data.byteOffset % 4 === 0 ? new Uint32Array(f.data.buffer, f.data.byteOffset, W * H) : new Uint32Array(Uint8Array.from(f.data).buffer));
  const A = words(a), B = words(b);
  let n = 0;
  const pass = (/** @type {Uint32Array} */ P, /** @type {Uint32Array} */ Q, /** @type {number} */ mx, /** @type {number} */ my) => {
    const x0 = Math.floor(Math.min(0, 1.5 * mx)) - R, x1 = Math.ceil(Math.max(0, 1.5 * mx)) + R, y0 = Math.floor(Math.min(0, 1.5 * my)) - R, y1 = Math.ceil(Math.max(0, 1.5 * my)) + R;
    for (let y = 0; y < H; y++) for (let x = 0, i = y * W; x < W; x++, i++) {
      const c = Q[i];
      if (P[i] === c) continue;
      const u0 = x + x0, u1 = x + x1, v0 = y + y0, v1 = y + y1;
      if (moved && (u0 < 0 || u1 >= W || v0 < 0 || v1 >= H)) continue;        // it may have been outside the view
      let found = false;
      for (let v = v0 < 0 ? 0 : v0, vn = v1 < H ? v1 : H - 1; v <= vn && !found; v++) {
        for (let u = v * W + (u0 < 0 ? 0 : u0), un = v * W + (u1 < W ? u1 : W - 1); u <= un; u++) if (P[u] === c) { found = true; break; }
      }
      if (!found) { n++; if (mark) mark[i] = 1; }
    }
  };
  pass(A, B, dx, dy);
  pass(B, A, -dx, -dy);
  return n;
}

/**
 * Whether the seam is a jump: the strangers of the step over it against those of every step inside the clip.
 * @param {number} seam @param {ArrayLike<number>} steps @param {number} px of the frame
 * @returns {{ jump: boolean, seam: number, mean: number, max: number }}
 */
export function seamJump(seam, steps, px) {
  let sum = 0, max = 0;
  for (let i = 0; i < steps.length; i++) { sum += steps[i]; if (steps[i] > max) max = steps[i]; }
  return { jump: steps.length > 0 && seam > max * SEAM.by && seam - max > px * SEAM.floor, seam, mean: steps.length ? sum / steps.length : 0, max };
}
