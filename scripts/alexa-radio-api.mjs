import { randomUUID } from 'node:crypto';

const prefix = '/local/familie/api/alexa-radio/';
const entityId = /^media_player\.[a-z0-9_]{1,200}$/;
const deviceId = /^[a-f0-9]{32}$/;
const FRITZ_COMMAND = 'Spiele Radio Fritz vom RBB von ARD Sounds';
const FRITZ_VOLUME_LEVEL = 0.25;
const DEVICES_TEMPLATE = "{% set ns = namespace(players=[]) %}{% for item in integration_entities('alexa_devices') if item.startswith('media_player.') %}{% set ns.players = ns.players + [{'id': item, 'deviceId': device_id(item)}] %}{% endfor %}{{ ns.players | to_json }}";
const VOLUME_SET = 4, PLAY_MEDIA = 512, STOP = 4096;
const activeStates = ['playing', 'buffering', 'paused'];
const states = [...activeStates, 'idle', 'off', 'on', 'standby', 'unavailable', 'unknown'];
const MAX_COVER = 3 * 1024 * 1024;
const supports = (state, flag) => (state?.attributes?.supported_features & flag) === flag;
const text = (value, limit = 180) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const level = value => Number.isFinite(value) && value >= 0 && value <= 1;
const fail = (message, status = 400) => Object.assign(Error(message), { status });
const send = (res, status, value) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(value));
};

async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2048) throw fail('Anfrage zu groß.', 413);
    chunks.push(chunk);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error();
    return value;
  } catch { throw fail('Ungültige Anfrage.'); }
}

async function readCover(response) {
  if (Number(response.headers.get('content-length')) > MAX_COVER) {
    await response.body?.cancel();
    throw Error();
  }
  const chunks = []; let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > MAX_COVER) throw Error();
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  const ascii = (start, end) => bytes.toString('ascii', start, end);
  const mime = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? 'image/jpeg'
    : bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? 'image/png'
    : ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP' ? 'image/webp'
    : ['GIF87a', 'GIF89a'].includes(ascii(0, 6)) ? 'image/gif'
    : ascii(4, 8) === 'ftyp' && ['avif', 'avis'].includes(ascii(8, 12)) ? 'image/avif' : '';
  if (!mime) throw Error();
  return { bytes, mime };
}

export function createAlexaRadioApi({ connectionStore, authorizeSettings, isLocked, fetchImpl = globalThis.fetch, supervisorToken = '' }) {
  let busy = false, cover = null;
  const cached = new Map();
  function config() {
    const value = connectionStore?.get('alexa-radio');
    return {
      entity: entityId.test(value?.entity || '') ? value.entity : '',
      volumeEntity: entityId.test(value?.volumeEntity || '') ? value.volumeEntity : '',
      integration: value?.integration === 'alexa_media' ? 'alexa_media' : 'alexa_devices',
      deviceId: deviceId.test(value?.deviceId || '') ? value.deviceId : '',
      showVolume: value?.showVolume !== false
    };
  }
  const guard = () => { if (isLocked()) throw fail('Dashboard ist deaktiviert.', 423); };
  async function haResponse(route, data) {
    if (!supervisorToken) throw fail('Die Mediensteuerung ist nur im Home-Assistant-Add-on verfügbar.', 503);
    return fetchImpl('http://supervisor/core/api/' + route, {
      method: data === undefined ? 'GET' : 'POST', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000),
      headers: { Authorization: 'Bearer ' + supervisorToken, ...(data === undefined ? {} : { 'Content-Type': 'application/json' }) },
      ...(data === undefined ? {} : { body: JSON.stringify(data) })
    });
  }
  async function ha(route, data) {
    try {
      const response = await haResponse(route, data);
      if (response.status === 404 && route.startsWith('states/')) { await response.body?.cancel(); return null; }
      if (!response.ok) { await response.body?.cancel(); throw Error(); }
      if (route === 'template') return JSON.parse(await response.text());
      if (data !== undefined) { await response.body?.cancel(); return; }
      return await response.json();
    } catch (error) {
      if (error.status === 503) throw error;
      throw fail('Home Assistant konnte die Medienanfrage nicht ausführen.', 502);
    }
  }
  function state(entity, fresh = false) {
    if (!entity) return Promise.resolve(null);
    const entry = cached.get(entity);
    if (!fresh && entry && entry.until > Date.now()) return entry.request;
    if (cached.size >= 4 && !cached.has(entity)) cached.delete(cached.keys().next().value);
    const request = ha('states/' + entity);
    const next = { request, until: Date.now() + 4000 };
    cached.set(entity, next);
    void request.catch(() => { if (cached.get(entity) === next) cached.delete(entity); });
    return request;
  }
  const volumeTarget = value => value.volumeEntity || value.entity;
  const available = value => states.includes(value?.state) && !['unavailable', 'unknown'].includes(value.state);
  const radioReady = (value, player) => value.integration === 'alexa_devices' ? !!value.deviceId : supports(player, PLAY_MEDIA);
  const sameConfig = settings => JSON.stringify(config()) === JSON.stringify(settings);
  function updateCover(entity, picture) {
    if (!picture) { cover = null; return ''; }
    // Home Assistant supplies the image through its own media player endpoint.
    // The original picture URL and short-lived image token stay server-side.
    if (cover?.entity !== entity || cover.picture !== picture) cover = { entity, picture, id: randomUUID(), until: 0, request: null };
    return cover.id;
  }
  async function status(settings) {
    const { entity } = settings, volumeEntity = volumeTarget(settings);
    const [player, volume] = await Promise.all([state(entity), volumeEntity === entity ? Promise.resolve(null) : state(volumeEntity).catch(() => null)]);
    if (!sameConfig(settings)) throw fail('Die Player-Einstellungen wurden geändert. Bitte erneut versuchen.', 409);
    const output = volumeEntity === entity ? player : volume;
    const attrs = player?.attributes;
    const stateName = states.includes(player?.state) ? player.state : entity ? 'unavailable' : 'unknown';
    const playing = ['playing', 'buffering'].includes(stateName);
    const showMedia = activeStates.includes(stateName) || stateName === 'on';
    const title = showMedia ? text(attrs?.media_title) : '';
    const artist = showMedia ? text(attrs?.media_artist) : '';
    const album = showMedia ? text(attrs?.media_album_name) : '';
    const picture = showMedia ? text(attrs?.entity_picture, 4096) : '';
    const channel = showMedia ? text(attrs?.media_channel) : '';
    const station = [channel, title, artist, album].some(value => /\b(?:radio fritz|fritz\s*(?:vom\s*)?rbb|rbb\s+fritz)\b|^fritz$/i.test(value));
    return {
      configured: !!entity, available: available(player), state: stateName, playing,
      title, artist, album, channel, station, coverId: updateCover(entity, picture),
      canStop: available(player) && (supports(player, STOP) || radioReady(settings, player)),
      radioReady: radioReady(settings, player),
      volume: level(output?.attributes?.volume_level) ? output.attributes.volume_level : null,
      canSetVolume: settings.showVolume && available(output) && supports(output, VOLUME_SET)
    };
  }
  function coverImage(item) {
    if (item.request && item.until > Date.now()) return item.request;
    item.until = Date.now() + 30000;
    item.request = (async () => {
      const response = await haResponse('media_player_proxy/' + item.entity);
      if (!response.ok) { await response.body?.cancel(); throw Error(); }
      return readCover(response);
    })();
    return item.request;
  }

  return async (req, res, url) => {
    if (!url.pathname.startsWith(prefix)) return false;
    const route = url.pathname.slice(prefix.length);
    try {
      guard();
      if (!/^(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(req.headers.host || '') || ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) throw fail('Nur über das Dashboard verfügbar.', 403);
      if (req.method === 'POST' && (req.headers.origin !== 'http://' + req.headers.host || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))) throw fail('Anfrage aus fremdem Ursprung oder ohne JSON abgelehnt.', 403);
      if (route === 'status' && req.method === 'GET') {
        const result = await status(config());
        guard(); send(res, 200, result);
      } else if (route.startsWith('cover/') && req.method === 'GET') {
        const item = cover;
        if (!item || route !== 'cover/' + item.id || config().entity !== item.entity) throw fail('Kein Cover verfügbar.', 404);
        const image = await coverImage(item).catch(() => null);
        guard();
        if (!image || config().entity !== item.entity || cover !== item) throw fail('Kein Cover verfügbar.', 404);
        res.writeHead(200, { 'Content-Type': image.mime, 'Content-Length': image.bytes.length, 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff' });
        res.end(image.bytes);
      } else if (route === 'config' && req.method === 'GET') {
        authorizeSettings(req);
        const [allPlayers, alexaDevices] = await Promise.all([ha('states'), ha('template', { template: DEVICES_TEMPLATE }).catch(() => null)]);
        guard(); authorizeSettings(req);
        if (!Array.isArray(allPlayers)) throw fail('Media Player konnten nicht geladen werden.', 502);
        const devices = new Map((Array.isArray(alexaDevices) ? alexaDevices : []).filter(item => entityId.test(item?.id || '') && deviceId.test(item?.deviceId || '')).map(item => [item.id, item.deviceId]));
        const players = allPlayers.filter(item => entityId.test(item?.entity_id || '')).map(item => ({ id: item.entity_id, name: text(item.attributes?.friendly_name) || item.entity_id, deviceId: devices.get(item.entity_id) || '', volume: supports(item, VOLUME_SET) })).sort((a, b) => a.name.localeCompare(b.name, 'de'));
        send(res, 200, { ...config(), players });
      } else if (route === 'config' && req.method === 'POST') {
        authorizeSettings(req);
        const input = await readBody(req);
        if (Object.keys(input).length !== 5 || ![input.entity, input.volumeEntity].every(id => typeof id === 'string' && (!id || entityId.test(id))) || !['alexa_devices', 'alexa_media'].includes(input.integration) || typeof input.deviceId !== 'string' || input.deviceId && !deviceId.test(input.deviceId) || typeof input.showVolume !== 'boolean' || !input.entity && (input.volumeEntity || input.deviceId)) throw fail('Bitte Media Player und Alexa-Geräte-ID prüfen.');
        if (!connectionStore) throw fail('Die Einstellung kann momentan nicht gespeichert werden.', 503);
        if (input.entity) {
          const [player, volume] = await Promise.all([state(input.entity, true), input.volumeEntity && input.volumeEntity !== input.entity ? state(input.volumeEntity, true) : Promise.resolve(null)]);
          if (!player) throw fail('Den Media Player in Home Assistant prüfen.', 422);
          if (input.volumeEntity && !supports(input.volumeEntity === input.entity ? player : volume, VOLUME_SET)) throw fail('Die gewählte Lautstärke-Entität unterstützt keine Lautstärkeregelung.', 422);
        }
        guard(); authorizeSettings(req);
        await connectionStore.set('alexa-radio', { ...input });
        cover = null; cached.clear();
        send(res, 200, config());
      } else if (route === 'control' && req.method === 'POST') {
        const input = await readBody(req);
        const { action } = input;
        if (action === 'volume' ? Object.keys(input).length !== 2 || !level(input.level) : Object.keys(input).length !== 1 || !['stop', 'fritz'].includes(action)) throw fail('Unbekannte Medienaktion.');
        if (busy) throw fail('Eine Alexa-Aktion wird noch ausgeführt.', 409);
        const settings = config(), { entity, integration, deviceId: alexaDevice } = settings, volumeEntity = volumeTarget(settings);
        if (!entity) throw fail('Wähle zuerst einen Media Player in den Einstellungen.', 409);
        busy = true;
        try {
          const player = await state(action === 'volume' ? volumeEntity : entity, true);
          if (!available(player)) throw fail('Der Media Player ist gerade nicht verfügbar.', 503);
          const command = (domain, name, data) => {
            guard();
            if (!sameConfig(settings)) throw fail('Die Player-Einstellungen wurden geändert. Bitte erneut versuchen.', 409);
            return ha('services/' + domain + '/' + name, data);
          };
          const media = (name, data = {}, target = entity) => command('media_player', name, { entity_id: target, ...data });
          const requireVoice = () => {
            if (!radioReady(settings, player)) throw fail(integration === 'alexa_devices' ? 'Trage die Alexa-Geräte-ID in den Einstellungen ein.' : 'Der gewählte Media Player unterstützt keine Alexa-Wiedergabebefehle.', 409);
          };
          const voice = message => {
            requireVoice();
            return integration === 'alexa_devices'
              ? command('alexa_devices', 'send_text_command', { device_id: alexaDevice, text_command: message })
              : media('play_media', { media_content_type: 'custom', media_content_id: message });
          };
          if (action === 'volume') {
            if (!settings.showVolume || !supports(player, VOLUME_SET)) throw fail('Die Lautstärke lässt sich hier nicht einstellen.', 409);
            await media('volume_set', { volume_level: input.level }, volumeEntity);
          } else if (action === 'stop') {
            if (!supports(player, STOP)) await voice('Stopp');
            else {
              try { await media('media_stop'); }
              catch (error) { if (error.status !== 502 || !radioReady(settings, player)) throw error; await voice('Stopp'); }
            }
          } else {
            requireVoice();
            try {
              const output = volumeEntity === entity ? player : await state(volumeEntity, true);
              if (!available(output)) throw fail('Die Lautstärke-Entität des Echo ist gerade nicht verfügbar.', 503);
              if (!supports(output, VOLUME_SET)) throw fail('Wähle unter „Lautstärke des Echo“ eine Home-Assistant-Entität mit Lautstärkeregelung.', 409);
              await media('volume_set', { volume_level: FRITZ_VOLUME_LEVEL }, volumeEntity);
            } catch (error) {
              if (error.status !== 502) throw error;
              throw fail('Home Assistant konnte die Lautstärke des Echo nicht auf 25 % stellen. Radio Fritz wurde nicht gestartet.', 502);
            }
            await voice(FRITZ_COMMAND);
          }
          send(res, 200, { action });
        } finally { busy = false; cached.clear(); }
      } else throw fail('Aktion oder Methode nicht verfügbar.', 404);
    } catch (error) { send(res, error.status || 503, { error: error.status ? error.message : 'Die Alexa-Steuerung ist gerade nicht verfügbar.' }); }
    return true;
  };
}
