const endpoint = 'https://api.rainviewer.com/public/weather-maps.json';
const tileHost = 'https://tilecache.rainviewer.com';
const unavailable = () => Error('Das Regenradar ist momentan nicht erreichbar. Bitte erneut laden.');
// RainViewer paths now contain opaque image IDs; older responses used timestamps.
// Keep the provider path intact while allowing only a single safe path segment.
const validPath = path => typeof path === 'string' && /^\/v2\/radar\/[A-Za-z0-9_-]{1,100}$/.test(path);

export function radarLocation(location) {
  return location && Number.isFinite(location.latitude) && Math.abs(location.latitude) <= 85 && Number.isFinite(location.longitude) && Math.abs(location.longitude) <= 180
    ? [location.latitude, location.longitude] : null;
}

export function normalizeRadar(raw, now = Date.now()) {
  if (raw?.host !== tileHost || !Array.isArray(raw.radar?.past)) throw unavailable();
  const frames = [...new Map(raw.radar.past.filter(frame => Number.isSafeInteger(frame?.time) && frame.time > 0 && frame.time * 1000 <= now + 60000 && frame.time * 1000 >= now - 6 * 3600000 && validPath(frame.path))
    .map(frame => [frame.time, { time: frame.time * 1000, path: frame.path }])).values()].sort((a, b) => a.time - b.time).slice(-13);
  if (!frames.length) throw unavailable();
  // Only actual radar observations; provider forecasts are deliberately excluded.
  return frames;
}

export function radarTileUrl(frame) {
  if (!Number.isSafeInteger(frame?.time) || frame.time <= 0 || frame.time % 1000 || !validPath(frame.path)) throw unavailable();
  return `${tileHost}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`;
}

export async function loadRadar({ signal, fetchImpl = globalThis.fetch, now = Date.now() } = {}) {
  const controller = new AbortController(), abort = () => controller.abort();
  if (signal?.aborted) abort(); else signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, 12000);
  try {
    const response = await fetchImpl(endpoint, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (!response.ok) throw unavailable();
    return normalizeRadar(await response.json(), now);
  } catch {
    if (signal?.aborted) throw Object.assign(Error('Abgebrochen'), { name: 'AbortError' });
    throw unavailable();
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', abort); }
}
