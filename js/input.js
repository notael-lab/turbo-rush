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
    root.addEventListener('pointerdown', (e) => {
      const k = hit(e); if (!k) return;
      e.preventDefault(); this.lastDevice = 'touch';
      ptr.set(e.pointerId, k); upd();
      if (navigator.vibrate && this.vibrate) navigator.vibrate(8);
    });
    root.addEventListener('pointermove', (e) => {
      if (!ptr.has(e.pointerId)) return;
      const k = hit(e);
      if (k) ptr.set(e.pointerId, k);
      upd();
    });
    const end = (e) => { if (ptr.delete(e.pointerId)) upd(); };
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('lostpointercapture', end);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /* ---------- Sterzo a inclinazione (accelerometro) ---------- */

  // Su iOS serve un permesso chiesto durante un tocco dell'utente. Restituisce true se il sensore è utilizzabile.
  async enableTilt() {
    if (typeof DeviceMotionEvent === 'undefined') return false;
    try {
      if (typeof DeviceMotionEvent.requestPermission === 'function') {
        // iOS chiede il permesso; alcuni Chrome rispondono "prompt": va bene, l'importante è non avere "denied"
        const res = await DeviceMotionEvent.requestPermission();
        if (res === 'denied') return false;
      }
    } catch (e) { /* nessun permesso richiesto su questo browser: proviamo comunque ad ascoltare */ }
    if (!this._tiltBound) {
      this._tiltBound = true;
      // iOS riporta la gravità con il segno opposto rispetto ad Android
      const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const iosSign = isIOS ? -1 : 1;
      window.addEventListener('devicemotion', (e) => {
        const g = e.accelerationIncludingGravity;
        if (!g || g.x == null) return;
        const ang = ((screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0) * Math.PI / 180;
        const ax = g.x * iosSign, ay = g.y * iosSign;
        // gravità nel piano dello schermo (x verso destra, y verso l'alto dello schermo)
        const sx = ax * Math.cos(ang) - ay * Math.sin(ang);
        const sy = ax * Math.sin(ang) + ay * Math.cos(ang);
        if (Math.hypot(sx, sy) < 2.5) return; // telefono quasi piatto: lettura poco affidabile
        this.tiltRaw = Math.atan2(-sx, sy);
        this.tiltSeen = true;
      });
    }
    return true;
  }

  // il "volante al centro" è la posizione in cui tieni il telefono adesso
  calibrateTilt() {
    if (this.tiltRaw == null) { this.tiltZero = 0; return; }
    this.tiltZero = Math.abs(this.tiltRaw) < 0.45 ? this.tiltRaw : 0;
  }

  tiltValue() {
    if (this.tiltRaw == null) return 0;
    let a = this.tiltRaw - (this.tiltZero || 0);
    if (a > Math.PI) a -= 2 * Math.PI; if (a < -Math.PI) a += 2 * Math.PI;
    const deg = (a * 180) / Math.PI * (this.tiltInvert ? -1 : 1);
    const dead = 2.5, full = this.tiltRange || 24;
    if (Math.abs(deg) < dead) return 0;
    return clamp((deg - Math.sign(deg) * dead) / (full - dead), -1, 1);
  }

  update(dt) {
    const K = this.keys, T = this.touchKeys;
    const useTilt = this.touchMode && this.tilt && this.tiltSeen;
    const left = K.has('ArrowLeft') || K.has('KeyA') || (!useTilt && T.has('left'));
    const right = K.has('ArrowRight') || K.has('KeyD') || (!useTilt && T.has('right'));
    const target = (right ? 1 : 0) - (left ? 1 : 0);
    const rate = target === 0 ? 9 : Math.sign(target) !== Math.sign(this.kbSteer) && this.kbSteer !== 0 ? 14 : 6.5;
    this.kbSteer += clamp(target - this.kbSteer, -rate * dt, rate * dt);
    let steer = this.kbSteer;
    if (useTilt) {
      const tv = this.tiltValue();
      this.tiltSmooth = (this.tiltSmooth || 0) + (tv - (this.tiltSmooth || 0)) * Math.min(1, dt * 14);
      if (Math.abs(this.tiltSmooth) > Math.abs(steer)) steer = this.tiltSmooth;
    }
    let thr = K.has('ArrowUp') || K.has('KeyW') || T.has('gas') ? 1 : 0;
    let brk = K.has('ArrowDown') || K.has('KeyS') || T.has('brake') ? 1 : 0;
    let hb = K.has('Space') || K.has('ShiftLeft') || K.has('ShiftRight') || T.has('drift');
    if (this.touchMode && this.autoGas && this.lastDevice === 'touch' && !brk) thr = 1;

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
