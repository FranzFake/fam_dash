import test from 'node:test';
import assert from 'node:assert/strict';
import { loadWeather, normalizeWeather, resolveWeatherLocation, weatherCondition } from '../mockups/klar-varianten/assets/data/weather-api.js';
import { createWeatherFeed } from '../mockups/klar-varianten/assets/data/weather.js';
import { weatherChart, weatherCurrent, weatherDetails, weatherDayChart, rainForecast } from '../mockups/klar-varianten/assets/weather-view.js';

const now = Date.UTC(2099, 0, 5, 10, 30);
const place = { name: 'Musterort', label: 'Musterort, Beispielregion', latitude: 50, longitude: 10 };
const fixture = () => ({
  timezone: 'Europe/Berlin',
  current: { time: now / 1000, temperature_2m: 0, apparent_temperature: -3.5, weather_code: 73, is_day: 1 },
  daily: {
    time: Array.from({ length: 10 }, (_, i) => Date.UTC(2099, 0, 4 + i, 23) / 1000),
    temperature_2m_max: Array(10).fill(4), temperature_2m_min: Array(10).fill(-2),
    precipitation_probability_max: Array(10).fill(70), precipitation_sum: Array(10).fill(9.6), weather_code: Array(10).fill(73),
    sunset: Array.from({ length: 10 }, (_, i) => Date.UTC(2099, 0, 5 + i, 16) / 1000),
  },
  hourly: {
    time: Array.from({ length: 72 }, (_, i) => Date.UTC(2099, 0, 4, 23 + i) / 1000),
    temperature_2m: Array(72).fill(0), precipitation_probability: Array(72).fill(60), precipitation: Array(72).fill(.4),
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
  assert.equal(calls[1].url.searchParams.get('precipitation_unit'), 'mm');
  assert.ok(calls[1].url.searchParams.get('hourly').split(',').includes('precipitation'));
  assert.ok(calls[1].url.searchParams.get('daily').split(',').includes('precipitation_sum'));
  assert.doesNotMatch(calls[1].url.searchParams.get('hourly') + calls[1].url.searchParams.get('daily'), /probability/);
  assert.equal(calls[1].url.searchParams.has('apikey'), false);
  calls.forEach(call => { assert.equal(call.options.credentials, 'omit'); assert.equal(call.options.referrerPolicy, 'no-referrer'); });
  assert.equal(result.temperature, 0); assert.equal(result.daily.length, 10);
  assert.equal(result.rainAmount, 9.6); assert.equal(result.daily[0].rainAmount, 9.6);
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
  raw.daily.temperature_2m_max[1] = null; raw.daily.precipitation_sum[1] = null;
  raw.hourly.precipitation[12] = null;
  const normalized = normalizeWeather(raw, place, now);
  assert.equal(normalized.temperature, 0); assert.equal(normalized.daily[1].high, null);
  assert.equal(normalized.daily[1].rainAmount, null); assert.equal(normalized.forecast[0].rainAmount, null);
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

test('hourly data retains the entire local day and uses rain amounts regardless of probabilities', () => {
  const raw = fixture();
  [0, .6, null, -1, '2'].forEach((amount, i) => { raw.hourly.precipitation[i + 1] = amount; });
  raw.hourly.precipitation[0] = 12; // Previous day's 23:00–00:00 must not become today's first bar.
  raw.hourly.precipitation[24] = 1.2; // Today's 23:00–24:00 is reported at tomorrow's midnight.
  const result = normalizeWeather(raw, place, now), hours = result.hourly.filter(hour => hour.date === result.date);
  assert.equal(hours.length, 24);
  assert.equal(hours[0].time, '00:00'); assert.equal(hours.at(-1).time, '23:00');
  assert.deepEqual(hours.slice(0, 5).map(hour => hour.rainAmount), [0, .6, null, null, null]);
  assert.equal(hours[1].rain, undefined);
  assert.equal(hours.at(-1).rainAmount, 1.2);
  assert.equal(result.forecast[0].time, '11:00');
  assert.equal(result.forecast[0].rainAmount, .4);
});

test('ten-day bars show daily millimetre totals with proportional heights and preserve decimals and zero', t => {
  t.mock.method(Date, 'now', () => now);
  const raw = fixture();raw.daily.precipitation_sum = [0,2,8,null,null,null,null,null,null,null];
  const s = {...state(),data:normalizeWeather(raw,place,now)}, html = weatherChart(true,s);
  const heights = [...html.matchAll(/<rect class="weather-chart-bar"[^>]*height="([^"]+)"/g)].map(match => Number(match[1]));
  assert.deepEqual(heights,[0,28,112]);
  assert.match(html,/>10 mm<\/text>/);assert.match(html,/0 mm Regenmenge/);assert.match(html,/8 mm Regenmenge/);
  assert.match(html,/tägliche Regenmenge in Millimetern/);assert.match(html,/Regenmenge mm/);
  assert.doesNotMatch(html,/Regenwahrscheinlichkeit|Regen %|>100%<|>0%<|NaN|Infinity|undefined/);
  raw.daily.precipitation_sum = [0,.35,126.75,null,-1,'2',NaN,Infinity,10001,undefined];
  const normalized = normalizeWeather(raw,place,now);
  assert.deepEqual(normalized.daily.map(day => day.rainAmount),[0,.35,126.75,null,null,null,null,null,null,null]);
  const decimalHtml = weatherChart(false,{...s,data:normalized});
  assert.match(decimalHtml,/0,35 mm Regenmenge/);assert.match(decimalHtml,/126,75 mm Regenmenge/);assert.match(decimalHtml,/>200 mm<\/text>/);
});

test('rain charts and the header widget use at least a two-millimetre scale and still expand for heavier rain', t => {
  t.mock.method(Date, 'now', () => now);
  for (const [amount, scale, fraction] of [[0, 2, 0], [.1, 2, .05], [1.9, 2, .95], [2, 2, 1], [2.1, 5, .42], [12, 20, .6]]) {
    const raw = fixture();
    raw.daily.precipitation_sum.fill(amount);
    raw.hourly.precipitation.fill(amount);
    const s = {...state(), data:normalizeWeather(raw, place, now)};
    for (const [html, plotHeight] of [[weatherChart(false, s), 32], [weatherChart(true, s), 140], [weatherDayChart(s), 158]]) {
      assert.ok(html.includes(`>${scale} mm</text>`), `visible scale for ${amount} mm`);
      const bars = [...html.matchAll(/<rect class="weather-chart-bar"[^>]*height="([^"]+)"/g)];
      assert.ok(bars.length > 0);
      for (const bar of bars) assert.ok(Math.abs(Number(bar[1]) / plotHeight - fraction) < 1e-10, `proportional bar for ${amount} mm`);
    }
    const widgetBars = [...rainForecast(s).matchAll(/style="height:([^"%]+)%"/g)];
    assert.equal(widgetBars.length, 12);
    for (const bar of widgetBars) assert.ok(Math.abs(Number(bar[1]) / 100 - fraction) < 1e-10, `header bar for ${amount} mm`);
  }
});

test('the rain widget shows today’s total and upcoming hourly amounts, independently of probabilities', t => {
  t.mock.method(Date,'now',() => now);
  const raw = fixture();raw.hourly.precipitation.fill(0);raw.hourly.precipitation[14] = 1.25;raw.daily.precipitation_sum[0] = 1.25;
  const s = {...state(),data:normalizeWeather(raw,place,now)}, html = rainForecast(s);
  assert.match(html,/<strong>1,25 mm<\/strong>/);assert.match(html,/Regen ab 13:00/);assert.match(html,/13:00 Uhr: 1,25 mm/);
  assert.equal((html.match(/<i title=/g) || []).length,12);
  assert.match(html,/height:0%/);assert.match(html,/height:62.5%/);
  assert.doesNotMatch(html,/Regenwahrscheinlichkeit|Regenrisiko|70%|60%/);
  raw.daily.precipitation_probability_max.fill(0);raw.hourly.precipitation_probability.fill(0);
  const unchanged = {...s,data:normalizeWeather(raw,place,now)};
  assert.equal(rainForecast(unchanged),html);
  assert.equal(weatherChart(false,unchanged),weatherChart(false,s));
  assert.equal(weatherDayChart(unchanged),weatherDayChart(s));
});

test('missing rain amounts never fall back to percentages or imply dry weather', t => {
  t.mock.method(Date,'now',() => now);
  const raw = fixture();delete raw.daily.precipitation_sum;delete raw.hourly.precipitation;
  const s = {...state(),data:normalizeWeather(raw,place,now)};
  assert.equal(s.data.rainAmount,null);assert.ok(s.data.hourly.every(hour => hour.rainAmount === null));
  assert.equal((weatherChart(false,s).match(/class="weather-chart-bar"/g) || []).length,0);
  assert.equal((weatherDayChart(s).match(/class="weather-chart-bar"/g) || []).length,0);
  const html = rainForecast(s);
  assert.match(html,/<strong>– mm<\/strong>/);assert.match(html,/Prognose unvollständig/);
  assert.doesNotMatch(html,/trocken|70%|60%|NaN|Infinity|undefined/);
  raw.daily.precipitation_sum = Array(10).fill(0);raw.hourly.precipitation = Array(72).fill(0);
  const dry = {...s,data:normalizeWeather(raw,place,now)};
  assert.match(rainForecast(dry),/<strong>0 mm<\/strong>/);assert.match(rainForecast(dry),/12 Std\. trocken/);
  assert.doesNotMatch(rainForecast(dry),/height:NaN|height:Infinity/);
  dry.data.hourly = dry.data.hourly.filter(hour => hour.time !== '14:00');
  assert.match(rainForecast(dry),/Prognose unvollständig/);assert.doesNotMatch(rainForecast(dry),/trocken/);
});

test('weather popup shows only today hour by hour with millimetres; the header keeps its ten-day forecast', t => {
  t.mock.method(Date, 'now', () => now);
  const s = state(), html = weatherDetails(s);
  assert.equal((html.match(/class="weather-chart-hour"/g) || []).length, 24);
  assert.equal((html.match(/class="weather-chart-bar"/g) || []).length, 24);
  assert.match(html, /00:00 Uhr/); assert.match(html, /23:00 Uhr/);
  assert.match(html, /0,4 mm Niederschlag/); assert.match(html, /Regenmenge mm/);
  assert.doesNotMatch(html, /Regenwahrscheinlichkeit|60%|zehn Stunden|Die nächsten zwölf|data-forecast-date/);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
  assert.equal((weatherChart(false, s).match(/data-forecast-date=/g) || []).length, 10);
  // A later hour belonging to tomorrow must never appear in today's popup.
  s.data.hourly.push({at:Date.UTC(2099, 0, 6, 22),date:'2099-01-06',time:'23:00',temperature:67,rainAmount:987});
  assert.doesNotMatch(weatherDayChart(s), /987 mm|67°C/);
});

test('hourly chart preserves missing rainfall, temperature gaps and stale-day boundaries', t => {
  t.mock.method(Date, 'now', () => now);
  const raw = fixture();
  raw.hourly.precipitation[2] = null; raw.hourly.temperature_2m[3] = null;
  const s = {...state(), data:normalizeWeather(raw, place, now)}, html = weatherDayChart(s);
  assert.equal((html.match(/class="weather-chart-bar"/g) || []).length, 23);
  assert.equal((html.match(/class="weather-chart-high"/g) || []).length, 2);
  assert.match(html, /01:00 Uhr: 0°C, – mm/);
  assert.match(html, /03:00 Uhr: –/);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
  const missing = {...s, data:{...s.data,hourly:[]}};
  assert.match(weatherDayChart(missing), /keine stündlichen Wetterdaten/);
  t.mock.method(Date, 'now', () => now + 2 * 86400000);
  assert.match(weatherDayChart(s), /keine stündlichen Wetterdaten/);
});

test('hourly day plots have 23 or 25 actual hours across both daylight-saving transitions', t => {
  let current;
  t.mock.method(Date, 'now', () => current);
  for (const [start, count] of [['2099-03-28T23:00:00Z',23],['2099-10-24T22:00:00Z',25]]) {
    const first = Date.parse(start), raw = fixture(); current = first + 12 * 3600000;
    raw.current.time = current / 1000;
    raw.daily.time = [first / 1000];
    raw.hourly.time = Array.from({length:count + 1}, (_, i) => (first + i * 3600000) / 1000);
    const result = normalizeWeather(raw, place, current), html = weatherDayChart({...state(),data:result});
    assert.equal(result.hourly.filter(hour => hour.date === result.date).length,count);
    assert.equal((html.match(/class="weather-chart-hour"/g) || []).length,count);
    assert.equal(new Set([...html.matchAll(/data-forecast-hour="(\d+)"/g)].map(match => match[1])).size,count);
    assert.doesNotMatch(html, /NaN|undefined|Infinity/);
  }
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
