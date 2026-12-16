import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const list = spawnSync('git', ['ls-files', '--cached', '-z'], { cwd: root, encoding: 'utf8', windowsHide: true });
if (list.status !== 0) { console.error('Kein Git-Index vorhanden. Erst die zu veröffentlichenden Dateien vormerken.'); process.exit(1); }
const files = list.stdout.split('\0').filter(Boolean);
if (!files.length) { console.error('Der Git-Index enthält keine Dateien.'); process.exit(1); }
const privateValues = [];
for (const name of ['.env', '.env.local']) {
  try { privateValues.push(...Object.values(parseEnv(await readFile(new URL('../' + name, import.meta.url), 'utf8'))).filter(value => value.length >= 8)); }
  catch (error) { if (error.code !== 'ENOENT') { console.error('Lokale Secrets konnten nicht geprüft werden.'); process.exit(1); } }
}
const failures = [];
for (const file of files) {
  if (/(^|\/)(?:\.env(?:\..*)?|node_modules|\.local|connections|connections\.enc|options\.json)(?:\/|$)/.test(file) && !file.endsWith('/.env.example') && file !== '.env.example') { failures.push(file); continue; }
  const content = spawnSync('git', ['show', ':' + file], { cwd: root, windowsHide: true, maxBuffer: 20 * 1024 * 1024 });
  if (content.status !== 0) { failures.push(file); continue; }
  const text = content.stdout.toString('utf8');
  if (privateValues.some(value => text.includes(value)) || /(?:github_pat_[A-Za-z0-9_]{30,}|gh[pousr]_[A-Za-z0-9]{30,}|AIza[A-Za-z0-9_-]{30,}|-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----)/.test(text)) failures.push(file);
}
if (failures.length) { console.error('Veröffentlichung gestoppt. Mögliche private Dateien oder Zugangsdaten in:'); failures.forEach(file => console.error(file)); process.exit(1); }
console.log(`PASS: ${files.length} vorgemerkte Dateien geprüft; keine .env, gespeicherten Anmeldungen, erkannten API-Token oder lokalen Secret-Werte.`);
