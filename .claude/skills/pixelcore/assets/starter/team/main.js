// @ts-check
// One loop, film or still from several builders (`new-project --team`). Each builder owns ONE folder, scene/<name>/. This
// page and scene/shared.js belong to the lead: a builder who needs a change in them asks for it. What the scene decides
// (its length, whether it loops, its size, the camera) is in shared.js: this file is written again when a builder joins.
//
//   ?solo=<name>     that module alone (its paint, its movers, its kits) under EVERY module's lamps
//   ?hide=<a,b>      leave modules out, lamps too
//   ?strict=<name>   only that module's failure is a console error, another's is a warning (?solo does this by itself);
//                    without either every failure is an error
//
// A MODULE is scene/<name>/index.js with `export default { … }`. Every member is optional; t is scene time, 0 ≤ t < T (a
// film starts over at T: a cut). Places are px of the scene; the camera shows SIZE through a view of W x H.
//   bake(ctx)          once: paint into ctx.layers.<far | mid | surface | fore> ('surface' is the play plane)
//   kits(life, baked)  once, after the bake: life.add(createThreads(…)); baked.buffers.<layer> is the painted layer
//   update(t)          every tick, before the kits: what a kit is told by hand (part.turnTo), and stitch.seek(t) for a
//                      simulation in the loop (core/stitch.js; add and bake() it in kits)
//   draw(r, t)         every frame: r.batch and r.fx, both on their default style. A pure function of t, whole px,
//                      nothing allocated
//   lights(r, t)       every frame: r.addLight. A lamp goes here or in a kit, never in draw: ?solo keeps lights on
//   boxes(t)           [{ name, kind: 'figure' | 'prop' | 'light', x, y, w, h }]: what moves, for shot and record
//   inspect()          plain data, shown as __px.state().<name>
// A module that throws, or a kit of its, is named in the console and switched off, kits and all: a broken file costs its
// own part, not the page.
//
// YOUR LOOK (S = the skill's folder; --t = seconds):
//   node $S/scripts/preview.mjs main.js --out shots/<name>/quick.png --t 2 --params solo=<name>   paint, movers, light; no browser
//   node $S/scripts/shot.mjs index.html --out shots/<name>/solo.png --t 2 --strict --extra solo=<name>   the page as it ships
import { createApp, STEP, bakeScene, createLife, readParam } from './engine/pixelcore.js';
import * as SHARED from './scene/shared.js';

const { T, LOOP, SEED, W, H, SIZE, STACK, ENV, WIND, camera } = SHARED, STILL = /** @type {any} */ (SHARED).STILL === true;   // (a shared.js that says nothing of it: no still)

/** the modules, back to front: the order they bake and draw in (literal imports, so build-single.mjs can inline them) */
const MODULES = /** @type {[string, () => Promise<any>][]} */ ([
  ['__NAME__', () => import('./scene/__NAME__/index.js')],  // px:module
]);
const TICKS = Math.round(T / STEP);
const list = (/** @type {string} */ key) => String(readParam(location.search, key, '')).split(',').filter(Boolean);
const solo = list('solo'), hide = list('hide'), strict = list('strict');
for (const name of [...solo, ...hide, ...strict]) if (!MODULES.some((m) => m[0] === name)) console.error(`no module "${name}": ${MODULES.map((m) => m[0]).join(', ')}`);

/** @typedef {{ name: string, shown: boolean, off: boolean, kits: any[], m: Record<string, any> }} Module   shown: false for the others under ?solo */
/** @type {string[]} */ const failed = [];
/** switch a module off and say whose it is @param {Module} mod @param {string} where @param {any} e */
function fail(mod, where, e) {
  mod.m = {};
  if (mod.off) return;
  mod.off = true;
  failed.push(mod.name);
  const mine = [...solo, ...strict];
  (mine.length && !mine.includes(mod.name) ? console.warn : console.error)(`[${mod.name}] failed in ${where} and is switched off: ${e?.stack ?? e}`);
}
/** call one member of a module, if it has it @param {Module} mod @param {string} member @param {any} [a] @param {any} [b] */
function call(mod, member, a, b) {
  if (!mod.m[member]) return undefined;
  const was = now;
  now = mod;
  try { return mod.m[member](a, b); } catch (e) { return fail(mod, member, e); } finally { now = was; }
}
/** whose turn it is: a kit added now is its @type {Module | null} */ let now = null;
/** a kit that throws costs its module: what the manager calls of it is guarded; a module that is off still clears up @param {any} kit @param {Module} mod */
function guard(kit, mod) {
  mod.kits.push(kit);
  for (const f of ['update', 'tick', 'sleep', 'bump', 'hear', 'heard', 'sync', 'draw', 'drawFx', 'lights', 'reset', 'detach']) {
    const own = kit[f];
    if (typeof own !== 'function') continue;
    kit[f] = (/** @type {any} */ a, /** @type {any} */ b, /** @type {any} */ c, /** @type {any} */ d) => { if (mod.off && f !== 'sleep' && f !== 'detach') return 0; try { return own.call(kit, a, b, c, d); } catch (e) { fail(mod, `${f} of a kit`, e); return 0; } };
    kit[f].toString = () => String(own);                       // (by its source a round tells a kit of the engine from the page's own)
  }
}

/** @type {Module[]} */ const mods = [];
for (const [name, load] of MODULES) {
  if (hide.includes(name)) continue;
  const mod = { name, shown: !solo.length || solo.includes(name), off: false, kits: [], m: {} };
  mods.push(mod);
  try {
    const m = (await load()).default;
    if (!m) throw new Error('no default export');
    mod.m = m;
  } catch (e) { fail(mod, 'import', e); }
}

/** @param {any} app */
const scene = (app) => {
  /** @type {any} */ let life;
  let tick = 0;
  const cam = { x: 0, y: 0 };
  /** the kits of a module that failed go */
  const sweep = () => { for (const mod of mods) if (mod.off) while (mod.kits.length) life.remove(mod.kits.pop()); };
  /** one tick; dt 0 poses the scene where it stands @param {number} dt */
  const step = (dt) => {
    if (dt > 0) tick = (tick + 1) % TICKS;
    if (dt > 0 && !tick && !LOOP) { life.reset(); dt = 0; }   // a film starts over
    const t = tick * STEP, at = camera(t);
    cam.x = at[0]; cam.y = at[1];
    for (const mod of mods) call(mod, 'update', t);
    life.update(dt, cam);
    sweep();
  };
  return {
    camera: cam,
    enter() {
      const bake = (/** @type {Module[]} */ on, /** @type {any[]} */ first = []) => bakeScene({ layers: STACK.layers, view: [W, H], size: SIZE, seed: SEED,
        stages: [...first, ...on.map((mod) => ({ name: mod.name, paint: (/** @type {any} */ ctx) => { call(mod, 'bake', ctx); } }))] });
      const shown = mods.filter((mod) => mod.shown), page = bake(shown);
      // ?solo: the others paint on a copy that never reaches the screen, so their kits run and their lamps shine as ever
      const rest = shown.length < mods.length ? bake(mods.filter((mod) => !mod.shown), [{ name: '', paint: (/** @type {any} */ { layers: L }) => { for (const k in L) L[k].blit(page.buffers[k], 0, 0); } }]) : page;
      app.renderer.setEnvironment(ENV);
      app.renderer.preloadPalette(ENV.palette);
      app.setLayers(page);
      life = createLife({ wind: WIND, events: app.events, view: [W, H], seed: SEED, loop: LOOP ? T : 0, layers: STACK });
      const add = life.add;
      life.add = (/** @type {any} */ kit, /** @type {any} */ at) => {
        // before the manager has it: one that throws as it is added is its builder's already
        if (now && typeof kit?.update === 'function' && !life.kits.includes(kit) && !mods.some((mod) => mod.kits.includes(kit))) {
          guard(kit, now);
          if (!now.shown) kit.draw = kit.drawFx = undefined;
        }
        return add(kit, at);
      };
      for (const mod of mods) call(mod, 'kits', life, mod.shown ? page : rest);
      step(0);
    },
    update() { if (STILL) sweep(); else step(STEP); },
    /** pose at scene time t: on from here when t lies ahead, else from 0 @param {number} t */
    time(t) {
      const n = STILL ? 0 : Math.round(t / STEP) % TICKS;
      if (n < tick) { life.reset(); tick = 0; }
      while (tick < n) step(STEP);
      step(0);
    },
    /** @param {any} r */
    render(r) {
      const t = tick * STEP;
      life.draw(r.batch, 0, r.camera);
      for (const mod of mods) {
        // every module starts on the default style: what another left set cannot reach it
        r.batch.resetStyle(); r.fx.resetStyle();
        if (mod.shown) call(mod, 'draw', r, t);
        call(mod, 'lights', r, t);
      }
      r.batch.resetStyle(); r.fx.resetStyle();
      life.draw(r.batch, 1);
      life.drawFx(r.fx);
      life.lights(r);
      life.areas(ENV);
    },
    inspect() {
      /** @type {Record<string, any>} */ const out = { loop: LOOP && !STILL ? T : 0, modules: mods.map((mod) => mod.name), failed, warnings: [...STACK.warnings, ...life.warnings], life: { ...life.stats } };
      for (const mod of mods) out[mod.name] = call(mod, 'inspect') ?? out[mod.name];   // (a module may be called `life`)
      return out;
    },
    boxes: () => mods.flatMap((mod) => (mod.shown && call(mod, 'boxes', tick * STEP)) || []),
    life: () => life.stats,
  };
};

const app = await createApp({ canvas: /** @type {HTMLCanvasElement} */ (document.getElementById('view')), width: W, height: H,
  seed: SEED, rendererOptions: { depth: STACK.depth }, scenes: { main: scene }, initial: 'main' });
const dbg = /** @type {any} */ (globalThis).__px;
if (dbg) dbg.life = () => /** @type {any} */ (app.scene).life();   // round.mjs reads the life counts here
app.start();
