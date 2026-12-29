// @ts-check
// threads/hanging — a way of threads.js: FROM AN EDGE DOWN, some of them back up to it as loops. The swing grows toward the free end, which
// comes .45 s late.
//
//   life.add(createThreads({ held: hanging({ edge: [300, 96, 90], len: 34, marks: 0.5 }), colors: IVY }));       // w 0: one thread
//
// hanging({ ... })
//   edge    [x, y, w], about 18 threads per 100 px (times density) · len 32 px, each up to `vary` .3 of it shorter
//   nodes 5, more past 28 px · th 1 px · curl 1: how crooked
//   loops   how many come back up to a second place on the edge, or one per loopsPer px of width (none)
//   marks   0: the share of the nodes that carry a mark: three px beside the thread, or with markSize 1 or 2 a dot of so many px on it
//   foot, footColor, head, headW, headColor   as for standing; a loop has a foot at both ends and no head
// Hands out at(u, out, i) and xs, ys: all nodes, thread after thread.

import { takes } from '../core/options.js';
import { hash2 } from '../core/rng.js';
import { Z } from '../gfx/depth.js';
import { periodOf, ampOf, instSeed, CLOOP } from '../live/core.js';
import { ARG, TAU, TOLD, clamp, follow, headRows, noLoads, over, passOf, stylesOf, sway, swaying, tone } from './shared.js';

const OPTIONS = takes('hanging', 'edge len vary density nodes loops loopsPer curl th marks markSize foot footColor head headW headColor');
const LOOP_NODES = 9;

/** From an edge down (the header).
 * @param {{ edge: import('./shared.js').Edge, len?: number, vary?: number, density?: number, nodes?: number, loops?: number, loopsPer?: number, curl?: number, th?: number, marks?: number,
 *   markSize?: number, foot?: number, footColor?: number, head?: number, headW?: number | ArrayLike<number>, headColor?: number }} o */
export const hanging = (o) => ({ ...o, make: hang });

/** @param {any} h @param {import('./shared.js').Common} q @returns {import('./shared.js').Way} */
function hang(h, q) {
  OPTIONS(h); noLoads('hanging', q);
  const { UK, ramp, gain } = q, [ex, ey, ew = 0] = h.edge ?? [0, 0], x = Math.round(ex), y = Math.round(ey), w = Math.max(0, ew), len = Math.max(4, h.len ?? 32 * UK);
  const seed = instSeed(x, y, q.seed), reach = q.reach ?? 9 * UK, ns = w > 0 ? Math.max(1, Math.round(w * 0.18 * (h.density ?? 1))) : 1;
  const nl = w > 14 ? Math.min(8, Math.round(h.loops ?? (h.loopsPer ? w / h.loopsPer : 0))) : 0, tot = nl + ns;
  const nodes = Math.max(3, Math.round(h.nodes ?? Math.min(12, Math.max(5, len / 7 + 1))));
  const marks = h.marks ?? 0, dot = h.markSize ?? 0, th = h.th ?? 1, front = w > 0 ? q.front ?? 0.2 : passOf(q), thin = Math.max(1, Math.round(th));
  const wide = headRows(h, UK, thin), hw = wide.length ? wide : new Array(Math.max(0, Math.round(h.head ?? 0))).fill(thin), nh = hw.length;
  const foot = clamp(h.foot ?? 0, 0, 1), cFoot = h.footColor ?? tone(ramp, 0), cHead = h.headColor ?? tone(ramp, 1), ST = stylesOf(q, Z.PROP - 0.01), cA = tone(ramp, 0.7), cB = tone(ramp, 1);
  const G = swaying(tot, nl * LOOP_NODES + ns * nodes), { from, len: cnt, ax, near, nv } = G, all = G.kf.length;
  const xs = new Float32Array(all), ys = new Float32Array(all), bx = new Float32Array(all), leaf = new Int8Array(all), col = new Int32Array(tot), ln = new Float32Array(tot);
  let nBack = nl, at = 0, maxLen = 0;
  for (let k = 0; k < nl; k++, at += LOOP_NODES) {                     // loops: pass 0, before the others
    const x0 = x + 2 + hash2(k, 21, seed) * Math.max(1, w - 16), lw = Math.min(x + w - x0 - 1, 7 + Math.floor(hash2(k, 22, seed) * 10)), d = Math.max(4, len * (0.25 + 0.3 * hash2(k, 23, seed)));
    from[k] = at; cnt[k] = LOOP_NODES; col[k] = tone(ramp, 0.2); ax[k] = x0 + lw / 2; ln[k] = d; maxLen = Math.max(maxLen, d);
    G.amp[k] = Math.min(2, ampOf(d, gain, seed + k)); G.wv[k] = TAU / periodOf(d * 1.4, seed + 77 + k); G.ph[k] = hash2(k, 24, seed) * TAU;
    for (let j = 0; j < LOOP_NODES; j++) {
      const u = j / (LOOP_NODES - 1), b = 4 * u * (1 - u);
      ys[at + j] = Math.round(y + d * Math.pow(b, 0.8)) + 0.5; bx[at + j] = x0 + lw * u; G.kf[at + j] = b; G.lag[at + j] = 0.2;
    }
  }
  for (let i = 0; i < ns; i++) if (hash2(i, 9, seed) >= front) nBack++;
  for (let i = 0, b = nl, f = nBack; i < ns; i++, at += nodes) {     // those behind, then those in front
    const s = hash2(i, 9, seed) >= front ? b++ : f++, l = Math.max(4, Math.round(len * (1 - (h.vary ?? 0.3) * hash2(i, 2, seed)))), curl = (hash2(i, 11, seed) - 0.5) * 3 * (h.curl ?? 1);
    from[s] = at; cnt[s] = nodes; col[s] = tone(ramp, 0.1 + 0.3 * hash2(i, 12, seed)); ln[s] = l; maxLen = Math.max(maxLen, l);
    ax[s] = w > 0 ? x + ((i + 0.2 + 0.6 * hash2(i, 1, seed)) * w) / ns : x;
    G.amp[s] = ampOf(l, gain, seed + i); G.wv[s] = TAU / periodOf(l, seed + i); G.ph[s] = hash2(i, 15, seed) * TAU;
    for (let j = 0; j < nodes; j++) {
      const u = j / (nodes - 1);
      ys[at + j] = Math.round(y + u * Math.max(2, l - nh)) + 0.5; bx[at + j] = ax[s] + Math.sin(u * 3.1) * curl * u; G.kf[at + j] = Math.pow(u, 1.25);
      G.lag[at + j] = 0.45 * u; leaf[at + j] = j > 0 && hash2(i * 31 + j, 5, seed) < marks ? ((j + i) & 1 ? 1 : -1) : 0;
    }
  }
  /** every node where it is now @param {import('../live/core.js').LiveCtx | null} ctx */
  const pose = (ctx) => {
    sway(G, ctx, y, q.wind);
    for (let i = 0; i < tot; i++) {
      const o0 = from[i], e = o0 + cnt[i], was = xs[e - 1];
      for (let j = o0; j < e; j++) xs[j] = Math.floor(bx[j] + G.off[j]) + 0.5;
      TOLD[1] += Math.abs(xs[e - 1] - was);
    }
  };
  pose(null);
  const pad = nh ? Math.max(...hw) >> 1 : 0, bounds = new Float32Array([x - reach - 4 - pad, y - 2, w + (reach + pad) * 2 + 8, maxLen + 6]);
  return {
    kind: 'hanging', bounds, count: tot, origin: x, originY: y,
    out: {
      xs, ys,
      at(/** @type {number} */ u, /** @type {any} */ out, i = 0) {
        const f = clamp(u, 0, 1) * (cnt[i] - 1), j = Math.min(cnt[i] - 2, Math.floor(f)), k = from[i] + j, r = f - j;
        out[0] = xs[k] + (xs[k + 1] - xs[k]) * r; out[1] = ys[k] + (ys[k + 1] - ys[k]) * r;
      },
    },
    step(dt, ctx) {
      const dist = ctx.dist, any = dist.n > 0 && over(dist, bounds, 0) === 1;
      if (!(ctx.v[CLOOP] > 0)) for (let i = 0; i < tot; i++) {
        ARG[0] = 0;
        if (any) {                                                // the stronger of two heights: a long thread is brushed low
          const a = dist.push(ax[i], y + ln[i] * 0.4, reach), b = dist.push(ax[i], y + ln[i] * 0.85, reach);
          ARG[0] = (Math.abs(a) > Math.abs(b) ? a : b) * 0.8;
          if (ARG[0] !== 0) TOLD[0] = 1;
        }
        follow(near, nv, i, 60, 7, dt);
      }
      pose(ctx);
    },
    draw(b, pass) {
      const i0 = pass ? nBack : 0, i1 = pass ? tot : nBack;
      if (i0 === i1) return;
      b.style(ST[pass]);
      if (q.own) { q.own(b, i0, i1, pass); return; }
      for (let i = i0; i < i1; i++) {
        const o0 = from[i], m = cnt[i] - 1, f = Math.round(foot * m * (i < nl ? 0.5 : 1)), e = i < nl ? m - f : m;   // nodes f and e: where the tone of a foot ends
        if (f > 0) { b.polyline(xs, ys, f + 1, th, cFoot, o0); if (e < m) b.polyline(xs, ys, m - e + 1, th, cFoot, o0 + e); }
        if (e > f) b.polyline(xs, ys, e - f + 1, th, col[i], o0 + f);
      }
      for (let i = Math.max(i0, nl); i < i1 && marks > 0; i++) {
        const o0 = from[i], m = cnt[i];
        for (let j = 1; j < m; j++) {
          const sd = leaf[o0 + j];
          if (!sd) continue;
          const X = Math.floor(xs[o0 + j]), Y = Math.floor(ys[o0 + j]), c = (i + (j >> 1)) & 1 ? cB : cA;
          if (dot) b.rect(X - (dot >> 1), Y, dot, dot, c);
          else { b.rect(sd > 0 ? X + 1 : X - 2, Y - 1, 2, 1, c); b.rect(sd > 0 ? X + 1 : X - 1, Y, 1, 1, c); }
        }
        if (!dot && !nh) b.rect(Math.floor(xs[o0 + m - 1]), Math.floor(ys[o0 + m - 1]), 1, 2, cA);
      }
      for (let i = Math.max(i0, nl); i < i1 && nh; i++) {           // the head goes on from the last node, the way the thread hangs there
        const e = from[i] + cnt[i] - 1, dy = ys[e] - ys[e - 1], sl = dy > 0 ? (xs[e] - xs[e - 1]) / dy : 0, Y = Math.floor(ys[e]);
        for (let r = 0; r < nh; r++) { const hr = hw[nh - 1 - r]; b.rect(Math.floor(xs[e] + sl * (r + 1)) - (hr >> 1), Y + 1 + r, hr, 1, cHead); }
      }
    },
    rest() { near.fill(0); nv.fill(0); pose(null); },
  };
}
