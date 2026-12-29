---
name: pixelcore
description: "Builds pixel-art scenes, games, films and seamless loops, stills, posters, UI screens and animated characters that are lit, layered and alive, on a bundled zero-dependency WebGL2 engine. Works for any subject from whatever the user brings (words alone, a photo, a painting, pixel art, a sketch, a screenshot of their own game, a clip), at any frame size. Procedural, no sprite sheets: depth planes; surfaces with a shape, a form and a material; computed 2D light with shadows, reflections, haze and glow; motion operators; kits for weather, water, crowds, creatures, breakage and combat. Ships Node scripts to plan from a reference, capture, judge and record. Use when the user asks for pixel art, retro or 16-bit visuals, a 2D game, side-scroller, platformer or top-down game, a pixel animation, walk cycle or creature, a parallax scene, 2D lighting, a pixel GIF, loop or wallpaper, or a pixel menu or HUD, even with no engine named. Not for vector, 3D or photoreal art."
license: MIT
metadata:
  version: "0.4.0"
---

# pixelcore

A method and machinery for lit, layered, living pixel art: a WebGL2 engine with deferred 2D light (`assets/engine/`), a
first page per deliverable (`assets/pages/`), Node scripts that plan, draw, capture and check (`scripts/`), references and a
gallery. The engine ships no subject, palette or layout: you compose every work from the user's brief, out of primitives and
kits. **The brief always wins** over anything here. Paths are relative to this skill's folder (`${CLAUDE_SKILL_DIR}`), `$S` in commands.

## What a frame is

A frame is a **stack of planes**. Each plane holds **surfaces**. A surface is three independent choices: a **shape**
(which px), a **form** (which way each px faces, and its place on the surface) and a **material** (what it is made of,
how it answers light). **Light operators** run over the stack and read only bytes, never what a thing is. **Motion
operators** move shapes over time. The lit frame is **snapped to a palette**. Every subject, at every size, from any
input, is a composition of these six families. Think in them: "a pitched plane in overlapping courses, glossy, casting,
behind a warped drape that reads the scene's wind" can be built, also when nobody listed its noun.

## The six families

| family | what it is | ask of any thing | engine side |
|---|---|---|---|
| PLANE | a layer: depth band, parallax, value range, haze share, detail level | how far; does it scroll; how dark may its darks go | `layerStack`, `bakeScene` |
| SHAPE | a mask from any source, its edge broken on purpose | what is its silhouette; where is it quiet | `shapePoly`, `shapeCurve`, `shapeProfile`, `shapeBlob`, `shapeEdge` |
| FORM | per px: surface coordinates `u, v`, a normal, a depth offset | where would light and shade sit; which way does it turn | `formFlat`, `formPlane`, `formRound`, `formSweep`, `formRelief`, `formRidged` |
| MATERIAL | a ramp, a pattern laid in `u, v`, wear, emission, cast, light props | what unit repeats; matte, glossy, lit through, mirroring, unlit | `patternOf`, `paintSurface`, `createRecipe`, `stampSet`, `fieldOn` |
| LIGHT OPERATOR | one cause in the lit frame, with its own switch and debug view | which operators touch it; which does it cause | `keyLight`, `addLight`, `bakeOcclusion`, `bakeReflection`, `areasFromEmitters`, the env |
| MOTION OPERATOR | a way a painted shape changes with time | what moves it; with what phase; does its light follow | `createPart`, `createWarp`, `createField`, `motionOf`, `life.attach` |

## The laws

1. **One art pixel = one internal pixel**, shown at whole-number scales. Resampling makes unequal px: a blurry upscale.
2. **No sprite sheets, no pre-drawn bitmaps.** A pasted image has its light painted in and no normals or depth: a sticker. References are measured, never used as textures.
3. **Light is computed, never painted.** Albedo is unlit mid-tone material in whole ramp steps. Painted shade is lit twice and ignores every lamp. The `light` view alone must show the picture's structure. A colour off a lit picture is lit: `tone.mjs` gives the albedo. Most bodies of `createBody` are the exception: their form tones are painted and they are flat in the `normal` and `light` views; judge them by the round's figure rows (`tone: 'lit'` and what bends or beats are lit like the rest).
4. **Every surface has a shape, a form and a material.** A flat fill gives the light nothing to model: a cut-out, however good its colour. A mass over 2.5 % of the frame shows a lit and a shade side in the `light` view; a lone face gets relief, ridges or a second surface.
5. **Depth is planes.** Depth bands, parallax, a value range and a haze share per plane; about 70 % calm, 30 % detail, and calm is never empty. Each plane behind the play plane holds 8 % or more of the frame, sky plus play plane 85 % at most, what stands in front 20 % at most; no dark corners unasked. Behind the play plane light is **rigid**: a function of the px's own layer position, never of the screen, and it still looks lit.
6. **Whose tones?** Yours (a flat or inked style, a game's own ramps): give each material `light: { ramp: true }`, a brush `mat: { ramp }`: real light picks the step and never leaves your ramp (`ref.mjs surfaces 7`). Never go `unlit` to keep a look. The light's (rich mixed colour): **a palette that holds the colours light makes**: `tone.mjs fit` once the light stands (by hand: `mixRamps`, `litRamp`), or the snap turns a lamp's pool into rings and foreign hues. A lamp's body is emissive 90–130 and `lights.dither` .02 at most; a lit window with no fixture is a `soft: true` light, intensity .3–.5 (`ref.mjs light 7`).
7. **Clusters, not speckle.** Marks are 2 px or more; specks (stars, sparks, glints) stay under 0.15 % of the frame, stipple under 0.25 %; no outlines on world art unless the user's style has them; texture follows structure. Noise blobs read as mould.
8. **Emissive accents are few, small and real lights**, each with something to land on; glow comes from bloom, never from a drawn halo.
9. **Motion in whole px, in held steps, from shared causes**, on a fixed 1/60 s tick; loops are pure functions of time and close to the byte: every period divides the loop, and a turning part takes whole frames per step. Sub-px motion shimmers; per-frame noise boils; uneven holds stutter; private sines read as machinery.
10. **Any size, deterministic.** Sizes are fractions of the frame or go through the Scale (`S.px(n)`: n as at a 360 px short side); line weights and the smallest marks stay whole px. Every person, animal and named prop, however incidental, reads by silhouette at 1×: a body plan at its size floor (14 px or more of THIS frame), acting, moving 2 px or more. Give each a row in the page's `boxes()`: without one no check measures it. Seeded rng, never `Math.random`.

## From any input to a plan

First **take apart what the brief names**: `ref.mjs apart 1` leads from what a thing does to the mechanisms that do it, `apart 2` and
`3` say what makes it good and what went wrong before. Then one pass for any input (`references/translate.md`; what each kind of
input decides: `ref.mjs translate 2`): one row per visible thing, `PLANE | SHAPE | FORM | MATERIAL | LIGHT | MOTION`, and its kit.

Squint for value: 3–5 bands become planes. Trace each big silhouette in fractions of the frame; note what overlaps what. Name
each form from its light and shade, each material by its repeating unit and its response to light. Find the key (direction,
in front or behind), every local source, the air, what reflects. Choose the frame: the
smallest thing that must read sets a px floor, the floor and its share of the frame set the size.

The user's own game decides everything visible: match it before any default here. **No reference image or image generator
is required**: with words alone the spec and the plan are the target. `refkit.mjs plan` turns a picture (a first guess, to
correct) or a filled brief into `plan.json`; the deliverable's page shows it lit.

## Pick a kit

Take the thing apart first (`ref.mjs apart 1`): the guide's bold words are the rows here. A row says what a mechanism DOES; the two
things beside it are examples, what you build is yours. `ref.mjs api <call>` prints a call's card: an example that runs, the names of
the rest (`--all`; `env.…`: `ref.mjs env <field>`). A misspelt option throws, with the names there are. A thing you can only name:
`ref.mjs --find <words>`. What one kit hands to the next, and their light: `ref.mjs life 3`. Pictures: `assets/gallery/kits/`.
**Open the card of every row your subject needs before you draw a mover yourself**: the look stays yours, the hard part is done
(feet that hold, smoke without flicker).

| it does | two unlike things | call |
|---|---|---|
| **threads** hang, stand, are strung up, let down, lifted; they give way, tear | wet hair; a rope bridge | `createThreads` one `strung()`, `swung()`; many `placed()`, `standing()`, `hanging()`, `massed()`; a net `joined()`; a sheet `createWaveCloth` |
| **branches** fork, thin out, carry something at their ends | a river delta; a crack in glaze | `growPlant`; they grow: `createGrowth` |
| **lobes**, a soft mass that rises, rolls, lies or drifts | a kettle's steam; an avalanche | `createLobes` `rise()`, `lie()`, `roll()`, round things `air()`; seen through `veil()`; painted once `paintLobes` `heaped()`, `sheeted()`, `mottled()` |
| **flames** lick up from a line or shoot out of a mouth | a gas ring; a geyser | `createLobes` `rise()` with the look `tongues()`; `points()` |
| **media**, the skin of a liquid; what lies like snow | a flooded cellar; tea in a cup | `createMedium` `cut()` from the side, `above()`, `slant()`, in a `bed()`, over an edge `fall()`, `lie()` |
| **cells**, loose stuff: falls, heaps, flows, burns, turns into other stuff | an hourglass; lava that meets snow | `createMatter` |
| **pieces** crack, hold while something holds them, fall | a vase; a cliff | `createFracture` |
| **marks** live a moment: they are born, fly, end, turn into others | pollen; a rocket | `createMarks` `falling()`, `hovering()`, in stages `staged()`, off a thing `shed()`, a tail `trailing()`, lines that turn `turning()`; they bounce `createParticles` |
| **shots** are aimed, fly, hit | an arrow; a hammer blow | `createShots`; the shape of a hit `createMarks` `drawn()` |
| **members**, many that follow simple rules and keep apart | a shoal; cars at a junction | `createMembers`; on ways: `createPathNet` |
| **bodies**, masses on joints: stand, step, fly, swim | a dancer; a crab | `createBody`: two, four, many legs, wings, none, from above; played `createHero` |
| **solids**, a volume one sees turn, or built at a slant | a gun turret; a doll's house | `createStackProp`; `createSlantView` |
| **parts**, painted art that moves | a barrier; a sign that blinks | turns `createPart`; another picture `createPainted`; bends `createWarp`; a wheel `createRotor` |
| **carriers** go a way, stop, roll, float, and take others along | a cable car; a leaf on a brook | the way `createPath`; on wheels `createVehicle`; adrift `createDrifter`; moored `createBobber`; stood on `createDeck` |
| **a field**, one push that many read | a fan; a passing train | `createWind`; a whirl, a shock: `createField` |
| **the clock**: periods, held steps, who starts whom | a heartbeat; a signal box | one motion `motionOf`; poses `createKeyLoop`; late `createSpring`; answers `life.cue`; a simulation in a loop `createStitch` |
| **sowing**, many that stay, none alike | roof tiles; a night sky | one of them `createRecipe`; many `stampSet`; into the distance `fieldOn` |
| **land**, a floor or a ground that runs back | a ballroom; dunes | `createMarks` `paved()`, on it `lying()`; with crests `formLand`; a room `createRoom` |
| **lamps**, light from a place | a welder; a lit doorway | `addLight`; an opening `addAreaLight`; it kindles, flickers `createLamp`; lit air `env.air`; how lit is it here `createLightQuery` |
| **flashes** come and go, and light what is near | a storm; a photographer | `createLightning`; sparks `createFlashPools`; the whole frame `r.flash` |
| **veils**, sheets of light | an aurora; a hologram | `fx.veilPath`, `fx.veilRect`; colours that run: `env.cycles` |
| **mirrors and lenses** show px again: turned over, bent, shifted | a wet street; heat over a road | `createReflection`; on a far plane `bakeReflection`; bent `r.lens` |
| **play**: ground, control, a goal | a climber; a maze from above | `createPlatformer`; `createTopdown`; a level from a seed: `genCave`, `genRooms`, `wfc` |
| **letters**: drawn type, text | a logo; a score in a corner | `createLetters`; `ui/font` |
| **sound**, and motion on its beat | the echo of a hall; a dance floor | `createAudio`, `createScore`; echo `audio/reverb`; `scoreMotion` |

## The frame spec

`new-project.mjs` puts it into the project as `DECISIONS.md`. Fill every line with numbers before code: FRAME, OPENING VIEW,
INPUT, HERO, PLANES, SHAPES, FORMS, MATERIALS, LIGHT, MOTION (a still: `none: still`), CALLS (a mover, a glow → its kit; by hand: why),
PALETTE, 3–8 regions to check, what stays out;
a character writes VIEWS, CELLS, PARTS, LOOPS in place of PLANES to LIGHT. `round.mjs` reads the FIRST WORD of two lines:
Deliverable (the kind) and Anchor. An anchor is optional, and only when named: with `none` a round judges the frame against the
spec and the plan; the user's picture (its path) sets subject, layout and key; an engine render (`references/gallery.md` §2) the style.

Then audit it: **would I write this exact spec for any similar prompt?** If yes, push the silhouettes, the materials'
units, the palette and the motion toward this subject's own world: one direction, not many.

## Start

```sh
S=<absolute path of this skill's folder>
node $S/scripts/round.mjs --start --kind still  # the clock, before anything else; prints the route. --budget <min> only when the user names one (else the skill's default: 45 min, a loop, film or game 90)
node $S/scripts/selftest.mjs  # once per machine: Node ≥ 22, Chrome, WebGL2, ffmpeg (optional)
node $S/scripts/new-project.mjs my-work --kind still --size 480x270  # the kind's first page as main.js; ANY WxH and aspect
cd my-work && export PX_PORT=<the port it printed>  # for every script; run round.mjs from this folder
node $S/scripts/serve.mjs --port $PX_PORT --detach
node $S/scripts/refkit.mjs plan ref/input.png --size 480x270 --out plan.json --sheet shots/plan.png  # a picture; words only: plan --template > brief.json, fill it, plan --brief brief.json --out plan.json
```

`new-project.mjs --kind` copies the kind's page with `DECISIONS.md` and, where the page reads one, a template
`plan.json`: `main.js` runs at once (no `--kind`: a grey demo; `--team sky,town,life`: one folder per builder).
Keep the user's brief file untouched. The kinds: still (poster), loop, film, game (toy), character (sheet), ui.
**Read only your route**: `node $S/scripts/ref.mjs --route <kind>` starts with the guide (`apart`), then what to read before the plan,
at each step, and what that kind skips. **A picture before the manuals**: plan, `preview.mjs` and look within ten minutes; read
a kit's card when you add the kit, an option when you turn it. Everything else in `references/` is look-up: one section, when a NEXT block, a warning or a look item names it
(`ref.mjs light 14`). Read references and manuals, not engine source. Every script has `--help` and exits non-zero on failure (3 = the page threw).

## Workflow

Decide, block out, light, move, then look. Never polish a frame whose big shapes or light are wrong.

1. **Clock** (`round.mjs --start`). 2. **Decompose** the input and write the **spec** and the **plan** (`plan-check` clean; its `PLAN:` lines are the frame's first faults).
3. **First version**: the kind's page shows the plan lit; masses, value order and key match at 1× (masses are judged on `prelut`).
4. **Test strip** (a scene): that frame in the `albedo`, `normal`, `light` and `occluder` views (`shot.mjs` below). Fix here; every later surface inherits it.
5. **Forms and materials**, biggest region first. 6. **Light, one operator at a time**: key → fill → lamps → cast and contact → air → reflections → bloom → snap.
7. **Motion** (loop, film, game): at least one mover per plane, one wind. 8. **Look rounds** with `regions` until `CAPTURE NOW`.
9. **Capture once, check, `round.mjs --handover`, then honest notes**: its line first, then what was made, the numbers that matter, what falls short and what was not verified.

**After every change, look**: preview it beside the target, name the three biggest differences, fix the biggest first. Before the
capture a fresh pair of eyes (a subagent) compares it with the goal (`ref.mjs process 9`).

```sh
node $S/scripts/preview.mjs main.js --at 0,1.5,3 --out shots/now.png  # whole frames, a second each, no browser
node $S/scripts/preview.mjs main.js --t 2 --out shots/one.png  # one moment, to compare:
node $S/scripts/refkit.mjs compare ref/input.png shots/one.png --beside shots/both.png --worst 8  # beside the target; prints the eight worst places
node $S/scripts/tone.mjs fit main.js --out palette.js  # once the light stands: the colours it needs; report: paints that change hue
node $S/scripts/shot.mjs index.html --out shots/first.png --view final,prelut,albedo,normal,light,occluder --scale 2  # Chrome, the proof (a game: --step 60)
node $S/scripts/shot.mjs index.html --probe 120,88  # why a px has its colour, paint to palette entry; --crop x,y,w,h; --perf: ms a frame
node $S/scripts/round.mjs  # after every 2–3 changes; then --note "…" "…" "…": the 3 biggest differences, as "problem -> change"
node $S/scripts/round.mjs --complete  # once, after a round: what the route's COMPLETE line says holds; --look: the look list, --tick <id> "what shows it"
node $S/scripts/round.mjs --handover  # the only way to hand over
```

`round.mjs` (2 s) sheets the frame and its views with 4× crops, measures them, ends with ONE block `== NEXT (verdict) ==`. Read
it whole, do it; a warning ending in `[advice]` holds nothing open. Verdicts: `NOT DONE` (it names what is open), then
`CAPTURE NOW` (80 %, earlier for a long capture; time one with `record.mjs … --dry-estimate`) or `OVER BUDGET`.
**Hand over only through `round.mjs --handover`.** From the capture mark on it answers `HAND OVER: OK`; before it, `REFUSED`, with the minutes unspent and what is open: "it works" and "the checks pass" release nothing. Minutes the user did not name are the skill's own: once it is complete, two look rounds in a row that note what they tried `-> no gain` end them too, the last of them on the code as it stands. What does not fit the subject: `--tick <item> --na "why"` (a measured one too), `--done <lever> --na "why"`. To stop early all the same: `--handover --early "why"`. The line it prints, reasons and all, opens your notes and your last message. A capture before `OK` is a safety copy.
Shares: the first look, spec and plan by 15 %; a first working version by 35–45 %; look rounds by region, one every 3–8 min, until
80 %; capture, checks and notes in the last 20 % (in minutes: `ref.mjs process 1`).

## Quality levers

Each round's differences map to one of these (`references/style.md` §16).

1. **Judge material, not only tone**: at 4×, without the brief, say what each large surface is made of (`refkit.mjs regions` measures it and names the primitive that moves it).
2. **Nothing is stamped twice**: never rows of one shape. What recurs is a recipe varied per instance (`stampSet`, `objectSpread`; receding: `fieldOn`), silhouette first.
3. **A pitched plane is drawn tilted** (`formPlane`, the pattern in its `u, v`): face-on, sloping courses read as upright boards.
4. **A reflective surface shows what is above it** (`reflect`, `bakeReflection` of each plane, low `receive`, `gloss`): else a liquid is a painted band.
5. **Things touch, and light has causes**: `bakeOcclusion` after painting; `keyLight` for the key; emitters spill (`areasFromEmitters`); a lit rim is `rim: { plane: true }`; a big mass under a low key is `occ: OCC_CAST`, back walls and fronts `occ 0`.
6. **Painters named after things** (`cliffFace`, `buildRoof`, `createRoom`) are shortcuts: when one reads wrong, compose the thing from the primitives.
7. **Figures are a body plan at size, acting**: `ref.mjs characters 0 --own`; bystanders do something (§6.4).

## Which reference to read

`ref.mjs <file>` lists its sections.

From a thing to its mechanisms, common mistakes: `references/apart.md`. Which primitive, one of your own (§11), far things:
`references/primitives.md`. Shapes, forms, materials: `references/surfaces.md`.
A stage and its parts: `references/scenes.md`. Key, lamps, air, palettes, reflection: `references/light.md`. What moves a thing:
`references/motion.md`. The kits, alone and together, loops: `references/life.md`. Bodies, gaits, views: `references/characters.md`.
An input to a plan: `references/translate.md`. The look's rules, common misses: `references/style.md`. The clock, the loop, fresh eyes:
`references/process.md`. Sizes, game, loop, film, UI, recording: `references/formats.md`. The page contract, levels, a hang:
`references/framework.md`. Measures: `references/checks.md`. References, anchors: `references/references.md`, `references/gallery.md`.
Sound: `references/sound.md`.

## Check the frame

Look first, at the size it ships and at 4×; numbers last.

- **Hero**: it wins `preview.mjs --squint`. **Planes**: `--view depth` shows distinct bands; `rigid.mjs index.html` passes on anything that scrolls.
- **Shapes, forms**: no ruled or repeated silhouette (the round's repetition row); `--view normal` reads without colour.
- **Materials**: `--view albedo` is flat mid-tone, no painted light: beside `final` its surfaces lack hour, lit side and glow (only the sky is its own light); a tone tied to a facet's facing is light (`LIT TWICE?`). Each region at 4× reads as its material (`regions --sheet`).
- **Light**: `--view light` shows the structure by itself; `shadow`, `occlusion`, `fog` (each plane's haze share), `bloom` each show their operator; no rings or bands (`prelut` against `final`); every emitter lights something.
- **Motion** (loop, film, game): every plane has a mover; `record.mjs … --check` reports no seam and an even cadence; whole px; a loop is byte-identical at t = 0 and t = T.
- **Frame**: `shot.mjs … --strict` prints 0 console errors, 0 exceptions, 0 failed requests, 0 GL errors; whole-number output scale; the same seed and time give the same bytes.

```sh
node $S/scripts/shot.mjs index.html --out shots/boot.png --t 0 --strict  # the error check; a still: twice, to two files, then cmp
node $S/scripts/record.mjs index.html --out shots/chk.mp4 --seconds 8 --check  # seam verdict and motion measures, no video kept
node $S/scripts/record.mjs index.html --out out/loop.mp4 --seconds 8 --fps 25 --gif --twice --motion  # once, at CAPTURE NOW (25 fps: even GIF delays)
```
**Checks are a floor.** A frame can pass every band and be wrong; when one that matches its target fails a band,
the band is wrong for this subject: explain the gap.

## Gotchas

- Depth z ≥ 0.97 is unlit sky. `env.frame` flattens everything nearer than z 0.18 to one colour: near shapes are lit form at z 0.18–0.28, or ink in 2–3 unlit tones (the `ink*` painters).
- Inside a bake the nearer paint wins whatever the order; `fieldOn` paints OVER what is there (lay it first). A brush's material is sticky: `paintSurface` resets it, your own `pb.brush({ mat })` does not.
- A scene module that builds kits at top level calls `setFrame(w, h)` first; a number you pass is px of YOUR frame.
- 256 palette colours and 63 materials per page: past either it throws when it loads. A colour in `plan.json` is a NUMBER; a light's `color` is linear rgb (`hexToLinear(0x…)`).
- Painted parts and warps change layer px: call `.remove()` on each before a world is rebuilt (a seek, a scene switch).
- fx drawn with `lit: true` vanish in the dark; a mark that must read takes `lit: false`.
- A recording has no UI without `--hud`. A page that hangs: `node $S/scripts/node-run.mjs main.js`.
