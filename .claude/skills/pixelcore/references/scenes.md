# Scenes: planes, the baker, the paint kit, sky, frame, air, water, time

**Read this when:** you set up the planes of a frame (layers, depth bands, parallax, haze per plane) or the bake; you
need the layer or brush API that a primitive sits on; a far plane is as dark or as busy as a near one; you paint a sky,
a framing mass, a reflection, a soft volume; something must change over time or across the seam of a loop.

This file is the PLANE family in depth (§1–§5), the named paint kit (§6) and what each part of a frame needs to read
(§8). The model, the table that chooses primitives by a thing's properties and the surface primitives are in
`references/primitives.md` and `references/surfaces.md`: reach for those first. The painters of §6 are presets and the
examples of §8 are written on one subject at one frame size: read them for the mechanism, never as the way to draw that
subject and never as a list of what a scene contains. Px numbers in them are as at a
360 px short side (`S.px(n)` gives them at your frame; places are better written `S.fx(f)`, `S.fy(f)`). Names come from
`./engine/pixelcore.js`. What has a file of its own comes from there: marks, lobes, threads, media, members, bodies, paths, particles
and each of their ways (`./engine/marks.js`, `./engine/marks/lying.js`). Light:
`references/light.md`; motion: `references/motion.md`; the engine and app API: `references/framework.md`.

**Contents:** [1 Model](#1-the-model) · [2 Layers, depth](#2-layers-and-depth-bands) (the layer stack §2.1, depth and
light across layers §2.2) ·
[3 Parallax](#3-parallax-and-placement) · [4 Baker](#4-the-baker) · [5 Grid, surface fields](#5-grid-and-surface-fields) ·
[6 Paint kit](#6-the-paint-kit-brush-by-brush) · [8 Sky, frame, air, water, time](#8-sky-frame-air-water-time)
(far planes §8.7, sky §8.9, framing masses §8.10 and §8.30, haze §8.11, emitters §8.12, particles §8.13, reflections §8.15,
soft volumes and beams §8.18, pans §8.20, calm areas §8.21, bending the picture §8.22, a sky that changes §8.23, high key §8.24,
contact shadows §8.25, feedback §8.26, a one-point stage §8.27, once in a loop §8.29) ·
[9 Composition](#9-composition-games-vs-stills) · [10 Density](#10-detail-density-rules) · [11 Gotchas](#11-gotchas)

## 1. The model

- A scene = **baked layers** (static art, once) + **per-frame drawing** (what moves) + **light** (engine, per frame).
- A baked px holds: unlit albedo `0xRRGGBB` from your ramps, a depth byte, an occluder byte (blocks the 2D light),
  an emissive byte (glows, feeds bloom and GI) and a 2D normal. Nothing is lit at bake time.
- **Never paint light or shadow into albedo.** Paint material in mid-tones; form comes from depth steps, normals and
  the engine's light. A worn top at most 1–2 ramp steps over its body; no painted belly shadow. **A tone tied to the way a
  facet faces is painted light too** (one brush per facet, the lightest tone with the normal that looks at the sun): the
  engine lights it once more. Tone by stuff, normal by form. A round asks `LIT TWICE?` when it finds that on the play plane.
- Shade by **whole ramp steps** only. A colour that is not a ramp entry snaps to something unrelated.
- Everything is seeded and a function of px position: same seed → byte-identical bake. Never `Math.random`.

## 2. Layers and depth bands

z runs 0 (nearest) … 1 (sky) and is stored as a byte, `round(z·255)` (1/255 ≈ 0.0039 per step; byte 0 = empty).
Default bands (`Z.*`, `PARALLAX.*`, from `assets/engine/gfx/depth.js`; build your own with `createDepthModel`):

| band | z | byte | parallax | what lives there | light it gets |
|---|---|---|---|---|---|
| NEAR / FORE | .06 / .14 | 15 / 36 | 1.25 / 1.10 | framing silhouettes / foreground dressing | z < .18 = framing band: `env.frame` (one flat ink) when set, else `fgLight` (.1) of the key |
| FRONT | .30 | 77 | 1 | front edge of the play band | full 2D light |
| HERO / ACTOR | .36 / .38 | 92 / 97 | 1 | main actor / other actors (Batch default) | full |
| SURFACE | .42 | 107 | 1 | walkable surfaces, terrain (PixelBuf default) | full, occludes |
| PROP | .46 | 117 | 1 | props on / against surfaces | full |
| WALL | .56 | 143 | 1 | back wall of the play band | last depth that casts / receives play light |
| BG1 / BG2 / BG3 | .68 / .80 / .92 | 173 / 204 / 235 | .75 / .5 / .25 | background planes | frozen, rigid; with a fog block 24 / 48 / 70 % fog |
| SKY | 1.0 | 255 | .05 | painted sky | unlit, unfogged |

- Give each layer its own nominal z, ≥ 0.045 apart (closer layers merge into one scroll class; the baker warns).
- Between bands, parallax is a step of z (`DEPTH.parallaxOf(z)`, which the sun and composite passes use to place a
  px in the world): z < .10 → 1.25, < .22 → 1.10, ≤ .62 → 1, < .74 → .75, < .86 → .5, < .96 → .25, then sky. Declare
  each layer's `parallax` as that step gives for its z: framing at z .2 moves at 1.1, at .24 with the play plane.
- Inside a layer, vary px z by up to ±0.03 for relief: caps and lips −4…−6 bytes (nearer: they cast contact shadow),
  mortar and recesses +1…+6 bytes. Depth-offset shadows need ≥ 3 bytes of gap.
- More planes than bands (a stack of machinery): write raw bytes, `pb.zb = 109` or Batch `styleZ(style, 109)`.
- Play band = `FRONT − 0.05` … `WALL`: only px in it occlude and emit into the 2D light. Beyond `WALL + 0.02` is
  "behind the play plane": constant, frozen light, and the rigid rule (`references/light.md`).
- Layer count: games 5–7 (sky, 2–3 backgrounds, play, 1–2 foreground); stills 4–6.

### 2.1 The layer stack

`layerStack` gives the LayerDefs, the depth model and one haze step per background plane from a few numbers, kept in
step with each other. Use it whenever a scene has more than the three default background bands, or its own haze.

```js
// stack: planes, haze and the light across them
import { createMarks } from './engine/marks.js'; import { lying } from './engine/marks/lying.js';
const stack = layerStack({ planes: 4, near: 1, haze: { color: 0x9aa4b0, to: 0.7 } });  // bg1 … bg4, the play plane, fore
const P4 = stack.planes[3], far = stack.tone('bg4', ROCK[4]);  // P4.z, P4.parallax …; a bake colour pulled toward bg4's haze
const baked = bakeScene({ seed: 3, view: [640, 360], layers: stack.layers, stages: [
  { name: 'far', paint(ctx) { const L = ctx.layers.bg4; L.rect(0, 210, L.w, 150, far); } }] });  // the plane's plate
const env = stack.apply({  // adds fog { density, start, near, far, layers: { bg1, bg2 } }
  sun: { dir: [0.4, 0.9], color: [1, 0.86, 0.7], intensity: 1.2 },
  shafts: { mode: 'parallel', dir: [0.2, 1], color: [1, 0.9, 0.7], intensity: 0.3, ...stack.between('bg2', 'bg3') },
  rim: { plane: true, gain: 0.9 }, dof: { strength: 0.5 },  // the key on big play-plane masses; softness on the play band and nearer
  areas: [{ x: 320, y: 250, w: 140, h: 90, shape: 'pool', color: WARM, gain: 0.6, falloff: 0.7, onMaterial: 0.6 }],
});
const sea = createMarks({ go: lying({ horizon: 210, base: 330, far: P4.parallax, near: 0.9, count: 180 }), colors: [ROCK[6], ROCK[5]],
  style: { z: P4.z - 0.035, on: [P4.z - 0.03, P4.z + 0.03] } });
// life.add(sea) (or sea.update + sea.drawAt); createApp({ …, rendererOptions: { depth: stack.depth } }); r.setEnvironment(env)
```

- `planes`: a count (bg1 … bgN, nearest first, 1 to 7: the renderer scrolls 7 parallax layers on their own) or
  `[{ name, depth | z, parallax, haze, color, detail }]`. z is spread over .68 … .92, at least 0.05 apart (closer
  throws). Parallax is a ramp of z in 1/16 steps, .75 at z .68 to .25 at z .92 (3 planes: .75 / .5 / .25; 4: .75 /
  .5625 / .4375 / .25; 5: .75 / .625 / .5 / .375 / .25): read it, never guess it. `stack.planes[i]` (nearest first)
  = `{ name, band, z, parallax, haze, color, hex, slot, detail, floor, dark, light }`: `band` is its key in `stack.depth.Z` (`BG4`),
  `haze` its share, `color` (linear) / `hex` its haze colour, `detail` 1 nearest … 0.4 farthest (scale mark counts and contrast by it),
  `floor` the sRGB value its black is lifted to, `dark`, `light` black and white through that haze: a plane's colours lie between them (`tone.mjs planes main.js`).
- Layers, back to front (`stack.layers`): `sky` (with `sky: true`), `bgN … bg1`, `surface` (the play layer takes its
  band's name), then the framing planes of `near: 0 | 1 | 2`: `fore`, `near` (or your own). Play-band z is unchanged:
  brushes and actors use the imported `Z`. `bakeScene` needs only `stack.layers`; the renderer needs `stack.depth`. The play layer of a stack is `ctx.layers.surface` in a bake stage (with `play: 'WALL'`: `ctx.layers.wall`).
- `haze { color, near, from, to }`: the share of the haze colour on the nearest and farthest plane, the rest on the
  fog curve (three planes: 24 / 48 / 70 %, a dusk or interior fog). By DAY that washes the darks out: `haze: 'day'`
  or `{ preset: 'day', color }` (`light.md` §4). Three background slots (bg1, bg2 and everything further): past three
  planes `fog.layers` holds bg1 and bg2 only, and a per-plane `haze` or `color` further back is ignored with a
  warning. `ambient: { from, to }` also writes `ambient.bg1..3`.
- `tone(name, color, strength = 0.5)`: a bake colour already pulled toward that plane's haze (the fog adds the rest); ADD it to
  the palette, as with `planeTones`. `between(a, b)`: `shafts.zNear / zFar` for a shaft volume between two planes.

### 2.2 Depth and light across layers

Everything behind the play plane is frozen and rigid (`light.md` §5). How light and depth still cross the layers:

| want | use | rigid because |
|---|---|---|
| the light of a place on the planes behind it (a lamp's pool, a fire's column) | `env.areas[]`, ≤ 8, `shape: 'pool' \| 'column'`, `falloff` per plane, `onMaterial`; from a kit: a lamp's `spill` + `life.areas(env)` (`life.md` §2) | it is placed in each layer's own px at the anchor's home camera. Keep x, y fixed (a lamp's own x, y; a hanger: the bob's REST point, never the swinging bob); only `level` changes, in 8 steps |
| a lamp that STANDS on a far plane and lights it (a window's glow on a far wall, a lantern on a far pier) | `env.lamps: [{ plane, x, y, kind, radius }]` in that layer's px; its shadows and the layer's haze included. Paint the glass emissive | worked out once: for lights that stand still |
| the key on the edge of masses; glow bleeding round an edge | `env.rim { plane: true, width, minThick, gain }`: a LIT PLANE, 2 px where a mass ≥ `minThick` px thick faces the key, nothing on posts, ropes, crates or the frame (`light.md` §4). `line` / the plain edge are outlines: only for a subject that is drawn outlined. `emissive`, `glow`, `fg`: `ref.mjs env rim` | only play-plane and foreground px receive it, where the neighbour toward the light is a background px |
| one haze step per plane; shafts between two planes | `env.fog.layers { bg1, bg2, bg3 }` (the stack writes it); `stack.between(a, b)` | a constant per band; frozen with the haze |
| the key's edge and lit flank on far masses | `bakeRim(layer, { dir: env.sun.dir, color, plane: true, width: 2, minThick: 8, flank, steps })` in the plane's bake stage, after its normals (`paint/rimbake.js`; `plane` = big masses only, per px axis; without it every lattice and pole is stroked; `mode: 'both'` adds a little emissive) | written once into the layer's own px; `env.rim` never reaches a background plane |
| the key SEEN to move behind the play plane (cloud shadow crossing far masses); darks that hold under a day haze | `sun.cookie { kind: 'cloud', far: .5–.8 }` (`layerStack({ light: { cookie: { far: 0.6 } } })`); `fog.keepShade` + `sun.farShadowAir` with baked key shade (`light.md` §4) | the shadow is evaluated at each px's own layer position and moves in time only; the shade is a baked byte |
| things that MOVE on a far plane (turning, travelling, hanging or drifting things; the rows of a level surface) | any live kit with `plane: stack.planes[i]`, the movers; painted art with `createPainted`, sliding rows with `createRowDrift` (`life.md` §2–2.1) | objects placed in that layer's px, scrolled with it to the pixel; they cast no light there |
| a focus pull; a punch-in | `env.dof { focus, range, strength }`: play band and foreground only. `r.setZoom(k, cx, cy)`, whole k, a cut and never a move (no smooth zoom or dolly with per-layer scale: a layer draws 1 texel = 1 px; depth moves are parallax trucks and cranes, `createPathCamera`) | background softness is BAKED (fewer tones, `softField`, the plane's `detail`): a blur there would re-form at occluder edges; a zoom crops the lit frame, nothing is re-lit |
| a ground to the horizon (any level surface seen in depth) | `createMarks({ go: lying({ horizon, base, far, near }) })` over a baked PLATE: one background layer filled from `horizon` down in 2–3 toned steps (`stack.tone`; `softField` / `streakField`, §8.21). `horizon` / `base` are that layer's px, `far` is that layer's parallax (`stack.planes[i].parallax`), `near` (≤ 1) the base row's: row v scrolls at `mix(far, near, v)`, marks foreshortened. `look`: `dash` = 1 px strokes that hold, shorten and go (wave crests, glitter); `clump` = tufts whose top row leans in the wind (a floor of heaps, grass heads); `bar` = long steady strokes that drift (swell lines, blown snow); `(t, m) => {}` draws anything else, sized by `m.len`. `style.z` hides the marks behind nearer layers, `style.on: [z0, z1]` keeps them on the plate's depth band (off islands and the sky) | the marks are air placed at a parallax: `rigid.mjs --air-planes` exempts them (plain `rigid` counts them as light): never set `near` = `far` to pass. `solid: z` draws them as lit objects, in the plate's two lightest tones (on a `massField`: `crestRows(field)`); the plate must hold the picture alone |
| a road, a runway, a tiled floor that rushes at the viewer, or a roof overhead | `createMarks({ go: paved({ horizon, base, travel: 240, period: [0, 64], pattern: (u, v) => tone }), colors: ROAD })`: `u` px right of the middle line on the nearest row, `v` units ahead; `side` and `bend` steer and curve it; `base` above `horizon` is a ceiling | it does not have to be: play band or nearer only (a moving floor on a background layer throws). A far ground stays a plate with marks |
| an actor at another depth (a walker on a far road, a step into the background) | `createLane`, `laneAt`, `laneWalk` (`world/lanes.js`): z, parallax and size in whole steps 1, .75, .5 | it is drawn per frame in flat tones of its layer (`stack.tone`); cross the back of the play band in one frame, behind an occluder or on a cut |
| moving volumes between layers | `fx.veil` / `fx.plume` at the layer's parallax under `fx.style({ air: true })` (§8.18) | a veil is light to `rigid.mjs`, never exempt: keep it faint, check the background with `--noair` |

## 3. Parallax and placement

- A layer px lands on screen at `L − floor(cam·p)`. Buffer size per layer:
  `layerSize = ceil(max(0, sceneW − viewW)·p) + viewW` (same for y); parallax 1 = the scene size.
- **Scrolling scene**: `ctx.toLayer(name, X, Y)` = `X·p + view/2·(1 − p)` maps a world point to layer px so the two
  line up **when the camera is centred on it**; `ctx.fromLayer` inverts it. Paint far art in layer px; anchor with it.
- **Fixed camera** (still, film, loop; camera at 0, 0, scene = view size): every layer px IS a screen px at any
  parallax. Paint every layer in screen px; do not use toLayer (it shifts far art by up to `view/2·(1 − p)` px:
  −60 px at p 1.25 on a 480 px view). Kit calls that take WORLD coords on a parallax layer (`stampSprite`) need
  `ctx.fromLayer(layer, screenX, screenY)` first.
- Keep background parallax < 1 even with a fixed camera: a layer at exactly 1 joins the play plane's scroll class.
- Per-axis parallax: `parallax: [px, py]` (vertical scenes scroll y less).
- **Per frame** (fx, Batch, lights that belong to a background layer): `liveFromLayer(out, lx, ly, p, r.camera)` gives
  the world px that lands on layer px (lx, ly) for THIS frame's camera; `liveToLayer` inverts it (§8.19). Not
  `ctx.fromLayer`: that one assumes the camera centred on the point.
- A loop whose camera travels one way needs layers that repeat at their own parallax (§8.20).

## 4. The baker

`bakeScene({ seed, view, grid | size, layers, stages, data })` → `{ layers, buffers, surface, lights, dynamic, stats }`
(`assets/engine/world/bake.js`). `renderer.setLayers(result.layers)` (or `app.setLayers`) uploads it.

- `layers`: back → front, `{ name, z, parallax, finish?, size?, brush? }`; default brush = the layer's z, occ 255 on a
  parallax-1 layer in or in front of the play band (z ≤ WALL + .02), else 0. Or `layersFromDepth(DEPTH, ['BG3', 'BG2', 'SURFACE', 'NEAR'])`.
- **A layer you paint after the bake** (a painted body, a part, a tone clock on an empty layer) needs `keep: true` in
  its def: the bake leaves a layer with no px out of its result, and `r.updateLayerRect` on its name then draws
  nothing (it returns false; the console says so once). `stats.dropped` lists what was left out; with a stack:
  `layers: stack.layers.map((l) => (l.name === 'bg2' ? { ...l, keep: true } : l))`. A kept layer costs a scroll plane, and a
  kept empty layer that is the farthest becomes the far layer: keep only the ones you will paint.
- **A play plane split over several layers** (ground, trees, houses each on a parallax-1 layer) casts long shadows
  only with `app.setLayers(baked, { casters: 'all' })` (`light.md` §6).
- `stages`: in order, `{ name, paint(ctx) }`; `ctx.rng` is forked from the stage NAME (a new stage never reshuffles
  another), `ctx.fork(salt)` per item. A generator `paint` that `yield`s when `ctx.due()` lets `bakeSceneAsync` spread
  the bake over frames.
- `ctx`: `layers` (PixelBuf by name), `defs`, `surface` (null without a grid), `grid`, `width/height`, `seed`,
  `toLayer / fromLayer`, `keep(x, y)` (exempt declared sparkle from finishing), `addLight`, `addDynamic`, `data`.
- `finish: true` on the play layer runs, after all stages: join pass (lone px and 1 px slivers under 4 px take a
  neighbour's colour; shapes never change, a line stays however it leans), bevel normals on silhouettes and depth steps (thin marks ≤ 2 px stay flat),
  normal join. `{ despeckle: true }` adds the orphan fix inside the grid's solid mask.
- `stats.msPerScreen`: keep < 250 ms per view-sized screen. Use `noiseGrid` for low-frequency fields over whole layers.
- Edit after baking: change `result.buffers.<name>` and call `renderer.updateLayerRect(name, x, y, w, h)` (§8.14).
- **The z-test inside a bake.** A px is written only when its slot is empty or the brush is as near or NEARER (a tie:
  the later paint wins). Paint order alone does not layer things: a detail painted after its support at a farther z is
  silently dropped (a lamp on a post, glass in a window frame, a sign on a wall). Give the detail the z of its support or
  a nearer one (`brush({ z: Z.PROP - 0.004 })` is one byte), or `ztest: false`. The relief of a surface does not count: a
  round form, a bevel or a rough ground stands up to 6 bytes nearer in its middle than its z, and what you paint at that z
  lies on it whole (hoops on a barrel, panes on a frame, labels, grass on lumpy ground). Things that stand ON land seen from
  above (bushes, stones, a path) must be nearer than the land, not at PROP behind it. A recess painted after its
  surround (a pool in a floor, mortar after blocks) needs `ztest: false` for the same reason.

## 5. Grid and surface fields

Build a grid for **any scene with masses, even a still**: without one `ctx.surface` is null and every edge brush
(`erodeEdge`, `edgeStep`, `reliefZ`, `capColumn`, `scatterRuns(S.tops)`) is unusable.

- `parseGrid(rows, legend)`: 8 px tiles. Default legend `.` empty, `#` solid mat 1, `-` one-way mat 1, `H` ladder.
  Opt in to more with `[TILE.kind, material]` entries, e.g. `'/': [TILE.SLOPE_R, 1]`; kinds `SLOPE_L`, `HAZARD`,
  `WATER`, `WATER_SURFACE`, `CRUMBLE`, `BREAKABLE` (`createFracture`, `life.md` §3, shows it cracking and breaking).
  Material ids are opaque numbers your painters interpret.
- **Back structure**: `[TILE.EMPTY, mat]` = no collision but a material; paint it at WALL depth, `occ 0`
  (walls, trunks, pillars behind the action). Chars not in the legend become `grid.marks` (spawn points, anchors).
- `gridBuilder(w, h)` builds rows in code: `.rect(ch, x0, y0, x1, y1)` (inclusive), `.under`, `.put`,
  `.fringe(ch, x0, x1, y0, max)` (ragged underside), `.rows()`.
- Surface fields (`ctx.surface`, per px, row-major `i = y·S.w + x`):

| field | meaning |
|---|---|
| `solid[i]`, `back[i]` | material id of collision terrain / back structure (0 = none) |
| `dist[i]`, `distOut[i]` | px to the nearest air (inside solid) / to the nearest solid (in air) |
| `up dn lf rt [i]` | solid run to air in that direction; 1 = the surface px (`up 1` = top row) |
| `sky(x, y)`, `roofed(x, y)` | open-sky exposure 0..1; share of upward rays blocked (1 = interior) |
| `tops undersides walls slopes ladders` | runs `{ x, y, len, mat, kind, side?, dir?, sky? }` for dressers |
| `corners` | outline corners `{ x, y, convex, sx, sy }` (`cornerChips`) |

**Levels from a seed.** Kept only when the autopilot has finished them:

```js
// level: a cave that can be finished. FEEL: your createPlatformer feel; ROCK, WALL: ramps, dark to light
const { grid, proof } = genProven((s) => genCave({ w: 120, h: 45, seed: s }), (g) => proveGrid(g, FEEL), { seed: 7 });
const cave = gridStage({ ramp: ROCK, back: { ramp: WALL } });  // a bake stage: paints any grid, no tile repeats
// bakeScene({ grid, view, layers, stages: [cave] }), one layer named 'surface'; the hero starts at proof.start; ?demo=1: createPilot(hero, proof.route)
```

`genRooms`: rooms, from above or `view: 'side'`; `furnish: 0` leaves them bare, `hall` makes way for a tall hero. `wfc`: more of a
sample you draw; `pin` says what must stand where. `proveFloor`: seen from above (`framework.md` §10.7). Prove a hand-drawn level
too: `holes` says what is wrong and where. `gridStage` is not only for rock: `pattern` and `form` for the mass, painters of your own
for `ledge` and `ladder`, `behind` for pipes, sails and pillars. `ref.mjs api world/gen`.

## 6. The paint kit, brush by brush

All in `assets/engine/paint/`. Every brush takes your colours and a seed; none holds a colour. **Choose by what a thing IS,
not by its name:** `references/primitives.md` maps a thing's properties to a shape, a form and a material, and `paintSurface`
paints that on any plane. The painters here are presets over the same ideas, each for one kind of mass or structure. Use one
when it fits as it is; when it reads wrong for your subject, do not tune its options for long: compose the thing from the
primitives. Arguments, defaults and an example of each: `ref.mjs api <name>`.

**Give built things normals.** A structure painted as flat fills takes ONE light value and reads as cut paper (check
`--view normal`: flat grey = no form). Every face gets the normal of its plane: a face turned up lighter than the upright one
under it, a side face darker than the front, while the albedo moves only by material steps. Never darken an underside in the
albedo: turn its normal away and the key shades it. With the primitives that is one surface per face (`formPlane`:
`references/surfaces.md`); the `build*` presets do it for a few fixed kinds of face. Then `bakeRim` (§2.2) on far planes.

| brush | solves |
|---|---|
| **tones** `rampAt`, `rampT`, `createStepper(ramps)` | shade by steps, never maths; ±n steps along a px's own ramp (a colour in no ramp stays) |
| `planeTones(R, z, haze, n)`, `compressTones`, `hazeAmount` | the same material on a far plane: fewer, closer values. **Add the result to the palette** |
| `litRamp`, `mixRamps`, `airRamps`, `veilTones`, `mixAir`, `paletteBudget` | the colours a light, the air or a volume makes on a material, for the palette; the count before the page runs (`light.md` §14) |
| **marks** `clusterGate`, `clumpTone`, `scatter`, `clusterMask`, `scatterRuns` | where detail may appear (about 30 %, the rest calm): in groups with gaps, never closer than a distance, along surface runs |
| `textureStep(x, y, seed, o)` | material at three scales (patches, clumps, 2 px marks) as one whole-step offset. Patches FOLLOW STRUCTURE: `align` 'rows' \| 'cols' \| 'facets' \| 'none', `{ block: cell }` on a pattern (`light.md` §12–13); short runs on a low course read as square mottle |
| `strata`, `tailLen`, `noiseGrid`, `fb2`, `warpedClass`, `patchStep` | lenses and grain; long-tailed lengths; low-frequency fields; zones whose borders are never parallel to the outline; drift by whole blocks along the courses |
| `markMass(pb, mask, o)` | many small parts with forms and rests: ivy, scales, shingles, gravel |
| `ditherPick`, `ditherStep`, `ditherBands` | two-step seams ≤ 6 px wide; straight banded gradients (a sky wants `skyGradient`) |
| **edges** `erodeEdge`, `edgeStep`, `cornerChips`, `skySmooth`, `backEdge` | tile-shaped masses → a natural silhouette; every edge reads: worn top +1, underside −1 |
| `depthFalloff`, `reliefZ`, `capColumn`, `capOwner`, `capZone` | a darker core (material, not shadow); lips nearer, the deep body farther; growth, snow, sand settled on tops as lumps with bald gaps |
| `propOutline`, `propRim`, `slab`, `bandedCylinder` | a selective outline (pass `sides: 'shadow'`); a lit edge and a dark belly by steps; even beams; pipes and barrels as step bands |
| **built** `createMasonry`, `createPlanks`, `createPanels`; `blockNormal` → `BLOCK_N` | `at(x, y)` → `{ joint, id, lx, ly, cx, cy, … }`; each block a little out of plane, with 1 px bevels: a lamp's bands step unit by unit; `swap` for upright boards (`light.md` §13) |
| `blockCrack`, `blockBreak`, `weatherStains`, `weatherRuns` | cracks as 2 px staircases; a coating (plaster, paint, snow) that fails block by block; rust, soot, water marks hanging down in clusters: limit them with `z: [z0, z1]` or `only(c)` |
| `buildWall`, `wallOpenings`, `buildRoof`, `buildDeck`, `buildTruss`, `buildHull`, `buildCanvas` | structures with a normal per face. A face with no opening is a pale card. On a far plane `deep: true` (voids at ramp step 0), `shadow: 1`, `eave: 2–3`, under `sun.farShadow` also `keyShade: 1`. Canvas takes its tone steps on its seams |
| `buildBeam(pb, x0, y0, x1, y1, w, { of })` | one long thing at any angle: a post, a rafter, a tie-beam, a rail, a pipe, a pole. `of`: timber, sawn, log, iron, stone, pipe (`BEAM_ROWS`); tones run along it, its two long edges and its ends are worked |
| `createSlantView`; `createRoom`, `paintRoom`, `shaftFan` | a house, a room, a machine at a slant, from rows of data (`primitives.md` §5); a room or a street with one vanishing point (§8.27) |
| `carveOpening`, `beards`, `softCap`, `plateTexture`, `formShade` | negative space (pillars = what stays between openings); spikes; a slope limit; broad tone plates; rim, lit, body and shadow by distance to the edge along the light |
| `strand`, `drip`, `cable`, `roots`, `hangUnder`, `decoPut` | hanging lines, tapered drips, slack lines, forking tendrils; beards, icicles, roots under every underside, clustered; deco that occludes only over solid |
| **masses** `Plate` (`poly`, `ellipseRot`, `limb`, `spike`, `spire`, `blob`, `flush`) | a tone-index canvas: carve, hang, prune, then flush 2–4 tones (it despeckles first) |
| `ridgeline`, `skyline`, `column` | hills, roofs; blocky masses (returns the blocks); pillars, ruins |
| `cliffFace(pb, x, y, w, h, o)` | recuts a mass ALREADY PAINTED into facets: one normal each, cracks on a share of the borders, one unbroken lit `flank`. A facet under about 6 px reads low-poly: pass the plane's `detail`, or `formRelief` far away |
| `paintLobes(target, { laid, box, colors, sun })`; `massField`; `crownBand` | soft masses of clearly UNEQUAL lobes, the darkest tone only where one stands in front of another: drifts, foam, wool, cloud (`laid`: three forms, below); a floor of them to the horizon (`surfaces.md`). Round puffs read as BUBBLES for foliage, crowds, rubble |
| `shapeNormals`, `bandNormal` | built round forms: `'sphere' 'dome' 'cylinder' 'cylinderX' 'cone' 'box'`; a sphere or dome over 40 px takes bands that follow the form: pass the key as `light` (`light.md` §16) |
| **growth** `growPlant(o)`, `growPaint(pb, G, look)` | what branches, painted at any age: a vine up a collider (`cling`), ivy over a mask, an L-system (`preset`: a name or a row), lines you give (`stems`: a road, a river, writing); **an `envelope` that is an ellipse or a rect, `S.px(40)` or more both ways, makes a tree, a bush or a hedge** (no `period`, no `leaf.every` or `leaf.pair` of yours: a closed crown, lit as ONE MASS, on a bare trunk); `leaf.shape`, `leaf.bare`; `leaf: false`: frost on a pane, a crack, veins, coral; `mass: { light }` the way to your key; `density` (x, y) => 0..1; `shed` what has fallen. In play: `createGrowth` (`life.md` §3) |
| `treeTrunk(pb, o)`, `crownMass(pb, o)` | a trunk that flares, leans, bows, with knees and limbs (returns the limb tips); a crown: `leafy: true` for a tree, hedge or bush seen as leaves (a ragged edge, sky through its gaps), else clumps of round masses (topiary, far woods); `flat` .5 = conifer tiers |
| `bladeFan`, `scallopLine` | pointed parts from one root (leaves, feathers, flames; `width` under 2: grass, 1 px all along); edges made of round parts (tree lines, hedges, foam) |
| **sky, air** `skyGradient`, `starField`, `discBody`, `discCover`, `lightCurtain` | undulating bands and a glow; 1 px stars in clusters (a few bright, returned for twinkle); a lit disc with phase, and whether it still reads whole; a hanging sheet of light (§8.9) |
| `laid: mottled(o)` | clouds in flat tones on the unlit sky layer (on a Plate the colours are its tones), the edge that faces the light lit: `sun: [x, y]` the way its light travels, `{ at: { x, y } }` a sun with a place |
| `laid: heaped(o)` | a bank of HEAPED cloud, smoke or treetops the sun models, on BG1–BG3 (`cover`, or `places: [[x, y, w, h, z]]`). A large bank is one mass with a lit side and a calm shaded side; more puffs, not larger ones (`puff` 5 px). `front` −.3 … −.6 between you and a low sun, .1 … .3 lit from its side; `soak: [10, 60]` the wide half-tone of a tall cumulus; `wrap: false` ends it inside the frame; `ownSun` lights it from a side of its own. It needs `sun.farShadow` and `lobeTones` in the palette. `createRowDrift({ layer, name, ...bank.drift(4) })` slides it with its light |
| `laid: sheeted(o)` | torn, layered cloud on BG1–BG3: a storm deck, smoke under a ceiling (`from: 'top'`), a fog bank (`'bottom'`, §8.11), scud (`'middle'`). A few calm tones; folds in the normals that a flash (`env.sun.at`) or a low sun brings out; `...bank.drift(3)` slides it whole |
| `softField`, `streakField` | a big calm area as 2–3 clean values with large soft shapes; rows of dashes packed toward a horizon: swell lines, glitter in a lit path (`focus`), wind streaks (§8.21) |
| **time, copies** `createToneClock(layer, keys, o)` | a baked layer whose colours change over time (§8.23) |
| `reflectBand(dst, src, o)`; `tileLayer(pb, period)`, `ridgeline({ period })` | mirrored rows under a waterline, darker by your `tone`, breaking up with distance (`still: true` for ice or polished stone); a layer that repeats exactly: seamless pans (§8.20) |
| `createSprite`, `stampSprite`, `varySet(n, spec, o)` | props drawn once, stamped on any layer (hazed and flattened on far ones); n knob sets, each as far as it can be from the 3 before it |
| `emisGIOcc(level)`, `paintRotated`, `ellipseRot`, `stampText` | emissive px that feed the GI a CONSTANT level: flicker without boiling the room; rotated shapes without holes; lettering baked into a layer (can glow, `mirror`) |
| **frame** `frameRock`, `frameMember`, `frameRail`, `frameLeaves` | a faceted rock, rubble or root mass growing from a frame edge; beams with square ends and lips that face out; a railing; a branch of pointed-leaf clusters with gaps (§8.10) |
| `inkPost`, `inkRope`, `inkCoil`, `inkChain`, `inkLeaves`, `inkForm` | the same edge in two or three unlit inks (§8.30) |

## 8. Sky, frame, air, water, time

What each part of a frame needs to read, with an example where no single call gives it. In the examples `RAMPS` is what goes
into `buildPalette({ ramps })`, `STAGES` the bake stages of `bakeScene`, `ENTER` what runs once with the renderer after
`setEnvironment`, `FRAME` what `render(r)` does at `t = r.time`; `W`, `H`
are the view, `T` the loop, `ctx.layers.<name>` your own layers. None of the subjects, layouts, colours or px numbers is a
starting point. What the kits for clouds, water and places draw: `assets/gallery/kits/`. How to build any surface (a natural mass, a
built face, a dressed edge, a prop, many of one kind, a floor in depth): `references/surfaces.md`. The numbers are stable ids; some
are unused.

### 8.1 Ramp (and the tones light needs)

A ramp = 4–10 unlit steps of one material, dark → light, hue-shifted (darks cool, lights warm), all sharing the same
near-black. Let a material keep to its ramp (`surfaces.md` §7) or make big light × material mixes their own ramp: else light changes HUE through the snap.

```js
const STONE_WARM = rampFrom([0x2a2026, 0x7a5e52, 0xc89a72], 6);  // stone seen through warm air (beams, haze)
const FAR_STONE = planeTones(STONE, Z.BG3, SKY[3], 3);  // 3 tones for a z .92 plane
RAMPS.push(STONE_WARM, FAR_STONE);  // into the palette, or the snap merges them
```

### 8.7 Far planes

Paint tone indices on a `Plate`, shape them (`ridgeline`, `skyline`; `cliffFace` over what is painted), flush 2–4 tones of
`planeTones(ramp, z, haze, n)` per plane. Farther = fewer, closer, lighter tones and smaller features, everything in the
layer's own px. Lit windows are baked emissive px (`emis` 40–60: they bloom and feed the GI a little; if they swell into
blobs, lower `env.bloom.emissive`); switched in turn at dusk: `createEmitterSwitch` (`light.md` §17). A lamp that stands there
and lights its place: `env.lamps` (§2.2).

### 8.9 Sky (painted) and what is seen through openings

A sky is never one colour or a few wide stripes: a banded gradient with undulating edges and a glow round the light, cloud
masses lit from one side, and for night stars, a disc, a sheet of light.

**Which sky.** A layer painted at z ≥ 0.97 (`SKY_SNAP_Z`; use `Z.SKY`, 1.0) is sky: no light falls on it, no fog. The grade still
does: its light tones come out duller (`env.grade.shoulder`) unless you paint it with `mat: { unlit: true }`, which keeps every tone
as picked (`sky.gain` and the glow of lamps still move it). Below 0.97 a layer is a lit, fogged far plane. The env sky (`sky.top / bottom`) is a smooth gradient that the palette snap cuts into a few wide
hard bands: use it only for slivers seen through openings. A `sky.glow` block REBUILDS every sky px from env numbers:
with a painted sky give the env no glow block (or `levels: 0`). Put every sky, cloud and star colour in the palette.

```js
import { paintLobes } from './engine/lobes.js';
import { mottled } from './engine/lobes/mottled.js';
const SKYT = rampFrom([0x2a3050, 0x6a6a90, 0xc89a8a, 0xf2c89a], 9);  // placeholders: top → horizon
const CLOUD = rampFrom([0x3a3456, 0x8a7090, 0xe8a890, 0xfff0d8], 5), STAR = [0x5a6480, 0x9aa4c0, 0xe8ecff];
RAMPS.push(SKYT, CLOUD, STAR);
let BRIGHT = [];  // bright stars, for the twinkle
STAGES.push({ name: 'sky', paint(ctx) {
  const S = ctx.layers.sky, seed = ctx.seed;
  S.brush({ mat: { unlit: true } });  // every tone as picked, the lightest too
  skyGradient(S, 0, 0, W, H, SKYT, { seam: 5, warp: 7, glow: { x: 470, y: 230, r: 240, ry: 140, steps: 2.5 }, seed });
  BRIGHT = starField(S, 0, 0, W, 150, STAR, { density: 10, seed, mask: (x, y) => !(x > 200 && y < 120) });
  discBody(S, 110, 60, 12, CLOUD, { light: [1, -0.3], phase: 0.3, seed });  // moon / planet: lit side
  const P = new Plate(S.w, S.h);  // clouds last: they cover what is behind
  paintLobes(P, { laid: mottled({ cover: 0.4, cell: [120, 18] }), box: [0, 120, S.w, 80], colors: [4, 3, 2, 1],
    sun: [-1, -0.8], seed: seed + 3 });  // colours thin → dense: rim, lit, body, shade · sun: the way its light travels
  P.flush(S, CLOUD.slice(0, 4));
} });
FRAME.push((r, t) => {  // twinkle: a few bright stars blink, whole cycles
  r.fx.style({ blend: 'add', lit: false, gain: 1, z: Z.SKY });
  for (let k = 0; k < BRIGHT.length; k += 2)
    if (pulse(t, T, 1 + (k % 3), hash2(k, 5, 1), 0.15)) r.fx.rect(BRIGHT[k], BRIGHT[k + 1], 1, 1, STAR[2], 0.6);
});
```

- **Bands**: 6–10 tones for a full-height sky (`curve` > 1 packs them toward the horizon); `warp` 5–8 px; seams ≤ 6 px.
- **Clouds**: wide cells ([90–140, 12–24]) for banks and streets, taller ones for towers; two fields at two heights
  read as depth (the lower one lighter, smaller). Lit tones face the light; never outline them. Clouds the sun models:
  `heaped()` on a plane in front, `sheeted()` for torn ones (`paintLobes`). A painted sky does not take the scene's light.
- **Stars** are the one lone-px exception. Keep them off clouds and the horizon glow (`mask`), thin toward the
  horizon (`fade`). The bright ones get `emis` 90 (option `emis`) and bloom a little: if they swell into round blobs,
  lower `emis` (≤ ~60, `light.md` §15) or `env.bloom.emissive`.
- **A sheet of light** that moves: `fx.veilPath` (§8.18). Small clouds that drift: `lie({ box })` (`life.md` §2).
- **Glow direction.** The glow moves the tone index toward the BRIGHTER end of `tones`, whatever the order. A sky that
  is brightest at the top (under a water surface, inside a cave mouth looking up, fog lit from above) needs nothing
  special: list its tones top → bottom (bright first) and the glow still brightens. `glow.toward: 'dark'` darkens
  instead (a storm core, a shadowed patch). On a Plate (tone INDICES, §8.23) the list is just numbers: say
  `toward: 'end'` or `'start'`.
- **Big empty stretches** of sky (more than ~a third of the frame) need large soft structure, wisps and distant
  silhouettes, not more noise: §8.21.

**A disc behind things (moon, sun, planet)** must read as ONE whole body. Painted first and then covered by fog-toned
cloud plates, a noise-masked fog band and tree crowns near its value, it comes out chopped into blotches.

| what crosses it | do | never |
|---|---|---|
| haze, a cloud wisp, a fog band | paint it INTO the disc: `discBody(…, { haze: (x, y) => density, hazeTo: 1 })` with the density the clouds beside it use; keep those clouds off the disc's px | opaque plates or a masked band over it in tones near its value |
| silhouettes (a branch, a ridge, a roof) | one or two clean shapes in the darkest 2 steps of their ramp, crossing its edge rather than its middle | fog-toned crowns or trunks over it (they read as holes); many thin crossings |
| a per-frame veil | keep it off the disc, or `dither: 0` there | a dithered veil edge across the rim |
| its reflection | mirror the sky into the water BEFORE painting the disc; lay its path with `streakField` (`focus` under it) | a mirrored second disc |

Check it after the bake: `discCover(baked.buffers.sky, [the buffers in front], x, y, r, DISC_RAMP)` → `pieces` ≤ 2 and
`nearValue` ≤ 0.1.

### 8.10 How a picture ends at its edges

Most pictures need nothing there: the ground runs out, the sky goes on, and the edges are the calmest place of the frame.
**No dark corners at the foot unless the user asks for them** (then write `Edges: dark corners` into DECISIONS.md): that
frame is on every picture of this kind, and it takes the darkest value away from the subject. When something must
hold the eye, take ONE of these, on ONE side, in the scene's own stuff. `closeShape(way, { w, h, to })` gives the first six as
a shape for any material (`ref.mjs api closeShape`):

| way | what it can be | tone |
|---|---|---|
| `side` | one upright mass cut by one side of the frame: a trunk, the end of a wall, a curtain | the middle steps of its ramp |
| `over` | something from above, deepest off the middle: eaves, a bough, an awning | the middle steps |
| `foot` | the ground comes nearer on one side and falls away to nothing: a bank, a table's edge | the ground's own |
| `lead` | a path, a furrow, a rail, a wake that enters at a corner and narrows toward the subject | a step lighter |
| `veil` | mist, spray, blossom, dust along the foot, its top in lobes | the lightest steps |
| `cast` | the shadow of what stands outside: a window's bars, branches (`clip`: the ground) | the play plane, a step down |
| no shape | fewer marks and less contrast toward the edges; a figure at the side that looks in; a colour only the middle has | |

What stands in front of the play plane:

- **Depth** z .2–.26: lit at a share of the key (`fgLight` .1 at z .18 rising to full at .28), its `litRamp` in the palette, `occ 0`. Under
  z .18 every px is one flat ink with `env.frame`: detail there never shows.
- **Area** 20 % of the frame at most, never over the action, a jump or a path.
- **Edge** broken every 30–60 px: a notch, a gap showing the scene, a part standing out. It holds shaped parts, never round blobs
  or one flat band: `frameRock`, `frameMember`, `frameRail` and `frameLeaves` give each part its own normal (`ref.mjs api paint/frame`).
- **In a dark scene** a weak key cannot model it: rim it from a light near it (a soft `'point'` whose edge grazes it), or paint it as
  ink in two or three unlit tones (§8.30) with a lit edge row toward the light. Ink that must hold one exact tone under any light takes `unlit: true`
  (`light.md` §18).

### 8.11 Fog and haze

Atmosphere is not painted: fog hazes everything behind the play plane by depth (24 / 48 / 70 % at BG1 / BG2 / BG3),
shafts add frozen god rays from a source anchored in far-layer px (`env.well`). Mist, smoke and dust walls that have a shape or
move are volumes (§8.18). Put the fog colours (or near neighbours) in the
palette. Plane tones + full fog add up: use `planeTones(…, { strength: .5–.6 })` with fog on.

**Fog lying in bands** (on water, in a valley, between rows of trees) is a FORM, not one flat mid-tone area. `sheeted({ from: 'bottom' })`
(`paintLobes`) paints it on a layer of its own between two planes, so what is behind sinks into it and what is in front stands out of it: 3–4 tones a
step apart, the thinnest the lightest, the dense one a step over what is behind it. Mist that moves (`createLobes`): `lie({ ground })` fills the
hollows of a line, with `low` it lies on all of the ground and thins with height, from the side or from above: what stands in it
is veiled at its foot and clear at its top, and `fx.part` opens it round a walker (`life.md` §3).
- **Fog that changes during play** (it rolls in, thins at dawn): recolour the baked bank with `createToneClock` (keys =
  the same Plate, thin → thick colours, §8.23), change env fog and light with the env blend (`references/light.md` §17).
  A per-frame veil for the moving part is drawn BEHIND the actors: `fx.style({ z: Z.WALL − 0.01 })`. A veil at
  `z: 0` lies over the actors and greys them.

| fx style | what it does | use it for |
|---|---|---|
| `z: 0` | on top of everything, actors included | glints, sparks, marks over the action |
| `z: Z.WALL − 0.01` (or a layer's z) | hidden behind anything nearer: actors stay whole | volumes, beams, fog in the play band |
| `lit: true` | × the scene light at the px (ambient, key, GI): in the dark it vanishes | dust or smoke in lit areas |
| `lit: false` | its own colour | reflections, ripples, glows, marks that must read at night |

### 8.12 Light with an emitter

A light = emissive px (what you see glow) + an `addLight` (what it lights) + bloom (the air round it). `createLamp` and
a mass that burns (`tongues()`) do all three, steady, kindled or flickering (`life.md` §2–§3). By hand: flicker the emitter's own px, keep its GI
level constant (`emisGIOcc`) and the swing of the cast light within ±5 %, smooth: a whole room that steps visibly reads as a
strobe. A big emitter (a window, a screen, a dial): `addAreaLight` ON its frame, with `floor` its picture where it falls (`light.md` §7).

### 8.13 Particles

`createParticles` is deterministic per seed and call order; its types are numbers you write. Marks bound to lit places
(`hovering`), planned bursts (`staged`), bursts from gameplay events (`bridgeLife`): `life.md` §2–§3. Marks ≥ 2 px,
emissive ones tiny. `drawInto(…, { add, emit: r, flash: pools })` lets steady embers light the room and bursts flash
(`light.md` §8). `push: field` makes a type ride a Field (`motion.md` §4). `ps.draw(cb)` hands a mark of your own its age, a
random number it keeps and its velocity: a leaf that turns, a flip-book, a streak (`ref.mjs api particles`).

**Seamless loops.** Under `createLife({ loop: T })` every kit closes by itself: motes, ash or plankton are numbers and a look of
your own (`createMarks({ go: falling({ speed, sway }), look })`). What comes off one thing, also without a life: `shed`, its look
hoisted. A pool that has to hit things: `createStitch` (`life.md` §4).

**Air can be switched off.** Draw motes, dust, weather and drifting volumes under `fx.style({ air: true })`: `fx.skipAir = true`
drops them and keeps every glow, so a rigid-light check can look at the background without them.

### 8.14 A baked px that changes state

A sign switches, a tile breaks, a stain spreads: edit the CPU buffer (`baked.buffers.<name>`), then
`renderer.updateLayerRect(name, x, y, w, h)`. Behind the play plane keep changes in time to switching emitters
(`createEmitterSwitch`, `light.md` §17). Strands, banners and grass are kits (`life.md` §2).

### 8.15 Reflections; a far or baked liquid

Water on the play plane, clear or opaque, with ripples, foam and a current: `createMedium` with the way `cut`; looked into from above (a
pond, a puddle): `above`; open water seen at a slant: `slant`; a brook, a gutter: `bed`
(`life.md` §3). This section is for what is baked: a far sea, a wet street. A liquid, wet or polished surface is a
material with `light: { reflect, receive, gloss }` plus a reflection of each plane in that plane (`references/light.md` §19),
moved by a field (`references/motion.md`, Fields). Without those three it reads as a painted band. A recess painted after its
surround needs `brush({ ztest: false })`.

**Reflections.** Still water shows the SKY (lighter) with the silhouettes darker in it, and every light as a broken
vertical streak. Each depth has its OWN waterline: a far shore's reflection hangs from the far waterline and moves with
the far layer. So:

| what reflects | how | why |
|---|---|---|
| the sky | `reflectBand(sky, sky, …)` from the horizon to the bottom of the sky layer | it is the water's base colour everywhere |
| each background plane | `reflectBand(L, L, …)` below ITS waterline, in its own px, a step or two darker (`tone`) | one baked mirror in the play layer moves at parallax 1 under far things that move at .25–.75: it slides |
| what stands on the near waterline and moves (actors, a floating platform, posts, lamps) | `fx.mirror` per frame, `src` = the play band | baked, it cannot follow a bob or a walk |
| lights | `fx.streak` under each, as long as the light is high above the water | |

Leave the play layer EMPTY over open water (or paint only its own reflections and marks): every nearer layer that
paints water rows hides the reflections of the layers behind it.

```js
const WLINE = { far: 220, mid: 250, near: 300 };  // waterline of each plane (layer px; fixed camera)
STAGES.push({ name: 'reflect', paint(ctx) {  // after the planes are painted
  const down = createStepper([STONE, EARTH, LEAF, SKY]), seed = ctx.seed;
  const S = ctx.layers.sky, F = ctx.layers.far, M = ctx.layers.mid;
  reflectBand(S, S, { x: 0, y: WLINE.far, w: W, h: H - WLINE.far, srcY: WLINE.far, gap: 0, jitter: 0, emis: 0.4 });
  reflectBand(F, F, { x: 0, y: WLINE.far, w: W, h: 40, srcY: WLINE.far, tone: (c) => down(c, -1), gap: 0.4, seed });
  reflectBand(M, M, { x: 0, y: WLINE.mid, w: W, h: 70, srcY: WLINE.mid, tone: (c) => down(c, -2), gap: 0.35, seed });
} });
const ROLL = [0, Math.round(1.5 * T)];  // each break changes at a moment of its own, 1.5 times a second
const MIR = { row: 1, jitter: 1, gap: 0.45, run: 14, roll: ROLL, stretch: 1, src: [Z.FRONT - 0.05, Z.WALL], seed: 4 };  // hoisted
FRAME.push((r, t) => {
  ROLL[0] = cycle(t, T, 1) * ROLL[1];
  const bob = Math.round(1.2 * wave(t, T, 2)), top = WLINE.near - 5 + bob;  // a platform rides 1–2 px
  r.batch.style({ z: Z.PROP, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat' });
  for (let y = top; y < WLINE.near; y++) r.batch.rect(200, y, 40, 1, y === top ? EARTH[5] : EARTH[3]);  // cut at the line
  r.fx.style({ blend: 'alpha', lit: false, gain: 1, z: Z.PROP + 0.02 }).mirrorStyle(MIR)
    .mirror(0, WLINE.near, W, H - WLINE.near, WLINE.near, 0x8090b0, 0.85);  // tint: darker, cooler than the thing
  r.fx.style({ z: 0 }).rect(198 - (bob > 0 ? 2 : 0), WLINE.near, 44 + (bob > 0 ? 4 : 0), 1, SKY[4], 0.8);  // contact line
  for (let k = 0; k < 16; k++) {  // ripples: UNLIT, in the sky's lighter tones
    const y = WLINE.mid + 6 + Math.floor(hash2(k, 7, 1) * 100), x = Math.round((hash2(k, 8, 1) * W + cycle(t, T, 1, hash2(k, 9, 1)) * 40) % W);
    if (pulse(t, T, 2, hash2(k, 10, 1), 0.7)) r.fx.rect(x, y, 4 + Math.round((y - WLINE.mid) / 10), 1, SKY[4], 0.7);
  }
});
```

- **`fx.mirror(x, y, w, h, srcY, tint, alpha, phase)`** copies the frame as the composite left it: a px d rows under
  `srcY` shows row `srcY − 1 − d · stretch`, rows shifted by up to `jitter` px, a share dropping out toward the bottom
  (`gap`). The breaks change one by one (`roll`), or all at once with a whole `phase`: that glitters. `src: [z0, z1]` copies only
  px of that depth band; `style({ z })` keeps it off things nearer than the water. Emissive lamps come along, the bloom round
  them does not.
  With `run: 0` a row drops out WHOLE: a ripple under a person, a ruled bar under a skyline or a bridge; 14 px breaks it up.
  Ice, polished stone: `gap: 0, jitter: 0` and a constant `phase` (`still: true` on the baked calls).
- **Ripples on dark water are reflections, not lit surfaces**: `lit: false`, coloured from the sky (or the light) they
  reflect. Drawn `lit: true` they are multiplied by the night light and vanish.
- **Floating things.** Cut them at the waterline (draw only the rows above it), or, over water painted on the play
  layer, draw them at a z just FARTHER than the water: the water hides the part under the line. A 1 px lighter contact
  line that widens when the thing sinks, and its reflection (`fx.mirror`) bobbing with it, sell the float.
- Order in the bake: sky, then silhouettes (`tone` one or two steps darker), then near edges. A light h px above the
  water reflects h px below it. `keep(x, y)` limits a reflection to a puddle's mask. `stretch` > 1 compresses the
  image toward the line: a strip h px deep seen in SECTION shows only h × stretch px above it, so a thin one sets
  `stretch` = px of scene to show / px of strip, or it mirrors just its own bank (`light.md` §19).
- Wet ground (no standing water): only short streaks under lights (≈ the light's height × 0.3), no mirrored silhouettes.
- **Open water** (a large share of the frame) is a calm area: mirrored sky plus soft swells, swell lines, a lit path,
  shimmer and caustics (§8.21).
- Add the streak colour mixed over the water (`veilTones(…, 'add')`) to the palette.

### 8.18 Soft volumes and beams

**A kit first** (`life.md` §2): steam, spray, smoke with a shape, a mass that meets walls, wind and heat, mist over a ground, a front that
rolls: `createLobes`; a front of weather `createMarks({ go: falling() })`. By hand: a bank you place yourself, a wall of dust, a curtain, a beam.

A soft volume fails through the palette snap in three ways: alpha discs turn into rings, noise drawn as rects turns
into blocks, and a thin colour over a saturated one snaps to an unrelated hue. `fx.veil` / `veilRect` / `plume` / `veilPath` draw
it the way this style needs: a DENSITY (shape falloff × noise) resolved to 2–4 FLAT levels, the seams between levels an
ordered dither anchored to the layer, the edge that faces the light a step brighter. Its colours: `veilTones`.

| knob (`fx.veilStyle`) | mist bank | smoke / steam | dust wall, a front of weather | light sheet |
|---|---|---|---|---|
| shape | `veilRect` wide, low | `plume` (base → top, r0 → r1, `bend`, `fade`) | `veilRect` tall | `veilPath`, or `veilRect` with `hem` |
| `cell` | [48–64, 8–10] | [10–16, 10–16] | [24–32, 18–24] | [5–14, 90–200] |
| `levels` / `grain` / `edge` | 3 / .75 / .9 | 3 / .7 / .55 | 4 / .8 / .35 | 3 / 0–.1 / 0 |
| `streaks`, `soft` | 0 | 0 | 0 | .5–.8, 6–10 |
| `shade` (lit side) | 0 | .3–.4 | .4–.5 | 0 |
| blend | alpha, `lit: true` on the play plane | alpha, `lit: true`; steam / spray `absorb` .2–.4 | `mix` when its hue is far from what it covers; `core` 1 to hide what is behind | `add`, `lit: false`, `z: Z.SKY` |

```js
// volumes: a bank of mist held to a ramp, and a curtain of light on a line. MIST: a ramp of the palette, dark to light
const GLOWC = 0x80e0c0, MISTV = { levels: 3, cell: [56, 9], grain: 0.75, edge: 0.9, wrap: 8, seed: 1 };  // hoisted: no object per frame
const BANK = { ramp: 'MIST', blend: 'alpha', lit: false, z: Z.BG1 - 0.01, air: true }, SHEET = { ramp: null, blend: 'add', z: Z.SKY };
const REACH = [130, 64, 9], ALPHA = [0.25, 0.35, 0.45];  // three times: a tall faint one, the body, a bright foot
const SHEETV = { levels: 3, cell: [14, 200], streaks: 0.6, grain: 0, edge: 0, soft: 10, seed: 3 }, LINE = new Float32Array(5 * 12);
RAMPS.push(MIST, veilTones([SKY[1], SKY[2]], GLOWC, [0.08, 0.16, 0.3, 0.5, 0.8], 'add'));  // levels × alpha, over what is behind
ENTER.push((r) => r.registerRamps({ MIST }));  // once
FRAME.push((r, t) => {
  r.fx.style(BANK).veilStyle(MISTV)
    .veilRect(-20, 250, W + 40, 36, MIST[4], 0.6, (-t / T) * 8 * 56, 0);  // drifts one wrap per loop
  r.fx.style(SHEET).veilStyle(SHEETV);
  for (let n = 0; n < 3; n++) {
    for (let k = 0, s = 0; k < 12; k++) {  // x, y, how far it reaches up, the way along the line, strength
      const i = k * 5, y = 150 + 14 * Math.sin(k * 0.8 + (t / T) * Math.PI * 2);
      s += k ? Math.hypot(48, y - LINE[i - 4]) : 0;
      LINE[i] = 60 + k * 48; LINE[i + 1] = y; LINE[i + 2] = REACH[n]; LINE[i + 3] = s; LINE[i + 4] = 0.5 + 0.5 * Math.sin(k * 0.5) ** 2;
    }
    r.fx.veilPath(LINE, 12, GLOWC, ALPHA[n], 0);
  }
});
```

- **Held to a ramp** (the mist above): the simplest way through the snap. `r.registerRamps` once, then `ramp`: every px
  the volume touches ends as a step of that ramp, picked by lightness, over any background and between two palettes. No
  veil mixes to plan. The hue behind is lost, so glass and light stay with `veilTones`. Fade with `thin: 0..1` (drops
  marks), not alpha. A sheet that scrolls at its own rate also says `parallax`.
- **Levels, not gradients.** 2–4 levels; `dither` ≤ 0.3 of a level (wider reads as a checker over a slow gradient).
  `alpha` is the top level's opacity: the levels are alpha × 1/n … n/n.
- **Through the snap.** `alpha` mixes toward the volume colour: give the palette `veilTones(behind, color, levels)` for
  the colours it covers. `add` brightens and shifts hue over saturated colours: for light only, with its own mixes.
  `env.grade.dither` 0 keeps the levels flat.
- **Hue-safe air (`blend: 'mix'`).** A volume far in hue from what it covers (ochre smoke over a blue sky, a
  cyan beam over violet, red haze over green) goes grey-violet midway with `alpha`, even with every mix in the
  palette: that IS the linear mix. `fx.style({ blend: 'mix' })` draws `mixAir`: lightness mixes by the level, the
  hue stays the volume's own (close hues still mix normally). Palette: `veilTones(behind, color, levels, 'mix')`.
  It reads the frame before the fx pass: two `mix` volumes that overlap do not stack (the later one wins), and it
  writes opaque px (no `lit` falloff through it).

| air term | drawn by | its palette entries |
|---|---|---|
| fx volume (mist, smoke, a dust wall, a curtain) | `fx.veil` / `veilRect` / `plume` | `fx.style({ ramp })`, or `veilTones(behind, color, levels × alpha, 'alpha' \| 'add' \| 'mix')` |
| engine haze / god rays, depth fog | `env.shafts`, `env.fog` | `airRamps(behind, env, { fogAt })` (`gfx/palette.js`, `light.md` §14) |
| glints, caustics, streaks (light) | `fx.streak` / `fx.caustic` / additive rects | `veilTones(behind, color, levels, 'add')` |

- **A sheet on a line** (a curtain of light, a burning hedge, dust along a track; a reach below 0 hangs: spray under a lip):
  `fx.veilPath(pts, n, color, alpha, drift)`, points of `[x, y, reach, along, strength]`. Let `along` grow by the line's true
  length, faster than x where it runs toward the viewer: the streaks bunch there and stay on the cloth while the points move.
  Raise `strength` there too. Flames: `grain: .75`. Lay it two or three times: a tall faint colour, the body, a short bright foot.
- **A straight sheet with one bright edge** (a force field, a row of gas flames): `veilStyle({ hem: 10 })` on a `veilRect`, blend
  `add`, a tall `cell`: the lower edge is sharp and shines, rays fall off upward; below 0 it is the upper edge. A sheet lights
  nothing: add a light where it falls (`env.gi.sky` for a whole sky). `fx.mirror` shows no fx: draw the reflection as a second
  sheet, points flipped about the waterline, `hem` or reach negated.
- **Motion.** `ox` / `oy` move the noise, not the shape. Games: drift by time. Loops: `wrap: n` makes the noise repeat
  every n cells, so a drift of n × cell per loop is seamless (both axes); or move the offset round a circle.
- **Lit.** `lit: true` multiplies by ambient + key + GI at each px (dark in shadow, warm by a lamp whose `gi` > 0;
  the analytic `'point'` term is not in it, light.md §7): play-plane volumes. `shade`
  is the volume's own form: the edge facing `light` × (1 + shade), the far edge × (1 − shade).
- **Vapour in weak light.** A lit `alpha` volume lays a grey film wherever the light is weak; an unlit one is a flat pasted-on
  white. Vapour scatters light: `lit: true` with `absorb` .2–.4 adds its lit colour but dims the scene behind only by
  alpha × absorb, so it glows by the lamp and stays clear in the dark. Palette: `veilTones(behind, c, levels, 'scatter', absorb)`
  with c = the volume colour × each big light's colour.
- **A volume that must HIDE what is behind it** (a dust wall in front of clouds, a smoke mass over a sign): `alpha` 1
  and `veilStyle({ core: 1 })`: inside the rim the density never drops below the top level, the body's border wobbles
  with the noise and the rim stays carved. Without `core` the noise carves holes everywhere, and with `blend: 'mix'`
  each hole keeps the lightness of what it covers (the cloud shows through). The solid body is one flat colour: lay
  billows over it with a second, lighter veil (`core` 0, alpha .4–.6). Emitters behind it still bloom through (bloom
  weighs the G-buffer's emissive byte): switch them off or keep them out from behind it.

**Beams: engine light or an fx overlay.** Light that must land on things (a pool on the floor, a lit actor in the
beam) is engine light: `env.shafts` for haze outdoors, a lamp for its beam in the air (`light.md` §2), a soft
`'point'` light (or area light, `light.md` §7) at an opening and a second one where the beam lands. An fx beam is only the
visible air. Hard additive triangles at z 0 read as a pasted overlay and cross the actors. Draw still air as a volume:

| knob | value | why |
|---|---|---|
| shape | `plume(opening → landing, r0 → r1)`, r1 ≈ 1.5 × r0 | a column that widens, not a wedge with ruled sides |
| `turn` | `'axis'` | the noise cell's long side follows the beam: streaks ALONG it |
| `cell` / `grain` / `edge` | [6–8, 60–80] / .4–.5 / .9–.95 | soft sides, a few long streaks, no hair |
| `levels`, alpha, `fade` | 3, .3–.4, .5–.6 | thins toward the landing in flat steps |
| style | `blend: 'add', lit: false, z: Z.WALL − 0.01, air: true` | only over the back wall: actors in front stay whole; rigid checks can drop it |

- **A beam that turns or slides while you watch** is a lamp's (`light.md` §2): the dithered rim of a volume boils.
- **Behind the play plane** (a bank on a far layer): `parallax` = that layer's parallax, the shape placed with
  `liveFromLayer` (§8.19) and `z` just nearer than the layer. Noise, dither and shape then scroll with the layer and pass
  `scripts/rigid.mjs` (measured: 0.00 % light change; the same bank anchored to the play plane: 7 %).
- Static haze stays the engine's fog (§8.11); a volume is for what has a shape or moves.

### 8.19 Per-frame things on a background layer

A blinking window on a far building, a cart on a far road, a bird over a distant ridge, smoke from a far chimney:
draw them per frame where their layer px lands for this frame's camera, with that layer's z so nearer layers cover
them. Then they scroll exactly with the layer and stay rigid.

```js
const P_MID = { x: 0, y: 0 };
FRAME.push((r, t) => {
  liveFromLayer(P_MID, 200, 120, PARALLAX.BG2, r.camera);  // layer px (200, 120) of the 'mid' layer
  r.fx.style({ blend: 'alpha', lit: false, gain: 1, z: Z.BG2 });  // an opaque palette colour: survives the snap
  if (pulse(t, T, 3, 0, 0.5)) r.fx.rect(P_MID.x, P_MID.y, 3, 3, GLOW[2], 1);
});
```

- With a fixed camera at (0, 0) the result is the layer px itself; the call makes the code right for any camera.
- An actor that lives on a far layer: move it in that layer's px, convert per frame, draw it with the Batch at that
  layer's z (`styleZ`), scale its size and value like the plane (smaller, fewer tones, hazed: `planeTones`).
- `liveToLayer` inverts the mapping (which layer px is under a world point). `layerToWorldX / Y` (anim) are the same
  formula as scalars (`characters.md` §6.3).

### 8.20 Seamless pans (a loop whose camera travels)

A loop can scroll one way: the camera travels `dx` px per loop and jumps back at the seam. That is seamless when every
layer repeats with period p × dx (p = its parallax). `loopPan` checks the numbers and drives the camera; `tileLayer`
and `ridgeline({ period })` make the layers repeat.

```js
const pan = loopPan({ T, dx: 1280, parallax: [0, PARALLAX.BG3, PARALLAX.BG2, PARALLAX.BG1, 1] });  // throws if p·dx is not whole
// the sky's layer: parallax 0 (it never moves); the grid (and its rects) W + pan.dx wide. Every other
// layer: paint one period, then tile it (this stage runs last).
STAGES.push({ name: 'tile', paint(ctx) {
  const far = ctx.layers.far, A = new Plate(far.w, far.h);
  ridgeline(A, { base: 0.5, amp: 0.2, tone: 2, lit: 3, seed: ctx.seed, period: pan.period(PARALLAX.BG3) });
  A.flush(far, [STONE[3], STONE[4], STONE[5]]);
  for (const name of ['mid', 'near', 'play']) tileLayer(ctx.layers[name], pan.period(ctx.defs[name].px));
} });
// camera: scene.camera.interp = (alpha, out) => pan.at(clockSeconds, out)  (formats.md §5: a camera from the clock)
```

- Things that cross the seam of a layer: paint them at x and x + period (or paint by `x % period`), then tile.
- **Kits**: `createLife({ pan })` with this same `pan`. What stands on the land (a chimney's smoke, a swarm, lamps, reeds, on any
  plane) is drawn and lit wherever a copy of it is in view; snow and rain hang in the air of the land and pass by. What goes with
  the camera (the smoke of a train it follows, flies before the lens) is attached to it: `life.attach(smoke, life.camera)`, its px
  those of the screen. A gust `front` repeats when `speed × every` goes into `dx`. A kit that changes px of a layer (a painted
  part, a warp) has one place: add one for each repeat its layer holds, at `x + k * pan.period(p)`.
- Actors, lights and fx you draw yourself on a repeating layer: the copy nearest the view, `wrapNear(x, cam.x + W / 2,
  pan.period(1))` (for a layer of parallax p use `cam.x · p + W / 2` and that layer's period). A walker in a pan crosses k whole
  periods per loop (k = 0: it walks with the camera).
- A lit thing that rides with the camera (a coach, a boat) slides under light that hangs on places of the world: `lights:
  { wobble: 0, breath: 0 }`, or the borders between its tones crawl.
- Weather sheets of your own: `span = pan.span(p, W)`, plus `pan.drift(p, span) · t / T` on every position. Veils behind the
  play plane: `wrap` × cell = a divisor of that layer's period.
- Choose dx so the farthest tiled layer's period is ≥ 1.5 views (a 160 px period repeats visibly), or put it at
  parallax 0. Background light must repeat too: avoid light terms placed in far-layer px (`env.well`, shaft sources)
  unless they repeat. `record.mjs --check` takes the camera's travel out and names a JUMP at the seam, with its place.
- Cheaper alternative: an out-and-back camera (eased there and back): no tiling, but the motion reverses.

### 8.21 Calm big areas

Any open expanse that covers a third of the frame or more goes dead as one flat colour, and noisy as speckle. It
reads rich with five things, whatever the expanse is:

1. **Large soft shapes** in 2–3 close values with clean, narrow seams (`softField`, or a slow pattern at a large
   cell on the surface itself).
2. **Lines that follow the surface**: marks laid in the surface's own coordinates, so they pack toward the horizon
   when it recedes (`streakField`, or `patternOf('streaks')` on a `formPlane({ horizon })`).
3. **Distant silhouettes** a step off the haze (`planeTones`, `veilTones`), on the plane behind.
4. **Light that moves over it** (`fx.shimmer`, `fx.caustic`, a lit path under a light) or, where the surface
   mirrors, its reflection moved by a field (`light.md` §19). Still water one looks down into: `createMedium`, the way `above`.
5. **A few sparse motes** (`createMarks({ go: shed({ path: [[W / 2, H / 2]], box: [W, H], count: 12, life: 6, speed: [1, 3], size: 2 }),
   colors: PALE, alpha: [0, 0.8, 0], style: { air: true } })`).

| element | settings that worked, relative to the frame | fails when |
|---|---|---|
| soft shapes (`softField`) | 3–4 tones, `amp` 1.2–1.5 steps; cells about half the short side wide and a 25th tall on a receding surface, a third by a tenth on an upright one; `seam` 2 px | `amp` > 2 (camouflage); cells under a sixth of the short side (noise) |
| surface lines (`streakField`) | `gap` 2 to 8–10 px, `len` up to a ninth of the short side, `density` 0.1–0.2, one lighter and one darker step | density > 0.3 (a ruled grid); 1 px dashes |
| a lit path | `focus` under the light, `boost` 6–8, the two brightest steps | wider than about an eighth of the view |
| silhouettes | 1–2 tones a step off the haze | more than 3 values, or detail finer than 2 px |
| shimmer (§8.22) | `row` 1, `amp` 1 over the open area; `amp` 2 on a lit path | `amp` ≥ 3 (the picture tears) |
| caustics (`fx.caustic`; under clear water the `net` of `createMedium` drives it) | blend `add`, `width` 1, `fade` with depth; cells squashed where the surface is seen at a slant | `width` > 2 (a fill); on a surface no moving medium lights |
| motes | `S.count(6)`–`S.count(20)` in view, 2 × 1 px | more than about 30 as at 640 × 360, or 1 px |

- **Which plane it lives on.** A far expanse that takes its colour from the backdrop is painted on the backdrop's
  layer (colours stay exact, and it scrolls with it); a near one goes on its own lit layer (`occ` 0) with `litRamp`
  colours.
- **Moving light on it is light**, not paint: per frame, additive, anchored to the layer (`parallax`) so it stays
  rigid; it fades by dropping whole stretches of line, never by alpha.
- **A plain far plane or a wall of haze**: `softField` on a Plate with 2–3 indices, flushed with `planeTones` (§8.7),
  plus silhouettes one step off the haze.

### 8.22 Bending the picture (a shockwave, glass, heat, a mirage, a wobbly pane)

`r.lens('ring' | 'disc' | 'wave' | 'swirl', x, y, a, b, amp, phase, o)` shows the finished picture, sparks and glow
included, from a few whole px away: a shockwave, a drop, a water surface, a portal.

```js
FRAME.push((r, t) => {  // a blast at (320, 200) in second 3: the picture bends round it, the screen goes white for a moment
  const k = (t - 2.9) / 0.5;
  if (k > 0 && k < 1) { r.lens('ring', 320, 200, 20 + 150 * k, 22, 6 * (1 - k)); r.flash(0xffffff, 0.7 * (1 - k) ** 4); }
});
```

`r.flash(color, amount, 'light')` adds to the light of the scene instead (lightning over a landscape). The picture as a
camera or a tube shows it: `env.screen { vignette, chroma, scan }` (`ref.mjs env screen`). The vignette takes any `color`, centre
`x, y` and `radius`: red edges, a white dream, an iris.

**Hot air** over a road, a desert, a roof, a fire: `r.lens('heat', x, y, a, b, amp, phase, { up, cell })`. Rows slip sideways, columns
stand a px higher or lower, so a level edge (a horizon, a shore) shivers too, and the fx of the frame with it. **A mirage** is the low
sky lying on the hot ground, and what stands there upside down in it. On a far plane, in this order:

```js
const HOT = { up: 1, cell: 40, edge: 0.4, z: Z.BG2 - 0.03 };  // z: what stands nearer stays still
const POOL = { levels: 2, cell: [44, 4], grain: 0.3, core: 1, wrap: 4 }, DEEP = { src: [Z.BG2 - 0.02, Z.BG2 - 0.008], gap: 0.45, stretch: 1.4, run: 12 };
const LOWAIR = { ramp: 'LOW', blend: 'alpha', lit: false, z: Z.BG2 - 0.004, air: true }, UNDER = { ramp: null, z: Z.BG2 - 0.006 };
ENTER.push((r) => r.registerRamps({ LOW: SKY.slice(-4) }));  // the colours of the sky just over the horizon
FRAME.push((r, t) => {  // 1. pools of them, long and thin
  r.fx.style(LOWAIR).veilStyle(POOL).veil(220, 206, 140, 8, SKY[SKY.length - 1], 1, (-t / T) * 4 * 44, 0);
  r.fx.style(UNDER).mirrorStyle(DEEP)  // 2. walkers drawn at z BG2 − .012, their feet on row 204: px of that depth alone
    .mirror(90, 205, 260, 14, 205, 0xffffff, 1, Math.floor((t / T) * 48));
  r.lens('heat', W / 2, 200, W / 2, 34, 1.3, (7 * t) / T, HOT);  // 3. the air bends all of it
});
```

- `amp`, `up` 1 to 1.5 px (≥ 3 tears), `cell` 30 to 60 far off, 10 to 16 right over a flame. `phase` has period 1: about once a second; a
  loop passes `k · t / T` with whole k. On a layer that scrolls: `liveFromLayer`, and that `parallax`.
- `fx.shimmer(x, y, w, h, amp, phase)` (`shimmerStyle`) shifts rows of the scene alone, as it was BEFORE the fx pass: flames and
  sparks stand still before it. With `fx.style({ z })` > 0 only px farther than z move. Two that overlap do not stack.
- Both are AIR (`rigid.mjs --noair`) and bring no new colours: a shifted px is still a palette colour.

### 8.23 A sky that changes over time (dusk falling, a storm coming, a day cycle)

A baked sky cannot be re-lit, and an fx rect darkening it turns its bands into off-palette mush. Paint it as TONE
INDICES on Plates, one Plate + colour list per KEY (day, dusk, night), and let `createToneClock` recolour the baked
layer in place between keys: each px switches from key A's colour to key B's at its own dither threshold, the switch
travelling through the layer as a narrow dithered front. Only changed rows are re-uploaded (`updateLayerRect`: no
re-freeze). Every px always shows an exact palette colour. The code: `ref.mjs api paint/clock`; put every key's colours in the
palette (3 keys × 8–12 tones).

- **Keys.** Same Plate size for every key. Plates may differ (the glow sinks with the sun: `glow: { …, toward: 'end' }`, clouds
  thin out); a tone 0 px is left as it is. Clouds: `mottled()` (`paintLobes`) onto the same Plates with their own indices after the bands.
- **Front.** `sweep` 0 = an even dissolve of the whole layer (reads as a checker mid-way), 0.8–0.9 = a seam of
  1/5–1/10 of the layer moving `dir` ('down': dusk comes from the top; 'left' / 'right': a front crossing).
- **Water that mirrors the sky**: give the mirrored rows their own clock with `dir: 'up'` (split each key Plate at
  the waterline; `o.y` places it), so each mirrored row turns with the sky row it shows.
- **Far planes** follow with their own clock (keys = the same Plate, colours = `planeTones` per key). Lit planes follow
  through the env (`sun`, `ambient`: read every frame). Keep the [bg] env fields (`fog`, `shafts`, `sky.glow`)
  constant: changing them re-freezes the background; change the far planes' colours with a clock instead.
- **On the changing sky, draw per frame** what a key cannot hold: stars (positions from your own hash list, shown by
  count `hash < visibility`, never dimmer), the sun / moon disc and its glow (`fx.circle` + `fx.glow` at `z: Z.SKY`),
  windows that switch on (`createEmitterSwitch`, `light.md` §17).

### 8.24 A bright open exterior (high key: open land, a big sky, distant ranges)

A bright day goes thin in three ways: a big flat sky, far planes washed into pale boxes by fog, and no darks. It
reads rich with: (1) a VALUE ANCHOR per plane (a lit mid plane, far planes a step apart, the sky above
them); (2) DARKS at the subject (its shade sides, what lies in its shadow), not in the corners (§8.10); (3) far silhouettes a step off the haze, each with its own
HUE and modelled by the key; (4) cloud MASSES lit from one side at two heights; (5) detail massed at the focus,
calm stretches between.

| plane | build | value / hue |
|---|---|---|
| sky (z 1) | `skyGradient` 8–10 tones, `curve` 1.3, a glow toward the sun; `mottled()` twice (high thin streets `cell` [170, 10], a heaped band [120, 34] with bellies); a low `heaped()` bank on the horizon behind the ranges | deep at the top, pale at the horizon; cloud shade a step under the sky, lit tops the brightest values |
| far range (BG3) | the UNION of two `ridgeline`s (`freq` .003 and .009, `slope` 2–3): peaks of different heights, never a row of teeth; bare tops on the highest only; `reliefNormals` + `ledges` every 14–18 px, `shadeNormals` | a step under the horizon sky, cool |
| middle range (BG2) | rounder, lower, forested | its OWN hue (greener or warmer), a step darker |
| near hills (BG1) | broad; tree lines and hedges (`scallopLine`, small `rMin`/`rMax`) | darker and more saturated still |
| land (play) | seen from above: normals UP (`ny` −.7) and `occ 0`, or the key leaves it in half light and its body casts shadow over itself; fields as wide strips taller toward the viewer, each tilted ± .25 in `nx` so the LIGHT makes the patchwork; what stands on it and its shadow: `light.md` §22 | the brightest lit plane |
| focus | props, ruins, trees (`frameMember` + `frameLeaves` in mid tones), growth massed here; on the land: a nearer z (§4) | full range |

Env: `fog.density` .35–.45 (not .8–1.1), `start` .55, `fog.form` .6–.7; `sun.face` .5–.6, `wrap` .9; a `litRamp` per
far plane with its own fog share (`light.md` §14).

- **Fog is one step, not a wash.** With `density` ~1 the far planes come out as pale boxes of one or two values; the
  key's modelling (`fog.form`) and a plane's own hue need the lower density. Separate planes by value and hue in their
  ramps (`planeTones` / `litRamp`), not by more fog.
- **The sky is a third of the frame or more**: build it as structure (bands, two cloud heights, a bank on the horizon,
  a few birds as 3–5 px shapes drawn per frame), §8.9 and §8.21; lower the horizon for a game so the sky share drops.
- **Far planes stay lit without visible haze** where the key reaches them; how far-plane key light is gated: `light.md`
  (`sun.farWell`, `farWellRange`).

### 8.25 Shadows on the ground (props and actors on a side-view floor)

Bodies on legs and `createVehicle` lay a shadow in their own shape by themselves on the play plane (`references/characters.md` §18), a body
with wings only where its `live` or `take` has a `ground`, one that bends or beats none. A prop of yours takes two
calls; it falls as `env.sun` says, on the surface under it and nothing else:

```js
const crate = shadowShape(30, 22, () => true);  // once: w, h and which px it has, (x, y) => art.aux[(y * w + x) * 4] > 0
FRAME.push((r) => bodyShadow(r, crate, 330, 304, Z.PROP + 0.004, true, 30));  // per frame: its middle, the row it stands on
```

- Any other mark (a scorch, a splash, caustics): `fx.style({ on: [z0, z1] })` draws only on px of that depth, never on the sky.
- Check a 3× crop at the feet.

### 8.26 Pickups and "something happened" feedback

An event must read in a still frame and in motion: a change of VALUE first (a flash), then SHAPE (a ring, glints),
then motion (sparks), then light and sound. Every part is a pure function of the time since the event (`tc`), so a
replay or a recording shows the same frames.

| beat | when (tc) | draw |
|---|---|---|
| idle | before | the item 2–3 tones + a 1–2 px highlight, a 1–2 px bob, a glint (`fx.star`, r 3) for 0.25 s every 1–1.5 s, `emis` 40–60 |
| flash | 0–0.05 s (3 frames) | the item in white / its brightest tone, `emis` 200; a `'point'` light, `soft: true`, fading over 0.3 s. The whole view: `r.flash` (§8.22) |
| ring | 0–0.22 s | `fx.ring` 2 px, radius 4 → 24, alpha falling to 0 (crisp, never a soft disc) |
| glints | 0–0.35 s | 3–4 `fx.star` thrown outward, r 3 then 2, blinking in turn |
| sparks | from 0 | a `createParticles` burst: 8–12, `size` [2, 1], `blend: 'add'`, `emissive` [1, .3], life .25–.45 s |
| the rest | from 0 | a sound (`sound.md`), a counter that pops (scale 1 → 2 → 1 over 0.15 s in the UI), a 0.1–0.15 camera `shake` only for big events |

A door opening, a switch: the same beats in the event's own colours, scaled to its importance. A sword, a blow, a blast, a
landing, a heal: `createMarks({ go: drawn() })` plays the drawing you give each, with its light (`life.md` §3).

### 8.27 A room or a street from a perspective photo (the one-point stage)

A photo of a room, a hall, a corridor or a street is a ONE-POINT view: a back wall (or the street's far end), and the
floor, ceiling and two side walls receding to one vanishing point. Flattened into frontal planes (the back wall over
the whole frame, the window pasted on it, beams as parallel stripes) it loses the depth that made the photo, and its
layout error stays large however much detail goes on. `createRoom` keeps the photo's geometry: every px knows its
plane, its depth z, its normal and its coordinates ON the plane.

| from the photo | into the stage |
|---|---|
| the back wall's rectangle, the eye height (where the floor and ceiling lines meet) | `back: [x0, y0, x1, y1]`, `vp: [x, y]` (inside the back rect) |
| how steep the side walls run (wide lens: steep) | `focal` .5–.7·W wide, 1–1.2·W long |
| an open far end (a street, a doorway), the sky above a street | `backWall: false`, `ceiling: false`: those px stay empty, the layers behind show |
| boards, tiles, courses, joists, windows | patterns in the PLANE's coordinates: `q.X` across, `q.Y` up, `q.b` depth (px in front of the back wall); a 1 px seam where `frac · L < q.px` (across) or `< q.pb` (along the depth) |
| things standing on the floor | `room.project(X, floorY, b, out)`: screen point, scale `out.k`, depth `out.z`; size × `k`, z just nearer |
| actors walking on the floor | `room.rowZ(feetY)` for their z, `room.rowK(feetY)` for their scale |
| a window near the viewer with low sun | `shaftFan`: beams leave between the bars, spreading from a virtual source behind the opening (a near window gives a fan, not parallel stripes); a sun patch where each lands |
| the photo's object density | count things per region of the photo and match within ±30 %; small props 9–18 px at the back, larger by `k` in front |

The room owns every px of its layer: paint it under `brush({ ztest: false })`. The code: `ref.mjs api paint/room`.

- **Occluders.** Walls, floor and ceiling take `occ 0` (`paintRoom`'s default): a wall painted occ 255 puts every light
  inside a blocker (a hard star-shaped core instead of a lit wall). Props on a receding floor take `occ 0` too, with a
  contact shadow under them (`fx.ellipse` scaled by `k`): 2D cast shadows fan across a receding floor the wrong way.
- **Light.** Each plane has its own normal (`slant` .7), so a lamp lights the side wall that faces it and a window's
  light falls on the floor beside it. Put the window's light just inside it and its picture where it falls (`addAreaLight` with
  `floor`, `references/light.md` §7).
- **A street**: the same stage with `ceiling: false` (a sky layer behind) and `backWall: false` (a far layer at the
  street's end); facades are the side walls, with windows laid out in (`q.b`, `q.Y`).

### 8.28 Many of one kind

Anything that appears more than once is a recipe drawn with a new variation per instance, silhouette first:
`createRecipe` + `stampSet` (which re-draws an instance while it reads as a copy of a neighbour), and `fieldOn` for
things that recede on a ground. `references/surfaces.md` (Recipes, sets and fields; Is it a copy). `varySet` gives
seeded per-instance numbers when you draw the instances yourself.

### 8.29 One-time events inside a seamless loop

A loop has no start. Anything that happens once (lights coming on, a door opening, a fire catching) must UNHAPPEN
inside the loop, or it pops at the seam: a cascade of lamps lighting at the start must go dark again before the end,
and the viewer sees every lamp go out at once. Make the undoing part of the story:

| pattern | helper | reads as |
|---|---|---|
| a rolling relight: each of n lamps is dark for a short window at its own time, then stutters back on | `staggerOn(i, n, t, T, { dark })` (0 dark … 1 lit) | lamps being lit one after another, always about the same number lit |
| the event and its reverse, far apart | `loopSpan(t, T, on, off, ease)` (wraps across the seam) | a door opens at 1.5 s and swings shut at 4.5 s |
| switching on with a stutter | `flickerIn(age, dur)` (two levels) | a lamp catching, a sign starting |
| hide the reset | the reset frame under a passing occluder (an actor, a cart, a cloud of steam) or inside a flash | nothing: the eye is elsewhere |
| stepped flicker | `stepFlicker(t, T, hz, seed, amp)` / `seamSteps` | firelight that never steps ON the seam |
| a sway, a lean or a breath of a few px | `swayTable((t) => loopWind(x, t, T), { T, amp: 3 })`, per point `Math.round(x0 + lean.at(t, 0.4 * u) * u)` | whole px that never blink; `round(amp * wind)` steps out and straight back |
| motion on twos | `held(t, T)` in any function of t | even steps that close at T |
| cloud, fog, smoke or grain that creeps ONE way | `loopDrift(t, T, speed)`: mix a density with itself one loop earlier, then cut it into tones | never jumps, never turns back; redraw a few rows a tick and send them with `updateLayerRect` |

- `seamSteps(t, T, hz)` snaps to a whole number of steps per loop and changes them half a step off the seam: the last
  frame and the first frame are in the same step. `Math.floor(t * hz)` puts a step change exactly on the seam.
- Check with `record.mjs --check` (the seam verdict) and look at frames just before and after the seam: a cascade
  leaves every far window dark across it, `staggerOn` keeps 6–8 of 8 lit at every frame.

### 8.30 Near ink in two or three unlit tones

For a near silhouette that is wanted (§8.10 says when). One flat ink is a cut-out; an outline round it (a rim line)
reads as a sticker. What reads as ink is turns, caps and links INSIDE the silhouette, a step or
two off the darkest ink and unlit. The `ink*` painters write flat normals and FINAL tones (`inks: [darkest, +1,
+2]`, from the dark end of your palette, 4–8 % apart in value; the third sparingly), on a layer just PAST the flat
band (`near: [{ name: 'fore', z: 0.2, parallax: 1.1 }]`): inside `env.frame`'s z every px is one colour and the detail is lost.
A post with a rope wound round it, a coil, a slack line, a chain, a spray of leaves: `ref.mjs api paint/ink`.

- Keep `env.rim` off the frame: `rim.plane` takes no foreground unless `fg` is given. Do not give it.
- The key reaches z .2 at about a fifth of its strength. If it still lifts or tints the inks (a strong warm key),
  give the painters `emis: 4–10` (the px carry their own light; ink never blooms) instead of moving the layer.
- Shape first: a post that fills the edge as one bar reads as a black stripe. Break it with a cap wider than the
  shaft, rope, a lean, a gap showing the scene.

## 9. Composition: games vs stills

**Both.** Write one light sentence first ("low warm sun from the upper left through a broken roof; the hall beyond is
hazy"). Build three values: the subject's, that of what lies behind it, a pale or a dark distance; which of them is the darkest
is this picture's own choice. Compose masses WITH the light openings: far plane inside the opening, mid plane on its rim. Big shapes
first, detail last.

| | game (scrolling) | still / film / loop (fixed camera) |
|---|---|---|
| scene size | 1.5–4 views wide; 8 px grid is also collision | = the view; grid for surface fields only |
| far art | layer px, anchored with `toLayer`; must pass `scripts/rigid.mjs` | screen px; skip `rigid` camera moves (`--fixed`) |
| focal point | the actor and the path; detail on walkable top edges and around interactables | where the light lands + the highest contrast + the subject |
| actor size | hero 24–32 px at 360 px H (7–9 %; `characters.md` §1) | the subject 40–64 px (11–18 %) |
| the edges (§8.10) | open; a mass at the scene's ends; nothing over a jump or a path | open, or closed ONE way on one side |
| set pieces | 1 per screen per plane, no kind twice in a row | 1–3 total; one dominant |
| light pools | spaced ≥ 80–110 px; ≤ 5 per view (≤ 2 in near-dark) | 1 key + 1–3 accents |
| motion | simulations in `update` | every motion `f(t mod T)`, `inspect().loop` = T (`references/formats.md`) |

Readability (games): every walkable top keeps a lighter worn edge or a dark seam; nothing hangs across a jump; a back
wall one step under the solid in front with a 2 px darker seam where they meet; exits and ladders kept clear.

## 10. Detail density rules

Starting numbers measured on frames in this style (640×360); verify with `scripts/look.mjs`, judge by eye first.

- **Calm vs detail**: ~70 % of a surface calm (one tone over tens of px), ~30 % detail, the detail in clusters.
- **Marks ≥ 2 px.** 1 px marks only as connected lines (strands, cables, glazing bars). A px alone in the albedo ends
  alone in the final frame 93 % of the time; a 1×2 mark 26 %. Isolated px ≤ 2.5 % of the frame.
- **Flat**: ≤ 22 % of the frame in flat 9×9 areas (L range < 0.04); median 9×9 L range ≥ 0.11; the largest
  single-colour region ≤ 2.5 % of the frame.
- **Planes**: 2–4 tones per background plane, ≥ 0.15 albedo L apart; no stretch of a mid plane wider than ~180 px left
  empty; a silhouette repeated (correlation ≥ 0.8) reads as copy-paste.
- **Edges**: walkable tops within 2 px of the collision line; undersides erode 0–6 px (thicker masses more); caps
  4–22 px thick (p10–p90) with 6–10 % bald columns.
- **Tone drift** by patches of 40–50 px (~30 % one step up, ~10 % one down) made of whole blocks, courses or
  boards (`light.md` §13): never a round blob, never one tone per block.
- **Hanging things** in clusters with rests; lengths long-tailed (many short, few long); strands ≥ 6 px end in a
  2 px tip.
- **Sizes**: props 9–18 px; emitters ≥ 2×2 px (a flame that must read as fire ≥ 30–40 px at high value).
- **Dither** only in seams ≤ 6 px wide; a dither field over half a surface reads as a checker: add a colour instead.
- **Lattices** (grilles, glass roofs) are inherently busy: vary bar tone with distance, keep quiet zones elsewhere.

## 11. Gotchas

- **z-test**: a detail painted after its support at a farther z (or a recess after its surround) writes nothing (§4).
- **Rotation**: rotate by inverse mapping (`paintRotated`, `ellipseRot`, `Plate.poly` of rotated points), never by
  moving source px forward (`style.md` §2).
- **Palette**: `planeTones` / `compressTones` / sky / fog / mix colours not in the palette get merged or snapped to an
  unrelated hue. Every entry is a snap target for every lit px: greenish plane tones captured lit grey stone of the
  same L (seen in the final view, not the albedo view): add that material's lit tones or move the entries apart.
  Silhouettes next to strong lights need the darkest two steps of their ramp or they turn brown.
- **Stipple / checker in dark areas** = the palette snap's dither (`env.grade.dither`) on lit values between two
  entries: set it 0 or add a ramp step there.
- **Coatings**: a smooth noise threshold draws contour-map squiggles; break them along joints (`blockBreak`). A 1 px
  lip line along the break makes it worse.
- **`weatherStains`** recolours everything non-emissive in its rect: limit it with `z` / `only`.
- **Batch styles are sticky per field**: give every style all of z / occ / emis / emisGI / outline / shade.
- **`windAt`** and `createParticles` are not periodic: in loops use `loopWind` / `createMarks`, or a `createStitch`
  round the pool. A lamp that flickers over a big flat wall boils: §8.12.
- **Sky layer z**: only z ≥ 0.97 (`SKY_SNAP_Z`) is sky, unlit and unfogged; a sky layer at 0.95 takes the fog colour (§8.9).
- **Air through the snap**: a translucent or additive fx over a colour the palette has no mix for snaps to an
  unrelated hue (additive over a saturated sky: a checker of other colours). Add `veilTones` mixes, or draw opaque
  palette colours (§8.18).
- **Air over a far-off hue** (red haze over green water, a cyan beam over violet) goes grey-violet with
  `alpha` even when the palette holds every mix: draw it with `blend: 'mix'` and `veilTones(…, 'mix')` (§8.18).
- **A sky darkened over time with an fx rect** snaps its bands to off-palette mush and stops at the clouds' edges:
  recolour the baked layer with `createToneClock` (§8.23).
- **A calm area that reads flat** (open water, a big sky, a fogged wall): large soft shapes + streak rows + distant
  silhouettes + moving light (§8.21), not finer noise. A dithered seam must be a few PX wide: a seam set as a share of
  a step on a slow gradient spreads into a wide checker (`softField` takes `seam` in px).
- **Per-frame things behind the play plane** placed in screen px (or with `ctx.fromLayer`) slide over their layer and
  fail `rigid`: place them with `liveFromLayer` (§8.19); weather goes under `fx.style({ air: true })`.
- **A perspective photo flattened** into frontal planes: the layout never matches however much detail goes on. Build
  the one-point stage (§8.27); patterns go in the plane's coordinates, not screen px.
- **Clones**: one recipe with one set of knobs repeated across the view. `varySet` per instance, silhouette first (§8.28).
- **A chopped moon**: cloud or fog plates painted over a disc in tones near its value. Paint the haze into the disc
  and check `discCover` (§8.9).
- **A once-per-loop event at the seam** (everything relights at frame 0) and a stepped flicker whose step lands on the
  seam: §8.29.
- **One baked reflection for every depth** slides under the far planes; **lit ripples** vanish on dark water (§8.15).
- **Thin occluders** (teeth, rungs, railings, glazing bars) make point-light streak fans that break into lone px:
  bake them `occ 0` (lying over a solid: that solid's occ, `light.md` §22), keep rims and big parts occluding
  (`style.md` §3).
