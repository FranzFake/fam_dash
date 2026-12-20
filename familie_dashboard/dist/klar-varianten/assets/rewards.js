import { recordId } from './data/record-id.js';
import { rewards } from './data/rewards.js';
import { winnerChips, monthLabel, personCircle } from './rewards-view.js';
import { today, shift, monthShift, week, label, validDate } from './dates.js';
import { $, esc, btn, iconBtn, field, dialog, closeDialog, toast, initDialogs } from './ui.js';
import { pageLayout } from './page-layout.js';
import { initShell } from './shell.js';
import { initAppearance } from './appearance.js';
import { store } from './data/store.js';
import { icon } from './icons.js';

const params=new URLSearchParams(location.search);
const rewardPeople=rewards.people;
let activity=rewards.activity(params.get('taetigkeit')).id;
let selected=validDate(params.get('tag'))?params.get('tag'):today(),month=selected.slice(0,7);
let pickerOpen=false,changing=false, retryRewardChange=null;
let renderedDay=today();
const current=()=>rewards.activity(activity);
function totalsDay(date){const counts=rewards.dayCounts(activity,date);return rewardPeople.map(p=>({...p,count:counts[p.id]}));}
function calendar(){
  const first=month+'-01',start=week(first)[0],last=shift(monthShift(first,1),-1),end=week(last)[6],days=Math.round((new Date(end+'T12:00:00Z')-new Date(start+'T12:00:00Z'))/86400000)+1;
  return `<section class="reward-calendar" aria-label="Monatskalender"><header><div><h2>${monthLabel(month)}</h2><p>Heute eintragen · andere Tage nur ansehen</p></div><div>${iconBtn('reward-prev','left','Vorheriger Monat')}${btn('reward-today','Heute')}${iconBtn('reward-next','right','Nächster Monat')}</div></header><div class="reward-weekdays">${['Montag','Dienstag','Mittwoch','Donnerstag','Freitag','Samstag','Sonntag'].map(d=>`<span>${d}</span>`).join('')}</div><div class="reward-month-grid" style="--reward-weeks:${days/7}">${Array.from({length:days},(_,i)=>{
    const date=shift(start,i),people=totalsDay(date).filter(p=>p.count),total=people.reduce((sum,p)=>sum+p.count,0),outside=date.slice(0,7)!==month;
    return `<button class="reward-day ${outside?'outside':''} ${date===selected?'selected':''} ${date===today()?'today':''}" data-action="reward-day" data-id="${date}" aria-pressed="${date===selected}" aria-label="${label(date,{day:'numeric',month:'long'})}: ${people.map(p=>`${p.name} ${p.count} Mal`).join(', ')||'kein Eintrag'}${date===today()?', Einträge bearbeiten':', nur ansehen'}"><time>${Number(date.slice(-2))}${date===today()?'<em>Heute</em>':''}${total?`<small class="reward-day-total">${total} ×</small>`:''}</time><span class="reward-day-entries">${people.map(p=>Array.from({length:p.count},()=>personCircle(p)).join('')).join('')}</span>${!people.length&&date===today()?'<span class="reward-day-add">+</span>':''}</button>`;
  }).join('')}</div></section>`;
}
function summaryCard(period){
  const year=month.slice(0,4),annual=period==='year',summary=annual?rewards.yearSummary(activity,year):rewards.summary(activity,month);
  return `<section class="reward-stat-card reward-${period}-summary" aria-label="${annual?'Jahreszähler':'Monatszähler'}"><header><span>${annual?'Jahreszähler':'Monatszähler'}</span>${icon(annual?'trophy':'calendar')}</header><h2>${annual?year:label(month+'-01',{month:'long'})}</h2><div class="reward-stat-total"><strong>${summary.total}</strong><span>Einsätze</span></div><div class="reward-stat-people">${summary.counts.map(p=>`<div class="reward-stat-person" data-reward-person="${p.id}">${personCircle(p)}<span>${esc(p.name)}</span><b>${p.count}</b></div>`).join('')}</div></section>`;
}
function history(){const past=rewards.wins(activity);return `<section class="reward-history"><h3>${icon('trophy')} Bisherige Monatssiege</h3>${winnerChips(activity)}<div class="reward-history-list">${past.map(h=>`<button data-action="reward-month" data-id="${h.month}"><span>${monthLabel(h.month)}</span><strong>${h.leaders.map(p=>p.name).join(' & ')}</strong><small>${h.leaders.length>1?'Gleichstand · ':''}${h.counts.map(p=>p.count).join(' : ')}</small></button>`).join('')||'<p class="hint">Noch kein abgeschlossener Monat.</p>'}</div><p class="reward-history-note">Nur abgeschlossene Monate zählen. Bei Gleichstand gewinnen alle mit dem Höchstwert.</p></section>`;}
function render(){
  renderedDay=today();
  const a=current(),summary=rewards.summary(activity,month),closed=month<today().slice(0,7);
  $('#app').innerHTML=pageLayout('rewards','Belohnungen','Monatskalender & Jahresübersicht',`<a class="reward-back" href="./">${icon('left')} Kalender</a>${btn('reward-open-picker',icon('plus')+' Heute eintragen','','primary')}`,`<div class="reward-detail-page reward-initials-calendar reward-concept-duell"><div class="reward-activity-tabs" role="group" aria-label="Tätigkeit auswählen">${rewards.data.activities.map(item=>`<button data-action="reward-activity" data-id="${esc(item.id)}" aria-pressed="${item.id===activity}">${icon(item.icon)}${esc(item.name)}</button>`).join('')}${btn('reward-activity-add',icon('plus')+' Tätigkeit','','text-button')}</div><div class="reward-detail-layout">${calendar()}<aside class="reward-detail-aside"><div class="reward-current-activity">${icon(a.icon)}<div><h2>${esc(a.name)}</h2><p>${esc(a.verb)} · Ein Kreis = ein Einsatz</p></div></div><div class="reward-summary-grid">${summaryCard('month')}${summaryCard('year')}</div><p class="reward-leader">${summary.leaders.length?(summary.leaders.length>1?'Gleichstand':summary.leaders[0].name+(closed?' gewinnt':' liegt vorn')):'Noch keine Einträge'}${closed?'':' · Monat läuft'}</p><section class="reward-entry-help"><h3>${rewardPeople.map(p=>personCircle(p)).join('')}</h3><p>Heute auswählen und eine Person antippen. Mehrfach helfen? Mehrfach antippen. Andere Tage können nur in den geschützten Einstellungen geändert werden.</p>${btn('reward-open-picker',icon('plus')+' Heute eintragen')}</section>${history()}</aside></div><p class="reward-data-note">${icon('info')} ${rewards.available?'Zentral in der App gespeichert \u00b7 f\u00fcr alle Bildschirme':'App-Speicher nicht erreichbar'} \u00b7 unabh\u00e4ngig von iCloud</p></div>`);
  const url=new URL(location.href);url.searchParams.delete('konzept');url.searchParams.set('taetigkeit',activity);url.searchParams.set('tag',selected);url.searchParams.delete('eintragen');window.history.replaceState(null,'',url);
}
function pickerEntries(){
  const counts=totalsDay(selected).filter(p=>p.count),editable=selected===today();
  return `<div class="reward-picker-existing-heading"><h3>Bereits eingetragen</h3><span>${counts.reduce((sum,p)=>sum+p.count,0)} Einsätze</span></div><div class="reward-picker-entries">${counts.map(p=>Array.from({length:p.count},(_,i)=>editable?`<button type="button" class="reward-remove-entry" data-action="reward-remove-person" data-id="${p.id}" aria-label="${p.name}: Einsatz ${i+1} entfernen" title="Einmal ${p.name} entfernen">${personCircle(p)}<span aria-hidden="true">−</span></button>`:`<span aria-label="${p.name}: ein Einsatz">${personCircle(p)}</span>`).join('')).join('')||'<p class="hint">Für diesen Tag ist noch niemand eingetragen.</p>'}</div>${editable?'<p class="reward-picker-hint">Zum Entfernen einen eingetragenen Kreis antippen.</p>':''}`;
}
function openPicker(){
  if(selected!==today()){
    retryRewardChange=null;pickerOpen=true;
    dialog(label(selected,{weekday:'long',day:'numeric',month:'long'}),`<div class="reward-person-picker reward-picker-readonly"><p class="reward-picker-activity">${icon(current().icon)} ${esc(current().name)}</p><p class="reward-picker-tip">${icon('lock')} Dieser Tag kann hier nur angesehen werden. Einträge und Änderungen sind im Dashboard nur für heute möglich.</p><div id="reward-picker-existing">${pickerEntries()}</div><p class="reward-picker-tip">Korrekturen sind unter <a href="./einstellungen.html#reward-entry-settings">Einstellungen → Belohnungen</a> mit PIN möglich.</p><div class="form-actions">${btn('close','Schließen','','primary')}</div></div>`);return;
  }
  if(retryRewardChange){retryRewardChange();return;}
  pickerOpen=true;const counts=rewards.dayCounts(activity,selected);
  dialog(label(selected,{weekday:'long',day:'numeric',month:'long'}),`<div class="reward-person-picker"><p class="reward-picker-activity">${icon(current().icon)} ${esc(current().name)} · ${esc(current().verb)}</p><p class="reward-picker-prompt">Wer hat geholfen?</p><div class="reward-person-options">${rewardPeople.map(p=>`<button type="button" class="reward-person-add" data-action="reward-add-person" data-id="${p.id}" data-reward-person="${p.id}">${personCircle(p)}<strong>${p.name}</strong><span>+1 hinzufügen</span><small data-person-count="${p.id}">${counts[p.id]} × an diesem Tag</small></button>`).join('')}</div><p class="reward-picker-tip">Jeder Tipp zählt. Auch mehrmals für dieselbe Person.</p><div id="reward-picker-existing">${pickerEntries()}</div><p class="reward-inline-status" id="reward-save-status" role="status">Änderungen werden sofort gespeichert.</p><div class="form-actions">${btn('close','Fertig','','primary')}</div></div>`);
}
async function changePerson(person,delta,chosenActivity=activity,chosenDate=selected){
  if(chosenDate!==today()){retryRewardChange=null;toast('Nur Einträge für heute sind hier möglich.');if(pickerOpen)openPicker();return;}
  if(changing)return;
  changing=true;
  const buttons=[...document.querySelectorAll('[data-action="reward-add-person"], [data-action="reward-remove-person"]')];
  buttons.forEach(button=>button.disabled=true);
  const status=$('#reward-save-status');if(status)status.textContent='Wird in der App gespeichert …';
  try{
    await rewards.changeEntry(chosenActivity,chosenDate,person,delta);retryRewardChange=null;
    if(!pickerOpen){render();return;}
    render();
    $('#reward-picker-existing').innerHTML=pickerEntries();
    const counts=rewards.dayCounts(activity,selected);
    for(const p of rewardPeople)$(`[data-person-count="${p.id}"]`).textContent=`${counts[p.id]} × an diesem Tag`;
    const name=rewardPeople.find(p=>p.id===person).name;
    $('#reward-save-status').textContent=`${name}: ${delta>0?'einmal hinzugefügt':'einen Einsatz entfernt'} · für alle Bildschirme gespeichert`;
    if(delta<0)$(`[data-action="reward-add-person"][data-id="${person}"]`).focus({preventScroll:true});
  }catch(error){
    const status=$('#reward-save-status');
    if(!error.status||error.status>=500){
      retryRewardChange=()=>changePerson(person,delta,chosenActivity,chosenDate);
      if(status){status.textContent=error.message+' ';const retry=document.createElement('button');retry.type='button';retry.dataset.action='reward-retry';retry.textContent='Speicherung erneut prüfen';status.append(retry);}
    }else {retryRewardChange=null;if(status)status.textContent=error.message;}
  }
  finally{changing=false;document.querySelectorAll('[data-action="reward-add-person"], [data-action="reward-remove-person"]').forEach(button=>button.disabled=!!retryRewardChange);}
}
document.addEventListener('click',event=>{
  const target=event.target.closest('[data-action]');if(!target)return;const action=target.dataset.action,id=target.dataset.id;
  if(action==='reward-retry'){retryRewardChange?.();return;}
  if(action==='reward-day'){if(!validDate(id))return;selected=id;month=id.slice(0,7);render();openPicker();return;}
  if(action==='reward-open-picker'){selected=today();month=selected.slice(0,7);render();openPicker();return;}
  if(action==='reward-add-person'||action==='reward-remove-person'){if(pickerOpen&&!retryRewardChange)changePerson(id,action==='reward-add-person'?1:-1);return;}
  if(['reward-prev','reward-next','reward-today','reward-month','reward-activity'].includes(action)){
    if(action==='reward-activity')activity=rewards.activity(id).id;
    if(action==='reward-today'){selected=today();month=selected.slice(0,7);}
    if(action==='reward-month')month=id;
    if(action==='reward-prev'||action==='reward-next')month=monthShift(month+'-01',action==='reward-prev'?-1:1).slice(0,7);
    if(selected.slice(0,7)!==month)selected=month+'-01';
    render();return;
  }
  if(action==='reward-activity-add')dialog('Neue Tätigkeit',`<form data-form="reward-activity">${field('name','Bezeichnung','','text','required maxlength="60" placeholder="z. B. Staubsaugen"')}${field('goal','Gemeinsames Monatsziel',30,'number','required min="1" max="100" step="1"')}<div class="form-actions">${btn('close','Abbrechen')}<button class="primary" type="submit">Hinzufügen</button></div></form>`);
});
document.addEventListener('submit',async event=>{
  const form=event.target;if(form.dataset.form!=='reward-activity')return;
  event.preventDefault();if(form.dataset.saving)return;form.dataset.saving='true';const fields=new FormData(form),submit=form.querySelector('[type="submit"]');submit.disabled=true;
  try{const created=await rewards.addActivity(fields.get('name'),Number(fields.get('goal')),form.dataset.id ||= recordId());activity=created.id;closeDialog();render();toast('Tätigkeit hinzugefügt');}catch(error){toast(error.message);}finally{delete form.dataset.saving;submit.disabled=false;}
});
window.addEventListener('family-rewards',()=>{
  if(changing||retryRewardChange)return;
  render();
  if(pickerOpen){openPicker();}
});
initDialogs();$('#modal').addEventListener('close',()=>{pickerOpen=false;const day=$(`[data-action="reward-day"][data-id="${selected}"]`);day?.focus({preventScroll:true});});
initShell();render();initAppearance(()=>store.data.settings);
if(params.get('eintragen')==='1')openPicker();
function refreshDay(){if(renderedDay!==today()){render();if(pickerOpen)openPicker();}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshDay();});
setInterval(refreshDay,30000);
