import { TRACKS, CUPS, THEMES, getTrack } from './tracks.js';
import { TEAMS, teamSpec, getTeam, teamStats, driverCode } from './cars.js';
import { createRace, stepRace, resetCar, POINTS, ghostFromLap } from './race.js';
import { DT, forwardSpeed } from './physics.js';
import { makeAI, DIFFICULTY, aiControl } from './ai.js';
import { Renderer, drawCar, drawTrackPreview } from './render.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { load, save, bestLap, ghostFor } from './storage.js';
import { fmtTime, fmtDelta, shuffle, clamp } from './util.js';
import { initPWA } from './pwa.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const PLAYER_SLOT = 6; // in gara singola si parte settimi
const GP_LEN = { short: 'Breve', normal: 'Normale', long: 'Lunga' };
// giri per gara: la durata "normale" è quella del circuito (Spa, lunga 7 km, ne ha uno in meno)
const lapsFor = (def, len) => (len === 'short' ? 1 : len === 'long' ? def.laps * 2 : def.laps);

const settings = Object.assign(
  { sound: true, vibration: true, autoGas: true, assist: true, touch: 'auto', steer: 'halves', quality: 'high', laps: 3, ghostLaps: 5, difficulty: 1, team: null, gpLen: 'normal', races: 0 },
  load('settings', {}),
);
const saveSettings = () => save('settings', settings);

const renderer = new Renderer($('#game'));
renderer.quality = settings.quality; renderer.resize();
const input = new Input();
input.vibrate = settings.vibration;
if (isTouch) input.lastDevice = 'touch';
input.bindTouch($('#touch'));
const sound = new Sound();
sound.enabled = settings.sound;

const app = { screen: 'main', stack: [], race: null, paused: false, session: {}, gp: null, attract: null, attractT: 0, focusT: 0, cfg: null, resultsShown: false, hudCache: {} };

/* ---------------- Schermate e navigazione ---------------- */

function show(id, { push = true } = {}) {
  if (push && app.screen && app.screen !== id) app.stack.push(app.screen);
  app.screen = id;
  $$('.screen').forEach((s) => s.classList.toggle('active', s.id === 'scr-' + id));
  $$('.screen').forEach((s) => s.classList.toggle('overlay', !!app.race));
  updateTouchVisibility();
  requestAnimationFrame(() => focusFirst());
}
function hideScreens() {
  $$('.screen').forEach((s) => s.classList.remove('active'));
  app.screen = null;
  updateTouchVisibility();
}
function back() {
  const prev = app.stack.pop();
  if (prev) show(prev, { push: false });
  else if (!app.race) show('main', { push: false });
}
function handleBack() {
  if (app.screen === 'pause') return resume();
  if (app.screen === 'main' || app.screen === 'results') return;
  back();
}

function focusables() {
  const scr = $('.screen.active');
  if (!scr) return [];
  return $$('button, .card', scr).filter((e) => e.offsetParent !== null && !e.disabled);
}
function focusFirst() {
  if (input.lastDevice === 'touch') return;
  const f = focusables();
  const el = f.find((e) => e.classList.contains('selected')) || f.find((e) => e.classList.contains('primary')) || f.find((e) => e.classList.contains('card')) || f.find((e) => !e.classList.contains('back')) || f[0];
  if (el) el.focus({ preventScroll: true });
}
function moveFocus(dir) {
  const f = focusables();
  if (!f.length) return;
  const cur = document.activeElement;
  if (!f.includes(cur)) return focusFirst();
  const r = cur.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let best = null, bs = Infinity;
  for (const e of f) {
    if (e === cur) continue;
    const q = e.getBoundingClientRect(), dx = q.left + q.width / 2 - cx, dy = q.top + q.height / 2 - cy;
    let main, cross;
    if (dir === 'up') { if (dy > -6) continue; main = -dy; cross = Math.abs(dx); }
    else if (dir === 'down') { if (dy < 6) continue; main = dy; cross = Math.abs(dx); }
    else if (dir === 'left') { if (dx > -6) continue; main = -dx; cross = Math.abs(dy); }
    else { if (dx < 6) continue; main = dx; cross = Math.abs(dy); }
    const score = main + cross * 2.5;
    if (score < bs) { bs = score; best = e; }
  }
  if (best) { best.focus({ preventScroll: true }); best.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); sound.play('move'); }
}

input.onNav = (a, src, repeat) => {
  sound.unlock();
  if (app.race && !app.screen) {
    if (a === 'pause' || (a === 'back' && src === 'kb')) pauseGame();
    else if (a === 'reset' && !repeat) doReset();
    return;
  }
  if (!app.screen) return;
  if (a === 'up' || a === 'down' || a === 'left' || a === 'right') moveFocus(a);
  else if (a === 'ok') {
    if (repeat) return;
    const el = document.activeElement;
    if (el && focusables().includes(el)) el.click(); else focusFirst();
  } else if (a === 'back' || (a === 'pause' && app.screen === 'pause')) handleBack();
};

document.addEventListener('click', (e) => {
  sound.unlock();
  const b = e.target.closest('[data-act]');
  if (!b) return;
  sound.play('click');
  act(b.dataset.act);
});
document.addEventListener('pointerdown', () => sound.unlock(), { once: false, passive: true });

function act(a) {
  switch (a) {
    case 'quick': return quickRace();
    case 'single': app.session = { type: 'single' }; return openTeamSelect();
    case 'gp': app.session = { type: 'gp' }; return openCupSelect();
    case 'ghost': app.session = { type: 'ghost' }; return openTeamSelect();
    case 'options': return openOptions();
    case 'help': return show('help');
    case 'fullscreen': return toggleFullscreen();
    case 'install': return pwa.install();
    case 'back': return handleBack();
    case 'resume': return resume();
    case 'restart': return startRace(app.cfg);
    case 'quit': return quitToMenu();
  }
}

/* ---------------- Scelta scuderia ---------------- */

function drawCarPreview(cv, spec, color, accent, num) {
  const ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#2c3150'); g.addColorStop(1, '#15182a');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 2;
  for (let x = -H; x < W; x += 26) { ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x + H, 0); ctx.stroke(); }
  ctx.fillStyle = accent; ctx.globalAlpha = 0.18; ctx.fillRect(0, H - 10, W, 10); ctx.globalAlpha = 1;
  const sc = Math.min((W * 0.62) / spec.len, (H * 0.62) / spec.wid) * 0.82;
  ctx.save(); ctx.translate(W / 2, H / 2 + 4); ctx.scale(sc, sc);
  drawCar(ctx, spec, color, 0, 0, -0.32, { steer: 0.4, accent, num });
  ctx.restore();
}

function openTeamSelect() {
  const grid = $('#car-grid');
  grid.innerHTML = '';
  const t = app.session.type;
  $('#car-sub').textContent = t === 'gp' ? `Campionato · ${app.session.cup.name}` : t === 'ghost' ? 'Sfida fantasma' : 'Gara singola';
  for (const team of TEAMS) {
    const spec = teamSpec(team);
    const card = document.createElement('div');
    card.className = 'card team' + (team.id === settings.team ? ' selected' : '');
    card.tabIndex = 0; card.setAttribute('role', 'button'); card.setAttribute('aria-label', team.name);
    card.style.borderTop = `4px solid ${team.color === '#f4f4f4' ? team.accent : team.color}`;
    const cv = document.createElement('canvas'); cv.width = 420; cv.height = 200;
    drawCarPreview(cv, spec, team.color, team.accent, team.nums[0]);
    card.append(cv);
    const info = document.createElement('div');
    info.innerHTML = `<h3>${esc(team.name)}</h3><div class="team-meta"><span>${esc(team.base)}</span><span>#${team.nums[0]} Tu</span><span>#${team.nums[1]} ${esc(team.drivers[1])}</span></div><p>${esc(team.desc)}</p>`;
    card.append(info);
    const st = document.createElement('div'); st.className = 'stats';
    for (const [label, v] of teamStats(team)) st.innerHTML += `<span>${label}</span><div class="stat-bar"><i style="width:${Math.round(v * 100)}%"></i></div>`;
    card.append(st);
    card.addEventListener('click', () => pickTeam(team.id));
    grid.append(card);
  }
  show('car');
}

function pickTeam(id) {
  settings.team = id; saveSettings();
  if (app.session.type === 'gp') startGP();
  else openTrackSelect();
}

/* ---------------- Scelta pista ---------------- */

function segOption(label, options, value, onChange) {
  const wrap = document.createElement('div'); wrap.className = 'seg';
  wrap.innerHTML = `<span>${esc(label)}</span>`;
  const box = document.createElement('div'); box.className = 'opts-btns';
  for (const [text, v] of options) {
    const b = document.createElement('button');
    b.textContent = text; if (v === value) b.classList.add('on');
    b.addEventListener('click', () => {
      box.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
      b.classList.add('on'); onChange(v); saveSettings();
    });
    box.append(b);
  }
  wrap.append(box);
  return wrap;
}

function openTrackSelect() {
  const ghost = app.session.type === 'ghost';
  $('#track-title').textContent = ghost ? 'Sfida fantasma: scegli il circuito' : 'Scegli il circuito';
  const opts = $('#track-opts'); opts.innerHTML = '';
  if (ghost) {
    opts.append(segOption('Giri', [['3', 3], ['5', 5], ['10', 10]], settings.ghostLaps, (v) => (settings.ghostLaps = v)));
  } else {
    opts.append(segOption('Giri', [['1', 1], ['2', 2], ['3', 3], ['5', 5]], settings.laps, (v) => (settings.laps = v)));
    opts.append(segOption('Avversari', DIFFICULTY.map((d, i) => [d.label, i]), settings.difficulty, (v) => (settings.difficulty = v)));
  }
  const grid = $('#track-grid'); grid.innerHTML = '';
  for (const def of TRACKS) {
    const tr = getTrack(def.id), th = THEMES[def.theme];
    const card = document.createElement('div');
    card.className = 'card'; card.tabIndex = 0; card.setAttribute('role', 'button'); card.setAttribute('aria-label', def.name);
    const cv = document.createElement('canvas'); cv.width = 460; cv.height = 290;
    drawTrackPreview(cv, tr);
    card.append(cv);
    const rec = bestLap(def.id), g = ghostFor(def.id);
    const info = document.createElement('div');
    info.innerHTML = `<h3>${def.flag || ''} ${esc(def.name)}</h3>
      <div class="tags"><span class="tagp">${esc(def.kind || th.label)}</span><span class="tagp">${tr.km.toFixed(3).replace('.', ',')} km</span><span class="tagp">${tr.corners.length} curve</span>
      ${rec ? `<span class="tagp rec">Record ${fmtTime(rec.time)}</span>` : ''}${ghost && g ? '<span class="tagp ghost">👻 fantasma</span>' : ''}</div>
      <p>${esc(def.desc || '')}</p>`;
    card.append(info);
    card.addEventListener('click', () => startFromTrack(def.id));
    grid.append(card);
  }
  show('track');
}

function playerEntry(teamId) {
  const t = getTeam(teamId);
  return { spec: teamSpec(t), color: t.color, accent: t.accent, name: 'Tu', code: 'TU', num: t.nums[0], team: t.id, isPlayer: true };
}

function startFromTrack(trackId) {
  const team = settings.team || TEAMS[0].id;
  if (app.session.type === 'ghost') {
    startRace({ trackId, laps: settings.ghostLaps, mode: 'ghost', difficulty: 1, kind: 'ghost', entrants: [playerEntry(team)] });
  } else {
    startRace({ trackId, laps: settings.laps, mode: 'race', difficulty: settings.difficulty, kind: 'single', entrants: makeField(team) });
  }
}

// le 12 monoposto: due per scuderia; il giocatore prende il posto del primo pilota della sua
function entrantsFor(teamId) {
  const list = [];
  for (const t of TEAMS) {
    const spec = teamSpec(t);
    t.drivers.forEach((name, k) => {
      if (t.id === teamId && k === 0) return list.push(playerEntry(t.id));
      list.push({ spec, color: t.color, accent: t.accent, name, code: driverCode(name), num: t.nums[k], team: t.id });
    });
  }
  return list;
}

function makeField(teamId) {
  const all = entrantsFor(teamId);
  const field = shuffle(all.filter((e) => !e.isPlayer));
  const me = all.find((e) => e.isPlayer);
  if (me) field.splice(PLAYER_SLOT, 0, me);
  return field;
}

function quickRace() {
  const team = settings.team || TEAMS[Math.floor(Math.random() * TEAMS.length)].id;
  const def = TRACKS[Math.floor(Math.random() * TRACKS.length)];
  app.session = { type: 'quick' };
  startRace({ trackId: def.id, laps: lapsFor(def, 'normal'), mode: 'race', difficulty: settings.difficulty, kind: 'quick', entrants: makeField(team) });
}

/* ---------------- Gran Premio ---------------- */

function openCupSelect() {
  const opts = $('#cup-opts'); opts.innerHTML = '';
  opts.append(segOption('Avversari', DIFFICULTY.map((d, i) => [d.label, i]), settings.difficulty, (v) => (settings.difficulty = v)));
  opts.append(segOption('Durata gare', Object.entries(GP_LEN).map(([k, v]) => [v, k]), settings.gpLen, (v) => { settings.gpLen = v; openCupSelect(); }));
  const grid = $('#cup-grid'); grid.innerHTML = '';
  const trophies = load('cups', {});
  for (const cup of CUPS) {
    const card = document.createElement('div');
    card.className = 'card'; card.tabIndex = 0; card.setAttribute('role', 'button');
    card.style.borderTop = `4px solid ${cup.color}`;
    const medal = trophies[cup.id] ? ['', '🥇', '🥈', '🥉'][trophies[cup.id]] || '' : '';
    const defs = cup.tracks.map((id) => TRACKS.find((d) => d.id === id));
    const laps = defs.map((d) => lapsFor(d, settings.gpLen));
    const lapTxt = laps.every((l) => l === laps[0]) ? `${laps[0]} ${laps[0] === 1 ? 'giro' : 'giri'} a gara` : `${Math.min(...laps)}-${Math.max(...laps)} giri a gara`;
    card.innerHTML = `<h3>${esc(cup.name)} ${medal}</h3><p>${esc(cup.desc)} · ${cup.tracks.length} gare · ${lapTxt}</p>`;
    const strip = document.createElement('div');
    strip.style.cssText = `display:grid;grid-template-columns:repeat(${Math.min(3, cup.tracks.length)},1fr);gap:4px`;
    for (const id of cup.tracks) {
      const cv = document.createElement('canvas'); cv.width = 160; cv.height = 104;
      drawTrackPreview(cv, getTrack(id));
      cv.style.borderRadius = '6px'; cv.title = getTrack(id).name;
      strip.append(cv);
    }
    card.append(strip);
    const list = document.createElement('p');
    list.textContent = defs.map((d) => `${d.flag || ''} ${d.name}`).join(' · ');
    card.append(list);
    card.addEventListener('click', () => { app.session.cup = cup; openTeamSelect(); });
    grid.append(card);
  }
  show('cup');
}

function startGP() {
  const field = makeField(settings.team || TEAMS[0].id);
  app.gp = { cup: app.session.cup, idx: 0, difficulty: settings.difficulty, len: settings.gpLen, drivers: field.map((e) => ({ ...e, points: 0, places: [] })) };
  runGPRace();
}

function runGPRace() {
  const gp = app.gp, def = TRACKS.find((d) => d.id === gp.cup.tracks[gp.idx]);
  // dalla seconda gara si parte in ordine inverso di classifica
  const order = gp.idx === 0 ? gp.drivers.slice() : gp.drivers.slice().sort((a, b) => a.points - b.points);
  startRace({ trackId: def.id, laps: lapsFor(def, gp.len), mode: 'race', difficulty: gp.difficulty, kind: 'gp', entrants: order });
}

/* ---------------- Gara ---------------- */

function startRace(cfg) {
  app.cfg = cfg;
  const track = getTrack(cfg.trackId);
  const ghost = cfg.mode === 'ghost' ? ghostFor(cfg.trackId) : null;
  const race = createRace({
    track, laps: cfg.laps, mode: cfg.mode, difficulty: cfg.difficulty, ghost, assist: settings.assist,
    entrants: cfg.entrants.map((e) => ({ ...e, ref: e, ai: makeAI(e.isPlayer ? 2 : cfg.difficulty) })),
  });
  if (race.player) sound.setCar(race.player.spec.type);
  app.race = race; app.paused = false; app.stack = []; app.resultsShown = false; app.hudCache = {};
  app.prevRecord = bestLap(track.id)?.time ?? null;
  app.prevGhost = ghost ? ghost.time : null;
  app.acc = 0;
  hideScreens();
  renderer.setTrack(track); renderer.snap(race.player);
  document.body.classList.add('racing');
  $('#hud').hidden = false;
  $('#hud-of').textContent = '/' + race.cars.length;
  $('.pos').style.display = cfg.mode === 'ghost' ? 'none' : '';
  $('#hud-standings').style.display = cfg.mode === 'ghost' ? 'none' : '';
  $('#hud-msg').className = 'msg'; $('#hud-count').textContent = '';
  setLights(0, cfg.mode !== 'attract');
  updateTouchVisibility();
  settings.races++; saveSettings();
  if (settings.races <= 3) {
    const hint = input.lastDevice === 'touch' ? (settings.steer === 'drag' ? 'Tieni il dito giù e trascina per sterzare (meglio in basso)' : 'Tocca a sinistra o a destra per sterzare') : input.lastDevice === 'pad' ? 'RT accelera · levetta sterza' : '↑ accelera · ← → sterza · Spazio derapa';
    showMsg(cfg.mode === 'ghost' ? 'SFIDA FANTASMA' : track.name, hint, 4.5, '', 'low');
  } else showMsg(`${track.def.flag || ''} ${track.name}`, cfg.mode === 'ghost' ? (ghost ? `Fantasma: ${fmtTime(ghost.time)}` : 'Imposta il primo tempo!') : `${cfg.laps} ${cfg.laps === 1 ? 'giro' : 'giri'} · ${(track.km * cfg.laps).toFixed(1).replace('.', ',')} km`, 4, '', 'low');
}

function pauseGame() {
  const r = app.race;
  if (!r || app.screen || r.phase === 'done') return;
  app.paused = true;
  $('#pause-sub').textContent = `${r.track.name} · ${app.cfg.kind === 'gp' ? app.gp.cup.name + ' ' + (app.gp.idx + 1) + '/' + app.gp.cup.tracks.length : app.cfg.mode === 'ghost' ? 'Sfida fantasma' : 'Gara singola'}`;
  show('pause', { push: false });
}
function resume() {
  app.paused = false; app.stack = []; app.acc = 0;
  hideScreens();
}
function quitToMenu() {
  app.race = null; app.gp = null; app.paused = false; app.stack = [];
  document.body.classList.remove('racing');
  $('#hud').hidden = true;
  startAttract();
  show('main', { push: false });
}
function doReset() {
  const r = app.race;
  if (r && r.player && !r.player.finished && resetCar(r, r.player)) sound.play('reset');
}

// in secondo piano (altra scheda, browser ridotto a icona, schermo spento): gara in pausa e audio sospeso
document.addEventListener('visibilitychange', () => { if (document.hidden) { pauseGame(); sound.pause(); } else sound.resume(); });
window.addEventListener('pagehide', () => sound.pause());
window.addEventListener('pageshow', () => { if (!document.hidden) sound.resume(); });
$('#btn-pause').addEventListener('click', (e) => { e.stopPropagation(); pauseGame(); });
$('#btn-reset').addEventListener('click', (e) => { e.stopPropagation(); doReset(); });

/* ---------------- HUD e messaggi ---------------- */

let msgTimer = 0, countTimer = 0, lightsTimer = 0;
function showMsg(text, sub = '', dur = 1.6, cls = '', pos = '') {
  const m = $('#hud-msg');
  m.innerHTML = esc(text) + (sub ? `<small class="${cls}">${esc(sub)}</small>` : '');
  m.className = 'msg' + (pos ? ' ' + pos : ''); void m.offsetWidth; m.classList.add('show');
  msgTimer = dur;
}
// semaforo di partenza nell'HUD: n luci accese su cinque
function setLights(n, visible = true) {
  const L = $('#hud-lights');
  L.classList.toggle('show', visible);
  [...L.children].forEach((el, i) => el.classList.toggle('on', i < n));
}
function showCount(t) {
  const c = $('#hud-count');
  c.textContent = t; c.classList.toggle('go', t === 'VIA!');
  countTimer = t === 'VIA!' ? 0.9 : 1.2;
}
function setText(id, v) {
  if (app.hudCache[id] === v) return;
  app.hudCache[id] = v;
  document.getElementById(id).textContent = v;
}
let miniFrame = 0;
function updateHUD(race, dt) {
  const p = race.player;
  if (msgTimer > 0) { msgTimer -= dt; if (msgTimer <= 0) $('#hud-msg').classList.remove('show'); }
  if (countTimer > 0) { countTimer -= dt; if (countTimer <= 0) $('#hud-count').textContent = ''; }
  if (lightsTimer > 0) { lightsTimer -= dt; if (lightsTimer <= 0) setLights(0, false); }
  if (!p) return;
  setText('hud-pos', String(p.rank));
  setText('hud-lap', `${Math.min(p.lapsDone + 1, race.laps)}/${race.laps}`);
  const ghostMode = race.mode === 'ghost';
  const lapT = race.phase === 'countdown' ? 0 : race.time - p.lapStart;
  setText('hud-time', fmtTime(ghostMode ? (p.finished ? p.bestLap : lapT) : race.time));
  let best = '';
  if (ghostMode) best = race.ghost ? `Fantasma ${fmtTime(race.ghost.time)}` : 'Nessun fantasma: crealo!';
  else best = p.bestLap ? `Giro migliore ${fmtTime(p.bestLap)}` : app.prevRecord ? `Record ${fmtTime(app.prevRecord)}` : '';
  setText('hud-best', best);
  setText('hud-speed', String(Math.round(Math.hypot(p.vx, p.vy) * race.track.kmh)));
  if (!ghostMode && race.order) {
    const key = race.order.map((c) => c.id).join(',');
    if (app.hudCache.st !== key) {
      app.hudCache.st = key;
      $('#hud-standings').innerHTML = race.order.map((c, i) => `<div class="${c.isPlayer ? 'me' : ''}"><b>${i + 1}</b><i style="background:${c.color === '#f4f4f4' ? c.accent : c.color}"></i>${esc(c.code || c.name)}</div>`).join('');
    }
  }
  setText('hud-corner', nextCorner(race.track, p));
  if (p.wrongT > 1 && msgTimer <= 0) showMsg('CONTROMANO!', 'Gira l\'auto', 0.6);
  if (input.steerMode === 'drag' && input.touchMode) updateDragUI();
  if (++miniFrame % 2 === 0) renderer.drawMinimap($('#minimap').getContext('2d'), race);
}

// nome della curva in arrivo (o di quella in cui si è), con anticipo che cresce con la velocità
function nextCorner(tr, p) {
  if (!tr.corners || !tr.corners.length || p.seg < 0) return '';
  const N = tr.N, ahead = 30 + Math.hypot(p.vx, p.vy) * 0.08;
  let best = null, bd = Infinity;
  for (const c of tr.corners) {
    let d = (c.i - p.seg + N) % N;
    if (d > N - 6) d -= N;
    if (d <= ahead && d < bd) { bd = d; best = c; }
  }
  return best ? '▸ ' + best.name : '';
}

const dragUI = $('#drag-ui');
function updateDragUI() {
  const D = input.drag;
  dragUI.classList.toggle('on', D.active);
  if (!D.active) return;
  dragUI.style.transform = `translate(${D.ax}px, ${D.ay}px)`;
  dragUI.style.setProperty('--r', D.R + 'px');
  const kx = D.x - D.ax, ky = Math.max(-D.R * 0.6, Math.min(D.R * 1.6, D.y - D.ay));
  dragUI.querySelector('.knob').style.transform = `translate(${kx}px, ${ky}px)`;
  dragUI.classList.toggle('brake', D.brake);
  dragUI.classList.toggle('drift', D.drift);
  const lbl = D.brake ? 'FRENO' : D.drift ? 'DRIFT' : 'GAS';
  setText('drag-lbl', lbl);
}

function vibrate(ms) { if (settings.vibration && navigator.vibrate && input.lastDevice === 'touch') navigator.vibrate(ms); }

function handleEvents(race, audible) {
  const p = race.player;
  for (const e of race.events) {
    switch (e.type) {
      case 'light': if (audible) { sound.play('beep'); setLights(e.n); } break;
      case 'go': if (audible) { sound.play('go'); setLights(0); lightsTimer = 0.7; showCount('VIA!'); } break;
      case 'wall':
        if (renderer.inView(e.x, e.y, 50)) renderer.sparks(e.x, e.y, e.power);
        if (audible && e.car === p) { sound.play('wall', e.power); renderer.addShake(e.power / 70); vibrate(Math.min(60, e.power / 6)); input.rumble(Math.min(1, e.power / 400), 120); }
        break;
      case 'car':
        if (renderer.inView(e.x, e.y, 50)) renderer.sparks(e.x, e.y, e.power * 0.6);
        if (audible && (e.a === p || e.b === p)) { sound.play('car', e.power); renderer.addShake(e.power / 90); vibrate(30); input.rumble(Math.min(1, e.power / 300), 100); }
        break;
      case 'boost': if (audible && e.car === p) { sound.play('boost'); vibrate(20); } break;
      case 'oil': if (audible && e.car === p) { sound.play('oil'); showMsg('OLIO!', '', 0.8); } break;
      case 'mud': renderer.puff(e.car.x, e.car.y, '#6b4a2a', 8); if (audible && e.car === p) sound.play('mud'); break;
      case 'reset': renderer.puff(e.car.x, e.car.y, '#ffffff', 14); break;
      case 'lap': if (audible && e.car === p) onPlayerLap(race, e); break;
    }
  }
  race.events.length = 0;
}

function onPlayerLap(race, e) {
  const tr = race.track, p = race.player;
  const rec = bestLap(tr.id);
  const isRecord = !rec || e.lapTime < rec.time;
  if (isRecord) save('best.' + tr.id, { time: e.lapTime, car: p.spec.id });
  const g = ghostFor(tr.id);
  if (e.frames && e.frames.length > 60 && (!g || e.lapTime < g.time)) {
    const ng = ghostFromLap(p, e.lapTime, e.frames);
    save('ghost.' + tr.id, ng);
    if (race.mode === 'ghost') race.ghost = ng;
  }
  const ref = race.mode === 'ghost' ? app.prevGhost : null;
  const delta = ref != null ? ` (${fmtDelta(e.lapTime - ref)})` : '';
  const sub = `${fmtTime(e.lapTime)}${delta}`;
  const cls = ref != null ? (e.lapTime < ref ? 'good' : 'bad') : '';
  if (race.mode === 'ghost' && ref != null && e.lapTime < ref) app.prevGhost = e.lapTime;

  if (e.finished) {
    sound.play('finish');
    if (race.mode === 'ghost') showMsg('FINE!', `Giro migliore ${fmtTime(p.bestLap)}`, 3);
    else showMsg(p.place === 1 ? 'VITTORIA!' : `${p.place}° POSTO`, 'Traguardo!', 3);
  } else if (isRecord && rec) { sound.play('best'); showMsg('RECORD DEL CIRCUITO!', sub, 2.2, 'good'); }
  else if (p.lapsDone === race.laps - 1) { sound.play('lap'); showMsg('ULTIMO GIRO!', sub, 2, cls); }
  else { sound.play(e.isBest && p.lapsDone > 1 ? 'best' : 'lap'); showMsg(`GIRO ${p.lapsDone + 1}/${race.laps}`, sub, 1.8, cls); }
}

/* ---------------- Risultati ---------------- */

function onRaceDone() {
  const race = app.race;
  if (app.cfg.kind === 'gp') {
    race.order.forEach((c, i) => { const d = c.entry.ref || c.entry; d.points += POINTS[i] || 0; d.places.push(i + 1); });
  }
  setTimeout(showResults, 600);
}

function showResults() {
  const race = app.race;
  if (!race) return;
  const p = race.player, cfg = app.cfg, tr = race.track;
  $('#hud').hidden = true;
  $('.podium')?.remove();
  const T = $('#res-table'), A = $('#res-actions');
  A.innerHTML = '';
  const btn = (label, fn, primary) => {
    const b = document.createElement('button'); b.className = 'btn small' + (primary ? ' primary' : '');
    b.innerHTML = `<span>${label}</span>`; b.addEventListener('click', fn); A.append(b); return b;
  };
  if (cfg.mode === 'ghost') {
    const improved = app.prevRecord == null || p.bestLap < app.prevRecord;
    $('#res-title').textContent = improved ? '🏁 Nuovo record!' : 'Sfida fantasma';
    $('#res-sub').textContent = `${tr.name} · giro migliore ${fmtTime(p.bestLap)}` + (app.prevRecord != null ? ` · record precedente ${fmtTime(app.prevRecord)}` : '');
    T.innerHTML = '<tr><th>Giro</th><th>Tempo</th><th>Rispetto al record precedente</th></tr>' + p.lapTimes.map((t, i) => {
      const d = app.prevRecord != null ? t - app.prevRecord : null;
      return `<tr class="${t === p.bestLap ? 'me' : ''}"><td class="pos">${i + 1}</td><td class="num">${fmtTime(t)}</td><td class="num ${d == null ? '' : d < 0 ? 'good' : 'bad'}">${d == null ? '—' : fmtDelta(d)}</td></tr>`;
    }).join('');
    btn('↻ Riprova', () => startRace(cfg), true);
    btn('Altro circuito', () => { app.session = { type: 'ghost' }; leaveRace(); openTrackSelect(); });
    btn('Menu', quitToMenu);
  } else {
    const gp = cfg.kind === 'gp';
    $('#res-title').textContent = p.place === 1 ? '🏆 Vittoria!' : `${p.place}° posto`;
    $('#res-sub').textContent = `${tr.name} · ${race.laps} ${race.laps === 1 ? 'giro' : 'giri'}` + (gp ? ` · ${app.gp.cup.name}, gara ${app.gp.idx + 1} di ${app.gp.cup.tracks.length}` : '');
    const lead = race.order[0].finishTime;
    const fl = Math.min(...race.order.map((c) => c.bestLap ?? Infinity));
    T.innerHTML = `<tr><th></th><th>Pilota</th><th>Scuderia</th><th>Tempo</th><th>Giro migliore</th>${gp ? '<th>Punti</th>' : ''}</tr>` + race.order.map((c, i) => `
      <tr class="${c.isPlayer ? 'me' : ''}"><td class="pos">${i + 1}</td><td><span class="dot" style="background:${c.color}"></span><span class="num-tag">${c.num || ''}</span>${esc(c.name)}</td><td>${esc(c.spec.name)}</td>
      <td class="num">${i === 0 ? fmtTime(c.finishTime) : '+' + (c.finishTime - lead).toFixed(2) + (c.estimated ? '*' : '')}</td><td class="num${c.bestLap === fl ? ' fl' : ''}">${fmtTime(c.bestLap)}</td>${gp ? `<td class="pts">${POINTS[i] ? '+' + POINTS[i] : ''}</td>` : ''}</tr>`).join('');
    if (gp) {
      btn('Classifica ▶', showStandings, true);
    } else {
      if (cfg.kind === 'quick') btn('▶ Nuova gara', () => { leaveRace(); quickRace(); }, true);
      btn('↻ Rigioca', () => startRace(cfg), cfg.kind !== 'quick');
      btn('Altro circuito', () => { app.session = { type: 'single' }; leaveRace(); openTrackSelect(); });
      btn('Menu', quitToMenu);
    }
  }
  show('results', { push: false });
}

function showStandings() {
  const gp = app.gp, last = gp.idx >= gp.cup.tracks.length - 1;
  const st = gp.drivers.slice().sort((a, b) => b.points - a.points || a.places[a.places.length - 1] - b.places[b.places.length - 1]);
  const me = st.findIndex((d) => d.isPlayer) + 1;
  const T = $('#res-table'), A = $('#res-actions');
  $('#res-title').textContent = last ? (me === 1 ? '🏆 Campione del mondo!' : `Campionato concluso: ${me}°`) : 'Classifica piloti';
  $('#res-sub').textContent = `${gp.cup.name} · dopo ${gp.idx + 1} ${gp.idx ? 'gare' : 'gara'} su ${gp.cup.tracks.length}`;
  let html = '';
  if (last) {
    const pod = [st[1], st[0], st[2]];
    html = `<div class="podium">${pod.map((d, i) => d ? `<div class="p${[2, 1, 3][i]}"><b>${[2, 1, 3][i]}</b><span>${esc(d.name)}</span><br><span>${d.points} pt</span></div>` : '').join('')}</div>`;
    const trophies = load('cups', {});
    if (me <= 3 && (!trophies[gp.cup.id] || me < trophies[gp.cup.id])) { trophies[gp.cup.id] = me; save('cups', trophies); }
    if (me === 1) sound.play('finish');
  }
  const teams = TEAMS.map((t) => ({ t, points: gp.drivers.filter((d) => d.team === t.id).reduce((a, d) => a + d.points, 0) })).sort((a, b) => b.points - a.points);
  const myTeam = gp.drivers.find((d) => d.isPlayer)?.team;
  T.innerHTML = `<tr><th></th><th>Pilota</th><th>Scuderia</th><th>Piazzamenti</th><th>Punti</th></tr>` + st.map((d, i) => `
    <tr class="${d.isPlayer ? 'me' : ''}"><td class="pos">${i + 1}</td><td><span class="dot" style="background:${d.color}"></span><span class="num-tag">${d.num || ''}</span>${esc(d.name)}</td><td>${esc(d.spec.name)}</td>
    <td class="num">${d.places.join(' · ')}</td><td class="pts">${d.points}</td></tr>`).join('')
    + `<tr class="sep"><th></th><th colspan="3">Classifica costruttori</th><th>Punti</th></tr>` + teams.map((x, i) => `
    <tr class="${x.t.id === myTeam ? 'me' : ''}"><td class="pos">${i + 1}</td><td colspan="3"><span class="dot" style="background:${x.t.color}"></span>${esc(x.t.name)}</td><td class="pts">${x.points}</td></tr>`).join('');
  $('.podium')?.remove();
  if (html) T.closest('.table-wrap').insertAdjacentHTML('beforebegin', html);
  A.innerHTML = '';
  const btn = (label, fn, primary) => {
    const b = document.createElement('button'); b.className = 'btn small' + (primary ? ' primary' : '');
    b.innerHTML = `<span>${label}</span>`; b.addEventListener('click', () => { $('.podium')?.remove(); fn(); }); A.append(b);
  };
  if (!last) {
    btn(`▶ Gara ${gp.idx + 2}: ${getTrack(gp.cup.tracks[gp.idx + 1]).name}`, () => { gp.idx++; runGPRace(); }, true);
    btn('Ritirati', quitToMenu);
  } else {
    btn('Menu', quitToMenu, true);
    btn('↻ Nuovo campionato', () => { const cup = gp.cup; app.session = { type: 'gp', cup }; startGP(); });
  }
  show('results', { push: false });
}

function leaveRace() {
  app.race = null; app.paused = false;
  document.body.classList.remove('racing');
  $('#hud').hidden = true;
  startAttract();
  app.stack = ['main'];
}

/* ---------------- Opzioni ---------------- */

function openOptions() {
  const L = $('#opt-list'); L.innerHTML = '';
  const yn = [['Sì', true], ['No', false]];
  L.append(segOption('Audio', yn, settings.sound, (v) => { settings.sound = v; sound.setEnabled(v); }));
  L.append(segOption('Vibrazione', yn, settings.vibration, (v) => { settings.vibration = v; input.vibrate = v; }));
  L.append(segOption('Comandi touch', [['Auto', 'auto'], ['Sempre', 'on'], ['Mai', 'off']], settings.touch, (v) => { settings.touch = v; updateTouchVisibility(); }));
  const steerNote = document.createElement('p');
  steerNote.className = 'sub'; steerNote.style.cssText = 'margin:-4px 0 0;font-size:13px';
  const noteFor = (v) => (v === 'drag'
    ? 'Appoggia un dito per accelerare, trascinalo a destra/sinistra per sterzare e in giù per frenare. Un secondo dito fa derapare.'
    : 'Tieni premuta la metà sinistra o destra dello schermo per sterzare.');
  steerNote.textContent = noteFor(settings.steer);
  L.append(segOption('Sterzo touch', [['Metà schermo', 'halves'], ['Trascina', 'drag']], settings.steer, (v) => { settings.steer = v; steerNote.textContent = noteFor(v); updateTouchVisibility(); }));
  L.append(steerNote);
  L.append(segOption('Gas automatico (touch)', yn, settings.autoGas, (v) => { settings.autoGas = v; updateTouchVisibility(); }));
  L.append(segOption('Frenata assistita', yn, settings.assist, (v) => { settings.assist = v; if (app.race) app.race.assist = v; }));
  const assistNote = document.createElement('p');
  assistNote.className = 'sub'; assistNote.style.cssText = 'margin:-4px 0 0;font-size:13px';
  assistNote.textContent = 'La monoposto rallenta da sola prima dei tornanti: basta tenere il gas e sterzare. Senza, freni tu e puoi fare tempi migliori.';
  L.append(assistNote);
  L.append(segOption('Grafica', [['Alta', 'high'], ['Leggera', 'low']], settings.quality, (v) => { settings.quality = v; renderer.quality = v; renderer.resize(); }));
  const reset = document.createElement('button');
  reset.className = 'btn small'; reset.innerHTML = '<span>Cancella record e fantasmi</span>';
  reset.addEventListener('click', () => {
    if (!confirm('Cancellare tutti i record, i fantasmi e i trofei?')) return;
    for (const t of TRACKS) { try { localStorage.removeItem('turborush.best.' + t.id); localStorage.removeItem('turborush.ghost.' + t.id); } catch (e) { /* ignora */ } }
    save('cups', {});
    reset.innerHTML = '<span>Fatto ✓</span>';
  });
  L.append(reset);
  show('options');
}

function updateTouchVisibility() {
  const on = settings.touch === 'on' || (settings.touch === 'auto' && (isTouch || input.lastDevice === 'touch'));
  document.body.classList.toggle('touch', on);
  document.body.classList.toggle('autogas', on && settings.autoGas);
  input.touchMode = on; input.autoGas = settings.autoGas;
  input.steerMode = settings.steer;
  document.body.classList.toggle('drag', on && settings.steer === 'drag');
  if (input.resetDrag && (!app.race || app.screen)) input.resetDrag();
  $('#touch').hidden = !(on && app.race && !app.screen);
}

function toggleFullscreen() {
  const d = document, el = d.documentElement;
  if (!d.fullscreenElement && !d.webkitFullscreenElement) {
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) return;
    Promise.resolve(req.call(el)).then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* ignora */ } }).catch(() => {});
  } else (d.exitFullscreen || d.webkitExitFullscreen).call(d);
}
// nascosto dove non serve: browser senza schermo intero (iPhone) o app installata già a tutto schermo
if ((!document.documentElement.requestFullscreen && !document.documentElement.webkitRequestFullscreen) || matchMedia('(display-mode: fullscreen)').matches) $('#btn-fs').style.display = 'none';

/* ---------------- Demo di sfondo nei menu ---------------- */

function startAttract() {
  const def = TRACKS[Math.floor(Math.random() * TRACKS.length)];
  const entrants = shuffle(entrantsFor(null)).slice(0, 10).map((e) => ({ ...e, ai: makeAI(2) }));
  app.attract = createRace({ track: getTrack(def.id), laps: 999, mode: 'attract', entrants, difficulty: 2 });
  renderer.setTrack(app.attract.track);
  app.attractFocus = 0; app.attractT = 0; app.focusT = 0;
  renderer.snap(app.attract.cars[0]);
}

/* ---------------- Ciclo principale ---------------- */

let last = performance.now();
app.acc = 0;

// Interpolazione: la fisica avanza a passi fissi di 1/120 s, lo schermo va a 60, 75, 120, 144, 165 Hz…
// Disegnando solo l'ultimo passo, certi fotogrammi farebbero avanzare le auto di due passi e altri di nessuno
// (movimento a scatti). Si disegna invece lo stato intermedio tra gli ultimi due passi.
function keepPrev(race) {
  for (const c of race.cars) { c.px = c.x; c.py = c.y; c.pa = c.a; }
  const g = race.ghostCar; g.px = g.x; g.py = g.y; g.pa = g.a;
}
function lerpOne(o, t, sv, k) {
  sv[k] = o.x; sv[k + 1] = o.y; sv[k + 2] = o.a;
  if (o.px === undefined) return;
  const dx = o.x - o.px, dy = o.y - o.py;
  if (dx * dx + dy * dy > 40000) return; // riposizionamento o salto: niente interpolazione
  let da = o.a - o.pa;
  while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
  o.x = o.px + dx * t; o.y = o.py + dy * t; o.a = o.pa + da * t;
}
function drawInterpolated(race, draw) {
  const t = clamp(app.acc / DT, 0, 1), sv = race._sv || (race._sv = []), cars = race.cars;
  for (let i = 0; i < cars.length; i++) lerpOne(cars[i], t, sv, i * 3);
  lerpOne(race.ghostCar, t, sv, cars.length * 3);
  try { draw(); } finally {
    for (let i = 0; i <= cars.length; i++) { const o = i < cars.length ? cars[i] : race.ghostCar; o.x = sv[i * 3]; o.y = sv[i * 3 + 1]; o.a = sv[i * 3 + 2]; }
  }
}

// contatore FPS per la diagnosi (aggiungi ?fps all'indirizzo): fotogrammi al secondo, fotogramma più lento,
// frequenza dei passi di fisica e risoluzione a cui si disegna
const fpsBox = new URLSearchParams(location.search).has('fps') ? document.body.appendChild(Object.assign(document.createElement('div'), { className: 'fps' })) : null;
const fpsStat = { n: 0, t: 0, worst: 0 };
function fpsUpdate(ms) {
  fpsStat.n++; fpsStat.t += ms; fpsStat.worst = Math.max(fpsStat.worst, ms);
  if (fpsStat.t < 500) return;
  const c = renderer.c;
  fpsBox.textContent = `${Math.round((fpsStat.n * 1000) / fpsStat.t)} fps · max ${fpsStat.worst.toFixed(1)} ms · ${c.width}×${c.height} (${renderer.dpr.toFixed(2)}x)`;
  fpsStat.n = 0; fpsStat.t = 0; fpsStat.worst = 0;
}

function frame(now) {
  requestAnimationFrame(frame);
  if (fpsBox) fpsUpdate(now - last);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  input.update(dt);
  const race = app.race;
  if (race) {
    if (!app.paused) {
      app.acc += dt;
      let n = 0;
      while (app.acc >= DT && n < 12) { keepPrev(race); stepRace(race, window.__turbo.autopilot && race.player ? aiControl(race.player, race) : input.state); app.acc -= DT; n++; }
      if (n >= 12) app.acc = 0;
      handleEvents(race, true);
      if (race.phase === 'done' && !app.resultsShown) { app.resultsShown = true; onRaceDone(); }
    }
    drawInterpolated(race, () => {
      renderer.render(race, app.paused ? 0 : dt, race.player);
      if (!app.screen) updateHUD(race, dt);
    });
    const p = race.player;
    if (p && !app.paused && race.phase !== 'done') {
      const vf = Math.abs(forwardSpeed(p)), r = clamp(vf / p.spec.maxSpeed, 0, 1.3);
      let rpm;
      if (race.phase === 'countdown') rpm = input.state.throttle ? 0.75 : 0.12;
      else { const g = r * 4.2, gear = Math.floor(g); rpm = gear === 0 ? 0.12 + g * 0.8 : 0.35 + 0.6 * (g - gear); }
      const skid = p.onRoad && p.slip > 95 ? (p.slip - 95) / 350 : 0;
      sound.engine(true, rpm, input.state.throttle, skid);
    } else sound.engine(false, 0, 0, 0);
  } else {
    const at = app.attract;
    if (at) {
      app.acc += dt;
      let n = 0;
      while (app.acc >= DT && n < 12) { keepPrev(at); stepRace(at, null); app.acc -= DT; n++; }
      if (n >= 12) app.acc = 0;
      handleEvents(at, false);
      app.focusT += dt; app.attractT += dt;
      if (app.focusT > 9) { app.focusT = 0; app.attractFocus = (app.attractFocus + 1 + Math.floor(Math.random() * 4)) % at.cars.length; }
      if (app.attractT > 50) startAttract();
      drawInterpolated(at, () => renderer.render(at, dt, at.cars[app.attractFocus]));
    }
    sound.engine(false, 0, 0, 0);
  }
}

window.addEventListener('resize', () => renderer.resize());
window.addEventListener('orientationchange', () => [100, 300, 700].forEach((ms) => setTimeout(() => renderer.resize(), ms)));
if (window.visualViewport) window.visualViewport.addEventListener('resize', () => renderer.resize());

startAttract();
show('main', { push: false });
requestAnimationFrame(frame);

// app installabile: pulsante "Installa", scorciatoie dall'icona, offline e aggiornamenti
const pwa = initPWA({ show, act, inRace: () => !!app.race });

// esposto per i test automatici
window.__turbo = { app, settings, input, renderer, sound, startRace, quickRace, makeField, pwa, autopilot: false };
