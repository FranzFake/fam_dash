const prefix = '/local/familie/api/alexa-radio/';
const speakerId = /^media_player\.[a-z0-9_]{1,200}$/;
const FRITZ_STREAM = 'https://dispatcher.rndfnk.com/rbb/fritz/live/mp3/mid';
// Home Assistant MediaPlayerEntityFeature values.
const VOLUME_SET = 4, PLAY_MEDIA = 512, STOP = 4096, PLAY = 16384;
const required = PLAY_MEDIA | STOP;
const supports = (state, flags) => (state?.attributes?.supported_features & flags) === flags;
const fail = (message, status = 400) => Object.assign(Error(message), { status });
const send = (res, status, value) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(value));
};

async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024) throw fail('Anfrage zu groß.', 413);
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error();
    return value;
  } catch { throw fail('Ungültige Anfrage.'); }
}

export function createAlexaRadioApi({ connectionStore, authorizeSettings, isLocked, fetchImpl = globalThis.fetch, supervisorToken = '' }) {
  let busy = false, cached = null;
  const config = () => connectionStore?.get('alexa-radio') || { entity: '', volumeEntity: '' };
  const guard = () => { if (isLocked()) throw fail('Dashboard ist deaktiviert.', 423); };
  async function ha(route, data) {
    if (!supervisorToken) throw fail('Die Radio-Steuerung ist nur im Home-Assistant-Add-on verfügbar.', 503);
    try {
      const response = await fetchImpl('http://supervisor/core/api/' + route, {
        method: data ? 'POST' : 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(6000),
        headers: { Authorization: 'Bearer ' + supervisorToken, ...(data ? { 'Content-Type': 'application/json' } : {}) },
        ...(data ? { body: JSON.stringify(data) } : {})
      });
      if (response.status === 404 && route.startsWith('states/')) return null;
      if (!response.ok) throw Error();
      if (data) { await response.body?.cancel(); return; }
      return await response.json();
    } catch { throw fail('Home Assistant konnte die Medienaktion nicht ausführen.', 502); }
  }
  async function state(entity, fresh = false) {
    if (!speakerId.test(entity)) return null;
    if (!fresh && cached?.entity === entity && cached.until > Date.now()) return cached.value;
    const value = await ha('states/' + entity);
    cached = { entity, value, until: Date.now() + 8000 };
    return value;
  }
  function status(entity, value) {
    const available = supports(value, required) && !['unavailable', 'unknown', null, undefined].includes(value?.state);
    return { configured: !!entity, available, playing: available && ['playing', 'buffering'].includes(value.state) };
  }

  return async (req, res, url) => {
    if (!url.pathname.startsWith(prefix)) return false;
    const route = url.pathname.slice(prefix.length);
    try {
      guard();
      if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(req.headers.host || '') || ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) throw fail('Nur über das Dashboard verfügbar.', 403);
      if (req.method === 'POST' && (req.headers.origin !== 'http://' + req.headers.host || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))) throw fail('Anfrage aus fremdem Ursprung oder ohne JSON abgelehnt.', 403);
      if (route === 'status' && req.method === 'GET') {
        const { entity } = config();
        send(res, 200, status(entity, entity ? await state(entity) : null));
      } else if (route === 'config' && req.method === 'GET') {
        authorizeSettings(req);
        const { entity, volumeEntity } = config();
        if (!supervisorToken) throw fail('Media Player lassen sich im Home-Assistant-Add-on auswählen.', 503);
        const states = await ha('states');
        if (!Array.isArray(states)) throw fail('Media Player konnten nicht geladen werden.', 502);
        const options = flags => states.filter(value => speakerId.test(value?.entity_id || '') && supports(value, flags))
          .map(value => ({ id: value.entity_id, name: typeof value.attributes?.friendly_name === 'string' ? value.attributes.friendly_name.slice(0, 200) : value.entity_id }))
          .sort((a, b) => a.name.localeCompare(b.name, 'de'));
        send(res, 200, { entity, volumeEntity, players: options(required), volumes: options(VOLUME_SET) });
      } else if (route === 'config' && req.method === 'POST') {
        authorizeSettings(req);
        const input = await readBody(req);
        if (Object.keys(input).length !== 2 || ![input.entity, input.volumeEntity].every(id => typeof id === 'string' && (!id || speakerId.test(id))) || !input.entity && input.volumeEntity) throw fail('Bitte gültige Media Player auswählen.');
        if (!connectionStore) throw fail('Die Einstellung kann momentan nicht gespeichert werden.', 503);
        if (input.entity) {
          const player = await state(input.entity, true);
          if (!supports(player, required)) throw fail('Der gewählte Player unterstützt Medienstart und Stopp nicht.', 422);
          const volume = !input.volumeEntity || input.volumeEntity === input.entity ? player : await state(input.volumeEntity, true);
          if (!supports(volume, VOLUME_SET)) throw fail('Wähle eine Entität, die die Lautstärke des Echo einstellen kann.', 422);
        }
        guard(); authorizeSettings(req);
        await connectionStore.set('alexa-radio', { entity: input.entity, volumeEntity: input.volumeEntity });
        cached = null;
        send(res, 200, { entity: input.entity, volumeEntity: input.volumeEntity });
      } else if (route === 'control' && req.method === 'POST') {
        const input = await readBody(req);
        if (Object.keys(input).length !== 1 || !['toggle', 'fritz'].includes(input.action)) throw fail('Unbekannte Medienaktion.');
        if (busy) throw fail('Eine Alexa-Aktion wird noch ausgeführt.', 409);
        const { entity, volumeEntity } = config();
        if (!entity) throw fail('Wähle zuerst einen Media Player für den Echo aus.', 409);
        busy = true;
        try {
          const value = await state(entity, true), current = status(entity, value);
          if (!current.available) throw fail('Der Media Player ist gerade nicht verfügbar.', 503);
          const command = (action, data = {}, target = entity) => {
            guard();
            const latest = config();
            if (latest.entity !== entity || latest.volumeEntity !== volumeEntity) throw fail('Die Player-Einstellung wurde geändert. Bitte erneut versuchen.', 409);
            return ha('services/media_player/' + action, { entity_id: target, ...data });
          };
          let action = 'fritz';
          if (input.action === 'toggle' && current.playing) { await command('media_stop'); action = 'stop'; }
          else if (input.action === 'toggle' && value.state === 'paused' && supports(value, PLAY)) { await command('media_play'); action = 'resume'; }
          else {
            try { await command('volume_set', { volume_level: 0.25 }, volumeEntity || entity); }
            catch (error) { if (error.status !== 502) throw error; throw fail('Die Lautstärke des Echo konnte nicht auf 25 % gesetzt werden.', 502); }
            try { await command('play_media', { media_content_type: 'music', media_content_id: FRITZ_STREAM }); }
            catch (error) { if (error.status !== 502) throw error; throw fail('Der ARD-Livestream konnte nicht gestartet werden. Prüfe, ob der gewählte Media Player direkte Audio-URLs abspielen kann.', 502); }
          }
          send(res, 200, { action });
        } finally { busy = false; cached = null; }
      } else throw fail('Aktion oder Methode nicht verfügbar.', 404);
    } catch (error) { send(res, error.status || 503, { error: error.status ? error.message : 'Die Alexa-Steuerung ist gerade nicht verfügbar.' }); }
    return true;
  };
}
