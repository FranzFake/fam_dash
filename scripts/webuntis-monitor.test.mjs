import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtemp,rm,realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { changeSnapshot,timetableChanges } from './webuntis-changes.mjs';
import { createWebUntisMonitor } from './webuntis-monitor.mjs';
import { createWebUntisApi } from './webuntis-api.mjs';
import { openConnectionStore } from './connection-store.mjs';
import { validateAppSettings } from '../mockups/klar-varianten/assets/data/app-settings-schema.js';
import { defaultWebUntisNotice,webUntisNoticeWindow,webUntisLocalTime } from '../mockups/klar-varianten/assets/data/webuntis-notice-settings.js';

const date='2026-12-21',days=['2026-12-21','2026-12-22','2026-12-23','2026-12-24','2026-12-25'];
const row=(value={})=>({id:1,date:20261221,startTime:800,endTime:845,su:[{name:'Mathematik'}],ro:[{name:'A1'}],te:[{name:'Lehrkraft A'}],...value});
const snapshot=rows=>changeSnapshot(rows,date);
const compare=(a,b)=>timetableChanges(a===null?null:snapshot(a),snapshot(b));
function fixture(){
  const records=new Map([['app-settings',{values:{webuntisNotice:{...defaultWebUntisNotice}}}],['webuntis:oskar',{host:'example.webuntis.com',school:'example',username:'example-user',password:'fictional-password'}]]);
  let at=Date.parse(date+'T05:00:00Z'),raw=[row()],fail=false,writesFail=false,calls=0;
  const store={get:key=>structuredClone(records.get(key)||null),set:async(key,value)=>{if(writesFail)throw Error('storage');records.set(key,structuredClone(value));}};
  const monitor=()=>createWebUntisMonitor({connectionStore:store,now:()=>at,load:async(child,target)=>{calls++;if(fail)throw Error('upstream private detail');return {days:target>days[4]?['2026-12-28','2026-12-29','2026-12-30','2026-12-31','2027-01-01']:days,raw};}});
  return {records,store,monitor,set time(v){at=Date.parse(v);},advance:ms=>at+=ms,set raw(v){raw=v;},set offline(v){fail=v;},set writesFail(v){writesFail=v;},get calls(){return calls;}};
}

test('notice settings are shared, strict and use Berlin school mornings in winter/summer',()=>{
  assert.deepEqual(validateAppSettings({webuntisNotice:{...defaultWebUntisNotice}}).webuntisNotice,defaultWebUntisNotice);
  for(const patch of [{enabled:'true'},{start:'6:00'},{end:'05:00'},{end:'06:00'},{mode:'unknown'},{secret:'no'}])assert.throws(()=>validateAppSettings({webuntisNotice:{...defaultWebUntisNotice,...patch}}));
  for(const at of ['2026-12-21T04:59:59Z','2026-12-21T09:00:00Z','2026-12-20T06:30:00Z'])assert.equal(webUntisNoticeWindow(defaultWebUntisNotice,Date.parse(at)),false);
  for(const at of ['2026-12-21T05:00:00Z','2026-12-21T08:59:59Z','2026-07-20T04:00:00Z'])assert.equal(webUntisNoticeWindow(defaultWebUntisNotice,Date.parse(at)),true);
  assert.deepEqual(webUntisLocalTime(Date.parse('2026-12-20T23:30:00Z')),{date:'2026-12-21',time:'00:30'});
});

test('first plan is a baseline; only explicit cancellation/substitution flags alert without a previous snapshot',()=>{
  assert.deepEqual(compare(null,[row({code:'irregular',info:'Projektunterricht'})]),[]);
  const changes=compare(null,[row({code:'cancelled'}),row({id:2,startTime:900,endTime:945,substText:'Vertretung',ro:[{name:'B2'}]})]);
  assert.equal(changes.length,2);assert.deepEqual(changes[0].details,['Fällt aus']);assert.ok(changes[1].details.includes('Vertretung'));assert.ok(changes[1].details.includes('Raum: B2'));
  assert.ok(!JSON.stringify(changes).includes('→'));
});

test('exact subject, time, room and teacher changes, added and removed lessons are explained',()=>{
  const [changed]=compare([row()],[row({startTime:900,endTime:945,su:[{name:'Deutsch'}],ro:[{name:'B2'}],te:[{name:'Lehrkraft B'}]})]);
  assert.deepEqual(changed.details,['Fach: Mathematik → Deutsch','Zeit: 08:00–08:45 → 09:00–09:45','Raum: A1 → B2','Lehrkraft: Lehrkraft A → Lehrkraft B']);
  assert.ok(compare([], [row()])[0].details.includes('Zusätzlicher Unterricht'));
  assert.deepEqual(compare([row()],[])[0].details,['Nicht mehr im aktuellen WebUntis-Plan enthalten']);
  assert.ok(compare([row({code:'cancelled'})],[row()])[0].details.includes('Findet wieder statt'));
});

test('aliases, reordering, duplicate records and double periods never invent changes; parallel cancellations stay separate',()=>{
  const a=row({endTime:935}),b=row({id:2,startTime:955,endTime:1040,su:[{name:'Deutsch'}]});
  assert.deepEqual(compare([a,b],[b,{...a,su:[{name:'Mathe'}]},a]),[]);
  const split=[row({sg:'Gruppe A'}),row({id:2,sg:'Gruppe B'})];
  assert.deepEqual(compare(split,[split[1],split[0],split[0]]),[]);
  assert.equal(compare(split,split.map(r=>({...r,code:'cancelled'}))).length,1);
  assert.equal(compare(null,[row(),row({id:2,code:'cancelled'})]).length,1);
  const moved=compare([row({id:undefined})],[row({id:undefined,startTime:900,endTime:945})]);assert.equal(moved.length,1);assert.ok(moved[0].details[0].startsWith('Zeit:'));
});

test('morning checks are server-wide, throttled and centrally acknowledged; a new change re-alerts',async()=>{
  const f=fixture(),monitor=f.monitor();
  await Promise.all([monitor.tick(),monitor.tick(),monitor.tick()]);assert.equal(f.calls,1);assert.deepEqual(monitor.snapshot().notices,[]);
  f.raw=[row({ro:[{name:'B2'}]})];f.advance(299999);await monitor.tick();assert.equal(f.calls,1);
  f.advance(1);await monitor.tick();assert.equal(f.calls,2);
  let notice=monitor.snapshot().notices[0];assert.deepEqual(notice.items[0].details,['Raum: A1 → B2']);
  await monitor.acknowledge(notice.id);assert.ok(monitor.snapshot().notices[0].acknowledgedAt);
  f.advance(300000);await monitor.tick();assert.ok(monitor.snapshot().notices[0].acknowledgedAt);
  f.raw=[row({ro:[{name:'C3'}]})];f.advance(300000);await monitor.tick();assert.equal(monitor.snapshot().notices[0].acknowledgedAt,'');
  await assert.rejects(()=>monitor.acknowledge(notice.id),e=>e.status===409);
  // Reverting to the saved schedule clears the hint.
  f.raw=[row()];f.advance(300000);await monitor.tick();assert.deepEqual(monitor.snapshot().notices,[]);
});

test('outside-window baseline prepares the next morning, including Sunday to Monday and week rollover',async()=>{
  const f=fixture(),monitor=f.monitor();f.time='2026-12-20T18:00:00Z';await monitor.tick();assert.equal(f.calls,1);assert.deepEqual(monitor.snapshot().notices,[]);
  assert.ok(f.records.get('webuntis-monitor').days['oskar:2026-12-21']);
  f.time=date+'T05:00:00Z';f.raw=[row({code:'cancelled'})];await monitor.tick();assert.equal(monitor.snapshot().notices.length,1);
  f.time=date+'T09:00:00Z';await monitor.tick();assert.deepEqual(monitor.snapshot().notices,[]);
  f.time='2026-12-25T11:00:00Z';await monitor.tick();assert.ok(f.records.get('webuntis-monitor').days['oskar:2026-12-28']);
});

test('disabled checks and unconfigured children issue no requests; configuration updates apply centrally',async()=>{
  const f=fixture(),monitor=f.monitor();f.records.get('app-settings').values.webuntisNotice.enabled=false;
  await monitor.tick();assert.equal(f.calls,0);assert.deepEqual(monitor.snapshot().notices,[]);
  f.records.get('app-settings').values.webuntisNotice.enabled=true;await monitor.tick();assert.equal(f.calls,1);
  f.records.delete('webuntis:oskar');await monitor.tick();assert.equal(f.calls,1);assert.equal(monitor.snapshot().accounts.oskar.configured,false);
});

test('failed checks retry and keep truthful status; storage failure never publishes unsaved changes',async()=>{
  const f=fixture(),monitor=f.monitor();await monitor.tick();const checked=monitor.snapshot().accounts.oskar.checkedAt;
  f.advance(300000);f.offline=true;await monitor.tick();assert.equal(f.calls,2);assert.equal(monitor.snapshot().accounts.oskar.checkedAt,checked);assert.match(monitor.snapshot().accounts.oskar.error,/fehlgeschlagen/);
  await monitor.tick();assert.equal(f.calls,2);f.advance(60000);f.offline=false;f.writesFail=true;f.raw=[row({code:'cancelled'})];await monitor.tick();assert.deepEqual(monitor.snapshot().notices,[]);
  f.advance(60000);f.writesFail=false;await monitor.tick();assert.equal(monitor.snapshot().notices.length,1);assert.equal(monitor.snapshot().accounts.oskar.error,'');
});

test('new devices and service restarts share notices and acknowledgements; yesterday never leaks into today',async()=>{
  const f=fixture(),a=f.monitor();await a.tick();f.advance(300000);f.raw=[row({code:'cancelled'})];await a.tick();await a.acknowledge(a.snapshot().notices[0].id);
  const b=f.monitor();assert.deepEqual(b.snapshot(),a.snapshot());await b.tick();assert.equal(f.calls,2);
  f.time='2026-12-22T05:00:00Z';assert.deepEqual(b.snapshot().notices,[]);await b.tick();assert.deepEqual(b.snapshot().notices,[]);assert.ok(Object.keys(f.records.get('webuntis-monitor').days).every(k=>k.slice(k.indexOf(':')+1)>='2026-12-22'));
});

test('disconnect/reset during an in-flight check cannot resurrect a previous account report',async()=>{
  const f=fixture();let release;
  const monitor=createWebUntisMonitor({connectionStore:f.store,now:()=>Date.parse(date+'T05:00:00Z'),load:()=>new Promise(resolve=>release=()=>resolve({days,raw:[row({code:'cancelled'})]}))});
  const pending=monitor.tick();await monitor.reset('oskar');release();await pending;assert.deepEqual(monitor.snapshot().notices,[]);
});

test('encrypted persistent monitor state survives a real store reopen',async()=>{
  const directory=await mkdtemp(path.join(tmpdir(),'family-untis-monitor-'));
  try{
    const a=await openConnectionStore(directory),state={version:1,days:{},reports:{example:{date,items:[]}}};await a.set('webuntis-monitor',state);
    const b=await openConnectionStore(directory);assert.deepEqual(b.get('webuntis-monitor'),state);
  }finally{
    const resolved=await realpath(directory);assert.equal(path.dirname(resolved),await realpath(tmpdir()));assert.ok(path.basename(resolved).startsWith('family-untis-monitor-'));await rm(resolved,{recursive:true});
  }
});

async function request(api,route,input,origin='http://127.0.0.1:3145'){
  const req=Readable.from(input===undefined?[]:[Buffer.from(JSON.stringify(input))]);req.method=input===undefined?'GET':'POST';req.headers={host:'127.0.0.1:3145',origin};
  const res={writeHead(status){this.status=status;},end(raw){this.value=JSON.parse(raw);this.raw=raw;}};await api(req,res,new URL('/local/familie/api/webuntis'+route,'http://localhost'));return res;
}
test('background bridge checks use only the confirmed student, renew sessions, hide raw RPC data and acknowledge centrally',async()=>{
  const f=fixture();f.raw=[];let at=Date.parse(date+'T05:00:00Z'),expired=false,auth=0;
  const calls=[],fetchImpl=async(url,options)=>{
    const rpc=JSON.parse(options.body);calls.push(rpc);
    if(rpc.method==='getTimetable'&&expired){expired=false;return new Response(JSON.stringify({error:{code:-8520}}));}
    const result=rpc.method==='authenticate'?{sessionId:'fictional-session-'+(++auth),personId:7,personType:5}:rpc.method==='getTimetable'?[row({code:'cancelled'})]:[];
    return new Response(JSON.stringify({result}));
  };
  const api=createWebUntisApi({connectionStore:f.store,fetchImpl,now:()=>at});await api.reconnect();
  assert.ok(calls.every(c=>['authenticate','getTimetable','getTimegrid'].includes(c.method)));assert.deepEqual(calls.find(c=>c.method==='getTimetable').params.options.element,{id:7,type:5});
  const a=await request(api,'/changes');assert.equal(a.status,200);assert.equal(a.value.notices.length,1);
  const table=await request(api,'/timetable?child=oskar&date='+date);assert.equal(table.value.raw,undefined);
  const id=a.value.notices[0].id;assert.equal((await request(api,'/changes/ack',{id},'https://foreign.invalid')).status,403);
  assert.equal((await request(api,'/changes/ack',{id:'bad'})).status,400);
  const ack=await request(api,'/changes/ack',{id});assert.ok(ack.value.notices[0].acknowledgedAt);
  assert.ok((await request(api,'/changes')).value.notices[0].acknowledgedAt);
  at+=300000;expired=true;await api.reconnect();assert.equal(auth,2);assert.equal((await request(api,'/changes')).value.notices[0].id,id);
  for(const response of [a,ack,table])for(const secret of ['fictional-password','example-user','fictional-session'])assert.ok(!response.raw.includes(secret));
});
