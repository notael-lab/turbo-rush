import { locate } from './tracks.js';
import { lerp } from './util.js';

export const DT = 1 / 120;

export function createCar(spec, color, opts = {}) {
  return {
    spec, color, name: opts.name || spec.name, isPlayer: !!opts.isPlayer, ai: opts.ai || null, id: opts.id ?? 0,
    x: 0, y: 0, a: 0, vx: 0, vy: 0, av: 0,
    seg: -1, pos: 0, lat: 0, trav: 0,
    radius: (spec.len + spec.wid) / 4.2,
    boost: 0, oil: 0, mud: 0, spin: 0, slip: 0, onRoad: true, speedFactor: 1,
    inp: { steer: 0, throttle: 0, brake: 0, handbrake: false },
    lapsDone: 0, lapStart: 0, lapTimes: [], bestLap: null, finished: false, finishTime: null, place: 0, rank: 0,
    wrongT: 0, resetCool: 0,
  };
}

export function placeCar(car, track, seg, lat) {
  const p = track.s[seg];
  car.x = p.x + p.nx * lat; car.y = p.y + p.ny * lat; car.a = p.h;
  car.vx = car.vy = car.av = 0; car.seg = seg; car.pos = seg; car.lat = lat;
  car.boost = car.oil = car.mud = car.spin = 0;
}

export function speedOf(car) { return Math.hypot(car.vx, car.vy); }
export function forwardSpeed(car) { return car.vx * Math.cos(car.a) + car.vy * Math.sin(car.a); }

export function stepCar(car, track, inp, dt, events) {
  const s = car.spec;
  car.inp = inp;
  const onRoad = Math.abs(car.lat) <= track.halfW + 4;
  car.onRoad = onRoad;
  let gripMul = track.grip, speedMul = 1, dragMul = 1;
  if (!onRoad) {
    gripMul *= lerp(0.55, 0.95, s.offroad);
    speedMul = lerp(0.48, 0.93, s.offroad);
    dragMul = lerp(4.5, 1.4, s.offroad);
  }
  if (car.mud > 0) { car.mud -= dt; speedMul *= lerp(0.5, 0.85, s.offroad); dragMul *= 3; }
  if (car.oil > 0) { car.oil -= dt; gripMul *= 0.12; }
  const boosting = car.boost > 0;
  if (boosting) car.boost -= dt;
  if (car.resetCool > 0) car.resetCool -= dt;

  const maxV = s.maxSpeed * speedMul * (boosting ? 1.32 : 1) * car.speedFactor;
  const fx = Math.cos(car.a), fy = Math.sin(car.a);
  let vf = car.vx * fx + car.vy * fy;
  let vl = -car.vx * fy + car.vy * fx;

  const thr = inp.throttle, brk = inp.brake;
  if (thr > 0 && vf < maxV) {
    const r = Math.max(0, vf) / maxV;
    vf += s.accel * (boosting ? 1.7 : 1) * thr * (1 - r * r * 0.9) * dt;
  }
  if (brk > 0) {
    if (vf > 20) vf -= s.brake * brk * dt;
    else if (vf > -maxV * 0.38) vf -= s.accel * 0.55 * brk * dt;
  }
  if (vf > maxV) vf -= (vf - maxV) * 2.2 * dt;
  vf -= vf * (0.1 * dragMul + (thr === 0 && brk === 0 ? 0.55 : 0)) * dt;
  if (Math.abs(vf) < 3 && thr === 0 && brk === 0) vf = 0;

  const hb = inp.handbrake && Math.abs(vf) > 60;
  if (hb) vf -= Math.sign(vf) * 160 * dt;

  // sterzo
  const sp = Math.abs(vf);
  const auth = Math.min(1, sp / 110) * (1 - 0.3 * Math.min(1, sp / s.maxSpeed));
  let turn = inp.steer * s.turn * auth * (hb ? 1.5 : 1) * (vf >= 0 ? 1 : -1);
  // monoposto: l'aderenza limita l'accelerazione laterale (raggio minimo che cresce col quadrato della velocità)
  if (s.aLat && sp > 60) { const cap = (s.aLat * gripMul * (hb ? 1.4 : 1)) / sp; turn = Math.max(-cap, Math.min(cap, turn)); }
  if (car.spin > 0) { car.spin -= dt; turn += car.spinDir * 5.5 * Math.min(1, car.spin * 2); }
  car.av = turn;
  car.a += turn * dt;

  // aderenza laterale (più bassa = più derapata)
  const g = s.grip * gripMul * (hb ? 0.2 : 1);
  vl *= Math.exp(-g * dt);
  car.slip = Math.abs(vl);

  car.vx = vf * fx - vl * fy;
  car.vy = vf * fy + vl * fx;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // posizione sul tracciato
  const L = locate(track, car.x, car.y, car.seg);
  const N = track.N;
  const np = L.seg + L.frac;
  if (car.seg >= 0) {
    let d = np - car.pos;
    if (d > N / 2) d -= N; if (d < -N / 2) d += N;
    car.trav += d;
  }
  car.pos = np; car.seg = L.seg; car.lat = L.lat;

  // muri
  // distanza del muro dal lato in cui si trova l'auto, interpolata tra i due segmenti vicini
  const W = L.lat > 0 ? track.wallR : track.wallL, w0 = W[L.seg], w1 = W[(L.seg + 1) % N];
  const lim = w0 + (w1 - w0) * L.frac - car.radius;
  if (Math.abs(L.lat) > lim) {
    const sg = Math.sign(L.lat), nx = L.nx * sg, ny = L.ny * sg;
    const pen = Math.abs(L.lat) - lim;
    car.x -= nx * pen; car.y -= ny * pen;
    car.lat = sg * lim;
    const vn = car.vx * nx + car.vy * ny;
    if (vn > 0) {
      car.vx -= vn * 1.4 * nx; car.vy -= vn * 1.4 * ny;
      car.vx *= 0.985; car.vy *= 0.985;
      if (vn > 40 && events) events.push({ type: 'wall', car, power: vn, x: car.x + nx * car.radius, y: car.y + ny * car.radius });
    }
  }

  // oggetti sulla pista
  for (const it of track.items) {
    const dx = car.x - it.x, dy = car.y - it.y;
    if (Math.abs(dx) > 90 || Math.abs(dy) > 90) continue;
    const d = Math.hypot(dx, dy);
    if (it.type === 'rock') {
      const min = it.r + car.radius;
      if (d < min && d > 0.01) {
        const nx = dx / d, ny = dy / d;
        car.x += nx * (min - d); car.y += ny * (min - d);
        const vn = car.vx * nx + car.vy * ny;
        if (vn < 0) {
          car.vx -= vn * 1.5 * nx; car.vy -= vn * 1.5 * ny;
          if (vn < -40 && events) events.push({ type: 'wall', car, power: -vn, x: it.x + nx * it.r, y: it.y + ny * it.r });
        }
      }
    } else if (d < it.r + car.radius * 0.4) {
      if (it.type === 'boost') {
        if (car.boost < 0.3 && events) events.push({ type: 'boost', car });
        car.boost = 1.1;
      } else if (it.type === 'oil') {
        if (car.oil <= 0 && sp > 120) {
          car.spin = 0.55; car.spinDir = car.av >= 0 ? 1 : -1;
          if (events) events.push({ type: 'oil', car });
        }
        car.oil = 0.7;
      } else if (it.type === 'mud') {
        if (car.mud <= 0 && events) events.push({ type: 'mud', car });
        car.mud = 0.5;
      }
    }
  }
}

export function collideCars(cars, events, level = null) {
  for (let i = 0; i < cars.length; i++) {
    const a = cars[i];
    for (let j = i + 1; j < cars.length; j++) {
      const b = cars[j];
      // sul ponte e sotto il ponte non ci si tocca
      if (level && level[a.seg] && level[b.seg] && level[a.seg] !== level[b.seg]) continue;
      const dx = b.x - a.x, dy = b.y - a.y, min = a.radius + b.radius;
      if (Math.abs(dx) > min || Math.abs(dy) > min) continue;
      const d = Math.hypot(dx, dy);
      if (d >= min || d < 0.001) continue;
      const nx = dx / d, ny = dy / d;
      const ma = a.spec.mass, mb = b.spec.mass, im = 1 / ma + 1 / mb;
      const pen = min - d;
      a.x -= nx * pen * (1 / ma) / im; a.y -= ny * pen * (1 / ma) / im;
      b.x += nx * pen * (1 / mb) / im; b.y += ny * pen * (1 / mb) / im;
      const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rv < 0) {
        const jimp = (-(1 + 0.35) * rv) / im;
        a.vx -= (jimp / ma) * nx; a.vy -= (jimp / ma) * ny;
        b.vx += (jimp / mb) * nx; b.vy += (jimp / mb) * ny;
        // un pizzico di rotazione per rendere gli urti più vivaci
        const cross = Math.sin(Math.atan2(ny, nx) - a.a);
        a.a -= cross * Math.min(0.08, -rv / 4000) / ma;
        b.a += Math.sin(Math.atan2(-ny, -nx) - b.a) * Math.min(0.08, -rv / 4000) / mb;
        if (-rv > 60 && events) events.push({ type: 'car', a, b, power: -rv, x: a.x + nx * a.radius, y: a.y + ny * a.radius });
      }
    }
  }
}
