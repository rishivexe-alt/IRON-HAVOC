// Paste into the page console (or run through a browser driver). Plays whole games through the real
// menus and HUD on autopilot and reports exceptions, stuck states and frame cost. Restores saved data after.
// soak(games, overrides, first) - first picks the starting weather and team pair.
window.soak = function (games, opts, first) {
  const g = QS.game, errs = [], seen = {}, keep = localStorage.getItem('qb-scramble-1'); const oe = console.error; console.error = (...a) => { errs.push(a.map((x) => (x && x.stack) || String(x)).join(' ')); };
  const out = [], raf = window.requestAnimationFrame; window.requestAnimationFrame = () => 0; let frames = 0, ms = 0, worst = 0;
  try {
    for (let i = first || 0; i < games + (first || 0); i++) {
      const wx = Object.keys(QS.WEATHER)[i % 5]; g.begin(Object.assign({ me: QS.TEAMS[i % 12].id, opp: QS.TEAMS[(i + 5) % 12].id, wx, mode: 'match' }, opts));
      let n = 0, last = '', same = 0;
      while (g.phase !== 'over' && n++ < 400000) {
        seen[g.phase] = (seen[g.phase] || 0) + 1; const key = g.phase + g.match.clock.toFixed(1) + g.match.down + g.match.score; same = key === last ? same + 1 : 0; last = key; if (same > 4000) throw new Error('stuck in ' + key);
        const R = Math.random, d = document.querySelector('#panel');
        if (g.phase === 'pre') { g.play.cfg.auto = true; if (R() < 0.2) g.action('audible', R() < 0.5 ? 1 : -1); if (R() < 0.02) g.action('timeout'); if (R() < 0.05) g.action('go'); }
        else if (g.phase === 'choice' || g.phase === 'cpu' && R() < 0.05) { const b = [...d.querySelectorAll('button:not(:disabled)')]; if (!b.length) throw new Error('no buttons in ' + g.phase); b[R() * b.length | 0].click(); }
        else if (g.phase === 'kick' && R() < 0.03) g.action('go'); else if (g.phase === 'replay' && R() < 0.005) g.action('go');
        g.tick(); if (n % 25 === 0) { const t = performance.now(); g.draw(0.5); g.ui.hud(g.match, 0.5); const e = performance.now() - t; ms += e; frames++; if (e > worst) worst = e; }
        if (errs.length) throw new Error('console error');
      }
      out.push([wx, g.match.score.join('-'), g.phase, n, QS.FX && g.fx.p.length]);
    }
  } catch (e) { errs.push(e.stack); }
  console.error = oe; window.requestAnimationFrame = raf; if (keep) localStorage.setItem('qb-scramble-1', keep); else localStorage.removeItem('qb-scramble-1'); g.menu(); raf((t) => g.frame(t));
  return { out, errs: errs.slice(0, 3), seen, avgFrameMs: +(ms / frames).toFixed(2), worst: +worst.toFixed(1) };
};
