// Converte i tracciati reali (GeoJSON, © Tomislav Bacinger, licenza MIT: tools/circuiti/LICENSE.md)
// in js/circuits-data.js: coordinate in decimetri, nord in alto, y verso il basso, nel senso di marcia.
//   node tools/circuiti.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FILES = { monaco: 'mc-1929', monza: 'it-1922', spa: 'be-1925', silverstone: 'gb-1948', suzuka: 'jp-1962', interlagos: 'br-1940' };

let out = `// File generato da tools/circuiti.mjs: non modificare a mano.
// Tracciati reali da "f1-circuits" © 2019-2025 Tomislav Bacinger, licenza MIT (tools/circuiti/LICENSE.md).
// Ogni circuito: [x0, y0, x1, y1, ...] in decimetri, nord in alto, nel senso di marcia.
export const GEO = {\n`;
for (const [id, file] of Object.entries(FILES)) {
  const g = JSON.parse(readFileSync(join(ROOT, 'tools/circuiti', file + '.geojson'), 'utf8'));
  const c = g.features[0].geometry.coordinates;
  const lat0 = c.reduce((a, p) => a + p[1], 0) / c.length, lon0 = c.reduce((a, p) => a + p[0], 0) / c.length;
  const R = 6371000, k = Math.PI / 180;
  const pts = c.map((p) => [(p[0] - lon0) * k * R * Math.cos(lat0 * k), -(p[1] - lat0) * k * R]);
  const last = pts.at(-1);
  if (Math.hypot(pts[0][0] - last[0], pts[0][1] - last[1]) < 1) pts.pop();
  out += `  ${id}: [${pts.map(([x, y]) => `${Math.round(x * 10)},${Math.round(y * 10)}`).join(',')}],\n`;
}
out += '};\n';
writeFileSync(join(ROOT, 'js/circuits-data.js'), out);
console.log('js/circuits-data.js', (out.length / 1024).toFixed(1), 'KB');
