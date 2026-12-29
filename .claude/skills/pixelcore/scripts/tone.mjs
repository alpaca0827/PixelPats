#!/usr/bin/env node
// @ts-check
// tone — colours for a page's own light: which one to PAINT so that a colour off a picture SHOWS (--want), a palette fitted
// to the light that is there (fit), and which paints the palette snap turns into another hue (report). See --help.
// The light model and its inverse are engine/gfx/shade.js. A page runs in Node through preview.mjs (openScene, drawPage), or
// in Chrome through lib/px.mjs. The fit itself is lib/quant.mjs (fitFrames, smoothGradients).

import fs from 'node:fs';
import path from 'node:path';
import * as nodeModule from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { checkOutputs, pageFiles, parseArgs, num, runMain, UsageError, isMain } from './lib/cli.mjs';
import { drawPage, openScene, projectModules } from './preview.mjs';
import { probeInfoExpr } from './shot.mjs';
import { makeSheet, SHEET_MARK } from './refkit.mjs';
import { captureImage, ensureDirFor, H, openPx, pageParams, withParams } from './lib/px.mjs';
import { loadImage, rgbToOklab, saveImage } from './lib/image.mjs';
import { paletteSheet, startPalettes } from './lib/hues.mjs';
import { snapMoves } from './lib/measure.mjs';
import { unlitMask } from './look.mjs';
import { FIT_LIMITS, PATCH, fitFrames, hueRamps, smoothGradients, snapError, worstPatch } from './lib/quant.mjs';
import { albedoFor, giFromView, lightModel, rampShown, shownRange } from '../assets/engine/gfx/shade.js';
import { SKY_SNAP_Z } from '../assets/engine/gfx/depth.js';
import { getPaletteLUT, hexToOklab } from '../assets/engine/gfx/palette.js';

const HELP = `tone — colours for a page's own light

  node scripts/tone.mjs <main.js> --want '#a06040@far,front' [--ramp STONE] [options]
  node scripts/tone.mjs planes <main.js>
  node scripts/tone.mjs fit <page | frame.png …> --out palette.js [--keep look.js#GLOW]… [options]
  node scripts/tone.mjs report <page> [options]
  node scripts/tone.mjs start "<subject>" [--light "<hour, weather>"] [--key high|mid|low] [--sheet start.png]

--want: WHICH COLOUR TO PAINT so that a colour off a picture shows under the page's light (no browser). A colour measured
on a lit picture is lit: painted as it is, it shows darker, bluer or hazier. This prints the albedo that shows it on a
plane, whether the light there can reach it at all, and the palette entry it lands on.

  <main.js>          the module index.html loads: its layers, depth bands and light are used as they are
  --want <C@P>       repeatable. C: the colour as it must show, #rrggbb. P: its place, in any order: a layer of the page, a
                     depth band (BG2) or z=0.8; a facing (front, top, down, key, away, or n=0.3/-0.8); then any field of a place
                     (engine/gfx/shade.js) as name=value: sun=0 (in shadow) shade=1 ao=0.5 emis=0.2 receive=0.5 gi=0.1/0.1/0.2
                     lamp=1/0.6/0.3 y=200. Left out: the play plane, front, in the full key
  --ramp <R[@P]>     repeatable. R: a ramp by the name of its const in main.js or a module it imports (STONE, RAMPS.stone), or
                     its colours '#101418,#3a4048'. Alone: what every step shows at P and the entry it lands on. With --want: also
                     the step that shows nearest to each colour, at that colour's place
  --gi <#rrggbb>     the bounce light on the play plane: the colour of a px there in a shot with --view gi. Without it the constant
                     gi.sky × gi.far stands in, which is too dark in a room lit by lamps and emitters
  --t <s>            the scene time whose light counts (default: the first frame)
Reach: ok = shows within one step · CEILING = no albedo is that light there (the lightest of its hue is printed) · FLOOR = none
is that dark (haze, toe) · near = within the range, but the albedo steps are coarser than that (beside a lamp).

start: THREE UNLIKE PALETTES FOR A SUBJECT AND ITS LIGHT, on one sheet, before anything is painted. Every second picture is orange light
on blue shade; these three are not: the colours the subject's things have, the light's own colour over everything, and a pair nobody expects,
each with its key light, shade, haze and sky. Prints the numbers a page takes (hueScheme, engine/paint/hues.js) and how much of the
palette lies in orange-brown and blue-teal. The same words give the same three; --seed <n>, a whole number, three others. Show the user the sheet.
  --light "<words>"  hour, weather, lamps: "dusk, fog" · --key high|mid|low: one key for all three (else each has one that fits the light)
  --hues <a,b>       the subject's own hues, in degrees (Oklch: 30 red, 85 ochre, 130 lime, 200 teal, 260 blue, 305 violet, 330 magenta)
  --json             also each palette's ramps, for a brief's palette.ramps

planes: WHAT EACH PLANE CAN SHOW AT ALL, before anything is painted in vain: per layer the darkest and the lightest colour that comes
through its haze under the page's light, whatever its paint. A colour outside of the two needs less haze there or a nearer plane.

fit: A PALETTE FOR THE LIGHT THAT IS THERE. Reads the page before the palette snap over its whole loop, and picks the colours that
snap moves its px the least (clusters in Oklab). Small areas count for more than their size, so that a face, a lamp or a
dial keeps tones of its own; smooth gradients (a glow, fog, deep water, where a coarse step is a ring) also count by their
area. Writes a module with KEPT, FITTED (ramps by hue, dark to light, 16 steps at most: any of them is
one that r.registerRamps takes) and PALETTE; the same input gives the same file. Prints how far the snap moves a px with the
page's own palette and with the new one, and the place in the picture it changes most: a fold gone green is lost in a mean.
report: the paints (by the name of their ramp) whose px change hue in the snap, with their share and where they land:
the stone a lamp turned grey, before the eye finds it. The rule for a change of hue is look.mjs's lamp-ramps. And how much of
the picture lies in flat steps (one entry over a run of px where the light before the snap goes on changing smoothly, 2.5 or
more from the next entry: a ring round a lamp, a stripe across a beam), with the widest of them by place, width and colours.

  <page>             main.js: drawn in Node by the page's own renderer, movers and all (preview.mjs), about a second a
                     moment. A URL or index.html: the same in Chrome, for the last word (bounce light settled)
  <frame.png …>      frames before the snap: shot.mjs <page> --view prelut --at a=0 --at b=90 … --out shots/pre.png, then
                     shots/pre_*.png (not pre.png: that one is the sheet)
  --out <file.js>    the module to write
  --keep <M#NAME>    repeatable: ramps that stay as they are, by const and module: a ramp, or a list or object of ramps: lamps,
                     faces, text, whatever must keep its exact colours. With a page, NAME alone is looked up in its modules.
                     Kept by themselves: the ramps effects are held to (r.registerRamps) and those surfaces keep to (a material's
                     ramp), also a new one that the page's palette does not hold yet (the page throws until it is fitted again;
                     fit and report run it all the same)
  --colors <n>       colours in the palette, kept ones included. Without it as few as will do: 95 % of the px moved by 2 at
                     most (Oklab x 100, about what the eye tells apart), of small areas by 3.5, three px in a thousand to
                     another hue, 2 % of the px in flat steps; 256 at most, the snap takes no more. Fewer: wider, plainer steps
  --smooth <0..1>    how much of the choice smooth gradients make by their area, before all colours share the rest. Without it
                     from the picture: three times the share of it that is smooth, 0.6 at most, more while flat steps stay and
                     small areas can spare the colours; the value is printed. Rings in a dark glow: raise it. A small thing
                     gone grey: lower it, or --keep its ramp
  --sheet <png>      a picture to judge it by: three moments before the snap, in the page's palette and in the new one
  --loop, --frames, --t, --env, --params are for a page: with frames they are refused
  --loop <s>         the loop length (default: the page's own, state().loop)
  --frames <n>       moments of the loop to read (12)
  --t <s,s,…>        these moments instead
  --env, --hook, --gpu   as shot.mjs (hook and gpu: a page in Chrome)

  --params <q>       the page's URL parameters (--extra is the same); env=<json> patches the light
  --timeout <s>      stop a page that is still busy after s seconds (60; fit and report 10 more for each moment)

Exit codes: 0 ok (also when a colour is out of reach or px change hue) · 1 the page threw · 2 bad arguments · 137 still busy.
`;

const css = (/** @type {number} */ v) => '#' + v.toString(16).padStart(6, '0');
/** @param {string} s @param {string} opt */
function hexOf(s, opt) {
  const m = /^(?:#|0x)([0-9a-f]{6})$/i.exec(s.trim());
  if (!m) throw new UsageError(`${opt}: "${s}" is no colour (#rrggbb)`);
  return parseInt(m[1], 16);
}

const FACINGS = ['front', 'top', 'down', 'key', 'away'], FIELDS = ['z', 'n', 'sun', 'shade', 'ao', 'emis', 'receive', 'gloss', 'transl', 'unlit', 'key', 'lamps', 'gi', 'lamp', 'air', 'beam', 'rim', 'y'], VECTORS = ['n', 'gi', 'lamp', 'air', 'beam'];
/** 'far,front,sun=0.5' → a place for the model. @param {string} text @param {string} opt @returns {any} */
export function parsePlace(text, opt = '--want') {
  /** @type {any} */ const w = {};
  for (const tok of text.split(',').map((t) => t.trim()).filter(Boolean)) {
    const eq = tok.indexOf('=');
    if (eq < 0) { if (FACINGS.includes(tok)) w.facing = tok; else w.layer = tok; continue; }
    const k = tok.slice(0, eq), v = tok.slice(eq + 1).split('/').map(Number);
    if (!FIELDS.includes(k) || v.length !== (k === 'n' ? 2 : VECTORS.includes(k) ? 3 : 1) || !v.every(Number.isFinite)) throw new UsageError(`${opt}: "${tok}" (fields: ${FIELDS.join(' ')}; n takes 2 numbers, ${VECTORS.slice(1).join(' ')} take 3, as 0.1/0.2/0.3)`);
    if (k === 'n') w.facing = v; else w[k] = k === 'unlit' ? v[0] !== 0 : VECTORS.includes(k) ? v : v[0];
  }
  return w;
}

// ---- the consts of a project's modules ---------------------------------------------------------------------------

const RESERVED = new Set('break case catch class const continue debugger default delete do else enum export extends false finally for function if implements import in instanceof interface let new null package private protected public return static super switch this throw true try typeof var void while with yield await async of'.split(' '));

/** The names a source declares with const, let or var at its top level (a name that is not one does no harm: constReader). @param {string} src @returns {string[]} */
function topNames(src) {
  /** @type {Set<string>} */ const out = new Set();
  // a statement runs to the next line that starts one at column 0
  for (const m of src.matchAll(/^(?:export\s+)?(?:const|let|var)\s((?:(?!\n[A-Za-z/}])[\s\S])*)/gm)) {
    for (const q of m[1].matchAll(/(?:^|[\s,])([A-Za-z_$][\w$]*)\s*=(?![=>])/g)) if (!RESERVED.has(q[1])) out.add(q[1]);
  }
  return [...out];
}

/** Top-level consts of a source text that are ramps, and those that are objects with ramps in them (`R.…`). @param {string} src @returns {string[]} */
function rampNames(src) {
  const ramp = /(?:rampFrom|greyRamp|\[\s*0x)/, out = [];
  for (const m of src.matchAll(/^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*((?:(?!\n[A-Za-z/])[\s\S])*)/gm)) {
    const body = m[2].replace(/^\/\*.*?\*\/\s*/, '').replace(/^\(?(?:Object\.freeze\()?\s*/, '');
    if (new RegExp(`^${ramp.source}`).test(body)) out.push(m[1]); else if (body[0] === '{' && ramp.test(body)) out.push(`${m[1]}.…`);
  }
  return out;
}

/**
 * The values of the top-level consts of the modules a page loads, exported or not: a line put behind each source as Node
 * loads it hands them over (nothing is written). The engine's own modules are left alone. Node before 22.15 cannot do
 * that: there only the exports of modules asked for by file are read. Make it before the page loads.
 */
function constReader() {
  /** @type {Map<string, string[]>} */ const names = new Map();
  /** @type {Map<string, Record<string, any>>} */ const seen = /** @type {any} */ (globalThis).__toneConsts = new Map();
  /** the engine of a folder, or of one above it, once per folder @type {Map<string, boolean>} */ const engine = new Map();
  const inEngine = (/** @type {string} */ dir) => {
    let e = engine.get(dir);
    if (e === undefined) { const up = path.dirname(dir); e = (fs.existsSync(path.join(dir, 'pixelcore.js')) && fs.existsSync(path.join(dir, 'gfx', 'material.js'))) || (up !== dir && inEngine(up)); engine.set(dir, e); }
    return e;
  };
  /** @type {any} */ (nodeModule).registerHooks?.({ load: (/** @type {string} */ u, /** @type {any} */ ctx, /** @type {any} */ next) => {
    const r = next(u, ctx);
    if (!/^file:.*\.m?js(\?|$)/.test(u) || !r.source || inEngine(path.dirname(fileURLToPath(u)))) return r;
    const src = `${r.source}`, list = topNames(src);
    names.set(u, list);
    return list.length ? { ...r, source: `${src}\n;globalThis.__toneConsts.set(${JSON.stringify(u)}, { ${list.map((n) => `get ${n}() { return ${n}; }`).join(', ')} });\n` } : r;
  } });
  return {
    /** The value of a const of a module, or undefined; a module not loaded yet is loaded. @param {string} file a path or a URL @param {string} name */
    async get(file, name) {
      const u = /^file:/.test(file) ? file : pathToFileURL(file).href, ns = seen.get(u) ?? await import(u);
      try { return ns[name]; } catch { return undefined; }                     // a name topNames took for a const that is none
    },
    /** the modules the page has loaded with their names, in the order they ran */
    modules: () => [...seen.keys()].map((u) => ({ url: u, names: names.get(u) ?? [] })),
  };
}

/** The module that declares a top-level const, by its text; what is there when none does. @param {string[]} files @param {string} name @param {string} opt @param {boolean} [quiet] null in place of the error @returns {string} */
function declaring(files, name, opt, quiet = false) {
  const word = name.replace(/\$/g, '\\$&'), decl = new RegExp(`^(export\\s+)?(?:const|let|var)\\s(?:[^\\n]*?[,\\s])?${word}\\s*=[^=>]`, 'm');
  const file = files.find((f) => decl.test(fs.readFileSync(f, 'utf8')));
  if (!file && quiet) return '';
  if (!file) throw new UsageError(`${opt} ${name}: no such const at the top level of ${files.map((f) => path.basename(f)).join(', ')} (ramps there: ${files.flatMap((f) => rampNames(fs.readFileSync(f, 'utf8'))).slice(0, 40).join(' ') || 'none'})`);
  return file;
}

/** A const by name, 'RAMPS.clay' looked up in RAMPS. @param {ReturnType<typeof constReader>} consts @param {string} file @param {string} name @param {string} opt */
async function constAt(consts, file, name, opt) {
  const [first, ...rest] = name.split('.'), v = await consts.get(file, first);
  if (v === undefined) throw new UsageError(`${opt} ${name}: ${path.basename(file)} does not export it${/** @type {any} */ (nodeModule).registerHooks ? '' : `, and this Node (${process.version}) is older than 22.15`}: export it, or give the colours`);
  return rest.reduce((x, k) => (x ?? {})[k], v);
}

const isColour = (/** @type {any} */ c) => Number.isInteger(c) && c >= 0 && c <= 0xffffff;
/** @param {any} v @param {string} name @param {string} [opt] @returns {number[]} */
function asRamp(v, name, opt = '--ramp') {
  if (!v || typeof v !== 'object' || !(v.length > 0) || !Array.from(v).every(isColour)) throw new UsageError(`${opt} ${name}: not a list of 0xRRGGBB colours${v && typeof v === 'object' && !Array.isArray(v) ? ` (it holds: ${Object.keys(v).join(' ')})` : ''}`);
  return Array.from(v);
}

/**
 * The ramps in a value: a colour, a list of colours, or a list or an object of such, two levels deep. Small numbers are sizes and
 * counts and more than 48 a palette, unless the value was asked for by its name: then all of it is colours.
 * @param {string} name @param {any} v @param {boolean} [asked] @param {number} [deep] @returns {Array<{ name: string, colors: number[] }>}
 */
function rampsIn(name, v, asked = false, deep = 2) {
  if (isColour(v) && (asked || v > 0xffff)) return [{ name, colors: [v] }];
  const most = asked ? Infinity : 48;
  if (!v || typeof v !== 'object' || (ArrayBuffer.isView(v) && !(/** @type {any} */ (v).length <= most))) return [];
  const list = Array.isArray(v) || ArrayBuffer.isView(v) ? Array.from(/** @type {any} */ (v)) : null;
  if (list && list.length <= most && list.length && list.every(isColour)) return asked || list.some((c) => c > 0xffff) ? [{ name, colors: list }] : [];
  const keys = list ? list.map((_, i) => i) : Object.keys(v);
  return deep && keys.length <= 64 ? keys.flatMap((k) => rampsIn(list ? `${name}[${k}]` : `${name}.${k}`, v[k], asked, deep - 1)) : [];
}

// ---- frames before the snap ---------------------------------------------------------------------------------------

/**
 * @typedef {Object} Frames what fit and report read
 * @property {Array<{ width: number, height: number, data: Uint8Array }>} frames before the palette snap
 * @property {Int32Array[]} paints per frame, per px: the paint (0xRRGGBB), -1 the sky (of a page only)
 * @property {string[]} at the moment of each, in words @property {number[] | null} palette the page's own @property {string} what the source, in words
 * @property {number[][]} held the ramps effects are held to (r.registerRamps), then those surfaces keep to (gfx/material.js): a palette without their steps throws
 * @property {number} fx how many of them are of effects
 */

/** The colours of the ramps in the table effects read (palette.js createRampSet). It runs in the page too. @param {any} set @returns {number[][]} */
function heldRamps(set) {
  /** @type {number[][]} */ const out = [];
  // a row per ramp: its number of steps, then a step per texel, sRGB 0..1
  for (let id = 1, row = 17 * 4; set && id <= set.size; id++) {
    const t = set.texels, n = t[id * row], ramp = [];
    for (let k = 1; k <= n; k++) { const q = id * row + k * 4; ramp.push((Math.round(t[q] * 255) << 16) | (Math.round(t[q + 1] * 255) << 8) | Math.round(t[q + 2] * 255)); }
    if (n) out.push(ramp);
  }
  return out;
}

/** The ramps the materials of a page keep to, each once, and the ids that do. It runs in the page too. @param {any} m its gfx/material.js @returns {{ ramps: number[][], ids: number[] }} */
function ownRamps(m) {
  const seen = new Map(), ids = [];
  for (let i = 1; m && m.materialRamps && i < m.materialCount(); i++) { const list = m.materialRamps(i); if (list.length) ids.push(i); for (const c of list) seen.set(c.join(), c); }
  return { ramps: [...seen.values()], ids };
}

/** The page's URL parameters (lib/px.mjs pageParams), the light patch in them checked: a page drops a wrong one and goes on in another light. @param {any} opt */
function paramsOf(opt) {
  /** @type {Record<string, string>} */ let q;
  try { q = pageParams(opt); } catch (e) { throw new UsageError(/** @type {Error} */ (e).message); }
  if (q.env !== undefined) {
    let v; try { v = JSON.parse(q.env); } catch { /* said below */ }
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new UsageError(`${opt.env === undefined ? '--params env=' : '--env'} expects a JSON LightEnv patch, e.g. '{"sun":{"intensity":0.6}}' (got "${q.env}")`);
  }
  return q;
}
/** the same as a page in Node takes them @param {any} opt */
const queryOf = (opt) => new URLSearchParams(paramsOf(opt)).toString();

/**
 * Open a page to read: main.js in Node, under its own renderer drawing on the CPU (preview.mjs drawPage), a URL or index.html
 * in Chrome. @param {string} page @param {any} opt @param {number} seconds before a page that is still busy is stopped
 * @returns {Promise<{ where: string, loop: any, palette: number[] | null, held: number[][], own: ReturnType<typeof ownRamps>, at: (t: number) => Promise<void>, view: (name: string) => any, close: () => Promise<void> }>}
 */
async function openPage(page, opt, seconds) {
  // (looseramps: a ramp that an effect is held to may be newer than the palette: the page runs without it, and fit takes it in)
  if (isModule(page)) {
    const query = ['looseramps=1', queryOf(opt)].filter(Boolean).join('&'), P = await drawPage(page, { params: query, timeout: seconds });
    try {
      const own = P.renderer.environment?.palette, list = typeof own === 'string' ? (await import(pathToFileURL(path.join(P.engine, 'gfx', 'palette.js')).href)).getPalette(own) : own;
      return { where: ', drawn without a browser (bounce light in one pass)', loop: P.px.state()?.loop, palette: list ? Array.from(list) : null, held: heldRamps(P.renderer.fx?.ramps),
        own: ownRamps(await import(pathToFileURL(path.join(P.engine, 'gfx', 'material.js')).href)), at: (t) => P.frame({ t }), view: (v) => P.view(v), close: P.stop };
    } catch (e) { await P.stop(); throw e; }
  }
  const C = await openPx(withParams(page, { paused: 1, nohud: 1, mute: 1, looseramps: 1, ...paramsOf(opt) }), { hook: opt.hook, gpu: opt.gpu, timeout: 1000 * seconds });
  try {
    const h = H(opt.hook || '__px'), info = await C.eval(probeInfoExpr(h));
    return { where: ' in Chrome', loop: await C.eval(`(() => { try { return ${h}.state().loop } catch (e) { return 0 } })()`), palette: info.palette?.colors ?? null,
      held: await C.eval(`(${heldRamps})(${h}.renderer.fx && ${h}.renderer.fx.ramps)`),
      own: await C.eval(`(async () => { const u = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\\/gfx\\/material\\.js(\\?|$)/.test(n)); return (${ownRamps})(u ? await import(u) : null) })()`),
      at: async (t) => { await C.eval(`${h}.time ? ${h}.time(${t}) : null`); if (C.errors.length) throw new Error(`the page threw: ${String(C.errors[0]).split('\n')[0]}`); }, view: (v) => captureImage(C, v), close: () => C.close() };
  } catch (e) { await C.close(); throw e; }
}

/** The frames of a page before the snap over its loop (or at --t), and the paint of every px of them. @param {string} page @param {any} opt @returns {Promise<Frames>} */
async function pageFrames(page, opt) {
  const given = opt.t === undefined ? null : String(opt.t).split(',').map((v) => num(v, 't')), n = Math.max(1, Math.round(num(opt.frames, 'frames', 12)));
  const P = await openPage(page, opt, num(opt.timeout, 'timeout', 60 + 10 * (given?.length ?? n)));
  try {
    const T = num(opt.loop, 'loop', Number(P.loop) > 0 ? Number(P.loop) : 0), times = given ?? (T > 0 ? Array.from({ length: n }, (_, i) => (T * i) / n) : [0]);
    const when = given ? `t = ${given.join(', ')} s` : T > 0 ? `${n} moments of a ${+T.toFixed(3)} s loop` : 'the first frame (the page states no loop: --loop or --t read more)';
    /** @type {Frames} */ const out = { frames: [], paints: [], at: times.map((t) => `t ${+t.toFixed(2)} s`), palette: P.palette, held: [...P.held, ...P.own.ramps], fx: P.held.length, what: when + P.where };
    for (const t of times) {
      await P.at(t);
      const pre = await P.view('prelut');
      if (P.own.ids.length) {
        // a surface that keeps to its ramp is not snapped: it asks the palette for the steps it shows, nothing else
        const fin = await P.view('final'), keeps = unlitMask(await P.view('material'), P.own.ids);
        for (let i = 0; keeps && i < keeps.length; i++) if (keeps[i]) for (let c = 0; c < 3; c++) pre.data[i * 4 + c] = fin.data[i * 4 + c];
      }
      out.frames.push(pre);
      const a = await P.view('albedo'), d = await P.view('depth'), p = new Int32Array(a.width * a.height);
      // (depth: near is bright, the sky black; a px nothing draws has a colour of its own)
      for (let i = 0, k = 0; i < p.length; i++, k += 4) p[i] = d.data[k] === 0 || (d.data[k] === 0x66 && d.data[k + 1] === 0) ? -1 : (a.data[k] << 16) | (a.data[k + 1] << 8) | a.data[k + 2];
      out.paints.push(p);
    }
    return out;
  } finally { await P.close(); }
}

/**
 * The module an html page loads, when the page is a file here: a path, or a URL whose end is the path of a file under the
 * current folder that holds the same text (another folder's index.html on that port is not it).
 * @param {string} url @returns {Promise<string | null>}
 */
async function mainOf(url) {
  const bare = decodeURI(url.split(/[?#]/)[0]), http = /^https?:\/\/[^/]+\//.test(bare), parts = bare.replace(/^https?:\/\/[^/]+/, '').split('/').filter(Boolean);
  if (!/\.html$/.test(bare)) parts.push('index.html');
  const text = http ? await fetch(url).then((r) => r.text(), () => '') : null, abs = !http && bare.startsWith('/') ? ['/' + parts.join('/')] : [];
  const html = [...abs, ...parts.map((_, i) => parts.slice(i).join('/'))].find((f) => fs.existsSync(f) && (text === null || fs.readFileSync(f, 'utf8') === text));
  const src = html && /<script[^>]+type=["']module["'][^>]*\bsrc=["']([^"']+)["']/.exec(fs.readFileSync(html, 'utf8'))?.[1];
  return src && html ? path.resolve(path.dirname(html), src.split('?')[0]) : null;
}
const isModule = (/** @type {string} */ f) => /\.m?js$/.test(f.split(/[?#]/)[0]);

// ---- what the px are ------------------------------------------------------------------------------------------------

const labOf = (/** @type {number} */ k) => rgbToOklab(k >> 16, (k >> 8) & 255, k & 255);
/** The palette entry a colour shows as, by the renderer's own table: 0xRRGGBB → index. @param {number[]} palette */
function snapper(palette) {
  const { size: n, data } = /** @type {import('../assets/engine/gfx/palette.js').PaletteLUT} */ (getPaletteLUT(palette)), u = (/** @type {number} */ v) => Math.min(n - 1, ((v * n) / 255) | 0);
  return (/** @type {number} */ k) => data[(u(k >> 16) + n * (u((k >> 8) & 255) + n * u(k & 255))) * 4];
}

/** the alpha from which a px counts, as in lib/quant.mjs */
const OPAQUE = 128;
/** the lightness (Oklab L) under which two colours both read as black, whatever their hue */
const BLACK = 0.2;
/** Does the snap change a hue one can see? (Oklab, before and after) */
const hueMoves = (/** @type {ArrayLike<number>} */ a, /** @type {ArrayLike<number>} */ b) => (a[0] >= BLACK || b[0] >= BLACK) && snapMoves(a, b) !== 0;

/**
 * The ramps of a page that has been read, by the names of their consts in the modules it loaded. After Chrome, Node runs the
 * page once for them. @param {string} page @param {ReturnType<typeof constReader>} consts @param {any} opt @param {string} cmd
 * @returns {Promise<Array<{ name: string, colors: number[] }>>}
 */
async function pageRamps(page, consts, opt, cmd) {
  const main = isModule(page) ? null : await mainOf(page);
  if (main) {
    const query = ['looseramps=1', page.split('#')[0].split('?')[1], queryOf(opt)].filter(Boolean).join('&');
    try { const s = await openScene(main, { params: query, timeout: num(opt.timeout, 'timeout', 60) }); await s.stop(); } catch (e) { console.log(`${cmd}: the ramps keep no names (${path.basename(main)} does not run in Node: ${/** @type {Error} */ (e).message.split('\n')[0]})`); }
  }
  /** @type {Array<{ name: string, colors: number[] }>} */ let named = [];
  for (const m of consts.modules()) for (const n of m.names) named.push(...rampsIn(n, await consts.get(m.url, n)));
  // a ramp in a list of ramps (D.ramps[1]) has a const of its own: that one names it
  const deep = (/** @type {{ name: string }} */ r) => r.name.split(/[.[]/).length;
  named = named.map((r, i) => ({ r, i })).sort((a, b) => deep(a.r) - deep(b.r) || a.i - b.i).map(({ r }) => r)
    .filter((r, i, all) => all.findIndex((q) => q.colors.length === r.colors.length && q.colors.every((c, k) => c === r.colors[k])) === i);
  // a palette in a const holds ramps whole: no ramp of its own
  return named.filter((r) => named.filter((q) => q !== r && q.colors.length > 1 && q.colors.length < r.colors.length && q.colors.every((c) => r.colors.includes(c))).length < 2);
}

/** a paint of no ramp by name, and the sky, in place of the index of a ramp */
const NO_RAMP = -1, SKY = -2;
/**
 * What the px of the frames are painted with. cells: px of every pair of paint and colour before the snap, keyed
 * (paint + 1) * 2^24 + colour, with the first place one stands (frame * 2^30 + px) · ownerOf: the ramp of a paint (one two ramps
 * share goes to the one with more px of its own) · holds: the ramps that hold a colour.
 * @param {Frames} G @param {Array<{ name: string, colors: number[] }>} named
 */
function paintCells(G, named) {
  /** @type {Map<number, number[]>} */ const holds = new Map();
  named.forEach((r, i) => { for (const c of new Set(r.colors)) { const a = holds.get(c); if (a) a.push(i); else holds.set(c, [i]); } });
  /** @type {Map<number, { px: number, at: number }>} */ const cells = new Map();
  let total = 0;
  G.frames.forEach(({ data: d }, f) => {
    const p = G.paints[f];
    for (let i = 0, k = 0; i < p.length; i++, k += 4) {
      const key = (p[i] + 1) * 0x1000000 + ((d[k] << 16) | (d[k + 1] << 8) | d[k + 2]), c = cells.get(key);
      if (c) c.px++; else cells.set(key, { px: 1, at: f * 0x40000000 + i });
      total++;
    }
  });
  const px = named.map(() => 0);
  for (const [key, c] of cells) { const h = holds.get(Math.floor(key / 0x1000000) - 1); if (h?.length === 1) px[h[0]] += c.px; }
  return { cells, total, holds,
    ownerOf: (/** @type {number} */ paint) => (paint < 0 ? SKY : (holds.get(paint) ?? [NO_RAMP]).reduce((a, b) => (px[b] > px[a] ? b : a))),
    name: (/** @type {number} */ own) => (own === SKY ? 'the sky' : own === NO_RAMP ? 'paints in no ramp by name' : named[own].name) };
}

/** Which paints the px of each ramp of a palette are, the most first: "OAK 62 %, PAINT 21 %". @param {Frames} G @param {Array<{ name: string, colors: number[] }>} named @param {Array<{ colors: number[] }>} ramps @param {number[]} palette */
function servedBy(G, named, ramps, palette) {
  const C = paintCells(G, named), at = snapper(palette), sums = ramps.map(() => /** @type {Map<number, number>} */ (new Map())), of = new Map(ramps.flatMap((r, i) => r.colors.map((c) => [c, i])));
  for (const [key, c] of C.cells) { const m = sums[of.get(palette[at(key % 0x1000000)])], own = C.ownerOf(Math.floor(key / 0x1000000) - 1); m?.set(own, (m.get(own) ?? 0) + c.px); }
  return sums.map((m) => { const all = [...m.values()].reduce((a, b) => a + b, 0); return [...m].filter(([, n]) => n * 10 >= all).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 3).map(([own, n]) => `${C.name(own)} ${Math.round((100 * n) / all)} %`).join(', '); });
}

// ---- fit ------------------------------------------------------------------------------------------------------------

/** the first line of a module that fit wrote: it may be written over, any other file may not */
const MARK = '// Fitted by pixelcore\'s tone.mjs';

/** @param {string[]} pos @param {any} opt */
async function fit(pos, opt) {
  if (!pos.length) throw new UsageError('fit: which page, or which frames?');
  if (!opt.out) throw new UsageError('fit: --out <palette.js> is required');
  const asked = opt.colors === undefined ? null : Math.round(num(opt.colors, 'colors')), out = String(opt.out);
  if (asked !== null && !(asked >= 2 && asked <= 256)) throw new UsageError('--colors: 2 to 256 (the snap takes no more)');
  const part = opt.smooth === undefined ? undefined : num(opt.smooth, 'smooth');
  if (part !== undefined && !(part >= 0 && part <= 1)) throw new UsageError('--smooth: 0 to 1');
  const outs = /** @type {[string, any, string | string[]][]} */ ([['--out', out, ['.js', '.mjs']], ['--sheet', opt.sheet, '.png']]);
  checkOutputs(outs, [...pos, ...opt.keep.map((/** @type {string} */ k) => (k.includes('#') ? k.split('#')[0] : ''))]);
  if (fs.existsSync(out) && !fs.readFileSync(out, 'utf8').includes(MARK)) throw new UsageError(`--out ${out}: that file is there and was not written by fit; it is not written over`);
  const page = pos.length === 1 && !/\.(png|jpe?g|webp|bmp)$/i.test(pos[0]) ? pos[0] : null;
  if (page && isModule(page) && !fs.existsSync(page)) throw new UsageError(`no such file: ${page}`);
  const own = page ? '' : ['loop', 'frames', 't', 'env', 'params', 'extra', 'hook', 'gpu'].find((k) => opt[k] !== undefined);
  if (own) throw new UsageError(`--${own} is for a page; ${pos[0]} is a frame already`);
  const found = page && (isModule(page) ? page : await mainOf(page)), main = found ? fs.realpathSync(found) : null;
  // the kept ramps: M#NAME, or NAME in the modules of the page
  const files = main ? projectModules(main).files : [];
  // (the page may import the module that fit wrote: --out writes it again)
  if (main) checkOutputs(outs.slice(1), pageFiles(main));
  const keeps = opt.keep.map((/** @type {string} */ k) => {
    const [mod, name] = k.includes('#') ? k.split('#') : ['', k];
    if (!mod && !main) throw new UsageError(`--keep ${k}: which module? (--keep look.js#${k})`);
    if (mod && !fs.existsSync(mod)) throw new UsageError(`--keep ${k}: no such file`);
    // (a module that comes by a dynamic import is known once the page has loaded it)
    return { name, file: mod ? fs.realpathSync(mod) : declaring(files, name.split('.')[0], '--keep', true) };
  });
  const consts = constReader();
  /** @type {Frames} */ let G;
  if (!page) {
    const imgs = pos.map((f) => { if (!fs.existsSync(f)) throw new UsageError(`no such file: ${f}`); return loadImage(f); });
    G = { frames: imgs, paints: [], at: pos.map((f) => path.basename(f)), palette: null, held: [], fx: 0, what: `${imgs.length} frame${imgs.length > 1 ? 's' : ''}` };
    const blank = imgs.findIndex((img) => { for (let i = 3; i < img.data.length; i += 4) if (img.data[i] >= OPAQUE) return false; return true; });
    if (blank >= 0) throw new UsageError(`${pos[blank]}: every px of it is transparent`);
    // (a frame of a palette holds 256 colours at most; one before the snap that does is a very plain picture)
    const flat = imgs.findIndex((img) => new Set(new Uint32Array(img.data.buffer, img.data.byteOffset, img.width * img.height)).size <= 256);
    if (flat >= 0) console.error(`tone: ${pos[flat]} holds 256 colours at most: is it snapped already? (fit reads --view prelut)`);
  } else G = await pageFrames(page, opt);
  const named = page ? await pageRamps(page, consts, opt, 'fit') : [];         // (it runs the modules of a page in Chrome here, for the names)
  /** @type {Array<{ name: string, colors: number[] }>} */ const kept = [];
  /** once each: two ramps of one name are two (NAME, NAME_2) @param {string} name @param {number[]} colors */
  const keepRamp = (name, colors) => {
    let as = name;
    for (let i = 2; ; as = `${name}_${i++}`) { const q = kept.find((r) => r.name === as); if (!q) break; if (q.colors.join() === colors.join()) return; }
    kept.push({ name: as, colors });
  };
  for (const k of keeps) {
    if (!k.file) k.file = declaring(consts.modules().map((m) => fileURLToPath(m.url)), k.name.split('.')[0], '--keep');
    if (!page || !isModule(page)) await import(pathToFileURL(k.file).href);
    const v = await constAt(consts, k.file, k.name, '--keep'), list = rampsIn(k.name, v, true);
    if (!list.length) asRamp(v, k.name, '--keep');
    for (const r of list) keepRamp(r.name, r.colors);
  }
  // the ramps effects are held to and surfaces keep to: a page whose palette lacks a step of one does not start
  G.held.forEach((c, i) => { if (!c.every((k) => kept.some((r) => r.colors.includes(k)))) keepRamp(i < G.fx ? `EFFECT_${i + 1}` : `SURFACE_${i - G.fx + 1}`, c); });
  // (and the modules that came by an import no text names)
  checkOutputs(outs.slice(1), consts.modules().map((m) => fileURLToPath(m.url)));
  const keep = [...new Set(kept.flatMap((r) => r.colors))];
  if (keep.length >= (asked ?? 256)) throw new UsageError(`--keep holds ${keep.length} colours: none of ${asked ?? 256} is left to fit (--colors, or keep fewer ramps)`);
  const { colors: fitted, smooth, gradients } = fitFrames(G.frames, { n: asked === null ? undefined : asked - keep.length, keep, moves: hueMoves, smooth: part }), ramps = hueRamps(fitted), palette = [...keep, ...ramps.flatMap((r) => r.colors)];
  const e = snapError(G.frames, palette), moved = movedShare(G.frames, palette), old = G.palette && { ...snapError(G.frames, G.palette), moved: movedShare(G.frames, G.palette) };
  const say = (/** @type {{ mean: number, p95: number, moved: number }} */ q) => `mean ${q.mean.toFixed(2)}, p95 ${q.p95.toFixed(2)}, ${q.moved.toFixed(1)} % of the px change hue`;
  const flat = flatText(gradients.steps(palette), G), flatOld = G.palette && flatText(gradients.steps(G.palette), G);

  const hex = (/** @type {number} */ v) => `0x${v.toString(16).padStart(6, '0')}`, key = (/** @type {string} */ k) => (/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k));
  const row = (/** @type {{ name: string, colors: number[] }} */ r, /** @type {string} */ note) => `  ${key(r.name)}: [${r.colors.map(hex).join(', ')}],${note ? ` // ${note}` : ''}\n`;
  // what each new ramp shows: the paints whose px it takes
  const serves = named.length ? servedBy(G, named, ramps, palette) : [];
  // the command as it was given, every path as one from here: the file says nothing of the machine it was made on
  const real = (/** @type {string} */ f) => { try { return fs.realpathSync(f); } catch { return path.join(fs.existsSync(path.dirname(f)) ? fs.realpathSync(path.dirname(f)) : path.dirname(f), path.basename(f)); } };
  const near = (/** @type {string} */ a) => { const [, opts, f, tail] = /** @type {RegExpExecArray} */ (/^(--[\w-]+=)?([^#]*)(.*)$/s.exec(a)); return path.isAbsolute(f) ? `${opts ?? ''}${path.relative(process.cwd(), real(f))}${tail}` : a; };
  const arg = (/** @type {string} */ a) => { const q = near(a); return /^[\w./:#=@,%+-]+$/.test(q) ? q : `'${q.replace(/'/g, `'\\''`)}'`; };
  ensureDirFor(out);
  fs.writeFileSync(out, `// @ts-check
${MARK}: do not edit it. After a change of paint or light, fit again:
//   node $S/scripts/tone.mjs ${process.argv.slice(2).map(arg).join(' ')}
// ${G.what}. Moved by the snap (Oklab distance x 100): ${say({ ...e, moved })}.
// Flat steps in smooth gradients: ${flat} (--smooth ${smooth}${part === undefined ? ', from the picture' : ''}).
${kept.length ? `/** ramps as they were: effects held to a ramp, surfaces that keep to one, faces and text need their exact colours */
export const KEPT = {
${kept.map((r) => row(r, '')).join('')}};
` : 'export const KEPT = {};\n'}/** the light on everything else, by hue, dark to light (_1, _2 … from dull to vivid) */
export const FITTED = {
${ramps.map((r, i) => row(r, serves[i])).join('')}};
/** the whole palette: env.palette = PALETTE, or registerPalette(name, PALETTE) */
export const PALETTE = [...new Set([...Object.values(KEPT), ...Object.values(FITTED)].flat())];
`);
  console.log(`fit: ${G.what}`);
  console.log(`fit: ${palette.length} colours${asked === null ? '' : ' (--colors)'}: ${keep.length ? `${keep.length} kept (${kept.map((r) => r.name).join(', ')}), ` : ''}${fitted.length} fitted in ${ramps.length} ramps (${ramps.map((r) => `${r.name} ${r.colors.length}`).join(', ')})`);
  console.log(`fit: the snap moves a px (Oklab x 100): ${say({ ...e, moved })}${old ? `; the page's own palette of ${/** @type {number[]} */ (G.palette).length}: ${say(old)}` : ''}`);
  const lost = lostRamps(G, kept);
  if (lost) console.log(`fit: the page's palette lacks ${lost}: the page throws until env.palette is this one`);
  const w = worstPatch(G.frames, palette, hueMoves);
  if (w) console.log(`fit: the place it changes most: ${PATCH} x ${PATCH} px at ${w.x},${w.y}${G.frames.length > 1 ? ` of ${G.at[w.frame]}` : ''}, where ${css(w.from)} shows ${css(w.shows)} (${w.d.toFixed(1)}; ${w.px} px of it move so that one sees it). Look there; a ramp for that place: --keep M#NAME`);
  console.log(`fit: flat steps in smooth gradients, rings and stripes in a glow: ${flat}${flatOld ? `; the page's own palette: ${flatOld}` : ''} (--smooth ${smooth}${part === undefined ? ', from the picture' : ''})`);
  console.log(`fit: wrote ${out}`);
  if (opt.sheet) {
    // three moments: before the snap, as the page's own palette shows it, as the new one does
    const shown = (/** @type {Frames['frames'][0]} */ f, /** @type {number[]} */ pal) => {
      const at = snapper(pal), data = new Uint8Array(f.data);
      for (let i = 0; i < data.length; i += 4) { const c = pal[at((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])]; data[i] = c >> 16; data[i + 1] = (c >> 8) & 255; data[i + 2] = c & 255; }
      return { ...f, data };
    };
    const n = G.frames.length, own = G.palette, cells = [...new Set([0, 1 / 3, 2 / 3].map((q) => Math.floor(q * n)))].flatMap((i) => {
      const f = G.frames[i];
      return [{ img: f, label: `${G.at[i]}, before the snap`, dims: false }, ...(own ? [{ img: shown(f, own), label: `the page's palette, ${own.length} colours`, dims: false }] : []), { img: shown(f, palette), label: `fitted, ${palette.length} colours`, dims: false }];
    });
    ensureDirFor(String(opt.sheet));
    saveImage(String(opt.sheet), makeSheet(cells, { cols: own ? 3 : 2, cell: [G.frames[0].width, G.frames[0].height], labels: true }), { text: SHEET_MARK });
    console.log(`fit: before and after -> ${opt.sheet}`);
  }
  return 0;
}

/**
 * The ramps effects are held to and surfaces keep to that the page's own palette does not hold whole, by name where one is known: with it
 * the page throws. @param {Frames} G @param {Array<{ name: string, colors: number[] }>} named @returns {string} '' = none
 */
function lostRamps(G, named) {
  const own = new Set(G.palette ?? []);
  const lost = G.palette ? G.held.map((c, i) => ({ c, fx: i < G.fx })).filter(({ c }) => !c.every((k) => own.has(k))) : [];
  if (!lost.length) return '';
  const list = lost.map(({ c }) => { const gone = c.filter((k) => !own.has(k)), r = named.find((q) => c.every((k) => q.colors.includes(k))); return `${gone.length} step${gone.length > 1 ? 's' : ''} of ${r ? r.name : 'a ramp'} (${gone.slice(0, 3).map(css).join(' ')}${gone.length > 3 ? ' …' : ''})`; });
  return `${list.join(', ')}, which ${lost.every((l) => l.fx) ? 'an effect is held to' : lost.some((l) => l.fx) ? 'an effect or a surface is held to' : 'a surface keeps to'}`;
}

/** The flat steps a palette makes in smooth gradients, in words. @param {ReturnType<ReturnType<typeof smoothGradients>['steps']>} q @param {Frames} G */
function flatText({ share, widest: w }, G) {
  return w ? `${(100 * share).toFixed(1)} % of the px, the widest ${w.px} px ${w.down ? 'down the column' : 'along the row'} at ${w.x},${w.y}${G.frames.length > 1 ? ` in moment ${w.frame + 1}` : ''}` : 'none';
}

/** Share of the px of frames that change hue in the snap, %. @param {Frames['frames']} frames @param {number[]} palette */
function movedShare(frames, palette) {
  const at = snapper(palette);
  /** @type {Map<number, boolean>} */ const memo = new Map();
  let moved = 0, px = 0;
  for (const { data: d } of frames) for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < OPAQUE) continue;
    px++;
    const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    let m = memo.get(k);
    if (m === undefined) memo.set(k, (m = hueMoves(labOf(k), labOf(palette[at(k)]))));
    if (m) moved++;
  }
  return px ? (100 * moved) / px : 0;
}

// ---- report ---------------------------------------------------------------------------------------------------------

/** @param {string[]} pos @param {any} opt */
async function report(pos, opt) {
  if (pos.length !== 1) throw new UsageError('report: one page (main.js, a URL or index.html)');
  const page = pos[0];
  if (/\.(png|jpe?g|webp|bmp)$/i.test(page)) throw new UsageError(`report reads a page: ${page} says nothing of its paints`);
  if (isModule(page) && !fs.existsSync(page)) throw new UsageError(`no such file: ${page}`);
  const consts = constReader(), G = await pageFrames(page, opt);
  if (!G.palette) { console.log(`report: ${page} has no palette (env.palette): the snap moves nothing`); return 0; }
  const named = await pageRamps(page, consts, opt, 'report'), lost = lostRamps(G, named);
  if (lost) console.log(`report: the palette lacks ${lost}: the page throws. tone.mjs fit takes it in`);
  for (const l of snapReport(G, named)) console.log(`report: ${l}`);
  return 0;
}

/**
 * The paints of the frames whose px change hue in the snap, by the ramp they are painted with: its share of the frame, the
 * share of it that changes, and where that lands (the ramp of the entry, one example px). Then the flat steps in smooth
 * gradients: their share, and the widest by place, paint and colours.
 * @param {Frames} G with paints @param {Array<{ name: string, colors: number[] }>} named the ramps of the page @returns {string[]} lines
 */
export function snapReport(G, named) {
  const palette = /** @type {number[]} */ (G.palette), at = snapper(palette), { cells, total, holds, ownerOf, name } = paintCells(G, named);
  /** @typedef {{ px: number, moved: number, far: Array<[number, number]>, to: Map<number, { px: number, most: number, from: number, at: number }> }} Row   from: the commonest colour that lands there, at: where one of it stands */
  /** @type {Map<number, Row>} */ const rows = new Map();
  for (const [key, c] of cells) {
    const pre = key % 0x1000000, own = ownerOf(Math.floor(key / 0x1000000) - 1);
    let row = rows.get(own);
    if (!row) rows.set(own, (row = { px: 0, moved: 0, far: [], to: new Map() }));
    row.px += c.px;
    const e = at(pre), a = labOf(pre), b = labOf(palette[e]);
    row.far.push([100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), c.px]);
    if (!hueMoves(a, b)) continue;
    row.moved += c.px;
    const t = row.to.get(e);
    if (!t) row.to.set(e, { px: c.px, most: c.px, from: pre, at: c.at }); else { t.px += c.px; if (c.px > t.most) { t.most = c.px; t.from = pre; t.at = c.at; } }
  }
  const share = (/** @type {number} */ a, /** @type {number} */ b) => `${((100 * a) / b).toFixed(1)} %`;
  /** p95 of how far the snap moves the px of a paint */
  const p95 = (/** @type {Row} */ r) => { let acc = 0; for (const [d, c] of r.far.sort((a, b) => a[0] - b[0])) { acc += c; if (acc >= 0.95 * r.px) return d.toFixed(1); } return '0'; };
  const bad = [...rows].filter(([, r]) => r.moved * 100 >= r.px).sort((a, b) => b[1].moved - a[1].moved), rest = [...rows].filter(([, r]) => r.moved * 100 < r.px).sort((a, b) => b[1].px - a[1].px), few = rest.filter(([, r]) => r.moved), good = rest.filter(([, r]) => !r.moved);
  /** @type {string[]} */ const lines = [G.what, `the palette of ${palette.length} colours changes the hue of ${share([...rows.values()].reduce((s, r) => s + r.moved, 0), total)} of the px (p95: how far 95 % of a paint's px move at most, Oklab x 100; 2 is about what the eye tells apart)`];
  const W = G.frames[0].width;
  for (const [own, r] of bad) {
    // where it lands: by the ramp that holds the entry (its own among them: a step without the light's colour)
    /** @type {Map<number, { px: number, top: any, e: number }>} */ const ramps = new Map();
    for (const [e, t] of r.to) {
      const h = holds.get(palette[e]) ?? [NO_RAMP], to = own !== NO_RAMP && h.includes(own) ? own : h[0], q = ramps.get(to);
      if (q) { q.px += t.px; if (t.px > q.top.px) { q.top = t; q.e = e; } } else ramps.set(to, { px: t.px, top: t, e });
    }
    const list = [...ramps].sort((a, b) => b[1].px - a[1].px), top = list.filter(([, q], i) => !i || (i < 3 && q.px * 20 >= r.moved)), says = top.map(([to, q]) => {
      const t = q.top, i = t.at % 0x40000000;
      return `  ${share(q.px, r.px)} → ${to === own && own !== NO_RAMP ? 'its own ramp, a step without the colour of the light' : to === NO_RAMP ? 'colours of no ramp by name' : name(to)}: ${css(t.from)} shows ${css(palette[q.e])}, at ${i % W},${Math.floor(i / W)}${G.frames.length > 1 ? ` in moment ${Math.floor(t.at / 0x40000000) + 1}` : ''}`;
    });
    lines.push(`${name(own)}: ${share(r.moved, r.px)} of it changes hue (${share(r.px, total)} of the frame, p95 ${p95(r)})`, ...says);
    if (list.length > top.length) lines.push(`  and on ${list.length - top.length} more`);
  }
  if (few.length) lines.push(`under 1 % of it changes hue: ${few.map(([k, r]) => `${name(k)} (${r.moved} of its ${r.px} px)`).join(', ')}`);
  if (good.length) lines.push(`${rest.length < rows.size || few.length ? 'the others keep their hue' : 'every paint keeps its hue'}: ${good.map(([k, r]) => `${name(k)} ${share(r.px, total)} (p95 ${p95(r)})`).join(', ')}`);
  if (bad.length) lines.push('give those paints steps in the light\'s colour (litRamp, light.md §14), or fit the palette: tone.mjs fit');
  const flat = smoothGradients(G.frames).steps(palette), w = flat.widest;
  lines.push(`flat steps in smooth gradients, rings and stripes in a glow: ${flatText(flat, G)}`);
  if (w) lines.push(`  there ${name(ownerOf(G.paints[w.frame][w.y * W + w.x]))} shows ${css(w.shows)} all along, where the light goes from ${css(w.from)} to ${css(w.to)}; the next entry is ${w.step.toFixed(1)} away`);
  if (flat.share > FIT_LIMITS.flat) lines.push('finer steps for them: tone.mjs fit (--smooth: how much of the choice they make)');
  return lines;
}

// ---- which colour to paint ------------------------------------------------------------------------------------------

/** @param {string[]} pos @param {any} opt */
async function want(pos, opt) {
  if (!pos[0]) throw new UsageError('missing <main.js>');
  if (!fs.existsSync(pos[0])) throw new UsageError(`no such file: ${pos[0]}`);
  if (!opt.want.length && !opt.ramp.length) throw new UsageError("--want '#rrggbb@layer,facing' or --ramp <name> is required");
  /** @param {string} s @param {string} o */
  const split = (s, o) => { const i = s.lastIndexOf('@'), text = i < 0 ? '' : s.slice(i + 1); return { head: i < 0 ? s : s.slice(0, i), text, place: parsePlace(text, o) }; };
  const wants = opt.want.map((/** @type {string} */ s) => { const q = split(s, '--want'); return { ...q, target: hexOf(q.head, '--want') }; });
  const files = projectModules(fs.realpathSync(pos[0])).files, consts = constReader();
  const ramps = opt.ramp.map((/** @type {string} */ s) => {
    const q = split(s, '--ramp');
    if (/^\s*(#|0x)/i.test(q.head)) { const list = q.head.split(',').map((c) => hexOf(c, '--ramp')); return { ...q, name: 'ramp', read: async () => list }; }
    const file = declaring(files, q.head.split('.')[0], '--ramp');
    return { ...q, name: q.head, read: () => constAt(consts, file, q.head, '--ramp') };
  });
  const gi = opt.gi === undefined ? undefined : giFromView(hexOf(String(opt.gi), '--gi'));

  const s = await openScene(pos[0], { params: queryOf(opt), t: opt.t === undefined ? undefined : num(opt.t, 't'), timeout: num(opt.timeout, 'timeout', 60) });
  try {
    const o = { depth: s.depth, width: s.W, height: s.H, layers: s.layers, gi }, m = lightModel(s.env, o);
    const tidy = (/** @type {string} */ text) => text || 'play plane, front';
    /** @param {() => any} fn */
    const placed = (fn) => { try { return fn(); } catch (e) { throw new UsageError(/** @type {Error} */ (e).message); } };
    for (const r of ramps) r.list = asRamp(await r.read(), r.name);
    for (const w of wants) {
      const a = placed(() => albedoFor(w.target, m, w.place)), snap = a.snap ? ` · palette ${css(a.snap.hex)} (next ${css(a.snap.next)}, margin ${a.snap.margin.toFixed(3)})` : '';
      // what stops a light colour: the clamp on lit px, or the light itself
      let why = '';
      if (a.reach === 'ceiling') {
        const free = albedoFor(w.target, lightModel({ ...s.env, litClamp: 2 }, o), w.place);
        why = `: ${a.miss} steps short, ${free.miss < a.miss * 0.7 ? `env.litClamp ${m.E.far[1].toFixed(2)} holds it` : 'the light there is too weak'}`;
      } else if (a.reach === 'floor') why = `: ${a.miss} steps too light, black shows ${css(albedoFor(0, m, w.place).shown)} there`;
      console.log(`${css(w.target)} @ ${tidy(w.text)}: paint ${css(a.hex)}, shows ${css(a.shown)} · ${a.reach === 'ok' || a.reach === 'near' ? a.reach : a.reach.toUpperCase()}${why}${a.reach === 'ok' ? ` (albedo ± ${Math.max(1, Math.round(a.err))})` : ''}${snap}`);
      const [L, A, B] = hexToOklab(w.target);
      for (const r of ramps) {
        const rows = placed(() => rampShown(r.list, m, w.place)).map((/** @type {any} */ q) => { const l = hexToOklab(q.shown); return { ...q, d: Math.hypot(l[0] - L, l[1] - A, l[2] - B) * 100 }; }).sort((/** @type {any} */ p, /** @type {any} */ q) => p.d - q.d);
        console.log(`  nearest step: ${r.name}[${rows[0].step}] ${css(rows[0].albedo)} shows ${css(rows[0].shown)} (dE ${rows[0].d.toFixed(1)})`);
      }
    }
    if (!wants.length) for (const r of ramps) {
      console.log(`${r.name} @ ${tidy(r.text)}`);
      for (const q of placed(() => rampShown(r.list, m, r.place))) console.log(`  [${String(q.step).padStart(2)}] ${css(q.albedo)} shows ${css(q.shown)}${q.snap ? ` · palette ${css(q.snap.hex)} (margin ${q.snap.margin.toFixed(3)})` : ''}`);
    }
    if (!m.giGiven && Math.max(...Array.from(m.gi)) > 0) console.log(`(bounce light on the play plane taken as gi.sky × gi.far = ${Array.from(m.gi).map((v) => v.toFixed(2)).join(' ')}; --gi gives the real one)`);
  } finally { await s.stop(); }
  return 0;
}

/** The range of every plane. @param {string[]} pos @param {any} opt */
async function planes(pos, opt) {
  if (!pos[0]) throw new UsageError('missing <main.js>');
  if (!fs.existsSync(pos[0])) throw new UsageError(`no such file: ${pos[0]}`);
  const s = await openScene(pos[0], { params: queryOf(opt), t: opt.t === undefined ? undefined : num(opt.t, 't'), timeout: num(opt.timeout, 'timeout', 60) });
  try {
    const m = lightModel(s.env, { depth: s.depth, width: s.W, height: s.H, layers: s.layers }), wide = Math.max(...s.layers.map((/** @type {any} */ l) => l.name.length));
    for (const l of [...s.layers].sort((/** @type {any} */ a, /** @type {any} */ b) => a.z - b.z)) {
      const r = shownRange(m, { layer: l.name }), sky = l.z >= SKY_SNAP_Z;
      console.log(`${l.name.padEnd(wide)}  z ${l.z.toFixed(2)}  ${sky ? 'unlit: shows what is painted' : `${css(r.dark)} … ${css(r.light)}`}`);
    }
  } finally { await s.stop(); }
  return 0;
}

/** Three starting palettes on one sheet (HELP, start). @param {string[]} args @param {any} opt */
function start(args, opt) {
  const subject = args.join(' ').trim(), key = opt.key, hues = opt.hues === undefined ? undefined : String(opt.hues).split(',').map(Number);
  if (!subject) throw new UsageError('start needs the subject in words: tone.mjs start "a kingfisher in the reeds" --light "fog, early"');
  if (key !== undefined && !['high', 'mid', 'low'].includes(key)) throw new UsageError(`--key expects high, mid or low (got "${key}")`);
  if (hues && !hues.every(Number.isFinite)) throw new UsageError(`--hues expects degrees, 140 or 140,20 (got "${opt.hues}")`);
  const seed = opt.seed === undefined ? undefined : num(opt.seed, 'seed'), sheet = String(opt.sheet ?? 'start.png');
  if (seed !== undefined && !Number.isInteger(seed)) throw new UsageError(`--seed expects a whole number, got "${opt.seed}"`);
  checkOutputs([['--sheet', sheet, '.png']]);
  const three = startPalettes(subject, { light: opt.light ? String(opt.light) : '', key, hues, seed });
  const file = paletteSheet(three, path.resolve(sheet));
  three.forEach((p, i) => {
    console.log(`${i + 1}  ${p.name} · ${p.scheme.key} key · of its colours ${Math.round(p.bands[0] * 100)} % orange to brown, ${Math.round(p.bands[1] * 100)} % teal to blue${p.common ? ': THE USUAL PAIR' : ''}\n   ${p.why}`);
    console.log(`   const C = hueScheme({ a: ${p.row.a}, b: ${p.row.b}, c: ${p.row.c}, light: ${p.row.light}, chroma: [${p.row.chroma.join(', ')}] }, { key: '${p.scheme.key}' });`);
    if (opt.json) console.log(`   ${JSON.stringify({ palette: { ramps: Object.fromEntries(['a', 'b', 'c', 'sky', 'accent'].map((k) => [k, /** @type {any} */ (p.scheme)[k].map(css)])) } })}`);
  });
  console.log(`tone: ${path.relative(process.cwd(), file)}: choose one, or mix them, and write into DECISIONS.md why this one and not orange and blue`);
  return 0;
}

/** options each command takes, beside --params, --extra and --timeout */
const TAKES = { start: ['light', 'key', 'hues', 'seed', 'sheet', 'json'], planes: ['t'], want: ['want', 'ramp', 'gi', 't'], fit: ['keep', 'out', 'colors', 'smooth', 'sheet', 'loop', 'frames', 't', 'env', 'hook', 'gpu'], report: ['loop', 'frames', 't', 'env', 'hook', 'gpu'] };

async function main() {
  const { pos, opt } = parseArgs(process.argv.slice(2), { bools: ['json'], multi: ['want', 'ramp', 'keep'], known: ['light', 'key', 'hues', 'seed', 'gi', 't', 'params', 'extra', 'timeout', 'out', 'colors', 'smooth', 'sheet', 'loop', 'frames', 'env', 'hook', 'gpu'] });
  if (opt.help) { console.log(HELP); return 0; }
  const cmd = ['fit', 'report', 'planes', 'start'].includes(pos[0]) ? pos[0] : 'want', args = cmd === 'want' ? pos : pos.slice(1);
  const lost = Object.keys(opt).filter((k) => ![...TAKES[cmd], 'params', 'extra', 'timeout'].includes(k) && !(Array.isArray(opt[k]) && !opt[k].length));
  if (lost.length) throw new UsageError(`${cmd === 'want' ? 'without fit, report or planes' : cmd}: --${lost[0]} belongs to another command`);
  if (cmd === 'start') return start(args, opt);
  return cmd === 'planes' ? planes(args, opt) : cmd === 'fit' ? fit(args, opt) : cmd === 'report' ? report(args, opt) : want(args, opt);
}

if (isMain(import.meta.url)) runMain(path.basename(fileURLToPath(import.meta.url), '.mjs'), main);
