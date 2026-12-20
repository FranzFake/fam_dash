import { apiPath } from './api-path.js';

// The short-lived correction permission stays in this page's memory only.
export function createSettingsAccess({fetchImpl = globalThis.fetch} = {}) {
  let token = '', lastTouch = 0, touching = null;
  async function request(action,value = {},credential = token) {
    const controller = new AbortController(), timer = setTimeout(()=>controller.abort(),8000);
    try {
      const response = await fetchImpl(apiPath('organizer') + '/settings/' + action,{method:'POST',credentials:'same-origin',cache:'no-store',keepalive:action === 'lock',headers:{'Content-Type':'application/json',...(credential ? {'X-Family-Settings-Token':credential} : {})},body:JSON.stringify(value),signal:controller.signal});
      const result = response.status === 204 ? null : await response.json().catch(()=>null);
      if (!response.ok) throw Object.assign(Error(result?.error || 'Einstellungen sind nicht erreichbar. Bitte Verbindung prüfen.'),{status:response.status});
      return result;
    } catch (error) {
      if (error.status) throw error;
      throw Error('Einstellungen sind nicht erreichbar. Bitte Verbindung prüfen.');
    } finally {clearTimeout(timer);}
  }
  return {
    get token() {return token;},
    async unlock(pin) {
      const result = await request('unlock',{pin},'');
      if (!/^[a-f0-9]{64}$/.test(result?.token || '')) throw Error('Der Einstellungsdienst muss aktualisiert werden.');
      token = result.token;lastTouch = Date.now();
    },
    lock() {const credential = token;token = '';lastTouch = 0;return credential ? request('lock',{},credential) : Promise.resolve();},
    touch() {
      if (!token || Date.now() - lastTouch < 60000) return Promise.resolve();
      if (!touching) {
        const credential = token;
        touching = request('touch',{},credential).then(()=>{if (token === credential) lastTouch = Date.now();}).catch(error=>{if (token === credential) throw error;}).finally(()=>{touching = null;});
      }
      return touching;
    }
  };
}
export const settingsAccess = createSettingsAccess();
