import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { loadRadar, normalizeRadar, radarTileUrl, radarLocation } from '../mockups/klar-varianten/assets/data/rain-radar.js';
import { rainForecast, weatherCurrent } from '../mockups/klar-varianten/assets/weather-view.js';
import { esc } from '../mockups/klar-varianten/assets/ui.js';

const now = Date.UTC(2099, 0, 5, 12), stamp = now / 1000;
const place = { latitude: 50, longitude: 10, label: 'Musterort' };
const frame = (time = stamp) => ({ time, path: `/v2/radar/${time}` });
const raw = () => ({ host: 'https://tilecache.rainviewer.com', radar: { past: [frame(stamp - 600), frame(stamp)], nowcast: [frame(stamp + 600)] } });
const directory = new URL('../mockups/klar-varianten/assets/', import.meta.url);
const source = async name => (await readFile(new URL(name, directory), 'utf8')).replace(/^import .*;\r?\n/gm, '').replaceAll('export function', 'function');

test('radar uses recent measured frames only, sorts and deduplicates, and restricts tile origins', () => {
  const input = raw();
  input.radar.past.push(frame(stamp - 600), frame(stamp - 300), frame(stamp + 600), frame(stamp - 7 * 3600), { time: stamp - 100, path: '//untrusted.invalid/tile' });
  const frames = normalizeRadar(input, now);
  assert.deepEqual(frames.map(f => f.time), [stamp - 600, stamp - 300, stamp].map(t => t * 1000));
  assert.equal(radarTileUrl(frames.at(-1)), `https://tilecache.rainviewer.com/v2/radar/${stamp}/256/{z}/{x}/{y}/2/1_1.png`);
  assert.throws(() => normalizeRadar({ ...raw(), host: 'https://untrusted.invalid' }, now), /nicht erreichbar/);
  assert.throws(() => normalizeRadar({ ...raw(), radar: { nowcast: [frame()] } }, now));
  assert.throws(() => normalizeRadar({ ...raw(), radar: { past: [frame(stamp - 7 * 3600)] } }, now));
  assert.throws(() => radarTileUrl({ time: now, path: '/../../private' }));
  assert.throws(() => radarTileUrl({ time: now + 1, path: `/v2/radar/${stamp}` }));
  assert.deepEqual(radarLocation(place), [50, 10]);
  for (const invalid of [null, {}, { latitude: '50', longitude: 10 }, { latitude: 90, longitude: 10 }, { latitude: 50, longitude: Infinity }]) assert.equal(radarLocation(invalid), null);
  const many = raw(); many.radar.past = Array.from({ length: 30 }, (_, i) => frame(stamp - i * 600));
  assert.equal(normalizeRadar(many, now).length, 13);
});

test('public radar requests omit credentials and location; provider failures and cancellation are explicit', async () => {
  const frames = await loadRadar({ now, fetchImpl: async (url, options) => {
    assert.equal(url, 'https://api.rainviewer.com/public/weather-maps.json');
    assert.equal(options.credentials, 'omit'); assert.equal(options.referrerPolicy, 'no-referrer');
    return Response.json(raw());
  } });
  assert.equal(frames.length, 2);
  await assert.rejects(loadRadar({ fetchImpl: async () => { throw Error('private-upstream-detail'); } }), error => /nicht erreichbar/.test(error.message) && !/private-upstream/.test(error.message));
  await assert.rejects(loadRadar({ fetchImpl: async () => new Response('', { status: 429 }) }), /nicht erreichbar/);
  await assert.rejects(loadRadar({ fetchImpl: async () => Response.json({}) }), /nicht erreichbar/);
  const controller = new AbortController();
  const pending = loadRadar({ signal: controller.signal, fetchImpl: async (_, { signal }) => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason))) });
  controller.abort(); await assert.rejects(pending, { name: 'AbortError' });
});

test('current RainViewer image IDs are preserved independently of measurement timestamps', async () => {
  const image = {time:stamp,path:'/v2/radar/a1b2c3d4e5f6'}, input = raw();
  input.radar.past = [image];
  const frames = await loadRadar({now,fetchImpl:async () => Response.json(input)});
  assert.deepEqual(frames,[{time:now,path:image.path}]);
  assert.equal(radarTileUrl(frames[0]),'https://tilecache.rainviewer.com/v2/radar/a1b2c3d4e5f6/256/{z}/{x}/{y}/2/1_1.png');
  for (const path of ['https://untrusted.invalid/v2/radar/abc','//untrusted.invalid/tile','/v2/radar/../private','/v2/radar/%2e%2e','/v2/radar/id?token=hidden','/v2/radar/id#fragment','/v2/radar/id/extra','/v2/radar/']) {
    assert.throws(() => normalizeRadar({...input,radar:{past:[{...image,path}]}},now));
    assert.throws(() => radarTileUrl({time:now,path}));
  }
  input.radar.past = [{...image,time:stamp - 7 * 3600}];
  assert.throws(() => normalizeRadar(input,now),'Opaque image IDs must not bypass observation freshness checks');
});

class Element {
  constructor() { this.listeners = new Map(); this.attributes = {}; this.textContent = ''; this.disabled = false; this.value = '0'; }
  addEventListener(name, fn) { if (!this.listeners.has(name)) this.listeners.set(name, new Set()); this.listeners.get(name).add(fn); }
  removeEventListener(name, fn) { this.listeners.get(name)?.delete(fn); }
  emit(name, event = {}) { for (const fn of [...(this.listeners.get(name) || [])]) fn(event); }
  setAttribute(name, value) { this.attributes[name] = value; }
}

async function radarHarness({ fail = false, delayed = false } = {}) {
  const nodes = new Map();
  const host = new Element(); host.querySelector = selector => { if (!nodes.has(selector)) nodes.set(selector, new Element()); return nodes.get(selector); };
  const document = new Element(); document.hidden = false;
  const timers = new Map(), intervals = new Map(), maps = [], layers = [], calls = [];
  let nextTimer = 0, fetchCount = 0, offline = fail, finish, signal;
  const L = {
    map(element) {
      const map = { removed: false, view: null, setView(center, zoom) { this.view = { center, zoom }; return this; }, remove() { this.removed = true; }, invalidateSize() {} }; maps.push(map); return map;
    },
    control: { attribution() { return { addTo() {} }; } },
    tileLayer(url, options) {
      const layer = { url, options, added: 0, removed: 0, events: {}, on(name, fn) { this.events[name] = fn; return this; }, addTo() { this.added++; return this; }, remove() { this.removed++; return this; }, setOpacity(value) { this.opacity = value; return this; } }; layers.push(layer); return layer;
    },
    circleMarker() { return { addTo() { return this; }, bindTooltip() {} }; }
  };
  const context = vm.createContext({
    console, Date, Intl, JSON, Math, Number, Map, Set, AbortController, document,
    esc, icon: () => '', radarLocation, radarTileUrl,
    loadLeaflet: async () => L,
    loadRadar: async options => {
      fetchCount++; signal = options.signal; calls.push(options);
      if (delayed) return new Promise(resolve => { finish = resolve; });
      if (offline) throw Error('offline'); return normalizeRadar(raw(), now);
    },
    ResizeObserver: class { observe() {} disconnect() {} },
    setTimeout(fn, ms) { const id = ++nextTimer; timers.set(id, { fn, ms }); return id; },
    clearTimeout(id) { timers.delete(id); },
    setInterval(fn, ms) { const id = ++nextTimer; intervals.set(id, { fn, ms }); return id; },
    clearInterval(id) { intervals.delete(id); }
  });
  vm.runInContext(await source('rain-radar.js'), context);
  context.host = host; context.place = place;
  const radar = vm.runInContext('createRainRadar(host, place)', context);
  const settle = async () => { for (let i = 0;i < 8;i++) await Promise.resolve(); };
  await settle();
  return { host, nodes, document, timers, intervals, maps, layers, radar, context, settle, calls,
    get fetchCount() { return fetchCount; }, get signal() { return signal; },
    click(action) { host.emit('click', { target: { closest: () => ({ dataset: { radar: action } }) } }); },
    setOffline(value) { offline = value; }, finish: () => finish(normalizeRadar(raw(), now)) };
}

test('radar centers the configured place, controls measured history, and refreshes without rebuilding the map', async () => {
  const h = await radarHarness();
  assert.equal(h.fetchCount, 1); assert.equal(h.maps.length, 1);
  assert.equal(JSON.stringify(h.maps[0].view), JSON.stringify({ center: [50, 10], zoom: 7 }));
  assert.equal(h.nodes.get('[data-radar="time"]').max, '1');
  assert.ok(h.layers.at(-1).url.includes(String(stamp)));
  assert.equal(h.layers.at(-1).options.maxNativeZoom, 7);
  h.click('play'); assert.equal(h.intervals.size, 1);
  assert.ok(h.layers.at(-1).url.includes(String(stamp - 600)));
  [...h.intervals.values()][0].fn(); assert.equal(h.nodes.get('[data-radar="time"]').value, '1');
  const slider = h.nodes.get('[data-radar="time"]'); slider.value = '0'; h.host.emit('input', { target: slider });
  assert.equal(h.intervals.size, 0); assert.match(slider.attributes['aria-valuetext'], /Uhr/);
  h.click('latest'); assert.equal(slider.value, '1');
  h.layers.find(l => l.url.includes('/v2/radar/') && l.added > l.removed).events.tileerror();
  assert.match(h.nodes.get('[data-radar-status]').textContent, /unvollständig/);
  h.click('refresh'); await h.settle();
  assert.equal(h.fetchCount, 2); assert.equal(h.maps.length, 1); assert.equal(h.timers.size, 1);
  h.setOffline(true); h.click('refresh'); await h.settle();
  assert.match(h.nodes.get('[data-radar-status]').textContent, /nicht verfügbar.*Letztes Messbild/);
  assert.equal(h.maps[0].removed, false);
  h.click('play'); h.document.hidden = true; h.document.emit('visibilitychange');
  assert.equal(h.intervals.size, 0);
  [...h.timers.values()][0].fn(); await h.settle(); assert.equal(h.fetchCount, 3);
  h.radar.destroy(); assert.equal(h.maps[0].removed, true);
  assert.equal(h.timers.size, 0); assert.equal(h.intervals.size, 0);
  assert.equal(h.document.listeners.get('visibilitychange').size, 0);
});

test('failed radar is retryable; closing during a request aborts and never creates a late map', async () => {
  const failed = await radarHarness({ fail: true });
  assert.match(failed.nodes.get('[data-radar-status]').textContent, /nicht verfügbar/);
  assert.match(failed.nodes.get('[data-radar-status]').textContent, /Radardaten/);
  assert.equal(failed.maps.length,1,'A radar provider failure must not hide the background map');
  assert.match(failed.host.innerHTML, /data-radar="play" disabled/);
  failed.setOffline(false); failed.click('refresh'); await failed.settle();
  assert.equal(failed.maps.length, 1); failed.radar.destroy();
  const pending = await radarHarness({ delayed: true });
  assert.equal(pending.maps.length,1,'The background map appears before the radar request completes');
  assert.equal(pending.signal.aborted, false); pending.radar.destroy(); assert.equal(pending.signal.aborted, true);
  pending.finish(); await pending.settle();
  assert.equal(pending.maps.length, 1);assert.equal(pending.maps[0].removed,true); assert.equal(pending.timers.size, 0);
});

test('weather-popup radar survives weather refreshes and disposes on location change, close and dialog replacement', async () => {
  const listeners = new Set(), modal = new Element(), window = new Element();
  let root, observerCallback, radars = [], feedState = { data: { location: place, timezone: 'Europe/Berlin' } };
  const context = vm.createContext({
    JSON, radarLocation, window,
    weatherFeed: { get state() { return feedState; }, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); } },
    weatherDetails: () => 'hourly-chart-in-mm',
    dialog(_, html) {
      if (root) root.isConnected = false;
      const nodes = { '[data-weather-dialog]': new Element(), '[data-weather-radar]': html.includes('data-weather-radar') ? new Element() : null };
      root = { isConnected: true, querySelector: selector => nodes[selector] };
      modal.open = true; modal.querySelector = () => root;
    },
    document: { querySelector: () => modal },
    MutationObserver: class { constructor(fn) { observerCallback = fn; } observe() {} disconnect() {} },
    createRainRadar(_, location) { const radar = { location, disposed: false, destroy() { this.disposed = true; } }; radars.push(radar); return radar; }
  });
  vm.runInContext(await source('weather-dialog.js'), context);
  vm.runInContext('openWeatherDialog({radar:true})', context);
  assert.equal(radars.length, 1); assert.equal(listeners.size, 1);
  assert.equal(root.querySelector('[data-weather-dialog]').innerHTML, 'hourly-chart-in-mm');
  for (const fn of listeners) fn(feedState);
  assert.equal(radars.length, 1); // A forecast refresh must not reset radar playback.
  feedState = { data: { location: { ...place, longitude: 11 }, timezone: 'Europe/Berlin' } };
  for (const fn of listeners) fn(feedState);
  assert.equal(radars.length, 2); assert.equal(radars[0].disposed, true);
  modal.open = false; modal.emit('close');
  assert.equal(radars[1].disposed, true); assert.equal(listeners.size, 0);
  vm.runInContext('openWeatherDialog({radar:true})', context);
  root.isConnected = false; observerCallback();
  assert.equal(radars[2].disposed, true); assert.equal(listeners.size, 0);
  vm.runInContext('openWeatherDialog()', context);
  assert.equal(radars.length, 3); window.emit('pagehide'); assert.equal(listeners.size, 0);
});

test('only the rain tile requests radar and keeps a descriptive touch-accessible label', () => {
  const state = { data: { date: '2099-01-05', timezone: 'Europe/Berlin', location: place, daily: [], hourly: [], observedAt: now }, updatedAt: now };
  assert.match(rainForecast(state), /data-action="weather-radar"/);
  assert.match(rainForecast(state), /Live-Regenradar und Tagesverlauf öffnen/);
  assert.match(weatherCurrent(state), /data-action="weather"/);
});
