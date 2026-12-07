import { THEMES } from './tracks.js';
import { rng, clamp } from './util.js';
import { specById } from './cars.js';
import { Scenery, lightSprite } from './scenery-render.js';

export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  if (amt > 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
  else { r *= 1 + amt; g *= 1 + amt; b *= 1 + amt; }
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  r = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/* ---------- Auto: sprite pre-renderizzati ad alta risoluzione ---------- */

const SS = 6; // risoluzione dello sprite (pixel per unità)
const PAD = 6;
const spriteCache = new Map();

function bodyGrad(ctx, W, color) {
  const g = ctx.createLinearGradient(0, -W / 2, 0, W / 2);
  g.addColorStop(0, shade(color, -0.55));
  g.addColorStop(0.14, shade(color, -0.12));
  g.addColorStop(0.36, shade(color, 0.32));
  g.addColorStop(0.5, shade(color, 0.12));
  g.addColorStop(0.78, shade(color, -0.18));
  g.addColorStop(1, shade(color, -0.6));
  return g;
}

function bodyPath(ctx, L, W, nose = 0.14, tail = 0.06, r = 0.3) {
  const hl = L / 2, hw = W / 2, rr2 = W * r;
  ctx.beginPath();
  ctx.moveTo(-hl + rr2, -hw);
  ctx.lineTo(hl - rr2 * 1.2, -hw * (1 - nose * 0.35));
  ctx.quadraticCurveTo(hl, -hw * (1 - nose), hl, 0);
  ctx.quadraticCurveTo(hl, hw * (1 - nose), hl - rr2 * 1.2, hw * (1 - nose * 0.35));
  ctx.lineTo(-hl + rr2, hw);
  ctx.quadraticCurveTo(-hl, hw * (1 - tail), -hl, 0);
  ctx.quadraticCurveTo(-hl, -hw * (1 - tail), -hl + rr2, -hw);
  ctx.closePath();
}

function glassFill(ctx, x0, x1) {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, '#0b121c'); g.addColorStop(0.6, '#1d3550'); g.addColorStop(1, '#3a6a8e');
  return g;
}

function poly(ctx, pts) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); }

// abitacolo: parabrezza, tetto, lunotto, finestrini laterali
function cabin(ctx, color, hl, hw, c) {
  const { x0, x1, w } = c; // x0 retro, x1 fronte (unità), w semi-larghezza
  const len = x1 - x0;
  // vetro di base (finestrini laterali)
  ctx.fillStyle = '#0f1824';
  poly(ctx, [[x1, -w * 0.82], [x1, w * 0.82], [x0 + len * 0.05, w], [x0, w * 0.86], [x0, -w * 0.86], [x0 + len * 0.05, -w]]);
  ctx.fill();
  // parabrezza
  const wsx = x1 - len * 0.3;
  ctx.fillStyle = glassFill(ctx, wsx, x1);
  poly(ctx, [[x1, -w * 0.78], [x1, w * 0.78], [wsx, w * 0.9], [wsx, -w * 0.9]]); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 0.6;
  ctx.beginPath(); ctx.moveTo(x1 - len * 0.05, -w * 0.5); ctx.lineTo(wsx + len * 0.06, -w * 0.1); ctx.stroke();
  // lunotto
  const rwx = x0 + len * 0.18;
  ctx.fillStyle = glassFill(ctx, rwx, x0);
  poly(ctx, [[x0, -w * 0.72], [x0, w * 0.72], [rwx, w * 0.86], [rwx, -w * 0.86]]); ctx.fill();
  // tetto
  const g = ctx.createLinearGradient(0, -w, 0, w);
  g.addColorStop(0, shade(color, -0.2)); g.addColorStop(0.35, shade(color, 0.35)); g.addColorStop(1, shade(color, -0.25));
  ctx.fillStyle = g;
  rr(ctx, rwx, -w * 0.84, wsx - rwx, w * 1.68, w * 0.35); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.5; ctx.stroke();
}

function lights(ctx, hl, hw, round) {
  // fari anteriori
  ctx.fillStyle = '#fffbe0';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    if (round) ctx.arc(hl - 2.6, s * hw * 0.58, 1.8, 0, 7);
    else ctx.ellipse(hl - 2.2, s * hw * 0.6, 1.4, 2.6, 0, 0, 7);
    ctx.fill();
  }
  // fanali posteriori
  ctx.fillStyle = '#8c1010';
  for (const s of [-1, 1]) { rr(ctx, -hl + 0.4, s * hw * 0.62 - 2, 1.6, 4, 0.6); ctx.fill(); }
}

function mirrors(ctx, x, hw, color) {
  ctx.fillStyle = shade(color, -0.35);
  for (const s of [-1, 1]) { rr(ctx, x - 1.5, s * (hw + 0.6) - 1, 3, 2, 0.8); ctx.fill(); }
}

function paintCar(ctx, spec, color, accent) {
  const L = spec.len, W = spec.wid, hl = L / 2, hw = W / 2, t = spec.type;
  const outline = () => { ctx.strokeStyle = 'rgba(0,0,0,0.55)'; ctx.lineWidth = 0.8; ctx.stroke(); };
  switch (t) {
    case 'formula': {
      // monoposto: fondo, ali, muso stretto, pance, cofano motore, abitacolo con halo
      const dark = shade(color, -0.4);
      ctx.fillStyle = '#17191d';
      poly(ctx, [[hl * 0.42, -hw * 0.4], [hl * 0.42, hw * 0.4], [hl * 0.1, hw * 0.8], [-hl * 0.55, hw * 0.8], [-hl * 0.74, hw * 0.48], [-hl * 0.74, -hw * 0.48], [-hl * 0.55, -hw * 0.8], [hl * 0.1, -hw * 0.8]]);
      ctx.fill();
      ctx.fillStyle = accent; rr(ctx, hl - 5, -hw * 0.98, 4.4, W * 0.98, 1.2); ctx.fill(); outline();
      ctx.fillStyle = dark; ctx.fillRect(hl - 5.4, -hw * 0.98, 5, 1.5); ctx.fillRect(hl - 5.4, hw * 0.98 - 1.5, 5, 1.5);
      ctx.fillStyle = accent; rr(ctx, -hl - 0.5, -hw * 0.82, 5.6, hw * 1.64, 1); ctx.fill(); outline();
      ctx.fillStyle = dark; ctx.fillRect(-hl - 0.6, -hw * 0.82, 6, 1.4); ctx.fillRect(-hl - 0.6, hw * 0.82 - 1.4, 6, 1.4);
      ctx.fillStyle = bodyGrad(ctx, W * 0.75, color);
      poly(ctx, [[hl - 2.5, -1.3], [hl - 2.5, 1.3], [hl * 0.4, hw * 0.3], [hl * 0.14, hw * 0.36], [hl * 0.06, hw * 0.72], [-hl * 0.36, hw * 0.7], [-hl * 0.62, hw * 0.34], [-hl * 0.86, hw * 0.17],
        [-hl * 0.86, -hw * 0.17], [-hl * 0.62, -hw * 0.34], [-hl * 0.36, -hw * 0.7], [hl * 0.06, -hw * 0.72], [hl * 0.14, -hw * 0.36], [hl * 0.4, -hw * 0.3]]);
      ctx.fill(); outline();
      ctx.fillStyle = '#0d0f14';
      for (const sd of [-1, 1]) { rr(ctx, hl * 0.02, sd > 0 ? hw * 0.38 : -hw * 0.7, 2.4, hw * 0.32, 0.8); ctx.fill(); }
      ctx.fillStyle = accent;
      rr(ctx, -hl * 0.84, -1.1, hl * 0.62, 2.2, 1); ctx.fill();
      rr(ctx, hl * 0.28, -0.8, hl * 0.52, 1.6, 0.8); ctx.fill();
      ctx.fillStyle = '#0d0f14'; rr(ctx, -hl * 0.32, -hw * 0.3, hl * 0.44, hw * 0.6, 3); ctx.fill();
      const hg = ctx.createRadialGradient(-hl * 0.14 - 1, -1, 0.5, -hl * 0.14, 0, W * 0.15);
      hg.addColorStop(0, '#ffffff'); hg.addColorStop(1, shade(accent, -0.15));
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(-hl * 0.14, 0, W * 0.15, 0, 7); ctx.fill();
      ctx.fillStyle = '#111'; rr(ctx, -hl * 0.08, -W * 0.09, 1.4, W * 0.18, 0.6); ctx.fill();
      // halo
      ctx.strokeStyle = '#1b1d22'; ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.ellipse(-hl * 0.14, 0, hl * 0.22, hw * 0.36, 0, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(hl * 0.08, 0); ctx.lineTo(hl * 0.22, 0); ctx.stroke();
      break;
    }
    case 'kart': {
      ctx.fillStyle = '#2b2d33'; rr(ctx, -hl * 0.78, -hw * 0.6, L * 0.78, hw * 1.2, 2); ctx.fill();
      ctx.fillStyle = bodyGrad(ctx, W, color);
      rr(ctx, hl * 0.4, -hw * 0.62, hl * 0.62, hw * 1.24, 4); ctx.fill(); outline();
      rr(ctx, -hl * 0.5, -hw * 0.92, L * 0.6, hw * 0.38, 2); ctx.fill(); outline();
      rr(ctx, -hl * 0.5, hw * 0.54, L * 0.6, hw * 0.38, 2); ctx.fill(); outline();
      ctx.fillStyle = '#16181d'; rr(ctx, -hl * 0.55, -hw * 0.4, hl * 0.5, hw * 0.8, 2); ctx.fill();
      const hg = ctx.createRadialGradient(-hl * 0.12 - 1, -1.5, 0.5, -hl * 0.12, 0, W * 0.28);
      hg.addColorStop(0, '#fff'); hg.addColorStop(1, shade(accent, -0.1));
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(-hl * 0.12, 0, W * 0.27, 0, 7); ctx.fill(); outline();
      ctx.fillStyle = '#16202c'; rr(ctx, hl * 0.02, -W * 0.15, 2, W * 0.3, 0.8); ctx.fill();
      ctx.fillStyle = '#ddd'; ctx.beginPath(); ctx.arc(hl * 0.32, 0, 2.2, 0, 7); ctx.fill();
      break;
    }
    case 'buggy': {
      ctx.fillStyle = bodyGrad(ctx, W * 0.8, color);
      bodyPath(ctx, L * 0.92, W * 0.76, 0.3, 0.2, 0.35); ctx.fill(); outline();
      ctx.fillStyle = shade(color, -0.25); rr(ctx, hl * 0.3, -hw * 0.45, hl * 0.5, hw * 0.9, 3); ctx.fill();
      ctx.fillStyle = '#121418'; rr(ctx, -hl * 0.5, -hw * 0.52, hl * 0.85, hw * 1.04, 3); ctx.fill();
      ctx.fillStyle = shade(accent, -0.1); ctx.beginPath(); ctx.arc(-hl * 0.1, 0, W * 0.16, 0, 7); ctx.fill();
      ctx.strokeStyle = '#2a2a2a'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      ctx.strokeRect(-hl * 0.52, -hw * 0.56, hl * 0.9, hw * 1.12);
      ctx.beginPath(); ctx.moveTo(-hl * 0.52, -hw * 0.56); ctx.lineTo(hl * 0.38, hw * 0.56); ctx.moveTo(-hl * 0.52, hw * 0.56); ctx.lineTo(hl * 0.38, -hw * 0.56); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(-hl * 0.5, -hw * 0.6); ctx.lineTo(hl * 0.36, -hw * 0.6); ctx.stroke();
      ctx.fillStyle = '#fffbe0'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(hl * 0.3, s * hw * 0.28, 1.6, 0, 7); ctx.fill(); }
      break;
    }
    case 'van': {
      ctx.fillStyle = bodyGrad(ctx, W, color);
      bodyPath(ctx, L, W, 0.1, 0.02, 0.18); ctx.fill(); outline();
      // parabrezza
      ctx.fillStyle = glassFill(ctx, hl * 0.52, hl * 0.78);
      poly(ctx, [[hl * 0.8, -hw * 0.78], [hl * 0.8, hw * 0.78], [hl * 0.54, hw * 0.86], [hl * 0.54, -hw * 0.86]]); ctx.fill();
      // tetto
      const g = ctx.createLinearGradient(0, -hw, 0, hw);
      g.addColorStop(0, shade(color, -0.15)); g.addColorStop(0.35, shade(color, 0.25)); g.addColorStop(1, shade(color, -0.2));
      ctx.fillStyle = g; rr(ctx, -hl * 0.95, -hw * 0.82, hl * 1.47, hw * 1.64, 3); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 0.5;
      for (let k = 1; k < 5; k++) { const xx = -hl * 0.95 + (hl * 1.47 * k) / 5; ctx.beginPath(); ctx.moveTo(xx, -hw * 0.78); ctx.lineTo(xx, hw * 0.78); ctx.stroke(); }
      // insegna pizza
      const cx = -hl * 0.2, R = hw * 0.62;
      ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(cx, 0, R, 0, 7); ctx.fill();
      ctx.fillStyle = '#f2c46b'; ctx.beginPath(); ctx.arc(cx, 0, R * 0.8, 0, 7); ctx.fill();
      ctx.fillStyle = '#e4572e'; ctx.beginPath(); ctx.arc(cx, 0, R * 0.65, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff1c1'; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.arc(cx + Math.cos(k * 1.7 + 0.4) * R * 0.38, Math.sin(k * 1.7 + 0.4) * R * 0.38, 1.5, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#2d6a4f'; for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(cx + Math.cos(k * 2.1 + 1.3) * R * 0.3, Math.sin(k * 2.1 + 1.3) * R * 0.3, 0.9, 0, 7); ctx.fill(); }
      mirrors(ctx, hl * 0.55, hw, color);
      lights(ctx, hl, hw, false);
      break;
    }
    case '4x4': {
      ctx.fillStyle = bodyGrad(ctx, W, color);
      bodyPath(ctx, L, W, 0.08, 0.03, 0.2); ctx.fill(); outline();
      // cassone
      ctx.fillStyle = shade(color, -0.45); rr(ctx, -hl * 0.92, -hw * 0.78, hl * 0.82, hw * 1.56, 1.5); ctx.fill();
      ctx.strokeStyle = shade(color, -0.65); ctx.lineWidth = 0.8;
      for (let k = 1; k < 5; k++) { const xx = -hl * 0.92 + (hl * 0.82 * k) / 5; ctx.beginPath(); ctx.moveTo(xx, -hw * 0.72); ctx.lineTo(xx, hw * 0.72); ctx.stroke(); }
      ctx.fillStyle = '#2a2a2a'; ctx.beginPath(); ctx.arc(-hl * 0.55, 0, hw * 0.45, 0, 7); ctx.fill();
      ctx.fillStyle = '#444'; ctx.beginPath(); ctx.arc(-hl * 0.55, 0, hw * 0.22, 0, 7); ctx.fill();
      cabin(ctx, color, hl, hw, { x0: -hl * 0.08, x1: hl * 0.45, w: hw * 0.82 });
      ctx.fillStyle = '#ffd23f'; for (const s of [-1, 0, 1]) { rr(ctx, hl * 0.02, s * hw * 0.4 - 1.2, 2, 2.4, 0.6); ctx.fill(); }
      ctx.fillStyle = '#1b1b1b'; rr(ctx, hl - 2, -hw * 0.75, 2, hw * 1.5, 0.8); ctx.fill();
      mirrors(ctx, hl * 0.4, hw, color);
      lights(ctx, hl - 1.5, hw, true);
      break;
    }
    case 'muscle': {
      ctx.fillStyle = bodyGrad(ctx, W, color);
      bodyPath(ctx, L, W, 0.1, 0.05, 0.22); ctx.fill(); outline();
      ctx.fillStyle = accent; ctx.globalAlpha = 0.9;
      rr(ctx, -hl + 1, -4.2, L - 2, 2.6, 1); ctx.fill(); rr(ctx, -hl + 1, 1.6, L - 2, 2.6, 1); ctx.fill();
      ctx.globalAlpha = 1;
      cabin(ctx, color, hl, hw, { x0: -hl * 0.42, x1: hl * 0.12, w: hw * 0.8 });
      ctx.fillStyle = '#16181d'; rr(ctx, hl * 0.3, -3, hl * 0.32, 6, 1.5); ctx.fill();
      ctx.fillStyle = '#3a3d45'; rr(ctx, hl * 0.34, -2, hl * 0.22, 4, 1); ctx.fill();
      ctx.fillStyle = shade(color, -0.4); rr(ctx, -hl, -hw * 0.9, 2.2, hw * 1.8, 0.8); ctx.fill();
      mirrors(ctx, hl * 0.1, hw, color);
      lights(ctx, hl, hw, true);
      break;
    }
    case 'gt': {
      ctx.fillStyle = bodyGrad(ctx, W, color);
      bodyPath(ctx, L, W, 0.3, 0.1, 0.35); ctx.fill(); outline();
      // prese d'aria laterali
      ctx.fillStyle = shade(color, -0.5);
      for (const s of [-1, 1]) { poly(ctx, [[-hl * 0.15, s * hw * 0.92], [-hl * 0.45, s * hw * 0.92], [-hl * 0.4, s * hw * 0.72]]); ctx.fill(); }
      cabin(ctx, color, hl, hw, { x0: -hl * 0.45, x1: hl * 0.18, w: hw * 0.72 });
      ctx.fillStyle = accent; rr(ctx, hl * 0.24, -1.4, hl * 0.7, 2.8, 1); ctx.fill();
      // alettone
      ctx.fillStyle = shade(color, -0.5); rr(ctx, -hl + 0.5, -hw * 0.86, 3, hw * 1.72, 1); ctx.fill();
      ctx.fillStyle = shade(color, 0.2); rr(ctx, -hl + 1, -hw * 0.8, 1, hw * 1.6, 0.5); ctx.fill();
      mirrors(ctx, hl * 0.15, hw, color);
      lights(ctx, hl - 1, hw, false);
      break;
    }
    default: { // hatch
      ctx.fillStyle = bodyGrad(ctx, W, color);
      bodyPath(ctx, L, W, 0.2, 0.05, 0.38); ctx.fill(); outline();
      cabin(ctx, color, hl, hw, { x0: -hl * 0.8, x1: hl * 0.3, w: hw * 0.82 });
      ctx.fillStyle = accent; rr(ctx, hl * 0.42, -hw * 0.95, 2, W * 0.95, 0.8); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 0.5;
      ctx.beginPath(); ctx.moveTo(hl * 0.35, -hw * 0.55); ctx.quadraticCurveTo(hl * 0.8, 0, hl * 0.35, hw * 0.55); ctx.stroke();
      mirrors(ctx, hl * 0.28, hw, color);
      lights(ctx, hl, hw, true);
    }
  }
}

function carSprite(spec, color, accent) {
  const key = spec.id + color + accent;
  let c = spriteCache.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = Math.ceil((spec.len + PAD * 2) * SS); c.height = Math.ceil((spec.wid + PAD * 2) * SS);
  const ctx = c.getContext('2d');
  ctx.scale(SS, SS); ctx.translate(spec.len / 2 + PAD, spec.wid / 2 + PAD);
  ctx.lineJoin = 'round';
  paintCar(ctx, spec, color, accent);
  spriteCache.set(key, c);
  return c;
}

function wheel(ctx, x, y, l, w, rot) {
  ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot);
  ctx.fillStyle = '#101010'; rr(ctx, -l / 2, -w / 2, l, w, Math.min(2, w / 3)); ctx.fill();
  ctx.fillStyle = '#2c2c2c';
  for (let k = -l / 2 + 1.5; k < l / 2 - 1; k += 2.4) ctx.fillRect(k, -w / 2, 1, w);
  ctx.fillStyle = '#8d939c'; ctx.fillRect(-l * 0.22, -w * 0.18, l * 0.44, w * 0.36);
  ctx.restore();
}

/** Solo carrozzeria (per le auto parcheggiate: molto più economico di drawCar). */
export function drawCarSprite(ctx, spec, color, x, y, a) {
  const sp = carSprite(spec, color, shade(color, -0.45));
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  ctx.fillStyle = 'rgba(0,0,0,0.3)'; rr(ctx, -spec.len / 2 + 3, -spec.wid / 2 + 4, spec.len, spec.wid, spec.wid * 0.35); ctx.fill();
  ctx.drawImage(sp, -spec.len / 2 - PAD, -spec.wid / 2 - PAD, spec.len + PAD * 2, spec.wid + PAD * 2);
  ctx.restore();
}

// colore leggibile sopra la livrea (numero di gara)
const inkCache = new Map();
function ink(color) {
  let v = inkCache.get(color);
  if (v) return v;
  const n = parseInt(color.slice(1), 16), lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  v = lum > 150 ? '#14161b' : '#ffffff';
  inkCache.set(color, v);
  return v;
}

/** Disegna un'auto vista dall'alto, muso verso +x. */
export function drawCar(ctx, spec, color, x, y, a, o = {}) {
  const L = spec.len, W = spec.wid, hl = L / 2, hw = W / 2, t = spec.type;
  const accent = o.accent || shade(color, -0.45);
  const alpha = o.alpha ?? 1;
  ctx.save();
  if (alpha !== 1) ctx.globalAlpha = alpha;
  if (!o.noShadow) {
    // ombra proiettata (luce dall'alto a sinistra, non ruota con l'auto)
    ctx.save(); ctx.translate(x + 4, y + 5); ctx.rotate(a);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    rr(ctx, -hl, -hw, L, W, W * 0.35); ctx.fill();
    ctx.restore();
  }
  ctx.translate(x, y); ctx.rotate(a);
  const open = t === 'formula' || t === 'kart' || t === 'buggy';
  const wl = open ? L * (t === 'kart' ? 0.24 : 0.22) : L * 0.21, ww = open ? W * (t === 'buggy' ? 0.3 : 0.26) : W * 0.2;
  const wxF = hl * (open ? 0.66 : 0.6), wxR = -hl * (open ? 0.64 : 0.6);
  const wy = open ? hw - ww * 0.5 : hw - ww * 0.38;
  const steerA = (o.steer || 0) * 0.42;
  for (const s of [-1, 1]) {
    wheel(ctx, wxF, s * wy, wl, ww, steerA);
    wheel(ctx, wxR, s * wy, wl * (t === 'formula' ? 1.15 : 1), ww * (t === 'formula' || t === 'buggy' ? 1.2 : 1), 0);
  }
  const sp = carSprite(spec, color, accent);
  ctx.drawImage(sp, -hl - PAD, -hw - PAD, L + PAD * 2, W + PAD * 2);
  if (o.num && t === 'formula') {
    ctx.save(); ctx.translate(hl * 0.58, 0); ctx.rotate(Math.PI / 2);
    ctx.fillStyle = ink(color); ctx.font = 'bold 4.6px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(o.num, 0, 0.3); ctx.restore();
  }
  if (o.brake) {
    ctx.globalAlpha = alpha * 0.9;
    ctx.fillStyle = '#ff2a2a';
    if (open) { rr(ctx, -hl - 1, -1.8, 2.5, 3.6, 0.8); ctx.fill(); }
    else for (const s of [-1, 1]) { rr(ctx, -hl - 0.2, s * hw * 0.62 - 2.2, 2.2, 4.4, 0.8); ctx.fill(); }
    ctx.globalAlpha = alpha * 0.35;
    for (const s of open ? [0] : [-1, 1]) { ctx.beginPath(); ctx.arc(-hl - 1, s * hw * 0.62, 4.5, 0, 7); ctx.fill(); }
  }
  ctx.restore();
}

export class Renderer {
  constructor(canvas) {
    this.c = canvas; this.ctx = canvas.getContext('2d');
    this.light = document.createElement('canvas'); this.lctx = this.light.getContext('2d');
    this.cam = { x: 0, y: 0, z: 1 };
    this.particles = []; this.skids = []; this.time = 0;
    this.quality = 'high'; this.shake = 0;
    this.sc = new Scenery(this); this.lightSpr = lightSprite();
    this.resize();
  }
  resize() {
    this.w = window.innerWidth; this.h = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 2 : 1);
    // tetto di pixel disegnati: su monitor 1440p/4K (o finestre molto grandi) si disegna a una risoluzione
    // un po' più bassa e il browser la ingrandisce, invece di riempire 4-8 milioni di pixel a ogni fotogramma
    const maxPx = this.quality === 'high' ? 2.4e6 : 1.2e6, px = this.w * this.h * dpr * dpr;
    if (px > maxPx) dpr *= Math.sqrt(maxPx / px);
    this.dpr = dpr;
    this.c.width = Math.round(this.w * dpr); this.c.height = Math.round(this.h * dpr);
    this.light.width = Math.ceil(this.w / 2); this.light.height = Math.ceil(this.h / 2);
    this.baseZoom = clamp(Math.sqrt(this.w * this.h) / 540, 0.75, 2.6);
  }
  setTrack(track) {
    this.track = track; this.theme = THEMES[track.theme];
    const p = new Path2D();
    track.s.forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y)));
    p.closePath();
    this.road = p;
    this.miniBg = null;
    this.skids = []; this.particles = [];
    this.sc.setTrack(track, this.theme);
    const b = track.bounds;
    this.mini = { minX: b.minX - 200, minY: b.minY - 200, w: b.maxX - b.minX + 400, h: b.maxY - b.minY + 400 };
  }
  snap(car) { this.cam.x = car.x; this.cam.y = car.y; this.cam.z = this.baseZoom * (this.track && this.track.real ? 0.82 : 1); }
  follow(car, dt) {
    // la camera guarda avanti nella direzione di marcia, senza superare ~1/3 dello schermo
    const look = 0.42, maxL = Math.min(this.w, this.h) / this.cam.z * 0.3;
    const tx = car.x + clamp(car.vx * look, -maxL, maxL), ty = car.y + clamp(car.vy * look, -maxL, maxL);
    const k = 1 - Math.exp(-dt * 4.5); // uguale a qualsiasi frequenza dello schermo
    this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k;
    const sp = Math.hypot(car.vx, car.vy);
    // circuiti reali: camera più alta per vedere arrivare le curve a 300 all'ora
    const tz = this.baseZoom * (this.track && this.track.real ? 0.82 : 1) * (1 - 0.2 * Math.min(1, sp / 650));
    this.cam.z += (tz - this.cam.z) * (1 - Math.exp(-dt * 1.5));
  }
  addShake(v) { this.shake = Math.min(14, this.shake + v); }

  // su mobile l'evento di resize dopo una rotazione può arrivare prima delle nuove misure:
  // controlliamo a ogni fotogramma e ridimensioniamo appena cambiano
  checkSize() {
    if (window.innerWidth !== this.w || window.innerHeight !== this.h) this.resize();
  }
  render(race, dt, focus) {
    this.checkSize();
    const ctx = this.ctx, tr = this.track, th = this.theme, cam = this.cam;
    this.time += dt;
    if (focus) this.follow(focus, dt);
    const z = cam.z, W = this.w, H = this.h, d = this.dpr;
    let sx = 0, sy = 0;
    if (this.shake > 0.2) { sx = (Math.random() - 0.5) * this.shake; sy = (Math.random() - 0.5) * this.shake; this.shake *= Math.pow(0.02, dt); }
    const ox = W / 2 - cam.x * z + sx, oy = H / 2 - cam.y * z + sy;
    this.tf = [d * z, d * ox, d * oy];
    ctx.setTransform(d * z, 0, 0, d * z, d * ox, d * oy);
    const x0 = cam.x - W / 2 / z - 30, y0 = cam.y - H / 2 / z - 30, x1 = cam.x + W / 2 / z + 30, y1 = cam.y + H / 2 / z + 30;
    this.view = { x0, y0, x1, y1 };
    const sc = this.sc;
    sc.ground(ctx);
    sc.drawTrack(ctx);
    this.drawSkids(ctx);
    this.drawItems(ctx);
    this.drawGrid(ctx, race);
    sc.lowPass(ctx, dt);

    if (dt > 0) { this.emit(race, dt); sc.emit(dt); this.updateParticles(dt); }
    this.drawParticles(ctx, 0);
    const gc = race.ghostCar;
    if (gc && gc.visible && race.ghost) {
      drawCar(ctx, specById(race.ghost.car), '#bfe9ff', gc.x, gc.y, gc.a, { alpha: 0.42, noShadow: true, accent: '#5aa9e6' });
    }
    // con un ponte: prima le auto a terra e sotto il ponte, poi l'impalcato, poi le auto che ci passano sopra
    const lev = tr.bridge ? tr.level : null;
    for (const car of race.cars) if (!lev || lev[car.seg] !== 2) this.car(ctx, car, race);
    if (lev) { sc.drawDeck(ctx); for (const car of race.cars) if (lev[car.seg] === 2) this.car(ctx, car, race); }
    sc.drawTunnel(ctx, focus, dt);
    sc.drawOverpass(ctx, focus, dt);
    this.drawParticles(ctx, 1);
    sc.tallPass(ctx, race);
    this.drawParticles(ctx, 2);
    sc.sky(ctx);
    if (th.night) this.drawNight(race);
    sc.weather(ctx);
    // vignetta
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const vg = ctx.createRadialGradient(this.c.width / 2, this.c.height / 2, Math.min(this.c.width, this.c.height) * 0.45, this.c.width / 2, this.c.height / 2, Math.max(this.c.width, this.c.height) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, th.ember ? 'rgba(90,10,0,0.45)' : 'rgba(0,0,0,0.35)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, this.c.width, this.c.height);
  }

  car(ctx, car, race) {
    if (!this.inView(car.x, car.y, 60)) return;
    const vf = car.vx * Math.cos(car.a) + car.vy * Math.sin(car.a);
    if (car.isPlayer && race.phase === 'countdown') {
      ctx.strokeStyle = `rgba(255,255,255,${0.5 + 0.4 * Math.sin(this.time * 8)})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(car.x, car.y, car.spec.len * 0.8, 0, 7); ctx.stroke();
    }
    drawCar(ctx, car.spec, car.color, car.x, car.y, car.a, {
      steer: car.inp.steer, brake: car.inp.brake > 0.1 && vf > 5, accent: car.accent, num: car.num,
    });
  }

  drawGrid(ctx, race) {
    if (race.mode === 'attract') return;
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3;
    for (const car of race.cars) {
      const sl = car.slot; if (!sl) continue;
      const p = this.track.s[sl.seg];
      ctx.save(); ctx.translate(p.x + p.nx * sl.lat, p.y + p.ny * sl.lat); ctx.rotate(p.h);
      ctx.beginPath(); ctx.moveTo(28, -18); ctx.lineTo(28, 18); ctx.moveTo(28, -18); ctx.lineTo(10, -18); ctx.moveTo(28, 18); ctx.lineTo(10, 18); ctx.stroke();
      ctx.restore();
    }
  }

  drawItems(ctx) {
    const t = this.time;
    for (const it of this.track.items) {
      if (!this.inView(it.x, it.y, 80)) continue;
      ctx.save(); ctx.translate(it.x, it.y);
      if (it.type === 'boost') {
        ctx.rotate(it.h);
        ctx.fillStyle = 'rgba(0,220,255,0.22)'; rr(ctx, -36, -24, 72, 48, 8); ctx.fill();
        ctx.strokeStyle = '#29e7ff'; ctx.lineWidth = 2; ctx.stroke();
        for (let k = 0; k < 3; k++) {
          const ph = (t * 3 - k * 0.33) % 1;
          ctx.strokeStyle = `rgba(120,245,255,${0.35 + 0.65 * (1 - ph)})`; ctx.lineWidth = 6;
          const xx = -18 + k * 16;
          ctx.beginPath(); ctx.moveTo(xx - 7, -14); ctx.lineTo(xx + 5, 0); ctx.lineTo(xx - 7, 14); ctx.stroke();
        }
      } else if (it.type === 'oil') {
        ctx.rotate(it.v * 6);
        ctx.fillStyle = 'rgba(10,10,14,0.85)';
        ctx.beginPath(); ctx.ellipse(0, 0, it.r, it.r * 0.7, 0, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.ellipse(it.r * 0.6, it.r * 0.3, it.r * 0.45, it.r * 0.35, 0.5, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(120,90,255,0.25)'; ctx.beginPath(); ctx.ellipse(-it.r * 0.2, -it.r * 0.15, it.r * 0.4, it.r * 0.18, 0.3, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(80,255,200,0.18)'; ctx.beginPath(); ctx.ellipse(it.r * 0.15, it.r * 0.2, it.r * 0.3, it.r * 0.12, -0.4, 0, 7); ctx.fill();
      } else if (it.type === 'mud') {
        ctx.rotate(it.v * 6);
        ctx.fillStyle = 'rgba(92,64,36,0.9)';
        ctx.beginPath(); ctx.ellipse(0, 0, it.r, it.r * 0.65, 0, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.ellipse(-it.r * 0.5, it.r * 0.3, it.r * 0.5, it.r * 0.4, 0, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(140,105,70,0.6)';
        ctx.beginPath(); ctx.ellipse(it.r * 0.2, -it.r * 0.15, it.r * 0.35, it.r * 0.15, 0.2, 0, 7); ctx.fill();
      } else if (it.type === 'rock') {
        ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.arc(5, 6, it.r, 0, 7); ctx.fill();
        this.blob(ctx, 0, 0, it.r, it.v, this.theme.ember ? '#4a3a35' : '#8a7a6a', this.theme.ember ? '#5f4b44' : '#a8977f');
      }
      ctx.restore();
    }
  }

  blob(ctx, x, y, r, v, c1, c2) {
    ctx.fillStyle = c1; ctx.beginPath();
    for (let k = 0; k < 7; k++) {
      const an = (k / 7) * Math.PI * 2 + v * 3, rad = r * (0.8 + 0.2 * Math.sin(v * 50 + k * 2.1));
      k ? ctx.lineTo(x + Math.cos(an) * rad, y + Math.sin(an) * rad) : ctx.moveTo(x + Math.cos(an) * rad, y + Math.sin(an) * rad);
    }
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = c2; ctx.beginPath(); ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.45, 0, 7); ctx.fill();
  }

  inView(x, y, r) { const v = this.view; return x + r > v.x0 && x - r < v.x1 && y + r > v.y0 && y - r < v.y1; }

  emit(race, dt) {
    const th = this.theme, P = this.particles;
    const hq = this.quality === 'high';
    for (const car of race.cars) {
      const sp = Math.hypot(car.vx, car.vy);
      const fx = Math.cos(car.a), fy = Math.sin(car.a);
      const rx = car.x - fx * car.spec.len * 0.35, ry = car.y - fy * car.spec.len * 0.35;
      const wy = car.spec.wid * 0.4;
      const lx = rx - fy * wy, ly = ry + fx * wy, qx = rx + fy * wy, qy = ry - fx * wy;
      const skidding = (car.slip > 95 && sp > 80) || (car.inp.handbrake && sp > 80) || (car.inp.brake > 0.5 && sp > 250 && car.onRoad);
      if (skidding && car.onRoad) {
        if (car.sk) this.pushSkid(car.sk[0], car.sk[1], lx, ly, car.sk[2], car.sk[3], qx, qy);
        car.sk = [lx, ly, qx, qy];
        if (hq && Math.random() < dt * 25) P.push({ x: rx, y: ry, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30, life: 0.8, max: 0.8, size: 10, grow: 30, color: th.night ? '#888' : '#ddd', alpha: 0.35 });
      } else car.sk = null;
      if (!car.onRoad && sp > 60 && Math.random() < dt * (hq ? 40 : 15)) {
        P.push({ x: rx, y: ry, vx: -car.vx * 0.15 + (Math.random() - 0.5) * 50, vy: -car.vy * 0.15 + (Math.random() - 0.5) * 50, life: 0.7, max: 0.7, size: 7, grow: 26, color: th.dust, alpha: 0.6 });
      }
      if (car.boost > 0 && Math.random() < dt * 60) {
        P.push({ x: car.x - fx * car.spec.len * 0.55, y: car.y - fy * car.spec.len * 0.55, vx: -fx * 120 + (Math.random() - 0.5) * 40, vy: -fy * 120 + (Math.random() - 0.5) * 40, life: 0.3, max: 0.3, size: 7, grow: -12, color: Math.random() < 0.5 ? '#ffd23f' : '#ff6a1a', alpha: 1, top: true });
      }
    }
    if (th.ember && Math.random() < dt * 8) {
      const v = this.view;
      P.push({ x: v.x0 + Math.random() * (v.x1 - v.x0), y: v.y0 + Math.random() * (v.y1 - v.y0), vx: (Math.random() - 0.5) * 20, vy: -30, life: 2, max: 2, size: 3, grow: 0, color: '#ff8a2a', alpha: 0.9, sky: true });
    }
    if (P.length > 500) P.splice(0, P.length - 500);
  }
  sparks(x, y, power) {
    const n = Math.min(14, 3 + power / 40);
    for (let i = 0; i < n; i++) {
      const an = Math.random() * Math.PI * 2, v = 80 + Math.random() * 200;
      this.particles.push({ x, y, vx: Math.cos(an) * v, vy: Math.sin(an) * v, life: 0.35, max: 0.35, size: 3, grow: -4, color: Math.random() < 0.5 ? '#ffe066' : '#ffffff', alpha: 1, top: true });
    }
  }
  puff(x, y, color, n = 10) {
    for (let i = 0; i < n; i++) {
      const an = Math.random() * Math.PI * 2, v = 30 + Math.random() * 80;
      this.particles.push({ x, y, vx: Math.cos(an) * v, vy: Math.sin(an) * v, life: 0.6, max: 0.6, size: 8, grow: 30, color, alpha: 0.7 });
    }
  }
  pushSkid(x1, y1, x2, y2, x3, y3, x4, y4) {
    if (Math.hypot(x2 - x1, y2 - y1) > 60) return;
    this.skids.push(x1, y1, x2, y2, x3, y3, x4, y4);
    if (this.skids.length > 8 * 1600) this.skids.splice(0, 8 * 200);
  }
  drawSkids(ctx) {
    const S = this.skids; if (!S.length) return;
    ctx.strokeStyle = this.theme.skid; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let i = 0; i < S.length; i += 8) {
      ctx.moveTo(S[i], S[i + 1]); ctx.lineTo(S[i + 2], S[i + 3]);
      ctx.moveTo(S[i + 4], S[i + 5]); ctx.lineTo(S[i + 6], S[i + 7]);
    }
    ctx.stroke();
  }
  updateParticles(dt) {
    const P = this.particles;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i];
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
      const dr = 1 - (p.drag ?? 2) * dt;
      p.vx *= dr; p.vy *= dr; p.size = Math.max(0.5, p.size + p.grow * dt);
      if (p.life <= 0) P.splice(i, 1);
    }
  }
  drawParticles(ctx, layer) {
    for (const p of this.particles) {
      if ((p.sky ? 2 : p.top ? 1 : 0) !== layer || !this.inView(p.x, p.y, p.size)) continue;
      ctx.globalAlpha = p.alpha * Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  drawNight(race) {
    const lc = this.lctx, L = this.light;
    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.globalCompositeOperation = 'source-over';
    lc.clearRect(0, 0, L.width, L.height);
    lc.fillStyle = 'rgba(4,8,30,0.74)'; lc.fillRect(0, 0, L.width, L.height);
    lc.globalCompositeOperation = 'destination-out';
    const [z, ox, oy] = this.tf, k = 0.5 / this.dpr;
    lc.setTransform(z * k, 0, 0, z * k, ox * k, oy * k);
    lc.globalAlpha = 0.85;
    for (const l of this.track.lights) {
      if (!this.inView(l.x, l.y, l.r)) continue;
      lc.drawImage(this.lightSpr, l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
    }
    lc.globalAlpha = 1;
    const cars = race.cars.slice();
    if (race.ghostCar && race.ghostCar.visible) cars.push(race.ghostCar);
    for (const c of cars) {
      if (!this.inView(c.x, c.y, 320)) continue;
      const fx = Math.cos(c.a), fy = Math.sin(c.a);
      const hx = c.x + fx * 14, hy = c.y + fy * 14;
      const g = lc.createRadialGradient(hx, hy, 0, hx, hy, 300);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      lc.fillStyle = g;
      lc.beginPath(); lc.moveTo(hx, hy);
      lc.arc(hx, hy, 300, c.a - 0.42, c.a + 0.42); lc.closePath(); lc.fill();
      const g2 = lc.createRadialGradient(c.x, c.y, 0, c.x, c.y, 60);
      g2.addColorStop(0, 'rgba(0,0,0,0.7)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
      lc.fillStyle = g2; lc.beginPath(); lc.arc(c.x, c.y, 60, 0, 7); lc.fill();
    }
    lc.globalCompositeOperation = 'source-over';
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(L, 0, 0, this.c.width, this.c.height);
    // luci di lampioni, finestre e insegne (bagliore additivo)
    ctx.setTransform(this.tf[0], 0, 0, this.tf[0], this.tf[1], this.tf[2]);
    this.sc.glow(ctx);
  }

  drawMinimap(mc, race) {
    const W = mc.canvas.width, H = mc.canvas.height, m = this.mini, tr = this.track;
    const sc = Math.min(W / m.w, H / m.h);
    const ox = (W - m.w * sc) / 2 - m.minX * sc, oy = (H - m.h * sc) / 2 - m.minY * sc;
    mc.setTransform(1, 0, 0, 1, 0, 0); mc.clearRect(0, 0, W, H);
    if (!this.miniBg || this.miniBg.width !== W || this.miniBg.height !== H) {
      const bg = document.createElement('canvas'); bg.width = W; bg.height = H;
      const g = bg.getContext('2d');
      g.setTransform(sc, 0, 0, sc, ox, oy); g.lineJoin = 'round';
      const k = Math.max(1, 1 / (sc * 8)); // tratto leggibile anche per i circuiti lunghi
      g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = tr.width * k + 140 * k; g.stroke(this.road);
      g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = tr.width * 0.8 * k; g.stroke(this.road);
      const s0 = tr.s[0];
      g.fillStyle = '#111'; g.fillRect(s0.x - 50 * k, s0.y - 50 * k, 100 * k, 100 * k);
      this.miniBg = bg;
    }
    mc.drawImage(this.miniBg, 0, 0);
    mc.setTransform(sc, 0, 0, sc, ox, oy);
    const dot = (x, y, r, col, stroke) => { mc.fillStyle = col; mc.beginPath(); mc.arc(x, y, r / sc, 0, 7); mc.fill(); if (stroke) { mc.strokeStyle = '#000'; mc.lineWidth = 1.5 / sc; mc.stroke(); } };
    if (race.ghostCar && race.ghostCar.visible) dot(race.ghostCar.x, race.ghostCar.y, 3.5, 'rgba(190,233,255,0.8)');
    for (const c of race.cars) if (!c.isPlayer) dot(c.x, c.y, 3.5, c.color, true);
    if (race.player) dot(race.player.x, race.player.y, 5, '#ff2d55', true);
  }
}

export function drawDeco(ctx, d, t, R) {
  ctx.save(); ctx.translate(d.x, d.y);
  const r = d.r;
  switch (d.type) {
    case 'tree': {
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(r * 0.25, r * 0.3, r, 0, 7); ctx.fill();
      const c = d.v < 0.5 ? ['#2f6d2a', '#3d8a34', '#55a847'] : ['#285e2a', '#367a35', '#4c9a46'];
      ctx.fillStyle = c[0]; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
      ctx.fillStyle = c[1];
      for (let k = 0; k < 5; k++) { const an = k * 1.25 + d.rot; ctx.beginPath(); ctx.arc(Math.cos(an) * r * 0.45, Math.sin(an) * r * 0.45, r * 0.5, 0, 7); ctx.fill(); }
      ctx.fillStyle = c[2]; ctx.beginPath(); ctx.arc(-r * 0.25, -r * 0.25, r * 0.38, 0, 7); ctx.fill();
      break;
    }
    case 'palm': {
      ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.arc(r * 0.4, r * 0.45, r * 0.8, 0, 7); ctx.fill();
      ctx.rotate(d.rot);
      for (let k = 0; k < 7; k++) {
        ctx.save(); ctx.rotate((k / 7) * Math.PI * 2);
        ctx.fillStyle = k % 2 ? '#2e8b3a' : '#3fa34a';
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(r * 0.5, -r * 0.3, r, 0); ctx.quadraticCurveTo(r * 0.5, r * 0.3, 0, 0); ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = '#8a5a2b'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.fill();
      break;
    }
    case 'umbrella': {
      if (!d.ns) { ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.arc(5, 6, r, 0, 7); ctx.fill(); }
      const cols = [['#ff595e', '#fff'], ['#1982c4', '#fff'], ['#ffca3a', '#ff595e'], ['#8ac926', '#fff']][Math.floor(d.v * 4)];
      for (let k = 0; k < 8; k++) {
        ctx.fillStyle = cols[k % 2]; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, d.rot + (k * Math.PI) / 4, d.rot + ((k + 1) * Math.PI) / 4); ctx.fill();
      }
      break;
    }
    case 'towel': {
      ctx.rotate(d.rot);
      ctx.fillStyle = ['#ff7eb6', '#4cc9f0', '#f8961e', '#90be6d'][Math.floor(d.v * 4)];
      ctx.fillRect(-r, -r * 0.55, r * 2, r * 1.1);
      ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.fillRect(-r, -r * 0.2, r * 2, r * 0.18); ctx.fillRect(-r, r * 0.15, r * 2, r * 0.12);
      break;
    }
    case 'rock': case 'darkrock': case 'snowrock': {
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.beginPath(); ctx.arc(4, 5, r, 0, 7); ctx.fill();
      const c = d.type === 'rock' ? ['#9b8b78', '#b8a892'] : d.type === 'darkrock' ? ['#2a201d', '#4a3a33'] : ['#8796a3', '#ffffff'];
      R.blob(ctx, 0, 0, r, d.v, c[0], c[1]);
      break;
    }
    case 'cactus': {
      if (!d.ns) { ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.arc(4, 5, r * 0.8, 0, 7); ctx.fill(); }
      ctx.rotate(d.rot);
      ctx.fillStyle = '#3f7d3a'; ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, 7); ctx.fill();
      ctx.fillRect(-r, -r * 0.18, r * 2, r * 0.36);
      ctx.beginPath(); ctx.arc(-r, 0, r * 0.18, 0, 7); ctx.arc(r, 0, r * 0.18, 0, 7); ctx.fill();
      ctx.fillStyle = '#5aa352'; ctx.beginPath(); ctx.arc(-r * 0.12, -r * 0.12, r * 0.25, 0, 7); ctx.fill();
      if (d.v > 0.6) { ctx.fillStyle = '#ff5d8f'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, 7); ctx.fill(); }
      break;
    }
    case 'drybush': case 'bush': {
      const c = d.type === 'bush' ? ['#2e6b28', '#46913a'] : ['#8a6a3a', '#a8844a'];
      ctx.fillStyle = c[0];
      for (let k = 0; k < 5; k++) { const an = k * 1.3 + d.rot; ctx.beginPath(); ctx.arc(Math.cos(an) * r * 0.45, Math.sin(an) * r * 0.45, r * 0.55, 0, 7); ctx.fill(); }
      ctx.fillStyle = c[1]; ctx.beginPath(); ctx.arc(-r * 0.2, -r * 0.2, r * 0.4, 0, 7); ctx.fill();
      break;
    }
    case 'log': {
      ctx.rotate(d.rot);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-r + 3, -6 + 4, r * 2, 14);
      ctx.fillStyle = '#7a4e2a'; ctx.fillRect(-r, -7, r * 2, 14);
      ctx.fillStyle = '#c49a6c'; ctx.beginPath(); ctx.ellipse(r, 0, 4, 7, 0, 0, 7); ctx.fill();
      break;
    }
    case 'pine': {
      ctx.fillStyle = 'rgba(40,60,90,0.2)'; ctx.beginPath(); ctx.arc(r * 0.3, r * 0.35, r, 0, 7); ctx.fill();
      ctx.rotate(d.rot);
      const layers = [[1, '#2d5a3d'], [0.7, '#3b7350'], [0.4, '#4d8a62']];
      for (const [k, c] of layers) {
        ctx.fillStyle = c; ctx.beginPath();
        for (let i = 0; i < 16; i++) { const an = (i / 16) * Math.PI * 2, rad = r * k * (i % 2 ? 0.62 : 1); i ? ctx.lineTo(Math.cos(an) * rad, Math.sin(an) * rad) : ctx.moveTo(Math.cos(an) * rad, Math.sin(an) * rad); }
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (let i = 0; i < 8; i++) { const an = (i / 8) * Math.PI * 2 + 0.2; ctx.beginPath(); ctx.arc(Math.cos(an) * r * 0.55, Math.sin(an) * r * 0.55, r * 0.14, 0, 7); ctx.fill(); }
      ctx.beginPath(); ctx.arc(0, 0, r * 0.16, 0, 7); ctx.fill();
      break;
    }
    case 'snowman': {
      ctx.fillStyle = 'rgba(40,60,90,0.2)'; ctx.beginPath(); ctx.arc(4, 5, r, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
      ctx.strokeStyle = '#c9d6e0'; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, r * 0.6, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ff7f11'; ctx.beginPath(); ctx.moveTo(0, -2); ctx.lineTo(r * 0.9, 0); ctx.lineTo(0, 2); ctx.fill();
      ctx.fillStyle = '#d62828'; ctx.fillRect(-r * 0.7, r * 0.5, r * 1.4, 3);
      break;
    }
    case 'building': {
      ctx.rotate(d.rot);
      const w = d.w, h = d.h;
      ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.fillRect(-w / 2 + 12, -h / 2 + 14, w, h);
      const c = ['#5c6270', '#6b5d58', '#4f5d6b', '#666a5c'][Math.floor(d.v * 4)];
      ctx.fillStyle = c; ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.fillStyle = shade(c, 0.12); ctx.fillRect(-w / 2 + 6, -h / 2 + 6, w - 12, h - 12);
      ctx.fillStyle = shade(c, -0.25);
      ctx.fillRect(-w / 4, -h / 4, 14, 10); ctx.fillRect(w / 6, h / 8, 18, 12);
      if (d.v > 0.5) { ctx.fillStyle = '#2b2f36'; ctx.beginPath(); ctx.arc(w / 4, -h / 4, 7, 0, 7); ctx.fill(); }
      break;
    }
    case 'lamp': {
      ctx.fillStyle = '#2b2d33'; ctx.beginPath(); ctx.arc(0, 0, 4, 0, 7); ctx.fill();
      ctx.save(); ctx.rotate(d.rot); ctx.fillStyle = '#4a4d55'; ctx.fillRect(-2, 0, 4, -d.side * 34 * -1); ctx.restore();
      ctx.fillStyle = '#ffd98a'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, 7); ctx.fill();
      break;
    }
    case 'tires': {
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.arc(3, 4, r, 0, 7); ctx.fill();
      ctx.fillStyle = '#1b1b1b'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
      ctx.fillStyle = d.v > 0.5 ? '#e63946' : '#f1faee'; ctx.beginPath(); ctx.arc(0, 0, r * 0.62, 0, 7); ctx.fill();
      ctx.fillStyle = '#1b1b1b'; ctx.beginPath(); ctx.arc(0, 0, r * 0.35, 0, 7); ctx.fill();
      break;
    }
    case 'stand': {
      ctx.rotate(d.rot);
      const w = d.w, h = d.h, sgn = d.side;
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(-w / 2 + 8, -h / 2 + 10, w, h);
      ctx.fillStyle = '#9aa3ad'; ctx.fillRect(-w / 2, -h / 2, w, h);
      const r2 = rng(Math.floor(d.v * 1e6));
      const cols = ['#e63946', '#f1faee', '#a8dadc', '#ffb703', '#457b9d', '#2a9d8f', '#ff7eb6'];
      for (let row = 0; row < 4; row++) {
        const yy = -h / 2 + 8 + row * 15;
        ctx.fillStyle = shade('#9aa3ad', -0.1 - row * 0.05); ctx.fillRect(-w / 2 + 3, yy - 6, w - 6, 13);
        for (let x = -w / 2 + 8; x < w / 2 - 6; x += 8) {
          if (r2() < 0.8) {
            const bob = Math.sin(t * 6 + x * 0.3 + row) > 0.85 ? -2 : 0;
            ctx.fillStyle = cols[Math.floor(r2() * cols.length)]; ctx.beginPath(); ctx.arc(x, yy + bob, 3.2, 0, 7); ctx.fill();
          }
        }
      }
      ctx.fillStyle = '#d62828'; ctx.fillRect(-w / 2, sgn > 0 ? -h / 2 - 4 : h / 2, w, 4);
      break;
    }
    case 'flag': {
      ctx.fillStyle = '#ddd'; ctx.beginPath(); ctx.arc(0, 0, 3, 0, 7); ctx.fill();
      ctx.rotate(-0.6 + Math.sin(t * 3 + d.v * 10) * 0.15);
      ctx.fillStyle = ['#e63946', '#ffb703', '#2a9d8f'][Math.floor(d.v * 3)];
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(14, -6 + Math.sin(t * 8 + d.v * 9) * 4, 30, 0); ctx.lineTo(30, 14); ctx.quadraticCurveTo(14, 8, 0, 14); ctx.fill();
      break;
    }
    case 'container': {
      ctx.rotate(d.rot);
      const w = d.w * 1.5, h = d.h * 1.1;
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(-w / 2 + 8, -h / 2 + 9, w, h);
      const c = ['#c0392b', '#2471a3', '#d68910', '#1e8449', '#7d3c98'][Math.floor(d.v * 5)];
      ctx.fillStyle = c; ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.strokeStyle = shade(c, -0.25); ctx.lineWidth = 2;
      for (let x = -w / 2 + 6; x < w / 2; x += 7) { ctx.beginPath(); ctx.moveTo(x, -h / 2 + 2); ctx.lineTo(x, h / 2 - 2); ctx.stroke(); }
      break;
    }
    case 'barrel': {
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.beginPath(); ctx.arc(3, 4, r, 0, 7); ctx.fill();
      ctx.fillStyle = d.v > 0.5 ? '#1f6fb2' : '#e2a72e'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(0, 0, r * 0.65, 0, 7); ctx.stroke();
      break;
    }
    case 'crate': {
      ctx.rotate(d.rot);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(-r + 4, -r + 5, r * 2, r * 2);
      ctx.fillStyle = '#b07a3f'; ctx.fillRect(-r, -r, r * 2, r * 2);
      ctx.strokeStyle = '#7a5025'; ctx.lineWidth = 2; ctx.strokeRect(-r + 2, -r + 2, r * 2 - 4, r * 2 - 4);
      ctx.beginPath(); ctx.moveTo(-r + 2, -r + 2); ctx.lineTo(r - 2, r - 2); ctx.stroke();
      break;
    }
    case 'lava': {
      ctx.rotate(d.rot);
      const pulse = 0.85 + 0.15 * Math.sin(t * 2 + d.v * 20);
      ctx.fillStyle = '#2a1410'; ctx.beginPath(); ctx.ellipse(0, 0, r * 1.15, r * 0.85, 0, 0, 7); ctx.fill();
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, '#ffd23f'); g.addColorStop(0.5, '#ff7b1a'); g.addColorStop(1, '#b3200a');
      ctx.fillStyle = g; ctx.globalAlpha = pulse;
      ctx.beginPath(); ctx.ellipse(0, 0, r, r * 0.72, 0, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#3a1a12'; ctx.beginPath(); ctx.ellipse(r * 0.3, -r * 0.1, r * 0.18, r * 0.1, 0.4, 0, 7); ctx.fill();
      break;
    }
    case 'vent': {
      ctx.fillStyle = '#241a17'; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill();
      ctx.fillStyle = `rgba(255,120,30,${0.5 + 0.4 * Math.sin(t * 4 + d.v * 10)})`; ctx.beginPath(); ctx.arc(0, 0, r * 0.45, 0, 7); ctx.fill();
      break;
    }
  }
  ctx.restore();
}

/** Anteprima del circuito per le schede del menu. */
export function drawTrackPreview(canvas, track) {
  const ctx = canvas.getContext('2d'), th = THEMES[track.theme];
  const W = canvas.width, H = canvas.height, b = track.bounds, m = 260;
  const sc = Math.min(W / (b.maxX - b.minX + 2 * m), H / (b.maxY - b.minY + 2 * m));
  ctx.fillStyle = th.ground[0]; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate((W - (b.maxX - b.minX) * sc) / 2 - b.minX * sc, (H - (b.maxY - b.minY) * sc) / 2 - b.minY * sc);
  ctx.scale(sc, sc);
  const scn = track.scene;
  if (scn) {
    const AC = { sea: '#2fa8d4', harbor: '#1f5a70', lake: '#2b6f98', oasis: '#1f9db3', ice: '#cdeaf6', park: '#2f5a32', parking: '#5a5e64' };
    for (const a of scn.areas) {
      ctx.fillStyle = AC[a.kind] || 'rgba(0,0,0,0.2)'; ctx.beginPath();
      for (let i = 0; i < a.pts.length; i += 2) i ? ctx.lineTo(a.pts[i], a.pts[i + 1]) : ctx.moveTo(a.pts[i], a.pts[i + 1]);
      ctx.closePath(); ctx.fill();
    }
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const r of scn.rivers) {
      ctx.strokeStyle = { lava: '#ff5a10', creek: '#3b88b5', wash: '#c38d58', rail: '#6b6660' }[r.kind]; ctx.lineWidth = r.w * 1.6; ctx.beginPath();
      for (let i = 0; i < r.pts.length; i += 2) i ? ctx.lineTo(r.pts[i], r.pts[i + 1]) : ctx.moveTo(r.pts[i], r.pts[i + 1]);
      ctx.stroke();
    }
    for (const p of scn.props) {
      if (p.pts) { ctx.fillStyle = '#b8653a'; ctx.beginPath(); for (let i = 0; i < p.pts.length; i += 2) i ? ctx.lineTo(p.pts[i], p.pts[i + 1]) : ctx.moveTo(p.pts[i], p.pts[i + 1]); ctx.fill(); }
      else if (p.type === 'cone') { ctx.fillStyle = '#3a2a24'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); ctx.fillStyle = '#ff7b1a'; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.22, 0, 7); ctx.fill(); }
      else if (p.type === 'box') {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = { building: '#596172', container: ['#c0392b', '#2471a3', '#d68910', '#1e8449'][Math.floor(p.v * 4)], warehouse: '#9aa3ab', chalet: '#8a5a3a', cabin: '#7a4e2a', tower: '#e63946' }[p.kind];
        ctx.fillRect(-p.w / 2, -p.l / 2, p.w, p.l); ctx.restore();
      } else if (p.type === 'ship') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = '#22303f'; ctx.fillRect(-p.len / 2, -p.wid / 2, p.len, p.wid); ctx.restore(); }
    }
  }
  for (const d of track.decos) {
    if (d.type === 'lamp' || d.type === 'tires' || d.type === 'flag' || d.type === 'flowers') continue;
    ctx.fillStyle = { tree: '#2f6d2a', palm: '#3fa34a', pine: '#2d5a3d', building: '#5c6270', container: '#c0392b', lava: '#ff7b1a', cactus: '#3f7d3a', stand: '#9aa3ad' }[d.type] || 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.arc(d.x, d.y, d.w ? d.w * 0.5 : d.r, 0, 7); ctx.fill();
  }
  const p = new Path2D();
  track.s.forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y))); p.closePath();
  ctx.lineJoin = 'round';
  // i circuiti reali sono lunghi: tratto un po' più spesso perché si legga anche in piccolo
  const k = th.gp ? Math.max(1, 1.6 / (sc * 40)) : 1, wd = th.gp ? track.halfW + 50 : track.wallDist;
  ctx.strokeStyle = th.wall[0]; ctx.lineWidth = (wd * 2 + 20) * k; ctx.stroke(p);
  ctx.strokeStyle = th.runoff; ctx.lineWidth = wd * 2 * k; ctx.stroke(p);
  ctx.strokeStyle = th.kerb ? th.kerb[0] : th.edge; ctx.lineWidth = (track.width + 30) * k; ctx.stroke(p);
  ctx.strokeStyle = th.road; ctx.lineWidth = track.width * k; ctx.stroke(p);
  const s0 = track.s[0];
  ctx.save(); ctx.translate(s0.x, s0.y); ctx.rotate(s0.h);
  ctx.scale(k, k);
  ctx.fillStyle = '#fff'; ctx.fillRect(-25, -track.width / 2, 50, track.width);
  ctx.fillStyle = '#111'; for (let q = 0; q < 4; q++) ctx.fillRect(-25 + (q % 2) * 25, -track.width / 2 + q * track.width / 4, 25, track.width / 4);
  ctx.restore();
  ctx.restore();
  if (th.night) { ctx.fillStyle = 'rgba(5,10,40,0.35)'; ctx.fillRect(0, 0, W, H); }
}
