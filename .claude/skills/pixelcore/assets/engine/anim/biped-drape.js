// @ts-check
// Cloth that hangs round the solid body (biped-solid.js), from the shoulders or from the waist: one mass with a lit side and a
// shade side, folds that fall to the hem, its dark inside where it opens, and a swing of its own. From 14 to 60 px, any yaw.
//
//   const R = createBody({ built: onTwo(), size: 40, colors: { skin: SKIN, top: SHIRT, legs: JEANS, wool: WOOL },
//     row: { drape: { ramp: 'wool', length: 'knee', open: 0.2, hood: 'up' } } });
//   // live, every tick before build(): x, y is where the root is drawn
//   R.drape.step(dt, x, y, life.wind);
//   // where the way is a function of time, and in a loop of T seconds:
//   R.drape.loopAt(t, T, (t, out) => { out[0] = x(t); out[1] = y(t); out[2] = yaw(t); }, { wind: life.wind });
//   R.build(); R.draw(r, x, y);
//
// With neither it hangs still, or trails and swings with the step while legs is 'walk'. steady() says another pace.
//
// IN THE ROW, drape: { … }
//   ramp      the cloth, dark to light, or its name in colors: 3 steps are enough, 5 give it a lit side and folds with a light edge
//   inside    a ramp, its name or a colour: what shows where it opens (default: the darkest step, darker)
//   from      'shoulders' (default) or 'waist'
//   length    'hip', 'knee' (default), 'floor', or how high the hem hangs over the ground, share of H
//   width 1   how wide it falls: 0.7 close, 1.4 full
//   open 0    how far the front stands open, share of the way round: 0 closed, 0.15 a gap that shows what is worn under it, 0.5
//             it hangs behind the shoulders and leaves the arms free
//   hood      'up' or 'down', in the cloth
//   sleeves 0 depth of the mouth of its sleeves, share of the body (true: 0.17): they fall from a raised arm. 0: no sleeves, the arms
//             are under the cloth while they hang, and come out from under it when a hand has something to do
//   folds     how many run round it (default: by its size)          trim  a colour for a line over the hem and along the opening
//
// R.drape
//   step(dt, x, y, wind)        one tick: it lags behind a start, a stop and a turn (pose.yaw), swings past and settles
//   loopAt(t, T, path, o)       the same as a function of time: path(t, out) writes x, y and, if it turns, yaw into out. It is asked for
//                               the 1.2 s before t, so it has to know times below 0; the cloth closes where the path does. T 0: no loop.
//                               o: { wind, pushes: [{ t, x, y }] }
//   push(x, y)                  live: a gust, a blast, a passing cart, px a second. It throws the cloth that way and lifts it
//   steady(pace, wind)          the cloth of somebody who has kept a pace for a while: heights of the body a second, along the heading
//   still()                     back to where it hangs (a cut, a new place)
//   wind: life.wind, any object with at(x, y), or a number: −1 a fresh wind to the left, 1 to the right
//
// Limits: one garment on a body · it is drawn from what the pose says of legs and arms, cloth does not lie on the ground or on a seat ·
// a push from below or above only lifts it.
// Deterministic; loopAt depends on nothing but its arguments. No allocation after createBody.

const TAU = Math.PI * 2;
/** how high a hem of that name hangs, share of H */
const LENGTHS = /** @type {Record<string, number>} */ (Object.freeze({ hip: 0.4, knee: 0.24, floor: 0.025 }));
/** loopAt looks back so many samples, so far apart */
const BACK = 20, GAP = 0.06;

/** a repeatable number 0..1 @param {number} k */
const dice = (k) => { const s = Math.sin(k * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => (v < a ? a : v > b ? b : v);
/** x, at most m, and near 0 as it is @param {number} x @param {number} m */
const soft = (x, m) => m * Math.tanh(x / m);
const turnOf = (/** @type {number} */ a) => a - TAU * Math.round(a / TAU);

/**
 * @typedef {Object} DrapeOptions   the head of this file
 * @property {ArrayLike<number>} ramp
 * @property {ArrayLike<number> | number} [inside]
 * @property {'shoulders' | 'waist'} [from]
 * @property {'hip' | 'knee' | 'floor' | number} [length]
 * @property {number} [width]
 * @property {number} [open]
 * @property {'up' | 'down'} [hood]
 * @property {number | boolean} [sleeves]
 * @property {number} [folds]
 * @property {number} [trim]
 */
/** @typedef {number | { at: (x: number, y: number) => number } | null | undefined} DrapeWind */

/**
 * The cloth of one solid body. createSolid makes it and calls its painters; R.drape is `cloth.motion`.
 * @param {DrapeOptions} d @param {any} K what the body lends it: sizes, V (its frame), project, put, has, bar, bent, knee, trunk
 */
export function createDrape(d, K) {
  if (!d.ramp || !d.ramp.length) throw new Error('onTwo: drape needs a ramp');
  const { H, b, bw, V, XY, P3, project, put, has, bar, bent, knee, hh, flat } = K;
  const C = 0, S = 1, F = 2;
  const waist = d.from === 'waist', width = d.width ?? 1, open = clamp(d.open ?? 0, 0, 0.75), sleeve = d.sleeves === true ? 0.17 : +(d.sleeves ?? 0);
  const share = typeof d.length === 'number' ? d.length : LENGTHS[d.length ?? 'knee'];
  if (share === undefined) throw new Error(`onTwo: drape length '${d.length}': 'hip', 'knee', 'floor' or a share of H`);
  const topV = (waist ? 0.57 : 0.848) * b, hem0 = Math.max(0.5, share * H), L = Math.max(4, topV - hem0), len = L / b;
  const thick = Math.max(0.5, 0.016 * b), LEGR = 0.046 * b;
  /** 1 from 26 px on, 0 at 14: a small one opens less, and stands a px wider where the arms are before it, or there would be too little of it left */
  const SMALL = clamp((H - 14) / 12, 0, 1);
  // half widths: at the top it lies on the body, at the hem it stands off
  const zTop = waist ? 0.1 * b * bw : (sleeve ? 0.128 : open > 0.4 ? 0.14 : 0.152) * b * bw, uTop = waist ? 0.07 * b : 0.088 * b;
  const zHem = zTop + (0.045 + 0.1 * len) * b * width * (waist ? 1.6 : 1) + (open > 0.4 ? 1.2 * (1 - SMALL) : 0), uHem = uTop + (0.055 + 0.11 * len) * b * width * (waist ? 1.6 : 1);
  const N = d.folds ?? clamp(Math.round((TAU * zHem) / (H < 26 ? 5.6 : 6.8)), 5, 18), FOLD = TAU / N;
  const JIT = Float64Array.from({ length: N }, (_, k) => (dice(k) - 0.5) * 0.36), FROM = Float64Array.from({ length: N }, (_, k) => 0.1 + 0.45 * dice(k + 40));
  /** rows under the root (somebody who rides): index = row + LOW */
  const LOW = Math.ceil(0.4 * H), ROWS = Math.ceil(H * 1.35) + 6 + LOW;
  const CU = new Float64Array(ROWS), CZ = new Float64Array(ROWS), AU = new Float64Array(ROWS), AZ = new Float64Array(ROWS), GAPS = new Float64Array(ROWS);
  const LF = new Float64Array(ROWS), LB = new Float64Array(ROWS), LN = new Float64Array(ROWS), LZ = new Float64Array(ROWS);
  const PX = new Float64Array(8), PY = new Float64Array(8);
  /** near and far: the knee in the picture (x, depth, height), then the hip, then how hard the knee stands against the cloth, 0..1 */
  const LEG = new Float64Array(16);
  /** the arms under the cloth, near and far: elbow side of the shoulder (x, height), wrist (x, height), which way is out, 1 = there is one to show */
  const ARM = new Float64Array(12);
  /** @type {any} */ let G = null; let SH = new Int8Array(0);
  /** the light, the folds and the hem of every px of cloth, in steps of its ramp: the figure adds them (its parts' `cells`) */
  const steps = { cells: SH };
  // what the pose and the wind make of it now: hem offset forward and across, twist, flare, ripple, its phase, top height, drop, hem, light
  const W = new Float64Array(16), QU = 0, QZ = 1, TW = 2, FL = 3, RA = 4, RP = 5, TV = 6, DROP = 7, HEM = 8, LX = 9, TU = 10, REACH = 11, LEE = 12;
  const light = K.light, lx = light[0] / Math.hypot(light[0], light[1], 0.6);

  // ---- how it moves ----------------------------------------------------------------------------------------------------
  const f = clamp(1.25 * Math.sqrt(0.5 / Math.max(0.12, L / H)), 0.9, 1.9), om = TAU * f, ze = 0.4, omd = om * Math.sqrt(1 - ze * ze);
  const omT = TAU * 1.5, zeT = 0.38, omTd = omT * Math.sqrt(1 - zeT * zeT), omF = TAU * 1.5, zeF = 0.7, omFd = omF * Math.sqrt(1 - zeF * zeF);
  const DRAG = 0.19, WIND = 2.1, LATE = 0.8, SPIN = 0.045;
  const pulse = (/** @type {number} */ t, /** @type {number} */ z, /** @type {number} */ w, /** @type {number} */ wd) => (t < 0 ? 0 : (Math.exp(-z * w * t) * Math.sin(wd * t)) / wd);
  const slope = (/** @type {number} */ t, /** @type {number} */ z, /** @type {number} */ w, /** @type {number} */ wd) => Math.exp(-z * w * t) * (Math.cos(wd * t) - ((z * w) / wd) * Math.sin(wd * t));
  const kernel = (/** @type {(t: number) => number} */ fn, unit = false) => { const k = Float64Array.from({ length: BACK }, (_, i) => fn((i + 0.5) * GAP) * GAP); if (unit) { const s = k.reduce((a, v) => a + v, 0); for (let i = 0; i < BACK; i++) k[i] /= s; } return k; };
  const KD = kernel((t) => pulse(t, ze, om, omd), true), KT = kernel((t) => slope(t, zeT, omT, omTd)), KS = kernel((t) => pulse(t, zeT, omT, omTd), true), KF = kernel((t) => pulse(t, zeF, omF, omFd), true);
  /** the state: offset of the hem on the floor (right, toward the viewer) and its speed, twist, flare, and where it was */
  const Q = new Float64Array(14), X = 0, Y = 1, VX = 2, VY = 3, T = 4, VT = 5, E = 6, VE = 7, PH = 8, AM = 9, X0 = 10, Y0 = 11, YAW0 = 12, OM0 = 13;
  const OUT = new Float64Array(3), M = new Float64Array([NaN, 0, 0]), PACE = 0, BLOW = 1, HOW = 2, OLD = new Float64Array(3);   // HOW 0: by the pose, 1: step or loopAt
  const floor = Math.max(0.35, K.slant || 0.5);
  const blowAt = (/** @type {DrapeWind} */ w, /** @type {number} */ x, /** @type {number} */ y) => (w === undefined || w === null ? 0 : typeof w === 'number' ? w : w.at(x, y));
  const lean = (/** @type {number} */ v) => L * Math.tanh(DRAG * v);                         // v heights a second of air that passes
  const yawNow = () => { const p = K.pose; return p.yaw === p.yaw ? p.yaw : p.turn < 0 ? Math.PI : 0; };
  const motion = {
    still() { Q.fill(0); M[HOW] = 0; M[PACE] = NaN; M[BLOW] = 0; Q[X0] = NaN; },
    /** @param {number} pace @param {DrapeWind} [wind] */
    steady(pace, wind) { M[HOW] = 0; M[PACE] = pace; M[BLOW] = blowAt(wind, 0, 0); },
    /** @param {number} x @param {number} y */
    push(x, y) { Q[VX] += x; Q[VY] += y / floor; Q[VE] += (5 * Math.hypot(x, y)) / H; if (!M[HOW]) { M[HOW] = 1; Q[X0] = NaN; } },
    /** @param {number} dt @param {number} x @param {number} y @param {DrapeWind} [wind] */
    step(dt, x, y, wind) {
      const yaw = yawNow();
      if (Q[X0] !== Q[X0] || !M[HOW]) { M[HOW] = 1; Q[X0] = x; Q[Y0] = y; Q[YAW0] = yaw; Q[OM0] = 0; }
      if (!(dt > 0)) return;
      let vx = (x - Q[X0]) / dt, vy = (y - Q[Y0]) / dt / floor, spin = turnOf(yaw - Q[YAW0]) / dt; const far = 12 * H;
      if (vx * vx + vy * vy > far * far) vx = vy = 0;            // a jump to another place is not a gust
      Q[X0] = x; Q[Y0] = y; Q[YAW0] = yaw;
      Q[VT] -= LATE * (spin - Q[OM0]); Q[OM0] = spin;
      const w = blowAt(wind, x, y) * WIND, ex = lean(w - vx / H), ey = lean(-vy / H), ef = 1.15 * (1 - Math.exp(-SPIN * spin * spin));
      const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
      for (let k = 0; k < n; k++) {
        Q[VX] += (om * om * (ex - Q[X]) - 2 * ze * om * Q[VX]) * h; Q[X] += Q[VX] * h; Q[VY] += (om * om * (ey - Q[Y]) - 2 * ze * om * Q[VY]) * h; Q[Y] += Q[VY] * h;
        Q[VT] += (omT * omT * (-0.045 * spin - Q[T]) - 2 * zeT * omT * Q[VT]) * h; Q[T] += Q[VT] * h; Q[VE] += (omF * omF * (ef - Q[E]) - 2 * zeF * omF * Q[VE]) * h; Q[E] += Q[VE] * h;
      }
      Q[PH] += dt * 1.6; Q[PH] -= Math.floor(Q[PH]); Q[AM] += (Math.min(1, Math.abs(w - vx / H) * 0.3) - Q[AM]) * Math.min(1, dt * 5);
    },
    /**
     * @param {number} t @param {number} len seconds of the loop; 0: no loop @param {(t: number, out: Float64Array) => any} path
     * @param {{ wind?: DrapeWind, pushes?: ReadonlyArray<{ t: number, x: number, y?: number }> }} [o]
     */
    loopAt(t, len, path, o) {
      const yaw = yawNow(), a = Q; M[HOW] = 1; a[X] = a[Y] = a[T] = a[E] = 0;
      OUT[0] = OUT[1] = 0; OUT[2] = yaw; path(t, OUT); const x = OUT[0], y = OUT[1]; OLD[0] = x; OLD[1] = y; OLD[2] = OUT[2]; let v0 = 0;
      for (let k = 0; k < BACK; k++) {
        OUT[0] = OUT[1] = 0; OUT[2] = yaw; path(t - (k + 1) * GAP, OUT);
        const dx = OLD[0] - OUT[0], dy = OLD[1] - OUT[1], dw = OLD[2] - OUT[2], spin = (dw - TAU * Math.round(dw / TAU)) / GAP, far = 12 * H; OLD[0] = OUT[0]; OLD[1] = OUT[1]; OLD[2] = OUT[2];
        let vx = dx / GAP, vy = dy / GAP / floor; if (vx * vx + vy * vy > far * far) vx = vy = 0;
        if (k === 0) v0 = vx;
        a[X] += KD[k] * L * Math.tanh((-DRAG * vx) / H); a[Y] += KD[k] * L * Math.tanh((-DRAG * vy) / H);
        a[T] -= LATE * KT[k] * spin + 0.045 * KS[k] * spin; a[E] += KF[k] * 1.15 * (1 - Math.exp(-SPIN * spin * spin));
      }
      const w = blowAt(o && o.wind, x, y) * WIND; a[X] += lean(w - v0 / H) - lean(-v0 / H);
      const P = o && o.pushes;
      if (P) for (let k = 0; k < P.length; k++) {
        const p = P[k]; let q = t - p.t; if (len > 0) q -= len * Math.floor(q / len);
        if (q < 0 || q > 3) continue;
        const h = pulse(q, ze, om, omd), py = p.y ?? 0; a[X] += h * p.x; a[Y] += (h * py) / floor; a[E] += (5 * pulse(q, zeF, omF, omFd) * Math.hypot(p.x, py)) / H;
      }
      const n = len > 0 ? Math.max(1, Math.round(len * 1.6)) / len : 1.6; a[PH] = t * n - Math.floor(t * n); a[AM] = Math.min(1, Math.abs(w - v0 / H) * 0.3);
      a[X0] = NaN;
    },
    /** how the hem lies now: right and toward the viewer, px; twist, radians; flare 0..1 */
    hem: Q,
  };
  motion.still();

  /** the state in the body's own frame @param {any} p the pose */
  function resolve(p) {
    let x = Q[X], y = Q[Y], tw = Q[T], fl = Q[E], amp = Q[AM], ph = Q[PH];
    const c = V[C], s = V[S], walks = p.legs === 'walk';
    if (!M[HOW]) {
      const pace = M[PACE] === M[PACE] ? M[PACE] : walks ? 0.9 : 0, w = M[BLOW] * WIND, vx = pace * c * V[F], vy = pace * s;
      x = lean(w - vx); y = lean(-vy); tw = 0; fl = 0; amp = Math.min(1, Math.abs(w - vx) * 0.3); ph = p.stride * 2 - Math.floor(p.stride * 2);
    }
    let u = V[F] * x * c + y * s, z = y * c - V[F] * x * s;
    if (walks) { u += 0.028 * L * Math.sin(TAU * (2 * p.stride + 0.05)); z += 0.035 * L * Math.sin(TAU * (p.stride + 0.2)); }
    W[LX] = lx * V[F];                                          // (the light is the screen's: a figure that turns left turns its cloth, not the sun)
    const m = Math.hypot(u, z), k = m > 1e-6 ? soft(m, 0.8 * L) / m : 1;
    W[QU] = u * k; W[QZ] = z * k; W[TW] = soft(tw, 0.9) * (V[F] < 0 ? -1 : 1); W[FL] = Math.min(1.25, Math.max(-0.1, fl)); W[RA] = amp; W[RP] = ph; W[REACH] = m * k;
    W[LEE] = Math.atan2(z, u);
  }

  // ---- its shape: an ellipse for every row, that holds the body and lags --------------------------------------------------
  /** what lies under the cloth, from place U[0..2] (u, z, v) to U[3..5], U[6] and U[7] thick: the rows it reaches */
  const U = new Float64Array(8);
  const under = () => {
    const n = Math.max(3, Math.ceil((Math.abs(U[3] - U[0]) + Math.abs(U[5] - U[2])) / 1.3));
    for (let k = 0; k <= n; k++) {
      const t = k / n, u = U[0] + (U[3] - U[0]) * t, z = U[1] + (U[4] - U[1]) * t, v = U[2] + (U[5] - U[2]) * t, r = U[6] + (U[7] - U[6]) * t, e1 = Math.min(ROWS - 1, Math.floor(v + r - 0.5) + LOW);
      for (let j = Math.max(0, Math.ceil(v - r - 0.5) + LOW); j <= e1; j++) {
        const dv = j - LOW + 0.5 - v, e = Math.sqrt(Math.max(0, r * r - dv * dv));
        if (u + e > LF[j]) LF[j] = u + e; if (u - e < LB[j]) LB[j] = u - e; if (z + e > LN[j]) LN[j] = z + e; if (z - e < LZ[j]) LZ[j] = z - e;
      }
    }
  };
  /**
   * The arm from U[0..2] to U[3..5] again, now that the rows are there: seen on a slant it can be out of an ellipse that is as long and as
   * wide as it asked for. The side it is on goes out to hold it, the other stays. Not where the garment stands open. @param {number} shut
   */
  const hold = (shut) => {
    const n = Math.max(3, Math.ceil(Math.abs(U[5] - U[2]) * 1.5)), lo = Math.max(0, Math.floor(W[HEM]) - 1 + LOW);
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      for (let e = -1; e < 2; e++) {                             // (three rows, or it would come to a point)
        const j = Math.floor(U[2] + (U[5] - U[2]) * t) + LOW + e; if (j < lo || j >= ROWS) continue;
        const r = U[6] + (U[7] - U[6]) * t + thick - 0.4 * e * e, au = (LF[j] - LB[j]) / 2, az = (LN[j] - LZ[j]) / 2, u = (U[0] + (U[3] - U[0]) * t - (LF[j] + LB[j]) / 2) / au, z = (U[1] + (U[4] - U[1]) * t - (LN[j] + LZ[j]) / 2) / az, m = Math.sqrt(u * u + z * z);
        const more = (m + r / Math.max(au, az) - 1) / 2, du = u / Math.max(0.01, m), dz = z / Math.max(0.01, m); if (more <= 0 || (!shut && du > 0.35)) continue;
        LF[j] += more * au * (1 + du); LB[j] -= more * au * (1 - du); LN[j] += more * az * (1 + dz); LZ[j] -= more * az * (1 - dz);
      }
    }
  };
  /** an arm to U, its upper or its lower half @param {any} J @param {Float64Array} Zs @param {number} i @param {number} lower */
  const armTo = (J, Zs, i, lower) => {
    U[0] = lower ? J.elU[i] : J.shU[i]; U[1] = Zs[i + 2 * lower]; U[2] = lower ? J.elV[i] : J.shV[i]; U[3] = lower ? J.handU[i] : J.elU[i]; U[4] = Zs[2 + i + 2 * lower]; U[5] = lower ? J.handV[i] : J.elV[i];
    U[6] = (lower ? 0.034 : 0.036) * b; U[7] = (lower ? 0.04 : 0.034) * b;
  };
  /** 1: this arm hangs under the cloth, 2: and all of it, the cloth being closed; 0: it does not @param {any} J @param {any} p @param {number} i */
  const covered = (J, p, i) => (!waist && !sleeve && (open < 0.4 || V[S] < -0.3) && p.hands[2 * i] !== p.hands[2 * i] && J.handV[i] > W[HEM] - 0.12 * b ? (open < 0.04 && J.handV[i] > W[HEM] + 0.05 * b ? 2 : 1) : 0);

  /** the rows of this pose @param {any} grid @param {any} p @param {any} J @param {Float64Array} Zs @param {number} br */
  function shape(grid, p, J, Zs, br) {
    G = grid; if (SH.length !== G.w * G.h) SH = steps.cells = new Int8Array(G.w * G.h); else SH.fill(0);
    resolve(p);
    bent(0, topV + br); const topU = P3[0], tv = P3[2], hv = V[K.HV], hu = V[K.LEAN] * hv;
    // the cloth keeps its length: what goes out to the side comes off its height
    const fl = Math.max(0, W[FL]), hemZ = zHem * (1 + 0.95 * fl), hemU = uHem * (1 + 0.95 * fl), out = Math.max(0, hemZ - zHem) * 0.8, slant = Math.hypot(W[REACH], out);
    const drop = Math.max(0.35 * L, Math.sqrt(Math.max(0, L * L - slant * slant * 0.8))), hem = Math.max(p.legs === 'ride' ? 2 - LOW : Math.min(hem0, 0.5), tv - drop);
    W[TV] = tv; W[TU] = topU; W[HEM] = hem; W[DROP] = Math.max(1, tv - hem);
    LF.fill(-1e6); LB.fill(1e6); LN.fill(-1e6); LZ.fill(1e6);
    if (p.legs !== 'none') for (let i = 0; i < 2; i++) {
      knee(J, i); const s = i ? -1 : 1, hz = s * 0.05 * b * Math.sqrt(bw) + V[K.SHIFT], ku = P3[0], kz = P3[1], kv = P3[2];
      LEG[i * 8] = ku * V[C] - kz * V[S]; LEG[i * 8 + 1] = ku * V[S] + kz * V[C]; LEG[i * 8 + 2] = kv; LEG[i * 8 + 3] = hu * V[C] - hz * V[S]; LEG[i * 8 + 4] = hu * V[S] + hz * V[C]; LEG[i * 8 + 5] = hv;
      U[0] = hu; U[1] = hz; U[2] = hv; U[3] = ku; U[4] = kz; U[5] = kv; U[6] = 0.05 * b; U[7] = 0.042 * b; under();
      U[0] = ku; U[1] = kz; U[2] = kv; U[3] = J.footU[i]; U[4] = Zs[6 + i]; U[5] = J.footV[i] + 0.06 * b; U[6] = 0.042 * b; U[7] = 0.034 * b; under();
    }
    ARM.fill(0);
    if (!waist && H >= 24) for (let i = 0; i < 2; i++) if (covered(J, p, i) && Math.abs(V[S]) * (i ? -1 : 1) + 0.9 * V[C] * (i ? -1 : 1) > -0.95) {
      const o = i * 6; project(J.shU[i], Zs[i], J.shV[i]); ARM[o] = XY[0]; ARM[o + 1] = XY[1] - 0.06 * b; project(J.elU[i], Zs[2 + i], J.elV[i]); ARM[o + 2] = XY[0]; project(J.handU[i], Zs[4 + i], J.handV[i]); ARM[o + 2] = (ARM[o + 2] + XY[0]) / 2; ARM[o + 3] = XY[1] + 0.02 * b;
      ARM[o + 4] = (i ? 1 : -1) * V[S] >= 0 ? 1 : -1; ARM[o + 5] = Math.abs(V[S]) > 0.6 || i === 0 ? 1 : 0;
    }
    if (!waist) for (let i = 0; i < 2; i++) if (covered(J, p, i)) { armTo(J, Zs, i, 0); under(); armTo(J, Zs, i, 1); under(); }
    const bowed = Math.max(0.01, tv - hv), curve = 1.5 - 0.4 * Math.min(1, W[REACH] / (0.5 * L)), lo = Math.max(0, Math.floor(hem) - 1 + LOW), hi = Math.min(ROWS - 1, Math.ceil(tv) + LOW);
    const shut = open < 0.04 ? 1 : 0, wide = waist ? 1.05 : 1.05 + 0.4 * Math.min(1, Math.max(0, (len - 0.35) / 0.4)) * (1 - Math.min(1, W[REACH] / (0.4 * L)));
    for (let j = lo; j <= hi; j++) {
      const v = j - LOW + 0.5, s = Math.min(1, Math.max(0, (tv - v) / W[DROP])), up = Math.min(1, Math.max(0, (v - hv) / bowed)), v0 = up > 0 ? K.hipV + up * (topV - K.hipV) : v;
      K.TR[0] = v0; const q = K.trunkAt(), cu = hu + (topU - hu) * up + q[2] * (up > 0 ? 1 : 0), o = Math.pow(s, curve), du = W[QU] * o, dz = W[QZ] * o + V[K.SHIFT] * (up > 0 ? 0.6 : 1);
      // round the shoulders it follows them, under them it falls straight to its hem
      const near = waist ? 1e6 : (topV - v0) * 1.9 + 0.052 * b, z = Math.max(q[0] + thick, Math.min(near, zTop + (hemZ - zTop) * Math.pow(s, wide))), u = Math.max(q[1] + thick, Math.min(near, uTop + (hemU - uTop) * Math.pow(s, wide)));
      let uf = Math.max(cu + u + du, cu + q[1] + thick), ub = Math.min(cu - u + du, cu - q[1] - thick), zn = Math.max(z + dz, q[0] + thick), zf = Math.min(-z + dz, -q[0] - thick), gap = 0;
      // a knee that comes forward pushes the cloth out, or the two edges apart
      if (shut) uf = Math.max(uf, LF[j] + thick); else gap = Math.min(1, Math.max(0, (LF[j] - uf) / (0.14 * b)));
      ub = Math.min(ub, LB[j] - thick); zn = Math.max(zn, LN[j] + thick); zf = Math.min(zf, LZ[j] - thick);
      LF[j] = uf; LB[j] = ub; LN[j] = zn; LZ[j] = zf; GAPS[j] = gap;
    }
    if (!waist) for (let i = 0; i < 2; i++) if (covered(J, p, i)) { armTo(J, Zs, i, 0); hold(shut); armTo(J, Zs, i, 1); hold(shut); }
    // cloth has no corners: over a knee it runs taut, under it it falls back slowly
    for (let j = lo + 1; j <= hi; j++) { LF[j] = Math.max(LF[j], LF[j - 1] - 0.95); LB[j] = Math.min(LB[j], LB[j - 1] + 0.95); LN[j] = Math.max(LN[j], LN[j - 1] - 1.1); LZ[j] = Math.min(LZ[j], LZ[j - 1] + 1.1); }
    for (let j = hi - 1; j >= lo; j--) { LF[j] = Math.max(LF[j], LF[j + 1] - 0.4); LB[j] = Math.min(LB[j], LB[j + 1] + 0.4); LN[j] = Math.max(LN[j], LN[j + 1] - 0.4); LZ[j] = Math.min(LZ[j], LZ[j + 1] + 0.4); GAPS[j] = Math.max(GAPS[j], GAPS[j + 1] - 0.08); }
    for (let j = lo; j <= hi; j++) { CU[j] = (LF[j] + LB[j]) / 2; AU[j] = (LF[j] - LB[j]) / 2; CZ[j] = (LN[j] + LZ[j]) / 2; AZ[j] = (LN[j] - LZ[j]) / 2; }
    if (p.legs !== 'none') for (let i = 0; i < 2; i++) {
      const o = i * 8, j = Math.min(hi, Math.max(lo, Math.floor(LEG[o + 2]) + LOW)), hw = Math.max(0.5, Math.hypot(AU[j] * V[C], AZ[j] * V[S])), t = Math.min(1, Math.max(-1, (LEG[o] - CU[j] * V[C] + CZ[j] * V[S]) / hw));
      LEG[o + 6] = LEG[o + 2] > hem ? Math.min(1, Math.max(0, (LEG[o + 1] + LEGR + 0.065 * b - CU[j] * V[S] - CZ[j] * V[C] - Math.hypot(AU[j] * V[S], AZ[j] * V[C]) * Math.sqrt(1 - t * t)) / (0.04 * b))) : 0;
    } else LEG[6] = LEG[14] = 0;
    for (let j = 0; j < lo; j++) { CU[j] = CU[lo]; AU[j] = AU[lo]; CZ[j] = CZ[lo]; AZ[j] = AZ[lo]; GAPS[j] = GAPS[lo]; }
  }

  // ---- its px -----------------------------------------------------------------------------------------------------------
  const cell = (/** @type {number} */ i, /** @type {number} */ j) => (G.oy - j) * G.w + G.ox + V[F] * i;
  /** acos in 512 steps */
  const ACOS = Float64Array.from({ length: 514 }, (_, k) => Math.acos(clamp(k / 256 - 1, -1, 1)));
  const trim = d.trim ?? -1, WAVE = H >= 20 ? 1 : 0.4;
  /** in one row: the px of each leg that stands against the cloth, 1 above its knee, 2 below, 0 none; and the fold beside each arm under it */
  const AT = new Float64Array(4), HERE = new Uint8Array(4), BROAD = new Float64Array(2);

  /**
   * The cloth of one side, px by px: near, the outside that faces us; else the inside of the far half.
   * A px at t (−1..1 across the row) lies at the place eta round the body, 0 in front, a quarter turn at the near side.
   * @param {boolean} near
   */
  function side(near) {
    const ids = K.ids, c = V[C], s = V[S], id = near ? ids.drape : ids.lining, trimId = ids.trim, bend = Math.max(K.slant, 0.1), lit = flat ? 0 : 1, few = d.ramp.length < 5, sun = W[LX], dir = sun < 0 ? 1 : -1;
    const tv = W[TV], hem = W[HEM], flare = Math.max(0, W[FL]), wave = (0.35 + 0.05 * b * flare + 0.03 * b * W[RA]) * WAVE, wph = 1.3 + (W[RA] > 0.05 ? TAU * W[RP] : 0), lift = W[REACH] * 0.4, lee = W[LEE], hemTop = hem + lift + wave + 2.2;
    const ahead = Math.min(1.4, Math.max(-0.6, -W[QU] / (0.4 * L))), wide = Math.PI * open * (0.7 + 0.3 * SMALL) * (1 + (ahead > 0 ? 1.15 : 0.55) * ahead), offTurn = open > 0.05 ? -0.3 * c * SMALL : 0, top = Math.ceil(tv) - 1, sign = near ? 1 : -1, most = Math.max(Math.PI * open, 1.7);     // (wind opens it to the side and no further: seen from there it flies as a whole cloth, not as a strip)
    const lowest = Math.max(1 - LOW, Math.floor(hem - bend * 0.3 * b)), hi = Math.min(ROWS - 1 - LOW, Math.ceil(tv) + 1), stride = G.w, f = V[F];
    for (let j = lowest; j <= hi; j++) {
      const at = Math.min(j, top) + LOW, cu = CU[at], cz = CZ[at], ac = AU[at] * c, as = AZ[at] * s, bs = AU[at] * s, bc = AZ[at] * c;
      const mx = cu * c - cz * s, md = cu * s + cz * c, hw = Math.sqrt(ac * ac + as * as), hd = Math.sqrt(bs * bs + bc * bc), del = Math.atan2(as, ac), curl = j < tv - 0.12 * b ? bend : 0;
      const v0 = j + 0.5 + curl * md, S1 = Math.min(1, Math.max(0, (tv - v0) / W[DROP])), tw = W[TW] * S1, low = v0 < hemTop, half = Math.max(0.5, hw);
      let gapHere = 0;
      if (open > 0) { gapHere = wide * (0.3 + 0.7 * Math.min(1, S1 * 1.6)) + 0.45 * GAPS[at]; gapHere = Math.min(gapHere, S1 < 0.03 ? 0.35 : most); }
      let any = 0;
      if (near && H >= 22) for (let k = 0; k < 2; k++) {
        const o = k * 8, up = j + 0.5 - LEG[o + 2]; HERE[k] = 0;
        if (LEG[o + 6] > 0.2 && up > -0.24 * b && up < 0.18 * b) {     // from the knee up a light that narrows, from the knee down a fold
          const t = Math.min(1, (LEG[o + 5] - j - 0.5) / Math.max(0.5, LEG[o + 5] - LEG[o + 2])); HERE[k] = up < -0.03 * b ? 2 : 1; any = 1;
          AT[k] = up < 0 ? LEG[o] : LEG[o + 3] + (LEG[o] - LEG[o + 3]) * t; BROAD[k] = LEGR * LEG[o + 6] * (up > 0 ? 1.05 - (4.4 * up) / b : 0.6);
        }
        const m = k * 6; HERE[2 + k] = 0;
        if (ARM[m + 5] && j + 0.5 >= ARM[m + 3] && j + 0.5 <= ARM[m + 1]) { HERE[2 + k] = ARM[m + 4] > 0 ? 1 : 2; AT[2 + k] = ARM[m] + ((ARM[m + 2] - ARM[m]) * (ARM[m + 1] - j - 0.5)) / Math.max(1, ARM[m + 1] - ARM[m + 3]); any = 1; }
      }
      const row = (G.oy - j) * stride + G.ox, i1 = Math.floor(mx + hw + 0.02);
      for (let i = Math.ceil(mx - hw - 0.02); i <= i1; i++) {
        let t = (i - mx) / half; t = t < -1 ? -1 : t > 1 ? 1 : t;
        const r = Math.sqrt(1 - t * t), at0 = (t + 1) * 256, k0 = at0 | 0, arc = ACOS[k0] + (ACOS[k0 + 1] - ACOS[k0]) * (at0 - k0);
        const v = v0 + sign * curl * hd * r; if (v > tv + 0.3) continue;
        let eta = sign * arc - del - tw; eta -= TAU * Math.round(eta / TAU);
        let foot = 99;
        if (low) { const e = Math.cos(eta - lee); foot = v - hem - (e > 0 ? e * e * lift : 0) - wave * Math.sin(3 * eta + wph); if (foot < (near ? 0 : 1)) continue; }
        let gap = 9;
        if (gapHere > 0) { gap = eta - offTurn; gap -= TAU * Math.round(gap / TAU); gap = gap < 0 ? -gap : gap; if (gap < gapHere) continue; }
        let q = 0;
        if (near) {
          // the light: from one side, and from above on the shoulders
          if (lit) { const m = sun * t + 0.74 * r + (S1 < 0.16 ? 0.12 : 0); q = m > 0.86 ? 1 : m < 0.02 && !few ? -2 : m < 0.42 ? -1 : 0; }
          let press = 0;
          if (any) {
            // a leg that stands against the cloth: light on it, a fold beside it and down from the knee; a fold along an arm under it
            for (let k = 0; k < 2 && !press; k++) if (HERE[k]) { const e = (i - AT[k]) * dir; if (HERE[k] === 1 && e > -BROAD[k] && e <= Math.max(0.5 - BROAD[k], BROAD[k] * 0.35)) press = 1; else if (HERE[k] === 1 ? e > LEGR && e <= LEGR + 1 : e > 0 && e <= 1) press = -1; }
            for (let k = 2; k < 4 && !press; k++) if (HERE[k]) { const e = (i - AT[k]) * (HERE[k] === 1 ? 1 : -1); if (e < -0.045 * b && e >= -0.045 * b - 1) press = -1; }
          }
          if (press) q = lit ? Math.max(-2, Math.min(1, q + press)) : press < 0 ? -1 : 0;
          else {
            // folds: dark where the cloth goes in, on some a light edge beside it on the side of the light
            const room = FOLD * hw * r;
            if (room > 2.4) {
              const at1 = eta / FOLD, k = Math.round(at1), kk = ((k % N) + N) % N;
              if (S1 > FROM[kk]) { const dd = (at1 - k - JIT[kk]) * room; if (dd > -0.5 && dd <= 0.5) q -= 1; else if (lit && kk % 3 === 0 && room > 3.6 && S1 > FROM[kk] + 0.15 && dd * dir > 0.5 && dd * dir <= 1.5 && q > -2) q += 1; }
            }
          }
          if (gapHere > 0 && (gap - gapHere) * Math.max(1, hw * 0.8) < 1.1) q = trim >= 0 && H >= 18 ? 9 : lit ? Math.max(q, 1) : 0;
          if (foot < 1) q = trim >= 0 && H < 24 ? 9 : lit ? Math.min(q - 1, -1) : -1; else if (trim >= 0 && foot < 2 && H >= 24) q = 9;
        } else if (foot < 2.2) q = 1;
        if (q === 9) { put(i, j, trimId); q = 0; } else put(i, j, id);
        SH[row + f * i] = q;
      }
    }
    // a corner of the hem that hangs by nothing goes
    if (near) for (let j = Math.min(hi, Math.ceil(hemTop)); j >= lowest; j--) {
      const row = (G.oy - j) * stride + G.ox, at = Math.min(j, top) + LOW, mx = CU[at] * c - CZ[at] * s, hw = Math.hypot(AU[at] * c, AZ[at] * s);
      for (let i = Math.ceil(mx - hw - 0.02); i <= Math.floor(mx + hw + 0.02); i++) { const k = row + f * i; if ((G.part[k] === id || G.part[k] === trimId || G.part[k] === ids.lining) && !G.part[k - 1] && !G.part[k + 1] && !G.part[k - stride]) G.part[k] = 0; }
    }
  }

  /** a filled polygon of n places PX, PY (px of the picture, y up); its px take q steps @param {number} n @param {number} id @param {number} q @param {number} [over] only on px of this part */
  function poly(n, id, q, over = 0) {
    let a = 1e9, e = -1e9; for (let k = 0; k < n; k++) { a = Math.min(a, PY[k]); e = Math.max(e, PY[k]); }
    for (let j = Math.ceil(a - 0.5); j <= Math.floor(e - 0.5); j++) {
      const y = j + 0.5; let x0 = 1e9, x1 = -1e9;
      for (let k = 0, m = n - 1; k < n; m = k++) if (PY[k] > y !== PY[m] > y) { const x = PX[k] + ((PX[m] - PX[k]) * (y - PY[k])) / (PY[m] - PY[k]); if (x < x0) x0 = x; if (x > x1) x1 = x; }
      for (let i = Math.round(x0 + 0.01); i <= Math.round(x1 - 0.01); i++) if (!over || has(i, j) === over) { put(i, j, id); SH[cell(i, j)] = q; }
    }
  }

  /** the way a px of the hood or a sleeve faces, −1..1 across and up */
  const FACE = new Float64Array(2);
  /** the step it takes in the light */
  const toneAt = () => {
    if (flat) return 0;
    const nx = FACE[0], ny = FACE[1], m = W[LX] * nx + 0.74 * Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)) + 0.3 * ny;
    return m > 0.86 ? 1 : m < -0.06 ? -2 : m < 0.36 ? -1 : 0;
  };
  const paint = (/** @type {number} */ i, /** @type {number} */ j, /** @type {number} */ id, /** @type {number} */ q) => { put(i, j, id); SH[cell(i, j)] = q; };

  /**
   * The hood. Up: round the head, open to the face with a dark rim, and down into the shoulders. Down: a roll round the neck that hangs
   * between the shoulder blades. @param {number} mid middle of the head, px @param {number} base its lowest row @param {number} wide its px across
   */
  function hood(mid, base, wide) {
    const ids = K.ids, c = Math.cos(V[K.HY]), s = Math.sin(V[K.HY]), sh = V[S];
    if (d.hood === 'up') {
      const more = H >= 34 ? 1.5 : H >= 20 ? 1 : 0.5, rx = wide / 2 + more, ry = hh / 2 + more * 0.7, cx = mid - 0.09 * hh * c, cy = base + hh / 2 + 0.15, low = Math.max(1 - LOW, Math.floor(W[TV] - 0.075 * b)), lw = low + LOW;
      const mx = CU[lw] * V[C] - CZ[lw] * sh, hw = Math.hypot(AU[lw] * V[C], AZ[lw] * sh);
      for (let j = low; j <= Math.ceil(cy + ry); j++) {
        const y = (j + 0.5 - cy) / ry, fall = Math.min(1, Math.max(0, (cy - j - 0.5) / Math.max(1, cy - low))), k = fall * fall * (3 - 2 * fall);
        const x = cx + (mx - cx) * k, half = y > 0 ? rx * Math.pow(Math.max(0, 1 - Math.pow(y, 2.4)), 0.42) : rx + (hw - rx) * Math.max(0, k * 1.15 - 0.15);
        for (let i = Math.ceil(x - half); i <= Math.floor(x + half); i++) {
          const nx = (i - cx) / rx, ny = Math.min(1, Math.max(-1, y)), nd = Math.sqrt(Math.max(0, 1 - Math.min(1, nx * nx + ny * ny * 0.8))), front = nx * c + nd * s;
          if (y > -0.95 && y < 0.62 && front > 0.5 - 0.12 * y && Math.abs(i - mid) <= wide / 2) { if ((front < 0.68 - 0.12 * y && (y > 0.2 || H >= 30)) || (H > 80 && !has(i, j))) paint(i, j, ids.lining, 0); continue; }   // (a large face is narrower than the opening: its inside shows)
          FACE[0] = Math.min(1, Math.max(-1, nx * 0.95)); FACE[1] = Math.min(0.8, Math.max(-0.5, y * 0.8)); paint(i, j, ids.drape, toneAt() - (y < -0.9 && front > 0.3 ? 1 : 0));
        }
      }
      return;
    }
    const back = sh < 0.35, e = W[TV] + 0.035 * b, low = back ? 0.17 * b : 0.075 * b, half = Math.hypot(0.105 * b * sh, 0.085 * b * V[C]), shift = -0.05 * b * V[C];
    for (let j = Math.floor(e - low); j <= Math.floor(e); j++) {
      const y = (e - j - 0.5) / low, h = half * Math.sqrt(Math.max(0, 1 - Math.pow(Math.min(1, Math.max(0, y)), 2.6))) * (y < 0.12 ? 0.8 : 1);
      for (let i = Math.round(mid + shift - h); i <= Math.round(mid + shift + h); i++) {
        const nx = (i - mid - shift) / Math.max(1, half); if (sh > 0.35 && Math.abs(nx) < 0.42 - 0.3 * y) continue;
        FACE[0] = nx; FACE[1] = 0.4 - y * 0.6; paint(i, j, ids.drape, (Math.abs(i - mid - shift) > h - 0.9 && y > 0.3) || j < e - low + 1 ? -1 : toneAt());
      }
    }
  }

  const A = new Float64Array(8), B = new Float64Array(5);
  /** the px of an arm's joints: shoulder, elbow, hand → A @param {any} J @param {Float64Array} Zs @param {number} i */
  const joints = (J, Zs, i) => {
    project(J.shU[i], Zs[i], J.shV[i]); A[0] = XY[0]; A[1] = XY[1]; project(J.elU[i], Zs[2 + i], J.elV[i]); A[2] = XY[0]; A[3] = XY[1]; project(J.handU[i], Zs[4 + i], J.handV[i]); A[4] = XY[0]; A[5] = XY[1];
    project(J.chestU, 0, J.chestV); A[6] = XY[0]; A[7] = XY[1];
  };
  /** the shade an arm throws on the cloth it lies over @param {any} J @param {Float64Array} Zs @param {number} i */
  function creased(J, Zs, i) {
    const ids = K.ids; joints(J, Zs, i); const r = (sleeve ? 0.115 : 0.09) * b + 0.8;
    bar(A[0], A[1] - 0.8, A[2], A[3] - 0.8, r, r, ids.drapeDim, 1, ids.drape); bar(A[2], A[3] - 0.8, A[4], A[5] - 0.8, r, r * 0.8, ids.drapeDim, 1, ids.drape);
  }
  /**
   * The cloth on an arm that is not under it, over the arm as it was drawn: a sleeve with a wide mouth, or, without sleeves, the edge
   * of the garment that lies on the upper arm and falls from the elbow. @param {any} J @param {Float64Array} Zs @param {number} i @param {number} dark steps
   */
  function dress(J, Zs, i, dark) {
    joints(J, Zs, i);
    const id = K.ids.drape, out = A[0] >= A[6] ? 1 : -1, ex = A[2] - A[0], ey = A[3] - A[1], el = Math.max(0.01, Math.hypot(ex, ey)), away = Math.min(1, Math.max(0, 1 + ey / el));   // 0: the upper arm hangs, 1: level or higher
    const lit = flat ? 0 : dark ? -1 : 1, r = 0.058 * b + 0.3, side = A[0] - out * 0.05 * b, low = A[1] - (0.16 + 0.2 * away) * b;
    if (!sleeve) {
      if (open < 0.1) {                                        // nothing to come out through: it lies on the arm down to the wrist
        const hx = A[4] - A[2], hy = A[5] - A[3], x = A[2] + hx * 0.78, y = A[3] + hy * 0.78, fall = 0.075 * b;
        PX[0] = A[0]; PY[0] = A[1]; PX[1] = A[2]; PY[1] = A[3] - r; PX[2] = side; PY[2] = low; if (away > 0.35) poly(3, id, -1 - dark);
        PX[0] = A[2]; PY[0] = A[3] + r * 0.4; PX[1] = x; PY[1] = y + r * 0.5; PX[2] = x; PY[2] = y - fall; PX[3] = A[2]; PY[3] = A[3] - fall; poly(4, id, -1 - dark);
        bar(A[0], A[1], A[2], A[3], r * 2, r * 1.9, id, out, 0, 1); B[0] = A[0]; B[1] = A[1]; B[2] = A[2]; B[3] = A[3]; B[4] = r; tint(dark); bar(A[2], A[3], x, y, r * 1.8, r * 1.5, id); B[0] = A[2]; B[1] = A[3]; B[2] = x; B[3] = y; B[4] = r * 0.8; tint(dark);
        return;
      }
      if (away < 0.12) return;
      const k = 0.92, x = A[0] + ex * k, y = A[1] + ey * k, nx = -ey / el, ny = ex / el, u = ny < 0 ? -1 : 1, fall = (0.05 + 0.13 * Math.abs(ex / el)) * b;
      PX[0] = A[0] - ex * 0.1 + nx * u * r; PY[0] = A[1] - ey * 0.1 + ny * u * r; PX[1] = x + nx * u * r; PY[1] = y + ny * u * r; PX[2] = x - nx * u * r * 0.6; PY[2] = y - ny * u * r * 0.6 - fall; PX[3] = side; PY[3] = low;
      poly(4, id, -1 - dark); PX[2] = A[0] + ex * 0.5 - nx * u * 0.2; PY[2] = A[1] + ey * 0.5 - ny * u * 0.2; poly(3, id, lit - dark);
      return;
    }
    const hx = A[4] - A[2], hy = A[5] - A[3], hl = Math.max(0.01, Math.hypot(hx, hy)), fx = hx / hl, fy = hy / hl;
    // the side of the forearm its cloth hangs from: down, or away from the body when the arm is upright
    let nx = -fy, ny = fx; if (Math.abs(fx) > 0.35 ? ny > 0 : nx * out < 0) { nx = -nx; ny = -ny; }
    const wx = A[2] + hx * 0.84, wy = A[3] + hy * 0.84, upright = fy > 0 ? fy : 0, deep = sleeve * b * (1 + 0.75 * upright) * (0.4 + 0.6 * Math.min(1, Math.max(0, hl / (0.13 * b))));     // (an arm held out at us shows its mouth, not its length)
    // the lower end of its mouth, and of the cloth under the elbow: from an upright arm it falls outside, not lower than the elbow
    const kx = A[2] + nx * r, ky = A[3] + ny * r - (0.03 + 0.1 * upright) * b;
    const mx = wx + nx * deep * 0.42 * (1 - upright) + out * upright * deep * 0.5, my = Math.max(upright > 0.4 ? ky + 0.02 * b : -1e6, wy + ny * deep * 0.5 * (1 - upright) - deep * (fy < 0 ? 0.5 + 0.35 * fy : 0.5 + 0.3 * upright));
    if (away > 0.35) { PX[0] = A[0]; PY[0] = A[1] + r * 0.6; PX[1] = kx; PY[1] = ky; PX[2] = side; PY[2] = low; poly(3, id, -1 - dark); }
    PX[0] = A[2] - nx * r; PY[0] = A[3] - ny * r; PX[1] = wx - nx * r * 0.9; PY[1] = wy - ny * r * 0.9; PX[2] = mx; PY[2] = my; PX[3] = kx; PY[3] = ky; poly(4, id, -dark);
    // (at the shoulder it is as narrow as the shoulder, a little lower while the arm hangs, so the slope from the neck runs on into it)
    bar(A[0] + ex * 0.1 * (1 - away), A[1] + ey * 0.1 * (1 - away), A[2], A[3], r * 1.7, r * 2.1, id, out, 0, 1); B[0] = A[0]; B[1] = A[1]; B[2] = A[2]; B[3] = A[3]; B[4] = r; tint(dark);
    // the light on its upper edge, and the dark of its mouth
    PX[2] = A[2]; PY[2] = A[3]; PX[0] = A[2] - nx * r; PY[0] = A[3] - ny * r; PX[1] = wx - nx * r * 0.9; PY[1] = wy - ny * r * 0.9; poly(3, id, lit - dark);
    const g = H < 34 ? 1 : 1.6; bar(wx - nx * r * 0.6, wy - ny * r * 0.6, mx, my, g, g, K.ids.lining, out);
  }
  /** how far it is from a cell to something drawn, that way, 1 to 6, else 9 @param {number} i @param {number} j @param {number} di @param {number} dj */
  const wall = (i, j, di, dj) => { for (let k = 1; k < 7; k++) if (has(i + di * k, j + dj * k)) return k; return 9; };
  /** a slit between a sleeve and the cloth under it, 4 px wide at most, is cloth: round the joints of the arm in A @param {number} dark steps */
  const mend = (dark) => {
    const e = Math.ceil((0.05 + sleeve) * b), x0 = Math.round(Math.min(A[0], A[2], A[4])) - e, x1 = Math.round(Math.max(A[0], A[2], A[4])) + e, y0 = Math.floor(Math.min(A[1], A[3], A[5])) - e, y1 = Math.floor(Math.max(A[1], A[3], A[5])) + 1, tone = flat ? 0 : -1 - dark;
    let any = false;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      if (has(i, j)) continue;
      const e0 = wall(i, j, 0, 1); if (e0 > 6) continue; const e1 = wall(i, j, 0, -1); if (e1 > 6) continue; const e2 = wall(i, j, 1, 0); if (e2 > 6) continue; const e3 = wall(i, j, -1, 0);
      if (e3 > 6 || Math.min(Math.max(e0, e1), Math.max(e2, e3)) > 2) continue;
      // (and on down, where it is too long to see both its ends from one)
      let k = j; do paint(i, k--, K.ids.drape, tone); while (k > j - 7 && !has(i, k) && wall(i, k, 1, 0) < 3 && wall(i, k, -1, 0) < 3);
      any = true;
    }
    if (any) for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) if (!has(i, j) && has(i - 1, j) && has(i + 1, j) && has(i, j - 1) && has(i, j + 1)) paint(i, j, K.ids.drape, tone);     // (a px that was open to one side until its neighbour was mended)
  };
  /** the px of the last bar B[0..3], B[4] to either side, again in light and shade @param {number} dark steps */
  const tint = (dark) => {
    const x0 = B[0], y0 = B[1], x1 = B[2], y1 = B[3], r = B[4], id = K.ids.drape, n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5)), dx = x1 - x0, dy = y1 - y0, l = Math.max(0.01, Math.hypot(dx, dy));
    for (let k = 0; k <= n; k++) for (let e = -r - 0.4; e <= r + 0.4; e += 0.5) { const i = Math.round(x0 + (dx * k) / n - (dy / l) * e), j = Math.floor(y0 + (dy * k) / n + (dx / l) * e); if (has(i, j) === id) { FACE[0] = Math.min(0.95, Math.max(-0.95, (-(dy / l) * e) / r)); FACE[1] = Math.min(0.95, Math.max(-0.95, ((dx / l) * e) / r)); SH[cell(i, j)] = toneAt() - dark; } }
  };

  return {
    hood: d.hood ? hood : null, creased,
    /** @param {any} J @param {Float64Array} Zs @param {number} i @param {number} dark */
    dress(J, Zs, i, dark) { if (!waist && open < 0.4) { dress(J, Zs, i, dark); mend(dark); } },
    motion, shape, steps, covered, sleeve, waist,
    /** the pose whose yaw it follows @param {any} p */
    bind: (/** @type {any} */ p) => { K.pose = p; },
    inside: () => side(false),
    outside: () => side(true),
    /** what stands out of its frame: grid cells it needs, share of H */
    room: 0.55,
  };
}
