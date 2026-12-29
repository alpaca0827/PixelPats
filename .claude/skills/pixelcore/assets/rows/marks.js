// @ts-check
// rows/marks — three unlike rows for short lives (engine/marks.js, engine/particles.js): one falls across the view, one flies and meets things, one
// opens in stages.
//
//   createMarks({ go: falling(), row: SNOW, colors: FLAKES })
//   createParticles({ types: { spark: { row: SPARKS, burst: 12, colors: HOT } } })
//   createMarks({ go: staged(), row: FLOWER, colors: { gold: GOLD } }).fire('shell', x, y, { to: [x1, y1] })
//
// A ROW: go (options of its way) and alpha, look, style, air of createMarks · a type of createParticles is its fields as they are. Lengths are px of a
// 360 px side and follow the frame. No colours: they are yours. No code reads these names.
//
// WRITE YOUR OWN, in this order: how long does one live (a spark .3 s, a puff of smoke 1.5, a flake as long as it falls) · how fast does it start and what
// stops it: speed, drag, gravity (a spark 60 to 160 px/s and down again, smoke 14 to 30 and up) · how many are there at once: rate × life, as few as
// carry it · how large, first and last (size: a spark 1, smoke 2 to 5) · how it goes out: alpha, tones · what it does where it lands: it dies, bounces,
// splashes, turns into the next.

// ---- createMarks({ go: falling() })
export const SNOW = { alpha: 0.9, air: 'snow', go: { count: 110, speed: [18, 34], sway: 6, rate: 1.1, size: [2, 2], wind: 40 } };

// ---- createParticles: a type
export const SPARKS = { burst: 6, angle: -90, spread: 120, speed: [60, 160], life: [0.25, 0.6], gravity: 420, drag: 1, size: [1.4, 1], alpha: [1, 0.9, 0.2], emissive: [1, 0.4], blend: 'add', collide: 'bounce', bounce: 0.45, friction: 0.3, dieInWater: true, report: true };

// ---- createMarks({ go: staged() }): a shell climbs and opens (peony, or then: 'willow' | 'ring'), a fifth of its stars crackle
export const FLOWER = { go: { stages: {
  shell: { gravity: 130, life: 'apex', speed: 220, spread: 8, size: 2, tones: [1, 0.8], trail: { life: 0.55, every: 3, dash: 0.7, fall: 10 }, then: 'peony' },
  peony: { burst: 64, speed: [70, 126], drag: 2.1, gravity: 26, life: [1.05, 1.6], size: 1, tones: [1, 0.45], blink: 0.35, trail: { every: 3, dash: 0.6 }, light: { radius: 170, intensity: 1.1, life: 1.1 }, then: { type: 'crackle', at: 0.8, share: 0.22 } },
  willow: { burst: 44, speed: [62, 104], drag: 1.5, gravity: 40, life: [1.9, 2.6], size: 1, tones: [1, 0.4], blink: 0.3, trail: { every: 4, dash: 0.5, fall: 9 }, light: { radius: 170, intensity: 1, life: 1.7 } },
  ring: { burst: 26, speed: [104, 108], drag: 2.2, gravity: 18, life: [1.1, 1.4], size: 2, tones: [1, 0.5], blink: 0.3, light: { radius: 130, intensity: 0.8, life: 0.9 } },
  crackle: { burst: 4, speed: [12, 46], drag: 3, gravity: 30, life: [0.12, 0.34], size: 1, tones: [1, 0.8], blink: 0.5 },
} } };
