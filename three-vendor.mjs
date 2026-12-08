// Prepara js/vendor/three.js: un modulo ES minimizzato con le sole parti di three.js usate dal gioco.
// Così il gioco gira anche senza build (sorgenti leggibili) e la build pubblica lo carica a parte,
// senza offuscarlo. Da rilanciare (npm run vendor) quando si usa una nuova classe di three.js.
import { build } from 'esbuild';
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const names = new Set();
for (const f of readdirSync(join(ROOT, 'js'))) {
  if (!f.endsWith('.js')) continue;
  for (const m of readFileSync(join(ROOT, 'js', f), 'utf8').matchAll(/\bTHREE\.([A-Za-z_][A-Za-z0-9_]*)/g)) names.add(m[1]);
}
const list = [...names].sort();
const pkg = JSON.parse(readFileSync(join(ROOT, 'node_modules/three/package.json'), 'utf8'));
const res = await build({
  stdin: { contents: `export { ${list.join(', ')} } from 'three';`, resolveDir: ROOT, loader: 'js' },
  bundle: true, format: 'esm', minify: true, target: 'es2020', write: false, legalComments: 'none',
});
const license = readFileSync(join(ROOT, 'node_modules/three/LICENSE'), 'utf8').trim();
const banner = `/**\n * three.js r${pkg.version.split('.')[1]} (https://threejs.org) - solo le parti usate da Turbo Rush\n *\n${license.split('\n').map((l) => (' * ' + l).trimEnd()).join('\n')}\n */\n`;
mkdirSync(join(ROOT, 'js/vendor'), { recursive: true });
writeFileSync(join(ROOT, 'js/vendor/three.js'), banner + res.outputFiles[0].text);
console.log(`js/vendor/three.js: ${list.length} classi, ${(res.outputFiles[0].text.length / 1024).toFixed(0)} KB`);
