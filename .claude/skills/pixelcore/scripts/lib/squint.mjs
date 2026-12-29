// @ts-check
// lib/squint — THE SQUINT TEST: what the eye goes to first, by how much, and what stands in the hero's way.
//
//   const { S, lines } = squintOf({ frame, depth, layers, boxes, plan, decisions });   // all a page can tell of its frame
//   for (const l of lines) console.log(l);                       // the first line is the verdict
//   saveImage('squint.png', squintSheet(frame, S));              // the frame and its seven greys, hero and rivals framed
//   squint(picture, { hero: [{ name, box }] })                   // any picture: the test alone
//
// The frame is shrunk to about SQUINT.area px, blurred by SQUINT.blur of its longer side and cut into seven greys: what an
// eye half shut keeps of it. A SHAPE is an area lighter (or darker) than all that touches it. It is followed from grey to
// grey for as long as it stays the same shape, and its LOUDNESS is the length of its edge summed over the greys it lasts:
// its contrast to what it touches, along how much edge.
//   · one that lasts a single grey step counts half, a fainter one less: it is hardly there when one squints
//   · where a shape runs out of the frame it has no edge; that weakens it, and a band from side to side (a sky, a floor,
//     a shelf) is a plane and no thing: it counts SQUINT.band
//   · a ragged edge counts up to SQUINT.ragged times the edge of a disc of the same area
//   · value first, colour second: the two colour axes (Oklab a, b) are read the same way at the weight SQUINT.colour
// Loudness 1 is a disc of a tenth of the frame, one grey step off its surroundings.
//
// The hero is a box or several (a pair of fighters, a string of riders): its loudness is that of every shape in it. A
// rival is a named thing (a row of boxes(), a shape of the plan) with every shape in it, a row of like shapes (arches,
// windows, pads: a pattern is one voice), or a lone shape. What the hero stands against is not its rival.

import { resizeBox, resizeNearest, createImage, blit, drawText, strokeRect, fillRect, textWidth, srgbToLinear, linearToSrgb, rgbToOklab, FONT_H } from './image.mjs';
import { areaSize } from './frame.mjs';
import { planThings, renderBlockout } from './plan.mjs';
import { bandMap, bandsFromDepth, bandsFromLayers, depthZ } from '../look.mjs';

/**
 * area: px the picture is shrunk to (231 x 130 at 16:9) · blur: the blur's sigma, a share of the longer side · grey: one of the
 * seven greys, of 255 · step: how finely a shape is followed · grow: the most its area may grow in a step · min, max: shares of the
 * frame a shape holds · ragged, band, colour: see above · edge: what a px along the frame's border weighs against one inside ·
 * inside: the share of a shape that must lie in a box to belong to it · ground: the share of the hero's box a shape fills that the hero stands
 * against · backdrop: a named thing over this share of the frame lends its name and is no rival by itself · win, lose: the hero against the loudest rival ·
 * share: what a hero usually fills of the frame
 */
export const SQUINT = Object.freeze({ area: 30000, blur: 0.01, grey: 36, step: 6, grow: 1.6, min: 0.0015, max: 0.42, large: 0.15, ragged: 2.6, edge: 2, band: 0.3, colour: 0.4, holder: 0.5,
  inside: 0.6, ground: 0.35, backdrop: 0.45, win: 1.25, lose: 0.8, share: Object.freeze([0.1, 0.25]) });

/** @typedef {{ width: number, height: number, data: Uint8Array | Uint8ClampedArray }} Img */
/** @typedef {{ name: string, box: ArrayLike<number>, hero?: boolean, group?: string, layer?: string }} Thing   box: x, y, w, h in px of the frame · layer: the one it is painted on, when that is known */
/**
 * @typedef {{ loud: number, box: number[], share: number, what: string, greys: number, px: Int32Array, axis: number, up: boolean, plane: boolean }} Shape
 *   box: px of the frame · share: of the frame · what: 'light', 'dark', 'red', 'green', 'warm' or 'cool' · greys: how many of 255 it lasts · px: of the shrunk picture · plane: it runs out of the frame or fills a quarter of it
 * @typedef {{ name: string, on: string, layer: string, n: number, what: string, loud: number, box: number[], share: number, holds?: boolean }} Voice
 *   name: of the thing ('' = none has a name here) · on: the backdrop it lies on · n: like shapes in it · holds: the hero is a part of it
 * @typedef {{ verdict: 'wins' | 'draw' | 'loses' | 'none', ratio: number, width: number, height: number, W: number, H: number, greys: Uint8Array,
 *   hero: { name: string, boxes: number[][], share: number, loud: number, pieces: number, off: number, warm: number } | null, rivals: Voice[] }} Squint
 *   ratio: the hero against the loudest rival (no hero: the loudest against the next) · off: greys of 255 it is lighter (+) or darker (−) than what is
 *   round it, warm: the same on the warm-cool axis · rivals: loudest first · greys: the shrunk picture in seven greys, W x H
 */

/** the axes shapes are read on, and what a shape is called that is over or under its surroundings there */
const AXES = [['light', 'dark'], ['red', 'green'], ['warm', 'cool']];
/** Oklab a, b → greys of 255 */
const CHROMA = 255 / 0.4;

/** Gaussian blur of one plane, edges held. @param {Float32Array} src @param {number} W @param {number} H @param {number} sigma */
function blur(src, W, H, sigma) {
  const r = Math.max(1, Math.ceil(sigma * 2.5)), k = new Float32Array(2 * r + 1), tmp = new Float32Array(W * H), out = new Float32Array(W * H);
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
  for (let i = 0; i <= 2 * r; i++) k[i] /= sum;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (let i = -r; i <= r; i++) { const q = x + i; v += k[i + r] * src[y * W + (q < 0 ? 0 : q >= W ? W - 1 : q)]; } tmp[y * W + x] = v; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (let i = -r; i <= r; i++) { const q = y + i; v += k[i + r] * tmp[(q < 0 ? 0 : q >= H ? H - 1 : q) * W + x]; } out[y * W + x] = v; }
  return out;
}

/** The frame as an eye half shut sees it: value and the two colour axes, each 0..255 wide. @param {Img} img */
function squinted(img) {
  const [w, h] = areaSize(img.width, img.height, SQUINT.area), small = w * h < img.width * img.height ? resizeBox(img, w, h) : img, W = small.width, H = small.height, N = W * H, d = small.data;
  // light is what blurs together: the average is taken on linear light
  const rgb = [0, 1, 2].map((c) => { const p = new Float32Array(N); for (let i = 0; i < N; i++) p[i] = srgbToLinear(d[i * 4 + c]); return blur(p, W, H, Math.max(W, H) * SQUINT.blur); });
  const V = new Float32Array(N), A = new Float32Array(N), B = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const r = linearToSrgb(rgb[0][i]), g = linearToSrgb(rgb[1][i]), b = linearToSrgb(rgb[2][i]), lab = rgbToOklab(r, g, b);
    V[i] = 0.299 * r + 0.587 * g + 0.114 * b; A[i] = lab[1] * CHROMA; B[i] = lab[2] * CHROMA;
  }
  return { W, H, axes: [V, A, B] };
}

/**
 * Every shape of one axis with its loudness. The plane is cut at one level after the other, from the lightest down (then
 * from the darkest up); a connected part that holds the last level's part and has not jumped in size is the same shape.
 * @param {Float32Array} V @param {number} W @param {number} H @param {number} axis @returns {Shape[]} box in px of the shrunk picture
 */
function shapesOf(V, W, H, axis) {
  const { step, grow, ragged, edge, band, grey } = SQUINT, N = W * H, minA = SQUINT.min * N, maxA = SQUINT.max * N, jump = 0.0012 * N;
  const stack = new Int32Array(N), slope = new Float32Array(N);
  let lo = Infinity, hi = -Infinity;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, v = V[i];
    if (v < lo) lo = v; if (v > hi) hi = v;
    slope[i] = Math.hypot(V[x < W - 1 ? i + 1 : i] - V[x > 0 ? i - 1 : i], V[y < H - 1 ? i + W : i] - V[y > 0 ? i - W : i]);
  }
  /** @type {Shape[]} */ const out = [];
  let was = new Int32Array(N), is = new Int32Array(N);
  for (const up of [true, false]) {
    /** @type {{ area: number, sum: number, levels: number, best: number, at: number, t: number, box: number[], big: number, plane: boolean }[]} the shape each part of the last level belongs to */ let live = [];
    /** @type {Set<typeof live[number]>} */ const all = new Set();
    was.fill(-1);
    for (let k = 1; k * step < hi - lo + step; k++) {
      const t = up ? hi - k * step : lo + k * step, now = [];
      is.fill(-1);
      for (let s = 0; s < N; s++) {
        if (is[s] >= 0 || (up ? V[s] < t : V[s] > t)) continue;
        const id = now.length;
        let sp = 0, area = 0, per = 0, rim = 0, sl = 0, x0 = W, y0 = H, x1 = 0, y1 = 0, last = -1, sides = 0;
        /** @type {typeof live[number] | null} */ let from = null;
        stack[sp++] = s; is[s] = id;
        while (sp) {
          const i = stack[--sp], x = i % W, y = (i / W) | 0, w = was[i];
          let e = 0;
          area++;
          if (w >= 0 && w !== last) { last = w; const c = live[w]; if (!from || c.area > from.area) from = c; }
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
          for (let q = 0; q < 4; q++) {
            if (q === 0 ? x === 0 : q === 1 ? x === W - 1 : q === 2 ? y === 0 : y === H - 1) { rim++; sides |= 1 << q; continue; }
            const j = q === 0 ? i - 1 : q === 1 ? i + 1 : q === 2 ? i - W : i + W;
            if (up ? V[j] < t : V[j] > t) e++; else if (is[j] < 0) { is[j] = id; stack[sp++] = j; }
          }
          per += e; sl += e * slope[i];
        }
        const same = from && area <= Math.max(from.area * grow, from.area + jump) && area <= maxA, c = same && from ? from : { area, sum: 0, levels: 0, best: -1, at: s, t, box: [0, 0, 0, 0], big: 0, plane: false };
        c.area = area;
        if (area >= minA && area <= maxA && per) {
          const closed = per / (per + edge * rim), through = (sides & 3) === 3 || (sides & 12) === 12;
          // (over SQUINT.large of the frame a shape turns into the ground that others stand on)
          const wide = Math.min(1, 1 - ((1 - band) * (area / N - SQUINT.large)) / (SQUINT.max - SQUINT.large));
          c.sum += Math.min(per, ragged * Math.sqrt(4 * Math.PI * area)) * closed * closed * Math.min(wide, through ? band : 1) * step;
          c.levels++;
          // the level its edge is sharpest at draws its outline
          if (sl / per > c.best) { c.best = sl / per; c.at = s; c.t = t; c.big = area; c.box = [x0, y0, x1 - x0 + 1, y1 - y0 + 1]; c.plane = through || area > 0.25 * N || rim > 0.2 * per; }
          all.add(c);
        }
        now.push(c);
      }
      const free = was; was = is; is = free; live = now;
    }
    const unit = 8 * Math.sqrt((0.1 * N) / Math.PI) * grey * 0.5;                    // a disc of a tenth of the frame, one grey step off
    for (const c of all) {
      const greys = c.levels * step, loud = ((c.sum * greys) / (greys + grey) / unit) * (axis ? SQUINT.colour : 1);
      const px = new Int32Array(c.big), seen = is.fill(-1);
      let n = 0, sp = 0;
      stack[sp++] = c.at; seen[c.at] = 1;
      while (sp) {
        const i = stack[--sp], x = i % W;
        px[n++] = i;
        for (let q = 0; q < 4; q++) {
          if (q === 0 ? x === 0 : q === 1 ? x === W - 1 : q === 2 ? i < W : i >= N - W) continue;
          const j = q === 0 ? i - 1 : q === 1 ? i + 1 : q === 2 ? i - W : i + W;
          if (seen[j] < 0 && !(up ? V[j] < c.t : V[j] > c.t)) { seen[j] = 1; stack[sp++] = j; }
        }
      }
      out.push({ loud, box: c.box, share: c.big / N, what: AXES[axis][up ? 0 : 1], greys, px, axis, up, plane: c.plane });
    }
  }
  return out;
}

/** two boxes [x, y, w, h] in one @param {ArrayLike<number>} a @param {ArrayLike<number>} b */
const join = (a, b) => { const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]); return [x, y, Math.max(a[0] + a[2], b[0] + b[2]) - x, Math.max(a[1] + a[3], b[1] + b[3]) - y]; };
/** the px between two boxes @param {ArrayLike<number>} a @param {ArrayLike<number>} b */
const apart = (a, b) => Math.hypot(Math.max(0, a[0] - b[0] - b[2], b[0] - a[0] - a[2]), Math.max(0, a[1] - b[1] - b[3], b[1] - a[1] - a[3]));
/** Do two shapes read as two of a kind: one tone, about one size both ways, close by? @param {Shape} a @param {Shape} b */
const alike = (a, b) => !a.plane && !b.plane && a.axis === b.axis && a.up === b.up && ratio(a.greys, b.greys) <= 2.5 && ratio(a.box[2], b.box[2]) <= 2 && ratio(a.box[3], b.box[3]) <= 2
  && apart(a.box, b.box) <= 0.3 * (Math.sqrt(a.box[2] * a.box[3]) + Math.sqrt(b.box[2] * b.box[3]));
const ratio = (/** @type {number} */ a, /** @type {number} */ b) => (a > b ? a / b : b / a);
/** "camel litter", "camel rider", "camel 3" → "camel x3"; a pair keeps both names @param {string[]} names */
function called(names) {
  const all = [...new Set(names)], word = all[0].split(/[\s_-]*\d+$|[\s_-]/)[0];
  if (all.length > 1 && word && all.every((n) => n.startsWith(word))) return `${word} x${all.length}`;
  return all.length > 3 ? `${all.slice(0, 2).join(' + ')} + ${all.length - 2} more` : all.join(' + ');
}

/**
 * The squint test of one frame.
 * @param {Img} img
 * @param {{ hero?: Thing[] | null, things?: Thing[], layers?: { at: ArrayLike<number>, names: string[] } | null }} [o]
 *   hero: the rows that are the hero, together (none: what does the eye do first?) · things: what else has a name; rows of one
 *   `group`, or that differ by a number at the end (pad1, pad2), are one voice · layers: per px of the frame the index of the layer seen there (−1: none), and their names
 * @returns {Squint}
 */
export function squint(img, o = {}) {
  const { W, H, axes } = squinted(img), N = W * H, kx = img.width / W, ky = img.height / H, T = SQUINT;
  const heroes = (o.hero ?? []).filter((t) => t.box[2] > 0 && t.box[3] > 0), greys = new Uint8Array(N);
  for (let i = 0; i < N; i++) greys[i] = Math.min(6, (axes[0][i] / T.grey) | 0);
  /** a box of the frame as px of the shrunk picture, a px wider all round @param {ArrayLike<number>} b */
  const small = (b) => [Math.max(0, Math.floor(b[0] / kx) - 1), Math.max(0, Math.floor(b[1] / ky) - 1), Math.min(W, Math.ceil((b[0] + b[2]) / kx) + 1), Math.min(H, Math.ceil((b[1] + b[3]) / ky) + 1)];
  const mask = new Uint8Array(N);
  let held = 0;
  for (const t of heroes) { const [x0, y0, x1, y1] = small(t.box); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (!mask[y * W + x]) { mask[y * W + x] = 1; held++; } }
  const inMask = (/** @type {Shape} */ s) => { let n = 0; for (const i of s.px) n += mask[i]; return n; };
  const shapes = axes.flatMap((V, a) => shapesOf(V, W, H, a)).sort((a, b) => b.loud - a.loud || a.px[0] - b.px[0]);
  /** @type {Shape[]} */ const own = [], rest = [];
  if (held) for (const s of shapes) (inMask(s) >= T.inside * s.px.length ? own : rest).push(s); else rest.push(...shapes);
  const main = own.find((s) => s.axis === 0) ?? own[0] ?? null;

  /** the layer most px of some shapes lie on @param {Shape[]} list */
  const layerOf = (list) => {
    if (!o.layers) return '';
    const n = new Map(), { at, names } = o.layers;
    for (const s of list) for (const i of s.px) { const l = at[Math.min(img.height - 1, ((((i / W) | 0) + 0.5) * ky) | 0) * img.width + Math.min(img.width - 1, ((i % W + 0.5) * kx) | 0)]; n.set(l, (n.get(l) ?? 0) + 1); }
    const top = [...n].sort((a, b) => b[1] - a[1])[0];
    return top && names[top[0]] ? names[top[0]] : '';
  };
  // the shapes of the named things: a shape belongs to the smallest thing that holds it
  const named = (o.things ?? []).filter((t) => !t.hero && t.box[2] > 0 && t.box[3] > 0).map((t) => ({ t, b: small(t.box), area: (t.box[2] * t.box[3]) / (img.width * img.height) })).sort((a, b) => a.area - b.area);
  const homeOf = (/** @type {Shape} */ s) => {
    const on = named.some((q) => q.t.layer && o.layers?.names.includes(q.t.layer)) ? layerOf([s]) : '';
    return named.find(({ t, b: [x0, y0, x1, y1] }) => {
      if (on && t.layer && t.layer !== on && o.layers?.names.includes(t.layer)) return false;
      let n = 0;
      for (const i of s.px) { const x = i % W, y = (i / W) | 0; if (x >= x0 && x < x1 && y >= y0 && y < y1) n++; }
      return n >= T.inside * s.px.length;
    });
  };
  /** @param {{ name: string, group?: string }} t */ const kindOf = (t) => t.group || t.name.replace(/[\s_-]*\d+$/, '') || t.name;
  /** @type {Map<string, { shapes: Shape[], names: Set<string>, group: string, area: number }>} area: of the largest thing in it */ const voices = new Map();
  /** @type {{ s: Shape, loud: number, on: string, holds: boolean }[]} */ const loose = [];
  const taken = new Int32Array(N).fill(-1);
  for (const s of rest) {
    let holds = false;
    if (held) {
      // a shape that fills the hero's box and goes on outside it: the ground it stands against, or what it is lost in
      if (inMask(s) >= T.ground * held) { if (main && (main.axis !== s.axis || main.up !== s.up)) continue; holds = true; }
    }
    const home = holds ? undefined : homeOf(s);
    if (home && home.area <= T.backdrop) {
      const k = kindOf(home.t), v = voices.get(k);
      if (v) { v.shapes.push(s); v.names.add(home.t.name); v.area = Math.max(v.area, home.area); } else voices.set(k, { shapes: [s], names: new Set([home.t.name]), group: k, area: home.area });
      continue;
    }
    // of the shapes with no name that overlap the loudest stands; one that lies inside it adds its own edge
    let over = 0, by = -1;
    for (const i of s.px) if (taken[i] >= 0) { over++; by = taken[i]; }
    if (over >= T.inside * s.px.length && !loose[by].s.plane) { loose[by].loud += s.loud; continue; }
    if (over > 0.35 * s.px.length) continue;
    for (const i of s.px) taken[i] = loose.length;
    loose.push({ s, loud: s.loud * (holds ? T.holder : 1), on: home ? home.t.name : '', holds });
  }
  const big = (/** @type {ArrayLike<number>} */ b) => { const x = Math.round(b[0] * kx), y = Math.round(b[1] * ky); return [x, y, Math.min(img.width, Math.round((b[0] + b[2]) * kx)) - x, Math.min(img.height, Math.round((b[1] + b[3]) * ky)) - y]; };
  const sum = (/** @type {{ loud: number }[]} */ l) => l.reduce((n, s) => n + s.loud, 0);
  /** @type {Voice[]} */ const rivals = [];
  for (const v of voices.values()) {
    // (a small shape on a large thing lies on it: it is not the thing)
    const b = v.shapes.map((s) => s.box).reduce(join), whole = b[2] * b[3] >= 0.25 * v.area * N, name = v.names.size > 1 ? v.group : [...v.names][0];
    rivals.push({ name: whole ? name : '', on: whole ? '' : name, layer: layerOf([v.shapes[0]]), n: whole ? v.names.size : 1, what: v.shapes[0].what, loud: sum(v.shapes), box: big(b), share: v.shapes[0].share });
  }
  // like shapes that stand together are one voice
  const group = loose.map((_, i) => i), root = (/** @type {number} */ i) => { while (group[i] !== i) i = group[i]; return i; };
  loose.forEach((a, i) => { for (let j = 0; j < i; j++) if (!a.holds && !loose[j].holds && alike(a.s, loose[j].s)) group[root(i)] = root(j); });
  for (const g of new Set(loose.map((_, i) => root(i)))) {
    const l = loose.filter((_, i) => root(i) === g), all = l.map((q) => q.s);
    rivals.push({ name: '', on: l[0].on, layer: layerOf(all), n: l.length, what: l[0].s.what, loud: sum(l), box: big(all.map((s) => s.box).reduce(join)), share: all.reduce((n, s) => n + s.share, 0), ...(l[0].holds ? { holds: true } : {}) });
  }
  rivals.sort((a, b) => b.loud - a.loud);
  const top = rivals[0]?.loud ?? 0;
  /** @type {Squint} */ const out = { verdict: 'none', ratio: rivals[1]?.loud ? top / rivals[1].loud : Infinity, width: img.width, height: img.height, W, H, greys, hero: null, rivals: rivals.filter((r) => r.loud >= 0.02 * top).slice(0, 12) };
  if (!held) return out;
  const loud = sum(own), lead = top ? loud / top : loud ? Infinity : 0, parts = new Uint8Array(N);
  let pieces = 0;
  for (const s of own) { if (s.loud < 0.1 * loud) break; let n = 0; for (const i of s.px) n += parts[i]; if (n < 0.35 * s.px.length) pieces++; for (const i of s.px) parts[i] = 1; }
  // what it is against its surroundings: its main shape (else the middle of its box) and a ring of as many px round it
  const body = new Uint8Array(N);
  if (main) for (const i of main.px) body[i] = 1;
  else for (const t of heroes) { const [x0, y0, x1, y1] = small(t.box); for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (((2 * (x + 0.5 - x0)) / (x1 - x0) - 1) ** 2 + ((2 * (y + 0.5 - y0)) / (y1 - y0) - 1) ** 2 < 0.7) body[y * W + x] = 1; }
  const [off, warm] = [axes[0], axes[2]].map((V) => against(V, body, W, H));
  const share = covered(heroes.map((t) => t.box), img.width, img.height) / (img.width * img.height);
  out.hero = { name: called(heroes.map((t) => t.name)), boxes: heroes.map((t) => Array.from(t.box)), share, loud, pieces, off, warm };
  out.ratio = lead;
  out.verdict = lead >= T.win ? 'wins' : lead >= T.lose ? 'draw' : 'loses';
  return out;
}

/** The area some boxes cover together inside a frame, what they share counted once. @param {ArrayLike<number>[]} boxes @param {number} W @param {number} H */
function covered(boxes, W, H) {
  const r = boxes.map((b) => [Math.max(0, b[0]), Math.max(0, b[1]), Math.min(W, b[0] + b[2]), Math.min(H, b[1] + b[3])]).filter((b) => b[2] > b[0] && b[3] > b[1]);
  const cuts = (/** @type {number} */ k) => [...new Set(r.flatMap((b) => [b[k], b[k + 2]]))].sort((a, b) => a - b), xs = cuts(0), ys = cuts(1);
  let area = 0;
  for (let j = 1; j < ys.length; j++) for (let i = 1; i < xs.length; i++) if (r.some((b) => b[0] < xs[i] && b[2] > xs[i - 1] && b[1] < ys[j] && b[3] > ys[j - 1])) area += (xs[i] - xs[i - 1]) * (ys[j] - ys[j - 1]);
  return area;
}

/** The mean of a plane inside a body minus its mean in a ring of about as many px round it. @param {Float32Array} V @param {Uint8Array} body @param {number} W @param {number} H */
function against(V, body, W, H) {
  let n = 0, m = 0, at = body.slice(), q = [];
  for (let i = 0; i < at.length; i++) if (at[i]) { n++; m += V[i]; q.push(i); }
  if (!n) return 0;
  let rn = 0, r = 0;
  // (the two px next to the edge hold the blur of both sides: they are walked through and not counted)
  for (let d = 0; q.length && rn < n && d < 60; d++) {
    const next = [];
    for (const i of q) { const x = i % W; for (const j of [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (j >= 0 && j < at.length && !at[j]) { at[j] = 1; next.push(j); } }
    if (d > 1) for (const j of next) { rn++; r += V[j]; }
    q = next;
  }
  return rn ? m / n - r / rn : 0;
}

// ---------------------------------------------------------------- who the hero is

/** The words of the spec that say how the hero stands off, with the axis and the side they mean. */
const THAN = /** @type {Record<string, ['off' | 'warm', 1 | -1]>} */ ({ lighter: ['off', 1], brighter: ['off', 1], darker: ['off', -1], warmer: ['warm', 1], cooler: ['warm', -1], colder: ['warm', -1] });

/**
 * The Hero line of DECISIONS.md: `Hero: <name>, <share of the frame>, <lighter | darker | warmer> than what is behind it`. A picture
 * may have none: `Hero: none, <what the eye does first>`.
 * @param {string} [decisions] @returns {{ state: 'missing' | 'open' | 'none' | 'hero', name: string, share: number | null, than: string, first: string }}
 *   open: the template's prompt is still in it · share: 0..1 · than: one word of the three, or its opposite ('' = not said) · first: what follows `none`
 */
export function heroLine(decisions) {
  const lines = String(decisions ?? '').split('\n'), at = lines.findIndex((l) => /^\s*[-*]?\s*(\*\*)?hero\b\s*(\*\*)?\s*:/i.test(l) || /^\s*[-*]\s*\*\*hero:\*\*/i.test(l));
  /** @type {ReturnType<typeof heroLine>} */ const out = { state: 'missing', name: '', share: null, than: '', first: '' };
  if (at < 0) return out;
  // (a line that is wrapped goes on until the next bullet, heading or empty line)
  let text = lines[at].replace(/^\s*[-*]?\s*(\*\*)?hero\s*(\*\*)?\s*:?\s*(\*\*)?/i, '');
  for (let i = at + 1; i < lines.length && /^\s+\S/.test(lines[i]) && !/^\s*[-*#]\s/.test(lines[i]); i++) text += ` ${lines[i].trim()}`;
  text = text.replace(/[*`]/g, '').replace(/(?<![\p{L}\p{N}_])_+|_+(?![\p{L}\p{N}_])/gu, '').trim();   // (an underscore inside a name is part of it)
  if (!text || /<name>|the eye goes to first: /i.test(text)) return { ...out, state: 'open' };
  const [head, ...rest] = text.split(/\s*[,;:–—]\s*|\s+-\s+/), tail = rest.join(', ');
  if (/^(none|no hero|nobody|nothing)\b/i.test(head)) return { ...out, state: 'none', first: tail.replace(/\.$/, '') };
  const pc = /(\d+(?:\.\d+)?)\s*(?:[-–to ]+\s*(\d+(?:\.\d+)?)\s*)?%/.exec(text), than = Object.keys(THAN).find((w) => new RegExp(`\\b${w}\\b`, 'i').test(tail)) ?? '';
  return { ...out, state: 'hero', name: head.replace(/^(the|a|an|her|his|its|our|my)\s+/i, '').trim(), share: pc ? (pc[2] ? (+pc[1] + +pc[2]) / 2 : +pc[1]) / 100 : null, than };
}

const low = (/** @type {unknown} */ s) => String(s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Does a row's name stand in what the spec calls the hero ("the old smith": smith; "five camels": camel 1 … camel 5; "camel 2": that one)? @param {string} row @param {string} said */
function meant(row, said) {
  const whole = low(row), b = low(said), n = / (\d+)$/, a = whole.replace(/ ?\d+$/, '');
  if (n.test(whole) && n.test(b) && n.exec(whole)?.[1] !== n.exec(b)?.[1]) return false;
  return !!a && !!b && (a === b || ` ${b} `.includes(` ${a} `) || ` ${b} `.includes(` ${a}s `) || ` ${a} `.includes(` ${b} `));
}
/** The things a name means: those that have it, else those it may stand for. @template {{ name: string }} T @param {T[]} list @param {string} said @returns {T[]} */
function meantIn(list, said) {
  const same = list.filter((r) => low(r.name) === low(said));
  return same.length ? same : list.filter((r) => meant(r.name, said));
}
/** how much two boxes are the same box: shared over joined @param {ArrayLike<number>} a @param {ArrayLike<number>} b */
const sameBox = (a, b) => { const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]), i = w > 0 && h > 0 ? w * h : 0; return i / (a[2] * a[3] + b[2] * b[3] - i || 1); };

/**
 * The hero of a frame and everything else that has a name in it. The hero is, in this order: what `given` says (a name, or a box
 * "x,y,w,h"), the rows of boxes() that say hero: true, the plan's shapes that do, the rows and then the shapes the spec's Hero line
 * names, the row of a game's own hero (role: 'hero'). A spec that says `none` has none.
 * @param {{ boxes?: any[] | null, plan?: { id: string, box: number[], hero?: boolean, group?: string, layer?: string }[] | null, spec?: ReturnType<typeof heroLine> | null, given?: string | null, size: ArrayLike<number> }} o
 *   boxes: rows of __px.boxes() (vx, vy: px of the view) · plan: its shapes as they lie in the view (planThings) · size: of the frame
 * @returns {{ hero: Thing[], things: Thing[], from: string }} from: where the hero was named ('' = nowhere)
 */
export function heroOf(o) {
  const W = o.size[0], H = o.size[1], seen = (/** @type {Thing} */ t) => t.box[2] > 0 && t.box[3] > 0 && t.box[0] < W && t.box[1] < H && t.box[0] + t.box[2] > 0 && t.box[1] + t.box[3] > 0;
  const rows = (o.boxes ?? []).filter(Boolean).map((b) => ({ name: String(b.name), box: [b.vx ?? b.x, b.vy ?? b.y, b.w, b.h].map(Number), hero: b.hero === true, role: b.role })).filter(seen);
  const shapes = (o.plan ?? []).map((s) => ({ name: s.id, box: s.box, hero: s.hero === true, ...(s.group ? { group: s.group } : {}), ...(s.layer ? { layer: s.layer } : {}) })).filter(seen);
  /** @type {Thing[]} */ let hero = [];
  let from = '';
  const box = o.given && /^\s*-?[\d.]+(\s*,\s*-?[\d.]+){3}\s*$/.test(o.given) ? o.given.split(',').map(Number) : null;
  const take = (/** @type {Thing[]} */ list, /** @type {string} */ where) => { if (!hero.length && list.length) { hero = list; from = where; } };
  if (box) take([{ name: 'hero', box }], '--hero');
  else if (o.given) { const g = o.given; take(meantIn(rows, g), '--hero'); take(meantIn(shapes, g), '--hero'); } else if (o.spec?.state !== 'none') {
    take(rows.filter((r) => r.hero), 'boxes()');
    take(shapes.filter((r) => r.hero).map((s) => rows.find((r) => low(r.name) === low(s.name)) ?? s), 'the plan');   // (where the page draws it, once it does)
    if (o.spec?.state === 'hero') { const said = o.spec.name; take(meantIn(rows, said), 'the Hero line and boxes()'); take(meantIn(shapes, said), 'the Hero line and the plan'); }
    take(rows.filter((r) => r.role === 'hero'), 'boxes(), role');
  }
  // (a thing that is the hero under another name, or drawn where the plan had it, is no rival)
  const other = (/** @type {Thing} */ t) => !hero.some((h) => h === t || low(h.name) === low(t.name) || sameBox(h.box, t.box) > 0.5);
  const things = rows.filter(other), all = [...things, ...shapes.filter((s) => other(s) && !things.some((t) => low(t.name) === low(s.name)))];
  return { hero, from, things: all.map((/** @type {Thing} */ t) => ({ name: t.name, box: t.box, ...(t.group ? { group: t.group } : {}), ...(t.layer ? { layer: t.layer } : {}) })) };
}

// ---------------------------------------------------------------- what it says

const pct = (/** @type {number} */ v) => `${v >= 0.0995 ? Math.round(v * 100) : (v * 100).toFixed(1)} %`;
/** A voice in words: `"window" (light, 11 % of the frame, at 8,68 162x114)`. @param {Voice} v */
export function voiceText(v) {
  const kind = v.what === 'warm' || v.what === 'cool' ? `${v.what}-coloured` : v.what, at = `at ${v.box[0]},${v.box[1]} ${v.box[2]}x${v.box[3]}`, on = v.on ? `on "${v.on}"` : v.layer ? `on layer ${v.layer}` : '';
  return v.name ? `"${v.name}"${v.n > 1 ? ` (${v.n} of them, ${kind}, ` : ` (${kind}, `}${at})` : `${v.n > 1 ? `the ${v.n} like ${kind} shapes` : `the ${kind} shape`} ${at} (${pct(v.share)} of the frame${on ? `, ${on}` : ''}${v.holds ? '; the hero is a part of it' : ''})`;
}
const times = (/** @type {number} */ r) => (r >= 9.95 ? 'over 10 times' : `${r.toFixed(1)} times`);

/**
 * The squint test in words. The first line is the verdict; then what is worth knowing: the spec against the frame, the way out.
 * @param {Squint} S @param {{ spec?: ReturnType<typeof heroLine> | null }} [o] @returns {string[]}
 */
export function squintLines(S, o = {}) {
  const [a, b, c] = S.rivals, h = S.hero, spec = o.spec ?? null, /** @type {string[]} */ out = [], next = (/** @type {Voice[]} */ ...l) => l.filter(Boolean).map(voiceText).join(', then ');
  if (!h) {
    if (!a) out.push('SQUINT: nothing stands out: the seven greys hold no shape.');
    else out.push(`SQUINT: ${spec?.state === 'none' ? 'the picture has no hero' : 'no hero is named'}. The eye goes first to ${voiceText(a)}${b ? (S.ratio >= SQUINT.win ? `, ${times(S.ratio)} as loud as the next: ${next(b, c)}` : `; nothing leads, ${next(b, c)} ${c ? 'are' : 'is'} about as loud`) : ''}.`);
    if (spec?.state === 'none') { if (spec.first) out.push(`  the spec says the eye goes first to: ${spec.first}`); } else {
      if (spec?.state === 'hero') out.push(`  the spec names "${spec.name}": no row of boxes() and no shape of the plan has that name. Give its row hero: true`);
      else out.push('  name it: the Hero line of DECISIONS.md, and hero: true on its row of boxes(); a picture without one says "Hero: none, <what the eye does first>"');
    }
    return out;
  }
  const who = `"${h.name}"`, how = `${pct(h.share)} of the frame, ${Math.abs(Math.round(h.off))} of 255 greys ${h.off < 0 ? 'darker' : 'lighter'} than what is round it${h.pieces > 1 ? `, in ${h.pieces} pieces` : h.pieces ? '' : ', no shape of its own'}`;
  if (S.verdict === 'wins') out.push(`SQUINT: the hero wins. ${who} is ${times(S.ratio)} as loud as the next${a ? `, ${voiceText(a)}` : ''}. It fills ${how}.`);
  else if (S.verdict === 'draw') out.push(`SQUINT: no clear winner. ${who} and ${voiceText(a)} are about as loud (${S.ratio.toFixed(1)} to 1)${b && b.loud > 0.6 * a.loud ? `; ${next(b)} comes close` : ''}. The hero fills ${how}.`);
  else if (!a) out.push(`SQUINT: the hero LOSES. ${who} has no shape the seven greys hold, and nothing else in the frame has one. It fills ${how}.`);
  else out.push(`SQUINT: the hero LOSES. ${voiceText(a).replace(/^t/, 'T')} ${a.n > 1 && !a.name ? 'are' : 'is'} ${h.loud > 0 && S.ratio > 0 ? times(1 / S.ratio) : 'over 10 times'} as loud as ${who}${b && b.loud > 1.25 * h.loud ? `; so ${c && c.loud > 1.25 * h.loud ? 'are' : 'is'} ${[b, c].filter((v) => v && v.loud > 1.25 * h.loud).map(voiceText).join(' and ')}` : ''}. The hero fills ${how}.`);
  if (spec?.state === 'hero') {
    const off = [];
    if (spec.share !== null && (h.share > 1.6 * spec.share || h.share < spec.share / 1.6)) off.push(`it says ${pct(spec.share)} of the frame, the box holds ${pct(h.share)}`);
    if (spec.than) { const [on, side] = THAN[spec.than], d = h[on] * side; if (d < 12) off.push(`it says ${spec.than} than what is behind it, the frame shows ${Math.abs(d) < 12 ? 'no difference to speak of' : `the opposite by ${Math.round(-d)} of 255`}`); }
    if (off.length) out.push(`  against the Hero line: ${off.join('; ')}`);
  }
  if (S.verdict !== 'wins') out.push(`  ${wayOut(S)}`);
  return out;
}

/** What helps a hero that does not win, the largest lever first. @param {Squint} S */
function wayOut(S) {
  const h = /** @type {NonNullable<Squint['hero']>} */ (S.hero), a = S.rivals[0], /** @type {string[]} */ out = [];
  if (Math.abs(h.off) < SQUINT.grey) out.push(`set its value a grey step (${SQUINT.grey} of 255) or more off what is behind it: light on it, or shade behind it`);
  if (a && !a.holds) out.push(`make ${a.name ? `"${a.name}"` : a.n > 1 ? 'those shapes' : 'that shape'} quiet: ${a.what === 'light' ? 'a darker tone or less light on it (a lamp: a shade over it, or its place beside the hero)' : a.what === 'dark' ? 'a lighter tone or more haze on it' : 'less colour in it'}`); else if (a) out.push('give it an edge of its own against the shape it lies in');
  if (Math.abs(h.off) >= SQUINT.grey) out.push(`take the hero's own tone a step or two further ${h.off < 0 ? 'into the dark' : 'into the light'}`);
  if (h.share < SQUINT.share[0]) out.push(`make it larger (a hero usually fills ${SQUINT.share[0] * 100} to ${SQUINT.share[1] * 100} % of the frame)`);
  return `what helps: ${out.join('; or ')} (ref.mjs style 9.1)`;
}

/**
 * The squint test of a page's frame, with every name the page, its plan and its spec have for what is in it.
 * @param {{ frame: Img, depth?: Img | null, layers?: { name: string, z: number, parallax: number | number[] }[] | null, boxes?: any[] | null, plan?: any,
 *   decisions?: string, given?: string | null, cam?: { x: number, y: number } | null }} o depth: the depth view of the same frame · layers: __px.layers() ·
 *   boxes: __px.boxes() · plan: plan.json · decisions: DECISIONS.md · given: --hero · cam: where the frame was taken, px of the scene
 * @returns {{ S: Squint, lines: string[], spec: ReturnType<typeof heroLine>, from: string }}
 */
export function squintOf(o) {
  const { frame } = o, size = /** @type {[number, number]} */ ([frame.width, frame.height]), spec = heroLine(o.decisions);
  const who = heroOf({ boxes: o.boxes, plan: o.plan ? planThings(o.plan, size, o.cam) : null, spec, given: o.given, size });
  const z = o.depth && o.depth.width === frame.width && o.depth.height === frame.height ? depthZ(o.depth) : null, bands = !z ? null : o.layers && o.layers.length ? bandsFromLayers(o.layers) : bandsFromDepth(z);
  const S = squint(frame, { ...who, layers: z && bands ? { at: bandMap(z, bands), names: bands.map((b) => b.name) } : null });
  return { S, lines: squintLines(S, { spec }), spec, from: who.from };
}

/**
 * What a plan's own blockout says of its hero before anything is painted, each line starting with "PLAN: ": a hero whose value lies within
 * a grey step of what is behind it, or one that something else in the plan drowns.
 * @param {any} plan with hero: true on a shape (none: no line) @returns {Promise<string[]>}
 */
export async function planHero(plan) {
  if (!plan || !Array.isArray(plan.shapes) || !plan.shapes.some((/** @type {any} */ s) => s && s.hero === true)) return [];
  const { image } = await renderBlockout(plan), { S } = squintOf({ frame: image, plan }), h = S.hero;
  if (!h) return ['PLAN: the first view does not hold the hero: move start, or the hero (ref.mjs formats 3)'];
  const grey = Math.round(h.off), out = [];
  if (Math.abs(h.off) < SQUINT.grey) out.push(`PLAN: the hero "${h.name}" lies within a grey step of what is behind it (${Math.abs(grey)} of 255 ${grey < 0 ? 'darker' : 'lighter'} in the blockout; a step is ${SQUINT.grey}): an eye half shut loses it. Another tone, light on it, or shade behind it (ref.mjs style 9.1)`);
  if (S.verdict === 'loses' && S.rivals.length) out.push(`PLAN: the hero "${h.name}" does not win its own blockout: ${voiceText(S.rivals[0])} ${S.rivals[0].n > 1 && !S.rivals[0].name ? 'are' : 'is'} ${h.loud > 0 ? times(1 / S.ratio) : 'over 10 times'} as loud. Bring ${S.rivals[0].n > 1 && !S.rivals[0].name ? 'those' : 'that'} nearer to what is round it, or give the hero more value contrast or more of the frame (ref.mjs style 9.1)`);
  return out;
}

// ---------------------------------------------------------------- the picture

const PINK = [255, 70, 220, 255], AMBER = [255, 178, 44, 255];
/** The frame in its seven greys, at the frame's own size, the hero framed in pink and the loudest rivals in amber with their rank. @param {Squint} S @param {number} [rivals] */
export function squintPicture(S, rivals = 3) {
  const g = createImage(S.W, S.H);
  for (let i = 0; i < S.greys.length; i++) { const v = Math.min(255, S.greys[i] * SQUINT.grey + 8); g.data[i * 4] = v; g.data[i * 4 + 1] = v; g.data[i * 4 + 2] = v; }
  return framed(S.W === S.width && S.H === S.height ? g : resizeNearest(g, S.width, S.height), S, rivals);
}
/** @param {any} img @param {Squint} S @param {number} rivals */
function framed(img, S, rivals) {
  const least = 0.3 * Math.max(S.hero?.loud ?? 0, S.rivals[0]?.loud ?? 0);
  S.rivals.slice(0, rivals).filter((v) => v.loud >= least).forEach((v, i) => {
    const [x, y, w, h] = v.box, t = String(i + 1);
    strokeRect(img, x, y, w, h, AMBER);
    fillRect(img, x, y, textWidth(t) + 3, FONT_H + 1, AMBER); drawText(img, x + 2, y + 1, t, [20, 20, 24, 255]);
  });
  for (const b of S.hero?.boxes ?? []) { const [x, y, w, h] = b.map(Math.round); strokeRect(img, x - 1, y - 1, w + 2, h + 2, PINK); }
  return img;
}
/** The frame beside its seven greys, each under its label. @param {Img} frame @param {Squint} S */
export function squintSheet(frame, S) {
  const pad = 6, bar = FONT_H + 4, out = createImage(2 * S.width + 3 * pad, S.height + bar + 2 * pad, [24, 24, 28, 255]);
  const cells = /** @type {[any, string][]} */ ([[framed({ width: frame.width, height: frame.height, data: new Uint8Array(frame.data) }, S, 0), S.hero ? `the hero (pink): ${S.hero.name}` : 'no hero named'], [squintPicture(S), `seven greys: ${S.hero ? `the hero ${S.verdict === 'draw' ? 'has equals' : S.verdict}` : 'what comes first'}${S.rivals.length ? ', amber 1 2 3 = its rivals' : ''}`]]);
  cells.forEach(([img, label], i) => { const x = pad + i * (S.width + pad); drawText(out, x, pad, label.slice(0, Math.floor(S.width / 6)), [230, 230, 230, 255]); blit(out, img, x, pad + bar); });
  return out;
}
