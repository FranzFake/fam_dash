import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,mkdir,realpath,rm,readFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadBsr,loadAlba,parseBsrEvents,parseAlbaEvents,ALBA_PAGE} from './waste-providers.mjs';
import {createWasteApi} from './waste-api.mjs';
import {createOrganizerApi} from './organizer-api.mjs';
import {openConnectionStore} from './connection-store.mjs';
import {wasteDefaults,validateWasteConfig,wasteDay,wasteReminder,shiftWasteDay} from '../mockups/klar-varianten/assets/data/waste-schema.js';
import {wasteCalendarPlan} from './waste-calendar.mjs';
import {syncICloudWasteCalendar} from './icloud-waste-calendar.mjs';
import {expandResource} from './icloud-events.mjs';

const address=()=>({street:'Beispielstraße',houseNumber:'7a',postalCode:'11111',city:'Berlin'});
const config=()=>({...wasteDefaults(),enabled:true,address:address()});
const memory=()=>{const entries=new Map();return {get:key=>structuredClone(entries.get(key)||null),set:async(key,v)=>{entries.set(key,structuredClone(v));}};};
const json=value=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
const bsrEvent=(category,actual='12.06.2026',regular=actual)=>({category,serviceDate_actual:actual,serviceDate_regular:regular,warningText:'Not exposed'});
const appointment=(date,id='paper-kind',name='Papiertonne')=>({date,wasteType:{id,name}});
const provider=bin=>async()=>({reference:{id:'fixture-private-id'},events:[{bin,date:'2026-06-12',shifted:false}]});
const instant=()=>Date.parse('2026-06-11T12:00:00Z');
async function listen(t,{connectionStore=memory(),...options}={}){
  const organizer=createOrganizerApi({connectionStore,settingsPin:'2468'}),waste=createWasteApi({connectionStore,authorizeSettings:organizer.authorizeSettings,now:instant,...options});
  const server=http.createServer(async(req,res)=>{const url=new URL(req.url,'http://localhost');if(!await organizer(req,res,url)&&!await waste(req,res,url)){res.writeHead(404);res.end();}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  const origin='http://127.0.0.1:'+server.address().port;
  const request=(route='',value,token='',headers={})=>fetch(origin+'/local/familie/api/'+(route.startsWith('organizer')?route:'waste'+route),{method:value===undefined?'GET':'POST',headers:{Origin:origin,'Content-Type':'application/json',...(token?{'X-Family-Settings-Token':token}:{}),...headers},...(value===undefined?{}:{body:JSON.stringify(value)})});
  const unlock=async()=>{const response=await request('organizer/settings/unlock',{pin:'2468'});return (await response.json()).token;};
  return {request,unlock,waste,connectionStore,origin};
}

test('waste settings are centrally shaped, start with an empty address and validate dates and bounds',()=>{
  assert.equal(wasteDefaults().address.street,'');assert.equal(wasteDefaults().enabled,false);
  const input=config();input.paperDates=['2026-06-12','2026-06-12','2026-05-01'];
  const output=validateWasteConfig({...input,extra:'discard'});
  assert.deepEqual(output.paperDates,['2026-05-01','2026-06-12']);assert.equal('extra'in output,false);
  for(const change of [{reminderDays:8},{reminderTime:'25:00'},{paperDates:['2026-02-30']},{paperMode:'untrusted-url'},{address:{...address(),street:'<script>'}},{address:{...address(),postalCode:'bad'}},{bins:{rest:false,paper:false,yellow:false}}])assert.throws(()=>validateWasteConfig({...config(),...change}));
  const legacy=config();delete legacy.calendar;assert.deepEqual(validateWasteConfig(legacy).calendar,wasteDefaults().calendar);
  for(const change of [{enabled:'yes'},{daysBefore:8},{time:'25:01'},{duration:0},{duration:121},{titles:{rest:'',yellow:'x',paper:'y'}}])assert.throws(()=>validateWasteConfig({...config(),calendar:{...config().calendar,...change}}));
});

test('calendar reminders use confirmed dates, deduplicate, span midnight and retain failed providers',()=>{
  const cfg=config(),sources={bsr:{checkedAt:new Date(instant()).toISOString(),events:[{bin:'rest',date:'2026-06-12'},{bin:'rest',date:'2026-06-12'},{bin:'yellow',date:'2026-06-13'}]}};
  const plan=wasteCalendarPlan(cfg,sources,instant());
  assert.equal(plan.events.length,2);assert.deepEqual(plan.retainBins,['paper']);
  assert.deepEqual(plan.events.map(value=>[value.event.title,value.event.startDate,value.event.startTime,value.event.endTime]),[['Restmülltonne rausstellen','2026-06-11','20:00','20:15'],['Gelbe Tonne rausstellen','2026-06-12','20:00','20:15']]);
  const midnight=wasteCalendarPlan({...cfg,calendar:{...cfg.calendar,time:'23:55'},paperMode:'manual',paperDates:['2026-06-12']},sources,instant());
  assert.equal(midnight.events[0].event.endDate,'2026-06-12');assert.equal(midnight.events[0].event.endTime,'00:10');
  assert.equal(midnight.events.at(-1).event.title,'Papiertonne rausstellen');
  const failed=wasteCalendarPlan(cfg,{bsr:{...sources.bsr,error:'Unavailable'}},instant());assert.deepEqual(failed.events,[]);assert.deepEqual(failed.retainBins,['rest','yellow','paper']);
  assert.deepEqual(wasteCalendarPlan({...cfg,enabled:false},sources,instant()).retainBins,[]);
  assert.equal(wasteCalendarPlan({...cfg,calendar:{...cfg.calendar,enabled:false}},sources,instant()).events.length,0);
});

test('calendar sync is durable, request-shared, centrally configurable and retries failures without leaking internals',async t=>{
  let calls=0,fail=false,clock=instant();const payloads=[];
  const calendar={syncWasteCalendar:async input=>{calls++;payloads.push(input);if(fail)throw Error('PRIVATE URL and credentials');return {created:input.events.length,updated:0,removed:0,total:input.events.length};}};
  const api=await listen(t,{calendar,now:()=>clock,providers:{bsr:provider('rest'),alba:provider('paper')}}),token=await api.unlock();
  await api.request('/settings',{revision:0,config:config()},token);await api.waste.reconnect();assert.equal(calls,1);
  const owner=api.connectionStore.get('waste-collection').calendarOwner;assert.ok(owner);
  await api.waste.reconnect();assert.equal(calls,1);
  const publicStatus=await(await api.request()).json();assert.equal(publicStatus.calendarSync.state,'ok');assert.equal(JSON.stringify(publicStatus).includes(owner),false);
  const restarted=await listen(t,{connectionStore:api.connectionStore,calendar,now:()=>clock,providers:{bsr:provider('rest'),alba:provider('paper')}});
  await restarted.waste.reconnect();assert.equal(payloads.at(-1).owner,owner);
  fail=true;clock+=16*60000;await restarted.waste.reconnect();const count=calls;
  let state=await(await restarted.request()).json();assert.equal(state.calendarSync.state,'error');assert.equal(JSON.stringify(state).includes('PRIVATE'),false);
  await restarted.waste.reconnect();assert.equal(calls,count);
  fail=false;clock+=60000;await restarted.waste.reconnect();assert.equal(calls,count+1);
  state=await(await restarted.request()).json();assert.equal(state.calendarSync.state,'ok');
  const freshToken=await restarted.unlock();await restarted.request('/settings',{revision:1,config:{...config(),calendar:{...config().calendar,enabled:false}}},freshToken);await restarted.waste.reconnect();
  assert.deepEqual(payloads.at(-1).events,[]);assert.deepEqual(payloads.at(-1).retainBins,[]);
});

test('reminders use Berlin dates and calendar-day arithmetic across daylight saving and midnight',()=>{
  assert.equal(wasteDay(new Date('2026-06-10T22:30:00Z')),'2026-06-11');
  assert.equal(shiftWasteDay('2026-03-28',2),'2026-03-30');
  const cfg=config(),event={date:'2026-06-12'};
  assert.equal(wasteReminder(event,cfg,'2026-06-11','17:59'),false);
  assert.equal(wasteReminder(event,cfg,'2026-06-11','18:00'),true);
  assert.equal(wasteReminder(event,cfg,'2026-06-12','00:01'),true);
  assert.equal(wasteReminder(event,cfg,'2026-06-13','12:00'),false);
  assert.equal(wasteReminder(event,{...cfg,reminderDays:0},'2026-06-11','23:59'),false);
});

test('BSR uses actual holiday dates, merges duplicates and excludes other waste and private fields',()=>{
  const data={dates:{a:[bsrEvent('HM','13.06.2026','12.06.2026'),bsrEvent('HM','13.06.2026','12.06.2026'),bsrEvent('WS'),bsrEvent('WB'),bsrEvent('BI')]}};
  assert.deepEqual(parseBsrEvents(data),[{bin:'yellow',date:'2026-06-12',shifted:false},{bin:'rest',date:'2026-06-13',shifted:true}]);
  assert.throws(()=>parseBsrEvents({}));assert.throws(()=>parseBsrEvents({dates:{a:[bsrEvent('HM','31.02.2026')]}}));
});

test('BSR resolves street aliases and postcodes once and reuses its private address reference',async()=>{
  const calls=[];
  const fetchImpl=async raw=>{const url=new URL(raw);calls.push(url);if(url.pathname.endsWith('streetNames'))return json([{value:'Beispielstr.',label:'Beispielstr.'}]);if(url.pathname.endsWith('plzSet/plzSet'))return json([{value:'fixture-address-id',label:'Beispielstraße 7a, 11111 Berlin'}]);return json({dates:{a:[bsrEvent('HM')]}});};
  const first=await loadBsr({address:address(),from:'2026-06-11',fetchImpl});
  assert.equal(calls.length,3);assert.equal(calls[1].searchParams.get('searchQuery'),'Beispielstr.:::7a');
  assert.match(calls[2].searchParams.get('filter'),/DateFrom eq datetime'2026-06-01/);
  await loadBsr({address:address(),reference:first.reference,from:'2026-06-11',fetchImpl});assert.equal(calls.length,4);
});

test('ALBA uses the official widget GraphQL source with server-only credentials and active paper appointments',async()=>{
  const calls=[],widget='a'.repeat(32),credential='fixture-widget-credential';
  const fetchImpl=async(raw,init={})=>{
    const url=new URL(raw);calls.push({url,init});
    if(url.href===ALBA_PAGE)return new Response(`<abfallplus-publisher key="${widget}"></abfallplus-publisher><strong>Die Abfuhrtermine für 2027 sind in der ALBA App derzeit noch nicht abrufbar.</strong>`);
    if(url.host==='api.abfall.io'){assert.equal(url.searchParams.get('key'),widget);return json({apiKey:credential});}
    assert.equal(url.href,'https://widgets.abfall.io/graphql');assert.equal(init.headers['x-abfallplus-api-key'],credential);
    const {query,variables}=JSON.parse(init.body);
    if(query.includes('query Cities'))return json({data:{cities:[{id:'fixture-city',name:'Berlin'}]}});
    if(query.includes('query Streets'))return json({data:{city:{streets:[{id:'wrong-area',name:'Beispielstr.',postcodes:['22222']},{id:'fixture-street',name:'Beispielstr.',postcodes:['11111']}]}}});
    if(query.includes('query HouseNumbers')){assert.equal(variables.id,'fixture-street');return json({data:{street:{houseNumbers:[{id:'fixture-house',name:'7 A'},{id:'wrong-house',name:'9'}]}}});}
    if(query.includes('query WasteTypes'))return json({data:{houseNumber:{wasteTypes:[{id:'paper-kind',name:'Papiertonne'},{id:'other-kind',name:'Wertstoffe'}]}}});
    assert.deepEqual(variables.wasteTypes,['paper-kind']);assert.equal(variables.showInactive,false);assert.equal(variables.idHouseNumber,'fixture-house');
    return json({data:{appointments:[appointment('2026-06-13'),appointment('2026-06-13'),appointment('2026-06-12','other-kind','Wertstofftonne')]}});
  };
  const result=await loadAlba({address:address(),from:'2026-06-11',fetchImpl});
  assert.deepEqual(result.events,[{bin:'paper',date:'2026-06-13',shifted:false}]);assert.match(result.notice,/2027/);
  assert.equal(JSON.stringify(result).includes(credential),false);
  const count=calls.length;await loadAlba({address:address(),reference:result.reference,from:'2026-06-11',fetchImpl});assert.equal(calls.length-count,3);
});

test('ALBA excludes unrelated categories and rejects malformed dates, GraphQL failures and redirects',async()=>{
  assert.deepEqual(parseAlbaEvents([appointment('2026-06-12','unrelated','Papiertonne')],'paper-kind'),[]);
  assert.deepEqual(parseAlbaEvents([appointment('2026-06-12','paper-kind','Unrelated')],'paper-kind'),[]);
  assert.throws(()=>parseAlbaEvents([appointment('2026-02-30')],'paper-kind'));
  const fetchImpl=async(raw,init={})=>{
    assert.equal(init.redirect,'error');
    const url=new URL(raw);if(url.href===ALBA_PAGE)return new Response(`<abfallplus-publisher key="${'a'.repeat(32)}">`);
    if(url.host==='api.abfall.io')return json({apiKey:'fixture-token'});
    return json({errors:[{message:'PRIVATE raw provider response'}]});
  };
  await assert.rejects(loadAlba({address:address(),from:'2026-06-11',fetchImpl}),error=>error.providerSafe&&!error.message.includes('PRIVATE'));
});

test('waste config is PIN protected, shared, conflict checked and absent from public status',async t=>{
  const api=await listen(t,{providers:{bsr:provider('rest'),alba:provider('paper')}}),token=await api.unlock();
  assert.equal((await api.request('/settings')).status,401);
  assert.equal((await api.request('/settings',{revision:0,config:config()})).status,401);
  assert.equal((await api.request('/settings',{revision:0,config:config()},token,{origin:'https://foreign.invalid'})).status,403);
  assert.equal((await api.request('/settings',undefined,token,{'sec-fetch-site':'cross-site'})).status,403);
  const save=await api.request('/settings',{revision:0,config:config()},token);assert.equal(save.status,200);
  await api.waste.reconnect();
  assert.deepEqual((await (await api.request('/settings',undefined,token)).json()).config,config());
  assert.equal((await api.request('/settings',{revision:0,config:config()},token)).status,409);
  const snapshot=await (await api.request()).json(),raw=JSON.stringify(snapshot);
  assert.equal(snapshot.events.length,2);
  for(const privateValue of ['Beispielstraße','11111','fixture-private-id',token])assert.equal(raw.includes(privateValue),false);
  assert.equal((await api.request('/settings',{revision:1,config:{...config(),reminderDays:99}},token)).status,400);
});

test('background checks share requests, cache success, retain stale dates after failure, and recover',async t=>{
  let clock=instant(),calls=0,fail=false;
  const connectionStore=memory();await connectionStore.set('waste-collection',{version:1,revision:1,config:{...config(),bins:{rest:true,yellow:false,paper:false}},sources:{}});
  const api=await listen(t,{connectionStore,now:()=>clock,providers:{bsr:async()=>{calls++;if(fail)throw Error('private upstream URL');return provider('rest')();}}});
  await Promise.all([api.waste.reconnect(),api.waste.reconnect(),api.waste.reconnect()]);assert.equal(calls,1);
  await api.waste.reconnect();assert.equal(calls,1);
  assert.equal((await (await api.request()).json()).refreshing,false,'Cached reads must not pretend to be a new provider check');
  clock+=24*3600000;fail=true;await api.waste.reconnect();assert.equal(calls,2);
  let status=await (await api.request()).json();assert.equal(status.events[0].stale,true);assert.equal(status.statuses[0].state,'error');assert.equal(JSON.stringify(status).includes('private upstream URL'),false);
  await api.waste.reconnect();assert.equal(calls,2);
  clock+=15*60000;fail=false;await api.waste.reconnect();assert.equal(calls,3);status=await (await api.request()).json();assert.equal(status.events[0].stale,false);
});

test('daily background refresh survives restart and updates shifted or removed iCloud reminders without duplicates',async t=>{
  let clock=instant(),calls=0,pickup='2026-06-14',writes=0;
  const objects=new Map(),connectionStore=memory();
  const cfg={...config(),bins:{rest:true,yellow:false,paper:false}};
  await connectionStore.set('waste-collection',{version:1,revision:1,config:cfg,sources:{}});
  const source={url:'https://p01-caldav.icloud.com/fixture/calendars/family/',canCreate:true,canEdit:true,canDelete:true};
  const client={
    query:async()=>[...objects.entries()].map(([url,value])=>({url,...value})),
    get:async url=>{const value=objects.get(url);if(!value)throw Object.assign(Error('Not found'),{status:404});return value;},
    put:async(url,ics,etag)=>{assert.equal(etag,objects.get(url)?.etag);objects.set(url,{ics,etag:'"fixture-'+(++writes)+'"'});},
    delete:async(url,etag)=>{assert.equal(etag,objects.get(url)?.etag);objects.delete(url);writes++;}
  };
  const calendar={syncWasteCalendar:input=>syncICloudWasteCalendar({...input,client,source,assertCurrent:()=>assert.ok(input.isCurrent())})};
  const options={connectionStore,calendar,now:()=>clock,providers:{bsr:async()=>{calls++;return {events:pickup?[{bin:'rest',date:pickup}]:[]};}}};
  const first=await listen(t,options);await first.waste.reconnect();
  assert.equal(calls,1);assert.equal(objects.size,1);assert.equal(writes,1);
  const originalUrl=[...objects.keys()][0];
  clock=instant()+13*3600000;await first.waste.reconnect();assert.equal(calls,1);assert.equal(writes,1);
  const status=await(await first.request()).json();assert.equal(status.events[0].stale,false,'Daily data must stay fresh between regular checks');
  clock=instant()+24*3600000-1;
  const restarted=await listen(t,options);await restarted.waste.reconnect();assert.equal(calls,1,'Restart must retain the last provider fetch');assert.equal(writes,1);
  clock++;pickup='2026-06-15';await restarted.waste.reconnect();assert.equal(calls,2);assert.equal(objects.size,1);assert.equal(writes,3);
  assert.equal(objects.has(originalUrl),false,'The obsolete generated reminder must be removed');
  const reminder=expandResource([...objects.values()][0],'2026-06-11','2026-06-20')[0];
  assert.equal(reminder.startDate,'2026-06-14');assert.equal(reminder.time,'20:00');assert.equal(reminder.end,'20:15');
  await restarted.waste.reconnect();assert.equal(calls,2);assert.equal(writes,3);
  clock+=24*3600000;pickup=null;await restarted.waste.reconnect();assert.equal(calls,3);assert.equal(objects.size,0,'Cancelled collections remove only their generated reminder');assert.equal(writes,4);
});

test('configuration changes discard results from a former address, disabled sources do not fetch, manual paper is central',async t=>{
  let release,started;const begun=new Promise(resolve=>{started=resolve;}),gate=new Promise(resolve=>{release=resolve;});let calls=0;
  const api=await listen(t,{providers:{bsr:async()=>{calls++;started();await gate;return provider('rest')();},alba:()=>{throw Error('Should not fetch manual paper');}}}),token=await api.unlock();
  await api.waste.reconnect();assert.equal(calls,0);
  await api.request('/settings',{revision:0,config:{...config(),bins:{rest:true,yellow:false,paper:false}}},token);await begun;
  const next={...config(),address:{...address(),houseNumber:'9'},bins:{rest:false,yellow:false,paper:true},paperMode:'manual',paperDates:['2026-06-14']};
  assert.equal((await api.request('/settings',{revision:1,config:next},token)).status,200);
  release();await api.waste.reconnect();
  let snapshot=await (await api.request()).json();assert.deepEqual(snapshot.events,[{bin:'paper',date:'2026-06-14',shifted:false,stale:false,manual:true}]);
  assert.equal(api.connectionStore.get('waste-collection').sources.bsr,undefined);
  await api.request('/settings',{revision:2,config:{...next,enabled:false}},token);snapshot=await (await api.request()).json();assert.equal(snapshot.enabled,false);assert.deepEqual(snapshot.events,[]);
});

test('encrypted server storage survives restart while settings sessions do not',async t=>{
  const parent=fileURLToPath(new URL('../.local/',import.meta.url));await mkdir(parent,{recursive:true});const directory=await mkdtemp(path.join(parent,'waste-test-'));
  t.after(async()=>{const resolved=await realpath(directory);assert.equal(path.dirname(resolved),await realpath(parent));assert.ok(path.basename(resolved).startsWith('waste-test-'));await rm(resolved,{recursive:true});});
  const first=await listen(t,{connectionStore:await openConnectionStore(directory),providers:{bsr:provider('rest'),alba:provider('paper')}}),token=await first.unlock();
  await first.request('/settings',{revision:0,config:config()},token);await first.waste.reconnect();
  const before=await (await first.request()).json(),cipher=await readFile(path.join(directory,'connections.enc'),'utf8');assert.equal(cipher.includes(address().street),false);
  let fetched=false;const second=await listen(t,{connectionStore:await openConnectionStore(directory),providers:{bsr:async()=>{fetched=true;throw Error();},alba:async()=>{fetched=true;throw Error();}}});
  await second.waste.reconnect();assert.equal(fetched,false);
  const after=await (await second.request()).json();assert.deepEqual(after.events,before.events);
  assert.equal((await second.request('/settings',undefined,token)).status,401);
  const freshToken=await second.unlock();assert.deepEqual((await (await second.request('/settings',undefined,freshToken)).json()).config,config());
});
