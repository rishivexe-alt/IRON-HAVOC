// Rules of a game (downs, clock, scoring, the CPU's drives) and the season around it. No DOM access.
(function (QS) {
  'use strict';
  const { F, clamp } = QS;
  const YD = F.YD;
  const x2yd = (x) => (x - F.EZ) / YD;            // 0..100 from the user's own goal line
  const yd2x = (y) => F.EZ + y * YD;

  class Match {
    // cfg: { home, away, off, opp:{off,def}, diff, weather, quarter, rng, mode, drill }
    constructor(cfg) {
      this.cfg = cfg; this.rng = cfg.rng;
      this.mode = cfg.mode || 'match';
      this.score = [0, 0]; this.q = 1; this.clock = cfg.quarter; this.running = false;
      this.timeouts = 3; this.energy = 1; this.heat = 0; this.over = false; this.ot = false; this.otHad = [0, 0];
      this.stats = { att: 0, cmp: 0, py: 0, ptd: 0, int: 0, ra: 0, ry: 0, rtd: 0, qbr: 0, sacks: 0, fum: 0, first: 0, broken: 0, long: 0, fg: 0, fga: 0, plays: 0, cpuYds: 0 };
      this.log = [];
      this.opening = this.rng() < 0.5 ? 0 : 1;
      this.poss = this.opening;
      if (this.mode === 'drill') {
        const lvl = cfg.level || 1;
        this.q = 4; this.clock = Math.max(45, 95 - lvl * 6); this.poss = 0; this.timeouts = Math.max(1, 4 - lvl);
        this.score = [20, lvl % 2 ? 24 : 26]; this.start(25);
      } else if (this.mode === 'practice') { this.poss = 0; this.clock = 0; this.start(30); }
      else this.start(25);
    }

    start(yard) { this.los = yd2x(clamp(yard, 1, 99)); this.y = F.MID; this.down = 1; this.first = Math.min(this.los + 10 * YD, F.GOAL); this.driveX = this.los; }
    get toGo() { return Math.max(1, Math.round((this.first - this.los) / YD)); }
    get goalToGo() { return this.first >= F.GOAL; }
    get yard() { return x2yd(this.los); }
    get fgDist() { return Math.round((F.GOAL - this.los) / YD) + 17; }
    spotText() { const y = Math.round(this.yard); return y === 50 ? 'Midfield' : y < 50 ? `Own ${Math.max(1, y)}` : `Opp ${Math.max(1, 100 - y)}`; }
    downText() { return ['1st', '2nd', '3rd', '4th'][this.down - 1] + ' & ' + (this.goalToGo ? 'Goal' : this.toGo); }
    qText() { return this.ot ? 'OT' : 'Q' + this.q; }

    tick(dt, live) {
      if (this.mode === 'practice' || this.ot || this.over) return;
      if (live || this.running) this.clock = Math.max(0, this.clock - dt);
    }
    timeout() { if (this.timeouts > 0 && this.running) { this.timeouts--; this.running = false; return true; } return false; }

    addHeat(v) { this.heat = clamp(this.heat + v, 0, 100); }

    // Apply a finished play. Returns what the user has to do next:
    // 'play' | 'fourth' | 'pat' | 'cpu' | 'over'
    apply(r, energyLeft) {
      const s = this.stats, gain = Math.round(r.yards), was = this.first;
      s.plays++;
      if (energyLeft != null) this.energy = clamp(energyLeft + 0.3 + 0.03 * this.cfg.off.stamina, 0, 1);
      s.broken += r.broken;
      this.hot = false;
      if (r.pass) {
        s.att++;
        if (r.complete) { s.cmp++; s.py += gain; s.long = Math.max(s.long, gain); }
        if (r.type === 'int' || r.type === 'pick6') s.int++;
      } else if (r.sack) s.sacks++;
      else if (r.type !== 'incomplete') { s.ra++; s.ry += gain; if (r.qbRun) s.qbr += gain; s.long = Math.max(s.long, gain); }
      if (r.type === 'fumble') s.fum++;
      this.running = !r.stop;
      this.addHeat(r.type === 'td' ? 40 : gain >= 20 ? 30 : gain >= 10 ? 18 : gain >= 5 ? 6 : gain < 0 ? -15 : r.type === 'incomplete' ? -6 : 0);
      this.addHeat(r.broken * 7);

      if (r.type === 'td') { if (r.pass) s.ptd++; else s.rtd++; this.score[0] += 6; this.running = false; return 'pat'; }
      if (r.type === 'pick6') { this.heat = 0; this.score[1] += 7; this.running = false;
        if (this.mode === 'practice') return this.reset();
        if (this.mode === 'drill') { this.over = true; return 'over'; }
        return this.ot ? this.otFlip(0) : this.next('play', 25);
      }
      if (r.type === 'safety') { this.score[1] += 2; this.running = false; return this.turnover(35, true); }
      if (r.type === 'int' || r.type === 'fumble') {
        this.heat = 0; this.running = false;
        const y = x2yd(r.x);
        return this.turnover(y >= 100 ? 20 : clamp(100 - y, 1, 99));
      }
      this.los = r.type === 'incomplete' ? this.los : clamp(r.x, F.EZ + 10, F.GOAL - 10);
      this.y = r.type === 'incomplete' ? this.y : clamp(r.y, 140, 210);
      if (this.los >= was) { this.down = 1; this.first = Math.min(this.los + 10 * YD, F.GOAL); s.first++; this.addHeat(5); this.gotFirst = true; }
      else { this.down++; this.gotFirst = false; }
      if (this.down > 4) { this.running = false; return this.turnover(clamp(100 - this.yard, 1, 99)); }
      return this.next(this.down === 4 ? 'fourth' : 'play');
    }

    reset() { this.start(30); return 'play'; }

    // Quarter breaks happen between plays. A new half or a new possession may change who has the ball.
    next(step, startYard) {
      if (this.mode === 'practice') { if (startYard != null) this.start(30); return step; }
      if (startYard != null) this.start(startYard);
      if (this.ot) return step;
      if (this.clock > 0) return step;
      this.running = false;
      if (this.mode === 'drill') { this.over = true; return 'over'; }
      this.q++;
      if (this.q === 3) {
        this.clock = this.cfg.quarter; this.timeouts = 3; this.half = true; this.energy = 1;
        this.poss = 1 - this.opening; this.cpuYard = null; this.start(25);
        return this.poss === 0 ? 'play' : 'cpu';
      }
      if (this.q > 4) {
        if (this.score[0] !== this.score[1]) { this.over = true; return 'over'; }
        this.ot = true; this.q = 5; this.timeouts = 1; this.poss = this.rng() < 0.5 ? 0 : 1;
        this.start(75);
        return this.poss === 0 ? 'play' : 'cpu';
      }
      this.clock = this.cfg.quarter; this.quarterBreak = true;
      return step;
    }

    // Overtime: alternating possessions from the opponent's 25 until a pair ends with a leader.
    otFlip(who) {
      this.otHad[who]++;
      if (this.otHad[0] === this.otHad[1] && this.score[0] !== this.score[1]) { this.over = true; return 'over'; }
      this.poss = 1 - who; this.start(75);
      return this.poss === 0 ? 'play' : 'cpu';
    }

    turnover(cpuYard) {
      if (this.mode === 'practice') return this.reset();
      if (this.mode === 'drill') { this.over = true; return 'over'; }
      if (this.ot) return this.otFlip(0);
      this.poss = 1; this.cpuYard = cpuYard;
      const n = this.next('cpu');
      return n;
    }

    punt() {
      const net = Math.round(this.rng.range(34, 48) + (this.cfg.off.kick - 5));
      const land = this.yard + net;
      this.running = false; this.log.push(`Punt, ${net} yards`);
      return this.turnover(land >= 100 ? 20 : clamp(100 - land, 2, 98));
    }
    fieldGoal(good) {
      this.stats.fga++; this.running = false; this.clock = this.ot ? this.clock : Math.max(0, this.clock - 4);
      const spot = clamp(100 - (this.yard - 7), 20, 99);
      if (good) { this.stats.fg++; this.score[0] += 3; return this.afterScore(); }
      return this.turnover(spot);
    }
    afterScore() {
      if (this.mode === 'practice') return this.reset();
      if (this.mode === 'drill') {
        this.over = true; return 'over';
      }
      return this.turnover(this.rng.int(20, 34));
    }
    pat(kind, good) { if (good) this.score[0] += kind === 'two' ? 2 : 1; return this.afterScore(); }

    // ----- the opponent's possession, play by play ------------------------------------
    // call: 'balanced' | 'blitz' | 'hawk'
    cpuDrive(call) {
      const { rng, cfg } = this, D = QS.DIFFS[cfg.diff] || QS.DIFFS.pro;
      let y = this.ot ? 75 : this.cpuYard || 25, down = 1, togo = 10;
      this.cpuYard = null;
      const start = y, edge = cfg.opp.off - cfg.off.def + D.cpu, unit = cfg.quarter / 120;
      const out = { start, events: [], points: 0, type: '' };
      const add = (text, gain, tone) => out.events.push({ text, yard: clamp(y, 0, 100), gain, tone, clock: this.clock, down });
      const burn = (t) => { if (!this.ot) this.clock = Math.max(0, this.clock - t * unit); };
      const names = ['Dash off tackle', 'Quick slant', 'Curl route', 'Draw play', 'Screen pass', 'Out route', 'Stretch run'];
      const finish = (type, points, next) => { out.type = type; out.points = points; out.end = y; this.score[1] += points; this.stats.cpuYds += Math.max(0, Math.round(y - start)); out.next = next; return out; };
      const give = (yard) => { this.poss = 0; if (this.ot) return this.otFlip(1); return this.next('play', yard); };
      for (let n = 0; n < 24; n++) {
        if (this.clock <= 0 && !this.ot) {
          const secondHalf = this.q >= 4 || this.q === 2;
          if (secondHalf) { add('Clock runs out', 0, ''); return finish('clock', 0, this.next('play', 25)); }
          this.q++; this.clock = cfg.quarter; add(`Start of Q${this.q}`, 0, '');
        }
        const late = this.q === 4 && !this.ot && this.clock < cfg.quarter * 0.35, behind = this.score[0] - this.score[1];
        if (down === 4) {
          const range = 100 - y, need = late && behind > 3;
          if (need || (togo <= 2 && y > 60 && rng() < 0.45) || (this.ot && behind > 3)) { /* go for it */ }
          else if (range <= 37) {
            burn(4); const good = rng() < clamp(0.99 - Math.max(0, range - 6) * 0.0115, 0.3, 0.98);
            const d = Math.round(range + 17);
            add(good ? `${d}-yard field goal is good` : `${d}-yard field goal is no good`, 0, good ? 'bad' : 'good');
            return finish('fg', good ? 3 : 0, null).points ? this.wrap(out, rng.int(22, 33), give) : this.wrap(out, clamp(100 - y + 7, 20, 99), give);
          } else { burn(4); const net = rng.int(34, 47); add(`Punt, ${net} yards`, 0, ''); finish('punt', 0); return this.wrap(out, y + net >= 100 ? 20 : 100 - (y + net), give); }
        }
        burn(rng.range(3.4, 5.6) * (late && behind > 0 ? 0.6 : late && behind < 0 ? 1.35 : 1));
        const r = rng();
        const toP = 0.024 + (call === 'hawk' ? 0.028 : call === 'blitz' ? 0.008 : 0) - edge * 0.002;
        const sackP = 0.055 + (call === 'blitz' ? 0.085 : 0) - edge * 0.004;
        const bigP = 0.085 + edge * 0.011 + (call === 'blitz' ? 0.045 : call === 'hawk' ? 0.03 : 0);
        let g, text;
        if (r < toP) {
          const fum = rng() < 0.4; y = clamp(y + rng.int(0, 12), 1, 99);
          add(fum ? 'Fumble! Your defense recovers' : 'Intercepted by your defense!', 0, 'good');
          this.addHeat(25); finish('turnover', 0); return this.wrap(out, clamp(100 - y, 5, 95), give);
        } else if (r < toP + sackP) { g = -rng.int(3, 9); text = 'Sacked'; }
        else if (r < toP + sackP + bigP) { g = rng.int(13, 38); text = rng() < 0.6 ? 'Deep ball' : 'Breaks a big run'; }
        else if (r < toP + sackP + bigP + 0.27 - edge * 0.012) { g = 0; text = 'Incomplete'; }
        else { g = Math.max(-2, Math.round(rng.gauss() * 3 + 5.0 + edge * 0.3)); text = rng.pick(names); }
        g = Math.min(g, 100 - y); if (y + g < 1) g = 1 - y;
        y += g;
        add(`${text}${g ? `, ${g > 0 ? '+' : ''}${g}` : ''}`, g, g >= 10 ? 'bad' : g < 0 || text === 'Incomplete' ? 'good' : '');
        if (y >= 100) {
          y = 100; const xp = rng() < 0.95; add(xp ? 'Touchdown. Kick is good' : 'Touchdown. Kick is wide', 0, 'bad');
          finish('td', 6 + (xp ? 1 : 0)); return this.wrap(out, rng.int(20, 34), give);
        }
        togo -= g; if (togo <= 0) { down = 1; togo = Math.min(10, 100 - y); } else down++;
        if (down > 4) { add('Stopped on fourth down', 0, 'good'); this.addHeat(15); finish('downs', 0); return this.wrap(out, clamp(100 - y, 1, 99), give); }
      }
      finish('downs', 0); return this.wrap(out, clamp(100 - y, 1, 99), give);
    }
    wrap(out, yard, give) { out.next = give(yard); return out; }
  }
  QS.Match = Match;

  // Kicks: three seconds of timing decide everything. aim -1..1, power 0..1.
  QS.kickResult = function (distYd, aim, power, wind, kickRating) {
    const drift = wind * distYd * 0.0042, lateral = aim * distYd * 0.42 + drift * 10;     // yards from center
    const range = (34 + kickRating * 2.4) * (0.55 + power * 0.55);
    return { good: range >= distYd && Math.abs(lateral) < 6.2, lateral, range, short: range < distYd };
  };

  // ----- season ------------------------------------------------------------------------
  const SKILLS = [
    ['speed', 'Speed', 'Top speed for scrambles'], ['stamina', 'Stamina', 'Slower to tire, faster to recover'],
    ['arm', 'Arm strength', 'Range and ball speed'], ['acc', 'Accuracy', 'Tighter landing circle'],
    ['wr', 'Receivers', 'Hands and speed'], ['rb', 'Backfield', 'Speed and broken tackles'],
    ['ol', 'Offensive line', 'Pocket holds longer'], ['def', 'Defense', 'Stops opposing drives'], ['kick', 'Kicker', 'Field goal range'],
  ];
  QS.SKILLS = SKILLS;

  QS.Season = {
    create(teamId, rng, prev) {
      const others = QS.TEAMS.filter((t) => t.id !== teamId).sort((a, b) => a.str - b.str || (rng() - 0.5));
      const order = others.slice(0, 9).filter((_, i) => i !== 4);           // eight opponents, easy to hard
      const wx = ['day', 'dusk', 'night', 'rain', 'day', 'night', 'snow', 'dusk'];
      return {
        v: 1, team: teamId, year: prev ? prev.year + 1 : 1, credits: prev ? prev.credits + 3 : 4, off: prev ? prev.off : QS.baseRatings(),
        week: 0, stage: 'regular', titles: prev ? prev.titles : 0,
        games: order.map((t, i) => ({ opp: t.id, weather: wx[i], home: i % 2 === 0, res: null })),
        table: QS.TEAMS.map((t) => ({ id: t.id, w: 0, l: 0, pf: 0, pa: 0 })), playoffs: null,
      };
    },
    oppRatings(s, id) { const b = QS.team(id).str + (s.year - 1) * 0.7; return { off: clamp(b, 1, 12), def: clamp(b * 0.8 + 0.6, 1, 11) }; },
    cost: (lvl) => (lvl >= 10 ? Infinity : lvl < 6 ? 1 : lvl < 8 ? 2 : 3),
    current(s) { return s.stage === 'regular' ? s.games[s.week] : s.stage === 'semi' || s.stage === 'final' ? s.playoffs[s.stage] : null; },
    rank(s) { return s.table.slice().sort((a, b) => b.w - a.w || a.l - b.l || (b.pf - b.pa) - (a.pf - a.pa)); },
    record(s, score, rng) {
      const g = this.current(s), won = score[0] > score[1];
      g.res = score.slice();
      let earned = won ? 3 : 1;
      if (score[0] >= 28) earned++;
      s.credits += earned;
      const row = (id) => s.table.find((r) => r.id === id);
      const put = (a, b, sa, sb) => { const A = row(a), B = row(b); A.pf += sa; A.pa += sb; B.pf += sb; B.pa += sa; if (sa > sb) { A.w++; B.l++; } else { B.w++; A.l++; } };
      if (s.stage === 'regular') {
        put(s.team, g.opp, score[0], score[1]);
        const rest = QS.TEAMS.filter((t) => t.id !== s.team && t.id !== g.opp).sort(() => rng() - 0.5);
        for (let i = 0; i + 1 < rest.length; i += 2) {
          const a = rest[i], b = rest[i + 1], e = (a.str - b.str) * 1.6;
          let sa = Math.max(0, Math.round(21 + e + rng.gauss() * 8)); const sb = Math.max(0, Math.round(21 - e + rng.gauss() * 8));
          if (sa === sb) sa += 3;
          put(a.id, b.id, sa, sb);
        }
        s.week++;
        if (s.week >= s.games.length) {
          const top = this.rank(s).slice(0, 4).map((r) => r.id), me = top.indexOf(s.team);
          if (me < 0) s.stage = 'missed';
          else {
            const opp = top[3 - me], pair = top.filter((id) => id !== s.team && id !== opp);
            const finalist = QS.team(pair[0]).str + rng.gauss() >= QS.team(pair[1]).str + rng.gauss() ? pair[0] : pair[1];
            s.stage = 'semi'; s.playoffs = { semi: { opp, weather: 'snow', home: me < 2, res: null }, final: { opp: finalist, weather: 'night', home: true, res: null } };
          }
        }
      } else if (s.stage === 'semi') s.stage = won ? 'final' : 'out';
      else if (s.stage === 'final') { s.stage = won ? 'champion' : 'out'; if (won) { s.titles++; s.credits += 5; earned += 5; } }
      return { won, earned };
    },
    done: (s) => ['missed', 'out', 'champion'].includes(s.stage),
  };
})(globalThis.QS);
