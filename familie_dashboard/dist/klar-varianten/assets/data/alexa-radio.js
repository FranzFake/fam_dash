import { apiPath } from './api-path.js';

export async function alexaRadio(route, { value, token } = {}) {
  const response = await fetch(apiPath('alexa-radio') + '/' + route, {
    method: value === undefined ? 'GET' : 'POST', cache: 'no-store', credentials: 'same-origin',
    headers: { ...(value === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { 'X-Family-Settings-Token': token } : {}) },
    ...(value === undefined ? {} : { body: JSON.stringify(value) }),
    signal: AbortSignal.timeout(route === 'control' ? 21000 : 8000)
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) throw Error(result?.error || 'Die Alexa-Steuerung ist gerade nicht erreichbar.');
  return result;
}
