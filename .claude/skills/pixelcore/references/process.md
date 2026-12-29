# Process: brief to finished work

**Read this when:** you plan the time of a build, are inside the look rounds, need the lever list `round.mjs` names,
want a fresh pair of eyes on the work, or a round keeps naming the same difference.

How to spend the time: decide, block out, light, then detail and move, looking after every change. SKILL.md holds the
workflow, `references/translate.md` the pass from any input to a plan; this file is the clock, the loop of build and
look, and the levers. Paths are relative to the skill folder. Commands assume `S=<skill folder>` (set it yourself) and
that `PX_PORT` is exported in the project folder; `scripts/new-project.mjs` prints the port. Px numbers are as at a
360 px short side.

## Contents
1. [Pick a plan by time budget](#1-pick-a-plan-by-time-budget)
2. [Brief → one page of decisions](#2-brief--one-page-of-decisions)
3. [References](#3-references)
4. [Blockout](#4-blockout)
5. [Light](#5-light)
6. [Detail](#6-detail)
7. [Motion](#7-motion)
8. [Sound, capture, check](#8-sound-capture-check)
9. [The loop: build, look, fix](#9-the-loop-build-look-fix) — 9.1 [levers](#91-levers-where-the-rest-of-the-time-goes), 9.2 [a character or model sheet](#92-a-character-or-model-sheet), 9.3 [fresh eyes](#93-fresh-eyes)
10. [Judge against the reference](#10-judge-against-the-reference)
11. [Keep what is better, revert what is worse](#11-keep-what-is-better-revert-what-is-worse)
12. [Time traps](#12-time-traps)

## 1. Pick a plan by time budget

**Use the whole budget. The first working version is a blockout, not the deliverable.** It usually arrives at
30–55 % of the budget, and stopping there is the commonest failure: flat masses, round-blob texture, empty calm
areas, small figures. The quality comes from the look rounds after it works (§9), which are binding, so the clock
and the rounds are one command, `scripts/round.mjs`.

- **The budget** is the user's only when the user named one (`--start --budget 40`). Without one the skill takes its own
  default: 45 min for a still, a character sheet or a UI screen, 90 for a loop, a film or a small game. Say in the first message whose it is;
  the rounds and the hand-over line say it too.
- **Start the clock first**, in the folder that will hold the project (the one with `index.html`, or one or two above it):
  ```sh
  node $S/scripts/round.mjs --start --kind still  # writes .t0, prints the ROUTE of the kind: what to read, by when
  node $S/scripts/round.mjs --clock  # elapsed / remaining and the next step, no shot
  ```
  `--start` on a running clock prints the route and leaves the clock alone; past its budget it starts a new one. **A
  rework** (three rounds, or a capture in `out/`, older than the clock) has no build phase: NEXT names a lever from the
  first round.
- **Stop adding at 80 %, never wait for it.** Every round opens and ends with its verdict: `NOT DONE at 49 %: 3 open,
  first: …; 14 min of look rounds left, capture from min 36`, then `CAPTURE NOW`. Until then every minute goes to the
  open item NEXT names, then to a lever (§9.1).
- **Hand over only through `round.mjs --handover`.** It wants a round shot after the last change to the code: until then it
  is `HAND OVER REFUSED` (exit 2). From the capture mark on it answers `HAND OVER: OK` and prints the line that opens the
  notes and your last message, what is still open in it (kept in `shots/HANDOVER.txt`). Before the mark it is REFUSED with
  the minutes unspent and what is open: "it works" and "the checks pass" release nothing.
- **Minutes the user did not name end sooner** when two rounds running brought nothing that shows at 1×. Each says in its
  notes what it tried: `"a third row of planks -> no gain"`. Then `--handover` answers OK, and its line names both tries with
  what is open. A round that only undoes the one before is no try and is passed over. A budget the user named is worked to its mark.
- **To stop early all the same:** `--handover --early "why"` (the user's words when they asked for speed, or gave a rule of
  their own for when to stop); its line says NOT DONE and why. Notes come last: a notes file found before the mark is a WARNING.
- **Capture once, early enough.** Record the deliverable when NEXT says CAPTURE NOW. The mark moves before 80 % when the
  last recording was long: time one with `record.mjs … --dry-estimate`. The capture scripts say which capture this is: a
  `SAFETY COPY` before the mark (NOT DONE: keep working) or the `FINAL CAPTURE`. While working, check a loop with
  `record --check` and a game with a short clip (`formats.md` §5, §3).

**Milestones.** The same shares hold for every deliverable; a game reaches "plays" later than a still reaches "lit".

| milestone | share | 30 min | 45 min | 90 min | 2 h+ |
|---|---|---|---|---|---|
| read SKILL.md + the route's `plan` step (`ref.mjs --route <kind>`) | ~8 % | 3 | 4 | 7 | 10–20 |
| decisions (§2) + the plan; what the user brought, measured (§3) | ~7 % | 2 | 3 | 6 | 15–120 |
| first working version: the kind's page lit (still, loop, UI, sheet) | by ~35 % | 11 | 16 | 32 | |
| first working version: a game that plays start to end | by ~45 % | 13 | 20 | 40 | |
| look rounds (§9, `round.mjs` every 3–8 min): what is open, then forms, texture, calm areas, figures, motion | until 80 % | to 24 | to 36 | to 72 | |
| capture, checks, `round.mjs --handover`, notes (§8, §10) | last 20 % | 24–30 | 36–45 | 72–90 | |

**Scope per deliverable.** What fits, so the look rounds still get their share. Every column adds to the one before.

| deliverable | 30 min | 45 min | 90 min |
|---|---|---|---|
| still or poster | locked camera, one key + 1–2 emitters, three value planes, every big mass a lit form | + a built sky or soft volume, one figure at its size (`characters.md` §1), dressing where the eye goes | + a second light colour, full dressing, a fitted palette, fresh eyes (§9.3) |
| loop or film | 4–6 s locked loop, 1–2 things that move in whole cycles | + a figure that walks or works, air (`fx.veil`, weather) | 8–12 s; a camera pan (`loopPan`) or path, a crowd or a swarm, synth sound |
| small playable game | one screen: move, jump, one goal; synth sound; recorded with `--input` | 2–3 screens scrolling, one hazard, HUD, rigid check | a short level with a hazard or enemy, title and win screens, recorded with `--input --hud --audio` |
| UI screen | one screen over a lit still, every element in its four states, keyboard + pointer | + 2–3 tabs, a live scene behind, a recorded demo with `--input --hud` | + transitions, sound, every tab filled, fresh eyes |
| character or model sheet | one rig, 4 real views (front, three-quarter, side, back) on a plain lit backdrop, one loop | + 5–8 views, walk and idle loops as GIFs cropped to the actor (`record --box`), a scale and palette row | + an action loop, the character in a lit scene, fresh eyes |

Light comes before the look rounds, since detail on wrong light is wasted. At 2 h and more the same shares hold; the
extra time goes to references (generate and lock, `references.md`), more look rounds and fresh eyes.

## 2. Brief → one page of decisions

The page of decisions is the **frame spec**: `DECISIONS.md`, which `new-project.mjs` puts into the project, with FRAME,
OPENING VIEW, INPUT, HERO, PLANES, SHAPES, FORMS, MATERIALS, LIGHT, MOTION (a still: `none: still`), PALETTE (why this one, and not orange and blue?); a character writes
VIEWS, CELLS, PARTS and LOOPS in place of PLANES to LIGHT (§9.2). Fill it before any code and keep the user's own brief in
its own file: the spec is your reading of it. Three lines that are most often left vague:

- **The light story, as one sentence**, before painting: where the key stands and its colour, what it falls across,
  what casts, what glows, what the air does. It decides the key's two angles, the casters, the emitters and the haze,
  and every later light change is judged against it.
- **Sizes, as shares of the frame's shorter side.** Lay the frame out round its subject, not the subject into the
  space left over, and size everything else from it, never by eye. A thing under its pixel floor at the chosen frame
  (`references/translate.md`, Choosing the frame) is a reason to change the frame or the framing, not to draw smaller.
- **The hero.** Name the one mass, light or mover the picture lives on, its share of the frame and its tone against what is
  behind it, and give it the first hour. A frame of ten kits at equal strength has no subject; `preview.mjs --squint`
  says who wins (`references/style.md` §9.1).

## 3. References

The TARGET of a build is, in this order: the user's own picture when there is one (it sets subject, layout and key);
else the plan and the frame spec. `references/translate.md` says what each kind of input is the authority for. A style
anchor is optional: a gallery frame chosen for ONE property the work needs most (`gallery.md` §2), never for its subject.
`round.mjs --anchor <file or gallery name>` takes it, brings it to the frame's pixel scale and remembers it (`--anchor
none` forgets it). With no anchor named the round has none: the numbers have one column and LOOK asks for the differences
from the spec and the plan. `--anchor auto` takes the engine render closest in key and colour as a style anchor: its
numbers are advice. Measure what the user brought into numbers (`refkit stats`, `refkit palette`, `look --ref`, `refkit
plan`) before painting.

## 4. Blockout

Every big mass is a flat block on its own layer, at its final depth, in its final value plane, under one key light and
one emitter. No texture, no detail: the goal is a frame that reads at thumbnail size. Lit, this is the first working
version. `new-project.mjs --kind` starts a project there: its page shows the plan this way (the second look, through the
primitives: `?forms=1` on the page of a still, else `refkit.mjs plan --brief brief.json --blockout forms.png --forms`).
With words alone the plan comes from a filled brief (`refkit.mjs plan --template >
brief.json`, then `plan --brief brief.json --out plan.json`): no blockout is written by hand.

```sh
node $S/scripts/shot.mjs index.html --out shots/v01/a.png --view final,albedo,light,depth --scale 2
node $S/scripts/refkit.mjs resize shots/v01/a.png shots/v01/thumb.png --width 160
```

- **Thumbnail test:** at 160 px wide masses, value planes and the light pool must already read; shrink the reference too.
- A blockout fails `look` on flat share and contrast, as it should. Do not chase checks yet.
- What holds (`scenes.md`, `light.md` §15): a recess painted after its surround is dropped by the z-test, so paint recesses
  first or use `brush({ ztest: false })`; with a locked camera every layer is painted in its own px; what is seen through an
  opening goes on a sky layer (z ≥ 0.97; exact with `mat: { unlit: true }`); back walls, pillars and counters a lamp must light past
  are `occ: 0` (a wall at `occ 255` hides every lamp behind it).

## 5. Light

Order: key → fill (ambient) → emitters → air (haze, a lamp's `scatter`, shafts, mist) → bloom → grade. Change one family
per look. Field meanings and ranges are in `light.md`.

**Sweep instead of guessing.** Tune numbers through the URL with `env=`, a LightEnv patch merged into the scene's env,
and shoot variants into one labelled sheet (`preview.mjs --params 'env=…'` shows one of them in a second):

```sh
node $S/scripts/shot.mjs index.html --out shots/v02/sweep.png --cols 3 \
  --vary base= \
  --vary 'amb.2={"ambient":{"near":[0.2,0.19,0.22]}}' \
  --vary 'sun.8={"sun":{"intensity":0.8}}'
```

**Then the palette, once the light stands.** Coloured light over a material snaps to the nearest palette entry; without
the tones in between a lit stone turns grey and a warm pool gets an orange ring. `tone.mjs report main.js` names the paints
whose px change hue, `tone.mjs fit main.js --out palette.js` picks the colours this light needs (`light.md` §14).

Rules that held across finished frames (fields in `light.md`):
- **Key against shade.** Aim for a key : shade luminance of about 1.7–2 : 1 on mid-tone albedo. A high fill with a
  weak key (about 1.2–1.4 : 1) looks flat whatever the colours.
- **A big emitter** (a large glowing opening or panel) is `addAreaLight` or `areasFromEmitters`: a point light
  inside it is soaked by its own occluders. Silhouettes near strong lights are `unlit` or in their darkest steps.
- **A lamp with no fixture in front of its wall** (a lit window, a glowing pane) is a `soft: true` light, intensity
  .3–.5, its pane at emissive 90–130, `bloom.halo` 0 (`light.md` §7). `addLight` and `createLamp` make plain point
  lights unless told: on a plain wall such a pool breaks into hard bands that glow gain, bloom and `lights.wobble`
  do not move. `lamp-ramps` names them from four thin bands on (`rings round lamp K …`) and passes fewer, wider
  ones (`checks.md` §1.1). The pages of `assets/pages/` make a plan lamp `soft: true, intensity: 0.3` themselves
  when its place lies inside a shape of its plane with role `light` or `opening` AND inside another shape of that
  plane that is not a figure (their boxes count, not their outlines). Every other plan lamp is a plain point light at
  intensity 1: a lamp that should be stronger you edit in the page's `LIGHTS` rows.

## 6. Detail

The look rounds (§9) spend most of the budget here. Detail goes where the eye goes (walkable tops, emitters,
interactables, the subject); keep about 70 % of the frame calm and 30 % detailed. What the frame shows, why, and what to do
instead is kept in three tables, by family, so a difference maps to a primitive and not to a subject:
`references/surfaces.md` (Failures and what fixes them: flat fills, wrong material, face-on slopes, stamps, speckle),
`references/motion.md` (Failures and what fixes them) and `style.md` §16 (common misses). Light faults go by operator:
`references/primitives.md` (Light operators: the "without it / when wrong" column). Judge each large region for what it is
MADE OF, not only its tone (`references/translate.md`, Compare by region and by material).

## 7. Motion

Games: simulation lives in `update(dt)` with fixed 1/60 s ticks. Films and loops: every motion is a pure function of
`r.time`, every period divides the loop, a part that turns or steps holds each step for a whole number of frames
(`motion.md` §3). The kits of `createLife({ loop: T })` close by themselves, what has to be simulated goes through
`createStitch` (`life.md` §4). A still writes `none: still` and skips this section.

```sh
node $S/scripts/record.mjs index.html --out clips/loop.mp4 --seconds 8 --twice --motion --frames clips/fr
node $S/scripts/refkit.mjs frames clips/fr --sheet shots/strip.png --rect 200,80,64,40 --every 6  # one place, all through the take
node $S/scripts/refkit.mjs blink clips/fr --rect 200,80,64,40 --frame 120 --out shots/beside.png  # one frame between its neighbours
```

Keep recordings in the project folder (`clips/`): a round reads the facts that lie beside them. A mover is judged on frames in a
row, at its place, at 4×: a foot from the touch to the lift, a wing through its turn, the last frames beside the first.

`record --motion` prints the mean change per frame, the seam (last → first frame), the cadence of held steps, a `FAINT
MOVER` for a row of the page's `boxes()` that stays in place and whose change nowhere reaches 2 px across, and `movers
UNVERIFIED` when `boxes()` names no mover (not a pass): `checks.md` §6, §7 and §1.1 say what each measures and what it does
not see. A person, an animal or a prop is measured as a mover only through its row in `boxes()`: return one for each. Name it
as the plan does. No line of `record` judges flicker or boil; read them on the motion map, and flicker a flame's own px (shape and
emissive), not its cast light.

## 8. Sound, capture, check

- **Sound** (`sound.md`): synth placeholders cost nothing: `audio: { manifest: {} }` plays every id through a recipe.
  Generate real files last, only for ids that have a caller.
- **Capture** (`formats.md`): `shot.mjs --scale 2|3` for stills, `record.mjs` for mp4 / gif, `build-single.mjs`
  for one shareable HTML file.
- **Check** (`checks.md` §1): 0 console / GL errors (`shot.mjs … --strict`); determinism (`--twice`; a still: two
  shots at `--t 0`, equal bytes); the loop seam; `rigid.mjs` for scrolling scenes; `look.mjs` against the references; `shot.mjs
  --perf` and load for games; last, `round.mjs --handover` (§1).

## 9. The loop: build, look, fix

What made good frames good was the same small loop, many times: **build, look beside the target, name the three biggest
differences, fix the biggest first.** It has three speeds.

**Seconds: after every change, the preview.** It draws the page's own frame, movers and all, without a browser.

```sh
node $S/scripts/preview.mjs main.js --at 0,1.5,3,4.5 --out shots/now.png  # the moments that matter, in one picture
node $S/scripts/preview.mjs main.js --t 2 --out shots/now.png
node $S/scripts/refkit.mjs compare ref/input.png shots/now.png --diff shots/diff.png  # target | yours | where they differ
node $S/scripts/preview.mjs main.js --t 2 --crop 200,90,80,60 --scale 6 --out shots/face.png  # one place, large
```

(`--beside` in place of `--diff`: the two, large; `--cells 16x9`: the worst places.)

Open the picture every time, the whole frame first and at 1×, then what you changed. With no picture to stand beside, lay the
plan's sheet or the sentence of the light story next to it. One change a look, or two that cannot be confused; write one line in
`shots/LOG.md`: what changed, better or worse, keep or revert. A px that looks wrong: `--probe x,y` says whether its paint, its
light or the palette is to blame.

**Three differences, as things.** "The left mass has no shade side", not "contrast .31". Say where (px of the frame), how it is,
how the target has it, and what closes the gap. Order them by how much of the picture they hold: a mass in the wrong value beats
a crude hand, a hand beats a missing leaf. Fix the first before you touch the second; most first differences are layout, value or
light, and most wasted time is detail on the third. A difference that survives two tries needs another lever, not more of the same.

**Minutes: after 2–3 changes, a look round in Chrome** (binding, until the capture mark):

```sh
node $S/scripts/round.mjs  # the page is index.html; add --t / --step / --cam as shot.mjs
node $S/scripts/round.mjs --note "right mass is a flat cut-out -> a lit side, light.md §12" "[plain] far plane is one fill -> 2 faint silhouettes" "[figures] …"
```

It shoots the views it measures (others: `shot.mjs --view`), writes `shots/rounds/rNN/sheet.png` (the frame, the anchor when one is named, 4× crops) and
`vs-prev.png`, measures, and ends with one block, `== NEXT (verdict) ==`: read that block whole and do what it says
(`round.mjs --help`: what each line means).
- **What is open** holds the hand-over until the capture mark, and stands in its line after it: page errors, a seam on a loop, a palette over 256, a light inside a solid,
  `DECISIONS.md` still the template, figures failing the page's exact-mask check, flat light and a FLAT PLANE on a still, loop,
  film or game, a loop, film or game in which no kit of the engine moves anything (`KITS`; the `Calls` line answers it), every
  measured look item that fails; then the look items not ticked. Every other warning ends in ` [advice]`.
- **The look list** (`round.mjs --look`) has the rules to look for in this kind of work. A measured item passes by itself;
  the others you tick once you have looked: `--tick <id> "what shows it"`, or `--tick <id> --na "why"`. **A measured item that
  fails and does not fit the subject** (a far shore seen from eye level is a thin strip by nature) takes only `--na`, with a
  reason of three words or more: it stands in the hand-over line, and nothing waits for it. Try to please it once first. An item that says
  `measured when a round has its input` wants that input first: for `reads-at-1x` a row of the page's `boxes()` for each
  person, animal and named prop, for `cadence` a `record.mjs … --check`.
- **Notes.** `problem -> change` is the form the tool reads: what follows `->` is the change. Judge what the eye sees at 1×: a
  flat mass, round-blob texture, an empty calm area, a crude figure, rings in a pool; not a metric. A thing three rounds name and
  leave, NEXT asks about. Notes and the next round in one call, where runs wait in a queue: `round.mjs --note "…" "…" "…" --go`.
  A round without the notes of the one before is judged all the same, and says so: look at both sheets.
- **The same frame every time:** `--params`, `--t`, `--step` and `--cam` are remembered. A game is stepped 60 ticks before the
  shot unless told otherwise. Several targets (a sheet and its scene, a menu and a map): `--scene <name>`, alternating.
- **A complete version** (what the route's COMPLETE line says: every element of the brief at its place and lit; a game that
  plays start to end) is said once: `round.mjs --complete`. It ends the build phase at once: NEXT then names what is open and the
  levers of §9.1. Marked too early: `round.mjs --complete --undo`.

**Once or twice: fresh eyes** (§9.3), before the capture and whenever the rounds stop finding anything big (before a second
round without a gain ends the work: strangers see what you stopped seeing).

### 9.1. Levers: where the rest of the time goes

Once a complete version exists, every NEXT names one lever and the section to READ for it: the one that moves open item 1, else
the one whose measured gap is largest. A lever **stays** until notes tagged with its id (`[plain]`) show it was worked in 2
rounds; it is **spent** after 3, or with `round.mjs --done <id> "why"`. **Spent needs evidence**: its own number must have closed
or moved. A lever that does not apply (no sound in a GIF brief): `--done <id> --na "why"`. There is no end to the levers before
the budget ends: NEXT re-opens the one with the largest gap.

| id | lever (ranked) | what to do | READ | for |
|---|---|---|---|---|
| `figures` | figures and faces | the right body plan (non-humans are not a biped with another head), face and hands that read at 1× on the lit frame, 4–5 tones per part | `characters.md` §0, §0.6 | all |
| `views` | a real silhouette per view | front: both eyes, both legs; back: no face; three-quarter: near limbs on the near side; each view fills 60–80 % of its cell | `characters.md` §19, §0.7 | character |
| `timing` | action timing and follow-through | anticipation, a held key, overshoot and settle; contacts on the beat | `characters.md` §12, §5 | character, loop, film, game |
| `cloth` | cloth and hanging parts | coats, capes, straps as wave-cloth panels pinned at the top, a ramp step per fold | `characters.md` §20, §10 | character |
| `carried` | light the figure carries | kind spark on the hero band with a light follower; the carrier keeps its colours | `characters.md` §11 | character |
| `focal` | detail density at the focal area | 2–3 scales of marks, the strongest value contrast and the crispest edges where the eye lands | `style.md` §9, §6 here | still, loop, film, game, UI |
| `plain` | the biggest plain area | the largest flat region (the round names its box): 2–4 large value steps, a far silhouette a step off the haze, soft fields, a shaped fog bank, moving light | `scenes.md` §8.21, §8.11 | still, loop, film, game, UI |
| `light` | the light view alone | pools that land on things, form inside the shade, no discs or rings (`--view lightstops`) | `light.md` §7, §12 | still, loop, film, game, UI |
| `framing` | how the picture ends at its edges | open and calm first; else ONE way on one side, in the scene's own middle tones; no dark corners unasked | `scenes.md` §8.10 | still, loop, film, game |
| `motion` | life: motion and reaction | one wind through everything that hangs or grows, things that part and ring when an actor passes, a light that answers an event, air in the light; follow-through on soft parts | `life.md` §1; `characters.md` §20, §0.1 | loop, film, game, UI |
| `sound` | sound | an ambience bed plus the events the eye sees; seamless over a loop | `sound.md` §9, §3 | loop, film, game, UI (not GIF/PNG only) |
| `states` | every UI state | hover, pressed, focus, disabled; transitions; icons 60–75 % of the slot | `formats.md` §7 | UI |
| `level` | level length and beats | the autopilot's clear time against the brief; a hazard, a gap, a ride, a set piece | `formats.md` §3 | game |
| `second` | a second shot | another moment, crop or close-up, in its own round (`--t`, `--cam`) | `formats.md` §4 | still |

**Order by deliverable.** The table's order holds for stills and UI; a character's levers are `views`, `figures`,
`timing`, `cloth`, `carried`, in that order, and no others. A game is carried by its light and by a world that moves
and reacts before its detail: `figures`, `light`, `motion`, `timing`, `focal`, `plain`, `framing`, `sound`, `level`.
A loop or a film ranks `light` and `motion` above `plain`. **Flat light** (`light range` under 0.9 stops: `light.md` §10)
moves `light` to the front; **too little life** (under 6 live kits, nothing reactive in a game, a `motion cover` under 45 % of
the screen tiles or 20 % of a depth plane: `life.md` §5) moves `motion`; above both, the **value structure** off the reference (`checks.md` §1).

### 9.2. A character or model sheet

This replaces workflow steps 2–4: the deliverable is the figure, so there is no `plan.json`, no blockout and no
test strip, the spec has VIEWS, CELLS, PARTS and LOOPS in place of PLANES to LIGHT, and the rounds judge the figure.
`new-project.mjs --kind character` starts from the sheet page; `ref.mjs --route character` names what to read.
1. **Design before code** (3–5 min): thumbnail the silhouette of each view at 1×, and list what each view must show
   (both eyes from the front, no face from behind, which parts swap sides). Pick the body plan from the table of
   `characters.md` §0, never a biped for a non-human.
2. **The round of a character** reads no plan and picks no scene anchor (each view is judged by itself; `--key
   sheet` may join the sheet). It crops every box the page reports (up to 12) and prints per box `view <name>: 41x84 px =
   62 % of its cell's height, 31 % of H`; fewer boxes than cells gets a NOTE asking for one box per cell named
   `<name>:<view>`. The figure kit paints its form tones in albedo, so a figure is flat in the `normal` and `light` views by
   design (SKILL.md, law 3): judge it by the figure rows.
3. **Two targets, two folders:** a sheet and the character's scene each get `--scene`
   (`round.mjs --scene sheet --params "mode=sheet" --key sheet`, then `--scene street`), alternating, so the
   primary deliverable is judged every other round. The sheet's views come from `pose.yaw` and `turnaroundView`,
   lit by `sheetEnv()` (no ghost shadow on the backdrop).
4. **Loops** (walk, idle, an action) are whole cycles, checked with `record --check`, captured as GIFs cropped to the
   actor (`record.mjs … --gif --box <actor>`), upscaled by whole numbers.

### 9.3. Fresh eyes

Whoever built a frame stops seeing it. The biggest faults of a finished-looking picture (a mass that reads as something else, an
animal with the wrong body, a light with no cause) are found in minutes by somebody who has not seen the work: a **fresh
subagent**, or without one yourself after a break, with the goal open and the notes closed. Twice pays: when the first complete
version stands, and before the capture. It is read-only on the code.

- **It gets** the goal (the brief, the target picture or the plan and the light story), the stills at 1× and the moments of the
  loop in one picture, the commands to measure with, and one instruction: open every picture, then say what a stranger sees. Not
  your notes, not what you tried, not what you are proud of: they aim the eye.
- **It returns** one verdict (ready, or one more round) and at most five points, the biggest first. Each point has: the thing, in a
  plain sentence ("the clouds read as heaps of boulders"); the place, `x, y, w, h` in px of the frame; as it is and as the goal has
  it, **measured the same way** in both (a size, a count, a tone of `refkit.mjs info --rect`, a px of `shot.mjs --probe`); the change
  that closes it, with values; and a pair of crops, the goal on the left (`refkit.mjs crop`, `compare --rect … --beside`).
- **You act on it** in its order, one point at a time, and show the same moments again. The same eyes then say of each point only:
  closed, better, or not. A new point joins the list when it is bigger than what is left.
- A point that cannot be measured is still a point; a number that nobody can see is none. Where a point asks for something the
  brief does not want, the brief wins: write down why.

**Nobody to ask?** Closed questions find what an open look misses. Put them to a small image model, a friend, or yourself after a
break, one picture at a time and without the brief, and write each answer down before you compare it with the plan. An answer
that is not the plan's is a fault, and the place is where the question was asked:

1. What is the largest thing in the picture, and what is it made of?
2. What time of day is it, what season, what weather?
3. Where does the light come from: left, right, above, behind, or from a thing in the picture?
4. What is nearest, what farthest? Name three distances.
5. Which person or animal is there, which way does it look, and what is it doing right now?
6. What is wet, what hot, what soft, what metal? Point at one of each.
7. What is moving, and what moves it?
8. Where does your eye go first, and where next?
9. What is this, at `x, y`? (three times: the places you are least sure of)
10. What looks unfinished, wrong, or like something else than it is?

## 10. Judge against the reference

Statistics can match while the picture does not: a mood score of 85 can sit beside a frame a viewer would score 55.
Judge in this order, against the user's picture when there is one and against the plan and the spec when not:

1. **Same scale, side by side** (`compare --beside`, the round's sheet).
2. **Region by region, for material.** `refkit.mjs regions` compares each named region's mark direction, mark size
   and shade share and names the primitive that moves the worst one (`references/translate.md` §9). At 4×, without
   knowing the brief, say what each large surface is made of.
3. **Numbers last.** `look.mjs frame.png --ref target.png` (`checks.md`). `refkit compare` measures mood only: below
   about 75 the mood or palette is wrong, and above about 80 it stops tracking what a viewer sees.
4. **Authority when sources disagree:** `references.md` §1. Clips win only on motion; in a game, gameplay numbers
   override animation timing.
5. **Expect gaps the subject causes and write them down.**

## 11. Keep what is better, revert what is worse

- **Keep an approved state.** When a frame is clearly better than everything before it, snapshot the code and its
  captures (`mkdir -p approved/v07 && cp -R main.js src shots/v07 approved/v07/`), shot at fixed cameras and times.
- **Promote a change only when it is better than the approved state, not merely different**: region by region (§10), at the
  same camera, time and scale. **Revert at once when it is worse**, even if it fixed the metric it targeted; do not stack fixes on
  a regression.
- **One variable per look while tuning numbers.** Sweep (§5) when there are several candidates. When two metrics fight, the
  eye and the reference decide.
- **Know which build is being judged**: the URL, port and build the user looks at. A fix on a stale copy is wasted.

## 12. Time traps

- **Stopping early, or idling to the mark.** Stopping at the first working version (§1), at 60–70 % because the last round was
  a revert, or sleeping in a shell loop until 80 %. Every NEXT names the open item or a lever and its section; spend the minutes
  there.
- **Judging from numbers or from memory.** A round without opened pictures is no round; piping `round.mjs` through `grep` or
  `tail` cuts off the block that names the fix.
- **Faking a light problem with overlays or palette tricks.** Star-shaped cores come from a back wall left at
  `occ 255`, and a key lamp vanishes silently over the light budget: no bloom or soft-light sweep fixes either. The
  round prints both engine warnings; read them before tuning (`style.md` §16).
- **Drawing by hand what a kit does.** SKILL.md, Pick a kit, first; then `ref.mjs --find <words>`. The parts most often rebuilt:
  platformer physics and demo bots (`createPlatformer`, `createPilot`: `framework.md` §10.5), pointer hit tests (`createUiHits`,
  `formats.md` §7), pose sheets (`turnaroundView`, `sheetEnv`: `characters.md` §19), music loops (`createSequencer`, `sound.md` §3),
  GIF crops (`record --box`).
- **A bake that hangs.** A swapped argument (`PixelBuf.line` takes `color, width`; `batch.line` takes `width, color`)
  throws a `RangeError` naming both orders. Any other endless loop prints "page busy … stuck in" with the stage and
  line; read that, or run `node $S/scripts/node-run.mjs main.js` (`framework.md` §13).
- **Wrong server or port.** The scripts refuse a relative URL when the server on the port serves another folder.
  Use the port `new-project` prints.
- **Heavy parallel captures heat the machine**: at most 2–3 headless captures at once; the preview needs none.
