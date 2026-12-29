# Gallery: what each frame teaches, and how to use one as an anchor

**Read this when:** you want a style anchor for one property (planes through haze, pools on big surfaces, form held
in shade, many small emitters), you need the name `round.mjs --anchor` or `--key` takes, or you want to see what the
renderer reaches. **An anchor is optional.** With the user's picture, that picture is the target; with words alone the
plan and the frame spec are (`references/translate.md`). None of these frames is where a new work starts.

`assets/gallery/` holds four kinds of image. Keep them apart: they prove different things.

| folder | kind | what it proves |
|---|---|---|
| `source/` | **engine render** — real frames of an earlier side-view game built on this engine (deferred light, frozen shafts, bloom, palette snap), captured at the native 640×360, HUD off, every px one art pixel | the quality bar of the renderer: value planes, light pools, haze, dither, silhouettes |
| `made-with-engine/` | **made with the engine by an agent** — five works, each from one sentence, by an agent that had this skill and nothing else (§4) | what a fresh project reaches in one to two hours, and where it falls short |
| `kits/` | **the kits at work** — one sheet a look (weather, fire, water, matter, light, flashes, hits, beings, cloth, clouds, places, letters), drawn by the engine | which call makes the look you want; no picture to copy |
| `generated/` | **generated with an image model** (`google/nano-banana-2.1/edit`) using engine renders as style-only inputs, then snapped to their own art-pixel grid | the style's range on subjects far from the engine renders; pictures, NOT engine output: no light was computed |

**No single example is the default.** The subject, palette, layout and mood come from the user's prompt and
references; the gallery shows how the style handles light, value and pixels across very different briefs. Use an
image for the property named in its "teaches" line, never for its subject (`style.md` §13: what not to reach for).

Paths are relative to the skill folder. `@2x` / `@3x` / `@4x` files are nearest-neighbour enlargements of the 1× file
and nothing else.

## Contents
1. [Index](#1-index)
2. [Pick by need](#2-pick-by-need)
3. [Engine renders (`source/`)](#3-engine-renders-source)
4. [Made with the engine by an agent (`made-with-engine/`)](#4-made-with-the-engine-by-an-agent-made-with-engine)
5. [Generated with an image model (`generated/`)](#5-generated-with-an-image-model-generated)
6. [Reproducing the generated images](#6-reproducing-the-generated-images)
7. [What the frames share, and what changes](#7-what-the-frames-share-and-what-changes)
8. [A brief none of these frames answers](#8-a-brief-none-of-these-frames-answers)

## 1. Index

| file (under `assets/gallery/`) | kind | size, aspect | teaches |
|---|---|---|---|
| `source/daylight-fog-layers.png` (+`@2x`) | engine render | 640×360, 16:9 | atmospheric perspective: each plane one flat step paler |
| `source/vertical-shaft-light-column.png` (+`@2x`) | engine render | 640×360 | a vertical composition and a rigid light column in a 16:9 frame |
| `source/warm-interior-lamplight.png` (+`@2x`) | engine render | 640×360 | light does the value work on flat mid-tone albedo |
| `source/cave-village-warm-windows.png` (+`@2x`) | engine render | 640×360 | many small emitters reading against a cool field |
| `source/cave-haze-hanging-lantern.png` (+`@2x`) | engine render | 640×360 | one warm emitter lighting its surroundings in a cool scene |
| `source/dark-cave-single-warm-light.png` (+`@2x`) | engine render | 640×360 | darkness with a pool, black-on-black form kept |
| `source/arena-creature-emitter.png` (+`@2x`) | engine render | 640×360 | one large lit actor with a strong emitter lighting the floor |
| `source/creature-closeup.png` (+`@4x`) | engine render (crop) | 240×180, 4:3 | a procedurally drawn creature at true pixel scale |
| `source/render-passes-sheet.png` | engine render (debug views) | 1936×754 sheet | albedo / normal / depth / emissive / light / final of one frame |
| `source/ui-menu-over-scene.png` (+`@2x`) | engine render | 640×360 | UI in the world's pixel font and pixel size |
| `made-with-engine/night-train.png` (+`@2x`) | made with the engine by an agent | 640×360; 10 s loop | six planes in snow; one lamp's beam in the air; stone laid block by block |
| `made-with-engine/smith-at-the-anvil.png` (+`@2x`) | made with the engine by an agent | 480×270; 8 s loop | a person who fills the frame, lit from two sides; fire against cold daylight |
| `made-with-engine/desert-caravan.png` (+`@2x`) | made with the engine by an agent | 640×360; 12 s loop | a high key: pale ground with coloured shade, lit masses of dust |
| `made-with-engine/pond-from-above.png` (+`@2x`) | made with the engine by an agent | 640×360; a game | a view from above; clear water with planes under it |
| `made-with-engine/title-card.png` (+`@2x`) | made with the engine by an agent | 480×270; 6 s loop | big lettering as lit things; one lamp for the whole picture |
| `generated/rain-neon-night-street.png` (+`@2x`) | generated | 320×178, 16:9 | night street: stepped lamp cone, neon reflections as broken streaks |
| `generated/desert-courtyard-late-sun.png` (+`@2x`) | generated | 320×137, 21:9 | hard late sun, lilac shade, sky in wide bands with dither seams |
| `generated/underwater-station-floodlights.png` (+`@2x`) | generated | 320×178, 16:9 | flat stepped light cones; one warm signal in a cold scene |
| `generated/snowy-dome-interior.png` (+`@2x`) | generated | 320×238, 4:3 | two light colours each lighting their own area |
| `generated/kitchen-dawn-window-light.png` (+`@2x`) | generated | 258×172, 3:2 | window light as flat bright shapes; a bulb glow as two flat rings |
| `generated/hangar-ship-floodlights.png` (+`@2x`) | generated | 320×178, 16:9 | many lights, each lighting its own neighbourhood |
| `generated/storm-lighthouse-poster.png` (+`@2x`) | generated | 178×320, 9:16 | poster format; a lantern lighting the wave beside it |
| `generated/windowsill-still-life.png` (+`@3x`) | generated | 200×200, 1:1 | very large art pixels; hard shadow shapes |
| `generated/inventory-screen-ui.png` (+`@2x`, `-original`) | generated | 320×178 (original 1376×768) | a UI screen: bevelled slots, 1 px borders, emissive item preview |
| `generated/creature-turnaround-sheet.png` (+`@2x`) | generated | 320×178, 16:9 | a model sheet: identical-scale views, selective outline, palette row |
| `generated/autumn-market-dusk.png` (+`@2x`) | generated | 320×178, 16:9 | a busy scene that stays readable |
| `generated/isometric-floating-teahouse.png` (+`@3x`) | generated | 200×200, 1:1 | the style under a 2:1 isometric camera |

## 2. Pick by need

**An anchor is a frame chosen for ONE property, never for its subject.** The user's own picture is always the
target when there is one (`round.mjs --anchor ref/theirs.png`); with words alone the plan and the spec are the target
and a gallery frame may stand beside each look round as a STYLE anchor. The `source/` renders are the quality bar of
the renderer at the one size they were captured at (640×360); they say nothing about what size, aspect or camera
your work should have. `scripts/round.mjs --anchor <name>` takes the name without folder or `.png`
(`--anchor daylight-fog-layers`, `--anchor generated/windowsill-still-life`), sheets the frame beside it at the same
pixel scale every round, and remembers it; `round.mjs --anchors` lists every name with its "teaches" line (read from
§1 here) and every `--key` name below. With no anchor named a round has none: the frame is judged against the spec
and the plan (`--anchor none` forgets a remembered one; `--anchor auto` takes the `source/` render closest in key
and colour, whose numbers are advice). A build that stares at an anchor drifts toward its subject: name in the
spec's BANNED line what you will not take from it.

Three tables pick one: an anchor by the property the frame needs most, a key anchor by mood, a frame by what you need
to see.

| the frame needs most | `--anchor` |
|---|---|
| many planes read through haze; big masses under a key | `daylight-fog-layers` |
| pools of local light on large surfaces, with no rings | `warm-interior-lamplight` |
| form held inside deep shade; one pool in darkness | `dark-cave-single-warm-light` |
| one emitter lighting its surroundings in cool air | `cave-haze-hanging-lantern` |
| many small emitters, each a real light | `cave-village-warm-windows` |
| a tall frame; a column of light | `vertical-shaft-light-column` |
| one large lit figure; a strong emitter low in the frame | `arena-creature-emitter` (detail: `creature-closeup`) |
| a figure or model sheet on a plain ground | none: each view is judged by itself (`--key sheet`) |
| UI over a scene | `ui-menu-over-scene` |

**When the brief's mood differs from the anchor's** (a bright noon exterior against a misty render, a warm cosy room
against a dim hall), the anchor still sets the bar for **structure, density, modelling and light handling**: lit
forms, texture that follows structure, value planes, pools that land on things, framing. Do not chase its key or
saturation. Name a second, **key anchor** for the mood with `round.mjs --key <name>`: it joins the sheet, and its
key rows are printed in a column beside the frame's. Nothing is judged against it: it shows another subject. A
picture of your own as `--key` is the reference for value structure and layout. The `generated/` ones show a key and
a colour mood, never computed light.

**Key anchors** (`--key` names; `round.mjs` reads this table):

| mood the brief sets | `--key` | image | sets | does not set |
|---|---|---|---|---|
| bright daylight outdoors, hard sun, a high key | `bright-day` | `made-with-engine/desert-caravan` | pale lit ground, coloured shade, a sky in wide bands, little black (engine light) | the air between planes: `daylight-fog-layers` |
| a daylight interior, window light plus a lamp | `day-interior` | `generated/kitchen-dawn-window-light` | a bright warm room: window light as flat shapes, a second light colour, mid-dark corners | light handling: `warm-interior-lamplight` |
| night with snow or frost, cool light plus a warm source | `night-snow` | `generated/snowy-dome-interior` | a cool dark key with one warm area, pale snow kept off white | light handling: `cave-haze-hanging-lantern`; snow in the open, a brighter key: `made-with-engine/night-train` |
| a wet night outdoors, coloured lights | `night-wet` | `generated/rain-neon-night-street` | a blue-violet night key, saturated small lights, reflections | light handling: `cave-village-warm-windows` |
| dusk outdoors with many warm lights | `dusk-lights` | `generated/autumn-market-dusk` | a warm-on-cool dusk key, a busy scene that stays readable | light handling: `cave-village-warm-windows` |
| an interior with a fire or a lamp, a cold sky seen through an opening | `dusk-interior` | `made-with-engine/smith-at-the-anvil` | warm pools against cold daylight, deep shade that keeps its form (engine light) | a big wall under one lamp: `warm-interior-lamplight` |
| a UI grid: slots, icons, a preview panel | `ui-grid` | `generated/inventory-screen-ui` | layout, slot fill, icon size against the slot, a quiet panel | colours: take the scene's mood |
| a character or model sheet on a plain backdrop | `sheet` | `generated/creature-turnaround-sheet` | identical-scale views that fill their cells, a quiet backdrop, a scale and palette row | form and pixel handling: look at `creature-closeup`, a lit creature in a scene, never as the sheet's anchor |

A bright or cosy UI: `--anchor ui-menu-over-scene` for how UI sits on a lit scene, `--key` the scene's mood
(`day-interior`, `dusk-lights`, `night-snow`), and a second look at `ui-grid` for slot and icon fill. A dark cave,
lamp-lit or misty brief needs no key anchor: its `source/` anchor already has the key.

- **A character or model sheet:** no scene anchor; each view is judged by itself, and `--key sheet` may join the
  round's sheet (`round.mjs --scene sheet --key sheet`). A scene anchor is for the character in its world
  (`process.md` §9.2).
- **The user's photo** (`--anchor ref/theirs.png`): `round.mjs` sees it is a photo, puts it in the key slot (subject,
  layout, key) and anchors style on the closest engine render (`--style <name>` picks one), so pixel handling is
  judged against the bar, never against the photo (`references.md` §1).
- **An open-air night or dusk** (a big sky, water, strings of small lights): no engine render has that setting.
  Anchor structure on `cave-haze-hanging-lantern` (one emitter lighting its surroundings) or `cave-village-warm-windows`
  (many small emitters), and take the key from `night-wet`, `night-snow` or `dusk-lights`: judge the lights, forms
  and value planes against the anchor, never its dark-plane share.

| you need | look at | for |
|---|---|---|
| big masses as lit forms, material at 2–3 scales | `source/arena-creature-emitter` (the pale rock behind), `source/daylight-fog-layers` (the trunks) | faceted planes the light picks out, tone patches + clumps + small marks, broken silhouettes (`light.md` §12) |
| a big wall lit by lamps | `source/warm-interior-lamplight` | the bricks break each pool into steps: no rings, no blotches (`light.md` §13) |
| texture that follows structure | `source/warm-interior-lamplight` (brick courses), `source/daylight-fog-layers` (planks, trunks) | tone changes by whole blocks, boards and strata, never round blobs (`style.md` §16) |
| big calm areas that still hold something | `source/daylight-fog-layers` (the upper haze), `source/vertical-shaft-light-column` (the haze behind the platforms) | faint silhouettes one step off the haze, few large tones with narrow seams (`scenes.md` §8.21) |
| light seen through openings | `made-with-engine/smith-at-the-anvil` | a painted unlit sky layer at z 1.0; the cold edge it draws on what stands before it |
| a beam in the air, falling snow | `made-with-engine/night-train` | one spot with `scatter`; flakes bright inside the cone, dim outside (`light.md` §2) |
| hard daylight on open ground | `made-with-engine/desert-caravan` | shade with a colour of its own, forms told by their crest lines (`scenes.md` §8.24) |
| a view from above, water one looks into | `made-with-engine/pond-from-above` | the bottom is a plane of its own; what floats throws its shadow on it |
| letters as things in the scene | `made-with-engine/title-card` | strokes as shapes, each facet its own normal, light that falls through them |
| a character or creature | `made-with-engine/smith-at-the-anvil`, `source/creature-closeup`, `generated/creature-turnaround-sheet` | outline only where the silhouette separates, detail that follows height (`characters.md` §1), cloth that hangs with the pose (`characters.md` §0.11) |
| a sky or soft volumes | `generated/storm-lighthouse-poster`, `generated/isometric-floating-teahouse`, `source/vertical-shaft-light-column` | lit cloud undersides, flat stepped clouds, a light column as frozen haze (`scenes.md` §8.9, §8.18) |
| wet ground, reflections | `generated/rain-neon-night-street` | lights reflected as broken vertical streaks (`scenes.md` §8.15) |

## 3. Engine renders (`source/`)

Frames of an earlier game made with this engine. They set the rendering bar. Their content is that game's, not the
style: do not imitate the small cloaked actor (visible small in several frames), the large six-legged machine creature
with a furnace on its back, the two palette families on view (yellow-green daylight haze; blue-green cave with warm
accents), the overgrown girders, hanging cables, glowing mushrooms, root arches and hanging lanterns, the small framed
symbols on walls and doors (an invented script), or the dark red menu frame.

What each teaches stands in §1. What to look for besides:

- `daylight-fog-layers`: near-black hanging shapes in the near corners only, crisp silhouettes, no smooth gradient anywhere.
- `vertical-shaft-light-column`: the column is frozen per-layer haze, rigid while scrolling, no screen overlay; dark side walls hold the eye.
- `warm-interior-lamplight`: candles and a lamp pick out bricks and steps, the rest stays in deep warm shadow; cool slits behind give contrast.
- `cave-village-warm-windows`: the densest frame that still reads: layered arches, a near-black fringe top and bottom.
- `cave-haze-hanging-lantern`: a lit rim on the arches, shafts tied to their layer. This pairing is listed as an anti-default (`style.md`
  §13): study the single emitter, do not repeat the mood.
- `dark-cave-single-warm-light`: darkness, not murk: the lit roots fall off in stepped tones.
- `arena-creature-emitter`: one big lit actor in the centre, even side ledges. Study the light, not the creature.
- `creature-closeup`: a 1 px dark outline only where it separates from the background; smoke as flat blobs.
- `render-passes-sheet`: the albedo is flat mid-tone, the light view carries all the structure, final = albedo × light + emissive +
  haze, snapped to the palette. Yours: `shot.mjs index.html --out shots/v.png --view final,albedo,normal,depth,emissive,light` then
  `refkit.mjs sheet shots/views.png shots/v_albedo.png shots/v_normal.png shots/v_depth.png shots/v_emissive.png
  shots/v_light.png shots/v.png --cols 3 --labels`.
- `ui-menu-over-scene`: key glyphs in the hints; the dark red frame is that game's UI scheme.

## 4. Made with the engine by an agent (`made-with-engine/`)

What the skill makes. Each work is one agent's, who had the sentence quoted here, this skill folder and nothing else, for 60 to
110 minutes. They show the quality to reach, never a layout, a palette or a subject to copy: your brief has its own. All of them
move; a still shows as much as a reader needs. The weaknesses are what a second look found; name yours as plainly.

**`made-with-engine/night-train.png`** — *"A steam train crossing a high stone viaduct at night in a snowstorm, its headlight cutting
through the flakes."*
- Depth: six planes under one haze (`layerStack`), snow falling between them; the camera goes with the train (`loopPan`).
- Stone: `createMasonry` with a normal for each block, snow on every ledge (`capColumn`), contact shade under the corbels.
- Light: one `spot` with `scatter`; lit windows; a palette fitted to the lit loop (`tone.mjs fit`).
- Air: falling marks (`createMarks`) with a look of their own that lights up inside the beam. The train was drawn by hand; `createVehicle` rolls one.
- *Weak:* the steam is one smooth mass and reads as a bank of cloud, and the man with the lantern is lost at 1×.

**`made-with-engine/smith-at-the-anvil.png`** — *"A blacksmith at work: she hammers a glowing blade, sparks fly, the fire breathes."*
- One person carries it: 112 px, on a key loop with a blow that stops dead (today `createBody` with `onTwo()`, `characters.md` §0.11).
- Light: cold daylight from the opening against the fire: a steady lamp for the flames (`tongues()`), a `tube` for the hot blade, a pale edge on her back.
- The blow: sparks in three stages (`staged`, a way of `createMarks`), smoke off the steel (`rise()`, `veil()`), one short gold flash on everything near.
- Materials: brick, copper, leather and wood told apart by their unit (`paintSurface`, `patternOf`, `createMasonry`).
- *Weak:* the leg behind her folds under the apron at a right angle and is hard to read; the tub in the corner is a black block.

**`made-with-engine/desert-caravan.png`** — *"Camels crossing dunes at noon, heat shimmer, and a wall of sandstorm on the horizon."*
- Colour first: every tone was chosen as it must show, `albedoFor` gave the paint.
- Ground: dunes told by their crests, ripples that follow the slope, shade in a violet of its own.
- Animals and riders: `createBody` with `onFour()` and a camel's row, with `onTwo()` and a `drape`, each with its own load and pace.
- Air: `fx.shimmer` over the slopes, a mirage strip, sheets of dust on the front (`fx.veilRect`), a wedge of birds (`createMembers`).
- *Weak:* the lobes of the storm are smooth and closed, so it reads as rock before it reads as dust.

**`made-with-engine/pond-from-above.png`** — *"A little game: you are a frog hopping over lily pads, seen from above, and there are
dragonflies to catch."*
- Planes go down, not back: bottom, shelf, surface, and boughs above; nets of light on the bottom (`fx.caustic`; today `createMedium`, the way `above`).
- Solids that turn: pads, flowers and the frog baked at every heading (`bakeStack`, `createPart`), so the sun lights each from its side.
- Each thing throws its own outline as shade on what lies below it: that is what tells its height.
- Life: carp (`createBody`, `bending()`), sedge and boughs in one wind (`createWarp`).
- *Weak:* every corner is as busy as the middle, so the frog is found by its green alone; the pale dashes on the water read as scratches.

**`made-with-engine/title-card.png`** — *"An animated title card for my game GLASSWING: moths around a lamp."*
- One lamp lights everything: soft points, and two that only `scatter`, in which the moths cut their shadows.
- Letters are things: strokes as shapes (`shapeCurve`), a pane in each cell with its own bevel, and the colour they throw on the cloth.
- Stems, leaves and cloth give to one wind (`createWarp`); the plants behind take the lamp through `env.areas`.
- *Weak:* the lamp stands for the I and the facets break up the strokes, so the word is read at second glance.

## 5. Generated with an image model (`generated/`)

Made with `google/nano-banana-2.1/edit`, with crops of the engine renders as STYLE-ONLY inputs. They show range: night
neon, desert sun, underwater, interiors, a poster, a still life, UI, a character sheet, isometric. They are not engine
output — no light was computed, and their art pixels are coarser (each was snapped to its own grid of ~4.3 output px
per art px, so the native files are ~320 px wide, not 640). Use them for composition, light story and palette ideas,
never as proof of what the renderer does, and never as a default subject. The image-model recipe is in §6.

What each teaches stands in §1. Besides: `desert-courtyard-late-sun` was made at 16:9 and cropped, as 21:9 never held a grid;
`kitchen-dawn-window-light` shows a bulb's glow as two flat rings, not a blur; in `storm-lighthouse-poster` the beams light the rain
inside them and lightning the cloud undersides; `inventory-screen-ui` keeps its `-original` (1376×768), as small text does not survive
a grid snap; `creature-turnaround-sheet` shows the same art at three scales on purpose; `autumn-market-dusk` stays readable because
each warm light has a small patch of its own and the last sun catches only the highest edges.

## 6. Reproducing the generated images

The `generated/` pictures came from an image model given 4× nearest-neighbour crops or whole frames of the engine
renders as STYLE-ONLY inputs, one image per request and a fixed seed, each measured with `refkit.mjs grid` and
reduced to one px per art px (`refkit.mjs downsample`). The recipe, with what fixed a soft first pass:
`references.md` §3.

## 7. What the frames share, and what changes

**Shared by every frame here, and by every work in the style:** the laws of SKILL.md.

**What changes from work to work, and is decided from the brief every time:** the frame's size and aspect; the
camera (side, top-down, three-quarter, a one-point stage); how many planes and what is on them; every silhouette;
every material and its repeating unit; the key's two angles and colour; how dark the darks go; whether there are
outlines; what moves and how. A new work that shares anything from the second list with a gallery frame, without
the brief asking for it, has copied the gallery.

## 8. A brief none of these frames answers

"A field of radio dishes on a dry plateau under a hard noon sun, square." No frame above shows it, and none is
needed: the method is the same as for any input (`references/apart.md`, and `translate.md` §12 for a whole picture). Take
the steps, never a subject.
