# Figures: bodies as jointed shapes, rigs, gaits, cloth, views

**Read this when:** the frame holds anything with a body (a person, an animal, a walking machine, a swarm, a figure
on a far plane); a figure reads as a capsule with stick limbs, as a sprite from another game, or too small; you need
a gait, a pose bank, cloth or a chain, a view other than the side, or a model sheet.

A body is the same six families as everything else (`references/primitives.md`): jointed SHAPES drawn every frame
from parts in rest space, each with a FORM and a MATERIAL in ramp steps, lit by the same operators and moved by the
motion operators of `references/motion.md` (cycles, states, sprung follow) through a body plan. Choose the plan by
the body's PROPERTIES (how many limbs, upright or level, what carries the weight, how it is held), never by what the
creature is called. Heights are shares of the frame's shorter side; px numbers are as at a 360 px short side unless a
row says otherwise. Every block below is a worked example on one subject: take the plan and the method, not the
figure.
**Start at §0.** It is a complete 30 px person in 20 lines, then each common job as a small change (§0.1–§0.11). The bodies
are plans, not characters: every look comes from their options, your ramps and the parts you hang on them. All options of a
body are in its manual (`ref.mjs api body/onTwo`); here is which body, what makes it read, and how it moves.

**Contents:** [0 Start here](#0-start-here-a-figure-in-five-minutes) · [1 Size and detail](#1-size-and-detail-first) ·
[2 Readability tests](#2-silhouette-and-readability-tests) · [3 Parts of your own](#3-parts-of-your-own-the-figure-kit) ·
[4 A game hero](#4-a-game-hero) · [5 Motion numbers](#5-motion-numbers-relative-to-height) ·
[6 Loops, films, crowds](#6-loops-films-and-crowds) · [7 Game actors](#7-game-actors-order-springs-feet) ·
[10 Secondary motion](#10-secondary-motion) · [11 Emissive accents](#11-emissive-accents) ·
[12 Timing](#12-timing-of-common-actions) · [13 No-pop rules](#13-per-tick-no-pop-rules) ·
[14 Video to numbers](#14-reference-video-to-numbers) · [15 Gotchas](#15-gotchas) ·
[16 Flying creatures](#16-flying-creatures-wings-and-flight-paths) ·
[17 Metal and gloss](#17-metal-and-glossy-materials) · [18 Soft shadows](#18-soft-shadows-for-figures) ·
[19 Views, model sheets, actor boxes](#19-views-model-sheets-turnarounds-actor-boxes) ·
[20 Wave cloth](#20-flags-banners-sails-sheets-sashes-wave-cloth)

## 0. Start here: a figure in five minutes

**Pick the body first.** Every row has its views, gait and draw order done for you:

| the subject | use | section |
|---|---|---|
| a person in a side view, small, cute or in a game | `createBody` with `onTwo({ drawn: 'side' })` | §0 |
| a grown person from any side, from behind, in a coat, a hood, a hat | `createBody` with `onTwo()`, a row of `rows/onTwo.js` or your own | §0 |
| ONE person who fills the frame, 90–160 px, at work | the same call: over 80 px it has a face, hands, folds | §0.11 |
| a hero you play, with all states | `createHero` over a body | §4 |
| an animal-headed or masked upright character | `onTwo({ drawn: 'side', drawHead })` | §0, §0.8 |
| an animal on four legs; one of 16–30 px that barks, sniffs, scratches | `createBody` with `onFour()`, a row of `rows/onFour.js` or your own; `onFour({ drawn: 'small' })` | §0.4; §0.9 |
| a spider, a mantis, a crab; a hopper; a machine on legs | `createBody` with `onMany()`, a row of `rows/onMany.js` or your own | §0.7 |
| an eel, a whale, a dragon; a jellyfish, a balloon | `createBody` with `bending()`; `beating()` | §0.10 |
| any animal seen from ABOVE: a frog, a fish, a duck, a mouse | `createBody({ built: fromAbove() })`, a row of `rows/fromAbove.js` or your own | `ref.mjs api body/fromAbove` |
| a bird, a butterfly, a bat | `createBody({ built: winged() })`, its `take()` | §16 |
| figures under 14 px, a crowd of them; people of 14–50 px by the hundred | `drawTiny`, `createMembers`; `createStamps` | §0.5 |
| someone who walks into the picture | `createPath` on feet (`stepping`) | §6.3 |
| birds, fish, leaves as one shape | `createMembers` | `life.md` §2 |
| a tentacle, a tail, hanging strands; anything soft | `createTentacle`, chains, strands; `makeBlob` | §10 |
| a light the figure carries | `kind: 'spark'`, `createLightFollower` | §11 |
| a cloak, a robe, a skirt that swings | `onTwo()`, `drape` in its row | §20 |
| a model sheet (front, side, back) | `heading` + `turnaroundView` + `sheetEnv` | §19, §19.1 |

A body on two legs has a head with hair and an eye, a torso with folds, arms that reach hand targets by IK, legs that stand,
walk, sit, ride or kneel, a contact shadow and an actor box. A 30 px figure: about 100 rects, 0.05 ms a frame.

```js
// figure.js — a 30 px person: breathes, looks round, blinks.
import { rampFrom, loopSway, loopBump, loopBlink } from './engine/pixelcore.js';
import { createBody } from './engine/body.js';
import { onTwo } from './engine/body/onTwo.js';

// PLACEHOLDER ramps, dark → light: take them from the brief and add them to buildPalette({ ramps }).
// Plan the VALUES, not just the hues: hair dark, skin light, top mid, legs dark (each 2+ steps from its neighbour).
export const SKIN = rampFrom([0x2c1810, 0x6e4030, 0xb07858, 0xdcaa84, 0xf6dcc0], 6);
export const COAT = rampFrom([0x0e1420, 0x223448, 0x3c5a74, 0x6688a0, 0xa4c0cc], 6);
export const CLOTH = rampFrom([0x16130f, 0x34302a, 0x5a544a, 0x8a8474, 0xc8c2ae], 6);
export const HAIR = rampFrom([0x0e0a0a, 0x2a1c18, 0x4c3428, 0x74523a], 4);

export function createPerson() {
  const R = createBody({ built: onTwo({ drawn: 'side' }), row: { belt: true }, size: 30, colors: { skin: SKIN, top: COAT, legs: CLOTH, hair: HAIR }, outline: 0x0b0a0e, name: 'person' });
  /** @param {any} r renderer (inside render) @param {number} x feet @param {number} y ground row @param {number} T loop s */
  function draw(r, x, y, T) {
    const t = r.time, p = R.pose;
    p.breath = loopSway(t, T, 2);  // shoulders and head rise 1 px in a held step, twice per loop
    p.look = loopBump(t, T, 1, 0.3, 0.3);  // a look forward once per loop
    p.blink = loopBlink(t, T, 3, 2);
    R.build();  // pose → outline, form tones, display list
    R.draw(r, x, y);  // figure, eye, contact shadow, actor box 'person'
  }
  return { R, draw };
}
```

Wiring: the four ramps into `buildPalette({ ramps })`; `const person = createPerson()` once in the scene factory;
`person.draw(r, 200, L.floorY, 8)` in `render(r)`. Then look at a 4× crop (`shot.mjs --box person`) and run the
1× check (§0.6).

- **What makes the character:** `size`, standing px (§1: a game hero 24–32, a scene subject 40–64), and its row: `head`, a share of
  that (0.2–0.24 an adult in a big frame, 0.3–0.36 small or cute); `build`; `hem` (0.42 a short jacket, 0.3 a tunic, 0.05 a robe);
  `sleeve`, `hairLen`; `face: true` from 26 px on: a lighter face, a white beside the eye, a mouth. `colors`: `over` an apron, a
  tabard; `brow` where a coloured key flattens the skin (§0.6). `z` and `name` for the round's lit check.
- **`onTwo()` as it is** draws a skeleton with width as well as depth, for 14–160 px, with coats, skirts, hoods, hats and packs. It
  needs no outline: light and shade end it. From behind, its body hides what its hands hold.
- **Pose**: `R.set('walk', k)`, `'stand'`, `'sit'`, `'ride'`, `'kneel'`, `'none'`, k the walk's phase (`cycle(t, T, n)`, `stridePhase` in a
  game); over it a gesture, `R.set('wave', k)`, k 0..1 how far it has come; `R.heading` (a view, §19). The rest is `R.pose`, every
  frame, then `R.build()`: `bow`, `lean`, `look`, `nod`, `breath`, `hands` (rest-space targets `[nearU, nearV, farU, farV]`; NaN =
  hang and swing). A take along a line: `R.take({ T, path })`; live: `R.step(dt, x, y)`.
- **Parts of your own** (hats, packs, tools): `parts` + `add(fig, J, layer)`, §3. `J` has the joints in rest space: u forward, v
  UP, (0, 0) on the ground between the feet. The body rides in WHOLE px, so a small part hung on `J` keeps one silhouette.

### 0.1 A work loop at a bench or counter

An action that repeats in place (planing, hammering, sewing, writing, sweeping, sorting) is three to five key
poses on a cycle. `createKeyLoop` interpolates them smoothly and periodically: put an **anticipation** key (a small
move the other way) just before the action, cover the action itself in a short stretch of the cycle (it snaps),
**hold** it with a repeated key, and let a trailing part sample the same keys a little later (**follow-through**).

```js
// in the scene factory: the person above, legs hidden behind a counter, a tool in the near hand
import { createKeyLoop, keyLoopAt, cycle, makeStyle, Z } from './engine/pixelcore.js';
import { createBody } from './engine/body.js';
import { onTwo } from './engine/body/onTwo.js';
import { SKIN, COAT, CLOTH, HAIR } from './figure.js';
const R = createBody({ built: onTwo({ drawn: 'side' }), row: { sleeve: 'short' }, size: 30, outline: 0x0b0a0e, z: Z.ACTOR,
  colors: { skin: SKIN, top: COAT, over: CLOTH, hair: HAIR },
  parts: { tool: { ramp: CLOTH, layer: 'front' } },
  add(fig, J, layer) {  // a tool along the near forearm, past the hand
    if (layer !== 'front') return;
    const du = J.handU[0] - J.elU[0], dv = J.handV[0] - J.elV[0], k = 5 / (Math.hypot(du, dv) || 1);
    fig.capsule(J.handU[0], J.handV[0], J.handU[0] + du * k, J.handV[0] + dv * k, 1, 0.8, fig.part.tool);
  } });
const WORK = createKeyLoop([
  //  c    nearU nearV farU farV  bow      rest-space px for 30 px of height (scale by size / 30)
  [0.00,   7,   13,   3,   13,   0.30],  // rest
  [0.18,   6,   15,   2,   15,   0.24],  // anticipation: lift and draw back
  [0.40,  13,   12.5, 9,   12.5, 0.42],  // the action, covered fast
  [0.55,  13,   12.5, 9,   12.5, 0.42],  // hold
  [0.80,   8,   13,   4,   13,   0.32],  // return
]);
const K = new Float64Array(5);
const S_COUNTER = makeStyle({ z: Z.ACTOR - 0.03, occ: 255, emis: 0, emisGI: null, outline: null, shade: 'flat' });
// in render(r): two actions per T-second loop; the counter is drawn NEARER than the figure, so it hides the legs
function drawWorker(/** @type {any} */ r, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ T) {
  keyLoopAt(WORK, cycle(r.time, T, 2), K);
  const p = R.pose;
  p.legs = 'none'; p.bow = K[4]; p.hands[0] = K[0]; p.hands[1] = K[1]; p.hands[2] = K[2]; p.hands[3] = K[3];
  R.build(); R.draw(r, x, y);
  r.batch.style(S_COUNTER); r.batch.rect(x - 16, y - 12, 44, 12, CLOTH[3]);
}
```

- A blow stops dead: end its row with `{ contact: true, rebound: 0.3 }`. The hand gathers speed all the way, never passes the anvil and
  hops off it (a drum stick: 0.8, and no hold after it). What goes all the way round (a crank, a swung arm): `{ wrap: 360 }`.
- Hand targets sit ON the work surface (its top in rest space: the counter top is 12 px above the feet here) and
  move along it; the bow follows the reach. Hands away from the torso keep the arms readable outside the body.
- Follow-through: a held tool or a sleeve that lags reads as weight. `keyLoopAt(WORK, c - 0.05, LAG)` gives the
  pose a moment earlier; aim the tool from the lagged hand to the current one.
- A swing covered in two or three frames needs the smear of the tool on its way: `trailing({ edge: (t, out) => … })`, a way
  of `createMarks`: both ends of the head, the blade or the hand; it draws only while they go fast.
- A contact (a strike, a stamp, a set-down) gets a jolt after it: `p.bow += c > 0.4 ? 0.04 * ringPulse((c - 0.4) * T / 2, 8, 0.3) : 0`
  (c = the cycle position, 0.4 the contact key, T / 2 the cycle's length in s; `ringPulse` rings from 1 to 0).
- Upper body only: `legs: 'none'` skips the legs (cheaper) when a counter, a table or a frame edge hides them.
- Timing (§12): anticipation ≈ 0.1–0.2 of the cycle, the action 0.1–0.2, holds 0.1–0.3; two workers get different
  cycle counts per loop (2 and 3).

### 0.2 Seated, leaning, asleep

```js
// seated on a stool or bench: the hips at the seat's top, feet forward on the floor
p.legs = 'sit'; p.seat = 9;  // seat top, px above the floor
p.bow = 0.3;  // hunched over a table; −0.1 leaning back against a wall
p.hands[0] = 9; p.hands[1] = 12;  // a hand on the table top; NaN = the arm hangs
// asleep: eyes shut, head down, slow DEEP breathing (2 breaths per 8 s loop reads as sleep, 4 as rest). × 3: 2 px
// from out to in; the 1 px breath alone is a FAINT MOVER (record.mjs)
p.blink = 1; p.nod = 0.35; p.breath = 3 * loopSway(r.time, 8, 2);
```

A resting animal: `R.set('curl')` or a take (§0.4). Whatever rests breathes 2 px from out to in (1 px does not read at 1×) and
has one twitch a loop, an ear, a tail tip, a foot.

### 0.3 Riders on a mount or a vehicle

The rider's root is the saddle (or the seat), so it rides every bob of the mount. Draw the mount first, the rider at
a nearer z (the default `Z.HERO` is nearer than a mount at `Z.ACTOR`), and give the rider's legs a value well apart
from the mount's coat, or they vanish.

```js
const OUT = 0x0b0a0e, REINS = new Float64Array([9, 9, 7, 10]);  // hands forward at the withers
const mount = createBody({ built: onFour(), row: { legs: 0.62, neck: 0.3, headSize: 0.13, snout: 1.4, tailLen: 0.3 }, size: 36, colors: { coat: CLOTH, dark: HAIR }, outline: OUT });
const rider = createBody({ built: onTwo({ drawn: 'side', below: 14 }), size: 28, colors: { skin: SKIN, top: COAT, legs: HAIR, hair: HAIR }, outline: OUT });  // below: room for the legs
// render:
mount.set('walk', cycle(r.time, T, 3)); mount.build(); mount.draw(r, x, groundY);
rider.set('ride'); rider.pose.bow = 0.1; rider.pose.hands.set(REINS); rider.build();
rider.draw(r, x - 2, groundY - Math.round(mount.J.backV) + 1);  // the saddle: the top of the back, bobbing
```

On a vehicle: the root is the seat's point on the vehicle (its frame of reference, so the rider shakes with it),
`legs: 'sit'` with `seat: 0` for a bench seat or `'ride'` astride; hands on a wheel, a bar or reins at rest-space
targets. Draw the part of the vehicle in front of the rider (a door, a side panel) after the rider at a nearer z.

### 0.4 Four-legged animals

```js
const fox = createBody({ built: onFour(), row: FOX, size: 28 });  // px at the withers, 12–90; seen from any side
const take = fox.take({ T: 12, x: 120, y: floorY, pose: 'curl', cues: [  // it wakes, turns, trots off and comes back
  { t: 1.5, pose: 'stand', in: 1.1 }, { t: 3.2, face: -1 }, { t: 3.8, gait: 'trot', to: 40 },
  { t: 6.5, gait: 'walk', to: 120 }, { t: 9.8, pose: 'curl', in: 1.4 }] });
take.at(r.time).draw(r);  // closes when it ends as it began
```

The animal is the row: humps, horns, manes, long necks are numbers; laid over a row they make another: `[FOX, { tail: { len: 0.3 } }]`. In a
game `fox.live()`; a herd: `stampFigure` once a pose. Weight is time: a cow lies down in 1.6 s, a cat in 0.7. Without a `trunk` a row is a light
body for the side view, nine numbers. `ref.mjs api body/onFour`; fields: `anim/quad-solid`, `anim/quad-side`.

**On a slope**, a stair, a roof, a bridge: `ground: (x) => row` for the take, the live motion or
`fox.pass({ gait, every, phase, ground }).at(x).draw(r)`: who only passes, a caravan, a herd, riders. Each foot stands at its
own height, on its px; the trunk is pitched.

### 0.5 Tiny figures (4–16 px) and crowds

Below about 14 px an outline eats the body. `drawTiny` draws one figure from a few rects; `createMembers` with `walking` gives many
of them something to do (walk, stop, talk, sit, skate, cheer), live or in a loop that closes at a walking pace. From 14 to 50 px their
`look` is `createStamps`: people built once for each pose, in eight headings, whose edges the lamps light:

```js
// tiny: a street with a bench (life: your createLife) · engine/members.js, members/walking.js, body/stamps.js
const FOLK = [
  { skin: 0xc88a64, hair: 0x2a1c18, top: 0x3c5a74, topLit: 0x6688a0, legs: 0x2a2622 },
  { skin: 0x8a5a3c, hair: 0x14100e, top: 0x9a3424, topLit: 0xd0603a, legs: 0x34302a, carry: 0xc8b88c },
];
life.add(createMembers({ go: walking({ on: { y: 212, depth: 8, seats: [[96, 209]] } }), count: 60, colors: FOLK }));
life.add(createMembers({ go: walking({ on: { y: 300, depth: 60 }, watch: [320, 90] }), count: 24, look: createStamps(), size: [28, 34] }));  // backs, at a stage
const CART = tinySprite({ keys: { w: 'wood', o: 'wheel' }, colors: { wood: 0x8a6a48, wheel: 0x2a2018 }, right: [['wwww', 'o..o']] });
life.add(createMembers({ go: walking({ on: 216 }), count: 5, look: CART }));  // anything small, from rows of letters
```

- **Something happens** (a goal, rain, a shell bursts): `people.stir(300, 80, CHEER, { at: 4.6 })`, in play without `at`. The mood runs out from
  there and each takes it up in his own time: arms, hops and lifted children (`has: { kids: 0.1 }`) change the outline. A mood is a row:
  `{ look: 1, busy: 0.85, acts: [{ arm: 'up', wag: 1.5 }, { arm: 'up', hop: 0.24, stand: true }] }` (`ref.mjs api members/moods`).
- **Ants, carts, blood on branching ways**: a sprite, `on: { net }` of `createPathNet`. One way with `twoWay: false`; it stops only where `halts`
  says; `even: true` fills every tunnel, `rules: { apart: 12 }` spaces them (without it a thousand ants are a band, not ants). A sprite over 6 px that
  turns (a fish, an arrow): `tinySprite({ …, dirs: 16 })`.
- **What they hold**: a `look` of your own, `(b, m) => …` (a spear, an umbrella, a placard). A column in step: `files` with `vary: 0`.

The values do the work: hair darker than skin, top and legs each a value off the ground behind them and off each other. 6–8 px
reads as "a person" only by its walk and a head row; 10–14 px carries hair, a top and a carried thing. What keeps a crowd from
looking stamped: silhouettes first (hat, bag, height), colours second, paces that differ, and somebody who stands, sits or talks.
A lane with a `plane` is in that layer's px: take its colours from the layer's fogged ramps.

### 0.6 Reading at 1×

A figure reads when its SHAPE, its VALUES and its SIZE work at 1×, before any detail. Check every figure:

```js
import { figureCheck } from './engine/pixelcore.js';
const rep = figureCheck(R.fig, { role: 'hero', bg: 0x3c4250 });  // bg: the wall's mid tone behind it
if (!rep.ok) console.warn(rep.problems.join('\n'));
```

A face is asked for from `FACE_MIN_H` (24 px) of drawn height up: under it no check wants one; draw a figure of 20
to 23 px AT 24.

| role (`FIGURE_MIN_H`: px of YOUR frame, whatever its size) | minimum drawn height |
|---|---|
| game hero | 24 (16 at 320 × 180) |
| other actors, enemies, companions, a resting animal | 14 |
| the subject of a scene, film or poster | 40 |
| crowd, background walkers | 10 |
| tiny far figures | 6 |
| close-up, character sheet | 80 |

`figureCheck` also flags a head under 7 × 7 px (head and hair together, outline included), a head share under 0.22
between 24 and 40 px, fewer than 4 tones on a figure of 24 px or more, a part of 12+ px in one flat tone (not one
declared `flat: true`, nor a strip under 3 px thick, nor a far limb whose `dim` reaches its mid step, nor what shows
of a part lying wholly in a nearer part's contact shade, every cell on its ramp's darkest step: a snout seen past
the back of the head), a mean value
within 0.10 of the background's, and what the
VIEW must show (§19: problems that start `view-drawn: `, `limb-split: `, `whole-px: `); `notes` is advice that
fails nothing.

**Faces and hands at 24–32 px**
- The face is the skin left in front of a cap of hair: hair over the top and the back of the head, 2+ steps darker
  than the skin. A head mostly covered in hair reads as the back of a head.
- One eye, 1 × 2 px in the outline colour, at the front of the face, a little below the middle; a nose bump on the
  silhouette gives the direction. From 26 px `face: true` adds a lighter face patch, a white beside
  the eye and a mouth: use it wherever a cap, a brim or a coloured light leaves the face a strip of skin.
- Hands are skin ellipses at the wrist, at least 3 px across, against a sleeve 2+ steps away in value.
- In a 3/4 view the near arm hangs at the front edge of the torso and the far arm at the back edge.
- Value plan per figure: neighbouring parts alternate (hair dark / skin light / top mid / legs dark); the figure as
  a whole sits ≥ 0.10 in mean value off the wall behind it, darker on a lit wall, lighter or rim-lit on a dark one.

**Read it on the LIT frame too.** `figureCheck` reads albedo against one colour: under a fire, a lamp or a night key
it fails good figures and passes bad ones.
`checkActorsLit` reads the final frame at every box reported with `actorBoxFrom` (every rig drawn with a `name`),
with the exact silhouette and face drawn there, and adds the view problems and `notes`. `round.mjs` runs it each round through `__px.figures()` and prints one
line per actor; in your own code:

```js
// in the page after a render (a debug key, say): read what the viewer sees
import { checkActorsLit } from './engine/pixelcore.js';
for (const rep of checkActorsLit(app.renderer.capture('final'), { camX: cam.x, camY: cam.y }))
  if (!rep.ok) console.warn(rep.name, rep.problems.join(' / '));
```

| field | what | must reach |
|---|---|---|
| `edge` | share of the silhouette's edge pixels ≥ 0.08 in luma off the pixel beside them | ≥ 0.55 |
| `sep` | the figure's median luma against the ring of pixels round its box | ≥ 0.05, or `edge` ≥ 0.75 |
| `range` | p90 − p10 luma inside the figure: its form and value plan under this light | ≥ 0.1 |
| `faceMark` | the strongest mark in the face (a pixel under the middle of its face neighbours: eye, brow); an animal's eye: its colour distance from the face round it | ≥ max(0.15, 0.5 × the SKIN's luma; under 12 px of skin: the whole face's), an animal's 0.25 × the luma round it; none from behind |
| `faceSep` | how far the hair, collar and top round the face sit from the SKIN's value (median distance in luma, outline px left out; face px on their part's darkest step are line, not skin). A bald head is not asked | ≥ 0.1; else `face: the skin (±0.00) is the same value as the hair and top round it …` |
| `faceSkin`, `parts[g].range` | px of face in the tone round its strongest mark; p90 − p10 luma inside a part group (≈ 0: one tone) | not judged here: the round fails a head of one value with no eye mark and little skin (`head: … the face is lost`, `checks.md` §1) |

From a script without the page, `figureCheckLit(img, box)` takes any RGBA frame and a box (`__px.boxes()` at `vx, vy`)
and separates the figure from the colours round it; `figureMask(fig)`, `faceMask(fig)` (1 = skin, 2 = a line) and `overMask(fig)` make it exact.

**Per part, per state, over the clip.** One moment of the whole silhouette misses a PART lost against what it
passes (dark legs crossing dark props) and a state that fails only somewhere on the route. `checkActorsLit` (what
`__px.figures()` returns) therefore also reports `parts: { head, body, legs }`, each `{ px, contrast }`: the group's
colour distance from what is LOCALLY behind it (`partGroups(fig)` sorts the parts by name, a plan's limbs, feet,
snout and head-layer parts by what they are; pass `parts: { cape: ['cape'] }` for your own groups). `round.mjs` samples it over the still sample and `record.mjs --game` five times a second over
the clip, per STATE, and names what fails (`WARNING: FIGURE OVER THE SAMPLE`):

```
  figures / clip  hero (exact masks): [run x9] ok; head 0.31, body 0.28, legs 0.07 (lost 67 %) · [idle x4] face 50 %; head 0.12, body 0.30, legs 0.22
```

A part is lost in a sample under 0.12 or with under half of its px showing; over a third of a state's samples
opens the row (`FIGURE_CLIP`). Tell the checks the state: `boxes()` rows carry `state` (or `inspect()` returns
`<name>: { state }`); without it all samples are one state, `all`. A row of `kind: 'prop'` (`'light'`, `'fx'`, `'far'`)
is no figure.

```js
// scene.boxes(app): one row per actor, world px
boxes() { return [{ name: 'hero', role: 'hero', state: hero.states.state, ...heroBox() },
                  { name: 'hand', state: carrying ? 'carry' : 'wave', ...handBox() }]; }
```

| the line says | fix |
|---|---|
| `legs` lost in [run] / [walk] | a lighter boot and knee tone, or trousers in a hue the props do not have: `contrastRamp(color, against)` with `against` = the props' tone; lift the walk line 1–2 px off dark prop feet |
| `head` lost, or `face` in a share of a state | hair two steps off the skin, a shaped hair mass (not a cap the head's width); pass the lamp at a lower level (a day lamp: `cap` .3, `life.md` §2) |
| `body` lost against a wall of its own colour | a top off the wall's hue, or a rim on the key side (`fig.light` toward the key) |
| "no masks: a hint" / "parts not measured" | the actor was not reported with `actorBoxFrom` (no figure): the box is cut in three, a hint that thin limbs or a patterned background mislead. Report it with its figure: the exact-mask verdict (`round.mjs`, `record.mjs`, `shot.mjs --at`) decides |

**Faces at 30–40 px under a strong coloured key** (a fire, a lamp, a sunset: the key multiplies every albedo by its
colour, so skin, hair and a top on the key's hue land on one value):

| rule | how |
|---|---|
| the top OFF the key's hue, two steps under the skin | a cool or neutral top under a warm key; the key lifts the skin, not the cloth |
| the form tones face THE light, not the default upper-left | `R.fig.light(lightX − x, lightY − headY)` before `R.build()` each frame; the lit side of the face is the side toward the fire |
| an eye and a brow mark | the eye is the outline colour (dark × any light stays dark); `brow: HAIR[0]` adds a 2 × 1 mark one row clear above it |
| head share 0.28–0.33 for crowd figures | `head: 0.3`; the face keeps ≥ 5 × 5 px of skin |
| skin and top × the light in the palette | `mixRamps([SKIN, TOP], [light])` (`light.md` §14), or lit skin snaps to the light's own ramp |

### 0.7 Other bodies, on as many limbs as they have

Anything but a person or a four-legged mammal is a row of numbers: one trunk, a head if it has one, limbs in mirrored pairs, a gait.
`onMany()` does the views (§19), the IK, the gait, which limbs go behind the body in each view, the eyes, a contact shadow. Every number
is rest px (u forward, v up, z across: + is nearer the camera in profile). `ref.mjs rows onMany` has unlike ones to start from:
`row: [SPIDER, { marks: [] }], colors: { coat, legs }`; one of your own does as well.

```js
// walker.js — a squat body on short folded legs that walks in place. draw(r, x, y, T) inside render.
import { rampFrom, cycle, loopSway } from './engine/pixelcore.js';
import { createBody } from './engine/body.js';
import { onMany } from './engine/body/onMany.js';

// PLACEHOLDER ramps, dark → light (§0)
export const HIDE = rampFrom([0x10140a, 0x2a3418, 0x4a5a2a, 0x768a44, 0xa8b870, 0xdce4a8], 7);
export const PAD = rampFrom([0x2e2a14, 0x6a6236, 0xa69c62, 0xd8d09a, 0xf6f0d0], 6);
const WALKER = {
  body: { v: 30, ru: 28, rv: 21, across: 1.3, tilt: 0.12 },
  head: { u: 22, v: 12, ru: 17, rv: 14, across: 1.45 },  // from the body centre
  eyes: { u: 9, v: 12, spread: 12, w: 3, h: 3, glint: 0xf4f0d8 },  // from the head centre, z ± spread
  limbs: [  // each mirrored to −z: 4 legs
    { kind: 'leg', at: [-18, -10, 22], len: [16, 16], bend: 1, r: [10, 6, 4], foot: [14, 4], footRamp: 'pad', home: 6 },
    { kind: 'leg', at: [18, -12, 18], len: [11, 11], bend: -1, r: [6, 4.4, 3.6], foot: [8, 3.2], footRamp: 'pad', home: 4 },
  ],
  gait: { table: 'walk', stance: 0.7, halfStride: 8, lift: 6, bob: 2 },
  marks: [{ on: 'body', below: 17, step: 2 }, { on: 'body', below: 22, step: 1 }],  // a pale belly
};

export function createWalker() {
  const R = createBody({ built: onMany(), row: WALKER, colors: { coat: HIDE, pad: PAD }, outline: 0x0b0a0e, name: 'walker' });
  /** @param {any} r renderer (inside render) @param {number} x @param {number} y ground row @param {number} T loop s */
  function draw(r, x, y, T) {
    R.set('walk', cycle(r.time, T, 4));  // 4 strides per loop
    R.pose.breath = loopSway(r.time, T, 2);
    R.build(); R.draw(r, x, y);  // figure, eyes, contact shadow, actor box 'walker'
  }
  return { R, draw };
}
```

About 56 px tall (58 at the top of a stride), 11 colours, ~540 rects and ~0.5 ms a frame. To travel instead of walking in place: `R.take({ T, path })` round a closed line, or
`R.step(dt, x, y)` each tick; both fit the strides to the way.

Every pose: `ref.mjs api body/onMany`; every field: `ref.mjs api anim/plan`. The ones that decide the body:

- **`body.across`**, its width from the front over its depth: 1.3–1.5 squat, 0.9–1 narrow. A head merged into the body reads heavy,
  one on a `neck: { r, bend }` light; a `snout` hangs under the eye line in front.
- **Eyes stay ON the head**: `spread + w / 2 <= head.ru × head.across − 1`. `spread: 0` is one lens.
- **Limbs**: `kind: 'leg'` plants a foot, `'arm'` reaches `pose.hands`; `bend` +1 is a knee, −1 an ankle or an elbow that points back.
  A foot needs its width across (`foot: [len, r, across]`) or it is a dot from the front. Thin pairs that cross need `far: { dim: 2 }`
  or another hue. `extend` telescopes (§0.8).
- **Gait**: `table: 'biped'`, `'walk'` (4 legs), `'tripod'` (6), `'tetrapod'` (8), `'hop'`. `stagger` about the foot's radius, or the far leg is
  hidden in profile. A one-leg rest: `pose.feet[2] = 0; pose.feet[3] = 12`.
- **`shapes`** put more masses on it, by part: a horn, an abdomen, feelers; `marks` stripes and a pale belly. What no row can say you draw
  in `add(fig, J, layer, k)`: `J` is in px already, your own numbers times `k`.

| a body like | the numbers that make it |
|---|---|
| squat, folded legs (above) | wide body `across` 1.3, big head merged into it, hind legs thick (`r[0]` ≈ 0.35 × body rv) with `bend: 1`, short forelegs `bend: -1`, long feet; eye bumps added on the head layer |
| a small body on long legs | `body.v` ≈ 2.5 × body rv, one leg pair `len` ≈ 0.42 × body.v each, `bend: -1` (the ankle points back), thin shank `r [4.6, 2.2, 1.7]`, `foot: [10, 1.7]` (about 6 px across from the front), `neck` + `snout`; `'biped'`, `lift` 0.1 × leg length |
| six legs round a shell | three leg pairs at u = +15 / 0 / −15, `splay` 12, `home` +12 / 0 / −12, front and middle `bend: 1`, rear `bend: -1`; `'tripod'` |
| a machine | the same with `finish: 'metal'` and a 7-step ramp (`base: 3`), `colors.trim` for caps and collars, a lens `eyes: { spread: 0, emis: 110 }`, an arm with `extend` |

- **Views:** set `R.heading` (§19). Limbs go behind or in front of the body by their depth in that view; from the back
  the head goes behind the body and the snout behind the head.
- **Draw order** of one build, later over earlier: `add 'back'` → limbs behind the body → [neck, head, snout,
  `add 'head'`, when the head is behind the body] → body → `add 'body'` → [the same, when the head is in front] →
  limbs in front → `add 'front'`. Inside one `add` call later shapes cover earlier ones.
- **Parts on the back** (a shell, a pack, a tail fan): in `add`, draw them in the `'back'` layer, and in the
  `'front'` layer when `fig.front < -0.2`: `if (layer !== (fig.front < -0.2 ? 'front' : 'back')) return;`.
  Wrap every ellipse or poly of yours in `fig.solid(k)` (§19), on the centre line too: without it a part is 0–1 px
  wide from the front and back, and one on the back has NO px from behind (`figureCheck(…).notes` names one at a
  `fig.z(±w)` with px left: see the back cell).
- **Pattern** (`pattern(u, v)`): rest coordinates; on a front view u stays on the screen's horizontal (no 1 px combs;
  a part at `fig.z()`: §3).
  Its steps are ADDED to the form tone and clamp at the ramp's ends: on the shade side, already at step 1 or 0, a −1
  or −2 mark fades or vanishes. Give it room (`base: 3` on 5–6 colours, `base: 4` on 8) or draw the marks as a
  darker part on top. Spots and plates at 2–3 scales (a big patch, a small fleck) beat one noise.

### 0.8 Depth per draw, joints, held tools

**A depth per draw call.** `R.draw(r, x, y, z)` (any body) draws at that depth this frame: an actor
circling a post, a fire or a table passes behind and in front of it with one rig.

```js
// an actor circling a prop drawn at Z.PROP: behind it on the far half of the circle, in front on the near half
const a = (r.time / T) * Math.PI * 2, x = cx + Math.cos(a) * 40;
R.pose.yaw = Math.sin(a) > 0 ? VIEWS.threeQuarterBack : VIEWS.threeQuarter;  // facing along the path
R.pose.turn = Math.sin(a) > 0 ? 1 : -1;
R.build();
R.draw(r, x, floorY, Math.sin(a) > 0 ? Z.PROP + 0.01 : Z.PROP - 0.01);
```

(`yaw` wins over `turn`; `yaw: NaN` goes back to `turn`.) For a raw `createFigure`, keep one `liveStyle` and set
its `z` before `fig.draw`.

**Joints in the world.** After `build()`, `R.J` holds the joints in rest space (two legs: `headU/V`, `neckU/V`,
`shU/V`, `elU/V`, `handU/V`, `footU/V`, index 0 near, 1 far; plan: `hipU/V/Z`, `jointU/V`, `tipU/V/Z` per limb
instance) and `R.at(u, v, out)` turns one into px from the drawn root: world = root + out. For a plan's limb set
the lateral place first: `R.fig.z(R.J.tipZ[i]); R.at(R.J.tipU[i], R.J.tipV[i], out); R.fig.z(0)`. Use it for a
rope two actors carry (a sagging line between two world points), a carried lamp's light, a spark where
a hammer lands, a chain's anchor.

**Held tools** are parts in the `'front'` layer drawn in `add`, from the hand along the forearm (§0.1). A tool that
must stay rigid while the arm moves: aim it from `J.handU/V` at a fixed angle, not along the forearm. Call
`fig.z(J.handZ[i])` first, or it hangs from the middle of the body in a front or back view. What you draw after `R.draw` (a
lantern's glass, its glow) goes a little deeper while `J.behind[i]` is 1: the solid body then lies over that arm.

**Telescoping limbs, pistons, antennas.** A plan arm with `extend: px` reaches past `len[0] + len[1]`: the fore part
slides out as 2–4 nested tubes with `trim` collars. On any figure, `telescope(fig, u0, v0, z0, u1, v1, z1, n, r0, r1,
part, collarPart)` draws the tubes, and `reachLengths(l1, l2, extend, dist, out)` gives the bone lengths that reach a
target. A long reach must clear the head: aim the target out in front (u ≥ head u + head radius) before it rises.

### 0.9 Four legs under 30 px that act; legs that read on any ground; a figure that waits

**An animal of 16–30 px that acts is `onFour({ drawn: 'small' })`**, not the body from the side: a blunt muzzle, a short neck, 3 px legs, a
carried tail and a head that stays outside the body in every pose; standing, about 2.4 times its `size` wide with the tail and 1.3 times tall.

```js
const D = createBody({ built: onFour({ drawn: 'small', legsOn: PATH_TONE }), row: { ears: 'hang' }, size: 16, colors: COAT, outline: 0x14100e });  // COAT: 4–6 steps
// render, t = scene time in s:
D.x = D.pose.x = x; D.y = groundY; D.heading = dir < 0 ? Math.PI : 0;  // x, y: where joints and touches are; pose.x: feet plant on whole world px (NaN: on the spot)
D.set('trot', t);  // stand walk trot sit lie sleep bow bark sniff scratch shake pant
D.build(); D.draw(r, x, groundY);
```

- Its row and its colours: `ref.mjs api anim/quad-side` (`ears: 'hang' | 'prick' | 'crop'`, a `pale` belly, `dark` paws for socks).
- `D.set(act, t, still?)` is a pure function of t: it writes every pose field but `x, turn, yaw, dx, sy` and adds
  the idle life (breath, blinks, ear flicks, tail); `still: true` holds the pose. It has no plan: `quadrupedPlan`
  refuses it, and `createHero` drives one only with a plan of your own whose `apply()` calls `set()`.
- With `pose.x` set, a foot on the ground keeps its world px until it lifts, at any speed, both ways. After
  `build()`: `D.touches` = the feet that came down (dust, a print, a sound), `D.faceMarks` = the eye, nose, mouth and tongue rects.
- A loop: `D.take({ T, path })`, or by hand: the periods differ (breath 2.6 s, lie 3 s, sleep 3.4 s, blinks 3.7 and 5.3 s, ear
  2.9 s), so pass `still: true` and set `breath`, `blink`, `ear` and `tail` from `loopSway` / `loopBump`.
- Reads weakly: `sleep` (a mound with a small head) and `lie` under `size` 17, `scratch` at every size. Front
  and back views are not built: head it to a side. The eye shows at any size.

**Legs that read on any ground: `legsOn`.** A walker of 20–30 px on a dark floor loses dark legs. Give the tone they
are seen on: `onTwo({ legsOn: FLOOR_TONE })`, `onFour({ drawn: 'small', legsOn })` (a hero's `ground` is another thing: the
function under its feet), and `apart: true` on an extra part it carries. The silhouette line
of the legs, the shoes or paws and those parts stays the ink while it stands 0.3 (`colorDistance`) off the ground,
else it is the lightest leg step lifted toward white until it does (on a pale ground: the ink toward black):
`lineAgainst(ground, outline, light, min = 0.3)`. That line is a NEW colour: add `lineAgainst(FLOOR_TONE, outline,
LEGS.at(-1))` to the palette, or name a palette colour with `legsLine`, or the snap gives the legs another hue.
`R.setGround(tone, line?)` changes it when the feet cross to another ground. It compares albedo tones: under a
strong coloured key give the lit ground tone. It cures `legs … (lost NN %)` on a dark ground, where a lighter fill
does not show on a 2 px limb (§0.6).

**A figure that waits** calls `R.idle(t, amount = 1, seed = 0)` (on two legs) before `build()`: a breath of 3 px out to
in, a slow weight shift (`lean`), blinks, a look; a pure function of t, not periodic (in a loop use `loopSway`,
§0.2). Without it the standing breath is 1 px: unseen at 1×.

### 0.10 Long bodies that bend, hoods that beat

`bending()`: whatever lies along a line and follows its own head: an eel, a whale, a dragon, a submarine, a kite, a scarf. `beating()`: a hood
of glass or cloth that beats, with threads and ribbons that stream behind it, from 10 px across. Every px has the normal of a round body, so
lamps and the key model them with no facets, and coils sort where they cross. Give the coat 6–7 steps and paint no light into it.

```js
import { createBody } from './engine/body.js';
import { bending } from './engine/body/bending.js';
import { beating } from './engine/body/beating.js';
import { EEL } from './rows/bending.js';                    // three rows a way: ref.mjs rows bending, rows beating
import { JELLYFISH } from './rows/beating.js';
// bends: built once; TEAL, VIOLET, PALE: your ramps, dark to light
const eel = createBody({ built: bending(), row: [EEL, { gill: 0.13 }], size: 120, colors: { coat: TEAL, pale: PALE } });
const jelly = createBody({ built: beating(), row: JELLYFISH, size: 24, colors: VIOLET });
const swims = eel.take({ T, x: 200, y: 180, heading: 0 }), beats = jelly.take({ T, x: 320, y: 120 });   // or along a line: { T, path }
// in render(r); T = the loop, s. In a game: eel.step(dt, x, y) each tick, the body follows the head
swims.at(r.time).draw(r); beats.at(r.time).draw(r);
```

Their glow lights nothing: `r.addLight` at `it.x`, `it.y` with `gi: 0` lights the rocks round it. A path that turns tighter
than 0.7 body widths folds the body. A big animal reads by its proportions and its jaw: `mouth: { line: [[u, b], …] }` (a grin, an
arch), `pleats` in the throat, a `profile` measured off a picture, `turned` .55 to show the far flipper. A hood that is given a `heading`
trails its strands the other way. To fade either, write `pose.bright` (0..1) every tick. An empty row is a dome that stands still; `skirt`,
`open` and `pattern` make it a balloon or a church bell. Lamps and riders: `joint('back', 3)`, cords: `joint('hem', 0)`. Every field:
`ref.mjs api anim/swim`, `anim/swim rigBeating`.

### 0.11 One person who fills the frame

Over 80 px `onTwo()` paints somebody who can hold the picture (made for 90–160 px): brow, nose, jaw and ears that turn with
the head, hands that close round things, cloth that creases at a bent joint and hangs over what stands out under it. Skeleton,
pose fields and gestures (§0) are the same. Take it before `createFigure` for any grown person.

```js
const R = createBody({ built: onTwo(), size: 112, outline: INK, light: [0.8, -0.6],
  row: { sleeve: 0.5, roll: true, overSpan: [0.76, 0.24], boots: 0.13 },
  colors: { skin: SKIN, top: LINEN, legs: CLOTH, shoes: BOOT, hair: HAIR, over: LEATHER },
  parts: { haft: { ramp: WOOD } }, add(fig, J, layer) {
    if (layer !== 'front') return;
    const t = R.pose.tool, u = J.handU[0], v = J.handV[0]; fig.z(J.handZ[0]);
    fig.capsule(u - 6 * t[0], v - 6 * t[2], u + 24 * t[0], v + 24 * t[2], 1.5, 1.5, fig.part.haft); fig.z(0);
  } });
const BLOW = createKeyLoop([  // cycle, near hand forward and up, haft angle, bow, twist
  [0, 4, 98, 1.7, 0.14, -0.1], [0.3, -16, 114, 2.4, 0.03, -0.4], [0.6, 40, 61, 0, 0.32, 0.26, { contact: true, rebound: 0.12 }], [0.74, 39, 61, 0, 0.3, 0.24]]);
const K = new Float64Array(5), p = R.pose; p.yaw = 0.3; p.grip = ['hold', 'fist']; p.feet.set([-19, 0, 22, 0]);
function draw(r, x, floorY, T) {
  keyLoopAt(BLOW, cycle(held(r.time, T, 15), T, 2), K);
  p.hands.set([K[0], K[1], 30, 60]); p.tool.set([Math.cos(K[2]), 0, Math.sin(K[2])]); p.bow = K[3]; p.twist = K[4];
  R.build(); R.draw(r, x, floorY);
}
```

- **Pose it, or it is a mannequin**: feet apart, the chest twisted against the hips, a bow into the work, `yaw` 0.2–0.6 so that face and
  chest show, eyes on the hands (`nod`, `headYaw`). Hold the pose in steps (`held`): a drawn figure moves on fours, and no px blinks.
- **Dress, face, hair, hats, grips** are numbers of the row: `ref.mjs api anim/biped-large`, `biped-head`, `biped-hand`. Ramps of 5–6 steps.
- **Light**: `R.fig.light(dx, dy, dz)` toward the fire each frame (dz under 0: it burns behind, only edges catch it). In a room lit by
  lamps alone, `tone: 'lit'` lets them model every px.

## 1. Size and detail first

Decide every figure's height H before you draw it, as a share of the frame height. At 360 px:

| role | game (side view, 8 px tiles) | scene, film, loop, poster |
|---|---|---|
| player / hero | **24–32 px (7–9 %)** | 40–64 px (11–18 %) when people or creatures are the subject; 27–44 px in a wide establishing shot |
| secondary actor (NPC, enemy, companion) | 14–40 px | 24–48 px |
| big creature, boss, vehicle with a face | 60–180 px (17–50 %) | 80–200 px |
| crowd, background walkers (on a background layer) | 10–16 px | 10–20 px, fogged by their layer |
| ambient life (birds, fish, insects, sparks with a will) | 2–8 px | 3–10 px |
| close-up, character sheet, turnaround | — | 80–180 px (40–60 % of the frame) |

At 480×270 multiply the px by 0.75, at 320×180 by 0.5, never under the floors of §0.6, which are px of your own
frame whatever its size (a body plan 14, a face 24) — except the game hero, which stays 16–24 px at 320×180. A game
hero stays small so the world reads around it; then the frame
needs a bigger creature or prop somewhere to carry detail. Small does not mean simple: a 28 px hero still has 4–5
tones per part, a head ≥ 30 % of H, and 2–3 things that lag the body (ears, a sash, a tail, a strap; §4). In a scene with no player, size the subject from the
right-hand column. Props are sized from H (a door ≈ 1.3 H, a cup ≈ 0.08 H), never by eye.

Detail follows H. "Colours" counts every distinct colour drawn on the figure, outline included (`fig.stats()`);
it is roughly materials × ramp steps:

| H | method | materials | steps per material | colours | parts | face | secondary motion |
|---|---|---|---|---|---|---|---|
| ≤ 12 px | `drawTiny` (§0.5), or `createFigure` with 2–3 parts at 12 px | 1–2 | 2 | 3–5 | silhouette + 1 accent | none or 1 px | none or one 1 px tail / sash |
| 12–24 px | `createFigure` | 2–3 | 3–4 | 6–12 | 4–8 | 1 eye px or one emissive accent | 1–2 (hood tip, tail, cape) |
| 24–48 px | `createFigure` + 1–2 patterns | 2–5 | 4–5 | 9–20 | 8–14, seams between materials | eye 1×2, nose and brow from shape | 2–4 (hair, cloth, carried prop, tail) |
| 48–100 px | `createFigure`, patterns at 2 scales, eyes and accents drawn on top | 2–8 | 5–7 | 14–36 | 12–25, joined masses | eye with a highlight px | 4+; every lock, tuft or strap swings on its own phase |
| ≥ 100 px | a person: §0.11. Else `createFigure` for the masses + batch primitives for plates, seams, rivets | 3–8 | 5–8 | 20–40 | 25+ | as above | strand banks, chains, cloth |

How the detail is built at the big end (a person: §0.11 does it): every mass has form from the light (lit band, mid, shade, core
shadow, a 1 px rim under light-facing edges); texture at 2–3 scales (tone patches, clumps, single marks: rivets, stitches);
growth drawn dark mass → clumps → lit crowns → flecks; one emissive accent that is a real light (§11); far-side limbs two steps
darker where they are thin (joint radius under 3 px), one where thick (§3); joints as rounder, lighter caps.

## 2. Silhouette and readability tests

Run these on every figure at 1× before adding detail, and again at the end.

`figureCheck(fig, { role, bg })` (§0.6) measures size, head, tones, flat parts and value separation in one call;
the rest needs eyes:

| test | how | pass |
|---|---|---|
| black fill | draw the display list in one colour: `fig.G.list` through `drawDisplayList(b, fig.G.list, x, y, BLACK)` with `BLACK = fig.colors.map(() => 0)` | kind (person / animal / machine), facing and action read from the shape alone |
| limbs | the same black fill, mid stride and mid gesture | arms and legs show OUTSIDE the body on at least one side; a limb inside the body vanishes: move it or give it a seam |
| motion | `record.mjs --frames`, 4× crops of 8 frames in one `refkit.mjs sheet` | planted feet still, no pop > the §13 bands, nothing still > 20 ticks |
| 1× read | the full frame at 1×, then at 0.5× | you can tell what it is doing; the accent finds it in the dark |

- **One 1 px dark outline around the union** (createFigure does it). World art has none. Above 32 px the lit side of
  the outline turns to the part's darkest step (selective outline), which keeps big figures from looking cut out.
- **Angled props** (staffs, poles) snap to 45° steps below 30 px.
- **Tiny flyers through `r.fx`**: batch primitives cast depth-offset sun shadows of (z_receiver − z_caster) ·
  `sun.shadowLength` px (≈ 16 px from ACTOR onto WALL at the default 90): rods on the wall behind small things.

## 3. Parts of your own: the figure kit

A body draws the body; what makes it THIS character you draw in `add(fig, J, layer)` (§0) with the calls of `createFigure`:
`capsule` (tapered: necks, tufts, horns), `ellipse` (soft masses), `poly` (coats, wings, plates), `line`, `limb` (two bones
with IK). The same kit builds a figure from nothing, for a body no plan has (a kettle with arms, a ghost, a puppet):
`createFigure({ size, outline, light, parts })`, then `begin` → shapes → `finish` → `draw`. Every call and part option, with an
example: `ref.mjs api anim/figure`. What decides how it looks:

- **One rounded root.** Draw the whole figure at whole px and put the rest into the pose (`dx = x − Math.round(x)`): every part
  moves together, nothing jitters 1 px against the body.
- **A width from every side.** `fig.z(w)` puts a shape at its place across the body, `fig.solid(k)` gives an ellipse or a poly a
  width there (1 a head, 1.2–1.4 a torso, 0.3–0.5 a flat bag); without it the shape is gone from the front. Both stay set:
  `fig.z(0)` before the next centred mass, `fig.solid(0)` after. From the side, turn the body a little: a strict profile is a
  stick (a torso is 0.25–0.3 H wide, not 0.15).
- **Tones.** Form tones are 1–2 ramp steps toward `light: [x, y]`, the direction to the scene's key; the engine's lights act on top.
  A `pattern(u, v)` ADDS steps and clamps at the ramp's ends: with `base: 3` on 5–6 colours a mark has room on both sides.
- **Near and far.** The far leg and arm are the same part `dim` 1–2 steps down; two thin ones that cross need 2, or another hue.
- **Hair, skirts, manes, fur.** Each lock is two capsules: a root joined to the body (`join`: no seam) and a free end that swings,
  each a little later than the one above. Vary length and height once per lock: identical tufts under one straight seam read
  as a fringe of icicles. Fur is stretched noise down the body plus big patches at a second scale.
- **Against a bright sky or beside a fire**: `edge: 0x…` (`onTwo`, `onFour`, `onMany`; outline or none) draws the silhouette in a pale tone
  where it faces the light, and lamps tint it. `R.fig.light(dx, dy)` before each build turns the form tones to a lamp that moves.
  **Lit from two sides**, a warm edge toward the fire and a cold one on the back toward the window or the moon: `edge: [{ color:
  WARM }, { color: COLD, light: [1, -0.4] }]`, `light` = the way to that light on the screen. On a BRIGHT ground the dark line has to
  stay: `{ color: WARM, inside: true }` lays the lit line right within it.
- **What is 1 or 2 px thick** (a spear, a bow and its string, a whisker, a fishing rod) is a part with `outline: false`: else all of it
  is silhouette, and so all of it outline. `parts: { spear: { ramp: WOOD, flat: true, layer: 'front', outline: false } }`, drawn in `add`.
- **`occ: 0`.** At `occ: 255` a figure beside a small light throws a hard black cone and blocks its own lamp. Shadows: §18. Keep 255
  for a big creature that should really stand in a light.
- **Cost**: ≈ 0.04 ms at 30 px, 0.15 at 56, 0.6 at 104. Patterns that flip every cell cost the most rects.

## 4. A game hero

`createHero` gives a body game states and a cloth tail, and drives them by the controller's record:

```js
// hero: ctl = createPlatformer's hero: ctl.anim = { x, y (feet), vx, vy, facing, grounded, state }
const body = createBody({ built: onTwo({ drawn: 'side' }), row: { face: true }, size: 30, outline: INK, name: 'hero',
  colors: { skin: SKIN, top: COAT, legs: CLOTH, hair: HAIR } });
const hero = createHero({ body, cloth: { joint: 'neck', color: 0xe07020, against: 0xf0e6d0 } });  // a scarf pushed off what is behind it
hero.reset(ctl.anim.x, ctl.anim.y);
function tick(dt) { hero.update(dt, ctl.anim, wind.sample); }  // each fixed tick, after ctl.update(dt, input)
function draw(r) { hero.draw(r); }  // cloth behind, the figure, the knot
const rep = figureCheck(body.fig, { role: 'hero', marks: body.faceMarks });  // rep.face, rep.problems
```

- **States** (`hero.states.state`): idle, run (a flight phase, bent arms that pump), anticipate (a crouch on the launch floor),
  rise / apex / fall (one air pose eased by `vy`), land (a squash scaled by the fall speed), climb (its BACK to the camera).
  `createStates(body, o)` is the machine alone; `S.pose('apex', 0)` holds one pose for a sheet.
- **Another body**: `createHero({ body: fox, plan: quadrupedPlan(fox) })` on four legs. A plan of your own: `{ size, poses: { idle(vec, S), … },
  apply(body, S, a) }`: `size` numbers a pose, `apply` writes `S.vec` to the body, `a` null on a reset (`ref.mjs api anim/bodyplan`).
- **What makes a small hero look made**: one outline; two or three things that lag the body, each on a spring of its own (a scarf,
  ears that trail the speed, a tail that lifts in a fall, a strap); legs tucked in the air; a shadow that shrinks with the jump.
- **Checks**: a `boxes()` row with `role: 'hero'` and `state: hero.states.state` gets the face test and is measured per state over
  the clip (§0.6); `ribbonCheckLit` holds a scarf against what is behind it; `createOcclusionMeter` tells how long nearer
  layers hide the hero.

## 5. Motion numbers relative to height

H = standing height in px. At 18 px, 1 px = 5.5 % of H: small numbers are big.

| quantity | value |
|---|---|
| half stride (foot ahead of the hip at touchdown) | walk 0.17–0.2 H, run 0.3 H; `cycleLen = 2 · halfStride / stance` (walk ≈ 0.6 H at stance 0.62) |
| leg length (two bones, hip to ankle) | ≈ hip height − ankle; legs that are too long bend at mid stance and look crouched |
| walk speed | 0.9–1.6 H/s; heavy creature 0.5–0.8 H/s; run ≈ 6.7 H/s (120 px/s at 18 px), a step every 333 ms |
| stance share | walk 0.6–0.72 (heavy 0.7+), run 0.35–0.5; at game run speed 20–30 % |
| walk bob | 1 px at H ≤ 30 (2 px reads as a hop); ≈ 3 % H above |
| foot lift | 5–7 % H (walk), 12–20 % H (run) |
| arm swing | ±0.3–0.45 rad walking, opposite to the leg on the same side; a loaded arm ±0.1–0.15 |
| lean into speed | 0.05–0.12 shear walking, 0.12–0.17 running (≈ 2–3 px at the head) |
| idle breath | 1 px (head and shoulders only, feet fixed) every 2.4–4 s; big bodies `sy` ± 0.8–1.2 % |
| squash on landing | −2 px for 3 ticks, −1 px for 3 ticks (21 → 19 → 17 → 16, not 21 → 17); jump ±1–2 px |
| tail swing | ±10° running (±25° reads as flapping); a flick every 1.5–3 s idle |
| cloak / cape trail | ≤ 4 px behind the idle outline, ≥ 3 px thick |
| hair, tufts, straps | sway 1.5–3 px at the tip, phase lag 0.04 cycle per tuft down the body, drag 0.05–0.07 s × speed |
| look | eye 1 px with the lean, 3–4 px for a look; head turn ≥ 80 % width in a body turn |
| dash pose | flat, ≈ 0.5 H tall × 1.2 H long |

## 6. Loops, films and crowds

A seamless loop needs every motion periodic in T: functions of `r.time` with whole cycles (`core/period.js` `cycle`,
`wave`, `pulse`, `loopWind`, and the actor helpers below), not simulation; what must simulate loops through `createStitch`
(`life.md` §4). A film replayed from t = 0 may also simulate. Check: `__px.time(0)` and
`__px.time(T)` byte-identical, `record.mjs --motion` seam ≈ the mean change per frame, `record.mjs --twice` identical.

### 6.1 Actors that enter and leave a loop

`createPath` (`ref.mjs api path`) says where an actor is at second t. `way.at(t)` gives x, y, `face`, `stride` (0..1, a WHOLE
number of them from end to end: the seam meets the same foot pose) and `strideLen` px, `moving`, `speed`, `still` (seconds
to the nearest walk: ease a stand pose in with `min(1, still / 0.3)`) and `turned` (seconds to the nearest turn: narrow the
figure round it).

| the actor should | give `createPath` |
|---|---|
| cross the frame and leave | places with seconds, the ends a figure width OFF frame; `every: T` leaves it out of sight for the rest |
| appear from behind something | a first place behind an occluder drawn at a nearer z (a post, a door frame, a wall end) |
| pace and idle | two places in frame, `speed`, `wait` at both ends (there and back is the default) |
| come and go several times | `then: 'again'`, `laps` 2–3 (speed rises with laps: keep it in the §5 range) |
| differ from its neighbours | `phase` per actor (0..1 of a lap) |

**A row that passes for ever** (a column, a herd, a train of carts) repeats after speed × T px. Make that at least the frame plus one
body, or the same one leaves while it enters, and the speed whole px per captured frame, or the row judders.

Pick `stride` from the figure (§5), not from the loop: the path fits whole ones into a crossing. Speed is its px over its
seconds; pick them so that it lands in the §5 range.

```js
import { createPath } from './engine/path.js';
// once: a walker (W = createWalk(...), height H) that enters from the left, crosses and leaves right in 8.4 s of a 12 s loop
const way = createPath({ through: [[-30, 300, 0], [670, 300, 8.4]], every: 12, ease: 0, stride: H * 0.6 });
// inside render: feet + bob for this frame, then pose the figure
const s = way.at(r.time);
W.halfStride = (s.strideLen * W.stance) / 2; walkAt(W, s.stride);
```

### 6.2 Crowds

Many figures are one call, `createMembers` (§0.5). Three to six with parts to play are bodies, one rig each, posed per frame: give number i
whole laps per loop, a phase that does not bunch (`i * 0.618 % 1`), a size, a ramp, a hat or a prop, a row and a direction by `hash2(i, k, seed)`.
Rows farther back: smaller, fogged by their z, slower in px/s.

### 6.3 Into the picture, and actors on background layers

A walk into the picture and back is a timetable on feet, for the solid body: `createPath({ through: [[x, y, second], …], every: T,
steps: stepping({ height, slant }) })`. The person shrinks with the ground (a body for every whole height) and no foot slides, in any
direction (`ref.mjs api path/stepping`). `way.falls` lists every footfall with its second and place: prints in snow, dust, a sound,
a ring in a puddle.

An actor on a parallax layer (a cart on a far road, walkers on a far ridge, a light crossing a far bridge)
is drawn per frame at `layerToWorldX(layerPx, parallax, r.camera.x)` (and `layerToWorldY`; the scalar form of
`liveFromLayer`, `scenes.md` §8.19), at the layer's z, so fog,
light and parallax match its layer. Keep it small (crowd row of §1), low contrast and slow; no emissive
accent unless the layer's mood is night.

### 6.4 Bystanders do something

A second figure that only stands (a shopkeeper, a guard, workers on a far platform) is a prop with a face, and so is a hero who
stands at the goal for the last seconds of a clip. Every named figure on screen gets ONE action with a
start, a hold and a return, on its own cycle count, and the hero's last beat is an action too (light a lamp,
wave, sit, look up):

| action | how (all with `createKeyLoop`, §0.1) | reads at |
|---|---|---|
| carry a load across and back | `createPath` between two marks, `wait` at each, + a crate drawn at the hands (`add`), `bow` .15, a set-down key with a hold | ≥ 14 px |
| wave, hail, point | one hand's target 0.9 H up and out, two quick sways at the top (keys 0.05 apart), hold, drop; the figure faces the hero | ≥ 14 px; the arm must leave the silhouette |
| haul a line, turn a winch, pump | both hands on one target that travels 4–6 px toward the body and back, the bow following (`bow` .2 → .4); the line is a thread between two places (`createThreads`, `strung`) whose near end follows the hands (`line.end(1, x, y)` each tick, `life.md` §2) | ≥ 18 px |
| sweep, scrub, hammer, sort | the work loop of §0.1 | ≥ 20 px |
| far figures (4–16 px, on a background plane) | `drawTiny` with two poses toggled every 20–40 ticks and a 1–2 px carried block; a pair that swaps places | 6 px |

Two figures never share a cycle count (2 and 3 per loop), and none is frozen in its rest pose for more than a
second. In a game the action may wait on the hero: the guard raises a hand as the hero comes within 60 px (start
the key loop's clock then). Give each a `boxes()` row with its `state`, so the checks judge it while it acts (§0.6).

### 6.5 Small looping life

| life | size | motion (whole cycles per loop) |
|---|---|---|
| perched bird, rodent, lizard | 4–10 px | `loopBump` head bobs / pecks (width 0.05–0.1), a tail flick, `loopBlink` |
| flying birds, bats | 3–7 px (from 10 px `createBody` with `winged()`) | `wingToBatch` with `flapAt` (§16), or a `wingPhase` two-pose toggle every 3 ticks, on a `loopFlight` path |
| a bird or bat as a subject | 24–64 px | the wing rig in a figure: `wingPose` + `wingToFigure`, `loopFlight` from perch to perch (§16) |
| insects, fireflies, a flock, a school | 1–7 px | `createMembers` (`life.md` §2) |
| one fish, a shape under water | 4–12 px | a slow `createPath` there and back, body wave = `wave` with a phase lag per segment; larger: `bending()` (§0.10) |
| a resting creature | any | four legs: `set('lie')`, `set('curl')`: breath, an ear twitch, blinks (§0.2) |

Fake a spring along a chain with a phase lag per segment (0.1–0.25 cycle from root to tip) and a small second harmonic
for overshoot.

## 7. Game actors: order, springs, feet

- **Gameplay and look are separate.** The controller publishes a record (position, velocity, grounded, facing, state, one-shot
  event ids); the rig reads it and the ground, and never writes back. Cosmetic sims never push a body.
- **One fixed tick, one order:** controller → pose targets → springs → feet → secondary motion → build. `draw()` only replays
  what the tick built.
- **Spawn complete:** `time(0)` draws everything: feet planted, chains reset at their anchor, the light at full strength, cloth
  pre-rolled.
- **Springs** for what lags (`createSpring`, `createSpringBank`, presets `SPRING.squash / lean / look / tip / cloth / heavy`;
  `ref.mjs api anim/spring`). Frequency (Hz) / damping that work on 12–40 px figures: squash 7 / 0.35 (one overshoot) · body
  drop 13 / 0.75 · lean 5–9 / 0.9 · look 4–9 / 0.8–0.9 · cloth and hem 4.5–5.5 / 0.45 · a dangling tip 3 / 0.3 (2–3 rings) ·
  a heavy settle 2.5 / 0.7 · a strike 30–44 / 1. A part that trails by `lag` s has f ≈ 1 / (2π · lag). A prop appears on a ramp
  (`rampToward`), not on a spring.
- **Feet by distance:** `stridePhase` advances with the px moved, `noSlideCycle(halfStride, stance)` px a cycle. A planted foot is
  pinned to the px it touched down on; a lifting one swings from where it really was. Stopping mid-swing: keep the phase
  running at ≥ 6 px/s until both feet are down.
- **A turn** takes 7 ticks through a narrowed view (`turnFacing`): body to 72 %, head to 80 %. The whole figure scaled by the turn is
  a 3 px pillar. A strike, a dash, a hit snap round at once.
- **Legs on uneven ground** (a walker of any leg count): `createGait` plants feet in world space and moves one when it is
  `stepDist` from its home and no foot of another group is in the air. For a body of 16–24 px: stepDist 3.5–6 px, stepTime
  0.1–0.12 s, lift 2–3 px. The body rides the feet: a spring toward their height, pitch from `gaitSupport`; `g.stepped` is
  the footstep sound, the dust, the kick to every loose part.

## 10. Secondary motion

| part | tool | settings that work |
|---|---|---|
| tail, tip, antenna that keeps a curl | `createChain` + `chainSetRestCurl` + `chainVerletStep` | 4–5 points, gravity 120–200, drag 6–24, `pose` 6–18 (antenna 38–46), `poseTip` 0.3, `maxStretch` 1.05 |
| hair, fringe, tassels, hanging threads | `createStrandBank(lengths)` + `strandStep(B, dt, vx, vy)` | per-strand f = 4.5 − 0.62·len Hz (min 0.8), z 0.12; `strandKick` on footfalls |
| vine, tentacle, long neck | `createTentacle` + `tentacleStep` + `tentacleWave` + `taper` | control springs 1.2–1.6 Hz z 0.7–0.75; wave amp 1.5–4 px |
| reaching arm, curling limb | `createFabrik` + `fabrikSolve` | starts from the current shape: coherent curls; `bias` stops flips |
| flag, banner, sail, sash tail in wind | `createWaveCloth` / `waveStrip` + `ribbonDraw` (§20) | closed form: loops, one quad per cell |
| rope, cable, cape, net that reacts to hits | `makeRope`, `makeCloth` + `createWindField` | cloth spacing 3 px, `pinCorners` for a sag that makes folds; `wrap: true` lays it over ledges and crates; `tear`, `sim.cut()` |
| grapple, tow line, leash | `makeRope(hook, body, 14, { wrap: true })`, `sim.couple(rope.last, body)`, each tick `sim.reaction` | lies round corners, a swing keeps its height; no corners: `createPendulum` |
| anything soft: slime, a ball, a sack, a pudding | `makeBlob({ outline })`, `drawBlob(r.batch, blob, ramp)` | keeps its area; `stiffness` .05 a puddle, .8 a ball; `pressure` pulses |
| wings | §16 | below 4 px `wingPhase(tick, 3, offset)`: two poses toggled at 10 Hz |

- `chainImpulse` on stops, hits, landings (2 ticks AFTER touchdown: follow-through); `chainShift` on teleports (no
  whip). Wind is a velocity the points approach (`wind` 1/s); a local gust is `windField.puff(x, y, r, vx, vy)`.
- A tentacle strike is a lever, not a spring: set the straightened control points rotated about the root, call
  `tentacleStep(T, 0, …)`; ease rear-ups (smoothstep over 18–30 ticks).
- With an `outline` style a polyline is drawn twice (outline, then the fill 1 px thinner each side): keep widths
  ≥ 3.4 px or the thin end is all outline.

## 11. Emissive accents

- **One emissive accent per creature, and it is a real light** (`r.addLight`, radius 2–3× the accent's reach).
  Everything else is dark albedo lit by the engine.
- **The light is not the sprite.** `createLightFollower` (rise 0.03 / fall 0.02 per tick, position eased 0.3) gets the
  OPEN accent's position and intended strength, never the blink, squint or back view. Without it the room dims on
  every blink and hit. Flicker the sprite (`flickerAt(table, t, 9, 0.85, 1)` on its fx gain); the
  cast light swells ±2 % at most.
- **Accent pixels unlit and opaque** through `r.fx` (`blend 'alpha', lit: false, gain 1.18–1.2`, z just in front of
  the body) so room light never tints them. Under them a batch rect with LOW `emis` (7–40) feeds a 1 px bloom ring;
  high `emis` puts a 5 px glow disc over the face. `emisGI` holds the GI feed constant while `emis` pulses.
- Kinds: `'spark'` carried light (weak only on the HERO band: draw its carrier at `Z.HERO`, or the light floods it;
  i 1.1, r 48 for a hand-held light at 640×360), `'point'` pools on walls (≤ ~8 per view), `'glow'` a glowing patch
  in a lit scene.
- Telegraphs pulse hue and an additive halo with emissive × luminance held constant; the real light follows a slow
  heat value (up 8 ticks, hold, down 10). Otherwise the floor strobes.
- In the dark keep the figure a dark silhouette, add a warm additive rim through `r.fx` over its rim rects only, and
  step cloth 1–3 ramp steps darker so it never sits at the wall's value. Do not brighten the room.

## 12. Timing of common actions

| action | timing (ticks at 60 Hz) |
|---|---|
| facing turn | 7 ticks through a narrowed view (rate 0.22, min 0.34); a creature yaw 12–16 ticks; urgent actions snap |
| blink | 6 ticks (100 ms) every 180–360 ticks (3–6 s), from `hash01(tick + seed)` |
| idle | breath 2.4 s, gust on a chain every 3–4 s, look-round after a few seconds; never still > 20 ticks. Give idle motions unrelated periods: when their slow peaks coincide nothing moves |
| jump anticipation | physics leaves at once; tick 1 draws the crouch ON the launch floor, tick 2 neutral, then sprung stretch |
| landing | squash 2 + 3 ticks; tail / cape whip 2 ticks after touchdown |
| strike | 2 wind-up, 4 active, ~10 recovery; fire your slash (`drawn`, a way of `createMarks`: `life.md` §3) on the first active tick (whole for ~6 ticks, gone after 17) |
| hit | interior flash 2 + 2 draws (outline, eye stay); hit-stop 6 heavy / 12 phase / 20 kill (the game freezes, not the rig) |
| invulnerability | a ghost palette over the same outline and eye, visible 60/60 ticks (never blink the figure out) |
| afterimages | the poses of 4, 8 and 12 ticks ago, each gone after 14, in one dark tone just behind the figure |
| telegraph | ≥ 0.3 s (18 ticks), lock the aim before the end (`createTelegraph`, `telegraphTick` → TG_LOCK / TG_DONE) |
| contact moment | the action returns ticks-to-contact and fires an event ON that tick; the world reacts then, light ramps 6–10 ticks with ~10 % overshoot |

## 13. Per-tick no-pop rules

| band | limit |
|---|---|
| body box width change | ≤ 4 px per tick |
| body box height change | ≤ 3 px per tick |
| eye travel | ≤ 4 px per tick |
| prop appearing | ≤ 5 px per tick |
| planted foot | 0 px slide, counted on drawn pixels |
| ground row | a foot touches it only on planted ticks |
| idle stillness | ≤ 20 ticks without a changed pixel |
| visibility | the figure is drawn on 60/60 ticks; two legs visible on ≥ 80 % of run ticks |

A rig needs no browser: step it in Node and compare `fig.bounds` and `R.at(…)` tick by tick. For drawn
frames: `record.mjs --frames <dir>`, `refkit.mjs sheet` of 4× crops, `record.mjs --motion`.

## 14. Reference video to numbers

Period, extremes, timing and the order of parts are read off a clip as for any shape: `references/motion.md` §6
(`motionFromSamples`, `refkit.mjs frames`); getting a clip: `references/references.md`.
For a body, read three more things: which limb is planted in each frame (the stance share), how far the root rises and
falls (§5), and what trails (§10). In a game, gameplay numbers override a clip's timing.

## 15. Gotchas

- `createChain` lays the chain out at (0, 0): `chainReset` at the anchor on spawn, or the tail whips across the room.
- `strandStep` divides by dt: never call it with dt 0.
- Styles are reset each frame, and batch styles are sticky per field: set them in every draw, with all their fields.
- A part of yours that slides off centre, or is gone, in the front view: `fig.z(0)`, `fig.solid(k)` (§3).

## 16. Flying creatures: wings and flight paths

A wing seen from the side is not a triangle toggled between two poses: it is an arm, a patch of secondaries, and a fan of
primaries that lag the stroke. `anim/flight` has that wing and a flight from perch to perch along a path (`ref.mjs api path`); the
poses (folded, flap, glide, soar, flare, tuck): `ref.mjs api anim/flight`. Bats, birds and leaves by the dozen: `createMembers`.

- **Sizes** from the body length B: arm ≈ hand ≈ 0.25–0.35 B, primLen 0.3–0.45 B, chord 0.2–0.3 B; 5 primaries above 24 px,
  2 below, 0 for a membrane wing (bat, dragon, insect: the patch reaches the hand tip, scalloped between the fingers).
- **Rate**: 3–5 Hz cruising, 5–7 Hz on takeoff; small birds faster, big ones glide more. The body lifts against the stroke
  (`bob` × 0.08–0.12 H px).
- **What sells a landing**: the path dips under the perch and rises into it (`.curve`); the wings brake high and spread, legs
  down, tail fanned, over the last half second (`flare`).
- Below ~14 px skip the figure: `wingToBatch(r.batch, W, x, y, facing, wingColour, featherColour)`.
- A path that ends where it starts loops seamlessly; so does one whose two ends are off frame.

```js
import { createBody } from './engine/body.js';
import { winged } from './engine/body/winged.js';
import { CROW } from './rows/winged.js';
const bird = createBody({ built: winged(), row: CROW, size: 64 });      // px, wing tip to wing tip: 10–140
const trip = bird.take({ T: 10, x: 120, y: 200, cues: [                 // y: the branch
  { t: 1, fly: [330, 150], in: 2.2 }, { t: 4, pose: 'preen' }, { t: 6, fly: [120, 200], in: 2.4 }, { t: 9, face: 1 }] });
trip.at(r.time).draw(r);
```
Another animal is a row laid over the nearest: `row: [CROW, { tail: { len: 0.5 } }]` (`ref.mjs rows winged` says what to measure, in which
order). In a game `bird.live()`; by a lamp `tone: 'lit'`; hundreds `createMembers`. Wings on a horse: `carry`. Below 16 px the colours
tell the kinds apart.

What stands above this block about sizes and rates is for the bare rig (`createWing`), a wing drawn into a figure of your own. To
check a stroke, draw it as a pose sheet (§19): one cell per `flap` phase 0, 1/8 … 7/8.

## 17. Metal and glossy materials

A metal part under a warm light washes to one flat colour when (a) its ramp is already the colour of the light,
(b) its top steps × the light pass `litClamp` (they all clip to one
value), (c) the palette has no lit steps for it, and (d) it is shaded with soft matte bands. Metal reads by value
contrast inside the part — a near-white glint next to a dark reflection band — not by its hue.

| do | how |
|---|---|
| a wide value range, low chroma | the ramp runs near black → light grey with a slight tint (steel blue-grey, brass olive-grey, copper brown); the light brings the warmth |
| keep the top under the clamp | `rampUnderLight(ramp, light, { fill, litClamp })` at build time: `distinct` ≥ steps − 1 and `clipped` ≤ 1. Light = colour × intensity × `lights.k` × ~0.5 near a lamp (`references/light.md` §14) |
| hard bands | part option `finish: 'metal'`, 6–8 steps, `base: 3` |
| glints that face the light | `createGlints` + `glintDome` / `glintTube` / `glintAdd` at build, `glintsDraw` after `fig.draw`, through unlit additive fx |
| the lit colours in the palette | `mixRamps([metal], [light])` (`references/light.md` §14) |
| a seam or engraved line | `pattern: (u, v) => (Math.abs(v − 33) < 0.6 ? −2 : 0)`: a −2 line reads as a plate edge |

Of the points `glintDome` spreads over a round mass only the one halfway between the light and the viewer shows, and it moves
when the light or the turn moves (`h`: the light's height toward the camera, 30–40 px; `ref.mjs api anim/gloss`).

```js
// build time (rest space of the figure): a helmet dome, a breastplate, an arm plate
const GL = createGlints(64), FX_GLINT = { blend: /** @type {const} */ ('add'), lit: false, gain: 1.3, z: Z.HERO - 0.008 };
glintDome(GL, 1, 54, 8, 6.5); glintDome(GL, 1, 33, 9, 8.5); glintTube(GL, 5, 37, 9, 27, 3);
const STEEL = rampFrom([0x08090c, 0x1a1d24, 0x343a44, 0x565e6a, 0x7c848e, 0xa4aab2], 8);  // PLACEHOLDER
const check = rampUnderLight(STEEL, [1.9, 1.05, 0.45], { fill: [0.2, 0.2, 0.24] });  // { distinct: 8, clipped: 1 }
// render, after fig.draw(r.batch, x, y):
r.fx.style(FX_GLINT);
glintsDraw(r.fx, fig, GL, x, y, { x: lampX, y: lampY, h: 30, reach: 150 }, 0xfff0d8, 0.45, 16, true);
```

Gloss (`finish: 'gloss'`) is for lacquer, enamel, wet skin: matte bands plus one narrow lit
band; give it a glint or two, not the metal treatment.

## 18. Soft shadows for figures

Figures are drawn at `occ: 0` (§3), so they cast no engine shadow.

| body | its shadow |
|---|---|
| `onTwo`, `onFour`, `onMany` | lies by itself: the outline of this frame, away from `env.sun`. `shadow: { lamp: { x, y } }` in a room lit by a fire, `'spot'` a soft spot, `'full'` that spot whole on a floor seen from above, `false` none |
| `fromAbove` | lies by itself: `shadow: [0.6, 0.5]`, px right and down per px of height; `false` none |
| `winged` | give `take()` or `live()` the `ground`, or call `bird.shade(r, x, y, ground)` before `draw`: the row of the floor; from above px over it |
| `bending`, `beating` | none: `contactShadow` where one lies on the ground |

For a figure of your own, through `r.fx` after `fig.finish()` (`ref.mjs api anim/shadow`):

| helper | what | z |
|---|---|---|
| `contactShadow` | nested half ellipses from the ground row down, darkest at the core; shrinks and fades with `lift` (jumps, flight). Width ≈ 0.5 H on two legs, the body length on four | the figure's z + 0.004 |
| `wallShadow` | the silhouette thrown by a near light onto the wall behind. `depth` = the way to the wall over the way to the light: 0.3 a figure at the wall, 1 one in the middle of the room | `Z.WALL − 0.004` |
| `floorShadow` | a long tapered band along the floor, away from a fire or a low lamp; a light overhead throws a short one | the figure's z + 0.004 |
| `groundShadow` | the figure's own outline laid on the ground it stands on, `flat` px down the picture (0.1–0.2 at noon, 0.5 toward evening; under 0: away from us) and `skew` px sideways per px of its height. It moves as the figure does | the figure's z + 0.004 |

They are translucent black mixed BEFORE the palette snap: under ~0.35 alpha one can be swallowed whole, on a dark floor most of
all; a little more breaks up into dashes. The defaults (0.55–0.6) lie whole on dark and light floors.
Wall and floor shadows hold theirs over the near half of `reach` (px from the light; 200 along a floor), then fade: where nothing shows,
give a longer `reach` before a darker `alpha`, and look with `--view light` whether the floor there is lit at all. On a thin ground
strip with a background layer right above it set a receiver band first,
`r.fx.style({ on: [z0, z1] })`, and draw at `Z.SURFACE − 0.01`, or the shadow smudges the background (`scenes.md` §8.25).

## 19. Views, model sheets, turnarounds, actor boxes

A model sheet shows a character from the front, three-quarter, side and back, then an action strip, all at one scale.
Each view must read as DRAWN from that angle, and the figure check measures it (the look items in the table; `view-drawn`
in views with |`fig.front`| ≥ 0.85, on bodies from a plan, from 40 px of height).

**Design before code.** Per view, list what it must show: the silhouette's widest part, what faces the
camera (eyes, a chest panel, a bill), what belongs to the back (a shell, a pack, a tail fan), the lateral places and
each mass's width across against its depth. Thumbnail the four silhouettes in black at 1×: if front and side share
an outline, change a mass's `across`.

**The views.** `heading` of a body (or `fig.begin({ yaw })`) sets a view:
`VIEWS.front` (π/2), `threeQuarter` (π/4), `side` (0), `threeQuarterBack` (−π/4), `back` (−π/2), and the same facing
left (`sideLeft`, `threeQuarterLeft`, `threeQuarterBackLeft`). `turnaroundView(i, n, out)` gives the standard sets:
n = 4 front, 3/4, side, back; n = 5 adds the 3/4 back; n = 8 walks all the way round; `out.label` names each.

| what a view needs | how the body plans do it | in your own parts (`add`) |
|---|---|---|
| paired parts beside the body (`side-parts`) | arms at ±the shoulders' half-width (their hands round masses), legs at ±the hips', eyes at ±a third of the head (`fig.z`) | `fig.z(±w)` before each side's shape, `fig.z(0)` after; an ellipse or poly there is wrapped in `fig.solid(k)` (k = width across / depth along u: 0.3–0.5 a flat bag or plate) or it is 0–1 px wide from the front and back (capsules keep their radius); its pattern is read round its own middle, mirrored on the −z twin |
| masses as wide as they really are | `solid(k)`: torso 1.15, head 0.95, plan bodies `across` | `fig.solid(k)` before the mass |
| a face only from the front half (`view-drawn`) | both eyes ON the head from the front, none from the back (`fig.depth(eye) > 0`); nose and `over` panel hidden from the back; a snout or muzzle hangs under the eye line in front and goes behind the head at the back | `if (fig.front > -0.2)`; a face part is drawn before the head while `fig.front < -0.2` |
| both legs and their feet, front and back (`view-drawn`) | a pair's roots sit apart across the body (the z of `at`); a foot or shoe is drawn wider than the leg while \|`fig.front`\| > 0.75 (a plan's `foot: [len, r, across]`); its width is read from the silhouette at the ground, so a part of yours drawn on it counts | `fig.z(z); fig.solid(across / len); fig.ellipse(…)` |
| near and far thin limbs told apart (`limb-split`) | a pair with a joint radius under 3 px (on two, four or many legs) draws the far twin 2 ramp steps down (`far: { dim, ramp }`), 1 from the front and back (§3) | the far part `dim` 2 below the near one, or a ramp of another hue (`figureCheck(fig, { pairs: [[near, far]] })` measures yours) |
| marks that hold (`marks-hold`) | a `pattern` adds steps to the form tone and clamps at the ramp's ends (§0.7) | 2+ px and two steps off the tone under it, in shade too: `base: 3` on 5–6 colours, or a darker part on top |
| the back of the head, a shell, a pack from behind | hair covers the head while `front < -0.25`; a plan's head goes behind its body | draw it in `'back'`, and in `'front'` while `fig.front < -0.2`, inside `fig.solid(k)` (without it an ellipse or poly has no px from behind) |
| one light for every cell | `sheetEnv()` | the figures' `light` = the sheet's `key` |

```js
// sheet.js — a model sheet: the standard views on the top row, a walk strip on the bottom row, one rig.
import { createPoseSheet, createSheetCell, sheetCell, turnaroundView, sheetEnv } from './engine/pixelcore.js';
import { createWalker } from './walker.js';  // §0.7 (any body plan works the same way)

export const SHEET_ENV = sheetEnv({ key: [-0.55, -0.83] });  // renderer.setEnvironment({ palette, ...SHEET_ENV })
const S = createPoseSheet({ cols: 5, rows: 2, view: [640, 360], pad: 10, label: 12 }), C = createSheetCell();
const V = { yaw: 0, label: '' }, walker = createWalker();
// a box per cell, <name>:<view>: walker:front … walker:walk-5
const NAMES = Array.from({ length: S.n }, (_, i) => (sheetCell(S, i, C),
  `walker:${C.row ? `walk-${C.col + 1}` : turnaroundView(C.col, S.cols, V).label.replace(/\W+/g, '-')}`));

/** @param {any} r renderer (inside render) */
export function renderSheet(r) {
  const R = walker.R;
  for (let i = 0; i < S.n; i++) {
    sheetCell(S, i, C);
    if (C.row === 0) { turnaroundView(C.col, S.cols, V); R.set('stand'); R.heading = V.yaw; }
    else { R.set('walk', C.col / S.cols); R.heading = 0; }  // fixed phases through one stride
    R.build(); R.draw(r, C.x, C.floor, undefined, NAMES[i]);  // the 5th argument: this call's actor box
  }
}
```

Labels (`V.label`) go in `drawUi` with `uiText` at `C.lx, C.ly`. Cells are ~116 × 165 px here: a body up to ~110 px wide
and ~130 px tall. A character sheet's figures stand ≥ 80 px where the cells allow (`FIGURE_MIN_H.closeup`), never
under 40. `round.mjs` prints each view's share of its cell's height: one box per cell, the cell the frame over the
grid of the page's `inspect()` `{ views, cells }` (else read from the boxes).

**Check each view**: `figureCheck(R.fig, { role: 'closeup' })` after each cell's `build()` (sizes, head share, flat
parts, the view rows above), and look at a 3–4× crop of the row beside `gallery/source/creature-closeup` at the same scale.

**Actor boxes** let scripts crop the moving actor instead of guessing where it is. In `render`, after drawing:
`actorBoxFrom('hero', fig, x, y, r.time)` (it keeps a copy of the figure's cells, so the lit check reads the silhouette
drawn at THAT box) or `actorBox('hero', x, y, w, h, r.time)` for anything drawn another way. ONE NAME IS ONE BOX, the
last reported: a sheet names a box per cell. `actorBoxes()` returns them as `{ name, x, y, w, h, t }` (`t` tells a
stale box). Give them to the page through the scene, `boxes() { return actorBoxes(); }`: `__px.boxes()`
then returns them (with view px `vx, vy`), `shot.mjs --box hero` writes a crop, and `round.mjs --box walker:side`
adds it to the round sheet (`framework.md` §13).

### 19.1 The sheet page

`new-project.mjs <dir> --kind character` copies `assets/pages/character.js` as `main.js`. A sheet has no
`plan.json`, no `layerStack`, no `keyLight`, no fog and no point lights:

- **Paper.** The palette holds the figure's ramps and a neutral PAPER ramp (10 steps). ONE baked layer: a backdrop
  at `Z.WALL` with `occ: 0` (`occ: 255` puts every figure in shade; with no layer the sheet light's dark sky
  shows) and, under each row, a floor band one step darker at `Z.SURFACE`, `occ: 0`.
- **Light.** `setEnvironment({ palette, ...sheetEnv({ key }) })`: ambient and one soft key, the sun's depth and cast
  shadows off (a scene's sun drops a dark copy of each figure on the paper, a scene lamp tints one side of it).
  A carried light keeps its emitter px, not its cast light.
- **Floor.** The contact shadow stays on the floor band: it starts on the ground row and goes down, so none lands
  on the backdrop (`r.fx.style({ on: FLOOR_BAND })` keeps it off anything else).
  A sheet with no floor: `shadow: false`.
- **Side parts.** A part at `fig.z(±w)` or on the back is wrapped in `fig.solid(k)` (§19).
- **Cells and boxes.** 4 views over a walk strip (2 strides in a 4 s loop), one rig per cell, created WITHOUT
  `name`; each cell reports its own box, `actorBoxFrom('figure:<view>', …)`: `figure:front`, `figure:3-4`,
  `figure:side`, `figure:back`, `figure:walk-1` … (`round.mjs --box figure:front`).

## 20. Flags, banners, sails, sheets, sashes: wave cloth

Most cloth only has to ripple in wind: a flag, a banner, a sail, laundry, a curtain. `createWaveCloth` is a small grid
moved by travelling waves in closed form, with one ramp step per cell from the fold's facing: folds read as bands of
tone, the cloth foreshortens where it turns, the free edges ripple together. No simulation, so it loops (pass a cycle
value) and costs one quad per cell. Cloth that must react to things: `makeCloth` (§10).

| cloth | `pin` | settings that work |
|---|---|---|
| flag or banner on a pole, strong wind | `'left'` | cells 3–5 px; `amp` 0.1 × w, `waves` 1.2–1.6, `sag` 0.1–0.15 |
| pennant, streamer, long thin flag | `'left'` | 3 rows; `waves` 1.5–2, `sag` 0.25 |
| a flag in almost no wind | `'left'` | `amp` 0.05 × w, `waves` 0.6, `sag` 0.6 |
| hanging banner, sheet on a line, curtain | `'top'` | `amp` 0.1–0.15 × w (the default, 0.12 × h, is flat on a cloth far wider than tall), `waves` 0.9–1.2, `swing` 2–3 px with `swingPhase` |
| sail, a cloth bulging in a draught | `'top'` | `belly` 0.1–0.13 × w, `amp` 0.03 × w |
| sash tail, streamer, ribbon, reins | `waveStrip` + `ribbonDraw` | 8–10 points, width 3–5 px, `twist` 1–1.5 |
| many that stream together: kite tails, a fringe, a tassel, hair, sea grass | `createWaveStrands`, `waveStrandsAt`, `waveStrandsDraw` | `to` the wind (radians from straight down), `spread` 0.1–0.3; a wide fringe `across` 1–2 |

```js
// a flag on a pole and a sash tail streaming from a figure's neck; every motion whole cycles per T-second loop
import { createWaveCloth, waveClothAt, waveClothDraw, waveStrip, ribbonDraw, cycle, makeStyle, rampFrom, Z } from './engine/pixelcore.js';
const FLAG = rampFrom([0x2a0c0c, 0x5e1a16, 0x9a3424, 0xd0603a, 0xf0a070], 6);  // PLACEHOLDER, 5–6 steps
const S_CLOTH = makeStyle({ z: Z.PROP, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat' });
const flag = createWaveCloth({ cols: 10, rows: 6, w: 40, h: 24, pin: 'left' });
const XS = new Float32Array(10), YS = new Float32Array(10);
// options hoisted once and mutated: no object or closure is built per frame
const WIND = { amp: 4, waves: 1.3, sag: 0.12 }, FLAG_DRAW = { pattern: (/** @type {number} */ i, /** @type {number} */ j) => (j === 2 ? 1 : 0) };
const SASH = { twist: 1.5, cyc: 0 };
/** @param {any} r @param {number} T */
function drawCloth(r, T) {
  const b = r.batch;
  b.style(S_CLOTH);
  waveClothAt(flag, cycle(r.time, T, 3), WIND);  // 3 waves pass per loop
  waveClothDraw(b, flag, 61, 42, FLAG, FLAG_DRAW);  // a lighter stripe rides the folds
  // the sash: from the neck knot, streaming behind a figure facing right, drooping a little
  waveStrip(XS, YS, 10, 120, 190, -1, 0.15, 34, 3, 1.2, cycle(r.time, T, 4), 6);
  SASH.cyc = cycle(r.time, T, 2); ribbonDraw(b, XS, YS, 10, 5, 3, FLAG, SASH);
}
```

- `waveClothDraw(b, C, x, y, ramp, { dir, light, base, contrast, edge, pattern })`: `x, y` = the top of the pinned
  edge; `dir: −1` streams left; `light` = the direction to the key (match the scene); `pattern(i, j)` adds steps per
  cell (stripes, a border, an emblem block) that ride the folds, and `NaN` leaves the cell out (a flag shot to rags, a swallowtail).
- **Worn cloth: `drape: { ramp, length, open, hood, sleeves }` in the row of `onTwo()`** hangs a cloak, a robe, a cape or a skirt
  round the body (14–60 px, any view): a lit side, folds, a dark inside. It trails while the body walks; for a start, a stop, a turn and
  the wind call `R.drape.step(dt, x, y, life.wind)` every tick, or `R.drape.loopAt(t, T, path, { wind })` in a loop, before `R.build()`. In a
  crowd: `createStamps({ looks: [{ row: { drape }, colors }] })`.
- A sash on a moving figure: anchor `waveStrip` at the neck point (`R.at(J.neckU, J.neckV, out)` + the root), aim
  it at `(−facing, 0.15)` while running and `(−0.2 · facing, 1)` standing, amplitude up with speed. In a game
  simulate it instead (`createStrandBank`, §10) and draw the strand tips with `ribbonDraw`.
- Draw cloth at the z of what holds it (a pole prop: `Z.PROP`; worn: the figure's z − 0.002) and keep the ramp's
  mid step a value apart from the wall: cloth is a big flat area if its folds are only hue.
