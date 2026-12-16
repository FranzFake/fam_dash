// The browser only talks to the local/HA bridge. Credentials never enter localStorage.
import { apiPath } from './api-path.js';
const endpoint = apiPath('webuntis');
async function request(path, options = {}) {
  let r; try { r = await fetch(endpoint + path, { cache: 'no-store', credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', ...options.headers } }); } catch { throw Error('Der Verbindungsdienst ist nicht erreichbar.'); }
  let value; try { value = await r.json(); } catch { throw Error('Der WebUntis-Dienst läuft hier noch nicht. Für den statischen HA-Build ist eine serverseitige Brücke erforderlich.'); }
  if (!r.ok) { const error = Error(value.error || 'WebUntis-Anfrage fehlgeschlagen.'); error.status = r.status; throw error; } return value;
}
export const webuntis = {
  status: () => request('/status'),
  connect: value => request('/connect', { method: 'POST', body: JSON.stringify(value) }),
  disconnect: child => request('/disconnect', { method: 'POST', body: JSON.stringify({ child }) }),
  timetable: (child, date, refresh = false) => request(`/timetable?child=${encodeURIComponent(child)}&date=${date}${refresh ? '&refresh=1' : ''}`)
};
