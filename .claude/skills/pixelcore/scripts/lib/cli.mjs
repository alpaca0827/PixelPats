// @ts-check
// Tiny shared CLI helpers for the pixelcore scripts (Node built-ins only).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Parse argv into positionals and options. `--k v`, `--k=v`, boolean flags listed in `bools`, `-h` = --help.
 * Repeatable options listed in `multi` collect into arrays. Options in `optional` take a value only when the next
 * argument does not start with '-' (else they are `true`). `--no-<name>` sets a bool / optional option to false.
 * `known` lists the value options; with it, any option that is not known / bool / multi / optional is a UsageError
 * (a misspelt or foreign flag must fail loudly, never be ignored or swallow a positional).
 * @param {string[]} argv
 * @param {{ bools?: string[], multi?: string[], optional?: string[], known?: string[] }} [spec]
 * @returns {{ pos: string[], opt: Record<string, any> }}
 */
export function parseArgs(argv, { bools = [], multi = [], optional = [], known } = {}) {
  const B = new Set(['help', ...bools]), M = new Set(multi), O = new Set(optional);
  const K = known ? new Set([...known, ...B, ...M, ...O]) : null;
  /** @type {string[]} */ const pos = [];
  /** @type {Record<string, any>} */ const opt = {};
  for (const k of M) opt[k] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h') { opt.help = true; continue; }
    if (!a.startsWith('--') || a.length === 2) { pos.push(a); continue; }
    const eq = a.indexOf('=');
    const key = eq < 0 ? a.slice(2) : a.slice(2, eq);
    if (K && !K.has(key) && !(key.startsWith('no-') && K.has(key.slice(3)))) {
      throw new UsageError(`unknown option --${key} (accepted: ${[...K].filter((k) => k !== 'help').map((k) => '--' + k).join(' ')})`);
    }
    let val;
    if (eq >= 0) val = a.slice(eq + 1);
    else if (B.has(key)) val = true;
    else if (key.startsWith('no-') && (B.has(key.slice(3)) || O.has(key.slice(3)))) { opt[key.slice(3)] = false; continue; }
    else if (O.has(key)) val = i + 1 < argv.length && !argv[i + 1].startsWith('-') ? argv[++i] : true;
    else {
      if (i + 1 >= argv.length) throw new UsageError(`option --${key} needs a value`);
      val = argv[++i];
    }
    if (M.has(key)) opt[key].push(val); else opt[key] = val;
  }
  return { pos, opt };
}

/** Error for bad command-line usage (scripts exit with code 2 on it). */
export class UsageError extends Error {}

/**
 * The folder temporary files go to: the system's, or the one TMPDIR names (TEMP on Windows), made when it is not there.
 * One that cannot be written says so, with the way out. @returns {string}
 */
export function tempBase() {
  const dir = path.resolve(os.tmpdir());
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
  } catch (e) { throw new Error(`the temp folder ${dir} cannot be written (${/** @type {any} */ (e).code}): name one that can, TMPDIR=<dir>`); }
  if (process.env.TMPDIR) process.env.TMPDIR = dir;                    // (a browser started from here reads it from another folder)
  return dir;
}

/** Where a path leads: name by name as the system goes, each link followed before the ".." after it, and one whose file is not there yet too. @param {string} f */
function leadsTo(f) {
  const names = (/** @type {string} */ s) => s.slice(path.parse(s).root.length).split(path.sep === '\\' ? /[\\/]+/ : /\/+/);
  let at = path.isAbsolute(f) ? path.parse(f).root : process.cwd(), todo = names(f), links = 0;
  while (todo.length) {
    const n = /** @type {string} */ (todo.shift());
    if (n === '' || n === '.') continue;
    if (n === '..') { at = path.dirname(at); continue; }
    const p = path.join(at, n);
    let to = '';
    try { to = fs.readlinkSync(p); } catch { at = p; continue; }                 // (no link, or nothing there)
    if (++links > 40) throw new UsageError(`${f}: its links run in a circle`);
    if (path.isAbsolute(to)) at = path.parse(to).root;
    todo = [...names(to), ...todo];
  }
  return at;
}

/** What tells one file from another: the file itself, or, when it is not there yet, its place in the nearest folder that is. @param {string} f */
function fileKey(f) {
  const id = (/** @type {string} */ p) => { try { const s = fs.statSync(p, { bigint: true }); return `${s.dev}:${s.ino}`; } catch { return ''; } };
  let p = leadsTo(f), rest = '', k = id(p);
  while (!k && path.dirname(p) !== p) { rest = `/${path.basename(p)}${rest}`; p = path.dirname(p); k = id(p); }
  return k + (process.platform === 'darwin' || process.platform === 'win32' ? rest.toLowerCase() : rest);
}

/**
 * The files a page is made of, for checkOutputs: the page itself, every module it loads (its copy of the engine too), every file
 * one of them names in quotes (a plan, rows, a picture, a sound), and index.html, plan.json and DECISIONS.md beside it.
 * @param {any} page main.js, or the page's .html as a path or a url (one of a local server: its path from the current folder)
 * @returns {string[]} the files that are there; none for a page that is not
 */
export function pageFiles(page) {
  // (what stands in quotes may be a sentence: too long for a name, or with a file where a folder would be)
  const file = (/** @type {string} */ f) => { try { return !!fs.statSync(f, { throwIfNoEntry: false })?.isFile(); } catch { return false; } };
  let first = String(page ?? '');
  if (!file(first)) {
    first = first.replace(/[?#].*$/, '');
    try { if (/^file:/i.test(first)) first = fileURLToPath(first); else if (/^https?:/i.test(first)) first = `.${decodeURIComponent(new URL(first).pathname)}`; } catch { return []; }
    if (first && fs.statSync(first, { throwIfNoEntry: false })?.isDirectory()) first = path.join(first, 'index.html');
    if (!first || !file(first)) return [];
  }
  const own = fs.realpathSync(first), home = path.dirname(own), found = new Set([own, ...['index.html', 'plan.json', 'DECISIONS.md'].map((f) => path.join(home, f)).filter(file)]);
  for (const f of found) {                                                     // (what is found on the way is walked too)
    if (!/\.(m?js|html?|json|css)$/i.test(f)) continue;
    const text = fs.readFileSync(f, 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '');
    for (const [, , a, b] of text.matchAll(/(["'`])([^"'`\n]+\.[a-z\d]{2,5}(?:[?#][^"'`\n]*)?)\1|\b(?:src|href)=([^\s"'>]+)/gi)) {
      const name = (a ?? b).replace(/[?#].*$/, '');
      if (/^[a-z][a-z\d+.-]*:/i.test(name)) continue;
      // (a module's import counts from its own folder, what a page fetches from the page's)
      for (const dir of new Set([path.dirname(f), home])) { const to = path.join(dir, name); if (!found.has(to) && file(to)) found.add(to); }
    }
  }
  return [...found];
}

/**
 * The files a run is about to write, checked before it writes the first: each has the ending of what goes into it, none is
 * a file the run reads, no two are one. A UsageError otherwise. Names count as files do: through links, in upper or lower case.
 *   checkOutputs([['--out', opt.out, '.js'], ['--sheet', opt.sheet, '.png']], [...pageFiles(pos[0]), opt.input]);
 * @param {[name: string, file: any, ends?: string | string[]][]} outs what the message calls it, the path (one that was not
 *   given is skipped) and the ending or endings it may have: '.png' for a picture
 * @param {Iterable<any>} [ins] the files the run reads (one that was not given is skipped)
 */
export function checkOutputs(outs, ins = []) {
  const read = new Set([...ins].filter(Boolean).map((f) => fileKey(String(f))));
  /** @type {Map<string, string>} */ const taken = new Map();
  for (const [name, given, ends] of outs) {
    if (given === undefined || given === null || given === false) continue;
    if (given === true || given === '') throw new UsageError(`${name} needs a file name`);
    const file = String(given), kinds = ends === undefined ? [] : [ends].flat(), k = fileKey(file);
    if (kinds.length && !kinds.some((e) => file.toLowerCase().endsWith(e))) throw new UsageError(`${name} ${file} must be a ${kinds.join(' or ')} file`);
    if (read.has(k)) throw new UsageError(`${name} ${file} is also an input; refusing to overwrite it`);
    if (taken.has(k)) throw new UsageError(`${taken.get(k)} and ${name} are one file: ${file}`);
    if (fs.statSync(file, { throwIfNoEntry: false })?.isDirectory()) throw new UsageError(`${name} ${file} is a folder; name a file`);
    taken.set(k, name);
  }
}

/**
 * Number option with validation.
 * @param {any} v @param {string} name @param {number} [def]
 * @returns {number}
 */
export function num(v, name, def) {
  if (v === undefined || v === null || v === '') {
    if (def === undefined) throw new UsageError(`--${name} is required`);
    return def;
  }
  const n = Number(v);
  if (!Number.isFinite(n)) throw new UsageError(`--${name} expects a number, got "${v}"`);
  return n;
}

/**
 * Parse "WxH" (also "W,H") into [w, h] positive integers.
 * @param {string} s @param {string} [name]
 * @returns {[number, number]}
 */
export function parseSize(s, name = 'size') {
  const m = /^(\d+)\s*[x,X]\s*(\d+)$/.exec(String(s).trim());
  if (!m || +m[1] <= 0 || +m[2] <= 0) throw new UsageError(`--${name} expects WxH (e.g. 640x360), got "${s}"`);
  return [Number(m[1]), Number(m[2])];
}

/**
 * Parse "x,y" into {x, y} numbers.
 * @param {string} s @param {string} [name]
 */
export function parseXY(s, name = 'cam') {
  const p = String(s).split(',').map(Number);
  if (p.length !== 2 || !p.every(Number.isFinite)) throw new UsageError(`--${name} expects x,y (e.g. 120,0), got "${s}"`);
  return { x: p[0], y: p[1] };
}

/**
 * Run an async main(), mapping errors to exit codes: UsageError -> 2, other errors -> 1. main() returns the exit code.
 * env PX_TIMEOUT=<s> exits 1 after that many seconds.
 * @param {string} name script name for messages
 * @param {() => Promise<number | void> | number | void} main
 */
export function runMain(name, main) {
  // PX_TIMEOUT=<seconds>: a watchdog for any script (macOS has no `timeout` command)
  const limit = Number(process.env.PX_TIMEOUT);
  if (limit > 0) setTimeout(() => { console.error(`${name}: TIMEOUT after ${limit} s (PX_TIMEOUT)`); process.exit(1); }, limit * 1000).unref();
  Promise.resolve().then(main).then(
    (code) => process.exit(code ?? 0),
    (e) => {
      if (e instanceof UsageError) { console.error(`${name}: ${e.message} (see --help)`); process.exit(2); }
      console.error(`${name}: ERROR ${process.env.PX_DEBUG ? e.stack : e.message}`);
      process.exit(1);
    },
  );
}

/**
 * True when this module is the one Node was told to run (its CLI entry-point check). Compares real
 * paths, not raw URLs: a script reached through a symlink (how agents install shared skills) keeps
 * process.argv[1] as the symlink path while import.meta.url is Node's resolved real path, so a plain
 * `===` on the URLs never matches and the script silently no-ops.
 * @param {string} url import.meta.url of the calling module
 */
export function isMain(url) {
  try {
    return fs.realpathSync(process.argv[1] ?? '') === fs.realpathSync(fileURLToPath(url));
  } catch {
    return false;
  }
}

/** @param {number} bytes */
export function fmtBytes(bytes) {
  return bytes >= 1e6 ? `${(bytes / 1e6).toFixed(2)} MB` : bytes >= 1e3 ? `${(bytes / 1e3).toFixed(1)} KB` : `${bytes} B`;
}
