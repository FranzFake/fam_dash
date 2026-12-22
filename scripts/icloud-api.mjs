import { randomBytes, createHmac } from 'node:crypto';
import { CalendarError, createCalDav, probeICloud } from './icloud-caldav.mjs';
import { validDate, expandResource, newCalendarEvent, changeCalendarEvent, parseCalendar } from './icloud-events.mjs';
import { createAutoReconnect } from './auto-reconnect.mjs';
import { syncICloudWasteCalendar, wasteEventIdentity } from './icloud-waste-calendar.mjs';

const PREFIX = '/local/familie/api/icloud', PEOPLE = ['family', 'oskar', 'karl'];
async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > 32000) throw new CalendarError('Anfrage zu groß.', 413); chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new CalendarError('Ungültige Anfrage.'); }
}
export function createICloudApi({ fetchImpl = globalThis.fetch, connectionStore = null, now = Date.now } = {}) {
  let account = null, mapping = {}, lastSync = null, revision = 0;
  let changing = false, changes = Promise.resolve();
  const secret = randomBytes(32), references = new Map(), cache = new Map(), pending = new Map(), writing = new Set();
  let health = null;
  const token = value => createHmac('sha256', secret).update(value).digest('base64url');
  const invalidate = () => { revision++; cache.clear(); pending.clear(); };
  const reconnect = createAutoReconnect({ now, saved: () => connectionStore?.get('icloud'), connected: () => !!account || changing, restore: async current => {
    const saved = connectionStore.get('icloud');
    const client = createCalDav({ ...saved, fetchImpl }), calendars = await client.discover();
    if (!current()) return;
    // Discovery IDs are new on every login. Restore by private canonical URL, never by name.
    mapping = Object.fromEntries(PEOPLE.flatMap(person => { const calendar = calendars.find(c => c.url === saved.mapping?.[person]); return calendar ? [[person, calendar.id]] : []; }));
    account = { client, calendars }; lastSync = null; references.clear(); invalidate();
  } });
  const info = () => ({ available: true, apiVersion: 1, connected: !!account, configured: PEOPLE.every(p => !!mapping[p]), persistenceAvailable: !!connectionStore, ...reconnect.state(), lastSync, calendars: account?.calendars.map(({ id, name, canCreate, canEdit, canDelete }) => ({ id, name, canCreate, canEdit, canDelete })) || [], mapping });
  const send = (res, status, value) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(JSON.stringify(value)); };
  const requireAccount = () => { if (!account) { if (reconnect.state().saved && !reconnect.state().loginRequired) throw new CalendarError('iCloud wird automatisch wieder verbunden. Bitte kurz warten.', 503); throw new CalendarError('Bitte zuerst mit iCloud verbinden.', 401); } return account; };
  async function handle(req, res, url) {
    if (!url.pathname.startsWith(PREFIX + '/')) return false;
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) { send(res, 403, { error: 'Nur lokal verfügbar.' }); return true; }
    if (req.method !== 'GET' && (req.headers.origin !== 'http://' + req.headers.host || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))) { send(res, 403, { error: 'Anfrage aus fremdem Ursprung oder mit ungültigem Format abgelehnt.' }); return true; }
    const route = url.pathname.slice(PREFIX.length);
    let requestAccount = account;
    const requestRevision = revision;
    try {
      if (req.method === 'GET' && route === '/status') { void reconnect.ensure(); send(res, 200, info()); return true; }
      if (req.method === 'GET' && route === '/health') {
        if (!health || Date.now() - health.created > 30000) health = { created:Date.now(), pending:probeICloud(fetchImpl) };
        send(res, 200, await health.pending); return true;
      }
      if (req.method === 'POST' && route === '/connect') {
        const input = await readBody(req);
        if (typeof input.username !== 'string' || !/^[^\s:@]+@[^\s@]+\.[^\s@]+$/.test(input.username.trim()) || input.username.length > 254 || typeof input.password !== 'string' || !/^[a-z]{4}(?:-?[a-z]{4}){3}$/i.test(input.password.trim())) throw new CalendarError('Apple-Account und anwendungsspezifisches Passwort eingeben (xxxx-xxxx-xxxx-xxxx).');
        const client = createCalDav({ username: input.username.trim(), password: input.password.trim(), fetchImpl });
        const saved = { username: input.username.trim(), password: input.password.trim(), mapping: {} };
        input.password = '';
        const calendars = await client.discover();
        if (calendars.length < 3) throw new CalendarError('Es wurden weniger als drei Kalender gefunden. Freigaben in iCloud prüfen.', 422);
        await connectionStore?.set('icloud', saved);
        account = { client, calendars }; mapping = {}; lastSync = null; references.clear(); invalidate();
        send(res, 200, info()); return true;
      }
      if (req.method === 'POST' && route === '/mapping') {
        const current = requireAccount(), input = await readBody(req), ids = PEOPLE.map(p => input[p]);
        if (ids.some(id => typeof id !== 'string' || !current.calendars.some(c => c.id === id)) || new Set(ids).size !== 3) throw new CalendarError('Für Familie, Oskar und Karl jeweils einen anderen iCloud-Kalender wählen.');
        if (connectionStore) {
          const saved = connectionStore.get('icloud');
          if (!saved) throw new CalendarError('Die gespeicherte iCloud-Anmeldung fehlt. Bitte erneut verbinden.', 409);
          await connectionStore.set('icloud', { ...saved, mapping: Object.fromEntries(PEOPLE.map(p => [p, current.calendars.find(c => c.id === input[p]).url])) });
        }
        mapping = Object.fromEntries(PEOPLE.map(p => [p, input[p]])); lastSync = null; references.clear(); invalidate(); send(res, 200, info()); return true;
      }
      if (req.method === 'POST' && route === '/disconnect') { await connectionStore?.delete('icloud'); account = null; mapping = {}; lastSync = null; references.clear(); invalidate(); send(res, 200, info()); return true; }
      if (req.method === 'GET' && route === '/events') {
        if (!account) await reconnect.ensure();
        requestAccount = account;
        const current = requireAccount(), from = url.searchParams.get('from'), to = url.searchParams.get('to');
        if (!validDate(from) || !validDate(to) || to <= from || Date.parse(to) - Date.parse(from) > 62 * 86400000) throw new CalendarError('Einen Zeitraum zwischen einem und 62 Tagen wählen.');
        if (!PEOPLE.every(p => mapping[p])) throw new CalendarError('Bitte zuerst die drei iCloud-Kalender zuordnen.', 422);
        const key = from + '/' + to, memo = cache.get(key), activeRevision = revision;
        if (memo && Date.now() - memo.time < 60000 && url.searchParams.get('refresh') !== '1') { send(res, 200, memo.value); return true; }
        if (!pending.has(key)) {
          const promise = (async () => {
            const sets = await Promise.all(PEOPLE.map(async person => {
              const source = current.calendars.find(c => c.id === mapping[person]);
              const resources = await current.client.query(source, from, to);
              return resources.flatMap(resource => expandResource(resource, from, to).map(event => {
                const id = 'icloud-' + token(JSON.stringify([person, resource.url, event.uid, event.recurrence, event.date]));
                const { originalComponent, recurrenceTime, uid, recurrence, invitation, ...display } = event;
                if (revision === activeRevision) references.set(id, { url: resource.url, uid, recurrence, recurrenceTime, recurring: event.recurring, calendar: person, sourceId: source.id });
                const managed=Boolean(wasteEventIdentity(originalComponent));
                const occurrenceId = event.allDay ? 'icloud-occurrence-' + token(JSON.stringify([person, resource.url, uid, recurrence])) : undefined;
                return { ...display, id, occurrenceId, calendar: person, source: 'icloud', version: resource.etag, readOnly: managed || invitation || !source.canEdit, canDelete: !managed && !invitation && (event.recurring ? source.canEdit : source.canDelete), invitation, ...(managed?{managedBy:'waste'}:{}) };
              }));
            }));
            if (revision !== activeRevision || current !== account) throw new CalendarError('Die Kalenderzuordnung wurde geändert. Bitte erneut laden.', 409);
            while (references.size > 20000) references.delete(references.keys().next().value);
            const value = { events: sets.flat().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)), from, to, updatedAt: new Date().toISOString() };
            lastSync = value.updatedAt; cache.set(key, { time: Date.now(), value }); while (cache.size > 8) cache.delete(cache.keys().next().value);
            return value;
          })().finally(() => { if (revision === activeRevision) pending.delete(key); });
          pending.set(key, promise);
        }
        send(res, 200, await pending.get(key)); return true;
      }
      if (req.method === 'POST' && ['/events/create', '/events/update', '/events/delete'].includes(route)) {
        const current = requireAccount(), input = await readBody(req);
        if (route === '/events/create') {
          const source = current.calendars.find(c => c.id === mapping[input.calendar]);
          if (!source || !PEOPLE.includes(input.calendar)) throw new CalendarError('Einen zugeordneten Kalender wählen.');
          if (!source.canCreate) throw new CalendarError('Dieser iCloud-Kalender erlaubt keine neuen Termine.', 403);
          const ics = newCalendarEvent(input.event);
          await current.client.put(current.client.newUrl(source), ics); invalidate(); send(res, 201, { saved: true }); return true;
        }
        const reference = references.get(input.id);
        if (!reference || reference.sourceId !== mapping[reference.calendar]) throw new CalendarError('Den Kalender aktualisieren und den Termin erneut öffnen.', 409);
        const source = current.calendars.find(c => c.id === reference.sourceId), remove = route.endsWith('/delete');
        if (!(remove && !reference.recurring ? source?.canDelete : source?.canEdit)) throw new CalendarError('Dieser iCloud-Kalender erlaubt diese Änderung nicht.', 403);
        if (typeof input.version !== 'string' || !input.version || input.version.length > 500) throw new CalendarError('Die Terminversion fehlt. Bitte aktualisieren.', 409);
        if (writing.has(reference.url)) throw new CalendarError('Dieser Termin wird gerade gespeichert. Bitte kurz warten.', 409);
        writing.add(reference.url);
        try {
          const latest = await current.client.get(reference.url);
          if (!latest.etag || latest.etag !== input.version) throw new CalendarError('Dieser Termin wurde inzwischen geändert. Kalender aktualisieren und den Termin erneut öffnen.', 409);
          if (parseCalendar(latest.ics).getAllSubcomponents('vevent').some(wasteEventIdentity)) throw new CalendarError('Automatische Mülltermine bitte unter Einstellungen → Haushalt → Müllabfuhr ändern.',403);
          const changed = changeCalendarEvent(latest.ics, reference, input.event, remove);
          if (revision !== requestRevision || current !== account) throw new CalendarError('Die Kalenderverbindung oder Zuordnung wurde geändert. Bitte erneut laden.', 409);
          if (changed === null) await current.client.delete(reference.url, latest.etag); else await current.client.put(reference.url, changed, latest.etag);
          invalidate(); send(res, 200, { saved: true }); return true;
        } finally { writing.delete(reference.url); }
      }
      send(res, 404, { error: 'Kalender-Endpunkt nicht gefunden.' });
    } catch (error) {
      if (error instanceof CalendarError && error.status === 401 && route !== '/connect' && requestAccount && account === requestAccount) { account = null; mapping = {}; lastSync = null; references.clear(); invalidate(); if (connectionStore) reconnect.failed(error); }
      send(res, error instanceof CalendarError ? error.status : 500, { error: error instanceof CalendarError ? error.message : 'Die iCloud-Anfrage konnte nicht verarbeitet werden.' });
    }
    return true;
  }
  const api = (req, res, url) => {
    if (req.method !== 'POST' || !['/connect', '/mapping', '/disconnect'].some(route => url.pathname === PREFIX + route)) return handle(req, res, url);
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '') || req.headers.origin !== 'http://' + req.headers.host || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return handle(req, res, url);
    const task = changes.then(async () => { changing = true; reconnect.reset(); try { return await handle(req, res, url); } finally { changing = false; } });
    changes = task.catch(() => {}); return task;
  };
  api.reconnect = reconnect.ensure;
  let wasteSync=null;
  api.syncWasteCalendar = input => {
    if(wasteSync)return wasteSync;
    wasteSync=(async()=>{
      if(!account)await reconnect.ensure();
      const current=requireAccount(),activeRevision=revision,source=current.calendars.find(calendar=>calendar.id===mapping.family);
      if(!source)throw new CalendarError('Bitte den iCloud-Kalender Familie in den Einstellungen zuordnen.',422);
      let changed=false;
      try{return await syncICloudWasteCalendar({...input,client:current.client,source,
        assertCurrent:()=>{if(current!==account||revision!==activeRevision||input.isCurrent&&!input.isCurrent())throw new CalendarError('Kalender- oder Müllabfuhr-Einstellungen wurden geändert. Neuer Abgleich folgt.',409);},
        withWrite:async(url,fn)=>{if(writing.has(url))throw new CalendarError('Dieser Mülltermin wird gerade gespeichert. Neuer Versuch folgt.',409);writing.add(url);try{return await fn();}finally{writing.delete(url);}},
        changed:()=>{changed=true;}});}
      catch(error){if(error instanceof CalendarError&&error.status===401&&account===current){account=null;mapping={};lastSync=null;references.clear();if(connectionStore)reconnect.failed(error);}throw error;}
      finally{if(changed)invalidate();}
    })().finally(()=>{wasteSync=null;});
    return wasteSync;
  };
  return api;
}
