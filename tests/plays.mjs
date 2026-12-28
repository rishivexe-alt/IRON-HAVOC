// Average result of each play in the book, on autopilot. Usage: node plays.mjs [snaps per play]
import { load } from './load.mjs';
const QS = load(), N = +process.argv[2] || 120;
for (const play of QS.PLAYS) {
  const ys = []; let big = 0, bad = 0;
  for (let i = 0; i < N; i++) {
    const s = new QS.Play({ los: 700, first: 900, play, off: QS.baseRatings(), def: { def: 5 }, diff: 'pro', weather: 'day', rng: QS.makeRng(i * 13 + 1), auto: true });
    s.snap(); while (s.state !== 'dead') s.step();
    const y = s.result.type === 'incomplete' ? 0 : s.result.yards; ys.push(y); if (y >= 15) big++; if (y < 0) bad++;
  }
  ys.sort((a, b) => a - b); console.log(play.name.padEnd(16), 'avg', (ys.reduce((a, b) => a + b, 0) / N).toFixed(1), 'median', ys[N >> 1].toFixed(1), 'big', Math.round(big / N * 100) + '%', 'loss', Math.round(bad / N * 100) + '%');
}
