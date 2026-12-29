// @ts-check
// lib/rows — the ready numbers of assets/rows, one file a mechanism; the worked examples of assets/examples; and the calls of older
// versions with what does their work now.
import fs from 'node:fs';
import path from 'node:path';
import { UsageError } from './cli.mjs';

/** @typedef {{ name: string, group: string, code: string }} Row   group: the way it is for ("standing"), code: as its file writes it */

/** Every rows file with its first lines and its rows. @param {string} root the skill folder @returns {{ name: string, says: string, rows: Row[] }[]} */
export function rowFiles(root) {
  const dir = path.join(root, 'assets', 'rows');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort().map((f) => {
    const lines = fs.readFileSync(path.join(dir, f), 'utf8').split('\n'), end = lines.findIndex((l) => !l.startsWith('//'));
    /** @type {Row[]} */ const rows = [];
    let group = '', open = false;
    for (const l of lines) {
      const g = /^\/\/ ---- (.*)/.exec(l), r = /^export const (\w+) = /.exec(l);
      // (a row goes on until the line that closes it)
      if (open) rows[rows.length - 1].code += `\n${l}`; else if (g) group = g[1]; else if (r) rows.push({ name: r[1], group, code: l });
      if (r) open = !/;\s*(\/\/.*)?$/.test(l); else if (open && /^[\]})]/.test(l)) open = false;
    }
    return { name: f.slice(0, -3), says: lines.slice(1, end).map((l) => l.replace(/^\/\/ ?/, '')).join('\n').trim(), rows };
  });
}

/** What `ref.mjs rows …` prints: the files, one file's names by way, or rows as they are written. @param {string[]} words @param {string} root @returns {string} */
export function rowsText(words, root) {
  const files = rowFiles(root), file = files.find((f) => f.name === words[0]);
  if (!words.length) return files.map((f) => `${f.name}   ${f.rows.length} rows: ref.mjs rows ${f.name}`).join('\n');
  if (file && words.length === 1) {
    return [`=== assets/rows/${file.name}.js: import the one you name. ref.mjs rows <NAME> prints it ===`, file.says, '',
      ...[...new Set(file.rows.map((r) => r.group))].map((g) => `${g}: ${file.rows.filter((r) => r.group === g).map((r) => r.name).join(' ')}`)].join('\n');
  }
  const hits = words.filter((w) => w !== file?.name).map((w) => ({ w, at: files.flatMap((f) => f.rows.filter((r) => r.name.toLowerCase() === w.toLowerCase()).map((r) => ({ f, r }))) }));
  const lost = hits.find((h) => !h.at.length);
  if (lost) throw new UsageError(`no row "${lost.w}"; ref.mjs rows lists the files: ${files.map((f) => f.name).join(' ')}`);
  return hits.flatMap((h) => h.at.map(({ f, r }) => `// ${r.group}: import { ${r.name} } from './rows/${f.name}.js';\n${r.code}`)).join('\n');
}

/** The worked examples: name, and what the first lines of the page say. @param {string} root the skill folder @returns {{ name: string, says: string }[]} */
export function exampleFiles(root) {
  const dir = path.join(root, 'assets', 'examples');
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort().map((f) => {
    const lines = fs.readFileSync(path.join(dir, f), 'utf8').split('\n');
    return { name: f.slice(0, -3), says: lines.slice(1, lines.findIndex((l) => !l.startsWith('//'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n') };
  });
}

/** The names of 0.3.0 that are gone: old name -> [what to write, where to read on, does something else have the name now?]. "none: …": nothing does the same, and what one does
 *  @type {Record<string, [string, string, true?]>} */
export const MOVED = {
  createBlades: ['createThreads({ held: standing({ edge: [x, y, w], high }) }); even: true in standing() for the old px', 'api threads/standing'],
  createStrands: ['createThreads({ held: hanging({ edge: [x, y, w], len }) })', 'api threads/hanging'],
  createFringe: ['createThreads({ held: massed({ edge: [x, y, w], len, cut }) })', 'api threads/massed'],
  createSpan: ['createThreads({ held: strung({ from: [x0, y0], to: [x1, y1], sag }), loads })', 'api threads/strung'],
  createHanger: ['createThreads({ held: swung({ from: [x, y], len }), loads: { w, h, shape, light } })', 'api threads/swung'],
  createNet: ['createThreads({ held: joined({ box: [x, y, w, h], pins, fill }) })', 'api threads/joined'],
  createWeather: ['createMarks({ go: falling({ count, speed, angle, … }), colors })', 'api marks/falling'],
  createAmbience: ['createMarks({ go: hovering({ places: [{ in, … }] }), colors })', 'api marks/hovering'],
  createStages: ['createMarks({ go: staged({ stages, schedule }), colors })', 'api marks/staged'],
  createStrikes: ['createMarks({ go: drawn(), look: { name: { life, draw } }, colors })', 'api marks/drawn'],
  createTrail: ['createMarks({ go: trailing({ path }), colors })', 'api marks/trailing'],
  loopParticles: ['createMarks({ go: shed({ path, count, life }), look })', 'api marks/shed'],
  createPerspPlane: ['createMarks({ go: lying({ horizon, base }) }), its floor createMarks({ go: paved({ horizon, base, pattern }) })', 'api marks/lying'],
  toneMarks: ['createMarks({ go: lying({ len: [2, 6], period: [3, 6], solid }), colors: the two lightest of the plate })', 'api marks/lying'],
  defineEmitters: ['createParticles({ types: { name: { rate, speed, life, … } } }), their ids in ps.types', 'api particles'],
  ...Object.fromEntries(['EMITTER_PRESETS', 'emitterPreset'].map((n) => [n, ['createParticles({ types: { dust: { row: DUST, colors } } }), DUST the object copied out of the old engine/fxkit/emitters.js: the same px', 'api particles']])),
  ...Object.fromEntries(['WEATHER_KINDS', 'WEATHER_ROWS', 'STAGE_TYPES', 'STAGE_ROWS', 'STRIKE_TYPES', 'PLANE_MARKS'].map((n) => [n, ['numbers you write, as the three rows of rows/marks.js do (what each preset held: CHANGELOG.md, Upgrading from 0.3.0)', 'rows marks']])),
  ...Object.fromEntries(['createFlightPath', 'pathMove', 'pathLine', 'pathCurve', 'pathArc', 'pathCircle', 'pathEnd'].map((n) => [n, ['createPath({ from: [x, y] }).line(x, y).curve(cx, cy, x, y).arc(x, y, h).circle(cx, cy, rx, ry): a line for what swims, flies, hangs or walks', 'api path']])),
  createWaterSurface: ['createMedium({ way: cut({ edge: [x, y, w], depth }), colors }), the colors turned round; mirror: { run: 0, rate: 4 } for the old px', 'api medium/cut'],
  createPool: ['createMedium({ way: above({ area, bed: { colors } }), colors })', 'api medium/above'],
  createSea: ['createMedium({ way: slant({ layer, view, swell, chop }), colors })', 'api medium/slant'],
  seaView: ['slantView, exported by engine/medium/slant.js', 'api medium/slant'],
  createStream: ['createMedium({ way: bed({ layer, path }), colors })', 'api medium/bed'],
  createPour: ['createMedium({ way: fall({ from: [x, y, width] }), colors })', 'api medium/fall'],
  createWhitewater: ['createMedium({ way: fall({ rolls: { edge } }), colors })', 'api medium/fall'],
  createCover: ['createMedium({ way: lie({ on }), colors })', 'api medium/lie'],
  ...Object.fromEntries(['flightAt', 'createPathSample'].map((n) => [n, ["lineAt(out, way, px) and linePoint(), imported from './engine/path/shared.js': the same x, y, tx, ty, curv. A place alone: way.on(px, [0, 0])", 'api path/shared']])),
  ...Object.fromEntries(['loopPath', 'createLoopPath'].map((n) => [n, ['createPath({ through: [[x0, y, 0], [x1, y, 0.8 * T]], every: T, loop: T, ease: 0, stride }): one way, then it waits; way.at(t) has x, face, stride, still. There and back: through, speed, wait', 'api path']])),
  createGroundWalk: ['createPath({ through: [[x, y, second], …], every: T, steps: stepping({ height, slant }) })', 'api path/stepping'],
  createBipedSizes: ['a body for every whole height, in your page: men[s.H] ??= createBody({ built: onTwo(), …, size: s.H })', 'api path/stepping'],
  ...Object.fromEntries(['BLADE_PRESETS', 'STRAND_PRESETS', 'FRINGE_PRESETS', 'SPAN_PRESETS', 'HANGER_PRESETS', 'NET_PRESETS', 'BOB_SHAPES'].map((n) => [n, ['numbers you write, as the three rows of rows/threads.js do (what each preset held: CHANGELOG.md, Upgrading from 0.3.0)', 'rows threads']])),
  createSwarm: ['createMembers({ go: folding({ box }) }), or streaming, ranked, wheeling, roaming, shaped', 'api members'],
  createCrowd: ['createMembers({ go: walking({ on: { y } }) }), on: { path } or { net }', 'api members/walking'],
  createCritters: ['createMembers({ go: homing({ spots }) })', 'api members/homing'],
  ...Object.fromEntries(['createCrowdMember', 'crowdMember'].map((n) => [n, ['hash2(i, k, seed) in a loop of yours, which draws others than before, or createMembers for the whole of them', 'api hash2']])),
  createWinged: ['createBody({ built: winged(), row, size: px from wing tip to wing tip })', 'api body/winged'],
  wingedTake: ['take({ T, x, y, cues }) of what createBody gives', 'api anim/winged-move'],
  createWingedMotion: ['live({ x, y }) of what createBody gives', 'api anim/winged-move'],
  wingedPreset: ['a list of rows, each laid over the one before: row: [CROW, { tail: { len: 0.5 } }]', 'api body'],
  WINGED_PRESETS: ['numbers you write, as the three rows of rows/winged.js do', 'rows winged'],
  createSwimmer: ['createBody({ built: bending(), row, size: px from nose to tail })', 'api body/bending'],
  createJelly: ['createBody({ built: beating(), row, size: px across })', 'api body/beating'],
  SWIM_PRESETS: ['numbers you write, as the three rows of rows/bending.js do', 'rows bending'],
  createBiped: ['createBody({ built: onTwo(), row, size: px it stands tall, colors: { skin, top, legs, hair } }); the old default is onTwo({ drawn: "side" })', 'api body/onTwo'],
  poseBiped: ["set('wave', k) of what createBody gives", 'api anim/biped-poses'],
  clearBiped: ['set({}) of what createBody gives: both arms hang', 'api body/onTwo'],
  createFolk: ['createStamps({ looks: [{ row, colors }] })', 'api body/stamps'],
  HAIR_CUTS: ['numbers you write, hairCut: { line, grow, … } in the row', 'api anim/biped-head'],
  HATS: ['numbers you write, hatShape: { at, tilt, … } in the row', 'api anim/biped-head'],
  ANT: ['rows of letters you write: tinySprite({ keys, colors, right, down, diag, loads, pace })', 'api tinySprite'],
  createQuadruped: ['createBody({ built: onFour(), row, size: px at the withers })', 'api body/onFour'],
  createDog: ["createBody({ built: onFour({ drawn: 'small' }), row, size: px its back is high })", 'api body/onFour'],
  quadTake: ['take({ T, x, y, cues, ground }) of what createBody gives', 'api anim/quad-move'],
  createQuadMotion: ['live({ x, y, ground }) of what createBody gives', 'api anim/quad-move'],
  quadPass: ['pass({ gait, every, ground }) of what createBody gives', 'api anim/quad-move'],
  quadPreset: ['a list of rows, each laid over the one before: row: [FOX, { tail: { len: 0.6 } }]', 'api body'],
  QUAD_PRESETS: ['numbers you write, as the three rows of rows/onFour.js do', 'rows onFour'],
  createAfterimages: ['none: keep the poses of 4, 8 and 12 ticks ago and draw them behind the figure, in one dark tone', 'characters 12'],
  CRITTER_STRIDE: ['stride, beside data, of what createMembers({ go: homing({ spots }) }) gives', 'api members/homing'],
  splashType: ["burstType(opt, name, null, ps, ctx, colors, own, who), imported from './engine/particles.js'; a row in place of null is what `true` bursts", 'api particles burstType'],
  wrapSpan: ["the same function, imported from './engine/marks/shared.js'", 'api marks/shared wrapSpan', true],
  HIT_STRIDE: ['4: ps.touches holds rows of x, y, px/s, px wide', 'api particles'],
  HIT_CAP: ['ps.touched, how many rows of ps.touches this tick has', 'api particles'],
  ...Object.fromEntries(['HIT_DIE', 'HIT_BOUNCE', 'HIT_STICK'].map((n) => [n, ['the `collide` of the type that landed: ps.touchedBy[k]', 'api particles']])),
  HIT_WATER: ['collider.waterAt(x, y) at that touch', 'api particles'],
  createCells: ["createMatter({ x, y, w, h, colors }): cells.get is matter.at (outside it is EMPTY), 'solid' is 'stone'", 'api createMatter'],
  CELL: ["the words of MATTER: 'stone', 'sand', 'water', 'smoke', 'fire' …", 'api createMatter', true],
  CELLS_MAX: ['MATTER_MAX', 'api fxkit/matter MATTER_MAX'],
  floatOn: ['water.surfaceY(x); its slope (surfaceY(x + water.colW) - surfaceY(x - water.colW)) / (2 * water.colW); how fast it falls, px/s, -water.v[column]. A boat: createFloater', 'api medium/cut'],
  floatSpan: ['createFloater({ water, x, w, h }), a hull that lies in the line and tilts; the numbers: the mean of water.surfaceY(x) over it', 'api createFloater'],
  createPlan: ['createBody({ built: onMany(), row, size: px to the top of its trunk })', 'api body/onMany'],
  planPreset: ['a list of rows and colors: row: [SPIDER, { … }], colors: { coat, legs }', 'api body'],
  PLAN_PRESETS: ['numbers you write, as the rows of rows/onMany.js do', 'rows onMany'],
  createPlanAbove: ['createBody({ built: fromAbove(), row, size: px from nose to rump })', 'api body/fromAbove'],
  ABOVE_PRESETS: ['numbers you write, as the three rows of rows/fromAbove.js do', 'rows fromAbove'],
  ...Object.fromEntries(['SWARM_PRESETS', 'SWARM_BODIES', 'SWARM_FORMATIONS', 'CROWD_FOLK', 'CROWD_ACTS', 'CROWD_MOODS', 'CRITTER_PRESETS'].map((n) => [n, ['numbers you write, as the three rows of rows/members.js do', 'rows members']])),
  createPuffs: ['createLobes({ moves: rise({ from: [x, y], len }), colors })', 'api lobes/rise'],
  createBillow: ['createLobes({ moves: rise({ from: [x, y], w, len }), look: veil(), colors })', 'api lobes/rise'],
  createFlames: ['createLobes({ moves: rise({ from: [x, y], w, len }), look: tongues(), colors })', 'api lobes/tongues'],
  createJet: ['createLobes({ moves: rise({ from: [x, y], dir, len, level }), look: points(), colors })', 'api lobes/points'],
  createSurge: ['createLobes({ moves: roll({ layer, strings }), colors, sun })', 'api lobes/roll'],
  createFluid: ['createLobes({ moves: air({ box: [x, y, w, h], solids }), colors })', 'api lobes/air'],
  createMist: ['createLobes({ moves: lie({ ground, span }), look: veil(), colors })', 'api lobes/lie'],
  createGroundMist: ['createLobes({ moves: lie({ ground, low, banks }), look: veil(), colors })', 'api lobes/lie'],
  createCloudDrift: ['createLobes({ moves: lie({ box: [x, y, w, h], count }), colors })', 'api lobes/lie'],
  cloudSheets: ["paintLobes(layer, { laid: sheeted({ from: 'top' }), box: [x, y, w, h], colors, sun })", 'api lobes/sheeted'],
  fogBank: ["paintLobes(plate, { laid: sheeted({ from: 'bottom' }), box: [x, y, w, h], colors })", 'api lobes/sheeted'],
  cloudField: ['paintLobes(plate, { laid: mottled({ cover, cell }), box: [x, y, w, h], colors, sun })', 'api lobes/mottled'],
  heapFloor: ['massField(layer, x, y, w, h, { ramp }) for a floor to the horizon; rows of heaps: one paintLobes with heaped() a row, far to near', 'api massField'],
  ...Object.fromEntries(['cloudMass', 'cloudBank', 'puffMass', 'heapMass', 'heapRow', 'heapLobes', 'paintHeap'].map((n) => [n, ['paintLobes(layer, { laid: heaped({ cover }) or heaped({ places }), box: [x, y, w, h], colors, sun })', 'api lobes/heaped']])),
  ...Object.fromEntries(['JET_IDLE', 'JET_TELL', 'JET_ACTIVE'].map((n) => [n, ['level of the kit: 0 shut, up to .5 a hiss that warns, over .5 open', 'api lobes/points']])),
  LOBE: ['none: a heap hands out no records. Give it your own: heaped({ places })', 'api lobes/heaped'],
  lobeSpread: ['none: measure how unlike the lobes are in the `places` you give heaped()', 'api lobes/heaped'],
  ...Object.fromEntries(['cloudTones', 'surgeTones'].map((n) => [n, ['lobeTones(the options of the mass, lightModel(env, { layers }), { layer })', 'api lobeTones']])),
  ...Object.fromEntries([['surgeFront', 'oncoming'], ['surgeSide', 'passing'], ['surgePlume', 'rising']].map(([n, to]) => [n, [`${to}, exported by engine/lobes/roll.js`, 'api lobes/roll']])),
  ...Object.fromEntries(['PUFF_ROWS', 'PUFF_PRESETS', 'JET_ROWS', 'JET_PRESETS', 'SURGES', 'CLOUD_LOOKS', 'CLOUD_SKIES', 'CLOUD_PRESETS'].map((n) => [n, ['numbers you write, as the three rows of rows/lobes.js do (what each preset held: CHANGELOG.md, Upgrading from 0.3.0)', 'rows lobes']])),
};
/** What became of a name the engine no longer has, or ''. @param {string} name */
export const movedText = (name) => (Object.hasOwn(MOVED, name) ? `${name} is ${MOVED[name][0].replace(/^(none: )?/, (none) => (none ? 'gone, and nothing does the same: ' : 'now '))}\n  read on: ref.mjs ${MOVED[name][1]}` : '');
