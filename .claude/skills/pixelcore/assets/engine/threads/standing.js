// @ts-check
// threads/standing — a way of threads.js: ROOTED ALONG A LINE, each on a spring of its own. The tip dips as it bends.
//
//   life.add(createThreads({ held: standing({ edge: [0, 304, 640], high: 16, gap: 6, head: 3 }), colors: STRAW }));
//
// standing({ ... })
//   edge    [x, y, w]: their lowest px is row y - 1
//   high    10 px, each up to `vary` .3 of it lower · gap 4 px from one to the next on the average (times 1 / density), or count; 48 at most
//   stiff 60, damp 7   its spring · lean 1: how far they lean at rest
//   even    true: at equal distances and heights (sown, laid); without it in tufts of three sizes with bare ground between
//   foot    the share, from where it is held, in a tone of its own: footColor (the darkest): the shade a bed stands in
//   head    px at the free end in headColor (the lightest), part of the height · headW how wide: one number, or a list from the tip
//           down, stretched over `head` rows ([1, 1, 3, 3, 3] a bulrush, [1, 2, 2, 3, 3, 2] a plume)
// Hands out at(u, out, i), x (root px) and off (px the tip is off) of each.

import { takes } from '../core/options.js';
import { hash2 } from '../core/rng.js';
import { Z } from '../gfx/depth.js';
import { swing, periodOf, ampOf, instSeed, CT, CLOOP } from '../live/core.js';
import { ARG, S, TAU, TOLD, clamp, follow, headRows, noLoads, over, stylesOf, tone } from './shared.js';

const OPTIONS = takes('standing', 'edge high vary gap count density stiff damp lean even foot footColor head headW headColor');
/** the height of the knee, a share of the thread's */
const KNEE = 0.55;
/** the three sizes a tuft comes in: [height, threads, share of the tufts] */
const TUFTS = [[1, 9, 0.2], [0.78, 6, 0.4], [0.55, 3, 0.4]];

/**
 * Where n threads stand on w px, how high and which way: in tufts of three sizes with bare ground between them. In a tuft they stand
 * close, the high ones in the middle, the outer ones low and leaning out.
 * @param {number} n @param {number} w @param {number} seed @returns {Float32Array} a row each: px from the left, share of the height, lean -1 … 1
 */
function tufts(n, w, seed) {
  const out = new Float32Array(n * 3), step = w / n;
  /** @type {number[][]} */ const T = [];
  for (let i = 0, k = 0; i < n; k++) {
    // (the first is a large one: a patch of few is one tuft, not three sprigs)
    const h = k ? hash2(k, 21, seed) : 0, s = TUFTS[h < TUFTS[0][2] ? 0 : h < TUFTS[0][2] + TUFTS[1][2] ? 1 : 2], c = Math.min(n - i, Math.round(s[1] * (0.75 + 0.5 * hash2(k, 22, seed))));
    T.push([i, c, s[0], 0.15 + 1.85 * hash2(k, 23, seed) ** 2]);
    i += c;
  }
  // what the tufts leave of the ground goes to the gaps, one of them wide and most of them narrow
  T.sort((a, b) => hash2(a[0], 24, seed) - hash2(b[0], 24, seed));
  const own = step * 0.45, bare = w - n * own, sum = T.reduce((s, t) => s + t[3], 0);
  let at = 0;
  for (const [i0, c, high, gap] of T) {
    at += (bare * gap * 0.5) / sum;
    for (let j = 0; j < c; j++) {
      const u = c > 1 ? ((j + 0.2 + 0.6 * hash2(i0 + j, 25, seed)) / c) * 2 - 1 : 0, q = (i0 + j) * 3;
      out[q] = at + ((u + 1) / 2) * c * own; out[q + 1] = high * Math.min(1, 1.06 - 0.46 * Math.abs(u) ** 1.6); out[q + 2] = u;
    }
    at += c * own + (bare * gap * 0.5) / sum;
  }
  return out;
}

/** Rooted along a line (the header).
 * @param {{ edge: import('./shared.js').Edge, high?: number, vary?: number, gap?: number, count?: number, density?: number, stiff?: number, damp?: number, lean?: number,
 *   even?: boolean, foot?: number, footColor?: number, head?: number, headW?: number | ArrayLike<number>, headColor?: number }} o */
export const standing = (o) => ({ ...o, make: stand });

/** @param {any} h @param {import('./shared.js').Common} q @returns {import('./shared.js').Way} */
function stand(h, q) {
  OPTIONS(h); noLoads('standing', q);
  const { UK, ramp, wind } = q, [ex, ey, w = 40 * UK] = h.edge ?? [0, 0], x = Math.round(ex), y = Math.round(ey), seed = instSeed(x, y, q.seed);
  const n = Math.max(1, Math.min(48, Math.round(h.count ?? (w / (h.gap ?? 4 * UK)) * (h.density ?? 1))));
  const k = h.stiff ?? 60, c = h.damp ?? 7, reach = q.reach ?? 9 * UK, foot = clamp(h.foot ?? 0, 0, 1), low = foot > KNEE;      // low: the foot ends above the knee
  // the lines of one: below and above the knee, its foot, its head (one line, or one for each row of a wide one)
  const hw = headRows(h, UK, 1), wide = hw.length, head = wide ? 0 : h.head ?? 0, h0 = foot > 0 ? 3 : 2, per = h0 + (wide || (head ? 1 : 0));
  const cFoot = h.footColor ?? tone(ramp, 0), cHead = h.headColor ?? tone(ramp, 1), front = q.front ?? 0.25, ST = stylesOf(q, Z.PROP - 0.01);
  const rx = new Float32Array(n), hh = new Float32Array(n), ph = new Float32Array(n), wv = new Float32Array(n);
  const amp = new Float32Array(n), lean = new Float32Array(n), off = new Float32Array(n), vel = new Float32Array(n), buf = new Float32Array(n * per * S), P = new Float32Array(n * 6);
  const grown = h.even ? null : tufts(n, w, seed);
  let nb = 0, maxH = 1;
  for (let i = 0; i < n; i++) if (hash2(i, 7, seed) >= front) nb++;
  for (let i = 0, b = 0, f = nb; i < n; i++) {                       // the back ones first, then those in front
    const s = hash2(i, 7, seed) >= front ? b++ : f++, l = Math.max(2, Math.round((h.high ?? 10 * UK) * (grown ? grown[i * 3 + 1] : 1) * (1 - (h.vary ?? 0.3) * hash2(i, 2, seed))));
    rx[s] = x + (grown ? grown[i * 3] : ((i + 0.15 + 0.7 * hash2(i, 1, seed)) * w) / n); hh[s] = l; maxH = Math.max(maxH, l);
    ph[s] = hash2(i, 3, seed) * TAU; wv[s] = TAU / periodOf(l, seed + i); amp[s] = ampOf(l, q.gain, seed + i) * Math.min(1, l / 8);
    lean[s] = ((hash2(i, 4, seed) - 0.5) * 0.5 + (grown ? grown[i * 3 + 2] * 0.3 : 0)) * l * (h.lean ?? 1);
    const a = hash2(i, 5, seed) * 0.5, o0 = s * per * S;
    for (let r = 0; r < per; r++) { buf[o0 + r * S + 4] = 1; buf[o0 + r * S + 5] = r >= h0 ? cHead : r === 2 || (r === 0 && low) ? cFoot : tone(ramp, a + r * 0.34); }
  }
  /** write thread i from its offset @param {number} i */
  const put = (i) => {
    const l = hh[i], m = l * 0.85, d = off[i] > m ? m : off[i] < -m ? -m : off[i], o0 = i * per * S;
    const th = Math.max(2, Math.round(Math.sqrt(l * l - d * d))), x0 = Math.floor(rx[i]) + 0.5, y0 = y - 0.5;                 // the root
    let x1 = Math.floor(rx[i] + d * 0.3 + lean[i] * 0.4) + 0.5, y1 = y - Math.round(th * KNEE) - 0.5;                       // the knee
    let x2 = Math.floor(rx[i] + d + lean[i]) + 0.5, y2 = y - th + 0.5;                                                      // the tip
    P[i * 6] = x0; P[i * 6 + 1] = y0; P[i * 6 + 2] = x1; P[i * 6 + 3] = y1; P[i * 6 + 4] = x2; P[i * 6 + 5] = y2;
    const s1 = (x1 - x0) / (y0 - y1), s2 = y1 > y2 ? (x2 - x1) / (y1 - y2) : 0;    // px sideways a row, below and above the knee
    if (head) { const b = o0 + h0 * S; buf[b] = x2; buf[b + 1] = y2; buf[b + 2] = x2; buf[b + 3] = y2 + head - 1; }
    if (wide) {                                                      // each row lies on the thread's own line, which ends in the lowest
      const top = y2, xk = x1, yk = y1, side = lean[i] > 0 ? 1 : 0;
      for (let r = 0, b = o0 + h0 * S; r < wide; r++, b += S) {
        y2 = Math.min(top + r, y0); x2 = Math.floor(y2 < yk ? xk + s2 * (yk - y2) : x0 + s1 * (y0 - y2)) + 0.5;
        buf[b] = x2 - ((hw[r] - side) >> 1); buf[b + 1] = buf[b + 3] = y2; buf[b + 2] = buf[b] + hw[r] - 1;
      }
      if (y2 > y1) { x1 = x2; y1 = y2; }
    }
    // the foot is cut out of the line (a line drawn over a part of another may run beside it), below the knee or, `low`, above it
    let ax = x0, ay = y0, bx = x1, by = y1;
    if (foot > 0) {
      const b = o0 + 2 * S, to = y0 + 1 - Math.round(th * foot), Y = low ? clamp(to, y2, y1) : clamp(to, y1, y0);
      const X = Math.floor(low ? x1 + s2 * (y1 - Y) : x0 + s1 * (y0 - Y)) + 0.5;
      buf[b] = bx; buf[b + 1] = by; buf[b + 2] = X; buf[b + 3] = Y;
      if (low) { bx = X; by = Y; } else { buf[b] = x0; buf[b + 1] = y0; ax = X; ay = Y; }
    }
    buf[o0] = ax; buf[o0 + 1] = ay; buf[o0 + 2] = x1; buf[o0 + 3] = y1;
    buf[o0 + S] = bx; buf[o0 + S + 1] = by; buf[o0 + S + 2] = x2; buf[o0 + S + 3] = y2;
  };
  const all = () => { for (let i = 0; i < n; i++) put(i); };
  all();
  const pad = wide ? Math.max(...hw) >> 1 : 0, bounds = new Float32Array([x - reach - pad, y - maxH - 2, w + (reach + pad) * 2, maxH + 4]);
  return {
    kind: 'standing', bounds, count: n, origin: x, originY: y,
    out: {
      x: rx, off,
      at(/** @type {number} */ u, /** @type {any} */ out, i = 0) {
        const p = i * 6, up = u > KNEE ? 2 : 0, f = up ? (u - KNEE) / (1 - KNEE) : u / KNEE;
        out[0] = P[p + up] + (P[p + up + 2] - P[p + up]) * f; out[1] = P[p + up + 1] + (P[p + up + 3] - P[p + up + 1]) * f;
      },
    },
    step(dt, ctx) {
      const t = ctx.v[CT], T = ctx.v[CLOOP], dist = ctx.dist, any = !(T > 0) && dist.n > 0 && over(dist, bounds, reach) === 1;
      let wa = 0;
      for (let i = 0; i < n; i++) {
        if ((i & 3) === 0) wa = ctx.wind.at(rx[i], y) * wind;
        const l = hh[i], was = off[i], a = t * wv[i], p = ph[i];
        ARG[0] = (T > 0 ? swing(t, wv[i], p, T) : 0.8 * Math.sin(a + p) + 0.2 * Math.sin(0.41 * a + 2.3 * p)) * amp[i] * (1 + wa) + wa * l * 0.2;
        if (T > 0) off[i] = ARG[0];
        else {
          const push = any ? dist.push(rx[i], y - l * 0.5, reach) : 0;
          if (push !== 0) { TOLD[0] = 1; ARG[0] += push * Math.min(1, l / reach); }
          follow(off, vel, i, k, c, dt);
        }
        TOLD[1] += Math.abs(off[i] - was);
        put(i);
      }
    },
    draw(b, pass) {
      const m = pass ? n - nb : nb;
      if (!m) return;
      b.style(ST[pass]);
      if (q.own) q.own(b, pass ? nb : 0, pass ? n : nb, pass); else b.lines(buf, m * per, -1, pass ? nb * per : 0);
    },
    rest() { off.fill(0); vel.fill(0); all(); },
  };
}
