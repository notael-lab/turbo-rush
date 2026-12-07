// Audio sintetizzato con WebAudio: nessun file da scaricare.
// Il motore è costruito da armoniche "a scoppio" (forma d'onda periodica con ricche basse frequenze),
// due oscillatori leggermente scordati per il battimento, una saturazione morbida e un filtro passa-basso.

// carattere del motore per tipo di veicolo: frequenza al minimo, escursione, brillantezza, ruvidità
const ENGINES = {
  hatch:   { base: 34, range: 120, bright: 0.9, rough: 0.35 },
  gt:      { base: 30, range: 140, bright: 1.0, rough: 0.3 },
  muscle:  { base: 22, range: 90,  bright: 0.7, rough: 0.7 },
  formula: { base: 46, range: 210, bright: 1.25, rough: 0.2 },
  '4x4':   { base: 24, range: 85,  bright: 0.65, rough: 0.6 },
  van:     { base: 26, range: 80,  bright: 0.6, rough: 0.5 },
  kart:    { base: 52, range: 170, bright: 1.1, rough: 0.45 },
  buggy:   { base: 32, range: 120, bright: 0.85, rough: 0.6 },
};

export class Sound {
  constructor() { this.ctx = null; this.enabled = true; this.volume = 0.55; this.profile = ENGINES.hatch; this.rpmS = 0; }

  unlock() {
    // 'suspended' (sospeso da noi o dal browser) o 'interrupted' (Safari, es. dopo una chiamata): si riprende al primo tocco
    if (this.ctx) { if (this.ctx.state !== 'running' && !this.hidden) this.ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = (this.ctx = new AC());
    this.master = c.createGain(); this.master.gain.value = this.enabled ? this.volume : 0;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 4;
    this.master.connect(comp); comp.connect(c.destination);

    // rumore bianco riutilizzabile
    const len = c.sampleRate * 2;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // --- motore ---
    const n = 24, real = new Float32Array(n), imag = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      const amp = (1 / Math.pow(k, 1.15)) * (k % 2 ? 1 : 0.55) * (k === 2 ? 1.4 : 1);
      const ph = (k * 2.399) % (Math.PI * 2); // fasi "casuali" ma fisse
      real[k] = amp * Math.cos(ph); imag[k] = amp * Math.sin(ph);
    }
    const wave = c.createPeriodicWave(real, imag);
    this.o1 = c.createOscillator(); this.o1.setPeriodicWave(wave);
    this.o2 = c.createOscillator(); this.o2.setPeriodicWave(wave);
    this.sub = c.createOscillator(); this.sub.type = 'sine';
    const g1 = c.createGain(); g1.gain.value = 0.55;
    const g2 = c.createGain(); g2.gain.value = 0.4;
    const gs = c.createGain(); gs.gain.value = 0.35;
    const shaper = c.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.tanh(x * 1.8); }
    shaper.curve = curve;
    this.eFilter = c.createBiquadFilter(); this.eFilter.type = 'lowpass'; this.eFilter.Q.value = 0.7;
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 35;
    this.eGain = c.createGain(); this.eGain.gain.value = 0;
    this.o1.connect(g1); this.o2.connect(g2); this.sub.connect(gs);
    g1.connect(shaper); g2.connect(shaper); gs.connect(shaper);
    shaper.connect(this.eFilter); this.eFilter.connect(hp); hp.connect(this.eGain); this.eGain.connect(this.master);
    // "ruvidità": rumore filtrato che segue i giri
    const ns = c.createBufferSource(); ns.buffer = this.noise; ns.loop = true;
    this.nFilter = c.createBiquadFilter(); this.nFilter.type = 'bandpass'; this.nFilter.Q.value = 1.2;
    this.nGain = c.createGain(); this.nGain.gain.value = 0;
    ns.connect(this.nFilter); this.nFilter.connect(this.nGain); this.nGain.connect(this.eGain);
    this.o1.start(); this.o2.start(); this.sub.start(); ns.start();

    // --- gomme che stridono: rumore a banda stretta, volume basso ---
    const ss = c.createBufferSource(); ss.buffer = this.noise; ss.loop = true;
    const sf = c.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 900; sf.Q.value = 4;
    const sf2 = c.createBiquadFilter(); sf2.type = 'lowpass'; sf2.frequency.value = 2200;
    this.sGain = c.createGain(); this.sGain.gain.value = 0;
    ss.connect(sf); sf.connect(sf2); sf2.connect(this.sGain); this.sGain.connect(this.master); ss.start();
    this.sFilter = sf;
  }

  // Pagina in secondo piano: il browser smette di chiamare i fotogrammi, quindi nessuno aggiornerebbe più
  // il motore, che resterebbe acceso all'ultimo regime. Si azzerano subito i suoni continui e si sospende l'audio.
  pause() {
    this.hidden = true;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    for (const g of [this.eGain, this.nGain, this.sGain]) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0, t); }
    this.rpmS = 0;
    if (this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
  }
  resume() {
    this.hidden = false;
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? this.volume : 0, this.ctx.currentTime, 0.05);
  }

  setCar(type) { this.profile = ENGINES[type] || ENGINES.hatch; }

  engine(active, rpm, load, skid) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, P = this.profile;
    this.rpmS += (rpm - this.rpmS) * 0.25;
    const r = this.rpmS;
    const f = P.base + r * P.range;
    this.o1.frequency.setTargetAtTime(f, t, 0.04);
    this.o2.frequency.setTargetAtTime(f * 1.006, t, 0.04);
    this.sub.frequency.setTargetAtTime(f * 0.5, t, 0.04);
    this.eFilter.frequency.setTargetAtTime((220 + r * 900 + load * 450) * P.bright, t, 0.06);
    this.nFilter.frequency.setTargetAtTime(f * 3, t, 0.05);
    this.nGain.gain.setTargetAtTime(active ? P.rough * (0.25 + load * 0.35) : 0, t, 0.08);
    this.eGain.gain.setTargetAtTime(active ? 0.11 + load * 0.07 + r * 0.03 : 0, t, 0.12);
    const sk = active ? Math.min(0.07, skid * 0.09) : 0;
    this.sGain.gain.setTargetAtTime(sk, t, sk > this.sGain.gain.value ? 0.05 : 0.12);
    this.sFilter.frequency.setTargetAtTime(800 + Math.min(1, skid) * 300, t, 0.1);
  }

  tone(freq, dur, type = 'sine', vol = 0.12, slide = 0, when = 0) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + when;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }

  hit(vol, freq = 500, dur = 0.18) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const src = c.createBufferSource(); src.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = c.createGain(); g.gain.setValueAtTime(Math.min(0.5, vol), t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }

  whoosh(dur = 0.6, vol = 0.18) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const src = c.createBufferSource(); src.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.5;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2400, t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t); src.stop(t + dur + 0.05);
  }

  play(type, power = 1) {
    switch (type) {
      case 'beep': this.tone(523, 0.25, 'triangle', 0.16); break;
      case 'go': this.tone(1046, 0.5, 'triangle', 0.18); this.tone(523, 0.5, 'sine', 0.1); break;
      case 'wall': this.hit(0.12 + power / 1200, 220 + power * 0.6, 0.22); this.tone(70, 0.15, 'sine', Math.min(0.25, power / 1500), -30); break;
      case 'car': this.hit(0.1 + power / 1400, 500, 0.15); this.tone(110, 0.1, 'sine', 0.12, -40); break;
      case 'boost': this.whoosh(0.7, 0.2); this.tone(90, 0.5, 'sine', 0.1, 80); break;
      case 'oil': this.tone(500, 0.4, 'sine', 0.08, -350); break;
      case 'mud': this.hit(0.16, 200, 0.3); break;
      case 'lap': this.tone(784, 0.14, 'triangle', 0.12); this.tone(1046, 0.22, 'triangle', 0.12, 0, 0.12); break;
      case 'best': [784, 988, 1318].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.11, 0, i * 0.1)); break;
      case 'finish': [523, 659, 784, 1046, 784, 1046].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.11, 0, i * 0.12)); break;
      case 'click': this.tone(880, 0.05, 'sine', 0.05); break;
      case 'move': this.tone(660, 0.035, 'sine', 0.03); break;
      case 'reset': this.tone(330, 0.3, 'sine', 0.12, 330); break;
    }
  }
}
