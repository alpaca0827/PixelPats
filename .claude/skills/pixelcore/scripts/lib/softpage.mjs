// @ts-check
// A page in Node with its OWN renderer, drawing on the CPU (lib/softgl.mjs): the light, the Batch, the fx, live layers and the
// UI are the engine's shaders and passes, not a second copy of them, so whatever a scene or a new kit draws is in the picture.
//
//   const soft = await softRenderer(engineFolder, { full: false });   before the page's main module is imported
//   … import main.js, wait for __px.ready …
//   soft.draw()                       the frame the app rendered last, drawn
//   soft.capture('final')             { width, height, data: RGBA }: any debug view of the renderer
//
// full: the top quality tier in two passes, light that has bounced off what the first one lit. (A capture in the browser takes
// eight; on a dozen pages the third to the eighth moved less than 0.2 % of the px.) Without it a frame is one pass at the middle
// tier, its bounce light from probes 4 px apart, and two things that are worked out once for a whole scene are cut to what this
// view needs: the light shafts of a scene that scrolls are those of this camera (not the mean over up to 96), and light from the
// sky does not follow edited tiles.
//
// The page runs under createApp()'s stand-in renderer (app/headless.js), as in node-run.mjs. When createApp hands out window.__px,
// before the first scene is entered, the stand-in is given the members of a real renderer. Its end() draws nothing: a run of ten
// seconds costs what the scene costs, and only the frames asked for are drawn.

import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createSoftGL, Texture } from './softgl.mjs';

/**
 * failed: why the page got no renderer (createApp says nothing about an error met while it sets __px)
 * @typedef {{ gl: any, renderer: any, app: any, failed: any, draw: () => void, capture: (view?: string) => { width: number, height: number, data: Uint8Array } }} SoftPage
 */

/**
 * @param {string} engine folder of the engine the page imports
 * @param {{ full?: boolean, layers?: string[] | null }} [o] layers: only these baked layers, and no movers unless it names 'movers'
 * @returns {Promise<SoftPage>} its renderer and app are there once the page has made its app
 */
export async function softRenderer(engine, o = {}) {
  const from = (/** @type {string} */ f) => import(pathToFileURL(path.join(engine, 'gfx', f)).href), lib = await from('renderer.js'), g = /** @type {any} */ (globalThis);
  const less = o.full ? null : (await from('passes/gi.js')).GI_TIERS.med;
  g.WebGLTexture ??= Texture;                                                    // (the renderer asks whether a pass gave it one)
  /** @type {SoftPage} */
  const soft = {
    gl: null, renderer: null, app: null, failed: null,
    draw() { soft.renderer.settle(o.full ? 2 : 1); },
    capture(view = 'final') { return soft.renderer.capture(view); },
  };
  let px = g.__px;
  Object.defineProperty(g, '__px', { configurable: true, enumerable: true, get: () => px, set(v) { px = v; if (v && v.app && !soft.app) { try { dress(soft, v.app, lib, o, less); } catch (e) { soft.failed ??= e; } } } });
  return soft;
}

/** What the stand-in keeps: createApp has put its own round the first two; the rest is what a page waits for, and nothing is drawn until it is asked for. */
const OWN = new Set(['setEnvironment', 'environment', 'lightPending', 'skyPending', 'layersPending', 'finishLight', 'finishSky']);

/** Give the app's stand-in renderer the members of a real one. @param {SoftPage} soft @param {any} app @param {any} lib gfx/renderer.js @param {{ full?: boolean, layers?: string[] | null }} o @param {any} med the engine's middle GI tier, for a quick frame */
function dress(soft, app, lib, o, med) {
  const stand = app.renderer, W = app.width, H = app.height;
  let scrolls = false;
  if (!stand || !stand.headless) throw new Error('the page made a renderer of its own: createApp() has to make it (leave out opts.renderer)');
  const gl = soft.gl = createSoftGL({ width: 1, height: 1 });                    // (nothing is presented: the frame is read before that)
  const canvas = { width: 1, height: 1, clientWidth: 1, clientHeight: 1, style: {}, getContext: () => gl, addEventListener() {}, removeEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 1, height: 1 }) };
  if (!o.full) {
    const wrap = (/** @type {string} */ slot, /** @type {(pass: any) => any} */ f) => { const make = lib.getLightPass(slot); lib.registerLightPass(slot, (/** @type {any[]} */ ...a) => f(make(...a))); };
    wrap('shafts', (p) => { const can = p.canFreeze; return Object.defineProperty(p, 'canFreeze', { get: () => can && !scrolls }); });   // (a pass that cannot freeze its light runs for the frame's own camera)
    // (nearer to the page at its top tier than the middle tier's own probes, 2 px apart with four rays each, and half the work)
    if (med.sub) wrap('gi', (p) => { p.debug.defineTier('med', { sub: { ...med.sub, s0: 2, n: 4 } }); return p; });
  }
  const real = soft.renderer = lib.createRenderer(canvas, { ...(app.opts.rendererOptions ?? {}), width: W, height: H, quality: o.full ? 'high' : 'med', ...(app.params.nopasses ? { nopasses: app.params.nopasses } : null) });
  soft.app = app;
  const only = o.layers ? new Set(o.layers) : null;
  for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(real))) {
    if (OWN.has(k)) continue;
    let own = typeof d.value === 'function' ? d.value.bind(real) : null;
    // (what is made from the stand-in, Object.create(r), keeps a method of its own to itself, as it would over a real renderer)
    Object.defineProperty(stand, k, { configurable: true, enumerable: true, get: () => own ?? real[k], set(v) { if (this !== stand) Object.defineProperty(this, k, { value: v, writable: true, enumerable: true, configurable: true }); else { own = null; real[k] = v; } } });
  }
  Object.defineProperty(stand, 'env', { configurable: true, get: () => real.environment, set: (v) => real.setEnvironment(v) });
  Object.defineProperty(stand, 'environment', { configurable: true, get: () => real.environment });
  stand.end = () => {};
  if (app.params.noair) real.fx.skipAir = true;
  if (app.params.looseramps) real.fx.ramps.loose = true;
  if (app.params.view) real.debugView = app.params.view;
  const { setLayers } = real;
  stand.setLayers = (/** @type {any[]} */ list, /** @type {any} */ opt) => {
    const use = only ? list.filter((l) => only.has(l.name)) : list;
    scrolls = use.some((l) => { const [x, y] = typeof l.parallax === 'number' ? [l.parallax, l.parallax] : l.parallax ?? [1, 1]; return (x !== 1 || y !== 1) && (l.width > W || l.height > H); });
    setLayers.call(real, use, opt);
  };
  if (only && !only.has('movers')) { stand.addLiveLayer = (/** @type {string} */ name) => ({ name, touch() {}, remove() {}, live: true }); stand.end = () => { real.batch.clear(); real.fx.clear(); }; }
}
