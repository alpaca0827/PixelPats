// @ts-check
// live/stack — a PROP THAT TURNS IN DEPTH: a solid from bakeStack (paint/stack.js) living in a baked layer, turned by
// angle. It is createPart (live/painted.js) with the solid's own steps in place of a turned bitmap, so everything a
// part does works here: it moves in whole px, changes step only when the angle has moved well into the next one,
// follows a wind field or a motion with a spring, carries other kits and hangs from a parent. The look is yours: `at: (x, y, z) => tone` is any
// solid you can say, in your ramp.
//
//   const ship = bakeStack({ w: 40, d: 16, h: 14, ramp: HULL, steps: 32, at: hull });
//   const kit = life.add(createStackProp({ stack: ship, layer: buffers.play, name: 'play', x: 200, y: 140, yaw: 30 }));
//   kit.turnTo(75);                       // degrees, + = clockwise seen from above; the drawn step is the nearest
//   kit.follow((t) => 360 * t / 6.4);     // in a loop of 6.4 s: a steady turn. In a game add to turnTo() each tick
//                                         // instead (there follow() is a spring, and swings in)
//   kit.moveTo(x, y);                     // the px under the pivot (the middle of its footprint by default)
//
// POSES. `stack` may be a list of solids, one per pose or state, that all turn: a body at rest, stepping, in the air; a
// chest shut and open. `state` picks: a number, a function of scene time, or anything with value(t); kit.show(i) by hand.
//   const hare = createStackProp({ stack: [SIT, STRETCH, LEAP], layer, name, x, y });   // each a bakeStack, the same `steps` and `pitch`
//   hare.show(2); hare.turnTo(heading);
//
//   const gun = life.add(createStackProp({ stack: TURRET, layer, name, parent: kit, at: [6, 0, 8] }));   // sits on the deck, turns with the ship
//   kit.point(18, 0, out, 10);            // where the px 18 ahead of the pivot and 10 up is drawn at this step
//   life.attach(lamp, kit);               // a kit rides `tip`: [dx, dy, dz] from the pivot (default: the top of its axis)
//
// Options: stack (bakeStack's result, or a list), state, layer and name (the baked layer it lives in, as createPainted), x, y
// (where the pivot stands), yaw (the angle it starts at, degrees: 0), z (depth: the stack's), tilt (px it may rock by a shear:
// kit.tiltTo(slope); a boat on waves), tip, parent, at: [dx, dy, dz], inherit (false: a child keeps its own angle),
// react, mode, plane, pad: all as createPart (live/painted.js), where `turnTo`, `follow`, `point` and `tip` are
// described. A layer nothing else is painted on needs `keep: true` in bakeScene, or it is left out of the frame. For a steady turn take `steps` from loopAngles(secondsPerTurn, { fps, near: 32 }) so every step is held
// the same number of frames.
//
// LIGHT. The px carry the solid's normals, so sun, lamps and global light shade each step as a round body: a lamp on
// its left lights its left side at every angle. With occ OCC_CAST (bakeStack) it also throws a sun shadow and blocks
// lamps; its own px then dim with their depth in the body, away from the lamp.
// On a background plane (`plane`) turn it by time or by hand, never by the camera: background light must stay rigid.

import { takes } from '../core/options.js';
import { createPart } from './painted.js';

const OPTIONS = takes('createStackProp', 'stack state layer name x y yaw z tilt tip parent at inherit mode:z|over|under react pad plane unit');

/**
 * A solid from bakeStack, or a list of them, as a LiveKit that turns in depth (see the head of this file).
 * @param {{ stack: import('../paint/stack.js').Stack | import('../paint/stack.js').Stack[], state?: import('./painted.js').StateLike, layer: any, name?: string, x?: number, y?: number, yaw?: number,
 *   z?: number, tilt?: number, tip?: ArrayLike<number>, parent?: any, at?: ArrayLike<number>, inherit?: boolean,
 *   mode?: 'z'|'over'|'under', react?: number, pad?: number, plane?: any }} o
 * @returns {import('./core.js').LiveKit & Record<string, any>}
 */
export function createStackProp(o) {
  OPTIONS(o);
  const s = o && o.stack, list = Array.isArray(s) ? s : [s];
  if (!list.length || list.some((q) => !q || typeof q.artAt !== 'function' || !(q.steps > 0))) throw new Error('createStackProp: `stack` must be the result of bakeStack (paint/stack.js), or a list of them, one per pose');
  const { stack, yaw, ...rest } = o;
  const kit = createPart(/** @type {any} */ ({ ...rest, art: stack, angle: yaw ?? 0 }));
  kit.kind = 'stack';
  return kit;
}
