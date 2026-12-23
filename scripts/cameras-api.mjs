const route = '/local/familie/api/cameras';
const formats = new Set(['auto', 'mjpeg', 'hls', 'video']);
const failure = (message, status = 400) => Object.assign(Error(message), { status });
const blankCamera = () => ({ url: '', format: 'auto' });

function validateCameras(cameras) {
  if (!Array.isArray(cameras) || cameras.length !== 2) throw failure('Es sind zwei Kameraplätze vorgesehen.');
  return cameras.map((camera, index) => {
    if (!camera || typeof camera !== 'object' || Array.isArray(camera) || Object.keys(camera).some(key => !['url', 'format'].includes(key)) || !formats.has(camera.format) || typeof camera.url !== 'string' || camera.url.length > 2000 || /[\x00-\x1f\x7f]/.test(camera.url)) throw failure('Die Einstellungen für Kamera ' + (index + 1) + ' prüfen.');
    const raw = camera.url.trim();
    if (!raw) return blankCamera();
    let url;
    try { if (/^https?:\/\//i.test(raw)) url = new URL(raw); } catch { /* Report a field error below. */ }
    if (!url || url.username || url.password || url.href.length > 2000) throw failure('Für Kamera ' + (index + 1) + ' eine vollständige HTTP(S)-Stream-Adresse ohne Benutzername und Passwort eingeben (maximal 2.000 Zeichen).');
    return { url: url.href, format: camera.format };
  });
}

export function createCamerasApi({ connectionStore, authorizeSettings, isLocked }) {
  let queue = Promise.resolve();
  const snapshot = () => connectionStore.get('cameras') || { revision: 0, cameras: [blankCamera(), blankCamera()] };
  return async (req, res, url) => {
    if (url.pathname !== route) return false;
    const json = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      res.end(JSON.stringify(data));
    };
    try {
      const checkLock = () => { if (isLocked()) throw failure('Dashboard ist deaktiviert.', 423); };
      checkLock();
      if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(req.headers.host || '') || ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) throw failure('Nur über das Dashboard verfügbar.', 403);
      if (!connectionStore) throw failure('Kamera-Einstellungen sind gerade nicht verfügbar.', 503);
      if (req.method === 'GET') { json(200, snapshot()); return true; }
      if (req.method !== 'POST') throw failure('Methode nicht erlaubt.', 405);
      if (req.headers.origin !== 'http://' + req.headers.host || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) throw failure('Anfrage aus fremdem Ursprung oder ohne JSON abgelehnt.', 403);
      authorizeSettings(req);
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 16000) throw failure('Kamera-Einstellungen sind zu groß.', 413);
        chunks.push(chunk);
      }
      let input;
      try { input = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw failure('Ungültige Kamera-Einstellungen.'); }
      if (!input || !Number.isSafeInteger(input.revision) || input.revision < 0) throw failure('Die Kamera-Einstellungen bitte neu laden.');
      const cameras = validateCameras(input.cameras);
      const save = queue.then(async () => {
        authorizeSettings(req);
        checkLock();
        const current = snapshot();
        if (input.revision !== current.revision) throw failure('Die Kameras wurden auf einem anderen Bildschirm geändert. Bitte neu laden.', 409);
        const next = { revision: current.revision + 1, cameras };
        await connectionStore.set('cameras', next);
        return next;
      });
      queue = save.catch(() => {});
      json(200, await save);
    } catch (error) {
      json(error.status || 503, { error: error.status ? error.message : 'Kamera-Einstellungen sind gerade nicht verfügbar.' });
    }
    return true;
  };
}
