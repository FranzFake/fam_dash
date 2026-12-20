import { wasteDefaults, validateWasteConfig, wasteBins, wasteDay, shiftWasteDay, wasteRefreshMs, wasteStaleMs } from '../mockups/klar-varianten/assets/data/waste-schema.js';
import { loadBsr, loadAlba } from './waste-providers.mjs';
import { randomUUID } from 'node:crypto';
import { wasteCalendarPlan } from './waste-calendar.mjs';

const PREFIX='/local/familie/api/waste', KEY='waste-collection';
const error=(message,status=400)=>Object.assign(Error(message),{status});
const empty=()=>({version:1,revision:0,config:wasteDefaults(),sources:{}});
export function createWasteApi({connectionStore=null,authorizeSettings=()=>{throw error('Bitte die Einstellungen mit PIN entsperren.',401);},fetchImpl=fetch,now=Date.now,providers={bsr:loadBsr,alba:loadAlba},calendar=null}={}) {
  let inFlight=null,calendarInFlight=null,queue=Promise.resolve(),lastCalendarAttempt=0,lastCalendarRevision=-1;
  const current=()=>{
    const value=connectionStore.get(KEY)||empty();
    if(value.version!==1||!Number.isSafeInteger(value.revision)||!value.sources)throw Error();
    value.config=validateWasteConfig(value.config);return value;
  };
  const mutate=change=>{
    const task=queue.then(async()=>{const state=current();const result=await change(state);if(result!==false)await connectionStore.set(KEY,state);return result;});
    queue=task.catch(()=>{});return task;
  };
  const required=(config,id)=>config.enabled&&(id==='bsr'?(config.bins.rest||config.bins.yellow):(config.bins.paper&&config.paperMode==='alba'));
  const due=(source,force)=>!Number.isFinite(Date.parse(source?.attemptedAt))||now()-Date.parse(source.attemptedAt)>=(force?60000:source.error?15*60000:wasteRefreshMs);
  const refresh=({force=false}={})=>{
    if(inFlight)return inFlight;
    if(!connectionStore)return Promise.resolve();
    let state;
    try{state=current();}catch{return Promise.resolve();}
    const {config,revision}=state,today=wasteDay(new Date(now()));
    if(!config.enabled)return Promise.resolve();
    const ids=['bsr','alba'].filter(id=>required(config,id)&&due(state.sources[id],force));
    if(!ids.length)return Promise.resolve();
    inFlight=(async()=>{
      const results=await Promise.all(ids.map(async id=>{
        const old=state.sources[id]||{},attemptedAt=new Date(now()).toISOString();
        try{
          const result=await providers[id]({address:config.address,reference:old.reference,from:today,fetchImpl});
          const events=[...new Map([...(old.events||[]).filter(e=>e.date<today),...result.events].filter(e=>wasteBins.some(b=>b.id===e.bin)&&e.date>=shiftWasteDay(today,-400)&&e.date<=shiftWasteDay(today,400)).map(e=>[e.bin+':'+e.date,e])).values()];
          return [id,{reference:result.reference,events,notice:result.notice||'',checkedAt:new Date(now()).toISOString(),attemptedAt,error:''}];
        }catch(caught){return [id,{...old,...(caught.reference?{reference:caught.reference}:{}),attemptedAt,error:caught.providerSafe?caught.message:'Der Anbieter konnte nicht abgefragt werden. Automatischer neuer Versuch folgt.'}];}
      }));
      await mutate(latest=>{if(latest.revision!==revision)return false;Object.assign(latest.sources,Object.fromEntries(results));});
    })().catch(()=>{}).finally(()=>{inFlight=null;});
    return inFlight;
  };
  const syncCalendar=()=>{
    if(calendarInFlight)return calendarInFlight;
    if(!connectionStore||!calendar?.syncWasteCalendar)return Promise.resolve();
    let state;try{state=current();}catch{return Promise.resolve();}
    const {config,revision}=state;
    if(!config.enabled&&!state.calendarOwner)return Promise.resolve();
    const plan=wasteCalendarPlan(config,state.sources,now());
    const fingerprint=JSON.stringify(plan);
    const saved=state.calendarSync,delay=saved?.state==='error'?60000:15*60000;
    if(lastCalendarRevision===revision&&lastCalendarAttempt&&now()-lastCalendarAttempt<delay&&saved?.fingerprint===fingerprint)return Promise.resolve();
    calendarInFlight=(async()=>{
      if(!state.calendarOwner)await mutate(latest=>{latest.calendarOwner ||= randomUUID();});
      const owner=current().calendarOwner;
      lastCalendarAttempt=now();lastCalendarRevision=revision;
      let status;
      try{
        const result=await calendar.syncWasteCalendar({...plan,owner,isCurrent:()=>current().revision===revision});
        status={state:'ok',checkedAt:new Date(now()).toISOString(),message:'',...result};
      }catch(caught){status={state:'error',checkedAt:saved?.checkedAt||null,message:caught.status?caught.message:'Mülltermine konnten nicht mit iCloud abgeglichen werden. Neuer Versuch folgt automatisch.'};}
      await mutate(latest=>{if(latest.revision!==revision)return false;latest.calendarSync={...status,fingerprint,attemptedAt:new Date(now()).toISOString()};});
    })().catch(()=>{}).finally(()=>{calendarInFlight=null;});
    return calendarInFlight;
  };
  const reconnect=async(options)=>{await refresh(options);await syncCalendar();};
  const snapshot=()=>{
    const {config,sources,calendarSync}=current(),today=wasteDay(new Date(now())),events=[],calendarEvents=[],statuses=[];
    if(config.enabled)for(const bin of wasteBins.filter(b=>config.bins[b.id])){
      const manual=bin.id==='paper'&&config.paperMode==='manual',id=bin.id==='paper'?'alba':'bsr',source=sources[id];
      const values=manual?config.paperDates.map(date=>({bin:'paper',date,shifted:false})):(source?.events||[]).filter(e=>e.bin===bin.id);
      const upcoming=values.filter(e=>e.date>=today&&e.date<=shiftWasteDay(today,400));
      const stale=!manual&&Boolean(source?.error||source?.checkedAt&&now()-Date.parse(source.checkedAt)>wasteStaleMs);
      calendarEvents.push(...values.filter(e=>e.date>=shiftWasteDay(today,-400)&&e.date<=shiftWasteDay(today,400)).map(e=>({bin:bin.id,date:e.date,stale})));
      events.push(...upcoming.map(e=>({bin:bin.id,date:e.date,shifted:Boolean(e.shifted),stale,manual})));
      statuses.push({bin:bin.id,provider:manual?'Eigene Termine':id==='bsr'?'BSR-Abfuhrkalender':'ALBA / Abfall+',checkedAt:manual?null:source?.checkedAt||null,
        state:manual?'manual':source?.error?'error':!source?.checkedAt?'pending':stale?'stale':upcoming.length?'ok':'empty',
        message:manual?'Bestätigte Termine · werden in den Einstellungen gepflegt.':source?.error||(!source?.checkedAt?'Abholtermine werden geprüft.':source.notice||(!upcoming.length?'Der Anbieter hat noch keine kommenden Termine veröffentlicht.':''))});
    }
    return {enabled:config.enabled,reminderDays:config.reminderDays,reminderTime:config.reminderTime,today,refreshing:Boolean(inFlight),calendarSync:{enabled:config.enabled&&config.calendar.enabled,state:calendarInFlight?'syncing':calendarSync?.state||'pending',checkedAt:calendarSync?.checkedAt||null,message:calendarSync?.message||''},events:events.sort((a,b)=>a.date.localeCompare(b.date)||a.bin.localeCompare(b.bin)),calendarEvents,statuses};
  };
  const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
  async function handle(req,res,url){
    if(![PREFIX,PREFIX+'/settings',PREFIX+'/refresh'].includes(url.pathname))return false;
    if(!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host||'')||['cross-site','same-site'].includes(req.headers['sec-fetch-site'])){json(res,403,{error:'Nur über die App verfügbar.'});return true;}
    if(!['GET','POST'].includes(req.method)||req.method==='POST'&&url.pathname===PREFIX||req.method==='GET'&&url.pathname.endsWith('/refresh')){json(res,405,{error:'Methode nicht erlaubt.'});return true;}
    if(req.method==='POST'&&(req.headers.origin!=='http://'+req.headers.host||!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))){json(res,403,{error:'Anfrage aus fremdem Ursprung abgelehnt.'});return true;}
    try{
      if(!connectionStore)throw error('Zentraler App-Speicher nicht erreichbar.',503);
      if(url.pathname===PREFIX){void reconnect();json(res,200,snapshot());return true;}
      authorizeSettings(req);
      if(req.method==='GET'){const state=current();json(res,200,{revision:state.revision,config:state.config,status:snapshot()});return true;}
      const chunks=[];let size=0;
      for await(const chunk of req){size+=chunk.length;if(size>80000)throw error('Anfrage zu groß.',413);chunks.push(chunk);}
      let input;try{input=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{throw error('Ungültige Anfrage.');}
      if(!input||typeof input!=='object'||Array.isArray(input))throw error('Ungültige Anfrage.');
      if(url.pathname.endsWith('/refresh')){lastCalendarAttempt=0;void reconnect({force:true});json(res,202,snapshot());return true;}
      let config;try{config=validateWasteConfig(input.config);}catch(caught){throw error(caught.message);}
      const saved=await mutate(state=>{
        authorizeSettings(req);
        if(input.revision!==state.revision)throw error('Müllabfuhr wurde auf einem anderen Bildschirm geändert. Bitte neu laden.',409);
        if(JSON.stringify(state.config.address)!==JSON.stringify(config.address))state.sources={};
        if(state.config.paperMode!==config.paperMode)delete state.sources.alba;
        state.config=config;state.revision++;return {revision:state.revision,config:state.config};
      });
      void reconnect();json(res,200,{...saved,status:snapshot()});
    }catch(caught){json(res,caught.status||503,{error:caught.status?caught.message:'Müllabfuhr konnte nicht zentral geladen oder gespeichert werden.'});}
    return true;
  }
  handle.reconnect=reconnect;
  return handle;
}
