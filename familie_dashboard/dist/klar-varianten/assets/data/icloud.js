// Browser adapter: no Apple credentials, calendar URLs or events are persisted.
import { assertCalendarWrite } from './calendar-access.js';
import { apiPath } from './api-path.js';
const endpoint = apiPath('icloud');
async function request(path, value) {
  let response;
  try { response = await fetch(endpoint + path, { method: value === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', ...(value === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value) }) }); }
  catch { throw Error('Der Kalender-Verbindungsdienst ist nicht erreichbar.'); }
  let result;
  try { result = await response.json(); } catch { throw Error('Der iCloud-Dienst ist hier nicht verfügbar. Für Home Assistant wird eine serverseitige CalDAV-Brücke benötigt.'); }
  if (!response.ok) { const error = Error(result.error || 'Die Kalenderanfrage ist fehlgeschlagen.'); error.status = response.status; throw error; }
  return result;
}
export const icloud = {
  status: () => request('/status'),
  health: () => request('/health'),
  connect: value => request('/connect', value),
  map: value => request('/mapping', value),
  disconnect: () => request('/disconnect', {}),
  events: (from, to, refresh = false) => request(`/events?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}${refresh ? '&refresh=1' : ''}`),
  create: (calendar, event) => { assertCalendarWrite(); return request('/events/create', { calendar, event }); },
  update: (id, version, event) => { assertCalendarWrite(); return request('/events/update', { id, version, event }); },
  remove: (id, version) => { assertCalendarWrite(); return request('/events/delete', { id, version }); }
};
