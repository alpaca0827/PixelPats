// @ts-check
// pathNet — WAYS THAT BRANCH: tunnels, streets, pipes, veins, tracks with points. Places by name, joined by curves; it knows the shortest way
// from one to another, and finds another when an edge is closed.
//
//   import { createPathNet } from './engine/pathNet.js';
//   const net = createPathNet({ nodes: { hole: [320, 90], fork: [310, 160], store: [180, 210] },
//     edges: [['hole', 'fork'], ['fork', 'store', [250, 170]]] });                      // [from, to, places its curve runs through …]
//   for (const e of net.edges) for (let i = 0; i < e.n; i++) carve(e.x[i], e.y[i], 7);    // paint what it is: a px of the curve each
//   createMembers({ go: walking({ on: { net, trips: [{ from: 'hole', to: 'store' }] } }) })   // many on it (members/walking.js)
//   createPath({ through: net.way('hole', 'store'), speed: 30 })                          // one thing that goes there and back (path.js)
//   net.close('fork', 'store');   net.open('fork', 'store');                              // a live crowd goes another way; net.rev counts
//
// HANDS OUT names, x, y of the nodes · edges: { a, b (its nodes), open, x, y, n, len, sx, sy (to the right of travel), head, face } ·
// leaving[node] · route(from, to): its edges as edge · 2 (+ 1 = backwards), [] = none · way(from, to): the line along it, corners rounded ·
// ways(to, next, far): for every node the edge that leads to `to`.
// LIMITS. A line made by way() stays as it was when an edge is closed later: ask again. Nothing is drawn: paint it by its edges.

import { takes } from './core/options.js';
import { curveThrough, lineFrom, straight, trackOf } from './path/shared.js';

/** @typedef {import('./path/shared.js').Track} Track @typedef {import('./path/shared.js').Line} Line
 * @typedef {Track & { a: number, b: number, open: boolean }} NetEdge */
/**
 * @typedef {Object} PathNet
 * @property {string[]} names            node names; a node is its index here
 * @property {Float32Array} x @property {Float32Array} y      the nodes
 * @property {NetEdge[]} edges           each with its curve sampled every px: x, y, n, len
 * @property {Int32Array[]} leaving      per node: the edges that leave it, as edge · 2 (+ 1 = backwards)
 * @property {number} rev                counts changes (open, close)
 * @property {(name: string | number) => number} node
 * @property {(a: string, b: string) => PathNet} close    nobody enters the edge between two nodes any more
 * @property {(a: string, b: string) => PathNet} open
 * @property {(to: number, next: Int16Array, far?: Float64Array) => Int16Array} ways   per node: the edge to take towards `to`, −1 = no way · far: gets the px
 * @property {(from: string | number, to: string | number) => number[]} route   the edges of the shortest way ([] = none)
 * @property {(from: string | number, to: string | number) => Line} way   the line along it, for createPath({ through })
 */

const OPTIONS = takes('createPathNet', 'nodes edges');

/**
 * Curved paths that branch (the header).
 * @param {{ nodes: Record<string, ArrayLike<number>>, edges: any[][] }} o
 * @returns {PathNet}
 */
export function createPathNet(o) {
  OPTIONS(o);
  const names = Object.keys(o.nodes), N = names.length;
  const node = (/** @type {string | number} */ q) => { const i = typeof q === 'number' ? q : names.indexOf(q); if (!(i >= 0 && i < N)) throw new Error(`createPathNet: no node "${q}"`); return i; };
  const nx = Float32Array.from(names, (k) => o.nodes[k][0]), ny = Float32Array.from(names, (k) => o.nodes[k][1]);
  const edges = o.edges.map(([from, to, ...via]) => {
    const a = node(from), b = node(to);
    return Object.assign(trackOf(curveThrough([[nx[a], ny[a]], ...via, [nx[b], ny[b]]], false), false), { a, b, open: true });
  });
  const leaving = names.map((_, i) => Int32Array.from(edges.flatMap((e, j) => [...(e.a === i ? [j * 2] : []), ...(e.b === i ? [j * 2 + 1] : [])])));
  const dist = new Float64Array(N), one = new Int16Array(N);
  const set = (/** @type {string} */ a, /** @type {string} */ b, /** @type {boolean} */ open) => {
    const i = node(a), j = node(b), hit = edges.filter((e) => (e.a === i && e.b === j) || (e.a === j && e.b === i));
    if (!hit.length) throw new Error(`createPathNet: no edge between "${a}" and "${b}"`);
    for (const e of hit) if (e.open !== open) { e.open = open; net.rev++; }
    return net;
  };
  /** @type {PathNet} */
  const net = {
    names, x: nx, y: ny, edges, leaving, rev: 0, node,
    close: (a, b) => set(a, b, false), open: (a, b) => set(a, b, true),
    ways(to, next, far = dist) {
      far.fill(Infinity); next.fill(-1); far[to] = 0;
      for (let go = true, k = 0; go && k < N; k++) {
        go = false;
        for (let j = 0; j < edges.length; j++) {
          const e = edges[j];
          if (!e.open) continue;
          if (far[e.b] + e.len < far[e.a]) { far[e.a] = far[e.b] + e.len; next[e.a] = j * 2; go = true; }
          if (far[e.a] + e.len < far[e.b]) { far[e.b] = far[e.a] + e.len; next[e.b] = j * 2 + 1; go = true; }
        }
      }
      return next;
    },
    route(from, to) {
      const goal = node(to), out = [];
      net.ways(goal, one);
      for (let i = node(from); i !== goal;) { const c = one[i]; if (c < 0) return []; out.push(c); i = c & 1 ? edges[c >> 1].a : edges[c >> 1].b; }
      return out;
    },
    way(from, to) {
      const route = net.route(from, to);
      if (!route.length) throw new Error(`createPathNet: no way from "${from}" to "${to}"`);
      return lineAlong(net, route);
    },
  };
  return net;
}

/** One smooth line along a route: its edges end to end, the corners at the nodes rounded. @param {PathNet} net @param {number[]} route @returns {Line} */
function lineAlong(net, route) {
  /** @type {number[]} */ const x = [], y = [];
  for (const c of route) {
    const e = net.edges[c >> 1];
    for (let i = x.length ? 1 : 0; i < e.n; i++) { const k = c & 1 ? e.n - 1 - i : i; x.push(e.x[k]); y.push(e.y[k]); }
  }
  const n = x.length, L = lineFrom(x[0], y[0], n), R = 4;
  for (let i = 1; i < n; i++) {
    const r = Math.min(R, i, n - 1 - i);
    let sx = 0, sy = 0;
    for (let j = i - r; j <= i + r; j++) { sx += x[j]; sy += y[j]; }
    straight(L, sx / (2 * r + 1), sy / (2 * r + 1), 1);
  }
  return L;
}
/** … as a track, for a crowd. @param {PathNet} net @param {number[]} route */
export const routeTrack = (net, route) => trackOf(lineAlong(net, route), false);

/** Where on the track of a route each of its edges starts and ends: from their middles, which rounded corners leave alone. @param {PathNet} net @param {number[]} route @param {Track} tr */
export function edgesOn(net, route, tr) {
  const all = route.reduce((s, c) => s + net.edges[c >> 1].len, 0), slack = 6 + route.length * 2;
  let sum = 0;
  return route.map((c) => {
    const e = net.edges[c >> 1], m = e.n >> 1, near = (sum + e.len / 2) * tr.len / all;
    let best = 0, bd = Infinity;
    for (let i = Math.max(0, Math.floor((near - slack) / tr.step)); i < tr.n && i * tr.step <= near + slack; i++) { const d = Math.hypot(tr.x[i] - e.x[m], tr.y[i] - e.y[m]); if (d < bd) { bd = d; best = i; } }
    const mid = best * tr.step + (e.x[m] - tr.x[best]) * tr.sy[best] - (e.y[m] - tr.y[best]) * tr.sx[best], s = mid - (c & 1 ? e.len - m * e.step : m * e.step);
    sum += e.len;
    return [s, s + e.len];
  });
}
