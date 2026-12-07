import { rng, hashStr, clamp } from './util.js';
import { buildScenery } from './scenery.js';
import { GEO } from './circuits-data.js';
import { CIRCUITS, GP_THEMES, GP_CUPS } from './circuits.js';

export const SCALE = 40;
const SPACING = 16;

export const THEMES = {
  beach: {
    label: 'Spiaggia', ground: ['#e9d7a2', '#dfc88c', '#f2e4bb'], runoff: '#f3e6c0', road: '#5d6168', edge: '#f4f4f4',
    line: '#f4f4f4', kerb: ['#e8453c', '#ffffff'], wall: ['#1e7fd8', '#ffffff'], grip: 1, surface: 'Asfalto',
    dust: '#e2cf98', skid: 'rgba(20,20,20,0.30)', tires: true,
    decos: { palm: 7, umbrella: 3, rock: 1.5, towel: 2.5 },
  },
  desert: {
    label: 'Deserto', ground: ['#d9a568', '#cf9a5c', '#e4b47c'], runoff: '#cf9658', road: '#b27748', edge: '#94603a',
    line: null, kerb: null, wall: ['#7a4b26', '#c98a4b'], grip: 0.84, surface: 'Sterrato',
    dust: '#e0b27a', skid: 'rgba(80,40,15,0.32)', tires: false,
    decos: { cactus: 5, rock: 5, drybush: 4 },
  },
  city: {
    label: 'Città di notte', night: true, ground: ['#3b4049', '#353941', '#42474f'], runoff: '#4a4f58', road: '#26282d', edge: '#d8d8d8',
    line: '#e8d34a', kerb: ['#d9d9d9', '#55585e'], wall: ['#9aa0a8', '#5f646c'], grip: 1, surface: 'Asfalto',
    dust: '#666a72', skid: 'rgba(0,0,0,0.45)', tires: false, lamps: true,
    decos: {},
  },
  forest: {
    label: 'Foresta', ground: ['#4c8a36', '#468232', '#57983f'], runoff: '#5c9a42', road: '#585c63', edge: '#f2f2f2',
    line: '#f2f2f2', kerb: ['#d33a2f', '#ffffff'], wall: ['#e8e8e8', '#d33a2f'], grip: 1, surface: 'Asfalto',
    dust: '#6b5a3a', skid: 'rgba(20,20,20,0.30)', tires: true,
    decos: { tree: 15, bush: 6, log: 1.2, flowers: 3 },
  },
  snow: {
    label: 'Neve e ghiaccio', ground: ['#eef3f7', '#e2eaf1', '#f8fbfd'], runoff: '#e6eef5', road: '#a9bdcc', edge: '#ffffff',
    line: null, kerb: ['#2f6fd6', '#ffffff'], wall: ['#f05a28', '#ffffff'], grip: 0.62, surface: 'Ghiaccio',
    dust: '#ffffff', skid: 'rgba(60,85,110,0.28)', tires: false,
    decos: { pine: 11, snowrock: 3, snowman: 0.5 },
  },
  stadium: {
    label: 'Stadio', ground: ['#3f9a46', '#3a9141', '#46a24d'], runoff: '#c9b48a', road: '#55595f', edge: '#ffffff',
    line: '#ffffff', kerb: ['#e8453c', '#ffffff'], wall: ['#ffd23f', '#222222'], grip: 1, surface: 'Asfalto',
    dust: '#c9b48a', skid: 'rgba(20,20,20,0.32)', tires: true, stands: true,
    decos: { tree: 2, flag: 1.5 },
  },
  industrial: {
    label: 'Porto industriale', ground: ['#8d9094', '#868a8e', '#989b9f'], runoff: '#7b7e82', road: '#45474b', edge: '#f2c230',
    line: '#f2f2f2', kerb: ['#f2c230', '#222222'], wall: ['#f2c230', '#222222'], grip: 1, surface: 'Asfalto',
    dust: '#a7a9ac', skid: 'rgba(0,0,0,0.40)', tires: false,
    decos: { barrel: 3, crate: 2.5 },
  },
  volcano: {
    label: 'Vulcano', ground: ['#3a2b27', '#33261f', '#45332b'], runoff: '#2a1e1a', road: '#6a4a3a', edge: '#8e6450',
    line: null, kerb: null, wall: ['#ff6a1a', '#2a1a14'], grip: 0.86, surface: 'Sterrato', ember: true,
    dust: '#5a4034', skid: 'rgba(0,0,0,0.40)', tires: false,
    decos: { lava: 2.4, darkrock: 6, vent: 1 },
  },
};

Object.assign(THEMES, GP_THEMES);

// Circuiti delle versioni precedenti (fantasia), non più in calendario in questo ramo.
export const FANTASY_TRACKS = [
  { id: 'baia', name: 'Baia del Sole', theme: 'beach', width: 180, hazards: [],
    points: [[10, 40], [14, 20], [30, 10], [55, 12], [70, 22], [85, 15], [100, 22], [102, 42], [88, 55], [65, 50], [50, 62], [30, 66], [14, 58]] },
  { id: 'canyon', name: 'Canyon Rosso', theme: 'desert', width: 175,
    hazards: [{ t: 0.33, off: 0.45, type: 'rock' }, { t: 0.61, off: -0.45, type: 'rock' }, { t: 0.86, off: 0.4, type: 'rock' }],
    points: [[10, 50], [12, 25], [28, 12], [45, 20], [52, 38], [66, 42], [74, 25], [90, 14], [108, 22], [110, 45], [96, 62], [75, 66], [55, 58], [35, 70], [18, 68]] },
  { id: 'metropoli', name: 'Metropoli Notte', theme: 'city', width: 170, hazards: [{ t: 0.45, off: 0.35, type: 'oil' }],
    points: [[10, 10], [50, 10], [58, 12], [60, 20], [60, 30], [62, 36], [70, 38], [95, 38], [102, 42], [104, 50], [104, 70], [100, 76], [92, 78], [20, 78], [12, 74], [10, 66], [10, 50], [14, 44], [30, 42], [34, 36], [32, 30], [14, 28], [10, 22]] },
  { id: 'foresta', name: 'Foresta Smeraldo', theme: 'forest', width: 165,
    hazards: [{ t: 0.2, off: -0.4, type: 'mud' }, { t: 0.55, off: 0.45, type: 'mud' }, { t: 0.8, off: 0, type: 'mud' }],
    points: [[12, 30], [20, 12], [38, 8], [48, 18], [44, 32], [52, 42], [66, 36], [72, 20], [88, 12], [104, 20], [106, 38], [94, 48], [98, 62], [84, 74], [64, 70], [50, 78], [30, 76], [20, 62], [16, 46]] },
  { id: 'ghiaccio', name: 'Picchi Ghiacciati', theme: 'snow', width: 190, hazards: [],
    points: [[10, 40], [16, 16], [40, 10], [60, 18], [80, 10], [102, 16], [108, 36], [96, 48], [104, 62], [90, 76], [62, 70], [42, 78], [24, 76], [16, 64], [22, 54]] },
  { id: 'stadio', name: 'Stadio Otto', theme: 'stadium', width: 170, hazards: [],
    points: [[22, 18], [36, 26], [64, 54], [80, 62], [96, 54], [102, 40], [96, 26], [80, 18], [64, 26], [36, 54], [22, 62], [6, 54], [0, 40], [6, 26]] },
  { id: 'porto', name: 'Porto Industriale', theme: 'industrial', width: 170,
    hazards: [{ t: 0.25, off: 0.3, type: 'oil' }, { t: 0.5, off: -0.4, type: 'oil' }, { t: 0.76, off: 0.2, type: 'oil' }],
    points: [[10, 20], [40, 12], [70, 14], [98, 10], [108, 24], [100, 36], [78, 38], [70, 48], [84, 58], [104, 62], [102, 78], [70, 82], [44, 76], [34, 62], [30, 48], [16, 44], [6, 32]] },
  { id: 'vulcano', name: 'Cuore del Vulcano', theme: 'volcano', width: 165,
    hazards: [{ t: 0.3, off: 0.45, type: 'rock' }, { t: 0.52, off: -0.5, type: 'mud' }, { t: 0.72, off: -0.45, type: 'rock' }],
    points: [[14, 14], [50, 10], [86, 14], [100, 26], [88, 38], [64, 32], [46, 33], [37, 43], [46, 52], [64, 53], [90, 54], [104, 64], [94, 78], [60, 80], [36, 74], [28, 58], [16, 46], [10, 30]] },
];

export const TRACKS = CIRCUITS;
export const CUPS = GP_CUPS;

export const FANTASY_CUPS = [
  { id: 'sole', name: 'Coppa Sole', desc: '4 circuiti per iniziare', tracks: ['baia', 'canyon', 'foresta', 'stadio'], laps: 3, color: '#ffb703' },
  { id: 'tempesta', name: 'Coppa Tempesta', desc: 'Notte, ghiaccio, olio e lava', tracks: ['metropoli', 'ghiaccio', 'porto', 'vulcano'], laps: 3, color: '#4cc9f0' },
  { id: 'campioni', name: 'Coppa Campioni', desc: 'Tutti gli 8 circuiti, 2 giri', tracks: FANTASY_TRACKS.map((t) => t.id), laps: 2, color: '#f72585' },
];

// Circuiti reali: unità di gioco per metro (una monoposto di 46 unità ≈ 7,7 m: un po' più grande del vero,
// come la larghezza della pista, così le proporzioni auto/pista restano quelle reali).
export const M = 6;

// Catmull-Rom centripeta: niente anelli o cuspidi anche con punti irregolari.
// steps: numero fisso di punti per tratto, oppure (se maxStep) tanti punti quanti servono per tratti di maxStep unità.
function catmull(P, steps, maxStep = 0) {
  const n = P.length, out = [];
  const d = (a, b) => Math.pow(Math.hypot(b.x - a.x, b.y - a.y), 0.5) || 1e-4;
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    const t0 = 0, t1 = d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    const K = maxStep ? Math.max(2, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / maxStep)) : steps;
    for (let k = 0; k < K; k++) {
      const t = t1 + ((t2 - t1) * k) / K;
      const L = (pa, pb, ta, tb) => ({ x: ((tb - t) * pa.x + (t - ta) * pb.x) / (tb - ta), y: ((tb - t) * pa.y + (t - ta) * pb.y) / (tb - ta) });
      const A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
      const B1 = L(A1, A2, t0, t2), B2 = L(A2, A3, t1, t3);
      out.push(L(B1, B2, t1, t2));
    }
  }
  return out;
}

// Smussatura gaussiana di una polilinea chiusa (sigma in campioni): toglie le piccole spezzature del rilievo.
function smoothClosed(P, sigma) {
  if (!sigma) return P;
  const N = P.length, R = Math.ceil(sigma * 3), w = [];
  for (let o = -R; o <= R; o++) w.push(Math.exp(-(o * o) / (2 * sigma * sigma)));
  const ws = w.reduce((a, b) => a + b);
  return P.map((_, i) => {
    let x = 0, y = 0;
    for (let o = -R; o <= R; o++) { const p = P[(i + o + N) % N], k = w[o + R]; x += p.x * k; y += p.y * k; }
    return { x: x / ws, y: y / ws };
  });
}

function resample(dense, spacing) {
  const len = dense.length, cum = [0];
  for (let i = 1; i < len; i++) cum[i] = cum[i - 1] + Math.hypot(dense[i].x - dense[i - 1].x, dense[i].y - dense[i - 1].y);
  const total = cum[len - 1] + Math.hypot(dense[0].x - dense[len - 1].x, dense[0].y - dense[len - 1].y);
  const N = Math.round(total / spacing), sp = total / N;
  const cumAt = (j) => (j < len ? cum[j] : total);
  const out = [];
  let j = 0;
  for (let k = 0; k < N; k++) {
    const target = k * sp;
    while (cumAt(j + 1) < target) j++;
    const a = dense[j % len], b = dense[(j + 1) % len];
    const seg = cumAt(j + 1) - cum[j] || 1;
    const t = (target - cum[j]) / seg;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return { pts: out, spacing: sp, length: total };
}

function findRuns(s) {
  const N = s.length;
  const straight = s.map((p) => Math.abs(p.k) < 0.0009);
  const runs = [];
  let start = straight.indexOf(false);
  if (start < 0) start = 0;
  for (let c = 0, i = start, run = null; c <= N; c++, i = (i + 1) % N) {
    if (straight[i] && c < N) { if (!run) run = { a: i, len: 0 }; run.len++; } else if (run) { runs.push(run); run = null; }
  }
  return runs.sort((a, b) => b.len - a.len);
}

const cache = new Map();
export function getTrack(id) {
  if (!cache.has(id)) cache.set(id, buildTrack(TRACKS.find((t) => t.id === id) || TRACKS[0]));
  return cache.get(id);
}

/* Muri dei circuiti reali, per lato e per segmento: si allontanano fino a wmax ma si fermano dove un punto
   sarebbe più vicino a un altro tratto di pista (asse mediano), così due tratti vicini o l'interno di un
   tornante non si sovrappongono mai. level: 1 = tratto che passa sotto il ponte, 2 = tratto sul ponte
   (i due livelli si ignorano). */
function wallLimits(s, N, sp, halfW, wmax, level, cap = null) {
  const CS = 64, grid = new Map(), key = (gx, gy) => gx * 65536 + gy;
  for (let i = 0; i < N; i++) {
    const k = key(Math.floor(s[i].x / CS), Math.floor(s[i].y / CS));
    let c = grid.get(k); if (!c) grid.set(k, (c = [])); c.push(i);
  }
  const near = (i, j) => { let d = Math.abs(i - j); d = Math.min(d, N - d); return d <= 2; };
  const out = [new Float32Array(N), new Float32Array(N)];
  for (let i = 0; i < N; i++) {
    const p = s[i], li = level[i];
    for (let side = 0; side < 2; side++) {
      const sg = side ? -1 : 1;
      let lim = wmax;
      for (let d = 10; d <= wmax + 0.01; d += 5) {
        const qx = p.x + p.nx * sg * d, qy = p.y + p.ny * sg * d;
        const r = Math.ceil(d / CS), gx = Math.floor(qx / CS), gy = Math.floor(qy / CS);
        let bad = false;
        for (let ox = -r; ox <= r && !bad; ox++) for (let oy = -r; oy <= r && !bad; oy++) {
          const c = grid.get(key(gx + ox, gy + oy)); if (!c) continue;
          for (const j of c) {
            if (near(i, j)) continue;
            const lj = level[j];
            if (li && lj && li !== lj) continue;
            const dx = s[j].x - qx, dy = s[j].y - qy;
            if (dx * dx + dy * dy < (d - 1) * (d - 1)) { bad = true; break; }
          }
        }
        if (bad) { lim = d - 6; break; }
      }
      out[side][i] = cap ? Math.min(lim, cap(i, sg)) : lim;
    }
  }
  // variazioni graduali (niente "gradini" contro cui sbattere) e mai dentro la carreggiata
  for (const w of out) {
    for (let pass = 0; pass < 2; pass++) {
      for (let c = 0; c < N * 2; c++) { const i = c % N, j = (i + N - 1) % N; w[i] = Math.min(w[i], w[j] + 4); }
      for (let c = N * 2; c > 0; c--) { const i = c % N, j = (i + 1) % N; w[i] = Math.min(w[i], w[j] + 4); }
    }
    for (let i = 0; i < N; i++) w[i] = Math.max(w[i], halfW + 8);
  }
  return out;
}

export function buildTrack(def) {
  const theme = THEMES[def.theme];
  const real = !!def.geo;
  let pts, spacing, length;
  if (real) {
    const g = GEO[def.geo], P = [];
    for (let i = 0; i < g.length; i += 2) P.push({ x: (g[i] / 10) * M, y: (g[i + 1] / 10) * M });
    const fine = resample(catmull(P, 0, M * 2), M * 2).pts; // un punto ogni 2 m
    ({ pts, spacing, length } = resample(smoothClosed(fine, def.smooth ?? 2), SPACING));
  } else {
    const P = def.points.map(([x, y]) => ({ x: x * SCALE, y: y * SCALE }));
    ({ pts, spacing, length } = resample(catmull(P, 30), SPACING));
  }
  const N = pts.length;
  const s = pts.map((p) => ({ x: p.x, y: p.y }));
  for (let i = 0; i < N; i++) {
    const a = s[(i - 1 + N) % N], b = s[(i + 1) % N];
    let tx = b.x - a.x, ty = b.y - a.y; const l = Math.hypot(tx, ty) || 1;
    tx /= l; ty /= l;
    Object.assign(s[i], { tx, ty, nx: -ty, ny: tx, h: Math.atan2(ty, tx) });
  }
  // curvatura (1/raggio, con segno), smussata
  const kRaw = new Array(N);
  for (let i = 0; i < N; i++) {
    let d = s[(i + 2) % N].h - s[(i - 2 + N) % N].h;
    while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    kRaw[i] = d / (4 * spacing);
  }
  for (let i = 0; i < N; i++) {
    let sum = 0; for (let o = -3; o <= 3; o++) sum += kRaw[(i + o + N) % N];
    s[i].k = sum / 7;
  }
  // partenza: per i circuiti reali la linea vera (in metri dal primo punto del rilievo), altrimenti a 3/5 del rettilineo più lungo
  let st = 0;
  if (real) st = Math.round((def.start * M) / spacing) % N;
  else {
    const r0 = findRuns(s)[0];
    if (r0) st = (r0.a + Math.min(r0.len - 2, Math.max(28, Math.round(r0.len * 0.6)))) % N;
  }
  if (st) { const rot = s.splice(0, st); s.push(...rot); }
  // indice (dopo la rotazione) del punto a "m" metri dall'inizio del rilievo
  const atM = (m) => ((Math.round((m * M) / spacing) - st) % N + N) % N;

  const width = def.width, halfW = width / 2, shoulder = def.shoulder ?? 64, wallDist = halfW + shoulder;

  // tratti in cui il tracciato si incrocia con se stesso (es. "otto"): niente muro
  const open = new Uint8Array(N), level = new Uint8Array(N);
  let wallR, wallL, bridge = null, pit = null;
  if (real) {
    // ponte (Suzuka): il tratto "over" passa sopra a quello che incrocia
    if (def.bridge) {
      const up = atM(def.bridge.over);
      let low = -1, bd = Infinity;
      for (let j = 0; j < N; j++) {
        let di = Math.abs(j - up); di = Math.min(di, N - di);
        if (di < 40) continue;
        const d = Math.hypot(s[j].x - s[up].x, s[j].y - s[up].y);
        if (d < bd) { bd = d; low = j; }
      }
      const K = Math.ceil((wallDist + 30) / spacing);
      for (let o = -K; o <= K; o++) { level[(up + o + N) % N] = 2; level[(low + o + N) % N] = 1; }
      bridge = { up, low, K };
    }
    // corsia dei box lungo il rettilineo di partenza (metri dalla linea del via): lì il muretto è vicino alla pista
    if (def.pit) {
      const a = (Math.round((def.pit.from * M) / spacing) + N) % N, len = Math.round(((def.pit.to - def.pit.from) * M) / spacing);
      pit = { a, len, side: def.pit.side };
    }
    const inPit = (i) => pit && ((i - pit.a + N) % N) <= pit.len;
    // sul ponte: parapetti a filo della carreggiata (raccordati gradualmente ai muri a terra)
    [wallR, wallL] = wallLimits(s, N, spacing, halfW, wallDist, level,
      (i, sg) => Math.min(level[i] === 2 ? halfW + 14 : Infinity, inPit(i) && sg === pit.side ? halfW + 24 : Infinity));
  } else {
    const skip = Math.ceil((wallDist * Math.PI * 1.15) / spacing);
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        let di = Math.abs(i - j); di = Math.min(di, N - di);
        if (di <= skip) continue;
        if (Math.hypot(s[i].x - s[j].x, s[i].y - s[j].y) < wallDist * 2 + 10) { open[i] = 1; break; }
      }
    }
  }
  const openD = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (open[i]) for (let o = -4; o <= 4; o++) openD[(i + o + N) % N] = 1;
  if (!real) {
    wallR = new Float32Array(N); wallL = new Float32Array(N);
    for (let i = 0; i < N; i++) wallR[i] = wallL[i] = openD[i] ? wallDist * 1.7 : wallDist;
  }

  // profilo velocità per l'IA: v <= C * raggio (auto arcade) o v <= sqrt(aLat * raggio) (monoposto), poi frenata all'indietro.
  // Per le monoposto il raggio è quello della traiettoria ideale, più largo di quello della linea centrale.
  const C = 2.5 * Math.sqrt(theme.grip), aLat = def.aLat || 0;
  const vmax = s.map((p) => {
    const k = Math.max(Math.abs(p.k), 1e-5);
    if (!aLat) return Math.min(2000, C / k);
    const r = 1 / k, rLine = r + Math.min(r * 0.3, halfW * 0.3);
    return Math.min(2000, Math.sqrt(aLat * 0.85 * rLine));
  });
  const D = def.aiBrake || 620;
  for (let pass = 0; pass < 3; pass++) {
    // monoposto: in uscita di curva si dà gas in modo progressivo (niente piede giù finché la curva non finisce)
    if (aLat) for (let i = 1; i < N * 2; i++) { const pv = vmax[(i - 1) % N]; vmax[i % N] = Math.min(vmax[i % N], Math.sqrt(pv * pv + 2 * 300 * spacing)); }
    for (let i = N - 1; i >= 0; i--) {
      const nx = vmax[(i + 1) % N];
      vmax[i] = Math.min(vmax[i], Math.sqrt(nx * nx + 2 * D * spacing));
    }
  }
  s.forEach((p, i) => (p.vmax = vmax[i]));

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of s) { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); }

  const track = {
    id: def.id, name: def.name, theme: def.theme, def, s, N, spacing, length, width, halfW, shoulder, wallDist,
    open: openD, wallR, wallL, level, bridge, pit, real, grip: theme.grip, bounds: { minX, minY, maxX, maxY },
    items: [], decos: [], lights: [], corners: [], atM,
  };
  // curve con il loro nome (in metri dal primo punto del rilievo)
  if (def.corners) track.corners = def.corners.map(([m, name]) => ({ i: atM(m), name })).sort((a, b) => a.i - b.i);
  // lunghezza mostrata: quella ufficiale per i circuiti reali
  track.km = real ? def.real / 1000 : (length * 0.33) / 3600;
  track.kmh = real ? 3.6 / M : 0.33;

  const R = rng(hashStr(def.id));
  const runs = findRuns(s);
  if (!real) {
    // pedane turbo sui due rettilinei più lunghi
    for (const r of runs.slice(0, 2)) {
      if (r.len < 18) continue;
      const i = (r.a + 4) % N;
      const off = (R() - 0.5) * halfW * 0.8;
      const p = s[i];
      track.items.push({ type: 'boost', seg: i, x: p.x + p.nx * off, y: p.y + p.ny * off, h: p.h, r: 34 });
    }
    for (const hz of def.hazards) {
      const i = Math.round(hz.t * N) % N, p = s[i], off = hz.off * halfW;
      const r = hz.type === 'rock' ? 22 : hz.type === 'oil' ? 38 : 46;
      track.items.push({ type: hz.type, seg: i, x: p.x + p.nx * off, y: p.y + p.ny * off, h: p.h, r, v: R() });
    }
  }

  track.scene = buildScenery(track, theme, hashStr(def.id) ^ 0x5eed, runs);
  return track;
}

// Proiezione di un punto sulla linea centrale, cercando vicino al segmento suggerito.
export function locate(track, x, y, hint) {
  const s = track.s, N = track.N;
  let best = 0, bd = Infinity;
  if (hint == null || hint < 0) {
    for (let i = 0; i < N; i++) { const dx = s[i].x - x, dy = s[i].y - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } }
  } else {
    for (let o = -14; o <= 14; o++) {
      const i = (hint + o + N) % N; const dx = s[i].x - x, dy = s[i].y - y, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
  }
  const a = s[best], b = s[(best + 1) % N];
  let seg = best;
  let ex = b.x - a.x, ey = b.y - a.y;
  let t = ((x - a.x) * ex + (y - a.y) * ey) / (ex * ex + ey * ey);
  if (t < 0) {
    seg = (best - 1 + N) % N;
    const c = s[seg]; ex = a.x - c.x; ey = a.y - c.y;
    t = ((x - c.x) * ex + (y - c.y) * ey) / (ex * ex + ey * ey);
  }
  t = clamp(t, 0, 1);
  const p = s[seg], q = s[(seg + 1) % N];
  const px = p.x + (q.x - p.x) * t, py = p.y + (q.y - p.y) * t;
  let nx = p.nx + (q.nx - p.nx) * t, ny = p.ny + (q.ny - p.ny) * t;
  const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
  return { seg, frac: t, lat: (x - px) * nx + (y - py) * ny, nx, ny };
}
