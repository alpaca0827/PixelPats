// @ts-check
// pixelcore — the one import for projects. Re-exports the public API of every engine module.
//
//   import { createApp, bakeScene, createDepthModel, buildPalette, rampFrom, font } from './engine/pixelcore.js';
//
// THE PRIMITIVES a builder composes any subject from (each works the same on any surface, any plane, any frame size):
//   surfaces    paint/form-*: SHAPE (which px) × FORM (which way they face, their own u, v: flat, a tilted plane, round,
//               relief, bevel, ridges, facets) × MATERIAL (ramp, a pattern laid in u, v, wear, occluder, light props)
//               → paintSurface(layer, shape, form, material)
//   things      paint/compose-*: a recipe of surfaces with seeded variation and level of detail (createRecipe,
//               stampSet: no two alike), receding fields of them (fieldOn), soft / hard masses (massRecipe) ·
//               paint/slant (createSlantView: walls, roofs, boxes and stairs from a floor plan, seen at a slant)
//   light       gfx/material (receive, gloss, transl, reflect, unlit, cycle per px) · gfx/reflect (bakeReflection,
//               createReflection: a mirror about a row or a column) · bakeOcclusion (contact, crevice, plane onto
//               plane) · keyLight (the key from two angles) · areasFromEmitters (spill from what glows)
//   motion      live/field (createField: one displacement field many things read) · live/painted (createPart: art on
//               a pivot with a parent; createWarp: painted px moved by a field, one edge pinned) · life.attach ·
//               anim/motion (motionOf, motionFromSamples: motion described or fitted from observation) · createCycle
//               (any number of limbs) · createBodyStates (states for any body)
//   by its path threads (createThreads: what hangs, stands, is strung up or joined to a sheet; its ways: threads/*.js) · path (createPath: where
//               something is at second t; on feet: path/stepping.js) · pathNet (createPathNet: ways that branch) ·
//               particles (createParticles: marks that meet things) · marks (createMarks: marks from their age; marks/*.js)
//               lobes (createLobes, paintLobes: a soft mass of round lumps, moved or painted once; its ways and looks: lobes/*.js)
//   many        members (createMembers: many that follow simple rules and keep apart; its ways: members/*.js)
//   by its skin medium (createMedium: what has a surface, cut through, from above, at a slant, in a bed, falling, lying; its ways: medium/*.js)
//   translate   world/blockout (validatePlan, blockoutScene: a plan of planes, shapes, forms, materials, light and
//               motion → a lit blockout) · form-likeness (regionSign, signLikeness: is this a copy of that)
//   any size    core/scale (setFrame, scaleOf: px written as at 640 × 360 follow the frame)
//   joining     core/plugs (pathOf, placesOf, pushOf, groundOf, levelOf, lookOf, createTouches: what one hands out, in the form the next one takes)
//
// Modules: `node scripts/ref.mjs api` lists them all with what each is for, `ref.mjs api <folder>` the names a folder
// exports, `ref.mjs api <name>` one export in full. Each also works alone: import it directly for a smaller graph.
//
// Name clashes resolved here (every other name is exported once, from its own module):
//   * font.js exports draw / measure / wrap / … — use `font.draw(...)`; FONT_UI / FONT_BOLD / FONT_TINY / SYM are
//     also exported directly. `wrap` (no namespace) is core/math.js's numeric wrap.
//   * hexToLinear / hexToOklab / oklabToHex exist in core/math.js and gfx/palette.js (identical results);
//     the core/math.js ones are exported.
//   * DEPTH is the default depth model (gfx/depth.js), not the GLSL chunk of the same name.

// ---- core
export * from './core/loop.js';
export * from './core/plugs.js';
export * from './core/scale.js';
export * from './core/style.js';
export * from './core/period.js';
export * from './core/stitch.js';
export * from './core/rng.js';
export * from './core/math.js';
export * from './core/events.js';
export * from './core/input.js';

// ---- gfx
export * from './gfx/renderer.js';
export * from './gfx/depth.js';
export * from './gfx/palette.js';
export * from './gfx/pixelbuf.js';
export * from './gfx/batch.js';
export * from './gfx/governor.js';
export * from './gfx/gl.js';
export * from './gfx/arealight.js';
export * from './gfx/reflect.js';
export { envPeriod, envDrift, ditherNotice, DITHER_MAX } from './gfx/lightenv.js';
export { LIGHT_KIND, POINT_BUDGET, COMPOSITE_MODE } from './gfx/passes/composite.js';
export { FxBatch, FX_POINT_STRIDE, FX_LINE_STRIDE, FX_PATH_STRIDE } from './gfx/passes/fx.js';
export { UiBatch } from './gfx/passes/uipass.js';
export { objZByte, OBJ_ZB, createSunPass, cloudShadowLevel, cloudThreshold, castStride } from './gfx/passes/sun.js';
export { createGIPass, GI_TIERS } from './gfx/passes/gi.js';
export { createShaftsPass } from './gfx/passes/shafts.js';
export { createBloomPass } from './gfx/passes/bloom.js';

// ---- world
export * from './world/grid.js';
export * from './world/bake.js';
export * from './world/lightquery.js';
export * from './world/camera.js';
export * from './world/entity.js';
export * from './world/registry.js';
export * from './world/stack.js';
export * from './world/lanes.js';
export * from './world/blockout.js';
export * from './world/gen.js';

// ---- paint (the paint kit)
export * from './paint/index.js';

// ---- phys
export * from './phys/tilemap.js';
export * from './phys/mover.js';
export * from './phys/platformer.js';
export * from './phys/topdown.js';
export * from './phys/shots.js';
export * from './phys/verlet.js';

// ---- live (the living-scene kits) and fxkit (simulated effects)
export * from './live/core.js';
export * from './live/life.js';
export * from './live/bridge.js';
export * from './live/growth.js';
export * from './live/lamps.js';
export * from './live/movers.js';
export * from './live/gear.js';
export * from './live/vehicle.js';
export * from './live/flipbook.js';
export * from './live/cue.js';
export { AIR_KINDS } from './gfx/air.js';
export * from './live/painted.js';
export * from './live/stack.js';
export * from './live/rides.js';
export * from './fxkit/collide.js';
export * from './fxkit/matter.js';
export * from './fxkit/fracture.js';
export * from './fxkit/lightning.js';

// ---- anim (spring, ik, chain, gait, rig, creature, figure, actors)
export * from './anim/index.js';

// ---- ui
export * from './ui/ui.js';
export * from './ui/uimock.js';
export * as font from './ui/font.js';
export { SYM, scaleFont, createTypewriter, stampText } from './ui/font.js';

// ---- audio
export * from './audio/audio.js';
export * from './audio/synth.js';
export * from './audio/looper.js';
export * from './audio/stream.js';

// ---- app
export * from './app/app.js';
export * from './app/debug.js';
export * from './app/store.js';
export * from './app/feel.js';

// ---- explicit picks for names that two modules define differently (explicit exports win over `export *`)
export { hexToLinear, hexToOklab, oklabToHex, wrap } from './core/math.js';
export { DEPTH } from './gfx/depth.js';
