// @ts-check
// anim/plan — the inside of the way onMany (../body/onMany.js): a body put together from masses and limbs, for whatever is no person and no four-legged
// animal: a small body on eight legs, a squat one on short folded legs, one high on backward knees, a table that walks, a machine on pistons, a dome with one
// eye and telescoping arms. It does the views, the bones, the gait, what lies before what in each view, the eyes and the shadow.
//
// A ROW FOR onMany(). Rest px at size 1: u forward, v up, z across, + the side nearer the camera in profile. Everything grows with `size`
//   body     { ramp, u, v: its middle over the floor, ru, rv: half its depth and height, across: width / depth (1.2), tilt, finish 'matte' | 'metal' | 'gloss',
//            base, pattern(u, v) => steps to add }: the trunk
//   head     { the same, u, v from the middle of the body, neck: a radius or { r, bend: px it bows forward, or [a third up, two thirds up] },
//            snout: { len, r, drop, ramp, front: the share of len it hangs down seen from the front (0.35) } }
//   eyes     { u, v on the head (or the body), spread: z to each side, 0 one eye, w, h, color, glint, emis, emisGI (0: it glows and lights nothing) }. They are
//            pulled inside the outline: spread + w / 2 up to head.ru x across - 1, clear of the snout
//   limbs    a list; each stands for a pair, mirrored to -z, unless pair: false. Near, far, near, far ... as the tables of gait.js count them
//     kind   'leg' puts a foot on the floor · 'arm' goes where pose.hands says, or hangs and swings
//     at [u, v, z] its root from the middle of the body · len [upper, lower] · bend 1: the joint points forward, -1 back · r [root, joint, tip]
//     foot [len, r, across]: seen from the front and back it is `across` px wide (from its radius and length) · hand: a radius · splay: the foot stands
//            this much farther out · home: its u at rest, or [near, far]
//     far { dim, ramp }: the one on the far side is `dim` steps darker (2 for a thin limb, else 1). Thin limbs that cross fuse with less
//     extend: px the lower part slides out to reach a hand target, as nested tubes · caps: true: a cap on the joint in colors.trim · foot ramp: footRamp
//   gait     { table: a name of GAITS (gait.js) or a list, stance, halfStride, lift, bob, hop: true: the whole body leaves the floor, stagger: px the feet of a
//            pair stand apart at rest (the foot's radius; 0 = feet side by side), smooth: true: it rides without rounding: for a large body near the eye }
//   hands    where the arms are at rest: two numbers for each, u and v from the root (they hang)
//   parts    more masses by name: { ramp, layer: 'back' | 'body' | 'head' | 'front', finish, dim, flat, seam } (createFigure); what they look like say
//   shapes   [{ part, on: 'body' | 'head', or one for each point, line: [[u, v, z], …], r: a radius for each point, 0 a line of 1 px, pair: true: on both sides,
//            u then may be [near, far] } or { part, on, ball: [u, v], r: [ru, rv], across, tilt }]. side 'rear': behind the body when it faces you ·
//            'fore': hidden from behind
//   marks    [{ on: 'body' | 'head' | a part, step, above, below: between two heights, every: [period, width]: stripes, bent: [v, slope]: they bend there }],
//            in the row's px; on a part in px of the picture, so that stripes keep their grain at any size
//   colors   coat, legs (the coat), trim, and what ramp: 'name' asks for, dark to light; a list in place of a name stands for itself
//
// THE RIDE. The body moves in whole px: the walk's bob, the crouch, the hop are rounded together, feet step in whole px, a breath lifts the top of the body
// by held steps of 1 px. So what hangs on it keeps one outline. Under 80 px leave gait.smooth alone.
// ORDER of one build, back to front: 'back' → limbs behind the body → [head, 'head' when the head is behind] → body → 'body' → [head, 'head'] → limbs in
// front → 'front'. In each layer the shapes, then add(fig, J, layer, k) of createBody: J has every joint in px, k is the scale; its own numbers times k.

import { createFigure } from './figure.js';
import { footCycle, legPhase, createFootSample, GAITS } from './gait.js';
import { bodyShadow } from './shadow.js';
import { actorBoxFrom } from './sheet.js';
import { liveStyle } from '../gfx/batch.js';
import { Z } from '../gfx/depth.js';
import { styled } from '../core/style.js';
import { wordOf } from '../core/options.js';

const TAU = Math.PI * 2;

/** what the drawing reads: a row with its ramps found, its marks as patterns, every number in px
 * @typedef {{ kind?: 'leg' | 'arm', at: [number, number, number], len: [number, number], bend: number, r: [number, number, number], ramp: ArrayLike<number>, pair?: boolean,
 *   foot?: number[], far?: { dim?: number, ramp?: ArrayLike<number> }, footRamp?: ArrayLike<number>, hand?: number, splay?: number, home?: number | [number, number],
 *   extend?: number, caps?: boolean, finish?: any, pattern?: any }} PlanLimb */

/**
 * @typedef {Object} PlanJoints
 * @property {number} n   limbs, each side counted
 * @property {number} bodyU @property {number} bodyV @property {number} headU @property {number} headV   they move in
 *           whole px from their rest places (unless gait.smooth)
 * @property {Float64Array} hipU @property {Float64Array} hipV @property {Float64Array} hipZ
 * @property {Float64Array} jointU @property {Float64Array} jointV
 * @property {Float64Array} tipU @property {Float64Array} tipV @property {Float64Array} tipZ
 * @property {Uint8Array} spec   which limbs[] entry each instance comes from
 */

/**
 * Nested tubes from (u0, v0, z0) to (u1, v1, z1): n segments, each a little thinner, with a collar ring (in `collar`,
 * or the same part) where one slides out of the next. A telescoping arm, a piston, an antenna, a spyglass.
 * @param {import('./figure.js').Figure} fig
 * @param {number} u0 @param {number} v0 @param {number} z0 @param {number} u1 @param {number} v1 @param {number} z1
 * @param {number} n segments (1–6) @param {number} r0 base radius @param {number} r1 tip radius
 * @param {number} part @param {number} [collar] part id of the rings (default: none)
 */
export function telescope(fig, u0, v0, z0, u1, v1, z1, n, r0, r1, part, collar = 0) {
  const k = n < 1 ? 1 : n > 6 ? 6 : n | 0;
  for (let i = 0; i < k; i++) {
    const a = i / k, b = (i + 1) / k + (i < k - 1 ? 0.04 : 0);   // segments overlap a little
    const r = r0 + (r1 - r0) * (k > 1 ? i / (k - 1) : 0);
    fig.capsuleZ(u0 + (u1 - u0) * a, v0 + (v1 - v0) * a, z0 + (z1 - z0) * a,
      u0 + (u1 - u0) * b, v0 + (v1 - v0) * b, z0 + (z1 - z0) * b, r, r * 0.92, part);
    if (collar && i > 0) fig.capsuleZ(u0 + (u1 - u0) * a, v0 + (v1 - v0) * a, z0 + (z1 - z0) * a,
      u0 + (u1 - u0) * (a + 0.02), v0 + (v1 - v0) * (a + 0.02), z0 + (z1 - z0) * (a + 0.02), r * 1.3, r * 1.3, collar);
  }
}

/**
 * The bone lengths a telescoping two-bone limb needs to reach a target: out[0] = l1, out[1] = the fore bone (l2 plus
 * up to `extend` when the target is beyond l1 + l2), out[2] = how far it telescoped (0..extend).
 * @param {number} l1 @param {number} l2 @param {number} extend @param {number} dist root → target
 * @param {Float64Array | number[]} out
 */
export function reachLengths(l1, l2, extend, dist, out) {
  const need = dist / 0.97 - l1 - l2, e = need <= 0 ? 0 : need > extend ? extend : need;
  out[0] = l1; out[1] = l2 + e; out[2] = e;
  return out;
}

/** a mass with every rest number × k; its pattern still reads the unscaled (u, v) @param {any} m @param {number} k */
function scaleMass(m, k) {
  const pf = m.pattern;
  return { ...m, u: (m.u ?? 0) * k, v: (m.v ?? 0) * k, ru: m.ru * k, rv: m.rv * k,
    pattern: pf ? (/** @type {number} */ u, /** @type {number} */ v) => pf(u / k, v / k) : null };
}

/** a row with every number × k @param {any} o @param {number} k @returns {any} */
function scaleOptions(o, k) {
  const times = (/** @type {any} */ a) => (Array.isArray(a) ? a.map((x) => x * k) : a === undefined ? undefined : a * k);
  /** @type {any} */ const out = { ...o, scale: 1, body: scaleMass(o.body, k) };
  if (o.head) {
    const h = /** @type {any} */ (scaleMass(o.head, k)), nk = o.head.neck, sn = o.head.snout;
    if (nk !== undefined) h.neck = typeof nk === 'number' ? nk * k : { r: nk.r * k, bend: times(nk.bend) };
    if (sn) h.snout = { ...sn, len: sn.len * k, r: sn.r * k, drop: (sn.drop ?? 0) * k };
    out.head = h;
  }
  if (o.eyes) out.eyes = { ...o.eyes, u: o.eyes.u * k, v: o.eyes.v * k, spread: (o.eyes.spread ?? 0) * k,
    w: Math.max(1, Math.round((o.eyes.w ?? 1) * k)), h: Math.max(1, Math.round((o.eyes.h ?? 2) * k)) };
  if (o.limbs) out.limbs = o.limbs.map((sp) => {
    const pf = sp.pattern;
    return { ...sp, at: times(sp.at), len: times(sp.len), r: times(sp.r), foot: times(sp.foot), hand: times(sp.hand), splay: times(sp.splay),
      home: times(sp.home), extend: times(sp.extend), pattern: pf ? (/** @type {number} */ u, /** @type {number} */ v) => pf(u / k, v / k) : null };
  });
  if (o.gait) out.gait = { ...o.gait, halfStride: times(o.gait.halfStride), lift: times(o.gait.lift), bob: times(o.gait.bob), stagger: times(o.gait.stagger) };
  if (o.size) out.size = [Math.ceil(o.size[0] * k), Math.ceil(o.size[1] * k)];
  if (o.hands) out.hands = Array.from(o.hands, (x) => x * k);
  return out;
}

/** the steps the marks of a row add to one mass, by its name; null: it has none @param {any[]} marks @param {string} on */
function markOf(marks, on) {
  const list = marks.filter((m) => m.on === on);
  if (!list.length) return null;
  return (/** @type {number} */ u, /** @type {number} */ v) => {
    for (const m of list) {
      if ((m.above !== undefined && !(v > m.above)) || (m.below !== undefined && !(v < m.below))) continue;
      if (m.every) { const x = m.bent ? u + Math.abs(v - m.bent[0]) * m.bent[1] : u; if (!(((x % m.every[0]) + m.every[0]) % m.every[0] < m.every[1])) continue; }
      return m.step;
    }
    return 0;
  };
}

/**
 * A row as the drawing reads it. @param {Record<string, any>} row @param {Record<string, any>} colors @param {any} more parts of the caller's own
 */
function readRow(row, colors, more) {
  const { body, head, limbs = [], gait = {}, marks = [], eyes, hands, grid, parts = {} } = row;
  const ramp = (/** @type {any} */ r, usual = 'coat') => {
    if (r && typeof r !== 'string') return r;
    const c = colors[r ?? usual] ?? (r === undefined || r === 'legs' ? colors.coat : undefined);
    if (!c) throw new Error(`onMany: no ramp "${r ?? usual}" in colors (have: ${Object.keys(colors).join(', ') || 'none'})`);
    return c;
  };
  const mass = (/** @type {any} */ m, /** @type {string} */ on) => ({ ...m, ramp: ramp(m.ramp), pattern: m.pattern ?? markOf(marks, on) });
  return {
    body: mass(body, 'body'), head: head ? { ...mass(head, 'head'), ...(head.snout ? { snout: { ...head.snout, ramp: head.snout.ramp && ramp(head.snout.ramp) } } : {}) } : null, eyes, hands, size: grid, trim: colors.trim,
    limbs: limbs.map((/** @type {any} */ l) => ({ ...l, ramp: ramp(l.ramp, 'legs'), footRamp: l.footRamp && ramp(l.footRamp), far: l.far && { ...l.far, ramp: l.far.ramp && ramp(l.far.ramp) } })),
    gait: { ...gait, table: typeof gait.table === 'string' ? GAITS[wordOf('onMany: gait.table', gait.table, Object.keys(GAITS))] : gait.table },
    parts: Object.fromEntries(Object.entries({ ...parts, ...more }).map(([k, p]) => [k, { ...p, ramp: ramp(p.ramp), pattern: p.pattern ?? markOf(marks, k) }])),
  };
}

/**
 * The shapes of a row, for drawing: every point as [on the head, u near, u far, v, z], × k. A shape lies in the layer of its part.
 * @param {any[]} list @param {number} k @param {Record<string, any>} parts
 */
const readShapes = (list, k, parts) => list.map((s) => {
  if (!parts[s.part]) throw new Error(`onMany: a shape of "${s.part}", which parts does not have (have: ${Object.keys(parts).join(', ') || 'none'})`);
  const on = (/** @type {number} */ i) => ((Array.isArray(s.on) ? s.on[i] : s.on) === 'head' ? 1 : 0), two = (/** @type {any} */ u) => (Array.isArray(u) ? u : [u, u]);
  const pts = (s.line ?? [s.ball]).map((/** @type {any[]} */ p, /** @type {number} */ i) => [on(i), two(p[0])[0] * k, two(p[0])[1] * k, p[1] * k, (p[2] ?? 0) * k]);
  const r = (/** @type {number} */ i) => { const v = Array.isArray(s.r) ? s.r[i] : s.r; return v === 0 ? 0.5 : v * k; };
  return { part: s.part, layer: parts[s.part].layer ?? 'front', side: s.side, pair: s.pair === true, ball: !!s.ball, across: s.across ?? 1, tilt: s.tilt ?? 0, pts, r: pts.map((/** @type {any} */ _, /** @type {number} */ i) => r(i)), rv: s.ball ? s.r[1] * k : 0 };
});

/**
 * A body from masses and limbs, scale 1 at `k` 1. What a row says: the header.
 * @param {{ row: Record<string, any>, colors: Record<string, any>, size?: number, k?: number, light?: ArrayLike<number>, outline?: number | null, edge?: any, mat?: any,
 *   shadow?: boolean | 'full', z?: number, name?: string, parts?: Record<string, any>, add?: (fig: import('./figure.js').Figure, J: PlanJoints, layer: string, k: number) => void }} q
 */
export function rigMany(q) {
  const UK = q.k ?? 1, K = q.size === undefined ? UK : Math.round((q.size / (q.row.body.v + q.row.body.rv)) * 1e9) / 1e9;
  /** @type {any} */ let o = readRow(q.row, q.colors, q.parts);
  if (K !== 1) o = scaleOptions(o, K);
  o = styled({ ...o, outline: q.outline, light: q.light, edge: q.edge, mat: q.mat, shadow: q.shadow, z: q.z, name: q.name }, o.body.ramp, o.head && o.head.ramp);
  const add = q.add, SHAPES = readShapes(q.row.shapes ?? [], K, o.parts);
  const body = o.body, head = o.head ?? null, specs = o.limbs ?? [], gt = o.gait ?? {};
  // (the gait's own px, half stride 3, lift 2, bob 1 at 640 x 360, follow the frame; give your own from the length of the legs)
  const table = gt.table ?? GAITS.biped, stance = gt.stance ?? 0.62, lift = gt.lift ?? Math.max(1, 2 * UK), bobA = gt.bob ?? Math.max(1, UK);
  const hop = gt.hop === true, smooth = gt.smooth === true;
  const bodyAcross = body.across ?? 1.2, headAcross = head?.across ?? 1;
  // ---- limb instances ----
  /** @type {number[]} */ const inst = [];
  specs.forEach((sp, k) => { inst.push(k); if (sp.pair !== false) inst.push(k); });
  const n = inst.length;
  if (n > 16) throw new Error('onMany: at most 16 limbs, each side counted');
  const SIDE = new Float64Array(n), LEG = new Int8Array(n), ARM = new Int8Array(n);
  { let legI = 0, armI = 0; const seen = new Uint8Array(specs.length);
    for (let i = 0; i < n; i++) {
      const k = inst[i]; SIDE[i] = seen[k]++ ? -1 : 1;
      if (specs[k].kind === 'arm') { ARM[i] = armI++; LEG[i] = -1; } else { LEG[i] = legI++; ARM[i] = -1; }
    }
  }
  const nArms = ARM.reduce((m, a) => Math.max(m, a + 1), 0), nLegs = LEG.reduce((m, a) => Math.max(m, a + 1), 0);
  // the number of distinct foot phases: the body bobs once per support change
  const legPh = new Set(); for (let i = 0; i < Math.max(1, nLegs); i++) legPh.add(table[i % table.length]);
  const bobK = Math.max(1, legPh.size);
  // per limb spec: the foot's width across, its rest places (near, far) and the far twin's material
  const NS = specs.length, FA = new Float64Array(NS), HOME = new Float64Array(NS * 2);
  /** a limb whose joint is under 6 px thick: its far twin needs two steps between it and the near one */
  const thin = (/** @type {PlanLimb} */ sp) => sp.r[1] < 3;
  /** a limb with an instance on the far side of the body: a pair (its mirrored twin), or an unpaired limb rooted at −z */
  const hasFar = (/** @type {PlanLimb} */ sp) => sp.pair !== false || sp.at[2] < 0;
  /** a limb whose far instance has a material of its own choosing or needs the two-step split */
  const split = (/** @type {PlanLimb} */ sp) => hasFar(sp) && (thin(sp) || sp.far !== undefined);
  specs.forEach((sp, k) => {
    if (sp.foot) FA[k] = sp.foot[2] ?? Math.max(2 * sp.foot[1] + 2, 2 * sp.r[2] + 3, 0.6 * sp.foot[0]);
    const hm = sp.home, paired = sp.pair !== false && sp.kind !== 'arm';
    const st = paired && typeof hm !== 'object' ? gt.stagger ?? Math.max(1, Math.round(sp.foot ? sp.foot[1] : sp.r[2])) : 0;
    HOME[2 * k] = (typeof hm === 'object' ? hm[0] : hm ?? 0) + st; HOME[2 * k + 1] = (typeof hm === 'object' ? hm[1] : hm ?? 0) - st;
  });

  // ---- parts, back → front ----
  /** @type {Record<string, import('./figure.js').FigurePart>} */ const parts = {};
  const extra = o.parts ?? {};
  const layer = (/** @type {string} */ name) => { for (const k in extra) if ((extra[k].layer ?? 'front') === name) parts[k] = extra[k]; };
  const mat = (/** @type {any} */ m, /** @type {number} */ dim) => ({ ramp: m.ramp, dim, finish: m.finish, pattern: m.pattern ?? null, base: m.base });
  layer('back');
  // limb${k}B is the FAR instance's material (two steps under the near one on a thin limb): the mirrored twin of a
  // pair, or an unpaired limb rooted at −z. Such a limb also gets limb${k}M, one step down: a limb that is behind the
  // body without being on the far side (both legs from the back). A limb with no far instance keeps limb${k}B, one
  // step down, for behind the body
  specs.forEach((sp, k) => {
    parts[`limb${k}B`] = split(sp) ? { ...mat(sp, sp.far?.dim ?? (thin(sp) ? 2 : 1)), ramp: sp.far?.ramp ?? sp.ramp } : mat(sp, 1);
    if (split(sp)) parts[`limb${k}M`] = mat(sp, 1);
    if (sp.footRamp) parts[`foot${k}B`] = { ramp: sp.footRamp, dim: 1, finish: sp.finish };
  });
  if (o.trim) parts.trimB = { ramp: o.trim, dim: 1, finish: 'metal' };
  parts.body = mat(body, 0);
  layer('body');
  if (head) {
    // the snout seen from behind is its own part, declared BEHIND the head: the head covers it and takes no seam from it
    if (head.snout) parts.snoutB = { ramp: head.snout.ramp ?? head.ramp, dim: 1, finish: head.finish };
    parts.head = mat(head, 0);
    if (head.snout) parts.snout = { ramp: head.snout.ramp ?? head.ramp, finish: head.finish, join: head.snout.ramp ? undefined : 'head' };
  }
  layer('head');
  specs.forEach((sp, k) => {
    parts[`limb${k}`] = mat(sp, 0);
    if (sp.footRamp) parts[`foot${k}`] = { ramp: sp.footRamp, finish: sp.finish };
  });
  if (o.trim) parts.trim = { ramp: o.trim, finish: 'metal' };
  layer('front');

  // ---- grid size from the extents ----
  let ext = body.ru * Math.max(1, bodyAcross) + Math.abs(body.u ?? 0), top = body.v + body.rv;
  if (head) {
    ext = Math.max(ext, Math.abs(head.u ?? 0) + head.ru * Math.max(1, headAcross) + (head.snout ? head.snout.len : 0));
    top = Math.max(top, body.v + (head.v ?? 0) + head.rv);
  }
  for (let k = 0; k < NS; k++) {
    const sp = specs[k], L = sp.len[0] + sp.len[1] + (sp.extend ?? 0) + (sp.foot ? sp.foot[0] : 0);
    ext = Math.max(ext, Math.abs(sp.at[0]) + L, Math.abs(sp.at[2]) + (sp.splay ?? 0) + Math.max(L * 0.6, FA[k]));
    top = Math.max(top, body.v + sp.at[1] + L);
  }
  const GW = o.size ? o.size[0] : Math.ceil(ext * 2) + 14, GH = o.size ? o.size[1] : Math.ceil(top + lift * 3) + 12;
  const fig = createFigure({ size: [GW, GH], outline: o.outline, ownLine: o.ownLine, edge: o.edge, light: o.light ?? [-0.6, -0.8], parts, root: [GW >> 1, GH - 4] });
  const P = fig.part;
  const LB = new Uint8Array(NS), LM = new Uint8Array(NS), LF = new Uint8Array(NS), FB = new Uint8Array(NS), FM = new Uint8Array(NS), FF = new Uint8Array(NS), SPLIT = new Uint8Array(NS);
  specs.forEach((sp, k) => {
    SPLIT[k] = split(sp) ? 1 : 0;
    LB[k] = P[`limb${k}B`]; LM[k] = SPLIT[k] ? P[`limb${k}M`] : LB[k]; LF[k] = P[`limb${k}`];
    FB[k] = sp.footRamp ? P[`foot${k}B`] : LB[k]; FM[k] = sp.footRamp ? P[`foot${k}B`] : LM[k]; FF[k] = sp.footRamp ? P[`foot${k}`] : LF[k];
  });
  const TB = o.trim ? P.trimB : 0, TF = o.trim ? P.trim : 0;

  const zz = o.z ?? Z.ACTOR;
  const S_FIG = liveStyle({ z: zz, occ: 0, emis: 0, emisGI: null, outline: null, shade: 'flat', mat: o.mat ?? 0 });
  // a glowing eye glows but lights nothing (emisGI 0): an eye with emisGI above 0 lights a pale disc round the figure
  const S_EYE = liveStyle({ z: zz - 0.004, occ: 0, emis: o.eyes?.emis ?? 0, emisGI: o.eyes?.emisGI ?? 0, outline: null, shade: 'flat', mat: o.mat ?? 0 });
  const ZS = new Float64Array([zz]);

  const pose = {
    /** @type {'stand' | 'walk' | 'crouch'} */ mode: 'stand',
    stride: 0, halfStride: gt.halfStride ?? 3 * UK, lift: NaN, yaw: NaN, turn: 1, dx: 0, sy: 1, lean: 0,
    breath: 0, bob: 0, crouch: 0, look: 0, nod: 0, blink: 0, swing: 0.35, /** radians the walk goes off the way it faces: a crab's is a quarter turn */ way: 0,
    hands: new Float64Array(Math.max(2, nArms * 2)).fill(NaN).map((v, i) => o.hands?.[i] ?? v),
    /** two numbers per leg instance: u offset from the foot's rest place, v height above the ground (NaN = the mode's) */
    feet: new Float64Array(Math.max(2, nLegs * 2)).fill(NaN),
  };
  /** @type {PlanJoints} */
  const J = {
    n, bodyU: 0, bodyV: 0, headU: 0, headV: 0,
    hipU: new Float64Array(n), hipV: new Float64Array(n), hipZ: new Float64Array(n),
    jointU: new Float64Array(n), jointV: new Float64Array(n), tipU: new Float64Array(n), tipV: new Float64Array(n), tipZ: new Float64Array(n),
    spec: Uint8Array.from(inst),
  };
  const FR = { turn: 1, dx: 0, sy: 1, shear: 0, yaw: NaN };
  const FS = createFootSample(), A = new Float64Array(2), RL = new Float64Array(3);
  const DEP = new Float64Array(n), ORD = new Int8Array(n), BB = new Float64Array(4), HS = new Float64Array(4);
  const ex = o.eyes, eyes = { n: 0, x: new Int32Array(2), y: new Int32Array(2), on: new Uint8Array(2), h: ex?.h ?? 2, w: ex?.w ?? 1 };
  const eyeCol = ex?.color ?? o.outline;
  /** the eyes as they are drawn over the figure, px from its root */
  const marks = { n: 0, x: new Int16Array(4), y: new Int16Array(4), w: new Uint8Array(4), h: new Uint8Array(4), c: new Int32Array(4) };
  const mark = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ c) => { const k = marks.n++; marks.x[k] = x; marks.y[k] = y; marks.w[k] = w; marks.h[k] = h; marks.c[k] = c; };
  let mode = /** @type {string} */ ('stand');
  // the neck: a radius and up to two bows along u (a third and two thirds of the way up)
  const nk = head ? head.neck : undefined, neckR = typeof nk === 'object' ? nk.r : nk ?? 0;
  const nb = typeof nk === 'object' ? nk.bend : undefined;
  const NB = new Float64Array(typeof nb === 'object' ? [nb[0], nb[1], 2] : nb ? [nb, 0, 1] : [0, 0, 0]);

  // what the body says about itself for the view checks (readable.js): the parts by role and the last build's facts
  const legSpecs = specs.map((sp, k) => k).filter((k) => specs[k].kind !== 'arm');
  const FACT = new Float64Array([nLegs, 0, legSpecs.length > 0 && legSpecs.every((k) => !!specs[k].foot) ? 1 : 0]);
  const legNames = legSpecs.flatMap((k) => (SPLIT[k] ? [`limb${k}`, `limb${k}B`, `limb${k}M`] : [`limb${k}`, `limb${k}B`]));
  // the thin near / far pairs the limb-split rule reads: a mirrored pair is [limb k, limb k B]; an unpaired thin limb
  // on the far side goes with the unpaired limb of its kind on the near side whose root is nearest along u
  /** @type {Array<[string, string]>} */ const pairNames = [];
  specs.forEach((sp, k) => {
    if (!thin(sp)) return;
    if (sp.pair !== false) { pairNames.push([`limb${k}`, `limb${k}B`]); return; }
    if (!(sp.at[2] < 0)) return;
    let best = -1;
    specs.forEach((q, j) => {
      if (q.pair !== false || q.kind !== sp.kind || !(q.at[2] > 0)) return;
      if (best < 0 || Math.abs(q.at[0] - sp.at[0]) < Math.abs(specs[best].at[0] - sp.at[0])) best = j;
    });
    if (best >= 0) pairNames.push([`limb${best}`, `limb${k}B`]);
  });
  const headNames = head ? Object.keys(parts).filter((nm) => nm === 'head' || nm === 'snout' || nm === 'snoutB' || (extra[nm] && extra[nm].layer === 'head')) : ['body'];
  fig.rig = {
    legs: legNames,
    feet: legNames.map((nm) => { const k = Number(/\d+/.exec(nm)); return specs[k].footRamp ? (nm === `limb${k}` ? `foot${k}` : `foot${k}B`) : nm; }),
    head: headNames, face: head && head.snout ? ['snout', 'snoutB'] : [],
    pairs: pairNames,
    eyes: ex ? { want: (ex.spread ?? 0) > 0 ? 2 : 1, on: eyes.on, x: eyes.x, y: eyes.y, w: eyes.w, h: eyes.h } : null,
    v: FACT,
  };

  /** one limb instance i at its place; front: it is in front of the body in this view. Its material: the far one
   *  (limb${k}B) while it is the far instance of a split limb (a pair's mirrored twin, an unpaired limb at −z) in a
   *  view that has a far side, else by the body: the near material in front of it, one step down behind it */
  function limb(/** @type {number} */ i, /** @type {boolean} */ front) {
    const k = inst[i], sp = specs[k], ta = fig.turn < 0 ? -fig.turn : fig.turn;
    const far = SPLIT[k] === 1 && (SIDE[i] < 0 || sp.pair === false) && ta > 0.34;
    const part = far ? LB[k] : front ? LF[k] : LM[k], fpart = far ? FB[k] : front ? FF[k] : FM[k];
    const hu = J.hipU[i], hv = J.hipV[i], hz = J.hipZ[i];
    let tu = J.tipU[i], tv = J.tipV[i];
    const tz = J.tipZ[i];
    let l1 = sp.len[0], l2 = sp.len[1], ext2 = 0;
    if (sp.extend) {
      const d = Math.sqrt((tu - hu) * (tu - hu) + (tv - hv) * (tv - hv));
      reachLengths(l1, l2, sp.extend, d, RL); l2 = RL[1]; ext2 = RL[2];
    }
    fig.z(hz);
    if (ext2 > 0.5) {                                      // the upper bone, then the fore part as nested tubes
      fig.limbZ(hu, hv, hz, tu, tv, tz, l1, l2, sp.bend, sp.r[0], sp.r[1], sp.r[1], part);
      const ju = fig.joint.ju, jv = fig.joint.jv, eu = fig.joint.eu, ev = fig.joint.ev, jz = hz + (tz - hz) * 0.6;
      // repaint the fore bone as tubes over the plain capsule: 2–4 segments by how far it reaches
      telescope(fig, ju, jv, jz, eu, ev, tz, 2 + Math.min(2, Math.floor(ext2 / Math.max(2, sp.len[1] * 0.5))), sp.r[1], sp.r[2], part, front && !far ? TF : TB);
    } else fig.limbZ(hu, hv, hz, tu, tv, tz, l1, l2, sp.bend, sp.r[0], sp.r[1], sp.r[2], part);
    J.jointU[i] = fig.joint.ju; J.jointV[i] = fig.joint.jv; J.tipU[i] = tu = fig.joint.eu; J.tipV[i] = tv = fig.joint.ev;
    if (sp.caps && (TF || TB)) {
      const jz = hz + (tz - hz) * 0.6;
      fig.capsuleZ(fig.joint.ju, fig.joint.jv, jz, fig.joint.ju, fig.joint.jv, jz, sp.r[1] * 1.35, sp.r[1] * 1.35, front && !far ? TF : TB);
    }
    if (sp.foot) {
      fig.capsuleZ(tu - sp.foot[1] * 0.3, tv, tz, tu + sp.foot[0], tv - 0.2, tz + (sp.splay ? Math.sign(tz) * sp.foot[1] : 0), sp.foot[1], sp.foot[1] * 0.85, fpart);
      // toward the front and the back the capsule foreshortens to its radius: there the foot is a mass `across` px wide
      const af = fig.front < 0 ? -fig.front : fig.front;
      if (af > 0.75) {
        fig.z(tz); fig.solid(FA[k] / sp.foot[0]);
        fig.ellipse(tu + sp.foot[0] * 0.5, tv, sp.foot[0] * 0.5, sp.foot[1], fpart);
        fig.solid(0);
      }
    } else if (sp.hand) { fig.z(tz); fig.ellipse(tu, tv, sp.hand, sp.hand * 0.95, fpart); }
  }

  /** the shapes of the row in a layer, then the caller's own @param {string} layer */
  function more(layer) {
    for (let i = 0; i < SHAPES.length; i++) {
      const s = SHAPES[i], id = P[s.part];
      if ((s.side === 'rear' && fig.front > 0.3 ? 'back' : s.layer) !== layer || (s.side === 'fore' && !(fig.front > -0.3))) continue;
      for (let e = s.pair ? -1 : 1; e <= 1; e += 2) {
        const w = e < 0 ? 2 : 1;
        for (let j = s.ball ? 0 : 1; j < s.pts.length; j++) {
          const b = s.pts[j], ub = (b[0] ? J.headU : J.bodyU) + b[w], vb = (b[0] ? J.headV : J.bodyV) + b[3], zb = e * b[4];
          if (s.ball) { fig.z(zb); fig.solid(s.across); fig.ellipse(ub, vb, s.r[0], s.rv, id, s.tilt); fig.solid(0); continue; }
          const a = s.pts[j - 1], ua = (a[0] ? J.headU : J.bodyU) + a[w], va = (a[0] ? J.headV : J.bodyV) + a[3], za = e * a[4];
          if (za === zb) { fig.z(za); fig.capsule(ua, va, ub, vb, s.r[j - 1], s.r[j], id); } else fig.capsuleZ(ua, va, za, ub, vb, zb, s.r[j - 1], s.r[j], id);
        }
      }
      fig.z(0);
    }
    if (add) add(fig, J, layer, K);
  }

  function build() {
    const p = pose;
    mode = p.mode;
    FR.turn = p.turn; FR.yaw = p.yaw; FR.dx = p.dx; FR.sy = p.sy; FR.shear = p.lean;
    fig.begin(FR);
    // ---- the body's height: crouch, walk bob, hop arc; one offset, rounded once (whole px unless gait.smooth) ----
    let off = p.bob - p.crouch * body.v * 0.3, hopLift = 0;
    const liftNow = p.lift === p.lift ? p.lift : lift;
    if (mode === 'walk') {
      if (hop) {
        footCycle(FS, legPhase(p.stride, table, 0), stance, p.halfStride, liftNow);
        hopLift = -FS.y * 1.6; off += hopLift;              // the whole body leaves the ground in the swing
      } else off += bobA * 0.5 * (1 - Math.cos(TAU * bobK * p.stride));
    }
    const offQ = smooth ? off : Math.round(off), fr = off - Math.round(off);
    FACT[1] = smooth ? (fr < 0 ? -fr : fr) : 0;
    const bu = body.u ?? 0, bv = body.v + offQ;
    // the breath: in held whole-px steps it lifts the body's top (the underside stays); smooth, the radius swells
    const br = smooth ? 0 : Math.round(p.breath * Math.max(1, body.rv * 0.04));
    const brv = smooth ? body.rv * (1 + p.breath * 0.04) : body.rv + br * 0.5;
    J.bodyU = bu; J.bodyV = bv;
    // ---- limb roots, targets, depth ----
    for (let i = 0; i < n; i++) {
      const k = inst[i], sp = specs[k], sd = SIDE[i];
      const hu = bu + sp.at[0], hv = bv + sp.at[1], hz = sp.at[2] * sd;
      J.hipU[i] = hu; J.hipV[i] = hv; J.hipZ[i] = hz;
      if (LEG[i] >= 0) {
        const g = LEG[i], pu = p.feet[2 * g], pv = p.feet[2 * g + 1], walk = mode === 'walk';
        // at rest the feet of a pair stand apart in u (HOME holds near and far); a walk starts from the spec's own home
        let fu = hu + (walk ? (HOME[2 * k] + HOME[2 * k + 1]) * 0.5 : HOME[2 * k + (sd < 0 ? 1 : 0)]), fv = (sp.foot ? sp.foot[1] : sp.r[2]) + 0.2, fz = 0;
        if (pu === pu && pv === pv) { fu = hu + (HOME[2 * k] + HOME[2 * k + 1]) * 0.5 + pu; fv += pv; }      // a foot target
        else if (walk) {
          footCycle(FS, legPhase(p.stride, table, g), stance, p.halfStride, liftNow);
          const du = p.way ? FS.x * Math.cos(p.way) : FS.x, dv = hop ? hopLift * 0.5 - FS.y * 0.3 : -FS.y;
          if (p.way) { fz = FS.x * Math.sin(p.way); if (!smooth) fz = Math.round(fz); }
          fu += smooth ? du : Math.round(du); fv += smooth ? dv : Math.round(dv);
        }
        J.tipU[i] = fu; J.tipV[i] = fv; J.tipZ[i] = hz + sd * (sp.splay ?? 0) + fz;
      } else {
        const a = ARM[i];
        let tu = p.hands[2 * a], tv = p.hands[2 * a + 1];
        if (tu !== tu || tv !== tv) {                        // hang, and swing against the same-side leg
          const sw = (mode === 'walk' ? p.swing * Math.cos(TAU * p.stride + (sd > 0 ? Math.PI : 0)) : 0) + 0.12 * sd;
          const L = (sp.len[0] + sp.len[1]) * 0.94;
          tu = hu + Math.sin(sw) * L; tv = hv - Math.cos(sw) * L;
        }
        J.tipU[i] = tu; J.tipV[i] = tv; J.tipZ[i] = hz + sd * (sp.splay ?? 0);
      }
      DEP[i] = fig.depth(sp.at[0], hz); ORD[i] = i;
    }
    // sort the instances by depth (insertion sort, n ≤ 16)
    for (let i = 1; i < n; i++) {
      const v = ORD[i], d = DEP[v];
      let j = i - 1;
      while (j >= 0 && DEP[ORD[j]] > d) { ORD[j + 1] = ORD[j]; j--; }
      ORD[j + 1] = v;
    }
    more('back');
    for (let j = 0; j < n; j++) { const i = ORD[j]; if (DEP[i] < -0.01) limb(i, false); }
    // ---- head position (its look and nod offsets in whole px) ----
    let hU = 0, hV = 0, headBehind = false;
    if (head) {
      const nod = Math.sin(p.nod) * head.ru * 0.3;
      hU = bu + (head.u ?? 0) + (smooth ? p.look : Math.round(p.look)); hV = bv + (head.v ?? 0) - (smooth ? nod : Math.round(nod));
      headBehind = fig.depth(head.u ?? 0, 0) < -0.5;
      J.headU = hU; J.headV = hV;
      HS[0] = hU; HS[1] = hV; HS[2] = bu; HS[3] = bv;
      if (headBehind) { headShapes(); more('head'); }     // the 'head' layer follows the head
    }
    // ---- body ----
    fig.z(0); fig.solid(bodyAcross);
    fig.ellipse(bu, bv + br * 0.5, body.ru, brv, P.body, body.tilt ?? 0);
    fig.solid(0);
    more('body');
    if (head && !headBehind) headShapes();
    if (!headBehind) more('head');
    for (let j = 0; j < n; j++) { const i = ORD[j]; if (DEP[i] >= -0.01) limb(i, true); }
    fig.z(0);
    more('front');
    fig.finish();
    // ---- eyes: each shows while its spot faces the camera; the rect is centred on the spot and kept inside the head ----
    eyes.n = 0;
    if (ex) {
      const cu = head ? hU : bu, cv = head ? hV : bv, sp = ex.spread ?? 0, cnt = sp > 0 ? 2 : 1;
      const ru = head ? head.ru : body.ru, hp = head ? P.head : P.body;
      fig.z(0); fig.at(cu, cv, A);
      const mid = Math.round(A[0]);                         // the head's centre column
      for (let e = 0; e < cnt; e++) {
        const z = e ? -sp : sp;
        fig.z(z); fig.at(cu + ex.u, cv + ex.v, A);
        let x = Math.round(A[0] - eyes.w * 0.5);
        const y = Math.floor(A[1]);
        let vis = fig.depth(ex.u + ru * 0.25, z) > -0.15 * ru;
        if (vis && !eyeInside(x, y, hp)) {
          // the nearest place wholly on the head: toward the centre column (off the outline), or up to 2 px out (off a snout)
          const dir = x + eyes.w * 0.5 > mid ? -1 : 1;
          for (let s = 1; s <= eyes.w + 2; s++) {
            if (eyeInside(x + s * dir, y, hp)) { x += s * dir; break; }
            if (s <= 2 && eyeInside(x - s * dir, y, hp)) { x -= s * dir; break; }
          }
        }
        if (e && eyes.n && eyes.x[0] === x) vis = false;      // two eyes on one spot are one eye
        eyes.x[e] = x; eyes.y[e] = y; eyes.on[e] = vis ? 1 : 0; if (vis) eyes.n++;
      }
      fig.z(0);
    }
    marks.n = 0;
    if (eyes.n) for (let e = 0; e < 2; e++) {
      if (!eyes.on[e]) continue;
      const x = eyes.x[e], y = eyes.y[e], w = eyes.w;
      if (pose.blink) { mark(x, y + eyes.h - 1, w + 1, 1, o.outline); continue; }
      mark(x, y, w, eyes.h, eyeCol);
      if (ex.glint !== undefined && w > 1) mark(x + (fig.lit[0] < 0 ? 0 : w - 1), y, 1, 1, ex.glint);
    }
  }

  /** is the eye rect at root-relative (x, y) wholly on inside cells of part hp (not on its outline, not off it)? */
  function eyeInside(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ hp) {
    const G = fig.G, W = G.w, pa = G.part;
    for (let j = 0; j < eyes.h; j++) for (let i = 0; i < eyes.w; i++) {
      const gx = x + i + G.ox, gy = y + j + G.oy;
      if (gx < 1 || gy < 1 || gx >= W - 1 || gy >= G.h - 1) return false;
      const c = gy * W + gx;
      if (pa[c] !== hp || pa[c - 1] === 0 || pa[c + 1] === 0 || pa[c - W] === 0 || pa[c + W] === 0) return false;
    }
    return true;
  }

  /** neck, head and snout (the frame is read from HS: no doubles cross the call) */
  function headShapes() {
    if (!head) return;
    const hU = HS[0], hV = HS[1], bu = HS[2], bv = HS[3];
    if (neckR) {
      // from 45 % of the way out of the body to the head: straight, or bowed along u through one or two via points
      const u0 = bu + (head.u ?? 0) * 0.45, v0 = bv + (head.v ?? 0) * 0.45, m = NB[2];
      fig.z(0);
      if (m === 0) fig.capsule(u0, v0, hU, hV, neckR, neckR * 0.9, P.head);
      else if (m === 1) {
        const mu = (u0 + hU) * 0.5 + NB[0], mv = (v0 + hV) * 0.5;
        fig.capsule(u0, v0, mu, mv, neckR, neckR * 0.95, P.head); fig.capsule(mu, mv, hU, hV, neckR * 0.95, neckR * 0.9, P.head);
      } else {
        const au = u0 + (hU - u0) / 3 + NB[0], av = v0 + (hV - v0) / 3, cu = u0 + ((hU - u0) * 2) / 3 + NB[1], cv = v0 + ((hV - v0) * 2) / 3;
        fig.capsule(u0, v0, au, av, neckR, neckR * 0.97, P.head); fig.capsule(au, av, cu, cv, neckR * 0.97, neckR * 0.93, P.head);
        fig.capsule(cu, cv, hU, hV, neckR * 0.93, neckR * 0.9, P.head);
      }
    }
    const sn = head.snout, back = fig.front < -0.2;
    // the snout: along u in profile; toward the front it hangs down from the face (a wedge under the eye line);
    // from behind it goes BEHIND the head, as its own part
    if (sn && back) snoutShape(hU, hV, P.snoutB);
    fig.z(0); fig.solid(headAcross);
    fig.ellipse(hU, hV, head.ru, head.rv, P.head, head.tilt ?? 0);
    fig.solid(0);
    if (sn && !back) snoutShape(hU, hV, P.snout);
  }

  /** @param {number} hU @param {number} hV @param {number} part */
  function snoutShape(hU, hV, part) {
    const sn = /** @type {any} */ (head).snout;
    const f = fig.front > 0 ? fig.front * fig.front * fig.front : 0, d = sn.drop ?? 0, hu = /** @type {any} */ (head).ru * 0.5;
    fig.capsule(hU + hu, hV - d, hU + hu + sn.len, hV - d - sn.len * (0.1 + (sn.front ?? 0.35) * f), sn.r, sn.r * 0.75, part);
  }

  /**
   * @param {any} r @param {number} x @param {number} y @param {number} [z] depth for this call (default the `z` option)
   * @param {string} [name] the actor box this call reports (default the `name` option): one name per sheet cell
   */
  function draw(r, x, y, z, name) {
    const rx = Math.round(x), ry = Math.round(y), b = r.batch, zn = z === undefined ? zz : z;
    if (zn !== ZS[0]) { ZS[0] = zn; S_FIG.z = zn; S_EYE.z = zn - 0.004; }
    b.style(S_FIG); fig.draw(b, rx, ry);
    if (eyes.n) {
      b.style(S_EYE);
      for (let k = 0; k < marks.n; k++) b.rect(rx + marks.x[k], ry + marks.y[k], marks.w[k], marks.h[k], marks.c[k]);
    }
    if (o.shadow !== false && r.fx) bodyShadow(r, fig, rx, ry, zn + 0.004, o.shadow, body.ru * 2.2);
    const nm = name ?? o.name;
    if (nm) actorBoxFrom(nm, fig, rx, ry, r.time ?? 0);
  }
  const at = (/** @type {number} */ u, /** @type {number} */ v, /** @type {Float64Array | number[]} */ out) => fig.at(u, v, out);
  const bounds = (/** @type {number} */ x, /** @type {number} */ y) => fig.bounds(Math.round(x), Math.round(y), BB);
  return { pose, J, fig, part: P, build, draw, at, bounds, eyes, faceMarks: marks, shapes: SHAPES, scale: K, styles: { fig: S_FIG, eye: S_EYE }, colors: [...fig.colors.slice(1), ...(ex ? [eyeCol, ex.glint ?? eyeCol] : [])],
    /** px a whole stride carries it, and which limbs are legs, which arms, in the order of the tables */
    pace: () => (2 * pose.halfStride) / stance, legs: inst.flatMap((_, i) => (LEG[i] >= 0 ? [i] : [])), arms: inst.flatMap((_, i) => (ARM[i] >= 0 ? [i] : [])),
    /** px a leg's tip is over where it stands @param {number} i */ over: (i) => J.tipV[i] - ((specs[inst[i]].foot?.[1] ?? specs[inst[i]].r[2]) + 0.2), /** px wide its foot is @param {number} i */ sole: (i) => 2 * (specs[inst[i]].foot?.[1] ?? specs[inst[i]].r[2]) };
}
