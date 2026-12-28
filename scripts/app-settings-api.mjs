import { validateAppSettings, mergeAppSettings } from '../mockups/klar-varianten/assets/data/app-settings-schema.js';

const PREFIX = '/local/familie/api/settings';
const mobileAppearance = new Set(['nightDarkness','nightSurface','nightGray']);
const error = (message, status = 400) => Object.assign(Error(message), {status});
async function body(req) {
  let size = 0; const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 128000) throw error('Anfrage zu groß.',413);
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw error('Ungültige Anfrage.'); }
}

export function createAppSettingsApi({connectionStore = null} = {}) {
  let queue = Promise.resolve();
  const json = (res,status,value) => {res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
  function snapshot() {
    const stored = connectionStore.get('app-settings');
    if (!stored) return {apiVersion:1,revision:0,values:{}};
    if (stored.apiVersion !== 1 || !Number.isSafeInteger(stored.revision) || stored.revision < 1) throw Error();
    return {apiVersion:1,revision:stored.revision,values:validateAppSettings(stored.values)};
  }
  return async function handle(req,res,url,{mobile = false} = {}) {
    if (url.pathname !== PREFIX && url.pathname !== PREFIX + '/migrate') return false;
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '') || ['cross-site','same-site'].includes(req.headers['sec-fetch-site'])) {json(res,403,{error:'Nur über die App verfügbar.'});return true;}
    if (!['GET','POST'].includes(req.method)) {json(res,405,{error:'Methode nicht erlaubt.'});return true;}
    if (req.method === 'POST' && (req.headers.origin !== 'http://' + req.headers.host || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))) {json(res,403,{error:'Anfrage aus fremdem Ursprung oder ohne JSON abgelehnt.'});return true;}
    if (!connectionStore) {json(res,503,{error:'Dauerhafter App-Speicher ist nicht verfügbar.'});return true;}
    try {
      if (req.method === 'GET') {
        if (url.pathname !== PREFIX) {json(res,405,{error:'Methode nicht erlaubt.'});return true;}
        const current = snapshot();
        if (mobile) current.values = Object.fromEntries(Object.entries(current.values).filter(([key]) => mobileAppearance.has(key)));
        json(res,200,current);return true;
      }
      const input = await body(req), migrate = url.pathname.endsWith('/migrate');
      if (!input || Array.isArray(input) || typeof input !== 'object' || Object.keys(input).some(key => !['values',...(migrate ? [] : ['revision'])].includes(key))) throw error('Ungültige Anfrage.');
      if (!migrate && (!Number.isSafeInteger(input.revision) || input.revision < 0)) throw error('Version der App-Einstellungen fehlt. Bitte neu laden.');
      let values;
      try { values = validateAppSettings(input.values); } catch { throw error('Ungültige App-Einstellungen. Bitte Eingaben prüfen.'); }
      const task = queue.then(async () => {
        const current = snapshot();
        if (!migrate && input.revision !== current.revision) throw error('Die App-Einstellungen wurden auf einem anderen Gerät geändert. Bitte App-Werte neu laden.',409);
        let merged;
        try { merged = validateAppSettings(mergeAppSettings(current.values,values,migrate)); }
        catch { throw error('App-Einstellungen überschreiten den verfügbaren Umfang.'); }
        if (JSON.stringify(merged) === JSON.stringify(current.values)) return current;
        const next = {apiVersion:1,revision:current.revision + 1,values:merged};
        await connectionStore.set('app-settings',next);
        return next;
      });
      queue = task.catch(() => {});
      json(res,200,await task);
    } catch (caught) {json(res,caught.status || 503,{error:caught.status ? caught.message : 'App-Einstellungen konnten nicht dauerhaft geladen oder gespeichert werden. Bitte erneut versuchen.'});}
    return true;
  };
}
