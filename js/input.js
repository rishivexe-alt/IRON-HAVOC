// Keyboard, mouse, touch and gamepad, turned into one small set of intentions.
(function (QS) {
  'use strict';
  const MOVE = { KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right' };

  class Input {
    // cb: { action(name, value), aimStart, aimMove, aimEnd, aimCancel, active() }
    constructor(stage, stickEl, cb) {
      this.cb = cb; this.held = { up: 0, down: 0, left: 0, right: 0 }; this.shift = false; this.lastFwd = 0;
      this.stick = null; this.aimId = null; this.touch = false; this.pad = { b: [], aim: false }; this.sx = this.sy = 0; this.stickEl = stickEl;
      addEventListener('keydown', (e) => this.key(e, true)); addEventListener('keyup', (e) => this.key(e, false));
      addEventListener('blur', () => { this.release(); cb.action('blur'); });
      document.addEventListener('visibilitychange', () => { if (document.hidden) { this.release(); cb.action('blur'); } });
      stage.addEventListener('pointerdown', (e) => this.down(e)); stage.addEventListener('pointermove', (e) => this.move(e));
      for (const t of ['pointerup', 'pointercancel']) stage.addEventListener(t, (e) => this.up(e, t === 'pointercancel'));
      stage.addEventListener('contextmenu', (e) => { e.preventDefault(); if (this.aimId != null) { this.aimId = null; cb.aimCancel(); } });
    }
    release() { for (const k in this.held) this.held[k] = 0; this.shift = false; this.sx = this.sy = 0; this.stick = null; this.stickEl.hidden = true; if (this.aimId != null) { this.aimId = null; this.cb.aimCancel(); } }
    key(e, on) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Shift') { this.shift = on; return; }
      const inPlay = this.cb.active(), m = MOVE[e.code];
      if (m) {
        if (inPlay) e.preventDefault();
        if (on && !e.repeat && inPlay) { if (m === 'right') { const n = performance.now(); if (n - this.lastFwd < 260) this.cb.action('dive'); this.lastFwd = n; } else this.cb.action('tap', m); }
        this.held[m] = on ? 1 : 0; return;
      }
      if (!on || e.repeat) { if (e.code === 'Space' && inPlay) e.preventDefault(); return; }
      if (e.code === 'Escape' || e.code === 'KeyP') return this.cb.action('pause');
      if (e.code === 'KeyM') return this.cb.action('mute'); if (e.code === 'KeyF') return this.cb.action('full');
      if (!inPlay) return;
      if (e.code === 'Space') { e.preventDefault(); this.cb.action('go'); } else if (e.code === 'KeyQ') this.cb.action('audible', -1); else if (e.code === 'KeyE') this.cb.action('audible', 1);
      else if (e.code === 'KeyR') this.cb.action('handoff'); else if (e.code === 'KeyT') this.cb.action('timeout'); else if (e.code === 'KeyX') this.cb.action('dive');
      else if (/^(Digit|Numpad)[1-5]$/.test(e.code)) this.cb.action('pass', +e.code.slice(-1));
    }
    down(e) {
      if (e.button > 0) return;
      this.touch = e.pointerType === 'touch'; const r = e.currentTarget.getBoundingClientRect();
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* synthetic pointers */ }
      if (this.touch && this.stick == null && e.clientX - r.left < r.width * 0.38 && e.clientY - r.top > r.height * 0.3) {
        this.stick = e.pointerId; this.ox = e.clientX; this.oy = e.clientY; const s = this.stickEl; s.hidden = false; s.style.left = e.clientX - r.left + 'px'; s.style.top = e.clientY - r.top + 'px'; s.firstElementChild.style.transform = ''; return;
      }
      if (this.aimId != null) return;
      this.aimId = e.pointerId; this.ax = e.clientX; this.ay = e.clientY; this.at = performance.now(); this.cb.aimStart(e.clientX, e.clientY, this.touch);
    }
    move(e) {
      if (e.pointerId === this.stick) { let x = e.clientX - this.ox, y = e.clientY - this.oy; const d = Math.hypot(x, y), m = 46; if (d > m) { x *= m / d; y *= m / d; } this.sx = Math.abs(x) > 7 ? x / m : 0; this.sy = Math.abs(y) > 7 ? y / m : 0; this.stickEl.firstElementChild.style.transform = `translate(${x}px,${y}px)`; return; }
      if (e.pointerId === this.aimId) this.cb.aimMove(e.clientX, e.clientY, e.clientX - this.ax, e.clientY - this.ay);
    }
    up(e, cancel) {
      if (e.pointerId === this.stick) { this.stick = null; this.sx = this.sy = 0; this.stickEl.hidden = true; return; }
      if (e.pointerId !== this.aimId) return;
      this.aimId = null; if (cancel) return this.cb.aimCancel();
      this.cb.aimEnd(e.clientX, e.clientY, e.clientX - this.ax, e.clientY - this.ay, performance.now() - this.at);
    }
    // Movement vector for this tick: keys, touch stick or left stick.
    vector() {
      let x = this.held.right - this.held.left, y = this.held.down - this.held.up;
      if (x && y) { x *= 0.7071; y *= 0.7071; }
      if (!x && !y) { x = this.sx; y = this.sy; }
      if (!x && !y && this.pad.on) { x = this.pad.x; y = this.pad.y; }
      return [x, y];
    }
    poll() {
      const list = navigator.getGamepads ? navigator.getGamepads() : [], p = this.pad; let g = null; for (const q of list) if (q && q.connected) { g = q; break; }
      p.on = !!g; if (!g) return;
      const dz = (v) => (Math.abs(v || 0) > 0.22 ? v : 0); p.x = dz(g.axes[0]); p.y = dz(g.axes[1]);
      const hit = (i) => { const n = !!(g.buttons[i] && g.buttons[i].pressed), was = p.b[i]; p.b[i] = n; return n && !was; }, a = this.cb.action;
      const map = [[0, 'go'], [1, 'pass', 4], [2, 'pass', 1], [3, 'pass', 2], [4, 'audible', -1], [5, 'audible', 1], [6, 'pass', 3], [8, 'handoff'], [9, 'pause'], [10, 'dive'], [11, 'pass', 5], [12, 'tap', 'up'], [13, 'tap', 'down'], [14, 'tap', 'left'], [15, 'dive']];
      for (const [i, n, v] of map) if (hit(i)) { if (this.cb.active() || n === 'pause') a(n, v); else a('ui', i); }
      const rx = dz(g.axes[2]), ry = dz(g.axes[3]), rt = !!(g.buttons[7] && g.buttons[7].pressed);
      if (rx || ry) { p.aim = true; this.cb.padAim(rx, ry); } if (p.aim && rt && !p.rt) { p.aim = false; this.cb.padThrow(); } else if (p.aim && !rx && !ry && !rt) { p.aim = false; this.cb.aimCancel(); } p.rt = rt;
    }
  }
  QS.Input = Input;
})(globalThis.QS);
