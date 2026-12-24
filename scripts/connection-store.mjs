import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { mkdir, readFile, open, rename, unlink, chmod } from 'node:fs/promises';
import path from 'node:path';

// The add-on uses /data; development stores app preferences in ignored .local/.
export async function openConnectionStore(directory) {
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const keyFile = path.join(directory, 'key'), dataFile = path.join(directory, 'connections.enc');
    const encrypted = await readFile(dataFile).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
    let key = await readFile(keyFile).catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
    if (!key) {
      if (encrypted) throw Error('Missing key');
      key = randomBytes(32);
      const file = await open(keyFile, 'wx', 0o600);
      try { await file.writeFile(key); await file.sync(); } finally { await file.close(); }
    }
    if (key.length !== 32) throw Error('Invalid key');
    let records = {};
    if (encrypted) {
      if (encrypted.length > 40000000) throw Error('Invalid data');
      const value = JSON.parse(encrypted.toString('utf8'));
      if (value.version !== 1) throw Error('Invalid version');
      const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(value.iv, 'base64'));
      decipher.setAAD(Buffer.from('family-dashboard-connections:v1'));
      decipher.setAuthTag(Buffer.from(value.tag, 'base64'));
      records = JSON.parse(Buffer.concat([decipher.update(Buffer.from(value.data, 'base64')), decipher.final()]).toString('utf8'));
      if (!records || Array.isArray(records) || typeof records !== 'object') throw Error('Invalid records');
    }
    if (process.platform !== 'win32') { await chmod(directory, 0o700); await chmod(keyFile, 0o600); if (encrypted) await chmod(dataFile, 0o600); }
    let queue = Promise.resolve();
    const commit = change => {
      const task = queue.then(async () => {
        const next = structuredClone(records); change(next);
        const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, iv);
        cipher.setAAD(Buffer.from('family-dashboard-connections:v1'));
        const serialized = JSON.stringify(next);
        if (Buffer.byteLength(serialized) > 28000000) throw Error('App storage limit');
        const data = Buffer.concat([cipher.update(serialized, 'utf8'), cipher.final()]);
        const temporary = path.join(directory, 'connections-' + randomBytes(8).toString('hex') + '.tmp');
        try {
          const file = await open(temporary, 'wx', 0o600);
          try { await file.writeFile(JSON.stringify({ version: 1, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), data: data.toString('base64') })); await file.sync(); } finally { await file.close(); }
          await rename(temporary, dataFile);
          records = next;
        } finally { await unlink(temporary).catch(() => {}); }
      }).catch(() => { throw Error('Verbindungsdaten konnten nicht sicher gespeichert werden.'); });
      queue = task.catch(() => {});
      return task;
    };
    const check = name => { if (!['icloud', 'webuntis:oskar', 'webuntis:karl', 'webuntis-monitor', 'app-settings', 'organizer', 'waste-collection', 'display-control', 'direct-access', 'photo-notifications', 'calendar-subscriptions', 'cameras', 'ha-shopping', 'ha-shopping-properties', 'alexa-radio'].includes(name)) throw Error('Unbekannte Datenverbindung.'); };
    return {
      get(name) { check(name); return structuredClone(records[name] || null); },
      set(name, value) { check(name); const copy = structuredClone(value); return commit(next => { next[name] = copy; }); },
      delete(name) { check(name); return commit(next => { delete next[name]; }); }
    };
  } catch { throw Error('Gespeicherte Verbindungsdaten konnten nicht geöffnet werden. Add-on-Daten und Backup prüfen.'); }
}
