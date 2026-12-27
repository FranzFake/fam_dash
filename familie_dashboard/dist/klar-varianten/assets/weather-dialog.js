import { weatherFeed } from './data/weather.js';
import { radarLocation } from './data/rain-radar.js';
import { weatherDetails } from './weather-view.js';
import { createRainRadar } from './rain-radar.js';
import { dialog } from './ui.js';

let active;

export function openWeatherDialog({ radar = false, forecast = false } = {}) {
  active?.();
  const heading = radar ? 'Regen heute' : forecast ? 'Wettervorhersage' : 'Wetter heute';
  dialog(heading, `<div data-weather-popup>${radar ? '<div data-weather-radar></div>' : ''}<div data-weather-dialog></div></div>`, true);
  const modal = document.querySelector('#modal'), root = modal.querySelector('[data-weather-popup]');
  const radarHost = root.querySelector('[data-weather-radar]'), details = root.querySelector('[data-weather-dialog]');
  let radarView, radarKey, disposed = false;
  function update(state) {
    if (disposed || !root.isConnected || !modal.open) return;
    details.innerHTML = weatherDetails(state, { forecast });
    if (!radarHost) return;
    const location = state.data?.location, timeZone = state.data?.timezone || 'Europe/Berlin';
    const key = JSON.stringify([radarLocation(location), location?.label, timeZone]);
    // Weather refreshes must not reset the map, its animation or its viewport.
    if (key !== radarKey) {
      radarView?.destroy(); radarKey = key;
      radarView = createRainRadar(radarHost, location, { timeZone });
    }
  }
  const unsubscribe = weatherFeed.subscribe(update);
  const observer = new MutationObserver(() => { if (!root.isConnected || !modal.open) cleanup(); });
  function cleanup() {
    if (disposed) return; disposed = true;
    unsubscribe(); observer.disconnect(); radarView?.destroy();
    modal.removeEventListener('close', cleanup); window.removeEventListener('pagehide', cleanup);
    if (active === cleanup) active = null;
  }
  active = cleanup;
  modal.addEventListener('close', cleanup); window.addEventListener('pagehide', cleanup, { once: true });
  observer.observe(modal, { childList: true, attributes: true, attributeFilter: ['open'] });
  update(weatherFeed.state);
}
