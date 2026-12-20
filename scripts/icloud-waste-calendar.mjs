import { CalendarError, appleUrl } from './icloud-caldav.mjs';
import { parseCalendar, expandResource, newCalendarEvent, changeCalendarEvent } from './icloud-events.mjs';

const OWNER='x-family-dashboard-waste-owner',KEY='x-family-dashboard-waste-key';
export function wasteEventIdentity(component) {
  const owner=component.getFirstPropertyValue(OWNER),key=component.getFirstPropertyValue(KEY);
  if(typeof owner!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(owner)||typeof key!=='string'||!/^(rest|yellow|paper)-\d{4}-\d{2}-\d{2}$/.test(key))return null;
  if(component.getFirstPropertyValue('uid')!==`waste-${owner}-${key}@family-dashboard`)return null;
  return {owner,key,bin:key.split('-')[0]};
}
function identity(resource,owner) {
  const components=parseCalendar(resource.ics).getAllSubcomponents('vevent');
  if(components.length!==1)return null;
  const component=components[0],value=wasteEventIdentity(component);
  if(!value||value.owner!==owner||['rrule','rdate','recurrence-id','attendee','organizer'].some(key=>component.hasProperty(key)))return null;
  return {...value,uid:component.getFirstPropertyValue('uid')};
}
const same=(current,wanted)=>current&&['title','allDay','startDate','endDate','startTime','endTime','location','description'].every(key=>current[key]===wanted[key]);

export async function syncICloudWasteCalendar({client,source,owner,events,from,to,retainBins=[],assertCurrent=()=>{},withWrite=async(_url,fn)=>fn(),changed=()=>{}}) {
  const check=()=>{assertCurrent();};
  check();
  const resources=await client.query(source,from,to),owned=[];
  for(const resource of resources){const value=identity(resource,owner);if(value)owned.push({...resource,...value});}
  const desired=new Set(events.map(value=>value.key)),retained=new Set(retainBins),used=new Set();
  const result={created:0,updated:0,removed:0,total:events.length};
  async function write(resource,right,operation){
    check();if(!source[right])throw new CalendarError('Der iCloud-Kalender Familie benötigt Schreibrechte für automatische Mülltermine.',403);
    return withWrite(resource.url,async()=>{check();const response=await operation();changed();return response;});
  }
  for(const item of events){
    check();
    let resource=owned.find(value=>value.key===item.key);
    const url=appleUrl(`fd-waste-${owner}-${item.key}.ics`,source.url.endsWith('/')?source.url:source.url+'/');
    if(!resource){
      try{const found=await client.get(url);if(!identity(found,owner))throw new CalendarError('Ein anderer iCloud-Termin belegt die Adresse einer Müll-Erinnerung. Es wurde nichts überschrieben.',409);resource={...found,url};}
      catch(error){if(error.status!==404)throw error;}
    }
    if(resource){
      used.add(resource.url);
      const current=expandResource(resource,'1900-01-01',to)[0];
      if(current&&current.startDate<from)continue;
      if(same(current,item.event))continue;
      if(!resource.etag)throw new CalendarError('Die Version eines automatischen Mülltermins fehlt. Neuer Versuch folgt.',409);
      const uid=`waste-${owner}-${item.key}@family-dashboard`;
      const ics=changeCalendarEvent(resource.ics,{uid,recurring:false},item.event);
      await write(resource,'canEdit',()=>client.put(resource.url,ics,resource.etag));result.updated++;
    }else{
      const calendar=parseCalendar(newCalendarEvent(item.event)),component=calendar.getFirstSubcomponent('vevent');
      component.updatePropertyWithValue('uid',`waste-${owner}-${item.key}@family-dashboard`);
      component.addPropertyWithValue(OWNER,owner);component.addPropertyWithValue(KEY,item.key);
      await write({url},'canCreate',()=>client.put(url,calendar.toString()+'\r\n'));result.created++;
    }
  }
  for(const resource of owned){
    if(used.has(resource.url)||!desired.has(resource.key)&&retained.has(resource.bin))continue;
    const event=expandResource(resource,from,to)[0];
    // The server may include a boundary day. Historical reminders stay untouched.
    if(!event||event.startDate<from||event.startDate>=to)continue;
    if(!resource.etag)throw new CalendarError('Die Version eines automatischen Mülltermins fehlt. Neuer Versuch folgt.',409);
    await write(resource,'canDelete',()=>client.delete(resource.url,resource.etag));result.removed++;
  }
  check();return result;
}
