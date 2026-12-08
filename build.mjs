// Build di Turbo Rush per la pubblicazione (Cloudflare Pages).
// I sorgenti leggibili restano in js/ e css/ (repository privato); in dist/ finisce solo
// il sito pubblico: un unico script offuscato, CSS minificato, service worker con
// elenco file e versione calcolati dal contenuto.
//
// Uso:  npm run build                  → dist/ senza blocco di dominio (prove in locale)
//       su Cloudflare Pages             → dist/ bloccato sul dominio *.pages.dev del progetto
//       ALLOWED_DOMAINS="gioco.it"      → domini in più (es. un dominio personalizzato)
import { build as esbuild, transform } from 'esbuild';
import JsObfuscator from 'javascript-obfuscator';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DIST = resolve(ROOT, process.env.OUT_DIR || 'dist'); // OUT_DIR: cartella di uscita alternativa
const r = (...p) => join(ROOT, ...p);
const d = (...p) => join(DIST, ...p);
const hash = (s, n = 10) => createHash('sha256').update(s).digest('hex').slice(0, n);
const BANNER = '/*! Turbo Rush © 2026 notael-lab. Tutti i diritti riservati: copia, modifica e ridistribuzione non autorizzate sono vietate. */\n';
const t0 = Date.now();

// Domini su cui il gioco accetta di partire. Se qualcuno copia i file su un altro sito,
// il codice non si avvia e rimanda al sito ufficiale.
function domainLock() {
  const extra = (process.env.ALLOWED_DOMAINS || '').split(/[\s,]+/).filter(Boolean);
  let home = null, project = null;
  if (process.env.CF_PAGES_URL) {
    const host = new URL(process.env.CF_PAGES_URL).hostname; // es. 1a2b3c4d.turbo-rush.pages.dev
    if (host.endsWith('.pages.dev')) { project = host.split('.').slice(-3).join('.'); home = `https://${project}/`; }
  }
  if (process.env.CF_PAGES && !project) {
    console.warn('⚠ Cloudflare Pages senza CF_PAGES_URL riconoscibile: blocco di dominio disattivato.');
    return null;
  }
  if (!project && !extra.length) return null; // build locale: nessun blocco
  const list = ['localhost', '127.0.0.1', ...(project ? ['.' + project] : []), ...extra];
  return { list, home: home || (extra[0] ? `https://${extra[0].replace(/^\./, '')}/` : 'about:blank') };
}
const lock = domainLock();

// Offuscamento: nomi illeggibili e tutti i testi e i nomi delle proprietà spostati in una
// tabella mescolata. Impostazioni scelte misurando gli fps: niente control-flow flattening,
// codice morto o decodifica base64, che sul ciclo di fisica e disegno raddoppierebbero il
// tempo di script per frame.
const obfuscate = (code, extra = {}) => JsObfuscator.obfuscate(code, {
  compact: true,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  numbersToExpressions: false,
  simplify: true,
  renameGlobals: false,
  renameProperties: false,
  identifierNamesGenerator: 'mangled-shuffled',
  selfDefending: false,
  stringArray: true,
  stringArrayEncoding: [],
  stringArrayThreshold: 0.75,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayIndexShift: false,
  stringArrayCallsTransform: false,
  stringArrayWrappersCount: 0,
  splitStrings: false,
  transformObjectKeys: false,
  unicodeEscapeSequence: false,
  ...extra,
}).getObfuscatedCode();

rmSync(DIST, { recursive: true, force: true });
mkdirSync(d('js'), { recursive: true });
mkdirSync(d('css'), { recursive: true });

// 1) three.js (motore 3D, licenza MIT): file a parte, solo minimizzato, con la sua licenza in testa.
//    Offuscarlo lo appesantirebbe e rallenterebbe senza proteggere nulla di nostro.
const vendorSrc = readFileSync(r('js/vendor/three.js'), 'utf8');
const vendorLicense = vendorSrc.match(/^\/\*\*[\s\S]*?\*\//)[0].replace(/^\/\*\*/, '/*!');
const vendor = await esbuild({ entryPoints: [r('js/vendor/three.js')], bundle: true, format: 'iife', globalName: 'TURBO_THREE', target: ['es2020'], minify: true, legalComments: 'none', write: false });
const threeJs = vendorLicense + '\n' + vendor.outputFiles[0].text;
const threeFile = `js/three.${hash(threeJs)}.js`;
writeFileSync(d(threeFile), threeJs);
// nel gioco, l'import di three.js diventa la variabile globale definita dal file qui sopra
const threeGlobal = { name: 'three-globale', setup(b) {
  b.onResolve({ filter: /vendor\/three\.js$/ }, () => ({ path: 'three', namespace: 'three-globale' }));
  b.onLoad({ filter: /.*/, namespace: 'three-globale' }, () => ({ contents: 'module.exports = globalThis.TURBO_THREE;', loader: 'js' }));
} };

// 2) tutti i moduli del gioco in un unico script, minificato e poi offuscato (nome con hash del contenuto)
const bundled = await esbuild({ entryPoints: [r('js/main.js')], bundle: true, format: 'iife', target: ['es2020'], minify: true, legalComments: 'none', write: false, plugins: [threeGlobal] });
const app = BANNER + obfuscate(bundled.outputFiles[0].text, lock ? { domainLock: lock.list, domainLockRedirectUrl: lock.home } : {}) + '\n';
const appFile = `js/app.${hash(app)}.js`;
writeFileSync(d(appFile), app);

// 2b) CSS minificato (nome con hash)
const css = (await transform(readFileSync(r('css/style.css'), 'utf8'), { loader: 'css', minify: true })).code;
const cssFile = `css/style.${hash(css)}.css`;
writeFileSync(d(cssFile), css);

// 3) pagina: script e foglio di stile della build
let html = readFileSync(r('index.html'), 'utf8');
const swap = (a, b) => { if (!html.includes(a)) throw new Error('index.html: non trovo ' + a); html = html.replace(a, b); };
swap('<script type="module" src="js/main.js"></script>', `<script defer src="${threeFile}"></script><script defer src="${appFile}"></script>`);
swap('href="css/style.css"', `href="${cssFile}"`);
writeFileSync(d('index.html'), html);

// 4) manifest per il nuovo sito (app servita dalla radice del dominio)
const man = JSON.parse(readFileSync(r('manifest.webmanifest'), 'utf8'));
man.id = '/';
delete man.related_applications;
writeFileSync(d('manifest.webmanifest'), JSON.stringify(man));

// 5) risorse statiche
for (const entry of ['icons', 'screenshots', 'fonts']) cpSync(r(entry), d(entry), { recursive: true });

// 6) intestazioni HTTP di Cloudflare Pages: cache lunghissima solo per i file con hash o che non cambiano,
//    e niente incorporamento del gioco in pagine di altri siti
writeFileSync(d('_headers'), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: same-origin
  X-Frame-Options: SAMEORIGIN
  Content-Security-Policy: frame-ancestors 'self'

/js/*
  Cache-Control: public, max-age=31536000, immutable

/css/*
  Cache-Control: public, max-age=31536000, immutable

/fonts/*
  Cache-Control: public, max-age=31536000, immutable
`);

// 7) service worker: file da tenere offline e versione = hash di tutto il sito.
//    Esclusi le schermate di avvio iOS e gli screenshot (servono solo all'installazione)
//    e index.html (Cloudflare lo reindirizza a "/", che è già in elenco).
const files = [];
const walk = (abs) => {
  for (const name of readdirSync(abs)) {
    const p = join(abs, name);
    if (statSync(p).isDirectory()) walk(p);
    else files.push(relative(DIST, p).split('\\').join('/'));
  }
};
walk(DIST);
files.sort();
const all = createHash('sha256');
for (const f of files) all.update(f).update(readFileSync(d(f)));
const version = all.digest('hex').slice(0, 10);
const precache = ['./', ...files.filter((f) => !/^(icons\/splash\/|screenshots\/)|^(index\.html|_headers)$/.test(f))];
let sw = readFileSync(r('sw.js'), 'utf8');
const swSwap = (re, s) => { if (!re.test(sw)) throw new Error('sw.js: non trovo ' + re); sw = sw.replace(re, s); };
swSwap(/const CACHE = '[^']*';/, `const CACHE = 'turbo-rush-${version}';`);
swSwap(/const FILES = \[[\s\S]*?\];/, `const FILES = ${JSON.stringify(precache)};`);
sw = (await transform(sw, { minify: true, target: 'es2020' })).code;
writeFileSync(d('sw.js'), BANNER + obfuscate(sw));

const kb = (f) => (statSync(d(f)).size / 1024).toFixed(1);
console.log(`dist/ pronto in ${Date.now() - t0} ms · versione ${version}`);
console.log(`  ${threeFile} ${kb(threeFile)} KB · ${appFile} ${kb(appFile)} KB · ${cssFile} ${kb(cssFile)} KB · sw.js ${kb('sw.js')} KB · ${precache.length} file offline`);
console.log(lock ? `  blocco di dominio: ${lock.list.join(', ')} → altrove rimanda a ${lock.home}` : '  blocco di dominio: no (build locale)');
