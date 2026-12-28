// Procedural pixel-art players. Each pose is a small jointed skeleton drawn into a pixel buffer,
// shaded, outlined and packed into one atlas per kit, skin tone and build. No image files.
(function (QS) {
  'use strict';
  const S = 44, OX = 22, OY = 38, PI = Math.PI;
  const hex = (h) => parseInt(h.slice(1), 16);
  const shade = (c, k) => {
    const f = (v) => Math.max(0, Math.min(255, Math.round(k < 1 ? v * k : v + (255 - v) * (k - 1))));
    return (f(c >> 16 & 255) << 16) | (f(c >> 8 & 255) << 8) | f(c & 255);
  };
  QS.shade = (h, k) => '#' + shade(hex(h), k).toString(16).padStart(6, '0');
  const SKIN = [0xf0c39a, 0xc98d5e, 0x8d5a3a, 0x5b3826];

  // Pose: near/far leg [thigh, knee flex], near/far arm [upper, elbow bend], lean, rot, hip height, width.
  const leg = (s, c) => [0.9 * s + 0.12, 0.25 + 1.35 * Math.max(0, c)];
  const runPose = (t, lean, arm) => {
    const a = t * 2 * PI, s = Math.sin(a), c = Math.cos(a);
    return { n: leg(s, c), f: leg(-s, -c), na: arm || [-1.05 * s, 1.35], fa: [1.05 * s, 1.35], lean, hip: 11.4 + Math.abs(c) * 1.4 };
  };
  const ANIMS = {
    idle: [4, (t) => ({ n: [0.16, 0.22], f: [-0.14, 0.2], na: [0.12, 0.5], fa: [-0.1, 0.5], lean: 0.08, hip: 11.4 + Math.sin(t * 2 * PI) * 0.45 })],
    set: [2, (t) => ({ n: [0.95, 1.5], f: [-0.1, 1.05], na: [0.12, 0.05], fa: [0.55, 1.2], lean: 1.02 + t * 0.06, hip: 8.6 })],
    ready: [4, (t) => ({ n: [0.3, 0.45], f: [-0.32, 0.4], na: [0.35, 1.9], fa: [0.5, 1.7], lean: 0.02, hip: 11 + Math.sin(t * 2 * PI) * 0.6 })],
    cock: [1, () => ({ n: [0.42, 0.35], f: [-0.45, 0.35], na: [-2.0, 1.5], fa: [1.35, 0.25], lean: -0.12, hip: 10.9 })],
    run: [8, (t) => runPose(t, 0.24)],
    runb: [8, (t) => runPose(t, 0.3, [0.05, 2.0])],
    back: [8, (t) => runPose(1 - t, -0.08, [0.35, 1.9])],
    throw: [5, (t) => ({ n: [0.5, 0.25], f: [-0.5, 0.45], na: [-2.2 + t * 3.6, 1.2 * (1 - t)], fa: [1.2 - t * 1.8, 0.5], lean: -0.1 + t * 0.45, hip: 10.8 })],
    catch: [2, (t) => ({ n: [0.5, 0.7], f: [-0.45, 0.5], na: [2.1 + t * 0.3, 0.35], fa: [2.35 + t * 0.2, 0.3], lean: 0.05, hip: 12 })],
    block: [4, (t) => { const s = Math.sin(t * 2 * PI) * 0.16; return { n: [0.55 + s, 0.8], f: [-0.4 - s, 0.45], na: [1.15, 0.5], fa: [1.3, 0.4], lean: 0.42, hip: 9.9 + s * 2 }; }],
    dive: [3, (t) => ({ n: [-0.2, 0.3], f: [-0.4, 0.2], na: [2.6, 0.2], fa: [2.8, 0.1], lean: 0.2, rot: 0.9 + t * 0.5, hip: 8.5 - t * 5 })],
    fall: [5, (t) => ({ n: [0.4 + t * 0.4, 0.7], f: [0.1, 0.5 + t * 0.4], na: [1.2 - t * 0.6, 0.7], fa: [-0.8 + t * 0.4, 0.3], lean: 0.1, rot: -1.62 * Math.min(1, t * 1.25), hip: 11 - 8.2 * Math.min(1, t * 1.25) })],
    cele: [6, (t) => { const s = Math.sin(t * 2 * PI); return { n: [0.15 + s * 0.3, 0.4 + Math.max(0, s) * 0.9], f: [-0.15 + s * 0.3, 0.4 + Math.max(0, -s) * 0.9], na: [2.7 + s * 0.25, 0.25], fa: [-2.7 + s * 0.25, -0.25], lean: 0, hip: 12.4 + Math.abs(s) * 2.6 }; }],
    juke: [2, (t) => ({ n: [0.75, 0.5], f: [-0.75, 0.55], na: [0.05, 2.0], fa: [-1.2, 0.6], lean: -0.2 + t * 0.3, hip: 9.4 })],
    spin: [6, (t) => ({ n: [0.35, 0.6], f: [-0.35, 0.6], na: [0.3, 2.0], fa: [-0.9 + t, 0.9], lean: 0.12, hip: 10.6, tw: Math.cos(t * 2 * PI) })],
    stagger: [2, (t) => ({ n: [0.4, 0.5], f: [-0.5, 0.6], na: [-0.9, 0.5], fa: [1.0 + t * 0.3, 0.4], lean: -0.42, hip: 10.2 })],
  };
  QS.ANIM_LIST = Object.keys(ANIMS);

  class Raster {
    constructor() { this.b = new Int32Array(S * S); }
    clear() { this.b.fill(-1); }
    px(x, y, c) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < S && y < S) this.b[y * S + x] = c; }
    box(x, y, w, c) { const o = (w - 1) / 2; for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) this.px(x - o + i, y - o + j, c); }
    line(a, b, w, c) { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 1.5)); for (let i = 0; i <= n; i++) this.box(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, w, c); }
    disc(x, y, r, c) { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (i * i + j * j <= r * r + 0.6) this.px(x + i, y + j, c); }
  }

  function drawPose(R, P, kit, skin, big) {
    const hipY = OY - P.hip, hip = [OX - P.lean * 2.5, hipY], rot = P.rot || 0, tw = P.tw == null ? 1 : P.tw;
    const cr = Math.cos(rot), sr = Math.sin(rot);
    const T = (p) => { const x = p[0] - hip[0], y = p[1] - hip[1]; return [hip[0] + x * cr - y * sr, Math.min(hip[1] + x * sr + y * cr, OY - 0.5)]; };
    const go = (p, a, l) => [p[0] + Math.sin(a) * l, p[1] + Math.cos(a) * l];
    const neck = [hip[0] + Math.sin(P.lean) * 9, hip[1] - Math.cos(P.lean) * 9];
    const sh = [neck[0], neck[1] + 1.5];
    const dir = tw < -0.3 ? -1 : 1;
    const limb = (root, [a, b], l1, l2, bend) => { const m = go(root, a, l1), e = go(m, a + bend * b, l2); return [T(root), T(m), T(e)]; };
    const drawLeg = (r, spec, k) => {
      const [a, m, e] = limb(r, spec, 5.6, 5.8, -1);
      R.line(a, m, big ? 4 : 3, shade(kit.pants, k)); R.line(m, e, big ? 3 : 2, shade(kit.sock, k));
      const f = T(go(go(go(r, spec[0], 5.6), spec[0] - spec[1], 5.8), spec[0] - spec[1] + PI / 2, 2)); R.line(e, f, 2, k < 1 ? 0x15161a : 0x2a2c33);
    };
    const drawArm = (spec, k) => {
      const [a, m, e] = limb(sh, spec, 4.6, 4.8, 1);
      R.line(a, m, big ? 4 : 3, shade(kit.jersey, k)); R.line(m, e, 2, shade(skin, k)); R.box(e[0], e[1], 2, shade(kit.trim, k));
      return e;
    };
    const farHand = drawArm(P.fa, 0.62);
    drawLeg([hip[0] - 0.6, hip[1]], P.f, 0.66); drawLeg([hip[0] + 0.6, hip[1]], P.n, 1);
    const w = Math.max(3, Math.round((big ? 8 : 6) * (0.6 + 0.4 * Math.abs(tw))));
    R.line(T([hip[0], hip[1] - 1]), T(neck), w, kit.jersey);
    R.line(T([hip[0] - w / 2 + 0.5, hip[1]]), T([hip[0] + w / 2 - 0.5, hip[1]]), 2, kit.trim);
    const pw = (big ? 5 : 4) * (0.55 + 0.45 * Math.abs(tw));
    R.line(T([neck[0] - pw, neck[1] + 1.4]), T([neck[0] + pw, neck[1] + 1.4]), 3, shade(kit.jersey, 1.12));
    R.line(T([neck[0] - pw, neck[1] + 3]), T([neck[0] - pw + 1, neck[1] + 5]), 2, shade(kit.jersey, 0.78));
    const chest = T([neck[0] + 0.5, neck[1] + 5.5]);
    const h = T([neck[0] + 1 * dir, neck[1] - 4]);
    R.disc(h[0], h[1], 4, kit.helmet); R.disc(h[0] - 1, h[1] + 1, 2, shade(kit.helmet, 0.8));
    const hp = (x, y, c) => { const q = [x * dir, y]; R.px(h[0] + q[0] * cr - q[1] * sr, h[1] + q[0] * sr + q[1] * cr, c); };
    for (let i = -3; i <= 2; i++) hp(i, -4 + (i < -2 || i > 1 ? 1 : 0), kit.trim);
    hp(-1, -2, shade(kit.helmet, 1.45)); hp(0, -2, shade(kit.helmet, 1.45));
    if (tw > -0.3) { hp(2, 0, skin); hp(3, 0, skin); hp(2, 1, skin); hp(3, 1, 0x20222a); hp(3, 2, shade(skin, 0.8)); for (const [x, y] of [[5, 0], [5, 1], [5, 2], [4, 3], [3, 3], [5, 3]]) hp(x, y, kit.mask); }
    const hand = drawArm(P.na, 1);
    return { hand, farHand, chest, rot };
  }

  // Light from above: brighten pixels under open air, darken undersides, then outline everything.
  function finish(R, out) {
    const b = R.b, at = (x, y) => (x < 0 || y < 0 || x >= S || y >= S ? -1 : b[y * S + x]);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      let c = at(x, y), k = (y * S + x) * 4;
      if (c >= 0) {
        if (at(x, y - 1) < 0) c = shade(c, 1.22); else if (at(x, y + 1) < 0 || at(x - 1, y) < 0) c = shade(c, 0.8);
        out[k] = c >> 16; out[k + 1] = c >> 8 & 255; out[k + 2] = c & 255; out[k + 3] = 255;
      } else if (at(x - 1, y) >= 0 || at(x + 1, y) >= 0 || at(x, y - 1) >= 0 || at(x, y + 1) >= 0) { out[k] = 18; out[k + 1] = 14; out[k + 2] = 20; out[k + 3] = 235; }
    }
  }

  const cache = new Map();
  let total = 0; const start = {};
  for (const a in ANIMS) { start[a] = total; total += ANIMS[a][0]; }
  const COLS = 13;

  QS.kitFor = function (team, light) {
    const jersey = hex(light ? '#efece0' : team.jersey);
    return { key: team.id + (light ? 'w' : ''), jersey, trim: hex(light ? team.jersey : team.trim), helmet: hex(team.helmet), pants: hex(light ? QS.shade(team.jersey, 0.85) : team.pants), sock: hex(light ? '#efece0' : team.jersey), mask: 0xc9ccd2, num: light ? team.jersey : team.trim };
  };
  QS.colorGap = (a, b) => { const x = hex(a), y = hex(b); return Math.hypot((x >> 16) - (y >> 16), (x >> 8 & 255) - (y >> 8 & 255), (x & 255) - (y & 255)); };

  function atlas(kit, skinIx, big) {
    const key = kit.key + skinIx + (big ? 'B' : 'S');
    let A = cache.get(key);
    if (A) return A;
    if (cache.size > 40) cache.clear();                       // many games in one sitting: drop old kits
    const cv = document.createElement('canvas'), rows = Math.ceil(total / COLS);
    cv.width = COLS * S * 2; cv.height = rows * S;
    const g = cv.getContext('2d', { willReadFrequently: true }), R = new Raster(), meta = [];
    const right = document.createElement('canvas'); right.width = COLS * S; right.height = rows * S;
    const rg = right.getContext('2d', { willReadFrequently: true });
    for (const a in ANIMS) for (let i = 0; i < ANIMS[a][0]; i++) {
      const n = start[a] + i, img = rg.createImageData(S, S);
      R.clear();
      const cyc = QS.LOOPED[a] || a === 'runb' || a === 'spin';
      const m = drawPose(R, ANIMS[a][1](cyc ? i / ANIMS[a][0] : ANIMS[a][0] > 1 ? i / (ANIMS[a][0] - 1) : 0), kit, SKIN[skinIx], big);
      finish(R, img.data); rg.putImageData(img, (n % COLS) * S, Math.floor(n / COLS) * S);
      meta[n] = m;
    }
    g.drawImage(right, 0, 0);
    for (let n = 0; n < total; n++) { const x = (n % COLS) * S, y = Math.floor(n / COLS) * S; g.save(); g.translate(COLS * S + x + S, y); g.scale(-1, 1); g.drawImage(right, x, y, S, S, 0, 0, S, S); g.restore(); }
    A = { cv, meta }; cache.set(key, A); return A;
  }
  QS.warmKit = (kit) => { for (let s = 0; s < 4; s++) { atlas(kit, s, 0); atlas(kit, s, 1); } };

  // Returns what to blit: source rectangle plus the hand position for the ball.
  QS.frame = function (kit, skin, big, anim, ph, face) {
    const spec = ANIMS[anim] || ANIMS.idle, name = ANIMS[anim] ? anim : 'idle', n = spec[0];
    const i = QS.LOOPED[name] || name === 'runb' ? Math.floor(ph) % n : Math.min(Math.floor(ph), n - 1);
    const A = atlas(kit, skin, big), k = start[name] + Math.max(0, i), m = A.meta[k], f = face < 0 ? -1 : 1;
    return { cv: A.cv, sx: (k % COLS) * S + (f < 0 ? COLS * S : 0), sy: Math.floor(k / COLS) * S, hx: (m.hand[0] - OX) * f, hy: m.hand[1] - OY, cx: (m.chest[0] - OX) * f, cy: m.chest[1] - OY, flat: Math.abs(m.rot) > 0.5 };
  };
  QS.SPR = { S, OX, OY };

  // ----- 5x7 bitmap font, used on the field, the ribbon boards and the jersey numbers ----------
  const GLYPHS = { ' ': '0000000000', '!': '00005F0000', '&': '3649562050', "'": '0008070300', '+': '08083E0808', '-': '0808080808', '.': '0060600000', '/': '2010080402', ':': '0000140000',
    0: '3E5149453E', 1: '00427F4000', 2: '7249494946', 3: '2141494D33', 4: '1814127F10', 5: '2745454539', 6: '3C4A494931', 7: '4121110907', 8: '3649494936', 9: '464949291E',
    A: '7C1211127C', B: '7F49494936', C: '3E41414122', D: '7F4141413E', E: '7F49494941', F: '7F09090901', G: '3E41415173', H: '7F0808087F', I: '00417F4100', J: '2040413F01', K: '7F08142241', L: '7F40404040', M: '7F021C027F', N: '7F0408107F', O: '3E4141413E', P: '7F09090906', Q: '3E4151215E', R: '7F09192946', S: '2649494932', T: '03017F0103', U: '3F4040403F', V: '1F2040201F', W: '3F4038403F', X: '6314081463', Y: '0304780403', Z: '6159494D43' };
  QS.textWidth = (s, k) => s.length * 7 * (k || 1) - (k || 1);
  QS.pixText = function (g, s, x, y, color, k, sy) {          // bold: each column doubled
    k = k || 1; sy = sy || k; g.fillStyle = color; s = String(s).toUpperCase();
    for (let i = 0; i < s.length; i++) {
      const h = GLYPHS[s[i]] || GLYPHS[' '];
      let prev = 0;
      for (let c = 0; c <= 5; c++) {
        const v = c < 5 ? parseInt(h.substr(c * 2, 2), 16) : 0, m = v | prev; prev = v;
        for (let r = 0; r < 7; r++) if (m >> r & 1) g.fillRect(x + (i * 7 + c) * k, y + r * sy, k, sy);
      }
    }
  };
  const TINYROWS = { 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 3, 1, 7], 4: [5, 5, 7, 1, 1], 5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 1, 2, 2], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7] };
  QS.tinyDigit = function (g, n, x, y, color) {
    const r = TINYROWS[n]; if (!r) return; g.fillStyle = color;
    for (let j = 0; j < 5; j++) for (let i = 0; i < 3; i++) if (r[j] >> (2 - i) & 1) g.fillRect(x + i, y + j, 1, 1);
  };
})(globalThis.QS);
