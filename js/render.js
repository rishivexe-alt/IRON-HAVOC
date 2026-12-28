// Draws one frame of the game world into a 360-line scene, then hands it to the finishing pass.
(function (QS) {
  'use strict';
  const { F, clamp, lerp } = QS, { TOP, KY, H } = QS.VIEW, { S, OX, OY } = QS.SPR;

  class Renderer {
    constructor(canvas, set) {
      this.cv = canvas; this.set = set;
      this.scene = document.createElement('canvas'); this.light = document.createElement('canvas');
      // Both layers stay in main memory: they are uploaded as textures every frame, and a GPU-backed
      // canvas would have to be copied back first, which stalls integrated graphics.
      const cpu = { alpha: false, willReadFrequently: true };
      this.g = this.scene.getContext('2d', cpu); this.e = this.light.getContext('2d', cpu);
      try { this.post = new QS.Post(canvas); } catch (err) { console.warn('[interception] shaders unavailable, using plain drawing', err); const c = canvas.cloneNode(); canvas.replaceWith(c); this.cv = canvas = c; c.getContext('2d'); this.post = new QS.Post(c); }
      this.cam = 0; this.zoom = 1; this.zx = 0.5; this.zy = 0.45; this.quality = 1; this.slow = 0;
      this.resize();
    }
    resize() {
      const w = Math.max(2, this.cv.clientWidth), h = Math.max(2, this.cv.clientHeight);
      this.W = clamp(Math.round(H * w / h / 2) * 2, 420, 860);
      const k = Math.min(window.devicePixelRatio || 1, 2, 2200 / w) * this.quality;
      const cw = Math.round(w * k), ch = Math.round(h * k);
      if (this.cv.width !== cw || this.cv.height !== ch) { this.cv.width = cw; this.cv.height = ch; }
      if (this.scene.width !== this.W) { this.scene.width = this.W; this.scene.height = H; this.light.width = this.W / 2; this.light.height = H / 2; }
    }
    // Drop output resolution (not gameplay) when a device can't keep up.
    pace(ms) { this.slow = this.slow * 0.97 + (ms > 34 ? 0.03 : 0); if (this.slow > 0.6 && this.quality > 0.5) { this.quality -= 0.25; this.slow = 0; this.resize(); } }

    begin(look) {
      const g = this.g, e = this.e; this.look = look;
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.imageSmoothingEnabled = false;
      e.setTransform(1, 0, 0, 1, 0, 0); e.globalCompositeOperation = 'source-over'; e.fillStyle = '#000'; e.fillRect(0, 0, this.light.width, this.light.height);
      e.setTransform(0.5, 0, 0, 0.5, 0, 0); e.globalCompositeOperation = 'lighter';
    }
    end(fx) {
      const s = this.set.shake ? fx.shake : 0, R = Math.random;
      const cx = this.cam - Math.floor(this.cam);
      this.shift = [cx + (R() - 0.5) * s, (R() - 0.5) * s];
      this.zoomNow = Math.max(1.006, this.zoom + (this.set.shake ? fx.punch : 0) + s * 0.004);
      this.post.render(this.scene, this.light, { look: this.look, zoom: this.zoomNow, zc: [this.zx, 1 - this.zy], shift: this.shift, ab: this.set.shake ? fx.ab : 0, flash: this.set.flash ? fx.flash : 0, scan: this.set.crt ? 1 : 0, bloom: this.set.bloom });
    }
    toWorld(cx, cy) {
      const r = this.cv.getBoundingClientRect(), z = this.zoomNow || 1;
      const u = ((cx - r.left) / r.width - this.zx) / z + this.zx, v = ((cy - r.top) / r.height - this.zy) / z + this.zy;
      return { x: u * this.W + this.cam, y: (v * H - TOP) / KY };
    }
    follow(x, zoom, zx, zy, k) {
      const t = clamp(x, -170, F.LEN + 170 - this.W); k = k || 0.075;
      this.cam += (t - this.cam) * k; this.zoom += (zoom - this.zoom) * 0.05;
      this.zx += (clamp(zx == null ? 0.5 : zx, 0.1, 0.9) - this.zx) * 0.08; this.zy += (clamp(zy == null ? 0.5 : zy, 0.15, 0.85) - this.zy) * 0.08;
    }

    // actors: [{x,y,z,anim,ph,face,kit,skin,big,num,carry,stun}], ball: {x,y,z,show,spin}
    world(st, fx, actors, ball, o) {
      const { g, e, W } = this, cam = Math.floor(this.cam), L = this.look;
      st.draw(g, e, cam, W, o.info);
      if (o.under) o.under(g, e, cam);
      this.sideline(st, cam, false);
      actors.sort((a, b) => a.y - b.y);
      const [sl, sa] = L.sh;
      // Shadows first so nobody's shadow falls on somebody else.
      g.fillStyle = `rgba(6,12,18,${sa})`;
      for (const p of actors) {
        const x = p.x - cam, y = TOP + p.y * KY; if (x < -40 || x > W + 40) continue;
        const lie = p.anim === 'fall' && p.ph > 2 || p.anim === 'dive', w = (lie ? 13 : p.big ? 9 : 7) - Math.min(4, p.z * 0.3);
        g.beginPath(); g.ellipse(Math.round(x) + sl * 0.7, Math.round(y) + 1, w + sl * 0.7, 3, 0, 0, 7); g.fill();
        if (L.lamp > 0.8 && !lie) { g.globalAlpha = 0.4; g.beginPath(); g.ellipse(Math.round(x) - 9, Math.round(y) - 1, 10, 2, 0.2, 0, 7); g.fill(); g.beginPath(); g.ellipse(Math.round(x) + 9, Math.round(y) - 1, 10, 2, -0.2, 0, 7); g.fill(); g.globalAlpha = 1; }
      }
      if (ball && ball.show) { g.beginPath(); g.ellipse(ball.x - cam, TOP + ball.y * KY + 1, Math.max(2, 4 - ball.z * 0.01), 1.6, 0, 0, 7); g.fill(); }
      fx.drawRings(g, e, cam);
      st.post(g, cam, 0, false); st.post(g, cam, F.LEN, false);
      let postDone = false, ballDone = !(ball && ball.show);
      for (const p of actors) {
        if (!postDone && p.y > F.MID + 30) { st.post(g, cam, 0, true); st.post(g, cam, F.LEN, true); postDone = true; }
        if (!ballDone && ball.y < p.y) { this.ball(ball, cam); ballDone = true; }
        this.actor(p, cam, st.weather === 'rain');
      }
      if (!postDone) { st.post(g, cam, 0, true); st.post(g, cam, F.LEN, true); }
      if (!ballDone) this.ball(ball, cam);
      fx.draw(g, e, cam, W);
      this.sideline(st, cam, true);
      fx.weather(g, st.weather);
      if (o.over) o.over(g, e, cam);
    }

    actor(p, cam, wet) {
      const g = this.g, x = Math.round(p.x) - cam, y = Math.round(TOP + p.y * KY - p.z);
      if (x < -30 || x > this.W + 30) return;
      const f = QS.frame(p.kit, p.skin, p.big, p.carry && p.anim === 'run' ? 'runb' : p.anim, p.ph, p.face);
      if (wet) { g.save(); g.globalAlpha = 0.14; g.translate(x - OX, y + 2 + (S - (S - OY)) * 0.7); g.scale(1, -0.7); g.drawImage(f.cv, f.sx, f.sy, S, S, 0, 0, S, S); g.restore(); }
      if (p.hot) { this.e.globalAlpha = 0.5; this.e.fillStyle = '#ff7a1a'; this.e.beginPath(); this.e.ellipse(x, y - 14, 12, 19, 0, 0, 7); this.e.fill(); this.e.globalAlpha = 1; }
      g.drawImage(f.cv, f.sx, f.sy, S, S, x - OX, y - OY, S, S);
      if (p.num && !f.flat && p.anim !== 'spin') QS.tinyDigit(g, p.num, Math.round(x + f.cx) - 1, Math.round(y + f.cy) - 2, p.kit.num);
      if (p.carry) this.leather(x + f.hx, y + f.hy, 0, 0);
    }
    leather(x, y, a, z) {
      const g = this.g, c = Math.cos(a), s = Math.sin(a) * 0.8;
      for (let i = -3; i <= 3; i++) { const h = Math.abs(i) === 3 ? 1 : Math.abs(i) === 2 ? 2 : 3; g.fillStyle = '#150d0b'; g.fillRect(Math.round(x + i * c) - 1, Math.round(y + i * s) - (h >> 1) - 1, 3, h + 2); }
      for (let i = -3; i <= 3; i++) { const h = Math.abs(i) === 3 ? 1 : 2; g.fillStyle = i === -2 || i === 2 ? '#f4efe0' : i < 0 ? '#9c4f26' : '#b8602f'; g.fillRect(Math.round(x + i * c), Math.round(y + i * s) - (h >> 1), 1, h); }
    }
    ball(b, cam) {
      const x = b.x - cam, y = TOP + b.y * KY - b.z;
      if (b.trail) for (let i = 0; i < b.trail.length; i++) { const t = b.trail[i], k = (i + 1) / b.trail.length; this.g.globalAlpha = k * 0.5; this.g.fillStyle = b.hot ? (i % 2 ? '#ffb13d' : '#ff5a1f') : '#fff6dc'; const s = b.hot ? 3 : 1; this.g.fillRect(Math.round(t.x - cam), Math.round(TOP + t.y * KY - t.z), s, s); if (b.hot) { this.e.globalAlpha = k * 0.6; this.e.fillStyle = '#ff7a1a'; this.e.fillRect(t.x - cam - 3, TOP + t.y * KY - t.z - 3, 7, 7); } }
      this.g.globalAlpha = this.e.globalAlpha = 1;
      this.leather(x, y, b.ang || 0, b.z);
    }

    // Benches, coaches and photographers on both sidelines.
    sideline(st, cam, near) {
      const g = this.g, W = this.W;
      for (let i = 0; i < 46; i++) {
        const x = 420 + i * 34 + (i * 53 % 17), X = Math.round(x - cam); if (X < -30 || X > W + 30) continue;
        const bob = Math.floor(st.t * 2 + i * 1.7) % 2 && st.cheer > 0.4 ? 1 : 0;
        if (near) { if (i % 3) continue; const y = 357; g.fillStyle = '#1a1620'; g.fillRect(X - 6, y - 7 - bob, 12, 14); g.beginPath(); g.arc(X, y - 11 - bob, 5, 0, 7); g.fill(); g.fillStyle = QS.shade(st.home.jersey, 0.55); g.fillRect(X - 5, y - 6 - bob, 10, 10); g.fillStyle = QS.shade(st.home.helmet, 0.6); g.beginPath(); g.arc(X, y - 11 - bob, 4, 0, 7); g.fill(); continue; }
        if (i % 9 === 4) { g.fillStyle = '#d8d3c4'; g.fillRect(X - 12, 107, 26, 3); g.fillStyle = '#77746c'; g.fillRect(X - 10, 110, 2, 3); g.fillRect(X + 9, 110, 2, 3); continue; }
        const c = i % 7 === 0 ? '#22242c' : st.home.jersey, y = 114 - bob;
        g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(X - 3, 114, 8, 2); g.fillStyle = '#14121a'; g.fillRect(X - 3, y - 17, 7, 17);
        g.fillStyle = QS.shade(c, 0.85); g.fillRect(X - 2, y - 11, 5, 6); g.fillStyle = i % 7 ? QS.shade(st.home.helmet, 0.9) : '#c98d5e'; g.fillRect(X - 1, y - 16, 4, 4); g.fillStyle = '#d9d3c4'; g.fillRect(X - 2, y - 5, 5, 4);
      }
    }

    // Line of scrimmage and line to gain, drawn like a broadcast overlay.
    lines(g, e, cam, los, first, pulse) {
      const h = F.W * KY, a = Math.round(los - cam), b = Math.round(first - cam);
      g.fillStyle = 'rgba(70,140,255,.75)'; g.fillRect(a - 1, TOP, 2, h);
      if (first < F.GOAL) { g.fillStyle = `rgba(255,214,60,${0.7 + pulse * 0.2})`; g.fillRect(b - 1, TOP, 3, h); e.fillStyle = 'rgba(255,200,50,.16)'; e.fillRect(b - 4, TOP, 9, h); g.fillStyle = '#ff8a1f'; g.fillRect(b - 1, TOP - 14, 4, 12); g.fillRect(b - 1, TOP + h + 2, 4, 9); }
    }
    routes(g, play, cam, t) {
      for (const p of play.rec) {
        if (!p.route) continue;
        g.strokeStyle = 'rgba(255,250,230,.8)'; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.lineDashOffset = -t * 14; g.beginPath(); g.moveTo(p.x - cam, TOP + p.y * KY - 2);
        let lx = p.x, ly = p.y, x = lx, y = ly;
        for (const w of p.route.pts) { lx = x; ly = y; x = w.x; y = w.y; g.lineTo(x - cam, TOP + y * KY - 2); } g.stroke(); g.setLineDash([]);
        const an = Math.atan2((y - ly) * KY, x - lx), X = x - cam, Y = TOP + y * KY - 2; g.fillStyle = '#fffae6';
        if (p.route.end === 'hook') { g.beginPath(); g.arc(X, Y, 3, 0, 7); g.fill(); } else { g.beginPath(); g.moveTo(X + Math.cos(an) * 6, Y + Math.sin(an) * 6); g.lineTo(X + Math.cos(an + 2.4) * 6, Y + Math.sin(an + 2.4) * 6); g.lineTo(X + Math.cos(an - 2.4) * 6, Y + Math.sin(an - 2.4) * 6); g.fill(); }
      }
    }
    // Receiver badges: number plus an openness ring (green open, amber close, red covered).
    badge(g, p, cam, open, dim) {
      const X = clamp(Math.round(p.x - cam), 9, this.W - 10), Y = Math.round(TOP + p.y * KY - 41);
      g.globalAlpha = dim ? 0.85 : 0.95; g.fillStyle = '#15100f'; g.fillRect(X - 6, Y - 6, 13, 13);
      g.fillStyle = open == null ? '#fffae6' : open > 44 ? '#7dea6a' : open > 24 ? '#ffd23f' : '#ff6250'; g.fillRect(X - 5, Y - 5, 11, 11);
      const w = open == null ? 11 : clamp(Math.round(open / 60 * 11), 2, 11); g.fillStyle = '#15100f'; g.fillRect(X - 5 + w, Y + 4, 11 - w, 2);
      QS.pixText(g, p.tag, X - 2, Y - 4, '#15100f', 1); g.globalAlpha = 1;
    }
    aim(g, e, play, a, cam, t) {
      const q = play.qb, c = play.clampAim(a.x, a.y), T = play.flight(c.d, a.bullet), r = play.spread(c.d), G = QS.PHYS.GRAV;
      const vz = (13 - 24) / T + G * T / 2, n = 16;
      for (let i = 1; i <= n; i++) { const k = i / n - ((t * 1.2) % (1 / n)); if (k <= 0) continue; const tt = k * T, x = lerp(q.x, c.x, k) - cam, y = TOP + lerp(q.y, c.y, k) * KY - (24 + vz * tt - G * tt * tt / 2); g.fillStyle = a.bullet ? '#ff9e5c' : '#fffae6'; g.globalAlpha = 0.35 + k * 0.6; g.fillRect(Math.round(x), Math.round(y), 2, 2); }
      g.globalAlpha = 1; const X = c.x - cam, Y = TOP + c.y * KY, far = c.d >= play.maxRange() - 2;
      for (const k of [g, e]) { k.strokeStyle = far ? '#ff6250' : a.bullet ? '#ff9e5c' : '#ffe27a'; k.globalAlpha = k === e ? 0.4 : 1; k.lineWidth = 1.5; k.beginPath(); k.ellipse(X, Y, r, r * KY, 0, 0, 7); k.stroke(); k.globalAlpha = 1; }
      g.fillStyle = '#fff'; g.fillRect(Math.round(X) - 1, Math.round(Y) - 4, 2, 9); g.fillRect(Math.round(X) - 4, Math.round(Y) - 1, 9, 2);
    }

    // Field-goal view from behind the holder.
    kick(st, k, fx) {
      const { g, e, W } = this, cx = W / 2, hz = 152, D = k.dist, look = this.look;
      const pr = (lat, dep, h) => { const s = 330 / (dep + 7); return [cx + lat * s, hz + (4.2 - h) * s, s]; };
      g.drawImage(st.sky, 200, 0, W, 100, 0, -4, W, 100);
      const n = Math.ceil(W / 640); for (let i = 0; i <= n; i++) { g.drawImage(st.crowd[Math.floor(st.t * 3 + i) % 2 && st.cheer > 0.3 ? 1 : 0], i * 640, 62); g.drawImage(st.crowd[Math.floor(st.t * 4 + i) % 2 && st.cheer > 0.2 ? 1 : 0], i * 640 - 300, 82); }
      g.fillStyle = '#120e12'; g.fillRect(0, 142, W, 12); QS.pixText(g, st.home.city + ' ' + st.home.name, cx - QS.textWidth(st.home.city + ' ' + st.home.name, 1) / 2, 144, '#ff9e6b', 1);
      const snow = st.weather === 'snow', wet = st.weather === 'rain', A = snow ? '#c4d3d2' : wet ? '#2f6b3f' : '#4c9440', B = snow ? '#b4c7c4' : wet ? '#296038' : '#448939';
      g.fillStyle = A; g.fillRect(0, 154, W, H);
      for (let d = Math.ceil((D + 12) / 5) * 5; d > -5; d -= 5) { const y0 = Math.max(154, pr(0, d, 0)[1]), y1 = d - 5 <= -6 ? H : pr(0, d - 5, 0)[1]; g.fillStyle = (d / 5) % 2 ? A : B; if (d > D - 0.1) g.fillStyle = QS.shade(st.home.jersey, (d / 5) % 2 ? 0.95 : 0.85); g.fillRect(0, y0, W, Math.max(1, y1 - y0) + 1); g.fillStyle = 'rgba(255,252,240,.75)'; g.fillRect(0, y0, W, Math.max(1, Math.min(4, 40 / (d + 7)))); }
      if (look.lamp > 0.2) for (const x of [cx - W * 0.4, cx + W * 0.4]) { g.fillStyle = '#4a505a'; g.fillRect(x - 2, 14, 4, 60); g.fillStyle = '#fffbe6'; g.fillRect(x - 18, 8, 36, 10); e.drawImage(st.lamp, x - 90, -78, 180, 180); }
      const b = pr(0, D, 0), bar = pr(0, D, 3.4), top = pr(0, D, 13), th = Math.max(2, b[2] * 0.22);
      g.fillStyle = '#b98a10'; g.fillRect(cx - th / 2, bar[1], th, b[1] - bar[1]); g.fillStyle = '#ffcf33'; const gw = 6.2 * b[2];
      g.fillRect(cx - gw, bar[1] - th / 2, gw * 2, th); g.fillRect(cx - gw - th / 2, top[1], th, bar[1] - top[1]); g.fillRect(cx + gw - th / 2, top[1], th, bar[1] - top[1]);
      const fl = Math.round(k.wind * 3); g.fillStyle = '#ff6250'; for (const s of [-1, 1]) for (let i = 0; i < 4 + Math.abs(fl); i++) g.fillRect(cx + s * gw + Math.sign(fl || 1) * i, top[1] - 3 + Math.sin(st.t * 9 + i) * 0.8, 1, 3);
      // Kicker and holder.
      const run = k.phase === 'fly' ? 1 : 0, kit = k.kit;
      const put = (x, y, anim, ph, face, s) => { const f = QS.frame(kit, 1, 0, anim, ph, face); g.drawImage(f.cv, f.sx, f.sy, S, S, Math.round(x - OX * s), Math.round(y - OY * s), S * s, S * s); };
      put(cx + 34, 336, 'set', 0, -1, 3); if (k.phase !== 'fly') this.bigBall(cx, 318, 1, 0); put(cx - (run ? 30 : 84), 350, run ? (k.t < 20 ? 'throw' : 'idle') : 'idle', run ? 4 : st.t * 5, 1, 3);
      if (k.phase === 'fly') { const p = pr(k.lat * k.p, D * 1.12 * k.p, Math.max(0, k.h)), s = clamp(p[2] / 47, 0.12, 1); this.bigBall(p[0], p[1], s, k.t * 0.5); if (k.t < 30) { e.fillStyle = 'rgba(255,240,190,.4)'; e.beginPath(); e.arc(p[0], p[1], 16 * s, 0, 7); e.fill(); } }
      if (k.phase === 'aim' || k.phase === 'power') { const an = k.aim * 0.42, x1 = cx + Math.sin(an) * 118, y1 = 306 - Math.cos(an) * 104; g.strokeStyle = '#15100f'; g.lineWidth = 7; g.beginPath(); g.moveTo(cx, 300); g.lineTo(x1, y1); g.stroke(); g.strokeStyle = k.phase === 'aim' ? '#ffd23f' : '#fffae6'; g.lineWidth = 3; g.stroke(); g.save(); g.translate(x1, y1); g.rotate(an); g.fillStyle = g.strokeStyle; g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 5); g.lineTo(-9, 5); g.fill(); g.restore(); }
      if (k.phase === 'power') { const x = cx + 150, y = 206, h = 120; g.fillStyle = '#15100f'; g.fillRect(x - 3, y - 3, 22, h + 6); g.fillStyle = '#3a1a18'; g.fillRect(x, y, 16, h); const need = clamp(k.need, 0, 1); g.fillStyle = '#4e9d43'; g.fillRect(x, y, 16, h * (1 - need)); g.fillStyle = '#fffae6'; g.fillRect(x - 6, y + h * (1 - k.power) - 2, 28, 4); }
      fx.weather(g, st.weather);
    }
    bigBall(x, y, s, a) { const g = this.g; g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s); g.fillStyle = '#150d0b'; g.beginPath(); g.ellipse(0, 0, 9, 14, 0, 0, 7); g.fill(); g.fillStyle = '#a9562a'; g.beginPath(); g.ellipse(0, 0, 7.5, 12.5, 0, 0, 7); g.fill(); g.fillStyle = '#c9743f'; g.beginPath(); g.ellipse(-2, -2, 3.5, 8, 0, 0, 7); g.fill(); g.fillStyle = '#f4efe0'; g.fillRect(-5, -8, 10, 2); g.fillRect(-5, 6, 10, 2); g.fillRect(-1, -5, 2, 9); g.restore(); }
  }
  QS.Renderer = Renderer;
})(globalThis.QS);
