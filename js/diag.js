// Pannello di diagnosi (aggiungi ?fps all'indirizzo): fotogrammi, uso del processore da parte del gioco,
// memoria, batteria e scheda grafica. Un browser non può leggere il consumo di CPU e RAM del sistema:
// si mostrano le misure più vicine che espone (tempo di lavoro del gioco, memoria JavaScript, immagini
// disegnate, carico del sistema e batteria dove il browser li fornisce). Senza ?fps non fa nulla.

const ON = typeof location !== 'undefined' && new URLSearchParams(location.search).has('fps');
const MB = 1024 * 1024;

// tutti i canvas creati dal gioco (schermo, sprite, tasselli dello scenario…), per stimare la memoria delle immagini
const canvases = [];
const origCreate = typeof Document !== 'undefined' ? Document.prototype.createElement : null;
if (ON) {
  Document.prototype.createElement = function (tag, opts) {
    const el = origCreate.call(this, tag, opts);
    if (typeof tag === 'string' && tag.toLowerCase() === 'canvas') canvases.push(typeof WeakRef === 'function' ? new WeakRef(el) : { deref: () => el });
    return el;
  };
}

// scheda grafica usata dal browser (dice anche se l'accelerazione hardware è davvero attiva)
function gpuName() {
  try {
    const c = origCreate.call(document, 'canvas');
    const gl = c.getContext('webgl') || c.getContext('experimental-webgl');
    if (!gl) return { name: 'WebGL non disponibile', soft: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    let name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || '?');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    const soft = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
    if (/swiftshader/i.test(name)) name = 'SwiftShader';
    else {
      // "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)" → "NVIDIA GeForce RTX 3060"
      const m = name.match(/^ANGLE \([^,]*, (.*)\)$/);
      if (m) name = m[1].replace(/^ANGLE Metal Renderer: /, '').replace(/^Vulkan [\d.]+ \((.*)\)(, [^,()]*)?$/, '$1')
        .replace(/\s*\(0x[0-9a-f]+\).*$/i, '').replace(/\s+Direct3D.*$/i, '').replace(/,.*$/, '');
      name = name.replace(/\((R|TM)\)/gi, '').replace(/\s+/g, ' ').trim();
    }
    return { name: name.length > 34 ? name.slice(0, 33) + '…' : name, soft };
  } catch (e) { return { name: '?', soft: false }; }
}

const fmtDur = (s) => { const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`; };
const PRESSURE = { nominal: 'basso', fair: 'medio', serious: 'alto', critical: 'critico' };

class Diag {
  constructor() {
    this.on = ON;
    if (!ON) return;
    this.box = null;
    this.n = 0; this.t = 0; this.worst = 0; this.busy = 0; this.phys = 0; this.draw = 0;
    this.pressure = null; this.bat = null; this.batHist = [];
    this.gpu = null;
    // carico CPU del sistema (Compute Pressure API: Edge e Chrome recenti)
    try {
      if ('PressureObserver' in window) {
        const po = new PressureObserver((recs) => { const r = recs[recs.length - 1]; if (r) this.pressure = r.state; });
        Promise.resolve(po.observe('cpu', { sampleInterval: 1000 })).catch(() => {});
      }
    } catch (e) { /* non supportato */ }
    // batteria (Battery Status API: Edge e Chrome; non in Firefox e Safari)
    if (navigator.getBattery) {
      navigator.getBattery().then((b) => {
        this.bat = b;
        const mark = () => this.batHist.push({ t: performance.now(), l: b.level, c: b.charging });
        mark();
        b.addEventListener('levelchange', mark);
        b.addEventListener('chargingchange', () => { this.batHist = []; mark(); });
      }).catch(() => { this.bat = false; });
    } else this.bat = false;
  }

  attach(renderer) {
    if (!ON) return;
    this.renderer = renderer;
    this.box = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'fps' }));
    this.gpu = gpuName();
  }

  // tempi del fotogramma: totale (lavoro del gioco sul thread principale), fisica e disegno
  frame(interval, busy) {
    this.n++; this.t += interval; this.worst = Math.max(this.worst, interval); this.busy += busy;
    if (this.t >= 500) this.show();
  }

  batteryText() {
    const b = this.bat;
    if (b === false) return 'Batteria: non letta da questo browser';
    if (!b) return 'Batteria: …';
    const lvl = Math.round(b.level * 100);
    if (b.charging) return `Batteria ${lvl}% · in carica${b.chargingTime > 0 && isFinite(b.chargingTime) ? ` · piena tra ${fmtDur(b.chargingTime)}` : ''}`;
    let s = `Batteria ${lvl}%`;
    // consumo dell'intero dispositivo: calo del livello dall'inizio della scarica (servono almeno 2 minuti e un punto)
    const h = this.batHist, first = h[0], last = h[h.length - 1];
    if (first && last && !last.c && first.l - last.l >= 0.01 && last.t - first.t > 120000) {
      const rate = ((first.l - last.l) * 100) / ((performance.now() - first.t) / 3600000);
      s += ` · consumo −${rate.toFixed(rate < 10 ? 1 : 0)}%/h`;
    } else s += ' · consumo: misura in corso';
    if (isFinite(b.dischargingTime) && b.dischargingTime > 0) s += ` · autonomia ~${fmtDur(b.dischargingTime)}`;
    return s;
  }

  show() {
    const R = this.renderer, c = R.c, n = this.n;
    const fps = Math.round((n * 1000) / this.t);
    const cpu = Math.min(100, (this.busy / this.t) * 100);
    const L = [];
    L.push(`${fps} fps · max ${this.worst.toFixed(0)} ms · ${c.width}×${c.height} @${R.dpr.toFixed(2)}x`);
    L.push(`CPU gioco ${cpu.toFixed(0)}% · fisica ${(this.phys / n).toFixed(1)} · disegno ${(this.draw / n).toFixed(1)} ms` +
      (this.pressure ? `\nCPU sistema: carico ${PRESSURE[this.pressure] || this.pressure}` : ''));
    let px = 0, live = 0;
    for (const w of canvases) { const cv = w.deref(); if (cv) { px += cv.width * cv.height; live++; } }
    const mem = performance.memory;
    const dev = [navigator.deviceMemory ? `${navigator.deviceMemory} GB` : '', navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} core` : ''].filter(Boolean).join(' · ');
    L.push(`RAM ${mem ? `JS ${Math.round(mem.usedJSHeapSize / MB)} MB · ` : ''}immagini ${Math.round((px * 4) / MB)} MB${dev ? ` · disp. ${dev}` : ''}`);
    L.push(this.batteryText());
    if (this.gpu) L.push(`GPU ${this.gpu.name}${this.gpu.soft ? ' · ⚠ senza accel. HW' : ''}`);
    this.box.textContent = L.join('\n');
    this.n = 0; this.t = 0; this.worst = 0; this.busy = 0; this.phys = 0; this.draw = 0;
  }
}

export const diag = new Diag();
