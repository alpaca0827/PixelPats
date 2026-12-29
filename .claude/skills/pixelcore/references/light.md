# Light

**Read this when:** you light anything; a frame is flat, a lamp reads as a sticker, a far plane is as dark as a near
one, a pool has rings, a liquid or polished surface reads as paint, things float on the picture, or the palette snap
turns light into the wrong hue; you need one operator's fields or its debug view.

Light is a set of OPERATORS, each a separate cause with its own switch and its own view (the table:
`references/primitives.md`, Light operators). This file is their reference: the model (§1), the key, fill, lamps
and air (§2–§3, §6–§8), the rigid rule (§5), every env field (§11), forms and palette under light (§12–§16), and
the operators that read a px's material (§18–§22). §4 holds worked settings for a few moods. Px numbers are as at a
360 px short side unless they say otherwise; the engine scales its own defaults with the frame, and a number you
pass is px of your frame (`S.px(n)`). The field table: `ref.mjs env`. Commands assume `S=<skill folder>` (absolute
path) and run from your project folder.

- [1. The model on one page](#1-the-model-on-one-page)
- [2. Light kinds](#2-light-kinds)
- [3. Lighting a scene from scratch](#3-lighting-a-scene-from-scratch)
- [4. Mood recipes](#4-mood-recipes)
- [5. Rigid background light](#5-rigid-background-light)
- [6. Darkness map, gobos, caster rects](#6-darkness-map-gobos-caster-rects)
- [7. Area lights, landing light and light in the air](#7-area-lights-landing-light-and-light-in-the-air)
- [8. Loops and time-driven light](#8-loops-and-time-driven-light)
- [9. Quality tiers and cost](#9-quality-tiers-and-cost)
- [10. Pitfalls, with numbers](#10-pitfalls-with-numbers)
- [11. LightEnv field reference](#11-lightenv-field-reference)
- [12. Big masses as lit forms](#12-big-masses-as-lit-forms)
- [13. Big lit walls without rings or blotches](#13-big-lit-walls-without-rings-or-blotches)
- [14. Mix ramps: the colours light makes](#14-mix-ramps-the-colours-light-makes)
- [15. Plumbing rules: sky, occluders, frame, tiny emitters](#15-plumbing-rules-sky-occluders-frame-tiny-emitters)
- [16. Shape normals for built forms](#16-shape-normals-for-built-forms)
- [17. Light that changes during play](#17-light-that-changes-during-play)
- [18. How a material answers light](#18-how-a-material-answers-light)
- [19. Reflection](#19-reflection)
- [20. Contact and crevice occlusion](#20-contact-and-crevice-occlusion)
- [21. The key in one call; spills from emitters](#21-the-key-in-one-call-spills-from-emitters)
- [22. Cast shadow baked into a plane; shading a buffer without a browser](#22-cast-shadow-baked-into-a-plane-shading-a-buffer-without-a-browser)
- [23. Paint the colour that shows](#23-paint-the-colour-that-shows)

## 1. The model on one page

Deferred 2D lighting at the internal resolution. You bake **unlit mid-tone albedo** (material colour only) plus,
per pixel, a **depth z** (byte; 0 = empty, 255 = sky), an **emissive** byte, a 2D **normal** and an **occluder**
byte. The engine computes all light. Never paint light or shadow into albedo: the `light` debug view must show the
structure of the picture on its own.

The frame splits at the back wall of the play band (`WALL` z .56; "behind" starts at .58):

| | play plane + foreground (z ≤ .56) | behind the play plane (BG1 .68, BG2 .80, BG3 .92, SKY 1.0) |
|---|---|---|
| key light | sun pass: depth-offset shadows + world-space cast shadows | everywhere; `sun.farWell` + shafts: only in the haze's well; baked key shade (`sun.farShadow`, §12) |
| bounce, emitters | GI per frame (radiance cascades) + world-space sky map | constant `gi.sky × gi.far` |
| lamps (`addLight`) | analytic surface term + GI | `env.lamps`, worked out once per layer |
| haze / god rays | – | frozen `shafts`, per layer, in layer px |
| fog | never | depth fog (+ optional mist) |
| darkness | `env.dark` × darkness map (world px) | constant `env.darkFar` |

```
frame: gbuffer → extract → sun → gi → shafts → composite → fx → bloom → grade + palette snap → ui → present
L    = ambient(z) + sun·sunVis·(face + wrap·N·toLight) + GI·(1 + normal·N·giDir)     face = sun.face (1)
lit  = albedo·(L + Σ point lights), scaled down WHOLE (hue kept) till its brightest channel ≤ litClamp
       + albedo·emissive·4·emissiveGain
out  = mix(lit, fogColour(z), fog(z)) + albedo·keyModelling·fog(z)·fog.form + shafts·smoothstep(zNear, zFar, z)
                                                                    (fog, fog.form, shafts: behind only)
sky  = sky pixels (z 255) are UNLIT: their colour × sky.gain + shafts
bloom: added in the grade; on a lit surface px 85 % of it lands as light (× albedo, bloom.land), sky / emitters: plain
grade: × exposure × tint → shoulder → sRGB → contrast → saturation → palette snap (Oklab nearest + dither)
```

Units: every LightEnv colour is **linear** `[r, g, b]` (`hexToLinear(0xffb36b)`); drawing APIs take sRGB
`0xRRGGBB`. Light 1.0 shows the albedo as painted, ~.25 reads as shade; a lit non-emissive px stops at `litClamp`
(default .7: sunlit white ends as light grey and wants ≥ 1, a lamp's pool on white .6–.8: §14).
`ambient(z)` blends `ambient.near` at FRONT (.30) to `ambient.far` at the last background band (.92): a back wall at
WALL gets 42 % of `far`.

## 2. Light kinds

| kind | how you make it | lights | rigid? | use for |
|---|---|---|---|---|
| key (sun / moon) | `env.sun` | play plane; background everywhere (or in the shafts' well, or out of a baked key shade, §12) | yes (world caster mask) | daylight, moonlight, any one dominant direction |
| fill | `env.ambient.near/far`, `ambient.bg1..3` | everything | yes | shadow level; per-band background level |
| skylight | `env.gi.sky` (+ `skyBelow`) | play plane via a baked world-space sky map; background constant | yes | open scenes; 0 in closed ones |
| emissive pixels | bake `emis` (PixelBuf `brush({ emis })`, Batch style `emis`) | itself + bloom + GI (play band z .25–.56; background × `gi.bgGain`) | yes | flames, screens, crystals, lit windows |
| `addLight` `'plain'` | `r.addLight({ … })` per frame | GI only; a pool on surfaces once the scene is dark | yes | soft bounce from an emitter |
| `addLight` `'point'` | `kind: 'point'` | analytic falloff, occluded by solids, + GI, + `bloom.glow` | yes | lamps, fires, the hero lights (≤ 12 shown in full) |
| `addLight` `'spot'` | `kind: 'spot', dir, angle, width, cookie` | a `'point'` light in a cone, from a glass `width` px across, through blinds, a lattice, leaves or a bitmap of your own | yes | a lighthouse, a searchlight, a headlamp, light through a window |
| `addLight` `'tube'` | `kind: 'tube', x0, y0, x1, y1` | a line as bright beside its middle as a `'point'` light; one budget slot | yes | neon, a strip light, a lava edge |
| a lamp's beam or glow in the air | `env.air: 'dust'`, once for the scene; `scatter: 0..1` for one lamp | light one sees through, in fainter steps outward, before wall, far layers and sky; solids cut wedges into it | moves with the play plane | a lamp in dust, fog, rain, water, a street lamp at night |
| a lamp on a far plane | `env.lamps: [{ plane: 'bg1', x, y, radius: 60, color }]`, in the layer's px | that ONE layer, with the shadows its solids throw | yes | lamps that stand far off; one glow over every plane behind: `env.areas` |
| light through an opening | `addAreaLight` with `floor` (kind `'pane'`) | the opening's own picture on the floor, the wall and who stands in it, one strength, softer the farther (§7) | yes | bars, a door ajar, a grate, leaves, spokes that turn |
| landing light | `kind: 'point', soft: true, aspect, gi` | a coreless pool where light with no picture lands (§7) | yes | a glow from round a corner |
| `addLight` `'spark'` | `kind: 'spark'` | 3 flat levels, weak only on the HERO band (draw the carrier at `Z.HERO`, or its own light floods it) | yes | a light an actor carries |
| `addLight` `'glow'` | `kind: 'glow'` | smooth patch in its own colour, lit scenes too | yes | magic, screens lighting a face |
| area light | `addAreaLight(r, {…})` | even light round its outline (§7) | yes | windows, discs, screens, fire pits |
| haze / god rays | `env.shafts` | background + sky, frozen per scene | yes | light wells, sun through openings, rays from a surface above |
| fog | `env.fog` | background only | yes | depth separation |
| area glow | `env.areas[]` + `env.areaGlow` | background, columns and pools in each layer's own px (§11 across layers) | yes | glow rising from a pit, fire, opening; a lamp's spill |
| bloom | `env.bloom` | bright and emissive px; `bloom.glow` round `'point'` emitters | world-anchored | the presence of a flame in the air |
| additive fx | `r.fx.style({ blend: 'add' })` + `fx.band/poly/glow` | drawn per frame over anything | NOT when the camera scrolls | interior beams, motes, flashes (locked camera) |
| glow of an effect | `r.emit(x, y, 0xff9040, 0.8)`, `r.emitPoints(buf, n)` | the play plane within 128 px, through the GI; walls stop it, no lamp pays for it (§8) | yes | what glows steadily: embers, motes, wisps, a spell's core |
| flash pool | `createFlashPools()` | a few `'glow'` lights with `gi: 0` under the marks of a burst, in the places the lamps leave (§8) | yes | what bursts: sparks, hits, shells, muzzles |
| darkness map | `r.setDarkMap(…)` | dims key/fill per world px | yes | dark zones, gobos (lattice, foliage, blinds) |

`addLight` takes world px and linear colour, every frame between `begin` and `end` (every option: `ref.mjs api addLight`).
Fluence ≈ `intensity` at radius/9 with a 1/d tail; a lamp reaches 2 × `radius`. A `'plain'` light makes a pool only with
radius ≥ 24 and intensity ≥ .2.

- **No core**: `soft: true` for any light with no fixture to hide it: light that lands from out of view, a fill, area samples.
  `aspect` shapes its pool: .3–.5 on a floor or a bench, 2–3 a column on a wall.
- **`gi`**, its share of the bounce: 0 for a flash and for what sweeps, .2–.5 for a landing patch.
- **`on: [z0, z1]`** lands light and beam on that depth range only: a lamp that spares the figure under it. Its bounce goes everywhere
  (strict: `gi: 0`). A ground made with `formHeight` or `formRelief` moves its depth by up to 6 bytes: paint it with `depth: 0` before a
  range can name it.
- **The depth it stands at**: `z: Z.SURFACE`. What is nearer than that has the lamp at its back: a dark face and a lit edge toward it,
  with normals or without. People before a fire, a trunk before a street lamp, bottles before a neon sign.
- **On the body that carries it** (a helmet, a car, a tower): `front: 40`, the px round the lamp that are its own housing. There its
  beam lies over what is drawn and nothing stops its light. Past them the beam is behind the body again: go as far as the body does.
- **On a floor seen from above** (`env.lights.floor`): `lift`, the px the lamp hangs over it. Its bounce goes where its own light
  goes, so a lantern carried behind a house needs no `gi: 0`.
- **What it shines through**: a spot's `cookie: { kind: 'bars' | 'grid' | 'rings' | 'leaves' | 'slots' }`, or a bitmap,
  `cookie: { rows: ['.##.', '####', '.##.'], span: [120, 180] }`, thrown on the wall 120 to 180 px from the lamp: a sign, a
  keyhole, a bird. `phase` 0 … 1 moves it across the beam and closes a loop (the blades of a fan).
- **Light in the air.** Say once what the air holds: `env.air: 'dust' | 'smoke' | 'mist' | 'rain' | 'snow' | 'spray' | 'water'`; weather and
  mist kits say it for you. Every point, spot and tube then shows in it, a `soft` one only with a `scatter` of its own. **A spot is a beam
  one sees through**, longer with `radius` and `intensity`: a heart in a fainter mantle, straight sides, the same light in fainter steps
  outward (`edge: 2` crisp sides, `edge: 12` sides that break up). **Round a point
  or a tube is a glow**, a third of it, in the same fainter steps; what floats there bends their borders. What stands behind shows
  through both. One lamp is enough: no second light, no
  drawn halo. Clean air (the default) shows none. It stands behind props and figures; those take the lamp's light itself. A lamp that
  travels (a train, a helmet) needs `front`: what breaks its light then rides with it, or the beam boils.
- `scatter: 0..1` says it for one lamp (`0`: not this one); `land: false` is a light for the air alone. `lights.scatter: { levels: 0, hue: 0 }`
  is a smooth beam, `{ levels: n }` n even tones: both only ADD light to what is there (without `hue: 0` amber over blue is grey half way).
- **A beam that is the picture itself** (a lighthouse, a diver's lamp, a stage) is best made of parts from ONE place: a light that lands
  (`scatter: 0`) and two for the air (`land: false`, smooth as above), a wide faint one (`angle: 8, scatter: 0.16`) and its heart
  (`angle: 4`, half as long, `scatter: 0.28`), `edge: 2`. Then let what floats there light up inside it: marks with `level: WIDE, glow: [its light
  tones]`, rain, snow, dust or bubbles. Those lit drops say "light" more than any tone of the cone. Look at 1:1, not at a small copy: a beam
  too dense to see through is a flame there.
- A low sun, a moon, a lamp on a far layer: `airGlow(layer, x, y, r, { color, disc })` paints the same there, once.
- Palette: `tone.mjs fit`, or `airRamps` (§14).

**Budget.** 12 lights are shown in full (`lights.budget`, max 16). Past that `'plain'` pools fade out first, then `'glow'`, then the
lamps farthest from the view centre, counted from the rim of their `radius`; the renderer names them once (`__px.stats().lightBudget`).
An area light takes several places (§7). Mark the key lamp `important: true` and give lights a `name`. Queue flashes last, `r.lightsFree`
at most (`createFlashPools` does both).

**Never inside a solid.** A light whose position sits on a play-plane occluder px (occ ≥ 128 at z ≤ .58) is blocked
in every direction: a hard star-shaped core, the wall round it dark. The renderer names such lights once on the
console (`stats.lightsInSolid` counts them). The usual cause: a back wall left at a parallax-1 layer's `occ 255`
(§15). A lamp carried behind columns or trunks that still cast the key's shadow: `lights.shadowMin` 1.

```js
// in render: a lighthouse that turns once a loop, and a neon tube. t = scene time, T = the loop, s. What sweeps takes gi: 0
r.addLight({ kind: 'spot', x: 320, y: 90, dir: 2 * Math.PI * t / T, angle: 12, radius: 240, intensity: 1.6, scatter: 0.6,
  color: hexToLinear(0xfff0c8), gi: 0, width: 12, front: 40 });  // dir: 0 right, PI / 2 down; angle: half the cone, degrees
r.addLight({ kind: 'tube', x0: 80, y0: 60, x1: 150, y1: 60, radius: 90, color: hexToLinear(0xff5a8a) });
```

All of them light the play plane and the foreground. Paint the tube's own px emissive, and the glass of a lamp.

## 3. Lighting a scene from scratch

1. **One sentence of light story** before painting: where light enters, the one warm and the one cool thing, what
   stays dark. Choose OPEN (sky or background visible) or CLOSED (back wall everywhere: `gi.sky [0,0,0]`, no
   `shafts`).
2. **Palette with the light's in-betweens** (§14): a ramp dark → light per material; each material a light covers in
   big areas mixed with that light (`mixRamps`: in a lamp's radius up to the lamp's full strength, and under key
   plus lamp where both land); the tones of the sky (a sky that shows is PAINTED on its own layer, `scenes.md` §8.9:
   `sky.top / bottom` only fills slivers); the colours the AIR makes over sky and far planes (`airRamps`). 48–96
   colours, counted before the page runs (`paletteBudget`).
3. **Bake unlit mid-tone bodies** (albedo luma ≈ .22–.30, pale materials mid-ramp too, no top-lit ramp), correct z
   per layer, `occ 255` on solids only (a parallax-1 layer paints it by default: back walls, fixtures and thin parts
   in front of them need `occ 0`, §15; a thin part lying over a solid takes that solid's occ, §22), emissive bytes
   on glowing px (a lamp body 90–130; walk-through emitters `occ 0`). Every big mass gets relief normals and
   material at three scales (§12), tone patches that FOLLOW THE STRUCTURE (§13), built forms shape normals (§16).
4. **Fill low, key strong.** Start `ambient.near` .10–.20, key 1.1–1.6; target **lit : shadow ≥ 1.7 : 1** on mid
   albedo (tops : undersides 3 : 1 outdoors); check the `light` and `sun` views. A stronger key does not part two
   faces of similar pitch (they take the same light, and at `litClamp` their pattern goes too): relief, a second
   surface or a body step does (`surfaces.md` §10).
5. **Bounce**: `gi.sky` .10–.25 outdoors (0 closed); `gi.emissiveGain` so a small emitter's pool reaches its radius
   (a 2 px cap needs ~2.5–3).
6. **Background**: `fog` 20–25 / 45–50 / 70–75 % on BG1 / BG2 / BG3 (bright daylight: less, §4). The key lights
   every far layer: shade parts of them with a baked key shade (§12), never with normals turned away; a light well
   and `shafts` only where a gap lets light in. Nothing time-driven there but cloud shadow in each layer's own px
   (`sun.cookie { kind: 'cloud', far }`, §4).
7. **Practical lights**: `'point'` lights per frame, ≤ 8 pool-sized per screen, colour that lifts each material
   along its own ramp (pale warm `[1, .72, .4]`, not deep orange).
8. **Darks, glow**: `toe` (no pure black), `actorLight`; `bloom` threshold .9–1; `litClamp` .42–.7
   under lamps so lit surfaces stay under the flame colours (white under a warm LAMP .6–.8), 1–1.1 where SUNLIGHT
   falls on white (§14).
9. **Verify**: `shot --view final,light,sun,gi,haze,fog,bloom`; `rigid.mjs` for scrolling scenes; `record
   --motion` for boil.

**Reading the `light` view.** It shows the light × .5: light 1 is mid-light grey, 2 is white, px above 2 carry a
diagonal hatch, denser by the stop. A surface hatched everywhere is flooded: switch lights off with `--vary` to find
the light. `lightstops` never clips (light 1 ≈ 67 % grey, 2 ≈ 78 %, 4 ≈ 89 %, 8 white). Neither is the frame, which
multiplies by albedo and stops lit px at `litClamp`: a pale material reaches it at light 1.

Tune without editing code: every app made with `createApp` merges `?env=<URL-encoded JSON>` into the env, and
`shot.mjs --vary` shoots variants into one labelled sheet. The patch reaches the renderer, not a palette built at
load: build the palette from `withUrlEnv(ENV)` values (`framework.md` §9), or the patched light is snapped through
the unpatched palette (`shot` prints `shot: note: …`). Keep `--vary base=` in every sweep.

```sh
node $S/scripts/shot.mjs index.html --out shots/sweep.png --vary base= --vary 'key16={"sun":{"intensity":1.6}}'
```

## 4. Mood recipes

**Worked settings, not a menu.** A mood is a set of OPERATOR settings, and each block below is one such set that was
run against the shipped engine on a neutral test scene at one frame size. Read them to see which operators carry a
mood and in what proportion; never pick a look from this list, and never take a block's colours, layout or px
numbers: derive the settings from your own brief (§3) and sweep them (`shot.mjs --vary`). Radii and distances are as
at a 360 px short side. In every OPEN block `sky: { top, bottom }` is the fallback for slivers no layer covers: a
sky that shows is painted on its own layer (`scenes.md` §8.9), or the snap cuts the gradient into ruled bands. In
snippets `r` is the renderer, `t` the scene time (`r.time`), `lamps` your light fixtures and `win` an opening `{ x,
y, w, h }`, in world px; `'scene'` is your palette. `well.x` is in FAR-LAYER px (far layer width = (sceneW − viewW)
· parallax + viewW).

### Noon sun — OPEN
High white key, short hard shadows, cool sky fill, pale blue fog. A high sun lights TOPS: `sun.face` puts the faces
that look at the camera in half light so tops, ledges and lit flanks carry the key, and `fog.form` keeps that
modelling on the far planes. It needs forms to light: relief normals with ledges and shade normals on every big
mass, shape normals on built ones (§12, §16) — on flat normals this recipe only darkens the frame. Built props that
must show their form in full sun go `occ 0`: with `occ 255` the cast shadow puts everything under their own top in
shade. The arithmetic: a camera-facing px takes intensity × face + fill (1.6 × .45 + .15 ≈ .9), a top or a lit
flank up to intensity × (face + wrap) ≈ 2.3; a material whose albedo × that reaches `litClamp` over its lit side
is one flat colour, so pale bodies are painted mid-ramp (§14). `sun.dir` here falls almost straight: an upright
form needs a sideways part in it (§21).

```js
// recipe: noon
const env = {
  palette: 'scene',
  sky: { top: hexToLinear(0x2c5a9c), bottom: hexToLinear(0xbad6ea) },  // slivers only: paint a sky that shows
  ambient: { near: [0.1, 0.11, 0.14], far: [0.2, 0.23, 0.29] },
  sun: { dir: [0.25, 0.97], color: [1, 0.96, 0.88], intensity: 1.6, wrap: 1, face: 0.45,
    cast: { floor: 0.2, floorFar: 0.5, casterThrow: 0.36, casterDist: 16 } },  // short shadows: keyLight() gives 17 at 70°, and cot 70° = 0.36
  gi: { sky: [0.1, 0.12, 0.16], skyBelow: 0.15 },
  fog: { near: [0.2, 0.25, 0.34], far: [0.4, 0.48, 0.6], start: 0.5, density: 0.9, form: 0.6 },
  bloom: { threshold: 1 },
  litClamp: 1,  // sunlit white stays white (§14)
};
```

### High-key daylight — OPEN
Bright open air over warm far masses (rock, brick, fired clay): the far planes get lighter with distance but keep
their own hue and their ledges. The plain noon fog turns such masses into pale grey boxes (it mixes every far px toward
one blue-grey); `fog.hue` gives the haze the material's own hue, `fog.form` keeps the key's modelling, and a lower
density keeps the value structure. Forms as in the noon recipe (ledges, `sun.face`).

```js
// recipe: highkey
const env = {
  palette: 'scene',
  sky: { top: hexToLinear(0x2a5c9e), bottom: hexToLinear(0xc4dcee) },  // slivers only: paint a sky that shows
  ambient: { near: [0.16, 0.17, 0.2], far: [0.3, 0.32, 0.36] },
  sun: { dir: [0.3, 0.95], color: [1, 0.97, 0.9], intensity: 1.5, wrap: 1, face: 0.5, cast: { floor: 0.2, floorFar: 0.5 } },
  gi: { sky: [0.12, 0.14, 0.18], skyBelow: 0.15 },
  fog: { near: hexToLinear(0x9ab8d4), far: hexToLinear(0xc4d8ea), start: 0.5, density: 0.8, hue: 0.5, form: 0.7 },
  bloom: { threshold: 0.95, intensity: 1.2, radius: 8 },
};
```

Build the far ramps with `litRamp(…, { fog, fogAmount })` per band (§14) so the hued haze has its entries.

### Golden hour — OPEN
Low warm key from one side, long shadows, violet shade, warm haze pouring through the gap in the sky.

```js
// recipe: golden
const SUN = [1, 0.66, 0.36], DIR = [-0.82, 0.57];  // light travels left and down: the sun is low on the right
const env = {
  palette: 'scene',
  sky: { top: hexToLinear(0x4a3050), bottom: hexToLinear(0xe8a888),  // slivers only, + skyRamp (§10)
         glow: { x: 0.8, y: 0.62, radius: 0.5, color: hexToLinear(0xffe0b0), levels: 3, dither: 0.2 } },
  well: { x: 600, parallax: 0.25 },  // far-layer px
  ambient: { near: [0.1, 0.08, 0.13], far: [0.3, 0.22, 0.28] },
  sun: { dir: DIR, color: SUN, intensity: 1.35, wrap: 0.5, cast: { floor: 0.18, floorFar: 0.5 }, farWell: 1 },
  gi: { sky: [0.12, 0.09, 0.1], skyBelow: 0.1 },
  fog: { near: [0.22, 0.12, 0.12], far: [0.55, 0.36, 0.28], start: 0.5 },
  shafts: { mode: 'parallel', dir: DIR, color: SUN, intensity: 0.3, levels: 2, streak: { contrast: 0.2 },
            sky: 0, glowWeight: 0 },  // haze on the far layers only, even beams (no round source)
  bloom: { threshold: 0.92, intensity: 1.4, radius: 10 },
};
```

`farWell: 1` keeps the key inside the shafts' well (the far planes beside the gap stay in shade); `sky: 0` and
`glowWeight: 0` keep the haze's disc and arcs off a PAINTED sky. Both have their row in §10. **The sun stands IN the picture:**
`env.sun.at: { x, y, reach }`: behind the play plane every px takes the key from that place, so masses left and right of it
are lit from their own side (a sunset between headlands, a moonlit valley); the play plane keeps `sun.dir`.

**Daylight over a layer stack: keep the darks, bake the far light, move the key.** A bright haze lifts every plane's
black to `share × haze colour` (`stack.planes[i].floor`); the default shares are a dusk fog and wash a day scene out
(*test*: dark share 0 % against 8 % in the picture the scene was built from). The gate is `round.mjs`'s `value structure` row (`checks.md` §1).

```js
// recipe: day-stack
const stack = layerStack({ planes: 4, near: 1, haze: { preset: 'day', color: 0xe8c8a0 } });  // floors .10 near … .42 far
const env = stack.apply({  // + fog.hue / form .5, keepShade, shadows, cloud shadow, shafts
  sky: { top: [0.2, 0.3, 0.6], bottom: [0.8, 0.7, 0.6] },  // slivers only: paint a sky that shows
  sun: { dir: [-0.82, 0.57], color: [1, 0.7, 0.4], intensity: 1.3 },  // your own fields win over the stack's (below)
  rim: { plane: true, gain: 2 },  // a LIT PLANE: 2 px where a big mass faces the key; no outline
});
// far planes, in their bake stage: bakeRim(ctx.layers.bg2, { dir: env.sun.dir, color: 0xffd9a0, plane: true, flank: 8 })
// after a frame: r.stats.key = { sun, shadows, cast, cookie, drift, cloud, cookieFar, shafts, rim, farShadow }: what
// the env ASKS of the key (cloud 1, rim 3 here). Whether it is SEEN to move: round.mjs, the `key motion` row.
```

- **Darks.** `haze: 'day'` fits the shares to value floors (`haze.floor: { near, far }` for your own; the whole row is
  `HAZE_DAY`: `{ ...HAZE_DAY, color }`, or one of yours for air under water, a dust storm, a smoky hall); a stack warns
  when a floor passes `haze.limit` under a bright sky. Framing ink near `0x0c0e19`; shade sides and undersides by
  normals (`scenes.md` §6), and count on about 8 % of the frame under L 0.2 when the reference has it.
- **The key moves, and is SEEN to.** `light: 'day'` (it comes with the preset; `{ cookie, shafts, shadows }` for
  your numbers) sets CLOUD SHADOW on the play plane: `sun.cookie { kind: 'cloud', contrast: .34, scale: 240, speed:
  6 }`, a few large masses in flat levels that slide by whole px, plus shafts and cast shadows. A dapple is leaf light under
  trees and hardly seen to move. Lamps alone are not "animated light" by day.
- **Cloud shadow on the planes behind.** `layerStack({ haze: 'day', light: { cookie: { far: 0.6 } } })` (or
  `sun.cookie.far` .5–.8 in your env): every background plane shows its own field, evaluated at the px's OWN LAYER
  POSITION, smaller and slower by its parallax and squashed by `farAspect` (3: shadows lying on a sea or a plain).
  It moves in time, never with the camera: `rigid.mjs` passes. The stack still holds a dapple's `far` at 0.
- **What casts.** Only play-band receivers take a per-frame shadow, from px NEARER than them and from play-band
  solids (`occ` ≥ 128, ≤ 192 px toward the light). A hull at `Z.PROP` over a deck at `Z.SURFACE` with `occ 0` casts
  nothing. A figure's shadow needs a lit receiver behind it or `contactShadow` (`scenes.md` §8.25). Planes behind
  take baked shade only: `castKeyShade` + `sun.farShadow` (§12) and `bakeRim`.
- **Low sun.** An `occ: 255` solid is a slab: the key lights `cast.soak` px under its top and leaves the rest in its
  own umbra, and it shades everything `cast.dist` px down-light. Right for ground and ledges; under a sun below
  about 45° it turns a hull, an envelope or a tank grey and puts the whole deck in shade. Paint such a mass with
  `occ: OCC_CAST` (176) instead: it keeps the light its normals give it, is never shaded by its own body, and throws
  its shadow at most `sun.cast.casterDist` px onto what is under and behind it, on the ground or on ANOTHER form
  caster: a bar, an overhang or a second mass above an `OCC_CAST` body shades only the px of that body within
  `casterDist` of itself. `casterDist` is ONE cap for every form caster (12–64); under it cast length follows the
  caster, and a cover (`occ: OCC_COVER`, 192: an awning, a porch roof) shades the whole cap however thin (§21, §22). Keep ground and ledges at 255; `sun.cast.self: false` makes every
  solid a form caster that sweeps the whole cap. With slabs under a low sun, also raise
  `cast.floor` to .35–.45 and cut `cast.dist` to about 100. Look at `--view shadow`: more than half the play plane dark
  means a mass is shading itself.
- **Rim: a lit plane, not an outline.** `rim: { plane: true }`: an edge that faces the key along x is `round(width ×
  |dir.x|)` px wide, a top `round(width × |dir.y|)` (`width` 2, max 4), and only a mass at least `minThick` px (10)
  thick, into the mass and along the edge, takes it. Posts, poles, crate lips, ropes, nets and grass keep their own
  colour (what moves before a mass changes nothing in its rim), and the foreground takes none unless you pass `fg`. Far
  planes: `bakeRim({ plane: true, minThick: 8 })`.
  The line modes stroke EVERY silhouette that faces the light: `rim.line: true` (one solid line, `solid` .5) and the
  plain edge (albedo × colour: dotted on ink) put a cream outline round crates, lattices and the framing ink. Use
  them only for a subject that is drawn outlined. The world's end is not an edge: in every mode a neighbour beyond
  the play layers' own extent is never open, so a mass that runs off the end of the level takes no rim on that cut.
- **Darks under the day haze.** The preset sets `fog.keepShade` .5 (haze × (1 − k × shade)) and `sun.farShadowAir`
  .35 (the share of shafts and `env.areas` pools that still lands on full shade). Both act ONLY on a background px
  that carries baked key shade, with `sun.farShadow` set: mark door voids, deep undersides and the lee of a mass
  (`paintKeyShade`, `castKeyShade`, `buildWall({ deep: true, keyShade: 1 })`, `cliffFace({ deep })`). Without the
  marks nothing changes, and shafts and sun pools lift the far band back to one mid value (`round.mjs`: FAR BAND).
- **`stack.apply(env)` lays the stack's sun and shafts UNDER yours**, field by field (`sun.cookie`, `sun.cast`,
  `shafts.streak` too). One warning names every field where they differ (`sun.shadowLength 70 (stack: 120)`): read
  it once, it is a list of your overrides. Fog and ambient remain the stack's.

### Interior lamplight — CLOSED
Warm lamps inside, cool daylight through one window (an area light along its sides and sill).

**Back walls are `occ 0`.** So are panels, shelves, fixtures and all the actors stand in front of (§2, §15); only the floor and
solids that must cast a shadow keep a play layer's 255. Check `--view occluder`: the back wall must be black.

```js
// run: interior-walls — inside a bake stage (ctx): the back wall first, at occ 0; then the floor, a real occluder
const P = ctx.layers.play;
P.brush({ z: Z.WALL, occ: 0 });  // back wall: lit by the lamps, blocks nothing
P.rect(0, 0, 640, 300, WALL[3]);
P.brush({ z: Z.SURFACE, occ: 255 });  // the floor: the one solid here
P.rect(0, 300, 640, 60, FLOOR[2]);
```

```js
// recipe: interior
const env = {
  palette: 'scene',
  sky: { top: hexToLinear(0x9ab8e0), bottom: hexToLinear(0xe0ecff) },  // daylight seen through the window
  ambient: { near: [0.05, 0.045, 0.055], far: [0.12, 0.13, 0.16] },
  fog: { near: [0.35, 0.4, 0.5], far: [0.55, 0.62, 0.75], start: 0.5, density: 1.2 },
  sun: { intensity: 0 },  // nor outdoors. A sunny day out there: leave the sun on, with dark: 1, darkFar: 0, darkAmbient: 0
  gi: { sky: [0, 0, 0], emissiveGain: 2.2 },
  dark: 0.4, darkFar: 0,
  lights: { wobble: 0.3, soak: 40, shadow: 2 },
  bloom: { threshold: 0.9, intensity: 1.6, radius: 10, glow: { gain: 1.8, radius: 8, window: 10 } },
  toe: [0.006, 0.0055, 0.0065, 5], actorLight: [0.12, 0.11, 0.12],
  litClamp: 0.65, emissiveGain: 0.5,
};
// per frame (render): the key lamp is `important` (never faded by the budget when fills are added later). 1.4 is for one lamp:
// three or more, or `soft` ones past radius 100, flood a wall with their own colour. Start those at .3
for (const l of lamps) r.addLight({ x: l.x, y: l.y, color: hexToLinear(0xffb36b), intensity: 1.4, radius: 100, kind: 'point',
  important: l.key, name: l.name });
// its panes lie on the floor (§7)
addAreaLight(r, { shape: 'rect', x: win.x, y: win.y, w: win.w, h: win.h, edges: 'lrb', offset: 2,
  color: [0.55, 0.7, 1], intensity: 0.35, radius: 120, floor: floorY, through: [2, 3] });
```

**The dark and shadow knobs** (what each does: `ref.mjs env lights`, `env dark`):

- `dark` darkens the play plane where the darkness map says 255 (no map = everywhere); lamps and emitters do not dim: 0.4 an
  interior, 0.5 night, 0.85 a cave. `darkFar` is the same for everything behind it: 0 = a lit view through a window, 0.2–0.3
  night, 1 a cave. `darkAmbient` 0.6–0.85: what stays of the fill keeps forms readable.
- `lights.soak` 28 (how deep light reaches into the solid it falls on; 40 against speckle), `lights.shadow` 6 (px a lamp fades over
  through other solids; 12–16 with figures or props by a lamp).
- Something `occ 255` beside a lamp: `lights.shadowMin` 0.25–0.45 (no black cone), `lights.penumbra` 0.15–0.25 (a half-tone edge
  that widens, not a stepped wedge). `lights.normal` 0.4–0.6 on structured walls (§13).

### Other moods as operator settings

Five more sets, as rows: what the frame needs, and what each operator was set to when it worked. Intensities and
shares are plain numbers; lengths are shares of the frame.

| the frame needs | key | fill near / far | air | local light | shade, bloom, grade |
|---|---|---|---|---|---|
| no readable key: even light from above | `sun.intensity` 0.35, `wrap` 0.9, nearly overhead; `cast { floor: 0.45, floorFar: 0.75, spread: 0.2 }` | 0.3 / 0.45, neutral | `fog.start` 0.46, `density` 1.3, grey | none | `grade { saturation: 0.8, contrast: 0.95 }`; `bloom.threshold` 1.2 |
| dark and open: pools carry the picture | cool, 0.3; `cast { floor: 0.3, floorFar: 0.6 }` | 0.05 / 0.1, cool | `fog.start` 0.55, near black | warm `point` lamps, intensity 1.6, radius about a third of the short side; far emissive px at `emis` ≤ ~60 (§15) | `dark` 0.5, `darkFar` 0.2; a `toe`; `litClamp` 0.55; `emissiveGain` 0.6; `bloom { threshold: 0.9, halo: 0 }` |
| dark and closed: emitters only | `sun.enabled: false` | 0.04 / 0.05; `gi.sky` 0 | none | a plain light at each emitter, intensity 0.5; `gi.emissiveGain` 1.2; `lights.pool { k: 2.4, reach: 1.8 }` | `dark` 0.85, `darkAmbient` 0.85, `darkFar` 1; `toe`, `toeAlbedo`; `litClamp` 0.45 |
| a dense medium lit from above | from above, 0.9, `wrap` 0.7, dapples by `sun.cookie` | 0.1 / 0.2, in the medium's hue | `fog.start` 0.5, `density` 1.6; `shafts` from above the view, `levels` 3, with `streak` | none | the sky band lighter at the top |
| a flash in a dark open frame | 0.25, and + 2.2 for two frames | 0.07 / 0.13 | `fog.start` 0.48, `density` 1.2 | none | a storm: `createLightning` (`life.md` §3) does all of it; by hand: `pulse(t, loop, n, …)` drives `sky.gain`, `sun.intensity` and `gi.sky` together (edit the env object in place); `grade.saturation` 0.75 |


## 5. Rigid background light

**Rule.** Behind the play plane every light, haze, sky, fog, GI and dither term is a function of the pixel's own
LAYER position. Nothing there is recomputed per frame from the screen; a background layer may only translate at its
own parallax and be covered by nearer layers. And it must still look lit, not flat. Things may move IN TIME on a
background plane when they are placed in that plane's own layer px: kits and painted art on a `plane`, sliding rows,
cloud shadow with `cookie.far` (§4). `rigid.mjs` fails content that is off its layer, however small (`--max-off`).

**Why.** When the camera pans, screen-space light slides over the layers at the wrong rate and the background
re-forms: patches wobble, beams crawl over hills, contour bands swim through the palette snap. No light behind at
all reads as flat cardboard.

**How the engine keeps it:** shafts are frozen once per scene (`setLayers` with fresh layers); sky glow and the
well are evaluated at the pixel's home camera; the lamps of a layer (`env.lamps`) are worked out once, in its own px; GI behind is the constant `gi.sky × gi.far`; fog height uses the
home world y; dither is anchored per layer; the play plane uses world-space caster, sky and darkness maps.

**What breaks it (your code):**
- anything per frame over background layers that depends on the camera or screen: a glow disc behind a lamp, an fx
  beam in a scrolling scene, a sky computed in screen px;
- animating any bg field (`shafts` shape, `well`, `sky.glow`, `fog`) — shape changes also re-freeze (up to ~20 ms);
- strong bloom in dark scenes: halos of lamps and of background emitters are world-anchored and slide against the
  layers (§10 has numbers);
- a background layer with parallax exactly 1 (it joins the play plane's scroll class whatever its z).

**What may move over the background:** bloom halos and particles. Draw weather and moving volumes under
`fx.style({ air: true })`. The check, its gates, its switches (`--fixed` for a locked camera, `--noair`,
`--air-planes`) and what it answers with no background in view: `checks.md` §4. Run it with lamps off AND on.

## 6. Darkness map, gobos, caster rects

**Darkness map** — darkness that belongs to places, in world space:

```js
// run: noon — a dark zone from world x 464 on, feathered over 8 tiles
env.dark = 0.85; env.darkFar = 0;  // 255 in the map = dark 0.85; the background stays lit
// once, after setLayers: r.setDarkMap(cols, rows, data, { x, y, tile }) — one byte per tile, row 0 = top
const cols = 120, rows = 45, dark = new Uint8Array(cols * rows);  // 8 px tiles over a 960 × 360 scene
for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) dark[y * cols + x] = Math.max(0, Math.min(255, (x - 50) * 32));
r.setDarkMap(cols, rows, dark, { x: 0, y: 0, tile: 8 });
```

- The key and the fill dim (40 % of the fill survives by default, so form stays); lamps and emitters do not: they make pools. Set
  `darkFar` explicitly, or the background takes `env.dark` in full.
- The array is NOT copied: mutate it (feather borders over 2–8 tiles; ease a zone over ~1 s) and call
  `setDarkMap` again. `clearDarkMap()` when the scene changes. `preview.mjs` draws the map too.

**Gobo** (lattice, blinds, leaves). For a lamp use a spot's `cookie` (§2), for a few bars over the sky `shafts.bars` (§7): this
recipe is for the key light on the play plane, whose cast shadow cannot be a lattice (a band of ribs is solid to it). Use the
darkness map at 1 px per texel with a transmission function, and reuse that function for motes and mist, so everything agrees:

```js
// recipe: gobo
const DIR = [0.56, 0.83];  // the sun ray (travel direction)
const sunAt = (x, y) => {  // 0..1: how much sun reaches world px (x, y)
  const u = x - (y * DIR[0]) / DIR[1];  // where the ray crosses the roof line y = 0
  const k = ((u % 34) + 34) % 34;  // rafters every 34 px, 5 px wide
  if (k < 5 || u < 40 || u > 820) return 0;  // rafter or outside the glazed span: shade
  const pane = Math.floor(u / 34) % 5;  // a few whitewashed / dusty panes
  return pane === 1 ? 0.35 : pane === 3 ? 0.65 : 1;
};
const env = { palette: 'scene', ambient: { near: [0.1, 0.1, 0.11], far: [0.36, 0.34, 0.3] },
  sun: { dir: DIR, color: [1, 0.82, 0.55], intensity: 1.6, wrap: 0.5 },
  dark: 0.9, darkAmbient: 0.1, darkFar: 0,  // dark kills the key where the map says shade, keeps 90 % fill
};
// once, after setLayers: 1 byte per world px (tile 1) over the whole scene
const SW = 960, SH = 360, map = new Uint8Array(SW * SH);
for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) map[y * SW + x] = Math.round(255 * (1 - sunAt(x, y)));
r.setDarkMap(SW, SH, map, { x: 0, y: 0, tile: 1 });
```

A tile > 1 blurs thin bars; only the play plane and foreground read the map; make the lattice itself `occ 0`. Shade that moves over
every plane alike (leaves over water and what floats on it): rows of `fx.rect` in one dark tone, alpha .2–.4, under
`fx.style({ on: [0, 1] })`, a nearer `on` limit sparing what is nearer; put the shaded tones in the palette.

**Caster rects** — static solids that objects own (a gate, a hatch) go into the world-space shadow mask so they
shade the play plane on or off screen. Values are copied; call again when the set changes; max 64; movers (lifts)
do not belong here (they shade from the frame while on screen):

```js
// run: noon
// once, after setLayers (and whenever the set changes):
r.setCasterRects(new Float32Array([400, 220, 16, 92,   600, 180, 40, 8]), 2);  // x, y, w, h in world px; null = none
```

**A play plane on several layers: say which layers cast.** The key's cast shadows come from ONE world-space mask,
by default made of one layer: the first parallax-1 layer of the list, or the one named `play`. A tree, a building or
a vehicle on another parallax-1 layer then shades as a mover does: `actor` px at most (24) and only while on
screen. Hand the layers over:

```js
// run: noon
app.setLayers(baked, { casters: 'all' });  // every parallax-1 layer; or a list: ['tree', 'house', 'ground']
r.setEnvironment(mergeEnv(env, keyLight({ azimuth: 120, elevation: 35, caster: 96 })));
```

- The layers then cast as the same art on one layer does, on the ground and on each other, on screen or off.
  Paint what casts with `occ: OCC_CAST` (a crown, a hull, a wall), the ground `occ: 255` (a slab) or 0 (a floor
  seen from above: it receives everywhere).
- Length is the caster's own body along the light × cot(elevation), `caster` px at most (48 by default, less under a high key).
  A crown whose underside is h px over the ground needs `caster` above h / sin(azimuth). The march stops at `sun.cast.dist`:
  under a high key (60°) merge `{ sun: { cast: { dist: 192 } } }` after it; a shade needing over 192 px does not land.
- Only parallax-1 layers can be in the mask: a plane behind keeps baked shade (`bakeCast`, §22). `r.casterLayers.left` names the
  parallax-1 layers that hold casters and are not in it: it should be empty. A member repainted every frame costs about 2 ms.

**A lit pane on a casting wall** (a window, a hatch, a panel painted `occ: 0` on an `OCC_CAST` body at its
depth) is part of that body whatever its size while the body encloses it: the wall does not shade it, nor itself
across it. A mark that reaches the body's edge is an opening: keep 1 px of wall round a pane.

## 7. Area lights, landing light and light in the air

**Area light.** One point light at the centre of a big emitter sits inside the emitter's own occluders, is soaked,
and lights nothing. `addAreaLight` lights from its outline: a line of light along every edge of a rect, a ring of soft
samples round a disc, so that no round pool shows beside a window. Put the outline ON the frame (`offset` 0–2, frame `occ 0`).

```js
// run: interior — a round window or backlit disc: soft samples on its frame
// per frame (render):
addAreaLight(r, { shape: 'disc', x: win.x + win.w / 2, y: win.y + win.h / 2, r: 36, offset: 2,
  color: [0.55, 0.7, 1], intensity: 0.5, radius: 150 });
```

Start at an intensity of ≈ .55 × a single light's (it is that of one sample per radius × .3 px of lit outline: a longer window sheds
more). Places of the budget (§2): a rect one an edge; a disc, or a rect with `weights` or a `kind` of its own, 3 to 12, or its `samples`; what falls
through it (below) one for the floor, one for the wall, one a body. Bake the emitter's frame / bars `occ 0`.

**What falls through it** is never a round pool: sunlight draws the opening, its bars and what stands on its sill. Give the row of the floor:

```js
// run: interior — a grate overhead; an opening in a side wall, over the wall behind and down to the floor
// per frame (render):
addAreaLight(r, { shape: 'rect', x: 190, y: 0, w: 48, h: 40, from: 'top', through: [6, 1, 3], floor: floorY, color: [1, 0.96, 0.86] });
addAreaLight(r, { shape: 'rect', x: 0, y: 60, w: 50, h: 64, from: 'left', through: [2, 2], floor: floorY, color: [1, 0.9, 0.7] });
```

- **It falls** as the scene's shadows do (`env.sun`), softer the longer its way; `fall: [down, sideways]` px per px of height for a light of
  its own (a low sun: [.6, 1.4]). `sunlight` (1.5): its strength; `intensity: 0`: no light on the wall round it.
- **`through`**, what is open: the baked layer (px that are empty or shine: bars, a jug on the sill) · `[across, down, bar]` panes ·
  `(x, y) => 0..1` · rows, a set a state for what moves (spokes).
- **`from`**: `'back'` (the wall behind) · `'left'` / `'right'` (a side wall, `w` px deep) · `'front'` (before the viewer) · `'top'`.
- **Who stands in it**: `bodies: [{ y: feet, on: [z0, z1] }]`.

**Landing light**, a glow with no picture: a SOFT light (no core) a few px over the floor; `aspect` .3–.5 there, 2–3 on a wall, `gi` .25.

**Which air-light tool where:**

| where the beam must show | tool | rigid when scrolling |
|---|---|---|
| sky, background layers, through gaps | `env.shafts` (frozen) | yes |
| the beam of a lamp | `env.air` (§2) | it moves with the play plane |
| light through a window on a back wall ON the play plane | a soft fx volume (`fx.plume`, `turn: 'axis'`, `scenes.md` §8.18), drawn behind the actors, PLUS its picture where it lands (`floor`, above) | no — locked camera only |
| glow round a flame | `bloom.glow` (gain ≤ 2, radius 7–10); small lamps: the table below | yes (world-anchored) |
| a few slanted bars over the sky and the planes behind (a sun shaft with a shape) | `env.shafts.bars` (below) | yes: each plane in its own px |

Shafts composite as haze × smoothstep(zNear .5, zFar .95, z): a back wall at .56 gets ~5 %. Moving the wall to BG1
shows beams but lamps stop lighting it. A window NEAR the viewer throws a fan, not parallel bands: `shaftFan` (`scenes.md` §8.27).

**A sun shaft with a shape: `env.shafts.bars`.** Plain `env.shafts` is a haze for a well in a ceiling: over an open
or painted sky it gives a blot at the gap, or an even veil when pushed. For a few slanted bars of light add `bars`:

```js
// run: noon — three bars from a gap at layer px (184, 15), along the key
env.shafts = { intensity: 0.6, color: [1, 0.95, 0.8], levels: 3,
  bars: { x: 184, y: 15, count: 3, width: 12, pitch: 30, length: 220 } };  // bars: true = the defaults
registerPalette('scene', buildPalette({ ramps: [SKY, FAR, ...airRamps([...SKY, ...FAR], env)] }));
```

- Everything behind the play plane receives them (a back wall at WALL depth too). On the play plane,
  what is 2 px thick or more cuts a bar along the light and takes none. Where a bar should land, add a pool
  (`env.areas`, `shape: 'pool'`). Through a crown or roof ON the play plane: `shafts.zNear: 0.3`.
- In a scrolling scene a bar across two planes breaks by the difference of their scrolls: keep a shaft on one plane or the sky.
- Look with `--view haze`. Moving `x`, `width` or `length` is free (fade a shaft by walking `length` to 1); a new `intensity`,
  colour or direction rebuilds the frozen light. The bars do not sway or drift.

**Glow round emitters lands on the wall.** 85 % of the bloom on a surface px LANDS as light on its material (`bloom.land` .85:
glow × albedo × `landGain` 4, at most 1.5 × the plain add): the bricks round a lamp brighten in their own hue, the joints stay
dark. Sky px and emissive px take the plain add. `land: 0` is a veil: one flat colour over the wall's texture, and a grey or violet
"soap bubble" where a warm glow lies on a cool wall.

| small emitters (lamps 3–6 px, a string of lights, lit windows) | value |
|---|---|
| `bloom.halo` | 0 (halo .5, radius 10 draws a ~20 px disc round each lamp, *test*) |
| `bloom.radius` | 5–8 |
| emissive byte of the lamp body | 90–130 (230 blooms a 3 × 5 lamp into a pale ~12 px disc, *test*). `round.mjs` checks it only where a `__px.lights()` row carries `emis` (the pages and the starter do, a kit lamp does not). The kits: a lit weight on a thread (`swung`) 110, the row `BULBS` 120, `createLamp`'s fixture glass steps 90 / 150 / 210 (× .65 by day) unless `fixture.emissive` sets the top step |
| each lamp's light | `soft: true`, radius 30–40, `gi` 0–.2, intensity .3–.5: the pool on the wall is the glow (a soft light has no `bloom.glow` halo). The pages of `assets/pages/` do this for a plan lamp whose place lies on a shape with role `light` or `opening` that lies on another shape of its plane: `soft: true, intensity: 0.3` |

**Lit fx in the dark.** `fx.style({ lit: true })` multiplies the fx colour by the scene light at that px: ambient +
key + GI, NOT the analytic term of `'point'` lights. A lit veil, plume or mark goes invisible where the scene is
dark, and a `'plain'` light's small GI disc shows inside a lit veil as a bright disc.

| you want | do |
|---|---|
| a mark that must read in the dark (a floating symbol, a speech mark, sparks) | `lit: false`, colour from the palette |
| smoke or fog that glows near lamps and stays dark elsewhere | `lit: true`, `blend: 'alpha'`, `absorb` .3–.5; the lamps need `gi` > 0 (their GI is what lights it) and `soft: true` (a wide GI disc, no bright dot) |
| a veil that sits BEHIND the actors | `z` between the actors and the wall: `z: Z.WALL - 0.01` (z 0 draws over everything) |
| a veil over a dark sky that must still show | `lit: false` with a dark veil tone, or raise `ambient.far` |

## 8. Loops and time-driven light

Light has periods of its own: `lights.breath` (± .02 over 4.2 s), the sway and breath of shafts, drifting cookies. A scene that
states its loop (`inspect().loop`, what `record.mjs` reads) closes with no setting here: every period snaps to a divisor of it,
every drift stops and lamps are there at once. `env.loop` is for a page without `createApp`, or for light that repeats faster
than the page. Checks: `shot.mjs --t 0` and `--t T` byte-identical; `record.mjs --motion` (a flickering lamp over a wall shows
as a solid hot area).

A lit thing that rides with the camera (a train in a pan, a boat) slides under light that hangs on places of the world, and the
borders between its tones crawl: `lights: { wobble: 0, breath: 0 }` (`scenes.md` §8.20).

**Light from effects.** The fx pass is bright to the eye and lights nothing. Steady glow lights through `r.emit`: it ends
128 px off, so far walls hold still. A burst goes to flash pools: in the GI its swing would make far px flip.
`createMarks` (`drawn`, `staged`), `createShots` and `createLightning` light by themselves. Where many bursts feed the sun or the
sky, let each fade smoothly (`steps: 0`), or whole flat areas turn on one frame. A flash of your own: `gi: 0`,
beside a steady light that carries the GI; bursting px of a drawn emitter glow without feeding the light with the Batch
style `emisGI: 0`.

```js
// run: interior — embers and hammer sparks (ps: a particle pool)
const pools = createFlashPools();   // once
ps.drawInto(r.batch, r.fx, { add: { blend: 'add' }, emit: r, flash: pools });   // steady types, bursts
pools.commit(r);                    // last, after the lamps
```

## 9. Quality tiers and cost

| tier | GI | use |
|---|---|---|
| `high` (default) | radiance cascades, 1 px probes, 5 cascades | the reference look; captures |
| `med` | the same on 2 px cells (≈ ¼ of the GI cost) | weaker GPUs |
| `low` | analytic: ≤ 32 lights with soft shadows + a blur of emissive px and of `r.emit` marks | integrated / software GPUs |

Frozen shafts (marched once per scene) and bloom do not change with the GI tier, so the tiers read as one picture.
Switch with `?q=high|med|low|auto`, `r.setQuality(q)`, `r.setAutoQuality({ floor: 'low' })` (AUTO steps down after
two slow 120-frame windows: > 10 % of frames over 18.5 ms), or `await r.calibrate({ budgetMs })`. Measure with `r.bench({ frames: 24 })` (GPU ms per pass by
subtraction; pause the loop first).

Measured with `r.bench()` at 640 × 360 (GPU ms per frame, high / med / low): daylight with 3 point lights 1.1 /
0.7 / 0.5, night with many background emitters 2.3 / 1.6 / 0.6, an interior with lamps and an area light 1.8 / 1.4
/ 0.9; on a software rasteriser ~107 / ~41 / ~28 (use `low` + AUTO). Most of it is GI, which grows with emitters
and lights in view; frozen shafts cost ≤ 0.02 ms per frame.

Once per scene: palette LUT 35–70 ms (`r.preloadPalette(name)` early; cached per palette), frozen shafts 3 ms for a
one-screen scene and up to ~20 ms for a long scrolling one (hold a fade on `r.lightPending`), GI sky map over a few
frames. Captures call `r.settle()` first (GI history); scripts do this for you.

## 10. Pitfalls, with numbers

Numbers marked *test* were measured on the recipes above (640 × 360).

| problem | cause | fix |
|---|---|---|
| **lit px turn grey, brown or another ramp's hue; rings or stripes in a glow**: which paint? | the palette lacks the tones the light makes | `tone.mjs report main.js` names each paint by its ramp, the share of it that changes hue and the widest flat step; then `tone.mjs fit … --out palette.js` (§14) |
| **contour rings** round lights, sky glow, haze | a smooth falloff through the palette snap draws closed contours | on big walls: material texture first (§13); then `lights.wobble` .1–.4 + `lights.dither` ≤ .02 (defaults .4 / .02; 0 / 0 = rings); standing lights `levels 0` (`levels 3` = hard concentric discs, *test*); moving (spark) lights 3 flat levels; `sky.glow.levels 3` (`0` = a stack of contour rings, *test*); `shafts.levels 3` |
| **camouflage blotches** on a big lit wall | a flat wall + wobble: the bent contours are the only shapes on it; or tone patches from a free noise threshold (`valueNoise(x, y) > t`): round blobs whatever the wall is made of | texture that follows the structure: patterns with joints, `textureStep` (aligned by default, `{ block }` on a pattern), `patchStep`, `blockNormal`; `wobble` .12, mix ramps (§13) |
| **a mass reads as a flat cut-out** in daylight | one albedo, flat normals: the key light has nothing to model | `reliefNormals` + `sun.wrap` .9–1 (§12) |
| **noon flattens everything** | a high key adds the same light to every camera-facing px (N·L ≈ 0 for a vertical face), and the fog washes what is left | the noon recipe (§4): `sun.face` .35–.5, `fog.form` .6, relief with `ledges`, `shadeNormals`, albedo mid-ramp (dark bodies lighter, pale ones lower: §14) |
| **a hot dot or disc where light lands** | a plain point light placed on a floor or a wall to stand for light from an opening: its core (and its GI disc) sits on the surface | the opening's own picture: `addAreaLight` with `floor` (§7); a glow without one: `soft: true`, `aspect`, `gi` .2–.5 |
| **a flash speckles the whole room** | an emitter whose intensity swings feeds the GI: its bounce reaches every wall, which flips at palette boundaries | steady light for the GI + the flash part with `gi: 0`, bursting px `emisGI: 0` (§8) |
| **a black cone** or a **stepped hard wedge** behind a figure, shelf or prop by a lamp | `occ 255` near a point light: the light fades over `lights.shadow` (6) px of solid, so ~20 px of body stops it; one ray per px gives a 1 px stair edge | `occ 0` for figures, with `contactShadow` / `wallShadow` for their shadow (characters.md §3, §18); for solids that must block: `lights.shadow` 12–16 + `lights.shadowMin` .3–.45 + `lights.penumbra` .15–.25 (a half-tone edge that widens away from the solid) |
| **a translucent fx shadow or darkening vanishes** | below ~.35 alpha a dark fx over a lit wall moves the colour less than the gap to the next palette entry: the snap puts it back | alpha ≥ .5 for shadows (`wallShadow` default .55); a time change by `createToneClock` / `blendEnv`, not a dark rect (§17) |
| **things just behind the play plane go dark** | past z .58 (`behind`) a px gets no `addLight` lamp (`env.lamps` lights a layer there) and only the constant background GI | z .565–.575 (the gap band: lamps and GI reach it, it neither occludes nor emits into the light) or a little `emis`; §15 |
| **a silhouette in a lit window turns orange** | painted in a mid tone at the pane's depth: the lamps and the pane's own GI light it | paint it in the darkest step of its ramp (light × near-black stays near-black); §15 (*test*: chroma 142 → 50) |
| **the palette passes 256** / lit areas snap to strange hues | too many mix steps, or the mix ramps miss the steps a plane really paints | `paletteBudget(spec)` before the page runs; slice each ramp to body ± 2 OF THE STEPS YOU PAINT (§14) |
| **air over a saturated sky snaps to grey / lilac / mauve** | shaft haze, fog or a glow over a deep sky or water makes in-between colours the palette lacks | `airRamps(behind, env, o)` (§14); `fx.style({ ramp })` or `veilTones` for fx volumes |
| **hue-jumping bands** in a sky | the env sky is a linear-rgb lerp top → bottom; in-between colours missing from the palette snap to unrelated ramps (violet or brown stripes in a dusk sky) | a sky that shows: paint it on a z 1.0 layer (`skyGradient`, 6–8 tones, `scenes.md` §8.9); a sliver seen through an opening: the lerp's own colours in the palette (snippet below) |
| **hue shift under coloured light** | additive warm light / haze over cool material snaps to unrelated tan / khaki entries | the material keeps to its ramp, `light: { ramp: true }` (`surfaces.md` §7): it cannot happen; or a palette ramp per light colour × material mix that covers big areas (5–7 steps): `mixRamps` / `litRamp` (§14) |
| **painted sky fogged** to the fog colour | a sky layer at z < 0.97 is a lit, fogged far layer | paint skies at z ≥ 0.97: such px are written as byte 255 = sky (§15) |
| **lamps light nothing** past a wall / counter; **hard star-shaped cores** round every lamp or fill in a room | parallax-1 layers paint `occ 255` by default: a back wall painted there blocks every light in front of it | `occ 0` on back walls, counters, decks behind actors (§4 interior; §15 has the two guards) |
| **tiny far lights bloom into discs** | a 1–2 px emitter over `bloom.threshold` gets a ~11 px halo | §15: emis ≤ ~60, or plain albedo on the sky layer |
| **the far layers take no key** | `sun.farWell` > 0 with a shafts block: only the haze's well takes the key | `farWell` 0 (without a shafts block the gate is off anyway, one warning). A well with no visible haze: shafts `intensity: 0`. Shade part of a band: §12 key shade |
| **a shaded part of a far mass is one flat value** | normals hand-set to face away from the key: the key goes, and so does every facet the relief had | `castKeyShade` / `paintKeyShade` + `sun.farShadow`, and `ambient.form` (§12) |
| **discs and arcs in the haze over a painted sky** | the haze is added over sky px too, and the well's round source plus the levels draw its edges there | `shafts.sky: 0`, `glowWeight: 0` (even beams), levels 2 (§4 golden; *test* sky px changed 64 % → 2 %) |
| **far masses go to pale grey boxes in bright daylight** | dense pale fog mixes every far px toward one colour: hue and value structure go | the high-key recipe (§4): density ≤ .8, `fog.hue` .4–.6, `fog.form` .6–.7, ledges (*test*: far chroma 9 → 62) |
| **sky glow levels over a painted sky** | a `sky.glow` block rebuilds the px that still hold the env's own gradient | drop it or set `levels: 0`: the painted sky brings its own glow |
| **boil** (still frame flickers) | time-varying light re-snaps every frame: flickering or flashing emitters feeding the GI (§8 flash), a DAPPLE `sun.cookie` with speed > 0 (it morphs), lamp flicker over big walls | flicker ≤ ±5 % smooth, or ≤ ±10 % in a few steps per second; `emisGI` constant for flickering emitters (flicker in composite / bloom only); a dapple's speed 0 (a moving key is `cookie.kind: 'cloud'`, which translates by whole px: §4); target ≤ 1 % of the play plane per 0.25 s at rest; find it with `record --motion` |
| **soap-bubble halos**, a **grey / violet ring** round a lamp or a window over a dark wall | the glow added as a flat veil (`bloom.land` 0): it hides the wall and sums to a grey the snap sends to a grey ramp | keep `bloom.land` .85 (the default: the glow lands on the surface, §7). Still a disc: `bloom.halo` 0, radius 5–8, lamp emissive 90–130. A wide glow at night: lit air, `land: false` (§2) |
| **a lit fx vanishes** in the dark (smoke over a night sky, a symbol floating in a dark corner) | `lit: true` multiplies by ambient + key + GI there — not by point lights' analytic term | `lit: false` for marks; lamps with `gi` > 0 for a veil that should glow near them (§7) |
| **bloom sliding over a dark background** | bloom halos of play-plane lamps and of background emitters (lit windows) are world-anchored, not layer-anchored | at night `bloom` intensity 1.2, radius 6, halo 0, `emissive .3`, glow gain 1.4 / radius 6 (passes `rigid.mjs`; intensity 1.8 / radius 10 does not) |
| **murk** (crushed darks) | no toe in a dark scene | add `toe` ≈ the LINEAR value of the second-darkest step of your dark ramp (≈ .004–.01) with K 5, `toeAlbedo [.3, .014, 0]`, `darkAmbient` .6–.85, `actorLight` |
| **one flat slate** instead of darks | toe too high | toe .016 at K 5 took a cave's flat share 2 % → 56 % (*test*). Add the toe last, small |
| **checker / stipple** | wide ordered dither at 1× (fires in dark mid-tones) | `grade.dither` 0–.06 (.4 = stipple on every wall, *test*), `ditherFar` 0, `lights.dither` ≤ .02 (.08 about doubles a frame's lone px); past either limit with a palette set the renderer warns once (`[renderer] dither: …`; `ditherNotice(env)`, limits `DITHER_MAX`). Steps round a lamp are cured by ramps that hold the lamp-lit tones (§14) and `lights.wobble` .1–.4; shadows are flat levels, never dithered |
| **flat light** | light painted into albedo, fill too high | lit : shadow 1.2–1.4 : 1 reads flat; aim 1.7–2 : 1 (sunlit interior: ambient .25 / sun 1.15 → flat; .09–.12 / 1.6 → right) |
| **flat light, by the numbers** | the fill carries the picture: lit and shaded sides sit under a stop apart, pools do not read | `round.mjs`, row `light range` = log2(p90 / p10) of the play band in stops: under 0.9 it reads flat (lamp-lit rooms measure 2.5–5.4, exteriors 1.3–2.9). Lower `ambient.near`, raise the key, keep form in the shade with `ambient.form` and the toe. **Where it says `CAUTION` or `NOT READ` the view clips at light 2+: the key is NOT weak.** Do not raise it: lower what lights the band (the sun × its face, a pool's intensity, then the ambient) and paint pale bodies mid-ramp |
| **the fill is over the ceiling** | `ambient.near` past half of the key (the sun + the strongest light of the frame) | `stats.ambientCeiling` holds fill / key while it is past 0.5 (0 = fine; the round prints it). `ambient.ceiling: true` adds one console line per scene while you light; fill 0.05–0.3 of the key |
| **a light that lights nothing** | the light sits inside its own emitter's occluders (one point light in a 190 px backlit disc) or its fixture (a lamp cap with `occ 255` throws dark wedges, *test*) | area-light samples outside the outline; fixtures / frames / bars `occ 0` |
| **speckle** (lone px) | point-light occlusion marching through teeth, rails, rungs | thin parts `occ 0` (over a solid: that solid's occ, the next row), `lights: { shadow: 2, soak: 40, dither: 0 }`, `grade.dither 0`: isolated px 3.6 % → 2.3 %; find them with `look.mjs --maps` |
| **rays or dark streaks fan from a lamp** across a solid | occ-0 marks painted over it: one px holds one occ byte, so each mark is a slot in the occluder (`--view occluder`) | give them the solid's occ, or lay them with `tint` / `recolorRect` (§22) |
| **a low prop throws as long a shadow as a tall mass**, a tall mass's shadow is cut short, a bar on posts throws only its own thickness; a named thing more than half dark by day | `sun.cast.casterThrow` 0, a `casterDist` set without `casterThrow`, or `cast.self: false` (every form caster sweeps the whole `casterDist`); a shadow longer than the cap; the per-frame cast reads a silhouette | the own-shadow rule (§22): let `keyLight` write both, or set `casterThrow` (cot of the key's elevation); a roof that must shade what is under it: `occ: OCC_COVER`; a mass taller than the cap: `caster` or its own `bakeCast`; `round.mjs`: `own-shadow` |
| **lit surfaces snap to the flame colour** | non-emissive light above the hot palette entries; deep saturated lamp colour (55–70 % of lit px became one entry) | `litClamp` .42–.7; pale warm lamp colour `[1, .72, .4]` so each material climbs its own ramp; `warmCap` |
| **a warm SUN on white goes grey or lavender** (plaster, a sail, pale stone) | `litClamp` .7 stops white at a light grey (hue kept, value capped); a cool-tinted white albedo; no palette entries for white × the key, so the snap takes the nearest pale sky or haze entry | `litClamp` 1–1.1, a NEUTRAL white ramp, `litRamp(white, key, { litClamp })` in the palette (§14; *test*: R − B of a lit white peak −2.6 → +5.0). White under a warm LAMP is the lamp case of the row above: .6–.8 |
| **a pale mass is one flat colour on its lit side**, its pattern in `--view albedo` but not in `final` | albedo × light reaches `litClamp` over the whole side, where every tone step lands on one colour; a stronger key makes it flatter | the clamp rule (§14): the body mid-ramp, the key near 1–1.2 or `sun.face` under 1, `litClamp` 1 for sunlit white; `round.mjs`: `headroom` |
| **a warm pool on a pale surface goes cold grey** under a coloured key (`prelut` is warm) | the palette holds lamp × material and key × material, not the two together; or the lamp ramp stops short of the pool's core, has too few steps, or is built at another share of the key than the surface shows | the key folded into the lamp ramp's `fill` (§14); `round.mjs`: `lamp-ramps` names each area. A pale body painted high (luma .55 or more) sits at the clamp under the key alone, and the rim of its pool loses its hue whatever the ramp: the clamp rule first |
| **dim warm-lit darks snap to a cool hue** | a dark material under a small warm light has no lit-dark entries; the snap takes the nearest dark of a sky or night ramp | a `litRamp` per emitter colour × dark material from its darkest steps (`from: 0, to: .5`) |
| **silhouettes turn brown** near strong lights | thin dark bars receive the rim light | bake them in steps 0–1 of their ramp |
| **back wall ignores `ambient.near`** | fill is blended by z: WALL gets 42 % of `far` | move `near` and `far` together, or set `ambient.bg1..3` for bands |
| **background darkens with a darkness map** | without `darkFar` the background follows `env.dark` in full | set `darkFar` explicitly (0 = lit background, *test*) |
| **lights fade out**, the key lamp goes out when a fill is added | more than `lights.budget` (12) analytic lights per view: the last in rank fade (§2) | `important: true` on the key light; count area lights (§7); ≤ 8 pool-sized lights per screen; `budget` ≤ 16 (§2) |
| **tint everywhere** | tinted fill / `grade.tint` shifts every material (a green fill turned rust green-brown) | keep fill and tint near neutral; take hue from albedo, fog, sky, emitters |

```js
// run: golden — the env sky gradient is a LINEAR-rgb lerp top → bottom: for a sliver, put those colours in the palette
const skyRamp = (top, bottom, n) => Array.from({ length: n }, (_, i) =>
  rgbToHex(...top.map((c, k) => linearToSrgb(c + (bottom[k] - c) * (i / (n - 1))))));
registerPalette('scene', [...getPalette('scene'), ...skyRamp(env.sky.top, env.sky.bottom, 8)]);
```

## 11. LightEnv field reference

The field table is data in the engine (`LIGHT_ENV_FIELDS`). Print the rows you need; `setEnvironment` throws at a name that is no field:

```sh
node $S/scripts/ref.mjs env               # every field with its default, one line each
node $S/scripts/ref.mjs env sun.cast      # the rows under a prefix in full: default, usual range, what it does
node $S/scripts/ref.mjs env casterThrow   # a field by its last name
```

Every field is optional. Colours of light are LINEAR `[r, g, b]`; palettes, `cycles` and a vignette take `0xRRGGBB`. **[bg]** in a row: it shapes light behind the play plane, so keep it
constant, never animate it (§5). How an operator computes its term is in its module's header:
`ref.mjs api gfx/passes/sun` (key, shadows, cookies), and so for `gfx/passes/shafts`, `gfx/passes/gi`,
`gfx/passes/bloom` and `gfx/shaders/composite.glsl` (fill, fog, lamps, areas, rim, materials).

What the rows leave to you (open = an exterior, closed = an interior):

| block | in use |
|---|---|
| `paletteB` | between two palettes the colours are in neither; a change that stays in both: §17 |
| `sky`, `well` | `sky.top` and `sky.bottom` in the palette; a `glow` colour over 1 is HDR, and its bloom eats thin bars in front of it; the one `well` puts glow and shafts over the gap the sky shows through, `shafts.sources` two more shafts |
| `sun` | open: mostly down; closed or night: off or weak. A depth-offset shadow runs about `shadowLength` × the z gap px, and a gap under 3 z bytes casts none. The cast on the play plane: §21, §22 |
| `gi` | open: `sky` .1–.25, `skyBelow` .1–.3; closed: `sky` 0; a cave: `absorption` .012, `solidDepth` 6–12 |
| `fog` | its share is f = 1 − e^(−2·density·d²), d = (z − start) / (1 − start); `start` .46–.6. The stack's `haze: 'day'` sets `keepShade` .5 and `sun.farShadowAir` .35 (§4) |
| `shafts` | for a deep medium in the open; `origin` is in fractions of the view and may lie outside it; closed: `farGain` 0 |
| `bloom` | night: `radius` 6, `emissive` .3 (how much emissive bytes bloom) |
| `lights` | `soak`, `shadow`: §4, interior lamplight; `free` 3: px of a solid that a lamp's light passes before it fades. `budget`: §2 |
| `dark`, `toe` | night: `dark` .4–.95, `toe` .004–.01 with K 5; under a gobo `darkAmbient` .1; with a darkness map set `darkFar` yourself (§6) |
| across layers: `areas`, `rim`, `fog.layers`, `dof` | where areas overlap the brightest wins, so their order changes nothing. A glow that dies away without a visible edge: up to 8 shares, `areaGlow { levels: [1, .8, .6, .44, .3, .18, .09, .04], wobble: 0 }`; over a painted sky `areaGlow.sky: 0` keeps its tones and lets the glow land on what stands before it; `on: [z0, z1]` keeps an area to those depths. A lamp's `spill` (`life.areas(env)`) is centred on the lamp, a hanger's on the bob's REST point; `spill.dx / dy` move it, `spill.color` tints it. For a `rim` the world's end is not an edge (§4) |
| `loop` | leave it out: the scene's `inspect().loop` sets it (§8) |

## 12. Big masses as lit forms

A big mass (a cliff, a tower, a hill, a hull, a trunk, a wall of rock) painted as one albedo with flat normals is a
cut-out: the key light lifts it evenly and nothing says it is round, faceted or ledged. Five moves, in this order,
make it read as a form, on any plane and under any light:

| move | what it does | kit |
|---|---|---|
| 1. fields of the shape | distances to the edge, runs to air, sky exposure for ANY painted mask | `maskSurface(mask, w, h)` (organic, no grid) or `ctx.surface` (tile grid) |
| 2. break the silhouette at three scales | big: bites, ledges, overhangs of `S.px(10)`–`S.px(40)` (paint them into the mask); mid: 3–6 px erosion; small: caps, tufts, beards | your mask code, `erodeEdge`, `capColumn`, `beards` |
| 3. material at three scales | tone patches `S.px(40)`–`S.px(100)`, clumps / knobs `S.px(6)`–`S.px(10)` (never under 3 px), sparse 2 px marks — whole steps | `textureStep` (+ `edgeStep` for a worn top) |
| 4. relief normals | a faceted normal field: the engine's key and lamps model the mass; no gradient painted | `reliefNormals(pb, S, o)` |
| 5. a value plane per depth | farther = lighter body step, fewer tones, smaller detail; fog does the rest | body step per layer, `planeTones`, §14 for the palette |

```js
// run: noon — inside a bake stage (ctx): a far mass painted as a mask on its own layer, then given form
const L = ctx.layers.mid, P = new Plate(L.w, L.h), seed = 7;
ridgeline(P, { base: 0.55, amp: 0.3, tone: 1, seed });  // or your own shapes: tone 1 = solid
P.ellipse(300, 150, 24, 16, 0);  // a big bite out of the flank (big scale)
const S = maskSurface(P.d, P.w, P.h, { edgeSolid: { bottom: true, left: true, right: true } });  // continues past the layer
L.brush({ z: 0.8, occ: 0, emis: 0, nx: 0, ny: 0 });
for (let y = 0; y < S.h; y++) for (let x = 0; x < S.w; x++) {
  const i = y * S.w + x;
  if (!S.solid[i] || erodeEdge(S, i, x, y, seed)) continue;  // mid-scale silhouette by subtraction
  const step = 5 + edgeStep(S, i, x, y, seed) + textureStep(x, y, seed, { grain: 1.5, mid: 0 });  // far: no clumps
  L.put(x, y, rampAt(STONE, step));
}
reliefNormals(L, S, { seed, round: 20, grain: 1.5 });  // the key light now models the mass
```

**`reliefNormals`**: `round` about half the mass's thickness for a column, a boulder or a trunk (it reads as a cylinder), 4–8 for a
slab with flat faces; `bumps` [frequency per px, height px] for swells and knobs; `grain` > 1 ledges and strata, < 1 vertical
flutes. The normal is quantised, so every facet takes ONE tone from the light: planes, never the smooth gradient that the
snap turns into rings.

**What the key can model.** Behind the play plane the key adds `sun · (face + wrap · N·L)`; on the play plane it adds
the same times shadows. N·L is a 2D dot product with the direction the light comes FROM; `face` (`sun.face`, default
1) is what a camera-facing px gets:

| key | lit by it | use for form |
|---|---|---|
| high sun (dir y ≥ .9) | tops, ledges, the upper side of every bump — only if faces sit lower (`sun.face` .35–.5) | `ledges` (below), `grain` < 1 flutes or > 1 strata, `shadeNormals` under overhangs, `edgeStep` worn tops |
| sun at 25–45° | the flank that faces it | `round` ≈ half the width; `sun.wrap` .9–1 |
| lamps (`'point'`) | faces toward the lamp (`lights.normal` .3) | `round` 4–8, `bumps` of height × frequency near .2 or `ledges` (`surfaces.md` §10), `blockNormal` (§13): a lamp shows the edges of slabs and blocks |

Under a near-vertical sun give the form to the ledges. A dark key (under about 1)
models little behind the play plane: where a plane with normals in more than one direction
spans under 0.5 stops of light, `look.mjs` says `the key is too weak to model this plane` and the round's
`two-values` line names it. Raise the key or lower the fill (ambient) on that plane until its `light` view shows a
lit and a shade side: that is what the item measures.

**A high sun, step by step** (the numbers are in the noon recipe, §4):

1. Albedo one step LIGHTER than for a low sun (the faces sit in half light): body luma ≈ .3–.4.
2. `reliefNormals(L, S, { round: 14, bulge: 8, bumps: [[0.008, 6], [0.028, 2.4]], grain: 0.4, ledges: { every: 26,
   lip: 2, shade: 3, gaps: 0.55, wobble: 3 } })`: broad vertical flutes (grain < 1) that the key picks out on the
   side it comes from, and LEDGES, an up-facing lip (lit) over down-facing shade rows, broken into stretches.
   Bright line, dark line, mid face: the value structure a noon cliff reads by.
3. `shadeNormals(L, S, { dir: env.sun.dir, reach: 70 })`: px the key cannot reach (under an overhang or an arch,
   in a recess) face away from it, the only shadow a far mass gets under its overhangs. It bakes the sun's
   direction: re-bake (or skip it) when the key turns a lot.
4. Tone patches along the strata (`textureStep` with `course` 4–6 and `run` 40–60 on rock: long thin lenses, §13)
   and the plane's lit ramp built from the steps it REALLY paints (§14).
5. Env: `sun.face` .45, `wrap` 1, intensity 1.5–1.6, `fog.form` .6 (§4).

**Key shade: part of a band out of the key, still a form.** Behind the play plane the engine casts no shadows, and
turning normals away from the key (or `shadeNormals` over a whole region) flattens the shaded part to one value.
Bake the shade into the layer instead: `castKeyShade` marches toward the light through the mass (an overhang, the
next ridge between a px and a low sun; `body` px for the deep part of a cut-away mass), `paintKeyShade` takes any
function of layer px (everything under a terrain line, a cloud's shadow). Both write the occ byte, which behind the
play plane means KEY SHADE once `sun.farShadow` is set: the key drops to that share, while the relief normals, the
fill, `ambient.form` and `fog.form` keep the form. Baked with the layer, so rigid.

```js
// run: golden — inside a bake stage (ctx): a far band whose valleys sit in the shade of its peaks under a low sun
const L = ctx.layers.mid, P = new Plate(L.w, L.h), seed = 5;
ridgeline(P, { base: 0.42, amp: 0.36, ridge: 0.8, tone: 1, seed });
const S = maskSurface(P.d, P.w, P.h, { edgeSolid: { bottom: true, left: true, right: true } });
L.brush({ z: Z.BG2, occ: 0, emis: 0, nx: 0, ny: 0 });
for (let i = 0; i < S.w * S.h; i++) if (S.solid[i]) L.put(i % S.w, (i / S.w) | 0, rampAt(STONE, 4));
reliefNormals(L, S, { seed, round: 18, bulge: 10, grain: 0.6 });
castKeyShade(L, S, { dir: DIR, reach: 140 });  // the peaks' shadows on the band
paintKeyShade(L, (x, y) => (y > L.h - 60 ? 1 : 0));  // its foot still in the shade of a far ridge
// env: sun: { …, farShadow: 0.12 }, ambient: { …, form: 0.6 }, fog: { …, form: 0.5 }
```

The baked shade sits where the peaks hide the sun and is rigid. The baker leaves occ 0 on every layer behind the play plane (also parallax-1 ones), so nothing is in
shade until you paint it; an `occ` you set yourself on a far layer reads as shade too.

**Masks without a grid.** `maskSurface(mask, w, h, { cell, edgeSolid })` takes any per-px array (0 = air, > 0 =
material id: a Plate's `P.d`, or `layerMask(pb, { zMin, zMax, colors })` of what you already painted) and returns the
same fields as the grid's surface: `dist`, `distOut`, `up/dn/lf/rt`, `sky(x, y)` (traced on `cell` px, default 4),
`roofed`, `tops / undersides / walls` (row and column runs). `edgeSolid` says which borders the mass continues past
(default: none, the outside is air).

## 13. Big lit walls without rings or blotches

A lamp's falloff is smooth; the palette snap cuts it into closed contours. On a small surface they read as light. On a
big flat wall they read as rings (a flat tone) or as camouflage blotches (a flat tone + `wobble`), and a coloured
light jumps hue between them. Tone patches from a free noise threshold camouflage it too: ROUND BLOBS whatever the
wall is made of. The fix is on the WALL, not in the light.

**The rule: texture follows structure.** Every tone patch is a union of the wall's own units — whole blocks, runs of a
course, whole boards, strata — so its edges run along joints, course lines and seams. Few patches, large, aligned;
never a round blob, never one tone per unit (a checkerboard).

| surface | patch tool | what the edges follow |
|---|---|---|
| any surface (default) | `textureStep(x, y, seed, { course, run })` — `align: 'rows'` is the default | course lines every `course` px, run ends every `run` px (staggered) |
| boards, bark, rain-washed render | `textureStep(…, { align: 'cols', course: boardWidth })` | vertical seams |
| a pattern (masonry, planks, panels) | `textureStep(…, { block: cell })` or `patchStep(cell.cx, cell.cy, seed)` (stretched along the courses, `aspect` 2.5) | whole blocks / boards / panels |
| a coat failing (plaster, paint, render, snow) | `blockBreak(x, y, { cell: [blockW, courseH] })` (paint/shape.js) | the blocks under the coat |
| soft organic matter only | `textureStep(…, { align: 'none' })` | nothing: round patches |

1. **Structure at a mid scale**: blocks, planks, panels or tiles with joints (`createMasonry`, `createPlanks`,
   `createPanels`), joints 2–4 depth bytes deeper. Every joint and every block step cuts a contour line, so the light's
   bands break on the material.
2. **Patches by the table above**, small marks on top (`textureStep` `small`); a coat that fails, fails by blocks.
3. **Each unit a little out of plane**: `blockNormal(cell, seed, { tilt: 0.4–0.5 })` — a whole-unit tilt plus 1 px
   bevels. The lamp's value then jumps at every seam (`lights.normal` × tilt) and its bands step board by board, the
   way a painter ends each band at a different height on each board; the bevels catch the light on every joint.
4. **Mix ramps** for every lamp colour × wall material (§14), 8–9 steps for the wall that fills the frame. Without them
   the pool of a coloured light alternates between its hue and a neutral grey.
5. **Light**: `wobble` .1–.15 once the wall is textured (the texture does the breaking; .3–.4 only for untextured
   surfaces), `lights.normal` .4–.6, `lights.dither` ≤ .02 (a seam that sits on the boards), `levels 0` for standing
   lamps; radius so pools leave dark between them (a wall lit edge to edge is flat).
6. **Relief** with a slab profile so the light catches the block edges: `reliefNormals(L, S, { round: 5, bulge: 3,
   bumps: [[0.03, 1.2]] })` on `maskSurface(layerMask(L), L.w, L.h, { edgeSolid: true })`; string courses and
   cornices as `ledges`.

```js
// run: interior — inside a bake stage (ctx): a big back wall that takes lamp light without rings or blotches (occ 0, §15)
const wall = createMasonry({ courses: [11, 9, 12, 10], joint: 26, jitter: 7, tall: 0.2, seed });
const L = ctx.layers.wall, zb = Math.round(Z.WALL * 255);
for (let y = 0; y < floorY; y++) for (let x = 0; x < L.w; x++) {
  const c = wall.at(x, y);
  blockNormal(c, seed, { tilt: 0.4 });  // each block a little out of plane
  L.brush({ z: Z.WALL, occ: 0, nx: BLOCK_N.nx, ny: BLOCK_N.ny });
  L.zb = zb + (c.joint ? 3 : 0);  // joints deeper: the light finds them
  L.put(x, y, c.joint ? WALLR[3] : rampAt(WALLR, 5 + textureStep(x, y, seed, { block: c, mid: 0, small: 0.02 })));
}
```

Vertical boards: the plank pattern with swapped axes, the cell's own axes swapped back for the normal:

```js
// run: interior — boards 12 px wide running up the wall
const boards = createPlanks({ width: 12, length: 150, jitter: 0.5, seed });
for (let y = 0; y < floorY; y++) for (let x = 0; x < L.w; x++) {
  const c = boards.at(y, x);  // c.ly = across the board (layer x)
  blockNormal(c, seed, { tilt: 0.5, swap: true });
  L.brush({ z: Z.WALL, occ: 0, nx: BLOCK_N.nx, ny: BLOCK_N.ny });
  L.put(x, y, c.joint ? WOODR[1] : rampAt(WOODR, 4 + textureStep(x, y, seed, { block: { cx: c.cy, cy: c.cx }, mid: 0, small: 0.015 })));
}
```

## 14. Mix ramps: the colours light makes

A material with `ramp` (`surfaces.md` §7) needs none of this. For all others the palette must hold the colours the
LIGHT makes, not only what you paint: a pale wall under a warm lamp, a
cool stone in sun, a far plane after its fog. Missing, they snap to the nearest unrelated ramp. `litRamp(ramp,
light, o)` returns `steps` colours dark → light, one material under `fill + light × u`, capped at `litClamp`,
optionally fogged, graded (`gradeColor`); `mixRamps(ramps, lights, o)` is `litRamp` for every pair.

`light` is linear colour × the strongest value it reaches: sun colour × intensity × (1 + wrap × .75) for a key; lamp
colour × intensity × `lights.k` (3) where a pool's core lands on the surface (the `light` view is hatched), about
half of it at half the radius: its FULL strength there (a ramp that stops short leaves the pool's core to another
family). `fill` = everything else that reaches the surface: `env.ambient.near` (play plane)
or the ambient at the plane's z, plus the key where it lands too. A far plane: `fog` = the fog colour at its depth,
`fogAmount` = its fog share (24 / 48 / 70 % at BG1 / BG2 / BG3 with the default fog). Pass `from: 0, to: 1` with a
SLICE of the ramp (the steps the plane REALLY paints, body ± 2): fewer, closer entries and no cross-family snaps.

```js
// run: noon — material ramps, each under the key and under a lamp (alone and over the key), a fogged far ramp
const sunMax = env.sun.color.map((c) => c * env.sun.intensity * 1.75), near = env.ambient.near;
const lampCore = hexToLinear(0xffb36b).map((c) => c * 1.4 * 3), lampMax = lampCore.map((c) => c * 0.5);  // × lights.k: a pool's core; half: its body
const slice = (r, b, n = 2) => r.slice(Math.max(0, b - n), b + n + 1), o = { steps: 6, from: 0, to: 1, litClamp: env.litClamp };
const overKey = (ramp, share) => litRamp(ramp, lampCore, { ...o, steps: 9, fill: near.map((f, i) => f + env.sun.color[i] * env.sun.intensity * share) });
registerPalette('scene', buildPalette({ ramps: [
  STONE, CAP,
  ...mixRamps([slice(STONE, 4), slice(CAP, 4)], [sunMax, lampMax], { ...o, fill: near }),
  overKey(slice(STONE, 4, 1), 0.5), overKey(slice(STONE, 4, 1), 1.4),  // the lamp's pool where the key lands too
  litRamp(slice(STONE, 6), sunMax, { ...o, steps: 4, fill: env.ambient.far, fog: env.fog.far, fogAmount: 0.7 }),
] }));
```

**A lamp over a key** (`overKey`). Where a pool lands on a surface the key also reaches, its px run from fill + key
to fill + key + lamp: colours on neither light's ramp, so a warm pool on a pale surface under a cool key snaps back
to the surface's own ramp (`--view prelut` shows it warm). Fold the key into `fill`, once
per share of the key the surface shows ((its light with the lamp off − fill) / (key colour × intensity): about .5
on a face turned to the camera, 1–1.75 on one turned to the key), beside the lamp-over-ambient ramp for what stands
in cast shadow. A pool on a pale body has little chroma, so its ramp sits close: the lamp at the core's strength, 9
steps, body ± 1, the share within .15 of the surface's own. `mixRamps` covers albedo × light, not the bloom
ADDED over a surface: a lamp body stays at emissive 90–130 with `bloom.halo` 0 (§7), or the snap ends its glow in a
disc (`lamp-ramps`: `a glow ends in a hard edge the snap made`). Steps left in a pool are cured by these ramps and
`lights.wobble`, never by `lights.dither` over .02. `round.mjs` measures all three as `lamp-ramps`, with a pale
pool's hue and the rings of a plain point light on a plain wall: make that one `soft: true` (§7).

Budget: materials × lights × steps (2 × 3 × 6 = 36), only for materials a light covers in big areas; 8–9 steps for
a wall that fills the frame under a lamp. Count before the page runs:
`paletteBudget(spec)` makes what `buildPalette(spec)` makes without the throw (`count`, `left`, what each ramp ADDS,
a `message` naming what to cut past 224; `buildPalette` throws it past 256). Many materials under several lamps:
`buildPalette({ exact: [MIST], ramps, merge: 0.013 })` leaves out every colour nearer than that to one already in; `exact` ramps go
in whole, the ones effects are held to. A palette fits one light: retune the
env, rebuild the ramps. A scene's first page starts with
each plan material under the key and, in a lamp's radius, under the lamp OVER the key, at the default `litClamp`
(`blockoutScene().colors`); a ramp you add brings its own.

**One clamp rule.** Where albedo × light reaches `litClamp` the px is scaled down whole: every tone step of a ramp
lands on ONE colour. No material may sit there over its whole lit side (`round.mjs`: `headroom`); px at light 2 or
more are read the same way, so a higher `litClamp` clears no flooded surface. Count it per
material before the page runs: `rampUnderLight(slice, light, { fill, litClamp }).clipped`, the steps that land
there under the middle of a lit side (key colour × intensity × (`sun.face` + `sun.wrap` / 2)), stays under half of
them. Paint pale bodies MID-ramp (white at luma ≈ .3–.4, the top steps for caps and edges), then set the clamp by
the light that lands on white:

- **a warm LAMP**: .6–.8. A pool is driven far past the clamp, so at 1–1.1 it sits near white and the snap takes the
  ramp's own top steps (a cream pool, a white ring); build `litRamp(white, lamp, { litClamp })` at the same clamp.
- **a warm SUN** (the key on plaster, sails, paper, pale stone): 1–1.1 (at .7 sunlit white is a light grey whose
  faint tint snaps to a pale sky or haze entry), a NEUTRAL white ramp (a blue-tinted one lands between two
  families), and white × key in the palette at that clamp. Both lights in one frame: .7–.8.

```js
// run: golden — sunlit white keeps the key's warmth
env.litClamp = 1;
const WHITE = rampFrom([0x6c7076, 0xaeb0b2, 0xdcdcda, 0xf6f6f2], 6);  // neutral, not blue
const keyMax = SUN.map((c) => c * 1.35 * 1.75);
const WHITE_LIT = litRamp(WHITE, keyMax, { fill: env.ambient.far, steps: 7, from: 0, to: 1, litClamp: env.litClamp });
```

**The colours the AIR makes.** Haze (`env.shafts`) lightens the sky and the far planes, fog mixes them toward its colour, lamps
light the air: without those tones a deep sky snaps to grey, lilac or mauve there. Add `...airRamps(SKY, env, { fogAt: [Z.BG2,
Z.BG3], lamps: [LAMP] })` for each ramp behind (`SKY`: the colours its layer paints; `sky: false` for a wall). Fx veils:
`veilTones` (`scenes.md` §8.18).

**Or fit it, once paint and light stand.** Two coloured lamps on nine materials ask for more tones than you list by hand.
`tone.mjs fit main.js --keep look.js#GLOW --out palette.js --sheet fit.png` draws the loop before the snap and writes `PALETTE`:
kept ramps as they are, the rest by hue. It names the place the snap still changes most: look there. It holds the glow and the
fx too, and only what those frames show: keep the ramps of a flash, a menu, another level. A ramp you register later for an
effect: fit again; the page throws without it, fit runs. While you try lamps, and where every step is a decision, `litRamp` and `mixRamps`.

## 15. Plumbing rules: sky, occluders, frame, tiny emitters

**Sky.** Only depth byte 255 is sky: its albedo × `sky.gain`, no light, no fog, the far layer's scroll class; painted with
`mat: { unlit: true }` its tones stay as picked, else the grade dulls the light ones.
Painting at z ≥ 0.97 (`SKY_SNAP_Z`) writes 255 (`PixelBuf.brush`, the baker; the baker also warns), so a painted sky
layer at 0.98 or 0.995 is sky. Anything at z < 0.97 is a lit, fogged far layer. The env gradient (`sky.top /
bottom`) fills only px no layer painted: a full painted sky layer hides it, and `sky.glow` with `levels` > 0 repaints
every sky px from env numbers (§10). Build the sky yourself: `skyGradient` (undulating bands, narrow dithered seams,
a glow round the light) and `mottled()` (clouds in flat tones, `paintLobes`; `heaped()` on a plane in front takes the scene's own
light: `scenes.md` §6), `scenes.md` §8.9. Flat `ditherBands` read as stripes.

**Occluders.** `occ` 255 blocks point lights (their occlusion march), the GI and casts the sun's play-plane shadow.
The baker's default brush: `occ 255` on every parallax-1 layer at z ≤ .58 (play, and any WALL / PROP layer you add at
parallax 1), `occ 0` on every layer behind that, parallax 1 or not (there the byte is key shade, §12). Paint `occ 0` on back walls, pillars behind actors, counters and decks a lamp must light
past, lamp fixtures, window frames and bars, rails, rungs, cables (where one lies over a solid it takes that solid's
occ: one px, one occ byte, §22). `occ 255` only on what really stands between a light and a surface (the ground, a
wall the actor collides with). Check: `shot --view occluder` (occluders white).
Two guards: `bakeScene` warns (console + `stats.warnings`, share in `stats.wallOcc`) when ≥ 8 % of a parallax-1 layer
is back-wall depth (z ≥ .52) at occ 255, and the renderer names any light whose position sits on an occluder px.

**Plate tones.** `Plate.flush(pb, tones)` paints plate tone k with `tones[k − 1]`: plate index 0 is EMPTY, the list
starts at tone 1. A list written with a placeholder at `tones[0]` shifts every tone one step (clouds and skylines
turn black). `flush` warns when the plate uses a tone the list lacks, or when tone 1 would paint a black or empty
`tones[0]`.

**Frame.** `env.frame` turns EVERY px nearer than its z (default .18: NEAR .06 and FORE .14 join it) into one flat
colour: no light, no bloom, no dither, so detail painted there does not show, and a framing band of it reads as dead
space. `frame: { color, z: 0.1 }` moves the line (NEAR flat, FORE lit). A near layer that must show lit detail goes
past it: between .18 and .28 it gets `fgLight` (.1) of the key and GI rising to full at .28, so give it its own
emitters or rim light, or set `fgLight` .3–.5. What framing ink should look like: `style.md` §4.

**Depth inside a bake.** `PixelBuf` keeps the NEAREST paint per px: a write farther than what is there is dropped
without a word, whatever the paint order (ties go to the last paint): a lamp painted at its post's z + 0.01 or a
highlight at the body's z after a nearer outline vanishes. Paint what must show on top at an EQUAL or NEARER z
(`brush({ z: Z.PROP - 0.03 })`), or turn the test off for that paint (`brush({ ztest: false })`, then back on).
`bakeScene(…).stats.hidden` counts the px each stage painted under nearer paint: a missing detail shows up there.

**Tiny emitters** (stars, far windows, sparks, 1–2 px). Bloom takes any px whose radiance passes `bloom.threshold`;
an emissive px adds albedo × emis/255 × 4 × `emissiveGain`: a 2 px pale star stays 2 px at emis 60 and blooms into a disc
~11 px across at emis 220. So: stars on the sky layer as plain albedo; far lights at emis ≤ ~60; only the few emitters that
should glow get more. The levels of `bloom.quant` (.05) can show as flat discs over dark ground, under a palette too: `quant: 0`.

**Just behind the play plane** (z .565–.575, the GAP BAND). Past z .58 (`behind`) a px gets no point light and only
the constant background GI: small pale things on a layer at .585 (motes, small pale flowers, hanging fruit, far
signs) go dark under the lamps of the play plane. Between WALL .56 and .575 a px still receives lamps and the GI but
neither occludes nor emits into the light (the play band ends at WALL): paint them there (a layer at 0.57 with parallax
1, or a z offset on the wall layer), or give them a little `emis` if they must sit on a far layer.

**Silhouettes in emissive windows.** Someone inside a lit window, bars, a plant on the sill: painted in a mid tone at
the pane's depth they take the pane's GI and the room's lamps and turn the light's colour (an orange figure that reads
as a glyph). Paint them in the darkest step of their ramp (luma ≲ .05): light × near-black stays near-black, the
silhouette stays a silhouette.

**Lone pixels** that should stay (a star, a spark, a far window): `style.md` §3.

## 16. Shape normals for built forms

Domes, columns, tanks, pipes, cones, crates, plinths, globes: paint ONE flat mid tone, then `shapeNormals(pb, x, y, w, h, kind)`
gives the px the quantised normals of the form (`'sphere' 'dome' 'cylinder' 'cylinderX' 'cone' 'box'`): the key and the lamps
model it, and model it anew when the light moves. Each facet takes one flat tone, never the smooth gradient the snap turns into
rings. A cone is tilted UP by its own slope: a high sun lights it.

**Round forms over ~40 px are shaded in BANDS that follow the form** (a lit cap, crescents round it, a shade crescent on the far
edge): facets turn into a low-poly mosaic there. `shapeNormals` switches by itself; pass the scene's key as `light` (the
direction TOWARD the sun, e.g. `[0.6, -0.8]`). Cut forms and small balls keep the cells: `bands: 0`. In your own loop:
`bandNormal`, `bandShare`, `quantNormal` (`ref.mjs api paint/surface`).

```js
// run: noon — inside a bake stage (ctx): flat albedo first, then the form's normals (only painted px are touched)
const L = ctx.layers.play;
L.brush({ z: Z.SURFACE + 0.01, occ: 0, nx: 0, ny: 0 });  // occ 0: lit in full sun (§4 noon)
L.rect(470, 200, 22, 88, rampAt(STONE, 4));
shapeNormals(L, 470, 200, 22, 88, 'cylinder', { tilt: [0.3, 0.6, 0.85] });  // five vertical bands
L.ellipse(560, 300, 34, 30, rampAt(STONE, 4));
shapeNormals(L, 526, 270, 69, 31, 'dome');  // the box holds the upper half
L.rect(360, 254, 70, 46, rampAt(STONE, 4));
shapeNormals(L, 360, 254, 70, 46, 'box', { bevel: 3 });
```

It writes EVERY painted px in the box, whatever material it is: a box drawn bigger than the form re-normals the art round it.
Size the box to the form, or paint the form at its own z and pass `zMin` / `zMax`.

## 17. Light that changes during play

All pure functions of scene time:

**Emitters that switch** — windows coming on one by one at dusk, a sign flickering on, a row of lamps lit in turn.
Bake each emitter at FULL emissive as usual, then:

```js
// run: night — after setLayers; windows = [{ x, y, w, h }, …], in the 'far' layer's texels
const far = baked.layers.find((l) => l.name === 'far');
const sw = createEmitterSwitch(r, far, windows, { off: 0x1c1820 });  // all start at level 0 (dark panes)
// per frame (render): window i comes on at 3 + i × 0.35 s, over 0.5 s
sw.setAll((i) => clamp01((t - 3 - i * 0.35) / 0.5));
```

It writes baked × level into the layer's own arrays and re-uploads only that rect (`updateLayerRect`: no
re-freeze). Levels are quantised to `steps` (4) and a rect uploads only when its step changes. `off` swaps the
albedo of the emitting px at level 0 (a dark pane instead of pale glass in the fill). The renderer must still reference the layer's arrays (`setLayers` keeps them all by default; with a
`keep` list, name the layer).

**Colours that move, light that does not** (a sign, a gauge, a far band of lava; near by, a liquid that runs is `createMedium`, the way `bed`):
`env.cycles = [{ colors: RUN, period: 1 }]` with `materialId({ unlit: true, cycle: 1 })` on what is painted in those colours.
`step: n` in place of `period` puts the ring where you say: on the beat, at a changing speed. Tones that fade by hand:
`const L = liveRamp(FIRE)`, `L.set(k)` every tick, draw with `L.colors`.

**An environment that blends** — day to dusk to night, a storm rolling in, lamps taking over from a window:

```js
// run: night — DAY and NIGHT are two full LightEnvs (same palette name, same shafts / well / glow shape)
const env = blendEnv({}, DAY, NIGHT, 0);
r.setEnvironment(env);  // the renderer reads it every frame
// per frame (render):
blendEnv(env, DAY, NIGHT, smoothstep(10, 30, t));  // 20 s from day to night
```

Every number and numeric array mixes (nested blocks too); strings and booleans switch at the middle; `out` keeps its
own arrays (no allocation after the first call). Blend colours and intensities freely. Keep the SHAPE of the frozen background light the
same in both (shafts geometry, `well`, `sky.glow` position / radius / levels, fog start / density): a changing shape
re-freezes every frame (§5). A painted sky layer does not follow `sky.top` / `bottom`: recolour it between tone-index
keys with `createToneClock` (`scenes.md` §8.23). The palette must hold both ends: build it from
both envs' ramps (`litRamp` per env). `blendEnv` suits a slow drift in few tones under ONE palette; `paletteB` /
`paletteMix` blends two snapped colours, so its in-between colours are in neither palette.

**Light or a palette that changes over time: whole stops, each one spread** — a day into dusk, a thaw, a storm.
A light that moves a little every frame re-tones every px near a tone boundary on the same frame, and the snap turns
that into a pulse; a palette swap can re-colour a third of the frame at once. A key whose direction turns a little every frame
does it too: each time it passes a whole px step of its shadow, every edge in the frame changes on that frame. Never swap the
whole frame. Move the light in STOPS (one env object per stop, held a few frames) and let each stop cross a few px a frame:

```js
// run: night — 24 stops of 8 frames in a loop; the day palette for 12 stops, the dusk palette for 12
const P = transitionPalettes([DAY_COLOURS, DUSK_COLOURS], { names: ['day', 'dusk'], keep: [LAMP] });
console.log(P.message);  // what was merged, and how far
const stops = spreadStops({ count: 24, frames: 8, loop: true, palette: (i) => P.palettes[i < 12 ? 0 : 1] });
const ENVS = [], SPREAD = { cell: 2 };
const envOf = (i) => ENVS[i] || (ENVS[i] = makeEnv(stops.light[i], stops.palette[i]));  // ONE object per stop
// per frame (render), t = scene time in s:
const s = stops.at(t);
r.setEnvironment(envOf(s.stop));
r.setEnvironmentSpread(s.prev < 0 ? null : envOf(s.prev), s.level, SPREAD);
```

Each px shows the stop before until its own threshold is under `level` (0 … 1): it crosses once, and every
colour on screen is a finished colour of one of the two stops, never a blend, so each stop can wear its own
palette. The order is an 8 × 8 pattern in each layer's own px: it scrolls with the art.

- `makeEnv(key, palette)` is yours: a full LightEnv. Build it from `stops.light[i]` and `stops.palette[i]`, not from `i`: the light
  and the palette never move on one stop. A new object every frame is a new stop every frame.
- `fps` (60) is the clock `frames` count on: record at it or give the capture's (`fps: 30, frames: 5`), else the steps land
  unevenly. `swap: 16` gives a palette swap a longer stop; `stops.period` is the table's length in s (the loop).
- Lamps (`r.addLight`), emitters and fx are not spread: step them in 8–16 held levels on the same clock.
- ONE palette for both ends (`P.both`) has no swap stop; two full palettes re-tone a quarter of the frame per
  swap frame: thin the lists (`blockoutScene`'s `spare`) until `P.both` exists, or lengthen `swap`.
- `window: { sky: [0, 0.5], ground: [0.5, 1] }` lets one plane cross before another.
- Keep `shafts`, `well` and the shape of `sky.glow` equal in both stops, or the frozen light is rebuilt on every
  run; a moving sun with shafts on needs a fixed `shafts.dir`. The passes run twice while a stop crosses.

**Palettes for the two ends are built together** (`transitionPalettes`): a colour both states list is one entry of both, so a px
that wears it does not move in the swap; near-twins become one value. `keep` colours never go, otherwise the colour listed first
survives: list what matters first, and `keep` the ramps of large flat areas (sky, cloud, water). Art painted from the lists
before the merge: `P.map(colour)`.
The objects of such a scene change in an order too, and the change is measured per frame: `motion.md` §13.

## 18. How a material answers light

A px carries two more bytes than colour, depth, normal, occluder and emission: a **material id** (a row of light
props) and an **ao** byte (§20). The operators never ask what a px is, only what its row says. A scene that names no
material renders with plain shading (row 0).

```js
// light: materials, occlusion, a reflection about a column, the key in one call, spills (only an example: a shop front)
const S = setFrame(320, 180);
const back = new PixelBuf(S.w, S.h), wall = new PixelBuf(S.w, S.h);  // in a project: two layers of the bake
const BRICK = rampFrom([0x1c1418, 0x6a4a44, 0xc8a090], 7), GLOW = rampFrom([0x803810, 0xffa040, 0xfff0c0], 5);
paintSurface(back, shapeRect(0, 0, S.w, S.h), formFlat(), { ramp: BRICK, body: 2 }, { z: 0.8 });  // the plane behind
const front = shapeRect(S.fx(0.08), S.fy(0.15), S.fx(0.5), S.fy(0.8)), door = shapeRect(S.fx(0.2), S.fy(0.5), S.fx(0.12), S.fy(0.45));
paintSurface(wall, shapeOp(front, door, 'sub'), formFlat(), { ramp: BRICK, body: 3, pattern: patternOf('courses') }, { z: 0.5 });
paintSurface(wall, door, formFlat(), { ramp: BRICK, body: 1 }, { z: 0.56 });  // a recess: 15 bytes deeper
paintSurface(wall, shapeRect(S.fx(0.36), S.fy(0.3), S.fx(0.16), S.fy(0.1)), formFlat(), { ramp: GLOW, body: 3, emis: 110 }, { z: 0.49 });  // glows
const pane = shapeRect(S.fx(0.62), S.fy(0.2), S.fx(0.3), S.fy(0.7));
paintSurface(wall, pane, formFlat(), { ramp: BRICK, body: 1, light: { reflect: 0.6, receive: 0.4, gloss: 0.5 } }, { z: 0.5 });
const glass = materialId({ reflect: 0.6, receive: 0.4, gloss: 0.5 });  // the same props always give the same id (1 … 63)
```

What `ramp`, `receive`, `gloss`, `transl`, `reflect` and `unlit` do, with values to start from: `surfaces.md` §7. Two of them need something
beside them: `gloss` a normal (a flat fill has no highlight), `transl` a source behind it (`keyLight({ behind: true })`, or a spill,
§21). The ink and frame painters take `unlit: true`, which wins over `env.frame`. The switches:

| prop | the composite does | failure it prevents |
|---|---|---|
| `lamps` 0..2, `key` 0..1 (1) | share of the lamps alone; of the key alone | a lamp's own housing, or a figure by a fire, burning out; sunlight on a wall that is indoors |
| `rim`, `cast`, `shafts` (true) | false: no `env.rim` on the px; no shadow of the key from it; it does not stop `env.shafts` | reeds and leaves breaking into bright px; a wire throwing a slab of shadow; a lip that removes a whole shaft |
| `cycle` 1..4 | the finished colour turns in ring n of `env.cycles` (§17) | a flow, a sign or a gauge that would need new px every frame |

Look at `--view material`: every id is its own flat hue. An unlit tone is exact while `grade.saturation` is 1, light tones too; the page
logs one line when it cannot be.

## 19. Reflection

Any surface, on any plane, shows what stands across a LINE, flipped: a row (`axis: 'y'`: a floor, a liquid, a polished ceiling) or a
column (`axis: 'x'`: a pane, a polished wall). `bakeReflection(dst, src, o)` writes it into a layer's own px: rigid.
`createReflection(o)` is a live kit for what stands in the play band. Every option: `ref.mjs api gfx/reflect`.

```js
// light: a reflection about a column, baked
const mirrored = bakeReflection(wall, wall, { axis: 'x', line: S.fx(0.62), onMat: true, gap: 0.2, jitter: 0,
  tone: (c, under, reflect) => mixHex(under, c, reflect) });  // the pane shows the front beside it, by its reflect share
```

- **Each plane mirrors itself.** A plane behind the play plane bakes its own reflection into its own px
  (`line: ctx.toLayerY(name, lineWorldY)`): one mirror of the whole frame slides against every far plane as the camera moves.
  Per frame, only what stands in the play band is mirrored: `createReflection({ src: [zNear, zFar] })`, actors included.
- **What stands ON the surface has a line of its own, its foot** (people on ice, posts in a wet street): every frame
  `mirror.stand(p.x, p.foot, 24, 46, p.z)` for each and `mirror.light(x, y, color, radius, foot)` for its lamp; without `line`
  that is all the mirror shows. A pond's edge is a curve: `bakeReflection(L, L, { line: (x) => bank(x) })`.
- **Water darkens toward the eye:** `tint: [near, middle, far]`; baked, `tone: (c, under, share, far) => …`.
- **Order.** Bake a reflection AFTER everything it shows is painted. Default `mode: 'tint'` recolours px that exist, so paint the
  surface first; `'put'` writes empty px too.
- **Roughness is breaks, not blur** (`row`, `run`, `jitter`, `gap`). A row that drops out WHOLE (`run: 0`) is a ripple under a person and a
  ruled line under a skyline, a bridge or a row of lamps: by default a break is 14 px long wherever the surface is 56 px long or longer.
- **Each break changes at a moment of its own: `roll`** (times a second: 1.5 in calm water, more with the wind). All at once a surface
  jumps, and water at night glitters. Ice, polished stone, black glass: `still: true`.
- **`stretch`**: above 1 the image is compressed toward the line, as on a surface seen at a shallow angle, below 1 it is drawn taller;
  a thin strip seen in SECTION mirrors just what stands on its edge (a dark slot under a bright sky) until
  `stretch` = px of scene to show / px of strip.
- **`tone(c, under, reflect)`** returns what a mirrored colour becomes: a step down its ramp, a mix toward the
  surface's own colour. Identity reads as a second object lying on the surface.
- **It moves by a field** (`motion.md` §4): the copy slides, and its edge rides the swell (`lift: 0` holds it). A BAKED reflection that
  must move is a row warp over the baked band (`createWarp({ axis: 'rows', field, plane })`). Hold the `line` of an `fx.mirror` of your own
  still: it slides 1 + `stretch` rows per px.
- **Lights show as light.** `kit.light(x, y, color, radius)` per frame draws a lamp's streak along the surface in the light's own colour
  (at most 16). Keep the surface's `receive` low, or the lamp tints the albedo too. Draw streaks of your own (`fx.streak`) with `blend: 'alpha'` in the lamp's
  tones: added to a dark surface they turn to the colour of plaster; `from: .5` for a light far out on a ripple.
- **Limits.** Axis-aligned lines only; no refraction.

**Failure it prevents:** a reflective surface that shows nothing above it reads as a painted band, whatever its colour.

## 20. Contact and crevice occlusion

```js
// light: contact and crevice occlusion, and a nearer plane shading the one behind
const grew = bakeOcclusion(wall, { reach: S.px(4) });  // the recess, the foot of the sign, the joints
const shaded = bakeOcclusion(back, { from: wall, reach: S.px(8), ox: 0, oy: 0 });  // the front's silhouette onto the plane behind
```

It reads depth bytes only, after painting: the foot of a thing on what it stands against, the wall under an overhang
(contact); the inside of an opening, an inner corner (crevice); a nearer plane's silhouette on the one behind (`from`). The
joints of a pattern take none, or courses and boards would stipple the whole face. The composite dims the fill by it and, less,
the key (`env.occlusion`). It is a constant of the layer's own px: it holds on every plane and never re-forms. On a floor seen
from above: `floor` (`ref.mjs api bakeOcclusion`). Look at `--view occlusion` (white = open).

**Failure it prevents:** things that sit ON the picture and not IN it. Cast shadows say where the key is; contact
shade says that two things touch.

For a thing that moves, bake `ao` into its own art, and give it a per-frame contact shadow where it stands
(`references/characters.md`, Soft shadows for figures).

## 21. The key in one call; spills from emitters

```js
// light: the key in one call, and spills from what glows
const patch = keyLight({ azimuth: 135, elevation: 35 });  // from the upper left, raking
const patchBehind = keyLight({ azimuth: 90, elevation: 20, behind: true });  // behind the scene: a lit rim
const env = mergeEnv({ ambient: { near: [0.2, 0.2, 0.25], far: [0.3, 0.3, 0.36] }, sun: { color: [1, 0.9, 0.8], intensity: 1.2 } }, patch);
const areas = areasFromEmitters(wall, { max: 4 });  // env.areas = areas
```

**`keyLight`** returns a PATCH that sets, together, the fields that must agree (`sun.dir`, `face`, `wrap`, the shadow lengths, and
the rim when the light stands behind); merge it with `mergeEnv(env, patch)`; colour and intensity stay the env's unless given.
`azimuth` and `elevation` are the two angles of a plan's `light.key` (`translate.md` §7); shadows fall away from the azimuth.
`behind: true`: fronts sit in half light, silhouettes take a lit rim plane, translucent materials glow. Ragged masses (reeds,
leaves, fur) break into single bright px under that rim: `rim: 0.3`, or `rim: false`.

- `sun.face` (1 straight on, falling to 0.35 as the key rakes; `face` overrides it) is the share of the key every camera-facing
  px takes: a figure drawn flat sits in the half light of the walls round it.
- `actor` caps the shadow of figures and carried props (24 px), `caster` that of form casters (`occ: OCC_CAST`; 48 px up to 45°,
  28 at 60°, 13 at 75°; §22). It replaces a `casterDist` already in env: set `caster`. A wall with openings (arches, a vault) wants
  12–20, or each throws a spike of shade down the pier beside it.

Choose the key by what it must model, not by time of day: a low elevation for relief and texture, a high one for
calm; an azimuth across the main forms, never along them (an upright form wants a sideways part in `sun.dir`);
behind for silhouettes and translucency.

**`areasFromEmitters`** turns the clusters of emissive px of a baked layer into `env.areas` entries (at most 8, the
largest kept): one spill per cluster at its centre, in its mean colour, through the layer's own parallax: rigid. Without it an
emitter behind the play plane is a disc that lights nothing. `on: [z0, z1]` on an entry keeps it to those depths: a wall and not
the water before it.

## 22. Cast shadow baked into a plane; shading a buffer without a browser

```js
// light: a cast shadow baked into a plane, and a nearer plane's shadow on the one behind
const DIR = keyLight({ azimuth: 135, elevation: 35 }).sun.dir;  // the way the light TRAVELS
const own = bakeCast(wall, { dir: DIR });  // every lip, sill and standing form onto what is behind it
const thrown = bakeCast(back, { dir: DIR, from: wall, length: S.px(30), sweep: false });  // the front's silhouette, displaced whole
```

The per-frame cast shadow exists on the play plane only (§15); behind it a shadow has to be a constant of the
layer. `bakeCast` is that constant, for any plane and between planes. It reads depth bytes and silhouettes only.

- **In one buffer** every lip, sill and standing form shades what lies behind it, `length` px at most. **From a nearer plane**
  (`from`): `sweep: false` throws its silhouette displaced along the key, and **light through an opening** is the same call:
  where the nearer plane has a gap, the receiver keeps a lit patch of the opening's own size.
- **Where it is written** (`to`): `'ao'` (default: the occlusion byte), `'shade'` (the key-shade byte of a plane BEHIND the play
  plane, with `sun.farShadow`: only the key goes, fill and form stay, and `fog.keepShade` keeps it dark through a haze),
  `'tone'` (the albedo of an unlit surface). Rigid by construction.
- **Cast length follows the caster** (the own-shadow rule). The per-frame cast reads a silhouette: a form caster
  throws as far as its own body runs along the light × `sun.cast.casterThrow`, at most `sun.cast.casterDist` (§21):
  a low prop a short shadow, a 2 px bar a line, an upright pole a line from its foot as long as it is tall; a cover (`occ:
  OCC_COVER`, material `cast: 'cover'`) shades the whole cap under it. A shadow longer than the cap, or apart from its body (a
  bar on posts, a thing held off the ground), leaves the per-frame cast: thin, low things are `occ: 0` with contact shade
  (§20), a standing mass gets its own `bakeCast(pb, { dir, x, y, w, h, length, perByte })`, both = its height × cot(elevation).
- **One px holds one occ byte and the nearest paint owns it.** For the KEY's cast an `occ: 0` mark painted ON a
  form caster at its own depth is part of the caster (enclosed by it at any size, §6). For LAMPS it is a slot a lamp behind
  leaks through: an opening or a thin part lying over such a body keeps the body's occ, or is laid with `tint` / `recolorRect`.
- **A mover's px replace the layer's baked shade**: art moved by `createPainted` or `createPart` is lit in full
  inside a baked shadow. Paint a piece that stays in the shade before `bakeCast` and lift it (`liftArt`); one that
  passes in and out stands under the per-frame cast.

**Looking at light without a browser**: `scripts/preview.mjs main.js --out look.png` draws the whole page, movers included
(`process.md` §9); `shadeBuffer(pb, env)` one baked buffer in the light of an env.

**Failure it prevents:** far planes whose forms float because nothing they hold shades anything, and openings that
let no light through.

## 23. Paint the colour that shows

A colour read off a lit picture has light and haze in it: painted as it is, it shows wrong.
`node $S/scripts/tone.mjs main.js --want '#a06040@far,front' --ramp STONE` prints the albedo that shows it on that plane,
whether the light can reach it (CEILING, FLOOR) and its palette entry. In code:
`albedoFor(0xa06040, lightModel(ENV, { layers: baked.layers, depth: STACK.depth }), { layer: 'far' }).hex`. A whole lit
ramp: `litRamp` (§14). In a room lit by its own lamps pass the bounce too (`--gi`, read off the `gi` view).
The answer's `facing` is the normal it holds for. **Let the light make the steps**: `rampFor(SHOWN, model, { layer, body: 0.6 })` gives every
step about one paint of that lightness and the facing (`brush({ nx, ny })`) that shows it. `tone.mjs planes main.js`: the darkest and
lightest colour each plane can show at all.
