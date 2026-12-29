#!/usr/bin/env node
// @ts-check
// ref — print what a deliverable reads, one section of a reference file, or what the engine's own comments say.
// See --help. Nothing here is a copy: a module's card is read from its source, an env field from LIGHT_ENV_FIELDS.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, runMain, UsageError, isMain } from './lib/cli.mjs';
import { KINDS, ALIASES, ROUTES, VIEWS, LOOK, CAP_STEP, kindFor, passagesOf, resolveRef, routeFor, sectionsOf, stepBytes, viewOf } from './lib/routes.mjs';
import { kitShelf, lost, rank, stems } from './lib/words.mjs';
import { helpOf, partOf, shortManual } from './lib/manual.mjs';
import { exampleFiles, MOVED, movedText, rowFiles, rowsText } from './lib/rows.mjs';

const SKILL_DIR = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const ENGINE = path.join('assets', 'engine');
/** what a page calls them by, and the module that has their methods @type {Record<string, string>} */
const OWNERS = { r: 'gfx/renderer', fx: 'gfx/passes/fx', b: 'gfx/batch', batch: 'gfx/batch' };

const HELP = `ref — the reading of one deliverable, one section of a reference file, or what the engine's own comments say

  node scripts/ref.mjs --route <kind>              the steps a deliverable reads, in order, with their sizes
  node scripts/ref.mjs --route <kind> --step <s>   the text of one step
  node scripts/ref.mjs <file> <§> [--own]          one section ("light 14"; --own: without its sub-sections)
  node scripts/ref.mjs <file>                      the numbered sections of references/<file>.md, with sizes
  node scripts/ref.mjs api                         the engine's modules, one line each
  node scripts/ref.mjs api <folder>                its modules with the names they export ("api paint")
  node scripts/ref.mjs api <module>                its header, what each export does, the sections that use it
                                                   ("api live/lamps", or "api lamps")
  node scripts/ref.mjs api <name>                  how to begin with a kit: what it is, an example that runs, the names of the rest
                                                   ("api createLamp"; also a type or a method). --all: the whole manual
  node scripts/ref.mjs api <name> <WORD>           that section or option of its manual ("api createLamp TYPES"), by its
                                                   module too ("api live/lamps TYPES")
  node scripts/ref.mjs api <module> <name>         an export, a type or a method in full, without the header
                                                   ("api live/lamps createLamp", "api gfx/batch rect")
  node scripts/ref.mjs rows [mechanism | NAME …]   the ready numbers of assets/rows: the files, one file's names, or rows in full
                                                   ("rows threads", "rows REEDS")
  node scripts/ref.mjs env [prefix]                the fields of a LightEnv: one line each, or in full under a prefix
                                                   ("env sun", "env sun.cast", "env casterDist")
  node scripts/ref.mjs --find <words>              sections, modules, env fields and scripts that hold the words, best first

  <kind>   ${KINDS.join(', ')} (${Object.entries(ALIASES).map(([a, k]) => `${a} = ${k}`).join(', ')})
  <s>      a step of that route: apart plan forms light motion format figure body views loops
  <file>   a reference file by name: light, light.md or references/light.md

Read the \`apart\` and the \`plan\` step before the plan, each other step as the work reaches it. Everything else in references/ is
look-up: one section, when a NEXT block, a warning or a look item names it. A section over ${CAP_STEP / 1000} KB prints its
sub-headings instead of its text: ask for one of them.
Exit codes: 0 ok · 2 bad arguments, an unknown kind, step, file, §, module, name or field.
`;

const kb = (/** @type {number} */ b) => `${(b / 1000).toFixed(1)} KB`;

/** Resolve or fail as a usage error (exit 2). @param {string} pointer @param {string} root */
function need(pointer, root) {
  try { return resolveRef(pointer, root); } catch (e) { throw new UsageError(/** @type {any} */ (e).message); }
}

/** The line a step prints where its text changes file. @param {string} name a reference file without .md */
export const fromLine = (name) => `=== from references/${name}.md: a bare §N below is this file's (ref.mjs ${name} N) ===\n`;

/**
 * The lines of a route: its page, each step with its size and pointers, what the kind skips, what complete means,
 * its look items and the look-up commands.
 * @param {import('./lib/routes.mjs').Kind} kind @param {string} [root] the skill folder @param {'toy' | undefined} [view] a game that is a toy (viewOf) @returns {string[]}
 */
export function routeLines(kind, root = SKILL_DIR, view = undefined) {
  const R = routeFor(kind, view), word = view ?? kind;
  /** @type {string[]} */ const rows = [];
  let total = 0;
  for (const s of R.steps) {
    const b = stepBytes(s, root);
    total += b.bytes;
    const refs = s.refs.map((r) => (b.missing.includes(r) ? `${r} (no such section)` : r)).join(s.oneOf ? ' | ' : ' · ');
    rows.push(`  ${s.id.padEnd(7)} ${kb(b.bytes).padStart(8)}  ${s.oneOf ? 'ONE of: ' : ''}${refs}${s.when ? `   (only when ${s.when})` : ''}`);
  }
  return [
    `ROUTE ${word}: ${kb(total)} in ${R.steps.length} step(s); the first page is assets/pages/${R.page} (new-project.mjs --kind ${word})`,
    ...rows,
    ...(word === 'game' ? [`SEEN FROM ABOVE: assets/pages/${VIEWS.above.page} (--kind game --view above), without ${VIEWS.above.skip.join(', ')}`] : []),
    `Read \`apart\`, then \`plan\`, before the plan; each other step as you reach it: ref.mjs --route ${word} --step <step>`,
    `NOT FOR A ${word}: ${R.na.join('; ')}`,
    `COMPLETE: ${R.complete}`,
    `LOOK (${R.look.length}): ${R.look.join(', ')}   (round.mjs --look)`,
    'LOOK UP: ref.mjs api <module or name>: its options with their defaults · ref.mjs env <field>: a light field · ref.mjs --find <words>: whatever holds them',
  ];
}

/**
 * The text of one step: its sections one after the other, a line naming the file wherever the file changes (a bare
 * § inside a section points into that section's own file); a one-of step lists its choices instead.
 * @param {import('./lib/routes.mjs').Kind} kind @param {string} id @param {string} [root] @returns {string}
 */
export function stepText(kind, id, root = SKILL_DIR) {
  const step = ROUTES[kind].steps.find((s) => s.id === id);
  if (!step) throw new UsageError(`a ${kind} has no step "${id}" (its steps: ${ROUTES[kind].steps.map((s) => s.id).join(', ')})`);
  if (step.oneOf) {
    return [`STEP ${id} of a ${kind}: read ONE of these, the one the body table of the plan step names:`,
      ...step.refs.map((r) => { const s = need(r, root); return `  ref.mjs ${r}   ${kb(s.bytes).padStart(8)}  ${s.heading}`; })].join('\n');
  }
  /** @type {string[]} */ const out = [];
  let last = '';
  for (const r of step.refs) {
    try {
      const s = resolveRef(r, root), name = path.basename(s.file, '.md');
      if (name !== last) out.push(fromLine(last = name));
      out.push(s.text);
    } catch (e) { out.push(`(${r}: ${/** @type {any} */ (e).message})\n`); }
  }
  return out.join('\n');
}

/**
 * One section, or its sub-headings when it is over CAP_STEP bytes.
 * @param {string} pointer @param {string} [root] @returns {string}
 */
export function sectionText(pointer, root = SKILL_DIR) {
  const s = need(pointer, root);
  if (s.bytes <= CAP_STEP) return s.text;
  const subs = sectionsOf(s.file, root).filter((h) => h.sec.startsWith(`${s.sec}.`));
  if (s.own || !subs.length) return s.text;
  const file = path.basename(s.file, '.md');
  return [`§ ${s.heading} is ${kb(s.bytes)}: print one of its parts.`,
    `  ref.mjs ${file} ${s.sec} --own   ${kb(need(`${file} ${s.sec} --own`, root).bytes).padStart(8)}  its own text`,
    ...subs.map((h) => `  ref.mjs ${file} ${h.sec}${' '.repeat(Math.max(1, 9 - h.sec.length))}${kb(h.bytes).padStart(8)}  ${h.heading}`)].join('\n');
}

/** The numbered sections of a file. @param {string} file @param {string} [root] @returns {string[]} */
export function fileLines(file, root = SKILL_DIR) {
  /** @type {ReturnType<typeof sectionsOf>} */ let list;
  try { list = sectionsOf(file, root); } catch (e) { throw new UsageError(/** @type {any} */ (e).message); }
  const name = path.basename(String(file), '.md');
  return list.map((h) => `${'  '.repeat(Math.max(0, h.level - 2))}ref.mjs ${name} ${h.sec.padEnd(6)} ${kb(h.bytes).padStart(8)}  ${h.heading}`);
}

// ---- the engine's own comments: api

/**
 * @typedef {{ name: string, sig: string, doc: string, line: number, of?: string }} Entry   something declared: the
 *   declaration in one line, its comment without the comment marks ('' when it has none), its line, from 0; of: a type
 *   that only names one of another module, "live/core LiveKit"
 * @typedef {{ name: string, header: string, text: string, lines: string[], starts: number[], exports: Entry[],
 *   types: Entry[], from: { module: string, names: string[] }[] }} Module   starts: where each line begins in text;
 *   from: what it re-exports (no names: everything)
 */

/** Every module of the engine by its name, "live/lamps". @param {string} [root] the skill folder @returns {string[]} */
export function modulesOf(root = SKILL_DIR) {
  return fs.readdirSync(path.join(root, ENGINE), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3).split(path.sep).join('/')).sort();
}

const oneLine = (/** @type {string} */ s) => s.replace(/\s+/g, ' ').trim();
/** Cut at a word, with an ellipsis. @param {string} s @param {number} max */
const held = (s, max) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/[\s,;:(–—-]+\S*$/, '')}…`);
/** The words of a block comment or of a run of // lines. @param {string} s */
const unmark = (s) => s.replace(/^\s*\/\*+ ?|\s*\*+\/\s*$/g, '').split('\n').map((l) => l.replace(/^\s*(?:\*|\/\/) ?/, '')).join('\n').trim();

/** Where the first of `ends` stands outside every bracket, string and comment, from `at` on. @param {string} text @param {number} at @param {string} ends */
function seek(text, at, ends) {
  const token = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`|\/\*[\s\S]*?\*\/|\/\/[^\n]*|[^\s\w]/g;
  token.lastIndex = at;
  let depth = 0;
  for (let m = token.exec(text); m; m = token.exec(text)) {
    if (depth === 0 && ends.includes(m[0])) return m.index;
    if ('([{'.includes(m[0])) depth++;
    else if (')]}'.includes(m[0])) depth--;
  }
  return text.length;
}
/** The text of the brackets that open at `at`, brackets included. @param {string} text @param {number} at */
const bracketed = (text, at) => text.slice(at, seek(text, at + 1, ')]}') + 1);
/** Source in one line, its comments left out. @param {string} code */
const plain = (code) => oneLine(code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')).replace(/\( /g, '(').replace(/,? \)/g, ')');

/** The comment a module opens with: the // block at its top and every further one that stands by itself. @param {string[]} lines */
function headerOf(lines) {
  const from = /^\/\/ @ts-check/.test(lines[0]) ? 1 : 0;
  let end = from;
  for (;;) {
    let a = end;
    while (lines[a] === '') a++;
    let b = a;
    while (lines[b]?.startsWith('//')) b++;
    if (a === b || (end > from && lines[b] !== '')) return unmark(lines.slice(from, end).join('\n'));   // code, or a comment that belongs to it
    end = b;
  }
}

/** The comment right above line i, a block or a run of // lines; '' when there is none. @param {string[]} lines @param {number} i */
function commentAbove(lines, i) {
  let a = i;
  if (/\*\/\s*$/.test(lines[i - 1] ?? '')) {
    do a--; while (/^\s*\*/.test(lines[a]));
    if (!/^\s*\/\*/.test(lines[a])) return '';
  } else while (/^\s*\/\//.test(lines[a - 1] ?? '')) a--;
  return unmark(lines.slice(a, i).join('\n'));
}

/**
 * What the declaration whose first name stands at `at` declares: one entry, or one per name of `const A = 0, B = 1`.
 * @param {string} text @param {number} at @param {string} kind the word before the name @param {string} doc @param {number} line @returns {Entry[]}
 */
function declared(text, at, kind, doc, line) {
  const name = (/^[\w$]+/.exec(text.slice(at, at + 80)) ?? [''])[0];
  if (kind === 'class') return [{ name, sig: `class ${name}`, doc, line }];
  if (kind.startsWith('function')) return [{ name, sig: name + plain(bracketed(text, text.indexOf('(', at))), doc, line }];
  const value = at + (/^[\w$]+\s*=\s*(?:\/\*[\s\S]*?\*\/\s*)?(?:async\s*)?/.exec(text.slice(at, at + 600)) ?? [name])[0].length;
  const args = text[value] === '(' ? bracketed(text, value) : (/^[\w$]+(?=\s*=>)/.exec(text.slice(value, value + 80)) ?? [''])[0];
  if (args && /^\s*=>/.test(text.slice(value + args.length, value + args.length + 40))) return [{ name, sig: name + (args[0] === '(' ? plain(args) : `(${args})`), doc, line }];
  const end = seek(text, value, ',;'), said = plain(text.slice(value, end)).replace(/^Object\.freeze\((.*)\)$/, '$1');
  const behind = /^;[ \t]*\/\/ ?(.*)/.exec(text.slice(end, end + 300));        // a constant's note may stand behind it
  const entry = { name, sig: said.length > 60 || said.includes('`') ? name : `${name} = ${said}`, doc: doc || (behind ? behind[1] : ''), line };
  return text[end] === ',' ? [entry, ...declared(text, end + 1 + text.slice(end + 1, end + 200).search(/\S/), kind, '', line)] : [entry];
}

/** The module a relative import names. @param {string} name the module it stands in @param {string} rel "./core.js" */
const beside = (name, rel) => path.posix.join(path.posix.dirname(name), rel).replace(/\.js$/, '');

/** @type {Map<string, Module>} */
const known = new Map();

/** A module as its source describes it. @param {string} name "live/lamps" @param {string} [root] @returns {Module} */
export function moduleOf(name, root = SKILL_DIR) {
  const file = path.join(root, ENGINE, `${name}.js`), hit = known.get(file);
  if (hit) return hit;
  const text = fs.readFileSync(file, 'utf8'), lines = text.split('\n');
  /** @type {Module} */ const mod = { name, header: headerOf(lines), text, lines, starts: [], exports: [], types: [], from: [] };
  known.set(file, mod);
  let at = 0;
  for (const [i, line] of lines.entries()) {
    mod.starts.push(at);
    const m = /^export (?:async )?(function\*?|class|const|let|var) /.exec(line);
    if (m) mod.exports.push(...declared(text, at + m[0].length, m[1], commentAbove(lines, i), i));
    at += line.length + 1;
  }
  for (const m of text.matchAll(/^export (?:\*(?: as ([\w$]+))?|\{([^}]*)\})(?: from '([^']+)')?/gm)) {
    const names = (m[1] ?? m[2] ?? '').split(',').map((s) => s.trim().split(/\s+as\s+/).pop() ?? '').filter(Boolean);
    if (m[3]) { mod.from.push({ module: beside(name, m[3]), names }); continue; }
    for (const n of names) {                                                   // export { a }: a name imported above
      const src = [...text.matchAll(/^import \{([^}]*)\} from '([^']+)'/gm)].find((s) => new RegExp(`\\b${n}\\b`).test(s[1]));
      if (src) mod.from.push({ module: beside(name, src[2]), names: [n] });
    }
  }
  for (const m of text.matchAll(/\/\*\*[\s\S]*?\*\//g)) {
    const doc = m[0].includes('@typedef') ? unmark(m[0]) : '';
    for (const t of doc.matchAll(/@typedef\s+/g)) {
      const open = t.index + t[0].length, type = doc[open] === '{' ? bracketed(doc, open) : '', word = /^\s*([\w$]+)/.exec(doc.slice(open + type.length));
      const other = /^\{import\('(\.[^']+)'\)\.(\w+)\}$/.exec(type);
      if (word) mod.types.push({ name: word[1], sig: `type ${word[1]}`, doc, line: text.slice(0, m.index).split('\n').length - 1, of: other ? `${beside(name, other[1])} ${other[2]}` : undefined });
    }
  }
  return mod;
}

/** A module and every module whose names it passes on. @param {string} name @param {string} root @param {Set<string>} [seen] @returns {Set<string>} */
function family(name, root, seen = new Set()) {
  if (!seen.has(name)) { seen.add(name); for (const f of moduleOf(name, root).from) family(f.module, root, seen); }
  return seen;
}

/**
 * The members with a comment between two lines of a module: methods, accessors and function properties, private ones
 * left out; with `name`, whatever is declared there by that name.
 * @param {Module} mod @param {number} from @param {number} to @param {string} [name] @returns {Entry[]}
 */
function membersOf(mod, from, to, name) {
  const re = name ? new RegExp(`^\\s+(?:(static|async|get|set|const|let|function\\*?) )*(${name.replace(/\$/g, '\\$')})(?:(?: = |: )(?:async )?)?(\\(|(?= = |: ))`)
    : /^\s+(?:(static|async|get) )?(?!(?:if|for|while|switch|return|catch|constructor)\b)([a-zA-Z$][\w$]*)(?:: (?:async )?)?(\()/;
  /** @type {Entry[]} */ const out = [];
  for (let i = Math.max(1, from); i < to; i++) {
    const m = /\*\/\s*$/.test(mod.lines[i - 1]) ? re.exec(mod.lines[i]) : null, doc = m ? commentAbove(mod.lines, i) : '';
    if (m && doc && (name || !doc.includes('@internal'))) out.push({ name: m[2], sig: m[2] + (m[3] && m[1] !== 'get' ? plain(bracketed(mod.text, mod.starts[i] + m[0].length - 1)) : ''), doc, line: i });
  }
  return out;
}

/** The first paragraph of a header without the module's own name, cut to `max` characters. @param {Module} mod @param {number} max */
const summary = (mod, max) => held(oneLine(mod.header.split(/\n\s*\n/)[0]).replace(/^[\w-]+(?:\/[\w-]*)? — /, ''), max);

/**
 * The first sentence of a comment; of one that has only tags, what they say of the arguments and the result.
 * @param {string} doc @param {number} [max] characters @returns {string}
 */
export function gist(doc, max = 160) {
  const said = oneLine(doc.split(/(?:^|\s)@(?:param|returns?|type|typedef|template|property)\b/)[0]);
  if (said) return held((/^.*?(?<!\b(?:e\.g|i\.e|vs|etc))[.!?](?=\s+[^a-z\s]|$)/.exec(said) ?? [said])[0], max);
  const tags = [...doc.matchAll(/@(param|returns?)\s+(?=\{)/g)].map((m) => {
    const type = bracketed(doc, m.index + m[0].length), name = /^\s*\[?([\w$]+)/.exec(doc.slice(m.index + m[0].length + type.length));
    return `${m[1] === 'param' ? `${name ? name[1] : '?'}:` : '→'} ${oneLine(type.slice(1, -1))}`;
  });
  return held(tags.join(', ').replace(', →', ' →'), max);
}

/** Every heading of every reference file with its text. @param {string} root */
const passages = (root) => fs.readdirSync(path.join(root, 'references')).filter((f) => f.endsWith('.md')).sort().flatMap((f) => passagesOf(f, root));

/** The line naming the sections that use `names` the most, a rare name counting more than a common one. @param {string[]} names @param {string} root @returns {string[]} */
function citedLine(names, root) {
  const wanted = new Set(names.filter((n) => n.length > 3));
  /** @type {Map<string, Map<string, number>>} */ const at = new Map();         // "life 2" → the names in its text, how often
  /** @type {Map<string, number>} */ const spread = new Map();                  // a name → how many sections hold it
  for (const p of passages(root)) for (const w of p.text.match(/[A-Za-z_$][\w$]*(?:\/[\w$]+)*/g) ?? []) for (const n of w.includes('/') ? [w, ...w.split('/')] : [w]) {
    if (!p.sec || !wanted.has(n)) continue;
    const key = `${p.file} ${p.sec}`, has = at.get(key) ?? new Map();
    if (!has.has(n)) spread.set(n, (spread.get(n) ?? 0) + 1);
    at.set(key, has.set(n, (has.get(n) ?? 0) + 1));
  }
  const rows = [...at].map(([key, has]) => ({ key, score: [...has].reduce((a, [n, times]) => a + (1 + Math.log2(times)) / (spread.get(n) ?? 1), 0) })).sort((a, b) => b.score - a.score);
  const best = rows.slice(0, 5).filter((r) => r.score * 4 >= rows[0].score);
  return best.length ? [`IN THE REFERENCES: ${best.map((r) => `ref.mjs ${r.key}`).join(' · ')}`] : [];
}

/** A module's card: its header, what each export does, what it re-exports, the sections that use it. @param {string} name @param {string} [root] */
export function moduleText(name, root = SKILL_DIR) {
  const mod = moduleOf(name, root), whole = mod.from.filter((f) => !f.names.length);
  return [`=== ${name}: assets/engine/${name}.js ===`, mod.header, '',
    ...(mod.exports.length ? [`EXPORTS (${mod.exports.length}): ref.mjs api ${name} <name> prints one in full`] : []),
    ...mod.exports.map((e) => `  ${held(e.sig, 90)}   ${gist(e.doc)}`.trimEnd()),
    ...(whole.length ? [`RE-EXPORTS all of ${whole.map((f) => f.module).join(', ')}`] : []),
    ...mod.from.filter((f) => f.names.length).map((f) => `RE-EXPORTS ${f.names.join(', ')} of ${f.module}`),
    ...citedLine([name, ...mod.exports.map((e) => e.name)], root)].join('\n');
}

/** A table as its module writes it: the rows a page copies and changes (4 KB of it). @param {Module} mod @param {Entry} e @returns {string[]} */
function rowsOf(mod, e) {
  const first = mod.lines[e.line], over = (/** @type {string} */ l) => !/^\s*(?:\/\/|\/?\*)/.test(l) && /;\s*(?:\/\/.*)?$/.test(l);
  if (!/^export const/.test(first) || over(first) || /=>|`\s*$/.test(first)) return [];
  let end = e.line + 1, n = 0, bytes = 0;
  while (end < mod.lines.length - 1 && !over(mod.lines[end])) end++;
  const rows = mod.lines.slice(e.line, end + 1);
  while (n < rows.length && (bytes += Buffer.byteLength(rows[n]) + 1) <= 4000) n++;
  return ['', ...rows.slice(0, n), ...(n < rows.length ? [`… lines ${e.line + n + 1}-${end + 1} of assets/engine/${mod.name}.js`] : [])];
}

/** An export, a type or a method in full, with the types its comment names. @param {Module} mod @param {Entry} e @param {string} root */
function entryText(mod, e, root) {
  const out = [`=== ${e.name}: assets/engine/${mod.name}.js:${e.line + 1} ===`, ...(e.sig.startsWith('type ') ? [] : [e.sig]), ...(e.doc ? [e.doc] : [])];
  const left = new Set(mod.types), far = new Set();
  for (let said = e.doc, next; (next = [...left].find((t) => new RegExp(`\\b${t.name}\\b`).test(said)));) {
    left.delete(next);
    if (next.of) { far.add(next.of); continue; }
    if (said.includes(next.doc)) continue;                                      // several types in one comment: printed once
    out.push('', `--- ${mod.types.filter((t) => t.doc === next?.doc).map((t) => t.name).join(', ')} ---`, next.doc);
    said += next.doc;
  }
  if (mod.exports.includes(e)) out.push(...rowsOf(mod, e));
  // what a class or a factory gives: the members in its body, or in that of the function whose result a type names
  const makers = [...out.join('\n').matchAll(/ReturnType<typeof (\w+)>/g)].map((m) => mod.lines.findIndex((l) => new RegExp(`^(?:export )?function ${m[1]}\\b`).test(l)));
  const inside = [...new Set([...(mod.exports.includes(e) ? [e.line] : []), ...makers])].filter((l) => l >= 0)
    .flatMap((l) => { let end = l + 1; while (/^(?:\s|$)/.test(mod.lines[end] ?? '}')) end++; return membersOf(mod, l + 1, end); });
  if (inside.length) out.push('', `METHODS (${inside.length}): ref.mjs api ${mod.name} <name> prints one in full`, ...inside.map((m) => `  ${held(m.sig, 90)}   ${gist(m.doc)}`));
  for (const m of out.join('\n').matchAll(/import\('(\.[^']+)'\)\.(\w+)/g)) far.add(`${beside(mod.name, m[1])} ${m[2]}`);
  return [...out, '', ...(far.size ? [`TYPES OF OTHER MODULES: ${[...far].map((t) => `ref.mjs api ${t}`).join(' · ')}`] : []), ...citedLine([e.name], root)].join('\n').trimEnd();
}

/**
 * What `ref.mjs api …` prints: the index, a folder, a module, or one name in full; the choices when a word fits several.
 * @param {string[]} words @param {string} [root] the skill folder @returns {string}
 */
export function apiText(words, root = SKILL_DIR) {
  const all = modulesOf(root), inner = /^gfx\/(?:passes|shaders)\//;
  if (!words.length) {
    return [`${all.length} MODULES. ref.mjs api <module>: its header and exports · api <folder>: the names a folder exports · api <name>: one export in full`,
      ...all.filter((m) => !inner.test(m)).map((m) => `${m.padEnd(21)} ${summary(moduleOf(m, root), Math.min(90, Math.floor(15000 / all.length) - 22))}`),   // under CAP_STEP however many there are
      `gfx/passes, gfx/shaders: the ${all.filter((m) => inner.test(m)).length} modules of the renderer's own passes (ref.mjs api gfx/passes)`].join('\n');
  }
  // several exports, as a cell of "Pick a kit" lists them: each in full, the header of a module they share once
  if (words.length > 1 && words.every((w) => MOVED[w])) return words.map(movedText).join('\n');
  const home = (/** @type {string} */ w) => all.find((m) => moduleOf(m, root).exports.some((/** @type {any} */ e) => e.name === w));
  if (words.length > 1 && words.every(home)) {
    /** @type {Set<any>} */ const seen = new Set();
    return words.map((w) => { const m = home(w), t = apiText(m && seen.has(m) ? [m, w] : [w], root); seen.add(m); return t; }).join('\n\n');
  }
  if (words.length > 2) throw new UsageError(`api takes a module and one name in it: ref.mjs api live/lamps createLamp (got ${words.length} words)`);
  const asked = words[0].replace(/^(?:\.\/)?(?:assets\/)?(?:engine\/)?/, '').replace(/(?:\.js|\/\*?)$/, '');
  if (words.length === 1 && all.some((m) => m.startsWith(`${asked}/`))) {
    const parts = all.filter((m) => m.startsWith(`${asked}/`)).map((m) => {
      const mod = moduleOf(m, root), names = mod.exports.map((e) => e.name).join(' ');
      return `${m}   ${summary(mod, 160)}${names && `\n    ${names}`}`;
    }).join('\n');
    return all.includes(asked) ? `${moduleText(asked, root)}\n\nITS PARTS, each imported by its own path\n${parts}` : parts;
  }
  const mods = all.includes(asked) ? [asked] : all.filter((m) => m.endsWith(`/${asked}`));
  if (words.length === 1 && mods.length === 1) return moduleText(mods[0], root);
  if (words.length === 1 && mods.length) return [`${mods.length} modules are called ${asked}:`, ...mods.map((m) => `  ref.mjs api ${m.padEnd(20)} ${summary(moduleOf(m, root), 100)}`)].join('\n');
  if (words.length === 2 && !mods.length) throw new UsageError(`no engine module "${words[0]}": ref.mjs api lists them`);
  const name = (words[1] ?? words[0]).replace(/\(.*$/, '').split('.').pop() ?? '';   // r.addLight, fx.veil(): the last word is the name
  const scope = (words.length === 2 ? [...new Set(mods.flatMap((m) => [...family(m, root)]))] : all).map((m) => moduleOf(m, root));
  const pick = (/** @type {(mod: Module) => Entry[]} */ list) => scope.flatMap((mod) => list(mod).filter((e) => e.name === name).map((e) => ({ mod, e })));
  let hits = pick((mod) => mod.exports);
  if (!hits.length) hits = pick((mod) => mod.types.filter((t) => !t.of));
  if (!hits.length && /^[\w$]+$/.test(name)) hits = pick((mod) => membersOf(mod, 1, mod.lines.length, name));
  const telling = hits.filter((h) => /^[^@]/.test(h.e.doc));                   // the one that says what it does, not its stand-ins
  if (telling.length) hits = telling;
  const whose = hits.filter((h) => h.mod.name === OWNERS[(words[1] ?? words[0]).split('.')[0]]);   // r.emit is the renderer's, fx.veilPath the fx batch's
  if (whose.length) hits = whose;
  const moved = movedText(name);
  if (moved && (!hits.length || (words.length === 1 && MOVED[name][2]))) return moved;
  if (hits.length && hits.every((h) => h.mod === hits[0].mod)) {
    const { mod, e } = hits[0], own = hits.map((h) => entryText(h.mod, h.e, root)).join('\n\n');
    // asked for by its name alone, an export brings the header of its module, which is the manual
    const manual = words.length === 1 && mod.exports.includes(e) && Buffer.byteLength(mod.header + own) < CAP_STEP;
    return manual ? `=== ${mod.name}: the header (without it: ref.mjs api ${mod.name} ${name}) ===\n${mod.header}\n\n${own}` : own;
  }
  if (hits.length) return [`${name} is in several modules:`, ...hits.map((h) => `  ref.mjs api ${h.mod.name} ${name}   ${h.e.sig}   ${gist(h.e.doc, 100)}`)].join('\n');
  if (words.length === 1 && rowFiles(root).some((f) => f.rows.some((r) => r.name === name))) return rowsText([name], root);
  const near = [...new Set(scope.flatMap((mod) => mod.exports.map((e) => e.name)))].filter((n) => n.toLowerCase().includes(name.toLowerCase())).slice(0, 8);
  throw new UsageError(`no module, export, type or method "${words.join(' ')}"${near.length ? `; near it: ${near.join(' ')}` : ''}; ref.mjs --find ${name} looks in the text`);
}

/** What the manual of a module says of a word: of its header, then of its exports; TYPES is its calls in full, one by one where they are many. @param {string} name @param {string} word @param {string} root */
function moduleWord(name, word, root) {
  const mod = moduleOf(name, root), calls = mod.exports.filter((e) => word !== 'TYPES' || e.sig.includes('(')), each = calls.map((e) => entryText(mod, e, root));
  if (word !== 'TYPES') return partOf([mod.header, ...each].join('\n\n'), word);
  const text = each.join('\n\n');
  if (Buffer.byteLength(text) > CAP_STEP) throw new UsageError(`${name} has the types of ${each.length} calls, one at a time: ref.mjs api <name> TYPES (${calls.map((e) => e.name).join(' ')})`);
  return text;
}

/** What `ref.mjs api …` prints: how to begin with an export (lib/manual.mjs), or what its manual says of a word @param {string[]} words @param {boolean} all @param {string} [root] */
export function cardText(words, all, root = SKILL_DIR) {
  const w = words[0] ?? '', at = w.replace(/\.js$/, ''), mods = modulesOf(root).filter((m) => m === at || m.endsWith(`/${at}`)), kit = !!w && !w.includes('/') && !mods.length && !modulesOf(root).some((m) => m.startsWith(`${w}/`));
  // a word of a module's manual that is no name in it: a section or an option, as after the call ("api live/lamps TYPES")
  if (!all && mods.length === 1 && words.length === 3) return cardText(words.slice(1), all, root);
  if (!all && mods.length === 1 && words.length === 2) {
    try { return apiText(words, root); } catch (e) { const part = moduleWord(mods[0], words[1], root); if (part) return part; throw e; }
  }
  if (all || !kit) return apiText(words, root);
  const has = (/** @type {string} */ n) => { try { return apiText([n], root); } catch { return ''; } };
  // a second word is an option of the first, unless it names a kit ("api addLight scatter", "api createLamp createWind")
  const part = words.length === 2 && !/^(?:create|make)[A-Z]/.test(words[1]) ? partOf(apiText([w], root), words[1]) : '';
  if (part) return part;
  if (words.every(has)) return words.map((n) => shortManual(n, has(n))).join('\n\n');
  if (words.length !== 2) return apiText(words, root);
  throw new UsageError(`the manual of ${w} says nothing of "${words[1]}": ref.mjs api ${w} lists its words, --all prints it whole`);
}

// ---- the light environment: env

/**
 * The fields a row of LIGHT_ENV_FIELDS documents: "gi.far / normal" is gi.far and gi.normal, "rim {dir, fg}" is rim, rim.dir, rim.fg.
 * @param {string} row @returns {string[]}
 */
export function envPaths(row) {
  /** @type {string[]} */ const out = [];
  let block = '';
  for (const part of row.split(' / ')) {
    const [, name, inner = ''] = /^([\w.]+)[^{]*(?:\{(.*)\})?/.exec(part) ?? ['', part];
    const at = block && !name.includes('.') ? `${block}.${name}` : name;
    if (!block && name.includes('.')) block = name.slice(0, name.lastIndexOf('.'));
    out.push(at, ...inner.replace(/\{[^}]*\}/g, '').split(/[,|:]/).map((s) => s.replace(/\W/g, '')).filter(Boolean).map((s) => `${at}.${s}`));
  }
  return out;
}

/** Text in lines of 118 characters at most, two spaces in. @param {string} s */
const wrapped = (s) => (oneLine(s).match(/\S(?:.{0,115}\S)?(?=\s|$)/g) ?? []).map((l) => `  ${l}`).join('\n');

/**
 * What `ref.mjs env …` prints: every field in one line, or in full those under a prefix; a field that has no row of
 * its own gives the row it stands in.
 * @param {ReadonlyArray<readonly [string, string, string, string]>} rows LIGHT_ENV_FIELDS @param {string} [prefix] @returns {string}
 */
export function envText(rows, prefix = '') {
  const legend = 'every field is optional; the colours of light and air are linear rgb, `palette` and the rings of `cycles` 0xRRGGBB, a vignette\'s color either; [bg] shapes light behind the play plane: never animate it (ref.mjs light 5)';
  if (!prefix) return [`LIGHT ENV: ${rows.length} rows, ${legend}. In full: ref.mjs env <prefix>`, ...rows.map(([name, value, means]) => `${name}   ${value}   ${held(gist(means), Math.max(40, 118 - name.length - value.length))}`)].join('\n');
  const q = prefix.replace(/^env\./, '').toLowerCase(), paths = rows.map((r) => envPaths(r[0]).map((p) => p.toLowerCase()));
  let hit = rows.filter((_, i) => paths[i].some((p) => p.startsWith(q)));
  if (!hit.length) hit = rows.filter((_, i) => paths[i].some((p) => p.endsWith(`.${q}`)));
  if (!hit.length) {
    const under = paths.map((ps) => Math.max(0, ...ps.filter((p) => q.startsWith(`${p}.`)).map((p) => p.length))), best = Math.max(...under);
    if (best) hit = rows.filter((_, i) => under[i] === best);
  }
  if (!hit.length) throw new UsageError(`no field "${prefix}" in the light environment; its blocks: ${[...new Set(rows.flatMap((r) => envPaths(r[0])).map((p) => p.split('.')[0]))].join(' ')}`);
  return [`LIGHT ENV ${prefix}: ${legend}`, ...hit.map(([name, value, means, range]) => `\n${name}\n  default ${value}${range && ` · usual ${range}`}\n${wrapped(means)}`)].join('\n');
}

// ---- --find

/**
 * What `ref.mjs --find …` prints: the kits (lib/words.mjs), sections, modules, env fields and scripts that hold the words, best first
 * (a rare word counts more than a common one, a title as much as the text), each with the line that holds the most of them. For
 * one thing by its name ("a chair") code and the tools rank last, and where no kit or title is called so it ends with the way to take it apart.
 * @param {string} query @param {ReadonlyArray<readonly [string, string, string, string]>} rows LIGHT_ENV_FIELDS @param {string} [root] @returns {string}
 */
export function findText(query, rows, root = SKILL_DIR) {
  const scripts = path.join(root, 'scripts');
  if (!stems(query).length) throw new UsageError('--find takes the words to look for: ref.mjs --find rope tear');
  /** @type {import('./lib/words.mjs').Place[]} */
  const shelf = [
    ...kitShelf(root),
    ...passages(root).filter((p) => p.sec).map((p) => ({ cmd: `ref.mjs ${p.file} ${p.sec}`, title: p.heading, name: p.heading, lines: p.text.split('\n').slice(1) })),
    ...modulesOf(root).map((m) => moduleOf(m, root)).map((m) => ({ cmd: `ref.mjs api ${m.name}`, title: `${m.name}: ${summary(m, 110)}`, name: m.name, lines: [...m.header.split('\n'), ...m.exports.map((e) => `${e.name}: ${gist(e.doc)}`)] })),
    ...rowFiles(root).flatMap((f) => f.rows.map((r) => ({ cmd: `ref.mjs rows ${r.name}`, title: `${r.name.toLowerCase().replace(/_/g, ' ')} ${r.group.split(/[ .(]/)[0]} ${f.name}`, lines: [], shown: `ROW ${r.name} for ${f.name}, ${r.group.split(/[ .(]/)[0]}` }))),
    ...exampleFiles(root).map((e) => ({ cmd: `new-project.mjs <dir> --example ${e.name}`, title: e.says.split('\n')[0], lines: e.says.split('\n').slice(1) })),
    ...rows.map((r) => ({ cmd: `ref.mjs env ${envPaths(r[0])[0]}`, title: r[0], lines: [r[2]], shown: `${r[0]}: ${gist(r[2])}` })),
    ...fs.readdirSync(scripts).filter((f) => f.endsWith('.mjs')).map((f) => helpOf(path.join(scripts, f)).split('\n')).filter((l) => l[0]).map((l) => ({ cmd: `node scripts/${l[0].split(' ')[0]}.mjs --help`, title: l[0], lines: l.slice(1) })),
  ];
  const now = query.split(/\s+/).map(movedText).filter(Boolean), { found, said, called, noun, says, line } = rank(shelf, query), shown = found.slice(0, 12);     // (now: a name that went, where it went)
  if (!found.length) return now.length ? now.join('\n') : [`FIND ${query}: nothing holds it. The skill has parts, not subjects; begin here, or look for what it is made of and how it moves`, ...lost(root)].join('\n');
  return [...now, `FIND ${query}${said && ` (read as: ${said})`}: ${shown.length} of ${found.length}, best first`, ...shown.map((c) => {
    const title = c.shown ?? c.title, l = line(c);
    return `${c.cmd.padEnd(30)}  ${held(title, 110)}${says(l) > says(title) ? `\n${' '.repeat(32)}${held(oneLine(l.replace(/^(?:[\s>|#]|- )+|\*\*/g, '')), 130)}` : ''}`;
  }), ...(called || now.length ? [] : [`no kit and no title is called "${noun}": the skill has parts, not subjects. Begin here:`, ...lost(root)])].join('\n');
}

const lightFields = async () => (await import(pathToFileURL(path.join(SKILL_DIR, ENGINE, 'gfx', 'lightenv.js')).href)).LIGHT_ENV_FIELDS;

async function main() {
  const { pos, opt } = parseArgs(process.argv.slice(2), { bools: ['own', 'all'], known: ['route', 'step', 'find'] });
  if (opt.help) { console.log(HELP); return 0; }
  if (opt.route !== undefined) {
    const kind = kindFor(opt.route);
    if (!kind) throw new UsageError(`--route expects one of ${KINDS.join(', ')} (or ${Object.keys(ALIASES).join(', ')}); got "${opt.route}"`);
    if (pos.length) throw new UsageError('--route takes no file: ref.mjs --route <kind> [--step <step>]');
    console.log(opt.step !== undefined ? stepText(kind, String(opt.step)).trimEnd() : routeLines(kind, SKILL_DIR, viewOf(opt.route)).join('\n'));
    return 0;
  }
  if (opt.step !== undefined) throw new UsageError('--step needs --route <kind>');
  if (opt.find !== undefined) { console.log(findText([opt.find, ...pos].join(' '), await lightFields())); return 0; }
  if (pos[0] === 'api') { console.log(cardText(pos.slice(1), !!opt.all)); return 0; }
  if (pos[0] === 'env') { console.log(envText(await lightFields(), pos[1])); return 0; }
  if (pos[0] === 'rows') { console.log(rowsText(pos.slice(1), SKILL_DIR)); return 0; }
  if (!pos.length) throw new UsageError(`give --route <kind>, or a file and a §: ref.mjs light 14 (--help; a look item: ${Object.keys(LOOK)[0]} reads ${LOOK[Object.keys(LOOK)[0]].ref})`);
  if (pos.length === 1) { console.log(fileLines(pos[0]).join('\n')); return 0; }
  console.log(sectionText(`${pos[0]} ${pos[1]}${opt.own ? ' --own' : ''}`).trimEnd());
  return 0;
}

if (isMain(import.meta.url)) runMain('ref', main);
