// Read-only bridge. The HA add-on optionally provides its encrypted connection store.
import { createAutoReconnect } from './auto-reconnect.mjs';
import { createWebUntisMonitor } from './webuntis-monitor.mjs';
const PREFIX = '/local/familie/api/webuntis';
const CHILDREN = new Set(['oskar', 'karl']);
const isoDate = d => d.toISOString().slice(0, 10);
const shift = (d, n) => { const v = new Date(d + 'T12:00:00Z'); v.setUTCDate(v.getUTCDate() + n); return isoDate(v); };
const week = d => { const day = new Date(d + 'T12:00:00Z').getUTCDay() || 7; return Array.from({ length: 5 }, (_, i) => shift(d, i + 1 - day)); };
const hhmm = value => { const s = String(value).padStart(4, '0'); return s.slice(0, 2) + ':' + s.slice(2); };
function validDate(d) { return /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(Date.parse(d + 'T12:00:00Z')) && isoDate(new Date(d + 'T12:00:00Z')) === d; }
class ApiError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
async function body(req) {
  let size = 0, chunks = [];
  for await (const chunk of req) { size += chunk.length; if (size > 8192) throw new ApiError('Anfrage zu groß.', 413); chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString()); } catch { throw new ApiError('Ungültige Anfrage.'); }
}
export function normalizeTimetable(raw, metadata, days, school, className = '') {
  const validTime = t => Number.isInteger(Number(t)) && Number(t) >= 0 && Number(t) < 2400 && Number(t) % 100 < 60;
  const selectedDays = new Set(days.map(d => Number(d.replaceAll('-', ''))));
  const records = (Array.isArray(raw) ? raw : []).filter(x => selectedDays.has(Number(x.date)) && validTime(x.startTime) && validTime(x.endTime) && Number(x.endTime) > Number(x.startTime));
  if (!records.length) return { school, className: className || 'WebUntis', periods: [], lessons: [], empty: true };
  const start = Math.min(...records.map(x => Number(x.startTime))), end = Math.max(...records.map(x => Number(x.endTime)));
  const slots = new Map();
  (metadata.timegrid || []).flatMap(x => x.timeUnits || []).forEach(x => {
    if (validTime(x.startTime) && validTime(x.endTime) && Number(x.endTime) > start && Number(x.startTime) < end) {
      const key = Number(x.startTime);
      if (!slots.has(key)) slots.set(key, { label: String(x.name || ''), start: hhmm(key), end: hhmm(x.endTime) });
    }
  });
  // A double period spans two time-grid rows; it must not create an overlapping block row.
  records.forEach(x => {
    const overlapping = [...slots.values()].filter(t => t.start < hhmm(x.endTime) && t.end > hhmm(x.startTime));
    if (!overlapping.length) slots.set(Number(x.startTime), { label: '', start: hhmm(x.startTime), end: hhmm(x.endTime) });
    else {
      const first = overlapping.reduce((a, b) => a.start < b.start ? a : b), last = overlapping.reduce((a, b) => a.end > b.end ? a : b);
      if (hhmm(x.startTime) < first.start) slots.set(Number(x.startTime), { label: '', start: hhmm(x.startTime), end: first.start });
      if (hhmm(x.endTime) > last.end) { const key = Number(last.end.replace(':', '')); slots.set(key, { label: '', start: last.end, end: hhmm(x.endTime) }); }
    }
  });
  const times = [...slots.values()].sort((a, b) => a.start.localeCompare(b.start));
  const joined = values => [...new Set(values.filter(Boolean))].join(' / ');
  const elementNames = values => joined((values || []).map(v => v.longname || v.longName || v.name || ''));
  const course = x => ({
    subject: elementNames(x.su) || 'Unterricht', room: elementNames(x.ro), teacher: elementNames(x.te),
    group: typeof x.sg === 'string' ? x.sg : typeof x.studentgroup === 'string' ? x.studentgroup : '',
    cancelled: x.code === 'cancelled', irregular: x.code === 'irregular',
    // 'irregular' also labels imported/special lessons; it is not proof of a substitution.
    changed: !!(x.substText || x.substtext || [...(x.te || []), ...(x.ro || [])].some(v => Number(v.orgid ?? v.orgId) > 0 && Number(v.orgid ?? v.orgId) !== Number(v.id))),
    info: joined([x.lstext, x.info, x.substText, x.substtext]), start: hhmm(x.startTime), end: hhmm(x.endTime)
  });
  const periods = [], lessons = [];
  times.forEach((t, index) => {
    if (index && timeMinutes(t.start) - timeMinutes(times[index - 1].end) >= 15) periods.push({ label: timeMinutes(t.start) - timeMinutes(times[index - 1].end) >= 30 ? 'Mittagspause' : 'Pause', start: times[index - 1].end, end: t.start, break: true });
    periods.push({ ...t, label: t.label || String(index + 1) });
    lessons.push(days.map(day => {
      const entries = records.filter(x => String(x.date) === day.replaceAll('-', '') && hhmm(x.startTime) < t.end && hhmm(x.endTime) > t.start);
      if (!entries.length) return { subject: '', room: '', teacher: '' };
      const alternatives = [...new Map(entries.map(x => { const value = course(x); return [JSON.stringify(value), value]; })).values()];
      if (alternatives.length === 1) return { ...alternatives[0], date: day };
      return { subject: alternatives.length + ' parallele Kurse', room: '', teacher: '', cancelled: alternatives.every(x => x.cancelled), changed: false, parallel: true, alternatives, date: day };
    }));
  });
  const classes = joined(records.flatMap(x => (x.kl || []).map(v => v.name || v.longname || v.longName || '')));
  return { school, className: className || classes || 'Persönlicher Plan', periods, lessons, hasParallelLessons: lessons.some(row => row.some(l => l.parallel)) };
}
const timeMinutes = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
export function createWebUntisApi({ fetchImpl = globalThis.fetch, connectionStore = null, authorizeSettings, now = Date.now } = {}) {
  const sessions = new Map(); let requestId = 1;
  const reconnectErrors = new Map();
  let changing = false, changes = Promise.resolve();
  const json = (res, status, value) => {
    const body = JSON.stringify(value);
    // Supervisor can forward bounded responses as a whole instead of streaming them.
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'
    });
    res.end(body);
  };
  async function rpc(account, method, params = {}) {
    let response;
    const signal = AbortSignal.timeout(15000);
    try {
      response = await fetchImpl(`https://${account.host}/WebUntis/jsonrpc.do?school=${encodeURIComponent(account.school)}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(account.sessionId ? { Cookie: 'JSESSIONID=' + account.sessionId } : {}) }, body: JSON.stringify({ id: requestId++, jsonrpc: '2.0', method, params }), signal, redirect: 'error' });
    } catch {
      if (signal.aborted) throw new ApiError('Zeitüberschreitung beim Abruf von WebUntis.', 504);
      throw new ApiError('WebUntis ist vom Dashboard-Server aus nicht erreichbar. Serveradresse und Verbindung prüfen.', 502);
    }
    if (!response.ok) throw new ApiError(`Der WebUntis-Server hat mit HTTP ${response.status} geantwortet.`, [401, 403, 429].includes(response.status) ? response.status : 502);
    let text;
    try { text = await response.text(); }
    catch {
      if (signal.aborted) throw new ApiError('Zeitüberschreitung beim Abruf von WebUntis.', 504);
      throw new ApiError('Die Antwort von WebUntis wurde nicht vollständig übertragen.', 502);
    }
    if (text.length > 4_000_000) throw new ApiError('WebUntis-Antwort zu groß.', 502);
    let result; try { result = JSON.parse(text); } catch { throw new ApiError('Die WebUntis-Antwort ist ungültig.', 502); }
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new ApiError('Die WebUntis-Antwort ist ungültig.', 502);
    if (result.error) {
      if ([-8520, -8509, -8504, -8502].includes(result.error.code)) throw new ApiError('Sitzung abgelaufen. Bitte erneut verbinden.', 401);
      throw new ApiError(method === 'authenticate' ? 'Anmeldung fehlgeschlagen. Schule, Benutzername und Passwort prüfen; möglicherweise ist ein besonderer API-Zugang erforderlich.' : 'Der WebUntis-Zugang erlaubt diesen Abruf nicht oder die Sitzung ist abgelaufen.', method === 'authenticate' ? 401 : 403);
    }
    return result.result;
  }
  async function authenticate(input) {
    const account = { host: input.host, school: input.school };
    const auth = await rpc(account, 'authenticate', { user: input.username, password: input.password, client: 'FamilyDashboard' });
    if (!auth?.sessionId || typeof auth.sessionId !== 'string' || !/^[a-zA-Z0-9._-]+$/.test(auth.sessionId)) throw new ApiError('WebUntis hat keine gültige Sitzung bereitgestellt.', 502);
    const id = Number(auth.personId || auth.studentId), type = Number(auth.personType ?? (auth.studentId ? 5 : 0));
    if (!Number.isSafeInteger(id) || id <= 0 || type !== 5) {
      await rpc({ ...account, sessionId: auth.sessionId }, 'logout').catch(() => {});
      throw new ApiError('Dieser Zugang ordnet keinen persönlichen Schülerplan zu. Bitte Oskars persönlichen Schülerzugang verwenden. Ein Klassen- oder Schulplan wird nicht automatisch übernommen.', 422);
    }
    return { ...account, sessionId: auth.sessionId, id, type, cache: new Map(), grid: null, inFlight: new Map() };
  }
  const reconnect = Object.fromEntries([...CHILDREN].map(child => [child, createAutoReconnect({ now,
    saved: () => connectionStore?.get('webuntis:' + child), connected: () => sessions.has(child) || changing,
    restore: async current => {
      try {
        const session = await authenticate(connectionStore.get('webuntis:' + child));
        if (current()) { sessions.set(child, session); reconnectErrors.delete(child); }
        else await rpc(session, 'logout').catch(() => {});
      } catch (error) {
        if (current()) reconnectErrors.set(child, error instanceof ApiError ? error.message : 'Die gespeicherte Anmeldung konnte nicht geladen werden.');
        throw error;
      }
    }
  })]));
  async function loadTimetable(child, date, refresh = false, retried = false) {
    if (!sessions.has(child)) await reconnect[child].ensure();
    const account = sessions.get(child);
    if (!account) throw new ApiError('Bitte zuerst mit WebUntis verbinden.', 401);
    const days = week(date), cache = account.cache.get(days[0]);
    if (cache && now() - cache.timestamp < 60000 && !refresh) return cache.value;
    if (!account.inFlight.has(days[0])) {
      const pending = (async () => {
        account.grid ||= rpc(account, 'getTimegrid').then(value => Array.isArray(value) ? value : []).catch(() => []);
        const results = await Promise.allSettled([rpc(account, 'getTimetable', { options: {
          element: { id: account.id, type: 5 }, startDate: Number(days[0].replaceAll('-', '')), endDate: Number(days[4].replaceAll('-', '')),
          showLsText: true, showStudentgroup: true, showLsNumber: true, showSubstText: true, showInfo: true,
          klasseFields: ['id', 'name'], subjectFields: ['id', 'name', 'longname'], roomFields: ['id', 'name', 'longname'], teacherFields: ['id', 'name', 'longname']
        } }), account.grid]);
        if (results[0].status === 'rejected') { if (results[0].reason.status === 401 && sessions.get(child) === account) sessions.delete(child); throw results[0].reason; }
        if (!Array.isArray(results[0].value)) throw new ApiError('WebUntis hat keinen gültigen persönlichen Stundenplan geliefert.', 502);
        const value = { child, scope: 'student', days, updatedAt: new Date(now()).toISOString(), source: 'WebUntis', raw:results[0].value, plan: normalizeTimetable(results[0].value, { timegrid: results[1].status === 'fulfilled' ? results[1].value : [] }, days, account.school) };
        if (sessions.get(child) !== account) throw new ApiError('WebUntis-Verbindung wurde geändert. Bitte erneut laden.',409);
        account.lastSync = value.updatedAt; account.cache.set(days[0], { timestamp: now(), value }); while (account.cache.size > 8) account.cache.delete(account.cache.keys().next().value);
        return value;
      })().finally(() => account.inFlight.delete(days[0]));
      account.inFlight.set(days[0], pending);
    }
    try { return await account.inFlight.get(days[0]); }
    catch (error) {
      if (error.status === 401 && connectionStore && !retried) return loadTimetable(child,date,refresh,true);
      if (retried && error.status === 401) {
        reconnectErrors.set(child, 'WebUntis hat die Sitzung erneut abgelehnt. Bitte neu anmelden.');
        reconnect[child].failed(error);
      }
      throw error;
    }
  }
  const monitor = createWebUntisMonitor({connectionStore,load:loadTimetable,now});
  function checkSettings(req) {
    try { authorizeSettings?.(req); }
    catch { throw Object.assign(new ApiError('Bitte die Einstellungen erneut mit PIN entsperren.', 401), { settingsSessionExpired: true }); }
  }
  async function handle(req, res, url) {
    if (!url.pathname.startsWith(PREFIX + '/')) return false;
    // The bridge is bound to loopback; same-origin writes prevent cross-site login attempts.
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) { json(res, 403, { error: 'Nur lokal verfügbar.' }); return true; }
    if (req.method === 'POST' && req.headers.origin !== 'http://' + req.headers.host) { json(res, 403, { error: 'Anfrage aus fremdem Ursprung abgelehnt.' }); return true; }
    const route = url.pathname.slice(PREFIX.length);
    try {
      if (req.method === 'GET' && route === '/changes') {
        void monitor.tick();
        json(res,200,monitor.snapshot());return true;
      }
      if (req.method === 'POST' && route === '/changes/ack') {
        if (!connectionStore) throw new ApiError('App-Speicher nicht verfügbar.',503);
        const input=await body(req);
        if (typeof input.id!=='string'||!/^[a-f0-9]{32}$/.test(input.id)) throw new ApiError('Ungültiger Hinweis.');
        await monitor.acknowledge(input.id);json(res,200,monitor.snapshot());return true;
      }
      if (req.method === 'GET' && route === '/status') {
        Object.values(reconnect).forEach(r => { void r.ensure(); });
        const accounts = Object.fromEntries([...CHILDREN].map(child => {
          const session = sessions.get(child), state = reconnect[child].state();
          return [child, { ...state, ...(session
            ? { connected: true, scope: 'student', school: session.school, host: session.host, lastSync: session.lastSync || null }
            : { connected: false, ...(state.saved && reconnectErrors.has(child) ? { lastError: reconnectErrors.get(child) } : {}) }) }];
        }));
        json(res, 200, { available: true, apiVersion: 2, persistenceAvailable: !!connectionStore, accounts }); return true;
      }
      if (req.method === 'POST' && route === '/connect') {
        const input = await body(req); if (!CHILDREN.has(input.child)) throw new ApiError('Unbekanntes Kind.');
        let host; try { const u = new URL(input.host.includes('://') ? input.host : 'https://' + input.host); if (u.protocol !== 'https:' || u.port || u.username || u.password || !/^[a-z0-9-]+\.webuntis\.com$/.test(u.hostname)) throw Error(); host = u.hostname; } catch { throw new ApiError('Bitte einen gültigen HTTPS-WebUntis-Server angeben.'); }
        if (typeof input.school !== 'string' || !input.school.trim() || input.school.length > 120 || typeof input.username !== 'string' || !input.username.trim() || typeof input.password !== 'string' || !input.password || input.password.length > 1000) throw new ApiError('Schule, Benutzername und Passwort werden benötigt.');
        const saved = { host, school: input.school.trim(), username: input.username.trim(), password: input.password };
        const account = await authenticate(saved);
        try { checkSettings(req); await monitor.reset(input.child); await connectionStore?.set('webuntis:' + input.child, saved); }
        catch (error) { await rpc(account, 'logout').catch(() => {}); throw error; }
        input.password = '';
        const previous = sessions.get(input.child); if (previous) rpc(previous, 'logout').catch(() => {});
        sessions.set(input.child, account);
        reconnectErrors.delete(input.child);
        json(res, 200, { connected: true, scope: 'student', child: input.child, school: account.school }); return true;
      }
      if (req.method === 'POST' && route === '/disconnect') {
        const input = await body(req); if (!CHILDREN.has(input.child)) throw new ApiError('Unbekanntes Kind.');
        checkSettings(req);
        await connectionStore?.delete('webuntis:' + input.child);
        const account = sessions.get(input.child);
        sessions.delete(input.child);
        reconnectErrors.delete(input.child);
        if (account) void rpc(account, 'logout').catch(() => {});
        await monitor.reset(input.child);
        json(res, 200, { connected: false }); return true;
      }
      if (req.method === 'GET' && route === '/timetable') {
        const child = url.searchParams.get('child'), date = url.searchParams.get('date'); if (!CHILDREN.has(child) || !validDate(date)) throw new ApiError('Kind oder Datum ist ungültig.');
        const {raw,...value}=await loadTimetable(child,date,url.searchParams.get('refresh')==='1');
        json(res,200,value);return true;
      }
      json(res, 404, { error: 'Endpunkt nicht gefunden.' });
    } catch (error) {
      json(res, error instanceof ApiError || error.status === 409 ? error.status : 500, { error: error instanceof ApiError || error.status === 409 ? error.message : 'Verbindung konnte nicht hergestellt werden.', ...(error.settingsSessionExpired ? { settingsSessionExpired: true } : {}) });
    }
    return true;
  }
  const api = (req, res, url) => {
    if (req.method !== 'POST' || !['/connect', '/disconnect'].some(route => url.pathname === PREFIX + route)) return handle(req, res, url);
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '') || req.headers.origin !== 'http://' + req.headers.host) return handle(req, res, url);
    const task = changes.then(async () => {
      try { checkSettings(req); }
      catch (error) { json(res, error.status, { error: error.message, settingsSessionExpired: true }); return true; }
      changing = true; Object.values(reconnect).forEach(r => r.reset());
      try { return await handle(req, res, url); } finally { changing = false; }
    });
    changes = task.catch(() => {}); return task;
  };
  api.reconnect = async () => { await Promise.all(Object.values(reconnect).map(r => r.ensure())); await monitor.tick(); };
  return api;
}
