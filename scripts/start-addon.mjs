import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHaServer } from './ha-server.mjs';
import { openConnectionStore } from './connection-store.mjs';

try {
  const options = JSON.parse(await readFile('/data/options.json', 'utf8'));
  const root = fileURLToPath(new URL('../dist/', import.meta.url));
  const connectionStore = await openConnectionStore('/data/connections');
  const server = await createHaServer({ root, options, connectionStore });
  server.on('error', () => { console.error('Familien-Dashboard konnte nicht gestartet werden.'); process.exit(1); });
  server.listen(8099, '0.0.0.0', () => console.log('Familien-Dashboard bereit. Über „Weboberfläche öffnen“ in Home Assistant starten.'));
  const direct = server.createDirectServer();
  direct.on('error', () => { console.error('Direktzugriff konnte nicht gestartet werden. Port-Konfiguration prüfen.');process.exit(1); });
  direct.listen(8098, '0.0.0.0', () => console.log('Direktzugriff auf Port 8098 bereit; Zugang in der Add-on-Konfiguration einrichten.'));
  let stopping = false;
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => {
    if (stopping) return;stopping = true;
    void Promise.all([server,direct].map(listener=>new Promise(resolve=>listener.close(resolve)))).then(()=>process.exit(0));
    setTimeout(() => { direct.closeAllConnections();server.closeAllConnections(); process.exit(0); }, 5000).unref();
  });
} catch {
  // Do not log options or provider errors: they can contain private credentials.
  console.error('Add-on-Konfiguration oder Anwendungsdateien konnten nicht geladen werden.');
  process.exit(1);
}
