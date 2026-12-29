// @ts-check
// marks/falling — a way of marks.js: SHEETS OF MARKS AT DEPTHS that fall, rise or blow across the whole view and land: rain, a storm, snow, leaves, petals,
// ash, blown sand, sparks off a fire far away. A mark falls along a line of its own on its sheet, which wraps round the view at the sheet's parallax.
//
//   life.add(createMarks({ go: falling({ density: 1.4 }), row: SNOW, colors: FLAKES }));                    // rows/marks.js
//   createMarks({ go: falling({ speed: [280, 330], angle: 98, len: [7, 10], splash: 'crown' }), look: 'streak', colors: COLD, ground: walls, level: lamp })
//
// falling({ … }), px, px/s
//   count 100 drops over 640 x 360 at density 1 · density 1 · speed [18, 34] · angle 90: the way they go, degrees: 90 down, 0 right, -90 up · sway 0 px,
//   rate 0 rad/s of it · size [2, 2] · len [px, px] of a streak · wind 40: px/s it is carried at full wind
//   waves     .6: the share of them that falls only while a shower passes over: it swells and thins out, the mean stays (0 with sheets of your own)
//   sheets    [near, far]: how much larger, faster the few before the play plane are, how much smaller the veil behind it ([1.6, .62]); or your own, nearest
//             first: { parallax 1, share (of count) or count, z, by, look, len, speed, sway, angle, wind, size, colors, alpha, blend, gain, ramp, lit, gust:
//             true: only where a gust blows, lands: false: falls through, zones: false }
//   splash    what a landing leaves: false · true: a burst of the pool of createLife({ particles }) in a game ('splash' of its types, or a few drops; a type
//             { burst, … }: that one), a drawn crown in a loop · 'crown' | 'ring' | 'froth' (clots thrown aside) | 'rest' (it lies there a while) · { mark: one of these or (fx, s) => {}
//             with s { x, y, age, i, lean, color }, size 0 | 1 | 2 or [far, near], colors [tips, body, trough] or a list of such lists, one per stage,
//             share (of them that show; else thinned to about 20 at once), rest 1.4 s, take (of them the ground stops) } · several, one picked for each
//   floors    seen from above: [{ box: [x, y, w, h], splash, and what splash takes }]: each lands on a row of its own; the first box that holds it counts
//   water     a liquid seen from the side (medium/cut.js): told touch(x, y, v), and by its px where it lands · actors true: drops stop on bodies (games)
//   zones     [{ box: [x, y, w, h], colors, dim, alpha }], world px: other tones or a thinner fall in there; a streak is cut at their edges
//
// WHAT IT TAKES OF createMarks: colors (the tints, one a mark) · look 'rect' | 'streak' (along its way) | 'tumble' (its sides swap as it turns) | rows of a
// sprite, or several, its poses as it turns: [['.a', 'ab'], ['aa', '.b']], a = its tint, b = the next one | (fx, m) => {}, m { x, y, i, turn 0..1, sway -1..1,
// gust 0..1, slope, len, color, alpha, level } · ground: what it lands on (the collider of the life) · push: a field its marks are moved by · level, glow:
// what lights it, in the play sheet · style · air: what a beam finds in it (a row of gfx/air.js), as a row of rows/marks.js has it.
//
// In games and loops alike the wind carries the sheets, its fronts and lee push and still each drop, nothing falls under a roof, and what lands is in
// kit.touches (which sheet's: touchedBy). LOOPS close at any speed and drift; a pan (createLife({ pan })) passes through the land. kit.setLevel(k): how
// much falls, 0..1 · kit.refresh(): test the roofs anew. No allocation in update / draw.

import { takes } from '../core/options.js';
import { hash2, makeRng } from '../core/rng.js';
import { REF_AREA, scaleTable } from '../core/scale.js';
import { lightness } from '../core/math.js';
import { createTouches, groundOf } from '../core/plugs.js';
import { AIR_KINDS } from '../gfx/air.js';
import { FX_LINE_STRIDE, FX_POINT_STRIDE } from '../gfx/passes/fx.js';
import { burstType } from '../particles.js';
import { instSeed, CT, CDT, CCAMX, CCAMY, CLOOP, DSTRIDE, D_BODY } from '../live/core.js';
import { CROWN_STAGES, DEG, FX_OFF, HELD, LAND, LIT, TAU, drawRest, drawSplash, inLight, isDrawn, landingOf, runsOf, steadyOf } from './shared.js';

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx @typedef {import('../live/core.js').Collider} Collider */

const OPTIONS = takes('falling', 'count density speed angle sway rate size len wind waves sheets splash floors water actors zones');
/** the lengths of a row, which follow the frame, and those that stay whole px */
const each = (/** @type {string} */ names) => names.split(' ').flatMap((k) => [k, `sheets.${k}`]), LENGTHS = each('speed sway wind'), WHOLE = [...each('len size'), 'floors.box', 'zones.box'];
const isList = (/** @type {any} */ v) => Array.isArray(v) && typeof v[0] === 'object';
/** the depths of a kind that names no sheets: a few near the eye, the field, a fine veil far off; near and far `deep` times its size, speed, sway @param {number[]} deep */
const depths = (deep) => [{ parallax: 1.25, share: 0.06, by: deep[0] }, { parallax: 1, share: 0.5 }, { parallax: 0.5, share: 0.9, by: deep[1] }];
/** s between two showers over one place, and between the smaller ones on top of them; the views one of each is wide */
const SHOWER = [7, 4.3], WIDTH = [1.3, 0.55];
const PN = 128, PBUF = new Float32Array(PN * FX_POINT_STRIDE), LBUF = new Float32Array(PN * FX_LINE_STRIDE);
/** ticks without a drop on any body after which the next one counts as a new reaction */
const BODY_HOLD = 180;
/** the most loops a slow drop takes to come round to where it began, and the falls a drop of a game goes through (a power of two) */
const CLOSE = 12, FALLS = 16;

// A drop is a line on its sheet: along its MAIN axis (y, or x for a kind that blows sideways) it stands at M + R tau, tau the loops
// (a game: the seconds) gone; every SPAN px of that is a fall of its own, which crosses at a place of its own (XF), leaning.
// Per drop, doubles: M, R, lean (cross px per main px), sway rate per tau, its phase, its px, px/s, the gust it needs to show;
// ints: its first fall, how many it has, its family's first drop, the family's size and end, tone, len.
const AS = 8, A_M = 0, A_R = 1, A_LEAN = 2, A_SW = 3, A_SP = 4, A_AMP = 5, A_V = 6, A_TH = 7;
const BS = 7, B_F = 0, B_NF = 1, B_FS = 2, B_Q = 3, B_END = 4, B_TONE = 5, B_LEN = 6;
// What has happened to a drop on this fall and the one before (a lane each). Ints: the fall, its image, steps followed, what it met
// (0 nothing, 1 a solid, 2 water, 3 a body, 4 cover, 5 ... a ground box); floats: px off its line before and after the last step, their
// slope, where it landed.
const LS = 4, L_C = 0, L_I = 1, L_J = 2, L_HIT = 3, DS = 5, D_0 = 0, D_1 = 1, D_SL = 2, D_X = 3, D_Y = 4;
const NONE = -0x7fffffff, COVERED = 4, GROUND = 5;
const S_T = 0, S_LEVEL = 1, S_MEAN = 2, S_FULL = 3, S_HOLD = 4, S_U = 5, S_WIND = 6;
// The sheet in hand (SV) and the drop in hand (P, N). Floats cross calls in slots: as arguments they would be boxed.
// LEAD, CROSS: px the sheet passes the view by in a loop, along its main axis and across it (a pan; else 0). The view sees a drop go
// R - LEAD a loop, and that is what closes; across, each fall stands CROSS further on than the one a loop before it (P_PAN; less what
// its line leans over LEAD px).
const SV = new Float64Array(23), TAU_ = 0, LO = 1, SPAN = 2, CLO = 3, CSPAN = 4, DM = 5, DC = 6, OX = 7, OY = 8, KP = 9, GV = 10, STEP = 11, TOP = 12, FOOT = 13, FM = 14, PUSH = 15, ALPHA = 16, SX = 17, SY = 18, SA = 19, LEAD = 20, CROSS = 21, WAY = 22;
const P = new Float64Array(7), P_M = 0, P_C = 1, P_SW = 2, P_PH = 3, P_G = 4, P_U = 5, P_PAN = 6, N = new Int32Array(4), N_C = 0, N_I = 1, N_F = 2, N_ROW = 3, WO = new Float32Array(2);
const average = (/** @type {number[]} */ r) => (r[0] + r[1]) / 2;
const LOOKS = ['rect', 'streak', 'tumble'];

/** Sheets of marks that fall across the view (the header).
 * @param {{ count?: number, density?: number, speed?: number[], angle?: number, sway?: number, rate?: number, size?: number[], len?: number[], wind?: number, waves?: number,
 *   sheets?: number[] | Array<Record<string, any>>, splash?: any, floors?: Array<Record<string, any>>, water?: any, actors?: boolean, zones?: Array<Record<string, any>> }} [o] */
export const falling = (o = {}) => ({ ...o, make: fall });
fall.word = 'falling'; fall.uses = 'colors alpha look style push level glow ground air';
/** a row's numbers on this frame, and the caller's over them @param {any} row @param {any} own @param {import('../core/scale.js').Scale} S */
fall.with = (row, own, S) => {
  return { ...scaleTable(row, LENGTHS, S, WHOLE), ...own, waves: own.waves ?? (isList(own.sheets) ? 0 : row.waves ?? 0.6) };
};

/** @param {any} o its options @param {import('./shared.js').Common} q @returns {any} */
function fall(o, q) {
  OPTIONS(o);
  // the wrap margin round the view, how far above the view the cover test looks and its step: 16, 96 and 4 px at 640 x 360, following the frame
  const WS = q.S, vw = WS.w, vh = WS.h, MARGIN = WS.px(16), COVER_UP = WS.px(96), SUB = WS.px(4, 2), style = q.style, push = q.push ?? null, [pushX, pushY] = steadyOf(push, 'falling'), lit = q.lit, glow = q.glow;
  const K = /** @type {any} */ ({ count: 100, speed: [18 * WS.k, 34 * WS.k], angle: 90, sway: 0, rate: 0, size: [2, 2], wind: 40 * WS.k, ...o });
  const sized = (/** @type {any} */ s) => (s.size ? { ...s, mw: s.size[0], mh: s.size[1] } : s);
  K.mw = K.size[0]; K.mh = K.size[1];
  const list = isList(K.sheets) ? K.sheets : depths(K.sheets ?? [1.6, 0.62]);
  // (a shower thins what falls between: as many more drops, so that the mean stays the count)
  const waves = Math.max(0, Math.min(0.9, K.waves ?? 0.6)), more = 1 / (1 - waves * 0.5);
  const ramp = /** @type {number[]} */ (q.colors);
  /** what it fills the air with, for the lamps: a row of AIR_KINDS, rain with the lean of its fall @type {any} */ let AIR = q.air ?? null;
  const aNear = q.alpha ?? 0.9, area = (vw * vh) / REF_AREA, ns = list.length, water = o.water ?? null;
  const zonesOf = (/** @type {any[]} */ z) => z.map((s) => ({ x0: s.box[0], y0: s.box[1], x1: s.box[0] + s.box[2], y1: s.box[1] + s.box[3], colors: s.colors ?? null, alpha: s.alpha ?? -1, dim: s.dim ?? 1 }));
  const zones = o.zones && o.zones.length ? zonesOf(o.zones) : null;
  const S = list.map((/** @type {any} */ s0, /** @type {number} */ index) => {
    const s = sized(s0), p = s.parallax ?? 1, near = p >= 0.8, by = s.by ?? 1, sc = s.speed ? average(s.speed) / average(K.speed) : by !== 1 ? by : 0.55 + 0.45 * Math.min(1, p);
    const a = (s.angle ?? K.angle) * DEG, ca = Math.cos(a), sa = Math.sin(a), look = s.look ?? q.look ?? 'rect', art = Array.isArray(look), colors = s.colors ?? ramp;
    if (typeof look === 'string' && !LOOKS.includes(look)) throw new Error(`falling: look "${look}"? (have: ${LOOKS.join(', ')}, rows of a sprite, or (fx, m) => {})`);
    const len = look === 'streak' ? s.len ?? K.len ?? [K.mh, K.mh] : null;
    /** its px: a near one larger, a far one a px smaller */
    const px = (/** @type {number} */ n) => (s.size || by === 1 ? (s.size || near ? n : Math.max(1, n - 1)) : by > 1 ? Math.round(n * (n > 1 ? by : 1)) : Math.max(1, Math.round(n * by)));
    const z = s.z ?? (p >= 1 ? style.z ?? 0 : 0.56 + (1 - p) * 0.44);
    return {
      index, p, ca, sa, fallsY: Math.abs(sa) >= Math.abs(ca), speed: s.speed ?? [K.speed[0] * sc, K.speed[1] * sc], sway: s.sway ?? K.sway * sc, wind: s.wind ?? K.wind * sc,
      n: Math.max(1, Math.round((s.count ?? K.count * (s.share ?? 1 / ns)) * (o.density ?? 1) * area * more)),
      w: px(s.mw ?? K.mw), h: px(s.mh ?? K.mh), over: p > 1, alpha: s.alpha ?? (near ? aNear : aNear * 0.7), tumble: look === 'tumble', up: false,
      len, fn: typeof look === 'function' ? look : null, art: art ? (typeof look[0] === 'string' ? [runsOf(look)] : look.map(runsOf)) : null, colors,
      gust: !!s.gust, solid: p === 1 && (s.lands ?? !(Math.abs(sa) >= Math.abs(ca) && sa < 0)), zones: s.zones === false ? null : Array.isArray(s.zones) ? zonesOf(s.zones) : zones,
      lit: lit !== null && p === 1, top: colors.reduce((/** @type {number} */ m, /** @type {number} */ c) => (lightness(c) > lightness(m) ? c : m)), start: 0, count: 0, reach: 0, foot: 0, traced: false,
      sty: { blend: s.blend ?? style.blend ?? 'alpha', lit: !!(s.lit ?? style.lit), gain: s.gain ?? style.gain ?? 1, air: true, on: style.on ?? null, absorb: style.absorb ?? 1, z, ramp: s.ramp ?? style.ramp ?? null, thin: style.thin ?? 0, parallax: p },
    };
  });
  const play = S.findIndex((/** @type {any} */ s) => s.solid);
  // what a landing leaves: LE[0] on solids, water and bodies, LE[1 ...] on the floors
  const wants = o.splash ?? false, styles = new Map();
  const lsty = { blend: 'alpha', lit: !!style.lit, gain: 1, air: true, on: null, absorb: 1, z: 0, ramp: style.ramp ?? null, thin: 0, parallax: null };
  const landing = (/** @type {any} */ d, /** @type {any} */ box) => landingOf(d, box, { colors: ramp, sty: lsty }, styles);
  /** a floor's splash may be the record { mark, size … } that splash itself takes, or its words may stand beside the box @param {any} g */
  const floorOf = (g) => { const s = g.splash && typeof g.splash === 'object' && !Array.isArray(g.splash) ? g.splash : null; return { mark: (s ? s.mark : g.splash) ?? g.mark ?? (wants === false ? 'crown' : isDrawn(wants) && typeof wants !== 'object' ? wants : undefined), ...s, ...g }; };
  const LE = /** @type {any[]} */ ([isDrawn(wants) ? landing(wants, null) : null, ...(o.floors ?? []).map((g) => landing(floorOf(g), g.box))]);
  const loopOnly = /** @type {any} */ (LE[0] === null && wants !== false ? landing('crown', null) : null);   // (a loop has no particles: it draws the crown)
  const boxes = LE.slice(1).map((e) => e.box), longest = Math.max(0, ...LE.map((e) => (e ? e.life : 0)), loopOnly ? loopOnly.life : 0);

  // ST: the loop the drops are laid for, the level, the steady part and the strength of its wind, ticks left of the body hold, tau of the last
  // tick, the open wind now, px/s
  const stat = new Float32Array(2), ST = new Float64Array([-1, 1, NaN, NaN, 0, 0, 0]), DRIFT = new Float64Array(ns);
  let [A, B, XF, HF, LI, LD, G, CLK, wind, open] = /** @type {any[]} */ (Array(10).fill(null)), fields = /** @type {any[]} */ ([]);
  const own = q.ground === null ? null : groundOf(q.ground), TO = createTouches(64);
  /** @type {any} */ let col = own;
  let total = 0, loops = 0, viewTop = 0, burst = -1, defined = wants === false || !!LE[0], fronts = false, pan = /** @type {any} */ (null);
  const seed = instSeed(vw, vh, q.seed + 0x5e), PHASE = hash2(seed, 9, 5) * TAU;

  /** a field on its own (live/field.js) is stepped here, and once a tick, whoever else does; a kit is its life's to step */
  const steps = push !== null && !!push.update && !!push.rows && push.now?.length === 1;
  /** in a game, where the drops stay on their lines: the fields that blow from now on @param {any[]} now */
  const blowing = (now) => {
    fields = now; fronts = now.some((f) => f.gustAt); CLK = new Float64Array(now.length);
    let fm = 0; for (const f of now) if (f.mean) fm += f.mean();
    for (const q of S) { q.fm = q.kp * fm; q.pushed = q.fallsY && (now.length > 0 || q.lee); q.traced = q.pushed || q.traced; }
  };

  /** lay the drops out for this loop length, wind and pan: a loop's drops in families whose set is the same after T */
  function build(/** @type {number} */ T, /** @type {any} */ w, /** @type {any} */ over) {
    wind = w ?? null; open = w ? w.open ?? w : null; fields = w && w.fields ? w.fields : []; pan = T > 0 && over ? over : null;
    const loop = T > 0, rng = makeRng(seed), strength = open ? Math.abs(open.baseX || 0) + Math.abs(open.gust || 0) : 0, per = 1 / (strength > 0 ? strength : 30 * WS.k);
    let fm = 0, swing = 0;
    fronts = fields.some((f) => f.gustAt);
    for (const f of fields) {
      if (f.mean) fm += f.mean();
      let most = f.drift ? 0 : 32 * WS.k / per / Math.max(1, K.wind);
      if (f.drift) for (let k = 0; k < 64; k++) most = Math.max(most, Math.abs(f.drift(0, (k / 64) * (loop ? T : 8))));
      swing += most;
    }
    const base = open ? open.baseX || 0 : 0, lee = !!(wind && wind.shelter);
    if (loop && open && open.drift) {                            // the gusts' drift, one place for the whole sky, tick by tick
      const n = Math.max(1, Math.round(T * 60));
      if (!G || G.length !== n + 1) G = new Float64Array(n + 1);
      for (let k = 0; k <= n; k++) G[k] = open.drift(vw >> 1, k === n ? 0 : (k / n) * T);
    } else G = null;
    CLK = new Float64Array(fields.length);
    /** @type {number[]} */ const a = [], b = [], xs = [], hs = [];
    AIR = q.air;
    for (const q of S) {
      q.lead = pan ? q.p * (q.fallsY ? pan.dy : pan.dx) : 0; q.cross = pan ? q.p * (q.fallsY ? pan.dx : pan.dy) : 0;
      q.kp = q.wind * per; q.fm = q.kp * fm;                     // px/s a drop is carried per px/s of wind
      q.lee = lee && q.p === 1 && q.fallsY;
      q.pushed = q.fallsY && (fields.length > 0 || q.lee);
      q.traced = q.pushed || (q.solid && (!!col || !!water || boxes.length > 0 || (!loop && o.actors !== false)));
      const deep = average(q.speed) / (average(K.speed) || 1), sideX = pushX * deep, downY = pushY * deep;       // (a steady push goes with the depth, as the fall does)
      const carried = q.kp * (base + fm), way = average(q.speed) * (q.fallsY ? q.sa : q.ca) + (q.fallsY ? downY : sideX), v0 = Math.abs(way) || 1;
      q.up = way < 0;
      // (what a lamp shows of it in the air leans as it falls)
      if (q === S[0] && q.fallsY && AIR && AIR_KINDS[AIR]?.grain[2]) AIR = { ...AIR_KINDS[AIR], grain: [...AIR_KINDS[AIR].grain.slice(0, 2), Math.round((20 * (q.ca * average(q.speed) + sideX + carried)) / way) / 20] };
      // room at the sides for what gusts and lees push off its line, so no edge of the view runs empty
      q.reach = q.fallsY && q.traced ? Math.round(Math.min(vw * 0.4, q.kp * swing * 1.5 + (lee && q.p === 1 ? (Math.abs(q.ca * average(q.speed) + sideX) + q.kp * Math.abs(base)) / v0 * vh * 0.35 : 0))) : 0;
      q.tail = q.len ? Math.ceil(q.len[1] * 1.3) : 0;
      const along = (q.fallsY ? vh : vw) + MARGIN * 2 + q.tail, across = (q.fallsY ? vw : vh) + MARGIN * 2 + q.reach * 2;
      q.along = along; q.across = across;
      const n = Math.round(q.n * (along / ((q.fallsY ? vh : vw) + MARGIN * 2)) * (across / ((q.fallsY ? vw : vh) + MARGIN * 2))), i0 = a.length / AS, f0 = xs.length;
      q.start = i0; q.count = n; q.step = Math.max(2, Math.min(WS.px(24), Math.round(v0 * 0.08)));   // (0.08 s: a front takes 0.4 s to rise)
      /** @type {number[][]} */ const passes = [];
      for (let i = 0, fam = 0; i < n; fam++) {
        const sp = q.speed[0] + (q.speed[1] - q.speed[0]) * rng(), vx = q.ca * sp + sideX, vy = q.sa * sp + downY;
        let v = q.fallsY ? vy : vx + (loop ? carried : 0), c = 1, m = 1;
        if (!loop && (sideX || downY) && Math.abs(v) < 1) v = v < 0 ? -1 : 1;         // (held up by its push, it still gets out of view)
        if (loop) {
          v -= q.lead / T;                                       // as the view sees it
          // whole falls in as few loops as come close to its speed: c drops share the family's falls, a loop apart
          const s = Math.max(1e-3, (Math.abs(v) * T) / along), left = n - i;
          let best = 1e9;
          for (let j = 1; j <= Math.min(CLOSE, left); j++) {
            if (s < 1 && left - j > 0 && left - j < 3) continue;
            const r = Math.max(1, Math.round(s * j)), e = Math.abs(r / j - s) / s;
            if (e < best - 5e-3) { best = e; c = j; m = r; }
            if (best < 0.04) break;
          }
          v = ((v < 0 ? -1 : 1) * m * along) / (c * T);
        }
        const nf = loop ? m : FALLS, R = loop ? v * T : v;
        if (q.lead !== 0) v = (R + q.lead) / T || 1e-3;          // as the land does
        const M0 = rng() * along, side = q.fallsY ? vx + (loop ? carried : 0) : vy, rate = K.rate > 0 ? K.rate : 0;
        const sw = loop ? (rate > 0 ? (TAU * Math.max(1, Math.round((rate * T * c) / TAU))) / c : 0) : rate, ph = rng() * TAU, amp = q.sway * (0.5 + rng()), th = rng(), tone = (rng() * q.colors.length) | 0;
        const L = q.len ? Math.round(q.len[0] + (q.len[1] - q.len[0]) * rng()) : 0, first = xs.length;
        for (let f = 0; f < nf; f++) {
          const at = (f * along - M0) / R;                       // when that fall passes, in loops
          passes.push([loop ? at - Math.floor(at) : 0, xs.length]);
          xs.push(rng()); hs.push(rng());
        }
        for (let k = 0; k < c; k++, i++) {
          a.push(M0 + R * k, R + q.lead, side / v, sw, ph + sw * k, amp, v, 0.04 + 0.9 * th);
          b.push(first, nf, i0 + i - k, c, i - k + c, tone, L);
        }
      }
      // where each fall crosses: those that pass one after another stand far apart, so there are no holes and no clumps
      if (loop) passes.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
      for (let j = 0; j < passes.length; j++) {
        const f = passes[j][1], u = /** @type {number} */ (loop ? j * 0.6180339887 + (0.8 * (xs[f] - 0.5)) / n : ((f - f0) >> 4) * 0.5698402910 + ((f - f0) & (FALLS - 1)) * 0.7548776662 + xs[f] * 0.1);
        xs[f] = (u - Math.floor(u)) * across;
      }
    }
    total = a.length / AS; A = Float64Array.from(a); B = Int32Array.from(b); XF = Float64Array.from(xs); HF = Float32Array.from(hs);
    LI = new Int32Array(total * 2 * LS).fill(NONE); LD = new Float64Array(total * 2 * DS);
    for (const l of LE) if (l) for (const e of l.any ?? [l]) e.shown = e.share < 0 ? shareOf(e) : e.share;
    if (loopOnly) loopOnly.shown = shareOf(loopOnly);
    kit.count = total; ST[S_T] = T; ST[S_MEAN] = base; ST[S_FULL] = strength; ST[S_U] = 0; loops = 0;
  }
  /** the share of the landings that show, so that about 20 are seen at once over 640 x 360 */
  const shareOf = (/** @type {any} */ e) => {
    let rate = 0;
    for (const q of S) if (q.solid && !q.gust && q.fallsY) rate += (q.count * average(q.speed)) / q.along;
    return Math.min(1, e.fn || e.mark === 'rest' ? 1 : (20 * area) / Math.max(1e-6, rate * e.life));
  };

  /** make sheet s the one in hand, for the camera and the clock of ctx */
  const enter = (/** @type {any} */ q, /** @type {number} */ s, /** @type {LiveCtx} */ ctx) => {
    const v = ctx.v, camX = v[CCAMX], camY = v[CCAMY], px = Math.floor(camX * q.p), py = Math.floor(camY * q.p), loop = ST[S_T] > 0, up = q.up;
    const lead = q.fallsY ? py : px;
    SV[OX] = Math.floor(camX) - px; SV[OY] = Math.floor(camY) - py;
    SV[LO] = lead - MARGIN - (up ? q.tail : 0); SV[SPAN] = q.along;
    SV[CLO] = (q.fallsY ? px : py) - MARGIN - q.reach; SV[CSPAN] = q.across;
    SV[WAY] = q.fallsY ? vw : vh; SV[KP] = q.kp; SV[FM] = q.fm; SV[STEP] = q.step; SV[LEAD] = q.lead; SV[CROSS] = q.cross;
    // the row a loop follows every fall from: one of a coarse grid, so it stays put while the camera moves
    const row = (Math.floor(lead / q.along + 0.4) - 0.4) * q.along;
    SV[TOP] = Math.round(row) - MARGIN - COVER_UP; SV[FOOT] = Math.round(row + q.along) + (q.fallsY ? vh : vw) + MARGIN + COVER_UP;
    SV[TAU_] = loop ? v[CT] / ST[S_T] - Math.floor(v[CT] / ST[S_T]) : v[CT];
    P[P_U] = SV[TAU_]; gusts();
    const drift = loop ? q.kp * P[P_G] : DRIFT[s];
    SV[DM] = q.fallsY ? 0 : drift; SV[DC] = q.fallsY ? drift : 0;
    SV[GV] = q.kp * ST[S_WIND] + (loop ? 0 : q.fm);
  };
  /** px the gusts have carried the sky by P[P_U] loops, into P[P_G] (the table, straight between its ticks; in slots: a float handed to
   *  a call that is not inlined is a heap object) */
  const gusts = () => {
    if (!G) { P[P_G] = 0; return; }
    const n = G.length - 1, u = P[P_U], x = (u - Math.floor(u)) * n, i = Math.min(n - 1, Math.floor(x));
    P[P_G] = G[i] + (G[i + 1] - G[i]) * (x - i);
  };
  /** where drop i's line runs now, its fall (back 1: the one before that) and its image of it, into P and N */
  const place = (/** @type {number} */ i, /** @type {number} */ back) => {
    const a = i * AS, b = i * BS, R = A[a + A_R], seen = R - SV[LEAD], M = A[a + A_M] + R * SV[TAU_] + SV[DM], c = Math.floor((M - SV[LO]) / SV[SPAN]) - (seen < 0 ? -back : back), m = M - c * SV[SPAN];
    P[P_PAN] = SV[CROSS] === 0 && SV[LEAD] === 0 ? 0 : ((SV[CROSS] - A[a + A_LEAN] * SV[LEAD]) * (c * SV[SPAN] - A[a + A_M])) / seen;
    const nf = B[b + B_NF], id = ((c % nf) + nf) % nf, ph = SV[TAU_] * A[a + A_SW] + A[a + A_SP], sw = A[a + A_AMP] > 0 ? Math.sin(ph) : 0;
    const C = XF[B[b + B_F] + id] + A[a + A_LEAN] * m + A[a + A_AMP] * sw + SV[DC] + P[P_PAN], im = Math.floor((C - SV[CLO]) / SV[CSPAN]);
    P[P_M] = m; P[P_C] = C - im * SV[CSPAN]; P[P_SW] = sw; P[P_PH] = ph; N[N_C] = ST[S_T] > 0 ? id : c; N[N_I] = im; N[N_F] = B[b + B_F] + id;
  };
  /** the lane of drop i: at the seam each drop of a family takes the place of the next one, and what happened to it comes along */
  const laneOf = (/** @type {number} */ i) => {
    const f = B[i * BS + B_FS], q = B[i * BS + B_Q];
    return q === 1 ? i : f + ((((i - f - loops) % q) + q) % q);
  };
  /** what a drop meets at the px (x, y): 0 air, 1 a solid, 2 water */
  const touch = (/** @type {number} */ x, /** @type {number} */ y) => (water && water.contains(x, y) ? 2 : col === null ? 0 : col.solidAt(x, y) ? 1 : col.waterAt !== undefined && col.waterAt(x, y) ? 2 : 0);
  /** a solid in the column from (x, y) up to over the view? */
  const covered = (/** @type {number} */ x, /** @type {number} */ y) => {
    if (col) for (const top = viewTop - COVER_UP; y >= top; y -= SUB) if (col.solidAt(x, y)) return true;
    return false;
  };
  /** Is the fall in P and N one that no shower brought? By its place and the moment it came in, so it is there for the whole fall or not at all. */
  const between = (/** @type {number} */ i) => {
    const th = (A[i * AS + A_TH] - 0.04) / 0.9;
    if (th >= waves) return false;
    // (u: when its line, as the view sees it, crossed the first row: the same at every tick of the fall, and a loop later)
    const loop = ST[S_T] > 0, u = SV[TAU_] - (P[P_M] - SV[DM] - SV[LEAD] * SV[TAU_]) / (A[i * AS + A_R] - SV[LEAD]), x = XF[N[N_F]] / SV[WAY];
    const a = loop ? Math.max(1, Math.round(ST[S_T] / SHOWER[0])) : 1 / SHOWER[0], b = loop ? Math.max(1, Math.round(ST[S_T] / SHOWER[1])) : 1 / SHOWER[1];
    return 0.5 + 0.42 * Math.sin(TAU * (x / WIDTH[0] - a * u) + PHASE) + 0.2 * Math.sin(TAU * (x / WIDTH[1] - b * u) + PHASE * 2.7) <= th / waves;
  };
  /** a roof over the px (x, y): going up, air and then a solid (the ground it passes in front of is none) */
  const indoors = (/** @type {number} */ x, /** @type {number} */ y) => {
    let air = false;
    for (const top = viewTop - COVER_UP; y >= top; y -= SUB) if (/** @type {Collider} */ (col).solidAt(x, y)) { if (air) return true; } else air = true;
    return false;
  };
  /** a whole number 0 … 2^24 - 1 of the fall in N, another for every e, the same every loop */
  const dice = (/** @type {number} */ e) => {
    let h = Math.imul(N[N_F] * 64 + e, 0x9e3779b1);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    return (h ^ (h >>> 13)) >>> 8;
  };
  /** of 2^24 drops, how many each of LE stops */
  const TAKE = Int32Array.from(LE, (e) => Math.round((e ? e.take : 1) * 0x1000000));
  /** does the fall in N end on what LE[e] is about, or pass in front of it? */
  const ends = (/** @type {number} */ e) => dice(e) < TAKE[e];
  /** the ground box a falling drop reaches between the rows y0 and y1 at x, its row into N[N_ROW]: its number (the first box that
   *  holds the place, so a puddle stands before its street), -1 none */
  const floorAt = (/** @type {number} */ x, /** @type {number} */ y0, /** @type {number} */ y1) => {
    for (let g = 0; g < boxes.length; g++) {
      const k = boxes[g], row = Math.floor(k[1] + HF[N[N_F]] * k[3]);
      if (row <= y0 || row > y1 || x < k[0] || x >= k[0] + k[2] || !ends(g + 1)) continue;
      N[N_ROW] = row;
      for (let j = 0; j < g; j++) { const q = boxes[j]; if (x >= q[0] && x < q[0] + q[2] && row >= q[1] && row < q[1] + q[3] && ends(j + 1)) return j; }
      return g;
    }
    return -1;
  };
  /** drop i (lane q) has met `hit` at the px (x, y) */
  const land = (/** @type {number} */ q, /** @type {number} */ hit, /** @type {number} */ x, /** @type {number} */ y) => { LI[q * LS + L_HIT] = hit; LD[q * DS + D_X] = x; LD[q * DS + D_Y] = y; };
  /** lane q starts on the fall in N; what the lane held goes to the drop's other lane, where its landing is drawn to the end */
  const begin = (/** @type {number} */ q) => {
    const l = q * LS, f = q * DS;
    if (q < total && LI[l + L_C] !== NONE) { LI.copyWithin(l + total * LS, l, l + LS); LD.copyWithin(f + total * DS, f, f + DS); }
    LI[l + L_C] = N[N_C]; LI[l + L_I] = N[N_I]; LI[l + L_J] = -1; LI[l + L_HIT] = 0; LD[f + D_0] = LD[f + D_1] = LD[f + D_SL] = 0;
  };

  /**
   * A LOOP: follow drop i (lane q) down its fall from the sheet's first row to where it is now, a whole step at a time: what the fronts
   * and the lee push it off its line, and where it lands. Each step stands at a fixed row, so at a fixed time of the loop: the same
   * numbers come out whether the page played up to here (a tick costs a step or none) or jumped (the fall so far).
   */
  const follow = (/** @type {any} */ s, /** @type {number} */ i, /** @type {number} */ q) => {
    const l = q * LS, d = A[i * AS + A_R] < 0 ? -1 : 1, first = SV[d > 0 ? TOP : FOOT], want = Math.floor(((P[P_M] - first) * d) / SV[STEP]);
    if (LI[l + L_C] !== N[N_C] || LI[l + L_I] !== N[N_I] || want < LI[l + L_J]) { begin(q); if (waves > 0 && between(i)) land(q, COVERED, -d * 1e9, -d * 1e9); }
    if (LI[l + L_HIT] === COVERED) { LI[l + L_J] = want; return; }     // (gone for this fall: only its clock goes on)
    for (let j = LI[l + L_J] + 1; j <= want && LI[l + L_HIT] === 0; j++) { LI[l + L_J] = j; step(s, i, q, d, first + d * SV[STEP] * j); }
  };
  /** one step of follow(), from row r (whole px) */
  const step = (/** @type {any} */ s, /** @type {number} */ i, /** @type {number} */ q, /** @type {number} */ d, /** @type {number} */ r) => {
    const a = i * AS, f = q * DS, R = A[a + A_R], h = SV[STEP], lean = A[a + A_LEAN], amp = s.fallsY ? A[a + A_AMP] : 0, dt = h / Math.abs(A[a + A_V]), t0 = SV[TAU_] - (P[P_M] - r) / R, t1 = t0 + (d * h) / R;
    P[P_U] = t0; gusts(); const g0 = SV[KP] * P[P_G]; P[P_U] = t1; gusts(); const g1 = SV[KP] * P[P_G];
    const line = XF[N[N_F]] - N[N_I] * SV[CSPAN] + lean * r + P[P_PAN], was = LD[f + D_1], c0 = line + (s.fallsY ? g0 : 0) + (amp > 0 ? amp * Math.sin(t0 * A[a + A_SW] + A[a + A_SP]) : 0) + was;
    let off = was;
    if (s.pushed) {
      const x = Math.floor(c0) | 0, at = pan && s.p > 0 ? Math.floor(x / s.p) | 0 : x;     // (a pan: a sheet's px as far from its end as the land's are)
      let w = 0;
      for (let k = 0; k < fields.length; k++) { const F = fields[k]; if (F.now) F.now[0] = (t0 - Math.floor(t0)) * ST[S_T]; F.vel(at, r, WO); w += WO[0]; }
      off += (SV[KP] * w - SV[FM]) * dt;
      if (s.lee) off -= wind.shelter.level(x, r) * 0.25 * (lean * d * h - SV[FM] * dt + g1 - g0);
      LD[f + D_0] = was; LD[f + D_1] = off; LD[f + D_SL] = (off - was) / (d * h);
    }
    if (!s.solid) return;
    const c1 = line + lean * d * h + (s.fallsY ? g1 : 0) + (amp > 0 ? amp * Math.sin(t1 * A[a + A_SW] + A[a + A_SP]) : 0) + off;
    for (let e = SUB, row = r; ; e += SUB) {
      const k = e >= h ? 1 : e / h, c = Math.floor(c0 + (c1 - c0) * k) | 0, m = Math.floor(r + d * h * k) | 0, x = s.fallsY ? c : m;
      let y = s.fallsY ? m : c;
      const hit = touch(x, y), g = d > 0 && s.fallsY ? floorAt(x, row, y) : -1;
      if (g >= 0) { land(q, GROUND + g, x, N[N_ROW]); return; }
      if (hit === 2 || (hit === 1 && ends(0))) {
        if (hit === 1 && s.fallsY) for (let u = 0; u < SUB * 2 && touch(x, y - d) === 1; u++) y -= d;
        land(q, s.fallsY && touch(x, y - d) === 1 ? COVERED : hit, x, s.fallsY ? y : m); return;       // (blown against a wall: gone, no trace)
      }
      if (k === 1) return;
      row = m;
    }
  };

  /** A LOOP: does the landing of drop i (lane q) come in this tick? Then it is one of kit.touches */
  const landsNow = (/** @type {any} */ s, /** @type {number} */ i, /** @type {number} */ q, /** @type {number} */ dt) => {
    const hit = LI[q * LS + L_HIT], V = A[i * AS + A_V], age = ((P[P_M] - LD[q * DS + (s.fallsY ? D_Y : D_X)]) * (V < 0 ? -1 : 1)) / Math.abs(V);
    if (hit === 0 || hit === COVERED || !(age >= 0) || age >= dt - 1e-9) return;
    const x = LD[q * DS + D_X] | 0, y = LD[q * DS + D_Y] | 0;
    if (s.gust) { gustAt(x, y); if (P[P_G] <= A[i * AS + A_TH]) return; }
    TO.add(x, y, V, s.len ? 1 : s.w, s.index);
  };
  /** A GAME: one tick of drop i. What the air at its place did to it, and what it met. Returns 1 when that was a body */
  const tick = (/** @type {any} */ s, /** @type {number} */ i, /** @type {LiveCtx} */ ctx) => {
    const l = i * LS, f = i * DS, a = i * AS, V = A[a + A_V], d = V < 0 ? -1 : 1, dt = ctx.v[CDT];
    let x = Math.floor(s.fallsY ? P[P_C] : P[P_M]) | 0, y = Math.floor(s.fallsY ? P[P_M] : P[P_C]) | 0;
    if (LI[l + L_C] !== N[N_C] || LI[l + L_I] !== N[N_I]) {      // a new fall, or the camera brought another image of it
      begin(i);
      // under cover it is gone for this fall; so is one that comes up in the middle of water
      if (waves > 0 && between(i)) land(i, COVERED, -d * 1e9, -d * 1e9);
      else if (s.solid && ((ends(0) && covered(x, y)) || ((P[P_M] - SV[LO]) * d > SV[SPAN] * 0.1 && touch(x, y) === 2))) land(i, COVERED, x, -d * 1e9);
    }
    if (LI[l + L_HIT] !== 0) return 0;
    if (s.pushed) {
      const was = LD[f + D_1];
      x = Math.floor(P[P_C] + was) | 0;
      let w = 0;
      for (let k = 0; k < fields.length; k++) { fields[k].vel(x, y, WO); w += WO[0]; }
      let off = was + (SV[KP] * w - SV[FM]) * dt;
      if (s.lee) off -= wind.shelter.level(x, y) * 0.25 * (A[a + A_LEAN] * V * dt + SV[PUSH] - SV[FM] * dt);
      LD[f + D_0] = was; LD[f + D_1] = off; LD[f + D_SL] = (off - was) / (V * dt);
      x = Math.floor(P[P_C] + off) | 0;
    }
    if (!s.solid) return 0;
    let hit = touch(x, y), body = 0;
    if (hit === 1 && !ends(0)) hit = 0;
    const g = hit === 0 && d > 0 && s.fallsY ? floorAt(x, Math.floor(P[P_M] - V * dt) | 0, y) : -1;
    if (g >= 0) { hit = GROUND + g; y = N[N_ROW]; }
    if (hit === 0 && o.actors !== false) {
      const D = ctx.dist.data, nb = Math.min(4, ctx.dist.n);
      for (let r = 0, b = 0; r < nb; r++, b += DSTRIDE) if (D[b + 7] === D_BODY && x >= D[b] && x < D[b] + D[b + 2] && y >= D[b + 1] && y < D[b + 1] + D[b + 3]) { hit = 3; body = 1; break; }
    }
    if (hit === 0) return 0;
    if (hit === 1) for (let u = 0; u < SUB * 2 && touch(x, y - 1) === 1; u++) y--;
    const wall = hit === 1 && touch(x, y - 1) === 1;
    land(i, wall ? COVERED : hit, x, s.fallsY ? y : Math.floor(P[P_M]));
    if (wall) return 0;                                          // blown against a wall: gone, no trace
    TO.add(x, y, V, s.len ? 1 : s.w, s.index);
    if (hit === 2) { if (water && water.contains(x, y)) water.touch(x, y, 14); } else if (burst >= 0 && ctx.particles) ctx.particles.burst(burst, x, y - 1, 2, -90);
    return body;
  };
  /** how hard it gusts at the px (x, y), 0..1, into P[P_G]: the fronts of the wind, else its own gusts there */
  const gustAt = (/** @type {number} */ x, /** @type {number} */ y) => {
    let g = 0;
    if (fronts) { for (let k = 0; k < fields.length; k++) if (fields[k].gustAt) g += fields[k].gustAt(x, y); }
    else if (open) { const b = open.baseX, full = Math.abs(open.gust); open.sample(x, y, WO); g = full > 0 ? ((WO[0] - b) * (b < 0 ? -1 : 1)) / full : 0; }
    P[P_G] = g < 0 ? 0 : g > 1 ? 1 : g;
  };

  const mk = { x: 0, y: 0, i: 0, turn: 0, sway: 0, gust: 0, slope: 0, len: 0, color: 0, alpha: 1, level: 0 };
  let ln = 0, shines = false;                                    // shines: the sheet in hand is lit by a lamp
  /** queue a line of colour c, its alpha in SV[ALPHA]; in a lamp's light in pieces of about 4 px, so that a streak shines only where it crosses the beam */
  const line = (/** @type {any} */ fx, /** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ c, /** @type {number} */ top) => {
    if (!shines) { put(fx, x0, y0, x1, y1, c); return; }
    const al = SV[ALPHA], long = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)), m = Math.max(1, Math.round((long + 1) / 4)), sx = long ? (x1 - x0) / long : 0, sy = long ? (y1 - y0) / long : 0;
    for (let j = 0; j < m; j++) {                                // (no px is in two of them: their alphas would add up)
      const e = Math.round(((long + 1) * j) / m), f = Math.round(((long + 1) * (j + 1)) / m) - 1, ax = x0 + Math.round(sx * e), ay = y0 + Math.round(sy * e), bx = x0 + Math.round(sx * f), by = y0 + Math.round(sy * f);
      /** @type {any} */ (lit)((ax + bx) >> 1, (ay + by) >> 1); LIT[1] = al;
      const k = inLight(c, glow, top);
      SV[ALPHA] = LIT[1]; put(fx, ax, ay, bx, by, k);
    }
    SV[ALPHA] = al;
  };
  const put = (/** @type {any} */ fx, /** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1, /** @type {number} */ c) => {
    if (ln === PN) { fx.lines(LBUF, ln); ln = 0; }
    const b = ln++ * FX_LINE_STRIDE;
    LBUF[b] = x0 + 0.5; LBUF[b + 1] = y0 + 0.5; LBUF[b + 2] = x1 + 0.5; LBUF[b + 3] = y1 + 0.5; LBUF[b + 4] = 1; LBUF[b + 5] = c; LBUF[b + 6] = SV[ALPHA];
  };
  /** the px of the streak in hand (SX, SY its tail, SA px sideways a row) on row y */
  const across = (/** @type {number} */ y) => (SV[SX] + Math.round(SV[SA] * (y - SV[SY]))) | 0;
  /** queue the rows a … b of the streak in hand, its head at x: every zone from number j on takes its piece, first come, first served */
  const pieces = (/** @type {any} */ fx, /** @type {any} */ s, /** @type {number} */ tone, /** @type {number} */ x, /** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ j) => {
    for (const Z = s.zones; j < Z.length; j++) {
      const z = Z[j], u = Math.max(a, z.y0), w = Math.min(b, z.y1 - 1);
      if (u > w || x < z.x0 || x >= z.x1) continue;
      if (a < u) pieces(fx, s, tone, x, a, u - 1, j + 1);
      if (w < b) pieces(fx, s, tone, x, w + 1, b, j + 1);
      SV[ALPHA] = z.alpha >= 0 ? z.alpha : s.alpha * z.dim;
      if (SV[ALPHA] > 0) line(fx, across(u), u, across(w), w, z.colors ? z.colors[tone % z.colors.length] : s.colors[tone], s.top);
      return;
    }
    SV[ALPHA] = s.alpha;
    line(fx, across(a), a, across(b), b, s.colors[tone], s.top);
  };
  /** queue a streak from (x0, y0) to its head (x1, y1), in the tones of the zones it runs through */
  const streak = (/** @type {any} */ fx, /** @type {any} */ s, /** @type {number} */ tone, /** @type {number} */ x0, /** @type {number} */ y0, /** @type {number} */ x1, /** @type {number} */ y1) => {
    if (s.zones && s.fallsY && y1 !== y0) {
      SV[SX] = x0; SV[SY] = y0; SV[SA] = (x1 - x0) / (y1 - y0);
      pieces(fx, s, tone, x1, Math.min(y0, y1), Math.max(y0, y1), 0);
      return;
    }
    SV[ALPHA] = s.alpha;
    line(fx, x0, y0, x1, y1, s.colors[tone], s.top);
  };
  /** what the landings of sheet s have left, drawn from their age */
  const landings = (/** @type {any} */ fx, /** @type {any} */ s, /** @type {number} */ n) => {
    const loop = ST[S_T] > 0;
    /** @type {any} */ let last = null;
    for (let k = 0; k < n * 2; k++) {
      const back = k & 1, i = s.start + (k >> 1), a = i * AS;
      if (B[i * BS + B_END] > n) break;
      const q = laneOf(i) + back * total, hit = LI[q * LS + L_HIT];
      if (hit === 0 || hit === COVERED) continue;
      let e = hit >= GROUND ? LE[hit - GROUND + 1] : LE[0] ?? (loop ? loopOnly : null);
      if (!e) continue;
      place(i, back);
      if (LI[q * LS + L_C] !== N[N_C] || (LI[q * LS + L_I] !== N[N_I] && back === 0)) continue;
      if (e.any) e = e.any[dice(63) % e.any.length];
      const V = A[a + A_V], d = V < 0 ? -1 : 1, Y = LD[q * DS + D_Y], age = ((P[P_M] - Y) * d) / Math.abs(V), pick = HF[N[N_F]] * 97.3;
      if (!(age >= 0) || age >= e.life || pick - Math.floor(pick) >= e.shown) continue;
      const x = LD[q * DS + D_X] | 0, y = (Y - (hit >= GROUND ? 0 : d)) | 0;
      if (s.gust) { gustAt(x, y); if (P[P_G] <= A[a + A_TH]) continue; }
      if (e.sty !== last) { fx.style(e.sty); last = e.sty; }
      const slope = A[a + A_LEAN] + SV[GV] / V + LD[q * DS + D_SL], lean = Math.max(-2, Math.min(2, Math.round(slope * 2))), tone = s.colors[B[i * BS + B_TONE]];
      if (e.fn || e.mark === 'rest') { LAND[0] = age; drawRest(fx, e, x, y, i, lean, tone, s.w, s.h); continue; }
      const size = e.box ? Math.round(e.far + ((e.near - e.far) * (y - e.box[1])) / Math.max(1, e.box[3])) : e.near, stage = Math.floor((age * 60 + 1e-6) / HELD[e.mark]);
      if (e.mark === 'crown' && stage >= CROWN_STAGES[size]) continue;
      const c = Math.min(stage * 3, e.tones.length - 3);
      drawSplash(fx, e.mark, x, y, stage, size, N[N_F] % 3, lean, e.tones[c], e.tones[c + 1], e.tones[c + 2], e.al[0], e.al[1]);
    }
  };

  const kit = {
    get air() { return AIR; }, get airAmount() { return ST[S_LEVEL]; },
    kind: 'falling', bounds: new Float32Array([-Infinity, -Infinity, Infinity, Infinity]), pans: true, count: S.reduce((/** @type {number} */ n, /** @type {any} */ s) => n + s.n, 0),
    reactive: play >= 0 && o.actors !== false, stat,

    /** Share of the drops that fall, 0..1 (fade weather in and out; in a loop whole families of a few drops go). @param {number} k */
    setLevel(k) { ST[S_LEVEL] = Math.max(0, Math.min(1, k)); },

    /** Test every drop for cover again on the next tick and let the landed ones fall again (a room change, a wall that fell). */
    refresh() { if (LI) LI.fill(NONE); },

    /** @param {LiveCtx} ctx */
    attach(ctx) { col = own ?? ctx.collider; if (steps) push.update(0, ctx); build(ctx.v[CLOOP], ctx.wind, ctx.pan); },

    /** @param {number} dt @param {LiveCtx} ctx */
    update(dt, ctx) {
      const T = ctx.v[CLOOP], loop = T > 0, w = ctx.wind;
      TO.clear(); col = own ?? ctx.collider;
      const over = loop && ctx.pan ? ctx.pan : null;
      if (A && w && w === wind && (w.fields ?? fields) !== fields) { if (loop) A = null; else blowing(w.fields); }     // (a gust came or went)
      if (!A || T !== ST[S_T] || w !== wind || over !== pan) build(T, w, over);
      else if (loop && open && (open.baseX !== ST[S_MEAN] || Math.abs(open.baseX) + Math.abs(open.gust) !== ST[S_FULL])) build(T, w, over);   // (the wind was changed: other paths)
      if (steps) push.update(dt, ctx);
      stat[0] = (K.speed[0] + K.speed[1]) * 0.5 * dt * ST[S_LEVEL];
      const u = loop ? ctx.v[CT] / T - Math.floor(ctx.v[CT] / T) : 0;
      if (loop && u < ST[S_U] - 0.5) {                             // over the seam: the land comes round again, and what lies on it
        loops++;
        if (pan) for (let f = 0; f < LD.length; f += DS) { LD[f + D_X] -= pan.dx; LD[f + D_Y] -= pan.dy; }
      }
      ST[S_U] = u; ST[S_WIND] = 0; viewTop = Math.floor(ctx.v[CCAMY]) - MARGIN;
      if (open) {                                                // one sample for the whole sky: marks that each read their own bunch into columns
        if (loop) open.sample(vw >> 1, 0, WO); else open.sample(Math.floor(ctx.v[CCAMX]) + (vw >> 1), Math.floor(ctx.v[CCAMY]) + (vh >> 1), WO);
        ST[S_WIND] = loop ? WO[0] - (open.baseX || 0) : Math.max(-1.5 * ST[S_FULL], Math.min(1.5 * ST[S_FULL], WO[0]));
      }
      if (!defined && !loop && ctx.particles) {                  // the landing burst (burstType), once
        defined = true;
        burst = burstType(wants, 'splash', null, ctx.particles, ctx, ramp, q.colored, 'falling: splash');
      }
      if (loop) for (let k = 0; k < fields.length; k++) if (fields[k].now) CLK[k] = fields[k].now[0];
      let onBody = 0;
      for (let s = 0; s < ns; s++) {
        const q = S[s];
        SV[PUSH] = loop ? 0 : (q.kp * ST[S_WIND] + q.fm) * dt; DRIFT[s] += SV[PUSH];
        if (!q.traced) continue;
        enter(q, s, ctx);
        const n = Math.round(q.count * ST[S_LEVEL]);
        for (let i = q.start; i < q.start + n; i++) {
          if (B[i * BS + B_END] > n) break;
          place(i, 0);
          if (!loop) { onBody += tick(q, i, ctx); continue; }
          const lane = laneOf(i), V = Math.abs(A[i * AS + A_V]), gone = A[i * AS + A_R] < SV[LEAD] ? SV[LO] + SV[SPAN] - P[P_M] : P[P_M] - SV[LO];
          follow(q, i, lane);
          if (q.solid) landsNow(q, i, lane, dt);
          if (q.solid && gone < V * 2 && gone < V * longest) { place(i, 1); follow(q, i, lane + total); }   // the fall before it: its landing still shows
        }
      }
      if (loop) for (let k = 0; k < fields.length; k++) if (fields[k].now) fields[k].now[0] = CLK[k];
      if (onBody > 0) { if (ST[S_HOLD] <= 0) stat[1]++; ST[S_HOLD] = BODY_HOLD; } else if (ST[S_HOLD] > 0) ST[S_HOLD]--;   // one reaction per shower on a body
    },

    /** @param {any} fx @param {LiveCtx} ctx */
    drawFx(fx, ctx) {
      if (fx.skipAir || !A) return;
      const loop = ST[S_T] > 0, vx = Math.floor(ctx.v[CCAMX]) - MARGIN;
      for (let s = ns - 1; s >= 0; s--) {                        // the farthest first
        const q = S[s], n = Math.round(q.count * ST[S_LEVEL]), fallsY = q.fallsY, square = q.w === q.h && !q.tumble && !q.len && !q.art && !q.fn;
        enter(q, s, ctx); shines = q.lit;
        if (q.solid && fallsY && longest > 0) landings(fx, q, n);
        fx.style(q.sty);
        let nb = 0;
        for (let k = 0; k < n; k++) {
          const i = q.start + k, a = i * AS, b = i * BS;
          if (B[b + B_END] > n) break;
          place(i, 0);
          const V = A[a + A_V], d = V < 0 ? -1 : 1, m = P[P_M], sw = P[P_SW];
          let c = P[P_C], cut = d * 1e9, slope = A[a + A_LEAN] + SV[GV] / V;
          if (q.traced) {
            const z = laneOf(i), l = z * LS, f = z * DS;
            // (another image of it than the last tick's: the camera went on, it stands at the edge, on its bare line)
            if (LI[l + L_C] === N[N_C] && LI[l + L_I] === N[N_I]) {
              const e = loop ? ((m - SV[d > 0 ? TOP : FOOT]) * d) / SV[STEP] - LI[l + L_J] : 1;
              c += LD[f + D_0] + (LD[f + D_1] - LD[f + D_0]) * (e > 1 ? 1 : e < 0 ? 0 : e);
              slope += LD[f + D_SL];
              if (LI[l + L_HIT] !== 0) { cut = LD[f + (fallsY ? D_Y : D_X)]; if (!q.len && (m - cut) * d >= 0) continue; }
            }
          }
          let x = Math.floor((fallsY ? c : m) + SV[OX]) | 0, y = Math.floor((fallsY ? m : c) + SV[OY]) | 0;
          if (q.reach > 0 && (x < vx || x >= vx + vw + 2 * MARGIN)) continue;
          if (waves > 0 && !q.traced && between(i)) continue;
          if (q.over && col && fallsY && indoors(x, y)) continue;    // (a near one stays out of a room one looks into)
          if (push && q.p === 1) { push.at(x, y, WO); x = Math.floor(x + WO[0]) | 0; y = Math.floor(y + WO[1]) | 0; }
          let g = 0;
          if (q.gust || q.fn) { gustAt(x, y); g = P[P_G]; if (q.gust && g <= A[a + A_TH]) continue; }
          if (!fallsY && q.p === 1 && wind && wind.shelter && wind.shelter.level(x, y) * 0.25 > A[a + A_TH]) continue;   // blown dust: none where no wind is
          const tone = B[b + B_TONE];
          if (q.len) {
            const L = Math.round(B[b + B_LEN] * (1 + Math.min(0.3, 0.6 * Math.abs(slope - A[a + A_LEAN])))), dy = Math.round(slope * L * d);     // (a gust drives it: longer)
            let x0 = fallsY ? x - dy : x - L * d, y0 = fallsY ? y - L * d : y - dy, x1 = x, y1 = y;
            const end = cut + (fallsY ? SV[OY] : SV[OX]) - d, h0 = fallsY ? y0 : x0, h1 = fallsY ? y1 : x1;
            if ((h1 - end) * d > 0) {                              // it runs into what it landed on
              if ((h0 - end) * d >= 0) continue;
              const e = (end - h0) / (h1 - h0);
              x1 = x0 + Math.round((x1 - x0) * e); y1 = y0 + Math.round((y1 - y0) * e);
            }
            streak(fx, q, tone, x0, y0, x1, y1);
            continue;
          }
          let col1 = q.colors[tone], al = q.alpha;
          if (q.zones) for (let j = 0; j < q.zones.length; j++) {
            const z = q.zones[j];
            if (x >= z.x0 && x < z.x1 && y >= z.y0 && y < z.y1) { if (z.colors) col1 = z.colors[tone % z.colors.length]; al = z.alpha >= 0 ? z.alpha : al * z.dim; break; }
          }
          if (al <= 0) continue;
          if (shines) { /** @type {any} */ (lit)(x, y); LIT[1] = al; col1 = inLight(col1, glow, q.top); al = LIT[1]; mk.level = LIT[0]; }
          if (square) {
            if (nb === PN) { fx.points(PBUF, nb); nb = 0; }
            const e = nb++ * FX_POINT_STRIDE;
            PBUF[e] = x; PBUF[e + 1] = y; PBUF[e + 2] = q.w; PBUF[e + 3] = col1; PBUF[e + 4] = al; PBUF[e + 5] = 0;
          } else if (q.fn) {
            const e = P[P_PH] / TAU;
            mk.x = x; mk.y = y; mk.i = i; mk.turn = e - Math.floor(e); mk.sway = sw; mk.gust = g; mk.slope = slope; mk.len = B[b + B_LEN]; mk.color = col1; mk.alpha = al;
            q.fn(fx, mk);
          } else if (q.art) {
            const e = (P[P_PH] / TAU) * 2, R = q.art[Math.floor((e - Math.floor(e)) * q.art.length)];
            for (let j = 0; j < R.length; j += 4) fx.rect(x + R[j], y + R[j + 1], R[j + 2], 1, R[j + 3] === 0 ? col1 : q.colors[(tone + R[j + 3]) % q.colors.length], al);
          } else if (q.tumble && sw > 0.3) fx.rect(x, y, q.h, q.w, col1, al);
          else fx.rect(x, y, q.w, q.h, col1, al);
        }
        if (nb > 0) fx.points(PBUF, nb);
        if (ln > 0) { fx.lines(LBUF, ln); ln = 0; }
      }
      fx.style(FX_OFF);
    },

    reset() { kit.refresh(); DRIFT.fill(0); ST[S_HOLD] = 0; ST[S_U] = 0; loops = 0; stat[0] = stat[1] = 0; TO.clear(); },
  };
  return TO.on(kit);
}
