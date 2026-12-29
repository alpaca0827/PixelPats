# Framework — engine and app API

**Read this when:** you need the API by module, the page contract the scripts drive (`window.__px`), URL parameters,
per-frame drawing (batch, fx, ui, lights), input, a level with rides and an autopilot, how to extend the engine, or
how to debug a page that hangs.

The engine is mechanism: plain ES modules, WebGL2, zero dependencies. A project made with `scripts/new-project.mjs`
imports most names from `./engine/pixelcore.js`. The mechanisms with ways come from files of their own: `body.js`,
`marks.js`, `lobes.js`, `threads.js`, `medium.js`, `members.js`, `path.js`, `pathNet.js` and `particles.js` beside it,
each way from its folder (`./engine/body/onTwo.js`), the rows from `./rows/`. Code is the truth: every module starts
with a header comment that documents it in full (`ref.mjs api <module>` prints it): read it before the body. The
primitives a frame is composed from have their own references and are only listed here: shape, form, material, recipes
and fields (`references/surfaces.md`), light (`references/light.md`), motion (`references/motion.md`). Sizes in examples
are one worked frame; frame times, memory and bake times quoted below were measured at 640×360 on a plain scene and
scale with area: treat them as orders of magnitude.

## Contents
1. [Four clocks: where code runs](#1-four-clocks-where-code-runs)
2. [The smallest app](#2-the-smallest-app)
3. [App framework (`app/`)](#3-app-framework-app)
4. [Renderer (`gfx/renderer.js`)](#4-renderer-gfxrendererjs)
5. [Per-frame drawing: batch, fx, ui, lights](#5-per-frame-drawing-batch-fx-ui-lights)
6. [Bake time: PixelBuf, bakeScene, depth, palette](#6-bake-time-pixelbuf-bakescene-depth-palette)
7. [Every other module](#7-every-other-module)
8. [Page contract `window.__px`](#8-page-contract-window__px)
9. [URL parameters](#9-url-parameters)
10. [Extending](#10-extending) (10.5: input profiles, a level with a working hero, an autopilot along a route, pickups, slopes, feel; 10.7: top-down play)
11. [Performance rules](#11-performance-rules)
12. [Gotchas](#12-gotchas)
13. [Debugging: hangs, bake times, game state](#13-debugging-hangs-bake-times-game-state)

## 1. Four clocks: where code runs

| when | what you write | API | read |
|---|---|---|---|
| bake time (scene entry, once) | layer art: unlit mid-tone albedo + depth + occluder + emissive + normal | `bakeScene`, `PixelBuf`, the paint kit (`paint/`) | scenes.md |
| light (data, read every frame) | the LightEnv object: palette, sky, fill, key, GI, fog, haze, bloom, darkness | `r.setEnvironment(env)`, `LIGHT_ENV_FIELDS` | light.md |
| per frame | actors, effects, moving props, lights, HUD | `r.batch`, `r.fx`, `r.ui`, `r.addLight` inside `scene.render` / `drawUi` | characters.md |
| simulation (fixed 1/60 s tick) | input, physics, springs, AI, timers | `scene.update(dt, app)`, `phys/`, `anim/` | characters.md |

Films and loops add one rule: motion is a pure function of `r.time` (section 3, formats.md).

## 2. The smallest app

`new-project.mjs` writes `index.html` (a full-window canvas `#view`, `image-rendering: pixelated`, startup errors
printed on the page) and a starter `main.js`. Replace `main.js` with your own; this one is complete and runs:

```js
// main.js — the smallest complete app: a palette, two baked layers, a light env, an actor, a point light, a label
import {
  createApp, bakeScene, Z, PARALLAX, rampFrom, buildPalette, registerPalette, hexToLinear,
  valueNoise, cycle, createUiTheme, uiText,
} from './engine/pixelcore.js';
import { createBody } from './engine/body.js';
import { onTwo } from './engine/body/onTwo.js';

const STONE = rampFrom([0x0e1116, 0x46505c, 0xaab4c0], 12);  // your ramps, dark → light
const WARM = rampFrom([0x6a3c1c, 0xffc070, 0xfff2dc], 4);
registerPalette('mine', buildPalette({ ramps: [STONE, WARM] }));
// an actor is a body (characters.md §0), drawn occ 0 with a contact shadow; never capsules with stick arms
const actor = createBody({ built: onTwo({ drawn: 'side' }), size: 28, colors: { skin: STONE.slice(8, 12), top: STONE.slice(4, 9), legs: STONE.slice(2, 7) }, outline: STONE[0], z: Z.ACTOR });
const theme = createUiTheme();

const mainScene = (app) => {
  const W = app.width, H = app.height, floor = H - 60;
  return {
    camera: { x: 0, y: 0 },
    enter() {
      const baked = bakeScene({
        seed: app.seed, view: [W, H], size: [W, H],
        layers: [
          { name: 'far', z: Z.BG2, parallax: PARALLAX.BG2 },
          { name: 'play', z: Z.SURFACE, parallax: 1, finish: true },
        ],
        stages: [
          { name: 'hills', paint(ctx) {
            const F = ctx.layers.far;
            for (let x = 0; x < F.w; x++) {
              const top = Math.round(F.h * (0.4 + 0.2 * valueNoise(x * 0.01, 0, app.seed)));
              F.rect(x, top, 1, F.h - top, STONE[7]);
            }
          } },
          { name: 'ground', paint(ctx) {
            const P = ctx.layers.play;
            P.brush({ z: Z.SURFACE, occ: 255 }).rect(0, floor, W, H - floor, STONE[5]);
          } },
        ],
      });
      app.renderer.setEnvironment({
        palette: 'mine',
        sky: { top: [0.01, 0.012, 0.018], bottom: [0.05, 0.06, 0.08] },
        ambient: { near: [0.1, 0.11, 0.13], far: [0.25, 0.27, 0.31] },
        sun: { dir: [0.3, 0.95], intensity: 0.8 },
        fog: { near: [0.05, 0.055, 0.07], far: [0.1, 0.11, 0.14], start: 0.6 },
      });
      app.renderer.preloadPalette('mine');
      app.setLayers(baked.layers);  // keeps __px.layers() in sync
    },
    render(r) {  // every frame, world px
      const x = W / 2 + Math.sin(r.time) * 60;
      actor.pose.legs = 'walk'; actor.pose.stride = cycle(r.time, 2 * Math.PI, 3); actor.pose.turn = Math.cos(r.time) < 0 ? -1 : 1;
      actor.build(); actor.draw(r, x, floor);
      r.addLight({ x: x + 34, y: floor - 34, color: hexToLinear(0xffb070), intensity: 1.5, radius: 120, kind: 'point' });
    },
    drawUi(ui) { uiText(ui, 'HELLO', 8, 8, theme); },  // view px, exact colours
  };
};

const app = await createApp({
  canvas: document.getElementById('view'), width: 640, height: 360, // px:size
  scenes: { main: mainScene }, initial: 'main',
});
app.start();
```

Serve and shoot it: `node $S/scripts/serve.mjs --port $PX_PORT --detach`, then
`node $S/scripts/shot.mjs index.html --out shots/a.png --view final,depth --scale 2` (formats.md §8).

Without `createApp` the renderer still works (your own loop), but there is no `window.__px`, so shot / record /
rigid cannot drive the page — use `createApp` for anything you will capture:

```js
// main.js — the renderer without createApp (your own loop; no window.__px, so the capture scripts cannot drive it)
import { createRenderer, createLoop, bakeScene, Z, greyRamp, hexToLinear } from './engine/pixelcore.js';

const G = greyRamp(16);
const r = createRenderer(document.getElementById('view'), { width: 320, height: 180 });
const baked = bakeScene({ seed: 1, view: [320, 180], size: [320, 180],
  layers: [{ name: 'play', z: Z.SURFACE, parallax: 1 }],
  stages: [{ name: 'floor', paint(ctx) { ctx.layers.play.brush({ occ: 255 }).rect(0, 140, 320, 40, G[6]); } }] });
r.setLayers(baked.layers);
r.setEnvironment({ palette: G, ambient: { near: [0.2, 0.2, 0.2] } });
const cam = { x: 0, y: 0 };
let t = 0;
createLoop({
  update(dt) { t += dt; },
  render() {
    r.begin(cam, t);
    r.batch.style({ z: Z.ACTOR, occ: 0 }).circle(160 + Math.sin(t) * 80, 130, 9.5, G[12]);
    r.addLight({ x: 160, y: 100, color: hexToLinear(0xffffff), intensity: 1.2, radius: 90, kind: 'point' });
    r.end();
  },
}).start();
```

## 3. App framework (`app/`)

`createApp(opts)` is one fixed 1/60 s loop, a scene stack, input sampled first every tick, the page contract, and a first
frame that is SETTLED (frozen light finished) before it resolves; then `app.start()`. Its options, what a scene may have
and what the app gives: `ref.mjs api app/app`. What is easily missed:

- **A scene** is an object (kept between entries) or a factory `(app, data) => scene` (fresh); every member may be left
  out. A still needs `enter` (bake) and `render`. In a hit-stop `frozenUpdate` runs instead of `update`: particles, shake,
  HUD. The scene's `camera` reaches the renderer BEFORE `render` runs.
- **`boxes(app)`** is what every check judges: `[{ name, x, y, w, h, role?, kind?, state? }]` in world px, one row per
  person, animal and named prop. `kind: 'prop'` (`light`, `fx`, `far`) is no figure; `role: 'hero'` adds the face test;
  `state` (`'run'`, `'haul'`) has it judged per state over a clip (`characters.md` §0.6).
- **`score`**: `createScore({ loop, beds, cues, parts })`, sound on the scene clock: played live, sought with the scene,
  rendered by `record --audio` (sound.md §9).
- **Time.** `r.time` = `(loop.frame + alpha) / 60 + app.timeOffset`, or the seek time while a seek holds (until
  `__px.pause(false)` or `__px.step(n)`). Motion that is a pure function of `r.time` is exact at any seek: give such a
  scene `time() {}`, even empty. Without `time` a seek enters the scene again and replays round(t·60) ticks.
- **`app.setLayers(baked)`**, never the renderer's own: it keeps `__px.layers()` in step, and with the WHOLE `bakeScene`
  result the per-stage times too (§13).
- **`app.switchTo(name, data, { out: 11, hold: 2, in: 14, color })`** holds on black while the frozen light is built (≤ 90
  ticks) and first updates the new scene 14 ticks after the call (the table for scripted demos: formats.md §7). `push` and
  `pop` are overlays (both consume the press that opened or closed them), `replace` swaps the stack at once.
- **Feel**: `createFeel({ table, events, audio, camera, loop, burst })` as `app.feel`. Gameplay emits facts on `app.events`;
  one table maps each to sound, particles, trauma, kick, hit-stop, slow motion; events of one tick give the LARGEST impact
  once (numbers: characters.md §12).

### 3.1 A kit of your own (`live/`)

First SKILL.md, Pick a kit, and `life.md` for how kits work together. A kit of your own is any object with `kind, bounds [x, y,
w, h], count, reactive, stat [moved, reactions], update(dt, ctx)` and optional `draw(b, ctx, pass)`, `drawFx`, `lights`,
`areas`, `reset`. A bound that is not finite means "always" (weather). `ctx` holds `v` (time and view, indices `CT CDT CCAMX
CCAMY CVW CVH CLOOP`), `wind`, `dist`, `events`, `particles`, `collider`, `emit`. Optional hooks: `attach(ctx)` (called by
`life.add`: subscribe here), `sleep(ctx)` (it left the update range: stop its emitters; `update` wakes it), `always: true` or
`areas` (the state step runs when culled too: `tick(dt, ctx)` if there is one, else `update`), `sync(r, ctx)` (every frame, in
range or not: painted art uploads its rect here), `moveTo(x, y)` (a mover can then carry it). `lights(r, ctx)` is called for
an unlit kit in range too (`lit: false` takes no light slot). `drawFx` may leave any fx style: the manager resets it. On a
plane, `draw` and `drawFx` get offset batches: every coordinate is the plane's layer px (`fxSpace: 'world'` opts the fx out);
`life.add(kit, { plane, x, y })` puts it there. **Motion maths** (`swing`, `periodOf`, `ampOf`: 1 to 3.5 px): target =
`swing × amp × (1 + windGain × wind.at(x, y)) + ctx.dist.push(x, y, reach)`, followed by a spring (k 60–70, c 5–9).

A kit that simulates loops under `createStitch` when it has these six, `stateBytes save load` (all it remembers) and
`drawBytes saveDrawn blendDrawn` (all that `draw` reads). A bare spring or chain goes in as part of such a kit:

```js
// reed.js: one stalk on a spring. In a game life.add(reed); in a loop stitch.add(reed), stitch.bake(), then stitch.step() a tick
import { makeStyle, Z } from './engine/pixelcore.js';
const S_REED = makeStyle({ z: Z.PROP, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat' });
export function createReed(x, y, h, color) {
  const now = new Float64Array(2), NOW = new Uint8Array(now.buffer);  // the state: px it leans, px/s
  const seen = new Float64Array(1), SEEN = new Uint8Array(seen.buffer);  // what draw() reads
  const old = new Float64Array(1), OLD = new Uint8Array(old.buffer);
  const stat = [0, 0];  // the checks read it: px it moved this tick, how often something has pushed it
  let pushed = false;
  return {
    kind: 'reed', bounds: [x - h, y - h, 2 * h, h], count: 1, reactive: true, stat,
    update(dt, ctx) {
      const push = ctx.dist.push(x, y, 12), to = 3 * ctx.wind.at(x, y) + push;
      if (push !== 0 && !pushed) stat[1]++;  // once a contact, not once a tick
      pushed = push !== 0;
      now[1] += ((to - now[0]) * 65 - now[1] * 6) * dt; now[0] += now[1] * dt; seen[0] = now[0];
      stat[0] = Math.abs(now[1] * dt);
    },
    draw(b, ctx, pass) {
      if (pass === 1) return;  // life draws twice a frame, 0 behind the actors, 1 in front: take one
      b.style(S_REED); b.line(x, y, x + seen[0], y - h, 2, color);
    },
    stateBytes: 16, save(u8) { u8.set(NOW); }, load(u8) { NOW.set(u8); seen[0] = now[0]; },
    drawBytes: 8, saveDrawn(u8) { u8.set(SEEN); },
    blendDrawn(tail, level) {  // 0 the end of the last round, 1 the live state: it glides over
      if (level >= 1) { seen[0] = now[0]; return; }
      OLD.set(tail); seen[0] = old[0] + (now[0] - old[0]) * level;
    },
  };
}
```

Many things of one kit change over one by one: `at` and the rest, `ref.mjs api core/stitch`, FOR KIT AUTHORS.

## 4. Renderer (`gfx/renderer.js`)

The frame's order, the options and the tools: `ref.mjs api gfx/renderer`; one method in full: `ref.mjs api r.setZoom`. Which one
for what:

| to… | take |
|---|---|
| change baked art in play | `updateLayerRect(name, x, y, w, h)`: in place, no re-freeze. A fresh `setLayers` freezes the light again: a stall |
| draw px of a shader of yours, lit and casting like baked art | `addLiveLayer(name, { x, y, w, h, z, draw(gl, t) })`, then `touch()` for each change |
| let the light change | change the env object in place (it is read every frame), `blendEnv`; in ordered stops `setEnvironmentSpread` (light.md §17) |
| have dark rooms under an open sky | `setDarkMap(cols, rows, bytes, { x, y, tile: 8 })`, × `env.dark` |
| let more things cast the key's shadow | `setCasterRects(xywh, n)` for crates, `setLayers(…, { casters })` for layers (light.md §6) |
| bend, flash or tint the finished picture | `lens`, `flash`, `env.screen` (scenes.md §8.22) |
| hold effects to a ramp | `registerRamps({ NAME: colours })` (scenes.md §8.18) |
| punch in | `setZoom(k, cx, cy)`: a cut, whole factors |
| run on weak machines | `setAutoQuality(true)`; ms per light pass: `bench()`; the page as a whole: `shot.mjs --perf` |
| look | `debugView = 'light'`, `capture(view)`, `captureDataURL(view, scale)` (settles first) |

`DEBUG_VIEW_NAMES`: `final prelut albedo depth normal emissive occluder scene sun gi shafts fog light lightstops hdr bloom
ramp scan haze shadow` (`sun` = shadow × cookie; `shadow` = the cast term alone). `light` hatches above light 2; `lightstops` shows it in stops and never clips (light.md §3).
Depth view grey = round((1 − z)·255): sky (z 1) is black, empty px dark magenta or black. `stats.lightBudget` and
`stats.lightsInSolid` name lamps that are not seen in full (light.md §2). After a lost context `onContextRestored` bakes
again and calls `setLayers`.

## 5. Per-frame drawing: batch, fx, ui, lights

Coordinates are world px, +y down; px i covers [i, i+1), centre i + 0.5. Colours `0xRRGGBB` sRGB, unlit mid-tone
albedo. Everything is cleared by `begin()`.

**Drawing signatures — the four surfaces side by side.** The colour is the LAST argument everywhere except two rows:
`PixelBuf.line` takes the colour BEFORE the width, and `r.fx` takes an alpha after the colour. Passing batch order to a
PixelBuf reads a colour (millions) as a width: `PixelBuf.line` and `r.batch.line` throw a `RangeError` that names both
orders.

| shape | `PixelBuf` (bake, colour) | `Plate` (bake, tone index `v`) | `r.batch` (frame, colour) | `r.fx` (frame, colour + alpha) |
|---|---|---|---|---|
| **line** | **`line(x0, y0, x1, y1, color, width = 1)`** | `strip([[x, y], …], width, v)` | **`line(x0, y0, x1, y1, width, color)`** | `line(x0, y0, x1, y1, width, color, a)` |
| rect | `rect(x, y, w, h, color)` | `rect(x, y, w, h, v)` | `rect(x, y, w, h, color, rot = 0)` | `rect(x, y, w, h, color, a)` |
| px | `put(x, y, color)` | `put(x, y, v)` | `pixel(x, y, color)` | `pixel(x, y, color, a)` |
| disc | `disc(cx, cy, r, color)` | `disc(cx, cy, r, v)` | `circle(cx, cy, r, color)` | `circle(x, y, r, color, a)` |
| ellipse | `ellipse(cx, cy, rx, ry, color)` | `ellipse(cx, cy, rx, ry, v)` | `ellipse(cx, cy, rx, ry, rot, color)` | `ellipse(x, y, rx, ry, color, a)` |
| rotated ellipse | `ellipseRot(cx, cy, rx, ry, angle, color)` | `ellipseRot(cx, cy, rx, ry, angle, v)` | (the `rot` above) | – |
| capsule / limb | `capsule(x0, y0, x1, y1, r0, r1, color)` | `limb([[x, y], …], (t) => r, v)` | `capsule(x0, y0, x1, y1, r0, r1, color)` | `band(x0, y0, x1, y1, w0, w1, color, a)` |
| triangle | `tri(x0, y0, x1, y1, x2, y2, color)` | `poly([x0, y0, …], v)` | `tri(x0, y0, x1, y1, x2, y2, color)` | `tri(ax, ay, bx, by, cx, cy, color, a)` |
| polygon | `poly([[x, y], …], color)` (any) | `poly([x0, y0, x1, y1, …], v, n)` (flat) | `poly(points, color)` (CONVEX) | `poly([x0, y0, …], color, a, n)` |
| strip | `strip([[x, y], …], width \| (t) => w, color \| fn)` | `strip([[x, y], …], width, v)` | `strip(points, widths, color)` | – |

Sizes are px: `width` is a full width, `r` a radius. Plates hold tone indices (0 = empty) and reach a layer with
`plate.flush(pb, tones)`. Every primitive, style field and limit: `ref.mjs api gfx/batch`, `gfx/passes/fx`, `gfx/pixelbuf`.

**`r.batch`: opaque px, lit by the engine, sorted by z against the baked layers.** For bodies, props, anything solid. Styles
are STICKY PER FIELD (§12): hoist them (`const S = makeStyle({ … })`, 0 bytes a call; `liveStyle` for one that changes).
`emis` 255 is 4 × the albedo's radiance; `emisGI` is what the room gets while `emis` flickers (0: it glows and lights
nothing). `poly` is convex only; a circle is round with its centre on x.5 and r = k + .5, or on x.0 with a whole r.

**`r.fx`: blended px after the lighting.** For glows, sparks, beams, smoke, weather, tints. `blend: 'add'` for light, `'alpha'` for
matter, `'mix'` for an air that keeps its hue; `gain` > 1 feeds the bloom; `ramp` holds what it touches to a ramp of yours; `on: [z0,
z1]` keeps it on px of that depth; `air: true` marks weather, which `?noair=1` drops. Soft volumes, streaks, mirrors: scenes.md §8.15,
§8.18. In world space it slides over a background that scrolls (not rigid): use it in front of the play plane, or give it a `z`
behind it: it then takes that layer's light and scroll.

Where an fx lands is decided by two style fields (smaller z = nearer; the bands are in §6):

| fx style | what it does | use it for |
|---|---|---|
| `z: 0` (the default) | drawn over EVERYTHING: actors, props, framing ink | sparks, glints, a flash; never a fog bank (it greys the hero) |
| `z` between `Z.ACTOR` (.38) and `Z.WALL` (.56), e.g. `.5` | hidden behind every px nearer than z (actors .38, ground .42, props .46); drawn over the back wall and the background | fog, haze, dust and shafts that sit BEHIND the actors |
| `lit: false` (the default) | the colour as given | marks that must read in the dark: a sleeper's Zz, a signal, embers, smoke against a night sky |
| `lit: true` | multiplied by ambient + key + GI at that px (darkness map included; `'point'` lights only through their GI) | haze that glows near lamps (give them `gi` > 0, `soft: true`); it VANISHES where nothing is lit (dark water, a night sky) |

A lit veil shows each light's GI disc, so a `'plain'` lamp inside one draws a bright disc: keep lit veils thin
(alpha ≤ ~.25) or light them with `soft: true` lights (light.md §7 *Lit fx in the dark*). Fog that changes during play (a bank rolling in, dusk) is the env's fog moved
with `blendEnv` (light.md §17), not a screen veil.

**`r.ui`: screen px, exact colours, after the snap.** Menus, hit regions, buttons, bars, icons, dialogue: `ref.mjs api ui/ui`;
letters, letters that move: `ref.mjs api ui/font`; how a screen is built: formats.md §7. **UI size follows the frame by one
rule:** `uiUnit(app)` is whole px per UI unit, `max(1, round(k))` (1 up to 640 × 360 and at portrait 270 × 480, 2 from 960 ×
540, 3 at 1920 × 1080); `createApp({ uiUnit: 'frame' })` hands `drawUi` a batch in which one unit is that many px (the
default is 1), so fonts, panels and hit regions are written once. Panels the scene's lamps should light are baked, not
drawn here: `stampPanel` / `stampSlots` into a layer.

All three fonts cover printable ASCII, the arrows, `× …`, the `SYM` symbols and typographic punctuation: `– — ‘ ’
“ ” ° · − ÷ ±` and a no-break space (`‚ „ « » ‹ ›` draw with their ASCII look-alikes). An accented letter draws as its
base letter (é → e). Any other character draws as a box and logs ONE `console.warn` naming it; `font.missingGlyphs()`
lists them, so check it before delivering text-heavy screens.

**Lights**: `r.addLight({ x, y, color, intensity, radius, kind, … })` between `begin` and `end`, colours linear. Which kind, how many,
soft or with a core, in the air: light.md §2; every field: `ref.mjs api r.addLight` with `--all`. Light that changes in play: light.md §17.

## 6. Bake time: PixelBuf, bakeScene, depth, palette

**A `PixelBuf`** is a CPU surface in G-buffer encoding (`ref.mjs api gfx/pixelbuf`). Its `brush` is sticky, and **a px is written
only where the buffer is empty or the brush is nearer or equal**: paint order does not layer. A detail on its support needs a
nearer z, or `ztest: false`; `pb.rejected` counts the writes that were dropped.

**`bakeScene({ seed, view, grid | size, layers, stages })`** (`ref.mjs api world/bake`): layers back to front, stages in order.
- `finish: true` on a layer joins lone px and bevels normals. A layer the bake painted nothing on is left out (`stats.dropped`)
  unless it has `keep: true`; `stats.hidden` counts the px a stage painted under nearer paint.
- `ctx.rng` is a FUNCTION with methods (`ctx.rng()`, `.range`, `.int`, `.chance`, `.pick`), forked per stage name: a new stage
  never reshuffles another. `ctx.fork(salt)`: a stream of its own per item.
- `ctx.surface` (edge fields) is null without a grid: `parseGrid(rows)` gives one, even in a still. `ctx.toLayer` is for scenes that
  scroll. A layer whose px get a material only in play needs its bytes now: `ctx.layers.<name>.needMat()`.
- A slow bake: `bakeSceneAsync`, a generator `*paint` with `if (ctx.due()) yield`. Keep it free of DOM calls: then
  `scripts/node-run.mjs` can time it in Node (§13), and the preview can draw it.

**Depth model** (`gfx/depth.js`): `createDepthModel(bands?, overrides?)`, default `DEPTH`, constants `Z.*` and
`PARALLAX.*`: NEAR .06 (×1.25) · FORE .14 (×1.1) · FRONT .30 · HERO .36 · ACTOR .38 · SURFACE .42 · PROP .46 ·
WALL .56 · BG1 .68 (×.75) · BG2 .80 (×.5) · BG3 .92 (×.25) · SKY 1.0 (×.05). z is a byte: 1/255 ≈ .0039 per step;
`zToByte` / `byteToZ`. Painting at z ≥ `SKY_SNAP_Z` (.97) writes byte 255 = sky (unlit, unfogged). Layers closer
than .045 in nominal z merge into one scroll class (max 8). Behind WALL + .02 the
rigid-background rules apply (light.md).

**Palette** (`gfx/palette.js`): `rampFrom(anchors, steps, { spread })` makes a ramp in Oklab (3 or more anchors bend its hue);
`buildPalette({ ramps, colors, exact, merge })` the palette, 256 at most; `registerPalette(name, colours)` then `env.palette =
name`, or a STABLE array: LUTs are cached by array identity. The colours a light needs: `tone.mjs fit`, or by hand `litRamp`,
`mixRamps`, `airRamps`, counted by `paletteBudget` (light.md §14); a transition's two palettes: `transitionPalettes` (light.md §17).

## 7. Every other module

A module's header documents it in full. `ref.mjs` prints it from the code, so it is never behind the engine:

```sh
node $S/scripts/ref.mjs api                 # the modules, one line each
node $S/scripts/ref.mjs api paint           # a folder: its modules with the names they export
node $S/scripts/ref.mjs api threads         # a module: its header, what each export does, the sections that use it
node $S/scripts/ref.mjs api createThreads   # one export, or a method (api addLight): how to start. With --all in full: options, defaults, units, types
node $S/scripts/ref.mjs rows threads        # its ready numbers: the names, then one of them (rows REEDS)
node $S/scripts/ref.mjs --find <words>      # the sections, modules, env fields and scripts that hold them, best first
```

Which one to take where several could do:

| for | take |
|---|---|
| motion in a seamless loop | closed forms: `core/period` (formats.md §5), `createWaveCloth`, `createKeyLoop`, the kits under `createLife({ loop })`. What simulates loops only through `createStitch`: it takes `createParticles`, `rope.sim` of `makeRope`, `cloth.sim` of `makeCloth`; springs and chains inside a kit of yours (§3.1) |
| a body | `createBody`: on two legs, on four, on many, with wings, without legs, from above; with a game's states `createHero`; 4–16 px tall `drawTiny` (characters.md §0) |
| ground | 8 px tiles `parseGrid` + `createTilemap`, any angle `createHeightfield`, a lift, deck or cart `createRide`; `createPlatformer` walks them all (§10.5); a floor seen from above: `createTopdown` (§10.7) |
| a level | rows drawn by hand, or from a seed `genCave`, `genRooms`, `wfc`; `proveGrid` finds the way through and its route (scenes.md §5) |
| input with no player | a script `input.script.timeline`, your code `createVirtualInput`, a route `createPilot` with `lintRoute`, seen from above `steerTo` (§10.5, §10.7) |
| a thing that flies and hits | `createShots`: `shots.define('bottle', (b, s) => { … })` is a look of your own (ready made: bolt, comet, arrow, ball), then `shots.fire(x, y, vx, vy, { look: 'bottle', r: 4, team: 1, light: 0.6 })`. It stops at walls 1 px thin at any speed, strikes bodies, can be parried (`deflect`) and lights its way; in a loop `schedule`. Debris that only falls: `createParticles`; the mark of a hit: `createMarks({ go: drawn() })` (life.md §3) |
| light as a rule of the game | `createLightQuery`: `lq.clear(); lq.kits(life, r)` each tick, then `lq.litAt(x, y)` = how light it is there, sky, sun and lamps together (1: its paint in full); `lq.nearest(x, y, OUT)` = whether a lamp lights it, and which; `lq.brightest`, `lq.slope`. On a floor seen from above ask where a thing's foot stands. Never read the picture back: it changes with the camera |
| a colour seen on a lit picture | the paint that shows it: `tone.mjs`, `albedoFor` (light.md §23) |
| sound | music without files `createSequencer`, cues on a film's clock `createScore`, a long file `createStreamLooper` (sound.md) |
| lettering | a title, a logo, a sign: `createLetters` (`paint/letters`); small text baked into a layer `stampText`, letter by letter `createTypewriter`; lit panels and slots `stampPanel`, `stampSlots` (formats.md §7) |

## 8. Page contract `window.__px`

Installed by `createApp` (or `installPageContract(app, { name, target })`). Every script drives it; drive it
yourself from devtools or `harness.mjs run` steps. What each member takes and returns: `ref.mjs api app/debug`.

Two members are the page's to give, and the round measures them:

- `lights()` returns the renderer's rows until a page that knows more replaces it after `createApp` (the pages of
  `assets/pages/` do): a row may carry `layer` (the light is in that layer's own px) and `emis` (the emissive byte of
  the lamp's body). The starter's row named `lamp` carries its `LAMP_EMIS`; a page that paints a lamp body by hand
  does the same, or `lamp-ramps` cannot measure that body.
- `life` is not installed: set `__px.life = () => life.stats` after `createApp`, and the round counts the kits from it.

```js
// devtools console or a harness eval step
await __px.time(1.5);
__px.set({ cam: { x: 4, y: 0 }, env: { sun: { intensity: 0.2 } } });
const png = __px.capture('light', 2);  // data:image/png;base64,…
__px.input.tap('cancel'); __px.step(2);  // scripted input, then 2 ticks
__px.input.timeline([{ at: 0, pointer: [120, 80] }, { at: 5, click: [120, 80] }]); __px.step(10);
```

## 9. URL parameters

Parsed by `createApp` (`parseParams`), so every app has them:

| param | effect |
|---|---|
| `seed=n` | app seed |
| `paused=1` | loop paused after the first frame |
| `t=s` | seek to t seconds on load |
| `cam=x,y` or `cam=<name>` | camera override: a place (world px of the view's top-left), or a NAMED view from the scene's `cameras` table (`{ name: { x, y } \| [x, y] \| { cx, cy } \| (app) => … }`); also `app.setCam(v)` and `__px.set({ cam })`, which take `{ x, y }`, `[x, y]`, `'x,y'`, a name, or null for the scene's own camera. `parseParams` returns the name as `camName` |
| `view=name` | debug view (§4) |
| `nohud=1` | no `drawUi` |
| `q=high\|med\|low\|auto` | light quality; `auto` = AUTO governor |
| `nopasses=gi,bloom` | light passes off; `fx` in the list = `nofx=1` |
| `nofx=1` | `app.fx = false` and every `r.fx` primitive of the frame is dropped: `rigid.mjs --nofx` |
| `noair=1` | only fx drawn under `fx.style({ air: true })` and lenses are dropped (`renderer.fx.skipAir`): `rigid.mjs --noair` |
| `audiotrace=1` | the audio records every call for an offline render (`record.mjs --audio` adds it) |
| `baketime=1` | `console.info` the enter time and the per-stage bake ms on every scene entry (`shot.mjs --bake` reads them) |
| `mute=1` | audio muted |
| `scale=n` | force the present scale |
| `env=<URL-encoded JSON>` | LightEnv patch deep-merged into every `setEnvironment` (objects merge; numbers, arrays replace); bad JSON → one console error, ignored. `shot.mjs --vary` sweeps it, and names the variants whose palette did not follow the patch (below) |

The scripts add `paused=1 nohud=1 mute=1` (and `t`, `cam`, `seed` from their flags; no `nohud` with `--hud`).

**Your own parameters.** Every parameter, known or not, is kept as a string in `app.params.raw`. Read one with a
typed default; the fallback's type decides the parse:

```js
// in a scene (app is the App)
const demo = app.param('demo', false);  // ?demo=1 -> true; '0' 'false' 'off' 'no' -> false; absent -> false
const level = app.param('level', 1);  // ?level=3 -> 3; not a number -> 1
const mood = app.param('mood', 'day');  // ?mood=night -> 'night'
// before createApp (to pick the initial scene): readParam(location.search, 'scene', 'title')
```

Pass them to the scripts with `--extra 'demo=1&level=3'` (`shot`, `record`, `rigid`), or in the URL.

**Palettes that read the light.** A palette built at module load (`mixRamps` / `litRamp` of the key colour,
light.md §14) is made before any URL patch is applied, so a `--vary` sweep changes the light and not the palette.
To make it follow, build the env through `withUrlEnv`, then the lit ramps from its values:

```js
const ENV = withUrlEnv({ palette: 'p', sun: { color: [1, 0.78, 0.55], intensity: 1 }, ambient: { near: [0.1, 0.1, 0.12] } });
registerPalette('p', buildPalette({ ramps: [STONE, ...mixRamps([STONE], [ENV.sun.color])] }));
// scene.enter: app.renderer.setEnvironment(ENV)
```

The starter and the sheet page build theirs from constants, and a page that reads a plan takes `B.colors` of
`blockoutScene`, lit for the light in `plan.json`: no patch reaches those. Change that light in the code or in
`plan.json`, and shoot again.

## 10. Extending

Add to your project, not the engine copy, unless the extension needs a shader. A page has one of each of these: the
palettes and light passes you register, the frame (`createApp` or `setFrame`), the style of the work (`setStyle`). Set
frame and style before you make kits and bodies: they are read once, when a thing is made.

### 10.1 A new primitive

Compose. Names a snippet below does not import are in `./engine/pixelcore.js`.

```js
// Per frame: a primitive is a function over r.batch (or r.fx) that composes the built-in shapes. A star is concave
// (batch.poly takes convex polygons only), so it is a fan of triangles; shared edges are covered exactly once.
function star(b, cx, cy, rOut, rIn, n, color) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 - Math.PI / 2, h = Math.PI / n;
    const tx = cx + Math.cos(a) * rOut, ty = cy + Math.sin(a) * rOut;
    b.tri(cx, cy, tx, ty, cx + Math.cos(a + h) * rIn, cy + Math.sin(a + h) * rIn, color);
    b.tri(cx, cy, cx + Math.cos(a - h) * rIn, cy + Math.sin(a - h) * rIn, tx, ty, color);
  }
  return b;
}
// Bake time: a primitive is a function over a PixelBuf. paintRotated maps each DESTINATION px back to (u, v) in the
// shape (u in [-hw, hw], v in [-hh, hh]): no holes under rotation. Return -1 to leave a px alone.
function stripedPlank(pb, cx, cy, angle, len, thick, ramp) {
  pb.paintRotated(cx, cy, angle, len / 2, thick / 2, (u, v) =>
    (Math.abs(v) > thick / 2 - 1 ? ramp[2] : (Math.floor(u / 6) & 1 ? ramp[4] : ramp[5])));
}
```

Rules: no allocation inside (no arrays or closures per call in per-frame code); integer centres and whole radii for
symmetry; never forward-map source px under rotation (a regular hole lattice that looks like dither). A new GPU shape
(rare) = a type id + inside test in `gfx/shaders/batch.glsl.js` (`T_*`, the `TYPES` defines) and a Batch method that
writes one 12-word instance (`_poly3` is the template); fx shapes live in `passes/fx.js` + `shaders/fx.glsl.js`.

### 10.2 A new light pass

```js
// A light pass fills one of four slots: 'sun' (multiplies the key; neutral white), 'gi', 'shafts', 'bloom' (all
// three ADD light; neutral black). factory(gl, caps, size) → { render(ctx[, hdrTex]) → WebGLTexture, setQuality?,
// dispose?, resetHistory? }. size.width / height = the buffer (view + 1 px pad each side). This one replaces the
// bloom with a flat glow: emissive px × env.glowOnly.gain, no blur.
const GLOW_FS = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o;
uniform sampler2D u_alb, u_aux; uniform float u_gain;
void main() {
  vec3 a = texture(u_alb, v_uv).rgb;
  float e = texture(u_aux, v_uv).g;  // gAux.g = emissive 0..1
  o = vec4(pow(a, vec3(2.2)) * e * u_gain, 1.0);  // linear light to add
}`;
function flatGlowPass(gl, caps, size) {
  const prog = createProgram(gl, FULLSCREEN_VS, GLOW_FS, 'flat-glow');
  const target = createTarget(gl, { width: size.width, height: size.height,
    attachments: [{ internalFormat: gl.RGBA16F, format: gl.RGBA, type: gl.HALF_FLOAT, filter: gl.LINEAR }] });
  return {
    render(ctx) {
      target.bind();
      gl.disable(gl.BLEND);
      prog.use();
      prog.set({ u_alb: { tex: ctx.gAlbedo, unit: 0 }, u_aux: { tex: ctx.gAux, unit: 1 }, u_gain: ctx.env.glowOnly?.gain ?? 2 });
      drawFullscreen(gl);
      return target.tex[0];
    },
    dispose() { target.dispose(); gl.deleteProgram(prog.program); },
  };
}
registerLightPass('bloom', flatGlowPass);  // every renderer created afterwards; or createRenderer(…, { passes: { bloom: flatGlowPass } })
```

To wrap a default rather than replace it, `getLightPass(slot)` returns the registered factory (`LIGHT_PASS_SLOTS`; the
built-ins are also exported: `createSunPass`, `createGIPass`, `createShaftsPass`, `createBloomPass`).

The pass reads the PassContext `ctx`: `gAlbedo` (sRGB rgb, a = occluder), `gAux` (r = z byte, g = emissive, ba =
normal), `scene` (light scene: emission + occluder), `env`, `time dt frame`, `camera` / `cameraF`, `quality`, `lights`
(buffer px), `sunTex giTex shaftsTex`, `width height viewWidth viewHeight pad`. Every program compiled for the
renderer's context gets the depth / view `#define`s (`Z_WALL`, `PLAY_Z_MIN`, `VIEW_W`, …; `gfx/renderer.js` header).
A factory that throws, or a `render` that throws or returns no texture, disables the slot with one console warning and
the neutral texture takes its place. Anything behind the play plane must stay a function of layer position (rigid):
run `scripts/rigid.mjs` after adding a pass.

### 10.3 A new light kind

A line of light is `kind: 'tube'`, a cone or a pattern `kind: 'spot'` (`light.md` §2). A light with a rhythm is one
`addLight` whose `intensity` is a function of the clock (`pulse`, `r.time`). A new analytic term: `LIGHT_KIND` and its
packing (`setLightShape`, `gatherPoints`) in `gfx/passes/composite.js`, its branch in `gfx/shaders/composite.glsl.js`,
the parsing in `renderer.addLight`, its GI source in `gfx/passes/extract.js` and, for the low tier,
`gfx/passes/gi.js`; uniforms in typed arrays, nothing allocated per frame.

### 10.4 A new scene type

A scene is an object of optional members (§3). Types that recur: **still** (locked camera, `time() {}`, nothing
moves), **film / loop** (motion = f(`r.time`), formats.md §5), **scrolling game** (`createCamera` in `update`,
`scene.camera = cam`), **overlay** (pause, dialogue, inventory):

```js
// An overlay scene: pushed over the running scene, which keeps rendering (transparent) but stops updating (modal).
// createApp({ scenes: { play: playScene, pause: pauseScene }, … }); in play.update: if (input.pressed('pause')) app.push('pause')
function pauseScene(app) {
  const menu = createMenu([
    { id: 'resume', label: 'RESUME' },
    { id: 'scale', label: 'TEXT SIZE', type: 'choice', value: 'x1', choices: ['x1', 'x2'] },
    { id: 'restart', label: 'RESTART' },
  ], { theme });
  return {
    modal: true, transparent: true,
    update(dt, app) {
      const ev = menu.update(dt, app.input);
      if (!ev) return;
      if (ev.type === 'back' || (ev.type === 'select' && ev.id === 'resume')) app.pop();
      else if (ev.type === 'select' && ev.id === 'restart') app.switchTo('play');
    },
    drawUi(ui, app) {
      fade(ui, 0.55, 0x000000, app.width, app.height);
      panel(ui, app.width / 2 - 70, app.height / 2 - 34, 140, 62, theme.panels.window);
      menu.draw(ui, app.width / 2 - 54, app.height / 2 - 22, { align: 'left', width: 112 });  // values right-aligned
    },
  };
}
```

`menu.draw` defaults to `align: 'center'`, which only suits action rows; rows with values need `align: 'left'` and a
`width`. A scene that bakes a lot: return a Promise from `enter` (use `bakeSceneAsync` with a loading fade) and
`switchTo` holds on black until it resolves and the frozen light is built.

### 10.5 Input profiles

```js
// Input profile: a preset ('platformer' | 'menu' | 'topdown') plus your own actions and keys (KeyboardEvent.code).
// Actions are bits of an int mask: at most 31 per map. Pads use the W3C standard button indices.
const input = createInput({
  preset: 'topdown',
  extraActions: ['map', 'zoom'],
  extraKeys: { KeyM: ['map'], Tab: ['map'], KeyQ: ['zoom'] },
});
// pass it as createApp({ input, … }) (or the options object itself: createApp({ input: { preset: 'menu' } }))
// per tick (app.input is sampled FIRST each tick):  input.pressed('map') · input.down('primary') ·
// input.buffered('primary', 0.1) + input.consume('primary') · input.axisX() / axisY() in -1..1
```

Every preset has `left right up down` (arrows and WASD; pad d-pad 12–15 and the left stick, dead zones .35 / .55), `confirm` (Enter,
Space, Z; pad A), `cancel` (Escape, Backspace, X; B) and `pause` (Escape; start). `menu` has no more than these. The others add:

| preset | action: keys (pad) |
|---|---|
| `platformer` (default) | jump: Z, Space, K (A) · attack: X, J (X) · dash: C, ShiftLeft, L (B, RB) · interact: E, Enter (Y) · P pauses too |
| `topdown` | primary: Space, Z, J (A) · secondary: X, K, ShiftLeft (X) · interact: E, Enter (Y) |

`INPUT_PRESETS.<name>.keys` / `.padButtons` hold the same maps in code. Full replacement: `{ actions, keys,
padButtons }`; `extraKeys` adds to (or overrides) the keyboard map. One key = one meaning per context (a menu reads
`confirm`, play reads `jump`); on a screen with both a menu and hit regions, one of them owns the arrows
(`createUiHits({ keys: false })`).

**Pointer.** `input.pointer` (`x y` in view px, `down pressed released`) is sampled with the keys; `createApp` attaches it, letterbox and
scale handled. The rest: `ref.mjs api core/input`. Hit regions, buttons and a drawn cursor: formats.md §7.

**Scripted input** drives the same state as the devices, so a recording is deterministic:

```js
// in a scene (app is the App), or from outside: record.mjs --input steps.json, or __px.input.timeline(steps)
if (app.param('demo', false)) app.input.script.timeline([
  { at: 0, hold: 'right' },  // at = ticks after the call; t = seconds (rounded to ticks)
  { t: 0.8, tap: 'jump', ticks: 12 },  // a held jump: tap holds for `ticks` updates (default 1)
  { t: 2, release: 'right' },
  { t: 2.2, stick: [-0.6, 0] },  // analog stick (stickX and the direction bits); null hands it back
  { t: 3, pointer: [200, 90] },  // move the scripted pointer; null hands it back to the mouse
  { t: 3.4, click: [200, 90] },  // press for `ticks` (default 2), then release
]);
// app.input.script.timelineDone -> true once every step has run
```

Unknown action names throw when the timeline is set. Steps at the same tick run in the order given. `input.reset()`
(a seek that re-enters the scene) clears the timeline: scripted input is for step-mode capture (`--mode step`, which
`--input` implies). Record / replay of a live session: `input.script.record()` … `input.script.play(masks)` (keys and
pads only).

**What the platformer reads** (`PlatformerInput`): any object with `down(a)`, `pressed(a)`, `buffered(a, seconds)`,
`consume(a)`, `axisX()`, `axisY()` over the actions `left right up down` and `jump` (or `jumpAction`). `app.input` is
one; `createVirtualInput(actions)` is one your code drives (a demo, an AI rival), and `createPilot` (below) drives one
along a route.

#### A level with a working hero

**A level with a working hero** is tiles from text, the controller, ladders, one-way ledges, water and a ride. Paint
the art from the same grid (scenes.md) so picture and collision agree; a level from a plan is
`planGrid` in `assets/pages/game.js` (translate.md §8.1).

```js
import { parseGrid, TILE, createTilemap, createMoverWorld, createPlatformer, createRide, createPilot } from './engine/pixelcore.js';
// '#' solid · '-' one-way ledge (jump up through, down + jump drops) · 'H' ladder · '~' water surface · 'w' water
const rows = [
  '................................................',
  '................................................',
  '................................................',
  '................######H.........................',
  '......................H...-----.................',
  '......................H.........................',
  '####..########################~~~~~~~~~~########',
  '####..########################wwwwwwwwww########',
  '####..##########################################',
];
const world = createMoverWorld(createTilemap(parseGrid(rows, { '~': [TILE.WATER_SURFACE, 0], w: [TILE.WATER, 0] })));
const hero = createPlatformer(world, 8, 32, { feel: { SWIM: 1 }, onEvent: (type, e) => app.events.emit(type, e) });
// a floating deck that waits at the near edge for a passenger, crosses, and waits again; it bobs and rocks
const deck = createRide(world, { path: [[240, 48], [292, 48]], w: 28, h: 5, speed: 30, wait: 0.6, start: 'board',
  bob: { amp: 1, period: 2.6 }, rock: { amp: 0.04, period: 3.4 }, dip: 2 });
// each fixed tick, in this order: world.update(dt); deck.update(dt); hero.update(dt, app.input);
// draw the deck at (deck.x, deck.y) rotated by deck.angle; stand the hero's drawing on deck.deckY(heroX)
```

- **A walker stops at a kerb.** A run climbs a rise of `STEP_UP` px at most (1), so a step one tile high is an 8 px
  wall: with one direction held the hero stands at the far side of a one-tile recess until the player jumps (the
  pool above is swum, and left by a jump). Where the hero should walk through, end the recess in slope tiles
  (`'/': [TILE.SLOPE_R, 1]`, `'\\': [TILE.SLOPE_L, 1]` in the legend) or lay `world.addWater({ x, y, w, h })` over
  flat floor; `STEP_UP: 8` walks over every one-tile step, blocks included. The autopilot jumps low walls, so a
  `?demo=1` run hides a kerb: check with `node-run.mjs main.js --hold right --ticks 1800 --trace 60 --fields x,vx`.
- **The world's ends.** The controller keeps its body (`BODY_W` 8 px) `feel.END_MARGIN` px (4, a length) inside
  every closed end of the world, on the ground and in the air: `hero.anim.x` rests 8 px from the end, where the
  camera clamps (exactly on `pxW - viewW`), vx 0 and `'idle'`, so a figure up to 16 px wide is whole in the frame.
  A wider figure: `createPlatformer(world, x, y, { feel: { END_MARGIN: n } })`, n = half its drawn width less 4, or
  `createTilemap(grid, { inset: px })` for every body; the larger holds. An open side exit and `{ walls: false }` have no margin.
- Held against a wall on the ground the controller reports vx 0 and `anim.state` `'idle'`. `hero.anim` is valid from
  construction and after `place()` (`x` the body's centre, `y` the feet): place a figure from it before the first tick.

- **Ladders** (`H`): up or down at a ladder grabs it (from its top too); `hero.anim.state` is `'climb'`, the
  `'ladder'` event fires with `{on}`; jump lets go; the ladder's top is a ledge you can stand on. A ladder that ends
  on a one-way ledge or over a one-way solid sets the climber down on it; a ledge laid ACROSS a ladder's head is
  climbed through both ways. In a route, `{ climb }` takes the ladder within a tile of the given `x`; with none
  there the pilot emits `stuck` with `reason: 'no-ladder'` and `pilot.lint()` lists it. Speeds
  `LADDER_UP / LADDER_DOWN` (60 / 90 px/s); `body.ladderGrab` widens the grab strip.
- **One-way tiles** (`-`): land on them from above, jump up through, down + jump drops (`'drop'` event).
- **Moving solids** (`world.addSolid(x, y, w, h, { oneWay, material })` then `solid.move(dx, dy)` / `moveTo(x, y)`
  each tick, before the actors): everything standing on it rides along, everything it runs into is pushed, and a
  hero who jumps off within 0.1 s of riding keeps the solid's speed (a rising lift adds to the jump). `createRide` wraps this
  with a path and a clock (`ref.mjs api createRide`): `start: 'board'` waits for a passenger, `oneWay: false` is a box that
  pushes (a cart), `bob` MOVES the deck and its riders, `rock` only tilts its drawing (`ride.angle`, `ride.deckY(x)`), `dip`
  sinks it under a load. A film's `time(t)`: `ride.reset()`, then n updates.
- **Water**: water tiles (`TILE.WATER_SURFACE` on top, `TILE.WATER` below, through your legend) or
  `world.addWater({ x, y, w, h })` boxes (levels on heightfields; change the box's `y` to raise the surface). Every
  actor reads `inWater waterDepth waterSurface submerged`. The controller emits `'water'` `{on, x, y, speed}` when the
  feet go in or out (splash size from `speed`) with or without swimming, so water that kills is a respawn on that
  event (`zones.respawn(hero.body)`). With `SWIM: 1` deeper water than `SWIM_DEPTH` (8 px) is swum: `anim.state` `'swim'`, jump
  deep down is a stroke up, near the surface a jump out; `anim.waterDepth` places a waterline on the drawing. The other `SWIM_*`
  keys: `ref.mjs api PLATFORMER_FEEL` with `--all`.

#### An autopilot along a route

**An autopilot along a route** (`createPilot`): every recorded game needs one (`?demo=1`), and a hand-written one is
where long recordings stall. Give it the steps, or `proveGrid(grid, feel).route` (scenes.md §5); it presses what a
player would:

```js
const pilot = createPilot(hero, [
  { to: 120 },  // walk to x 120: gaps (a drop deeper than gapDepth) and low walls are jumped
  { climb: 'up', x: 180 },  // walk to the ladder (its centre x), climb until standing on its top
  { to: 136 },  // back along the ledge
  { to: 230 },  // off the ledge (jumped as a gap) to the near edge
  { ride: deck, until: 1 },  // wait until the deck is stopped at this edge, step on, ride to stop 1
  { to: 340 }, { wait: 0.5 },  // a beat: a pause (no bare { jump } here: see "A jump must go somewhere")
  { run: (p, hero) => { p.input.hold('right'); return hero.anim.x > 360; } },  // your own rule; true = done
], { onEvent: (type, e) => { if (type === 'stuck') console.warn('pilot stuck', e); } });
// each tick: world.update(dt); deck.update(dt); pilot.update(dt);
//            hero.update(dt, app.param('demo', false) ? pilot.input : app.input);
```

Every step with its fields: `ref.mjs api createPilot` with `--all`. **A jump must go somewhere.** A bare `{ jump }` is a standing hop, which reads
as a bug in a recording: walk `{ to }` across a gap or a wall (the pilot jumps those itself) or make it a running jump
`{ jump: 14, to: 420 }`. `lintRoute(route)` lists such steps before the run; `pilot.lint()` adds what happened
(`standing-jump`, `jump-over-nothing`); return `pilot.report()` from the scene's `inspect` and read `__px.state().pilot.issues`.
After 3 s without getting closer it is `stuck`: an event, and a jump a second. Check a route without a browser: `node-run.mjs
main.js --params demo=1 --ticks 5400 --trace 60 --fields x,step,stuck --until "s.done"` (expose them from `inspect()`).

For rules of your own, sense the level with what the physics uses: `world.collideRect(x, y, w, h)`,
`map.groundBelow(x, y)` / `map.raycast(...)` (tiles), `ground.yAt(x)` (heightfields), `b.wallL` / `b.wallR`.
A press is the false → true edge of `pilot.input.set(a, true)` (`createVirtualInput`).

#### Pickups, checkpoints, zones

The overlap bookkeeping every level rewrites, against the hero's body box:

```js
// once, after the level is built (world px, top-left boxes)
const zones = createTriggers({ spawn: { x: 40, y: 260 } });
for (const g of GEMS) zones.add({ id: g.id, kind: 'pickup', x: g.x, y: g.y, w: 8, h: 8, pad: 3 });  // pad: forgiving
zones.add({ id: 'cp1', kind: 'checkpoint', x: 900, y: 200, w: 16, h: 64 });
zones.add({ id: 'cave', kind: 'zone', x: 1400, y: 0, w: 300, h: 360 });
function onTrigger(type, z) {  // hoisted: no closure per tick
  if (type === 'pickup') app.events.emit('pickup', { x: z.x, y: z.y });  // sound + particles through createFeel
  else if (type === 'enter' && z.id === 'cave') app.audio.setScene('cave');
}
// each tick, after hero.update:   zones.update(hero.body, onTrigger);
// on a death:                     zones.respawn(hero.body);   (the last checkpoint's floor, else the spawn)
// HUD and saves:                  zones.count() → { picked, pickups, reached } · zones.save() / zones.load(s)
```

`boxesOverlap(a, b, pad)` and `boxContains(b, x, y)` are the same tests for anything else (a hazard, a door, an
enemy's reach). Boxes cover `[x, x + w)`: touching edges do not overlap.

#### Reaching something in the air

A gap rule jumps at the edge; a gem above the path needs the jump timed so the arc
passes through it. `jumpArc(feel)` simulates a full-height running jump with the controller's own rules (take-off,
apex half-gravity, MAX_FALL, air acceleration) tick by tick; ask it whether jumping NOW touches the target:

```js
const arc = jumpArc(hero.feel, { vx: hero.feel.RUN_MAX });  // PLATFORMER_FEEL: apex 43 px at tick 19, lands 80 px on
const vi = createVirtualInput(['left', 'right', 'up', 'down', 'jump']);  // the hero reads vi: hero.update(dt, vi)
function driveTo(next) {  // next: the nearest box ahead still to reach, or null
  const b = hero.body;
  vi.set('right', true);
  const now = !!next && hero.grounded && arc.reaches(next.x - b.x, next.y - b.y, next.w, next.h, b.w, b.h);
  vi.set('jump', now || (hero.vy < 0 && vi.down('jump')));  // held while rising, released at the top: the arc's default
  vi.update();
}
```

`reaches` asks for the body to get 2 px into the box (the last argument, `inset`): the first take-off that only grazes
it misses once the mover rounds to whole px. `arc.tickAt(…)` gives the tick (−1 never); `arc.apex`, `arc.apexTick`,
`arc.land` are the arc's numbers.
Make a new arc when the feel changes (a mode, a vehicle). Higher than `arc.apex` above the ground cannot be reached
by a jump from the flat: put a step under it. Check a whole route in one Node run: `node-run.mjs main.js --params
demo=1 --ticks 7200 --trace 60 --fields x,picked --until "s.done"` (formats.md §3).

#### Slopes at any angle, slide, walls

Tile slopes are 45°. Any other angle comes from a heightfield ground (a surface y
per px column) added to the mover world; paint the art from the same numbers so picture and collision agree:

```js
const world = createMoverWorld(createTilemap(parseGrid(rows), { walls: false }));
const ground = world.addGround(createHeightfield({ width: levelW }));  // { bottom: true } for overhangs
ground.fromPoints([[0, 300], [240, 300], [330, 250], [420, 250], [450, 300], [800, 300]]);  // straight runs, any angle
ground.clear(600, 640);  // a gap
const hero = createPlatformer(world, 40, 260, { feel: { STEP_UP: 2, SLIDE_ANGLE: 38, WALL_SLIDE_MAX: 70, WALL_JUMP_X: 170 } });
// bake: for (let x = 0; x < P.w; x++) { const y = ground.yAt(x); if (y === y) P.rect(x, y, 1, P.h - y, ROCK[6]); }
```

Values that work: `STEP_UP` 2 for hills (1 = 45°, 2 ≈ 63°; steeper is a wall), `SLIDE_ANGLE` 38–45 (steeper ground slides the
body down, a rise that steep is a wall), `WALL_SLIDE_MAX` 60–80, `WALL_JUMP_X` 150–180 with `WALL_JUMP_Y` 260–290. All but
`STEP_UP` are off by default. Every key with its meaning: `ref.mjs api PLATFORMER_FEEL` with `--all`.

New events: `walljump` {x, y, dir}, `slide` {on}, `wallslide` {on}; `hero.anim.state` adds `'slide'` and `'wall'`,
`hero.anim.slope` (dy/dx underfoot, + = down to the right) tilts a rig. `hero.body.groundSlope` is the same for any
actor; `groundMat` is the heightfield's `material` (footstep sounds).

#### Feel at run time: modes and vehicles

`createPlatformer` reads its feel object every tick, so a mode switch swaps
the numbers in place — no second controller:

```js
// a mount / vehicle / water / power-up is a feel patch + its own drawing; keep the patches as data
const MODES = {
  foot:  { ...PLATFORMER_FEEL },
  mount: { RUN_MAX: 220, RUN_ACCEL: 900, RUN_DECEL: 300, AIR_MULT: 0.4, JUMP_SPEED: 240, STEP_UP: 2, SLIDE_ANGLE: 0 },
  swim:  { GRAVITY: 260, MAX_FALL: 60, JUMP_SPEED: 120, AIR_MULT: 1, RUN_MAX: 70 },
};
function setMode(hero, name) { Object.assign(hero.feel, PLATFORMER_FEEL, MODES[name]); hero.mode = name; }
// enter / leave on a fact (a key press near the mount, a water tile) and emit an event for sound + particles:
// if (input.pressed('interact') && near(mount)) { setMode(hero, 'mount'); app.events.emit('mount', { x, y }); }
```

Start each patch from `PLATFORMER_FEEL` (as above) so a key one mode set never leaks into the next. `BODY_W` /
`BODY_H` are read only at creation: a different body size is a new `createPlatformer` at the same position.

### 10.6 Store (saves, settings)

```js
// Saves / settings: versioned JSON in localStorage with an in-memory fallback (private windows, file://, quota).
const settings = createStore({
  key: 'myproject.settings', version: 2,
  defaults: { volume: 0.8, quality: 'auto', textScale: 1 },
  migrate: (data, from) => (from < 2 ? { ...data, textScale: 1 } : data),  // once per version step
  sanitize: (d) => ({ ...d, volume: Math.min(1, Math.max(0, +d.volume || 0)) }),
});
settings.load();
settings.set('volume', 0.5);
settings.saveSoon();  // written after 30 ticks of quiet: call settings.tick() once per tick
```

It never throws; `settings.persistent` says whether storage really works. Unknown keys survive (a newer build's
fields are kept by an older one). `export()` / `import(json)` for save files.

### 10.7 Top-down play

For a floor seen from above take `createTopdown`, not `createPlatformer`: eight ways on whole px at one speed. A page that plays:
`new-project.mjs <dir> --kind game --view above`. `createHero` draws its record, an animal seen from above is `createBody` with `fromAbove()`
(`A.step(dt, ctl.anim.x, ctl.anim.y)`), water in the floor a `createMedium` with the way `above`. Who stands lower on the screen is drawn in front:

```js
// top-down: rooms from a seed (any grid does); LOOK = the row and the colors of a body (characters.md §0)
import { createBody } from './engine/body.js';
import { onTwo } from './engine/body/onTwo.js';
const { grid, proof } = genProven((s) => genRooms({ w: 60, h: 40, view: 'top', seed: s }), proveFloor, { seed: 3 });
const map = createTilemap(grid, { pit: false }), world = createMoverWorld(map);  // closed on all four sides
const ctl = createTopdown(world, { body: { x: proof.start.x, y: proof.start.y } });
const hero = createHero({ body: createBody({ built: onTwo({ drawn: 'side' }), ...LOOK, size: 24, shadow: 'full' }) });
const cam = createCamera({ viewW: 320, viewH: 180, mode: 'free' }), order = createYSort();
cam.setScene({ pxW: map.pxW, pxH: map.pxH });
// tick: world.update(dt); ctl.update(dt, app.input); hero.update(dt, ctl.anim); cam.update(dt, ctl.body)
// render: order.draw(r, [hero, guard, pillar]). Input: createInput({ preset: 'topdown' }). Paint: gridStage({ ramp, view: 'top' })
```

The body is the FOOTPRINT (8 × 6 px), not the picture. Wall tops are baked `occ 255`, wall faces and floor `occ 0`. One
floor height, no stairs; a gap is a HAZARD tile (`planGrid(plan, view, { gaps: true })`), and the `leap(x, y)` of a body `fromAbove()` jumps one.
An autopilot: `steerTo` along `proof.route`. All of it: `ref.mjs api phys/topdown`.

## 11. Performance rules

Measured on a laptop GPU (ANGLE / Metal) unless noted; treat as orders of magnitude.

- **Frame**: at 640×360 ≈ 2.0 ms on `high`, 1.3 `med`, 0.5 `low`; GI is 80–88 % of it. It rests (≈ 0.4 ms)
  while the camera stands and nothing with `occ` or `emis` moves. Software GL (SwiftShader, for weak machines): ≈ 1.9 s per frame on
  `high`; AUTO dropped it to `low` at ≈ 30 fps in 8 s. Ship anything others will open with
  `app.renderer.setAutoQuality(true)` (or `?q=auto`); AUTO counts a frame > 18.5 ms as slow over 120-frame windows.
- **Once per scene**: frozen light 3–5 ms for one screen, 18–21 ms for a wide scrolling scene (80–90 cameras); palette
  LUT 20–70 ms (call `preloadPalette(name, { async: true })` before the bake); bake budget < 250 ms per 640×360 screen
  of art (typical 30–70 ms); slice bigger bakes with `bakeSceneAsync` (8 ms slices).
- **Garbage**: ≤ 2 KB of JS allocation per rendered frame. No arrays, objects, closures or string building in `render`
  / `update`; hoist styles with `makeStyle`; reuse light objects; particles and ropes in typed arrays
  (`polyline`, `lines`, `fx.points`). Measure after ≥ 900 warm-up ticks (cold code boxes every float).
- **Edits**: change baked art with `updateLayerRect` (no re-freeze; the sun's shadow mask follows by itself; pass `false` as its
  sixth argument when no occluder byte changed, a stain or a plant, and the sky map is not baked again; painted kits do so
  themselves); a fresh `setLayers` re-freezes light (a stall).
- **Limits**: 256 `addLight` per frame, 12 analytic point lights in full per view, 64 caster rects, 8 `env.areas`,
  8 scroll classes, 256 palette colours, 31 input actions.
- **Memory**: a layer costs w × h × 8 bytes on the CPU (albedo + aux; + 2 where it carries material bytes) and up to the same on the GPU (empty chunks are
  skipped: four layers of a plain 640×360 scene upload a little over half of their 10 MB). Whole GPU footprint
  (`stats.gpuBytes`): about 33 MB for a 480×270 one-screen loop, about 70 MB for a 640×360 scene 1.5 screens wide. Bake per scene, not the whole world at
  load; to free the CPU copies pass `keep: []` to `setLayers` and drop your own references (then re-bake in
  `onContextRestored`). Budgets for shared builds: formats.md §10.

## 12. Gotchas

- `PixelBuf.line(x0, y0, x1, y1, color, width)` but `r.batch.line(x0, y0, x1, y1, width, color)`: the §5 signature
  table. A swapped call throws a `RangeError` naming both orders; so does a radius over 4096 px in `capsule` /
  `ellipse` (a colour passed as a size). Any other endless loop is reported as "page busy" with the stage (§13).
- Batch styles are sticky PER FIELD: a style without `emis` inherits the previous primitive's glow, one without `mat` its material
  (`unlit` spreads to whatever is drawn next). Give every style all of `z occ emis emisGI outline shade mat`. `r.fx.style` is
  sticky in the same way until the frame ends: `blend lit gain z ramp on onMat air`; an `onMat: true` left by one module hides
  the next one's effects without an error.
- The scene camera reaches `r.begin` before `render` runs: move a film camera in `camera.interp` (formats.md §5),
  not in `render`. A scrolling scene uses `createCamera`: `cam.update(dt, box)` in `update` with a box `{ x, y, w,
  h, vx?, onGround? }` (a platformer's `hero.body` works as it is) and `scene.camera = cam`.
- Particles, ropes, springs and chains simulate: they loop through `createStitch` (§7) and seek only when replayed.
- `ctx.toLayer` assumes a camera centred on the point; with a locked camera at (0, 0) layer px = screen px at any
  parallax. Keep background parallax < 1 even when locked (a layer at exactly 1 joins the play plane's scroll class).
- `env.palette` as an array must be the same array every frame (LUT cache by identity).
- Sky and light colours pass the palette snap: put them (or near tones) in the palette, or they snap to an unrelated
  ramp.
- `menu.draw` centres by default (§10.4).
- Sound before the first user gesture: a loop returns a PENDING handle that starts on unlock, one-shots are dropped
  (sound.md §1); with no `manifestUrl` every id plays its synth stand-in (sound.md §2).
- Importing from `pixelcore.js` pulls about 175 modules (≈ 4.1 MB as a single file); a mechanism you import by its path adds its own (all there are: about 260, 6.1 MB). When download size matters,
  import from the modules themselves (`./engine/gfx/renderer.js`, `./engine/world/bake.js`, …): the §2 renderer-only
  page drops to about 41 modules, ≈ 1.2 MB (`build-single.mjs` prints both numbers for yours).

## 13. Debugging: hangs, bake times, game state

**A page that never answers.** An endless loop in a bake stage or in `scene.enter` blocks the page's main thread.
`shot`, `record`, `rigid` and `harness` notice it (an evaluate gets no answer), pause the page through the DevTools
debugger and print where it is:

```text
shot: ERROR page busy for 30 s while waiting for window.__px.ready on index.html?...: the main thread never answered
  bake stage: "wires"
  stuck in:
    paint (main.js:138)
```

The usual causes: a loop whose step comes out 0 (or NaN), a `while` whose exit never comes. (Swapped `line`
arguments throw instead, §5.) After 6 s the scripts print a `[busy]` line while they keep waiting; `--timeout <ms>` shortens the wait.

**Time a bake, or step the game, in Node** (no browser, no GPU):

```sh
node $S/scripts/node-run.mjs main.js  # per-stage bake ms of the first scene
node $S/scripts/node-run.mjs main.js --ticks 3600 --state  # one minute of game time, then __px.state() as JSON
node $S/scripts/node-run.mjs main.js --params 'demo=1' --ticks 5400 --state  # does the autopilot finish the level?
node $S/scripts/node-run.mjs main.js --params 'demo=1' --ticks 5400 --trace 30 --fields x,y,vx  # a row every 0.5 s
node $S/scripts/node-run.mjs main.js --params 'demo=1' --ticks 9000 --until 's.done'  # the tick it happens
```

`--trace n` prints the named `inspect()` fields (default: every number and flag) every n ticks of ONE run, instead
of one full bake per probe; `--until <expr>` (`s` = `__px.state()`) stops at the first tick it is true; `--hold
<a,b>` holds input actions for the whole run (`--hold right`: where a hero with one direction held stops; an action
the page lacks is exit 2); `--json <file>` holds the `--trace` rows as `trace: [{ tick, …fields }]`.

It loads the page's own module with a small DOM stand-in; `createApp` gets a null renderer (`app/headless.js`), so
`enter` bakes, `update` simulates and `render` / `drawUi` draw nothing. A hang is paused after `--timeout` seconds
(default 20) with the same stack. It needs the bake and the scene code free of DOM / WebGL calls (keep those in the
page's last lines, as the starter does).

**Per-stage bake times in the page.** Pass the whole bake result: `app.setLayers(baked)`. Then `?baketime=1` prints
the table to the console on every scene entry, `shot.mjs --bake` prints it, and `__px.bake()` returns it. A bake
over 250 ms per screen (§11) is worth slicing or simplifying; the stage table says which one.

**Game state, stepping, boxes.** Give the scene `inspect()` (plain data) and `boxes()` (actor boxes); then step and
read from any script:

```js
// scene members
inspect() { return { hero: { x: hero.body.x, y: hero.body.y, vx: hero.vx, state: hero.anim.state }, score }; },
boxes() { return [{ name: 'hero', x: hero.body.x - 6, y: hero.body.y - 10, w: 20, h: 28 }]; },
```

```sh
cat > steps.json <<'JSON'
[ { "goto": "index.html?paused=1&mute=1" }, { "waitFor": "window.__px && __px.ready" },
  { "eval": "__px.step(300); __px.state()" }, { "eval": "__px.boxes()" } ]
JSON
node $S/scripts/harness.mjs run steps.json  # prints each eval's JSON
node $S/scripts/shot.mjs index.html --out shots/hero.png --step 300 --box hero --scale 2  # + shots/hero_box-hero.png
```

In devtools: `__px.pause(); __px.step(1); __px.state()`; `__px.time(t)` seeks. `__px.boxes()` adds `vx, vy` (view px).

What the scripts read from `state()`: `cam` as `{ x, y }`, a plain number (a side-scroller's camera x) or `[x, y]`
(`record.mjs --game` takes the camera out of the motion map with it; one it cannot read is a WARNING that says what
it is); an actor's state from its `boxes()` row, else `state().<name>.state`, `state().actors.<name>.state`, and
for the hero `state().hero.state`. `__px.figures()` rows carry `parts: { head, body, legs: { px, contrast } }`.