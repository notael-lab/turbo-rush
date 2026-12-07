// Velocità in unità-mondo al secondo. 1 auto ≈ 4 m ≈ 44 unità.
export const CARS = [
  { id: 'scintilla', name: 'Scintilla', desc: 'Compatta e scattante, perdona tutto.', type: 'hatch', len: 38, wid: 21,
    colors: ['#ffcc22', '#22c3ff', '#ff5d8f'], maxSpeed: 520, accel: 640, brake: 980, grip: 12, turn: 3.7, mass: 0.9, offroad: 0.55 },
  { id: 'fulmine', name: 'Fulmine GT', desc: 'Granturismo veloce ed equilibrata.', type: 'gt', len: 44, wid: 22,
    colors: ['#e8262b', '#2a5bff', '#f2f2f2'], maxSpeed: 600, accel: 580, brake: 1000, grip: 11, turn: 3.4, mass: 1.1, offroad: 0.4 },
  { id: 'bestia', name: 'Bestia V8', desc: 'Muscle car: potenza pura, coda ballerina.', type: 'muscle', len: 46, wid: 24,
    colors: ['#2b2b33', '#ff7a00', '#2bb673'], maxSpeed: 640, accel: 620, brake: 880, grip: 7.8, turn: 3.3, mass: 1.35, offroad: 0.35 },
  { id: 'formula', name: 'Formula X', desc: 'Monoposto: aderenza e velocità, odia lo sterrato.', type: 'formula', len: 46, wid: 22,
    colors: ['#00b3a4', '#ff2d55', '#ffd400'], maxSpeed: 660, accel: 690, brake: 1120, grip: 14, turn: 3.5, mass: 0.75, offroad: 0.12 },
  { id: 'ranger', name: 'Ranger 4x4', desc: 'Pesante e robusto, va ovunque.', type: '4x4', len: 48, wid: 26,
    colors: ['#4f8a2e', '#c0392b', '#e6e6e6'], maxSpeed: 540, accel: 520, brake: 860, grip: 9.5, turn: 3.0, mass: 1.8, offroad: 0.95 },
  { id: 'pizza', name: 'Pizza Express', desc: 'Furgone consegne: lento, ma chi lo sposta?', type: 'van', len: 52, wid: 26,
    colors: ['#f2f2f2', '#ffd23f', '#9b5de5'], maxSpeed: 500, accel: 470, brake: 800, grip: 9, turn: 2.9, mass: 2.1, offroad: 0.5 },
  { id: 'kart', name: 'Kart Razzo', desc: 'Minuscolo e nervoso, curva sul posto.', type: 'kart', len: 30, wid: 19,
    colors: ['#7cff3a', '#ff3ad1', '#3a8bff'], maxSpeed: 490, accel: 740, brake: 1120, grip: 13, turn: 4.4, mass: 0.55, offroad: 0.3 },
  { id: 'buggy', name: 'Dune Buggy', desc: 'Re della sabbia: derapate infinite.', type: 'buggy', len: 38, wid: 25,
    colors: ['#ff8c1a', '#00c2ff', '#e0e0e0'], maxSpeed: 560, accel: 620, brake: 920, grip: 8.6, turn: 3.8, mass: 0.95, offroad: 0.9 },
];

const norm = (v, a, b) => Math.max(0.08, Math.min(1, (v - a) / (b - a)));

export function carStats(c) {
  return [
    ['Velocità', norm(c.maxSpeed, 440, 670)],
    ['Accelerazione', norm(c.accel, 420, 750)],
    ['Sterzo', norm(c.turn, 2.6, 4.5)],
    ['Aderenza', norm(c.grip, 6.8, 14.5)],
    ['Fuoristrada', norm(c.offroad, 0, 1)],
    ['Peso', norm(c.mass, 0.4, 2.2)],
  ];
}

export const getCar = (id) => CARS.find((c) => c.id === id) || CARS[0];

/* ---------- Monoposto e scuderie del Gran Premio (tutte inventate) ---------- */
// Scala dei circuiti reali: 6 unità = 1 m, quindi 555 unità/s ≈ 333 km/h.
// Monoposto del Gran Premio: guida arcade come le auto del gioco originale (sterzo pronto a ogni velocità,
// accelerazione e freni da "Formula X"). hs: quanto si indurisce lo sterzo in velocità (più basso = curve veloci migliori).
export const F1_BASE = {
  type: 'formula', f1: true, len: 46, wid: 22, maxSpeed: 560, accel: 660, brake: 1080, grip: 14, turn: 3.4, hs: 0.3, mass: 0.75, offroad: 0.12,
};
export const TEAMS = [
  { id: 'aquila', name: 'Aquila Corse', base: 'Italia', color: '#9e1b32', accent: '#ffffff', drivers: ['L. Ferrandi', 'M. Varga'], tune: { maxSpeed: 566, hs: 0.32 },
    desc: 'Motore potentissimo: la più veloce in rettilineo.' },
  { id: 'nordlicht', name: 'Nordlicht Racing', base: 'Germania', color: '#2e3440', accent: '#88c0d0', drivers: ['S. Lindqvist', 'J. Brandt'], tune: { maxSpeed: 562, accel: 720 },
    desc: 'Equilibrata e precisa, esce forte dalle curve.' },
  { id: 'thunder', name: 'Thunder Bay GP', base: 'Regno Unito', color: '#123a7a', accent: '#ffd23f', drivers: ['R. Alvarez', 'D. Kowal'], tune: { hs: 0.18 },
    desc: 'Tanto carico aerodinamico: imbattibile nelle curve veloci.' },
  { id: 'sakura', name: 'Sakura Motorsport', base: 'Giappone', color: '#f4f4f4', accent: '#e85a9b', drivers: ['T. Okabe', 'H. Mori'], tune: { accel: 770, maxSpeed: 561 },
    desc: 'Leggera e scattante: brucia tutti in partenza.' },
  { id: 'verdant', name: 'Verdant Racing', base: 'Svizzera', color: '#1f8a5b', accent: '#ffffff', drivers: ['E. Novak', 'C. Dubois'], tune: { maxSpeed: 562, brake: 1200, hs: 0.26 },
    desc: 'Freni formidabili: sorpassi in staccata.' },
  { id: 'volta', name: 'Volta Racing', base: 'Brasile', color: '#5b2a86', accent: '#27d3f5', drivers: ['A. Costa', 'P. Adeyemi'], tune: { turn: 3.6, grip: 14.6 },
    desc: 'Agile e precisa nelle chicane e nei tornanti.' },
];
// numeri di gara: due per scuderia, nell'ordine dell'elenco
TEAMS.forEach((t, i) => (t.nums = [i * 2 + 1, i * 2 + 2]));
// sigla di tre lettere dal cognome, come sulle torri dei tempi
export const driverCode = (name) => (name === 'Tu' ? 'TU' : name.replace(/^.*\.\s*/, '').normalize('NFD').replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase());
export const teamSpec = (t) => ({ ...F1_BASE, ...t.tune, id: 'f1-' + t.id, name: t.name, colors: [t.color] });
export const getTeam = (id) => TEAMS.find((t) => t.id === id) || TEAMS[0];

export function teamStats(t) {
  const s = teamSpec(t);
  const n = (v, a, b) => Math.max(0.12, Math.min(1, (v - a) / (b - a)));
  return [
    ['Velocità', n(s.maxSpeed, 553, 568)],
    ['Accelerazione', n(s.accel, 620, 780)],
    ['Frenata', n(s.brake, 1000, 1220)],
    ['Curve veloci', n(0.36 - s.hs, 0.01, 0.19)],
    ['Agilità', n(s.turn + (s.grip - 14) * 0.5, 3.25, 3.95)],
  ];
}

// auto da id (anche le monoposto "f1-<scuderia>" salvate nei fantasmi e nei record)
export const specById = (id) => (id && id.startsWith('f1-') ? teamSpec(getTeam(id.slice(3))) : getCar(id));
