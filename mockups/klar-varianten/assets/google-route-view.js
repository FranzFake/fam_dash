import { esc, btn } from './ui.js';
import { icon } from './icons.js';
import { googleMapsRoute } from './data/event-route.js';
import { transitBadge, transitProduct } from './transit-badges.js';

const time = value => {
  const ms=typeof value==='number'?value:Date.parse(value);
  return Number.isFinite(ms)?new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit'}).format(new Date(ms)):'–';
};
const duration = seconds => {
  if(!Number.isFinite(seconds)||seconds<=0)return '–';
  const minutes=Math.ceil(seconds/60);
  return minutes>=60?`${Math.floor(minutes/60)} Std.${minutes%60?' '+minutes%60+' Min.':''}`:`${minutes} Min.`;
};
const distance = meters => Number.isFinite(meters)&&meters>0?meters>=1000?new Intl.NumberFormat('de-DE',{maximumFractionDigits:1}).format(meters/1000)+' km':Math.round(meters)+' m':'Entfernung fehlt';
function transitLine(step){
  const line=step.transit?.line || {},product={SUBWAY:'subway',METRO_RAIL:'subway',COMMUTER_TRAIN:'suburban',TRAM:'tram',BUS:'bus',TROLLEYBUS:'bus',INTERCITY_BUS:'bus',HEAVY_RAIL:'regional',RAIL:'regional',HIGH_SPEED_TRAIN:'nationalExpress',LONG_DISTANCE_TRAIN:'national',FERRY:'ferry'}[line.vehicle];
  const inferred=transitProduct(line);
  return {...line,product:inferred!=='other'?inferred:product || 'other'};
}
const vehicles = route => (route.steps || []).filter(step=>step.mode==='TRANSIT'&&step.transit);
const transferLabel = steps => steps.length>1?`${steps.length-1} Umstieg${steps.length===2?'':'e'}`:steps.length?'Direktverbindung':'Nur Fußweg';
function choices(result,mode,selected){
  return `<div class="google-route-choices" role="group" aria-label="Google-Routenalternativen">${result.routes.map((route,i)=>{
    const steps=vehicles(route);
    return `<div class="google-route-option ${i===selected?'is-selected':''}"><button type="button" class="google-route-choice" data-action="google-route-select" data-id="${i}" aria-pressed="${i===selected}" aria-expanded="${i===selected}" aria-controls="event-google-route-detail"><span class="google-route-choice-head"><strong>${duration(route.durationSeconds)}</strong><span>${distance(route.distanceMeters)}</span><span class="google-route-choice-check" aria-hidden="true">${icon('check')}</span></span><span class="google-route-choice-name">${esc(route.description || (i===0?'Empfohlene Route':'Alternative '+i))}</span>${mode==='transit'?`<span class="google-route-choice-lines">${steps.map(step=>transitBadge(transitLine(step))).join('<span aria-hidden="true">›</span>') || icon('walk')}</span><span class="google-route-choice-meta">${transferLabel(steps)}${steps.length?` · ${time(steps[0].transit.departure)} – ${time(steps.at(-1).transit.arrival)}`:''}</span>`:''}</button>${i===selected?`<section id="event-google-route-detail" class="google-route-detail" aria-label="Gewählte Routendetails" aria-live="polite">${googleRouteDetails(result,selected)}</section>`:''}</div>`;
  }).join('')}</div>`;
}
function transitSteps(route){
  const compact=[];
  for(const step of route.steps || []){
    if(step.mode==='WALK'){
      if(compact.at(-1)?.mode==='WALK'){compact.at(-1).durationSeconds+=Number(step.durationSeconds)||0;continue;}
      compact.push({mode:'WALK',durationSeconds:Number(step.durationSeconds)||0});
    }else if(step.mode==='TRANSIT'&&step.transit)compact.push(step);
  }
  return `<ol class="google-route-transit-steps">${compact.map(step=>{
    if(step.mode==='WALK')return `<li class="google-route-walk">${icon('walk')}<span>${duration(step.durationSeconds)} zu Fuß</span></li>`;
    const t=step.transit;
    return `<li class="google-route-vehicle"><div class="google-route-vehicle-head">${transitBadge(transitLine(step))}<span>${duration(step.durationSeconds)}${Number.isInteger(t.stops)?` · ${t.stops} Haltestellen`:''}</span></div>${t.direction?`<p class="google-route-direction">Richtung ${esc(t.direction)}</p>`:''}<div class="google-route-stop"><time>${time(t.departure)}</time><strong>${esc(t.origin || 'Einstieg')}</strong></div><div class="google-route-stop"><time>${time(t.arrival)}</time><strong>${esc(t.destination || 'Ausstieg')}</strong></div></li>`;
  }).join('')}</ol>`;
}
export function googleRouteDetails(result,selected=0){
  const route=result.routes[selected];if(!route)return '';
  if(result.mode==='transit')return transitSteps(route);
  return `<div class="google-route-time-summary"><span>Abfahrt <strong>${time(result.updatedAt)}</strong></span>${icon('right')}<span>Ankunft ca. <strong>${time(result.updatedAt+route.durationSeconds*1000)}</strong></span></div><p class="google-route-time-note">Fahrt ab Abrufzeit · mit aktueller Verkehrslage.</p>`;
}
export function googleRouteSidebar(result,mode='driving',selected=0){
  return `<header><h4>${mode==='transit'?'Verbindungen':'Routen'} <span>${result.routes.length}</span></h4><small>${mode==='transit'?'Bahn & Bus · nächste Verbindungen':'Auto · Fahrt ab jetzt'}</small></header>${choices(result,mode,selected)}<p class="google-route-data-note">Stand ${time(result.updatedAt)} · Google Routes</p>`;
}
export function googleRouteSidebarError(message){
  return `<div class="google-route-sidebar-error"><h4>Routendetails nicht verfügbar</h4><p>${esc(message)}</p>${btn('google-route-details-retry',icon('refresh')+' Erneut laden','','text-button')}</div>`;
}

export function googleRouteView(fields,mode = 'driving') {
  const selected = mode === 'transit' ? 'transit' : 'driving', urls = googleMapsRoute(fields,selected);
  const modes = [['driving','car','Auto'],['transit','transit','Bahn & Bus']].map(([id,symbol,title])=>`<button type="button" data-action="google-route-mode" data-id="${id}" aria-pressed="${selected === id}" aria-controls="event-google-map event-google-routes">${icon(symbol)}${title}</button>`).join('');
  return `<section class="event-route-google-classic" aria-label="Google Maps"><div class="event-route-google-toolbar"><div class="event-route-modes" role="group" aria-label="Verkehrsmittel in Google Maps">${modes}</div><small>Karte verschieben · zoomen · Route antippen</small></div><div class="google-route-layout"><aside id="event-google-routes" class="google-route-sidebar" aria-label="Routendetails neben Google Maps" aria-busy="true"><div class="google-route-details-loading" role="status">${icon(selected==='transit'?'transit':'car')}<span>Routendetails werden geladen …</span></div></aside><div id="event-google-map" class="event-route-map" role="region" aria-label="Google Maps · ${selected === 'transit' ? 'Bahn und Bus' : 'Autoroute'}"><p class="google-map-loading" role="status">Google-Karte wird geladen …</p></div></div><div class="event-route-foot"><small>Route links oder direkt in der Karte auswählen.</small>${btn('event-route-retry',icon('refresh')+' Aktualisieren','','text-button')}<a href="${esc(urls.external)}" target="_blank" rel="noopener noreferrer">In Google Maps öffnen ${icon('arrow')}</a></div></section>`;
}
