import { createHash } from 'node:crypto';
import { changeSnapshot, timetableChanges } from './webuntis-changes.mjs';
import { webUntisNoticeSettings, webUntisNoticeWindow, webUntisLocalTime } from '../mockups/klar-varianten/assets/data/webuntis-notice-settings.js';

const children=['oskar','karl'], KEY='webuntis-monitor';
const shift=(date,n)=>new Date(Date.parse(date+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const schoolDay=date=>![0,6].includes(new Date(date+'T12:00:00Z').getUTCDay());
const nextSchoolDay=date=>{do{date=shift(date,1);}while(!schoolDay(date));return date;};
const empty=()=>({version:1,days:{},reports:{}});

export function createWebUntisMonitor({connectionStore,load,now=Date.now}={}) {
  let queue=Promise.resolve(),running=null,attempts=new Map(),errors=new Map(),generations=new Map();
  const settings=()=>webUntisNoticeSettings(connectionStore?.get('app-settings')?.values?.webuntisNotice);
  const configured=child=>!!connectionStore?.get('webuntis:'+child);
  const read=()=>{const v=connectionStore?.get(KEY);if(!v)return empty();if(v.version!==1||!v.days||!v.reports)throw Error();return v;};
  const commit=fn=>{const task=queue.then(async()=>{const state=read();const result=fn(state);await connectionStore.set(KEY,state);return result;});queue=task.catch(()=>{});return task;};
  async function check() {
    if(!connectionStore)return;
    const config=settings(),{date,time}=webUntisLocalTime(now());
    if(!config.enabled){attempts.clear();errors.clear();return;}
    const active=webUntisNoticeWindow(config,now());
    const target=!schoolDay(date)||time>=config.end?nextSchoolDay(date):date;
    for(const child of children){
      if(!configured(child)){attempts.delete(child);errors.delete(child);continue;}
      const attempt=attempts.get(child),key=JSON.stringify([date,target,active,config]);
      const report=read().reports[child];
      // One shared check per five minutes in the window; outside it, capture a
      // baseline once per local day/target. Failed checks retry after a minute.
      if(attempt?.key===key&&(attempt.ok&&!active||now()-attempt.at<(attempt.ok?300000:60000)))continue;
      if(!attempt&&active&&report?.date===date&&now()-Date.parse(report.checkedAt)<300000){attempts.set(child,{key,at:Date.parse(report.checkedAt),ok:true});continue;}
      attempts.set(child,{key,at:now(),ok:false});
      const generation=generations.get(child)||0;
      try{
        const value=await load(child,target,false),checkedAt=new Date(now()).toISOString();
        // Do not publish an in-flight result after disconnect/disable/reconfigure.
        if(!configured(child)||generation!==(generations.get(child)||0)||JSON.stringify(config)!==JSON.stringify(settings())){attempts.delete(child);continue;}
        await commit(state=>{
          if(!configured(child)||generation!==(generations.get(child)||0)||JSON.stringify(config)!==JSON.stringify(settings()))return;
          for(const day of value.days){
            if(day<date)continue;
            const id=child+':'+day,current=changeSnapshot(value.raw,day),previous=state.days[id];
            const baseline=previous?.baseline??null;
            if(day===date){
              const items=timetableChanges(baseline,current);
              const fingerprint=createHash('sha256').update(JSON.stringify([child,date,items])).digest('hex').slice(0,32);
              const old=state.reports[child];
              state.reports[child]={child,date,id:fingerprint,items,checkedAt,acknowledgedAt:old?.id===fingerprint?old.acknowledgedAt||'':''};
            }
            // Future-day baselines follow the latest known plan; today's first
            // baseline stays fixed to explain exactly what changed this morning.
            if(!previous||day>date)state.days[id]={baseline:current};
          }
          for(const id of Object.keys(state.days))if(id.slice(id.indexOf(':')+1)<date||id.slice(id.indexOf(':')+1)>shift(date,14))delete state.days[id];
          for(const id of Object.keys(state.reports))if(state.reports[id].date!==date)delete state.reports[id];
        });
        attempts.set(child,{key,at:now(),ok:true});errors.delete(child);
      }catch{errors.set(child,'WebUntis-Prüfung fehlgeschlagen. Automatischer neuer Versuch in einer Minute.');}
    }
  }
  return {
    tick(){if(!running)running=check().catch(()=>{children.filter(configured).forEach(child=>errors.set(child,'Die Stundenplanprüfung konnte nicht gespeichert oder geladen werden.'));}).finally(()=>{running=null;});return running;},
    snapshot(){
      const config=settings(),date=webUntisLocalTime(now()).date,state=connectionStore?read():empty();
      const active=webUntisNoticeWindow(config,now());
      return {apiVersion:1,date,serverTime:new Date(now()).toISOString(),config,windowActive:active,accounts:Object.fromEntries(children.map(child=>[child,{configured:configured(child),checkedAt:state.reports[child]?.date===date?state.reports[child].checkedAt:null,error:errors.get(child)||''}])),notices:active?Object.values(state.reports).filter(r=>r.date===date&&configured(r.child)&&r.items.length):[]};
    },
    acknowledge(id){return commit(state=>{const report=Object.values(state.reports).find(r=>r.id===id&&r.date===webUntisLocalTime(now()).date&&configured(r.child));if(!report)throw Object.assign(Error('Hinweis wurde inzwischen aktualisiert. Bitte neu laden.'),{status:409});report.acknowledgedAt=new Date(now()).toISOString();});},
    reset(child){generations.set(child,(generations.get(child)||0)+1);attempts.delete(child);errors.delete(child);return connectionStore?commit(state=>{delete state.reports[child];for(const key of Object.keys(state.days))if(key.startsWith(child+':'))delete state.days[key];}):Promise.resolve();}
  };
}
