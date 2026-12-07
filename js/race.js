import { DT, createCar, placeCar, stepCar, collideCars, forwardSpeed } from './physics.js';
import { aiControl, makeAI } from './ai.js';
import { clamp } from './util.js';

export const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export const LIGHTS = 5; // semaforo di partenza: cinque luci rosse, una al secondo, poi si spengono
const GHOST_EVERY = 4; // un campione ogni 4 tick = 30 Hz
const NEUTRAL = { steer: 0, throttle: 0, brake: 0, handbrake: false };

/**
 * entrants: [{ spec, color, name, isPlayer, ai }]
 * mode: 'race' | 'ghost' | 'attract'
 */
export function createRace({ track, laps, mode, entrants, ghost = null, difficulty = 1, assist = false }) {
  const N = track.N;
  const cars = entrants.map((e, i) => {
    const car = createCar(e.spec, e.color, { name: e.name, isPlayer: e.isPlayer, ai: e.ai || makeAI(difficulty), id: i });
    car.accent = e.accent;
    car.entry = e;
    car.num = e.num || 0; car.team = e.team || null; car.code = e.code || '';
    // compensazione: l'IA con auto lente non resta staccata (le monoposto sono già alla pari)
    car.ai.comp = e.spec.f1 ? 1 : Math.pow(600 / e.spec.maxSpeed, 0.55);
    // le doti in curva della monoposto valgono anche per l'IA: sterzo in velocità, agilità e aderenza
    if (e.spec.f1) car.ai.corner *= (1 + (0.3 - e.spec.hs) * 0.4) * (1 + (e.spec.grip - 14) * 0.02) * Math.pow(e.spec.turn / 3.4, 0.3);
    const row = Math.floor(i / 2), col = i % 2;
    const seg = (N - 4 - row * 6 - col * 2) % N;
    const lat = (col ? 1 : -1) * track.halfW * 0.42 * (entrants.length === 1 ? 0 : 1);
    placeCar(car, track, seg, lat);
    car.trav = seg - N;
    car.slot = { seg, lat };
    return car;
  });
  const player = cars.find((c) => c.isPlayer) || null;
  return {
    track, laps, mode, cars, player, difficulty, assist,
    phase: mode === 'attract' ? 'race' : 'countdown',
    countdown: mode === 'attract' ? 0 : 0.9, lights: 0, hold: 0.4 + Math.random() * 1.4,
    time: 0, tick: 0, finishCount: 0, endTimer: 0,
    events: [],
    ghost, // { car, color, time, frames: [x,y,a,...] }
    ghostCar: { x: 0, y: 0, a: 0, visible: false },
    rec: [], lapStartTick: 0,
  };
}

function lapCompleted(race, car) {
  const lapTime = race.time - car.lapStart;
  car.lapTimes.push(lapTime);
  car.lapStart = race.time;
  const isBest = car.bestLap == null || lapTime < car.bestLap;
  if (isBest) car.bestLap = lapTime;
  car.lapsDone++;
  const ev = { type: 'lap', car, lapTime, isBest, lap: car.lapsDone };
  if (car.isPlayer) {
    ev.frames = race.rec;
    race.rec = [];
    race.lapStartTick = race.tick;
  }
  if (car.lapsDone >= race.laps) {
    car.finished = true;
    car.finishTime = race.time;
    car.place = ++race.finishCount;
    ev.finished = true;
  }
  race.events.push(ev);
}

export function resetCar(race, car) {
  if (race.phase !== 'race' || car.resetCool > 0) return false;
  const tr = race.track;
  const trav = car.trav;
  placeCar(car, tr, car.seg, 0);
  car.trav = trav;
  car.resetCool = 1.2;
  race.events.push({ type: 'reset', car });
  return true;
}

// Frenata assistita: se si arriva troppo veloci a una curva stretta, l'auto toglie gas e frena da sola
// (stesso profilo di velocità dell'IA, con un piccolo margine). Basta tenere il gas e sterzare.
const ASSIST = 1.04;
function assisted(car, tr, inp) {
  car.assist = false;
  if (!car.onRoad || inp.brake > 0 || inp.handbrake) return inp;
  const fx = Math.cos(car.a), fy = Math.sin(car.a), vf = car.vx * fx + car.vy * fy, p = tr.s[car.seg];
  if (vf < 80 || fx * p.tx + fy * p.ty < 0.5) return inp; // lento, contromano o di traverso: nessun aiuto
  const N = tr.N, m = 2 + Math.round((vf * 0.12) / tr.spacing);
  let vt = Infinity;
  for (let j = 0; j <= m; j++) vt = Math.min(vt, tr.s[(car.seg + j) % N].vmax * ASSIST);
  if (vf > vt + 10) { car.assist = true; return { steer: inp.steer, throttle: 0, brake: clamp((vf - vt) / 110, 0, 1), handbrake: false }; }
  if (vf > vt - 8 && inp.throttle > 0.5) return { steer: inp.steer, throttle: 0.5, brake: 0, handbrake: false };
  return inp;
}

export function stepRace(race, playerInput) {
  const dt = DT, tr = race.track;
  race.tick++;
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) {
      if (race.lights < LIGHTS) {
        race.lights++;
        race.countdown = race.lights < LIGHTS ? 1 : race.hold;
        race.events.push({ type: 'light', n: race.lights });
      } else {
        // luci spente: via!
        race.lights = 0;
        race.phase = 'race';
        race.lapStartTick = race.tick;
        race.events.push({ type: 'go' });
      }
    }
  }
  const racing = race.phase !== 'countdown';
  if (racing && race.phase !== 'done') race.time += dt;

  const player = race.player;
  for (const car of race.cars) {
    // un leggero "elastico" sull'IA mantiene le gare combattute
    if (!car.isPlayer && player && race.mode === 'race') {
      const diff = (player.trav - car.trav) / tr.N;
      car.speedFactor = car.ai.speed * car.ai.comp * (1 + clamp(diff * 0.18, -0.07, 0.08));
    } else if (!car.isPlayer) car.speedFactor = car.ai.speed * car.ai.comp;
    else car.speedFactor = 1;

    let inp;
    if (!racing) inp = NEUTRAL;
    else if (car.isPlayer && !car.finished) inp = race.assist ? assisted(car, tr, playerInput) : playerInput;
    else inp = aiControl(car, race);
    stepCar(car, tr, inp, dt, race.events);
  }
  collideCars(race.cars, race.events, tr.bridge ? tr.level : null);

  if (racing) {
    for (const car of race.cars) {
      if (car.finished) continue;
      if (car.trav >= (car.lapsDone + 1) * tr.N) lapCompleted(race, car);
      // contromano
      if (car.isPlayer) {
        const p = tr.s[car.seg];
        const dot = Math.cos(car.a) * p.tx + Math.sin(car.a) * p.ty;
        const vf = forwardSpeed(car);
        if ((dot < -0.3 && vf > 40) || (dot > 0.3 && vf < -40)) car.wrongT += dt; else car.wrongT = 0;
      }
    }
  }

  // registrazione del fantasma (giro del giocatore)
  if (player && racing && !player.finished && race.tick % GHOST_EVERY === 0) {
    race.rec.push(Math.round(player.x * 10) / 10, Math.round(player.y * 10) / 10, Math.round(player.a * 1000) / 1000);
  }
  // riproduzione del fantasma
  const g = race.ghost, gc = race.ghostCar;
  gc.visible = false;
  if (g && racing && player && !player.finished) {
    const f = (race.tick - race.lapStartTick) / GHOST_EVERY;
    const i = Math.floor(f), n = g.frames.length / 3;
    if (i + 1 < n) {
      const t = f - i, F = g.frames;
      gc.x = F[i * 3] + (F[i * 3 + 3] - F[i * 3]) * t;
      gc.y = F[i * 3 + 1] + (F[i * 3 + 4] - F[i * 3 + 1]) * t;
      let da = F[i * 3 + 5] - F[i * 3 + 2];
      while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
      gc.a = F[i * 3 + 2] + da * t;
      gc.visible = true;
    }
  }

  // classifica
  const order = race.cars.slice().sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.trav - a.trav;
  });
  order.forEach((c, i) => (c.rank = i + 1));
  race.order = order;

  if (race.mode !== 'attract' && player && player.finished && race.phase === 'race') {
    race.phase = 'finishing';
    race.endTimer = 0;
  }
  if (race.phase === 'finishing') {
    race.endTimer += dt;
    if (race.cars.every((c) => c.finished) || race.endTimer > 7) finishRace(race);
  }
}

function finishRace(race) {
  const tr = race.track;
  for (const c of race.cars) {
    if (c.finished) continue;
    const done = Math.max(1, c.trav);
    const avg = done / race.time;
    const remaining = race.laps * tr.N - c.trav;
    c.finishTime = race.time + remaining / Math.max(avg, 1);
    c.finished = true; c.estimated = true;
  }
  const order = race.cars.slice().sort((a, b) => a.finishTime - b.finishTime);
  order.forEach((c, i) => (c.place = i + 1, c.rank = i + 1));
  race.order = order;
  race.phase = 'done';
}

export function ghostFromLap(car, lapTime, frames) {
  return { car: car.spec.id, color: car.color, time: lapTime, frames };
}
