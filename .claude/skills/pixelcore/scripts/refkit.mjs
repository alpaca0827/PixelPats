#!/usr/bin/env node
// @ts-check
// refkit — zero-dependency reference-art / screenshot analysis toolkit.
// Usage: node scripts/refkit.mjs <command> ... (see --help)

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { checkOutputs, isMain, tempBase, UsageError } from './lib/cli.mjs';
import {
  loadImage, saveImage, createImage, crop, resizeNearest, resizeBox, fitImage, blit, fillRect,
  drawText, textWidth, strokeRect, parseColor, toHex, srgbToLinear, linearToSrgb, rgbToOklab, imageToOklab, FONT_H, FONT_W,
} from './lib/image.mjs';
import { readPngText } from './lib/png.mjs';
import { extractPalette, buildRamps, parsePalette, quantizeImage, lumaStats } from './lib/quant.mjs';
import { analyzeGrid, edgeProfiles, phaseAt } from './lib/grid.mjs';
import { ffmpegBin } from './lib/ffmpeg.mjs';
import { regionRead, regionCompare, objectRepetition, stampedObjects, figureRead, REGION } from './lib/region.mjs';
import { regionName } from './lib/coverage.mjs';
import { unitSize, gridFor, areaSize } from './lib/frame.mjs';

const HELP = `refkit — image analysis for pixel-art references and game screenshots (zero dependencies)

  node scripts/refkit.mjs <command> [args] [--options]

Any image format works as input (non-PNG is converted through ffmpeg). Outputs are PNG.
"L" / luminance is Oklab lightness (perceptual, 0-1; printed x100). dE is Oklab distance x100 (~2 = just noticeable).
--rect x,y,w,h (info, palette, stats, compare, frames, blink) reads only that part of the picture, in its own px. To
read ONE px of a page (its paint, its light, its palette entry): shot.mjs --probe x,y.

Commands
  info <img> [--rect x,y,w,h] [--json]
      Dimensions, mean colour, luminance percentiles, chroma, dark/bright share, unique colours.

  grid <img> [--min 2] [--max 48] [--top 5] [--json]
      Estimate the pixel-art block size (image px per art pixel; may be fractional) with
      strength (0-1 share of edge energy locked to the lattice), SNR, per-axis values,
      lattice coherence and the implied native resolution.

  downsample <img> <out.png> --scale S [--scale-y Sy] [--mode mode|median|center]
             [--offset auto|X,Y] [--inset 0.15]
      Reduce to native pixel-art resolution: one output pixel per SxS block (fractional S ok),
      taking the dominant colour (mode), per-channel median, or the centre sample.
      --offset: lattice origin in px (auto = estimated from edge phase).

  palette <img> [--n 32] [--accents 0] [--rect x,y,w,h] [--out palette.json] [--swatch swatch.png] [--seed 1] [--json]
      k-means (k-means++ seeding, deterministic) in Oklab. Hex colours with pixel share,
      grouped into ramps (neutrals + hue groups, dark -> light). --accents K reserves K of the
      n slots for small but distinct colours (glows, HUD reds) that share-weighted k-means drops.

  quantize <img> <out.png> --palette palette.json [--dither none|bayer2|bayer4|bayer8] [--strength 1]
      Map every pixel to the nearest palette colour (Oklab). Palette file: refkit palette.json,
      a JSON array of hex strings, or a text file with one hex per line.

  crop <img> <out.png> <x> <y> <w> <h> [--scale N]     (or: crop <img> <out.png> --rect x,y,w,h)
      Crop a region; --scale N enlarges it N x with nearest-neighbour.

  resize <img> <out.png> (--by F | --to WxH | --width W) [--filter nearest|box]
      Resize. Default filter: nearest when enlarging, box (area average) when shrinking.

  sheet <out.png> <img...> [--cols N] [--cell WxH | --scale N | --width W] [--labels] [--names a,b,..] [--label-path]
        [--bg #111] [--pad 6]
      Contact sheet; each image letterboxed in a cell, label = file name. Cell size: --cell WxH, or --scale N (the
      FIRST image's size x N: --scale 1 keeps pixels 1:1, the way to judge pixel art), or --width W (the whole sheet
      W px wide, cells sized from the first image's aspect). Default cell: the first image's own aspect at
      the area of 320x180 (320x180 for a 16:9 image, which SHRINKS a 640x360 frame by half; 180x320 for an upright
      one); the size used is printed. Images are scaled into the cell by a whole number when the cell is >= 2x the
      image, else box-shrunk. --names gives one label per image (comma separated; implies --labels; shown as they are, without the size); --label-path
      labels with the parent folder + file name (iterations that are all called a.png).
      The OUTPUT comes FIRST. An existing <out.png> that refkit did not write as a sheet is never replaced (that is
      your first input when the output was named last): pick a new name, or --force. A missing input is an error.

  frames <video> <outdir> [--fps N] [--every N] [--scale W:H] [--start s] [--dur s] [--neighbor]
         [--prefix frame_] [--sheet out.png] [--cols N] [--cell WxH] [--max 48] [--rect x,y,w,h]
      Extract PNG frames with ffmpeg; --every N keeps every Nth frame (after --fps); --sheet also writes a labelled
      contact sheet (labels are the source frame numbers) of at most --max frames, spread over the clip. They replace the
      frames an earlier run left in <outdir> under that prefix.
  frames <folder of PNG frames> --sheet strip.png [--rect x,y,w,h] [--every N] [--max 48] [--cols N] [--cell WxH]
      The same sheet from frames that are there already (record.mjs --frames <dir>); no ffmpeg, nothing extracted. Of a
      folder that holds record's frames (f_00000.png ...) or those of frames (frame_0000.png ...) only they are read, of
      another every PNG but the sheets refkit made.
      A STRIP of one place through a clip: --rect 200,80,64,48 --max 6 --cols 6 (--rect cells are enlarged to 192 px
      tall or more).

  stats <img> [--cells 16x9 | --cols 16 --rows 9] [--rect x,y,w,h] [--chroma] [--json]
      Text tables of per-cell mean luminance (00-99) and mean colour (rrggbb): a numeric
      description of the light / colour layout. --chroma adds a chroma table.

  compare <a> <b> [--rect x,y,w,h] [--beside out.png [--scale N]] [--cells 16x9 | --boxes file] [--worst 8] [--json]
          [--diff out.png] [--size WxH] [--fit stretch|crop]
      Numeric similarity of two images (both box-resized to --size first; default: <a>'s own aspect at the area of
      320x180, which is 320x180 for any 16:9 picture and 180x320 for an upright one):
        layout dE      mean Oklab dE over a grid of ~2300 square cells in that aspect (64x36 at 16:9)
        palette dE     share-weighted symmetric nearest-neighbour distance between 16-colour k-means palettes
        hist overlap   intersection of soft-binned Oklab histograms (0-1)
        luminance      mean, p5/p25/p50/p75/p95, contrast (p95-p5) for each image
        chroma / sat   mean Oklab chroma, mean HSV saturation
        detail         mean Sobel magnitude of L at a shorter side of 360 px (edge density)
        dark / bright  share of pixels with L<0.2 / L>0.8
      score (0-100) = 100 * ( 0.30*max(0,1-layoutDE/25) + 0.20*max(0,1-paletteDE/12) + 0.10*histOverlap
                            + 0.15*max(0,1-lumDiff/0.20) + 0.10*chromaSim + 0.10*detailSim
                            + 0.05*max(0,1-(|dDark|+|dBright|)/0.5) )
        lumDiff   = mean |A-B| over (mean,p5,p25,p50,p75,p95) of L
        chromaSim = min/max ratio of mean chroma, detailSim = min/max ratio of edge density
      --rect compares one part of the two (px of <a>; when their sizes differ the same share of <b>, at least a px).
      --beside writes the two next to each other at the size of <a> (one over the other when wide), or the --rect of
      both, at a whole --scale (default: the largest that fits 1920x1080): a target picture beside your shot.
      --diff writes [A | B | dE heat-map] side by side (heat-map: black 0 -> yellow-white >= 30).
      --cells CxR prints WHERE they differ in place of the metrics: the difference of L per cell (B - A), then the
      --worst N cells (default 8, and --worst alone means --cells 16x9), worst first, each with its place in px of <a>,
      L p10 / p50 / p90 and the mean colour of both. A cell counts by the dE of its mean colours, or by the step of its
      darks (p10) or lights (p90) when that is larger: a mean can match while the tones do not.
      --boxes <file> prints the same row for each box you name, worst first (--worst N: only those), and draws the
      boxes into --beside. The file: name=x,y,w,h in px of <a>, one a line (# a comment), or the JSON of a page's boxes().
      Calibration: identical 100, palette-quantised copy ~97, mirrored ~86, hue-shift+brighten ~55, unrelated < 10.
      NOTE: compare measures mood (tone, palette, value layout), not content or craft. It saturates: below ~75
      means wrong mood/palette; above ~80 it stops tracking what a viewer sees. Use look.mjs for style metrics.

  plan <img> [--size WxH] [--planes 3] [--seed 1] [--out plan.json] [--sheet sheet.png] [--blockout out.png] [--forms] [--cam x]
  plan --brief brief.json [--size WxH] [--out plan.json] [--sheet …] [--blockout …]   ·   plan --template [--size WxH] [--kind game [--view above]]
      ANY input to a PLAN (assets/engine/world/blockout.js): depth planes, the big shapes of each plane as boxes,
      ellipses or short outlines with a form and a material, the palette as ramps, the key, fill, haze, local lights,
      mirror lines, what would move, and the regions the checks compare. From a picture of any kind and aspect (pixel
      art, a photo, a sketch, a screenshot) it is a first pass of GUESSES to read and correct; from a brief it is your
      answers with every default made explicit (--template prints an empty brief and the questions to answer; with
      --kind game the brief is a level: a scene two frames wide, a start, the ground as a cast: "slab" shape). Places
      are fractions of the scene, lengths fractions of the frame's shorter side: one plan builds at any --size.
      --sheet: the picture, the plan drawn over it and the blockout side by side · --blockout: the plan's first render
      (baked in Node, no browser). The blockout is FLAT by default: every shape a fill in its tone with the normal of
      its form kind, which is what a first pass is for (the masses, their tones, the planes, the light's layout).
      --forms paints it through the surface primitives instead (each material's pattern in its form's own u, v): a
      look at the plan's materials, heavy on a plan read from a picture, where every pattern is a guess (--flat is
      accepted and is the default). On the sheet the plan cell has the SCENE's proportions and each lamp's reach is a
      dotted ring. A scene larger than the frame: the blockout is ONE view of it, the plan's first view (the frame
      centred on its start); a white box in the plan cell marks it, and --cam <x> moves it (the camera's left edge, px
      of the scene). The problems plan-check would print are printed too, and after them the PLAN: lines; from a picture also
      what the eye goes to first in it (the squint test): that shape gets hero: true when it is the hero. Exit 1 when one
      is invalid: such a plan is written, but does not load.

  squint <picture> [--hero x,y,w,h] [--out sheet.png]
      The picture in seven greys, as an eye half shut sees it, and in one line what comes first: which shape, by how much,
      and with --hero whether that box wins. For a reference before you plan from it; a page: preview.mjs --squint.
  plan-check <plan.json>
      What a plan lacks or contradicts (missing: / invalid: / contradiction:), one line each. Exit 1 when there are any.
      Then what a plan that loads will still get wrong in the frame, as PLAN: lines (advice; they never change the
      exit code): the share of the first view each plane shows, ground in section over 12 % of the frame, a fill
      whose ambient is close to black, a shape moved by two rows, a figure under the height it reads at, and which
      named regions the first view of a scrolling scene holds.

  regions <render> [<ref>] --plan plan.json [--sheet out.png] [--view x,y,w,h] [--json]
      Every named region of the plan, the render against the reference: what the region is MADE OF, not its mean
      tone alone — edge direction (0 level, 90 upright), mark size (units: px as at a shorter side of 360), shade
      share, hairline share, edge density, L, hue — with the worst number and the PRIMITIVE that moves it (a form's
      pitch, a pattern's cell, a band cut, the key). Without <ref>: against what the plan says (tone, pattern cell).
      --sheet: per region, the whole of it and its middle at 4x, beside the reference's, worst first. --view: the
      part of the scene the render shows.
      Also prints whole shapes of one plan \`group\` that came out as twins. Exit 0 always: it is a look, not a gate.

  objects <img> [--json]
      With no plan: areas of the picture that repeat px for px at an offset (one object stamped several times).

  blink <a> <b> --out ab.gif [--rect x,y,w,h] [--scale N] [--hold 0.5]
      Two pictures in turn in one GIF (no ffmpeg): what differs jumps to the eye. The colours are exact while a picture and
      its label have 256 or fewer, else brought down to that many. Prints how many px differ and the box round them. --hold: seconds each is shown; --scale: whole factor (default: longer side <= 960).
  blink <folder of PNG frames> [--rect x,y,w,h] [--loop] [--ride vx,vy] [--worst 8] [--frame N] [--out tiles.png] [--json]
      One-frame BLINKS in a clip (record.mjs --frames <dir>): px that go to another colour at one frame and are back at
      the next (A-B-A). A thing that passes blinks each px once, a row of things that runs past (smoke of a train, a fence)
      once for each: --ride -6.53,0 goes along with it, so many px a frame, and counts only what jitters in it. A px that
      does it 3 times or more BOILS: it sits between two
      palette entries under a light that breathes (shot.mjs --probe gives its snap margin), or on an edge that
      jitters. Prints the counts, the --worst px and frames, and where the boil is. --out writes four tiles of one
      frame (--frame N, else the frame with the most blinks): the frame before | it | the frame after | the px that
      blink, in red. --loop: the last frame is followed by the first. Read it at a still camera (a moving one blinks
      px everywhere). A video is no input: its compression blinks px of its own.

  figure <shot.png> --box x,y,w,h [--state name] [--json]
      Do the px in the box stand off what is behind them in this one lit shot, part by part (the box is cut in
      three along its longer side)? Without the figure's own masks this is a HINT: it cannot tell the figure from
      another thing in the box. A page that reports its figures (actorBoxFrom) is judged with exact masks by
      shot.mjs --at, round.mjs and record.mjs: that verdict decides. One line per shot.

Unknown options are an error. Where the output is a positional (downsample quantize crop resize sheet frames),
--out <file> may be given instead; an output that is also an input is refused.

Exit codes: 0 ok · 1 a picture, video or folder of frames that cannot be read or is too short, ffmpeg missing for non-PNG
input, a plan with something wrong in it · 2 bad arguments, a file that is not there.
`;

const BOOL_FLAGS = new Set(['help', 'json', 'labels', 'label-path', 'neighbor', 'chroma', 'verbose', 'force', 'template', 'flat', 'forms', 'loop']);


/**
 * Options each command accepts (anything else is an error: a stray flag must never be read as a positional: in
 * `sheet --out x.png a.png b.png` the first image must stay an input). `out` is accepted wherever the output is a positional:
 * it is moved into that position (OUT_POS = index of the output positional).
 */
const COMMAND_OPTS = {
  info: ['rect', 'json'], grid: ['min', 'max', 'top', 'json'],
  downsample: ['scale', 'scale-y', 'mode', 'offset', 'inset', 'out'],
  palette: ['n', 'accents', 'rect', 'out', 'swatch', 'seed', 'json'],
  quantize: ['palette', 'dither', 'strength', 'out'],
  crop: ['scale', 'out', 'rect'], resize: ['by', 'to', 'width', 'filter', 'out'],
  sheet: ['cols', 'cell', 'scale', 'width', 'labels', 'names', 'label-path', 'bg', 'pad', 'out', 'force'],
  frames: ['fps', 'every', 'scale', 'start', 'dur', 'neighbor', 'prefix', 'sheet', 'cols', 'cell', 'max', 'rect', 'out'],
  stats: ['cells', 'cols', 'rows', 'rect', 'chroma', 'json'],
  compare: ['rect', 'cells', 'boxes', 'worst', 'json', 'beside', 'scale', 'diff', 'size', 'fit'],
  blink: ['rect', 'scale', 'hold', 'loop', 'ride', 'worst', 'frame', 'out', 'json'],
  plan: ['size', 'planes', 'out', 'sheet', 'blockout', 'brief', 'template', 'flat', 'forms', 'seed', 'cam', 'kind', 'view'], 'plan-check': [], squint: ['hero', 'out'],
  regions: ['plan', 'sheet', 'view', 'json'], objects: ['json'], figure: ['box', 'state', 'json'],
};
const OUT_POS = { downsample: 1, quantize: 1, crop: 1, resize: 1, sheet: 0, frames: 1 };
/** The files a command writes by name, with their ending (blink: a .gif of two pictures, a .png of a folder: it says so itself). @type {Record<string, [string, string?][]>} */
const OUT_OPTS = { palette: [['out', '.json'], ['swatch', '.png']], frames: [['sheet', '.png']], compare: [['beside', '.png'], ['diff', '.png']], blink: [['out']], plan: [['out', '.json'], ['sheet', '.png'], ['blockout', '.png']], squint: [['out', '.png']], regions: [['sheet', '.png']] };
/** The options that name a file to read. */
const IN_OPTS = { quantize: ['palette'], compare: ['boxes'], plan: ['brief'], regions: ['plan'] };

/**
 * Reject unknown options; turn `--out f` into the output positional of commands whose output is positional.
 * @param {string} cmd @param {{ pos: string[], opt: Record<string, any> }} args
 */
function checkArgs(cmd, args) {
  const ok = new Set(['help', 'verbose', ...(COMMAND_OPTS[cmd] || [])]);
  for (const k of Object.keys(args.opt)) {
    if (!ok.has(k)) fail(`unknown option --${k} for "${cmd}" (accepted: ${[...ok].filter((o) => o !== 'help' && o !== 'verbose').map((o) => '--' + o).join(' ') || 'none'})`);
  }
  const at = OUT_POS[cmd];
  if (at !== undefined && args.opt.out !== undefined) {
    if (args.opt.out === true || args.opt.out === '') fail('--out needs a file name');
    args.pos.splice(at, 0, String(args.opt.out));
    delete args.opt.out;
  }
  // never write over an input (the <outdir> of frames is a folder: cmdFrames looks after what lies in it)
  const out = at === undefined || cmd === 'frames' ? undefined : args.pos[at], ins = args.pos.filter((_, i) => i !== at && (at === undefined || cmd === 'sheet' || i === 0));
  /** @type {[string, any, string?][]} */ const outs = (OUT_OPTS[cmd] || []).map(([k, ends]) => [`--${k}`, args.opt[k], ends]);
  if (out !== undefined) outs.push([`the output (the ${at === 0 ? 'first' : 'second'} positional, or --out)`, out, '.png']);
  if (outs.some((q) => q[1] !== undefined)) checkOutputs(outs, [...ins.flatMap((f) => (isFolder(f) ? framesOf(f) : [f])), ...(IN_OPTS[cmd] || []).map((k) => args.opt[k])]);
  if (cmd === 'sheet' && out) checkSheetOutput(out, ins, !!args.opt.force);
}

/** --rect "x,y,w,h", or null without one. @param {any} v @returns {number[] | null} */
function rectOf(v) {
  if (v === undefined) return null;
  const r = String(v).split(/[\s,]+/).map(Number);
  if (r.length !== 4 || !r.every(Number.isFinite) || r[2] <= 0 || r[3] <= 0) fail(`--rect expects x,y,w,h (e.g. 120,80,200,100), got "${v}"`);
  return r;
}

/** The part of a picture --rect names, or all of it. @param {any} img @param {number[] | null} r @param {string} name the file, for the error */
function partOf(img, r, name) {
  if (!r) return img;
  if (r[0] < 0 || r[1] < 0 || r[0] + r[2] > img.width || r[1] + r[3] > img.height) fail(`--rect ${r.join(',')} is not inside ${name} (${img.width}x${img.height})`);
  return crop(img, r[0], r[1], r[2], r[3]);
}

/**
 * Two pictures, or the part of both --rect names, at one size: <b> is brought to the size of <a> first.
 * @param {string} fa @param {string} fb @param {number[] | null} rect px of <a>
 */
function samePart(fa, fb, rect) {
  const A = loadImage(fa), B = loadImage(fb), same = A.width === B.width && A.height === B.height;
  return { a: partOf(A, rect, fa), b: partOf(same ? B : resizeBox(B, A.width, A.height), rect, fb), note: same ? '' : ` (B was brought from ${B.width}x${B.height} to ${A.width}x${A.height})` };
}

/** PNG tEXt marker written into every sheet, so a later run may replace its own sheet but never another image. */
export const SHEET_MARK = { Software: 'pixelcore refkit sheet' };
/** Did refkit write this picture as a sheet? @param {string} file */
const isSheet = (file) => { try { return readPngText(fs.readFileSync(file)).Software === SHEET_MARK.Software; } catch { return false; } };   // (one that cannot be read is none)

/**
 * `sheet` takes the OUTPUT first. Refuse to write over an existing image that is not a sheet refkit made (the usual
 * cause: the output named last, so the first INPUT frame would be replaced), and refuse missing inputs.
 * @param {string} out @param {string[]} ins @param {boolean} force
 */
export function checkSheetOutput(out, ins, force) {
  const missing = ins.filter((f) => !fs.existsSync(f));
  if (missing.length) {
    const swapped = missing.length === 1 && missing[0] === ins[ins.length - 1] && fs.existsSync(out);
    fail(`sheet: input ${missing.join(', ')} does not exist${swapped ? ` — the OUTPUT goes first: refkit sheet ${missing[0]} ${[out, ...ins.slice(0, -1)].join(' ')}` : ''}`);
  }
  if (!force && fs.existsSync(out) && !isSheet(out)) {
    fail(`sheet: ${out} exists and is not a sheet refkit made; refusing to overwrite it (the OUTPUT is the FIRST ` +
      `positional: refkit sheet <out.png> <img...>). Name a new output, or pass --force to replace it.`);
  }
}

function parseArgs(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h') { opt.help = true; continue; }
    if (a.startsWith('--') && a.length > 2) {
      const eq = a.indexOf('=');
      const key = eq < 0 ? a.slice(2) : a.slice(2, eq);
      if (eq >= 0) opt[key] = a.slice(eq + 1);
      else if (BOOL_FLAGS.has(key)) opt[key] = true;
      else {
        if (i + 1 >= argv.length) fail(`option --${key} needs a value`);
        opt[key] = argv[++i];
      }
    } else pos.push(a);
  }
  return { pos, opt };
}

/** @param {string} msg @param {number} [code] 2: the arguments; 1: what is in a picture @returns {never} */
function fail(msg, code = 2) {
  console.error(`refkit: ${msg}`);
  process.exit(code);
}
/** What a file named by an option says; one that cannot be read as that is a bad argument. @template T @param {string} name @param {any} file @param {(text: string) => T} parse @returns {T} */
function readOption(name, file, parse) {
  try { return parse(fs.readFileSync(String(file), 'utf8')); } catch (e) { return fail(`--${name} ${file}: ${/** @type {any} */ (e).message}`); }
}
const num = (v, name, def) => {
  if (v === undefined) return def;
  const n = Number(v);
  if (!Number.isFinite(n)) fail(`--${name} expects a number, got "${v}"`);
  return n;
};
const parseSize = (v, name) => {
  const m = /^(\d+)[x:,](\d+)$/i.exec(String(v));
  if (!m) fail(`--${name} expects WxH, got "${v}"`);
  return [Number(m[1]), Number(m[2])];
};
const need = (pos, n, usage) => { if (pos.length < n) fail(`usage: refkit ${usage}`); };
const pct = (v, d = 1) => (v * 100).toFixed(d) + '%';
const f1 = (v) => (v * 100).toFixed(1);

// ------------------------------------------------------------------ info

function meanColor(img) {
  const one = resizeBox(img, 1, 1);
  return [one.data[0], one.data[1], one.data[2]];
}

function uniqueColors(img) {
  const seen = new Uint8Array(1 << 21);
  let n = 0, minA = 255;
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const k = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    if (!(seen[k >> 3] & (1 << (k & 7)))) { seen[k >> 3] |= 1 << (k & 7); n++; }
    if (d[i + 3] < minA) minA = d[i + 3];
  }
  return { n, minA };
}

function cmdInfo({ pos, opt }) {
  need(pos, 1, 'info <img> [--rect x,y,w,h]');
  const rect = rectOf(opt.rect), img = partOf(loadImage(pos[0]), rect, pos[0]);
  const st = lumaStats(imageToOklab(img));
  const mean = meanColor(img);
  const { n: uniq, minA } = uniqueColors(img);
  const res = {
    file: pos[0], ...(rect ? { rect } : {}), width: img.width, height: img.height, aspect: +(img.width / img.height).toFixed(4),
    meanColor: toHex(mean), uniqueColors: uniq, hasAlpha: minA < 255, luminance: st,
  };
  if (opt.json) return console.log(JSON.stringify(res, null, 2));
  console.log(`${pos[0]}${rect ? ` (the part ${rect.join(',')})` : ''}`);
  console.log(`  size          ${img.width} x ${img.height}  (aspect ${res.aspect}, ${(img.width * img.height / 1e6).toFixed(2)} MP)`);
  console.log(`  mean colour   ${res.meanColor}  rgb(${mean.join(', ')})`);
  console.log(`  unique cols   ${uniq}${minA < 255 ? `   (has alpha, min ${minA})` : ''}`);
  console.log(`  luminance L   mean ${f1(st.mean)}  p5 ${f1(st.p5)}  p25 ${f1(st.p25)}  p50 ${f1(st.p50)}  p75 ${f1(st.p75)}  p95 ${f1(st.p95)}  (x100)`);
  console.log(`  contrast      ${f1(st.contrast)} (p95-p5)`);
  console.log(`  chroma mean   ${f1(st.chromaMean)}`);
  console.log(`  dark share    ${pct(st.darkShare)} (L<0.2)   bright share ${pct(st.brightShare)} (L>0.8)`);
}

// ------------------------------------------------------------------ grid

function cmdGrid({ pos, opt }) {
  need(pos, 1, 'grid <img>');
  const img = loadImage(pos[0]);
  const res = analyzeGrid(img, { min: num(opt.min, 'min'), max: num(opt.max, 'max'), top: num(opt.top, 'top', 5) });
  if (opt.json) return console.log(JSON.stringify({ file: pos[0], ...res }, null, 2));
  const { rigid, local, runs, best } = res;
  console.log(`${pos[0]}  ${img.width} x ${img.height}`);
  console.log(`\n[1] rigid lattice test (edges phase-locked to one global grid): ${rigid.verdict.toUpperCase()}   noise floor ${rigid.noiseFloor.toFixed(3)}`);
  console.log('   #   scale  strength    snr   x-scale (str, coh)    y-scale (str, coh)    native res   note');
  rigid.candidates.forEach((c, i) => {
    const ax = (a) => `${a.scale.toFixed(3).padStart(7)} (${a.strength.toFixed(2)}, ${a.coherence.toFixed(2)})`;
    console.log(`  ${String(i + 1).padStart(2)} ${c.scale.toFixed(3).padStart(7)}  ${c.strength.toFixed(3).padStart(8)} ${c.snr.toFixed(1).padStart(6)}   ${ax(c.x)}   ${ax(c.y)}   ${`${c.native[0]}x${c.native[1]}`.padStart(10)}   ${c.note ?? ''}`);
  });
  console.log('      strength = share of edge energy locked to the lattice (1 = clean nearest-neighbour upscale, <0.1 = noise); coh = global/local coherence');
  if (local) {
    console.log(`\n[2] local cell size (${local.tiles} tiles of ${local.tile}px vote for their dominant period <= ${local.maxPeriod.toFixed(0)}px; chance support ~${pct(local.chance, 0)}):`);
    console.log('   #   scale   IQR            support   native res');
    local.clusters.forEach((c, i) => {
      console.log(`  ${String(i + 1).padStart(2)} ${c.scale.toFixed(2).padStart(7)}   ${`${c.lo.toFixed(2)} - ${c.hi.toFixed(2)}`.padEnd(13)}   ${pct(c.support, 0).padStart(7)}   ${`${c.native[0]}x${c.native[1]}`.padStart(10)}`);
    });
  }
  const fmtRuns = (list) => list.slice().sort((a, b) => b.share - a.share).slice(0, 8).map((e) => `${e.len}px ${pct(e.share, 0)}`).join('  ');
  console.log(`\n[3] edge-to-edge run lengths   mode ${runs.mode}px, single-cell mean ${runs.cellMean.toFixed(2)}px`);
  console.log(`      x: ${fmtRuns(runs.x)}`);
  console.log(`      y: ${fmtRuns(runs.y)}`);
  console.log('');
  if (best && best.kind === 'rigid') {
    console.log(`BEST: scale ${best.scale.toFixed(2)}  (x ${best.scaleX.toFixed(3)}, y ${best.scaleY.toFixed(3)})  -> native ~ ${best.native[0]} x ${best.native[1]}   confidence: ${best.confidence} (rigid lattice, strength ${best.strength.toFixed(2)}, snr ${best.snr.toFixed(1)})`);
    console.log(`      lattice offset x ${best.offset[0].toFixed(2)} px, y ${best.offset[1].toFixed(2)} px; coherence x ${best.coherence[0].toFixed(2)}, y ${best.coherence[1].toFixed(2)} (1 = one rigid grid over the whole image)`);
    console.log(`      next: node scripts/refkit.mjs downsample ${pos[0]} out.png --scale ${best.scale.toFixed(2)}`);
  } else if (best) {
    console.log(`BEST: scale ~${best.scale.toFixed(1)}  (IQR ${best.range[0].toFixed(2)} - ${best.range[1].toFixed(2)})  -> native ~ ${best.native[0]} x ${best.native[1]}  (width ${best.nativeRange[0]}..${best.nativeRange[1]})   confidence: ${best.confidence} (irregular lattice, ${pct(best.support, 0)} of local votes)`);
    console.log('      No rigid grid: cells have a typical size but drift / vary (usual for AI-generated pixel art). There is no exact native');
    console.log('      resolution; pick a target and resample, e.g.:');
    console.log(`      next: node scripts/refkit.mjs downsample ${pos[0]} out.png --scale ${best.scale.toFixed(1)}    (or --scale ${(Math.min(img.width, img.height) / 360).toFixed(2)} for a shorter side of 360)`);
  } else {
    console.log('BEST: no pixel lattice found (image is native-resolution, smooth/photographic, or too irregular).');
  }
}

// ------------------------------------------------------------------ downsample

function downsample(img, { sx, sy, mode = 'mode', ox = 0, oy = 0, inset = 0.15 }) {
  const { width: W, height: H, data: d } = img;
  const xs = ox >= sx / 2 ? ox - sx : ox, ys = oy >= sy / 2 ? oy - sy : oy;
  const nx = Math.max(1, Math.round((W - xs) / sx)), ny = Math.max(1, Math.round((H - ys) / sy));
  const out = createImage(nx, ny, [0, 0, 0, 255]);
  const span = (start, size, k, limit) => {
    const a = start + k * size, b = a + size, m = inset * size;
    let i0 = Math.ceil(a + m - 0.5), i1 = Math.floor(b - m - 0.5); // pixel centres inside [a+m, b-m]
    if (i1 < i0) i0 = i1 = Math.floor((a + b) / 2);
    i0 = Math.max(0, Math.min(limit - 1, i0)); i1 = Math.max(i0, Math.min(limit - 1, i1));
    return [i0, i1];
  };
  const xr = Array.from({ length: nx }, (_, i) => span(xs, sx, i, W));
  const yr = Array.from({ length: ny }, (_, j) => span(ys, sy, j, H));
  const cnt = new Uint16Array(32768), stamp = new Int32Array(32768).fill(-1);
  const acc = new Float64Array(32768 * 4);
  let err = 0, errN = 0;
  const med = [[], [], []];
  for (let j = 0; j < ny; j++) {
    const [y0, y1] = yr[j];
    for (let i = 0; i < nx; i++) {
      const [x0, x1] = xr[i];
      const cell = j * nx + i;
      let r = 0, g = 0, b = 0, a = 255;
      if (mode === 'center') {
        const p = (((y0 + y1) >> 1) * W + ((x0 + x1) >> 1)) * 4;
        r = d[p]; g = d[p + 1]; b = d[p + 2]; a = d[p + 3];
      } else if (mode === 'median') {
        med[0].length = med[1].length = med[2].length = 0;
        for (let y = y0; y <= y1; y++) for (let x = x0, p = (y * W + x0) * 4; x <= x1; x++, p += 4) { med[0].push(d[p]); med[1].push(d[p + 1]); med[2].push(d[p + 2]); }
        const mid = med[0].length >> 1;
        r = med[0].sort((p, q) => p - q)[mid]; g = med[1].sort((p, q) => p - q)[mid]; b = med[2].sort((p, q) => p - q)[mid];
      } else {
        let bestKey = 0, bestCnt = 0;
        for (let y = y0; y <= y1; y++) {
          for (let x = x0, p = (y * W + x0) * 4; x <= x1; x++, p += 4) {
            const key = ((d[p] >> 3) << 10) | ((d[p + 1] >> 3) << 5) | (d[p + 2] >> 3);
            if (stamp[key] !== cell) { stamp[key] = cell; cnt[key] = 0; acc[key * 4] = acc[key * 4 + 1] = acc[key * 4 + 2] = acc[key * 4 + 3] = 0; }
            const c = ++cnt[key];
            acc[key * 4] += d[p]; acc[key * 4 + 1] += d[p + 1]; acc[key * 4 + 2] += d[p + 2]; acc[key * 4 + 3] += d[p + 3];
            if (c > bestCnt) { bestCnt = c; bestKey = key; }
          }
        }
        r = Math.round(acc[bestKey * 4] / bestCnt); g = Math.round(acc[bestKey * 4 + 1] / bestCnt); b = Math.round(acc[bestKey * 4 + 2] / bestCnt);
        a = Math.round(acc[bestKey * 4 + 3] / bestCnt);
      }
      const o = cell * 4;
      out.data[o] = r; out.data[o + 1] = g; out.data[o + 2] = b; out.data[o + 3] = a;
      // reconstruction error over the sampled block
      for (let y = y0; y <= y1; y++) for (let x = x0, p = (y * W + x0) * 4; x <= x1; x++, p += 4) { err += Math.abs(d[p] - r) + Math.abs(d[p + 1] - g) + Math.abs(d[p + 2] - b); errN += 3; }
    }
  }
  return { image: out, fitError: errN ? err / errN : 0, origin: [xs, ys] };
}

function cmdDownsample({ pos, opt }) {
  need(pos, 2, 'downsample <img> <out.png> --scale S [--mode mode|median|center]');
  const sx = num(opt.scale, 'scale');
  if (!(sx >= 1)) fail('downsample needs --scale S (>= 1), e.g. --scale 4.3  (run "refkit grid <img>" to estimate it)');
  const sy = num(opt['scale-y'], 'scale-y', sx);
  const mode = opt.mode ?? 'mode';
  if (!['mode', 'median', 'center'].includes(mode)) fail(`--mode must be mode|median|center, got "${mode}"`);
  const img = loadImage(pos[0]);
  let ox = 0, oy = 0, how = 'given';
  if (opt.offset === undefined || opt.offset === 'auto') {
    how = 'auto';
    const { ex, ey } = edgeProfiles(img);
    const px = phaseAt(ex, sx), py = phaseAt(ey, sy);
    if (px.strength > 0.05) ox = px.offset;
    if (py.strength > 0.05) oy = py.offset;
    if (px.strength <= 0.05 && py.strength <= 0.05) how = 'auto: no lattice lock, using 0,0';
  } else {
    const m = /^(-?[\d.]+),(-?[\d.]+)$/.exec(opt.offset);
    if (!m) fail('--offset expects auto or X,Y');
    ox = ((Number(m[1]) % sx) + sx) % sx; oy = ((Number(m[2]) % sy) + sy) % sy;
  }
  const res = downsample(img, { sx, sy, mode, ox, oy, inset: num(opt.inset, 'inset', 0.15) });
  saveImage(pos[1], res.image);
  console.log(`downsample ${img.width}x${img.height} -> ${res.image.width}x${res.image.height}  scale ${sx}${sy !== sx ? ` x ${sy}` : ''}  mode ${mode}  offset ${ox.toFixed(2)},${oy.toFixed(2)} (${how})`);
  console.log(`  fit error ${res.fitError.toFixed(2)} (mean |dRGB| per channel between each block and its chosen colour; lower = cleaner lattice fit)`);
  console.log(`  wrote ${pos[1]}`);
}

// ------------------------------------------------------------------ palette

function paletteSwatch(ramps, title) {
  const cw = 64, chh = 44, left = 78, pad = 6, top = 14, perRow = 12;
  const rows = [];
  for (const r of ramps) for (let i = 0; i < r.colors.length; i += perRow) rows.push({ ramp: r, first: i === 0, colors: r.colors.slice(i, i + perRow) });
  const cols = Math.max(...rows.map((r) => r.colors.length), 4);
  const img = createImage(left + cols * (cw + 2) + pad, top + rows.length * (chh + 4) + pad, '#15151a');
  drawText(img, pad, 4, title.slice(0, Math.floor((img.width - 2 * pad) / FONT_W)), '#9aa0aa');
  rows.forEach((row, ri) => {
    const y = top + ri * (chh + 4), r = row.ramp;
    if (row.first) {
      drawText(img, pad, y + 6, r.name, '#e6e6e6');
      drawText(img, pad, y + 18, pct(r.share), '#9aa0aa');
      if (r.hue !== null) drawText(img, pad, y + 30, `h${r.hue}`, '#6f7480');
    }
    row.colors.forEach((c, ci) => {
      const x = left + ci * (cw + 2);
      fillRect(img, x, y, cw, chh, c.rgb);
      const ink = c.lch[0] > 0.6 ? '#000000' : '#ffffff';
      drawText(img, x + (cw - textWidth(c.hex)) / 2, y + 10, c.hex, ink);
      const s = (c.accent ? '*' : '') + pct(c.share, c.share < 0.001 ? 2 : 1);
      drawText(img, x + (cw - textWidth(s)) / 2, y + 24, s, ink);
    });
  });
  return img;
}

function cmdPalette({ pos, opt }) {
  need(pos, 1, 'palette <img> [--n 32] [--out palette.json] [--swatch swatch.png]');
  const n = num(opt.n, 'n', 32), seed = num(opt.seed, 'seed', 1), rect = rectOf(opt.rect);
  const img = partOf(loadImage(pos[0]), rect, pos[0]);
  const accents = num(opt.accents, 'accents', 0);
  const colors = extractPalette(img, n, { seed, accents });
  const ramps = buildRamps(colors);
  const round = (c) => ({
    hex: c.hex, rgb: c.rgb, share: +c.share.toFixed(5), ramp: c.ramp, ...(c.accent ? { accent: true } : {}),
    oklab: c.oklab.map((v) => +v.toFixed(4)), lch: [+c.lch[0].toFixed(4), +c.lch[1].toFixed(4), +c.lch[2].toFixed(1)],
  });
  const json = {
    source: pos[0], ...(rect ? { rect } : {}), n: colors.length, seed, method: 'k-means++ / Lloyd in Oklab',
    colors: colors.map(round),
    ramps: ramps.map((r) => ({ name: r.name, hue: r.hue, share: +r.share.toFixed(5), colors: r.colors.map((c) => c.hex) })),
  };
  if (opt.out) { fs.mkdirSync(path.dirname(path.resolve(opt.out)), { recursive: true }); fs.writeFileSync(opt.out, JSON.stringify(json, null, 2) + '\n'); }
  if (opt.swatch) saveImage(opt.swatch, paletteSwatch(ramps, `${path.basename(pos[0])}  ${colors.length} colours`));
  if (opt.json) return console.log(JSON.stringify(json, null, 2));
  console.log(`palette of ${pos[0]}${rect ? ` (the part ${rect.join(',')})` : ''}: ${colors.length} colours (k-means in Oklab, seed ${seed})`);
  console.log('ramps (dark -> light):');
  for (const r of ramps) {
    console.log(`  ${r.name.padEnd(9)} ${pct(r.share).padStart(6)}${r.hue === null ? '       ' : `  h${String(r.hue).padStart(3)} `} ${r.colors.map((c) => c.hex).join(' ')}`);
  }
  console.log('by share:');
  console.log('   #  hex      share    L     C     h   ramp');
  colors.forEach((c, i) => {
    console.log(`  ${String(i + 1).padStart(2)}  ${c.hex}  ${pct(c.share, c.share < 0.001 ? 2 : 1).padStart(5)}  ${f1(c.lch[0]).padStart(4)}  ${f1(c.lch[1]).padStart(4)}  ${c.lch[1] < 0.005 ? '  -' : String(Math.round(c.lch[2])).padStart(3)}   ${c.ramp}${c.accent ? '  (accent)' : ''}`);
  });
  if (opt.out) console.log(`wrote ${opt.out}`);
  if (opt.swatch) console.log(`wrote ${opt.swatch}`);
}

// ------------------------------------------------------------------ quantize

function cmdQuantize({ pos, opt }) {
  need(pos, 2, 'quantize <img> <out.png> --palette palette.json [--dither none|bayer2|bayer4|bayer8]');
  if (!opt.palette) fail('quantize needs --palette <file>');
  const palette = readOption('palette', opt.palette, parsePalette);
  const img = loadImage(pos[0]);
  const dither = opt.dither ?? 'none';
  if (!['none', 'bayer2', 'bayer4', 'bayer8'].includes(dither)) fail(`--dither must be none|bayer2|bayer4|bayer8, got "${dither}"`);
  const { image, counts } = quantizeImage(img, palette, { dither, strength: num(opt.strength, 'strength', 1) });
  saveImage(pos[1], image);
  const used = [...counts].filter((c) => c > 0).length;
  // mean dE between source and result
  const a = imageToOklab(img.width * img.height > 400000 ? resizeNearest(img, Math.round(img.width / 2), Math.round(img.height / 2)) : img);
  const b = imageToOklab(img.width * img.height > 400000 ? resizeNearest(image, Math.round(img.width / 2), Math.round(img.height / 2)) : image);
  let de = 0;
  for (let i = 0; i < a.length; i += 3) de += Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]);
  console.log(`quantize ${pos[0]} -> ${pos[1]}  ${palette.length} palette colours (${used} used)  dither ${dither}  mean dE ${(de / (a.length / 3) * 100).toFixed(2)}`);
}

// ------------------------------------------------------------------ crop / resize

function cmdCrop({ pos, opt }) {
  let x, y, w, h;
  if (opt.rect !== undefined) {                     // --rect x,y,w,h (the same rect shape record.mjs --crop takes)
    need(pos, 2, 'crop <img> <out.png> --rect x,y,w,h [--scale N]');
    [x, y, w, h] = /** @type {number[]} */ (rectOf(opt.rect));
  } else {
    need(pos, 6, 'crop <img> <out.png> <x> <y> <w> <h> [--scale N]   (or --rect x,y,w,h)');
    [x, y, w, h] = pos.slice(2, 6).map((v, i) => num(v, ['x', 'y', 'w', 'h'][i]));
  }
  if (!(Math.round(w) > 0 && Math.round(h) > 0)) fail(`crop: ${w}x${h} is no size`);
  const img = loadImage(pos[0]);
  let out = crop(img, x, y, w, h);
  const s = num(opt.scale, 'scale', 1);
  if (s !== 1) out = resizeNearest(out, out.width * s, out.height * s);
  saveImage(pos[1], out);
  console.log(`crop ${pos[0]} [${x},${y} ${w}x${h}]${s !== 1 ? ` x${s}` : ''} -> ${pos[1]} (${out.width}x${out.height})`);
}

function cmdResize({ pos, opt }) {
  need(pos, 2, 'resize <img> <out.png> (--by F | --to WxH | --width W) [--filter nearest|box]');
  const img = loadImage(pos[0]);
  let w, h;
  if (opt.to) [w, h] = parseSize(opt.to, 'to');
  else if (opt.width) { w = num(opt.width, 'width'); h = Math.round((img.height * w) / img.width); }
  else if (opt.by) { const f = num(opt.by, 'by'); w = Math.round(img.width * f); h = Math.round(img.height * f); }
  else fail('resize needs --by F, --to WxH or --width W');
  const filter = opt.filter ?? (w >= img.width && h >= img.height ? 'nearest' : 'box');
  if (!['nearest', 'box'].includes(filter)) fail('--filter must be nearest|box');
  const out = filter === 'nearest' ? resizeNearest(img, w, h) : resizeBox(img, w, h);
  saveImage(pos[1], out);
  console.log(`resize ${pos[0]} ${img.width}x${img.height} -> ${pos[1]} ${out.width}x${out.height} (${filter})`);
}

// ------------------------------------------------------------------ sheet

/**
 * A labelled grid of images. `linear: false` averages a reduced cell in sRGB (what a browser or viewer shows when it
 * scales a frame down); the default averages in linear light, which makes dithered bright-on-dark px look brighter.
 * @param {any[]} items @param {{ cols?: number, cell?: [number, number], labels?: boolean, bg?: string, pad?: number, linear?: boolean }} [o]
 */
function makeSheet(items, { cols, cell, labels = false, bg = '#111', pad = 6, linear = true } = {}) {
  const n = items.length;
  if (!n) fail('sheet: no images');
  // no cell given: the FIRST image's own aspect at the area of 320 x 180 (which it is for a 16:9 image)
  if (!cell) { let first = null; try { first = items[0].img ?? loadImage(items[0].path); } catch { first = null; } cell = first ? areaSize(first.width, first.height) : [320, 180]; }
  cols = Math.max(1, Math.min(n, cols || Math.ceil(Math.sqrt(n))));
  const rows = Math.ceil(n / cols);
  const [cw, ch] = cell;
  const labelH = labels ? FONT_H + 3 : 0;
  const sheet = createImage(pad + cols * (cw + pad), pad + rows * (ch + labelH + pad), bg);
  const bgc = parseColor(bg);
  const bgL = rgbToOklab(bgc[0], bgc[1], bgc[2])[0];
  const ink = bgL > 0.6 ? '#202020' : '#d8d8d8';
  const cellBg = bgL > 0.6 ? [0, 0, 0, 18] : [255, 255, 255, 10];
  const maxChars = Math.floor(cw / FONT_W);
  items.forEach((it, i) => {
    const x = pad + (i % cols) * (cw + pad), y = pad + Math.floor(i / cols) * (ch + labelH + pad);
    blit(sheet, createImage(cw, ch, cellBg), x, y, { blend: true });
    let img;
    try { img = it.img ?? loadImage(it.path); } catch (e) {
      drawText(sheet, x + 4, y + 4, 'LOAD ERROR', '#ff5050');
      console.error(`sheet: ${e.message}`);
    }
    if (img) {
      const fit = fitImage(img, cw, ch, { linear });
      blit(sheet, fit, x + ((cw - fit.width) >> 1), y + ((ch - fit.height) >> 1), { blend: true });
    }
    if (labels) {
      let label = it.label ?? '';
      if (img && it.dims !== false) label += ` ${img.width}x${img.height}`;
      if (label.length > maxChars) label = '..' + label.slice(label.length - maxChars + 2);
      drawText(sheet, x, y + ch + 2, label, ink);
    }
  });
  return sheet;
}

function cmdSheet({ pos, opt }) {
  need(pos, 2, 'sheet <out.png> <img...> [--cols N] [--cell WxH] [--labels] [--bg #111]');
  const [out, ...files] = pos;
  const names = opt.names ? String(opt.names).split(',').map((x) => x.trim()) : null;
  if (names && names.length !== files.length) fail(`sheet: --names has ${names.length} label(s) for ${files.length} image(s)`);
  const labelOf = (/** @type {string} */ f, /** @type {number} */ i) => names ? names[i]
    : opt['label-path'] ? path.join(path.basename(path.dirname(path.resolve(f))), path.basename(f)) : path.basename(f);
  const given = [opt.cell, opt.scale, opt.width].filter((v) => v !== undefined).length;
  if (given > 1) fail('sheet: give one of --cell, --scale, --width');
  if (opt.bg !== undefined) { try { parseColor(opt.bg); } catch (e) { fail(`sheet: --bg: ${e.message}`); } }
  const pad = num(opt.pad, 'pad', 6);
  let cols = num(opt.cols, 'cols');
  /** @type {[number, number]} */
  let cell = [320, 180];
  if (opt.cell) cell = parseSize(opt.cell, 'cell');
  else if (opt.scale === undefined && opt.width === undefined) {
    // the default: the first image's own aspect at the area of 320 x 180 (320 x 180 for 16:9, 180 x 320 upright)
    const first = loadImage(files[0]);
    cell = areaSize(first.width, first.height);
  }
  else if (opt.scale !== undefined || opt.width !== undefined) {
    const first = loadImage(files[0]);
    if (opt.scale !== undefined) {
      const k = num(opt.scale, 'scale');
      if (!(k > 0)) fail('sheet: --scale must be > 0');
      cell = [Math.max(1, Math.round(first.width * k)), Math.max(1, Math.round(first.height * k))];
    } else {
      const W = num(opt.width, 'width');
      const c = Math.max(1, Math.min(files.length, cols || Math.ceil(Math.sqrt(files.length))));
      cols = c;
      const cw = Math.floor((W - pad * (c + 1)) / c);
      if (cw < 8) fail(`sheet: --width ${W} leaves cells ${cw} px wide`);
      cell = [cw, Math.max(1, Math.round(cw * first.height / first.width))];
    }
  }
  const sheet = makeSheet(files.map((f, i) => ({ path: f, label: labelOf(f, i), dims: !names })), {
    cols, cell, labels: !!opt.labels || !!names || !!opt['label-path'], bg: opt.bg ?? '#111', pad,
  });
  saveImage(out, sheet, { text: SHEET_MARK });
  console.log(`sheet ${out}  ${sheet.width}x${sheet.height}  (${files.length} images, cell ${cell[0]}x${cell[1]}${!given ? ' default: --scale 1 for 1:1 pixels' : ''})`);
}

// ------------------------------------------------------------------ frames

/**
 * The frames in a folder, in name order: those record.mjs or `frames` numbered, when it holds any (what lies beside them are sheets
 * and maps), else every PNG that is no sheet of refkit. @param {string} dir
 */
export function framesOf(dir) {
  const all = fs.readdirSync(dir).filter((f) => /\.png$/i.test(f)).sort();
  const own = [/^f_\d{5,}\.png$/, /^frame_\d{4,}\.png$/].map((name) => all.filter((f) => name.test(f))).find((l) => l.length);
  return (own ?? all.filter((f) => !isSheet(path.join(dir, f)))).map((f) => path.join(dir, f));
}
/** @param {string} p */
const isFolder = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };

function cmdFrames({ pos, opt }) {
  need(pos, 1, 'frames <video> <outdir> [--fps N] [--scale W:H] [--start s] [--dur s] [--sheet out.png]   or: frames <folder of PNG frames> --sheet out.png [--rect x,y,w,h]');
  const every = opt.every !== undefined ? Math.round(num(opt.every, 'every')) : 1, fps = num(opt.fps, 'fps');
  if (!(every >= 1)) fail('frames: --every must be a whole number >= 1');
  if (opt.rect !== undefined && !opt.sheet) fail('frames: --rect cuts the cells of the --sheet; name one');
  if (isFolder(pos[0])) {
    if (pos.length > 1 || !opt.sheet) fail('frames: a folder of PNG frames is read as it is: frames <folder> --sheet out.png (no <outdir>)');
    const lost = ['fps', 'scale', 'start', 'dur', 'neighbor', 'prefix'].find((k) => opt[k] !== undefined);
    if (lost) fail(`frames: --${lost} is for a video; a folder of frames takes --sheet, --rect, --every, --max, --cols and --cell`);
    const files = framesOf(pos[0]);
    if (!files.length) fail(`frames: no PNG in ${pos[0]}`, 1);
    frameSheet(files.map((f, i) => ({ path: f, label: `#${i}` })).filter((_, i) => i % every === 0), opt);
    return;
  }
  need(pos, 2, 'frames <video> <outdir> [--fps N] [--scale W:H] [--start s] [--dur s] [--sheet out.png]');
  const [video, outdir] = pos;
  if (!fs.existsSync(video)) fail(`no such file: ${video}`);
  const prefix = opt.prefix ?? 'frame_', isFrame = (/** @type {string} */ f) => path.resolve(path.dirname(f)) === path.resolve(outdir) && path.basename(f).startsWith(prefix) && /^\d+\.png$/.test(path.basename(f).slice(prefix.length));
  for (const f of [video, opt.sheet]) if (f && isFrame(f)) fail(`frames: ${f} has the name of a frame in <outdir>, which this run replaces; give another --prefix or folder`);
  const vf = [];
  if (fps) vf.push(`fps=${fps}`);
  if (every > 1) vf.push(`select=not(mod(n\\,${every}))`);   // keep frame 0, every, 2·every, ... (after --fps)
  if (opt.scale) vf.push(`scale=${String(opt.scale).replace('x', ':')}:flags=${opt.neighbor ? 'neighbor' : 'lanczos'}`);
  const args = ['-v', 'error', '-nostdin', '-y'];
  if (opt.start !== undefined) args.push('-ss', String(num(opt.start, 'start')));
  if (opt.dur !== undefined) args.push('-t', String(num(opt.dur, 'dur')));
  args.push('-i', video);
  if (vf.length) args.push('-vf', vf.join(','));
  // into a folder of this run's own first: a video that cannot be read takes no frame of an earlier run with it
  const tmp = fs.mkdtempSync(path.join(tempBase(), 'pixelcore-frames-'));
  try {
    execFileSync(ffmpegBin() || 'ffmpeg', [...args, '-fps_mode', 'passthrough', '-start_number', '0', path.join(tmp, '%04d.png')], { stdio: ['ignore', 'inherit', 'pipe'] });
    fs.mkdirSync(outdir, { recursive: true });
    for (const f of fs.readdirSync(outdir)) if (isFrame(path.join(outdir, f))) fs.rmSync(path.join(outdir, f));
    for (const f of fs.readdirSync(tmp)) fs.copyFileSync(path.join(tmp, f), path.join(outdir, `${prefix}${f}`));
  } catch (e) {
    throw e.stderr === undefined ? e : new Error(`ffmpeg failed: ${String(e.stderr || e.message).trim()}`);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  const frames = fs.readdirSync(outdir).filter((f) => isFrame(path.join(outdir, f))).sort();
  console.log(`frames: ${frames.length} PNG frames in ${outdir} (${prefix}0000.png ..)${fps ? ` at ${fps} fps` : ''}${every > 1 ? `, every ${every}th` : ''}`);
  const t0 = num(opt.start, 'start', 0);
  if (opt.sheet && frames.length) frameSheet(frames.map((f, i) => ({ path: path.join(outdir, f), label: fps ? `#${i * every} ${(t0 + (i * every) / fps).toFixed(2)}s` : `#${i * every}` })), opt);
}

/** The labelled sheet of frames, at most --max of them spread over the clip, each cut to --rect. @param {{ path: string, label: string }[]} all @param {Record<string, any>} opt */
function frameSheet(all, opt) {
  const max = Math.max(1, Math.round(num(opt.max, 'max', 48))), rect = rectOf(opt.rect);
  const pick = all.length > max ? Array.from({ length: max }, (_, k) => all[max > 1 ? Math.round((k * (all.length - 1)) / (max - 1)) : 0]) : all;
  // a cut cell is enlarged by a whole factor to 192 px tall or more (as shot.mjs --crop), else the sheet's own default
  const k = rect ? Math.max(1, Math.ceil(192 / rect[3])) : 1;
  const items = pick.map((it) => ({ label: it.label, dims: false, ...(rect ? { img: partOf(loadImage(it.path), rect, it.path) } : { path: it.path }) }));
  const cell = opt.cell ? parseSize(opt.cell, 'cell') : rect ? /** @type {[number, number]} */ ([Math.round(rect[2]) * k, Math.round(rect[3]) * k]) : undefined;
  const sheet = makeSheet(items, { cols: num(opt.cols, 'cols'), cell, labels: true, bg: opt.bg ?? '#111' });
  saveImage(opt.sheet, sheet, { text: SHEET_MARK });
  console.log(`sheet ${opt.sheet}  ${sheet.width}x${sheet.height}  (${items.length} of ${all.length} frames${rect ? `, the part ${rect.join(',')}` : ''})`);
}

// ------------------------------------------------------------------ stats

function cmdStats({ pos, opt }) {
  need(pos, 1, 'stats <img> [--cells 16x9] [--rect x,y,w,h]');
  if (opt.cells !== undefined && (opt.cols !== undefined || opt.rows !== undefined)) fail('stats: give --cells or --cols / --rows, not both');
  const [cols, rows] = opt.cells !== undefined ? parseSize(opt.cells, 'cells') : [num(opt.cols, 'cols', 16), num(opt.rows, 'rows', 9)];
  const rect = rectOf(opt.rect), img = partOf(loadImage(pos[0]), rect, pos[0]);
  const cells = resizeBox(img, cols, rows);
  const lab = imageToOklab(cells);
  const lum = [], hex = [], chroma = [];
  for (let r = 0; r < rows; r++) {
    lum.push([]); hex.push([]); chroma.push([]);
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      lum[r].push(Math.max(0, Math.min(99, Math.round(lab[i * 3] * 100))));
      chroma[r].push(Math.min(99, Math.round(Math.hypot(lab[i * 3 + 1], lab[i * 3 + 2]) * 100)));
      hex[r].push(toHex(cells.data[i * 4], cells.data[i * 4 + 1], cells.data[i * 4 + 2]).slice(1));
    }
  }
  if (opt.json) return console.log(JSON.stringify({ file: pos[0], ...(rect ? { rect } : {}), width: img.width, height: img.height, cols, rows, luminance: lum, chroma, color: hex }, null, 2));
  const p2 = (v) => String(v).padStart(2, '0');
  console.log(`${pos[0]}${rect ? ` (the part ${rect.join(',')})` : ''}  ${img.width}x${img.height}  grid ${cols}x${rows} (cell ~${Math.round(img.width / cols)}x${Math.round(img.height / rows)} px)`);
  console.log('\nmean luminance per cell (Oklab L x100, 00 = black .. 99 = white):');
  console.log('     ' + Array.from({ length: cols }, (_, c) => String(c).padStart(2)).join(' '));
  lum.forEach((row, r) => console.log(`  ${String(r).padStart(2)} ` + row.map(p2).join(' ') + `   | row mean ${p2(Math.round(row.reduce((s, v) => s + v, 0) / cols))}`));
  const colMeans = Array.from({ length: cols }, (_, c) => Math.round(lum.reduce((s, row) => s + row[c], 0) / rows));
  console.log('  -- ' + colMeans.map(p2).join(' ') + '   (column means)');
  if (opt.chroma) {
    console.log('\nmean chroma per cell (Oklab C x100, 00 = grey; >15 = vivid):');
    chroma.forEach((row, r) => console.log(`  ${String(r).padStart(2)} ` + row.map(p2).join(' ')));
  }
  console.log('\nmean colour per cell (rrggbb):');
  hex.forEach((row, r) => console.log(`  ${String(r).padStart(2)} ` + row.join(' ')));
}

// ------------------------------------------------------------------ compare

function cropToAspect(img, aspect) {
  const cur = img.width / img.height;
  if (Math.abs(cur - aspect) < 1e-3) return img;
  if (cur > aspect) { const w = Math.round(img.height * aspect); return crop(img, (img.width - w) >> 1, 0, w, img.height); }
  const h = Math.round(img.width / aspect);
  return crop(img, 0, (img.height - h) >> 1, img.width, h);
}

const HB = { L: 8, A: 10, B: 10, range: 0.35 };
function oklabHistogram(lab) {
  // soft (trilinear) binning so near-identical colours in neighbouring bins still overlap
  const h = new Float64Array(HB.L * HB.A * HB.B);
  const n = lab.length / 3;
  for (let i = 0; i < n; i++) {
    const fl = Math.max(0, Math.min(HB.L - 1.001, lab[i * 3] * HB.L - 0.5));
    const fa = Math.max(0, Math.min(HB.A - 1.001, ((lab[i * 3 + 1] + HB.range) / (2 * HB.range)) * HB.A - 0.5));
    const fb = Math.max(0, Math.min(HB.B - 1.001, ((lab[i * 3 + 2] + HB.range) / (2 * HB.range)) * HB.B - 0.5));
    const l0 = fl | 0, a0 = fa | 0, b0 = fb | 0;
    const tl = fl - l0, ta = fa - a0, tb = fb - b0;
    for (let dl = 0; dl < 2; dl++) for (let da = 0; da < 2; da++) for (let db = 0; db < 2; db++) {
      h[((l0 + dl) * HB.A + a0 + da) * HB.B + b0 + db] += (dl ? tl : 1 - tl) * (da ? ta : 1 - ta) * (db ? tb : 1 - tb);
    }
  }
  for (let i = 0; i < h.length; i++) h[i] /= n;
  return h;
}

function edgeDensity(img) {
  // at a shorter side of 360 px, any aspect (640 x 360 for a 16:9 picture of any size)
  const [w, h] = unitSize(img.width, img.height);
  const norm = img.width === w ? img : img.width > w ? resizeBox(img, w, h) : resizeNearest(img, w, h);
  const lab = imageToOklab(norm);
  const L = (x, y) => lab[(y * w + x) * 3];
  let sum = 0;
  for (let y = 1; y < norm.height - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const gx = L(x + 1, y - 1) + 2 * L(x + 1, y) + L(x + 1, y + 1) - L(x - 1, y - 1) - 2 * L(x - 1, y) - L(x - 1, y + 1);
      const gy = L(x - 1, y + 1) + 2 * L(x, y + 1) + L(x + 1, y + 1) - L(x - 1, y - 1) - 2 * L(x, y - 1) - L(x + 1, y - 1);
      sum += Math.hypot(gx, gy);
    }
  }
  return sum / ((w - 2) * (norm.height - 2));
}

function meanSaturation(img) {
  const d = img.data;
  let s = 0;
  for (let i = 0; i < d.length; i += 4) {
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    s += mx ? (mx - mn) / mx : 0;
  }
  return s / (d.length / 4);
}

function describe(img, [w, h], grid = [64, 36]) {
  const small = resizeBox(img, w, h);
  const lab = imageToOklab(small);
  return {
    src: img, small, lab,
    grid: imageToOklab(resizeBox(img, grid[0], grid[1])),
    lum: lumaStats(lab),
    sat: meanSaturation(small),
    palette: extractPalette(small, 16, { seed: 1 }),
    hist: oklabHistogram(lab),
    edge: edgeDensity(img),
  };
}

function paletteDistance(pa, pb) {
  const dir = (p, q) => {
    let sum = 0, wsum = 0;
    for (const c of p) {
      let best = Infinity;
      for (const e of q) best = Math.min(best, Math.hypot(c.oklab[0] - e.oklab[0], c.oklab[1] - e.oklab[1], c.oklab[2] - e.oklab[2]));
      sum += best * c.share; wsum += c.share;
    }
    return wsum ? sum / wsum : 0;
  };
  return 0.5 * (dir(pa, pb) + dir(pb, pa));
}

const HEAT = [[0, 0, 4], [59, 15, 112], [182, 54, 121], [251, 136, 97], [252, 253, 191]];
function heatColor(t) {
  t = Math.max(0, Math.min(1, t)) * (HEAT.length - 1);
  const i = Math.min(HEAT.length - 2, t | 0), f = t - i;
  return [0, 1, 2].map((k) => Math.round(HEAT[i][k] + (HEAT[i + 1][k] - HEAT[i][k]) * f));
}

/** The default compare size for a picture: its own aspect at the area of 320 x 180 (which it is for 16:9). */
export function compareSize(img) { return areaSize(img.width, img.height); }

export function compareImages(imgA, imgB, { size, fit = 'stretch' } = {}) {
  size = size ?? compareSize(imgA);
  if (fit === 'crop') { const asp = size[0] / size[1]; imgA = cropToAspect(imgA, asp); imgB = cropToAspect(imgB, asp); }
  // the layout grid follows the compared aspect: 64 x 36 at 16:9, 36 x 64 upright, 48 x 48 square
  const grid = gridFor(size[0], size[1]);
  const A = describe(imgA, size, grid), B = describe(imgB, size, grid);
  let layout = 0;
  for (let i = 0; i < A.grid.length; i += 3) layout += Math.hypot(A.grid[i] - B.grid[i], A.grid[i + 1] - B.grid[i + 1], A.grid[i + 2] - B.grid[i + 2]);
  const layoutDE = (layout / (A.grid.length / 3)) * 100;
  const paletteDE = paletteDistance(A.palette, B.palette) * 100;
  let histOverlap = 0;
  for (let i = 0; i < A.hist.length; i++) histOverlap += Math.min(A.hist[i], B.hist[i]);
  const keys = ['mean', 'p5', 'p25', 'p50', 'p75', 'p95'];
  const lumDiff = keys.reduce((s, k) => s + Math.abs(A.lum[k] - B.lum[k]), 0) / keys.length;
  const ratio = (a, b) => (Math.max(a, b) < 1e-6 ? 1 : Math.min(a, b) / Math.max(a, b));
  const chromaSim = Math.max(A.lum.chromaMean, B.lum.chromaMean) < 0.01 ? 1 : ratio(A.lum.chromaMean, B.lum.chromaMean);
  const detailSim = ratio(A.edge, B.edge);
  const toneDiff = Math.abs(A.lum.darkShare - B.lum.darkShare) + Math.abs(A.lum.brightShare - B.lum.brightShare);
  const parts = {
    layout: Math.max(0, 1 - layoutDE / 25),
    palette: Math.max(0, 1 - paletteDE / 12),
    hist: histOverlap,
    luminance: Math.max(0, 1 - lumDiff / 0.2),
    chroma: chromaSim,
    detail: detailSim,
    tone: Math.max(0, 1 - toneDiff / 0.5),
  };
  const weights = { layout: 0.3, palette: 0.2, hist: 0.1, luminance: 0.15, chroma: 0.1, detail: 0.1, tone: 0.05 };
  let score = 0;
  for (const k of Object.keys(weights)) score += weights[k] * parts[k];
  const r4 = (v) => +v.toFixed(4);
  const side = (S) => ({
    luminance: { mean: r4(S.lum.mean), p5: S.lum.p5, p25: S.lum.p25, p50: S.lum.p50, p75: S.lum.p75, p95: S.lum.p95, contrast: r4(S.lum.contrast) },
    chromaMean: r4(S.lum.chromaMean), saturationMean: r4(S.sat), edgeDensity: r4(S.edge),
    darkShare: r4(S.lum.darkShare), brightShare: r4(S.lum.brightShare),
    palette: S.palette.map((c) => ({ hex: c.hex, share: +c.share.toFixed(4) })),
  });
  return {
    score: +(score * 100).toFixed(1), layoutDE, paletteDE, histOverlap, lumDiff, subscores: parts, weights,
    a: side(A), b: side(B), _A: A, _B: B, size, grid,
  };
}

function diffImage(res, nameA, nameB) {
  const [w, h] = res.size;
  // panels: 480 px on the picture's LONGER side (so an upright picture is not 480 wide and 850 tall)
  const pk = 480 / Math.max(w, h), pw = Math.max(120, Math.round(w * pk)), ph = Math.max(8, Math.round(h * pk)), pad = 6, top = 14;
  const out = createImage(pad + 3 * (pw + pad), top + ph + pad + 12, '#111');
  const heat = createImage(w, h);
  const A = res._A.lab, B = res._B.lab;
  for (let i = 0; i < w * h; i++) {
    const de = Math.hypot(A[i * 3] - B[i * 3], A[i * 3 + 1] - B[i * 3 + 1], A[i * 3 + 2] - B[i * 3 + 2]);
    const [r, g, b] = heatColor(de / 0.3);
    heat.data[i * 4] = r; heat.data[i * 4 + 1] = g; heat.data[i * 4 + 2] = b; heat.data[i * 4 + 3] = 255;
  }
  const panel = (img) => (img.width >= pw ? resizeBox(img, pw, ph) : resizeNearest(img, pw, ph));
  const panels = [[panel(res._A.src), `A ${nameA}`], [panel(res._B.src), `B ${nameB}`], [resizeNearest(heat, pw, ph), `dE heat-map (0..30+)  score ${res.score}`]];
  panels.forEach(([img, label], i) => {
    const x = pad + i * (pw + pad);
    blit(out, img, x, top);
    drawText(out, x, 3, label.slice(0, Math.floor(pw / FONT_W)), '#d8d8d8');
  });
  // legend ramp under the heat-map
  const lx = pad + 2 * (pw + pad), ly = top + ph + 3;
  for (let x = 0; x < pw; x++) fillRect(out, lx + x, ly, 1, 6, heatColor(x / (pw - 1)));
  drawText(out, pad, ly, `layout dE ${res.layoutDE.toFixed(1)}  palette dE ${res.paletteDE.toFixed(1)}  hist ${res.histOverlap.toFixed(2)}`, '#9aa0aa');
  return out;
}

/**
 * Reads parts of a picture: L at p10 / p50 / p90 and the mean colour (in linear light: what a dither looks like from
 * further off). @param {any} img
 */
function toneReader(img) {
  const lab = imageToOklab(img), d = img.data;
  return (/** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ w, /** @type {number} */ h) => {
    const n = w * h, L = new Float64Array(n), sum = [0, 0, 0];
    let i = 0;
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) { const p = y * img.width + x; L[i++] = lab[p * 3]; for (let k = 0; k < 3; k++) sum[k] += srgbToLinear(d[p * 4 + k]); }
    L.sort();
    const q = (/** @type {number} */ s) => +(100 * L[Math.min(n - 1, Math.round(s * (n - 1)))]).toFixed(1), rgb = sum.map((v) => linearToSrgb(v / n));
    return { L: [q(0.1), q(0.5), q(0.9)], hex: toHex(rgb), mean: rgbToOklab(rgb[0], rgb[1], rgb[2]) };
  };
}

/**
 * How far two parts are apart, in dE: their mean colours, or the step of L at p10 or p90 when it is larger (a mean can
 * match while the darks and the lights do not). @param {ReturnType<ReturnType<typeof toneReader>>} p of A @param {ReturnType<ReturnType<typeof toneReader>>} q of B
 */
function toneGap(p, q) {
  const [dl, da, db] = [0, 1, 2].map((k) => 100 * (q.mean[k] - p.mean[k])), dE = Math.hypot(dl, da, db), d10 = q.L[0] - p.L[0], d90 = q.L[2] - p.L[2];
  const gap = Math.max(dE, Math.abs(d10), Math.abs(d90)), way = (/** @type {number} */ d) => (d > 0 ? 'lighter' : 'darker'), tint = Math.hypot(da, db);
  const more = 100 * (Math.hypot(q.mean[1], q.mean[2]) - Math.hypot(p.mean[1], p.mean[2]));
  const hue = Math.abs(more) >= 0.7 * tint ? (more > 0 ? 'more colourful' : 'greyer') : Math.abs(db) >= Math.abs(da) ? (db > 0 ? 'yellower' : 'bluer') : da > 0 ? 'redder' : 'greener';
  const why = gap < 2 ? 'the same to the eye' : gap === dE ? `B is ${[Math.abs(dl) >= 0.5 * dE ? way(dl) : '', tint >= 0.5 * dE ? hue : ''].filter(Boolean).join(' and ')}`
    : `B's ${gap === Math.abs(d10) ? `darks are ${way(d10)}` : `lights are ${way(d90)}`}`;
  return { a: { L: p.L, hex: p.hex }, b: { L: q.L, hex: q.hex }, dL: +dl.toFixed(1), dE: +dE.toFixed(1), gap: +gap.toFixed(1), why };
}

/**
 * Two pictures cell by cell, row by row. A cell is a share of each picture, so the two may differ in size.
 * @param {any} a @param {any} b @param {number} cols @param {number} rows
 * @returns {{ c: number, r: number, x: number, y: number, w: number, h: number, a: { L: number[], hex: string }, b: { L: number[], hex: string }, dL: number, dE: number, gap: number, why: string }[]}
 *   x, y, w, h: the cell in px of <a> · L: p10, p50, p90 · hex: the mean colour · dL: B - A of the mean's L · gap: how far
 *   apart in dE (toneGap) · why: which of the two is what
 */
export function compareCells(a, b, cols, rows) {
  const at = (/** @type {number} */ k, /** @type {number} */ n, /** @type {number} */ size) => Math.min(size - 1, Math.floor((k * size) / n));
  const cell = (/** @type {any} */ img, /** @type {number} */ c, /** @type {number} */ r) => {
    const x = at(c, cols, img.width), y = at(r, rows, img.height);
    return /** @type {[number, number, number, number]} */ ([x, y, Math.max(1, Math.floor(((c + 1) * img.width) / cols) - x), Math.max(1, Math.floor(((r + 1) * img.height) / rows) - y)]);
  };
  const A = toneReader(a), B = toneReader(b), out = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const [x, y, w, h] = cell(a, c, r); out.push({ c, r, x, y, w, h, ...toneGap(A(x, y, w, h), B(...cell(b, c, r))) }); }
  return out;
}

/**
 * Named boxes of a picture for compare --boxes: lines of name=x,y,w,h (# starts a comment), or JSON: rows of
 * { name, x, y, w, h } (what a page's boxes() returns) or { name: [x, y, w, h] }.
 * @param {string} text @returns {{ name: string, x: number, y: number, w: number, h: number }[]}
 */
export function parseBoxes(text) {
  const row = (/** @type {string} */ name, /** @type {any[]} */ r) => {
    const [x, y, w, h] = r.map((v) => Math.round(Number(v)));
    if (!name || r.length !== 4 || ![x, y, w, h].every(Number.isFinite) || w < 1 || h < 1) throw new Error(`a box is name=x,y,w,h in px, got "${name}=${r.join(',')}"`);
    return { name, x, y, w, h };
  };
  if (/^\s*[[{]/.test(text)) {
    const j = JSON.parse(text);
    return Array.isArray(j) ? j.map((b) => row(String((b && b.name) || ''), b ? [b.x, b.y, b.w, b.h] : [])) : Object.entries(j).map(([name, r]) => row(name, Array.isArray(r) ? r : []));
  }
  return text.replace(/#.*$/gm, '').split(/\s+/).filter(Boolean).map((t) => { const eq = t.lastIndexOf('='); return row(t.slice(0, Math.max(0, eq)), t.slice(eq + 1).split(',')); });
}

/**
 * Two pictures box by box, the box furthest apart first. Boxes are px of <a>; <b> is read at the same share.
 * @param {any} a @param {any} b @param {ReturnType<typeof parseBoxes>} boxes
 */
export function compareBoxes(a, b, boxes) {
  const A = toneReader(a), B = toneReader(b), kx = b.width / a.width, ky = b.height / a.height;
  return boxes.map((q) => {
    const x = Math.min(b.width - 1, Math.round(q.x * kx)), y = Math.min(b.height - 1, Math.round(q.y * ky));
    return { ...q, ...toneGap(A(q.x, q.y, q.w, q.h), B(x, y, Math.max(1, Math.min(b.width - x, Math.round(q.w * kx))), Math.max(1, Math.min(b.height - y, Math.round(q.h * ky))))) };
  }).sort((p, q) => q.gap - p.gap || (p.name < q.name ? -1 : 1));
}

/** The table both --cells and --boxes print. @param {string} head @param {any[]} rows @param {(q: any) => string} name */
function printTones(head, rows, name) {
  const wide = Math.max(head.length, ...rows.map((q) => name(q).length)), tri = (/** @type {number[]} */ v) => v.map((x) => String(Math.round(x)).padStart(2)).join('/').padEnd(16);
  console.log(`  ${head.padEnd(wide)}  px of A             A: L p10/p50/p90  mean      B: L p10/p50/p90  mean         dL    gap`);
  for (const q of rows) console.log(`  ${name(q).padEnd(wide)}  ${`${q.x},${q.y} ${q.w}x${q.h}`.padEnd(19)} ${tri(q.a.L)}  ${q.a.hex}   ${tri(q.b.L)}  ${q.b.hex}  ${`${q.dL > 0 ? '+' : ''}${q.dL.toFixed(0)}`.padStart(5)}  ${q.gap.toFixed(1).padStart(5)}  ${q.why}`);
}

/** The --boxes of compare. @param {any} a @param {any} b @param {ReturnType<typeof parseBoxes>} boxes @param {Record<string, any>} opt @param {string[]} names */
function printBoxes(a, b, boxes, opt, names) {
  const all = compareBoxes(a, b, boxes), rows = all.slice(0, Math.max(1, Math.round(num(opt.worst, 'worst', all.length))));
  if (opt.json) { console.log(JSON.stringify({ a: names[0], b: names[1], boxes: rows }, null, 1)); return; }
  console.log(`A: ${names[0]}   B: ${names[1]}`);
  console.log(`\n${rows.length < all.length ? `the worst ${rows.length} of ${all.length} boxes` : `${all.length} box(es), the worst first`} (gap: dE of the mean colours, or the step of L at p10 / p90 when larger):`);
  printTones('box', rows, (q) => q.name);
}

/** The --cells of compare: the table of L differences, then the worst cells. @param {any} a @param {any} b @param {Record<string, any>} opt @param {number[] | null} rect @param {string[]} names */
function printCells(a, b, opt, rect, names) {
  const [cols, rows] = opt.cells !== undefined ? parseSize(opt.cells, 'cells') : [16, 9], worst = Math.max(1, Math.round(num(opt.worst, 'worst', 8)));
  if (cols > a.width || rows > a.height || cols > b.width || rows > b.height) fail(`--cells ${cols}x${rows}: more cells than px`);
  const cells = compareCells(a, b, cols, rows).map((q) => ({ ...q, x: q.x + (rect ? Math.round(rect[0]) : 0), y: q.y + (rect ? Math.round(rect[1]) : 0) }));
  const byGap = [...cells].sort((p, q) => q.gap - p.gap || p.r - q.r || p.c - q.c).slice(0, worst);
  if (opt.json) { console.log(JSON.stringify({ a: names[0], b: names[1], ...(rect ? { rect } : {}), cols, rows, cells, worst: byGap.map((q) => [q.c, q.r]) }, null, 1)); return; }
  console.log(`A: ${names[0]}   B: ${names[1]}${rect ? `   the part ${rect.join(',')}` : ''}`);
  console.log(`
L of B minus L of A per cell (of the mean colour, x100), ${cols}x${rows} cells of ~${Math.round(a.width / cols)}x${Math.round(a.height / rows)} px:`);
  console.log(`      ${Array.from({ length: cols }, (_, c) => String(c).padStart(4)).join('')}`);
  for (let r = 0; r < rows; r++) console.log(`  ${String(r).padStart(3)} ${cells.slice(r * cols, (r + 1) * cols).map((q) => `${q.dL >= 0.5 ? '+' : ''}${Math.round(q.dL) || 0}`.padStart(4)).join('')}`);
  console.log(`
worst ${byGap.length} cell(s) (gap: dE of the mean colours, or the step of L at p10 / p90 when larger):`);
  printTones('cell', byGap, (q) => `${q.c},${q.r}`);
}

/** The px of <b> that a rect of <a> covers when both fill the same frame: all it touches, so one at least. @param {number[]} r @param {{ width: number, height: number }} a @param {{ width: number, height: number }} b */
function sameShare(r, a, b) {
  const [x, y, w, h] = r.map(Math.round), x0 = Math.floor((x * b.width) / a.width), y0 = Math.floor((y * b.height) / a.height);
  return [x0, y0, Math.min(b.width, Math.ceil(((x + w) * b.width) / a.width)) - x0, Math.min(b.height, Math.ceil(((y + h) * b.height) / a.height)) - y0];
}

function cmdCompare({ pos, opt }) {
  need(pos, 2, 'compare <a> <b> [--rect x,y,w,h] [--cells 16x9 | --boxes file] [--json] [--beside out.png [--scale N]] [--diff out.png]');
  const fit = opt.fit ?? 'stretch', rect = rectOf(opt.rect), byBox = opt.boxes !== undefined, byCell = !byBox && (opt.cells !== undefined || opt.worst !== undefined);
  if (!['stretch', 'crop'].includes(fit)) fail('--fit must be stretch|crop');
  if (byBox && opt.cells !== undefined) fail('--boxes and --cells: pick one');
  if ((byCell || byBox) && (opt.size !== undefined || opt.fit !== undefined)) fail(`--${byBox ? 'boxes' : 'cells'} reads both pictures at their own px: leave out --${opt.size !== undefined ? 'size' : 'fit'}`);
  if (opt.scale !== undefined && opt.beside === undefined) fail('--scale is for --beside');
  let boxes = null;
  if (byBox) boxes = readOption('boxes', opt.boxes, parseBoxes);
  const beside = () => { if (opt.beside !== undefined) { const said = writeBeside(pos, rect, boxes, opt); if (!opt.json) console.log(`\n${said}`); } };
  const wholeA = loadImage(pos[0]), wholeB = loadImage(pos[1]);
  const a = partOf(wholeA, rect, pos[0]), b = partOf(wholeB, rect && sameShare(rect, wholeA, wholeB), pos[1]);
  if (byCell || boxes) {
    if (boxes) {
      const [x0, y0, x1, y1] = rect ? [rect[0], rect[1], rect[0] + rect[2], rect[1] + rect[3]] : [0, 0, wholeA.width, wholeA.height], within = boxes.filter((q) => q.x >= x0 && q.y >= y0 && q.x + q.w <= x1 && q.y + q.h <= y1);
      const out = boxes.filter((q) => !within.includes(q));
      if (out.length && !rect) fail(`--boxes: ${out.map((q) => `${q.name}=${q.x},${q.y},${q.w},${q.h}`).slice(0, 4).join(' ')} is not inside ${pos[0]} (${wholeA.width}x${wholeA.height})`);
      if (!within.length) fail(`--boxes ${opt.boxes}: no box${rect ? ` inside --rect ${rect.join(',')}` : ''}`);
      printBoxes(wholeA, wholeB, boxes = within, opt, [pos[0], pos[1]]);
    } else printCells(a, b, opt, rect, [pos[0], pos[1]]);
    beside();
    if (opt.diff) { saveImage(opt.diff, diffImage(compareImages(a, b, {}), path.basename(pos[0]), path.basename(pos[1]))); if (!opt.json) console.log(`\nwrote ${opt.diff}`); }
    return;
  }
  const size = opt.size ? parseSize(opt.size, 'size') : compareSize(a);
  const res = compareImages(a, b, { size, fit });
  if (opt.diff) saveImage(opt.diff, diffImage(res, path.basename(pos[0]), path.basename(pos[1])));
  const pub = { a: { file: pos[0], width: a.width, height: a.height, ...res.a }, b: { file: pos[1], width: b.width, height: b.height, ...res.b } };
  const jsonOut = {
    ...(rect ? { rect } : {}), score: res.score, layoutDE: +res.layoutDE.toFixed(3), paletteDE: +res.paletteDE.toFixed(3), histOverlap: +res.histOverlap.toFixed(4),
    lumDiff: +res.lumDiff.toFixed(4), subscores: Object.fromEntries(Object.entries(res.subscores).map(([k, v]) => [k, +v.toFixed(4)])),
    weights: res.weights, ...pub,
  };
  if (opt.json) { beside(); return console.log(JSON.stringify(jsonOut, null, 2)); }
  const row = (label, fa, fb, extra = '') => console.log(`  ${label.padEnd(22)} ${String(fa).padStart(8)} ${String(fb).padStart(8)}   ${extra}`);
  const part = rect ? `the part ${rect.join(',')}: ` : '';
  console.log(`A: ${pos[0]} (${part}${a.width}x${a.height})`);
  console.log(`B: ${pos[1]} (${part ? 'the same part: ' : ''}${b.width}x${b.height})`);
  console.log(`\nSIMILARITY SCORE  ${res.score} / 100`);
  console.log('\n  subscore (weight)        value   detail');
  const sub = res.subscores, w = res.weights;
  const line = (k, detail) => console.log(`  ${`${k} (${w[k]})`.padEnd(22)} ${sub[k].toFixed(3).padStart(7)}   ${detail}`);
  line('layout', `mean dE over ${res.grid[0]}x${res.grid[1]} grid = ${res.layoutDE.toFixed(2)}`);
  line('palette', `16-colour palette distance dE = ${res.paletteDE.toFixed(2)}`);
  line('hist', `Oklab histogram intersection = ${res.histOverlap.toFixed(3)}`);
  line('luminance', `mean |dL| over mean+percentiles = ${(res.lumDiff * 100).toFixed(2)}`);
  line('chroma', 'min/max ratio of mean chroma');
  line('detail', 'min/max ratio of edge density');
  line('tone', '|d dark share| + |d bright share|');
  console.log('\n  metric                        A        B');
  for (const k of ['mean', 'p5', 'p25', 'p50', 'p75', 'p95']) row(`L ${k}`, f1(res.a.luminance[k]), f1(res.b.luminance[k]));
  row('contrast (p95-p5)', f1(res.a.luminance.contrast), f1(res.b.luminance.contrast));
  row('chroma mean', f1(res.a.chromaMean), f1(res.b.chromaMean));
  row('saturation mean (HSV)', f1(res.a.saturationMean), f1(res.b.saturationMean));
  row('edge density (x100)', f1(res.a.edgeDensity), f1(res.b.edgeDensity), 'Sobel |grad L| mean @ shorter side 360');
  row('dark share (L<0.2)', pct(res.a.darkShare), pct(res.b.darkShare));
  row('bright share (L>0.8)', pct(res.a.brightShare), pct(res.b.brightShare));
  console.log(`\n  palette A: ${res.a.palette.slice(0, 8).map((c) => c.hex).join(' ')}`);
  console.log(`  palette B: ${res.b.palette.slice(0, 8).map((c) => c.hex).join(' ')}`);
  beside();
  if (opt.diff) console.log(`\nwrote ${opt.diff}`);
}

/**
 * compare --beside: the same part of the two at one size and a whole scale, <a> left of <b> (over it when that is
 * larger in 1920x1080), with the outlines of the --boxes. @param {string[]} files @param {number[] | null} rect
 * @param {ReturnType<typeof parseBoxes> | null} boxes @param {Record<string, any>} opt @returns {string} what was written
 */
function writeBeside(files, rect, boxes, opt) {
  const { a, b, note } = samePart(files[0], files[1], rect), W = a.width, H = a.height, fits = (/** @type {number} */ c) => Math.min(1900 / (c * W), 1040 / ((3 - c) * H));
  const cols = fits(2) >= fits(1) ? 2 : 1, k = opt.scale !== undefined ? Math.max(1, Math.round(num(opt.scale, 'scale'))) : Math.max(1, Math.floor(fits(cols)));
  const [ox, oy] = rect ? rect.map(Math.round) : [0, 0], at = rect ? ` ${rect.map(Math.round).join(',')}` : '';
  const cells = [a, b].map((im, i) => {
    const big = k > 1 ? resizeNearest(im, W * k, H * k) : boxes ? resizeNearest(im, W, H) : im;
    for (const q of boxes || []) { const x = (q.x - ox) * k, y = (q.y - oy) * k; strokeRect(big, x, y, q.w * k, q.h * k, '#ff3cc8'); drawText(big, x + 3, y + 3, q.name, '#101010'); drawText(big, x + 2, y + 2, q.name, '#ffffff'); }
    return { img: big, label: `${'AB'[i]} ${path.basename(files[i])}${at} x${k}`, dims: false };
  });
  saveImage(opt.beside, makeSheet(cells, { cols, cell: [W * k, H * k], labels: true }), { text: SHEET_MARK });
  return `wrote ${opt.beside}: A ${cols === 2 ? 'left of' : 'over'} B, ${W}x${H} px each at x${k}${note}`;
}

// ------------------------------------------------------------------ blink

/**
 * An animated GIF of images of one size, shown for `cs` hundredths of a second each, for ever. The colours are exact:
 * every frame has its own table; a frame of more than 256 colours is brought down to 256 first (k-means).
 * @param {{ width: number, height: number, data: Uint8Array }[]} frames @param {number} cs @returns {Buffer}
 */
export function encodeGif(frames, cs) {
  const { width: W, height: H } = frames[0], out = [];
  const u16 = (/** @type {number} */ v) => [v & 255, (v >> 8) & 255];
  out.push(Buffer.from('GIF89a', 'latin1'), Buffer.from([...u16(W), ...u16(H), 0x70, 0, 0]), Buffer.from([0x21, 0xff, 11]), Buffer.from('NETSCAPE2.0', 'latin1'), Buffer.from([3, 1, 0, 0, 0]));
  for (let im of frames) {
    const index = new Uint8Array(W * H);
    /** @type {Map<number, number>} */ let table = new Map();
    const fill = () => {
      table = new Map();
      for (let i = 0; i < index.length; i++) {
        const k = (im.data[i * 4] << 16) | (im.data[i * 4 + 1] << 8) | im.data[i * 4 + 2];
        let q = table.get(k);
        if (q === undefined) { if (table.size === 256) return false; table.set(k, q = table.size); }
        index[i] = q;
      }
      return true;
    };
    if (!fill()) { im = quantizeImage(im, extractPalette(im, 256, { seed: 1 }), { dither: 'none' }).image; fill(); }
    const bits = Math.max(2, Math.ceil(Math.log2(Math.max(2, table.size)))), rgb = Buffer.alloc(3 << bits);
    for (const [k, q] of table) rgb.set([k >> 16, (k >> 8) & 255, k & 255], q * 3);
    out.push(Buffer.from([0x21, 0xf9, 4, 4, ...u16(cs), 0, 0]), Buffer.from([0x2c, 0, 0, 0, 0, ...u16(W), ...u16(H), 0x80 | (bits - 1)]), rgb, Buffer.from([bits]));
    const lzw = lzwEncode(index, bits);
    for (let i = 0; i < lzw.length; i += 255) { const part = lzw.slice(i, i + 255); out.push(Buffer.from([part.length]), Buffer.from(part)); }
    out.push(Buffer.from([0]));
  }
  out.push(Buffer.from([0x3b]));
  return Buffer.concat(out);
}

/** The LZW codes of a GIF image, packed low bit first. @param {Uint8Array} index @param {number} bits colour bits, 2 … 8 @returns {number[]} */
function lzwEncode(index, bits) {
  const clear = 1 << bits, end = clear + 1;
  /** @type {number[]} */ const bytes = [];
  /** @type {Map<number, number>} */ let codes = new Map();
  let size = bits + 1, next = end + 1, hold = 0, held = 0;
  const emit = (/** @type {number} */ c) => { hold |= c << held; held += size; while (held >= 8) { bytes.push(hold & 255); hold >>>= 8; held -= 8; } };
  emit(clear);
  let at = index[0];
  for (let i = 1; i < index.length; i++) {
    const key = (at << 8) | index[i], hit = codes.get(key);
    if (hit !== undefined) { at = hit; continue; }
    emit(at);
    if (next === 4096) { emit(clear); codes = new Map(); size = bits + 1; next = end + 1; }
    else { if (next >= 1 << size) size++; codes.set(key, next++); }
    at = index[i];
  }
  emit(at); emit(end);
  if (held) bytes.push(hold & 255);
  return bytes;
}

/** Two pictures in turn in one GIF, and where they differ. */
function blinkPair([fa, fb], opt) {
  if (!opt.out) fail('blink: two pictures go to a GIF: --out ab.gif');
  if (!/\.gif$/i.test(String(opt.out))) fail(`blink: --out ${opt.out} must be a .gif for two pictures (tiles.png is for a folder of frames)`);
  for (const k of ['loop', 'ride', 'worst', 'frame']) if (opt[k] !== undefined) fail(`blink: --${k} is for a folder of frames`);
  const rect = rectOf(opt.rect), { a, b, note } = samePart(fa, fb, rect), W = a.width, H = a.height;
  let n = 0, x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let i = 0; i < W * H; i++) {
    if (a.data[i * 4] === b.data[i * 4] && a.data[i * 4 + 1] === b.data[i * 4 + 1] && a.data[i * 4 + 2] === b.data[i * 4 + 2]) continue;
    const x = i % W, y = (i - x) / W;
    n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const hold = num(opt.hold, 'hold', 0.5), k = opt.scale !== undefined ? Math.max(1, Math.round(num(opt.scale, 'scale'))) : Math.max(1, Math.floor(960 / Math.max(W, H)));
  if (!(hold >= 0.02 && hold <= 60)) fail('blink: --hold takes 0.02 to 60 seconds');
  const frames = [[a, `A ${path.basename(fa)}`], [b, `B ${path.basename(fb)}`]].map(([im, label]) => {
    const f = createImage(W * k, H * k + FONT_H + 4, [17, 17, 17, 255]);
    blit(f, k > 1 ? resizeNearest(im, W * k, H * k) : im, 0, 0);
    drawText(f, 2, H * k + 3, String(label).slice(0, Math.max(1, Math.floor((W * k - 4) / FONT_W))), '#d8d8d8');
    return f;
  });
  fs.mkdirSync(path.dirname(path.resolve(opt.out)), { recursive: true });
  fs.writeFileSync(opt.out, encodeGif(frames, Math.round(hold * 100)));
  const ox = rect ? Math.round(rect[0]) : 0, oy = rect ? Math.round(rect[1]) : 0;
  const box = n ? [ox + x0, oy + y0, x1 - x0 + 1, y1 - y0 + 1] : null;
  if (opt.json) { console.log(JSON.stringify({ a: fa, b: fb, ...(rect ? { rect } : {}), differ: n, share: +((100 * n) / (W * H)).toFixed(2), box, out: opt.out }, null, 1)); return; }
  console.log(`blink: ${n} px differ (${((100 * n) / (W * H)).toFixed(1)} % of ${W}x${H})${box ? `, all inside ${box.join(',')}` : ': the two are the same'}${note}`);
  console.log(`  wrote ${opt.out} (${W * k}x${H * k} + a label, x${k}, A and B ${hold} s each)`);
}

/** One-frame blinks in a folder of frames (lib/measure.mjs blinkTracker). */
async function blinkClip(dir, opt) {
  for (const k of ['scale', 'hold']) if (opt[k] !== undefined) fail(`blink: --${k} is for two pictures`);
  if (opt.out !== undefined && !/\.png$/i.test(String(opt.out))) fail(`blink: --out ${opt.out} must be a .png for a folder of frames`);
  const { BLINK, blinkTracker } = await import('./lib/measure.mjs');
  const files = framesOf(dir), N = files.length;
  if (N < 3) fail(`blink: ${dir} holds ${N} PNG frame(s); a blink takes three (record.mjs --frames <dir> writes them)`, 1);
  const first = loadImage(files[0]), W = first.width, H = first.height, rect = rectOf(opt.rect);
  if (rect) partOf(first, rect, files[0]);
  const [rx, ry, rw, rh] = (rect || [0, 0, W, H]).map(Math.round), t = blinkTracker(W, H, rect && [rx, ry, rw, rh]);
  const ride = opt.ride === undefined ? null : String(opt.ride).split(',').map(Number);
  if (ride && (ride.length !== 2 || !ride.every(Number.isFinite))) fail(`blink: --ride ${opt.ride} must be vx,vy: px a frame`);
  if (ride && opt.loop) fail('blink: --ride and --loop do not go together: what runs past is somewhere else when the loop closes');
  // (riding along: frame i as seen from what has moved i times vx, vy; what lies outside the picture then is black)
  const frameOf = (/** @type {number} */ i) => {
    const im = i ? loadImage(files[i]) : first, dx = ride ? Math.round(ride[0] * i) : 0, dy = ride ? Math.round(ride[1] * i) : 0;
    if (!dx && !dy) return im;
    const out = createImage(W, H);
    for (let y = Math.max(0, -dy); y < Math.min(H, H - dy); y++) { const a = Math.max(0, -dx), b = Math.min(W, W - dx); if (b > a) out.data.set(im.data.subarray(((y + dy) * W + a + dx) * 4, ((y + dy) * W + b + dx) * 4), (y * W + a) * 4); }
    return out;
  };
  for (let i = 0; i < N; i++) t.add(frameOf(i));
  const r = t.result(!!opt.loop), top = Math.max(1, Math.round(num(opt.worst, 'worst', 8)));
  // where the boil is: the px that blink BLINK.many times or more, by ninths of the part looked at
  /** @type {Map<string, number>} */ const where = new Map();
  /** @type {{ x: number, y: number, n: number }[]} */ const px = [];
  for (let o = 0; o < r.heat.length; o++) {
    if (!r.heat[o]) continue;
    const x = o % rw, y = (o - x) / rw;
    px.push({ x: rx + x, y: ry + y, n: r.heat[o] });
    if (r.heat[o] >= BLINK.many) { const nm = regionName(Math.min(2, Math.floor((3 * x) / rw)), Math.min(2, Math.floor((3 * y) / rh))); where.set(nm, (where.get(nm) || 0) + 1); }
  }
  px.sort((p, q) => q.n - p.n || p.y - q.y || p.x - q.x);
  const frames = r.perFrame.map((n, i) => ({ frame: i, n })).filter((f) => f.n).sort((p, q) => q.n - p.n || p.frame - q.frame), places = [...where].sort((p, q) => q[1] - p[1] || (p[0] < q[0] ? -1 : 1));
  const row = { frames: N, ...(rect ? { rect: [rx, ry, rw, rh] } : {}), blinks: r.blinks, px: r.px, boil: r.boil, worst: px.slice(0, top), worstFrames: frames.slice(0, top), where: Object.fromEntries(places) };
  if (opt.json) console.log(JSON.stringify(row, null, 1));
  else {
    console.log(`blink: ${N} frames${rect ? `, the part ${row.rect?.join(',')}` : ''}${opt.loop ? ', a loop' : ride ? `, riding along at ${ride} px a frame` : ''}: ${r.px} px go to another colour for one frame and back (${r.blinks} times in all); ${r.boil} of them ${BLINK.many} times or more: ${r.boil ? 'a boil' : 'no boil'}`);
    if (places.length) console.log(`  the boil: ${places.map(([k, n]) => `${k} ${n} px`).join(', ')}`);
    if (px.length) console.log(`  px that blink most: ${row.worst.map((p) => `${p.x},${p.y} ${p.n}x`).join(' · ')}`);
    if (frames.length) console.log(`  frames with most blinks: ${row.worstFrames.map((f) => `${f.frame} (${f.n} px)`).join(' · ')}`);
  }
  if (!opt.out) return;
  const f = opt.frame !== undefined ? Math.round(num(opt.frame, 'frame')) : frames[0]?.frame;
  if (f === undefined) { if (!opt.json) console.log('  no tiles: nothing blinks'); return; }
  if (!(f >= 0 && f < N) || (!opt.loop && (f === 0 || f === N - 1))) fail(`blink: --frame ${f} has no frame on both sides (0..${N - 1}${opt.loop ? '' : '; --loop joins the ends'})`);
  const three = [f - 1, f, f + 1].map((i) => partOf(frameOf((i + N) % N), [rx, ry, rw, rh], files[(i + N) % N])), marks = createImage(rw, rh);
  for (let o = 0; o < rw * rh; o++) {
    const c = three.map((im) => (im.data[o * 4] << 16) | (im.data[o * 4 + 1] << 8) | im.data[o * 4 + 2]), hit = c[1] !== c[0] && c[2] === c[0];
    marks.data.set(hit ? [255, 32, 32, 255] : [im8(three[1], o), im8(three[1], o), im8(three[1], o), 255], o * 4);
  }
  const k = Math.max(1, Math.min(8, Math.floor(480 / Math.max(rw, rh))));
  saveImage(opt.out, makeSheet([...three.map((im, i) => ({ img: im, label: `#${(f - 1 + i + N) % N}`, dims: false })), { img: marks, label: `blinks at #${f}`, dims: false }], { cols: rw > 2 * rh ? 1 : rw * k * 4 > 2400 ? 2 : 4, cell: [rw * k, rh * k], labels: true }), { text: SHEET_MARK });
  if (!opt.json) console.log(`  wrote ${opt.out} (frame ${f} between its neighbours, x${k}, and the px that blink there in red)`);
}

/** a px dimmed to a quarter of its luma @param {any} im @param {number} o */
const im8 = (im, o) => (im.data[o * 4] * 2 + im.data[o * 4 + 1] * 5 + im.data[o * 4 + 2]) >> 5;

function cmdBlink({ pos, opt }) {
  need(pos, 1, 'blink <a> <b> --out ab.gif [--rect x,y,w,h]   or: blink <folder of PNG frames> [--rect x,y,w,h] [--loop] [--out tiles.png]');
  if (pos.length === 2) return blinkPair(pos, opt);
  if (pos.length > 2) fail('blink: two pictures, or one folder of PNG frames');
  if (!fs.existsSync(pos[0])) fail(`no such file: ${pos[0]}`);
  if (!isFolder(pos[0])) fail(`blink: ${pos[0]} is one file. Give two pictures, or a folder of PNG frames (record.mjs --frames <dir>; the compression of a video blinks px of its own)`);
  return blinkClip(pos[0], opt);
}

// ------------------------------------------------------------------ plan, regions, objects, figure

async function cmdPlan({ pos, opt }) {
  const P = await import('./lib/plan.mjs');
  const size = opt.size ? parseSize(opt.size, 'size') : undefined;
  if (opt.template) {   // colours as "#rrggbb" text (a brief accepts it; JSON has no 0x…)
    const hex = (/** @type {string} */ k, /** @type {any} */ v) => ((k === 'tone' || k === 'color') && Number.isInteger(v) ? `#${v.toString(16).padStart(6, '0')}` : v);
    if (opt.view !== undefined && (opt.view !== 'above' || opt.kind !== 'game')) fail('plan: --view above goes with --kind game (a floor seen from above); a side view needs no --view');
    console.log(JSON.stringify(P.planTemplate(size, String(opt.kind ?? ''), String(opt.view ?? '')), hex, 2));
    return;
  }
  let plan, picture = null;
  if (opt.brief) plan = P.planFromBrief(readOption('brief', opt.brief, JSON.parse), { size, seed: opt.seed !== undefined ? num(opt.seed, 'seed') : undefined });
  else {
    if (!pos[0]) fail('plan: give a picture, or --brief <file>, or --template');
    picture = loadImage(pos[0]);
    plan = P.planFromImage(picture, { size, planes: opt.planes !== undefined ? num(opt.planes, 'planes') : undefined, seed: opt.seed !== undefined ? num(opt.seed, 'seed') : undefined, name: path.basename(pos[0]) });
  }
  const problems = P.validatePlan(plan);
  if (opt.out) { fs.mkdirSync(path.dirname(path.resolve(opt.out)), { recursive: true }); fs.writeFileSync(opt.out, JSON.stringify(plan, null, 1) + '\n'); }
  console.log(`plan: ${plan.size.join('x')} · planes ${plan.planes.map((p) => `${p.name} ${p.value ? p.value.join('-') : '?'}`).join(', ')} · ${plan.shapes.length} shapes · ${Object.keys(plan.palette.ramps).length} ramps, ${new Set(plan.palette.colors).size} colours`);
  const k = plan.light.key;
  console.log(`light: key from ${k.azimuth} deg, elevation ${k.elevation}${k.behind ? ', behind the scene' : ''} · haze ${Math.round(plan.light.haze.from * 100)}-${Math.round(plan.light.haze.to * 100)} % · ${plan.light.lamps.length} lamp(s) · ${plan.light.mirrors.length} mirror(s) · ${plan.motion.length} thing(s) that would move`);
  for (const n of plan.notes || []) console.log(`note: ${n}`);
  for (const pr of problems) console.log(pr);
  const loads = !problems.some((x) => x.startsWith('invalid: ')), { planHero, squintOf } = await import('./lib/squint.mjs');
  if (loads) for (const n of [...P.planNotes(plan), ...await planHero(plan)]) console.log(n);
  if (loads && picture && !plan.shapes.some((s) => s.hero === true)) console.log(`note: ${squintOf({ frame: resizeBox(P.cropAspect(picture, plan.size[0] / plan.size[1]), plan.size[0], plan.size[1]), plan }).lines[0].replace(/^SQUINT: no hero is named\. /, 'at a squint the picture says what it is about: ')} The shape that is the hero gets hero: true in the plan`);
  if (opt.cam !== undefined && !(opt.sheet || opt.blockout)) fail('plan: --cam moves the view of --blockout and --sheet; give one of them');
  if (opt.sheet || opt.blockout) {
    let image = null, cam = null;
    if (problems.some((x) => /^(invalid|contradiction): |^missing: (size|planes|a play plane)/.test(x)) && !plan.planes.some((p) => p.depth === 0)) console.log('blockout: not rendered, the plan does not load (see the lines above)');
    else {
      if (opt.forms && opt.flat) fail('plan: give --forms or --flat, not both (flat is the default)');
      const r = await P.renderBlockout(plan, { forms: !!opt.forms, cam: opt.cam !== undefined ? num(opt.cam, 'cam') : undefined });
      image = r.image; cam = r.cam;
      const [SW, SH] = r.blockout.size;
      if (SW > plan.size[0] || SH > plan.size[1]) console.log(`blockout: one view of a ${SW}x${SH} scene, x ${cam[0]}–${cam[0] + plan.size[0]}${opt.cam !== undefined ? '' : ' (the first view; --cam <x> for another)'}`);
      for (const w of r.warnings.slice(0, 6)) console.log(`blockout: ${w}`);
      if (opt.blockout) { saveImage(opt.blockout, image); console.log(`wrote ${opt.blockout}`); }
    }
    if (opt.sheet) { saveImage(opt.sheet, P.planSheet(plan, { picture, blockout: image, cam })); console.log(`wrote ${opt.sheet}`); }
  }
  const broken = problems.filter((x) => x.startsWith('invalid: ')).length;
  if (opt.out) console.log(`wrote ${opt.out}${broken ? `, which does not load: ${broken} invalid: line${broken > 1 ? 's' : ''} above` : ''}`);
  else if (!opt.sheet && !opt.blockout) console.log(JSON.stringify(plan, null, 1));
  if (broken) process.exitCode = 1;
}

/** The squint test of any picture (lib/squint.mjs): a reference before it is planned, a frame by hand. */
async function cmdSquint({ pos, opt }) {
  if (!pos[0]) fail('squint: give a picture');
  const { squintOf, squintSheet } = await import('./lib/squint.mjs'), img = loadImage(pos[0]);
  const { S, lines } = squintOf({ frame: img, given: opt.hero === undefined ? null : String(opt.hero) });
  if (opt.hero !== undefined && !S.hero) fail(`squint: --hero ${opt.hero}: a picture has no names; give the hero's box as x,y,w,h in its px`);
  for (const l of lines.slice(0, S.hero ? 2 : 1)) console.log(l);
  if (opt.out) { saveImage(opt.out, squintSheet(img, S)); console.log(`wrote ${opt.out}`); }
}

async function cmdPlanCheck({ pos }) {
  if (!pos[0]) fail('plan-check: give a plan.json');
  const { validatePlan, planNotes } = await import('./lib/plan.mjs'), { planHero } = await import('./lib/squint.mjs');
  const plan = JSON.parse(fs.readFileSync(pos[0], 'utf8')), problems = validatePlan(plan);
  for (const p of problems) console.log(p);
  if (!problems.some((x) => x.startsWith('invalid: '))) for (const n of [...planNotes(plan), ...await planHero(plan)]) console.log(n);
  if (!problems.length) console.log('plan-check: nothing missing, nothing contradictory');
  else process.exitCode = 1;
}

/**
 * The region sheet, worst first. Per region: the whole region (as large as fits), then a window from its middle AT 4x
 * (a sixth of the picture's shorter side on each side, so the render and the reference show the same part whatever
 * their sizes; 4x of a frame whose shorter side is 360, the same field of view at any other size), and the same two
 * of the reference. What a surface is made of is judged in the 4x window.
 * @param {any} render @param {any} ref @param {any[]} rows regionCompare() rows @param {number[]} [view] the part of
 *   the scene the render shows @param {number[]} [refView] the part the reference shows (default: the same)
 */
export function regionSheet(render, ref, rows, view = [0, 0, 1, 1], refView = view) {
  const cellMax = 240, pad = 6, lh = FONT_H + 1, items = [];
  const rect = (im, view, r) => { const x = Math.max(0, Math.round(((r.box[0] - view[0]) / view[2]) * im.width)), y = Math.max(0, Math.round(((r.box[1] - view[1]) / view[3]) * im.height));
    return [x, y, Math.max(2, Math.min(im.width - x, Math.round((r.box[2] / view[2]) * im.width))), Math.max(2, Math.min(im.height - y, Math.round((r.box[3] / view[3]) * im.height)))]; };
  const whole = (im, view, r) => { const [x, y, w, h] = rect(im, view, r), c = crop(im, x, y, w, h), k = Math.floor(cellMax / Math.max(w, h)); return k >= 1 ? resizeNearest(c, w * k, h * k) : fitImage(c, cellMax, cellMax); };
  const close = (im, view, r) => {
    const [x, y, w, h] = rect(im, view, r), s = Math.max(8, Math.round(Math.min(im.width, im.height) / 6)), cw = Math.min(w, s), ch = Math.min(h, s);
    const c = crop(im, x + ((w - cw) >> 1), y + ((h - ch) >> 1), cw, ch), z = Math.max(1, Math.round(cellMax / s));
    return { img: resizeNearest(c, cw * z, ch * z), z };
  };
  const wrap = (text, n) => { const out = []; let line = ''; for (const word of String(text).split(' ')) { if (line && line.length + 1 + word.length > n) { out.push(line); line = word; } else line = line ? `${line} ${word}` : word; } if (line) out.push(line); return out.slice(0, 4); };
  for (const r of rows) {
    const a = whole(render, view, r), a4 = close(render, view, r), b4 = ref ? close(ref, refView, r) : null, b = ref ? whole(ref, refView, r) : null;
    items.push({ r, cells: [{ img: a, label: 'now' }, { img: a4.img, label: `now, its middle at ${a4.z}x` }, ...(b4 && b ? [{ img: b4.img, label: `reference, its middle at ${b4.z}x` }, { img: b, label: 'reference' }] : [])] });
  }
  const W = pad + Math.max(...items.map((it) => it.cells.reduce((s, c) => s + c.img.width + pad, 0)), 480), cols = Math.floor((W - 2 * pad) / FONT_W);
  for (const it of items) it.lines = it.r.ok ? [] : wrap(it.r.hint, cols);
  const H = pad + items.reduce((s, it) => s + lh * (2 + it.lines.length) + Math.max(...it.cells.map((c) => c.img.height)) + pad * 2, 0);
  const sheet = createImage(W, H, [17, 17, 17, 255]);
  let y = pad;
  for (const it of items) {
    drawText(sheet, pad, y, `${it.r.name}  ${it.r.ok ? 'ok' : 'OFF'} ${it.r.worst} ${it.r.now ?? '-'}${it.r.ref != null ? ' / ref ' + it.r.ref : ''}  gap ${it.r.gap}`, it.r.ok ? [150, 220, 150, 255] : [255, 170, 90, 255]);
    y += lh;
    for (const l of it.lines) { drawText(sheet, pad, y, l, [200, 200, 200, 255]); y += lh; }
    let x = pad;
    for (const c of it.cells) { drawText(sheet, x, y, c.label.slice(0, Math.max(3, Math.floor(c.img.width / FONT_W))), [140, 140, 140, 255]); blit(sheet, c.img, x, y + lh); x += c.img.width + pad; }
    y += lh + Math.max(...it.cells.map((c) => c.img.height)) + pad * 2;
  }
  return sheet;
}

function cmdRegions({ pos, opt }) {
  if (!pos[0] || !opt.plan) fail('regions: regions <render> [<ref>] --plan plan.json');
  const plan = readOption('plan', opt.plan, JSON.parse), render = loadImage(pos[0]), ref = pos[1] ? loadImage(pos[1]) : null;
  const view = opt.view ? String(opt.view).split(',').map(Number) : undefined;
  if (view && (view.length !== 4 || view.some((v) => !Number.isFinite(v)))) fail('--view expects x,y,w,h as fractions of the scene');
  const rows = regionCompare(render, ref, plan, { view }), rep = objectRepetition(render, plan, { view });
  if (opt.json) { console.log(JSON.stringify({ rows, objects: rep }, null, 1)); return; }
  if (!rows.length) console.log('regions: the plan names no region (regions: [{ name, box, shape }])');
  console.log(`regions: ${rows.filter((r) => !r.ok).length} of ${rows.length} off ${ref ? 'the reference' : 'the plan (no reference given)'} (a gap over 1 is seen; lengths in units = px at a shorter side of ${REGION.side})`);
  for (const r of rows) console.log(`  ${r.ok ? 'ok ' : 'OFF'} ${r.name.padEnd(12)} ${r.worst.padEnd(11)} ${String(r.now ?? '-').padStart(6)} ${r.ref != null ? `ref ${String(r.ref).padStart(6)}` : ''.padStart(10)}  gap ${r.gap.toFixed(2)}  ${r.ok ? '' : r.hint}`);
  for (const g of rep.groups) console.log(`  ${g.flagged ? 'OFF' : 'ok '} group ${g.group}: ${g.n} shapes, ${g.twins} twins`);
  if (rep.text) console.log(`OBJECTS — ${rep.text}`);
  if (opt.sheet && rows.length) { saveImage(opt.sheet, regionSheet(render, ref, rows, view)); console.log(`wrote ${opt.sheet}`); }
}

function cmdObjects({ pos, opt }) {
  if (!pos[0]) fail('objects: give a picture');
  const r = stampedObjects(loadImage(pos[0]));
  if (opt.json) { console.log(JSON.stringify(r, null, 1)); return; }
  console.log(`objects: ${r.share} % of the frame repeats px for px at an offset${r.sets.length ? ` (${r.sets.length} offset(s), up to ${r.copies} copies)` : ''}`);
  for (const s of r.sets) console.log(`  area at ${Math.round(s.box[0] * 100)},${Math.round(s.box[1] * 100)} % (${Math.round(s.box[2] * 100)}x${Math.round(s.box[3] * 100)} %) again at ${s.dx},${s.dy} units`);
  if (r.text) console.log(`STAMPED — ${r.text}`);
}

function cmdFigure({ pos, opt }) {
  if (!pos[0] || !opt.box) fail('figure: figure <shot.png> --box x,y,w,h [--state name]');
  const box = String(opt.box).split(',').map(Number);
  if (box.length !== 4 || box.some((v) => !Number.isFinite(v))) fail('--box expects x,y,w,h in px of the shot');
  const r = figureRead(loadImage(pos[0]), box, { state: opt.state });
  if (opt.json) { console.log(JSON.stringify(r, null, 1)); return; }
  console.log(`figure: ${r.ok ? 'reads' : 'DOES NOT READ'} — ${r.text}`);
}

// ------------------------------------------------------------------ main

const COMMANDS = {
  info: cmdInfo, grid: cmdGrid, downsample: cmdDownsample, palette: cmdPalette, quantize: cmdQuantize, crop: cmdCrop,
  resize: cmdResize, sheet: cmdSheet, frames: cmdFrames, stats: cmdStats, compare: cmdCompare,
  blink: cmdBlink, plan: cmdPlan, 'plan-check': cmdPlanCheck, squint: cmdSquint, regions: cmdRegions, objects: cmdObjects, figure: cmdFigure,
};

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') { console.log(HELP); return; }
  const fn = COMMANDS[cmd];
  if (!fn) fail(`unknown command "${cmd}" (commands: ${Object.keys(COMMANDS).join(', ')}; see --help)`);
  const args = parseArgs(rest);
  if (args.opt.help) { console.log(HELP); return; }
  const oops = (e) => { if (e.code === 'ENOENT' && e.path) fail(`no such file: ${e.path}`); fail(args.opt.verbose ? e.stack : e.message, e instanceof UsageError ? 2 : 1); };
  try {
    checkArgs(cmd, args);
    const r = fn(args);
    if (r && typeof r.then === 'function') r.catch(oops);
  } catch (e) { oops(e); }
}

if (isMain(import.meta.url)) main();

export { makeSheet, downsample, regionRead };
