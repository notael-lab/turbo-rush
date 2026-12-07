// Disegno dello scenario: terreno, acqua, lava, strade, cordoli e oggetti "alti" in pseudo-3D.
// Gli oggetti con altezza h sono proiettati con una camera prospettica posta a quota HC sopra il centro
// dello schermo: un punto (x, y, h) appare in C + (p - C) * HC / (HC - h). Così tetti, chiome e cartelloni
// si spostano con parallasse mentre la camera si muove, dando profondità alla vista dall'alto.
import { rng } from './util.js';
import { shade, drawDeco, drawCarSprite } from './render.js';
import { CARS } from './cars.js';

export const HC = 1250;
const SX = 0.42, SY = 0.56; // ombra: spostamento per unità di altezza
const LX = -0.6, LY = -0.8; // direzione verso il sole (pareti illuminate)
const TAU = Math.PI * 2;
const TALL = { tree: 1, palm: 1, pine: 1, lamp: 1, umbrella: 1, flag: 1, stand: 1, cactus: 1 };
const CAR_COLORS = ['#c0392b', '#2471a3', '#f1c40f', '#ecf0f1', '#2c3e50', '#27ae60', '#8e44ad', '#7f8c8d'];
const PEOPLE = ['#e63946', '#f1faee', '#a8dadc', '#ffb703', '#457b9d', '#2a9d8f', '#ff7eb6', '#2b2d42'];
const ADS = [
  ['TURBO RUSH', '#ff2d55', '#ffffff'], ['NITRO X', '#151515', '#ffd23f'], ['GOMME ROCCIA', '#1e88e5', '#ffffff'],
  ['OLIO FUSION', '#ffb703', '#1b1b1b'], ['PIZZA VELOCE', '#2a9d8f', '#ffffff'], ['ENERGIA 9', '#7b2ff7', '#ffffff'],
  ['FRENI PRO', '#f1f1f1', '#d62828'], ['CAFFÈ SPRINT', '#3e2723', '#ffcc80'],
];

let PX = 0, PY = 0, CX = 0, CY = 0;
const P = (x, y, h) => { const k = h / (HC - h); PX = x + (x - CX) * k; PY = y + (y - CY) * k; };
const S = (h) => HC / (HC - h);
const mod = (a, n) => ((a % n) + n) % n;
function rr(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const litC = (c, nx, ny, amt = 0.24) => shade(c, (nx * LX + ny * LY) * amt - 0.1);

function hull(P0) {
  const pts = [];
  for (let i = 0; i < P0.length; i += 2) pts.push([P0[i], P0[i + 1]]);
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  lo.pop(); up.pop();
  return lo.concat(up).flat();
}
function polyTo(p, pts, close = true) {
  p.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i], pts[i + 1]);
  if (close) p.closePath();
  return p;
}
const shifted = (pts, h) => pts.map((v, i) => v + (i % 2 ? SY : SX) * h);
function circlePts(x, y, r, n = 14) { const o = []; for (let k = 0; k < n; k++) o.push(x + Math.cos((k / n) * TAU) * r, y + Math.sin((k / n) * TAU) * r); return o; }
function local(o, lx, ly) { const c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0); return [o.x + lx * c - ly * s, o.y + lx * s + ly * c]; }
function rectPts(o, w, l, ox = 0, oy = 0) {
  return [...local(o, ox - w / 2, oy - l / 2), ...local(o, ox + w / 2, oy - l / 2), ...local(o, ox + w / 2, oy + l / 2), ...local(o, ox - w / 2, oy + l / 2)];
}
// normali esterne dei lati di un poligono orientato positivamente
function normals(pts) {
  const n = [];
  for (let i = 0; i < pts.length; i += 2) {
    const j = (i + 2) % pts.length, dx = pts[j] - pts[i], dy = pts[j + 1] - pts[i + 1], l = Math.hypot(dx, dy) || 1;
    n.push(dy / l, -dx / l);
  }
  return n;
}
function signedArea(pts) { let a = 0; for (let i = 0; i < pts.length; i += 2) { const j = (i + 2) % pts.length; a += pts[i] * pts[j + 1] - pts[j] * pts[i + 1]; } return a / 2; }
function offsetLine(pts, d) {
  const out = [];
  for (let i = 0; i < pts.length; i += 2) {
    const a = Math.max(0, i - 2), b = Math.min(pts.length - 2, i + 2);
    const dx = pts[b] - pts[a], dy = pts[b + 1] - pts[a + 1], l = Math.hypot(dx, dy) || 1;
    out.push(pts[i] - (dy / l) * d, pts[i + 1] + (dx / l) * d);
  }
  return out;
}

/* ---------- texture ---------- */
function tile(S0, fn) { const c = cv(S0, S0); fn(c.getContext('2d'), S0); return c; }
function groundTile(th, id) {
  return tile(256, (g, S0) => {
    const r = rng(7);
    g.fillStyle = th.ground[0]; g.fillRect(0, 0, S0, S0);
    const wrapArc = (x, y, rad) => { for (const ox of [-S0, 0, S0]) for (const oy of [-S0, 0, S0]) { g.beginPath(); g.arc(x + ox, y + oy, rad, 0, TAU); g.fill(); } };
    const blot = (n, a, b, cols, al) => { g.globalAlpha = al; for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; wrapArc(r() * S0, r() * S0, a + r() * (b - a)); } g.globalAlpha = 1; };
    const dots = (n, a, b, cols, a0, a1) => { for (let i = 0; i < n; i++) { g.globalAlpha = a0 + r() * (a1 - a0); g.fillStyle = cols[i % cols.length]; const z = a + r() * (b - a); g.fillRect(r() * S0, r() * S0, z, z); } g.globalAlpha = 1; };
    const ripples = (n, col, amp, lw) => {
      g.strokeStyle = col; g.lineWidth = lw;
      for (let k = 0; k < n; k++) {
        const y0 = (k * S0) / n + r() * 6, ph = r() * TAU;
        g.beginPath();
        for (let x = 0; x <= S0; x += 8) { const y = y0 + Math.sin((x / S0) * TAU * 2 + ph) * amp; x ? g.lineTo(x, y) : g.moveTo(x, y); }
        g.stroke();
      }
    };
    blot(16, 20, 70, [th.ground[1], th.ground[2]], id === 'snow' || id === 'industrial' ? 0.15 : 0.35);
    switch (th.tile || id) {
      case 'grass':
        // erba tagliata a strisce, come nei circuiti
        for (let k = 0; k < 4; k++) { g.fillStyle = k % 2 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.035)'; g.fillRect(0, k * 64, S0, 64); }
        dots(1400, 1, 2.2, [th.ground[1], th.ground[2], shade(th.ground[0], -0.12)], 0.3, 0.8); break;
      case 'pavement': {
        // lastricato chiaro di città
        g.strokeStyle = 'rgba(80,70,55,0.16)'; g.lineWidth = 1.5; g.beginPath();
        for (let y = 0; y <= S0; y += 32) { g.moveTo(0, y); g.lineTo(S0, y); }
        for (let y = 0; y < S0; y += 32) for (let x = (y / 32) % 2 ? 32 : 0; x < S0; x += 64) { g.moveTo(x, y); g.lineTo(x, y + 32); }
        g.stroke(); dots(700, 1, 2, [th.ground[1], th.ground[2], '#a99f8d'], 0.3, 0.7); break;
      }
      case 'beach':
        ripples(14, 'rgba(160,120,60,0.10)', 4, 2.2); ripples(9, 'rgba(255,255,255,0.18)', 3, 1.5);
        dots(900, 1, 2.5, [th.ground[1], th.ground[2]], 0.35, 0.8); dots(26, 2, 3.2, ['#ffffff', '#f7c6a3', '#e9a7a0'], 0.7, 0.95); break;
      case 'desert':
        ripples(18, 'rgba(120,64,28,0.08)', 5, 2);
        dots(900, 1, 2.5, [th.ground[1], th.ground[2], '#b98450'], 0.3, 0.8); dots(60, 2, 4, ['#9b6a44', '#e9c08a'], 0.6, 0.9); break;
      case 'city': {
        g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 1.4; g.beginPath();
        for (let k = 0; k <= S0; k += 32) { g.moveTo(k, 0); g.lineTo(k, S0); g.moveTo(0, k); g.lineTo(S0, k); }
        g.stroke(); dots(500, 1, 2, ['#2c3036', '#50555d'], 0.3, 0.7); break;
      }
      case 'forest':
        dots(1500, 1, 2.5, ['#3a7428', '#5fa548', '#2f6420'], 0.35, 0.85);
        g.strokeStyle = 'rgba(30,70,20,0.45)'; g.lineWidth = 1.2; g.beginPath();
        for (let i = 0; i < 220; i++) { const x = r() * S0, y = r() * S0; g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 4, y - 4 - r() * 3); }
        g.stroke(); dots(40, 2, 3, ['#ffffff', '#ffe066', '#d7a6ff'], 0.8, 1); break;
      case 'snow':
        blot(10, 30, 60, ['#dfe8f1'], 0.18); dots(700, 1, 2, ['#ffffff', '#dfe9f2'], 0.5, 1); dots(90, 1, 1.5, ['#c8dcf0'], 0.6, 0.9); break;
      case 'stadium':
        g.fillStyle = 'rgba(255,255,255,0.075)'; g.fillRect(0, 0, S0 / 2, S0);
        dots(1500, 1, 2, ['#2f7f36', '#5ab85f', '#357f3b'], 0.3, 0.7); break;
      case 'industrial': {
        blot(8, 14, 40, ['#7f8286', '#85888c'], 0.12);
        g.strokeStyle = 'rgba(40,40,40,0.35)'; g.lineWidth = 2; g.beginPath();
        for (let k = 0; k <= S0; k += 128) { g.moveTo(k, 0); g.lineTo(k, S0); g.moveTo(0, k); g.lineTo(S0, k); }
        g.stroke(); dots(800, 1, 2, ['#77797d', '#a3a5a8'], 0.3, 0.8);
        g.strokeStyle = 'rgba(30,30,30,0.25)'; g.lineWidth = 1; g.beginPath();
        for (let i = 0; i < 6; i++) { let x = r() * S0, y = r() * S0; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 30; y += (r() - 0.5) * 30; g.lineTo(x, y); } }
        g.stroke(); break;
      }
      case 'volcano':
        dots(900, 1, 3, ['#2a1e1a', '#4d3a31', '#1c1412'], 0.4, 0.9); dots(40, 1, 2, ['#ff6a1a', '#ffb347'], 0.35, 0.7);
        g.strokeStyle = 'rgba(15,8,6,0.5)'; g.lineWidth = 1.5; g.beginPath();
        for (let i = 0; i < 10; i++) { let x = r() * S0, y = r() * S0; g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 34; y += (r() - 0.5) * 34; g.lineTo(x, y); } }
        g.stroke(); break;
      default: dots(1100, 1, 2.5, [th.ground[1], th.ground[2]], 0.35, 0.85);
    }
  });
}
function roadTile(th, id) {
  return tile(128, (g, S0) => {
    const r = rng(3);
    g.fillStyle = th.road; g.fillRect(0, 0, S0, S0);
    const dirt = id === 'desert' || id === 'volcano';
    for (let i = 0; i < (dirt ? 500 : 900); i++) {
      g.globalAlpha = 0.18 + r() * 0.3; g.fillStyle = r() < 0.5 ? shade(th.road, 0.18) : shade(th.road, -0.25);
      const z = dirt ? 1 + r() * 3 : 1 + r() * 1.2; g.fillRect(r() * S0, r() * S0, z, z);
    }
    g.globalAlpha = 1;
  });
}
function gravelTile(th) {
  return tile(64, (g, S0) => {
    const r = rng(5), base = th.gravel || '#c9b48e';
    g.fillStyle = base; g.fillRect(0, 0, S0, S0);
    for (let i = 0; i < 420; i++) { g.fillStyle = [shade(base, 0.3), shade(base, -0.25), '#9a9488', '#e8dcc0'][i % 4]; g.globalAlpha = 0.5 + r() * 0.5; const z = 1.2 + r() * 2.2; g.fillRect(r() * S0, r() * S0, z, z); }
    g.globalAlpha = 1;
  });
}
function waveTile() {
  return tile(256, (g, S0) => {
    const r = rng(9);
    g.strokeStyle = 'rgba(255,255,255,0.33)'; g.lineWidth = 2; g.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const x = r() * S0, y = r() * S0, w = 10 + r() * 22;
      for (const ox of [-S0, 0, S0]) for (const oy of [-S0, 0, S0]) { g.beginPath(); g.moveTo(x + ox - w / 2, y + oy); g.quadraticCurveTo(x + ox, y + oy - 4, x + ox + w / 2, y + oy); g.stroke(); }
    }
  });
}
function cloudSprite() {
  const c = cv(256, 256), g = c.getContext('2d'), r = rng(21);
  for (let i = 0; i < 9; i++) {
    const x = 70 + r() * 116, y = 80 + r() * 96, rad = 40 + r() * 46;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, TAU); g.fill();
  }
  return c;
}
export function lightSprite() {
  const c = cv(128, 128), g = c.getContext('2d');
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return c;
}
function adSprite([txt, bg, fg], font) {
  const c = cv(256, 64), g = c.getContext('2d');
  g.fillStyle = bg; g.fillRect(0, 0, 256, 64);
  g.fillStyle = fg; g.globalAlpha = 0.18; g.fillRect(0, 50, 256, 14); g.globalAlpha = 1;
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `34px ${font}`;
  const w = g.measureText(txt).width;
  if (w > 236) g.font = `${Math.floor(34 * 236 / w)}px ${font}`;
  g.fillText(txt, 128, 30);
  g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 4; g.strokeRect(2, 2, 252, 60);
  return c;
}

/* ---------- percorsi lungo la pista ---------- */
function rangePath(track, a, len, d, p = new Path2D()) {
  const s = track.s, N = track.N;
  for (let c = 0; c < len; c++) {
    const q = s[(a + c) % N], x = q.x + q.nx * d, y = q.y + q.ny * d;
    c ? p.lineTo(x, y) : p.moveTo(x, y);
  }
  return p;
}

export class Scenery {
  constructor(renderer) {
    this.R = renderer;
    this.vis = []; this.gq = []; this.glowPts = []; this.tumble = [];
    this.cloud = null; this.ads = null; this.adsFont = false;
  }

  setTrack(track, theme) {
    const ctx = this.R.ctx, sc = track.scene, id = track.theme, N = track.N, s = track.s;
    this.tr = track; this.th = theme; this.id = id; this.sc = sc; this.night = !!theme.night;
    this.tumble = [];
    this.groundPat = ctx.createPattern(groundTile(theme, id), 'repeat');
    this.roadPat = ctx.createPattern(roadTile(theme, id), 'repeat');
    this.gravelPat = ctx.createPattern(gravelTile(theme), 'repeat');
    this.wavePat = ctx.createPattern(waveTile(), 'repeat');
    if (!this.cloud) this.cloud = cloudSprite();
    const fontOk = !document.fonts || document.fonts.check('30px "Russo One"');
    if (!this.ads || (fontOk && !this.adsFont)) { this.ads = ADS.map((a) => adSprite(a, fontOk ? '"Russo One", sans-serif' : 'Impact, sans-serif')); this.adsFont = fontOk; }
    this.screenCv = cv(256, 112); this.screenTxt = '';
    this.wallSide = shade(theme.wall[0], -0.4);
    this.shadowCol = id === 'snow' ? 'rgba(60,90,130,0.24)' : this.night ? 'rgba(0,0,0,0.3)' : 'rgba(0,0,0,0.22)';

    /* pista, divisa in blocchi di segmenti: a ogni fotogramma si disegnano solo quelli inquadrati.
       Ogni blocco ha le sue vie di fuga, ghiaia, bordi, cordoli, traiettoria gommata e muri. */
    const hw = track.halfW, gp = !!theme.gp, WR = track.wallR, WL = track.wallL, open = track.open;
    const ks = new Float32Array(N);
    for (let i = 0; i < N; i++) { let t = 0; for (let o = -14; o <= 14; o++) t += s[(i + o + N) % N].k; ks[i] = t / 29; }
    const gravelOn = gp || { forest: 1, stadium: 1, beach: 1, snow: 1 }[id];
    const at = (i, lat) => { const p = s[i % N]; return [p.x + p.nx * lat, p.y + p.ny * lat]; };
    // nastro tra le distanze laterali f0(i) e f1(i) (con segno), per i segmenti [a, a+len]
    const ribbon = (P, a, len, f0, f1) => {
      for (let c = 0; c <= len; c++) { const [x, y] = at(a + c, f0((a + c) % N)); c ? P.lineTo(x, y) : P.moveTo(x, y); }
      for (let c = len; c >= 0; c--) { const [x, y] = at(a + c, f1((a + c) % N)); P.lineTo(x, y); }
      P.closePath();
    };
    const line = (P, a, len, f, skipOpen) => {
      let pen = false;
      for (let c = 0; c <= len; c++) {
        const i = (a + c) % N;
        if (skipOpen && open[i]) { pen = false; continue; }
        const [x, y] = at(i, f(i)); pen ? P.lineTo(x, y) : P.moveTo(x, y); pen = true;
      }
    };
    const asph = theme.asphaltRunoff ? 30 : 0;
    const CH = 48;
    this.chunks = [];
    let wallLen = [0, 0];
    for (let a = 0; a < N; a += CH) {
      const len = Math.min(CH, N - a);
      const ch = { a, len, bb: [Infinity, Infinity, -Infinity, -Infinity] };
      for (let c = 0; c <= len; c++) {
        const i = (a + c) % N, p = s[i], m = Math.max(WR[i], WL[i]) + 60;
        ch.bb[0] = Math.min(ch.bb[0], p.x - m); ch.bb[1] = Math.min(ch.bb[1], p.y - m); ch.bb[2] = Math.max(ch.bb[2], p.x + m); ch.bb[3] = Math.max(ch.bb[3], p.y + m);
      }
      ch.road = new Path2D(); line(ch.road, a, len, () => 0);
      if (gp) {
        ch.runoff = new Path2D();
        ribbon(ch.runoff, a, len, () => 0, (i) => WR[i]); ribbon(ch.runoff, a, len, () => 0, (i) => -WL[i]);
        if (asph) {
          ch.asph = new Path2D();
          ribbon(ch.asph, a, len, () => 0, (i) => Math.min(WR[i], hw + asph)); ribbon(ch.asph, a, len, () => 0, (i) => -Math.min(WL[i], hw + asph));
        }
      }
      ch.edges = new Path2D();
      if (theme.kerb) { line(ch.edges, a, len, () => hw - 7, true); line(ch.edges, a, len, () => -(hw - 7), true); }
      ch.rubber = new Path2D();
      line(ch.rubber, a, len, (i) => Math.max(-hw * 0.55, Math.min(hw * 0.55, ks[i] * 15000)));
      ch.walls = []; ch.wallOff = [];
      for (const [k, W, sg] of [[0, WR, 1], [1, WL, -1]]) {
        const P = new Path2D(); line(P, a, len, (i) => sg * W[i], true); ch.walls.push(P); ch.wallOff.push(wallLen[k]);
        for (let c = 0; c < len; c++) { const [x0, y0] = at(a + c, sg * W[(a + c) % N]), [x1, y1] = at(a + c + 1, sg * W[(a + c + 1) % N]); wallLen[k] += Math.hypot(x1 - x0, y1 - y0); }
      }
      ch.kerb0 = new Path2D(); ch.kerb1 = new Path2D(); ch.gravel = new Path2D();
      this.chunks.push(ch);
    }
    // cordoli a blocchi alterni (si raccordano tra un blocco e l'altro senza salti di colore) e ghiaia
    const quad = (P, i, l0, l1) => { const [ax, ay] = at(i, l0), [bx, by] = at(i + 1, l0), [cx2, cy2] = at(i + 1, l1), [dx, dy] = at(i, l1); P.moveTo(ax, ay); P.lineTo(bx, by); P.lineTo(cx2, cy2); P.lineTo(dx, dy); P.closePath(); };
    const chunkOf = (i) => this.chunks[Math.min(this.chunks.length - 1, Math.floor((i % N) / CH))];
    for (const k of sc.kerbs) {
      for (let c = 0; c < k.len; c++) {
        const i = (k.a + c) % N, ch = chunkOf(i);
        for (const sg of [1, -1]) quad(i % 2 ? ch.kerb1 : ch.kerb0, i, sg * (hw - 2), sg * (hw + 11));
      }
    }
    if (gravelOn) {
      for (const g of sc.gravel) {
        const W = g.side > 0 ? WR : WL, inner = hw + (gp ? asph + 8 : 12);
        for (let c = 0; c < g.len; c++) {
          const i = (g.a + c) % N, j = (i + 1) % N;
          const taper = Math.min(c, g.len - 1 - c, 3) / 3;
          const o0 = W[i] - 10, o1 = W[j] - 10;
          if (Math.min(o0, o1) - inner < 18) continue;
          const lim0 = inner + (o0 - inner) * (0.35 + 0.65 * taper), lim1 = inner + (o1 - inner) * (0.35 + 0.65 * Math.min(c + 1, g.len - 2 - c, 3) / 3);
          const P = chunkOf(i).gravel, sg = g.side;
          const [ax, ay] = at(i, sg * inner), [bx, by] = at(i + 1, sg * inner), [cx2, cy2] = at(i + 1, sg * Math.max(inner, lim1)), [dx, dy] = at(i, sg * Math.max(inner, lim0));
          P.moveTo(ax, ay); P.lineTo(bx, by); P.lineTo(cx2, cy2); P.lineTo(dx, dy); P.closePath();
        }
      }
    }
    {
      const r = rng(17), marks = new Path2D();
      for (const k of sc.kerbs) {
        if (k.peak < 1 / 520) continue;
        for (let m = 0; m < 3; m++) {
          const a = (k.a - 12 - Math.floor(r() * 6) + N) % N, len = 6 + Math.floor(r() * 7);
          const lat0 = (r() - 0.5) * hw * 0.9;
          for (const wv of [-11, 11]) {
            for (let c = 0; c < len; c++) {
              const p = s[(a + c) % N], lat = lat0 + wv + Math.sin(c * 0.9 + m) * 2;
              c ? marks.lineTo(p.x + p.nx * lat, p.y + p.ny * lat) : marks.moveTo(p.x + p.nx * lat, p.y + p.ny * lat);
            }
          }
        }
      }
      this.marks = marks;
      const patches = new Path2D();
      if (!['desert', 'volcano', 'snow'].includes(id)) {
        for (let n = 0; n < N / 22; n++) {
          const i = Math.floor(r() * N), p = s[i], lat = (r() - 0.5) * hw * 1.2;
          const w = 26 + r() * 50, l = 16 + r() * 26, a = p.h + (r() - 0.5) * 0.2;
          polyTo(patches, rectPts({ x: p.x + p.nx * lat, y: p.y + p.ny * lat, rot: a }, w, l));
        }
      }
      this.patches = patches;
    }
    /* ponte (Suzuka): impalcato disegnato sopra la strada di sotto e sopra le auto che ci passano */
    this.deck = null;
    if (track.bridge) {
      const { up, K } = track.bridge, a = (up - K + N) % N, len = 2 * K;
      const d = { road: new Path2D(), edges: new Path2D(), rails: new Path2D(), slab: new Path2D(), shadow: new Path2D(), x: s[up].x, y: s[up].y, rad: len * track.spacing };
      line(d.road, a, len, () => 0);
      line(d.edges, a, len, () => hw - 7); line(d.edges, a, len, () => -(hw - 7));
      line(d.rails, a, len, () => hw + 14); line(d.rails, a, len, () => -(hw + 14));
      ribbon(d.slab, a, len, () => -(hw + 18), () => hw + 18);
      ribbon(d.shadow, a + 2, len - 4, () => -(hw + 18), () => hw + 18);
      this.deck = d;
    }
    /* galleria (Monaco): copertura sopra la pista, trasparente quando ci si passa dentro */
    this.tunnel = null;
    if (track.def.tunnel) {
      const a = track.atM(track.def.tunnel[0]), b = track.atM(track.def.tunnel[1]), len = (b - a + N) % N;
      const t = { a, len, roof: new Path2D(), lights: new Path2D(), mid: new Path2D(), alpha: 1 };
      line(t.mid, a, len, () => 0);
      ribbon(t.roof, a, len, (i) => -(WL[i] + 26), (i) => WR[i] + 26);
      line(t.lights, a, len, (i) => WR[i] - 4); line(t.lights, a, len, (i) => -(WL[i] - 4));
      t.bb = [Infinity, Infinity, -Infinity, -Infinity];
      for (let c = 0; c <= len; c++) { const p = s[(a + c) % N]; t.bb[0] = Math.min(t.bb[0], p.x - 200); t.bb[1] = Math.min(t.bb[1], p.y - 200); t.bb[2] = Math.max(t.bb[2], p.x + 200); t.bb[3] = Math.max(t.bb[3], p.y + 200); }
      this.tunnel = t;
    }
    /* corsia dei box: asfalto, muretto, linea della corsia veloce e piazzole */
    this.pit = null;
    if (sc.pit) {
      const P0 = sc.pit, sd = P0.side, a = P0.a, len = P0.len;
      const pit = { lane: new Path2D(), wall: new Path2D(), fast: new Path2D(), boxes: new Path2D(), bb: [Infinity, Infinity, -Infinity, -Infinity] };
      ribbon(pit.lane, a, len, () => sd * P0.o0, () => sd * P0.o1);
      // ingresso e uscita: raccordi in diagonale verso la pista
      for (const [i0, i1] of [[a - 12, a], [a + len + 12, a + len]]) {
        const [x0, y0] = at((i0 + N) % N, sd * (hw + 10)), [x1, y1] = at(i1 % N, sd * P0.o0), [x2, y2] = at(i1 % N, sd * P0.o1), [x3, y3] = at((i0 + N) % N, sd * (hw + 40));
        pit.lane.moveTo(x0, y0); pit.lane.lineTo(x1, y1); pit.lane.lineTo(x2, y2); pit.lane.lineTo(x3, y3); pit.lane.closePath();
      }
      line(pit.wall, a, len, () => sd * (P0.o0 - 5));
      line(pit.fast, a, len, () => sd * (P0.o0 + 26));
      for (let q = 4; q <= len - 2; q += P0.G) { const [x0, y0] = at((a + q) % N, sd * (P0.o0 + 30)), [x1, y1] = at((a + q) % N, sd * P0.o1); pit.boxes.moveTo(x0, y0); pit.boxes.lineTo(x1, y1); }
      for (let c = -12; c <= len + 12; c++) { const [x, y] = at((a + c + N) % N, sd * P0.o1); pit.bb[0] = Math.min(pit.bb[0], x); pit.bb[1] = Math.min(pit.bb[1], y); pit.bb[2] = Math.max(pit.bb[2], x); pit.bb[3] = Math.max(pit.bb[3], y); }
      this.pit = pit;
    }
    /* cavalcavia (la vecchia sopraelevata di Monza sopra la pista) */
    this.overpass = null;
    if (sc.overpass) {
      const o = sc.overpass, path = polyTo(new Path2D(), o.pts, false);
      this.overpass = { ...o, path, hi: polyTo(new Path2D(), offsetLine(o.pts, o.w * 0.28), false), alpha: 1, rad: (o.pts.length / 2) * 16 };
    }

    /* aree e "fiumi" */
    for (const a of sc.areas) {
      a._p = polyTo(new Path2D(), a.pts);
      if (a.line) a._line = polyTo(new Path2D(), a.line, false);
      if (a.cracks) { a._cr = new Path2D(); for (const c of a.cracks) if (c.length >= 4) polyTo(a._cr, c, false); }
      if (a.kind === 'parking') {
        const L = new Path2D(), [x0, y0, x1, y1] = a.bbox;
        for (let row = 0; row < 3; row++) for (let col = 0; col <= 9; col++) { const x = x0 + 5 + col * 41, y = y0 + 40 + row * 85; L.moveTo(x, y - 34); L.lineTo(x, y + 34); }
        L.rect(x0 + 3, y0 + 3, x1 - x0 - 6, y1 - y0 - 6);
        a._lines = L;
      }
    }
    for (const r of sc.rivers) {
      r._p = polyTo(new Path2D(), r.pts, false);
      if (r.kind === 'rail') { r._r = new Path2D(); polyTo(r._r, offsetLine(r.pts, 10), false); polyTo(r._r, offsetLine(r.pts, -10), false); }
      if (r.kind === 'banking') { r._hi = polyTo(new Path2D(), offsetLine(r.pts, r.w * 0.28), false); r._ln = polyTo(new Path2D(), offsetLine(r.pts, -r.w * 0.1), false); }
      r.bbox = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < r.pts.length; i += 2) { r.bbox[0] = Math.min(r.bbox[0], r.pts[i]); r.bbox[1] = Math.min(r.bbox[1], r.pts[i + 1]); r.bbox[2] = Math.max(r.bbox[2], r.pts[i]); r.bbox[3] = Math.max(r.bbox[3], r.pts[i + 1]); }
    }
    this.cracks = new Path2D();
    for (const c of sc.cracks) if (c.length >= 4) polyTo(this.cracks, c, false);

    /* pubblico e recinzioni */
    this.crowds = sc.crowds.map((c) => {
      const r = rng(Math.floor(c.v * 1e6) + 1), ppl = [];
      for (let q = 0; q < c.len; q++) {
        const p = s[(c.a + q) % N];
        for (let o = c.o0 + 5; o < c.o1 - 3; o += 8.5) for (let t = 0; t < 2; t++) {
          if (r() < 0.12) continue;
          const lat = c.side * (o + (r() - 0.5) * 4), tt = (t - 0.5) * 8 + (r() - 0.5) * 3;
          ppl.push(p.x + p.nx * lat + p.tx * tt, p.y + p.ny * lat + p.ty * tt, Math.floor(r() * PEOPLE.length), r() * TAU);
        }
      }
      const fence = rangePath(track, c.a, c.len, c.side * (c.o0 - 4));
      const mid = s[(c.a + (c.len >> 1)) % N];
      return { ppl, fence, x: mid.x + mid.nx * c.side * (c.o0 + c.o1) / 2, y: mid.y + mid.ny * c.side * (c.o0 + c.o1) / 2, rad: c.len * 9 + 60 };
    });

    /* oggetti alti, ombre, oggetti bassi */
    this.tall = []; this.low = []; this.vents = [];
    const B = (this.shadowB = new Map());
    const bucket = (x, y) => { const k = Math.floor(x / 700) * 10007 + Math.floor(y / 700); let p = B.get(k); if (!p) B.set(k, (p = new Path2D())); return p; };
    const shPoly = (pts) => { const h = hull(pts); if (h.length >= 6) polyTo(bucket(h[0], h[1]), h); };
    const shCircle = (x, y, r) => { const p = bucket(x, y); p.moveTo(x + r, y); p.arc(x, y, r, 0, TAU); };
    const shPole = (x, y, h, w) => { const l = Math.hypot(SX, SY), px = (-SY / l) * w / 2, py = (SX / l) * w / 2; shPoly([x + px, y + py, x - px, y - py, x + SX * h - px, y + SY * h - py, x + SX * h + px, y + SY * h + py]); };
    const T = (k, o, rad) => this.tall.push({ k, o, x: o.x, y: o.y, rad, d2: 0 });

    for (const d of track.decos) {
      if (d.type === 'vent') this.vents.push(d);
      if (!TALL[d.type]) { this.low.push(d); continue; }
      T(d.type, d, (d.w || d.r) + 30);
      switch (d.type) {
        case 'tree': shCircle(d.x + SX * 46, d.y + SY * 46, d.r * 0.95); break;
        case 'pine': shCircle(d.x + SX * 26, d.y + SY * 26, d.r * 0.8); shPole(d.x, d.y, 60, 5); break;
        case 'palm': {
          const lx = Math.cos(d.rot) * 16, ly = Math.sin(d.rot) * 16, cx = d.x + lx + SX * 62, cy = d.y + ly + SY * 62, st = [];
          for (let k = 0; k < 14; k++) { const an = d.rot + (k / 14) * TAU, rr = k % 2 ? d.r * 0.28 : d.r; st.push(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr); }
          polyTo(bucket(cx, cy), st); shPole(d.x, d.y, 62, 5); break;
        }
        case 'cactus': shCircle(d.x + SX * 24, d.y + SY * 24, d.r * 0.6); shPole(d.x, d.y, 24, d.r * 0.5); break;
        case 'umbrella': shCircle(d.x + SX * 22, d.y + SY * 22, d.r); break;
        case 'flag': shPole(d.x, d.y, 40, 2.5); break;
        case 'lamp': shPole(d.x, d.y, 44, 3); break;
        case 'stand': shPoly([...rectPts(d, d.w, d.h), ...shifted(rectPts(d, d.w, d.h), 44)]); break;
      }
    }
    for (const p of sc.props) {
      switch (p.type) {
        case 'pier': this.low.push(p); continue;
        case 'boat': T('boat', p, p.kind === 'yacht' ? p.len * 0.6 + 20 : 90); continue;
        case 'wheel': {
          const ca = Math.cos(p.rot), sa = Math.sin(p.rot);
          for (const u of [-0.32, 0.32]) for (const sg of [-1, 1]) shPole(p.x + ca * p.r * u - sa * 26 * sg, p.y + sa * p.r * u + ca * 26 * sg, p.r + 26, 6);
          T('wheel', p, p.r * 2 + 60); continue;
        }
        case 'box': {
          p._c = rectPts(p, p.w, p.l); p._n = normals(p._c);
          const base = p.col || { garage: '#e9ecef', hangar: '#8b949c', casino: '#efe2c4' }[p.kind] || { building: ['#5c6372', '#6b5d58', '#4f5d6b', '#666a5c', '#4a4f63', '#70675e'][Math.floor(p.v * 6)], container: ['#c0392b', '#2471a3', '#d68910', '#1e8449', '#7d3c98', '#5d6d7e'][Math.floor(p.v * 6)], warehouse: '#9aa3ab', cabin: '#7a4e2a', chalet: '#8a5a3a', tower: '#e8e8e8' }[p.kind] || '#888888';
          p._base = base;
          p._wc = []; for (let e = 0; e < 4; e++) p._wc.push(litC(base, p._n[e * 2], p._n[e * 2 + 1]));
          p._roofC = p.roof || { garage: '#c9ced3', hangar: '#9aa3ab', casino: '#7fa892' }[p.kind] || { building: shade(base, -0.15), container: shade(base, 0.08), warehouse: '#b9c0c7', cabin: '#4e3a2a', chalet: '#f4f8fb', tower: '#d62828' }[p.kind];
          if (p.kind === 'building') {
            const r = rng(Math.floor(p.v * 1e6) + 3), det = [];
            for (let k = 0; k < 2 + Math.floor(r() * 4); k++) det.push([(r() - 0.5) * (p.w - 40), (r() - 0.5) * (p.l - 40), 10 + r() * 16, 8 + r() * 12]);
            p._det = det; p._heli = p.h > 200 && r() < 0.6; p._tank = r() < 0.4 ? [(r() - 0.5) * (p.w - 50), (r() - 0.5) * (p.l - 50)] : null;
          }
          const hh = p.kind === 'chalet' || p.kind === 'cabin' ? p.h + 18 : p.h;
          shPoly([...p._c, ...shifted(p._c, hh)]);
          T('box', p, Math.hypot(p.w, p.l) / 2 + 10);
          continue;
        }
        case 'mesa': {
          if (signedArea(p.pts) < 0) { const q = []; for (let i = p.pts.length - 2; i >= 0; i -= 2) q.push(p.pts[i], p.pts[i + 1]); p.pts = q; }
          p._n = normals(p.pts); p._top = polyTo(new Path2D(), p.pts);
          const bands = [['#9c4a26', 0, 0.3], ['#c0683a', 0.3, 0.5], ['#a9542e', 0.5, 0.78], ['#d4895a', 0.78, 1]];
          p._bands = bands.map(([c, a, b]) => ({ a: a * p.h, b: b * p.h, cols: Array.from({ length: p.pts.length / 2 }, (_, e) => litC(c, p._n[e * 2], p._n[e * 2 + 1], 0.3)) }));
          const r = rng(Math.floor(p.v * 1e6) + 5), det = new Path2D();
          for (let k = 0; k < 18; k++) { const an = r() * TAU, rr = r() * p.r * 0.55; det.moveTo(p.x + Math.cos(an) * rr + 6, p.y + Math.sin(an) * rr); det.arc(p.x + Math.cos(an) * rr, p.y + Math.sin(an) * rr, 4 + r() * 6, 0, TAU); }
          p._det = det;
          shPoly([...p.pts, ...shifted(p.pts, p.h)]);
          T('mesa', p, p.r + 20);
          continue;
        }
        case 'cone': {
          const K = 7, r = rng(Math.floor(p.v * 1e6) + 7);
          p._rings = [];
          for (let k = 0; k <= K; k++) {
            const f = k / K, rad = p.r * (1 - 0.62 * f), h = p.h * Math.pow(f, 0.85);
            const pts = [];
            for (let q = 0; q < 24; q++) { const an = (q / 24) * TAU; const rr = rad * (1 + 0.07 * Math.sin(an * 3 + k * 1.7) + 0.04 * (r() - 0.5)); pts.push(p.x + Math.cos(an) * rr, p.y + Math.sin(an) * rr); }
            const hl = pts.map((v, i) => (i % 2 ? p.y + (v - p.y) * 0.84 + LY * rad * 0.1 : p.x + (v - p.x) * 0.84 + LX * rad * 0.1));
            p._rings.push({ h, path: polyTo(new Path2D(), pts), hl: polyTo(new Path2D(), hl), c: shade('#4a3329', -0.3 + f * 0.4), c2: shade('#6e5040', -0.2 + f * 0.45) });
          }
          p._crater = new Path2D(); p._crater.arc(p.x, p.y, p.r * 0.3, 0, TAU);
          p._lava = new Path2D(); p._lava.arc(p.x, p.y, p.r * 0.21, 0, TAU);
          shPoly([...circlePts(p.x, p.y, p.r, 20), ...circlePts(p.x + SX * p.h, p.y + SY * p.h, p.r * 0.38, 12)]);
          T('cone', p, p.r + 20);
          continue;
        }
        case 'spire': {
          const r = rng(Math.floor(p.v * 1e6) + 9), pts = [];
          for (let k = 0; k < 5; k++) { const an = (k / 5) * TAU + r() * 0.5; pts.push(p.x + Math.cos(an) * p.r * (0.8 + r() * 0.4), p.y + Math.sin(an) * p.r * (0.8 + r() * 0.4)); }
          p._b = pts; p._ax = p.x + (r() - 0.5) * p.r * 0.5; p._ay = p.y + (r() - 0.5) * p.r * 0.5;
          const base = p.dark ? '#2b1f1c' : '#a5532d';
          p._fc = []; const n = normals(pts); for (let e = 0; e < 5; e++) p._fc.push(litC(base, n[e * 2], n[e * 2 + 1], 0.45));
          shPoly([...pts, p._ax + SX * p.h, p._ay + SY * p.h]);
          T('spire', p, p.r + 10);
          continue;
        }
        case 'ship': {
          const L = p.len, W = p.wid, loc = [[-L / 2, -W / 2], [L / 2 - W * 1.1, -W / 2], [L / 2 - W * 0.45, -W * 0.36], [L / 2, 0], [L / 2 - W * 0.45, W * 0.36], [L / 2 - W * 1.1, W / 2], [-L / 2, W / 2], [-L / 2 - 6, 0]];
          p._h = loc.flatMap(([a, b]) => local(p, a, b));
          if (signedArea(p._h) < 0) { const q = []; for (let i = p._h.length - 2; i >= 0; i -= 2) q.push(p._h[i], p._h[i + 1]); p._h = q; }
          p._n = normals(p._h); p._deck = polyTo(new Path2D(), p._h);
          p._hc = []; for (let e = 0; e < p._h.length / 2; e++) p._hc.push([litC('#22303f', p._n[e * 2], p._n[e * 2 + 1]), litC('#a3242c', p._n[e * 2], p._n[e * 2 + 1])]);
          const r = rng(Math.floor(p.v * 1e6) + 11), parts = [];
          for (let col = 0; col < 5; col++) for (let row = 0; row < 3; row++) {
            if (r() < 0.15) continue;
            const lx = -L / 2 + 110 + col * ((L - W * 1.3 - 110) / 5) + 30, ly = (row - 1) * (W * 0.29);
            const [x, y] = local(p, lx, ly), lv = 1 + Math.floor(r() * 3);
            const o = { x, y, w: (L - W * 1.3 - 110) / 5 - 6, l: W * 0.27, rot: p.rot, z0: 24, h: 24 + lv * 22, kind: 'container', v: r() };
            o._c = rectPts(o, o.w, o.l); o._n = normals(o._c);
            const base = ['#c0392b', '#2471a3', '#d68910', '#1e8449', '#7d3c98', '#5d6d7e'][Math.floor(o.v * 6)];
            o._wc = []; for (let e = 0; e < 4; e++) o._wc.push(litC(base, o._n[e * 2], o._n[e * 2 + 1])); o._roofC = shade(base, 0.08); o._base = base;
            parts.push(o);
          }
          const [bx, by] = local(p, -L / 2 + 50, 0);
          const br = { x: bx, y: by, w: 70, l: W * 0.8, rot: p.rot, z0: 24, h: 104, kind: 'bridge' };
          br._c = rectPts(br, br.w, br.l); br._n = normals(br._c); br._base = '#eef0f2';
          br._wc = []; for (let e = 0; e < 4; e++) br._wc.push(litC('#eef0f2', br._n[e * 2], br._n[e * 2 + 1])); br._roofC = '#d9dde1';
          parts.push(br);
          p._parts = parts;
          shPoly([...p._h, ...shifted(p._h, 24)]); shPoly([...br._c, ...shifted(br._c, 104)]);
          T('ship', p, L / 2 + 20);
          continue;
        }
        case 'crane': {
          p._legs = [[-36, -50], [36, -50], [36, 50], [-36, 50]].map(([a, b]) => local(p, b, a));
          p._col = p.v < 0.5 ? '#1f6fb2' : '#c0392b';
          for (const [x, y] of p._legs) shPole(x, y, p.h, 7);
          const boom = [...local(p, -130, -10), ...local(p, 360, -10), ...local(p, 360, 10), ...local(p, -130, 10)];
          shPoly([...shifted(boom, p.h), ...shifted(boom, p.h - 4)]);
          T('crane', p, 380);
          continue;
        }
        case 'flood': shPole(p.x, p.y, p.h, 7); shPoly(shifted(rectPts(p, 22, 56), p.h)); T('flood', p, 50); continue;
        case 'screen': {
          const A = local(p, 0, -p.w / 2), Bq = local(p, 0, p.w / 2), A2 = local(p, -56, -p.w / 2), B2 = local(p, -56, p.w / 2);
          shPoly([A[0] + SX * 60, A[1] + SY * 60, Bq[0] + SX * 60, Bq[1] + SY * 60, B2[0] + SX * 150, B2[1] + SY * 150, A2[0] + SX * 150, A2[1] + SY * 150]);
          shPole(A[0], A[1], 60, 8); shPole(Bq[0], Bq[1], 60, 8);
          T('screen', p, p.w / 2 + 20);
          continue;
        }
        case 'tank': shPoly([...circlePts(p.x, p.y, p.r), ...circlePts(p.x + SX * p.h, p.y + SY * p.h, p.r)]); T('tank', p, p.r + 10); continue;
      }
    }
    for (const b of sc.boards) {
      const c = Math.cos(b.rot), sn = Math.sin(b.rot), fx = -(-sn) * b.side, fy = -c * b.side; // normale frontale (verso la pista)
      b._f = [fx, fy]; b._r = [fy, -fx];
      const ax = b.x - b._r[0] * b.w / 2, ay = b.y - b._r[1] * b.w / 2, bx = b.x + b._r[0] * b.w / 2, by = b.y + b._r[1] * b.w / 2;
      b._a = [ax, ay, bx, by];
      shPoly([ax + SX * 3, ay + SY * 3, bx + SX * 3, by + SY * 3, bx - fx * 20 + SX * 28, by - fy * 20 + SY * 28, ax - fx * 20 + SX * 28, ay - fy * 20 + SY * 28]);
      T('board', b, b.w / 2 + 10);
    }
    if (sc.gantry) {
      const g = sc.gantry;
      for (const sd of [-1, 1]) shPole(g.x + g.nx * sd * g.span, g.y + g.ny * sd * g.span, 80, 10);
      const beam = [];
      for (const [t, n] of [[-9, -g.span - 8], [9, -g.span - 8], [9, g.span + 8], [-9, g.span + 8]]) beam.push(g.x + Math.cos(g.h) * t + g.nx * n, g.y + Math.sin(g.h) * t + g.ny * n);
      shPoly([...shifted(beam, 80), ...shifted(beam, 62)]);
      this.tall.push({ k: 'gantry', o: g, x: g.x, y: g.y, rad: g.span + 30, d2: 0 });
    }
    this.lowPeople = PEOPLE;

    /* particelle "meteo" in spazio schermo, con parallasse */
    const wr = rng(31);
    const nW = { snow: 150, forest: 16, volcano: 70, desert: 34 }[id] || 0;
    this.wx = Array.from({ length: nW }, () => [wr(), wr(), Math.floor(wr() * 3), wr()]);
  }

  /* ---------- terreno: pattern, acqua, lava, strade, binari ---------- */
  ground(ctx) {
    const R = this.R, v = R.view, t = R.time, sc = this.sc, hq = R.quality === 'high';
    ctx.fillStyle = this.groundPat; ctx.fillRect(v.x0, v.y0, v.x1 - v.x0, v.y1 - v.y0);
    if (sc.streets) this.streets(ctx);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const r of sc.rivers) {
      const b = r.bbox, m = r.w + 40;
      if (b[2] < v.x0 - m || b[0] > v.x1 + m || b[3] < v.y0 - m || b[1] > v.y1 + m) continue;
      switch (r.kind) {
        case 'wash':
          ctx.strokeStyle = 'rgba(232,196,140,0.55)'; ctx.lineWidth = r.w + 30; ctx.stroke(r._p);
          ctx.strokeStyle = '#c38d58'; ctx.lineWidth = r.w; ctx.stroke(r._p);
          ctx.strokeStyle = 'rgba(150,100,60,0.5)'; ctx.lineWidth = r.w * 0.35; ctx.setLineDash([4, 16]); ctx.stroke(r._p); ctx.setLineDash([]);
          break;
        case 'creek':
          ctx.strokeStyle = '#6b5a3a'; ctx.lineWidth = r.w + 16; ctx.stroke(r._p);
          ctx.strokeStyle = '#3b88b5'; ctx.lineWidth = r.w; ctx.stroke(r._p);
          if (hq) { ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 3; ctx.setLineDash([14, 26]); ctx.lineDashOffset = -t * 40; ctx.stroke(r._p); ctx.setLineDash([]); ctx.lineDashOffset = 0; }
          break;
        case 'lava': {
          const pulse = 0.85 + 0.15 * Math.sin(t * 2.2 + r.w);
          ctx.strokeStyle = '#1c0d09'; ctx.lineWidth = r.w + 24; ctx.stroke(r._p);
          ctx.strokeStyle = '#8f1d07'; ctx.lineWidth = r.w + 8; ctx.stroke(r._p);
          ctx.globalAlpha = pulse; ctx.strokeStyle = '#ff5a10'; ctx.lineWidth = r.w; ctx.stroke(r._p);
          ctx.strokeStyle = '#ffd23f'; ctx.lineWidth = r.w * 0.35; ctx.setLineDash([18, 30]); ctx.lineDashOffset = -t * 26; ctx.stroke(r._p);
          ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.globalAlpha = 1;
          break;
        }
        case 'banking':
          // vecchia sopraelevata: argine, cemento a lastre, parte alta più chiara
          ctx.lineCap = 'butt';
          ctx.strokeStyle = 'rgba(40,60,30,0.35)'; ctx.lineWidth = r.w + 46; ctx.stroke(r._p);
          ctx.strokeStyle = '#7d796f'; ctx.lineWidth = r.w + 14; ctx.stroke(r._p);
          ctx.strokeStyle = '#bab5a8'; ctx.lineWidth = r.w; ctx.stroke(r._p);
          ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = r.w * 0.36; ctx.stroke(r._hi);
          ctx.strokeStyle = 'rgba(70,65,55,0.28)'; ctx.lineWidth = r.w; ctx.setLineDash([3, 41]); ctx.stroke(r._p); ctx.setLineDash([]);
          ctx.strokeStyle = 'rgba(70,65,55,0.35)'; ctx.lineWidth = 2; ctx.stroke(r._ln);
          ctx.lineCap = 'round';
          break;
        case 'rail':
          ctx.lineCap = 'butt';
          ctx.strokeStyle = '#8b8781'; ctx.lineWidth = r.w + 10; ctx.stroke(r._p);
          ctx.strokeStyle = '#5b4330'; ctx.lineWidth = r.w; ctx.setLineDash([7, 11]); ctx.stroke(r._p); ctx.setLineDash([]);
          ctx.strokeStyle = '#c9cdd2'; ctx.lineWidth = 3; ctx.stroke(r._r);
          ctx.lineCap = 'round';
          break;
      }
    }
    for (const a of sc.areas) {
      const b = a.bbox;
      if (b[2] < v.x0 - 80 || b[0] > v.x1 + 80 || b[3] < v.y0 - 80 || b[1] > v.y1 + 80) continue;
      this.area(ctx, a, t, hq);
    }
    const pit = this.pit;
    if (pit && !(pit.bb[2] < v.x0 - 60 || pit.bb[0] > v.x1 + 60 || pit.bb[3] < v.y0 - 60 || pit.bb[1] > v.y1 + 60)) {
      ctx.fillStyle = '#50545a'; ctx.fill(pit.lane);
      ctx.lineCap = 'butt';
      ctx.strokeStyle = '#c9ccd0'; ctx.lineWidth = 10; ctx.stroke(pit.wall);
      ctx.strokeStyle = '#f2f2f2'; ctx.lineWidth = 3; ctx.stroke(pit.fast); ctx.stroke(pit.boxes);
      ctx.strokeStyle = 'rgba(255,214,0,0.8)'; ctx.lineWidth = 2; ctx.setLineDash([10, 10]); ctx.stroke(pit.wall); ctx.setLineDash([]);
      ctx.lineCap = 'round';
    }
    if (sc.cracks.length) {
      const pulse = 0.55 + 0.45 * Math.sin(t * 1.7);
      ctx.strokeStyle = `rgba(255,80,20,${0.25 * pulse})`; ctx.lineWidth = 8; ctx.stroke(this.cracks);
      ctx.strokeStyle = '#ff9a3c'; ctx.globalAlpha = 0.6 + 0.4 * pulse; ctx.lineWidth = 2.2; ctx.stroke(this.cracks); ctx.globalAlpha = 1;
    }
  }

  water(ctx, a, deep, mid, shallow, t, hq) {
    ctx.fillStyle = deep; ctx.fill(a._p);
    ctx.save(); ctx.clip(a._p);
    ctx.strokeStyle = mid; ctx.lineWidth = 150; ctx.stroke(a._line || a._p);
    ctx.strokeStyle = shallow; ctx.lineWidth = 60; ctx.stroke(a._line || a._p);
    if (hq && this.wavePat.setTransform) {
      const v = this.R.view;
      this.wavePat.setTransform(new DOMMatrix([1, 0, 0, 1, Math.sin(t * 0.4) * 30 + t * 8, Math.cos(t * 0.33) * 20]));
      const b = a.bbox, x0 = Math.max(v.x0, b[0]), y0 = Math.max(v.y0, b[1]), x1 = Math.min(v.x1, b[2]), y1 = Math.min(v.y1, b[3]);
      ctx.fillStyle = this.wavePat; if (x1 > x0 && y1 > y0) ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
    ctx.restore();
  }

  area(ctx, a, t, hq) {
    switch (a.kind) {
      case 'sea': {
        ctx.strokeStyle = 'rgba(190,160,100,0.5)'; ctx.lineWidth = 80; ctx.stroke(a._line);
        this.water(ctx, a, '#1d8cc2', '#2fa8d4', '#79d3e2', t, hq);
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 7 + 3 * Math.sin(t * 1.3);
        ctx.setLineDash([36, 14]); ctx.lineDashOffset = -t * 10; ctx.stroke(a._line);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 3; ctx.save(); ctx.translate(0, 26 + 10 * Math.sin(t * 0.9)); ctx.setLineDash([60, 40]); ctx.stroke(a._line); ctx.restore();
        ctx.setLineDash([]); ctx.lineDashOffset = 0;
        break;
      }
      case 'harbor': {
        const v = this.R.view, q = a.quay;
        this.water(ctx, a, '#1f5a70', '#1b4f63', '#1b4f63', t, hq);
        ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.fillRect(v.x0, q, v.x1 - v.x0, 26);
        ctx.fillStyle = '#b3b2ab'; ctx.fillRect(v.x0, q - 34, v.x1 - v.x0, 34);
        ctx.fillStyle = '#f2c230'; ctx.fillRect(v.x0, q - 30, v.x1 - v.x0, 4);
        ctx.fillStyle = '#2b2b2b';
        for (let x = Math.floor(v.x0 / 80) * 80; x < v.x1; x += 80) { ctx.beginPath(); ctx.arc(x, q - 10, 5, 0, TAU); ctx.fill(); }
        ctx.fillStyle = '#1a1a1a';
        for (let x = Math.floor(v.x0 / 80) * 80 + 40; x < v.x1; x += 80) ctx.fillRect(x - 9, q - 2, 18, 6);
        break;
      }
      case 'lake': case 'oasis': {
        ctx.strokeStyle = a.kind === 'oasis' ? '#d9b27a' : '#6d5b3c'; ctx.lineWidth = 36; ctx.stroke(a._p);
        ctx.strokeStyle = a.kind === 'oasis' ? '#e9cf9c' : '#8f7f55'; ctx.lineWidth = 18; ctx.stroke(a._p);
        this.water(ctx, a, a.kind === 'oasis' ? '#1f9db3' : '#2b6f98', a.kind === 'oasis' ? '#3fb9c2' : '#3c86ad', a.kind === 'oasis' ? '#79d6cf' : '#5aa2bf', t, hq);
        if (a.pads) {
          for (let i = 0; i < a.pads.length; i += 4) {
            const x = a.pads[i], y = a.pads[i + 1], r = a.pads[i + 2], an = a.pads[i + 3];
            ctx.fillStyle = '#3f8f3a'; ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, r, an + 0.5, an + TAU - 0.1); ctx.closePath(); ctx.fill();
            if (r > 10) { ctx.fillStyle = '#ffd6e8'; ctx.beginPath(); ctx.arc(x + 2, y - 1, 2.6, 0, TAU); ctx.fill(); }
          }
          ctx.strokeStyle = '#4d7f2c'; ctx.lineWidth = 2; ctx.beginPath();
          for (let i = 0; i < a.reeds.length; i += 3) {
            const x = a.reeds[i], y = a.reeds[i + 1], v = a.reeds[i + 2];
            for (let k = 0; k < 4; k++) { const ox = (k - 1.5) * 4, sw = Math.sin(t * 2 + v * 9 + k) * 1.5; ctx.moveTo(x + ox, y); ctx.lineTo(x + ox + sw, y - 9 - v * 6); }
          }
          ctx.stroke();
        }
        break;
      }
      case 'ice': {
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 30; ctx.stroke(a._p);
        ctx.fillStyle = '#b9dff0'; ctx.fill(a._p);
        ctx.save(); ctx.clip(a._p);
        ctx.strokeStyle = 'rgba(225,245,255,0.9)'; ctx.lineWidth = 70; ctx.stroke(a._p);
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.beginPath(); ctx.ellipse(a.cx - a.r * 0.2, a.cy - a.r * 0.25, a.r * 0.45, a.r * 0.12, -0.5, 0, TAU); ctx.fill();
        ctx.restore();
        if (a._cr) { ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 1.6; ctx.stroke(a._cr); ctx.save(); ctx.translate(1.5, 1.5); ctx.strokeStyle = 'rgba(70,120,160,0.45)'; ctx.stroke(a._cr); ctx.restore(); }
        break;
      }
      case 'park':
        ctx.fillStyle = '#2f5a32'; ctx.fill(a._p);
        ctx.strokeStyle = '#7a7466'; ctx.lineWidth = 10; ctx.save(); ctx.clip(a._p);
        ctx.beginPath(); ctx.moveTo(a.bbox[0], a.bbox[1]); ctx.lineTo(a.bbox[2], a.bbox[3]); ctx.moveTo(a.bbox[2], a.bbox[1]); ctx.lineTo(a.bbox[0], a.bbox[3]); ctx.stroke();
        ctx.restore();
        break;
      case 'bay': {
        this.water(ctx, a, '#156a93', '#1b7ea9', '#2a92ba', t, hq);
        ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
        ctx.strokeStyle = '#8c877c'; ctx.lineWidth = 30; ctx.stroke(a._line);
        ctx.strokeStyle = '#ddd6c6'; ctx.lineWidth = 22; ctx.stroke(a._line);
        ctx.strokeStyle = 'rgba(60,55,45,0.35)'; ctx.lineWidth = 22; ctx.setLineDash([2, 30]); ctx.stroke(a._line); ctx.setLineDash([]);
        ctx.lineCap = 'round';
        break;
      }
      case 'pool': {
        ctx.lineJoin = 'miter';
        ctx.strokeStyle = '#ebe5d6'; ctx.lineWidth = 44; ctx.stroke(a._p);
        ctx.fillStyle = '#29b0e0'; ctx.fill(a._p);
        ctx.strokeStyle = '#1b8fc0'; ctx.lineWidth = 6; ctx.stroke(a._p);
        ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.rot);
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.beginPath();
        const pw = a.w / 2, pl = a.l / 2;
        for (let k = 1; k < 8; k++) { const y = -pl + (k * a.l) / 8; ctx.moveTo(-pw + 8, y); ctx.lineTo(pw - 8, y); }
        ctx.stroke();
        if (hq) { ctx.fillStyle = 'rgba(255,255,255,0.18)'; for (let k = 0; k < 6; k++) { const x = -pw + 20 + ((k * 53 + t * 14) % (a.w - 60)), y = -pl + 15 + ((k * 37) % (a.l - 30)); ctx.fillRect(x, y, 22, 3); } }
        ctx.restore(); ctx.lineJoin = 'round';
        break;
      }
      case 'garden': {
        const [x0, y0, x1, y1] = a.bbox, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        ctx.fillStyle = '#4c8c3a'; ctx.fill(a._p);
        ctx.strokeStyle = '#e6dbc0'; ctx.lineWidth = 10; ctx.stroke(a._p);
        ctx.fillStyle = '#e6dbc0'; ctx.beginPath(); ctx.arc(cx, cy, 34, 0, TAU); ctx.fill();
        ctx.fillStyle = '#5cb6dc'; ctx.beginPath(); ctx.arc(cx, cy, 22, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.beginPath(); ctx.arc(cx, cy, 5 + Math.sin(t * 3) * 1.5, 0, TAU); ctx.fill();
        ctx.fillStyle = '#e4588a';
        for (let k = 0; k < 8; k++) { const an = (k / 8) * TAU; ctx.beginPath(); ctx.arc(cx + Math.cos(an) * 52, cy + Math.sin(an) * 52, 7, 0, TAU); ctx.fill(); }
        break;
      }
      case 'runway': {
        ctx.fillStyle = '#9d9d95'; ctx.fill(a._p);
        const p = a.pts, mx0 = (p[0] + p[6]) / 2, my0 = (p[1] + p[7]) / 2, mx1 = (p[2] + p[4]) / 2, my1 = (p[3] + p[5]) / 2;
        ctx.lineCap = 'butt';
        ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 6; ctx.setLineDash([70, 60]);
        ctx.beginPath(); ctx.moveTo(mx0, my0); ctx.lineTo(mx1, my1); ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(60,60,55,0.3)'; ctx.lineWidth = 5; ctx.stroke(a._p);
        ctx.lineCap = 'round';
        break;
      }
      case 'parking':
        ctx.fillStyle = '#5a5e64'; ctx.fill(a._p);
        ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3; ctx.stroke(a._lines);
        break;
    }
  }

  streets(ctx) {
    const S0 = this.sc.streets, v = this.R.view, w = S0.w;
    const vx = S0.xs.filter((x) => x + w > v.x0 && x - w < v.x1), vy = S0.ys.filter((y) => y + w > v.y0 && y - w < v.y1);
    ctx.fillStyle = '#5b6068';
    for (const x of vx) ctx.fillRect(x - w / 2 - 16, v.y0, w + 32, v.y1 - v.y0);
    for (const y of vy) ctx.fillRect(v.x0, y - w / 2 - 16, v.x1 - v.x0, w + 32);
    ctx.fillStyle = '#2c2f35';
    for (const x of vx) ctx.fillRect(x - w / 2, v.y0, w, v.y1 - v.y0);
    for (const y of vy) ctx.fillRect(v.x0, y - w / 2, v.x1 - v.x0, w);
    ctx.strokeStyle = 'rgba(232,211,74,0.75)'; ctx.lineWidth = 3; ctx.setLineDash([26, 22]); ctx.beginPath();
    for (const x of vx) { ctx.moveTo(x, v.y0); ctx.lineTo(x, v.y1); }
    for (const y of vy) { ctx.moveTo(v.x0, y); ctx.lineTo(v.x1, y); }
    ctx.stroke(); ctx.setLineDash([]);
    for (const x of vx) for (const y of vy) {
      ctx.fillStyle = '#2c2f35'; ctx.fillRect(x - w / 2, y - w / 2, w, w);
      ctx.fillStyle = 'rgba(235,235,235,0.8)';
      for (let k = 6; k < w - 8; k += 14) {
        ctx.fillRect(x - w / 2 + k, y - w / 2 - 30, 8, 24); ctx.fillRect(x - w / 2 + k, y + w / 2 + 6, 8, 24);
        ctx.fillRect(x - w / 2 - 30, y - w / 2 + k, 24, 8); ctx.fillRect(x + w / 2 + 6, y - w / 2 + k, 24, 8);
      }
    }
  }

  /* ---------- pista ---------- */
  drawTrack(ctx) {
    const tr = this.tr, th = this.th, W = tr.width, C = this.R.cam, v = this.R.view;
    const vis = this.visChunks || (this.visChunks = []);
    vis.length = 0;
    for (const ch of this.chunks) { const b = ch.bb; if (b[2] > v.x0 && b[0] < v.x1 && b[3] > v.y0 && b[1] < v.y1) vis.push(ch); }
    const each = (fn) => { for (const ch of vis) fn(ch); };
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    if (th.gp) {
      ctx.fillStyle = th.runoff; each((ch) => ctx.fill(ch.runoff));
      if (th.asphaltRunoff) { ctx.fillStyle = th.asphaltRunoff; each((ch) => ctx.fill(ch.asph)); }
      ctx.fillStyle = this.gravelPat; each((ch) => ctx.fill(ch.gravel));
    } else {
      ctx.strokeStyle = th.runoff; ctx.lineWidth = tr.wallDist * 2; each((ch) => ctx.stroke(ch.road));
      ctx.fillStyle = this.gravelPat; each((ch) => ctx.fill(ch.gravel));
    }
    if (th.kerb) { ctx.lineWidth = W + 5; ctx.strokeStyle = shade(th.road, -0.3); }
    else { ctx.lineWidth = W + 14; ctx.strokeStyle = th.edge; }
    each((ch) => ctx.stroke(ch.road));
    ctx.lineWidth = W; ctx.strokeStyle = this.roadPat; each((ch) => ctx.stroke(ch.road));
    ctx.lineWidth = 42; ctx.strokeStyle = th.kerb ? 'rgba(0,0,0,0.10)' : 'rgba(0,0,0,0.07)'; each((ch) => ctx.stroke(ch.rubber));
    ctx.fillStyle = th.kerb ? 'rgba(0,0,0,0.13)' : 'rgba(0,0,0,0.06)'; ctx.fill(this.patches);
    ctx.lineWidth = 4.5; ctx.strokeStyle = th.skid; ctx.globalAlpha = 0.5; ctx.stroke(this.marks); ctx.globalAlpha = 1;
    if (th.kerb) {
      ctx.lineWidth = 3.5; ctx.strokeStyle = th.edge; ctx.globalAlpha = 0.9; each((ch) => ctx.stroke(ch.edges)); ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.save(); ctx.translate(1.5, 2); each((ch) => { ctx.fill(ch.kerb0); ctx.fill(ch.kerb1); }); ctx.restore();
      ctx.fillStyle = th.kerb[0]; each((ch) => ctx.fill(ch.kerb0));
      ctx.fillStyle = th.kerb[1]; each((ch) => ctx.fill(ch.kerb1));
    }
    if (th.line) {
      ctx.lineWidth = 3; ctx.setLineDash([34, 46]); ctx.strokeStyle = th.line; ctx.globalAlpha = 0.7;
      each((ch) => { ctx.lineDashOffset = (ch.a * tr.spacing) % 80; ctx.stroke(ch.road); });
      ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.globalAlpha = 1;
    }
    // muretti con altezza: ombra, fianco e sommità proiettata
    const hW = th.armco ? 14 : 20, sW = S(hW);
    const walls = (fn) => each((ch) => { fn(ch.walls[0], ch.wallOff[0]); fn(ch.walls[1], ch.wallOff[1]); });
    ctx.lineCap = 'butt';
    ctx.save(); ctx.translate(SX * hW, SY * hW); ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 12; walls((p) => ctx.stroke(p)); ctx.restore();
    ctx.lineWidth = th.armco ? 7 : 10; ctx.strokeStyle = this.wallSide; walls((p) => ctx.stroke(p));
    ctx.save(); ctx.translate(C.x * (1 - sW), C.y * (1 - sW)); ctx.scale(sW, sW);
    ctx.lineWidth = th.armco ? 6 : 9; ctx.strokeStyle = th.wall[0]; walls((p) => ctx.stroke(p));
    if (th.armco) {
      ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(80,90,100,0.6)'; walls((p) => ctx.stroke(p));
      ctx.setLineDash([3, 37]); ctx.strokeStyle = th.wall[1]; ctx.lineWidth = 6; walls((p, off) => { ctx.lineDashOffset = -off; ctx.stroke(p); });
    } else {
      ctx.setLineDash([18, 18]); ctx.strokeStyle = th.wall[1]; ctx.lineWidth = 5; walls((p, off) => { ctx.lineDashOffset = -(off % 36); ctx.stroke(p); });
    }
    ctx.setLineDash([]); ctx.lineDashOffset = 0; ctx.restore();
    ctx.lineCap = 'round';
    // traguardo
    const s0 = tr.s[0];
    ctx.save(); ctx.translate(s0.x, s0.y); ctx.rotate(s0.h);
    const n = 10, sq = W / n;
    for (let row = 0; row < 2; row++) for (let col = 0; col < n; col++) {
      ctx.fillStyle = (row + col) % 2 ? '#fff' : '#111';
      ctx.fillRect(-sq + row * sq, -W / 2 + col * sq, sq, sq);
    }
    ctx.restore();
  }

  /* ---------- ponte: ombra sulla strada di sotto, impalcato, parapetti ---------- */
  drawDeck(ctx) {
    const d = this.deck;
    if (!d || !this.R.inView(d.x, d.y, d.rad)) return;
    const th = this.th, W = this.tr.width;
    ctx.save(); ctx.translate(SX * 34, SY * 34); ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.fill(d.shadow); ctx.restore();
    ctx.fillStyle = '#a7adb3'; ctx.fill(d.slab);
    ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
    ctx.lineWidth = W + 5; ctx.strokeStyle = shade(th.road, -0.3); ctx.stroke(d.road);
    ctx.lineWidth = W; ctx.strokeStyle = this.roadPat; ctx.stroke(d.road);
    ctx.lineWidth = 3.5; ctx.strokeStyle = th.edge; ctx.stroke(d.edges);
    ctx.lineWidth = 8; ctx.strokeStyle = '#6f767d'; ctx.stroke(d.rails);
    ctx.lineWidth = 5; ctx.strokeStyle = '#e9ecef'; ctx.stroke(d.rails);
    ctx.lineCap = 'round';
  }

  /* ---------- galleria: copertura con un po' di verde, trasparente se ci passa l'auto inquadrata ---------- */
  drawTunnel(ctx, focus, dt) {
    const t = this.tunnel;
    if (!t) return;
    const N = this.tr.N, inside = focus && ((focus.seg - t.a + N) % N) <= t.len, target = inside ? 0.3 : 0.95;
    t.alpha = dt > 0 ? t.alpha + (target - t.alpha) * Math.min(1, dt * 5) : target;
    const b = t.bb, v = this.R.view;
    if (b[2] < v.x0 || b[0] > v.x1 || b[3] < v.y0 || b[1] > v.y1) return;
    ctx.save();
    ctx.globalAlpha = t.alpha * 0.4; ctx.translate(SX * 26, SY * 26); ctx.fillStyle = '#000'; ctx.fill(t.roof); ctx.restore();
    ctx.globalAlpha = t.alpha; ctx.fillStyle = '#b3ab9c'; ctx.fill(t.roof);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#8c8475'; ctx.lineWidth = 8; ctx.stroke(t.roof);
    ctx.save(); ctx.clip(t.roof);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 40; ctx.stroke(t.mid);
    ctx.strokeStyle = '#7d7568'; ctx.lineWidth = 12; ctx.setLineDash([16, 60]); ctx.stroke(t.mid); ctx.setLineDash([]);
    ctx.restore();
    // luci della galleria: si vedono attraverso la copertura quando ci si passa dentro
    ctx.globalAlpha = 1 - t.alpha * 0.8; ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 3; ctx.setLineDash([6, 30]); ctx.stroke(t.lights); ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  /* ---------- livello del suolo: ombre, pubblico, decorazioni basse, auto parcheggiate ---------- */
  lowPass(ctx, dt) {
    const R = this.R, v = R.view, t = R.time, hq = R.quality === 'high';
    CX = R.cam.x; CY = R.cam.y;
    ctx.fillStyle = this.shadowCol;
    const bx0 = Math.floor((v.x0 - 500) / 700), bx1 = Math.floor((v.x1 + 300) / 700), by0 = Math.floor((v.y0 - 500) / 700), by1 = Math.floor((v.y1 + 300) / 700);
    for (let bx = bx0; bx <= bx1; bx++) for (let by = by0; by <= by1; by++) { const p = this.shadowB.get(bx * 10007 + by); if (p) ctx.fill(p); }
    for (const d of this.low) {
      if (!R.inView(d.x, d.y, (d.len || d.w || d.r) + 30)) continue;
      if (d.type === 'pier') this.pier(ctx, d);
      else if (d.type === 'drift') this.drift(ctx, d);
      else if (d.type === 'flowers') this.flowers(ctx, d);
      else drawDeco(ctx, d, t, R);
    }
    for (const c of this.sc.parked) {
      if (!R.inView(c.x, c.y, 40)) continue;
      drawCarSprite(ctx, CARS[c.car], CAR_COLORS[c.c], c.x, c.y, c.a);
    }
    for (const c of this.crowds) {
      if (!R.inView(c.x, c.y, c.rad)) continue;
      ctx.strokeStyle = 'rgba(70,70,70,0.9)'; ctx.lineWidth = 2; ctx.stroke(c.fence);
      ctx.strokeStyle = 'rgba(40,40,40,0.9)'; ctx.lineWidth = 4; ctx.setLineDash([2, 22]); ctx.stroke(c.fence); ctx.setLineDash([]);
      const P0 = c.ppl;
      for (let ci = 0; ci < PEOPLE.length; ci++) {
        ctx.fillStyle = PEOPLE[ci]; ctx.beginPath();
        for (let i = 0; i < P0.length; i += 4) {
          if (P0[i + 2] !== ci) continue;
          const j = hq && Math.sin(t * 7 + P0[i + 3] * 5) > 0.75 ? 1.1 : 0;
          ctx.moveTo(P0[i] + 4.2 + j, P0[i + 1]); ctx.arc(P0[i], P0[i + 1], 4.2 + j, 0, TAU);
        }
        ctx.fill();
      }
      ctx.fillStyle = '#e0b48c'; ctx.beginPath();
      for (let i = 0; i < P0.length; i += 4) { ctx.moveTo(P0[i] + 2.2, P0[i + 1]); ctx.arc(P0[i], P0[i + 1], 2.2, 0, TAU); }
      ctx.fill();
    }
    if (this.id === 'desert' && hq) this.tumbleweeds(ctx, dt);
  }

  pier(ctx, d) {
    const a = d.rot ?? Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a), sh = 12;
    ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(a);
    ctx.fillStyle = 'rgba(0,30,60,0.25)'; ctx.fillRect((SX * ca + SY * sa) * sh, -d.w / 2 + (-SX * sa + SY * ca) * sh, d.len, d.w);
    ctx.fillStyle = '#5b4026';
    for (let x = 10; x < d.len; x += 40) { ctx.fillRect(x, -d.w / 2 - 4, 6, 6); ctx.fillRect(x, d.w / 2 - 2, 6, 6); }
    if (d.stone) {
      ctx.fillStyle = '#d4cdbd'; ctx.fillRect(0, -d.w / 2, d.len, d.w);
      ctx.fillStyle = '#3a3a3a'; for (let x = 24; x < d.len; x += 36) { ctx.beginPath(); ctx.arc(x, -d.w / 2 + 3, 2.5, 0, TAU); ctx.arc(x, d.w / 2 - 3, 2.5, 0, TAU); ctx.fill(); }
      ctx.restore();
      return;
    }
    ctx.fillStyle = d.wood ? '#9b7047' : '#b48552'; ctx.fillRect(0, -d.w / 2, d.len, d.w);
    ctx.strokeStyle = 'rgba(60,35,15,0.55)'; ctx.lineWidth = 1.2; ctx.beginPath();
    for (let x = 6; x < d.len; x += 7) { ctx.moveTo(x, -d.w / 2); ctx.lineTo(x, d.w / 2); }
    ctx.stroke();
    ctx.restore();
  }
  drift(ctx, d) {
    ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.rot);
    ctx.fillStyle = 'rgba(90,120,160,0.22)'; ctx.beginPath(); ctx.ellipse(4, 5, d.r * 1.5, d.r * 0.75, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(0, 0, d.r * 1.5, d.r * 0.75, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e4edf5'; ctx.beginPath(); ctx.ellipse(d.r * 0.3, d.r * 0.25, d.r * 0.9, d.r * 0.35, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }
  flowers(ctx, d) {
    const r = rng(Math.floor(d.v * 1e6) + 1), col = ['#ffffff', '#ffe066', '#ff7eb6', '#c77dff', '#ff595e'][Math.floor(d.v * 5)];
    ctx.fillStyle = '#3d7a2c'; ctx.beginPath();
    const pts = [];
    for (let k = 0; k < 14; k++) { const an = r() * TAU, rr = Math.sqrt(r()) * d.r; pts.push(d.x + Math.cos(an) * rr, d.y + Math.sin(an) * rr); }
    for (let i = 0; i < pts.length; i += 2) { ctx.moveTo(pts[i] + 4, pts[i + 1]); ctx.arc(pts[i], pts[i + 1], 4, 0, TAU); }
    ctx.fill();
    ctx.fillStyle = col; ctx.beginPath();
    for (let i = 0; i < pts.length; i += 2) { ctx.moveTo(pts[i] + 2.4, pts[i + 1] - 1); ctx.arc(pts[i], pts[i + 1] - 1, 2.4, 0, TAU); }
    ctx.fill();
  }
  tumbleweeds(ctx, dt) {
    const v = this.R.view, [wx, wy] = this.sc.wind, T0 = this.tumble;
    if (T0.length < 3 && Math.random() < dt * 0.6) {
      const y = v.y0 + Math.random() * (v.y1 - v.y0);
      T0.push({ x: v.x0 - 40, y, r: 9 + Math.random() * 7, a: 0, sp: 1.6 + Math.random() * 1.4, ph: Math.random() * 9 });
    }
    ctx.strokeStyle = '#8a6a3a'; ctx.lineWidth = 1.6;
    for (let i = T0.length - 1; i >= 0; i--) {
      const o = T0[i];
      o.ph += dt; o.x += wx * o.sp * dt; o.y += (wy + Math.sin(o.ph * 2) * 30) * o.sp * dt * 0.5; o.a += (wx * o.sp * dt) / o.r;
      if (o.x > v.x1 + 60) { T0.splice(i, 1); continue; }
      const hop = Math.abs(Math.sin(o.ph * 3)) * 6;
      ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.arc(o.x + 3, o.y + 4, o.r, 0, TAU); ctx.fill();
      ctx.save(); ctx.translate(o.x - hop * 0.3, o.y - hop); ctx.rotate(o.a);
      ctx.beginPath();
      for (let k = 0; k < 5; k++) { ctx.moveTo(o.r * Math.cos(k * 1.3), o.r * Math.sin(k * 1.3)); ctx.arc(0, 0, o.r * (0.5 + k * 0.12), k * 1.3, k * 1.3 + 4); }
      ctx.stroke(); ctx.restore();
    }
  }

  /* ---------- oggetti con altezza ---------- */
  tallPass(ctx, race) {
    const R = this.R, C = R.cam, list = this.vis;
    CX = C.x; CY = C.y;
    list.length = 0; this.gq.length = 0; this.glowPts.length = 0;
    for (const o of this.tall) {
      if (!R.inView(o.x, o.y, o.rad)) continue;
      const dx = o.x - CX, dy = o.y - CY; o.d2 = dx * dx + dy * dy; list.push(o);
    }
    list.sort((a, b) => b.d2 - a.d2);
    const t = R.time;
    for (const it of list) {
      const o = it.o;
      switch (it.k) {
        case 'tree': this.tree(ctx, o); break;
        case 'pine': this.pine(ctx, o); break;
        case 'palm': this.palm(ctx, o); break;
        case 'cactus': this.pole(ctx, o.x, o.y, 22, o.r * 0.5, '#3a7535'); this.atH(ctx, o, 22, () => drawDeco(ctx, { ...o, x: 0, y: 0, ns: true }, t, R), true); break;
        case 'umbrella': this.pole(ctx, o.x, o.y, 22, 2, '#dddddd'); this.atH(ctx, o, 22, () => drawDeco(ctx, { ...o, x: 0, y: 0, ns: true }, t, R), true); break;
        case 'flag': this.pole(ctx, o.x, o.y, 40, 2.5, '#d0d0d0'); this.atH(ctx, o, 40, () => drawDeco(ctx, { ...o, x: 0, y: 0, ns: true }, t, R), true); break;
        case 'lamp': this.lamp(ctx, o); break;
        case 'stand': this.stand(ctx, o, t); break;
        case 'box': this.box(ctx, o); break;
        case 'mesa': this.mesa(ctx, o); break;
        case 'cone': this.cone(ctx, o, t); break;
        case 'spire': this.spire(ctx, o); break;
        case 'ship': this.ship(ctx, o); break;
        case 'crane': this.crane(ctx, o, t); break;
        case 'flood': this.flood(ctx, o); break;
        case 'screen': this.screen(ctx, o, race, t); break;
        case 'tank': this.tank(ctx, o); break;
        case 'board': this.board(ctx, o); break;
        case 'boat': this.boat(ctx, o, t); break;
        case 'wheel': this.wheel(ctx, o, t); break;
        case 'gantry': this.gantry(ctx, o, race, t); break;
      }
    }
  }

  // disegna fn() nel sistema di riferimento dell'oggetto, alla quota h
  atH(ctx, o, h, fn, noRot) {
    const s = S(h); P(o.x, o.y, h);
    ctx.save(); ctx.translate(PX, PY); ctx.scale(s, s); if (!noRot && o.rot) ctx.rotate(o.rot);
    fn(); ctx.restore();
  }
  pole(ctx, x, y, h, w, col) {
    P(x, y, h);
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(PX, PY); ctx.stroke();
  }
  quad(ctx, ax, ay, bx, by, h0, h1) {
    P(ax, ay, h0); ctx.moveTo(PX, PY); P(bx, by, h0); ctx.lineTo(PX, PY);
    P(bx, by, h1); ctx.lineTo(PX, PY); P(ax, ay, h1); ctx.lineTo(PX, PY); ctx.closePath();
  }

  tree(ctx, d) {
    const r = d.r;
    this.pole(ctx, d.x, d.y, 36, r * 0.22, '#5a3d22');
    const c = d.v < 0.5 ? ['#2a6526', '#3a8532', '#55a847'] : ['#245828', '#357a35', '#4c9a46'];
    let s = S(38); P(d.x, d.y, 38);
    ctx.fillStyle = c[0]; ctx.beginPath(); ctx.arc(PX, PY, r * s, 0, TAU); ctx.fill();
    s = S(50); P(d.x, d.y, 50);
    ctx.fillStyle = c[1]; ctx.beginPath();
    for (let k = 0; k < 5; k++) { const an = k * 1.25 + d.rot, x = PX + Math.cos(an) * r * 0.42 * s, y = PY + Math.sin(an) * r * 0.42 * s; ctx.moveTo(x + r * 0.5 * s, y); ctx.arc(x, y, r * 0.5 * s, 0, TAU); }
    ctx.fill();
    s = S(60); P(d.x - r * 0.22, d.y - r * 0.24, 60);
    ctx.fillStyle = c[2]; ctx.beginPath(); ctx.arc(PX, PY, r * 0.36 * s, 0, TAU); ctx.fill();
  }
  pine(ctx, d) {
    const r = d.r;
    this.pole(ctx, d.x, d.y, 16, 4, '#5a3d22');
    if (!this.star) {
      this.star = new Path2D();
      for (let i = 0; i < 16; i++) { const an = (i / 16) * TAU, rad = i % 2 ? 0.62 : 1; i ? this.star.lineTo(Math.cos(an) * rad, Math.sin(an) * rad) : this.star.moveTo(rad, 0); }
      this.star.closePath();
      this.snowDots = new Path2D();
      for (let i = 0; i < 8; i++) { const an = (i / 8) * TAU + 0.2; this.snowDots.moveTo(Math.cos(an) * 0.7 + 0.17, Math.sin(an) * 0.7); this.snowDots.arc(Math.cos(an) * 0.7, Math.sin(an) * 0.7, 0.17, 0, TAU); }
      this.snowTop = new Path2D(this.snowDots); this.snowTop.moveTo(0.32, 0); this.snowTop.arc(0, 0, 0.32, 0, TAU);
    }
    const snow = this.id === 'snow';
    const L = [[14, 1, '#2d5a3d'], [34, 0.72, '#3b7350'], [54, 0.45, '#4d8a62']];
    for (const [h, k, c] of L) {
      const s = S(h); P(d.x, d.y, h);
      ctx.save(); ctx.translate(PX, PY); ctx.scale(r * k * s, r * k * s); ctx.rotate(d.rot + h);
      ctx.fillStyle = c; ctx.fill(this.star);
      if (snow && k < 1) { ctx.fillStyle = 'rgba(255,255,255,0.88)'; ctx.fill(k < 0.5 ? this.snowTop : this.snowDots); }
      ctx.restore();
    }
  }
  palm(ctx, d) {
    const r = d.r, lx = Math.cos(d.rot) * 16, ly = Math.sin(d.rot) * 16;
    P(d.x + lx * 0.25, d.y + ly * 0.25, 34); const mx = PX, my = PY;
    P(d.x + lx, d.y + ly, 62); const tx = PX, ty = PY;
    ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(d.x, d.y); ctx.quadraticCurveTo(mx, my, tx, ty); ctx.stroke();
    ctx.strokeStyle = '#b07a43'; ctx.lineWidth = 3; ctx.setLineDash([2, 5]); ctx.stroke(); ctx.setLineDash([]);
    const s = S(62);
    ctx.save(); ctx.translate(tx, ty); ctx.scale(s, s); ctx.rotate(d.rot);
    for (let k = 0; k < 7; k++) {
      ctx.save(); ctx.rotate((k / 7) * TAU);
      ctx.fillStyle = k % 2 ? '#2e8b3a' : '#3fa34a';
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(r * 0.5, -r * 0.3, r, 0); ctx.quadraticCurveTo(r * 0.5, r * 0.3, 0, 0); ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = '#6b4320'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, TAU); ctx.fill();
    ctx.restore();
  }
  lamp(ctx, d) {
    const ax = d.ax ?? 0, ay = d.ay ?? 0;
    this.pole(ctx, d.x, d.y, 46, 3, '#3b3e46');
    P(d.x, d.y, 46); const x0 = PX, y0 = PY;
    P(d.x + ax * 30, d.y + ay * 30, 46);
    ctx.strokeStyle = '#3b3e46'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(PX, PY); ctx.stroke();
    ctx.fillStyle = '#ffe2a0'; ctx.beginPath(); ctx.arc(PX, PY, 4.5, 0, TAU); ctx.fill();
    if (this.night) this.glowPts.push(PX, PY, 0);
  }
  stand(ctx, d, t) {
    const rows = 4, dep = d.h / rows, sd = d.side, hw = d.w / 2;
    const yf = -sd * d.h / 2;
    const Lp = (lx, ly) => local(d, lx, ly);
    let prevZ = 0;
    if (!d._ppl) {
      const r = rng(Math.floor(d.v * 1e6)), ppl = [];
      for (let k = 0; k < rows; k++) for (let x = -hw + 7; x < hw - 5; x += 8) if (r() < 0.82) ppl.push(k, x + (r() - 0.5) * 2, Math.floor(r() * PEOPLE.length), r() * TAU);
      d._ppl = ppl;
    }
    // lati della tribuna
    for (const ex of [-hw, hw]) {
      const [x0, y0] = Lp(ex, yf), [x1, y1] = Lp(ex, -yf);
      const nx = Math.cos(d.rot) * Math.sign(ex), ny = Math.sin(d.rot) * Math.sign(ex);
      if ((CX - x0) * nx + (CY - y0) * ny <= 0) continue;
      ctx.fillStyle = litC('#8e979f', nx, ny); ctx.beginPath();
      P(x0, y0, 0); ctx.moveTo(PX, PY); P(x1, y1, 0); ctx.lineTo(PX, PY); P(x1, y1, 6 + rows * 10); ctx.lineTo(PX, PY); P(x0, y0, 6); ctx.lineTo(PX, PY); ctx.closePath(); ctx.fill();
    }
    for (let k = 0; k < rows; k++) {
      const z = 6 + k * 10, ya = yf + sd * k * dep, yb = ya + sd * dep;
      const [ax, ay] = Lp(-hw, ya), [bx, by] = Lp(hw, ya), [cx, cy] = Lp(hw, yb), [ex, ey] = Lp(-hw, yb);
      ctx.fillStyle = shade('#8a939b', -0.05 * k); ctx.beginPath(); this.quad(ctx, ax, ay, bx, by, prevZ, z); ctx.fill();
      ctx.fillStyle = k % 2 ? '#c8ced4' : '#b5bcc3'; ctx.beginPath();
      P(ax, ay, z); ctx.moveTo(PX, PY); P(bx, by, z); ctx.lineTo(PX, PY); P(cx, cy, z); ctx.lineTo(PX, PY); P(ex, ey, z); ctx.lineTo(PX, PY); ctx.closePath(); ctx.fill();
      const s = S(z), pp = d._ppl;
      for (let ci = 0; ci < PEOPLE.length; ci++) {
        ctx.fillStyle = PEOPLE[ci]; ctx.beginPath();
        for (let i = 0; i < pp.length; i += 4) {
          if (pp[i] !== k || pp[i + 2] !== ci) continue;
          const jump = Math.sin(t * 6 + pp[i + 3] * 4) > 0.8 ? 1.2 : 0;
          const [x, y] = Lp(pp[i + 1], ya + sd * dep * 0.5); P(x, y, z + 3);
          ctx.moveTo(PX + (3.4 + jump) * s, PY); ctx.arc(PX, PY, (3.4 + jump) * s, 0, TAU);
        }
        ctx.fill();
      }
      prevZ = z;
    }
    // tettoia
    const zr = 6 + rows * 10 + 22, [ra, rb] = [Lp(-hw - 4, sd * d.h * 0.05), Lp(hw + 4, sd * d.h * 0.05)], [rc, rd] = [Lp(hw + 4, sd * (d.h / 2 + 4)), Lp(-hw - 4, sd * (d.h / 2 + 4))];
    ctx.strokeStyle = '#59616a'; ctx.lineWidth = 3; ctx.beginPath();
    for (const [x, y] of [rc, rd]) { P(x, y, 0); ctx.moveTo(PX, PY); P(x, y, zr); ctx.lineTo(PX, PY); }
    ctx.stroke();
    ctx.fillStyle = 'rgba(226,232,238,0.93)'; ctx.beginPath();
    for (const [i, [x, y]] of [ra, rb, rc, rd].entries()) { P(x, y, zr); i ? ctx.lineTo(PX, PY) : ctx.moveTo(PX, PY); }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#d62828'; ctx.lineWidth = 3 * S(zr); ctx.beginPath(); P(ra[0], ra[1], zr); ctx.moveTo(PX, PY); P(rb[0], rb[1], zr); ctx.lineTo(PX, PY); ctx.stroke();
  }

  box(ctx, o) {
    const c = o._c, z0 = o.z0 || 0, h = o.h, kind = o.kind;
    const gable = kind === 'chalet' || kind === 'cabin', rh = 18;
    if (kind === 'tower') {
      ctx.strokeStyle = '#d9d9d9'; ctx.lineWidth = 3; ctx.beginPath();
      for (let i = 0; i < 8; i += 2) { const x = o.x + (c[i] - o.x) * 0.8, y = o.y + (c[i + 1] - o.y) * 0.8; ctx.moveTo(x, y); P(x, y, 36); ctx.lineTo(PX, PY); }
      ctx.stroke();
    }
    const zb = kind === 'tower' ? 36 : z0;
    for (let e = 0; e < 4; e++) {
      const i = e * 2, j = ((e + 1) % 4) * 2, ax = c[i], ay = c[i + 1], bx = c[j], by = c[j + 1];
      const nx = o._n[i], ny = o._n[i + 1];
      if ((CX - (ax + bx) / 2) * nx + (CY - (ay + by) / 2) * ny <= 0) continue;
      ctx.fillStyle = o._wc[e]; ctx.beginPath();
      if (gable && e % 2 === 1) {
        P(ax, ay, zb); ctx.moveTo(PX, PY); P(bx, by, zb); ctx.lineTo(PX, PY); P(bx, by, h); ctx.lineTo(PX, PY);
        P((ax + bx) / 2, (ay + by) / 2, h + rh); ctx.lineTo(PX, PY); P(ax, ay, h); ctx.lineTo(PX, PY); ctx.closePath();
      } else this.quad(ctx, ax, ay, bx, by, zb, h);
      ctx.fill();
      this.wallDetail(ctx, o, e, ax, ay, bx, by, zb, h);
    }
    if (gable) { this.gableRoof(ctx, o, h, rh); return; }
    const s = S(h); P(o.x, o.y, h);
    ctx.save(); ctx.translate(PX, PY); ctx.scale(s, s); ctx.rotate(o.rot);
    const w = o.w, l = o.l;
    ctx.fillStyle = o._roofC; ctx.fillRect(-w / 2, -l / 2, w, l);
    switch (kind) {
      case 'building':
        ctx.fillStyle = shade(o._base, 0.1); ctx.fillRect(-w / 2 + 5, -l / 2 + 5, w - 10, l - 10);
        ctx.fillStyle = o._roofC; ctx.fillRect(-w / 2 + 9, -l / 2 + 9, w - 18, l - 18);
        ctx.fillStyle = shade(o._base, -0.35);
        for (const [x, y, a, b2] of o._det) ctx.fillRect(x - a / 2, y - b2 / 2, a, b2);
        if (o._tank) { ctx.fillStyle = '#6b5b4b'; ctx.beginPath(); ctx.arc(o._tank[0], o._tank[1], 11, 0, TAU); ctx.fill(); }
        if (o._heli) { ctx.strokeStyle = '#d9d9d9'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 26, 0, TAU); ctx.stroke(); ctx.fillStyle = '#d9d9d9'; ctx.font = 'bold 30px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('H', 0, 2); }
        break;
      case 'container': case 'warehouse': {
        ctx.strokeStyle = shade(o._roofC, -0.2); ctx.lineWidth = kind === 'container' ? 1.4 : 2; ctx.beginPath();
        const step = kind === 'container' ? 6 : 10;
        for (let x = -w / 2 + step; x < w / 2; x += step) { ctx.moveTo(x, -l / 2 + 1); ctx.lineTo(x, l / 2 - 1); }
        ctx.stroke();
        if (kind === 'warehouse') { ctx.fillStyle = 'rgba(160,210,240,0.7)'; for (let x = -w / 2 + 30; x < w / 2 - 20; x += 60) ctx.fillRect(x, -8, 22, 16); }
        break;
      }
      case 'garage': {
        // tetto dei box: fascia nei colori della scuderia sul lato della corsia, nome al centro
        const fs = Math.sign(o.fx * -Math.sin(o.rot) + o.fy * Math.cos(o.rot)) || 1, tm = o.team;
        ctx.fillStyle = '#b9bfc5'; ctx.fillRect(-w / 2 + 4, -l / 2 + 4, w - 8, l - 8);
        ctx.fillStyle = tm ? tm.color : '#7d858d'; ctx.fillRect(-w / 2, fs > 0 ? l / 2 - 14 : -l / 2, w, 14);
        if (tm) {
          ctx.fillStyle = tm.accent; ctx.fillRect(-w / 2, fs > 0 ? l / 2 - 17 : -l / 2 + 14, w, 3);
          ctx.fillStyle = '#5b636b'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(tm.name.toUpperCase(), 0, -fs * 8, w - 14);
        }
        ctx.fillStyle = '#8d959d'; for (const x of [-w * 0.3, w * 0.3]) ctx.fillRect(x - 7, -fs * 24 - 7, 14, 14);
        break;
      }
      case 'hangar': {
        // tetto a botte
        const g = ctx.createLinearGradient(0, -l / 2, 0, l / 2);
        g.addColorStop(0, '#6f777f'); g.addColorStop(0.45, '#c3c9ce'); g.addColorStop(1, '#646c74');
        ctx.fillStyle = g; ctx.fillRect(-w / 2, -l / 2, w, l);
        ctx.strokeStyle = 'rgba(40,45,50,0.3)'; ctx.lineWidth = 2; ctx.beginPath();
        for (let x = -w / 2 + 20; x < w / 2; x += 20) { ctx.moveTo(x, -l / 2); ctx.lineTo(x, l / 2); }
        ctx.stroke();
        break;
      }
      case 'casino': {
        // tetti verderame con le cupole e le due torri
        ctx.fillStyle = '#6f9c86'; ctx.fillRect(-w / 2 + 8, -l / 2 + 8, w - 16, l - 16);
        ctx.fillStyle = '#e9dcbc'; ctx.fillRect(-w / 2 + 16, -l / 2 + 16, w - 32, l - 32);
        ctx.fillStyle = '#5d8a74';
        for (const x of [-w / 2 + 18, w / 2 - 18]) for (const y of [-l / 2 + 18, l / 2 - 18]) { ctx.beginPath(); ctx.arc(x, y, 14, 0, TAU); ctx.fill(); }
        const dg = ctx.createRadialGradient(-6, -6, 2, 0, 0, 30); dg.addColorStop(0, '#9fc9b3'); dg.addColorStop(1, '#4f7d66');
        ctx.fillStyle = dg; ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.fill();
        ctx.fillStyle = '#d4b04c'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
        break;
      }
      case 'bridge':
        ctx.fillStyle = '#c4c9ce'; ctx.fillRect(-w / 2 + 6, -l / 2 + 6, w - 12, l - 12);
        ctx.fillStyle = '#e74c3c'; ctx.fillRect(-14, -12, 22, 24); ctx.fillStyle = '#222'; ctx.fillRect(-14, -12, 22, 6);
        break;
      case 'tower':
        ctx.fillStyle = '#ffffff'; ctx.fillRect(-w / 2, -2, w, 4);
        break;
    }
    ctx.restore();
  }
  gableRoof(ctx, o, h, rh) {
    const w = o.w / 2 + 6, l = o.l / 2 + 6, snow = o.kind === 'chalet';
    for (const sd of [-1, 1]) {
      const [ax, ay] = local(o, -w, sd * l), [bx, by] = local(o, w, sd * l), [cx, cy] = local(o, w, 0), [dx, dy] = local(o, -w, 0);
      const nx = -Math.sin(o.rot) * sd, ny = Math.cos(o.rot) * sd;
      ctx.fillStyle = litC(snow ? '#eef4f9' : '#5a3b26', nx, ny, 0.3); ctx.beginPath();
      P(ax, ay, h); ctx.moveTo(PX, PY); P(bx, by, h); ctx.lineTo(PX, PY); P(cx, cy, h + rh); ctx.lineTo(PX, PY); P(dx, dy, h + rh); ctx.lineTo(PX, PY); ctx.closePath(); ctx.fill();
    }
    const [r0x, r0y] = local(o, -w, 0), [r1x, r1y] = local(o, w, 0);
    ctx.strokeStyle = snow ? '#c9d6e2' : '#3a2617'; ctx.lineWidth = 2.5; ctx.beginPath(); P(r0x, r0y, h + rh); ctx.moveTo(PX, PY); P(r1x, r1y, h + rh); ctx.lineTo(PX, PY); ctx.stroke();
    // camino
    const [kx, ky] = local(o, o.w * 0.28, -o.l * 0.18);
    this.atH(ctx, { x: kx, y: ky, rot: o.rot }, h + rh + 8, () => { ctx.fillStyle = '#6b4b3a'; ctx.fillRect(-6, -6, 12, 12); ctx.fillStyle = '#222'; ctx.fillRect(-3.5, -3.5, 7, 7); });
  }
  wallDetail(ctx, o, e, ax, ay, bx, by, z0, h) {
    const kind = o.kind, len = Math.hypot(bx - ax, by - ay);
    if (kind === 'building') {
      const floors = Math.max(1, Math.floor((h - 14) / 22)), cols = Math.max(1, Math.floor(len / 26));
      ctx.fillStyle = this.night ? '#141b29' : '#24324a'; ctx.beginPath();
      for (let f = 0; f < floors; f++) {
        const za = 10 + f * 22 + 4, zb = za + 11;
        const ux = (bx - ax) * 0.05, uy = (by - ay) * 0.05;
        this.quad(ctx, ax + ux, ay + uy, bx - ux, by - uy, za, zb);
      }
      ctx.fill();
      ctx.strokeStyle = o._wc[e]; ctx.lineWidth = 3; ctx.beginPath();
      for (let k = 1; k < cols; k++) { const u = k / cols, x = ax + (bx - ax) * u, y = ay + (by - ay) * u; P(x, y, 10); ctx.moveTo(PX, PY); P(x, y, h - 4); ctx.lineTo(PX, PY); }
      ctx.stroke();
      if (this.night) {
        const seed = Math.floor(o.v * 9973) + e * 131;
        for (let f = 0; f < floors; f++) for (let k = 0; k < cols; k++) {
          const hsh = Math.sin(seed + f * 12.9898 + k * 78.233) * 43758.5453, rv = hsh - Math.floor(hsh);
          if (rv > 0.34) continue;
          const u0 = 0.05 + (0.9 * k) / cols + 0.012, u1 = 0.05 + (0.9 * (k + 1)) / cols - 0.012, za = 10 + f * 22 + 4, zb = za + 11;
          const x0 = ax + (bx - ax) * u0, y0 = ay + (by - ay) * u0, x1 = ax + (bx - ax) * u1, y1 = ay + (by - ay) * u1;
          P(x0, y0, za); const q0 = PX, q1 = PY; P(x1, y1, za); const q2 = PX, q3 = PY; P(x1, y1, zb); const q4 = PX, q5 = PY; P(x0, y0, zb);
          this.gq.push(q0, q1, q2, q3, q4, q5, PX, PY, rv < 0.05 ? 1 : 0);
        }
      }
    } else if (kind === 'container' || kind === 'warehouse') {
      ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = kind === 'container' ? 1.2 : 1.6; ctx.beginPath();
      const n = Math.floor(len / (kind === 'container' ? 7 : 9));
      for (let k = 1; k < n; k++) { const u = k / n, x = ax + (bx - ax) * u, y = ay + (by - ay) * u; P(x, y, z0 + 1); ctx.moveTo(PX, PY); P(x, y, h - 1); ctx.lineTo(PX, PY); }
      ctx.stroke();
      if (kind === 'warehouse' && len > 160) {
        ctx.fillStyle = 'rgba(40,45,50,0.6)'; ctx.beginPath();
        const u0 = 0.38, u1 = 0.62;
        this.quad(ctx, ax + (bx - ax) * u0, ay + (by - ay) * u0, ax + (bx - ax) * u1, ay + (by - ay) * u1, 0, h * 0.6); ctx.fill();
      }
    } else if (kind === 'bridge') {
      ctx.fillStyle = '#1d2733'; ctx.beginPath();
      const ux = (bx - ax) * 0.08, uy = (by - ay) * 0.08;
      this.quad(ctx, ax + ux, ay + uy, bx - ux, by - uy, h - 16, h - 7); ctx.fill();
    } else if (kind === 'chalet' || kind === 'cabin') {
      ctx.strokeStyle = 'rgba(40,20,8,0.35)'; ctx.lineWidth = 1.2; ctx.beginPath();
      for (let z = z0 + 5; z < h; z += 6) { P(ax, ay, z); ctx.moveTo(PX, PY); P(bx, by, z); ctx.lineTo(PX, PY); }
      ctx.stroke();
      if (len > 70) {
        ctx.fillStyle = this.night ? '#ffd27a' : '#bfe3f7'; ctx.beginPath();
        const u0 = 0.4, u1 = 0.6; this.quad(ctx, ax + (bx - ax) * u0, ay + (by - ay) * u0, ax + (bx - ax) * u1, ay + (by - ay) * u1, 12, 24); ctx.fill();
      }
    } else if (kind === 'tower') {
      ctx.fillStyle = '#d62828'; ctx.beginPath(); this.quad(ctx, ax, ay, bx, by, z0 + 5, z0 + 10); ctx.fill();
    } else if (kind === 'garage') {
      // lato della corsia: serranda aperta sull'officina e insegna con i colori della scuderia
      const front = o._n[e * 2] * o.fx + o._n[e * 2 + 1] * o.fy > 0.7;
      if (!front) return;
      const u0 = 0.06, u1 = 0.94, x0 = ax + (bx - ax) * u0, y0 = ay + (by - ay) * u0, x1 = ax + (bx - ax) * u1, y1 = ay + (by - ay) * u1;
      ctx.fillStyle = '#1e2126'; ctx.beginPath(); this.quad(ctx, x0, y0, x1, y1, 0, 28); ctx.fill();
      ctx.fillStyle = o.team ? o.team.color : '#6b737b'; ctx.beginPath(); this.quad(ctx, ax, ay, bx, by, 31, 41); ctx.fill();
      if (o.team) { ctx.fillStyle = o.team.accent; ctx.beginPath(); this.quad(ctx, ax, ay, bx, by, 29, 31); ctx.fill(); }
    } else if (kind === 'hangar') {
      ctx.strokeStyle = 'rgba(0,0,0,0.16)'; ctx.lineWidth = 1.4; ctx.beginPath();
      const n = Math.floor(len / 8);
      for (let k = 1; k < n; k++) { const u = k / n, x = ax + (bx - ax) * u, y = ay + (by - ay) * u; P(x, y, 1); ctx.moveTo(PX, PY); P(x, y, h - 1); ctx.lineTo(PX, PY); }
      ctx.stroke();
      if (len > 200) { ctx.fillStyle = 'rgba(35,40,45,0.75)'; ctx.beginPath(); this.quad(ctx, ax + (bx - ax) * 0.15, ay + (by - ay) * 0.15, ax + (bx - ax) * 0.85, ay + (by - ay) * 0.85, 0, h * 0.72); ctx.fill(); }
    } else if (kind === 'casino') {
      // finestre ad arco della facciata
      ctx.fillStyle = '#4b5a6a'; ctx.beginPath();
      const n = Math.max(2, Math.floor(len / 22));
      for (let k = 0; k < n; k++) {
        const ua = (k + 0.3) / n, ub = (k + 0.7) / n;
        for (const [za, zb] of [[10, 26], [34, 48]]) this.quad(ctx, ax + (bx - ax) * ua, ay + (by - ay) * ua, ax + (bx - ax) * ub, ay + (by - ay) * ub, za, zb);
      }
      ctx.fill();
      ctx.fillStyle = '#d9c9a3'; ctx.beginPath(); this.quad(ctx, ax, ay, bx, by, 29, 31); ctx.fill();
    }
  }

  mesa(ctx, o) {
    const pts = o.pts, n = pts.length / 2, faces = [];
    for (let e = 0; e < n; e++) {
      const i = e * 2, j = ((e + 1) % n) * 2, mx = (pts[i] + pts[j]) / 2, my = (pts[i + 1] + pts[j + 1]) / 2;
      if ((CX - mx) * o._n[i] + (CY - my) * o._n[i + 1] > 0) faces.push([e, (mx - CX) ** 2 + (my - CY) ** 2]);
    }
    faces.sort((a, b) => b[1] - a[1]);
    for (const [e] of faces) {
      const i = e * 2, j = ((e + 1) % n) * 2;
      for (const bd of o._bands) { ctx.fillStyle = bd.cols[e]; ctx.beginPath(); this.quad(ctx, pts[i], pts[i + 1], pts[j], pts[j + 1], bd.a, bd.b + 0.5); ctx.fill(); }
    }
    const s = S(o.h);
    ctx.save(); ctx.translate(CX * (1 - s), CY * (1 - s)); ctx.scale(s, s);
    ctx.fillStyle = '#c98552'; ctx.fill(o._top);
    ctx.strokeStyle = '#e0a070'; ctx.lineWidth = 6; ctx.stroke(o._top);
    ctx.fillStyle = 'rgba(120,80,40,0.35)'; ctx.fill(o._det);
    ctx.restore();
  }
  cone(ctx, o, t) {
    for (const r of o._rings) {
      const s = S(r.h);
      ctx.save(); ctx.translate(CX * (1 - s), CY * (1 - s)); ctx.scale(s, s);
      ctx.fillStyle = r.c; ctx.fill(r.path); ctx.fillStyle = r.c2; ctx.fill(r.hl);
      ctx.restore();
    }
    const s = S(o.h);
    ctx.save(); ctx.translate(CX * (1 - s), CY * (1 - s)); ctx.scale(s, s);
    ctx.fillStyle = '#1a0f0c'; ctx.fill(o._crater);
    if (!o._g) { o._g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.r * 0.21); o._g.addColorStop(0, '#ffe066'); o._g.addColorStop(0.5, '#ff7b1a'); o._g.addColorStop(1, '#a51d06'); }
    ctx.globalAlpha = 0.8 + 0.2 * Math.sin(t * 2.4); ctx.fillStyle = o._g; ctx.fill(o._lava); ctx.globalAlpha = 1;
    ctx.restore();
  }
  spire(ctx, o) {
    const b = o._b, faces = [];
    for (let e = 0; e < 5; e++) {
      const i = e * 2, j = ((e + 1) % 5) * 2;
      // normale 3D della faccia triangolare, visibile se la camera è dal suo lato
      const ux = b[j] - b[i], uy = b[j + 1] - b[i + 1], vx = o._ax - b[i], vy = o._ay - b[i + 1], vz = o.h;
      const nx = uy * vz, ny = -ux * vz, nz = ux * vy - uy * vx;
      const sgn = nx * (o.x - b[i]) + ny * (o.y - b[i + 1]) > 0 ? -1 : 1;
      if (sgn * (nx * (CX - b[i]) + ny * (CY - b[i + 1]) + nz * HC) > 0) faces.push(e);
    }
    P(o._ax, o._ay, o.h); const ax = PX, ay = PY;
    for (const e of faces) {
      const i = e * 2, j = ((e + 1) % 5) * 2;
      ctx.fillStyle = o._fc[e]; ctx.beginPath(); ctx.moveTo(b[i], b[i + 1]); ctx.lineTo(b[j], b[j + 1]); ctx.lineTo(ax, ay); ctx.closePath(); ctx.fill();
    }
  }
  ship(ctx, o) {
    const hp = o._h, n = hp.length / 2;
    for (let e = 0; e < n; e++) {
      const i = e * 2, j = ((e + 1) % n) * 2;
      if ((CX - (hp[i] + hp[j]) / 2) * o._n[i] + (CY - (hp[i + 1] + hp[j + 1]) / 2) * o._n[i + 1] <= 0) continue;
      ctx.fillStyle = o._hc[e][1]; ctx.beginPath(); this.quad(ctx, hp[i], hp[i + 1], hp[j], hp[j + 1], 0, 7); ctx.fill();
      ctx.fillStyle = o._hc[e][0]; ctx.beginPath(); this.quad(ctx, hp[i], hp[i + 1], hp[j], hp[j + 1], 6.5, 24); ctx.fill();
    }
    const s = S(24);
    ctx.save(); ctx.translate(CX * (1 - s), CY * (1 - s)); ctx.scale(s, s);
    ctx.fillStyle = '#6d7a70'; ctx.fill(o._deck); ctx.strokeStyle = '#2a333b'; ctx.lineWidth = 4; ctx.stroke(o._deck);
    ctx.restore();
    const parts = o._parts.slice().sort((a, b) => ((b.x - CX) ** 2 + (b.y - CY) ** 2) - ((a.x - CX) ** 2 + (a.y - CY) ** 2));
    for (const p of parts) this.box(ctx, p);
  }
  crane(ctx, o, t) {
    const h = o.h, legs = o._legs;
    ctx.strokeStyle = shade(o._col, -0.25); ctx.lineWidth = 7; ctx.lineCap = 'butt'; ctx.beginPath();
    for (const [x, y] of legs) { ctx.moveTo(x, y); P(x, y, h); ctx.lineTo(PX, PY); }
    ctx.stroke();
    ctx.lineWidth = 3; ctx.beginPath();
    for (const [a, b2] of [[0, 1], [2, 3]]) {
      const [x0, y0] = legs[a], [x1, y1] = legs[b2];
      P(x0, y0, 10); ctx.moveTo(PX, PY); P(x1, y1, h * 0.6); ctx.lineTo(PX, PY);
      P(x1, y1, 10); ctx.moveTo(PX, PY); P(x0, y0, h * 0.6); ctx.lineTo(PX, PY);
      P(x0, y0, h * 0.6); ctx.moveTo(PX, PY); P(x1, y1, h * 0.6); ctx.lineTo(PX, PY);
    }
    ctx.stroke();
    const tr = 120 + 170 * Math.sin(t * 0.25 + o.v * 6);
    this.atH(ctx, o, h, () => {
      ctx.fillStyle = o._col; ctx.fillRect(-130, -10, 490, 20);
      ctx.fillStyle = shade(o._col, -0.3); ctx.fillRect(-56, -44, 10, 88); ctx.fillRect(46, -44, 10, 88);
      ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 2; ctx.beginPath();
      for (let x = -120; x < 360; x += 20) { ctx.moveTo(x, -10); ctx.lineTo(x + 10, 10); }
      ctx.stroke();
      ctx.fillStyle = '#f2c230'; ctx.fillRect(-120, -16, 50, 32);
      ctx.fillStyle = '#333'; ctx.fillRect(tr - 12, -14, 24, 28);
    });
    const [cx, cy] = local(o, tr, 0);
    P(cx, cy, h); const tx = PX, ty = PY; P(cx, cy, 44);
    ctx.strokeStyle = '#222'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(PX, PY); ctx.stroke();
    this.atH(ctx, { x: cx, y: cy, rot: o.rot }, 44, () => { ctx.fillStyle = '#f2c230'; ctx.fillRect(-10, -42, 20, 84); });
  }
  flood(ctx, o) {
    this.pole(ctx, o.x, o.y, o.h, 7, '#8d949c');
    this.atH(ctx, o, o.h, () => {
      ctx.fillStyle = '#3a3f46'; ctx.fillRect(-11, -28, 22, 56);
      ctx.fillStyle = '#fffbe6';
      for (let k = 0; k < 4; k++) for (let j = 0; j < 2; j++) { ctx.beginPath(); ctx.arc(-4 + j * 9, -21 + k * 14, 4.2, 0, TAU); ctx.fill(); }
    });
  }
  // pannello verticale (o inclinato all'indietro di `lean`) con un'immagine sulla faccia frontale
  billboardQuad(ctx, ax, ay, bx, by, fx, fy, z0, z1, img, back, lean = 0) {
    const facing = (CX - (ax + bx) / 2) * fx + (CY - (ay + by) / 2) * fy > 0 || lean > 0;
    const lx = -fx * lean, ly = -fy * lean;
    P(ax + lx, ay + ly, z1); const tlx = PX, tly = PY; P(bx + lx, by + ly, z1); const trx = PX, try_ = PY; P(ax, ay, z0); const blx = PX, bly = PY; P(bx, by, z0);
    if (facing && img) {
      ctx.save();
      // se il testo risulterebbe capovolto sullo schermo lo ruotiamo di 180° (resta leggibile dall'alto)
      if (lean > 0 && fy < -0.3) ctx.transform((blx - PX) / img.width, (bly - PY) / img.width, (trx - PX) / img.height, (try_ - PY) / img.height, PX, PY);
      else ctx.transform((trx - tlx) / img.width, (try_ - tly) / img.width, (blx - tlx) / img.height, (bly - tly) / img.height, tlx, tly);
      ctx.drawImage(img, 0, 0);
      ctx.restore();
    } else {
      ctx.fillStyle = back; ctx.beginPath(); ctx.moveTo(tlx, tly); ctx.lineTo(trx, try_); ctx.lineTo(PX, PY); ctx.lineTo(blx, bly); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = '#2b2d33'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(tlx, tly); ctx.lineTo(trx, try_); ctx.stroke();
  }
  board(ctx, b) {
    const [ax, ay, bx, by] = b._a;
    ctx.strokeStyle = '#4b4f57'; ctx.lineWidth = 3; ctx.beginPath();
    for (const u of [0.15, 0.85]) { const x = ax + (bx - ax) * u - b._f[0] * 16, y = ay + (by - ay) * u - b._f[1] * 16; ctx.moveTo(x, y); P(x, y, 26); ctx.lineTo(PX, PY); }
    ctx.stroke();
    this.billboardQuad(ctx, ax, ay, bx, by, b._f[0], b._f[1], 3, 28, this.ads[b.v % this.ads.length], '#6b7079', 20);
  }
  screen(ctx, o, race, t) {
    const txt = !race || race.mode === 'attract' ? 'TURBO RUSH' : race.phase === 'countdown' ? 'PRONTI?' : Math.floor(t / 4) % 2 ? 'TURBO RUSH' : 'GIRO ' + Math.min(race.laps, (race.player ? race.player.lapsDone : 0) + 1) + '/' + race.laps;
    if (txt !== this.screenTxt) {
      this.screenTxt = txt;
      const g = this.screenCv.getContext('2d');
      g.fillStyle = '#0b0f1a'; g.fillRect(0, 0, 256, 112);
      const gr = g.createLinearGradient(0, 0, 256, 112); gr.addColorStop(0, '#ff2d55'); gr.addColorStop(1, '#ffb703');
      g.fillStyle = gr; g.font = `40px ${this.adsFont ? '"Russo One", sans-serif' : 'Impact, sans-serif'}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(txt, 128, 58, 236);
      g.strokeStyle = '#333a4d'; g.lineWidth = 8; g.strokeRect(0, 0, 256, 112);
    }
    const fx = Math.cos(o.rot), fy = Math.sin(o.rot), rx = fy, ry = -fx;
    const ax = o.x - rx * o.w / 2, ay = o.y - ry * o.w / 2, bx = o.x + rx * o.w / 2, by = o.y + ry * o.w / 2;
    for (const [x, y] of [[ax, ay], [bx, by]]) { this.pole(ctx, x, y, 62, 8, '#4b4f57'); this.pole(ctx, x - fx * 50, y - fy * 50, 140, 6, '#4b4f57'); }
    this.billboardQuad(ctx, ax, ay, bx, by, fx, fy, 60, 150, this.screenCv, '#2b2f36', 56);
  }
  tank(ctx, o) {
    P(o.x, o.y, o.h); const s = S(o.h);
    ctx.strokeStyle = '#b9c0c6'; ctx.lineWidth = o.r * 2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(PX, PY); ctx.stroke();
    ctx.fillStyle = '#e4e8eb'; ctx.beginPath(); ctx.arc(PX, PY, o.r * s, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#a9b1b8'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(PX, PY, o.r * s * 0.7, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#7d868e'; ctx.beginPath(); ctx.arc(PX, PY, 6 * s, 0, TAU); ctx.fill();
  }
  boat(ctx, o, t) {
    const bob = Math.sin(t * 1.6 + o.v * 10);
    if (o.kind === 'buoy') {
      ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.beginPath(); ctx.arc(o.x, o.y, 11 + bob * 2, 0, TAU); ctx.fill();
      ctx.fillStyle = '#e63946'; ctx.beginPath(); ctx.arc(o.x, o.y, 7, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(o.x, o.y, 3, 0, TAU); ctx.fill();
      return;
    }
    if (o.kind === 'yacht') {
      const L = o.len, W = L * 0.27;
      ctx.save(); ctx.translate(o.x, o.y); ctx.rotate(o.rot + bob * 0.006);
      ctx.fillStyle = 'rgba(0,30,50,0.28)'; ctx.beginPath(); ctx.ellipse(5, 7, L / 2, W / 2, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fbfbfb'; ctx.beginPath();
      ctx.moveTo(L / 2, 0); ctx.quadraticCurveTo(L * 0.25, -W / 2, -L * 0.1, -W / 2); ctx.lineTo(-L / 2, -W * 0.42); ctx.lineTo(-L / 2, W * 0.42); ctx.lineTo(-L * 0.1, W / 2); ctx.quadraticCurveTo(L * 0.25, W / 2, L / 2, 0);
      ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = '#c9a57a'; ctx.fillRect(-L * 0.47, -W * 0.32, L * 0.2, W * 0.64);
      ctx.fillStyle = '#e9edf1'; rr(ctx, -L * 0.27, -W * 0.36, L * 0.5, W * 0.72, W * 0.2); ctx.fill();
      ctx.fillStyle = '#2b3846'; ctx.fillRect(-L * 0.2, -W * 0.38, L * 0.42, 2.4); ctx.fillRect(-L * 0.2, W * 0.38 - 2.4, L * 0.42, 2.4);
      ctx.fillStyle = '#ffffff'; rr(ctx, -L * 0.16, -W * 0.25, L * 0.32, W * 0.5, W * 0.14); ctx.fill();
      ctx.fillStyle = '#2b3846'; ctx.beginPath(); ctx.ellipse(L * 0.15, 0, L * 0.05, W * 0.22, 0, -Math.PI / 2, Math.PI / 2); ctx.fill();
      if (o.v > 0.6) { ctx.fillStyle = '#3fb6dd'; ctx.beginPath(); ctx.arc(L * 0.3, 0, W * 0.14, 0, TAU); ctx.fill(); }
      if (o.v < 0.25) { ctx.fillStyle = '#1d2a38'; rr(ctx, -L * 0.42, -W * 0.18, L * 0.08, W * 0.36, 2); ctx.fill(); }
      ctx.restore();
      return;
    }
    let x = o.x, y = o.y, a = o.rot;
    if (o.kind === 'motor') {
      const th = t * (0.12 + o.v * 0.08) + o.v * 10, rad = 150;
      x = o.x + Math.cos(th) * rad; y = o.y + Math.sin(th) * rad * 0.6; a = Math.atan2(Math.cos(th) * 0.6, -Math.sin(th));
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 5; ctx.beginPath();
      for (let k = 0; k <= 10; k++) { const tk = th - k * 0.07; const px = o.x + Math.cos(tk) * rad, py = o.y + Math.sin(tk) * rad * 0.6; k ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
      ctx.stroke();
    }
    const L = o.len, W = L * 0.36;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a + bob * 0.04);
    ctx.fillStyle = 'rgba(0,40,70,0.3)'; ctx.beginPath(); ctx.ellipse(4, 5, L / 2, W / 2, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(L / 2, 0); ctx.quadraticCurveTo(L * 0.1, -W / 2, -L / 2, -W * 0.4); ctx.lineTo(-L / 2, W * 0.4); ctx.quadraticCurveTo(L * 0.1, W / 2, L / 2, 0); ctx.fill();
    ctx.fillStyle = o.kind === 'motor' ? '#1f6fb2' : '#c9a57a'; ctx.beginPath(); ctx.ellipse(-L * 0.08, 0, L * 0.26, W * 0.3, 0, 0, TAU); ctx.fill();
    ctx.restore();
    if (o.kind === 'sail') {
      const ca = Math.cos(a), sa = Math.sin(a), mx = x + ca * L * 0.1, my = y + sa * L * 0.1;
      const sw = Math.sin(t * 0.7 + o.v * 5) * 0.25;
      const ex = mx - Math.cos(a + sw) * L * 0.55, ey = my - Math.sin(a + sw) * L * 0.55;
      P(mx, my, 70); const tx = PX, ty = PY;
      ctx.strokeStyle = '#8a8f96'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(tx, ty); ctx.stroke();
      P(ex, ey, 10); const bx = PX, by = PY; P(mx, my, 10);
      ctx.fillStyle = o.v > 0.7 ? '#ffd6a5' : '#fbfbfb'; ctx.beginPath(); ctx.moveTo(PX, PY); ctx.lineTo(tx, ty); ctx.lineTo(bx, by); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.15)'; ctx.lineWidth = 1; ctx.stroke();
    }
  }
  wheel(ctx, o, t) {
    // ruota panoramica: piano verticale lungo "rot", vista dall'alto con la prospettiva delle altezze
    const r = o.r, hub = r + 26, ca = Math.cos(o.rot), sa = Math.sin(o.rot), px = -sa * 26, py = ca * 26;
    const at = (u, z, off = 0) => { P(o.x + ca * u + px * off, o.y + sa * u + py * off, z); return [PX, PY]; };
    ctx.strokeStyle = '#cfd5db'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.beginPath();
    for (const sg of [-1, 1]) { const [hx, hy] = at(0, hub, sg * 0.4); for (const u of [-r * 0.32, r * 0.32]) { ctx.moveTo(o.x + ca * u + px * sg, o.y + sa * u + py * sg); ctx.lineTo(hx, hy); } }
    ctx.stroke();
    const n = 48, rim = [];
    for (let k = 0; k < n; k++) { const th = (k / n) * TAU; rim.push(at(Math.cos(th) * r, hub + Math.sin(th) * r)); }
    const [hx, hy] = at(0, hub);
    ctx.strokeStyle = 'rgba(235,240,245,0.9)'; ctx.lineWidth = 1.6 * S(hub); ctx.beginPath();
    for (let k = 0; k < n; k += 3) { ctx.moveTo(hx, hy); ctx.lineTo(rim[k][0], rim[k][1]); }
    ctx.stroke();
    ctx.strokeStyle = '#f4f6f8'; ctx.lineWidth = 5 * S(hub); ctx.beginPath();
    rim.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.stroke();
    const cols = ['#e63946', '#ffb703', '#2a9d8f', '#457b9d', '#ff7eb6', '#8ac926'];
    for (let k = 0; k < 16; k++) {
      const th = (k / 16) * TAU + t * 0.06, z = hub + Math.sin(th) * r, [x, y] = at(Math.cos(th) * r, z - 12);
      ctx.fillStyle = cols[k % cols.length]; ctx.beginPath(); ctx.arc(x, y, 8 * S(z), 0, TAU); ctx.fill();
    }
    ctx.fillStyle = '#9aa3ab'; ctx.beginPath(); ctx.arc(hx, hy, 10 * S(hub), 0, TAU); ctx.fill();
  }
  // cavalcavia sopra la pista: si fa trasparente quando ci si passa sotto
  drawOverpass(ctx, focus, dt) {
    const o = this.overpass;
    if (!o || !this.R.inView(o.x, o.y, o.rad + 100)) return;
    let under = false;
    if (focus) for (let k = 0; k < o.pts.length && !under; k += 2) if (Math.hypot(o.pts[k] - focus.x, o.pts[k + 1] - focus.y) < o.w / 2 + 26) under = true;
    const target = under ? 0.35 : 1;
    o.alpha = dt > 0 ? o.alpha + (target - o.alpha) * Math.min(1, dt * 6) : target;
    ctx.save(); ctx.globalAlpha = o.alpha; ctx.lineCap = 'butt';
    ctx.save(); ctx.translate(SX * 34, SY * 34); ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = o.w + 14; ctx.stroke(o.path); ctx.restore();
    ctx.strokeStyle = '#7d796f'; ctx.lineWidth = o.w + 14; ctx.stroke(o.path);
    ctx.strokeStyle = '#bab5a8'; ctx.lineWidth = o.w; ctx.stroke(o.path);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.lineWidth = o.w * 0.36; ctx.stroke(o.hi);
    ctx.strokeStyle = 'rgba(70,65,55,0.28)'; ctx.lineWidth = o.w; ctx.setLineDash([3, 41]); ctx.stroke(o.path); ctx.setLineDash([]);
    ctx.restore();
  }
  gantry(ctx, g, race, t) {
    const hB = 80, span = g.span, tx = Math.cos(g.h), ty = Math.sin(g.h);
    for (const sd of [-1, 1]) this.pole(ctx, g.x + g.nx * sd * span, g.y + g.ny * sd * span, hB, 10, '#3a3d44');
    // faccia posteriore della trave (verso chi arriva)
    const bx0 = g.x - tx * 9 - g.nx * (span + 8), by0 = g.y - ty * 9 - g.ny * (span + 8), bx1 = g.x - tx * 9 + g.nx * (span + 8), by1 = g.y - ty * 9 + g.ny * (span + 8);
    if ((CX - g.x) * -tx + (CY - g.y) * -ty > 0) { ctx.fillStyle = '#23262c'; ctx.beginPath(); this.quad(ctx, bx0, by0, bx1, by1, hB - 18, hB); ctx.fill(); }
    // semaforo di partenza: cinque coppie di luci rosse che si accendono una al secondo e poi si spengono insieme
    const lit = race && race.mode !== 'attract' && race.phase === 'countdown' ? race.lights : 0;
    this.atH(ctx, { x: g.x, y: g.y, rot: g.h }, hB, () => {
      ctx.fillStyle = '#30343b'; ctx.fillRect(-9, -span - 8, 18, 2 * span + 16);
      const side = (span + 50) / 2;
      ctx.fillStyle = '#e10600';
      for (const sd of [-1, 1]) ctx.fillRect(-9, sd * side - (span - 54) / 2, 18, span - 54);
      ctx.save(); ctx.rotate(Math.PI / 2); ctx.fillStyle = '#fff'; ctx.font = '12px "Russo One", Impact, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const sd of [-1, 1]) ctx.fillText('TURBO RUSH', sd * side, 1, span - 60);
      ctx.restore();
      ctx.fillStyle = '#121418'; ctx.fillRect(-12, -48, 24, 96);
      for (let k = 0; k < 5; k++) {
        const y = -38 + k * 19, on = k < lit;
        ctx.fillStyle = on ? '#ff2a2a' : '#3b1414';
        for (const x of [-5, 5]) { ctx.beginPath(); ctx.arc(x, y, 4.2, 0, TAU); ctx.fill(); }
        if (on) { ctx.globalAlpha = 0.3; ctx.beginPath(); ctx.arc(0, y, 12, 0, TAU); ctx.fill(); ctx.globalAlpha = 1; }
      }
    });
  }

  /* ---------- cielo: nuvole, uccelli, dirigibile ---------- */
  sky(ctx) {
    const R = this.R, v = R.view, t = R.time, hq = R.quality === 'high', sc = this.sc;
    CX = R.cam.x; CY = R.cam.y;
    if (sc.blimp) this.blimp(ctx, t);
    if (!hq) return;
    if (sc.birds) this.birds(ctx, t);
    if (!this.night) {
      const [wx, wy] = sc.wind, Pd = 3400;
      ctx.globalAlpha = this.id === 'volcano' ? 0.32 : 0.2;
      for (let i = 0; i < 4; i++) {
        const sz = 700 + ((i * 397) % 600);
        const x0 = (i * 1291) % Pd + wx * 0.7 * t, y0 = (i * 2113) % Pd + wy * 0.7 * t;
        const x = v.x0 - sz + mod(x0 - (v.x0 - sz), Pd), y = v.y0 - sz + mod(y0 - (v.y0 - sz), Pd);
        for (let ox = x; ox < v.x1 + sz; ox += Pd) for (let oy = y; oy < v.y1 + sz; oy += Pd) ctx.drawImage(this.cloud, ox - sz / 2, oy - sz * 0.35, sz, sz * 0.7);
      }
      ctx.globalAlpha = 1;
    }
  }
  birds(ctx, t) {
    const B = this.sc.birds, v = this.R.view;
    const col = { gull: '#ffffff', bird: '#2b2b2b', crow: '#111111', vulture: '#3a2a22' }[B.kind];
    const big = B.kind === 'vulture' ? 1.8 : B.kind === 'gull' ? 1.2 : 1;
    const Pd = 2600, h = 210;
    for (let f = 0; f < 2; f++) {
      let cx, cy, a;
      if (B.kind === 'vulture') {
        const ang = t * 0.25 + f * 3;
        cx = mod(f * 1300 + 400, Pd); cy = mod(f * 900 + 300, Pd);
        cx = v.x0 - 400 + mod(cx - (v.x0 - 400), Pd) + Math.cos(ang) * 160; cy = v.y0 - 400 + mod(cy - (v.y0 - 400), Pd) + Math.sin(ang) * 160;
        a = ang + Math.PI / 2;
      } else {
        a = -0.5 + f * 2.4 + B.v; const sp = 70;
        cx = mod(f * 1500 + Math.cos(a) * sp * t, Pd); cy = mod(f * 700 + Math.sin(a) * sp * t, Pd);
        cx = v.x0 - 400 + mod(cx - (v.x0 - 400), Pd); cy = v.y0 - 400 + mod(cy - (v.y0 - 400), Pd);
      }
      const n = B.kind === 'vulture' ? 1 : B.n, ca = Math.cos(a), sa = Math.sin(a);
      for (let i = 0; i < n; i++) {
        const row = Math.ceil(i / 2), sd = i % 2 ? 1 : -1;
        const bx = cx - ca * row * 26 - sa * sd * row * 22, by = cy - sa * row * 26 + ca * sd * row * 22;
        const flap = Math.sin(t * (B.kind === 'vulture' ? 2 : 9) + i * 1.7);
        ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.beginPath(); ctx.arc(bx + SX * h, by + SY * h, 5 * big, 0, TAU); ctx.fill();
        P(bx, by, h); const s = S(h) * big;
        ctx.save(); ctx.translate(PX, PY); ctx.rotate(a); ctx.scale(s, s);
        ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.beginPath();
        ctx.moveTo(-2, -11); ctx.quadraticCurveTo(2, -5 - flap * 3, 2, 0); ctx.quadraticCurveTo(2, 5 + flap * 3, -2, 11);
        ctx.stroke();
        ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(1, 0, 5, 2, 0, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }
  }
  blimp(ctx, t) {
    const B = this.sc.blimp, ang = t * 0.045, h = 300;
    const x = B.cx + Math.cos(ang) * B.rx, y = B.cy + Math.sin(ang) * B.ry;
    const a = Math.atan2(Math.cos(ang) * B.ry, -Math.sin(ang) * B.rx);
    if (!this.R.inView(x + SX * h, y + SY * h, 400) && !this.R.inView(x, y, 400)) return;
    ctx.save(); ctx.translate(x + SX * h, y + SY * h); ctx.rotate(a);
    ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.beginPath(); ctx.ellipse(0, 0, 90, 30, 0, 0, TAU); ctx.fill();
    ctx.restore();
    P(x, y, h); const s = S(h);
    ctx.save(); ctx.translate(PX, PY); ctx.rotate(a); ctx.scale(s, s);
    ctx.fillStyle = '#b8bfc7'; for (const sd of [-1, 1]) { ctx.beginPath(); ctx.moveTo(-70, 0); ctx.lineTo(-96, sd * 28); ctx.lineTo(-82, 0); ctx.fill(); }
    ctx.fillStyle = '#e9edf1'; ctx.beginPath(); ctx.ellipse(0, 0, 90, 30, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#cfd6dd'; ctx.beginPath(); ctx.ellipse(4, 8, 84, 20, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(-6, -10, 70, 12, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ff2d55'; ctx.font = '22px "Russo One", Impact, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('TURBO RUSH', 0, 1);
    ctx.restore();
  }

  /* ---------- meteo in spazio schermo (con parallasse rispetto alla camera) ---------- */
  weather(ctx) {
    const R = this.R, n = this.wx.length;
    if (!n || R.quality !== 'high') return;
    const W = R.w + 80, H = R.h + 80, z = R.cam.z, t = R.time, [wx, wy] = this.sc.wind, id = this.id;
    ctx.setTransform(R.dpr, 0, 0, R.dpr, 0, 0);
    const batch = id === 'snow' || id === 'volcano';
    if (batch) { ctx.fillStyle = id === 'snow' ? 'rgba(255,255,255,0.85)' : 'rgba(70,60,58,0.7)'; ctx.beginPath(); }
    for (let i = 0; i < n; i++) {
      const [rx, ry, layer, rv] = this.wx[i];
      const f = 1.15 + layer * 0.3;
      const spd = id === 'desert' ? 4 : id === 'forest' ? 1.4 : 1.2;
      const x = mod(rx * W - R.cam.x * z * f + wx * t * spd * f + Math.sin(t * 1.3 + rv * 20) * 12, W) - 40;
      const y = mod(ry * H - R.cam.y * z * f + wy * t * spd * f, H) - 40;
      if (batch) {
        const r = id === 'snow' ? 1.3 + layer * 1.1 : 1.2 + layer * 0.9;
        ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, TAU);
      } else if (id === 'forest') {
        ctx.save(); ctx.translate(x, y); ctx.rotate(t * (1 + rv) + rv * 9);
        ctx.fillStyle = ['#d98b2b', '#e6c229', '#8bb83a', '#c4452f'][Math.floor(rv * 4)]; ctx.beginPath(); ctx.ellipse(0, 0, 5 + layer * 1.5, 2.4 + layer * 0.6, 0, 0, TAU); ctx.fill();
        ctx.restore();
      } else if (id === 'desert') {
        ctx.strokeStyle = 'rgba(235,205,150,0.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 18 - layer * 10, y - 4); ctx.stroke();
      }
    }
    if (batch) ctx.fill();
  }

  /* ---------- fumo: camini, cratere, fumarole ---------- */
  emit(dt) {
    const R = this.R, P0 = R.particles, hq = R.quality === 'high', [wx, wy] = this.sc.wind;
    CX = R.cam.x; CY = R.cam.y;
    for (const s of this.sc.smokes) {
      if (!R.inView(s.x, s.y, 500)) continue;
      const crater = s.kind === 'crater';
      if (Math.random() > dt * (crater ? (hq ? 14 : 5) : hq ? 5 : 2)) continue;
      P(s.x + (crater ? (Math.random() - 0.5) * s.r : 0), s.y + (crater ? (Math.random() - 0.5) * s.r : 0), s.h);
      P0.push({ x: PX, y: PY, vx: wx * 0.8 + (Math.random() - 0.5) * 20, vy: wy * 0.8 + (Math.random() - 0.5) * 20, life: crater ? 4 : 2.6, max: crater ? 4 : 2.6, size: crater ? 20 : 7, grow: crater ? 26 : 12, color: crater ? '#5d5552' : '#d8dde2', alpha: crater ? 0.5 : 0.55, sky: true, drag: 0.2 });
    }
    if (this.vents.length && hq) {
      for (const d of this.vents) {
        if (!R.inView(d.x, d.y, 60) || Math.random() > dt * 1.6) continue;
        P0.push({ x: d.x, y: d.y, vx: wx * 0.6, vy: wy * 0.6, life: 2.2, max: 2.2, size: 6, grow: 14, color: '#7a6f6a', alpha: 0.45, sky: true, drag: 0.2 });
      }
    }
  }

  /* ---------- luci notturne (dopo l'oscuramento) ---------- */
  glow(ctx) {
    const t = this.R.time, q = this.gq, g = this.glowPts;
    ctx.globalCompositeOperation = 'lighter';
    for (const pass of [0, 1]) {
      ctx.fillStyle = pass ? 'rgba(140,190,255,0.55)' : 'rgba(255,205,120,0.62)'; ctx.beginPath();
      for (let i = 0; i < q.length; i += 9) {
        if (q[i + 8] !== pass) continue;
        ctx.moveTo(q[i], q[i + 1]); ctx.lineTo(q[i + 2], q[i + 3]); ctx.lineTo(q[i + 4], q[i + 5]); ctx.lineTo(q[i + 6], q[i + 7]); ctx.closePath();
      }
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,210,120,0.5)'; ctx.beginPath();
    for (let i = 0; i < g.length; i += 3) { ctx.moveTo(g[i] + 10, g[i + 1]); ctx.arc(g[i], g[i + 1], 10, 0, TAU); }
    ctx.fill();
    // insegne al neon e luci di segnalazione sui grattacieli
    const neon = ['#ff2d95', '#29e7ff', '#a6ff00', '#ffb703'];
    for (const it of this.vis) {
      if (it.k !== 'box' || it.o.kind !== 'building') continue;
      const o = it.o;
      if (o.neon >= 0) {
        const on = Math.sin(t * 3 + o.v * 20) > -0.85;
        if (on) this.atH(ctx, o, o.h, () => {
          ctx.strokeStyle = neon[o.neon]; ctx.globalAlpha = 0.35; ctx.lineWidth = 12; ctx.strokeRect(-o.w / 2 + 6, -o.l / 2 + 6, o.w - 12, o.l - 12);
          ctx.globalAlpha = 1; ctx.lineWidth = 3; ctx.strokeRect(-o.w / 2 + 6, -o.l / 2 + 6, o.w - 12, o.l - 12);
        });
      }
      if (o.h > 170 && Math.sin(t * 2.5 + o.v * 7) > 0.2) {
        P(o.x, o.y, o.h); ctx.fillStyle = 'rgba(255,40,40,0.9)'; ctx.beginPath(); ctx.arc(PX, PY, 4, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,40,40,0.25)'; ctx.beginPath(); ctx.arc(PX, PY, 12, 0, TAU); ctx.fill();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}
