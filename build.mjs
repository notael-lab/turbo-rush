// Build di Turbo Rush: bundle + offuscamento del codice, CSS minificato,
// service worker con elenco file e versione generati dal contenuto.
// Sorgenti leggibili in js/ e css/; il sito pubblicabile finisce in dist/.
// Uso: npm run build  (oppure: node build.mjs)
import { build as esbuild } from 'esbuild';
import JsObfuscator from 'javascript-obfuscator';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DIST = join(ROOT, 'dist');
const r = (...p) => join(ROOT, ...p);
const d = (...p) => join(DIST, ...p);
const t0 = Date.now();

rmSync(DIST, { recursive: true, force: true });
mkdirSync(d('js'), { recursive: true });
mkdirSync(d('css'), { recursive: true });

// 1) Bundle di tutti i moduli ES in un unico script (IIFE), partendo da js/main.js.
const bundled = await esbuild({
  entryPoints: [r('js/main.js')],
  bundle: true,
  format: 'iife',
  target: ['es2019'],
  minify: true,
  legalComments: 'none',
  write: false,
});
const appCode = bundled.outputFiles[0].text;

// 2) Offuscamento. Impostazioni volutamente moderate: proteggono il codice senza
//    rovinare gli fps del gioco (niente control-flow flattening né dead code sul
//    ciclo di fisica/render). I nomi delle proprietà restano (window.__turbo e le
//    API interne continuano a funzionare).
const obfuscate = (code, { strong = false } = {}) => JsObfuscator.obfuscate(code, {
  compact: true,
  controlFlowFlattening: false,
  deadCodeInjection: false,
  numbersToExpressions: false,
  simplify: true,
  renameGlobals: false,
  renameProperties: false,
  identifierNamesGenerator: 'mangled-shuffled',
  selfDefending: strong,
  stringArray: true,
  stringArrayEncoding: ['base64'],
  stringArrayThreshold: 0.8,
  stringArrayRotate: true,
  stringArrayShuffle: true,
  stringArrayIndexShift: true,
  stringArrayCallsTransform: true,
  stringArrayWrappersType: 'variable',
  splitStrings: false,
  transformObjectKeys: false,
  unicodeEscapeSequence: false,
}).getObfuscatedCode();

writeFileSync(d('js/app.js'), obfuscate(appCode) + '\n');

// 3) Service worker: offuscato anch'esso, ma con l'elenco file e la versione
//    (hash del contenuto) iniettati DOPO l'offuscamento, così restano corretti.
let swSrc = readFileSync(r('sw.js'), 'utf8');

// 4) CSS minificato.
const css = await esbuild({ entryPoints: [r('css/style.css')], bundle: false, minify: true, loader: { '.css': 'css' }, write: false });
writeFileSync(d('css/style.css'), css.outputFiles[0].text);

// 5) index.html: carica il bundle offuscato al posto del modulo sorgente.
let html = readFileSync(r('index.html'), 'utf8');
html = html.replace('<script type="module" src="js/main.js"></script>', '<script defer src="js/app.js"></script>');
writeFileSync(d('index.html'), html);

// 6) Risorse statiche copiate così come sono.
for (const entry of ['manifest.webmanifest', 'icons', 'screenshots', 'fonts', 'favicon.ico']) {
  try { cpSync(r(entry), d(entry), { recursive: true }); } catch (e) { /* opzionale */ }
}

// 7) Intestazioni per Cloudflare Pages (cache lunga sugli asset, mai su html/sw/manifest).
writeFileSync(d('_headers'), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: same-origin

/sw.js
  Cache-Control: no-cache

/index.html
  Cache-Control: no-cache

/manifest.webmanifest
  Cache-Control: no-cache

/js/*
  Cache-Control: public, max-age=31536000, immutable

/css/*
  Cache-Control: public, max-age=31536000, immutable

/fonts/*
  Cache-Control: public, max-age=31536000, immutable

/icons/*
  Cache-Control: public, max-age=604800
`);

// 8) Elenco dei file da mettere in cache offline + versione = hash del contenuto.
const list = [];
const walk = (abs) => {
  for (const name of readdirSync(abs)) {
    const p = join(abs, name);
    if (statSync(p).isDirectory()) walk(p);
    else {
      const rel = relative(DIST, p).split('\\').join('/');
      if (rel === 'sw.js' || rel === '_headers' || rel === '_redirects') continue;
      list.push(rel);
    }
  }
};
walk(DIST);
list.sort();
const hash = createHash('sha256');
for (const rel of list) hash.update(rel).update(readFileSync(d(rel)));
const version = hash.digest('hex').slice(0, 10);

const precache = ['./', ...list];
swSrc = swSrc
  .replace(/const CACHE = '[^']*';/, `const CACHE = 'turbo-rush-${version}';`)
  .replace(/const FILES = \[[\s\S]*?\];/, `const FILES = ${JSON.stringify(precache)};`);
writeFileSync(d('sw.js'), obfuscate(swSrc) + '\n');

const kb = (f) => (statSync(d(f)).size / 1024).toFixed(1);
console.log(`dist pronto in ${Date.now() - t0} ms · versione ${version}`);
console.log(`  js/app.js  ${kb('js/app.js')} KB`);
console.log(`  css/style.css ${kb('css/style.css')} KB · sw.js ${kb('sw.js')} KB`);
console.log(`  file in cache: ${precache.length}`);
