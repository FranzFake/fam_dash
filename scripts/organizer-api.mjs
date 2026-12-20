import { createHash } from 'node:crypto';
import { validateRecord, validateEntry, validateOrganizer, organizerSnapshot, recordKey, entryKey, defaultActivities, appToday } from '../mockups/klar-varianten/assets/data/organizer-schema.js';

const PREFIX = '/local/familie/api/organizer';
const error = (message,status = 400) => Object.assign(Error(message),{status});
const conflict = () => error('Dieser Eintrag wurde auf einem anderen Bildschirm geändert oder gelöscht. Bitte neu öffnen. Dein Entwurf bleibt erhalten.',409);
const empty = () => ({apiVersion:1,revision:0,data:{notes:[],tasks:[],activities:defaultActivities().map(a => ({...a,_version:1})),entries:[]},versions:{notes:{},tasks:{},activities:Object.fromEntries(defaultActivities().map(a => [a.id,1]))},receipts:[]});
export function createOrganizerApi({connectionStore = null} = {}) {
  let queue = Promise.resolve();
  const json = (res,status,value) => {res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(value ? JSON.stringify(value) : undefined);};
  const current = () => {
    const state = connectionStore.get('organizer') || empty();
    organizerSnapshot(state);
    if (!state.versions || !Array.isArray(state.receipts)) throw Error();
    return state;
  };
  return async function handle(req,res,url) {
    if (url.pathname !== PREFIX && url.pathname !== PREFIX + '/migrate') return false;
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '') || ['cross-site','same-site'].includes(req.headers['sec-fetch-site'])) {json(res,403,{error:'Nur über die App verfügbar.'});return true;}
    if (!['GET','POST'].includes(req.method) || (req.method === 'GET' && url.pathname !== PREFIX)) {json(res,405,{error:'Methode nicht erlaubt.'});return true;}
    if (req.method === 'POST' && (req.headers.origin !== 'http://' + req.headers.host || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))) {json(res,403,{error:'Anfrage aus fremdem Ursprung oder ohne JSON abgelehnt.'});return true;}
    if (!connectionStore) {json(res,503,{error:'Dauerhafter App-Speicher ist nicht verfügbar.'});return true;}
    try {
      if (req.method === 'GET') {
        const snapshot = organizerSnapshot(current());
        if (url.searchParams.get('since') === String(snapshot.revision)) json(res,204);
        else json(res,200,snapshot);
        return true;
      }
      const chunks = []; let size = 0;
      for await (const chunk of req) {size += chunk.length; if (size > 10000000) throw error('Anfrage zu groß.',413); chunks.push(chunk);}
      let input;
      try {input = JSON.parse(Buffer.concat(chunks).toString('utf8'));} catch {throw error('Ungültige Anfrage.');}
      if (!input || !recordKey(input.operationId)) throw error('Kennung der Änderung fehlt.');
      const fingerprint = createHash('sha256').update(JSON.stringify(input)).digest('hex');
      const task = queue.then(async () => {
        const state = current(), receipt = state.receipts.find(r => r.id === input.operationId);
        if (receipt) {if (receipt.hash !== fingerprint) throw error('Kennung bereits verwendet.',409);return organizerSnapshot(state);}
        const next = structuredClone(state);
        if (url.pathname.endsWith('/migrate')) {
          let legacy;
          try {legacy = validateOrganizer(input.data);} catch {throw error('Vorhandene Browserdaten sind ungültig.');}
          for (const kind of ['notes','tasks','activities']) for (const record of legacy[kind]) {
            // A tombstone also counts as present: old browsers cannot resurrect deletions.
            if (Object.hasOwn(next.versions[kind],record.id)) {
              if (kind !== 'activities' || state.revision !== 0) continue;
              next.data.activities = next.data.activities.filter(a => a.id !== record.id);
            }
            next.versions[kind][record.id] = 1; next.data[kind].push({...record,_version:1});
          }
          const keys = new Set(next.data.entries.map(entryKey));
          for (const entry of legacy.entries) if (!keys.has(entryKey(entry)) && entry.date <= appToday()) {next.data.entries.push(entry);keys.add(entryKey(entry));}
        } else if (input.type === 'records') {
          if (!Array.isArray(input.changes) || !input.changes.length || input.changes.length > 500) throw error('Ungültige Änderungen.');
          const touched = new Set();
          for (const change of input.changes) {
            const {kind,id,version,remove} = change;
            if (!['notes','tasks','activities'].includes(kind) || !recordKey(id) || !Number.isSafeInteger(version) || version < 0 || touched.has(kind + id)) throw error('Ungültiger Eintrag.');
            touched.add(kind + id);
            const existing = next.data[kind].find(r => r.id === id), storedVersion = next.versions[kind][id] || 0;
            if (version !== storedVersion || (!existing && version !== 0)) throw conflict();
            if (remove && kind === 'activities') throw error('Tätigkeiten können hier nicht gelöscht werden.');
            const revision = storedVersion + 1;
            let value;
            if (!remove) {try {value = validateRecord(kind,change.value);} catch {throw error('Bitte die Eingaben prüfen.');} if (value.id !== id) throw error('Ungültiger Eintrag.');}
            next.data[kind] = next.data[kind].filter(r => r.id !== id);
            if (!remove) next.data[kind].push({...value,_version:revision});
            next.versions[kind][id] = revision;
          }
        } else if (input.type === 'reward-delta') {
          let entry;
          try {entry = validateEntry({...input.entry,count:0});} catch {throw error('Datum oder Person ungültig.');}
          if (![1,-1].includes(input.delta) || !['claudia','marco','oskar','karl'].includes(entry.person) || entry.date > appToday() || !next.data.activities.some(a => a.id === entry.activity)) throw error('Datum oder Änderung ungültig.');
          const key = entryKey(entry), old = next.data.entries.find(e => entryKey(e) === key), count = (old?.count || 0) + input.delta;
          if (count < 0 || count > 99) throw error('Für diese Person sind zwischen 0 und 99 Einsätze pro Tag möglich.');
          if (old) old.count = count; else next.data.entries.push({...entry,count});
        } else throw error('Unbekannte Änderung.');
        try {validateOrganizer(next.data,true);} catch {throw error('Der verfügbare Umfang des App-Speichers ist erreicht.');}
        next.revision++;
        next.receipts.push({id:input.operationId,hash:fingerprint});
        // Retain receipts durably; reject at the bound rather than silently applying an old retry twice.
        if (next.receipts.length > 100000) throw error('App-Speicher muss gewartet werden.',507);
        await connectionStore.set('organizer',next);
        return organizerSnapshot(next);
      });
      queue = task.catch(() => {});
      json(res,200,await task);
    } catch (caught) {json(res,caught.status || 503,{error:caught.status ? caught.message : 'App-Inhalte konnten nicht dauerhaft geladen oder gespeichert werden. Bitte erneut versuchen.'});}
    return true;
  };
}
