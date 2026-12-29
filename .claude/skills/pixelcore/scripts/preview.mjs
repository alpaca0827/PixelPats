#!/usr/bin/env node
// @ts-check
// preview — a page's frame as a PNG, with everything that moves in it, and no browser and no GPU. See --help.
// The page runs as in node-run.mjs, under its own renderer drawing on the CPU (lib/softpage.mjs): drawPage() for other scripts.
// openScene and previewFrame are the quick look at paint alone: the baked layers in the light of engine/gfx/shade.js, 0.1 s a
// frame, no movers (tone.mjs and tests use them).

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { parseArgs, num, parseXY, runMain, UsageError, isMain, checkOutputs, pageFiles } from './lib/cli.mjs';
import { encodePNG } from './lib/png.mjs';
import { installDomShim, startWatchdog } from './node-run.mjs';
import { lightModel, createPx, readPx, shadePx, ownOf, ownStep, addLamp, footOf, lampRay, rayHeight } from '../assets/engine/gfx/shade.js';
import { lampReach } from '../assets/engine/gfx/passes/composite.js';
import { getPaletteLUT, gradeColor, hexToLinear } from '../assets/engine/gfx/palette.js';
import { MATERIAL_TABLE } from '../assets/engine/gfx/material.js';
import { valueNoise } from '../assets/engine/core/rng.js';
import { ditherThreshold } from '../assets/engine/paint/dither.js';
import { FONT_H, blit, createImage, crop, drawText, resizeNearest } from './lib/image.mjs';
import { PROBE_VIEWS, probeAt, probeFrame, probeLines, shadeViews, sunInfo } from './lib/measure.mjs';
import { softRenderer } from './lib/softpage.mjs';
import { squintOf, squintSheet } from './lib/squint.mjs';

/** how a preview differs from the page: printed on every run and written into the PNG */
export const APPROX = 'APPROX: the page\'s own renderer on the CPU, its bounce light (gi) at the middle tier in one pass where a capture in Chrome settles the top tier in eight: near lamps and glowing things some px show the next palette entry. In a scene that scrolls the light shafts are those of this view, and the light from the sky does not follow edited tiles. Left out: what the screen adds to the frame (sub-pixel scrolling, letterbox, scan lines)';
/** the same with --full */
export const FULL = 'The page\'s own renderer on the CPU, settled at its top tier in two passes where a capture in Chrome takes eight: a px near a lamp can show the next palette entry. Left out: what the screen adds to the frame (sub-pixel scrolling, letterbox, scan lines). Numbers are 64-bit here and 32-bit there: a px in a few hundred can differ';

const HELP = `preview — a page's frame as a PNG, movers and all, with no browser and no GPU

  node scripts/preview.mjs <main.js> --out look.png [options]
  node scripts/preview.mjs main.js --at 0,1.5,3,4.5 --out sheet.png        four moments in one picture
  node scripts/preview.mjs main.js --t 2 --crop 200,90,80,60 --scale 6 --out face.png
  node scripts/preview.mjs main.js --squint --out squint.png               does the hero win the picture at first glance?

For a look at any moment while Chrome is busy or blocked, about a second each. The page runs in Node under its own renderer,
whose shaders are translated to JavaScript: layers, r.batch, r.fx, live layers, lamps, shadows, bloom, the grade and the UI
are drawn by the code that draws them in Chrome. Light is cut short, and it is said on every run and in the PNG's text:
  the bounce light (gi) is the middle quality tier in one pass, where a capture in Chrome settles the top tier in eight.
  In a scene that scrolls the light shafts are worked out for this view, not for the whole of the camera's way, and the light
  from the sky does not follow tiles that play has changed.
  Shapes are the same px. At 18 moments of 11 pages, 89 to 100 % of the px that move and 91 to 100 % of all px showed the
  same palette entry as in Chrome; the rest, near lamps and glowing things, the one beside it. --full takes the long way,
  the top tier in two passes, shafts and sky as in Chrome: 99 to 100 % of both.
Left out: what the screen adds to the frame (sub-pixel scrolling, letterbox, scan lines), and sound. Deliver from the page.

  <main.js>          the module index.html loads
  --out <png>        output file (required, unless --probe or --squint)
  --t <s>            scene time in seconds (default: the first frame)
  --at <t1,t2,…>     several moments in one picture, each under its time; --cols <n> cells a row (as many as fit 1920 px)
  --step <n>         then run n ticks of 1/60 s (after --t, or before the first picture): a page that has no clock of its own
  --input <file>     play a scripted input from the first tick, as shot.mjs and record.mjs take it ([{ "at": 30, "hold":
                     "right" }, { "t": 2, "tap": "jump" }, …]): --t and --at are then seconds of play, not of the page's clock
  --crop <x,y,w,h>   only this part of the view
  --scale <n>        whole upscale of the picture (1)
  --unsnapped        the colours before the palette snap
  --view <a[,b,…]>   a debug view instead: albedo, normal, depth, light, gi, sun, bloom … (ref.mjs api gfx/renderer DEBUG_VIEW_NAMES); several
                     (final,light,normal,albedo): one picture, a cell each, a row per moment
  --full             bounce light at the top tier too: 3 to 11 s for the first frame, then 2 to 4 s each
  --cam <x,y|name>   the view's top-left in world px, or a camera the scene names (default: the scene's camera)
  --layers <a,b>     only these baked layers; add "movers" for what is drawn every tick
  --squint           the squint test: the frame in seven greys beside it, the hero and its rivals framed, and in one line who
                     wins, by how much, and where the loudest rival stands. The hero is the row of boxes() with hero: true, a
                     shape of plan.json with it, or what the Hero line of DECISIONS.md names; --hero <name | x,y,w,h> says another
  --probe <x,y[,w,h]>  repeatable: a px, or a rect, from its paint to the palette entry it shows (as shot.mjs --probe)
  --params <q>       the page's URL parameters ("seed=3&level=2"; --extra is the same option); env=<json> patches the light
  --timeout <s>      stop a run that is still busy after s seconds and print where (60; more with --full)

Exit codes: 0 ok · 1 the page threw or has no layers · 2 bad arguments · 137 still busy after --timeout.
`;

/** @typedef {{ name: string, z: number, parallax: [number, number], x: number, y: number, width: number, height: number, albedo: Uint8Array, aux: Uint8Array, mat?: Uint8Array | null }} Layer */
/**
 * @typedef {Object} Scene
 * @property {any} px the page contract @property {number} W @property {number} H @property {any} env the light environment in use, its palette as colours
 * @property {any} depth the depth model or undefined @property {Layer[]} layers far to near @property {any[]} lights this frame's addLight() records, world px
 * @property {(import('../assets/engine/gfx/shade.js').Own | null)[]} [own] the ramps its materials keep to, by material id
 * @property {{ cols: number, rows: number, data: ArrayLike<number>, x: number, y: number, tile: number } | null} [darkMap] what the scene gave r.setDarkMap
 * @property {{ x: number, y: number }} cam @property {() => Promise<void>} stop ends the watchdog
 */

const OWN = fileURLToPath(new URL('../assets/engine', import.meta.url));
/** The files this script stands in for (gfx/) or drives (core/) that a project's engine copy has otherwise than the skill's own. @param {string} engine @returns {string[]} */
export function engineDrift(engine) {
  if (fs.realpathSync(engine) === fs.realpathSync(OWN)) return [];
  const read = (/** @type {string} */ dir, /** @type {string} */ f) => { try { return fs.readFileSync(path.join(dir, f)); } catch { return null; } };
  const files = ['gfx', 'core'].flatMap((d) => fs.readdirSync(path.join(OWN, d), { recursive: true }).map((f) => path.join(d, String(f)))).filter((f) => f.endsWith('.js'));
  return files.filter((f) => !read(engine, f)?.equals(/** @type {Buffer} */ (read(OWN, f))));
}

/** The project's own modules, main.js first, and the folder of the engine they import. @param {string} file @returns {{ files: string[], engine: string | null }} */
export function projectModules(file) {
  /** @type {string[]} */ const files = [];
  /** @type {string | null} */ let engine = null;
  const queue = [path.resolve(file)];
  while (queue.length) {
    const f = /** @type {string} */ (queue.shift());
    if (files.includes(f) || !fs.existsSync(f)) continue;
    files.push(f);
    for (const q of fs.readFileSync(f, 'utf8').matchAll(/(?:\bfrom|\bimport)\s*\(?\s*['"](\.[^'"]+)['"]/g)) {
      const to = path.resolve(path.dirname(f), q[1]);
      const root = [path.dirname(to), path.dirname(path.dirname(to))].find((d) => fs.existsSync(path.join(d, 'pixelcore.js')) && fs.existsSync(path.join(d, 'gfx', 'material.js')));
      if (root) engine ??= root; else queue.push(to);
    }
  }
  return { files, engine };
}

/** What a page's own modules import that a browser does not have ('node:fs', a bare name), and the file that asks for it. What the import map of the
 * index.html beside the page names is there. @param {string} file @returns {{ name: string, by: string }[]} */
export function notInBrowsers(file) {
  let html = '';
  try { html = fs.readFileSync(path.join(path.dirname(path.resolve(file)), 'index.html'), 'utf8'); } catch { /* a module without a page of its own */ }
  const map = /<script\s+type="importmap">([\s\S]*?)<\/script>/.exec(html), known = Object.keys(map ? JSON.parse(map[1]).imports ?? {} : {});
  /** @type {{ name: string, by: string }[]} */ const out = [];
  for (const by of projectModules(file).files) {
    for (const [, name] of fs.readFileSync(by, 'utf8').matchAll(/^\s*(?:import\s*(?:[\w*{][^'"]*?\bfrom\s*)?|export\s*[*{][^'"]*?\bfrom\s*)['"]([^'"]+)['"]/gm)) {
      if (!/^(\.|\/|https?:|data:|blob:)/.test(name) && !known.includes(name)) out.push({ name, by });
    }
  }
  return out;
}

/**
 * Run a page's main module in Node up to its first scene, `first` before it is imported; a watchdog ends a page that hangs.
 * @template T @param {string} file @param {{ params?: string, timeout?: number, cam?: any }} o @param {(engine: string | null) => Promise<T>} first
 * @returns {Promise<{ px: any, engine: string | null, got: T, stop: () => Promise<void> }>}
 */
async function loadPage(file, o, first) {
  if (!fs.existsSync(file)) throw new UsageError(`no such file: ${file}`);
  installDomShim(`?mute=1&paused=1${o.params ? '&' + o.params.replace(/^[?&]/, '') : ''}`);
  const dog = startWatchdog(o.timeout ?? 60);
  /** @type {any} */
  let got = null;
  try {
    const real = fs.realpathSync(file), { engine } = projectModules(real);
    [got] = await Promise.all([first(engine), dog.armed]);
    await import(pathToFileURL(real).href);
    const px = /** @type {any} */ (globalThis).__px;
    if (!px) throw new Error(`${file} made no app (createApp installs window.__px)`);
    for (let i = 0; i < 6000 && !px.ready && !px.app.error; i++) await new Promise((r) => setTimeout(r, 10));
    if (got?.failed || px.app.error) throw px.app.error;
    return { px, engine, got, stop: dog.stop };
  } catch (e) { await dog.stop(); throw got?.failed ?? e; }
}
/** --cam, checked @param {any} px @param {any} cam */
function setCam(px, cam) {
  if (cam === undefined) return;
  const got = px.app.setCam(cam);
  if (!got || typeof got !== 'object') throw new UsageError(`--cam ${typeof cam === 'string' ? cam : JSON.stringify(cam)}: the scene has no camera of that name`);
}

/** @typedef {{ width: number, height: number, data: Uint8Array }} Img */
/**
 * A page under its own renderer on the CPU, at its first scene.
 * @param {string} file @param {{ params?: string, timeout?: number, cam?: any, layers?: string[], full?: boolean }} [o] layers: only these baked
 *   layers, and the movers only when it names 'movers'
 * @returns {Promise<{ px: any, renderer: any, engine: string, frame: (o?: { t?: number, to?: number, step?: number }) => Promise<void>, draw: () => void, view: (name?: string) => Img, stop: () => Promise<void> }>}
 *   frame(): seek to t seconds, or play on to tick `to`, run `step` ticks, draw; the page's renderer has it then · draw(): the
 *   frame again, after a change of the env · view(): that frame, 'final' or any debug view, 'prelut' the colours before the
 *   palette snap · stop() ends the watchdog
 */
export async function drawPage(file, o = {}) {
  const { px, engine, got: soft, stop } = await loadPage(file, o, async (folder) => {
    if (!folder) throw new Error(`${file} imports no engine by a relative path: its renderer cannot be found`);
    return softRenderer(folder, { full: o.full, layers: o.layers });
  });
  try {
    const have = px.layers().map((/** @type {any} */ l) => l.name), lost = (o.layers ?? []).filter((n) => n !== 'movers' && !have.includes(n));
    if (lost.length) throw new UsageError(`--layers: no layer ${lost.join(', ')} (have: ${have.join(' ')}, and movers)`);
    setCam(px, o.cam);
  } catch (e) { await stop(); throw e; }
  let played = 0;
  return {
    px, renderer: soft.renderer, engine: /** @type {string} */ (engine), stop, view: (name) => soft.capture(name), draw: () => soft.draw(),
    async frame({ t, to, step = 0 } = {}) {
      if (to !== undefined) { const n = Math.max(0, to + step - played); px.step(n); played += n; } else { if (t !== undefined) await px.time(t); if (step || t === undefined) px.step(step); }
      soft.draw();
    },
  };
}

/**
 * Run a page's main module headless and hold its first frame (or the frame at o.t).
 * @param {string} file @param {{ params?: string, t?: number, cam?: any, timeout?: number }} [o] @returns {Promise<Scene>}
 */
export async function openScene(file, o = {}) {
  const { px, engine, stop } = await loadPage(file, o, async () => null);
  try { return await holdScene(file, o, px, engine, stop); } catch (e) { await stop(); throw e; }
}

/** @param {string} file @param {{ t?: number, cam?: any }} o @param {any} px @param {string | null} engine @param {() => Promise<void>} stop @returns {Promise<Scene>} */
async function holdScene(file, o, px, engine, stop) {
  // the frame's lights, whole (the page contract's rows leave out soft, aspect and direction); scenes reuse their records
  const r = px.renderer, begin = r.begin;
  /** @type {any[]} */ const lights = [];
  r.begin = (/** @type {any[]} */ ...a) => { lights.length = 0; return begin(...a); };
  r.addLight = (/** @type {any} */ l) => { if (l) lights.push({ ...l, color: l.color ? Array.from(l.color) : [1, 1, 1] }); };
  setCam(px, o.cam);
  if (o.t !== undefined) await px.time(o.t); else px.step(0);
  const layers = /** @type {Layer[]} */ (Array.from(r.layers || [], (/** @type {any} */ l) => ({ ...l, parallax: l.parallax ?? [1, 1] }))).sort((a, b) => b.z - a.z);
  if (!layers.length) throw new Error(`${file} handed no baked layers to the renderer (app.setLayers)`);
  // the project runs its own copy of the engine: its material rows and registered palettes live there
  let env = r.environment || {};
  /** the ramps its materials keep to, by id @type {(import('../assets/engine/gfx/shade.js').Own | null)[]} */ let own = [];
  if (engine) {
    const of = (/** @type {string} */ f) => import(pathToFileURL(path.join(/** @type {string} */ (engine), 'gfx', f)).href);
    const M = await of('material.js'), P = await of('palette.js');
    if (M.MATERIAL_TABLE !== MATERIAL_TABLE) MATERIAL_TABLE.set(M.MATERIAL_TABLE.subarray(0, MATERIAL_TABLE.length));
    own = Array.from({ length: M.materialCount() }, (_, i) => ownOf(M.materialProps(i)));
    const pal = (/** @type {any} */ p) => (typeof p === 'string' ? P.getPalette(p) ?? null : p ?? null);
    env = { ...env, palette: pal(env.palette), paletteB: pal(env.paletteB) };
  }
  const cam = px.app.camera || { x: 0, y: 0 };
  return { px, W: px.app.width, H: px.app.height, env, depth: px.app.opts.rendererOptions?.depth, layers, lights, own, darkMap: r.darkMap?.data ? r.darkMap : null, cam: { x: cam.x, y: cam.y }, stop };
}

const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => (v < lo ? lo : v > hi ? hi : v);

/**
 * The frame: the nearest px of every layer at its own scroll, each in its own light, graded and snapped to the palette.
 * @param {Pick<Scene, 'W' | 'H' | 'env' | 'depth' | 'layers' | 'lights' | 'cam' | 'darkMap' | 'own'>} s @param {{ layers?: string[] }} [o] layers: only these
 * @returns {{ width: number, height: number, data: Uint8Array, model: import('../assets/engine/gfx/shade.js').LightModel, at: (x: number, y: number) => any }}
 *   at(x, y): what a px is made of
 */
export function previewFrame(s, o = {}) {
  const { W, H } = s, N = W * H, far = s.layers.filter((l) => (l.parallax[0] !== 1 || l.parallax[1] !== 1)).sort((a, b) => b.z - a.z)[0];
  const m = lightModel(s.env, { depth: s.depth, width: W, height: H, layers: s.layers }), D = m.D, E = m.E;
  const names = s.layers.map((l) => l.name), use = o.layers ? s.layers.filter((l) => /** @type {string[]} */ (o.layers).includes(l.name)) : s.layers;
  const lost = (o.layers ?? []).filter((n) => !names.includes(n));
  if (lost.length) throw new UsageError(`--layers: no layer ${lost.join(', ')} (have: ${names.join(' ')})`);
  // the nearest px: layer index + 1 (0 = the sky pass), and its place in that layer
  const src = new Uint8Array(N), tex = new Int32Array(N), zb = new Uint8Array(N).fill(255), solid = new Uint8Array(N);
  const place = use.map((l) => ({ l, ox: Math.floor(s.cam.x * l.parallax[0]) - (l.x || 0), oy: Math.floor(s.cam.y * l.parallax[1]) - (l.y || 0) }));
  place.forEach(({ l, ox, oy }, k) => {
    for (let y = Math.max(0, -oy), y1 = Math.min(H, l.height - oy); y < y1; y++) for (let x = Math.max(0, -ox), x1 = Math.min(W, l.width - ox); x < x1; x++) {
      const q = (y + oy) * l.width + x + ox, z = l.aux[q * 4], i = y * W + x;
      if (z && z <= zb[i]) { zb[i] = z; src[i] = k + 1; tex[i] = q; solid[i] = z >= (D.playMin - 0.004) * 255 && z <= (D.playMax + 0.02) * 255 && l.albedo[q * 4 + 3] >= 128 ? l.albedo[q * 4 + 3] : 0; }
    }
  });
  // the scene's camera travel, from its farthest layer (gbuffer.js): what is laid out on the screen is read at a px's home view
  const bg = far && far.z > D.behind ? far : null, sky = bg ? bg.parallax : [1, 1];
  const range = bg ? [Math.max(0, Math.round((bg.width - W) / bg.parallax[0])), Math.max(0, Math.round((bg.height - H) / bg.parallax[1]))] : [0, 0];
  const home = (/** @type {number} */ lp, /** @type {number} */ par, /** @type {0 | 1} */ a) => clamp((lp - (a ? H : W) / 2) / Math.max(par, 1e-3), 0, range[a]);
  // lights in view px; far: px past which one surely adds nothing; a tube stands at its middle
  const grow = E.pt[2] * Math.max(1, E.spark[1], E.pool[1], E.glowL[1]), cx = Math.floor(s.cam.x), cy = Math.floor(s.cam.y);
  const placed = (/** @type {any} */ l, /** @type {number} */ ox, /** @type {number} */ oy) => {
    const x0 = l.x0 ?? l.x, y0 = l.y0 ?? l.y, x1 = l.x1 ?? l.x, y1 = l.y1 ?? l.y, tube = l.kind === 'tube';
    return { ...l, x0, y0, x1, y1, x: (tube ? (x0 + x1) / 2 : l.x) - ox, y: (tube ? (y0 + y1) / 2 : l.y) - oy, far: Math.max((l.radius ?? 64) * grow * Math.max(1, l.aspect ?? 1), lampReach(E, l.radius ?? 64, l.scatter ?? 0, false)) + (tube ? Math.hypot(x1 - x0, y1 - y0) / 2 : 0) };
  };
  const lamps = s.lights.map((l) => placed(l, cx, cy));
  // env.lamps: those of each layer behind the play plane, in its own px
  const own = place.map(({ l }) => (l.z > D.behind ? (s.env?.lamps ?? []).filter((/** @type {any} */ q) => q.plane === l.name).map((/** @type {any} */ q) => placed(q, l.x || 0, l.y || 0)) : []));
  const p = createPx(m), lamp = new Float64Array(3), spec = new Float64Array(3), air = new Float64Array(3), c = new Float64Array(3);
  const beam = new Float64Array(3), beams = lamps.filter((l) => l.scatter > 0);
  p.lamp = lamp; p.spec = spec; p.air = air; p.beam = beam;
  const lutA = E.palette ? getPaletteLUT(E.palette) : null, lutB = lutA && E.opts[1] > 0 && E.paletteB ? getPaletteLUT(E.paletteB) : null;
  const S2L = Float64Array.from({ length: 256 }, (_, v) => hexToLinear(v)[2]);

  /** The share of a lamp dx, dy px off that reaches px (x, y) through the solids `at` knows (the shader's pointVis); `skin`: px of the px's own solid that do not count. @param {(x: number, y: number) => boolean | number} at true, or the occ byte: on a floor a footprint of 128 + h stands h px high @param {number} x @param {number} y @param {number} dx @param {number} dy @param {number} [skin] @param {((t: number) => number) | null} [high] how high the light runs, 0..1 of the way */
  const reach = (at, x, y, dx, dy, skin = 0, high = null) => {
    const d = Math.hypot(dx, dy), [least, soakOwn, soakOther, free] = E.ptOpt, n = clamp(Math.ceil(d / E.ptN[1]), 1, 72), st = d / n;
    let own = 0, other = 0, inside = at(Math.floor(x + 0.5), Math.floor(y + 0.5));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.75) / n, c = at(Math.floor(x + 0.5 + dx * t), Math.floor(y + 0.5 + dy * t)), hit = c && !(high && c !== 255 && +c - 128 <= high(t));
      if (inside) { if (hit) own += st; else inside = false; } else if (hit) other += st;
    }
    return Math.exp(-Math.max(own - skin, 0) / soakOwn) * Math.max(Math.exp(-Math.max(other - free, 0) / soakOther), least);
  };
  /** … to a lamp: to where its light leaves it, not through its own housing */
  const seen = (/** @type {any} */ L, /** @type {any} */ at, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ dx, /** @type {number} */ dy) => {
    const q = lampRay(m, L, dx, dy);
    return q ? reach(at, x, y, q[0], q[1]) : 1;
  };
  // on a floor seen from above the scene's footprints count outside the view and under what is drawn before them too (the shader's standsAt)
  const floor = E.floor[0] > 0.5, feet = floor ? place.filter(({ l }) => l.parallax[0] === 1 && l.parallax[1] === 1 && l.z <= D.behind) : [];
  const stands = (/** @type {number} */ x, /** @type {number} */ y) => {
    let near = 256, occ = 0;
    for (const { l, ox, oy } of feet) {
      const u = x + ox, v = y + oy;
      if (u < 0 || v < 0 || u >= l.width || v >= l.height) continue;
      const q = (v * l.width + u) * 4, z = l.aux[q];
      if (z && z < near) { near = z; occ = l.albedo[q + 3]; }
    }
    return occ >= 128 ? occ : 0;
  };
  const onPlay = (/** @type {number} */ x, /** @type {number} */ y) => Math.max(solid[clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1)], floor ? stands(x, y) : 0);
  // (with sun.farShadow the occluder byte of a background px is baked shade: nothing there stops a lamp)
  const onLayer = place.map(({ l }) => (/** @type {number} */ x, /** @type {number} */ y) => E.far2[0] < 0.5 && l.albedo[(clamp(y, 0, l.height - 1) * l.width + clamp(x, 0, l.width - 1)) * 4 + 3] >= 128);
  // env.rim: which px are an edge that faces the light (the shader's rimLight and rimPlane, without the light that bleeds through)
  const ext = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { l } of place) if (l.parallax[0] === 1 && l.parallax[1] === 1 && l.z <= D.behind) { ext[0] = Math.min(ext[0], l.x || 0); ext[1] = Math.min(ext[1], l.y || 0); ext[2] = Math.max(ext[2], (l.x || 0) + l.width - 1); ext[3] = Math.max(ext[3], (l.y || 0) + l.height - 1); }
  const beyond = (/** @type {number} */ x, /** @type {number} */ y) => x + cx < ext[0] || y + cy < ext[1] || x + cx > ext[2] || y + cy > ext[3];
  const open = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ over) => !beyond(x, y) && zb[clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1)] > over;
  /** One axis of the plane rim: open within w px toward the light, and a mass at least T px deep and T px long. @param {number} x @param {number} y @param {number} sx @param {number} sy @param {number} w @param {number} over */
  const lip = (x, y, sx, sy, w, over) => {
    const T = E.rimP[2];
    let k = 1;
    while (k <= w && !open(x + sx * k, y + sy * k, over)) k++;
    if (k > w) return false;
    for (let j = 1; j <= T - k; j++) if (beyond(x - sx * j, y - sy * j) || open(x - sx * j, y - sy * j, over)) return false;
    for (const d of [0, Math.max(T - k, 0)]) {
      const ox = x - sx * d, oy = y - sy * d, px = Math.abs(sy), py = Math.abs(sx);
      let run = 1;
      for (const e of [1, -1]) for (let j = 1; run < T && !beyond(ox + px * j * e, oy + py * j * e) && !open(ox + px * j * e, oy + py * j * e, over); j++) run++;
      if (run < T) return false;
    }
    return true;
  };
  /** @param {number} x @param {number} y @param {number} z */
  const rimAt = (x, y, z) => {
    if (E.rimCol[3] < 0.5 || z > D.behind || (E.rim[3] < 0.5 && z < D.playMin)) return 0;
    const over = E.rim[3] > 1.5 && z < D.playMin ? D.playMin * 255 : D.behind * 255, [wx, wy] = E.rimP;
    if (E.rimP[2] > 0.5) return (wy !== 0 && lip(x, y, 0, Math.sign(wy), Math.abs(wy), over)) || (wx !== 0 && lip(x, y, Math.sign(wx), 0, Math.abs(wx), over)) ? 1 : 0;
    for (let k = 1; k <= E.rim[2] && !beyond(x, y); k++) if (open(x + E.rim[0] * k, y + E.rim[1] * k, over)) return 1;
    return 0;
  };
  /** Area glow (env.areas) at a layer px of depth byte `depth`, into `air`. @param {number} tx @param {number} ty @param {number[]} par @param {number} depth @param {number} r @param {number} g @param {number} b */
  const areas = (tx, ty, par, depth, r, g, b) => {
    const far = depth / 255, band = depth === 255 ? 4 : far <= D.bgStart ? 0 : far < D.bgSplit1 ? 1 : far < D.bgSplit2 ? 2 : 3;
    for (let i = 0; i < E.areaCount * 4; i += 4) {
      const on = Math.floor(E.areaK[i] / 2);                 // area.on: near byte × 256 + far byte
      if (on > 0 && (depth < on >> 8 || depth > (on & 255))) continue;
      const x = E.area[i], y = E.area[i + 1], w = E.area[i + 2], h = E.area[i + 3], K = E.areaK;
      const dx = tx + 0.5 - (x - clamp(x - W / 2, 0, range[0]) * (1 - par[0])), dy = ty + 0.5 - (y - clamp(y - H / 2, 0, range[1]) * (1 - par[1]));
      let lv = 0;
      if (K[i] % 2 > 0.5) {
        let e = Math.hypot(dx / w, dy / h);
        if (e >= 1.5) continue;
        if (K[i + 2] > 0) { const f = K[i + 3] > 0 ? K[i + 3] : 1 / 9; e *= 1 + K[i + 2] * (valueNoise(tx * f + x * 0.37, ty * f + y * 0.61, 0) - 0.5); }
        lv = e < 0.4 ? E.areaLv[0] : e < 0.72 ? E.areaLv[1] : e < 1 ? E.areaLv[2] : 0;
      } else {
        const ax = Math.abs(dx) / w, up = Math.max(-dy / h, 0);
        if (-dy / h < -0.1 || up >= 1 || ax >= 1) continue;
        lv = ax < 0.4 * Math.max(1 - up / 0.42, 0) ** 0.6 ? E.areaLv[0] : ax < 0.72 * Math.max(1 - up / 0.72, 0) ** 0.6 ? E.areaLv[1] : ax < (1 - up) ** 0.6 ? E.areaLv[2] : 0;
      }
      if (band > 0) lv *= K[i + 1] ** band;
      if (band === 4) lv *= E.areaSky;
      const lands = E.areaCol[i + 3];
      air[0] = Math.max(air[0], E.areaCol[i] * lv * (1 + (Math.min(r * 4, 2) - 1) * lands)); air[1] = Math.max(air[1], E.areaCol[i + 1] * lv * (1 + (Math.min(g * 4, 2) - 1) * lands)); air[2] = Math.max(air[2], E.areaCol[i + 2] * lv * (1 + (Math.min(b * 4, 2) - 1) * lands));
    }
  };
  /** The sky pass's own px, with the composite's flat levels. @param {number} lx @param {number} ly layer px of the farthest plane */
  const skyPx = (lx, ly) => {
    const hx = bg ? home(lx, sky[0], 0) : 0, hy = bg ? home(ly, sky[1], 1) : 0, vx = lx - hx * sky[0] + 0.5, vy = ly - hy * sky[1] + 0.5;
    const gx = vx - (E.skyGlow[0] * W - Math.floor(hx * (E.skyGlowPar || 0))), gy = vy - (E.skyGlow[1] * H - Math.floor(hy * (E.skyGlowParY || 0))), rad = Math.max(1, E.skyGlow[2] * H), n = bg ? E.skyLv[0] : 0;
    let g = clamp(1 - Math.hypot(gx / rad, gy / (n > 0 && E.skyLv[2] > 0 ? Math.max(1, E.skyLv[2] * H) : rad)), 0, 1), step = 0;
    g = g * g * (3 - 2 * g);
    if (n > 0) { step = clamp(Math.floor(g * n + 0.5 + (ditherThreshold(lx, ly) - 0.5) * E.skyLv[1]), 0, n); g = step / n; }
    air.fill(0);
    if (E.areaCount) areas(lx, ly, sky, 255, 0.25, 0.25, 0.25);
    for (let k = 0; k < 3; k++) {
      const base = E.skyTop[k] + (E.skyBottom[k] - E.skyTop[k]) * clamp(vy / H, 0, 1);
      c[k] = (step > 0 && E.skyLv[3] > 0.5 ? E.skyRamp[(step - 1) * 3 + k] : base + E.skyGlowColor[k] * g) * E.light[3] + air[k] + beam[k];
    }
  };

  /** The darkness map at a view px, 0..1, between its tiles as the shader reads it; 1 without a map. @param {number} x @param {number} y */
  const darkAt = (x, y) => {
    const d = s.darkMap;
    if (!d) return 1;
    const u = clamp((x + cx + 0.5 - d.x) / d.tile - 0.5, 0, d.cols - 1), v = clamp((y + cy + 0.5 - d.y) / d.tile - 0.5, 0, d.rows - 1), i = Math.floor(u), j = Math.floor(v), i1 = Math.min(d.cols - 1, i + 1), j1 = Math.min(d.rows - 1, j + 1), f = u - i, g = v - j;
    return ((d.data[j * d.cols + i] * (1 - f) + d.data[j * d.cols + i1] * f) * (1 - g) + (d.data[j1 * d.cols + i] * (1 - f) + d.data[j1 * d.cols + i1] * f) * g) / 255;
  };

  /** The beams in front of a view px behind the play plane, sky included: air at the lamps' own plane. @param {number} x @param {number} y */
  const inAir = (x, y) => {
    for (const L of beams) {
      const dx = L.x - x - 0.5, dy = L.y - y - 0.5;
      if (Math.abs(dx) <= L.far && Math.abs(dy) <= L.far) addLamp(m, p, L, dx, dy, seen(L, onPlay, x, y, dx, dy));
    }
  };

  /** One px → the linear colour in `c`; returns how the grade treats it (shadePx). @param {number} x @param {number} y */
  const shade = (x, y) => {
    const i = y * W + x, k = src[i];
    beam.fill(0);
    if (!k) { p.zb = 255; p.thr = 0.5; p.own = null; inAir(x, y); skyPx(x + Math.floor(s.cam.x * (bg ? sky[0] : 0)), y + Math.floor(s.cam.y * (bg ? sky[1] : 0))); return 0; }
    const { l } = place[k - 1], q = tex[i], tx = q % l.width, ty = (q / l.width) | 0, z = zb[i] / 255, a = l.albedo;
    const r = S2L[a[q * 4]], g = S2L[a[q * 4 + 1]], b = S2L[a[q * 4 + 2]];
    readPx(p, l, q);
    p.own = l.mat && s.own ? s.own[l.mat[q * 2]] ?? null : null;
    p.thr = E.light[2] > 0.5 ? ditherThreshold(tx, ty) : 0.5; p.rim = rimAt(x, y, z); p.dark = darkAt(x, y);
    if (E.sunAt[2] > 0.5 && z > D.behind) { p.hx = tx - home(tx, l.parallax[0], 0) * l.parallax[0]; p.hy = ty - home(ty, l.parallax[1], 1) * l.parallax[1]; }
    if (E.fog[2] !== 0 && z > D.behind) p.y = ty + home(ty, l.parallax[1], 1) * (1 - l.parallax[1]);
    lamp.fill(0); spec.fill(0); air.fill(0);
    if (E.areaCount && z >= D.airZ) areas(tx, ty, l.parallax, zb[i], zb[i] === 255 ? 0.25 : r, zb[i] === 255 ? 0.25 : g, zb[i] === 255 ? 0.25 : b);
    // the lamps: of the play plane in view px, their falloff bent by a noise of world px; those of a layer behind it all in its own px
    const back = z > D.behind, px = back ? tx : x, py = back ? ty : y;
    let wob = NaN;
    for (const L of back ? own[k - 1] : lamps) {
      const dx = L.x - px - 0.5, dy = L.y - py - 0.5, R = L.far;
      if (dx > R || dx < -R || dy > R || dy < -R) continue;
      if (wob !== wob) { const wx = (back ? tx : x + cx) * E.ptW[3], wy = (back ? ty : y + cy) * E.ptW[3]; wob = 0.62 * valueNoise(wx, wy, 0) + 0.38 * valueNoise(wx * 2.3 + 31.7, wy * 2.3 + 31.7, 0) - 0.5; }
      if (back || !floor) { addLamp(m, p, L, dx, dy, seen(L, back ? onLayer[k - 1] : onPlay, px, py, dx, dy), wob); continue; }
      const f = footOf(m, p), gx = dx - f.x, gy = dy - f.y + Math.max(0, L.lift ?? 0);
      addLamp(m, p, L, dx, dy, reach(onPlay, px + f.x, py + f.y, gx, gy, 3, (/** @type {number} */ t) => rayHeight(m, p, L, gx, gy, t)), wob);
    }
    if (back) inAir(x, y);
    return shadePx(m, p, r, g, b, c);
  };

  const data = new Uint8Array(N * 4);
  /** @param {any} lut @param {number} hex @param {number} thr @param {number} width */
  const snap = (lut, hex, thr, width) => {
    const n = lut.size, u = (/** @type {number} */ v) => Math.min(n - 1, ((v * n) / 255) | 0), e = (u(hex >> 16) + n * (u((hex >> 8) & 255) + n * u(hex & 255))) * 4;
    return width > 0 && Math.max(0, 0.5 - (0.5 - lut.data[e + 2] / 510) / width) > thr ? lut.data[e + 1] : lut.data[e];
  };
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const flag = shade(x, y), hex = gradeColor(c, flag === 2 ? m.fixed : m.grade), o4 = i * 4;
    data[o4 + 3] = 255;
    const held = p.own ? ownStep(m, p, c) : null, plain = held ? held.hex : hex;
    if (!lutA || held) { data[o4] = plain >> 16; data[o4 + 1] = (plain >> 8) & 255; data[o4 + 2] = plain & 255; continue; }
    const width = flag > 0 ? 0 : zb[i] > D.behind * 255 ? E.post[1] : E.grade[3];
    let thr = 0;
    if (width > 0) { const k = src[i], w = k ? place[k - 1].l.width : 1; thr = k ? ditherThreshold(tex[i] % w, (tex[i] / w) | 0) : ditherThreshold(x + Math.floor(s.cam.x * sky[0]), y + Math.floor(s.cam.y * sky[1])); }
    const e = snap(lutA, hex, thr, width) * 4, f = lutB ? snap(lutB, hex, thr, width) * 4 : 0, mix = lutB ? E.opts[1] : 0;
    for (let k = 0; k < 3; k++) data[o4 + k] = lutB ? Math.round(lutA.palette[e + k] + (lutB.palette[f + k] - lutA.palette[e + k]) * mix) : lutA.palette[e + k];
  }

  return {
    width: W, height: H, data, model: m,
    at(x, y) {
      const i = y * W + x, k = src[i], q = tex[i] * 4, l = k ? place[k - 1].l : null, dark = [0, 0, 0];
      const albedo = l ? (l.albedo[q] << 16) | (l.albedo[q + 1] << 8) | l.albedo[q + 2] : null;
      const tone = shade(x, y) === 2 ? m.fixed : m.grade, shown = gradeColor(c, tone), lit = Array.from(c);
      if (l) { shadePx(m, p, 0, 0, 0, c); dark.splice(0, 3, ...c); }        // what lies over the px whatever its paint: haze, air, toe
      return { layer: l ? l.name : 'sky', z: zb[i] / 255, albedo, normal: l ? [p.nx, p.ny] : [0, 0], light: albedo !== null ? hexToLinear(albedo).map((v, n) => (v > 0 ? (lit[n] - dark[n]) / v : 0)) : null,
        lamp: Array.from(lamp), floor: gradeColor(dark, tone), shown, final: (data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2] };
    },
  };
}

/** "x,y,w,h" of the view → whole numbers, "x,y" as one px where `one` allows it @param {any} v @param {string} name @param {boolean} [one] @returns {[number, number, number, number]} */
function rectOf(v, name, one) {
  const q = String(v).split(',').map(Number);
  if (one && q.length === 2) q.push(1, 1);
  if (q.length !== 4 || !q.every(Number.isFinite) || !(q[2] >= 1 && q[3] >= 1)) throw new UsageError(`--${name} expects ${one ? 'x,y or ' : ''}x,y,w,h in px of the view, got "${v}"`);
  return /** @type {[number, number, number, number]} */ (q.map(Math.floor));
}

/** Pictures of one size in rows, each under its label. @param {Img[]} cells @param {string[]} labels @param {number} cols @returns {Img} */
function sheet(cells, labels, cols) {
  const { width: w, height: h } = cells[0], gap = 6, bar = FONT_H + 5, out = createImage(cols * (w + gap) + gap, Math.ceil(cells.length / cols) * (h + bar + gap) + gap, [24, 24, 28, 255]);
  cells.forEach((c, i) => { const x = gap + (i % cols) * (w + gap), y = gap + Math.floor(i / cols) * (h + bar + gap); drawText(out, x + 1, y + 1, labels[i], [230, 230, 230, 255]); blit(out, c, x, y + bar); });
  return out;
}

/** What a probe needs beside the views: the page's palette, materials, layers and camera (as shot.mjs asks a page for them). @param {Awaited<ReturnType<typeof drawPage>>} page */
async function probeInfo({ px, renderer: r, engine }) {
  const of = (/** @type {string} */ f) => import(pathToFileURL(path.join(engine, 'gfx', f)).href), P = await of('palette.js'), M = await of('material.js');
  const e = r.environment, name = typeof e.palette === 'string' ? e.palette : null, colors = name ? P.getPalette(name) : e.palette, f = e.frame, cam = px.app.camera;
  return { palette: e.palette ? { name, colors: colors ? Array.from(colors, Number) : null } : null, mix: e.paletteB ? Number(e.paletteMix) || 0 : 0, frameZ: !f ? 0 : f.length >= 3 || !Number.isFinite(f.z) ? r.depth.frameZ : f.z,
    cam: { x: cam.x, y: cam.y }, layers: px.layers(), materials: M.materialProps ? Array.from({ length: M.materialCount() }, (_, i) => M.materialProps(i)) : null, sun: sunInfo(e.sun) };
}

/** plan.json beside the page, or null (none, or not JSON) @param {string} text */
function planOf(text) { try { return JSON.parse(text); } catch { return null; } }

async function main() {
  const { pos, opt } = parseArgs(process.argv.slice(2), { bools: ['unsnapped', 'full', 'squint'], multi: ['probe'], known: ['hero', 'out', 't', 'at', 'step', 'cols', 'crop', 'scale', 'view', 'cam', 'layers', 'params', 'extra', 'timeout', 'input'] });
  if (opt.help) { console.log(HELP); return 0; }
  if (!pos[0]) throw new UsageError('missing <main.js>');
  if (opt.hero !== undefined && !opt.squint) throw new UsageError('--hero names the hero of --squint: give both');
  if (!opt.out && !opt.probe.length && !opt.squint) throw new UsageError('--out <png>, --probe <x,y> or --squint is required');
  if (opt.squint && (opt.view || opt.unsnapped || opt.crop !== undefined)) throw new UsageError('--squint looks at the whole finished frame: leave out --view, --unsnapped and --crop');
  if (opt.t !== undefined && opt.at !== undefined) throw new UsageError('--t is one moment, --at several: give one of them');
  if (opt.view && opt.unsnapped) throw new UsageError('--unsnapped is a view of its own: leave out --view');
  const shown = opt.view ? String(opt.view).split(',').map((v) => v.trim()).filter(Boolean) : [opt.unsnapped ? 'prelut' : 'final'], many = shown.length;
  if (!many) throw new UsageError(`--view "${opt.view}" names no view`);
  if (opt.out) checkOutputs([['--out', opt.out, '.png']], [...pageFiles(pos[0]), opt.input]);
  if (opt.view) {
    const { DEBUG_VIEW_NAMES } = await import('../assets/engine/gfx/renderer.js'), odd = shown.filter((v) => !DEBUG_VIEW_NAMES.includes(v));
    if (odd.length) throw new UsageError(`--view ${odd.join(', ')}: no such view. There are ${DEBUG_VIEW_NAMES.join(', ')}`);
  }
  const times = opt.at !== undefined ? String(opt.at).split(',').map((v) => num(v.trim(), 'at')) : [opt.t === undefined ? undefined : num(opt.t, 't')];
  const step = Math.max(0, Math.round(num(opt.step, 'step', 0))), scale = Math.max(1, Math.round(num(opt.scale, 'scale', 1))), at = opt.probe.map((/** @type {string} */ v) => rectOf(v, 'probe', true)), cut = opt.crop === undefined ? null : rectOf(opt.crop, 'crop');
  const says = opt.full ? FULL : APPROX, steps = opt.input ? (await import('./lib/px.mjs')).loadTimeline(String(opt.input)) : null;
  const page = await drawPage(pos[0], { params: String(opt.params || opt.extra || ''), timeout: num(opt.timeout, 'timeout', opt.full ? 60 + 40 * times.length : 60), full: !!opt.full,
    layers: opt.layers ? String(opt.layers).split(',').map((n) => n.trim()).filter(Boolean) : undefined, cam: opt.cam === undefined ? undefined : /^[-\d.]+\s*,\s*[-\d.]+$/.test(opt.cam) ? parseXY(opt.cam) : String(opt.cam) });
  try {
    if (steps) {
      if (!page.px.input || typeof page.px.input.timeline !== 'function') throw new UsageError('--input: the page has no input to play (createApp with input: { preset })');
      page.px.input.timeline(steps);
    }
    const { px, renderer: r } = page, W = px.app.width, H = px.app.height, loaded = performance.now(), outside = (/** @type {number[]} */ [x, y, w, h]) => x < 0 || y < 0 || x + w > W || y + h > H;
    for (const q of at) if (outside(q)) throw new UsageError(`--probe ${q.slice(0, q[2] * q[3] > 1 ? 4 : 2).join(',')} is outside the ${W}x${H} view`);
    if (cut && outside(cut)) throw new UsageError(`--crop ${cut.join(',')} is outside the ${W}x${H} view`);
    const label = (/** @type {number | undefined} */ t) => `${t === undefined ? 'first frame' : `t ${t} s${steps ? ' of play' : ''}`}${step ? ` + ${step} ticks` : ''}`;
    /** @type {Img[]} */ const cells = [];
    const beside = (/** @type {string} */ f) => { try { return fs.readFileSync(path.join(path.dirname(path.resolve(pos[0])), f), 'utf8'); } catch { return ''; } };
    const plan = opt.squint ? planOf(beside('plan.json')) : null, decisions = opt.squint ? beside('DECISIONS.md') || undefined : undefined;
    console.log(says);
    const old = engineDrift(page.engine);
    if (old.length) console.log(`preview: the page runs an engine copy that is not this skill's: ${old.slice(0, 3).join(', ')}${old.length > 3 ? ` and ${old.length - 3} more` : ''} differ. What preview expects to be newer there, a lamp or a layer, is missing below without a word. Refresh the copy (cp -R "${OWN}/." "${page.engine}/") or look in Chrome (shot.mjs).`);
    const odd = notInBrowsers(pos[0]);
    if (odd.length) console.log(`preview: NO BROWSER CAN OPEN THIS PAGE: ${path.relative(process.cwd(), odd[0].by) || odd[0].by} imports ${[...new Set(odd.map((o) => o.name))].slice(0, 4).join(', ')}. It is drawn here because preview runs in Node. Move what the page needs into a file without that import, or work it out beforehand and load the result.`);
    // (in the order of time: a scene that is simulated runs on from the moment before)
    for (const i of times.map((_, k) => k).sort((a, b) => (times[a] ?? 0) - (times[b] ?? 0))) {
      const t0 = performance.now();
      await page.frame(steps ? { to: Math.round((times[i] ?? 0) * 60), step } : { t: times[i], step });
      if (!px.app.layers.length && !r.stats.instances) throw new Error(`${pos[0]} drew nothing: no baked layers (app.setLayers), no batch, no fx, no UI`);
      const sq = opt.squint ? squintOf({ frame: page.view('final'), depth: page.view('depth'), layers: px.layers(), boxes: px.boxes(), plan, decisions, given: opt.hero === undefined ? null : String(opt.hero), cam: px.app.camera }) : null;
      if (opt.out && sq) { const img = squintSheet(page.view('final'), sq.S); cells[i * many] = scale > 1 ? resizeNearest(img, img.width * scale, img.height * scale) : img; } else if (opt.out) shown.forEach((v, j) => { const img = page.view(v), part = cut ? crop(img, ...cut) : img; cells[i * many + j] = scale > 1 ? resizeNearest(part, part.width * scale, part.height * scale) : part; });
      const cam = px.app.camera, live = r.scrollClasses.filter((/** @type {any} */ l) => l.live).length;
      console.log(`${label(times[i])}: camera ${Math.floor(cam.x)},${Math.floor(cam.y)} · ${r.stats.batchInstances} shapes, ${r.stats.fxInstances} fx marks, ${r.stats.uiInstances ? `${r.stats.uiInstances} UI marks, ` : ''}${live} live layers, ${r.stats.lights} lights · ${Math.round(performance.now() - t0)} ms`);
      if (sq) for (const l of sq.lines) console.log(l);
      if (!at.length) continue;
      const views = Object.fromEntries(PROBE_VIEWS.map((v) => [v, page.view(v)])), F = probeFrame(views, await probeInfo(page));
      F.shade = await shadeViews(at, F.info.sun, { patch: (env) => { px.set({ env }); page.draw(); }, view: () => page.view('shadow') });
      for (const q of at) for (const l of probeLines(F, probeAt(F, q))) console.log(l);
    }
    if (opt.out) {
      const w = cells[0].width, cols = Math.max(1, Math.min(cells.length, Math.round(num(opt.cols, 'cols', times.length > 1 && many > 1 ? many : Math.floor(1914 / (w + 6)) || 1)))), names = times.flatMap((t) => shown.map((v) => (many > 1 ? `${v}${times.length > 1 ? `, ${label(t)}` : ''}` : label(t))));
      const out = cells.length > 1 ? sheet(cells, names, cols) : cells[0];
      fs.mkdirSync(path.dirname(path.resolve(opt.out)), { recursive: true });
      fs.writeFileSync(opt.out, encodePNG(out, { text: { Software: 'pixelcore preview.mjs', Comment: says } }));
      console.log(`preview: ${opt.out} (${out.width}x${out.height}; ready after ${Math.round(loaded)} ms, done after ${Math.round(performance.now())} ms)`);
    }
  } finally { await page.stop(); }
  return 0;
}

if (isMain(import.meta.url)) runMain(path.basename(fileURLToPath(import.meta.url), '.mjs'), main);
