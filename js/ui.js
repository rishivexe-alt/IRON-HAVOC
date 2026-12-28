// Menus and heads-up display. Screens are HTML strings built only from the game's own data.
(function (QS) {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const tc = (t) => `style="--t1:${t.jersey};--t2:${t.trim}"`;
  const mmss = (s) => { const c = Math.ceil(s - 1e-6); return Math.floor(c / 60) + ':' + String(c % 60).padStart(2, '0'); };

  class UI {
    constructor(onAct) {
      this.panel = $('panel'); this.cache = new Map(); this.shoutT = 0;
      $('stage').addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && !b.disabled) onAct(b.dataset.act, b.dataset.v, b); });
      this.panel.addEventListener('input', (e) => { if (e.target.dataset.set) onAct('set', e.target.dataset.set + ':' + e.target.value, e.target); });
      // Arrow keys move between buttons in any menu.
      addEventListener('keydown', (e) => {
        if (this.panel.hidden || !/^Arrow/.test(e.key) || e.target.type === 'range') return;
        const L = [...this.panel.querySelectorAll('button:not(:disabled),input')]; if (!L.length) return; e.preventDefault();
        this.focusStep(/Down|Right/.test(e.key) ? 1 : -1, L);
      });
    }
    focusStep(d, L) { L = L || [...this.panel.querySelectorAll('button:not(:disabled),input')]; if (!L.length) return; const i = L.indexOf(document.activeElement); L[(i < 0 ? 0 : i + d + L.length) % L.length].focus(); }
    set(id, v) { if (this.cache.get(id) !== v) { this.cache.set(id, v); $(id).textContent = v; } }
    show(html, o) {
      const keep = o && o.keep, act = document.activeElement, id = keep && act && act.dataset.act ? act.dataset.act + '|' + (act.dataset.v || '') : null, top = this.panel.scrollTop;
      this.panel.innerHTML = html; this.panel.hidden = false; this.panel.classList.toggle('dim', !(o && o.clear));
      let f = null; if (id) f = [...this.panel.querySelectorAll('[data-act]')].find((b) => b.dataset.act + '|' + (b.dataset.v || '') === id && !b.disabled);
      f = f || this.panel.querySelector('[data-first]') || this.panel.querySelector('button:not(:disabled)'); if (f) f.focus({ preventScroll: true });
      this.panel.scrollTop = keep ? top : 0;
    }
    hide() { this.panel.hidden = true; this.panel.innerHTML = ''; if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); }
    get open() { return !this.panel.hidden; }
    shout(text, sub, tone, ms) {
      const s = $('shout'), d = document.createElement('div'); d.className = tone || ''; d.textContent = text;
      if (sub) { const m = document.createElement('small'); m.textContent = sub; d.append(m); }
      s.replaceChildren(d); clearTimeout(this.st); this.st = setTimeout(() => { d.classList.add('out'); this.st = setTimeout(() => s.replaceChildren(), 220); }, ms || 1300);
    }
    quiet() { clearTimeout(this.st); $('shout').replaceChildren(); }
    award(name, text) { const a = $('award'); a.innerHTML = '<b></b><span></span>'; a.firstChild.textContent = name; a.lastChild.textContent = text; a.hidden = false; clearTimeout(this.at); this.at = setTimeout(() => { a.hidden = true; }, 3800); }

    teams(home, away) { for (const [id, t] of [['bugA', home], ['bugB', away]]) { const e = $(id); e.style.setProperty('--t1', t.jersey); e.style.setProperty('--t2', t.trim); e.querySelector('b').textContent = t.id; } }
    hud(m, stam) {
      const A = $('bugA'), B = $('bugB');
      if (this.cache.get('sc') !== m.score.join()) { this.cache.set('sc', m.score.join()); A.querySelector('strong').textContent = m.score[0]; B.querySelector('strong').textContent = m.score[1]; }
      if (this.cache.get('ps') !== m.poss) { this.cache.set('ps', m.poss); A.classList.toggle('poss', !m.poss); B.classList.toggle('poss', !!m.poss); }
      const pr = m.mode === 'practice'; this.set('bugQ', pr ? 'Practice' : m.qText()); this.set('bugT', pr ? '' : m.ot ? '' : mmss(m.clock));
      const low = !pr && !m.ot && m.clock < 20; if (this.cache.get('low') !== low) { this.cache.set('low', low); $('bugT').parentNode.classList.toggle('low', low); }
      this.set('bugD', m.conv ? '2-pt try' : m.poss ? 'Defense' : m.downText()); this.set('bugS', m.poss ? '' : m.conv ? '' : m.spotText());
      const to = pr ? '' : '<i></i>'.repeat(m.timeouts) + '<i class="used"></i>'.repeat(3 - Math.min(3, m.timeouts)); if (this.cache.get('to') !== to) { this.cache.set('to', to); $('bugO').innerHTML = to; }
      const s = stam.toFixed(2), h = (m.heat / 100).toFixed(2);
      if (this.cache.get('st') !== s) { this.cache.set('st', s); $('mStam').style.transform = `scaleX(${s})`; $('mStam').style.background = stam < 0.3 ? 'var(--red)' : ''; }
      if (this.cache.get('ht') !== h) { this.cache.set('ht', h); $('mHeat').style.transform = `scaleX(${h})`; $('heatL').classList.toggle('hot', m.heat >= 100); }
    }

    // ----- screens -----------------------------------------------------------------
    title(sv) {
      const s = sv.season, live = s && !QS.Season.done(s);
      this.show(`<section class="title"><h1 aria-label="Interception">Inter<br>ception</h1><p>Go deeper. Hold the pocket, make the throw, or cross the line and run for it.</p><nav>
        <button class="go" data-first data-act="season"><span>${live ? 'Continue season' : 'Season'}</span><small>${live ? `${QS.team(s.team).name}, week ${Math.min(s.week + 1, 8)}` : 'Eight weeks and playoffs'}</small></button>
        <button data-act="quick"><span>Quick game</span><small>Pick teams and weather</small></button>
        <button data-act="drill"><span>Two-minute drill</span><small>${sv.drill ? 'Best: level ' + sv.drill : 'Score before time runs out'}</small></button>
        <button data-act="practice"><span>Practice</span><small>${sv.taught ? 'No clock' : 'Start here if you are new'}</small></button>
        <div class="two"><button data-act="how">How to play</button><button data-act="settings">Settings</button></div></nav></section>`, { clear: true });
    }
    teamGrid(act, sel, off) { return `<div class="teams">${QS.TEAMS.map((t) => `<button ${tc(t)} data-act="${act}" data-v="${t.id}" aria-pressed="${t.id === sel}" ${t.id === off ? 'disabled' : ''}>${t.city}<b>${t.name}</b></button>`).join('')}</div>`; }
    seg(act, list, sel) { return `<div class="seg">${list.map(([v, n]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${String(v) === String(sel)}">${n}</button>`).join('')}</div>`; }
    quick(q, diff, keep) {
      this.show(`<section class="card wide"><h2>Quick game</h2><h3 style="margin-top:14px">Your team</h3>${this.teamGrid('qMe', q.me, q.opp)}<h3 style="margin-top:14px">Opponent</h3>${this.teamGrid('qOpp', q.opp, q.me)}
        <div class="field"><span>Conditions</span>${this.seg('qWx', Object.entries(QS.WEATHER).map(([k, w]) => [k, w.name]), q.wx)}</div><div class="field"><span>Difficulty</span>${this.seg('diff', Object.entries(QS.DIFFS).map(([k, d]) => [k, d.name]), diff)}</div>
        <div class="row"><button class="go" data-first data-act="qGo">Kick off</button><button data-act="home">Back</button></div></section>`, { keep });
    }
    pickTeam(sel) { this.show(`<section class="card wide"><h2>Choose your team</h2><p>Eight weeks, then the top four play off for the title. Win games to earn credits and build the roster your way.</p>${this.teamGrid('sTeam', sel)}<div class="row"><button data-act="home">Back</button></div></section>`); }
    hub(s, keep) {
      const me = QS.team(s.team), g = QS.Season.current(s), rank = QS.Season.rank(s), row = rank.find((r) => r.id === s.team), S = QS.Season;
      const label = s.stage === 'semi' ? 'Semifinal' : s.stage === 'final' ? 'Championship game' : `Week ${s.week + 1} of ${s.games.length}`;
      let top;
      if (S.done(s)) top = `<h2>${s.stage === 'champion' ? 'Champions!' : s.stage === 'missed' ? 'Season over' : 'Knocked out'}</h2><p>${s.stage === 'champion' ? `The ${me.name} win the title. That makes ${s.titles}.` : s.stage === 'missed' ? `The ${me.name} finished ${rank.indexOf(row) + 1}th. The top four go through.` : `The ${me.name} go out in the playoffs.`} Your upgrades carry into next season, and opponents get tougher.</p><div class="row"><button class="go" data-first data-act="nextYear">Start season ${s.year + 1}</button><button data-act="home">Main menu</button></div>`;
      else { const o = QS.team(g.opp); top = `<h2>${label}</h2><div class="vs"><div ${tc(me)}>${me.city}<b>${me.name}</b>${row.w}-${row.l}</div><h3>${g.home ? 'vs' : 'at'}</h3><div ${tc(o)}>${o.city}<b>${o.name}</b>Strength ${Math.round(S.oppRatings(s, g.opp).off)}</div></div><p>${QS.WEATHER[g.weather].name}, season ${s.year}</p><div class="row"><button class="go" data-first data-act="sGo">Play game</button><button data-act="home">Main menu</button><button data-act="abandon">New season</button></div>`; }
      const skills = QS.SKILLS.map(([k, n, d]) => { const v = s.off[k], c = S.cost(v); return `<div class="skill"><div>${n}<small>${d}</small></div><span class="pips" role="img" aria-label="${v} of 10">${'<i class="on"></i>'.repeat(v)}${'<i></i>'.repeat(10 - v)}</span><button data-act="buy" data-v="${k}" ${c > s.credits ? 'disabled' : ''} aria-label="Upgrade ${n}">${c === Infinity ? 'Max' : '+1 for ' + c}</button></div>`; }).join('');
      const table = rank.map((r, i) => `<tr class="${r.id === s.team ? 'me' : ''} ${i === 3 ? 'cut' : ''}"><td>${QS.team(r.id).name}</td><td>${r.w}</td><td>${r.l}</td><td>${r.pf - r.pa > 0 ? '+' : ''}${r.pf - r.pa}</td></tr>`).join('');
      this.show(`<section class="card wide">${top}<div class="hub"><div><h3>Upgrades: ${s.credits} credit${s.credits === 1 ? '' : 's'}</h3>${skills}</div><div><h3>Standings</h3><table><thead><tr><th>Team</th><th>W</th><th>L</th><th>Diff</th></tr></thead><tbody>${table}</tbody></table></div></div></section>`, { keep });
    }
    confirm(t, p, yes, act) { this.show(`<section class="card"><h2>${t}</h2><p>${p}</p><div class="row"><button data-act="${act}">${yes}</button><button class="go" data-first data-act="cancel">Cancel</button></div></section>`); }
    settings(s, keep) {
      const onoff = (k) => this.seg('tog', [[k + ':1', 'On'], [k + ':', 'Off']], k + ':' + (s[k] ? 1 : ''));
      const range = (k, n) => `<div class="field"><label for="r-${k}">${n}</label><input type="range" id="r-${k}" min="0" max="1" step="0.05" value="${s[k]}" data-set="${k}"></div>`;
      this.show(`<section class="card wide"><h2>Settings</h2><div class="field"><span>Difficulty</span>${this.seg('sdiff', Object.entries(QS.DIFFS).map(([k, d]) => [k, d.name]), s.diff)}</div><div class="field"><span>Quarter length</span>${this.seg('quarter', [[60, '1 min'], [120, '2 min'], [180, '3 min']], s.quarter)}</div>
        <div class="field"><span>Aiming</span>${this.seg('aim', [['auto', 'Automatic'], ['point', 'Point at target'], ['pull', 'Pull back and release']], s.aim)}</div>${range('sfx', 'Sound effects')}${range('music', 'Music')}
        <div class="field"><span>Screen shake</span>${onoff('shake')}</div><div class="field"><span>Flashes</span>${onoff('flash')}</div><div class="field"><span>Glow effects</span>${onoff('bloom')}</div><div class="field"><span>TV scanlines</span>${onoff('crt')}</div><div class="field"><span>Big-play replays</span>${onoff('replay')}</div>
        <div class="row"><button class="go" data-first data-act="back">Done</button></div></section>`, { keep });
    }
    how() {
      const dl = (a) => `<dl>${a.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
      this.show(`<section class="card wide"><h2>How to play</h2><p>Behind the blue line your quarterback can move and throw. Step across it and he becomes a runner: no more passing, and every yard is yours to earn. Reach the yellow line for a new set of downs.</p><div class="keys">
        <div><h3>Before the snap</h3>${dl([['Q / E', 'Change the play'], ['Space', 'Snap'], ['R', 'Snap and hand off'], ['T', 'Timeout, stops a running clock']])}</div>
        <div><h3>In the pocket</h3>${dl([['WASD / arrows', 'Move'], ['Hold the mouse', 'Aim, then release to throw'], ['1 to 5, or click a badge', 'Lead that receiver'], ['Shift', 'Throw a bullet: faster, harder to catch up close'], ['Space', 'Spin away from a rusher']])}</div>
        <div><h3>Running</h3>${dl([['Up / down', 'Tap to juke, hold to bend the run'], ['Forward', 'Hold for a 10% burst'], ['Back', 'Stutter step to freeze tacklers'], ['Space', 'Spin'], ['X, or double-tap forward', 'Dive']])}</div>
        <div><h3>Touch and gamepad</h3>${dl([['Left thumb', 'Move'], ['Right thumb', 'Tap a badge, or pull back and release'], ['Swipe / tap', 'Juke, dive or spin as a runner'], ['Gamepad', 'Sticks move and aim, A snaps or spins, RT throws, X Y LT B R3 are receivers 1 to 5']])}</div></div>
        <p style="margin-top:18px">Running drains stamina with distance, so pick your moments. Big plays fill momentum. When it is full, the next snap is on fire: faster runs, tighter throws and stronger hands.</p><div class="row"><button class="go" data-first data-act="back">Got it</button></div></section>`);
    }
    pause(q) { this.show(`<section class="card"><h2>Paused</h2><div class="row even"><button class="go" data-first data-act="resume">Resume</button><button data-act="settings">Settings</button><button data-act="how">How to play</button><button data-act="quit">Quit to menu</button></div>${q ? '<p style="margin:16px 0 0">Quitting abandons this game. You can replay it from the season screen.</p>' : ''}</section>`); }
    fourth(m) {
      const d = m.fgDist, far = d > 64, no = m.mode === 'drill' || m.ot;
      this.show(`<section class="card"><h2>4th & ${m.goalToGo ? 'goal' : m.toGo}</h2><p>${m.spotText()}. What's the call?</p><div class="row even"><button class="pick ${m.toGo <= 2 ? 'go' : ''}" ${m.toGo <= 2 || far && no ? 'data-first' : ''} data-act="goFor"><b>Go for it</b><span>Need ${m.toGo} yard${m.toGo > 1 ? 's' : ''}</span></button><button class="pick" ${!far && m.toGo > 2 && d < 52 ? 'data-first' : ''} data-act="kickFG" ${far ? 'disabled' : ''}><b>Field goal</b><span>${far ? 'Out of range' : d + ' yards'}</span></button>${no ? '' : `<button class="pick" ${m.toGo > 2 && d >= 52 ? 'data-first' : ''} data-act="punt"><b>Punt</b><span>Pin them deep</span></button>`}</div></section>`);
    }
    pat(m) { this.show(`<section class="card"><h2>Touchdown!</h2><p>${m.score[0]} to ${m.score[1]}. One or two?</p><div class="row even"><button class="pick" data-first data-act="patKick"><b>Kick</b><span>1 point</span></button><button class="pick" data-act="patTwo"><b>Go for two</b><span>One play from the 2</span></button></div></section>`); }
    defense(m, last) {
      const c = [['balanced', 'Balanced', 'No big risks'], ['blitz', 'Blitz', 'More sacks, more big plays allowed'], ['hawk', 'Ball hawk', 'Hunt turnovers, give up some depth']];
      this.show(`<section class="card"><h2>Their ball</h2><p>${m.ot ? 'Overtime, from your 25.' : `They start at their own ${Math.round(Math.min(m.cpuYard || 25, 99))}.`} Set the defense.</p><div class="row even">${c.map(([k, n, d]) => `<button class="pick" ${k === last ? 'data-first' : ''} data-act="def" data-v="${k}"><b>${n}</b><span>${d}</span></button>`).join('')}</div></section>`);
    }
    drive(opp) { this.show(`<section class="card"><h2>${opp.name} drive</h2><div class="strip"><u id="dU"></u><i id="dI"></i></div><ul class="feed" id="dF"></ul><div class="row"><button class="go" data-first data-act="skip">Skip ahead</button></div></section>`); }
    driveStep(d, i) { const e = d.events[i], s = 100 - d.start, y = 100 - e.yard; $('dI').style.left = y + '%'; $('dU').style.left = Math.min(s, y) + '%'; $('dU').style.width = Math.abs(s - y) + '%'; const li = document.createElement('li'); li.className = e.tone || ''; li.append(e.text); const sp = document.createElement('span'); const yd = Math.round(e.yard); sp.textContent = yd >= 100 ? '' : yd === 50 ? 'Midfield' : yd < 50 ? `Their ${yd}` : `Your ${100 - yd}`; li.append(sp); $('dF').append(li); }
    driveEnd() { const b = this.panel.querySelector('[data-act=skip]'); if (b) b.textContent = 'Take the field'; }
    final(m, me, op, extra) {
      const s = m.stats, won = m.score[0] > m.score[1];
      this.show(`<section class="card wide"><h2>${won ? 'You win!' : 'Final'}</h2><div class="vs"><div ${tc(me)}><b>${me.name}</b><strong>${m.score[0]}</strong></div><h3>${m.ot ? 'OT' : 'to'}</h3><div ${tc(op)}><b>${op.name}</b><strong>${m.score[1]}</strong></div></div>
        <div class="stats"><div><b>${s.cmp}/${s.att}</b>Passing</div><div><b>${s.py}</b>Passing yards</div><div><b>${s.ptd}-${s.int}</b>Pass TD-INT</div><div><b>${s.ry}</b>Rushing yards</div><div><b>${s.qbr}</b>By the QB</div><div><b>${s.broken}</b>Broken tackles</div><div><b>${s.long}</b>Longest play</div><div><b>${s.first}</b>First downs</div></div>
        ${extra || ''}<div class="row"><button class="go" data-first data-act="after">${m.mode === 'drill' && won ? 'Next level' : 'Continue'}</button>${m.mode === 'drill' || m.mode === 'match' && !m.season ? `<button data-act="again">${m.mode === 'drill' ? 'Restart level' : 'Rematch'}</button>` : ''}${m.mode === 'drill' ? '<button data-act="home">Main menu</button>' : ''}</div></section>`);
    }
  }
  QS.UI = UI; QS.$ = $;
})(globalThis.QS);
