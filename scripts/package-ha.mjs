import { cp, mkdir, lstat, realpath, rename, rm, readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const project = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const arguments_ = process.argv.slice(2);
if (arguments_.length && (arguments_.length !== 2 || arguments_[0] !== '--version' || !/^\d+\.\d+\.\d+$/.test(arguments_[1]))) throw Error('Aufruf: npm run package:ha -- --version X.Y.Z');
// Supervisor recursively discovers config.* files with JSON/YAML suffixes.
// Keep the source manifest as .template so only the complete app is discovered.
const configFile = path.join(project, 'home-assistant/familie_dashboard/config.yaml.template');
if (arguments_.length) {
  const { writeFile } = await import('node:fs/promises');
  await writeFile(configFile, (await readFile(configFile, 'utf8')).replace(/^version:.*$/m, 'version: "' + arguments_[1] + '"'));
}
await import('./build-mockup.mjs');
const release = path.join(project, 'release'), parent = path.join(release, 'home-assistant');
// Check each output directory before creating or clearing files, including junctions on Windows.
for (const directory of [release, parent]) {
  const existing = await lstat(directory).catch(error => { if (error.code !== 'ENOENT') throw error; });
  if (existing && (existing.isSymbolicLink() || !existing.isDirectory() || await realpath(directory) !== directory)) throw Error('Unerwartetes Ausgabeverzeichnis.');
  await mkdir(directory, { recursive: true });
}
const target = path.join(parent, 'familie_dashboard');
const existing = await lstat(target).catch(error => { if (error.code !== 'ENOENT') throw error; });
if (existing) {
  if (existing.isSymbolicLink() || await realpath(target) !== target || path.dirname(target) !== parent || !target.startsWith(project + path.sep)) throw Error('Unerwartetes Add-on-Verzeichnis.');
  await rm(target, { recursive: true });
}
await cp(path.join(project, 'home-assistant/familie_dashboard'), target, { recursive: true });
await rename(path.join(target, 'config.yaml.template'), path.join(target, 'config.yaml'));
for (const file of ['package.json', 'package-lock.json']) await cp(path.join(project, file), path.join(target, file));
await cp(path.join(project, 'dist'), path.join(target, 'dist'), { recursive: true });
await mkdir(path.join(target, 'scripts'));
for (const file of ['start-addon.mjs', 'ha-server.mjs', 'ha-ingress.mjs', 'direct-access.mjs', 'photo-notifications.mjs', 'connection-store.mjs', 'app-settings-api.mjs', 'organizer-api.mjs', 'display-control-api.mjs', 'waste-api.mjs', 'waste-providers.mjs', 'waste-calendar.mjs', 'icloud-waste-calendar.mjs', 'auto-reconnect.mjs', 'webuntis-api.mjs', 'webuntis-monitor.mjs', 'webuntis-changes.mjs', 'icloud-api.mjs', 'icloud-caldav.mjs', 'icloud-events.mjs', 'google-routes-api.mjs', 'google-tiles-api.mjs', 'google-route-geometry.mjs']) {
  await cp(path.join(project, 'scripts', file), path.join(target, 'scripts', file));
}
for (const file of ['calendar-subscriptions-api.mjs', 'calendar-subscription-parser.mjs', 'calendar-subscription-download.mjs', 'cameras-api.mjs', 'ha-shopping-api.mjs', 'ha-todo-socket.mjs', 'alexa-radio-api.mjs', 'mobile-api.mjs']) {
  await cp(path.join(project, 'scripts', file), path.join(target, 'scripts', file));
}
for (const shared of ['mockups/klar-varianten/assets/data/google-route-traffic.js','mockups/klar-varianten/assets/data/app-settings-schema.js','mockups/klar-varianten/assets/data/organizer-schema.js','mockups/klar-varianten/assets/data/subject-colors.js','mockups/klar-varianten/assets/data/subjects.js','mockups/klar-varianten/assets/data/calendar-colors.js','mockups/klar-varianten/assets/data/webuntis-notice-settings.js','mockups/klar-varianten/assets/data/waste-schema.js']) {
  await mkdir(path.dirname(path.join(target, shared)), { recursive: true });
  await cp(path.join(project, shared), path.join(target, shared));
}

// Verify the output even if someone later adds a private file to the template directory.
async function check(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (entry.isSymbolicLink() || /^\.env(?:\.|$)/.test(entry.name) || ['options.json', 'node_modules', '.local', 'connections.enc', 'key'].includes(entry.name)) throw Error('Private oder lokale Datei im Add-on-Paket.');
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await check(file);
    else if (/AIza[\w-]{30,}/.test(await readFile(file, 'utf8'))) throw Error('Möglicher privater Google-Schlüssel im Add-on-Paket.');
  }
}
await check(target);
// HA discovers apps directly beneath a repository root. Keep a complete build there.
const repositoryApp = path.join(project, 'familie_dashboard');
const existingRepositoryApp = await lstat(repositoryApp).catch(error => { if (error.code !== 'ENOENT') throw error; });
if (existingRepositoryApp) {
  if (existingRepositoryApp.isSymbolicLink() || !existingRepositoryApp.isDirectory() || await realpath(repositoryApp) !== repositoryApp || path.dirname(repositoryApp) !== project) throw Error('Unerwartetes Repository-App-Verzeichnis.');
  await rm(repositoryApp, { recursive: true });
}
await cp(target, repositoryApp, { recursive: true });
const version = (await readFile(configFile, 'utf8')).match(/^version:\s*"([\d.]+)"/m)?.[1];
if (!version) throw Error('Add-on-Version fehlt.');
const archive = path.join(release, 'familien-dashboard-ha-' + version + (process.platform === 'win32' ? '.zip' : '.tar.gz'));
const packed = spawnSync(process.platform === 'win32' ? 'tar.exe' : 'tar', [process.platform === 'win32' ? '-a' : '-z', '-c', '-f', archive, '-C', parent, 'familie_dashboard'], { encoding: 'utf8', windowsHide: true });
if (packed.status !== 0) throw Error('Add-on-Archiv konnte nicht erstellt werden. Der vollständige Paketordner ist vorhanden.');
console.log(`Add-on-Paket: ${target}`);
console.log(`GitHub-App: ${repositoryApp}`);
console.log(`Installationsarchiv: ${archive}`);
console.log('Für GitHub den erzeugten Ordner familie_dashboard mit committen. Für lokale Installation den vollständigen Paketordner nach \\\\homeassistant\\local_apps kopieren. Anleitung: DOCS.md im Paket.');
