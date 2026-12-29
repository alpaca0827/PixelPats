// @ts-check
// threads/massed — a way of threads.js: FROM AN EDGE DOWN, SO CLOSE THAT THEY ARE ONE MASS: rows of px that slide sideways, more toward the free
// rim, in sections that sway and give way on their own. gain 0: rigid (ice, stone, paint that ran).
//
//   life.add(createThreads({ held: massed({ edge: [320, 120, 70], len: 12, cut: 'arcs' }), colors: MOSS }));
//
// massed({ ... })
//   edge     [x, y, w] · len 10 px, the deepest
//   cut      its rim: 'torn' lobes with slits (denser: fewer) · 'teeth' spikes `tooth` px wide, `between` px apart (1 to 3) · 'arcs' of `arc` 12 px
//   sections one per 28 px of width · rows how many bands of rows slide (each row by itself)
// Hands out at(u, out, i) of section i, depth (px of each column) and shear (px each band is off).

import { takes, wordOf } from '../core/options.js';
import { hash2, valueNoise } from '../core/rng.js';
import { Z } from '../gfx/depth.js';
import { periodOf, ampOf, instSeed, CLOOP } from '../live/core.js';
import { ARG, S, TAU, TOLD, clamp, follow, noLoads, over, passOf, stylesOf, sway, swaying, tone } from './shared.js';

const OPTIONS = takes('massed', 'edge len cut tooth between arc density rows sections');

/** From an edge down, as one mass (the header).
 * @param {{ edge: import('./shared.js').Edge, len?: number, cut?: 'torn' | 'teeth' | 'arcs', tooth?: number, between?: number, arc?: number, density?: number, rows?: number, sections?: number }} o */
export const massed = (o) => ({ ...o, make: mass });

/** @param {any} h @param {import('./shared.js').Common} q @returns {import('./shared.js').Way} */
function mass(h, q) {
  OPTIONS(h); noLoads('massed', q);
  const { UK, ramp, gain } = q, [ex, ey, ew = 40 * UK] = h.edge ?? [0, 0], x = Math.round(ex), y = Math.round(ey), w = Math.max(1, Math.round(ew)), len = Math.max(1, Math.min(120, Math.round(h.len ?? 10 * UK)));
  const seed = instSeed(x, y, q.seed), den = h.density ?? 1, reach = q.reach ?? 9 * UK, bands = Math.max(1, Math.min(len, Math.round(h.rows ?? len))), secs = Math.max(1, Math.round(h.sections ?? w / (28 * UK)));
  const depth = new Uint8Array(w), pass = passOf(q), ST = stylesOf(q, Z.PROP - 0.01)[pass], cut = wordOf('massed: cut', h.cut ?? 'torn', ['torn', 'teeth', 'arcs']);
  if (cut === 'teeth') {
    for (let c = 0, k = 0; c < w; k++) {
      const tw = h.tooth > 1 ? h.tooth - 1 + Math.floor(hash2(k, 1, seed) * 3) : 1, tl = len * (0.35 + 0.65 * hash2(k, 2, seed));
      for (let d = 0; d < tw && c + d < w; d++) depth[c + d] = Math.max(1, Math.round(tl * (1 - Math.abs(d - (tw - 1) / 2) / (tw / 2 + 0.5))));
      c += tw + (h.between ?? Math.floor((1 + hash2(k, 3, seed) * 3) / den));
    }
  } else for (let c = 0; c < w; c++) {
    depth[c] = cut === 'arcs' ? Math.round(len * (0.55 + 0.45 * Math.abs(Math.sin((Math.PI * c) / (h.arc ?? 12 * UK)))))
      : hash2(c >> 1, 4, seed) < 0.1 / den ? 0
        : Math.max(1, Math.round(len * (0.3 + 0.7 * valueNoise(c * 0.09 + 1.7, 2.2, seed)) * (0.55 + 0.45 * hash2(c >> 1, 3, seed))));
  }
  /** @type {number[]} */ const runs = [];                              // x0, x1, row, colour, shear slot
  for (let r = 0; r < len; r++) {
    for (let c = 0, c0 = -1, cur = -1, slot = 0; c <= w; c++) {
      const sl = Math.min(secs - 1, Math.floor((c * secs) / w)) * bands + Math.floor((r * bands) / len);
      const cc = c < w && depth[c] > r ? tone(ramp, 0.72 - 0.45 * (r / len) + (hash2(c >> 1, 6, seed) < 0.5 ? 0.12 : -0.12) - (depth[c] === r + 1 && r > 0 ? 0.2 : 0)) : -1;
      if (c0 >= 0 && (cc !== cur || sl !== slot)) { runs.push(c0, c - 1, r, cur, slot); c0 = -1; }
      if (cc >= 0 && c0 < 0) { c0 = c; cur = cc; slot = sl; }
    }
  }
  const nr = runs.length / 5, buf = new Float32Array(Math.max(1, nr) * S), shear = new Int8Array(secs * bands), G = swaying(secs, secs * bands), { ax, near, nv } = G;
  for (let i = 0; i < nr; i++) { buf[i * S + 1] = buf[i * S + 3] = y + runs[i * 5 + 2] + 0.5; buf[i * S + 4] = 1; buf[i * S + 5] = runs[i * 5 + 3]; }
  for (let s = 0; s < secs; s++) {
    G.amp[s] = ampOf(len, gain, seed + s); G.wv[s] = TAU / periodOf(len, seed + s); G.ph[s] = hash2(s, 8, seed) * TAU; ax[s] = x + ((s + 0.5) * w) / secs;
    G.from[s] = s * bands; G.len[s] = bands;
    for (let b = 0; b < bands; b++) { const f = Math.fround(Math.pow((b + 1) / bands, 1.25)); G.kf[s * bands + b] = f; G.lag[s * bands + b] = 0.3 * f; }
  }
  const lay = () => { for (let i = 0; i < nr; i++) { const sh = shear[runs[i * 5 + 4]]; buf[i * S] = x + runs[i * 5] + sh + 0.5; buf[i * S + 2] = x + runs[i * 5 + 1] + sh + 0.5; } };
  lay();
  const bounds = new Float32Array([x - reach, y - 1, w + reach * 2, len + 2]);
  return {
    kind: 'massed', bounds, count: nr, origin: x, originY: y, still: !(gain > 0),
    out: { depth, shear, at(/** @type {number} */ u, /** @type {any} */ out, i = 0) { const b = clamp(Math.round(u * (bands - 1)), 0, bands - 1); out[0] = ax[i] + shear[i * bands + b]; out[1] = y + u * len; } },
    step(dt, ctx) {
      const dist = ctx.dist, any = dist.n > 0 && over(dist, bounds, reach) === 1;
      if (ctx.v[CLOOP] > 0) near.fill(0);
      else for (let s = 0; s < secs; s++) {
        const push = any ? dist.push(ax[s], y + len * 0.6, reach + w / secs / 2) * 0.5 : 0;
        if (push !== 0) TOLD[0] = 1;
        ARG[0] = clamp(push, -reach, reach);
        follow(near, nv, s, 60, 7, dt);
      }
      sway(G, ctx, y, q.wind);
      for (let i = 0; i < shear.length; i++) { const sh = Math.round(G.off[i]); TOLD[1] += Math.abs(sh - shear[i]); shear[i] = sh; }
      lay();
    },
    draw(b, ps) { if (ps !== pass || !nr) return; b.style(ST); if (q.own) q.own(b, 0, secs, ps); else b.lines(buf, nr); },
    rest() { near.fill(0); nv.fill(0); shear.fill(0); lay(); },
  };
}
