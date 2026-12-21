import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp, mkdir, rm, readFile, realpath} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {openConnectionStore} from './connection-store.mjs';
import {createAppSettingsApi} from './app-settings-api.mjs';
import {createAppSettingsClient} from '../mockups/klar-varianten/assets/data/app-settings.js';
import {validateAppSettings,mergeAppSettings,applyAppSettings,collectAppSettings,legacyAppSettings} from '../mockups/klar-varianten/assets/data/app-settings-schema.js';
import {transitPreferences,arrivalLeadFor} from '../mockups/klar-varianten/assets/data/transit.js';
import {transitSettingsSection,readTransitSettings} from '../mockups/klar-varianten/assets/transit-settings.js';
import {newPeriod,resizePeriods,invalidPeriod} from '../mockups/klar-varianten/assets/data/timetable.js';
import {usedTimetableSubjects} from '../mockups/klar-varianten/assets/data/timetable-subjects.js';

const endpoint = '/local/familie/api/settings';

test('Dynamic calendar mode and maximum are shared across displays and survive a server restart',async t=>{
  const directory = await temporary(t), server = await listen(t,await openConnectionStore(directory));
  const first = createAppSettingsClient({fetchImpl:server.fetchImpl}), second = createAppSettingsClient({fetchImpl:server.fetchImpl});
  await first.initialize();await second.initialize();
  const values = {hourHeight:'dynamic',dynamicHourHeightMax:56};
  await first.save(values);await second.refresh();assert.deepEqual(second.values,values);
  const restarted = await listen(t,await openConnectionStore(directory)), third = createAppSettingsClient({fetchImpl:restarted.fetchImpl});
  await third.initialize();assert.deepEqual(third.values,values);
  await third.save({hourHeight:0});assert.equal(third.values.dynamicHourHeightMax,56);
  for (const invalid of [{hourHeight:'auto'},{dynamicHourHeightMax:0},{dynamicHourHeightMax:31},{dynamicHourHeightMax:73},{dynamicHourHeightMax:48.5},{dynamicHourHeightMax:'56'}]) assert.throws(()=>validateAppSettings(invalid));
});

test('used subjects combine both plans, historical names and draft entries without duplicate aliases',()=>{
  const timetables={first:{lessons:[[{subject:'Mathe'},{subject:' Lernbereich Gesellschaftswissenschaften '},{subject:''}]]},second:{lessons:[[{subject:'Mathematik'},{subject:'Töpfern'}]]}};
  assert.deepEqual(usedTimetableSubjects(timetables,['Französisch','GeWi'],['Töpfern','Robotik','  ']),['Französisch','GeWi','Mathematik','Robotik','Töpfern']);
  assert.deepEqual(usedTimetableSubjects({},['Robotik'],[]),['Robotik'],'A previously saved subject remains selectable after its last lesson is removed');
  assert.deepEqual(usedTimetableSubjects(),[],'Unused built-in subjects are not inserted into the catalog');
});

test('Flexible timetable rows support no breaks, leading breaks, gaps and twelve lessons without forced lunch breaks',()=>{
  const periods=[{label:'1',start:'08:00',end:'08:45'},{label:'2',start:'09:00',end:'09:45'}];
  const inserted=newPeriod(periods,1,true);
  assert.deepEqual(inserted,{label:'Pause',start:'08:45',end:'09:00',break:true});
  assert.equal(invalidPeriod([periods[0],inserted,periods[1]]),-1);
  assert.deepEqual(newPeriod(periods,0,true),{label:'Pause',start:'07:45',end:'08:00',break:true});
  assert.equal(newPeriod([periods[0],{...periods[1],start:'08:45'}],1,true).end,'');
  const extended=resizePeriods(periods,12);
  assert.equal(extended.length,12);assert.equal(extended.some(p=>p.break),false);assert.equal(invalidPeriod(extended),-1);
  const lessons=extended.map(()=>Array.from({length:5},()=>({subject:'Mathematik',room:'101',teacher:''})));
  for(const count of [1,8,12]) {
    const values={timetables:{karl:{school:'Beispielschule',className:'Testklasse',periods:extended.slice(0,count),lessons:lessons.slice(0,count),manualConfigured:true}}};
    assert.deepEqual(validateAppSettings(values),values);
  }
  assert.throws(()=>validateAppSettings({timetables:{karl:{school:'Beispielschule',className:'Testklasse',periods:[inserted],lessons:[]}}}));
});

test('A manually configured day without breaks remains unchanged across displays and server restart',async t=>{
  const directory=await temporary(t),server=await listen(t,await openConnectionStore(directory));
  const first=createAppSettingsClient({fetchImpl:server.fetchImpl});await first.initialize();
  const periods=resizePeriods([{label:'1',start:'08:00',end:'08:45'}],8);
  const values={timetables:{karl:{school:'Beispielschule',className:'Testklasse',periods,lessons:periods.map((p,i)=>Array.from({length:5},()=>({subject:'Fach '+(i+1),room:String(i+100),teacher:''}))),manualConfigured:true}}};
  await first.save(values);
  const second=createAppSettingsClient({fetchImpl:server.fetchImpl});await second.initialize();assert.deepEqual(second.values,values);
  const reopened=await listen(t,await openConnectionStore(directory)),third=createAppSettingsClient({fetchImpl:reopened.fetchImpl});await third.initialize();assert.deepEqual(third.values,values);
});

test('Arrival standard inherits across calendars, keeps custom legacy leads and validates editable overrides',()=>{
  const initial=transitPreferences();
  assert.equal(arrivalLeadFor(initial,'family'),10);assert.equal(arrivalLeadFor(initial,'oskar'),10);
  assert.deepEqual(transitPreferences({transit:initial}),initial);
  const legacy=transitPreferences({transit:{arrivalLead:{oskar:20,karl:10}}});
  assert.equal(legacy.arrivalLead.oskar,20);assert.equal(legacy.arrivalLead.karl,null);
  legacy.arrivalLead.default=25;
  assert.equal(arrivalLeadFor(legacy,'oskar'),20);assert.equal(arrivalLeadFor(legacy,'karl'),25);assert.equal(arrivalLeadFor(legacy,'family'),25);
  const form=new FormData();
  for(const [key,value] of Object.entries({transitOrigin:'Beispielweg 5, Teststadt',transitLeadDefault:25,transitLeadOskar:'',transitLeadKarl:0,transitBoardingBuffer:4})) form.set(key,value);
  const values=readTransitSettings(form);
  assert.deepEqual(values.transit.arrivalLead,{default:25,oskar:null,karl:0});assert.deepEqual(validateAppSettings(values),values);
  assert.equal(arrivalLeadFor(transitPreferences(values),'oskar'),25);assert.equal(arrivalLeadFor(transitPreferences(values),'karl'),0);
  const html=transitSettingsSection(values);
  assert.match(html,/name="transitLeadDefault"[^>]+value="25"/);assert.match(html,/name="transitLeadOskar"[^>]+value=""/);
  assert.ok(html.indexOf('name="transitBoardingBuffer"')<html.indexOf('name="transitLeadDefault"'));
  for(const value of ['',-1,91,'1.5']) {form.set('transitLeadDefault',value);assert.throws(()=>readTransitSettings(form));}
  assert.throws(()=>validateAppSettings({transit:{...values.transit,arrivalLead:{...values.transit.arrivalLead,default:null}}}));
});

test('Arrival standard is shared between displays and survives a backend restart',async t=>{
  const directory=await temporary(t),connections=await openConnectionStore(directory),first=await listen(t,connections);
  const a=createAppSettingsClient({fetchImpl:first.fetchImpl}),b=createAppSettingsClient({fetchImpl:first.fetchImpl});
  await a.initialize();await b.initialize();
  const values={transit:{origin:'Beispielweg 5, Teststadt',arrivalLead:{default:18,oskar:null,karl:5},boardingBuffer:4}};
  await a.save(values);await b.refresh();assert.deepEqual(b.values,values);
  const restarted=await listen(t,await openConnectionStore(directory)),c=createAppSettingsClient({fetchImpl:restarted.fetchImpl});
  await c.initialize();assert.deepEqual(c.values,values);
});
const configuration = () => ({
  homeUrl:'/lovelace/home',location:'Teststadt',hourHeight:80,rollingDays:9,allowCalendarWrites:false,
  idle:5,dim:40,nightDarkness:75,nightSurface:'gray',nightGray:25,timetableSubjects:['Mathematik','Robotik'],
  subjectColors:{mathematik:'#ee33aa',robotik:'#123456'},
  calendarColors:{family:'#123456',oskar:'#456789',karl:'#789abc'},
  householdColors:{claudia:'#102030',marco:'#203040',oskar:'#304050',karl:'#405060'},
  transit:{origin:'Beispielweg 42, Teststadt',arrivalLead:{oskar:12,karl:8},boardingBuffer:4},
  preferences:{schoolStyle:'heft',taskView:'people',shoppingView:'market'},
  noteSettings:{'test-note':{important:true,attention:'blink'}},
  timetables:{karl:{school:'Beispielschule',className:'3x',periods:[{label:'1',start:'08:00',end:'08:45'},{label:'Pause',start:'08:45',end:'09:00',break:true},{label:'2',start:'09:00',end:'09:45'}],lessons:Array.from({length:8},() => Array.from({length:5},() => ({subject:'Mathematik',room:'101',teacher:''}))),manualConfigured:true}}
});
async function temporary(t) {
  const parent = fileURLToPath(new URL('../.local/',import.meta.url));
  await mkdir(parent,{recursive:true});
  const directory = await mkdtemp(path.join(parent,'app-settings-test-'));
  t.after(async () => {
    const resolved = await realpath(directory);
    assert.equal(path.dirname(resolved),await realpath(parent));
    assert.ok(path.basename(resolved).startsWith('app-settings-test-'));
    await rm(resolved,{recursive:true});
  });
  return directory;
}
async function listen(t, connectionStore) {
  const api = createAppSettingsApi({connectionStore});
  const server = http.createServer(async (req,res) => { if (!await api(req,res,new URL(req.url,'http://localhost'))) {res.writeHead(404);res.end();} });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(async () => {server.closeAllConnections();await new Promise(resolve => server.close(resolve));});
  const origin = 'http://127.0.0.1:' + server.address().port;
  const request = (route = endpoint, payload, headers = {}) => fetch(origin + route,{method:payload === undefined ? 'GET' : 'POST',headers:{origin,'Content-Type':'application/json','sec-fetch-site':'same-origin',...headers},...(payload !== undefined ? {body:typeof payload === 'string' ? payload : JSON.stringify(payload)} : {})});
  const fetchImpl = (route, init = {}) => fetch(origin + route,{...init,headers:{origin,...init.headers}});
  return {request,fetchImpl,origin};
}

test('shared schema covers every settings section without accepting secrets or organizer content', () => {
  const values = configuration();
  assert.deepEqual(validateAppSettings(values),values);
  for (const invalid of [
    {apiKey:'fabricated'}, {notes:[]}, {homeUrl:'javascript:alert(1)'},{homeUrl:'https://name:password@example.invalid'},
    {hourHeight:31},{hourHeight:129},{rollingDays:1},{allowCalendarWrites:'true'}, {idle:2},{dim:14},
    {nightSurface:'unknown'},{nightGray:-1},{nightGray:101},{nightGray:1.5},{nightGray:'25'},
    {timetableSubjects:'Mathematik'},{timetableSubjects:['']},{timetableSubjects:['x'.repeat(101)]},{timetableSubjects:Array(501).fill('Fach')},
    {calendarColors:{family:'red'}},{preferences:{taskView:'unknown'}},{preferences:{secret:'fabricated'}},
    {timetables:{other:values.timetables.karl}},
    {timetables:{karl:{...values.timetables.karl,periods:[{label:'1',start:'09:00',end:'08:00'}]}}},
    {noteSettings:{x:{important:true,attention:'unsafe',text:'must not persist'}}}
  ]) assert.throws(() => validateAppSettings(invalid));
  const data = {settings:{},preferences:{showCancelled:false},timetables:{},notes:[{id:'test-note',title:'Content stays local',important:false,attention:'none',acknowledgedAt:'old'}],tasks:[{id:'local'}]};
  applyAppSettings(data,values);
  assert.equal(data.settings.hourHeight,80);
  assert.equal(data.preferences.taskView,'people');
  assert.equal(data.preferences.showCancelled,false);
  assert.equal(data.notes[0].title,'Content stays local');
  assert.equal(data.notes[0].acknowledgedAt,'');
  const updated = data.notes[0].updatedAt;
  data.notes[0].acknowledgedAt = 'confirmed';
  applyAppSettings(data,values);
  assert.equal(data.notes[0].acknowledgedAt,'confirmed');
  assert.equal(data.notes[0].updatedAt,updated);
  assert.deepEqual(data.tasks,[{id:'local'}]);
});

test('legacy import includes only configured values and never replaces intentional clears', () => {
  const data = {settings:configuration(),preferences:configuration().preferences,timetables:configuration().timetables,notes:[{id:'test-note',important:true,attention:'blink'}]};
  // Use the settings fields only, exactly as the real store does.
  delete data.settings.preferences;delete data.settings.timetables;delete data.settings.noteSettings;
  const defaults = structuredClone(data); delete defaults.timetables.karl.manualConfigured;
  delete data.timetables.karl.manualConfigured;
  assert.deepEqual(legacyAppSettings(data,defaults),{});
  data.settings.hourHeight = 96; data.timetables.karl.lessons[0][0].subject = 'Deutsch';
  const legacy = legacyAppSettings(data,defaults);
  assert.equal(legacy.hourHeight,96);assert.equal(legacy.timetables.karl.lessons.length,8);
  assert.equal(legacy.location,undefined);
  assert.equal(collectAppSettings(data).notes,undefined);
  assert.deepEqual(mergeAppSettings({location:'',allowCalendarWrites:false,hourHeight:0}, {location:'Old',allowCalendarWrites:true,hourHeight:96,preferences:{taskView:'board'}},true), {location:'',allowCalendarWrites:false,hourHeight:0,preferences:{taskView:'board'}});
});

test('two displays share all settings and encrypted persistence survives server restart', async t => {
  const directory = await temporary(t), store = await openConnectionStore(directory);
  const {fetchImpl,request} = await listen(t,store);
  let changes = 0;
  const first = createAppSettingsClient({fetchImpl});
  const second = createAppSettingsClient({fetchImpl,onChange:() => changes++});
  await Promise.all([first.initialize(),second.initialize()]);
  await first.save(configuration());
  await second.refresh();
  assert.equal(changes,1);
  assert.deepEqual(second.values,configuration());
  assert.equal((await request()).headers.get('cache-control'),'no-store');
  const encrypted = await readFile(path.join(directory,'connections.enc'),'utf8');
  assert.ok(!encrypted.includes('Beispielweg') && !encrypted.includes('Beispielschule'));
  const reopened = await openConnectionStore(directory);
  const restarted = await listen(t,reopened);
  const fresh = createAppSettingsClient({fetchImpl:restarted.fetchImpl});
  await fresh.initialize();
  assert.deepEqual(fresh.values,configuration());
  assert.equal(fresh.revision,1);
});

test('concurrent stale edits conflict; migration only fills missing settings and child plans', async t => {
  const {request} = await listen(t,await openConnectionStore(await temporary(t)));
  const updates = await Promise.all([request(endpoint,{revision:0,values:{hourHeight:80}}),request(endpoint,{revision:0,values:{hourHeight:96}})]);
  assert.deepEqual(updates.map(r => r.status).sort(),[200,409]);
  const current = await (await request()).json();
  assert.equal(current.revision,1);
  await request(endpoint,{revision:1,values:{location:'',allowCalendarWrites:false}});
  const migrated = await (await request(endpoint + '/migrate',{values:{hourHeight:32,location:'Legacy',allowCalendarWrites:true,timetables:configuration().timetables}})).json();
  assert.equal(migrated.values.hourHeight,current.values.hourHeight);
  assert.equal(migrated.values.location,''); assert.equal(migrated.values.allowCalendarWrites,false);
  assert.equal(migrated.values.timetables.karl.lessons.length,8);
  assert.equal(migrated.revision,3);
  const repeated = await (await request(endpoint + '/migrate',{values:{location:'Legacy'}})).json();
  assert.equal(repeated.revision,3);
});

test('invalid and foreign writes are rejected and failures never report a browser-only success', async t => {
  const durable = await openConnectionStore(await temporary(t));
  const {request,origin} = await listen(t,durable);
  for (const headers of [{origin:'http://foreign.invalid'},{'sec-fetch-site':'cross-site'},{'sec-fetch-site':'same-site'},{'Content-Type':'text/plain'}]) assert.equal((await request(endpoint,{revision:0,values:{hourHeight:80}},headers)).status,403,JSON.stringify(headers));
  const foreignHost = await new Promise((resolve,reject) => {
    const req = http.request(origin + endpoint,{headers:{host:'foreign.invalid'}},res => {res.resume();resolve(res.statusCode);});
    req.on('error',reject);req.end();
  });
  assert.equal(foreignHost,403);
  for (const payload of ['{',{}, {revision:0,values:{token:'fabricated'}}, {revision:0,values:{hourHeight:2}}, {revision:-1,values:{}}]) assert.equal((await request(endpoint,payload)).status,400);
  assert.equal((await request(endpoint,' '.repeat(128001))).status,413);
  assert.equal((await request(endpoint + '/migrate')).status,405);
  assert.equal((await (await request()).json()).revision,0);
  const unavailable = await listen(t,null);
  assert.equal((await unavailable.request()).status,503);
  const failure = await listen(t,{get:() => null,set:async () => {throw Error('fabricated disk error');}});
  const client = createAppSettingsClient({fetchImpl:failure.fetchImpl});
  await client.initialize();
  await assert.rejects(client.save({hourHeight:80}),{status:503});
  assert.equal(client.revision,0);assert.deepEqual(client.values,{});
  assert.equal(client.available,false);
  const corrupt = await listen(t,{get:() => ({apiVersion:1,revision:1,values:{secret:'fabricated'}}),set:async () => assert.fail('Must not overwrite corrupt data')});
  assert.equal((await corrupt.request()).status,503);
  assert.equal((await corrupt.request(endpoint,{revision:0,values:{}})).status,503);
});

test('old background responses cannot undo a newer save; offline errors preserve cached app values', async () => {
  let resolveRead;
  const responses = [], changed = [];
  const client = createAppSettingsClient({fetchImpl:async () => responses.shift()(),onChange:s => changed.push(s.revision)});
  responses.push(() => new Promise(resolve => {resolveRead = resolve;}));
  const reading = client.refresh();
  responses.push(() => Response.json({apiVersion:1,revision:2,values:{hourHeight:96}}));
  await client.save({hourHeight:96},1);
  resolveRead(Response.json({apiVersion:1,revision:1,values:{hourHeight:64}}));
  await reading;
  assert.equal(client.revision,2);assert.equal(client.values.hourHeight,96);assert.deepEqual(changed,[2]);
  responses.push(() => {throw Error('offline');});
  await assert.rejects(client.save({hourHeight:112}));
  assert.equal(client.values.hourHeight,96);assert.equal(client.available,false);
  responses.push(() => Response.json({apiVersion:1,revision:2,values:{hourHeight:96}}));
  await client.refresh(); assert.equal(client.available,true);
});

test('real browser store retries legacy import after offline startup, applies app defaults and resists stale browser storage', async t => {
  const {request,origin:apiOrigin} = await listen(t,await openConnectionStore(await temporary(t)));
  await request(endpoint,{revision:0,values:{location:'Serverstadt',hourHeight:64}});
  const key = 'family-dashboard:klar-proposals:v1', sharedKey = 'family-dashboard:app-settings:v1';
  const legacy = {version:1,schoolVersion:1,organizerVersion:1,events:[],notes:[],tasks:[],shopping:[],categories:[],settings:{location:'Alter Ort',hourHeight:96,homeUrl:'',idle:0,dim:35},preferences:{schoolStyle:'atelier',taskView:'board',shoppingView:'categories'},timetables:configuration().timetables};
  const items = new Map([[key,JSON.stringify(legacy)]]), intervals = [];
  const previous = Object.fromEntries(['window','document','localStorage','fetch','setInterval'].map(k => [k,globalThis[k]]));
  let online = false;
  globalThis.window = new EventTarget(); globalThis.document = new EventTarget();
  globalThis.document.visibilityState = 'visible';
  globalThis.localStorage = {getItem:k => items.get(k) || null,setItem:(k,v) => items.set(k,v)};
  const nodeFetch = previous.fetch;
  globalThis.fetch = (route, init = {}) => online ? nodeFetch(new URL(route,apiOrigin),{...init,headers:{origin:apiOrigin,...init.headers}}) : Promise.reject(Error('offline'));
  globalThis.setInterval = callback => {intervals.push(callback);return 0;};
  try {
    const module = await import('../mockups/klar-varianten/assets/data/store.js?shared-settings-test');
    assert.equal(module.appSettings.available,false);
    assert.equal(module.store.data.settings.hourHeight,96,'Offline startup keeps legacy settings for migration');
    online = true;
    await intervals[0]();
    assert.equal(module.store.data.settings.location,'Serverstadt');
    assert.equal(module.store.data.settings.hourHeight,64,'The server wins over old browser values');
    assert.equal(module.store.data.timetables.karl.school,'Beispielschule');
    assert.equal(JSON.parse(items.get(sharedKey)).migrated,true);
    const canonical = await (await request()).json();
    assert.equal(canonical.values.timetables.karl.lessons.length,8);
    assert.equal(canonical.values.timetables.oskar,undefined,'Unconfigured demo plans are not imported');
    await request(endpoint,{revision:canonical.revision,values:{hourHeight:112,preferences:{taskView:'people'}}});
    await module.appSettings.refresh();
    assert.equal(module.store.data.settings.hourHeight,112);
    assert.equal(module.store.data.preferences.taskView,'people');
    items.set(key,JSON.stringify(legacy));
    const storage = new Event('storage'); Object.assign(storage,{key,newValue:items.get(key)});
    window.dispatchEvent(storage);
    assert.equal(module.store.data.settings.hourHeight,112,'Another local tab cannot restore stale settings');
    assert.equal(module.store.data.preferences.taskView,'people');
    online = false;
    await assert.rejects(module.appSettings.save({hourHeight:80}));
    assert.equal(module.store.data.settings.hourHeight,112,'Failed saves leave the live settings unchanged');
  } finally {
    for (const [key,value] of Object.entries(previous)) if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
  }
});
