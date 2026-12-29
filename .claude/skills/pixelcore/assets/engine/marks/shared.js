// @ts-check
// marks/shared — what the ways of marks.js have in common, and particles.js with them: how lit a place is, what a landing looks like, the sheet
// that wraps round the view. A page does not import it; a way of your own does.

/** @typedef {import('../live/core.js').LiveCtx} LiveCtx @typedef {import('../live/core.js').LiveKit} LiveKit
 * What createMarks hands to a way: the options common to all of them.
 * @typedef {{ S: import('../core/scale.js').Scale, colors: any, alpha?: number, look?: any, style: Record<string, any>, push: any, lit: ((x: number, y: number) => void) | null,
 *   glow: ArrayLike<number> | null, ground: any, air: any, seed: number, seeded?: number, colored: boolean, plane: any }} Common   seeded: the seed as it was
 *   given, or undefined · colored: the colours are the caller's (else two greys) */

export const TAU = Math.PI * 2, DEG = Math.PI / 180;
/** The steady part of a push, px/s, for a way whose marks follow from their age. What only tells its speed of this moment cannot say where they are by now.
 * @param {any} push @param {string} who @returns {ArrayLike<number>} */
export function steadyOf(push, who) {
  if (push && push.blows) throw new Error(`${who}: push: its marks follow from their age, and a wind, a flow or a function only tells how fast it is now. Give a field (live/field.js) or a steady [vx, vy], or let them go by shed(), which takes any`);
  return (push && push.steady) || [0, 0];
}
/** What carriedBy() is asked: [0] the second now, [1] the s a mark has lived, [2] the loop (in slots: a float handed over is a heap object). */
export const AIR_AT = new Float64Array(3);
/** … and what it answers: px/s, the mean of the air the mark has lived through */
export const AIR_V = new Float32Array(2);
/** s from one look at the air of a life to the next at most, and the most looks at one */
const LOOK = 1 / 8, MOST = 32, NONE = /** @type {any[]} */ ([]);
/**
 * How fast a push has carried a mark over the time it has lived, in a loop, for a mark that stands at (x, y): into AIR_V. A wind and a field have a clock:
 * they are asked at moments of that life, a power of two of them, so what is steady stays what it is to the bit. What only knows its speed of now blew
 * like that all along.
 * @param {any} push @returns {(x: number, y: number) => void}
 */
export function carriedBy(push) {
  const flat = (/** @type {any} */ p) => (p.from ? p.from.flatMap(flat) : [p]), parts = /** @type {any[]} */ (flat(push)), V = new Float32Array(2), W = new Float64Array(2);
  let KEPT = new Float64Array(4);
  /** a part with a clock at the moments of the life */
  const lived = (/** @type {any} */ p, /** @type {number} */ x, /** @type {number} */ y) => {
    const T = AIR_AT[2], wind = p.now === undefined, was = wind ? p.time : p.now[0], blown = wind && p.fields ? p.fields : NONE;
    if (blown.length > KEPT.length) KEPT = new Float64Array(blown.length);
    for (let k = 0; k < blown.length; k++) if (blown[k].now) KEPT[k] = blown[k].now[0];
    let n = 1; while (n < MOST && n * LOOK < AIR_AT[1]) n *= 2;
    let vx = 0, vy = 0;
    for (let k = 0; k < n; k++) {
      const s = AIR_AT[0] - (AIR_AT[1] * (k + 0.5)) / n, at = s - Math.floor(s / T) * T;
      if (wind) { p.time = at; p.sample(x, y, V); } else { p.now[0] = at; p.vel(x, y, V); }
      vx += V[0]; vy += V[1];
    }
    if (wind) {                                                  // (its fields go by its clock, and it sets them when it is asked: back to now, all of them)
      p.time = was; p.sample(x, y, V);
      for (let k = 0; k < blown.length; k++) if (blown[k].now) blown[k].now[0] = KEPT[k];
    } else p.now[0] = was;
    W[0] += vx / n; W[1] += vy / n;
  };
  return (x, y) => {
    W[0] = W[1] = 0;
    for (let k = 0; k < parts.length; k++) {
      const p = parts[k], T = AIR_AT[2];
      if (Array.isArray(p) || ArrayBuffer.isView(p)) { W[0] += /** @type {any} */ (p)[0]; W[1] += /** @type {any} */ (p)[1]; }
      else if (T > 0 && (p.sample ? p.loopT === T : p.vel && p.now && p.now.length === 1)) lived(p, x, y);
      else { if (typeof p === 'function') p(x, y, V); else if (p.sample) p.sample(x, y, V); else if (p.vel) p.vel(x, y, V); else p.wind(x, y, V); W[0] += V[0]; W[1] += V[1]; }
    }
    AIR_V[0] = W[0]; AIR_V[1] = W[1];
  };
}
/** every sticky field of the fx style at its default: what a drawFx leaves behind */
export const FX_OFF = Object.freeze({ blend: /** @type {'alpha'} */ ('alpha'), lit: false, gain: 1, z: 0, air: false, on: null, absorb: 1, ramp: null, thin: 0, parallax: null });
/** the fields of fx.style a caller may set (`style`) */
export const STYLE = 'blend gain z on ramp lit air absorb thin'.split(' ');
/** the style of a way, with what the caller says over it @param {Record<string, any>} way @param {Record<string, any>} own */
export const styleOf = (way, own) => ({ blend: 'alpha', lit: false, gain: 1, z: 0, air: true, on: null, absorb: 1, ramp: null, thin: 0, parallax: null, ...way, ...own });

/**
 * World px of a point that lives at `l` on a wrapping sheet of parallax p: the sheet scrolls at p (like a baked layer
 * of that parallax) and repeats every `span` px, offset by `margin` so a mark leaves the view before it wraps.
 * span ≥ view + 2·margin covers the whole view. One axis per call (x with r.camera.x, y with r.camera.y).
 * @param {number} l position on the sheet (px, any value) @param {number} parallax @param {number} cam r.camera.x / y
 * @param {number} span repeat (px) @param {number} [margin] px (16)
 */
export function wrapSpan(l, parallax, cam, span, margin = 16) {
  const s = l - Math.floor(cam * parallax) + margin;
  return Math.floor(cam) + (s - Math.floor(s / span) * span) - margin;
}

// ---- how lit a place is ------------------------------------------------------------------------------------------

/** [0] how lit the place asked about is, 0 … 1 · [1] the alpha of the mark in hand, before and after inLight() (floats that cross a call are boxed) */
export const LIT = new Float64Array(2);
/** what a path of the caller's answers, when it hands a place back and does not write it into `out` @param {any} r @param {Float32Array | Float64Array} out */
export const told = (r, out) => { if (r && r !== out && typeof r === 'object') { out[0] = r.x ?? r[0]; out[1] = r.y ?? r[1]; } };
/**
 * How lit a place is, for marks that shine where a lamp does: a function of (x, y) that writes it into LIT[0]. Read anew at every call, so a lamp may move,
 * swing and go out.
 * @param {any} src a lamp (createLamp: its place, reach and level) · a light as r.addLight takes it (a 'spot' lights its cone, a 'tube' its line; intensity 1
 *   and more is full) · { litAt(x, y) } (createLightQuery: every light there is, walls and all) · (x, y) → 0..1 · a list of them: the strongest counts
 * @returns {(x: number, y: number) => void}
 */
export function litBy(src) {
  if (Array.isArray(src)) {
    const all = src.map(litBy);
    return (x, y) => { let most = 0; for (let k = 0; k < all.length; k++) { all[k](x, y); if (LIT[0] > most) most = LIT[0]; } LIT[0] = most; };
  }
  const ask = typeof src === 'function' ? src : src && typeof src.litAt === 'function' ? (/** @type {number} */ x, /** @type {number} */ y) => src.litAt(x, y) : null;
  if (ask) return (x, y) => { const v = ask(x, y); LIT[0] = v > 0 ? (v < 1 ? v : 1) : 0; };
  if (!src || typeof src !== 'object' || !(src.radius > 0)) throw new Error('level: what lights them is a lamp, a light ({ x, y, radius, … }), { litAt }, (x, y) → 0..1, or a list of those');
  const cone = src.kind === 'spot' || src.kind === 4, line = src.kind === 'tube' || src.kind === 5;
  return (x, y) => {
    const off = src.plane ? src.plane.off : null, full = src.level ?? src.intensity ?? 1, R = src.radius;
    LIT[0] = 0;
    if (!(full > 0)) return;
    let px = src.pos ? src.pos[0] : src.x, py = src.pos ? src.pos[1] : src.y;
    if (line) {                                                    // the point of the line nearest to the place
      const ax = src.x1 - src.x0, ay = src.y1 - src.y0, k = Math.max(0, Math.min(1, ((x - src.x0) * ax + (y - src.y0) * ay) / (ax * ax + ay * ay || 1)));
      px = src.x0 + ax * k; py = src.y0 + ay * k;
    }
    if (off) { px += off[0]; py += off[1]; }
    const dx = x + 0.5 - px, dy = y + 0.5 - py, d2 = dx * dx + dy * dy;
    if (d2 >= R * R) return;
    let k = 1 - d2 / (R * R);
    if (cone && d2 > 0) {                                          // off its axis, in degrees, over a soft edge
      const c = (dx * Math.cos(src.dir) + dy * Math.sin(src.dir)) / Math.sqrt(d2), a = Math.acos(c > 1 ? 1 : c < -1 ? -1 : c) / DEG, half = src.angle ?? 20, edge = Math.min(half, src.edge ?? 6);
      k *= a >= half ? 0 : a <= half - edge ? 1 : (half - a) / edge;
    }
    LIT[0] = k * (full < 1 ? full : 1);
  };
}
/**
 * A mark of colour `col` and alpha LIT[1] where it is LIT[0] lit, in four steps: more opaque the more light there is, and in a lighter tone, of `glow` (dark →
 * light) or, from half on, the lightest of its own. Returns the colour, the alpha is in LIT[1].
 * @param {number} col @param {ArrayLike<number> | null} glow @param {number} top the lightest of its own
 */
export function inLight(col, glow, top) {
  const q = Math.ceil(LIT[0] * 4) * 0.25;
  if (!(q > 0)) return col;
  LIT[1] += (1 - LIT[1]) * q;
  return glow !== null ? glow[Math.round(q * (glow.length - 1))] : q > 0.5 ? top : col;
}

// ---- landings ----------------------------------------------------------------------------------------------------

/** the six stages of a ring: [dx, dy, length, part] (0 the far crest, 1 the near one, 2 the trough behind the far one) */
const RING = [
  [[-1, 0, 3, 0]],
  [[-1, -1, 3, 0], [-2, 0, 5, 1]],
  [[-2, -1, 5, 0], [-3, 0, 2, 1], [2, 0, 2, 1], [-2, 1, 5, 1], [-1, 0, 3, 2]],
  [[-3, -1, 7, 0], [-4, 0, 2, 1], [3, 0, 2, 1], [-3, 1, 7, 1], [-2, 0, 5, 2]],
  [[-3, -2, 7, 0], [-5, -1, 2, 0], [4, -1, 2, 0], [-5, 0, 2, 1], [4, 0, 2, 1], [-3, 1, 7, 1], [-3, -1, 7, 2]],
  [[-4, -2, 4, 0], [2, -2, 3, 0], [-6, -1, 2, 0], [5, -1, 2, 0], [-6, 0, 2, 1], [5, 0, 2, 1], [-4, 1, 3, 1], [1, 1, 4, 1], [-4, -1, 4, 2], [2, -1, 3, 2]],
];
/** The marks drawSplash draws, and how many stages each has. */
export const SPLASH_MARKS = Object.freeze(/** @type {Record<string, number>} */ ({ crown: 4, ring: 6, froth: 9 }));
/** ticks a stage of each is held, and the crown's stages by size */
export const HELD = /** @type {Record<string, number>} */ ({ crown: 4, ring: 6, froth: 3 }), CROWN_STAGES = [3, 4, 4], FADED = 0.7;

/**
 * One frame of a drop's landing, whole px, drawn as fx: 'crown' = a splash on a hard floor (a dot, a cup with two walls and a
 * nub, a low mound with two droplets, dashes), 'ring' = a ripple seen from above, growing from 3 x 1 to 13 x 4 px and breaking up,
 * 'froth' = a clot thrown up and aside that comes apart on its way (surf on a rock, the foot of a fall, mud, sparks off a grinder).
 * @param {any} fx r.fx, styled @param {string} mark a name of SPLASH_MARKS @param {number} x @param {number} y the px it lands on
 * @param {number} stage 0 … (crown 3 or 4 of them, ring 6, froth 9) @param {number} size 0 far, 1, 2 near (crown: 3, 5, 7 px wide; a ring under 2 stops
 *   growing early; froth flies 3, 6, 10 px aside) @param {number} variant a whole number: which wall is the taller, which way it flies @param {number} lean px the walls lean (thrown
 *   downwind) @param {number} c0 body, a ring's far crest @param {number} c1 tips, a ring's near crest @param {number} c2 a ring's trough
 *   (-1: none) @param {number} [alpha] @param {number} [faded] the alpha of its last stages (0.7 of the other)
 */
export function drawSplash(fx, mark, x, y, stage, size, variant, lean, c0, c1, c2, alpha = 1, faded = alpha === 1 ? FADED : alpha * FADED) {
  if (mark === 'ring') {
    const R = RING[Math.min(stage, size + 3)], a = stage < 4 ? alpha : faded;
    for (let j = 0; j < R.length; j++) {
      const q = R[j], c = q[3] === 0 ? c0 : q[3] === 1 ? c1 : c2;
      if (c < 0 || (stage >= 4 && q[3] < 2 && (variant + j * 3 + stage) % 5 === 0)) continue;   // a dash drops out as it dies
      fx.rect(x + q[0], y + q[1], q[2], 1, c, a);
    }
    return;
  }
  if (mark === 'froth') {                                        // (steep ones fly half as far and nearly twice as high)
    const p = (stage + 0.5) / 9, steep = (variant & 2) !== 0, dir = variant & 1 ? 1 : -1, far = size === 2 ? 10 : size === 1 ? 6 : 3, high = size === 2 ? 9 : size === 1 ? 5 : 3;
    const X = (x + dir * Math.round(far * (steep ? 0.5 : 1) * p) + Math.round(lean * p * 2)) | 0, Y = (y - Math.round(high * (steep ? 1 : 0.6) * 4 * p * (1 - p))) | 0, a = stage < 6 ? alpha : faded;
    if (size === 0) { fx.rect(X, Y, stage < 4 ? 2 : 1, 1, stage < 4 ? c1 : c0, a); return; }
    if (stage < 3) { fx.rect(X - size, Y, size * 2, size, c0, a); fx.rect(X - 1, Y - 1, size + 1, 1, c1, a); return; }
    fx.rect(X, Y, stage < 6 ? size + 1 : size, 1, c1, a);
    if (stage < 8) fx.rect(X - dir * (stage < 6 ? 2 : 3) * size, Y + 1, stage < 6 ? size : 1, 1, c0, a);
    if (size === 2 && stage < 7) fx.rect(X + dir * 2, Y - 2, 1, 1, c1, a);
    return;
  }
  const v = variant % 3, tl = v === 0 ? 1 : 0, tr = v, nub = v === 2 ? 2 : 1, dim = faded;      // wall heights 3 1 · 2 2 · 2 3, a nub between
  if (stage === 0) { fx.rect(x - (size ? 1 : 0), y, size === 2 ? 3 : 2, 1, size ? c0 : c1, alpha); if (size) fx.rect(x - 1, y - 1, 2, 1, c1, alpha); return; }
  if (size === 2) {
    if (stage === 1) {
      fx.rect(x - 1, y, 3, 1, c0, alpha); fx.rect(x - 2, y - 1, 5, 1, c0, alpha);
      fx.rect(x - 2 + lean, y - 3 - tl, 1, 2 + tl, c1, alpha); fx.rect(x + 2 + lean, y - 3 - tr, 1, 2 + tr, c1, alpha); fx.rect(x + lean, y - 1 - nub, 1, nub, c1, alpha);
    } else if (stage === 2) {
      fx.rect(x - 3, y, 7, 1, c0, alpha); fx.rect(x - 3, y - 1, 2, 1, c0, alpha); fx.rect(x + 2, y - 1, 2, 1, c0, alpha);
      fx.rect(x - 4 + 2 * lean, y - 5 - tl, 1, 2, c1, alpha); fx.rect(x + 4 + 2 * lean, y - 5 - tr, 1, 2, c1, alpha);
    } else { fx.rect(x - 5, y, 3, 1, c0, dim); fx.rect(x + 3, y, 3, 1, c0, dim); }
  } else if (size === 1) {
    if (stage === 1) { fx.rect(x - 1, y, 3, 1, c0, alpha); fx.rect(x - 1 + lean, y - 2 - tl, 1, 2 + tl, c1, alpha); fx.rect(x + 1 + lean, y - 2 - tr, 1, 2 + tr, c1, alpha); }
    else if (stage === 2) { fx.rect(x - 2, y, 5, 1, c0, alpha); fx.rect(x - 3 + lean, y - 3 - tl, 1, 2, c1, alpha); fx.rect(x + 3 + lean, y - 3 - tr, 1, 2, c1, alpha); }
    else { fx.rect(x - 4, y, 2, 1, c0, dim); fx.rect(x + 3, y, 2, 1, c0, dim); }
  } else if (stage === 1) { fx.rect(x - 1, y, 3, 1, c0, alpha); fx.rect(x - 1 + (v ? 2 : 0) + lean, y - 2, 1, 2, c1, alpha); }
  else { fx.rect(x - 2, y, 2, 1, c0, dim); fx.rect(x + 1, y, 2, 1, c0, dim); }
}

/** is this `splash` a landing that is drawn (a mark, a function, a description, several of them), not a burst of particles (a type has a `burst`)? @param {any} d */
export const isDrawn = (d) => d === 'rest' || SPLASH_MARKS[d] > 0 || typeof d === 'function' || (d !== null && typeof d === 'object' && d.burst === undefined);
/**
 * A drawn landing from the forms `splash` takes (marks/falling.js has them), as numbers.
 * @param {any} d @param {ArrayLike<number> | null} box the ground box it lies in @param {{ colors: number[], sty: any, alpha?: number }} o the kit's own colours, style and
 * alpha, for what the landing does not say @param {Map<string, any>} styles one object for all styles that are alike, so landings side by side need no switch
 * @returns {any}
 */
export function landingOf(d, box, o, styles) {
  const q = d && typeof d === 'object' && !Array.isArray(d) ? d : { mark: d };
  if (Array.isArray(q.mark)) {                                   // several: each drop leaves one of them
    const any = q.mark.map((/** @type {any} */ m) => landingOf({ ...q, mark: 'crown', ...(m && typeof m === 'object' ? m : { mark: m }) }, box, o, styles));
    return { ...any[0], any, take: q.take ?? 1, life: Math.max(...any.map((/** @type {any} */ e) => e.life)) };
  }
  const mark = q.mark === undefined || q.mark === true ? 'crown' : q.mark, size = q.size ?? (box ? [0, 2] : 1), c = q.colors ?? o.colors;
  // a stage's three tones, body, tips and trough, stage after stage
  const tones = Int32Array.from((Array.isArray(c[0]) ? c : [c]).flatMap((/** @type {number[]} */ t) => [t[Math.min(1, t.length - 1)], t[0], t[2] ?? -1]));
  const sty = { ...o.sty, ...Object.fromEntries(['blend', 'lit', 'gain', 'on', 'z', 'ramp'].filter((f) => q[f] !== undefined).map((f) => [f, q[f]])) }, k = JSON.stringify(sty), a = q.alpha ?? o.alpha ?? 1;
  if (!styles.has(k)) styles.set(k, sty);
  return { box: box ?? null, mark, fn: typeof mark === 'function' ? mark : null, far: Array.isArray(size) ? size[0] : size, near: Array.isArray(size) ? size[1] : size, sized: q.size !== undefined,
    tones, take: q.take ?? 1, any: null, shown: 0, share: q.share ?? -1, sty: styles.get(k), places: q.places ?? 0, sx: q.scatter ? q.scatter[0] : 0, sy: q.scatter ? q.scatter[1] : 0,
    // its alpha, and that of its last stages (the null keeps them as objects: a call hands them on, where a float read from a field is a new one)
    al: [a, a === 1 ? FADED : a * FADED, null], life: SPLASH_MARKS[mark] > 0 ? (SPLASH_MARKS[mark] * HELD[mark]) / 60 : q.rest ?? q.life ?? 1.4 };
}
/** s since the landing in hand (a float handed to a call that is not inlined is a heap object), and what a landing of your own is told */
export const LAND = new Float64Array(1), sk = { x: 0, y: 0, age: 0, i: 0, lean: 0, color: 0 };
/** Landing e, LAND[0] s old, when it is one of your own or lies there: drop i, w x h px, in `tone`, thrown `lean` px @param {any} fx @param {any} e */
export function drawRest(fx, e, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ i, /** @type {number} */ lean, /** @type {number} */ tone, /** @type {number} */ w, /** @type {number} */ h) {
  if (e.fn) { sk.x = x; sk.y = y; sk.age = LAND[0]; sk.i = i; sk.lean = lean; sk.color = tone; e.fn(fx, sk); return; }
  const h1 = LAND[0] < e.life * 0.5 ? h : 1;
  fx.rect(x, y - h1 + 1, LAND[0] < e.life * 0.75 ? w : 1, h1, tone, e.al[0]);
}

/** a small sprite's rows as runs [dx, dy, w, tone] from its middle: a … z = the drop's own tone and the ones after it @param {string[]} rows */
export function runsOf(rows) {
  /** @type {number[]} */ const r = [];
  const h = rows.length;
  rows.forEach((s, y) => {
    for (let x = 0; x < s.length;) {
      let e = x + 1;
      while (e < s.length && s[e] === s[x]) e++;
      if (/[a-z]/.test(s[x])) r.push(x - (s.length >> 1), y - (h >> 1), e - x, s.charCodeAt(x) - 97);
      x = e;
    }
  });
  if (!r.length) throw new Error('look: a mark is rows of a … z (tones) and "." (clear), e.g. [".a.", "aab"]');
  return Int8Array.from(r);
}
