import { today, monthShift, shift, validDate } from '../dates.js';
import { recordId } from './record-id.js';

const KEY = 'family-dashboard:rewards-mockups:v1';
export const familyPeople = [{id:'claudia',name:'Claudia',animal:'fox'},{id:'marco',name:'Marco',animal:'bear'},{id:'oskar',name:'Oskar',animal:'cat'},{id:'karl',name:'Karl',animal:'frog'}];
export const rewardPeople = familyPeople;
export function createRewardDemo(anchor = today()) {
  const activities = [{id:'dishes',name:'Geschirrspüler',verb:'ausgeräumt',icon:'dishes',goal:30},{id:'laundry',name:'Wäsche',verb:'gewaschen',icon:'laundry',goal:12},{id:'trash',name:'Müll',verb:'rausgebracht',icon:'trash',goal:16}], entries = [];
  for (let m=-5;m<=0;m++) {
    const first=monthShift(anchor,m), next=monthShift(first,1);
    for(let date=first;date<next && date<=anchor;date=shift(date,1)) {
      const n=Number(date.slice(-2));
      for (const [a,activity] of activities.entries()) {
        if ((n+a)% (a===0?5:a===1?3:2) === 0) continue;
        if (a===1 && n%2) continue;
        entries.push({activity:activity.id,date,person:(n+Math.floor(n/4)+m+a)%3===0?'karl':'oskar',count:1});
        if (a===0 && n%6===0) entries.push({activity:activity.id,date,person:'karl',count:1});
      }
    }
  }
  return {version:1,example:true,activities,entries};
}
export function createRewardStore(key=KEY,people=rewardPeople,demo=createRewardDemo) {
function summarize(entries) {
  const counts=people.map(p=>({...p,count:entries.filter(e=>e.person===p.id).reduce((sum,e)=>sum+e.count,0)}));
  const total=counts.reduce((sum,p)=>sum+p.count,0),max=Math.max(...counts.map(p=>p.count));
  return {counts,total,leaders:max?counts.filter(p=>p.count===max):[]};
}
function read() {
  try { const d=JSON.parse(localStorage.getItem(key)); if(d?.version===1 && Array.isArray(d.activities) && d.activities.length && Array.isArray(d.entries)) return d; } catch {}
  return demo();
}
let data=read();
const persist=() => { try { localStorage.setItem(key,JSON.stringify(data)); return true; } catch { return false; } };
persist();
const source = {
  people,
  get data(){return data;},
  activity(id){return data.activities.find(a=>a.id===id)||data.activities[0];},
  entries(activity,month){return data.entries.filter(e=>e.activity===activity && e.date.slice(0,7)===month);},
  summary(activity,month){return summarize(this.entries(activity,month));},
  yearSummary(activity,year){return summarize(data.entries.filter(e=>e.activity===activity && e.date.slice(0,4)===String(year)));},
  dayCounts(activity,date){return Object.fromEntries(people.map(p=>[p.id,data.entries.filter(e=>e.activity===activity && e.date===date && e.person===p.id).reduce((sum,e)=>sum+e.count,0)]));},
  changeEntry(activity,date,person,delta){
    if(!people.some(p=>p.id===person)||![1,-1].includes(delta))throw Error('Person oder Änderung ungültig.');
    const counts=this.dayCounts(activity,date),next=counts[person]+delta;
    if(next<0)throw Error('Für diese Person gibt es keinen Eintrag mehr.');
    if(next>99)throw Error('Für diese Person sind bereits 99 Einsätze eingetragen.');
    counts[person]=next;return this.saveDay(activity,date,counts);
  },
  wins(activity){
    const months=[...new Set(data.entries.filter(e=>e.activity===activity && e.date.slice(0,7)<today().slice(0,7)).map(e=>e.date.slice(0,7)))].sort().reverse();
    return months.map(month=>({month,...this.summary(activity,month)}));
  },
  saveDay(activity,date,counts){
    if(!data.activities.some(a=>a.id===activity)||!validDate(date)||date>today()||people.some(p=>!Number.isInteger(counts[p.id])||counts[p.id]<0||counts[p.id]>99)) throw Error('Datum oder Anzahl ungültig.');
    data.entries=data.entries.filter(e=>!(e.activity===activity && e.date===date));
    for(const p of people) if(counts[p.id]) data.entries.push({activity,date,person:p.id,count:counts[p.id]});
    const saved=persist();window.dispatchEvent(new Event('family-rewards'));return saved;
  },
  addActivity(name,goal=30){
    name=String(name).trim(); if(!name||name.length>60||!Number.isInteger(goal)||goal<1||goal>100) throw Error('Name und Monatsziel prüfen.');
    const a={id:recordId(),name,verb:'erledigt',icon:'check',goal};data.activities.push(a);const saved=persist();window.dispatchEvent(new Event('family-rewards'));return {...a,saved};
  }
};
window.addEventListener('storage',e=>{if(e.key===key){data=read();window.dispatchEvent(new Event('family-rewards'));}});
return source;
}
