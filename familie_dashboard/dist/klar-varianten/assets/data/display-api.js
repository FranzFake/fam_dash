import { apiPath } from './api-path.js';

export async function displayRequest(action, value, settingsToken = '') {
  const controller = new AbortController(), timeout = setTimeout(() => controller.abort(),20000);
  try {
    const response = await fetch(apiPath('display') + '/' + action,{method:value === undefined ? 'GET' : 'POST',credentials:'same-origin',cache:'no-store',headers:{...(value === undefined ? {} : {'Content-Type':'application/json'}),...(settingsToken ? {'X-Family-Settings-Token':settingsToken} : {})},...(value === undefined ? {} : {body:JSON.stringify(value)}),signal:controller.signal});
    const result = await response.json().catch(() => null);
    if (response.status === 401 && result?.directLoginRequired) {
      const target='/login?next='+encodeURIComponent('/local/familie/');
      if (window.frameElement?.hasAttribute('data-dashboard-page')) window.parent.location.replace(target);
      else location.replace(target);
    }
    if (!response.ok) throw Object.assign(Error(result?.error || 'Displaysperre ist nicht erreichbar.'),{status:response.status});
    if (result?.apiVersion !== 1 || typeof result.locked !== 'boolean') throw Error('Der Display-Dienst muss aktualisiert werden.');
    return result;
  } catch (error) {
    if (error.name === 'AbortError') throw Error('Displaysperre ist nicht erreichbar. Bitte erneut versuchen.');
    throw error;
  } finally {clearTimeout(timeout);}
}
