# Formats — game, still, poster, loop / film, animated character, UI screen

**Read this when:** you choose the deliverable's format and size; you build a game, a still, a poster, a loop, a
film, a character sheet or a UI screen; you capture stills, record video or build a single file.

Every format is the same engine and the same page: a scene in `createApp`, captured through `window.__px`. What
changes is the internal size, whether the camera moves, how time is driven and which script makes the deliverable.
Nothing in the engine assumes one size, aspect or view: sizes below are presets and worked examples.
API names: `ref.mjs api` (framework.md §7). Paths are relative to the skill folder; `S=<skill folder>`; run scripts as
`node $S/scripts/<name>.mjs` from the project folder (relative page URLs resolve against `http://localhost:$PX_PORT`).

## Contents
1. [Pick a format](#1-pick-a-format)
2. [Sizes and aspect presets](#2-sizes-and-aspect-presets)
3. [Game](#3-game)
4. [Still and poster](#4-still-and-poster)
5. [Loop and film](#5-loop-and-film)
6. [Animated character](#6-animated-character)
7. [UI screen](#7-ui-screen)
8. [Capturing stills: shot.mjs](#8-capturing-stills-shotmjs)
9. [Recording video: record.mjs](#9-recording-video-recordmjs)
10. [Single-file build and budgets](#10-single-file-build-and-budgets)
11. [Porting notes (untested)](#11-porting-notes-untested)

## 1. Pick a format

| format | camera | time | deliverable | checks |
|---|---|---|---|---|
| game | follows the actor, scrolls | real-time ticks, input | page / single HTML file | rigid.mjs, perf, 0 console errors |
| still | locked at (0, 0), scene = view | one seek `--t` | PNG ×N nearest | look.mjs vs refs |
| poster | locked; portrait or print size | one seek | PNG ×N, lettering baked or UI | look.mjs, read at 1× |
| loop | locked (or a closed path) | pure f(`r.time`), period T | MP4 + GIF | `record --check` (t 0 ≡ t T, seam), `--twice` |
| film | path camera, cuts = scenes | pure f(`r.time`) or ticks replayed | MP4 | `--twice`, rigid.mjs when it scrolls |
| animated character | locked, actor centred | cycle of T | frame strip / sheet, GIF | foot slide, loop seam |
| UI screen | locked; UI on a lit backdrop | ticks (menus animate) | PNG / MP4 with `--hud`, page | text at 1×, palette tones, every state shown |

## 2. Sizes and aspect presets

`node $S/scripts/new-project.mjs <dir> --kind <k> --size <preset | WxH>` writes the size into the template `plan.json`
the page reads (a character page, and the starter with no `--kind`: into its `// px:size` line). Any WxH works; keep
both even.

**Sizes follow the frame**: `const S = setFrame(w, h)` and `S.px`, `S.len`, `S.count`, `S.fx`, `S.fy`
(`references/primitives.md` §9 has the table of what scales and what stays whole px; `unit: 1` in `createApp` or a
kit pins the numbers of a 360 px short side). Compose by shares of the frame, never by one frame's px.

| preset | internal | ×2 | ×3 | ×4 | ×6 |
|---|---|---|---|---|---|
| `16:9` (default) | 640×360 | 1280×720 | **1920×1080** | 2560×1440 | **3840×2160** |
| `16:9-small` | 480×270 | 960×540 | 1440×810 | **1920×1080** | 2880×1620 |
| `16:9-tiny` | 320×180 | 640×360 | 960×540 | 1280×720 | **1920×1080** |
| `4:3` | 480×360 | 960×720 | **1440×1080** | 1920×1440 | 2880×2160 |
| `1:1` | 360×360 | 720×720 | **1080×1080** | 1440×1440 | 2160×2160 |
| `9:16` | 360×640 | 720×1280 | **1080×1920** | 1440×2560 | 2160×3840 |
| `21:9` | 840×360 | 1680×720 | **2520×1080** | 3360×1440 | 5040×2160 |

**Choosing the size** is a design decision per work, made from the deliverable's aspect and the smallest thing that
must read: `references/translate.md` (Choosing the frame). A larger frame suits wide views with small figures; a
smaller one gives chunkier pixels and larger figures for the same effort. Only whole-number upscales keep pixels
square; the page does this itself (largest integer scale that fits, letterboxed), the scripts with `--scale` /
`--upscale`.

**What a change of size can break** is a pixel floor (a pattern cell, a ridge or a part under 3 px drops out; a
figure under its role's height stops acting): re-check the smallest thing that must read.

**Composition by shape of frame.** A plan's places are fractions, so one plan loads at any size, but a composition
is not aspect-free: re-stage it. Wide: the planes carry depth sideways, the subject sits off centre with room in
front of it. Tall: stack the planes vertically (a foreground base, the subject in the
middle third, depth and sky above), let one upright mass or a column of light carry the eye, and keep the lower
quarter calm for a caption or UI. Square: one subject, fewer planes. How the edges end: `scenes.md` §8.10. Branch in code on
`S.w / S.h`, never on a px count, and capture every deliverable format at its own size.
## 3. Game

A game seen from the side starts from `assets/pages/game.js` (`new-project.mjs <dir> --kind game`), one seen from
above from `assets/pages/above.js` (`--view above`), both built from `plan.json`: `references/translate.md` §8.1.

- **The opening view holds the hero and the subjects the brief names** (spec line OPENING VIEW). It is the camera
  before any input, the frame round the plan's `start`: stage it like a still (§4). It fails on a named region its
  edge cuts (under half of it shows) or that starts under 15 % of a view past the edge, and on a hero box that is
  not whole; regions farther on, to a side, above or below, are later screens (`plan-check` names every region outside the view: write the later
  screens into OPENING VIEW). Judge it in a round shot without `--cam` (the camera is remembered: `--cam ""`
  forgets it).
- **Seen from above**, the play plane is a floor. The brief comes from `refkit.mjs plan --template --kind game --view above`
  and says `view: "above"`: a wall is a shape with `cast: "slab"`, a gap one with `role: "opening"` (the plane below shows
  through it), a thing to pick up one of the `group` "pickup". The page calls `planGrid(plan, view, { gaps: true })`,
  `gridStage({ view: 'top' })`, `createTopdown` (eight ways; framework.md §10.7), `createYSort` (who stands lower is in
  front) and `createCamera({ mode: 'free' })`, and its autopilot fetches every pickup along `proveFloor`: check it with
  `node-run.mjs main.js --params demo=1 --ticks 3600 --trace 60 --fields x,y,picked,falls`. Slopes, `END_MARGIN` for a wide
  figure, the cut face of the ground, `--hold right` and `createPilot` below are for a side view; a round leaves those
  look items out.
- **Holding one direction, the hero never stops and is never cut by the frame** (a side view). A round runs the `--hold right`
  trace of translate.md §8.1 on `main.js` beside the page (or notes `walks-through not measured`) and reads `x` and
  `camX` from the scene's `inspect()`: a stop of 6 ticks or more
  short of the world's end fails. A step one tile high is a wall to a walker (`STEP_UP` is 1 px): end a
  one-tile recess in slopes, or lay shallow water as a box over flat floor. At a closed world end the controller stops 8 px short:
  a figure over 16 px wide raises `END_MARGIN` or insets the walls (framework.md §10.5).
- Scene camera: `createCamera({ viewW, viewH })`, `cam.setScene({ pxW, pxH })` once, `cam.snap(hero.body)` at the
  start and after a teleport, `cam.update(dt, hero.body)` each tick, `scene.camera = cam`. Paint background layers
  in their own px (`ctx.toLayer` maps world points onto them): behind the play plane nothing may depend on the
  camera. Ground seen in section holds 12 % of the frame at most, or shows strata (`references/surfaces.md` §8).
- A level from a seed, kept when the autopilot finishes it: `genCave`, `genRooms` (scenes.md §5).
- Input: `createApp({ input: { preset } })` (framework.md §10.5); feedback: `createFeel`; saves: `createStore`;
  scene changes: `app.switchTo(name)` (its timing: §7).
- A world that answers: one `createLife` with one wind, the kits near the hero's path, `life.actor(hero.body, vx, vy)`
  every tick and one `bridgeLife` table for landings and hits (`life.md` §1).
- Ship: `setAutoQuality(true)` (or link with `?q=auto`), the single-file build (§10) and its budgets.
- Check: `node $S/scripts/rigid.mjs index.html` (background must not re-form on camera moves; `--nofx` when the game
  draws moving weather with `r.fx`), `harness.mjs run` with a `perf` step for frame times, zero console errors
  (`shot.mjs --strict`). Rounds and shots of a game are taken after `--step 60`, a second of play.

**Recording gameplay.** `record.mjs` in its default time mode seeks every frame with NO input: the actor never does
what a player would. Gameplay is recorded in step mode with scripted input, so the same file gives the same video:

```sh
echo '[{ "at": 0, "hold": "right" }, { "t": 0.9, "tap": "jump", "ticks": 14 }, { "t": 2.4, "release": "right" }]' > clips/run.json
node $S/scripts/record.mjs index.html --out clips/run.mp4 --seconds 5 --input clips/run.json --hud --audio --twice
node $S/scripts/shot.mjs index.html --out shots/jump.png --input clips/run.json --step 70 --hud  # one moment of it
node $S/scripts/preview.mjs main.js --input clips/run.json --at 0.9,2.4 --out shots/run.png  # no Chrome
```

- **A short route (≤ ~20 s) is a timeline** (keys `at` ticks or `t` seconds, `hold release tap ticks click pointer
  down stick`; framework.md §10.5): shoot `--step n` stills at the beats, fix the timing, record (`--hud`, `--audio`: §9).
- **A long level is an autopilot**: a timeline breaks every time the level changes. Under `?demo=1` the hero reads
  `pilot.input` from `createPilot(hero, route)` (walk, climb, ride, wait, jump, your own rule: framework.md §10.5), so
  `record --params demo=1 --mode step` gives the same video every time (a round plays it too: what answers the hero there?).
  Check it with no browser: `node-run.mjs main.js
  --params demo=1 --ticks 5400 --trace 30 --fields x,y,picked` (a row every half second; `--until "s.picked >= 5"`
  prints the tick it happens). Give it a few deliberate beats (a pause before a big jump): it must not read as a bot.
- `--game` is the check for a played clip or a pan: `--motion` with the camera taken out and no SEAM verdict, plus
  the `motion cover` line. Before the final clip the pilot's lint is empty (`pilot.report().issues`) and the hero is
  not hidden behind the fore layer in the opening seconds (`occlusionOverClip`, `characters.md` §4).
- `shot --t` and the default time mode replay ticks from scene entry, an autopilot inside `update` with them; a
  game with its own `time()` must re-run its sim in it.
- **Length against the brief.** "About two minutes of play" is the time of the autopilot's clean run (`--until` on
  the end flag). Short? Add level beats before polishing: a gap series, a moving platform, a set piece where the
  camera holds (framework.md §10.5).
- **Budget the capture first.** While working, record 4–8 s pieces; `--dry-estimate`: §9.
- **A toy** has no hero: `--kind toy`. One table says what a poke, a stroke and a long press do; a poke names the shape of
  the plan it lands on, on any plane. **What visitors try**, each worth an answer: the same thing five times over; a hand that
  waits; fast strokes; a long press, then letting go; one thing carried onto another, or thrown out; the sky, the empty ground,
  the edge; and nothing for a minute. Nothing breaks it for good.

## 4. Still and poster

The first page is `assets/pages/still.js` (`new-project.mjs <dir> --kind still`). Locked camera, `size: [W, H]` =
the view: every layer's px IS a screen px, at any parallax (keep background parallax < 1 anyway). Capture with a
seek; twice with `--strict`, the same bytes and no error, is a still's check:

```sh
node $S/scripts/shot.mjs index.html --out out/still.png --t 0 --scale 3 --strict # 640×360 → 1920×1080
node $S/scripts/shot.mjs index.html --out out/still.png --view final,depth,light # also out/still_depth.png, _light.png
```

Poster: portrait (`--size 9:16`, 360×640) or a print-ratio WxH; plan the value planes first (which is the
ground, which the subject, one accent). Print size = internal × N nearest: 360×640 ×6 = 2160×3840. Lettering:

```js
// Lettering that belongs to the WORLD (a title, a sign, a carved name) is a shape like any other: a form, a material, the scene's light.
const T = createLetters('NIGHT SHIFT', { h: 58, x: W / 2, y: 96, align: 'center', style: 'carved' });   // LETTER_STYLES, or your own row
const titleStage = { name: 'title', paint: (ctx) => paintSurface(ctx.layers.play, T.shape, T.form({ profile: 'bevel', width: 2 }), { ramp: GOLD, occ: 0 }, { z: Z.PROP }) };
// cut into stone: profile 'vee' · neon: style 'tube' or 'script', `emis`, T.tubes(8) as lamps · boards: letters[i].strokes · it moves: letters[i].art()
// Lettering that sits ON the picture (credits, captions, HUD) is UI: exact colours, never lit or snapped.
function caption(ui, W, H, text, ink) {
  font.draw(ui, text, W / 2, H - 16, { font: FONT_UI, color: ink, align: 'center', shadow: 0x000000 });
}
```

Add `titleStage` to the bake's `stages`, call `caption` from `drawUi`, and shoot with `--hud` (shot adds `nohud=1`
otherwise). Small text in a layer (a plate, a label, under 12 px) is `stampText`: 5×7 / 3×5 caps, lowercase as small
caps; `mirror: true` gives text read from behind glass.

## 5. Loop and film

A loop of T seconds is seamless when everything that moves is a pure function of `t mod T` with WHOLE cycles per loop.
The first page is `assets/pages/loop.js` (`new-project.mjs <dir> --kind loop`; a film too): the still page plus T = 8
s, one `createLife({ loop: T })` with one wind, and the plan's motion rows as movers. A `turn` row is a `createPart`
lifted out of the bake that makes whole turns per loop, each step held a whole number of frames (a turning piece needs
relief, or it is one tone at every step: `motion.md` §3); `warp`, `flow` and
`move` rows are a `createWarp` in that wind, held at the foot. A row's `pin: [u, v]`, shares of its box, is the
point a turn goes round (`[.5, 1]` a clock hand), or tells a warp the side it hangs by, the nearest (`[0, .5]` a flag). `cycle` and `flicker` rows are yours (`inspect().todo`). It places its movers at tick 0, so frame T × 60 is frame 0 again.

**The kits close by themselves**: `createLife({ loop: T })` and `createWind({ loop: T })` run every kit closed-form (rain, smoke,
a flock, a crowd, water); matter, ropes, cloth and particles that hit things loop inside a `createStitch` (`life.md` §4). The
light repeats with the scene's `inspect().loop`. Motion of your own uses the closed forms of `core/period.js`: a saw, a sine, a
blink, sway (`ref.mjs api core/period`; most are in the block below). `windAt` from the paint kit is NOT periodic, `loopWind`
is; whole px that never blink: `swayTable` (scenes.md §8.29). Actors that enter or leave the loop: `createPath` (characters.md
§6.1); a camera that travels one way: `loopPan` (scenes.md §8.20); per-frame things on a background layer: scenes.md §8.19.

```js
// in render(r): every motion a pure function of r.time, whole cycles per loop of T seconds (fx, fy: an emitter)
const t = r.time;
const fl = 1 + 0.03 * wave(t, T, 5) + 0.02 * wave(t, T, 13, 0.3);  // a flicker, ±5 %: 5 and 13 cycles per loop
r.addLight({ x: fx, y: fy, color: EMBER_LIN, intensity: 1.5 * fl, radius: 150, kind: 'point' });
sparks.drawAt(r.fx, t, T);                                          // each spark goes its way once, a function of its age
if (cycle(t, T, 2) < 0.05) r.fx.rect(fx + 100, fy - 20, 2, 2, EMBER[4], 1);  // a blink twice per loop
// once: const sparks = createMarks({ go: shed({ path: [[fx, fy]], box: [14, 0], count: 40, life: 1.5, spread: 0, speed: 40, sway: 3 }), colors: EMBER });
// the scene: inspect() { return { loop: T }; }, time() {} (nothing to replay: render reads r.time)
```

**What rises, falls or streams for ever** (sparks, bubbles, smoke, lanterns going up, a procession) never does: in a loop each
thing goes its way once and is gone, and the next takes its place. Give all of them one path and a life that divides T (`life:
T / k`), start them spread over that life, and let them come and go where nobody sees it: past the frame, behind a roof, inside
the source, or grown from nothing and thinned to nothing. Then at T each stands where another stood at 0. `shed`, a way of
`marks.js` (above), does it for marks, the kits of `createLife({ loop: T })` for smoke, sparks and flocks; a thing with its own drawing takes
`u = cycle(t, T, k, i / n)` for number `i` of `n` in the air, and place, size and shade are functions of `u`. A rate that
changes over the loop, or things that push one another, go through `createStitch`.

Seam checklist:

```sh
node $S/scripts/record.mjs index.html --out shots/chk.mp4 --seconds 8 --check  # no video; T = 8: t 8 == t 0
node $S/scripts/record.mjs index.html --out out/loop.mp4 --seconds 8 --twice --motion --gif  # the deliverable, once
```

`--check` captures at 1×, prints the motion map's mean change and the seam, compares one extra frame at t = 8 with
t = 0, and ends with a verdict (exit 1 on FAIL). It is a loop's check: a film, whose last frame is not its first,
is checked while working with `record.mjs index.html --out clips/film.mp4 --seconds 8 --motion --no-seam` (what
moves in each beat).

| `SEAM` verdict | means | do |
|---|---|---|
| OK | t = T is byte-identical to t = 0, and the step into it is like the others | nothing |
| FAIL | t = T is not t = 0 | find what resets or is not a whole number of cycles |
| FAIL, a `JUMP` | t = T is t = 0, but the picture leaps to it: a layer or a mover does not come round | mend what stands in the boxes it names |

Usual causes: a cast-light flicker stepped a few times a second lands on a different step at t 0 (flicker the
emitter's own px, keep the cast light smooth or a whole number of cycles); a state that resets at the loop point
(below); a noise drift that is not a whole number of cells per loop.

**A thing that moves in held steps takes a whole number of captured frames per step.** The kits, `held` and the letters see to it: any `hz`
becomes the nearest rate that fills the loop with steps equally long at 60 and at 30 fps (T = 8: 15, 10, 7.5, 6, 5 stay; 12 → 10,
8 → 7.5; at T = 5, 7.5 → 6: take a T of whole, even seconds). A part you turn
yourself: fps × seconds per turn ÷ steps is whole (one turn in 6 s at 30 fps is even at 20, 30, 36, 45 or 60 steps, not at 16, 24, 32 or
48: `loopAngles`). `--check` measures it (the cadence look item): holds of n and n + 1 frames with n up to 5 fail, longer holds that
differ by one frame are a note; a body that creeps 1 px at a time is not a held step, and a `--game` clip is not judged.

**Something happens, once a loop**: `life.cue({ at: 3, x, y, kind: 'call' })`. The kits answer by themselves (what hangs, water, lamps,
cloth, birds, a crowd), each a little later the farther off, and are at rest again before the seam. Aim for three answers within
half a second; `--check` wants a peak of 3 × the median change that can be seen (the `event` look item). A picture meant to be
still: `"event": false` in the plan (left out, the page adds a gust). Kinds, bodies, sound: `ref.mjs api life.cue`.
**What changes for good** (lights on, a door open, a crowd come) must unhappen in the loop: far from its reverse, or behind
something that covers it (`scenes.md` §8.29).

**Sound for a loop or film.** A scene driven by `r.time` has no ticks to trace: give it a `score` (cues at times on
the loop, beds, a sequencer part) and `record --audio` renders it, seamless over whole loops (sound.md §9):

```js
const score = createScore({ loop: T, beds: [{ id: 'fire', gain: 0.4 }],
  cues: [{ every: T / 5, at: 0.1, play: 'hit', gain: 0.3, vary: 0.1 }, { at: 2.2, play: 'whoosh', gain: 0.6 }] });
// the scene above: return { score, camera: …, enter() { … }, time() {}, render(r) { … } };
```

A `PULSE` or a `LARGE STEP` in the lines of `--motion` is a flash: `checks.md` §7.
Lamps that flicker over a large lit wall or cloth boil through the palette snap: let the flame's own px flicker and its light
stand; a smooth flicker stays within ±5 %, a stepped one (a few times per second) within ±10 %.

**Several builders on one scene:** `new-project.mjs <dir> --team lead,far,mid,near,life` (a loop; `--kind film`, `still`): a
folder each, the module contract at the head of `main.js`, and in `scene/shared.js` what they share: length, loop or
not, scene size, camera, light. `?solo=mid` shows one module under every module's lamps. One author: `--kind loop`.

**Films** (camera moves, shots, cuts): a camera move goes through `camera.interp`, because the camera reaches
`r.begin` before `render` runs:

```js
// A camera move in a film: createApp hands scene.camera to r.begin() BEFORE render() runs, so drive the camera from
// its interp(alpha, out) hook with the same clock the renderer gets (the seek time under __px.time / record).
function pathCameraFor(app, keys) {
  const path = createPathCamera(keys);  // [{ t, x, y, ease? }], smoothstep by default
  return {
    x: keys[0].x, y: keys[0].y,
    interp(alpha, out) {
      const t = app.timeOverride ?? (app.loop.frame + alpha) * STEP + app.timeOffset;
      path.at(t); out.x = path.x; out.y = path.y;
    },
  };
}
// scene: { camera: pathCameraFor(app, [{ t: 0, x: 0, y: 0 }, { t: 4, x: 640, y: 0 }, { t: 6, x: 640, y: 0 }]), time() {}, … }
// a scrolling scene: paint far layers in their own px (ctx.toLayer maps world points); run rigid.mjs on it
```

Cuts: one scene per shot, each recorded with `--from` / `--seconds`, joined with ffmpeg; or, inside one baked set, a camera path
with hard jumps between keys (two keys at nearly the same t) and drawing that picks the shot from `r.time`. A
simulated film (actors driven by ticks) needs no special code: without `scene.time`, a seek re-enters the
scene and replays round(t·60) ticks — exact, but slower for late t. Record with `--mode step` to capture the live
simulation from load instead.

## 6. Animated character

A cycle (walk, idle, attack) of one actor for a sheet, a GIF or a turnaround. The first page is
`assets/pages/character.js` (`new-project.mjs <dir> --kind character`; characters.md §19.1): the views and a walk
strip on plain paper, one actor box per cell. For one clip the view is small, e.g. `--size 160x120` for a 40–60 px
actor. Locked camera, actor at a fixed point, motion = f(`r.time`) with the cycle length T (a walk in place: feet
move, the body does not travel; or travel and wrap). Rigs, poses, gait numbers: characters.md.

```sh
node $S/scripts/record.mjs index.html --out out/walk --seconds 1 --fps 12  # PNG frames + sheet.png + record.json
node $S/scripts/refkit.mjs sheet out/walk_strip.png out/walk/f_*.png --cols 12 --cell 160x120
node $S/scripts/record.mjs index.html --out out/walk.gif --seconds 1 --fps 25 --gif-upscale 4
# a character inside a bigger scene: crop every frame to its box from boxes() (union over the clip + 8 px)
node $S/scripts/record.mjs index.html --out out/idle.mp4 --seconds 2 --box hero --gif
node $S/scripts/record.mjs index.html --out out/wave.gif --seconds 2 --crop 260,150,96,120  # or a fixed rect
# the cycle as a contact sheet with the figure enlarged: also shots/cycle_box-<name>.png, one cell per moment
node $S/scripts/shot.mjs index.html --out shots/cycle.png --at a=0 --at b=8 --at c=16 --at d=24 --box <name>
```

**The checks of a character clip are the figure lines, the marks and the SEAM verdict.** On a `--box` / `--crop`
clip, and for a character deliverable, `record.mjs` prints no STILL MASS line (the thirds of a figure crop are not
scene masses; `motion.massBy` is `none` in the facts). A mark is a connected one-colour patch whose colour shows nowhere else in the crop: `record: marks -
1 small mark(s) keep their silhouette over 40 frames`, or `record: WARNING: whole-px — …` for one that shows 3 or
more silhouettes while it stays in place (motion.md §8).

With `--box` / `--crop` the MP4, GIF, contact sheet and motion map are all of the crop, upscaled nearest-neighbour
(auto: MP4 shorter side ≥ 720, GIF ≤ 640 px on its longer side, so a 96 px crop becomes ×6). A walk that crosses the frame gives a wide
strip: record the cycle in place for a tight GIF.

12 fps reads as hand-timed animation, 24–30 fps as smooth motion. There is no alpha output: for a cut-out, keep the
backdrop to sky only and shoot `--view final,depth`; px whose depth view is black (sky) are background.

## 7. UI screen

Title screens, menus, inventories, HUD mock-ups, dialogue. The UI layer is drawn after the palette snap in exact
colours, on top of a lit scene: a backdrop scene (baked layers, light) plus a scene whose `drawUi` draws the kit
(framework.md §5, §10.4 for a menu overlay). Anything drawn in `drawUi` is never lit; the world behind it is. The
first page is `assets/pages/ui.js` (`new-project.mjs <dir> --kind ui`): the still page plus a `drawUi` block (a
theme, hit regions, a panel, three buttons of which one is disabled, a drawn pointer; input preset `menu`), each
button a box named by its id.

**Panels the light reaches.** When the brief wants a fire, a lamp or a window to light the frame, the chest or the
board, the panel must be WORLD geometry: bake its frame, face and recessed slots into a layer at a prop z with occ 0,
and draw only text, icons, counts and the focus marker in `drawUi`.

```js
// in the backdrop scene's bake (a stage): a framed board with 6 × 3 recessed slots the room's lamps model
import { stampPanel, stampSlots } from './engine/pixelcore.js';
const board = { name: 'board', paint(ctx) {
  const P = ctx.layers.play;
  const face = stampPanel(P, 196, 40, 252, 150, { z: Z.PROP, frame: WOOD[6], face: WOOD[3], border: 4, lip: WOOD[1] });
  ctx.data.slots = stampSlots(P, face.x + 8, face.y + 22, 6, 3, 30, 6, { z: Z.PROP, frame: WOOD[5], face: WOOD[2] });
} };
// drawUi: icons and counts at ctx.data.slots[i] (layer px = view px with a locked camera at 0, 0); nothing else
```

- `stampPanel` gives the frame an outer lip facing out and an inner lip facing the centre, and sets the face deeper;
  a lamp to one side lights one lip and leaves the other dark. It returns the face box. `stampSlots` does the same per
  cell (1 px frame) and returns the cell boxes for `createUiHits` and icons.
- A panel left on the UI layer stays flat and unlit. If it is large, keep it MID-dark and quiet (the menu over a scene
  in the gallery is a small block of a few dark tones), never the brightest mass of the frame: a pale unlit
  parchment reads as a hole in the picture.
- **Glow on UI: stepped solid rings or real light, never low-alpha colour over dark.** `drawUi` blends after the
  palette snap, so a 30 % orange rect over a navy sky gives a grey-brown no palette tone holds (muddy). For a focus
  glow draw 1–2 solid rings in palette tones, and for light on the world add `r.addLight` at the item in `render`.
- **Letters that move**: `glyph` and the time, whole px, the layout at rest: `font.draw(ui, 'PRESS START', 240, 40, {
  align: 'center', glyph: HOP, t: r.time })`. A function of your own, asked once per letter: `HOP = (i, t, out) => { out[1]
  = (i + Math.floor(t * 6)) % 8 ? 0 : -2; }` (`out`: dx, dy, colour, shown); made once: `font.glyphWave({ amp: 2, loop: T })`,
  `glyphShake`, `glyphRamp`, `glyphPop`.
- Text measuring: `measureText(str, FONT_UI)`, and `font.wrap` / `countLines` / `textHeight` (framework.md §5).

**Layout grid.** Work on the internal grid, whole px only.

| internal size | outer margin | gutter | column | button / row height |
|---|---|---|---|---|
| 320×180 | 6–8 | 4 | 4 cols of ~73 | 11–13 |
| 480×270 | 10–16 | 6 | 6 cols of ~70 | 13–15 |
| 640×360 | 12–24 | 8 | 8 cols of ~70 | 13–17 |

Align every panel edge, text baseline and icon to that grid; one margin all round. Leave ≥ 40 % of the frame to the
lit scene unless the brief is a full-screen menu.

**Pixel fonts** (sizes in px at 1×):

| font | cap height | line advance | use |
|---|---|---|---|
| `FONT_TINY` | 5 | 7 | labels, counters, key-hint words, map names |
| `FONT_UI` | 7 (lowercase = 5 px small caps) | 10; menus 13 | body text, menu rows, buttons |
| `FONT_BOLD` | 7, 2 px stems | 11 | headings in a panel |
| `scaleFont(FONT_BOLD, 2–3)` | 14–21 | ×n | a heading inside a panel; the title itself is `createLetters` (§4) |

Glyph coverage and `font.missingGlyphs()`: framework.md §5 (an uncovered character draws as a box). Read every string
at 1× before calling it done.

**Panels and tones.** `createUiTheme({ ink, fill, frame, frameLo, text, textHi, textDim, textOff, accent, … })` from
4–8 palette tones; few flat shared tones read as one picture, dozens of near-duplicates read as noise. `panel(ui, x,
y, w, h, theme.panels.window | tag | cell | strip)` (clipped corners, inner line, ornament dots), `divider`, `bar` /
`progressBar` for meters, `drawKey(ui, 'confirm', x, y, false, 1, theme)` for key caps (action names map through `theme.keyLabels`).
One accent colour, used for the focused item only.

**Icons.** An icon fills 60–75 % of its slot (18–24 px in a 30 px cell at 640×360): one silhouette per item kind, a
dark outline, 3–4 tones, read as a 1× crop. `makeIcon('..#../.#o#./#ooo#', { '#': INK, o: GOLD })` takes string art: rows split by `/`,
one character per px, `.` empty, each other character a colour from the map; `scaleIcon(icon, 2)` doubles it for a
detail panel. A grid of 14 px icons in 30 px cells reads as empty dark cells.

**States.** Every interactive element has four: idle, hover (also keyboard focus), press, disabled. Show each one at
least once in a demo. `createUiHits` does the bookkeeping for pointer, keys and pad, as the page's `drawUi` block shows
(`ref.mjs api createUiHits`), `createMenu` a list of rows; `drawPointer` draws the cursor a headless capture lacks. Press = drawn
1 px lower and darker; hover = accent frame. Keep motion in whole px (a 1–2 px cursor bob, not a sub-pixel slide).

**Capturing a UI.** `--hud` keeps the UI in a capture: `shot.mjs` and `round.mjs` take it by themselves when
DECISIONS.md says the deliverable is a ui, `record.mjs` needs the flag. One state per still:

```sh
node $S/scripts/shot.mjs index.html --out shots/ui_hover.png --hud --input ui/hover.json --step 20 --scale 2
```

with `ui/hover.json` = `[{ "at": 0, "pointer": [240, 128] }]`. A UI demo video: a timeline that visits every state
(move over each button, press one, hover a disabled one, use the arrows, open a menu row), recorded with sound:

```sh
node $S/scripts/record.mjs index.html --out out/ui_demo.mp4 --seconds 8 --hud --input ui/demo.json --audio
```

Give the pointer 0.3–0.5 s per move and hold a press for 6–10 ticks, so each state is readable at 30 fps. Play UI
sounds on focus change and click (`app.audio.ui('ui_move')`, `'ui_select'`): `--audio` puts them in the MP4. A
screen with a mood also gets an ambience bed (`app.audio.loop('fire')`, `'wind'`; sound.md §2) under the clicks.

**Every state in one run.** `shot.mjs --at` steps one page through the timeline and writes each moment plus a sheet:

```sh
node $S/scripts/shot.mjs index.html --hud --input ui/demo.json --out shots/ui/sheet.png \
  --at idle=10 --at hover=40 --at press=52 --at disabled=80 --at open=130 --scale 2
```

`--at` honours `--box <name>`: each moment also writes `<out>_<label>_box-<name>.png` (the actor at that state),
and `<out>_box-<name>.png` is a labelled sheet of those crops.

**Timing a scripted demo** (60 ticks per second; `app.switchTo(name)` defaults):

| ticks after the switchTo call | what the screen does |
|---|---|
| 1–11 | fade out; the old scene no longer updates |
| 11 | the new scene enters (bakes) |
| 12–13 | hold on black (longer while its light freezes, at most 90 more ticks) |
| 14 | the new scene updates for the first time: input from here on reaches it |
| 14–28 | fade in; fully visible at 28 (0.47 s) |

`app.transitioning` is true until the fade-in ends. Put a click on the new screen ≥ 30 ticks after the click that
opened it.

**Several screens or scenes in one project** (a title and an inventory, two rooms): one `scenes` entry each, the first
picked from the URL so every script can open any screen directly:

```js
const app = await createApp({ canvas, width: 640, height: 360, scenes: { title, inv },
  initial: readParam(location.search, 'scene', 'title'), audio: { manifest: {} } });
```

```sh
node $S/scripts/shot.mjs 'index.html?scene=inv' --hud --out shots/inv.png --scale 2
node $S/scripts/round.mjs --scene inv --hud --anchor ui-menu-over-scene --key ui-grid  # shots/inv/: own rounds, anchor, LOG
node $S/scripts/round.mjs --scene title --hud --anchor ui-menu-over-scene
```

Alternate the screens' rounds. A UI look round takes `--hud` (the default when DECISIONS.md says the deliverable is
a ui; without it the round judges only the scene behind the UI); a state reached by input takes `--input
ui/state.json --step N`. A capture made elsewhere: `round.mjs --frame <png>`. A ui round lists a `boxes()` row
as `element <name> [state]`; only one with a `role` is a figure.

## 8. Capturing stills: shot.mjs

```sh
node $S/scripts/shot.mjs <url> --out a.png [--view final,depth,…] [--t s | --step n] [--input steps.json] [--cam x,y] [--scale n] [--hud] [--strict]
```

`--help` has every option; which one answers what:

| question | option |
|---|---|
| is the page sound | **`--strict` is the error check**: exit 3 on a console error, an exception, a failed request or a GL error. Every run prints `shot: N console errors, N exceptions, N failed requests, N GL errors` |
| why does a px have this colour; what do the paints of a plane show | `--probe x,y`, `--swatch <plane>` (`checks.md` §7.1) |
| which light is better | `--vary base= --vary 'warm={"ambient":{"near":[0.12,0.08,0.05]}}' --vary 'nobloom=nopasses=bloom'`: a labelled sheet of env patches or URL params; one patch: `--env`. A palette built at load does not follow a patch: the run names the variants (framework.md §9) |
| a moment: mid-jump, a hovered button | `--step n` (live ticks) after `--input file`; `--t` seeks (`scene.time(t)`, or a replay with no input) |
| the moments of one run | `--at label=ticks` (§7), a sheet; it prints whether the figures read (six, or the `--box` ones): a look, not a gate |
| a mover or a corner up close | `--box <name>` (a row of `boxes()`), `--crop x,y,w,h` |
| what the load costs | `--bake`: the enter time and the ms of each bake stage (framework.md §13) |

- Settled: the frame is re-rendered until the GI converges, then read back; same `--t` → same bytes, ≈ 0.6 s a shot.
- One view → `--out` exactly. Several → `final` at `--out`, every other view at `<out>_<view>.png`.
- Defaults from DECISIONS.md: a game is shot after `--step 60`, a ui with `--hud`; the run says which it took.
- A page that never answers is reported as "page busy for N s" with the bake stage and the stack (framework.md §13).
- Every script: `serve.mjs --port $PX_PORT --detach` once per project; a relative URL is refused when the server on the
  port serves another folder (`PX_ANY_ROOT=1` overrides); `PX_TIMEOUT=<s>` puts a watchdog on it.

## 9. Recording video: record.mjs

```sh
node $S/scripts/record.mjs <url> --out clip.mp4 --seconds 6 [--fps 30] [--upscale n | --size 1920x1080] [--gif] [--twice] [--motion | --game]
                          [--hud] [--input steps.json] [--audio] [--mode step] [--pix-fmt yuv420p|yuv444p]
```

- Frame-stepped and deterministic: per frame `__px.time(from + i / fps)` (time mode, the default) or `__px.step(60 /
  fps)` (`--mode step`; fps must divide 60), then a settled capture. Plan the time of a long clip:

  | clip | frames | capture time | per frame |
  |---|---|---|---|
  | UI-only screen 480×270, 4.8 s at 30 fps, `--audio` | 144 | 2.0 s | 14 ms |
  | a full game 640×360, 12 000 px wide layers, 86 s at 30 fps, `--audio` | 2580 | 3.3 min | 77 ms |

  The per-frame cost grows as a game scene fills (36 ms early → 93 ms late in one 88 s capture), so do not scale
  from the first frames: `--dry-estimate` times frames at the start, middle and end and prints the projected total
  without recording (and writes `<out>.estimate.json`, from which `round.mjs` moves CAPTURE NOW earlier when the
  capture is long). `--twice` doubles it; step mode with `--audio` adds the offline render.
- **The first line is the verdict** (`record: VERDICT seam OK · cadence even · movers 3/3 · …`): the seam, the cadence,
  the movers, the figures, what blinks and what is open. It is printed when the run is done. A clip recorded without
  `--motion`, `--check`, `--game` or `--strip` judges nothing of the motion, and says so.
- Output: `.mp4` (H.264), `.gif`, or a folder (PNG frames). **The file asked for at the art's exact size is the PNG frames
  (lossless) or the GIF with `--gif-upscale 1` (else a small one is enlarged); the MP4 is upscaled.** Sidecars carry the full name: `clip.mp4.json` (the facts and
  a sha1 per frame, which a round reads), `clip.mp4.sheet.png` (contact sheet), `clip.mp4.motion.png` (`--motion`),
  `clip.mp4.strip.png` (`--strip [frame]`: six consecutive frames). No ffmpeg: the frames land in `clip.mp4.frames/`.
- **Upscale EVEN** (the default is, where 1920 px hold it). yuv420p stores one colour sample per 2×2 output px, so an odd factor (×1, ×3) smears 1 px
  colour detail and prints `record: WARNING x<n> in yuv420p …` with the ways out. `--size WxH` letterboxes to exactly WxH.
- **GIF at 20, 25 or 50 fps**: delays are whole hundredths of a second, 30 fps alternates 3 / 4 cs. A busy 6 s loop at
  640×360 is 2.7 MB at ×1, 6.8 MB at ×2; the MP4 at ×2 1.1 MB.
- `--check` while working (no video, §5); `--twice` proves every frame byte for byte; `--crop`, `--box <name>`: the outputs are
  of the crop (§6).
- **`--hud`** keeps `drawUi`. **`--input steps.json`** (§3, §7) implies `--mode step`.
- **`--audio`**: the sound, in the MP4 and as `clip.mp4.wav`, rendered offline: same input, same WAV. A scene with a `score`
  records in time mode, seamless over whole loops; any other page is played tick by tick. It needs an app with audio
  (`audio: { manifest: {} }` for synth sound; sound.md §9). **`--loudness -16`** applies ONE constant gain, so a seamless loop
  stays seamless.

## 10. Single-file build and budgets

```sh
node $S/scripts/build-single.mjs index.html --out dist/name.html [--title t] [--embed data] [--audio] [--audio-bitrate 64k] [--exclude debug]
```

It walks the static imports from the page's module scripts, puts every module in an importmap as a `data:` URL,
inlines local CSS and classic scripts, and runs from `file://`. `--embed dir` serves those files to the app's own
`fetch('dir/…')`, decoded only when first requested (lazy). Audio is left out unless `--audio`; re-encode it with
`--audio-bitrate`. Warnings name what breaks inside a `data:` module: non-literal `import()`, `import.meta.url`,
fetches of files that were not embedded. Default size warning: 8 MB (`--budget`).

Orders of magnitude (hardware GPU; the same file on software GL in brackets); `build-single` prints the size of yours:

| build | file | ready after load | JS heap | GPU |
|---|---|---|---|---|
| a plain scene, 640×360, 4 layers 1.5 screens wide | ≈ 4.2 MB | ≈ 230 ms (350 ms) | ≈ 22 MB | ≈ 70 MB |
| a locked loop, 480×270, 2 layers | ≈ 4.2 MB | ≈ 160 ms | ≈ 9 MB | ≈ 33 MB |

Budgets for anything you hand to someone else (base64 audio inlined up front, every scene's layers baked at load
and the high light tier on a weak machine are what break them):

- **File** ≤ 8 MB; engine ≈ 4.1 MB of it (≈ 1.2 MB with direct module imports, framework.md §12). Audio is the
  usual offender: 64k MP3, lazy (`--embed` decodes on first fetch), music streamed per scene, never all decoded at
  start.
- **Load to first frame** ≤ 1 s on a laptop, ≤ 3 s on software GL. Bake only the first scene before `ready`; bake
  later scenes on entry (`bakeSceneAsync` behind a fade); `preloadPalette(name, { async: true })` before the bake.
- **Memory** ≤ 300 MB for the tab (≈ 100 MB JS heap, ≈ 150 MB GPU). Layers cost w × h × 8 bytes each: one 640×360
  screen of 4 layers ≈ 7 MB, a 10-screen level ≈ 70 MB — keep one scene's layers alive, release the previous
  scene's arrays, re-bake on return.
- **Quality** `setAutoQuality(true)` in the build (software GL ran `high` at 0.5 fps; AUTO reached `low` at ≈ 30 fps
  in 8 s). Prove it: open the built file with `harness.mjs run` (`--gpu swiftshader` for a weak machine) and read
  `performance.memory.usedJSHeapSize`, `__px.stats().gpuBytes` and a `perf` step.

## 11. Porting notes (untested)

The look is data and a pass order, not WebGL: a G-buffer (albedo, z byte, emissive,
normal, occluder) → 2D light (key with depth-offset shadows, GI from emissive px, frozen haze behind the play plane)
→ composite with fog by z → additive fx → bloom → palette snap with a world-anchored ordered dither → integer
upscale. Any engine with render targets and a full-screen shader can host it: bake the layers offline (`bakeScene`
runs in Node) and import them as textures, export the palette LUT (`buildPaletteLUT`) as a 3D texture. Keep fixed
1/60 s ticks, a seeded rng, background light as a function of layer position, and no light painted into albedo.
