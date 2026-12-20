import { apiPath } from './api-path.js';
import { validateAppSettings } from './app-settings-schema.js';

export function settingsSnapshot(value) {
  if (value?.apiVersion !== 1 || !Number.isSafeInteger(value.revision) || value.revision < 0) throw Error('Ungültige Antwort des App-Speichers.');
  return {apiVersion:1,revision:value.revision,values:validateAppSettings(value.values)};
}

export function createAppSettingsClient({fetchImpl = globalThis.fetch, onChange = () => {}, onStatus = () => {}, cached = null, timeout = 6000} = {}) {
  let snapshot = cached ? settingsSnapshot(cached) : {apiVersion:1,revision:0,values:{}}, available = false, error = '', refreshTask;
  const status = () => onStatus({available,error});
  const accept = next => {
    const value = settingsSnapshot(next);
    // A background response started before a save must never undo that save.
    if (value.revision < snapshot.revision) return;
    const changed = JSON.stringify(value) !== JSON.stringify(snapshot);
    snapshot = value; available = true; error = ''; status();
    if (changed) onChange(structuredClone(snapshot));
  };
  async function request(suffix = '', payload) {
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(),timeout);
    try {
      const response = await fetchImpl(apiPath('settings') + suffix, {
        method:payload ? 'POST' : 'GET',credentials:'same-origin',cache:'no-store',signal:controller.signal,
        ...(payload ? {headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)} : {})
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw Object.assign(Error(result?.error || 'App-Speicher ist nicht erreichbar.'),{status:response.status});
      return settingsSnapshot(result);
    } catch (caught) {
      const failure = caught?.status ? caught : Error('App-Speicher ist nicht erreichbar. Verbindung prüfen und erneut versuchen.');
      if (failure.status !== 409 && failure.status !== 400) available = false;
      error = failure.message; status(); throw failure;
    } finally { clearTimeout(timer); }
  }
  const refresh = () => refreshTask ||= request().then(value => {accept(value);return structuredClone(snapshot);}).finally(() => {refreshTask = null;});
  return {
    get revision() { return snapshot.revision; },
    get values() { return structuredClone(snapshot.values); },
    get available() { return available; },
    get error() { return error; },
    refresh,
    async initialize(legacy = {}) {
      await refresh();
      if (Object.keys(legacy).length) accept(await request('/migrate',{values:validateAppSettings(legacy)}));
      return structuredClone(snapshot);
    },
    async save(values, revision = snapshot.revision) {
      const next = await request('',{revision,values:validateAppSettings(values)});
      accept(next); return structuredClone(next);
    }
  };
}
