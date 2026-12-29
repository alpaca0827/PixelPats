// @ts-check
// A toy: a picture that answers the hand. `new-project --kind toy` copies this file as main.js.
//
// No hero, no goal: the pointer (mouse, pen, finger) is the only actor. The plan gives the first lit frame and its
// motion rows are the things that give way; ONE TABLE says what a touch does, so a new answer is a new row.
//   hover     the hand is a body: what it passes leans away and rings (no event)
//   poke      a press, { x, y, on }: world px, and the id of the plan's shape seen there, on any plane (a star, a far
//             window). 'poke:bell' fires too, on the shape `bell` alone: give the things of your picture their own rows
//   stroke    the hand moves while it presses, { x, y, vx, vy }: one every few px of the path, 24 a tick at most, to its end
//   release   { x, y, held }: seconds it was down. A long press is a big one
// A row holds strike, puff, burst, disturb, scatter (live/bridge.js) and sfx (app/feel.js). For anything else listen yourself:
//   app.events.on('poke:pond', (e) => pond.splash(e.x, 90));   app.events.on('poke:door', () => { open = !open; });
//
// Live and recorded. The hand is read once a tick, so the same hand gives the same frames:
//   ?demo=1   a scripted hand visits what the plan names (HAND, below). REPLACE its route: every recorded toy needs one
//   node $S/scripts/record.mjs "index.html?demo=1" --out clips/toy.mp4 --seconds 10 --hud --mode step --audio --twice
//   node $S/scripts/record.mjs index.html --input hand.json …      # [{ "t": 1, "click": [240, 140] }, …] in view px
import plan from './plan.json' with { type: 'json' };
import { createApp, STEP, setFrame, setStyle, withUrlEnv, bakeScene, blockoutScene, buildPalette, registerPalette, hexToLinear, rampFrom,
  createWind, createLife, createField, createPart, createWarp, liftArt,
  splitTable, bridgeLife, createFeel, planShapeBox } from './engine/pixelcore.js';
import { createParticles } from './engine/particles.js';
import { createMarks } from './engine/marks.js';
import { drawn } from './engine/marks/drawn.js';
import { SPARKS } from './rows/marks.js';
import { createThreads } from './engine/threads.js';
import { standing } from './engine/threads/standing.js';
import { REEDS } from './rows/threads.js';

const [W, H] = plan.size, S = setFrame(W, H), px = S.px; setStyle({ seed: plan.seed });
const SHAPES = /** @type {any[]} */ (plan.shapes), B = blockoutScene(plan, { view: [W, H] });
const SPARK = rampFrom([0x8a4a20, 0xe09040, 0xffd890, 0xfff6e0], 4);                  // PLACEHOLDER: what flies off a touch
registerPalette('plan', buildPalette({ colors: B.colors, ramps: [SPARK] }));
const ENV = withUrlEnv(B.stack.apply({ ...B.env, palette: 'plan', bloom: { halo: 0 }, lights: { dither: 0.02 } }));
/** The plan's lamps. One on a pane or opening that lies on a wall is SOFT at .3: plain, its pool is hard rings (ref.mjs light 7). */
const LIGHTS = B.lamps.map((l, i) => {
  const [w, h] = B.layerBox[l.layer], on = [0, 0];
  for (const s of SHAPES) {
    const b = B.layerOf[s.plane] === l.layer && !s.figure && planShapeBox(s.shape), u = b && l.x / w - b[0], v = b && l.y / h - b[1];
    if (b && u >= 0 && u <= b[2] && v >= 0 && v <= b[3]) on[/light|opening/.test(s.role) ? 0 : 1]++;
  }
  return { name: `lamp${i + 1}`, ...l, color: hexToLinear(l.color), kind: 'point', ...(on[0] && on[1] ? { soft: true, intensity: 0.3 } : {}) };
});
const PLAY = B.things.filter((h) => h.layer === 'surface');

// ---- THE TABLE: what a touch does. REPLACE with the answers your picture gives -----------------------------------
const TABLE = {
  poke: { sfx: 'hit', gain: 0.5, strike: 'star', burst: ['spark', 8], puff: [px(40), px(90), 0.4], disturb: [px(28), px(170)], scatter: px(70) },
  stroke: { burst: ['dust', 2], puff: [px(20), px(80), 0.25] },
  release: { when: (/** @type {any} */ e) => e.held > 0.5, sfx: 'whoosh', strike: 'ring', burst: ['spark', 24], puff: [px(90), px(170), 0.6], disturb: [px(80), px(260)], scatter: px(160) },
};

/** How a touch looks, each drawn from its age (engine/marks/drawn.js): splinters that fly apart; a ring that runs out and breaks up. REPLACE with your picture's own. */
const LOOKS = {
  star: { life: 0.36, reach: 60, flash: [46, 0.8], draw(/** @type {any} */ _b, /** @type {any} */ e) {
    const out = 1 - (1 - e.u) ** 3;
    for (let i = 0; i < 26; i++) {
      const a = (i + e.rand(i)) * 0.2417, r = (5 + 40 * e.rand(i, 1)) * out, l = r + (3 + 9 * e.rand(i, 2)) * (1 - e.u), c = e.tone(5.9 - 4 * e.u - 2 * e.rand(i, 3));
      if (i % 4) e.line(Math.cos(a) * r, Math.sin(a) * r, Math.cos(a) * l, Math.sin(a) * l, c); else e.shard(Math.cos(a) * r, Math.sin(a) * r, Math.cos(a) * (l + 5), Math.sin(a) * (l + 5), 3 * (1 - e.u), c);
    }
  } },
  ring: { life: 0.8, reach: 90, flash: [90, 0.9], draw(/** @type {any} */ _b, /** @type {any} */ e) {
    const r = 72 * (1 - (1 - e.u) ** 3), gone = Math.max(0, e.u * 1.5 - 0.4);
    for (let i = 0; i < 14; i++) {
      if (e.rand(i) > gone) e.arc(0, 0, r, r, i * 0.4488 + e.rand(i, 1) * 0.2, 0.44 - 0.3 * gone, 4 * (1 - e.u), e.tone(5.5 - 4 * e.u));
      const a = i * 0.4488 + e.rand(i, 2), q = r * (0.4 + 0.5 * e.rand(i, 3));
      e.line(Math.cos(a) * q, Math.sin(a) * q, Math.cos(a) * (q + 9 * (1 - e.u)), Math.sin(a) * (q + 9 * (1 - e.u)), e.tone(4 - 3 * e.u));
    }
  } },
};

/** ?demo=1: the hand glides to each thing of the plan, pokes it, strokes across the view, and ends in a long press.
 *  @param {boolean} seen the hand is there already: it goes on from where it is */
function HAND(seen) {
  // what moves, the named regions, the play plane's shapes, the others: each place once
  const spots = [...B.things.filter((h) => B.motion.some((m) => m.shape === h.id)), ...B.regions.map((r) => ({ box: r.box, rate: [1, 1] })), ...PLAY, ...B.things]
    .map(({ box: b, rate }) => [b[0] + b[2] / 2 - B.first[0] * rate[0], b[1] + Math.min(b[3] / 2, px(24)) - B.first[1] * rate[1]]).filter((p) => p[0] > 0 && p[0] < W && p[1] > 0 && p[1] < H)
    .filter((p, i, all) => all.findIndex((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < px(16)) === i).slice(0, 5);
  /** @type {any[]} */ const steps = seen ? [] : [{ at: 0, pointer: [W * 0.2, H * 0.3] }];
  let t = 0;
  const glide = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ n) => { steps.push({ at: t, pointer: [x, y], glide: n, ease: 'inOutQuad' }); t += n; };
  for (const s of spots) { glide(s[0], s[1], 36); steps.push({ at: t + 4, click: s, ticks: 5 }); t += 34; }
  glide(W * 0.12, H * 0.55, 30); steps.push({ at: t, down: true }); glide(W * 0.88, H * 0.55, 50); steps.push({ at: t + 1, down: false }); t += 24;
  glide(W * 0.5, H * 0.4, 30); steps.push({ at: t, down: true }, { at: t + 45, down: false });
  return steps;
}

/** @param {any} app */
const scene = (app) => {
  /** @type {any} */ let life, ps, wind, bridge, hand;
  const { feel, life: rows } = splitTable(TABLE);
  /** the motion rows' kits, by shape @type {Map<string, any>} */ const moved = new Map();

  /** An event of the hand: to the table, and to `<type>:<shape>`. */
  const tell = (/** @type {'poke' | 'stroke' | 'release'} */ type, /** @type {any} */ e) => {
    const h = B.seenAt(e.x, e.y, scene.camera, px(12)), kit = h && moved.get(h.id);
    e.on = h ? h.id : '';
    hand[type]++;
    app.events.emit(type, e);
    if (!h) return;
    app.events.emit(`${type}:${h.id}`, e);
    // the manager knows the hand on the play plane alone: elsewhere a thing is pushed here, in px of its layer
    if (!kit?.plane || type === 'release') return;
    const x = e.x - scene.camera.x * (1 - h.rate[0]), y = e.y - scene.camera.y * (1 - h.rate[1]), b = h.box, poke = type === 'poke';
    kit.bump(x, y, poke ? (x < b[0] + b[2] / 2 ? px(170) : -px(170)) : e.vx * 0.3, poke ? (y < b[1] + b[3] / 2 ? px(150) : -px(150)) : e.vy * 0.3);
  };

  /** Read the hand, once a tick. */
  function touch() {
    const P = app.input.pointer, top = S.len(500);
    if (P.x < 0 && !hand.seen) return;      // nobody yet
    const x = P.x + scene.camera.x, y = P.y + scene.camera.y, dx = hand.seen ? x - hand.x : 0, dy = hand.seen ? y - hand.y : 0;
    hand.seen = true;
    hand.vx += (Math.max(-top, Math.min(top, dx / STEP)) - hand.vx) * 0.5; hand.vy += (Math.max(-top, Math.min(top, dy / STEP)) - hand.vy) * 0.5;
    if (P.pressed) { hand.run = 0; hand.held = 0; tell('poke', { x, y }); }
    else if (P.down) {
      // every px(9) of the path, not every tick: a fast stroke marks its way as evenly, a very fast one more thinly
      const len = Math.hypot(dx, dy), gap = px(9);
      for (let d = gap - hand.run, by = Math.max(gap, len / 24); d <= len; d += by) tell('stroke', { x: hand.x + dx * d / len, y: hand.y + dy * d / len, vx: hand.vx, vy: hand.vy });
      hand.run = (hand.run + len) % gap; hand.held += STEP;
    }
    if (P.released) tell('release', { x, y, held: hand.held });
    // a share of its speed, for what it touches feels it anew on every tick: a brush, or a push
    const push = P.down ? 0.3 : 0.1;
    if (P.inside) life.actor({ x: x - px(5), y: y - px(5), w: px(10), h: px(10) }, hand.vx * push, hand.vy * push);
    hand.x = x; hand.y = y;
  }

  /** The plan's motion rows as things that give way, held at the row's `pin`. Without one a `turn` hangs from its top edge;
   *  the rest bend from the foot, or from the top when they hang clear of the ground. */
  function movers(/** @type {any} */ baked) {
    const air = life.add(createField('wind', { amp: S.len(3) }));
    const ground = PLAY.filter(({ box: b }) => b[1] + b[3] >= B.size[1] - 2).reduce((a, b) => (a && a.box[2] >= b.box[2] ? a : b), PLAY[0])?.box;
    moved.clear();
    for (const m of B.motion) {
      const layer = baked.buffers[m.layer], plane = B.stack.planes.find((p) => p.name === m.layer), [x, y, w, h] = m.box;
      if (!layer || m.op === 'cycle' || m.op === 'flicker') continue;
      const on = { layer, name: m.layer, ...(plane ? { plane } : {}) };
      if (m.op === 'turn') {
        const [u, v] = m.pin ?? [0.5, 0], p = [(w * u) | 0, (h * v) | 0];
        const part = life.add(createPart({ ...on, art: liftArt(layer, x, y, w, h), x: x + p[0], y: y + p[1], pivot: p, angles: 60, react: 0.45 }));
        // at its middle: nothing pulls it back
        if (m.pin && !m.held) part.follow(() => part.angle, { f: 0.2, z: 0.5 }); else part.follow(air, { f: 1, z: 0.13, gain: 1.5 });
        moved.set(m.shape, part);
      } else moved.set(m.shape, life.add(createWarp({ ...on, x, y, w, h, field: air, pin: !plane && ground && y + h < ground[1] - 2 ? 'top' : 'bottom', ...m.held, amp: Math.max(m.amp, px(4)), react: { reach: px(20), gain: 0.8 } })));
    }
    // PLACEHOLDER: something to brush along the ground, until the plan has motion rows of its own
    if (!B.motion.length && ground) life.add(createThreads({ held: standing({ edge: [ground[0], ground[1], Math.min(ground[2], W)], count: 48 }), row: REEDS, colors: B.colors, reach: px(22) }));
  }

  const scene = {
    camera: { x: B.first[0], y: B.first[1] },
    enter() {
      const baked = bakeScene({ layers: B.stack.layers, stages: B.stages, view: [W, H], size: B.size, seed: B.seed });
      app.renderer.setEnvironment(ENV);
      app.renderer.preloadPalette('plan');
      app.setLayers(baked);
      hand = { x: 0, y: 0, vx: 0, vy: 0, held: 0, run: 0, poke: 0, stroke: 0, release: 0, seen: false };
      wind = createWind({ x: S.len(8), gust: S.len(14), seed: B.seed });
      ps = createParticles({ capacity: 700, seed: B.seed, types: { spark: { row: SPARKS, colors: [...SPARK].reverse(), collide: 'none' },
        dust: { row: { burst: 8, angle: -90, spread: 170, speed: [20, 60], life: [0.25, 0.5], gravity: 80, drag: 5, wind: 1, size: [2.4, 1], alpha: [0.85, 0] }, colors: [B.colors[B.colors.length >> 1]] } } });
      life = createLife({ wind, particles: ps, events: app.events, emit: ps.types, view: [W, H], seed: B.seed, layers: B.stack, disturbers: 32 });
      movers(baked);
      life.add(createMarks({ go: drawn(), look: LOOKS, colors: SPARK, seed: B.seed }));              // its flashes are local lights (gi 0)
      bridge?.dispose(); app.feel?.dispose();
      bridge = bridgeLife(app.events, life, rows);
      app.feel = createFeel({ events: app.events, audio: app.audio, table: feel });
    },
    /** @param {number} dt */
    update(dt) {
      if (app.param('demo', false) && app.input.script.timelineDone) app.input.script.timeline(HAND(hand.seen));
      touch();
      life.update(dt, scene.camera);
      ps.update(dt, null, wind.sample);
    },
    /** @param {any} r */
    render(r) {
      life.draw(r.batch, 0, r.camera);
      life.draw(r.batch, 1);
      ps.drawInto(r.batch, r.fx);
      life.drawFx(r.fx);
      life.lights(r);
      for (const l of LIGHTS) r.addLight(l);
    },
    /** the scripted hand, so a recording (--hud) shows who is touching @param {any} ui */
    drawUi(ui) { if (app.input.pointer.type === 'script' && hand.seen) for (const [x, y, w, h] of [[-3, 0, 7, 1], [0, -3, 1, 7]]) ui.rect(app.input.pointer.x + x, app.input.pointer.y + y, w, h, app.input.pointer.down ? SPARK[3] : SPARK[1]); },
    inspect: () => ({ warnings: [...B.warnings, ...life.warnings], lamps: LIGHTS.length, motion: B.motion.length,
      things: Object.fromEntries([...moved].map(([id, k]) => [id, { x: k.x, y: k.y, angle: k.angle }])), regions: B.regions.length, hand: { ...hand }, bridge: { ...bridge.stats }, particles: ps.count, life: { ...life.stats } }),
    boxes: () => B.figures.map((f) => ({ name: f.id, x: f.box[0], y: f.box[1], w: f.box[2], h: f.box[3] })),
    life: () => (life ? life.stats : null),
  };
  return scene;
};

const view = /** @type {HTMLCanvasElement} */ (document.getElementById('view'));
view.style.touchAction = 'none';                                                       // a finger strokes the toy, not the page
const app = await createApp({ canvas: view, width: W, height: H,
  seed: B.seed, rendererOptions: { depth: B.stack.depth }, scenes: { main: scene }, initial: 'main', audio: { manifest: {} } });
const page = /** @type {any} */ (globalThis).__px;
if (page) { page.life = () => /** @type {any} */ (app.scene).life(); page.lights = () => LIGHTS; }
app.start();
