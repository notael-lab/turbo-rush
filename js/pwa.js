// Installazione come app (PWA) su ogni dispositivo, aggiornamenti e scorciatoie.
// - Chrome, Edge, Samsung Internet, Opera: finestra di installazione nativa (beforeinstallprompt).
// - iPhone/iPad, Safari su Mac, Firefox su Android: istruzioni passo passo.

const $ = (s) => document.querySelector(s);
const KEY = 'turborush.installed';
const ua = navigator.userAgent;
const iOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const android = /Android/i.test(ua);
const firefox = /Firefox|FxiOS/i.test(ua);
const samsung = /SamsungBrowser/i.test(ua);
const edge = /Edg(e|A|iOS)?\//.test(ua);
const iosOther = iOS && /CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua);
const macSafari = !iOS && /Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|Edg|Firefox|OPR/.test(ua);

const ICON = {
  share: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M7 10H6a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1h-1"/></svg>',
  add: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M12 8.5v7M8.5 12h7"/></svg>',
  dots: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/></svg>',
  hdots: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg>',
  install: '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 7.5v6M9.5 11l2.5 2.5 2.5-2.5M8 21h8"/></svg>',
};

export function isStandalone() {
  return ['fullscreen', 'standalone', 'minimal-ui', 'window-controls-overlay'].some((m) => matchMedia(`(display-mode: ${m})`).matches) || navigator.standalone === true;
}

// istruzioni per chi non ha la finestra di installazione nativa
function guide() {
  if (iOS) {
    return {
      steps: [
        `Tocca ${ICON.share} <b>Condividi</b> ${iosOther ? 'nella barra degli indirizzi o nel menu del browser' : 'nella barra di Safari (se non lo vedi, apri prima il menu ' + ICON.hdots + ')'}.`,
        `Scorri e scegli ${ICON.add} <b>Aggiungi alla schermata Home</b>.`,
        'Tocca <b>Aggiungi</b>: Turbo Rush comparirà tra le tue app e partirà a tutto schermo.',
      ],
      note: (iosOther ? 'Se la voce non c\'è, apri questa pagina in <b>Safari</b>. ' : '') + 'Su iPhone e iPad l\'app installata tiene record e fantasmi separati da quelli del browser.',
    };
  }
  if (android) {
    if (firefox) return { steps: [`Tocca il menu ${ICON.dots} di Firefox.`, 'Scegli <b>Installa</b> (oppure <b>Aggiungi alla schermata principale</b>).', 'Conferma: l\'icona di Turbo Rush comparirà tra le tue app.'] };
    if (samsung) return { steps: ['Tocca il menu <b>☰</b> in basso.', 'Scegli <b>Aggiungi pagina a</b> → <b>Schermata Home</b>.', 'Conferma: Turbo Rush partirà a tutto schermo dall\'icona.'] };
    return {
      steps: [`Tocca il menu ${ICON.dots} del browser.`, `Scegli ${ICON.install} <b>Installa app</b> (oppure <b>Aggiungi a schermata Home</b>).`, 'Conferma: l\'icona di Turbo Rush comparirà tra le tue app.'],
      note: 'Se l\'hai già installata, aprila dalla schermata Home.',
    };
  }
  if (macSafari) return { steps: ['Apri il menu <b>File</b> di Safari (oppure il pulsante ' + ICON.share + ' Condividi).', 'Scegli <b>Aggiungi al Dock…</b>.', 'Conferma: Turbo Rush si aprirà nella sua finestra, dal Dock o dal Launchpad.'], note: 'Serve macOS Sonoma o successivo.' };
  if (firefox) return { steps: ['Firefox per computer non installa ancora le web app.', 'Apri questa pagina con <b>Chrome</b>, <b>Edge</b> o <b>Safari</b> e premi di nuovo <b>Installa</b>.'], note: 'Intanto puoi giocare qui: record e fantasmi restano salvati in questo browser.' };
  return {
    steps: [
      `Clicca l'icona ${ICON.install} <b>Installa</b> nella barra degli indirizzi.`,
      edge ? `Oppure apri il menu ${ICON.hdots} → <b>App</b> → <b>Installa questo sito come app</b>.` : `Oppure apri il menu ${ICON.dots} → <b>Trasmetti, salva e condividi</b> → <b>Installa pagina come app</b>.`,
      'Turbo Rush si aprirà nella sua finestra e la troverai tra le app del computer.',
    ],
    note: 'Se l\'hai già installata, aprila dal menu Start, dal Dock o dalle app.',
  };
}

export function initPWA({ show, act, inRace }) {
  const btn = $('#btn-install');
  let deferred = null;
  let installed = false;
  try { installed = localStorage.getItem(KEY) === '1'; } catch (e) { /* ignora */ }
  const remember = (v) => { installed = v; try { v ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY); } catch (e) { /* ignora */ } };

  const refresh = () => { btn.hidden = isStandalone() || (!deferred && installed); };

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    remember(false); // se il browser propone di nuovo l'installazione, l'app non è (più) installata
    refresh();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null; remember(true); refresh();
    toast('Turbo Rush è installato! Lo trovi tra le tue app.');
  });
  matchMedia('(display-mode: standalone)').addEventListener?.('change', refresh);

  if (isStandalone()) {
    remember(true);
    document.body.classList.add('standalone');
    // nell'app installata i dati non devono essere cancellati dal browser per far spazio
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } else if (navigator.getInstalledRelatedApps) {
    navigator.getInstalledRelatedApps().then((apps) => { if (apps.length && !deferred) { remember(true); refresh(); } }).catch(() => {});
  }
  refresh();

  async function install() {
    if (deferred) {
      const ev = deferred;
      deferred = null;
      try {
        await ev.prompt();
        const r = await ev.userChoice;
        if (r && r.outcome === 'accepted') { remember(true); refresh(); return; }
      } catch (e) { /* passa alle istruzioni */ }
      refresh();
      return;
    }
    const g = guide();
    $('#install-steps').innerHTML = g.steps.map((s) => `<li>${s}</li>`).join('');
    $('#install-note').innerHTML = g.note || '';
    $('#install-note').hidden = !g.note;
    show('install');
  }

  // scorciatoie dall'icona dell'app (tieni premuto / tasto destro): ?go=quick|gp|ghost
  const GO = ['quick', 'gp', 'ghost', 'single'];
  let lastGo = -1e9;
  const handle = (url) => {
    let go = null;
    try { go = new URL(url, location.href).searchParams.get('go'); } catch (e) { /* ignora */ }
    if (!GO.includes(go) || inRace() || performance.now() - lastGo < 2000) return;
    lastGo = performance.now();
    act(go);
  };
  if (location.search) {
    const url = location.href;
    history.replaceState(null, '', location.pathname + location.hash);
    setTimeout(() => handle(url), 60);
  }
  if ('launchQueue' in window) window.launchQueue.setConsumer((p) => { if (p && p.targetURL) handle(p.targetURL); });

  registerSW(inRace);
  return { install, isStandalone, refresh };
}

/* ---------------- Notifiche brevi ---------------- */

let toastT = 0;
export function toast(msg, action = null, ms = 4500) {
  const el = $('#toast'), b = $('#toast-btn');
  $('#toast-msg').textContent = msg;
  b.hidden = !action;
  if (action) { b.textContent = action.label; b.onclick = () => { hide(); action.run(); }; }
  el.classList.add('show');
  clearTimeout(toastT);
  const hide = () => el.classList.remove('show');
  if (ms) toastT = setTimeout(hide, ms);
}

/* ---------------- Service worker e aggiornamenti ---------------- */

function registerSW(inRace) {
  if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http')) return;
  const hadController = !!navigator.serviceWorker.controller;
  let notified = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || notified) return; // prima installazione: niente da ricaricare
    notified = true;
    const offer = () => {
      if (inRace()) return setTimeout(offer, 3000); // non disturbare durante la gara
      toast('Nuova versione di Turbo Rush pronta.', { label: 'Aggiorna', run: () => location.reload() }, 0);
    };
    offer();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then((reg) => {
      // un'app installata può restare aperta per giorni: controlla gli aggiornamenti quando torna in primo piano
      let lastCheck = Date.now();
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - lastCheck > 30 * 60 * 1000) { lastCheck = Date.now(); reg.update().catch(() => {}); }
      });
    }).catch(() => {});
  });
}
