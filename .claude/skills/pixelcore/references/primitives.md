# Primitives: what every frame is made of

**Read this when:** you are about to build anything, before the first line of scene code; the thing you need has no
helper named after it; a frame reads flat, stamped, as the wrong material or as stickers on a backdrop; you want to
write a painter or a kit of your own.

**Contents:** [1 The model](#1-the-model) · [2 The six families](#2-the-six-families) ·
[3 Choosing by properties](#3-choosing-by-properties) · [4 Planes](#4-planes) ·
[5 Surfaces: shape, form, material](#5-surfaces-shape-form-material) · [6 Light operators](#6-light-operators) ·
[7 Motion operators](#7-motion-operators) · [8 Composing](#8-composing-one-thing-many-things-far-things) ·
[9 Sizes that scale](#9-sizes-that-scale) · [10 The test strip](#10-the-test-strip) ·
[11 A primitive of your own](#11-a-primitive-of-your-own) · [12 What the engine will not do](#12-what-the-engine-will-not-do)

Paths are relative to the skill folder. Code imports from `./engine/pixelcore.js`; marks, lobes, threads,
media, members, bodies, paths, particles and their ways from files of their own (`./engine/marks.js`, `./engine/marks/lying.js`). The module
headers named here hold every option; this file says which primitive to reach for and why.

## 1. The model

The model (a stack of planes of surfaces; a shape, a form and a material per surface; light and motion operators;
the palette snap) is SKILL.md, What a frame is. What a baked px carries, and who reads it:

| bytes | written by | read by |
|---|---|---|
| albedo `0xRRGGBB`, a whole step of your ramp, UNLIT | the material | every light operator; the palette snap |
| depth byte (z 0 near … 1 far; ± 6 bytes of relief inside a surface) | the plane + the form + the pattern | depth shadow, contact occlusion, haze, parallax, what hides what |
| normal `nx, ny` (2D; 0, 0 faces the viewer) | the form | key, lamps, bounce, rim, gloss |
| occluder byte (0 none · `OCC_CAST` a form that keeps its own light · 255 a slab) | the material (`occ`) | cast shadow, lamp occlusion, shafts |
| emissive byte | the material (`emis`) | bloom, bounce, spills from emitters |
| material id + `ao` byte | the material (`light`), `bakeOcclusion` | receive, gloss, light through, reflection, unlit, occlusion |

Two consequences run through everything below. **Paint material, never light:** a shade side painted into the albedo
is lit a second time by the engine and cannot follow a lamp. **A flat fill has no bytes to light:** with no normal and
no depth step, every operator returns one value, and the mass is a cut-out however good its colour.

## 2. The six families

What each of the six is, what to ask of any thing and its engine side: SKILL.md, The six families. What a frame looks like
without it: no distinct **planes**, one wall of detail; a ruled or repeated **shape**, a stamp; no **form**, shading painted by hand
that fights every lamp; the wrong **material**, a liquid that reads as mud however good its colour; **light** tuned as one blend,
which nobody can debug; no **motion**, a backdrop.

## 3. Choosing by properties

For a face of any kind, the first answer to the guide's first question (`apart.md` §1). Go by what you SEE of it, not by its name.

| the face… | shape | form | material | light |
|---|---|---|---|---|
| is flat and square to the viewer | rect, poly or a mask, edge treated | `formFlat`, or `formBevel` when it has thickness | pattern in px; wear | contact occlusion where it meets what is behind |
| is flat but turned away: its top, bottom or one side is farther | the quad it covers on screen | `formPlane({ pitch, yaw })`; with `horizon` or `vanish` when its lines converge | the same pattern as face-on: it foreshortens by itself | ONE light value per plane: two faces of a fold must differ, and a face seen alone gets ridges, relief or a second surface |
| is round about an axis or a centre | ellipse, profile or poly; flared or waisted: `shapeProfile` | `formRound({ of })`; bent: `formSweep` | wraps, crowding toward the limb, or runs along the axis | gloss if polished; a band of bounce on the shade side |
| is an irregular mass with no ruled edge | `shapeBlob`, `shapeLobes`, or a field | `formRelief` (near) or `formRound` with your own band cuts (far) | clumps (loose: `gap` about 0.06), cells or streaks the size of its lumps | a shade side with real width; contact shade at its foot |
| is built of repeated members (courses, slats, pleats, steps) | the face they cover | `formRidged(base, { profile })` on whatever the base is | the matching pattern (`courses`, `boards`) | each member's drop edge is depth, not a drawn line |
| is cut into angular faces | blob or poly with `chip` edge | `formFacet(base)` | `cells`, sparse | one tone per facet; drops out when small |
| glows | any | flat or round | `emis` > 0, small, top of its ramp | a real light at its place; spill on the planes behind |
| lets light through | any | any | `light: { transl }` | a key behind it, or a spill; it warms lit from the back |
| mirrors what is across a line | the region that shows the reflection | flat, or a plane to a horizon | `light: { reflect, receive < 1, gloss }` | a reflection per plane; a field to move it |
| must keep one exact tone whatever the light (a title, a UI plate, each tone of framing ink) | any | any | `light: { unlit: true }` | none: it ignores key, fill, lamps and its own form |

A thing with two properties takes both rows. When no row fits, §11.

## 4. Planes

A plane is a baked layer with its own depth band, parallax, haze share and value range. `layerStack` makes the
layers, the depth model and one haze step per plane (options: `scenes.md`).

```js
// primitives: planes
const S = setFrame(480, 270);  // any size
const stack = layerStack({ planes: 3, near: 1, sky: true, haze: { color: 0x9aa4b0, to: 0.7 }, quiet: true });
const far = stack.planes[2];  // { name, z, parallax, haze, detail, floor, … }
const farTone = stack.tone(far.name, 0x4a5868);  // a bake colour pulled toward that plane's haze
```

Decide per plane, in this order:

1. **Depth order and count.** Three to five planes behind the play plane read as depth; in front: none, or
   one (`scenes.md` §8.10).
2. **Share of the frame.** Each plane behind the play plane shows 8 % of the frame or more (a sliver reads as a
   line: widen or merge it; in a room: 8 % of its window); the sky and the play plane hold 85 % at most together; what
   stands in front 20 % at most, in two or three tones with a broken edge, each shape of it (one flat bar reads as a cut-out,
   beside a modelled mass too).
3. **Value range.** Each plane farther back: lighter darks, a smaller range (`plane.floor` is the tone its black
   is lifted to). The darkest dark and the lightest light of the frame belong to one plane each.
4. **Detail.** `plane.detail` runs 1 (nearest) to about 0.4 (farthest). Hand it to every material and recipe on that
   plane (§8): far things lose joints and wear and keep two or three flat values and their marked darks.
5. **What crosses planes.** A nearer plane shades the one behind (`bakeOcclusion({ from })` where they touch,
   `bakeCast({ from })` along the key), an emitter spills on the planes behind it (`areasFromEmitters`), haze
   thickens with depth, shafts sit between two planes (`stack.between`).

**Inside the play plane smaller z is nearer**, and the nearer paint wins whatever the order: `Z.FRONT` .30 · `HERO`
.36 · `ACTOR` .38 · `SURFACE` .42 · `PROP` .46 · `WALL` .56. Ground at `Z.SURFACE` is the side view's convention
(props stand ABOVE the slab). A ground seen from above or running to a horizon lies BEHIND what stands on it: a
backdrop at `Z.WALL` with `occ: 0`, the things on it nearer (.44–.53), or they vanish with no warning
(the bake's `stats.hidden` counts them).

**The rigid rule** (SKILL.md, law 5). Behind the play plane every light, haze, shadow and reflection term is a
function of the px's own position in its layer, never of the screen. Movers there are placed in the plane's own px
(`plane: stack.planes[i]` on a kit); `rigid.mjs` checks it.

## 5. Surfaces: shape, form, material

One call paints any surface on any plane; `references/surfaces.md` has every source, kind and option.

```js
// primitives: one surface
const pb = new PixelBuf(S.w, S.h);  // in a project: ctx.layers.<name> inside a bake stage
const LOAM = rampFrom([0x1c140e, 0x6a5238, 0xc8b088], 7);
const face = shapeEdge(shapePoly([S.fx(0.2), S.fy(0.7), S.fx(0.6), S.fy(0.7), S.fx(0.52), S.fy(0.4), S.fx(0.28), S.fy(0.4)]),
  { kind: 'wobble', seed: 4 });  // SHAPE: which px, with a broken edge
const slope = formRidged(formPlane({ origin: [S.fx(0.2), S.fy(0.7)], pitch: 50 }), { along: 'u', profile: 'round', period: S.px(14) });
const skin = { ramp: LOAM, body: 3, pattern: patternOf('clumps', { cell: S.px(16), seed: 4 }), wear: 0.15,
  occ: OCC_CAST, light: { gloss: 0.2 } };  // MATERIAL: ramp, pattern in u, v, wear, cast, response
const written = paintSurface(pb, face, slope, skin, { z: 0.5 });  // → px written
```

The three are independent on purpose (here: a furrowed bank, damp enough to catch the light). Swap the form and the
same shape and material stand face-on; swap the material and the same slope is boards, turf or sheet metal; swap the
shape and it is another thing altogether. A painter that fuses them (one function per thing) can only draw that
thing, one way, at one size.

**A building, a room, a vehicle or a machine at a slant** (2:1, any turn) is rows of plan data:
`createSlantView({ turn, slant, x, y }).build(rows, { materials })` gives `.surfaces` for `paintSurfaces` and, last,
`.block(pb)` for the lamps of `env.lights.floor`. It is for large flat faces; a small solid that turns in play is
`bakeStack`. The rows: `ref.mjs api paint/slant`.

## 6. Light operators

Each operator is switched on by bytes a surface wrote or by a block of the light env, and each has a debug view that
shows it alone (`shot.mjs --view <name>`, or `?view=<name>` on the page). Tune one at a time, in this order: a later
one cannot rescue an earlier one that is wrong. Fields and worked settings: `references/light.md`.

| operator | does | switched on by | look at | without it / when wrong |
|---|---|---|---|---|
| key | one directional light that models every normal | `keyLight({ azimuth, elevation, behind })` → `env.sun` | `sun`, `light` | no form anywhere; with a key straight on, every face is equally lit |
| fill | the floor under the key, near and far | `env.ambient { near, far }` | `light` | too high: the key does nothing and the frame is flat; too low: shade is a hole |
| lamps | local lights with falloff in steps, blocked by occluders | `r.addLight({ x, y, radius, color })` per frame, or a lamp kit | `light`, `lightstops` | emissive px that light nothing read as stickers |
| bounce | emitters and lit surfaces light what is near them | `env.gi` (on by default) | `gi` | pools with hard edges and dead shade beside them |
| cast shadow | solids on the play plane block key and lamps | material `occ` (255 or `OCC_CAST`), `env.sun.cast` | `shadow`, `occluder` | things float; a back wall at 255 swallows every lamp in front of it |
| depth shadow | nearer px shade farther px along the key | depth bytes; `sun.shadowLength` (`keyLight` sets it) | `shadow` | lips, ledges and overhangs have no underside |
| contact and crevice | a baked `ao` byte dims fill (and key, less) where forms meet | `bakeOcclusion(pb, { reach })` after painting | `occlusion` | things sit ON the picture, not IN it; joints and feet are unanchored |
| baked cast shadow | what a form throws on what stands behind it along the key, on ANY plane and from a nearer plane onto a farther one; light through an opening | `bakeCast(pb, { dir, from, sweep, to })` after painting | `occlusion`, `light` | far planes whose forms float; openings that let no light through |
| rim | the key on the edge of big masses that face it | `env.rim { plane: true }`; far planes: `bakeRim` | `light` | silhouettes merge into what is behind; as a 1 px stroke it reads as an outline |
| haze | each plane takes a share of the air colour | `layerStack({ haze })` → `env.fog.layers` | `fog` | far planes as dark as near ones: no depth |
| shafts and air glow | light seen in the air between planes | `env.shafts`, `env.areas` | `shafts`, `haze` | light sources with no beam or bloom of air round them |
| spill | an emitter's pool on the planes behind it | `areasFromEmitters(layer)` → `env.areas` | `haze`, `light` | far openings glow as discs that light nothing |
| receive | how much key, bounce and lamp a px takes | material `light.receive` (< 1 takes less; its own tones: `light.ramp`) | `material`, `final` | a coloured lamp multiplies into a coloured surface and gives a third, wrong hue |
| gloss | the light's own colour in flat levels toward its mirror direction | `light.gloss` + a normal | `final` at 4× | polished and wet things read as chalk |
| light through | lit from behind: albedo × light | `light.transl` + `keyLight({ behind: true })` or a spill | `final` | panes, membranes and thin masses read as opaque card |
| reflection | a region shows what is across a line, flipped | `light.reflect` + `bakeReflection` / `createReflection` | `final`, `material` | a reflective surface that shows nothing above it reads as a painted band |
| unlit | albedo is the final tone | `light.unlit` (ink and frame painters: `unlit: true`) | `material` | framing ink and plates drift with every lamp |
| bloom | glow round what is brighter than the threshold | `env.bloom`; emissive bytes | `bloom` | drawn halos; or everything glowing |
| snap | the lit frame goes to the nearest palette colour, dithered in seams | `env.palette`, `grade.dither` | `prelut` against `final` | rings round lamps: the palette lacks the colours light makes (`mixRamps`) |

Rules that hold for every operator. **Behind the play plane each one is baked or a function of the px's own layer
position** (§4). **Each plane mirrors itself:** a far plane bakes its reflection into its own px
(`bakeReflection(L, L, { line })`), and only what stands on the play plane is mirrored per frame. **A lamp is a light,
not a sprite:** every emissive mark has an `addLight` or a spill, and every light has something to land on within its
radius.

## 7. Motion operators

Motion is a function applied to a painted shape. Which one follows from what holds the thing and what moves it (`apart.md` §1); the
operators and their options are in `references/motion.md` §3, the kits in SKILL.md, Pick a kit.

**A solid that turns.** `bakeStack` bakes a volume, `at(x, y, z)` → tone index or -1 (or `height(x, y)`), at every step
of a full turn. Each px has the solid's own normal, so sun and lamps light it as a round body. Take it when turning
shows another side; `createPart` turns a picture in its plane.

```js
// solid: a hull that turns (layer = baked.buffers.play; HULL: 8 tones, dark to light)
const hull = (x, y, z) => { const u = (x - 20) / 20, v = (y - 8) / 8; return v * v < (1 - u * u) * (0.4 + z / 24) ? (z > 12 ? 6 : 4) : -1; };
const ship = life.add(createStackProp({ stack: bakeStack({ w: 40, d: 16, h: 14, ramp: HULL, at: hull }), layer, name: 'play', x: 320, y: 200 }));
ship.turnTo(40);  // a game: each tick; a loop: ship.follow((t) => 360 * t / T), steps: loopAngles(T, { fps, near: 32 })
```

Three laws, with reasons. **Whole px:** a shape moved by a fraction is resampled and shimmers; every operator places
in whole px and warps in whole-px runs. **Held steps:** fields answer `hz` times a second (8 by default), so what they
move changes in steps and never boils. **One source:** everything that gives to air reads the SAME wind field, so the
scene moves as one body; five private sines read as five machines.

## 8. Composing: one thing, many things, far things

**A thing is a list** of `{ shape, form, material }` parts, far to near; `paintSurfaces(pb, list)` paints one.

**Many of a thing is a recipe, never a copy.** A recipe is a function that returns the parts of ONE instance, composed
in the instance's own unit box, so it draws at any place, size, plane and detail, and every instance is its own
variation.

```js
// primitives: many of one kind
const SLATE = rampFrom([0x14161c, 0x505868, 0xb8c0cc], 7);
const post = createRecipe((v, R) => [
  { shape: shapePoly(R.quad(-0.3, 0, 0.3, 0.8)), form: formFlat(), material: R.mat({ ramp: SLATE, body: 3, pattern: patternOf('boards', { along: 'v' }) }) },
  { shape: shapePoly(R.pts([-0.5, 0.8, 0, 1, 0.5, 0.8])), form: formPlane({ origin: R.pt(0, 1), pitch: v.pitch }), material: R.mat({ ramp: SLATE, body: 4 }) },
  R.has('opening', 0.6) && { shape: shapeRect(...R.box(-0.1, 0, 0.1, 0.35)), form: formFlat(), material: { ramp: SLATE, body: 0 }, keep: true },
], { pitch: [20, 55] }, { size: [40, 56] });  // size as at a 360 px short side; scaled with the frame
const places = [0.15, 0.4, 0.62, 0.86].map((f) => ({ x: S.fx(f), y: S.fy(0.9) }));
const row = stampSet(pb, post, places, { seed: 7, z: 0.5, detail: 1 });
const spread = objectSpread(row);  // 0 = two instances read as the same thing
```

- The instance frame `R`: x −0.5 … 0.5 across the foot, y 0 at the foot … 1 at the top. `R.pt`, `R.pts`, `R.quad`,
  `R.box`, `R.len` turn fractions into px; `R.has(name, chance)`, `R.rnd`, `R.pick` are seeded per instance; `R.mat`
  applies that instance's tone step, wear, detail and seed.
- Every recipe varies in `wide`, `tall`, `lean`, `sag`, `wear` and `tone`; your spec adds knobs. **Vary the silhouette
  first, tone last:** two instances with the same outline and different colours are still twins.
- `stampSet` draws each instance alone first, measures its likeness to the ones before it as a WHOLE thing
  (`regionSign`, `signLikeness`; `LIKENESS_TWIN` = 0.88) and re-draws it while it reads as a copy. A mirrored copy
  counts as a copy.

**Far things are fewer, larger marks.** Pass the plane's `detail` (0..1). A part with `lod` above it is left out; a
part under 3 px both ways is left out; below 0.34 hairlines go unless marked `keep` (an opening, an underside), `edge`
treatments stop, patterns drop their joints, and `far` forms replace near ones. The reason: detail that is under 3 px
on screen turns to noise, and noise on a far plane pulls it forward.

**A field that recedes** is a recipe scattered ON a surface, not rows of stamps:

```js
// primitives: a receding field
const back = new PixelBuf(S.w, S.h);  // in a project: the layer of the plane it lies on
const ground = formPlane({ origin: [S.fx(0.5), S.h], horizon: S.fy(0.4), pitch: 60 });
const lump = massRecipe({ ramp: SLATE, edge: 'hard', shade: 0.4 });  // or any recipe of your own
const field = fieldOn(back, ground, shapeRect(0, S.fy(0.5), S.w, S.fy(0.5)), lump, { minDist: S.px(46), bands: 4, minK: 0.2, thin: [0.35, 1], z: 0.7 });
```

`fieldOn` spaces places in the surface's own px (so they crowd toward the horizon and never share rows), cuts drawn
size into clear `bands`, lowers contrast and detail band by band, thins the farthest band (`thin: [far, near]` is the
share of places kept; `minK` the smallest drawn size, as a share of full size), and paints far to near in
painter's order (it paints OVER what the buffer holds: lay the field first, then what stands in front of it).
`massRecipe({ edge: 'soft' | 'hard', shade, lit })` is the general mass such fields are made of: by ramp and options
alone it is vapour, foliage, snow, rubble or rock. Its `shade` is the share of each form that lies in shade, so the
shade side keeps its width at every size.

## 9. Sizes that scale

The engine runs at any internal size and aspect. The unit is `k = shorter side / 360`.

```js
// primitives: scale
const A = createScale(320, 180), B = createScale(270, 480);  // k 0.5 and 0.75
const sizes = [A.px(40), B.px(40), A.len(26), A.count(100), A.fx(0.5)];  // 20, 30, 13, 25, 160
```

| write | as | scales |
|---|---|---|
| a form's size, a radius, a distance, a reach, a pattern cell, a glow width | `S.px(n)`: `n` as at a 360 px short side, whole px, at least 1 | yes |
| a speed, an acceleration, a float length | `S.len(n)` | yes |
| a count spread over the frame | `S.count(n)` | by area |
| a place | `S.fx(f)`, `S.fy(f)`: a share of the frame | by definition |
| a line weight, a dither cell, the smallest legible mark (1–2 px), a tile | a plain whole number | never |
| seconds, Hz, angles, ratios, colours, ramp steps | plain | never |

`const S = setFrame(w, h)` first in a scene module (`createApp` also sets it; a module that builds kits before
either gets the defaults of a 360 px short side, and `setFrame` warns once when it finds that out); a painter can ask `scaleOf(layer)`.
**Only defaults scale:** a number you pass to the engine is px of your own frame, so pass it through `S`. In a plan
(`references/translate.md`) places are fractions of the scene and lengths fractions of the shorter side, so one plan
builds at any size. What does not survive a change of size is the pixel floor: a feature that must read needs its
whole px (an eye 1 px, a joint 1 px, a pattern cell 3 px, a part of a recipe 3 px, a facet or a ridge 3 px). Choose
the frame so the smallest thing that must read reaches its floor; never shrink the thing below it.

## 10. The test strip

Before any content, prove the pipeline on the smallest thing: every later surface inherits what this fixes, and a
fault found here costs one edit instead of a rebuild. In a project made with `new-project.mjs --kind` (a still, a
loop, a film, a game, a UI screen) the strip is the page's first lit frame, read one view at a time; a character
sheet has none.

`node $S/scripts/shot.mjs index.html --out shots/first.png --view final,prelut,albedo,normal,light,occluder`

1. `albedo`: flat mid-tones, whole ramp steps, no shading painted in. `normal`: the forms read in the normals alone.
2. `light`: the key models the masses, and every lamp's pool lands on something and falls off in steps. `prelut`
   against `final`: no rings and no hue jumps (the page's palette holds what the key, each lamp and the two together
   make of the
   plan's materials; a ramp you add brings its own).
3. `occluder`: only what must block light does. After `bakeOcclusion`, `--view occlusion`: feet and joints are
   anchored.
4. A loop, a film or a game: one motion operator on one shape, two seconds recorded: whole px, no pop.
5. The lit frame at 4×: a surface that does not read as its material here will not in the scene.

By hand, with no page: ONE shape of the brief's main material (§5), about a fifth of the short side, one plane
behind it; key only (the form models), fill until the shade side holds one readable step, then one lamp.
`references/framework.md` §2 is a page to paste it into; with no `--kind` the starter scene is the strip
once its `REPLACE ME` content is yours.

## 11. A primitive of your own

When no row of SKILL.md, "Pick a kit", and none of §3 fits (its card opened, not only its name read): **compose** (two forms;
`formRidged`, `formFacet` or `formHeight` over a base; `patternSum`), then **write the function** (a `Pattern` is
`(F, M) => whole step`; a field `fieldOf((x, y, t, out) => …)`; a shape `shapeFn`; a form an object with `at(x, y, F)`), and only
then a painter or a kit. Its contract is what makes it lightable, rigid and size-independent:

1. **It writes every channel:** albedo from a ramp, a depth byte, a normal, an occluder, emission, light props.
   A painter that writes colour alone makes a cut-out.
2. **Its albedo is unlit** and in whole ramp steps. Shading comes from the form (the one exception: an `unlit`
   material, which nothing else will shade).
3. **It is a pure function of px and seed.** No `Math.random`, no time at bake, no camera anywhere.
4. **Its default lengths come from the frame** (`scaleOf(...).px(n)`); line weights stay whole px; an argument is px
   of the caller's frame.
5. **Behind the play plane it is rigid:** it works in the plane's own layer px and changes with time only.
6. **It names no subject** and holds no colour: the caller's ramp, the caller's proportions.
7. **It allocates nothing per frame** if it runs per frame.
8. **It is proven on the test strip** (§10) on two unlike things at two frame sizes before it is used in a scene.

**What you draw anew every frame.** Paint into a `PixelBuf` that is a layer (`ref.mjs api PixelBuf`), then call
`r.updateLayerRect(name, x, y, w, h, solids)` for the part that changed. `pb.brush({ … })` takes its eight fields and no other: a
colour or a name of yours stays in an object of your own. Hand each mover to `createLife` from the start, as a kit (its fields:
`ref.mjs api live/core LiveKit`), and set `window.__px.life = () => life.stats`. A round's `life` row counts what stands in there;
its `kits` row says which of it is the engine's and names what is your own. When none is the engine's the round stays open until the
`Calls` line of `DECISIONS.md` says why, thing by thing.

## 12. What the engine will not do

No meshes, no perspective camera, no per-px parallax: a pitched plane is `u, v`, a 2D normal and a few depth bytes.
No reflection about a slanted or curved line, no refraction. No free rotation or scaling of painted art per frame:
turns are pre-turned steps, tilts are whole-px shears. No per-frame shadows or screen-space effects behind the play
plane (they would re-form with the camera). No per-px gloss maps: light props come as materials, 63 a page. When a
brief seems to need one of these, re-stage it as planes (`references/translate.md`, Perspective becomes planes).

What is not named here is a helper or a table behind it: `ref.mjs api <folder>` lists every name, `ref.mjs api <name>` prints it.
