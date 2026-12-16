import { fileURLToPath } from 'node:url';
import { loadEnvFile } from 'node:process';

const environmentFiles = ['../.env.local','../.env'].map(file=>fileURLToPath(new URL(file,import.meta.url)));

// Existing process variables win; .env.local takes precedence over .env.
// Paths are fixed to the project root, not to the directory of a caller.
export function loadServerEnvironment(files = environmentFiles) {
  for (const file of files) {
    try { loadEnvFile(file); }
    catch (error) {
      if (error.code !== 'ENOENT') throw Error('Die lokale Server-Konfiguration (.env/.env.local) ist nicht lesbar. Dateiberechtigungen pruefen.');
    }
  }
}
