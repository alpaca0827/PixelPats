// @ts-check
// members/ranked — a way of members.js: IN GOOD ORDER BEHIND A LEADER: three to fifteen: geese, jets, ducklings, a convoy, riders in file.
//
//   const geese = life.add(createMembers({ go: ranked({ path: [[720, 120], [400, 92], [-110, 60]], speed: 66 }), count: 7, look: { body: BIRD, beat: 2.4 }, size: [3, 3] }));
//   createMembers({ go: ranked({ places: [[0, 0], [1, -1], [1, 1], [2, 0]], loose: 0 }), count: 4, look: JET })          // four in a diamond
//
// ranked({ ... })
//   path     [[x, y, depth?], …] px the leader takes, or what createPath() made; without one laps of the box · box [x, y, w, h] px · closed: it comes round
//            (an open path ends out of sight by the length of them all)
//   arms     2, the sides they line up on, 1 or 2 · angle 40 degrees off the line of flight: 0 one behind the other, 90 side by side
//   places   or a list of the places themselves, [back, side] in gaps, the leader first; more of them than it has: once more behind it
//   gap      8 px from one to the next · loose .3 of a gap: how far off its place each flies
//   lead     9 s, then another leads: he trades places with one of the two next to him (0 never; a loop has an even number of these changes, or none
//            when it is shorter than `lead`)
//   squash   .45, how high the level plane they fly in shows, seen at a slant (1 from above): a wedge that turns is seen from its side, then from in front
//   speed    20 px/s · roam 4 px each strays · wave 0 .. 1 (0): how much the gaps breathe, from the front to the back · period 10 s · phase
//
// How many: `count` (9). Each beats its wings in its own time.
// Rules (members/flock.js), what the kit can do (members/shared.js): as for every way that keeps a shape.

import { takes } from '../core/options.js';
import { GO, LENGTHS, PATH, PT, SIN, SM, SN, TAU, V_F1, V_LAP, V_OWN, V_T, eased, flock, pointsOf, stationsOf, told } from './shared.js';

const OPTIONS = takes('ranked', `${GO} path closed arms angle places loose gap lead squash`);
/** s from one change of the leader to the next (0 = none), and how many a loop has */
const EVERY = V_OWN, LEADS = V_OWN + 1;

/** In good order behind a leader (the header).
 * @param {{ box?: ArrayLike<number>, period?: number, phase?: number, wave?: number, roam?: number, speed?: number, path?: any, closed?: boolean, arms?: number,
 *   angle?: number, places?: ArrayLike<ArrayLike<number>>, loose?: number, gap?: number, lead?: number, squash?: number }} [o] */
export const ranked = (o = {}) => ({ ...o, lengths: LENGTHS, make: (/** @type {any} */ h, /** @type {any} */ q) => {
  OPTIONS(h);
  if (h.places && !h.places.length) throw new Error('ranked: places is a list of [back, side], the leader first');
  const path = pointsOf(h.path);
  return flock(h, q, { kind: 'ranked', count: 9, marks: path, form: (X) => order(h, path, h.closed ?? !path, X) });
} });

/** the places of n, [back, side] in gaps for each @param {any} h @param {number} n @returns {Float32Array} */
function seatsOf(h, n) {
  const list = h.places, arms = h.arms ?? 2, out = new Float32Array(n * 2), a = ((h.angle ?? 40) * Math.PI) / 180, deep = list ? 1 + Math.max(...Array.from(list, (/** @type {any} */ p) => p[0])) : 0;
  for (let k = 0; k < n; k++) {
    const r = Math.ceil(k / arms), p = list ? list[k % list.length] : [r * Math.cos(a), r * Math.sin(a) * (arms > 1 && k % 2 ? -1 : 1)];
    out[k * 2] = p[0] + deep * Math.floor(k / (list ? list.length : 1)); out[k * 2 + 1] = p[1];       // more than the list has: once more behind it
  }
  return out;
}

/**
 * The leader flies the path; each of the others is on the same way, as far behind him and beside him as its place says, so a wedge bends round a turn.
 * All of it is reckoned in the level plane they fly in, and `squash` is how high that shows. The gaps breathe (a wave from the front to the back), and
 * now and then the leader trades places with one of the two next to him, now one side, now the other.
 * @param {any} h @param {number[][] | null} path @param {boolean} closed @param {import('./shared.js').Flight} X @returns {import('./shared.js').Form}
 */
function order(h, path, closed, X) {
  const { N, UK, V, A, B, C, mx, my, bw, bh, speed, wave, phase, seed } = X, seats = seatsOf(h, N), gap = h.gap ?? 8 * UK, lead = h.lead ?? 9, squash = h.squash ?? 0.45;
  const { way, len: pathLen } = stationsOf((path ? path.map((p) => [p[0] - mx, p[1] - my, p[2] ?? 0.5])
    : Array.from({ length: 12 }, (_, i) => { const a = (TAU * i) / 12; return [bw * 0.42 * Math.cos(a), bh * (0.42 * -Math.sin(a)), 0.5 + 0.45 * Math.sin(a)]; })).map((p) => [p[0], p[1] / squash, p[2]]), closed);
  const hw = bw / 2, hh = bh / 2, loose = h.loose ?? 0.3;
  /** the place of member i after m trades. In a loop the second half of them takes the first back; three pairs of trades are none @param {number} i @param {number} m */
  const seat = (i, m) => {
    const all = V[LEADS];
    let s = i;
    if (i < 3) for (let j = all ? 0 : m - (m % 6); j < m; j++) { const q = N < 3 ? 1 : 1 + ((all ? Math.min(j, all - 1 - j) : j) + seed & 1); s = s === 0 ? q : s === q ? 0 : s; }
    return s;
  };
  /** where member i is, as members/shaped.js has it @param {number} _u @param {number} v @param {number} w @param {number} p @param {Float64Array} out @param {number} i */
  const team = (_u, v, w, p, out, i) => {
    const t = (p - phase) / V[V_F1], every = V[EVERY], c = seats;
    let back = c[i * 2], side = c[i * 2 + 1];
    if (i < 3 && every > 0 && N > 1) {
      const x = Math.max(0, t / every), m = Math.floor(x), a = seat(i, m) * 2, b = seat(i, m + 1) * 2;
      back = c[a]; side = c[a + 1];
      if (a !== b) {
        const h = Math.min(1.5 / every, 0.35), k = eased(0.5 - h, 0.5 + h, x - m), e = 0.35 * Math.sin(Math.PI * k), db = c[b] - back, ds = c[b + 1] - side;
        back += db * k - ds * e; side += ds * k + db * e;                                    // round each other, not through
      }
    }
    const far = Math.sqrt(back * back + side * side), sway = SIN[((2 * p - 0.13 * far) * SN) & SM];
    const along = gap * (back * (1 + 0.15 * wave * sway) + loose * (v - 0.5));
    const across = gap * (side * (1 + 0.2 * wave * SIN[((p - 0.09 * far + 0.3) * SN) & SM]) + loose * (w - 0.5 + 0.7 * SIN[((2 * p - 0.16 * far + 0.6) * SN) & SM]));
    const u = V[V_LAP] * t + phase - along / pathLen, q = (u - Math.floor(u)) * PATH, m = q | 0, f = q - m, e = m * PT, j = e + PT;
    const tx = way[e + 2] + (way[j + 2] - way[e + 2]) * f, ty = way[e + 3] + (way[j + 3] - way[e + 3]) * f;
    out[0] = (way[e] + (way[j] - way[e]) * f - ty * across) / hw; out[1] = (way[e + 1] + (way[j + 1] - way[e + 1]) * f + tx * across) * squash / hh;
    out[2] = way[e + 4] + (way[j + 4] - way[e + 4]) * f;
  };
  return {
    ...told(X, team, 'ranked'), hops: true, runs: true, len: pathLen, girth: gap * (1 + seats.reduce((m, s, k) => (k % 2 ? Math.max(m, Math.abs(s)) : m), 0)),
    sow(i, u, v, w) { A[i] = u; B[i] = v; C[i] = w; },
    rates(T, whole) {
      V[V_LAP] = whole(speed / Math.max(1, pathLen));
      V[LEADS] = T > 0 && lead > 0 ? 2 * Math.round(T / (2 * lead)) : 0;                     // even: the way back undoes the way out
      V[EVERY] = V[LEADS] ? T / V[LEADS] : T > 0 ? 0 : lead;
    },
  };
}
