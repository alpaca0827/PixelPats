// @ts-check
// Soft masses with depth, for a body large enough to have form: tubes whose section is an oval that changes along them, and
// ovals (balls, slabs). Each px keeps how near it is and which way its surface looks, so masses hide each other rightly in
// every view, melt into each other where they are one piece, throw shade on what lies behind them, and are toned in clean
// steps. biped-large.js, biped-head.js and biped-hand.js build people from it.
//
//   const M = createMass();
//   M.begin(G, light);                                   // a figure's grid (figure.js), the direction TO the light [x right, y down, z near]
//   const a = M.node(x, y, z, ra, rb), b = M.node(…);    // px right of the root's column, cells down, px toward the viewer; half widths
//   M.axes(a, ex, ey, ez, fx, fy, fz);                   // axis 1 (ra goes along it) and axis 2 (rb) of a node: any two directions
//   M.tube(a, b, id, group, melt);  M.oval(a, r3, id, group, melt);   // id: the figure's part. Same group: melts over `melt` px
//   M.stroke(…); M.tone(o);                              // creases by hand, then the steps of every px → M.steps
//
// The parts it fills are declared flat with `cells: M.steps`, and the figure adds the steps to the part's base tone. What the
// caller of a figure puts over a mass with the figure's own shapes stays his: a px that no longer shows the mass is left alone.
// Limits: 700 nodes, 250 groups a build. Deterministic; nothing is kept from build to build; no allocation once the grid is known.

/** numbers of a node: place (px right of the middle of the root's column, cells down, px toward the viewer), half widths, axis 1, axis 2, how far along (0..1); what flow() works out:
 *  how the two half widths grow (share of themselves a px) and which way the chain runs there; the least and the most of the way toward axis 2
 *  its skin may look (−1.5 … 1.5: all round): the front panel of an apron, a coat that stands open; how far the pieces run on past it */
export const NF = 20;
const X = 0, Y = 1, Z = 2, RA = 3, RB = 4, EX = 5, FX = 8, SV = 11, GA = 12, GB = 13, TX = 14, LO = 17, UP = 18, ON = 19, MOST = 700;
/** to whole px, the same to the left as to the right, so that a mirrored body has mirrored px */
export const rnd = (/** @type {number} */ v) => (v < 0 ? -Math.round(-v) : Math.round(v));
/** groups from here on come in blocks of 8, one block a hand: a line parts two of one block where they touch */
export const HANDED = 32;
/** groups below this one are the body, the limbs and what they wear; from here on head, hair and hat */
const CLOTH = 18;

export function createMass() {
  /** @type {any} */ let G = null;
  let W = 0, H = 0, OX = 0;
  // per px: nearness, normal, group, part, stroke (steps), shade thrown on it, tone; scratch for the clean-up
  let ZB = new Float32Array(0), NX = new Float32Array(0), NY = new Float32Array(0), NZ = new Float32Array(0), QU = new Int32Array(0), TO = new Int32Array(0), CK = new Int32Array(0);
  let GR = new Uint8Array(0), ID = new Uint8Array(0), T2 = new Uint8Array(0), ST = new Int8Array(0), DP = new Uint8Array(0), TN = new Int8Array(0);
  /** what the figure adds to the base tone of every px */
  const steps = { cells: new Int8Array(0) };
  const N = new Float64Array(NF * MOST), box = new Int32Array([0, 0, -1, -1]), n8 = new Int32Array(8);
  let nN = 0;
  // the light (unit), its direction on the screen, how much it falls per px
  const L = new Float64Array(6);
  // a plane that cuts what follows: [0] on, [1..4] the plane: what lies below it is not there
  const CUT = new Float64Array(5);
  // what follows lies over these groups (bits) even where they stand out by so many px: cloth over a thigh
  const OVER = new Float64Array(1); let under = 0;
  const Q = new Float64Array(16);

  const M = {
    N, steps, box,
    /** the buffers, for painters that read them: nearness, group, part */
    get Z() { return ZB; }, get group() { return GR; }, get id() { return ID; }, get nx() { return NX; }, get ny() { return NY; }, get nz() { return NZ; },
    /** @param {any} g the figure's grid @param {ArrayLike<number>} light toward it: right, down, near */
    begin(g, light) {
      G = g; OX = g.ox;
      if (W !== g.w || H !== g.h) {
        W = g.w; H = g.h; const n = W * H;
        ZB = new Float32Array(n); NX = new Float32Array(n); NY = new Float32Array(n); NZ = new Float32Array(n); QU = new Int32Array(n * 2); TO = new Int32Array(n * 2); CK = new Int32Array(n);
        GR = new Uint8Array(n); ID = new Uint8Array(n); T2 = new Uint8Array(n); ST = new Int8Array(n); DP = new Uint8Array(n); TN = new Int8Array(n); steps.cells = new Int8Array(n);
        n8.set([-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1]);
      }
      for (let y = box[1]; y <= box[3]; y++) { const a = y * W + box[0], e = y * W + box[2] + 1; ID.fill(0, a, e); GR.fill(0, a, e); ST.fill(0, a, e); DP.fill(0, a, e); CK.fill(0, a, e); T2.fill(0, a, e); steps.cells.fill(0, a, e); }
      box[0] = W; box[1] = H; box[2] = -1; box[3] = -1; nN = 0; CUT[0] = 0; under = 0;
      const r2 = light[0] * light[0] + light[1] * light[1], l = Math.sqrt(r2 + light[2] * light[2]) || 1, f = Math.sqrt(r2) || 1e-6;
      L[0] = light[0] / l; L[1] = light[1] / l; L[2] = light[2] / l; L[3] = light[0] / f; L[4] = light[1] / f; L[5] = light[2] / f;
    },
    /** a new node; its axes are axis 1 right, axis 2 toward the viewer until axes() says otherwise */
    node(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {number} */ ra, /** @type {number} */ rb) {
      if (nN >= MOST) throw new Error(`biped-mass: more than ${MOST} nodes in one build`);
      const o = nN * NF; N[o] = x; N[o + Y] = y; N[o + Z] = z; N[o + RA] = ra; N[o + RB] = rb; N[o + EX] = 1; N[o + 6] = 0; N[o + 7] = 0; N[o + FX] = 0; N[o + 9] = 0; N[o + 10] = 1; for (let q = SV; q < LO; q++) N[o + q] = 0; N[o + LO] = -1.5; N[o + UP] = 1.5; N[o + ON] = 0.35;
      return nN++;
    },
    axes(/** @type {number} */ i, /** @type {number} */ ex, /** @type {number} */ ey, /** @type {number} */ ez, /** @type {number} */ fx, /** @type {number} */ fy, /** @type {number} */ fz) { const o = i * NF; N[o + EX] = ex; N[o + 6] = ey; N[o + 7] = ez; N[o + FX] = fx; N[o + 9] = fy; N[o + 10] = fz; },
    /** cloth drawn from now on covers the groups of `bits` (1 << group) even where they come up to `px` nearer; no argument: nothing does */
    cover(bits = 0, px = 0) { under = bits; OVER[0] = px; },
    /** how near the px at (x, y) lies if it is of one of the groups of `bits`; else −1e9 @param {number} x @param {number} y @param {number} bits */
    near(x, y, bits) { const c = Math.floor(y) * W + col(x); return c > 0 && c < W * H && ID[c] !== 0 && GR[c] < 32 && (bits >> GR[c]) & 1 ? ZB[c] : -1e9; },
    /** only what lies on the side (nx, ny, nz) of the plane through (x, y, z); no argument: whole again */
    plane(nx = 0, ny = 0, nz = 0, x = 0, y = 0, z = 0) { CUT[0] = nx || ny || nz ? 1 : 0; CUT[1] = nx; CUT[2] = ny; CUT[3] = nz; CUT[4] = nx * x + ny * y + nz * z; },
    tube, oval, stroke, ribbon, tone, keep, surf, flow,
    /** one px of a surface of the caller's own (a wing, a fan of feathers): how near it lies and which way it looks. true where nothing nearer had the px */
    put(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z, /** @type {number} */ nx, /** @type {number} */ ny, /** @type {number} */ nz, /** @type {number} */ id, /** @type {number} */ gr, dim = 0) {
      const c = y * W + x; if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || (ID[c] !== 0 && ZB[c] >= z)) return false;
      ID[c] = id; GR[c] = gr; ZB[c] = z; NX[c] = nx; NY[c] = ny; NZ[c] = nz; DP[c] = dim; ST[c] = 0; G.part[c] = id; touch(x, y, x, y); return true;
    },
    /** px of a hand (the 8 groups from gr) that are nearer than `z` show their own part again, over whatever has been put on them: fingers over a handle
     *  that runs through (cx, cy) along (ax, ay), r px to each side of it */
    over(/** @type {number} */ gr, /** @type {number} */ z, cx = 0, cy = 0, ax = 0, ay = 0, r = 1e9) {
      for (let y = box[1]; y <= box[3]; y++) for (let x = box[0], c = y * W + x; x <= box[2]; x++, c++) {
        if (GR[c] >> 3 !== gr >> 3 || GR[c] < HANDED || ZB[c] <= z) continue;
        const d = (x - OX - cx) * ay - (y + 0.5 - cy) * ax; if (d < r && d > -r) G.part[c] = ID[c];
      }
    },
    /** one px more all round, for the figure to draw its line on: so the line lies outside the masses and thin ones keep their colour. Not under the ground row */
    ring(side = 1) {
      const bb = G.bb, xa = bb[0] - 1, xb = bb[2] + 1, ya = bb[1] - 1, yb = Math.min(bb[3] + 1, G.oy), part = G.part; let n = 0;
      for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) { const c = y * W + x; if (part[c] !== 0) continue; const p = part[c - side] || part[c + side] || part[c + W] || part[c - W]; if (p) { QU[n] = c; TO[n++] = p; } }
      for (let q = 0; q < n; q++) part[QU[q]] = TO[q];
      if (n) { bb[0] = xa; bb[1] = ya; bb[2] = xb; bb[3] = Math.max(bb[3], yb); }
    },
    /** one px of a part of its own at a step of its own (an eye), on a px of the group that lies no nearer than z */
    mark(/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ id, /** @type {number} */ step, /** @type {number} */ gr, /** @type {number} */ z) { if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return; const c = y * W + x; if (GR[c] === gr && ZB[c] <= z) { G.part[c] = id; steps.cells[c] = step; } },
    /**
     * The figure drawn with the way every px looks, for lamps to model: runs of one colour and one normal (5 steps a side of the
     * round). @param {any} b the batch, its style set @param {number} rx @param {number} ry the root @param {ArrayLike<number>} colors
     */
    facets(b, rx, ry, colors) {
      const bb = G.bb, tone = G.tone, part = G.part, step = 26; let n = 0;
      const look = (/** @type {number} */ c) => { if (ID[c] === 0 || part[c] !== ID[c]) return 32896; const m = 102 / (Math.sqrt(NX[c] * NX[c] + NY[c] * NY[c] + NZ[c] * NZ[c]) || 1); return (128 + step * Math.round((NX[c] * m) / step)) | ((128 + step * Math.round((NY[c] * m) / step)) << 8); };
      for (let y = bb[1]; y <= bb[3]; y++) for (let x = bb[0]; x <= bb[2]; ) {
        const c = y * W + x, k = tone[c];
        if (part[c] === 0 || k === 0) { x++; continue; }
        const v = look(c); let e = x + 1; while (e <= bb[2] && tone[c + e - x] === k && part[c + e - x] !== 0 && look(c + e - x) === v) e++;
        b.facet(rx + x - G.ox, ry + y - G.oy, e - x, 1, colors[k], v); n++; x = e;
      }
      return n;
    },
    get nodes() { return nN; },
  };

  /** the column of a place */
  const col = (/** @type {number} */ x) => OX + rnd(x);
  /** one px with the depth Q[0] and the normal Q[1..3] (not yet of length 1) */
  function keep(/** @type {number} */ c, /** @type {number} */ id, /** @type {number} */ gr, /** @type {number} */ melt, /** @type {number} */ dim) {
    const z = Q[0], m = 1 / Math.sqrt(Q[1] * Q[1] + Q[2] * Q[2] + Q[3] * Q[3] || 1), nx = Q[1] * m, ny = Q[2] * m, nz = Q[3] * m;
    if (ID[c] !== 0) {
      let d = z - ZB[c];
      if (under !== 0 && GR[c] < 32 && (under >> GR[c]) & 1 && d <= 0 && d > -OVER[0]) d = 1e-6;
      if (gr === GR[c] && melt > 0 && d < melt && d > -melt) {
        const t = 0.5 + (0.5 * d) / melt, u = 1 - t, h = melt - (d < 0 ? -d : d);
        ZB[c] = (d > 0 ? z : ZB[c]) + (h * h) / (4 * melt); NX[c] = NX[c] * u + nx * t; NY[c] = NY[c] * u + ny * t; NZ[c] = NZ[c] * u + nz * t;
        if (d > 0) { ID[c] = id; DP[c] = dim; } G.part[c] = ID[c];
        return;
      }
      if (d <= 0) return;
    }
    ID[c] = id; GR[c] = gr; ZB[c] = z; NX[c] = nx; NY[c] = ny; NZ[c] = nz; DP[c] = dim; ST[c] = 0; G.part[c] = id;
  }
  const touch = (/** @type {number} */ xa, /** @type {number} */ ya, /** @type {number} */ xb, /** @type {number} */ yb) => {
    if (xa < box[0]) box[0] = xa; if (ya < box[1]) box[1] = ya; if (xb > box[2]) box[2] = xb; if (yb > box[3]) box[3] = yb;
    const bb = G.bb; if (xa < bb[0]) bb[0] = xa; if (ya < bb[1]) bb[1] = ya; if (xb > bb[2]) bb[2] = xb; if (yb > bb[3]) bb[3] = yb;
  };

  /** the axes of node a, made square to the direction Q[4..6]: axis 2 keeps its side, axis 1 its own → Q[7..9] axis 1, Q[10..12] axis 2 */
  function square(/** @type {number} */ o) {
    const wx = Q[4], wy = Q[5], wz = Q[6];
    let fx = N[o + FX], fy = N[o + 9], fz = N[o + 10], d = fx * wx + fy * wy + fz * wz; fx -= d * wx; fy -= d * wy; fz -= d * wz;
    let m = Math.sqrt(fx * fx + fy * fy + fz * fz);
    if (m < 1e-3) { const ex = N[o + EX], ey = N[o + 6], ez = N[o + 7]; fx = ey * wz - ez * wy; fy = ez * wx - ex * wz; fz = ex * wy - ey * wx; m = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1; }
    fx /= m; fy /= m; fz /= m;
    let ex = fy * wz - fz * wy, ey = fz * wx - fx * wz, ez = fx * wy - fy * wx;
    if (ex * N[o + EX] + ey * N[o + 6] + ez * N[o + 7] < 0) { ex = -ex; ey = -ey; ez = -ez; }
    Q[7] = ex; Q[8] = ey; Q[9] = ez; Q[10] = fx; Q[11] = fy; Q[12] = fz;
  }

  /** nodes a … e are one chain: their surface bends evenly from one to the next, with no crease at a node. Call it before their tubes */
  function flow(/** @type {number} */ a, /** @type {number} */ e) {
    for (let i = a; i <= e; i++) {
      const A = Math.max(a, i - 1) * NF, B = Math.min(e, i + 1) * NF, o = i * NF, dx = N[B] - N[A], dy = N[B + Y] - N[A + Y], dz = N[B + Z] - N[A + Z], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      N[o + TX] = dx / l; N[o + 15] = dy / l; N[o + 16] = dz / l; N[o + GA] = (N[B + RA] - N[A + RA]) / l / N[o + RA]; N[o + GB] = (N[B + RB] - N[A + RB]) / l / N[o + RB];
      // where the chain bends the outer side would gape: both pieces run on past the node by as much
      if (i > a && i < e) {
        const px = N[o] - N[A], py = N[o + Y] - N[A + Y], pz = N[o + Z] - N[A + Z], qx = N[B] - N[o], qy = N[B + Y] - N[o + Y], qz = N[B + Z] - N[o + Z], p = Math.sqrt(px * px + py * py + pz * pz) || 1, q = Math.sqrt(qx * qx + qy * qy + qz * qz) || 1;
        const bx = qx / q - px / p, by = qy / q - py / p, bz = qz / q - pz / p, u = (bx * N[o + EX] + by * N[o + 6] + bz * N[o + 7]) * N[o + RA], v = (bx * N[o + FX] + by * N[o + 9] + bz * N[o + 10]) * N[o + RB];
        N[o + ON] = 0.45 + 0.55 * Math.sqrt(u * u + v * v);
      }
    }
  }

  /**
   * The skin of an oval cone from node a to node b (no ends: put ovals there where they show).
   * @param {number} a @param {number} b @param {number} id @param {number} gr @param {number} [melt] @param {number} [dim] steps darker
   */
  function tube(a, b, id, gr, melt = 0, dim = 0) {
    const A = a * NF, B = b * NF, x0 = N[A], y0 = N[A + Y], z0 = N[A + Z], dx = N[B] - x0, dy = N[B + Y] - y0, dz = N[B + Z] - z0, len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (len < 0.2) return;
    const wx = dx / len, wy = dy / len, wz = dz / len;
    Q[4] = wx; Q[5] = wy; Q[6] = wz; square(A);
    const ex = Q[7], ey = Q[8], ez = Q[9], fx = Q[10], fy = Q[11], fz = Q[12];
    const r0 = N[A + RA], r1 = N[B + RA], q0 = r0 / N[A + RB], q1 = r1 / N[B + RB], k = (r1 - r0) / len, flat = 1 - wz * wz;
    const big = Math.max(r0, N[A + RB]), end = Math.max(r1, N[B + RB]), cut = CUT[0] !== 0, l0 = N[A + LO], l1 = N[B + LO] - l0, h0 = N[A + UP], h1 = N[B + UP] - h0, part = l0 > -1.4 || h0 < 1.4, before = -N[A + ON], after = len + N[B + ON];
    const xa = Math.max(1, Math.floor(OX + Math.min(x0 - big, x0 + dx - end))), xb = Math.min(W - 2, Math.ceil(OX + Math.max(x0 + big, x0 + dx + end)));
    const ya = Math.max(1, Math.floor(Math.min(y0 - big, y0 + dy - end))), yb = Math.min(H - 2, Math.ceil(Math.max(y0 + big, y0 + dy + end)));
    // the way the chain runs and widens at both ends (flow), or what this piece does by itself
    const own = N[A + TX] === 0 && N[A + 15] === 0 && N[A + 16] === 0, sx = own ? wx : N[A + TX], sy = own ? wy : N[A + 15], sz = own ? wz : N[A + 16], ox = own ? 0 : N[B + TX] - sx, oy = own ? 0 : N[B + 15] - sy, oz = own ? 0 : N[B + 16] - sz;
    const ga = own ? k / Math.max(r0, 1e-3) : N[A + GA], gb = own ? (N[B + RB] - N[A + RB]) / len / Math.max(N[A + RB], 1e-3) : N[A + GB], ha = own ? 0 : N[B + GA] - ga, hb = own ? 0 : N[B + GB] - gb;
    let u0 = W, v0 = H, u1 = -1, v1 = -1;
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
      const px = x - OX - x0, py = y + 0.5 - y0, T0 = px * wx + py * wy;
      // the ratio of the two half widths where this px looks at the tube
      let tq = flat > 0.02 ? T0 / (len * flat) : 0.5; tq = tq < 0 ? 0 : tq > 1 ? 1 : tq;
      const q = q0 + (q1 - q0) * tq, a0 = px * ex + py * ey, b0 = (px * fx + py * fy) * q, bz = fz * q, c0 = r0 + k * T0, cz = k * wz;
      const aa = ez * ez + bz * bz - cz * cz; if (aa < 1e-4) continue;
      const bb = a0 * ez + b0 * bz - c0 * cz, cc = a0 * a0 + b0 * b0 - c0 * c0, di = bb * bb - aa * cc;
      if (di < 0) continue;
      const z = (Math.sqrt(di) - bb) / aa, t = T0 + z * wz;
      if (t < before || t > after) continue;
      const r = c0 + cz * z, a1 = a0 + ez * z, b1 = b0 + bz * z;
      if (r <= 0 || (t < 0 && r > r0 + 0.3) || (t > len && r > r1 + 0.3)) continue;
      if (part) { const e = t < 0 ? 0 : t > len ? 1 : t / len; if (b1 < (l0 + l1 * e) * r || b1 > (h0 + h1 * e) * r) continue; }
      if (cut && CUT[1] * (x - OX) + CUT[2] * (y + 0.5) + CUT[3] * (z0 + z) < CUT[4]) continue;
      const g = b1 * q, m = t < 0 ? 0 : t > len ? 1 : t / len, tx = sx + ox * m, ty = sy + oy * m, tz = sz + oz * m, rx = a1 * ex + g * fx, ry = a1 * ey + g * fy, rz = a1 * ez + g * fz;
      const h = a1 * a1 * (ga + ha * m) + b1 * b1 * (gb + hb * m) + rx * tx + ry * ty + rz * tz;
      Q[0] = z0 + z; Q[1] = rx - h * tx; Q[2] = ry - h * ty; Q[3] = rz - h * tz;
      keep(y * W + x, id, gr, melt, dim);
      if (x < u0) u0 = x; if (x > u1) u1 = x; if (y < v0) v0 = y; if (y > v1) v1 = y;
    }
    if (u1 >= 0) touch(u0, v0, u1, v1);
  }

  /**
   * An oval mass round node a: its half widths along axis 1 and axis 2, and r3 across both.
   * @param {number} a @param {number} r3 @param {number} id @param {number} gr @param {number} [melt] @param {number} [dim]
   */
  function oval(a, r3, id, gr, melt = 0, dim = 0) {
    const A = a * NF, x0 = N[A], y0 = N[A + Y], z0 = N[A + Z];
    let ex = N[A + EX], ey = N[A + 6], ez = N[A + 7], m = 1 / (Math.sqrt(ex * ex + ey * ey + ez * ez) || 1); ex *= m; ey *= m; ez *= m;
    let fx = N[A + FX], fy = N[A + 9], fz = N[A + 10]; const d = fx * ex + fy * ey + fz * ez; fx -= d * ex; fy -= d * ey; fz -= d * ez; m = 1 / (Math.sqrt(fx * fx + fy * fy + fz * fz) || 1); fx *= m; fy *= m; fz *= m;
    const gx = ey * fz - ez * fy, gy = ez * fx - ex * fz, gz = ex * fy - ey * fx, i1 = 1 / N[A + RA], i2 = 1 / N[A + RB], i3 = 1 / r3;
    const hx = Math.sqrt((ex / i1) ** 2 + (fx / i2) ** 2 + (gx * r3) ** 2), hy = Math.sqrt((ey / i1) ** 2 + (fy / i2) ** 2 + (gy * r3) ** 2), least = N[A + LO], most = N[A + UP], cut = CUT[0] !== 0, link = N[A + TX] !== 0 || N[A + 15] !== 0 || N[A + 16] !== 0, held = under;
    // (the rim of a link lies deep in the cloth: it covers nothing that comes up nearer)
    if (link) under = 0;
    const xa = Math.max(1, Math.floor(OX + x0 - hx)), xb = Math.min(W - 2, Math.ceil(OX + x0 + hx)), ya = Math.max(1, Math.floor(y0 - hy)), yb = Math.min(H - 2, Math.ceil(y0 + hy));
    const az = ez * i1, bz = fz * i2, cz = gz * i3, aa = az * az + bz * bz + cz * cz;
    let u0 = W, v0 = H, u1 = -1, v1 = -1;
    for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
      const px = x - OX - x0, py = y + 0.5 - y0, a0 = (px * ex + py * ey) * i1, b0 = (px * fx + py * fy) * i2, c0 = (px * gx + py * gy) * i3;
      const bb = a0 * az + b0 * bz + c0 * cz, di = bb * bb - aa * (a0 * a0 + b0 * b0 + c0 * c0 - 1);
      if (di < 0) continue;
      const z = (Math.sqrt(di) - bb) / aa, a1 = (a0 + az * z) * i1, b1 = b0 + bz * z, c1 = (c0 + cz * z) * i3;
      // (on a link of a chain the open part is an angle, as on the pieces it joins; on a mass by itself, a plane)
      if (link ? b1 * b1 * (b1 < 0 ? -1 : 1) < least * Math.abs(least) * (1 - (c0 + cz * z) ** 2) || b1 * b1 * (b1 < 0 ? -1 : 1) > most * Math.abs(most) * (1 - (c0 + cz * z) ** 2) : b1 < least || b1 > most) continue;
      if (cut && CUT[1] * (x - OX) + CUT[2] * (y + 0.5) + CUT[3] * (z0 + z) < CUT[4]) continue;
      const b2 = b1 * i2;
      Q[0] = z0 + z; Q[1] = a1 * ex + b2 * fx + c1 * gx; Q[2] = a1 * ey + b2 * fy + c1 * gy; Q[3] = a1 * ez + b2 * fz + c1 * gz;
      keep(y * W + x, id, gr, melt, dim);
      if (x < u0) u0 = x; if (x > u1) u1 = x; if (y < v0) v0 = y; if (y > v1) v1 = y;
    }
    under = held; if (u1 >= 0) touch(u0, v0, u1, v1);
  }

  /**
   * A place on the skin of the chain of nodes a … e: `s` 0..1 along it, `th` round it (0 on the side of axis 2, + toward axis 1)
   * → P[0..2] the place, P[3] how much its skin faces the viewer (−1..1)
   */
  function surf(/** @type {number} */ a, /** @type {number} */ e, /** @type {number} */ s, /** @type {number} */ th, /** @type {Float64Array} */ P) {
    let i = a; while (i < e - 1 && N[(i + 1) * NF + SV] < s) i++;
    const A = i * NF, B = A + NF, s0 = N[A + SV], s1 = N[B + SV], t = s1 > s0 ? (s - s0) / (s1 - s0) : 0, dx = N[B] - N[A], dy = N[B + Y] - N[A + Y], dz = N[B + Z] - N[A + Z], len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    Q[4] = dx / len; Q[5] = dy / len; Q[6] = dz / len; square(A);
    const c = Math.cos(th) * (N[A + RB] + (N[B + RB] - N[A + RB]) * t), d = Math.sin(th) * (N[A + RA] + (N[B + RA] - N[A + RA]) * t);
    P[0] = N[A] + dx * t + Q[10] * c + Q[7] * d; P[1] = N[A + Y] + dy * t + Q[11] * c + Q[8] * d; P[2] = N[A + Z] + dz * t + Q[12] * c + Q[9] * d;
    P[3] = Q[12] * Math.cos(th) + Q[9] * Math.sin(th);
    return P;
  }

  /**
   * A crease or a line drawn on a group: 1 px wide through n places (x, y, z after each other in P), `from` … `to` steps darker (or
   * lighter) from its first place to its last. Only px of that group that lie no nearer than the line itself take it.
   * lit 1: the px beside it on the side of the light, one step lighter: a fold with an edge.
   */
  function stroke(/** @type {ArrayLike<number>} */ P, /** @type {number} */ n, /** @type {number} */ gr, /** @type {number} */ from, /** @type {number} */ to, lit = 0, slack = 2.5) {
    const sx = L[3] > 0.35 ? 1 : L[3] < -0.35 ? -1 : 0, sy = L[4] > 0.35 ? 1 : L[4] < -0.35 ? -1 : 0;
    for (let k = 0; k + 1 < n; k++) {
      const x0 = col(P[k * 3]), y0 = Math.floor(P[k * 3 + 1]), z0 = P[k * 3 + 2], x1 = col(P[k * 3 + 3]), y1 = Math.floor(P[k * 3 + 4]), dz = P[k * 3 + 5] - z0, dx = x1 - x0, dy = y1 - y0, m = Math.max(dx < 0 ? -dx : dx, dy < 0 ? -dy : dy, 1), tall = Math.abs(dy) > Math.abs(dx);
      for (let q = k ? 1 : 0; q <= m; q++) {
        const x = x0 + rnd((dx * q) / m), y = y0 + rnd((dy * q) / m), c = y * W + x;
        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || GR[c] !== gr || ZB[c] > z0 + (dz * q) / m + slack) continue;
        const v = Math.round(from + ((to - from) * (k + q / m)) / (n - 1));
        if (v < 0 ? v < ST[c] : v > ST[c] && ST[c] >= 0) ST[c] = v;
        if (lit) { const j = tall ? c + (sx || 1) : c + sy * W; if (GR[j] === gr && ST[j] === 0) ST[j] = 1; }
      }
    }
  }

  /** a line of px of a part of its own (a strap, a seam in another colour) through n places in P, `wide` px across, on px of the groups below `most` */
  function ribbon(/** @type {ArrayLike<number>} */ P, /** @type {number} */ n, /** @type {number} */ id, /** @type {number} */ step, /** @type {number} */ wide, /** @type {number} */ most, side = 1, slack = 3) {
    for (let k = 0; k + 1 < n; k++) {
      const x0 = col(P[k * 3]), y0 = Math.floor(P[k * 3 + 1]), z0 = P[k * 3 + 2], dx = col(P[k * 3 + 3]) - x0, dy = Math.floor(P[k * 3 + 4]) - y0, dz = P[k * 3 + 5] - z0, m = Math.max(dx < 0 ? -dx : dx, dy < 0 ? -dy : dy, 1), tall = Math.abs(dy) > Math.abs(dx);
      for (let q = k ? 1 : 0; q <= m; q++) for (let w = 0; w < wide; w++) {
        const x = x0 + rnd((dx * q) / m) + (tall ? w * side : 0), y = y0 + rnd((dy * q) / m) + (tall ? 0 : w), c = y * W + x;
        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || GR[c] === 0 || GR[c] >= most || ZB[c] > z0 + (dz * q) / m + slack) continue;
        G.part[c] = id; steps.cells[c] = step;
      }
    }
  }

  // ===================================================================================================
  // from normals to steps
  // ===================================================================================================

  /**
   * The steps of every px. K: per part id, 4 numbers each: how much light (share of the brightest) makes one step up, two steps
   * up, where the shade starts and where the deep shade does.
   * @param {{ K: Float64Array, jump: number, reach: number, isle: number, form: boolean, side: number, soft: Uint8Array, calm?: number }} o jump: px of depth that part two
   *   masses · reach: px a thrown shade is looked for · isle: a tone of fewer px than this goes under · side: 1, or −1 for a figure that is mirrored · soft: ids whose shade stays shallow (a hand) · calm: groups from here on
   *   are left as they are by the clean-up (256)
   */
  const RX = new Int32Array(64), RY = new Int32Array(64), RZ = new Float64Array(64);
  function tone(o) {
    const x0 = box[0], x1 = box[2], y0 = box[1], y1 = box[3], lx = L[0], ly = L[1], lz = L[2], K = o.K, jump = o.jump, part = G.part, cells = steps.cells;
    if (x1 < x0) return;
    specks();
    const sx = L[3] > 0.3 ? 1 : L[3] < -0.3 ? -1 : 0, sy = L[4] > 0.3 ? 1 : L[4] < -0.3 ? -1 : 0;
    // the way toward the light, px by px
    let rays = 0; for (let q = 2; q <= o.reach && rays < RX.length; q += q < 8 ? 1 : 2) { RX[rays] = rnd(L[3] * q); RY[rays] = rnd(L[4] * q); RZ[rays++] = L[5] * q; }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const c = y * W + x, id = ID[c]; T2[c] = 0;
      if (id === 0) { CK[c] = 0; continue; }
      let st = 0;
      if (o.form) {
        const m = Math.sqrt(NX[c] * NX[c] + NY[c] * NY[c] + NZ[c] * NZ[c]) || 1, d = (NX[c] * lx + NY[c] * ly + NZ[c] * lz) / m, k = id * 4;
        st = d > K[k + 1] ? 2 : d > K[k] ? 1 : d > K[k + 2] ? 0 : d > K[k + 3] ? -1 : -2;
        // what stands between this px and the light
        if (d > K[k + 3]) for (let q = 0, z = ZB[c] + 1.2; q < rays; q++) {
          const xx = x + RX[q], yy = y + RY[q];
          if (xx < x0 || yy < y0 || xx > x1 || yy > y1) break;
          const j = yy * W + xx;
          if (ID[j] !== 0 && ZB[j] > z + RZ[q]) { st = st > 0 ? -1 : st - 1; break; }
        }
      }
      // the line a nearer mass draws on what lies behind it: strong where it stands toward the light, soft on the other side
      const z = ZB[c] + jump, a = c + (sx || 1), b = c + (sy || -1) * W, e = c - (sx || 1), f = c - (sy || -1) * W;
      if ((ID[a] && ZB[a] > z) || (ID[b] && ZB[b] > z)) st -= 2; else if ((ID[e] && ZB[e] > z) || (ID[f] && ZB[f] > z)) st -= 1;
      else if (parted(c, a) || parted(c, b) || parted(c, e) || parted(c, f)) st -= 1;
      if (o.soft[id] && st < -1) st = -1;
      st -= DP[c];
      TN[c] = st; CK[c] = (id << 5) + st + 16;
    }
    // as a drawing has them: no lone px, no teeth along an edge
    let n = 0; const most = o.calm ?? 256;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x, own = CK[i]; if (own === 0 || GR[i] >= most || (CK[i - 1] === own && CK[i + 1] === own && CK[i - W] === own && CK[i + W] === own)) continue; const c = calm(i); if (c !== own) { QU[n] = i; TO[n++] = c; } }
    for (let q = 0; q < n; q++) CK[QU[q]] = TO[q];
    const m = n; n = 0;
    for (let q = 0; q < m; q++) for (let e = 0; e < 9; e++) { const i = QU[q] + (e < 8 ? n8[e] : 0); if (CK[i] !== 0 && GR[i] < most) { const c = calm(i); if (c !== CK[i]) { QU[m + n] = i; TO[m + n++] = c; } } if (m + n >= QU.length) break; }
    for (let q = m; q < m + n; q++) CK[QU[q]] = TO[q];
    islands(o.isle, most);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const c = y * W + x; if (ID[c] === 0 || part[c] !== ID[c]) continue;
      let v = (CK[c] & 31) - 16 + ST[c];
      // where two fingers touch, a line: after the clean-up, which would take it for a tooth
      if (GR[c] >= HANDED && (split(GR[c], GR[c + o.side]) || split(GR[c], GR[c + W]))) v -= v > 0 ? v + 1 : 1;
      cells[c] = v;
    }
  }
  /** two groups of one hand */
  const split = (/** @type {number} */ g, /** @type {number} */ j) => j !== g && j >> 3 === g >> 3;
  /** px j belongs to a mass of a higher group that does not go on smoothly from px c: the line between them is c's */
  function parted(/** @type {number} */ c, /** @type {number} */ j) {
    const d = ZB[j] - ZB[c];
    if (GR[j] <= GR[c] || GR[j] >= HANDED || d < -3) return false;
    const m = Math.sqrt((NX[c] * NX[c] + NY[c] * NY[c] + NZ[c] * NZ[c]) * (NX[j] * NX[j] + NY[j] * NY[j] + NZ[j] * NZ[j])) || 1;
    return d > 1.2 || NX[c] * NX[j] + NY[c] * NY[j] + NZ[c] * NZ[j] < 0.72 * m;
  }
  /** what px i shows when it goes with the 8 round it: what most of them are, if it is alone or on a tooth of an edge; only the tone may change, not the part */
  function calm(/** @type {number} */ i) {
    const c = CK[i], own = c >> 5;
    let like = 0, near = 0; for (let q = 0; q < 8; q++) { const d = CK[i + n8[q]]; if (d === c && ++like > 3) return c; if (d >> 5 === own) near++; }
    // (with one like it, five of the eight must agree on another tone: one of those is among the first four)
    if (like > 0) {
      if (near > 5) for (let q = 0; q < 4; q++) { const d = CK[i + n8[q]]; if (d === c || d >> 5 !== own) continue; let m = 0; for (let e = 0; e < 8; e++) if (CK[i + n8[e]] === d) m++; if (m >= 5) return d; }
      return c;
    }
    let n = 0, best = 0, alt = 0;
    for (let q = 0; q < 8; q++) {
      const d = CK[i + n8[q]];
      if (d >> 5 !== own) continue;
      n++;
      if (d === c || d === alt) continue;
      let m = 0; for (let e = 0; e < 8; e++) if (CK[i + n8[e]] === d) m++;
      if (m > best || (m === best && d < alt)) { best = m; alt = d; }
    }
    return alt !== 0 && n > 2 ? alt : c;
  }
  /** small islands of a tone in another of the same part go under; two lone px at an edge stay */
  function islands(/** @type {number} */ isle, /** @type {number} */ most) {
    // (what changes is written at the end: an island must not be judged by what became of the one before it)
    const half = QU.length >> 1; let m = 0;
    for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) {
      const i = y * W + x, c = CK[i];
      if (c === 0 || T2[i] !== 0 || GR[i] >= most) continue;
      let n = 1, at = 0, alt = 0, out = 0, large = false;
      QU[0] = i; T2[i] = 2;
      while (at < n && !large) {
        const g = QU[at++];
        for (let q = 0; q < 4; q++) {
          const j = g + n8[q], d = CK[j];
          if (d === c) { if (T2[j] === 1) { large = true; break; } if (T2[j] === 0) { T2[j] = 2; QU[n++] = j; if (n >= isle) { large = true; break; } } }
          else if (d >> 5 === c >> 5) { const a = Math.abs(d - c), e = Math.abs(alt - c); if (alt === 0 || a < e || (a === e && d < alt)) alt = d; } else out++;
        }
      }
      if (large) { for (let q = 0; q < n; q++) T2[QU[q]] = 1; continue; }
      if (alt !== 0 && out < n) for (let q = 0; q < n; q++) { QU[half + m] = QU[q]; TO[m++] = alt; }
    }
    for (let q = 0; q < m; q++) CK[QU[half + q]] = TO[q];
  }
  /** specks: a px or two of a part in the middle of another, or a tooth one row high on the edge between them, go with it; one to four that touch nothing else are no part of a body */
  function specks() {
    let m = 0;
    for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) {
      const i = y * W + x, part = G.part, own = ID[i];
      if (own === 0 || part[i] !== own || GR[i] >= HANDED) continue;
      const d0 = ID[i - W]; if (d0 === own && (ID[i - 1] === own || ID[i + 1] === own)) continue;
      if (d0 !== 0 && d0 !== own && ID[i + W] === d0 && part[i - W] === d0 && part[i + W] === d0 && GR[i] < CLOTH && GR[i - W] < CLOTH && GR[i + W] < CLOTH) {
        let n = 1; for (let s = -1; s < 2; s += 2) for (let j = i + s; n < 3 && ID[j] === own && ID[j - W] === d0 && ID[j + W] === d0; j += s) n++;
        if (n < 3) { QU[m] = i; TO[m++] = i - W; continue; }
      }
      let like = 0, best = 0, to = -1;
      for (let q = 0; q < 8 && like < 2; q++) if (ID[i + n8[q]] === own) like++;
      if (like > 1) continue;
      for (let q = 0; q < 8; q++) {
        const j = i + n8[q], d = ID[j]; if (d === 0 || d === own || part[j] !== d || GR[j] >= HANDED) continue;
        let k = 0; for (let e = 0; e < 8; e++) if (ID[i + n8[e]] === d) k++;
        if (k > best || (k === best && (d < ID[to] || (d === ID[to] && ZB[j] > ZB[to])))) { best = k; to = j; }
      }
      if (best >= 5) { QU[m] = i; TO[m++] = to; }
    }
    for (let q = 0; q < m; q++) { const i = QU[q], j = TO[q]; ID[i] = G.part[i] = ID[j]; GR[i] = GR[j]; ZB[i] = ZB[j]; NX[i] = NX[j]; NY[i] = NY[j]; NZ[i] = NZ[j]; DP[i] = DP[j]; ST[i] = 0; }
    for (let y = box[1]; y <= box[3]; y++) for (let x = box[0]; x <= box[2]; x++) {
      const i = y * W + x, part = G.part;
      if (ID[i] === 0 || part[i] !== ID[i]) continue;
      if (part[i - 1] !== 0 && part[i + 1] !== 0 && part[i - W] !== 0 && part[i + W] !== 0) continue;
      let k = 0; for (let q = 0; q < 8 && k < 4; q++) if (part[i + n8[q]] !== 0) k++;
      if (k > 3) continue;
      let n = 1, at = 0; QU[0] = i;
      while (at < n && n < 5) { const g = QU[at++]; for (let q = 0; q < 8; q++) { const j = g + n8[q]; if (part[j] === 0) continue; let had = part[j] !== ID[j]; if (had) n = 9; for (let e = 0; e < n && !had; e++) had = QU[e] === j; if (!had) QU[n++] = j; } }
      if (n < 5) for (let q = 0; q < n; q++) { part[QU[q]] = 0; ID[QU[q]] = 0; GR[QU[q]] = 0; }
    }
  }
  return M;
}
