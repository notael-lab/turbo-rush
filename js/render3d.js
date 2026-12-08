// Motore 3D (WebGL con three.js), con la stessa interfaccia del Renderer 2D.
// Camera inseguitrice alta e inclinata dietro l'auto, che ruota con lei (come nei classici arcade "dall'alto").
// Il terreno (sabbia, asfalto, cordoli, acqua, ombre, decorazioni basse) lo dipinge il codice 2D a tasselli
// stesi su piani; muretti, scenario, auto e particelle sono veri oggetti 3D.
// Coordinate: il mondo del gioco (x, y) con quota h diventa in three.js (x, h, y).
import * as THREE from './vendor/three.js';
import { carSprite, CAR_PAD, shade } from './render.js';
import { lightSprite } from './scenery-render.js';
import { CARS } from './cars.js';
import { rng, clamp } from './util.js';

const TAU = Math.PI * 2;
const SUN = (() => { const l = Math.hypot(0.42, 0.56, 1); return [-0.42 / l, -0.56 / l, 1 / l]; })(); // verso il sole (x, y, h)
const SX = 0.42, SY = 0.56; // ombre dipinte dal 2D: spostamento per unità di altezza (stesso sole)
const WALL_H = 22;
const TS = 256; // lato di un tassello di terreno, in unità del mondo
const PEOPLE = ['#e63946', '#f1faee', '#a8dadc', '#ffb703', '#457b9d', '#2a9d8f', '#ff7eb6', '#2b2d42'];
const CAR_COLORS = ['#c0392b', '#2471a3', '#f1c40f', '#ecf0f1', '#2c3e50', '#27ae60', '#8e44ad', '#7f8c8d'];
const ROCK_C = { rock: ['#9b8b78', '#b8a892'], darkrock: ['#2a201d', '#4a3a33'], snowrock: ['#8796a3', '#f4f8fb'] };
const HILL_PAL = {
  dune: ['#d6b77c', '#e4c48a', '#f0d6a2'], rock: ['#a5643c', '#bd7a4c', '#d39a68'], grass: ['#3f7d30', '#4f9339', '#6aa84f'],
  snow: ['#cfdbe6', '#e6eef5', '#ffffff'], lawn: ['#3b8f41', '#48a04e', '#5cb862'], gravel: ['#8c8f93', '#a2a5a9', '#b9bcc0'],
  ash: ['#3a2b27', '#4a3830', '#5d463b'],
};
// altezza della carrozzeria (unità) e abitacolo [retro, fronte, semilarghezza] in frazioni di mezza lunghezza/larghezza
const CAR_H = { hatch: 15, gt: 12, muscle: 13, formula: 7, '4x4': 19, van: 23, kart: 5, buggy: 11 };
const CABIN = { hatch: [-0.8, 0.3, 0.82], gt: [-0.45, 0.18, 0.72], muscle: [-0.42, 0.12, 0.8], '4x4': [-0.08, 0.45, 0.82], van: [-0.95, 0.8, 0.86] };

/* ---------- colori ---------- */
const _col = new THREE.Color();
const _rgb = { r: 0, g: 0, b: 0 };
const RGB = new Map();
function rgbOf(c) { // componenti sRGB 0..1
  let v = RGB.get(c);
  if (!v) { _col.setStyle(c); _col.getRGB(_rgb, THREE.SRGBColorSpace); v = [_rgb.r, _rgb.g, _rgb.b]; RGB.set(c, v); }
  return v;
}
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const linOf = (c) => rgbOf(c).map(toLin);
function mix(a, b, t) {
  const A = rgbOf(a), B = rgbOf(b), h = (v) => Math.round(clamp(v, 0, 1) * 255).toString(16).padStart(2, '0');
  return '#' + h(A[0] + (B[0] - A[0]) * t) + h(A[1] + (B[1] - A[1]) * t) + h(A[2] + (B[2] - A[2]) * t);
}
function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

/* ---------- luce "cotta" nei colori dei vertici ---------- */
// L'ambientazione è statica: invece di calcolare le luci a ogni fotogramma, il colore di ogni faccia
// si calcola una volta sola (ambiente + sole secondo la normale), come facevano i colori del 2D.
const LIGHT = { amb: 0.6, dif: 0.46, tint: [1, 1, 1] };
// un colore che inizia con "!" è luminoso di suo (lampadine, lava, schermi): niente ombreggiatura né notte
const ONE = [1, 1, 1];
function lit(c, nx, ny, nh, out, o) {
  let k, t;
  if (c.charCodeAt(0) === 33) { c = c.slice(1); k = 1; t = ONE; } else { k = LIGHT.amb + LIGHT.dif * Math.max(0, nx * SUN[0] + ny * SUN[1] + nh * SUN[2]); t = LIGHT.tint; }
  const s = rgbOf(c);
  out[o] = toLin(Math.min(1, s[0] * k * t[0])); out[o + 1] = toLin(Math.min(1, s[1] * k * t[1])); out[o + 2] = toLin(Math.min(1, s[2] * k * t[2]));
}

/* ---------- costruttore di geometrie (triangoli con colore per vertice) ---------- */
class Geo {
  constructor(uv = false) { this.p = []; this.c = []; this.uv = uv ? [] : null; this.n = 0; }
  // a, b, c = [x, y, h]; colori (stringhe) per vertice; `hint` = direzione verso cui deve guardare la faccia
  tri(a, b, c, ca, cb = ca, cc = ca, hint = null, uvs = null) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uh = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vh = c[2] - a[2];
    let nx = uy * vh - uh * vy, ny = uh * vx - ux * vh, nh = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nh); if (l < 1e-9) return;
    nx /= l; ny /= l; nh /= l;
    let flip = false;
    if (hint ? nx * hint[0] + ny * hint[1] + nh * hint[2] < 0 : nh < 0) { nx = -nx; ny = -ny; nh = -nh; flip = true; }
    // three.js: faccia frontale = vertici in senso antiorario visti da fuori. In (x, h, y) la terna è invertita
    // rispetto a (x, y, h), quindi la normale "nostra" corrisponde al senso orario: si inverte l'ordine.
    const P = this.p, C = this.c, o = C.length, order = flip ? [a, b, c] : [a, c, b], cols = flip ? [ca, cb, cc] : [ca, cc, cb];
    for (let k = 0; k < 3; k++) { const v = order[k]; P.push(v[0], v[2], v[1]); lit(cols[k], nx, ny, nh, C, o + k * 3); }
    if (this.uv) { const u = uvs || [0, 0, 0, 0, 0, 0]; if (flip) this.uv.push(u[0], u[1], u[2], u[3], u[4], u[5]); else this.uv.push(u[0], u[1], u[4], u[5], u[2], u[3]); }
    this.n++;
  }
  quad(a, b, c, d, col, hint, uvs) {
    this.tri(a, b, c, col, col, col, hint, uvs && [uvs[0], uvs[1], uvs[2], uvs[3], uvs[4], uvs[5]]);
    this.tri(a, c, d, col, col, col, hint, uvs && [uvs[0], uvs[1], uvs[4], uvs[5], uvs[6], uvs[7]]);
  }
  // poligono orizzontale (anche concavo) alla quota h, rivolto in alto (o in basso se down)
  cap(pts, h, col, down = false) {
    const n = pts.length / 2;
    if (n < 3) return;
    const hint = [0, 0, down ? -1 : 1];
    if (n === 3 || n === 4) {
      const v = (i) => [pts[i * 2], pts[i * 2 + 1], h];
      this.tri(v(0), v(1), v(2), col, col, col, hint);
      if (n === 4) this.tri(v(0), v(2), v(3), col, col, col, hint);
      return;
    }
    const contour = []; for (let i = 0; i < n; i++) contour.push(new THREE.Vector2(pts[i * 2], pts[i * 2 + 1]));
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, [])) {
      this.tri([pts[i * 2], pts[i * 2 + 1], h], [pts[j * 2], pts[j * 2 + 1], h], [pts[k * 2], pts[k * 2 + 1], h], col, col, col, hint);
    }
  }
  // prisma: base `pts` (x,y piatti) da z0 a z1; la sommità può restringersi verso il centro (taper < 1)
  prism(pts, z0, z1, side, top, taper = 1, sides = null) {
    const n = pts.length / 2;
    let cx = 0, cy = 0; for (let i = 0; i < n; i++) { cx += pts[i * 2]; cy += pts[i * 2 + 1]; } cx /= n; cy /= n;
    const tp = []; for (let i = 0; i < n; i++) tp.push(cx + (pts[i * 2] - cx) * taper, cy + (pts[i * 2 + 1] - cy) * taper);
    for (let e = 0; e < n; e++) {
      const i = e * 2, j = ((e + 1) % n) * 2;
      const mx = (pts[i] + pts[j]) / 2 - cx, my = (pts[i + 1] + pts[j + 1]) / 2 - cy;
      let nx = pts[j + 1] - pts[i + 1], ny = -(pts[j] - pts[i]);
      if (nx * mx + ny * my < 0) { nx = -nx; ny = -ny; }
      this.quad([pts[i], pts[i + 1], z0], [pts[j], pts[j + 1], z0], [tp[j], tp[j + 1], z1], [tp[i], tp[i + 1], z1], sides ? sides[e % sides.length] : side, [nx, ny, 0]);
    }
    if (top) this.cap(tp, z1, top);
  }
  box(x, y, w, l, rot, z0, z1, side, top, taper = 1) { this.prism(rectPts(x, y, w, l, rot), z0, z1, side, top, taper); }
  cyl(x, y, r0, r1, z0, z1, n, side, top = null, rot = 0) { this.tube(x, y, z0, x, y, z1, r0, r1, n, side, top, rot); }
  // tronco di cono tra due centri (anelli orizzontali): fusti, pali, tronchi inclinati
  tube(x0, y0, z0, x1, y1, z1, r0, r1, n, side, top = null, rot = 0) {
    const b = [], t = [];
    for (let k = 0; k < n; k++) { const a = rot + (k / n) * TAU; b.push(x0 + Math.cos(a) * r0, y0 + Math.sin(a) * r0); t.push(x1 + Math.cos(a) * r1, y1 + Math.sin(a) * r1); }
    for (let k = 0; k < n; k++) {
      const i = k * 2, j = ((k + 1) % n) * 2, a = rot + ((k + 0.5) / n) * TAU;
      this.quad([b[i], b[i + 1], z0], [b[j], b[j + 1], z0], [t[j], t[j + 1], z1], [t[i], t[i + 1], z1], side, [Math.cos(a), Math.sin(a), (r0 - r1) / Math.max(1, z1 - z0)]);
    }
    if (top && r1 > 0.01) this.cap(t, z1, top);
  }
  // segmento "spesso" orizzontale (travi, bracci, assi): scatola tra due punti
  beam(ax, ay, bx, by, w, z0, z1, side, top = side) {
    const l = Math.hypot(bx - ax, by - ay) || 1;
    this.box((ax + bx) / 2, (ay + by) / 2, l, w, Math.atan2(by - ay, bx - ax), z0, z1, side, top);
  }
  // cono (o piramide) da un anello di base a un vertice
  spike(x, y, r, z0, ax, ay, z1, n, col, tipCol = col, rot = 0) {
    for (let k = 0; k < n; k++) {
      const a0 = rot + (k / n) * TAU, a1 = rot + ((k + 1) / n) * TAU, am = (a0 + a1) / 2;
      this.tri([x + Math.cos(a0) * r, y + Math.sin(a0) * r, z0], [x + Math.cos(a1) * r, y + Math.sin(a1) * r, z0], [ax, ay, z1], col, col, tipCol, [Math.cos(am), Math.sin(am), r / Math.max(1, z1 - z0)]);
    }
  }
  // "palla" a facce (icosaedro), un po' irregolare
  blob(x, y, z, rx, rz, col, seed = 0, ry = rx) {
    const V = ICO, f = (k) => 1 + 0.12 * Math.sin(seed * 17 + k * 7.3);
    for (let i = 0; i < V.length; i += 9) {
      const pt = (o) => { const k = Math.round((V[o] * 3 + V[o + 1] * 5 + V[o + 2] * 7) * 10); const s = f(k); return [x + V[o] * rx * s, y + V[o + 2] * ry * s, z + V[o + 1] * rz * s]; };
      const a = pt(i), b = pt(i + 3), c = pt(i + 6);
      const mx = (a[0] + b[0] + c[0]) / 3 - x, my = (a[1] + b[1] + c[1]) / 3 - y, mz = (a[2] + b[2] + c[2]) / 3 - z;
      this.tri(a, b, c, col, col, col, [mx, my, mz]);
    }
  }
  mesh(mat) {
    if (!this.n) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeBoundingSphere();
    return new THREE.Mesh(g, mat);
  }
}
const ICO = (() => { const g = new THREE.IcosahedronGeometry(1, 1); const a = Array.from(g.attributes.position.array); g.dispose(); return a; })();
function rectPts(x, y, w, l, rot) {
  const c = Math.cos(rot || 0), s = Math.sin(rot || 0), o = [];
  for (const [a, b] of [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]]) o.push(x + a * c - b * s, y + a * s + b * c);
  return o;
}
function local(o, lx, ly) { const c = Math.cos(o.rot || 0), s = Math.sin(o.rot || 0); return [o.x + lx * c - ly * s, o.y + lx * s + ly * c]; }

// geometrie raggruppate per zone del mondo: ogni zona è una mesh, così si disegna solo quello che si vede
class Chunks {
  constructor(size = 1100) { this.size = size; this.map = new Map(); }
  at(x, y, uv = false) {
    const k = Math.floor(x / this.size) * 4099 + Math.floor(y / this.size) + (uv ? 0.5 : 0);
    let g = this.map.get(k); if (!g) this.map.set(k, (g = new Geo(uv)));
    return g;
  }
  meshes(mat, matUV) { const out = []; for (const g of this.map.values()) { const m = g.mesh(g.uv ? matUV : mat); if (m) out.push(m); } return out; }
}

/* =====================================================================================
 * Scenario in 3D: dagli stessi dati del 2D (Scenery.tall, scene.props...) a geometrie
 * ===================================================================================== */
function treeG(g, d) {
  const r = d.r, z = d.z || 0, c = d.v < 0.5 ? ['#2a6526', '#3a8532', '#55a847'] : ['#245828', '#357a35', '#4c9a46'];
  g.cyl(d.x, d.y, r * 0.14, r * 0.1, z - 2, z + 36, 5, '#5a3d22');
  g.blob(d.x, d.y, z + 44, r * 0.95, r * 0.6, c[1], d.v * 10);
  g.blob(d.x - r * 0.2, d.y - r * 0.22, z + 55, r * 0.58, r * 0.42, c[2], d.v * 10 + 3);
}
function pineG(g, d, snow) {
  const r = d.r, z = d.z || 0;
  g.cyl(d.x, d.y, 3.2, 2.4, z - 2, z + 16, 5, '#5a3d22');
  for (const [h0, k, h1, c] of [[10, 1, 36, '#2d5a3d'], [28, 0.74, 54, '#3b7350'], [44, 0.48, 72, '#4d8a62']]) {
    g.spike(d.x, d.y, r * k, z + h0, d.x, d.y, z + h1, 7, c, snow ? mix(c, '#f4f8fb', 0.55) : shade(c, 0.12), d.rot + h0);
  }
}
function palmG(g, d) {
  const r = d.r, lx = Math.cos(d.rot) * 16, ly = Math.sin(d.rot) * 16, P = [];
  for (let k = 0; k <= 5; k++) {
    const t = k / 5, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t;
    P.push([d.x + (lx * 0.25) * b + lx * c, d.y + (ly * 0.25) * b + ly * c, 34 * b + 62 * c]);
  }
  for (let k = 0; k < 5; k++) g.tube(P[k][0], P[k][1], P[k][2], P[k + 1][0], P[k + 1][1], P[k + 1][2], 3.4 - k * 0.25, 3.15 - k * 0.25, 5, k % 2 ? '#8a5a2b' : '#9a6834');
  const [tx, ty, tz] = P[5];
  for (let k = 0; k < 7; k++) {
    const a = d.rot + (k / 7) * TAU, ca = Math.cos(a), sa = Math.sin(a), col = k % 2 ? '#2e8b3a' : '#3fa34a';
    const tip = [tx + ca * r, ty + sa * r, tz - r * 0.45], mid = [tx + ca * r * 0.5, ty + sa * r * 0.5, tz + 2];
    const w = r * 0.17;
    g.tri([tx, ty, tz + 1], [mid[0] - sa * w, mid[1] + ca * w, mid[2]], mid, col, col, col, [0, 0, 1]);
    g.tri([tx, ty, tz + 1], mid, [mid[0] + sa * w, mid[1] - ca * w, mid[2]], col, col, col, [0, 0, 1]);
    g.tri(mid, [mid[0] - sa * w, mid[1] + ca * w, mid[2]], tip, col, col, col, [0, 0, 1]);
    g.tri(mid, tip, [mid[0] + sa * w, mid[1] - ca * w, mid[2]], col, col, col, [0, 0, 1]);
  }
  g.blob(tx, ty, tz - 1, 4.5, 4, '#6b4320', d.v);
}
function cactusG(g, d) {
  const r = d.r, c = '#3f7d3a', ca = Math.cos(d.rot), sa = Math.sin(d.rot), R0 = r * 0.32;
  g.cyl(d.x, d.y, R0, R0 * 0.9, 0, 30, 6, c, '#5aa352');
  for (const s of [-1, 1]) {
    const ex = d.x + ca * r * 0.75 * s, ey = d.y + sa * r * 0.75 * s, hh = s > 0 ? 12 : 16;
    g.beam(d.x, d.y, ex, ey, R0 * 1.2, hh - 3, hh + 3, c);
    g.cyl(ex, ey, R0 * 0.62, R0 * 0.55, hh - 3, hh + 12, 5, c, '#5aa352');
  }
  if (d.v > 0.6) g.blob(d.x, d.y, 31, 3, 2, '#ff5d8f', d.v);
}
function umbrellaG(g, d) {
  const r = d.r, cols = [['#ff595e', '#ffffff'], ['#1982c4', '#ffffff'], ['#ffca3a', '#ff595e'], ['#8ac926', '#ffffff']][Math.floor(d.v * 4)];
  g.cyl(d.x, d.y, 1.3, 1.3, 0, 28, 4, '#dddddd');
  for (let k = 0; k < 8; k++) {
    const a0 = d.rot + (k * TAU) / 8, a1 = d.rot + ((k + 1) * TAU) / 8, am = (a0 + a1) / 2;
    g.tri([d.x, d.y, 31], [d.x + Math.cos(a0) * r, d.y + Math.sin(a0) * r, 22], [d.x + Math.cos(a1) * r, d.y + Math.sin(a1) * r, 22], cols[k % 2], cols[k % 2], cols[k % 2], [Math.cos(am) * 0.4, Math.sin(am) * 0.4, 1]);
  }
}
function flagG(g, d, B) {
  g.cyl(d.x, d.y, 1.4, 1.1, 0, 44, 4, '#d0d0d0');
  B.flags.push(d.x, d.y, d.v); // il drappo sventola (vedi buildLife)
}
function lampG(g, d, B) {
  const ax = d.ax ?? 0, ay = d.ay ?? 0, ex = d.x + ax * 30, ey = d.y + ay * 30;
  g.cyl(d.x, d.y, 2, 1.6, 0, 47, 5, '#3b3e46');
  g.beam(d.x, d.y, ex, ey, 3, 44, 47, '#3b3e46');
  g.box(ex, ey, 9, 6, Math.atan2(ay, ax), 41.5, 44.5, '!#ffe2a0', '#3b3e46');
  if (B.night) B.glow.push(ex, ey, 42, 34, 1, 0.82, 0.55);
}
function standG(g, d, B) {
  const rows = 4, dep = d.h / rows, sd = d.side, hw = d.w / 2, yf = -sd * d.h / 2;
  const L = (lx, ly) => local(d, lx, ly), r = rng(Math.floor(d.v * 1e6) + 1);
  const nrm = (lx, ly) => { const c = Math.cos(d.rot), s = Math.sin(d.rot); return [lx * c - ly * s, lx * s + ly * c, 0]; };
  let prevZ = 0;
  for (let k = 0; k < rows; k++) {
    const z = 6 + k * 10, ya = yf + sd * k * dep, yb = ya + sd * dep;
    const a = L(-hw, ya), b = L(hw, ya), c = L(hw, yb), e = L(-hw, yb);
    g.quad([a[0], a[1], prevZ], [b[0], b[1], prevZ], [b[0], b[1], z], [a[0], a[1], z], shade('#8a939b', -0.05 * k), nrm(0, -sd));
    g.quad([a[0], a[1], z], [b[0], b[1], z], [c[0], c[1], z], [e[0], e[1], z], k % 2 ? '#c8ced4' : '#b5bcc3', [0, 0, 1]);
    // tifosi: figure animate a parte (saltano), vedi buildLife
    for (let x = -hw + 7; x < hw - 5; x += 8) {
      if (r() > 0.82) continue;
      const [px, py] = L(x + (r() - 0.5) * 2, ya + sd * dep * 0.5);
      B.people.push(px, py, z, r() * TAU, Math.floor(r() * PEOPLE.length));
    }
    prevZ = z;
  }
  // fianchi, schienale, tettoia
  const top = 6 + rows * 10;
  for (const ex of [-hw, hw]) {
    const p0 = L(ex, yf), p1 = L(ex, -yf);
    g.quad([p0[0], p0[1], 0], [p1[0], p1[1], 0], [p1[0], p1[1], top], [p0[0], p0[1], 6], '#8e979f', nrm(Math.sign(ex), 0));
  }
  { const p0 = L(-hw, -yf), p1 = L(hw, -yf); g.quad([p0[0], p0[1], 0], [p1[0], p1[1], 0], [p1[0], p1[1], top + 24], [p0[0], p0[1], top + 24], '#7d868e', nrm(0, sd)); }
  const zr = top + 22;
  for (const ex of [-hw, hw]) { const [px, py] = L(ex, sd * (d.h / 2)); g.cyl(px, py, 1.8, 1.8, 0, zr, 4, '#59616a'); }
  const ra = L(-hw - 4, sd * d.h * 0.05), rb = L(hw + 4, sd * d.h * 0.05), rc = L(hw + 4, sd * (d.h / 2 + 4)), rd = L(-hw - 4, sd * (d.h / 2 + 4));
  g.quad([ra[0], ra[1], zr], [rb[0], rb[1], zr], [rc[0], rc[1], zr + 4], [rd[0], rd[1], zr + 4], '#e2e8ee', [0, 0, 1]);
  g.quad([ra[0], ra[1], zr - 3], [rb[0], rb[1], zr - 3], [rb[0], rb[1], zr], [ra[0], ra[1], zr], '#d62828', nrm(0, -sd));
}

// case, palazzi, container, capannoni, chalet, torrette dei bagnini, ponte di comando delle navi
function boxG(B, o) {
  const kind = o.kind, z0 = o.z0 || 0, h = o.h, base = o._base || '#888888';
  const g = B.at(o.x, o.y), c = rectPts(o.x, o.y, o.w, o.l, o.rot);
  if (kind === 'building') {
    // facciate con le finestre (materiale apposito: di notte alcune si accendono)
    const gw = B.at(o.x, o.y, true);
    for (let e = 0; e < 4; e++) {
      const i = e * 2, j = ((e + 1) % 4) * 2, len = Math.hypot(c[j] - c[i], c[j + 1] - c[i + 1]);
      const nx = (c[i] + c[j]) / 2 - o.x, ny = (c[i + 1] + c[j + 1]) / 2 - o.y;
      const u0 = ((o.v * 977 + e * 3.7) % 8) / 8, u1 = u0 + len / 26 / 8, v0 = (z0 - 10) / 22 / 8 + o.v * 0.5, v1 = v0 + (h - z0) / 22 / 8;
      gw.quad([c[i], c[i + 1], z0], [c[j], c[j + 1], z0], [c[j], c[j + 1], h], [c[i], c[i + 1], h], base, [nx, ny, 0], [u0, v0, u1, v0, u1, v1, u0, v1]);
    }
    g.cap(c, h, o._roofC || shade(base, -0.15));
    // parapetto e impianti sul tetto
    const inner = rectPts(o.x, o.y, o.w - 10, o.l - 10, o.rot);
    for (let e = 0; e < 4; e++) {
      const i = e * 2, j = ((e + 1) % 4) * 2;
      g.quad([c[i], c[i + 1], h], [c[j], c[j + 1], h], [c[j], c[j + 1], h + 4], [c[i], c[i + 1], h + 4], shade(base, 0.1), [(c[i] + c[j]) / 2 - o.x, (c[i + 1] + c[j + 1]) / 2 - o.y, 0]);
      g.quad([c[i], c[i + 1], h + 4], [c[j], c[j + 1], h + 4], [inner[j], inner[j + 1], h + 4], [inner[i], inner[i + 1], h + 4], shade(base, 0.12), [0, 0, 1]);
    }
    for (const [x, y, a, b2] of o._det || []) { const [px, py] = local(o, x, y); g.box(px, py, a, b2, o.rot, h, h + 6 + (a % 5), shade(base, -0.3), shade(base, -0.2)); }
    if (o._tank) { const [px, py] = local(o, o._tank[0], o._tank[1]); g.cyl(px, py, 10, 10, h, h + 16, 8, '#6b5b4b', '#7d6b59'); }
    if (o._heli) g.cyl(o.x, o.y, 26, 26, h + 0.5, h + 1.5, 16, '#d9d9d9', '#cfd3d6');
    if (B.night && o.h > 170) B.blink.push(o.x, o.y, h + 8, o.v);
    if (B.night && o.neon >= 0) B.neon.push(o);
    return;
  }
  if (kind === 'tower') {
    for (let i = 0; i < 8; i += 2) { const x = o.x + (c[i] - o.x) * 0.8, y = o.y + (c[i + 1] - o.y) * 0.8; g.cyl(x, y, 1.6, 1.6, 0, 36, 4, '#d9d9d9'); }
    g.prism(c, 36, h, '#e8e8e8', null);
    g.prism(rectPts(o.x, o.y, o.w + 1, o.l + 1, o.rot), 41, 46, '#d62828', null);
    g.prism(rectPts(o.x, o.y, o.w + 6, o.l + 6, o.rot), h, h + 3, '#d62828', '#d62828');
    return;
  }
  const gable = kind === 'chalet' || kind === 'cabin';
  const wallC = { container: base, warehouse: '#9aa3ab', cabin: '#7a4e2a', chalet: '#8a5a3a', bridge: '#eef0f2' }[kind] || base;
  g.prism(c, z0, h, wallC, gable ? null : o._roofC || shade(base, 0.08));
  if (kind === 'container' || kind === 'warehouse') {
    // costolature verticali sulle fiancate lunghe
    const step = kind === 'container' ? 9 : 14, dark = shade(wallC, -0.22);
    for (const sd of [-1, 1]) {
      const n = Math.floor(o.w / step);
      for (let k = 1; k < n; k++) {
        const lx = -o.w / 2 + k * step, [ax, ay] = local(o, lx - 1, sd * (o.l / 2 + 0.3)), [bx, by] = local(o, lx + 1, sd * (o.l / 2 + 0.3));
        const nn = [-Math.sin(o.rot) * sd, Math.cos(o.rot) * sd, 0];
        g.quad([ax, ay, z0 + 1], [bx, by, z0 + 1], [bx, by, h - 1], [ax, ay, h - 1], dark, nn);
      }
    }
    if (kind === 'warehouse') {
      for (const sd of [-1, 1]) {
        const [ax, ay] = local(o, -o.w * 0.12, sd * (o.l / 2 + 0.4)), [bx, by] = local(o, o.w * 0.12, sd * (o.l / 2 + 0.4));
        g.quad([ax, ay, 0], [bx, by, 0], [bx, by, h * 0.6], [ax, ay, h * 0.6], '#3d4247', [-Math.sin(o.rot) * sd, Math.cos(o.rot) * sd, 0]);
      }
      for (let x = -o.w / 2 + 30; x < o.w / 2 - 20; x += 60) { const [px, py] = local(o, x + 11, 0); g.box(px, py, 22, 16, o.rot, h, h + 2, '#a6d2ec', '#a6d2ec'); }
    }
  }
  if (kind === 'bridge') {
    for (let e = 0; e < 4; e++) {
      const i = e * 2, j = ((e + 1) % 4) * 2, ux = (c[j] - c[i]) * 0.08, uy = (c[j + 1] - c[i + 1]) * 0.08;
      const nx = (c[i] + c[j]) / 2 - o.x, ny = (c[i + 1] + c[j + 1]) / 2 - o.y, k = 0.3 / Math.hypot(nx, ny);
      g.quad([c[i] + ux + nx * k, c[i + 1] + uy + ny * k, h - 16], [c[j] - ux + nx * k, c[j + 1] - uy + ny * k, h - 16], [c[j] - ux + nx * k, c[j + 1] - uy + ny * k, h - 7], [c[i] + ux + nx * k, c[i + 1] + uy + ny * k, h - 7], '#1d2733', [nx, ny, 0]);
    }
  }
  if (gable) {
    const rh = 18, w = o.w / 2 + 6, l = o.l / 2 + 6, snow = kind === 'chalet', rc = snow ? '#eef4f9' : '#5a3b26';
    for (const sd of [-1, 1]) {
      const a = local(o, -w, sd * l), b = local(o, w, sd * l), cc = local(o, w, 0), dd = local(o, -w, 0);
      g.quad([a[0], a[1], h - 2], [b[0], b[1], h - 2], [cc[0], cc[1], h + rh], [dd[0], dd[1], h + rh], rc, [-Math.sin(o.rot) * sd, Math.cos(o.rot) * sd, 1.2]);
      // timpani (triangoli sui lati corti)
      const e0 = local(o, sd * o.w / 2, -o.l / 2), e1 = local(o, sd * o.w / 2, o.l / 2), em = local(o, sd * o.w / 2, 0);
      g.tri([e0[0], e0[1], h], [e1[0], e1[1], h], [em[0], em[1], h + rh - 2], wallC, wallC, wallC, [Math.cos(o.rot) * sd, Math.sin(o.rot) * sd, 0]);
    }
    const [kx, ky] = local(o, o.w * 0.28, -o.l * 0.18);
    g.box(kx, ky, 12, 12, o.rot, h, h + rh + 10, '#6b4b3a', '#222222');
    // finestre
    for (const sd of [-1, 1]) {
      const [ax, ay] = local(o, -o.w * 0.1, sd * (o.l / 2 + 0.4)), [bx, by] = local(o, o.w * 0.1, sd * (o.l / 2 + 0.4));
      g.quad([ax, ay, 12], [bx, by, 12], [bx, by, 24], [ax, ay, 24], B.night ? '!#ffd27a' : '#bfe3f7', [-Math.sin(o.rot) * sd, Math.cos(o.rot) * sd, 0]);
    }
  }
}

function mesaG(g, o) {
  const pts = o.pts, bands = [['#9c4a26', 0, 0.3], ['#c0683a', 0.3, 0.5], ['#a9542e', 0.5, 0.78], ['#d4895a', 0.78, 1]];
  for (const [c, a, b] of bands) g.prism(pts, a * o.h, b * o.h, c, null);
  g.cap(pts, o.h, '#c98552');
  const r = rng(Math.floor(o.v * 1e6) + 5);
  for (let k = 0; k < 10; k++) { const an = r() * TAU, rr = r() * o.r * 0.5; g.blob(o.x + Math.cos(an) * rr, o.y + Math.sin(an) * rr, o.h, 6 + r() * 7, 3, '#b77a4a', r()); }
}
function coneG(g, o, B) {
  const K = 7, Q = 24, r = rng(Math.floor(o.v * 1e6) + 7), rings = [];
  for (let k = 0; k <= K; k++) {
    const f = k / K, rad = o.r * (1 - 0.62 * f), h = o.h * Math.pow(f, 0.85), pts = [];
    for (let q = 0; q < Q; q++) { const an = (q / Q) * TAU, rr = rad * (1 + 0.07 * Math.sin(an * 3 + k * 1.7) + 0.04 * (r() - 0.5)); pts.push([o.x + Math.cos(an) * rr, o.y + Math.sin(an) * rr, h]); }
    rings.push({ pts, c: shade('#4a3329', -0.3 + f * 0.4) });
  }
  for (let k = 0; k < K; k++) {
    const A = rings[k].pts, Bp = rings[k + 1].pts;
    for (let q = 0; q < Q; q++) {
      const q1 = (q + 1) % Q, an = ((q + 0.5) / Q) * TAU;
      g.quad(A[q], A[q1], Bp[q1], Bp[q], rings[k].c, [Math.cos(an), Math.sin(an), 0.6]);
    }
  }
  // cratere: bordo interno che scende, fondo di lava (pulsa: mesh a parte)
  const top = rings[K].pts, inner = top.map(([x, y]) => [o.x + (x - o.x) * 0.78, o.y + (y - o.y) * 0.78, o.h - 14]);
  for (let q = 0; q < Q; q++) { const q1 = (q + 1) % Q, an = ((q + 0.5) / Q) * TAU; g.quad(top[q], top[q1], inner[q1], inner[q], '#2a1a14', [-Math.cos(an), -Math.sin(an), 0.5]); }
  B.lava.push({ x: o.x, y: o.y, z: o.h - 13, r: o.r * 0.3 });
  B.glow.push(o.x, o.y, o.h + 10, o.r * 0.9, 1, 0.45, 0.12);
}
function hillG(g, o, B) {
  const K = 13, r = rng(Math.floor(o.v * 1e6) + 13), pal = HILL_PAL[o.pal] || HILL_PAL.grass, n = o.pts.length / 2;
  const colAt = (f) => { const x = f * (pal.length - 1), i = Math.min(pal.length - 2, Math.floor(x)); return mix(pal[i], pal[i + 1], x - i); };
  let ox = 0, oy = 0;
  const rings = [];
  for (let k = 0; k <= K; k++) {
    const f = Math.min(1, k / K), rho = Math.sqrt(1 - f) * (k ? 0.98 : 1), h = o.h * f;
    ox += (r() - 0.5) * o.r * 0.04; oy += (r() - 0.5) * o.r * 0.04;
    const cx = o.x + ox * f, cy = o.y + oy * f, pts = [];
    for (let i = 0; i < n; i++) pts.push([cx + (o.pts[i * 2] - o.x) * rho, cy + (o.pts[i * 2 + 1] - o.y) * rho, h - (k === 0 ? 1 : 0)]);
    rings.push({ pts, c: colAt(f), rho, cx, cy });
  }
  // superficie liscia: la luce si calcola per vertice dalla pendenza del paraboloide
  const vcol = (k, i) => {
    const R0 = rings[k], p = R0.pts[i], dx = p[0] - R0.cx, dy = p[1] - R0.cy, d = Math.hypot(dx, dy) || 1;
    const R = d / Math.max(0.05, R0.rho), slope = (2 * o.h * R0.rho) / R; // dh/dr
    const nx = (dx / d) * slope, ny = (dy / d) * slope, l = Math.hypot(nx, ny, 1);
    const kk = LIGHT.amb + LIGHT.dif * Math.max(0, (nx * SUN[0] + ny * SUN[1] + SUN[2]) / l);
    return shade(R0.c, (kk - 0.95) * 1.1);
  };
  const VC = rings.map((_, k) => rings[k].pts.map((__, i) => vcol(k, i)));
  const save = LIGHT.dif; LIGHT.dif = 0; const sa = LIGHT.amb; LIGHT.amb = 1;
  for (let k = 0; k < K; k++) {
    const A = rings[k].pts, Bp = rings[k + 1].pts;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, mx = A[i][0] - o.x, my = A[i][1] - o.y;
      g.tri(A[i], A[j], Bp[j], VC[k][i], VC[k][j], VC[k + 1][j], [mx, my, 2]);
      g.tri(A[i], Bp[j], Bp[i], VC[k][i], VC[k + 1][j], VC[k + 1][i], [mx, my, 2]);
    }
  }
  LIGHT.dif = save; LIGHT.amb = sa;
  for (const t of o.trees) (t.type === 'pine' ? pineG(B.at(t.x, t.y), t, B.snow) : treeG(B.at(t.x, t.y), t));
}
function solidG(g, d) {
  const r = d.r, h = d._h;
  switch (d.type) {
    case 'tires':
      for (const z of [0, 5, 10]) g.cyl(d.x, d.y, r, r, z + 0.3, z + 4.8, 10, z === 5 ? '#262626' : '#161616', z === 10 ? '#1b1b1b' : null);
      g.cyl(d.x, d.y, r * 0.62, r * 0.62, 15, 15.2, 10, d.v > 0.5 ? '#e63946' : '#f1faee', d.v > 0.5 ? '#e63946' : '#f1faee');
      g.cyl(d.x, d.y, r * 0.35, r * 0.35, 15.2, 15.4, 8, '#0d0d0d', '#0d0d0d');
      break;
    case 'barrel': {
      const body = d.v > 0.5 ? '#1f6fb2' : '#e2a72e';
      g.cyl(d.x, d.y, r, r, 0, 19, 10, body, body);
      for (const z of [5, 13]) g.cyl(d.x, d.y, r + 0.4, r + 0.4, z, z + 1.4, 10, shade(body, -0.35));
      break;
    }
    case 'crate':
      g.box(d.x, d.y, r * 2, r * 2, d.rot, 0, h, '#a06c35', '#b8823f');
      g.box(d.x, d.y, r * 1.7, r * 1.7, d.rot, h, h + 0.4, '#7a5025', '#a9773a');
      break;
    default: {
      const b = d._b, t = d._t, c = ROCK_C[d.type] || ROCK_C.rock, n = b.length / 2;
      for (let e = 0; e < n; e++) {
        const i = e * 2, j = ((e + 1) % n) * 2;
        g.quad([b[i], b[i + 1], -1], [b[j], b[j + 1], -1], [t[j], t[j + 1], h], [t[i], t[i + 1], h], c[0], [(b[i] + b[j]) / 2 - d.x, (b[i + 1] + b[j + 1]) / 2 - d.y, 0.4]);
      }
      g.cap(t, h, c[1]);
    }
  }
}
function spireG(g, o) {
  const b = o._b, base = o.dark ? '#2b1f1c' : '#a5532d';
  for (let e = 0; e < 5; e++) {
    const i = e * 2, j = ((e + 1) % 5) * 2;
    g.tri([b[i], b[i + 1], 0], [b[j], b[j + 1], 0], [o._ax, o._ay, o.h], base, base, shade(base, 0.15), [(b[i] + b[j]) / 2 - o.x, (b[i + 1] + b[j + 1]) / 2 - o.y, 0.3]);
  }
}
function shipG(B, o) {
  const g = B.at(o.x, o.y), hp = o._h;
  g.prism(hp, -2, 7, '#a3242c', null);
  g.prism(hp, 7, 24, '#22303f', '#6d7a70');
  for (const p of o._parts) boxG(B, p);
}
function craneG(g, o) {
  const h = o.h, col = o._col, dk = shade(col, -0.25);
  for (const [x, y] of o._legs) g.cyl(x, y, 3.6, 3.2, 0, h, 4, dk, null, Math.PI / 4);
  for (const [a, b] of [[0, 1], [2, 3], [1, 2], [3, 0]]) { const [x0, y0] = o._legs[a], [x1, y1] = o._legs[b]; g.beam(x0, y0, x1, y1, 3, h * 0.6 - 3, h * 0.6, dk); }
  const P = (lx, ly) => local(o, lx, ly);
  { const [ax, ay] = P(-130, 0), [bx, by] = P(360, 0); g.beam(ax, ay, bx, by, 20, h - 6, h, col); }
  for (const lx of [-51, 51]) { const [ax, ay] = P(lx, -44), [bx, by] = P(lx, 44); g.beam(ax, ay, bx, by, 10, h - 10, h - 4, shade(col, -0.3)); }
  { const [px, py] = P(-95, 0); g.box(px, py, 50, 32, o.rot, h, h + 16, '#f2c230', '#e0b020'); }
  // carrello, cavo e pinza si muovono lungo il braccio (vedi buildLife)
}
function trolleyG(h) {
  const g = new Geo();
  g.box(0, 0, 24, 28, 0, h - 8, h + 3, '#333333', '#444444');
  g.cyl(-3, 0, 0.8, 0.8, 50, h - 8, 3, '#222222'); g.cyl(3, 0, 0.8, 0.8, 50, h - 8, 3, '#222222');
  g.box(0, 0, 20, 84, 0, 44, 50, '#f2c230', '#f7d44a');
  return g;
}
function floodG(g, o, B) {
  g.cyl(o.x, o.y, 3.5, 2.8, 0, o.h, 6, '#8d949c');
  const fx = Math.cos(o.rot), fy = Math.sin(o.rot);
  g.box(o.x, o.y, 22, 56, o.rot, o.h - 8, o.h + 8, '#3a3f46', '#30353b');
  const [ax, ay] = local(o, 11.3, -24), [bx, by] = local(o, 11.3, 24);
  g.quad([ax, ay, o.h - 6], [bx, by, o.h - 6], [bx, by, o.h + 6], [ax, ay, o.h + 6], '!#fffbe6', [fx, fy, 0]);
  if (B.night || B.id === 'stadium') B.glow.push(o.x + fx * 14, o.y + fy * 14, o.h, 70, 1, 0.98, 0.85);
}
function tankG(g, o) { g.cyl(o.x, o.y, o.r, o.r, 0, o.h, 14, '#b9c0c6', '#e4e8eb'); g.cyl(o.x, o.y, 6, 6, o.h, o.h + 3, 6, '#7d868e', '#7d868e'); }
function boardG(g, b) {
  const [ax, ay, bx, by] = b._a, fx = b._f[0], fy = b._f[1];
  for (const u of [0.15, 0.85]) { const x = ax + (bx - ax) * u - fx * 16, y = ay + (by - ay) * u - fy * 16; g.cyl(x, y, 1.6, 1.6, 0, 27, 4, '#4b4f57'); g.beam(x, y, x + fx * 16, y + fy * 16, 2.5, 4, 7, '#4b4f57'); }
  // retro grigio (il fronte con la pubblicità è una mesh a parte)
  const lx = -fx * 20, ly = -fy * 20;
  g.quad([ax - fx * 0.3, ay - fy * 0.3, 3], [bx - fx * 0.3, by - fy * 0.3, 3], [bx + lx - fx * 0.3, by + ly - fy * 0.3, 28], [ax + lx - fx * 0.3, ay + ly - fy * 0.3, 28], '#6b7079', [-fx, -fy, 0.6]);
}
function gantryG(g, gt) {
  const hB = 80, span = gt.span;
  for (const sd of [-1, 1]) g.box(gt.x + gt.nx * sd * span, gt.y + gt.ny * sd * span, 12, 12, gt.h, 0, hB, '#3a3d44', '#30333a');
  const a = [gt.x - gt.nx * (span + 8), gt.y - gt.ny * (span + 8)], b = [gt.x + gt.nx * (span + 8), gt.y + gt.ny * (span + 8)];
  g.beam(a[0], a[1], b[0], b[1], 18, hB - 18, hB, '#30343b', '#30343b');
}

// barche: piccole mesh a parte (dondolano e quelle a motore girano in tondo)
function boatMesh(o, mat) {
  const g = new Geo(), L = o.len, W = L * 0.36;
  if (o.kind === 'buoy') { g.cyl(0, 0, 7, 5, -2, 9, 8, '#e63946', '#ffffff'); return g.mesh(mat); }
  const pts = [L / 2, 0, L * 0.2, W * 0.45, -L * 0.2, W / 2, -L / 2, W * 0.4, -L / 2, -W * 0.4, -L * 0.2, -W / 2, L * 0.2, -W * 0.45];
  g.prism(pts, -2, 6, '#ffffff', '#f2f2f2');
  g.box(-L * 0.08, 0, L * 0.4, W * 0.55, 0, 6, 11, o.kind === 'motor' ? '#1f6fb2' : '#c9a57a', o.kind === 'motor' ? '#2a7fc4' : '#d8b58a');
  if (o.kind === 'sail') {
    const mx = L * 0.1;
    g.cyl(mx, 0, 1, 0.8, 6, 74, 4, '#8a8f96');
    const sc = o.v > 0.7 ? '#ffd6a5' : '#fbfbfb';
    g.tri([mx, 0, 72], [mx, 0, 12], [mx - L * 0.55, 0, 12], sc, sc, sc, [0.3, 1, 0.2]);
  }
  return g.mesh(mat);
}

// auto parcheggiate: due scatole (carrozzeria e abitacolo) dentro la geometria statica
function parkedG(g, c) {
  const spec = CARS[c.car], col = CAR_COLORS[c.c], L = spec.len, W = spec.wid, ca = Math.cos(c.a), sa = Math.sin(c.a);
  const hb = CAR_H[spec.type] || 12, cab = CABIN[spec.type];
  g.box(c.x, c.y, L * 0.96, W * 0.9, c.a, 2, hb * 0.55, col, col);
  if (cab) {
    const xm = ((cab[0] + cab[1]) / 2) * L / 2, cl = (cab[1] - cab[0]) * L / 2;
    g.box(c.x + ca * xm, c.y + sa * xm, cl, W * cab[2], c.a, hb * 0.55, hb, '#1a2433', shade(col, 0.1), 0.85);
  }
}

/* ---------- texture disegnate al volo ---------- */
function tex(c, srgb = true) { const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; }
// facciate: 8×8 finestre; R = vetro, G = accesa di notte, B = luce fredda
function windowCanvas() {
  const c = cv(256, 256), g = c.getContext('2d'), r = rng(4242);
  g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    const on = r() < 0.34, cold = r() < 0.15;
    g.fillStyle = `rgb(255,${on ? 255 : 0},${cold ? 255 : 0})`;
    g.fillRect(i * 32 + 3, j * 32 + 10, 26, 16);
  }
  return c;
}
function softRect(w, h, pad, alpha) {
  const c = cv(w, h), g = c.getContext('2d');
  for (let k = 0; k < pad; k++) {
    g.fillStyle = `rgba(0,0,0,${alpha / pad})`;
    const r = Math.min(w, h) * 0.3;
    g.beginPath(); g.roundRect(k, k, w - 2 * k, h - 2 * k, Math.max(1, r - k)); g.fill();
  }
  return c;
}
function glowCanvas() {
  const c = cv(64, 64), g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return c;
}
function beamCanvas() { // fascio dei fari sull'asfalto (dall'auto verso +x)
  const c = cv(128, 128), g = c.getContext('2d');
  const gr = g.createRadialGradient(0, 64, 0, 0, 64, 128);
  gr.addColorStop(0, 'rgba(255,240,200,0.9)'); gr.addColorStop(0.5, 'rgba(255,230,180,0.35)'); gr.addColorStop(1, 'rgba(255,230,180,0)');
  g.fillStyle = gr; g.beginPath(); g.moveTo(0, 56); g.lineTo(128, 0); g.lineTo(128, 128); g.lineTo(0, 72); g.closePath(); g.fill();
  return c;
}
function waveCanvas() {
  const c = cv(256, 256), g = c.getContext('2d'), r = rng(77);
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineCap = 'round';
  for (let k = 0; k < 22; k++) {
    const x = r() * 256, y = r() * 256, l = 18 + r() * 30;
    g.lineWidth = 1.5 + r() * 2;
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) { g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + l / 2, y + oy - 5, x + ox + l, y + oy); g.stroke(); }
  }
  return c;
}
function stripeCanvas(a, b) { const c = cv(2, 1), g = c.getContext('2d'); g.fillStyle = a; g.fillRect(0, 0, 1, 1); g.fillStyle = b; g.fillRect(1, 0, 1, 1); return c; }
function boostCanvas() {
  const c = cv(144, 96), g = c.getContext('2d');
  g.fillStyle = 'rgba(0,220,255,0.28)'; g.beginPath(); g.roundRect(2, 2, 140, 92, 16); g.fill();
  g.strokeStyle = '#29e7ff'; g.lineWidth = 4; g.stroke();
  return c;
}
function chevronCanvas() {
  const c = cv(64, 64), g = c.getContext('2d');
  g.strokeStyle = '#8ff6ff'; g.lineWidth = 9; g.lineCap = 'round'; g.lineJoin = 'round';
  g.beginPath(); g.moveTo(18, 8); g.lineTo(44, 32); g.lineTo(18, 56); g.stroke();
  return c;
}
function bannerCanvas() {
  const c = cv(256, 32), g = c.getContext('2d');
  g.fillStyle = '#ff2d55'; g.fillRect(0, 0, 256, 32);
  g.fillStyle = '#fff'; g.font = '22px "Russo One", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('TURBO RUSH', 128, 17);
  return c;
}

const PART_VS = `
attribute float size; attribute vec4 col; varying vec4 vCol; uniform float scale;
void main() { vCol = col; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = max(1.0, size * scale / -mv.z); gl_Position = projectionMatrix * mv; }`;
const PART_FS = `
varying vec4 vCol; uniform sampler2D map; uniform float soft;
void main() {
  vec4 t = texture2D(map, gl_PointCoord);
  float a = vCol.a * mix(step(0.5, t.a), t.a, soft);
  if (a < 0.01) discard;
  gl_FragColor = vec4(vCol.rgb, a);
  #include <colorspace_fragment>
}`;
const WIN_VS = `
#include <fog_pars_vertex>
varying vec3 vC; varying vec2 vUv;
void main() { vC = color; vUv = uv; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const WIN_FS = `
#include <fog_pars_fragment>
uniform sampler2D map; uniform float night; uniform vec3 glass; uniform vec3 litA; uniform vec3 litB;
varying vec3 vC; varying vec2 vUv;
void main() {
  vec4 t = texture2D(map, vUv);
  vec3 w = mix(glass, t.b > 0.5 ? litB : litA, t.g * night);
  gl_FragColor = vec4(mix(vC, w, t.r), 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// pubblico: una figura (busto, testa, capelli) ripetuta per ogni tifoso; il salto si calcola nella GPU
const CROWD_VS = `
#include <fog_pars_vertex>
attribute float lum; attribute float part; attribute vec4 ip; attribute vec4 ic;
uniform float time; uniform vec3 tint; uniform vec3 skin0; uniform vec3 skin1; uniform vec3 skin2;
varying vec3 vC;
void main() {
  float j = max(0.0, sin(time * 6.0 + ip.w * 4.0) - 0.78) * 16.0;
  vec3 sk = ic.a < 0.5 ? skin0 : ic.a < 1.5 ? skin1 : skin2;
  vec3 hair = mix(vec3(0.015, 0.01, 0.008), vec3(0.32, 0.2, 0.07), fract(ip.w * 3.7));
  vec3 c = part < 0.5 ? ic.rgb : part < 1.5 ? sk : hair;
  vC = c * lum * tint;
  vec4 mvPosition = modelViewMatrix * vec4(position + vec3(ip.x, ip.y + j, ip.z), 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const CROWD_FS = `
#include <fog_pars_fragment>
varying vec3 vC;
void main() {
  gl_FragColor = vec4(vC, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;
// bandiere: il drappo gira attorno all'asta e un'onda lo percorre (come nel 2D)
const FLAG_VS = `
#include <fog_pars_vertex>
attribute vec3 ip; attribute vec3 ic;
uniform float time; uniform vec3 tint; uniform vec2 sun;
varying vec3 vC;
void main() {
  float a = -0.6 + sin(time * 3.0 + ip.z * 10.0) * 0.15, u = position.x / 30.0, ph = time * 8.0 + ip.z * 9.0 - u * 4.0;
  float w = sin(ph) * 4.0 * u, ca = cos(a), sa = sin(a);
  vec3 p = vec3(ip.x + ca * position.x - sa * w, position.y - u * 1.5, ip.y + sa * position.x + ca * w);
  float k = 0.6 + 0.46 * abs(-sa * sun.x + ca * sun.y) + 0.1 * cos(ph);
  vC = ic * pow(clamp(k, 0.0, 1.2), 2.2) * tint;
  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
// colori con la sola luce del sole cotta (senza tinta notturna): per le parti illuminate dalle luci di three.js
function flatLight(fn) {
  const s = { amb: LIGHT.amb, dif: LIGHT.dif, tint: LIGHT.tint };
  LIGHT.amb = 1; LIGHT.dif = 0; LIGHT.tint = ONE;
  try { return fn(); } finally { Object.assign(LIGHT, s); }
}
let CROWD_BASE = null;
function crowdBase() {
  if (CROWD_BASE) return CROWD_BASE;
  const save = LIGHT.tint; LIGHT.tint = ONE;
  const g = new Geo();
  g.box(0, 0, 4.6, 4.6, 0, 0, 8.6, '#ffffff', '#ffffff'); const nb = g.p.length / 3;
  g.box(0, 0, 3.2, 3.2, 0, 8.6, 11.8, '#ffffff', '#ffffff');
  LIGHT.tint = save;
  const n = g.p.length / 3, part = new Float32Array(n), lum = new Float32Array(n);
  for (let i = 0; i < n; i++) { part[i] = i < nb ? 0 : i >= n - 6 ? 2 : 1; lum[i] = g.c[i * 3]; } // gli ultimi 6 vertici: sommità della testa
  return (CROWD_BASE = { pos: new Float32Array(g.p), lum, part });
}
// involucro del dirigibile: la scritta corre lungo i fianchi (u = giro attorno all'asse, v = da prua a poppa)
function blimpCanvas() {
  const c = cv(512, 512), g = c.getContext('2d');
  g.fillStyle = '#eef1f4'; g.fillRect(0, 0, 512, 512);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 60, 512); g.fillRect(452, 0, 60, 512);
  g.fillStyle = '#ff2d55'; g.fillRect(170, 70, 7, 372); g.fillRect(335, 70, 7, 372);
  g.font = '64px "Russo One", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (const [u, rot] of [[128, -Math.PI / 2], [384, Math.PI / 2]]) {
    g.save(); g.translate(u, 256); g.rotate(rot); g.scale(0.62, 1);
    g.fillStyle = '#ff2d55'; g.fillText('TURBO RUSH', 0, 2);
    g.restore();
  }
  return c;
}
// ombre delle nuvole (come nel 2D): 4 nuvole che si ripetono ogni CLOUD_P unità
const CLOUD_P = 3400;
// rotolacampo: anelli di rami intrecciati
function weedGeo() {
  const r = rng(91), pos = [], nrm = [];
  for (let k = 0; k < 6; k++) {
    const t = new THREE.TorusGeometry(0.7 + r() * 0.3, 0.1, 3, 12).toNonIndexed();
    t.rotateX(r() * TAU); t.rotateY(r() * TAU); t.rotateZ(r() * TAU);
    pos.push(...t.attributes.position.array); nrm.push(...t.attributes.normal.array);
    t.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.computeBoundingSphere();
  return g;
}

// tasselli di terreno: piano 1×1 disteso (scalato alla dimensione del tassello)
const PLANE = (() => { const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); return g; })();
const MAXP = 700;

export class Renderer3D {
  constructor(r2, canvas) {
    this.r2 = r2; this.c = canvas;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
    this.gl.setClearColor(0x000000, 1);
    this.aniso = Math.min(8, this.gl.capabilities.getMaxAnisotropy());
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 10, 6000);
    this.quality = 'high'; this.time = 0; this.shake = 0; this.frame = 0;
    this.cam = { x: 0, y: 0, z: 1 }; this.yaw = 0; this.zoom = 1; this.fit = 1;
    this.amb = new THREE.AmbientLight(0xffffff, 0.32 * Math.PI);
    this.sun = new THREE.DirectionalLight(0xffffff, 0.78 * Math.PI); this.sun.position.set(-0.42, 1, -0.56);
    this.scene.add(this.amb, this.sun);
    this.matV = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.winTex = tex(windowCanvas(), false);
    this.matWin = new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), map: { value: this.winTex }, night: { value: 0 }, glass: { value: new THREE.Color('#24324a') }, litA: { value: new THREE.Color('#ffc870') }, litB: { value: new THREE.Color('#9cc8ff') } },
      vertexShader: WIN_VS, fragmentShader: WIN_FS, vertexColors: true, fog: true, side: THREE.DoubleSide,
    });
    this.shadowTex = tex(softRect(64, 40, 7, 0.5));
    this.glowTex = tex(glowCanvas());
    this.beamTex = tex(beamCanvas());
    this.world = new THREE.Group(); this.tileGroup = new THREE.Group(); this.carGroup = new THREE.Group();
    this.scene.add(this.world, this.tileGroup, this.carGroup);
    this.tiles = new Map(); this.paintCv = cv(512, 512); this.paintLo = cv(256, 256); this.nightCvs = new Map(); this.lightSpr = lightSprite();
    this.cars = new Map(); this.carTex = new Map();
    this.v3 = new THREE.Vector3(); this.v3b = new THREE.Vector3();
    // particelle (polvere, fumo, scintille) e bagliori notturni: punti con la stessa texture morbida
    this.parts = this.points(MAXP, false); this.scene.add(this.parts.obj);
    // sgommate: quadrilateri sull'asfalto aggiunti man mano
    this.skidGeo = new THREE.BufferGeometry();
    this.skidPos = new Float32Array(1700 * 2 * 6 * 3);
    this.skidGeo.setAttribute('position', new THREE.BufferAttribute(this.skidPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.skidMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false });
    this.skidMesh = new THREE.Mesh(this.skidGeo, this.skidMat); this.skidMesh.frustumCulled = false; this.skidMesh.renderOrder = 1;
    this.scene.add(this.skidMesh);
    this.skidN = 0; this.skidHead = NaN;
    // ombre morbide che si muovono (uccelli, dirigibile, rotolacampo): quadrilateri sul terreno
    this.blobMax = 48;
    const bg = new THREE.BufferGeometry(), buv = new Float32Array(this.blobMax * 12);
    for (let i = 0; i < this.blobMax; i++) buv.set([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], i * 12);
    this.blobPos = new Float32Array(this.blobMax * 18); this.blobCol = new Float32Array(this.blobMax * 24);
    bg.setAttribute('position', new THREE.BufferAttribute(this.blobPos, 3).setUsage(THREE.DynamicDrawUsage));
    bg.setAttribute('color', new THREE.BufferAttribute(this.blobCol, 4).setUsage(THREE.DynamicDrawUsage));
    bg.setAttribute('uv', new THREE.BufferAttribute(buv, 2));
    bg.setDrawRange(0, 0);
    this.blobGeo = bg; this.blobN = 0;
    this.blobMesh = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ map: this.glowTex, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    this.blobMesh.frustumCulled = false; this.blobMesh.renderOrder = 1;
    this.scene.add(this.blobMesh);
    canvas.addEventListener('webglcontextrestored', () => this.clearTiles());
    this.resize();
  }

  points(max, additive) {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(max * 3), col = new Float32Array(max * 4), size = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('col', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.glowTex }, scale: { value: 500 }, soft: { value: 1 } }, vertexShader: PART_VS, fragmentShader: PART_FS,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const obj = new THREE.Points(g, mat); obj.frustumCulled = false; obj.renderOrder = 3;
    g.setDrawRange(0, 0);
    return { obj, g, pos, col, size, mat, n: 0, max };
  }

  get particles() { return this.r2.particles; }
  get skids() { return this.r2.skids; }

  resize() {
    this.w = window.innerWidth; this.h = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 2 : 1);
    const maxPx = this.quality === 'high' ? 2.4e6 : 1.1e6, px = this.w * this.h * dpr * dpr;
    if (px > maxPx) dpr *= Math.sqrt(maxPx / px);
    this.dpr = dpr;
    this.gl.setPixelRatio(dpr); this.gl.setSize(this.w, this.h, false);
    const asp = this.w / Math.max(1, this.h);
    // campo visivo: ~68° in orizzontale, tra 42° e 70° in verticale; in verticale (telefono) la camera arretra
    const vf = clamp((2 * Math.atan(Math.tan((68 * Math.PI) / 360) / asp) * 180) / Math.PI, 42, 70);
    this.camera.fov = vf; this.camera.aspect = asp; this.camera.updateProjectionMatrix();
    this.fit = asp < 1 ? 1 + 0.45 * (1 - asp) : 1;
    this.baseZoom = 1;
    const tr = this.quality === 'high' ? 512 : 256;
    if (tr !== this.tileRes) { this.tileRes = tr; this.paintCv.width = this.paintCv.height = tr; this.paintLo.width = this.paintLo.height = tr / 2; this.nightCvs.clear(); this.clearTiles(); }
    this.parts.mat.uniforms.scale.value = (this.h * dpr) / (2 * Math.tan((vf * Math.PI) / 360));
    if (this.glow) this.glow.mat.uniforms.scale.value = this.parts.mat.uniforms.scale.value;
    if (this.flakes) this.flakes.mat.uniforms.scale.value = this.parts.mat.uniforms.scale.value;
  }
  checkSize() { if (window.innerWidth !== this.w || window.innerHeight !== this.h) this.resize(); }

  /* ---------- pista: tutto ciò che non cambia durante la gara ---------- */
  setTrack(track) {
    const r2 = this.r2;
    // i percorsi della pista creati dal 2D si registrano, per ritagliarne i tratti tassello per tassello
    const P0 = globalThis.Path2D;
    try { globalThis.Path2D = RecPath; r2.setTrack(track); } finally { globalThis.Path2D = P0; }
    const sc0 = r2.sc;
    this.trackPaths = [r2.road, ...r2.walls, sc0.gravelP, sc0.rubber, sc0.marks, sc0.patches, sc0.kerbP, ...sc0.edgeLines].every((q) => q && q.c) ? true : null;
    this.track = track; this.theme = r2.theme; this.id = track.theme; this.night = !!this.theme.night; this.race = null;
    this.disposeGroup(this.world); this.clearTiles();
    for (const e of this.cars.values()) this.dropCar(e);
    this.cars.clear();
    const th = this.theme;
    LIGHT.tint = this.night ? [0.42, 0.47, 0.66] : th.ember ? [0.95, 0.86, 0.82] : [1, 1, 1];
    const lt = LIGHT.tint.map(toLin);
    this.amb.color.setRGB(lt[0], lt[1], lt[2]); this.sun.color.setRGB(lt[0], lt[1], lt[2]);
    this.sun.intensity = (this.night ? 0.35 : 0.78) * Math.PI;
    this.matWin.uniforms.night.value = this.night ? 1 : 0;
    this.matWin.uniforms.glass.value.set(this.night ? '#141b29' : '#2a3a55');
    const fogC = this.night ? '#0b1020' : th.ember ? '#2a1814' : mix(th.ground[0], '#d8e8f2', 0.45);
    this.scene.background = new THREE.Color(fogC);
    this.scene.fog = new THREE.Fog(fogC, 1200, 2900);
    this.skidMat.color.set(th.skid.startsWith('rgba') ? th.skid.replace(/rgba\(([^,]+),([^,]+),([^,]+),[^)]+\)/, 'rgb($1,$2,$3)') : th.skid);
    this.skidMat.opacity = Math.min(0.6, parseFloat((th.skid.match(/,\s*([\d.]+)\)$/) || [0, 0.3])[1]) * 1.3);
    this.skidN = 0; this.skidHead = NaN; this.skidGeo.setDrawRange(0, 0);
    this.buildBase();
    this.buildWalls();
    this.buildScenery();
    this.buildItems();
  }
  disposeGroup(grp) {
    grp.traverse((o) => {
      if (o.geometry && o.geometry !== PLANE) o.geometry.dispose();
      const m = o.material;
      if (m && m !== this.matV && m !== this.matWin) { if (m.map && !m.map.shared) m.map.dispose(); m.dispose(); }
    });
    grp.clear();
  }

  // dipinge con il codice 2D il terreno della zona [x0,x1]×[y0,y1] in ctx, a k pixel per unità
  paint(ctx, x0, y0, x1, y1, k, W, H) {
    const r2 = this.r2, sc = r2.sc, tr = this.track;
    ctx.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
    r2.view = { x0: x0 - 40, y0: y0 - 40, x1: x1 + 40, y1: y1 + 40 };
    r2.cam.x = (x0 + x1) / 2; r2.cam.y = (y0 + y1) / 2;
    const parked = sc.sc.parked, items = tr.items, crowds = sc.crowds;
    sc.sc.parked = []; sc.crowds = []; // auto parcheggiate e pubblico sono oggetti 3D
    sc.ground(ctx);
    if (this.trackPaths) {
      // solo i tratti dei percorsi che toccano questa zona (più il margine delle linee più larghe)
      const cut = (q) => clipPath(q, x0, y0, x1, y1, tr.wallDist + 40);
      const keep = { g: sc.gravelP, r: sc.rubber, m: sc.marks, p: sc.patches, k: sc.kerbP, e: sc.edgeLines };
      sc.gravelP = cut(keep.g); sc.rubber = cut(keep.r); sc.marks = cut(keep.m); sc.patches = cut(keep.p); sc.kerbP = cut(keep.k); sc.edgeLines = keep.e.map(cut);
      try { sc.drawTrack(ctx, cut(r2.road), r2.walls.map(cut)); } finally { sc.gravelP = keep.g; sc.rubber = keep.r; sc.marks = keep.m; sc.patches = keep.p; sc.kerbP = keep.k; sc.edgeLines = keep.e; }
    } else sc.drawTrack(ctx, r2.road, r2.walls);
    tr.items = items.filter((it) => it.type === 'oil' || it.type === 'mud'); r2.drawItems(ctx); tr.items = items;
    if (this.race) r2.drawGrid(ctx, this.race);
    sc.lowPass(ctx, 0);
    sc.sc.parked = parked; sc.crowds = crowds;
    if (this.night) {
      // oscurità con i cerchi di luce dei lampioni (come il 2D, ma fissata nel terreno)
      // tela per l'oscurità: una per ogni misura di tassello, una nuova (temporanea) per la mappa di base
      let n = W === H && W <= 512 ? this.nightCvs.get(W) : null;
      if (!n) { n = cv(W, H); if (W === H && W <= 512) this.nightCvs.set(W, n); }
      const nc = n.getContext('2d');
      nc.setTransform(1, 0, 0, 1, 0, 0); nc.globalCompositeOperation = 'source-over'; nc.clearRect(0, 0, W, H);
      nc.fillStyle = 'rgba(4,8,30,0.72)'; nc.fillRect(0, 0, W, H);
      nc.globalCompositeOperation = 'destination-out'; nc.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); nc.globalAlpha = 0.85;
      for (const l of tr.lights) if (l.x + l.r > x0 && l.x - l.r < x1 && l.y + l.r > y0 && l.y - l.r < y1) nc.drawImage(this.lightSpr, l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
      nc.globalAlpha = 1; nc.globalCompositeOperation = 'source-over';
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(n, 0, 0);
    }
  }

  // tutta la zona della pista a bassa risoluzione, sotto ai tasselli (si vede finché un tassello non è pronto e in lontananza)
  buildBase() {
    const reg = this.track.scene.region, E = 1500;
    const x0 = reg.X0 - E, y0 = reg.Y0 - E, x1 = reg.X1 + E, y1 = reg.Y1 + E;
    const k = Math.min(0.25, 2048 / Math.max(x1 - x0, y1 - y0)), W = Math.ceil((x1 - x0) * k), H = Math.ceil((y1 - y0) * k);
    const c = cv(W, H);
    this.paint(c.getContext('2d'), x0, y0, x0 + W / k, y0 + H / k, k, W, H);
    const t = tex(c); t.anisotropy = this.aniso;
    const m = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ map: t }));
    m.position.set(x0 + W / k / 2, -1.5, y0 + H / k / 2); m.scale.set(W / k, 1, H / k);
    const out = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ color: new THREE.Color(this.night ? '#20242c' : this.theme.ground[0]) }));
    out.position.set((x0 + x1) / 2, -3, (y0 + y1) / 2); out.scale.set(40000, 1, 40000);
    // dopo i tasselli e lo scenario: la scheda grafica scarta subito i pixel già coperti
    m.renderOrder = out.renderOrder = 1;
    this.world.add(m, out);
  }

  clearTiles() {
    for (const e of this.tiles.values()) { e.mesh.material.map.dispose(); e.mesh.material.dispose(); }
    this.tiles.clear(); if (this.tileGroup) this.tileGroup.clear();
  }
  // lo = metà risoluzione (terreno lontano); e = tassello esistente da ridipingere a piena risoluzione
  makeTile(tx, ty, lo = false, e = null) {
    const R = lo ? this.tileRes / 2 : this.tileRes, c = lo ? this.paintLo : this.paintCv, x0 = tx * TS, y0 = ty * TS;
    this.paint(c.getContext('2d'), x0, y0, x0 + TS, y0 + TS, R / TS, R, R);
    const t = tex(c); t.anisotropy = this.aniso;
    this.gl.initTexture(t); // caricata subito: la tela si riusa per il tassello successivo
    if (e) { e.mesh.material.map.dispose(); e.mesh.material.map = t; e.lo = lo; return e; }
    const mesh = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ map: t }));
    mesh.position.set(x0 + TS / 2, 0, y0 + TS / 2); mesh.scale.set(TS, 1, TS);
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    this.tileGroup.add(mesh);
    e = { mesh, frame: this.frame, lo };
    this.tiles.set(tx * 65536 + ty, e);
    return e;
  }
  // trapezio di terreno inquadrato dalla camera (punti x,y) e i tasselli che lo toccano
  groundView() {
    const cam = this.camera, P = [], MAXD = 3000, o = this.v3, d = this.v3b;
    for (const [nx, ny] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      o.set(nx, ny, -1).unproject(cam); d.set(nx, ny, 1).unproject(cam).sub(o).normalize();
      let t = MAXD; if (d.y < -1e-3) t = Math.min(MAXD, -o.y / d.y);
      P.push(o.x + d.x * t, o.z + d.z * t);
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i += 2) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); }
    this.gpoly = P; this.gbox = { x0, y0, x1, y1 };
    this.r2.view = { x0: x0 - 30, y0: y0 - 30, x1: x1 + 30, y1: y1 + 30 };
    return { x0, y0, x1, y1, P };
  }
  // Il terreno lontano dalla camera (in verticale la vista arriva fino alla nebbia) si dipinge a metà
  // risoluzione: lì un'unità del mondo occupa meno di un pixel, e costa un quarto. Avvicinandosi si ridipinge.
  updateTiles(budget) {
    this.frame++;
    const { x0, y0, x1, y1, P } = this.groundView(), f = this.focus || { x: this.cam.x, y: this.cam.y };
    const need = [], cpx = this.camera.position.x, cpz = this.camera.position.z, FAR = 1300, NEAR = FAR - 150;
    const tx0 = Math.floor(x0 / TS), tx1 = Math.floor(x1 / TS), ty0 = Math.floor(y0 / TS), ty1 = Math.floor(y1 / TS);
    for (let tx = tx0; tx <= tx1; tx++) for (let ty = ty0; ty <= ty1; ty++) {
      if (!rectInPoly(tx * TS, ty * TS, TS, P)) continue;
      const cx = (tx + 0.5) * TS, cy = (ty + 0.5) * TS;
      need.push([tx, ty, (cx - f.x) ** 2 + (cy - f.y) ** 2, Math.hypot(cx - cpx, cy - cpz)]);
    }
    need.sort((a, b) => a[2] - b[2]);
    let made = 0, cost = 0;
    for (const [tx, ty, , dc] of need) {
      const k = tx * 65536 + ty;
      let e = this.tiles.get(k);
      if (e) {
        this.tiles.delete(k); this.tiles.set(k, e); e.frame = this.frame;
        if (e.lo && dc < NEAR && cost < budget) { this.makeTile(tx, ty, false, e); made++; cost += 1; }
        continue;
      }
      if (cost >= budget) continue;
      const lo = dc > FAR;
      e = this.makeTile(tx, ty, lo); made++; cost += lo ? 0.25 : 1;
    }
    for (const e of this.tiles.values()) e.mesh.visible = e.frame === this.frame;
    const MAX = need.length + 24;
    if (this.tiles.size > MAX) {
      for (const [k, e] of this.tiles) {
        if (this.tiles.size <= MAX) break;
        if (e.frame === this.frame) continue;
        this.tileGroup.remove(e.mesh); e.mesh.material.map.dispose(); e.mesh.material.dispose(); this.tiles.delete(k);
      }
    }
    return made;
  }

  /* ---------- muretti ---------- */
  buildWalls() {
    const tr = this.track, N = tr.N, s = tr.s, open = tr.open, th = this.theme, ch = new Chunks(900);
    const t = tex(stripeCanvas(th.wall[0], th.wall[1])); t.wrapS = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.anisotropy = this.aniso;
    const mat = new THREE.MeshBasicMaterial({ map: t, vertexColors: true });
    for (const w of this.r2.sc.wallPts) {
      const side = w.side, di = (tr.wallDist - 5) * side, dout = (tr.wallDist + 5) * side, len = w.len;
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        if (open[i] || open[j]) continue;
        const a = s[i], b = s[j], u0 = len[i] / 36, u1 = len[i + 1] / 36;
        const ia = [a.x + a.nx * di, a.y + a.ny * di], ib = [b.x + b.nx * di, b.y + b.ny * di];
        const oa = [a.x + a.nx * dout, a.y + a.ny * dout], ob = [b.x + b.nx * dout, b.y + b.ny * dout];
        const g = ch.at(a.x, a.y, true), nIn = [-a.nx * side, -a.ny * side, 0], nOut = [a.nx * side, a.ny * side, 0];
        g.quad([ia[0], ia[1], -1], [ib[0], ib[1], -1], [ib[0], ib[1], WALL_H], [ia[0], ia[1], WALL_H], '#d8d8d8', nIn, [u0, 0, u1, 0, u1, 1, u0, 1]);
        g.quad([oa[0], oa[1], -1], [ob[0], ob[1], -1], [ob[0], ob[1], WALL_H], [oa[0], oa[1], WALL_H], '#d8d8d8', nOut, [u0, 0, u1, 0, u1, 1, u0, 1]);
        g.quad([ia[0], ia[1], WALL_H], [ib[0], ib[1], WALL_H], [ob[0], ob[1], WALL_H], [oa[0], oa[1], WALL_H], '#ffffff', [0, 0, 1], [u0, 0, u1, 0, u1, 1, u0, 1]);
      }
      // testate dove il muro si interrompe (incroci)
      for (let i = 0; i < N; i++) {
        const j = (i + 1) % N;
        if (open[i] === open[j]) continue;
        const k = open[i] ? j : i, p = s[k], g = ch.at(p.x, p.y, true);
        const A = [p.x + p.nx * di, p.y + p.ny * di], Bq = [p.x + p.nx * dout, p.y + p.ny * dout], dir = open[i] ? -1 : 1;
        g.quad([A[0], A[1], -1], [Bq[0], Bq[1], -1], [Bq[0], Bq[1], WALL_H], [A[0], A[1], WALL_H], '#d8d8d8', [p.tx * dir, p.ty * dir, 0], [0, 0, 0.01, 0, 0.01, 1, 0, 1]);
      }
    }
    for (const m of ch.meshes(mat, mat)) this.world.add(m);
  }

  /* ---------- scenario ---------- */
  buildScenery() {
    const r2 = this.r2, sc = r2.sc, id = this.id;
    const ch = new Chunks();
    const B = { at: (x, y, uv) => ch.at(x, y, uv), night: this.night, snow: id === 'snow', id, glow: [], blink: [], neon: [], lava: [], people: [], cranes: [], flags: [] };
    this.boats = []; this.boards = []; this.dyn = [];
    for (const it of sc.tall) {
      const o = it.o, g = B.at(o.x, o.y);
      switch (it.k) {
        case 'tree': treeG(g, o); break;
        case 'pine': pineG(g, o, B.snow); break;
        case 'palm': palmG(g, o); break;
        case 'cactus': cactusG(g, o); break;
        case 'umbrella': umbrellaG(g, o); break;
        case 'flag': flagG(g, o, B); break;
        case 'lamp': lampG(g, o, B); break;
        case 'stand': standG(g, o, B); break;
        case 'box': boxG(B, o); break;
        case 'mesa': mesaG(g, o); break;
        case 'cone': coneG(g, o, B); break;
        case 'hill': hillG(g, o, B); break;
        case 'solid': solidG(g, o); break;
        case 'spire': spireG(g, o); break;
        case 'ship': shipG(B, o); break;
        case 'crane': craneG(g, o); B.cranes.push(o); break;
        case 'flood': floodG(g, o, B); break;
        case 'tank': tankG(g, o); break;
        case 'board': boardG(g, o); this.boardFace(o); break;
        case 'screen': this.screenObj(g, o); break;
        case 'boat': { const m = boatMesh(o, this.matV); if (m) { this.world.add(m); this.boats.push({ m, o }); } break; }
        case 'gantry': gantryG(g, o); this.gantryObj(o); break;
      }
    }
    for (const c of sc.sc.parked) parkedG(B.at(c.x, c.y), c);
    for (const m of ch.meshes(this.matV, this.matWin)) this.world.add(m);
    this.buildLife(B.people, B.cranes, B.flags);
    // acqua: onde che scorrono sopra mare, porto e laghi dipinti nel terreno
    this.waveTex = null;
    const water = this.track.scene.areas.filter((a) => a.kind === 'sea' || a.kind === 'harbor' || a.kind === 'lake' || a.kind === 'oasis');
    if (water.length) {
      const wt = (this.waveTex = tex(waveCanvas())); wt.wrapS = wt.wrapT = THREE.RepeatWrapping; wt.anisotropy = this.aniso;
      const mat = new THREE.MeshBasicMaterial({ map: wt, transparent: true, depthWrite: false, opacity: this.night ? 0.25 : 0.5, side: THREE.DoubleSide });
      for (const a of water) {
        const P = a.kind === 'harbor' ? (() => { const q = a.quay + 2, [x0, , x1, y1] = a.bbox; return [x0, q, x1, q, x1, y1, x0, y1]; })() : a.pts;
        const n = P.length / 2, cont = [];
        for (let i = 0; i < n; i++) cont.push(new THREE.Vector2(P[i * 2], P[i * 2 + 1]));
        const pos = [], uv = [];
        for (const tri of THREE.ShapeUtils.triangulateShape(cont, [])) for (const i of tri) { pos.push(P[i * 2], 0.25, P[i * 2 + 1]); uv.push(P[i * 2] / 300, P[i * 2 + 1] / 300); }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        const m = new THREE.Mesh(g, mat); m.renderOrder = 1; this.world.add(m);
      }
    }
    // lava nei crateri (pulsa)
    this.lavaMat = null;
    if (B.lava.length) {
      this.lavaMat = new THREE.MeshBasicMaterial({ color: 0xff6a1a });
      for (const l of B.lava) {
        const m = new THREE.Mesh(new THREE.CircleGeometry(l.r, 20), this.lavaMat);
        m.rotation.x = -Math.PI / 2; m.position.set(l.x, l.z, l.y); this.world.add(m);
      }
    }
    // bagliori (lampioni, fari, crateri) e luci lampeggianti sui grattacieli
    this.blink = B.blink; this.neon = B.neon;
    const G = B.glow, nG = G.length / 7 + B.blink.length / 4;
    if (this.glow) { this.glow.g.dispose(); this.glow.mat.dispose(); this.scene.remove(this.glow.obj); this.glow = null; }
    if (nG) {
      const P = (this.glow = this.points(nG, true));
      P.mat.uniforms.scale.value = this.parts.mat.uniforms.scale.value;
      for (let i = 0, k = 0; i < G.length; i += 7, k++) {
        P.pos.set([G[i], G[i + 2], G[i + 1]], k * 3);
        const c = [toLin(G[i + 4]), toLin(G[i + 5]), toLin(G[i + 6])];
        P.col.set([c[0], c[1], c[2], this.night ? 0.55 : 0.35], k * 4); P.size[k] = G[i + 3];
      }
      P.n = G.length / 7; P.base = P.n;
      P.g.setDrawRange(0, P.n);
      for (const a of ['position', 'col', 'size']) P.g.attributes[a].needsUpdate = true;
      this.scene.add(P.obj);
    }
    // meteo: neve, cenere, foglie, sabbia (punti attorno alla camera)
    if (this.flakes) { this.flakes.g.dispose(); this.flakes.mat.dispose(); this.scene.remove(this.flakes.obj); this.flakes = null; }
    const nW = { snow: 260, volcano: 120, forest: 40, desert: 60 }[id] || 0;
    if (nW) {
      const P = (this.flakes = this.points(nW, false)), r = rng(31);
      P.mat.uniforms.scale.value = this.parts.mat.uniforms.scale.value;
      P.seed = Array.from({ length: nW }, () => [r(), r(), r(), r()]);
      const col = { snow: '#ffffff', volcano: '#4a3f3c', forest: '#d98b2b', desert: '#e9d2a0' }[id];
      const cl = linOf(col);
      for (let k = 0; k < nW; k++) { P.col.set([cl[0], cl[1], cl[2], id === 'snow' ? 0.9 : 0.75], k * 4); P.size[k] = { snow: 4, volcano: 3.5, forest: 5, desert: 2.2 }[id] * (0.7 + P.seed[k][3] * 0.6); }
      P.n = nW; P.g.setDrawRange(0, nW);
      P.g.attributes.col.needsUpdate = true; P.g.attributes.size.needsUpdate = true;
      this.scene.add(P.obj);
    }
  }
  boardFace(b) {
    const sc = this.r2.sc, ads = sc.ads;
    if (!this.adTex || this.adTex.src !== ads) { this.adTex = ads.map((c) => { const t = tex(c); t.shared = true; t.anisotropy = this.aniso; return t; }); this.adTex.src = ads; }
    const [ax, ay, bx, by] = b._a, fx = b._f[0], fy = b._f[1], lx = -fx * 20, ly = -fy * 20, g = new Geo(true);
    g.quad([ax, ay, 3], [bx, by, 3], [bx + lx, by + ly, 28], [ax + lx, ay + ly, 28], '#ffffff', [fx, fy, 0.8], [0, 0, 1, 0, 1, 1, 0, 1]);
    this.world.add(g.mesh(new THREE.MeshBasicMaterial({ map: this.adTex[b.v % this.adTex.length], vertexColors: true })));
  }
  screenObj(g, o) {
    const fx = Math.cos(o.rot), fy = Math.sin(o.rot), rx = fy, ry = -fx;
    const ax = o.x - rx * o.w / 2, ay = o.y - ry * o.w / 2, bx = o.x + rx * o.w / 2, by = o.y + ry * o.w / 2;
    for (const [x, y] of [[ax, ay], [bx, by]]) { g.cyl(x, y, 4, 4, 0, 62, 6, '#4b4f57'); g.cyl(x - fx * 50, y - fy * 50, 3, 3, 0, 150, 6, '#4b4f57'); g.beam(x, y, x - fx * 50, y - fy * 50, 4, 58, 62, '#4b4f57'); }
    const lx = -fx * 56, ly = -fy * 56;
    g.quad([ax - fx * 0.5, ay - fy * 0.5, 60], [bx - fx * 0.5, by - fy * 0.5, 60], [bx + lx - fx * 0.5, by + ly - fy * 0.5, 150], [ax + lx - fx * 0.5, ay + ly - fy * 0.5, 150], '#2b2f36', [-fx, -fy, 0.6]);
    const sc = this.r2.sc, t = tex(sc.screenCv), q = new Geo(true);
    q.quad([ax, ay, 60], [bx, by, 60], [bx + lx, by + ly, 150], [ax + lx, ay + ly, 150], '!#ffffff', [fx, fy, 0.6], [0, 0, 1, 0, 1, 1, 0, 1]);
    this.world.add(q.mesh(new THREE.MeshBasicMaterial({ map: t, vertexColors: true })));
    this.dyn.push({ k: 'screen', t });
  }
  gantryObj(gt) {
    const span = gt.span, tx = Math.cos(gt.h), ty = Math.sin(gt.h), hB = 80, x = -9.6;
    const P = (lx, ly) => [gt.x + tx * lx + gt.nx * ly, gt.y + ty * lx + gt.ny * ly];
    // striscione verso chi arriva
    const bt = tex(bannerCanvas()), q = new Geo(true);
    const a = P(x, -span * 0.55), b = P(x, span * 0.55);
    q.quad([a[0], a[1], hB - 16], [b[0], b[1], hB - 16], [b[0], b[1], hB - 2], [a[0], a[1], hB - 2], '!#ffffff', [-tx, -ty, 0], [0, 0, 1, 0, 1, 1, 0, 1]);
    this.world.add(q.mesh(new THREE.MeshBasicMaterial({ map: bt, vertexColors: true })));
    const lights = [];
    for (let k = 0; k < 6; k++) {
      const y = (k < 3 ? -1 : 1) * (span * 0.62 + (k % 3) * 13), c = P(x - 0.2, y);
      const m = new THREE.Mesh(new THREE.CircleGeometry(5.2, 12), new THREE.MeshBasicMaterial({ color: 0x4a1616 }));
      m.position.set(c[0], hB - 9, c[1]); m.rotation.y = Math.atan2(-tx, -ty); // guarda verso -t
      this.world.add(m); lights.push({ m, k });
    }
    this.dyn.push({ k: 'gantry', lights });
  }
  buildItems() {
    this.boosts = [];
    const g = new Geo();
    for (const it of this.track.items) {
      if (it.type === 'rock') {
        const em = this.theme.ember;
        g.blob(it.x, it.y, it.r * 0.35, it.r, it.r * 0.7, em ? '#4a3a35' : '#8a7a6a', it.v * 9);
      } else if (it.type === 'boost') {
        if (!this.boostTex) { this.boostTex = tex(boostCanvas()); this.boostTex.shared = true; this.chevTex = tex(chevronCanvas()); this.chevTex.shared = true; this.chevTex.wrapS = THREE.RepeatWrapping; }
        const base = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ map: this.boostTex, transparent: true, depthWrite: false }));
        base.position.set(it.x, 0.6, it.y); base.scale.set(72, 1, 48); base.rotation.y = -it.h; base.renderOrder = 2;
        const ct = this.chevTex.clone(); ct.repeat.set(3, 1);
        const chev = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ map: ct, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
        chev.position.set(it.x, 0.8, it.y); chev.scale.set(54, 1, 30); chev.rotation.y = -it.h; chev.renderOrder = 2;
        this.world.add(base, chev); this.boosts.push({ chev, ct });
      }
    }
    const m = g.mesh(this.matV); if (m) this.world.add(m);
  }

  /* ---------- vita: pubblico, gru, uccelli, dirigibile, nuvole, rotolacampo ---------- */
  buildLife(people, cranes, flags) {
    const sc = this.track.scene, tr = this.track, s = tr.s, N = tr.N;
    // pubblico a bordo pista (nel 2D era dipinto nel terreno): recinzione e tifosi in piedi
    const fence = new Chunks();
    for (const c of sc.crowds) {
      const r = rng(Math.floor(c.v * 1e6) + 1), d = c.side * (c.o0 - 4);
      for (let q = 0; q < c.len; q++) {
        const p = s[(c.a + q) % N];
        for (let o = c.o0 + 5; o < c.o1 - 3; o += 8.5) for (let t = 0; t < 2; t++) {
          if (r() < 0.12) continue;
          const lat = c.side * (o + (r() - 0.5) * 4), tt = (t - 0.5) * 8 + (r() - 0.5) * 3;
          people.push(p.x + p.nx * lat + p.tx * tt, p.y + p.ny * lat + p.ty * tt, 0, r() * TAU, Math.floor(r() * PEOPLE.length));
        }
        if (q === c.len - 1) break;
        const p2 = s[(c.a + q + 1) % N], ax = p.x + p.nx * d, ay = p.y + p.ny * d, bx = p2.x + p2.nx * d, by = p2.y + p2.ny * d, g = fence.at(ax, ay);
        for (const [z0, z1] of [[9.6, 11], [4.6, 5.6]]) g.quad([ax, ay, z0], [bx, by, z0], [bx, by, z1], [ax, ay, z1], '#62666c', [p.nx * -c.side, p.ny * -c.side, 0]);
        if (q % 3 === 0) g.cyl(ax, ay, 0.9, 0.9, 0, 11.5, 4, '#45484d');
      }
    }
    for (const m of fence.meshes(this.matV)) this.world.add(m);
    this.crowdMat = null;
    if (people.length) {
      const base = crowdBase(), lt = LIGHT.tint.map(toLin);
      const mat = (this.crowdMat = new THREE.ShaderMaterial({
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), time: { value: 0 }, tint: { value: new THREE.Vector3(...lt) }, skin0: { value: new THREE.Vector3(...linOf('#f0c8a0')) }, skin1: { value: new THREE.Vector3(...linOf('#c9925f')) }, skin2: { value: new THREE.Vector3(...linOf('#7a4e2d')) } },
        vertexShader: CROWD_VS, fragmentShader: CROWD_FS, fog: true,
      }));
      // a gruppi per zona, così la GPU salta quelli fuori dall'inquadratura
      const cells = new Map(), CS = 1100;
      for (let i = 0; i < people.length; i += 5) {
        const k = Math.floor(people[i] / CS) * 4099 + Math.floor(people[i + 1] / CS);
        let a = cells.get(k); if (!a) cells.set(k, (a = [])); a.push(i);
      }
      const R = rng(57), cols = PEOPLE.map(linOf);
      for (const idx of cells.values()) {
        const n = idx.length, ip = new Float32Array(n * 4), ic = new Float32Array(n * 4);
        let cx = 0, cy = 0;
        idx.forEach((i, k) => {
          const c = cols[people[i + 4]];
          ip.set([people[i], people[i + 2], people[i + 1], people[i + 3]], k * 4); ic.set([c[0], c[1], c[2], Math.floor(R() * 3)], k * 4);
          cx += people[i]; cy += people[i + 1];
        });
        cx /= n; cy /= n;
        let rad = 0; for (const i of idx) rad = Math.max(rad, Math.hypot(people[i] - cx, people[i + 1] - cy));
        const g = new THREE.InstancedBufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(base.pos, 3)); g.setAttribute('lum', new THREE.BufferAttribute(base.lum, 1)); g.setAttribute('part', new THREE.BufferAttribute(base.part, 1));
        g.setAttribute('ip', new THREE.InstancedBufferAttribute(ip, 4)); g.setAttribute('ic', new THREE.InstancedBufferAttribute(ic, 4));
        g.instanceCount = n;
        g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, 30, cy), rad + 40);
        this.world.add(new THREE.Mesh(g, mat));
      }
    }
    // bandiere: un drappo a 6 strisce che ruota attorno all'asta e ondeggia (tutto nella GPU)
    this.flagMat = null;
    if (flags.length) {
      const n = flags.length / 3, ip = new Float32Array(n * 3), ic = new Float32Array(n * 3), cols = ['#e63946', '#ffb703', '#2a9d8f'].map(linOf);
      for (let k = 0; k < n; k++) { const v = flags[k * 3 + 2]; ip.set([flags[k * 3], flags[k * 3 + 1], v], k * 3); ic.set(cols[Math.min(2, Math.floor(v * 3))], k * 3); }
      const pos = [];
      for (let c = 0; c < 6; c++) { const x0 = c * 5, x1 = x0 + 5; pos.push(x0, 27, 0, x1, 27, 0, x1, 42, 0, x0, 27, 0, x1, 42, 0, x0, 42, 0); }
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('ip', new THREE.InstancedBufferAttribute(ip, 3)); g.setAttribute('ic', new THREE.InstancedBufferAttribute(ic, 3));
      g.instanceCount = n;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let k = 0; k < n; k++) { x0 = Math.min(x0, flags[k * 3]); x1 = Math.max(x1, flags[k * 3]); y0 = Math.min(y0, flags[k * 3 + 1]); y1 = Math.max(y1, flags[k * 3 + 1]); }
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, 30, (y0 + y1) / 2), Math.hypot(x1 - x0, y1 - y0) / 2 + 40);
      const lt = LIGHT.tint.map(toLin);
      this.flagMat = new THREE.ShaderMaterial({
        uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), time: { value: 0 }, tint: { value: new THREE.Vector3(...lt) }, sun: { value: new THREE.Vector2(SUN[0], SUN[1]) } },
        vertexShader: FLAG_VS, fragmentShader: CROWD_FS, fog: true, side: THREE.DoubleSide,
      });
      this.world.add(new THREE.Mesh(g, this.flagMat));
    }
    // gru del porto: il carrello scorre avanti e indietro lungo il braccio
    this.cranes = cranes.map((o) => { const m = trolleyG(o.h).mesh(this.matV); m.rotation.y = -o.rot; this.world.add(m); return { m, o }; });
    // uccelli: due stormi (o due avvoltoi che girano in tondo), geometria aggiornata a ogni fotogramma
    this.birds = null;
    if (sc.birds) {
      const kind = sc.birds.kind, per = kind === 'vulture' ? 1 : sc.birds.n, n = per * 2, V = 24;
      const g = new THREE.BufferGeometry(), pos = new Float32Array(n * V * 3), col = new Float32Array(n * V * 3);
      const main = { gull: '#ffffff', bird: '#2b2b2b', crow: '#141414', vulture: '#3a2a22' }[kind], tip = kind === 'gull' ? '#3a3d42' : kind === 'vulture' ? '#1c1410' : main;
      const body = kind === 'gull' ? '#e8ebee' : shade(main, 0.1);
      const tc = new Array(3);
      for (let b = 0; b < n; b++) for (let v = 0; v < V; v++) {
        const c = v < 6 ? body : (v >= 12 && v < 15) || v >= 21 ? tip : main; // vertici: corpo 0-5, ala 6-14 e 15-23 (punta: ultimo triangolo)
        lit(c, 0, 0, 1, tc, 0); col.set(tc, (b * V + v) * 3);
      }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const m = new THREE.Mesh(g, this.matV); m.frustumCulled = false;
      this.world.add(m);
      this.birds = { m, g, pos, kind, per, big: kind === 'vulture' ? 1.8 : kind === 'gull' ? 1.2 : 1, v: sc.birds.v };
    }
    // dirigibile sopra lo stadio
    this.blimp = null;
    if (sc.blimp) {
      const grp = new THREE.Group();
      const hullG = new THREE.SphereGeometry(1, 28, 16); hullG.rotateZ(-Math.PI / 2);
      const hull = new THREE.Mesh(hullG, new THREE.MeshLambertMaterial({ map: tex(blimpCanvas()) }));
      hull.scale.set(90, 28, 28); grp.add(hull);
      const parts = flatLight(() => {
        const g = new Geo();
        g.box(-80, 0, 26, 2.4, 0, 8, 40, '#d62844', '#d62844'); g.box(-80, 0, 26, 2.4, 0, -40, -8, '#d62844', '#d62844');
        g.box(-80, 24, 26, 32, 0, -1.2, 1.2, '#c9d0d7', '#c9d0d7'); g.box(-80, -24, 26, 32, 0, -1.2, 1.2, '#c9d0d7', '#c9d0d7');
        g.box(12, 0, 30, 11, 0, -35, -24, '#59616a', '#6b737c', 0.9);
        return g;
      });
      const pm = parts.mesh(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      pm.geometry.computeVertexNormals(); grp.add(pm);
      grp.scale.setScalar(0.75);
      this.world.add(grp);
      this.blimp = { grp, B: sc.blimp };
    }
    // ombre delle nuvole che scorrono col vento (di giorno): un riquadro per nuvola, solo dove ci sono
    this.clouds = null;
    if (!this.night) {
      const MAXQ = 16, g = new THREE.BufferGeometry(), pos = new Float32Array(MAXQ * 18), uv = new Float32Array(MAXQ * 12);
      for (let i = 0; i < MAXQ; i++) uv.set([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], i * 12);
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setDrawRange(0, 0);
      const t = tex(this.r2.sc.cloud || lightSprite(), false);
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: this.id === 'volcano' ? 0.32 : 0.2, side: THREE.DoubleSide }));
      m.frustumCulled = false; m.renderOrder = 1;
      this.world.add(m);
      this.clouds = { m, g, pos, MAXQ };
    }
    // rotolacampo nel canyon
    this.weeds = null;
    if (this.id === 'desert') {
      const g = weedGeo(), mat = new THREE.MeshLambertMaterial({ color: '#a88550' });
      this.weeds = { g, mat, list: [] };
    }
  }
  blob(x, y, a, hx, hy, alpha) {
    if (this.blobN >= this.blobMax) return;
    const c = Math.cos(a), s = Math.sin(a), P = this.blobPos, o = this.blobN * 18, h = 0.9;
    const X = (lx, ly) => x + lx * c - ly * s, Y = (lx, ly) => y + lx * s + ly * c;
    const q = [[-hx, -hy], [hx, -hy], [hx, hy], [-hx, -hy], [hx, hy], [-hx, hy]];
    for (let k = 0; k < 6; k++) { P[o + k * 3] = X(q[k][0], q[k][1]); P[o + k * 3 + 1] = h; P[o + k * 3 + 2] = Y(q[k][0], q[k][1]); }
    const C = this.blobCol, oc = this.blobN * 24;
    for (let k = 0; k < 6; k++) { C[oc + k * 4] = 0; C[oc + k * 4 + 1] = 0; C[oc + k * 4 + 2] = 0; C[oc + k * 4 + 3] = alpha; }
    this.blobN++;
  }
  updateLife(dt) {
    const t = this.time, hq = this.quality === 'high', cx = this.cam.x, cy = this.cam.y;
    this.blobN = 0;
    if (this.crowdMat) this.crowdMat.uniforms.time.value = t;
    if (this.flagMat) this.flagMat.uniforms.time.value = t;
    for (const { m, o } of this.cranes) {
      const tr = 120 + 170 * Math.sin(t * 0.25 + o.v * 6), [x, y] = local(o, tr, 0);
      m.position.set(x, 0, y);
    }
    const Bd = this.birds;
    if (Bd) {
      Bd.m.visible = hq;
      if (hq) {
        const P = Bd.pos, Pd = 2600, h = 200, big = Bd.big, vult = Bd.kind === 'vulture';
        let o = 0;
        for (let f = 0; f < 2; f++) {
          let fx, fy, a;
          if (vult) {
            const ang = t * 0.25 + f * 3;
            fx = cx - Pd / 2 + mod(f * 1300 + 400 - (cx - Pd / 2), Pd) + Math.cos(ang) * 160; fy = cy - Pd / 2 + mod(f * 900 + 300 - (cy - Pd / 2), Pd) + Math.sin(ang) * 160;
            a = ang + Math.PI / 2;
          } else {
            a = -0.5 + f * 2.4 + Bd.v; const sp = 70;
            fx = cx - Pd / 2 + mod(f * 1500 + Math.cos(a) * sp * t - (cx - Pd / 2), Pd); fy = cy - Pd / 2 + mod(f * 700 + Math.sin(a) * sp * t - (cy - Pd / 2), Pd);
          }
          const ca = Math.cos(a), sa = Math.sin(a);
          for (let i = 0; i < Bd.per; i++) {
            const row = Math.ceil(i / 2), sd = i % 2 ? 1 : -1;
            const bx = fx - ca * row * 26 - sa * sd * row * 22, by = fy - sa * row * 26 + ca * sd * row * 22, bh = h + Math.sin(t * 0.7 + i * 2.1 + f) * 6;
            const fl = Math.sin(t * (vult ? 2 : 9) + i * 1.7) * (vult ? 0.35 : 1);
            // punti in coordinate locali (avanti, destra, su) → mondo
            const W = (lx, ly, lz) => { P[o++] = bx + (lx * ca - ly * sa) * big; P[o++] = bh + lz * big; P[o++] = by + (lx * sa + ly * ca) * big; };
            W(6, 0, 0); W(1, 2, 0.4); W(-5, 0, 0); W(6, 0, 0); W(-5, 0, 0); W(1, -2, 0.4); // corpo
            for (const s of [1, -1]) {
              const ze = fl * 2.2, zt = fl * 5;
              W(2.5, s * 1.5, 0.3); W(-1.5, s * 1.5, 0.3); W(-1.8, s * 6, ze);
              W(2.5, s * 1.5, 0.3); W(-1.8, s * 6, ze); W(1.2, s * 6, ze);
              W(1.2, s * 6, ze); W(-1.8, s * 6, ze); W(-3.5, s * 11.5, zt);
            }
            this.blob(bx + SX * bh, by + SY * bh, a, 6 * big, 9 * big, 0.14);
          }
        }
        Bd.g.attributes.position.needsUpdate = true;
      }
    }
    if (this.blimp) {
      // più basso che nel 2D: la camera è a ~400 e guarda in giù, a 300 si vedrebbe solo quando le passa sotto
      const { grp, B } = this.blimp, ang = t * 0.045, h = 235;
      const x = B.cx + Math.cos(ang) * B.rx, y = B.cy + Math.sin(ang) * B.ry, a = Math.atan2(Math.cos(ang) * B.ry, -Math.sin(ang) * B.rx);
      grp.position.set(x, h + Math.sin(t * 0.4) * 4, y); grp.rotation.set(0, -a, Math.sin(t * 0.3) * 0.02);
      this.blob(x + SX * h, y + SY * h, a, 76, 26, 0.2);
    }
    const C = this.clouds;
    if (C) {
      C.m.visible = hq;
      if (hq) {
        // come nel 2D: 4 nuvole che si ripetono ogni CLOUD_P unità; si tengono le copie che toccano il terreno inquadrato
        const [wx, wy] = this.track.scene.wind, P = C.pos, G = this.gbox;
        let q = 0;
        for (let i = 0; i < 4 && q < C.MAXQ; i++) {
          const sz = 700 + ((i * 397) % 600), hx = sz / 2, hy = sz * 0.35;
          const bx = (i * 1291) % CLOUD_P + wx * 0.7 * t, by = (i * 2113) % CLOUD_P + wy * 0.7 * t;
          const x0 = bx + Math.floor((G.x0 - hx - bx) / CLOUD_P + 1) * CLOUD_P, y0 = by + Math.floor((G.y0 - hy - by) / CLOUD_P + 1) * CLOUD_P;
          for (let x = x0; x - hx < G.x1 && q < C.MAXQ; x += CLOUD_P) for (let y = y0; y - hy < G.y1 && q < C.MAXQ; y += CLOUD_P) {
            const h = 0.7, o = q * 18;
            P.set([x - hx, h, y - hy, x + hx, h, y - hy, x + hx, h, y + hy, x - hx, h, y - hy, x + hx, h, y + hy, x - hx, h, y + hy], o);
            q++;
          }
        }
        C.g.setDrawRange(0, q * 6);
        if (q) C.g.attributes.position.needsUpdate = true;
      }
    }
    const Wd = this.weeds;
    if (Wd) {
      const [wx, wy] = this.track.scene.wind, wl = Math.hypot(wx, wy) || 1, dx = wx / wl, dy = wy / wl, L = Wd.list;
      if (hq && dt > 0 && L.length < 3 && Math.random() < dt * 0.6) {
        const lat = (Math.random() - 0.5) * 900, back = 650 + Math.random() * 200;
        const m = new THREE.Mesh(Wd.g, Wd.mat), r = 12 + Math.random() * 7;
        m.scale.setScalar(r); this.world.add(m);
        L.push({ m, x: cx - dx * back - dy * lat, y: cy - dy * back + dx * lat, r, sp: 1.6 + Math.random() * 1.4, ph: Math.random() * 9, roll: 0 });
      }
      for (let i = L.length - 1; i >= 0; i--) {
        const w = L[i];
        w.ph += dt;
        const vx = wx * w.sp, vy = (wy + Math.sin(w.ph * 2) * 30) * w.sp * 0.5, sp = Math.hypot(vx, vy) || 1;
        w.x += vx * dt; w.y += vy * dt; w.roll += (sp * dt) / w.r;
        const ahead = (w.x - cx) * dx + (w.y - cy) * dy;
        if (!hq || ahead > 900 || Math.hypot(w.x - cx, w.y - cy) > 1400) { this.world.remove(w.m); L.splice(i, 1); continue; }
        const hop = Math.abs(Math.sin(w.ph * 3)) * 9;
        w.m.position.set(w.x, w.r + hop, w.y);
        this.v3.set(vy / sp, 0, -vx / sp); w.m.quaternion.setFromAxisAngle(this.v3, w.roll);
        this.blob(w.x + SX * (w.r + hop), w.y + SY * (w.r + hop), 0, w.r * 1.2, w.r * 1.2, 0.3);
      }
    }
    const bg = this.blobGeo;
    bg.setDrawRange(0, this.blobN * 6);
    if (this.blobN) { bg.attributes.position.needsUpdate = true; bg.attributes.color.needsUpdate = true; }
  }

  /* ---------- auto ---------- */
  spriteTex(spec, color, accent) {
    const key = spec.id + color + accent;
    let t = this.carTex.get(key);
    if (!t) { t = tex(carSprite(spec, color, accent)); t.anisotropy = this.aniso; this.carTex.set(key, t); }
    return t;
  }
  makeCar(spec, color, accent, ghost) {
    const L = spec.len, W = spec.wid, hl = L / 2, hw = W / 2, t = spec.type, hb = CAR_H[t] ?? 12;
    const open = t === 'formula' || t === 'kart' || t === 'buggy';
    const SW = L + 2 * CAR_PAD, SH = W + 2 * CAR_PAD;
    const pos = [], uv = [];
    const v = (x, y, z) => { pos.push(x, y, z); uv.push((x + hl + CAR_PAD) / SW, 1 - (z + hw + CAR_PAD) / SH); };
    // lastra: contorno (x, z) estruso da y0 a y1, sommità ristretta di `tp`
    const slab = (O, y0, y1, tp) => {
      const n = O.length; let cx = 0, cz = 0; for (const [x, z] of O) { cx += x; cz += z; } cx /= n; cz /= n;
      const T = O.map(([x, z]) => [cx + (x - cx) * tp, cz + (z - cz) * tp]);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        v(O[i][0], y0, O[i][1]); v(T[j][0], y1, T[j][1]); v(O[j][0], y0, O[j][1]);
        v(O[i][0], y0, O[i][1]); v(T[i][0], y1, T[i][1]); v(T[j][0], y1, T[j][1]);
        v(cx, y1, cz); v(T[j][0], y1, T[j][1]); v(T[i][0], y1, T[i][1]);
      }
    };
    const rrect = (x0, x1, w, r) => {
      const o = [];
      for (const [cx, cz, a0] of [[x1 - r, w - r, 0], [x0 + r, w - r, Math.PI / 2], [x0 + r, -w + r, Math.PI], [x1 - r, -w + r, Math.PI * 1.5]]) {
        for (let k = 0; k <= 3; k++) { const a = a0 + (k / 3) * (Math.PI / 2); o.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
      }
      return o;
    };
    const wl = open ? L * (t === 'kart' ? 0.24 : 0.22) : L * 0.21, ww = open ? W * (t === 'buggy' ? 0.3 : 0.26) : W * 0.2;
    const wr = wl / 2, clear = open ? wr * 0.5 : wr * 0.6;
    const h1 = open ? { formula: 6, kart: 4, buggy: 9 }[t] : t === 'van' ? hb * 0.42 : hb * 0.52;
    if (t === 'formula') slab(rrect(-hl * 0.97, hl * 0.97, hw * 0.95, 2), clear, h1, 0.96);
    else slab(rrect(-hl * 0.95, hl * 0.95, hw * (open ? 0.92 : 0.9), Math.min(hw * 0.5, 4)), clear, h1, 0.97);
    const cab = CABIN[t];
    if (cab) slab(rrect(cab[0] * hl, cab[1] * hl, cab[2] * hw, 2.5), h1 - 0.2, hb, t === 'van' ? 0.95 : 0.8);
    if (open) { // casco del pilota
      const hx = { formula: -0.18, kart: -0.12, buggy: -0.1 }[t] * hl, hr = W * (t === 'formula' ? 0.16 : 0.22);
      const I = ICO;
      for (let i = 0; i < I.length; i += 3) v(hx + I[i] * hr, h1 + hr * 0.6 + I[i + 1] * hr * 0.85, I[i + 2] * hr);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ map: this.spriteTex(spec, color, accent), alphaTest: 0.5 });
    if (ghost) { mat.transparent = true; mat.opacity = 0.45; mat.color.set('#bfe9ff'); mat.depthWrite = false; }
    const body = new THREE.Mesh(g, mat);
    const grp = new THREE.Group(), bodyG = new THREE.Group(); bodyG.add(body); grp.add(bodyG);
    // ruote
    if (!this.wheelGeo) { this.wheelGeo = new THREE.CylinderGeometry(1, 1, 1, 12); this.wheelGeo.rotateX(Math.PI / 2); this.wheelMat = new THREE.MeshLambertMaterial({ color: 0x1a1a1a }); }
    const wxF = hl * (open ? 0.66 : 0.6), wxR = -hl * (open ? 0.64 : 0.6), wy = open ? hw - ww * 0.5 : hw - ww * 0.38;
    const front = [];
    for (const s of [-1, 1]) for (const [x, fr] of [[wxF, 1], [wxR, 0]]) {
      const big = !fr && (t === 'formula' || t === 'buggy') ? 1.15 : 1;
      const w = new THREE.Mesh(this.wheelGeo, ghost ? mat : this.wheelMat);
      w.scale.set(wr * big, wr * big, ww * big); w.position.set(x, wr * big, s * wy);
      if (fr) { const p = new THREE.Group(); p.position.copy(w.position); w.position.set(0, 0, 0); p.add(w); grp.add(p); front.push(p); } else grp.add(w);
    }
    // stop
    const stopMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
    const stop = new THREE.Group();
    for (const s of open ? [0] : [-1, 1]) {
      const m = new THREE.Mesh(PLANE, stopMat); m.scale.set(2.6, 1, 4.4); m.rotation.z = Math.PI / 2; m.position.set(-hl * 0.95 - 0.3, h1 * 0.78, s * hw * 0.62); stop.add(m);
    }
    stop.visible = false; bodyG.add(stop);
    const shadow = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, opacity: ghost ? 0 : 1 }));
    shadow.scale.set(L + 7, 1, W + 7); shadow.renderOrder = 2; shadow.visible = !ghost;
    this.carGroup.add(grp, shadow);
    let beam = null;
    if (this.night && !ghost) {
      beam = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ map: this.beamTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.3 }));
      beam.scale.set(290, 1, 210); beam.renderOrder = 2; this.carGroup.add(beam);
    }
    return { grp, bodyG, body, front, stop, shadow, beam, hb, hl, used: 0, pa: null, pv: 0, roll: 0, pitch: 0 };
  }
  dropCar(e) {
    this.carGroup.remove(e.grp, e.shadow); if (e.beam) this.carGroup.remove(e.beam);
    e.body.geometry.dispose(); e.body.material.dispose(); e.shadow.material.dispose(); if (e.beam) e.beam.material.dispose();
  }
  placeCar(car, dt, ghost) {
    const key = car.spec.id + car.color + (car.accent || '') + (ghost ? 'g' : '');
    let e = this.cars.get(car);
    if (!e || e.key !== key) {
      if (e) this.dropCar(e);
      e = this.makeCar(car.spec, ghost ? car.color : car.color, car.accent || shade(car.color, -0.45), ghost); e.key = key; this.cars.set(car, e);
    }
    e.used = this.frame;
    const x = car.x, y = car.y, a = car.a;
    e.grp.position.set(x, 0, y); e.grp.rotation.y = -a;
    // un po' di rollio in curva e di beccheggio in frenata/accelerazione
    if (dt > 0 && e.pa != null) {
      let da = a - e.pa; da = Math.atan2(Math.sin(da), Math.cos(da));
      const vf = car.vx * Math.cos(a) + car.vy * Math.sin(a), lat = (da / dt) * vf, acc = (vf - e.pv) / dt;
      const k = 1 - Math.exp(-dt * 8);
      e.roll += (clamp(-lat * 0.00005, -0.07, 0.07) - e.roll) * k;
      e.pitch += (clamp(-acc * 0.00004, -0.05, 0.05) - e.pitch) * k;
      e.pv = vf;
    }
    e.pa = a;
    e.bodyG.rotation.set(e.roll, 0, e.pitch);
    const st = -(car.inp ? car.inp.steer : 0) * 0.42;
    for (const f of e.front) f.rotation.y = st;
    const vf = car.vx * Math.cos(a) + car.vy * Math.sin(a);
    e.stop.visible = !ghost && !!car.inp && car.inp.brake > 0.1 && vf > 5;
    e.shadow.position.set(x + SX * e.hb * 0.5, 0.5, y + SY * e.hb * 0.5); e.shadow.rotation.y = -a;
    if (e.beam) { e.beam.position.set(x + Math.cos(a) * (e.hl + 150), 0.7, y + Math.sin(a) * (e.hl + 150)); e.beam.rotation.y = -a; }
  }

  /* ---------- camera ---------- */
  snap(car) {
    this.yaw = car.a; this.fx = car.x; this.fy = car.y; this.zoom = 1; this.focus = car;
    this.cam.x = car.x; this.cam.y = car.y;
  }
  follow(car, dt) {
    if (this.focus !== car) {
      // cambio di auto inquadrata (demo): se è lontana si salta, altrimenti si scivola
      if (!this.focus || Math.hypot(car.x - this.fx, car.y - this.fy) > 900) { this.snap(car); return; }
      this.focus = car;
    }
    let da = car.a - this.yaw; da = Math.atan2(Math.sin(da), Math.cos(da));
    this.yaw += da * (1 - Math.exp(-dt * 3.6));
    const kp = 1 - Math.exp(-dt * 10);
    this.fx += (car.x - this.fx) * kp; this.fy += (car.y - this.fy) * kp;
    const sp = Math.hypot(car.vx, car.vy);
    this.zoom += (1 + 0.16 * Math.min(1, sp / 650) - this.zoom) * (1 - Math.exp(-dt * 1.5));
  }
  addShake(v) { this.shake = Math.min(14, this.shake + v); }
  placeCamera(dt) {
    const Z = this.zoom * this.fit, ca = Math.cos(this.yaw), sa = Math.sin(this.yaw);
    const H = 400 * Z, D = 232 * Z, LA = 108 * Z;
    let sx = 0, sy = 0, sz = 0;
    if (this.shake > 0.2) { sx = (Math.random() - 0.5) * this.shake; sy = (Math.random() - 0.5) * this.shake; sz = (Math.random() - 0.5) * this.shake; if (dt > 0) this.shake *= Math.pow(0.02, dt); }
    this.camera.position.set(this.fx - ca * D + sx, H + sz, this.fy - sa * D + sy);
    this.camera.lookAt(this.fx + ca * LA, 0, this.fy + sa * LA);
    this.camera.updateMatrixWorld();
    this.cam.x = this.fx + ca * LA; this.cam.y = this.fy + sa * LA; this.cam.z = 1 / this.zoom;
  }

  /* ---------- un fotogramma ---------- */
  render(race, dt, focus) {
    this.checkSize();
    const r2 = this.r2;
    this.time += dt; r2.time = this.time;
    if (race !== this.race) { if (this.race && this.race.mode === 'attract' && race.mode !== 'attract') this.clearTiles(); this.race = race; }
    if (focus) this.follow(focus, dt);
    this.placeCamera(dt);
    // terreno: i tasselli mancanti si dipingono pochi per volta (tanti alla partenza, quando lo schermo è fermo)
    const budget = this.tiles.size < 4 ? 64 : this.quality === 'high' ? 2 : 1;
    this.updateTiles(budget);
    if (dt > 0) { r2.emit(race, dt); this.emitSmoke(dt); r2.updateParticles(dt); }
    for (const e of this.cars.values()) e.seen = false;
    const gc = race.ghostCar;
    if (gc && gc.visible && race.ghost) {
      const gcar = this.ghostCar || (this.ghostCar = { spec: null, color: '#bfe9ff', accent: '#5aa9e6' });
      gcar.spec = CARS.find((c) => c.id === race.ghost.car) || CARS[0];
      Object.assign(gcar, { x: gc.x, y: gc.y, a: gc.a, vx: 0, vy: 0, inp: null });
      this.placeCar(gcar, dt, true);
    }
    for (const car of race.cars) this.placeCar(car, dt, false);
    for (const [k, e] of this.cars) if (e.used !== this.frame) { this.dropCar(e); this.cars.delete(k); }
    this.updateSkids();
    this.updateParts();
    this.updateDyn(race, dt);
    this.updateLife(dt);
    this.gl.render(this.scene, this.camera);
  }

  updateSkids() {
    const S = this.r2.skids, n = S.length / 8;
    if (S.length && S[0] !== this.skidHead) this.skidN = 0; // la lista è stata accorciata in testa: si ricostruisce
    if (!S.length) this.skidN = 0;
    this.skidHead = S.length ? S[0] : NaN;
    if (n === this.skidN) return;
    const P = this.skidPos, w = 2.25;
    for (let i = this.skidN; i < n && i < 1700; i++) {
      for (let s = 0; s < 2; s++) {
        const o = i * 8 + s * 4, x1 = S[o], y1 = S[o + 1], x2 = S[o + 2], y2 = S[o + 3];
        let dx = x2 - x1, dy = y2 - y1; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
        const px = -dy * w, py = dx * w, b = (i * 2 + s) * 18, h = 0.3;
        P.set([x1 + px, h, y1 + py, x2 + px, h, y2 + py, x2 - px, h, y2 - py, x1 + px, h, y1 + py, x2 - px, h, y2 - py, x1 - px, h, y1 - py], b);
      }
    }
    const from = this.skidN;
    this.skidN = Math.min(n, 1700);
    const at = this.skidGeo.attributes.position;
    at.clearUpdateRanges(); at.addUpdateRange(from * 36, (this.skidN - from) * 36); at.needsUpdate = true;
    this.skidGeo.setDrawRange(0, this.skidN * 12);
  }

  // fumo di camini e cratere, con la quota vera (nel 2D era proiettato sullo schermo)
  emitSmoke(dt) {
    const R = this.r2, P0 = R.particles, hq = this.quality === 'high', [wx, wy] = this.track.scene.wind;
    for (const s of this.track.scene.smokes) {
      if (!R.inView(s.x, s.y, 500)) continue;
      const crater = s.kind === 'crater';
      if (Math.random() > dt * (crater ? (hq ? 14 : 5) : hq ? 5 : 2)) continue;
      P0.push({ x: s.x + (crater ? (Math.random() - 0.5) * s.r : 0), y: s.y + (crater ? (Math.random() - 0.5) * s.r : 0), z0: s.h, vz: crater ? 40 : 26, vx: wx * 0.8 + (Math.random() - 0.5) * 20, vy: wy * 0.8 + (Math.random() - 0.5) * 20, life: crater ? 4 : 2.6, max: crater ? 4 : 2.6, size: crater ? 20 : 7, grow: crater ? 26 : 12, color: crater ? '#5d5552' : '#d8dde2', alpha: crater ? 0.5 : 0.55, sky: true, drag: 0.2 });
    }
    const vents = R.sc.vents;
    if (vents.length && hq) {
      for (const d of vents) {
        if (!R.inView(d.x, d.y, 60) || Math.random() > dt * 1.6) continue;
        P0.push({ x: d.x, y: d.y, z0: 2, vz: 18, vx: wx * 0.6, vy: wy * 0.6, life: 2.2, max: 2.2, size: 6, grow: 14, color: '#7a6f6a', alpha: 0.45, sky: true, drag: 0.2 });
      }
    }
  }
  updateParts() {
    const Pt = this.parts, L = this.r2.particles;
    let k = 0;
    for (const p of L) {
      if (k >= Pt.max) break;
      const age = p.max - p.life;
      const h = p.z0 != null ? p.z0 + age * p.vz : p.sky ? 6 + age * 26 : p.top ? 9 : 3 + age * 10;
      Pt.pos[k * 3] = p.x; Pt.pos[k * 3 + 1] = h; Pt.pos[k * 3 + 2] = p.y;
      const c = linOf(p.color);
      Pt.col[k * 4] = c[0]; Pt.col[k * 4 + 1] = c[1]; Pt.col[k * 4 + 2] = c[2]; Pt.col[k * 4 + 3] = p.alpha * Math.max(0, p.life / p.max) * (this.night && !p.top ? 0.6 : 1);
      Pt.size[k] = p.size * 2.2;
      k++;
    }
    Pt.g.setDrawRange(0, k);
    if (k) for (const a of ['position', 'col', 'size']) Pt.g.attributes[a].needsUpdate = true;
  }
  updateDyn(race, dt) {
    const t = this.time;
    for (const b of this.boats) {
      const o = b.o, bob = Math.sin(t * 1.6 + o.v * 10);
      let x = o.x, y = o.y, a = o.rot;
      if (o.kind === 'motor') { const th = t * (0.12 + o.v * 0.08) + o.v * 10, rad = 150; x = o.x + Math.cos(th) * rad; y = o.y + Math.sin(th) * rad * 0.6; a = Math.atan2(Math.cos(th) * 0.6, -Math.sin(th)); }
      b.m.position.set(x, bob * 1.2, y); b.m.rotation.set(bob * 0.03, -a, 0);
    }
    for (const bo of this.boosts) bo.ct.offset.x = -((t * 3) % 1);
    if (this.waveTex) this.waveTex.offset.set((t * 0.025) % 1, (Math.sin(t * 0.35) * 0.04 + t * 0.008) % 1);
    if (this.lavaMat) this.lavaMat.color.setRGB(1, 0.35 + 0.15 * Math.sin(t * 2.4), 0.05);
    for (const d of this.dyn) {
      if (d.k === 'gantry') {
        let lit = 0, green = false;
        if (race && race.mode !== 'attract') {
          if (race.phase === 'countdown') lit = Math.max(1, Math.min(3, 4 - Math.ceil(race.countdown - 0.2)));
          else if (race.time < 2.5) green = true;
        }
        for (const l of d.lights) { const on = green || (lit > 0 && (l.k % 3) < lit); l.m.material.color.set(green ? '#3dff7a' : on ? '#ff2a2a' : '#4a1616'); }
      } else if (d.k === 'screen') {
        const sc = this.r2.sc, before = sc.screenTxt;
        updateScreen(sc, race, t);
        if (sc.screenTxt !== before) d.t.needsUpdate = true;
      }
    }
    if (this.glow && this.blink.length) {
      const P = this.glow, B = this.blink;
      let k = P.base;
      for (let i = 0; i < B.length; i += 4) {
        P.pos[k * 3] = B[i]; P.pos[k * 3 + 1] = B[i + 2]; P.pos[k * 3 + 2] = B[i + 1];
        P.col[k * 4] = 1; P.col[k * 4 + 1] = 0.05; P.col[k * 4 + 2] = 0.05; P.col[k * 4 + 3] = Math.sin(t * 2.5 + B[i + 3] * 7) > 0.2 ? 0.9 : 0;
        P.size[k] = 26; k++;
      }
      P.g.setDrawRange(0, k);
      for (const a of ['position', 'col', 'size']) P.g.attributes[a].needsUpdate = true;
    }
    const F = this.flakes;
    if (F && this.quality === 'high') {
      const [wx, wy] = this.track.scene.wind, id = this.id, BX = 1500, BH = 380, cx = this.fx, cy = this.fy;
      const fall = { snow: 55, volcano: 30, forest: 40, desert: 8 }[id], spd = id === 'desert' ? 4 : 1.2;
      for (let k = 0; k < F.n; k++) {
        const [rx, ry, rz, rv] = F.seed[k];
        const x = cx - BX / 2 + mod(rx * BX + wx * spd * t + Math.sin(t * 1.3 + rv * 20) * 14 - cx, BX);
        const y = cy - BX / 2 + mod(ry * BX + wy * spd * t - cy, BX);
        const z = 10 + mod(rz * BH - fall * t * (0.7 + rv * 0.6), BH);
        F.pos[k * 3] = x; F.pos[k * 3 + 1] = z; F.pos[k * 3 + 2] = y;
      }
      F.obj.visible = true;
      F.g.attributes.position.needsUpdate = true;
    } else if (F) F.obj.visible = false;
  }

  /* ---------- come il 2D ---------- */
  inView(x, y, r) { return this.r2.inView(x, y, r); }
  sparks(x, y, p) { this.r2.sparks(x, y, p); }
  puff(x, y, c, n) { this.r2.puff(x, y, c, n); }
  drawMinimap(mc, race) { this.r2.drawMinimap(mc, race); }
}

const mod = (a, n) => ((a % n) + n) % n;

/* ---------- percorsi ritagliabili ---------- */
// Path2D che ricorda i comandi (solo spostamenti e segmenti; con altri comandi rinuncia: c = null)
const Path2DBase = typeof Path2D === 'function' ? Path2D : class {};
class RecPath extends Path2DBase {
  constructor(p) { super(p); this.c = p ? null : []; }
  moveTo(x, y) { super.moveTo(x, y); if (this.c) this.c.push(0, x, y); }
  lineTo(x, y) { super.lineTo(x, y); if (this.c) this.c.push(1, x, y); }
  closePath() { super.closePath(); if (this.c) this.c.push(2, 0, 0); }
}
for (const m of ['arc', 'arcTo', 'bezierCurveTo', 'quadraticCurveTo', 'rect', 'roundRect', 'ellipse', 'addPath']) {
  if (Path2DBase.prototype[m]) RecPath.prototype[m] = function (...a) { this.c = null; return Path2DBase.prototype[m].apply(this, a); };
}
// sottopercorsi con lunghezze progressive (una volta sola per percorso)
function subpaths(q) {
  if (q._sub) return q._sub;
  const c = q.c, out = [];
  let cur = null;
  const end = () => { if (cur && cur.p.length >= 4) out.push(cur); cur = null; };
  for (let i = 0; i < c.length; i += 3) {
    if (c[i] === 0) { end(); cur = { p: [c[i + 1], c[i + 2]], closed: false }; }
    else if (c[i] === 1) { if (!cur) cur = { p: [c[i + 1], c[i + 2]], closed: false }; else cur.p.push(c[i + 1], c[i + 2]); }
    else if (cur) { cur.closed = true; cur.p.push(cur.p[0], cur.p[1]); end(); }
  }
  end();
  for (const sp of out) {
    const P = sp.p, n = P.length / 2, L = new Float64Array(n);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let k = 0; k < n; k++) {
      if (k) L[k] = L[k - 1] + Math.hypot(P[k * 2] - P[k * 2 - 2], P[k * 2 + 1] - P[k * 2 - 1]);
      x0 = Math.min(x0, P[k * 2]); x1 = Math.max(x1, P[k * 2]); y0 = Math.min(y0, P[k * 2 + 1]); y1 = Math.max(y1, P[k * 2 + 1]);
    }
    sp.L = L; sp.box = [x0, y0, x1, y1];
  }
  return (q._sub = out);
}
// Path2D con i soli tratti che toccano il riquadro. Ogni tratto parte da un multiplo di DASH della lunghezza
// percorsa: i tratteggi (cordoli 15+15, mezzeria 34+46) restano in fase con i tasselli vicini.
const DASH = 240;
function clipPath(q, X0, Y0, X1, Y1, M) {
  if (!q || !q.c) return q;
  const x0 = X0 - M, y0 = Y0 - M, x1 = X1 + M, y1 = Y1 + M, out = new Path2DBase();
  let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
  const grow = (x, y) => { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; };
  for (const sp of subpaths(q)) {
    const b = sp.box;
    if (b[2] < x0 || b[0] > x1 || b[3] < y0 || b[1] > y1) continue;
    const P = sp.p, n = P.length / 2;
    if (n <= 8 || (b[0] >= x0 && b[2] <= x1 && b[1] >= y0 && b[3] <= y1)) { // piccolo o tutto dentro: intero
      out.moveTo(P[0], P[1]); for (let k = 1; k < n; k++) out.lineTo(P[k * 2], P[k * 2 + 1]);
      if (sp.closed) out.closePath();
      grow(b[0], b[1]); grow(b[2], b[3]);
      continue;
    }
    const L = sp.L;
    // segmento j → j+1 che tocca il riquadro?
    const hit = (j) => { const ax = P[j * 2], ay = P[j * 2 + 1], bx = P[j * 2 + 2], by = P[j * 2 + 3]; return !(Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1); };
    let k = 0;
    while (k < n - 1) {
      if (!hit(k)) { k++; continue; }
      let e = k; while (e + 1 < n - 1 && hit(e + 1)) e++;
      // inizio allineato al tratteggio: si torna indietro fino al multiplo di DASH
      const Ls = Math.floor(L[k] / DASH) * DASH;
      let j = k; while (j > 0 && L[j] > Ls) j--;
      const seg = L[j + 1] - L[j], f = seg > 0 ? (Ls - L[j]) / seg : 0;
      const sx = P[j * 2] + (P[j * 2 + 2] - P[j * 2]) * f, sy = P[j * 2 + 1] + (P[j * 2 + 3] - P[j * 2 + 1]) * f;
      out.moveTo(sx, sy); grow(sx, sy);
      for (let m = j + 1; m <= e + 1; m++) { out.lineTo(P[m * 2], P[m * 2 + 1]); grow(P[m * 2], P[m * 2 + 1]); }
      k = e + 1;
    }
  }
  // Chrome salta i tratti con motivo (asfalto, ghiaia) quando il riquadro dei punti del percorso non tocca la
  // tela, anche se lo spessore della linea ci arriva: in quel caso (pista che sfiora il tassello) si usa
  // il percorso intero, come prima.
  if (bx0 <= bx1 && (bx1 < X0 || bx0 > X1 || by1 < Y0 || by0 > Y1)) return q;
  return out;
}
// tassello [x0,x0+s]×[y0,y0+s] e trapezio convesso P (x,y,...): si toccano? (assi separatori)
function rectInPoly(x0, y0, s, P) {
  const x1 = x0 + s, y1 = y0 + s, n = P.length / 2;
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
  for (let i = 0; i < n; i++) { a = Math.min(a, P[i * 2]); b = Math.max(b, P[i * 2]); c = Math.min(c, P[i * 2 + 1]); d = Math.max(d, P[i * 2 + 1]); }
  if (b < x0 || a > x1 || d < y0 || c > y1) return false;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ex = P[j * 2] - P[i * 2], ey = P[j * 2 + 1] - P[i * 2 + 1], nx = ey, ny = -ex;
    let pmin = Infinity, pmax = -Infinity;
    for (let k = 0; k < n; k++) { const v = P[k * 2] * nx + P[k * 2 + 1] * ny; pmin = Math.min(pmin, v); pmax = Math.max(pmax, v); }
    let rmin = Infinity, rmax = -Infinity;
    for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]) { const v = x * nx + y * ny; rmin = Math.min(rmin, v); rmax = Math.max(rmax, v); }
    if (rmax < pmin || rmin > pmax) return false;
  }
  return true;
}
// testo del maxischermo dello stadio (stessa logica del 2D)
function updateScreen(sc, race, t) {
  const txt = !race || race.mode === 'attract' ? 'TURBO RUSH' : race.phase === 'countdown' ? 'PRONTI?' : Math.floor(t / 4) % 2 ? 'TURBO RUSH' : 'GIRO ' + Math.min(race.laps, (race.player ? race.player.lapsDone : 0) + 1) + '/' + race.laps;
  if (txt === sc.screenTxt) return;
  sc.screenTxt = txt;
  const g = sc.screenCv.getContext('2d');
  g.fillStyle = '#0b0f1a'; g.fillRect(0, 0, 256, 112);
  const gr = g.createLinearGradient(0, 0, 256, 112); gr.addColorStop(0, '#ff2d55'); gr.addColorStop(1, '#ffb703');
  g.fillStyle = gr; g.font = `40px ${sc.adsFont ? '"Russo One", sans-serif' : 'Impact, sans-serif'}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(txt, 128, 58, 236);
  g.strokeStyle = '#333a4d'; g.lineWidth = 8; g.strokeRect(0, 0, 256, 112);
}
