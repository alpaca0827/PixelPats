// @ts-check
// Procedural animation library (barrel):
//
// spring.js    closed-form damped springs (scalar, 2D, angle, banks), presets, exponential followers
// ik.js        analytic two-bone IK with bend side + reach clamp, FABRIK chains, bend limits, aim
// chain.js     one-way verlet / follow-the-leader chains: capes, tips, tails, tentacles, hair
// gait.js      distance-driven stride phase + foot paths, gait phase tables, world-space foot planting
// rig.js       pose bank, sculpt grid (cells → outline + tones → rect display list), rest→grid affine,
//              facing turn, carried-light follower, flicker table
// creature.js  yaw body frame, pendulum strands, sprung Bézier tentacle, wing toggle, telegraph
// figure.js    createFigure: parts in rest space → one outline, form tones from a light direction, seams,
//              occlusion, rest-space patterns, no lone px → rect display list (the quick road to a lit, readable figure)
// actors.js    closed-form walk (createWalk / walkAt), layerToWorldX / Y (actors on parallax layers), loopBlink / Bump / Sway
// flight.js    side-view wing rig (createWing, wingPose, flapAt, wingToFigure / wingToBatch), loopFlight: from perch to perch along a path
//              (../path.js, where an actor that goes along anything has its way; ../path/stepping.js: on feet that do not slide)
// gloss.js     glints that face the light (createGlints, glintAdd, glintsDraw, glintStrength), rampUnderLight
// shadow.js    soft figure shadows: contactShadow (under the feet, on the floor from the ground row down), wallShadow
//              (projected from a near point light), floorShadow (cast along the floor, away from a low light)
// sheet.js     pose / turnaround sheets (createPoseSheet, sheetCell, turnaround) and actor boxes (actorBox, actorBoxes;
//              actorBoxFrom keeps a copy of the figure per box name, actorSnapshot: one rig, a box per sheet cell)
// legline.js   lineAgainst: the line that stands off the ground thin legs are drawn on
// states.js    game states for a biped: createStates (idle, run, anticipate, rise, apex, fall, land, climb with the back
//              to the camera, blended, from a controller's anim record), createClothTail (scarf / cape / coat tail: a
//              verlet ribbon on a figure joint), contrastRamp (a ramp pushed off the colour behind it) and createHero
//              (a body + states + cloth from one call: hero.update(dt, ctl.anim); hero.draw(r)); the machine for ANY
//              body: createBodyStates (idle, travel, air, land, slide, wall, climb, sit, swim + one-off actions; S.v
//              typed slots BS.*), createStateBlend, bipedPlan (the biped on that machine: createHero({ machine: 'body' }))
// bodyplan.js  body plans for createHero({ body, plan }): quadrupedPlan (a four-legged body: walk into a bounding run,
//              jump, land, slide, wall cling, climb, swim, sit) and how to write a plan for a rig of your own
// plan.js      telescope (nested tubes) and reachLengths. Every body on two legs, on four, on more, with wings, without legs is createBody (../body.js)
// keys.js      createKeyLoop / keyLoopAt: a repeating action as a few poses in a cycle (anticipation, holds, follow-through)
// cloth.js     wave cloth: createWaveCloth / waveClothAt / waveClothDraw (flags, banners, sails, sheets), waveStrip and
//              ribbonDraw (sash tails, streamers, tassels) with a tone per cell from the fold's facing
// tiny.js      drawTiny: 4–16 px figures from a few rects (crowds, far walkers, figures in a vista)
// readable.js  figureCheck: size per role (FIGURE_MIN_H), head share, tones, flat parts, value separation from the wall;
//              figureViews: what a view must show, as problem lines that start with the look rule's id (view-drawn,
//              limb-split, whole-px);
//              figureCheckLit: the same read on the LIT frame (silhouette edge contrast, value against the local
//              surroundings, face contrast), figureMask, checkActorsLit (every actor box drawn from a figure);
//              the face test ({ role: 'hero' } / { marks }), each part against what is locally behind it (partMasks,
//              ribbonCheckLit for cloth tails, colorDistance) and occlusion over a clip (figureCover, `visible`,
//              occlusionOverClip, createOcclusionMeter)
//
// Everything is pure, deterministic and Node-import-safe. The state machines, gaits, springs, chains, motions and keys
// allocate nothing per tick (measured). A FIGURE's build() keeps nothing but does make short-lived heap numbers,
// about 1.5 KB per figure per build (floats handed to its shape calls).

export * from './spring.js';
export * from './ik.js';
export * from './chain.js';
export * from './gait.js';
export * from './rig.js';
export * from './creature.js';
export * from './figure.js';
export * from './actors.js';
export * from './flight.js';
export * from './gloss.js';
export * from './shadow.js';
export * from './sheet.js';
export { lineAgainst } from './legline.js';
export { telescope, reachLengths } from './plan.js';
export * from './keys.js';
export * from './cloth.js';
export * from './tiny.js';
export * from './readable.js';
export * from './states.js';
export * from './bodyplan.js';
export * from './motion.js';
