// @ts-check
// A manual cut to what one needs to begin with a kit: what it is, its example (it runs as it stands), which one to take, and the
// names of all the rest. ref.mjs api <name> prints this card; a word after the name brings the section or the option it names,
// --all the whole. Pure text functions, and helpOf, the help of a script as --find reads it.
import fs from 'node:fs';
import path from 'node:path';

/** A title is a run of capitals at the start of a line: "OPTIONS (px at …)", "HOW IT MOVES   Every tongue …" */
const TITLE = /^((?:A )?[A-Z][A-Z'&/-]+(?: (?:[A-Z][A-Z'&/-]+|A(?= [A-Z]{2})))*)(?=[ .:(]|$)/;
/** what the script adds itself, and blocks whose words are no options */
const ADDED = /^(?:TYPES OF OTHER MODULES|IN THE REFERENCES)$/, PROSE = /^(?:COST|LIMITS|HOW|NOT|NOTE|WHY|LOOPS?)\b/;
/** the longest card before its list, bytes: an example and a paragraph; what is shorter as a whole is printed whole */
export const CARD = 1500, WHOLE = 2400;

/** The text before the first title, then one block a title; the export's own text, with the type of every option, is the block TYPES. @param {string} text @returns {{ title: string, text: string }[]} */
export function blocksOf(text) {
  const out = [{ title: '', text: '' }];
  let before = '';
  for (const line of text.split('\n')) {
    const t = /^=== .* ===$/.test(line) && out[out.length - 1].text ? 'TYPES' : TITLE.exec(line)?.[1] ?? '';
    // (capitals in the middle of a sentence may begin a line too: a title follows an end or a list, or has its colon or its column behind it)
    if (t.length > 2 && (t === 'TYPES' || !/^\S.*[\w,'-]$/.test(before) || /^(?:: | {2})/.test(line.slice(t.length)))) out.push({ title: t, text: line });
    else out[out.length - 1].text += `${out[out.length - 1].text ? '\n' : ''}${line}`;
    before = line.trimEnd();
  }
  return out.map((b) => ({ title: b.title, text: b.text.trimEnd() }));
}

/** The options a block explains: the first word of its lines and what follows a dot, `names` in a method's text. @param {string} text @returns {string[]} */
export function namesOf(text) {
  const out = new Set();
  for (const line of text.split('\n')) {
    const first = /^(?:[A-Z][A-Z ]*\s{2,}| {2,16})\[?([a-z]\w*)(?=[ ,/:?([]|$)/.exec(line);
    if (first && !/^(?:the|a|an|and|or|of|in|on|is|it|to|from|with|at|by|as|if|for|so|what|when|each|every|its|then|one|no|not|const|life|r|app)$/.test(first[1])) out.add(first[1]);
    for (const m of line.matchAll(/(?:^|\s)`(\w+)`(?= \(|:|,| =)/g)) out.add(m[1]);
    for (const m of line.matchAll(/ · ([a-z]\w{0,13})(?= [\d([{'<]|:| [a-z]+ )/g)) out.add(m[1]);
  }
  return [...out];
}

/** at most n characters of a text, cut at the end of a line @param {string} text @param {number} n */
const cut = (text, n) => { if (text.length <= n) return text; const at = text.lastIndexOf('\n', n); return `${text.slice(0, at > n / 3 ? at : n).trimEnd()}\n…`; };
const kb = (/** @type {number} */ n) => `${(n / 1000).toFixed(1)} KB`;

/** What the code says of the call itself: its signature and the words before its first tag; '' where it leaves them to the header of its file. @param {string} name @param {string} text */
function ownWords(name, text) {
  const lines = text.split('\n'), at = lines.findIndex((l) => l.startsWith(`=== ${name}: `) && / ===$/.test(l) && !/: the header /.test(l)) + 1;
  if (!at) return '';
  let end = at + 1;
  while (end < lines.length && !/^(?:@|=== |--- )/.test(lines[end])) end++;
  const words = lines.slice(at, end).join('\n').trim();
  return /\(the header\)/.test(words) || words.replace(/\s+/g, ' ').length < 160 ? '' : words;
}
/** Does a text show the call at work? A line of a list ("createRotor(o)   arms round a hub") does not. @param {string} text @param {string} base "name(" */
const shows = (text, base) => text.split('\n').some((l) => l.includes(base) && !(l.trimStart().startsWith(base) && /^[^)]*\) {2,}\S/.test(l.trimStart())));

/**
 * The card of a manual. @param {string} name as it was asked for @param {string} text the whole manual, as apiText gives it
 * @returns {string}
 */
export function shortManual(name, text) {
  if (text.length <= WHOLE) return text;
  const all = blocksOf(text.replace(/^=== (\S+): the header .*===\n/, '')), base = `${name.replace(/^\w+\./, '')}(`;
  let head = all[0].text, n = 1;                              // up to its example, where a title comes before it
  while (n < all.length - 1 && all[n].title !== 'TYPES' && head.length < CARD / 2 && (head.length < 200 || !head.includes(base))) head += `\n\n${all[n++].text}`;
  let first = cut(head.trim(), CARD);
  // a file about several calls: this one's own words first
  const mine = shows(first, base) ? '' : ownWords(name, text);
  if (mine) { first = `${cut(mine, CARD)}\n\nIts file: ${all.map((b) => b.text).join(' ').replace(/\s+/g, ' ').trim().slice(0, 150)} …`; n = 1; }
  const at = mine ? mine.slice(mine.indexOf(base) + base.length) : first;
  if (mine ? !shows(at, base) : !first.includes(base)) { const p = text.split(/\n\s*\n/).find((q) => (mine ? shows(q, base) : q.includes(base)) && !q.startsWith('===') && !first.includes(q.slice(0, 60))); if (p) first += `\n\n${cut(p, 600)}`; }
  const rest = all.slice(n), which = rest.find((b) => /^WHICH\b/.test(b.title));
  const more = rest.filter((b) => b !== which && b.text.length > 60 && !ADDED.test(b.title)), list = more.map((b) => {
    const names = PROSE.test(b.title) || b.title === 'TYPES' ? [] : namesOf(b.text);
    return `  ${b.title}${b.text.length > 900 ? ` (${kb(b.text.length)})` : ''}${names.length ? `: ${names.slice(0, 22).join(' ')}${names.length > 22 ? ' …' : ''}` : ''}`;
  });
  const own = more.length ? [] : namesOf(text);
  return [`=== ${name}: how to begin (the whole manual, ${kb(text.length)}: ref.mjs api ${name} --all) ===`, first,
    ...(which ? ['', cut(which.text, 700)] : []),
    '', `MORE, once you need it: ref.mjs api ${name} <WORD>, a section or an option of these`, ...list, ...(own.length ? [`  ${own.join(' ')}`] : [])].join('\n');
}

/**
 * What a manual says of one word: the section of that title, else each place that explains or names it, with the lines that
 * belong to it. '' when it says nothing. @param {string} text @param {string} word @returns {string}
 */
export function partOf(text, word) {
  const block = blocksOf(text).find((b) => b.title && b.title.toLowerCase().split(' ').includes(word.toLowerCase())) ?? blocksOf(text).find((b) => b.title.toLowerCase() === word.toLowerCase());
  if (block && word === word.toUpperCase()) return block.text;
  const lines = text.split('\n'), whole = new RegExp(`(?<![\\w.])${word.replace(/[^\w]/g, '\\$&')}(?!\\w)`), deep = (/** @type {string} */ l) => l.length - l.trimStart().length;
  /** @type {string[]} */ const out = [];
  for (let i = 0; i < lines.length && out.length < 60; i++) {
    if (!whole.test(lines[i])) continue;
    out.push(lines[i]);
    for (let k = 1; k <= 4 && i + 1 < lines.length && lines[i + 1].trim() && deep(lines[i + 1]) > deep(lines[i]); k++) out.push(lines[++i]);
  }
  return out.join('\n') || (block ? block.text : '');
}

/** The text of a template literal from behind its opening mark, "…" for what it computes, and where it ends. @param {string} src @param {number} i @returns {[string, number]} */
function templateAt(src, i) {
  let out = '';
  for (; i < src.length && src[i] !== '`'; i++) {
    if (src[i] === '\\') { i++; out += src[i] === 'n' ? '\n' : src[i]; continue; }
    if (!src.startsWith('${', i)) { out += src[i]; continue; }
    for (let deep = 0; i < src.length; i++) {
      const c = src[i];
      if (c === '`') i = templateAt(src, i + 1)[1];
      else if (c === "'" || c === '"') { for (i++; src[i] !== c && i < src.length; i++) if (src[i] === '\\') i++; }
      else if (c === '{') deep++; else if (c === '}' && !--deep) break;
    }
    out += '…';
  }
  return [out, i];
}
/** The help text of a script: the template that opens with its name. @param {string} file */
export function helpOf(file) {
  const src = fs.readFileSync(file, 'utf8'), at = src.indexOf(`\`${path.basename(file, '.mjs')} — `);
  return at < 0 ? '' : templateAt(src, at + 1)[0];
}
