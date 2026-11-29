import { THEMES } from './tracks.js';
import { rng, clamp } from './util.js';
import { getCar } from './cars.js';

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

function cabin(ctx, x0, x1, hw, color) {
  const len = x1 - x0;
  ctx.fillStyle = '#16202c';
  rr(ctx, x0, -hw, len, hw * 2, 4); ctx.fill();
  ctx.fillStyle = 'rgba(150,200,255,0.35)';
  ctx.fillRect(x1 - len * 0.22, -hw * 0.8, len * 0.08, hw * 1.6);
  ctx.fillStyle = shade(color, 0.12);
  rr(ctx, x0 + len * 0.16, -hw * 0.88, len * 0.56, hw * 1.76, 3); ctx.fill();
}

/** Disegna un'auto vista dall'alto, muso verso +x. */
export function drawCar(ctx, spec, color, x, y, a, o = {}) {
  const L = spec.len, W = spec.wid, hl = L / 2, hw = W / 2, t = spec.type;
  const accent = o.accent || shade(color, -0.45);
  ctx.save();
  ctx.translate(x, y); ctx.rotate(a);
  if (o.alpha != null) ctx.globalAlpha = o.alpha;
  if (!o.noShadow) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    rr(ctx, -hl + 3, -hw + 4, L, W, W * 0.3); ctx.fill();
  }
  const open = t === 'formula' || t === 'kart' || t === 'buggy';
  const wl = open ? L * 0.24 : L * 0.2, ww = open ? W * 0.3 : W * 0.2;
  const wxF = hl * (open ? 0.64 : 0.58), wxR = -hl * (open ? 0.62 : 0.58);
  const wy = open ? hw - ww * 0.45 : hw - ww * 0.55;
  const steerA = (o.steer || 0) * 0.45;
  ctx.fillStyle = '#121212';
  for (const sy of [-1, 1]) {
    ctx.save(); ctx.translate(wxF, sy * wy); ctx.rotate(steerA); ctx.fillRect(-wl / 2, -ww / 2, wl, ww); ctx.restore();
    ctx.fillRect(wxR - wl / 2, sy * wy - ww / 2, wl * (t === 'formula' ? 1.15 : 1), ww * (t === 'formula' ? 1.15 : 1));
  }
  const body = color, dark = shade(color, -0.3);
  switch (t) {
    case 'formula': {
      ctx.fillStyle = body;
      rr(ctx, -hl * 0.62, -hw * 0.6, hl * 0.9, hw * 1.2, 4); ctx.fill(); // pance
      rr(ctx, -hl * 0.8, -W * 0.14, L * 0.92, W * 0.28, 5); ctx.fill(); // muso
      ctx.fillStyle = accent;
      ctx.fillRect(hl * 0.8, -hw * 0.98, 5, W * 0.98);
      ctx.fillRect(-hl - 1, -hw * 0.9, 7, hw * 1.8);
      ctx.fillStyle = '#111'; rr(ctx, -hl * 0.32, -W * 0.13, L * 0.22, W * 0.26, 4); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-hl * 0.18, 0, W * 0.15, 0, 7); ctx.fill();
      ctx.fillStyle = accent; ctx.fillRect(-hl * 0.18, -W * 0.15, W * 0.15, W * 0.3);
      break;
    }
    case 'kart': {
      ctx.fillStyle = '#2a2a2a'; rr(ctx, -hl * 0.8, -hw * 0.62, L * 0.8, hw * 1.24, 3); ctx.fill();
      ctx.fillStyle = body;
      rr(ctx, hl * 0.42, -hw * 0.55, hl * 0.6, hw * 1.1, 5); ctx.fill();
      rr(ctx, -hl * 0.5, -hw * 0.78, L * 0.6, hw * 0.34, 3); ctx.fill();
      rr(ctx, -hl * 0.5, hw * 0.44, L * 0.6, hw * 0.34, 3); ctx.fill();
      ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(-hl * 0.15, 0, W * 0.26, 0, 7); ctx.fill();
      ctx.fillStyle = '#16202c'; ctx.fillRect(-hl * 0.02, -W * 0.15, W * 0.12, W * 0.3);
      break;
    }
    case 'buggy': {
      ctx.fillStyle = body; rr(ctx, -hl * 0.72, -hw * 0.6, L * 0.92, hw * 1.2, 7); ctx.fill();
      ctx.fillStyle = dark; rr(ctx, hl * 0.35, -hw * 0.45, hl * 0.45, hw * 0.9, 4); ctx.fill();
      ctx.strokeStyle = '#222'; ctx.lineWidth = 2.4;
      ctx.strokeRect(-hl * 0.5, -hw * 0.55, hl * 0.85, hw * 1.1);
      ctx.beginPath(); ctx.moveTo(-hl * 0.5, -hw * 0.55); ctx.lineTo(hl * 0.35, hw * 0.55); ctx.moveTo(-hl * 0.5, hw * 0.55); ctx.lineTo(hl * 0.35, -hw * 0.55); ctx.stroke();
      ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(-hl * 0.08, 0, W * 0.17, 0, 7); ctx.fill();
      break;
    }
    case 'van': {
      ctx.fillStyle = body; rr(ctx, -hl, -hw, L, W, 4); ctx.fill();
      ctx.fillStyle = shade(color, -0.08); rr(ctx, -hl * 0.94, -hw * 0.84, L * 0.74, hw * 1.68, 3); ctx.fill();
      ctx.fillStyle = '#16202c'; rr(ctx, hl * 0.52, -hw * 0.82, hl * 0.22, hw * 1.64, 3); ctx.fill();
      ctx.fillStyle = shade(color, 0.1); ctx.fillRect(hl * 0.74, -hw * 0.82, hl * 0.18, hw * 1.64);
      // insegna pizza
      ctx.fillStyle = accent; ctx.beginPath(); ctx.arc(-hl * 0.25, 0, hw * 0.62, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffcf6b'; ctx.beginPath(); ctx.arc(-hl * 0.25, 0, hw * 0.48, 0, 7); ctx.fill();
      ctx.fillStyle = '#d62828';
      for (let k = 0; k < 5; k++) { const an = k * 1.26; ctx.beginPath(); ctx.arc(-hl * 0.25 + Math.cos(an) * hw * 0.26, Math.sin(an) * hw * 0.26, 2.2, 0, 7); ctx.fill(); }
      break;
    }
    case '4x4': {
      ctx.fillStyle = body; rr(ctx, -hl, -hw, L, W, 5); ctx.fill();
      ctx.fillStyle = dark; rr(ctx, -hl * 0.92, -hw * 0.78, hl * 0.8, hw * 1.56, 2); ctx.fill();
      ctx.strokeStyle = shade(color, -0.5); ctx.lineWidth = 1.5;
      for (let k = 1; k < 4; k++) { const xx = -hl * 0.92 + (hl * 0.8 * k) / 4; ctx.beginPath(); ctx.moveTo(xx, -hw * 0.7); ctx.lineTo(xx, hw * 0.7); ctx.stroke(); }
      cabin(ctx, -hl * 0.08, hl * 0.42, hw * 0.82, color);
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(hl * 0.02, -hw * 0.6, 3, hw * 1.2);
      break;
    }
    case 'muscle': {
      ctx.fillStyle = body; rr(ctx, -hl, -hw, L, W, 6); ctx.fill();
      ctx.fillStyle = accent; ctx.fillRect(-hl, -4.5, L, 3); ctx.fillRect(-hl, 1.5, L, 3);
      cabin(ctx, -hl * 0.45, hl * 0.12, hw * 0.8, color);
      ctx.fillStyle = '#1a1a1a'; rr(ctx, hl * 0.3, -3, hl * 0.3, 6, 2); ctx.fill();
      break;
    }
    case 'gt': {
      ctx.fillStyle = body; rr(ctx, -hl, -hw, L, W, 9); ctx.fill();
      ctx.fillStyle = dark; ctx.fillRect(-hl + 1, -hw * 0.9, 4, hw * 1.8);
      cabin(ctx, -hl * 0.42, hl * 0.16, hw * 0.74, color);
      ctx.fillStyle = accent; ctx.fillRect(hl * 0.2, -1.5, hl * 0.75, 3);
      break;
    }
    default: { // hatch
      ctx.fillStyle = body; rr(ctx, -hl, -hw, L, W, 7); ctx.fill();
      cabin(ctx, -hl * 0.78, hl * 0.32, hw * 0.82, color);
      ctx.fillStyle = accent; ctx.fillRect(hl * 0.45, -hw, 3, W);
    }
  }
  if (!open) {
    ctx.fillStyle = '#fff6c8';
    ctx.fillRect(hl - 3, -hw + 2, 3, 4); ctx.fillRect(hl - 3, hw - 6, 3, 4);
    ctx.fillStyle = o.brake ? '#ff2a2a' : '#7a1010';
    ctx.fillRect(-hl, -hw + 2, 2.5, 4); ctx.fillRect(-hl, hw - 6, 2.5, 4);
  } else if (o.brake) {
    ctx.fillStyle = '#ff2a2a'; ctx.fillRect(-hl - 1, -2, 3, 4);
  }
  ctx.restore();
}

function makeGroundPattern(ctx, theme, seed) {
  const S = 256;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = theme.ground[0]; g.fillRect(0, 0, S, S);
  const r = rng(seed);
  for (let i = 0; i < 16; i++) {
    const x = r() * S, y = r() * S, rad = 20 + r() * 50;
    g.fillStyle = theme.ground[1 + (i % 2)]; g.globalAlpha = 0.35;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { g.beginPath(); g.arc(x + ox, y + oy, rad, 0, 7); g.fill(); }
  }
  for (let i = 0; i < 1100; i++) {
    g.globalAlpha = 0.35 + r() * 0.5;
    g.fillStyle = theme.ground[1 + (i % 2)];
    const s = 1 + r() * 2.5; g.fillRect(r() * S, r() * S, s, s);
  }
  g.globalAlpha = 1;
  return ctx.createPattern(c, 'repeat');
}

function offsetPaths(track, side) {
  const s = track.s, N = track.N, d = track.wallDist * side;
  const paths = [];
  let cur = null;
  let start = 0;
  for (let i = 0; i < N; i++) if (track.open[i]) { start = i; break; }
  for (let c = 0; c <= N; c++) {
    const i = (start + c) % N;
    if (track.open[i]) { if (cur) { paths.push(cur); cur = null; } continue; }
    const p = s[i];
    if (!cur) { cur = new Path2D(); cur.moveTo(p.x + p.nx * d, p.y + p.ny * d); }
    else cur.lineTo(p.x + p.nx * d, p.y + p.ny * d);
  }
  if (cur) { if (!track.open.some((v) => v)) cur.closePath(); paths.push(cur); }
  return paths;
}

export class Renderer {
  constructor(canvas) {
    this.c = canvas; this.ctx = canvas.getContext('2d');
    this.light = document.createElement('canvas'); this.lctx = this.light.getContext('2d');
    this.cam = { x: 0, y: 0, z: 1 };
    this.particles = []; this.skids = []; this.time = 0;
    this.quality = 'high'; this.shake = 0;
    this.resize();
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 2 : 1);
    this.dpr = dpr; this.w = window.innerWidth; this.h = window.innerHeight;
    this.c.width = Math.round(this.w * dpr); this.c.height = Math.round(this.h * dpr);
    this.c.style.width = this.w + 'px'; this.c.style.height = this.h + 'px';
    this.light.width = Math.ceil(this.w / 2); this.light.height = Math.ceil(this.h / 2);
    this.baseZoom = clamp(Math.sqrt(this.w * this.h) / 880, 0.5, 1.7);
  }
  setTrack(track) {
    this.track = track; this.theme = THEMES[track.theme];
    this.pattern = makeGroundPattern(this.ctx, this.theme, 11);
    const p = new Path2D();
    track.s.forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y)));
    p.closePath();
    this.road = p;
    this.walls = [...offsetPaths(track, 1), ...offsetPaths(track, -1)];
    this.skids = []; this.particles = [];
    const b = track.bounds;
    this.mini = { minX: b.minX - 200, minY: b.minY - 200, w: b.maxX - b.minX + 400, h: b.maxY - b.minY + 400 };
  }
  snap(car) { this.cam.x = car.x; this.cam.y = car.y; this.cam.z = this.baseZoom; }
  follow(car, dt) {
    const look = 0.32;
    const tx = car.x + clamp(car.vx * look, -260, 260), ty = car.y + clamp(car.vy * look, -260, 260);
    const k = Math.min(1, dt * 4.5);
    this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k;
    const sp = Math.hypot(car.vx, car.vy);
    const tz = this.baseZoom * (1 - 0.16 * Math.min(1, sp / 650));
    this.cam.z += (tz - this.cam.z) * Math.min(1, dt * 1.5);
  }
  addShake(v) { this.shake = Math.min(14, this.shake + v); }

  render(race, dt, focus) {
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
    ctx.fillStyle = this.pattern; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);

    this.drawTrack(ctx);
    this.drawSkids(ctx);
    this.drawItems(ctx);
    this.drawGrid(ctx, race);
    this.drawDecos(ctx, false);

    if (dt > 0) { this.emit(race, dt); this.updateParticles(dt); }
    this.drawParticles(ctx, false);
    const gc = race.ghostCar;
    if (gc && gc.visible && race.ghost) {
      drawCar(ctx, getCar(race.ghost.car), '#bfe9ff', gc.x, gc.y, gc.a, { alpha: 0.42, noShadow: true, accent: '#5aa9e6' });
    }
    for (const car of race.cars) {
      const vf = car.vx * Math.cos(car.a) + car.vy * Math.sin(car.a);
      if (car.isPlayer && race.phase === 'countdown') {
        ctx.strokeStyle = `rgba(255,255,255,${0.5 + 0.4 * Math.sin(this.time * 8)})`; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(car.x, car.y, car.spec.len * 0.8, 0, 7); ctx.stroke();
      }
      drawCar(ctx, car.spec, car.color, car.x, car.y, car.a, {
        steer: car.inp.steer, brake: car.inp.brake > 0.1 && vf > 5, accent: car.accent,
      });
    }
    this.drawParticles(ctx, true);
    this.drawDecos(ctx, true);
    if (th.night) this.drawNight(race);
    // vignetta
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const vg = ctx.createRadialGradient(this.c.width / 2, this.c.height / 2, Math.min(this.c.width, this.c.height) * 0.45, this.c.width / 2, this.c.height / 2, Math.max(this.c.width, this.c.height) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, th.ember ? 'rgba(90,10,0,0.45)' : 'rgba(0,0,0,0.35)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, this.c.width, this.c.height);
  }

  drawTrack(ctx) {
    const tr = this.track, th = this.theme, W = tr.width;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = th.runoff; ctx.lineWidth = tr.wallDist * 2; ctx.stroke(this.road);
    if (th.kerb) {
      ctx.lineWidth = W + 18; ctx.strokeStyle = th.kerb[0]; ctx.stroke(this.road);
      ctx.setLineDash([20, 20]); ctx.strokeStyle = th.kerb[1]; ctx.stroke(this.road); ctx.setLineDash([]);
    } else {
      ctx.lineWidth = W + 12; ctx.strokeStyle = th.edge; ctx.stroke(this.road);
    }
    ctx.lineWidth = W; ctx.strokeStyle = th.road; ctx.stroke(this.road);
    if (th.kerb) { ctx.lineWidth = W - 10; ctx.strokeStyle = th.edge; ctx.globalAlpha = 0.9; ctx.stroke(this.road); ctx.globalAlpha = 1; ctx.lineWidth = W - 16; ctx.strokeStyle = th.road; ctx.stroke(this.road); }
    else { ctx.lineWidth = W * 0.55; ctx.strokeStyle = shade(th.road, 0.06); ctx.stroke(this.road); }
    if (th.line) {
      ctx.lineWidth = 3; ctx.setLineDash([34, 46]); ctx.strokeStyle = th.line; ctx.globalAlpha = 0.7;
      ctx.stroke(this.road); ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    // muri
    ctx.lineCap = 'butt';
    ctx.save(); ctx.translate(3, 4); ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 11;
    for (const p of this.walls) ctx.stroke(p);
    ctx.restore();
    ctx.lineWidth = 10; ctx.strokeStyle = th.wall[0]; for (const p of this.walls) ctx.stroke(p);
    ctx.setLineDash([18, 18]); ctx.strokeStyle = th.wall[1]; ctx.lineWidth = 6; for (const p of this.walls) ctx.stroke(p);
    ctx.setLineDash([]);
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

  drawDecos(ctx, high) {
    const t = this.time;
    for (const d of this.track.decos) {
      if (!this.inView(d.x, d.y, (d.w || d.r) * 1.5 + 20)) continue;
      const isHigh = d.type === 'tree' || d.type === 'palm' || d.type === 'pine' || d.type === 'building' || d.type === 'lamp' || d.type === 'stand' || d.type === 'umbrella' || d.type === 'flag';
      if (isHigh !== high) continue;
      drawDeco(ctx, d, t, this);
    }
  }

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
      P.push({ x: v.x0 + Math.random() * (v.x1 - v.x0), y: v.y0 + Math.random() * (v.y1 - v.y0), vx: (Math.random() - 0.5) * 20, vy: -30, life: 2, max: 2, size: 3, grow: 0, color: '#ff8a2a', alpha: 0.9, top: true });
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
      p.vx *= 1 - 2 * dt; p.vy *= 1 - 2 * dt; p.size = Math.max(0.5, p.size + p.grow * dt);
      if (p.life <= 0) P.splice(i, 1);
    }
  }
  drawParticles(ctx, top) {
    for (const p of this.particles) {
      if (!!p.top !== top || !this.inView(p.x, p.y, p.size)) continue;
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
    for (const l of this.track.lights) {
      if (!this.inView(l.x, l.y, l.r)) continue;
      const g = lc.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
      g.addColorStop(0, 'rgba(0,0,0,0.85)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      lc.fillStyle = g; lc.beginPath(); lc.arc(l.x, l.y, l.r, 0, 7); lc.fill();
    }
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
    // luci dei lampioni (bagliore additivo)
    ctx.setTransform(this.tf[0], 0, 0, this.tf[0], this.tf[1], this.tf[2]);
    ctx.globalCompositeOperation = 'lighter';
    for (const d of this.track.decos) {
      if (d.type !== 'lamp' || !this.inView(d.x, d.y, 30)) continue;
      ctx.fillStyle = 'rgba(255,210,120,0.55)'; ctx.beginPath(); ctx.arc(d.x, d.y, 9, 0, 7); ctx.fill();
    }
    for (const d of this.track.decos) {
      if (d.type !== 'building' || !this.inView(d.x, d.y, d.w)) continue;
      drawWindows(ctx, d);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  drawMinimap(mc, race) {
    const W = mc.canvas.width, H = mc.canvas.height, m = this.mini, tr = this.track;
    const sc = Math.min(W / m.w, H / m.h);
    const ox = (W - m.w * sc) / 2 - m.minX * sc, oy = (H - m.h * sc) / 2 - m.minY * sc;
    mc.setTransform(1, 0, 0, 1, 0, 0); mc.clearRect(0, 0, W, H);
    mc.setTransform(sc, 0, 0, sc, ox, oy);
    mc.lineJoin = 'round';
    mc.strokeStyle = 'rgba(0,0,0,0.55)'; mc.lineWidth = tr.width + 140; mc.stroke(this.road);
    mc.strokeStyle = 'rgba(255,255,255,0.9)'; mc.lineWidth = tr.width * 0.8; mc.stroke(this.road);
    const s0 = tr.s[0];
    mc.fillStyle = '#111'; mc.fillRect(s0.x - 50, s0.y - 50, 100, 100);
    const dot = (x, y, r, col, stroke) => { mc.fillStyle = col; mc.beginPath(); mc.arc(x, y, r / sc, 0, 7); mc.fill(); if (stroke) { mc.strokeStyle = '#000'; mc.lineWidth = 1.5 / sc; mc.stroke(); } };
    if (race.ghostCar && race.ghostCar.visible) dot(race.ghostCar.x, race.ghostCar.y, 3.5, 'rgba(190,233,255,0.8)');
    for (const c of race.cars) if (!c.isPlayer) dot(c.x, c.y, 3.5, c.color, true);
    if (race.player) dot(race.player.x, race.player.y, 5, '#ff2d55', true);
  }
}

function drawWindows(ctx, d) {
  ctx.save(); ctx.translate(d.x, d.y); ctx.rotate(d.rot);
  const r = rng(Math.floor(d.v * 1e6));
  ctx.fillStyle = 'rgba(255,215,120,0.55)';
  for (let x = -d.w / 2 + 8; x < d.w / 2 - 8; x += 14) for (let y = -d.h / 2 + 8; y < d.h / 2 - 8; y += 14) if (r() < 0.35) ctx.fillRect(x, y, 6, 6);
  ctx.restore();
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
      ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.beginPath(); ctx.arc(5, 6, r, 0, 7); ctx.fill();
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
      ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.arc(4, 5, r * 0.8, 0, 7); ctx.fill();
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
  for (const d of track.decos) {
    if (d.type === 'lamp' || d.type === 'tires' || d.type === 'flag') continue;
    ctx.fillStyle = { tree: '#2f6d2a', palm: '#3fa34a', pine: '#2d5a3d', building: '#5c6270', container: '#c0392b', lava: '#ff7b1a', cactus: '#3f7d3a', stand: '#9aa3ad' }[d.type] || 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.arc(d.x, d.y, d.w ? d.w * 0.5 : d.r, 0, 7); ctx.fill();
  }
  const p = new Path2D();
  track.s.forEach((q, i) => (i ? p.lineTo(q.x, q.y) : p.moveTo(q.x, q.y))); p.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = th.wall[0]; ctx.lineWidth = track.wallDist * 2 + 20; ctx.stroke(p);
  ctx.strokeStyle = th.runoff; ctx.lineWidth = track.wallDist * 2; ctx.stroke(p);
  ctx.strokeStyle = th.kerb ? th.kerb[0] : th.edge; ctx.lineWidth = track.width + 30; ctx.stroke(p);
  ctx.strokeStyle = th.road; ctx.lineWidth = track.width; ctx.stroke(p);
  const s0 = track.s[0];
  ctx.save(); ctx.translate(s0.x, s0.y); ctx.rotate(s0.h);
  ctx.fillStyle = '#fff'; ctx.fillRect(-25, -track.width / 2, 50, track.width);
  ctx.fillStyle = '#111'; for (let k = 0; k < 4; k++) ctx.fillRect(-25 + (k % 2) * 25, -track.width / 2 + k * track.width / 4, 25, track.width / 4);
  ctx.restore();
  ctx.restore();
  if (th.night) { ctx.fillStyle = 'rgba(5,10,40,0.35)'; ctx.fillRect(0, 0, W, H); }
}
