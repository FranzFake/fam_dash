const pages = new Set(['index.html','stundenplaene.html','notizen.html','aufgaben.html','belohnungen.html','einkauf.html','kamera.html','apps.html','einstellungen.html','unterwegs.html','fahrt.html']);
export function dashboardPage(value,base = import.meta.url) {
  try {
    const directory=new URL('../',base),url=new URL(value,directory);
    if(url.origin !== directory.origin || new URL('./',url).pathname !== directory.pathname) return null;
    const file=url.pathname.slice(directory.pathname.length) || 'index.html';
    return pages.has(file) ? new URL(file+url.search+url.hash,directory) : null;
  } catch {return null;}
}
const hosted = () => window.parent !== window && window.frameElement?.hasAttribute('data-dashboard-page');
export function navigateApp(value) {
  const target=dashboardPage(value);
  if (!target) return;
  if (hosted()) window.parent.postMessage({type:'family-dashboard/navigate',url:target.href},location.origin);
  else {const host=new URL('../dashboard.html',import.meta.url);host.searchParams.set('page',target.pathname.split('/').at(-1)+target.search+target.hash);location.href=host.href;}
}
let started=false;
export function initPageNavigation() {
  if(started) return;started=true;
  document.addEventListener('click',event=>{
    if(event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link=event.target.closest('a[href]');
    if(!link || link.hasAttribute('download') || link.target && link.target !== '_self' || link.getAttribute('href').startsWith('#')) return;
    const target=dashboardPage(link.href);
    if(!target) return;
    if(target.pathname === location.pathname && target.search === location.search && target.hash) return;
    event.preventDefault();navigateApp(target);
  });
  if(!hosted()) return;
  const replace=history.replaceState.bind(history);
  history.replaceState=(...args)=>{const result=replace(...args);window.parent.postMessage({type:'family-dashboard/location',url:location.href},location.origin);return result;};
  window.addEventListener('message',event=>{
    if(event.origin === location.origin && event.source === window.parent && event.data?.type === 'family-dashboard/leaving') window.dispatchEvent(new Event('dashboard-before-navigate'));
  });
}
