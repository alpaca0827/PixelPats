# Life: the kits, alone and together

**Read this when:** a scene should move, react and carry light with what is ready; two kits could make a thing and you must
choose; several have to work as one; a loop has to close. From what it does to the call: SKILL.md, Pick a kit; from its name: `ref.mjs --find <words>`.
A kit's options, defaults and limits are in its manual, `ref.mjs api <call>`; none of that is repeated here. A shape no kit
has: the operators of `references/motion.md`. Depth across layers: `scenes.md` §2. Px are as at a 360 px short side.
**Contents:** [1 Bring a scene to life](#1-bring-a-scene-to-life) · [2 Kits side by side](#2-kits-side-by-side)
([2.1 painted bodies and rides](#21-painted-bodies-and-rides)) · [3 Kits together](#3-kits-together) ·
[4 Loops versus games](#4-loops-versus-games) · [5 Counts and budgets](#5-counts-and-budgets)

## 1. Bring a scene to life

The checklist for one screen; `round.mjs` counts it (the `life` row, §5).

1. **One wind.** `createWind` once; everything samples it. A gust or a whirl joins it (`fields`, `motion.md` §4):
   two winds read as two pictures.
2. **Three things per screen that give way to the actor**: blades that part, strands that lean, a hanger that
   rings, a net, a water line, a span that sags.
3. **One light that an event drives**: a lamp that kindles when someone comes near, or on a fuse down a row; its
   spill lands on the planes behind.
4. **One flock** that flees and comes back: `createMembers`.
5. **Air bound to the lit places**: motes inside the shaft, dust round a burning lamp.
6. **Weather or water**: rain or snow at two depths, a surface that ripples if touched.
7. **Motion above and behind the play band**: a rotor, clouds, kits on far planes. Every LARGE MASS
   moves too (a sea, a floor of heaps, a sky: `createRowDrift`, crest marks, cloud shadow), or `round.mjs` says
   STILL MASS.
8. **One event table** (`bridgeLife`): gameplay emits facts; the table makes puffs, bursts, strikes, pushes.
   One cause that all kits feel: `life.cue`.
9. `life.actor(...)` for every body that should be felt.

```js
// life: one scene. CAPS are YOUR ramps (0xRRGGBB, dark to light, 8 steps here). hero: any { box, vx, vy }, box = { x, y, w, h }:
// top-left, world px (here 8 x 28, on the ground line y 304). tilemap: your createTilemap (optional); decks: solid [x, y, w, h];
// drawHero: yours; env: your LightEnv. Gameplay only emits facts:  app.events.emit('land', { x, y, vx })   (vx or dir optional)
import { createWind, createCollider, createLife, bridgeLife } from './engine/pixelcore.js';
import { createParticles } from './engine/particles.js';
import { createMarks } from './engine/marks.js';
import { falling } from './engine/marks/falling.js';
import { hovering } from './engine/marks/hovering.js';
import { createMedium } from './engine/medium.js';
import { cut } from './engine/medium/cut.js';
import { createThreads } from './engine/threads.js';  // a file a way
import { standing } from './engine/threads/standing.js';
import { hanging } from './engine/threads/hanging.js';
import { swung } from './engine/threads/swung.js';
import { SPARKS } from './rows/marks.js';
import { REEDS, LANTERN } from './rows/threads.js';
import { createMembers } from './engine/members.js';
import { homing } from './engine/members/homing.js';
import { HARE } from './rows/members.js';

const wind = createWind({ x: 14, gust: 22, seed: 3 });
const ps = createParticles({ capacity: 512, seed: 3, types: {
  dust: { burst: 8, spread: 170, speed: [20, 60], life: [0.2, 0.5], drag: 5, alpha: [0.8, 0], colors: [DUST[5], DUST[3]] },
  sparks: { row: SPARKS, colors: [HOT[7], HOT[5], HOT[3]] } } });
app.renderer.registerRamps({ MIST: DUST });  // a ramp by its name, for what one sees through (§3): it keeps those colours
const col = createCollider({ tilemap, rects: decks });
const life = createLife({ wind, particles: ps, events: app.events, collider: col, emit: ps.types, view: [640, 360], seed: 7 });
life.add(createThreads({ held: standing({ edge: [40, 304, 140] }), row: REEDS, colors: GRASS }));
life.add(createThreads({ held: hanging({ edge: [300, 236, 90], len: 50, marks: 0.5, loops: 3 }), colors: VINE }));
const lantern = life.add(createThreads({ held: swung({ from: [420, 214], len: 30 }), row: LANTERN, colors: IRON,
  loads: { light: { color: 0xffc890, radius: 90, model: 'flame', lit: false, proximity: { radius: 70, hold: 3 },
    spill: { w: 120, h: 90, falloff: 0.7, onMaterial: 0.6 } } } }));
life.add(createMembers({ go: homing({ spots: [[500, 262], [516, 262]] }), row: HARE, colors: INK }));  // on a deck
const amb = life.add(createMarks({ go: hovering({ places: [
  { in: 'shaft', x: 260, w: 40, y0: 60, y1: 304, rate: 6 }, { in: 'light', lamp: lantern.lamp, colors: [HOT[7]], rate: 3 }] }) }));
const sea = life.add(createMedium({ way: cut({ edge: [560, 306, 400], mirror: true }), colors: [SEA[2], SEA[4], SEA[7]] }));
life.add(createMarks({ go: falling({ count: 90, angle: 98, speed: [280, 330], size: [1, 4], splash: true, water: sea }),  // rain
  colors: [SEA[7], SEA[6]], alpha: 0.5, air: 'rain' }));
bridgeLife(app.events, life, {
  land: { puff: [28, 60, 0.3], burst: ['dust', 6, -90], disturb: [20, 80] },
  hit: { burst: ['sparks', 8], disturb: [14, 160], scatter: 90 },
});

function tick(dt) {  // scene.update
  life.actor(hero.box, hero.vx, hero.vy);  // first: who parts the grass, kindles the lantern
  life.update(dt, camera);  // (never also call wind.update)
  ps.update(dt, col, wind.sample);
}
function frame(r) {  // scene.render
  life.draw(r.batch, 0, r.camera); drawHero(r); life.draw(r.batch, 1);  // pass 0 behind the actors (r.camera: plane kits), 1 in front
  life.drawFx(r.fx); ps.drawInto(r.batch, r.fx, amb.styles);  // in this order: clear water repaints what fx drew before it
  life.lights(r); life.areas(env);  // env: the object given to setEnvironment
}
window.__px.life = () => life.stats;
```

- **Reach.** `proximity.radius` and `scare` count from the CENTRE of the body box to the lamp or the critter's home: hang
  the lamp and put the perch that near a walker's middle (above: 42 and 28 px).
- **Seeks.** A game or a film replayed from 0 rebuilds this block in its reset (the starter's `createWorld`): the same seed
  repeats the same motion. Dispose the old bridge and empty `env.areas` first. `life.reset()` alone leaves the pool as it is.
- **`env.areas`** must exist before `setEnvironment` (`areas: []`), and the env object stays the same one: `life.areas(env)`
  rewrites that array each frame, after areas of your own. Put yours in once and set its `level` (0: dark).
- **The camera** handed to `life.update` only decides what is updated and drawn: a lamp keeps its state while culled.

## 2. Kits side by side

Neighbours that are easily taken for each other. The question decides; the right column is what makes the kit read.

**Smoke, steam, mist: do you see through it, and does anything touch it?** `createLobes({ moves, look, colors })`, `colors` thin to dense, each way and look a
file of its own in `engine/lobes/`. What it is made of, `edge`, `inside` and `foot` say: wet opens and is calm, dry is torn and stands on a skirt.

| what it is | take | the craft |
|---|---|---|
| solid, stands over its source, loops | `rise({ from, len })` | three close tones of one ramp; one soft mass that opens at its tip. An engine's beats: `beats` |
| solid, rolls round shelves and runners, fed by a blast | `air({ box, solids })` | room on every side: at the edge of its box it thins. Its draught carries sparks: `push: pushOf(smoke)` in their type. A tall hot column `smooth: 1`; coals, a fireball 0 |
| thin, in lobes: a bath, breath, cold air | `rise({ from, w })`, look `veil()` | wide and faint. `foot: 'free'` where it hangs free (under a fall), a straight foot on a pot; past 45° of wind a line (`to`), and `wind: 0` |
| a wall as large as a house that comes on | `roll({ layer, strings })` | few large lobes; `oncoming`, `passing`, `rising` say which way; a torn crest and a skirt tell dust from smoke |
| fills hollows; hangs under a roof (`under`) | `lie({ ground, span })` | the shape of the land is what shows: ridges stay clear |
| lies on all the ground, thins upward | `lie({ ground, low })`, look `veil()` | `low` at knee height, so that feet are veiled and heads clear; `r.fx.part` at the feet |
| one bank or sheet of a shape you give | `fx.veilRect`, `fx.plume`, `fx.veilPath` | `scenes.md` §8.18 |

**A surface: how does one see it?** Water, lava, honey, snow, sand: `createMedium({ way, colors })`, the way a file of its own in `engine/medium/`,
`colors` dark to light. Every one of them hands out ground, push and touches. Put two on one place: rolls over a bed, snow on a bank.

| how one sees it | way | the craft |
|---|---|---|
| cut through from the side; things splash, wade, float in it | `cut({ edge: [x, y, w], depth })` | bake what lies under the band. Pebbles or legs show: `clear: true`; lava, slime that lights the room: `glow`. Boats, leaves, floes go with its `current`: `createFloater({ water: sea, drift: 1, row: [i, n] })`. Under a camera that pans, a far one is baked rows (`scenes.md` §8.15) |
| from above, one looks down into it: a pond, a dock, a puddle | `above({ area, bed: { colors } })` | its `palette` into the page's, its `stage` after the ground. Depth shows on the bottom: what swims takes its colours from `through(ramp, 3)`, what floats goes in with `carry(thing)`, for its shadow down there. Still water is mostly bottom: `sky.cover` over .2 only for a puddle |
| at a slant, open to a horizon or a shore | `slant({ layer, view })` | say how rough: `swell`, `chop`, `foam.caps`. A low eye needs long waves (`chop.len` over 10 / `squash`), or they are strokes. A boat: `float()` lifts it, `view.z(y)` is its depth, so a crest hides its keel |
| it runs along a bed you painted | `bed({ layer, path })` | the streaks carry the contrast (`streaks.amp`), not the way from bank to bank: that reads as a neon tube. Few colours, well apart |
| it comes over an edge and falls | `fall({ from: [x, y, width] })` | wide water is a `sheet` of strands, honey a `thread`; over an edge `lip`; its foot belongs in spray |
| it turns white: rapids, a weir, the foot of a fall | `fall({ rolls: { edge } })` | lies over any water. Round a boulder one `edge` on each side, and dark water right behind it: white all round reads as a beard |
| it lies on what holds it, blows off and fills again | `lie({ on })` | snow, ash, dust. It fills by itself while `falling` is over 0: when the flakes stop, set that to 0 too. A gust takes it from the edges first; `touch` leaves a dent |
| it finds its own way, mixes, is dug or dammed | `createMatter` | a floor flatter than about 10°, or it drains to a film. Poured on another liquid it spreads with a lit edge: oil does, one of your own with `creep: 0.6` |
| only its colours move | `env.cycles` | bands painted in its colours with `materialId({ unlit: true, cycle: 1 })` (`light.md` §17): no px changes hands, and a whole field of it is free |

**Fire.** The eye rests on it: `rise()` with the look `tongues()`, lower and wider than you think, three to six flat tones. It shoots out
of something: the look `points()`. It eats what it touches and water puts it out: `createMatter`. The glass of a lamp: `createLamp`. Whichever it is, ONE
steady lamp stands for its light: px that glow and move give the room nothing, or every wall would flicker. A large fire is one mass, not
a row of peaks: `size: w / 4.4`, an `along(u, t)` of slow noise so that one tongue leads and the lead wanders, and a low second fire a step
behind it that frays the foot. Fire that eats its way along a beam: `from: [[x0, y0], [x1, y1]]` is the beam, `along` a front that moves on.

**What happens once.** Designed in steps, the same every time (a shell, a drip, confetti): `staged`, a way of `createMarks`. A burst with a `light` lights the
air round it too (`aura`), and its rays stay whole until they go out: a `trail` takes a `life` only where the tail is short (a rocket, a
spark). Over water or a wet floor add `mirror`. The drawn shape of one
hit: `drawn`, another way of it. Debris that bounces and drifts: `createParticles`. A thing that flies until it hits: `createShots`. An arc that stays (a
coil, a spell, two bodies joined): `createLightning({ every: 0, flash: 0, cloud: null, … })`, then `bolt.strike({ from, to, hold: 0.6 })`; an end
`{ x, y }` is followed. A hit usually takes two of them: a drawing for its shape, a burst for what flies off. Their light: a few pools
(`createFlashPools`), never one a spark.

**What hangs and grows.** It branches: `growPlant` (leaves that make a body, `leaf: { every: 1, pair: true }`, are lit as one mass by
themselves; without a body it stays lace). Threads that are held: `createThreads`, by how: `standing`, `hanging`, `massed` to one rim,
`strung` between two places, `swung` with a weight at the end, `joined` crosswise, which is dragged, cut, ripped (`cut()` right after
building it is ragged from the start). Cloth whose folds travel: `createWaveCloth`; a sheet thrown over things, a grapple, a whip:
`makeCloth`, `makeRope`.

**How many, and has each a task?** Many are one call, `createMembers`, and `go` says how: hundreds as one shape `folding`, `wheeling`, `streaming`;
three to fifteen in good order `ranked`; ten to two hundred that walk, stop, talk, sit `walking`, at 4–16 px or, lit, at 14–50 px (`createStamps`), on
branching ways `createPathNet`; a few that perch, flee and come home `homing`. One to four that act: bodies (`characters.md` §0). Of a swarm one
sees the outline: a folding path or a hollow ball (`poses`), two or three tones by depth, not more birds. More `speed`, `wave` and `beat` make
it livelier, and make it shimmer. `rules: { rim: .75 }`: who makes way for a rock spreads out softly.

**What turns, what rolls.** In its own plane (a mill, a propeller, a gear): `createRotor`; its rows `mill`, `buckets`, `cart`, `driver`,
`helm`, `bicycle`, `tyre`, `cog`, `crank` have a body lamps shade and a pin (`pin(out)`) that a `createRod` hangs on: coupled wheels, a piston, a
pump. What goes by on wheels: `createVehicle` (§3). About its upright axis (a ship, a turret): `createStackProp`. Painted, about a pin:
`createPart`; bending or billowing: `createWarp`. What travels a path: `createDrifter`; rides at a mooring: `createBobber`; is stood on:
`createDeck` (§2.1).

**Clouds.** The sun should model it: `paintLobes` with `heaped()`, baked. Small ones drift by: `lie({ box })`, for open sky, a step or two off its tone. A
painted bank that slides: `createRowDrift`. One that creeps one way through a short loop: `loopDrift` (`scenes.md` §8.29).

### Traps all kits share

- **`colors` has the kit's own order.** Wrong order is the commonest cause of a kit that looks broken:

  | dark to light | light to dark, by role | thin to thick | other |
  |---|---|---|---|
  | threads, media, rotor, matter, growth, stages, strikes | lightning `[core, hot, glow, dim]` | soft masses: `[lit, body, shade]`, fire from its cool rim to its hot heart | swarm: nearest first · critters `[body, wing, detail]` · particles: over their life · weather: any |
- **A number you pass is px of YOUR frame**; a default follows the frame by itself (not in `createDeck`, `createFloater`, `createSafeSpot`).
- **See-through over many colours goes grey, pink or dotted in the palette snap.** Name a `ramp` (`r.registerRamps`): what the kit touches
  keeps that hue. It holds for every soft mass (`veil()`), falls, stages, lightning and every `fx` mark.
- **On another plane** (`plane: stack.planes[i]`) x, y and sizes are THAT layer's px, the tones are the plane's, nothing feels a body, and
  a lamp behind the play plane is its glass and its spill. In world px on a far layer a kit is "off its layer": `rigid.mjs` fails it.
- **Added first, driven first**: the pond before the boat, the body before what is tied to it, a clear pool before what lives in it.
- **A lamp** in front of a bare wall is `soft: true`, `intensity` .3–.5, its glass at `emissive` 90–130; by day `preset: 'day'` (`daylight`),
  or it turns a face under it into an orange blob. Its spill stays where it was set, however the bob swings: a spill is rigid.
- **A brush style shades every primitive of a `draw` of yours**: `b.style(kit.styles.round)` for the volume, then `kit.styles.flat` for seams.
- A preset is a row of data (`ROTOR_PRESETS.wheel`): copy it, change it, pass the copy. An unknown name throws. A kit of your own:
  `framework.md` §3.1.

**The bridge.** `bridgeLife(events, life, table)`: one row per event type, each output fires once per event that has a
finite `x, y` and passes `when`.

| row key | value | does |
|---|---|---|
| `puff` | `[r, speed, life?]` | a wind puff at the event, along `vx` / `dir` when it has one, else outward both ways |
| `burst` | `[name, count?, angle?, spread?]` | `particles.burst` of the type `emit[name]` |
| `strike` | `name` or `[name, { ramp, size, … }]` | that drawing of the `drawn()` marks added last without a `plane`, at the event, facing along `vx` / `dir` |
| `smoke` | `[r, dens?, heat?, vx?, vy?]` | a puff (1, 0, 0, −30) into the `air()` added last without a `plane`; with heat it rises and glows |
| `disturb` | `[r, v?]` | `life.impact`: kits bend away for a tick, hangers ring |
| `scatter` | `r` | every flock within r takes off |
| `when` | `(e) => boolean` | filter |

`splitTable(table)` → `{ feel, life }` when one table also carries `createFeel` keys (sfx, trauma, hitstop …).

### 2.1 Painted bodies and rides

A body painted as surfaces (`paintSurface`) is a sprite that `createPainted` or `createPart` moves inside the baked layer it
belongs to, and any mover can carry it (`art`). Movers on a far plane, a middle one and the water:

```js
// life: movers on planes (or stack.planes[i]); x, y in THAT layer's px
const FAR = { parallax: 0.25, z: 0.92 }, MID = { parallax: 0.5, z: 0.8 };
const mill = life.add(createRotor({ x: 500, y: 150, r: 14, preset: 'sail', colors: IRON, plane: FAR }));
const ship = life.add(createDrifter({ x: 80, y: 120, dx: 300, speed: 6, mode: 'ping', shape: 'pod', w: 40, h: 14, colors: IRON, plane: MID }));
ship.carry(createRotor({ r: 4, preset: 'prop', colors: IRON }), -22, 4);  // rides along, turning
life.add(createLobes({ moves: lie({ box: [0, 30, 900, 60], count: 7 }), colors: DUST.slice(5).reverse(), plane: FAR }));  // the light tone first
const raft = life.add(createBobber({ x: 590, y: 300, w: 30, h: 8, shape: 'hull', colors: IRON, moor: [{ x: 560, y: 304, dx: -14, slack: 0.1 }] }));
```

A body that is STOOD ON is three things moving as one: the art, a `createDeck` (its collision), and what rides along; never bob
the art and shift the actor's drawing by hand. The block is one worked case: a lift, a cart, a platform on a chain are the same three.

```js
// life: a ride. buf = bakeScene(...).buffers.surface (the play layer's PixelBuf); world = your createMoverWorld;
// hero = a createPlatformer (hero.body is its mover Actor); sea = the water kit of §1; input = your createInput
const HULL = createSprite(140, 24, { z: Z.PROP, occ: 0 });  // paint ONCE, with any painter
buildHull(HULL, { x: 0, y: 0, w: 140, h: 24, ramp: IRON, sheer: 0 });  // sheer 0: a deck to walk on is level
const hull = life.add(createBobber({ x: 436, y: 296, w: 140, h: 24, bob: { amp: 1.5, period: 5 },
  art: { layer: buf, name: 'surface', art: HULL }, moor: [{ x: 350, y: 286, dx: -66, dy: -8 }] }));
const deck = hull.carry(createDeck(world, { w: 132 }), 0, -12);  // the deck's top, from the body's centre
hull.carry(createLamp({ x: 0, y: 0, preset: 'day', fixture: 'lantern' }), -50, -26);  // glass and light ride along
const boat = life.add(createFloater({ water: sea, x: 620, w: 56, h: 14, colors: IRON }));  // AFTER the water kit
const planks = boat.carry(createDeck(world, { w: 50 }), 0, -5);
const safe = createSafeSpot(world);
function rideTick(dt, dir) {  // ORDER: the world, then life (decks move and carry), then the actor
  world.update(dt); life.actor(hero.body, hero.vx, hero.vy); life.update(dt, camera); hero.update(dt, input);
  boat.drive(planks.riders ? dir : 0); safe.note(hero.body);  // dir -1..1 while it is driven
  if (hero.body.y > 420) safe.restore(hero);  // fell out of the world
}
// a frame: life.lights(r) uploads the moved art (kit.sync); draw the rider deck.lift(x) px off the deck line
```

- **Where the art lives.** `layer` is the buffer (`baked.buffers[name]`), `name` the layer's name in `setLayers`. Behind the play
  plane give the carrier `plane: stack.planes[i]`: it is then lit, hazed and rigid as its layer is, and its deck is switched off.
- **A body the bake painted**, with everything on it: `liftArt(buf, x, y, w, h, { z: [near, far] })` cuts it out as the sprite.
- **What rides**: any kit with `moveTo` (lamp, rotor, a swung or joined thread, painted art, deck), other kits built round 0, 0. A line made
  fast to it follows by itself: `strung({ from: [350, 286], to: pathOf(hull, { dx: -64, dy: -9 }) })`. Two pieces at different rates (an
  envelope 2 px over a hull 1 px) are two movers.
- **Low sun.** Paint a big body `occ: OCC_CAST` (`light.md` §4 "What casts"), never 255: it would shade itself.

## 3. Kits together

One kit is an effect (each drawn: `assets/gallery/kits/<group>.png`); a place is several that answer each other. Each block runs on the
scene of §1 (its `life`, `wind`, `ps`, `col`, `sea`; `play` is the baked layer of the play plane, `baked.layers.find((l) => l.name ===
'play')`; CAPS are your ramps, or what the text says). A line `// tick:` or `// frame:` goes to the end of that function of §1. Import each way from its
own file; `lie` is two: `moves: lie` of `lobes/lie.js`, `way: lie` of `medium/lie.js` (on one page: one `as` another name).

**What one hands to the next** has seven forms (`ref.mjs api plugs`), so what any kit gives out fits what any other takes:

| form | made with | out of | goes into |
|---|---|---|---|
| a path `(t, out)`: x, y, turn | `pathOf(src, { u, i, dx, dy })` | a thread at the share `u`, number `i` of many, a part's tip, a mover, a motion, `[x, y]`, a function | `from`, `to` of a thread; `from` of `rise()`; `ps.emitter(type, path)`; `path` of `trailing()`, `shed()`, a drawing's `fire`, a hull of `slant()` |
| places `[[x, y, size, turn]]`, as they are when it is called | `placesOf(src, { n })` | `n` along a thread, `n` of many, what `sow()` gives (`stride: 5`), rows | `spots` of `homing()`, `from`, `to` of `placed()`, `path` of `shed()`, your own loop |
| a push `{ at, vel }` | `pushOf(a, b, …)` | winds, fields, `air()`, a flock (`createMembers`), the `current` of `cut()`, `[vx, vy]`: they add up | `push` of a particle type, of `createLobes`, of `createMarks`; `wind.join(push)`: all that feels the wind |
| ground `{ solidAt, surfaceY }` | `groundOf(src)` | a collider, a tilemap, a medium, rows, one number, a function of x | `collider` of `createLife`, `solids` of `air()`, `ground` of `createMarks` and of a load that is let down, `on` of `way: lie`, `onto` of `fall()` |
| a level `(t)`: 0 to 1 | `levelOf(src, { from, to })` | a lamp, a motion, a spring, a water line: `() => sea.surfaceY(x)`, its rows as `from`, `to` | `level` of a thread let out, of `rise()`, of `smoke.source`, of a lamp of `slant()`; `flow` of `fall()`; your own light, tone, sound |
| a look | `lookOf((b, m) => …)` | one drawing of one thing: m.x, y, turn, size, face, level, i | its `.draw` as `look` of `createMembers`; its `.mover`, `.load`, `.strike` |
| touches: row r is x, y, px/s, px wide from `kit.touches[4 * r]` on, `kit.touched` rows | `createTouches()` in a kit of your own | what came down in this tick: falling and staged marks, every medium, feet that walk or perch, a pool's types with `report: true`, a string of `placed()` let go | `touch(x, y, v, w)` of a medium, dust, a sound |

**A liquid on its way.** Bed, edge, pool: each hands the water to the next, and the foot of a fall belongs in spray.

```js
// life: a brook that falls into the pool of §1. The bed is painted; the stream runs over its px
const brook = life.add(createMedium({ way: bed({ layer: play, path: [[380, 166, 12], [520, 168, 11], [598, 171, 12]] }), colors: SEA }));  // let it begin out of sight
const drop = life.add(createMedium({ way: fall({ from: brook.end([]), onto: sea, sheet: { loose: 0.3 } }), colors: [SEA[4], SEA[5], SEA[7]],
  splash: { mark: 'froth' } }));  // it takes the water as it comes, and bends it over the edge
life.add(createLobes({ moves: rise({ from: [606, 312], w: 60, len: 44 }), look: veil({ ramp: 'MIST' }), foot: 'free', colors: DUST.slice(3, 6) }));  // it hangs free
```

**A fire in a room.** One fire, its smoke, its sparks in that smoke's air, one steady lamp. The smoke's lowest tone is the one nearest to
the wall behind it; the sparks end while they are still orange, or they read as dust.

```js
// life: a hearth
const fire = life.add(createLobes({ moves: rise({ from: [163, 304], w: 34, len: 24 }), look: tongues({ light: { radius: 110 } }), colors: HOT.slice(3) }));  // its lamp is its own
const smoke = life.add(createLobes({ moves: air({ box: [60, 40, 220, 264], renderer: app.renderer }), colors: DUST.slice(2, 5) }));
smoke.source({ x: 163, y: 276, r: 7, vy: -46, dens: 0.5 });  // from the tips of the flames up; it goes round shelves and runners
ps.emitter(ps.define({ rate: 5, spread: 50, speed: [10, 34], life: [1, 2.2], gravity: -14, drag: 0.6, push: pushOf(smoke), wander: 26, blend: 'add',
  alpha: [1, 0.9, 0], emissive: [1, 0.3], colors: [HOT[7], HOT[5], HOT[4]] }), 163, 290);  // they ride in the draught of the smoke
```

**Rain that ends on things.** Rain reads as rain where it lands: give what stands behind the street (`take: 0.2` for a roof, a stair) and the
street itself (0.6) their share of the drops, and the rest falls past. A lamp makes the drops in its light warm. Wet ground then mirrors:
`createReflection` over the same boxes (`light.md` §19). AWNING, PUDDLE, STREET, LAMP: boxes `[x, y, w, h]`.

```js
// life: a shower on a street
life.add(createMarks({ look: 'streak', alpha: 0.2, air: 'spray', go: falling({ count: 300, speed: [270, 340], size: [1, 1], len: [8, 15],
  wind: 55, splash: true, zones: [{ box: LAMP, colors: [HOT[7]], dim: 0.7 }], floors: [{ box: AWNING, take: 0.2, size: 0 },
    { box: PUDDLE, take: 0.6, splash: ['ring', 'crown'] }, { box: STREET, take: 0.6 }] }) }));
```

**A storm.** One front crosses the scene and everything bends in turn; the strike lights cloud, ground and drops because all of them read
ONE env. Far off: `plane` is the sky's layer and `on` the depths it still reaches; `key: {}` turns the lit side of cloud and hills to it, and
`cloud: { after: 1.5 }` lets the cloud glow on. The palette needs its tones: `bolt.tones` and `bolt.flashed(SKY)`.

```js
// life: a storm over the scene
wind.baseX = 40; wind.gust = 50; wind.join(createField('front', { every: 8, amp: 40 }));  // the wind of §1 gets up: every kit feels it
life.add(createMarks({ look: 'streak', alpha: 0.2, go: falling({ count: 300, speed: [270, 340], size: [1, 1], len: [8, 15], wind: 110, splash: true }) }));
life.add(createThreads({ held: joined({ box: [220, 230, 60, 40], pins: 'sides', fill: true, slack: 0.1, real: { tear: 1.6 } }), colors: IRON }));
const bolt = life.add(createLightning({ env, every: [4, 9], distance: 700, colors: [HOT[7], SEA[7], SEA[5], SEA[3]] }));
app.renderer.setEnvironment(bolt.env);  // render with ITS env from here on: yours, lifted while a strike is on
```

**A lamp in mist** shows its beam by itself (`light.md` §2), over mist that lies low. A cone needs something to end on: a
wall, a figure, the ground.

```js
// life: a hand lamp over low ground
life.add(createLobes({ moves: lie({ ground: col, span: [0, 960], seek: 200, low: 10 }), look: veil({ ramp: 'MIST' }), colors: [DUST[3], DUST[5]] }));
const lamp = (r, t) => r.addLight({ kind: 'spot', x: 60, y: 262, dir: 0.1 + 0.05 * Math.sin(t), angle: 13, edge: 24, radius: 230,
  intensity: 0.9, color: [1, 0.86, 0.6] });  // dir in radians, 0 right, π / 2 down; angle: half the cone, degrees
// frame: lamp(r, r.time);
```

**What rolls by.** The body is painted (§2.1); the wheels turn by the way it goes, it nods at rail joints and dips when it brakes, and all it
carries rides along: rods, lamps, a plume whose line (`to`) runs back from the chimney. A headlight is a spot with `scatter` at `point(dx, dy, out)`.

```js
// life: an engine and a wagon that go by. ENGINE, WAGON: sprites that face right; `rise`: their lowest px over the rail
const RAIL = 304, on = { layer: play, name: 'play' };
const engine = life.add(createVehicle({ art: { ...on, art: ENGINE }, y: RAIL, rise: 6, x: -80, span: [-160, 800], joints: 60,
  speed: [[0, 90], [4, 90], [6, 0], [8, 0], [11, 90]],  // [second, px/s]: it brakes, stands, goes on
  wheel: { preset: 'driver', r: 10, colors: IRON }, wheels: [{ dx: -24 }, { dx: 0 }, { dx: 24 }] }));
engine.carry(createRod({ pins: engine.wheels, colors: IRON }));
engine.carry(createLobes({ moves: rise({ from: [0, 0], to: [[-10, -14], [-60, -24], [-150, -27]], w: 9 }), look: veil({ ramp: 'MIST' }), colors: DUST.slice(3, 6) }), 30, -30);
const wagon = life.add(createVehicle({ behind: engine, gap: 3, art: { ...on, art: WAGON }, y: RAIL, rise: 4, joints: 60,
  wheel: { preset: 'disc', r: 6, colors: IRON }, wheels: [{ dx: -18 }, { dx: 18 }] }));
```

**A drawing for one moment**, and one that rides the hero. It is a pure function of its age: a hit-pause holds it, a replay repeats it.

```js
// life: a slash, and a bite made of teeth that close
const hits = life.add(createMarks({ go: drawn(), colors: { cold: SEA, hot: HOT }, look: {  // your ramps, and your drawings; e.u 0..1: its age
  slash: { life: 0.28, draw(b, e) { e.layer('edge');  // from over the shoulder down to the knee, thinner as it goes
    e.arc(0, 0, 44, 32, 2.4 * e.u - 1.6, 1.5 * (1 - e.u), 9 * (1 - e.u), e.tone(5 - 2 * e.u)); } },
  bite: { life: 0.3, draw(b, e) {
    for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) e.shard(i * 6, s * 16 * (1 - e.u), i * 6, s * 5 * (1 - e.u), 4, e.tone(5 - 3 * e.u)); } } } }));
hits.fire('slash', 12, 12, { path: hero.box, face: 1 });  // x, y: from the body it rides to the hand
hits.fire('bite', 320, 280, { ramp: 'cold' });
```

**A blow that breaks something.** The tilemap decides what breaks, the wall shows it, a strike has the shape of the blow, the fluid is the
dust, `behind` the pale curtain of it that stands in the hole, the bridge ties them to the event the game emits. What breaks in one tick shares
its pieces: a collapse that eats on a tile at a time makes gravel, so let it go in a few deep steps. A vase, a lamp, a pane is a tilemap of its
own, and `support` is what holds it.

```js
// life: a wall that breaks. After the block "a slash": its `hits`. The tiles are BREAKABLE: createTilemap(parseGrid(rows, { x: [TILE.BREAKABLE, 1] }))
hits.define('burst', { life: 0.2, flash: [60, 0.8], draw(b, e) { e.layer('body');  // px along the blow and across it
  for (let i = 0; i < 9; i++) { const a = 2 * e.rand(i) - 1, r = 6 + 34 * e.u; e.shard(r * Math.cos(a), r * Math.sin(a), (r + 9) * Math.cos(a), (r + 9) * Math.sin(a), 2, e.tone(5 - 3 * e.u)); } } });
const puff = life.add(createLobes({ moves: air({ box: [200, 60, 260, 260], renderer: app.renderer }), colors: DUST.slice(2, 5), z: 0.39 }));  // before the wall
const curtain = life.add(createLobes({ moves: air({ box: [200, 60, 260, 260], renderer: app.renderer, solids: { solidAt: () => false } }), colors: DUST.slice(4, 7) }));
const wall = life.add(createFracture({ layer: play, renderer: app.renderer, tilemap, fluid: puff, behind: curtain }));  // a facade: front: [y0, y1]
world.addGround(wall);  // world: your createMoverWorld; actors stand on the rubble
bridgeLife(app.events, life, { blow: { strike: ['burst', { ramp: 'hot' }], disturb: [40, 120], scatter: 160 } });
app.events.on('blow', (e) => wall.smash(e.x, e.y, 28, 160, -20, 3));  // near an edge: inside a wall stones have no way out
```

**A crowd that has seen something.** Confetti is a stage, the crowd looks up at it, the light of the burst reaches walls and sky.

```js
// life: confetti over a crowd. FOLK: [{ skin, hair, top, topLit, legs }, …]
import { FLOWER } from './rows/marks.js';  // a ready row, not a ramp
const show = life.add(createMarks({ row: FLOWER, colors: { gold: HOT, blue: SEA }, go: staged({ stages: {  // its shell; in an open sky: style: { z: Z.BG3 }
  confetti: { burst: 40, speed: [30, 90], gravity: 40, drag: 1.5, life: [2, 3], light: { radius: 120, intensity: 0.8, life: 0.5 },
    mark: (fx, m) => fx.rect(m.x, m.y, 2, 1 + (m.i & 1), m.color) } } }) }));
show.fire('shell', 320, 300, { to: [320, 90], ramp: 'gold', then: 'confetti' });  // climbs to `to`, opens there, comes down
const people = life.add(createMembers({ go: walking({ on: { y: 304, depth: 8, seats: [[96, 301]] }, watch: [320, 90] }), count: 60, colors: FOLK }));
people.gather(320, 304, 90, 24);
const gi = env.gi ??= {}, calm = [...(gi.sky ??= [0, 0, 0])];  // a high burst lights a scene evenly: through the sky's light, which is linear
// frame: for (let c = 0; c < 3; c++) gi.sky[c] = calm[c] + 0.5 * show.flash[c];
```

**A place that lives by itself.** A shoal that parts for a hunter, a plant over a wall, frost on a pane, a torn sail: each is one line, and
each takes its tones from the plane it is on.

```js
// life: a shoal and its hunter, a plant, a torn sail
const shoal = life.add(createMembers({ go: streaming({ box: [40, 40, 560, 150] }), count: 500, look: 'dash', size: [2, 5], colors: [SEA[6], SEA[4], SEA[3]] }));
shoal.chase(0, (t, out) => { out[0] = 320 + 200 * Math.sin(t); out[1] = 110; }, 40);  // moved by hand: again every tick
const vine = life.add(createGrowth(growPlant({ root: [480, 304], cling: col, seed: 3 }),
  { ramp: VINE, leafRamp: GRASS, layer: play, renderer: app.renderer }));  // rooted beside a wall it climbs; vine.to(0.5), vine.wilt()
// frost, a crack, veins, coral: growPlant({ leaf: false, … }); lines you give (a route, writing): growPlant({ stems })
const sail = life.add(createThreads({ held: joined({ box: [380, 60, 80, 60], pins: 'corners', fill: true, real: { tear: 1.5, shear: true } }), colors: IRON }));
sail.cut(384, 84, 430, 96);  // a blade; a blow rips it: life.impact(x, y, r, v)
```

**Stuff that reacts.** Where two materials meet the kit does the rest; what you give is where it comes from and where it goes.

```js
// life: lava that meets water. Solid px of the layer are stone; where the two meet: rubble and steam
const matter = life.add(createMatter({ x: 0, y: 160, w: 640, h: 200, layer: play, renderer: app.renderer,
  colors: { lava: HOT, water: SEA, gravel: IRON, steam: DUST.slice(5), honey: DUST }, materials: { honey: { like: 'oil', pace: 2 } } }));  // honey: one of your own
matter.fill(40, 280, 160, 24, 'water');
matter.source({ x: 120, y: 166, w: 5, h: 3, put: 'lava', rate: 0.4 });  // a spout, until .on = false; dig, blast, paint a fire
matter.paint(420, 180, 9, 'honey');
```

What you dig opens on the wall behind it: `cut: { behind: wall, ramps: [SOIL] }` rims the hole and shades `wall` as its bake did for the caves
that were there. `clear: true` in a liquid's row shows what lies in it, darker with depth. Seen a little from above (an aquarium, a trough, a
cutaway): `above: { front: 12, back: 14, round: 7 }`, WITHOUT `layer`; fill the walls' cells with `'wall'` and paint the rock yourself
(`slabAt`). Pools and heaps then show their tops, and there are ponds in the heaps.

**A pool you can see into, from the side** (from above: the way `above`). Add it before what lives in it: stones and legs under the line then
waver. Weed gets a `createLife` of its own, whose wind is the current; bubbles end at the surface.

```js
// life: a pond you can see into
app.renderer.registerRamps({ POND: SEA });
const pool = life.add(createMedium({ way: cut({ edge: [80, 200, 300], depth: 70, clear: { tint: 'POND' }, net: true, current: 12, foam: true }),
  colors: [SEA[2], SEA[4], SEA[7]] }));
const under = createLife({ wind: createWind({ gust: 0, fields: [pool.current] }), view: [640, 360] });
under.add(createThreads({ held: hanging({ edge: [120, 200, 60], len: 40 }), wind: 3, colors: GRASS }));  // weed wants a `wind` of 3 or more
const wet = col.waterAt;
col.waterAt = (x, y) => wet(x, y) || pool.solidAt(x, y);  // the pool is water up to its moving line
const bubble = ps.define({ rate: 4, spread: 20, speed: [10, 22], life: [4, 5], gravity: -40, drag: 1.5, wander: 30, size: [1, 3], alpha: 0.8,
  colors: [SEA[7]], push: pool.current, dieInAir: true });  // gone where the collider has no water
ps.emitter(bubble, 180, 262);
// tick: under.update(dt, camera);
// frame: under.draw(r.batch, 0, r.camera); under.draw(r.batch, 1);
```

**Winter and heat in one picture.** What falls, what lies, what rises: three kits, three jobs.

```js
// life: snow that lies on the ground, steam over a pot
import { SNOW } from './rows/marks.js';  // a ready row, not a ramp
const flakes = life.add(createMarks({ row: SNOW, go: falling({ density: 0.5 }), ground: col, colors: [DUST[7]] }));  // it stops: flakes.setLevel(0), snow.falling = 0
const snow = life.add(createMedium({ way: lie({ on: col }), colors: [DUST[4], DUST[6], DUST[7]] }));  // shade, body, lit; a gust strips it
life.add(createLobes({ moves: rise({ from: [478, 262], w: 40, len: 90 }), look: veil({ ramp: 'MIST' }), colors: DUST.slice(3, 6) }));  // thin → dense
```

What the recipes leave out, and what costs time:
- **Under a roof** nothing falls; `kit.refresh()` tests again after a room changed. A default `createTilemap` is solid above its
  grid, which roofs the whole map: outdoors give the collider `createTilemap(grid, { walls: false })`, or only the far sheets show.
- **Weather is air**: `rigid.mjs --noair` leaves weather, stages, trails, masses one looks through and beams out (`checks.md` §4). A far sheet's default z
  assumes the three default bands: with a `layerStack` give it a plane's `parallax` and a z just in front of it.
- **Touches** (the table above): read them after the kit's update; whose row r is, `kit.touchedBy[r]` says.
- **A plane in perspective** (`lying`): keep `near` > `far`, that is the depth; its marks sit ONE STEP LIGHTER on the crest they
  ride (`{ go, colors } = crestRows(plate, { tone: 'spark', thick: true })`, plate: what `massField` returned, then `go: lying(go)`), or no px
  changes (`scenes.md` §2.2).

## 4. Loops versus games

**In a SEAMLESS loop (t = T equals t = 0) `createLife({ loop: T })` and `createWind({ loop: T })` run every kit
closed-form; what is SIMULATED (matter, particle pools, ropes, torn cloth, a wall that breaks) loops through
`createStitch`.** Games and films replayed from 0 simulate freely, and make `scene.time(t)` reset and replay ticks.

```js
// life: a seamless loop of T seconds, with rain
const T = 6;
const loopWindT = createWind({ x: 14, gust: 22, seed: 3, loop: T });
const loopLife = createLife({ wind: loopWindT, collider: col, view: [640, 360], seed: 7, loop: T });  // col: what the rain lands on (§1)
loopLife.add(createThreads({ held: hanging({ edge: [300, 96, 90], len: 34, marks: 0.5 }) }));
loopLife.add(createThreads({ held: swung({ from: [420, 80], len: 46 }), row: LANTERN, loads: { light: { color: 0xffc890, model: 'flame' } } }));
loopLife.add(createMarks({ alpha: 0.5, go: falling({ count: 90, angle: 98, speed: [280, 330], size: [1, 4], splash: true }) }));
// scene.time(t): replay the ticks of t mod T from a reset (tick T is tick 0, so the seam is the same state)
const N = Math.round(T * 60);
function seek(t) { loopLife.reset(); for (let i = 0, n = Math.round(t * 60) % N || N; i < n; i++) loopLife.update(1 / 60, camera); }
```

```js
// life: a simulation in the same loop (the block before it): a fountain that bounces off the scene
const jet = createParticles({ capacity: 512, seed: 3, types: { drop: { rate: 60, angle: -90, spread: 14, speed: [130, 170], gravity: 320, life: [0.8, 1.2],
  size: [2, 2], colors: [SEA[6], SEA[4]], collide: 'bounce' } } });
jet.emitter(jet.types.drop, 200, 300);  // every emitter before bake()
const stitch = createStitch({ T });
stitch.add(loopWindT);  // first what the kits read: wind, Fields
stitch.add(jet, () => jet.update(1 / 60, col, loopWindT.sample));  // your own tick of a kit
stitch.bake();  // once, at load; then stitch.step() in update, stitch.seek(t) in scene.time(t); draw as always
```

- **What closes by itself** travels whole laps, waves and patterns a loop, so a short T changes speeds: a drifter slower than one lap goes
  there and back, a swarm on a long path is faster than `speed` says (`rows` moves on by whole places and keeps it), a slow cloud sways
  (`loopDrift` goes one way). Critters do not flee, disturbers and puffs are ignored, `fire()` throws: give a `schedule`.
- **What piles up or runs out** needs a drain, or an end inside the loop (`wall.mend`); a steady plume a `blend` of 4 s. `stitch.report()` and
  the console say when a loop cannot close well. Marks that meet nothing need no stitch: every way of `createMarks` closes, `trailing` and `shed` if
  their `path` is a function of t that comes round (a `pathOf` of a kit keeps its last places, for games).
- `createLife({ loop })` and the wind's `loop` must be the same number (it throws otherwise). Light and shadow in a loop: `light.md` §8.
- One-time events inside a loop (a lamp lit at second 2 and out by second 5) are stepped clocks: `scenes.md` §8.29.

## 5. Counts and budgets

`life.stats` (`__px.life`: the object, or a function that returns it): `kits` in the manager, `active` on screen
this tick, `reactive` of those that react to bodies, `lights` submitted, `particles` alive, `moved` px last tick,
`reacted` reactions since the reset.

| check (`round.mjs`) | passes when | applies to |
|---|---|---|
| `life`: a manager, live kits, reaction | the page sets `__px.life = () => life.stats`; `active` ≥ 6; a game: `reactive` > 0, and `reacted` > 0 after a piloted run (`--step`, `--t`, `--input`) | game, loop, film |
| `kits`: whose work it is | at least one thing in the manager is a kit of the engine; the row names your own. With none, the `Calls` line of `DECISIONS.md` says why, thing by thing | game, loop, film |
| `motion cover` | at a still camera for 2 s (`--still`), ≥ 45 % of 16×9 screen tiles and ≥ 20 % of each depth plane change; static regions are named ("upper third: static") | game, loop, film |
| `motion by area` | every plane over 8 % of the frame moves on its own surface: ≥ 6 % of its px change during the sample (under that it "barely moves", under 1 % it is static, and a STILL MASS warning names it). A sea or a sky crossed by one small mover is still dead | game, loop, film |

A miss moves the lever "life: motion and reaction" up (`process.md` §9.1).

| budget | value |
|---|---|
| kits updated / drawn / lit | within `S.px(40)` / `S.px(96)` / `S.px(160)` of the view; a culled kit keeps its state, a lamp keeps stepping, also one that swings, ambience and pours stop emitting |
| lamps lit per frame | the kits set no limit of their own (`maxLights` sets one); the renderer's budget chooses, fades and names what it leaves out: 12 lights in full, up to 16 (`env.lights.budget`, `light.md` §2), and a flame lamp is 2 |
| spill areas | 8 (`env.areas`, `maxAreas`), with your own; never culled by the view. Past 8 the first added win, with one console warning |
| blades / strands | 48 per patch / about 18 per 100 px: several patches, not one long one |
| disturbers | 16 a tick (`createLife({ disturbers })`): bodies, impacts, gusts |
| particles | the pool you made (`capacity`); weather takes none of it |
