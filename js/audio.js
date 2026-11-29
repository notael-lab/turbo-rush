// Effetti sonori sintetizzati con WebAudio: nessun file da scaricare.
export class Sound {
  constructor() { this.ctx = null; this.enabled = true; this.volume = 0.7; }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain(); this.master.gain.value = this.enabled ? this.volume : 0;
    const comp = c.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(c.destination);

    // motore
    this.eGain = c.createGain(); this.eGain.gain.value = 0;
    this.eFilter = c.createBiquadFilter(); this.eFilter.type = 'lowpass'; this.eFilter.frequency.value = 600; this.eFilter.Q.value = 3;
    this.o1 = c.createOscillator(); this.o1.type = 'sawtooth';
    this.o2 = c.createOscillator(); this.o2.type = 'square';
    const g2 = c.createGain(); g2.gain.value = 0.5;
    this.o1.connect(this.eFilter); this.o2.connect(g2); g2.connect(this.eFilter);
    this.eFilter.connect(this.eGain); this.eGain.connect(this.master);
    this.o1.start(); this.o2.start();

    // rumore (sgommate, urti)
    const len = c.sampleRate * 1.5;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.sGain = c.createGain(); this.sGain.gain.value = 0;
    const sf = c.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 1400; sf.Q.value = 1.2;
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    src.connect(sf); sf.connect(this.sGain); this.sGain.connect(this.master); src.start();
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? this.volume : 0, this.ctx.currentTime, 0.05);
  }

  engine(active, rpm, load, skid) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const f = 42 + rpm * 150 + load * 12;
    this.o1.frequency.setTargetAtTime(f, t, 0.05);
    this.o2.frequency.setTargetAtTime(f * 0.501, t, 0.05);
    this.eFilter.frequency.setTargetAtTime(350 + rpm * 1600 + load * 500, t, 0.08);
    this.eGain.gain.setTargetAtTime(active ? 0.08 + load * 0.06 : 0, t, 0.1);
    this.sGain.gain.setTargetAtTime(active ? Math.min(0.22, skid) : 0, t, 0.05);
  }

  tone(freq, dur, type = 'square', vol = 0.2, slide = 0, when = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + when;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }

  hit(vol, freq = 500, dur = 0.18) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const src = c.createBufferSource(); src.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = c.createGain(); g.gain.setValueAtTime(Math.min(0.6, vol), t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }

  play(type, power = 1) {
    switch (type) {
      case 'beep': this.tone(440, 0.2, 'square', 0.18); break;
      case 'go': this.tone(880, 0.5, 'square', 0.2); break;
      case 'wall': this.hit(0.15 + power / 900, 380 + power); this.tone(90, 0.12, 'sine', Math.min(0.3, power / 1200), -40); break;
      case 'car': this.hit(0.12 + power / 1000, 700); this.tone(140, 0.1, 'triangle', 0.15, -60); break;
      case 'boost': this.tone(220, 0.45, 'sawtooth', 0.12, 660); break;
      case 'oil': this.tone(600, 0.4, 'sine', 0.12, -450); break;
      case 'mud': this.hit(0.2, 250, 0.3); break;
      case 'lap': this.tone(660, 0.12, 'square', 0.14); this.tone(990, 0.2, 'square', 0.14, 0, 0.12); break;
      case 'best': [660, 880, 1320].forEach((f, i) => this.tone(f, 0.16, 'square', 0.12, 0, i * 0.09)); break;
      case 'finish': [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, 0.18, 'square', 0.13, 0, i * 0.11)); break;
      case 'click': this.tone(1200, 0.05, 'square', 0.06); break;
      case 'move': this.tone(700, 0.035, 'square', 0.04); break;
      case 'reset': this.tone(300, 0.25, 'triangle', 0.15, 400); break;
    }
  }
}
