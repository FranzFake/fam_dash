import { esc, btn } from './ui.js';
import { icon } from './icons.js';
import { assessJourney } from './data/transit-api.js';
import { visibleTransitRemarks } from './data/transit-remarks.js';
import { transitBadge, transitProduct } from './transit-badges.js';
const time = value => Number.isFinite(value) ? new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit'}).format(new Date(value)) : '–';
const stamp = value => time(Date.parse(value));

const minutes = leg => Math.max(0,Math.round((Date.parse(leg.arrival || leg.plannedArrival)-Date.parse(leg.departure || leg.plannedDeparture))/60000));
const place = (value,fallback) => esc(value?.name || value?.address || fallback);
const choices = result => result.journeys || [result.journey];
const transfers = vehicles => vehicles.length > 1 ? `${vehicles.length-1} Umstieg${vehicles.length === 2 ? '' : 'e'}` : vehicles.length ? 'Direkt' : 'Nur Fußweg';
function routeChoice(result,journey,index,selected) {
  const a = assessJourney(journey,result.deadline,result.buffer), walking = journey.legs.filter(l=>l.walking).reduce((sum,l)=>sum+minutes(l),0);
  return `<button type="button" class="event-route-choice" data-action="event-route-select" data-id="${index}" aria-pressed="${index === selected}" aria-controls="event-route-details"><span class="event-route-choice-label">Verbindung ${index+1}<span class="event-route-choice-check">${icon('check')}</span></span><span class="event-route-choice-time"><strong>${time(a.leave)}</strong>${icon('right')}<strong>${time(a.arrival)}</strong><b>${a.duration} Min.</b></span><span class="event-route-choice-lines">${a.vehicles.map(l=>transitBadge(l.line)).join(`<span class="event-route-change" aria-hidden="true">›</span>`) || icon('walk')}</span><span class="event-route-choice-meta">${transfers(a.vehicles)}${walking ? ` · ${walking} Min. zu Fuß` : ''}</span>${a.reason ? `<span class="event-route-choice-warning">${esc(a.reason)}</span>` : ''}</button>`;
}
function remarks(leg) {
  return visibleTransitRemarks(leg.remarks).map(r=>`<p class="event-route-remark">${esc(r.text || r.summary)}</p>`).join('');
}
function walkLeg(leg) {
  return `<li class="event-route-walk">${icon('walk')}<span><b>${minutes(leg)} Min. zu Fuß</b><span> bis ${place(leg.destination,'zum Ziel')}</span></span><small>${stamp(leg.departure || leg.plannedDeparture)} – ${stamp(leg.arrival || leg.plannedArrival)}</small>${remarks(leg)}</li>`;
}
function vehicleLeg(leg) {
  const departure = leg.departure || leg.plannedDeparture, arrival = leg.arrival || leg.plannedArrival;
  const platform = leg.departurePlatform || leg.plannedDeparturePlatform;
  const changed = leg.departurePlatform && leg.plannedDeparturePlatform && leg.departurePlatform !== leg.plannedDeparturePlatform;
  const prognosis = leg.departureDelay != null || leg.arrivalDelay != null;
  return `<li class="event-route-vehicle event-route-vehicle-${transitProduct(leg.line)}"><div class="event-route-vehicle-head">${transitBadge(leg.line)}<strong>${esc(leg.direction ? 'Richtung ' + leg.direction : 'Fahrt')}</strong><span>${minutes(leg)} Min.</span></div><div class="event-route-stop"><time>${stamp(departure)}</time><strong>${place(leg.origin,'Start')}</strong></div>${platform ? `<p class="event-route-platform">${changed ? 'Geänderter Bahnsteig' : 'Bahnsteig / Steig'} <b>${esc(platform)}</b>${changed ? ` · geplant ${esc(leg.plannedDeparturePlatform)}` : ''}</p>` : ''}<div class="event-route-stop"><time>${stamp(arrival)}</time><strong>${place(leg.destination,'Ziel')}</strong></div><small class="event-route-prognosis">${prognosis ? 'Prognose' : 'Planzeit'}${leg.departureDelay && leg.plannedDeparture ? ` · Abfahrt geplant ${stamp(leg.plannedDeparture)}` : ''}</small>${remarks(leg)}</li>`;
}
export function eventRouteDetails(result,selected = 0) {
  const journey = choices(result)[selected], {deadline,lead,buffer} = result, a = assessJourney(journey,deadline,buffer);
  return `<h4 class="event-route-detail-title">Verbindung ${selected+1}<span>${a.duration} Min. · ${transfers(a.vehicles)}</span></h4>${a.reason ? `<p class="event-route-error" role="alert">${esc(a.reason)}.${a.reachable ? ` Gewünschte Ankunft spätestens ${time(deadline)} Uhr.` : ' Bitte Verbindungen aktualisieren.'}</p>` : ''}<div class="event-route-summary"><div><small>Zuhause losgehen</small><strong>${time(a.leave)}</strong><span>${buffer} Min. Puffer inklusive</span></div>${icon('right')}<div><small>Ankunft am Ziel</small><strong>${time(a.arrival)}</strong><span>${lead ? `${lead} Min. vor Terminbeginn eingeplant` : 'Zum Terminbeginn eingeplant'}</span></div></div><ol class="event-route-legs">${journey.legs.map(leg=>leg.walking ? walkLeg(leg) : vehicleLeg(leg)).join('')}</ol>`;
}
export function eventRouteView(result,selected = 0) {
  const routes = choices(result);
  const paging = (direction,label) => `<button type="button" class="event-route-page" data-action="event-route-page" data-id="${direction}" ${result[direction+'Ref'] ? '' : 'disabled'}>${icon(direction === 'earlier' ? 'left' : 'right')}${label}</button>`;
  const late = routes.some(j => assessJourney(j,result.deadline,result.buffer).late);
  return `<p class="event-route-addresses">${icon('home')}${esc(result.origin.name)} ${icon('right')} ${esc(result.destination.name)}</p><div class="event-route-layout"><aside class="event-route-alternatives" aria-label="Alternative BVG-Verbindungen"><header><h4>Verbindungen <span>${routes.length}</span></h4><small>Losgehen → Ankunft · mit Puffer<br>Ankunftsziel ${time(result.deadline)}</small></header>${paging('earlier','Früher')}<div class="event-route-choice-list">${routes.map((journey,i)=>routeChoice(result,journey,i,selected)).join('')}</div>${paging('later','Später')}<p class="event-route-page-status" role="status">${esc(result.pageMessage || '')}</p><p class="event-route-list-note">${late ? 'Spätere Ankünfte sind gekennzeichnet. Ankunftsziel beachten.' : 'Alle angezeigten Fahrten erreichen das Ankunftsziel rechtzeitig.'}</p></aside><section id="event-route-details" class="event-route-details" aria-label="Gewählte Verbindung" aria-live="polite">${eventRouteDetails(result,selected)}</section></div><div class="event-route-foot"><small>Stand ${time(result.updatedAt)} · Daten: transport.rest · Zeiten in Berlin</small>${btn('event-route-retry',icon('refresh') + ' Aktualisieren','','text-button')}</div>`;
}
