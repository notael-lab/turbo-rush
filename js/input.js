import { clamp } from './util.js';

const NAV_KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  Enter: 'ok', Space: 'ok', NumpadEnter: 'ok',
  Escape: 'back', Backspace: 'back', KeyP: 'pause', KeyR: 'reset',
};

export class Input {
  constructor() {
    this.keys = new Set();
    this.touchKeys = new Set();
    this.onNav = null; // (azione, sorgente) => void
    this.kbSteer = 0;
    this.autoGas = true;
    this.touchMode = false;
    this.padPrev = {};
    this.padRepeat = { dir: null, t: 0 };
    this.lastDevice = 'kb';
    this.steerMode = 'halves'; // 'halves' | 'drag'
    this.drag = { active: false, ax: 0, ay: 0, x: 0, y: 0, steer: 0, brake: false, drift: false, R: 60 };
    this.state = { steer: 0, throttle: 0, brake: 0, handbrake: false };
    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      this.lastDevice = 'kb';
      const a = NAV_KEYS[e.code];
      if (a && this.onNav) this.onNav(a, 'kb', e.repeat);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') this.lastDevice = 'touch'; }, true);
    window.addEventListener('blur', () => { this.keys.clear(); this.touchKeys.clear(); });
  }

  bindTouch(root) {
    const ptr = new Map();
    const upd = () => {
      this.touchKeys = new Set(ptr.values());
      root.querySelectorAll('[data-k]').forEach((b) => b.classList.toggle('on', this.touchKeys.has(b.dataset.k)));
    };
    // i pulsanti hanno la precedenza; altrove conta la metà dello schermo toccata
    const hit = (e) => {
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const b = el && el.closest && el.closest('[data-k]');
      if (b && root.contains(b)) return b.dataset.k;
      if (el && root.contains(el)) return e.clientX < window.innerWidth / 2 ? 'left' : 'right';
      return null;
    };
    /* --- modalità "trascina": un dito accelera e sterza, un secondo dito derapa --- */
    const D = this.drag;
    let driveId = null;
    const drifters = new Map(); // pointerId -> {x, y}
    const dragDown = (e) => {
      e.preventDefault(); this.lastDevice = 'touch';
      if (driveId === null) {
        driveId = e.pointerId;
        D.R = Math.max(46, Math.min(80, Math.min(window.innerWidth, window.innerHeight) * 0.12));
        Object.assign(D, { active: true, ax: e.clientX, ay: e.clientY, x: e.clientX, y: e.clientY, steer: 0, brake: false });
      } else drifters.set(e.pointerId, { x: e.clientX, y: e.clientY });
      D.drift = drifters.size > 0;
    };
    const dragMove = (e) => {
      if (e.pointerId !== driveId) { if (drifters.has(e.pointerId)) drifters.set(e.pointerId, { x: e.clientX, y: e.clientY }); return; }
      const R = D.R;
      D.x = e.clientX; D.y = e.clientY;
      // oltre la sterzata piena il centro segue il dito: basta tornare indietro di poco per raddrizzare
      let dx = D.x - D.ax;
      if (Math.abs(dx) > R) { D.ax = D.x - Math.sign(dx) * R; dx = Math.sign(dx) * R; }
      let dy = D.y - D.ay;
      if (dy > R * 1.6) { D.ay = D.y - R * 1.6; dy = R * 1.6; }
      if (dy < -R * 0.6) { D.ay = D.y + R * 0.6; dy = -R * 0.6; }
      const n = dx / R, dead = 0.06;
      D.steer = Math.abs(n) < dead ? 0 : Math.sign(n) * Math.pow((Math.abs(n) - dead) / (1 - dead), 1.15);
      D.brake = D.brake ? dy > R * 0.6 : dy > R * 0.85;
    };
    const dragUp = (e) => {
      if (e.pointerId === driveId) {
        driveId = null;
        // se resta un altro dito sullo schermo diventa lui il "volante"
        const next = drifters.entries().next().value;
        if (next) {
          const [id, p] = next; drifters.delete(id); driveId = id;
          Object.assign(D, { ax: p.x, ay: p.y, x: p.x, y: p.y, steer: 0, brake: false });
        } else Object.assign(D, { active: false, steer: 0, brake: false });
      } else drifters.delete(e.pointerId);
      D.drift = drifters.size > 0;
    };
    this.resetDrag = () => { driveId = null; drifters.clear(); Object.assign(D, { active: false, steer: 0, brake: false, drift: false }); };

    root.addEventListener('pointerdown', (e) => {
      if (this.steerMode === 'drag') return dragDown(e);
      const k = hit(e); if (!k) return;
      e.preventDefault(); this.lastDevice = 'touch';
      ptr.set(e.pointerId, k); upd();
      if (navigator.vibrate && this.vibrate) navigator.vibrate(8);
    });
    root.addEventListener('pointermove', (e) => {
      if (this.steerMode === 'drag') return dragMove(e);
      if (!ptr.has(e.pointerId)) return;
      const k = hit(e);
      if (k) ptr.set(e.pointerId, k);
      upd();
    });
    const end = (e) => { if (this.steerMode === 'drag' || driveId !== null || drifters.size) dragUp(e); if (ptr.delete(e.pointerId)) upd(); };
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('lostpointercapture', end);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  update(dt) {
    const K = this.keys, T = this.touchKeys;
    const left = K.has('ArrowLeft') || K.has('KeyA') || T.has('left');
    const right = K.has('ArrowRight') || K.has('KeyD') || T.has('right');
    const target = (right ? 1 : 0) - (left ? 1 : 0);
    const rate = target === 0 ? 9 : Math.sign(target) !== Math.sign(this.kbSteer) && this.kbSteer !== 0 ? 14 : 6.5;
    this.kbSteer += clamp(target - this.kbSteer, -rate * dt, rate * dt);
    let steer = this.kbSteer;
    let thr = K.has('ArrowUp') || K.has('KeyW') || T.has('gas') ? 1 : 0;
    let brk = K.has('ArrowDown') || K.has('KeyS') || T.has('brake') ? 1 : 0;
    let hb = K.has('Space') || K.has('ShiftLeft') || K.has('ShiftRight') || T.has('drift');
    if (this.touchMode && this.steerMode === 'drag') {
      const D = this.drag;
      if (Math.abs(D.steer) > Math.abs(steer)) steer = D.steer;
      if (D.active && !D.brake) thr = 1;
      if (D.brake) brk = 1;
      if (D.drift) hb = true;
    } else if (this.touchMode && this.autoGas && this.lastDevice === 'touch' && !brk) thr = 1;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const b = (i) => (p.buttons[i] ? p.buttons[i].value || (p.buttons[i].pressed ? 1 : 0) : 0);
      const ax = p.axes[0] || 0, ay = p.axes[1] || 0, dz = 0.18;
      let s = Math.abs(ax) < dz ? 0 : (ax - Math.sign(ax) * dz) / (1 - dz);
      s = Math.sign(s) * Math.pow(Math.abs(s), 1.3);
      if (b(14)) s = -1; if (b(15)) s = 1;
      const any = Math.abs(s) > 0 || b(7) > 0.1 || b(0) || b(6) > 0.1 || b(1);
      if (any) this.lastDevice = 'pad';
      if (Math.abs(s) > Math.abs(steer)) steer = s;
      thr = Math.max(thr, b(7), b(0));
      brk = Math.max(brk, b(6), b(1));
      if (b(2) > 0.5 || b(5) > 0.5 || b(4) > 0.5) hb = true;

      // eventi menu dal gamepad (fronti di salita + ripetizione)
      const edges = { 0: 'ok', 1: 'back', 9: 'pause', 3: 'reset', 8: 'reset' };
      for (const [i, act] of Object.entries(edges)) {
        const now = b(+i) > 0.5, prev = this.padPrev[i];
        if (now && !prev && this.onNav) this.onNav(act, 'pad', false);
        this.padPrev[i] = now;
      }
      let dir = null;
      if (b(12) || ay < -0.6) dir = 'up'; else if (b(13) || ay > 0.6) dir = 'down';
      else if (b(14) || ax < -0.6) dir = 'left'; else if (b(15) || ax > 0.6) dir = 'right';
      if (dir !== this.padRepeat.dir) { this.padRepeat = { dir, t: 0.38 }; if (dir && this.onNav) this.onNav(dir, 'pad', false); }
      else if (dir) { this.padRepeat.t -= dt; if (this.padRepeat.t <= 0) { this.padRepeat.t = 0.13; if (this.onNav) this.onNav(dir, 'pad', true); } }
      this.pad = p;
      break;
    }
    this.state = { steer: clamp(steer, -1, 1), throttle: thr, brake: brk, handbrake: hb };
  }

  rumble(strength, ms) {
    const p = this.pad;
    try { p && p.vibrationActuator && p.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }); } catch (e) { /* non supportato */ }
  }
}
