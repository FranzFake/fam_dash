import { dashboardPage } from './page-navigation.js';
import { initPhotoNotifications } from './photo-notifications.js';
import { onFullyScreenWake } from './screen-wake.js';

const root=document.documentElement,status=document.getElementById('page-load-status');
const calendarPage=dashboardPage('./index.html');
let active=null,pending=null,sequence=0,calendarOnWake=false;
initPhotoNotifications({canShow:()=>!!active && !active.frame.contentDocument?.documentElement.hasAttribute('data-display-lock')});
const requestedPage=()=>{const params=new URLSearchParams(location.search);return dashboardPage(params.get('page') || './index.html'+location.search+location.hash) || dashboardPage('./index.html');};
function hostUrl(page) {const url=new URL(location.href);url.search='';url.searchParams.set('page',page.pathname.split('/').at(-1)+page.search+page.hash);url.hash='';return url;}
function appearance(frame) {
  const doc=frame.contentDocument;
  if(!doc?.documentElement?.dataset.appearance) return;
  const signature=doc.documentElement.getAttribute('style')+'|'+doc.documentElement.dataset.displayLock;
  if(frame.appearanceSignature === signature) return;
  frame.appearanceSignature=signature;
  const style=getComputedStyle(doc.documentElement);
  root.style.backgroundColor=style.backgroundColor;root.style.colorScheme=style.colorScheme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',style.backgroundColor);
  try {if(window.frameElement) {window.frameElement.style.backgroundColor=style.backgroundColor;window.frameElement.style.colorScheme=style.colorScheme;}} catch {}
}
function cancelPending() {if(pending) {clearTimeout(pending.timeout);pending.frame.remove();pending=null;}delete root.dataset.navigating;status.hidden=true;}
function visit(value,{replace=false,fromHistory=false}={}) {
  const target=dashboardPage(value);
  if(!target) return;
  if(active?.page.href === target.href && !pending) return;
  cancelPending();const id=++sequence;
  active?.frame.contentWindow.postMessage({type:'family-dashboard/leaving'},location.origin);
  const frame=document.createElement('iframe');
  frame.setAttribute('data-dashboard-page','');frame.title='Familien-Dashboard';frame.className='dashboard-frame preparing';frame.setAttribute('aria-hidden','true');frame.inert=true;
  // Set the canvas before insertion: native about:blank must never be white.
  frame.style.backgroundColor=root.style.backgroundColor || '#10151e';frame.style.colorScheme=root.style.colorScheme || 'dark';
  pending={frame,page:target,id,replace,fromHistory};
  root.dataset.navigating='';status.hidden=true;frame.src=target.href;document.getElementById('dashboard-pages').append(frame);
  pending.timeout=setTimeout(()=>{if(pending?.id !== id)return;status.hidden=false;status.firstElementChild.textContent='Die nächste Ansicht lädt noch.';},10000);
}
function check() {
  if(document.hidden) return;
  if(active) appearance(active.frame);
  const activeDoc=active?.frame.contentDocument;
  if(calendarOnWake && activeDoc?.querySelector('#app')?.childElementCount && !activeDoc.documentElement.hasAttribute('data-display-lock')) {
    calendarOnWake=false;
    if(active.page.pathname === calendarPage.pathname) {
      if(pending && pending.page.pathname !== calendarPage.pathname) cancelPending();
    } else if(pending?.page.pathname !== calendarPage.pathname) {
      visit(calendarPage,{replace:true});
    }
  }
  if(!pending) return;
  const entry=pending,doc=entry.frame.contentDocument;
  if(!doc?.documentElement || doc.URL === 'about:blank') return;
  if(new URL(doc.URL).pathname === '/login') {location.replace('/login?next='+encodeURIComponent('/local/familie/'));return;}
  const state=doc.documentElement.dataset.displayLock;
  if(state === 'pending' || !((state === 'locked' && doc.querySelector('#display-lock[open]')) || doc.querySelector('#app')?.childElementCount)) return;
  const old=active;
  // A lock always wins over a navigation that was prepared earlier.
  if(old?.frame.contentDocument?.documentElement?.dataset.displayLock === 'locked' && state !== 'locked') {cancelPending();return;}
  clearTimeout(entry.timeout);pending=null;active=entry;
  appearance(entry.frame);
  entry.frame.className='dashboard-frame';entry.frame.inert=false;entry.frame.removeAttribute('aria-hidden');
  if(old) {old.frame.inert=true;old.frame.remove();}
  delete root.dataset.navigating;status.hidden=true;
  const current=dashboardPage(entry.frame.contentWindow.location.href) || entry.page;entry.page=current;
  if(!entry.fromHistory) history[entry.replace?'replaceState':'pushState'](null,'',hostUrl(current));
  document.title=doc.title;
}
window.addEventListener('message',event=>{
  if(event.origin !== location.origin || event.source !== active?.frame.contentWindow) return;
  const target=dashboardPage(event.data?.url);
  if(!target) return;
  if(event.data.type === 'family-dashboard/navigate') visit(target);
  if(event.data.type === 'family-dashboard/location') {active.page=target;history.replaceState(null,'',hostUrl(target));document.title=active.frame.contentDocument.title;}
});
status.querySelector('button').addEventListener('click',()=>{const target=pending?.page || active?.page || './index.html';cancelPending();visit(target,{replace:true});});
window.addEventListener('popstate',()=>visit(requestedPage(),{fromHistory:true}));
onFullyScreenWake(()=>{calendarOnWake=true;check();});
setInterval(check,50);
visit(requestedPage(),{replace:true});
