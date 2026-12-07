// Scenari dei circuiti reali: corsia dei box con i garage delle scuderie e tribuna sul rettilineo di partenza,
// poi i dettagli di ogni circuito (porto e palazzi di Monaco, vecchia sopraelevata di Monza, Eau Rouge,
// piste dell'ex aeroporto di Silverstone, ruota panoramica di Suzuka, laghi e città a Interlagos).
// Le posizioni seguono la geografia reale, ricostruita a mano: sono riferimenti, non rilievi.
import { TEAMS } from './cars.js';

const TAU = Math.PI * 2;

// facciate: riviera (Monaco) e città (San Paolo)
const RIVIERA = ['#ead9b8', '#e6c9a3', '#f2e6d2', '#dcb68e', '#f0d6c6', '#e8e1d2', '#d9c4a0', '#efe0bf'];
const CITY = ['#c9c4b8', '#b5aa98', '#d8cfc0', '#9fa6ad', '#c8b89f', '#e0d6c2', '#a9b3a0', '#c7b2a6'];

/** Prepara gli strumenti comuni a partire da quelli di buildScenery. */
function tools(H) {
  const { track, s, N } = H;
  const CS = 128, grid = new Map(), key = (gx, gy) => gx * 65536 + gy;
  for (let i = 0; i < N; i++) {
    const k = key(Math.floor(s[i].x / CS), Math.floor(s[i].y / CS));
    let c = grid.get(k); if (!c) grid.set(k, (c = [])); c.push(i);
  }
  // nessun punto della pista entro "rad", esclusi i segmenti vicini a i (il tratto accanto a cui si costruisce)
  const free = (x, y, i, rad, ex = 24) => {
    const r = Math.ceil(rad / CS), gx = Math.floor(x / CS), gy = Math.floor(y / CS);
    for (let ox = -r; ox <= r; ox++) for (let oy = -r; oy <= r; oy++) {
      const c = grid.get(key(gx + ox, gy + oy)); if (!c) continue;
      for (const j of c) {
        if (i >= 0) { let d = Math.abs(i - j); d = Math.min(d, N - d); if (d <= ex) continue; }
        const dx = s[j].x - x, dy = s[j].y - y;
        if (dx * dx + dy * dy < rad * rad) return false;
      }
    }
    return true;
  };
  // segmento più vicino (per orientare gli edifici come le strade)
  const nearest = (x, y) => {
    let best = 0, bd = Infinity;
    for (let r = 1; r <= 12 && bd === Infinity; r += 3) {
      const gx = Math.floor(x / CS), gy = Math.floor(y / CS);
      for (let ox = -r; ox <= r; ox++) for (let oy = -r; oy <= r; oy++) {
        const c = grid.get(key(gx + ox, gy + oy)); if (!c) continue;
        for (const j of c) { const d = (s[j].x - x) ** 2 + (s[j].y - y) ** 2; if (d < bd) { bd = d; best = j; } }
      }
    }
    return best;
  };
  const wall = (i, sd) => (sd > 0 ? track.wallR : track.wallL)[((i % N) + N) % N];
  const rect = (x, y, rot, w, l) => {
    const c = Math.cos(rot), sn = Math.sin(rot), out = [];
    for (const [u, v] of [[-w / 2, -l / 2], [w / 2, -l / 2], [w / 2, l / 2], [-w / 2, l / 2]]) out.push(x + u * c - v * sn, y + u * sn + v * c);
    return out;
  };
  return { free, nearest, wall, rect };
}

/** Box e tribuna principale: da chiamare prima dei cartelloni, così questi non occupano il loro spazio. */
export function gpPits(H) {
  const { track, R, N, halfW, wd, add, prop, circles, freeC, sideOf, scene } = H;
  const { free, wall } = tools(H);
  const P = track.pit, sp = track.spacing;
  if (!P) return;
  const sd = P.side, o0 = halfW + 34, o1 = o0 + 60, g0 = o1 + 12, deep = 84;
  // la corsia solo dove c'è spazio (tratto continuo più lungo)
  let best = [0, 0], cur = -1;
  for (let q = 0; q <= P.len + 1; q++) {
    const i = (P.a + q) % N, ok = q <= P.len && free(sideOf(i, sd, o1 + 6).x, sideOf(i, sd, o1 + 6).y, i, wd + 6);
    if (ok && cur < 0) cur = q;
    if (!ok && cur >= 0) { if (q - cur > best[1] - best[0]) best = [cur, q]; cur = -1; }
  }
  if (best[1] - best[0] < 16) return;
  const a = (P.a + best[0]) % N, len = best[1] - best[0] - 1;
  scene.pit = { a, len, side: sd, o0, o1, G: 7 };
  // niente cartelloni, alberi o palazzi sulla corsia e sui raccordi
  for (let q = -12; q <= len + 12; q += 3) { const c = sideOf(a + q, sd, (o0 + o1) / 2); circles.push({ x: c.x, y: c.y, r: 40 }); }
  // garage: uno per scuderia (con i suoi colori), poi quelli degli ospiti
  const G = 7;
  let k = 0;
  for (let q = 4; q + G <= len - 2; q += G) {
    const i = (a + q + (G >> 1)) % N, c = sideOf(i, sd, g0 + deep / 2);
    let ok = true;
    for (const u of [-G / 2, 0, G / 2]) for (const o of [g0, g0 + deep]) { const e = sideOf(Math.round(i + u), sd, o); if (!free(e.x, e.y, i, wd + 8)) ok = false; }
    if (!ok) continue;
    const t = k < TEAMS.length ? TEAMS[k] : null;
    prop({ type: 'box', kind: 'garage', x: c.x, y: c.y, w: G * sp - 4, l: deep, rot: c.h, h: 46, v: R(), team: t && { name: t.name, color: t.color, accent: t.accent }, fx: -c.p.nx * sd, fy: -c.p.ny * sd });
    circles.push({ x: c.x, y: c.y, r: (G * sp) / 2 + 6 });
    k++;
  }
  // tribuna principale di fronte ai box
  for (let q = 2; q < len; q += 8) {
    const i = (a + q) % N, c = sideOf(i, -sd, wall(i, -sd) + 74);
    if (!free(c.x, c.y, i, wd + 74) || !freeC(c.x, c.y, 56)) continue;
    add({ type: 'stand', x: c.x, y: c.y, r: 66, w: 124, h: 70, rot: c.h, side: -sd, v: R() });
    circles.push({ x: c.x, y: c.y, r: 62 });
  }
}

/** Dettagli di ogni circuito. */
export function gpDetails(H) {
  const { track, R, s, N, halfW, wd, dist, prop, circles, freeC, inArea, pushArea, sideOf, scene, X0, Y0, X1, Y1, meander, pointInPoly } = H;
  const { free, nearest, wall, rect } = tools(H);
  const id = track.id, atM = track.atM, def = track.def;
  const poly = []; for (const p of s) poly.push(p.x, p.y);

  // palazzi che seguono le strade (l'orientamento del tratto di pista più vicino)
  const buildings = ({ step, maxD, minD, w0, w1, h0, h1, cols, roofs, ok = () => true }) => {
    for (let y = Y0; y < Y1; y += step) for (let x = X0; x < X1; x += step) {
      const cx = x + (R() - 0.5) * step * 0.35, cy = y + (R() - 0.5) * step * 0.35;
      const d = dist(cx, cy);
      if (d > maxD) continue;
      const w = w0 + R() * (w1 - w0), l = w0 * 0.85 + R() * (w1 - w0) * 0.8, rad = Math.hypot(w, l) / 2;
      if (d < minD + rad || inArea(cx, cy, rad) || !freeC(cx, cy, rad * 0.8) || !ok(cx, cy)) continue;
      const j = nearest(cx, cy), rot = s[j].h + (R() < 0.3 ? Math.PI / 2 : 0) + (R() - 0.5) * 0.08;
      const col = cols[Math.floor(R() * cols.length)];
      prop({ type: 'box', kind: 'building', x: cx, y: cy, w, l, rot, h: h0 + Math.pow(R(), 1.7) * (h1 - h0), v: R(), col, roof: roofs ? roofs[Math.floor(R() * roofs.length)] : null });
      circles.push({ x: cx, y: cy, r: rad * 0.78 });
    }
  };
  const water = (kind, edge, close) => {
    const pts = edge.concat(close);
    return pushArea({ kind, pts, line: edge, block: true });
  };
  const smooth = (pts, k = 2) => {
    const out = [], n = pts.length / 2;
    for (let i = 0; i < n; i++) {
      let x = 0, y = 0, c = 0;
      for (let o = -k; o <= k; o++) { const j = Math.max(0, Math.min(n - 1, i + o)); x += pts[j * 2]; y += pts[j * 2 + 1]; c++; }
      out.push(x / c, y / c);
    }
    return out;
  };

  if (id === 'monaco') {
    // porto e mare: alla sinistra del tratto Portier → galleria → Nouvelle Chicane → Tabac → Piscine → Rascasse
    const a = atM(560), b = atM(2040), len = (b - a + N) % N;
    let edge = [];
    for (let q = 0; q <= len; q += 2) {
      const i = (a + q) % N, o = wall(i, -1) + 34, c = sideOf(i, -1, o);
      if (dist(c.x, c.y) < o - 8) continue;
      edge.push(c.x, c.y);
    }
    edge = smooth(edge, 2);
    const n = edge.length;
    const bay = water('bay', edge, [edge[n - 2], Y1 + 3000, X1 + 3000, Y1 + 3000, X1 + 3000, edge[1]]);
    const inBay = (x, y) => pointInPoly(bay.pts, x, y) && dist(x, y) > wd + 40;
    // yacht ormeggiati di poppa lungo le banchine del porto (dalla chicane alla Rascasse)
    const yacht = (x, y, rot, len) => {
      const ok = [0.5, -0.5].every((u) => inBay(x + Math.cos(rot) * len * u, y + Math.sin(rot) * len * u)) && freeC(x, y, len * 0.22);
      if (!ok) return false;
      prop({ type: 'boat', kind: 'yacht', x, y, rot, len, v: R() });
      circles.push({ x, y, r: len * 0.2 });
      return true;
    };
    const qa = atM(1250), qb = atM(1990), ql = (qb - qa + N) % N;
    for (let q = 0; q <= ql; q += 3) {
      const i = (qa + q) % N, L = 60 + R() * 60, c = sideOf(i, -1, wall(i, -1) + 46 + L / 2);
      yacht(c.x, c.y, c.h - Math.PI / 2, L);
    }
    // pontili che entrano nel porto dalla banchina nord, con yacht su entrambi i lati
    for (const m of [1330, 1420]) {
      const i = atM(m), base = sideOf(i, -1, wall(i, -1) + 40), dir = base.h - Math.PI / 2, dx = Math.cos(dir), dy = Math.sin(dir);
      let L = 0; while (L < 700 && inBay(base.x + dx * (L + 40), base.y + dy * (L + 40))) L += 20;
      if (L < 200) continue;
      prop({ type: 'pier', x: base.x, y: base.y, len: L, w: 26, rot: dir, v: R(), stone: true });
      circles.push({ x: base.x + dx * L / 2, y: base.y + dy * L / 2, r: 14 });
      for (let u = 60; u < L - 20; u += 36) for (const sg of [-1, 1]) {
        const Ly = 70 + R() * 70, px = base.x + dx * u - dy * sg * (13 + Ly / 2 + 4), py = base.y + dy * u + dx * sg * (13 + Ly / 2 + 4);
        if (R() < 0.85) yacht(px, py, dir + (sg * Math.PI) / 2, Ly);
      }
    }
    // grandi yacht alla fonda fuori dal porto
    for (let k = 0; k < 14; k++) {
      const x = X0 + R() * (X1 - X0), y = Y0 + R() * (Y1 - Y0);
      if (dist(x, y) > wd + 260) yacht(x, y, R() * TAU, 150 + R() * 110);
    }
    // piscina olimpionica tra la Piscine e il rettilineo dei box
    pool: for (const [w, l] of [[300, 150], [250, 125]]) for (let m = 1640; m <= 1820; m += 20) {
      const i = atM(m), sg = 1;
      for (let o = wall(i, sg) + 30 + l / 2; o <= wall(i, sg) + 150; o += 20) {
        const c = sideOf(i, sg, o), pts = rect(c.x, c.y, c.h, w, l);
        let ok = freeC(c.x, c.y, l * 0.7);
        for (let k = 0; k < 8 && ok; k += 2) if (!free(pts[k], pts[k + 1], i, wd + 14) || !freeC(pts[k], pts[k + 1], 18)) ok = false;
        if (!ok) continue;
        pushArea({ kind: 'pool', pts, block: true, x: c.x, y: c.y, rot: c.h, w, l });
        circles.push({ x: c.x, y: c.y, r: Math.hypot(w, l) / 2 });
        break pool;
      }
    }
    // Casinò con i giardini, sulla piazza della curva omonima
    for (const sg of [1, -1]) {
      const i = atM(30), gc = sideOf(i, sg, wall(i, sg) + 90), cc = sideOf(i, sg, wall(i, sg) + 230);
      if (!free(cc.x, cc.y, i, wd + 110) || !freeC(cc.x, cc.y, 110) || !free(gc.x, gc.y, i, wd + 40)) continue;
      pushArea({ kind: 'garden', pts: rect(gc.x, gc.y, gc.h, 230, 110), block: true });
      prop({ type: 'box', kind: 'casino', x: cc.x, y: cc.y, w: 230, l: 120, rot: gc.h, h: 64, v: R() });
      circles.push({ x: cc.x, y: cc.y, r: 130 }, { x: gc.x, y: gc.y, r: 90 });
      break;
    }
    buildings({ step: 150, maxD: wd + 1300, minD: wd + 26, w0: 90, w1: 160, h0: 50, h1: 230, cols: RIVIERA, roofs: ['#b8694a', '#c47a55', '#9a9a96', '#a5a39b'] });
    scene.wind = [20, 6];
    H.flock('gull', 6);
  }

  if (id === 'monza') {
    // la vecchia sopraelevata nord passa sopra la pista tra le Lesmo e l'Ascari (sottopasso del Serraglio)
    const i = atM(def.banking), p = s[i];
    const dir = p.h + Math.PI / 2 + 0.3, Rb = 1900, cxr = p.x - Math.sin(dir) * Rb, cyr = p.y + Math.cos(dir) * Rb;
    const at = (u) => [cxr + Rb * Math.sin(dir + u / Rb), cyr - Rb * Math.cos(dir + u / Rb)];
    const cross = wall(i, 1) + wall(i, -1);
    const side = (sg) => {
      const out = [];
      for (let u = 0; u <= 1500; u += 40) {
        const [x, y] = at(sg * u);
        if (u > cross + 60 && dist(x, y) < wd + 70) break;
        out.push(x, y);
      }
      return out;
    };
    const A = side(-1), B = side(1), pts = [];
    for (let k = A.length - 2; k >= 0; k -= 2) pts.push(A[k], A[k + 1]);
    for (let k = 2; k < B.length; k += 2) pts.push(B[k], B[k + 1]);
    scene.rivers.push({ kind: 'banking', w: 104, pts });
    for (let k = 0; k < pts.length; k += 4) circles.push({ x: pts[k], y: pts[k + 1], r: 74 });
    // il tratto sopra la pista si disegna sopra le auto
    const over = [];
    for (let u = -(cross / 2 + 70); u <= cross / 2 + 70; u += 16) over.push(...at(u));
    scene.overpass = { pts: over, w: 104, x: p.x, y: p.y };
    H.flock('bird', 5);
  }

  if (id === 'spa') {
    // il torrente Eau Rouge passa sotto la pista in fondo alla discesa
    const i = atM(def.creek), p = s[i];
    const ok = (x, y) => x > X0 - 300 && x < X1 + 300 && y > Y0 - 300 && y < Y1 + 300 && (Math.hypot(x - p.x, y - p.y) < wd + 90 || dist(x, y) > wd + 30);
    const a1 = meander(p.x, p.y, p.h + Math.PI / 2, 34, 160, ok, 0.3), a2 = meander(p.x, p.y, p.h - Math.PI / 2, 34, 160, ok, 0.3);
    const pts = [];
    for (let k = a2.length - 2; k >= 2; k -= 2) pts.push(a2[k], a2[k + 1]);
    pts.push(...a1);
    scene.rivers.push({ kind: 'creek', w: 26, pts });
    for (let k = 0; k < pts.length; k += 4) circles.push({ x: pts[k], y: pts[k + 1], r: 26 });
    H.flock('crow', 4);
    scene.wind = [18, 22];
  }

  if (id === 'silverstone') {
    // le tre piste dell'ex aeroporto militare, a triangolo nel mezzo del circuito
    let cx = 0, cy = 0; for (const p of s) { cx += p.x; cy += p.y; } cx /= N; cy /= N;
    for (const [ang, off] of [[0.42, -520], [1.47, 420], [2.52, -160]]) {
      const nx = -Math.sin(ang), ny = Math.cos(ang);
      pushArea({ kind: 'runway', pts: rect(cx + nx * off, cy + ny * off, ang, 6400, 270), block: true, rot: ang });
    }
    // hangar lungo l'Hangar Straight
    let placed = 0;
    for (let m = 4300; m < 4950 && placed < 4; m += 50) {
      const i = atM(m);
      for (const sg of [-1, 1]) {
        const c = sideOf(i, sg, wall(i, sg) + 180);
        if (!free(c.x, c.y, i, wd + 150) || !freeC(c.x, c.y, 150)) continue;
        prop({ type: 'box', kind: 'hangar', x: c.x, y: c.y, w: 240, l: 170, rot: c.h, h: 70, v: R() });
        circles.push({ x: c.x, y: c.y, r: 150 });
        placed++; break;
      }
    }
    H.flock('bird', 4);
    scene.wind = [34, 12];
  }

  if (id === 'suzuka') {
    // la ruota panoramica del parco divertimenti, oltre la tribuna principale
    for (const m of [-60, 40, -160, 140]) {
      const i = atM(def.start + m);
      let done = false;
      for (const o of [520, 660, 820]) {
        const c = sideOf(i, -1, wall(i, -1) + o);
        if (!free(c.x, c.y, i, wd + 190) || !freeC(c.x, c.y, 190)) continue;
        prop({ type: 'wheel', x: c.x, y: c.y, r: 150, rot: c.h, v: R() });
        circles.push({ x: c.x, y: c.y, r: 200 });
        done = true; break;
      }
      if (done) break;
    }
    H.flock('bird', 5);
  }

  if (id === 'interlagos') {
    // laghetti nel prato interno
    let lakes = 0;
    for (let k = 0; k < 500 && lakes < 2; k++) {
      const rad = 170 + R() * 120, x = X0 + R() * (X1 - X0), y = Y0 + R() * (Y1 - Y0);
      if (!pointInPoly(poly, x, y) || dist(x, y) < wd + 60 + rad * 1.25 || !freeC(x, y, rad * 1.25) || inArea(x, y, rad * 1.25)) continue;
      const pts = [];
      const ph = [R() * TAU, R() * TAU];
      for (let q = 0; q < 26; q++) { const an = (q / 26) * TAU, rr = rad * (1 + 0.2 * Math.sin(an * 2 + ph[0]) + 0.12 * Math.sin(an * 3 + ph[1])); pts.push(x + Math.cos(an) * rr, y + Math.sin(an) * rr); }
      const L = pushArea({ kind: 'lake', pts, block: true, cx: x, cy: y, r: rad, pads: [], reeds: [] });
      for (let q = 0; q < 10; q++) { const an = R() * TAU, rr = R() * rad * 0.6; L.pads.push(x + Math.cos(an) * rr, y + Math.sin(an) * rr, 6 + R() * 7, R() * TAU); }
      for (let q = 0; q < pts.length; q += 2) if (R() < 0.5) L.reeds.push(pts[q], pts[q + 1], R());
      circles.push({ x, y, r: rad * 1.25 });
      lakes++;
    }
    // la città tutto intorno
    buildings({ step: 170, maxD: wd + 1500, minD: wd + 240, w0: 90, w1: 170, h0: 30, h1: 190, cols: CITY, ok: (x, y) => !pointInPoly(poly, x, y) });
    H.flock('bird', 5);
  }
}
