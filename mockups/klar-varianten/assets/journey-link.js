import { $, btn, esc, field } from './ui.js';
import { icon } from './icons.js';
import { store } from './data/store.js';
import { transitPreferences } from './data/transit.js';
import { findEventRoute, findEventRoutePage, googleMapsRoute } from './data/event-route.js';
import { eventRouteView, eventRouteDetails } from './event-route-view.js';
import { googleRouteView, googleRouteSidebar, googleRouteDetails, googleRouteSidebarError } from './google-route-view.js';
import { findGoogleRoutes } from './data/google-routes.js';
import { createGoogleRouteMap, googleMapFallback } from './google-route-map.js';

const prefix = 'family-dashboard:journey-request:';
let active, controller;
function cancelRoute() { controller?.abort(); controller = null; active?.map?.destroy(); if(active)active.map=null; }
function cleanup() { cancelRoute(); if (active) { active.pane.replaceChildren(); active.pane.hidden = true; } active = null; $('#modal')?.classList.remove('calendar-route-open'); }
export function attachJourneyAction(event) {
  cleanup();
  if (!document.querySelector('[data-journey-styles]')) {
    const style = document.createElement('link');style.rel='stylesheet';style.href=new URL('./journey-link.css',import.meta.url).href;style.dataset.journeyStyles='';document.head.append(style);
  }
  const form = $('#modal form'), details = $('#modal .cloud-event-details');
  const holder = form?.elements.location?.closest('label') || details;
  if (!holder) return;
  const box = document.createElement('div');
  box.className = 'calendar-journey-action';
  box.innerHTML = `<div class="calendar-route-buttons">${btn('plan-journey',icon('transit') + ' BVG-Verbindung')}${btn('plan-google-maps',icon('map') + ' Google Maps')}</div><small>Von Zuhause · Route direkt im Termin</small>`;
  box.querySelectorAll('button').forEach(button=>{button.setAttribute('aria-expanded','false');button.setAttribute('aria-controls','event-route-result');});
  holder.insertAdjacentElement('afterend', box);
  const pane = document.createElement('section');
  pane.id = 'event-route-result'; pane.className = 'event-route-panel'; pane.hidden = true;
  (form || box).insertAdjacentElement('afterend',pane);
  const prefs = transitPreferences(store.data.settings);
  active = {event,form,box,pane,provider:null,mode:'driving',fields:{origin:prefs.origin,destination:event.location || '',date:event.startDate || event.date,time:event.allDay ? '' : event.startTime || event.time || '',calendar:event.calendar}};
  const update = () => {
    box.hidden = !(form?.elements.location?.value ?? event.location ?? '').trim();
    cancelRoute(); active.result = null; pane.hidden = true; pane.replaceChildren(); $('#modal').classList.remove('calendar-route-open');
    box.querySelectorAll('button').forEach(button=>{button.setAttribute('aria-expanded','false');button.setAttribute('aria-pressed','false');});
  };
  form?.addEventListener('input',update); form?.addEventListener('change',update); update();
}
export function readJourneyRequest(token) {
  if (!/^[a-f0-9-]{36}$/i.test(token || '')) return null;
  try {
    const record = JSON.parse(sessionStorage.getItem(prefix + token));
    if (!record || Date.now() - record.created > 2 * 3600000) { sessionStorage.removeItem(prefix + token); return null; }
    return record.event;
  } catch { return null; }
}
function captureEvent(context) {
  if (!context.form) return;
  const el = name => context.form?.elements.namedItem(name), selected = context.event;
  Object.assign(context.fields, {
    destination:el('location')?.value ?? selected.location,
    date:el('startDate')?.value ?? el('date')?.value ?? selected.startDate ?? selected.date,
    time:el('allDay')?.checked || (!context.form && selected.allDay) ? '' : el('startTime')?.value ?? el('time')?.value ?? selected.startTime ?? selected.time ?? '',
    calendar:el('calendar')?.value ?? selected.calendar
  });
}
function routeHeading(context) {
  return `<header class="event-route-header"><h3>${icon(context.provider === 'bvg' ? 'transit' : 'map')}${context.provider === 'bvg' ? 'BVG-Verbindung' : 'Google Maps'}</h3>${btn('event-route-close',icon('close'),'','icon-button','Route schließen')}</header>`;
}
function editFields(context, message = '') {
  const f = context.fields;
  return `<details class="event-route-options" ${message ? 'open' : ''}><summary>Angaben ändern</summary>${message ? `<p class="hint">${esc(message)}</p>` : ''}<form data-form="event-route"><div class="field-row">${field('origin','Von · Zuhause',f.origin,'text','required maxlength="200" autocomplete="street-address"')}${field('destination','Nach · Anschrift aus dem Termin',f.destination,'text','required maxlength="500"')}</div>${context.provider === 'bvg' ? `<div class="field-row">${field('date','Fahrtdatum',f.date,'date','required')}${field('time','Terminbeginn',f.time,'time','required')}</div>` : ''}<p class="hint">Ändert nur die Routensuche. Der Kalendertermin bleibt unverändert.</p><button type="submit" class="primary">${icon('refresh')} Route anzeigen</button></form></details>`;
}
function selectGoogleRoute(context,index){
  if(active!==context||context.provider!=='google'||!Number.isInteger(index)||!context.result?.routes[index])return;
  context.selected=index;
  context.pane.querySelectorAll('.google-route-choice').forEach(choice=>{
    const selected=Number(choice.dataset.id)===index;
    choice.setAttribute('aria-pressed',String(selected));choice.setAttribute('aria-expanded',String(selected));
    choice.closest('.google-route-option').classList.toggle('is-selected',selected);
  });
  const button=context.pane.querySelector(`.google-route-choice[data-id="${index}"]`),detail=context.pane.querySelector('#event-google-route-detail');
  if(detail&&button){detail.innerHTML=googleRouteDetails(context.result,index);button.after(detail);}
  context.map?.select(index);
}
async function loadGoogleDetails(context,request){
  const current=()=>active===context&&context.provider==='google'&&context.pane.isConnected&&!request.signal.aborted;
  const sidebar=context.pane.querySelector('#event-google-routes');
  const element=context.pane.querySelector('#event-google-map');
  const fallback=message=>googleMapFallback(element,googleMapsRoute(context.fields,context.mode).embed,message);
  sidebar.setAttribute('aria-busy','true');
  try{
    const result=await findGoogleRoutes(context.fields,context.mode,request.signal,transitPreferences(store.data.settings));
    if(current()){
      context.result=result;context.selected=0;
      sidebar.innerHTML=googleRouteSidebar(result,context.mode);
      context.map?.destroy();
      const routeMap=context.map=createGoogleRouteMap(element,result,{signal:request.signal,onSelect:index=>selectGoogleRoute(context,index)});
      try{await routeMap.ready;}catch(error){if(current()){routeMap.destroy();context.map=null;fallback(error.message);}}
    }
  }catch(error){if(current()){sidebar.innerHTML=googleRouteSidebarError(error.message);fallback('Routendienst momentan nicht verfügbar.');}}
  finally{if(current())sidebar.setAttribute('aria-busy','false');}
}
async function showRoute(context) {
  cancelRoute();
  context.paging = false;
  context.result = null;
  const request = controller = new AbortController(), current = () => active === context && context.pane.isConnected && !request.signal.aborted;
  const {pane,fields:f} = context;
  pane.hidden = false; pane.setAttribute('aria-busy','true'); $('#modal').classList.add('calendar-route-open');
  context.box.querySelectorAll('button').forEach(button => {
    const selected = button.dataset.action === (context.provider === 'bvg' ? 'plan-journey' : 'plan-google-maps');
    button.setAttribute('aria-expanded',String(selected)); button.setAttribute('aria-pressed',String(selected));
  });
  if (!f.origin.trim() || !f.destination?.trim() || (context.provider === 'bvg' && !f.time)) {
    pane.innerHTML = routeHeading(context) + editFields(context,!f.origin.trim() ? 'Bitte die Startadresse ergänzen. Dauerhaft unter Einstellungen → Unterwegs speichern.' : !f.destination?.trim() ? 'Bitte die Zielanschrift ergänzen.' : 'Für diesen Termin bitte eine Uhrzeit für die Fahrt ergänzen.');
    pane.setAttribute('aria-busy','false'); pane.querySelector('input:invalid')?.focus(); return;
  }
  if (context.provider === 'google') {
    pane.innerHTML = routeHeading(context) + googleRouteView(f,context.mode) + editFields(context);
    pane.setAttribute('aria-busy','false');
    // Both the map and sidebar receive one shared Routes API result.
    void loadGoogleDetails(context,request);
  } else {
    pane.innerHTML = routeHeading(context) + '<div class="event-route-loading" role="status">'+icon('transit')+'<span>Passende Verbindung wird gesucht …<small>Erste Adresstreffer · Ankunft vor Terminbeginn</small></span></div>';
    try {
      const result = await findEventRoute(f,transitPreferences(store.data.settings),request.signal);
      if (current()) {
        context.result = result; context.selected = 0;
        pane.innerHTML = routeHeading(context) + eventRouteView(result) + editFields(context);
      }
    } catch (error) {
      if (current()) pane.innerHTML = routeHeading(context) + `<p class="event-route-error" role="alert">${esc(error.message)}</p>${btn('event-route-retry',icon('refresh')+' Erneut versuchen','','text-button')}${editFields(context)}`;
    } finally { if (current()) pane.setAttribute('aria-busy','false'); }
  }
  // Scroll only the dialog; the calendar behind it keeps its position.
  if (current()) {
    const modal = $('#modal'), heading = modal.querySelector('.dialog-head').getBoundingClientRect().height;
    const top = modal.scrollTop + context.box.getBoundingClientRect().top - modal.getBoundingClientRect().top - heading - 20;
    modal.scrollTo({top:Math.max(0,top),behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  }
}
async function pageBvgRoutes(context,direction) {
  if (context.provider !== 'bvg' || !context.result || context.paging || !['earlier','later'].includes(direction) || !context.result[direction+'Ref']) return;
  controller?.abort();
  const request = controller = new AbortController();
  const current = () => active === context && context.provider === 'bvg' && context.pane.isConnected && !request.signal.aborted;
  context.paging = true;
  const sidebar = context.pane.querySelector('.event-route-alternatives');
  sidebar.setAttribute('aria-busy','true');
  sidebar.querySelectorAll('.event-route-page').forEach(button => { button.disabled = true; });
  const status = sidebar.querySelector('.event-route-page-status');
  status.textContent = direction === 'earlier' ? 'Frühere Verbindungen werden geladen …' : 'Spätere Verbindungen werden geladen …';
  try {
    const previous = context.result, result = await findEventRoutePage(previous,direction,request.signal);
    if (!current()) return;
    if (previous.journeys !== result.journeys) context.selected = 0;
    context.result = result;
    context.pane.innerHTML = routeHeading(context) + eventRouteView(result,context.selected) + editFields(context);
    const button = context.pane.querySelector(`.event-route-page[data-id="${direction}"]`);
    if (!button.disabled) button.focus({preventScroll:true});
  } catch (error) {
    if (current()) status.textContent = error.message + ' Die bisherigen Verbindungen bleiben sichtbar.';
  } finally {
    if (current()) {
      context.paging = false;
      context.pane.querySelector('.event-route-alternatives').setAttribute('aria-busy','false');
      context.pane.querySelectorAll('.event-route-page').forEach(button => { button.disabled = !context.result[button.dataset.id+'Ref']; });
    }
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]'), context = active;
  if (!button || !context?.box.isConnected) return;
  const action = button.dataset.action;
  if (action === 'plan-journey' || action === 'plan-google-maps') {
    captureEvent(context); context.provider = action === 'plan-journey' ? 'bvg' : 'google';
    if (context.provider === 'google') context.mode = 'driving';
    showRoute(context);
  }
  if (action === 'google-route-mode') { context.mode = button.dataset.id === 'transit' ? 'transit' : 'driving'; showRoute(context); }
  if(action==='google-route-select'&&context.provider==='google'&&context.result){
    selectGoogleRoute(context,Number(button.dataset.id));
  }
  if(action==='google-route-details-retry'&&context.provider==='google'){
    cancelRoute();context.result=null;
    const request=controller=new AbortController();
    context.pane.querySelector('#event-google-routes').innerHTML='<div class="google-route-details-loading" role="status">Routendetails werden geladen …</div>';
    void loadGoogleDetails(context,request);
  }
  if (action === 'event-route-select' && context.provider === 'bvg' && context.result) {
    const index = Number(button.dataset.id);
    const routes = context.result.journeys;
    if (!Number.isInteger(index) || !routes[index]) return;
    context.selected = index;
    context.pane.querySelectorAll('.event-route-choice').forEach(choice=>choice.setAttribute('aria-pressed',String(Number(choice.dataset.id) === index)));
    context.pane.querySelector('#event-route-details').innerHTML = eventRouteDetails(context.result,index);
  }
  if (action === 'event-route-retry') showRoute(context);
  if (action === 'event-route-page') void pageBvgRoutes(context,button.dataset.id);
  if (action === 'event-route-close') { cancelRoute(); context.result = null; context.pane.hidden = true; context.pane.replaceChildren(); $('#modal').classList.remove('calendar-route-open'); context.box.querySelectorAll('button').forEach(button=>{button.setAttribute('aria-expanded','false');button.setAttribute('aria-pressed','false');}); context.box.querySelector('button')?.focus(); }
});
document.addEventListener('submit', event => {
  if (event.target.dataset.form !== 'event-route') return;
  event.preventDefault(); if (!active) return;
  Object.assign(active.fields,Object.fromEntries(new FormData(event.target))); showRoute(active);
});
$('#modal')?.addEventListener('close',cleanup);
if ($('#modal')) new MutationObserver(()=>{if(active && !active.box.isConnected) cleanup();}).observe($('#modal'),{childList:true});
window.addEventListener('pagehide',cleanup);
