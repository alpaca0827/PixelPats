#!/usr/bin/env node
// @ts-check
// record — deterministic, frame-stepped video capture of a pixelcore page (no wall clock involved).
// Per output frame: <hook>.time(from + i/fps) (or <hook>.step(60/fps)) then a settled <hook>.capture(view).
// Frames are PNGs at the internal resolution; ffmpeg (if present) encodes an H.264 MP4 and/or a GIF with an integer
// nearest-neighbour upscale so pixels stay square (the automatic one is even: 4:2:0 colour then stays on whole art
// px). Without ffmpeg the PNG sequence is the output.
// See --help.

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseArgs, num, parseSize, runMain, UsageError, fmtBytes, isMain, checkOutputs, pageFiles, tempBase } from './lib/cli.mjs';
import { openPx, withParams, parseExtra, pageParams, H, contractInfo, sibling, ensureDirFor, pageProblems, loadTimeline, projectKind, printGate } from './lib/px.mjs';
import { DEFAULT_HOOK, BASE_NOTE } from './harness.mjs';
import { decodePNG } from './lib/png.mjs';
import { makeSheet } from './refkit.mjs';
import { upscaleWithin, cellFor } from './lib/frame.mjs';
import { saveImage, createImage, crop as cropImage } from './lib/image.mjs';
import { findTool, missingNote, autoUpscale, chromaNote, mp4Args, upscaleArgs, gifDelays, PIX_FMTS } from './lib/ffmpeg.mjs';
import { encodePNG } from './lib/png.mjs';
import { MOTION, registeredDiff, estimateShift, tileCoverage, deadText, seamDelta, pairLimit, tileChanges, cadenceTile, cadence, faintMovers, travelTracker, markTracker } from './lib/coverage.mjs';
import { lookLine } from './lib/routes.mjs';
import { shapeBox } from './lib/region.mjs';
import { camExpr, camOf, actorsExpr } from './lib/cam.mjs';
import { BLINK, blinkTracker, massMotion, figureClip, clipLine, NO_FIGURE } from './lib/measure.mjs';
import { depthZ, bandsFromLayers, bandsFromDepth, bandMap } from './look.mjs';
import { changeReport, changeLines, jumpWatch, jumpLines, stripFrames, whereDiffer, whereLine } from './lib/change.mjs';
import { seamJump, strangers } from './lib/seam.mjs';
import { EVENT, eventWatch, eventLines, eventMeasure } from './lib/event.mjs';
import { fileURLToPath } from 'node:url';

const HELP = `record — deterministic frame-stepped capture -> MP4 (H.264) / GIF / PNG sequence + contact sheet

  node scripts/record.mjs <url> --out clip.mp4 --seconds 4 [options]

  --out <file>       .mp4 (default), .gif, or a directory (PNG sequence only)
  --seconds <s>      clip length (required unless --frames-count)
  --frames-count <n> number of frames instead of --seconds
  --fps <n>          frames per second (default 30; in step mode 60 must be divisible by it)
  --from <s>         start time in seconds (time mode; default 0)
  --mode time|step   time: <hook>.time(from + i/fps) per frame (films / loops; the default)
                     step: <hook>.step(60/fps) per frame: the live simulation from the loaded state (gameplay,
                     interactive UI). --input implies it; --audio implies it unless the scene has a score
  --input <file>     scripted input: a JSON array of timeline steps applied from frame 0, e.g.
                     [{"at":0,"hold":"right"},{"t":1.2,"tap":"jump","ticks":10},{"t":2,"click":[120,80]}]
                     (keys: at|t, hold, release, tap, ticks, click, pointer, down, stick, glide, ease; core/input.js).
                     "glide": 40 on a pointer or a click sweeps there in 40 ticks instead of jumping. The same file gives
                     the same video. A page can also script itself: app.param('demo') + input.script.timeline
  --audio            give the video its sound, rendered offline and muxed into the MP4 (AAC); also writes <out>.wav.
                     A scene with a \`score\` (createScore: cues on the scene clock, a film or loop): time mode, the score
                     is rendered for [from, from + seconds); a whole number of loops comes out seamless. Otherwise
                     step mode: every audio call is traced (?audiotrace=1, simulation clock) and replayed.
                     Needs createApp with audio (e.g. audio: { manifest: {} })
  --hud              keep the HUD / UI (drawUi). The default adds nohud=1: a UI screen, a menu demo or a game with a
                     HUD needs --hud
  --upscale <n|auto> integer nearest-neighbour upscale for the video; --scale is the same option. Default auto: the
                     smallest n that brings the SHORTER side to 720 px or more, made EVEN (360 -> x2, 270 -> x4,
                     180 -> x4), never past 1920 px on the longer side. An MP4 in yuv420p stores one colour sample per
                     2x2 output px: an odd factor (x1, x3) smears 1 px colour detail, and record prints a WARNING.
                     A file at the art's own size is the GIF or the PNG frames; the MP4 is the even upscale
  --pix-fmt <f>      the MP4's pixel format: yuv420p (default; plays everywhere) or yuv444p (full colour per px at
                     any factor, a few % larger; some players and platforms do not decode H.264 4:4:4)
  --size <WxH>       output video size: largest integer upscale that fits, letterboxed to exactly WxH (an odd
                     factor warns as above)
  --gif [file]       also write a GIF (default <out>.gif); palette from the clip, no dithering. A GIF delay is a whole
                     number of hundredths of a second: at 20, 25 or 50 fps every frame lasts the same; at 30 fps they
                     last 3 and 4 cs in turn, and record says so in one line. With --motion the cadence is then judged
                     for the GIF too ("CADENCE in the GIF"): a hold of 3 frames is even there (10 cs), one of 2 is not
  --gif-upscale <n>  the GIF's own integer upscale (default: the largest n that keeps the GIF's LONGER side <= 640 px, at
                     least 1; --upscale does not change it). GIFs grow fast: x2 of a busy 640x360 6 s loop is ~5-10 MB
  --crop <x,y,w,h>   cut every frame to this rect (internal px) before the MP4 / GIF / sheet / motion map: a character
                     clip framed on the figure. Upscales are then picked for the crop (auto: shorter side >= 720 for the
                     MP4, longer side <= 640 for the GIF), always nearest-neighbour
  --box <name>       crop to an actor box from the scene's boxes() (as shot.mjs --box): the union of that box over the
                     whole clip, plus --box-margin px (default 8). A walk across the frame gives a wide strip: record
                     the walk cycle in place (the figure's own loop) for a tight character GIF
  --loudness <LUFS>  with --audio: measure the WAV (ffmpeg ebur128) and apply ONE constant gain to reach this integrated
                     loudness (e.g. -16), capped so the true peak stays <= -1 dBFS. One gain for the whole file keeps a
                     seamless loop seamless (a normalising filter that rides the level would break it)
  --dry-estimate     time a few frames spread through the clip (start, middle, end), print the projected capture time
                     and exit without recording. Per-frame cost grows as a game scene fills: budget from this, not from
                     the first frames. Writes <out>.estimate.json, which round.mjs uses to time CAPTURE NOW
  --motion           write <out>.motion.png (where pixels change: frame dimmed, change count as heat) and report the
                     change PER FRAME: mean, median, 95th percentile and max of the px that change at a frame step,
                     the five largest steps with their frame and time, and a comb detector that names a beat every N
                     frames ("PULSE" when each beat re-tones 8 % of the frame or more: a light or palette that
                     changes in held stops; "LARGE STEP" for a single frame like that). The whole series is in the
                     facts file (motion.change.counts: entry i is the change from frame i to i + 1).
                     The SEAM (last -> first frame): in time mode the frame at t = from + seconds is rendered once
                     more and compared with the first: FAIL when it differs and the page states a loop (state().loop)
                     of which the clip holds a whole number. A page that reads its clock modulo T passes that whatever
                     it draws, so the step INTO that frame is judged too, the camera's travel taken out: a JUMP (FAIL)
                     when clearly more px than in any step inside the clip hold a colour that stood nowhere near them
                     the frame before. OK is both. Not seen: a jump of 4 px or less, and one star among many. Where no such
                     frame can be compared (step mode) or the clip is not a stated loop, the line says so and gives
                     the seam's px beside the steps inside the clip: that is no verdict. Flicker shows as isolated hot px. A MOVING CAMERA is taken out first: the page's
                     camera is read per frame (state().cam) and every 20 px tile is compared at the shift of its own
                     plane (parallax 0 … 1.5 of the move), so the map shows what moves IN the world, not the scroll.
                     A page that reports no camera: the shift is estimated from the frames, and record says so.
                     Also prints the motion COVER: the share of 16x9 screen tiles with any change, and the static regions;
                     the motion BY AREA (px that ever change) with every large mass that barely moves or not at all (the
                     depth planes of a still camera, else the thirds of the frame); and the FIGURES over the whole clip:
                     per actor box and state (state().<name>.state), the colour distance of head, body and legs to what
                     is behind them, and the share of samples in which a part is lost
                     The camera is read as { x, y }, a plain number (x) or [x, y]; one that cannot be read is a WARNING
                     THE MOTION MEASURES (a still camera; written to the facts file as look: [{ id, ok, measure }],
                     which round.mjs reads):
                       event        does anything HAPPEN? The mean difference of a 160x90 grey copy every 0.1 s, as a
                                    row of blocks: EVENT OK when its peak is ${EVENT.peak} x its median or more and
                                    ${EVENT.least} grey levels or more, with the second,
                                    what answered within ${EVENT.within} s (the light, rows of boxes(), kits that hear a
                                    life.cue, else places) and when the picture is at rest again; a WARNING when the
                                    curve is flat. A moving camera: the peak only. Not judged: a crop, a still, a --game
                                    clip, a part of a loop, a clip of fewer than ${EVENT.steps} steps
                       cadence      a part that moves in held steps at a steady rate (3 tiles or more that change
                                    only on its steps, something in it jumping 2 px or more a step): CADENCE OK when
                                    every hold is the same number of frames; a CADENCE WARNING with the holds
                                    (4, 4, 3, 4) and the even step counts when holds of up to 5 frames differ; longer
                                    holds that differ by one frame are a note. A body that creeps 1 px at a time is
                                    not a held step. Not judged on a --game clip (a game runs at 60 ticks a second,
                                    the clip samples it)
                       reads-at-1x  FAINT MOVER: an actor box (boxes()) that stays in place and whose change nowhere
                                    reaches 2 px across, or is all edges that go 1 px (a 1 px breath of a shaded
                                    body changes two rows of px and is faint; so is a shade that shifts inside a
                                    still outline); or a mover plan.json lists (one-frame scenes) in whose box no
                                    px change at all. The line "movers - n mover(s) move 2 px or more: …" names
                                    every box that passed, how many of its changed px show the travel and where
                                    (a few px: one small part, the rest of the body may be faint). Only what
                                    boxes() and plan.json name is measured: "movers UNVERIFIED - …" says what
                                    was not (boxes() returns no row; a figure of plan.json has no row of its
                                    name), is no pass, and is written to the facts as unverified: [{ id, why }].
                                    The look row is written for a FAINT MOVER, and for a pass only when a row of
                                    boxes() travels and nothing is unverified (movers of the plan alone leave
                                    the item open). With a moving camera the line is "movers - not measured"
                       blinks       px that go to another colour for ONE frame and back, and how many of them do it
                                    3 times or more (a boil: a px between two palette entries, an edge that
                                    jitters), with the worst px; then the crop that holds most of them, the frames
                                    with most blinks there and the command that shows one between its neighbours.
                                    A count, no verdict: rain blinks each px it crosses
                       whole-px     on a --crop / --box clip of a character: a small one-colour mark that shows 3 or
                                    more silhouettes while it stays in place
                     On a --crop / --box clip and for a character deliverable the STILL MASS line is not printed:
                     the thirds of a figure crop are not scene masses. Its checks are the figure lines, the marks
                     and the SEAM verdict
  --game             a PLAYED clip or a panned shot, not a loop: --motion without the SEAM verdict (a run through a
                     level never returns to its first frame), with the camera taken out as above. --no-seam on a
                     --motion run does the same
  --strip [frame]    with the motion map (implies --motion): <out>.strip.png, six CONSECUTIVE frames side by side round
                     the frame given, or round the largest step of the clip; each label ends with the px that changed
                     against the frame before. For what cannot be judged from a paused video: a pulse, a pop, a cut
  --crf <n>          x264 quality (default 16; lower = better)
  --frames <dir>     keep the PNG frames here (default: a temp folder, deleted after encoding). The folder holds the frames of
                     the last run: f_NNNNN.png of a longer one before it go, every other file stays
  --sheet [file]     contact sheet (default <out>.sheet.png, e.g. clip.mp4.sheet.png; on by default, --no-sheet to skip)
  --every <n>        contact sheet: every n-th frame (default: ~24 frames spread over the clip)
  --twice            capture the clip twice (fresh page each) and compare every frame byte-for-byte (and the WAV)
  --check            a fast loop check. It writes NO VIDEO (no mp4, gif or sheet), and the first line says so: frames
                     at 1x into a temp folder, the motion map and seam, and one extra frame at t = from + seconds compared with t = from (a loop's t 0 must equal t T, so
                     --seconds is the loop length T or a whole number of loops; a page that states another
                     loop length gets a "--check LOOP LENGTH" line). Prints a SEAM verdict (OK / FAIL, with the
                     likely causes); exit 1 on FAIL, with the places where the two frames differ or the step jumps (x,y wxh:
                     what stands there is to blame); and the motion measures of --motion (cadence, faint movers, marks; a mover that no row of
                     boxes() names is a "movers UNVERIFIED" line, never a pass). Flicker and boil are
                     not judged here, only counted (the "blinks" line); the round's motion rows read them.
                     Use it while working; record the deliverable once at the end
  --view <v>         renderer view (default final)
  --hold             freeze requestAnimationFrame before page scripts run (the app never renders on its own)
  --seed <n>         the page's URL param seed (default: the page's own)
  --quiet            no frame count while it runs and no note on earlier runs or on where ffmpeg was found
  --viewport <WxH>   browser viewport (default 960x540)
  --params <q>       the app's URL params ("demo=1&level=2"; --extra is the same option)   --env <json>  LightEnv patch
  --hook <name>      page contract global (default ${DEFAULT_HOOK})      --gpu <mode>  harness GPU mode

ffmpeg is looked for on PATH, then in /opt/homebrew/bin, /usr/local/bin, /opt/local/bin, /usr/bin, /snap/bin
(PX_FFMPEG=/full/path/to/ffmpeg overrides). Without it (or with PX_NO_FFMPEG=1) the PNG sequence is written to
<out>.frames/ and record says where it looked.
The browser's profile and the frames in work go to the system's temp folder; TMPDIR=<dir> moves them.
Relative URLs resolve against ${BASE_NOTE}.
THE FIRST LINE IS THE VERDICT: "record: VERDICT seam OK · cadence even · movers 3/3 · figures 1/1 · blinks 0 px ·
nothing open · mp4 written": every check this clip gets with its result, what is open by name, what was written. The
lines under it say each in full, so a run prints when it is done (a terminal shows the frame count meanwhile; a run
that is stopped says how far it got). Without --motion or --check nothing of the motion is judged, and it says so.
With a budget clock (round.mjs --start) the last line says whether this capture is a SAFETY COPY or the FINAL
CAPTURE (not with --check or --dry-estimate). DECISIONS.md in the current folder names the deliverable.
URL params added: paused=1 nohud=1 (not with --hud) mute=1 t=<from> seed=<n> audiotrace=1 (with --audio).
Sidecars carry the FULL output name, so clip.mp4 and clip.gif never overwrite each other's:
<out>.json (facts + sha1 of every frame), <out>.sheet.png; a directory output gets record.json + sheet.png inside.
The contact sheet is a thumbnail grid (cells reduced in sRGB like a browser would); judge colour on full frames.
Exit codes: 0 ok · 1 failure (incl. --twice mismatch, --check SEAM FAIL) · 2 bad arguments · 3 the page threw
uncaught exceptions.
`;

/**
 * Where the px that blink are, and the command that shows them: the crop with most of them and the frames with most
 * blinks in it (measure.mjs blinkTracker `place`). A clip of a page that has its own time is looked at in the preview, one
 * frame before, at and after; else in the frames kept with --frames.
 * @param {{ box: number[], boil: number, frames: { frame: number, n: number }[] }} place
 * @param {{ fps: number, from: number, mode: string, count: number, loop?: boolean, cut?: number[] | null, params?: string, frames?: string, main?: string }} o
 *   count: the clip's frames · loop: its last frame is followed by its first · cut: the rect of the page the frames were cropped to · frames: the folder they are kept in
 * @returns {string[]}
 */
export function blinkWhere(place, o) {
  const [x, y, w, h] = place.box, f = place.frames[0], [cx, cy] = o.cut || [0, 0];
  const at = `${x},${y},${w},${h}`, names = place.frames.map((q) => `${q.frame} (${q.n} px)`).join(', ');
  const head = `record: most of them: the crop ${at}, ${place.boil} px, most at frame${place.frames.length > 1 ? 's' : ''} ${names}`;
  if (!f) return [head];
  const three = [f.frame - 1, f.frame, f.frame + 1].map((i) => (o.loop ? (i + o.count) % o.count : i)), kept = o.frames || '<dir>';
  const look = o.mode === 'time' && o.main ? `node $S/scripts/preview.mjs ${o.main}${o.params ? ` --params '${o.params}'` : ''} --at ${three.map((i) => frameTime(o.from, i, o.fps)).join(',')} --crop ${x + cx},${y + cy},${w},${h} --scale 8 --out shots/blink.png`
    : `node $S/scripts/refkit.mjs blink ${kept} --rect ${at} --frame ${f.frame}${o.loop ? ' --loop' : ''} --out shots/blink.png${o.frames ? '' : ' (record again with --frames <dir>)'}`;
  return [head, `record: see frame ${f.frame} between its neighbours: ${look}`];
}

/** Is ffmpeg available (on PATH or in a usual install folder, lib/ffmpeg.mjs)? @returns {boolean} */
export function hasFfmpeg() { return !!findTool('ffmpeg').path; }

const FF = () => findTool('ffmpeg').path || 'ffmpeg';
const FFPROBE = () => findTool('ffprobe').path || 'ffprobe';

/**
 * Pick the integer upscale and padded output size. An explicit --upscale or --size is taken as given; the automatic
 * factor is even whenever one fits (lib/ffmpeg.mjs autoUpscale).
 * @param {number} w @param {number} h internal size
 * @param {{ upscale?: string | number, size?: [number, number] | null }} o
 * @returns {{ n: number, outW: number, outH: number }}
 */
export function videoGeometry(w, h, o) {
  let n, outW, outH;
  if (o.size) {
    n = Math.max(1, Math.floor(Math.min(o.size[0] / w, o.size[1] / h)));
    [outW, outH] = o.size;
  } else {
    // auto: the smallest n that brings the SHORTER side to 720 px (1280 x 720 for a 16:9 frame, 720 x 1280 upright),
    // never past 1920 px on the longer side, even when an even factor fits
    n = o.upscale === undefined || o.upscale === 'auto' ? autoUpscale(w, h) : Math.max(1, Math.round(Number(o.upscale)));
    outW = w * n; outH = h * n;
  }
  // 4:2:0 needs even dimensions
  outW += outW & 1; outH += outH & 1;
  return { n, outW, outH };
}

/**
 * The scene time of frame `i` of a clip, exactly: from + i / fps, with no rounding. It goes to the page as a JS number
 * literal, which reads back as the same number. (0.2.0 rounded it to six decimals: at 60 fps that is a hair under the
 * frame on one frame of three, and a page that counts frames from the time then draws one frame twice.)
 * @param {number} from the clip's start time, seconds @param {number} i frame index (`count` is the frame at the loop length)
 * @param {number} fps @returns {number}
 */
export function frameTime(from, i, fps) { return from + i / fps; }

/** The frames a longer run left in a folder: record's own names past the last of `count`. @param {string} dir @param {number} count */
const oldFrames = (dir, count) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^f_\d{5,}\.png$/.test(f) && Number(f.slice(2, -4)) >= count) : []);

/**
 * Capture `count` frames into dir as f_00000.png ...; returns sha1 per frame and the internal size.
 * @param {string} url @param {any} o o.open: the page opener (default lib/px.mjs openPx; a test gives its own page)
 */
export async function captureClip(url, o) {
  const page = await (o.open || openPx)(url, { hook: o.hook, width: o.viewport[0], height: o.viewport[1], gpu: o.gpu, hold: o.hold });
  try {
    const info = await contractInfo(page, o.hook);
    if (!info.capture) throw new Error(`${o.hook}.capture() is missing`);
    // a film shows what the screen shows: the shake of a blow too, which a still leaves out (an engine copy without the switch ignores it)
    await page.eval(`{ const r = window[${JSON.stringify(o.hook)}].renderer; if (r) r.captureShake = true; }`);
    let mode = o.mode;
    // --audio without --mode / --input: a scene with a score is a film (time mode, the score is rendered)
    const score = o.audio && !o.timeline ? await page.eval(`${H(o.hook)}.audio && ${H(o.hook)}.audio.score ? ${H(o.hook)}.audio.score() : null`) : null;
    if (!mode) mode = o.audio ? (score && info.time ? 'time' : 'step') : info.time ? 'time' : 'step';
    if (mode === 'time' && !info.time) throw new Error(`${o.hook}.time() is missing (use --mode step)`);
    if (mode === 'step' && !info.step) throw new Error(`${o.hook}.step() is missing (use --mode time)`);
    const ticks = 60 / o.fps;
    if (mode === 'step' && !Number.isInteger(ticks)) throw new Error(`step mode needs an fps that divides 60 (got ${o.fps})`);
    const h = H(o.hook), view = JSON.stringify(o.view);
    await page.eval(`${h}.pause && ${h}.pause(true)`);
    if (o.timeline) {
      const ok = await page.eval(`!!(${h}.input && typeof ${h}.input.timeline === 'function')`);
      if (!ok) throw new Error(`${o.hook}.input.timeline() is missing (a page made with createApp has it)`);
      await page.eval(`${h}.input.timeline(${JSON.stringify(o.timeline)})`);
    }
    const tick0 = o.audio ? Number((await page.eval(`${h}.stats().tick`)) || 0) : 0;
    if (o.audio && mode === 'time' && !score) throw new Error('--audio in time mode needs a scene `score` (createScore, sound.md §9); a ticked game records sound with --mode step');
    fs.mkdirSync(o.dir, { recursive: true });
    const hashes = [];
    let size = null;
    const t0 = Date.now();
    /** --box: union of the named box (view px) over the clip */
    const box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, seen: 0, names: /** @type {string[]} */ ([]) };
    if (o.dry) return await dryEstimate(page, h, mode, ticks, view, o);
    /** --motion / --game: the page's camera at every frame (null = the page reports none) @type {({ x: number, y: number } | null)[]} */
    const cams = [];
    /** why a reported camera could not be read @type {string[]} */ const camWhy = [];
    /** @type {{ i: number, boxes: any[], states: Record<string, string>, figs: any[] | null }[]} */ const actors = [];
    const actorEvery = Math.max(1, Math.round(o.fps / 5));
    /** @type {any} */ let depth = null, layers = null;
    /** env.screen.scan: a folder of this run's own with each frame as its scan lines show it @type {string | null} */ let scan = null;
    for (let i = 0; i < o.count; i++) {
      const t = frameTime(o.from, i, o.fps);                 // exact, never rounded
      const expr = mode === 'time'
        ? `(${h}.time(${t}), ${h}.capture(${view}, 1))`
        : (i === 0 ? `${h}.capture(${view}, 1)` : `(${h}.step(${ticks}), ${h}.capture(${view}, 1))`);
      const url = await page.eval(expr, { timeout: 60000 });
      if (typeof url !== 'string' || !url.startsWith('data:')) throw new Error(`frame ${i}: capture did not return a data: URL`);
      const buf = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
      if (!size) { const img = decodePNG(buf); size = [img.width, img.height]; }
      const name = `f_${String(i).padStart(5, '0')}.png`;
      fs.writeFileSync(path.join(o.dir, name), buf);
      // the same frame as its scan lines show it, for the upscale to take their rows from
      if (o.view === 'final') {
        const lines = await page.eval(`${h}.renderer && ${h}.renderer.scanDim > 0 ? ${h}.renderer.captureDataURL('scan', 1) : null`, { timeout: 60000 }).catch(() => null);
        if (lines && !scan) { scan = tempFolder('pixelcore-scan-'); for (let j = 0; j < i; j++) { const f = `f_${String(j).padStart(5, '0')}.png`; fs.copyFileSync(path.join(o.dir, f), path.join(scan, f)); } }
        if (scan) fs.writeFileSync(path.join(scan, name), lines ? Buffer.from(lines.slice(lines.indexOf(',') + 1), 'base64') : buf);
      }
      hashes.push(crypto.createHash('sha1').update(buf).digest('hex'));
      if (o.trackCam) {
        // state().cam as { x, y }, a plain number (x) or [x, y]; a cam that cannot be read is said, not taken as "no camera"
        const c = camOf(await page.eval(camExpr(h)));
        cams.push(c.cam);
        if (c.why && !camWhy.includes(c.why)) camWhy.push(c.why);
        // the actors (boxes and states) five times a second: figures over the whole clip
        if (i % actorEvery === 0) { const a = await page.eval(actorsExpr(h)); if (a && Array.isArray(a.boxes) && a.boxes.length) actors.push({ i, boxes: a.boxes, states: a.states || {}, figs: Array.isArray(a.figs) ? a.figs : null }); }
        // the depth view and the layer table of the first frame: the planes of the mass rows
        if (i === 0) {
          try { const du = await page.eval(`${h}.capture('depth', 1)`, { timeout: 60000 }); if (typeof du === 'string' && du.startsWith('data:')) depth = decodePNG(Buffer.from(du.slice(du.indexOf(',') + 1), 'base64')); } catch { depth = null; }
          layers = await page.eval(`(() => { try { return typeof ${h}.layers === 'function' ? ${h}.layers() : null } catch (e) { return null } })()`).catch(() => null);
        }
      }
      if (o.box) {
        const bs = await page.eval(`${h}.boxes ? ${h}.boxes() : []`);
        const b = (bs || []).find((/** @type {any} */ x) => x.name === o.box);
        if (b) { box.seen++; box.x0 = Math.min(box.x0, b.vx); box.y0 = Math.min(box.y0, b.vy); box.x1 = Math.max(box.x1, b.vx + b.w); box.y1 = Math.max(box.y1, b.vy + b.h); }
        else if (!box.names.length) box.names = (bs || []).map((/** @type {any} */ x) => x.name);
      }
      if (o.live) { o.live.done = i + 1; o.live.of = o.count; o.live.ms = Date.now() - t0; }
      if (o.progress && (i % 30 === 29 || i === o.count - 1)) process.stderr.write(`\rrecord: ${i + 1}/${o.count} frames (${((Date.now() - t0) / (i + 1)).toFixed(0)} ms/frame)   `);
    }
    /** --check: one more frame at the end time, compared with frame 0 */
    let endHash = null, pageLoop = null;
    /** where the end frame is not the first one @type {ReturnType<typeof whereDiffer> | null} */ let endDiff = null;
    if (o.checkEnd && mode === 'time') {
      // the loop length the page states (state().loop, from the scene's inspect()): named when the check fails on another length
      pageLoop = await page.eval(`(() => { try { const s = ${h}.state ? ${h}.state() : null; return s && typeof s.loop === 'number' ? s.loop : null } catch (e) { return null } })()`).catch(() => null);
      const tEnd = frameTime(o.from, o.count, o.fps);
      const url = await page.eval(`(${h}.time(${tEnd}), ${h}.capture(${view}, 1))`, { timeout: 60000 });
      const end = Buffer.from(String(url).slice(String(url).indexOf(',') + 1), 'base64');
      endHash = crypto.createHash('sha1').update(end).digest('hex');
      if (endHash !== hashes[0]) endDiff = whereDiffer(decodePNG(fs.readFileSync(path.join(o.dir, 'f_00000.png'))), decodePNG(end));
    }
    // a longer run before this one left its last frames here: the video, the sheet and refkit would read them as this clip's
    let dropped = 0;
    for (const f of oldFrames(o.dir, o.count)) { fs.rmSync(path.join(o.dir, f)); dropped++; }
    if (o.progress) process.stderr.write('\n');
    /** @type {any} */
    let audio = null;
    if (o.audio) audio = mode === 'time' ? await renderTrace(page, h, o.from, o.count / o.fps, o.wavOut, true)
      : await renderTrace(page, h, tick0 / 60, o.count / o.fps, o.wavOut, false);
    // what the page says happens, and who hears it (life.cue: state().life.cues)
    const cues = await page.eval(`(() => { try { const s = ${h}.state ? ${h}.state() : null, l = s && (s.life && s.life.cues ? s.life : typeof ${h}.life === 'function' ? ${h}.life() : ${h}.life); return l && Array.isArray(l.cues) ? JSON.parse(JSON.stringify(l.cues)) : [] } catch (e) { return [] } })()`).catch(() => []);
    const errors = pageProblems(page, 'record');
    return { hashes, size: /** @type {[number, number]} */ (size), mode, errors, ms: Date.now() - t0, gpu: page.gpu, audio, endHash, endDiff, pageLoop, box, cams, camWhy, actors, depth, layers, scan, cues, dropped };
  } finally {
    await page.close();
  }
}

/**
 * --dry-estimate: time a few frames at the start, middle and end of the clip and project the whole capture.
 * Time mode seeks there; step mode steps the simulation there (that stepping is timed too).
 * @param {import('./harness.mjs').Page} page @param {string} h @param {string} mode @param {number} ticks
 * @param {string} view @param {any} o
 */
async function dryEstimate(page, h, mode, ticks, view, o) {
  const N = Math.max(1, Math.min(4, o.count)), points = [0, 0.5, 0.95];
  /** @type {number[]} */ const per = [];
  let stepMs = 0, at = 0;
  for (const p of points) {
    const i0 = Math.min(o.count - N, Math.floor(p * o.count));
    if (mode === 'step' && i0 > at) { const s0 = Date.now(); await page.eval(`${h}.step(${(i0 - at) * ticks})`, { timeout: 600000 }); stepMs += Date.now() - s0; at = i0; }
    const t0 = Date.now();
    for (let k = 0; k < N; k++) {
      const t = frameTime(o.from, i0 + k, o.fps);
      await page.eval(mode === 'time' ? `(${h}.time(${t}), ${h}.capture(${view}, 1)).length` : `(${h}.step(${ticks}), ${h}.capture(${view}, 1)).length`, { timeout: 60000 });
    }
    if (mode === 'step') at += N;
    per.push((Date.now() - t0) / N);
  }
  const worst = Math.max(...per), mean = per.reduce((a, b) => a + b, 0) / per.length;
  const capture = (mean * 0.5 + worst * 0.5) * o.count / 1000;
  return { dry: { perFrameMs: per.map((v) => Math.round(v)), stepMs, captureS: capture, mode } };
}

/**
 * Parse --crop "x,y,w,h" (internal px; also "x y w h").
 * @param {string} s @returns {[number, number, number, number]}
 */
export function parseRect(s) {
  const p = String(s).trim().split(/[\s,]+/).map(Number);
  if (p.length !== 4 || !p.every(Number.isFinite) || p[2] <= 0 || p[3] <= 0) throw new UsageError(`--crop expects x,y,w,h in internal px (e.g. 200,120,96,96), got "${s}"`);
  return /** @type {[number, number, number, number]} */ (p.map(Math.round));
}

/**
 * The crop rect for --box: the union box grown by `margin`, clamped to the frame, even width / height (MP4 needs it).
 * @param {{ x0: number, y0: number, x1: number, y1: number }} u  union in view px
 * @param {number} margin @param {number} W @param {number} H frame size
 * @returns {[number, number, number, number] | null}
 */
export function boxCrop(u, margin, W, H) {
  if (!(u.x1 > u.x0 && u.y1 > u.y0)) return null;
  let x0 = Math.max(0, Math.floor(u.x0 - margin)), y0 = Math.max(0, Math.floor(u.y0 - margin));
  let x1 = Math.min(W, Math.ceil(u.x1 + margin)), y1 = Math.min(H, Math.ceil(u.y1 + margin));
  if ((x1 - x0) & 1) { if (x1 < W) x1++; else if (x0 > 0) x0--; }
  if ((y1 - y0) & 1) { if (y1 < H) y1++; else if (y0 > 0) y0--; }
  if (x1 <= x0 || y1 <= y0) return null;
  return [x0, y0, x1 - x0, y1 - y0];
}

/**
 * Cut every frame f_00000.png … in `dir` to the rect, in place.
 * @param {string} dir @param {number} count @param {[number, number, number, number]} r
 */
export function cropFrames(dir, count, r) {
  for (let i = 0; i < count; i++) {
    const f = path.join(dir, `f_${String(i).padStart(5, '0')}.png`);
    fs.writeFileSync(f, encodePNG(cropImage(decodePNG(fs.readFileSync(f)), r[0], r[1], r[2], r[3])));
  }
}

/**
 * The scan lines of a file of the frames enlarged n times: writes the mask of their rows beside the frames that show them and
 * returns its path. null without scan lines (no folder) and at n = 1, where there is no row to spare.
 * @param {string | null} scan the folder captureClip kept them in @param {number} n @param {number} w @param {number} h the frames' size
 */
export function scanMask(scan, n, w, h) {
  if (n < 2 || !scan) return null;
  const m = createImage(w * n, h * n, [0, 0, 0, 255]), file = path.join(scan, `mask${n}.png`);
  for (let y = n - 1; y < m.height; y += n) m.data.fill(255, y * m.width * 4, (y + 1) * m.width * 4);
  fs.writeFileSync(file, encodePNG(m));
  return file;
}

/**
 * Why a --check can fail on a page that is an exact loop: the clip is not a whole number of the page's own loops.
 * @param {number} seconds the clip's length @param {any} loop the loop length the page states (state().loop, seconds)
 * @returns {string} what to print, '' when the page states no loop or the clip holds whole loops
 */
export function loopLengthHint(seconds, loop) {
  const T = Number(loop);
  if (loop === null || loop === undefined || !(T > 0) || !(seconds > 0)) return '';
  const n = seconds / T;
  if (n >= 1 - 1e-6 && Math.abs(n - Math.round(n)) < 1e-6) return '';
  return `the page states a loop of ${+T.toFixed(3)} s (state().loop) and this clip is ${+seconds.toFixed(3)} s, which is not a whole number of loops: that alone makes t = T differ from t = 0. Run the check with --seconds ${+T.toFixed(3)} before looking for another cause`;
}

/**
 * The seam (the change from the last frame back to the first) ranked against the frame-to-frame changes inside the
 * clip. With `endSame` given it is a verdict. With null it is a RANK and nothing more: seamReport, which record prints
 * from, gives no verdict then (a part that turns in held steps makes the seam of an exact loop one of the large steps). OK: no bigger than the usual frame (<= p95), or the frame at t = T is byte-identical to t = 0 (time
 * mode --check: the loop is exact). CHECK: among the biggest changes. FAIL: bigger than any frame inside the clip, or
 * the end frame differs from the first.
 * @param {number} seam @param {ArrayLike<number>} counts changed px per frame step @param {boolean | null} [endSame]
 * @returns {{ verdict: 'OK' | 'CHECK' | 'FAIL', mean: number, p95: number, max: number, ratio: number, why: string }}
 */
export function seamVerdict(seam, counts, endSame = null) {
  const v = Array.from(counts).sort((a, b) => a - b);
  const n = v.length, mean = n ? v.reduce((a, b) => a + b, 0) / n : 0;
  const p95 = n ? v[Math.min(n - 1, Math.floor(0.95 * (n - 1)))] : 0, max = n ? v[n - 1] : 0;
  const ratio = mean > 0 ? seam / mean : seam > 0 ? Infinity : 0;
  const CAUSES = 'likely: a stepped flicker of a CAST light landing on a different step at t 0 (flicker the emitter\'s own px, keep the cast light smooth: light.md), ' +
    'a state that resets at the loop point (lights switching on, a counter, particles respawning: formats.md §5 one-time events in a loop), ' +
    'or a motion that is not a whole number of cycles per loop (core/period.js)';
  if (endSame === false) return { verdict: 'FAIL', mean, p95, max, ratio, why: `the frame at t = T is not the frame at t = 0; ${CAUSES}` };
  if (endSame === true) return { verdict: 'OK', mean, p95, max, ratio, why: 't = T is byte-identical to t = 0, so the seam is one more step of the motion' };
  if (seam <= Math.max(p95, mean * 1.25) || seam === 0) return { verdict: 'OK', mean, p95, max, ratio, why: 'the seam is an ordinary frame step' };
  if (seam <= max) return { verdict: 'CHECK', mean, p95, max, ratio, why: `the seam is among the biggest steps in the clip (p95 ${Math.round(p95)} px): watch the loop point in the GIF; ${CAUSES}` };
  return { verdict: 'FAIL', mean, p95, max, ratio, why: `the seam is bigger than any step inside the clip (max ${max} px): it will pop; ${CAUSES}` };
}

/**
 * What a recording says of its seam. A verdict is given only when the frame at the loop length was compared with the
 * first frame (time mode renders t = from + seconds once more): OK when it is byte-identical, FAIL when it differs and
 * the clip is meant to be a whole loop (--check, or the page states a loop of which the clip holds a whole number).
 * In every other case the verdict is NONE and the line says plainly that nothing was compared: the seam's rank among
 * the steps inside the clip is no verdict (a part that turns in held steps makes the seam one of the large steps of
 * an exact loop), so it is printed as a number only.
 * A page that reads its clock modulo T gives the same frame at t = T whatever it draws, so an exact end is OK only when the
 * step INTO it is a step like the others too: motionMap's `jump` (lib/seam.mjs), the camera's travel taken out.
 * @param {{ seam: number, counts: ArrayLike<number>, endSame: boolean | null, check: boolean, mode: string, seconds: number, pageLoop?: any, jump?: ReturnType<typeof motionMap>['jump'] | null }} o
 *   endSame: the end frame against the first (null: not rendered: step mode); pageLoop: state().loop, seconds
 * @returns {{ verdict: 'OK' | 'FAIL' | 'NONE', compared: boolean, mean: number, p95: number, max: number, ratio: number, why: string }}
 */
export function seamReport(o) {
  const r = seamVerdict(o.seam, o.counts, o.endSame === null ? null : o.endSame), base = { mean: r.mean, p95: r.p95, max: r.max, ratio: r.ratio };
  const nums = `The step from the last frame to the first changes ${o.seam} px; the steps inside the clip change ${Math.round(r.mean)} px in the mean, ${Math.round(r.p95)} at p95, ${r.max} at most`;
  if (o.endSame === true && o.jump && o.jump.jump) {
    const j = o.jump, at = j.at ? j.at.boxes.map((q) => `${q.x},${q.y} ${q.w}x${q.h}`).join(' · ') : '';
    return { verdict: 'FAIL', compared: true, ...base, why: `t = T is byte-identical to t = 0, but the step into it is a JUMP: ${j.seam} px hold a colour that stood nowhere near them a frame before (inside the clip ${Math.round(j.mean)} in the mean, ${j.max} at most; the camera's travel is taken out)${at ? `, most in (x,y wxh) ${at}` : ''}. ` +
      'Likely: a layer that does not repeat with the pan (tileLayer runs last, after bakeOcclusion), a kit that jumps back with the camera (createLife({ pan })), a mover that does not go a whole number of times round, or something that starts at t = 0 (start it a few frames later)' };
  }
  if (o.endSame === true) return { verdict: 'OK', compared: true, ...base, why: `${r.why}${o.jump ? `: ${o.jump.seam} px of new colours in it, ${Math.round(o.jump.mean)} in the mean step` : ''}` };
  const T = Number(o.pageLoop), stated = o.pageLoop !== null && o.pageLoop !== undefined && T > 0, whole = stated && loopLengthHint(o.seconds, T) === '';
  if (o.endSame === false) {
    if (o.check || whole) return { verdict: 'FAIL', compared: true, ...base, why: `${whole && !o.check ? `the page states a loop of ${+T.toFixed(3)} s and ` : ''}${r.why}` };
    return { verdict: 'NONE', compared: true, ...base, why: `not judged: the frame at t = T differs from the frame at t = 0, and this clip is not stated to be a loop (${stated ? `the page states a loop of ${+T.toFixed(3)} s, the clip is ${+o.seconds.toFixed(3)} s` : 'the page states no loop: state().loop'}). ${nums}. For a loop, record a whole number of loops: --check --seconds <T>` };
  }
  return { verdict: 'NONE', compared: false, ...base, why: `not compared: no frame at the loop length was rendered to set against the first (${o.mode} mode steps the simulation on and cannot return to the start). ${nums}${o.seam > r.max && r.max > 0 ? ', so the seam is the largest step: look at the loop point' : ''}. This is no verdict on the loop: --check --seconds <T> on a page with time() compares t = T with t = 0 exactly` };
}

/**
 * The cadence of held steps as a GIF plays it. A GIF delay is a whole number of hundredths of a second, so at a rate
 * whose frames last unequal times (30 fps: 3, 4, 3 cs) a hold of n frames is even only when 100 n / fps is whole.
 * @param {number} fps @param {number[]} holds the held steps found, in frames (cadence regions that step evenly)
 * @returns {{ ok: boolean, uneven: { frames: number, cs: number[] }[], text: string }} text: '' when there is nothing to say
 */
export function gifCadence(fps, holds) {
  const gd = gifDelays(fps), hs = [...new Set(holds.filter((n) => n > 0))].sort((a, b) => a - b);
  if (gd.even || !hs.length) return { ok: true, uneven: [], text: '' };
  const at = (/** @type {number} */ i) => Math.round((100 * i) / fps);
  /** @type {{ frames: number, cs: number[] }[]} */ const uneven = [], even = [];
  for (const n of hs) {
    /** @type {Set<number>} */ const seen = new Set();
    for (let k = 0; k < 60; k++) seen.add(at((k + 1) * n) - at(k * n));
    (seen.size > 1 ? uneven : even).push({ frames: n, cs: [...seen].sort((a, b) => a - b) });
  }
  const say = (/** @type {{ frames: number, cs: number[] }} */ h) => `${h.frames} frame${h.frames > 1 ? 's' : ''} = ${h.cs.join(' and ')} cs`;
  if (!uneven.length) return { ok: true, uneven, text: `in the GIF every hold lasts a whole number of hundredths (${even.map(say).join(', ')}): its cadence is even there too` };
  const whole = fps / gcd(Math.round(fps), 100);
  return { ok: false, uneven, text: `in the GIF a hold of ${uneven.map(say).join(', ')} in turn: the frames of a ${fps} fps GIF last ${gd.delays.join(' and ')} cs, so these steps limp there though they are even in frames. `
    + `Hold a multiple of ${whole} frames (${whole} frames = ${Math.round((100 * whole) / fps)} cs), or record the GIF at 20, 25 or 50 fps` };
}

/** @param {number} a @param {number} b @returns {number} */
function gcd(a, b) { return b ? gcd(b, a % b) : Math.max(1, a); }

/**
 * Integrated loudness and true peak of a WAV via ffmpeg's ebur128 filter, or null without ffmpeg.
 * @param {string} wav @returns {{ lufs: number, peakDb: number } | null}
 */
export function measureLoudness(wav) {
  const bin = findTool('ffmpeg').path;
  if (!bin) return null;
  const r = spawnSync(bin, ['-hide_banner', '-nostats', '-i', wav, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
  const txt = String(r.stderr || '');
  const sum = txt.slice(txt.lastIndexOf('Summary:'));
  const I = /I:\s*(-?[\d.]+|-inf)\s*LUFS/.exec(sum), P = /Peak:\s*(-?[\d.]+|-inf)\s*dBFS/.exec(sum);
  if (!I) return null;
  return { lufs: I[1] === '-inf' ? -Infinity : Number(I[1]), peakDb: P ? (P[1] === '-inf' ? -Infinity : Number(P[1])) : NaN };
}

/**
 * Multiply every 16-bit PCM sample of a WAV by one constant gain (dB), clipping at full scale. One gain for the
 * whole file: a seamless loop stays seamless. Returns a new buffer.
 * @param {Buffer} wav @param {number} db
 */
export function applyGainWav(wav, db) {
  const out = Buffer.from(wav), g = Math.pow(10, db / 20);
  // find the data chunk (after the RIFF header and any other chunks)
  let p = 12, start = 44, end = out.length;
  while (p + 8 <= out.length) {
    const id = out.toString('ascii', p, p + 4), size = out.readUInt32LE(p + 4);
    if (id === 'data') { start = p + 8; end = Math.min(out.length, start + size); break; }
    p += 8 + size + (size & 1);
  }
  for (let i = start; i + 1 < end; i += 2) {
    const v = Math.round(out.readInt16LE(i) * g);
    out.writeInt16LE(v > 32767 ? 32767 : v < -32768 ? -32768 : v, i);
  }
  return out;
}

/**
 * Render the page's audio offline (the trace, or with `score` the scene's score) from `from` s for `seconds`, fetch
 * the WAV in chunks and write it. Returns { file, bytes, sha1, wav, peakDb, rmsDb, events, source } or { missing }.
 * @param {import('./harness.mjs').Page} page @param {string} h @param {number} from @param {number} seconds
 * @param {string | null} file @param {boolean} score
 */
async function renderTrace(page, h, from, seconds, file, score) {
  const has = await page.eval(`!!(${h}.audio && typeof ${h}.audio.render === 'function')`);
  if (!has) return { missing: 'the page contract has no audio.render (update the engine copy)' };
  const info = await page.eval(`${h}.audio.render({ from: ${from}, seconds: ${seconds}${score ? ', score: true' : ''} })`, { timeout: 180000 });
  if (!info) return { missing: 'the app has no audio: createApp({ audio: { manifest: {} } }) for synth sound' };
  if (info.error) return { missing: info.error };
  const parts = [];
  for (let i = 0; i < info.chunks; i++) parts.push(Buffer.from(await page.eval(`${h}.audio.chunk(${i})`, { timeout: 60000 }), 'base64'));
  const wav = Buffer.concat(parts);
  const sha1 = crypto.createHash('sha1').update(wav).digest('hex');
  if (file) { ensureDirFor(file); fs.writeFileSync(file, wav); }
  return { file, bytes: wav.length, sha1, wav, peakDb: info.peakDb, rmsDb: info.rmsDb, events: info.events, sampleRate: info.sampleRate,
    source: score ? 'score' : 'trace', seamless: info.seamless, loop: info.loop };
}

/**
 * Compare two 16-bit PCM WAVs sample by sample: how many samples differ and by how much (LSB).
 * @param {Buffer} a @param {Buffer} b
 * @returns {{ differing: number, maxLsb: number, firstSec: number, sameLength: boolean }}
 */
export function compareWav(a, b) {
  const sameLength = a.length === b.length;
  const n = Math.min(a.length, b.length);
  const ch = a.length >= 24 ? a.readUInt16LE(22) || 2 : 2, sr = a.length >= 28 ? a.readUInt32LE(24) || 44100 : 44100;
  let differing = 0, maxLsb = 0, first = -1;
  for (let p = 44; p + 1 < n; p += 2) {
    const d = Math.abs(a.readInt16LE(p) - b.readInt16LE(p));
    if (d) { differing++; if (d > maxLsb) maxLsb = d; if (first < 0) first = (p - 44) / 2; }
  }
  return { differing, maxLsb, firstSec: first < 0 ? -1 : first / ch / sr, sameLength };
}

/**
 * Put a WAV under an MP4 (video stream copied, AAC audio); replaces `mp4` in place.
 * @param {string} mp4 @param {string} wav
 */
export function muxAudio(mp4, wav) {
  const own = tempFolder('pixelcore-mux-'), tmp = path.join(own, 'mux.mp4');
  const r = spawnSync(FF(), ['-y', '-hide_banner', '-loglevel', 'error', '-i', mp4, '-i', wav, '-map', '0:v', '-map', '1:a',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', tmp], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg (mux audio) failed: ${(r.stderr || '').trim().split('\n').slice(-3).join(' | ')}`);
  fs.copyFileSync(tmp, mp4);
  fs.rmSync(own, { recursive: true, force: true });
}

/**
 * Encode an MP4 from a PNG sequence.
 * @param {string} dir @param {number} fps @param {string} out @param {{ n: number, outW: number, outH: number }} g @param {number} crf
 * @param {string} [pixFmt] yuv420p (default) or yuv444p @param {string | null} [scan] scanMask() of g.n
 */
export function encodeMp4(dir, fps, out, g, crf, pixFmt = 'yuv420p', scan = null) {
  const r = spawnSync(FF(), mp4Args(dir, fps, out, g, crf, pixFmt, scan), { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg (mp4) failed: ${(r.stderr || '').trim().split('\n').slice(-3).join(' | ')}`);
}

/**
 * Encode a GIF from a PNG sequence (palette from the clip, no dithering, nearest upscale).
 * @param {string} dir @param {number} fps @param {string} out @param {number} n upscale @param {string | null} [scan] scanMask() of n
 */
export function encodeGif(dir, fps, out, n, scan = null) {
  const then = 'split[a][b];[a]palettegen=max_colors=256:stats_mode=full[p];[b][p]paletteuse=dither=none';
  const r = spawnSync(FF(), ['-y', '-hide_banner', '-loglevel', 'error', ...upscaleArgs(dir, fps, n, then, scan), '-loop', '0', out], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg (gif) failed: ${(r.stderr || '').trim().split('\n').slice(-3).join(' | ')}`);
}

/**
 * Where a clip moves: per-px count of frame-to-frame changes (frame 0 dimmed underneath, heat from blue to white),
 * the mean / max changed px per frame and the seam (last frame -> first frame). A moving camera is taken out first
 * (lib/coverage.mjs registeredDiff): with `cams` from the page's camera per frame; without one and `estimate`, from
 * the shift that explains most of each frame pair.
 * @param {string} dir PNG frames f_00000.png … @param {number} count
 * @param {{ cams?: ({ x: number, y: number } | null)[] | null, estimate?: boolean, each?: ((img: any, i: number) => void) | null, steps?: boolean }} [o]
 *   each: called once with every decoded frame, in order (the measures that follow shapes over the clip); steps: also
 *   return, per frame step, which tiles changed (lib/coverage.mjs tileChanges; the cadence measure, a still camera)
 * @returns {{ img: any, mean: number, max: number, seam: number, counts: Uint32Array, jump: ReturnType<typeof seamJump> & { at: ReturnType<typeof whereDiffer> | null }, camera: 'still' | 'page' | 'estimated',
 *   movedFrames: number, cover: ReturnType<typeof tileCoverage>, seamCam: 'same' | 'wrapped', cuts: number, heat: Uint32Array,
 *   steps: Uint8Array[], tile: number, cols: number, rows: number }} camera:
 *   where the camera offsets came from; movedFrames: frame steps in which the camera moved; cover: the screen tiles
 *   with any change; seamCam 'wrapped': the camera jumped back at the seam (a panning loop) and the seam was
 *   registered as one more step of the pan; cuts: frame steps whose camera jump was too large to take out; heat: the
 *   change count per px (lib/measure.mjs massMotion reads it); jump: the step over the seam against every step inside
 *   (lib/seam.mjs), `at` the places of its px when it is one
 */
export function motionMap(dir, count, o = {}) {
  const load = (/** @type {number} */ i) => decodePNG(fs.readFileSync(path.join(dir, `f_${String(i).padStart(5, '0')}.png`)));
  const first = load(0), W = first.width, Hh = first.height, N = W * Hh;
  const heat = new Uint32Array(N);
  const tile = cadenceTile(W, Hh), cols = Math.ceil(W / tile), rows = Math.ceil(Hh / tile);
  /** @type {Uint8Array[]} */ const steps = [];
  if (o.each) o.each(first, 0);
  const cams = o.cams && o.cams.length >= count && o.cams.some((c) => c) ? o.cams : null;
  let camera = /** @type {'still' | 'page' | 'estimated'} */ ('still'), movedFrames = 0;
  /** the camera move between two frames, in whole px @returns {[number, number]} */
  const delta = (/** @type {number} */ i, /** @type {number} */ j, /** @type {any} */ a, /** @type {any} */ b) => {
    if (cams) { const c0 = cams[i], c1 = cams[j]; return c0 && c1 ? [Math.floor(c1.x) - Math.floor(c0.x), Math.floor(c1.y) - Math.floor(c0.y)] : [0, 0]; }
    if (!o.estimate) return [0, 0];
    // no camera from the page: the largest shift that explains a real share of the frame (the nearest plane's move)
    const e = estimateShift(a, b);
    return [e.dx, e.dy];
  };
  /** @type {[number, number] | null} */ let lastStep = null;
  let cuts = 0;
  const diff = (/** @type {number} */ i, /** @type {number} */ j, /** @type {any} */ a, /** @type {any} */ b, /** @type {Uint32Array | null} */ acc) => {
    let [dx, dy] = delta(i, j, a, b);
    // a jump past a quarter of the frame is a cut, not a move: nothing of it can be registered, so it is compared
    // as it is (every px that differs counts) and said
    if (!pairLimit(dx, dy, W, Hh)) { cuts++; dx = dy = 0; } else lastStep = [dx, dy];
    if ((dx || dy) && acc) { movedFrames++; camera = cams ? 'page' : 'estimated'; }
    far[j - 1] = strangers(a, b, dx, dy);
    return registeredDiff(a, b, dx, dy, { heat: acc });
  };
  let prev = first, sum = 0, max = 0;
  const counts = new Uint32Array(Math.max(0, count - 1)), far = new Uint32Array(Math.max(0, count - 1));
  for (let i = 1; i < count; i++) {
    const cur = load(i), n = diff(i - 1, i, prev, cur, heat);
    if (o.each) o.each(cur, i);
    if (o.steps) steps.push(tileChanges(prev, cur, tile, new Uint8Array(cols * rows)));
    counts[i - 1] = n;
    sum += n; if (n > max) max = n; prev = cur;
  }
  // the seam: a panning loop's camera WRAPS here (a delta of about minus the span, which is no plane's
  // shift). It is registered as one more step of the pan
  let seam = 0, seamCam = /** @type {'same' | 'wrapped'} */ ('same'), jump = { ...seamJump(0, far, N), at: /** @type {ReturnType<typeof whereDiffer> | null} */ (null) };
  if (count > 1) {
    const [rx, ry] = delta(count - 1, 0, prev, first);
    const sd = seamDelta(rx, ry, lastStep, W, Hh);
    if (sd.wrapped) seamCam = 'wrapped';
    seam = registeredDiff(prev, first, sd.dx, sd.dy);
    const mark = new Uint8Array(N), found = strangers(prev, first, sd.dx, sd.dy, { mark });
    jump = { ...seamJump(found, far, N), at: null };
    if (jump.jump) {
      const none = { width: W, height: Hh, data: new Uint8Array(N * 4) }, marked = { width: W, height: Hh, data: new Uint8Array(N * 4) };
      for (let i = 0; i < N; i++) marked.data[i * 4] = mark[i];
      jump.at = whereDiffer(none, marked, { top: 3 });
    }
  }
  let hmax = 1;
  for (let i = 0; i < N; i++) if (heat[i] > hmax) hmax = heat[i];
  const img = createImage(W, Hh, [0, 0, 0, 255]);
  for (let i = 0, p = 0; i < N; i++, p += 4) {
    const l = ((first.data[p] * 2 + first.data[p + 1] * 5 + first.data[p + 2]) >> 3) * 0.35;
    if (!heat[i]) { img.data[p] = img.data[p + 1] = img.data[p + 2] = l; continue; }
    const t = Math.sqrt(heat[i] / hmax);                     // blue (rare) → red → yellow → white (every frame)
    img.data[p] = Math.round(255 * Math.min(1, t * 2));
    img.data[p + 1] = Math.round(255 * Math.max(0, Math.min(1, t * 2 - 0.6)));
    img.data[p + 2] = Math.round(255 * (t < 0.25 ? 1 - t * 2 : Math.max(0, t * 2 - 1.4)));
  }
  return { img, mean: count > 1 ? sum / (count - 1) : 0, max, seam, counts, jump, camera, movedFrames, cover: tileCoverage(heat, W, Hh), seamCam, cuts, heat, steps, tile, cols, rows };
}

/**
 * The named movers of a clip, as rows for faintMovers: every actor box the page reported (the union of its box over
 * the samples, and how far the box itself travelled), and every mover plan.json lists when the scene is one frame
 * (the box of its shape, `declared`).
 * @param {{ boxes: any[] }[]} samples the actors of the sampled frames (view px) @param {number} W @param {number} H the clip's frame
 * @param {{ cut?: number[] | null, plan?: any }} [o] cut: the crop the frames were cut to (x, y, w, h); plan: plan.json
 * @returns {{ name: string, rect: number[], moved: number, declared?: boolean }[]}
 */
export function clipMovers(samples, W, H, o = {}) {
  const ox = o.cut ? o.cut[0] : 0, oy = o.cut ? o.cut[1] : 0;
  /** @type {Map<string, { x0: number, y0: number, x1: number, y1: number, ax: number, bx: number, ay: number, by: number, aw: number, bw: number, ah: number, bh: number }>} */ const by = new Map();
  for (const s of samples || []) for (const b of s.boxes || []) {
    if (!b || !b.name || !(b.w > 0 && b.h > 0)) continue;
    const x = (b.vx ?? b.x) - ox, y = (b.vy ?? b.y) - oy, u = by.get(String(b.name));
    if (!u) by.set(String(b.name), { x0: x, y0: y, x1: x + b.w, y1: y + b.h, ax: x, bx: x, ay: y, by: y, aw: b.w, bw: b.w, ah: b.h, bh: b.h });
    else { u.x0 = Math.min(u.x0, x); u.y0 = Math.min(u.y0, y); u.x1 = Math.max(u.x1, x + b.w); u.y1 = Math.max(u.y1, y + b.h); u.ax = Math.min(u.ax, x); u.bx = Math.max(u.bx, x); u.ay = Math.min(u.ay, y); u.by = Math.max(u.by, y); u.aw = Math.min(u.aw, b.w); u.bw = Math.max(u.bw, b.w); u.ah = Math.min(u.ah, b.h); u.bh = Math.max(u.bh, b.h); }
  }
  /** @type {{ name: string, rect: number[], moved: number, declared?: boolean }[]} */ const rows = [];
  for (const [name, u] of by) rows.push({ name, rect: [u.x0, u.y0, u.x1 - u.x0, u.y1 - u.y0], moved: Math.max(u.bx - u.ax, u.by - u.ay, u.bw - u.aw, u.bh - u.ah) });
  const plan = o.plan, size = plan && Array.isArray(plan.size) ? plan.size : null, scene = plan && Array.isArray(plan.scene) ? plan.scene : size;
  const oneFrame = !!plan && (!size || !scene || (scene[0] / size[0] < 1.01 && scene[1] / size[1] < 1.01));
  if (oneFrame && !o.cut && Array.isArray(plan.motion) && Array.isArray(plan.shapes)) for (const m of plan.motion) {
    // a compiled plan keeps the outline under `shape`; a brief has it on the row itself
    const sh = m && plan.shapes.find((/** @type {any} */ x) => x && x.id === m.shape), bx = sh ? shapeBox(sh.shape && typeof sh.shape === 'object' ? sh.shape : sh) : null;
    if (!bx || rows.some((r) => r.name === `plan mover ${m.shape}`)) continue;
    rows.push({ name: `plan mover ${m.shape}`, rect: [bx[0] * W, bx[1] * H, bx[2] * W, bx[3] * H], moved: 0, declared: true });
  }
  return rows;
}

/**
 * The mover check of a clip in lines: the verdict over the named movers, and what NO measure looked at. Only a row
 * of boxes() is measured for its travel (a mover of plan.json only for any change in its box), so a page whose
 * boxes() returns no row, a figure the plan lists that has no row of its name and a box too busy to follow each get
 * a line that says so: UNVERIFIED is not a pass, and the page can close it by naming the mover. A moving camera is a
 * limit of the measure itself: said, not listed as unverified.
 * @param {{ camera: 'still' | 'page' | 'estimated', rows: { name: string, moved: number, declared?: boolean, travel?: number | null, at?: number[], part?: number }[],
 *   fm: ReturnType<typeof faintMovers> | null, plan?: any, names?: string[], cut?: boolean, still?: boolean }} o camera: motionMap's;
 *   rows: clipMovers' rows with travelTracker's travel, at and part; fm: faintMovers over them (null when the camera moved);
 *   names: every name boxes() returned in the clip; cut: the frames are cropped (the plan's figures are not asked for);
 *   still: the deliverable is a still (nothing has to move: only a verdict over boxes that DO change is said)
 * @returns {{ lines: string[], unverified: string[], figures: string[], row: boolean }} lines: as printed; unverified:
 *   the reasons alone; figures: the figures of the plan that have no row of their name (a round holds reads-at-1x open
 *   for them); row: the verdict is a row of the look list (reads-at-1x). A FAINT MOVER always is. A pass is one only when a row
 *   of boxes() was seen to travel and nothing is unverified: movers of the plan alone, or a figure without its row,
 *   leave the item open
 */
export function moverLines(o) {
  const T = MOTION.travel, rows = o.rows || [], fm = o.fm;
  /** @type {string[]} */ const lines = [], unverified = [];
  if (o.still && !(fm && fm.judged)) return { lines, unverified, figures: [], row: false };
  if (o.camera !== 'still' || !fm) {
    lines.push(`record: movers - not measured: the camera moves in this clip, and a mover's travel is read at a still camera only (does each person, animal and moving prop move ${T} px or more? Watch each at 1x)`);
  } else if (fm.judged) {
    if (!fm.ok) lines.push(`record: WARNING: ${ruleLine('reads-at-1x', fm.measure)}`);
    else {
      const how = fm.rows.map((r, i) => (r.verdict !== 'travels' ? '' : rows[i].declared ? r.name
        : r.moved >= T ? `${r.name} (its box goes ${Math.round(r.moved)} px)` : rows[i].at ? `${r.name} (${rows[i].part ?? 1} of its ${r.px} changed px show it, first at ${rows[i].at.join(',')})` : r.name)).filter(Boolean);
      lines.push(`record: movers - ${fm.measure}: ${how.slice(0, 6).join(', ')}${how.length > 6 ? ` and ${how.length - 6} more` : ''}`);
    }
    const blind = fm.rows.filter((r, i) => r.verdict === 'travels' && !rows[i].declared && r.moved < T && r.travel === null).map((r) => r.name);
    if (blind.length) unverified.push(`${blind.slice(0, 4).join(', ')}${blind.length > 4 ? ` and ${blind.length - 4} more` : ''}: the box shows too many states to follow its edges, so only the px across were read (a change ${T} px across passes, a 1 px breath of a shaded body among them). Watch it at 1x, or give the mover a tighter box`);
  } else if (rows.length) {
    lines.push(`record: movers - no px change in the ${rows.length} named box(es) (${rows.slice(0, 6).map((r) => r.name).join(', ')}${rows.length > 6 ? ', …' : ''}): taken for still things, not judged`);
  }
  // what boxes() does not name: no row at all, or a figure of the plan without a row of its name
  const have = new Set(o.names || rows.filter((r) => !r.declared).map((r) => r.name));
  const lost = o.cut || !o.plan || !Array.isArray(o.plan.shapes) ? [] : o.plan.shapes.filter((/** @type {any} */ sh) => sh && sh.figure === true && sh.id && !have.has(String(sh.id))).map((/** @type {any} */ sh) => String(sh.id));
  const figs = lost.length ? `${lost.slice(0, 6).join(', ')}${lost.length > 6 ? ` and ${lost.length - 6} more` : ''}` : '';
  if (o.camera !== 'still' || !fm) { /* nothing was measured for any row: said above */ } else if (!rows.some((r) => !r.declared)) {
    unverified.push(`boxes() returns no row, so no person, animal or prop was measured as a mover (does each move ${T} px or more?)${figs ? `; plan.json lists the figure(s) ${figs}` : ''}. A scene that has one returns a row for it from the scene's boxes() ({ name, x, y, w, h } in view px); a scene without any needs nothing`);
  } else if (figs) {
    unverified.push(`plan.json lists the figure(s) ${figs} and boxes() has no row of that name: nothing measured whether ${lost.length > 1 ? 'they move' : 'it moves'} ${T} px or more. Return a row named as the plan's shape for each`);
  }
  for (const u of unverified) lines.push(`record: movers UNVERIFIED - ${u}`);
  const row = !!fm && o.camera === 'still' && fm.judged > 0 && (!fm.ok || (!unverified.length && fm.rows.some((r, i) => r.verdict === 'travels' && !rows[i].declared)));
  return { lines, unverified, figures: unverified.length && o.camera === 'still' && fm ? lost : [], row };
}

/**
 * Which checks a clip gets, from what it shows: the SCENE checks (large masses that must move, movers that must
 * read, held steps) belong to a whole frame of a scene; a figure crop and a character sheet get the figure's (its
 * marks), never the scene's mass verdict.
 * @param {{ cut: boolean, box: boolean, kind: string | null, game?: boolean }} o cut: the frames are cropped (--crop,
 *   --box); box: the crop follows an actor box; kind: the deliverable DECISIONS.md names, null without one; game: a
 *   played clip (--game)
 * @returns {{ masses: boolean, cadence: boolean, movers: boolean, marks: boolean }}
 */
export function clipChecks(o) {
  const scene = o.kind !== 'character' && o.kind !== 'ui';
  return { masses: !o.cut && o.kind !== 'character', cadence: scene && !o.game, movers: scene,
    marks: o.cut && (o.kind === 'character' || (o.kind === null && o.box)) };
}

/** The plan of the project folder (plan.json, else ref/plan.json), or null. @param {string} cwd */
function readPlan(cwd) {
  for (const f of ['plan.json', path.join('ref', 'plan.json')]) { try { return JSON.parse(fs.readFileSync(path.join(cwd, f), 'utf8')); } catch { /* next */ } }
  return null;
}

/** A broken look rule in one line (lib/routes.mjs lookLine), whatever the look table holds. @param {string} id @param {string} measure */
function ruleLine(id, measure) {
  try { return lookLine(id, measure); } catch { return `${id} — ${measure}`; }
}

/** @param {string} file */
function probeVideo(file) {
  const r = spawnSync(FFPROBE(), ['-v', 'error', '-select_streams', 'v:0', '-count_frames', '-show_entries',
    'stream=width,height,pix_fmt,codec_name,nb_read_frames,r_frame_rate', '-of', 'json', file], { encoding: 'utf8' });
  if (r.status !== 0) return null;
  try { return JSON.parse(r.stdout).streams?.[0] ?? null; } catch { return null; }
}

/**
 * What the motion options of the command line ask for.
 *   strip     null: no strip (not given, or --no-strip); true: round the largest step (--strip); a number: round that
 *             frame (--strip N, a whole frame number inside the clip, written in digits)
 *   motion    the motion map and its report: --motion, or implied by --check, --game or a strip
 *   noSeam    no seam verdict: --game or --no-seam
 *   checkEnd  render the frame at t = from + seconds once more and compare it with the first (time mode): --check, and
 *             every motion report that gives a seam verdict, with or without --check
 * @param {Record<string, any>} opt the parsed options (lib/cli.mjs parseArgs) @param {number} count frames in the clip
 * @returns {{ strip: number | true | null, motion: boolean, noSeam: boolean, checkEnd: boolean }}
 */
export function motionOptions(opt, count) {
  /** @type {number | true | null} */ let strip = null;
  if (opt.strip === true) strip = true;
  else if (opt.strip !== undefined && opt.strip !== false) {
    const text = String(opt.strip).trim(), n = /^\d+$/.test(text) ? Number(text) : NaN;
    if (!(n >= 0 && n < count)) throw new UsageError(`--strip takes a frame number of the clip (0..${count - 1}), or nothing: the largest step (got "${opt.strip}")`);
    strip = n;
  }
  const motion = !!opt.motion || !!opt.check || !!opt.game || strip !== null;
  const noSeam = !!opt.game || opt.seam === false;
  return { strip, motion, noSeam, checkEnd: !!opt.check || (motion && !noSeam) };
}

/**
 * Temp folders of this run. Every one is removed when the process ends, however it ends short of a SIGKILL: a normal
 * end, a usage error, a failed capture, the PX_TIMEOUT watchdog (lib/cli.mjs runMain ends the process with
 * process.exit) and SIGINT / SIGTERM / SIGHUP. All of them pass through the 'exit' handler below, which removes the
 * folders synchronously; a signal reaches it because it is handled here and turned into an exit.
 */
/** @type {string[]} */ const tempMade = [];
let tempHooked = false;

/** Remove every temp folder made with tempFolder(). Synchronous: it is the 'exit' handler. */
export function removeTempFolders() {
  for (const d of tempMade.splice(0)) { try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* still held open */ } }
}

/**
 * A fresh temp folder that is gone when this process ends (see above). The first call installs the handlers.
 * @param {string} prefix @returns {string}
 */
export function tempFolder(prefix) {
  if (!tempHooked) {
    tempHooked = true;
    process.on('exit', removeTempFolders);
    for (const [sig, code] of /** @type {[NodeJS.Signals, number][]} */ ([['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]])) process.on(sig, () => process.exit(code));
  }
  const d = fs.mkdtempSync(path.join(tempBase(), prefix));
  tempMade.push(d);
  return d;
}

/**
 * What a run prints. Its verdict is known at the end and belongs on the first line, so the report is held back until
 * then: say() keeps a line, done() prints the verdict, the report and nothing after. A run that ends before that (an
 * error, the PX_TIMEOUT watchdog, a signal) prints how far it got and the lines it has, from the process's 'exit'.
 * @returns {{ say: (line: string) => void, done: (verdict: string) => void, live: { done: number, of: number, ms: number } }}
 *   live: captureClip counts its frames there
 */
export function heldReport() {
  /** @type {string[]} */ const lines = [], live = { done: 0, of: 0, ms: 0 };
  let open = true;
  const print = (/** @type {string} */ head) => { if (!open) return; open = false; console.log([head, ...lines].join('\n')); };
  process.once('exit', () => print(`record: STOPPED ${live.done < live.of ? `after ${live.done} of ${live.of} frames in ${(live.ms / 1000).toFixed(0)} s (${(live.ms / Math.max(1, live.done)).toFixed(0)} ms a frame: about ${Math.ceil((live.ms / Math.max(1, live.done)) * (live.of - live.done) / 1000)} s more)` : 'before its verdict'}`));
  return { say: (line) => { lines.push(line); }, done: print, live };
}

/**
 * The verdict line of a clip: every check it gets and how that came out, in a few words each, then what is open by
 * name, then what was written. A check that was not made says why: that is no pass. The report says each in full, and
 * the facts file keeps it (`verdict`), which a round repeats on its own first line.
 * @param {{ motion: boolean, mode: string, errors: number, files: string, noSeam?: string, seam?: { verdict: string, compared: boolean } | null,
 *   moves?: boolean, cadence?: 'even' | 'slight' | 'uneven' | 'none' | '', gifUneven?: boolean, movers?: { verdict: string, name: string }[] | null,
 *   unverified?: number, marks?: boolean | null, figures?: { name: string, bad: boolean }[], blinks?: number | null, twice?: boolean | null,
 *   event?: { ok: boolean, ratio: number, at: number } | null }} v
 *   motion: the motion checks ran; moves: the camera moves (held steps, travel and blinks are read at a still one);
 *   cadence, movers, marks, blinks: '' or null when this clip does not get that check; movers: faintMovers' rows;
 *   unverified: how many reasons moverLines gave; blinks: px that blink BLINK.many times or more; twice: --twice, identical;
 *   event: whether something happens (lib/event.mjs), how much stronger than the median change, and when
 * @returns {{ line: string, parts: string[], open: string[] }} line: as printed; parts: the checks; open: names
 */
export function clipVerdict(v) {
  /** @type {string[]} */ const parts = [], open = v.errors ? ['page errors'] : [];
  if (!v.motion) parts.push('seam, cadence, movers and figures not checked (--check, or --motion)');
  else {
    if (v.noSeam) parts.push(`seam not asked (${v.noSeam})`);
    else if (v.seam) {
      parts.push(v.seam.verdict === 'NONE' ? `seam not ${v.seam.compared ? 'judged (this clip is no stated loop)' : `compared (${v.mode} mode)`}` : `seam ${v.seam.verdict}`);
      if (v.seam.verdict === 'FAIL') open.push('seam');
    }
    if (v.moves) parts.push('cadence and movers not read (the camera moves)');
    if (v.cadence) parts.push({ even: 'cadence even', slight: 'cadence even but for one frame', uneven: 'cadence UNEVEN', none: 'cadence: no held steps' }[v.cadence]);
    if (v.cadence === 'uneven') open.push('cadence');
    if (v.gifUneven) { parts.push('UNEVEN in the GIF'); open.push('cadence in the GIF'); }
    if (v.event) { parts.push(v.event.ok ? `event at ${v.event.at.toFixed(1)} s` : `NO EVENT (${v.event.ratio.toFixed(1)} x)`); if (!v.event.ok) open.push('event'); }
    if (v.movers) {
      const go = v.movers.filter((r) => r.verdict === 'travels').length, faint = v.movers.filter((r) => r.verdict === 'faint');
      if (go + faint.length) parts.push(`movers ${go}/${go + faint.length}${v.unverified ? ', others UNVERIFIED' : ''}`); else if (v.unverified) parts.push('movers UNVERIFIED');
      for (const r of faint) open.push(`mover ${r.name}`);
      if (v.unverified) open.push('movers unverified');
    }
    if (typeof v.marks === 'boolean') { parts.push(v.marks ? 'marks keep their shape' : 'marks CHANGE SHAPE'); if (!v.marks) open.push('marks'); }
    if (v.figures && v.figures.length) {
      const bad = v.figures.filter((f) => f.bad);
      parts.push(`figures ${v.figures.length - bad.length}/${v.figures.length}`);
      for (const f of bad) open.push(`figure ${f.name}`);
    }
    if (typeof v.blinks === 'number') parts.push(`blinks ${v.blinks} px`);
  }
  if (typeof v.twice === 'boolean') { parts.push(v.twice ? 'two runs identical' : 'two runs DIFFER'); if (!v.twice) open.push('--twice'); }
  const what = open.length ? [`open ${open.length}: ${open.slice(0, 5).join(', ')}${open.length > 5 ? ` and ${open.length - 5} more` : ''}`] : v.motion ? ['nothing open'] : [];
  return { line: `record: VERDICT ${[...parts, ...what, v.files].join(' · ')}`, parts, open };
}

/** runMain ends the process with process.exit whatever record() returns or throws: the temp folders go there. */
async function main() { return await record(tempFolder); }

/** @param {(prefix: string) => string} tmp a fresh temp folder that is removed when the process ends (tempFolder) */
async function record(tmp) {
  const { pos, opt } = parseArgs(process.argv.slice(2), { bools: ['twice', 'hud', 'hold', 'quiet', 'motion', 'audio', 'check', 'dry-estimate', 'game', 'seam'], optional: ['gif', 'sheet', 'strip'],
    known: ['crop', 'box', 'box-margin', 'loudness', 'out', 'seconds', 'frames-count', 'fps', 'from', 'mode', 'upscale', 'scale', 'size', 'crf', 'frames', 'every', 'view', 'viewport', 'extra', 'params', 'env', 'hook', 'gpu', 'seed', 'gif-upscale', 'input', 'pix-fmt'] });
  if (opt.scale !== undefined && opt.upscale === undefined) opt.upscale = opt.scale;      // the same word shot.mjs uses
  if (opt.check) opt.sheet = false;
  if (opt.game && opt.check) throw new UsageError('--check is the loop check (it judges the seam); --game is for a played clip: pick one');
  if (opt.help) { console.log(HELP); return 0; }
  const url = pos[0];
  if (!url) throw new UsageError('missing <url>');
  if (!opt.out) throw new UsageError('missing --out <file>');
  const fps = num(opt.fps, 'fps', 30);
  if (!(fps > 0 && fps <= 240)) throw new UsageError('--fps must be in 1..240');
  let count;
  if (opt['frames-count'] !== undefined) count = Math.round(num(opt['frames-count'], 'frames-count'));
  else count = Math.round(num(opt.seconds, 'seconds') * fps);
  if (!(count >= 1)) throw new UsageError('nothing to record (--seconds / --frames-count)');
  let mode = opt.mode;
  if (mode && mode !== 'time' && mode !== 'step') throw new UsageError('--mode must be time or step');
  if (opt.input && mode === 'time') throw new UsageError('--input records the live simulation: use --mode step (or leave --mode out)');
  if (opt.input) mode = 'step';
  const timeline = opt.input ? loadTimeline(String(opt.input)) : null;
  const from = num(opt.from, 'from', 0);
  const out = path.resolve(opt.out);
  const ext = path.extname(out).toLowerCase();
  const kind = ext === '.gif' ? 'gif' : ext === '.mp4' || ext === '.mov' || ext === '.mkv' ? 'mp4' : ext === '' ? 'dir' : null;
  if (!kind) throw new UsageError(`--out must end in .mp4, .gif or be a directory (got ${ext})`);
  const size = opt.size ? parseSize(opt.size) : null;
  const viewport = opt.viewport ? parseSize(opt.viewport, 'viewport') : [960, 540];
  const crf = Math.round(num(opt.crf, 'crf', 16));
  const pixFmt = opt['pix-fmt'] === undefined ? 'yuv420p' : String(opt['pix-fmt']);
  if (!PIX_FMTS.includes(pixFmt)) throw new UsageError(`--pix-fmt must be ${PIX_FMTS.join(' or ')} (got ${pixFmt})`);
  const hook = opt.hook || DEFAULT_HOOK;
  const ff = !opt.check && kind !== 'dir' && hasFfmpeg();
  const keepFrames = !!opt.frames || (!opt.check && (kind === 'dir' || !ff));
  const cropRect = opt.crop ? parseRect(String(opt.crop)) : null;
  if (cropRect && opt.box) throw new UsageError('--crop and --box: pick one');
  const loudness = opt.loudness !== undefined ? num(opt.loudness, 'loudness') : null;
  if (loudness !== null && !opt.audio) throw new UsageError('--loudness needs --audio');
  // --strip N / --strip / --no-strip; what implies the motion map (--check, a strip, --game: a played clip gets the
  // map and cover and no seam verdict) and the end frame (motionOptions)
  const mo = motionOptions(opt, count), noSeam = mo.noSeam;
  opt.motion = mo.motion;
  // every file this run may write, checked before the first: beside the output, or inside it when it is a folder
  const beside = (/** @type {string} */ inside, /** @type {string} */ after) => (kind === 'dir' ? path.join(out, inside) : `${out}.${after}`);
  const wavOut = !opt.audio ? null : beside('audio.wav', 'wav'), motionOut = opt.motion ? beside('motion.png', 'motion.png') : null, stripOut = mo.strip !== null ? beside('strip.png', 'strip.png') : null, factsOut = beside('record.json', 'json');
  const estimateOut = opt['dry-estimate'] ? `${out.replace(/[\\/]+$/, '')}.estimate.json` : null;
  const sheetOut = opt.sheet === false ? null : typeof opt.sheet === 'string' ? path.resolve(opt.sheet) : beside('sheet.png', 'sheet.png');
  const gifOut = !ff ? null : kind === 'gif' ? out : opt.gif ? (opt.gif === true ? sibling(out, '', 'gif') : path.resolve(opt.gif)) : null;
  const framesIn = kind === 'dir' && !opt.check ? out : opt.frames ? path.resolve(opt.frames) : !ff && !opt.check ? `${out}.frames` : null;
  if (kind === 'dir' && fs.existsSync(out) && !fs.statSync(out).isDirectory()) throw new UsageError(`--out ${out} is a file; name a folder, or a .mp4 or .gif`);
  const inputs = [...pageFiles(url), opt.input];
  if (estimateOut) checkOutputs([['the estimate', estimateOut]], inputs);
  else {
    checkOutputs([['--out', kind === 'mp4' && ff ? out : null], [kind === 'gif' ? '--out' : '--gif', gifOut, '.gif'], ['--sheet', sheetOut, '.png'], ['the motion map', motionOut], ['the strip', stripOut], ['the sound', wavOut], ['the facts', factsOut],
      ...(framesIn ? Array.from({ length: count }, (_, i) => /** @type {[string, string]} */ ([`frame ${i}`, path.join(framesIn, `f_${String(i).padStart(5, '0')}.png`)])) : []),
      ...(framesIn ? oldFrames(framesIn, count).map((f) => /** @type {[string, string]} */ (['an old frame', path.join(framesIn, f)])) : [])], inputs);
  }
  // the last usage check is above: a run that stops there makes no temp folder
  const dir = framesIn || (estimateOut ? '' : tmp('pixelcore-record-'));
  const full = withParams(url, { paused: 1, nohud: !opt.hud, mute: 1, t: mode !== 'step' && from ? from : undefined, seed: opt.seed, audiotrace: opt.audio ? 1 : undefined, ...pageParams(opt) });
  const base = { hook, viewport, gpu: opt.gpu, hold: !!opt.hold, mode, fps, from, count, view: opt.view || 'final', progress: !opt.quiet && process.stderr.isTTY,
    timeline, audio: !!opt.audio, wavOut, checkEnd: mo.checkEnd,
    box: opt.box ? String(opt.box) : null, dry: !!opt['dry-estimate'], trackCam: !!opt.motion };
  /** the deliverable DECISIONS.md names (null: no DECISIONS.md here): which checks apply to this clip */
  const projKind = projectKind();

  if (base.dry) {
    const d = await captureClip(full, { ...base, dir: tmp('pixelcore-dry-'), audio: false, wavOut: null });
    const x = /** @type {any} */ (d).dry;
    const total = x.captureS * (opt.twice ? 2 : 1) + x.stepMs / 1000;
    console.log(`record: --dry-estimate ${count} frames (${x.mode} mode): ${x.perFrameMs.join(' / ')} ms/frame at start / middle / end` +
      `${x.stepMs ? `, stepping to them ${(x.stepMs / 1000).toFixed(1)} s` : ''}`);
    console.log(`record: projected capture ~${Math.ceil(total)} s${opt.twice ? ' (x2 for --twice)' : ''}${opt.audio ? ' + the offline audio render (a few s to ~1x the clip)' : ''} + encoding (a few s). ` +
      `Keep that much (plus a margin) before the end of the budget, or capture a safety copy now and keep working.`);
    // round.mjs reads this (captureFacts) to move CAPTURE NOW before any real capture exists
    const est = /** @type {string} */ (estimateOut);
    try {
      fs.mkdirSync(path.dirname(est), { recursive: true });
      fs.writeFileSync(est, JSON.stringify({ estimateMs: Math.round(x.captureS * 1000 + x.stepMs), frames: count, twice: !!opt.twice, mode: x.mode, perFrameMs: x.perFrameMs }, null, 1) + '\n');
      console.log(`record: estimate -> ${path.relative(process.cwd(), est) || est} (round.mjs times the final capture from it)`);
    } catch { /* read-only folder: the printed estimate is enough */ }
    return 0;
  }
  const report = heldReport(), say = report.say;
  if (!opt.quiet) {
    try {
      const pf = JSON.parse(fs.readFileSync(factsOut, 'utf8'));
      if (pf.captureMs && pf.frames) say(`record: the last capture of this file took ${(pf.captureMs / 1000).toFixed(0)} s for ${pf.frames} frames (${(pf.captureMs / pf.frames).toFixed(0)} ms/frame) -> about ${Math.ceil(pf.captureMs / pf.frames * count / 1000)} s now${opt.twice ? ' (x2 for --twice)' : ''}`);
    } catch { /* no earlier run */ }
  }

  if (kind !== 'dir' && !ff && !opt.check) say(`record: ${missingNote('ffmpeg')} - writing a PNG sequence instead of video`);
  else if (ff && findTool('ffmpeg').path !== 'ffmpeg' && !opt.quiet) say(`record: using ${findTool('ffmpeg').path} (not on PATH)`);
  const t0 = Date.now();
  const clip = await captureClip(full, { ...base, dir, live: report.live });
  if (clip.dropped) say(`record: removed ${clip.dropped} frame${clip.dropped > 1 ? 's' : ''} of an earlier run from ${dir}`);
  let [w, h] = clip.size;
  // figures over the WHOLE clip, per state and part, on the uncropped frames (five samples a second)
  /** @type {ReturnType<typeof figureClip> | null} */ let figs = null;
  if (opt.motion && clip.actors && clip.actors.length) {
    try {
      const rd = await import(pathToFileURL(path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'assets', 'engine', 'anim', 'readable.js')).href);
      figs = figureClip(clip.actors.map((/** @type {any} */ a) => ({ frame: decodePNG(fs.readFileSync(path.join(dir, `f_${String(a.i).padStart(5, '0')}.png`))), boxes: a.boxes, states: a.states, page: a.figs, t: a.i / fps })), rd);
    } catch (e) { say(`record: figures over the clip not checked (${/** @type {any} */ (e).message})`); }
  }
  /** @type {[number, number, number, number] | null} */
  let cut = cropRect;
  if (base.box) {
    const u = clip.box;
    cut = u && u.seen ? boxCrop(u, num(opt['box-margin'], 'box-margin', 8), w, h) : null;
    if (!cut) say(`record: --box ${base.box}: ${u && u.seen ? 'the box is outside the view' : `no such box in boxes() (scene boxes: ${u?.names.join(', ') || 'none - add a boxes() member to the scene'})`} - frames left uncropped`);
  }
  if (cut) {
    const [cx, cy] = cut;
    const cw = Math.min(cut[2], w - cx), chh = Math.min(cut[3], h - cy);
    if (cx < 0 || cy < 0 || cw <= 0 || chh <= 0) throw new UsageError(`--crop ${cut.join(',')} is outside the ${w}x${h} frame`);
    cut = [cx, cy, cw, chh];
    for (const d of [dir, clip.scan]) if (d) cropFrames(d, count, cut);
    say(`record: cropped every frame to ${cw}x${chh} at ${cx},${cy}${base.box ? ` (box ${base.box} over the clip + margin)` : ''}`);
    w = cw; h = chh;
  }
  /** @type {any} */
  const facts = { url: full, mode: clip.mode, fps, frames: count, seconds: count / fps, from, internal: clip.size, crop: cut || undefined, view: base.view, captureMs: clip.ms, gpu: clip.gpu?.renderer, outputs: {}, input: opt.input ? path.resolve(String(opt.input)) : undefined, hud: !!opt.hud };
  let code = clip.errors ? 3 : 0;
  if (opt.audio) {
    if (clip.audio?.missing) say(`record: WARNING no audio - ${clip.audio.missing}`);
    else if (clip.audio) {
      const { wav: _bytes, ...told } = clip.audio;
      facts.outputs.wav = told;
      const lv = Number.isFinite(clip.audio.peakDb) ? `peak ${clip.audio.peakDb.toFixed(1)} dBFS, rms ${clip.audio.rmsDb.toFixed(1)} dBFS` : 'SILENT (no sound was played during the capture)';
      const what = clip.audio.source === 'score' ? `the scene's score, ${clip.audio.events} cues${clip.audio.seamless ? `, seamless over the ${clip.audio.loop} s loop` : clip.audio.loop ? `; NOT seamless: ${count / fps} s is not a whole number of ${clip.audio.loop} s loops` : ''}` : `${clip.audio.events} traced calls`;
      say(`record: audio -> ${clip.audio.file} (${what}, ${lv})`);
      if (loudness !== null && clip.audio.file) {
        const m = measureLoudness(clip.audio.file);
        if (!m || !Number.isFinite(m.lufs)) say(`record: WARNING --loudness: ${m ? 'the audio is silent' : missingNote('ffmpeg')}; left as is`);
        else {
          const want = loudness - m.lufs, room = Number.isFinite(m.peakDb) ? -1 - m.peakDb : want;
          const gain = Math.min(want, room);
          fs.writeFileSync(clip.audio.file, applyGainWav(fs.readFileSync(clip.audio.file), gain));
          facts.outputs.wav.loudness = { before: m.lufs, peakBefore: m.peakDb, gainDb: gain, target: loudness };
          say(`record: loudness ${m.lufs.toFixed(1)} LUFS -> ${(m.lufs + gain).toFixed(1)} LUFS: one constant gain of ${gain >= 0 ? '+' : ''}${gain.toFixed(1)} dB` +
            `${gain < want - 0.05 ? ` (capped: true peak ${m.peakDb.toFixed(1)} dBFS may not pass -1 dBFS)` : ''}; the loop seam is untouched`);
        }
      }
    }
  }

  if (opt.twice) {
    const dir2 = tmp('pixelcore-record2-');
    try {
      const again = await captureClip(full, { ...base, dir: dir2, progress: false, wavOut: null, checkEnd: false });
      const bad = clip.hashes.map((hsh, i) => (hsh !== again.hashes[i] ? i : -1)).filter((i) => i >= 0);
      facts.twice = { identical: bad.length === 0, mismatched: bad.slice(0, 50) };
      if (clip.audio?.sha1 && again.audio?.sha1) {
        // the sound is judged by itself: the browser's audio threads may round a sample or two differently, which nobody hears
        facts.twice.audioIdentical = clip.audio.sha1 === again.audio.sha1;
        if (facts.twice.audioIdentical) say('record: --twice audio OK: WAV byte-identical');
        else {
          const c = compareWav(clip.audio.wav, again.audio.wav), noise = c.maxLsb <= 2 && c.sameLength;
          facts.twice.audio = c; facts.twice.audioSame = noise;
          say(noise ? `record: --twice audio OK: ${c.differing} samples differ by at most ${c.maxLsb} of 32768 (rounding), the rest is identical`
            : `record: --twice audio DIFFERS: ${c.differing} samples, at most ${c.maxLsb} LSB, first at ${c.firstSec.toFixed(3)} s${c.sameLength ? '' : ', different lengths'} (the two runs played different sounds: compare __px.audio.events() of two runs)`);
          if (!noise) code = 1;
        }
      }
      say(bad.length ? `record: --twice FAILED: ${bad.length}/${count} frames differ (first: ${bad.slice(0, 8).join(', ')})` : `record: --twice OK: all ${count} frames byte-identical`);
      if (bad.length) code = 1;
    } finally { fs.rmSync(dir2, { recursive: true, force: true }); }
  }

  const g = videoGeometry(w, h, { upscale: opt.upscale, size });
  /** a GIF was written at a rate whose frames last unequal times: the cadence is judged for it too */
  let gifUneven = false;
  if (ff) {
    if (kind === 'mp4') {
      ensureDirFor(out);
      const smear = chromaNote(g.n, pixFmt);
      if (smear) say(`record: WARNING ${smear}`);
      else if (pixFmt === 'yuv444p') say('record: note: yuv444p keeps the colour of every px (H.264 High 4:4:4); some players and platforms do not decode it');
      const lines = scanMask(clip.scan, g.n, w, h);
      if (clip.scan && !lines) say('record: note: scan lines need an upscale of 2 or more (--upscale): this file has none');
      encodeMp4(dir, fps, out, g, crf, pixFmt, lines);
      if (clip.audio?.file) muxAudio(out, clip.audio.file);
      const p = probeVideo(out);
      facts.outputs.mp4 = { file: out, bytes: fs.statSync(out).size, width: g.outW, height: g.outH, upscale: g.n, pixFmt, chromaSmear: !!smear, probe: p };
      say(`record: mp4 -> ${out} (${g.outW}x${g.outH}, x${g.n} nearest${lines ? ' with scan lines' : ''}, ${fmtBytes(facts.outputs.mp4.bytes)}${p ? `, ${p.codec_name} ${p.pix_fmt}, ${p.nb_read_frames} frames` : ''}${clip.audio?.file ? ', with AAC sound' : ''})`);
    }
    if (gifOut) {
      const n = opt['gif-upscale'] !== undefined ? Math.max(1, Math.round(num(opt['gif-upscale'], 'gif-upscale')))
        : upscaleWithin(w, h);
      ensureDirFor(gifOut);
      encodeGif(dir, fps, gifOut, n, scanMask(clip.scan, n, w, h));
      const gd = gifDelays(fps);
      gifUneven = !gd.even;
      facts.outputs.gif = { file: gifOut, bytes: fs.statSync(gifOut).size, upscale: n, delaysCs: gd.delays };
      say(`record: gif -> ${gifOut} (x${n}, ${fmtBytes(facts.outputs.gif.bytes)})`);
      if (!gd.even) say(`record: note: ${gd.text}`);
    }
  }
  if (keepFrames) { facts.outputs.frames = dir; say(`record: ${count} PNG frames -> ${dir}`); }

  if (sheetOut) {
    const every = opt.every ? Math.max(1, Math.round(num(opt.every, 'every'))) : Math.max(1, Math.ceil(count / 24));
    const items = [];
    for (let i = 0; i < count; i += every) items.push({ path: path.join(dir, `f_${String(i).padStart(5, '0')}.png`), label: `${i} t=${(from + i / fps).toFixed(2)}s`, dims: false });
    const [cw, ch] = cellFor(w, h, 400).cell;                // 1:1 while the longer side is <= 400 px, else a whole fraction
    ensureDirFor(sheetOut);
    saveImage(sheetOut, makeSheet(items, { cols: Math.min(6, items.length), cell: [cw, ch], labels: true, linear: false }));
    facts.outputs.sheet = sheetOut;
    say(`record: contact sheet -> ${sheetOut} (${items.length} frames, every ${every})`);
  }
  /** what the first line says of each check (clipVerdict) @type {Parameters<typeof clipVerdict>[0]} */
  const judged = { motion: !!opt.motion, mode: clip.mode, errors: clip.errors, files: '', noSeam: noSeam ? (opt.game ? '--game' : '--no-seam') : '', cadence: '', movers: null, marks: null, blinks: null, twice: facts.twice ? facts.twice.identical && ((facts.twice.audioIdentical ?? true) || facts.twice.audioSame === true) : null };
  if (opt.motion) {
    const reported = (clip.cams || []).some((/** @type {any} */ c) => c);
    // which checks this clip gets: a whole scene frame, or a figure crop / character sheet
    const checks = clipChecks({ cut: !!cut, box: !!base.box, kind: projKind, game: !!opt.game });
    const marks = checks.marks ? markTracker(w, h) : null;
    // the named movers, and how far the content of each box that stays in place goes (lib/coverage.mjs travelTracker)
    // a still is not asked for movers: its plan is left out (it may list motion for a later loop), its boxes are read
    const plan = checks.movers && projKind !== 'still' ? readPlan(process.cwd()) : null;
    /** @type {(ReturnType<typeof clipMovers>[number] & { travel?: number | null, at?: number[], part?: number })[]} */
    const movers = checks.movers ? clipMovers(clip.actors || [], w, h, { cut, plan }) : [];
    const followed = movers.filter((r) => !r.declared && r.moved < MOTION.travel), travel = followed.length ? travelTracker(w, h, followed.map((r) => r.rect)) : null;
    const blink = blinkTracker(w, h), jump = jumpWatch(w, h);
    // does anything happen? Asked of a whole scene in time mode, never of a crop, a sheet or a played clip
    const happens = checks.masses && !opt.game && projKind !== 'still' && projKind !== 'ui' ? eventWatch(w, h, { fps, from }) : null;
    const each = (/** @type {any} */ img, /** @type {number} */ i) => { blink.add(img); jump.frame(img); if (happens) happens.frame(img, i); if (marks) marks.add(img); if (travel) travel.add(img); };
    const m = motionMap(dir, count, { cams: reported ? clip.cams : null, estimate: !reported, steps: checks.cadence, each });
    const mf = /** @type {string} */ (motionOut);
    ensureDirFor(mf);
    saveImage(mf, m.img);
    // the frame at the loop length against the first, whenever it was rendered (time mode), with or without --check
    const endSame = clip.endHash ? clip.endHash === clip.hashes[0] : null;
    judged.moves = m.camera !== 'still' && (checks.cadence || checks.movers);
    const sv = noSeam ? null : seamReport({ seam: m.seam, counts: m.counts, endSame, check: !!opt.check, mode: clip.mode, seconds: count / fps, pageLoop: clip.pageLoop, jump: m.jump });
    judged.seam = sv;
    // the change of every frame step: mean, median, p95, the largest steps with their times, a beat every N frames
    const change = changeReport(m.counts, { fps, px: w * h, from, seam: noSeam ? null : m.seam });
    const dead = deadText(m.cover.dead);
    facts.motion = { file: mf, meanChangedPx: m.mean, maxChangedPx: m.max, seamChangedPx: noSeam ? null : m.seam, frames: count, px: w * h, seam: sv, game: !!opt.game,
      camera: m.camera, cameraMovedFrames: m.movedFrames, cover: { tiles: m.cover.cols * m.cover.rows, share: +m.cover.share.toFixed(1), pxShare: +m.cover.pxShare.toFixed(2), dead: m.cover.dead } };
    const camNote = m.camera === 'page' ? `; the camera moved in ${m.movedFrames} of ${count - 1} frame steps and is taken out (the page's camera, per tile the shift of its plane)`
      : m.camera === 'estimated' ? `; the camera moved in ${m.movedFrames} of ${count - 1} frame steps and is taken out with a shift ESTIMATED from the frames (the page reports no camera: state().cam; planes far from that shift may still show as motion)` : '';
    say(`record: motion -> ${mf}  mean ${m.mean.toFixed(0)} px changed per frame (${(100 * m.mean / (w * h)).toFixed(2)} %), max ${m.max}`
      + `${noSeam ? '' : `, seam (last -> first) ${m.seam} px${m.mean > 0 ? ` = ${(m.seam / m.mean).toFixed(2)} x the mean` : ''}`}${camNote}`);
    const jumps = jump.places({ fps, from, loop: !noSeam });
    facts.motion.change = { median: change.median, p95: change.p95, largest: change.largest, comb: change.comb, spikes: change.spikes, jumps, counts: change.counts };
    for (const l of [...changeLines(change), ...jumpLines(jumps, { steps: count - 1, height: h })]) say(`record: ${l}`);
    /** the measured items of the look list this clip can show: written to the facts as `look` @type {{ id: string, ok: boolean, measure: string }[]} */ const look = [];
    if (happens) {
      const T = Number(clip.pageLoop), part = T > 0 && count / fps < T - 0.05;
      const boxAt = (/** @type {number} */ t) => { const s = (clip.actors || []).reduce((/** @type {any} */ a, /** @type {any} */ b) => (!a || Math.abs(b.i / fps + from - t) < Math.abs(a.i / fps + from - t) ? b : a), null); return s ? s.boxes.filter((/** @type {any} */ b) => b && b.name).map((/** @type {any} */ b) => ({ name: String(b.name), box: [b.vx ?? b.x, b.vy ?? b.y, b.w, b.h] })) : []; };
      const heard = (clip.cues || []).flatMap((/** @type {any} */ c) => (c.heard || []).map((/** @type {any} */ k) => ({ name: String(k.kind), box: k.box })));
      const ev = happens.result({ loop: !!sv && sv.verdict === 'OK' && !part, seconds: count / fps, things: (/** @type {number} */ t) => [...boxAt(t), ...heard] });
      const ok = ev.verdict === 'event', round1 = (/** @type {number} */ v) => +v.toFixed(2);
      if (part) say(`record: EVENT not judged: the clip holds ${+(count / fps).toFixed(2)} s of the page's ${T} s loop`);
      else {
        for (const l of eventLines(ev, { cues: clip.cues || [], moves: m.camera !== 'still' })) say(/^EVENT - /.test(l) ? `record: WARNING: ${ruleLine('event', eventMeasure(ev))}` : `record: ${l}`);
        if (ev.verdict !== 'short') { judged.event = { ok, ratio: ev.ratio, at: ev.at }; look.push({ id: 'event', ok, measure: eventMeasure(ev) }); }
      }
      facts.motion.event = { verdict: part ? 'part' : ev.verdict, at: round1(ev.at), from: round1(ev.from), rest: ev.rest === null ? null : round1(ev.rest), ratio: round1(ev.ratio), median: round1(ev.median), peak: round1(ev.peak), calm: round1(ev.calm), step: EVENT.step,
        answers: ev.answers.slice(0, 24).map((a) => ({ ...a, t: round1(a.t) })), curve: ev.curve.map(round1), light: ev.light.map(round1), cues: clip.cues || [] };
    }
    if (mo.strip !== null) {
      // consecutive frames side by side, round the largest step (or the frame asked for): what a video cannot be paused on
      const centre = mo.strip === true ? (change.largest[0]?.frame ?? 0) : mo.strip, idx = stripFrames(centre, count);
      const sf = /** @type {string} */ (stripOut), [sw, sh] = [w, h];   // 1:1: a strip is read px by px
      ensureDirFor(sf);
      saveImage(sf, makeSheet(idx.map((i) => ({ path: path.join(dir, `f_${String(i).padStart(5, '0')}.png`), label: `${i} t=${(from + i / fps).toFixed(2)}s${i > 0 ? ` +${m.counts[i - 1]}px` : ''}`, dims: false })), { cols: Math.min(3, idx.length), cell: [sw, sh], labels: true, linear: false }));
      facts.outputs.strip = { file: sf, frames: idx };
      say(`record: strip -> ${sf} (frames ${idx[0]} to ${idx[idx.length - 1]}, consecutive; each label ends with the px that changed against the frame before)`);
    }
    say(`record: motion cover ${m.cover.share.toFixed(0)} % of ${m.cover.cols}x${m.cover.rows} screen tiles changed during the clip (${m.cover.pxShare.toFixed(1)} % of px)${dead ? `; ${dead}` : '; no static region'}`);
    // by AREA, and per large mass: with a still camera the masses are the depth planes of the first frame; else the thirds
    const planesOk = m.camera === 'still' && !cut && clip.depth && clip.depth.width === w && clip.depth.height === h;
    const dz = planesOk ? depthZ(clip.depth) : null, bands = dz ? (Array.isArray(clip.layers) && clip.layers.length ? bandsFromLayers(clip.layers) : bandsFromDepth(dz)) : null;
    const mass = massMotion(m.heat, w, h, dz && bands ? { band: bandMap(dz, bands), bandNames: bands.map((b) => b.name) } : {});
    // the masses of a SCENE: a figure crop and a character sheet have none (a standing figure on a plain ground is
    // meant to be mostly still), so their thirds are measured but not judged
    const judgeMasses = checks.masses;
    facts.motion.masses = judgeMasses ? mass.masses : []; facts.motion.massBy = !judgeMasses ? 'none' : dz ? 'planes' : 'thirds';
    const byArea = `record: motion by area ${mass.pxShare.toFixed(1)} % of px ever change`;
    if (judgeMasses) {
      say(`${byArea}; ${dz ? 'planes' : 'thirds of the frame'} over 8 % of it: ${mass.masses.map((x) => `${x.name} ${x.moved.toFixed(1)} %${x.verdict === 'moves' ? '' : x.verdict === 'static' ? ' STATIC' : ' barely moves'}`).join(', ') || 'none'}`);
      if (mass.text) say(`record: STILL MASS - ${mass.text}`);
    } else say(`${byArea} (${cut ? 'a crop' : 'a character sheet'}: its thirds are not scene masses and are not judged; the figure lines${checks.marks ? ', the marks' : ''} and the SEAM verdict are this clip's checks)`);
    // held steps are read at a still camera
    if (m.camera === 'still' && checks.cadence && m.steps.length) {
      const cd = cadence(m.steps, { cols: m.cols, rows: m.rows, tile: m.tile, frames: count });
      look.push({ id: 'cadence', ok: cd.ok, measure: cd.measure });
      facts.motion.cadence = { tile: m.tile, regions: cd.regions.slice(0, 8) };
      judged.cadence = !cd.ok ? 'uneven' : !cd.regions.length ? 'none' : cd.slight ? 'slight' : 'even';
      if (!cd.ok) say(`record: CADENCE - WARNING: ${ruleLine('cadence', cd.measure)}`);
      else if (cd.regions.length) say(`record: CADENCE ${cd.slight ? 'note' : 'OK'} - ${cd.measure}`);
      else say('record: CADENCE nothing to judge - no part of the frame moves in held steps at a steady rate (motion that changes every frame, or none): checked, and there is no cadence here');
      // the same holds as a GIF at this rate plays them
      if (gifUneven) {
        const gc = gifCadence(fps, cd.regions.filter((r) => r.even).map((r) => r.intervals[0]));
        judged.gifUneven = !gc.ok;
        if (gc.text) { facts.motion.cadence.gif = { ok: gc.ok, uneven: gc.uneven }; say(`record: CADENCE in the GIF ${gc.ok ? 'OK' : '- WARNING'}: ${gc.text}`); }
      }
    } else if (checks.cadence && m.camera !== 'still') say('record: CADENCE not checked (the camera moves: held steps are read at a still camera)');
    if (checks.movers) {
      const still = m.camera === 'still';
      if (still && travel) travel.result().forEach((t, i) => { followed[i].travel = t.travel; if (t.at) { followed[i].at = t.at; followed[i].part = t.part; } });
      const fm = still ? faintMovers(m.heat, w, h, movers) : null;
      if (fm && movers.length) facts.motion.movers = fm.rows;
      /** @type {Set<string>} */ const names = new Set();
      for (const a of clip.actors || []) for (const b of a.boxes || []) if (b && b.name) names.add(String(b.name));
      const said = moverLines({ camera: m.camera, rows: movers, fm, plan, names: [...names], cut: !!cut, still: projKind === 'still' });
      // a pass is a look row only when a row of boxes() travels and nothing is unverified (moverLines)
      if (fm && said.row) look.push({ id: 'reads-at-1x', ok: fm.ok, measure: fm.measure });
      for (const l of said.lines) say(l);
      if (fm) { judged.movers = fm.rows; judged.unverified = said.unverified.length; }
      if (said.unverified.length) facts.unverified = said.unverified.map((why) => ({ id: 'reads-at-1x', why, ...(said.figures.length ? { figures: said.figures } : {}) }));
    }
    if (marks) {
      const mk = marks.result();
      if (mk.marks.length) {
        judged.marks = mk.ok;
        look.push({ id: 'whole-px', ok: mk.ok, measure: mk.measure });
        facts.motion.marks = mk.marks.slice(0, 8);
        say(mk.ok ? `record: marks - ${mk.measure}` : `record: WARNING: ${ruleLine('whole-px', mk.measure)}`);
      }
    }
    if (look.length) facts.look = look;
    // the camera: said when the page reports one that cannot be read, or none while the frames scroll
    for (const why of clip.camWhy || []) say(`record: WARNING the camera could not be read: state().cam is ${why}. Taken: { x, y }, a plain number (x) or [x, y]. ${m.camera === 'estimated' ? 'The camera move was estimated from the frames instead.' : 'The clip was compared as a still camera.'}`);
    if (!reported && !(clip.camWhy || []).length && m.camera === 'estimated') say('record: WARNING the page reports no camera (state().cam) and the frames scroll: the move is estimated from the frames; return cam from the scene\'s inspect() for an exact map');
    if (m.camera === 'still') {
      const closed = !!sv && sv.verdict === 'OK', b = blink.result(closed), [ox, oy] = cut || [0, 0];
      judged.blinks = b.boil;
      facts.motion.blinks = { blinks: b.blinks, px: b.px, boil: b.boil, worst: b.worst, place: b.place };
      say(`record: blinks - ${b.px} px go to another colour for one frame and back, ${b.boil} of them ${BLINK.many} times or more${b.worst && b.worst.n >= BLINK.many ? ` (most: ${b.worst.n} times at ${b.worst.x},${b.worst.y}). What passes blinks each px once; the same px again and again sits between two palette entries (shot.mjs --probe ${b.worst.x + ox},${b.worst.y + oy} gives its snap margin) or on an edge that jitters` : ''}`);
      if (b.place) for (const l of blinkWhere(b.place, { fps, from, mode: clip.mode, count, loop: closed, cut, params: String(opt.params || opt.extra || ''), frames: opt.frames ? String(opt.frames) : framesIn ? path.relative(process.cwd(), framesIn) || '.' : '', main: fs.existsSync('main.js') ? 'main.js' : '' })) say(l);
    }
    if (figs && figs.figures.length) {
      facts.figures = { samples: figs.samples, figures: figs.figures, problems: figs.problems };
      judged.figures = figs.figures.filter((g) => g.seen).map((g) => ({ name: g.name, bad: g.states.some((st) => st.problems.length > 0) }));
      for (const g of figs.figures) say(`record: figure over the clip - ${clipLine(g)}   [per state: the lit check's problems by share of samples; each part's colour distance to what is behind it, 0.12+ reads]`);
      for (const p of figs.problems.slice(0, 6)) say(`record: FIGURE OVER THE CLIP - ${p}${/^cloth /.test(p) ? '' : `; ${NO_FIGURE}`}`);
    }
    if (m.seamCam === 'wrapped' && !noSeam) say('record: the camera wraps at the seam (a panning loop): the seam is compared as one more step of the pan, not with the wrap taken out');
    if (m.cuts) say(`record: ${m.cuts} frame step(s) jump the camera by more than a quarter of the frame (a cut): compared as they are`);
    if (sv) say(sv.verdict === 'NONE' ? `record: SEAM ${sv.why}${m.camera !== 'still' ? ' (a played clip or a pan is not a loop: --game leaves the seam out)' : ''}` : `record: SEAM ${sv.verdict} - ${sv.why}`);
    else say(`record: no SEAM verdict (${opt.game ? '--game: a played clip, not a loop' : '--no-seam'})`);
    if (opt.check && sv && sv.verdict === 'FAIL' && code === 0) code = 1;
  }
  if (opt.check) {
    if (clip.endHash) {
      const same = clip.endHash === clip.hashes[0];
      facts.check = { endFrameEqualsFirst: same };
      const hint = same ? '' : loopLengthHint(count / fps, clip.pageLoop);
      say(`record: --check t=${(from + count / fps).toFixed(3)} ${same ? 'is byte-identical to' : 'DIFFERS from'} t=${from.toFixed(3)}${same ? '' : ' (a loop: something is not a whole number of cycles per T)'}`);
      if (clip.endDiff) { facts.check.differ = clip.endDiff; say(`record: --check ${whereLine(clip.endDiff)}: what stands there is not a function of t mod T, or keeps something from the frames before`); }
      if (hint) { facts.check.pageLoop = Number(clip.pageLoop); say(`record: --check LOOP LENGTH - ${hint}`); }
      if (!same && code === 0) code = 1;
    } else say('record: --check compares the end frame in time mode only');
  }
  const wrote = [facts.outputs.mp4 ? 'mp4' : '', facts.outputs.gif ? 'gif' : '', !ff && !opt.check && kind !== 'dir' ? 'PNG frames, no video (no ffmpeg)' : keepFrames ? 'PNG frames' : ''].filter(Boolean);
  judged.files = opt.check ? 'no video written (--check)' : `${wrote.join(' and ') || 'nothing'} written`;
  const verdict = clipVerdict(judged);
  if (judged.motion) facts.verdict = { parts: verdict.parts, open: verdict.open };
  facts.sha1 = clip.hashes;
  const jf = factsOut;
  ensureDirFor(jf);
  fs.writeFileSync(jf, JSON.stringify(facts, null, 2));
  const twice = facts.twice ? (facts.twice.identical ? '; --twice identical' : `; --twice MISMATCH (${facts.twice.mismatched.length} frames)`) : '';
  say(`record: ${code === 0 ? 'OK' : code === 3 ? 'DONE WITH PAGE ERRORS' : 'FAIL'} ${count} frames @ ${fps} fps (${clip.mode} mode, ${w}x${h} internal) in ${((Date.now() - t0) / 1000).toFixed(1)}s${twice}; facts -> ${jf}`);
  report.done(verdict.line);
  // the budget clock's word on this capture comes last (a working check or an estimate is no capture)
  if (!opt.check && !base.dry) printGate('record');
  return code;
}

if (isMain(import.meta.url)) runMain('record', main);
