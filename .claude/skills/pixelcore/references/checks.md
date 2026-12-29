# Checks: what can be measured

**Read this when:** a frame is ready to be measured; you need the threshold of a row `round.mjs` or `look.mjs`
printed; you want to see ONE light operator, one region or one motion alone; a check fails and you must decide
whether the frame or the band is wrong.

**Passing checks is not the goal. Matching the target (the user's brief and pictures, or the plan and the spec when
there are none) comes first. A check says where to look, not what to do. A frame can pass every band and still be
wrong; a frame that matches its target can fail a band, and then the band is wrong for that subject. Look at the
image first, and only then read the numbers.** Whole-frame numbers do not say what a surface is made of: region and
material checks are §11.

Commands assume `S=<skill folder>` and `PX_PORT` exported in the project folder (`new-project.mjs`
prints the port). Every script prints a one-line summary and exits non-zero on failure. Px thresholds are as at a
360 px short side.

## Contents
1. [The checklist](#1-the-checklist)
2. [Style metrics: look.mjs](#2-style-metrics-lookmjs)
3. [Palette fit](#3-palette-fit)
4. [Rigid background light: rigid.mjs](#4-rigid-background-light-rigidmjs)
5. [Zero console and GL errors](#5-zero-console-and-gl-errors)
6. [Determinism and loop seams](#6-determinism-and-loop-seams)
7. [Motion and boil](#7-motion-and-boil)
8. [Frame time](#8-frame-time)
9. [Load time, memory, size](#9-load-time-memory-size)
10. [Measurement traps](#10-measurement-traps)
11. [One operator, one region, one motion at a time](#11-one-operator-one-region-one-motion-at-a-time)

## 1. The checklist

| check | run | it holds when | when |
|---|---|---|---|
| looks like its target | `preview.mjs` and `refkit.mjs compare` after each change, `round.mjs` (the frame beside the anchor at the same scale, 4× crops): the 3 biggest differences (`process.md` §9) | region by region, mostly a match | every 2–3 changes a round, until it says CAPTURE NOW |
| handed over | `round.mjs --handover` (`--clock`: the time and NEXT) | `HAND OVER: OK`; REFUSED says why: minutes left with what is open, or code newer than the last round (`--early "why"` when the user asked for speed) | before you hand over |
| the look list holds | `round.mjs --look`; the measured items are below | no item `open` or `FAILS` | every round |
| a UI judged with its UI | `round.mjs` keeps a UI deliverable's UI by itself (one `--scene` per screen) | states, icons and panels are judged, not only the scene behind | UI screens |
| big masses are lit forms | `shot.mjs … --view final,normal,light` | facets on every big mass in `normal`; the key models it in `light` (`light.md` §12) | after the blockout, every look round |
| every plane is lit as a form | round table `LIGHT BY PLANE` | per depth plane (not the sky, none under 5 % of the frame) ≥ 50 % of px carry a non-flat normal (25 % on the play plane), else `FLAT PLANE`; light range ≥ 0.5 stops (flat under it over an albedo of 1.5+ stops: `PAINTED SHADE?`); by day some of the play plane in the key's cast shadow (`NO CAST SHADOW`) | after the blockout, every round |
| the light is not in the paint too | the warning `LIT TWICE?` (the play plane; [advice]) | it is absent, and `final` beside `albedo` shows surfaces without hour, lit side or glow. It speaks when the paint is light just where the light falls in 80 % of 100 patches or more by 1 stop for each stop of light, or in 65 % by 2.2. A rough grain hides weaker painted light from it, so look all the same; pale stuff that lies on top (snow, dust) may set it off | after the first materials, every round |
| a surface has not come to the end of its ramp | the warning `RAMP ENDS?` ([advice]) | it is absent. It speaks when 75 % of the px of a material that keeps to its ramp (`surfaces.md` §7), 1 % of the frame or more, stand on its darkest or its lightest step: form and marks are lost there. A silhouette may stay | after the light stands, every round |
| a painted sky shows the tones you picked | the warning `SKY TONES?` ([advice]) | it is absent. It speaks when a light tone of the sky, .7 % of the frame or more, shows duller than painted while the darker ones do not: `mat: { unlit: true }` on the sky's brush (`scenes.md` §8.9) | after the first sky |
| the light has range | rows `light range`, `ambient share` | ≥ 0.9 stops, floor ≤ 54 % of the key; `stats.ambientCeiling` 0 (`light.md` §10) | every round |
| no engine light warnings | "page warns", WARNING lines | no light faded by the budget, none inside a solid, no back wall at `occ 255` (`light.md` §2, §4) | every round |
| the value structure holds | rows `dark share %`, `L p5`, `edge density`, against a picture of THIS subject (`--anchor`, `--key`; a gallery mood key is never judged) | dark share within 3 points or 40 %, p5 within 6, edge density not 15 % under. Else `VALUE STRUCTURE off`: the lever `light`, "washed" when haze and fill sit over everything (`light.md` §4); for the edges alone, `focal` | every round with a reference |
| the picture matches by region | row `layout dE`: colour distance on a 64×36 grid (at 16:9), the worst of nine regions by name | under 22 % of the grid off by 14 or more. Else `LAYOUT off`: a third of the frame can be the wrong colour while the values are right; repaint the largest field named | every round with a reference |
| the far band keeps its darks | rows `far band`, `mid plane %` | spread no more than 25 % short of the reference's, darks no more than 7 L above. Else `FAR BAND`: real darks on the far layers (voids, undersides; `fog.keepShade`). The mid plane within 4 points or 35 % | every round with a reference |
| each named region reads as planned | rows `regions` and `rounds/rNN/regions.png` | edge direction, mark size, shade share and tone near the reference's region, or the plan's tone band (12 L) and pattern `cell` (`translate.md` §9). Else `REGIONS`. Advice | every round, from the first lit frame |
| no mechanical pattern | row `repetition %` (albedo view) | a shape with 3+ twins is repeated: ≤ 14 % of a plane's or region's shapes, or the reference's worst + 10 points; fewer than 4 masses share an outline, fewer than 3 in a row on one baseline. Else `REPETITION`: vary size 1 : 4 and more, break and overlap outlines, leave the shared baseline (`style.md` §13): a slumped side, a cut face or an added part changes an outline, a new width does not. `RULED EDGE`: a level edge over a quarter of the frame. Advice | every round |
| nothing is stamped whole | row `objects %` (albedo view): areas that are a px-for-px copy of another | under 4 % of the frame, under 1.5 % when it stands at 3 places or more; the user's picture may hold more, and then so may yours. Else `OBJECTS` (also for twins in one `group` of the plan): one recipe with a seed per instance, silhouette first (`surfaces.md` §9). Advice | every round |
| figures read on the lit frame | the round's line per figure, 4× crops of the two tallest (a sheet: 12; another: `--box <name>`); `figureCheck(fig, { role })` for the drawn figure | "reads"; height, head and tones inside the row of its role (`characters.md` §0.6). A head of one value with no eye mark and hardly any face skin fails (`FIGURES`): a shallower cap or a larger head, `face: true`, the skin mixed with its light in the palette | each figure, every round |
| figures read in every state | row `figures / clip`; `record.mjs --game` | no part under 0.12 off what is behind it (head, body, legs), or more than half hidden, in over a third of a state's samples. Else `FIGURE OVER THE SAMPLE` (`record`: `FIGURE OVER THE CLIP`) | every named actor, and on the final clip |
| the hero reads, face and cloth too | a `boxes()` row with `role: 'hero'`; `ribbonCheckLit`; `occlusionOverClip` (`characters.md` §4) | no face problem; 60 % of the cloth ≥ 0.12 off what is behind it; hidden for ≤ 15 % of the clip and ≤ 0.5 s in one run | game heroes, and on the final clip |
| motion covers the frame | row `motion cover`; `record.mjs --game` / `--motion` | ≥ 45 % of 16×9 screen tiles and ≥ 20 % of every depth plane that holds 5 % of them change; dead regions are named. Else `LIFE` (`life.md` §1, §5) | games, loops, films |
| the large masses move | row `motion by area`: every plane over 8 % of the frame | each mass ≥ 6 % of its own px changing (under 1 % = static), or a slow soft tone going over it; px that only flicker do not count. Else `STILL MASS` (`life.md` §1) | games, loops, films |
| the key is seen to move | row `key motion` | ≥ 3 % of the static px change. `KEY STILL` only when the page claims a drifting cookie that does not show (`light.md` §4) | daylight games, loops, films |
| the scene is alive | row `life` (the page sets `__px.life = () => life.stats`; pilot it with `--input`) | ≥ 6 live kits on screen (it counts what `createLife` holds, painters of your own too: the next row tells them apart); a game: ≥ 1 reactive, `reacted` > 0 after the run | games, loops, films |
| the engine's kits do the work | row `kits` | the row names the painters of your own in the manager. When not one is a kit of the engine that moves, flows or grows, and the page's code calls none either (light, mirrors, still things, play, letters and sound do not count), `KITS` holds the round open until the `Calls` line of `DECISIONS.md` answers for each: `<thing> → by hand: <the card you opened, what it could not do>`, three words at least, a `;` before the next | games, loops, films |
| the route is played, not hopped | `lintRoute(route)` before the run, `pilot.report().issues` after it (`framework.md` §10.5) | no `standing-jump`, no `jump-over-nothing`, `stuck` false | every recorded game |
| palette count, palette fit | `paletteBudget(spec)`; `tone.mjs report main.js` (`light.md` §14); the reference through your palette (§3) | under 256 with room for the air's colours; no paint changes hue at the snap | when building the palette, and once the light stands |
| style metrics | `look.mjs a.png --ref ref.png` (§2) | in the bands, with subject gaps explained | after light, at the end |
| rigid background | `rigid.mjs index.html` (§4); a locked camera: `--fixed`, a report only | light re-formed ≤ 0.30 %, anything changed ≤ 7 %, content off its layer ≤ 0.1 % per background layer | scrolling scenes, after every light change |
| errors | `shot.mjs index.html --out shots/boot.png --strict` (§5) | `0 console errors, 0 exceptions, 0 failed requests, 0 GL errors`, exit 0 | every build you hand over |
| determinism | `record.mjs … --twice`; two shots + `cmp` | byte-identical | films, loops, stills |
| loop seam | while working `record --check` (no video; its first line is the verdict); at the end `record --motion` | `SEAM OK`; `CADENCE OK`; no `PULSE`, no `LARGE STEP` (§7) | loops |
| capture time | `record.mjs … --dry-estimate` once; later rounds read `<out>.json` | the final capture starts when NEXT says and ends before the budget (`process.md` §1) | films, games, long loops |
| boil at rest | `record --motion`, the motion map by eye (record prints no boil verdict; §7) | lamps lit, nothing moving: ≤ ~0.4 % of the frame changes per frame | lit scenes |
| frame time | harness `perf` step, `--uncapped` (§8) | p95 well under 16.7 ms, with headroom for weaker machines | games, interactive pages |
| gamepad | harness `{"pad": {"buttons": [0]}}` step (§8) | the game reacts to a standard-mapping pad as to the keys | games that promise a gamepad |
| load, memory, size | harness `eval` + `build-single.mjs` (§9) | inside the budget you set | shareable builds |

**What a round could not read, or says of itself:**

| warning | do |
|---|---|
| `PAGE` | the page threw while it was shot: mend that first (§5), no number of this round counts |
| `CAMERA NOT READ` | `motion cover` took the camera as still: return `cam: { x, y }` from `inspect()` |
| `PALETTE` | over 256 colours: fewer ramps. `(estimate)` counts what is written: the page's row decides |
| `PLAN` | the plan cannot be read or has a problem: `refkit.mjs plan-check plan.json` |
| `PILOT ROUTE` | the autopilot leaps from a stand or over nothing: mend that step (`framework.md` §10.5) |
| `MORE THAN ONE CLOCK` | delete the stale `.t0` it names, or work from one folder |

**The measured look items** gate while they fail; then only `--na "why"`, three words or more, ends them. A failing one prints
`WARNING: <id> — <measure>: <rule> (ref.mjs <file> <§>)`; the limits are `LOOK_LIMITS` in `scripts/lib/measure.mjs`.

| item | measured as |
|---|---|
| `hero` | still, loop, film: the squint test (`style.md` §9.1). The hero has 0.8 of the loudness of the loudest rival or more; the `SQUINT` line names the rival and its box. `Hero: none, <what the eye does first>` passes; with no hero named the item waits for a tick |
| `lone-px` | single px on a flat field under 0.15 % of the frame, and the stippled area (centres of a full 3×3 checker) under 0.25 %. A dither seam and 1 px lines do not count; stars, sparks and motes do. `look.mjs` holds the same two limits (§2) |
| `two-values` | every part of a plane and every named region over 2.5 % of the frame, and every far plane, spans 0.5 stops (not the sky or the near frame) in the `light` view. The line says the cause per mass: `a flat face: N % of its px carry a normal`, `a lone face: N % of its normals point one way`, or `the key is too weak against the fill to model it` (`light.md` §12). It also fails on a flat face with 50 % or more of it at one light value, and on one area of the play plane from 10 % of the frame. After `; ` it says what it did not judge |
| `headroom` | no final colour holds 30 % of the px at the clamp and 2.5 % of the frame, and no surface has 60 % of its lit side, and 1 % of the frame, on one colour at the clamp. The line says how many albedo tones land on it (`light.md` §14, the clamp rule) |
| `plane-shares` | each plane behind the play plane 8 % or more, sky + play 85 % at most (seen through a window: 8 % of the window, no limit to sky + play); what stands in front 20 % at most, in 2 tones or more, under 60 % of its inner edge in straight runs; not both lower corners dark, unless DECISIONS.md says `Edges: dark corners`. `a near shape is one tone: …` names a cut-out |
| `lamp-ramps` | `prelut` against `final` round lamps and glows: an area from 30 px whose hue the snap moves 30° (named with the colour it snapped to and the plan ramp that holds it), a pale pool that `loses the pool's hue`, `a glow ends in a hard edge the snap made`, `a glow is cut into rings`, `rings round lamp K`: ramps for the light (`light.md` §14), or `soft: true` at intensity .3–.5. Also `lights.dither` .02 at most and a lamp body at emissive 90–130 (one of the plan: 130 at most) |
| `own-shadow` | daylight frames: a named region whose shape casts lies 50 % at most in the key's cast shadow (the `shadow` view); `expect: 'shade'` is not judged |
| `reads-at-1x` | every row of the page's `boxes()` stands off what is behind it, part by part, and in a recording is no `FAINT MOVER` (§7). Without its row the item stays `open`: return one for every person, animal and named prop, the hand-built too, under the name the plan gives it |
| `cadence` | `record.mjs`: every held step the same whole number of frames |
| `event` | `record.mjs`, a loop or a film: the change of a 160 × 90 grey copy every 0.1 s peaks at 3 × its median or more, and by 0.2 grey levels: less is `faint`, make it larger. Record the whole loop. It names the second, what answered within half a second and when the picture rests. A work meant to be still: `--tick event --na "the brief asks for stillness"` |
| `opening-view` | no named region cut by the first view (under half of it shows) or starting under 15 % of a view past its edge, to a side, above or below; the hero's box whole in it |
| `walks-through` | `main.js` run in Node, one direction held for 1800 ticks: no stop of 6 ticks or more short of the world's end, never cut by the frame |
| `view-drawn`, `limb-split`, `whole-px` | a character: the page's figure rows (`characters.md` §19) |

### 1.1 Not seen

What the measures above pass without having looked: the sheet and a 4× crop are the check for each.

- **Light.** `lamp-ramps` knows only lamps the page's `lights()` or the plan names, and passes a pool in a few WIDE bands of its
  surface's own hue. Where the `light` view clips (light 2+), `light range` is a least value (`CAUTION`)
  and `two-values` may leave a mass out (`NOT READ`): lower the light, then they are read. `headroom` passes a pale thing under
  1 % of the frame. No row reads the light of the whole frame.
- **Cast shadow.** `own-shadow` reads how much of a region lies in shadow, not the shadow's shape. No check reads
  `r.casterLayers.left`: a play plane split over layers without `casters` loses its long shadows in silence. Nothing measures
  where a shaft bar lands.
- **Figures.** A strip of skin under a cap reads as a face to the round. `faceSep` reads VALUE: a face that differs from its
  hair in hue alone is reported under a coloured key. Body and legs spans are printed, never judged.
- **Movers** (§7). One px that shows 2 px of travel passes its whole box: a tail tip or a blink can carry a body whose breath is
  1 px. A few px in the pass line's count is one small part: give the mover a tighter box. With a moving camera nothing is
  measured, and a mover of `plan.json` passes on any change.
- **Copies.** `objects %` finds px-for-px copies: not one at another size, mirrored, or alike in part. `repetition %`
  finds one outline at other sizes only where whole masses show a clean skyline. A picture with soft edges (a photo, an
  upscaled frame) is not judged reliably.
- **Turned parts** (`motion.md` §2): the stair of a turned edge, pieces under 4 px, a ridged face that is one tone where its
  ridges run along the key.
- **`lone-px`**: a starfield can hold the item open. **`ground-face`** repeats the plan's line; a tick ends it whatever the face
  looks like. **Light that changes**: `PULSE` and `LARGE STEP` count changed px and say nothing of what changed.
- **The starter** (no `--kind`): `sky-built` cannot pass (it has no sky layer).

## 2. Style metrics: look.mjs

```sh
node $S/scripts/shot.mjs index.html --out shots/final/a.png --view final,depth  # depth lets look find the near frame
node $S/scripts/look.mjs shots/final/a.png --ref ref/closest.png
node $S/scripts/look.mjs shots/final/a.png --ref ref/a.png,ref/b.png --maps shots/final/maps
```

Measure engine captures at internal resolution (`--scale 1`). Luma L is Rec.709 luma of sRGB bytes, 0–1.

| metric | what it measures | generic band | `--dark` band | `--calm` band | when it fails, look at |
|---|---|---|---|---|---|
| `specks` | px with no equal 8-neighbour whose eight neighbours are one colour | ≤ 0.15 % | ≤ 0.15 % | ≤ 0.15 % | `--maps` red px: light occlusion fans, stray px. Stars, sparks and glints are deliberate 1 px marks (`style.md` §3) and count here. The round's `lone-px` item holds the same two limits |
| `ditherField` | centres of a full 3×3 checker | ≤ 0.25 % | ≤ 0.25 % | ≤ 0.25 % | `--maps` orange px: a stippled area (a wide dither); a seam one or two rows thick has none. Under it look prints the share of all px with no equal 4-neighbour, not judged (dim blue on the map) |
| `flat` | share of 9×9 windows with L range < .04 (non-dark) | ≤ 22 % | ≤ 22 % | ≤ 50 % | big untextured areas, a light pool resolved to one tone |
| `contrast` | median 9×9 L range | ≥ .11 | ≥ .06 | ≥ .05 | flat albedo, too much fill light |
| `largestFlat` | largest one-colour region (non-dark) | ≤ 2.5 % | ≤ 2.5 % | ≤ 2.5 % | `--maps` yellow: a wall or sky band with no variation |
| `planeDark` / `planeMid` / `planeLight` | share of L < .135 / .135–.36 / ≥ .36 | dark ≤ 40 %, others info | info | dark ≤ 40 %, others info | value planes against the reference's |
| `black` | L < .045 | info | 5–30 % | info | crushed blacks (lift to the palette's ink) |
| `hueEntropy` | hue spread, 10° bins | ≥ 1.5 bits | ≥ 1.5 bits | ≥ 1.5 bits | one-hue mush, or a rainbow |
| `dead8` | 8×8 blocks with L range < .02 and mean < .135 | ≤ 15 % | ≤ 35 % | ≤ 30 % | featureless dark (a dark scene needs ink < room black < strands) |
| `frameVsScene` | near frame median L − scene median L | ≤ +.02 | ≤ +.02 | ≤ +.02 | ink in front that reads as pale bars; a pale veil may (a subject row) |
| `hot` | L > .75 and S > .5 | ≤ .5 % | ≤ 1 % | ≤ .5 % | saturated highlights; only small emitters may be hot |
| `palette` | distinct colours | ≤ 256 | ≤ 256 | ≤ 256 | a missing palette snap |
| `lumP50`, `satP50` | median luma and HSV saturation | info | info | info | overall key and colour against the reference |
| `calmSteps` | value steps the flat (calm) areas hold: colours with ≥ 2 % of the flat px | info | info | ≥ 3 | one flat fill over a big calm area; give it 2–4 large steps with narrow seams (`scenes.md` §8.21) |

How the bands work:
- **Without `--ref`:** generic pixel-style bands, as in the table. Add `--dark` for night and cave scenes, `--calm`
  for frames with big calm areas on purpose (open sky, water, a plain wall over half the frame); `--calm` keeps
  `largestFlat` at 2.5 %, since a calm area is steps, not one fill.
- **Style rows and subject rows.** Five metrics follow the SUBJECT, not the style: `planeDark`, `black`,
  `hueEntropy`, `hot`, `frameVsScene`. Outside a generic band such a row prints `NOTE (generic; a subject metric: not counted)` and
  does not fail the run; against `--ref` it is judged like every other row. The other rows are style rules and
  FAIL. The last line counts both.
- **With `--ref`:** each band is the range of the reference set, widened by 15 % and a little fixed slack, on the side where failing is possible.
  `specks`, `ditherField`, `largestFlat`, `calmSteps` and `palette` always use the generic band (§10). Diverse references make bands so wide
  that almost anything passes: judge against the closest one alone too.
- **Declared framing ink:** `--frame x,y,w,h` or `--frame near` leaves a framing band out of `dead8` and `flat`, so the numbers
  show the dead areas inside the scene. The frame itself still needs shape and a rim (`scenes.md` §8.10).
- **Where the largest flat region is:** its box and colour are printed under the row; `--maps` outlines it. Past 2.5 % of the
  frame (or 1.2 × the anchor's) a round of a scene prints `WARNING: FLAT REGION`: the `plain` lever's gap.

A blockout fails the flat band by design: check bands after light and detail. A finished scene can fail a band its subject
causes: keep calm zones calm and explain the gap.

## 3. Palette fit

**Your own frame**: `tone.mjs report main.js` names each paint that changes hue at the snap and the widest flat step in a glow;
`tone.mjs fit` makes a palette from the lit loop (`light.md` §14). **A reference**: snap it to your palette before painting
with it. If it cannot survive your palette, neither will your frame:

```sh
cat > checks/palette.json <<'EOF'
{ "steps": [
  { "goto": "index.html" },
  { "waitFor": "window.__px && __px.ready", "timeout": 20000 },
  { "evalToFile": { "expr": "import('./engine/pixelcore.js').then((m) => JSON.stringify(m.getPalette('starter').map((c) => '#' + c.toString(16).padStart(6, '0'))))", "out": "checks/pal.json" } }
] }
EOF
node $S/scripts/harness.mjs run checks/palette.json
node $S/scripts/refkit.mjs quantize ref/a.png checks/ref_snapped.png --palette checks/pal.json
node $S/scripts/refkit.mjs compare ref/a.png checks/ref_snapped.png --diff checks/snap_diff.png
```

Replace `starter` with your registered palette name. Read `mean dE` from `quantize`; Oklab ΔE × 100, where about 2 is
just noticeable. Then LOOK at `snap_diff.png`: a palette with no near-black lifts the darks and greys the blues while
`compare` still scores about 80, so do not trust the score here.

## 4. Rigid background light: rigid.mjs

The rule: behind the play plane, every light, haze, fog, sky and dither term is a function of the pixel's own layer
position. A background layer may only translate when the camera moves. It must never re-form, and it must still look
lit: a fix that makes it dead is the wrong fix.

```sh
node $S/scripts/rigid.mjs index.html --out shots/rigid/r.png  # scrolling scenes: pans 8 and 64 px
node $S/scripts/rigid.mjs index.html --moves "8;160" --axis x  # add a long pan
node $S/scripts/rigid.mjs index.html --still  # + a still camera 15 ticks apart
node $S/scripts/rigid.mjs index.html --fixed --out shots/rigid/f.png  # locked camera: report only, exit 0
node $S/scripts/rigid.mjs index.html --nofx  # weather drawn with r.fx left out
node $S/scripts/rigid.mjs index.html --noair  # only fx marked as air left out (below)
node $S/scripts/rigid.mjs --selftest  # proves the check catches a known-bad mode
```

- **Pass:**
  - light re-formed ≤ 0.30 % of each background layer's px per move (`--max-light`);
  - anything changed ≤ 7 % (`--max-total`; bloom and animation count here);
  - content OFF ITS LAYER ≤ 0.1 %, at least 24 px (`--max-off`): a body at another parallax (`object`) or one that stays on
    the screen (`screen`): a kit on a plane drawn without the camera (`life.draw(batch, 0, r.camera)`), a mover placed in world
    px on a far layer. It fails however small. A px belongs to the plane its depth is nearest to: keep a layer's art within .02
    of its plane, and what moves before it within .02 on the near side;
  - with `--still`, light changed ≤ 1 %.
- **No background, no verdict.** `rigid: NO BACKGROUND - …` exits 0 and is no pass: run it at a camera that shows the
  background (`--cam x,y`).
- **Heat maps** (`--out`): red = light re-formed, blue = bloom, magenta = scene.
- **Locked-camera work** (stills, films, loops): camera rigidity does not apply. Use `--fixed`: no camera moves, and
  it reports what changes behind the play plane over 15 ticks. Without it, per-frame fx air beams over a background
  layer fail: fine for a locked camera, wrong for a scroller.
- **Intentional moving fx (rain, snow, grit, drifting fog banks, sparks) are not background light, and must not
  fail the check.** Without a switch, `rigid` counts every `r.fx` primitive over a background layer as light that
  re-formed (screen-anchored rain fails). Two switches:
  - `--nofx` adds `?nofx=1`: the app drops every `r.fx` primitive and sets `app.fx = false`. Draw any other per-frame
    weather behind the play plane only `if (app.fx)`. It also drops glows, streaks
    and blinking far windows drawn with `r.fx`, so those go unchecked.
  - `--noair` (narrower, preferred) adds `?noair=1`: draw weather and moving volumes under
    `r.fx.style({ air: true })` and every app drops just those, the beams of lamps (`scatter`) and lenses. Glows,
    streaks and layer-anchored blinking stay in the check (`life.md` §3, `scenes.md` §8.19).
- **The kits and the check** (`life.md`): the sheets of `falling` and the rows of `lying` (`createMarks`) are air PLACED AT A
  PARALLAX. By default `rigid` counts every air mark as light and says what it found. `--air-planes` exempts SMALL
  marks that slide at their plane's rate; never a veil (soft or large air: over 4 px both ways) and never air that
  stays on the same screen px. It passes snow, but not rain on several sheets in front of one layer: there use
  `--noair`. So a perspective plane keeps `near` > `far` (never flatten it to pass), or runs
  `rigid: true` (its marks are then objects in the albedo). Kits on a `plane` and the movers are objects too. Under
  `--noair` a plane's baked plate must hold the picture alone. Lamp spill (`env.areas`), `env.rim` and `fog.layers`
  are in the check as they are; a lamp that kindles DURING a move shows as changed px: run the check with the lamps
  in a steady state.
- **A background volume passes as it is** when its parallax and its shape are anchored to its own layer (`fx.veil`
  at the layer's parallax, `scenes.md` §8.18): 0.00 % on the mid layer, 7.0 % with its noise on the play plane.
- **What breaks rigidity:**
  - screen-space noise or haze;
  - glows drawn per frame over far layers in screen px (draw them at `liveFromLayer`, `scenes.md` §8.19);
  - fx beams in a scrolling scene;
  - animated noise in fog;
  - a background layer with parallax exactly 1. It joins the play plane's scroll class whatever its z.
- **Bloom** of play-plane lamps sliding over a dark background counts in `--max-total` ("changed"), not in "light".
  If it fails there, lower `bloom.intensity` or `radius` near the background (`light.md` §5).

## 5. Zero console and GL errors

```sh
node $S/scripts/shot.mjs index.html --out shots/boot.png --t 0 --strict
```

- `shot.mjs` prints `shot: 0 console errors, 0 exceptions, 0 failed requests, 0 GL errors` on every run; with
  `--strict` the line ends ` — --strict: OK` (exit 0) or ` — --strict: FAIL` (exit 3, on any count above zero).
- `harness.mjs` takes a command first (`shot`, `run`, `probe`); its `--strict` fails on `console.error`, uncaught
  exceptions, failed requests and GL errors (exit 3).
- `record.mjs` exits 3 when the page threw.
- **GL errors** are the lines Chrome logs for the page's WebGL context (`WebGL: INVALID_…`), so neither script
  needs a debug flag. The renderer option `debugGL` (`rendererOptions: { debugGL: true }`) calls `gl.getError()`
  after every pass, which is slow; turn it on to NAME the pass: `__px.stats().glErrors` and `passesOff` (a pass
  that failed to build falls back to a neutral texture, so the frame looks "almost right" while light is missing).
- Check every size and format you ship: `new-project --size` presets, `?q=low|med|high`, and each scene or room.
  Check the single-file build too (`build-single.mjs`, opened over `file://` or served).

## 6. Determinism and loop seams

- **Same input, same frame.** Seeded rng only, never `Math.random`. Count time in ticks, never wall-clock time.
  ```sh
  node $S/scripts/shot.mjs index.html --out shots/det/a.png --t 2.5
  node $S/scripts/shot.mjs index.html --out shots/det/b.png --t 2.5
  cmp shots/det/a.png shots/det/b.png && echo deterministic
  node $S/scripts/record.mjs index.html --out clips/c.mp4 --seconds 4 --twice  # fresh page each pass, every frame compared
  ```
  `--twice FAILED` (exit 1) names the first frames that differ.
- **Loop seam:** `--t 0` and `--t T` must be byte-identical. `record --motion` renders the frame at t = T once
  more and compares it with the first. `SEAM OK`: byte-identical, and the step into it is like the others. `SEAM
  FAIL`: they differ, or that step is a `JUMP` (something leaps back at the loop point). Only `--check` makes a FAIL
  exit 1. `SEAM not judged`: they differ, but the clip is no whole number of the page's loops (`state().loop`) and has no `--check`. `SEAM not compared`:
  step mode cannot return to the start; its numbers are no verdict.

  Common breaks:
  - a loop length the scene does not state in `inspect().loop`: the light then keeps its own periods (breath 4.2 s, sway 24 s);
  - `createParticles`, springs or chains outside a `createStitch` (`life.md` §4);
  - `windAt`, which is not periodic (use `loopWind`);
  - a fractional cycle count;
  - a one-time event keyed to the loop's start, or a stepped flicker whose step lands on the seam (`scenes.md` §8.29).

## 7. Motion and boil

```sh
node $S/scripts/record.mjs index.html --out clips/rest.mp4 --seconds 4 --motion  # writes clips/rest.mp4.motion.png
```

**The change per frame.** Every `--motion`, `--check` and `--game` run prints the px that change at a frame step
(mean, median, 95th percentile, max), the five largest steps with frame and time, and writes the whole series to
the facts file (`motion.change.counts`: entry i is frame i → i + 1). Then one line on its rhythm:

| line | means | do |
|---|---|---|
| `comb: no beat` | no step stands out at a steady spacing | nothing |
| `comb: a beat every N frames …` | a part that moves in held steps | nothing; `CADENCE` judges its holds |
| `PULSE - a beat every N frames …` | a comb whose beats each change 8 % of the frame or more: a light or a palette that changes in held stops | spread each stop (`light.md` §17) or make the stops smaller |
| `LARGE STEP - frame N …` | one frame over 8 % of the frame and 6 × the median step | look at it: `--strip N` |
| `JUMP - 96x60 px at x,y (t …)` | a place that takes another tone in one frame and keeps it, though all is calm round it: a lamp that switches, or a thing that pops in or out | on purpose? Else fade it over 6–10 frames, or let it come from behind something |

`--strip [frame]` writes `<out>.strip.png`: six CONSECUTIVE frames at 1:1 round that frame, or round the largest
step, each labelled with the px that changed against the frame before. `CADENCE nothing to judge` means it was
checked and no part moves in held steps; `CADENCE in the GIF` (a GIF at a rate with uneven delays, 30 fps) says
whether every hold lasts a whole number of hundredths there.

`record.mjs --game` is the same for a PLAYED clip or a pan: no SEAM verdict (`--no-seam` alone drops just that), and
the camera is taken out: each tile is compared at its own plane's shift (the page's `state().cam` per frame, else
estimated from the frames, and it says so), so the map shows what moved in the world, not a solid field.

The motion map is the frame dimmed, the change counts as heat. A boiling wall is a solid hot area, flicker hot
palette-band edges, noise scattered hot px.
- **At rest, with lamps lit and nothing meant to move:** ≤ ~0.4 % of the frame should change per frame.
- **What `record.mjs` judges** (`--motion`, `--check`): the cadence of held steps (`CADENCE OK`, a CADENCE WARNING
  with the uneven holds and the even step counts, or a note), a `FAINT MOVER` and, on a character crop, marks that
  change silhouette. A `FAINT MOVER` is a row of `boxes()` that stays in place and shows no change 2 px across: a 1 px breath of
  a shaded body, a shade that shifts inside a still outline. A pass names what carried it (`N of its M changed px show it, first
  at x,y`). Only a row of `boxes()` has its travel measured (a mover of `plan.json` passes on any change, a row that never changes is taken for a
  still thing): with no row record prints `record: movers UNVERIFIED - …`, which is not a
  pass. A row marked `kind: 'prop'` (`'light'`, `'fx'`, `'far'`) is no figure.
  No line judges flicker or boil in a recording: that is this map, by eye, and the round's `motion by area` row. The `blinks` line counts px
  that go to another colour for ONE frame and back: the same px three times or more is a boil, or a thin line that passes there
  again and again (a wave's crest, a sail, a leg): look at its frames before you change a colour. The lines under it name the crop
  that holds most of them, the frames where most blink, and the command that shows one frame between its neighbours at 8×. All
  of them at once: `record.mjs … --frames <dir>`, then `refkit.mjs blink <dir> --out tiles.png` (a loop: `--loop`).
- **Fix:** flicker the flame's own pixels, not its cast light: a ±10 % smooth flicker on one lamp triples the px
  that change (keep the cast light within ±5 %; stepped flicker in a loop with `stepFlicker`, `scenes.md` §8.12,
  §8.29). Never let fog, haze or a DAPPLE cookie drift in a lit scene
  (it morphs: every px re-snaps). The moving key of a day scene is cloud shadow (`sun.cookie.kind: 'cloud'`): flat
  masses that translate by whole px, so only their edges change (`light.md` §4).
- **A moving mass is not boil.** Sliding rows of a sea, crest marks and cloud shadow change px every frame on purpose:
  on the map boil is a solid hot area, a moving mass is hot edges.

### 7.1 Measure a px

Do not judge a colour by eye. `--probe 120,88` (on `shot.mjs`, and on `preview.mjs` with no browser) prints one px from paint to
screen: albedo → light → before the snap → palette entry, with the SNAP MARGIN: how far the colour must move before another
entry shows (under 1 dE it blinks when the light breathes); and why it is dark: what holds the key back there, a cast shadow,
a depth shadow (anything nearer up-light of it, whatever its occ), contact. `--probe x,y,w,h` reads a rect. `shot.mjs --swatch far` lists what
the paints of a plane (its 24 largest) show there and which of them the snap makes one. Against a picture: `refkit.mjs compare ref.png shot.png`
with `--cells 16x9` (worst cells first), `--boxes <file>` (places you name), `--beside both.png` (target | yours, those boxes drawn in)
or `--diff diff.png` (target | yours | where they differ). The way back, from a colour to its paint: `tone.mjs` (`light.md` §23).

## 8. Frame time

`shot.mjs index.html --perf` is the short way: ms per frame, and where the script time went, the five dearest kits, the
renderer, your own code (`painted: 6.1 ms (110 parts)`; give a kit a `name` to see it alone). Per light pass, or with steps of your own:

```sh
cat > checks/perf.json <<'EOF'
{ "steps": [
  { "goto": "index.html" },
  { "waitFor": "window.__px && __px.ready", "timeout": 20000 },
  { "perf": { "seconds": 4 } },
  { "eval": "__px.renderer.bench({ frames: 60 })" }
] }
EOF
node $S/scripts/harness.mjs run checks/perf.json --uncapped --strict
```

- **`perf`** prints ms per frame (avg, p50, p95, p99, max), frames over 20 / 34 ms, long tasks, heap MB and the
  renderer stats. Without `--uncapped` every frame reads ≈ 16.7 ms.
- **`bench`** gives GPU ms per light pass by subtraction. Bounce (gi) dominates: about three quarters of a plain
  scene's GPU time, 80–88 % in a large game. The cost follows the px count: measure your own frame size.
- **Budget.** 60 Hz leaves 16.7 ms. Keep p95 ≤ ~8 ms on the development machine so a machine 2–4× slower still
  holds 60. Check `?q=low` and `?q=med` too. `?q=auto` lets the governor step tiers down after about 4 s of slow
  windows.
- **Per-frame allocation:** steady growth of `heap.usedMB` across a long `perf` run is per-frame garbage.
- `__px.stats().passMs` is CPU submit time per pass, not GPU cost. Use `bench` for the GPU.
- **Gamepad, headless.** A `{"pad": {"buttons": [0], "axes": [1, 0, 0, 0]}}` step plugs in a virtual standard-mapping
  pad (buttons: 0 A, 1 B, 2 X, 3 Y, 9 start, 12–15 d-pad; axes `[lx, ly, rx, ry]`) until `{"pad": null}`. Hold a button
  across a `wait` step, then `eval` the state the press should change, as with a key.

## 9. Load time, memory, size

```json
{ "eval": "({ readyMs: Math.round(performance.now()), heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null, gpuMB: Math.round(__px.stats().gpuBytes / 1e6), glErrors: __px.stats().glErrors })" }
```

**The starter, for scale** (the step above and `build-single` print yours): ready in a few hundred ms, JS heap about
20–25 MB, GPU textures about 60–70 MB, a single-file build of about 4.6 MB
(`build-single.mjs index.html --out dist/game.html`; it warns above 8 MB with `--budget`).

**Budgets** for something shareable (load, memory, file, audio) and how to keep them: `formats.md` §10. A huge scrolling world
needs smaller layers, or splitting into scenes.

- After each scene change, re-measure `heapMB` and `gpuMB`. They must return to the same level, not climb.
- Audio: `__px.app.audio.stats()` should show `failed 0` and, for shipped files, an empty `missing` list (`sound.md`).

## 10. Measurement traps

- **Generated references are not pixel-exact.** Gallery renders hold ~2000 colours from bloom and dither: palette
  size and isolated px compare only roughly, so those metrics use generic bands.
- **Light painted into albedo matches statistics and breaks everything else:** in the `albedo` and `light` views,
  lighting a lamp must visibly change the frame.
- **Pass on the wrong build.** Judge the URL, port and folder you mean: the scripts refuse a relative URL when the
  port serves another folder (override: an absolute URL or `PX_ANY_ROOT=1`).
- **Scripts that hang:** set `PX_TIMEOUT=<s>` for any script, and `rigid.mjs --timeout`.

## 11. One operator, one region, one motion at a time

A look that is tuned as one blend cannot be debugged. Each operator has a view or a patch that shows it alone; use
them on the test strip (`references/primitives.md`, The test strip) and whenever a round names a light fault.

| to see | run | it must show | a metric proves little until |
|---|---|---|---|
| the forms | `shot.mjs index.html --out shots/n.png --view normal,depth` | every large mass reads without colour; relief inside surfaces; distinct depth bands | you have seen it go flat with the form removed |
| the material bytes | `--view albedo,material,occluder,emissive` | flat mid-tone albedo with no painted light; each response its own id; back walls not occluders; few emissive px | — |
| the key alone | `--view sun,shadow`, or `--vary 'key={"ambient":{"near":[0,0,0],"far":[0,0,0]},"lights":{"k":0}}'` | a lit side and a shade side on every mass; every standing thing throws a shadow the same way | the key's azimuth moved and the shadows followed |
| the fill alone | `--vary 'fill={"sun":{"intensity":0}}'` | shade that holds one readable step, near darker than far | — |
| lamps and bounce | `--view light,lightstops,gi` | every pool lands on a surface and falls off in even steps, not hard bands (a light with no fixture is `soft: true`); no emitter without a pool | a lamp moved and its pool followed |
| contact and crevice | `--view occlusion` | feet, joints, recesses and the plane behind a nearer one are anchored | `bakeOcclusion` removed and the frame floated |
| the air | `--view fog,haze,shafts` | `fog`: each plane its own haze share; `haze` and `shafts`: beams and area glow between planes (black when the scene has neither); no haze on the play plane's darks unless meant | — |
| bloom and the snap | `--view bloom`, `--view prelut` against `final`; `round.mjs` names the areas (look item `lamp-ramps`) | glow only round real emitters; no rings or hue jumps at the snap | — |
| a reflection | `--view material` (where `reflect` > 0) and `final` at 4× | what stands across the line, flipped, in the surface's own ramp; lights as streaks | the thing above moved or changed and the reflection did |
| one region's material | `refkit.mjs regions <render> [ref] --plan plan.json --sheet shots/regions.png` | the 4× crop reads as its material to someone who does not know the brief | — |
| stamps | `refkit.mjs objects <render>` (px-for-px copies, best on the albedo view); `objectSpread` on a set | no two whole things alike | a deliberate copy was flagged |
| one motion | `shot.mjs index.html --out shots/cycle.png --at a=0 --at b=8 --at c=16 --at d=24 --box <name>` | the extremes differ; whole px; no frame that is a blend which never existed (`shots/cycle_box-<name>.png`: the figure's crops, when it is small in the frame) | — |
| the rigid rule | `rigid.mjs index.html` | PASS with its default camera moves | a screen-anchored term was added and it failed |

Prove a metric responds to its knob before tuning against it: change the knob, re-run, and see the number move the
right way. A PASS means "not obviously off", never "matches".