#!/usr/bin/env node
// @ts-check
// new-project — start a pixelcore project: copy the engine and the first page of the deliverable into a folder and
// set the internal resolution. See --help.

import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, runMain, UsageError, isMain } from './lib/cli.mjs';
import { KINDS, ALIASES, VIEWS, ROUTES, kindFor, routeFor, viewOf } from './lib/routes.mjs';
import { exampleFiles } from './lib/rows.mjs';

const SCRIPTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const SKILL_DIR = path.dirname(SCRIPTS_DIR);

/** Aspect presets -> internal size. */
export const PRESETS = {
  '16:9': [640, 360], '16:9-small': [480, 270], '16:9-tiny': [320, 180], '4:3': [480, 360], '1:1': [360, 360],
  '9:16': [360, 640], '21:9': [840, 360],
};

/**
 * A port for this project, stable per folder (8100–8899), so two projects never fight over one server port.
 * @param {string} dir
 */
export function projectPort(dir) {
  let h = 2166136261;
  for (const ch of path.resolve(dir)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return 8100 + (h % 800);
}

/**
 * Is a TCP port free on this machine right now (nothing listening on it, IPv4 or IPv6)?
 * @param {number} port @returns {Promise<boolean>}
 */
export function portFree(port) {
  const tryHost = (/** @type {string | undefined} */ host) => new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', (/** @type {any} */ e) => resolve(e && e.code === 'EADDRNOTAVAIL' ? true : false));
    srv.listen({ port, host, exclusive: true }, () => srv.close(() => resolve(true)));
  });
  return tryHost(undefined).then((a) => (a ? tryHost('127.0.0.1') : false));
}

/**
 * The project's port: its stable hash port when that is free, else the next free one (wrapping inside 8100–8899).
 * @param {string} dir @param {(port: number) => Promise<boolean>} [isFree]
 * @returns {Promise<{ port: number, stable: number, moved: boolean }>}
 */
export async function freeProjectPort(dir, isFree = portFree) {
  const stable = projectPort(dir);
  for (let i = 0; i < 800; i++) {
    const p = 8100 + ((stable - 8100 + i) % 800);
    if (await isFree(p)) return { port: p, stable, moved: p !== stable };
  }
  throw new Error('no free port in 8100-8899');
}

/** Files of the starter that are the USER's once written: --force never overwrites them. */
export const KEEP_IF_PRESENT = new Set(['DECISIONS.md']);

/** Marker that tells new-project which starter lines carry the internal size. */
export const SIZE_MARKER = 'px:size';
/** Marker of the line that holds the work's own seed (engine core/style.js). */
export const SEED_MARKER = 'px:seed';
/** An example with this marker is drawn for a frame at least as wide as it is high. */
const LANDSCAPE_MARKER = 'px:landscape';
/** A seed for the project in this folder, by its name, 1 … 9973: two works that ask for a moon get two. @param {string} dir */
export function projectSeed(dir) {
  let h = 7;
  for (const c of path.basename(path.resolve(dir))) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return 1 + (h % 9973);
}

/** Where rounds run and where the clock is looked for: the same words round.mjs --start prints. */
export const FOLDER_LINE = 'run round.mjs from the project folder (the one with index.html); it finds this clock there or up to two folders above';

/** The kinds whose first page reads plan.json (the others bring their own frame). */
const PLAN_KINDS = ['still', 'loop', 'film', 'game', 'ui'];

/** What a builder of --team can own, back to front: the order main.js bakes and draws the modules in. */
export const TEAM_ROLES = ['far', 'mid', 'lead', 'prop', 'life', 'near'];

/**
 * Parse --team: names, each with its role after a colon when the name is not a role word itself. With no lead among
 * them the first name without a role is the lead; every other one owns a thing on the play plane ('prop').
 * @param {string} s @returns {{ name: string, role: string }[]} back to front
 */
export function parseTeam(s) {
  const team = s.split(',').map((part) => {
    const [name, role] = part.trim().split(':');
    if (!/^[a-z]\w*$/i.test(name)) throw new UsageError(`--team: "${name}" cannot name a folder and a module; use letters, digits and _, a letter first`);
    if (role !== undefined && !TEAM_ROLES.includes(role)) throw new UsageError(`--team ${name}:${role}: a role is one of ${TEAM_ROLES.join(', ')}`);
    return { name, role: role ?? (TEAM_ROLES.includes(name) ? name : '') };
  });
  if (new Set(team.map((b) => b.name.toLowerCase())).size < team.length) throw new UsageError('--team names the same builder twice');
  const lead = team.some((b) => b.role === 'lead') ? undefined : team.find((b) => !b.role);
  if (lead) lead.role = 'lead';
  for (const b of team) b.role ||= 'prop';
  return team.sort((a, b) => TEAM_ROLES.indexOf(a.role) - TEAM_ROLES.indexOf(b.role));
}

/**
 * The decisions template for one kind: the Deliverable line leads with the kind word (the scripts read it), the
 * Anchor line says none, a still's Motion line says so, and a character gets its own four lines in place of Planes
 * to Light. Lines the kind has no use for are dropped; everything else stays the template's prompt.
 * @param {string} text the template (assets/starter/DECISIONS.md) @param {string} kind one of KINDS @param {'above' | 'toy'} [view] @returns {string}
 */
export function decisionsFor(text, kind, view) {
  const head = text.slice(0, Math.max(0, text.search(/^- \*\*/m))), bullets = text.slice(head.length).split(/\n(?=- \*\*)/);
  const name = (/** @type {string} */ b) => (/^- \*\*([^:*]+):?\*\*/.exec(b) || ['', ''])[1].trim().toLowerCase();
  const sheet = kind === 'character', scroll = kind === 'game' || kind === 'loop' || kind === 'film';
  /** @type {string[]} */ const out = [];
  for (const b of bullets) {
    const n = name(b);
    if (n === 'deliverable') out.push(`- **Deliverable:** ${view === 'toy' ? view : kind}${view === 'above' ? ' seen from above' : ''} — ${(/format \([\s\S]*$/.exec(b) || ['format, length, files to hand over.'])[0].trimEnd()}`);
    else if (n === 'anchor') out.push('- **Anchor:** none');
    else if (n === 'motion' && kind === 'still') out.push('- **Motion:** none: still.');
    else if (n === 'opening view' && !scroll) continue;
    else if (sheet && ['planes', 'edges', 'shapes', 'forms', 'materials', 'light', 'motion', 'regions to check'].includes(n)) continue;
    else if (n.startsWith('a character')) { if (sheet) for (const m of b.matchAll(/^ {2}\*\*(\w+):\*\* (.*)$/gm)) out.push(`- **${m[1]}:** ${m[2]}`); }
    else out.push(b.trimEnd());
  }
  return `${head}${out.join('\n')}\n`;
}

// (made here: ref.mjs --find reads the help text up to its first inner backtick)
const ALIAS_LIST = Object.entries(ALIASES).map(([a, k]) => `${a} = ${k}`).join(', ');
const PRESET_LIST = Object.entries(PRESETS).map(([k, v]) => `                     ${k.padEnd(11)} ${v[0]}x${v[1]}`).join('\n');

const HELP = `new-project — copy the pixelcore engine and the first page of a deliverable into a new folder

  node scripts/new-project.mjs <dir> [--kind <kind>] [--view above] [--team <a,b,...>] [--size 640x360] [--force]
  node scripts/new-project.mjs <dir> --example <name> [--size 640x360]

  <dir>            target folder (created; must be empty unless --force)
  --kind <k>       the deliverable: ${KINDS.join(', ')} (${ALIAS_LIST}).
                   main.js is then that kind's first page (assets/pages/: ${[...new Set([...KINDS.map((k) => ROUTES[k].page), ...Object.values(VIEWS).map((v) => v.page)])].join(', ')}; a film starts
                   from loop.js, a toy from its own page), DECISIONS.md opens with the kind and "Anchor: none", and a page that reads a plan
                   gets plan.json, the template plan at --size (one grey mass), so it runs at once: replace it with
                   yours. Without --kind: the starter, a side-view demo scene to take apart
  --example <name> main.js is a worked example of assets/examples/ (${exampleFiles(SKILL_DIR).map((e) => e.name).join(', ')}): one page that
                   combines a few mechanisms, its first lines say which. Nobody has to read one; ref.mjs --find names it.
                   They are drawn wide: one that does not fit a portrait --size says so
  --view above     with --kind game: a floor seen from above in place of a level seen from the side. The page is above.js: a
                   hero who walks eight ways, walls, a gap, things to pick up, a camera that follows both ways; the plan
                   is two frames each way and says view: "above"
  --team <a,b,..>  one loop (or --kind film, still) from several builders: main.js (the page and the module contract),
                   scene/shared.js (length, loop or film, scene size, camera, planes, places, ramps, light, wind: the
                   lead's) and one folder per builder, scene/<name>/index.js with bake, draw, lights and boxes. It
                   runs at once, on placeholders.
                   lead, far, mid, life and near get that plane's module; another name takes its role after a colon
                   (--team lead,sky:far,crowd:life), else a thing of its own on the play plane; with no lead the first
                   such name leads. ?solo=<name> shows one module under every module's lamps. A builder joins later
                   with --force and the longer list: files under scene/ are kept, main.js is written again
  --size <s>       internal resolution: WxH (any size) or a preset:
${PRESET_LIST}
                   (default 640x360)
  --force          write into a non-empty folder (existing files with the same names are overwritten)
  --no-engine      do not copy the engine (e.g. you keep one engine copy elsewhere)
  --assets <dir>   take engine/, starter/ and pages/ from this folder instead of the skill's assets/ (for custom templates)

Copies <skill>/assets/engine -> <dir>/engine and <skill>/assets/starter/* -> <dir>/ (index.html, main.js and
DECISIONS.md, the one-page decisions template; an existing DECISIONS.md is never overwritten, an existing plan.json
neither). The size is written into every starter line that carries the marker "${SIZE_MARKER}" (width: N /
height: N / NxN on that line); a page that reads plan.json takes its frame from the plan. A seed of the project's own, by the
folder's name, goes into the line with "${SEED_MARKER}" or into plan.json: its walls, hills and moons are not the last work's. A missing
starter is skipped with a warning (the engine is still copied). Prints the next steps with a port that is FREE now:
the folder's stable port (a hash of its path, 8100-8899), or the next free one when something already listens there.
Exit codes: 0 ok · 1 copy failed / nothing to copy · 2 bad arguments.
`;

/**
 * Parse --size: WxH or a preset name.
 * @param {string | undefined} s
 * @returns {[number, number]}
 */
export function parseProjectSize(s) {
  if (!s) return [640, 360];
  if (s in PRESETS) return /** @type {[number, number]} */ (PRESETS[/** @type {keyof typeof PRESETS} */ (s)]);
  const m = /^(\d+)\s*[xX]\s*(\d+)$/.exec(s.trim());
  if (!m) throw new UsageError(`--size expects WxH or one of ${Object.keys(PRESETS).join(', ')} (got "${s}")`);
  const w = Number(m[1]), h = Number(m[2]);
  if (w < 16 || h < 16 || w > 4096 || h > 4096) throw new UsageError('--size must be between 16 and 4096 px per side');
  return [w, h];
}

/**
 * Copy a tree (files only, skipping dot-files). Returns the number of files copied.
 * @param {string} src @param {string} dst @param {string[]} copied relative paths (pushed)
 * @param {string} relBase
 */
function copyTree(src, dst, copied, relBase) {
  let n = 0;
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    if (ent.name.startsWith('.')) continue;
    const s = path.join(src, ent.name), d = path.join(dst, ent.name);
    if (!relBase && (ent.name === 'team' || (KEEP_IF_PRESENT.has(ent.name) && fs.existsSync(d)))) continue;   // (team/: writeTeam)
    if (ent.isDirectory()) n += copyTree(s, d, copied, path.posix.join(relBase, ent.name));
    else if (ent.isFile()) { fs.copyFileSync(s, d); copied.push(path.posix.join(relBase, ent.name)); n++; }
  }
  return n;
}

/**
 * Rewrite the size on marked lines of a text file, and the seed on its own (`seed` 0: left as it is). Returns the number of size lines changed.
 * @param {string} file @param {number} w @param {number} h @param {number} [seed]
 */
export function applySize(file, w, h, seed = 0) {
  const src = fs.readFileSync(file, 'utf8');
  let changed = 0, seeded = false;
  const out = src.split('\n').map((line) => {
    if (seed && line.includes(SEED_MARKER)) { seeded = true; return line.replace(/(\bSEED\s*=\s*)\d+/, `$1${seed}`); }
    if (!line.includes(SIZE_MARKER)) return line;
    const next = line
      .replace(/(\bwidth\s*[:=]\s*)\d+/g, `$1${w}`)
      .replace(/(\bheight\s*[:=]\s*)\d+/g, `$1${h}`)
      .replace(/\b\d{2,4}x\d{2,4}\b/g, `${w}x${h}`);
    if (next !== line) changed++;
    return next;
  }).join('\n');
  if (changed || seeded) fs.writeFileSync(file, out);
  return changed;
}

/**
 * Write a team's page from the templates in assets/starter/team: main.js with a line per builder, scene/shared.js, and
 * scene/<name>/index.js from the template of each builder's role. What is under scene/ already is kept.
 * @param {string} src @param {string} dir @param {{ name: string, role: string }[]} team back to front
 * @param {string} kind a film does not loop, a still does not move: shared.js says so @returns {string[]} the files written, relative to dir
 */
function writeTeam(src, dir, team, kind) {
  /** @type {string[]} */ const written = [];
  const put = (/** @type {string} */ rel, /** @type {string} */ from, /** @type {(text: string) => string} */ edit) => {
    const file = path.join(dir, rel);
    if (rel !== 'main.js' && fs.existsSync(file)) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, edit(fs.readFileSync(path.join(src, from), 'utf8')));
    written.push(rel);
  };
  put('main.js', 'main.js', (text) => text.replace(/^(.*)  \/\/ px:module$/m, (_, line) => team.map((b) => line.replaceAll('__NAME__', b.name)).join('\n')));
  put('scene/shared.js', 'scene/shared.js', (text) => (kind === 'film' ? text.replace(/^(export const LOOP = )true;$/m, '$1false;') : kind === 'still' ? text.replace(/^(export const STILL = )false;$/m, '$1true;') : text));
  // the things of their own, spread over the ground; one that comes later stands in the widest gap the others leave
  const props = team.filter((b) => b.role === 'prop').map((b) => path.join(dir, 'scene', b.name, 'index.js')), old = props.filter((f) => fs.existsSync(f));
  const taken = old.flatMap((f) => [...fs.readFileSync(f, 'utf8').matchAll(/^const X = Math\.round\(W \* (0\.\d+)\)/gm)].map((m) => Number(m[1])));
  const place = (/** @type {string} */ f) => {
    if (!old.length) return 0.08 + 0.84 * (props.indexOf(f) + 0.5) / props.length;
    const ends = [0.08, ...taken.sort((a, b) => a - b), 0.92], gaps = ends.slice(1).map((e, i) => e - ends[i]), i = gaps.indexOf(Math.max(...gaps));
    taken.push((ends[i] + ends[i + 1]) / 2);
    return taken[taken.length - 1];
  };
  for (const b of team) {
    const own = path.join(dir, 'scene', b.name, 'index.js'), at = b.role === 'prop' && !fs.existsSync(own) ? place(own) : 0;
    put(`scene/${b.name}/index.js`, `scene/${b.role}/index.js`, (text) => text.replaceAll('__NAME__', b.name).replaceAll('__AT__', at.toFixed(2)));
  }
  return written;
}

/**
 * Create a project. Returns a report object; throws on fatal problems.
 * @param {{ dir: string, size?: [number, number], force?: boolean, engine?: boolean, assets?: string, kind?: string,
 *   example?: string, view?: 'above' | 'toy', team?: { name: string, role: string }[], plan?: any, log?: (s: string) => void }} o
 *   kind: one of KINDS: main.js is that kind's page and DECISIONS.md is written for it · view: the page of VIEWS in its place ·
 *   example: a file of assets/examples/ · team: parseTeam(): main.js is the team's page instead (kind 'loop' unless
 *   given) · plan: the plan a page that reads plan.json starts from (main() passes the template plan at this size)
 */
export function newProject(o) {
  const log = o.log ?? console.log;
  const assets = path.resolve(o.assets ?? path.join(SKILL_DIR, 'assets'));
  const [w, h] = o.size ?? [640, 360];
  const kind = o.kind ?? (o.team ? 'loop' : '');
  const dir = path.resolve(o.dir);
  if (fs.existsSync(dir)) {
    if (!fs.statSync(dir).isDirectory()) throw new UsageError(`${o.dir} exists and is not a folder`);
    const items = fs.readdirSync(dir).filter((n) => !n.startsWith('.'));
    if (items.length && !o.force) throw new UsageError(`${o.dir} is not empty (${items.length} item(s)); use --force to write into it`);
  }
  const report = { dir, size: [w, h], engineFiles: 0, starterFiles: 0, sizeLines: 0, warnings: /** @type {string[]} */ ([]), copied: /** @type {string[]} */ ([]),
    kind, page: '', plan: false };
  const page = kind && !o.team ? path.join(assets, 'pages', routeFor(kind, o.view).page) : '';
  const examples = o.example === undefined ? [] : fs.existsSync(path.join(assets, 'examples')) ? fs.readdirSync(path.join(assets, 'examples')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)).sort() : [];
  if (o.example !== undefined && !examples.includes(o.example)) throw new UsageError(`--example: no "${o.example}" (have: ${examples.join(', ')})`);
  const example = o.example ? path.join(assets, 'examples', `${o.example}.js`) : '';
  if (example && h > w && fs.readFileSync(example, 'utf8').includes(LANDSCAPE_MARKER)) throw new UsageError(`--example ${o.example}: its picture is drawn wide, and a frame of ${w}x${h} would cut it off or shrink it; take a landscape --size`);
  if (page && !fs.existsSync(page)) throw new UsageError(`--kind ${kind}: no page at ${path.relative(process.cwd(), page) || page}`);
  const hadDecisions = fs.existsSync(path.join(dir, 'DECISIONS.md'));
  const engineSrc = path.join(assets, 'engine'), starterSrc = path.join(assets, 'starter'), teamSrc = path.join(starterSrc, 'team');
  if (o.team && !fs.existsSync(teamSrc)) throw new UsageError(`--team: no templates at ${path.relative(process.cwd(), teamSrc) || teamSrc}`);
  if (o.engine !== false) {
    if (fs.existsSync(engineSrc)) report.engineFiles = copyTree(engineSrc, path.join(dir, 'engine'), report.copied, 'engine');
    else report.warnings.push(`no engine at ${path.relative(process.cwd(), engineSrc) || engineSrc} - skipped`);
    if (fs.existsSync(path.join(assets, 'rows'))) copyTree(path.join(assets, 'rows'), path.join(dir, 'rows'), report.copied, 'rows');
  }
  if (fs.existsSync(starterSrc)) {
    report.starterFiles = copyTree(starterSrc, dir, report.copied, '');
    if (example) fs.copyFileSync(example, path.join(dir, 'main.js'));
    let marked = false;
    if (kind) {
      const files = o.team ? writeTeam(teamSrc, dir, o.team, kind) : ['main.js'];
      if (o.team && !files.includes('scene/shared.js')) {                   // kept: what a placeholder of today asks of it
        const shared = fs.readFileSync(path.join(dir, 'scene/shared.js'), 'utf8');
        if (kind === 'still' && !/^export const STILL\b/m.test(shared)) report.warnings.push('scene/shared.js is kept and has no STILL, so the page moves: add "export const STILL = true;" to it');
        if (kind === 'film' && /^export function wind\((?:(?!\bLOOP\b)[\s\S])*?^}/m.test(shared)) report.warnings.push(`scene/shared.js is kept and its wind() does not come back to second 0 in a film, which a swayTable refuses: take wind() from ${path.join(teamSrc, 'scene/shared.js')}`);
      }
      if (page) fs.copyFileSync(page, path.join(dir, 'main.js'));
      for (const rel of files) if (!report.copied.includes(rel)) { report.copied.push(rel); report.starterFiles++; }
      report.page = page ? path.basename(page) : 'team';
      const dec = path.join(dir, 'DECISIONS.md');
      if (!hadDecisions && fs.existsSync(dec)) fs.writeFileSync(dec, decisionsFor(fs.readFileSync(dec, 'utf8'), kind, o.view));
      if (o.team) marked = !files.includes('scene/shared.js');   // a shared.js that was kept keeps its own size
      else if (PLAN_KINDS.includes(kind)) {
        // the page takes its frame from the plan: the plan carries the size
        marked = true;
        const pj = path.join(dir, 'plan.json');
        if (o.plan && !fs.existsSync(pj)) { fs.writeFileSync(pj, `${JSON.stringify({ ...o.plan, seed: projectSeed(dir) }, null, 1)}\n`); report.plan = true; }
      }
    }
    for (const rel of report.copied) {
      if (rel.startsWith('engine/') || rel.startsWith('rows/')) continue;
      if (!/\.(m?js|html|json|css)$/.test(rel)) continue;
      report.sizeLines += applySize(path.join(dir, rel), w, h, projectSeed(dir));
      if (!marked && fs.readFileSync(path.join(dir, rel), 'utf8').includes(SIZE_MARKER)) marked = true;
    }
    if (!marked) report.warnings.push(`the starter has no "${SIZE_MARKER}" line: set the internal size (${w}x${h}) in your createApp/createRenderer call yourself`);
  } else {
    report.warnings.push('no starter template found - skipped (only the engine was copied); write index.html + main.js yourself');
  }
  if (!report.engineFiles && !report.starterFiles) throw new Error(`nothing was copied: ${assets} has no engine/ or starter/`);
  for (const wmsg of report.warnings) log(`new-project: WARNING ${wmsg}`);
  return report;
}

async function main() {
  const { pos, opt } = parseArgs(process.argv.slice(2), { bools: ['force', 'engine'], known: ['size', 'assets', 'kind', 'view', 'team', 'example'] });
  if (opt.help) { console.log(HELP); return 0; }
  if (!pos[0]) throw new UsageError('missing <dir>');
  const size = parseProjectSize(opt.size);
  const team = opt.team === undefined ? undefined : parseTeam(String(opt.team));
  const kind = opt.kind === undefined ? (team ? 'loop' : undefined) : kindFor(opt.kind);
  if (opt.example !== undefined && (team || kind)) throw new UsageError('--example goes alone: the example is the page');
  if (opt.kind !== undefined && !kind) throw new UsageError(`--kind expects one of ${KINDS.join(', ')} (or ${Object.keys(ALIASES).join(', ')}); got "${opt.kind}"`);
  if (team && kind !== 'loop' && kind !== 'film' && kind !== 'still') throw new UsageError(`--team builds a loop, a film or a still, not a ${kind}`);
  const toy = viewOf(opt.kind) === 'toy', above = opt.view === 'above', view = above ? 'above' : viewOf(opt.kind), level = kind === 'game' && !toy;   // level: a game with a ground to walk on
  if (opt.view !== undefined && !(above && level)) throw new UsageError(opt.view === 'above' ? '--view above goes with --kind game' : `--view expects above (a game seen from above; a side view needs none); got "${opt.view}"`);
  /** @type {any} */ let plan;
  if (kind && !team && PLAN_KINDS.includes(kind)) { const P = await import('./lib/plan.mjs'); plan = P.planFromBrief(P.planTemplate(size, toy ? '' : kind, above ? 'above' : ''), { size }); }
  const r = newProject({ dir: pos[0], size, force: !!opt.force, engine: opt.engine !== false, assets: opt.assets, kind: kind ?? undefined, example: opt.example, view, team, plan });
  const rel0 = path.relative(process.cwd(), r.dir) || '.', rel = rel0.startsWith('..') ? r.dir : rel0;
  // absolute script paths: the commands work from the project folder however far it is from the skill
  const q = (/** @type {string} */ p) => (/[^\w@%+=:,./-]/.test(p) ? `'${p.replace(/'/g, `'\\''`)}'` : p);
  const sc = (/** @type {string} */ n) => q(path.join(SCRIPTS_DIR, n));
  const name = toy ? 'toy' : kind;
  if (size[0] % 2 || size[1] % 2) console.log('new-project: note: odd sizes need padding for H.264 video (record.mjs pads automatically)');
  console.log(`new-project: OK ${rel} — engine ${r.engineFiles} file(s), starter ${r.starterFiles} file(s), internal ${size[0]}x${size[1]}${r.sizeLines ? ` (${r.sizeLines} size line(s) set)` : ''}`);
  if (kind) {
    console.log(`new-project: kind ${name} — read: ref.mjs --route ${name}; the page is main.js`);
    if (team) console.log(`new-project: team — ${team.map((b) => `${b.name}${b.name === b.role ? '' : ` (${b.role})`}`).join(', ')}, back to front; each owns scene/<name>/, main.js and scene/shared.js are ${(team.find((b) => b.role === 'lead') ?? team[0]).name}'s`);
    if (r.plan) console.log(`new-project: plan.json is the template plan (${above ? 'a floor two frames each way: grey walls, a gap and five things to pick up' : level ? 'a level two frames wide: a ground to walk on and one grey mass' : 'one grey mass'}): main.js runs on it now; replace it with yours (refkit.mjs plan)`);
  }
  const { port, stable, moved } = await freeProjectPort(r.dir);
  const why = moved ? `its stable port ${stable} is in use, so the next free one` : 'free now';
  const head = `
next steps (this project's port is ${port}, ${why}: every script reads PX_PORT, so set it once per shell)`;
  const shell = `  cd ${q(r.dir)}
  export PX_PORT=${port}
  node ${sc('round.mjs')} --clock                     # the budget clock; none yet: --start${name ? ` --kind ${name}` : ''} (--budget <min> when the user named one)
     ${FOLDER_LINE}
  node ${sc('serve.mjs')} --port ${port} --detach     # serve the folder in the background (safe to run twice)
  open http://localhost:${port}/                      # or let the scripts drive it headless:`;
  const sz = r.size.join('x');
  if (opt.example !== undefined) {
    const says = fs.readFileSync(path.join(r.dir, 'main.js'), 'utf8').replace(/^\/\/ @ts-check\n/, '').replace(/^\/\/ ?/gm, '');
    console.log(`new-project: main.js is the example ${opt.example}: ${(/^EXAMPLE: ([\s\S]*?)\.(\s|$)/.exec(says) ?? ['', ''])[1].replace(/\s+/g, ' ')}
${head}
  1. look at it as it is; its first lines name its mechanisms and what each hands to the next
  2. make it yours part by part: the colours, what stands there, the numbers of a kit (ref.mjs api <call> names them)
  3. DECISIONS.md, once it becomes a work of its own: with a Deliverable the rounds know what to judge
${shell}
  node ${sc('preview.mjs')} main.js --out shots/look.png --at 0,1,2,3,4,5,6,7      # eight moments in one picture: seconds, no browser
  node ${sc('shot.mjs')} index.html --out shots/first.png --t 2 --scale 2 --strict      # the same as it ships`);
    return 0;
  }
  if (team && kind) {
    const who = (team.find((b) => b.role !== 'lead') ?? team[0]).name;
    console.log(`${head}
  1. DECISIONS.md before any code: it opens "Deliverable: ${kind}" and "Anchor: none"; write the rest
  2. the lead first: scene/shared.js holds what two modules must agree on (length, loop or film, scene size, camera, planes,
     places, ramps, light, lamps, wind). Settle it before the builders start; the page already runs, on placeholders
  3. the builders: the module contract is the head of main.js; each replaces what its scene/<name>/index.js paints and moves
${shell}
  node ${sc('preview.mjs')} main.js --out shots/${who}/quick.png --at 0,1,2,3 --params solo=${who}      # one module at four moments, under every module's lamps: seconds, no browser
  node ${sc('shot.mjs')} index.html --out shots/${who}/solo.png --t 2 --scale 2 --strict --extra solo=${who}      # the same as it ships
  node ${sc('shot.mjs')} index.html --out shots/${who}/page.png --t 2 --scale 2 --strict --extra strict=${who}    # the whole page; only ${who}'s own failures count${kind === 'still' ? '' : `
  node ${sc('record.mjs')} index.html --out clips/${kind}.mp4 --seconds 8 ${kind === 'film' ? '--motion --no-seam   # what moves in each beat, while working (T of shared.js; a film has no seam)' : '--check   # the seam, while working (T of shared.js)'}`}
  node ${sc('round.mjs')}                               # a look round of the whole page: the frame, the clock, NEXT
  node ${sc('round.mjs')} --complete                 # once this holds: ${ROUTES[kind].complete}
  node ${sc('round.mjs')} --handover                 # the only way to hand over`);
  } else if (!kind) console.log(`${head}
  1. DECISIONS.md before any code (a one-page template; your own brief file stays untouched)
  2. the plan: the input as planes, shapes, forms, materials, light and motion, then its first lit frame (translate.md)
  the starter's first view is open at its edges; one mass closes the scene's far end (closeShape). What stands in front and shows lit
     form: z .2–.26 (with env.frame set, every px nearer than its z, .18, is one flat ink; surfaces.md, materials)
  occ: only the ground and real solids block light (255); back walls, fronts seen face-on, furniture, figures take occ 0;
     a mass that keeps its own light and casts: OCC_CAST (main.js OCCLUSION comment; --view occluder: white = blocks light)
  a game: ladders, one-ways, rides, swimming and a route autopilot are in the controller (framework.md: level, ride and autopilot)
${shell}
  node ${sc('refkit.mjs')} plan --template --size ${sz} > brief.json   # words only: fill it in; a picture: plan <img> --out plan.json --sheet shots/plan.png
  node ${sc('refkit.mjs')} plan --brief brief.json --out plan.json --sheet shots/plan.png   # then plan-check plan.json
  node ${sc('shot.mjs')} index.html --out shots/first.png --view final,albedo,normal,light --scale 2
  node ${sc('round.mjs')}                               # a look round: the frame beside its target (--anchor <your picture>: optional), clock, NEXT
  node ${sc('round.mjs')} --note "1 …" "2 …" "3 …"   # the round's 3 biggest differences into shots/LOG.md
  node ${sc('round.mjs')} --complete                 # once a complete version exists (NEXT then names the next lever)
  node ${sc('rigid.mjs')} index.html               # background light must not re-form with the camera (scrolling scenes)
  node ${sc('record.mjs')} index.html --out clips/loop.mp4 --seconds 4 --check   # loop seam while working; the final capture once, when NEXT says CAPTURE NOW`);
  else {
    const R = routeFor(kind, view), planned = PLAN_KINDS.includes(kind);
    const first = kind === 'character' ? `node ${sc('shot.mjs')} index.html --out shots/first.png --scale 2            # every cell lit; then --box figure:front --scale 4`
      : kind === 'ui' ? `node ${sc('shot.mjs')} index.html --out shots/first.png --hud --scale 2`
        : `node ${sc('shot.mjs')} index.html --out shots/first.png --view final,prelut,albedo,normal,light,occluder${kind === 'game' ? ' --step 60' : ''} --scale 2`;
    const check = above ? `node ${sc('node-run.mjs')} main.js --params demo=1 --ticks 3600 --trace 60 --fields x,y,picked,falls   # the autopilot fetches every pickup, falls stays 0`
      : toy ? `node ${sc('record.mjs')} "index.html?demo=1" --out clips/toy.mp4 --seconds 10 --hud --mode step --twice   # the scripted hand to its long press, twice: the same frames`
      : kind === 'still' ? `node ${sc('shot.mjs')} index.html --out out/still.png --t 0 --strict             # the still, twice: equal bytes`
      : kind === 'game' ? `node ${sc('node-run.mjs')} main.js --hold right --ticks 1800 --trace 60 --fields x,vx,state   # holding one way: account for every stop`
        : kind === 'ui' ? `node ${sc('shot.mjs')} index.html --hud --input ui/demo.json --out shots/ui.png --at idle=10 --at hover=40 --at press=52 --scale 2`
          : kind === 'film' ? `node ${sc('record.mjs')} index.html --out clips/film.mp4 --seconds 8 --motion --no-seam   # what moves in each beat, while working (a film has no seam)`
            : `node ${sc('record.mjs')} index.html --out clips/loop.mp4 --seconds ${kind === 'character' ? 4 : 8} --check   # the seam, while working`;
    console.log(`${head}
  1. DECISIONS.md before any code: it opens "Deliverable: ${name}" and "Anchor: none"; write the rest
  2. read: node ${sc('ref.mjs')} --route ${name}        # what this deliverable reads, step by step, with sizes
${planned ? `  3. the plan, then main.js shows it lit (the sky in bands, the lit ramps in the palette, the plan's lamps)` : '  3. main.js is the sheet: paper, floor, one even light, a box per cell; put your body plan in it'}
  not for a ${name}: ${R.na.join('; ')}
${shell}${planned ? `
  node ${sc('refkit.mjs')} plan --template --size ${sz}${level ? ` --kind game${above ? ' --view above' : ''}` : ''} > brief.json   # words only: fill it in; a picture: plan <img> --out plan.json --sheet shots/plan.png
  node ${sc('refkit.mjs')} plan --brief brief.json --out plan.json --sheet shots/plan.png   # then plan-check plan.json: its PLAN: lines are the frame's first faults` : ''}
  ${first}
  node ${sc('round.mjs')}                               # a look round: the frame, the clock, NEXT
  ${check}
  node ${sc('round.mjs')} --complete                 # once this holds: ${R.complete}
  node ${sc('round.mjs')} --handover                 # the only way to hand over`);
  }
  return 0;
}

if (isMain(import.meta.url)) runMain('new-project', main);
