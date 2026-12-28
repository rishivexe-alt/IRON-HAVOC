// One football play, start to finish, at a fixed 60 ticks per second.
// The offense always drives toward +x. Nothing here touches the DOM: the page reads the players,
// the ball and `events`, and writes `input`.
(function (QS) {
  'use strict';
  const { F, PHYS, clamp, dist } = QS;
  const TAU = Math.PI * 2;
  const REACH = 26;

  // Pass protection, ported from pocket-blocking.user.js. depth = behind the line, width = from the center.
  const POCKET = { C: { d: 12, w: 0 }, G: { d: 16, w: 15 }, T: { d: 30, w: 42 } };
  const EDGE_WIDTH = 64, CORNER = 25, RIDE = { d: 85, w: 52 }, RIDE_SPEED = 0.5;
  const OUTSIDE_RANGE = 60, INSIDE_RANGE = 30;

  const LOOPED = { idle: 1, ready: 1, run: 1, back: 1, block: 1, cele: 1, set: 1 };

  class Player {
    constructor(o) {
      Object.assign(this, {
        x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, dir: 0, force: 0,
        base: 0.1, accel: 0.1, face: 1, anim: 'idle', ph: 0, hold: 0,
        stun: 0, down: false, eng: null, engT: 0, juke: 0, spin: 0, stut: 0, cd: 0, dive: 0, fooled: 0,
        wp: 0, tried: -1, hist: null, skin: 0, num: 0, big: 0, burst: 0,
      }, o);
      this.px = this.x; this.py = this.y;
    }
    get free() { return !this.eng && !this.down && this.stun <= 0; }
    get top() { return this.accel * PHYS.GAIN; }
    set(anim, hold) {
      if (this.anim !== anim) { this.anim = anim; this.ph = 0; }
      this.hold = hold || 0;
    }
  }

  class Play {
    // cfg: { los, first, cy, play, off, def, diff, weather, rng, energy, hot, auto, runBack }
    constructor(cfg) {
      this.cfg = cfg;
      this.rng = cfg.rng || QS.makeRng(1);
      this.L = cfg.los;
      this.first = cfg.first;
      this.cy = clamp(cfg.cy == null ? F.MID : cfg.cy, 140, 210);
      this.off = cfg.off; this.def = cfg.def;
      this.diff = QS.DIFFS[cfg.diff] || QS.DIFFS.pro;
      this.wx = QS.WEATHER[cfg.weather] || QS.WEATHER.day;
      this.hot = !!cfg.hot;
      this.state = 'pre'; this.t = 0; this.deadT = 0;
      this.events = []; this.result = null;
      this.runner = false; this.crossed = false; this.thrown = false; this.caughtBy = null;
      this.dropDone = false; this.handoff = false;
      this.input = { mx: 0, my: 0, juke: 0, stutter: false, dive: false, spin: false };
      this.throwCmd = null;
      this.ball = { state: 'held', x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, vx: 0, vy: 0, vz: 0, t: 0, T: 0, land: null, holder: null, target: null, id: 0 };
      this.bot = { t: 0, my: 0 };
      this.line();
      this.setPlay(cfg.play);
    }

    emit(type, data) { this.events.push(Object.assign({ type }, data)); }

    // ----- line-up -----------------------------------------------------------------
    line() {
      const { L, cy, rng, off, def, diff } = this, g = this.wx.grip;
      const P = [];
      const add = (team, role, x, y, base, extra) => {
        const p = new Player(Object.assign({ team, role, x, y: clamp(y, 14, F.W - 14), base: base * g, accel: base * g, skin: rng.int(0, 3), num: rng.int(1, 9), face: team ? -1 : 1, id: P.length }, extra));
        P.push(p); return p;
      };
      const qbBase = 0.092 + 0.0031 * off.speed;
      this.qb = add(0, 'QB', L - 84, cy, qbBase, { num: 7 });
      this.line5 = [
        add(0, 'C', L - 9, cy, 0.074, { big: 1, side: 0 }),
        add(0, 'G', L - 11, cy - 16, 0.074, { big: 1, side: -1 }), add(0, 'G', L - 11, cy + 16, 0.074, { big: 1, side: 1 }),
        add(0, 'T', L - 14, cy - 33, 0.078, { big: 1, side: -1 }), add(0, 'T', L - 14, cy + 33, 0.078, { big: 1, side: 1 }),
      ];
      const wr = 0.107 + 0.0021 * off.wr;
      this.rec = [
        add(0, 'W1', L - 7, 34, wr, { tag: 1 }),
        add(0, 'SL', L - 16, cy - 74, wr * 0.99, { tag: 2 }),
        add(0, 'TE', L - 10, cy + 54, wr * 0.93, { tag: 3, big: 1 }),
        add(0, 'W2', L - 7, F.W - 34, wr, { tag: 4 }),
        add(0, 'HB', L - 92, cy + 46, 0.103 + 0.0024 * off.rb, { tag: 5 }),
      ];
      const k = diff.def, D = def.def;
      const dl = (0.074 + 0.0016 * D) * k, lb = (0.094 + 0.0018 * D) * k, db = (0.104 + 0.0021 * D) * k;
      this.dl = [
        add(1, 'DE', L + 11, cy - 46, dl * 1.06, { big: 1, side: -1 }), add(1, 'DT', L + 10, cy - 11, dl, { big: 1, side: 0 }),
        add(1, 'DT', L + 10, cy + 11, dl, { big: 1, side: 0 }), add(1, 'DE', L + 11, cy + 46, dl * 1.06, { big: 1, side: 1 }),
      ];
      this.lb = [add(1, 'LB', L + 74, cy - 34, lb, { zone: [90, -45] }), add(1, 'LB', L + 74, cy + 38, lb, { zone: [90, 50] })];
      this.db = [
        add(1, 'CB', L + 78, 40, db, { man: 'W1' }), add(1, 'CB', L + 78, F.W - 40, db, { man: 'W2' }),
        add(1, 'NB', L + 70, cy - 68, db * 0.99, { man: 'SL' }),
        add(1, 'S', L + 230, cy - 72, db * 1.0, { zone: [250, -80], deep: 1 }), add(1, 'S', L + 230, cy + 72, db * 1.0, { zone: [250, 80], deep: 1 }),
      ];
      this.players = P;
      // Near the end zone there is no room behind the defense.
      for (const p of P) if (p.team && p.x > F.LEN - 24) { p.x = F.LEN - 24; p.px = p.x; }
      for (const p of this.line5.concat(this.dl)) p.set('set');
      this.qb.set('ready');
      const deep = (F.GOAL - L) / F.YD;
      this.call = rng() < (deep < 8 ? 0.3 : 0.24) ? 'blitz' : rng() < 0.5 ? 'man' : 'zone';
      this.blitzer = this.call === 'blitz' ? this.lb[rng.int(0, 1)] : null;
      this.give(this.qb);
    }

    // Audibles only change the routes, so nobody jumps out of position.
    setPlay(play) {
      if (this.state !== 'pre') return;
      this.play = play;
      for (const p of this.rec) {
        const r = play.r[p.role];
        p.route = r ? { end: r[0], pts: r.slice(1).map(([yd, lat]) => ({
          x: Math.min(this.L + yd * F.YD, F.LEN - 22), y: clamp(p.y + lat, 16, F.W - 16),
        })) } : null;
        p.wp = 0;
      }
    }

    snap(handoff) {
      if (this.state !== 'pre') return false;
      this.state = 'live'; this.t = 0;
      this.handoff = this.play.type === 'run' || !!handoff;
      const o = this.off, d = this.def;
      this.holdTicks = Math.max(70, 165 + 13 * o.ol - 12 * d.def + this.diff.hold);
      if (this.call === 'blitz') this.holdTicks -= 12;
      this.emit('snap');
      return true;
    }

    give(p) { this.ball.state = 'held'; this.ball.holder = p; }
    get carrier() { return this.ball.state === 'held' ? this.ball.holder : null; }
    get passing() { return this.state === 'live' && this.carrier === this.qb && !this.runner && !this.handoff; }

    // ----- tick --------------------------------------------------------------------
    step() {
      for (const p of this.players) { p.px = p.x; p.py = p.y; p.pz = p.z; }
      const b = this.ball; b.px = b.x; b.py = b.y; b.pz = b.z;
      if (this.state === 'live') {
        this.t++;
        if (this.cfg.auto) this.think();
        this.control();
        for (const p of this.players) if (p !== this.carrier) this.ai(p);
      } else if (this.state === 'dead') {
        this.deadT++;
        for (const p of this.players) { p.force = 0; if (p.eng) this.unhook(p); }
      }
      this.move();
      this.moveBall();
      if (this.state === 'live') { this.contacts(); this.bounds(); }
      this.animate();
      const I = this.input; I.juke = 0; I.stutter = I.dive = I.spin = false;
    }

    // ----- ball carrier --------------------------------------------------------------
    control() {
      const c = this.carrier;
      if (!c) return;
      if (c.team === 1) return this.returnAI(c);
      if (this.handoff && c === this.qb) return this.mesh();
      if (this.throwCmd) this.release();
      if (this.carrier !== c) return;
      if (c === this.qb && !this.runner) this.pocket(c); else this.run(c);
    }

    // Meet the back, then give him the ball.
    mesh() {
      const { qb } = this, hb = this.rec[4];
      qb.force = 0; qb.set('ready');
      this.seek(hb, qb.x + 6, qb.y + (this.play.hole > 40 ? 12 : 4), 1);
      if (this.t > 7 && (dist(hb, qb) < 24 || this.t > 45)) {
        this.give(hb); hb.burst = 34; this.runner = true; qb.set('ready'); this.emit('handoff');
      }
    }

    pocket(q) {
      const I = this.input, m = Math.hypot(I.mx, I.my);
      this.spinMove(q);
      if (q.stun > 0 || q.down) { q.force = 0; return; }
      if (m > 0.15) {
        // The first steering input cancels the automatic dropback; after that he stays where you put him.
        this.dropDone = true;
        q.dir = Math.atan2(I.my, I.mx); q.force = Math.min(m, 1);
        if (Math.abs(I.mx) > 0.1) q.face = I.mx > 0 ? 1 : -1;
        q.set('run');
      } else if (!this.dropDone && this.play.type === 'pass' && q.x > this.L - 128) {
        q.dir = Math.PI; q.force = 0.72; q.face = 1; q.set('back');
      } else {
        this.dropDone = true; q.force = 0; q.face = 1; q.set(this.aiming ? 'cock' : 'ready');
      }
      if (this.aiming && m > 0.15) q.face = this.aiming.x >= q.x ? 1 : -1;
      if (q.x > this.L) {                       // past the line: a runner, no more throwing
        this.runner = this.crossed = true; this.aiming = null; this.throwCmd = null;
        this.emit('cross', { x: q.x, y: q.y });
      }
    }

    spinMove(c) {
      const I = this.input;
      if (I.spin && c.cd <= 0 && !c.down) {
        c.spin = 22; c.cd = 48; this.tire(c, 0.05); c.set('spin', 22); this.emit('spin', { x: c.x, y: c.y });
      }
    }

    run(c) {
      const I = this.input;
      if (c.dive) { c.force = 0; return; }
      c.face = 1;
      this.spinMove(c);
      if (I.juke && c.cd <= 0) {
        c.vy += I.juke * 2.5; c.juke = 15; c.cd = 24; this.tire(c, 0.035); c.set('juke', 13);
        this.emit('juke', { x: c.x, y: c.y, s: I.juke });
      }
      if (I.stutter && c.cd <= 0) {
        c.vx *= 0.25; c.stut = 20; c.cd = 34; c.set('juke', 10); this.tire(c, 0.02);
        for (const d of this.players) if (d.team && dist(d, c) < 75 && this.rng() < 0.55) d.fooled = 20;
        this.emit('stutter', { x: c.x, y: c.y });
      }
      if (I.dive && !c.dive && c.spin <= 0) {
        c.dive = 1; c.vx += 1.9; c.vz = 0.95; c.set('dive', 60); this.emit('dive', { x: c.x, y: c.y }); return;
      }
      // Forward by himself; up/down bends the run. Before the line a back follows his blocking.
      let dir = Math.atan2(I.my * 0.95, 1);
      if (Math.abs(I.my) < 0.15 && this.handoff && c.role === 'HB' && c.x < this.L + 6) {
        const ty = this.cy + (this.play.hole || 8);
        dir = Math.atan2((ty - c.y) / PHYS.LAT, Math.max(14, this.L + (this.play.hole > 40 ? -24 : 26) - c.x));
      }
      c.dir = dir;
      c.force = I.mx > 0.3 ? PHYS.SCRAMBLE_BOOST : I.mx < -0.3 ? 0.35 : 1;
      if (c.stut > 0) c.force *= 0.4;
      if (this.hot) c.force *= 1.05;
      if (c.burst > 0) c.force *= 1.08;
      if (c.hold <= 0) c.set('run');
    }

    // Distance-based stamina from the original mod: accel falls with ground covered, never below a floor.
    tire(p, amount) { const floor = p.base * 0.74; p.accel = Math.max(floor, p.accel - (p.base - floor) * amount); }
    fatigue(p) {
      const floor = p.base * 0.74;
      if (p.accel <= floor) return;
      const st = p === this.qb ? this.off.stamina : 6;
      const effort = Math.min(Math.hypot(p.vx, p.vy) / p.top, 1);
      p.accel = Math.max(floor, p.accel * (1 - (1e-4 + (11 - st) * 5e-5) * 2 * effort));
    }
    energy(p) { const f = p.base * 0.74; return clamp((p.accel - f) / (p.base - f), 0, 1); }
    setEnergy(p, e) { const f = p.base * 0.74; p.accel = f + (p.base - f) * clamp(e, 0, 1); }

    // ----- passing -----------------------------------------------------------------
    maxRange() { return (40 + 2.4 * this.off.arm) * F.YD; }
    flight(d, bullet) { return Math.max(13, d / ((bullet ? 7.6 : 5.5) + this.off.arm * 0.09)); }
    pressure() { let n = 1e9; for (const d of this.players) if (d.team && d.free) n = Math.min(n, dist(d, this.qb)); return n; }
    spread(d) {
      const o = this.off, moving = Math.hypot(this.qb.vx, this.qb.vy) > 0.5;
      return 3 + d * (0.074 - o.acc * 0.0056) * (moving ? 1.45 : 1) * (this.pressure() < 34 ? 1.25 : 1) * (1 + this.wx.slick * 0.2) * (this.hot ? 0.6 : 1);
    }
    clampAim(x, y) {
      const q = this.qb, dx = x - q.x, dy = y - q.y, d = Math.hypot(dx, dy) || 1, m = Math.min(1, this.maxRange() / d);
      return { x: q.x + dx * m, y: q.y + dy * m, d: d * m };
    }

    // Where a receiver will be after `ticks`, following what is left of his route.
    predict(p, ticks) {
      let left = ticks * Math.max(Math.hypot(p.vx, p.vy), p.top * 0.86), x = p.x, y = p.y, lx = 1, ly = 0;
      const r = p.route;
      if (!r) return { x, y };
      for (let i = p.wp; i < r.pts.length; i++) {
        const w = r.pts[i], dx = w.x - x, dy = w.y - y, d = Math.hypot(dx, dy);
        if (d > 0.01) { lx = dx / d; ly = dy / d; }
        if (d >= left) return { x: x + lx * left, y: y + ly * left };
        left -= d; x = w.x; y = w.y;
      }
      if (r.end === 'hook') return { x, y };
      if (p.wp >= r.pts.length) { const s = Math.hypot(p.vx, p.vy) || 1; lx = p.vx / s; ly = p.vy / s; }
      return { x: clamp(x + lx * left, 20, F.LEN - 14), y: clamp(y + ly * left, 12, F.W - 12) };
    }
    lead(p, bullet) {
      let T = this.flight(dist(p, this.qb), bullet), at = p;
      for (let i = 0; i < 4; i++) { at = this.predict(p, T); T = this.flight(Math.hypot(at.x - this.qb.x, at.y - this.qb.y), bullet); }
      return at;
    }

    throwTo(tag, bullet) {
      const p = this.rec[tag - 1];
      if (!p || !this.passing || p.down) return false;
      const a = this.lead(p, bullet);
      this.throwCmd = { x: a.x, y: a.y, bullet: !!bullet, to: p };
      return true;
    }
    throwAt(x, y, bullet) {
      if (!this.passing) return false;
      this.throwCmd = { x, y, bullet: !!bullet, to: null };
      return true;
    }

    release() {
      const c = this.throwCmd, q = this.qb, b = this.ball;
      this.throwCmd = null; this.aiming = null;
      if (q.down || q.stun > 0) return;
      const a = this.clampAim(c.x, c.y), s = this.spread(a.d) * 0.5;
      const tx = a.x + this.rng.gauss() * s, ty = a.y + this.rng.gauss() * s * 0.8;
      const d = Math.hypot(tx - q.x, ty - q.y), T = this.flight(d, c.bullet);
      b.state = 'air'; b.holder = null; b.id++; b.t = 0; b.T = T; b.bullet = c.bullet; b.from = { x: q.x, y: q.y };
      b.x = b.px = q.x + 5 * (tx >= q.x ? 1 : -1); b.y = b.py = q.y; b.z = b.pz = 24;
      b.vx = (tx - b.x) / T; b.vy = (ty - b.y) / T; b.vz = (13 - b.z) / T + PHYS.GRAV * T / 2;
      b.land = { x: tx, y: ty };
      q.face = tx >= q.x ? 1 : -1; q.force = 0; q.set('throw', 26);
      this.thrown = true;
      let best = null, bd = 175;
      for (const p of this.rec) {
        if (p.down) continue;
        const at = this.predict(p, T), e = Math.hypot(at.x - tx, at.y - ty) - (p === c.to ? 60 : 0);
        if (e < bd) { bd = e; best = p; }
      }
      b.target = best;
      this.emit('throw', { x: b.x, y: b.y, z: b.z, d, bullet: c.bullet });
    }

    // ----- steering helpers ----------------------------------------------------------
    seek(p, tx, ty, force) {
      const dx = tx - p.x, dy = (ty - p.y) / PHYS.LAT;
      p.dir = Math.atan2(dy, dx); p.force = force == null ? 1 : force;
      if (Math.hypot(dx, dy) < 5) p.force *= 0.3;
    }
    // Arrive at a spot in a given number of ticks (receivers settling under a throw).
    arrive(p, tx, ty, ticks) {
      const k = 1 / (Math.max(ticks, 5) * p.accel * PHYS.GAIN), fx = (tx - p.x) * k, fy = (ty - p.y) * k / PHYS.LAT;
      p.dir = Math.atan2(fy, fx); p.force = Math.min(Math.hypot(fx, fy), 1.1);
    }
    chase(p, c) {
      const d = dist(p, c), t = clamp(d / (p.top + 0.3), 0, 75) * 0.85;
      this.seek(p, c.x + c.vx * t, clamp(c.y + c.vy * t, 0, F.W), 1.13);
    }

    // ----- AI ----------------------------------------------------------------------
    ai(p) {
      if (p.down || p.stun > 0) { p.force = 0; return; }
      if (p.eng) return p.team === 0 ? this.engaged(p) : undefined;
      if (p === this.rec[4] && this.handoff && this.carrier === this.qb) return;
      if (p.fooled > 0) { p.fooled--; p.force = 0; return; }
      const b = this.ball, c = this.carrier;
      if (b.state === 'loose') {
        if (dist(p, b) < 190) this.seek(p, b.x, b.y, 1); else p.force = 0.2;
        return;
      }
      if (p.team === 0) this.offense(p, b, c); else this.defense(p, b, c);
    }

    offense(p, b, c) {
      if (c && c.team === 1) return this.chase(p, c);
      if (p.role === 'C' || p.role === 'G' || p.role === 'T') return this.block(p);
      if (p === this.qb) { p.force = 0; return; }
      if (b.state === 'air') {
        if (p === b.target) {
          const left = b.T - b.t;
          return this.arrive(p, clamp(b.land.x, 8, F.LEN - 7), clamp(b.land.y, 7, F.W - 7), left);
        }
        return this.route(p);
      }
      if (this.runner || this.handoff) return this.leadBlock(p, c || this.qb);
      this.route(p);
    }

    route(p) {
      const r = p.route;
      if (!r) { p.force = 0; return; }
      if (p.wp < r.pts.length) {
        const w = r.pts[p.wp];
        const last = p.wp === r.pts.length - 1 && r.end === 'hook';
        this.seek(p, w.x, w.y, 1);
        if (Math.hypot(w.x - p.x, w.y - p.y) < (last ? 6 : 12)) p.wp++;
        return;
      }
      if (this.t > 250 && this.passing) {      // scramble drill: work back toward the QB's side
        const s = Math.sin(this.t * 0.02 + p.tag * 2);
        this.seek(p, clamp(this.L + (6 + p.tag * 4) * F.YD, 0, F.LEN - 20), clamp(this.qb.y + s * 110, 20, F.W - 20), 0.9);
        return;
      }
      if (r.end === 'hook') { p.force = 0; p.face = -1; return; }
      const n = r.pts.length, a = n > 1 ? r.pts[n - 2] : { x: this.L, y: r.pts[0].y }, z = r.pts[n - 1];
      const d = Math.hypot(z.x - a.x, z.y - a.y) || 1;
      let tx = p.x + (z.x - a.x) / d * 60, ty = p.y + (z.y - a.y) / d * 60;
      if (tx > F.LEN - 18) { tx = F.LEN - 18; ty = p.y + (F.MID - p.y) * 0.2; }
      ty = clamp(ty, 14, F.W - 14);
      this.seek(p, tx, ty, 1);
    }

    // Pocket shape and edge ride from the pocket-blocking mod; runs fire straight out instead.
    block(p) {
      const run = this.handoff || this.runner || this.play.type === 'draw';
      const { L, cy } = this, spec = POCKET[p.role], outside = p.role === 'T';
      if (run) {
        const c = this.carrier || this.qb;
        const m = this.nearestFree(p, 84, (d) => d.x > p.x - 14 && (d.big || this.t > 16));
        if (m) return this.seek(p, m.x + (c.x < m.x ? -5 : 4), m.y + clamp((c.y - m.y) * 0.1, -4, 4), 1.1);
        return this.seek(p, p.x + 40, p.y + clamp(c.y - p.y, -10, 10), 0.7);
      }
      const spotX = L - spec.d, spotY = cy + p.side * spec.w;
      let m = null;
      if (outside) { const e = this.dl[p.side < 0 ? 0 : 3]; if (e.free && dist(e, p) < OUTSIDE_RANGE) m = e; }
      if (!m) m = this.nearestFree(p, outside ? OUTSIDE_RANGE : INSIDE_RANGE, (d) => L - d.x > -25 && (!outside || (d.y - cy) * p.side > 8));
      if (m) {
        const q = this.qb, dx = q.x - m.x, dy = q.y - m.y, D = Math.hypot(dx, dy) || 1;
        const lead = Math.min(outside ? 14 : 5, dist(m, p) * 0.6, D) / D;
        return this.seek(p, m.x + dx * lead, m.y + dy * lead, 1.15);
      }
      const d = Math.hypot(spotX - p.x, spotY - p.y);
      this.seek(p, spotX, spotY, d < 2 ? 0 : clamp(d / 15, 0.2, 1));
    }

    leadBlock(p, c) {
      const m = this.nearestFree(p, 95, (d) => d.x > c.x - 12);
      if (m) return this.seek(p, m.x + (c.x < m.x ? -5 : 4), m.y + clamp((c.y - m.y) * 0.15, -5, 5), 1);
      this.seek(p, Math.max(c.x + 60, p.x + 20), p.y, 0.85);
    }

    nearestFree(p, r, ok) {
      let best = null, bd = r;
      for (const d of this.players) {
        if (d.team === p.team || !d.free || !ok(d)) continue;
        const e = dist(d, p);
        if (e < bd) { bd = e; best = d; }
      }
      return best;
    }

    hook(o, d) { o.eng = d; d.eng = o; o.engT = d.engT = 0; o.set('block'); d.set('block'); o.force = d.force = 0; o.face = d.x >= o.x ? 1 : -1; d.face = -o.face; this.emit('engage', { x: d.x, y: d.y }); }
    unhook(p) { const e = p.eng; p.eng = null; if (e) e.eng = null; }

    engaged(p) {                                   // called for the blocker; moves the pair
      const d = p.eng, c = this.carrier || this.qb, run = this.handoff || this.runner || this.play.type === 'draw';
      p.engT++; d.engT++;
      const { L, cy } = this;
      const slide = (q, x, y, s) => { const dx = x - q.x, dy = y - q.y, D = Math.hypot(dx, dy); if (D > 0.01) { const m = Math.min(s, D) / D; q.x += dx * m; q.y += dy * m; } };
      let hazard;
      const lineman = p.role === 'C' || p.role === 'G' || p.role === 'T';
      if (run || !lineman) {
        const push = (lineman ? 0.3 : 0.16) + (this.off.ol - this.def.def) * 0.03;
        d.x += push; slide(p, d.x - 10 * (p.x <= d.x ? 1 : -1), d.y, 1.4);
        const near = dist(d, c) < 32 && this.runner;
        hazard = p.engT < 20 ? 0 : (near ? 0.026 : lineman ? 0.006 : 0.024) + (this.def.def - this.off.ol) * 0.0012;
      } else {
        if (p.role === 'T') {
          slide(p, L - RIDE.d, cy + p.side * RIDE.w, RIDE_SPEED);
          slide(d, p.x + 2, p.y + p.side * 9, RIDE_SPEED * 2);
        } else {
          slide(p, L - POCKET[p.role].d, cy + p.side * POCKET[p.role].w, RIDE_SPEED);
          slide(d, p.x + 10, p.y, RIDE_SPEED);
        }
        hazard = this.t < this.holdTicks ? 0 : 0.022;
        if (this.t < this.holdTicks && p.engT > 50) hazard = 0.0012 + Math.max(0, this.def.def - this.off.ol) * 0.0004;
      }
      p.vx = p.vy = d.vx = d.vy = 0;
      if (this.rng() < hazard) { this.unhook(p); p.stun = 34; p.set('stagger', 34); d.vx += d.team ? -0.5 : 0.5; this.emit('shed', { x: d.x, y: d.y }); }
    }

    defense(p, b, c) {
      const { L } = this, q = this.qb;
      if (b.state === 'air') return this.breakOn(p, b);
      if (c && c.team === 1) return this.block1(p, c);
      const runLive = this.runner || this.handoff;
      if (runLive) {
        const lag = p.role[0] === 'D' ? 16 : 30 + this.diff.react;
        if (this.runT == null) this.runT = this.t;
        if (this.t - this.runT > lag || this.caughtBy) return this.pursue(p, c);
      }
      if (p.role === 'DE' || p.role === 'DT') return this.rush(p, q);
      if (p === this.blitzer) return this.seek(p, q.x, q.y, 1);
      if (this.play.type === 'draw' && p.role === 'LB' && this.t < 46) return this.seek(p, p.x + 20, this.cy + p.zone[1] * 1.6, 0.6);
      if (this.call !== 'zone' && p.man) return this.manCover(p, this.rec.find((r) => r.role === p.man));
      if (this.call !== 'zone' && p.role === 'LB') {
        const hb = this.rec[4], te = this.rec[2];
        const mark = this.blitzer ? (Math.abs(te.y - p.y) < Math.abs(hb.y - p.y) ? te : hb) : p === this.lb[0] ? hb : te;
        return this.manCover(p, mark);
      }
      this.zone(p);
    }

    // Edge rushers take a wide arc and turn the corner at the QB's depth.
    rush(p, q) {
      const depth = this.L - p.x, qd = this.L - q.x;
      if (p.role === 'DE' && depth < qd - CORNER && Math.abs(q.y - this.cy) < 60) return this.seek(p, p.x - 24, this.cy + p.side * EDGE_WIDTH, 1);
      this.seek(p, q.x + q.vx * 8, q.y + q.vy * 8, 1);
    }

    pursue(p, c) {
      if (!c) return;
      // Deep safeties keep the play in front of them until it reaches them.
      if (p.deep && c.x < p.x - 90) return this.seek(p, Math.max(p.x - 40, c.x + 70), c.y + c.vy * 20, 0.8);
      this.chase(p, c);
    }

    // Coverage reacts to where the receiver was a moment ago, so sharp cuts create real separation.
    manCover(p, r) {
      const lag = Math.round(clamp(19 - this.def.def * 1.1 + this.diff.react, 5, 32));
      p.hist = p.hist || [];
      p.hist.push([r.x, r.y, r.vx, r.vy]);
      if (p.hist.length > lag) p.hist.shift();
      const [x, y, vx, vy] = p.hist[0];
      const gap = Math.max(0, p.x - r.x), cushion = clamp(22 - this.t * 0.12, 5, 22);
      const tx = x + vx * lag * 0.9 + cushion, ty = y + vy * lag * 0.7 + (this.cy - y) * 0.03;
      if (gap > 45 && this.t < 70) return this.seek(p, p.x + (this.t > 14 ? 14 : 0), ty, 0.6);
      this.seek(p, tx, ty, 1);
    }

    zone(p) {
      let zx, zy;
      if (p.zone) { zx = this.L + p.zone[0]; zy = this.cy + p.zone[1]; }
      else if (p.role === 'CB') { zx = this.L + 190; zy = p.man === 'W1' ? 50 : F.W - 50; }
      else { zx = this.L + 100; zy = this.cy - 90; }
      let best = null, bd = 105;
      for (const r of this.rec) {
        const e = Math.hypot(r.x - zx, (r.y - zy) * 1.1);
        if (e < bd) { bd = e; best = r; }
        if (p.zone && p.deep || p.role === 'CB') if (Math.abs(r.y - zy) < 80 && r.x > zx - 60) zx = Math.max(zx, r.x + 40);
      }
      if (best) { zx = QS.lerp(zx, best.x + 14, 0.55); zy = QS.lerp(zy, best.y, 0.6); }
      this.seek(p, Math.min(zx, F.LEN - 14), zy, 0.95);
    }

    breakOn(p, b) {
      if (p.role === 'DE' || p.role === 'DT') { p.force = 0.2; return; }
      const left = b.T - b.t, d = Math.hypot(b.land.x - p.x, b.land.y - p.y);
      const react = 11 + this.diff.react * 0.6 - this.def.def * 0.4;
      if (b.t < react) return this.call !== 'zone' && p.man ? this.manCover(p, this.rec.find((r) => r.role === p.man)) : undefined;
      if (d < Math.max(110, left * p.top * 1.25)) return d < left * p.top * 0.8 ? this.arrive(p, b.land.x + 4, b.land.y, left) : this.seek(p, b.land.x, b.land.y, 1);
      if (b.target) return this.chase(p, b.target);
      p.force = 0.3;
    }

    block1(p, c) {                                  // interception return: defenders block ahead
      const m = this.nearestFree(p, 60, (o) => o.x < c.x + 12);
      if (m) return this.seek(p, m.x, m.y, 0.9);
      this.seek(p, c.x - 50, p.y, 0.7);
    }

    returnAI(c) {
      c.face = -1;
      let my = 0, near = null, nd = 90;
      for (const o of this.players) if (!o.team && o.free) { const d = dist(o, c); if (o.x < c.x + 14 && d < nd) { nd = d; near = o; } }
      if (near) my = c.y > near.y ? 0.8 : -0.8;
      if (c.y < 30) my = Math.max(my, 0.5); if (c.y > F.W - 30) my = Math.min(my, -0.5);
      c.dir = Math.atan2(my, -1); c.force = 0.95;
      if (c.hold <= 0) c.set('run');
    }

    // ----- motion ------------------------------------------------------------------
    move() {
      for (const p of this.players) {
        if (p.juke > 0) p.juke--; if (p.spin > 0) p.spin--; if (p.stut > 0) p.stut--;
        if (p.cd > 0) p.cd--; if (p.hold > 0) p.hold--; if (p.burst > 0) p.burst--;
        if (p.stun > 0 && --p.stun === 0 && p.anim === 'fall') p.set('idle');
        if (p.eng) continue;
        const f = p.down || p.stun > 0 ? 0 : p.force;
        p.vx = (p.vx + Math.cos(p.dir) * f * p.accel) * PHYS.DAMP;
        p.vy = (p.vy + Math.sin(p.dir) * f * p.accel * PHYS.LAT) * PHYS.DAMP;
        if (p.down) { p.vx *= 0.93; p.vy *= 0.93; }
        p.x += p.vx; p.y += p.vy;
        if (p.z > 0 || p.vz > 0) { p.z += p.vz; p.vz -= 0.075; if (p.z <= 0) { p.z = 0; p.vz = 0; } }
      }
      if (this.carrier && this.state === 'live') this.fatigue(this.carrier);
      // Keep bodies from overlapping.
      const P = this.players;
      for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) {
        const a = P[i], b = P[j];
        if (a.eng === b || a.down || b.down) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        if (dx > 9 || dx < -9 || dy > 9 || dy < -9) continue;
        const d = Math.hypot(dx, dy);
        if (d < 9 && d > 0.01) { const k = (9 - d) * 0.25 / d; a.x -= dx * k; a.y -= dy * k; b.x += dx * k; b.y += dy * k; }
      }
    }

    moveBall() {
      const b = this.ball;
      if (b.state === 'held' && b.holder) { b.x = b.holder.x + b.holder.face * 4; b.y = b.holder.y; b.z = b.holder.z + 11; return; }
      if (b.state === 'air') {
        b.t++; b.x += b.vx; b.y += b.vy; b.z += b.vz; b.vz -= PHYS.GRAV;
        if (b.z <= 0) { b.z = 0; b.state = 'loose'; b.vz = 0.8; b.vx *= 0.35; b.vy *= 0.35; this.emit('bounce', { x: b.x, y: b.y }); if (this.state === 'live') this.end('incomplete', this.L); }
        return;
      }
      if (b.state === 'loose') {
        b.x += b.vx; b.y += b.vy; b.z += b.vz; b.vz -= 0.09;
        if (b.z <= 0) { b.z = 0; b.vz = b.vz < -0.4 ? -b.vz * 0.5 : 0; b.vx *= 0.82; b.vy = b.vy * 0.82 + (b.vz ? (this.rng() - 0.5) * 0.5 : 0); }
      }
    }

    // ----- contacts ----------------------------------------------------------------
    contacts() {
      const b = this.ball, P = this.players;
      if (b.state === 'air') this.catches(b);
      if (this.state !== 'live') return;
      if (b.state === 'loose' && b.live) return this.recover(b);
      const c = this.carrier;
      // Blocks lock up on contact.
      const blockers = c && c.team === 1 ? 1 : 0;
      for (const o of P) {
        if (o.team !== blockers || !o.free || o === c || o === this.qb) continue;
        const lineman = o.role === 'C' || o.role === 'G' || o.role === 'T';
        if (!blockers && !lineman && !(this.runner || this.handoff) || (b.state === 'air' && !lineman)) continue;
        if (!lineman && !blockers && c && o.x < c.x - 30) continue;
        for (const d of P) {
          if (d.team === blockers || !d.free || (o.last === d && this.t - o.lastT < 40)) continue;
          if (dist(o, d) < 12.5) { this.hook(blockers ? d : o, blockers ? o : d); o.last = d; o.lastT = this.t; break; }
        }
      }
      if (!c || c.down) return;
      if (c.dive && c.z <= 0 && c.vz === 0) { c.down = true; this.emit('ground', { x: c.x, y: c.y }); return this.end('dive', c.x + 6); }
      for (const d of P) {
        if (d.team === c.team || d.down || d.stun > 0) continue;
        const e = Math.hypot(d.x - c.x, (d.y - c.y) * 0.85);
        if (d.eng) { if (e < 11 && this.rng() < 0.012 && !c.spin) { this.unhook(d); this.tackle(d, c); return; } continue; }
        if (e < 11.5 && this.tryTackle(d, c)) return;
      }
    }

    tryTackle(d, c) {
      const o = this.off, D = this.def;
      if (c.dive) { this.tackle(d, c); return true; }
      let pr = c.team ? 0.7 : 0.84 + (D.def - 5) * 0.016 - (c === this.qb ? 0.02 : 0.013 * (c.role === 'HB' ? o.rb : o.wr * 0.6));
      if (c.juke > 0) pr -= 0.5; if (c.spin > 0) pr -= 0.55; if (c.stut > 0) pr -= 0.22;
      if (this.hot && !c.team) pr -= 0.12;
      if (c.gang && this.t - c.gang < 30) pr += 0.18;
      c.gang = this.t;
      if (this.rng() < pr) { this.tackle(d, c); return true; }
      d.stun = 52; d.set('fall', 52); d.vx = c.vx * 0.3; d.vy += (d.y > c.y ? 1 : -1) * 0.8;
      c.vx *= 0.8; c.burst = 30; this.broken = (this.broken || 0) + (c.team ? 0 : 1);
      this.emit('broken', { x: c.x, y: c.y, user: !c.team });
      return false;
    }

    tackle(d, c) {
      const pow = Math.hypot(d.vx - c.vx, d.vy - c.vy);
      c.down = true; c.z = 0; c.set('fall', 999); d.set('dive', 999); d.down = true; d.z = 0;
      c.vx = c.vx * 0.55 + d.vx * 0.35; c.vy = c.vy * 0.5 + d.vy * 0.4;
      const sack = c === this.qb && !this.runner && c.x < this.L;
      this.emit('hit', { x: c.x, y: c.y, pow, sack });
      const slick = this.wx.slick * 0.012;
      if (!c.team && this.rng() < (sack ? 0.05 : 0.014) * this.diff.ints + slick) {
        const b = this.ball; b.state = 'loose'; b.live = true; b.holder = null; b.t = 0;
        b.vx = d.vx * 0.5 + this.rng.range(-1, 1); b.vy = this.rng.range(-1.2, 1.2); b.vz = 1.4;
        this.fumbler = c; this.emit('fumble', { x: c.x, y: c.y }); return;
      }
      this.end(sack ? 'sack' : 'tackle', c.x + (c.team ? -3 : 3));
    }

    recover(b) {
      if (++b.t < 22) return;
      if (b.y < 0 || b.y > F.W || b.x < 0 || b.x > F.LEN) return this.end('oob', b.x);
      for (const p of this.players) if (p.free && b.z < 9 && dist(p, b) < 10) {
        b.live = false; this.give(p); p.down = true; p.set('dive', 999);
        if (p.team) return this.end('fumble', b.x);
        return this.end('recovered', b.x);
      }
      if (b.t > 420) this.end('recovered', b.x);
    }

    catches(b) {
      if (b.t < 7 || b.z > 32) return;
      const near = [];
      for (const p of this.players) {
        if (p.down || p.stun > 0 || p.tried === b.id || p.big && !p.tag || p === this.qb) continue;
        const e = Math.hypot(p.x - b.x, (p.y - b.y) * 0.9);
        if (e < (p === b.target ? 15 : 12) && b.z < (p === b.target ? 31 : REACH)) near.push([e - (p.team ? 0 : 1.5), p]);
      }
      if (!near.length) return;
      near.sort((a, c) => a[0] - c[0]);
      for (const [, p] of near) {
        // A receiver still closing on a catchable ball waits for his best moment.
        if (!p.team && b.t < b.T - 5 && b.z > 20) continue;
        p.tried = b.id;
        if (p.z <= 0 && b.z > 17) p.vz = 0.9;
        p.set('catch', 16);
        if (p.team === 0) {
          let pr = 0.86 + 0.016 * this.off.wr - this.wx.slick * 0.06 + (this.hot ? 0.1 : 0), cover = 0;
          for (const d of this.players) if (d.team && d.free) { const e = dist(d, p); if (e < 19) cover += 0.24 * (1 - e / 38); }
          pr -= Math.min(cover, 0.42);
          if (b.bullet && b.t < 24) pr -= 0.12;
          if (this.rng() < pr) return this.caught(p, b);
          this.deflect(b, p); this.emit('drop', { x: b.x, y: b.y }); return;
        }
        const mine = b.target && dist(b.target, b) < dist(p, b) + 2;
        const pi = (mine ? 0.05 : 0.2) * (0.7 + this.def.def * 0.06) * this.diff.ints * (b.bullet ? 0.7 : 1);
        const r = this.rng();
        if (r < pi) return this.picked(p, b);
        if (r < pi + (mine ? 0.26 : 0.42)) { this.deflect(b, p); this.emit('swat', { x: b.x, y: b.y }); return; }
      }
    }
    deflect(b, p) { b.vx = p.vx * 0.3 + this.rng.range(-0.6, 0.6); b.vy = this.rng.range(-0.8, 0.8); b.vz = 0.7; b.land = { x: b.x, y: b.y }; for (const q of this.players) q.tried = b.id; b.T = b.t; b.tipped = true; }

    caught(p, b) {
      const out = p.y < 1 || p.y > F.W - 1 || p.x > F.LEN;
      if (out) { this.deflect(b, p); return; }
      this.give(p); this.caughtBy = p; this.runner = true; this.catchX = p.x;
      this.setEnergy(p, 1); p.cd = 0; p.burst = 8;
      this.emit('catch', { x: p.x, y: p.y, z: b.z, tag: p.tag, d: p.x - this.L });
    }
    picked(p, b) {
      this.give(p); this.runner = true; this.intX = p.x;
      for (const q of this.players) if (q.eng) this.unhook(q);
      this.emit('int', { x: p.x, y: p.y });
    }

    bounds() {
      const c = this.carrier;
      if (!c || this.state !== 'live') return;
      if (c.team === 0) {
        if (c.x + 6 >= F.GOAL && c.y > 0 && c.y < F.W) { c.dive = 0; c.set('cele', 999); return this.end('td', F.GOAL); }
      } else if (c.x - 6 <= F.EZ) { c.set('cele', 999); return this.end('pick6', F.EZ); }
      if (c.y < 0 || c.y > F.W || c.x < 0 || c.x > F.LEN) {
        this.end(c.team ? 'int' : c === this.qb && !this.runner ? 'sackoob' : 'oob', c.x);
      }
    }

    end(type, x) {
      if (this.state === 'dead') return;
      this.state = 'dead'; this.deadT = 0; this.aiming = null; this.throwCmd = null;
      let t = type;
      if (type === 'sackoob') t = 'oob';
      const c = this.carrier;
      if (c && c.team === 1 && (type === 'tackle' || type === 'dive')) t = 'int';
      const pass = this.thrown, done = !!this.caughtBy;
      if ((t === 'tackle' || t === 'oob' || t === 'sack' || t === 'dive' || t === 'recovered') && x <= F.EZ) t = 'safety';
      const spot = clamp(x, 0, F.LEN);
      this.result = {
        type: t, x: spot, y: clamp(this.ball.y, 0, F.W), yards: (Math.min(spot, F.GOAL) - this.L) / F.YD, pass, complete: done,
        rusher: pass ? null : c ? c.role : null, target: this.caughtBy ? this.caughtBy.tag : null, broken: this.broken || 0,
        stop: t !== 'tackle' && t !== 'sack' && t !== 'dive' && t !== 'recovered', ticks: this.t, sack: type === 'sack' || type === 'sackoob', qbRun: !pass && c === this.qb && this.runner,
      };
      const winners = t === 'td' || (t !== 'int' && t !== 'pick6' && t !== 'fumble' && t !== 'incomplete' && t !== 'sack' && this.result.yards >= 15) ? 0 : t === 'pick6' || t === 'int' || t === 'fumble' || t === 'sack' ? 1 : -1;
      for (const p of this.players) if (p.team === winners && !p.down) { p.wantCele = true; }
      this.emit('end', { result: this.result });
    }

    // ----- animation ---------------------------------------------------------------
    // Stride rate from the original mod: 8 frames per unit of speed, capped at 20 fps.
    animate() {
      for (const p of this.players) {
        const s = Math.hypot(p.vx, p.vy);
        if (this.state === 'pre') { p.ph += 0.06; continue; }
        if (!p.down && p.hold <= 0 && !p.eng) {
          const mine = p === this.carrier;
          if (this.state === 'dead' && p.wantCele && this.deadT > 14) p.set('cele');
          else if (p.anim === 'cele' && this.state === 'dead') { /* keep celebrating */ }
          else if (!mine || this.state === 'dead') {
            if (s > 0.22) { p.set('run'); if (Math.abs(p.vx) > 0.2) p.face = p.vx > 0 ? 1 : -1; } else p.set(p === this.qb && mine ? 'ready' : 'idle');
          }
        }
        p.ph += p.anim === 'run' ? Math.min(s * 8, 20) / 60 : p.anim === 'back' ? 0.16 : p.anim === 'block' ? 0.13 : p.anim === 'throw' ? 0.3 : p.anim === 'spin' ? 0.38 : p.anim === 'fall' ? 0.24 : p.anim === 'cele' ? 0.16 : p.anim === 'juke' ? 0.2 : p.anim === 'dive' ? 0.2 : 0.09;
      }
    }

    // ----- autopilot (menu backdrop and automated tests) ------------------------------
    think() {
      const I = this.input, q = this.qb, c = this.carrier, bot = this.bot;
      I.mx = I.my = 0;
      if (!c || c.team) return;
      if (this.passing) {
        if (this.play.type === 'draw') { if (this.t > 18) I.mx = 1; return; }
        const near = this.pressure();
        if (this.t > 42 && this.t % 6 === 0) {
          let best = null, bs = -1e9;
          for (const r of this.rec) {
            const at = this.lead(r), T = this.flight(Math.hypot(at.x - q.x, at.y - q.y));
            let open = 90;
            for (const d of this.players) if (d.team && !d.down) open = Math.min(open, Math.hypot(d.x + d.vx * T * 0.7 - at.x, d.y + d.vy * T * 0.7 - at.y));
            const s = open + clamp((at.x - this.first) / F.YD, -12, 14) * 1.3;
            if (s > bs && Math.hypot(at.x - q.x, at.y - q.y) < this.maxRange()) { bs = s; best = r; bot.open = open; }
          }
          const need = near < 40 ? 20 : 66 - this.t * 0.17;
          if (best && bs > need) this.throwTo(best.tag, false);
          else if (this.t > 270) this.throwAt(this.L + 160, -30, false);
        }
        if (near < 46) {
          let ax = 0, ay = 0;
          for (const d of this.players) if (d.team && d.free) { const e = dist(d, q); if (e < 80) { ax += (q.x - d.x) / e; ay += (q.y - d.y) / e; } }
          const m = Math.hypot(ax, ay) || 1; I.mx = ax / m; I.my = ay / m;
          if (this.t > 130) I.mx = Math.max(I.mx, 0.7);
          if (near < 17 && this.rng() < 0.2) I.spin = true;
        }
        return;
      }
      if (this.t % 5 === 0) {
        let bestY = 0, bs = -1e9;
        for (const my of [-1, -0.5, 0, 0.5, 1]) {
          let s = -Math.abs(my) * 5 + (c.y + my * 60 < 12 || c.y + my * 60 > F.W - 12 ? -50 : 0);
          for (const d of this.players) if (d.team && !d.down && d.x > c.x - 16) { const e = Math.hypot(d.x - (c.x + 55), d.y - (c.y + my * 42)); if (e < 80) s -= (80 - e) * (d.eng ? 0.4 : 1); }
          if (s > bs) { bs = s; bestY = my; }
        }
        bot.my = bestY;
      }
      I.my = this.handoff && c.x < this.L ? 0 : bot.my; I.mx = 1;
      for (const d of this.players) if (d.team && d.free && c.cd <= 0) {
        const e = dist(d, c);
        if (e < 25 && d.x > c.x - 6 && this.rng() < 0.12) { if (this.rng() < 0.65) I.juke = d.y > c.y ? -1 : 1; else I.spin = true; }
      }
      if (c.x > F.GOAL - 34 && c.x < F.GOAL - 8) for (const d of this.players) if (d.team && d.free && dist(d, c) < 22) I.dive = true;
    }
  }

  QS.LOOPED = LOOPED;
  QS.Play = Play;
  QS.TAU = TAU;
})(globalThis.QS);
