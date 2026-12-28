// The stadium: sky, skyline, crowd, boards and turf. Built once per game into canvases, then blitted.
(function (QS) {
  'use strict';
  const { F } = QS;
  const H = 360, TOP = 118, KY = 0.62, PADX = 260;
  QS.VIEW = { H, TOP, KY };

  // sky top/bottom, crowd light, grade: tint, lift, saturation, contrast, glow; shadow offset
  const LOOK = {
    day:   { sky: ['#3f93c9', '#cfe9e4'], hill: '#7fb0b8', city: '#9cc3c9', lamp: 0,    tint: [1.04, 1.01, 0.94], lift: [0.0, 0.005, 0.02], sat: 1.12, con: 1.05, glow: 0.7, sh: [5, 0.32], dim: 1 },
    dusk:  { sky: ['#4a2f6b', '#ffa45c'], hill: '#8a4a5e', city: '#5b3558', lamp: 0.55, tint: [1.1, 0.95, 0.86], lift: [0.03, 0.0, 0.035], sat: 1.15, con: 1.08, glow: 1.0, sh: [13, 0.36], dim: 0.9 },
    night: { sky: ['#0a1024', '#2b3a63'], hill: '#141c38', city: '#1b2547', lamp: 1,    tint: [0.98, 1.0, 1.06], lift: [0.0, 0.004, 0.025], sat: 1.1, con: 1.14, glow: 1.2, sh: [3, 0.4], dim: 0.82 },
    rain:  { sky: ['#28333d', '#64757c'], hill: '#3d4c53', city: '#48575e', lamp: 0.9,  tint: [0.9, 0.98, 1.03], lift: [0.0, 0.012, 0.025], sat: 0.86, con: 1.08, glow: 1.15, sh: [2, 0.25], dim: 0.75 },
    snow:  { sky: ['#8896a6', '#d9dfe2'], hill: '#a5b2bd', city: '#94a3b0', lamp: 0.6,  tint: [0.98, 1.0, 1.05], lift: [0.012, 0.014, 0.03], sat: 0.92, con: 1.02, glow: 0.9, sh: [3, 0.22], dim: 0.9 },
  };
  QS.LOOK = LOOK;

  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = h; c.getContext('2d', { willReadFrequently: true }); return c; };

  class Stadium {
    constructor(home, weather, seed) {
      this.home = home; this.weather = weather; this.look = LOOK[weather] || LOOK.day;
      this.rng = QS.makeRng(seed || 7); this.cheer = 0.2; this.t = 0;
      this.board = ''; this.boardT = 0;
      this.buildField(); this.buildSky(); this.buildCrowd(); this.buildLamp(); this.strips = new Map();
    }

    buildField() {
      const w = F.LEN + PADX * 2, h = H - TOP + 22, c = mk(w, h), g = c.getContext('2d'), r = this.rng;
      const snow = this.weather === 'snow', wet = this.weather === 'rain', y0 = 22, fh = Math.round(F.W * KY);
      const px = (x) => PADX + x, py = (y) => y0 + y * KY;
      const A = snow ? '#c4d3d2' : wet ? '#2f6b3f' : '#4c9440', B = snow ? '#b4c7c4' : wet ? '#296038' : '#448939', edge = snow ? '#a9bbb6' : wet ? '#24532f' : '#377334';
      g.fillStyle = edge; g.fillRect(0, 0, w, h);
      for (let i = -PADX; i < F.LEN + PADX; i += 100) { g.fillStyle = Math.floor(i / 100) % 2 ? A : B; g.fillRect(px(i), y0, 100, fh); }
      // Mottled blades, denser in the light stripes.
      for (let i = 0; i < 26000; i++) {
        const x = r() * w | 0, y = r() * h | 0;
        g.fillStyle = r() < 0.5 ? 'rgba(255,255,220,.07)' : 'rgba(0,20,10,.09)'; g.fillRect(x, y, r() < 0.3 ? 2 : 1, 1);
      }
      // End zones.
      const T = this.home, ez = (x, flip) => {
        g.fillStyle = T.jersey; g.globalAlpha = snow ? 0.55 : 0.86; g.fillRect(px(x), y0, F.EZ, fh);
        g.fillStyle = QS.shade(T.jersey, 0.82); for (let k = 0; k < 10; k += 2) g.fillRect(px(x) + k * 20, y0, 20, fh);
        g.globalAlpha = 1;
        const name = T.name.toUpperCase(), k = 3, tw = QS.textWidth(name, k);
        const o = mk(tw + 6, 27), og = o.getContext('2d'); QS.pixText(og, name, 3, 3, QS.shade(T.jersey, 0.5), k); QS.pixText(og, name, 1, 1, T.trim, k);
        g.save(); g.translate(px(x) + F.EZ / 2, y0 + fh / 2); g.rotate(flip ? Math.PI / 2 : -Math.PI / 2); g.imageSmoothingEnabled = false; g.scale(Math.min(1, (fh - 16) / tw), 1.5); g.drawImage(o, -tw / 2, -12); g.restore();
      };
      ez(0, false); ez(F.GOAL, true);
      // Midfield mark: a football seen from above, laces and all.
      const mx = px(F.LEN / 2), my = py(F.MID);
      g.globalAlpha = 0.8; g.fillStyle = T.jersey; g.beginPath(); g.ellipse(mx, my, 64, 33, 0, 0, 7); g.fill();
      g.strokeStyle = T.trim; g.lineWidth = 3; g.stroke();
      QS.pixText(g, T.id, mx - QS.textWidth(T.id, 4) / 2 + 2, my - 13, T.trim, 4); g.globalAlpha = 1;
      // Lines.
      const white = snow ? 'rgba(74,104,140,.62)' : 'rgba(250,248,235,.86)';
      g.fillStyle = white;
      for (let yd = 0; yd <= 100; yd++) {
        const x = px(F.EZ + yd * F.YD);
        if (yd % 5 === 0) g.fillRect(x - 1, y0, 2, fh);
        else for (const y of [2, 116, 228, F.W - 10]) g.fillRect(x, Math.round(py(y)), 1, 5);
        if (yd % 10 === 0 && yd > 0 && yd < 100) {
          const n = String(yd <= 50 ? yd : 100 - yd);
          for (const y of [44, F.W - 74]) { QS.pixText(g, n[0], x - 17, Math.round(py(y)), white, 2); QS.pixText(g, n[1], x + 5, Math.round(py(y)), white, 2); g.fillStyle = white; if (yd !== 50) { const s = yd < 50 ? -1 : 1; for (let q = 0; q < 4; q++) g.fillRect(x + s * (24 + q), Math.round(py(y)) + 4 + q, 1, 8 - q * 2); } }
        }
      }
      g.fillRect(px(0) - 4, y0 - 4, F.LEN + 8, 4); g.fillRect(px(0) - 4, y0 + fh, F.LEN + 8, 4); g.fillRect(px(0) - 4, y0, 4, fh); g.fillRect(px(F.LEN), y0, 4, fh);
      // Snow drifts and puddles.
      if (snow) for (let i = 0; i < 200; i++) { g.fillStyle = 'rgba(255,255,255,.16)'; const s = r.range(8, 46); g.beginPath(); g.ellipse(r() * w, y0 + r() * h, s, s * 0.28, 0, 0, 7); g.fill(); }
      if (wet) for (let i = 0; i < 70; i++) { g.fillStyle = 'rgba(150,190,205,.16)'; const s = r.range(8, 34); g.beginPath(); g.ellipse(r() * w, y0 + r() * fh, s, s * 0.22, 0, 0, 7); g.fill(); }
      this.field = c; this.fg = g; this.fy = TOP - y0;
      this.decals = 0;
    }

    // Permanent marks: divots, slush trails, skids. They stay for the whole game.
    scuff(x, y, big) {
      if (this.decals > 9000) return;
      this.decals++;
      const g = this.fg, r = this.rng, X = PADX + x, Y = 22 + y * KY;
      g.fillStyle = this.weather === 'snow' ? 'rgba(92,128,104,.30)' : this.weather === 'rain' ? 'rgba(62,44,26,.34)' : 'rgba(70,52,24,.22)';
      if (big) for (let i = 0; i < 9; i++) g.fillRect(X + r.range(-9, 9) | 0, Y + r.range(-3, 3) | 0, r.int(1, 4), 1); else g.fillRect(X | 0, Y | 0, 2, 1);
    }

    buildSky() {
      const L = this.look, w = 1400, c = mk(w, 100), g = c.getContext('2d'), r = this.rng;
      const a = L.sky[0], b = L.sky[1], bands = 14;
      const mix = (t) => { const p = (h, i) => parseInt(h.substr(1 + i * 2, 2), 16); return `rgb(${[0, 1, 2].map((i) => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t)).join()})`; };
      for (let i = 0; i < bands; i++) { g.fillStyle = mix(i / (bands - 1)); g.fillRect(0, i * 7, w, 8); if (i) for (let x = i % 2; x < w; x += 2) g.fillRect(x, i * 7 - 1, 1, 1); }
      if (this.weather === 'night') for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,255,255,${r.range(0.2, 0.9)})`; g.fillRect(r() * w | 0, r() * 60 | 0, 1, 1); }
      if (this.weather === 'dusk') { g.fillStyle = '#ffd98a'; g.beginPath(); g.arc(520, 70, 17, 0, 7); g.fill(); }
      if (this.weather === 'night') { g.fillStyle = '#e8ecff'; g.beginPath(); g.arc(450, 24, 9, 0, 7); g.fill(); g.fillStyle = L.sky[0]; g.beginPath(); g.arc(454, 21, 8, 0, 7); g.fill(); }
      g.fillStyle = this.weather === 'day' ? 'rgba(255,255,255,.75)' : 'rgba(255,220,220,.16)';
      for (let i = 0; i < 16; i++) { const x = r() * w, y = r.range(8, 46); for (let k = 0; k < 6; k++) { const s = r.range(8, 22); g.fillRect(x + r.range(-24, 24) | 0, y + r.range(-3, 3) | 0, s | 0, r.int(2, 5)); } }
      g.fillStyle = L.hill; for (let x = 0; x < w; x++) { const y = 66 + Math.sin(x * 0.011) * 9 + Math.sin(x * 0.031) * 4; g.fillRect(x, y | 0, 1, 100); }
      for (let x = 0; x < w;) { const bw = r.int(10, 30), bh = r.int(14, 50); g.fillStyle = L.city; g.fillRect(x, 92 - bh, bw, bh + 8); if (r() < 0.3) g.fillRect(x + bw / 2 | 0, 92 - bh - 8, 1, 8);
        if (L.lamp > 0.3) for (let y = 95 - bh; y < 90; y += 4) for (let k = 2; k < bw - 2; k += 3) if (r() < 0.35) { g.fillStyle = r() < 0.7 ? '#ffd98a' : '#bfe3ff'; g.fillRect(x + k, y, 1, 2); }
        x += bw + r.int(0, 9); }
      this.sky = c;
    }

    // Two poses of a 640px crowd tile: seated and arms up. Columns bob between them.
    buildCrowd() {
      const w = 640, h = 74, r = this.rng, L = this.look, T = this.home;
      const cols = [T.jersey, T.jersey, T.jersey, T.trim, T.helmet, '#d9d3c4', '#4d5563', '#8d5a4a', '#c9b38a'];
      const skins = ['#f0c39a', '#c98d5e', '#8d5a3a', '#5b3826'], seats = [];
      for (let row = 0; row < 11; row++) for (let x = 1 + (row % 2) * 2; x < w; x += 5) if (r() < 0.93) seats.push([x + r.int(0, 1), row, QS.shade(r.pick(cols), (0.5 + row * 0.055) * L.dim), QS.shade(r.pick(skins), (0.6 + row * 0.045) * L.dim), r()]);
      const make = (up) => {
        const c = mk(w, h), g = c.getContext('2d');
        g.fillStyle = QS.shade('#3b3b46', L.dim * 0.8); g.fillRect(0, 0, w, h);
        for (let row = 0; row < 11; row++) { g.fillStyle = QS.shade('#4a4a57', (0.5 + row * 0.05) * L.dim); g.fillRect(0, 6 + row * 6, w, 2); }
        for (const [x, row, col, sk, q] of seats) {
          const y = 3 + row * 6 - (up ? 1 : 0);
          g.fillStyle = col; g.fillRect(x, y + 3, 4, 4); g.fillStyle = sk; g.fillRect(x + 1, y, 2, 3);
          if (up && q < 0.75) { g.fillRect(x - 1, y - 1, 1, 4); g.fillRect(x + 4, y - 1, 1, 4); if (q < 0.1) { g.fillStyle = T.trim; g.fillRect(x - 2, y - 5, 7, 4); } }
        }
        for (let x = 0; x < w; x += 160) { g.fillStyle = QS.shade('#6a6a76', L.dim * 0.8); g.fillRect(x, 0, 6, h); for (let y = 2; y < h; y += 4) { g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x, y, 6, 1); } }
        return c;
      };
      this.crowd = [make(false), make(true)];
    }

    buildLamp() {
      const c = this.lamp = mk(74, 74), g = c.getContext('2d'), k = this.look.lamp, gr = g.createRadialGradient(37, 37, 0, 37, 37, 37);
      gr.addColorStop(0, `rgba(255,246,214,${0.75 * k})`); gr.addColorStop(0.25, `rgba(255,240,200,${0.2 * k})`); gr.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = gr; g.fillRect(0, 0, 74, 74);
    }
    // Ribbon messages are drawn once and then scrolled as an image.
    strip(msg, col) {
      const key = msg + col; let c = this.strips.get(key); if (c) return c;
      if (this.strips.size > 12) this.strips.clear();
      c = mk(msg.length * 7, 7); QS.pixText(c.getContext('2d'), msg, 0, 0, col, 1); this.strips.set(key, c); return c;
    }

    step(dt) { this.t += dt; this.cheer += ((this.want || 0.2) - this.cheer) * 0.03; if (this.boardT > 0) this.boardT -= dt; }
    say(text, secs) { this.board = text; this.boardT = secs || 3; }

    // cam = left edge in world units. g = scene, e = light layer (half resolution, additive).
    draw(g, e, cam, W, info) {
      const L = this.look, t = this.t;
      g.drawImage(this.sky, Math.round(QS.clamp(80 + cam * 0.12, 0, 1400 - W)), 0, W, 100, 0, -8, W, 100);
      // Floodlight towers behind the stands.
      for (let i = -1; i < 9; i++) {
        const x = Math.round(i * 330 + 60 - cam * 0.55);
        if (x < -80 || x > W + 80) continue;
        g.fillStyle = QS.shade('#59606b', L.dim * 0.8); g.fillRect(x - 2, 8, 4, 50); g.fillRect(x - 17, 4, 34, 13);
        for (let r = 0; r < 2; r++) for (let k = 0; k < 6; k++) { g.fillStyle = L.lamp > 0.2 ? '#fffbe6' : '#c8d3d6'; g.fillRect(x - 15 + k * 5, 6 + r * 5, 4, 4); }
        if (L.lamp > 0.2) {
          e.drawImage(this.lamp, x - 74, -64, 148, 148);
          e.fillStyle = `rgba(255,248,220,${0.035 * L.lamp})`; e.beginPath(); e.moveTo(x - 14, 14); e.lineTo(x + 14, 14); e.lineTo(x + 170, H); e.lineTo(x - 110, H); e.fill();
        }
      }
      // Stands: a wave of 20px columns.
      const off = ((cam * 0.92) % 640 + 640) % 640, c = this.cheer;
      for (let x = 0; x < W; x += 20) {
        const u = off + x, sx = u % 640, wave = Math.sin(t * (2 + c * 7) - u * 0.021) + Math.sin(t * 5.1 + (u / 20 | 0) * 2.4) * 0.6;
        const up = wave > 1.25 - c * 1.7, bob = up ? Math.round(Math.abs(Math.sin(t * 9 + u)) * 2 * c) : 0;
        const w1 = Math.min(20, 640 - sx);
        g.drawImage(this.crowd[up ? 1 : 0], sx, 0, w1, 74, x, 26 - bob, w1, 74);
        if (w1 < 20) g.drawImage(this.crowd[up ? 1 : 0], 0, 0, 20 - w1, 74, x + w1, 26 - bob, 20 - w1, 74);
      }
      if (c > 0.3 && !QS.calm) for (let i = 0; i < c * 3; i++) if (Math.random() < 0.3) { const x = Math.random() * W, y = 30 + Math.random() * 50; g.fillStyle = '#fff'; g.fillRect(x | 0, y | 0, 2, 2); e.fillStyle = 'rgba(255,255,255,.8)'; e.fillRect(x - 3, y - 3, 7, 7); }
      // Ribbon board and wall.
      g.fillStyle = '#120e12'; g.fillRect(0, 88, W, 13);
      const msg = this.boardT > 0 ? `   ${this.board}   +   ${this.board}   +` : `   ${this.home.city} ${this.home.name}   +   ${info || ''}   +`, mw = msg.length * 7;
      const col = this.boardT > 0 ? '#ffd23f' : '#ff9e6b', hot = this.boardT > 0 && Math.floor(t * 6) % 2 === 0;
      const ribbon = this.strip(msg, hot ? '#ffffff' : col);
      for (let x = -((cam * 0.95 + t * 28) % mw); x < W; x += mw) g.drawImage(ribbon, Math.round(x), 91);
      e.fillStyle = this.boardT > 0 ? 'rgba(255,200,70,.22)' : 'rgba(255,140,80,.10)'; e.fillRect(0, 86, W, 17);
      g.fillStyle = QS.shade(this.home.jersey, 0.7 * L.dim); g.fillRect(0, 101, W, 9); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, 101, W, 1); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(0, 108, W, 4);
      // Turf.
      const fx = Math.round(cam) + PADX;
      g.fillStyle = '#23512b'; g.fillRect(0, 110, W, H - 110);
      g.drawImage(this.field, fx, 14, W, this.field.height - 14, 0, this.fy + 14, W, this.field.height - 14);
    }

    // Goalposts need depth: far upright behind players, near upright in front.
    post(g, cam, x, near) {
      const X = Math.round(x - cam), y0 = TOP + (F.MID - 30) * KY, y1 = TOP + (F.MID + 30) * KY, base = TOP + F.MID * KY;
      if (X < -40 || X > 960) return;
      const s = x < 100 ? -1 : 1, bar = X + s * 6;
      g.fillStyle = '#e8b51e';
      if (!near) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(X + s * 14 - 4, base - 1, 10, 3); g.fillStyle = '#b98a10'; g.fillRect(X + s * 14, base - 36, 4, 36); g.fillStyle = '#e8b51e'; g.fillRect(Math.min(bar, X + s * 14), base - 37, 10, 3); g.fillRect(bar, y0 - 38, 2, y1 - y0); g.fillRect(bar, y0 - 104, 3, 67); } else { g.fillRect(bar, y1 - 104, 3, 67); g.fillStyle = '#fff1a8'; g.fillRect(bar, y1 - 104, 1, 67); }
    }
  }
  QS.Stadium = Stadium;
})(globalThis.QS);
