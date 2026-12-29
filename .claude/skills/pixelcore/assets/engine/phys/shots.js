// @ts-check
// phys/shots — projectiles: bullets, arrows, cannonballs, spells. A shot stops at every solid however fast it flies,
// hits the bodies on its way, can be struck back, and the first few lit ones light the place they pass.
// The look is yours: `shots.define('leaf', (b, s) => …)` adds one, `look: 'leaf'` fires it.
//
//   const shots = createShots({ collider, entities, events: app.events, ramps: { ice: ICE, fire: FIRE } });
//   const SPELL = { look: 'comet', r: 4, team: 1, light: 0.6 };        // one hoisted object per weapon
//   shots.fire(x, y, vx, vy, SPELL);        // world px, px/s → its slot, or -1 when the pool is full
//   shots.update(dt);                       // each tick, after entities.update()
//   shots.draw(r.batch);                    // each frame, after the actors
//   life.lights(r); shots.lights(r);        // its lights after the lamps: they take only places the lamps left free
//   life.add(shots);                        // or all three by the manager (add it after the lamps)
//   const n = shots.query(sword, HIT, 0);   // a parry: the shots of other sides in a box, sent back at the boss
//   for (let k = 0; k < n; k++) shots.deflect(HIT[k], boss.x, boss.y, 400);
//
// createShots(o)
//   cap 128      shots at once                       lights 3   of them lit at once, 0 … 8
//   collider     anything with solidAt(x, y): createCollider, a tilemap (default: the life manager's)
//   entities     an EntityList                       targets [] bodies outside it (the hero): { x, y, w, h } or { hurtbox() }
//   events       the bus (default: the manager's)    area       [x, y, w, h]: a shot that leaves it is gone (none)
//   ramps        { name: [0xRRGGBB, …] } dark to light, 3 steps or more, palette colours (greys)
//   sides        [name, name]: the ramps of side 0 and side 1 (the first two)      schedule   see LOOPS
//   unit         the frame unit r and reach default in (core/scale.js)
// fire(x, y, vx, vy, f)
//   look 'bolt'  'bolt' 'comet' 'arrow' 'ball', or yours      r 2       hit radius, px       life 3     s
//   team 0       0 the player's side, 1 the other             ramp      a name (its side's, so a parry recolours it)
//   gravity 0    px/s²      damage 1      pierce 0  bodies it passes through      stick 0  s it stays in the solid it hits
//   water false  true: it ends at collider.waterAt            flame     a ramp name: an arrow or ball that burns
//   light 0      intensity                                    reach 64  radius of that light, px
//
// BODIES. A body is hit when the path, r wide, enters its hurtbox and its `team` is another one (without a `team` an entity is
// on side 1, a target on side 0). onHit(damage, { x, y, dirX, dirY, shot }), if there is one, answers: false = let it through,
// 'deflect' = send it back where it came from, on the other side, anything else = it landed.
// EVENTS, one reused payload each (copy what you keep), as app/feel.js and live/bridge.js tables read them:
//   'shotHit'  { x, y, vx, vy, dir, nx, ny, angle, what: 'solid' | 'water' | 'body', target, px, py, r, team, damage, shot,
//              look }   x, y: the last free px · dir ±1 · nx, ny: the face · angle: degrees off it (burst's, a strike's dir) ·
//              px, py: the px it struck (tilemap.damageTile(px >> 3, py >> 3))
//   'parry'    { x, y, vx, vy, dir, angle, team, shot, look }   after it turned
//
// STEERING. turn(i, vx, vy) starts a new flight on the same side, as off a wall: the tail grows anew and it may hit whom it met
// before. turn(i, vx, vy, true) bends the flight it is on, every tick if you like: tail and bodies met stay (a homing missile, a
// boomerang, a spark that leaps from one to the next). Writing shots.vx[i], vy[i] between two updates does the same, for many.
// A listener may call turn, deflect, fire or kill. What it turned flies on, off a wall or out of a body.
//
// LOOPS. What is fired is simulated. In a loop give the shots as a table and they fly closed form:
//   life.add(createShots({ ramps, schedule: [{ at: 0.5, x, y, vx, vy, look: 'arrow', … }] }))       // createLife({ loop: T })
//   const P = shots.plan(rows, T);  shots.drawAt(b, t, P);  shots.lightsAt(r, t, P);  shots.pathAt(P, k, t, out);   // by hand
// Each row is flown once against the collider and lands where a fired shot would. P.hits = [{ at, x, y, dir, angle, nx, ny,
// what, seed, shot }] (dir: degrees it flew): their at, x, y, dir, seed and a `type` are a schedule for marks/drawn.js. A volley made by code, or steered,
// loops through core/stitch.js; when no shot outlives `warm` it closes exactly.
//
// LOOKS. bolt, comet: they glow, cast no shadow, feed no global light. arrow, ball: lit by the scene. Heads sit on whole px.
// shots.define(name, (b, s) => …) adds one: set your style, then draw at s.x, s.y (head, px centre) along s.dx, s.dy with s.r, s.k
// (0 … 1 while it fades), s.age, s.run (px flown: no tail longer than that), s.seed, s.tones[0 … 4], s.stuck.
// LIGHT. Kind 'glow', gi 0. A lit shot takes a place when it is fired and keeps it to the end; with none free it flies dark, so
// no light pops on in mid air. lights(r) never adds more than r.lightsFree: a lamp queued before is not faded.
//
// LIMITS. The sweep is the centre line, px by px: a fat shot may graze a corner; a wall that itself jumps over a shot in one
// tick is missed; one-way tops let shots through. A piercing shot remembers the last 8 bodies it met. Bodies stand where the
// last entities.update() left them. x, y, vx, vy, r, age, left, team, mode are typed arrays by slot. No allocation per tick.

import { hash2 } from '../core/rng.js';
import { hexToLinear } from '../core/math.js';
import { scaleOf } from '../core/scale.js';
import { often, takes } from '../core/options.js';
import { makeStyle, LINE_STRIDE } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';
import { CT, CCAMX, CCAMY, CVW, CVH, CLOOP } from '../live/core.js';

/** @typedef {{ x: number, y: number, w: number, h: number }} Box
 * @typedef {{ solidAt: (x: number, y: number) => boolean, waterAt?: (x: number, y: number) => boolean }} Solid
 * @typedef {{ look?: string, r?: number, life?: number, team?: number, ramp?: string, flame?: string, gravity?: number,
 *   damage?: number, pierce?: number, stick?: number, water?: boolean, light?: number, reach?: number }} ShotOptions
 * @typedef {ShotOptions & { at: number, x: number, y: number, vx: number, vy: number }} ScheduledShot
 * @typedef {{ at: number, x: number, y: number, nx: number, ny: number, angle: number, dir: number, what: 'solid' | 'water',
 *   seed: number, shot: number }} PlannedHit   at s, wrapped into the loop · dir: degrees it flew, 0 right, 90 down
 * @typedef {{ T: number, n: number, f: Float64Array, i: Int32Array, hits: PlannedHit[] }} ShotPlan
 * @typedef {{ x: number, y: number, dx: number, dy: number, r: number, k: number, age: number, run: number, seed: number,
 *   tones: Int32Array, stuck: boolean }} ShotPose
 * @typedef {{ hit: boolean, x: number, y: number, px: number, py: number, nx: number, ny: number, t: number, dist: number }} SolidHit
 *   px, py: the solid px · x, y: where the segment enters it · nx, ny: the face (0, 0 = it started inside) · t 0..1 */

/** shots.mode[i]: a free slot, in flight, held in the solid it hit */
export const SHOT_FREE = 0, SHOT_FLYING = 1, SHOT_STUCK = 2;

const TAU = Math.PI * 2, EPS = 1e-4, SEEN = 8, NONE = Object.freeze({});
/** ages in a plan are whole 1/960 s: the same integer at t and t + T, whatever the floats did (a 60 Hz tick is 16) */
const GRAIN = 960;

// ---- the sweep ---------------------------------------------------------------------------------------------------

/** the segment in work: x0, y0, x1, y1 (a float handed to a call that is not inlined is a heap number) */
const SG = new Float64Array(4);
/** what walk() found: t, solid px x, y, face x, y */
const HT = new Float64Array(5);

/**
 * Every px the segment SG passes through, in order, until one is solid (1) or, with `wet`, water (2); 0 = all free. The
 * walk steps from px to px over a shared edge and ends in the px that holds the end point, which is where the next
 * segment starts: no px on the way is ever skipped, at any speed, over any number of ticks.
 * @param {Solid} col @param {boolean} wet
 */
function walk(col, wet) {
  wet = wet && typeof col.waterAt === 'function';
  const x0 = SG[0], y0 = SG[1], dx = SG[2] - x0, dy = SG[3] - y0;
  let ix = Math.floor(x0) | 0, iy = Math.floor(y0) | 0;
  const ex = Math.floor(SG[2]) | 0, ey = Math.floor(SG[3]) | 0, sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
  const ux = dx !== 0 ? Math.abs(1 / dx) : Infinity, uy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  let tx = dx !== 0 ? (dx > 0 ? ix + 1 - x0 : x0 - ix) * ux : Infinity, ty = dy !== 0 ? (dy > 0 ? iy + 1 - y0 : y0 - iy) * uy : Infinity;
  let t = 0, nx = 0, ny = 0;
  for (let n = Math.abs(ex - ix) + Math.abs(ey - iy); ; n--) {
    const hit = col.solidAt(ix, iy) ? 1 : wet && /** @type {any} */ (col).waterAt(ix, iy) ? 2 : 0;
    if (hit) { HT[0] = t < 1 ? t : 1; HT[1] = ix; HT[2] = iy; HT[3] = nx; HT[4] = ny; return hit; }
    if (n === 0) return 0;
    if (iy === ey || (ix !== ex && tx < ty)) { t = tx; tx += ux; ix += sx; nx = -sx; ny = 0; }
    else { t = ty; ty += uy; iy += sy; nx = 0; ny = -sy; }
  }
}

/** the flight in work: x, y, vx, vy, gravity, the s this step takes, and the way it went: dx, dy */
const FL = new Float64Array(8);

/** how long the next step of a flight is that has `left` s to live: its last one is as long as its life (what a rounding cuts off a tick is no matter) */
const strideOf = (/** @type {number} */ left, /** @type {number} */ dt) => (left < dt - EPS ? left : dt);

/**
 * One step of a flight, for a shot that is fired and for one that is planned: the segment to SG, what walk() met on it, or 3 where it leaves the
 * area first, with the share of the step in HT[0]; the place after it (in the last free px, on the face it struck; one that started inside a
 * solid stays where it was).
 * @param {Solid | null | undefined} col @param {boolean} wet @param {ArrayLike<number> | null} area
 */
function step(col, wet, area) {
  const h = FL[5], x0 = FL[0], y0 = FL[1], dx = FL[2] * h, dy = (FL[3] + 0.5 * FL[4] * h) * h;     // (exact for a parabola: the closed form of plan())
  FL[6] = dx; FL[7] = dy;
  SG[0] = x0; SG[1] = y0; SG[2] = x0 + dx; SG[3] = y0 + dy;
  let what = col ? walk(col, wet) : 0;
  if (area && outside(area, x0 + dx, y0 + dy)) {
    const t0 = Math.max(0, share(area[0], area[2], x0, dx, -1), share(area[1], area[3], y0, dy, -1)), t1 = Math.min(1, share(area[0], area[2], x0, dx, 1), share(area[1], area[3], y0, dy, 1)), out = t1 > t0 ? t1 : 0;
    if (!what || HT[0] > out + 1e-9) { what = 3; HT[0] = out; HT[3] = HT[4] = 0; }      // (what stands on its edge is still struck)
  }
  FL[3] += FL[4] * (what ? h * HT[0] : h);                      // (what lands has the speed it lands with)
  if (!what) { FL[0] = x0 + dx; FL[1] = y0 + dy; return 0; }
  const t = HT[0], nx = HT[3], ny = HT[4];
  if (what === 3) { FL[0] = x0 + dx * t; FL[1] = y0 + dy * t; return 3; }
  FL[0] = nx !== 0 ? inPx(x0 + dx * t, HT[1] + nx) : ny !== 0 ? inPx(x0 + dx * t, HT[1]) : x0;
  FL[1] = ny !== 0 ? inPx(y0 + dy * t, HT[2] + ny) : nx !== 0 ? inPx(y0 + dy * t, HT[2]) : y0;
  return what;
}
/** v held inside px c */
const inPx = (/** @type {number} */ v, /** @type {number} */ c) => (v < c ? c : v > c + 0.999 ? c + 0.999 : v);
/** the share of a way d from p at which it comes into the stretch [a, a + l) (side -1) or goes out of it (1) */
const share = (/** @type {number} */ a, /** @type {number} */ l, /** @type {number} */ p, /** @type {number} */ d, /** @type {1 | -1} */ side) => (d !== 0 ? ((d > 0) === (side > 0) ? a + l - p : a - p) / d : p >= a && p < a + l ? side * Infinity : -side * Infinity);
/** has a shot at x, y left the area? @param {ArrayLike<number> | null} q @param {number} x @param {number} y */
const outside = (q, x, y) => q !== null && (x < q[0] || y < q[1] || x >= q[0] + q[2] || y >= q[1] + q[3]);

/** @returns {SolidHit} */
export const createSolidHit = () => ({ hit: false, x: 0, y: 0, px: 0, py: 0, nx: 0, ny: 0, t: 1, dist: 0 });
const SHARED = createSolidHit();

/**
 * First solid px on a segment, for ANY collider: decks, heightfields, masks and cells as well as tiles (tilemap.raycast
 * is the faster one for tiles alone). Exact at any length: a wall 1 px thin is never stepped over.
 * @param {Solid} collider @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1
 * @param {SolidHit} [out] a shared object unless you give one
 */
export function sweepSolid(collider, x0, y0, x1, y1, out = SHARED) {
  SG[0] = x0; SG[1] = y0; SG[2] = x1; SG[3] = y1;
  const dx = x1 - x0, dy = y1 - y0;
  out.hit = walk(collider, false) > 0;
  const t = out.hit ? HT[0] : 1;
  out.t = t; out.x = x0 + dx * t; out.y = y0 + dy * t; out.dist = Math.sqrt(dx * dx + dy * dy) * t;
  out.px = out.hit ? HT[1] : Math.floor(x1); out.py = out.hit ? HT[2] : Math.floor(y1);
  out.nx = out.hit ? HT[3] : 0; out.ny = out.hit ? HT[4] : 0;
  return out;
}

// ---- the looks ---------------------------------------------------------------------------------------------------

/**
 * A look: its painter, of this file (draw) or a caller's (own). even: the radius is held to a half px, so that a disc on a px
 * centre is the same all round. The first one is the default.
 * @typedef {{ name: string, even?: boolean, own?: (b: any, s: ShotPose) => void,
 *   draw?: (b: any, T: Int32Array, o: number, fl: number, stuck: boolean) => void }} Look
 */
const LOOKS = /** @type {Look[]} */ ([
  { name: 'bolt', draw: bolt, even: false }, { name: 'comet', draw: comet, even: true },
  { name: 'arrow', draw: arrow, even: false }, { name: 'ball', draw: ball, even: true },
]);
/** what glows stands nearer than sun.casterMin (.24): a light source throws no shadow on the wall behind it */
const GLOW_Z = 0.235;
const glow = (/** @type {number} */ emis) => makeStyle({ z: GLOW_Z, occ: 0, emis, emisGI: 0, outline: null, shade: 'flat', mat: 0 });
const S_TAIL = glow(42), S_BODY = glow(84), S_CORE = glow(124);
/** what does not glow stands at the hero's depth: it throws an actor's shadow and env.actorLight keeps it readable in the dark */
const S_LIT = makeStyle({ z: Z.HERO, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat', mat: 0 });
const S_BALL = makeStyle({ z: Z.HERO, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'round', mat: 0 });
/** steps an arrow turns in: between two of them its px hold still */
const TURNS = 32;

// (No float is handed from one function here to another: the pose, the points and the records are typed arrays, so a
// frame of 128 shots allocates nothing whatever the engine decides to inline.)
/** the pose in work: head px centre, unit direction, radius, fade, age s, px flown, phase, speed */
const Q = new Float64Array(10), QX = 0, QY = 1, QDX = 2, QDY = 3, QR = 4, QK = 5, QAGE = 6, QRUN = 7, QPH = 8, QV = 9;
const PX = new Float32Array(12), PY = new Float32Array(12), PW = new Float32Array(12);
/** records of batch.lines(): a segment, or a disc where both ends meet */
const LB = new Float32Array(LINE_STRIDE * 8);

/** marks on the shot's own axis, in rows of 5: from and to (radii ahead of the centre), width (radii, + px), tone */
const HEAD_MARKS = new Float32Array([0, 0, 2, 2, 0, 0, 0, 2, 0, 1, 0, 0, 1.58, 0, 2]);
const CORE_MARKS = new Float32Array([0.2, -0.6, 0.95, 0, 3, 0.3, 0.3, 0.72, 0, 4]);
const EMBER_MARKS = new Float32Array([0, 0, 1.3, 0, 3, 0, 0, 0.6, 0, 4]);
/** @param {any} b @param {Int32Array} T tones @param {number} o the ramp's first tone @param {Float32Array} M */
function marks(b, T, o, M) {
  const x = Q[QX], y = Q[QY], dx = Q[QDX], dy = Q[QDY], R = Q[QR], n = M.length / 5;
  for (let i = 0, m = 0, k = 0; i < n; i++, m += 5, k += LINE_STRIDE) {
    const a = M[m] * R, e = M[m + 1] * R;
    LB[k] = x + dx * a; LB[k + 1] = y + dy * a; LB[k + 2] = x + dx * e; LB[k + 3] = y + dy * e;
    LB[k + 4] = Math.max(1.6, M[m + 2] * R + M[m + 3]);      // (never so thin that a disc turns into a line)
    LB[k + 5] = T[o + M[m + 4]];
  }
  b.lines(LB, n);
}

/**
 * The tail: three tongues that curl round each other, no history kept. Its length never passes the px flown, so a shot
 * that was just fired or struck back has no tail sticking out behind the hand.
 * @param {any} b @param {Int32Array} T @param {number} o
 */
function tongues(b, T, o) {
  const x = Q[QX], y = Q[QY], dx = Q[QDX], dy = Q[QDY], R = Q[QR], run = Q[QRUN], ph = Q[QPH] + Q[QAGE] * 18;
  const n = R < 2.5 ? 6 : 10;
  b.style(S_TAIL);
  for (let j = -1; j <= 1; j++) {
    const side = j !== 0 ? 1 : 0;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1), len = Math.min(run, u * R * (4.65 - side * 1.32 + 0.51 * Math.sin(ph + j)));
      const w = R * (j * 0.57 + u * 0.52 * Math.sin(ph - 6 * u + j));
      PX[i] = x - len * dx - dy * w; PY[i] = y - len * dy + dx * w; PW[i] = (1 - u) * R * (side ? 0.66 : 1.44);
    }
    b.polyline(PX, PY, n, PW, T[o + (side ? 1 : 2)]);
  }
  // loose flecks behind it, each on its own clock
  let k = 0;
  for (let i = 0; i < 5; i++) {
    const v = Q[QAGE] * 2.3 + i * 0.382, u = v - Math.floor(v), d = R * (2 + u * 4), w = R * Math.sin(i * 5 + u * 3);
    if (d + 2 > run) continue;
    LB[k] = x - d * dx - w * dy; LB[k + 1] = y - d * dy + w * dx; LB[k + 2] = LB[k] - 2 * dx; LB[k + 3] = LB[k + 1] - 2 * dy;
    LB[k + 4] = 1; LB[k + 5] = T[o + (i & 1 ? 2 : 1)];
    k += LINE_STRIDE;
  }
  if (k > 0) b.lines(LB, k / LINE_STRIDE);
}

/** @param {any} b @param {Int32Array} T @param {number} o */
function comet(b, T, o) {
  tongues(b, T, o);
  b.style(S_BODY); marks(b, T, o, HEAD_MARKS);               // whole discs: the edge that meets things reads at speed
  b.style(S_CORE); marks(b, T, o, CORE_MARKS);
}

/** @param {any} b @param {Int32Array} T @param {number} o */
function bolt(b, T, o) {
  const x = Q[QX], y = Q[QY], dx = Q[QDX], dy = Q[QDY], R = Q[QR], L = Math.min(Q[QRUN], R * 2 + Q[QV] * 0.016) * Q[QK];
  PX[0] = x; PY[0] = y; PW[0] = Math.max(1, R * 1.1); PX[1] = x - dx * L; PY[1] = y - dy * L; PW[1] = 0;
  b.style(S_TAIL); b.polyline(PX, PY, 2, PW, T[o + 2]);
  PW[0] = 1; PX[1] = x - dx * L * 0.45; PY[1] = y - dy * L * 0.45;
  b.style(S_CORE); b.polyline(PX, PY, 2, PW, T[o + 4]);
}

/** @param {any} b @param {Int32Array} T @param {number} o @param {number} fl the flame's first tone, -1 = none @param {boolean} stuck */
function arrow(b, T, o, fl, stuck) {
  const x = Q[QX], y = Q[QY], a = Math.round(Math.atan2(Q[QDY], Q[QDX]) * TURNS / TAU) * TAU / TURNS, dx = Math.cos(a), dy = Math.sin(a);
  const R = Q[QR], L = (7 + R * 3) * Q[QK] - (stuck ? 2 : 0), f = 2 + R * 0.4, w = 1 + R * 0.2;
  // held in a wall its head is inside it, and the shaft shivers for a moment
  const s = stuck && Q[QAGE] < 0.3 ? Math.sin(Q[QAGE] * 90) * (1 - Q[QAGE] / 0.3) * 1.4 : 0;
  const tx = x - dx * L - dy * s, ty = y - dy * L + dx * s;
  LB[0] = x; LB[1] = y; LB[2] = tx; LB[3] = ty; LB[4] = 1; LB[5] = T[o + 2];
  for (let i = 0, k = LINE_STRIDE; i < 2; i++, k += LINE_STRIDE) {       // the feathers open toward the end of the shaft
    const q = i ? w : -w;
    LB[k] = tx + dx * f; LB[k + 1] = ty + dy * f; LB[k + 2] = tx + dy * q; LB[k + 3] = ty - dx * q; LB[k + 4] = 1; LB[k + 5] = T[o + 3];
  }
  b.style(S_LIT); b.lines(LB, 3);
  if (!stuck) { PX[0] = x + dx; PY[0] = y + dy; PW[0] = 0; PX[1] = x - dx * f * 0.8; PY[1] = y - dy * f * 0.8; PW[1] = w + 1; b.polyline(PX, PY, 2, PW, T[o + 4]); }
  if (fl >= 0) burn(b, T, fl, stuck);
}

/** @param {any} b @param {Int32Array} T @param {number} o @param {number} fl @param {boolean} stuck */
function ball(b, T, o, fl, stuck) {
  if (fl >= 0) burn(b, T, fl, stuck);
  const R = Q[QR], a = Math.round((Q[QPH] + Q[QRUN] / Math.max(2, R * 1.6)) * 8 / TAU) * TAU / 8;
  LB[0] = LB[2] = Q[QX]; LB[1] = LB[3] = Q[QY]; LB[4] = Math.max(1.6, R * 2); LB[5] = T[o + 2];
  b.style(S_BALL); b.lines(LB, 1);
  if (R < 2) return;
  // a flat patch goes round with it, in eighths: it is seen to roll
  LB[0] = LB[2] = Q[QX] + Math.round(Math.cos(a) * R * 0.45); LB[1] = LB[3] = Q[QY] + Math.round(Math.sin(a) * R * 0.45); LB[4] = Math.max(1.6, R * 0.7); LB[5] = T[o + 1];
  b.style(S_LIT); b.lines(LB, 1);
}

/**
 * A flame on something that is not itself light: tongues that stream back, or stand up once it is held fast.
 * @param {any} b @param {Int32Array} T @param {number} fl @param {boolean} stuck
 */
function burn(b, T, fl, stuck) {
  const r0 = Q[QR], run = Q[QRUN], dx = Q[QDX], dy = Q[QDY];
  Q[QR] = Math.max(1.6, r0 * 0.8) * (stuck ? Q[QK] : 1);
  if (stuck) { Q[QDX] = 0; Q[QDY] = 1; Q[QRUN] = 64; }
  tongues(b, T, fl);
  b.style(S_CORE); marks(b, T, fl, EMBER_MARKS);
  Q[QR] = r0; Q[QRUN] = run; Q[QDX] = dx; Q[QDY] = dy;
}

// ---- the pool ----------------------------------------------------------------------------------------------------

/** plan records: floats at, x, y, vx, vy, gravity, end (age it stops at), stick, end x, y, r, light, reach, phase */
const PF = 14, F_X = 1, F_Y = 2, F_VX = 3, F_VY = 4, F_G = 5, F_HX = 8, F_HY = 9, F_R = 10, F_LIGHT = 11, F_REACH = 12, F_PH = 13;
/** … and integers: start, end of flight, end of all (in GRAIN), look, first tone, first tone of the flame, has a light, its life */
const PI = 8, I_AT = 0, I_END = 1, I_LAST = 2, I_LOOK = 3, I_TONE = 4, I_FLAME = 5, I_LAMP = 6, I_LIFE = 7;

/** Q[QAGE], a time of plan P, in GRAIN and inside its loop (first the loop, then the rounding: T itself need not be whole) @param {ShotPlan} P */
const stamp = (P) => { const t = Q[QAGE]; return Math.round((P.T > 0 ? t - Math.floor(t / P.T) * P.T : t) * GRAIN) | 0; };
/** Q[QRUN], the age of the shot of record q, becomes the px it flew by then: the length of its parabola @param {Float64Array} f @param {number} q */
function flown(f, q) {
  const s = Q[QRUN], vx = Math.abs(f[q + F_VX]), g = f[q + F_G], u0 = f[q + F_VY], u1 = u0 + g * s;
  const v0 = Math.sqrt(vx * vx + u0 * u0), v1 = Math.sqrt(vx * vx + u1 * u1);
  Q[QRUN] = Math.abs(u1 - u0) < 1e-3 ? v0 * s : (u1 * v1 - u0 * v0 + (vx > 0 ? vx * vx * (Math.asinh(u1 / vx) - Math.asinh(u0 / vx)) : 0)) / (2 * g);
}

/** Head of the state block. */
const TOP = 0, LIVE = 1, SERIAL = 2, TICK = 3, DROPPED = 4, SEED = 5, HEAD = 8;

/** @param {number} cap one block of state: every array is a view of `bytes`, so a snapshot is one copy */
function bank(cap) {
  const size = HEAD * 4 + cap * (9 * 8 + 8 * 4 + (2 + SEEN) * 4 + 9), buf = new ArrayBuffer((size + 7) & ~7);
  let at = 0;
  const f64 = () => { const a = new Float64Array(buf, at, cap); at += cap * 8; return a; };
  const f32 = () => { const a = new Float32Array(buf, at, cap); at += cap * 4; return a; };
  const i32 = (n = cap) => { const a = new Int32Array(buf, at, n); at += n * 4; return a; };
  const u8 = () => { const a = new Uint8Array(buf, at, cap); at += cap; return a; };
  return {
    // (ux, uy: the velocity its last step was made with, for query(): it may have been steered since)
    bytes: new Uint8Array(buf), x: f64(), y: f64(), vx: f64(), vy: f64(), ux: f64(), uy: f64(), g: f64(), left: f64(), life: f64(),
    r: f32(), age: f32(), run: f32(), light: f32(), reach: f32(), stick: f32(), damage: f32(), phase: f32(),
    head: i32(HEAD), id: i32(), born: i32(), seen: i32(cap * SEEN),
    // (turns: how often it was given a new velocity, so its own flight notices when a listener did it)
    mode: u8(), team: u8(), look: u8(), ramp: u8(), flame: u8(), pierce: u8(), met: u8(), flags: u8(), turns: u8(),
  };
}
/** flags: it has a light place; it ends at water */
const LAMP = 1, WET = 2;
const NO_RAMP = 255;

const OPTIONS = takes('createShots', 'cap collider entities targets events ramps sides lights area schedule unit');
const SHOT = 'look r life team ramp flame gravity damage pierce stick water light reach', PLACE = 'at x y vx vy';
const FIRE_OPTIONS = often(takes('shots.fire', SHOT, PLACE)), ROW_OPTIONS = takes('shots.plan', SHOT, PLACE);          // (a row of plan() is one to fire as well)

/**
 * A pool of projectiles; also a LiveKit (life.add) and a kit createStitch can loop.
 * @param {{ cap?: number, collider?: Solid | null, entities?: { query: (box: Box, out: any[], filter?: any) => number } | null,
 *   targets?: any[], events?: any, ramps?: Record<string, ArrayLike<number>>, sides?: [string, string], lights?: number,
 *   area?: ArrayLike<number> | null, schedule?: ScheduledShot[] | null, unit?: any }} [o] see the head of this file
 */
export function createShots(o = {}) {
  OPTIONS(o);
  const cap = Math.max(1, Math.min(4096, Math.round(o.cap ?? 128))), maxLights = Math.max(0, Math.min(8, Math.round(o.lights ?? 3)));
  const S = scaleOf(o.unit), U = S.k, REACH = 64 * U, R0 = S.px(2);
  const names = o.ramps ? Object.keys(o.ramps) : [];
  /** five tones per ramp: rim, body dark, body, core, hot */
  const tones = new Int32Array(Math.max(1, names.length) * 5);
  /** each ramp's light, linear @type {number[][]} */ const glows = [];
  const ramps = names.length ? names.map((n) => /** @type {any} */ (o.ramps)[n]) : [[0x3a3a3a, 0x6a6a6a, 0x9a9a9a, 0xd0d0d0, 0xffffff]];
  ramps.forEach((/** @type {ArrayLike<number>} */ q, /** @type {number} */ k) => {
    if (!q || q.length < 3) throw new Error(`createShots: ramp "${names[k]}" needs 3 steps or more, dark to light`);
    for (let j = 0; j < 5; j++) tones[k * 5 + j] = q[Math.round([0.2, 0.42, 0.64, 0.84, 1][j] * (q.length - 1))];
    glows.push(hexToLinear(tones[k * 5 + 3]));
  });
  const rampOf = (/** @type {string | undefined} */ n) => {
    if (n === undefined || n === null) return NO_RAMP;
    const k = names.indexOf(n);
    if (k < 0) throw new Error(`createShots: no ramp "${n}" (${names.join(', ') || 'none given'})`);
    return k;
  };
  const side = o.sides ? [rampOf(o.sides[0]), rampOf(o.sides[1])] : [0, ramps.length > 1 ? 1 : 0];
  const rows = LOOKS.slice(), looks = rows.map((l) => l.name);
  const lookOf = (/** @type {string | undefined} */ n) => {
    const k = n === undefined ? 0 : looks.indexOf(n);
    if (k < 0) throw new Error(`createShots: no look "${n}" (${looks.join(', ')}); shots.define(name, draw) adds one`);
    return k;
  };

  const A = bank(cap), hd = A.head;
  /** the saved picture a loop seam draws from (blendDrawn), and the share of the live one @type {ReturnType<typeof bank> | null} */
  let old = null, level = 1;
  /** … while it does: the age under which a shot was born after the seam, the life left under which it ends before the crossing does */
  const CROSS = new Float64Array([-1, -1]);
  /** longest life of any shot fired so far (what createStitch warms up for) */
  let longest = 3;
  /** the life manager's collider and bus @type {any} */ let ctxCol = null;
  /** @type {any} */ let ctxEv = null;
  /** @type {ShotPlan | null} */ let own = null;
  const DT = new Float64Array([1 / 60]);
  const QB = { x: 0, y: 0, w: 0, h: 0 };
  /** @type {any[]} */ const found = [];
  /** where the path enters a body: share of the segment, face */
  const BX = new Float64Array(3);
  const SRC = { x: 0, y: 0, dirX: 0, dirY: 0, shot: 0 };
  const HIT = { x: 0, y: 0, vx: 0, vy: 0, nx: 0, ny: 0, angle: 0, dir: 1, r: 0, team: 0, damage: 1, shot: 0, look: '', what: 'solid', target: /** @type {any} */ (null), px: 0, py: 0 };
  const PARRY = { x: 0, y: 0, vx: 0, vy: 0, angle: 0, dir: 1, team: 0, shot: 0, look: '' };
  const LT = { x: 0, y: 0, color: glows[0], intensity: 0, radius: 0, kind: 'glow', gi: 0, name: 'shot' };
  /** @type {ShotPose} */
  const view = { x: 0, y: 0, dx: 1, dy: 0, r: 1, k: 1, age: 0, run: 0, seed: 0, tones: new Int32Array(5), stuck: false };

  const collider = () => o.collider ?? ctxCol;
  const emit = (/** @type {string} */ type, /** @type {any} */ p) => { const ev = o.events ?? ctxEv; if (ev) ev.emit(type, p); };
  /** whole degrees, -179 … 180, 0 = right, 90 = down (as particles.burst takes them) */
  const deg = (/** @type {number} */ x, /** @type {number} */ y) => { const a = Math.round(Math.atan2(y, x) * 180 / Math.PI); return a === -180 ? 180 : a + 0; };
  const free = (/** @type {number} */ i) => { if (A.mode[i] !== SHOT_FREE) { A.mode[i] = SHOT_FREE; hd[LIVE]--; } };

  /** share of SG at which a circle of shot i's radius enters box b → BX; false = it misses */
  const enters = (/** @type {Box} */ b, /** @type {number} */ i) => {
    const R = A.r[i], x0 = SG[0], y0 = SG[1], dx = SG[2] - x0, dy = SG[3] - y0;
    let t0 = 0, t1 = 1, nx = 0, ny = 0;
    const l = b.x - R, r = b.x + b.w + R, u = b.y - R, d = b.y + b.h + R;
    if (dx === 0) { if (x0 <= l || x0 >= r) return false; }
    else {
      const a = (l - x0) / dx, c = (r - x0) / dx, n = a < c ? a : c, f = a < c ? c : a;
      if (n > t0) { t0 = n; nx = dx > 0 ? -1 : 1; ny = 0; }
      if (f < t1) t1 = f;
    }
    if (dy === 0) { if (y0 <= u || y0 >= d) return false; }
    else {
      const a = (u - y0) / dy, c = (d - y0) / dy, n = a < c ? a : c, f = a < c ? c : a;
      if (n > t0) { t0 = n; nx = 0; ny = dy > 0 ? -1 : 1; }
      if (f < t1) t1 = f;
    }
    if (t0 > t1 || t1 <= 0) return false;
    BX[0] = t0; BX[1] = nx; BX[2] = ny;
    return true;
  };
  /** the first body on SG no farther than BL[0], that shot i has not met: → its number for `met`, 0 = none; the body in `body` */
  const BL = new Float64Array(3);
  /** @type {any} */ let body = null;
  /** how far along SG this tick's contacts have come, and whom it met right there: the next one lies beyond */
  const AT = new Float64Array(1), /** @type {number[]} */ ties = [];
  let tied = 0;
  const consider = (/** @type {any} */ e, /** @type {number} */ i, /** @type {number} */ key, /** @type {number} */ dflt) => {
    if ((e.team === undefined ? dflt : e.team) === A.team[i] || e.dead || e.hittable === false) return false;
    for (let k = 0, n = Math.min(SEEN, A.met[i]); k < n; k++) if (A.seen[i * SEEN + k] === key) return false;
    const b = typeof e.hurtbox === 'function' ? e.hurtbox() : e;
    if (!b || !enters(b, i) || BX[0] >= BL[0] || BX[0] < AT[0]) return false;
    if (BX[0] === AT[0]) for (let k = 0; k < tied; k++) if (ties[k] === key) return false;
    BL[0] = BX[0]; BL[1] = BX[1]; BL[2] = BX[2]; body = e;
    return true;
  };
  const firstBody = (/** @type {number} */ i) => {
    let key = 0;
    body = null;
    if (o.entities) {
      const R = A.r[i], x0 = SG[0], y0 = SG[1], x1 = SG[2], y1 = SG[3];
      QB.x = (x0 < x1 ? x0 : x1) - R; QB.y = (y0 < y1 ? y0 : y1) - R; QB.w = Math.abs(x1 - x0) + R * 2; QB.h = Math.abs(y1 - y0) + R * 2;
      const n = o.entities.query(QB, found);
      for (let k = 0; k < n; k++) if (consider(found[k], i, found[k].id, 1)) key = found[k].id;
    }
    const list = kit.targets;
    for (let k = 0; k < list.length; k++) if (list[k] && consider(list[k], i, -1 - k, 0)) key = -1 - k;
    return key;
  };
  /** the payload of 'shotHit' for shot i, which stands where it struck */
  const tell = (/** @type {number} */ i, /** @type {string} */ what, /** @type {any} */ target, /** @type {number} */ nx, /** @type {number} */ ny) => {
    HIT.x = A.x[i]; HIT.y = A.y[i]; HIT.vx = A.vx[i]; HIT.vy = A.vy[i]; HIT.nx = nx; HIT.ny = ny;
    HIT.angle = nx || ny ? deg(nx, ny) : deg(-A.vx[i], -A.vy[i]); HIT.dir = A.vx[i] < 0 ? -1 : 1;
    HIT.r = A.r[i]; HIT.team = A.team[i]; HIT.damage = A.damage[i]; HIT.shot = i; HIT.look = looks[A.look[i]]; HIT.what = what; HIT.target = target;
    if (target) { HIT.px = Math.floor(HIT.x); HIT.py = Math.floor(HIT.y); }
    kit.stat[1]++;
    emit('shotHit', HIT);
    HIT.target = null;
  };

  /** one tick of a shot in flight, FL[5] s long @param {number} i @param {Solid | null} col */
  const fly = (i, col) => {
    const x0 = A.x[i], y0 = A.y[i], vy = A.vy[i], fall = A.g[i] * FL[5], me = A.id[i], turn = A.turns[i];
    FL[0] = x0; FL[1] = y0; FL[2] = A.vx[i]; FL[3] = A.vy[i]; FL[4] = A.g[i];
    const what = step(col, (A.flags[i] & WET) !== 0, kit.area), dx = FL[6], dy = FL[7], x1 = FL[0], y1 = FL[1], len = Math.sqrt(dx * dx + dy * dy);
    const vy1 = FL[3];
    A.vy[i] = vy1; A.ux[i] = A.vx[i]; A.uy[i] = vy1;
    const tw = what ? HT[0] : 1, wx = HT[1], wy = HT[2], nx = HT[3], ny = HT[4];
    // the bodies before the first solid or the edge of the area, nearest first
    AT[0] = -1; tied = 0;
    for (;;) {
      SG[0] = x0; SG[1] = y0; SG[2] = x0 + dx; SG[3] = y0 + dy;     // (again: a listener may have asked query())
      BL[0] = what ? tw : 1 + EPS;
      const key = firstBody(i);
      if (!key) break;
      const e = body, t = BL[0], fx = BL[1], fy = BL[2];
      body = null;
      if (t > AT[0]) { AT[0] = t; tied = 0; }
      ties[tied++] = key;
      A.seen[i * SEEN + (A.met[i] & (SEEN - 1))] = key; A.met[i] = A.met[i] < 248 ? A.met[i] + 1 : 240;
      A.x[i] = x0 + dx * t; A.y[i] = y0 + dy * t; A.vy[i] = vy + fall * t;
      let got = true;
      if (typeof e.onHit === 'function') {
        SRC.x = A.x[i]; SRC.y = A.y[i]; SRC.dirX = len > 0 ? dx / len : 0; SRC.dirY = len > 0 ? dy / len : 0; SRC.shot = i;
        got = e.onHit(A.damage[i], SRC);
      }
      if (A.id[i] !== me || A.mode[i] !== SHOT_FLYING || A.turns[i] !== turn) return;     // the body killed it or sent it off itself
      if (got === false) continue;
      if (/** @type {any} */ (got) === 'deflect') { kit.deflect(i, x0 - dx, y0 - dy); return; }
      tell(i, 'body', e, fx, fy);
      if (A.id[i] !== me || A.mode[i] !== SHOT_FLYING || A.turns[i] !== turn) return;
      if (A.pierce[i] === 0) { free(i); return; }
      A.pierce[i]--;
    }
    A.run[i] += len * tw;
    A.x[i] = x1; A.y[i] = y1; A.vy[i] = vy1;
    if (!what) return;
    if (what === 3) { free(i); return; }
    HIT.px = wx; HIT.py = wy;
    tell(i, what === 2 ? 'water' : 'solid', null, nx, ny);
    if (A.id[i] !== me || A.mode[i] !== SHOT_FLYING || A.turns[i] !== turn) return;       // a listener took it (a ricochet)
    if (what === 1 && A.stick[i] > 0) { A.mode[i] = SHOT_STUCK; A.left[i] = A.stick[i]; A.age[i] = 0; } else free(i);
  };

  // ---- drawing: one pose, one painter, for the pool and for a plan
  const FADE = 0.12;
  /** Q[QK] of shot j of a plan at age a, the pool's rule: it fades as its life, or its time in the wall, runs out. What strikes before that is there whole, its light too @param {Int32Array} I @param {number} j @param {number} a */
  const fades = (I, j, a) => { const left = ((a >= I[j + I_END] ? I[j + I_LAST] : I[j + I_LIFE]) - a) / GRAIN; Q[QK] = left < FADE ? left / FADE : 1; };
  /** @param {any} b @param {number} lk @param {number} tn @param {number} fl @param {boolean} stuck */
  const paint = (b, lk, tn, fl, stuck) => {
    const L = rows[lk];
    if (L.draw) L.draw(b, tones, tn, fl, stuck);
    else if (L.own) {
      view.x = Q[QX]; view.y = Q[QY]; view.dx = Q[QDX]; view.dy = Q[QDY]; view.r = Q[QR]; view.k = Q[QK];
      view.age = Q[QAGE]; view.run = Q[QRUN]; view.seed = Q[QPH] / TAU; view.stuck = stuck;
      for (let j = 0; j < 5; j++) view.tones[j] = tones[tn + j];
      L.own(b, view);
    }
  };
  /** the pose from place, velocity (Q[QDX], Q[QDY] hold it), radius, time left */
  const pose = (/** @type {number} */ lk) => {
    const v = Math.sqrt(Q[QDX] * Q[QDX] + Q[QDY] * Q[QDY]);
    Q[QV] = v;
    if (v > 1e-9) { Q[QDX] /= v; Q[QDY] /= v; } else { Q[QDX] = 1; Q[QDY] = 0; }
    Q[QX] = Math.floor(Q[QX]) + 0.5; Q[QY] = Math.floor(Q[QY]) + 0.5;
    if (rows[lk].even) Q[QR] = Math.max(0.5, Math.floor(Q[QR] * Q[QK]) + 0.5);
  };
  const toneOf = (/** @type {ReturnType<typeof bank>} */ K, /** @type {number} */ i) => (K.ramp[i] === NO_RAMP ? side[K.team[i] === 1 ? 1 : 0] : K.ramp[i]) * 5;
  const drawOne = (/** @type {any} */ b, /** @type {ReturnType<typeof bank>} */ K, /** @type {number} */ i) => {
    const lk = K.look[i], stuck = K.mode[i] === SHOT_STUCK;
    Q[QX] = K.x[i]; Q[QY] = K.y[i]; Q[QDX] = K.vx[i]; Q[QDY] = K.vy[i]; Q[QR] = K.r[i];
    Q[QK] = K.left[i] < FADE ? Math.max(0, K.left[i] / FADE) : 1; Q[QAGE] = K.age[i]; Q[QRUN] = K.run[i];
    Q[QPH] = K.phase[i];
    pose(lk);
    paint(b, lk, toneOf(K, i), K.flame[i] === NO_RAMP ? -1 : K.flame[i] * 5, stuck);
  };
  /**
   * Does picture K show its shot i? Always, except while a loop seam is crossed: then every shot is in one of the two
   * pictures, whole. What was born after the seam is live, what ends within the crossing lives it out in the saved one, the
   * rest change over one by one.
   */
  const shown = (/** @type {ReturnType<typeof bank>} */ K, /** @type {number} */ i) => {
    if (level >= 1) return true;
    const v = K.phase[i] * 159.155;
    return (K.age[i] < CROSS[0] || (K.left[i] > CROSS[1] && v - Math.floor(v) < level)) === (K === A);
  };
  const places = (/** @type {any} */ r) => { const f = r.lightsFree; return typeof f === 'number' && f < maxLights ? Math.max(0, f) : maxLights; };
  /** the schedule option, flown on first use: by then the manager's collider and loop are known */
  const ready = (/** @type {any} */ ctx) => { if (o.schedule && !own && ctx) { ctxCol = ctx.collider; own = kit.plan(o.schedule, ctx.v[CLOOP]); } return own; };

  const kit = {
    kind: 'shots', bounds: new Float32Array([-Infinity, -Infinity, Infinity, Infinity]), reactive: false, stat: new Float32Array(2),
    /** stepped wherever the camera is */
    always: true,
    /** it takes none of life's light slots: lights() keeps to the places the lamps left */
    casts: false,
    /** @type {any} */ plane: undefined,
    /** shots alive */
    get count() { return hd[LIVE]; },
    /** shots that found the pool full */
    get dropped() { return hd[DROPPED]; },
    cap, x: A.x, y: A.y, vx: A.vx, vy: A.vy, r: A.r, age: A.age, left: A.left, team: A.team, mode: A.mode,
    /** bodies outside the EntityList, scanned one by one (keep each in its place: a piercing shot knows it by its index) @type {any[]} */
    targets: o.targets ?? [],
    /** [x, y, w, h]: a shot that leaves it is gone; null = none @type {ArrayLike<number> | null} */
    area: o.area ?? null,

    /**
     * @param {number} x @param {number} y world px @param {number} vx @param {number} vy px/s @param {ShotOptions} [f]
     * @returns {number} its slot (valid until it ends), or -1: the pool is full
     */
    fire(x, y, vx, vy, f = NONE) {
      FIRE_OPTIONS(f);
      let i = 0;
      while (i < cap && A.mode[i] !== SHOT_FREE) i++;
      if (i === cap) { hd[DROPPED]++; return -1; }
      const lk = lookOf(f.look), rp = rampOf(f.ramp), fl = rampOf(f.flame);
      A.x[i] = x; A.y[i] = y; A.vx[i] = vx; A.vy[i] = vy;
      A.r[i] = f.r ?? R0; A.g[i] = f.gravity ?? 0; A.life[i] = A.left[i] = f.life ?? 3; A.age[i] = 0; A.run[i] = 0;
      A.stick[i] = f.stick ?? 0; longest = Math.max(longest, A.life[i] + A.stick[i]); A.light[i] = f.light ?? 0; A.reach[i] = f.reach ?? REACH;
      A.damage[i] = f.damage ?? 1; A.pierce[i] = Math.min(255, Math.max(0, f.pierce ?? 0)); A.met[i] = 0;
      A.team[i] = f.team ?? 0; A.look[i] = lk; A.ramp[i] = rp; A.flame[i] = fl;
      A.id[i] = ++hd[SERIAL]; A.born[i] = hd[TICK]; A.phase[i] = hash2(++hd[SEED], 11, 5) * TAU;
      let lamp = 0;
      if (A.light[i] > 0) { for (let k = 0; k < hd[TOP]; k++) if (k !== i && A.mode[k] !== SHOT_FREE && (A.flags[k] & LAMP)) lamp++; lamp = lamp < maxLights ? LAMP : 0; }
      A.flags[i] = lamp | (f.water ? WET : 0);
      A.mode[i] = SHOT_FLYING; hd[LIVE]++;
      if (i >= hd[TOP]) hd[TOP] = i + 1;
      return i;
    },

    /** Called by life.add(). @param {any} ctx */
    attach(ctx) { ctxCol = ctx.collider; ctxEv = ctx.events; },

    /**
     * One fixed tick. A shot fired meanwhile (by a listener) first moves on the next one.
     * @param {number} dt s @param {any} [ctx] the life manager's
     */
    update(dt, ctx) {
      if (ctx) { ctxCol = ctx.collider; ctxEv = ctx.events; ready(ctx); }
      DT[0] = dt; level = 1;
      const now = ++hd[TICK], n = hd[TOP], col = collider(), q = kit.area;
      let moved = 0;
      kit.stat[1] = 0;
      for (let i = 0; i < n; i++) {
        if (A.mode[i] === SHOT_FREE || A.born[i] === now) continue;
        if (A.left[i] <= EPS) { free(i); continue; }             // (fired with no life)
        FL[5] = strideOf(A.left[i], dt);
        A.age[i] += dt; A.left[i] -= dt;
        if (A.mode[i] === SHOT_FLYING) { moved++; fly(i, col); if (outside(q, A.x[i], A.y[i])) free(i); }
        if (A.left[i] <= EPS) free(i);
      }
      while (hd[TOP] > 0 && A.mode[hd[TOP] - 1] === SHOT_FREE) hd[TOP]--;
      kit.stat[0] = moved;
    },

    /**
     * The shots in flight whose last step touched `box` (so none slips through between two ticks), lowest slot first.
     * @param {Box} box world px @param {{ [k: number]: number, length: number }} out slots, an array or an Int32Array
     * @param {number} [mine] the asker's own side: its shots are left out (default: every side's)
     * @returns {number} how many
     */
    query(box, out, mine = -1) {
      let n = 0;
      for (let i = 0; i < hd[TOP]; i++) {
        if (A.mode[i] !== SHOT_FLYING || A.team[i] === mine) continue;
        const v = Math.sqrt(A.ux[i] * A.ux[i] + A.uy[i] * A.uy[i]), k = v > 0 ? Math.min(DT[0], A.run[i] / v) : 0;
        SG[0] = A.x[i] - A.ux[i] * k; SG[1] = A.y[i] - A.uy[i] * k; SG[2] = A.x[i]; SG[3] = A.y[i];
        if (enters(box, i)) out[n++] = i;
      }
      return n;
    },

    /**
     * A new velocity for shot i, on the same side. It starts a new flight, as off a wall: no tail behind it yet, and it may hit
     * whom it met before. With `same` it bends the flight it is on instead: tail and bodies met stay. Call that one as often as
     * every tick (a homing missile). False when the slot holds no shot in flight.
     * @param {number} i @param {number} vx @param {number} vy px/s @param {boolean} [same]
     */
    turn(i, vx, vy, same = false) {
      if (A.mode[i] !== SHOT_FLYING) return false;
      A.vx[i] = vx; A.vy[i] = vy; A.turns[i]++;
      if (!same) { A.run[i] = 0; A.met[i] = 0; }
      return true;
    },

    /**
     * Strike shot i back: it flies straight at (tx, ty), belongs to the other side, has its full life again and may hit
     * whom it met before. Emits 'parry'. False when the slot holds no shot in flight.
     * @param {number} i @param {number} tx @param {number} ty world px @param {number} [speed] px/s (as fast as it came)
     * @param {number} [team] the side it now fights for (default: 1 becomes 0, anything else 1)
     */
    deflect(i, tx, ty, speed, team = A.team[i] === 1 ? 0 : 1) {
      if (A.mode[i] !== SHOT_FLYING) return false;
      let dx = tx - A.x[i], dy = ty - A.y[i], d = Math.sqrt(dx * dx + dy * dy);
      const v = Math.sqrt(A.vx[i] * A.vx[i] + A.vy[i] * A.vy[i]), s = speed ?? v;
      if (!(d > 1e-6)) { dx = -A.vx[i]; dy = -A.vy[i]; d = v || 1; }
      kit.turn(i, dx / d * s, dy / d * s);
      A.g[i] = 0; A.left[i] = A.life[i]; A.team[i] = team;
      PARRY.x = A.x[i]; PARRY.y = A.y[i]; PARRY.vx = A.vx[i]; PARRY.vy = A.vy[i]; PARRY.angle = deg(dx, dy); PARRY.dir = dx < 0 ? -1 : 1;
      PARRY.team = team; PARRY.shot = i; PARRY.look = looks[A.look[i]];
      emit('parry', PARRY);
      return true;
    },

    /** Take shot i away, with no event. @param {number} i */
    kill(i) { free(i); },
    /** Take every shot away. */
    clear() { A.mode.fill(SHOT_FREE); hd[TOP] = hd[LIVE] = 0; level = 1; },
    /** Back to the start of time: the same calls then give the same shots. */
    reset() { A.bytes.fill(0); level = 1; kit.stat.fill(0); own = null; },

    /** Add a look (see the head). @param {string} name @param {(b: any, s: ShotPose) => void} draw */
    define(name, draw) {
      const k = looks.indexOf(name);
      if (k >= 0 && rows[k].draw) throw new Error(`createShots: "${name}" is a built-in look`);
      if (k >= 0) rows[k] = { name, own: draw }; else { looks.push(name); rows.push({ name, own: draw }); }
      return kit;
    },

    /**
     * After the actors. `shots.draw(r.batch)`, or as a kit (ctx culls to the view; pass 0, behind the actors, is empty).
     * @param {any} b @param {any} [ctx] @param {number} [pass]
     */
    draw(b, ctx, pass) {
      if (pass === 0) return;
      const v = ctx && ctx.v;
      if (v && ready(ctx)) kit.drawAt(b, v[CT], /** @type {ShotPlan} */ (own));
      const m = 48 * U, cull = v && !kit.plane, x0 = cull ? v[CCAMX] - m : 0, y0 = cull ? v[CCAMY] - m : 0, x1 = cull ? v[CCAMX] + v[CVW] + m : 0, y1 = cull ? v[CCAMY] + v[CVH] + m : 0;
      for (let k = 0; k < (level < 1 ? 2 : 1); k++) {
        const K = k ? /** @type {ReturnType<typeof bank>} */ (old) : A;
        for (let i = 0; i < K.head[TOP]; i++) {
          if (K.mode[i] === SHOT_FREE || !shown(K, i) || (cull && (K.x[i] < x0 || K.y[i] < y0 || K.x[i] > x1 || K.y[i] > y1))) continue;
          drawOne(b, K, i);
        }
      }
    },

    /** The lit shots' lights, after every lamp of the frame. Returns how many. @param {any} r the renderer, or a light query @param {any} [ctx] */
    lights(r, ctx) {
      if (kit.plane && kit.plane.behind) return 0;
      const max = places(r);
      let n = ctx && ready(ctx) ? kit.lightsAt(r, ctx.v[CT], /** @type {ShotPlan} */ (own)) : 0;
      for (let k = 0; k < (level < 1 ? 2 : 1); k++) {
        const K = k ? /** @type {ReturnType<typeof bank>} */ (old) : A;
        for (let i = 0; i < K.head[TOP] && n < max; i++) {
          if (K.mode[i] === SHOT_FREE || !(K.flags[i] & LAMP) || !shown(K, i)) continue;
          LT.x = Math.floor(K.x[i]); LT.y = Math.floor(K.y[i]); LT.radius = K.reach[i];
          LT.intensity = K.light[i] * (K.left[i] < FADE ? Math.max(0, K.left[i] / FADE) : 1);
          LT.color = glows[(K.flame[i] !== NO_RAMP ? K.flame[i] * 5 : toneOf(K, i)) / 5];
          r.addLight(LT); n++;
        }
      }
      return n;
    },

    // ---- closed form, for loops
    /**
     * Fly a schedule once against the collider and keep what drawing needs. Build time. T = 0: a film, each shot once.
     * @param {ReadonlyArray<ScheduledShot>} list @param {number} [T] loop length s @returns {ShotPlan}
     */
    plan(list, T = 0) {
      const n = list.length, f = new Float64Array(n * PF), I = new Int32Array(n * PI), N = Math.round(T * GRAIN), col = collider(), h = 1 / 60;
      let first = 0, over = 0;
      /** @type {ShotPlan} */ const P = { T, n, f, i: I, hits: [] };
      for (let k = 0; k < n; k++) {
        const s = list[k], q = k * PF, j = k * PI, g = s.gravity ?? 0, life = s.life ?? 3, tm = s.team ?? 0;
        ROW_OPTIONS(s);
        const rp = rampOf(s.ramp), fl = rampOf(s.flame);
        FL[0] = s.x; FL[1] = s.y; FL[2] = s.vx; FL[3] = s.vy; FL[4] = g;
        let end = life, what = 0;
        for (let m = 0, left = life; (col || kit.area) && left > EPS && !what; m++, left -= h) {
          FL[5] = strideOf(left, h);
          what = step(col, !!s.water, kit.area);
          if (what) end = Math.min(life, m * h + HT[0] * FL[5]);
        }
        const hit = what === 1 || what === 2, nx = hit ? HT[3] : 0, ny = hit ? HT[4] : 0, vy = s.vy + g * end;
        f.set([s.at, s.x, s.y, s.vx, s.vy, g, end, what === 1 && !outside(kit.area, FL[0], FL[1]) ? s.stick ?? 0 : 0, FL[0], FL[1],
          s.r ?? R0, s.light ?? 0, s.reach ?? REACH, hash2(k, 11, 5) * TAU], q);
        I[j + I_AT] = Math.round(s.at * GRAIN); I[j + I_END] = Math.round(end * GRAIN); I[j + I_LAST] = I[j + I_END] + Math.round(f[q + 7] * GRAIN);
        I[j + I_LOOK] = lookOf(s.look); I[j + I_TONE] = (rp === NO_RAMP ? side[tm === 1 ? 1 : 0] : rp) * 5; I[j + I_FLAME] = fl === NO_RAMP ? -1 : fl * 5;
        I[j + I_LIFE] = Math.min(0x7fffffff, Math.round(life * GRAIN)); first = Math.min(first, I[j + I_AT]); over = Math.max(over, I[j + I_AT] + I[j + I_LAST]);
        if (hit) {
          const at = s.at + end;
          P.hits.push({ at: T > 0 ? at - Math.floor(at / T) * T : at, x: Math.floor(f[q + F_HX]), y: Math.floor(f[q + F_HY]), nx, ny,
            angle: nx || ny ? deg(nx, ny) : deg(-s.vx, -vy), dir: deg(s.vx, vy), what: what === 2 ? 'water' : 'solid', seed: k + 1, shot: k });
        }
      }
      // light places, as in play: a lit shot has one for its whole flight or none, never more than `lights` at any time
      const span = N > 0 ? N : over - first, used = new Uint16Array(span);
      for (let k = 0; k < n; k++) {
        const j = k * PI, last = I[j + I_LAST], a = ((I[j + I_AT] % span) + span) % span, part = last % span, turns = (last - part) / span;
        if (!(f[k * PF + F_LIGHT] > 0) || last === 0) continue;
        const long = Math.min(last, span), own = (/** @type {number} */ m) => (m < part ? turns + 1 : turns);
        let ok = true;
        for (let m = 0; m < long && ok; m++) ok = used[(a + m) % span] + own(m) <= maxLights;
        if (!ok) continue;
        I[j + I_LAMP] = 1;
        for (let m = 0; m < long; m++) used[(a + m) % span] += own(m);
      }
      return P;
    },

    /**
     * Where shot k of a plan is at time t: out = [x, y, vx, vy, age s]. False when it is not in flight then (in a loop
     * whose shot outlives T: the youngest one). @param {ShotPlan} P @param {number} k @param {number} t s @param {any} out
     */
    pathAt(P, k, t, out) {
      const N = Math.round(P.T * GRAIN), j = k * PI, q = k * PF, f = P.f;
      Q[QAGE] = t;
      let a = stamp(P) - P.i[j + I_AT];
      if (N > 0) a = ((a % N) + N) % N;
      if (a < 0 || a >= P.i[j + I_END]) return false;
      const s = a / GRAIN;
      out[0] = f[q + F_X] + f[q + F_VX] * s; out[1] = f[q + F_Y] + f[q + F_VY] * s + 0.5 * f[q + F_G] * s * s;
      out[2] = f[q + F_VX]; out[3] = f[q + F_VY] + f[q + F_G] * s; out[4] = s;
      return true;
    },

    /** Draw a plan at time t (s). A pure function of t, and of t mod T in a loop. @param {any} b @param {number} t @param {ShotPlan} P */
    drawAt(b, t, P) {
      Q[QAGE] = t;
      const N = Math.round(P.T * GRAIN), now = stamp(P), f = P.f, I = P.i;
      for (let k = 0; k < P.n; k++) {
        const j = k * PI, q = k * PF, last = I[j + I_LAST], end = I[j + I_END];
        let a = now - I[j + I_AT];
        if (N > 0) a = ((a % N) + N) % N; else if (a < 0) continue;
        for (; a < last; a += N) {
          const stuck = a >= end, s = (stuck ? end : a) / GRAIN;
          Q[QX] = stuck ? f[q + F_HX] : f[q + F_X] + f[q + F_VX] * s;
          Q[QY] = stuck ? f[q + F_HY] : f[q + F_Y] + f[q + F_VY] * s + 0.5 * f[q + F_G] * s * s;
          Q[QDX] = f[q + F_VX]; Q[QDY] = f[q + F_VY] + f[q + F_G] * s; Q[QR] = f[q + F_R];
          fades(I, j, a);
          Q[QAGE] = stuck ? (a - end) / GRAIN : s; Q[QRUN] = s; flown(f, q); Q[QPH] = f[q + F_PH];
          pose(I[j + I_LOOK]);
          paint(b, I[j + I_LOOK], I[j + I_TONE], I[j + I_FLAME], stuck);
          if (N === 0) break;
        }
      }
    },

    /** The lights of a plan at time t, after the lamps. Returns how many. @param {any} r @param {number} t @param {ShotPlan} P */
    lightsAt(r, t, P) {
      Q[QAGE] = t;
      const N = Math.round(P.T * GRAIN), now = stamp(P), f = P.f, I = P.i, max = places(r);
      let n = 0;
      for (let k = 0; k < P.n && n < max; k++) {
        const j = k * PI, q = k * PF, last = I[j + I_LAST], end = I[j + I_END];
        if (!I[j + I_LAMP]) continue;
        let a = now - I[j + I_AT];
        if (N > 0) a = ((a % N) + N) % N; else if (a < 0) continue;
        for (; a < last && n < max; a += N) {
          const stuck = a >= end, s = a / GRAIN;
          LT.x = Math.floor(stuck ? f[q + F_HX] : f[q + F_X] + f[q + F_VX] * s);
          LT.y = Math.floor(stuck ? f[q + F_HY] : f[q + F_Y] + f[q + F_VY] * s + 0.5 * f[q + F_G] * s * s);
          LT.radius = f[q + F_REACH]; fades(I, j, a); LT.intensity = f[q + F_LIGHT] * Q[QK];
          LT.color = glows[(I[j + I_FLAME] >= 0 ? I[j + I_FLAME] : I[j + I_TONE]) / 5];
          r.addLight(LT); n++;
          if (N === 0) break;
        }
      }
      return n;
    },

    // ---- snapshots (core/stitch.js createStitch, a replay, a rewind)
    stateBytes: A.bytes.length,
    /** The whole pool, into `u8` (stateBytes long). @param {Uint8Array} u8 */
    save(u8) { u8.set(A.bytes); },
    /** @param {Uint8Array} u8 */
    load(u8) { A.bytes.set(u8.length === A.bytes.length ? u8 : u8.subarray(0, A.bytes.length)); level = 1; },
    drawBytes: A.bytes.length,
    /** @param {Uint8Array} u8 */
    saveDrawn(u8) { u8.set(A.bytes); if (!old) old = bank(cap); },
    /**
     * Until the next update() or load(): a share `lv` (0..1) of the shots as they are now, the others from a saved picture
     * (0 = that alone). Whole shots, so nothing is mixed. @param {Uint8Array} tail @param {number} lv
     * @param {{ tick: number, ticks: number }} [at] ticks since the crossing began, and its length
     */
    blendDrawn(tail, lv, at) {
      level = lv;
      if (lv >= 1) return;
      if (!old) old = bank(cap);
      old.bytes.set(tail);
      CROSS[0] = at && at.tick > 0 ? (at.tick + 0.5) / 60 : -1; CROSS[1] = at ? (at.ticks - at.tick) / 60 : -1;
    },
    /** The shots of tick n of a loop flicker the same in every loop (createStitch calls it before each tick). @param {number} n */
    reseed(n) { hd[SEED] = (n + 1) * 1024; },
    /** seconds until every shot there is now has ended */
    get settle() { return longest; },
    /** For createStitch.report(), at load only: out += [shots drawn, shots that change at the hand-over, how many more b holds]. @param {Uint8Array} a @param {Uint8Array} b @param {Float64Array} out */
    diffDrawn(a, b, out) {
      const P = bank(cap), S = bank(cap), alive = (/** @type {any} */ K) => { const m = new Map(); for (let i = 0; i < K.head[TOP]; i++) if (K.mode[i] !== SHOT_FREE) m.set(K.phase[i], i); return m; };
      P.bytes.set(a); S.bytes.set(b);
      const p = alive(P), q = alive(S);
      let same = 0;
      for (const [k, i] of p) { const j = q.get(k); if (j !== undefined && Math.abs(P.x[i] - S.x[j]) < 0.5 && Math.abs(P.y[i] - S.y[j]) < 0.5) same++; }
      out[0] += (p.size + q.size) / 2; out[1] += (p.size + q.size) / 2 - same; out[2] += q.size - p.size;
    },
  };
  return kit;
}
