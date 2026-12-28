// Every sound is synthesized. The audio context starts on the first click or key press.
(function (QS) {
  'use strict';
  class Sound {
    constructor(set) { this.set = set; this.ac = null; this.want = 0.15; }
    start() {
      if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume().catch(() => {}); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      try {
        const a = this.ac = new AC();
        this.out = a.createDynamicsCompressor(); this.out.connect(a.destination);
        this.fx = a.createGain(); this.fx.connect(this.out); this.mus = a.createGain(); this.mus.connect(this.out);
        const n = a.sampleRate * 2, b = this.noise = a.createBuffer(1, n, a.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
        // Crowd: two filtered noise beds, a low murmur and a brighter roar that follows the excitement.
        const bed = (f, q) => { const s = a.createBufferSource(); s.buffer = b; s.loop = true; const fl = a.createBiquadFilter(); fl.type = 'bandpass'; fl.frequency.value = f; fl.Q.value = q; const g = a.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(this.fx); s.start(0, Math.random()); return g; };
        this.low = bed(420, 0.7); this.roar = bed(1100, 0.6);
        this.volumes();
      } catch (e) { this.ac = null; }
    }
    volumes() { if (!this.ac) return; this.fx.gain.value = this.set.sfx; this.mus.gain.value = this.set.music * 0.5; }
    crowd(level) {
      if (!this.ac) return; const t = this.ac.currentTime;
      this.low.gain.setTargetAtTime(0.03 + level * 0.09, t, 0.25); this.roar.gain.setTargetAtTime(Math.max(0, level - 0.2) * 0.2, t, 0.18);
    }
    quiet(q) { if (this.ac) { if (q) this.ac.suspend().catch(() => {}); else this.ac.resume().catch(() => {}); } }
    tone(f, f2, len, type, vol, when, bus) {
      const a = this.ac; if (!a) return; const t = a.currentTime + (when || 0), o = a.createOscillator(), g = a.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t); if (f2 !== f) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + len);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len); o.connect(g); g.connect(bus || this.fx); o.start(t); o.stop(t + len + 0.02);
    }
    hiss(f, f2, len, vol, q, when, bus) {
      const a = this.ac; if (!a) return; const t = a.currentTime + (when || 0), s = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain();
      s.buffer = this.noise; fl.type = 'bandpass'; fl.Q.value = q || 1; fl.frequency.setValueAtTime(f, t); fl.frequency.exponentialRampToValueAtTime(f2, t + len);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len); s.connect(fl); fl.connect(g); g.connect(bus || this.fx); s.start(t, Math.random()); s.stop(t + len + 0.02);
    }
    play(n, v) {
      if (!this.ac) return; v = v == null ? 1 : v;
      switch (n) {
        case 'click': this.tone(520, 380, 0.05, 'square', 0.05); break;
        case 'move': this.tone(300, 300, 0.03, 'square', 0.025); break;
        case 'snap': this.tone(190, 120, 0.09, 'sawtooth', 0.12); this.tone(240, 130, 0.12, 'sawtooth', 0.14, 0.09); this.hiss(900, 300, 0.09, 0.25, 1, 0.1); break;
        case 'throw': this.hiss(500, 2400, 0.22, 0.22, 1.4); break;
        case 'catch': this.hiss(1800, 500, 0.07, 0.5, 0.8); this.tone(210, 90, 0.09, 'triangle', 0.3); break;
        case 'hit': this.tone(130, 38, 0.2, 'sine', 0.6 * v); this.hiss(1400, 180, 0.13, 0.55 * v, 0.7); break;
        case 'bump': this.hiss(700, 220, 0.06, 0.1 * v, 0.8); break;
        case 'juke': this.hiss(1600, 2600, 0.1, 0.12, 2); break;
        case 'spin': this.hiss(700, 3000, 0.2, 0.16, 2.4); break;
        case 'step': this.hiss(300, 160, 0.04, 0.05 * v, 1); break;
        case 'whistle': for (const d of [0, 0.16]) { this.tone(2350, 2300, d ? 0.34 : 0.12, 'square', 0.035, d); this.tone(2480, 2440, d ? 0.34 : 0.12, 'sine', 0.05, d); } break;
        case 'broken': this.tone(330, 660, 0.12, 'square', 0.07); this.tone(495, 990, 0.14, 'square', 0.06, 0.07); break;
        case 'first': [392, 523, 659].forEach((f, i) => this.tone(f, f, 0.14, 'square', 0.07, i * 0.08)); break;
        case 'td': [[392, 0], [392, 0.13], [392, 0.26], [523, 0.39], [466, 0.62], [523, 0.75], [659, 0.9], [784, 1.1]].forEach(([f, t]) => { this.tone(f, f, 0.24, 'square', 0.08, t); this.tone(f / 2, f / 2, 0.24, 'triangle', 0.14, t); }); this.tone(110, 104, 1.1, 'sawtooth', 0.12, 0); break;
        case 'bad': [330, 277, 220].forEach((f, i) => this.tone(f, f * 0.97, 0.22, 'triangle', 0.14, i * 0.15)); break;
        case 'kick': this.tone(170, 50, 0.13, 'sine', 0.7); this.hiss(1200, 300, 0.06, 0.4, 1); break;
        case 'boom': this.tone(90, 30, 0.5, 'sine', 0.35); this.hiss(2600, 300, 0.7, 0.13, 0.5); break;
        case 'award': [659, 784, 988, 1319].forEach((f, i) => this.tone(f, f, 0.18, 'triangle', 0.13, i * 0.07)); break;
      }
    }
    // Menu tune: a small marching-band loop, scheduled a beat ahead.
    music(on) {
      if (!on || !this.ac || this.set.music <= 0) { this.beat = null; return; }
      const a = this.ac, len = 0.156;
      if (this.beat == null) { this.beat = 0; this.next = a.currentTime + 0.05; }
      if (this.next < a.currentTime - 0.5) this.next = a.currentTime + 0.05;
      const bass = [98, 98, 131, 131, 87, 87, 147, 147], lead = [392, 0, 494, 587, 0, 494, 392, 0, 523, 0, 659, 784, 0, 659, 523, 0, 349, 0, 440, 523, 0, 587, 523, 0, 587, 0, 494, 440, 0, 392, 370, 0];
      while (this.next < a.currentTime + 0.2) {
        const i = this.beat % 64, w = this.next - a.currentTime, r = bass[(i >> 3) % 8];
        if (i % 4 === 0) this.tone(r, r, 0.2, 'triangle', 0.3, w, this.mus); if (i % 4 === 2) this.tone(r * 1.5, r * 1.5, 0.14, 'triangle', 0.2, w, this.mus);
        const l = lead[i % 32]; if (l && (i < 32 || i % 2 === 0)) this.tone(l, l, 0.15, 'square', 0.055, w, this.mus);
        if (i % 4 === 2 || i % 16 > 12) this.hiss(3200, 1800, 0.06, 0.16, 0.7, w, this.mus); if (i % 8 === 0) this.tone(120, 45, 0.12, 'sine', 0.4, w, this.mus);
        this.beat++; this.next += len;
      }
    }
  }
  QS.Sound = Sound;
})(globalThis.QS);
