import { angDiff, clamp } from './util.js';
import { DT } from './physics.js';

export const DIFFICULTY = [
  { label: 'Facile', speed: 0.84, corner: 0.88 },
  { label: 'Normale', speed: 0.93, corner: 0.97 },
  { label: 'Difficile', speed: 1.0, corner: 1.05 },
];

export function makeAI(difficulty, r = Math.random) {
  const d = DIFFICULTY[difficulty] || DIFFICULTY[1];
  return {
    speed: d.speed + (r() - 0.5) * 0.04,
    corner: d.corner + (r() - 0.5) * 0.06,
    line: (r() - 0.5) * 0.5,
    phase: r() * 10,
    stuck: 0, rev: 0,
  };
}

export function aiControl(car, race) {
  const tr = race.track, ai = car.ai, N = tr.N, s = tr.s;
  const fx = Math.cos(car.a), fy = Math.sin(car.a);
  const vf = car.vx * fx + car.vy * fy;

  if (race.phase !== 'countdown') {
    if (vf < 30 && ai.rev <= 0) ai.stuck += DT; else ai.stuck = Math.max(0, ai.stuck - DT * 2);
    if (ai.stuck > 1.1) { ai.rev = 0.9; ai.stuck = 0; }
  }

  const look = 70 + Math.max(0, vf) * 0.36;
  const idx = (car.seg + Math.round(look / tr.spacing)) % N;
  const ahead = (car.seg + Math.round((80 + Math.max(0, vf) * 0.7) / tr.spacing)) % N;
  let off = ai.line * tr.halfW + Math.sin(race.time * 0.35 + ai.phase) * tr.halfW * 0.15;
  const kA = s[ahead].k;
  off += Math.sign(kA) * Math.min(1, Math.abs(kA) * 260) * tr.halfW * 0.45;

  // evita le auto davanti; se è proprio sulla traiettoria e più lenta, rallenta invece di tamponarla
  let follow = Infinity;
  for (const o of race.cars) {
    if (o === car) continue;
    if (tr.bridge && tr.level[o.seg] && tr.level[car.seg] && tr.level[o.seg] !== tr.level[car.seg]) continue;
    const dx = o.x - car.x, dy = o.y - car.y;
    const along = dx * fx + dy * fy;
    if (along < 0 || along > 120) continue;
    const lat = -dx * fy + dy * fx;
    if (Math.abs(lat) < 36) off += (lat > 0 ? -1 : 1) * tr.halfW * 0.55;
    const gap = along - (car.spec.len + o.spec.len) / 2;
    if (Math.abs(lat) < (car.spec.wid + o.spec.wid) / 2 + 3 && gap < 12 + Math.max(0, vf) * 0.2) {
      const ov = o.vx * fx + o.vy * fy;
      follow = Math.min(follow, Math.max(35, ov + Math.max(0, gap - 4) * 3));
    }
  }
  off = clamp(off, -tr.halfW * 0.72, tr.halfW * 0.72);

  const p = s[idx];
  const tx = p.x + p.nx * off, ty = p.y + p.ny * off;
  const desired = Math.atan2(ty - car.y, tx - car.x);
  const diff = angDiff(car.a, desired);
  let steer = clamp(diff * 2.8, -1, 1);

  let vt = car.spec.maxSpeed * 1.3;
  const m = 2 + Math.round(Math.max(0, vf) * 0.12 / tr.spacing);
  for (let j = 0; j <= m; j++) vt = Math.min(vt, s[(car.seg + j) % N].vmax * ai.corner);
  if (!car.onRoad) vt = Math.min(vt, car.spec.maxSpeed * 0.8);
  vt = Math.min(vt, follow);

  let throttle = 1, brake = 0;
  if (vf > vt + 12) { throttle = 0; brake = clamp((vf - vt) / 110, 0, 1); }
  else if (vf > vt - 8) throttle = 0.45;
  if (Math.abs(diff) > 1.1 && vf > 160) { throttle = 0.2; }

  if (ai.rev > 0) {
    ai.rev -= DT;
    return { steer: -Math.sign(diff), throttle: 0, brake: 1, handbrake: false };
  }
  return { steer, throttle, brake, handbrake: false };
}
