import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { validateRecord, validateEntry, validateOrganizer, organizerSnapshot, recordKey, entryKey, emptyOrganizer, appToday, shoppingNameKey, maxShoppingPresets, validShoppingRetention } from '../mockups/klar-varianten/assets/data/organizer-schema.js';

const PREFIX = '/local/familie/api/organizer';
const error = (message,status = 400) => Object.assign(Error(message),{status});
const conflict = () => error('Dieser Eintrag wurde auf einem anderen Bildschirm geändert oder gelöscht. Bitte neu öffnen. Dein Entwurf bleibt erhalten.',409);
const recordKinds = ['notes','tasks','activities','shopping','categories'];
const mobileKinds = ['notes','shopping'];
const empty = () => ({...emptyOrganizer(),versions:{},receipts:[]});
const presetFor = ({title,quantity,attributes}) => ({title,quantity,attributes});
const hasShoppingDetails = item => Boolean(item.quantity || Object.keys(item.attributes).length);
function newShoppingPresets(items) {
  const presets = new Map();
  for (const item of items) {
    if (!hasShoppingDetails(item)) continue;
    const key = shoppingNameKey(item.title);
    presets.delete(key);
    presets.set(key,presetFor(item));
  }
  return [...presets.values()].slice(-maxShoppingPresets);
}
function rememberShoppingPreset(data, item, existing) {
  const preset = presetFor(item);
  if (existing && JSON.stringify(presetFor(existing)) === JSON.stringify(preset)) return;
  const key = shoppingNameKey(item.title);
  const sameName = existing && shoppingNameKey(existing.title) === key;
  // A bare quick add from an older client must not erase useful suggestions.
  if (!hasShoppingDetails(item) && !(sameName && hasShoppingDetails(existing))) return;
  data.shoppingPresets = [...data.shoppingPresets.filter(p => shoppingNameKey(p.title) !== key),preset].slice(-maxShoppingPresets);
}
function expireShoppingItems(state, time) {
  const hours = state.data.shoppingRetentionHours;
  if (!hours) return false;
  const cutoff = time - hours * 3600000;
  let changed = false;
  state.data.shopping = state.data.shopping.filter(item => {
    if (!item.done) return true;
    if (item.completedAt && Date.parse(item.completedAt) > cutoff) return true;
    const version = (state.versions.shopping[item.id] || item._version) + 1;
    state.versions.shopping[item.id] = version;
    changed = true;
    // Completed entries from before this feature get the full configured period.
    if (!item.completedAt) {
      item.completedAt = new Date(time).toISOString();
      item._version = version;
      return true;
    }
    return false;
  });
  return changed;
}
export function createOrganizerApi({connectionStore = null, settingsPin = process.env.FAMILY_DASHBOARD_SETTINGS_PIN || '1234', now = Date.now, currentDay = appToday} = {}) {
  if (!/^\d{4}$/.test(settingsPin)) throw Error('Die Einstellungs-PIN muss vier Ziffern enthalten.');
  const sessions = new Map(), sessionPrefix = PREFIX + '/settings/';
  let failedPins = 0, blockedUntil = 0;
  const cleanSessions = () => { for (const [token,session] of sessions) if (session.expires <= now()) sessions.delete(token); };
  const authorizeSettings = (req,{mobile = false} = {}) => {
    cleanSessions();
    const token = req.headers['x-family-settings-token'];
    const session = typeof token === 'string' && sessions.get(token);
    if (!session || session.mobile !== mobile) throw error('Bitte die Einstellungen erneut mit PIN entsperren.',401);
    session.expires = now() + 5 * 60000;return token;
  };
  let queue = Promise.resolve();
  const serial = fn => {
    const task = queue.then(fn);
    queue = task.catch(() => {});
    return task;
  };
  const json = (res,status,value) => {res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(value ? JSON.stringify(value) : undefined);};
  const current = (state = connectionStore.get('organizer') || empty()) => {
    const needsPresets = state.data?.shoppingPresets === undefined;
    state.data = organizerSnapshot(state).data;
    if (needsPresets) state.data.shoppingPresets = newShoppingPresets(state.data.shopping);
    if (!state.versions || !Array.isArray(state.receipts)) throw Error();
    for (const kind of recordKinds) state.versions[kind] ||= Object.fromEntries(state.data[kind].map(r => [r.id,r._version]));
    return state;
  };
  const handle = async function handle(req,res,url,{mobile = false} = {}) {
    const snapshotForClient = state => {
      const snapshot = organizerSnapshot(state);
      // The shared snapshot schema requires a nonempty list of activities.
      if (mobile) Object.assign(snapshot.data,{tasks:[],activities:emptyOrganizer().data.activities,entries:[]});
      return snapshot;
    };
    const sessionAction = url.pathname.startsWith(sessionPrefix) ? url.pathname.slice(sessionPrefix.length) : '';
    if (url.pathname !== PREFIX && url.pathname !== PREFIX + '/migrate' && !['unlock','lock','touch'].includes(sessionAction)) return false;
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '') || ['cross-site','same-site'].includes(req.headers['sec-fetch-site'])) {json(res,403,{error:'Nur über die App verfügbar.'});return true;}
    if (!['GET','POST'].includes(req.method) || (req.method === 'GET' && url.pathname !== PREFIX)) {json(res,405,{error:'Methode nicht erlaubt.'});return true;}
    if (req.method === 'POST' && (req.headers.origin !== 'http://' + req.headers.host || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))) {json(res,403,{error:'Anfrage aus fremdem Ursprung oder ohne JSON abgelehnt.'});return true;}
    // Also block older clients from silently reintroducing their device history.
    if (url.pathname.endsWith('/migrate')) {req.resume();json(res,410,{error:'Lokale Einträge werden nicht importiert. Bitte die Seite neu laden.'});return true;}
    if (!connectionStore) {json(res,503,{error:'Dauerhafter App-Speicher ist nicht verfügbar.'});return true;}
    try {
      if (req.method === 'GET') {
        const snapshot = snapshotForClient(current());
        if (url.searchParams.get('since') === String(snapshot.revision)) json(res,204);
        else json(res,200,snapshot);
        return true;
      }
      const chunks = []; let size = 0;
      for await (const chunk of req) {size += chunk.length; if (size > 10000000) throw error('Anfrage zu groß.',413); chunks.push(chunk);}
      let input;
      try {input = JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {throw error('Ungültige Anfrage.');}
      if (sessionAction) {
        if (!input || typeof input !== 'object' || Array.isArray(input) || size > 1024) throw error('Ungültige Anfrage.');
        if (sessionAction === 'unlock') {
          if (blockedUntil > now()) throw error('Zu viele PIN-Versuche. Bitte in einer Minute erneut versuchen.',429);
          if (blockedUntil) {blockedUntil = 0;failedPins = 0;}
          const pin = input.pin;
          if (typeof pin !== 'string' || !/^\d{4}$/.test(pin) || !timingSafeEqual(Buffer.from(pin),Buffer.from(settingsPin))) {
            if (++failedPins >= 5) blockedUntil = now() + 60000;
            throw error('PIN stimmt nicht. Erneut versuchen.',401);
          }
          failedPins = 0;cleanSessions();
          if (sessions.size >= 64) throw error('Zu viele offene Einstellungen. Bitte einen Bereich schließen.',429);
          const token = randomBytes(32).toString('hex');sessions.set(token,{mobile,expires:now() + 5 * 60000});
          json(res,200,{token});return true;
        }
        if (sessionAction === 'lock') {
          const token = req.headers['x-family-settings-token'];
          if (sessions.get(token)?.mobile === mobile) sessions.delete(token);
          json(res,204);return true;
        }
        authorizeSettings(req,{mobile});json(res,204);return true;
      }
      if (!input || !recordKey(input.operationId)) throw error('Kennung der Änderung fehlt.');
      if (mobile && input.type !== 'shopping-retention' && (input.type !== 'records' || !Array.isArray(input.changes) || input.changes.some(change => !mobileKinds.includes(change?.kind)))) throw error('Diese Änderung ist nur am Wanddashboard verfügbar.',403);
      const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex');
      const task = serial(async () => {
        if (input.type === 'reward-set' || input.type === 'shopping-retention') authorizeSettings(req,{mobile});
        const state = current(), receipt = state.receipts.find(r => r.id === input.operationId);
        if (receipt) {if (receipt.hash !== fingerprint) throw error('Kennung bereits verwendet.',409);return snapshotForClient(state);}
        const next = structuredClone(state);
        if (input.type === 'records') {
          if (!Array.isArray(input.changes) || !input.changes.length || input.changes.length > 500) throw error('Ungültige Änderungen.');
          const touched = new Set();
          for (const change of input.changes) {
            const {kind,id,version,remove} = change;
            if (!recordKinds.includes(kind) || !recordKey(id) || !Number.isSafeInteger(version) || version < 0 || touched.has(kind + ':' + id)) throw error('Ungültiger Eintrag.');
            touched.add(kind + ':' + id);
            const existing = next.data[kind].find(r => r.id === id), storedVersion = next.versions[kind][id] || 0;
            if (version !== storedVersion || (!existing && version !== 0)) throw conflict();
            if (remove && kind === 'activities') throw error('Tätigkeiten können hier nicht gelöscht werden.');
            const revision = storedVersion + 1;
            let value;
            if (!remove) {
              try {
                const raw = kind === 'shopping' && change.value && typeof change.value === 'object' ? {
                  ...change.value,
                  attributes:change.value.attributes ?? existing?.attributes,
                  completedAt:change.value.done ? (existing?.done && existing.completedAt) || new Date(now()).toISOString() : ''
                } : change.value;
                value = validateRecord(kind,raw);
              } catch {throw error('Bitte die Eingaben prüfen.');}
              if (value.id !== id) throw error('Ungültiger Eintrag.');
              if (kind === 'shopping') rememberShoppingPreset(next.data,value,existing);
            }
            next.data[kind] = next.data[kind].filter(r => r.id !== id);
            if (!remove) next.data[kind].push({...value,_version:revision});
            next.versions[kind][id] = revision;
          }
        } else if (input.type === 'shopping-retention') {
          if (!validShoppingRetention(input.hours) || !validShoppingRetention(input.expectedHours)) throw error('Bitte eine ganze Stundenzahl von 0 bis 8760 eintragen.');
          if (next.data.shoppingRetentionHours !== input.expectedHours) throw error('Die Aufbewahrungsdauer wurde zwischenzeitlich geändert. Bitte öffne die Einstellung erneut.',409);
          next.data.shoppingRetentionHours = input.hours;
          expireShoppingItems(next,now());
        } else if (input.type === 'reward-delta') {
          let entry;
          try {entry = validateEntry({...input.entry,count:0});} catch {throw error('Datum oder Person ungültig.');}
          if (entry.date !== currentDay()) throw error('Im Dashboard sind Einträge und Änderungen nur für heute möglich. Andere Tage bitte in den Einstellungen bearbeiten.',403);
          if (![1,-1].includes(input.delta) || !['claudia','marco','oskar','karl'].includes(entry.person) || !next.data.activities.some(a => a.id === entry.activity)) throw error('Datum oder Änderung ungültig.');
          const key = entryKey(entry), old = next.data.entries.find(e => entryKey(e) === key), count = (old?.count || 0) + input.delta;
          if (count < 0 || count > 99) throw error('Für diese Person sind zwischen 0 und 99 Einsätze pro Tag möglich.');
          if (old) old.count = count; else next.data.entries.push({...entry,count});
        } else if (input.type === 'reward-set') {
          let entry;
          try {entry = validateEntry(input.entry);} catch {throw error('Datum, Person oder Anzahl ungültig.');}
          if (!['claudia','marco','oskar','karl'].includes(entry.person) || !next.data.activities.some(a => a.id === entry.activity) || !Number.isInteger(input.expectedCount) || input.expectedCount < 0 || input.expectedCount > 99) throw error('Ungültige Korrektur.');
          const key = entryKey(entry), old = next.data.entries.find(e => entryKey(e) === key);
          if ((old?.count || 0) !== input.expectedCount) throw conflict();
          if (old) old.count = entry.count;else next.data.entries.push(entry);
        } else throw error('Unbekannte Änderung.');
        if (!next.data.categories.length || next.data.shopping.some(i => !next.data.categories.some(c => c.id === i.category))) throw error('Die letzte oder eine noch verwendete Einkaufsliste kann nicht gelöscht werden.',409);
        try {validateOrganizer(next.data,true);} catch {throw error('Der verfügbare Umfang des App-Speichers ist erreicht.');}
        next.revision++;
        next.receipts.push({id:input.operationId,hash:fingerprint});
        // Retain receipts durably; reject at the bound rather than silently applying an old retry twice.
        if (next.receipts.length > 100000) throw error('App-Speicher muss gewartet werden.',507);
        await connectionStore.set('organizer',next);
        return snapshotForClient(next);
      });
      json(res,200,await task);
    } catch (caught) {json(res,caught.status || 503,{error:caught.status ? caught.message : 'App-Inhalte konnten nicht dauerhaft geladen oder gespeichert werden. Bitte erneut versuchen.'});}
    return true;
  };
  handle.authorizeSettings = authorizeSettings;
  handle.revokeSettings = () => {for (const [token,session] of sessions) if (!session.mobile) sessions.delete(token);};
  handle.reconnect = () => connectionStore ? serial(async () => {
    const stored = connectionStore.get('organizer');
    if (!stored?.data?.shoppingRetentionHours || !stored.data.shopping?.some(item => item.done)) return;
    const next = current(stored);
    if (!expireShoppingItems(next,now())) return;
    next.revision++;
    await connectionStore.set('organizer',next);
  }).catch(() => {}) : Promise.resolve();
  return handle;
}
