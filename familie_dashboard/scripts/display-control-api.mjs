import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const PREFIX = '/local/familie/api/display';
export const DISPLAY_LOCK_ENTITY = 'binary_sensor.familien_dashboard_gesperrt';
const screenPattern = /^(?:switch|light)\.[a-z0-9_]{1,200}$/;
const failure = (message, status = 400) => Object.assign(Error(message), {status});
const json = (res, status, value) => {
  res.writeHead(status, {'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
  res.end(JSON.stringify(value));
};
async function readBody(req) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {size += chunk.length;if (size > 2048) throw failure('Anfrage zu groß.',413);chunks.push(chunk);}
  try {const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error();return value;}
  catch {throw failure('Ungültige Anfrage.');}
}

export function createDisplayControlApi({connectionStore = null, authorizeSettings, revokeSettings = () => {}, fetchImpl = globalThis.fetch, supervisorToken = process.env.SUPERVISOR_TOKEN || '', now = Date.now} = {}) {
  let queue = Promise.resolve(), syncError = '', synced = false, reconnecting;
  const serial = task => {const next = queue.then(task);queue = next.catch(() => {});return next;};
  function current() {
    if (!connectionStore) throw failure('Dauerhafter App-Speicher ist nicht verfügbar.',503);
    const value = connectionStore.get('display-control') || {apiVersion:1,revision:0,locked:false,screenEntity:'',pin:null,failedPins:0,blockedUntil:0};
    if (value.apiVersion !== 1 || !Number.isSafeInteger(value.revision) || value.revision < 0 || typeof value.locked !== 'boolean' || typeof value.screenEntity !== 'string' || value.screenEntity && !screenPattern.test(value.screenEntity) || !Number.isInteger(value.failedPins) || value.failedPins < 0 || !Number.isFinite(value.blockedUntil) || value.pin && (!/^[a-f0-9]{32}$/.test(value.pin.salt) || !/^[a-f0-9]{64}$/.test(value.pin.hash))) throw failure('Displaysperre konnte nicht geladen werden. App-Speicher prüfen.',503);
    return value;
  }
  const snapshot = value => ({apiVersion:1,revision:value.revision,locked:value.locked,pinConfigured:!!value.pin,screenConfigured:!!value.screenEntity,homeAssistantAvailable:!!supervisorToken,synced,error:syncError,statusEntity:DISPLAY_LOCK_ENTITY});
  async function ha(route, value, allowMissing = false) {
    if (!supervisorToken) throw failure('Home Assistant ist nur über das aktualisierte Add-on verbunden.',503);
    const controller = new AbortController(), timer = setTimeout(() => controller.abort(),6000);
    try {
      const response = await fetchImpl('http://supervisor/core/api/' + route,{method:value === undefined ? 'GET' : 'POST',headers:{Authorization:'Bearer ' + supervisorToken,...(value === undefined ? {} : {'Content-Type':'application/json'})},...(value === undefined ? {} : {body:JSON.stringify(value)}),signal:controller.signal});
      if (allowMissing && response.status === 404) return null;
      if (!response.ok) throw Error();
      return await response.json();
    } catch {throw failure('Home Assistant nicht erreichbar. Add-on-Berechtigung und Bildschirm-Entität prüfen.',502);}
    finally {clearTimeout(timer);}
  }
  async function sync(value, force = false) {
    try {
      const state = value.locked ? 'on' : 'off';
      const existing = force ? null : await ha('states/' + DISPLAY_LOCK_ENTITY,undefined,true);
      if (!existing || existing.state !== state) await ha('states/' + DISPLAY_LOCK_ENTITY,{state,attributes:{friendly_name:'Familien-Dashboard gesperrt',icon:'mdi:monitor-lock',locked:value.locked}});
      synced = true;syncError = '';
    } catch (error) {synced = false;syncError = error.message;}
  }
  const handle = async (req,res,url) => {
    if (!url.pathname.startsWith(PREFIX + '/')) return false;
    const action = url.pathname.slice(PREFIX.length + 1);
    if (!['status','config','deactivate','unlock'].includes(action)) {json(res,404,{error:'Nicht gefunden.'});return true;}
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '') || ['cross-site','same-site'].includes(req.headers['sec-fetch-site'])) {json(res,403,{error:'Nur über die App verfügbar.'});return true;}
    if (!['GET','POST'].includes(req.method) || req.method === 'GET' && !['status','config'].includes(action) || req.method === 'POST' && action === 'status') {json(res,405,{error:'Methode nicht erlaubt.'});return true;}
    if (req.method === 'POST' && (req.headers.origin !== 'http://' + req.headers.host || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))) {json(res,403,{error:'Anfrage aus fremdem Ursprung oder ohne JSON abgelehnt.'});return true;}
    try {
      if (action === 'status') {json(res,200,snapshot(current()));return true;}
      if (action === 'config') {
        if (current().locked) throw failure('Dashboard zuerst mit der Display-PIN freigeben.',423);
        authorizeSettings(req);
        if (req.method === 'GET') {
          let screens = [], error = '';
          if (supervisorToken) {
            try {
              const states = await ha('states');
              if (!Array.isArray(states)) throw Error();
              screens = states.filter(s => screenPattern.test(s.entity_id || '')).map(s => ({id:s.entity_id,name:typeof s.attributes?.friendly_name === 'string' ? s.attributes.friendly_name.slice(0,200) : s.entity_id})).sort((a,b)=>a.name.localeCompare(b.name,'de'));
            } catch {error = 'Bildschirm-Entitäten konnten nicht geladen werden. Die Kennung kann direkt eingetragen werden.';}
          }
          const value = current();json(res,200,{...snapshot(value),screenEntity:value.screenEntity,screens,configError:error});return true;
        }
      }
      const input = await readBody(req);
      const result = await serial(async () => {
        const value = current();
        if (action === 'config') {
          if (value.locked) throw failure('Dashboard zuerst freigeben.',423);
          authorizeSettings(req);
          if (Object.keys(input).some(k => !['revision','screenEntity','newPin'].includes(k)) || input.revision !== value.revision) throw failure('Display-Einstellungen wurden geändert. Bitte neu laden.',409);
          if (typeof input.screenEntity !== 'string' || input.screenEntity && !screenPattern.test(input.screenEntity) || input.newPin !== undefined && (typeof input.newPin !== 'string' || !/^\d{4}$/.test(input.newPin))) throw failure('Bildschirm-Entität und vierstellige Display-PIN prüfen.');
          const next = {...value,screenEntity:input.screenEntity,revision:value.revision + 1};
          if (input.newPin !== undefined) {
            const salt = randomBytes(16).toString('hex');
            next.pin = {salt,hash:(await derive(input.newPin,salt,32)).toString('hex')};next.failedPins = 0;next.blockedUntil = 0;
          }
          await connectionStore.set('display-control',next);
          return {...snapshot(next),screenEntity:next.screenEntity};
        }
        if (action === 'deactivate') {
          if (Object.keys(input).length) throw failure('Ungültige Anfrage.');
          if (!value.pin) throw failure('Zuerst unter Einstellungen → Allgemein → Displaysperre eine eigene PIN festlegen.',409);
          if (value.locked) return snapshot(value);
          const next = {...value,locked:true,revision:value.revision + 1};
          // Save before touching the screen or publishing the automation condition.
          await connectionStore.set('display-control',next);revokeSettings();
          await sync(next,true);
          let screenError = '';
          if (next.screenEntity) {
            try {await ha('services/' + next.screenEntity.split('.')[0] + '/turn_off',{entity_id:next.screenEntity});}
            catch {screenError = 'Dashboard gesperrt. Der Bildschirm konnte nicht ausgeschaltet werden.';}
          } else screenError = 'Dashboard gesperrt. Zum Ausschalten noch die Bildschirm-Entität in den Einstellungen festlegen.';
          return {...snapshot(next),screenError};
        }
        if (Object.keys(input).some(k => k !== 'pin') || typeof input.pin !== 'string' || !/^\d{4}$/.test(input.pin)) throw failure('Vierstellige Display-PIN eingeben.');
        if (value.blockedUntil > now()) throw failure('Zu viele PIN-Versuche. Bitte in einer Minute erneut versuchen.',429);
        if (!value.pin) throw failure('Es ist noch keine Display-PIN eingerichtet.',409);
        const hash = await derive(input.pin,value.pin.salt,32);
        if (!timingSafeEqual(hash,Buffer.from(value.pin.hash,'hex'))) {
          const failedPins = (value.blockedUntil ? 0 : value.failedPins) + 1;
          await connectionStore.set('display-control',{...value,failedPins,blockedUntil:failedPins >= 5 ? now() + 60000 : 0});
          throw failure('Display-PIN stimmt nicht.',401);
        }
        const next = {...value,locked:false,failedPins:0,blockedUntil:0,revision:value.revision + 1};
        await connectionStore.set('display-control',next);await sync(next,true);
        return snapshot(next);
      });
      json(res,200,result);
    } catch (error) {json(res,error.status || 503,{error:error.status ? error.message : 'Displaysperre konnte nicht dauerhaft gespeichert werden. Bitte erneut versuchen.'});}
    return true;
  };
  handle.isLocked = () => {try {return current().locked;} catch {return true;}};
  handle.guard = (req,res,url) => {
    if (!url.pathname.startsWith('/local/familie/api/') || url.pathname === '/local/familie/api/runtime' || url.pathname.startsWith(PREFIX + '/')) return false;
    if (!handle.isLocked()) return false;
    req.resume();json(res,423,{error:'Dashboard ist deaktiviert. Bitte mit der Display-PIN freigeben.',displayLocked:true});return true;
  };
  handle.reconnect = () => {
    if (!supervisorToken || !connectionStore) return Promise.resolve();
    if (!reconnecting) reconnecting = serial(() => sync(current())).catch(() => {}).finally(() => {reconnecting = null;});
    return reconnecting;
  };
  return handle;
}
