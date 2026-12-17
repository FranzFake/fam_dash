import test from 'node:test';
import assert from 'node:assert/strict';
import { loadWeather, normalizeWeather, resolveWeatherLocation, weatherCondition } from '../mockups/klar-varianten/assets/data/weather-api.js';
import { createWeatherFeed } from '../mockups/klar-varianten/assets/data/weather.js';
import { weatherChart, weatherCurrent, weatherDetails, rainForecast } from '../mockups/klar-varianten/assets/weather-view.js';

const now = Date.UTC(2099, 0, 5, 10, 30);
const place = { name: 'Musterort', label: 'Musterort, Beispielregion', latitude: 50, longitude: 10 };
const fixture = () => ({
  timezone: 'Europe/Berlin',
  current: { time: now / 1000, temperature_2m: 0, apparent_temperature: -3.5, weather_code: 73, is_day: 1 },
  daily: {
    time: Array.from({ length: 10 }, (_, i) => Date.UTC(2099, 0, 4 + i, 23) / 1000),
    temperature_2m_max: Array(10).fill(4), temperature_2m_min: Array(10).fill(-2),
    precipitation_probability_max: Array(10).fill(70), weather_code: Array(10).fill(73),
    sunset: Array.from({ length: 10 }, (_, i) => Date.UTC(2099, 0, 5 + i, 16) / 1000),
  },
  hourly: {
    time: Array.from({ length: 72 }, (_, i) => Date.UTC(2099, 0, 4, 23 + i) / 1000),
    temperature_2m: Array(72).fill(0), precipitation_probability: Array(72).fill(60),
    weather_code: Array(72).fill(0), is_day: Array(72).fill(0),
  },
});
const data = () => normalizeWeather(fixture(), place, now);
const state = () => ({ query: 'Musterort', data: data(), updatedAt: now, loading: false, error: '' });

test('saved weather query resolves coordinates and loads a keyless ten-day metric forecast', async () => {
  const calls = [];
  const result = await loadWeather('  Musterort  ', { now, fetchImpl: async (url, options) => {
    calls.push({ url: new URL(url), options });
    return Response.json(calls.length === 1 ? { results: [{ ...place, admin1: 'Beispielregion', country: 'Beispielland' }] } : fixture());
  } });
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url.hostname, 'geocoding-api.open-meteo.com');
  assert.equal(calls[0].url.searchParams.get('name'), 'Musterort');
  assert.equal(calls[1].url.hostname, 'api.open-meteo.com');
  assert.equal(calls[1].url.searchParams.get('latitude'), '50');
  assert.equal(calls[1].url.searchParams.get('longitude'), '10');
  assert.equal(calls[1].url.searchParams.get('forecast_days'), '10');
  assert.equal(calls[1].url.searchParams.get('temperature_unit'), 'celsius');
  assert.equal(calls[1].url.searchParams.has('apikey'), false);
  calls.forEach(call => { assert.equal(call.options.credentials, 'omit'); assert.equal(call.options.referrerPolicy, 'no-referrer'); });
  assert.equal(result.temperature, 0); assert.equal(result.daily.length, 10);
  assert.equal(result.daily[0].date, '2099-01-05'); assert.equal(result.sunset, '17:00');
  assert.equal(result.forecast.length, 6); assert.equal(result.forecast[0].time, '11:00');
  assert.equal(result.forecast[0].icon, 'moon'); assert.equal(result.icon, 'snow');
});

test('unknown places, provider errors and aborted requests do not fabricate weather or reflect upstream details', async () => {
  await assert.rejects(resolveWeatherLocation('', { fetchImpl: () => assert.fail() }), /Wetterort/);
  await assert.rejects(resolveWeatherLocation('Musterort', { fetchImpl: async () => Response.json({}) }), /Ort nicht gefunden/);
  await assert.rejects(resolveWeatherLocation('<invalid>', { fetchImpl: () => assert.fail() }), /2 bis 80/);
  await assert.rejects(loadWeather('Musterort', { fetchImpl: async () => { throw Error('private-provider-detail'); } }), error => !error.message.includes('private-provider-detail') && error.message.includes('nicht erreichbar'));
  await assert.rejects(loadWeather('Musterort', { location: place, fetchImpl: async () => Response.json({ error: true, reason: 'private-provider-detail' }) }), /unvollständige Daten/);
  const controller = new AbortController(); controller.abort();
  await assert.rejects(loadWeather('Musterort', { signal: controller.signal, fetchImpl: async (url, options) => { options.signal.throwIfAborted(); } }), { name: 'AbortError' });
});

test('missing readings stay unknown, zero remains a reading, and graph gaps never become zero-temperature forecasts', () => {
  const raw = fixture();
  raw.daily.temperature_2m_max[1] = null; raw.daily.precipitation_probability_max[1] = null;
  raw.hourly.precipitation_probability[11] = null;
  const normalized = normalizeWeather(raw, place, now);
  assert.equal(normalized.temperature, 0); assert.equal(normalized.daily[1].high, null);
  assert.equal(normalized.daily[1].rain, null); assert.equal(normalized.forecast[0].rain, null);
  const html = weatherChart(true, { ...state(), data: normalized });
  assert.equal((html.match(/class="weather-chart-high"/g) || []).length, 2);
  assert.equal((html.match(/class="weather-chart-bar"/g) || []).length, 9);
  assert.ok(!/NaN|undefined|Beispieldaten/.test(html));
  assert.equal(weatherCondition(95).icon, 'storm'); assert.equal(weatherCondition(0, false).icon, 'moon');
});

test('epoch-based hourly data preserves daylight-saving transitions and weather-local dates', () => {
  const raw = fixture(), current = Date.parse('2099-03-29T00:30:00Z');
  raw.current.time = current / 1000;
  raw.daily.time = [Date.parse('2099-03-28T23:00:00Z') / 1000];
  raw.hourly.time = [Date.parse('2099-03-29T00:00:00Z') / 1000, Date.parse('2099-03-29T01:00:00Z') / 1000];
  const result = normalizeWeather(raw, place, current);
  assert.equal(result.date, '2099-03-29');
  assert.deepEqual(result.hourly.map(hour => hour.time), ['01:00', '03:00']);
  assert.equal(result.hourly[1].at - result.hourly[0].at, 3600000);
});

test('weather feed shares requests, caches for fifteen minutes, retains explicit stale data and recovers', async () => {
  let time = now, count = 0, offline = false;
  const feed = createWeatherFeed({ now: () => time, fetchWeather: async (query, options) => {
    count++; if (offline) throw Error('Wetterdienst nicht erreichbar');
    if (count > 1) assert.equal(options.location, place);
    return { ...data(), updatedAt: time };
  } });
  await feed.load(''); assert.equal(count, 0); assert.equal(feed.state.data, null);
  await Promise.all([feed.load('Musterort'), feed.load('Musterort')]); assert.equal(count, 1);
  time += 14 * 60000; await feed.load('Musterort'); assert.equal(count, 1);
  time += 60000; offline = true; await feed.load('Musterort'); assert.equal(count, 2);
  assert.ok(feed.state.data); assert.match(feed.state.error, /nicht erreichbar/);
  assert.match(weatherCurrent(feed.state), /Veraltet/);
  await feed.load('Musterort'); assert.equal(count, 2);
  time += 60000; offline = false; await feed.load('Musterort'); assert.equal(count, 3);
  assert.equal(feed.state.error, '');
});

test('a location change clears the old place immediately and ignores delayed answers even if abort is ignored', async () => {
  let finish;
  const feed = createWeatherFeed({ now: () => now, fetchWeather: query => query === 'Alter Ort' ? new Promise(resolve => { finish = resolve; }) : Promise.resolve({ ...data(), location: { ...place, name: 'Neuer Ort' } }) });
  const old = feed.load('Alter Ort'); await Promise.resolve();
  const next = feed.load('Neuer Ort'); assert.equal(feed.state.data, null); await next;
  finish({ ...data(), location: { ...place, name: 'Alter Ort' } }); await old;
  assert.equal(feed.state.data.location.name, 'Neuer Ort');
  await feed.load(''); assert.equal(feed.state.data, null); assert.equal(feed.state.loading, false);
});

test('midnight forces new daily data before the regular cache expires', async () => {
  let time = Date.parse('2099-01-05T22:59:00Z'), calls = 0;
  const feed = createWeatherFeed({ now: () => time, fetchWeather: async () => { calls++; return { ...data(), updatedAt: time }; } });
  await feed.load('Musterort'); time += 2 * 60000; await feed.load('Musterort'); assert.equal(calls, 2);
});

test('empty, failed and malicious location states render safely with attribution and no example values', () => {
  assert.match(weatherChart(false, { query: '', data: null, loading: false, error: '' }), /Wetterort einstellen/);
  assert.match(weatherChart(false, { query: 'Musterort', data: null, loading: true, error: '' }), /werden geladen/);
  const s = state(); s.data.location = { ...place, name: '<img src=x onerror=alert(1)>', label: '"><script>bad()</script>' };
  assert.ok(!weatherCurrent(s).includes('<script>')); assert.ok(!weatherCurrent(s).includes('<img'));
  const dialog = weatherDetails(s);
  assert.match(dialog, /Open-Meteo/); assert.match(dialog, /GeoNames/); assert.ok(!dialog.includes('Beispieldaten'));
  assert.ok(!/NaN|undefined/.test(rainForecast(s) + dialog));
});
