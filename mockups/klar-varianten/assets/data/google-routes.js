import { apiPath } from './api-path.js';
const endpoint = apiPath('google');
export async function findGoogleRoutes(event,mode,signal) {
  const response = await fetch(endpoint+'/routes',{
    method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',cache:'no-store',signal,
    body:JSON.stringify({origin:event.origin,destination:event.destination,mode:mode === 'transit' ? 'transit' : 'driving'})
  });
  let data;try { data = await response.json(); } catch { data = null; }
  if (!response.ok) {
    const error = new Error(response.status === 404 ? 'Die Google-Routenliste ist auf dem Verbindungsdienst noch nicht eingerichtet. Die Karte ist weiterhin verfügbar.' : data?.error || 'Die Google-Routen konnten nicht geladen werden.');
    error.configurationRequired = response.status === 404 || !!data?.configurationRequired;throw error;
  }
  if (!/^[a-f\d]{36}$/.test(data?.id || '') || !Array.isArray(data.routes) || !data.routes.length) throw Error('Google hat keine gültigen Routen geliefert.');
  return data;
}
export function googleRouteMap(result) {
  // A new view/retry must reload the image even when the route response is cached.
  // Selecting another route keeps the existing image element and URL.
  return endpoint+'/map?'+new URLSearchParams({id:result.id,v:String(Date.now())});
}
