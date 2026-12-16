import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { randomUUID } from 'node:crypto';

export class CalendarError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
export function calendarNetworkError(error) {
  const codes = new Set();
  const collect = (value, depth = 0) => { if (!value || depth > 4) return; if (value.code) codes.add(value.code); if (value.name) codes.add(value.name); collect(value.cause, depth + 1); for (const nested of value.errors || []) collect(nested, depth + 1); };
  collect(error);
  const has = (...values) => values.some(value => codes.has(value));
  const message = has('EACCES', 'EPERM') ? 'Der lokale Kalenderdienst darf Apple nicht erreichen: Netzwerkzugriff blockiert. Die lokale Vorschau muss mit Netzwerkzugriff laufen.'
    : has('ENOTFOUND', 'EAI_AGAIN') ? 'Die iCloud-Serveradresse kann nicht aufgelöst werden. Internetverbindung und DNS am Server prüfen.'
    : has('TimeoutError', 'AbortError', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT') ? 'iCloud antwortet nicht rechtzeitig. Bitte später erneut versuchen.'
    : has('CERT_HAS_EXPIRED', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'SELF_SIGNED_CERT_IN_CHAIN', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY') ? 'Die sichere Verbindung zu iCloud scheitert an der Zertifikatsprüfung. Zertifikate und Systemzeit am Server prüfen.'
    : 'iCloud ist nicht erreichbar. Verbindung prüfen und erneut versuchen.';
  return new CalendarError(message, 502);
}
export async function probeICloud(fetchImpl = globalThis.fetch) {
  let response;
  try { response = await fetchImpl('https://caldav.icloud.com/', { method:'PROPFIND', redirect:'manual', signal:AbortSignal.timeout(12000) }); }
  catch (error) { throw calendarNetworkError(error); }
  await response.body?.cancel?.();
  return { reachable:true, status:response.status, message:'Apple antwortet auf die Verbindungsprüfung. Das prüft keine Zugangsdaten und keine Kalenderfreigaben.' };
}
const xml = new XMLParser({ removeNSPrefix: true, ignoreAttributes: false, parseTagValue: false, trimValues: false, processEntities: true, htmlEntities: false });
const list = value => value == null ? [] : Array.isArray(value) ? value : [value];
const text = value => typeof value === 'string' ? value : value?.['#text'] || '';
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
export function appleUrl(value, base = 'https://caldav.icloud.com/') {
  let url; try { url = new URL(value, base); } catch { throw new CalendarError('Ungültige Kalenderadresse von iCloud.', 502); }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash || !(url.hostname === 'caldav.icloud.com' || /^p\d+-caldav\.icloud\.com$/.test(url.hostname))) throw new CalendarError('iCloud hat eine unerwartete Kalenderadresse geliefert.', 502);
  return url.href;
}
function multistatus(body) {
  if (/<!DOCTYPE|<!ENTITY/i.test(body) || XMLValidator.validate(body) !== true) throw new CalendarError('Die iCloud-Antwort ist ungültig.', 502);
  const parsed = xml.parse(body);
  if (!Object.hasOwn(parsed, 'multistatus')) throw new CalendarError('iCloud hat keine Kalenderdaten geliefert.', 502);
  return list(parsed.multistatus.response).map(item => ({ href: text(item.href), properties: Object.assign({}, ...list(item.propstat).filter(p => /\s200\s/.test(text(p.status))).map(p => p.prop || {})) }));
}
export function createCalDav({ username, password, fetchImpl = globalThis.fetch }) {
  const authorization = 'Basic ' + Buffer.from(username + ':' + password).toString('base64');
  async function request(address, method, body, headers = {}) {
    let url = appleUrl(address);
    for (let redirect = 0; redirect < 4; redirect++) {
      let response;
      try { response = await fetchImpl(url, { method, headers: { Authorization: authorization, ...(body !== undefined ? { 'Content-Type': 'application/xml; charset=utf-8' } : {}), ...headers }, ...(body !== undefined ? { body } : {}), redirect: 'manual', signal: AbortSignal.timeout(20000) }); }
      catch (error) { throw calendarNetworkError(error); }
      if ([301, 302, 307, 308].includes(response.status)) { const target = response.headers.get('location'); if (!target) break; url = appleUrl(target, url); continue; }
      if ([401, 403].includes(response.status)) throw new CalendarError(response.status === 401 ? 'iCloud-Anmeldung abgelaufen oder ungültig. Apple-Account und anwendungsspezifisches Passwort prüfen.' : 'iCloud erlaubt diesen Kalenderzugriff nicht. Freigabe und Schreibrechte prüfen.', response.status);
      if (response.status === 412) throw new CalendarError('Dieser Termin wurde inzwischen geändert. Kalender aktualisieren und den Termin erneut öffnen.', 409);
      if (response.status === 404) throw new CalendarError('Dieser Kalender oder Termin ist nicht mehr vorhanden. Bitte aktualisieren.', 404);
      if (!response.ok) throw new CalendarError('iCloud konnte die Kalenderanfrage nicht verarbeiten. Bitte erneut versuchen.', 502);
      let value = '';
      if (response.body?.getReader) {
        const reader = response.body.getReader(), decoder = new TextDecoder(); let bytes = 0;
        while (true) { const part = await reader.read(); if (part.done) break; bytes += part.value.length; if (bytes > 8_000_000) { await reader.cancel(); throw new CalendarError('Die Kalenderantwort ist zu groß. Einen kürzeren Zeitraum wählen.', 413); } value += decoder.decode(part.value, { stream: true }); }
        value += decoder.decode();
      } else value = await response.text();
      if (value.length > 8_000_000) throw new CalendarError('Die Kalenderantwort ist zu groß.', 413);
      return { body: value, etag: response.headers.get('etag'), url };
    }
    throw new CalendarError('Zu viele iCloud-Weiterleitungen.', 502);
  }
  const propfind = async (url, properties, depth = '0') => multistatus((await request(url, 'PROPFIND', `<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop>${properties}</d:prop></d:propfind>`, { Depth: depth })).body);
  return {
    async discover() {
      const root = 'https://caldav.icloud.com/';
      const principal = (await propfind(root, '<d:current-user-principal/>')).find(r => r.properties['current-user-principal']?.href);
      if (!principal) throw new CalendarError('iCloud hat den Apple-Account keinem Kalenderzugang zugeordnet.', 502);
      const principalUrl = appleUrl(text(principal.properties['current-user-principal'].href), root);
      const user = (await propfind(principalUrl, '<c:calendar-home-set/>')).find(r => r.properties['calendar-home-set']?.href);
      if (!user) throw new CalendarError('Für diesen Apple-Account wurde kein Kalenderbereich gefunden.', 502);
      const home = appleUrl(text(user.properties['calendar-home-set'].href), principalUrl);
      const calendars = await propfind(home, '<d:displayname/><d:resourcetype/><d:current-user-privilege-set/><c:supported-calendar-component-set/>', '1');
      return calendars.filter(r => Object.hasOwn(r.properties.resourcetype || {}, 'calendar')).filter(r => !r.properties['supported-calendar-component-set'] || list(r.properties['supported-calendar-component-set'].comp).some(c => c['@_name'] === 'VEVENT')).map(r => {
        const permissions = list(r.properties['current-user-privilege-set']?.privilege);
        const allows = right => permissions.some(p => Object.hasOwn(p, 'all') || Object.hasOwn(p, 'write') || Object.hasOwn(p, right));
        return { id: randomUUID(), name: text(r.properties.displayname) || 'Unbenannter Kalender', url: appleUrl(r.href, home), canCreate: allows('bind'), canEdit: allows('write-content'), canDelete: allows('unbind') };
      });
    },
    async query(calendar, from, to) {
      const stamp = value => value.replaceAll('-', '') + 'T000000Z';
      // Include one boundary day for conversion between UTC and Europe/Berlin.
      const before = new Date(from + 'T00:00:00Z'); before.setUTCDate(before.getUTCDate() - 1);
      const response = await request(calendar.url, 'REPORT', `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${stamp(before.toISOString().slice(0, 10))}" end="${stamp(to)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`, { Depth: '1' });
      return multistatus(response.body).filter(r => r.properties['calendar-data']).map(r => ({ url: appleUrl(r.href, calendar.url), etag: text(r.properties.getetag), ics: text(r.properties['calendar-data']) }));
    },
    get: async url => { const r = await request(url, 'GET'); return { ics: r.body, etag: r.etag }; },
    put: (url, ics, etag) => request(url, 'PUT', ics, { 'Content-Type': 'text/calendar; charset=utf-8', ...(etag ? { 'If-Match': etag } : { 'If-None-Match': '*' }) }),
    delete: (url, etag) => request(url, 'DELETE', undefined, { 'If-Match': etag }),
    newUrl: calendar => appleUrl(esc(randomUUID()) + '.ics', calendar.url.endsWith('/') ? calendar.url : calendar.url + '/')
  };
}
