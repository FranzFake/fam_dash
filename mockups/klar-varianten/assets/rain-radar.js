import { loadLeaflet } from './leaflet-loader.js';
import { loadRadar, radarLocation, radarTileUrl } from './data/rain-radar.js';
import { esc } from './ui.js';
import { icon } from './icons.js';

export function createRainRadar(host, location, { timeZone = 'Europe/Berlin', loadMap = loadLeaflet, fetchRadar = loadRadar } = {}) {
  const center = radarLocation(location);
  if (!center) {
    host.innerHTML = '<p class="weather-error" role="status">Für das Regenradar bitte einen Wetterort in den Einstellungen speichern und die Wetterdaten laden.</p>';
    return { destroy() {} };
  }
  host.innerHTML = `<section class="rain-radar" aria-label="Live-Regenradar"><header><div><h3>${icon('rain')} Live-Regenradar</h3><p>${esc(location.label || location.name || 'Wetterort')}</p></div><button type="button" data-radar="refresh" class="text-button" aria-label="Regenradar aktualisieren">${icon('refresh')}</button></header><div class="rain-radar-map" data-radar-map aria-label="Verschiebbare Regenradarkarte für den Wetterort"></div><p class="rain-radar-status" data-radar-status role="status" aria-live="polite">Radar wird geladen …</p><div class="rain-radar-controls"><button type="button" data-radar="play" disabled aria-label="Radarverlauf abspielen">▶</button><label class="rain-radar-timeline">Messzeit<input data-radar="time" type="range" min="0" max="0" value="0" step="1" disabled aria-label="Radar-Messzeit auswählen"></label><button type="button" data-radar="latest" disabled>Aktuell</button><button type="button" data-radar="center" aria-label="Karte auf den Wetterort zentrieren">${icon('map')}</button></div><p class="rain-radar-source">Radar: <a href="https://www.rainviewer.com/" target="_blank" rel="noopener noreferrer">RainViewer</a> · Gemessener Niederschlag mit kurzer Verzögerung. Neue Bilder alle 5 Minuten. Keine Vorhersage.<br>Farbe: blau → grün → gelb → rot = zunehmend kräftigerer Niederschlag. Ohne Radarabdeckung sind keine Messwerte verfügbar.</p></section>`;
  const mapHost = host.querySelector('[data-radar-map]'), status = host.querySelector('[data-radar-status]');
  const slider = host.querySelector('[data-radar="time"]'), playButton = host.querySelector('[data-radar="play"]'), latestButton = host.querySelector('[data-radar="latest"]'), refreshButton = host.querySelector('[data-radar="refresh"]');
  const life = new AbortController();
  let map, L, observer, request, refreshTimer, animation, frames = [], layers = new Map(), currentLayer, index = 0, dead = false, loading = false;
  const formatTime = at => new Intl.DateTimeFormat('de-DE', { timeZone, hour: '2-digit', minute: '2-digit' }).format(at);
  function stop() {
    clearInterval(animation); animation = null;
    playButton.textContent = '▶'; playButton.setAttribute('aria-label', 'Radarverlauf abspielen'); playButton.setAttribute('aria-pressed', 'false');
  }
  function showFrame(next) {
    if (dead || !map || !frames[next]) return;
    index = next; slider.value = String(index);
    const frame = frames[index], age = Math.max(0, Math.round((Date.now() - frame.time) / 60000));
    const ageText = age > 20 ? ` · Stand veraltet: vor ${age} Min.` : ` · vor ${age} Min.`;
    status.textContent = `Messbild ${formatTime(frame.time)} Uhr${index === frames.length - 1 ? ageText : ' · Verlauf'}`;
    slider.setAttribute('aria-valuetext', `${formatTime(frame.time)} Uhr`);
    let layer = layers.get(frame.time);
    if (!layer) {
      layer = L.tileLayer(radarTileUrl(frame), { opacity: 0, maxNativeZoom: 7, maxZoom: 12, minZoom: 3, noWrap: true, keepBuffer: 0, zIndex: 5, referrerPolicy: 'no-referrer' });
      layer.on('tileerror', () => { if (!dead && currentLayer === layer) status.textContent = 'Radarbild unvollständig – Verbindung prüfen oder erneut laden.'; });
      layers.set(frame.time, layer);
    }
    if (currentLayer !== layer) {
      currentLayer?.remove(); currentLayer = layer;
      layer.setOpacity(.72).addTo(map);
    }
  }
  async function refresh() {
    if (dead || loading) return;
    loading = true; stop(); refreshButton.disabled = true;
    status.textContent = 'Radar wird aktualisiert …';
    request = new AbortController();
    const abort = () => request.abort(); life.signal.addEventListener('abort', abort, { once: true });
    let stage = 'map';
    try {
      // Start both requests together, but draw the map even if radar data fails.
      // Handle this rejection immediately, including when loading the library fails.
      const radarResult = fetchRadar({ signal: request.signal }).then(next => ({next}), error => ({error}));
      const library = await loadMap();
      if (dead) return;
      L = library;
      if (!map) {
        map = L.map(mapHost, { scrollWheelZoom: false, minZoom: 3, maxZoom: 12, zoomAnimation: false, fadeAnimation: false, attributionControl: false }).setView(center, 7);
        L.control.attribution({ prefix: false }).addTo(map);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, keepBuffer: 0, referrerPolicy: 'strict-origin-when-cross-origin', attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> · <a href="https://www.rainviewer.com/" target="_blank" rel="noopener noreferrer">RainViewer</a>' }).addTo(map)
          .on('tileerror', () => { if (!dead) status.textContent = 'Hintergrundkarte unvollständig – Internetverbindung prüfen.'; });
        L.circleMarker(center, { radius: 6, color: '#fff', weight: 3, fillColor: '#245edb', fillOpacity: 1 }).addTo(map).bindTooltip('Wetterort');
        if (typeof ResizeObserver !== 'undefined') { observer = new ResizeObserver(() => { if (!dead) map.invalidateSize(); }); observer.observe(mapHost); }
      }
      stage = 'radar';
      const result = await radarResult;
      if (dead) return;
      if (result.error) throw result.error;
      const next = result.next;
      const keep = new Set(next.map(frame => frame.time));
      for (const [time, layer] of layers) if (!keep.has(time)) { layer.remove(); layers.delete(time); }
      frames = next; slider.max = String(frames.length - 1); slider.disabled = false; playButton.disabled = frames.length < 2; latestButton.disabled = false;
      showFrame(frames.length - 1);
    } catch {
      if (!dead) status.textContent = `Regenradar nicht verfügbar. ${stage === 'map' ? 'Die Kartenansicht konnte' : 'Die Radardaten konnten'} nicht geladen werden. Bitte erneut laden.${frames.length ? ` Letztes Messbild: ${formatTime(frames[index].time)} Uhr.` : ''}`;
    } finally {
      life.signal.removeEventListener('abort', abort);
      loading = false;
      if (!dead) { refreshButton.disabled = false; scheduleRefresh(); }
    }
  }
  function scheduleRefresh() { clearTimeout(refreshTimer); refreshTimer = setTimeout(() => { if (!document.hidden) refresh(); else scheduleRefresh(); }, 300000); }
  function click(event) {
    const action = event.target.closest('[data-radar]')?.dataset.radar;
    if (action === 'refresh') refresh();
    if (action === 'center') map?.setView(center, 7);
    if (action === 'latest') { stop(); showFrame(frames.length - 1); }
    if (action === 'play' && frames.length > 1) {
      if (animation) stop();
      else {
        showFrame(0); playButton.textContent = 'Ⅱ'; playButton.setAttribute('aria-label', 'Radarverlauf anhalten'); playButton.setAttribute('aria-pressed', 'true');
        animation = setInterval(() => showFrame((index + 1) % frames.length), 1000);
      }
    }
  }
  function input(event) { if (event.target === slider) { stop(); showFrame(Number(slider.value)); } }
  function visibility() { if (document.hidden) stop(); else refresh(); }
  host.addEventListener('click', click); host.addEventListener('input', input); document.addEventListener('visibilitychange', visibility);
  refresh();
  return { destroy() {
    if (dead) return; dead = true; life.abort(); stop(); clearTimeout(refreshTimer); observer?.disconnect(); map?.remove(); layers.clear();
    host.removeEventListener('click', click); host.removeEventListener('input', input); document.removeEventListener('visibilitychange', visibility);
  } };
}
