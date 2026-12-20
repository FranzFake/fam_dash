import { randomBytes } from 'node:crypto';
import { googleRouteGeometry, decodeGooglePolyline } from './google-route-geometry.mjs';
import { normalizeGoogleTraffic } from '../mockups/klar-varianten/assets/data/google-route-traffic.js';

const PREFIX = '/local/familie/api/google';
const FIELDS = ['description','duration','distanceMeters','routeLabels','warnings','polyline.encodedPolyline'].map(f=>'routes.'+f).join(',');
const TRANSIT_FIELDS = ['legs.steps.travelMode','legs.steps.staticDuration','legs.steps.distanceMeters','legs.steps.transitDetails','legs.steps.polyline.encodedPolyline'].map(f=>'routes.'+f).join(',');
const TRAFFIC_FIELDS = 'routes.travelAdvisory.speedReadingIntervals';
class RouteError extends Error {
  constructor(message,status = 400,configurationRequired = false) { super(message); this.status = status; this.configurationRequired = configurationRequired; }
}
const duration = value => /^\d+(?:\.\d+)?s$/.test(value || '') ? Number(value.slice(0,-1)) : 0;
function normalizeRoute(route) {
  const path=decodeGooglePolyline(route.polyline?.encodedPolyline);
  return {
    description:route.description || '',durationSeconds:duration(route.duration),distanceMeters:route.distanceMeters || 0,
    labels:route.routeLabels || [],warnings:route.warnings || [],path,
    trafficIntervals:normalizeGoogleTraffic(path,route.travelAdvisory?.speedReadingIntervals),
    steps:(route.legs || []).flatMap(leg=>(leg.steps || []).map(step=>({
      mode:step.travelMode,durationSeconds:duration(step.staticDuration),distanceMeters:step.distanceMeters || 0,path:decodeGooglePolyline(step.polyline?.encodedPolyline),
      ...(step.transitDetails ? {transit:{
        departure:step.transitDetails.stopDetails?.departureTime,arrival:step.transitDetails.stopDetails?.arrivalTime,
        origin:step.transitDetails.stopDetails?.departureStop?.name || '',destination:step.transitDetails.stopDetails?.arrivalStop?.name || '',
        direction:step.transitDetails.headsign || '',stops:step.transitDetails.stopCount,
        line:{name:step.transitDetails.transitLine?.nameShort || step.transitDetails.transitLine?.name || 'ÖPNV',
          vehicle:step.transitDetails.transitLine?.vehicle?.type,color:step.transitDetails.transitLine?.color,textColor:step.transitDetails.transitLine?.textColor},
        agencies:(step.transitDetails.transitLine?.agencies || []).map(a=>a.name).filter(Boolean)
      }} : {})
    })))
  };
}
async function readBody(req) {
  const chunks = [];let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > 4096) throw new RouteError('Routenanfrage zu groß.',413); chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw new RouteError('Ungültige Routenanfrage.'); }
}
export function createGoogleRoutesApi({fetchImpl = globalThis.fetch,apiKey = process.env.FAMILY_GOOGLE_ROUTES_KEY || '',mapKey = process.env.FAMILY_GOOGLE_MAPS_KEY || apiKey,now = Date.now} = {}) {
  // Credentials stay here. Only normalized route data and projected map paths reach the browser.
  const cache = new Map(), pending = new Map();let active = 0;
  const send = (res,status,value) => { res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value)); };
  const prune = () => { for (const [id,entry] of cache) if (now()-entry.updatedAt > 10*60000) cache.delete(id); while (cache.size > 32) cache.delete(cache.keys().next().value); };
  async function fetchRoutes(body,mode) {
    let response;
    try {
      response = await fetchImpl('https://routes.googleapis.com/directions/v2:computeRoutes',{method:'POST',headers:{'Content-Type':'application/json','X-Goog-Api-Key':apiKey,'X-Goog-FieldMask':FIELDS+','+(mode === 'transit' ? TRANSIT_FIELDS : TRAFFIC_FIELDS)},body:JSON.stringify(body),signal:AbortSignal.timeout(20000),redirect:'error'});
    } catch { throw new RouteError('Google Routes ist momentan nicht erreichbar. Bitte erneut versuchen.',502); }
    if (!response.ok) throw new RouteError(response.status === 429 ? 'Google-Routenlimit erreicht. Bitte später erneut versuchen.' : [401,403].includes(response.status) ? 'Google-Zugang abgelehnt. Routes API, Abrechnung und Schlüsselbeschränkungen auf dem Server prüfen.' : 'Google konnte die Routen nicht berechnen. Bitte Adressen prüfen oder erneut versuchen.',response.status === 429 ? 429 : 502);
    let data;try { data = await response.json(); } catch { throw new RouteError('Google hat keine gültigen Routendaten geliefert.',502); }
    const routes = (Array.isArray(data.routes) ? data.routes : []).filter(r=>duration(r.duration)>0).slice(0,4);
    if (!routes.length) throw new RouteError('Google findet für diese Adressen keine passende Route.',422);
    return routes;
  }
  async function compute(input) {
    const body = {origin:{address:input.origin},destination:{address:input.destination},travelMode:input.mode === 'transit' ? 'TRANSIT' : 'DRIVE',computeAlternativeRoutes:true,languageCode:'de',regionCode:'DE',units:'METRIC',polylineQuality:'OVERVIEW'};
    if (input.mode === 'driving') {
      body.routingPreference = 'TRAFFIC_AWARE';
      body.extraComputations = ['TRAFFIC_ON_POLYLINE'];
      body.polylineQuality = 'HIGH_QUALITY';
    }
    if (input.mode === 'transit' && input.arrivalTime) body.arrivalTime = input.arrivalTime;
    let departure = now(), routes = await fetchRoutes(body,input.mode);
    if (input.mode === 'driving' && input.arrivalTime) {
      // DRIVE supports departureTime only. Estimate from the recommended route,
      // then recheck its forecast at that departure, with at most one correction.
      const target = Date.parse(input.arrivalTime);
      for (let attempt = 0; attempt < 2; attempt++) {
        const candidate = Math.max(now(),target - duration(routes[0].duration)*1000);
        if (candidate <= now() && departure <= now()) break;
        if (attempt && departure + duration(routes[0].duration)*1000 <= target) break;
        departure = candidate;
        body.departureTime = new Date(departure).toISOString();
        routes = await fetchRoutes(body,input.mode);
      }
    }
    const id = randomBytes(18).toString('hex'), updatedAt = now();
    const result = {id,mode:input.mode,updatedAt,...(input.arrivalTime ? {requestedArrival:input.arrivalTime,...(input.mode === 'driving' ? {departureTime:new Date(departure).toISOString()} : {})} : {}),routes:routes.map(normalizeRoute),map:googleRouteGeometry(routes.map(r=>r.polyline?.encodedPolyline || ''))};
    cache.set(id,{...result,signature:JSON.stringify(input)});prune();
    return result;
  }
  return async function handle(req,res,url) {
    if (!url.pathname.startsWith(PREFIX+'/')) return false;
    if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '')) { send(res,403,{error:'Nur lokal verfügbar.'});return true; }
    if ((req.method !== 'GET' && (req.headers.origin !== 'http://'+req.headers.host || !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))) || (req.method === 'GET' && ['cross-site','same-site'].includes(req.headers['sec-fetch-site']))) { send(res,403,{error:'Anfrage aus fremdem Ursprung abgelehnt.'});return true; }
    try {
      const route = url.pathname.slice(PREFIX.length);prune();
      if (req.method === 'GET' && route === '/status') { send(res,200,{available:true,configured:!!apiKey});return true; }
      if (req.method === 'POST' && route === '/routes') {
        const input = await readBody(req);
        if (!input || typeof input.origin !== 'string' || typeof input.destination !== 'string' || !input.origin.trim() || !input.destination.trim() || input.origin.length > 500 || input.destination.length > 500 || !['driving','transit'].includes(input.mode)) throw new RouteError('Start, Ziel und Verkehrsmittel prüfen.');
        if (!apiKey) throw new RouteError('Google-Routenliste noch nicht verbunden. Den Google-Routes-Schlüssel auf dem Server hinterlegen.',503,true);
        if (input.arrivalTime !== undefined && (typeof input.arrivalTime !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(input.arrivalTime) || !Number.isFinite(Date.parse(input.arrivalTime)) || new Date(input.arrivalTime).toISOString() !== input.arrivalTime || Date.parse(input.arrivalTime) <= now())) throw new RouteError('Die gewünschte Ankunftszeit muss gültig sein und in der Zukunft liegen.');
        const clean = {origin:input.origin.trim(),destination:input.destination.trim(),mode:input.mode,...(input.arrivalTime ? {arrivalTime:input.arrivalTime} : {})}, signature = JSON.stringify(clean);
        const memo = [...cache.values()].find(v=>v.signature === signature && now()-v.updatedAt < 60000);
        if (memo) { const {signature:unused,...value} = memo;send(res,200,value);return true; }
        if (!pending.has(signature)) {
          if (active >= 2) throw new RouteError('Routen werden bereits berechnet. Bitte kurz warten.',429);
          active++;
          pending.set(signature,compute(clean).finally(()=>{active--;pending.delete(signature);}));
        }
        send(res,200,await pending.get(signature));return true;
      }
      if (req.method === 'GET' && route === '/map') {
        const entry = cache.get(url.searchParams.get('id'));
        if (!entry) throw new RouteError('Die Routenkarte ist abgelaufen. Bitte neu laden.',404);
        if (!mapKey || !entry.map) throw new RouteError('Keine Routenkarte verfügbar.',422);
        if (active >= 2) throw new RouteError('Bitte Karte erneut laden.',429);
        const map = new URL('https://maps.googleapis.com/maps/api/staticmap');
        const viewport = entry.map;
        map.search = new URLSearchParams({size:viewport.width+'x'+viewport.height,center:viewport.center.join(','),zoom:String(viewport.zoom),scale:'2',maptype:'roadmap',language:'de',key:mapKey});
        active++;
        try {
          const response = await fetchImpl(map.href,{signal:AbortSignal.timeout(15000),redirect:'error'});
          if (!response.ok || !/^image\/(png|jpeg|gif|webp)(;|$)/i.test(response.headers.get('content-type') || '') || response.headers.has('x-staticmap-api-warning')) throw new RouteError('Karte nicht verfügbar. Maps Static API und Berechtigungen auf dem Server prüfen.',502);
          const bytes = Buffer.from(await response.arrayBuffer());
          res.writeHead(200,{'Content-Type':response.headers.get('content-type'),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(bytes);
        } catch (error) { throw error instanceof RouteError ? error : new RouteError('Google-Karte momentan nicht erreichbar.',502); }
        finally { active--; }
        return true;
      }
      send(res,404,{error:'Google-Routenendpunkt nicht gefunden.'});
    } catch (error) { send(res,error instanceof RouteError ? error.status : 500,{error:error instanceof RouteError ? error.message : 'Die Google-Routenanfrage konnte nicht verarbeitet werden.',configurationRequired:error instanceof RouteError && error.configurationRequired}); }
    return true;
  };
}
