// Plays thousands of autopilot snaps and whole games, checks nothing breaks and prints balance numbers.
import { load } from './load.mjs';
const QS = load();
for (const [k, d] of Object.entries(QS.DIFFS)) for (const f of ['def', 'react', 'hold', 'ints', 'cpu']) if (!Number.isFinite(d[f])) throw new Error(`difficulty ${k} has no ${f}`);
// Usage: node balance.mjs plays <diff> | games <diff> <opponent strength> | loops   (run parts side by side)
const [, , part = 'plays', argA = 'pro', argB = '5'] = process.argv;
const N = 900;
if (part === 'plays') for (const diff of [argA]) {
  const c = {}; let pass = 0, cmp = 0, py = 0, run = 0, ry = 0, ticks = 0, sacks = 0, ints = 0, air = 0;
  for (let i = 0; i < N; i++) {
    const rng = QS.makeRng(i * 7 + 3), play = QS.PLAYS[i % QS.PLAYS.length];
    const s = new QS.Play({ los: 700, first: 900, play, off: QS.baseRatings(), def: { def: 5 }, diff, weather: 'day', rng, auto: true });
    s.snap(); let n = 0;
    while (s.state !== 'dead' && n++ < 3000) { s.step(); for (const p of s.players) if (!Number.isFinite(p.x + p.y)) throw new Error('NaN ' + p.role); }
    if (!s.result) throw new Error('play never ended ' + i + play.id);
    if (s.events.filter((e) => e.type === 'end').length !== 1) throw new Error('missing end event');
    const r = s.result; c[r.type] = (c[r.type] || 0) + 1; ticks += r.ticks;
    if (r.sack) sacks++; else if (r.pass) { pass++; if (r.complete) { cmp++; py += r.yards; air += (s.catchX - 700) / 20; } if (r.type === 'int' || r.type === 'pick6') ints++; } else { run++; ry += r.yards; }
  }
  console.log(diff.padEnd(7), `comp ${(cmp / pass * 100).toFixed(0)}%  yds/att ${(py / pass).toFixed(1)}  int ${(ints / pass * 100).toFixed(1)}%  air/cmp ${(air / cmp).toFixed(1)}  yac ${((py - air) / cmp).toFixed(1)}  sack ${(sacks / N * 100).toFixed(1)}%  yds/run ${(ry / run).toFixed(1)}  secs ${(ticks / N / 60).toFixed(1)}`, JSON.stringify(c));
}
export function game(seed, diff, str, mode = 'match', level = 1) {
  const rng = QS.makeRng(seed);
  const m = new QS.Match({ off: QS.baseRatings(), opp: { off: str, def: str * 0.8 + 0.6 }, diff, weather: 'day', quarter: 120, rng, mode, level });
  let step = m.poss === 0 ? 'play' : 'cpu', guard = 0, cpu = 0, mine = 0;
  while (step !== 'over' && guard++ < 600) {
    if (![m.los, m.first, m.clock, m.score[0], m.score[1]].every(Number.isFinite)) throw new Error('bad match state');
    if (step === 'cpu') { const d = m.cpuDrive('balanced'); step = d.next; cpu++; continue; }
    if (step === 'fourth') { step = m.toGo <= 1 ? 'play' : m.fgDist <= 48 ? m.fieldGoal(rng() < 0.8) : m.yard < 55 ? m.punt() : 'play'; if (step !== 'play') { mine++; continue; } }
    if (step === 'pat') { step = m.pat('kick', rng() < 0.95); mine++; continue; }
    const s = new QS.Play({ los: m.los, first: m.first, cy: m.y, play: rng.pick(QS.PLAYS), off: m.cfg.off, def: { def: m.cfg.opp.def }, diff, weather: 'day', rng, auto: true });
    for (let i = 0; i < 90; i++) m.tick(1 / 60, false);
    s.snap(); while (s.state !== 'dead') { s.step(); m.tick(1 / 60, true); }
    step = m.apply(s.result, s.energy(s.qb));
  }
  if (step !== 'over') throw new Error('game never ended: ' + step);
  return { m, cpu, mine };
}
if (part === 'games') for (const [diff, str] of [[argA, +argB]]) {
  let w = 0, a = 0, b = 0, ot = 0, dr = 0, G = 24;
  for (let i = 0; i < G; i++) { const { m, cpu } = game(i + 1, diff, str); if (m.score[0] > m.score[1]) w++; if (m.score[0] === m.score[1]) throw new Error('tie'); a += m.score[0]; b += m.score[1]; ot += m.ot ? 1 : 0; dr += cpu; }
  console.log(`games ${diff} vs str ${str}: win ${(w / G * 100).toFixed(0)}%  avg ${(a / G).toFixed(1)}-${(b / G).toFixed(1)}  OT ${ot}  cpu drives ${(dr / G).toFixed(1)}`);
}
if (part === 'loops') {
for (let i = 0; i < 30; i++) game(i, 'pro', 5, 'drill', 1 + i % 6);
for (let i = 0; i < 20; i++) {
  const rng = QS.makeRng(i); let s = QS.Season.create('HAR', rng);
  for (let y = 0; y < 3; y++) { let g = 0; while (!QS.Season.done(s) && g++ < 12) { const x = rng.int(0, 40); QS.Season.record(s, [x, x + (rng() < 0.7 ? -3 : 3)], rng); } if (!QS.Season.done(s)) throw new Error('season stuck'); s = QS.Season.create('HAR', rng, s); }
}
console.log('drill and season loops ok');
}
