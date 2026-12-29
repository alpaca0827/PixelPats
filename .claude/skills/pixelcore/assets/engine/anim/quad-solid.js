// @ts-check
// anim/quad-solid — the drawing of the way onFour (../body/onFour.js) that is true from every side: a skeleton with width as well as depth under soft masses, limbs
// with joints one can see, so that an animal reads in every pose, half way round, sitting, curled up, and as a black shape. What it looks like is a row of numbers;
// nothing here asks for a name.
//
// A ROW FOR onFour(). Lengths are shares of H, the height at the withers, angles degrees. Write the standing animal down as you would measure a photograph:
//   length   breast to rump
//   trunk    [[s, top, belly, half], …]   s 0 rump … 1 breast: height of back and belly there, half the width
//   fore, hind  { at: [s, height, z], joints: [[u, v] × 3], form, foot, hoof, track }   the shoulder or hip; then elbow, wrist, toe or stifle,
//            hock, toe: u ahead of that joint, v height; the bones and their bends follow. track: feet to the side of the middle
//            form: the flesh, thick, thin and knob: [[t, ahead, behind, half across], …]. t 0 is the shoulder, 1 elbow, 2 wrist, 3 toe:
//            [1.8, .03, .03], [2, .05, .04], [2.2, .026, .03] is a knee, more behind at 2 a hock. Or r: [4 radii], plain joints
//            foot: { form: [[u, height], …] heel to toe, wide, toes: 2 cloven }, or a block [length, height]
//   neck     { at: [s, height], len, a: [angle at the base, at the head], r: [[t, radius], …], half }
//   head     { r: [half length, half height, half width], pitch, muzzle: { len, r: [r0, r1], up, drop, half },
//            cheek: [f, g, z, r], eye: [f, g, z] }   f along the face, g up, z to the side, from the middle of the skull
//   ear      { at: [f, g, z], len, r, tip, back, out, hang }
//   tail     { at: [s, height], len, r: [[t, radius], …], carry, curl }   carry: above straight back: −80 hangs, 0 is
//            level, 70 stands; curl: how much more at the tip
//   horns    [{ path: [[f, g, z], …], r: [r0, r1], ramp }]   on both sides; a branch is a horn of its own
//   mane     { ramp, h, from, to, fall, lock }   a crest on the neck. fall 1 hangs, 0 stands up; lock: over the forehead
//   lumps    [{ of: 'trunk' | 'neck' | 'head', from, to, r: [r0, r1], half, ramp }]   hump, udder, beard, lip, saddle. from, to:
//            (s, height) on the trunk, (t, px off the middle line) on the neck, (f, g) on the head
//   colors   coat, dark → light, 4 to 6 steps, and what marks, base, mane, horns and lumps name (pale, dark, hoof, bone …) · base { muzzle: 'pink' }: a part not in `coat`
//   marks    [{ on, s: [from, to], b: [from, to], ramp, step, bars: { every, duty, skew }, spots: { size, share, seed },
//            wave, when: (s, b) => boolean }], painted in this order. on: trunk neck head muzzle ear tail fore hind foot
//            mane, or legs, body (trunk and neck), or a list. s runs along the part, b from its back (0) to its belly (1)
//   poses, gaits   its own numbers by name, over QUAD_POSES and QUAD_GAITS; { lie: 'loaf' }: one name for another
//   rise, sink   'fore' | 'hind': the end that gets up first ('fore'), goes down first ('hind')
//   turn, up seconds of a half turn (0.34), of getting up when told to go (0.7) · metres: withers in life, which times a leap
//   eyeColor, eyeSize (1; a cat 1.6), pupilColor (where the eye is 2 px wide), noseColor
// Shares hold at every size, but under 38 px head, ears, tail and feet grow a little, as a small drawing needs.
//
// AFTER build(): B.J.head, nose, mouth, poll, neck, withers, back, rump, belly, tail, tailTip and paws[0…3] (fore near, fore
// far, hind near, hind far) are places: [px right, px up, px toward the viewer] from the root (joint(name) gives them as paths). B.at(u, up, out): root px for the
// batch. B.fig: the figure, for bounds and checks. B.on(ground, x) → the row to draw it on: ground(x) is the ground's row at a world column
// (a number: rows it falls a px to the right; null: level again). Until the next on() every foot stands at its own height, the trunk
// is pitched as the ground runs, a belly, a tail and a grazing mouth lie on it. Falls up to 45° have room.
// The pose record of the drawing 'side' (quad-side.js: mode, stride, feet, pitch …) works too, while pose.mode is set: createHero runs this body by it.
//
// LIMITS. Two horns that cross, or an ear before an eye at 14 px, are a matter of single px: look at it. A neck longer than 0.8 H lies on
// the ground when the animal does. Deterministic; a build keeps nothing and costs 0.1 ms at 20 px, 0.3 at 36, 0.65 at 56.

import { createFigure } from './figure.js';
import { bodyShadow, contactShadow } from './shadow.js';
import { actorBoxFrom } from './sheet.js';
import { liveStyle } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';
import { valueNoise } from '../core/rng.js';
import { styled } from '../core/style.js';
import { GAITS, createFootSample, footCycle } from './gait.js';
import { QV, quadGaitData, quadPose, quadPoseData } from './quad-poses.js';

const PI = Math.PI, TAU = PI * 2, RAD = PI / 180;
const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => (v < a ? a : v > b ? b : v);

// A NODE of the skeleton: place (X right, Y up, Z toward the viewer: as screen px once placed), radius, half width
// across / radius, the axis across (3), the axis toward the back (3), its place along the part it belongs to
const NF = 12, X_ = 0, Y_ = 1, Z_ = 2, R_ = 3, Q_ = 4, LX = 5, LY = 6, LZ = 7, UX = 8, UY = 9, UZ = 10, S_ = 11;
/** what a px belongs to */
const K = /** @type {Readonly<Record<string, number>>} */ (Object.freeze({ trunk: 1, neck: 2, head: 3, muzzle: 4, ear: 5, tail: 6, fore: 7, hind: 8, foot: 9, horn: 10, mane: 11, lump: 12, extra: 13 }));
const KN = 14, PAIRED = new Set(['ear', 'fore', 'hind', 'foot']);
/** the figure's part names, for the checks of readable.js */
const NAMES = /** @type {Readonly<Record<string, string>>} */ (Object.freeze({ trunk: 'body', neck: 'neck', head: 'head', muzzle: 'muzzle', ear: 'ear', tail: 'tail', fore: 'legs', hind: 'legs', foot: 'paws', horn: 'horn', mane: 'mane', lump: 'lump', extra: 'extra' }));

/** a smooth curve through the rows [[s, …values]], column c, without overshoot @param {ReadonlyArray<ReadonlyArray<number>>} rows @param {number} s @param {number} c */
export function curve(rows, s, c) {
  const n = rows.length;
  if (s <= rows[0][0]) return rows[0][c];
  if (s >= rows[n - 1][0]) return rows[n - 1][c];
  let i = 0;
  while (s > rows[i + 1][0]) i++;
  const h = rows[i + 1][0] - rows[i][0], t = (s - rows[i][0]) / h;
  const d = (/** @type {number} */ k) => (rows[k + 1][c] - rows[k][c]) / (rows[k + 1][0] - rows[k][0]);
  const m = (/** @type {number} */ k) => {
    if (k === 0) return d(0);
    if (k === n - 1) return d(n - 2);
    const a = d(k - 1), b = d(k);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const m0 = m(i) * h, m1 = m(i + 1) * h, t2 = t * t, t3 = t2 * t;
  return rows[i][c] * (2 * t3 - 3 * t2 + 1) + m0 * (t3 - 2 * t2 + t) + rows[i + 1][c] * (-2 * t3 + 3 * t2) + m1 * (t3 - t2);
}

/** a form with a row at each joint, so that no piece of flesh runs past one @param {number[][]} f */
const atJoints = (f) => {
  for (const t of [1, 2]) { const i = f.findIndex((q) => q[0] >= t); if (i > 0 && f[i][0] > t) { const a = f[i - 1], b = f[i], g = (t - a[0]) / (b[0] - a[0]); f.splice(i, 0, a.map((v, k) => (k ? v + (b[k] - v) * g : t))); } }
  return f;
};
/** The form of a limb told by the radii of its four joints: thinner between them, the wrist a knob ahead, the hock a knob behind
 *  @param {number[]} r @param {number} half @param {boolean} fore */
const jointed = (r, half, fore) => [[0, r[0], r[0], r[0] * half], [1, r[1] * 0.92, r[1] * 1.08, r[1] * half], [1.8, r[2] * 0.85, r[2] * 0.9], [1.95, r[2] * (fore ? 1.3 : 0.9), r[2] * (fore ? 1.05 : 1.45)],
  [2.08, r[2] * (fore ? 1.25 : 0.9), r[2] * (fore ? 1.05 : 1.35)], [2.3, r[3] * 0.85, r[3] * 0.95], [2.7, r[3] * 0.85, r[3] * 0.95], [3, r[3], r[3]]];

/**
 * The body of a row, `size` px high at the withers (the header). k: the scale of the frame · show: degrees its head is turned to the viewer in a side view
 * @param {{ row: Record<string, any>, colors: Record<string, any>, size?: number, k?: number, show?: number, tone?: 'form' | 'lit', light?: ArrayLike<number>, outline?: number | null,
 *   edge?: any, slant?: number, mat?: any, shadow?: any, z?: number, name?: string, add?: (T: any, J: any) => void }} q
 */
export function rigSolid(q) {
  const o = /** @type {any} */ (styled(q, q.colors.coat, q.colors.dark)), H = q.size ?? 28 * (q.k ?? 1);
  // (a part that is null is not there)
  /** @type {any} */ const row = Object.fromEntries(Object.entries(q.row).filter(([, v]) => v !== null && v !== undefined));
  // what a small body needs larger to read: 0 from 38 px up, 1 at 14 px and under
  const small = clamp((38 - H) / 24, 0, 1), slant = o.slant ?? 0.16, cheat = (o.show ?? 20) * RAD;
  const px = (/** @type {number} */ v) => v * H;

  // ===================================================================================================
  // the row in px
  // ===================================================================================================

  const len = px(row.length), tr = row.trunk;
  const hipS = row.hind.at[0], hipJ = px(row.hind.at[1]), hipZ = px(row.hind.at[2]);
  const shS = row.fore.at[0], shJ = px(row.fore.at[1]), shZ = px(row.fore.at[2]);
  // the line from hip to shoulder carries the trunk: its length and its angle in standing
  const h0 = (shS - hipS) * len, D0 = Math.hypot(h0, shJ - hipJ), th0 = Math.atan2(shJ - hipJ, h0), ct0 = Math.cos(th0), st0 = Math.sin(th0);
  const SS = [0, 0.045, 0.1, hipS, 0.24, 0.34, 0.44, 0.54, 0.64, 0.74, shS, 0.94, 1].sort((a, b) => a - b).filter((v, i, a) => i === 0 || v === hipS || v === shS || (v - a[i - 1] > 0.012 && (a[i + 1] === undefined || a[i + 1] - v > 0.012 || (a[i + 1] !== hipS && a[i + 1] !== shS))));
  const NT = SS.length, iHip = SS.indexOf(hipS), iSh = SS.indexOf(shS);
  // each sample of the trunk: along and across that line, half depth, half width / half depth
  const TA = new Float64Array(NT), TB = new Float64Array(NT), TR = new Float64Array(NT), TQ = new Float64Array(NT);
  for (let i = 0; i < NT; i++) {
    const s = SS[i], top = px(curve(tr, s, 1)), bot = px(curve(tr, s, 2)), r = Math.max(0.7, (top - bot) / 2);
    const u = (s - hipS) * len + (s < 0.04 ? r * 0.8 : s > 0.96 ? -r * 0.8 : 0), v = (top + bot) / 2 - hipJ;
    TA[i] = u * ct0 + v * st0; TB[i] = -u * st0 + v * ct0; TR[i] = r; TQ[i] = px(curve(tr, s, 3)) / r;
  }
  /** (s, height) on the standing trunk → along and across the line */
  const onTrunk = (/** @type {number} */ s, /** @type {number} */ v) => { const u = (s - hipS) * len, w = px(v) - hipJ; return [u * ct0 + w * st0, -u * st0 + w * ct0]; };

  const legOf = (/** @type {any} */ L, /** @type {number} */ jh, /** @type {boolean} */ fore) => {
    const U = [0, ...L.joints.map((/** @type {number[]} */ p) => px(p[0]))], V = [jh, ...L.joints.map((/** @type {number[]} */ p) => px(p[1]))], rk = 1 + 0.25 * small;
    const l = [0, 1, 2].map((i) => Math.hypot(U[i + 1] - U[i], V[i + 1] - V[i])), t = [0, 1, 2].map((i) => Math.atan2(V[i + 1] - V[i], U[i + 1] - U[i]));
    const a = fore ? t[2] - t[1] : t[2] - t[0], b = fore ? l[1] : l[0], most = (fore ? l[0] : l[1]) + Math.hypot(b + l[2] * Math.cos(a), l[2] * Math.sin(a));
    // the flesh: at each place along the bones how far its middle lies ahead of them, its radius, half its width across over that. A
    // small body keeps its thin parts in whole px: one, and two from 20 px at the withers on
    const half = L.half ?? 0.75, form = atJoints((L.form ?? jointed(L.r, half, fore)).map((/** @type {number[]} */ q) => [q[0], q[1], q[2], q[3] ?? ((q[1] + q[2]) / 2) * (q[0] < 1.4 ? half : 1)])), n = form.length, thin = H < 20 ? 0.5 : 0.8;
    const ft = new Float64Array(n), fo = new Float64Array(n), fr = new Float64Array(n), fq = new Float64Array(n);
    form.forEach((/** @type {number[]} */ q, /** @type {number} */ i) => { const k = q[0] > 1.4 ? rk : 1, m = (q[1] + q[2]) / 2; ft[i] = q[0]; fo[i] = (px(q[1] - q[2]) / 2) * k; fr[i] = Math.max(q[0] > 1.4 ? thin : 0.7, px(m) * k); fq[i] = Math.max(q[0] > 1.4 ? thin : 0.7, px(q[3]) * k) / fr[i]; });
    // (a joint that is thicker than the shank shows it by a px at least, however small the body)
    { let lean = 1e9; for (let i = 0; i < n; i++) if (ft[i] > 2.1 && ft[i] < 2.9) lean = Math.min(lean, fr[i]); const least = (Math.max(1, Math.round(2 * lean)) + 0.52) / 2; for (let i = 0; i < n; i++) if (ft[i] > 1.88 && ft[i] < 2.12 && (form[i][1] + form[i][2]) * H * 0.5 * rk > lean * 1.08 && fr[i] < least) fr[i] = least; }
    const at = (/** @type {number} */ s) => { let i = 0; while (i < n - 2 && s > ft[i + 1]) i++; return fr[i] + (fr[i + 1] - fr[i]) * clamp((s - ft[i]) / (ft[i + 1] - ft[i] || 1), 0, 1); };
    // the foot: how high it is over its sole at each place from heel to toe; a pair of numbers is a block
    const f = Array.isArray(L.foot) ? { form: [[-(L.hoof ? 0.42 : 0.3) * L.foot[0], L.foot[1]], [(L.hoof ? 0.58 : 0.7) * L.foot[0], L.foot[1]]], block: true } : L.foot, top = Math.max(...f.form.map((/** @type {number[]} */ q) => q[1])), high = Math.max(1, Math.round(px(top) * rk));
    const su = Float64Array.from(f.form, (/** @type {number[]} */ q) => px(q[0]) * rk), sh = Float64Array.from(f.form, (/** @type {number[]} */ q) => (q[1] / top) * high);
    su[su.length - 1] = Math.max(1, su[su.length - 1]); const run = Math.max(1.5, su[su.length - 1] - su[0]);
    return { l, t, fore, most: most * 0.998, r: [0, 1, 2, 3].map(at), ft, fo, fr, fq, home: U[3], hoof: !!L.hoof, z: px(L.track ?? L.at[2] * 0.85),
      foot: run, toe: su[su.length - 1], high, su, sh, block: !!f.block, wide: f.wide ? px(f.wide) * rk : Math.max(2 * at(3) + 1.6, run * 0.6), toes: f.toes ?? 0 };
  };
  const FORE = legOf(row.fore, shJ, true), HIND = legOf(row.hind, hipJ, false);
  // the root lies half way between the fore feet and the hind feet
  const hipU0 = -((h0 + FORE.home + HIND.home) / 2), homeF = hipU0 + h0 + FORE.home, homeH = hipU0 + HIND.home;
  const bladeU = px(row.fore.blade?.[0] ?? -0.05), bladeV = px(row.fore.blade?.[1] ?? 0.17);

  const nk = row.neck, NB = onTrunk(nk.at[0], nk.at[1]), nLen = px(nk.len), nA0 = nk.a[0] * RAD, nA1 = nk.a[1] * RAD, NN = 6;
  const hd = row.head, hk = 1 + 0.2 * small, hR = px(hd.r[1]) * hk, hL = px(hd.r[0]) * hk, hQ = hd.r[2] / hd.r[1], hP = hd.pitch * RAD;
  // points on the head: f along the face, g up, z across; radius, half width / radius
  /** @type {number[][]} */ const HP = [];
  const head = (/** @type {number} */ f, /** @type {number} */ g, /** @type {number} */ z, /** @type {number} */ r, /** @type {number} */ q) => HP.push([f, g, z, r, q]) - 1;
  const cF = hL * 0.45, cG = hR * 0.12;                                  // the skull's middle, from the end of the neck
  const iSk0 = head(cF - hL * 0.32, cG, 0, hR * 0.94, hQ), iSk1 = head(cF + hL * 0.3, cG + hR * 0.02, 0, hR * 0.9, hQ);
  const mz = hd.muzzle, mL = px(mz.len) * hk, mr0 = Math.max(0.9, px(mz.r[0]) * hk), mr1 = Math.max(0.75, px(mz.r[1]) * hk), mq = mz.half ?? 0.9;
  const m0G = cG - hR + mr0 * 1.02 + px(mz.up ?? 0), tipF = cF + hL + mL, tipG = m0G - px(mz.drop ?? 0);
  const iMz0 = head(cF + hL * 0.35, m0G, 0, mr0, mq), iMz1 = head(tipF - mr1, tipG, 0, mr1, mq);
  const ck = hd.cheek;
  const iCk = ck ? head(cF + px(ck[0]) * hk, cG + px(ck[1]) * hk, px(ck[2]) * hk, px(ck[3]) * hk, 0.8) : -1;
  if (ck) head(cF + px(ck[0]) * hk, cG + px(ck[1]) * hk, -px(ck[2]) * hk, px(ck[3]) * hk, 0.8);
  // the lower jaw: seen while the mouth is open
  const iJw = head(cF + hL * 0.3, m0G - mr0 * 0.35, 0, mr0 * 0.62, mq), jL = hL * 0.65 + mL - mr1;
  const horns = (row.horns ?? []).map((/** @type {any} */ h) => {
    const n = h.path.length, first = HP.length, two = h.path.some((/** @type {number[]} */ p) => p[2] !== 0) ? 2 : 1;
    for (let sd = 0; sd < two; sd++) for (let i = 0; i < n; i++) head(cF + px(h.path[i][0]) * hk, cG + px(h.path[i][1]) * hk, (sd ? -1 : 1) * px(h.path[i][2]) * hk, Math.max(0.5, px(h.r[0] + ((h.r[1] - h.r[0]) * i) / Math.max(1, n - 1))), 1);
    return { n, first, two, ramp: h.ramp ?? 'bone', part: 0 };
  });
  const lumps = (row.lumps ?? []).map((/** @type {any} */ l) => {
    const of = l.of ?? 'trunk', to = l.to ?? l.from, r0 = px(l.r[0]), r1 = px(l.r[1] ?? l.r[0]), q = l.half ?? 0.8;
    const ab = of === 'trunk' ? [onTrunk(l.from[0], l.from[1]), onTrunk(to[0], to[1])] : [[l.from[0], px(l.from[1])], [to[0], px(to[1])]];
    const at = of === 'head' ? head(cF + px(l.from[0]) * hk, cG + px(l.from[1]) * hk, 0, r0 * hk, q) : 0;
    if (of === 'head') head(cF + px(to[0]) * hk, cG + px(to[1]) * hk, 0, r1 * hk, q);
    return { of, ab, r: [r0, r1], q, s: [l.from[0], to[0]], ramp: l.ramp ?? '', kind: l.ramp ? K.lump : K[of], at, part: 0 };
  });
  const NHP = HP.length, HT = new Float64Array(NHP * 5);
  HP.forEach((p, i) => { for (let k = 0; k < 5; k++) HT[i * 5 + k] = p[k]; });
  const er = row.ear, ek = hk * (1 + 0.12 * small), eF = er ? cF + px(er.at[0]) * hk : 0, eG = er ? cG + px(er.at[1]) * hk : 0, eZ = er ? px(er.at[2]) * hk : 0, eLen = er ? px(er.len) * ek : 0;
  const eR0 = er ? Math.max(0.9, px(er.r) * ek) : 0, eR1 = er ? Math.max(0.35, px(er.tip ?? 0.01) * ek) : 0, eBack = er ? (er.back ?? 0) * RAD : 0, eOut = er ? (er.out ?? 15) * RAD : 0;
  const mane = row.mane;

  const tl = row.tail, NTL = 8, tk = 1 + 0.18 * small, tLen = tl ? px(tl.len) : 0, tBase = tl ? onTrunk(tl.at[0], tl.at[1]) : [0, 0], tA = tl ? tl.carry * RAD : 0, tC = tl ? (tl.curl ?? 0) * RAD : 0;
  const tR = new Float64Array(NTL + 1);
  if (tl) for (let i = 0; i <= NTL; i++) tR[i] = Math.max(0.5, px(curve(tl.r, i / NTL, 1)) * tk);

  // ===================================================================================================
  // materials: every (part of the body × ramp) that can show is a part of the figure
  // ===================================================================================================

  /** @type {Record<string, any>} */ const ramps = Object.fromEntries(Object.entries(q.colors).filter(([, v]) => v));
  /** @type {Record<string, import('./figure.js').FigurePart>} */ const parts = {};
  /** @type {Record<string, number>} */ const ids = {};
  const baseRamp = (/** @type {string} */ k) => row.base?.[k] ?? (k === 'muzzle' ? row.base?.head ?? 'coat' : k === 'foot' ? (row.fore.hoof && ramps.hoof ? 'hoof' : row.base?.fore ?? 'coat') : k === 'mane' ? mane.ramp ?? 'dark' : 'coat');
  const partOf = (/** @type {string} */ kind, /** @type {string} */ ramp, /** @type {number} */ far) => {
    const nm = NAMES[kind] + (PAIRED.has(kind) ? (far ? 'Far' : 'Near') : '') + (ramp === baseRamp(kind) ? '' : ramp[0].toUpperCase() + ramp.slice(1));
    if (!(nm in ids)) {
      if (!ramps[ramp]) throw new Error(`onFour: the row names the ramp '${ramp}', which its colors do not have (have: ${Object.keys(ramps).join(', ')})`);
      ids[nm] = Object.keys(ids).length + 1; parts[nm] = { ramp: ramps[ramp], dim: far && PAIRED.has(kind) ? 2 : 0 };
    }
    return ids[nm];
  };
  /** the part of each kind, near and far */
  const PT = new Int32Array(KN * 2);
  for (const k of Object.keys(K)) {
    if (k === 'horn' || k === 'lump' || k === 'extra' || (k === 'mane' && !mane) || (k === 'tail' && !tl) || (k === 'ear' && !er)) continue;
    for (let far = 0; far < 2; far++) PT[K[k] * 2 + far] = partOf(k, baseRamp(k), far);
  }
  for (const h of horns) h.part = partOf('horn', h.ramp, 0);
  for (const l of lumps) if (l.ramp) l.part = partOf('lump', l.ramp, 0);
  /** @type {any[][]} */ const marksOf = Array.from({ length: KN }, () => []);
  for (const m of row.marks ?? []) {
    for (const on of Array.isArray(m.on) ? m.on : [m.on]) for (const k of on === 'legs' ? ['fore', 'hind'] : on === 'body' ? ['trunk', 'neck'] : [on]) {
      if (!K[k]) throw new Error(`onFour: a mark on '${k}' (have: ${Object.keys(K).join(', ')}, legs, body)`);
      // fewer and wider bars, larger spots, where they would be under a px or two
      const run = k === 'trunk' ? len : k === 'neck' ? nLen : k === 'tail' ? tLen : k === 'fore' || k === 'hind' ? px(0.7) : hL * 2, every = m.bars ? m.bars.every * Math.max(1, Math.ceil(3.4 / (m.bars.every * run) - 0.15)) : 0;
      marksOf[K[k]].push({ s0: m.s?.[0] ?? -9, s1: m.s?.[1] ?? 9, b0: m.b?.[0] ?? -9, b1: m.b?.[1] ?? 9, near: m.ramp ? partOf(k, m.ramp, 0) : 0, far: m.ramp ? partOf(k, m.ramp, 1) : 0, step: m.step ?? 0,
        every, duty: m.bars?.duty ?? 0.5, skew: m.bars?.skew ?? 0, size: m.spots ? Math.max(m.spots.size, 2.4 / H) : 0, share: m.spots?.share ?? 0.4, seed: m.spots?.seed ?? 1, wave: m.wave ?? 0, when: m.when ?? null });
    }
  }
  if (o.add) for (const nm of Object.keys(ramps)) partOf('extra', nm, 0);
  // eyes and nose are drawn over the body, but in colours it has: a stamp of it (../body/stamps.js) and a check of its colours find them
  const eyeC = row.eyeColor ?? 0x140c10, noseC = row.noseColor ?? 0x140c10, lidC = ramps[baseRamp('head')][0];
  parts.eyes = { ramp: [...new Set([eyeC, noseC, row.pupilColor ?? eyeC])] };

  // room for every pose: rearing, a neck stretched out, a tail straight back
  const reach = nLen + hL * 1.5 + mL, up = Math.max(px(1.05), shJ + D0) + reach * 0.8 + (horns.length ? px(0.4) : 0) + eLen;
  const GW = Math.ceil((len * 0.62 + Math.max(reach, tLen)) * 2) + 10, ox = GW >> 1, oy = Math.ceil(up + H * 0.3) + 5 - Math.ceil(H * 0.26), GH = oy + Math.ceil(H * 0.5) + 5, NC = GW * GH;
  const lit = o.tone === 'lit', inked = o.outline !== undefined && o.outline !== null;
  const li = o.light ?? [-0.6, -0.8];
  const fig = createFigure({ size: [GW, GH], outline: inked ? o.outline : 0x000000, ownLine: inked && o.ownLine, edge: o.edge, light: li, parts, root: [ox, oy], maxRects: Math.max(700, NC >> 3) });
  const G = fig.G, info = fig.info, order = new Uint8Array(fig.colors.length - 1);
  for (let k = 0; k < order.length; k++) order[k] = k + 1;
  const ll = Math.hypot(li[0], li[1]) || 1, LV = new Float64Array([(li[0] / ll) * 0.84, (li[1] / ll) * 0.84, 0.54]);

  // ===================================================================================================
  // scratch
  // ===================================================================================================

  const N = new Float64Array(NF * 320);
  let nN = 0;
  const ZB = new Float32Array(NC), NX = new Float32Array(NC), NY = new Float32Array(NC), NZ = new Float32Array(NC), SB = new Float32Array(NC), BB_ = new Float32Array(NC);
  const KB = new Uint8Array(NC), DB = new Uint8Array(NC), SO = new Uint8Array(NC), CB = new Uint8Array(NC), PO = new Uint8Array(NC), TN = new Int8Array(NC), MS = new Int8Array(NC), T2 = new Int8Array(NC), PB = new Uint8Array(NC);
  const box = new Int32Array([GW, GH, -1, -1]), blendK = Math.max(1, H * 0.07);
  let dry = false;
  const vec = new Float64Array(QV.SIZE), plant = new Float64Array(12).fill(NaN);
  /** places after a build: [px right, px up, px toward the viewer] from the root */
  const J = { head: new Float64Array(3), nose: new Float64Array(3), mouth: new Float64Array(3), poll: new Float64Array(3), neck: new Float64Array(3), withers: new Float64Array(3), back: new Float64Array(3), rump: new Float64Array(3), belly: new Float64Array(3), tail: new Float64Array(3), tailTip: new Float64Array(3),
    paws: [0, 1, 2, 3].map(() => new Float64Array(3)), legs: [0, 1, 2, 3].map(() => new Float64Array(12)), miss: new Float64Array(4), L: len, headR: hR, bodyU: 0, bodyV: 0, headU: 0, headV: 0, tailU: 0, tailV: 0, backV: 0 };
  // yaw … paw: what this body reads. mode and the rest: the record of the plain body, read only while `mode` is set
  const pose = { yaw: NaN, turn: 1, dx: 0, bob: 0, paw: new Float64Array(4),
    mode: '', stride: 0, halfStride: 0.27 * H, breath: 0, ear: 0, tail: 0, head: 0, look: 0, blink: 0, sy: 1, feet: new Float64Array(8), pitch: 0, lift: 0 };
  // the frame of this build: yaw, side (1 while the + side is the near one), the trunk's angle, the head's axes
  const F = { yaw: 0, side: 1, th: 0 }, HF = new Float64Array(9), HO = new Float64Array(NT), YW = new Float64Array(NT), SP = new Float64Array(NT * 3), IK = new Float64Array(4);
  // GROUND THAT IS NOT LEVEL (on): px it lies over (+) or under (−) the root's row in every column of the grid. An end of the trunk goes with
  // the ground round it evened out, so a stone under one foot does not shake the back
  const LEVEL_ = new Float64Array(GW), SOIL = new Float64Array(GW), RISE = new Float64Array(2), wide = Math.max(1, Math.round(H * 0.3));
  let GB = LEVEL_;
  /** in a leap: the ground the shadow falls on, for the feet go by a line of their own */
  const FLOOR = new Float64Array(GW); let aloft = false;
  /** the same two past the ends of the grid, where a long shadow still falls: what `on` was given, and the root's place then */
  const FAR = { soil: /** @type {any} */ (null), floor: /** @type {any} */ (null), x: 0, y: 0, row: 0 };
  /** px the ground of a shadow lies over the root's row, u px right of it; where there is none: far down. A path over land seen in depth (formLand walk) tells of
   *  the ground along itself: what lies beside the feet goes on level there */
  const shadeOn = (/** @type {number} */ u) => {
    const f = aloft ? FAR.floor : FAR.soil, c = ox + (f && f.size ? Math.max(BASE[0], Math.min(BASE[1], u)) : u);
    if (c >= 0 && c < GW) return (aloft ? FLOOR : GB)[c];
    const y = typeof f === 'number' ? f * (c - ox) : f ? f(FAR.x + c - ox) - (aloft ? FAR.row : FAR.y) : 0;
    return y === y ? -Math.round(y) : -1e4;
  };
  const column = (/** @type {number} */ u) => { const c = ox + Math.round(pose.dx + u); return c < 0 ? 0 : c > GW - 1 ? GW - 1 : c; };
  const under = (/** @type {number} */ u) => GB[column(u)];
  function evened(/** @type {number} */ u) {
    let a = 0, n = 0;
    for (let c = column(u), d = -wide; d <= wide; d++) { const q = c + d, w = wide + 1 - (d < 0 ? -d : d); if (q >= 0 && q < GW) { a += GB[q] * w; n += w; } }
    return Math.round(a / n);
  }
  /**
   * Stand on ground that is not level, until told otherwise.
   * @param {((x: number) => number) | number | null | undefined} terrain the row of the ground at world column x; a number: rows it falls for each px to the right; null: level
   * @param {number} [x] the root's column @param {((x: number) => number) | null} [ground] while the body flies along `terrain`: the ground its shadow
   * falls on @param {number} [row] … and the root's row then @returns {number} the row the root stands on
   */
  function on(terrain, x = 0, ground = null, row = 0) {
    aloft = ground !== null;
    if (ground) for (let c = 0; c < GW; c++) { const y = ground(Math.round(x) + c - ox); FLOOR[c] = y === y ? row - Math.round(y) : -1e4; }
    FAR.floor = ground; FAR.row = row; FAR.soil = terrain; FAR.x = Math.round(x);
    if (terrain === null || terrain === undefined) { GB = LEVEL_; return 0; }
    const even = typeof terrain === 'number', rx = Math.round(x), y0 = even ? 0 : Math.round(terrain(rx));
    if (y0 !== y0) throw new Error(`onFour: ground(${rx}) is no row`);
    for (let c = 0; c < GW; c++) { const y = even ? terrain * (c - ox) : terrain(rx + c - ox) - y0; SOIL[c] = y === y ? -Math.round(y) : c ? SOIL[c - 1] : 0; }
    GB = SOIL; FAR.y = y0; return y0;
  }

  // ===================================================================================================
  // px: soft tubes and thin bars into a depth buffer that keeps the normal of every px
  // ===================================================================================================

  function clear() {
    for (let y = box[1]; y <= box[3]; y++) KB.fill(0, y * GW + box[0], y * GW + box[2] + 1);
    box[0] = GW; box[1] = GH; box[2] = -1; box[3] = -1;
  }

  /** A tube with round ends from node a to node b. The nodes hold the numbers, so no float crosses the call.
   *  @param {number} a @param {number} b @param {number} kind @param {number} dim steps darker @param {number} soft 1 = it melts into what lies beside it
   *  @param {number} chain pieces of one chain share the sphere between them, so they meet hard @param {number} part 0, or the figure part it is painted as */
  function tube(a, b, kind, dim, soft, chain, part) {
    if (dry) return;
    const A = a * NF, B = b * NF, r0 = N[A + R_], r1 = N[B + R_], q = (N[A + Q_] + N[B + Q_]) * 0.5, e = 1 - q * q, lx = N[A + LX], ly = N[A + LY], lz = N[A + LZ];
    // a slice is a ball squeezed along the axis across the body: how wide, high and deep it looks from here
    const kx = Math.sqrt(Math.max(0.02, 1 - lx * lx * e)), ky = Math.sqrt(Math.max(0.02, 1 - ly * ly * e)), kz = Math.sqrt(Math.max(0.02, 1 - lz * lz * e)), ikx = 1 / kx, iky = 1 / ky, ikz = 1 / kz;
    const x0 = N[A + X_], y0 = N[A + Y_], z0 = N[A + Z_], x1 = N[B + X_], y1 = N[B + Y_], z1 = N[B + Z_], dx = (x1 - x0) * ikx, dy = (y1 - y0) * iky, L = Math.sqrt(dx * dx + dy * dy), long = L > 1e-6;
    const ux = long ? dx / L : 1, uy = long ? dy / L : 0;
    let cb = long ? (r0 - r1) / L : 0;
    const one = cb >= 0.98 ? 0 : cb <= -0.98 ? 1 : -1;                     // one ball holds the other
    cb = cb < -0.98 ? -0.98 : cb > 0.98 ? 0.98 : cb;
    const ca = Math.sqrt(1 - cb * cb), dz = (z1 - z0) * ikz, near = dz > 0 ? 1 : 0, L2 = L * L, H2 = L2 + dz * dz, lean = Math.abs(dz) > L * 0.12, endOn = Math.abs(dz) > L * 0.7;
    const xa = Math.max(1, Math.floor(Math.min(x0 - r0 * kx, x1 - r1 * kx))), xb = Math.min(GW - 2, Math.ceil(Math.max(x0 + r0 * kx, x1 + r1 * kx)));
    const ya = Math.max(1, Math.floor(Math.min(y0 - r0 * ky, y1 - r1 * ky))), yb = Math.min(GH - 2, Math.ceil(Math.max(y0 + r0 * ky, y1 + r1 * ky)));
    if (xb < xa || yb < ya) return;
    const s0 = N[A + S_], s1 = N[B + S_], vx = N[A + UX], vy = N[A + UY], vz = N[A + UZ], wx = N[B + UX] - vx, wy = N[B + UY] - vy, wz = N[B + UZ] - vz;
    let hit = 0;
    for (let y = ya; y <= yb; y++) {
      const py = (y + 0.5 - y0) * iky, rw = y * GW;
      for (let x = xa; x <= xb; x++) {
        const qx = (x + 0.5 - x0) * ikx, al = qx * ux + py * uy, pe = Math.abs(qx * uy - py * ux);
        // which ball of the sweep has its front here: the cone's own, pushed toward the end that comes forward
        let t = one >= 0 ? one : long ? (al - (pe * cb) / ca) / L : near;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        if (one < 0 && long) {
          const rt = r0 + (r1 - r0) * t, g = -rt * cb, q2 = rt * rt - pe * pe;
          if (q2 > 0) {
            let w = -g;
            if (lean) { const di = q2 * H2 - g * g * L2; if (di > 0) w = (-g * L2 - dz * Math.sqrt(di)) / H2; }
            let tt = (al - w) / L; tt = tt < 0 ? 0 : tt > 1 ? 1 : tt;
            const fx = qx - tt * dx, fy = py - tt * dy, fr = r0 + (r1 - r0) * tt;
            if (fx * fx + fy * fy <= fr * fr) t = tt;
          }
        }
        let ex = qx - t * dx, ey = py - t * dy, r = r0 + (r1 - r0) * t, d2 = ex * ex + ey * ey, z = -1e9;
        if (d2 <= r * r) z = z0 + (z1 - z0) * t + Math.sqrt(r * r - d2) * kz;
        if (endOn) {
          const rn = near ? r1 : r0, fx = qx - near * dx, fy = py - near * dy, f2 = fx * fx + fy * fy;
          if (f2 <= rn * rn) { const zn = (near ? z1 : z0) + Math.sqrt(rn * rn - f2) * kz; if (zn > z) { z = zn; t = near; ex = fx; ey = fy; r = rn; d2 = f2; } }
        }
        if (z < -1e8 || oy + 0.5 - y + slant * z < GB[x]) continue;         // flesh lies flat on the ground: nothing shows under it
        const c = rw + x, nw = Math.sqrt(Math.max(0, 1 - d2 / (r * r)));
        let nx = (ex / r) * ikx, ny = (ey / r) * iky, nz = nw * ikz;
        { const m = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz || 1); nx *= m; ny *= m; nz *= m; }
        const s = s0 + (s1 - s0) * t, bk = 0.5 - 0.5 * ((ex / r) * (vx + wx * t) - (ey / r) * (vy + wy * t) + nw * (vz + wz * t));
        if (KB[c] !== 0) {
          const zo = ZB[c];
          if (soft && SO[c] && CB[c] !== chain) {
            const h = 0.5 + (0.5 * (z - zo)) / blendK;
            if (h <= 0) continue;
            if (h < 1) {
              const g = 1 - h, mx = NX[c] * g + nx * h, my = NY[c] * g + ny * h, mw = NZ[c] * g + nz * h, m = 1 / Math.sqrt(mx * mx + my * my + mw * mw || 1);
              ZB[c] = zo * g + z * h + blendK * h * g; NX[c] = mx * m; NY[c] = my * m; NZ[c] = mw * m;
              if (h > 0.5) { KB[c] = kind; SB[c] = s; BB_[c] = bk; DB[c] = dim; CB[c] = chain; PO[c] = part; }
              continue;
            }
          } else if (z <= zo) continue;
        }
        KB[c] = kind; ZB[c] = z; NX[c] = nx; NY[c] = ny; NZ[c] = nz; SB[c] = s; BB_[c] = bk; DB[c] = dim; SO[c] = soft; CB[c] = chain; PO[c] = part; hit = 1;
      }
    }
    if (hit) { if (xa < box[0]) box[0] = xa; if (ya < box[1]) box[1] = ya; if (xb > box[2]) box[2] = xb; if (yb > box[3]) box[3] = yb; }
  }

  /** A thin limb: a bar of whole px from node to node, so it keeps its width while it swings
   *  @param {number} a @param {number} b @param {number} kind @param {number} dim @param {number} chain @param {number} part @param {number} toe 1 = node b is a toe: its upper corner is rounded off */
  function bar(a, b, kind, dim, chain, part, toe) {
    if (dry) return;
    const A = a * NF, B = b * NF, x0 = N[A + X_], y0 = N[A + Y_], z0 = N[A + Z_], x1 = N[B + X_], y1 = N[B + Y_], z1 = N[B + Z_];
    const dx = x1 - x0, dy = y1 - y0, tall = Math.abs(dy) >= Math.abs(dx), s0 = N[A + S_], s1 = N[B + S_], p0 = tall ? y0 : x0, p1 = tall ? y1 : x1, lo = Math.min(p0, p1), hi = Math.max(p0, p1), flat = Math.abs(p1 - p0) < 1e-6;
    const r0 = N[A + R_] * across(A, tall), r1 = N[B + R_] * across(B, tall);
    const from = Math.floor(lo + 0.01), to = Math.max(from, Math.ceil(hi - 0.01) - 1), end = toe && to - from > 2 && !tall ? (dx > 0 ? to : from) : -1;
    for (let i = from; i <= to; i++) {
      let t = flat ? 0 : (i + 0.5 - p0) / (p1 - p0); t = t < 0 ? 0 : t > 1 ? 1 : t;
      const r = r0 + (r1 - r0) * t, w = Math.max(1, Math.round(r * 2)), e0 = Math.round((tall ? x0 + dx * t : y0 + dy * t) - w / 2), zc = z0 + (z1 - z0) * t, z = zc + r * 0.8, s = s0 + (s1 - s0) * t;
      for (let k = i === end && w > 1 ? 1 : 0; k < w; k++) {
        const x = tall ? e0 + k : i, y = tall ? i : e0 + k;
        if (x < 1 || y < 1 || x > GW - 2 || y > GH - 2 || oy + 0.5 - y + slant * zc < GB[x]) continue;
        const c = y * GW + x;
        if (KB[c] !== 0 && z <= ZB[c]) continue;
        const f = w === 1 ? 0 : (((k + 0.5) / w) * 2 - 1) * 0.9;
        KB[c] = kind; ZB[c] = z; NX[c] = tall ? f : 0; NY[c] = tall ? 0 : f; NZ[c] = Math.sqrt(1 - f * f); SB[c] = s; BB_[c] = 0.5 - 0.5 * f; DB[c] = dim; SO[c] = 0; CB[c] = chain; PO[c] = part;
        if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y;
      }
    }
  }

  /** what of its radius the node at A shows along a row (tall) or down a column of the picture: less where it is seen edge-on */
  const across = (/** @type {number} */ A, /** @type {boolean} */ tall) => { const q = N[A + Q_], l = N[A + (tall ? LX : LY)]; return q === 1 ? 1 : Math.sqrt(Math.max(0.02, 1 - l * l * (1 - q * q))); };

  const CL = new Int32Array(4);
  /** px a thin leg has ahead of the bone's own px and behind it at place k of its form, into CL[at], CL[at + 1]. c, s: how much of its depth and of its width the picture shows
   *  @param {any} L @param {number} k @param {number} c @param {number} s @param {number} at */
  function cells(L, k, c, s, at) {
    const r = L.fr[k], o = L.fo[k], w = r * L.fq[k] * s, a = Math.sqrt(((r + o) * c) ** 2 + w * w), b = Math.sqrt(((r - o) * c) ** 2 + w * w), n = Math.max(1, Math.round(a + b)), q = clamp(Math.round((b - a + n - 1) / 2), 0, n - 1);
    CL[at] = n - 1 - q; CL[at + 1] = q;
  }
  /** one px of a thin leg: f -0.9 … 0.9 across it, `tall` where it runs down the picture */
  function speck(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ zc, /** @type {number} */ r, /** @type {number} */ f, /** @type {boolean} */ tall, /** @type {number} */ s, /** @type {number} */ kind, /** @type {number} */ dim, /** @type {number} */ chain) {
    if (x < 1 || y < 1 || x > GW - 2 || y > GH - 2 || oy + 0.5 - y + slant * zc < GB[x]) return;
    const c = y * GW + x, z = zc + r * 0.8;
    if (KB[c] !== 0 && z <= ZB[c]) return;
    KB[c] = kind; ZB[c] = z; NX[c] = tall ? f : 0; NY[c] = tall ? 0 : f; NZ[c] = Math.sqrt(1 - f * f); SB[c] = s; BB_[c] = 0.5 - 0.5 * f; DB[c] = dim; SO[c] = 0; CB[c] = chain; PO[c] = 0;
    if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y;
  }
  /**
   * A thin part of a leg, between places k and k + 1 of its form: so many whole px ahead of the bone and so many behind it, row by row (column
   * by column where it lies flat). Both edges are clean, and it keeps its width while it swings.
   * @param {Float64Array} P the joints @param {any} L @param {number} k @param {number} kind @param {number} dim @param {number} chain @param {number} cy @param {number} sy
   */
  function shank(P, L, k, kind, dim, chain, cy, sy) {
    if (dry) return;
    const j = Math.min(2, Math.floor(L.ft[k])), A = j * 3, g0 = L.ft[k] - j, g1 = L.ft[k + 1] - j, dX = P[A + 3] - P[A], dY = P[A + 4] - P[A + 1], dW = P[A + 5] - P[A + 2];
    place(nN, P[A] + dX * g0, P[A + 1] + dY * g0, P[A + 2] + dW * g0); place(nN + 1, P[A] + dX * g1, P[A + 1] + dY * g1, P[A + 2] + dW * g1);
    const M = nN * NF, x0 = N[M], y0 = N[M + Y_], z0 = N[M + Z_], x1 = N[M + NF], y1 = N[M + NF + Y_], z1 = N[M + NF + Z_], dx = x1 - x0, dy = y1 - y0, ax = dx < 0 ? -dx : dx, ay = dy < 0 ? -dy : dy, tall = ay >= ax;
    // ahead of the bone is right or left of it, or over or under it; a bone on the slant is cut wider by a row
    const nu = BN[j * 2] * cy, side = tall ? (nu < 0 ? -1 : 1) : BN[j * 2 + 1] > 0 ? -1 : 1, most = tall ? ay : ax, k_ = 1 + (Math.sqrt(dx * dx + dy * dy) / Math.max(most, 1e-6) - 1) * 0.6, c = (tall ? (cy < 0 ? -cy : cy) : 1) * k_, s = tall ? (sy < 0 ? -sy : sy) : 0;
    cells(L, k, c, s, 0); cells(L, k + 1, c, s, 2);
    const p0 = tall ? y0 : x0, p1 = tall ? y1 : x1, lo = Math.min(p0, p1), hi = Math.max(p0, p1), from = Math.floor(lo + 0.01), to = Math.max(from, Math.ceil(hi - 0.01) - 1), s0 = j === 0 ? 0.36 * g0 : j === 1 ? 0.36 + 0.34 * g0 : 0.7 + 0.24 * g0, s1 = j === 0 ? 0.36 * g1 : j === 1 ? 0.36 + 0.34 * g1 : 0.7 + 0.24 * g1;
    for (let i = from; i <= to; i++) {
      const t = most < 1e-6 ? 0 : clamp((i + 0.5 - p0) / (p1 - p0), 0, 1), up_ = Math.round(CL[0] + (CL[2] - CL[0]) * t), dn = Math.round(CL[1] + (CL[3] - CL[1]) * t), w = up_ + dn + 1, zc = z0 + (z1 - z0) * t, r = L.fr[k] + (L.fr[k + 1] - L.fr[k]) * t;
      // (counted from the bone toward its front, so that a body facing left has the px of one facing right)
      const q = Math.round(((tall ? x0 + dx * t - ox : y0 + dy * t - oy) - 0.5) * side);
      for (let e = -dn; e <= up_; e++) { const at = side * (q + e), f = w === 1 ? 0 : (((e + dn + 0.5) / w) * 2 - 1) * 0.9 * side; speck(tall ? ox + at : i, tall ? i : oy + at, zc, r, f, tall, s0 + (s1 - s0) * t, kind, dim, chain); }
    }
  }
  /** a thin joint: a block of whole px that closes the corner between its two bones @param {Float64Array} P @param {any} L @param {number} k @param {number} kind @param {number} dim @param {number} chain @param {number} cy @param {number} sy */
  function knob(P, L, k, kind, dim, chain, cy, sy) {
    if (dry) return;
    const j = L.ft[k], A = j * 3, S = j * 2; place(nN, P[A], P[A + 1], P[A + 2]);
    let nu = BN[S - 2] + (j < 3 ? BN[S] : 0), nv = BN[S - 1] + (j < 3 ? BN[S + 1] : 0); nu *= cy;
    const M = nN * NF, lies = Math.abs(nv) > Math.abs(nu), c = lies ? 1 : cy < 0 ? -cy : cy, s = lies ? 0 : sy < 0 ? -sy : sy, side = lies ? (nv > 0 ? -1 : 1) : nu < 0 ? -1 : 1;
    cells(L, k, c, s, 0);
    const up_ = CL[0], dn = CL[1], w = up_ + dn + 1, h = Math.max(1, w - 1), q = Math.round((lies ? N[M + Y_] - oy - 0.5 : N[M] - ox - 0.5) * side), o0 = Math.round((lies ? N[M] - ox - 0.5 : N[M + Y_] - oy - 0.5) - (h - 1) / 2), cut = w > 3;
    for (let e = -dn; e <= up_; e++) for (let g = 0; g < h; g++) {
      if (cut && (e === -dn || e === up_) && (g === 0 || g === h - 1)) continue;
      const at = side * (q + e), f = w === 1 ? 0 : (((e + dn + 0.5) / w) * 2 - 1) * 0.9 * side;
      speck(lies ? ox + o0 + g : ox + at, lies ? oy + at : oy + o0 + g, N[M + Z_] + 0.01, L.fr[k], f, !lies, j === 1 ? 0.36 : j === 2 ? 0.7 : 0.94, kind, dim, chain);
    }
  }

  /**
   * A foot: its outline over the sole, turned by p about the last joint (node m). It stands on whole px; seen from the front or from
   * behind it is as wide as the row says, and `toes` part it.
   * @param {number} m @param {any} L @param {number} cy @param {number} sy the way the leg points @param {number} p @param {number} dim @param {number} chain
   */
  function sole(m, L, cy, sy, p, dim, chain) {
    if (dry) return;
    // (on whole px, and so that a pair of feet are mirror images)
    const M = m * NF, off = N[M + X_] - ox - 0.5, rf = L.high * 0.5, X0 = ox + 0.5 + (off < 0 ? -Math.round(-off) : Math.round(off)), Y0 = Math.round(N[M + Y_] + rf) - rf, Z0 = N[M + Z_], su = L.su, sh = L.sh, n = su.length, u0 = su[0], u1 = su[n - 1], len = u1 - u0, as = sy < 0 ? -sy : sy, ac = cy < 0 ? -cy : cy, facing = ac < 0.45;
    const cp = Math.cos(p), sp = Math.sin(p), um = (u0 + u1) / 2, wide = Math.sqrt(len * len * cy * cy + L.wide * L.wide * sy * sy), kx = (wide / Math.max(0.1, len)) * (cy < 0 ? -1 : 1), mx = um * cy;
    const ext = Math.max(wide, len) + L.high + 2, xa = Math.max(1, Math.floor(X0 + mx - ext)), xb = Math.min(GW - 2, Math.ceil(X0 + mx + ext)), ya = Math.max(1, Math.floor(Y0 - ext)), yb = Math.min(GH - 2, Math.ceil(Y0 + ext));
    // from the front: what the toe or the heel hangs down, and how much of the foot lies nearer than the joint
    const hang = facing ? Math.min(0, (sy > 0 ? u1 : -u0) * sp) : 0, reach = facing ? (sy > 0 ? u1 : -u0) * as : 0, cut = facing && wide > 3.4 && L.high > 1, tl = L.toes > 1 && (facing ? wide > 4.4 : len > 7.4) ? (L.toes > 2 ? 0.32 : 0.42) * len : 0;
    let hit = 0;
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
      const dx = x + 0.5 - X0, up_ = Y0 - y - 0.5; let u = 0, h = 0, top = L.high, w = Z0, split = false;
      if (facing) {
        const e = dx / wide; if (e < -0.5 || e > 0.5) continue;
        h = up_ + rf * cp + slant * reach - hang; top = L.high * cp - hang + slant * reach; w = Z0 + reach;
        if (h < 0 || h >= top || (cut && top - h < 1 && (e < -0.5 + 1 / wide || e > 0.5 - 1 / wide))) continue;
        if (tl > 0 && h < top * 0.6) { const g = (e + 0.5) * L.toes, q = Math.round(g); split = q > 0 && q < L.toes && Math.abs(g - q) * (wide / L.toes) <= 0.5; }
      } else {
        const a = (dx - mx) / kx + um, v = up_ + slant * a * sy; u = a * cp + v * sp; h = v * cp - a * sp + rf;
        if (u < u0 - 1e-6 || u > u1 + 1e-6 || h < 0) continue;
        let i = 0; while (i < n - 2 && u > su[i + 1]) i++;
        top = Math.max(1, sh[i] + (sh[i + 1] - sh[i]) * clamp((u - su[i]) / (su[i + 1] - su[i] || 1), 0, 1));
        if (h >= top || (L.block && len > 3 && top > 1.5 && h > top - 1 && u > u1 - 1)) continue;
        w = Z0 + a * sy;
        if (tl > 0 && h < top * 0.55) { const g = (u1 - u) / tl; split = L.toes > 2 ? Math.abs(g - 0.45) * tl <= 0.5 || Math.abs(g - 1) * tl <= 0.5 : Math.abs(g - 1) * tl <= 0.5; }
      }
      if (oy + 0.5 - y + slant * w < GB[x]) continue;
      const c = y * GW + x, z = w + L.r[3] * 0.8;
      if (KB[c] !== 0 && z <= ZB[c]) continue;
      const f = top <= 1 ? 0 : (1 - (2 * h) / top) * 0.9, s = 0.95 + 0.05 * clamp((u - u0) / Math.max(1, len), 0, 1);
      KB[c] = K.foot; ZB[c] = z; NX[c] = 0; NY[c] = split ? 0.9 : f; NZ[c] = split ? 0.43 : Math.sqrt(1 - f * f); SB[c] = s; BB_[c] = 0.5 - 0.5 * f; DB[c] = dim; SO[c] = 0; CB[c] = chain; PO[c] = 0; hit = 1;
      if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y;
    }
    return hit;
  }

  const BN = new Float64Array(6);
  /**
   * The flesh of leg i on its joints (nodes n0 … n0 + 3): thick, thin and knob, ahead of the bones and behind them. The upper parts melt
   * into the body; what is thin is drawn in whole px.
   * @param {number} i @param {number} n0 @param {any} L @param {number} kind @param {number} dim @param {number} chain @param {number} cy @param {number} sy
   */
  function flesh(i, n0, L, kind, dim, chain, cy, sy) {
    const P = J.legs[i], n = L.ft.length, first = nN;
    // the side of each bone that looks ahead, as the leg stands: it turns with the bone
    for (let j = 0; j < 3; j++) { const A = j * 3, du = (P[A + 3] - P[A]) * cy + (P[A + 5] - P[A + 2]) * sy, dv = P[A + 4] - P[A + 1], m = Math.sqrt(du * du + dv * dv); if (m < 0.2) { BN[j * 2] = 1; BN[j * 2 + 1] = 0; } else { BN[j * 2] = -dv / m; BN[j * 2 + 1] = du / m; } }
    for (let k = 0; k < n; k++) {
      const t = L.ft[k], j = t >= 3 ? 2 : Math.floor(t), g = t - j, A = j * 3, M = (first + k) * NF; let nu = BN[j * 2], nv = BN[j * 2 + 1];
      if (g < 0.02 && j > 0) { nu += BN[j * 2 - 2]; nv += BN[j * 2 - 1]; const m = Math.sqrt(nu * nu + nv * nv) || 1; nu /= m; nv /= m; }
      const off = L.fo[k];
      place(first + k, P[A] + (P[A + 3] - P[A]) * g + nu * off * cy, P[A + 1] + (P[A + 4] - P[A + 1]) * g + nv * off, P[A + 2] + (P[A + 5] - P[A + 2]) * g + nu * off * sy);
      N[M + R_] = L.fr[k]; N[M + Q_] = L.fq[k]; for (let q = LX; q <= UZ; q++) N[M + q] = N[n0 * NF + q]; N[M + S_] = j === 0 ? 0.36 * g : j === 1 ? 0.36 + 0.34 * g : 0.7 + 0.24 * g;
    }
    nN = first + n;
    for (let k = 0; k < n - 1; k++) {
      const t = L.ft[k], most = Math.max(L.fr[k], L.fr[k + 1]);
      if (t >= 1 && most < (t < 2 ? 2.1 : 2.6)) { shank(P, L, k, kind, dim, chain, cy, sy); if (t === Math.floor(t)) knob(P, L, k, kind, dim, chain, cy, sy); }
      else tube(first + k, first + k + 1, kind, dim, t < 2 ? 1 : 0, chain, 0);
    }
  }
  // ===================================================================================================
  // the skeleton of a pose
  // ===================================================================================================

  /** node i at a place of the world: px right, up and toward the viewer from the root */
  function place(/** @type {number} */ i, /** @type {number} */ X, /** @type {number} */ Y, /** @type {number} */ W) { const O = i * NF; N[O] = ox + 0.5 + pose.dx + X; N[O + Y_] = oy + 1 - Y + slant * W; N[O + Z_] = W; }
  /** the place of node i back in world px, into out */
  function tell(/** @type {number} */ i, /** @type {Float64Array} */ out, /** @type {number} */ at) { const O = i * NF; out[at] = N[O] - ox - 0.5; out[at + 1] = oy + 1 - N[O + Y_] + slant * N[O + Z_]; out[at + 2] = N[O + Z_]; }

  /** Two bones from (0, 0) to (IK[0], IK[1]). bend 1: the joint lies ahead. Leaves the two directions in IK[2] and IK[3] and the px it falls short in IK[0]
   *  @param {number} l1 @param {number} l2 @param {number} bend */
  function two(l1, l2, bend) {
    const x = IK[0], y = IK[1], hi = (l1 + l2) * 0.9995, lo = Math.abs(l1 - l2) * 1.002 + 1e-4, a = Math.atan2(y, x);
    let d = Math.sqrt(x * x + y * y);
    const over = d > hi ? d - hi : 0;
    d = d < lo ? lo : d > hi ? hi : d;
    IK[2] = a + bend * Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)); IK[3] = a - bend * Math.acos(clamp((l2 * l2 + d * d - l1 * l1) / (2 * l2 * d), -1, 1)); IK[0] = over;
  }

  const TOP = new Float64Array(3), UPS = new Float64Array(3 * (NT - iSh));
  function lay() {
    const v = vec;
    if (!dry) clear();
    F.yaw = pose.yaw === pose.yaw ? pose.yaw : Math.acos(clamp(pose.turn, -1, 1)); F.side = Math.cos(F.yaw) >= -1e-9 ? 1 : -1;
    spine(v);
    // which side is the back: past the shoulders the neck's, however it is held; at the root of a neck held low the trunk's
    const na = nA0 + v[QV.NECK] + (F.th - th0) * 0.5, nx = -Math.sin(na) * Math.cos(YW[NT - 1]), ny = Math.cos(na), nz = -Math.sin(na) * Math.sin(YW[NT - 1]);
    const low = clamp((0.35 - na + F.th) / 0.7, 0, 1);
    for (let q = 0; q < 3; q++) { const n = q === 0 ? nx : q === 1 ? ny : nz; TOP[q] = n + (N[iSh * NF + UX + q] - n) * low; }
    for (let i = iSh + 1; i < NT; i++) for (let q = 0; q < 3; q++) { UPS[(i - iSh) * 3 + q] = N[i * NF + UX + q]; N[i * NF + UX + q] = q === 0 ? nx : q === 1 ? ny : nz; }
    for (let i = 0; i < NT - 1; i++) tube(i, i + 1, K.trunk, 0, 1, 1, 0);
    for (let i = iSh + 1; i < NT; i++) for (let q = 0; q < 3; q++) N[i * NF + UX + q] = UPS[(i - iSh) * 3 + q];
    nN = NT;
    for (let k = 0; k < lumps.length; k++) if (lumps[k].of === 'trunk') { for (let e = 0; e < 2; e++) onSpine(nN + e, lumps[k].ab[e][0], lumps[k].ab[e][1], lumps[k].r[e], lumps[k].q, lumps[k].s[e]); tube(nN, nN + 1, lumps[k].kind, 0, 1, 40 + k, lumps[k].part); nN += 2; }
    onSpine(nN, D0, TB[iSh] + TR[iSh], 1, 1, 0); tell(nN, J.withers, 0);
    onSpine(nN, D0 * 0.5, TB[NT >> 1] + TR[NT >> 1], 1, 1, 0); tell(nN, J.back, 0);
    onSpine(nN, D0 * 0.5, TB[NT >> 1] - TR[NT >> 1], 1, 1, 0); tell(nN, J.belly, 0);
    onSpine(nN, TA[1], TB[1] + TR[1], 1, 1, 0); tell(nN, J.rump, 0);
    for (let i = 0; i < 4; i++) leg(i);
    if (tl) tail();
    neck();
  }

  /** where the trunk lies: the hips and the shoulders at their heights, the line between them, and how it bends */
  function spine(/** @type {Float64Array} */ v) {
    const roll = v[QV.ROLL] * F.side, cr = Math.cos(roll), sr = Math.sin(roll), arch = px(v[QV.ARCH]), bend = v[QV.BEND] * F.side;
    // the line gets shorter when the back is rounded or tucked in
    const D = D0 * (1 - v[QV.TUCK]) * (1 - Math.min(0.2, (Math.abs(arch) / D0) * 0.5)), k = D / D0;
    let th = th0, vP = hipJ, vS = shJ;
    const flat = GB === LEVEL_, way = Math.cos(F.yaw);
    RISE[0] = RISE[1] = 0;
    for (let it = 0; it < 4; it++) {
      // the height at which each half of the trunk just rests on the ground
      const c = Math.cos(th), s = Math.sin(th), ly = sr * c, u0 = hipU0 + px(v[QV.SHIFT]) + (1 - v[QV.ANCHOR]) * (h0 - D * c);
      if (!flat) { RISE[0] = evened(u0 * way); RISE[1] = evened((u0 + D * c) * way); }
      let lh = -1e9, ls = -1e9;
      for (let i = 0; i < NT; i++) {
        const t = TA[i] / D0, w = arch * (t < 0 ? 4 * t : t > 1 ? 4 - 4 * t : 4 * t * (1 - t)), q = TQ[i], e = TR[i] * Math.sqrt(1 - ly * ly * (1 - q * q)) - (TB[i] + w) * c * cr;
        const g = flat ? 0 : under((u0 + TA[i] * k * c) * way);
        if (SS[i] < 0.36) { const l = e - TA[i] * k * s + g - RISE[0]; if (l > lh) lh = l; } else if (SS[i] > 0.7) { const l = e - (TA[i] - D0) * k * s + g - RISE[1]; if (l > ls) ls = l; }
      }
      vP = lh * (1 - v[QV.HIP]) + hipJ * v[QV.HIP]; vS = ls * (1 - v[QV.CHEST]) + shJ * v[QV.CHEST];
      th = Math.asin(clamp((vS - vP + RISE[1] - RISE[0]) / D, -0.99, 0.99));
    }
    F.th = th; vP += pose.bob + RISE[0];
    const c = Math.cos(th), s = Math.sin(th), uP = hipU0 + px(v[QV.SHIFT]) + (1 - v[QV.ANCHOR]) * (h0 - D * c), br = Math.round(v[QV.BREATH] * Math.max(1, H * 0.03));
    const tb = th - (th - th0) * 0.62, cb = Math.cos(tb), sb = Math.sin(tb);
    for (let i = 0; i < NT; i++) { const t = clamp(TA[i] / D0, 0, 1), q = Math.min(TA[i], D0) * k, past = Math.max(0, TA[i] - D0) * k; YW[i] = F.yaw + bend * (t * t * (3 - 2 * t) - 0.5); HO[i] = uP + q * c + past * cb; }
    // the plan: from slice to slice in the way the body points there; the root stays where it is
    let X = 0, W = 0, rx = 0, rz = 0, found = false;
    SP[0] = 0; SP[2] = 0;
    for (let i = 1; i < NT; i++) {
      const m = (YW[i] + YW[i - 1]) * 0.5, d = HO[i] - HO[i - 1], cx = Math.cos(m), sx = Math.sin(m);
      if (!found && HO[i] >= 0) { rx = X - HO[i - 1] * cx; rz = W - HO[i - 1] * sx; found = true; }
      X += d * cx; W += d * sx; SP[i * 3] = X; SP[i * 3 + 2] = W;
    }
    for (let i = 0; i < NT; i++) {
      const t = TA[i] / D0, a0 = th + Math.atan((arch * (t < 0 ? 4 : t > 1 ? -4 : 4 - 8 * t)) / D), w = arch * (t < 0 ? 4 * t : t > 1 ? 4 - 4 * t : 4 * t * (1 - t));
      // the breast hangs from the neck: it follows a steep trunk only part of the way
      const past = t > 1 ? (TA[i] - D0) * k : 0, a = past > 0 ? a0 - (th - th0) * 0.62 : a0;
      const cy = Math.cos(YW[i]), sy = Math.sin(YW[i]), ca = Math.cos(a), sa = Math.sin(a), ex = -sa * cy, ey = ca, ez = -sa * sy, O = i * NF;
      // across, and toward the back; a roll turns the belly to the viewer
      N[O + LX] = -sy * cr + ex * sr; N[O + LY] = ey * sr; N[O + LZ] = cy * cr + ez * sr;
      N[O + UX] = ex * cr + sy * sr; N[O + UY] = ey * cr; N[O + UZ] = ez * cr - cy * sr;
      SP[i * 3] -= rx; SP[i * 3 + 1] = vP + Math.min(TA[i], D0) * k * s + past * sb; SP[i * 3 + 2] -= rz;
      const off = TB[i] + w + br * 0.5;
      place(i, SP[i * 3] + N[O + UX] * off, SP[i * 3 + 1] + N[O + UY] * off, SP[i * 3 + 2] + N[O + UZ] * off);
      N[O + R_] = TR[i] + br * 0.5; N[O + Q_] = TQ[i]; N[O + S_] = SS[i];
    }
  }

  /** node i at (along, across) of the trunk's line, in the frame of the slice next to it */
  function onSpine(/** @type {number} */ i, /** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ r, /** @type {number} */ q, /** @type {number} */ s) {
    let k = 0;
    for (let j = 1; j < NT; j++) if (Math.abs(TA[j] - a) < Math.abs(TA[k] - a)) k = j;
    const O = k * NF, M = i * NF, da = a - TA[k], c = Math.cos(F.th) * da, cy = Math.cos(YW[k]), sy = Math.sin(YW[k]);
    place(i, SP[k * 3] + c * cy + N[O + UX] * b, SP[k * 3 + 1] + Math.sin(F.th) * da + N[O + UY] * b, SP[k * 3 + 2] + c * sy + N[O + UZ] * b);
    for (let j = LX; j <= UZ; j++) N[M + j] = N[O + j];
    N[M + R_] = r; N[M + Q_] = q; N[M + S_] = s;
  }

  const give = 0.05 * H;
  let strict = false;
  /** @param {number} i 0 front near, 1 front far, 2 rear near, 3 rear far */
  function leg(i) {
    const L = i < 2 ? FORE : HIND, fore = L.fore, k = fore ? iSh : iHip, O = k * NF, sd = (i & 1 ? -1 : 1) * F.side, cy = Math.cos(YW[k]), sy = Math.sin(YW[k]), zj = (fore ? shZ : hipZ) * sd;
    let jx = SP[k * 3] + N[O + LX] * zj, jy = SP[k * 3 + 1] + N[O + LY] * zj, jz = SP[k * 3 + 2] + N[O + LZ] * zj;
    // where the foot stands: planted in the world, or at home under the body + what the pose says. A bent body takes its feet along
    let fx = plant[i * 3], fy = plant[i * 3 + 1], fz = plant[i * 3 + 2];
    if (fx !== fx) {
      const u = (fore ? homeF : homeH) + px(vec[QV.FEET + i * 3]), w = sd * L.z + F.side * px(vec[QV.FEET + i * 3 + 2]), g = clamp(Math.abs(vec[QV.BEND]) / 0.8, 0, 1), c0 = Math.cos(F.yaw), s0 = Math.sin(F.yaw), jr = fore ? homeF - FORE.home : homeH - HIND.home;
      fx = (u * c0 - w * s0) * (1 - g) + (SP[k * 3] + (u - jr) * cy - w * sy) * g; fz = (u * s0 + w * c0) * (1 - g) + (SP[k * 3 + 2] + (u - jr) * sy + w * cy) * g; fy = px(vec[QV.FEET + i * 3 + 1]) + under(fx);
    }
    let roll = 0;
    const soil = under(fx);
    FOOT[i * 3] = fx; FOOT[i * 3 + 1] = fy; FOOT[i * 3 + 2] = fz;
    const rf = L.high * 0.5, flex = vec[QV.FLEX + i], l1 = L.l[0], l2 = L.l[1], l3 = L.l[2], t1 = L.t[0], t2 = L.t[1], t3 = L.t[2];
    fy += rf;
    // the shoulder blade slides a little toward the foot: a fore leg reaches farther than its bones
    if (fore) { const s = clamp(((fx - jx) * cy + (fz - jz) * sy - L.home) * 0.14, -0.05 * H, 0.05 * H); jx += s * cy; jz += s * sy; }
    let du = (fx - jx) * cy + (fz - jz) * sy, dl = (fz - jz) * cy - (fx - jx) * sy, dv = fy - jy, m = Math.sqrt(dv * dv + dl * dl) || 1e-6;
    const far_ = Math.sqrt(du * du + m * m) - L.most, fw = L.toe;
    // (behind the body it is on its toe already; one that has just come down ahead, down a slope, stands whole and the leg reaches)
    if (far_ > 0 && plant[i * 3] === plant[i * 3] && (GB === LEVEL_ || du < 0)) {
      roll = Math.min(1.1, Math.sqrt((2.2 * far_) / Math.max(1, fw)) + far_ / Math.max(1, fw));
      const back = fw * (1 - Math.cos(roll)); fx += back * cy; fz += back * sy; fy += fw * Math.sin(roll);
      du = (fx - jx) * cy + (fz - jz) * sy; dl = (fz - jz) * cy - (fx - jx) * sy; dv = fy - jy; m = Math.sqrt(dv * dv + dl * dl) || 1e-6;
    }
    // in the leg's own plane: u ahead, w down (it leans across the body to where the foot is)
    let a1 = 0, a2 = 0, a3 = 0;
    const low = (/** @type {number} */ r) => (r + soil - jy) * (m / Math.max(1e-6, -dv));      // w of a joint that lies on the ground
    IK[0] = du; IK[1] = -m;
    if (fore) {
      // forearm and foot are one strut; a folded wrist turns the foot back under it
      const fold = t3 - t2 - flex * 2.55, bx = l2 + l3 * Math.cos(fold), by = l3 * Math.sin(fold), B = Math.sqrt(bx * bx + by * by), be = Math.atan2(by, bx);
      two(l1, B, -1); J.miss[i] = IK[0];
      a1 = IK[2]; a2 = IK[3] - be; a3 = a2 + fold;
      const w0 = dv < 0 ? low(L.r[1] * 0.75) : -1e9;
      if (l1 * Math.sin(a1) < w0) {
        // the elbow lies on the ground: the forearm goes on from there
        a1 = -PI - Math.asin(clamp(w0 / l1, -1, 1));
        IK[0] = du - l1 * Math.cos(a1); IK[1] = -m - l1 * Math.sin(a1);
        two(l2, l3, 1); a2 = IK[2]; a3 = IK[3];
        J.miss[i] = IK[0];
      }
    } else {
      // thigh and foot stay parallel (the tendons of a hind leg see to that), until the heel comes down
      const dd = t3 - t1, bx = l1 + l3 * Math.cos(dd), by = l3 * Math.sin(dd), be = Math.atan2(by, bx);
      two(Math.sqrt(bx * bx + by * by), l2, 1); J.miss[i] = IK[0];
      a1 = IK[2] - be; a2 = IK[3]; a3 = a1 + dd;
      while (a3 > PI) a3 -= TAU;
      while (a3 < -PI) a3 += TAU;
      a3 += (-0.03 - a3) * flex;
      if (dv < 0) { const w0 = low(L.r[2] * 0.9); if (-m - l3 * Math.sin(a3) < w0) a3 = a3 < -PI / 2 ? -PI - Math.asin(clamp((-m - w0) / l3, -1, 1)) : Math.asin(clamp((-m - w0) / l3, -1, 1)); }
      IK[0] = du - l3 * Math.cos(a3); IK[1] = -m - l3 * Math.sin(a3);
      two(l1, l2, 1); a1 = IK[2]; a2 = IK[3];
      if (IK[0] > J.miss[i]) J.miss[i] = IK[0];
    }
    const n0 = nN, kv = dv / m, kl = dl / m, out = (fore ? 0.35 : 0.85) * flex * sd, co = Math.cos(out), so = Math.sin(out);
    const wide = L.z * Math.cos(YW[k]) * sd, dim = wide < -0.045 * H || (fore ? homeF : homeH) * Math.sin(F.yaw) < -0.3 * H ? 2 : wide < -0.02 * H ? 1 : 0;
    // joints; a folded leg turns its knee outward
    const tm = Math.sqrt(du * du + m * m) || 1e-6, tx = du / tm, tw = -m / tm;
    let u = 0, w = 0;
    for (let j = 0; j < 4; j++) {
      if (j === 1) { u = l1 * Math.cos(a1); w = l1 * Math.sin(a1); } else if (j === 2) { u += l2 * Math.cos(a2); w += l2 * Math.sin(a2); } else if (j === 3) { u += l3 * Math.cos(a3); w += l3 * Math.sin(a3); }
      const al = u * tx + w * tw, pu = u - al * tx, pw = w - al * tw, pl = Math.sqrt(pu * pu + pw * pw), hu = al * tx + pu * co, hw = al * tw + pw * co, la = -hw * kl + pl * so;
      const M = (n0 + j) * NF;
      if (j === 3 && J.miss[i] < give && !strict) { place(n0 + 3, fx, fy, fz); J.miss[i] = 0; } else place(n0 + j, jx + hu * cy - la * sy, jy - hw * kv, jz + hu * sy + la * cy);
      N[M + R_] = L.r[j]; N[M + Q_] = 1; for (let q = LX; q <= LZ; q++) N[M + q] = N[O + q]; N[M + UX] = -cy; N[M + UY] = 0; N[M + UZ] = -sy; N[M + S_] = 0;
      tell(n0 + j, J.legs[i], j * 3);
    }
    // the paw or the hoof lies along the ground, whatever the leg does above it
    const X = J.legs[i][9], half = Math.max(1.5, L.foot * 0.6), runs = GB === LEVEL_ || FOOT[i * 3 + 1] - soil > 1.5 ? 0 : Math.atan((under(X + half) - under(X - half)) / (2 * half)) * cy;
    // where the sole stands: under the joint, or (heel up) back from the toe that carries it
    tell(n0 + 3, J.paws[i], 0); J.paws[i][0] -= fw * (1 - Math.cos(roll)) * cy; J.paws[i][2] -= fw * (1 - Math.cos(roll)) * sy; J.paws[i][1] -= rf + fw * Math.sin(roll);
    nN = n0 + 4;
    const kind = fore ? K.fore : K.hind, chain = 10 + i;
    if (fore && !(i & 1)) {
      // the blade, under the skin of the trunk
      for (let e = 0; e < 2; e++) { for (let q = 0; q < NF; q++) N[(nN + e) * NF + q] = N[n0 * NF + q]; N[(nN + e) * NF + S_] = shS; }
      place(nN, jx + bladeU * cy + N[O + UX] * bladeV, jy + N[O + UY] * bladeV, jz + bladeU * sy + N[O + UZ] * bladeV - N[O + LZ] * zj * 0.3);
      N[nN * NF + R_] = L.r[0] * 0.8; for (let q = LX; q <= UZ; q++) { N[nN * NF + q] = N[O + q]; N[(nN + 1) * NF + q] = N[O + q]; }
      tube(nN, nN + 1, K.trunk, 0, 1, 30, 0);
      nN += 2;
    }
    // shoulder and thigh melt into the body, what hangs below them is a limb of its own
    flesh(i, n0, L, kind, dim, chain, cy, sy);
    sole(n0 + 3, L, cy, sy, pose.paw[i] - roll + runs, dim, chain);
  }

  function tail() {
    const n0 = nN, v = vec, cy = Math.cos(YW[0]), sy = Math.sin(YW[0]), wrap = v[QV.WRAP], a0 = tA + v[QV.TAIL] - (F.th - th0) * 0.35, cu = tC + v[QV.CURL], sw = v[QV.SWING] * F.side, st = tLen / NTL;
    onSpine(n0, tBase[0], tBase[1], 1, 1, 0); tell(n0, J.tail, 0);
    let X = J.tail[0], Y = Math.max(J.tail[1], tR[0] + under(J.tail[0])), W = J.tail[2];
    for (let i = 0; i <= NTL; i++) {
      const t = i / NTL, M = (n0 + i) * NF, r = tR[i], a = a0 + cu * t, x = ((0.35 + 2.9 * t) * wrap) * F.side + sw * (0.4 + 0.6 * t), cx = Math.cos(x), sx = Math.sin(x);
      // straight back along the body, turned toward the viewer by x; a wrapped tail lies on the ground
      const hx = -cy * cx - sy * sx, hz = -sy * cx + cy * sx;
      let up_ = Math.sin(a) * (1 - wrap) - wrap * 0.7, out = Math.sqrt(Math.max(0, 1 - up_ * up_)); if (Math.cos(a) < 0 && wrap < 0.5) out = -out;
      if (i > 0) {
        const lie = r + under(X);
        if (Y + up_ * st < lie) { up_ = clamp((lie - Y) / st, -1, 1); out = Math.sqrt(Math.max(0, 1 - up_ * up_)) * (out < 0 ? -1 : 1); }
        X += hx * out * st; Y += up_ * st; W += hz * out * st;
      }
      place(n0 + i, X, Y, W);
      N[M + R_] = r; N[M + Q_] = 1; N[M + S_] = t; N[M + LX] = -hz; N[M + LY] = 0; N[M + LZ] = hx; N[M + UX] = -up_ * hx; N[M + UY] = Math.abs(out); N[M + UZ] = -up_ * hz;
    }
    nN = n0 + NTL + 1; tell(nN - 1, J.tailTip, 0);
    for (let i = 0; i < NTL; i++) tube(n0 + i, n0 + i + 1, K.tail, 0, i < 2 ? 1 : 0, 3, 0);
  }

  function neck() {
    // (a neck held high keeps half of the trunk's lean out of the head; one held low, grazing, goes along the ground)
    const v = vec, n0 = nN, side = F.side, along = Math.atan2(RISE[1] - RISE[0], h0), down = clamp((0.35 - nA0 - v[QV.NECK]) / 0.9, 0, 1), tilt = (F.th - th0) * 0.5 + along * 0.5 * down;
    const a0 = nA0 + v[QV.NECK] + tilt, a1 = nA1 + v[QV.NECK] + v[QV.CURVE] + tilt, look = v[QV.LOOK] * side, st = nLen / (NN - 1);
    onSpine(n0, NB[0], NB[1], 1, 1, 0); tell(n0, J.neck, 0);
    let ps = 0; { let k = 0; for (let j = 1; j < NT; j++) if (Math.abs(TA[j] - NB[0]) < Math.abs(TA[k] - NB[0])) k = j; ps = YW[k]; }
    let X = J.neck[0], Y = J.neck[1], W = J.neck[2];
    for (let i = 0; i < NN; i++) {
      const t = i / (NN - 1), M = (n0 + i) * NF, a = a0 + (a1 - a0) * t, y = ps + look * 0.6 * t, ca = Math.cos(a), sa = Math.sin(a), cy = Math.cos(y), sy = Math.sin(y), r = Math.max(0.8, px(curve(nk.r, t, 1)));
      if (i > 0) { X += ca * cy * st; Y = Math.max(Y + sa * st, r * 0.8 + under(X)); W += ca * sy * st; }
      place(n0 + i, X, Y, W);
      N[M + R_] = r; N[M + Q_] = nk.half ?? 0.75; N[M + S_] = t; N[M + LX] = -sy; N[M + LY] = 0; N[M + LZ] = cy; N[M + UX] = -sa * cy; N[M + UY] = ca; N[M + UZ] = -sa * sy;
    }
    nN = n0 + NN; tell(nN - 1, J.poll, 0);
    { const O = n0 * NF; for (let q = 0; q < 3; q++) { const t = N[O + UX + q]; N[O + UX + q] = TOP[q]; TOP[q] = t; } }
    for (let i = 0; i < NN - 1; i++) tube(n0 + i, n0 + i + 1, K.neck, 0, 1, 2, 0);
    for (let q = 0; q < 3; q++) N[n0 * NF + UX + q] = TOP[q];
    // the head's axes: along the face, up, across. Seen from the side it is turned a little to the viewer, so both ears show
    const p = hP + v[QV.HEAD] + along * down, y = ps + look + cheat * Math.cos(ps + look), cp = Math.cos(p), sp = Math.sin(p), cy = Math.cos(y), sy = Math.sin(y), ti = v[QV.TILT] * side, ct = Math.cos(ti), se = Math.sin(ti);
    HF[0] = cp * cy; HF[1] = sp; HF[2] = cp * sy;
    HF[3] = -sp * cy * ct - sy * se; HF[4] = cp * ct; HF[5] = -sp * sy * ct + cy * se;
    HF[6] = -sy * ct + sp * cy * se; HF[7] = -cp * se; HF[8] = cy * ct + sp * sy * se;
    const n1 = nN;
    for (let i = 0; i < NHP; i++) {
      const M = (n1 + i) * NF;
      onHead(n1 + i, X, Y, W, HT[i * 5], HT[i * 5 + 1], HT[i * 5 + 2]);
      N[M + R_] = HT[i * 5 + 3]; N[M + Q_] = HT[i * 5 + 4]; N[M + S_] = 0.5; for (let q = 0; q < 3; q++) { N[M + LX + q] = HF[6 + q]; N[M + UX + q] = HF[3 + q]; }
    }
    N[(n1 + iSk0) * NF + S_] = 0; N[(n1 + iSk1) * NF + S_] = 0.7; N[(n1 + iMz0) * NF + S_] = 0; N[(n1 + iMz1) * NF + S_] = 1;
    nN = n1 + NHP;
    onHead(nN, X, Y, W, cF, cG, 0); tell(nN, J.head, 0); onHead(nN, X, Y, W, tipF, tipG, 0); tell(nN, J.nose, 0); onHead(nN, X, Y, W, tipF - mL * 0.4, tipG - mr1, 0); tell(nN, J.mouth, 0);
    tube(n1 + iSk0, n1 + iSk1, K.head, 0, 1, 4, 0);
    if (iCk >= 0) { tube(n1 + iCk, n1 + iCk, K.head, 0, 1, 5, 0); tube(n1 + iCk + 1, n1 + iCk + 1, K.head, 0, 1, 6, 0); }
    tube(n1 + iMz0, n1 + iMz1, K.muzzle, 0, 1, 7, 0);
    if (v[QV.JAW] > 0.05) {
      const a = v[QV.JAW] * 0.7, M = nN * NF;
      onHead(nN, X, Y, W, HT[iJw * 5] + jL * Math.cos(a), HT[iJw * 5 + 1] - jL * Math.sin(a), 0);
      for (let q = R_; q < NF; q++) N[M + q] = N[(n1 + iJw) * NF + q];
      N[M + R_] = Math.max(0.7, mr1 * 0.75); N[M + S_] = 1; N[(n1 + iJw) * NF + S_] = 0.2;
      tube(n1 + iJw, nN, K.muzzle, 1, 0, 8, 0); nN++;
    }
    for (let h = 0; h < horns.length; h++) for (let e = 0; e < horns[h].two; e++) for (let i = 0; i < horns[h].n - 1; i++) {
      const a = n1 + horns[h].first + e * horns[h].n + i, far = horns[h].two > 1 && e === (side > 0 ? 1 : 0) ? 1 : 0;
      N[a * NF + S_] = i / (horns[h].n - 1); N[(a + 1) * NF + S_] = (i + 1) / (horns[h].n - 1);
      if (N[a * NF + R_] < 1.6) bar(a, a + 1, K.horn, far, 9, horns[h].part, 0); else tube(a, a + 1, K.horn, far, 0, 9, horns[h].part);
    }
    for (let k = 0; k < lumps.length; k++) {
      const l = lumps[k];
      if (l.of === 'head') tube(n1 + l.at, n1 + l.at + 1, l.kind, 0, 1, 40 + k, l.part);
      else if (l.of === 'neck') { for (let e = 0; e < 2; e++) onNeck(nN + e, n0, l.ab[e][0], l.ab[e][1], 0, l.r[e], l.q, l.s[e]); tube(nN, nN + 1, l.kind, 0, 1, 40 + k, l.part); nN += 2; }
    }
    // the names the plain body has for them, ahead and up
    J.headU = J.head[0] * side; J.headV = J.head[1]; J.tailU = J.tail[0] * side; J.tailV = J.tail[1]; J.backV = J.back[1]; J.bodyV = (J.back[1] + J.belly[1]) / 2;
    if (mane) hair(n0, n1, X, Y, W);
    if (er) for (let e = 0; e < 2; e++) ear(X, Y, W, e ? -side : side);
  }

  /** node i at (f, g, z) of the head that sits on the neck's end */
  function onHead(/** @type {number} */ i, /** @type {number} */ X, /** @type {number} */ Y, /** @type {number} */ W, /** @type {number} */ f, /** @type {number} */ g, /** @type {number} */ z) {
    place(i, X + f * HF[0] + g * HF[3] + z * HF[6], Y + f * HF[1] + g * HF[4] + z * HF[7], W + f * HF[2] + g * HF[5] + z * HF[8]);
  }
  /** node i at t along the neck, `up` px toward the crest (− toward the throat), `z` px across */
  function onNeck(/** @type {number} */ i, /** @type {number} */ n0, /** @type {number} */ t, /** @type {number} */ up_, /** @type {number} */ z, /** @type {number} */ r, /** @type {number} */ q, /** @type {number} */ s) {
    const f = clamp(t, 0, 1) * (NN - 1), k = Math.min(NN - 2, Math.floor(f)), g = f - k, A = (n0 + k) * NF, B = A + NF, M = i * NF;
    for (let j = 0; j < NF; j++) N[M + j] = N[A + j] + (N[B + j] - N[A + j]) * g;
    N[M + X_] += N[M + UX] * up_ + N[M + LX] * z; N[M + Y_] -= N[M + UY] * up_ + N[M + LY] * z - slant * (N[M + UZ] * up_ + N[M + LZ] * z); N[M + Z_] += N[M + UZ] * up_ + N[M + LZ] * z;
    N[M + R_] = r; N[M + Q_] = q; N[M + S_] = s;
  }

  /** a mane: a crest of hair, and locks that fall from it on the near side */
  function hair(/** @type {number} */ n0, /** @type {number} */ n1, /** @type {number} */ X, /** @type {number} */ Y, /** @type {number} */ W) {
    const h = px(mane.h), t0 = mane.from ?? 0, t1 = mane.to ?? 1, fall = mane.fall ?? 0, m = 7, side = F.side;
    for (let i = 0; i <= m; i++) { const t = t0 + ((t1 - t0) * i) / m, r = px(curve(nk.r, t, 1)); onNeck(nN + i, n0, t, r + h * (0.28 - 0.35 * fall), side * r * 0.25 * fall, h * (0.62 - 0.12 * Math.cos((i / m) * TAU)), 0.7, i / m); }
    for (let i = 0; i < m; i++) tube(nN + i, nN + i + 1, K.mane, 0, 0, 22, 0);
    nN += m + 1;
    if (fall > 0) for (let i = 0; i < m; i++) {
      const t = t0 + ((t1 - t0) * (i + 0.5)) / m, r = px(curve(nk.r, t, 1)), q = (nk.half ?? 0.75) * r, l = h * (1.5 + (i % 3) * 0.35) * fall;
      onNeck(nN, n0, t, r * 0.85, side * q * 0.55, h * 0.5, 0.8, 0.3); onNeck(nN + 1, n0, t - 0.05, r * 0.85 - l, side * (q * 1.02 + h * 0.1), h * 0.22, 0.8, 1);
      tube(nN, nN + 1, K.mane, i % 2, 0, 23 + (i % 5), 0); nN += 2;
    }
    if (mane.lock) {
      for (let e = 0; e < 2; e++) { onHead(nN + e, X, Y, W, cF + (e ? hL * 0.62 : -hL * 0.35), cG + hR * (e ? 0.55 : 1.02), 0); for (let q = R_; q < NF; q++) N[(nN + e) * NF + q] = N[n1 * NF + q]; N[(nN + e) * NF + R_] = h * (e ? 0.2 : 0.42); N[(nN + e) * NF + S_] = e; }
      tube(nN, nN + 1, K.mane, 0, 0, 29, 0); nN += 2;
    }
  }

  function ear(/** @type {number} */ X, /** @type {number} */ Y, /** @type {number} */ W, /** @type {number} */ sd) {
    const A = nN * NF, v = vec[QV.EAR], far = sd * F.side < 0 ? 1 : 0;
    onHead(nN, X, Y, W, eF, eG, sd * eZ); tell(nN, IKJ, 0);
    let ex = 0, ey = 0, ez = 0;
    if (er.hang) { const w = 0.25 - v * 0.5, so = Math.sin(eOut) * sd; ex = -HF[0] * w + HF[6] * so; ey = -1; ez = -HF[2] * w + HF[8] * so; const m = Math.sqrt(ex * ex + 1 + ez * ez); ex /= m; ey /= m; ez /= m; }
    else {
      // laid back at −1, pricked and turned forward at 1
      const back = eBack - (v < 0 ? v * 1.1 : v * 0.35), cb = Math.cos(back), sb = Math.sin(back), co = Math.cos(eOut), so = Math.sin(eOut) * sd;
      ex = co * (cb * HF[3] - sb * HF[0]) + so * HF[6]; ey = co * (cb * HF[4] - sb * HF[1]) + so * HF[7]; ez = co * (cb * HF[5] - sb * HF[2]) + so * HF[8];
    }
    place(nN + 1, IKJ[0] + ex * eLen, IKJ[1] + ey * eLen, IKJ[2] + ez * eLen);
    // its opening looks forward and out: b is 1 there, 0 at its back
    for (let e = 0; e < 2; e++) {
      const M = A + e * NF;
      N[M + R_] = e ? eR1 : eR0; N[M + Q_] = er.half ?? 0.8; N[M + S_] = e;
      for (let q = 0; q < 3; q++) { const d = HF[q] * 0.8 + sd * HF[6 + q] * 0.6; N[M + LX + q] = d; N[M + UX + q] = -d; }
    }
    tube(nN, nN + 1, K.ear, far, 0, 20 + far, 0); nN += 2;
  }
  const IKJ = new Float64Array(3);

  /** what the caller hangs on the body: tubes between two places (J.withers, J.neck, … or [right, up, toward the viewer] px), in a ramp of the row */
  const TOOL = {
    J,
    /** @param {ArrayLike<number>} a @param {ArrayLike<number>} b @param {number} r0 @param {number} r1 @param {string} ramp @param {{ soft?: boolean, half?: number }} [q] */
    tube(a, b, r0, r1, ramp, q) {
      const id = ids[`extra${ramp === 'coat' ? '' : ramp[0].toUpperCase() + ramp.slice(1)}`];
      if (id === undefined) throw new Error(`onFour: add() names the ramp '${ramp}' (have: ${Object.keys(ramps).join(', ')})`);
      for (let e = 0; e < 2; e++) {
        const p = e ? b : a, M = (nN + e) * NF, cy = Math.cos(F.yaw), sy = Math.sin(F.yaw);
        place(nN + e, p[0], p[1], p[2]);
        N[M + R_] = e ? r1 : r0; N[M + Q_] = q?.half ?? 1; N[M + LX] = -sy; N[M + LY] = 0; N[M + LZ] = cy; N[M + UX] = 0; N[M + UY] = 1; N[M + UZ] = 0; N[M + S_] = e;
      }
      tube(nN, nN + 1, K.extra, 0, q?.soft ? 1 : 0, 60 + (nN % 60), id); nN += 2;
    },
  };

  // ===================================================================================================
  // from normals to ramp steps
  // ===================================================================================================

  const jump = Math.max(1.2, H * 0.055), slit = Math.max(2, Math.round(H * 0.11)), LIT = fig.lit.slice();
  let sx = 0, sy_ = -1;
  const sides = () => { sx = LV[0] > 0.2 ? 1 : LV[0] < -0.2 ? -1 : 0; sy_ = LV[1] > 0.2 ? 1 : -1; };
  sides();
  /** fig.light() has moved the light since the last build */
  function relight() {
    LIT.set(fig.lit);
    const z = LIT[2], n = Math.sqrt(1 + z * z);                                 // (z: how near it is, for each px it is to the side; not told: as a new body has it)
    LV[0] = LIT[0] * (z === z ? 1 / n : 0.84); LV[1] = LIT[1] * (z === z ? 1 / n : 0.84); LV[2] = z === z ? z / n : 0.54; sides();
  }
  function paint() {
    if (!Object.is(fig.lit[0], LIT[0]) || !Object.is(fig.lit[1], LIT[1]) || !Object.is(fig.lit[2], LIT[2])) relight();
    const x0 = box[0], x1 = box[2], y0 = box[1], y1 = box[3], lx = LV[0], ly = LV[1], lz = LV[2];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * GW + x, k = KB[i];
      if (k === 0) continue;
      const d = NX[i] * lx + NY[i] * ly + NZ[i] * lz, dim = DB[i], far = dim > 0 ? 1 : 0;
      let st = lit ? 0 : d > 0.93 ? 2 : d > 0.74 ? 1 : d > 0.26 ? 0 : d > -0.12 ? -1 : -2, p = PO[i] || PT[k * 2 + far];
      // a face is never lost in its own shade
      if (st < -1 && (k === K.head || k === K.muzzle)) st = -1;
      const list = marksOf[k], s = SB[i], b = BB_[i];
      let plus = 0;
      for (let m = 0; m < list.length; m++) {
        const M = list[m], w = M.wave ? M.wave * (valueNoise((s * len) / H / 0.16 + 3, k * 7.3, 5) - 0.5) : 0;
        if (s < M.s0 + w || s > M.s1 + w || b < M.b0 + w || b > M.b1 + w) continue;
        if (M.every > 0) { const q = s / M.every + (b - 0.5) * M.skew; if (q - Math.floor(q) > M.duty) continue; }
        if (M.size > 0 && valueNoise((s * len) / H / M.size, (b * 0.7) / M.size + k * 5, M.seed) > M.share) continue;
        if (M.when !== null && !M.when(s, b)) continue;
        if (M.near) p = far ? M.far : M.near;
        plus += M.step;
      }
      PB[i] = p; MS[i] = plus;
      // the far side: two steps down, and never lighter than the near side's shade
      TN[i] = dim > 1 ? (st > 0 ? -1 : st - 2) : st - dim;
    }
    // what stands in front throws a soft line on what lies behind it: a strong one on the side away from the light
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * GW + x;
      T2[i] = 0;
      if (KB[i] === 0) continue;
      const z = ZB[i] + jump, a = i + sx, b = i + sy_ * GW, c = i - sx, d = i - sy_ * GW;
      T2[i] = (KB[a] && ZB[a] > z) || (KB[b] && ZB[b] > z) ? 2 : (KB[c] && ZB[c] > z) || (KB[d] && ZB[d] > z) ? 1 : 0;
      // no light in a slit between two limbs
      if (T2[i] < 2 && KB[i] === K.trunk) {
        let l = 0, r = 0;
        while (l < slit && !(KB[i - l - 1] !== 0 && ZB[i - l - 1] > z)) l++;
        if (l < slit) { while (l + r < slit && !(KB[i + r + 1] !== 0 && ZB[i + r + 1] > z)) r++; if (l + r < slit) T2[i] = 2; }
      }
    }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * GW + x; if (KB[i]) TN[i] -= T2[i]; }
    // as a drawing has them: no lone px, no teeth along an edge. One number a px, material and tone, so that alike is one comparison
    for (let y = y0 - 1; y <= y1 + 1; y++) for (let x = x0 - 1; x <= x1 + 1; x++) { const i = y * GW + x; CK[i] = KB[i] === 0 ? 0 : ((PB[i] + 1) << 5) + TN[i] + 16; }
    let n = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * GW + x; if (CK[i] !== 0) { const c = smooth(i); if (c !== CK[i]) { QU[n] = i; TO[n++] = c; } } }
    for (let q = 0; q < n; q++) CK[QU[q]] = TO[q];
    // and once more, where something has changed
    const m = n; n = 0;
    for (let q = 0; q < m; q++) for (let e = 0; e < 9; e++) { const i = QU[q] + (e < 8 ? N8[e] : 0); if (CK[i] !== 0) { const c = smooth(i); if (c !== CK[i]) { QU[m + n] = i; TO[m + n++] = c; } } }
    for (let q = m; q < m + n; q++) CK[QU[q]] = TO[q];
    // small islands of a tone in the middle of another go under. T2: 1 in a large one, 2 in one seen to be small
    for (let y = y0; y <= y1; y++) T2.fill(0, y * GW + x0, y * GW + x1 + 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * GW + x, c = CK[i];
      if (c === 0 || T2[i] !== 0) continue;
      let n = 1, at = 0, alt = 0, edge = false, large = false;
      QU[0] = i; T2[i] = 2;
      while (at < n && !large) {
        const g = QU[at++];
        for (let q = 0; q < 4; q++) {
          const j = g + N8[q], d = CK[j];
          if (d === 0) edge = true;
          else if (d === c) { if (T2[j] === 1) { large = true; break; } if (T2[j] === 0) { T2[j] = 2; QU[n++] = j; if (n >= isle) { large = true; break; } } }
          else if (d >> 5 === c >> 5 && (alt === 0 || Math.abs(d - c) < Math.abs(alt - c))) alt = d;
        }
      }
      if (large) { for (let q = 0; q < n; q++) T2[QU[q]] = 1; continue; }
      const k = KB[i];
      if (alt !== 0 && !edge && k !== K.muzzle && k !== K.foot && k !== K.ear) for (let q = 0; q < n; q++) CK[QU[q]] = alt;
    }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * GW + x, c = CK[i]; if (c !== 0) { PB[i] = (c >> 5) - 1; TN[i] = (c & 31) - 16 + MS[i]; } }
  }
  /** what px i shows when it goes with the 8 around it: what most of them are, if it is alone or on a tooth of an edge */
  function smooth(/** @type {number} */ i) {
    const c = CK[i], k = KB[i];
    if (k === K.foot || k === K.horn) return c;
    const like = (CK[i - 1] === c ? 1 : 0) + (CK[i + 1] === c ? 1 : 0) + (CK[i - GW] === c ? 1 : 0) + (CK[i + GW] === c ? 1 : 0) + (CK[i - GW - 1] === c ? 1 : 0) + (CK[i - GW + 1] === c ? 1 : 0) + (CK[i + GW - 1] === c ? 1 : 0) + (CK[i + GW + 1] === c ? 1 : 0);
    if (like > 3) return c;
    let n = 0, best = 0, alt = 0;
    for (let q = 0; q < 8; q++) {
      const d = CK[i + N8[q]];
      if (d === 0) continue;
      n++;
      if (d === c || d === alt) continue;
      let m = 0;
      for (let e = 0; e < 8; e++) if (CK[i + N8[e]] === d) m++;
      if (m > best) { best = m; alt = d; }
    }
    return alt !== 0 && n > 5 && (best >= 5 || like === 0) ? alt : c;
  }
  const N8 = new Int32Array([-1, 1, -GW, GW, -GW - 1, -GW + 1, GW - 1, GW + 1]), QU = new Int32Array(NC * 2), TO = new Int32Array(NC * 2), CK = new Int32Array(NC), isle = Math.round(clamp(H * 0.34, 4, 24));

  /** the px that touch the ground: from, to, and how high the lowest one is */
  const BASE = new Int32Array(3);
  const FR = { yaw: 0, dx: 0 };
  function write() {
    FR.yaw = F.yaw; fig.begin(FR);
    const bb = G.bb, x0 = box[0], x1 = box[2], y0 = box[1], y1 = box[3];
    if (x1 < x0) return;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = y * GW + x;
      if (KB[i] === 0) continue;
      const p = PB[i], n = info.steps[p], s = (n <= 4 ? 1 : n === 5 ? 2 : 3) + TN[i];
      G.part[i] = p; G.tone[i] = info.key0[p] + (s < 0 ? 0 : s > n - 1 ? n - 1 : s);
      if (x < bb[0]) bb[0] = x; if (y < bb[1]) bb[1] = y; if (x > bb[2]) bb[2] = x; if (y > bb[3]) bb[3] = y;
    }
    BASE[0] = GW; BASE[1] = -GW; BASE[2] = Math.max(0, oy - bb[3]);
    for (let y = Math.max(y0, Math.min(oy, bb[3]) - 1); y <= y1; y++) for (let x = x0; x <= x1; x++) if (KB[y * GW + x]) { if (x - ox < BASE[0]) BASE[0] = x - ox; if (x - ox > BASE[1]) BASE[1] = x - ox; }
    if (GB !== LEVEL_) {
      // on uneven ground: how high the px nearest to its own ground is, and which columns touch
      let least = 1e9;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (KB[y * GW + x] !== 0 && oy - GB[x] - y < least) least = oy - GB[x] - y;
      BASE[0] = GW; BASE[1] = -GW; BASE[2] = Math.max(0, least);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (KB[y * GW + x] !== 0 && oy - GB[x] - y <= least + 1) { if (x - ox < BASE[0]) BASE[0] = x - ox; if (x - ox > BASE[1]) BASE[1] = x - ox; }
    }
    // (in the air what counts is the whole body over the ground, not the paw that hangs lowest)
    if (BASE[2] > 1) { BASE[0] = bb[0] - ox + ((bb[2] - bb[0]) >> 2); BASE[1] = bb[2] - ox - ((bb[2] - bb[0]) >> 2); }
    if (inked) {
      // the line lies outside the body, so a leg two px wide keeps its fill; it leaves the soles open
      const a0 = bb[0], b0 = bb[1], a1 = bb[2], b1 = bb[3];
      for (let y = b0 - 1; y <= b1 + 1; y++) for (let x = a0 - 1; x <= a1 + 1; x++) {
        const i = y * GW + x;
        if (KB[i] !== 0) continue;
        const j = KB[i - 1] ? i - 1 : KB[i + 1] ? i + 1 : KB[i + GW] ? i + GW : KB[i - GW] && y <= oy - GB[x] ? i - GW : -1;
        if (j < 0) continue;
        G.part[i] = PB[j]; G.tone[i] = 1;
        if (x < bb[0]) bb[0] = x; if (y < bb[1]) bb[1] = y; if (x > bb[2]) bb[2] = x; if (y > bb[3]) bb[3] = y;
      }
    }
    fig.edges();
    G.emit(1, order);
  }

  // ===================================================================================================
  // eyes and nose
  // ===================================================================================================

  const eye = { x: 0, y: 0, w: 1, h: 1, on: false }, eyeFar = { x: 0, y: 0, w: 1, h: 1, on: false }, nose = { x: 0, y: 0, w: 1, h: 1, on: false };
  const ey = hd.eye, es = H * (row.eyeSize ?? 1), eyeW = es >= 60 ? 2 : 1, eyeH = es >= 80 ? 3 : es >= 28 ? 2 : 1;
  const FM = { n: 0, x: new Int16Array(8), y: new Int16Array(8), w: new Uint8Array(8), h: new Uint8Array(8), c: new Int32Array(8) };
  const mark = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ c) => { const k = FM.n++; FM.x[k] = x; FM.y[k] = y; FM.w[k] = w; FM.h[k] = h; FM.c[k] = c; };
  function face() {
    // the end of the neck again: the eyes are places on the head
    const X = J.poll[0], Y = J.poll[1], W = J.poll[2], M = nN * NF;
    for (let q = 0; q < 2; q++) {
      const E = q ? eyeFar : eye, sd = (q ? -1 : 1) * F.side;
      onHead(nN, X, Y, W, cF + px(ey[0]) * hk, cG + px(ey[1]) * hk, sd * px(ey[2]) * hk);
      E.w = eyeW; E.h = eyeH; E.x = Math.round(N[M + X_] - eyeW / 2) - ox; E.y = Math.round(N[M + Y_] - eyeH / 2) - oy;
      if (HF[2] > 0.45) {
        // a face turned this way: the eyes lie inside it, clear of its edge and of the muzzle
        const dir = ox + E.x + E.w / 2 > ox + 0.5 + J.head[0] ? -1 : 1;
        for (let n = 0; n < 5; n++) {
          let inside = true;
          for (let j = 0; j < E.h; j++) for (let e = dir < 0 ? 0 : -1; e < E.w + (dir < 0 ? 1 : 0); e++) { const k = KB[(oy + E.y + j) * GW + ox + E.x + e]; if (k !== K.head && k !== K.muzzle && k !== K.mane) inside = false; }
          if (inside) break;
          E.x += dir;
        }
        for (let n = 0; n < 4 && KB[(oy + E.y + E.h - 1) * GW + ox + E.x] === K.muzzle; n++) E.y--;
      }
      // an eye shows while the side of the face it sits on looks this way, and nothing stands before it
      const c = (oy + E.y) * GW + ox + E.x;
      E.on = sd * HF[8] * 0.78 + HF[2] * 0.62 > 0.28 && ZB[c] - N[M + Z_] < H * (HF[2] > 0.45 ? 0.2 : 0.09) && (KB[c] === K.head || KB[c] === K.muzzle || KB[c] === K.mane);
    }
    if (eyeFar.on && Math.abs(eyeFar.x - eye.x) < 2) eyeFar.on = false;
    onHead(nN, X, Y, W, tipF, tipG + mr1 * 0.35, 0);
    nose.w = H >= 34 ? 2 : 1; nose.h = H >= 46 ? 2 : 1;
    const f = HF[0];
    nose.x = Math.round(N[M + X_] - (f > 0.35 ? nose.w : f < -0.35 ? 0 : nose.w / 2)) - ox; nose.y = Math.round(N[M + Y_] - nose.h / 2) - oy; nose.on = HF[2] > -0.4 && nose.w > 0;
    if (nose.on) { const c = (oy + nose.y) * GW + ox + nose.x; if (KB[c] !== 0 && ZB[c] - N[M + Z_] > H * 0.09) nose.on = false; }
    // what is drawn over the body: eyes, open or shut, and the nose
    FM.n = 0;
    const fwd = f > 0 ? 1 : 0;
    for (let q = 0; q < 2; q++) {
      const E = q ? eyeFar : eye;
      if (!E.on) continue;
      if (vec[QV.EYE] > 0.5) mark(E.x - fwd, E.y + E.h - 1, E.w + 1, 1, lidC); else { mark(E.x, E.y, E.w, E.h, eyeC); if (E.w > 1 && row.pupilColor != null) mark(E.x + fwd, E.y, 1, E.h, row.pupilColor); }
    }
    if (nose.on) mark(nose.x, nose.y, nose.w, nose.h, noseC);
    EY.shut = vec[QV.EYE] > 0.5; EY.on[0] = eye.on ? 1 : 0; EY.on[1] = eyeFar.on ? 1 : 0; EY.x[0] = eye.x; EY.y[0] = eye.y; EY.x[1] = eyeFar.x; EY.y[1] = eyeFar.y; EY.w = eyeW; EY.h = eyeH;
  }
  const EY = { want: 2, on: new Uint8Array(2), x: new Int32Array(2), y: new Int32Array(2), w: 1, h: 1, shut: false }, FACT = new Float64Array([4, 0, 1]), named = (/** @type {string} */ s) => Object.keys(parts).filter((n) => n.startsWith(s));
  fig.rig = { legs: named('legs'), feet: named('paws'), head: [...named('head'), ...named('muzzle'), ...named('ear'), ...named('horn')], face: named('muzzle'), skin: [...named('head'), ...named('muzzle')], over: [], pairs: [['legsNear', 'legsFar']], eyes: EY, v: FACT };

  const FS = createFootSample(), LEVEL = Object.freeze({});
  /** the record of the drawing 'side' as a pose of this one */
  function fromRecord() {
    const p = pose, m = p.mode, v = vec;
    v.set(poseOf(m === 'sit' || m === 'lie' || m === 'curl' || m === 'stand' ? m : LEVEL)); plant.fill(NaN); p.paw.fill(0); p.bob = 0;
    if (m === 'walk') for (let i = 0; i < 4; i++) { footCycle(FS, p.stride + GAITS.lateral[i], 0.66, p.halfStride, H * 0.09, 0.2); v[QV.FEET + i * 3] = FS.x / H; v[QV.FEET + i * 3 + 1] = -FS.y / H; if (i < 2) v[QV.FLEX + i] = 0.25 * Math.sin(PI * FS.swing); }
    else if (m === 'free') {
      const n = (Math.sin(p.pitch) * D0) / 2;
      for (let i = 0; i < 4; i++) { v[QV.FEET + i * 3] = p.feet[i * 2] / H; v[QV.FEET + i * 3 + 1] = p.feet[i * 2 + 1] / H; }
      v[QV.HIP] = (hipJ + p.lift - n) / hipJ; v[QV.CHEST] = (shJ + p.lift + n) / shJ;
    }
    if (p.sy !== 1) { v[QV.HIP] *= p.sy; v[QV.CHEST] *= p.sy; }
    v[QV.TAIL] += p.tail * 0.4; v[QV.NECK] += p.head * 0.4; v[QV.EAR] -= p.ear * 0.8; v[QV.BREATH] += p.breath; if (p.blink) v[QV.EYE] = 1;
  }

  function build() { if (pose.mode) fromRecord(); FACT[0] = vec[QV.HIP] > 0.6 && vec[QV.CHEST] > 0.6 ? 4 : 0; lay(); if (o.add) o.add(TOOL, J); paint(); write(); face(); }

  /** where the tip of the nose would be in a pose, seen from the side: [px ahead of the root, px above the ground] */
  function noseAt(/** @type {Float64Array} */ v, /** @type {Float64Array} */ out) {
    const y = pose.yaw, b = pose.bob, g = GB; GB = LEVEL_; KEEP.set(vec); vec.set(v); pose.yaw = 0; pose.bob = 0; dry = true; lay(); dry = false; vec.set(KEEP); pose.yaw = y; pose.bob = b; GB = g;
    out[0] = J.nose[0]; out[1] = J.nose[1]; return out;
  }
  /**
   * Where the four feet of a pose stand, seen from the side: (ahead of the root, up, toward the viewer) × 4 px. A foot
   * the pose asks for and the leg cannot reach comes nearer until it can.
   * @param {Float64Array} v @param {Float64Array} out 12 numbers
   */
  function feetOf(v, out) {
    const y = pose.yaw, b = pose.bob, g = GB; GB = LEVEL_; KEEP.set(vec); vec.set(v); HOLD.set(plant); plant.fill(NaN); pose.yaw = 0; pose.bob = 0; dry = strict = true;
    for (let it = 0; it < 8; it++) {
      lay();
      let worst = 0;
      for (let i = 0; i < 4; i++) {
        for (let q = 0; q < 3; q++) out[i * 3 + q] = FOOT[i * 3 + q];
        const m = J.miss[i]; if (m > worst) worst = m;
        if (m > 0.05) { const jx = J.legs[i][0], d = out[i * 3] - jx, k = Math.max(0, 1 - (m * 1.15 + 0.1) / Math.max(1, Math.abs(d))); vec[QV.FEET + i * 3] += (d * k - d) / H; }
      }
      if (worst <= 0.05) break;
    }
    dry = strict = false; vec.set(KEEP); plant.set(HOLD); pose.yaw = y; pose.bob = b; GB = g;
    return out;
  }
  const FOOT = new Float64Array(12), HOLD = new Float64Array(12), over = new Float64Array(4).fill(NaN);
  /** px a foot may stand ahead of or behind its place under the body that rides at `k` of its height: fore, hind */
  const span = (/** @type {number} */ k) => [Math.sqrt(Math.max(0, FORE.most ** 2 - (shJ * k - FORE.high / 2) ** 2)) + 0.03 * H - Math.abs(FORE.home) * 0.5, Math.sqrt(Math.max(0, HIND.most ** 2 - (hipJ * k - HIND.high / 2) ** 2)) - Math.abs(HIND.home) * 0.5];
  const KEEP = new Float64Array(QV.SIZE), TIP = new Float64Array(2);
  /** @type {Map<any, Float64Array>} */ const solved = new Map();

  /**
   * A pose as this body takes it: the numbers of the pose, with the neck (and, if that is not enough, the chest) lowered
   * until the nose is where `nose` says. Worked out once per pose; read only.
   * @param {string | any} p a name (the row's own `poses`, then QUAD_POSES) or a pose of your own @returns {Float64Array}
   */
  function poseOf(p) {
    const had = solved.get(p);
    if (had) return had;
    const out = quadPose(new Float64Array(QV.SIZE), row, p), data = quadPoseData(row, p);
    if (data.arc !== undefined) out[QV.CURVE] = data.arc * RAD - (nA1 - nA0);
    if (data.face !== undefined) out[QV.HEAD] = data.face * RAD - hP;
    if (data.drop && tl) { out[QV.TAIL] += data.drop * (-52 * RAD - tA); out[QV.CURL] -= data.drop * tC; }
    if (data.nose !== undefined) {
      // the neck goes down first, no steeper than `steep`; what is still missing the fore legs give by bending
      const goal = px(data.nose), lo = -(data.steep ?? 58) * RAD - Math.min(nA0, nA1 + out[QV.CURVE]), hi = 30 * RAD, c0 = out[QV.CHEST];
      const at = (/** @type {number} */ slot, /** @type {number} */ x) => { out[slot] = x; return noseAt(out, TIP)[1]; };
      const seek = (/** @type {number} */ slot, /** @type {number} */ a, /** @type {number} */ b) => { for (let i = 0; i < 18; i++) { const m = (a + b) / 2; if (at(slot, m) > goal) b = m; else a = m; } at(slot, (a + b) / 2); };
      if (at(QV.NECK, lo) <= goal) seek(QV.NECK, lo, hi); else if (c0 > 0.2) { if (at(QV.CHEST, 0.2) <= goal) seek(QV.CHEST, 0.2, c0); else at(QV.CHEST, 0.2); }
    }
    solved.set(p, out);
    return out;
  }
  /** @type {Map<string, any>} */ const gaits = new Map();
  /** a gait by name: the row's own numbers over those of QUAD_GAITS @param {string} name */
  function gaitOf(name) {
    let g = gaits.get(name);
    if (!g) { g = quadGaitData(row, name); gaits.set(name, g); }
    return g;
  }
  /** Take a pose at once. @param {string | any} p */
  function set(p) { vec.set(poseOf(p)); plant.fill(NaN); over.fill(NaN); pose.paw.fill(0); pose.bob = 0; pose.mode = ''; return R; }
  /** (px ahead of the root, px up) → root-relative px for the batch @param {number} u @param {number} v @param {Float64Array | number[]} out */
  const at = (u, v, out) => { out[0] = u * Math.cos(F.yaw); out[1] = -v; return out; };

  const zz = o.z ?? Z.ACTOR, mat = o.mat ?? 0, S_FIG = liveStyle({ z: zz, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat', mat }), S_LIT = liveStyle({ z: zz, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'round', mat }), S_EYE = liveStyle({ z: zz - 0.004, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat', mat });
  const ZS = new Float64Array([zz]), BB = new Float64Array(4);
  /** every px with its normal: a half px dome set off its centre by it, as swim.js does; px that face the viewer in runs @param {any} b @param {number} rx @param {number} ry */
  function domes(b, rx, ry) {
    const bb = G.bb, C = fig.colors; let now = null;
    for (let y = bb[1]; y <= bb[3]; y++) for (let x = bb[0]; x <= bb[2]; x++) {
      const i = y * GW + x, k = G.tone[i];
      if (k === 0) continue;
      const nx = KB[i] ? NX[i] * 0.48 : 0, ny = KB[i] ? NY[i] * 0.48 : 0, flat = nx * nx + ny * ny < 0.0016, want = flat ? S_FIG : S_LIT;
      if (want !== now) { now = want; b.style(want); }
      if (!flat) { b.ellipse(rx + x - ox + 0.5 - nx, ry + y - oy + 0.5 - ny, 0.5, 0.5, 0, C[k]); continue; }
      let e = x + 1; while (e <= bb[2] && G.tone[y * GW + e] === k && NX[y * GW + e] ** 2 + NY[y * GW + e] ** 2 < 0.0069) e++;
      b.rect(rx + x - ox, ry + y - oy, e - x, 1, C[k]); x = e - 1;
    }
  }
  /** eyes and nose over the figure at root (rx, ry) @param {any} b @param {number} rx @param {number} ry */
  function marks(b, rx, ry) {
    for (let k = 0; k < FM.n; k++) b.rect(rx + FM.x[k], ry + FM.y[k], FM.w[k], FM.h[k], FM.c[k]);
  }
  /** @param {any} r @param {number} x @param {number} y @param {number} [z] @param {string} [name] */
  function draw(r, x, y, z, name) {
    const rx = Math.round(x), ry = Math.round(y), b = r.batch, zn = z === undefined ? zz : z;
    if (zn !== ZS[0]) { ZS[0] = zn; S_FIG.z = zn; S_LIT.z = zn; S_EYE.z = zn - 0.004; }
    if (lit) domes(b, rx, ry); else { b.style(S_FIG); fig.draw(b, rx, ry); }
    b.style(S_EYE); marks(b, rx, ry);
    if (o.shadow !== false && r.fx && BASE[1] >= BASE[0]) {
      MID = (BASE[0] + BASE[1]) >> 1; const c = column(MID);
      const off = aloft ? Math.max(0, GB[c] - FLOOR[c]) : 0, wide = (BASE[1] - BASE[0] + 1) * 1.08 + 2;
      if (o.shadow === 'spot' || o.shadow === 'full') contactShadow(r.fx, rx + MID, ry, wide, zn + 0.004, BASE[2] + off, 0.5, 3, 0x000000, o.shadow === 'full', aloft ? floorFrom : GB === LEVEL_ ? null : fromMid);
      else bodyShadow(r, fig, rx, ry, zn + 0.004, o.shadow, wide, off, aloft || GB !== LEVEL_ ? shadeOn : null);
    }
    const nm = name ?? o.name;
    if (nm) actorBoxFrom(nm, fig, rx, ry, r.time ?? 0);
  }

  /**
   * px its end of the trunk has to go down in the present pose for leg i (0 fore near … 3 hind far) to reach a foot u px right of the root
   * and `up` px over its row; 0: it reaches, or as good as.
   * @param {number} i @param {number} u @param {number} up
   */
  function short(i, u, up) {
    const fore = i < 2, L = fore ? FORE : HIND, ju = (hipU0 + (fore ? h0 : 0) + px(vec[QV.SHIFT])) * Math.cos(pose.yaw === pose.yaw ? pose.yaw : 0);
    const du = Math.max(0, Math.abs(u - ju) - (fore ? 0.05 * H : 0)), high = (fore ? shJ * vec[QV.CHEST] : hipJ * vec[QV.HIP]) + (GB === LEVEL_ ? 0 : evened(ju));
    return Math.max(0, high - up - L.high * 0.5 - Math.sqrt(Math.max(0, L.most * L.most - du * du)) - 0.03 * H);
  }
  /** the ground under a shadow whose middle lies MID px right of the root */
  let MID = 0;
  const fromMid = (/** @type {number} */ u) => under(MID + u), floorFrom = (/** @type {number} */ u) => FLOOR[column(MID + u)];
  /** the skeleton of the present pose without its px: J.miss tells how many px each leg falls short of its foot */
  const probe = () => { dry = true; lay(); dry = false; return J.miss; };
  const R = { pose, vec, probe, short, at, on, poseOf, set, gaitOf, feetOf, span, quadPose, /** @type {any} */ owner: null, plant, /** px each foot is over its ground, by who moves it; NaN: as `tread` says */ over, /** where each foot is after a build: px ahead, up, to the viewer */ tread: FOOT, J, fig, part: fig.part, build, draw, marks, faceMarks: FM, noseAt, H, L: len, row, eye, eyeFar, nose, homes: [homeF, homeF, homeH, homeH], tracks: [FORE.z, -FORE.z, HIND.z, -HIND.z], bounds: (/** @type {number} */ x, /** @type {number} */ y) => fig.bounds(Math.round(x), Math.round(y), BB), styles: { fig: S_FIG, eye: S_EYE }, cells: { KB, ZB, GW, GH, ox, oy } };
  return R.set('stand');
}
