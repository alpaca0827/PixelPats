// @ts-check
// medium/shared — what the ways of medium.js have in common: options that come as a group, a glow of its own, and the names of what every way hands
// out. A page does not import it; a way of your own does.

/** @typedef {import('../live/core.js').LiveKit} LiveKit @typedef {import('../live/core.js').LiveCtx} LiveCtx */
/**
 * What createMedium hands to a way beside its own options: those common to all, and the frame's Scale.
 * @typedef {{ S: import('../core/scale.js').Scale, seed?: number, colors?: number[], mat?: any, glow?: any, ramp?: string | null, lit?: boolean, splash?: any,
 *   pace?: number, hz?: number, z?: number, front?: boolean, plane?: import('../live/core.js').PlaneOpts | import('../live/core.js').Plane | null }} Common
 * What a way gives back: a kit that is a ground, a push and a place that is touched (core/plugs.js).
 * @typedef {LiveKit & import('../core/plugs.js').Touched & { surfaceY: (x: number, y?: number) => number, solidAt: (x: number, y: number) => boolean,
 *   at: (x: number, y: number, out: any) => void, vel: (x: number, y: number, out: any) => void, touch: (x: number, y: number, v: number, w?: number) => boolean } & Record<string, any>} Medium
 * How a way is told to createMedium: its function, the common options it has a use for, and the lengths a row's numbers follow the frame by ('sky.patch'), and
 * the px of its marks (core/scale.js, scaleTable).
 * @typedef {((h: any, q: Common) => any) & { way: string, uses: string, lengths: string[], specks?: string[] }} Way
 */

export const TAU = Math.PI * 2;
export const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => (v < a ? a : v > b ? b : v);
/** a group of options that may also be given as true: the group, else null @param {any} q @returns {any} */
export const knobs = (q) => (q === true ? {} : q && typeof q === 'object' ? q : null);
/**
 * A glow: a number (every step alike), a list from the darkest step to the lightest, or a group with `emis` so and what else the way knows (gi, lamps, light).
 * @param {any} g @param {(o: any) => void} check what the way takes in the group (core/options.js) @returns {{ emis: [number, number] | null } & Record<string, any>}
 */
export function glowOf(g, check) {
  const q = typeof g === 'number' || Array.isArray(g) || ArrayBuffer.isView(g) ? { emis: g } : g ?? {}, e = q.emis;
  check(q);
  return { ...q, emis: typeof e === 'number' ? [e, e] : e ? [e[0], e[e.length - 1]] : null };
}
