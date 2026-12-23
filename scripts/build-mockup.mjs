import { cp, mkdir, lstat, realpath, rm, stat, readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import './vendor-map.mjs';
import { withDashboardVersion } from './dashboard-version.mjs';

const project = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const source = path.join(project, 'mockups'), target = path.join(project, 'dist');
// Clear only this project's verified build directory so old design studies are not shipped.
const existing = await lstat(target).catch(error => { if (error.code !== 'ENOENT') throw error; });
if (existing) {
  if (existing.isSymbolicLink() || await realpath(target) !== target || path.dirname(target) !== project || path.basename(target) !== 'dist') throw Error('Unerwartetes Build-Verzeichnis.');
  await rm(target, { recursive: true });
}
const app = path.join(target, 'klar-varianten');
await mkdir(app, { recursive: true });
await cp(path.join(source, 'index.html'), path.join(target, 'index.html'));
await cp(path.join(source, 'klar-varianten', 'unterwegs.html'), path.join(app, 'unterwegs.html'));
await cp(path.join(source, 'klar-varianten', 'fahrt.html'), path.join(app, 'fahrt.html'));
for (const file of ['index.html', 'dashboard.html', '01-kompakt.html', '02-wetterband.html', '03-fokus.html', 'stundenplaene.html', 'aufgaben.html', 'notizen.html', 'einkauf.html', 'apps.html', 'einstellungen.html', 'belohnungen.html', 'kamera.html', 'iphone.html']) await cp(path.join(source, 'klar-varianten', file), path.join(app, file));
await cp(path.join(source, 'klar-varianten/assets'), path.join(app, 'assets'), { recursive: true, filter: async file => (await stat(file)).isDirectory() || !/^preview-.*\.png$/.test(path.basename(file)) && /\.(js|css|txt|svg|png)$/.test(file) });
// Keep the inline, request-free appearance restore identical in every entry page.
const appearanceBoot = (await readFile(path.join(source, 'klar-varianten/assets/appearance-boot.js'), 'utf8')).trim();
for (const directory of [target, app]) for (const file of await readdir(directory)) if (file.endsWith('.html')) {
  const entry = path.join(directory, file), html = await readFile(entry, 'utf8');
  if (!html.includes('<script data-appearance-boot>')) throw Error('HTML-Einstieg ohne frühe Farbwiederherstellung.');
  await writeFile(entry, withDashboardVersion(html.replace(/<script data-appearance-boot>[\s\S]*?<\/script>/, '<script data-appearance-boot>' + appearanceBoot + '</script>')));
}
const hash = createHash('sha256');
async function fingerprint(directory) {
  for (const entry of (await readdir(directory, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await fingerprint(file);
    else {
      hash.update(path.relative(target, file).replaceAll('\\', '/')); hash.update('\0');
      const content = await readFile(file);
      hash.update(/\.(html|js|css|txt|svg)$/.test(file) ? content.toString('utf8').replaceAll('\r\n', '\n') : content);
    }
  }
}
await fingerprint(target);
await writeFile(path.join(target, 'build-info.json'), JSON.stringify({ build: hash.digest('hex').slice(0, 24) }) + '\n');
console.log('Oberfläche nach dist/ gebaut. Lokal mit npm run dev öffnen. Für Home Assistant das vollständige Add-on mit npm run package:ha bauen.');
