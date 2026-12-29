// @ts-check
// Action-mapped input: keyboard + Gamepad API + scripted overrides + record/replay.
//
//   const input = createInput({ preset: 'platformer' });   // attaches to window when one exists
//   // once per FIXED step, FIRST thing, before the update (app/app.js does this for you):
//   input.update();
//   if (input.buffered('jump', 0.1)) { input.consume('jump'); ... }
//
// The action list and the bindings are CONFIG: pick a preset ('platformer' | 'menu' | 'topdown'), pass your own
// `{ actions, keys, padButtons }`, or a preset plus `extraActions` / overriding `keys`. Actions are bits of an
// int mask (≤ 31 actions). Keys use KeyboardEvent.code; pads use the W3C "standard" button indices.
//
// Device events only latch raw state; everything code reads (down / pressed / released / buffered) is sampled
// in update(), so a step always sees a consistent snapshot and a key tapped between two steps is never lost.
// Tests, the debug handle and deterministic captures drive the same state through `input.script.hold/release/
// tap`, and `script.record()` / `script.play(masks)` record and replay whole sessions bit-exactly.
// No DOM access at import time; pass `{ source }` to inject an event target (or nothing in Node).
//
// Binding rule: one key should mean ONE thing in a given context. If a key carries two
// actions (e.g. jump + confirm), make sure no single context reads both (menus read confirm, play reads jump).
//
// POINTER (mouse / pen / touch) lives on `input.pointer`, sampled in the same update() as the keys:
//   input.pointer.x / y        view px (float; floor them for hit tests), -1 until the pointer was seen
//   .down .pressed .released   button 0 held / went down this tick / went up this tick (a click between two ticks
//                              is never lost: it reads pressed on one tick and released on the next)
//   .moved .inside .wheel      moved this tick · over the view · wheel deltaY summed over the tick
// createApp attaches it to the canvas (renderer.clientToView maps client px to view px); without createApp call
// `input.pointer.attach(canvas, (cx, cy) => renderer.clientToView(cx, cy))`.
//
// SCRIPTED INPUT for deterministic captures (record.mjs --input, a demo mode, tests):
//   input.script.timeline([                       // `at` = ticks after the call (or `t` seconds); applied in update()
//     { at: 0, hold: 'right' },                   // hold / release: an action or a list of actions
//     { at: 40, tap: 'jump', ticks: 12 },         // tap: held for `ticks` updates (default 1)
//     { at: 90, release: 'right' },
//     { t: 2, pointer: [120, 80] },               // move the scripted pointer (view px)
//     { t: 2.5, click: [120, 80] },               // move + press for `ticks` (default 2) + release
//     { t: 3, stick: [0.5, 0] },                  // analog stick (stickX / stickY and the direction bits)
//     { t: 4, pointer: null, stick: null },       // hand pointer / stick back to the devices
//   ]);
//   input.script.timelineDone → true once every step has been applied and no glide is under way.
// Scripted pointer and stick values override the devices while set; key actions OR with the devices.
//
// GLIDE. A pointer, click or stick step jumps; with `glide: n` it is there n ticks later, in a straight line, so a
// recording shows a hand that comes, sweeps and drags:
//     { at: 0, pointer: [40, 90] },                                              // begins here
//     { at: 10, pointer: [120, 60], glide: 30, ease: 'inOutQuad' },              // is there at tick 40
//     { at: 45, down: true, pointer: [260, 80], glide: 50 }, { at: 95, down: false },   // a drag, let go at its end
//     { at: 110, click: [300, 120], glide: 24 },                                 // goes there, then presses (tick 134)
//     { at: 150, stick: [1, 0], glide: 20 },                                     // the stick is pushed over slowly
// It starts where the pointer (or the scripted stick, else 0, 0) is at that tick; a pointer nobody has seen yet jumps. The
// next step for the same thing takes over from where it has got to. `ease` is a name in core/math.js `ease`; the default,
// 'linear', keeps an even speed, so glides in a row make one path, and a thing thrown at the end keeps its speed.

import { ease as EASES } from './math.js';
import { takes } from './options.js';

/**
 * @typedef {Object} InputPreset
 * @property {readonly string[]} actions                        action names in bit order
 * @property {Readonly<Record<string, readonly string[]>>} keys  KeyboardEvent.code → actions
 * @property {Readonly<Record<number, readonly string[]>>} padButtons  standard-mapping button index → actions
 */

/** Minimal action set every preset contains (directions + menu verbs). */
export const BASE_ACTIONS = Object.freeze(['left', 'right', 'up', 'down', 'confirm', 'cancel', 'pause']);

const DIR_KEYS = {
  ArrowLeft: ['left'], KeyA: ['left'],
  ArrowRight: ['right'], KeyD: ['right'],
  ArrowUp: ['up'], KeyW: ['up'],
  ArrowDown: ['down'], KeyS: ['down'],
};
const DIR_PAD = { 12: ['up'], 13: ['down'], 14: ['left'], 15: ['right'] };

/** Ready-made action maps. Copy and edit one for your project rather than growing these. */
export const INPUT_PRESETS = Object.freeze({
  /** Side-view platformer: jump / attack / dash / interact. Z,Space jump · X attack · C dash · E interact. */
  platformer: Object.freeze({
    actions: Object.freeze([...BASE_ACTIONS, 'jump', 'attack', 'dash', 'interact']),
    keys: Object.freeze({
      ...DIR_KEYS,
      KeyZ: ['jump', 'confirm'], Space: ['jump', 'confirm'], KeyK: ['jump', 'confirm'],
      KeyX: ['attack', 'cancel'], KeyJ: ['attack'],
      KeyC: ['dash'], ShiftLeft: ['dash'], KeyL: ['dash'],
      KeyE: ['interact'],
      Enter: ['confirm', 'interact'], NumpadEnter: ['confirm', 'interact'],
      Escape: ['pause', 'cancel'], Backspace: ['cancel'], KeyP: ['pause'],
    }),
    padButtons: Object.freeze({
      ...DIR_PAD,
      0: ['jump', 'confirm'],  // A / cross
      1: ['dash', 'cancel'],   // B / circle
      2: ['attack'],           // X / square
      3: ['interact'],         // Y / triangle
      5: ['dash'],             // RB
      9: ['pause'],            // start
    }),
  }),
  /** Menus, UI pieces, stills with a few toggles. */
  menu: Object.freeze({
    actions: BASE_ACTIONS,
    keys: Object.freeze({
      ...DIR_KEYS,
      Enter: ['confirm'], NumpadEnter: ['confirm'], Space: ['confirm'], KeyZ: ['confirm'],
      Escape: ['cancel', 'pause'], Backspace: ['cancel'], KeyX: ['cancel'],
    }),
    padButtons: Object.freeze({ ...DIR_PAD, 0: ['confirm'], 1: ['cancel'], 9: ['pause'] }),
  }),
  /** Top-down: 8-way movement, a primary and a secondary action, interact. */
  topdown: Object.freeze({
    actions: Object.freeze([...BASE_ACTIONS, 'primary', 'secondary', 'interact']),
    keys: Object.freeze({
      ...DIR_KEYS,
      Space: ['primary', 'confirm'], KeyZ: ['primary', 'confirm'], KeyJ: ['primary'],
      KeyX: ['secondary', 'cancel'], KeyK: ['secondary'], ShiftLeft: ['secondary'],
      KeyE: ['interact'], Enter: ['confirm', 'interact'], NumpadEnter: ['confirm', 'interact'],
      Escape: ['pause', 'cancel'], Backspace: ['cancel'],
    }),
    padButtons: Object.freeze({ ...DIR_PAD, 0: ['primary', 'confirm'], 1: ['cancel'], 2: ['secondary'], 3: ['interact'], 9: ['pause'] }),
  }),
});

/** Default preset when nothing is passed. */
export const ACTIONS = INPUT_PRESETS.platformer.actions;
export const DEFAULT_KEYS = INPUT_PRESETS.platformer.keys;
export const DEFAULT_PAD_BUTTONS = INPUT_PRESETS.platformer.padButtons;

/** Stick deflection needed before it counts as a direction. Vertical is stiffer so running never triggers up/down. */
export const STICK_DEADZONE_X = 0.35;
export const STICK_DEADZONE_Y = 0.55;

const STEPS_PER_SECOND = 60;
const NEVER = 1e9;

/**
 * @typedef {Object} InputSource   anything with DOM-style listeners (window, a canvas, a test stub)
 * @property {(type: string, fn: (e: any) => void, opts?: any) => void} addEventListener
 * @property {(type: string, fn: (e: any) => void, opts?: any) => void} removeEventListener
 *
 * @typedef {Object} InputOptions
 * @property {InputSource | null} [source]          event target; default window if present; null = none
 * @property {() => ArrayLike<any>} [getGamepads]   default navigator.getGamepads
 * @property {'platformer' | 'menu' | 'topdown' | InputPreset} [preset]   default 'platformer'
 * @property {readonly string[]} [actions]          replace the preset's action list
 * @property {Readonly<Record<string, readonly string[]>>} [keys]        replace the keyboard map
 * @property {Readonly<Record<number, readonly string[]>>} [padButtons]  replace the gamepad map
 * @property {Readonly<Record<string, readonly string[]>>} [extraKeys]   merged over the keyboard map
 * @property {readonly string[]} [extraActions]     additional action names (appended)
 * @property {number} [deadzoneX]                   stick dead zones (defaults 0.35 / 0.55)
 * @property {number} [deadzoneY]
 *
 * @typedef {Object} InputScript
 * @property {(action: string) => void} hold           hold an action until released
 * @property {(action: string) => void} release
 * @property {(action: string, frames?: number) => void} tap   hold for N fixed steps (default 1), then release
 * @property {() => void} releaseAll
 * @property {(flag?: boolean) => void} record         start/stop logging the per-step action mask
 * @property {number[]} recording                      masks logged while recording
 * @property {(masks: ArrayLike<number>, loop?: boolean) => void} play   replay a recording (replaces all other input)
 * @property {boolean} playing
 * @property {(steps: TimelineStep[]) => void} timeline   scripted input at given ticks (see the header)
 * @property {boolean} timelineDone                       true when no timeline step is left
 * @property {(x: number, y: number) => void} pointerTo   scripted pointer position (view px); overrides the device
 * @property {(down: boolean) => void} pointerButton      scripted button 0 (call pointerTo first)
 * @property {(x: number, y: number, ticks?: number) => void} click   move, press for `ticks` updates (default 2), release
 * @property {(x: number | null, y?: number) => void} stick   scripted analog stick (-1..1); null = back to the pads
 * @property {() => void} pointerOff                      give the pointer back to the device
 *
 * @typedef {Object} TimelineStep   one entry of input.script.timeline (give `at` ticks or `t` seconds)
 * @property {number} [at]          ticks after timeline() was called (0 = the next update)
 * @property {number} [t]           seconds after timeline() was called (rounded to ticks)
 * @property {string | string[]} [hold]
 * @property {string | string[]} [release]
 * @property {string | string[]} [tap]
 * @property {number} [ticks]       tap / click length in updates
 * @property {[number, number] | null} [pointer]  move the scripted pointer; null = give it back to the device
 * @property {boolean} [down]       scripted pointer button state
 * @property {[number, number]} [click]
 * @property {[number, number] | null} [stick]
 * @property {number} [glide]       ticks the pointer, click or stick of this step takes to get there (default 0: at once)
 * @property {string} [ease]        how the glide runs: a name of `ease` in core/math.js (default 'linear')
 *
 * @typedef {Object} Pointer
 * @property {number} x        view px (float), -1 before the first event
 * @property {number} y
 * @property {boolean} down    button 0 held this tick
 * @property {boolean} pressed went down this tick
 * @property {boolean} released went up this tick
 * @property {boolean} moved   position changed this tick
 * @property {boolean} inside  over the view (false after leaving the canvas)
 * @property {number} wheel    wheel deltaY summed over the tick
 * @property {'mouse' | 'pen' | 'touch' | 'script'} type
 * @property {(el: InputSource, map: (clientX: number, clientY: number) => { x: number, y: number }) => void} attach
 * @property {() => void} detach
 * @property {(x: number, y: number, buttons: number) => void} feed   raw device state in view px (tests, custom devices)
 *
 * @typedef {Object} Input
 * @property {readonly string[]} actions
 * @property {() => void} update                       sample devices; call once per fixed step
 * @property {(action: string) => boolean} down        held this step
 * @property {(action: string) => boolean} pressed     went down this step
 * @property {(action: string) => boolean} released    went up this step
 * @property {(action: string, seconds: number) => boolean} buffered
 *           pressed within the last `seconds` (this step counts) and not yet consumed
 * @property {(action: string) => void} consume        use up a buffered press
 * @property {(action: string) => boolean} has       true if the action exists in this map
 * @property {() => number} axisX                      -1 / 0 / +1 from left/right (opposites cancel)
 * @property {() => number} axisY                      -1 (up) / 0 / +1 (down)
 * @property {() => boolean} any                       any action pressed this step
 * @property {number} stickX                           analog left stick after dead zone, -1..1
 * @property {number} stickY
 * @property {number} mask                             bitmask of actions held this step (bit i = actions[i])
 * @property {number} frame                            number of update() calls
 * @property {'keyboard' | 'gamepad' | 'script'} lastDevice   for button glyphs
 * @property {boolean} suspended                       when true devices read as released (cutscenes, menus)
 * @property {InputScript} script
 * @property {Pointer} pointer                         mouse / pen / touch, sampled in update()
 * @property {(source: InputSource) => void} attach
 * @property {() => void} detach
 * @property {(code: string, isDown: boolean) => boolean} handleKey   feed a raw key; returns true if it is a game key
 * @property {() => void} reset                        release everything, clear buffers
 */

const OPTIONS = takes('createInput', 'source getGamepads preset actions keys padButtons extraKeys extraActions deadzoneX deadzoneY');

/**
 * @param {InputOptions} [opts]
 * @returns {Input}
 */
export function createInput(opts = {}) {
  OPTIONS(opts);
  const preset = typeof opts.preset === 'object' ? opts.preset
    : INPUT_PRESETS[/** @type {'platformer'|'menu'|'topdown'} */ (opts.preset ?? 'platformer')];
  if (!preset) throw new Error(`createInput: unknown preset ${String(opts.preset)}`);
  const baseActions = opts.actions ?? preset.actions;
  const actions = opts.extraActions ? [...baseActions, ...opts.extraActions.filter((a) => !baseActions.includes(a))] : baseActions;
  const N = actions.length;
  if (N > 31) throw new Error('createInput: at most 31 actions (they are bits of an int mask)');
  const DZX = opts.deadzoneX ?? STICK_DEADZONE_X, DZY = opts.deadzoneY ?? STICK_DEADZONE_Y;
  /** @type {Record<string, number>} */
  const index = Object.create(null);
  for (let i = 0; i < N; i++) index[actions[i]] = i;

  /** @param {readonly string[]} list */
  const maskOf = (list) => {
    let m = 0;
    for (const a of list) if (index[a] !== undefined) m |= 1 << index[a];
    return m;
  };

  /** @type {Map<string, number>} code → action mask */
  const keyMask = new Map();
  for (const [code, list] of Object.entries({ ...(opts.keys ?? preset.keys), ...(opts.extraKeys ?? {}) })) keyMask.set(code, maskOf(list));
  /** @type {Array<[number, number]>} [button index, action mask] */
  const padMasks = [];
  for (const [btn, list] of Object.entries(opts.padButtons ?? preset.padButtons)) padMasks.push([Number(btn), maskOf(list)]);
  /** @param {string} a */
  const bitOf = (a) => (index[a] === undefined ? 0 : 1 << index[a]);
  const B_LEFT = bitOf('left'), B_RIGHT = bitOf('right'), B_UP = bitOf('up'), B_DOWN = bitOf('down');

  const g = /** @type {any} */ (globalThis);
  const getGamepads = opts.getGamepads
    ?? (g.navigator && typeof g.navigator.getGamepads === 'function' ? () => g.navigator.getGamepads() : null);

  /** @type {Set<string>} codes currently held */
  const heldCodes = new Set();
  const holdCount = new Int16Array(N);   // how many held keys map to each action
  let latch = 0;                         // actions that went down since the last update (survive a quick tap)
  let scriptHeld = 0;
  const tapLeft = new Int32Array(N);
  let cur = 0, prev = 0;
  const age = new Float64Array(N).fill(NEVER);   // fixed steps since the last press
  /** @type {ArrayLike<number> | null} */
  let playback = null;
  let playPos = 0, playLoop = false;
  let recording = false;
  /** @type {InputSource | null} */
  let source = null;

  // ---- pointer: device state latched by DOM events, scripted override, previous tick
  let pdX = -1, pdY = -1, pdButtons = 0, pdLatchDown = false, pdWheel = 0, pdInside = false;
  /** @type {'mouse' | 'pen' | 'touch'} */
  let pdType = 'mouse';
  let psActive = false, psX = 0, psY = 0, psDown = false, clickLeft = 0;
  let pPrevDown = false;
  /** @type {InputSource | null} */
  let pSource = null;
  /** @type {((cx: number, cy: number) => { x: number, y: number }) | null} */
  let pMap = null;
  // ---- scripted analog stick
  let stickActive = false, stickSX = 0, stickSY = 0;
  // ---- timeline
  /** @type {TimelineStep[]} */
  let tl = [];
  let tlPos = 0, tlStart = 0;
  // ---- glides: k of n ticks gone from (x0, y0) to (x1, y1), now at (x, y); n 0 = none. `press`: ticks to click for on arrival
  const still = () => ({ k: 0, n: 0, x0: 0, y0: 0, x1: 0, y1: 0, x: 0, y: 0, press: 0, ease: EASES.linear });
  const pointerGlide = still(), stickGlide = still();

  /** @param {any} e */
  const pMove = (e) => {
    if (!pMap) return;
    const p = pMap(e.clientX, e.clientY);
    pdX = p.x; pdY = p.y; pdInside = true;
    if (e.pointerType === 'pen' || e.pointerType === 'touch') pdType = e.pointerType; else pdType = 'mouse';
  };
  /** @param {any} e */
  const pDown = (e) => {
    pMove(e);
    if (e.button === 0 || e.button === undefined) { pdButtons |= 1; pdLatchDown = true; }
    if (e.target && typeof e.target.setPointerCapture === 'function' && e.pointerId !== undefined) {
      try { e.target.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
    }
  };
  /** @param {any} e */
  const pUp = (e) => { pMove(e); if (e.button === 0 || e.button === undefined) pdButtons &= ~1; };
  const pLeave = () => { if (!(pdButtons & 1)) pdInside = false; };
  const pCancel = () => { pdButtons = 0; pdInside = false; };
  /** @param {any} e */
  const pWheel = (e) => { pdWheel += Number(e.deltaY) || 0; };
  const P_EVENTS = /** @type {const} */ ([['pointermove', pMove], ['pointerdown', pDown], ['pointerup', pUp],
    ['pointerleave', pLeave], ['pointercancel', pCancel], ['wheel', pWheel]]);

  function samplePointer() {
    const P = input.pointer;
    let x, y, down;
    if (psActive) {
      x = psX; y = psY;
      if (clickLeft > 0) { down = true; clickLeft--; } else down = psDown;
      P.inside = true; P.type = 'script'; P.wheel = 0;
    } else {
      x = pdX; y = pdY;
      down = !input.suspended && ((pdButtons & 1) !== 0 || pdLatchDown);
      P.inside = pdInside; P.type = pdType; P.wheel = pdWheel;
    }
    pdLatchDown = false; pdWheel = 0;
    P.moved = x !== P.x || y !== P.y;
    P.x = x; P.y = y;
    P.pressed = down && !pPrevDown;
    P.released = !down && pPrevDown;
    P.down = down;
    pPrevDown = down;
  }

  /** @param {string | string[] | undefined} a @param {(name: string) => void} fn */
  const each = (a, fn) => { if (a === undefined) return; if (typeof a === 'string') fn(a); else for (let i = 0; i < a.length; i++) fn(a[i]); };
  /** @param {TimelineStep} s */
  const stepTick = (s) => (s.at !== undefined ? Math.max(0, Math.round(s.at)) : Math.max(0, Math.round((s.t ?? 0) * STEPS_PER_SECOND)));

  /** @param {typeof pointerGlide} g @param {number} x0 @param {number} y0 @param {number[]} to @param {TimelineStep} s */
  function startGlide(g, x0, y0, to, s) {
    g.k = 0; g.n = Math.max(1, Math.round(/** @type {number} */ (s.glide)));
    g.x0 = x0; g.y0 = y0; g.x1 = +to[0]; g.y1 = +to[1];
    g.press = 0; g.ease = EASES[s.ease ?? 'linear'];
  }
  /** One tick further. @param {typeof pointerGlide} g @returns {boolean} false = nothing is under way */
  function moveGlide(g) {
    if (g.k >= g.n) return false;
    const u = ++g.k / g.n, e = g.ease(u);
    g.x = u < 1 ? g.x0 + (g.x1 - g.x0) * e : g.x1;
    g.y = u < 1 ? g.y0 + (g.y1 - g.y0) * e : g.y1;
    return true;
  }
  /** The scripted pointer sets out from where it is, or the device's; from `to` itself when neither was seen. @param {number[]} to @param {TimelineStep} s */
  function glidePointer(to, s) {
    if (!psActive) {
      const seen = pdX !== -1 || pdY !== -1;
      psActive = true; psX = seen ? pdX : +to[0]; psY = seen ? pdY : +to[1];
    }
    startGlide(pointerGlide, psX, psY, to, s);
  }
  function runGlides() {
    if (moveGlide(pointerGlide)) {
      psX = pointerGlide.x; psY = pointerGlide.y;
      if (pointerGlide.press && pointerGlide.k === pointerGlide.n) clickLeft = pointerGlide.press;
    }
    if (moveGlide(stickGlide)) setStick(stickGlide.x, stickGlide.y);
  }
  /** @param {number} x @param {number} y */
  function setStick(x, y) { stickActive = true; stickSX = Math.max(-1, Math.min(1, +x || 0)); stickSY = Math.max(-1, Math.min(1, +y || 0)); }

  /** @param {TimelineStep} s */
  function applyStep(s) {
    each(s.release, (a) => input.script.release(a));
    each(s.hold, (a) => input.script.hold(a));
    each(s.tap, (a) => input.script.tap(a, s.ticks ?? 1));
    if (s.pointer === null) { psActive = false; pointerGlide.n = 0; }
    else if (s.pointer && s.glide) glidePointer(s.pointer, s);
    else if (s.pointer) input.script.pointerTo(s.pointer[0], s.pointer[1]);
    if (s.down !== undefined) input.script.pointerButton(!!s.down);
    if (s.click && s.glide) { glidePointer(s.click, s); psDown = false; clickLeft = 0; pointerGlide.press = Math.max(1, (s.ticks ?? 2) | 0); }
    else if (s.click) input.script.click(s.click[0], s.click[1], s.ticks ?? 2);
    if (s.stick === null) input.script.stick(null);
    else if (s.stick && s.glide) startGlide(stickGlide, stickActive ? stickSX : 0, stickActive ? stickSY : 0, s.stick, s);
    else if (s.stick) input.script.stick(s.stick[0], s.stick[1]);
  }

  function runTimeline() {
    if (input.script.timelineDone) return;
    const k = input.frame - tlStart;
    while (tlPos < tl.length && stepTick(tl[tlPos]) <= k) applyStep(tl[tlPos++]);
    input.script.timelineDone = tlPos >= tl.length && pointerGlide.k >= pointerGlide.n && stickGlide.k >= stickGlide.n;
  }

  /** @param {any} e */
  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;        // leave browser shortcuts alone
    if (input.handleKey(e.code, true) && e.preventDefault) e.preventDefault();
  };
  /** @param {any} e */
  const onKeyUp = (e) => { input.handleKey(e.code, false); };
  const onBlur = () => {
    heldCodes.clear();
    holdCount.fill(0);
    latch = 0;
  };

  function pollGamepads() {
    if (!getGamepads) return 0;
    let m = 0, sx = 0, sy = 0;
    const pads = getGamepads();
    if (!pads) return 0;
    for (let p = 0; p < pads.length; p++) {
      const pad = pads[p];
      if (!pad || pad.connected === false) continue;
      const buttons = pad.buttons;
      for (let i = 0; i < padMasks.length; i++) {
        const b = buttons[padMasks[i][0]];
        if (b && (b.pressed || b.value > 0.5)) m |= padMasks[i][1];
      }
      const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
      if (Math.abs(ax) > Math.abs(sx)) sx = ax;
      if (Math.abs(ay) > Math.abs(sy)) sy = ay;
    }
    // radial-ish dead zone, rescaled so the output still spans 0..1
    input.stickX = Math.abs(sx) < DZX ? 0 : Math.sign(sx) * (Math.abs(sx) - DZX) / (1 - DZX);
    input.stickY = Math.abs(sy) < DZY ? 0 : Math.sign(sy) * (Math.abs(sy) - DZY) / (1 - DZY);
    if (sx <= -DZX) m |= B_LEFT;
    if (sx >= DZX) m |= B_RIGHT;
    if (sy <= -DZY) m |= B_UP;
    if (sy >= DZY) m |= B_DOWN;
    return m;
  }

  /** @param {string} action */
  const bit = (action) => {
    const i = index[action];
    return i === undefined ? 0 : 1 << i;
  };

  /** @type {Input} */
  const input = {
    actions,
    stickX: 0,
    stickY: 0,
    mask: 0,
    frame: 0,
    lastDevice: 'keyboard',
    suspended: false,

    update() {
      runGlides();
      runTimeline();
      prev = cur;
      let next = 0;
      if (playback) {
        next = playback[playPos++] | 0;
        if (playPos >= playback.length) {
          if (playLoop) playPos = 0;
          else { playback = null; input.script.playing = false; }
        }
      } else {
        let dev = 0;
        if (!input.suspended) {
          let keys = latch;
          for (let i = 0; i < N; i++) if (holdCount[i] > 0) keys |= 1 << i;
          let pad = pollGamepads();
          // scripted stick: replaces the pads' analog values and their direction bits (keys still count)
          if (stickActive) pad &= ~(B_LEFT | B_RIGHT | B_UP | B_DOWN);
          if (pad & ~prev) input.lastDevice = 'gamepad';
          else if (keys & ~prev) input.lastDevice = 'keyboard';
          dev = keys | pad;
        }
        let scr = scriptHeld;
        for (let i = 0; i < N; i++) {
          if (tapLeft[i] > 0) { scr |= 1 << i; tapLeft[i]--; }
        }
        if (stickActive) {
          input.stickX = stickSX; input.stickY = stickSY;
          if (stickSX <= -DZX) scr |= B_LEFT;
          if (stickSX >= DZX) scr |= B_RIGHT;
          if (stickSY <= -DZY) scr |= B_UP;
          if (stickSY >= DZY) scr |= B_DOWN;
        }
        if (scr & ~prev) input.lastDevice = 'script';
        next = dev | scr;
      }
      latch = 0;
      cur = next;
      input.mask = cur;
      const went = cur & ~prev;
      for (let i = 0; i < N; i++) {
        if (went & (1 << i)) age[i] = 0;
        else if (age[i] < NEVER) age[i]++;
      }
      if (recording) input.script.recording.push(cur);
      samplePointer();
      input.frame++;
    },

    down(action) { return (cur & bit(action)) !== 0; },
    pressed(action) { return (cur & ~prev & bit(action)) !== 0; },
    released(action) { return (~cur & prev & bit(action)) !== 0; },

    buffered(action, seconds) {
      const i = index[action];
      if (i === undefined) return false;
      // A press stays usable for round(seconds * 60) steps including the step it happened on.
      return age[i] < seconds * STEPS_PER_SECOND - 1e-6;
    },

    consume(action) {
      const i = index[action];
      if (i !== undefined) age[i] = NEVER;
    },

    has(action) { return index[action] !== undefined; },
    axisX() { return ((cur & B_RIGHT) ? 1 : 0) - ((cur & B_LEFT) ? 1 : 0); },
    axisY() { return ((cur & B_DOWN) ? 1 : 0) - ((cur & B_UP) ? 1 : 0); },
    any() { return (cur & ~prev) !== 0; },

    script: {
      recording: [],
      playing: false,
      hold(action) { scriptHeld |= bit(action); },
      release(action) {
        scriptHeld &= ~bit(action);
        const i = index[action];
        if (i !== undefined) tapLeft[i] = 0;
      },
      tap(action, frames = 1) {
        const i = index[action];
        if (i !== undefined) tapLeft[i] = Math.max(1, frames | 0);
      },
      releaseAll() { scriptHeld = 0; tapLeft.fill(0); psDown = false; clickLeft = 0; pointerGlide.press = 0; },
      record(flag = true) {
        recording = flag;
        if (flag) input.script.recording = [];
      },
      play(masks, loop = false) {
        playback = masks.length ? masks : null;
        playPos = 0;
        playLoop = loop;
        input.script.playing = !!playback;
      },
      timelineDone: true,
      timeline(steps) {
        const list = Array.from(steps || []);
        for (const s of list) {
          for (const k of ['hold', 'release', 'tap']) {
            each(/** @type {any} */ (s)[k], (a) => { if (index[a] === undefined) throw new Error(`input timeline: unknown action "${a}" (have: ${actions.join(' ')})`); });
          }
          if (s.glide && !s.pointer && !s.click && !s.stick) throw new Error('input timeline: a glide needs a pointer, click or stick in the same step (where to)');
          if (s.ease !== undefined && !EASES[s.ease]) throw new Error(`input timeline: unknown ease "${s.ease}" (have: ${Object.keys(EASES).join(' ')})`);
        }
        // stable sort by tick: steps at the same tick apply in the order given
        tl = list.map((s, i) => ({ s, i, k: stepTick(s) })).sort((a, b) => a.k - b.k || a.i - b.i).map((e) => e.s);
        tlPos = 0; tlStart = input.frame; pointerGlide.n = stickGlide.n = 0;
        input.script.timelineDone = tl.length === 0;
      },
      pointerTo(x, y) { psActive = true; psX = +x; psY = +y; pointerGlide.n = 0; },
      pointerButton(down) { psActive = true; psDown = !!down; if (!down) clickLeft = 0; },
      click(x, y, ticks = 2) { psActive = true; psX = +x; psY = +y; psDown = false; clickLeft = Math.max(1, ticks | 0); pointerGlide.n = 0; },
      stick(x, y = 0) {
        stickGlide.n = 0;
        if (x === null) { stickActive = false; input.stickX = 0; input.stickY = 0; } else setStick(x, y);
      },
      pointerOff() { psActive = false; psDown = false; clickLeft = 0; pointerGlide.n = 0; },
    },

    pointer: {
      x: -1, y: -1, down: false, pressed: false, released: false, moved: false, inside: false, wheel: 0, type: 'mouse',
      attach(el, map) {
        input.pointer.detach();
        pSource = el; pMap = map;
        for (const [ev, fn] of P_EVENTS) el.addEventListener(ev, fn, ev === 'wheel' ? { passive: true } : undefined);
      },
      detach() {
        if (!pSource) return;
        for (const [ev, fn] of P_EVENTS) pSource.removeEventListener(ev, fn);
        pSource = null; pMap = null;
      },
      feed(x, y, buttons) {
        if (buttons & 1 && !(pdButtons & 1)) pdLatchDown = true;
        pdX = x; pdY = y; pdButtons = buttons | 0; pdInside = true;
      },
    },

    attach(src) {
      input.detach();
      source = src;
      src.addEventListener('keydown', onKeyDown);
      src.addEventListener('keyup', onKeyUp);
      src.addEventListener('blur', onBlur);
    },

    detach() {
      if (!source) return;
      source.removeEventListener('keydown', onKeyDown);
      source.removeEventListener('keyup', onKeyUp);
      source.removeEventListener('blur', onBlur);
      source = null;
    },

    handleKey(code, isDown) {
      const m = keyMask.get(code);
      if (m === undefined) return false;
      if (isDown) {
        if (!heldCodes.has(code)) {        // ignore auto-repeat
          heldCodes.add(code);
          for (let i = 0; i < N; i++) if (m & (1 << i)) holdCount[i]++;
          latch |= m;
        }
      } else if (heldCodes.delete(code)) {
        for (let i = 0; i < N; i++) if ((m & (1 << i)) && holdCount[i] > 0) holdCount[i]--;
      }
      return true;
    },

    reset() {
      onBlur();
      scriptHeld = 0;
      tapLeft.fill(0);
      tl = []; tlPos = 0; input.script.timelineDone = true; pointerGlide.n = stickGlide.n = 0;
      psActive = false; psDown = false; clickLeft = 0; stickActive = false;
      pdButtons = 0; pdLatchDown = false; pdWheel = 0; pPrevDown = false;
      input.pointer.down = input.pointer.pressed = input.pointer.released = false;
      cur = prev = 0;
      input.mask = 0;
      age.fill(NEVER);
      playback = null;
      input.script.playing = false;
    },
  };

  const auto = opts.source !== undefined ? opts.source : (typeof g.window !== 'undefined' ? g.window : null);
  if (auto) input.attach(auto);
  return input;
}

/**
 * An input object an AUTOPILOT (or any code) drives directly: it has the same down / pressed / released / buffered /
 * consume / axisX / axisY methods as createInput, so it plugs into createPlatformer's update (the PlatformerInput
 * shape) or any code that reads an input. Decide what to hold each tick, then call update() ONCE, then hand it on:
 *
 *   const pilot = createVirtualInput(['left', 'right', 'up', 'down', 'jump']);
 *   // each fixed tick, in scene.update:
 *   pilot.set('right', true);
 *   pilot.set('jump', wallAhead || gapAhead);      // a new press when it goes from false to true
 *   pilot.update();                                // samples like input.update(): pressed / buffered follow
 *   hero.update(dt, app.param('demo', false) ? pilot : app.input);
 *
 * It is deterministic (no clock: one update() = one tick) and allocation-free. Unknown action names throw.
 * @param {readonly string[]} actions  action names (≤ 31)
 */
export function createVirtualInput(actions) {
  if (actions.length > 31) throw new Error('createVirtualInput: at most 31 actions');
  /** @type {Record<string, number>} */
  const index = {};
  actions.forEach((a, i) => { index[a] = i; });
  const N = actions.length, NEVER = 1 << 30;
  const age = new Int32Array(N).fill(NEVER);
  let want = 0, cur = 0, prev = 0;
  /** @param {string} a */
  const bit = (a) => {
    const i = index[a];
    if (i === undefined) throw new Error(`virtual input: unknown action "${a}" (have: ${actions.join(' ')})`);
    return 1 << i;
  };
  const vi = {
    actions,
    /** ticks sampled so far */
    frame: 0,
    /** Hold (true) or release (false) an action from the next update() on. @param {string} a @param {boolean} on */
    set(a, on) { if (on) want |= bit(a); else want &= ~bit(a); return vi; },
    /** @param {string} a */ hold(a) { want |= bit(a); return vi; },
    /** @param {string} a */ release(a) { want &= ~bit(a); return vi; },
    /** Release everything. */ releaseAll() { want = 0; return vi; },
    /** Sample the held set: call once per tick, after set() and before the code that reads it. */
    update() {
      prev = cur; cur = want;
      const went = cur & ~prev;
      for (let i = 0; i < N; i++) {
        if (went & (1 << i)) age[i] = 0;
        else if (age[i] < NEVER) age[i]++;
      }
      vi.frame++;
    },
    /** @param {string} a */ down(a) { return (cur & bit(a)) !== 0; },
    /** @param {string} a */ pressed(a) { return (cur & ~prev & bit(a)) !== 0; },
    /** @param {string} a */ released(a) { return (~cur & prev & bit(a)) !== 0; },
    /** A press stays usable for round(seconds · 60) ticks, as in createInput. @param {string} a @param {number} seconds */
    buffered(a, seconds) { const i = index[a]; return i !== undefined && age[i] < seconds * 60 - 1e-6; },
    /** @param {string} a */ consume(a) { const i = index[a]; if (i !== undefined) age[i] = NEVER; },
    /** @param {string} a */ has(a) { return index[a] !== undefined; },
    axisX() { return (index.right !== undefined && (cur & (1 << index.right)) ? 1 : 0) - (index.left !== undefined && (cur & (1 << index.left)) ? 1 : 0); },
    axisY() { return (index.down !== undefined && (cur & (1 << index.down)) ? 1 : 0) - (index.up !== undefined && (cur & (1 << index.up)) ? 1 : 0); },
    /** Back to nothing held, no presses remembered. */
    reset() { want = cur = prev = 0; age.fill(NEVER); vi.frame = 0; },
  };
  return vi;
}
