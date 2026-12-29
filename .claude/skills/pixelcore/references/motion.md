# Motion: animating any shape

**Read this when:** something in the frame should move and no kit is named after it; a moving thing boils, pops,
slides, tears or moves like a machine; five things sway with five different rhythms; you have a clip, a GIF or a
sentence describing a motion and need it in the engine; a loop does not close; a far plane re-forms when the camera
moves.

**Contents:** [1 The method](#1-the-method) · [2 Split the thing](#2-split-the-thing) ·
[3 The operators](#3-the-operators) · [4 Fields: one force, many readers](#4-fields-one-force-many-readers) ·
[5 Secondary motion](#5-secondary-motion) · [6 Timing from observation](#6-timing-from-observation) ·
[7 Cycles and states](#7-cycles-and-states) · [8 The laws of motion here](#8-the-laws-of-motion-here) ·
[9 Light that follows](#9-light-that-follows) · [10 See it, measure it](#10-see-it-measure-it) ·
[11 Failures and what fixes them](#11-failures-and-what-fixes-them) · [12 Where the kits fit](#12-where-the-kits-fit) ·
[13 A scene that changes over a long loop](#13-a-scene-that-changes-over-a-long-loop)

Sources: `assets/engine/live/field.js`, `live/painted.js`, `live/life.js`, `anim/motion.js`, `anim/gait.js`,
`anim/states.js` (options: header, doc comments). Everything is exported from `./engine/pixelcore.js`. Lengths you
pass are px of your own frame (`S.px`, `S.len`: `references/primitives.md`, Sizes that scale); seconds, Hz, degrees
and ratios never scale. Each example names a subject only to make the code readable; the operators do not know it.

## 1. The method

Animation here is not drawing frames. It is choosing, for each painted shape, an operator and what drives it.

**Split** the thing into pieces that move against each other (§2). **Choose an operator** per piece by how it is
held: rigid about a point, bending from a held edge, travelling, cycling (§3). **Share the driver**: everything
pushed by the same cause reads the same field (§4). **Add follow-through**: what hangs from a moving thing lags it,
overshoots and settles (§5). **Time it from observation**: a period, two extremes, an order of parts (§6).
**Check the laws** (§8) and look at a contact sheet (§10).

Decide what moves BEFORE painting: a piece that will turn needs its own art and a pivot; a piece that will bend needs
a held edge and nothing rigid painted across it. What will never move stays baked, which costs nothing per frame.

## 2. Split the thing

Look at the reference clip, or imagine the thing pushed by hand, and mark:

| question | answer becomes |
|---|---|
| which pieces keep their shape while they move? | one `createPart` each, with its own art |
| where is each one held? | its `pivot` (art px) |
| what does each hang from? | its `parent` and `at` (px from the parent's pivot) |
| which pieces bend instead? | one `createWarp` each; thin cloth held on one edge is wave cloth (§3) |
| does it bend sideways or up and down? | `axis: 'rows'` (hangs or stands: rows slide sideways) or `'cols'` (stretched sideways: columns slide up and down) |
| which edge of a bending piece is fixed? | `pin`: `top` or `bottom` with `'rows'`, `left` or `right` with `'cols'`; `ends` or `none` with both |
| what pushes it? | a field (§4), a motion (§6), its parent's movement (§5), a passer-by (`react`) |
| what rides on it? | `life.attach(child, parent, dx, dy)` |

How to get the pieces: paint each into its own sprite (`createSprite(w, h, { z })`, then `paintSurface` as on a
layer), or paint the whole thing into the layer and cut pieces out (`liftArt(layer, x, y, w, h, { z })`); a warp can
lift its own rect. Split at the narrowest place (a joint, a neck, a hinge, a knot); three to five pieces carry most
things.

**A turned piece** (`turnArt`, what `createPart` pre-turns per step) is the art re-drawn on the px grid with no new
colours, its outline, bevel and dots kept; quarter turns are exact. How it does so: `ref.mjs api turnArt`. What stays: an edge at an
angle is a stair of whole px (15°: runs of 3 and 4 px); a piece no thicker than 2 × `rim` px (4 by default) is all rim and
keeps the nearest px, so an arm of 3 or 4 px takes 2 px outlines or `turn: { rim: 1 }`. `formRidged` in ONE direction is one
tone where its ridges run along the key's direction on screen (two windows of about 15° in a full turn); a `'ridge'` bevel
keeps a lit and a shade face of 15 % or more at every step.

## 3. The operators

| operator | signature | moves | notes |
|---|---|---|---|
| rigid move | `createPainted({ layer, name, art, x, y })` → kit with `.moveTo(x, y)`, `.tiltTo(shear)`, `.flip(on)` | painted art in whole px inside its layer | the art keeps its normals, depth, occluder, emission and material, so it is lit like the layer, but for baked shade (§9) |
| part | `createPart({ layer, name, art, x, y, pivot, parent, at, angles, turn, inherit, angle, tip, mode, z, tilt, react, plane })` → kit with `moveTo`, `.turnTo(deg)`, `tiltTo`, `flip`, `.follow(src, o)`, `.point(dx, dy, out)`, `.tip(out)`, `.settle()` | rigid art about a pivot, optionally hung from a parent | `angles`: steps in a full turn (16 … 32 for a part that swings; 0 = never turns, upright under a turning parent), each pre-turned once and kept (`turnArt(art, deg, pivot, { rim, clean })`, the part's `turn`: re-drawn on the px grid, rings kept (§2), normals turned: a flat face stays ONE tone at every step, so a piece that turns gets relief of its own, a `'ridge'` bevel or `formRidged`); a step changes only when the angle is well into the next. A part that turns STEADILY limps unless fps × seconds per turn / angles is whole: `angles: loopAngles(T, { fps })` (6 s a turn at 30 fps: 20, 30, 36, 45 or 60, not 16, 24, 32, 48). In depth: `createStackProp` |
| warp | `createWarp({ layer, name, x, y, w, h, field, axis, pin, amp })` → kit with `.stretchTo(s)`, `.remove()` | a rect of painted px, row by row or column by column, in whole px | `amp`: the most px a line may leave its place; neighbours differ by 1 px at most, so nothing tears. Lines keep their length and the wind pushes them all alike: a warp leans and sways, it never billows (next row). Many at once (reeds): `pieces: [{ art, x, y }]` in ONE kit. A moved line's hole is healed from the backdrop's own bytes |
| a mass that billows | `createWarp({ art, axis: 'both', field, amp })` | every px both ways: a bank of cloud, a crust of lava | paint the mass once and carry it: anew, its facets jump. The field: two slow waves across each other, each longer than 4 × `amp`, or it folds. `drift` slides art that tiles |
| wave cloth | `createWaveCloth({ cols, rows, w, h, pin })`, `waveClothAt(C, cyc, o)`, `waveClothDraw(r.batch, C, x, y, ramp)` | quads drawn each frame: folds travel, free edges ripple | THIN CLOTH PINNED ON ONE EDGE (a flag, a curtain, a sheet on a line) is this, never a warp. Folds are bands of tone as deep as `amp` × `waves` / w: `amp` 0.1–0.15 × w (under 0.05: a flat panel). Closed form; settings: `references/characters.md` §20 |
| field | `createField(kind, o)`, `fieldSum(...fields)`, `fieldOf(fn, { hz })` | nothing: warps, parts and reflections read it | §4 |
| driver | `createDriver({ motion, to, hz })` | calls `to(values, t)` each tick on the scene clock | add it BEFORE the kits it drives; `hz: 15` holds values "on twos"; from music: `scoreMotion` (`sound.md` §9) |
| motion | `motionOf(desc)` → `{ at(t, out), .value(t, i), .snap(T), period, channels }` · `motionFromSamples(samples, { fps })` | nothing: a function of time | §6; in a loop: `.snap(T)` |
| cycle | `createCycle(n, o)`, `cycleStep(C, movedPx, dt)`, `cycleLimb(C, i, out)`, `cycleWave(C, i)`, `cycleDown(C)` | a phase per limb | §7 |
| states | `createStateBlend(names, { blend })`, `createBodyStates(o)` | weights between named poses | §7 |
| carrying | `life.attach(child, parent, dx, dy)`, `life.carrierOf(kit)` | any kit rides any kit that has a place, its lights and particles with it (a spill stays where it was set) | add the parent first; build the child where it should stand now |
| camera cut | `camera.place(x, y)`, `camera.placeCentre(cx, cy)` | the camera, no easing | zones and framing are not applied |

Every kit joins the life manager (`life.add(kit)`), which steps and composes it. Painted pieces (`createPainted`,
`createPart`, `createWarp`, `createRowDrift`) hold px of their layer: before a scene REBUILDS its world call
`.remove()` on each, children first, so the layer is its bake again.

```js
// motion: parts on a pivot, wave cloth, one shared field
const S = setFrame(270, 480), W = S.w, H = S.h;  // a portrait frame; every length follows it
const layer = new PixelBuf(W, H); layer.name = 'surface';  // in a project: baked.buffers.surface, and name: 'surface' on each kit
const GREY = rampFrom([0x18181c, 0x60646c, 0xc8ccd0], 7);
paintSurface(layer, shapeRect(0, 0, W, H), formFlat(), { ramp: GREY, body: 2 }, { z: 0.56 });  // the wall behind
const life = createLife({ view: [W, H], seed: 1, wind: createWind({ x: S.len(25), gust: S.len(40), seed: 5 }) });
const air = life.add(createField('wind', { amp: S.px(3) }));  // the ONE wind, as px of push

const aw = S.px(60), ah = Math.max(3, S.px(4)), ARM = createSprite(aw, ah, { z: 0.46 }), AR = shapeRect(0, 0, aw, ah);
paintSurface(ARM, AR, formBevel(AR, { profile: 'ridge' }), { ramp: GREY, body: 4 });  // two faces: each step re-lit
const sw = S.px(40), sh = S.px(28), BOARD = createSprite(sw, sh, { z: 0.44 }), BR = shapeRect(0, 0, sw, sh);
paintSurface(BOARD, BR, formRidged(formBevel(BR, { width: 2 }), { along: 'u' }), { ramp: GREY, body: 5 });  // boards as relief
const arm = life.add(createPart({ layer, art: ARM, x: S.fx(0.25), y: S.fy(0.2), pivot: [1, ah >> 1], angles: 32 }));
const sign = life.add(createPart({ layer, art: BOARD, parent: arm, at: [aw - S.px(8), 1], pivot: [sw >> 1, 0], angles: 32, inherit: false }));
sign.follow(air, { f: 0.9, z: 0.12, gain: 5, drag: 0.3 });  // swings in the wind, and when the arm jerks

const dw = S.px(44), drape = createWaveCloth({ cols: 12, rows: 16, w: dw, h: S.px(70), pin: 'top' });
const HANG = { amp: 0.12 * dw, waves: 1, swing: S.px(3), swingPhase: 0 };  // amp from the cloth's width
const S_CLOTH = makeStyle({ z: 0.46, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat' });
function drawDrape(r, T) {  // in render, each frame; T = the loop, s
  HANG.swingPhase = cycle(r.time, T, 1); waveClothAt(drape, cycle(r.time, T, 2), HANG);
  r.batch.style(S_CLOTH); waveClothDraw(r.batch, drape, S.fx(0.6), S.fy(0.3), GREY);
}
```

## 4. Fields: one force, many readers

A field answers "how far is a point pushed, now". It is not a thing; it is what things read. A hanging board, a drape,
a row of stalks and a reflection that read the SAME field lean together, and a new thing is animated by handing it
that field.

| kind | for (options, defaults, extra methods: `ref.mjs api live/field`) |
|---|---|
| `'wind'` | the scene's wind as px of push; the default driver of everything that gives to air |
| `'wave'` · `'noise'` | a travelling sine: a swell, a current · drifting noise: heat, a shuffle |
| `'ripple'` | a row of coupled springs: a liquid line, a taut membrane, a slack deck |
| `'pulse'` · `'front'` | a ring that pushes what it passes: a shock · a gust in a line across the scene |
| `'vortex'` · `'orbit'` | a whirl, fastest in the middle · everything round one point together |
| `'home'` · `'curl'` | marks drawn into a point again and again · eddies: motes, plankton, ash |
| `'disturb'` | the bodies and impacts of this tick; pair it with a spring |

Every kind takes `hz` (7.5) and `unit`. A field has five readers' methods: `at(x, y, out)` (smooth dx, dy: feed a
spring or a part), `rows(y0, n, x, out)` (the whole-px sideways shift of n rows, held), `cols(x0, n, step, y, out)`
(the lift of n columns, held), `.vel(x, y, out)` (px/s, for what is simulated) and `update(dt, ctx)`
(`life.add(field)` does it). `fieldSum(a, b, …)` adds fields;
`fieldOf((x, y, t, out) => …)` wraps a function of your own for a force no kind names (keep it closed-form and it
loops when t does).

Who reads a field: `createWarp` (rows or columns), `createPart.follow` (the push at its pivot), a reflection
(`createReflection({ field })`, `bakeReflection({ field, t })`: `references/light.md`, Reflection), a liquid surface
(the `field` of a `createMedium` seen `cut` is its own spring row as a field), and any kit of your own through `at`.

**Marks and bodies.** A mark stands at its place + `at(its place)`: closed form, so 2,000 of them loop. What is
simulated takes the field's speed: `fieldWind(f)` for ropes and chains, `push: f` in a type of the particle pool, `sumWind(a, b)`
for several. What the whole scene should feel goes INTO the wind: every kit and rope then leans with it, and each particle type with a `wind` over 0.
`createWind({ x: 20, gust: 12, loop: T, fields: [createField('front', { every: T, t0: 3 })] })`: a gust that crosses at
second 3. `shelter: { collider }`: the lee of rocks and walls is calm; far planes keep the open wind (`wind.open`).

**One wind.** Build one `createWind` for the scene, hand it to `createLife`, and make one `'wind'` field from it.
Everything that gives to air reads that field or the wind itself. The reason is perceptual: gusts that arrive at
neighbouring things in order read as weather; unrelated sines read as machinery. Vary the RESPONSE per thing (its
`gain`, its spring's `f`), never the source.

## 5. Secondary motion

What hangs from a moving thing does not move with it; it chases it.

```js
part.follow(src, { f, z, gain, drag, channel })
```

`src` is a field (the sideways push at the pivot × `gain` degrees per px), a motion (`channel` picks the value), a
function `t => deg`, or `null` (off). `f` is the spring's frequency in Hz (1.2), `z` its damping ratio (0.25: a few
swings; 1 = no overshoot), `drag` how hard it is thrown back when its pivot accelerates (0.2), so a hung
thing lags the thing it hangs from. The free end goes with a push: what stands on its pivot leans, what hangs swings
its foot. In a seamless loop it goes straight to the target (no simulated state).

Tune by the thing's weight and length, not by taste: heavier or longer → lower `f` (a pendulum's period grows with
the root of its length; `periodOf(lengthPx, seed, k)` gives a period from a length); stiffer or more damped (thick
cloth, a thing in liquid) → higher `z`; lighter → more `gain`. Down a chain of parts each one further out trails by
5 … 12 % of the cycle and travels further.

Soft things follow through too: a warp's `bend` (1.5) makes the free end move most; `react: { reach, gain, f, z }`
lets bodies and impacts push it and a spring bring it back. Cloth that ripples in closed form: `references/characters.md`
§20; rope, chain and cloth that react to hits: its §10.

## 6. Timing from observation

Do not invent a sine. Watch the thing (a clip from the user, a reference GIF, a video you find, the motion you can
picture), and read off four things:

| read | how | becomes |
|---|---|---|
| the PERIOD | count frames between two like poses, divide by the frame rate | `period` (seconds) |
| the EXTREMES | the two poses furthest apart: their difference is 2 × amp, their middle the bias | `amp`, `bias` |
| the TIMING between them | as long out as back = `'sine'`; lingers at the ends = `'hold'`; quick out, slow back = `skew` 0.2 … 0.35; never slows = `'linear'`; touches down and leaves at speed = `'bounce'`; anything else: `(c) => -1 … 1` | `ease`, `skew` |
| the ORDER of parts | the part nearest the driver leads; each one out trails | `lag`, `parts` |

Then one of three ways in, one way out (`M.at(t, out)`, `M.value(t, i)`):

```js
// motion: described, keyed, measured
const SWAY = motionOf({ period: 2.4, amp: [9, 14, 20], lag: 0.08, ease: 'hold', parts: 3 });  // three parts, each 8 % behind
const PECK = motionOf({ keys: [[0, 0, 0], [0.5, -4, 0], [0.62, 22, 3], [0.7, 22, 3], [1.1, 0, 0]], lag: [0, 0.04] });
const DROP = motionOf({ keys: [[0, 0], [0.12, 6], [0.4, 0]], once: true, ease: 'out' });  // a one-off action
const ys = Array.from({ length: 36 }, (_, i) => 5 * Math.sin((i / 12) * 2 * Math.PI) + 2);  // tracked in a 12 fps clip
const fit = motionFromSamples(ys, { fps: 12 });  // → { period, amp, bias, phase, lag, skew, fit }
life.add(createDriver({ motion: SWAY, hz: 15, to: (v) => arm.turnTo(v[0]) }));  // on the scene clock, on twos
```

- `motionFromSamples` needs about two cycles. `fit` under 0.5 means the samples were not periodic: key the motion by
  hand instead. To get samples: `refkit frames <video> <dir> --fps 12 --sheet sheet.png`, then read one point's
  position off each frame.
- `steps` (in the description) or the driver's `hz` holds the result to a few poses per cycle: 6 … 12 poses read as
  drawn animation, more read as a tween.
- **A hit, a full turn.** `{ contact: true }` at the end of a key's row: the value arrives at full speed and stops dead (`[0.5, 0, { contact:
  true, rebound: 0.3 }]` hops off); `wrap: 360` on `motionOf` or `createKeyLoop` lets an angle go all the way round and closes the loop.
- `M.snap(T)` makes the period divide a loop of T seconds. Values are plain numbers: the motion does not know whether
  they are px or degrees, so px amplitudes are yours to scale (`S.px`, `S.len`).
- With no clip at all, time it from physics and say so: a pendulum by `periodOf(L)` (§5); a
  thing falling covers its own height in a few frames; living things breathe every 3–5 s and blink every 2–6 s.

A video reference is the authority for phase order, relative amplitude and what follows what. It is not the authority
for absolute speed (clips are retimed) or for design (`references/translate.md`).

## 7. Cycles and states

**A cycle** is one phase with an offset per limb, advanced by distance (feet that do not slide), by time (a flap, a
pulse), or both. It works for any number of limbs.

```js
// motion: a cycle for any limbs, and states to blend
const C = createCycle(6, { pattern: 'alternate', halfStride: S.px(5), stance: 0.6, lift: S.px(3) });  // six limbs: two tripods
const FOOT = { x: 0, y: 0, planted: false };
const B = createStateBlend(['closed', 'open', 'rattle'], { blend: 0.2 });
B.go('open');
const camera = { x: 0, y: 0 };
function tick(dt, r) {  // one fixed tick, then the frame's compose
  cycleStep(C, S.len(30) * dt, dt);  // moved px this tick → the phase
  cycleLimb(C, 0, FOOT);  // FOOT.x ahead of the hip, FOOT.y lift (− = up), FOOT.planted
  B.update(dt);  // B.w: one weight per name, summing to 1
  life.update(dt, camera);
  life.lights(r);  // composes what moved and uploads the changed rects
}
```

`pattern`: `'alternate'` (each limb half a cycle from its neighbours: 2 walk, 4 trot, 6 are tripods), `'wave'` (a wave
runs down the limbs: `waves`, `sides`, `across`), `'sync'` (all together), a named gait, or the offsets themselves.
`stride` is px travelled per cycle (default: the no-slide length `2 × halfStride / stance`); `rate` adds cycles per
second. `cycleWave(C, i)` gives −1..1 for a flap or a pulse; `cycleDown(C)` says how many limbs are planted.

**States.** `createStateBlend(names, { blend })` is the bare cross-fade under any state machine: `.go(name)` sets the
standing state, `.play(name, dur)` a one-shot that returns, `.mix(out, poses)` blends pose vectors. `createBodyStates({
poses, size, stride, … })` is the machine for any body plan (`BODY_STATES`: idle, travel, air, land, slide, wall,
climb, sit, swim, with fallbacks; `.act(name, dur)` for a one-off); the pose vector means whatever your plan says it
means. `createHero({ body, plan })` takes a body and a BODY PLAN (plain data:
the poses of that kind of body, its `stride: [slow, fast]`, and an `apply` function that writes a blended pose
vector to the body) and reads a controller's anim record each tick. Two plans ship: `quadrupedPlan(Q, { poses })` for a body on four legs (a walk that lengthens into a bounding run, jump, land,
slide, wall cling, climb, swim, sit; `QUAD_POSE` names its vector's slots) and `bipedPlan`, which
`createHero({ body, machine: 'body' })` uses to put one on two legs on the same machine (it gains slide, wall and swim). A plan
of your own fills its vector from the machine's typed slots (`BS.PHASE`, `BS.AIRK`, `BS.STRIDE`, `BS.TURN`, …);
states with no pose fall back, so start with idle and travel (the recipe: the header of `anim/bodyplan.js`).
Bodies, rigs and views: `references/characters.md`.

Rules for any cycle: read the silhouette in profile first; make the two extremes differ by at least 3 px at the size
drawn (less does not read as motion); plant a foot for its whole stance (`FOOT.planted`: no sliding); give every
action an anticipation, a held key and a settle, even at two frames each.

## 8. The laws of motion here

| law | why | how the operators keep it |
|---|---|---|
| **Whole px.** Nothing is placed or resampled at a fraction | a shape moved by half a px is redrawn with different px every frame: it shimmers | parts and painted art move in whole px; warps shift whole-px runs; `rows()` returns integers; the body plans round the body's ride, so their `J` anchors and the small rigid marks hung on them keep one silhouette (`smooth: true` is for a body of 80 px or more) |
| **Held steps.** Soft motion changes a few times a second, not every frame | px that change every frame with no tone travelling read as boil | fields hold `rows` / `cols` for `1 / hz` s (7.5 by default; 6 … 12 reads best); drivers take `hz` |
| **No pop.** A state never changes in one frame unless it is a cut | a jump of more than a couple of px with no in-between reads as a glitch | parts change step with hysteresis (in a loop: the nearest step, a function of time); states cross-fade over `blend`; things enter and leave behind an occluder, off frame or by a fade in steps |
| **Loops close exactly.** t = T is t = 0 to the byte | a seam is seen every time round | with a loop length set (`createLife({ loop })`; the light follows the loop the scene states) every field is closed-form and periods snap to the loop; `M.snap(T)`; what is simulated goes through `createStitch` (`references/life.md` §4) |
| **Rigid planes.** Behind the play plane a thing moves in time, never with the camera | a far thing that slides against its own plane breaks the depth | give the kit `plane: stack.planes[i]`: it lives in that layer's px and reads fields with that layer's coordinates |
| **One source per cause** | §4 | one wind, one `'wind'` field; `fieldSum` for a second cause |
| **Deterministic** | the same seed and time must give the same frame: stills, seams and checks depend on it | seeded tables, no `Math.random`, no wall clock |
| **Nothing allocated per frame** | a collection pause is a visible hitch at a fixed tick | operators keep typed arrays; pass `out` arrays you made once |
| **Motion has a size floor** | under 2 px of travel a mover reads as noise; a mover that crosses more than its own width in a tick strobes | amplitudes through `S.px`; check the smallest frame you ship |

## 9. Light that follows

A thing that moves and carries light must take the light with it, or the light reads as painted on the wall behind.

- A lamp on a moving thing: `life.attach(lamp, part, dx, dy)` (the lamp kit rides the part's tip), or call
  `r.addLight` each frame at `part.tip(out)`.
- Painted art that moves keeps its occluder bytes, so on the play plane its cast shadow moves with it. Its baked
  contact occlusion does not: bake `ao` into the art's own sprite (inside its silhouette), not onto the layer under it.
- A mover's px REPLACE the layer's shade byte: separately painted art that stands inside a baked cast shadow
  (`bakeCast`) is lit as if in the open, a sticker. Paint such a piece in the bake BEFORE `bakeCast` and lift it
  (`createWarp` without `art`, or `art: liftArt(layer, x, y, w, h, { z })`): lifted px keep the shade. What travels
  in and out of shade does not belong under a baked shadow.
- A moving thing over a reflective surface is mirrored per frame (`createReflection`, play band only); a light over
  it gets a streak (`kit.light(x, y, color, radius)` each frame).
- Flicker belongs to the emitter's px and its light together, in steps, a few times a second: the cast light stays
  within a few per cent, or the whole room pumps.
- An emitter on a far plane spills where its plane is (`areasFromEmitters`, rigid). If it swings, anchor the spill at
  its REST point: a spill that moves behind the play plane re-forms.

## 10. See it, measure it

- **Overlays while tuning** (never in a shipped frame): `debugField(r.fx, field, x, y, w, h, { step, gain })` draws the
  push as vectors; `debugParts(r.fx, parts, { ox, oy })` draws pivots, tips and parent links.
- **A contact sheet of one cycle**: `shot.mjs index.html --out shots/cycle.png --box <name> --at a=0 --at b=8 --at c=16
  --at d=24` (ticks after load; `shots/cycle_box-<name>.png` holds that actor box's crops): the extremes must differ,
  and no frame may be a blend that never existed.
- **The seam verdict and the cadence of held steps**: `record.mjs index.html --out shots/chk.mp4 --seconds 8 --check`
  (8: the loop's T)
  prints `SEAM OK`, and `CADENCE OK`, a `CADENCE - WARNING` (the holds in frames, `steps of 4, 4, 3, 4 …`, and the
  even step counts either side) or a `CADENCE note` (long holds one frame apart); not on a `--game` clip or under
  a moving camera.
- **Where nothing moves**: a look round (`round.mjs`) samples a still camera and names every large mass that does not
  move (`STILL MASS`), a key that is reported as moving and is not seen to (`KEY STILL`) and px that change with no
  tone travelling (a `flicker` verdict).
- **The change per frame**: `record.mjs … --motion` prints the px that change at every frame step and names a
  `PULSE` or a `LARGE STEP`; `--strip [frame]` writes six consecutive frames round it (§13, `checks.md` §7).
- **Rigid**: `rigid.mjs index.html` after any motion on a background plane.

## 11. Failures and what fixes them

| the clip shows | why | do instead |
|---|---|---|
| a soft thing that shimmers at rest | a field read every frame, or sub-px shifts | `rows` / `cols` at `hz` 7.5; whole-px warps |
| a rigid thing that crawls, loses its outline or is one flat tone while turning | free rotation per frame, a piece of 4 px or thinner (all rim: plain nearest px), a flat face | `angles`; 2 px outlines or `turn: { rim: 1 }` on a thin piece (§2); relief of its own (§3) |
| a wheel, a rotor or a hand that turns with a limp | holds of unequal frames (4, 4, 3, 4): the step count does not divide the frames of a turn (the kit says so once on the console) | `angles: loopAngles(secondsPerTurn, { fps })` at the rate you deliver |
| a hung thing that moves exactly with its support | no follow-through | `.follow(src, { f, z, drag })` |
| everything swaying in unison like a metronome, or each to a rhythm of its own | one phase for all, or a private sine per thing | ONE wind field, read at each thing's own position; per-thing `gain` and `f` |
| hanging cloth that leans as a stiff sheet, or reads as a row of flags | a warp (one push for every row), or separate strips | ONE wave cloth (§3), pin `'top'`, `amp` from its width; a warp only for what is heavy or stiff |
| feet that slide | the cycle advanced by time while the body moves by distance | `cycleStep(C, movedPx, dt)`; `stride` from the no-slide length |
| a black sliver beside a lifted piece | the hole it left was not healed | `createWarp` heals by default; `liftArt` then paint what is behind |
| a loop that jumps at the seam | simulated state, or a period that does not divide the loop | closed-form fields under a loop; `M.snap(T)`; `createStitch` for what is simulated |
| a thing that pops into the frame | spawned in view | enter behind an occluder, from off frame, or fade in ramp steps |

## 12. Where the kits fit

The kits are these operators assembled: SKILL.md, Pick a kit; `ref.mjs --find <words>`. When none does the job, split the thing
(§2). A kit of your own keeps the contract of `references/primitives.md` §11 and the laws in §8.

## 13. A scene that changes over a long loop

A loop in which the whole picture changes (a day passes, a year goes round, a storm comes and goes) fails in one way: a
frame on which a large part of the picture changes at once. It reads as a cut or a flash, however right each frame
is. What a 20 s loop of that kind taught:

- **One set of objects that change, never two sets that swap.** A tree is one tree whose leaves change tone, thin
  and fall; a roof is one roof that takes snow. A scene built once per state and crossed between them differs on
  every px at the cut. The state is a parameter of the thing (a tone index, a cover level, a count) read from time.
- **Every change is a pure function of loop time**: the state comes from `t mod T` alone, nothing accumulated, no
  rng drawn per frame. Then any frame renders alone, t = T is t = 0, and a capture equals the live page. Give each thing its own
  phase inside the change (from its position or a seeded offset per item), so they do not all turn on one frame.
- **A few px at a time.** A thing changes in an ORDER (leaf by leaf, row by row, cell by cell: an ordered threshold
  per px or per item that time rises through, as `createToneClock` does for an unlit layer), and what has changed
  stays changed. Light and palette go in whole stops, each spread over its frames (`spreadStops`,
  `light.md` §17): never a swap of the whole frame, never a light that drifts a little on every frame.
- **Measure the px changed per frame.** `record.mjs … --motion` prints them for every frame step (mean, median,
  95th percentile, max, the five largest steps) and keeps the series (`motion.change.counts` in the facts file).
  Read it as a curve: low and even. `--strip` shows six consecutive frames round the largest step: look at
  those, at 1:1, since a clip played at speed hides one bad frame.
- **What a comb means.** A comb is a beat at a steady spacing: every N frames a step much larger than the steps
  between. A small comb is a part that moves in held steps, and is right. A comb whose beats each re-tone 8 % of
  the frame or more is a `PULSE`: something global (the light, the palette, a tone clock) changes in held stops.
  A longer hold does not cure it: spread each stop over its frames, or make the stops smaller and more. One
  `LARGE STEP` is a cut: find what switches there (`--strip N`) and give it an order.
