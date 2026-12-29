// @ts-check
// perf — what a frame of a page costs in ms, apart from what the machine does besides (harness.mjs, shot.mjs --perf).
//
// requestAnimationFrame counts the frames that reached the screen: a slow page and a machine at work for somebody else
// look the same there (measured: a page of 1 ms a frame showed 10 fps while another program held the GPU). Here a frame
// is timed by hand: one tick, its drawing, then a wait until the GPU has finished it (a readPixels of the canvas, the
// only wait WebGL has). The machine is looked at by itself: how many frames a second it shows of the page at rest,
// with nothing to draw.
//
// Fresh visits of one page run the same ticks, so the lowest time of a tick over the visits is the page, and what the
// others took longer is the machine. Pages visited in turn meet the same machine: their difference holds on a busy one.
// Each such visit opens the page again: a scene that bakes for seconds takes that long three times or more.
//
// A difference under 1 ms is not told: one page of 0.7 ms read 0.6 to 1.6 ms from visit to visit on a quiet laptop,
// whose chips change their clock all the time. For the light passes of one page renderer.bench() goes finer.
//
// WHERE THE SCRIPT TIME GOES (kitVisit, scriptOf): one more visit in which every call the life managers make on a kit is
// timed, and the renderer's own begin() and end(). The kits are added up by `kind`; those that share their work (all that
// live/painted.js moves: `family: 'painted'`) by family, since the first one of a layer does it for all; one with a
// `name` stands by itself (life.add(createMembers({ ... })).name = 'bats'). The five dearest are told beside the frame's
// script time. What no kit and no renderer call took is the page's own code.

/** What counts as a busy machine: ms between two frames with nothing to draw, the slowest visit over the fastest. */
export const BUSY = Object.freeze({ idleMs: 18.5, apart: 1.5 });
/** The smallest difference between two pages that is told, in ms. */
export const TOLD_MS = 1;

/**
 * @typedef {{ first: number, ms: number[], page: number[], idleMs: number, quality?: string, load?: number }} PerfVisit
 *   first: the tick of ms[0] · ms: tick + frame + wait · page: the share before the wait (JS) · idleMs: between two
 *   frames of the page at rest · load: CPU load per core
 * @typedef {{ label: string, frames: number, p50Ms: number, p95Ms: number, pageMs: number, gpuMs: number, visits: number[], idleMs: number, load: number,
 *   slowest: { tick: number, ms: number }, quality?: string, less?: { ms: number, share: number, visits: number, sure: boolean }, script?: ScriptRow }} PerfRow
 *   pageMs, gpuMs: the medians of the two shares · visits: the p50 of each visit · less: how much cheaper than the first
 *   page (negative: dearer) and on how many visits; sure: by TOLD_MS or more, on four visits of five or more
 * @typedef {{ frames: number, ms: number, rows: { label: string, ms: number, of: Record<string, number> }[], renderer: number, lives: number }} KitVisit
 *   sums over all frames · of: how many kits of which kind · lives: life managers found in the page
 * @typedef {{ ms: number, kits: { label: string, ms: number, of: Record<string, number> }[], more: number, renderer: number, rest: number, lives: number }} ScriptRow
 *   ms a frame: the script's, of the dearest kits, of the kits not listed, of the renderer, of the page's own code
 */

/** @param {number[]} v @param {number} p 0..1 */
export function quantile(v, p) {
  if (!v.length) return 0;
  const s = Float64Array.from(v).sort(), i = (s.length - 1) * p, lo = Math.floor(i);
  return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo);
}

/** The mean of the middle half: as steady as the median, and finer than the 0.1 ms steps of the browser's clock. @param {number[]} v */
function middle(v) {
  const s = Float64Array.from(v).sort().subarray(Math.floor(v.length / 4), Math.ceil((3 * v.length) / 4));
  return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0;
}

/**
 * JS source of one visit: resolves to a PerfVisit. It pauses the page (step() does) and blocks it while it measures.
 * @param {string} hook @param {{ frames?: number, warm?: number, maxMs?: number }} [o] frames counted (240), frames run
 *   first and not counted (20), and when a slow page is cut short (6000 ms)
 */
export function perfExpr(hook, { frames = 240, warm = 20, maxMs = 6000 } = {}) {
  return `(async () => {
    const h = window[${JSON.stringify(hook)}], c = document.querySelector('canvas');
    if (!h || typeof h.step !== 'function') throw new Error(${JSON.stringify(`perf with a wait needs ${hook}.step(n) (a page made with createApp)`)});
    const gl = (h.renderer && h.renderer.gl) || (c && (c.getContext('webgl2') || c.getContext('webgl')));
    if (!gl) throw new Error('perf with a wait needs a WebGL canvas');
    const ms = [], page = [], tier = () => (h.renderer && h.renderer.quality) || '', r2 = (v) => Math.round(v * 100) / 100;
    let first = 0;
    if (typeof h.pause === 'function') h.pause(true); else await h.step(0);
    // at rest: only a dot is repainted, so that there is a frame to show
    const idle = await new Promise((done) => {
      const dot = document.createElement('canvas'), g = dot.getContext('2d'), d = [], t0 = performance.now();
      let last = 0;
      dot.width = dot.height = 2; dot.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px'; document.body.appendChild(dot);
      const f = (t) => {
        if (last) d.push(t - last);
        last = t; g.fillStyle = d.length & 1 ? '#000' : '#020202'; g.fillRect(0, 0, 2, 2);
        if (d.length < 24 && performance.now() - t0 < 1200) requestAnimationFrame(f); else { dot.remove(); done(d.sort((a, b) => a - b)); }
      };
      requestAnimationFrame(f);
    });
    const px = new Uint8Array(4), was = gl.getParameter(gl.FRAMEBUFFER_BINDING), from = tier(), end = performance.now() + ${Number(maxMs)};
    for (let i = 0; i < ${warm + frames} && (ms.length < 10 || performance.now() < end); i++) {
      const a = performance.now(), s = await h.step(1), b = performance.now();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const d = performance.now();
      if (i < ${warm}) continue;
      if (!ms.length) first = s && Number.isFinite(s.tick) ? s.tick : i;
      ms.push(r2(d - a)); page.push(r2(b - a));
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, was);
    return { first, ms, page, idleMs: r2(idle[idle.length >> 1] || 0), quality: from === tier() ? from : from + ' to ' + tier() };
  })()`;
}

/**
 * Runs IN THE PAGE (its source is sent there, so it uses nothing from outside itself): which kits the script time goes to.
 * Time inside a nested call belongs to the inner one (a mover that carries painted art).
 * @param {any} h the page's hook @param {any[]} lives its life managers @param {{ frames?: number, warm?: number, maxMs?: number }} [o]
 * @returns {Promise<KitVisit>}
 */
export async function kitVisit(h, lives, { frames = 150, warm = 40, maxMs = 6000 } = {}) {
  /** @type {Map<string, any>} */ const rows = new Map();
  /** @type {any[]} */ const open = [], /** @type {(() => void)[]} */ undo = [], own = { ms: 0 }, seen = new WeakSet(), r = h.renderer || {}, gl = r.gl, px = new Uint8Array(4);
  let last = 0;
  const clock = () => { const t = performance.now(); if (open.length) open[open.length - 1].ms += t - last; last = t; };
  const time = (/** @type {any} */ o, /** @type {string} */ name, /** @type {any} */ row) => {
    const f = o[name], had = Object.prototype.hasOwnProperty.call(o, name);
    if (typeof f !== 'function') return;
    try {
      o[name] = function (/** @type {any} */ a, /** @type {any} */ b, /** @type {any} */ c, /** @type {any} */ d) { clock(); open.push(row); try { return f.call(this, a, b, c, d); } finally { clock(); open.pop(); } };
      undo.push(() => { if (had) o[name] = f; else delete o[name]; });
    } catch { /* a frozen kit is not timed */ }
  };
  const watch = (/** @type {any} */ k) => {
    if (seen.has(k)) return;
    seen.add(k);
    const kind = k.kind || 'kit', label = k.family || (typeof k.name === 'string' && k.name ? `${kind} '${k.name}'` : kind);
    const row = rows.get(label) || { label, ms: 0, of: {} };
    rows.set(label, row); row.of[kind] = (row.of[kind] || 0) + 1;
    for (const m of ['update', 'tick', 'draw', 'drawFx', 'lights', 'sync', 'bump']) time(k, m, row);
    for (const a of k.arts || []) watch(a);
  };
  if (typeof h.pause === 'function') h.pause(true);
  time(r, 'begin', own); time(r, 'end', own);
  let n = 0, ms = 0;
  const end = performance.now() + maxMs;
  for (let i = 0; i < warm + frames && (n < 10 || performance.now() < end); i++) {
    for (const l of lives) for (const k of l.kits) watch(k);       // (kits may come while it runs)
    if (i === warm) { own.ms = 0; for (const q of rows.values()) q.ms = 0; }
    const a = performance.now();
    await h.step(1);
    if (i >= warm) { ms += performance.now() - a; n++; }
    if (gl && gl.readPixels) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); }   // the GPU's queue is not the script's cost
  }
  for (const u of undo) u();
  return { frames: n, ms, rows: [...rows.values()], renderer: own.ms, lives: lives.length };
}

/** JS source of that visit. @param {string} hook @param {{ frames?: number, warm?: number, maxMs?: number }} [o] */
export const kitExpr = (hook, o = {}) => `(${kitVisit.toString()})(window[${JSON.stringify(hook)}], (globalThis.__PX_LIVES || []).map((w) => w.deref()).filter(Boolean), ${JSON.stringify(o)})`;

/** Where a frame's script time goes, in shares of the time measured without the clocks. @param {KitVisit} v @param {number} pageMs @param {number} [top] @returns {ScriptRow} */
export function scriptOf(v, pageMs, top = 5) {
  const per = v.ms > 0 ? pageMs / v.ms : 0, r2 = (/** @type {number} */ q) => +(q * per).toFixed(2), rows = [...v.rows].sort((a, b) => b.ms - a.ms), kits = rows.reduce((s, q) => s + q.ms, 0);
  return { ms: +pageMs.toFixed(2), kits: rows.slice(0, top).map((q) => ({ label: q.label, ms: r2(q.ms), of: q.of })), more: r2(rows.slice(top).reduce((s, q) => s + q.ms, 0)),
    renderer: r2(v.renderer), rest: r2(Math.max(0, v.ms - v.renderer - kits)), lives: v.lives };
}

/** The same as words: the dearest kits first, however little they take. @param {ScriptRow} s @returns {string} */
export function scriptLine(s) {
  const f = (/** @type {number} */ v) => `${v.toFixed(v < 0.095 ? 2 : 1)} ms`, many = (/** @type {number} */ n, /** @type {string} */ kind) => `${n} ${kind}${n > 1 && !/[sdx]$/.test(kind) ? 's' : ''}`;
  const kits = s.kits.map((k) => {
    const of = Object.entries(k.of).sort((a, b) => b[1] - a[1]), one = of.length === 1 && k.label.startsWith(of[0][0]);
    return `${k.label}: ${f(k.ms)}${one ? (of[0][1] > 1 ? ` (${of[0][1]})` : '') : ` (${of.map(([kind, n]) => many(n, kind)).join(', ')})`}`;
  });
  return `script ${f(s.ms)} a frame: ${[...kits, ...(s.more > 0.005 ? [`the other kits: ${f(s.more)}`] : []), `the renderer: ${f(s.renderer)}`, `the page's own code: ${f(s.rest)}`].join(' · ')}${s.lives ? '' : ' (no createLife in this page: what its kits take is in its own code)'}`;
}

/** One page out of its visits. @param {string} label @param {PerfVisit[]} visits @returns {PerfRow} */
export function perfRow(label, visits) {
  /** the lowest time of each tick, and the page's share of that frame @type {Map<number, [number, number]>} */ const low = new Map();
  for (const v of visits) v.ms.forEach((ms, i) => { const q = low.get(v.first + i); if (!q || ms < q[0]) low.set(v.first + i, [ms, v.page[i]]); });
  const all = [...low.values()], r1 = (/** @type {number} */ v) => +v.toFixed(1), ms = all.map((q) => q[0]);
  let slowest = { tick: 0, ms: 0 };
  for (const [tick, q] of low) if (q[0] > slowest.ms) slowest = { tick, ms: r1(q[0]) };
  const tiers = [...new Set(visits.map((v) => v.quality || ''))].filter(Boolean);
  return { label, frames: all.length, p50Ms: r1(quantile(ms, 0.5)), p95Ms: r1(quantile(ms, 0.95)), pageMs: r1(quantile(all.map((q) => q[1]), 0.5)), gpuMs: r1(quantile(all.map((q) => q[0] - q[1]), 0.5)),
    visits: visits.map((v) => r1(quantile(v.ms, 0.5))), idleMs: r1(quantile(visits.map((v) => v.idleMs), 0.5)), load: +Math.max(0, ...visits.map((v) => v.load || 0)).toFixed(2), slowest,
    ...(tiers.length ? { quality: tiers.join(', ') } : {}) };
}

/**
 * Pages measured in turn (A B, B A, A B), each compared with the first. Three rounds on a quiet machine; on a busy one
 * more, until two in a row bring no page's p50 down by 3 % and more than the clock's 0.1 ms (at most eight).
 * @param {{ label: string, visit: () => Promise<PerfVisit> }[]} pages visit: open the page afresh, set it up, measure
 * @returns {Promise<PerfRow[]>}
 */
export async function perfInTurn(pages) {
  /** @type {PerfVisit[][]} */ const got = pages.map(() => []);
  /** @type {PerfRow[]} */ let rows = [];
  for (let k = 0, still = 0; k < 8 && still < 2; k++) {
    for (let i = 0; i < pages.length; i++) { const at = k % 2 ? pages.length - 1 - i : i; got[at].push(await pages[at].visit()); }
    const now = pages.map((p, i) => perfRow(p.label, got[i]));
    still = k && now.every((r, i) => rows[i].p50Ms - r.p50Ms < Math.max(0.15, 0.03 * rows[i].p50Ms)) ? still + 1 : 0;
    rows = now;
  }
  const base = rows[0], mid = got.map((g) => g.map((v) => middle(v.ms)));
  rows.slice(1).forEach((r, j) => {
    const ms = +(base.p50Ms - r.p50Ms).toFixed(1), visits = mid[j + 1].filter((m, k) => (mid[0][k] - m) * ms > 0).length;
    r.less = { ms, share: base.p50Ms ? +(ms / base.p50Ms).toFixed(2) : 0, visits, sure: Math.abs(ms) >= TOLD_MS && visits >= 0.8 * r.visits.length };
  });
  return rows;
}

/** Why the machine counts as busy, or '' when it does not. @param {PerfRow[]} rows */
export function busyWhy(rows) {
  const idle = Math.max(...rows.map((r) => r.idleMs));
  const apart = Math.max(...rows.map((r) => { const lo = Math.min(...r.visits), hi = Math.max(...r.visits); return hi - lo >= TOLD_MS ? hi / Math.max(0.1, lo) : 1; }));
  return [idle > BUSY.idleMs ? `with nothing to draw it shows ${Math.round(1000 / idle)} frames a second` : '', apart > BUSY.apart ? `one visit took ${apart.toFixed(1)} times as long as another` : ''].filter(Boolean).join(', ');
}

/** The rows as text: a line per page and one on where its script time goes, then one on the machine. @param {PerfRow[]} rows @returns {string[]} */
export function perfLines(rows) {
  const wide = Math.max(...rows.map((r) => r.label.length)), n = rows[0].visits.length, why = busyWhy(rows), f = (/** @type {number} */ v) => v.toFixed(1), A = rows[0].label;
  const out = rows.flatMap((r) => [`${r.label.padEnd(wide)}  p50 ${f(r.p50Ms)} ms · p95 ${f(r.p95Ms)} ms (${Math.round((100 * r.p95Ms) / (1000 / 60))} % of a 60 Hz frame) · page ${f(r.pageMs)} + GPU ${f(r.gpuMs)}`
    + `${r.slowest.ms > 2 * r.p95Ms ? ` · slowest tick ${r.slowest.tick}: ${f(r.slowest.ms)} ms` : ''}${/ to |, /.test(r.quality || '') ? ` · the light quality changed while measuring (${r.quality}): add q=high` : ''}`
    + `${r.less ? ` · ${r.less.sure ? `${f(Math.abs(r.less.ms))} ms (${Math.round(100 * Math.abs(r.less.share))} %) ${r.less.ms > 0 ? 'less' : 'more'} than ${A}, on ${r.less.visits} of ${n} visits` : `no difference to ${A} of ${TOLD_MS} ms or more that the visits agree on`}` : ''}`,
    ...(r.script ? [`${''.padEnd(wide)}  ${scriptLine(r.script)}`] : [])]);
  const seen = `${rows[0].frames} ticks${n > 1 ? `, ${n} visits with a p50 of ${rows.map((r) => r.visits.map(f).join(' ')).join(' / ')} ms` : ''}, CPU load ${Math.max(...rows.map((r) => r.load)).toFixed(1)} per core`;
  out.push(why ? `the machine is BUSY: ${why}. A low frame rate now says nothing about the page, and the page may take less than the ms above${rows.length > 1 ? '; a difference named above still counts' : ''} (${seen})`
    : `the machine is free enough: it shows ${Math.round(1000 / Math.max(1, ...rows.map((r) => r.idleMs)))} frames a second with nothing to draw (${seen})`);
  return out;
}
