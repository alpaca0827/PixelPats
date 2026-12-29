// @ts-check
// Tiny figures (4–16 px tall): far walkers, crowds, figures on background layers, people seen from far off in a vista;
// and tiny sprites: anything else that small (an ant, a cart, a sheep), drawn as letters in the source.
// At this size createFigure's outline eats the body, so a tiny figure is a few rects placed by hand-tuned rules: a
// head with a hair row, a body block with a lit column on the key's side, legs that switch through a 4-frame step,
// one arm. It reads by its silhouette and two or three values, like a far figure in a painting.
//
//   drawTiny(r.batch, x, groundY, 10, TINY, { phase: cycle(t, T, 6), facing: -1 });        // a walk
//   drawTiny(r.batch, x, groundY, 10, TINY, { pose: 'sit', seat: 3 });                      // on a bench 3 px high
//   drawTiny(r.batch, x, groundY, 12, TINY, { walk: 0, arm: 'up', view: 'back' });          // cheering, seen from behind
//   drawTiny(r.batch, x, groundY, 12, TINY, { walk: 0, arm: 'lift', kid: CHILD });          // with a child on the shoulders
//
// TINY = { skin, hair, top, topLit, legs } colours (0xRRGGBB), and what sets people apart: hat, scarf, carry, skate,
// long. Values do the work: hair or hat darker than the skin, the top one value apart from the legs, topLit one step
// lighter than top. A carried thing (`carry` colour, a bag, a basket, a lamp) reads at 2 × 2 px.
//
// pose   'walk' (default; `walk: 0` or no phase stands still) · 'run' leans into a longer step · 'skate' leans over one
//        leg, pushes with the other for phase 0–0.45, then glides · 'sit' on the ground, legs out in front, or on a
//        `seat` of 2 px and more, shins hanging down to y. For somebody on a ledge pass y = the ledge + the seat.
// arm    'down' · 'point' (talking, showing; aim 1: at something high up) · 'hold' (a lamp held out) · 'fold' (hand at the
//        chest) · 'hips' (elbows out) · 'wide' (both out to the sides) · 'wave' (one up: a torch, a hello, a fist) · 'up'
//        (both) · 'clap' (over the head) · 'cover' (something held over the head: a jacket, or what `cover` colours) · 'lift'
//        (both hold a thing up). A raised hand is 2–3 px over the head and the ground shows between arm and head.
//        lift 0–1 is how far it has come (half way: out to the side) · wag −1, 0, 1 where the raised hands swing (a clap: 1 =
//        apart) · `hand` receives where the near hand is.
// rise   px the feet are over the ground: a hop · stance 1: the feet apart (a star in the air, a step to the side)
// kid    TinyColors of a child half as tall: beside it, and with arm 'lift' taken up: before the chest, over the head, and
//        from lift 0.8 on the shoulders
// view   'side' · 'front' · 'back'. A crowd that watches something up the picture is seen from the back.
// dip    1 bends the knees 1 px (a beat, a breath, a shift of weight): the feet stay where they are.
//
// SPRITES. const CART = tinySprite({ keys: { w: 'wood', o: 'wheel' }, colors: { wood: 0x8a6a48, wheel: 0x2a2018 },
//   right: [['wwww', 'o..o']] });   CART.draw(r.batch, x, groundY, 0, 0);   CART.tint({ wood: 0x6a7a88 }) = another one
// `right` (and `down`, `diag` for things seen from above) hold the frames as rows of letters, one letter per px; the
// other headings are mirrored. `loads` are what it can carry, drawn over it at `hold` = [px ahead of its middle, px
// above the ground]: in front of it by default, [0, 4] lies on top of a cart 4 px high. `pace` and `halts` are its
// habits in walking() (members/walking.js). A sprite keeps what it was made from: tinySprite({ ...CART.def, right: [...], pace: 9 })
// is another one.
// `dirs`: 16 or 32 headings instead of 8, for what is longer than 6 px and turns (fish, arrows, reeds in a stream): the
// drawings are turned once, when the sprite is made. One with `right` alone turns as well then (`dirs`: 8, 16 or 32).
//
// Limits: whole px, 32 headings at most; colours are the caller's (take them from the scene's ramps); lit by
// the scene like every flat batch mark. Deterministic, allocation-free (draw), Node-import-safe.

import { often, takes } from '../core/options.js';

/** shared empty options: a default `= {}` would allocate on every call */
const NONE = Object.freeze({});
/** a row of data nobody can change by accident @template T @param {T} o @returns {T} */
const frozen = (o) => { for (const v of Object.values(/** @type {any} */ (o))) if (v && typeof v === 'object') frozen(v); return Object.freeze(o); };

/**
 * @typedef {Object} TinyColors
 * @property {number} skin @property {number} hair @property {number} top @property {number} legs
 * @property {number} [topLit]   the lit column of the body (default: top)
 * @property {number} [arm]      the hanging arm column (default: legs, a value apart from the top)
 * @property {number} [carry]    a carried thing, drawn at the near hand (default none)
 * @property {number} [hat]      replaces the hair row on top (a hat, a helmet, a hood; default none)
 * @property {number} [scarf]    a row at the neck; it trails 2 px behind a runner or a skater (default none)
 * @property {number} [skate]    the blades under a skater's feet (default: legs)
 * @property {number} [long]     px the top reaches down over the legs: 1–2 = a coat, a skirt, a robe (default 0)
 * @property {number} [cover]    what one hand holds over the head with arm 'cover': a bag, a paper, an umbrella (default: the
 *   jacket, pulled up with both)
 *
 * @typedef {{ rect: (x: number, y: number, w: number, h: number, c: number) => any }} RectBatch   r.batch
 */

// The block the figure stands in: BX its left column, BW its width, F the facing. Parts are placed in columns u counted
// from the back edge (0) to the front (BW − 1) and past both, so one set of rules draws both facings, mirrored exactly.
let BX = 0, BW = 0, F = 1, LEAN = 0;
/** left px of `w` columns from column u forward @param {number} u @param {number} w */
const col = (u, w) => (F > 0 ? BX + u : BX + BW - u - w);
/**
 * A piece of an arm: w columns from the k-th one out from the chest, on the near side (s 1) or the far one (−1).
 * @param {RectBatch} b @param {number} s @param {number} k @param {number} w @param {number} y @param {number} n rows @param {number} c
 */
const limb = (b, s, k, w, y, n, c) => b.rect(s > 0 ? col(BW - 1 + LEAN + k, w) : col(LEAN - k - w + 1, w), y, w, n, c);
/** what the child of a figure is told @type {any} */
const KID = { phase: 0, facing: 1, walk: 0, light: -1, pose: 'walk', arm: 'down', view: 'side', lift: 1, wag: 0, rise: 0, stance: 0 };

/** A leg of n rows from column u at the hip to a foot `out` columns past it. @param {RectBatch} b @param {number} u @param {number} out @param {number} y @param {number} n @param {number} c */
function leg(b, u, out, y, n, c) {
  const d = out < 0 ? -out : out, low = d > 1 || n < 2 ? 1 : n >> 1;   // a long step ends in a flat run, never a gap
  if (d === 0) { b.rect(col(u, 1), y, 1, n, c); return 1; }
  if (n > low) b.rect(col(u, 1), y, 1, n - low, c);
  b.rect(col(out < 0 ? u + out : u + 1, d), y + n - low, d, low, c);
  return n > low ? 2 : 1;
}

/** (the pose of a member of a crowd comes whole: what a figure this small has no px for is let pass) */
const OPTIONS = often(takes('drawTiny', 'phase facing walk light pose:walk|run|skate|sit arm:down|point|hold|fold|wave|up|clap|hips|wide|cover|lift view:back|side|front seat dip lift wag aim rise stance hand kid kidArm:down|point|wave|up|clap|wide kidRise',
  'i state beat heading frame load wind head breath shift'));

/**
 * Draw one tiny figure standing on `y` (its feet on the row above y).
 * @param {RectBatch} b  r.batch (style set by the caller)
 * @param {number} x   centre, world px
 * @param {number} y   the ground row (feet end on y − 1)
 * @param {number} H   height px, 4–16 (under 6: a child, somebody far away)
 * @param {TinyColors} C
 * @param {{ phase?: number, facing?: number, walk?: number, light?: number, pose?: 'walk'|'run'|'skate'|'sit',
 *   arm?: 'down'|'point'|'hold'|'fold'|'wave'|'up'|'clap'|'hips'|'wide'|'cover'|'lift', view?: 'side'|'front'|'back', seat?: number,
 *   dip?: number, lift?: number, wag?: number, aim?: number, rise?: number, stance?: number, hand?: Int32Array | null,
 *   kid?: TinyColors | null, kidArm?: 'down'|'point'|'wave'|'up'|'clap'|'wide', kidRise?: number }} [o]
 *   phase: stride phase 0..1 (4 frames per cycle; one push and glide of a skater) · facing ±1 · walk: 0 standing … 1
 *   walking (default 1 when a phase is given) · light: side of the key, −1 left (default) or 1 right · seat: px of
 *   the seat above y, 0 = the ground · dip: 0 or 1 · hand: receives [x, y], the top-left of a 2 px wide thing hanging
 *   from the near hand (over the hand for 'wave' and 'up', over the head for 'lift' and 'cover') · kidArm, kidRise: what the
 *   child does with its arms (on the shoulders: 'up'), px it hops
 * @returns {number} rects drawn
 */
export function drawTiny(b, x, y, H, C, o = NONE) {
  OPTIONS(o);
  const h = Math.max(4, Math.min(16, Math.round(H))), pose = o.pose ?? 'walk', side = (o.view ?? 'side') === 'side', back = o.view === 'back';
  const skate = pose === 'skate', run = pose === 'run', sit = pose === 'sit', kid = o.kid ?? null, come = o.lift ?? 1, held = !kid || o.arm !== 'lift' || come < 0.2 ? 0 : come < 0.5 ? 1 : come < 0.8 ? 2 : 3;
  const moving = skate || (!sit && (o.walk ?? (o.phase === undefined ? 0 : 1)) > 0.5);
  const ph = o.phase ?? 0, u01 = ph - Math.floor(ph), frame = moving ? Math.floor(u01 * 4) & 3 : 0;   // 0 pass, 1 stride, 2 pass, 3 stride
  const stride = moving && !skate && (frame & 1) === 1, push = skate && u01 < 0.45, tall = h >= 12;
  const hd = h <= 8 ? 2 : 3, bw = h <= 8 ? 2 : h <= 11 ? 3 : 4, bh = h < 6 ? h - 3 : Math.max(2, Math.min(5, Math.round(h * 0.36))), neck = tall ? 1 : 0;
  const lh = Math.max(1, h - hd - bh - neck), gy = Math.round(y) - Math.max(0, Math.round(o.rise ?? 0)), e = bw - 1, legs = C.legs, face = (o.facing ?? 1) < 0 ? -1 : 1, mid = Math.round(x);
  let n = 0, hip = gy - lh, lean = 0;                              // hip: the row under the body; lean: px the head is ahead
  if (held > 1) {                                                  // over the head, or behind it on the shoulders: drawn first
    const kh = Math.max(4, Math.round(h * 0.52)), crown = hip + (o.dip ? 1 : 0) - bh - neck - hd;
    n += child(b, mid, held > 2 ? crown + (kh < 6 ? 1 : 3) : crown, kh, kid, o, held > 2 ? o.kidArm ?? 'up' : 'wide', 0, 1);
  }
  F = face; BW = bw; BX = mid - (bw >> 1);
  if (sit) {
    const s = Math.round(o.seat ?? 0), k = h >= 9 ? 2 : 1;
    if (s < 2) {                                                   // on the ground: the legs one row, the toes up
      hip = gy;
      b.rect(col(bw, k + 1), gy - 1, k + 1, 1, legs); n++;
      if (k > 1) { b.rect(col(bw + k, 1), gy - 2, 1, 1, legs); n++; }
    } else {                                                       // on a seat: the thigh level, the shin down to y
      hip = gy - s;
      b.rect(col(e, k + 1), hip - 1, k + 1, 1, legs); b.rect(col(e + k, 1), hip, 1, s, legs); n += 2;
      if (tall) { b.rect(col(e + k, 2), gy - 1, 2, 1, legs); n++; }
    }
  } else if (skate) {                                              // bent over one leg, the other pushes out behind
    const blade = C.skate ?? legs, l = Math.max(1, lh - 1), u = h > 8 ? e - 1 : e;
    hip = gy - l; lean = side ? (push && h > 8 && !tall ? 2 : 1) : 0;
    if (push) {
      const r = tall ? 3 : 2, fy = l > 1 ? hip + 1 : hip;          // r: how far the free foot is behind (seen end on: out to the side)
      b.rect(col(u, 1), hip, 1, l, legs); b.rect(col(u, side ? 2 : 1), gy - 1, side ? 2 : 1, 1, blade);
      b.rect(col(-1, 2), hip, 2, 1, legs); b.rect(col(-r, r - 1), fy, r - 1, 1, legs); n += 4;
      if (C.skate !== undefined) { b.rect(col(-r - (side ? 1 : 0), 1), fy, 1, 1, blade); n++; }
    } else {
      const w = h > 8 ? 2 : 1;
      b.rect(col(e - 1, w), hip, w, l, legs); b.rect(col(e - 1, side ? 3 : 2), gy - 1, side ? 3 : 2, 1, blade); n += 2;
    }
  } else if (stride) {                                             // legs apart; a stride sits 1 px lower
    const l = Math.max(1, lh - 1), w = run ? 2 : 1;
    hip = gy - l; lean = run && side ? 1 : 0;
    n += leg(b, 0, side ? -w : 0, hip, l, legs) + leg(b, e, side ? w : 0, hip, run && l > 2 ? l - 1 : l, legs);
  } else if (moving) {                                             // passing: the legs together
    const w = bw > 3 ? 2 : 1, u = bw > 2 ? 1 : 0;
    lean = run && side ? 1 : 0;
    b.rect(col(u, w), hip, w, lh, legs); n++;
    if (run && lh > 2) { b.rect(col(u - 1, 1), hip + 1, 1, 1, legs); n++; }
  } else {                                                         // standing: two legs with light between them
    const d = o.dip || held === 1 ? 1 : 0, l = Math.max(1, lh - d), far = bw > 3 ? 2 : e;
    hip = gy - l;
    if (o.stance) n += leg(b, 0, -1, hip, l, legs) + leg(b, bw > 3 ? e : far, 1, hip, l, legs);
    else { b.rect(col(0, 1), hip, 1, l, legs); b.rect(col(far, 1), hip, 1, l, legs); n += 2; }
  }
  // body: in a lean the chest goes one column ahead of the hips; the lit column is on the key's side
  const by = hip - bh, up = lean > 0 ? 1 : 0, low = up ? bh >> 1 : 0, cx = col(up, bw), top = C.top, lit = C.topLit ?? top;
  if (low) { b.rect(col(0, bw), hip - low, bw, low, top); n++; }
  b.rect(cx, by, bw, bh - low, top);
  b.rect((o.light ?? -1) < 0 ? cx : cx + bw - 1, by, 1, Math.max(1, bh - low - (low ? 0 : 1)), lit); n += 2;
  if (C.long && !sit && gy - hip > 1) { const l = Math.min(C.long, gy - hip - 1); b.rect(col(0, bw), hip, bw, l, top); n++; }
  // the arms: the raised ones in the top's colours with a hand of skin, the hanging one a value apart
  const arm = come < 0.34 && !held ? 'down' : o.arm ?? 'down', ay = by + (bh > 3 ? 1 : 0), chest = by + (bh > 1 ? 1 : 0), f0 = bw + up, crown = by - neck - hd;
  let hu = f0, hv = by + bh - 2;                                   // the near hand: column, row
  LEAN = up;
  if (arm === 'up' || arm === 'wave' || arm === 'clap' || arm === 'wide' || arm === 'hips' || arm === 'cover' || arm === 'lift') {
    const wag = o.wag ?? 0, bright = (o.light ?? -1) < 0 ? face < 0 : face > 0, one = arm === 'wave' || (arm === 'cover' && C.cover !== undefined), half = come < 0.67 && !held;
    const tip = crown - (h < 12 ? 2 : 3), out = h > 8 ? 2 : 1;     // tip: the row of a raised hand
    for (let s = 1; s > (one ? 0 : -2); s -= 2) {
      const c = (s > 0) === bright ? lit : top;
      if (arm === 'hips') {                                        // the elbow out, the hand back at the waist
        limb(b, s, 1, 1, tall ? by : chest, 1, c); n++;
        if (tall) { limb(b, s, 2, 1, by + 1, 1, c); limb(b, s, 1, 1, by + 2, 1, C.skin); n += 2; }
      } else if (held === 1) {                                     // reaching down before it, for the child
        if (s > 0) { limb(b, s, 1, 1, chest, 1, c); limb(b, s, 2, 1, chest, 1, C.skin); n += 2; }
      } else if (held === 3) {                                     // hands at the child's knees
        limb(b, s, 1, 1, by, 1, c); n++;
      } else if (half || arm === 'wide') {                         // out to the side
        const w = arm === 'wide' && !half ? out + 1 : out, r = half ? by - 1 : Math.min(chest, by - (s > 0 ? wag : -wag));
        limb(b, s, 1, w, by, 1, c); limb(b, s, w + 1, 1, r, 1, C.skin); n += 2;
        if (s > 0) { hu = f0 + w; hv = r + 1; }
      } else if (arm === 'up' || arm === 'wave' || (arm === 'clap' && wag > 0)) {      // the elbow beside the head, the hand clear of the crown
        const q = arm === 'clap' ? 2 : arm === 'wave' ? 2 + wag : 2 + (s * wag > 0 ? 1 : 0);
        limb(b, s, 1, 1, by, 1, c); limb(b, s, 2, 1, crown, by - crown, c);
        if (crown - tip > 1) { limb(b, s, q, 1, tip + 1, crown - tip - 1, c); n++; }
        limb(b, s, q, 1, tip, 1, C.skin); n += 3;
        if (s > 0) { hu = f0 - 1 + q; hv = tip - 2; }
      } else {                                                     // round the head: a clap, or what both hold over it
        const r = arm === 'lift' ? crown : arm === 'cover' ? crown - 1 : tip + 2;
        limb(b, s, 1, 1, by, 1, c); limb(b, s, 2, 1, r, by - r, c); n += 2;
        if (arm !== 'cover') { limb(b, s, 1, 1, r - 1, 1, arm === 'lift' ? C.skin : c); n++; }
        hu = up + (bw >> 1) - 1; hv = crown - (arm === 'cover' ? 5 : 3);
      }
    }
    if (arm === 'clap' && wag <= 0 && !half) { b.rect(col(up, bw), tip, bw, 1, C.skin); n++; }
    if (arm === 'cover' && !half) {                                // it hangs over on both sides, and a row of air is under it
      const far = one ? 1 : 2, w = bw + 2 + far;
      b.rect(col(up - far, w), crown - 2, w, 1, C.cover ?? top); n++;
      if (tall) { b.rect(col(up - far + 1, w - 2), crown - 3, w - 2, 1, C.cover ?? lit); n++; }
    }
  } else if (arm === 'point' && o.aim) {                           // up and away
    limb(b, 1, 1, 1, by, 1, top); limb(b, 1, 2, 1, by - 1, 1, top); n += 3; hu = f0 + 2; hv = by - 1;
    if (h > 8) { limb(b, 1, 3, 1, by - 2, 1, top); n++; hu++; hv--; }
    limb(b, 1, hu - f0 + 1, 1, hv - 1, 1, C.skin);
  } else if (arm === 'point' || arm === 'hold') {
    b.rect(col(f0, 2), ay, 2, 1, top); n++; hu = f0 + 1; hv = ay + 1;
    if (arm === 'point') { b.rect(col(f0 + 2, 1), ay - 1, 1, 1, C.skin); n++; }
  } else if (arm === 'fold') {
    b.rect(col(f0, 1), chest, 1, 1, C.skin); n++;
  } else if (skate) {                                              // held out for balance
    if (h > 8) { const w = push || !side ? 2 : 1; b.rect(col(up - 2, 2), by + 1, 2, 1, top); b.rect(col(f0, w), by + (push || !side ? 1 : 2), w, 1, top); n += 2; }
  } else if (h > 8 && side) {
    b.rect(col(e + (stride ? (frame === 1 ? 1 : -1) : 0), 1), by + 1, 1, bh - 1, C.arm ?? legs); n++;
  }
  if (C.carry !== undefined) { b.rect(col(f0, 2), by + bh - 2, 2, 2, C.carry); n++; }
  if (o.hand) { o.hand[0] = col(hu, 2); o.hand[1] = hv; }
  // head: hair on the top row and the back column (all of it from behind), skin in front
  const hy = by - neck - hd, u = lean + (bw > hd && side && !lean ? 1 : 0), hx = col(u, hd);
  b.rect(hx, hy, hd, hd, back ? C.hair : C.skin);
  b.rect(hx, hy, hd, 1, C.hat ?? C.hair); n += 2;
  if (hd === 3 && side) { b.rect(col(u, 1), hy + 1, 1, 1, C.hair); n++; }
  if (neck) { b.rect(col(u + 1, 1), by - 1, 1, 1, back ? C.hair : C.skin); n++; }
  if (C.scarf !== undefined) {
    b.rect(hx, by - neck, hd, 1, C.scarf); n++;
    if (side && (run || skate)) { b.rect(col(u - 2, 2), by - neck + (stride || push ? 1 : 0), 2, 1, C.scarf); n++; }
  }
  if (kid && held < 2) {                                           // beside it, or taken up before the chest
    const kh = Math.max(4, Math.round(h * 0.52));
    n += held ? child(b, mid + face * bw, by + bh + 1, kh, kid, o, 'up', 0, 0) : child(b, mid + face * (bw + 1), Math.round(y), kh, kid, o, o.kidArm ?? 'down', o.kidRise ?? 0, moving && !skate ? 1 : 0);
  }
  return n;
}
/**
 * The child of a figure. more: its feet apart (held up), or walking along on the ground, two steps to one.
 * @param {RectBatch} b @param {number} x @param {number} y @param {number} H @param {any} C @param {any} o what the grown-up is told @param {string} arm @param {number} rise @param {number} more
 */
function child(b, x, y, H, C, o, arm, rise, more) {
  const up = o.arm === 'lift' && (o.lift ?? 1) >= 0.2;
  KID.facing = o.facing ?? 1; KID.light = o.light ?? -1; KID.view = o.view ?? 'side'; KID.arm = arm; KID.wag = o.wag ?? 0; KID.rise = rise;
  KID.walk = up ? 0 : more; KID.phase = (o.phase ?? 0) * 2; KID.stance = up ? more : 0;
  return drawTiny(b, x, y, H, C, KID);
}

// =====================================================================================================
// sprites from letters
// =====================================================================================================

/**
 * @typedef {{ every?: number | number[], secs?: number | number[], turn?: number | number[], loop?: { n?: number | number[], secs?: number | number[] } }} TinyHaltsRow
 *   how somebody stops on the way (a number, or [from, to]): `every` so many px for `secs` seconds (1); `turn`: seconds
 *   where it turns round (default: the lane's). loop: in a loop, where it should differ: n stops per lap (default: what
 *   `every` gives, as far as there is room), or the odds of none, else of one, … ; secs
 * @typedef {TinyHaltsRow | { net?: TinyHaltsRow, row?: TinyHaltsRow }} TinyHalts   one for every lane, or by its kind: a
 *   net, a row (or path); it does not stop on the kind that is left out
 *
 * @typedef {Parameters<typeof tinySprite>[0]} TinySpriteDef
 *
 * @typedef {Object} TinySprite
 * @property {number} frames            step frames per heading
 * @property {number} step              px of travel per frame
 * @property {number} pace              px per second it usually goes
 * @property {number} dirs              headings it has a drawing for: 2 (right, left), 8, 16 or 32
 * @property {number} reach             px from (x, y) to its farthest px, load included
 * @property {number} wide              px it goes to either side of x, load included
 * @property {number} tall              px it goes up from y, load included
 * @property {TinyHalts | null} halts   how it stops on the way (walking()); null = it does not
 * @property {readonly string[]} loads  names of what it can carry; a load is its index here
 * @property {Readonly<Record<string, number>>} colors
 * @property {Readonly<any>} def        the letters and options it was made from (a TinySpriteDef), to copy and change
 * @property {(b: RectBatch, x: number, y: number, dir?: number, frame?: number, load?: number | string) => number} draw
 *   dir 0..7, in eighths of a turn: 0 right, 2 down, 4 left, 6 up (odd = the diagonals between; with 16 headings also the
 *   halves, with 32 the quarters) · load: an index or a name, −1 or '' = none · returns rects drawn
 * @property {(colors: Record<string, number>) => TinySprite} tint   the same sprite with some of its colours replaced
 */

/**
 * Letters to rects, in paint order: 5 ints each (dx, dy, w, h, number of the letter). A rect may run on under letters that are painted
 * after it, so a pair of legs either side of a body is one rect.
 * @param {string[]} rows @param {Record<string, string>} keys @param {Record<string, number>} colors @param {number} ox @param {number} oy
 */
function rectsOf(rows, keys, colors, ox, oy) {
  const order = Object.keys(keys), h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const at = rows.map((r) => Array.from({ length: w }, (_, i) => { const c = r[i] ?? '.'; return c === '.' || c === ' ' ? -1 : order.indexOf(c); }));
  /** @type {number[]} */ const out = [];
  order.forEach((key, k) => {
    const c = colors[keys[key]];
    if (c === undefined && at.some((r) => r.includes(k))) throw new Error(`tinySprite: no colour "${keys[key]}" for the letter "${key}"`);
    const todo = at.map((r) => r.map((v) => v === k));
    for (;;) {
      // the rect that covers most of what is left, over px of its own or of letters still to come; the smallest such one
      let best = 0, area = 0, bx = 0, by = 0, bw = 0, bh = 0;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        for (let y1 = y, end = w; y1 < h; y1++) {
          for (let i = x; i < end; i++) if (at[y1][i] < k) { end = i; break; }
          if (end === x) break;
          for (let x1 = x; x1 < end; x1++) {
            let n = 0; for (let j = y; j <= y1; j++) for (let i = x; i <= x1; i++) if (todo[j][i]) n++;
            const q = (x1 - x + 1) * (y1 - y + 1);
            if (n > best || (n === best && n > 0 && q < area)) { best = n; area = q; bx = x; by = y; bw = x1 - x + 1; bh = y1 - y + 1; }
          }
        }
      }
      if (!best) break;
      for (let j = by; j < by + bh; j++) for (let i = bx; i < bx + bw; i++) todo[j][i] = false;
      out.push(bx - ox, by - oy, bw, bh, k);
    }
  });
  return Int32Array.from(out);
}

const flipX = (/** @type {string[]} */ a) => { const w = Math.max(...a.map((r) => r.length)); return a.map((r) => [...r.padEnd(w, '.')].reverse().join('')); };
const flipY = (/** @type {string[]} */ a) => [...a].reverse();

/** the pieces of a picture, corners count as touching @param {Uint8Array} g @param {number} w */
function pieces(g, w) {
  const seen = new Uint8Array(g.length), todo = [];
  let n = 0;
  for (let q = 0; q < g.length; q++) {
    if (!g[q] || seen[q]) continue;
    n++; seen[q] = 1; todo.push(q);
    while (todo.length) {
      const p = /** @type {number} */ (todo.pop()), x = p % w;
      for (let b = -w; b <= w; b += w) for (let a = -1; a < 2; a++) { const k = p + a + b; if (x + a >= 0 && x + a < w && g[k] && !seen[k]) { seen[k] = 1; todo.push(k); } }
    }
  }
  return n;
}
/** twice as large, its steps smoothed (Scale2x) @param {Uint8Array} g @param {number} w @returns {Uint8Array} */
function twice(g, w) {
  const h = g.length / w, out = new Uint8Array(g.length * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const q = y * w + x, o = (y * 2 * w + x) * 2, p = g[q], u = y ? g[q - w] : 0, d = y < h - 1 ? g[q + w] : 0, l = x ? g[q - 1] : 0, r = x < w - 1 ? g[q + 1] : 0;
    out[o] = l === u && l !== d && u !== r ? u : p; out[o + 1] = u === r && u !== l && r !== d ? r : p;
    out[o + 2 * w] = d === l && d !== r && l !== u ? l : p; out[o + 2 * w + 1] = r === d && r !== u && d !== l ? d : p;
  }
  return out;
}
/**
 * A drawing turned about its middle, clockwise. Each px of the result asks the drawing, made eight times as large, what
 * lies there. That is tried from 25 places a sixth of a px apart, and the one is kept that has as much of every letter as
 * the drawing and falls into no more pieces: a line stays whole, and an eye of one px is there at every heading.
 * @param {string[]} rows @param {number} a radians @returns {string[]}
 */
function turned(rows, a) {
  if (!a) return rows;
  const w = Math.max(...rows.map((r) => r.length)), h = rows.length, full = rows.map((r) => r.padEnd(w, '.'));
  if (Math.abs(Math.abs(a) - Math.PI / 2) < 1e-6) return Array.from({ length: w }, (_, i) => full.map((_r, j) => (a > 0 ? full[h - 1 - j][i] : full[j][w - 1 - i])).join(''));
  const letters = [...new Set(full.join('').replace(/[. ]/g, ''))], g = Uint8Array.from(full.join(''), (c) => letters.indexOf(c) + 1), big = twice(twice(twice(g, w), 2 * w), 4 * w);
  const count = (/** @type {Uint8Array} */ q) => { const n = new Float64Array(letters.length + 1); for (const v of q) n[v]++; return n; }, had = count(g), whole = pieces(g, w);
  const half = Math.ceil(Math.hypot(w, h) / 2) + 1, W = 2 * half + (w & 1), H = 2 * half + (h & 1), cs = Math.cos(a), sn = Math.sin(a);
  let best = new Uint8Array(0), low = Infinity;
  for (const oy of [0, 1, -1, 2, -2]) for (const ox of [0, 1, -1, 2, -2]) {
    const out = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = i - (W - 1) / 2 + ox / 6, y = j - (H - 1) / 2 + oy / 6, u = Math.floor((x * cs + y * sn + w / 2) * 8), v = Math.floor((y * cs - x * sn + h / 2) * 8);
      if (u >= 0 && v >= 0 && u < w * 8 && v < h * 8) out[j * W + i] = big[v * w * 8 + u];
    }
    const has = count(out);
    let off = 3 * Math.max(0, pieces(out, W) - whole) + (ox * ox + oy * oy) / 60;
    for (let k = 1; k < had.length; k++) off += (has[k] - had[k]) ** 2 / had[k];
    if (off < low) { low = off; best = out; }
  }
  return Array.from({ length: H }, (_, j) => Array.from(best.subarray(j * W, (j + 1) * W), (v) => (v ? letters[v - 1] : '.')).join(''));
}

const SPRITE_OPTIONS = takes('tinySprite', 'keys colors right down diag dirs loads hold step pace halts anchor:foot|centre', '', { halts: 'every secs turn loop net row' });

/**
 * A tiny sprite drawn as rows of letters (the head of this file has an example).
 * @param {{ keys: Record<string, string>, colors: Record<string, number>, right: string[][], down?: string[][],
 *   diag?: string[][], dirs?: 8|16|32, loads?: Record<string, string[]>, hold?: number | number[], step?: number, pace?: number,
 *   halts?: TinyHalts, anchor?: 'foot'|'centre' }} def
 *   keys: letter → colour name, in paint order (the first lies underneath); '.' is empty · colors: name → 0xRRGGBB ·
 *   right: the step frames heading right · down, diag: heading down, and down-right; without them the sprite only faces
 *   left and right · dirs: how many headings it has, 8, 16 or 32 (as drawn: 8, or left and right): those between are the
 *   nearest drawing turned; `right` alone is turned up and down and mirrored for the left, so nothing swims on its back
 *   (legs one px thin on the slant can come loose: then draw `down` and `diag` too, they are turned by 22 degrees at most) ·
 *   loads: name → rows of letters · hold: where a load is: [px ahead of the middle, px from the ground
 *   row up to the load (anchor 'centre': from its middle to the load's)], or the first alone (default: half its length,
 *   half its height; 'centre': 0) · step 2 px of travel per frame · pace 12 px/s, its usual speed, and halts, how it
 *   stops on the way (none): its habits in walking() · anchor: (x, y) is the middle of the ground row under it
 *   ('foot', the default) or its middle ('centre', the default with `down` or `dirs`)
 * @returns {TinySprite}
 */
export function tinySprite(def) { SPRITE_OPTIONS(def); return spriteOf(def, null); }

/** @param {TinySpriteDef} def @param {{ body: Int32Array[], held: Int32Array[] } | null} art the rects, when only the colours are other ones @returns {TinySprite} */
function spriteOf(def, art) {
  const { keys, right, down, diag } = def, above = !!(down && diag), frames = right.length, centre = (def.anchor ?? (above || def.dirs ? 'centre' : 'foot')) === 'centre';
  const dirs = def.dirs ?? (above ? 8 : 2), n = Math.max(8, dirs);
  if (def.dirs !== undefined && ![8, 16, 32].includes(def.dirs)) throw new Error(`tinySprite: dirs is 8, 16 or 32 (got ${def.dirs})`);
  const width = (/** @type {string[]} */ a) => Math.max(...a.map((r) => r.length));
  const names = Object.keys(def.loads ?? {}), [ahead, up] = Array.isArray(def.hold) ? def.hold : [def.hold ?? Math.ceil(width(right[0]) / 2)];
  const lift = up ?? (centre ? 0 : right[0].length >> 1);
  const place = (/** @type {string[]} */ a) => rectsOf(a, keys, def.colors, width(a) >> 1, centre ? a.length >> 1 : a.length);
  /** frame f at heading e, in eighths: drawn, or the nearest drawing turned. The left half is the right one mirrored @type {(e: number, f: number) => string[]} */
  const view = (e, f) => {
    if (e > 2 && e < 6) return flipX(view((12 - e) % 8, f));
    if (dirs === 2) return right[f];
    if (above && e >= 6) return flipY(view(8 - e, f));
    const lies = e > 2 ? e - 8 : e, v = !above || lies <= 0.5 ? 0 : lies < 1.5 ? 1 : 2;
    return turned((v === 0 ? right : v === 1 ? /** @type {string[][]} */ (diag) : /** @type {string[][]} */ (down))[f], ((lies - v) * Math.PI) / 4);
  };
  /** @type {Map<string, Int32Array>} */ const made = new Map();      // headings that look alike share their rects
  const once = (/** @type {string[]} */ a) => { const q = a.join('/'); let r = made.get(q); if (!r) made.set(q, r = place(a)); return r; };
  /** @type {Int32Array[]} */ const body = art?.body ?? [];          // heading × frame
  /** @type {Int32Array[]} */ const held = art?.held ?? [];          // load × heading
  if (!art) {
    for (let d = 0; d < n; d++) for (let f = 0; f < frames; f++) body.push(once(view((d * 8) / n, f)));
    for (const nm of names) {
      const a = /** @type {Record<string, string[]>} */ (def.loads)[nm], w = width(a), mid = centre ? a.length >> 1 : a.length;
      for (let d = 0; d < n; d++) {
        const e = (d * 8) / n, m = e > 2 && e < 6 ? -1 : 1, cs = Math.cos(e * Math.PI / 4), sn = Math.sin(e * Math.PI / 4), leans = !above && dirs > 2;       // (seen from the side its top leans with it)
        const dx = above ? Math.round(cs * ahead) : leans ? Math.round(cs * ahead + m * sn * lift) : m * ahead, dy = above ? Math.round(sn * ahead) - lift : leans ? Math.round(sn * ahead - m * cs * lift) : -lift;
        held.push(rectsOf(a, keys, def.colors, (w >> 1) - dx, mid - dy));
      }
    }
  }
  const pal = Int32Array.from(Object.values(keys), (name) => def.colors[name] ?? 0);
  let wide = 0, tall = 0, under = 0;
  for (const a of [...body, ...held]) for (let i = 0; i < a.length; i += 5) { wide = Math.max(wide, -a[i], a[i] + a[i + 2]); tall = Math.max(tall, -a[i + 1]); under = Math.max(under, a[i + 1] + a[i + 3]); }
  const run = (/** @type {RectBatch} */ b, /** @type {Int32Array} */ a, /** @type {number} */ x, /** @type {number} */ y) => {
    for (let i = 0; i < a.length; i += 5) b.rect(x + a[i], y + a[i + 1], a[i + 2], a[i + 3], pal[a[i + 4]]);
    return a.length / 5;
  };
  const kept = frozen(structuredClone(def));                       // (a copy: the caller's own rows stay his)
  return Object.freeze({
    frames, step: def.step ?? 2, pace: def.pace ?? 12, halts: kept.halts ?? null, dirs,
    reach: Math.max(wide, tall, under), wide, tall, loads: Object.freeze(names), colors: kept.colors, def: kept,
    draw(/** @type {RectBatch} */ b, /** @type {number} */ x, /** @type {number} */ y, dir = 0, frame = 0, load = -1) {
      const X = Math.round(x), Y = Math.round(y), d = n > 8 ? Math.round((dir * n) / 8) & (n - 1) : dir & 7, k = typeof load === 'string' ? names.indexOf(load) : load;
      const rects = run(b, body[d * frames + (frame | 0) % frames], X, Y);
      return k >= 0 && k < names.length ? rects + run(b, held[k * n + d], X, Y) : rects;
    },
    tint: (/** @type {Record<string, number>} */ colors) => spriteOf({ ...kept, colors: { ...kept.colors, ...colors } }, { body, held }),
  });
}
