// @ts-check
// A game seen from above: plan.json as a floor that plays. `new-project --kind game --view above` copies this file as main.js.
//
// ONE plan gives the picture and the collision, on 8 px tiles. On its play plane, which is the floor:
//   a wall       a shape with cast 'slab'. The `floor` stage paints its top and, under that, FACE px of its front
//   a gap        a shape with role 'opening': nothing is painted there, so the plane behind the floor shows through it, and
//                whoever steps in falls and stands again where the ground was last safe
//   a pickup     a shape of the group 'pickup': drawn per frame, gone when it is touched
//   anything else is painted on the floor in its tone (blockoutScene): a rug, a path, a stain
// WHAT STANDS on the floor goes in `actors`: whoever stands lower on the screen is drawn in front. An actor is { y, draw(r) }.
// THE HERO walks eight ways (arrows or WASD, a stick) through createTopdown: its body is the 8 × 6 px it stands on. SPACE is
// free: ctl.act(0.25) holds it in the state 'act' (a swing, a lever). Things to walk behind, people, animals: createBody,
// played: createHero, a body seen from above (`ref.mjs api body/fromAbove`), each with a createTopdown of its own.
// WATER in the floor: createMedium with the way above() (engine/medium.js). A LEVEL FROM A SEED: genRooms (scenes.md §5) in place of planGrid.
//   ?demo=1      an autopilot fetches every pickup: proveFloor finds the way round walls and gaps, so it holds for any plan
//
//   node $S/scripts/node-run.mjs main.js --params demo=1 --ticks 3600 --trace 60 --fields x,y,picked,falls   # picks up all of them, falls 0
//   node $S/scripts/shot.mjs index.html --out shots/first.png --view final,prelut,albedo,normal,light,occluder --step 60 --scale 2
//
// From here the plan stays the map and this file becomes the game: replace ART.stages and the floor's ramps with your own, and
// add every new ramp to the palette beside B.colors.
import plan from './plan.json' with { type: 'json' };
import {
  createApp, STEP, setFrame, setStyle, withUrlEnv, bakeScene, blockoutScene, planGrid, planShapeBox, Z, zToByte, rampFrom, buildPalette, registerPalette, hexToLinear,
  TILE, gridStage, materialOf, makeStyle, createTilemap, createMoverWorld, createTopdown, createYSort, steerTo, proveFloor, createTriggers, createVirtualInput,
  createCamera, createHero, createWind, createLife, createLamp, createCollider,
} from './engine/pixelcore.js';
import { createBody } from './engine/body.js';
import { onTwo } from './engine/body/onTwo.js';

const [W, H] = plan.size, S = setFrame(W, H), px = S.px;      // every default length follows the plan's frame
setStyle({ seed: plan.seed });

// ---- 1. The plan: its picture, its palette, its collision -----------------------------------------------------
const PLAY = (plan.planes.find((/** @type {any} */ p) => p.depth === 0 && p.name !== 'sky') ?? {}).name;
const onFloor = (/** @type {any} */ s) => s.plane === PLAY && s.figure !== true, area = (/** @type {any} */ s) => { const b = planShapeBox(s.shape); return b ? b[2] * b[3] : 0; };
const isWall = (/** @type {any} */ s) => onFloor(s) && s.material?.cast === 'slab', isGap = (/** @type {any} */ s) => onFloor(s) && s.role === 'opening', isPickup = (/** @type {any} */ s) => onFloor(s) && s.group === 'pickup';
/** the floor itself: the largest shape of its plane that is none of these */
const FLOOR = plan.shapes.filter((/** @type {any} */ s) => onFloor(s) && !isWall(s) && !isGap(s) && !isPickup(s)).sort((/** @type {any} */ a, /** @type {any} */ b) => area(b) - area(a))[0];
const B = blockoutScene(plan, { view: [W, H], figures: false });      // light, lamps, regions, start, the palette
const ART = blockoutScene({ ...plan, shapes: plan.shapes.filter((/** @type {any} */ s) => s !== FLOOR && !isWall(s) && !isGap(s) && !isPickup(s)) }, { view: [W, H], figures: false });
const GRID = planGrid(plan, [W, H], { gaps: true });
const isOpen = (/** @type {number} */ x, /** @type {number} */ y) => GRID.kinds[(y >> 3) * GRID.w + (x >> 3)] === TILE.HAZARD;
/** a shape's ramp, body step and pattern @param {any} s @param {number} seed */
const madeOf = (s, seed) => { const m = materialOf(s?.material ?? { ramp: [0x2b313c, 0x454d5a, 0x5f6878, 0x848e9d, 0xa9b3c2], body: 2 }, plan.palette.ramps, { short: Math.min(W, H), seed }); return { ramp: m.ramp, body: m.body, pattern: m.pattern ?? (() => 0) }; };
const GROUND = madeOf(FLOOR, B.seed + 1), WALL = madeOf(plan.shapes.find(isWall), B.seed);

// PLACEHOLDER hero ramps, dark → light: REPLACE. Dark legs, a light top, hair darker than the skin in a hue of its own.
const SKIN = rampFrom([0x2c1810, 0x6e4030, 0xb07858, 0xdcaa84, 0xf6dcc0], 6);
const TOP = rampFrom([0x12343c, 0x1f5c66, 0x3c8f92, 0x86c8b8], 6);
const LEGS = rampFrom([0x0e1016, 0x232832, 0x3c4452], 5);
const HAIR = rampFrom([0x3a100a, 0x9a3418, 0xe0702c], 5);
const GOLD = [0x6a4310, 0xc8842c, 0xffd45c, 0xfff6c8];
registerPalette('plan', buildPalette({ colors: B.colors, ramps: [SKIN, TOP, LEGS, HAIR, GOLD] }));

/** The floor's depth. With it the lamps light a floor, not a wall */
const FLOOR_Z = Z.WALL, FACE = Math.max(8, px(16));
/** the key: a wall throws the shadow of its height, FACE px; its top stays in the light */
const KEY = { ...B.env.sun, cast: { ...B.env.sun?.cast, self: false, casterDist: Math.round(FACE * (B.env.sun?.cast?.casterThrow ?? 1)) } };
const ENV = withUrlEnv(B.stack.apply({ ...B.env, sun: KEY, palette: 'plan', areas: [], bloom: { halo: 0 }, lights: { dither: 0.02, floor: { z: FLOOR_Z, slant: 0.7 } } }));
/** The plan's lamps as the checks read them (LINEAR rgb); lift: px over the floor. One in a gap is SOFT at .3, the glow of what lies under it */
const LIGHTS = B.lamps.map((l, i) => {
  const soft = l.layer === 'surface' && isOpen(l.x, l.y);
  return { name: `lamp${i + 1}`, ...l, color: hexToLinear(l.color), kind: 'point', intensity: soft ? 0.3 : 1, soft, lift: px(16) };
});

/** The walls and the floor, from the grid's tiles, in the plan's ramps and patterns */
const floor = gridStage({ name: 'floor', view: 'top', rise: true, ...WALL, face: FACE, tops: WALL.ramp.slice(Math.max(0, WALL.body - 2)), back: { ...GROUND, open: isOpen } });
/** the play layer lies at the floor's depth: what the plan paints on the floor is flat on it */
const LAYERS = B.stack.layers.map((l) => (l.finish ? { ...l, z: FLOOR_Z } : l));

// ---- 2. Who is in it --------------------------------------------------------------------------------------------
const HERO_H = Math.max(14, px(27)), MAP = createTilemap(GRID, { pit: false });      // pit: false: closed below as well
const HERO = createHero({ body: createBody({ built: onTwo({ drawn: 'side' }), row: { head: 0.32, face: true }, size: HERO_H, colors: { skin: SKIN, top: TOP, legs: LEGS, hair: HAIR }, outline: 0x0a0c11, z: Z.ACTOR, name: 'hero', shadow: 'full' }) });
const KEYS = ['left', 'right', 'up', 'down', 'primary'], IDLE = createVirtualInput(KEYS);
const THING = makeStyle({ z: Z.ACTOR, occ: 0, outline: null, shade: 'flat', emis: 40, emisGI: 0 }), FALL = 24, KEEP = { avoid: [TILE.HAZARD] };
const PLACES = plan.shapes.filter(isPickup).map((/** @type {any} */ s) => { const b = /** @type {number[]} */ (planShapeBox(s.shape)); return { id: s.id, x: Math.round((b[0] + b[2] / 2) * GRID.pxW), y: Math.round((b[1] + b[3] / 2) * GRID.pxH) }; });

/** The running game, built fresh on every reset. @param {any} app */
function createSim(app) {
  const seed = app.seed, demo = !!app.param('demo', false), at = B.start, cam = createCamera({ viewW: W, viewH: H, mode: 'free', seed, tuning: { FOCUS_OFFSET_Y: -(HERO_H >> 1) } });
  const order = createYSort(), keys = createVirtualInput(KEYS), hero = { get y() { return sim.ctl.anim.y; }, draw: (/** @type {any} */ r) => HERO.draw(r) };
  const onTrigger = (/** @type {string} */ type, /** @type {any} */ z) => { if (type === 'pickup') { z.thing.at = sim.ticks; sim.picked++; app.events.emit('pickup', z.thing); } };
  const sim = {
    cam, ticks: 0, picked: 0, falls: 0, fall: 0, safe: [0, 0], sink: /** @type {any} */ (null), leg: 0,
    things: /** @type {any[]} */ ([]), actors: /** @type {any[]} */ ([]), route: /** @type {number[][]} */ ([]),
    zones: createTriggers(), world: /** @type {any} */ (null), ctl: /** @type {any} */ (null), life: /** @type {any} */ (null), wind: /** @type {any} */ (null),
    reset() {
      sim.ticks = sim.picked = sim.falls = sim.fall = sim.leg = 0; sim.route = [];
      sim.world = createMoverWorld(MAP);
      sim.ctl = createTopdown(sim.world, { body: { x: Math.round(at[0]) - 4, y: Math.round(at[1]) - 6 }, onEvent: (/** @type {string} */ type, /** @type {any} */ e) => app.events.emit(type, e) });
      sim.safe = [sim.ctl.body.x, sim.ctl.body.y];
      sim.things = PLACES.map((/** @type {any} */ p, /** @type {number} */ i) => ({ ...p, i, at: -1, draw: (/** @type {any} */ r) => drawThing(r, sim.things[i], sim.ticks) }));
      sim.zones = createTriggers(); for (const t of sim.things) sim.zones.add({ id: t.id, kind: 'pickup', x: t.x - 6, y: t.y - 6, w: 12, h: 12, thing: t });
      sim.actors = [hero, ...sim.things];                      // add who else stands there: { y, draw(r) }
      HERO.reset(sim.ctl.anim.x, sim.ctl.anim.y, 1);
      // ONE wind and ONE manager for all that lives: grass, critters, weather, water (life.add)
      sim.wind = createWind({ x: S.len(6), gust: S.len(8), seed });
      ENV.areas.length = 0;
      sim.life = createLife({ wind: sim.wind, events: app.events, collider: createCollider({ tilemap: MAP }), view: [W, H], seed, layers: B.stack });
      for (const [i, { x, y, radius, intensity, soft, lift, name }] of LIGHTS.entries()) sim.life.add(createLamp({ x, y, color: B.lamps[i].color, radius, intensity, soft, lift, model: 'steady', important: i === 0, name }));
      cam.setScene({ pxW: GRID.pxW, pxH: GRID.pxH }); cam.snap(sim.ctl.body);          // the first view: the frame round the start
    },
    /** the autopilot: to the nearest thing left, round what is in the way. REPLACE with the level's own route */
    steer() {
      const A = sim.ctl.anim;
      if (sim.leg >= sim.route.length) {
        const left = sim.things.filter((t) => t.at < 0).sort((a, b) => Math.hypot(a.x - A.x, a.y - A.y) - Math.hypot(b.x - A.x, b.y - A.y));
        for (const t of left) { const p = proveFloor(GRID, { from: { x: A.x, y: A.y }, to: { x: t.x, y: t.y + 3 }, ...KEEP }); if (p.ok) { sim.route = p.route; sim.leg = 0; break; } }
      }
      const to = sim.route[sim.leg]; keys.set('left', false).set('right', false).set('up', false).set('down', false);
      if (to && steerTo(sim.ctl, keys, to[0], to[1])) sim.leg++;
      keys.update();
      return keys;
    },
    /** One fixed tick. @param {number} dt @param {any} input the keys, or the autopilot's */
    step(dt, input) {
      const { world, ctl, life, wind } = sim, A = ctl.anim;
      sim.ticks++; world.update(dt);
      if (sim.fall > 0) { const n = FALL - --sim.fall; sim.sink.y = A.y + (n * n * 0.12); HERO.update(dt, sim.sink, wind.sample); if (sim.fall === 0) { ctl.place(sim.safe[0], sim.safe[1]); HERO.reset(A.x, A.y, 1); } } else {
        const keysNow = demo ? sim.steer() : input;
        if (keysNow.pressed?.('primary')) ctl.act(0.25);
        ctl.update(dt, keysNow);
        if (isOpen(A.x | 0, A.y - 3)) { sim.fall = FALL; sim.falls++; sim.sink = { ...A, vx: 0, vy: 0, speed: 0, state: 'idle' }; app.events.emit('fall', A); } else if (!world.tilemap.overlapKind(ctl.body.x - 3, ctl.body.y - 3, ctl.body.w + 6, ctl.body.h + 6, TILE.HAZARD)) { sim.safe[0] = ctl.body.x; sim.safe[1] = ctl.body.y; }
        HERO.update(dt, A, wind.sample);                       // the figure reads the controller; it never moves it
        sim.zones.update(ctl.body, onTrigger);
      }
      life.actor(ctl.body, A.vx, A.vy);                        // the hero parts and bumps things this tick
      life.update(dt, cam); cam.update(dt, ctl.body);
    },
    draw(/** @type {any} */ r) {
      if (sim.fall === 0) { order.draw(r, sim.actors); return; }
      order.draw(r, sim.things);                               // a fall: the figure sinks behind the edge of the floor
      r.batch.pinZ(zToByte(FLOOR_Z) + 1); HERO.draw(r); r.batch.pinZ(0);
    },
  };
  sim.reset();
  return sim;
}

/** A thing to pick up: it bobs and glints, and goes in a ring of light (scenes.md §8.26). REPLACE it. @param {any} r @param {any} t @param {number} now */
function drawThing(r, t, now) {
  const age = now - t.at, b = r.batch, up = 5 + (((now + 17 * t.i) >> 4) & 3 ? 1 : 0);
  if (t.at >= 0) { if (age < 14) r.fx.style(RING).ring(t.x, t.y - 5, 4 + age, 2, GOLD[age < 7 ? 3 : 2], 1); return; }
  b.style(THING);                                            // a cut stone, 7 x 9 px: its left half lit, its right half in shade
  for (let i = 0; i < 9; i++) { const w = i < 4 ? i : (8 - i) * 0.8 | 0, y = t.y - up - 5 + i; b.rect(t.x - w, y, w + 1, 1, GOLD[i < 4 ? 3 : 2]); if (w) b.rect(t.x + 1, y, w, 1, GOLD[i < 4 ? 2 : 1]); }
  if ((now + 23 * t.i) % 90 < 12) r.fx.style(RING).star(t.x - 1, t.y - up - 3, 3, GOLD[3], 1);
}
const RING = { blend: 'alpha', lit: false, gain: 1, z: 0, on: null };

// ---- 3. The scene and the app -----------------------------------------------------------------------------------
/** the life counts of the running scene (round.mjs reads __px.life) */
let lifeStats = () => /** @type {any} */ (null);

/** @param {any} app */
function level(app) {
  const baked = bakeScene({ grid: GRID, layers: LAYERS, stages: [floor, ...ART.stages], view: [W, H], size: B.size, seed: B.seed });
  const sim = createSim(app);
  lifeStats = () => sim.life.stats;
  return {
    camera: sim.cam,
    enter() {
      app.renderer.setEnvironment(ENV);
      app.renderer.preloadPalette('plan');
      app.setLayers(baked);                                    // (whole: node-run.mjs shows its bake times)
    },
    update(/** @type {number} */ dt) { sim.step(dt, app.input); },
    time(/** @type {number} */ t) {                             // a still or a clip: the state at scene time t, replayed
      sim.reset();
      for (let i = 0, n = Math.round(t / STEP); i < n; i++) sim.step(STEP, IDLE);
    },
    render(/** @type {any} */ r) {
      sim.life.draw(r.batch, 0, r.camera);                     // kits behind the actors
      sim.draw(r);
      sim.life.draw(r.batch, 1);                               // kits in front
      sim.life.drawFx(r.fx);
      sim.life.lights(r);                                      // the lamps (12 in full: env.lights.budget)
      sim.life.areas(ENV);
    },
    // one mark per thing, bright once it is yours: a counter that needs no font
    drawUi(/** @type {any} */ ui) { for (let i = 0; i < sim.things.length; i++) { ui.rect(8 + i * 8, 8, 6, 6, 0x0a0c11); ui.rect(9 + i * 8, 9, 4, 4, i < sim.picked ? GOLD[2] : GOLD[0]); } },
    // __px.state() merges inspect(): what node-run.mjs --trace prints
    inspect() {
      const A = sim.ctl.anim;
      return { x: Math.round(A.x), y: Math.round(A.y), vx: Math.round(A.vx), vy: Math.round(A.vy), state: sim.fall ? 'fall' : A.state, facing8: A.facing8, picked: sim.picked, left: sim.things.length - sim.picked, falls: sim.falls, done: sim.picked === sim.things.length,
        camX: Math.round(sim.cam.x), camY: Math.round(sim.cam.y), warnings: [...B.warnings, ...sim.life.warnings], lamps: LIGHTS.length, regions: B.regions.length, life: { ...sim.life.stats } };
    },
    // role 'hero' turns the face test of the lit-frame check on; state: the checks over a clip are per state
    boxes: () => [{ name: 'hero', role: 'hero', state: sim.fall ? 'fall' : sim.ctl.anim.state, x: HERO.x - px(8), y: HERO.y - HERO_H - 2, w: px(16), h: HERO_H + 2 }],
  };
}

const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('view'));
const app = await createApp({ canvas, width: W, height: H, seed: B.seed, scenes: { level }, initial: 'level',
  input: { preset: 'topdown' }, rendererOptions: { depth: B.stack.depth }, audio: { manifest: {}, storageKey: 'game.audio' } });
const page = /** @type {any} */ (globalThis).__px;
if (page) { page.life = () => lifeStats(); page.lights = () => LIGHTS; }   // the kits and the lights, for the checks
app.start();
canvas.focus();
