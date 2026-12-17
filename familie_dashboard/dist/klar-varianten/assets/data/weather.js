import { loadWeather, weatherQuery } from './weather-api.js';

export function createWeatherFeed({ fetchWeather = loadWeather, now = Date.now } = {}) {
  const state = { query: '', data: null, loading: false, error: '', updatedAt: 0 };
  const listeners = new Set();
  let sequence = 0, controller, pending, attemptedAt = -Infinity;
  const notify = () => listeners.forEach(listener => listener(state));
  return {
    state,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    async load(value, { force = false } = {}) {
      let query;
      try { query = weatherQuery(value); }
      catch (error) {
        sequence++; controller?.abort(); pending = null;
        Object.assign(state, { query: '', data: null, loading: false, error: error.message, updatedAt: 0 }); notify(); return;
      }
      if (query !== state.query) {
        sequence++; controller?.abort(); pending = null; attemptedAt = -Infinity;
        Object.assign(state, { query, data: null, loading: false, error: '', updatedAt: 0 });
      }
      if (!query) { notify(); return; }
      if (pending) return pending;
      const dayChanged = state.data && new Intl.DateTimeFormat('sv-SE', { timeZone: state.data.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now()) !== state.data.date;
      const elapsed = now() - attemptedAt;
      if (!force && (state.error ? elapsed < 60000 : !dayChanged && elapsed < 15 * 60000)) return;
      const request = ++sequence, abortController = new AbortController(), location = state.data?.location;
      controller = abortController; attemptedAt = now();
      state.loading = true; state.error = ''; notify();
      pending = Promise.resolve().then(() => fetchWeather(query, { signal: abortController.signal, location, now: now() })).then(data => {
        if (request !== sequence) return;
        state.data = data; state.updatedAt = data.updatedAt;
      }).catch(error => {
        if (request === sequence) state.error = error.name === 'AbortError' ? 'Wetterabfrage wurde abgebrochen.' : error.message;
      }).finally(() => {
        if (request === sequence) { state.loading = false; pending = null; notify(); }
      });
      return pending;
    },
  };
}

export const weatherFeed = createWeatherFeed();
export const getWeather = () => weatherFeed.state.data;

export function initWeather(getLocation) {
  const refresh = () => weatherFeed.load(getLocation());
  refresh();
  window.addEventListener('family-data', refresh);
  window.addEventListener('family-settings', refresh);
  window.addEventListener('online', () => weatherFeed.load(getLocation(), { force: true }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
  setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 60000);
}
