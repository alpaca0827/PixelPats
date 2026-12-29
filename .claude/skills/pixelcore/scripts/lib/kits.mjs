// @ts-check
// kits — whose work moves in a page: the engine's kits, or painters of the page's own standing in a kit's place.
//
// createLife takes whatever has update and draw, and counts it (life.stats.kits): the number says how many things live in
// the scene, not who made them. Here each one is looked at: String(kit.update) is that method's source, letter for letter.
// It is the ENGINE'S when one of its methods stands in a module of the engine this page loads, and the page's OWN when one
// stands in the page's modules and none in the engine's.
//
//   kitExpr()                   runs in the page: the methods of all that the life managers hold, each text once
//   modulesOf(html)             the modules a page loads, by their imports, read from disk: the engine's text, its own text
//   kitCensus(raw, modules, table)   { engine: how many, still: how many of those move nothing, own: names }
//   kitNames(skillMd)           the calls of the table "Pick a kit", those that move and those that do not · kitCalls(own, names): those the page's own code makes
//   byHand(decisions)           what the Calls line of DECISIONS.md says is drawn by hand, each with its reason
//   kitsIssue(o)                what a round says when nothing that moves is the engine's work, or ''
//
// What cannot be told is not told: an engine too old to keep a list of its managers, a page whose modules are not on disk
// beside it (null, and the round is silent); a kit whose methods stand in neither (it is left to the engine's side).

import fs from 'node:fs';
import path from 'node:path';

/** A method under this many characters does not make a kit the engine's: `update() {}` stands in many files. */
const KNOWN_BY = 30;
/** Under this share (%) of screen tiles that change nothing is said to move by the page's own hand. */
const MOVES_MIN = 2;

/**
 * Runs IN THE PAGE (its source is sent there, so it uses nothing from outside itself).
 * @param {any[]} lives the life managers
 * @returns {{ kits: { name: string, src: number[] }[], texts: string[] }}
 */
export function kitSources(lives) {
  /** @type {Map<string, number>} */ const at = new Map();
  const kits = lives.flatMap((l) => l.kits).map((k) => ({
    name: String(k.name || k.kind || ''),
    src: ['update', 'draw', 'drawFx', 'lights', 'reset', 'moveTo'].filter((m) => typeof k[m] === 'function').map((m) => {
      const t = String(k[m]);
      if (!at.has(t)) at.set(t, at.size);
      return /** @type {number} */ (at.get(t));
    }),
  }));
  return { kits, texts: [...at.keys()] };
}

/** JS source of that look: null in a page whose engine keeps no list of its managers, or that made none. */
export const kitExpr = () => `(globalThis.__PX_LIVES ? (${kitSources.toString()})(globalThis.__PX_LIVES.map((w) => w.deref()).filter(Boolean)) : null)`;

/**
 * The modules a page loads, found by following its imports from the html file. The engine is the folder that holds
 * live/life.js, whatever it is called and wherever it lies.
 * @param {string} html path of the page
 * @returns {{ engine: string, parts: string[], own: string, files: string[] } | null} the text of each side · parts: the engine's, a module each · files: the page's own · null: no engine found
 */
export function modulesOf(html) {
  /** @type {Map<string, string>} */ const seen = new Map();
  const load = (/** @type {string} */ f) => {
    if (seen.has(f)) return;
    let t = '';
    try { t = fs.readFileSync(f, 'utf8'); } catch { return; }
    seen.set(f, t);
    follow(t, path.dirname(f));
  };
  const follow = (/** @type {string} */ t, /** @type {string} */ from) => { for (const m of t.matchAll(/\b(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"?#]+\.m?js)/g)) load(path.resolve(from, m[1])); };
  let page = '', dir = '';
  try { page = fs.readFileSync(html, 'utf8'); dir = fs.realpathSync(path.dirname(html)); } catch { return null; }
  for (const m of page.matchAll(/<script\b[^>]*?\bsrc\s*=\s*["']([^"'?#:]+\.m?js)/g)) load(path.resolve(dir, m[1].replace(/^\//, '')));
  follow(page, dir);
  const roots = [...seen.keys()].filter((f) => f.endsWith(path.join(path.sep, 'live', 'life.js'))).map((f) => path.dirname(path.dirname(f)) + path.sep);
  if (!roots.length) return null;
  let engine = '', own = [...page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
  /** @type {string[]} */ const files = [], parts = [];
  for (const [f, t] of seen) if (roots.some((r) => f.startsWith(r))) { engine += t + '\n'; parts.push(t); } else { own += '\n' + t; files.push(path.relative(dir, f)); }
  return { engine, parts, own, files };
}

/**
 * @param {ReturnType<typeof kitSources> | null | undefined} raw what kitExpr returned
 * @param {{ engine: string, parts?: string[], own: string }} mods modulesOf() of the page @param {ReturnType<typeof kitNames>} [table]
 * @returns {{ engine: number, still?: number, own: string[] } | null} still: those of the engine's that move nothing, a lamp · own: a name each
 *   ('' for a painter without one) · null: not to be told
 */
export function kitCensus(raw, mods, table = { moves: [], still: [] }) {
  // an engine that keeps the list, and none made: nothing stands in a manager
  if (!raw) return mods.engine.includes('__PX_LIVES') ? { engine: 0, own: [] } : null;
  const at = raw.texts.map((t) => (mods.engine.includes(t) ? (t.length < KNOWN_BY ? '' : 'engine') : mods.own.includes(t) ? 'own' : ''));
  // a module that makes still kits and none that moves
  const makes = (/** @type {string} */ t, /** @type {string[]} */ names) => names.some((c) => new RegExp(`\\bexport function ${c}\\b`).test(t));
  const quiet = (mods.parts ?? []).filter((t) => makes(t, table.still) && !makes(t, table.moves)).join('\n');
  let n = 0, still = 0;
  /** @type {string[]} */ const own = [];
  for (const k of raw.kits) {
    const says = k.src.map((i) => at[i]);
    if (says.includes('own') && !says.includes('engine')) own.push(k.name); else { n++; if (k.src.some((i) => at[i] === 'engine' && quiet.includes(raw.texts[i]))) still++; }
  }
  return { engine: n, ...(still ? { still } : {}), own };
}

/** The rows of the table that answer another question than what moves: they light, mirror, paint what stays, play, write, sound; and the calls of the other rows that do. */
const STILL_ROWS = /^\| \*\*(?:sowing|land|lamps|flashes|mirrors and lenses|play|letters|sound)\*\*/, STILL_CALLS = /^(?:paint|bake|stamp|grow)[A-Z]|^createSlantView$/;

/**
 * The calls the table "Pick a kit" of SKILL.md names: "createLobes", "wfc", "fx.veilPath"; a field of the light it names as one
 * ("env.cycles") is there too. Left out: the ways of a call ("rise()"), a module ("ui/font").
 * @param {string} skillMd @returns {{ moves: string[], still: string[] }} moves: what they make moves, flows or grows; a call that stands in both kinds of row is one of these
 */
export function kitNames(skillMd) {
  const at = skillMd.indexOf('\n## Pick a kit'), end = at < 0 ? -1 : skillMd.indexOf('\n## ', at + 4);
  if (at < 0) return { moves: [], still: [] };
  const calls = skillMd.slice(at, end < 0 ? undefined : end).split('\n').filter((l) => /^\| \*\*/.test(l)).flatMap((l) => [...(l.split('|')[3] ?? '').matchAll(/`([a-z]\w*(?:\.\w+)*)`/g)].map((m) => ({ call: m[1], still: STILL_ROWS.test(l) || STILL_CALLS.test(m[1]) })));
  const moves = new Set(calls.filter((c) => !c.still).map((c) => c.call));
  return { moves: [...moves], still: [...new Set(calls.map((c) => c.call))].filter((c) => !moves.has(c)) };
}

/**
 * The code of a module without its comments, strings and regular expressions; what a template computes is code.
 * @param {string} src @returns {string}
 */
export function codeOf(src) {
  const token = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^'\\\n]|\\[\s\S])*'|"(?:[^"\\\n]|\\[\s\S])*"|[\w$]+|\s+|[\s\S]/y, regex = /\/(?:[^/\\[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/\w*/y, text = /(?:[^\\`$]|\\[\s\S]|\$(?!\{))*(`|\$\{)?/y;
  /** the open braces of each template one is inside of @type {number[]} */ const open = [];
  let out = '', last = '';
  const template = () => { text.lastIndex = token.lastIndex; const m = text.exec(src); token.lastIndex = text.lastIndex; if (m && m[1] === '${') { open.push(0); out += "''+("; last = '('; } else { out += "''"; last = "'"; } };
  for (let m; (m = token.exec(src));) {
    const t = m[0];
    if (t.startsWith('//') || t.startsWith('/*')) { out += ' '; continue; }
    if (/^\s/.test(t)) { out += t; continue; }
    if (t === '`') { template(); continue; }
    if (t === '}' && open.length && !open[open.length - 1]) { open.pop(); out += ')+'; template(); continue; }
    if (open.length && (t === '{' || t === '}')) open[open.length - 1] += t === '{' ? 1 : -1;
    // (a slash where a value may begin opens a regular expression, elsewhere it divides)
    if (t === '/' && (!last || /^(?:[^\w$)\]}'"]|return|typeof|case|in|of|void|delete|do|else)$/.test(last))) { regex.lastIndex = m.index; if (regex.exec(src)) { token.lastIndex = regex.lastIndex; out += "''"; last = "'"; continue; } }
    if (t.length > 1 && (t[0] === "'" || t[0] === '"')) { out += "''"; last = "'"; continue; }
    out += t; last = t;
  }
  return out;
}

/** Those of `names` the code of a text calls, imports under a name of its own, or sets (`env.…`). @param {string} own @param {string[]} names @returns {string[]} */
export function kitCalls(own, names) {
  const code = codeOf(own);
  return names.filter((n) => {
    const [owner, field] = n.includes('.') ? [n.split('.')[0], n.split('.').pop()] : ['', n];
    return new RegExp(owner === 'env' ? `\\.${field}\\b|\\b${field}\\s*:` : owner ? `\\.\\s*${field}\\s*(?:\\?\\.)?\\(` : `(?<!\\bfunction\\s+)\\b${field}\\s*(?:(?:\\?\\.)?\\(|as\\s+\\w)`).test(code);
  });
}

/**
 * What the Calls line of DECISIONS.md says is drawn by hand, a name each and each once: `<thing>, <thing> → by hand: <the reason>`.
 * One without a reason, or with the template's own <words>, is not counted.
 * @param {string | null | undefined} decisions @returns {string[]}
 */
export function byHand(decisions) {
  const line = /(?:^|\n)[-*\s]*Calls:?\**:?([\s\S]*?)(?=\n\s*[-*]\s*\*\*|\n#|$)/i.exec(decisions || '')?.[1] ?? '';
  /** @type {Map<string, string>} */ const out = new Map();
  const text = line.replace(/\n\s*[-*]\s+/g, '; ').replace(/`/g, '').replace(/\s+/g, ' ');
  // (a reason ends at a semicolon, or where the next thing has its arrow)
  for (const m of text.matchAll(/((?:[^;.→]|\.(?=\w))+?)\s*(?:→|->)\s*by hand\b[:,]?\s*((?:(?!;|, [^,;→]{1,60}?(?:→|->)).)*)/gi)) {
    if (m[2].includes('<') || m[2].split(' ').filter(Boolean).length < 3) continue;
    // (what stands before a comma may be the call of the thing before: `smoke → createLobes rise(), the boat → by hand: …`)
    const parts = m[1].split(/,| and /).map((t) => t.trim()), after = parts.length > 1 && /(?:→|->)\s*$/.test(text.slice(0, m.index));
    for (const thing of after ? parts.slice(1) : parts) {
      const key = thing.toLowerCase().replace(/^(?:the|a|an) /, '');
      if (key && !/^[a-z]+[A-Z]|\(/.test(thing) && !out.has(key)) out.set(key, thing);
    }
  }
  return [...out.values()];
}

/** "clouds, wisps and 2 more, 3 of them without a name". @param {string[]} own @param {number} [max] */
export function ownNames(own, max = 8) {
  const names = [...new Set(own.filter(Boolean))], bare = own.filter((n) => !n).length;
  const said = names.length > max ? `${names.slice(0, max).join(', ')} and ${names.length - max} more` : names.join(', ');
  return [said, bare ? `${bare} without a name` : ''].filter(Boolean).join(', ');
}

/**
 * What a round says when nothing that moves is the engine's work, or ''. Never of a page that calls a kit that moves: the kit may
 * stand inside a painter of the page's own.
 * @param {{ kind: string, census: ReturnType<typeof kitCensus>, calls: string[] | null, moves?: number }} o
 *   calls: kitCalls() of the page's own modules with the calls that move, null when they were not read · moves: % of the screen's tiles that change
 */
export function kitsIssue(o) {
  if (!['game', 'loop', 'film'].includes(o.kind) || !o.census || o.census.engine > (o.census.still ?? 0) || !o.calls || o.calls.length) return '';
  const { own, still } = o.census;
  if (own.length && still) return `the engine's ${still === 1 ? 'one kit' : `${still} kits`} in the life manager move${still === 1 ? 's' : ''} nothing (light, a mirror), the page draws what moves itself: ${ownNames(own)}`;
  if (own.length) return `${own.length === 1 ? 'the one thing in the life manager is no kit of the engine, the page draws it itself' : `none of the ${own.length} things in the life manager is a kit of the engine, the page draws them all itself`}: ${ownNames(own)}`;
  return Number(o.moves) >= MOVES_MIN ? `${Math.round(Number(o.moves))} % of the screen moves and the page calls no kit of the engine that moves anything (light and still things do not count)` : '';
}
