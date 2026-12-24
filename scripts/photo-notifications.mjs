import { randomBytes, randomUUID, createHash, timingSafeEqual } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';

export const NOTIFY_PATH = '/local/familie/api/notify';
const PREFIX = '/local/familie/api/notifications';
const MAX_IMAGE = 8 * 1024 * 1024;
const failure = (message, status = 400) => Object.assign(Error(message), { status });
const json = (res, status, value) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(value));
};
const digest = value => createHash('sha256').update(value).digest('hex');
const validDuration = value => Number.isInteger(value) && value >= 5 && value <= 3600;
async function body(req, limit) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > limit) throw failure('Benachrichtigung ist zu groß.', 413); chunks.push(chunk); }
  try { const value = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error(); return value; }
  catch { throw failure('Eine JSON-Nachricht senden.'); }
}
function imageType(bytes) {
  if (!bytes.length || bytes.length > MAX_IMAGE) throw failure('Das Foto darf höchstens 8 MB groß sein.', 413);
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  throw failure('Ein Foto im Format JPEG, PNG oder WebP senden.');
}

// Active popups remain in memory until expiry. A live popup carries only the
// slot number; the browser reads the stream through its existing camera settings.
export function createPhotoNotifications({ connectionStore = null, authorizeSettings, isLocked = () => false, fetchImpl = globalThis.fetch, supervisorToken = '', mediaDirectory = '/media', now = Date.now } = {}) {
  let active = null, expiry, configuration = Promise.resolve(), sequence = 0;
  const clients = new Set();
  const config = () => {
    if (!connectionStore) throw failure('Dauerhafter App-Speicher ist nicht verfügbar.', 503);
    const value = connectionStore.get('photo-notifications') || { tokenHash: '', defaultDuration: 20 };
    if (!/^(?:[a-f0-9]{64})?$/.test(value.tokenHash) || !validDuration(value.defaultDuration)) throw failure('Foto-Einstellungen konnten nicht geladen werden.', 503);
    return value;
  };
  const locked = () => { try { return isLocked(); } catch { return true; } };
  function current() {
    if (active && active.expiresAt <= now()) { active = null; clearTimeout(expiry); }
    if (!active || locked()) return null;
    const { bytes, type, ...metadata } = active;
    return metadata;
  }
  function send(client, force = false) {
    const notification = current(), id = notification?.id || '';
    if (!force && client.last === id) return;
    client.last = id;
    client.res.write('event: notification\ndata: ' + JSON.stringify({ notification, serverTime: now() }) + '\n\n');
  }
  function broadcast() { for (const client of clients) send(client); }
  function clear() { active = null; clearTimeout(expiry); broadcast(); }
  async function loadImage(input) {
    if (typeof input !== 'string' || input.length > 12 * 1024 * 1024) throw failure('Bildpfad oder Bilddaten fehlen.');
    const data = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(input);
    if (data) {
      const bytes = Buffer.from(data[1], 'base64');
      if (bytes.toString('base64') !== data[1]) throw failure('Ungültige Bilddaten.');
      return bytes;
    }
    if (input.startsWith('media-source://media_source/local/')) input = '/media/' + input.slice('media-source://media_source/local/'.length);
    if (input.includes('\\') || /[\0-\x1f?#%]/.test(input) || input.split('/').some(part => part === '..' || part === '.' || part.startsWith('.'))) throw failure('Ungültiger Bildpfad.');
    if (input.startsWith('/media/')) {
      try {
        const directory = await realpath(mediaDirectory), file = await realpath(path.resolve(directory, input.slice('/media/'.length)));
        if (!file.startsWith(directory + path.sep)) throw Error();
        const info = await stat(file);
        if (!info.isFile()) throw Error();
        if (info.size > MAX_IMAGE) throw failure('Das Foto darf höchstens 8 MB groß sein.', 413);
        return await readFile(file);
      } catch (error) { if (error.status) throw error; throw failure('Foto nicht lesbar. Medienfreigabe und Bildpfad im Add-on prüfen.', 422); }
    }
    const camera = /^\/api\/camera_proxy\/(camera\.[a-z0-9_]+)$/.exec(input);
    if (!camera && !input.startsWith('/local/')) throw failure('Einen /media/- oder /local/-Bildpfad, eine Kamera oder Base64-Bilddaten verwenden.');
    if (camera && !supervisorToken) throw failure('Kamera-Schnappschüsse sind erst im Home-Assistant-Add-on verfügbar.', 503);
    const url = camera ? 'http://supervisor/core/api/camera_proxy/' + camera[1] : 'http://homeassistant:8123' + input;
    const controller = new AbortController(), timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetchImpl(url, { headers: camera ? { Authorization: 'Bearer ' + supervisorToken } : {}, redirect: 'manual', signal: controller.signal, cache: 'no-store' });
      if (!response.ok || response.status >= 300 || Number(response.headers.get('content-length')) > MAX_IMAGE) { await response.body?.cancel(); throw Error(); }
      const chunks = []; let size = 0;
      for await (const chunk of response.body) { size += chunk.length; if (size > MAX_IMAGE) { controller.abort(); throw Error(); } chunks.push(chunk); }
      return Buffer.concat(chunks);
    } catch { throw failure('Foto konnte nicht von Home Assistant geladen werden. Pfad oder Kamera prüfen.', 422); }
    finally { clearTimeout(timeout); }
  }
  const handle = async (req, res, url) => {
    if (!url.pathname.startsWith(PREFIX + '/')) return false;
    const route = url.pathname.slice(PREFIX.length + 1);
    try {
      if (locked()) throw failure('Dashboard ist deaktiviert.', 423);
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '') || ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) throw failure('Nur über die App verfügbar.', 403);
      if (route === 'config') {
        if (!['GET', 'POST'].includes(req.method)) throw failure('Methode nicht erlaubt.', 405);
        authorizeSettings(req);
        if (req.method === 'GET') { const value = config(); json(res, 200, { configured: !!value.tokenHash, defaultDuration: value.defaultDuration }); return true; }
        if (req.headers.origin !== 'http://' + req.headers.host || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw failure('Anfrage aus fremdem Ursprung oder ohne JSON abgelehnt.', 403);
        const input = await body(req, 2048);
        const task = configuration.then(async () => {
          authorizeSettings(req);
          if (locked()) throw failure('Dashboard ist deaktiviert.', 423);
          if (Object.keys(input).some(key => !['action', 'defaultDuration'].includes(key)) || input.action !== undefined && !['rotate', 'disable'].includes(input.action) || input.defaultDuration !== undefined && !validDuration(input.defaultDuration)) throw failure('Standzeit zwischen 5 und 3600 Sekunden wählen.');
          const value = config(), token = input.action === 'rotate' ? randomBytes(32).toString('hex') : '';
          const next = { tokenHash: input.action === 'disable' ? '' : token ? digest(token) : value.tokenHash, defaultDuration: input.defaultDuration ?? value.defaultDuration };
          await connectionStore.set('photo-notifications', next);
          if (input.action) { sequence++; clear(); }
          return { configured: !!next.tokenHash, defaultDuration: next.defaultDuration, ...(token ? { token } : {}) };
        });
        configuration = task.catch(() => {});
        json(res, 200, await task); return true;
      }
      if (req.method !== 'GET') throw failure('Methode nicht erlaubt.', 405);
      if (route === 'current') { json(res, 200, { notification: current(), serverTime: now() }); return true; }
      if (route === 'stream') {
        if (clients.size >= 64) throw failure('Zu viele offene Anzeigen.', 429);
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
        res.flushHeaders(); res.write('retry: 2000\n\n');
        const client = { res, last: null }; clients.add(client); send(client, true);
        let ticks = 0;
        const heartbeat = setInterval(() => { send(client); if (++ticks % 15 === 0) res.write(': heartbeat\n\n'); }, 1000);
        heartbeat.unref();
        res.on('close', () => { clearInterval(heartbeat); clients.delete(client); });
        return true;
      }
      if (route.startsWith('image/')) {
        if (!current() || route.slice(6) !== active.id || !active.bytes) throw failure('Foto ist abgelaufen.', 404);
        res.writeHead(200, { 'Content-Type': active.type, 'Content-Length': active.bytes.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' });
        res.end(active.bytes); return true;
      }
      throw failure('Nicht gefunden.', 404);
    } catch (error) { json(res, error.status || 503, { error: error.status ? error.message : 'Benachrichtigung nicht verfügbar.' }); }
    return true;
  };
  // This is the sole machine endpoint. It has independent bearer authentication
  // and does not require or grant a browser login, settings PIN or display PIN.
  handle.accept = async (req, res, url) => {
    if (url.pathname !== NOTIFY_PATH) return false;
    try {
      if (req.method !== 'POST') throw failure('Methode nicht erlaubt.', 405);
      const value = config(), authorization = req.headers.authorization || '';
      if (!value.tokenHash || !/^Bearer [a-f0-9]{64}$/.test(authorization) || !timingSafeEqual(Buffer.from(digest(authorization.slice(7)), 'hex'), Buffer.from(value.tokenHash, 'hex'))) throw failure('Benachrichtigungs-Schlüssel fehlt oder ist ungültig.', 401);
      if (req.headers.origin || ['cross-site', 'same-site', 'same-origin'].includes(req.headers['sec-fetch-site'])) throw failure('Diesen Endpunkt serverseitig aus Home Assistant aufrufen.', 403);
      if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw failure('JSON als Inhaltstyp verwenden.', 415);
      const input = await body(req, 12 * 1024 * 1024);
      const duration = input.duration ?? value.defaultDuration;
      if (!validDuration(duration)) throw failure('Standzeit zwischen 5 und 3600 Sekunden wählen.');
      let content;
      if (Object.hasOwn(input, 'camera_slot')) {
        const slot = input.camera_slot;
        if (![1, 2].includes(slot) || Object.keys(input).some(key => !['camera_slot', 'duration'].includes(key))) throw failure('Für ein Livebild nur camera_slot (1 oder 2) und optional duration senden.');
        if (!connectionStore.get('cameras')?.cameras?.[slot - 1]?.url) throw failure('Für Kamera ' + slot + ' ist keine Stream-Adresse im Dashboard hinterlegt.', 422);
        sequence++;
        content = { cameraSlot: slot };
      } else {
        if (Object.keys(input).some(key => !['title', 'message', 'image', 'camera', 'duration'].includes(key)) || input.title !== undefined && (typeof input.title !== 'string' || input.title.length > 160) || input.message !== undefined && (typeof input.message !== 'string' || input.message.length > 2000)) throw failure('Titel, Nachricht und Bild prüfen.');
        if (input.camera !== undefined && (typeof input.camera !== 'string' || !/^camera\.[a-z0-9_]+$/.test(input.camera) || input.image !== undefined)) throw failure('Entweder einen Bildpfad oder eine Kamera-Entität angeben.');
        const request = ++sequence, bytes = await loadImage(input.camera ? '/api/camera_proxy/' + input.camera : input.image), type = imageType(bytes);
        if (request !== sequence || config().tokenHash !== value.tokenHash) throw failure('Die Bildnachricht wurde inzwischen ersetzt oder der Zugang geändert.', 409);
        content = { title: input.title?.trim() || 'Foto-Hinweis', message: input.message?.trim() || '', bytes, type };
      }
      const createdAt = now();
      clearTimeout(expiry);
      active = { id: randomUUID(), duration, createdAt, expiresAt: createdAt + duration * 1000, ...content };
      expiry = setTimeout(clear, duration * 1000); expiry.unref(); broadcast();
      json(res, 202, { accepted: true, id: active.id, duration, expiresAt: active.expiresAt });
    } catch (error) { json(res, error.status || 503, { error: error.status ? error.message : 'Benachrichtigung konnte nicht empfangen werden.' }); }
    return true;
  };
  handle.close = () => { clear(); for (const client of clients) client.res.end(); };
  return handle;
}
