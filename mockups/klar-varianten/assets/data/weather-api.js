const GEOCODING = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST = 'https://api.open-meteo.com/v1/forecast';
const unavailable = () => Error('Der Wetterdienst ist momentan nicht erreichbar.');
const invalid = () => Error('Der Wetterdienst hat unvollständige Daten geliefert.');
const number = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : null;
const timestamp = value => number(value, 0, 1e11) === null ? null : value * 1000;

export function weatherQuery(value) {
  const query = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  if (query && (query.length < 2 || query.length > 80 || /[\u0000-\u001f<>]/.test(query))) throw Error('Bitte einen Ort oder eine Postleitzahl mit 2 bis 80 Zeichen angeben.');
  return query;
}

async function request(url, { signal, fetchImpl }) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal?.aborted) abort(); else signal?.addEventListener('abort', abort, { once: true });
  const timeout = setTimeout(abort, 12000);
  try {
    const response = await fetchImpl(url, { signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
    if (!response.ok) throw unavailable();
    const data = await response.json();
    if (!data || data.error) throw invalid();
    return data;
  } catch (error) {
    if (signal?.aborted) throw Object.assign(Error('Abgebrochen'), { name: 'AbortError' });
    // Provider errors and URLs can contain the user's location. Do not reflect them.
    if (error.message === invalid().message) throw invalid();
    throw unavailable();
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', abort); }
}

export async function resolveWeatherLocation(value, { signal, fetchImpl = globalThis.fetch } = {}) {
  const query = weatherQuery(value);
  if (!query) throw Error('Bitte zuerst einen Wetterort in den Einstellungen speichern.');
  const terms = [...new Set([query, query.split(',')[0].trim(), query.match(/^\d{5}(?=\s)/)?.[0]].filter(Boolean))];
  for (const term of terms) {
    const url = new URL(GEOCODING);
    url.search = new URLSearchParams({ name: term, count: '5', language: 'de', format: 'json' });
    const response = await request(url, { signal, fetchImpl });
    const place = Array.isArray(response.results) && response.results.find(item => typeof item.name === 'string' && item.name && number(item.latitude, -90, 90) !== null && number(item.longitude, -180, 180) !== null);
    if (!place) continue;
    return {
      latitude: place.latitude, longitude: place.longitude,
      name: place.name.slice(0, 120),
      label: [...new Set([place.name, place.admin1, place.country].filter(v => typeof v === 'string' && v).map(v => v.slice(0, 120)))].join(', '),
    };
  }
  throw Error('Ort nicht gefunden. Bitte einen Stadtnamen oder eine Postleitzahl in den Einstellungen angeben.');
}

export function weatherCondition(code, isDay = true) {
  if (code === 0) return { condition: isDay ? 'Klarer Himmel' : 'Klare Nacht', icon: isDay ? 'sun' : 'moon' };
  if (code === 1) return { condition: 'Überwiegend klar', icon: isDay ? 'cloudSun' : 'moon' };
  if (code === 2) return { condition: 'Teilweise bewölkt', icon: isDay ? 'cloudSun' : 'cloud' };
  if (code === 3) return { condition: 'Bedeckt', icon: 'cloud' };
  if ([45, 48].includes(code)) return { condition: 'Nebel', icon: 'cloud' };
  if ([51, 53, 55].includes(code)) return { condition: 'Nieselregen', icon: 'rain' };
  if ([56, 57, 66, 67].includes(code)) return { condition: 'Gefrierender Regen', icon: 'rain' };
  if ([61, 63, 65, 80, 81, 82].includes(code)) return { condition: 'Regen', icon: 'rain' };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { condition: 'Schneefall', icon: 'snow' };
  if ([95, 96, 99].includes(code)) return { condition: 'Gewitter', icon: 'storm' };
  return { condition: 'Wetterlage unbekannt', icon: 'cloud' };
}

export function normalizeWeather(raw, location, now = Date.now()) {
  let dateFormat, timeFormat;
  try {
    dateFormat = new Intl.DateTimeFormat('sv-SE', { timeZone: raw.timezone, year: 'numeric', month: '2-digit', day: '2-digit' });
    timeFormat = new Intl.DateTimeFormat('de-DE', { timeZone: raw.timezone, hour: '2-digit', minute: '2-digit' });
  } catch { throw invalid(); }
  if (typeof raw.timezone !== 'string' || !raw.current || !Array.isArray(raw.daily?.time) || !raw.daily.time.length || !Array.isArray(raw.hourly?.time)) throw invalid();
  const temp = value => number(value, -100, 70);
  const date = dateFormat.format(now), observedAt = timestamp(raw.current.time);
  if (observedAt === null || temp(raw.current.temperature_2m) === null) throw invalid();
  const daily = raw.daily.time.map((value, i) => {
    const at = timestamp(value); if (at === null) return null;
    const sunset = timestamp(raw.daily.sunset?.[i]);
    return { date: dateFormat.format(at), high: temp(raw.daily.temperature_2m_max?.[i]), low: temp(raw.daily.temperature_2m_min?.[i]), rainAmount: number(raw.daily.precipitation_sum?.[i], 0, 10000), sunset: sunset === null ? null : timeFormat.format(sunset), ...weatherCondition(raw.daily.weather_code?.[i]) };
  }).filter(day => day && day.date >= date).slice(0, 10);
  if (!daily.length || daily[0].date !== date) throw invalid();
  // The provider reports precipitation for the preceding hour. Associate it
  // with the start of that interval so 00:00 represents today's 00:00–01:00.
  const precipitation = new Map(raw.hourly.time.map((value, i) => [timestamp(value), number(raw.hourly.precipitation?.[i], 0, 1000)]));
  const hourly = raw.hourly.time.map((value, i) => {
    const at = timestamp(value); if (at === null || dateFormat.format(at) < date || at > now + 24 * 3600000) return null;
    return { at, date: dateFormat.format(at), time: timeFormat.format(at), temperature: temp(raw.hourly.temperature_2m?.[i]), rainAmount: precipitation.get(at + 3600000) ?? null, ...weatherCondition(raw.hourly.weather_code?.[i], raw.hourly.is_day?.[i] !== 0) };
  }).filter(Boolean).sort((a, b) => a.at - b.at);
  return {
    location, timezone: raw.timezone, date, observedAt, updatedAt: now,
    temperature: temp(raw.current.temperature_2m), feelsLike: temp(raw.current.apparent_temperature),
    ...weatherCondition(raw.current.weather_code, raw.current.is_day !== 0),
    high: daily[0].high, low: daily[0].low, rainAmount: daily[0].rainAmount, sunset: daily[0].sunset,
    daily, hourly, forecast: hourly.filter(hour => hour.at >= now - 3600000).filter((_, i) => i % 2 === 0).slice(0, 6),
  };
}

export async function loadWeather(query, { signal, fetchImpl = globalThis.fetch, location, now = Date.now() } = {}) {
  const place = location || await resolveWeatherLocation(query, { signal, fetchImpl });
  const url = new URL(FORECAST);
  url.search = new URLSearchParams({
    latitude: String(place.latitude), longitude: String(place.longitude),
    current: 'temperature_2m,apparent_temperature,is_day,weather_code',
    hourly: 'temperature_2m,precipitation,weather_code,is_day',
    daily: 'temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code,sunset',
    forecast_days: '10', timezone: 'auto', timeformat: 'unixtime', temperature_unit: 'celsius', precipitation_unit: 'mm',
  });
  return normalizeWeather(await request(url, { signal, fetchImpl }), place, now);
}
