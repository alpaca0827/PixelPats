#!/usr/bin/env node
// @ts-check
// shot — settled capture of a pixelcore page through the page contract (window.__px).
// See --help.

import fs from 'node:fs';
import { parseArgs, num, parseSize, parseXY, runMain, UsageError, fmtBytes, isMain, checkOutputs, pageFiles } from './lib/cli.mjs';
import { gotoPx, openPx, withParams, parseExtra, pageParams, H, sibling, ensureDirFor, loadTimeline, pageCounts, addCounts, countsLine, anyProblem, projectKind, isDelivery, printGate } from './lib/px.mjs';
import { DEFAULT_HOOK, BASE_NOTE } from './harness.mjs';
import { decodePNG } from './lib/png.mjs';
import { makeSheet, SHEET_MARK } from './refkit.mjs';
import { FONT_H, createImage, crop, drawText, fillRect, resizeNearest, saveImage, textWidth } from './lib/image.mjs';
import { NO_FIGURE, PROBE_VIEWS, isFigure, planePaints, probeAt, probeFrame, probeLines, shadeViews, sunInfo, swatchLines } from './lib/measure.mjs';
import { kitExpr, perfInTurn, perfLines, scriptOf } from './lib/perf.mjs';
import { figureRead } from './lib/region.mjs';
import { unitOfSize } from './lib/frame.mjs';

const HELP = `shot — settled PNG capture(s) of a page that implements the pixelcore page contract

  node scripts/shot.mjs <url> --out shot.png [options]

  <url>            page URL; relative URLs resolve against ${BASE_NOTE}
                   (serve.mjs is started for the current directory if nothing listens there)
  --out <png>      output file (required, unless only --probe, --swatch or --perf is asked). One view: written to --out exactly.
                   Several views: 'final' goes to --out, every other view to <out>_<view>.png (shot_depth.png ...)
  --probe <x,y[,w,h]>  MEASURE A PX (repeatable) of the internal frame, or a rect of it, from its paint to the screen:
                   the albedo · the light on it (albedo x light = the lit colour before haze, fx, bloom and the grade;
                   and in stops) · the colour before the palette snap · the palette entry it shows, and the SNAP
                   MARGIN: the entry it flips to first and how far the colour must move for that (dE: Oklab distance
                   x 100, 2 is just noticeable; a px with a small margin blinks under a light that breathes). A
                   second line has its plane and z, normal, material, baked occlusion, emissive byte and world px. A
                   rect prints p10 / p50 / p90 and its commonest colours. Alone it needs no --out and writes no file;
                   with --at or --vary there is a row per moment or variant. The same page prints the same bytes
  --swatch <plane> WHAT THE PAINTS OF A PLANE SHOW (repeatable): a layer or plane by name, or a depth (0.8). Every
                   colour painted on it (its commonest 24, as ramps dark to light) with its share, the colour it
                   shows there under the page's own fill, key, bounce, haze and grade, and the palette entry that
                   lands on; for a plane with modelled surfaces also turned to the key and away from it. Then which
                   paints the snap makes one: a step you painted that nobody sees. Lamps, cast shadows, shafts, fx
                   and bloom are left out (--probe has them, for one px). With --out also <out>_swatch-<plane>.png.
                   To find the paint for a colour you want instead: tone.mjs
  --perf           WHAT A FRAME COSTS in ms, a slow page apart from a busy machine: one tick, its frame and a wait for
                   the GPU, 240 times on each of 3 fresh visits (up to 8 while more still bring it down); the lowest
                   time of each tick counts. Prints p50 and p95, the page's own share and the GPU's, and whether the
                   machine was busy: how many frames a second it shows of the page at rest, and how far the visits are
                   apart. Then what the script time went to: the five dearest kits of the page's createLife by kind (or
                   by kit.name) with their number, the renderer, the page's own code: "painted: 6.1 ms (110 parts)".
                   To compare pages give several urls, or one and its variants (--vary base= --vary low=q=low):
                   they are visited in turn, so a difference holds on a busy machine too (one under 1 ms is not told).
                   --step, --t, --input and --cam set up every visit as they do a shot. Alone it needs no --out. ms per
                   light pass: __px.renderer.bench(); the frame rate: the perf step of harness.mjs
  --crop <x,y,w,h> cut every captured view to this rect (px of the internal frame). --scale enlarges it (default with
                   --crop: the factor that makes it 192 px tall or more). With --at and --vary the sheet is one of crops
  --strict         THE ERROR CHECK: exit 3 when the page logged a console error, threw, had a failed request or a GL
                   error. Every run prints the line "N console errors, N exceptions, N failed requests, N GL errors"
                   (GL errors are the ones Chrome reports for the page's WebGL context: no debug flag needed).
                   Two runs of "--t 0 --strict" with the same bytes are a still's error and determinism check
  --view <v,...>   renderer views, comma separated (default final): final prelut albedo depth normal emissive light ...
                   One is written to --out, of several each but final to <out>_<view>.png
  --vary <l=v>     a VARIANT (repeatable): label=<JSON LightEnv patch> (sent as env=<json>, see app.js) or
                   label=<extra URL params> ("a=1&b=2"); an empty value = the page as it is. Each variant is shot on
                   a fresh page to <out>_<label>.png (+ its views), and --out becomes a labelled SHEET of all of them.
                   Example: --vary base= --vary 'k2={"lights":{"k":2}}' --vary 'dim={"sun":{"intensity":0.6}}'
                   An env patch reaches the renderer's env, NOT a palette the page built at load. Lit ramps that
                   main.js mixes itself (mixRamps / litRamp) follow the patch when they are built below ENV from
                   withUrlEnv(ENV) values; the colors of blockoutScene (a page that reads a plan) follow the light in
                   plan.json, never the patch. A variant whose palette did not follow is the patched light through
                   the unpatched palette: to judge it, write the value into main.js (a plan's key, fill or haze: into
                   plan.json) and shoot again. The run says so in a note: with an unpatched variant beside the
                   patched ones (base=) it names the variants whose palette did not follow the patch, and stays
                   silent when all did
  --cols <n>       sheet columns with --vary and --at (default: up to 3; a sheet of --box crops: as many as fit 1920 px)
  --t <sec>        set scene time with <hook>.time(t) before capturing (films, stills)
  --step <n>       advance n fixed ticks with <hook>.step(n) before capturing (games: the state after n ticks of play;
                   --t on a scene without time() replays ticks with NO input)
  --input <file>   scripted input timeline (JSON, as record.mjs --input) applied before --step: a menu state, a hover,
                   the actor mid-jump
  --at <l=n>       several moments of ONE run (repeatable): label=ticks after load (with --input: the same timeline).
                   Each goes to <out>_<label>.png and --out becomes a labelled sheet of the WHOLE frames. One page,
                   stepped forward in order: much faster than one shot per state.
                   --at idle=10 --at hover=40 --at press=52 --at open=90
                   With --box <name>: also <out>_box-<name>.png, a labelled sheet of that box's crops, one cell per
                   moment: the contact sheet to read when the figure is small in the frame (a walk cycle, a pose set).
                   THE FIGURE CHECK PER STATE: when the scene reports actor boxes (boxes()), every moment's lit frame
                   is checked for each of them (the --box names, else up to 6). A page that reports its figures with
                   actorBoxFrom is asked for its own check (<hook>.figures(): the exact silhouette and part masks, the
                   same verdict round.mjs and record.mjs print), labelled "(exact masks)". Without masks the box is
                   cut in three along its longer side (refkit.mjs figure) and the line is labelled "(no masks: a
                   hint)": thin limbs and a patterned background mislead that cut. One line per figure and state,
                   then the states each figure fails in. A look, not a gate: the exit code does not change. --json
                   writes the rows beside --out (not the page's stats()). A boxes() row with a kind other than
                   'figure' ('prop', 'light', 'fx', 'far') is cropped when named and never judged as a figure.
                   In an --at run only the first --view is captured, and --wait, --page and the --bake report do
                   not apply.
  --cam <x,y>      camera position via <hook>.set({ cam })
  --scale <n>      integer nearest-neighbour upscale of the internal frame (default 1; with --crop see there)
  --seed <n>       seed URL param
  --hud            keep the HUD / UI drawn by drawUi (default: nohud=1 is added to the URL; --no-hud forces that)
  --live           do not add paused=1 (let the page run in real time until the capture)
  --page           also write the presented page screenshot (<out>_page.png, viewport size)
  --viewport <WxH> browser viewport (default 960x540)
  --json           also write the page's stats(), the capture facts and the --probe rows as JSON beside --out
                   (a.png -> a.json)
  --params <q>     the app's URL params, e.g. "demo=1&level=2" (--extra is the same option; node-run uses --params)
  --env <json>     a LightEnv patch for this shot, sent as env=<json> (one unlabelled --vary; the same note)
  --box <name>     also crop the first view to the actor box <name> from the scene's boxes() (__px.boxes(); margin
                   --box-margin px, default 12 at a frame whose shorter side is 360, scaled with the frame) and write <out>_box-<name>.png, enlarged to >= 192 px tall (repeatable).
                   With --at: one crop per moment, <out>_<label>_box-<name>.png (the box as it is at that tick), and
                   the sheet of them at <out>_box-<name>.png
  --bake           add baketime=1 and print the scene's enter time and per-stage bake ms (__px.bake())
  --wait <ms>      wait after ready before the capture (default 0)
  --hook <name>    page contract global (default ${DEFAULT_HOOK})
  --gpu <mode>     auto|hardware|swiftshader|... (see harness.mjs --help)
  --timeout <ms>   load / ready timeout (default 30000)

Defaults from the project: DECISIONS.md in the current folder names the deliverable. A game is shot after --step 60 (a
second of play: the hero placed, the kits running) unless --step, --t or --at says otherwise (--step 0: the load
frame); a UI is shot with --hud. The run says which default it took.
The browser's profile goes to the system's temp folder; TMPDIR=<dir> moves it.
With a budget clock (round.mjs --start) and --out under out/, deliver/ or dist/, the first line says whether this
capture is a SAFETY COPY or the FINAL CAPTURE.
URL params added: paused=1 (unless --live), nohud=1 (unless --hud), mute=1, t=<sec>, cam=x,y, seed=<n>.
Exit codes: 0 ok · 1 failure (no contract, capture failed) · 2 bad arguments · 3 the page threw uncaught exceptions
(with --strict: or logged a console error, had a failed request or a GL error).
`;

/**
 * A place in the internal frame, as typed: "x,y" (one px) or "x,y,w,h" -> [x, y, w, h], whole px.
 * @param {string} s @param {string} name the option, for the error @param {boolean} [point] false: a rect is wanted
 * @returns {[number, number, number, number]}
 */
export function parsePlace(s, name, point = true) {
  const p = String(s).trim().split(/[\s,]+/).map(Number);
  if (!(p.length === 4 || (point && p.length === 2)) || !p.every(Number.isInteger) || p[0] < 0 || p[1] < 0 || (p.length === 4 && (p[2] < 1 || p[3] < 1))) {
    throw new UsageError(`--${name} expects ${point ? 'x,y or ' : ''}x,y,w,h in whole px of the internal frame (e.g. ${point ? '120,88 or ' : ''}100,80,32,16), got "${s}"`);
  }
  return [p[0], p[1], p[2] ?? 1, p[3] ?? 1];
}

/**
 * Cut an image to a rect of the frame, enlarged by a whole factor.
 * @param {any} img the frame at 1x @param {number[]} r x, y, w, h @param {number} [scale] default: 192 px tall or more
 */
export function cutFrame(img, r, scale) {
  if (r[0] + r[2] > img.width || r[1] + r[3] > img.height) throw new UsageError(`--crop ${r.join(',')} is not inside the ${img.width}x${img.height} frame`);
  const c = crop(img, r[0], r[1], r[2], r[3]), k = scale ?? Math.max(1, Math.ceil(192 / c.height));
  return k > 1 ? resizeNearest(c, c.width * k, c.height * k) : c;
}

/**
 * The crop rect of an actor box in a captured image: the box (view px) grown by `margin`, times `scale`, clamped to
 * the image. null when it lies outside.
 * @param {{ vx: number, vy: number, w: number, h: number }} b @param {number} margin @param {number} scale
 * @param {number} W @param {number} H the image's size @returns {[number, number, number, number] | null} x, y, w, h
 */
export function boxRect(b, margin, scale, W, H) {
  const x0 = Math.max(0, Math.floor((b.vx - margin) * scale)), y0 = Math.max(0, Math.floor((b.vy - margin) * scale));
  const x1 = Math.min(W, Math.ceil((b.vx + b.w + margin) * scale)), y1 = Math.min(H, Math.ceil((b.vy + b.h + margin) * scale));
  return x1 <= x0 || y1 <= y0 ? null : [x0, y0, x1 - x0, y1 - y0];
}

/**
 * Write the --box crops of one captured image: <out>_box-<name>.png per box name, enlarged to 192 px tall or more.
 * Used by a single shot and by every --at moment (the crop then carries the moment's label: <out>_<label>_box-<name>.png).
 * @param {any[]} boxes the page's boxes() at this moment @param {string[]} names @param {string} imageFile the capture to cut
 * @param {string} out the file the crops are named after @param {{ margin?: number, scale: number, tag?: string }} o
 *   margin: view px round the box (default: 12 at a shorter side of 360, scaled with the frame, at least 4)
 * @returns {{ files: string[], crops: { name: string, file: string, width: number, height: number }[], missing: number }}
 *   crops: one row per crop written, with its box name; missing: names without a box or outside the view
 */
export function writeBoxCrops(boxes, names, imageFile, out, o) {
  const img = decodePNG(fs.readFileSync(imageFile));
  /** @type {string[]} */ const files = [];
  /** @type {{ name: string, file: string, width: number, height: number }[]} */ const crops = [];
  let missing = 0;
  const margin = Number.isFinite(o.margin) ? /** @type {number} */ (o.margin) : Math.max(4, Math.round(12 * unitOfSize(img.width / o.scale, img.height / o.scale)));
  for (const name of names) {
    const b = (boxes || []).find((/** @type {any} */ x) => x.name === name);
    if (!b) { console.error(`shot: --box ${name}: no such box${o.tag ? ` at ${o.tag}` : ''} (scene boxes(): ${(boxes || []).map((/** @type {any} */ x) => x.name).join(', ') || 'none — add a boxes(app) member to the scene'})`); missing++; continue; }
    const r = boxRect(b, margin, o.scale, img.width, img.height);
    if (!r) { console.error(`shot: --box ${name} is outside the view${o.tag ? ` at ${o.tag}` : ''} (view px ${b.vx},${b.vy})`); missing++; continue; }
    let c = crop(img, r[0], r[1], r[2], r[3]);
    const k = Math.max(1, Math.ceil(192 / c.height));
    if (k > 1) c = resizeNearest(c, c.width * k, c.height * k);
    const file = sibling(out, `_box-${name.replace(/[^\w.-]/g, '_')}`, 'png');
    saveImage(file, c);
    files.push(file);
    crops.push({ name, file, width: c.width, height: c.height });
    console.log(`shot: box ${name}${o.tag ? ` ${o.tag}` : ''} -> ${file} (${c.width}x${c.height}, x${k * o.scale} of view px ${b.vx},${b.vy} ${Math.round(b.w)}x${Math.round(b.h)})`);
  }
  return { files, crops, missing };
}

/**
 * The sheet of one box's crops over the moments of an --at run: one labelled cell per moment, every cell the size of
 * the largest crop, as many columns as fit `maxWidth` px unless `cols` says otherwise.
 * @param {{ file: string, label: string, width: number, height: number }[]} crops in moment order
 * @param {{ cols?: number, maxWidth?: number }} [o]
 * @returns {{ img: any, cols: number, cell: [number, number] }}
 */
export function boxSheet(crops, o = {}) {
  const cw = Math.max(...crops.map((c) => c.width)), ch = Math.max(...crops.map((c) => c.height));
  const cols = Math.max(1, Math.min(crops.length, o.cols || Math.floor(((o.maxWidth ?? 1920) - 6) / (cw + 6)) || 1));
  return { img: makeSheet(crops.map((c) => ({ path: c.file, label: c.label, dims: false })), { cols, cell: [cw, ch], labels: true }), cols, cell: [cw, ch] };
}

/**
 * The lit-frame figure check of one moment: every figure box (the named ones, else up to 6, tallest first; isFigure:
 * a prop, a light or an fx box gets no row) read with figureRead on the captured frame. A box outside the frame is
 * `off` (not judged).
 * @param {{ width: number, height: number, data: Uint8Array }} img the captured lit frame @param {any[]} boxes the page's boxes() (view px)
 * @param {string[]} names the --box names ([] = all) @param {number} scale the capture's upscale @param {string} state the moment's label
 * @returns {{ name: string, ok: boolean, off?: boolean, worst?: string, parts?: any[], text: string }[]}
 */
export function figuresAt(img, boxes, names, scale, state) {
  const all = (boxes || []).filter((/** @type {any} */ b) => isFigure(b) && b.name && b.w > 0 && b.h > 0);
  const pick = names && names.length ? all.filter((/** @type {any} */ b) => names.includes(b.name)) : [...all].sort((/** @type {any} */ a, /** @type {any} */ b) => b.h * b.w - a.h * a.w).slice(0, 6);
  return pick.map((/** @type {any} */ b) => {
    const x = (b.vx ?? b.x) * scale, y = (b.vy ?? b.y) * scale, w = b.w * scale, h = b.h * scale;
    if (x + w <= 0 || y + h <= 0 || x >= img.width || y >= img.height) return { name: String(b.name), ok: true, off: true, text: 'off screen' };
    const r = figureRead(img, [x, y, w, h], { state });
    return { name: String(b.name), ok: r.ok, worst: r.worst, parts: r.parts, text: r.text.startsWith(`${state}: `) ? r.text.slice(state.length + 2) : r.text };
  });
}

/**
 * Every file a run writes beside --out, with the option that asks for it (checkOutputs takes them before the page is opened).
 * @param {string} out @param {{ views: string[], at?: string[], vary?: string[], box?: string[], swatch?: string[], page?: boolean, json?: boolean }} o at, vary: their labels
 * @returns {[string, string, string?][]}
 */
export function shotFiles(out, o) {
  const plain = (/** @type {string} */ s) => s.replace(/[^\w.-]/g, '_'), { box = [], swatch = [] } = o;
  /** @type {[string, string, string?][]} */ const files = [['--out', out, '.png']];
  const swatches = (/** @type {string} */ tag) => { for (const p of swatch) files.push([`--swatch ${p}`, sibling(out, `${tag}_swatch-${plain(p)}`, 'png')]); };
  const crops = (/** @type {string} */ of) => { for (const b of box) files.push([`--box ${b}`, sibling(of, `_box-${plain(b)}`, 'png')]); };
  /** what one page gives, named after `of` */
  const shots = (/** @type {string} */ of) => {
    if (o.views.length > 1) for (const v of o.views) if (v !== 'final') files.push([`--view ${v}`, sibling(of, `_${v}`, 'png')]);
    crops(of);
    if (o.page) files.push(['--page', sibling(of, '_page', 'png')]);
  };
  for (const l of o.at ?? []) { const f = sibling(out, `_${l}`, 'png'); files.push([`--at ${l}`, f]); crops(f); swatches(`_${l}`); }
  for (const l of o.vary ?? []) { const f = sibling(out, `_${l}`, 'png'); files.push([`--vary ${l}`, f]); shots(f); swatches(`_${l}`); if (o.json) files.push([`--json of ${l}`, sibling(f, '', 'json')]); }
  if (o.at?.length) crops(out); else if (!o.vary?.length) { shots(out); swatches(''); }
  if (o.json) files.push(['--json', sibling(out, '', 'json')]);
  return files;
}

/** A number the page contract sent (NaN arrives as the string "NaN"). @param {any} v */
const numOf = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN);

/**
 * The figure check of one moment from the page's own rows (<hook>.figures(): the lit-frame check with each actor's
 * exact silhouette and part masks, what round.mjs and record.mjs print). A figure with no px in the frame, or whose
 * box lies outside it, is `off` (not judged).
 * @param {any[]} list the page's figures() rows @param {any[]} boxes the page's boxes() (view px), to tell "off screen"
 * @param {string[]} names the --box names ([] = the first 6) @param {{ width: number, height: number }} frame the frame in view px
 * @returns {{ name: string, ok: boolean, off?: boolean, worst?: string, text: string, from: 'page' }[]}
 */
export function pageFigureRows(list, boxes, names, frame) {
  const none = new Set((boxes || []).filter((/** @type {any} */ b) => b && !isFigure(b)).map((/** @type {any} */ b) => String(b.name)));
  const all = (list || []).filter((f) => f && typeof f === 'object' && f.name && !none.has(String(f.name)));
  const pick = names && names.length ? all.filter((f) => names.includes(String(f.name))) : all.slice(0, 6);
  return pick.map((f) => {
    const name = String(f.name), b = (boxes || []).find((/** @type {any} */ x) => x && x.name === name);
    const outside = !!b && ((b.vx ?? b.x) + b.w <= 0 || (b.vy ?? b.y) + b.h <= 0 || (b.vx ?? b.x) >= frame.width || (b.vy ?? b.y) >= frame.height);
    if (outside || numOf(f.px) === 0) return { name, ok: true, off: true, text: 'off screen', from: /** @type {'page'} */ ('page') };
    const problems = Array.isArray(f.problems) ? f.problems.map(String) : [], edge = numOf(f.edge), sep = numOf(f.sep);
    const nums = [Number.isFinite(edge) ? `edge ${Math.round(100 * edge)} %` : '', Number.isFinite(sep) ? `sep ${sep.toFixed(2)}` : ''].filter(Boolean).join(', ');
    const ok = !!f.ok, short = problems.map((p) => p.split('(')[0].trim()).filter(Boolean);
    return { name, ok, worst: ok ? undefined : (short[0] || 'the lit check').split(':')[0], text: ok ? nums || 'the lit check passes' : `${short.join(' · ') || 'fails the lit check'}${nums ? ` (${nums})` : ''}`, from: /** @type {'page'} */ ('page') };
  });
}

/** How a figure verdict was reached, as printed. @param {string | undefined} from 'page' | 'frame' */
export const figureSource = (from) => (from === 'page' ? ' (exact masks)' : from === 'frame' ? ' (no masks: a hint)' : '');

/**
 * The closing lines of the per-state figure check: per figure, in how many of its states it reads and which fail.
 * A row's `from` says where its verdict came from: 'page' (the page's exact masks) or 'frame' (the box cut in three
 * on the captured frame: a hint, and the line says what misleads it).
 * @param {{ name: string, label: string, ok: boolean, off?: boolean, worst?: string, from?: string }[]} rows @returns {string[]}
 */
export function figureSummary(rows) {
  /** @type {string[]} */ const out = [];
  for (const name of [...new Set(rows.map((r) => r.name))]) {
    const mine = rows.filter((r) => r.name === name && !r.off), bad = mine.filter((r) => !r.ok);
    if (!mine.length) { out.push(`figure ${name}: off screen at every moment (not judged)`); continue; }
    const from = mine[0].from, src = figureSource(from);
    const tail = from === 'frame' ? ' — thin limbs and a patterned background mislead the cut in three: report the figure with actorBoxFrom and this check uses its exact masks (ref.mjs characters 0.6); ' + NO_FIGURE
      : ` — a figure is judged in every state it shows (characters.md); ${NO_FIGURE}`;
    out.push(bad.length ? `figure ${name}${src}: DOES NOT READ in ${bad.length} of ${mine.length} state(s): ${bad.map((r) => `${r.label} (${r.worst})`).join(', ')}${tail}`
      : `figure ${name}${src}: reads in all ${mine.length} state(s)`);
  }
  return out;
}

/**
 * What a shot takes from the project's deliverable when the command line does not say: a game is shot after 60 ticks
 * (at tick 0 no kit has run and a hero placed by its controller is not drawn yet); a UI is shot with its HUD.
 * @param {string | null} kind the deliverable DECISIONS.md names (lib/kind.mjs), null without one
 * @param {{ step?: any, t?: any, at?: number, hud?: boolean }} given the options as typed (undefined = not given)
 * @returns {{ step: number | undefined, hud: boolean, notes: string[] }}
 */
export function shotDefaults(kind, given) {
  /** @type {string[]} */ const notes = [];
  let step = given.step !== undefined ? Number(given.step) : undefined, hud = !!given.hud;
  if (kind === 'game' && given.step === undefined && given.t === undefined && !given.at) {
    step = 60;
    notes.push('kind game (DECISIONS.md): shot after --step 60, a second of play (--step 0 for the load frame)');
  }
  if (kind === 'ui' && given.hud === undefined) {
    hud = true;
    notes.push('kind ui (DECISIONS.md): shot with --hud (--no-hud for the backdrop alone)');
  }
  return { step, hud, notes };
}

/** In the page: one number for every registered palette's colours (the palette module the page itself loaded), or null. @param {string} h */
const paletteSigExpr = (h) => `(async () => { try { void ${h}; const u = performance.getEntriesByType('resource').map((r) => r.name).find((n) => /\\/gfx\\/palette\\.js(\\?|$)/.test(n)); if (!u) return null; const m = await import(u); const s = JSON.stringify(m.paletteNames().map((n) => [n, Array.from(m.getPalette(n) || [])])); let x = 2166136261; for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619); return String(x >>> 0) } catch (e) { return null } })()`;

/**
 * In the page: what a probe needs beside the views (lib/measure.mjs probeFrame): the palette in use with its colours
 * and the material table (from the modules the page itself loaded; a page bundled into one file has none to read), the
 * share of a second palette, the z of the flat framing band, the camera and the layers.
 * @param {string} h the page contract global as an expression
 */
export const probeInfoExpr = (h) => `(async () => { const x = ${h}, r = x.renderer || null, e = (r && r.environment) || {}, sunInfo = ${sunInfo};
  const load = (re) => { const u = performance.getEntriesByType('resource').map((q) => q.name).find((n) => re.test(n)); return u ? import(u) : null; };
  const out = { renderer: !!(r && typeof r.capture === 'function'), palette: null, mix: 0, frameZ: 0, cam: null, layers: null, materials: null, sun: sunInfo(e.sun) };
  try { const p = e.palette, m = typeof p === 'string' ? await load(/\\/gfx\\/palette\\.js(\\?|$)/) : null, c = m ? m.getPalette(p) : p && typeof p !== 'string' ? p : null;
    out.palette = p ? { name: typeof p === 'string' ? p : null, colors: c ? Array.from(c, Number) : null } : null; out.mix = e.paletteB ? Number(e.paletteMix) || 0 : 0; } catch (err) { }
  try { const f = e.frame; out.frameZ = !f ? 0 : f.length >= 3 || !Number.isFinite(f.z) ? r.depth.frameZ : f.z; } catch (err) { }
  try { const s = x.state ? x.state() : null, c = s && s.cam; out.cam = c && Number.isFinite(+c.x) ? { x: +c.x, y: +c.y || 0 } : null; } catch (err) { }
  try { out.layers = x.layers ? x.layers() : null; } catch (err) { }
  try { const m = await load(/\\/gfx\\/material\\.js(\\?|$)/); if (m) { out.materials = []; for (let i = 0; i < m.materialCount(); i++) out.materials.push(m.materialProps(i)); } } catch (err) { }
  return out; })()`;

/**
 * In the page: what paints show at a place under the light in use, by the engine the page runs (gfx/shade.js
 * lightModel and rampShown): per paint, one row per facing; null when that engine has no such module.
 * @param {string} h the page contract global as an expression
 * @param {{ paints: { k: number, mat: number }[], facings: string[], where: { layer?: string, z?: number }, gi: number | null }} o
 */
const swatchExpr = (h, o) => `(async () => { const x = ${h}, r = x.renderer, o = ${JSON.stringify(o)};
  const u = performance.getEntriesByType('resource').map((q) => q.name).find((n) => /\\/gfx\\/shade\\.js(\\?|$)/.test(n)), S = u ? await import(u) : null;
  if (!S || !S.rampShown || !S.lightModel) return null;
  const m = S.lightModel(r.environment, { layers: x.layers ? x.layers() : [], depth: r.depth, width: r.width, height: r.height, ...(o.gi === null ? {} : { gi: S.giFromView(o.gi) }) });
  return o.paints.map((p) => o.facings.map((facing) => S.rampShown([p.k], m, { ...o.where, facing, mat: p.mat })[0])); })()`;

/**
 * The picture of a swatch: a row per ramp, a column per paint: the paint, then per facing what it shows and the entry.
 * @param {ReturnType<typeof planePaints>} P @param {{ shown: number, snap: { hex: number } | null }[][]} rows
 */
export function swatchImage(P, rows) {
  const title = `${P.name}: the paint, then per facing what it shows and, under it, the palette entry`;
  const w = 48, gap = 4, paintH = 24, showH = 16, left = 76, top = 6 + 2 * (FONT_H + 2), cell = paintH + P.facings.length * (2 * showH + gap) + 2 * FONT_H + 12;
  const cols = Math.max(...P.ramps.map((r) => r.paints.length)), im = createImage(Math.max(left + cols * (w + gap) + 6, textWidth(title) + 12), top + P.ramps.length * cell, [24, 24, 28, 255]);
  const rgb = (/** @type {number} */ k) => [k >> 16, (k >> 8) & 255, k & 255, 255];
  drawText(im, 6, 5, title, [230, 230, 230, 255]);
  let i = 0;
  P.ramps.forEach((r, ri) => {
    const y0 = top + ri * cell;
    drawText(im, 6, y0 + 8, r.name, [230, 230, 230, 255]);
    P.facings.forEach((f, k) => drawText(im, 6, y0 + paintH + gap + k * (2 * showH + gap) + 12, f, [160, 160, 170, 255]));
    r.paints.forEach((p, j) => {
      const x = left + j * (w + gap), q = rows[i++];
      fillRect(im, x, y0, w, paintH, rgb(p.k));
      q.forEach((c, k) => { const y = y0 + paintH + gap + k * (2 * showH + gap); fillRect(im, x, y, w, showH, rgb(c.shown)); fillRect(im, x, y + showH, w, showH, rgb(c.snap ? c.snap.hex : c.shown)); });
      const y1 = y0 + cell - 2 * FONT_H - 9;
      drawText(im, x, y1, `#${p.k.toString(16).padStart(6, '0')}`, [160, 160, 170, 255]);
      if (p.note) drawText(im, x, y1 + FONT_H + 1, p.note.replace('material', 'mat').slice(0, 8), [160, 160, 170, 255]);
    });
  });
  return im;
}

/**
 * The note of a run that sent an env patch (--vary label={json}, --env): the patch reaches the renderer, not a
 * palette the page built at load. With the palettes of the run at hand (`sig`: one value per variant, null = not
 * read) and an unpatched variant among them, only the patched variants whose palette equals the unpatched one are
 * named, and a run in which every palette followed its patch gets no note.
 * @param {{ label: string, patched: boolean, sig?: string | null }[]} variants @returns {string} '' = nothing to say
 */
export function envPatchNote(variants) {
  const patched = variants.filter((v) => v.patched);
  if (!patched.length) return '';
  const SNAP = '(litClamp, the key, ambient, fog, grade) is snapped through the unpatched palette. ';
  const HOW = 'Where the lit ramps of the palette are built for that light (mixRamps, litRamp; a page that reads a plan: the colors of blockoutScene, from the light in plan.json), '
    + 'the same change made in the code with the ramps rebuilt gives another frame. To judge a variant, make the change in main.js (a plan\'s key, fill or haze: in plan.json) and shoot again; '
    + 'or mix the ramps below ENV from withUrlEnv(ENV) values and the sweep rebuilds them (ref.mjs framework 9)';
  const base = variants.find((v) => !v.patched && v.sig);
  if (base && patched.every((v) => v.sig)) {
    const stale = patched.filter((v) => v.sig === base.sig);
    if (!stale.length) return '';
    return `note: the palette of ${stale.map((v) => v.label).join(', ')} is the palette of ${base.label} (no patch): the light a patch changes ${SNAP}${HOW}`;
  }
  return `note: an env patch reaches the renderer, not a palette that main.js built at load; the light it changes ${SNAP}${HOW}`;
}

async function main() {
  const { pos, opt } = parseArgs(process.argv.slice(2), { bools: ['hud', 'live', 'page', 'json', 'bake', 'strict', 'perf'], multi: ['vary', 'box', 'at', 'probe', 'swatch'],
    known: ['out', 'crop', 'view', 't', 'step', 'cam', 'scale', 'seed', 'viewport', 'extra', 'params', 'env', 'wait', 'hook', 'gpu', 'timeout', 'cols', 'input', 'box-margin'] });
  if (opt.help) { console.log(HELP); return 0; }
  const url = pos[0];
  if (!url) throw new UsageError('missing <url>');
  const probes = opt.probe.map((/** @type {string} */ p) => parsePlace(p, 'probe')), cropRect = opt.crop !== undefined ? parsePlace(opt.crop, 'crop', false) : null;
  if (cropRect && opt.box.length) throw new UsageError('--crop and --box: pick one');
  if (pos.length > 1 && !opt.perf) throw new UsageError(`one <url>, got ${pos.length} (${pos.slice(0, 3).join(' ')}): several are for --perf`);
  if (opt.perf && opt.at.length) throw new UsageError('--perf measures from one state on: --step <n> in place of --at');
  if (opt.perf && opt.live) throw new UsageError('--perf steps the page itself: leave out --live');
  const beside = ['vary', 'out', 'probe', 'swatch'].find((k) => opt[k] && opt[k].length);
  if (pos.length > 1 && beside) throw new UsageError(`several urls are for --perf alone: leave out --${beside}`);
  if (!opt.out) {
    // a run that only measures writes no picture: what only a picture has is an error, not ignored
    if (!probes.length && !opt.swatch.length && !opt.perf) throw new UsageError('missing --out <png>');
    const lost = ['view', 'crop', 'page', 'json', 'cols'].filter((k) => opt[k] !== undefined && opt[k] !== false).concat(opt.box.length ? ['box'] : []);
    if (lost.length) throw new UsageError(`--${lost[0]} needs --out <png> (--probe, --swatch and --perf alone write no file)`);
  }
  // a capture into a hand-over folder says first what it is on the budget clock
  if (isDelivery(String(opt.out))) printGate('shot');
  const hook = opt.hook || DEFAULT_HOOK;
  /** the run reads or shoots the page (not --perf alone) */ const reads = !!opt.out || probes.length > 0 || opt.swatch.length > 0;
  const views = opt.out ? String(opt.view || 'final').split(',').map((s) => s.trim()).filter(Boolean) : [];
  /** no file over an input or over another one @param {{ at?: string[], vary?: string[] }} labels */
  const clear = (labels) => { if (opt.out) checkOutputs(shotFiles(String(opt.out), { views, box: opt.box, swatch: opt.swatch, page: !!opt.page, json: !!opt.json, ...labels }), [...pageFiles(url), opt.input]); };
  const scale = Math.max(1, Math.round(num(opt.scale, 'scale', 1))), cutScale = opt.scale !== undefined ? scale : undefined;
  const t = opt.t !== undefined ? num(opt.t, 't') : undefined;
  if (opt.step !== undefined) num(opt.step, 'step');
  if (opt.at.length && (opt.vary.length || opt.step !== undefined || t !== undefined)) throw new UsageError('--at is its own run: leave out --vary, --step and --t');
  // what the deliverable sets when the command line does not (a game: 60 ticks in; a UI: with its HUD)
  const dflt = shotDefaults(projectKind(), { step: opt.step, t: opt.t, at: opt.at.length, hud: opt.hud });
  for (const n of dflt.notes) console.log(`shot: ${n}`);
  const steps = dflt.step !== undefined ? Math.max(0, Math.round(dflt.step)) : undefined;
  const cam = opt.cam ? parseXY(opt.cam) : undefined;
  const timeline = opt.input ? loadTimeline(String(opt.input)) : null;
  const [vw, vh] = opt.viewport ? parseSize(opt.viewport, 'viewport') : [960, 540];
  const baseParams = {
    paused: !opt.live, nohud: !dflt.hud, mute: 1, t, cam: cam ? `${cam.x},${cam.y}` : undefined,
    seed: opt.seed, baketime: opt.bake ? 1 : undefined, ...pageParams(opt),
  };
  const boxMargin = opt['box-margin'] !== undefined ? num(opt['box-margin'], 'box-margin') : undefined;
  const t0 = Date.now();
  /** every file written, named again at the end @type {string[]} */ const wrote = [];
  const list = () => { for (const f of wrote) console.log(`shot: wrote ${f}`); };
  /** what every page of this run reported */
  const seen = { consoleErrors: 0, exceptions: 0, failed: 0, gl: 0 };
  /** The error line of the run and its exit code: a thrown exception is 3; --strict makes every count 3. @param {number} code */
  const verdict = (code) => {
    const bad = anyProblem(seen);
    console.log(`shot: ${countsLine(seen)}${opt.strict ? (bad ? ' — --strict: FAIL' : ' — --strict: OK') : ''}`);
    return seen.exceptions || (opt.strict && bad) ? 3 : code;
  };
  /**
   * One view of the page as the output wants it, written to `file`: the frame at --scale, or the --crop of it.
   * whole: the frame at `ws` times its size (what the figure check and the box crops read).
   * @param {any} page @param {string} view @param {string} file
   */
  const grab = async (page, view, file) => {
    ensureDirFor(file); wrote.push(file);
    if (!cropRect) { const buf = await page.capture(view, file, scale), img = decodePNG(buf); return { img, whole: img, ws: scale, bytes: buf.length }; }
    const whole = decodePNG(await page.capture(view)), img = cutFrame(whole, cropRect, cutScale);
    saveImage(file, img);
    return { img, whole, ws: 1, bytes: fs.statSync(file).size };
  };
  /**
   * The --probe and --swatch rows of the page as it stands, printed and returned.
   * @param {any} page @param {string} at the moment or the variant, '' for a single shot
   * @returns {Promise<{ probes: any[], swatches: any[] }>}
   */
  const measure = async (page, at) => {
    /** @type {{ probes: any[], swatches: any[] }} */ const out = { probes: [], swatches: [] };
    if (!probes.length && !opt.swatch.length) return out;
    const h = H(hook), tag = at ? `[${at}] ` : '', pre = `shot: probe ${tag}`;
    if (opt.live) await page.eval(`${h}.pause && ${h}.pause(true)`);   // every view of ONE frame
    const info = await page.eval(probeInfoExpr(h));
    if (!info.renderer) throw new Error(`--probe and --swatch need a page made with createApp (${hook}.renderer is missing)`);
    /** @type {Record<string, any>} */ const got = {};
    for (const v of opt.swatch.length ? [...PROBE_VIEWS, 'gi'] : PROBE_VIEWS) got[v] = decodePNG(await page.capture(v));
    const F = probeFrame(got, info), inside = probes.filter((r) => r[0] + r[2] <= F.W && r[1] + r[3] <= F.H);
    if (inside.length) F.shade = await shadeViews(inside, info.sun, { patch: (env) => page.eval(`${h}.set({ env: ${JSON.stringify(env)} })`), view: async () => decodePNG(await page.capture('shadow')) });
    if (probes.length && info.mix > 0) console.log(`${pre}two palettes are cross-fading (env.paletteMix ${info.mix}): the entries and margins below are those of "${F.name}" alone`);
    for (const r of probes) {
      if (r[0] + r[2] > F.W || r[1] + r[3] > F.H) throw new UsageError(`--probe ${r[2] === 1 && r[3] === 1 ? `${r[0]},${r[1]}` : r.join(',')} is not inside the ${F.W}x${F.H} frame`);
      const row = probeAt(F, r), [chain, ...facts] = probeLines(F, row);
      console.log(`${pre}${chain}${facts.map((l) => `\n${' '.repeat(pre.length)}${l}`).join('')}`);
      out.probes.push(at ? { at, ...row } : row);
    }
    for (const plane of opt.swatch.map(String)) {
      let P;
      try { P = planePaints(F, plane, got.gi); } catch (e) { throw e instanceof RangeError ? new UsageError(`--swatch: ${e.message}`) : e; }
      const named = (info.layers || []).some((/** @type {any} */ l) => l.name === plane);
      const rows = await page.eval(swatchExpr(h, { paints: P.ramps.flatMap((r) => r.paints), facings: P.facings, where: named ? { layer: plane } : { z: P.z }, gi: P.gi }));
      if (!rows) throw new Error('--swatch needs an engine with gfx/shade.js rampShown, loaded as modules: update the engine copy of the project (a page built into one file has none to ask)');
      const [head, ...rest] = swatchLines(P, rows);
      console.log(`shot: swatch ${tag}${head}\n${rest.map((l) => `shot: ${l}`).join('\n')}`);
      if (opt.out) {
        const file = sibling(opt.out, `${at ? `_${at}` : ''}_swatch-${plane.replace(/[^\w.-]/g, '_')}`, 'png');
        saveImage(file, swatchImage(P, rows)); wrote.push(file);
        console.log(`shot: swatch ${tag}-> ${file}`);
      }
      const { ramps, ...plain } = P;
      let i = 0;
      out.swatches.push({ ...(at ? { at } : {}), ...plain, ramps: ramps.map((r) => ({ name: r.name, paints: r.paints.map((p) => ({ paint: `#${p.k.toString(16).padStart(6, '0')}`, share: p.share, mat: p.mat, ...(p.note ? { note: p.note } : {}),
        shows: Object.fromEntries(rows[i++].map((/** @type {any} */ c, /** @type {number} */ k) => [P.facings[k], { shown: `#${c.shown.toString(16).padStart(6, '0')}`, entry: c.snap ? `#${c.snap.hex.toString(16).padStart(6, '0')}` : null }])) })) })) });
    }
    return out;
  };
  /** the rows measured as they go into the facts @param {{ probes: any[], swatches: any[] }[]} all */
  const measured = (all) => { const probesOf = all.flatMap((m) => m.probes), sw = all.flatMap((m) => m.swatches); return { ...(probesOf.length ? { probes: probesOf } : {}), ...(sw.length ? { swatches: sw } : {}) }; };
  /** --at label=ticks, in tick order */
  const ats = opt.at.map((/** @type {string} */ a) => {
    const eq = a.indexOf('=');
    const label = a.slice(0, eq), n = Number(a.slice(eq + 1));
    if (eq <= 0 || !/^[\w.-]+$/.test(label) || !(n >= 0)) throw new UsageError(`--at expects label=ticks (label: letters, digits, . _ -), got "${a}"`);
    return { label, n: Math.round(n) };
  }).sort((/** @type {any} */ a, /** @type {any} */ b) => a.n - b.n);
  if (ats.length) {
    clear({ at: ats.map((/** @type {any} */ a) => a.label) });
    const page = await openPx(withParams(url, baseParams), { hook, width: vw, height: vh, gpu: opt.gpu, timeout: num(opt.timeout, 'timeout', 30000) });
    /** @type {{ path: string, label: string }[]} */ const items = [];
    /** the figure check of every moment: one row per actor box and state */
    /** @type {{ name: string, label: string, tick: number, ok: boolean, off?: boolean, worst?: string, parts?: any[], text: string, from: string }[]} */ const figures = [];
    /** the --probe and --swatch rows of every moment @type {{ probes: any[], swatches: any[] }[]} */ const probed = [];
    /** the --box crops of every moment, per box name @type {Map<string, { file: string, label: string, width: number, height: number }[]>} */ const boxCrops = new Map();
    /** the tallest actor box seen, against the frame: a hint when no --box was asked @type {{ name: string, h: number, of: number } | null} */ let tallest = null;
    let code = 0;
    try {
      const h = H(hook);
      if (cam) await page.eval(`${h}.set && ${h}.set({ cam: ${JSON.stringify(cam)} })`);
      if (timeline) await page.eval(`${h}.input.timeline(${JSON.stringify(timeline)})`);
      let at = 0;
      for (const a of ats) {
        if (a.n > at) { await page.eval(`${h}.step(${a.n - at})`); at = a.n; }
        if (!opt.out) { await measure(page, a.label); continue; }
        const file = sibling(opt.out, `_${a.label}`, 'png');
        const { img, whole, ws } = await grab(page, views[0], file);
        console.log(`shot: ${a.label} (tick ${a.n}) -> ${file} (${img.width}x${img.height})`);
        items.push({ path: file, label: `${a.label} @${a.n}` });
        probed.push(await measure(page, a.label));
        const actors = (await page.eval(`(() => { try { return ${h}.boxes ? ${h}.boxes() : [] } catch (e) { return [] } })()`)) || [];
        for (const b of actors) if (b && b.h > 0 && (!tallest || b.h > tallest.h)) tallest = { name: String(b.name), h: Math.round(b.h), of: Math.round(whole.height / ws) };
        // --box: the actor's crop of THIS moment, <out>_<label>_box-<name>.png (the box moves with the actor)
        if (opt.box.length) {
          const cr = writeBoxCrops(actors, opt.box, file, file, { margin: boxMargin, scale, tag: `(${a.label})` });
          if (cr.missing) code = Math.max(code, 1);
          wrote.push(...cr.files);
          for (const c of cr.crops) { if (!boxCrops.has(c.name)) boxCrops.set(c.name, []); /** @type {any[]} */ (boxCrops.get(c.name)).push({ file: c.file, label: `${a.label} @${a.n}`, width: c.width, height: c.height }); }
        }
        // the figure check of THIS state, on the lit frame: the page's own check with exact masks when it has one,
        // else the box cut in three on the captured frame (a hint)
        if (views[0] === 'final') {
          const own = await page.eval(`(() => { try { return typeof ${h}.figures === 'function' ? ${h}.figures() : null } catch (e) { return null } })()`);
          const rows = Array.isArray(own) ? pageFigureRows(own, actors, opt.box, { width: whole.width / ws, height: whole.height / ws })
            : figuresAt(whole, actors, opt.box, ws, a.label).map((r) => ({ ...r, from: 'frame' }));
          for (const r of rows) {
            figures.push({ ...r, label: a.label, tick: a.n });
            console.log(`shot: figure ${r.name} [${a.label}]${figureSource(r.from)} ${r.off ? 'off screen (not judged)' : `${r.ok ? 'reads' : 'DOES NOT READ'} — ${r.text}`}`);
          }
        }
      }
      addCounts(seen, pageCounts(page));
    } finally { await page.close(); }
    if (!opt.out) return probesDone(verdict(code), ats.length);
    const first = decodePNG(fs.readFileSync(items[0].path));
    const cols = opt.cols ? Math.max(1, Math.round(num(opt.cols, 'cols'))) : Math.min(3, items.length);
    ensureDirFor(opt.out);
    saveImage(opt.out, makeSheet(items.map((it) => ({ ...it, dims: false })), { cols, cell: [first.width, first.height], labels: true }), { text: SHEET_MARK });
    // the sheet of each --box over the moments: the figure large enough to read, one cell per moment
    /** @type {string[]} */ const boxSheets = [];
    for (const [name, crops] of boxCrops) {
      const sh = boxSheet(crops, { cols: opt.cols ? Math.max(1, Math.round(num(opt.cols, 'cols'))) : undefined });
      const file = sibling(opt.out, `_box-${name.replace(/[^\w.-]/g, '_')}`, 'png');
      saveImage(file, sh.img, { text: SHEET_MARK });
      boxSheets.push(file); wrote.push(file);
      console.log(`shot: sheet of box ${name} -> ${file} (${crops.length} moment(s), ${sh.cols} column(s), cell ${sh.cell[0]}x${sh.cell[1]})`);
    }
    if (!opt.box.length && tallest && tallest.h * 4 < tallest.of) console.log(`shot: the figures are small in these cells (${tallest.name} is ${tallest.h} px of the frame's ${tallest.of}): --box ${tallest.name} adds a sheet of its crops, one enlarged cell per moment`);
    for (const line of figureSummary(figures)) console.log(`shot: ${line}`);
    if (opt.json) {
      const jf = sibling(opt.out, '', 'json');
      fs.writeFileSync(jf, JSON.stringify({ url, at: ats, views, scale, cam, files: items.map((it) => it.path), boxSheets, figures, ...measured(probed), page: seen }, null, 2));
      console.log(`shot: figure rows -> ${jf}`); wrote.push(jf);
    }
    code = verdict(code);
    wrote.push(opt.out); list();
    console.log(`shot: ${code ? 'DONE WITH PAGE ERRORS' : 'OK'} ${items.length} moment(s), sheet -> ${opt.out} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    return code;
  }
  if (opt.vary.length) {
    /** @type {{ label: string, params: Record<string, string>, patched: boolean }[]} */
    const variants = opt.vary.map((/** @type {string} */ v) => {
      const eq = v.indexOf('=');
      if (eq <= 0) throw new UsageError(`--vary expects label=<json or params>, got "${v}"`);
      const label = v.slice(0, eq), val = v.slice(eq + 1).trim();
      if (!/^[\w.-]+$/.test(label)) throw new UsageError(`--vary label "${label}" must be letters, digits, . _ -`);
      if (val.startsWith('{')) { try { JSON.parse(val); } catch (e) { throw new UsageError(`--vary ${label}: bad JSON (${/** @type {any} */ (e).message})`); } return { label, params: { env: val }, patched: true }; }
      const params = parseExtra(val);
      return { label, params, patched: params.env !== undefined || baseParams.env !== undefined };
    });
    clear({ vary: variants.map((v) => v.label) });
    const sweep = variants.some((v) => v.patched);
    let code = 0;
    /** @type {{ path: string, label: string }[]} */ const items = [];
    /** @type {{ label: string, patched: boolean, sig: string | null }[]} */ const pal = [];
    if (reads) for (const v of variants) {
      const file = opt.out ? sibling(opt.out, `_${v.label}`, 'png') : '';
      const c = await shootOne(withParams(url, { ...baseParams, ...v.params }), file, v.label, sweep);
      code = Math.max(code, c.code);
      items.push({ path: c.first, label: v.label });
      pal.push({ label: v.label, patched: v.patched, sig: c.sig });
    }
    if (opt.out) {
      const first = decodePNG(fs.readFileSync(items[0].path));
      const cols = opt.cols ? Math.max(1, Math.round(num(opt.cols, 'cols'))) : Math.min(3, items.length);
      ensureDirFor(opt.out);
      saveImage(opt.out, makeSheet(items.map((it) => ({ ...it, dims: false })), { cols, cell: [first.width, first.height], labels: true }), { text: SHEET_MARK });
    }
    const note = envPatchNote(pal);
    if (note) console.log(`shot: ${note}`);
    if (opt.perf) await measurePerf(variants.map((v) => ({ label: v.label, url: withParams(url, { ...baseParams, ...v.params }) })));
    code = verdict(code);
    if (!opt.out) return probesDone(code, variants.length);
    wrote.push(opt.out); list();
    console.log(`shot: ${code ? 'DONE WITH PAGE ERRORS' : 'OK'} sheet of ${items.length} variant(s) -> ${opt.out} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    return code;
  }
  clear({});
  const r = reads ? await shootOne(withParams(url, baseParams), opt.out, '', false) : { code: 0, files: 0, hw: false };
  if (baseParams.env !== undefined) console.log(`shot: ${envPatchNote([{ label: '--env', patched: true }])}`);
  if (opt.perf) await measurePerf(pos.map((/** @type {string} */ u) => ({ label: u, url: withParams(u, baseParams) })));
  const code = verdict(r.code);
  if (!opt.out) return probesDone(code, 1);
  list();
  console.log(`shot: ${code ? 'DONE WITH PAGE ERRORS' : 'OK'} ${r.files} file(s) in ${((Date.now() - t0) / 1000).toFixed(1)}s  [${r.hw ? 'hardware' : 'software'} WebGL2]`);
  return code;

  /** The last line of a run that only measured: no file and no time, so two runs print the same bytes. @param {number} code @param {number} n moments or variants */
  function probesDone(code, n) {
    const what = [probes.length ? `${probes.length * n} probe(s)` : '', opt.swatch.length ? `${opt.swatch.length * n} swatch(es)` : '', opt.perf ? 'perf' : ''].filter(Boolean).join(', ');
    console.log(`shot: ${code ? 'DONE WITH PAGE ERRORS' : 'OK'} ${what}, no file written`);
    return code;
  }

  /** What the command line asks of a page before it is read: camera, time, input, steps, a wait. @param {any} page */
  async function setUp(page) {
    const h = H(hook);
    if (cam) await page.eval(`${h}.set && ${h}.set({ cam: ${JSON.stringify(cam)} })`);
    if (t !== undefined) await page.eval(`${h}.time ? ${h}.time(${t}) : (() => { throw new Error('${hook}.time() is missing') })()`);
    if (timeline) await page.eval(`${h}.input && ${h}.input.timeline ? ${h}.input.timeline(${JSON.stringify(timeline)}) : (() => { throw new Error('${hook}.input.timeline() is missing') })()`);
    if (steps) await page.eval(`${h}.step ? ${h}.step(${steps}) : (() => { throw new Error('${hook}.step() is missing') })()`);
    if (opt.wait) await page.wait(num(opt.wait, 'wait'));
  }

  /** --perf: the pages in turn in one browser, each visit set up as for a shot. @param {{ label: string, url: string }[]} list */
  async function measurePerf(list) {
    const o = { hook, width: vw, height: vh, gpu: opt.gpu, timeout: num(opt.timeout, 'timeout', 30000) }, page = await openPx(list[0].url, o);
    try {
      let open = true;   // the first page is up already
      const rows = await perfInTurn(list.map((p) => ({ label: p.label, visit: async () => {
        if (!open) await gotoPx(page, p.url, o);
        open = false;
        await setUp(page);
        return page.perfWait();
      } })));
      // where the script time goes: a visit of its own, since the clocks cost something too
      for (let i = 0; i < list.length; i++) {
        await gotoPx(page, list[i].url, o);
        await setUp(page);
        rows[i].script = scriptOf(await page.eval(kitExpr(hook), { timeout: 60000 }), rows[i].pageMs);
      }
      for (const line of perfLines(rows)) console.log(`shot: perf ${line}`);
      addCounts(seen, pageCounts(page));
      if (opt.json) {
        const jf = sibling(opt.out, '', 'json');
        fs.writeFileSync(jf, JSON.stringify({ ...(opt.vary.length ? {} : JSON.parse(fs.readFileSync(jf, 'utf8'))), perf: rows }, null, 2));
        if (opt.vary.length) { console.log(`shot: perf -> ${jf}`); wrote.push(jf); }
      }
    } finally { await page.close(); }
  }

  /**
   * Open one page, apply cam / t / step, capture every view.
   * @param {string} full @param {string} out @param {string} tag @param {boolean} palette also read the page's palettes (a sweep)
   */
  async function shootOne(full, out, tag, palette) {
  const page = await openPx(full, { hook, width: vw, height: vh, gpu: opt.gpu, timeout: num(opt.timeout, 'timeout', 30000) });
  let code = 0, firstFile = out;
  /** @type {string | null} */ let sig = null;
  try {
    const h = H(hook);
    await setUp(page);
    /** @type {any[]} */ const files = [];
    for (let i = 0; i < views.length; i++) {
      const v = views[i];
      // one view → --out exactly; several → 'final' at --out and every other view at <out>_<view>.png
      const file = views.length === 1 || v === 'final' ? out : sibling(out, `_${v}`, 'png');
      if (i === 0) firstFile = file;
      const { img, bytes } = await grab(page, v, file);
      files.push({ view: v, file, width: img.width, height: img.height, bytes });
      console.log(`shot: ${tag ? tag + ' ' : ''}${v} -> ${file} (${img.width}x${img.height}, ${fmtBytes(bytes)})`);
    }
    const probed = await measure(page, tag);
    if (opt.bake) {
      const b = await page.eval(`${h}.bake ? ${h}.bake() : null`);
      if (!b) console.log('shot: bake: no scene entry timed (is this page built with createApp?)');
      else {
        console.log(`shot: bake: scene "${b.scene}" enter ${b.enterMs} ms${b.stages.length ? `, bake ${b.totalMs} ms (${b.msPerScreen} ms per screen)` : ' (per-stage times need app.setLayers(baked) with the whole bakeScene result)'}`);
        for (const st of b.stages) console.log(`  ${st.name.padEnd(18)} ${String(st.ms).padStart(8)} ms`);
        for (const w of b.warnings) console.log(`  warning: ${w}`);
      }
    }
    if (opt.box.length) {
      const boxes = await page.eval(`${h}.boxes ? ${h}.boxes() : []`);
      const cr = writeBoxCrops(boxes, opt.box, firstFile, out, { margin: boxMargin, scale });
      wrote.push(...cr.files);
      if (cr.missing) code = Math.max(code, 1);
    }
    if (opt.page) {
      const file = sibling(out, '_page', 'png');
      await page.shot(file); wrote.push(file);
      files.push({ view: 'page', file, width: vw, height: vh });
      console.log(`shot: page -> ${file} (${vw}x${vh})`);
    }
    if (palette) { try { const v = await page.eval(paletteSigExpr(h)); sig = typeof v === 'string' ? v : null; } catch { sig = null; } }
    const counts = pageCounts(page);
    if (opt.json) {
      const stats = await page.eval(`(() => { try { return ${h}.stats ? ${h}.stats() : null } catch (e) { return { error: String(e) } } })()`);
      const jf = sibling(out, '', 'json');
      fs.writeFileSync(jf, JSON.stringify({ url: full, views, scale, t, step: steps, cam, files, ...(cropRect ? { crop: cropRect } : {}), ...measured([probed]), stats, gpu: page.gpu, errors: page.errors, page: counts }, null, 2));
      console.log(`shot: stats -> ${jf}`); wrote.push(jf);
    }
    addCounts(seen, counts);
    return { code, files: files.length, first: firstFile, hw: !!page.gpu?.hardware, sig };
  } finally {
    await page.close();
  }
  }
}

if (isMain(import.meta.url)) runMain('shot', main);
