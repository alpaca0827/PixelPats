// @ts-check
// phys/topdown — TOP-DOWN PLAY on mover.js: a controller that walks eight ways on whole px at one speed, and what such a
// scene needs round it: the view of a figure that faces one of eight ways (yawOf), actors drawn in the order they stand
// (createYSort), a check for tiles that only mean something from the side (lintTopdown), one step of an autopilot
// (steerTo).
//
//   const map = createTilemap(parseGrid(rows, { ',': [TILE.EMPTY, 2] }), { pit: false });       // closed below as well
//   const world = createMoverWorld(map), ctl = createTopdown(world, { body: { x: 120, y: 88 } });
//   const hero = createHero({ H: 28, skin, top, outline, z: Z.ACTOR, shadow: 'full' });        // the side-view hero, as it is
//   const cam = createCamera({ mode: 'free' }), order = createYSort();
//   // each fixed tick:  world.update(dt); ctl.update(dt, app.input); hero.update(dt, ctl.anim); cam.update(dt, ctl.body);
//   // in render:        order.draw(r, actors);         // [hero, guard, pillar, …]: each has y (its feet) and draw(r)
//
// THE BODY is the FOOTPRINT on the floor (8 × 6 px), not the picture: a figure 28 px tall stands on its bottom edge and
// covers the wall behind it. Walls are the grid's SOLID tiles; floor is EMPTY with a material id (its sound, its paint).
//
// createTopdown(world, { body, feel, facing8, onEvent, lint })
//   body     { x, y, w, h }: top-left px of the footprint; w, h default to BODY_W, BODY_H
//   feel     changes to TOPDOWN_FEEL: RUN_MAX 90 px/s · RUN_ACCEL 900, RUN_DECEL 1200, RUN_TURN 1800 px/s² · BODY_W 8, BODY_H 6,
//            END_MARGIN 4, CORNER_CORRECTION 6 px · DIAG 'normalize' or 'axis' (RUN_MAX on each axis) · FACE_HOLD .07 s ·
//            TURN_RATE 24 rad/s · SLANT 1 (.5 on a 2:1 isometric floor). What each does: `api TOPDOWN_FEEL`. An unknown key throws. Keys it shares with
//            PLATFORMER_FEEL mean the same, so scaleFeel(TOPDOWN_FEEL, view) scales them
//   facing8  the way it looks at the start (default 2: down, toward the viewer)
//   onEvent  (type, e): 'water' { on, x, y, speed }, one object used again, when the feet enter or leave water tiles or world.addWater boxes
//   lint     false: no console warning for side-view tiles (default true, once per tilemap)
// It reads left right up down (axisX / axisY), or the analog stick (stickX / stickY: half way = half speed) while that is
// off centre: createInput({ preset: 'topdown' }), createVirtualInput, anything with those methods.
//
// WHOLE PX, ONE SPEED. The body sits on whole px and keeps the rest of each move. A diagonal covers the same px per second
// as a straight line (DIAG), and on an exact diagonal both axes step on the same tick: a clean 45° line, no staircase.
// Along a wall only the free axis counts, so sliding along it runs at full speed.
// HELD STRAIGHT AGAINST A WALL it stops: speed 0, state 'idle', and anim.push counts the seconds (for a block that gives
// way after 0.3 s). With an opening within CORNER_CORRECTION px beside it, it walks round the corner into it.
//
// ctl.anim (read it, never write it):  state 'idle' | 'walk' | 'act' · x, y the feet (middle of the footprint's bottom
//   edge) · vx, vy, speed px/s · facing8 0 right, then clockwise as on screen: 1 down-right, 2 down … 7 up-right
//   (facing8 · π/4 is the `dir` of a light) · facing −1 | 1, the side it faced last · yaw the view for a body plan, eased
//   through the views between (TURN_RATE) · push s · act 0..1 · grounded true · tick. createHero reads speed and yaw.
// ctl.aim  radians on the screen axes (a pointer, a second stick): it faces that way whatever way it walks. NaN (default): off
// ctl.act(seconds, move)  state 'act' for that long: the facing holds, the body moves at `move` × RUN_MAX (0: it stands at once)
// ctl.place(x, y, facing8)  put it down there, at rest. ctl.vx, ctl.vy may be set (a knock-back): it eases back from them
// ctl.body  the mover Actor: groundMat = the material under the feet, inWater. Solids push it and never carry it
//
// DRAW ORDER. createYSort().draw(r, actors) puts every actor at ONE depth (Z.ACTOR), all its parts included, and draws
// them by the row they stand on: at equal depth the later draw wins, so who stands lower on the screen is in front. Do
// not sort by z: z also sets how far a shadow falls. Things that stand still but are walked behind AND in front of (a
// pillar) go in the same list. Baked px an actor only walks UNDER (a lintel, a tree crown) are baked at Z.FRONT.
//
// LIGHT. Bake wall TOPS with occ 255: they throw a torch's shadows and keep it out of the next room. Wall FACES and floor
// get occ 0, faces a normal toward the viewer (ny .5), floor none.
//
// LIMITS. One floor height: no jump, no stairs; a pit is a HAZARD tile your game reads with map.hazardAt. createPilot
// drives the platformer only. End the map in wall at the top: on open floor there the frame cuts the figure's head off.
//
// Deterministic; update(), sort() and steerTo() allocate nothing (sort() only for a list longer than any before).

import { TILE } from '../world/grid.js';
import { angleDelta } from '../core/math.js';
import { takes } from '../core/options.js';
import { Z, zToByte } from '../gfx/depth.js';

const STEP8 = Math.PI / 4;

/**
 * @typedef {Object} TopdownFeel
 * @property {number} BODY_W             px, the footprint: 1 tile wide, so the body fits a 1-tile gap (8)
 * @property {number} BODY_H             px (6)
 * @property {number} END_MARGIN         px it keeps from a closed end of the world, on all four sides (4)
 * @property {number} RUN_MAX            px/s, top speed (90): 1.5 px a tick straight, just over 1 px a tick on both axes of a
 *                                       diagonal, so both run evenly
 * @property {number} RUN_ACCEL          px/s² (900): full speed in 6 ticks
 * @property {number} RUN_DECEL          px/s² (1200): it stops in 5 ticks and about 3 px
 * @property {number} RUN_TURN           px/s² while the input opposes the motion (1800)
 * @property {number} CORNER_CORRECTION  px beside the body in which an opening counts when it walks straight at a wall (6; 0 = off)
 * @property {'normalize' | 'axis'} DIAG 'normalize' one speed in every direction · 'axis' RUN_MAX on each axis: a diagonal is
 *                                       1.41 × faster
 * @property {number} FACE_HOLD          s one key of a diagonal must be held alone before the facing leaves the diagonal (0.07):
 *                                       two keys never come up on the same tick, so without it nobody stops facing a diagonal
 * @property {number} TURN_RATE          rad/s at which anim.yaw follows the facing (24: a quarter turn in 4 ticks)
 * @property {number} SLANT              px of height on the screen per px of the floor's depth (1: seen from straight above).
 *                                       0.5 is a 2:1 isometric floor: two keys together walk along the edges of its tiles,
 *                                       up and down take half the px, and anim.speed stays the speed over the floor
 */

/** Feel of createTopdown. Read every tick (except the body size), so Object.assign(ctl.feel, {…}) is ice, mud or a haste
 *  potion. @type {Readonly<TopdownFeel>} */
export const TOPDOWN_FEEL = Object.freeze({
  BODY_W: 8, BODY_H: 6, END_MARGIN: 4,
  RUN_MAX: 90, RUN_ACCEL: 900, RUN_DECEL: 1200, RUN_TURN: 1800,
  CORNER_CORRECTION: 6, DIAG: 'normalize', FACE_HOLD: 0.07, TURN_RATE: 24, SLANT: 1,
});

/**
 * @typedef {Object} TopdownInput
 * @property {() => number} axisX
 * @property {() => number} axisY
 * @property {number} [stickX]   −1..1 @property {number} [stickY]
 *
 * @typedef {Object} TopdownAnim   what a figure reads
 * @property {'idle' | 'walk' | 'act'} state
 * @property {number} x @property {number} y        the feet, px
 * @property {number} vx @property {number} vy   px/s on the screen @property {number} speed   px/s over the floor (feel.SLANT)
 * @property {number} facing    −1 | 1
 * @property {number} facing8   0..7
 * @property {number} yaw       radians, −π..π
 * @property {number} push      s
 * @property {number} act       0..1
 * @property {boolean} grounded
 * @property {number} tick
 */

/**
 * The view angle (radians) of a figure that faces one of eight ways: VIEWS.side, .threeQuarter, .front … of anim/sheet.js,
 * for a body plan's pose.yaw or fig.begin({ yaw }). No flip is needed: the left views are the angles past ±π/2.
 * @param {number} facing8  0 right, then clockwise on screen
 */
export const yawOf = (facing8) => { const f = facing8 & 7; return (f > 4 ? f - 8 : f) * STEP8; };

const TOPDOWN_OPTIONS = takes('createTopdown', 'body feel facing8 onEvent lint', '', { body: 'x y w h' });

/**
 * An actor that walks eight ways on a floor seen from above, driven by an input each tick. Options, record and rules:
 * the module header.
 * @param {import('./mover.js').MoverWorld} world
 * @param {{ body: { x: number, y: number, w?: number, h?: number }, feel?: Partial<TopdownFeel>, facing8?: number,
 *   onEvent?: (type: string, payload: any) => void, lint?: boolean }} opts
 */
export function createTopdown(world, opts) {
  TOPDOWN_OPTIONS(opts);
  const b = opts?.body;
  if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y)) throw new Error('createTopdown: `body` needs { x, y }: the top-left px of the footprint');
  for (const k of Object.keys(opts.feel ?? {})) if (!(k in TOPDOWN_FEEL)) throw new Error(`createTopdown: no feel key "${k}" (have: ${Object.keys(TOPDOWN_FEEL).join(' ')})`);
  /** @type {TopdownFeel} */
  const F = { ...TOPDOWN_FEEL, ...(opts.feel ?? {}) };
  const emit = opts.onEvent ?? (() => {}), WATER = { on: false, x: 0, y: 0, speed: 0 };
  const body = world.addActor(b.x, b.y, b.w ?? F.BODY_W, b.h ?? F.BODY_H);
  // no gravity, no ground: nothing is stepped up, followed down or stood on, and a solid it touches from above does not carry it
  body.stepUp = 0; body.stickDown = false; body.ignoreOneWay = true; body.onGround = true;
  body.isRiding = () => false;
  if (opts.lint !== false) warnOnce(world.tilemap);

  // timers and carried speeds (a typed array: a float written to a closure variable is a heap number)
  const V = new Float64Array(5), FACE = 0, ACT = 1, ACT_LEN = 2, ACT_MOVE = 3, SLID = 4;
  const start = (opts.facing8 ?? 2) & 7;
  /** @type {TopdownAnim} */
  const anim = { state: 'idle', x: 0, y: 0, vx: 0, vy: 0, speed: 0, facing: 1, facing8: start, yaw: yawOf(start), push: 0, act: 0, grounded: true, tick: 0 };

  const onHitX = () => { ctl.vx = 0; };
  const onHitY = () => { ctl.vy = 0; };

  /** Whole px left before END_MARGIN holds the body at the world's end that way; Infinity where that end is open. @param {number} dx @param {number} dy one of them ±1 */
  const endRoom = (dx, dy) => {
    const m = Math.round(F.END_MARGIN), tm = world.tilemap;
    if (!(m > 0)) return Infinity;
    if (dx !== 0) {
      if (!tm.rectSolid(dx < 0 ? -1 : tm.pxW, body.y, 1, body.h)) return Infinity;
      return dx < 0 ? body.x - m : tm.pxW - m - body.w - body.x;
    }
    if (!tm.rectSolid(body.x, dy < 0 ? -1 : tm.pxH, body.w, 1)) return Infinity;
    return dy < 0 ? body.y - m : tm.pxH - m - body.h - body.y;
  };
  /** Is the next px that way shut? @param {number} dx @param {number} dy */
  const shut = (dx, dy) => body.collideAt(body.x + dx, body.y + dy) || endRoom(dx, dy) <= 0;
  /**
   * The body stands flat against a wall in direction (dx, dy): signed px along the wall to the nearest place where
   * the way ahead is open, within CORNER_CORRECTION px (0: none).
   * @param {number} dx @param {number} dy
   */
  const corner = (dx, dy) => {
    const ax = dx === 0 ? 1 : 0, ay = 1 - ax, n = Math.round(F.CORNER_CORRECTION);
    let back = true, on = true;                       // is the way along the wall still free on that side?
    for (let i = 1; i <= n && (back || on); i++) {
      const x0 = body.x - i * ax, y0 = body.y - i * ay, x1 = body.x + i * ax, y1 = body.y + i * ay;
      if (back) { if (body.collideAt(x0, y0)) back = false; else if (!body.collideAt(x0 + dx, y0 + dy)) return -i; }
      if (on) { if (body.collideAt(x1, y1)) on = false; else if (!body.collideAt(x1 + dx, y1 + dy)) return i; }
    }
    return 0;
  };
  /** A move along x as the world's ends allow it: it stops END_MARGIN px inside a closed end, like at a wall. @param {number} d px */
  const heldX = (d) => {
    const dir = d > 0 ? 1 : -1, room = d === 0 ? Infinity : endRoom(dir, 0);
    if (room === Infinity || Math.abs(body.rx + d) < room + 0.5) return d;
    ctl.vx = 0; body.rx = 0;
    return room > 0 ? dir * room : 0;
  };
  /** The same along y. @param {number} d px */
  const heldY = (d) => {
    const dir = d > 0 ? 1 : -1, room = d === 0 ? Infinity : endRoom(0, dir);
    if (room === Infinity || Math.abs(body.ry + d) < room + 0.5) return d;
    ctl.vy = 0; body.ry = 0;
    return room > 0 ? dir * room : 0;
  };

  /** The record, the floor underfoot and the view, from the body as it stands. @param {number} dt 0: no time passes */
  function sync(dt) {
    const tm = world.tilemap, mx = body.x + (body.w >> 1), my = body.y + (body.h >> 1);
    let wet = tm.waterAt(mx, my);
    for (let i = 0; i < world.waters.length && !wet; i++) {
      const w = world.waters[i];
      wet = mx >= w.x && mx < w.x + w.w && my >= w.y && my < w.y + w.h;
    }
    body.onGround = true;
    body.groundKind = tm.kindAtPx(mx, my);
    body.groundMat = tm.matAtPx(mx, my);
    const deep = ctl.vy / F.SLANT, speed = Math.sqrt(ctl.vx * ctl.vx + deep * deep), f = ctl.facing8 & 7;
    anim.x = body.x + body.w / 2; anim.y = body.y + body.h;
    anim.vx = ctl.vx; anim.vy = ctl.vy; anim.speed = speed;
    anim.facing8 = f;
    if (f !== 2 && f !== 6) anim.facing = f > 2 && f < 6 ? -1 : 1;
    anim.state = V[ACT] > 0 ? 'act' : speed > 8 ? 'walk' : 'idle';
    const want = yawOf(f), gap = angleDelta(anim.yaw, want), max = F.TURN_RATE * dt;
    if (dt === 0 || Math.abs(gap) <= max) anim.yaw = want;
    else {
      // about face: round by the front, where the figure shows its face; from the front to the back by the side it faced
      let dir = gap > 0 ? 1 : -1;
      if (Math.abs(gap) > Math.PI - 1e-6) { const s = Math.cos(anim.yaw); dir = Math.abs(s) > 1e-6 ? (s > 0 ? 1 : -1) : Math.sin(anim.yaw) * anim.facing > 0 ? -1 : 1; }
      const y = anim.yaw + dir * max;
      anim.yaw = y > Math.PI ? y - 2 * Math.PI : y <= -Math.PI ? y + 2 * Math.PI : y;
    }
    if (wet !== body.inWater) { body.inWater = wet; if (dt > 0) { WATER.on = wet; WATER.x = anim.x; WATER.y = anim.y; WATER.speed = speed; emit('water', WATER); } }
  }

  const ctl = {
    body,
    feel: F,
    vx: 0,
    vy: 0,
    /** the way it faces, 0..7 (set it to turn the body without walking) */
    facing8: start,
    aim: NaN,
    anim,

    /** Put it down at (x, y) (top-left of the footprint), at rest. @param {number} x @param {number} y @param {number} [facing8] */
    place(x, y, facing8 = ctl.facing8) {
      body.place(x, y);
      ctl.vx = 0; ctl.vy = 0; ctl.facing8 = facing8 & 7;
      V.fill(0); anim.push = 0; anim.act = 0;
      sync(0);
    },

    /**
     * The 'act' state for `seconds` (a swing, a throw, a lever), from the next update() on: the facing is held.
     * @param {number} seconds @param {number} [move] share of RUN_MAX it may still walk at (0: it stands at once)
     */
    act(seconds, move = 0) {
      V[ACT] = V[ACT_LEN] = Math.max(0, seconds); V[ACT_MOVE] = move;
      if (V[ACT] > 0 && !(move > 0)) { ctl.vx = ctl.vy = V[SLID] = 0; body.rx = body.ry = 0; }
    },

    /**
     * One fixed tick, after input.update() and world.update(dt).
     * @param {number} dt @param {TopdownInput} input
     */
    update(dt, input) {
      anim.tick++;
      const acting = V[ACT] > 0;
      let ix = input.axisX(), iy = input.axisY();
      if (input.stickX || input.stickY) { ix = input.stickX || 0; iy = input.stickY || 0; }

      // ---- facing: from the aim, else from what is pressed, so a body held against a wall faces it ---------------
      if (!acting && ctl.aim === ctl.aim) {
        // (a little past the half step: a pointer resting between two ways does not flicker)
        if (Math.abs(angleDelta(ctl.facing8 * STEP8, ctl.aim)) > 0.6 * STEP8) ctl.facing8 = Math.round(ctl.aim / STEP8) & 7;
      } else if (!acting && (ix !== 0 || iy !== 0)) {
        const f = Math.round(Math.atan2(iy, ix) / STEP8) & 7, off = (f - ctl.facing8) & 7;
        const letGo = (ctl.facing8 & 1) === 1 && (off === 1 || off === 7);
        if (off === 0) V[FACE] = 0;
        else if (letGo && (V[FACE] += dt) < F.FACE_HOLD - 1e-6) { /* perhaps only the first key of the diagonal to come up */ }
        else { ctl.facing8 = f; V[FACE] = 0; }
      } else V[FACE] = 0;

      // ---- walls: an axis that is shut does not count -----------------------------------------------------------
      const max = F.RUN_MAX * (acting ? V[ACT_MOVE] : 1);
      if (max <= 0) ix = iy = 0;
      const sx = ix > 0 ? 1 : ix < 0 ? -1 : 0, sy = iy > 0 ? 1 : iy < 0 ? -1 : 0;
      const shutX = sx !== 0 && shut(sx, 0), shutY = sy !== 0 && shut(0, sy);
      const along = shutX && sy === 0 ? corner(sx, 0) : shutY && sx === 0 ? corner(0, sy) : 0;
      if (shutX) { ctl.vx = 0; body.rx = 0; }
      if (shutY) { ctl.vy = 0; body.ry = 0; }

      if (along !== 0) {
        // ---- round the corner: along the wall at walking speed, to the exact px where the way is open ------------
        const sp = max * Math.min(1, Math.abs(shutX ? ix : iy)) * (shutX ? F.SLANT : 1), far = Math.abs(along), last = sp * dt >= far;
        const d = last ? along : (along > 0 ? 1 : -1) * sp * dt;
        if (shutX) { ctl.vy = along > 0 ? sp : -sp; if (last) body.ry = 0; body.moveY(d, onHitY); }
        else { ctl.vx = along > 0 ? sp : -sp; if (last) body.rx = 0; body.moveX(d, onHitX); }
        V[SLID] = sp;
      } else {
        // out of a corner: the speed turns with the body
        if (V[SLID] > 0) {
          if (sx !== 0 && sy === 0 && !shutX) { ctl.vx = sx * V[SLID]; ctl.vy = 0; } else if (sy !== 0 && sx === 0 && !shutY) { ctl.vy = sy * V[SLID]; ctl.vx = 0; }
          V[SLID] = 0;
        }
        // ---- velocity: one vector, eased toward the one asked for ------------------------------------------------
        let tx = shutX ? 0 : ix, ty = shutY ? 0 : iy;
        const len = Math.sqrt(tx * tx + ty * ty);
        if (len > 1 && F.DIAG !== 'axis') { tx /= len; ty /= len; }
        tx *= max; ty *= max * F.SLANT;
        const vx = ctl.vx, vy = ctl.vy, gx = tx - vx, gy = ty - vy, gap = Math.sqrt(gx * gx + gy * gy);
        const rate = vx * tx + vy * ty < 0 ? F.RUN_TURN : vx * vx + vy * vy > tx * tx + ty * ty ? F.RUN_DECEL : F.RUN_ACCEL;
        const k = gap > rate * dt ? (rate * dt) / gap : 1;
        ctl.vx = k === 1 ? tx : vx + gx * k; ctl.vy = k === 1 ? ty : vy + gy * k;
        // an exact diagonal: both axes carry the same remainder, so they step on the same tick
        if (ctl.vx !== 0 && Math.abs(ctl.vx) === Math.abs(ctl.vy)) body.ry = (ctl.vx > 0) === (ctl.vy > 0) ? body.rx : -body.rx;
        body.moveX(heldX(ctl.vx * dt), onHitX);
        body.moveY(heldY(ctl.vy * dt), onHitY);
      }

      anim.push = (shutX || shutY) && ctl.vx === 0 && ctl.vy === 0 ? anim.push + dt : 0;
      anim.act = acting ? 1 - V[ACT] / V[ACT_LEN] : 0;
      sync(dt);
      if (acting) V[ACT] = V[ACT] - dt > 1e-6 ? V[ACT] - dt : 0;
    },
  };
  sync(0);
  return ctl;
}

/** @typedef {ReturnType<typeof createTopdown>} Topdown */

/**
 * One step of an autopilot (?demo=1, a guard on its round, a test): hold the keys of a createVirtualInput(['left',
 * 'right', 'up', 'down']) that lead straight to (x, y), and let go in time to stop there. True once the feet are
 * within `tol` px on both axes; nothing is held then. It walks straight lines: give it one point per corner, or the
 * route of proveFloor(grid) (world/gen.js), which finds the way through any map.
 *   if (steerTo(ctl, keys, ROUTE[i][0], ROUTE[i][1])) i++;   keys.update();   ctl.update(dt, keys);
 * @param {Topdown} ctl @param {ReturnType<typeof import('../core/input.js').createVirtualInput>} input
 * @param {number} x @param {number} y  px @param {number} [tol]
 */
export function steerTo(ctl, input, x, y, tol = 2) {
  const dx = x - ctl.anim.x, dy = y - ctl.anim.y, d2 = 2 * ctl.feel.RUN_DECEL;
  const near = Math.abs(dx) <= tol && Math.abs(dy) <= tol;
  // px the body still slides once the key is up
  const sx = (ctl.vx * ctl.vx) / d2, sy = (ctl.vy * ctl.vy) / d2;
  const gx = near || Math.abs(dx) <= tol || (dx * ctl.vx > 0 && Math.abs(dx) <= sx) ? 0 : dx;
  const gy = near || Math.abs(dy) <= tol || (dy * ctl.vy > 0 && Math.abs(dy) <= sy) ? 0 : dy;
  input.set('left', gx < 0); input.set('right', gx > 0); input.set('up', gy < 0); input.set('down', gy > 0);
  return near;
}

const YSORT_OPTIONS = takes('createYSort', 'rise');

/**
 * Actors on a floor seen from above, drawn in the order they stand: farthest (highest on the screen) first. `items` is
 * not touched, so its own order breaks ties and the result never depends on earlier frames. Keep one sorter per list:
 * it starts from the last order, so a frame costs about one pass. Items may come and go between calls.
 * @template T
 * @param {(item: T) => number} [feetY]  the row the item stands on, px (default item.y: a hero, an anim record, a prop)
 * @param {number} [z]  the one depth they are drawn at (default Z.ACTOR); with `rise` the depth of the floor
 * @param {{ rise?: boolean }} [o]  rise: a px lies one depth byte nearer for every px it is over the item's row, so baked
 *   walls painted that way cover who stands behind them and not who stands in front (env.lights.floor)
 */
export function createYSort(feetY = (item) => /** @type {any} */ (item).y, z = Z.ACTOR, o = {}) {
  YSORT_OPTIONS(o);
  let idx = new Int32Array(32), key = new Float64Array(32), n = 0;
  const zb = zToByte(z);
  /** @type {T[]} */ const out = [];
  const Y = {
    /**
     * Sort and draw. All an item draws with r.batch lands on the one depth, whatever z it asks for (a figure's eyes are
     * a step nearer than its body and would show through whoever stands in front); r.fx keeps its own.
     * @param {{ batch: { pinZ: (zb: number, footY?: number) => any } }} r @param {ReadonlyArray<T>} items
     * @param {(item: T) => void} [draw] (default item.draw(r))
     */
    draw(r, items, draw) {
      const list = Y.sort(items);
      r.batch.pinZ(zb);
      for (let i = 0; i < list.length; i++) {
        if (o.rise) r.batch.pinZ(zb, feetY(list[i]));
        if (draw) draw(list[i]); else /** @type {any} */ (list[i]).draw(r);
      }
      r.batch.pinZ(0);
    },
    /** The items in drawing order, in one array that is kept and reused. @param {ReadonlyArray<T>} items @returns {ReadonlyArray<T>} */
    sort(items) {
      const m = items.length;
      if (m > idx.length) { idx = new Int32Array(m * 2); key = new Float64Array(m * 2); n = 0; }
      if (m !== n) { for (let i = 0; i < m; i++) idx[i] = i; n = m; }
      for (let i = 0; i < m; i++) key[i] = feetY(items[i]);
      for (let i = 1; i < m; i++) {
        const a = idx[i], y = key[a];
        let j = i - 1;
        for (; j >= 0; j--) { const q = idx[j]; if (key[q] < y || (key[q] === y && q < a)) break; idx[j + 1] = q; }
        idx[j + 1] = a;
      }
      for (let i = 0; i < m; i++) out[i] = items[idx[i]];
      out.length = m;
      return out;
    },
  };
  return Y;
}

/** what each side-view tile does in a top-down map */
const SIDE_ONLY = /** @type {Array<[number, string, string]>} */ ([
  [TILE.ONEWAY, 'ONEWAY', 'a ledge solid from above only: from the top it blocks nothing. Use SOLID for a low wall, EMPTY with a material for a mark on the floor'],
  [TILE.LADDER, 'LADDER', 'climbed in a side view: from the top it is plain floor. Use EMPTY with a material'],
  [TILE.SLOPE_R, 'SLOPE_R', 'a floor that rises in a side view: from the top it blocks as half a wall, cut from corner to corner. Use SOLID or EMPTY'],
  [TILE.SLOPE_L, 'SLOPE_L', 'a floor that rises in a side view: from the top it blocks as half a wall, cut from corner to corner. Use SOLID or EMPTY'],
  [TILE.CRUMBLE, 'CRUMBLE', 'gives way when something stands on it: from the top nothing does, and it stays a wall. Use BREAKABLE'],
]);

/**
 * Tiles of a grid or a tilemap that only mean something in a side view, one entry per kind, and a tilemap that is
 * open below. createTopdown prints these once per tilemap.
 * @param {{ w: number, h: number, kinds: Uint8Array, kind?: (tx: number, ty: number) => number }} map  a Grid or a Tilemap
 * @returns {Array<{ kind: string, count: number, tx: number, ty: number, text: string }>}  tx, ty: the first one
 */
export function lintTopdown(map) {
  /** @type {ReturnType<typeof lintTopdown>} */ const out = [];
  for (const [k, kind, what] of SIDE_ONLY) {
    let count = 0, first = -1;
    for (let i = 0; i < map.w * map.h; i++) if (map.kinds[i] === k) { if (!count) first = i; count++; }
    if (count) {
      const tx = first % map.w, ty = (first / map.w) | 0;
      out.push({ kind, count, tx, ty, text: `${count} ${kind} tile${count > 1 ? 's' : ''} (first at ${tx}, ${ty}): ${what}` });
    }
  }
  if (map.kind) {
    // a body can walk off the bottom row where nothing closes it: the tilemap's default is a side view's pit
    for (let tx = 0; tx < map.w; tx++) {
      if (map.kind(tx, map.h - 1) === TILE.SOLID || map.kind(tx, map.h) !== TILE.EMPTY || downExit(map, tx)) continue;
      if (map.kind(tx, -1) === TILE.EMPTY) continue;                   // { walls: false }: open on every side, as asked
      out.push({ kind: 'PIT', count: 1, tx, ty: map.h, text: `the map is open below (first at column ${tx}): createTilemap(grid, { pit: false }) closes it, as its other sides are` });
      break;
    }
  }
  return out;
}

/** @param {any} map @param {number} tx */
const downExit = (map, tx) => (map.exits ?? []).some((/** @type {any} */ e) => e.side === 'down' && tx >= e.from && tx <= e.to);

/** tilemaps already reported */
const TOLD = new WeakSet();
/** @param {import('./tilemap.js').Tilemap} map */
function warnOnce(map) {
  if (TOLD.has(map)) return;
  TOLD.add(map);
  for (const e of lintTopdown(map)) console.warn(`[pixelcore] createTopdown: ${e.text}`);
}
