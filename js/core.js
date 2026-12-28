// Shared constants, helpers and data. No DOM access, so the simulation can run headless in tests.
(function (QS) {
  'use strict';

  // Field units come from the original mod's notes: 20 units = 1 yard upfield, ~7 = 1 yard sideways.
  QS.F = { YD: 20, LEN: 2400, EZ: 200, GOAL: 2200, W: 350, MID: 175 };

  // Player physics measured in the original project (NOTES.md, section 4):
  // v += dir * force * accel (sideways at 75%), then v *= 0.94 per tick.
  QS.PHYS = { DAMP: 0.94, LAT: 0.75, GAIN: 0.94 / 0.06, SCRAMBLE_BOOST: 1.1, GRAV: 0.045 };

  QS.clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  QS.lerp = (a, b, t) => a + (b - a) * t;
  QS.dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  // Small seeded generator (mulberry32): the same seed replays the same play in tests.
  QS.makeRng = function (seed) {
    let a = seed >>> 0;
    const next = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    next.range = (lo, hi) => lo + (hi - lo) * next();
    next.int = (lo, hi) => Math.floor(next.range(lo, hi + 1));
    next.pick = (arr) => arr[Math.floor(next() * arr.length)];
    next.gauss = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(6.28318 * next());
    return next;
  };

  // Twelve invented clubs. jersey / trim / helmet / pants; str = strength 1-10.
  QS.TEAMS = [
    { id: 'HAR', city: 'Harbor City', name: 'Herons',   jersey: '#0f7c86', trim: '#f4f1e4', helmet: '#0b5560', pants: '#e9e6d8', str: 5 },
    { id: 'RED', city: 'Red Mesa',    name: 'Scorpions', jersey: '#b3261e', trim: '#ffc53d', helmet: '#7d1712', pants: '#f0dcae', str: 6 },
    { id: 'IRO', city: 'Ironwood',    name: 'Stags',    jersey: '#2f5d34', trim: '#e7c873', helmet: '#e7c873', pants: '#d9d4c2', str: 5 },
    { id: 'NOR', city: 'Northlight',  name: 'Owls',     jersey: '#4b3a8c', trim: '#c9d6ff', helmet: '#2d2359', pants: '#d5d9ea', str: 7 },
    { id: 'COP', city: 'Copper Canyon', name: 'Mules',  jersey: '#b8622a', trim: '#fff1d6', helmet: '#fff1d6', pants: '#5a2f18', str: 4 },
    { id: 'STO', city: 'Stormpoint',  name: 'Gulls',    jersey: '#3f6fb5', trim: '#ffffff', helmet: '#e8eef5', pants: '#e8eef5', str: 6 },
    { id: 'VAL', city: 'Vale',        name: 'Foxes',    jersey: '#e0702a', trim: '#2a1a12', helmet: '#2a1a12', pants: '#f2e9dc', str: 5 },
    { id: 'GRA', city: 'Granite Peak', name: 'Yaks',    jersey: '#5c6670', trim: '#f2d35b', helmet: '#3a4148', pants: '#c7cdd3', str: 7 },
    { id: 'DEL', city: 'Delta',       name: 'Snappers', jersey: '#6d9b2f', trim: '#152a12', helmet: '#1f3d1a', pants: '#eceadb', str: 4 },
    { id: 'SUN', city: 'Sunfield',    name: 'Comets',   jersey: '#e3b21c', trim: '#7a1f2b', helmet: '#7a1f2b', pants: '#f7f0dc', str: 6 },
    { id: 'OLD', city: 'Old Town',    name: 'Crows',    jersey: '#23262e', trim: '#d04a5a', helmet: '#14161b', pants: '#9aa0ab', str: 8 },
    { id: 'CAP', city: 'Capital',     name: 'Monarchs', jersey: '#8c1d4f', trim: '#e8c987', helmet: '#e8c987', pants: '#f3ead8', str: 8 },
  ];
  QS.team = (id) => QS.TEAMS.find((t) => t.id === id) || QS.TEAMS[0];

  QS.WEATHER = {
    day:   { name: 'Clear afternoon', wind: 1, slick: 0,   grip: 1 },
    dusk:  { name: 'Golden hour',     wind: 2, slick: 0,   grip: 1 },
    night: { name: 'Under the lights', wind: 1, slick: 0,  grip: 1 },
    rain:  { name: 'Heavy rain',      wind: 4, slick: 1,   grip: 0.97 },
    snow:  { name: 'Snowfall',        wind: 3, slick: 0.6, grip: 0.94 },
  };

  QS.DIFFS = {
    rookie: { name: 'Rookie', def: 0.975, react: 3, hold: 45, ints: 0.45,  cpu: -1.6 },
    pro:    { name: 'Pro',    def: 1.01, react: -1, hold: -10, ints: 0.65, cpu: 0.6 },
    legend: { name: 'Legend', def: 1.02, react: -2, hold: -20, ints: 0.85, cpu: 1.5 },
  };

  // Playbook. Route points are [yards past the line, sideways units from the line-up spot].
  // end: 'go' keeps running the last direction, 'hook' settles and turns to the QB.
  // Receivers: W1 (top), SL (slot), TE, W2 (bottom), HB.
  QS.PLAYS = [
    { id: 'verts', name: 'Four Verticals', type: 'pass', note: 'Everyone deep. Needs time.',
      r: { W1: ['go', [30, 0]], SL: ['go', [8, 0], [30, 20]], TE: ['go', [8, 6], [30, -10]], W2: ['go', [30, 0]], HB: ['hook', [1, 50], [4, 60]] } },
    { id: 'slants', name: 'Quick Slants', type: 'pass', note: 'Ball out fast.',
      r: { W1: ['go', [4, 0], [14, 95]], SL: ['go', [2, 0], [5, -58]], TE: ['hook', [7, 0]], W2: ['go', [4, 0], [14, -95]], HB: ['go', [0, 50], [3, 110]] } },
    { id: 'mesh', name: 'Mesh', type: 'pass', note: 'Crossers beat man coverage.',
      r: { W1: ['go', [10, 0], [18, 70]], SL: ['go', [4, 40], [6, 210]], TE: ['go', [5, -40], [6, -210]], W2: ['go', [12, 0], [22, -20]], HB: ['go', [0, 60], [6, 96], [28, 100]] } },
    { id: 'flood', name: 'Sideline Flood', type: 'pass', note: 'Roll with the routes.',
      r: { W1: ['go', [13, 0], [20, 90], [22, 160]], SL: ['go', [9, 20], [15, 150]], TE: ['go', [6, 10], [9, 90]], W2: ['go', [30, 0]], HB: ['go', [0, 60], [2, 120]] } },
    { id: 'curls', name: 'Curls', type: 'pass', note: 'Safe yards underneath.',
      r: { W1: ['hook', [11, 0], [9, 10]], SL: ['hook', [7, 0], [6, -8]], TE: ['hook', [8, 8], [7, 8]], W2: ['hook', [12, 0], [10, -10]], HB: ['hook', [2, 50], [3, 60]] } },
    { id: 'post', name: 'Deep Post', type: 'pass', note: 'One big shot downfield.',
      r: { W1: ['go', [14, 0], [36, 95]], SL: ['go', [6, 0], [7, -70]], TE: ['go', [4, 0], [6, 110]], W2: ['go', [9, 0], [10, 30]], HB: ['go', [1, -40], [4, -110]] } },
    { id: 'draw', name: 'QB Draw', type: 'draw', note: 'The line clears a lane. You run it.',
      r: { W1: ['go', [30, 0]], SL: ['go', [12, -20], [26, -30]], TE: ['go', [12, 20], [26, 30]], W2: ['go', [30, 0]], HB: ['go', [2, 60], [8, 80]] } },
    { id: 'dive', name: 'HB Dive', type: 'run', hole: 8, note: 'Straight ahead.', r: {} },
    { id: 'sweep', name: 'HB Sweep', type: 'run', hole: 108, note: 'Beat them to the corner.', r: {} },
  ];
  QS.play = (id) => QS.PLAYS.find((p) => p.id === id);

  QS.baseRatings = () => ({ speed: 5, stamina: 5, arm: 5, acc: 5, wr: 5, rb: 5, ol: 5, def: 5, kick: 5 });
})(globalThis.QS = globalThis.QS || {});
