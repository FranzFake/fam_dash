import { apiPath } from './api-path.js';
import { recordId } from './record-id.js';

export function createHaShoppingClient({fetchImpl=globalThis.fetch,onChange=()=>{}}={}) {
  let value=null, error='', refreshJob, started=0, accepted=0;
  const accept=(next,sequence)=>{
    if (!Array.isArray(next?.lists) || typeof next.active!=='boolean' || typeof next.cursor!=='string') throw Error('Einkaufsantwort ungültig.');
    const [instance,rev]=next.cursor.split(':'),[previous,previousRev]=(value?.cursor || '').split(':');
    if (instance===previous ? Number(rev)<Number(previousRev) : sequence<accepted) return;
    accepted=Math.max(sequence,accepted);
    if (JSON.stringify(value)!==JSON.stringify(next) || error) {value=next;error='';onChange();}
  };
  async function request(path, data, token, controller=new AbortController()) {
    const timer=setTimeout(()=>controller.abort(),data ? 55000 : 18000);
    try {
      const result=await fetchImpl(apiPath('ha-shopping')+path,{method:data?'POST':'GET',credentials:'same-origin',cache:'no-store',signal:controller.signal,
        headers:{...(data?{'Content-Type':'application/json'}:{}),...(token?{'X-Family-Settings-Token':token}:{})},...(data?{body:JSON.stringify(data)}:{})});
      const body=await result.json().catch(()=>null);
      if (!result.ok) throw Object.assign(Error(body?.error || 'Einkaufslisten konnten nicht geladen werden.'),{status:result.status});
      return body;
    } catch (e) {
      if (e.status) throw e;
      throw Error(data ? 'Speicherung nicht bestätigt. Bitte prüfe die Liste, bevor du es erneut versuchst.' : 'Verbindung zur Einkaufsansicht unterbrochen.');
    } finally {clearTimeout(timer);}
  }
  return {
    get value() {return value;},get error() {return error;},
    refresh(wait=false) {
      if (refreshJob) return refreshJob.promise;
      const sequence=++started, query=wait && value?.active && value.lists.length ? '?since='+encodeURIComponent(value.cursor) : '';
      const job={controller:new AbortController(),cancelled:false};
      job.promise=request(query,undefined,undefined,job.controller).then(next=>{
        if (!job.cancelled) accept(next,sequence);
      }).catch(e=>{
        if (job.cancelled || sequence<accepted) return;
        if (e.status===404 && !value) accept({cursor:'legacy:0',active:false,lists:[]},sequence);
        else if (e.message!==error) {error=e.message;onChange();}
      }).finally(()=>{if (refreshJob===job) refreshJob=undefined;});
      refreshJob=job;
      return job.promise;
    },
    cancelRefresh() {
      if (!refreshJob) return;
      const job=refreshJob;
      refreshJob=undefined;job.cancelled=true;job.controller.abort();
    },
    async change(data) {
      const sequence=++started;
      const next=await request('/change',{...data,operationId:recordId()});
      accept(next,sequence);
    },
    config(token) {return request('/config',undefined,token);},
    saveConfig(data,token) {return request('/config',data,token);}
  };
}

export const haShopping=createHaShoppingClient({onChange:()=>window.dispatchEvent(new Event('ha-shopping'))});
let updatePolling;
export function startHaShopping({isActive=()=>true,retryMs=5000}={}) {
  if (updatePolling) return updatePolling;
  let timer, generation=0;
  const active=()=>isActive() && !document.hidden && navigator.onLine!==false;
  function tick(current,wait=false) {
    if (!active() || current!==generation) return;
    void haShopping.refresh(wait).finally(()=>{
      if (!active() || current!==generation) return;
      timer=setTimeout(()=>tick(current,true),haShopping.value?.active && haShopping.value.lists.length && !haShopping.error ? 200 : retryMs);
    });
  }
  updatePolling=()=>{
    clearTimeout(timer);
    generation++;
    if (active()) tick(generation);
    else haShopping.cancelRefresh();
  };
  window.addEventListener('online',updatePolling);
  window.addEventListener('offline',updatePolling);
  window.addEventListener('pageshow',event=>{if (event.persisted) updatePolling();});
  document.addEventListener('visibilitychange',updatePolling);
  updatePolling();
  return updatePolling;
}
