// @ts-check
// anim/biped-head — the head of a body on two legs over 80 px (biped-large.js): a skull with brow, nose, cheeks, jaw and ears in depth, so that it turns; eyes, brows, nostrils
// and mouth set px by px where the view has them; hair, beard and hats as masses. IN THE ROW of such a body:
//
//   face { }   numbers of the skull, 1 = plain: nose, jaw, brow (how far each stands out). age 0..1: from 0.4 lines beside the mouth and on the brow. thick: true, heavy
//              brows; stern: true, brows that sink to the nose; lash: true, a dark line over the eye; browLight: true, brows in the skin's own shade. Colours: iris, white, lips
//   hairCut    { line: [forward, up, slope] where the hair begins over the forehead and how it falls to the ears, shares of the head · grow: [across, in depth, up] how far it
//              stands off the skull · fringe 0..1 · sides: how far it hangs beside the face · knot: [forward, up, radius] · tail: its length, in heads · lines: strands of your
//              own, [] for none · top: false, only the ring round a bald head }. Left out: short. hairLen: how far the back falls below the jaw, share of the height
//              cropped { line: [0.31, 0.25, 0.4], grow: [0.018, 0.022, 0.012], lines: [] } · to the jaw { line: [0.3, 0.27, 0.9], grow: [0.07, 0.06, 0.05], sides: 0.55, fringe: 0.3 }
//              a knot { line: [0.3, 0.29, 0.62], grow: [0.04, 0.045, 0.03], knot: [-0.5, 0.3, 0.17] }
//   beard      0..1 how long (0: none)      moustache  true      brows and beard take the ramp of the hair
//   hatShape   { at: height of its edge on the head · tilt: lower at the back · wide, puff: how far it stands off · brim: px ahead (below 0: all round) · a tall one: band,
//              rise: heights over its edge, wide and puff then widths against the head's }. Left out: { at: 0.2, tilt: 0.1, wide: 0.01, puff: 0.01, brim: 1 }. The row's brim goes over it
//              soft { at: 0.17, tilt: 0.35, wide: 0.03, puff: 0.05, brim: 0 } · tall { at: 0.2, band: 0.4, rise: 1.15, wide: 1.1, puff: 1.55, brim: 0 }
//   colors     hat: a ramp · glasses: the colour of their frame
//
// The pose's headYaw, nod, look, tilt, gaze and blink move it; onTwo({ eyes: false }) draws none. A head of 20 px has eyes of one row, from 24 px (140 px tall) of two.
// Limits: one hat · hair in front of a face in profile is one mass.

import { NF, rnd } from './biped-mass.js';

/** the plain cut, and the plain hat: a row that names none has these */
const CUT0 = Object.freeze({ line: [0.33, 0.27, 0.42], grow: [0.045, 0.05, 0.035] }), HAT0 = Object.freeze({ at: 0.2, tilt: 0.1, wide: 0.01, puff: 0.01, brim: 1 });
const STRANDS = [[-0.12, 0.08, 0.52, 0.1, 0.17, 0.44, 0.24, 0.2, 0.34], [-0.05, -0.1, 0.52, 0.18, -0.12, 0.42], [-0.3, 0.2, 0.36, -0.22, 0.34, 0.12], [-0.42, 0.1, 0.24, -0.46, 0.14, -0.02], [-0.42, -0.12, 0.24, -0.46, -0.16, -0.02]];
const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => (v < a ? a : v > b ? b : v);

// lines drawn on the head, as places (forward, across, up): inside the ears, in a beard, the wings of the nose, the mouth, under the lip, a hood's rim, what age adds
const EARS = [-1, 1].map((e) => [-0.03, e * 0.39, 0.05, -0.08, e * 0.39, -0.01, -0.05, e * 0.39, -0.07]), LOCKS = [[0.3, 0.1, -0.36, 0.27, 0.12, -0.5], [0.36, -0.04, -0.36, 0.33, -0.04, -0.52]];
const WINGS = [0.4, -0.07, -0.165, 0.43, 0, -0.17, 0.4, 0.07, -0.165], LIPS = [0.24, -0.15, -0.262, 0.4, 0, -0.262, 0.24, 0.15, -0.262], CHIN = [0.35, -0.06, -0.33, 0.39, 0, -0.33, 0.35, 0.06, -0.33];
const RIM = [[0.18, 0.4, 0.1, 0.1, 0.42, -0.2], [0.18, -0.4, 0.1, 0.1, -0.42, -0.2]];
const AGE = [[0.36, 0.1, -0.1, 0.3, 0.17, -0.24], [0.36, -0.1, -0.1, 0.3, -0.17, -0.24], [0.33, -0.12, 0.25, 0.34, 0.12, 0.25], [0.3, -0.1, 0.32, 0.31, 0.1, 0.32]], PLEAT = new Float64Array(6);

/** @param {any} o a row with its colors @param {any} D sizes @param {any} M the masses */
export function createHead(o, D, M) {
  const { hh, b, bw } = D, NECK = 8, HEAD = 18, EAR = 19, BEARD = 20, HAIR = 21, HAT = 22;
  const face = typeof o.face === 'object' && o.face ? o.face : {}, ink = o.outline ?? (o.hair ?? o.skin)[0], nose = face.nose ?? 1, jaw = face.jaw ?? 1, brow = face.brow ?? 1;
  // the head's axes in cells: forward, across (+ the near side), up; its middle
  const X = new Float64Array(9), O = new Float64Array(3), T = new Float64Array(3), PT = new Float64Array(24);
  /** @type {any} */ let ids = null; /** @type {any} */ let GX = null; /** @type {any} */ let EY = null;
  /** for a hood of the drape: the middle of the head, its lowest row, how wide it is */
  const spot = new Float64Array(3);
  const q = (/** @type {number} */ v) => v * hh;
  /** a place on the head (forward, across, up in shares of its height) → T */
  const at = (/** @type {number} */ f, /** @type {number} */ e, /** @type {number} */ g) => { for (let c = 0; c < 3; c++) T[c] = O[c] + (X[c] * f + X[3 + c] * e + X[6 + c] * g) * hh; return T; };
  const nd = (/** @type {number} */ f, /** @type {number} */ e, /** @type {number} */ g, /** @type {number} */ re, /** @type {number} */ rf) => { at(f, e, g); const n = M.node(T[0], T[1], T[2], q(re), q(rf)); M.axes(n, X[3], X[4], X[5], X[0], X[1], X[2]); return n; };
  const ov = (/** @type {number} */ f, /** @type {number} */ e, /** @type {number} */ g, /** @type {number} */ re, /** @type {number} */ rf, /** @type {number} */ rg, /** @type {number} */ id, /** @type {number} */ gr, /** @type {number} */ melt) => M.oval(nd(f, e, g, re, rf), q(rg), id, gr, melt, 0);
  const line = (/** @type {ArrayLike<number>} */ p, /** @type {number} */ gr, /** @type {number} */ from, /** @type {number} */ to, lit = 0) => { const n = p.length / 3; for (let i = 0; i < n; i++) { at(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); PT[i * 3] = T[0]; PT[i * 3 + 1] = T[1]; PT[i * 3 + 2] = T[2] + 0.5; } M.stroke(PT, n, gr, from, to, lit, 1.5); };

  /** @param {Record<string, any>} parts @param {(ramp: ArrayLike<number>, lift?: number) => any} cloth */
  const parts = (parts, cloth) => {
    parts.head = cloth(o.skin);
    const s = o.skin, n = s.length;
    parts.face = { ramp: [ink, s[Math.min(1, n - 1)], face.lips ?? s[Math.min(2, n - 1)], face.iris ?? ink, face.white ?? s[n - 1]], flat: true, base: 0, cells: M.steps };
    if (o.hair) parts.hair = cloth(o.hair, o.hair.length > 5 ? -1 : 0);
    if (o.hat) parts.hat = cloth(o.hat);
    if (o.glasses !== undefined) parts.glasses = { ramp: [o.glasses], flat: true };
  };

  /** the neck, the head, the hair and the hat of one pose */
  function paint(/** @type {any} */ G, /** @type {any} */ part, /** @type {Float64Array} */ V, /** @type {any} */ p, /** @type {any} */ h, /** @type {any} */ spine, /** @type {any} */ cell, /** @type {Float64Array} */ U, /** @type {Float64Array} */ P, /** @type {any} */ eyes) {
    ids = part; GX = G; EY = eyes;
    const r = hh * 0.55, F = V[2], hy = Math.abs(p.headYaw) > 1e-9 ? Math.round(V[9] * r) / r : V[9], cy = Math.cos(hy), sy = Math.sin(hy), n = Math.round(h.nod * r) / r, cn = Math.cos(n), sn = Math.sin(n), ti = Math.round((p.tilt ?? 0) * r) / r, ct = Math.cos(ti), st = Math.sin(ti);
    // forward, across and up of the head as it is turned, nodded and tilted
    const f0 = cn * cy, f1 = sn, f2 = cn * sy, u0 = sn * cy, u1 = -cn, u2 = sn * sy, e0 = -sy, e2 = cy;
    X[0] = F * f0; X[1] = f1; X[2] = f2;
    X[3] = F * (e0 * ct - u0 * st); X[4] = -u1 * st; X[5] = e2 * ct - u2 * st;
    X[6] = F * (u0 * ct + e0 * st); X[7] = u1 * ct; X[8] = u2 * ct + e2 * st;
    // it sits on the neck, whole px
    cell(h.hu, V[8] * 0.4, h.hb); const bx = rnd(P[0]), by = Math.round(P[1]), bz = Math.round(P[2]);
    O[0] = bx + rnd(X[6] * hh * 0.5 + X[0] * hh * 0.06); O[1] = by - hh * 0.5 + Math.round(X[7] * hh * 0.5 + X[1] * hh * 0.06 + hh * 0.5); O[2] = bz + Math.round(X[8] * hh * 0.5 + X[2] * hh * 0.06);
    spot[0] = F * O[0]; spot[1] = G.oy + 1 - by; spot[2] = Math.round(q(0.74 * Math.abs(sy) + 0.92 * Math.abs(cy)));
    // neck
    spine(0.8 * b, -0.008 * b, 0); cell(U[0], U[1], U[2] + h.breath); const n0 = M.node(P[0], P[1], P[2], 0.045 * b * bw, 0.044 * b * bw);
    at(-0.08, 0, -0.26); const n1 = M.node(T[0], T[1], T[2], 0.04 * b * bw, 0.043 * b * bw); for (const m of [n0, n1]) M.axes(m, X[3], X[4], X[5], X[0], X[1], X[2]);
    M.tube(n0, n1, ids.head, NECK, 1, 0);
    // skull and face
    const s = ids.head, m = q(0.07);
    ov(-0.08, 0, 0.13, 0.335, 0.41, 0.37, s, HEAD, m);
    ov(0.06, 0, -0.08, 0.275, 0.295, 0.35, s, HEAD, m);
    ov(0.1, 0, -0.3, 0.205 * jaw, 0.23, 0.165, s, HEAD, m);
    ov(0.275, 0, -0.405, 0.1 * jaw, 0.09, 0.08, s, HEAD, m);
    for (let e = -1; e < 2; e += 2) { ov(0.2, e * 0.165, -0.08, 0.09, 0.1, 0.07, s, HEAD, m); ov(-0.07, e * 0.345, -0.015, 0.04, 0.085, 0.125, s, EAR, 0); line(e < 0 ? EARS[0] : EARS[1], EAR, -2, -2); }
    { const a = nd(0.31, -0.15, 0.1, 0.05 * brow, 0.055 * brow), c = nd(0.31, 0.15, 0.1, 0.05 * brow, 0.055 * brow); M.tube(a, c, s, HEAD, m, 0); }
    { const a = nd(0.33, 0, 0.06, 0.035, 0.035), c = nd(0.385 + 0.06 * nose, 0, -0.1, 0.05 + 0.01 * nose, 0.055); M.tube(a, c, s, HEAD, q(0.03), 0); M.oval(c, q(0.055), s, HEAD, q(0.03), 0); }
    ov(0.335, 0, -0.235, 0.1, 0.07, 0.035, s, HEAD, q(0.03)); ov(0.33, 0, -0.295, 0.09, 0.065, 0.035, s, HEAD, q(0.03));
    SP = spine; CE = cell; U_ = U; P_ = P;
    if (o.hair) { hair(); if (o.beard > 0 || o.moustache) beard(); }
    marks(p, F);
    if (o.hat) hat();
  }

  /** a cut that keeps what lies above (up 1) or below (up −1) the line through (f, g) that rises by `slope` toward the back of the head */
  const cut = (/** @type {number} */ f, /** @type {number} */ g, /** @type {number} */ slope, up = 1) => { const l = Math.sqrt(slope * slope + 1) * up; at(f, 0, g); M.plane((X[6] - X[0] * slope) / l, (X[7] - X[1] * slope) / l, (X[8] - X[2] * slope) / l, T[0], T[1], T[2]); };
  const only = (/** @type {number} */ n, /** @type {number} */ lo, /** @type {number} */ up) => { M.N[n * NF + 17] = lo; M.N[n * NF + 18] = up; return n; };

  function hair() {
    const id = ids.hair, c = CUT, g = c.grow, L = c.line;
    if (c.top !== false) {
      cut(L[0], L[1], L[2]); ov(-0.085, 0, 0.14 + g[2] * 0.5, 0.335 + g[0], 0.415 + g[1], 0.37 + g[2], id, HAIR, 1); M.plane();
    }
    // behind the ears, down to the nape
    M.oval(only(nd(-0.14, 0, c.top === false ? 0.02 : 0, 0.325 + g[0], 0.35 + g[1]), -1.5, c.top === false ? 0.16 : -0.12), q(0.3), id, HAIR, 1);
    if (c.fringe) { ov(0.2, -0.1, 0.32, 0.17, 0.16, 0.1 + 0.05 * c.fringe, id, HAIR, q(0.04)); ov(0.21, 0.09, 0.31, 0.16, 0.15, 0.1 + 0.07 * c.fringe, id, HAIR, q(0.04)); }
    if (c.sides) for (let e = -1; e < 2; e += 2) { const n = nd(0.02, e * (0.335 + g[0] * 0.4), 0.2, 0.06, 0.2), m = nd(0.03, e * (0.35 + g[0] * 0.6), 0.2 - c.sides * 0.5, 0.075, 0.17), z = nd(0.03, e * (0.335 + g[0] * 0.5), 0.2 - c.sides, 0.06, 0.13); M.flow(n, z); M.tube(n, m, id, HAIR, 2); M.tube(m, z, id, HAIR, 2); M.oval(z, q(0.07), id, HAIR, 2); }
    if (c.knot) { const k = c.knot; ov(k[0], 0, k[1], k[2] * 1.1, k[2], k[2], id, HAIR, 0); }
    if (hairLen > 0 || c.tail) {
      const w = c.tail ? 0.13 : 0.34 + g[0], len = c.tail ? c.tail * hh : hairLen + 0.35 * hh, y0 = c.tail ? c.knot[1] : -0.02;
      const n = nd(c.tail ? c.knot[0] - 0.05 : -0.24, 0, y0, w, c.tail ? 0.12 : 0.24); SP(0.79 * b, -0.075 * b, 0); CE(U_[0], U_[1], U_[2]);
      const k = Math.min(1, len / Math.max(1, Math.abs(M.N[n * NF + 1] - P_[1]))), m = M.node(M.N[n * NF] + (P_[0] - M.N[n * NF]) * k, M.N[n * NF + 1] + (P_[1] - M.N[n * NF + 1]) * k, M.N[n * NF + 2] + (P_[2] - M.N[n * NF + 2]) * k, q(w * 1.02), q(c.tail ? 0.12 : 0.17));
      for (let e = 5; e < 11; e++) M.N[m * NF + e] = M.N[n * NF + e];
      let last = m;
      if (len > Math.abs(M.N[n * NF + 1] - P_[1]) + 2) { const over = len - Math.abs(M.N[n * NF + 1] - P_[1]); SP(0.79 * b - over, -0.1 * b, 0); CE(U_[0], U_[1], U_[2]); last = M.node(P_[0], P_[1], P_[2], q(w * 0.86), q(c.tail ? 0.09 : 0.12)); for (let e = 5; e < 11; e++) M.N[last * NF + e] = M.N[n * NF + e]; }
      M.flow(n, last); for (let i = n; i < last; i++) M.tube(i, i + 1, id, HAIR, 1); M.oval(last, q(0.1), id, HAIR, 1); M.surf(n, last, 0, 0, SF);
    }
    for (const w of c.lines ?? STRANDS) line(w, HAIR, -1, -1, 1);
  }
  const SF = new Float64Array(4), hairLen = (o.hairLen ?? 0) * D.H, CUT = o.hairCut ?? CUT0;
  /** @type {any} */ let SP = null; /** @type {any} */ let CE = null; let U_ = new Float64Array(3), P_ = new Float64Array(3);

  function beard() {
    const id = ids.hair, k = o.beard;
    if (k > 0) {
      cut(0.36, -0.185, -0.36, -1);
      ov(0.085, 0, -0.27, 0.262, 0.27, 0.2, id, BEARD, q(0.06)); ov(0.25, 0, -0.4 - 0.07 * k, 0.15 + 0.02 * k, 0.15, 0.13 + 0.12 * k, id, BEARD, q(0.08)); M.plane();
      line(LOCKS[0], BEARD, -1, -1); line(LOCKS[1], BEARD, -1, -1);
    }
    if (k > 0 || o.moustache) for (let e = -1; e < 2; e += 2) { const a = nd(0.4, e * 0.03, -0.185, 0.05, 0.045), c = nd(0.335, e * 0.15, -0.215 - (o.moustache ? 0.03 : 0), 0.03, 0.035); M.tube(a, c, id, BEARD, q(0.03)); M.oval(a, q(0.045), id, BEARD, q(0.03)); M.oval(c, q(0.03), id, BEARD, q(0.03)); }
  }

  function hat() {
    const id = ids.hat, h = o.hatShape ?? HAT0, brim = o.brim ?? h.brim;
    if (h.rise) {
      // a tall one: a band, and what puffs out over it
      const a = nd(-0.07, 0, h.at, 0.36, 0.44), c = nd(-0.08, 0, h.at + h.band, h.wide * 0.36, h.wide * 0.44); M.tube(a, c, id, HAT, 1);
      const t = nd(-0.09, 0, h.at + h.band + (h.rise - h.band) * 0.5, h.puff * 0.36, h.puff * 0.44); M.oval(t, q((h.rise - h.band) * 0.6), id, HAT, 1);
      for (let k = 0; k < 7; k++) { const e = ((k - 3) / 3) * 1.45, s = Math.sin(e), z = Math.cos(e); PLEAT[0] = -0.08 + z * 0.43 * h.wide; PLEAT[1] = s * 0.35 * h.wide; PLEAT[2] = h.at + h.band; PLEAT[3] = -0.09 + z * 0.44 * h.puff; PLEAT[4] = s * 0.36 * h.puff; PLEAT[5] = h.at + h.band + (h.rise - h.band) * 0.62; line(PLEAT, HAT, -1, k & 1 ? 0 : -1); }
    } else {
      cut(0.3, h.at, h.tilt); ov(-0.08, 0, 0.15 + h.puff, 0.38 + h.wide, 0.465 + h.wide, 0.4 + h.puff, id, HAT, 1); M.plane();
    }
    if (brim > 0) { const n = nd(0.34, 0, h.at + 0.015, 0.31, 0.1 + 0.16 * brim); only(n, -0.35, 1.5); M.oval(n, q(0.035), id, HAT, 0); } else if (brim < 0) ov(-0.06, 0, h.at + 0.02, 0.44 + 0.16 * -brim, 0.52 + 0.16 * -brim, 0.035, id, HAT, 0);
  }

  /** eyes, brows, nose and mouth: px by px, where this view has them */
  function marks(/** @type {any} */ p, /** @type {number} */ F) {
    // columns are counted ahead (to the right of a figure that faces right), so that a mirrored face has mirrored px
    const z = O[2] + hh, big = hh >= 24, ox = GX.ox, eye = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ k, /** @type {number} */ step) => { for (let c = 0; c < k; c++) M.mark(ox + F * (x + c), y, ids.face, step, HEAD, z); };
    const profile = F * X[0];
    for (let e = -1; e < 2; e += 2) {
      const nz = X[2] * 0.86 + X[5] * e * 0.5, E = e > 0 ? EY.near : EY.far; E.on = false;
      if (nz < 0.12 || !EY.show) continue;
      at(0.33 - 0.03 * Math.abs(profile), e * (0.155 + 0.02 * Math.abs(profile)), 0.02);
      let wide = Math.max(2, Math.round(hh * (0.165 * Math.abs(X[3]) + 0.13 * Math.abs(profile))));
      const mid = F * T[0], y = Math.floor(T[1]), out = F * e * X[3] > 0 ? 1 : -1, side = profile > 0.6;
      let x = Math.floor(mid - (wide - 1) / 2 + 0.501);
      // on a face turned a little to the side the far eye is narrower, and keeps a px of skin between itself and the edge
      if (profile > 0.1 && !side && out > 0) for (let k = 0; k < 2 && M.group[y * GX.w + ox + F * (x + wide)] !== HEAD; k++) if (wide > 2) wide--; else x--;
      E.on = true; E.x = F * (x + (wide >> 1)); E.y = y - GX.oy; E.h = big ? 2 : 1;
      // the socket under the brow, the lid, the white and the iris, the shade under it
      for (let c = 0; c < wide; c++) { PX(ox + F * (x + c), y - 1, -2); PX(ox + F * (x + c), y + (big ? 2 : 1), -1); }
      if (p.blink) eye(x, y, wide, 1); else {
        const iris = wide > 3 || big ? 2 : 1, at0 = clamp((side ? wide - iris - (wide > 3 ? 1 : 0) : ((wide - iris) >> 1) + (profile > 0.3 && wide > 2 ? 1 : 0)) + Math.round(p.gaze ?? 0), 0, wide - iris);
        for (let r = 0; r <= (big ? 1 : 0); r++) { eye(x, y + r, wide, 4); eye(x + at0, y + r, iris, r ? 3 : 0); }
        if (face.lash) { eye(x, y - 1, wide, 0); eye(out > 0 ? x + wide : x - 1, y - 1, 1, 0); }
      }
      if (ids.glasses !== undefined) spectacle(x, y, wide, big ? 2 : 1, e, z);
      // the brow: a px longer to the outside
      const by = y - (big ? 4 : 3), part = o.hair && !face.browLight ? ids.hair : ids.face, w = wide + 1;
      for (let c = 0; c < w; c++) { const xx = ox + F * (out > 0 ? x + c : x + wide - 1 - c); M.mark(xx, by + (face.stern && c === 0 ? 1 : 0), part, o.hair ? (o.hair.length > 4 && !face.browLight ? -2 : 0) : 1, HEAD, z); if (face.thick) M.mark(xx, by - 1, part, o.hair ? -1 : 1, HEAD, z); }
    }
    // the wings of the nose; the mouth, its lower lip
    if (X[2] > -0.2) {
      line(WINGS, HEAD, -2, -2);
      line(LIPS, o.beard > 0 ? BEARD : HEAD, -3, -3);
      if (!(o.beard > 0)) line(CHIN, HEAD, -1, -1);
      if (face.lips !== undefined) { const n = 3; for (let i = 0; i < n; i++) { at(i === 1 ? 0.4 : 0.36, (i - 1) * 0.09, -0.3); PT[i * 3] = T[0]; PT[i * 3 + 1] = T[1]; PT[i * 3 + 2] = T[2]; } M.ribbon(PT, n, ids.face, 2, 1, HAIR, F); }
      const old = face.age ?? 0;
      for (let k = 0, n = old > 0.7 ? 4 : old > 0.4 ? 3 : 0; k < n; k++) line(AGE[k], HEAD, -1, -1);
    }
  }
  /** the frame round an eye, the bridge, and the bow back to the ear */
  function spectacle(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ wide, /** @type {number} */ tall, /** @type {number} */ e, /** @type {number} */ z) {
    const F = X[0] * X[5] - X[2] * X[3] < 0 ? -1 : 1, px = (/** @type {number} */ i, /** @type {number} */ j) => M.mark(GX.ox + F * i, j, ids.glasses, 0, HEAD, z);
    for (let i = x - 1; i <= x + wide; i++) { px(i, y - 1); if (i >= x && i < x + wide) px(i, y + tall); }
    for (let j = y; j < y + tall; j++) { px(x - 1, j); px(x + wide, j); }
    at(0.27, e * 0.27, 0.06); PT[0] = T[0]; PT[1] = T[1]; PT[2] = T[2]; at(0.0, e * 0.335, 0.05); PT[3] = T[0]; PT[4] = T[1]; PT[5] = T[2]; M.ribbon(PT, 2, ids.glasses, 0, 1, EAR, F, 2);
  }
  /** a step of the skin's own */
  const PX = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ step) => { PT[0] = PT[3] = x - GX.ox; PT[1] = PT[4] = y + 0.5; PT[2] = PT[5] = O[2] + hh; M.stroke(PT, 2, HEAD, step, step); };
  /** a hood drawn over the head, open in front, that falls to the shoulders */
  function hood(/** @type {number} */ id, /** @type {number} */ gr) {
    const n = nd(-0.1, 0, 0.1, 0.45, 0.5); only(n, -1.5, 0.62); M.oval(n, q(0.5), id, gr, 2);
    SP(0.79 * b, -0.02 * b, 0); CE(U_[0], U_[1], U_[2]); const a = nd(-0.12, 0, 0, 0.45, 0.46), c = M.node(P_[0], P_[1], P_[2], 0.115 * b, 0.075 * b); for (let e = 5; e < 11; e++) M.N[c * NF + e] = M.N[a * NF + e];
    only(a, -1.5, 0.6); only(c, -1.5, 0.5); M.tube(a, c, id, gr, 2);
    line(RIM[0], gr, -1, -1); line(RIM[1], gr, -1, -1);
  }
  return { parts, paint, hood, at: spot };
}
