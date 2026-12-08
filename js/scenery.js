// Generazione dello scenario attorno alla pista (dati puri, nessun DOM: si può validare con node).
// Produce: decorazioni sparse, aree (mare, laghi, ghiaccio, parchi...), "fiumi" (torrenti, lava, binari),
// oggetti con altezza (edifici, mesa, gru, navi...), cartelloni, tribune, pubblico e cordoli in curva.
import { rng } from './util.js';

const TAU = Math.PI * 2;

/* ---------- campo di distanza dalla linea centrale (griglia, interpolazione bilineare) ---------- */
function distanceField(s, N, X0, Y0, X1, Y1) {
  const CS = 32, MAXD = 1000;
  const GW = Math.ceil((X1 - X0) / CS) + 2, GH = Math.ceil((Y1 - Y0) / CS) + 2;
  const f = new Float32Array(GW * GH).fill(MAXD * MAXD);
  const rc = Math.ceil(MAXD / CS);
  for (let i = 0; i < N; i += 2) {
    const p = s[i], cx = Math.round((p.x - X0) / CS), cy = Math.round((p.y - Y0) / CS);
    const gy0 = Math.max(0, cy - rc), gy1 = Math.min(GH - 1, cy + rc), gx0 = Math.max(0, cx - rc), gx1 = Math.min(GW - 1, cx + rc);
    for (let gy = gy0; gy <= gy1; gy++) {
      const dy = Y0 + gy * CS - p.y, row = gy * GW;
      for (let gx = gx0; gx <= gx1; gx++) {
        const dx = X0 + gx * CS - p.x, d = dx * dx + dy * dy;
        if (d < f[row + gx]) f[row + gx] = d;
      }
    }
  }
  for (let k = 0; k < f.length; k++) f[k] = Math.sqrt(f[k]);
  return (x, y) => {
    const fx = (x - X0) / CS, fy = (y - Y0) / CS;
    if (fx < 0 || fy < 0 || fx >= GW - 1 || fy >= GH - 1) return MAXD;
    const ix = fx | 0, iy = fy | 0, tx = fx - ix, ty = fy - iy, k = iy * GW + ix;
    return (f[k] * (1 - tx) + f[k + 1] * tx) * (1 - ty) + (f[k + GW] * (1 - tx) + f[k + GW + 1] * tx) * ty;
  };
}

/* ---------- geometria ---------- */
export function pointInPoly(P, x, y) {
  let inside = false;
  for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
    const xi = P[i], yi = P[i + 1], xj = P[j], yj = P[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function segDist(px, py, ax, ay, bx, by) {
  const ex = bx - ax, ey = by - ay, l = ex * ex + ey * ey || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * ex + (py - ay) * ey) / l));
  return Math.hypot(px - ax - ex * t, py - ay - ey * t);
}
export function polyEdgeDist(P, x, y, closed = true) {
  let m = Infinity;
  const n = P.length;
  for (let i = 0; i < n - (closed ? 0 : 2); i += 2) {
    const j = (i + 2) % n;
    const d = segDist(x, y, P[i], P[i + 1], P[j], P[j + 1]);
    if (d < m) m = d;
  }
  return m;
}
function bboxOf(P) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < P.length; i += 2) { x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]); }
  return [x0, y0, x1, y1];
}
export function areaHit(a, x, y, pad) {
  const b = a.bbox;
  if (x < b[0] - pad || x > b[2] + pad || y < b[1] - pad || y > b[3] + pad) return false;
  if (pointInPoly(a.pts, x, y)) return true;
  return pad > 0 && polyEdgeDist(a.pts, x, y) < pad;
}
function blobPts(cx, cy, r, R, K = 22, rough = 0.2) {
  const ph = [R() * TAU, R() * TAU, R() * TAU], out = [];
  for (let k = 0; k < K; k++) {
    const a = (k / K) * TAU;
    const rad = r * (1 + rough * (0.5 * Math.sin(a * 2 + ph[0]) + 0.3 * Math.sin(a * 3 + ph[1]) + 0.2 * Math.sin(a * 5 + ph[2])));
    out.push(cx + Math.cos(a) * rad, cy + Math.sin(a) * rad);
  }
  return out;
}

/**
 * Costruisce lo scenario. Modifica track.decos e track.lights e restituisce track.scene.
 * `runs` = rettilinei ordinati per lunghezza (dal generatore della pista).
 */
export function buildScenery(track, theme, seed, runs) {
  const R = rng(seed);
  const { s, N, wallDist: wd, halfW, open } = track;
  const b = track.bounds, M = 720;
  const X0 = b.minX - M, Y0 = b.minY - M, X1 = b.maxX + M, Y1 = b.maxY + M;
  const dist = distanceField(s, N, X0, Y0, X1, Y1);
  const exact = (x, y) => {
    let m = Infinity;
    for (let i = 0; i < N; i++) { const dx = s[i].x - x, dy = s[i].y - y, d = dx * dx + dy * dy; if (d < m) m = d; }
    return Math.sqrt(m);
  };
  const id = track.theme;
  const scene = {
    region: { X0, Y0, X1, Y1 }, kerbs: [], gravel: [], areas: [], rivers: [], props: [], boards: [], crowds: [],
    parked: [], cracks: [], smokes: [], streets: null, gantry: null, birds: null, blimp: null, wind: [30, 10],
  };
  const decos = track.decos, lights = track.lights;
  const circles = [];
  const freeC = (x, y, r) => {
    for (const c of circles) { const dx = c.x - x, dy = c.y - y, rr = c.r + r; if (dx * dx + dy * dy < rr * rr) return false; }
    return true;
  };
  const inArea = (x, y, pad) => { for (const a of scene.areas) if (a.block && areaHit(a, x, y, pad)) return true; return false; };
  const fits = (x, y, r) => {
    for (const d of decos) { const rr = (d.r + r) * 0.75; if (Math.abs(d.x - x) < rr && Math.abs(d.y - y) < rr && Math.hypot(d.x - x, d.y - y) < rr) return false; }
    return true;
  };
  const okAt = (x, y, r, clear) => dist(x, y) > clear + r && freeC(x, y, r) && !inArea(x, y, r);
  const add = (d) => { decos.push(d); return d; };
  const prop = (p) => { scene.props.push(p); return p; };
  // posto libero: tra i candidati validi preferisce quelli vicini alla pista (così si vedono mentre si guida)
  const spot = (rad, clear, near = true, tries = 420) => {
    let best = null, bs = Infinity;
    for (let k = 0; k < tries; k++) {
      const x = X0 + rad * 0.4 + R() * (X1 - X0 - rad * 0.8), y = Y0 + rad * 0.4 + R() * (Y1 - Y0 - rad * 0.8);
      const d = dist(x, y);
      if (d < clear + rad || !freeC(x, y, rad) || inArea(x, y, rad)) continue;
      const sc = near ? d - rad + R() * 160 : R();
      if (sc < bs) { bs = sc; best = { x, y }; }
    }
    return best;
  };
  const rectClear = (x0, y0, x1, y1) => {
    let m = Infinity;
    for (let y = y0; y <= y1 + 0.1; y += Math.max(1, (y1 - y0) / Math.ceil((y1 - y0) / 36))) {
      for (let x = x0; x <= x1 + 0.1; x += Math.max(1, (x1 - x0) / Math.ceil((x1 - x0) / 36))) m = Math.min(m, dist(x, y));
    }
    return m;
  };
  const sideOf = (i, side, off) => { const p = s[(i + N) % N]; return { x: p.x + p.nx * side * off, y: p.y + p.ny * side * off, h: p.h, p }; };

  /* ---------- cordoli solo in curva, ghiaia all'esterno delle curve strette ---------- */
  const KT = 1 / 640;
  {
    const isC = (i) => Math.abs(s[i].k) > KT;
    let st = 0; while (st < N && isC(st)) st++;
    if (st < N) {
      let a = -1;
      for (let c = 0; c <= N; c++) {
        const i = (st + c) % N;
        if (c < N && isC(i)) { if (a < 0) a = c; continue; }
        if (a >= 0) {
          const len = c - a;
          if (len >= 3) {
            let sum = 0, peak = 0;
            for (let q = a; q < c; q++) { const k = s[(st + q) % N].k; sum += k; peak = Math.max(peak, Math.abs(k)); }
            const i0 = (st + a - 3 + N) % N;
            scene.kerbs.push({ a: i0, len: len + 6, sgn: Math.sign(sum) || 1, peak });
            if (peak > 1 / 470) scene.gravel.push({ a: (st + a + 1) % N, len: Math.max(3, len - 1), side: -(Math.sign(sum) || 1), peak });
          }
          a = -1;
        }
      }
    }
  }

  /* ---------- portale di partenza ---------- */
  { const p = s[0]; scene.gantry = { x: p.x, y: p.y, h: p.h, nx: p.nx, ny: p.ny, span: halfW + 30 }; }

  /* ---------- cartelloni pubblicitari lungo i rettilinei ---------- */
  const nBoards = id === 'desert' || id === 'volcano' ? 1 : 3;
  runs.slice(0, nBoards).forEach((run, ri) => {
    if (run.len < 16) return;
    for (const side of ri % 2 ? [-1, 1] : [1, -1]) {
      let placed = 0;
      for (let q = 5; q < run.len - 5; q += 9) {
        const i = (run.a + q) % N;
        if (open[i]) continue;
        const c = sideOf(i, side, wd + 13);
        if (exact(c.x, c.y) < wd + 9 || !freeC(c.x, c.y, 50)) continue;
        scene.boards.push({ x: c.x, y: c.y, rot: c.h, side, w: 112, v: (ri * 7 + placed * 3 + (side > 0 ? 1 : 0)) % 8 });
        placed++;
      }
      if (placed) { circles.push(...scene.boards.slice(-placed).map((bd) => ({ x: bd.x, y: bd.y, r: 30 }))); break; }
    }
  });

  /* ---------- pubblico all'esterno delle curve ---------- */
  if (['beach', 'forest', 'stadium', 'snow', 'city'].includes(id)) {
    const ks = scene.kerbs.filter((k) => k.peak > 1 / 560).sort((a, b) => b.peak - a.peak).slice(0, 6);
    for (const k of ks) {
      const mid = (k.a + Math.floor(k.len / 2)) % N, side = -k.sgn, half = Math.min(8, Math.floor(k.len / 2));
      const o0 = wd + 34, o1 = wd + 34 + (id === 'stadium' ? 60 : 44);
      let ok = true;
      for (let q = -half; q <= half && ok; q += 2) {
        const i = (mid + q + N) % N;
        if (open[i]) { ok = false; break; }
        for (const o of [o0 - 10, o1 + 6]) { const c = sideOf(i, side, o); if (exact(c.x, c.y) < wd + 22 || !freeC(c.x, c.y, 8)) ok = false; }
      }
      if (!ok) continue;
      scene.crowds.push({ a: (mid - half + N) % N, len: half * 2 + 1, side, o0, o1, v: R() });
      for (let q = -half; q <= half; q += 3) { const c = sideOf(mid + q, side, (o0 + o1) / 2); circles.push({ x: c.x, y: c.y, r: (o1 - o0) / 2 + 10 }); }
    }
  }

  /* ---------- elementi tipici di ogni ambientazione ---------- */
  const coast = (offset, wob) => {
    // costa a sud: segue il profilo inferiore della pista restando sempre oltre il muro
    const step = 60, xa = X0 - 2000, xb = X1 + 2000, cols = [];
    for (let x = xa; x <= xb; x += step) {
      let m = -Infinity;
      for (let i = 0; i < N; i += 2) if (Math.abs(s[i].x - x) < wd + 300 && s[i].y > m) m = s[i].y;
      cols.push(m);
    }
    let last = cols.find((v) => v > -Infinity);
    for (let i = 0; i < cols.length; i++) { if (cols[i] === -Infinity) cols[i] = last; else last = cols[i]; }
    for (let i = cols.length - 1, nx = cols[i]; i >= 0; i--) { if (cols[i] === -Infinity) cols[i] = nx; else nx = cols[i]; }
    const mx = cols.map((_, i) => { let m = -Infinity; for (let o = -3; o <= 3; o++) m = Math.max(m, cols[Math.max(0, Math.min(cols.length - 1, i + o))]); return m; });
    const av = mx.map((_, i) => { let t = 0; for (let o = -3; o <= 3; o++) t += mx[Math.max(0, Math.min(mx.length - 1, i + o))]; return t / 7; });
    const ph = R() * TAU, ph2 = R() * TAU;
    const line = [];
    av.forEach((v, i) => {
      const x = xa + i * step;
      line.push(x, v + wd + offset + wob * (1 + 0.6 * Math.sin(x * 0.0021 + ph) + 0.4 * Math.sin(x * 0.0057 + ph2)) / 2);
    });
    return { line, at: (x) => { const f = Math.max(0, Math.min(av.length - 1.001, (x - xa) / step)), i = f | 0, t = f - i; return line[i * 2 + 1] * (1 - t) + line[i * 2 + 3] * t; } };
  };
  const pushArea = (a) => { a.bbox = bboxOf(a.pts); scene.areas.push(a); return a; };
  const lake = (kind, rMin, rMax, clear, rough = 0.22) => {
    const rad = rMin + R() * (rMax - rMin), sp = spot(rad * (1 + rough), clear);
    if (!sp) return null;
    const pts = blobPts(sp.x, sp.y, rad, R, 26, rough);
    circles.push({ x: sp.x, y: sp.y, r: rad * (1 + rough) });
    return pushArea({ kind, pts, block: true, cx: sp.x, cy: sp.y, r: rad });
  };
  const meander = (x, y, ang, step, maxSteps, ok, turn = 0.45) => {
    const pts = [x, y];
    for (let k = 0; k < maxSteps; k++) {
      ang += (R() - 0.5) * turn;
      const nx = x + Math.cos(ang) * step, ny = y + Math.sin(ang) * step;
      if (!ok(nx, ny)) break;
      x = nx; y = ny; pts.push(x, y);
    }
    return pts;
  };
  const flock = (kind, n) => { scene.birds = { kind, n, cx: (X0 + X1) / 2, cy: (Y0 + Y1) / 2, w: X1 - X0, h: Y1 - Y0, v: R() }; };

  if (id === 'beach') {
    const c = coast(110, 90);
    const pts = c.line.slice();
    pts.push(X1 + 2000, Y1 + 3000, X0 - 2000, Y1 + 3000);
    pushArea({ kind: 'sea', pts, line: c.line, block: true });
    scene.coast = c.line;
    // pontile
    {
      let best = null;
      for (let k = 0; k < 40; k++) { const x = b.minX + R() * (b.maxX - b.minX); const y = c.at(x); const d = dist(x, y - 40); if (d > wd + 50 && (!best || d < best.d)) best = { x, y, d }; }
      if (best) prop({ type: 'pier', x: best.x, y: best.y - 26, len: 360, w: 40, v: R() });
    }
    // barche
    for (let k = 0; k < 16; k++) {
      const x = X0 + R() * (X1 - X0), y = c.at(x) + 140 + R() * 620;
      const kind = R() < 0.55 ? 'sail' : R() < 0.6 ? 'motor' : 'buoy';
      prop({ type: 'boat', kind, x, y, rot: kind === 'sail' ? -0.4 + R() * 0.8 : R() * TAU, len: kind === 'buoy' ? 8 : 50 + R() * 26, v: R() });
    }
    // torrette dei bagnini
    for (let k = 0; k < 4; k++) {
      const x = X0 + 300 + R() * (X1 - X0 - 600), y = c.at(x) - 60;
      if (dist(x, y) < wd + 40 || !freeC(x, y, 30)) continue;
      prop({ type: 'box', kind: 'tower', x, y, w: 34, l: 34, rot: 0, h: 52, v: R() });
      circles.push({ x, y, r: 30 });
    }
    flock('gull', 7);
  }

  if (id === 'desert') {
    for (let k = 0; k < 5; k++) {
      const rad = 150 + R() * 170, sp = spot(rad * 1.2, wd + 60);
      if (!sp) continue;
      prop({ type: 'mesa', pts: blobPts(sp.x, sp.y, rad, R, 18, 0.18), h: 70 + R() * 80, x: sp.x, y: sp.y, r: rad * 1.2, v: R() });
      circles.push({ x: sp.x, y: sp.y, r: rad * 1.2 });
    }
    // oasi
    const oa = lake('oasis', 70, 100, wd + 120, 0.15);
    if (oa) {
      for (let k = 0; k < 7; k++) {
        const an = (k / 7) * TAU + R() * 0.4, rr = oa.r * 1.15 + 20 + R() * 30;
        const x = oa.cx + Math.cos(an) * rr, y = oa.cy + Math.sin(an) * rr;
        if (dist(x, y) > wd + 40) add({ type: 'palm', x, y, r: 26 + R() * 10, rot: R() * TAU, v: R() });
      }
    }
    // letto di un torrente in secca che attraversa la zona (la strada ci passa sopra)
    for (let k = 0; k < 2; k++) {
      const y = Y0 + (0.25 + 0.5 * R()) * (Y1 - Y0);
      scene.rivers.push({ kind: 'wash', w: 54 + R() * 30, pts: meander(X0 - 300, y, (R() - 0.5) * 0.5, 50, 200, (x) => x < X1 + 300, 0.35) });
    }
    for (let k = 0; k < 12; k++) {
      const sp = spot(28, wd + 40, R() < 0.5, 160);
      if (!sp) continue;
      prop({ type: 'spire', x: sp.x, y: sp.y, r: 16 + R() * 16, h: 40 + R() * 50, v: R(), dark: false });
      circles.push({ x: sp.x, y: sp.y, r: 32 });
    }
    scene.wind = [70, 18];
    flock('vulture', 3);
  }

  if (id === 'city') {
    const SW = 104, SP = 620;
    const xs = [], ys = [];
    for (let x = X0 - 900 + R() * 200; x < X1 + 900; x += SP + (R() - 0.5) * 140) xs.push(x);
    for (let y = Y0 - 900 + R() * 200; y < Y1 + 900; y += SP * 0.85 + (R() - 0.5) * 120) ys.push(y);
    scene.streets = { xs, ys, w: SW, x0: X0 - 1200, y0: Y0 - 1200, x1: X1 + 1200, y1: Y1 + 1200 };
    const walk = 16;
    for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
      const bx0 = xs[i] + SW / 2 + walk, bx1 = xs[i + 1] - SW / 2 - walk, by0 = ys[j] + SW / 2 + walk, by1 = ys[j + 1] - SW / 2 - walk;
      const nc = 1 + Math.floor(R() * 2.6), nr = 1 + Math.floor(R() * 2.2);
      for (let cx = 0; cx < nc; cx++) for (let cy = 0; cy < nr; cy++) {
        const lx0 = bx0 + ((bx1 - bx0) * cx) / nc + 5, lx1 = bx0 + ((bx1 - bx0) * (cx + 1)) / nc - 5;
        const ly0 = by0 + ((by1 - by0) * cy) / nr + 5, ly1 = by0 + ((by1 - by0) * (cy + 1)) / nr - 5;
        const clear = rectClear(lx0, ly0, lx1, ly1);
        const x = (lx0 + lx1) / 2, y = (ly0 + ly1) / 2;
        if (clear > wd + 34) {
          const tall = R();
          prop({ type: 'box', kind: 'building', x, y, w: lx1 - lx0, l: ly1 - ly0, rot: 0, h: 60 + Math.pow(tall, 1.6) * 210, v: R(), neon: R() < 0.28 ? Math.floor(R() * 4) : -1 });
        } else if (clear > wd - 40 && dist(x, y) > wd + 60) {
          // lotto troppo vicino al circuito: piazza alberata
          pushArea({ kind: 'park', pts: [lx0, ly0, lx1, ly0, lx1, ly1, lx0, ly1], block: false });
          for (let t = 0; t < 4; t++) {
            const tx = lx0 + 30 + R() * (lx1 - lx0 - 60), ty = ly0 + 30 + R() * (ly1 - ly0 - 60);
            if (dist(tx, ty) > wd + 46) add({ type: 'tree', x: tx, y: ty, r: 22 + R() * 14, rot: R() * TAU, v: R() });
          }
        }
      }
    }
    // auto parcheggiate e lampioni lungo le strade
    const park = (x, y, a) => { if (dist(x, y) > wd + 30 && R() < 0.42) scene.parked.push({ x, y, a, car: Math.floor(R() * 8), c: Math.floor(R() * 8) }); };
    for (let i = 0; i < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
      for (let y = ys[j] + SW / 2 + 40; y < ys[j + 1] - SW / 2 - 40; y += 58) { park(xs[i] - SW / 2 + 15, y, Math.PI / 2); park(xs[i] + SW / 2 - 15, y, -Math.PI / 2); }
    }
    for (let j = 0; j < ys.length; j++) for (let i = 0; i + 1 < xs.length; i++) {
      for (let x = xs[i] + SW / 2 + 40; x < xs[i + 1] - SW / 2 - 40; x += 58) { park(x, ys[j] - SW / 2 + 15, 0); park(x, ys[j] + SW / 2 - 15, Math.PI); }
    }
    for (const x of xs) for (const y of ys) {
      const lx = x + SW / 2 + 7, ly = y + SW / 2 + 7;
      if (lx < X0 || lx > X1 || ly < Y0 || ly > Y1 || dist(lx, ly) < wd + 26) continue;
      add({ type: 'lamp', x: lx, y: ly, r: 8, ax: -0.7071, ay: -0.7071 });
      lights.push({ x: lx - 22, y: ly - 22, r: 150 });
    }
  }

  if (id === 'forest') {
    const lakes = [lake('lake', 230, 360, wd + 50, 0.25), lake('lake', 160, 240, wd + 50, 0.25)].filter(Boolean);
    for (const L of lakes) {
      L.pads = []; L.reeds = [];
      for (let k = 0; k < 14; k++) { const an = R() * TAU, rr = R() * L.r * 0.6; L.pads.push(L.cx + Math.cos(an) * rr, L.cy + Math.sin(an) * rr, 6 + R() * 7, R() * TAU); }
      for (let i = 0; i < L.pts.length; i += 2) if (R() < 0.55) L.reeds.push(L.pts[i], L.pts[i + 1], R());
    }
    if (lakes[0]) {
      const L = lakes[0];
      // pontile sul lago
      let bi = 0, bd = Infinity;
      for (let i = 0; i < L.pts.length; i += 2) { const d = dist(L.pts[i], L.pts[i + 1]); if (d < bd) { bd = d; bi = i; } }
      const ex = L.pts[bi], ey = L.pts[bi + 1], an = Math.atan2(L.cy - ey, L.cx - ex);
      prop({ type: 'pier', x: ex - Math.cos(an) * 26, y: ey - Math.sin(an) * 26, len: L.r * 0.55, w: 30, rot: an, wood: true, v: R() });
      // torrente che esce dal lago e passa sotto la strada
      const far = (bi + L.pts.length / 2) % L.pts.length;
      const sx = L.pts[far], sy = L.pts[far + 1], a0 = Math.atan2(sy - L.cy, sx - L.cx);
      scene.rivers.push({ kind: 'creek', w: 30, pts: meander(sx, sy, a0, 40, 260, (x, y) => x > X0 - 400 && x < X1 + 400 && y > Y0 - 400 && y < Y1 + 400, 0.5) });
      // capanno di legno
      const cb = spot(50, wd + 40);
      if (cb) { prop({ type: 'box', kind: 'cabin', x: cb.x, y: cb.y, w: 80, l: 60, rot: R() * TAU, h: 34, v: R() }); circles.push({ x: cb.x, y: cb.y, r: 60 }); scene.smokes.push({ x: cb.x, y: cb.y, h: 52, kind: 'chimney' }); }
    }
    flock('bird', 6);
    scene.wind = [24, 14];
  }

  if (id === 'snow') {
    const ice = [lake('ice', 220, 330, wd + 50, 0.2), lake('ice', 140, 210, wd + 50, 0.2)].filter(Boolean);
    for (const L of ice) {
      L.cracks = [];
      for (let k = 0; k < 9; k++) {
        const an = R() * TAU, rr = R() * L.r * 0.5;
        L.cracks.push(meander(L.cx + Math.cos(an) * rr, L.cy + Math.sin(an) * rr, R() * TAU, 18, 3 + Math.floor(R() * 6), (x, y) => pointInPoly(L.pts, x, y), 1.2));
      }
    }
    for (let k = 0; k < 4; k++) {
      const sp = spot(64, wd + 46);
      if (!sp) continue;
      const rot = Math.round(R() * 4) * (Math.PI / 2) + (R() - 0.5) * 0.4;
      prop({ type: 'box', kind: 'chalet', x: sp.x, y: sp.y, w: 96, l: 72, rot, h: 36, v: R() });
      circles.push({ x: sp.x, y: sp.y, r: 66 });
      scene.smokes.push({ x: sp.x + Math.cos(rot) * 28, y: sp.y + Math.sin(rot) * 28, h: 66, kind: 'chimney' });
    }
    // cumuli di neve all'esterno dei muri, in curva
    for (const k of scene.kerbs) {
      for (let q = 0; q < k.len; q += 2) {
        const c = sideOf(k.a + q, -k.sgn, wd + 20 + R() * 16);
        if (exact(c.x, c.y) > wd + 12 && freeC(c.x, c.y, 14)) add({ type: 'drift', x: c.x, y: c.y, r: 16 + R() * 14, rot: c.h, v: R() });
      }
    }
    flock('crow', 4);
    scene.wind = [36, 26];
  }

  if (id === 'stadium') {
    const r1 = runs[1];
    if (r1 && r1.len > 24) {
      for (let k = 0; k < Math.min(3, Math.floor(r1.len / 9)); k++) {
        const i = (r1.a + 5 + k * 9) % N;
        const c = sideOf(i, 1, wd + 80);
        if (exact(c.x, c.y) < wd + 60 || !freeC(c.x, c.y, 60)) continue;
        add({ type: 'stand', x: c.x, y: c.y, r: 66, w: 120, h: 70, rot: c.h, side: 1, v: R() });
      }
    }
    for (let k = 0; k < 6; k++) {
      const sp = spot(24, wd + 70, true, 200);
      if (!sp) continue;
      let bi = 0, bd = Infinity;
      for (let i = 0; i < N; i += 4) { const d = Math.hypot(s[i].x - sp.x, s[i].y - sp.y); if (d < bd) { bd = d; bi = i; } }
      prop({ type: 'flood', x: sp.x, y: sp.y, rot: Math.atan2(s[bi].y - sp.y, s[bi].x - sp.x), h: 250, v: R() });
      circles.push({ x: sp.x, y: sp.y, r: 140 });
    }
    {
      const sp = spot(130, wd + 50);
      if (sp) {
        let bi = 0, bd = Infinity;
        for (let i = 0; i < N; i += 2) { const d = Math.hypot(s[i].x - sp.x, s[i].y - sp.y); if (d < bd) { bd = d; bi = i; } }
        prop({ type: 'screen', x: sp.x, y: sp.y, rot: Math.atan2(s[bi].y - sp.y, s[bi].x - sp.x), w: 210, v: R() });
        circles.push({ x: sp.x, y: sp.y, r: 130 });
      }
    }
    for (let k = 0; k < 2; k++) {
      const W = 380, H = 250, sp = spot(Math.hypot(W, H) / 2, wd + 40);
      if (!sp) continue;
      pushArea({ kind: 'parking', pts: [sp.x - W / 2, sp.y - H / 2, sp.x + W / 2, sp.y - H / 2, sp.x + W / 2, sp.y + H / 2, sp.x - W / 2, sp.y + H / 2], block: true });
      circles.push({ x: sp.x, y: sp.y, r: Math.hypot(W, H) / 2 });
      for (let row = 0; row < 3; row++) for (let col = 0; col < 9; col++) {
        if (R() < 0.3) continue;
        const x = sp.x - W / 2 + 26 + col * 41, y = sp.y - H / 2 + 40 + row * 85;
        scene.parked.push({ x, y, a: (row % 2 ? -1 : 1) * Math.PI / 2 + (R() - 0.5) * 0.08, car: Math.floor(R() * 8), c: Math.floor(R() * 8) });
      }
    }
    scene.blimp = { cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2, rx: (b.maxX - b.minX) * 0.45, ry: (b.maxY - b.minY) * 0.45 };
    flock('bird', 3);
  }

  if (id === 'industrial') {
    let maxY = -Infinity; for (const p of s) maxY = Math.max(maxY, p.y);
    const qy = maxY + wd + 150;
    pushArea({ kind: 'harbor', pts: [X0 - 3000, qy, X1 + 3000, qy, X1 + 3000, Y1 + 3000, X0 - 3000, Y1 + 3000], block: true, quay: qy });
    // navi attraccate e gru
    const span = b.maxX - b.minX;
    const shipsX = [b.minX + span * (0.18 + R() * 0.15), b.minX + span * (0.62 + R() * 0.15)];
    shipsX.forEach((x, k) => {
      const len = 480 + R() * 120, wid = 100 + R() * 20;
      prop({ type: 'ship', x, y: qy + 30 + wid / 2, rot: k % 2 ? Math.PI : 0, len, wid, v: R() });
      for (const o of [-0.25, 0.22]) prop({ type: 'crane', x: x + o * len, y: qy - 46, rot: Math.PI / 2, h: 150, v: R() });
    });
    // piazzali dei container
    for (let k = 0; k < 5; k++) {
      const W = 240 + R() * 140, H = 170 + R() * 90, sp = spot(Math.hypot(W, H) / 2, wd + 30);
      if (!sp) continue;
      circles.push({ x: sp.x, y: sp.y, r: Math.hypot(W, H) / 2 });
      const rot = R() < 0.5 ? 0 : Math.PI / 2;
      const ca = Math.cos(rot), sa = Math.sin(rot);
      for (let row = 0; row * 32 < H - 30; row++) for (let col = 0; col * 92 < W - 90; col++) {
        if (R() < 0.18) continue;
        const lx = -W / 2 + 46 + col * 92, ly = -H / 2 + 16 + row * 32;
        const x = sp.x + lx * ca - ly * sa, y = sp.y + lx * sa + ly * ca;
        const lv = 1 + Math.floor(Math.pow(R(), 1.4) * 3);
        prop({ type: 'box', kind: 'container', x, y, w: 86, l: 26, rot, h: 25 * lv, v: R() });
      }
    }
    for (let k = 0; k < 3; k++) {
      const sp = spot(150, wd + 40);
      if (!sp) continue;
      prop({ type: 'box', kind: 'warehouse', x: sp.x, y: sp.y, w: 230 + R() * 60, l: 150 + R() * 40, rot: R() < 0.5 ? 0 : Math.PI / 2, h: 64, v: R() });
      circles.push({ x: sp.x, y: sp.y, r: 150 });
    }
    for (let k = 0; k < 3; k++) {
      const sp = spot(64, wd + 40);
      if (!sp) continue;
      prop({ type: 'tank', x: sp.x, y: sp.y, r: 44 + R() * 18, h: 56, v: R() });
      circles.push({ x: sp.x, y: sp.y, r: 70 });
    }
    // pile di container sparse lungo il circuito
    for (let k = 0; k < 60; k++) {
      const c = sideOf(Math.floor(R() * N), R() < 0.5 ? -1 : 1, wd + 70 + R() * 280);
      if (dist(c.x, c.y) < wd + 96 || !freeC(c.x, c.y, 58) || inArea(c.x, c.y, 60)) continue;
      const rot = c.h + (R() < 0.5 ? 0 : Math.PI / 2) + (R() - 0.5) * 0.16, n = 1 + Math.floor(R() * 3);
      const ca = Math.cos(rot), sa = Math.sin(rot);
      for (let j = 0; j < n; j++) {
        const ly = (j - (n - 1) / 2) * 29 + (R() - 0.5) * 4, lx = (R() - 0.5) * 10;
        prop({ type: 'box', kind: 'container', x: c.x + lx * ca - ly * sa, y: c.y + lx * sa + ly * ca, w: 86, l: 26, rot, h: 25 * (1 + Math.floor(Math.pow(R(), 1.5) * 2.6)), v: R() });
      }
      circles.push({ x: c.x, y: c.y, r: 58 });
    }
    // binari che attraversano il porto
    {
      const y = b.minY + (b.maxY - b.minY) * (0.3 + R() * 0.4);
      scene.rivers.push({ kind: 'rail', w: 40, pts: [X0 - 1500, y, X1 + 1500, y] });
    }
    flock('gull', 6);
    scene.wind = [40, -8];
  }

  if (id === 'volcano') {
    const rad = 300 + R() * 100, sp = spot(rad, wd + 50);
    let cone = null;
    if (sp) {
      cone = prop({ type: 'cone', x: sp.x, y: sp.y, r: rad, h: 170, v: R() });
      circles.push({ x: sp.x, y: sp.y, r: rad });
      scene.smokes.push({ x: sp.x, y: sp.y, h: 170, kind: 'crater', r: rad * 0.3 });
    }
    // fiumi di lava che scendono dal vulcano e serpeggiano senza toccare la pista
    const lavaOk = (x, y) => dist(x, y) > wd + 64 && x > X0 && x < X1 && y > Y0 && y < Y1;
    for (let k = 0; k < 4; k++) {
      let x, y, a;
      if (cone && k < 3) { a = R() * TAU; x = cone.x + Math.cos(a) * cone.r * 0.75; y = cone.y + Math.sin(a) * cone.r * 0.75; }
      else { const p = spot(30, wd + 80, false, 80); if (!p) continue; x = p.x; y = p.y; a = R() * TAU; }
      if (!lavaOk(x, y)) continue;
      const pts = meander(x, y, a, 36, 46, lavaOk, 0.55);
      if (pts.length >= 10) scene.rivers.push({ kind: 'lava', w: 26 + R() * 16, pts });
    }
    for (let k = 0; k < 70; k++) {
      let x = X0 + R() * (X1 - X0), y = Y0 + R() * (Y1 - Y0);
      if (k % 3) { const c = sideOf(Math.floor(R() * N), R() < 0.5 ? -1 : 1, wd + 30 + R() * 260); x = c.x; y = c.y; }
      if (dist(x, y) < wd + 24 || !freeC(x, y, 10)) continue;
      scene.cracks.push(meander(x, y, R() * TAU, 16, 4 + Math.floor(R() * 6), (px, py) => dist(px, py) > wd + 16, 1.1));
    }
    for (let k = 0; k < 14; k++) {
      const p = spot(26, wd + 36, R() < 0.6, 140);
      if (!p) continue;
      prop({ type: 'spire', x: p.x, y: p.y, r: 14 + R() * 16, h: 46 + R() * 60, v: R(), dark: true });
      circles.push({ x: p.x, y: p.y, r: 30 });
    }
    scene.wind = [22, -30];
  }

  /* ---------- rilievi del terreno: colline, dune, montagne, cumuli (vista 3D) ---------- */
  // Collinette a terrazze vicino alla pista: con la camera prospettica mostrano i fianchi e danno profondità.
  // Sulle colline del bosco e sulle montagne innevate crescono alberi, disegnati alla quota del terreno.
  const HILLS = {
    beach: { n: 4, r: [110, 180], h: [26, 46], pal: 'dune' },
    desert: { n: 4, r: [110, 190], h: [46, 84], pal: 'rock' },
    forest: { n: 6, r: [150, 250], h: [56, 104], pal: 'grass', tree: 'tree' },
    snow: { n: 5, r: [150, 250], h: [90, 150], pal: 'snow', tree: 'pine' },
    stadium: { n: 3, r: [110, 170], h: [24, 38], pal: 'lawn' },
    industrial: { n: 4, r: [70, 115], h: [38, 64], pal: 'gravel' },
    volcano: { n: 5, r: [110, 200], h: [56, 104], pal: 'ash' },
  }[id];
  if (HILLS) {
    for (let k = 0; k < HILLS.n; k++) {
      const rad = HILLS.r[0] + R() * (HILLS.r[1] - HILLS.r[0]), sp = spot(rad * 1.15, wd + 46);
      if (!sp) continue;
      const h = HILLS.h[0] + R() * (HILLS.h[1] - HILLS.h[0]);
      const hill = prop({ type: 'hill', x: sp.x, y: sp.y, r: rad, h, pal: HILLS.pal, pts: blobPts(sp.x, sp.y, rad, R, 28, 0.2), v: R(), trees: [] });
      circles.push({ x: sp.x, y: sp.y, r: rad * 1.15 });
      if (HILLS.tree) {
        const nT = 3 + Math.floor(R() * 5);
        for (let q = 0; q < nT; q++) {
          // quota sul profilo della collina: z = h (1 - ρ²)
          const an = R() * TAU, rho = 0.15 + R() * 0.6, x = sp.x + Math.cos(an) * rad * rho, y = sp.y + Math.sin(an) * rad * rho;
          hill.trees.push({ type: HILLS.tree, x, y, z: h * (1 - rho * rho), r: HILLS.tree === 'pine' ? 20 + R() * 14 : 22 + R() * 18, rot: R() * TAU, v: R() });
        }
      }
    }
  }

  /* ---------- lampioni, pile di gomme, tribune ---------- */
  if (theme.lamps) {
    for (let i = 0; i < N; i += 11) {
      if (open[i]) continue;
      const side = (i / 11) % 2 ? 1 : -1, c = sideOf(i, side, wd + 16);
      if (exact(c.x, c.y) < wd + 8) continue;
      add({ type: 'lamp', x: c.x, y: c.y, r: 8, ax: -c.p.nx * side, ay: -c.p.ny * side });
      lights.push({ x: c.x - c.p.nx * side * 40, y: c.y - c.p.ny * side * 40, r: 190 });
    }
  }
  if (theme.tires) {
    for (let i = 0; i < N; i += 3) {
      const p = s[i];
      if (Math.abs(p.k) < 1 / 420 || open[i]) continue;
      const c = sideOf(i, -Math.sign(p.k), wd + 14);
      if (exact(c.x, c.y) < wd + 6 || !fits(c.x, c.y, 12) || !freeC(c.x, c.y, 4)) continue;
      add({ type: 'tires', x: c.x, y: c.y, r: 12, rot: R() * 6, v: R() });
    }
  }
  if (theme.stands) {
    const r0 = runs[0] || { a: 0, len: 20 };
    for (let k = 0; k < Math.min(5, Math.floor(r0.len / 8)); k++) {
      const i = (r0.a + 4 + k * 8) % N;
      for (const side of [-1, 1]) {
        const c = sideOf(i, side, wd + 80);
        if (exact(c.x, c.y) < wd + 60 || !fits(c.x, c.y, 60) || !freeC(c.x, c.y, 50)) continue;
        add({ type: 'stand', x: c.x, y: c.y, r: 66, w: 120, h: 70, rot: c.h, side, v: R() });
      }
    }
  }

  /* ---------- decorazioni sparse ---------- */
  const types = Object.entries(theme.decos);
  const totalW = types.reduce((a, [, w]) => a + w, 0);
  const area = ((X1 - X0) * (Y1 - Y0)) / 1e6;
  const target = decos.length + Math.round(area * totalW * 0.9);
  const sizeOf = {
    palm: [26, 38], umbrella: [16, 22], rock: [10, 22], towel: [12, 14], cactus: [14, 22], drybush: [10, 16],
    tree: [24, 46], bush: [12, 18], log: [18, 26], pine: [22, 38], snowrock: [12, 24], snowman: [12, 14],
    flag: [6, 6], barrel: [9, 11], crate: [12, 16], lava: [40, 80], darkrock: [12, 28], vent: [16, 22], flowers: [16, 30],
  };
  const sea = scene.areas.find((a) => a.kind === 'sea');
  let tries = 0;
  while (totalW > 0 && decos.length < target && tries++ < target * 14) {
    let pick = R() * totalW, type = types[0][0];
    for (const [t, w] of types) { if ((pick -= w) <= 0) { type = t; break; } }
    const [r0, r1] = sizeOf[type] || [16, 24];
    const r = r0 + R() * (r1 - r0);
    const x = X0 + R() * (X1 - X0), y = Y0 + R() * (Y1 - Y0);
    const dt = dist(x, y);
    if (dt < wd + 26 + r) continue;
    if (type === 'towel' || type === 'umbrella') {
      const nearSea = sea && polyEdgeDist(sea.line, x, y, false) < 300;
      if (!nearSea && dt > wd + 260) continue;
    }
    if (!freeC(x, y, r * 0.8) || inArea(x, y, r + 6) || !fits(x, y, r)) continue;
    add({ type, x, y, r, rot: R() * TAU, v: R() });
  }
  // più dettagli vicino alla pista, dove passa davvero lo sguardo di chi guida
  const nearN = totalW > 0 ? Math.round(N * 0.24) : 0;
  for (let k = 0, tr2 = 0; k < nearN && tr2 < nearN * 8; tr2++) {
    let pick = R() * totalW, type = types[0][0];
    for (const [t, w] of types) { if ((pick -= w) <= 0) { type = t; break; } }
    const [r0, r1] = sizeOf[type] || [16, 24];
    const r = r0 + R() * (r1 - r0);
    const c = sideOf(Math.floor(R() * N), R() < 0.5 ? -1 : 1, wd + 30 + r + Math.pow(R(), 1.5) * 340);
    if (dist(c.x, c.y) < wd + 26 + r || !freeC(c.x, c.y, r * 0.8) || inArea(c.x, c.y, r + 6) || !fits(c.x, c.y, r)) continue;
    add({ type, x: c.x, y: c.y, r, rot: R() * TAU, v: R() });
    k++;
  }
  const low = { lava: 1, towel: 1, flowers: 1, drift: 1 };
  decos.sort((a, b) => (low[b.type] || 0) - (low[a.type] || 0));
  return scene;
}
