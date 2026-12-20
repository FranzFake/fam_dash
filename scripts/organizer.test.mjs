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
import {defaultActivities,appToday} from '../mockups/klar-varianten/assets/data/organizer-schema.js';
import {legacyOrganizer} from '../mockups/klar-varianten/assets/data/organizer-migration.js';
import {createRewardDemo} from '../mockups/klar-varianten/assets/data/rewards-model.js';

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
async function listen(t,connectionStore) {
  const api = createOrganizerApi({connectionStore}), settings = createAppSettingsApi({connectionStore});
  const server = http.createServer(async (req,res) => {const url = new URL(req.url,'http://localhost');if (!await api(req,res,url) && !await settings(req,res,url)) {res.writeHead(404);res.end();}});
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(async () => {server.closeAllConnections();await new Promise(resolve => server.close(resolve));});
  const origin = 'http://127.0.0.1:' + server.address().port;
  const fetchImpl = (route,init = {}) => fetch(origin + route,{...init,headers:{origin,...init.headers}});
  const request = (payload,route = endpoint,headers = {}) => fetchImpl(route,{method:payload === undefined ? 'GET' : 'POST',headers:{'Content-Type':'application/json',...headers},...(payload === undefined ? {} : {body:typeof payload === 'string' ? payload : JSON.stringify(payload)})});
  return {request,fetchImpl,origin};
}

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

test('legacy migration is missing-only, keeps zero counters and tombstones, and never doubles identical browser copies',async t => {
  const api = await listen(t,await openConnectionStore(await temporary(t)));
  const source = legacy();source.activities[0].goal = 40;
  await api.request(operation({data:source}),endpoint + '/migrate');
  let current = await (await api.request()).json();assert.equal(current.data.activities[0].goal,40);
  await api.request(put('notes',{...note(),title:'Zentrale Fassung'},1));
  for (let i = 0;i < 2;i++) await api.request(operation({type:'reward-delta',entry:source.entries[0],delta:-1}));
  await api.request(operation({data:source}),endpoint + '/migrate');
  current = await (await api.request()).json();assert.equal(current.data.notes[0].title,'Zentrale Fassung');assert.equal(current.data.entries[0].count,0);
  await api.request(operation({type:'records',changes:[{kind:'notes',id:'sample-note',version:2,remove:true}]}));
  await api.request(operation({data:source}),endpoint + '/migrate');
  current = await (await api.request()).json();assert.deepEqual(current.data.notes,[]);assert.equal(current.data.entries[0].count,0);
});

test('fresh browser examples do not seed shared data; modified legacy records and reward history remain importable',() => {
  const defaults = {notes:[note()],tasks:[task()]}, data = structuredClone(defaults);
  assert.deepEqual(legacyOrganizer(data,defaults,false,null).notes,[]);
  assert.deepEqual(legacyOrganizer(data,defaults,true,null).tasks,[]);
  data.tasks[0].dueAt = '2026-01-11T09:00:00.000Z';
  assert.equal(legacyOrganizer(data,defaults,true,null).tasks[0].dueAt,data.tasks[0].dueAt,'A configured deadline is never discarded because the task kept its example title');
  data.notes[0].text = 'Bearbeiteter Test';data.tasks[0].done = true;
  const demo = createRewardDemo();
  assert.deepEqual(legacyOrganizer(data,defaults,true,demo).entries,[]);
  demo.entries.push({activity:'dishes',date:appToday(),person:'claudia',count:1});
  const imported = legacyOrganizer(data,defaults,true,demo);
  assert.equal(imported.notes[0].text,'Bearbeiteter Test');assert.equal(imported.tasks[0].done,true);
  assert.ok(imported.entries.some(e => e.person === 'claudia'));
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
    const stale = JSON.parse(first.items.get(key));stale.notes = [];stale.tasks = [];
    first.items.set(key,JSON.stringify(stale));
    const storageEvent = new Event('storage');Object.assign(storageEvent,{key,newValue:first.items.get(key)});window.dispatchEvent(storageEvent);
    assert.equal(one.store.data.notes.length,1);assert.equal(one.store.data.tasks.length,1);
    online = false;await assert.rejects(one.organizer.put('notes',{...note(),title:'Offline draft'},2));
    assert.equal(one.store.data.notes[0].title,'Testnotiz');
    online = true;await one.organizer.refresh();
    assert.equal(JSON.parse(first.items.get('family-dashboard:organizer:v1')).migrated,true);
    assert.equal(one.organizerStatus().available,true);
  } finally {for (const [key,value] of Object.entries(previous)) if (value === undefined) delete globalThis[key];else globalThis[key] = value;}
});
