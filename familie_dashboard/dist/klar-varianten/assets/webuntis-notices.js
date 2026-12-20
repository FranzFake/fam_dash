import { webuntis } from './data/webuntis.js';
import { webUntisNoticeWindow, webUntisLocalTime } from './data/webuntis-notice-settings.js';
import { esc, person, toast } from './ui.js';
import { icon } from './icons.js';

let initialized=false;
export function initWebUntisNotices() {
  if(initialized)return;initialized=true;
  const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('./webuntis-notices.css',import.meta.url).href;document.head.append(css);
  let snapshot=null,offset=0,pending=null,lastError='',lastSuccess=0,focusSeen=new Set(),generation=0;
  const isSettings=location.pathname.endsWith('/einstellungen.html');
  const items=notice=>`<ul class="untis-change-items">${notice.items.map(item=>`<li><strong>${esc(item.start)}–${esc(item.end)} · ${esc(item.subject)}</strong>${item.details.map(detail=>`<span>${esc(detail)}</span>`).join('')}</li>`).join('')}</ul>`;
  const current=()=>snapshot?.windowActive&&snapshot.date===webUntisLocalTime(Date.now()+offset).date&&webUntisNoticeWindow(snapshot.config,Date.now()+offset)&&Date.now()-lastSuccess<90000?snapshot.notices||[]:[];
  function render() {
    const notices=current(),unseen=notices.filter(n=>!n.acknowledgedAt),mode=snapshot?.config?.mode||'signal';
    const status=document.querySelector('[data-untis-check-status]');
    if(status){
      const accounts=Object.entries(snapshot?.accounts||{}).filter(([,s])=>s.configured);
      status.textContent=lastError||(!accounts.length?'Kein persönlicher WebUntis-Zugang verbunden.':accounts.map(([child,s])=>`${person(child).name}: ${s.error|| (s.checkedAt?'zuletzt geprüft '+new Intl.DateTimeFormat('de-DE',{timeZone:'Europe/Berlin',hour:'2-digit',minute:'2-digit'}).format(new Date(s.checkedAt))+' Uhr':'Prüfung steht noch aus')}`).join(' · '));
    }
    let host=document.getElementById('untis-notice-host');
    if(!isSettings&&!host){
      const stack=document.querySelector('.notes-stack'),header=document.querySelector('.section-top');
      if(stack||header){host=document.createElement('section');host.id='untis-notice-host';host.setAttribute('aria-label','WebUntis-Stundenplanänderungen');host.setAttribute('aria-live','polite');if(stack)stack.prepend(host);else header.after(host);}
    }
    if(host){
      const html=unseen.map(n=>`<article class="untis-change-card attention-${esc(mode)}"><header>${icon('school')}<strong>${esc(person(n.child).name)} · Stundenplan geändert</strong><span>Heute</span></header>${items(n)}<footer><button type="button" data-untis-details="${esc(n.id)}">${icon('expand')} Groß anzeigen</button><button type="button" data-untis-ack="${esc(n.id)}">${icon('check')} Gesehen</button></footer>${snapshot.accounts?.[n.child]?.error?'<small class="untis-check-error">Letzte bekannte Änderung · erneute Prüfung derzeit fehlgeschlagen</small>':''}</article>`).join('');
      host.hidden=!html;if(host.noticeHtml!==html){host.innerHTML=html;host.noticeHtml=html;}
    }
    const dialog=document.getElementById('untis-change-focus');
    if(dialog?.open&&!notices.some(n=>n.id===dialog.dataset.notice&&!n.acknowledgedAt))dialog.close();
    if(!isSettings&&mode==='focus'&&!document.querySelector('dialog[open]')&&!document.documentElement.classList.contains('dimming')){
      const n=unseen.find(n=>!focusSeen.has(n.id));if(n){showFocus(n);focusSeen.add(n.id);}
    }
  }
  function showFocus(n) {
    let d=document.getElementById('untis-change-focus');
    if(!d){d=document.createElement('dialog');d.id='untis-change-focus';d.className='notice-focus untis-change-focus';d.setAttribute('aria-label','Stundenplanänderungen');document.body.append(d);}
    d.dataset.notice=n.id;d.innerHTML=`<span class="focus-eyebrow">${icon('bell')} WebUntis · Heute</span><h2>${esc(person(n.child).name)}: Stundenplan geändert</h2>${items(n)}<div class="focus-actions"><button type="button" data-untis-close>Später ansehen</button><button type="button" class="primary" data-untis-ack="${esc(n.id)}">${icon('check')} Gesehen</button></div>`;
    if(!d.open)d.showModal();
  }
  async function refresh(){
    if(document.visibilityState==='hidden'||pending)return pending;
    const version=++generation;
    pending=(async()=>{try{const value=await webuntis.changes();if(version!==generation)return;if(value?.apiVersion!==1||!Array.isArray(value.notices))throw Error('Stundenplanprüfung nicht verfügbar.');snapshot=value;offset=Date.parse(value.serverTime)-Date.now();lastSuccess=Date.now();lastError='';focusSeen=new Set([...focusSeen].filter(id=>value.notices.some(n=>n.id===id)));}catch{if(version===generation)lastError='Stundenplanprüfung derzeit nicht erreichbar. Automatischer neuer Versuch.';}finally{pending=null;render();}})();return pending;
  }
  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-untis-ack],[data-untis-details],[data-untis-close]');if(!button||button.disabled)return;
    if(button.hasAttribute('data-untis-close')){button.closest('dialog').close();return;}
    const id=button.dataset.untisAck||button.dataset.untisDetails,n=current().find(n=>n.id===id);if(!n){render();return;}
    if(button.dataset.untisDetails){showFocus(n);return;}
    button.disabled=true;
    ++generation;
    try{const value=await webuntis.acknowledgeChanges(id);snapshot=value;lastSuccess=Date.now();render();}
    catch(error){toast(error.message);button.disabled=false;void refresh();}
  });
  const app=document.getElementById('app');if(app)new MutationObserver(render).observe(app,{childList:true});
  window.addEventListener('family-render',render);
  window.addEventListener('family-settings',()=>{++generation;snapshot=null;render();void refresh();});
  window.addEventListener('online',refresh);window.addEventListener('pageshow',refresh);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='hidden'){render();void refresh();}});
  setInterval(()=>{render();},1000);setInterval(refresh,15000);void refresh();
}
