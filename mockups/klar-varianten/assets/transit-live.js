import { store } from './data/store.js';
import { transitPreferences, arrivalLeadFor } from './data/transit.js';
import { berlinInstant, findLocations, findJourneys, assessJourney } from './data/transit-api.js';
import { visibleTransitRemarks } from './data/transit-remarks.js';
import { readJourneyRequest } from './journey-link.js';
import { $, esc, field, initDialogs } from './ui.js';
import { pageLayout } from './page-layout.js';
import { calendarReturn } from './calendar-return.js';
import { icon } from './icons.js';
import { initShell } from './shell.js';
import { initAppearance } from './appearance.js';

const event = readJourneyRequest(new URLSearchParams(location.search).get('anfrage'));
const dateLabel = new Intl.DateTimeFormat('de-DE', { timeZone:'Europe/Berlin', day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit' });
const today = new Intl.DateTimeFormat('sv-SE', { timeZone:'Europe/Berlin', year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date());
const stamp = value => Number.isFinite(Number(value)) ? dateLabel.format(new Date(Number(value))) : 'Zeit fehlt';
const legStamp = value => value && Number.isFinite(Date.parse(value)) ? stamp(Date.parse(value)) : 'Zeit fehlt';
const state = { fields: { origin:transitPreferences(store.data.settings).origin, destination:event?.location || '', date:event?.date || today, time:event?.time || '', child:['oskar','karl'].includes(event?.calendar) ? event.calendar : '' }, stage:'locations', from:[], to:[], results:[], selected:0, busy:false, error:'', deadline:null, updatedAt:null, buffer:3 };
let requestController;
function candidates(name, label, list) {
  return `<label class="field">${label}<select name="${name}" required>${list.map((place,i) => `<option value="${i}" ${String(state.fields[name]) === String(i) ? 'selected' : ''}>${esc(place.name)}${place.type === 'stop' ? ' · Haltestelle' : ''}</option>`).join('')}</select></label>`;
}
function searchForm() {
  const s = transitPreferences(store.data.settings), f = state.fields;
  return `<section class="live-search"><div class="live-search-heading">${icon('calendar')}<div><h2>${esc(event?.title || 'Verbindung planen')}</h2><p>${event ? 'Adresse und Zeit aus dem ausgewählten Kalendertermin' : 'Keine Terminübergabe vorhanden oder nach zwei Stunden abgelaufen. Angaben bitte ergänzen.'}</p></div></div><form id="journey-search"><fieldset ${state.busy ? 'disabled' : ''}>${field('origin','Von · Zuhause',f.origin,'text','required maxlength="200" autocomplete="street-address"')}${field('destination','Nach · Ort aus dem Termin',f.destination,'text','required maxlength="500" placeholder="Vollständige Adresse oder eindeutiger Ort"')}<div class="field-row">${field('date','Termindatum',f.date,'date','required')}${field('time','Terminbeginn',f.time,'time','required')}</div><label class="field">Für wen?<select name="child" required><option value="">Person auswählen</option>${[['oskar','Oskar'],['karl','Karl']].map(([id,name])=>`<option value="${id}" ${f.child===id?'selected':''}>${name} · ${arrivalLeadFor(s,id)} Min. vorher ankommen</option>`).join('')}</select></label><p class="hint">Fußwege gehören zur Verbindung. Zusätzlich ${s.boardingBuffer} Minuten Einstiegspuffer; bei Umstiegen mindestens ${Math.max(3,s.boardingBuffer)} Minuten einplanen.</p>${state.stage==='journeys' ? `<div class="live-location-choices"><h3>Gefundene Adressen</h3><p class="hint">Der erste Treffer ist jeweils vorausgewählt. Bei Bedarf ändern.</p>${candidates('fromChoice','Gefundener Start',state.from)}${candidates('toChoice','Gefundenes Ziel',state.to)}</div>` : ''}<button class="primary live-search-submit" type="submit">${icon('transit')}${state.busy ? 'Verbindung wird gesucht …' : state.stage==='locations' ? 'Adressen suchen' : 'Verbindungen anzeigen'}</button></fieldset></form>${state.error ? `<p class="live-error" role="alert">${esc(state.error)}</p>` : ''}<a class="transit-settings-link" href="./einstellungen.html#transit-settings">${icon('settings')} Startadresse & Vorlauf dauerhaft einstellen</a><p class="live-source">Adress- und Fahrplanabfragen gehen direkt an <a href="https://v6.bvg.transport.rest/" target="_blank" rel="noopener noreferrer">transport.rest</a>, einen unabhängigen BVG-Datendienst. Aktualität der Fahrtdaten hängt vom Anbieter ab. Die Suche speichert den Termin nicht in iCloud.</p></section>`;
}
function tripSummary(journey, index) {
  const a = assessJourney(journey,state.deadline,state.buffer), chosen=index===state.selected;
  return `<button class="live-trip ${chosen?'chosen':''}" data-trip="${index}" aria-pressed="${chosen}"><span class="live-trip-times"><small>${a.usable?'Zuhause losgehen':'Verbindung prüfen'}</small><strong>${Number.isFinite(a.leave)?stamp(a.leave):'Zeit fehlt'}</strong><span>Ankunft ${stamp(a.arrival)}</span></span><span class="live-trip-lines">${a.vehicles.map(l=>`<b class="transit-line">${esc(l.line?.name || 'ÖPNV')}</b>`).join('') || icon('walk')}<small>${a.vehicles.length ? `${Math.max(0,a.vehicles.length-1)} Umstieg${a.vehicles.length===2?'':'e'}` : 'Fußweg'}</small></span><span class="live-trip-status ${a.usable?'':'unusable'}">${esc(a.reason || 'Rechtzeitig erreichbar · Datenstand beachten')}</span></button>`;
}
function journeyDetails(journey) {
  const a = assessJourney(journey,state.deadline,state.buffer);
  return `<section class="live-trip-details"><header><h2>Dein Weg</h2><span>Gewünschte Ankunft: <b>${stamp(state.deadline)}</b></span></header>${a.reason ? `<p class="live-error">${esc(a.reason)}. Diese Fahrt ist keine passende Empfehlung.</p>` : ''}<p class="hint">Losgehzeit enthält ${state.buffer} Minuten zusätzlichen Puffer. Die Schritte zeigen die vom Anbieter gelieferten Zeiten in Berlin; Prognosen sind gekennzeichnet.</p><ol class="live-legs">${journey.legs.map((leg,i) => {
    const platform = leg.departurePlatform || leg.plannedDeparturePlatform, platformChange = leg.departurePlatform && leg.plannedDeparturePlatform && leg.departurePlatform!==leg.plannedDeparturePlatform;
    const departure=leg.departure || leg.plannedDeparture, arrival=leg.arrival || leg.plannedArrival;
    const prognosis = leg.departureDelay != null || leg.arrivalDelay != null;
    return `<li class="${leg.cancelled?'leg-cancelled':''}"><span class="live-step">${i+1}</span><div class="live-leg-head">${leg.walking?icon('walk'):`<b class="transit-line">${esc(leg.line?.name || 'ÖPNV')}</b>`}<h3>${leg.walking?'Zu Fuß':esc(leg.direction ? 'Richtung '+leg.direction : 'Fahrtrichtung nicht angegeben')}</h3><small>${prognosis?'Prognose':'Planzeit'}${leg.cancelled?' · FÄLLT AUS':''}</small></div><p><strong>${legStamp(departure)}</strong> ${esc(leg.origin?.name || leg.origin?.address || 'Start')}</p>${platform?`<p class="live-platform">${platformChange?'Geänderter Bahnsteig':'Bahnsteig / Steig'} <b>${esc(platform)}</b>${platformChange?` · geplant ${esc(leg.plannedDeparturePlatform)}`:''}</p>`:''}${prognosis && leg.plannedDeparture?`<small class="live-scheduled">Geplante Abfahrt ${legStamp(leg.plannedDeparture)}</small>`:''}<p><strong>${legStamp(arrival)}</strong> ${esc(leg.destination?.name || leg.destination?.address || 'Ziel')}</p>${visibleTransitRemarks(leg.remarks).map(r=>`<p class="live-remark">${esc(r.text || r.summary)}</p>`).join('')}</li>`;
  }).join('')}</ol></section>`;
}
function render() {
  const content = `<div class="live-page">${searchForm()}<div class="live-results" aria-busy="${state.busy}">${state.results.length ? `<div class="live-results-heading"><h2>${state.results.length} Verbindung${state.results.length===1?'':'en'}</h2><p>Abruf: ${stamp(state.updatedAt)} · Zeiten in Europe/Berlin. Vor der Fahrt erneut prüfen.</p></div><div class="live-trip-list">${state.results.map(tripSummary).join('')}</div>${journeyDetails(state.results[state.selected])}` : `<div class="live-empty">${icon('transit')}<h2>${state.busy?'Fahrplan wird abgefragt …':state.error?'Keine Verbindung angezeigt':'Vom Termin zur Verbindung'}</h2><p>${state.error?'Suche anpassen oder erneut abfragen.':'Adresse prüfen, Start und Ziel auswählen und die Verbindung anzeigen lassen.'}</p><p>Die Ankunft wird aus Terminbeginn minus eingestelltem Vorlauf berechnet.</p></div>`}</div></div>`;
  $('#app').innerHTML = pageLayout('transit','BVG-Verbindung','Von Zuhause zum Kalendertermin',`<a class="transit-back" href="${esc(calendarReturn().href)}">${icon('left')} Kalender</a>`,content);
  $('.nav-main').insertAdjacentHTML('beforeend',`<a class="nav-link active" aria-current="page" href="./fahrt.html${location.search}">${icon('transit')}<span>Unterwegs</span></a>`);
}
function capture(form) { Object.assign(state.fields,Object.fromEntries(new FormData(form))); }
document.addEventListener('change', e => {
  if (e.target.form?.id !== 'journey-search') return;
  const changedPlace = ['origin','destination'].includes(e.target.name);
  capture(e.target.form);state.results=[];
  if (changedPlace) { state.stage='locations';state.from=[];state.to=[];delete state.fields.fromChoice;delete state.fields.toChoice; }
  state.error='';render();
});
document.addEventListener('click', e => { const button=e.target.closest('[data-trip]');if(button){state.selected=Number(button.dataset.trip);render();} });
document.addEventListener('submit', async event => {
  if(event.target.id!=='journey-search')return;event.preventDefault();if(state.busy)return;
  capture(event.target);const f={...state.fields},prefs=transitPreferences(store.data.settings);
  let deadline;
  try { if(!['oskar','karl'].includes(f.child))throw Error('Bitte Oskar oder Karl auswählen.');deadline=berlinInstant(f.date,f.time)-arrivalLeadFor(prefs,f.child)*60000;if(deadline<=Date.now())throw Error('Die gewünschte Ankunft liegt in der Vergangenheit. Bitte Datum und Uhrzeit prüfen.'); }
  catch(error){state.error=error.message;render();return;}
  requestController?.abort();const controller=requestController=new AbortController();
  state.busy=true;state.error='';state.results=[];render();
  try {
    if(state.stage==='locations'){
      const [from,to]=await Promise.all([findLocations(f.origin,controller.signal,false),findLocations(f.destination,controller.signal)]);
      if(!from.length||!to.length)throw Error('Start oder Ziel wurde nicht gefunden. Bitte die vollständige Adresse einschließlich Berlin angeben.');
      state.from=from;state.to=to;state.fields.fromChoice='0';state.fields.toChoice='0';state.stage='journeys';
    }else{
      const from=state.from[Number(f.fromChoice)],to=state.to[Number(f.toChoice)];
      if(f.fromChoice===''||f.toChoice===''||!from||!to)throw Error('Bitte Start und Ziel auswählen.');
      state.deadline=deadline;state.buffer=prefs.boardingBuffer;
      state.results=await findJourneys(from,to,deadline,Math.max(3,prefs.boardingBuffer),controller.signal);
      state.results.sort((a,b)=>Number(assessJourney(b,deadline,state.buffer).usable)-Number(assessJourney(a,deadline,state.buffer).usable));
      state.selected=0;state.updatedAt=Date.now();
      if(!state.results.length)throw Error('Für diese Ankunft wurden keine Verbindungen gefunden. Bitte Zeit oder Ziel prüfen.');
    }
  }catch(error){if(!controller.signal.aborted)state.error=error.message;}
  finally{if(requestController===controller){state.busy=false;render();}}
});
window.addEventListener('pagehide',()=>requestController?.abort());
initDialogs();initShell();render();initAppearance(()=>store.data.settings);
