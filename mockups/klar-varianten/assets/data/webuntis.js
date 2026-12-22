// The browser only talks to the local/HA bridge. Credentials never enter localStorage.
import { apiPath } from './api-path.js';
const endpoint = apiPath('webuntis');
const ingress = endpoint.startsWith('/api/hassio_ingress/');
const isTransient = status => status === 408 || status === 429 || status >= 500;
const connectionError = (message, status, retryable = true) => Object.assign(Error(message), { status, bridgeUnavailable: true, retryable });
function unexpectedResponse(response) {
  const { status } = response;
  if (response.redirected || [401, 403].includes(status)) {
    const reopen = ingress ? 'Öffne das Familien-Dashboard in Home Assistant erneut über „Weboberfläche öffnen“.' : 'Lade das Dashboard neu und melde dich bei Bedarf erneut an.';
    return connectionError('Die Dashboard-Sitzung ist nicht erreichbar. ' + reopen, status, false);
  }
  if ([502, 503, 504].includes(status)) {
    const via = ingress ? ' über Home Assistant' : '';
    return connectionError(`Das Familien-Dashboard${via} hat keine gültige Antwort geliefert (HTTP ${status}).`, status);
  }
  if (status === 404) return connectionError('Die WebUntis-Schnittstelle wurde nicht gefunden (HTTP 404). Bitte die Version des Familien-Dashboards prüfen.', status, false);
  return connectionError(`Der Dashboard-Server hat keine WebUntis-Daten geliefert (HTTP ${status}).`, status, isTransient(status));
}
async function request(path, options = {}) {
  let r;
  try { r = await fetch(endpoint + path, { cache: 'no-store', credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', ...options.headers } }); }
  catch { throw connectionError('Der Dashboard-Server ist gerade nicht erreichbar. Bitte die Verbindung erneut prüfen.'); }
  if (r.redirected) throw unexpectedResponse(r);
  let value;
  try { value = await r.json(); } catch { throw unexpectedResponse(r); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw unexpectedResponse(r);
  if (!r.ok) {
    if (value.directLoginRequired === true || typeof value.error !== 'string') throw unexpectedResponse(r);
    throw Object.assign(Error(value.error || 'WebUntis-Anfrage fehlgeschlagen.'), { status: r.status, retryable: isTransient(r.status) });
  }
  return value;
}
async function timedRequest(path, timeout, options = {}) {
  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), timeout);
  try { return await request(path, { ...options, signal: controller.signal }); } finally { clearTimeout(timer); }
}
export const webuntis = {
  changes: () => timedRequest('/changes', 10000),
  acknowledgeChanges: id => timedRequest('/changes/ack', 10000, {method:'POST',body:JSON.stringify({id})}),
  status: () => timedRequest('/status', 8000),
  connect: value => request('/connect', { method: 'POST', body: JSON.stringify(value) }),
  disconnect: child => request('/disconnect', { method: 'POST', body: JSON.stringify({ child }) }),
  timetable: (child, date, refresh = false) => timedRequest(`/timetable?child=${encodeURIComponent(child)}&date=${encodeURIComponent(date)}${refresh ? '&refresh=1' : ''}`, 50000)
};
