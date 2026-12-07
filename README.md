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

## Contenuti (ramo `f1-gran-premio`)
Edizione Gran Premio: monoposto a ruote scoperte sui **6 circuiti più iconici del mondiale**, con layout reali in scala.

| Circuito | Paese | Lunghezza | Senso | Dettagli ricostruiti |
|---|---|---|---|---|
| Suzuka | Giappone | 5,807 km | Orario (a otto) | Ponte dell'incrocio, Esse, Degner, Spoon, 130R, chicane finale; ruota panoramica |
| Monaco | Monaco | 3,337 km | Orario | Sainte-Dévote, Casinò con giardino, tornante del Grand Hotel, galleria, porto con yacht e moli, piscina, Rascasse |
| Silverstone | Regno Unito | 5,891 km | Orario | Copse, Maggotts-Becketts-Chapel, Hangar Straight, Stowe; piste e hangar dell'ex aeroporto |
| Spa-Francorchamps | Belgio | 7,004 km | Orario | La Source, Eau Rouge e Raidillon col ruscello sotto la pista, Kemmel, Pouhon, Blanchimont, Bus Stop |
| Monza | Italia | 5,793 km | Orario | Variante del Rettifilo, Curva Grande, Lesmo, Ascari, Parabolica; sopraelevata col cavalcavia |
| Interlagos | Brasile | 4,309 km | Antiorario | la Esse, Descida do Lago, Junção, salita dei box; laghi e città di San Paolo |

- **Tracciati fedeli**: geometria reale (rilievi GeoJSON), griglia sul vero rettilineo di partenza, nomi delle curve mostrati in gara, corsia box sul lato giusto con i garage di ogni scuderia.
- **Guida arcade** come nel gioco originale: lo sterzo risponde a ogni velocità e quasi tutte le curve si fanno col gas a fondo. La **frenata assistita** (attiva di serie, si cambia dalle Opzioni) rallenta da sola la monoposto prima dei tornanti, così basta tenere il gas e sterzare; disattivandola si frena da soli e si possono fare tempi migliori. Carreggiate più larghe del vero, con lo stesso disegno dei circuiti.
- **6 scuderie di fantasia**, 2 piloti ciascuna (12 monoposto): caratteristiche diverse (velocità, accelerazione, frenata, curve veloci, agilità) che valgono anche per l'IA e si equivalgono sul giro (meno di mezzo punto percentuale di differenza). Scegli la scuderia: guidi la monoposto del primo pilota.
- **Partenza da Gran Premio**: cinque luci rosse, una al secondo, che si spengono dopo una pausa casuale.
- **Punteggio reale** 25-18-15-12-10-8-6-4-2-1, classifica piloti e costruttori. Campionati: *Campionato del mondo* (6 gare), *Trittico europeo*, *Circuiti tecnici*; durata gare Breve / Normale / Lunga; dalla seconda gara si parte in ordine inverso di classifica.
- **Modalità**: Gioca subito, Gara singola, Campionato, Sfida fantasma.
- **Comandi**: tastiera, gamepad (anche nei menu), touch con gas automatico.

Per rigenerare i tracciati dai GeoJSON in `tools/circuiti/`: `node tools/circuiti.mjs` (scrive `js/circuits-data.js`).

### Crediti e marchi
- Tracciati derivati da [f1-circuits](https://github.com/bacinger/f1-circuits) © 2019-2025 Tomislav Bacinger, **licenza MIT** (testo in `tools/circuiti/LICENSE.md` e in `licenze.txt`, pubblicato anche nel sito).
- Turbo Rush è un gioco indipendente, non affiliato né approvato da campionati, federazioni, scuderie o autodromi. Nel gioco non compaiono marchi o nomi di campionati reali: i nomi di circuiti e curve indicano solo i luoghi, mentre scuderie, piloti e sponsor sono di fantasia.

## Installare il gioco come app
Turbo Rush è una PWA: si installa e poi si gioca a tutto schermo, anche senza connessione. Nel menu principale il pulsante **⬇ Installa app** apre la finestra di installazione oppure spiega i passaggi per il tuo dispositivo:
- **Android** (Chrome, Edge, Samsung Internet, Firefox) e **Windows / macOS / Linux / ChromeOS** (Chrome, Edge): finestra di installazione nativa, o menu del browser → *Installa app*.
- **iPhone e iPad**: Condividi → *Aggiungi alla schermata Home* (Safari, e da iOS 16.4 anche Chrome, Edge e Firefox).
- **Mac con Safari** (macOS Sonoma o successivo): File → *Aggiungi al Dock*.

Tenendo premuta l'icona (o col tasto destro) si aprono le scorciatoie *Gioca subito*, *Gran Premio* e *Sfida fantasma*. Quando esce una nuova versione, il gioco mostra l'avviso **Aggiorna**.

## Struttura
- `js/circuits.js` – i 6 circuiti reali (curve, box, ponte, galleria, temi) · `js/circuits-data.js` – tracciati generati da `tools/circuiti.mjs`
- `js/tracks.js` – costruzione della pista (campioni, muri, corsia box), coppe
- `js/scenery.js` – generazione dello scenario (dati puri) · `js/scenery-gp.js` – dettagli di ogni circuito (box, porto, sopraelevata…) · `js/scenery-render.js` – disegno di terreno, acqua, oggetti 3D e meteo
- `js/cars.js` – monoposto e scuderie · `js/physics.js` – fisica a passo fisso 120 Hz · `js/ai.js` – piloti IA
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
