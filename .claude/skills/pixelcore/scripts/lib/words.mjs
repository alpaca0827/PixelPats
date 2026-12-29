// @ts-check
// words — how `ref.mjs --find` reads a word. A user names a subject (a sandstorm, a loom, a penguin); the skill names what a subject is made of
// (a wall of dust, a beat with a stroke, a bird on two legs). MEANS leads from the one to the other.
//
// A ROW is [the user's words, the words to look for]. It holds for every form of them (dune, dunes). The words to look for are the skill's
// own, two to five, the most telling ones: each stands in a guide, a card or a kit row, and no row repeats a word. A subject the guides name
// themselves needs no row.
//
// KITS is the other half: SKILL.md's table goes by what a thing DOES, this one by what a user may call it.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SKILL_DIR = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));

/** @type {ReadonlyArray<readonly [string, string]>} */
export const MEANS = [
  // weather, land, sky
  ['sandstorm haboob duststorm avalanche', 'mass rolls front lobes'],
  ['dune desert sahara sandbank snowdrift', 'land crest lee ground'],
  ['riverbank embankment hillside ravine gully moorland', 'land crest bank slope'],
  ['volcano eruption crater', 'lava smoke embers column'],
  ['tornado twister whirlwind hurricane cyclone whirlpool maelstrom vortex', 'swirl field'],
  ['tsunami breaker', 'sea wave foam'],
  ['glacier iceberg icecap', 'ice cliff facets'],
  ['reef coral lagoon', 'underwater caustic fish'],
  ['swamp marsh bog', 'mist water reeds'],
  ['jungle rainforest bamboo woodland grove orchard', 'trees foliage crowns'],
  ['vineyard wheat cornfield meadow prairie paddy savanna', 'grass field rows wind'],
  ['cactus succulent', 'plant grow'],
  ['stalactite stalagmite grotto cavern', 'cave spikes hanging'],
  ['sunrise dawn', 'key low sun day sky'],
  ['eclipse', 'sun disc glow'],
  ['meteor asteroid', 'comet tail rock'],
  ['nebula galaxy', 'soft field clouds stars'],
  ['satellite spaceship starship spacecraft ufo', 'hull painted turns'],
  // machines and what moves by itself
  ['clockwork cogwheel mechanism automaton', 'gear turns machine'],
  ['watermill waterwheel carousel ferris merry', 'wheel turns pivot'],
  ['escalator elevator conveyor treadmill', 'belt moving platform'],
  ['loom printing sewing', 'crank rod beat'],
  ['subway metro tram monorail', 'train vehicle tunnel'],
  ['motorbike motorcycle bicycle scooter moped', 'vehicle wheels ride'],
  ['highway motorway traffic', 'vehicles queue lanes'],
  ['excavator bulldozer tractor digger forklift', 'vehicle arm wheels'],
  ['helicopter biplane glider', 'hull painted turns'],
  ['robot android mech', 'figure joints parts'],
  ['hourglass sandglass', 'sand grains pour'],
  ['pinball marble billiards bowling domino snooker', 'ball bounce collide'],
  ['magnet', 'one field many readers force'],
  // people and what they do
  ['witch wizard sorcerer monk nun priest', 'person robe hood hat'],
  ['king queen woman man lady gentleman bride', 'person dress coat body'],
  ['soldier viking samurai ninja pirate cowboy sailor hiker', 'person coat hat pack'],
  ['angel demon', 'person wings'],
  ['zombie vampire mummy', 'person pose walk'],
  ['baby toddler kid', 'child proportions'],
  ['ballet ballerina dancer acrobat juggler clown gymnast', 'gesture pose keys loop'],
  ['violin cello orchestra singer pianist drummer band', 'work loop hands bow'],
  ['cook chef tailor barber potter carpenter baker', 'work loop bench hands'],
  ['alchemist chemist', 'work loop liquid glow'],
  ['tennis football baseball golf boxing hockey archery', 'swung tool blow throw'],
  ['skateboard skiing snowboard surfer skating sled', 'ride slope lean'],
  ['fisherman angler', 'person line water boat'],
  ['army battle festival parade audience', 'crowd walk many'],
  ['duel fencing swordsman', 'strikes swing blow slash'],
  ['tightrope', 'rope walk balance'],
  // animals
  ['tiger lion elephant giraffe donkey pig cattle husky boar rhino hippo', 'four legged animal row'],
  ['hen rooster chicken seagull pelican penguin duckling swan stork flamingo turkey', 'perched bird rows legs'],
  ['owl eagle hawk falcon vulture', 'bird flies perch wing'],
  ['monkey gorilla ape kangaroo', 'plan legs tail animal'],
  ['snake cobra python viper worm', 'eel body bends'],
  ['octopus squid', 'jellyfish arms bell'],
  ['shark dolphin orca goldfish piranha', 'fish whale fins'],
  ['dinosaur raptor', 'plan legs tail neck'],
  ['snail slug', 'plan shell'],
  ['bee hornet mosquito butterfly locust hive', 'swarm insects flies'],
  ['geese goose starling murmuration shoal pigeon', 'flock mass birds order'],
  ['mermaid', 'fish person tail'],
  ['phoenix griffin pegasus', 'wings flies flames'],
  // places and buildings
  ['castle fortress temple pagoda cathedral church mosque monastery palace', 'stone wall roof arch'],
  ['graveyard cemetery tombstone', 'stones fog night'],
  ['sewer mineshaft catacomb', 'tunnel perspective stage'],
  ['minecart', 'cart rail vehicle'],
  ['skyline downtown roofscape', 'city roofs windows distance'],
  ['cyberpunk arcade nightclub casino', 'neon sign tube night'],
  ['cinema theatre theater circus', 'curtain stage beam'],
  ['greenhouse conservatory', 'glass panes room daylight'],
  ['laundromat diner saloon cafe restaurant kitchen office classroom museum bedroom attic cellar sauna', 'room interior lamp window'],
  ['observatory laboratory', 'room dome instrument'],
  ['motel gas petrol', 'sign night road'],
  ['barn farmhouse shed cottage hut igloo cabin', 'house boards roof'],
  ['shipwreck galleon canoe gondola', 'boat hull water'],
  ['pyramid ziggurat', 'stone blocks slant'],
  // things
  ['typeface typography calligraphy handwriting wordmark monogram autograph epitaph graffiti signage signboard marquee', 'large letters title sign'],
  ['campfire bonfire hearth', 'fire logs flames'],
  ['chandelier candelabra', 'candle lamp hanging'],
  ['potion cauldron elixir', 'liquid bubbles glow'],
  ['laser', 'beam bolt light'],
  ['hologram television monitor crt terminal hacker', 'screen lines text glow'],
  ['vinyl turntable gramophone', 'rotor turns disc'],
  ['cobweb', 'hang thread'],
  ['soup tea coffee cocoa', 'steam cup liquid'],
  ['bread cake cherry pastry fruit burger sushi', 'form round soft material'],
  ['snowman', 'snow lumps cover'],
  ['fossil', 'carved relief stone'],
  ['treasure jewel gem', 'gold metal gloss'],
  ['raincoat', 'wet coat cloth'],
  ['welding grinder', 'sparks flash'],
  // pictures that are no scene
  ['chart graph diagram infographic', 'plain numbers labels'],
  ['avatar portrait mugshot', 'face head large'],
  ['tileset', 'tile grid floor'],
  ['maze labyrinth dungeon', 'grid rooms tiles'],
  ['microscope neuron bacteria', 'cells soft pulse'],
];

/**
 * [what one sees, the calls that make it, what to take when it is something else], cells written as in a table of the guides. `--find` answers
 * from it and nobody has to read it. Whoever renames a call changes it here too.
 * @type {ReadonlyArray<readonly [string, string, string?]>}
 */
export const KITS = [
  ['weather: rain, snow, leaves, ash, hail, a storm', '`createMarks` `falling()`', 'it bounces: `createParticles`'],
  ['motes, spores, pollen, dust where the light is', '`createMarks` `hovering()`'],
  ['snow, ash, dust that lies and blows off', '`createMedium` `lie()`'],
  ['fireworks, a rocket, a drip, confetti: one stage after another', '`createMarks` `staged()`', 'marks that bounce: `createParticles`'],
  ['sparks, smoke, crumbs off a thing that moves', '`createMarks` `shed()`'],
  ['debris, embers, bubbles that hit things', '`createParticles`', 'a planned burst: `createMarks`'],
  ["a comet's tail, the smear of a swung tool, a blade's sweep", '`createMarks` `trailing()`', 'a ray of light: `addLight` `scatter`'],
  ['hits: a slash, an impact, a nova, a heal', '`createMarks` `drawn()`', 'its debris: `createParticles`'],
  ['one push for all: a swirl, a shock, a current', '`createField`', 'wind alone: `createLife({ wind })`'],
  ['fire: flames of a candle, logs, a burning roof', '`createLobes` `tongues()`', 'fire that eats things: `createMatter`'],
  ['a jet out of a mouth: a vent, a geyser, a hose, a flamethrower', '`createLobes` `points()`'],
  ["a chimney's smoke, soot, solid puffs", '`createLobes` `rise()`', 'it goes round things: `air()`'],
  ['smoke or hot air that curls round things, a fluid', '`createLobes` `air()`'],
  ['steam, spray, dust, breath you see through', '`createLobes` `veil()`'],
  ['water, lava, slime cut through from the side; splashes', '`createMedium` `cut()`'],
  ['a pond, a pool, a puddle from above; a lake, a beach, a sea in a storm at a slant', '`createMedium` `above()`; `slant()`'],
  ['a brook, a river, a gutter, metal in a channel', '`createMedium` `bed()`', 'it finds its own way: `createMatter`'],
  ['a waterfall, a leak, poured honey; rapids, foam', '`createMedium` `fall()`', 'single drops: `createMarks`'],
  ['wet ground, ice, a floor that mirrors', '`createReflection`', 'a far plane: `bakeReflection`'],
  ['matter: sand, water, lava, acid that heap, mix, burn', '`createMatter`', 'the look alone: `createMedium`, `createLobes`'],
  ['a simulation in a loop without a seam', '`createStitch`', "`createLife`'s kits close themselves"],
  ['light: a lighthouse, a headlight, its beam in the air', "`addLight` `kind: 'spot'`, `env.air`", 'daylight: `env.shafts`'],
  ['neon, a strip lamp', "`addLight` `kind: 'tube'`", 'a window: `addAreaLight`'],
  ['a lamp that is lit, flickers, goes out', '`createLamp`', 'on a far plane: `env.lamps`'],
  ['bursts and sparks that light their place', '`createFlashPools`, `r.emit`'],
  ['stealth: how lit is this spot', '`createLightQuery`'],
  ["flashes: a bolt, an arc, a storm's flash, lightning", '`createLightning`', 'a crack that stays: `growPlant`'],
  ['an aurora, a force field, a curtain of light', '`fx.veilPath`, `fx.veilRect`', 'smoke: `createLobes`'],
  ['a shockwave, heat, glass, a portal', '`r.lens`', 'water: `createMedium`'],
  ['a camera flash; scan lines, dark edges', '`r.flash`; `env.screen`'],
  ['runes, neon, lava whose colours run', '`env.cycles`', 'lava that flows: `createMedium`'],
  ['arrows, bolts, homing shots', '`createShots`'],
  ['a wall, a vase, a pane that breaks', '`createFracture`', 'loose sand: `createMatter`'],
  ['beings: a person, any biped, from every side, 14 to 160 px, with gestures', '`createBody` `onTwo()`', 'under 14 px: `tinySprite`'],
  ['a hero you play, with its states', '`createHero`', 'bystanders: `createBody`'],
  ['a fox, a horse, a cat, any quadruped that rests, turns, runs; a dog that barks', '`createBody` `onFour()`'],
  ['a bird, a moth, a butterfly, a bat, a bee, 10 to 140 px', '`createBody` `winged()`', 'specks by the hundred: `createMembers`'],
  ['a spider, a mantis, a crab, a walking machine', '`createBody` `onMany()`'],
  ['seen from above: a frog, a fish, a duck, a mouse, a beetle', '`createBody` `fromAbove()`'],
  ['an eel, a snake, a whale, a fish, a dragon, a kite', '`createBody` `bending()`'],
  ['a jellyfish, a balloon, a parachute, an umbrella, a bell', '`createBody` `beating()`'],
  ['a swarm: birds, fish, leaves by the hundred; geese in a wedge; crows that flee', '`createMembers`'],
  ['a crowd, a street of people, ants, cars', '`createMembers`, `createPathNet`'],
  ['goes a way in time, stops, comes back: who crosses, a walk into the picture', '`createPath`, `stepping`'],
  ['cloth: ivy, a hedge, a tree, coral, frost, a crack', '`growPlant`; it grows: `createGrowth`', 'what sways as threads: `createThreads`'],
  ['grass, reeds, vines, chains, moss; cables, washing, a sign on a chain; a net, a sail that tears', '`createThreads`', 'a lamp that stands: `createLamp`'],
  ['a load that is hoisted and lowered: a crane, a winch, a pulley, a bucket in a well, an anchor, a lift; a mooring line, a leash', '`createThreads` `swung()`, `strung()`', 'it runs on rails: `createVehicle`'],
  ['many lines side by side: the warp of a loom, the strings of a harp, a guitar, a puppet, a bead curtain, rigging, power lines', '`createThreads` `placed()`', 'scattered along an edge: `hanging()`'],
  ['a flag, a curtain, a coat tail', '`createWaveCloth`', 'it is cut or torn: `createThreads`'],
  ['slime, a cushion; a rope that is thrown', '`makeBlob`; `makeRope`'],
  ['clouds: heaped, with a lit side; a storm deck in torn sheets; small patches', '`paintLobes` `heaped()`, `sheeted()`, `mottled()`', 'small ones that drift: `createLobes` `lie()`'],
  ['a mass that rolls on: a sandstorm, an avalanche, a surge', '`createLobes` `roll()`'],
  ['mist that fills hollows; fog on level ground, feet veiled', '`createLobes` `lie()`', 'a far bank: `paintLobes`'],
  ['places: a house, a room, a machine at a slant', '`createSlantView`', 'a flat front: `buildWall`'],
  ['a ship, a car, a turret seen turning', '`createStackProp`'],
  ['a train, a tram, a cart, a car from the side', '`createVehicle`; rods: `createRod`', 'turning in depth: `createStackProp`'],
  ['a mill, a driving wheel, a helm, a gear', '`createRotor`'],
  ['a balloon, a moored boat, a lift you stand on', '`createDrifter`, `createBobber`, `createDeck`'],
  ['painted art that moves, turns, bends, changes per state', '`createPainted`, `createPart`, `createWarp`'],
  ['a far sea, a plain, a road, a tiled hall; dunes, snow drifts, a bank', '`createMarks` `lying()`; `paved()`; `formLand`'],
  ['a magic circle, a compass, a clock, a radar, an orbit, rings round a planet, a globe of wire, a hologram', '`createMarks` `turning()`'],
  ['a level to run and climb; seen from above', '`createPlatformer`; `createTopdown`'],
  ['a cave, rooms, a map from a seed', '`genCave`, `genRooms`, `wfc`'],
  ['letters: a title, a logo, a sign; text; motion on the beat', '`createLetters`; `ui/font`; `scoreMotion`'],
  ['the echo of a cave, a hall', '`audio/reverb`'],
];

/** The rows of SKILL.md, Pick a kit: [the mechanism and what it does, two things made with it, its calls] @param {string} root the skill folder @returns {string[][]} */
export function mechanismsOf(root) {
  const f = path.join(root, 'SKILL.md'), t = fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('## Pick a kit')[1] ?? '' : '';
  return [...t.split(/^## /m)[0].matchAll(/^\| (\*\*[^|]+) \| ([^|]+) \| ([^|]+) \|/gm)].map((m) => m.slice(1));
}
/** The things a cell names a call for: "a window: `addAreaLight`", "with crests `formLand`; a room `createRoom`". @param {string} cell @returns {string[][]} */
const named = (cell) => [...cell.matchAll(/(?<![\w,] )\b(an? [a-z][a-z ,]*?):? (`[a-z][\w.]*`)/g)].map((m) => [m[1], m[2]]);
/** What `--find` holds a query against first: the nouns, which are this skill's own, then the mechanisms, each with the card of its first call, and the things either names on the way. @param {string} root */
export const kitShelf = (root) => [...(path.resolve(root) === SKILL_DIR ? KITS : []).flatMap(([noun, calls, else_]) => [[noun, calls], ...named(else_ ?? '')]), ...mechanismsOf(root).flatMap(([does, such, calls]) => [[`${does}: ${such}`, calls], ...named(calls)])].map(([noun, calls]) => {
  const name = calls.split('`')[1], bare = noun.replace(/\*/g, '');
  return { cmd: `ref.mjs ${name.startsWith('env.') ? `env ${name.slice(4)}` : `api ${name}`}`, title: `${bare} ${name}`, lines: /** @type {string[]} */ ([]), kit: true, shown: `KIT ${bare}: ${calls.replace(/`/g, '')}` };
});

/** A word without its ending, so that "loops", "looped" and "looping" are one. @param {string} w */
export const stem = (w) => w.toLowerCase().replace(/ies$/, 'y').replace(/(?<=[a-z]{3})(?:ings?|ed|es|s|e)$/, '').replace(/([^aeiou])\1$/, '$1');
/** The stems of a text; a name in camel case counts whole and in its parts. @param {string} text @returns {string[]} */
export const stems = (text) => (text.match(/[A-Za-z][A-Za-z0-9]*/g) ?? []).flatMap((w) => { const parts = w.split(/(?<=[a-z0-9])(?=[A-Z])/); return parts.length > 1 ? [w, ...parts] : [w]; }).map(stem);

/** @type {Map<string, string> | null} */ let book = null;

/**
 * A query as the search asks it: its own words, those nothing holds left out, and for a subject the words this skill has for it.
 * @param {string} query @param {(stem: string) => boolean} held does a guide or a card hold this word?
 * @returns {{ wanted: string[], said: string, plain: number }} plain: how many of `wanted`, the first ones, are the query's own; said: what a
 *   subject was read as, '' when nothing was
 */
export function asked(query, held) {
  if (!book) { book = new Map(); for (const [theirs, ours] of MEANS) for (const w of theirs.split(' ')) book.set(stem(w), ours); }
  const own = [...new Set(stems(query))], ours = [...new Set(own.flatMap((w) => book?.get(w) ?? []))];
  const mine = own.filter(held);
  return { wanted: [...new Set([...mine, ...ours.flatMap(stems)])], said: ours.join(', '), plain: mine.length };
}

/** The one thing a query names ("a chair": chair), or '': several words, a call, a file or an option are no noun. @param {string} query */
export const nounOf = (query) => /^\s*(?:(?:an?|the|some)\s+)?([a-z]+)\s*$/i.exec(query.replace(/^\s*[A-Z][a-z]*\s*$/, (w) => w.toLowerCase()))?.[1].replace(/^.*[a-z][A-Z].*$/, '') ?? '';

/**
 * Prose and program, apart: what stands in a fence, between code marks or on a line of a program says how to type a thing, not what it is.
 * @param {string[]} lines @returns {{ prose: string[], code: string[] }} line by line
 */
export function apartCode(lines) {
  let fence = false;
  /** @type {{ prose: string[], code: string[] }} */ const out = { prose: [], code: [] };
  for (const l of lines) {
    const mark = /^\s*(?:```|~~~)/.test(l);
    if (mark) fence = !fence;
    const all = mark || fence || /[;{}]\s*(?:\/\/.*)?$|^\s*(?:const|let|import|export|node|cat|cp|cd|mkdir) /.test(l), note = all ? /\/\/ (.*)$/.exec(l)?.[1] ?? '' : '';
    out.prose.push(all ? note : l.replace(/`[^`]*`/g, ' '));
    out.code.push(all ? l.slice(0, l.length - note.length) : [...l.matchAll(/`([^`]*)`/g)].map((m) => m[1]).join(' '));
  }
  return out;
}

/** Under this a place that only holds a thing's word in code, or that is about the tools, stands behind those that say what the thing is. */
const ASIDE = 0.15, TOOLS = /^ref\.mjs (?:checks|process|references|framework|api (?:app|core)\/)|^node /;

/** @typedef {{ cmd: string, title: string, lines: string[], shown?: string, kit?: boolean, name?: string }} Place   one place a search may answer with · shown: printed in place of the title · name: what it is called */

/**
 * The places that hold the words of a query, best first, one a command. A word counts by how rare it is, in a title as much as in all the text,
 * less with each repeat and in a long text; a place that lacks one loses its share; the kits that fit stand first. Of one thing by its name
 * (nounOf) what code holds and what is about the tools counts little.
 * @param {Place[]} shelf @param {string} query
 */
export function rank(shelf, query) {
  const noun = nounOf(query), words = new Set(shelf.flatMap((s) => stems(`${s.title} ${s.lines.join(' ')}`))), { wanted, said, plain } = asked(noun || query, (w) => words.has(w));
  const count = (/** @type {string} */ text) => { const all = stems(text); return { size: all.length, n: wanted.map((w) => all.filter((x) => x === w).length) }; };
  const cards = shelf.map((s) => { const t = noun ? apartCode(s.lines) : { prose: s.lines, code: [] }; return { ...s, ...t, fields: [s.title, t.prose.join('\n'), t.code.join('\n')].map(count) }; });
  const mean = [0, 1, 2].map((f) => cards.reduce((a, c) => a + c.fields[f].size, 0) / cards.length);
  const rarity = wanted.map((_, w) => (plain && w >= plain ? 0.4 : 1) * Math.log(1 + cards.length / (1 + cards.filter((c) => c.fields.some((f) => f.n[w])).length)));
  const met = (/** @type {number[]} */ n) => n.reduce((a, k, w) => a + (k ? rarity[w] : 0), 0), says = (/** @type {string} */ l) => met(count(l).n), all = met(wanted.map(() => 1));
  /** @type {Map<string, typeof cards[0] & { score: number }>} */ const best = new Map();
  for (const c of wanted.length ? cards : []) {
    const each = wanted.map((_, w) => rarity[w] * c.fields.reduce((a, f, i) => a + (f.n[w] ? ((i === 2 ? ASIDE : 1) * f.n[w]) / (f.n[w] + 0.3 + (0.9 * f.size) / mean[i]) : 0), 0));
    const share = met(wanted.map((_, w) => c.fields.reduce((a, f) => a + f.n[w], 0))) / all;
    const score = each.reduce((a, v) => a + v, 0) * share * (noun && TOOLS.test(c.cmd) ? ASIDE : 1) + (c.kit && share >= 0.5 ? 1e3 : 0);
    if (score > (best.get(c.cmd)?.score ?? 0)) best.set(c.cmd, { ...c, score });
  }
  const found = [...best.values()].sort((a, b) => b.score - a.score), top = (/** @type {string[]} */ ls) => ls.reduce((a, l, i) => (says(l) > says(ls[a] ?? '') ? i : a), -1);
  return { found, said, noun, says,
    /** is there a kit or a title of that name? */ called: !noun || !!found[0]?.kit || cards.some((c) => c.name && !TOOLS.test(c.cmd) && says(c.name)),
    /** the line of a place that holds the most of the words @param {typeof found[0]} c */ line: (c) => { const at = top(c.prose); return c.lines[at >= 0 ? at : top(c.code)] ?? ''; } };
}

/** Where a thing without a kit of its name begins: taken apart, painted, or made with the kits for what turns, what moves and what lives. @param {string} root @returns {string[]} */
export function lost(root) {
  const rows = mechanismsOf(root), kit = (/** @type {string} */ word) => { const r = rows.find(([does]) => does.startsWith(`**${word}**`)), call = r?.[2].split('`')[1]; return r && call ? [[`ref.mjs api ${call}`, `KIT ${r[0].replace(/\*/g, '')}`]] : []; };
  return [['ref.mjs apart 1', 'take it apart: what it does, what holds each piece, what moves it, and which kit that is'], ['ref.mjs primitives 3', 'what stands still you paint: shape, form, material'], ...kit('solids'), ...kit('parts'), ...kit('bodies')]
    .map(([cmd, says]) => `${cmd.padEnd(30)}  ${says}`);
}
