// Browser console: controlsTest() drives the game with real DOM events and checks each control.
window.controlsTest = function () {
  const g = QS.game, R = [], ok = (n, v) => R.push((v ? 'ok   ' : 'FAIL ') + n), T = g.tick.bind(g), cv = g.rd.cv, keep = localStorage.getItem('qb-scramble-1');
  const key = (code, up, k) => dispatchEvent(new KeyboardEvent(up ? 'keyup' : 'keydown', { code, key: k || code, bubbles: true, cancelable: true })), tap = (c) => { key(c); key(c, true); };
  const run = (n, f) => { for (let i = 0; i < n; i++) { T(); if (f && f()) return true; } return !f; };
  const ptr = (type, x, y, o) => cv.dispatchEvent(new PointerEvent(type, Object.assign({ pointerId: 1, pointerType: 'mouse', button: 0, clientX: x, clientY: y, bubbles: true }, o)));
  const scr = (wx, wy) => { const r = cv.getBoundingClientRect(), V = QS.VIEW, z = g.rd.zoomNow || 1; return [r.left + (((wx - g.rd.cam) / g.rd.W - g.rd.zx) * z + g.rd.zx) * r.width, r.top + (((V.TOP + wy * V.KY) / V.H - g.rd.zy) * z + g.rd.zy) * r.height]; };
  const fresh = (yard, mode) => { g.begin({ me: 'HAR', opp: 'COP', wx: 'day', mode: mode || 'match', diff: 'rookie' }); g.match.poss = 0; g.after = null; g.match.start(yard || 30); g.go('play'); run(40); g.draw(1); };
  const noRush = () => { for (const d of g.play.players) if (d.team) { d.x += 700; d.y = 10; } };
  g.tick = () => {};
  try {
    fresh(); const a = g.playIx; tap('KeyE'); ok('E changes the play', g.playIx !== a); tap('KeyQ'); ok('Q changes it back', g.playIx === a);
    tap('Space'); ok('Space snaps', g.phase === 'live'); let p = g.play; run(30); ok('QB drops back by himself', p.qb.x < p.L - 90);
    noRush(); let x = p.qb.x, y = p.qb.y; key('KeyW'); run(25); key('KeyW', true); ok('W moves the QB', p.qb.y < y - 5); run(40); x = p.qb.x; run(40); ok('QB stays where you left him', Math.abs(p.qb.x - x) < 1.5 && p.dropDone);
    tap('Digit3'); run(3); ok('3 throws', p.ball.state === 'air'); ok('throw targets receiver 3', p.ball.target && p.ball.target.tag === 3);
    fresh(); tap('Space'); p = g.play; run(50); noRush(); let s = scr(p.qb.x + 260, 60); ptr('pointerdown', ...s); ptr('pointermove', s[0] + 14, s[1]); run(3); ok('holding the mouse aims', !!p.aiming); const goal = g.rd.toWorld(s[0] + 14, s[1]); ok('screen-to-field mapping', Math.abs(p.aiming.x - goal.x) < 2 && Math.abs(goal.y - 60) < 6);
    ptr('pointerup', s[0] + 14, s[1]); run(3); ok('releasing throws', p.ball.state === 'air'); ok('ball lands near the target', Math.hypot(p.ball.land.x - goal.x, p.ball.land.y - goal.y) < 60);
    fresh(); tap('Space'); p = g.play; run(45); noRush(); g.draw(1); s = scr(p.rec[1].x, p.rec[1].y); ptr('pointerdown', ...s); ptr('pointerup', ...s); run(3); ok('clicking a receiver leads him', p.ball.state === 'air' && p.ball.target && p.ball.target.tag === 2);
    fresh(); tap('Space'); p = g.play; run(20); noRush(); s = scr(p.qb.x + 200, 175); ptr('pointerdown', ...s); ptr('pointermove', s[0] + 30, s[1]); key('KeyD'); run(400, () => p.runner); ok('D crosses the line and makes him a runner', p.runner && p.crossed); ok('throwing is off past the line', !p.throwTo(1));
    ptr('pointerup', s[0] + 90, s[1]); run(2); ok('leftover aiming drag does not dive', !p.qb.dive); key('KeyD', true);
    run(5); let vy = p.qb.vy; tap('ArrowUp'); run(1); ok('up jukes', p.qb.juke > 0 && p.qb.vy < vy - 1.5); run(40); tap('Space'); run(1); ok('Space spins', p.qb.spin > 0); run(60); const vx = p.qb.vx; tap('KeyA'); run(1); ok('back stutters', p.qb.vx < vx * 0.6); run(50); const e0 = p.energy(p.qb); run(50); ok('running costs stamina', p.energy(p.qb) < e0);
    run(600, () => p.state === 'dead'); run(400, () => g.phase === 'pre' || g.phase === 'choice');
    fresh(); p = g.play; tap('Space'); run(20); noRush(); key('KeyD'); run(400, () => p.runner); key('KeyD', true); x = p.qb.x; tap('KeyX'); run(120, () => p.state === 'dead'); ok('X dives and ends the play', p.result && p.result.type === 'dive' && p.result.x > x + 20);
    run(400, () => g.phase === 'pre'); ok('next play is ready', g.phase === 'pre' && g.match.los > QS.F.EZ + 560); ok('clock runs after a tackle', g.match.running); tap('KeyT'); ok('T uses a timeout', g.match.timeouts === 2 && !g.match.running);
    fresh(); tap('KeyR'); p = g.play; run(60, () => p.carrier && p.carrier.role === 'HB'); ok('R hands off', p.carrier && p.carrier.role === 'HB');
    tap('Escape'); ok('Esc pauses', g.paused && g.ui.open); tap('Escape'); ok('Esc resumes', !g.paused && !g.ui.open);
    fresh(98); p = g.play; tap('Space'); run(20); noRush(); key('KeyD'); run(500, () => p.state === 'dead'); key('KeyD', true); ok('running it in scores 6', p.result.type === 'td' && g.match.score[0] === 6); run(1500, () => g.phase === 'choice'); ok('replay ends and the try is offered', g.phase === 'choice');
    document.querySelector('[data-act=patKick]').click(); run(14); while (Math.abs(g.k.aim) > 0.05) run(1); tap('Space'); run(14); while (g.k.power < 0.97) run(1); tap('Space'); run(200, () => g.phase !== 'kick'); ok('extra point counts', g.match.score[0] === 7);
    g.pull = () => true; fresh(); p = g.play; tap('Space'); run(50); noRush(); const t = { pointerType: 'touch', pointerId: 7 }, r = cv.getBoundingClientRect(); ptr('pointerdown', r.left + 60, r.top + r.height * 0.7, t); ptr('pointermove', r.left + 60, r.top + r.height * 0.7 - 50, t); y = p.qb.y; run(25); ok('touch stick moves the QB', p.qb.y < y - 5); ptr('pointerup', r.left + 60, r.top + r.height * 0.7, t);
    ptr('pointerdown', r.left + r.width * 0.7, r.top + r.height * 0.5, t); ptr('pointermove', r.left + r.width * 0.7 - 70, r.top + r.height * 0.5, t); run(3); ok('pull-back aims downfield', p.aiming && p.aiming.x > p.qb.x + 60); ptr('pointerup', r.left + r.width * 0.7 - 70, r.top + r.height * 0.5, t); run(3); ok('pull-back release throws', p.ball.state === 'air'); delete g.pull;
    const real = navigator.getGamepads, pad = { connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false })) }; navigator.getGamepads = () => [pad];
    fresh(); p = g.play; g.input.poll(); pad.buttons[0].pressed = true; g.input.poll(); ok('gamepad A snaps', g.phase === 'live'); pad.buttons[0].pressed = false; pad.axes[1] = -1; run(50, () => { g.input.poll(); return false; }); ok('gamepad stick moves', p.qb.vy < -0.3); pad.axes[1] = 0; pad.buttons[2].pressed = true; g.input.poll(); run(3); ok('gamepad X throws to 1', p.ball.state === 'air'); navigator.getGamepads = real; delete navigator.getGamepads; g.input.pad.on = false;
  } catch (e) { R.push('FAIL exception ' + e.stack); }
  delete g.tick; delete g.pull; if (keep) localStorage.setItem('qb-scramble-1', keep); g.input.release(); g.menu(); return R;
};
