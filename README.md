# Turbo Rush

Gioco di corse arcade con visuale dall'alto. Web app senza dipendenze né build: HTML5 Canvas + JavaScript (moduli ES), installabile come PWA e giocabile offline.

## Avvio
Serve una qualsiasi cartella statica via HTTP, ad esempio:

    python3 -m http.server 8000

poi apri http://localhost:8000 (da telefono: l'IP del computer sulla stessa rete).

## Contenuti
- **Modalità**: Gioca subito (auto e pista casuali), Gara singola (1–5 giri, 3 livelli IA), Gran Premio (3 coppe a punti), Sfida fantasma (contro il tuo giro migliore salvato).
- **8 circuiti** con temi e fondi diversi (asfalto, sterrato, ghiaccio, notte con fari) e ostacoli: pedane turbo, olio, fango, rocce; lo Stadio ha un incrocio a "otto".
- **Scenari dettagliati** in pseudo-3D (parallasse): mare con onde e barche, mesa e rotolacampo nel deserto, città con isolati, finestre illuminate e neon, lago e torrente nella foresta, chalet e lago ghiacciato sotto la neve, tribune, maxischermo e dirigibile allo stadio, gru, navi e container al porto, vulcano con fiumi di lava. Cordoli solo in curva, vie di fuga in ghiaia, cartelloni, pubblico, semaforo di partenza, nuvole e meteo.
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
- `js/cars.js` – veicoli · `js/physics.js` – fisica a passo fisso 120 Hz · `js/ai.js` – piloti IA
- `js/race.js` – giri, classifiche, registrazione/riproduzione fantasma
- `js/render.js` – grafica · `js/audio.js` – suoni sintetizzati · `js/input.js` – comandi
- `js/main.js` – menu, modalità, HUD · `js/pwa.js` – installazione, scorciatoie, aggiornamenti · `sw.js` – cache offline
- `manifest.webmanifest`, `icons/` (icone adattive, schermate di avvio iOS), `screenshots/`, `fonts/` (Russo One e Rubik, SIL Open Font License)

Record, fantasmi e trofei sono salvati nel `localStorage` del browser.

## Pubblicazione su GitHub Pages
Il workflow `.github/workflows/pages.yml` pubblica il gioco a ogni push su `main`.
Se il primo deploy fallisce perché Pages non è attivo: *Settings → Pages → Source: GitHub Actions*, poi rilancia il workflow.
L'indirizzo sarà `https://<utente>.github.io/turbo-rush/`.
