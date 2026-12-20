import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {mkdtemp,mkdir,rm,readFile,realpath} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createOrganizerApi} from './organizer-api.mjs';
import {createAppSettingsApi} from './app-settings-api.mjs';
import {openConnectionStore} from './connection-store.mjs';
import {createOrganizerClient} from '../mockups/klar-varianten/assets/data/organizer-client.js';
import {defaultActivities,appToday,emptyOrganizer} from '../mockups/klar-varianten/assets/data/organizer-schema.js';
import {createSettingsAccess} from '../mockups/klar-varianten/assets/data/settings-access.js';

const endpoint = '/local/familie/api/organizer';
const note = (id = 'sample-note') => ({id,title:'Testnotiz',text:'Erfundener Hinweis',color:'yellow',important:true,attention:'focus',updatedAt:'',acknowledgedAt:'',snoozedUntil:''});
const task = () => ({id:'sample-task',title:'Testaufgabe',description:'',assignees:['Testperson'],dueAt:'2026-01-10T09:00:00.000Z',attention:'glow',done:false,alertSeenAt:''});
const legacy = () => ({notes:[note()],tasks:[task()],activities:defaultActivities(),entries:[{activity:'dishes',date:appToday(),person:'oskar',count:2}]});
let sequence = 0;
const operation = payload => ({...payload,operationId:'test-operation-' + ++sequence});
const put = (kind,value,version = 0) => operation({type:'records',changes:[{kind,id:value.id,value,version}]});
async function temporary(t) {
  const parent = fileURLToPath(new URL('../.local/',import.meta.url));await mkdir(parent,{recursive:true});
  const directory = await mkdtemp(path.join(parent,'organizer-test-'));
  t.after(async () => {
    const resolved = await realpath(directory);
    assert.equal(path.dirname(resolved),await realpath(parent));assert.ok(path.basename(resolved).startsWith('organizer-test-'));
    await rm(resolved,{recursive:true});
  });
  return directory;
}
async function listen(t,connectionStore,options = {}) {
  const api = createOrganizerApi({connectionStore,...options}), settings = createAppSettingsApi({connectionStore});
  const server = http.createServer(async (req,res) => {const url = new URL(req.url,'http://localhost');if (!await api(req,res,url) && !await settings(req,res,url)) {res.writeHead(404);res.end();}});
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(async () => {server.closeAllConnections();await new Promise(resolve => server.close(resolve));});
  const origin = 'http://127.0.0.1:' + server.address().port;
  const fetchImpl = (route,init = {}) => fetch(origin + route,{...init,headers:{origin,...init.headers}});
  const request = (payload,route = endpoint,headers = {}) => fetchImpl(route,{method:payload === undefined ? 'GET' : 'POST',headers:{'Content-Type':'application/json',...headers},...(payload === undefined ? {} : {body:typeof payload === 'string' ? payload : JSON.stringify(payload)})});
  return {request,fetchImpl,origin};
}

test('dashboard reward changes accept only the server day, including old clients and midnight crossings',async t=>{
  let day='2026-06-12';
  const api=await listen(t,await openConnectionStore(await temporary(t)),{currentDay:()=>day});
  const delta=date=>operation({type:'reward-delta',entry:{activity:'dishes',date,person:'karl'},delta:1});
  for (const date of ['2026-06-11','2026-06-13']) {
    assert.equal((await api.request(delta(date))).status,403);
    assert.equal((await api.request({...delta(date),delta:-1})).status,403);
  }
  const todayChange=delta(day);assert.equal((await api.request(todayChange)).status,200);
  day='2026-06-13';
  assert.equal((await api.request(delta('2026-06-12'))).status,403,'An old open display cannot change yesterday');
  assert.equal((await api.request(todayChange)).status,200,'A receipt from before midnight may be read without repeating the change');
  assert.equal((await api.request(delta(day))).status,200);
  const saved=await (await api.request()).json();
  assert.deepEqual(saved.data.entries.map(e=>[e.date,e.count]),[['2026-06-12',1],['2026-06-13',1]]);
  assert.equal(saved.revision,2);
});

test('PIN-authorized reward corrections support past, future and zero with conflicts, shared persistence and no credential storage',async t=>{
  const directory=await temporary(t),storage=await openConnectionStore(directory),api=await listen(t,storage,{settingsPin:'2468'});
  const access=createSettingsAccess({fetchImpl:api.fetchImpl});await access.unlock('2468');
  const header={'X-Family-Settings-Token':access.token},entry={activity:'dishes',date:'2025-04-10',person:'oskar',count:3};
  const correction=(entry,expectedCount=0)=>operation({type:'reward-set',entry,expectedCount});
  assert.equal((await api.request(correction(entry))).status,401);
  assert.equal((await api.request(correction(entry),endpoint,{'X-Family-Settings-Token':'invalid'})).status,401);
  const first=createOrganizerClient({fetchImpl:api.fetchImpl}),second=createOrganizerClient({fetchImpl:api.fetchImpl});await first.initialize();await second.initialize();
  await first.setReward(entry,0,access.token);await second.refresh();assert.equal(second.data.entries[0].count,3);
  assert.equal((await api.request(correction({...entry,count:9}),endpoint,header)).status,409);
  const future={...entry,date:'2099-01-02',count:2};await second.setReward(future,0,access.token);
  await first.setReward({...entry,count:0},3,access.token);await second.refresh();assert.equal(second.data.entries.find(e=>e.date===entry.date).count,0);
  const rejected=await (await api.request(correction({...entry,count:100}),endpoint,header)).json();assert.ok(rejected.error);
  const snapshot=await (await api.request()).json(),encrypted=await readFile(path.join(directory,'connections.enc'),'utf8');
  assert.equal(JSON.stringify(snapshot).includes(access.token),false);assert.equal(encrypted.includes(access.token),false);
  const restarted=await listen(t,await openConnectionStore(directory),{settingsPin:'2468'});
  assert.deepEqual((await (await restarted.request()).json()).data,snapshot.data);
  assert.equal((await restarted.request(correction({...future,count:7},2),endpoint,header)).status,401,'Restart invalidates every correction session');
  await access.lock();assert.equal(access.token,'');
  assert.equal((await api.request(correction({...future,count:7},2),endpoint,header)).status,401,'Lock revokes server permission');
});

test('correction sessions expire after inactivity, renew on activity, limit PIN retries and reject foreign requests',async t=>{
  let now=1000;
  const api=await listen(t,await openConnectionStore(await temporary(t)),{settingsPin:'2468',now:()=>now});
  const unlock=endpoint+'/settings/unlock',touch=endpoint+'/settings/touch';
  for (let i=0;i<5;i++) assert.equal((await api.request({pin:'0000'},unlock)).status,401);
  assert.equal((await api.request({pin:'2468'},unlock)).status,429);
  now+=60001;
  for (const headers of [{origin:'https://foreign.invalid'},{'sec-fetch-site':'cross-site'},{'Content-Type':'text/plain'}]) assert.equal((await api.request({pin:'2468'},unlock,headers)).status,403);
  const response=await api.request({pin:'2468'},unlock),{token}=await response.json(),header={'X-Family-Settings-Token':token};
  assert.match(token,/^[a-f0-9]{64}$/);assert.equal(response.headers.get('cache-control'),'no-store');
  now+=240000;assert.equal((await api.request({},touch,header)).status,204);
  now+=240000;assert.equal((await api.request({},touch,header)).status,204);
  now+=300001;assert.equal((await api.request({},touch,header)).status,401);
  const correction=operation({type:'reward-set',entry:{activity:'dishes',date:'2020-01-02',person:'karl',count:1},expectedCount:0});
  assert.equal((await api.request(correction,endpoint,header)).status,401);
  assert.equal((await (await api.request()).json()).revision,0);
});

test('authorized absolute-count retries are idempotent and stale concurrent edits preserve all confirmed counts',async t=>{
  const api=await listen(t,await openConnectionStore(await temporary(t)),{settingsPin:'2468'}),access=createSettingsAccess({fetchImpl:api.fetchImpl});await access.unlock('2468');
  let drops=0;
  const client=createOrganizerClient({fetchImpl:async(route,init)=>{
    const response=await api.fetchImpl(route,init);
    if(init?.method==='POST'&&drops++<2){await response.text();throw Error('simulated lost response');}return response;
  }});
  const entry={activity:'dishes',date:'2020-01-02',person:'karl',count:4};await client.initialize();
  await assert.rejects(client.setReward(entry,0,access.token));
  await client.setReward(entry,0,access.token);assert.equal(client.data.entries[0].count,4);assert.equal(client.revision,1);
  const one=operation({type:'reward-set',entry:{...entry,count:5},expectedCount:4}),two=operation({type:'reward-set',entry:{...entry,count:8},expectedCount:4}),headers={'X-Family-Settings-Token':access.token};
  const responses=await Promise.all([api.request(one,endpoint,headers),api.request(two,endpoint,headers)]);assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  assert.equal((await (await api.request()).json()).data.entries[0].count,5);
});

test('notes, alerts, tasks and rewards synchronize across independent displays and survive encrypted store reopening',async t => {
  const directory = await temporary(t), durable = await openConnectionStore(directory), api = await listen(t,durable);
  const first = createOrganizerClient({fetchImpl:api.fetchImpl}), second = createOrganizerClient({fetchImpl:api.fetchImpl});
  await Promise.all([first.initialize(),second.initialize()]);
  assert.deepEqual(first.data.notes,[]);assert.deepEqual(first.data.entries,[]);
  await first.put('notes',note());await first.put('tasks',task());
  await first.changeReward('dishes',appToday(),'oskar',1);await second.refresh();
  assert.deepEqual(first.data,second.data);
  await second.put('notes',{...second.data.notes[0],acknowledgedAt:'2026-01-01T09:00:00.000Z'},1);
  await second.put('tasks',{...second.data.tasks[0],done:true,alertSeenAt:'2026-01-01T09:00:00.000Z'},1);
  await first.refresh();assert.equal(first.data.tasks[0].done,true);assert.ok(first.data.notes[0].acknowledgedAt);
  const encrypted = await readFile(path.join(directory,'connections.enc'),'utf8');
  assert.ok(!encrypted.includes('Erfundener Hinweis') && !encrypted.includes('Testperson'));
  const restarted = await listen(t,await openConnectionStore(directory));
  const third = createOrganizerClient({fetchImpl:restarted.fetchImpl});await third.initialize();
  assert.deepEqual(third.data,first.data);
  const response = await restarted.request();assert.equal(response.headers.get('cache-control'),'no-store');
  assert.equal((await restarted.request(undefined,endpoint + '?since=' + third.revision)).status,204);
});

test('concurrent household taps are atomic; retrying a lost response never duplicates an entry',async t => {
  const api = await listen(t,await openConnectionStore(await temporary(t)));
  const clients = [createOrganizerClient({fetchImpl:api.fetchImpl}),createOrganizerClient({fetchImpl:api.fetchImpl})];
  await Promise.all(clients.map(c => c.initialize()));
  await Promise.all(clients.map(c => c.changeReward('dishes',appToday(),'karl',1)));
  await clients[0].refresh();assert.equal(clients[0].data.entries[0].count,2);
  let dropped = 0;
  const unreliable = createOrganizerClient({fetchImpl:async (route,init) => {
    const response = await api.fetchImpl(route,init);
    if (init?.method === 'POST' && dropped++ < 2) {await response.text();throw Error('simulated lost response');}
    return response;
  }});
  await unreliable.initialize();
  await assert.rejects(unreliable.changeReward('dishes',appToday(),'karl',1));
  await unreliable.changeReward('dishes',appToday(),'karl',1);
  assert.equal(unreliable.data.entries[0].count,3);
  const decrement = operation({type:'reward-delta',entry:{activity:'dishes',date:appToday(),person:'karl'},delta:-1});
  await api.request(decrement);await api.request(decrement);
  const current = await (await api.request()).json();assert.equal(current.data.entries[0].count,2);
  assert.equal((await api.request({...decrement,delta:1})).status,409);
});

test('stale edits and deletions conflict per record, independent edits work, and batches are atomic',async t => {
  const api = await listen(t,await openConnectionStore(await temporary(t)));
  await api.request(put('notes',note()));await api.request(put('notes',note('other-note')));
  const simultaneous = await Promise.all([api.request(put('notes',{...note(),title:'Änderung A'},1)),api.request(put('notes',{...note(),title:'Änderung B'},1))]);
  assert.deepEqual(simultaneous.map(r => r.status).sort(),[200,409]);
  assert.equal((await api.request(put('notes',{...note('other-note'),title:'Unabhängig'},1))).status,200);
  const batch = operation({type:'records',changes:[{kind:'tasks',id:'sample-task',value:task(),version:0},{kind:'notes',id:'sample-note',remove:true,version:1}]});
  assert.equal((await api.request(batch)).status,409);
  assert.deepEqual((await (await api.request()).json()).data.tasks,[]);
  assert.equal((await api.request(operation({type:'records',changes:[{kind:'notes',id:'sample-note',remove:true,version:2}]}))).status,200);
  assert.equal((await api.request(put('notes',note(),0))).status,409,'A deleted record cannot be recreated with a stale form');
});

test('older clients cannot import local history into empty or populated central storage',async t => {
  const api = await listen(t,await openConnectionStore(await temporary(t)));
  for (const populated of [false,true]) {
    if (populated) await api.request(put('notes',note('central-note')));
    const before = await (await api.request()).json();
    const response = await api.request(operation({data:legacy()}),endpoint + '/migrate');
    assert.equal(response.status,410);
    assert.deepEqual(await (await api.request()).json(),before);
  }
});

test('device snapshots never initialize content; fresh reads follow server resets and reused revisions',async t => {
  const storage = await openConnectionStore(await temporary(t)), api = await listen(t,storage);
  const stale = {...emptyOrganizer(),revision:999};stale.data.entries = legacy().entries;
  const client = createOrganizerClient({fetchImpl:api.fetchImpl,cached:stale});
  assert.deepEqual(client.data.entries,[]);
  await client.initialize(legacy());
  assert.equal(client.revision,0);assert.deepEqual(client.data.entries,[]);assert.deepEqual(client.data.notes,[]);
  await client.put('notes',note());
  const saved = storage.get('organizer');
  const restored = structuredClone(saved);restored.data.notes[0].title = 'Restored central content';
  await storage.set('organizer',restored);await client.refresh();
  assert.equal(client.data.notes[0].title,'Restored central content','A reused revision is not mistaken for unchanged data');
  await storage.delete('organizer');await client.refresh();
  assert.equal(client.revision,0);assert.deepEqual(client.data.notes,[]);
  await client.put('notes',note('after-reset'));
  assert.equal(client.data.notes[0].id,'after-reset');
});

test('shopping lists and items synchronize centrally, persist, reject stale edits and preserve list integrity',async t => {
  const directory = await temporary(t), storage = await openConnectionStore(directory), api = await listen(t,storage);
  const first = createOrganizerClient({fetchImpl:api.fetchImpl}), second = createOrganizerClient({fetchImpl:api.fetchImpl});
  await Promise.all([first.initialize(),second.initialize()]);
  const list = {id:'test-list',name:'Testliste',color:'blue',icon:'shopping'};
  const item = {id:'test-item',title:'Testartikel',quantity:'2',category:list.id,done:false,priority:true};
  await first.put('categories',list);await first.put('shopping',item);await second.refresh();
  assert.deepEqual(second.data.shopping,first.data.shopping);assert.equal(second.data.categories.at(-1).name,'Testliste');
  await second.put('shopping',{...item,done:true},1);await first.refresh();
  assert.equal(first.data.shopping[0].done,true);
  await assert.rejects(first.put('shopping',{...item,quantity:'3'},1),{status:409});
  await assert.rejects(first.remove('categories',list.id,1),{status:409});
  assert.equal(first.data.categories.at(-1).id,list.id);
  await first.remove('shopping',item.id,2);await first.remove('categories',list.id,1);await second.refresh();
  assert.deepEqual(second.data.shopping,[]);assert.equal(second.data.categories.some(c => c.id === list.id),false);
  await assert.rejects(second.put('shopping',item),{status:409});
  const reopened = await listen(t,await openConnectionStore(directory));
  assert.deepEqual((await (await reopened.request()).json()).data,second.data);
  const old = {...emptyOrganizer(),versions:{notes:{},tasks:{},activities:{}},receipts:[]};delete old.data.shopping;delete old.data.categories;
  await storage.set('organizer',old);await first.refresh();
  assert.equal(first.data.categories.length,3);assert.deepEqual(first.data.shopping,[]);
  await first.put('shopping',{...item,id:'upgraded-item',category:'supermarkt'});
  assert.equal(first.data.shopping[0]._version,1,'Existing central storage upgrades without browser imports');
});

test('unavailable storage, rejected input and foreign requests never change or acknowledge shared records',async t => {
  const api = await listen(t,await openConnectionStore(await temporary(t)));
  for (const headers of [{origin:'http://foreign.invalid'},{'sec-fetch-site':'cross-site'},{'sec-fetch-site':'same-site'},{'Content-Type':'text/plain'}]) assert.equal((await api.request(put('notes',note()),endpoint,headers)).status,403,JSON.stringify(headers));
  const foreignHost = await new Promise((resolve,reject) => {const req = http.request(api.origin + endpoint,{headers:{host:'foreign.invalid'}},res => {res.resume();resolve(res.statusCode);});req.on('error',reject);req.end();});
  assert.equal(foreignHost,403);
  for (const input of ['{',{},put('notes',{...note(),title:''}),put('tasks',{...task(),assignees:[]}),operation({type:'reward-delta',entry:{activity:'unknown',date:appToday(),person:'karl'},delta:1})]) assert.equal((await api.request(input)).status,400);
  assert.equal((await (await api.request()).json()).revision,0);
  const missing = await listen(t,null);assert.equal((await missing.request()).status,503);
  const broken = await listen(t,{get:() => null,set:async () => {throw Error('simulated disk failure');}});
  const client = createOrganizerClient({fetchImpl:broken.fetchImpl});await client.initialize();
  await assert.rejects(client.put('notes',note()),{status:503});
  assert.deepEqual(client.data.notes,[]);assert.equal(client.available,false);
});

test('a delayed background read cannot overwrite a newer saved record',async () => {
  let resolveRead;
  const responses = [() => new Promise(resolve => {resolveRead = resolve;})];
  const data = {notes:[],tasks:[],activities:defaultActivities().map(a => ({...a,_version:1})),entries:[]};
  const client = createOrganizerClient({fetchImpl:async () => responses.shift()()});
  const reading = client.refresh();
  responses.push(() => Response.json({apiVersion:1,revision:2,data:{...data,notes:[{...note(),_version:1}]}}));
  await client.put('notes',note());
  resolveRead(Response.json({apiVersion:1,revision:1,data}));await reading;
  assert.equal(client.revision,2);assert.equal(client.data.notes.length,1);
});

test('real page stores share content across separate browser caches; old settings and local tabs cannot undo it',async t => {
  const api = await listen(t,await openConnectionStore(await temporary(t)));
  const globals = ['window','document','localStorage','fetch','setInterval'];
  const previous = Object.fromEntries(globals.map(k => [k,globalThis[k]]));
  const nodeFetch = globalThis.fetch;
  const browser = () => ({items:new Map(),window:new EventTarget(),document:new EventTarget(),intervals:[]});
  const first = browser(), second = browser();let online = true;
  function enter(b) {
    globalThis.window = b.window;globalThis.document = b.document;b.document.visibilityState = 'visible';
    globalThis.localStorage = {getItem:k => b.items.get(k) || null,setItem:(k,v) => b.items.set(k,v)};
    globalThis.setInterval = fn => {b.intervals.push(fn);return 0;};
    globalThis.fetch = (route,init = {}) => online ? nodeFetch(new URL(route,api.origin),{...init,headers:{origin:api.origin,...init.headers}}) : Promise.reject(Error('simulated offline'));
  }
  try {
    enter(first);
    const one = await import('../mockups/klar-varianten/assets/data/store.js?organizer-first-display');
    assert.deepEqual(one.store.data.notes,[]);assert.deepEqual(one.store.data.tasks,[]);
    await one.organizer.put('notes',note());await one.organizer.put('tasks',task());await one.organizer.changeReward('dishes',appToday(),'karl',1);
    enter(second);
    const two = await import('../mockups/klar-varianten/assets/data/store.js?organizer-second-display');
    assert.deepEqual(two.store.data.notes,one.store.data.notes);assert.deepEqual(two.store.data.tasks,one.store.data.tasks);
    assert.equal(two.organizer.data.entries[0].count,1);
    await two.organizer.put('notes',{...two.store.data.notes[0],acknowledgedAt:'2026-01-01T09:00:00.000Z'},1);
    await two.organizer.put('tasks',{...two.store.data.tasks[0],done:true},1);
    const currentSettings = await (await api.request(undefined,'/local/familie/api/settings')).json();
    await api.request({revision:currentSettings.revision,values:{noteSettings:{'sample-note':{important:false,attention:'none'}},hourHeight:96}},'/local/familie/api/settings');
    await two.appSettings.refresh();
    assert.equal(two.store.data.notes[0].important,true,'Old settings flags never override shared note content');
    assert.ok(two.store.data.notes[0].acknowledgedAt);
    enter(first);await one.organizer.refresh();assert.equal(one.store.data.tasks[0].done,true);
    const key = 'family-dashboard:klar-proposals:v1';
    const stale = JSON.parse(first.items.get(key));stale.notes = [note('rogue-local-note')];stale.tasks = [task()];stale.shopping = [{id:'rogue-local-item',title:'Local only'}];stale.events = [{id:'rogue-local-event'}];
    first.items.set(key,JSON.stringify(stale));
    const storageEvent = new Event('storage');Object.assign(storageEvent,{key,newValue:first.items.get(key)});window.dispatchEvent(storageEvent);
    assert.equal(one.store.data.notes.length,1);assert.equal(one.store.data.tasks.length,1);assert.equal(one.store.data.notes[0].id,'sample-note');assert.deepEqual(one.store.data.shopping,[]);assert.deepEqual(one.store.data.events,[]);
    online = false;await assert.rejects(one.organizer.put('notes',{...note(),title:'Offline draft'},2));
    assert.equal(one.store.data.notes[0].title,'Testnotiz');
    online = true;await one.organizer.refresh();
    assert.equal(first.items.has('family-dashboard:organizer:v1'),false,'No content snapshot is stored in the browser');
    assert.equal(one.organizerStatus().available,true);
    const previousSnapshot = {...emptyOrganizer(),revision:999,data:one.organizer.data};
    const third = browser();enter(third);
    third.items.set(key,JSON.stringify(stale));
    third.items.set('family-dashboard:organizer:v1',JSON.stringify({snapshot:previousSnapshot,migrated:false,legacy:legacy()}));
    third.items.set('family-dashboard:rewards-mockups:v1',JSON.stringify({version:1,...legacy()}));
    await two.organizer.changeReward('dishes',appToday(),'karl',-1);
    const three = await import('../mockups/klar-varianten/assets/data/store.js?organizer-stale-android');
    assert.equal(three.organizer.data.entries[0].count,0,'The Android device cannot resurrect an old reward');
    assert.equal(three.store.data.notes[0].id,'sample-note');assert.deepEqual(three.store.data.shopping,[]);
    online = false;
    const four = await import('../mockups/klar-varianten/assets/data/store.js?organizer-offline-reload');
    assert.equal(four.organizerStatus().available,false);
    assert.deepEqual(four.organizer.data.entries,[]);assert.deepEqual(four.store.data.notes,[]);assert.deepEqual(four.store.data.tasks,[]);
    assert.deepEqual(four.store.data.shopping,[]);assert.deepEqual(four.store.data.events,[]);
    await assert.rejects(four.organizer.changeReward('dishes',appToday(),'karl',1));
    assert.deepEqual(four.organizer.data.entries,[],'Offline taps do not create local entries');
    online = true;await four.organizer.refresh();assert.equal(four.organizer.data.entries[0].count,0);
    const browserCache = JSON.parse(third.items.get(key));
    for (const kind of ['notes','tasks','events','shopping','categories']) assert.equal(browserCache[kind],undefined);
  } finally {for (const [key,value] of Object.entries(previous)) if (value === undefined) delete globalThis[key];else globalThis[key] = value;}
});
