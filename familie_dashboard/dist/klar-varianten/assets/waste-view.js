import { wasteRequest } from './data/waste.js';
import { wasteBins, wasteDay, wasteDistance, wasteReminder } from './data/waste-schema.js';
import { esc, dialog } from './ui.js';
import { icon } from './icons.js';

let state=null,error='',pending=null,initialized=false,receivedAt=0;
const binImage=id=>new URL('./waste-bins/'+id+'.png',import.meta.url).href;
const binIcon=id=>`<span class="waste-bin waste-bin-${id}" aria-hidden="true"><img src="${binImage(id)}" alt="" width="22" height="40"></span>`;
function calendarIcons(date){
  if(!state?.enabled)return '';
  const events=state.calendarEvents||state.events;
  return wasteBins.filter(bin=>events.some(event=>event.date===date&&event.bin===bin.id)).map(bin=>{
    const stale=events.some(event=>event.date===date&&event.bin===bin.id&&event.stale);
    const title=bin.name+' · Abholung'+(stale?' · Stand prüfen':'');
    return `<img class="calendar-waste-bin ${stale?'is-stale':''}" data-waste-bin="${bin.id}" src="${binImage(bin.id)}" alt="${esc(title)}" title="${esc(title)}" width="16" height="29">`;
  }).join('');
}
export const wasteCalendarBadges=date=>`<span class="calendar-waste-icons" data-waste-date="${date}">${calendarIcons(date)}</span>`;
const dateLabel=date=>new Intl.DateTimeFormat('de-DE',{weekday:'short',day:'numeric',month:'short',timeZone:'Europe/Berlin'}).format(new Date(date+'T12:00:00Z'));
const time=()=>new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit'}).format(new Date());
const relative=(date,day)=>{const n=wasteDistance(date,day);return n===0?'Heute':n===1?'Morgen':`In ${n} Tagen`;};
const eventFlags=event=>`${event.shifted?'<small>Termin verschoben</small>':''}${event.stale?'<small>Stand prüfen</small>':''}${event.manual?'<small>Eigener Termin</small>':''}`;
function card(){
  if(!state?.enabled)return '';
  const day=wasteDay(),offline=Boolean(error||Date.now()-receivedAt>90000);
  const rows=state.statuses.map(status=>{
    const bin=wasteBins.find(b=>b.id===status.bin),event=state.events.find(e=>e.bin===status.bin&&e.date>=day);
    const urgent=event&&!offline&&!event.stale&&wasteReminder(event,state,day,time());
    return `<div class="waste-next-row ${urgent?'waste-due':''}">${binIcon(bin.id)}<span><strong>${esc(bin.name)}</strong><small>${event?esc(dateLabel(event.date)):status.state==='pending'?'Wird geprüft …':status.state==='error'?'Verbindung prüfen':'Termine ausstehend'}</small></span><b>${event?relative(event.date,day):'–'}</b></div>`;
  }).join('');
  return `<section class="waste-card" aria-label="Nächste Müllabholungen"><button type="button" data-action="waste-open" class="waste-card-button"><span class="waste-card-heading">${icon('trash')}<strong>Müllabfuhr</strong>${icon('right')}</span>${rows}${offline?'<span class="waste-card-status">Offline · letzter gespeicherter Stand</span>':state.statuses.some(s=>s.state==='error'||s.state==='stale')?'<span class="waste-card-status">Abfrage unvollständig · Details ansehen</span>':''}</button></section>`;
}
export const wasteSlot=()=>'<div data-waste-slot hidden></div>';
function render(){
  document.querySelectorAll('[data-waste-slot]').forEach(el=>{const html=card();el.hidden=!html;if(el.wasteHtml!==html){el.innerHTML=html;el.wasteHtml=html;}});
  document.querySelectorAll('[data-waste-date]').forEach(el=>{const html=calendarIcons(el.dataset.wasteDate);if(el.wasteHtml!==html){el.innerHTML=html;el.wasteHtml=html;}});
  const contents=document.querySelector('#modal[data-waste-dialog] [data-waste-content]');
  if(contents&&document.querySelector('#modal').open)contents.innerHTML=details();
}
function details(){
  const day=wasteDay(),events=(state?.events||[]).filter(e=>e.date>=day).slice(0,40);
  return `<p class="waste-dialog-intro">Nächste Abholungen · ${state?.refreshing?'Anbieter werden gerade geprüft …':'automatische Aktualisierung einmal täglich'}</p>${error?`<p class="waste-provider-warning" role="status">${esc(error)} Letzter gespeicherter Stand.</p>`:''}<div class="waste-source-status">${(state?.statuses||[]).map(s=>`<div><strong>${esc(wasteBins.find(b=>b.id===s.bin)?.name)} · ${esc(s.provider)}</strong><span>${s.checkedAt?'Geprüft '+esc(new Intl.DateTimeFormat('de-DE',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Berlin'}).format(new Date(s.checkedAt))):s.state==='manual'?'Eigene Termine':'Prüfung ausstehend'}</span>${s.message?`<small class="${s.state==='error'?'waste-provider-warning':''}">${esc(s.message)}</small>`:''}</div>`).join('')}</div><div class="waste-collection-list">${events.map(e=>`<article>${binIcon(e.bin)}<span><strong>${esc(wasteBins.find(b=>b.id===e.bin).name)}</strong><time datetime="${esc(e.date)}">${dateLabel(e.date)}</time>${eventFlags(e)}</span><b>${relative(e.date,day)}</b></article>`).join('')||'<p class="hint">Noch keine kommenden Abholtermine veröffentlicht.</p>'}</div><p class="hint">Adresse, Tonnenarten und Erinnerung unter Einstellungen → Haushalt → Müllabfuhr. Abholzeiten werden vom Anbieter nicht angegeben.</p>`;
}
async function refresh(){
  if(document.visibilityState==='hidden'||pending)return pending;
  pending=(async()=>{try{const previous=state?.calendarSync?.checkedAt;state=await wasteRequest();receivedAt=Date.now();error='';if(state.calendarSync?.state==='ok'&&state.calendarSync.checkedAt!==previous)window.dispatchEvent(new CustomEvent('icloud-events-changed'));}catch(caught){error=caught.message;}finally{pending=null;render();}})();return pending;
}
export function initWaste(){
  if(initialized)return;initialized=true;
  document.addEventListener('click',event=>{
    if(!event.target.closest('[data-action="waste-open"]'))return;
    dialog('Müllabfuhr',`<div data-waste-content>${details()}</div>`);
    const d=document.querySelector('#modal');d.dataset.wasteDialog='';d.addEventListener('close',()=>{delete d.dataset.wasteDialog;},{once:true});void refresh();
  });
  window.addEventListener('family-render',render);
  window.addEventListener('online',()=>void refresh());
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void refresh();});
  setInterval(()=>{render();void refresh();},30000);
  render();void refresh();
}
