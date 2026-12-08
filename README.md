# Turbo Rush

Gioco di corse arcade con visuale dall'alto. HTML5 Canvas + JavaScript (moduli ES), installabile come PWA e giocabile offline.

© 2026 notael-lab · Tutti i diritti riservati (vedi `LICENSE`).

## Avvio in locale
Sorgenti leggibili, per lo sviluppo (nessuna build necessaria):

    python3 -m http.server 8000

poi apri http://localhost:8000 (da telefono: l'IP del computer sulla stessa rete).

Versione identica a quella pubblicata (codice offuscato):

    npm install
    npm run build
    python3 -m http.server 8000 -d dist

## Contenuti
- **Modalità**: Gioca subito (auto e pista casuali), Gara singola (1–5 giri, 3 livelli IA), Gran Premio (3 coppe a punti), Sfida fantasma (contro il tuo giro migliore salvato).
- **8 circuiti** con temi e fondi diversi (asfalto, sterrato, ghiaccio, notte con fari) e ostacoli: pedane turbo, olio, fango, rocce; lo Stadio ha un incrocio a "otto".
- **Scenari dettagliati** in pseudo-3D (parallasse): mare con onde e barche, mesa e rotolacampo nel deserto, città con isolati, finestre illuminate e neon, lago e torrente nella foresta, chalet e lago ghiacciato sotto la neve, tribune, maxischermo e dirigibile allo stadio, gru, navi e container al porto, vulcano con fiumi di lava. Cordoli solo in curva, vie di fuga in ghiaia, cartelloni, pubblico, semaforo di partenza, nuvole e meteo.
- **Vista 3D** (predefinita): vero motore 3D (WebGL, [three.js](https://threejs.org)) con la camera alta e inclinata dietro l'auto, che ruota con lei. Il terreno (asfalto, cordoli, sabbia, acqua, ombre) lo dipinge il codice 2D a tasselli; muretti, palme, alberi, pini, colline, mesa, vulcano, edifici con finestre (accese di notte), tribune, gru, navi, cartelloni, portale di partenza e auto sono modelli 3D a facce piatte. Mare e laghi con onde animate, fari delle auto e lampioni di notte, fumo e meteo in 3D; pubblico che salta, bandiere al vento, stormi di uccelli, dirigibile, ombre delle nuvole, rotolacampo e gru in movimento. Nelle Opzioni → **Vista** si torna alla visuale dall'alto. Il terreno lontano si dipinge a metà risoluzione e ogni tassello disegna solo il proprio tratto di pista; sui telefoni con schermo a 120 Hz il gioco si ferma a 60 fotogrammi al secondo (Opzioni → **Fotogrammi**) per scaldare meno e consumare meno batteria.
- **8 veicoli** con statistiche e 3 livree ciascuno.
- **Comandi**: tastiera, gamepad (anche nei menu), touch con gas automatico.

## Installare il gioco come app
Turbo Rush è una PWA: si installa e poi si gioca a tutto schermo, anche senza connessione. Nel menu principale il pulsante **⬇ Installa app** apre la finestra di installazione oppure spiega i passaggi per il tuo dispositivo:
- **Android** (Chrome, Edge, Samsung Internet, Firefox) e **Windows / macOS / Linux / ChromeOS** (Chrome, Edge): finestra di installazione nativa, o menu del browser → *Installa app*.
- **iPhone e iPad**: Condividi → *Aggiungi alla schermata Home* (Safari, e da iOS 16.4 anche Chrome, Edge e Firefox).
- **Mac con Safari** (macOS Sonoma o successivo): File → *Aggiungi al Dock*.

Tenendo premuta l'icona (o col tasto destro) si aprono le scorciatoie *Gioca subito*, *Gran Premio* e *Sfida fantasma*. Quando esce una nuova versione, il gioco mostra l'avviso **Aggiorna**.

## Struttura
- `js/tracks.js` – circuiti (spline → campioni), temi, coppe
- `js/scenery.js` – generazione dello scenario (dati puri) · `js/scenery-render.js` – disegno di terreno, acqua, oggetti 3D e meteo
- `js/render3d.js` – motore 3D (camera inseguitrice, terreno a tasselli, modelli 3D) · `js/vendor/three.js` – three.js (licenza MIT), solo le parti usate: si rigenera con `npm run vendor`
- `js/cars.js` – veicoli · `js/physics.js` – fisica a passo fisso 120 Hz · `js/ai.js` – piloti IA
- `js/race.js` – giri, classifiche, registrazione/riproduzione fantasma
- `js/render.js` – grafica · `js/audio.js` – suoni sintetizzati · `js/input.js` – comandi
- `js/main.js` – menu, modalità, HUD · `js/pwa.js` – installazione, scorciatoie, aggiornamenti · `sw.js` – cache offline
- `build.mjs` – build protetta per la pubblicazione (in `dist/`)
- `manifest.webmanifest`, `icons/` (icone adattive, schermate di avvio iOS), `screenshots/`, `fonts/` (Russo One e Rubik, SIL Open Font License)

Record, fantasmi e trofei sono salvati nel `localStorage` del browser.

## Pubblicazione (Cloudflare Pages)
Il repository è privato: Cloudflare Pages esegue `npm run build` a ogni push su `main` e pubblica **solo** la cartella `dist/`.
Impostazioni del progetto Cloudflare: *Framework preset* None · *Build command* `npm run build` · *Build output directory* `dist` · *Production branch* `main`.

Protezione del codice (`build.mjs`):
- tutti i moduli uniti in un solo file, minificato e offuscato; i sorgenti leggibili non vengono mai pubblicati;
- **blocco di dominio**: il codice parte solo su `<progetto>.pages.dev` (e le sue anteprime) e sui domini elencati nella variabile `ALLOWED_DOMAINS`; copiato su un altro sito non si avvia e rimanda al sito ufficiale;
- il gioco non può essere incorporato in pagine di altri siti (intestazioni in `dist/_headers`);
- licenza "Tutti i diritti riservati" e nota di copyright nel codice e nel gioco.

Per un dominio personalizzato: aggiungilo al progetto in Cloudflare, poi in *Settings → Variables and Secrets* crea `ALLOWED_DOMAINS` (es. `turborush.it,www.turborush.it`) e ripubblica.

Indirizzo ufficiale: **https://turbo-rush-game.pages.dev/**

Sul vecchio indirizzo GitHub Pages c'è solo la pagina di trasloco (`trasloco/`), che rimanda al nuovo sito e cancella la vecchia versione offline; smette di esistere quando il repository diventa privato.
