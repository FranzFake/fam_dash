import { readFile } from 'node:fs/promises';

const { version } = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) throw Error('Ungültige Dashboard-Version in package.json.');

export function withDashboardVersion(html) {
  return html
    .replace('<div id="app"></div>', '$&<small class="dashboard-version">Version ' + version + '</small>')
    .replace('<!-- mobile-app-version -->', '<small class="mobile-version">Version ' + version + '</small>');
}
