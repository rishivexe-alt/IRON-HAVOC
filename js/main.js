// Game flow: menus, the live play, kicks, the CPU's drives, replays and the frame loop.
(function (QS) {
  'use strict';
  const { F, clamp, lerp, $ } = QS, { H, TOP, KY } = QS.VIEW, DT = 1 / 60;

  const AWARDS = {
    td: ['Paydirt', 'Score a touchdown'], legs: ['Escape artist', 'Run for 50 yards with the QB in one game'], bomb: ['Hail Mary', 'Throw a touchdown of 40 yards or more'],
    truck: ['Untouchable', 'Break three tackles on one play'], clean: ['Clean sheet', 'Win without allowing a point'], sharp: ['Surgeon', 'Win with 8+ passes and 80% complete'], clutch: ['Ice in the veins', 'Clear level 5 of the two-minute drill'], title: ['Champions', 'Win the title'],
  };

  // ----- saved data --------------------------------------------------------------------
  const KEY = 'qb-scramble-1'; // the game's first name; kept so saved seasons survive the rename
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; QS.calm = calm;
  const save = { settings: { diff: 'pro', quarter: 120, aim: 'auto', sfx: 0.8, music: 0.45, shake: !calm, flash: !calm, bloom: true, crt: false, replay: true }, season: null, drill: 0, awards: {}, taught: false, quick: { me: 'HAR', opp: 'RED', wx: 'night' } };
  try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); if (d) { Object.assign(save.settings, d.settings); for (const k of ['season', 'drill', 'awards', 'taught', 'quick']) if (d[k] != null) save[k] = d[k]; } } catch (e) { console.warn('[interception] saved data unreadable, starting fresh', e); }
  if (save.season && (save.season.v !== 1 || !save.season.off || !save.season.table)) save.season = null;
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* private mode: play on without saving */ } };
  const set = save.settings;

  class Game {
    constructor() {
      this.fx = new QS.FX(); this.snd = new QS.Sound(set); this.rd = new QS.Renderer($('view'), set);
      this.ui = new QS.UI((a, v, b) => this.act(a, v, b)); this.phase = 'menu'; this.paused = false; this.ts = 1; this.slowT = 0; this.acc = 0; this.last = 0; this.time = 0;
      this.playIx = 0; this.defCall = 'balanced'; this.back = null; this.trail = [];
      this.input = new QS.Input($('stage'), $('stick'), {
        active: () => !this.paused && !this.ui.open && ['pre', 'live', 'post', 'replay', 'kick'].includes(this.phase),
        action: (n, v) => this.action(n, v), aimStart: (x, y, t) => this.aimStart(x, y, t), aimMove: (x, y, dx, dy) => { if (this.drag) Object.assign(this.drag, { x, y, dx, dy }); }, aimEnd: (x, y, dx, dy, ms) => this.aimEnd(x, y, dx, dy, ms), aimCancel: () => { this.drag = null; if (this.play) this.play.aiming = null; },
        padAim: (x, y) => { if (this.phase === 'live' && this.play.passing) { const q = this.play.qb, m = this.play.maxRange() * 0.85; this.play.aiming = { x: q.x + x * m, y: q.y + y * m, bullet: this.input.shift }; this.padding = true; } },
        padThrow: () => { const p = this.play; if (this.phase === 'live' && p.aiming) p.throwAt(p.aiming.x, p.aiming.y, p.aiming.bullet); this.padding = false; },
      });
      for (const t of ['pointerdown', 'keydown']) addEventListener(t, () => this.snd.start(), { capture: true });
      new ResizeObserver(() => this.rd.resize()).observe($('view'));
      this.menu();
      requestAnimationFrame((t) => this.frame(t));
    }

    // ----- menu backdrop ----------------------------------------------------------------
    menu() {
      this.phase = 'menu'; this.paused = false; this.match = null; $('hud').hidden = true; this.ui.quiet(); this.ts = 1;
      const r = QS.makeRng(Date.now() & 0xffff), a = r.pick(QS.TEAMS), b = r.pick(QS.TEAMS.filter((t) => t !== a));
      this.dress(a, b, r.pick(['night', 'dusk', 'night', 'snow', 'rain', 'day'])); this.demoRng = r; this.demo(); this.ui.title(save);
    }
    demo() {
      const r = this.demoRng, los = F.EZ + r.int(20, 65) * F.YD; this.fx.clear();
      this.play = new QS.Play({ los, first: los + 200, play: r.pick(QS.PLAYS), off: QS.baseRatings(), def: { def: 4 }, diff: 'rookie', weather: this.st.weather, rng: r, auto: true }); this.demoT = 0;
    }
    dress(home, away, wx) {
      this.home = home; this.away = away; this.st = new QS.Stadium(home, wx, 11); this.fx.clear();
      this.kits = [QS.kitFor(home), QS.kitFor(away, QS.colorGap(home.jersey, away.jersey) < 120)]; this.kits.forEach(QS.warmKit);
      this.ui.teams(home, away);
    }

    // ----- starting games ---------------------------------------------------------------
    begin(o) {
      const rng = QS.makeRng((Math.random() * 1e9) | 0); this.rng = rng; this.opts = o; const me = QS.team(o.me), op = QS.team(o.opp);
      this.dress(me, op, o.wx); this.off = o.off || QS.baseRatings();
      const opp = o.ratings || { off: op.str, def: clamp(op.str * 0.8 + 0.6, 1, 11) };
      this.match = new QS.Match({ off: this.off, opp, diff: o.diff || set.diff, weather: o.wx, quarter: set.quarter, rng, mode: o.mode, level: o.level }); this.match.season = !!o.season;
      this.wind = rng.range(-1, 1) * QS.WEATHER[o.wx].wind; this.ui.hide(); $('hud').hidden = false; this.paused = false; this.lesson = o.mode === 'practice' ? 0 : -1; this.coach('');
      this.rd.cam = this.match.los - this.rd.W * 0.36; this.playIx = 0;
      const m = this.match;
      if (o.mode === 'drill') this.ui.shout(`Level ${o.level}`, `Down ${m.score[1] - m.score[0]} with ${Math.round(m.clock)} seconds left. Win it.`, 'good', 2600);
      else if (o.mode === 'practice') this.ui.shout('Practice', 'No clock and no pressure', '', 1500);
      else this.ui.shout(m.poss ? `${op.name} ball first` : 'You receive', QS.WEATHER[o.wx].name, '', 1700);
      if (m.poss) { this.phase = 'wait'; this.waitT = 100; this.after = () => this.go('cpu'); this.deadField(); } else this.go('play');
    }
    deadField() { this.play = this.makePlay(QS.PLAYS[0]); }
    makePlay(play, los, first) {
      const m = this.match, p = new QS.Play({ los: los || m.los, first: first || m.first, cy: m.y, play, off: this.off, def: { def: m.cfg.opp.def }, diff: m.cfg.diff, weather: this.st.weather, rng: this.rng, hot: m.heat >= 100 });
      p.setEnergy(p.qb, m.energy); return p;
    }

    go(step) {
      const m = this.match; this.ts = 1; this.drag = null; this.trail.length = 0; this.rec = [];
      if (m.half) { m.half = false; this.ui.shout('Second half', `${m.score[0]} to ${m.score[1]}`, '', 1500); } else if (m.quarterBreak) { m.quarterBreak = false; this.ui.shout(`Quarter ${m.q}`, '', '', 1100); } else if (m.ot && !this.otSaid) { this.ui.shout('Overtime', 'Each team gets the ball at the 25', 'good', 1900); }
      this.otSaid = m.ot;
      if (step === 'play' || step === 'fourth') {
        m.conv = false; this.phase = 'pre'; this.play = this.makePlay(QS.PLAYS[this.playIx]); this.preUI();
        if (step === 'fourth' && m.mode !== 'practice') { this.phase = 'choice'; $('pre').hidden = true; this.ui.fourth(m); }
      } else if (step === 'pat') {
        if (m.mode === 'practice') return this.go(m.pat('kick', true));
        this.phase = 'choice'; $('pre').hidden = true; this.ui.pat(m);
      } else if (step === 'cpu') { this.phase = 'choice'; $('pre').hidden = true; this.deadField(); this.ui.defense(m, this.defCall); } else this.finish();
    }
    preUI() {
      const m = this.match, p = QS.PLAYS[this.playIx]; $('pre').hidden = false; this.ui.set('playName', p.name); this.ui.set('playNote', p.note); $('handB').disabled = p.type !== 'pass'; $('timeB').hidden = m.mode === 'practice'; $('timeB').disabled = !(m.running && m.timeouts); if (m.heat >= 100) this.ui.set('playNote', 'On fire this snap');
      if (this.lesson >= 0) this.teach();
    }
    snap(hand) {
      if (this.phase !== 'pre' || !this.play.snap(hand)) return;
      this.phase = 'live'; $('pre').hidden = true; this.ui.quiet(); if (this.match.heat >= 100) { this.match.heat = 0; this.ui.shout('On fire', '', 'good', 700); }
      if (document.activeElement) document.activeElement.blur(); this.rec = []; this.teach();
    }

    // ----- practice coaching ----------------------------------------------------------------
    coach(t) { const c = $('coach'); c.hidden = !t; if (c.textContent !== t) c.textContent = t; }
    teach() {
      if (this.lesson < 0) return; const L = this.lesson, touch = this.input.touch, live = this.phase === 'live';
      this.coach(L === 0 ? (live ? (touch ? 'Slide your left thumb to move the quarterback.' : 'Use WASD or the arrows to move around behind the blue line.') : touch ? 'Tap Snap to start the play.' : 'Press Space to snap the ball.')
        : L === 1 ? (touch ? 'Tap a numbered badge to throw to that receiver. Green means open.' : 'Press 1 to 5 to throw to that badge, or hold the mouse to aim and release. Green means open.')
        : L === 2 ? 'Now run it: snap, then steer forward across the blue line.' : L === 3 ? (touch ? 'As a runner, swipe up or down to juke and tap to spin.' : 'As a runner, tap up or down to juke, and press Space to spin.') : 'That is everything. Keep throwing, or press Esc and quit to start a game.');
    }
    learn(n) { if (this.lesson === n) { this.lesson++; this.snd.play('first'); this.teach(); if (this.lesson === 4) { save.taught = true; persist(); } } }

    // ----- input ---------------------------------------------------------------------------
    action(n, v) {
      const p = this.play;
      if (n === 'blur') { if (this.match && !this.paused && ['pre', 'live', 'kick'].includes(this.phase) && !this.ui.open) this.pause(); return; }
      if (n === 'pause') { if (this.back) return this.act('back'); if (this.paused) return this.resume(); if (this.match && !this.ui.open) this.pause(); return; }
      if (n === 'mute') { set.sfx = set.sfx ? 0 : 0.8; set.music = set.sfx ? 0.45 : 0; this.snd.volumes(); persist(); this.ui.shout(set.sfx ? 'Sound on' : 'Muted', '', '', 600); return; }
      if (n === 'full') { const d = document; try { const r = d.fullscreenElement ? d.exitFullscreen() : $('stage').requestFullscreen(); if (r && r.catch) r.catch(() => {}); } catch (e) { /* not allowed in this frame */ } return; }
      if (n === 'ui') { if (v === 0 && document.activeElement && document.activeElement.click) document.activeElement.click(); else if (v >= 12) this.ui.focusStep(v === 13 || v === 15 ? 1 : -1); return; }
      if (this.phase === 'replay') { if (this.repT > 8) this.endReplay(); return; }
      if (this.phase === 'post') { if (n === 'go' && this.postT > 24) this.postT = 999; return; }
      if (this.phase === 'kick') { if (n === 'go') this.kickPress(); return; }
      if (this.phase === 'pre') { if (n === 'go') this.snap(); else if (n === 'audible') this.audible(v); else if (n === 'handoff') { if (p.play.type === 'pass') this.snap(true); } else if (n === 'timeout') this.act('time'); return; }
      if (this.phase !== 'live') return;
      const I = p.input, run = p.runner && p.carrier && p.carrier.team === 0;
      if (n === 'go') I.spin = true; else if (n === 'pass') p.throwTo(v, this.input.shift);
      else if (run && n === 'dive') I.dive = true; else if (run && n === 'tap') { if (v === 'left') I.stutter = true; else I.juke = v === 'up' ? -1 : 1; }
    }
    audible(d) { const n = QS.PLAYS.length; this.playIx = (this.playIx + d + n) % n; this.play.setPlay(QS.PLAYS[this.playIx]); this.snd.play('move'); this.preUI(); }
    pull(touch) { return set.aim === 'pull' || (set.aim === 'auto' && touch); }
    nearRec(cx, cy, r) { const w = this.rd.toWorld(cx, cy), sy = w.y * KY; let b = null, bd = r; for (const p of this.play.rec) { const d = Math.min(Math.hypot(p.x - w.x, p.y * KY - 18 - sy), Math.hypot(p.x - w.x, p.y * KY - 41 - sy)); if (d < bd) { bd = d; b = p; } } return b; }
    aimStart(x, y, touch) {
      if (this.paused || this.ui.open) return;
      if (this.phase === 'replay' || this.phase === 'post' || this.phase === 'kick') return this.action('go');
      if (this.phase === 'pre') { const p = this.nearRec(x, y, 16); if (p && p.role === 'HB' && this.play.play.type === 'pass') this.snap(true); return; }
      if (this.phase === 'live') this.drag = { x, y, dx: 0, dy: 0, touch, t: this.time, pass: this.play.passing };
    }
    dragAim() {
      const d = this.drag, p = this.play; if (!d || !d.pass || !p.passing) return;
      if (Math.hypot(d.dx, d.dy) < 9 && this.time - d.t < 0.2) return;
      if (this.pull(d.touch)) { const k = this.rd.W / this.rd.cv.clientWidth * 3.2; if (Math.hypot(d.dx, d.dy) < 12) { p.aiming = null; return; } p.aiming = { x: p.qb.x - d.dx * k, y: p.qb.y - d.dy * k / KY, bullet: this.input.shift }; } else { const w = this.rd.toWorld(d.x, d.y); p.aiming = { x: w.x, y: w.y, bullet: this.input.shift }; }
    }
    aimEnd(x, y, dx, dy, ms) {
      const d = this.drag, p = this.play; this.drag = null; if (!d || this.phase !== 'live' || this.paused) return; const len = Math.hypot(dx, dy);
      if (p.passing) {
        if (!d.pass) return; const tap = ms < 220 && len < 12, r = tap ? this.nearRec(x, y, d.touch ? 34 : 24) : null;
        if (r) p.throwTo(r.tag, this.input.shift); else if (p.aiming) p.throwAt(p.aiming.x, p.aiming.y, p.aiming.bullet); else if (tap && !this.pull(d.touch)) { const w = this.rd.toWorld(x, y); p.throwAt(w.x, w.y, this.input.shift); }
        p.aiming = null; return;
      }
      p.aiming = null;
      // A drag that began as an aim is ignored once the QB has crossed the line (as in the original mod).
      if (d.pass || !p.runner || !p.carrier || p.carrier.team) return;
      if (len < 18) p.input.spin = true; else if (Math.abs(dy) > Math.abs(dx)) p.input.juke = dy < 0 ? -1 : 1; else if (dx > 0) p.input.dive = true; else p.input.stutter = true;
    }

    // ----- buttons ---------------------------------------------------------------------------
    act(a, v) {
      const m = this.match, s = save.season; this.snd.play('click');
      switch (a) {
        case 'home': this.back = null; if (this.phase !== 'menu') this.menu(); else this.ui.title(save); break;
        case 'season': if (s) this.ui.hub(s); else this.ui.pickTeam(); break;
        case 'sTeam': save.season = QS.Season.create(v, QS.makeRng(Date.now() | 0)); persist(); this.ui.hub(save.season); break;
        case 'abandon': this.ui.confirm('Start over?', 'This ends the current season and resets your upgrades.', 'Start over', 'reset'); break;
        case 'reset': save.season = null; persist(); this.ui.pickTeam(); break;
        case 'cancel': this.ui.hub(s); break;
        case 'nextYear': save.season = QS.Season.create(s.team, QS.makeRng(Date.now() | 0), s); persist(); this.ui.hub(save.season); break;
        case 'buy': { const c = QS.Season.cost(s.off[v]); if (c <= s.credits) { s.credits -= c; s.off[v]++; this.snd.play('award'); persist(); } this.ui.hub(s, true); break; }
        case 'sGo': { const g = QS.Season.current(s); this.begin({ me: s.team, opp: g.opp, wx: g.weather, off: s.off, ratings: QS.Season.oppRatings(s, g.opp), season: true, mode: 'match' }); break; }
        case 'quick': this.ui.quick(save.quick, set.diff); break;
        case 'qMe': case 'qOpp': case 'qWx': save.quick[{ qMe: 'me', qOpp: 'opp', qWx: 'wx' }[a]] = v; persist(); this.ui.quick(save.quick, set.diff, true); break;
        case 'diff': set.diff = v; persist(); this.ui.quick(save.quick, set.diff, true); break;
        case 'qGo': this.begin({ me: save.quick.me, opp: save.quick.opp, wx: save.quick.wx, mode: 'match' }); break;
        case 'drill': this.drill(1); break;
        case 'practice': this.begin({ me: s ? s.team : save.quick.me, opp: 'COP', wx: 'day', mode: 'practice', diff: 'rookie' }); break;
        case 'how': case 'settings': this.back = this.paused ? 'pause' : 'title'; if (a === 'how') this.ui.how(); else this.ui.settings(set); break;
        case 'back': { const b = this.back; this.back = null; if (b === 'pause') this.ui.pause(m && m.season); else this.ui.title(save); break; }
        case 'sdiff': set.diff = v; persist(); this.ui.settings(set, true); break;
        case 'quarter': set.quarter = +v; persist(); this.ui.settings(set, true); break;
        case 'aim': set.aim = v; persist(); this.ui.settings(set, true); break;
        case 'tog': { const [k, on] = v.split(':'); set[k] = !!on; persist(); this.ui.settings(set, true); break; }
        case 'set': { const [k, x] = v.split(':'); set[k] = +x; this.snd.volumes(); persist(); break; }
        case 'pause': if (m && !this.paused && !this.ui.open) this.pause(); break;
        case 'resume': this.resume(); break;
        case 'quit': { const ss = m && m.season; this.menu(); if (ss) this.ui.hub(save.season); break; }
        case 'prev': this.audible(-1); break; case 'next': this.audible(1); break; case 'snap': this.snap(); break; case 'hand': this.action('handoff'); break;
        case 'time': if (this.phase === 'pre' && m.timeout()) { this.ui.shout('Timeout', `${m.timeouts} left`, '', 900); this.snd.play('whistle'); this.preUI(); } break;
        case 'goFor': this.ui.hide(); this.phase = 'pre'; this.preUI(); break;
        case 'kickFG': this.ui.hide(); this.startKick('fg', m.fgDist); break;
        case 'punt': { this.ui.hide(); const step = m.punt(); this.snd.play('kick'); this.ui.shout('Punt', m.log[m.log.length - 1].replace('Punt, ', ''), '', 1100); this.hold(70, () => this.go(step)); break; }
        case 'patKick': this.ui.hide(); this.startKick('pat', 33); break;
        case 'patTwo': this.ui.hide(); m.conv = true; m.los = F.GOAL - 40; m.first = F.GOAL; m.running = false; this.phase = 'pre'; this.play = this.makePlay(QS.PLAYS[this.playIx]); this.preUI(); break;
        case 'def': this.defCall = v; this.startDrive(v); break;
        case 'skip': this.driveSkip(); break;
        case 'after': this.afterGame(); break;
        case 'again': this.begin(this.opts); break;
      }
    }
    drill(level) { const me = save.season ? save.season.team : save.quick.me, opp = QS.TEAMS.filter((t) => t.id !== me).sort((a, b) => a.str - b.str)[Math.min(10, level + 1)]; this.begin({ me, opp: opp.id, wx: ['dusk', 'night', 'rain', 'day', 'snow'][(level - 1) % 5], mode: 'drill', level, off: Object.assign(QS.baseRatings(), { arm: 6, speed: 6 }), ratings: { off: 5, def: 3 + level * 0.8 } }); }
    pause() { this.paused = true; this.input.release(); this.snd.quiet(true); this.ui.pause(this.match.season); }
    resume() { this.paused = false; this.back = null; this.ui.hide(); this.snd.quiet(false); this.last = 0; }
    hold(ticks, fn) { this.phase = 'wait'; this.waitT = ticks; this.after = fn; }

    // ----- the opponent's possession -----------------------------------------------------------
    startDrive(call) { const m = this.match; this.phase = 'cpu'; m.poss = 1; this.clockBefore = m.clock; this.scoreBefore = m.score.slice(); this.drv = m.cpuDrive(call); this.drvI = 0; this.drvT = 20; this.ui.drive(this.away); }
    driveTick() { if (this.drvI >= this.drv.events.length || --this.drvT > 0) return; this.driveShow(); this.drvT = 34; }
    driveShow() { const d = this.drv, e = d.events[this.drvI]; this.ui.driveStep(d, this.drvI++); this.snd.play(e.tone === 'good' ? 'first' : e.tone === 'bad' ? 'bad' : 'move'); if (e.tone === 'good') this.st.want = 0.7; if (this.drvI >= d.events.length) this.ui.driveEnd(d); }
    driveSkip() { const d = this.drv; if (this.drvI < d.events.length) { while (this.drvI < d.events.length) this.ui.driveStep(d, this.drvI++); this.ui.driveEnd(d); return; } this.ui.hide(); const t = { td: ['Touchdown', 'bad'], fg: d.points ? ['Field goal', 'bad'] : ['No good', 'good'], punt: ['They punt', ''], turnover: ['Turnover!', 'good'], downs: ['Stopped!', 'good'], clock: ['Time expires', ''] }[d.type]; this.ui.shout(t[0], `${this.match.score[0]} to ${this.match.score[1]}`, t[1], 1000); this.hold(50, () => this.go(d.next)); }

    // ----- kicks ----------------------------------------------------------------------------------
    startKick(kind, dist) { this.phase = 'kick'; $('pre').hidden = true; const kr = this.off.kick; this.k = { kind, dist, phase: 'aim', t: 0, aim: 0, power: 0, wind: this.wind, kit: this.kits[0], need: (dist / (34 + kr * 2.4) - 0.55) / 0.55, p: 0, h: 0, lat: 0 }; const w = Math.abs(this.wind); this.coach(`${dist} yards. ${w < 0.5 ? 'No wind.' : `Wind pushes ${this.wind > 0 ? 'right' : 'left'}, ${w > 2.4 ? 'strong' : w > 1.2 ? 'moderate' : 'light'}.`} ${this.input.touch ? 'Tap' : 'Press Space'} to set direction, again for power.`); }
    kickPress() {
      const k = this.k; if (k.t < 12) return;
      if (k.phase === 'aim') { k.phase = 'power'; k.t = 0; this.snd.play('click'); } else if (k.phase === 'power') {
        const r = QS.kickResult(k.dist, k.aim, k.power, k.wind, this.off.kick); k.res = r; k.lat = r.lateral / 0.893; k.rr = r.range / k.dist; k.phase = 'fly'; k.t = 0; this.snd.play('kick'); this.fx.shake = 3; this.coach('');
      }
    }
    kickTick() {
      const k = this.k; k.t++; const sp = { rookie: 0.7, pro: 1, legend: 1.35 }[this.match.cfg.diff] || 1;
      if (k.phase === 'aim') k.aim = Math.sin(k.t * 0.042 * sp); else if (k.phase === 'power') k.power = 0.5 - 0.5 * Math.cos(k.t * 0.05 * sp);
      else if (k.phase === 'fly') {
        k.p = Math.min(1, k.t / 95); k.h = k.rr >= 1 ? 14 * Math.sin(Math.PI * k.p * 0.78) : 11 * Math.sin(Math.PI * Math.min(1, k.p / (k.rr * 0.88)));
        if (k.t === 86) { const g = k.res.good; this.ui.shout(g ? 'It’s good!' : k.res.short ? 'Short' : 'Wide ' + (k.res.lateral > 0 ? 'right' : 'left'), '', g ? 'good' : 'bad', 1200); this.snd.play(g ? 'first' : 'bad'); this.st.want = g ? 1 : 0.1; }
        if (k.t > 150) { const m = this.match, g = k.res.good; this.go(k.kind === 'fg' ? m.fieldGoal(g) : m.pat('kick', g)); }
      }
    }

    // ----- one tick ---------------------------------------------------------------------------------
    tick() {
      this.time += DT; const p = this.play, m = this.match, st = this.st; st.step(DT); this.fx.step(st.weather, this.rd.W, this.wind || 1);
      if (st.want > 0.25) st.want -= 0.004;
      switch (this.phase) {
        case 'menu': if (p.state === 'pre' && ++this.demoT > 80) p.snap(); p.step(); this.events(p, true); if (p.state === 'dead' && p.deadT > 130) this.demo(); break;
        case 'pre': p.step(); m.tick(DT, false); if (m.clock <= 0 && m.mode !== 'practice' && !m.ot && !m.conv) { this.snd.play('whistle'); this.go(m.next(m.down === 4 ? 'fourth' : 'play')); return; } break;
        case 'live': this.liveTick(p, m); break;
        case 'post': p.step(); this.record(p); this.events(p); if (++this.postT > this.postLen) this.postDone(); break;
        case 'replay': this.repT++; this.repI += 0.5; if (this.repI >= this.rec.length - 1) this.endReplay(); break;
        case 'wait': if (--this.waitT <= 0) { const f = this.after; this.after = null; f(); } break;
        case 'cpu': this.driveTick(); break;
        case 'kick': this.kickTick(); break;
      }
      this.camera();
    }
    liveTick(p, m) {
      const [x, y] = this.input.vector(); p.input.mx = x; p.input.my = y; if (!this.padding) this.dragAim(); else if (!p.passing) this.padding = false;
      if (this.lesson === 0 && (x || y) && p.passing && p.t > 40) this.learn(0);
      if (this.lesson === 1) p.cfg.patient = true;
      p.step(); if (!m.conv) m.tick(DT, true); this.record(p); this.events(p);
      const b = p.ball; if (b.state === 'air') { this.trail.push({ x: b.x, y: b.y, z: b.z }); if (this.trail.length > 14) this.trail.shift(); } else if (this.trail.length) this.trail.shift();
      const c = p.carrier; if (c) { const s = Math.hypot(c.vx, c.vy); if (s > 1.2 && p.t % 9 === 0) { this.snd.play('step'); this.fx.turf(c.x - 4, c.y, 2, this.st.weather); } this.st.want = Math.max(this.st.want || 0, p.runner && !c.team ? clamp((c.x - p.L) / 500, 0.25, 0.95) : 0.25); if (p.runner && !c.team && p.state === 'live' && c.x > p.first && !p.saidFirst && !m.conv && m.mode !== 'practice') { p.saidFirst = true; this.snd.play('first'); } }
      for (const q of p.players) if ((q.anim === 'run') && (p.t + q.id) % 11 === 0 && Math.hypot(q.vx, q.vy) > 0.9) this.st.scuff(q.x, q.y);
    }

    // ----- turning simulation events into sound and spectacle -----------------------------------------
    events(p, demo) {
      const fx = this.fx, S = demo ? { play() {} } : this.snd, wx = this.st.weather, m = this.match;
      for (const e of p.events) switch (e.type) {
        case 'snap': S.play('snap'); break;
        case 'throw': S.play('throw'); fx.ring(e.x, p.qb.y, '#fffae6', 14); this.learn(1); break;
        case 'cross': if (!demo) { fx.ring(e.x, e.y, '#6fb4ff', 30); S.play('juke'); } if (this.lesson === 2) this.learn(2); break;
        case 'juke': S.play('juke'); fx.turf(e.x, e.y, 12, wx); this.st.scuff(e.x, e.y, true); this.learn(3); break;
        case 'spin': S.play('spin'); fx.turf(e.x, e.y, 14, wx); fx.ring(e.x, e.y, '#fffae6', 18); if (p.runner) this.learn(3); break;
        case 'stutter': S.play('juke'); fx.turf(e.x, e.y, 9, wx); break;
        case 'dive': S.play('spin'); break;
        case 'ground': S.play('hit', 0.4); fx.turf(e.x, e.y, 20, wx); this.st.scuff(e.x, e.y, true); break;
        case 'engage': S.play('bump', p.t < 40 ? 1 : 0.5); if (p.t < 60) fx.turf(e.x, e.y, 3, wx); break;
        case 'broken': S.play('broken'); fx.turf(e.x, e.y, 16, wx); fx.ring(e.x, e.y, '#ffd23f', 26); fx.punch = 0.03; if (e.user && !demo) { this.ui.shout(p.broken >= 3 ? 'Untouchable!' : p.broken === 2 ? 'Again!' : 'Broken tackle', '', 'good', 650); if (p.broken >= 3) this.award('truck'); } break;
        case 'hit': { const v = clamp(0.5 + e.pow * 0.25, 0.5, 1.2); S.play('hit', v); fx.turf(e.x, e.y, 14 + e.pow * 9, wx); this.st.scuff(e.x, e.y, true); if (!demo) { fx.shake = 2 + e.pow * 2; fx.ab = e.pow * 0.5; fx.punch = 0.025; if (e.pow > 1.9) { this.ts = 0.35; this.slowT = 14; } } break; }
        case 'fumble': S.play('bad'); if (!demo) { this.ui.shout('Fumble!', '', 'bad', 1000); this.ts = 0.6; this.slowT = 30; } break;
        case 'catch': S.play('catch'); fx.ring(e.x, e.y, '#7dea6a', 22); fx.burst(10, e.x, e.y, 16, 1, ['#fffae6', '#ffd23f'], 16, 1, { glow: 0.6 }); this.st.want = 0.8; if (!demo && e.d > 300) { this.ts = 0.4; this.slowT = 16; fx.punch = 0.05; } break;
        case 'int': S.play('bad'); fx.ring(e.x, e.y, '#ff6250', 34); this.st.want = 0.05; if (!demo) this.ui.shout('Intercepted', '', 'bad', 1100); break;
        case 'swat': case 'drop': S.play('bump', 2); fx.burst(8, e.x, e.y, 16, 1.2, ['#fffae6'], 14, 1); break;
        case 'bounce': S.play('bump', 1.4); fx.turf(e.x, e.y, 6, wx); break;
        case 'shed': fx.turf(e.x, e.y, 4, wx); break;
        case 'end': if (!demo) this.playOver(p); else if (e.result.type === 'td' || e.result.yards > 20) this.st.want = 1; break;
      }
      p.events.length = 0;
    }

    playOver(p) {
      const m = this.match, r = p.result, g = Math.round(r.yards), fx = this.fx; this.phase = 'post'; this.postT = 0; this.postLen = 78; this.input.release(); this.st.scuff(r.x, r.y, true);
      const T = this.home, cols = [T.jersey, T.trim, '#fffae6', '#ffd23f'], yd = `${Math.abs(g)} yard${Math.abs(g) === 1 ? '' : 's'}`;
      if (m.conv) { const good = r.type === 'td'; this.step = m.pat('two', good); this.ui.shout(good ? 'Two points!' : 'No good', '', good ? 'good' : 'bad'); this.snd.play(good ? 'first' : 'bad'); this.wantReplay = false; return; }
      const before = m.stats.first; this.step = m.apply(r, p.energy(p.qb)); this.wantReplay = false;
      if (r.type === 'td') {
        this.postLen = 190; this.ui.shout('Touchdown!', r.pass ? `${yd} through the air` : `${yd} on the ground`, 'good', 2500); this.snd.play('td'); this.st.want = 1.4; this.st.say('TOUCHDOWN', 7); fx.flash = 0.25; fx.punch = 0.08; fx.confetti(p.carrier.x, this.rd.W * 0.7, cols); this.fire = 5; this.ts = 0.45; this.slowT = 26; this.wantReplay = true; this.award('td'); if (r.pass && g >= 40) this.award('bomb');
      } else if (r.type === 'pick6') { this.ui.shout('Returned for a score', '', 'bad', 1800); this.snd.play('bad'); this.postLen = 120; } else if (r.type === 'safety') { this.ui.shout('Safety', 'Two points and the ball to them', 'bad', 1700); this.snd.play('whistle'); this.postLen = 110; } else if (r.type === 'int' || r.type === 'fumble') { this.ui.shout('Turnover', '', 'bad', 1400); this.snd.play('whistle'); this.postLen = 100; } else if (r.type === 'incomplete') { this.ui.shout('Incomplete', '', '', 800); this.postLen = 58; } else {
        this.snd.play('whistle'); const first = m.stats.first > before, sub = first ? 'First down' : '';
        if (r.sack && g < 0) { this.ui.shout('Sacked', `Loss of ${-g}`, 'bad'); this.st.want = 0.05; } else if (first) { this.ui.shout(g >= 20 ? `${g} yards!` : 'First down', g >= 20 ? sub : `${g > 0 ? '+' : ''}${g} yards`, 'good', 1100); this.st.want = g >= 20 ? 1.1 : 0.75; this.st.say(g >= 20 ? 'BIG PLAY' : 'FIRST DOWN', 3); if (g >= 20) { this.snd.play('award'); this.wantReplay = g >= 35; } } else this.ui.shout(g > 0 ? `+${g}` : g === 0 ? 'No gain' : `Loss of ${-g}`, r.type === 'oob' ? 'Out of bounds' : '', g < 0 ? 'bad' : '', 850);
      }
      if (m.stats.qbr >= 50) this.award('legs'); if (this.step === 'cpu' && r.type !== 'int' && r.type !== 'fumble' && r.type !== 'safety') this.ui.shout('Turnover on downs', '', 'bad', 1400);
    }
    postDone() { this.ts = 1; if (this.wantReplay && set.replay && this.rec.length > 60) { this.wantReplay = false; this.phase = 'replay'; this.repI = Math.max(0, this.rec.length - 330); this.repT = 0; $('tape').hidden = false; this.ui.quiet(); this.fx.clear(); } else this.go(this.step); }
    endReplay() { $('tape').hidden = true; this.go(this.step); }
    award(id) { if (save.awards[id] || (this.match && this.match.mode === 'practice')) return; save.awards[id] = 1; persist(); this.ui.award(AWARDS[id][0], AWARDS[id][1]); this.snd.play('award'); }

    record(p) {
      if (!this.rec || this.rec.length > 1500 || (p.state === 'dead' && p.deadT > 70)) return; const P = p.players, a = new Float32Array(P.length * 7 + 4);
      for (let i = 0; i < P.length; i++) { const q = P[i], k = i * 7; a[k] = q.x; a[k + 1] = q.y; a[k + 2] = q.z; a[k + 3] = QS.ANIM_LIST.indexOf(q.anim); a[k + 4] = q.ph; a[k + 5] = q.face; a[k + 6] = p.carrier === q ? 1 : 0; }
      const b = p.ball, k = P.length * 7; a[k] = b.x; a[k + 1] = b.y; a[k + 2] = b.z; a[k + 3] = b.state === 'held' ? 0 : 1; this.rec.push(a);
    }

    finish() {
      const m = this.match, won = m.score[0] > m.score[1], s = m.stats; this.phase = 'over'; $('pre').hidden = true; this.coach(''); this.snd.play('whistle'); this.st.want = won ? 1.3 : 0.1; if (won) { this.fire = 6; this.snd.play('td'); }
      let extra = '';
      if (won && m.mode === 'match') { if (!m.score[1]) this.award('clean'); if (s.att >= 8 && s.cmp / s.att >= 0.8) this.award('sharp'); }
      if (m.season) { const r = QS.Season.record(save.season, m.score, this.rng); extra = `<p>You earned ${r.earned} credit${r.earned > 1 ? 's' : ''} for upgrades.</p>`; if (save.season.stage === 'champion') this.award('title'); }
      if (m.mode === 'drill' && won) { save.drill = Math.max(save.drill, this.opts.level); if (this.opts.level >= 5) this.award('clutch'); extra = `<p>Level ${this.opts.level} cleared with ${Math.round(m.clock)} seconds left.</p>`; } else if (m.mode === 'drill') extra = `<p>Reached level ${this.opts.level}. Your best is ${save.drill || 0}.</p>`;
      persist(); this.ui.quiet(); this.ui.final(m, this.home, this.away, extra);
    }
    afterGame() { const m = this.match, won = m.score[0] > m.score[1]; if (m.mode === 'drill') { if (won) return this.drill(this.opts.level + 1); return this.menu(); } this.menu(); if (m.season) this.ui.hub(save.season); }

    // ----- camera and drawing ----------------------------------------------------------------------------
    camera() {
      const p = this.play, W = this.rd.W; if (!p) return; let x, z = 1.01, zx = 0.5, zy = 0.55, k = 0.075;
      if (this.phase === 'replay') { const a = this.rec[Math.floor(this.repI)], n = p.players.length * 7; x = a[n] - W * 0.5; z = 1.38; zy = (TOP + a[n + 1] * KY - 20) / H; k = 0.14; } else {
        const c = p.carrier, b = p.ball;
        if (p.state === 'pre') x = p.L - W * (this.phase === 'menu' ? 0.62 : 0.33);
        else if (b.state === 'air') { x = lerp(b.x, b.land.x, 0.45) - W * 0.5; z = 1.03; } else if (c && (p.runner || c.team)) { x = c.x - W * (c.team ? 0.62 : 0.4); z = p.state === 'dead' && p.result.type === 'td' ? 1.35 : 1.09; zy = (TOP + c.y * KY - 14) / H; zx = clamp((c.x - this.rd.cam) / W, 0.25, 0.75); } else if (p.aiming) x = lerp(p.qb.x - W * 0.3, clamp(p.aiming.x, p.qb.x - 200, p.qb.x + 900) - W * 0.72, 0.42); else if (b.state === 'loose') x = b.x - W * 0.5; else x = Math.min(p.qb.x - W * 0.2, p.L - W * 0.3);
        if (this.phase === 'menu') { x -= W * 0.16; z = 1.12; }
        // Aiming by pointer must not chase its own camera, so it moves gently.
        if (p.aiming) k = 0.022;
      }
      this.rd.follow(x, z, zx, zy, k);
      if (this.fire > 0 && Math.random() < 0.05 && !calm) { this.fire--; this.fx.firework(this.rd.cam + W * (0.2 + Math.random() * 0.6), [this.home.jersey, this.home.trim, '#ffd23f', '#ff7a5a']); this.snd.play('boom'); }
    }

    draw(al) {
      const rd = this.rd, st = this.st, p = this.play, m = this.match, fx = this.fx; rd.begin(st.look);
      if (this.phase === 'kick') { rd.kick(st, this.k, fx); rd.zoom = 1; rd.zx = rd.zy = 0.5; return rd.end(fx); }
      const act = [], rep = this.phase === 'replay', P = p.players; let ball;
      if (rep) {
        const i = Math.floor(this.repI), a = this.rec[i], b = this.rec[Math.min(i + 1, this.rec.length - 1)], f = this.repI - i, n = P.length * 7;
        for (let j = 0; j < P.length; j++) { const k = j * 7, q = P[j]; act.push({ x: lerp(a[k], b[k], f), y: lerp(a[k + 1], b[k + 1], f), z: lerp(a[k + 2], b[k + 2], f), anim: QS.ANIM_LIST[a[k + 3]], ph: a[k + 4], face: a[k + 5], carry: a[k + 6] > 0, kit: this.kits[q.team], skin: q.skin, big: q.big, num: q.num }); }
        ball = { x: lerp(a[n], b[n], f), y: lerp(a[n + 1], b[n + 1], f), z: lerp(a[n + 2], b[n + 2], f), show: a[n + 3] > 0, ang: this.time * 5 };
      } else {
        for (const q of P) { const c = p.carrier === q; act.push({ x: lerp(q.px, q.x, al), y: lerp(q.py, q.y, al), z: lerp(q.pz, q.z, al), anim: q.anim, ph: q.ph, face: q.face, carry: c, hot: p.hot && c && !q.team, kit: this.kits[q.team], skin: q.skin, big: q.big, num: q.num }); }
        const b = p.ball, sp = b.state === 'air' ? Math.atan2(-(b.vz) + b.vy * KY, b.vx) : this.time * 9; ball = { x: lerp(b.px, b.x, al), y: lerp(b.py, b.y, al), z: lerp(b.pz, b.z, al), show: b.state !== 'held', ang: sp, trail: this.trail, hot: p.hot };
      }
      const demo = this.phase === 'menu', live = this.phase === 'pre' || this.phase === 'live' || this.phase === 'choice';
      rd.world(st, fx, act, ball, {
        info: m && !demo ? `${this.home.id} ${m.score[0]}  ${this.away.id} ${m.score[1]}` : 'INTERCEPTION',
        under: (g, e, cam) => { if (rep || this.phase === 'cpu' || (m && m.poss)) return; rd.lines(g, e, cam, p.L, demo ? 1e5 : p.first, Math.sin(this.time * 4)); if (this.phase === 'pre') rd.routes(g, p, cam, this.time); },
        over: (g, e, cam) => {
          if (!live || demo || (m && m.poss)) return;
          if (this.phase === 'pre' && p.play.type === 'pass') for (const q of p.rec) rd.badge(g, q, cam, null, true);
          if (this.phase === 'live' && p.passing) { if (p.play.type !== 'draw') for (const q of p.rec) { let o = 60; for (const d of P) if (d.team && !d.down) o = Math.min(o, QS.dist(d, q)); rd.badge(g, q, cam, m.cfg.diff === 'legend' ? null : o); } if (p.aiming) rd.aim(g, e, p, p.aiming, cam, this.time); }
          if (p.runner && p.carrier && !p.carrier.team && p.state === 'live') { const c = p.carrier, x = Math.round(lerp(c.px, c.x, al) - cam), y = Math.round(TOP + lerp(c.py, c.y, al) * KY - c.z - 40 + Math.sin(this.time * 8) * 1.5); g.fillStyle = '#15100f'; g.fillRect(x - 5, y - 1, 11, 4); g.fillRect(x - 3, y + 3, 7, 2); g.fillStyle = '#ffd23f'; g.fillRect(x - 4, y, 9, 2); g.fillRect(x - 2, y + 2, 5, 1); g.fillRect(x, y + 3, 1, 1); }
        },
      });
      rd.end(fx);
    }

    frame(t) {
      requestAnimationFrame((n) => this.frame(n));
      try {
        const ms = this.last ? t - this.last : 16.7; this.last = t; this.input.poll();
        if (!document.hidden && ms < 200) this.rd.pace(ms);
        if (!this.paused) {
          if (this.slowT > 0 && --this.slowT === 0) this.ts = 1;
          this.acc += Math.min(ms / 1000, 0.1) * this.ts; let n = 0; while (this.acc >= DT && n++ < 8) { this.acc -= DT; this.tick(); }
          if (this.acc > DT) this.acc = 0;
        }
        this.draw(this.paused ? 1 : clamp(this.acc / DT, 0, 1));
        if (this.match) this.ui.hud(this.match, this.play.carrier && !this.play.carrier.team ? this.play.energy(this.play.carrier) : this.match.energy);
        this.snd.crowd(this.paused ? 0 : clamp(this.st.cheer, 0, 1)); this.snd.music(this.phase === 'menu' || this.phase === 'over');
      } catch (err) { if (!this.err || this.err < 3) { this.err = (this.err || 0) + 1; console.error('[interception]', err); } }
    }
  }
  QS.game = new Game(); QS.save = save;
})(globalThis.QS);
