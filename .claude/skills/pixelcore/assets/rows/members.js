// @ts-check
// rows/members — three unlike rows for createMembers (engine/members.js): thousands that are one shape, dozens that stand about, a few that keep a place.
//
//   createMembers({ go: folding({ box: [40, 12, 560, 176] }), row: STARLINGS, colors: INK })
//   createMembers({ go: walking({ on: { y: 300, depth: 60 }, watch: [320, 90] }), row: AUDIENCE, colors: COATS, count: 80 })
//   createMembers({ go: homing({ spots: [[120, 300], [180, 300]] }), row: { ...HARE, rules: { scare: 90 } }, colors: [FUR[3], FUR[1], FUR[5]] })
//
// A ROW: count, size, look, rules, emis and what else createMembers takes · go: options of its way. Lengths and speeds are px of a 360 px side and follow
// the frame, a `box` is in shares of it. No colours: they are yours. No code reads these names.
//
// WRITE YOUR OWN, in this order: how large is one of them against the thing beside it (size, or poses drawn px by px) · how fast, in its own lengths a second:
// a fish 10, a goose 9, who walks 0.9 of its height (speed) · how close, in its own lengths: dense things stay calm, or they shimmer (apart, roam) · what
// it does when nothing happens (mix, mood, rest and alt) · what scares it, and how long it remembers (scare, wait) · how its picture changes, times a second: large
// wings beat slowly (beat). Then count: as many as still read as one mass, or as single ones, but nothing between.

// ---- folding (its body serves the other ways that keep a shape as well: look: STARLINGS.look)
export const STARLINGS = {
  count: 3000, size: [1, 3], rules: { apart: 1.6, align: 0.3, hold: 3.2 }, go: { box: [0.07, 0.05, 0.86, 0.5], speed: 0, roam: 0.5, wave: 0.7, period: 20 },
  look: { beat: 2.4, body: { beats: 3, sizes: [
      { right: [[0, 0, 1, 1, 0]], diag: [[0, 0, 1, 1, 0]],
        down: [[0, 0, 1, 1, 0]] },
      { right: [[0, 0, 1, 1, 0, 1, -1, 1, 1, 0], [0, 0, 2, 1, 0], [0, 0, 1, 1, 0, 1, 1, 1, 1, 0]], diag: [[0, 0, 2, 1, 0], [0, 0, 1, 1, 0, 1, 1, 1, 1, 0], [0, 0, 1, 2, 0]],
        down: [[0, 0, 2, 1, 0], [0, 0, 1, 2, 0], [0, 0, 2, 1, 0]] },
      { right: [[-1, -1, 1, 1, 0, 0, 0, 2, 1, 0], [-1, 0, 3, 1, 0], [-1, 1, 1, 1, 0, 0, 0, 2, 1, 0]], diag: [[0, -1, 1, 2, 0, 1, 1, 1, 1, 0], [-1, -1, 1, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0], [-1, 0, 2, 1, 0, 1, 1, 1, 1, 0]],
        down: [[-1, -1, 1, 1, 0, 0, 0, 1, 1, 0, 1, -1, 1, 1, 0], [-1, 0, 3, 1, 0], [0, -1, 1, 3, 0]] },
      { right: [[-2, -1, 1, 1, 0, -1, 0, 3, 1, 0, 1, -1, 1, 1, 0], [-2, 0, 4, 1, 0], [-2, 1, 1, 1, 0, -1, 0, 3, 1, 0, 1, 1, 1, 1, 0]], diag: [[0, -2, 1, 2, 0, 0, 0, 2, 1, 0], [-1, -1, 1, 1, 0, 0, 0, 2, 1, 0, 1, 1, 1, 1, 0], [-2, 0, 2, 1, 0, 0, 0, 1, 2, 0]],
        down: [[-2, -1, 1, 1, 0, -1, 0, 3, 1, 0, 2, -1, 1, 1, 0], [-2, 0, 5, 1, 0], [-1, 0, 3, 1, 0, 0, -1, 1, 3, 0]] },
      { right: [[-2, -2, 1, 1, 0, -1, -1, 1, 1, 0, -1, 0, 3, 1, 0, 1, -1, 1, 1, 0, 2, -2, 1, 1, 0], [-2, 0, 5, 1, 0, 0, 1, 2, 1, 0], [-2, 1, 1, 1, 0, -1, 0, 4, 1, 0, 1, 1, 1, 1, 0]], diag: [[0, -3, 1, 3, 0, 0, 0, 2, 1, 0, 1, 1, 1, 1, 0], [-1, -1, 2, 1, 0, 0, 0, 2, 1, 0, 1, 1, 1, 1, 0, 1, -2, 1, 1, 0], [-3, 0, 3, 1, 0, 0, 0, 1, 2, 0, 1, 1, 1, 1, 0]],
        down: [[-3, -1, 2, 1, 0, -1, 0, 3, 1, 0, 2, -1, 2, 1, 0], [-3, 0, 7, 1, 0, 0, -1, 1, 3, 0], [-2, 0, 5, 1, 0, 0, -1, 1, 3, 0]] },
  ] } },
};

// ---- walking (a mood: how much of the time, how long, which gestures how often)
export const AUDIENCE = {
  size: [9, 12], go: { mix: { idle: 0.6, sit: 0.25, chat: 0.15 },
    mood: { busy: 0.4, secs: [1.6, 3.6], acts: [{ w: 3, turn: 1, come: 0.01 }, { w: 3, dip: 1, come: 0.01 }, { w: 2, arm: 'fold' }, { w: 2, arm: 'hips' }, { w: 1, side: 0.3 }] } },
};

// ---- homing (on foot: it leaves in hops as high as kick takes it; runs are [dx, dy, w, number of a colour], facing right)
export const HARE = {
  rules: { scare: 60, wait: [1.5, 4] }, go: { speed: 96, kick: -92, lift: 330, away: 130 },
  look: { poses: {
    rest: [1, -9, 1, 1, 3, -9, 1, 1, 1, -8, 1, 1, 3, -8, 1, 1, 1, -7, 2, 1, 3, -7, 1, 0, 0, -6, 4, 0, -3, -5, 6, 0, 3, -5, 1, 1, 4, -5, 1, 0, -4, -4, 8, 0, -4, -3, 8, 0, -5, -2, 1, 2, -4, -2, 6, 0, 2, -2, 2, 2, -5, -1, 1, 2, -4, -1, 5, 0, 2, -1, 2, 0],
    alt: [-2, -7, 2, 1, -1, -6, 2, 1, -3, -5, 4, 0, 1, -5, 1, 1, 2, -5, 2, 0, -4, -4, 9, 0, -4, -3, 8, 0, 4, -3, 1, 1, 5, -3, 1, 0, -5, -2, 1, 2, -4, -2, 7, 0, 4, -2, 1, 0, -5, -1, 1, 2, -4, -1, 2, 0, -1, -1, 2, 0],
    fly: [[1, -8, 2, 1, -1, -7, 2, 1, 1, -6, 3, 0, -2, -5, 5, 0, 3, -5, 1, 1, 4, -5, 1, 0, -4, -4, 9, 0, -5, -3, 1, 2, -4, -3, 6, 0, 2, -3, 2, 2, -5, -2, 1, 2, -4, -2, 2, 0, -1, -2, 2, 0, 3, -2, 1, 0, -4, -1, 1, 0],
      [-2, -7, 4, 1, 1, -6, 3, 0, -4, -5, 8, 0, 4, -5, 1, 1, 5, -5, 1, 0, -5, -4, 11, 0, -5, -3, 1, 2, -4, -3, 2, 0, -2, -3, 5, 2, -5, -2, 1, 0, 3, -2, 2, 0],
      [-3, -8, 4, 1, 0, -7, 3, 0, -1, -6, 4, 0, 3, -6, 1, 1, 4, -6, 1, 0, -3, -5, 8, 0, -4, -4, 7, 0, -5, -3, 1, 2, -4, -3, 4, 0, 0, -3, 2, 2, 2, -3, 2, 0, -5, -2, 1, 2, -4, -2, 1, 0, 0, -2, 1, 0, 2, -2, 2, 0, -5, -1, 1, 0, 2, -1, 1, 0]],
  } },
};
