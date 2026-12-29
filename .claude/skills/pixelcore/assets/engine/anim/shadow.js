// @ts-check
// Shadows of whatever stands: its outline laid on the ground from its soles on, a figure's shadow thrown on the wall behind it by a near
// point light, a soft spot under the feet. All are translucent dark r.fx shapes depth-tested against the scene, so they fall only on what
// lies behind the figure (the floor, the wall) and never over the figure or a nearer prop.
// Use them with figures drawn at occ 0 (the default): an occ 255 figure next to a point light throws a hard, fully
// black cone over half the room.
//
// THE BODY KITS DO IT BY THEMSELVES (createBody, createVehicle: `shadow: true`): bodyShadow lays the outline of this
// frame away from the scene's key (env.sun; without a key it lies under the body), touching the soles, on the surface underfoot and on nothing
// else. `shadow: { lamp: { x, y } }` a room lit by a lamp or a fire · { flat, skew, alpha, color } your own fall · 'spot' the soft spot · 'full'
// that spot whole, for a floor seen from above · false. For what is no kit:
//   const cart = shadowShape(w, h, (x, y) => art.aux[(y * w + x) * 4] > 0);              // once: any outline
//   bodyShadow(r, cart, x, y, z, true, w);                                               // per frame; shadowFall(env) → [flat, skew, alpha]
// The others are for a hand of your own:
//
//   contactShadow(r.fx, x, floorY, w, Z.HERO + 0.004);          // under the feet; lift > 0 while it jumps or flies
//   wallShadow(r.fx, fig, x, y, lamp.x, lamp.y, Z.WALL - 0.004); // the figure's silhouette projected from the lamp
//   floorShadow(r.fx, x, floorY, w, H, fire.x, fire.y, Z.HERO + 0.004); // cast along the floor, away from a low light
//   groundShadow(r.fx, fig, x, floorY, Z.HERO + 0.004, 0.2, 0.7); // its own outline, laid down: a floor seen from a little above
//
// contactShadow: `steps` nested ellipses (default 3), each a third of `alpha`, so the core is darkest and the rim is
// a stepped falloff that reads as soft at pixel scale. It shrinks and fades with the lift (height above the ground).
// Only the LOWER half is drawn, from the ground row down: the shadow stays on the floor and never climbs the wall or
// the background that starts above the ground row. `full: true` draws the whole ellipse centred on the ground row:
// for a floor seen from above, with floor behind the feet as well as in front of them.
// wallShadow: every silhouette rect of the figure's display list is projected from the light: a point P lands at
// L + (P − L)·(1 + depth), where depth = (wall distance behind the figure) / (light distance in front of it). A second,
// larger layer at half strength is the penumbra.
//
// floorShadow: the shadow a figure of height H throws along a side-view floor from a point light: its head's shadow
// lands at x + (x − lx)·H / (hL − H) (hL = the light's height above the floor), so a light overhead gives a short
// shadow under the feet and a low one (a fire, a lamp on the ground) a long one pointing away; capped at `maxLen` × H.
// A tapered band at `alpha` (darker near the feet) over a contact core.
//
// groundShadow: the outline the figure has in this frame, each row of it `flat` px down the picture and `skew` px sideways per
// px of its height, so it lifts an arm and swings a tool with the figure. For ground of some depth: a yard, a beach, flagstones,
// a field; one light far off (the sun, the moon) gives all figures the same two numbers.
//
// ON A DARK FLOOR: all of these are translucent black mixed before the palette snap, which gives a px back its old colour when the
// next darker one of the palette is not near enough: under about 0.35 nothing shows, and a little over it a band breaks up into
// dashes. So `alpha` is what the px get, wall and floor shadows hold it over the near half of `reach` and fade over the far half,
// and the default of floorShadow (0.6) lies whole on dark, middle and light floors.
//
// Deterministic, allocation-free per frame (the fx style objects are hoisted and mutated).

import { unitOf } from '../core/scale.js';
import { often, takes } from '../core/options.js';
import { lightFall } from '../gfx/lightenv.js';
import { PLAY_Z_MAX } from '../gfx/depth.js';

const FX_SHADOW = { blend: /** @type {const} */ ('alpha'), lit: false, gain: 1, z: 0 };
/** how much of a shadow is left `d` px from its light: all of it to half of `reach`, then less, none at `reach` @param {number} d @param {number} reach */
const held = (d, reach) => Math.min(1, 2 * (1 - d / reach));

/** one row of a laid shadow: which px of it are dark; grown when a wider one comes */
let ROW = new Uint8Array(512);

/**
 * A soft contact shadow under a figure.
 * @param {{ style: (s: any) => any, ellipse: (x: number, y: number, rx: number, ry: number, c: number, a?: number) => any,
 *   rect?: (x: number, y: number, w: number, h: number, c: number, a?: number) => any }} fx  r.fx (a stand-in without
 *   `rect` gets the whole ellipse)
 * @param {number} x       centre between the feet (world px)
 * @param {number} y       the ground row it stands on (world px): the shadow's top row
 * @param {number} w       shadow width px (≈ 0.8–1.1 × the figure's footprint; a biped ≈ 0.5 H, a quadruped ≈ its body length)
 * @param {number} z       depth: just BEHIND the figure (its z + 0.004), so it hides under the figure's own pixels
 * @param {number} [lift]  height of the feet above the ground, px (jumping, flying): smaller and fainter (default 0)
 * @param {number} [alpha] darkness of the core 0..1 (default 0.5)
 * @param {number} [steps] nested ellipses (default 3)
 * @param {number} [color] default 0x000000 (a dark cool tone reads warmer light around it)
 * @param {boolean} [full] the whole ellipse, centred on the ground row (default false: the lower half, on the floor)
 * @param {((u: number) => number) | null} [rise] ground that is not level: px it lies over row y, u px right of x (whole px). The
 *   shadow then runs along it: a slope, a stair, a roof
 * @returns {number} ellipses drawn
 */
export function contactShadow(fx, x, y, w, z, lift = 0, alpha = 0.5, steps = 3, color = 0x000000, full = false, rise = null) {
  const k = Math.max(0, 1 - lift / Math.max(8, w * 1.5));        // fades out by a lift of 1.5 × its width
  if (k <= 0.02 || w < 1) return 0;
  FX_SHADOW.z = z;
  fx.style(FX_SHADOW);
  const rx = w * 0.5 * (0.6 + 0.4 * k), ry = Math.max(1, rx * 0.22), cy = Math.floor(y) + 0.5;
  const n = Math.max(1, steps | 0), a = (alpha * k) / n, gx = Math.floor(x), gy = Math.floor(y);
  for (let i = 0; i < n; i++) {
    const f = 1 - (0.75 * i) / n, ex = Math.max(0.6, rx * f), ey = Math.max(0.6, ry * (1 - (0.5 * i) / n));
    if (rise && fx.rect) {
      // column by column, those alike in one piece: so many px of the ellipse under the ground line there
      const W = Math.floor(ex);
      for (let u = -W; u <= W;) {
        const up = rise(u), n0 = Math.floor(ey * Math.sqrt(1 - (u / ex) * (u / ex)) + 0.5); let e = u + 1;
        while (e <= W && rise(e) === up && Math.floor(ey * Math.sqrt(1 - (e / ex) * (e / ex)) + 0.5) === n0) e++;
        if (n0 > 0) fx.rect(gx + u, gy - up - (full ? n0 : 0), e - u, full ? 2 * n0 : n0, color, a);
        u = e;
      }
      continue;
    }
    if (full || !fx.rect) { fx.ellipse(gx + 0.5, cy, ex, ey, color, a); continue; }
    // the lower half as rows, the widest on the ground row: row j covers the ellipse at j + 0.5 below its centre line
    for (let j = 0; j < ey; j++) {
      const q = (j + 0.5) / ey;
      if (q >= 1) break;
      const hw = Math.floor(ex * Math.sqrt(1 - q * q));
      fx.rect(gx - hw, gy + j, 2 * hw + 1, 1, color, a);
    }
  }
  return n;
}

/**
 * The figure's shadow thrown on the wall behind it by a point light in front of it: its silhouette projected from the
 * light, translucent, with a penumbra. Call after fig.finish(), with the root the figure is drawn at.
 * @param {{ style: (s: any) => any, rect: (x: number, y: number, w: number, h: number, c: number, a?: number) => any }} fx  r.fx
 * @param {import('./figure.js').Figure} fig
 * @param {number} x @param {number} y     the figure's drawn root
 * @param {number} lx @param {number} ly   the light (world px)
 * @param {number} z                       depth just IN FRONT of the receiving wall (Z.WALL − 0.004): hidden behind
 *                                         everything nearer (the figure, props, the floor)
 * @param {number} [depth]  wall distance behind the figure / light distance in front of it (default 0.6: the shadow is
 *                          1.6× the figure, pushed away from the light)
 * @param {number} [alpha]  darkness of the core (default 0.55; below ~0.35 the palette snap can swallow it)
 * @param {number} [reach]  px from the light where the shadow is gone, held to half of that (default 160 as at a 360 px short
 *                          side: it scales with the frame, core/scale.js; a number you pass is px of your frame)
 * @param {number} [color]  default 0x000000
 * @returns {number} rects drawn
 */
export function wallShadow(fx, fig, x, y, lx, ly, z, depth = 0.6, alpha = 0.55, reach = 160 * unitOf(), color = 0x000000) {
  const L = fig.G.list, n = L.nSil || L.n;
  if (!n) return 0;
  const cx = x + fig.G.bb[0] - fig.G.ox + (fig.G.bb[2] - fig.G.bb[0]) / 2, cy = y + fig.G.bb[1] - fig.G.oy + (fig.G.bb[3] - fig.G.bb[1]) / 2;
  const k = held(Math.hypot(cx - lx, cy - ly), reach);
  if (k <= 0.02) return 0;
  FX_SHADOW.z = z;
  fx.style(FX_SHADOW);
  let drawn = 0;
  for (let layer = 0; layer < 2; layer++) {
    const s = 1 + depth * (layer ? 1.25 : 1), a = alpha * k * (layer ? 0.5 : 1);
    for (let i = 0; i < n; i++) {
      const X0 = x + L.rx[i], Y0 = y + L.ry[i], X1 = X0 + L.rw[i], Y1 = Y0 + L.rh[i];
      const a0 = Math.floor(lx + (X0 - lx) * s), a1 = Math.floor(lx + (X1 - lx) * s);
      const b0 = Math.floor(ly + (Y0 - ly) * s), b1 = Math.floor(ly + (Y1 - ly) * s);
      if (a1 > a0 && b1 > b0) { fx.rect(a0, b0, a1 - a0, b1 - b0, color, a); drawn++; }
    }
  }
  return drawn;
}

/**
 * A figure's shadow cast ALONG a side-view floor by a point light (a fire or a low lamp: long, pointing away; a light
 * overhead: short, under the feet). Translucent, depth-tested like contactShadow; call after the figure is drawn.
 * @param {{ style: (s: any) => any, ellipse: (x: number, y: number, rx: number, ry: number, c: number, a?: number) => any,
 *   band: (x0: number, y0: number, x1: number, y1: number, w0: number, w1: number, c: number, a?: number) => any }} fx  r.fx
 * @param {number} x       centre between the feet (world px)
 * @param {number} y       the ground row it stands on
 * @param {number} w       footprint width px (≈ 0.5 H for a biped)
 * @param {number} H       the figure's height px
 * @param {number} lx @param {number} ly   the light (world px)
 * @param {number} z       just behind the figure (its z + 0.004); on a thin floor strip set fx.style({ on }) first (scenes.md §8.25)
 * @param {number} [alpha]  darkness of the cast (default 0.6, a little more near the feet; under 0.5 it breaks up into dashes where the
 *                          palette has no near darker colour, below ~0.35 nothing shows)
 * @param {number} [reach]  px from the light where it is gone, held to half of that (default 200 as at a 360 px short side, scaled)
 * @param {number} [maxLen] the longest shadow, × H (default 3)
 * @param {number} [color]  default 0x000000
 * @returns {number} length px of the cast part (0: only the contact core, or out of reach)
 */
export function floorShadow(fx, x, y, w, H, lx, ly, z, alpha = 0.6, reach = 200 * unitOf(), maxLen = 3, color = 0x000000) {
  const k = held(Math.hypot(x - lx, y - H * 0.5 - ly), reach);
  if (k <= 0.02 || w < 1) return 0;
  const a = alpha * k, hL = y - ly, dx = x - lx, cap = maxLen * H;
  let len = hL > H * 1.02 ? Math.abs(dx) * H / (hL - H) : cap;
  if (len > cap) len = cap;
  if (Math.abs(dx) < 0.5) len = 0;
  FX_SHADOW.z = z;
  fx.style(FX_SHADOW);
  const ry = Math.max(1, w * 0.11), gx = Math.floor(x) + 0.5, gy = Math.floor(y) + 0.5;
  fx.ellipse(gx, gy, Math.max(0.6, w * 0.45), ry, color, len < 1 ? a : a * 0.5);  // contact core under the feet
  if (len < 1) return 0;
  const s = dx > 0 ? 1 : -1, tip = gx + s * len;
  fx.band(gx, gy, tip, gy, ry * 2.4, ry * 1.4, color, a);                          // the whole cast
  fx.band(gx, gy, gx + s * len * 0.55, gy, ry * 2.2, ry * 1.8, color, a * 0.4);    // darker near the feet
  return Math.round(len);
}

/**
 * A figure's own outline laid on the ground from its feet on, one tone, no px of it painted twice. Call after fig.finish(), with the root the
 * figure is drawn at. In the air: at the place on the ground under it, moved on by flat and skew × its height above the ground.
 * @param {{ style: (s: any) => any, rect: (x: number, y: number, w: number, h: number, c: number, a?: number) => any }} fx  r.fx
 * @param {import('./figure.js').Figure} fig  a rig's is R.fig
 * @param {number} x @param {number} y     the figure's drawn root: the shadow's first row is y
 * @param {number} z       just behind the figure (its z + 0.004); on a thin floor strip set fx.style({ on }) first (scenes.md §8.25)
 * @param {number} [flat]  px down the picture per px of height (default 0.2): 0.1–0.2 at noon or on a floor seen nearly from the side, 0.5 in the
 *                         evening on ground seen from higher up; under 0 the light is in front and the shadow goes up the picture, away from us
 * @param {number} [skew]  px sideways per px of height, + to the right (default 0): away from the light. For a lamp (x − lamp.x) / (y − lamp.y)
 * @param {number} [alpha] darkness (default 0.55; below ~0.35 the palette snap can swallow it)
 * @param {number} [color] default 0x000000
 * @param {number} [lift]  px the root itself is over the ground (0): then y is the ground row, and the whole outline lies that much farther out
 * @param {((u: number) => number) | null} [rise] ground that is not level: px it lies over row y, u px right of x (whole px)
 * @param {number} [sole]  rows under what stands on the ground that are dark too, so that a slanted shadow touches the feet (0)
 * @param {number} [first] the first row of it that is drawn (0; 1 where the figure's own soles would show it)
 * @returns {number} rects drawn
 */
export function groundShadow(fx, fig, x, y, z, flat = 0.2, skew = 0, alpha = 0.55, color = 0x000000, lift = 0, rise = null, sole = 0, first = 0) {
  const G = fig.G, P = G.part, W = G.w, bb = G.bb, f = Math.abs(flat), tall = G.oy - bb[1] + 1, wide = bb[2] - bb[0] + 1;
  if (wide < 1 || tall < 1 || f < 0.01) return 0;
  FX_SHADOW.z = z;
  fx.style(FX_SHADOW);
  const from = Math.floor(lift * f), rows = Math.max(Math.ceil((tall + lift) * f), sole + 1), gx = Math.floor(x) - G.ox + bb[0], gy = Math.floor(y) - (flat < 0 ? 1 : 0), way = flat < 0 ? -1 : 1;
  const most = wide + Math.ceil(Math.abs(skew) * (1 / f + 2)) + 2 + (sole ? Math.ceil(Math.abs(skew) * (sole + 1) / f) : 0);
  if (ROW.length < most) ROW = new Uint8Array(most * 2);
  let drawn = 0;
  for (let k = lift > 0 ? Math.max(first, from) : first; k < rows; k++) {
    // the heights that fall on this row of the ground, all of them: a leaning shadow stays whole where a limb is thin
    const h0 = Math.floor(k / f), h1 = Math.min(tall + lift, Math.max(h0 + 1, Math.ceil((k + 1) / f))) - 1, stands = k <= sole && sole > 0 && lift < 2;
    const s0 = Math.round(skew * (h0 + 0.5)), s1 = Math.round(skew * (h1 + 0.5)), low = Math.min(s0, s1, stands ? 0 : s0), n = wide + Math.max(s0, s1, stands ? 0 : s0) - low;
    ROW.fill(0, 0, n + 1);
    for (let h = h0; h <= h1; h++) {
      const j = G.oy - h + lift, d = Math.round(skew * (h + 0.5)) - low;
      if (j > bb[3] || j < bb[1]) continue;
      for (let i = 0, c = j * W + bb[0]; i < wide; i++, c++) if (P[c]) ROW[i + d] = 1;
    }
    if (stands) for (let j = G.oy + lift - 1; j <= Math.min(bb[3], G.oy + lift); j++) if (j >= bb[1]) for (let i = 0, c = j * W + bb[0]; i < wide; i++, c++) if (P[c]) ROW[i - low] = 1;
    for (let i = 0; i < n; i++) {
      if (!ROW[i]) continue;
      const up = rise === null ? 0 : rise(gx + low + i - Math.floor(x));
      let e = i;
      while (ROW[e + 1] && (rise === null || rise(gx + low + e + 1 - Math.floor(x)) === up)) e++;
      fx.rect(gx + low + i, gy + way * k - up, e - i + 1, 1, color, alpha);
      drawn++; i = e;
    }
  }
  return drawn;
}

/**
 * The outline of a thing that is no figure (a cart, a barrel, a bench, a parked aircraft), for groundShadow and bodyShadow.
 * @param {number} w @param {number} h px of it @param {(x: number, y: number) => any} solid is there a px of it? (0, 0 = its upper left)
 * @param {number} [ox] the column of its root (the middle) @param {number} [oy] the row that stands on the ground (the lowest)
 * @returns {any} what these take in a figure's place
 */
export function shadowShape(w, h, solid, ox = w >> 1, oy = h - 1) {
  const part = new Uint8Array(w * h), bb = [w, h, -1, -1];
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (solid(x, y)) { part[i] = 1; bb[0] = Math.min(bb[0], x); bb[1] = Math.min(bb[1], y); bb[2] = Math.max(bb[2], x); bb[3] = Math.max(bb[3], y); }
  return { G: { part, w, ox, oy, bb } };
}

/** the shadow of a body by the scene's light, as a row of its own (`shadow` of a body kit): what is left out comes from the light
 * @typedef {{ flat?: number, skew?: number, alpha?: number, color?: number, lamp?: { x: number, y: number } | null, on?: ArrayLike<number> | null }} BodyShade */
/** how a key's light falls on the ground, per px of height: px down the picture, px sideways, how dark */
const FALL = new Float64Array(3);
/** the px of a slope it climbs at most, and the longest shadow, × the height of what throws it */
const LONGEST = 1.5;
const lum = (/** @type {any} */ c, /** @type {number} */ d) => (c && c.length > 2 ? 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] : d);

/**
 * THE WAY SHADOWS FALL IN A SCENE, from its env: away from the key, longer the lower it stands; where no key is strong enough to throw one, the light
 * comes from all over above and the outline lies right under the body. For whatever stands on the ground and is no figure too.
 * @param {any} env r.environment @param {number} [x] @param {number} [y] the place, for a sun with a place of its own (sun.at)
 * @returns {Float64Array} [flat, skew, alpha] of groundShadow; the same array every time
 */
export function shadowFall(env, x = 0, y = 0) {
  const sun = env?.sun, at = sun?.at, dx = at ? x - (at.x ?? at[0]) : sun?.dir?.[0] ?? 0.35, dy = at ? y - (at.y ?? at[1]) : sun?.dir?.[1] ?? 0.94;
  const key = sun ? (sun.intensity ?? 1) * lum(sun.color, 1) * Math.max(0, dy / (Math.hypot(dx, dy) || 1)) : 0, fill = Math.max(0.02, lum(env?.ambient?.near, 0.3));
  const k = Math.min(1, Math.max(0, (key / (key + fill) - 0.12) / 0.2)), has = k * k * (3 - 2 * k);
  lightFall(sun, FALL, x, y);
  FALL[0] = 0.16 + has * (FALL[0] - 0.16); FALL[1] *= has; FALL[2] = 0.5 + 0.08 * has;
  return FALL;
}

const SHADE_OPTIONS = often(takes('shadow', 'flat skew alpha color lamp on'));

/**
 * THE SHADOW OF A BODY, touching its feet, in its own shape: what every body kit draws by itself (`shadow: true`). It falls as the scene's key
 * says (shadowFall), on the ground under its feet and on nothing else: not on the wall under a thin ledge, on no layer behind. Call after fig.finish().
 *   shadow: true (default) | false | 'spot' an even ellipse under the feet (contactShadow) | 'full' that ellipse whole, for a floor seen from above
 *         | { flat, skew, alpha, color, lamp: { x, y }, on: [z0, z1] }: your own numbers over the scene's; lamp: it falls away from there
 * @param {any} r renderer @param {import('./figure.js').Figure} fig @param {number} x @param {number} y the ground row under its root @param {number} z just behind the figure
 * @param {boolean | string | BodyShade | undefined} how the kit's `shadow` @param {number} w px of its footprint, for the ellipse
 * @param {number} [lift] px its root is over the ground (a jump) @param {((u: number) => number) | null} [rise] ground that is not level
 * @returns {number} shapes drawn
 */
export function bodyShadow(r, fig, x, y, z, how, w, lift = 0, rise = null) {
  SHADE_OPTIONS(how);
  const fx = r.fx;
  if (how === false || !fx) return 0;
  if (how === 'spot' || how === 'full' || !fx.rect || !fig.G || !fig.G.part) return contactShadow(fx, x, y, w, z, lift, 0.5, 3, 0x000000, how === 'full', rise);
  const o = /** @type {BodyShade} */ (how && typeof how === 'object' ? how : NOTHING), F = shadowFall(r.environment ?? fx.env, x, y), lamp = o.lamp;
  let skew = o.skew ?? F[1], alpha = o.alpha ?? F[2];
  if (lamp && o.skew === undefined) { const up = y - lamp.y; skew = up > 1 ? Math.max(-LONGEST, Math.min(LONGEST, (x - lamp.x) / up)) : Math.sign(x - lamp.x) * LONGEST; }
  // the higher over the ground, the paler: gone at twice its own height
  if (lift > 0) alpha *= Math.max(0, 1 - lift / (2 * Math.max(8, fig.G.oy - fig.G.bb[1])));
  if (alpha < 0.05) return 0;
  // the surface it stands on takes it, that depth and no other (a scene may name its receivers: fx.style({ on }) or `on`)
  const band = fx._on === 0 || fx._on === undefined, zb = band && !o.on && fx.groundAt ? underfoot(fx, x, y, w, rise) : 0;
  let zs = z, first = 0;
  if (zb > 0) {
    SOIL[0] = (zb - 9) / 255; SOIL[1] = (zb + 9) / 255;
    if (zb / 255 < z) { zs = (zb - 8) / 255; first = 1; }        // ground nearer than what stands on it: a mark on its face, from the first row under the soles
  }
  if (band) { BAND.on = o.on ?? (zb > 0 ? SOIL : PLAY); fx.style(BAND); }
  const n = groundShadow(fx, fig, x, y, zs, o.flat ?? F[0], skew, alpha, o.color ?? 0x000000, Math.round(lift), rise, 1, first);
  if (band) { BAND.on = null; fx.style(BAND); }
  return n;
}
const NOTHING = Object.freeze({}), PLAY = [0, PLAY_Z_MAX], SOIL = new Float64Array(2), BAND = { on: /** @type {any} */ (null) }, SEEN = new Float64Array(5);
/** the depth byte of the ground under a foot w px wide: the middle one of five places, so that neither a tuft of grass nor the end of a ledge is it (0: no baked ground there)
 * @param {any} fx @param {number} x @param {number} y @param {number} w @param {((u: number) => number) | null} rise */
function underfoot(fx, x, y, w, rise) {
  let n = 0;
  for (let k = -2; k <= 2; k++) {
    const u = Math.round((k * w) / 6), v = fx.groundAt(x + u, y + 1 - (rise ? rise(u) : 0));
    if (!v) continue;
    let i = n++; while (i > 0 && SEEN[i - 1] > v) { SEEN[i] = SEEN[i - 1]; i--; }
    SEEN[i] = v;
  }
  return n ? SEEN[(n - 1) >> 1] : 0;
}
