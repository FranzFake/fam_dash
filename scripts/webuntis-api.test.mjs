import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createWebUntisApi, normalizeTimetable } from './webuntis-api.mjs';
import { inputToISO, localInput } from '../mockups/klar-varianten/assets/data/organizer.js';

const prefix = '/local/familie/api/webuntis';
const credentials = { child:'oskar', host:'merian.webuntis.com', school:'merian', username:'test-user', password:'test-password' };
const days = ['2026-12-07','2026-12-08','2026-12-09','2026-12-10','2026-12-11'];
async function request(api, route, { method='GET', value, origin='http://127.0.0.1:3145', host='127.0.0.1:3145' } = {}) {
  const req = Readable.from(value === undefined ? [] : [Buffer.from(JSON.stringify(value))]);
  req.method = method; req.headers = {host, origin};
  const res = { writeHead(status, headers) { this.status=status; this.headers=headers; }, end(raw) { this.raw=raw; this.value=JSON.parse(raw); } };
  assert.equal(await api(req,res,new URL(prefix+route,'http://127.0.0.1:3145')),true);
  return res;
}
function fixture() {
  const calls=[]; let expired=false;
  const api = createWebUntisApi({fetchImpl:async (url, options) => {
    const call=JSON.parse(options.body); calls.push({url,options,call});
    const result = {
      authenticate:{sessionId:'test-session-id',personId:22,personType:5,klasseId:3},
      getTimetable:[{date:20261209,startTime:800,endTime:845,su:[{id:1,longname:'Mathematik'}],ro:[{id:2,name:'A 12',orgid:3}],te:[{id:4,longname:'Anna Muster'}],kl:[{id:3,name:'7a'}],code:'irregular'}],
      getSubjects:[{id:1,longName:'Mathematik'}], getRooms:[{id:2,name:'A 12'}], getTeachers:[{id:4,foreName:'Anna',longName:'Muster'}],
      getTimegrid:[{day:1,timeUnits:[{name:'1',startTime:800,endTime:845},{name:'2',startTime:850,endTime:935}]}],
      getKlassen:[{id:3,name:'7a'}], logout:null
    }[call.method];
    return {ok:true,text:async()=>JSON.stringify(expired&&call.method==='getTimetable'?{error:{code:-8520,message:'private upstream detail'}}:{result})};
  }});
  return {api,calls,expire:()=>expired=true};
}
test('connect, own timetable, cache and disconnect keep credentials out of public responses',async()=>{
  const {api,calls}=fixture();
  assert.equal((await request(api,'/status')).value.accounts.oskar.connected,false);
  const connected=await request(api,'/connect',{method:'POST',value:credentials}); assert.equal(connected.status,200);
  const auth=calls[0]; assert.equal(auth.url,'https://merian.webuntis.com/WebUntis/jsonrpc.do?school=merian'); assert.equal(auth.call.params.password,credentials.password); assert.equal(auth.options.redirect,'error');
  const timetable=await request(api,'/timetable?child=oskar&date=2026-12-09'); assert.equal(timetable.status,200);
  const subject=timetable.value.plan.lessons[0][2]; assert.equal(subject.subject,'Mathematik'); assert.equal(subject.room,'A 12'); assert.equal(subject.teacher,'Anna Muster'); assert.equal(subject.changed,true); assert.equal(timetable.value.plan.className,'7a');
  const options=calls.find(c=>c.call.method==='getTimetable').call.params.options;
  assert.deepEqual(options.element,{id:22,type:5}); assert.equal(options.startDate,20261207); assert.equal(options.endDate,20261211);
  assert.deepEqual(options.subjectFields,['id','name','longname']);
  assert.deepEqual(calls.map(c=>c.call.method).sort(),['authenticate','getTimegrid','getTimetable'].sort());
  assert.ok(calls.slice(1).every(c=>c.options.headers.Cookie==='JSESSIONID=test-session-id'&&!c.options.body.includes(credentials.password)));
  const count=calls.length; await request(api,'/timetable?child=oskar&date=2026-12-10'); assert.equal(calls.length,count);
  const status=await request(api,'/status'); assert.equal(status.value.accounts.oskar.connected,true);
  for (const res of [connected,timetable,status]) for (const secret of [credentials.password,credentials.username,'test-session-id']) assert.ok(!res.raw.includes(secret));
  await request(api,'/disconnect',{method:'POST',value:{child:'oskar'}});
  assert.equal((await request(api,'/status')).value.accounts.oskar.connected,false);
  assert.equal((await request(api,'/timetable?child=oskar&date=2026-12-09')).status,401);
});
test('rejects remote origins, non-WebUntis hosts, bad dates and unbounded request bodies',async()=>{
  const {api,calls}=fixture();
  assert.equal((await request(api,'/connect',{method:'POST',origin:'https://foreign.example',value:credentials})).status,403);
  assert.equal((await request(api,'/status',{host:'foreign.example'})).status,403);
  for (const host of ['127.0.0.1','http://merian.webuntis.com','https://merian.webuntis.com@foreign.example','https://merian.webuntis.com:444']) assert.equal((await request(api,'/connect',{method:'POST',value:{...credentials,host}})).status,400);
  assert.equal((await request(api,'/connect',{method:'POST',value:{...credentials,password:'x'.repeat(9000)}})).status,413);
  assert.equal((await request(api,'/timetable?child=oskar&date=2026-02-30')).status,400);
  assert.equal(calls.length,0);
});
test('expired sessions are invalidated without exposing upstream details',async()=>{
  const {api,expire}=fixture(); await request(api,'/connect',{method:'POST',value:credentials}); expire();
  const res=await request(api,'/timetable?child=oskar&date=2026-12-09'); assert.equal(res.status,401); assert.ok(!res.raw.includes('private upstream detail'));
  assert.equal((await request(api,'/status')).value.accounts.oskar.connected,false);
});
test('normalization covers double periods, cancellations, breaks and missing metadata',()=>{
  const raw=[{date:20261207,startTime:800,endTime:935,su:[{name:'Deutsch'}],code:'cancelled'},{date:20261207,startTime:955,endTime:1040,su:[{name:'Sport'}]}];
  const grid=[{timeUnits:[{name:'1',startTime:800,endTime:845},{name:'2',startTime:850,endTime:935},{name:'3',startTime:955,endTime:1040}]}];
  const plan=normalizeTimetable(raw,{timegrid:grid},days,'merian');
  assert.equal(plan.lessons[0][0].subject,'Deutsch'); assert.equal(plan.lessons[1][0].subject,'Deutsch'); assert.equal(plan.lessons[1][0].cancelled,true);
  assert.equal(plan.lessons[2][0].subject,'Sport'); assert.equal(plan.lessons[2][1].subject,''); assert.equal(plan.periods[2].break,true);
  assert.equal(normalizeTimetable([],{},days,'merian').empty,true);
});
test('unavailable time grid does not hide lessons and is only requested once',async()=>{
  const methods=[];
  const api=createWebUntisApi({fetchImpl:async(url,options)=>{
    const {method}=JSON.parse(options.body);methods.push(method);
    const value=method==='authenticate'?{result:{sessionId:'test',personId:1,personType:5}}:method==='getTimetable'?{result:[{date:20261209,startTime:800,endTime:845,su:[{name:'Deutsch'}]}]}:{error:{code:-1}};
    return {ok:true,text:async()=>JSON.stringify(value)};
  }});
  await request(api,'/connect',{method:'POST',value:credentials});
  const res=await request(api,'/timetable?child=oskar&date=2026-12-09'); assert.equal(res.status,200); assert.equal(res.value.plan.lessons[0][2].subject,'Deutsch');
  await request(api,'/timetable?child=oskar&date=2026-12-09&refresh=1');
  assert.equal(methods.filter(x=>x==='getTimegrid').length,1);
  assert.ok(methods.every(m=>['authenticate','getTimetable','getTimegrid'].includes(m)));
});
test('a class/teacher/school identity never silently becomes the child timetable',async()=>{
  for(const auth of [{klasseId:3},{personId:3,personType:1},{personId:4,personType:2},{personId:22},{personId:-1,personType:5}]){
    const methods=[];
    const api=createWebUntisApi({fetchImpl:async(url,options)=>{const {method}=JSON.parse(options.body);methods.push(method);return {ok:true,text:async()=>JSON.stringify({result:method==='authenticate'?{sessionId:'test',...auth}:null})};}});
    const res=await request(api,'/connect',{method:'POST',value:credentials});
    assert.equal(res.status,422);assert.ok(res.value.error.includes('persönlichen Schülerplan'));
    assert.equal((await request(api,'/status')).value.accounts.oskar.connected,false);
    assert.deepEqual(methods,['authenticate','logout']);
  }
});
test('parallel groups keep their own subjects, rooms and teachers; irregular is not a substitution',()=>{
  const raw=[
    {id:1,date:20261209,startTime:800,endTime:845,su:[{longname:'Biologie'}],te:[{name:'Lehrkraft A'}],ro:[{name:'R1'}],sg:'Bio A',code:'irregular'},
    {id:2,date:20261209,startTime:800,endTime:845,su:[{longname:'Chemie'}],te:[{name:'Lehrkraft B'}],ro:[{name:'R2'}],sg:'Chemie B',code:'irregular'}
  ];
  const plan=normalizeTimetable([...raw,raw[0]],{},days,'merian'),cell=plan.lessons[0][2];
  assert.equal(cell.parallel,true);assert.equal(cell.subject,'2 parallele Kurse');assert.equal(cell.teacher,'');assert.equal(cell.room,'');assert.equal(cell.changed,false);
  assert.deepEqual(cell.alternatives.map(l=>[l.subject,l.teacher,l.room,l.group,l.changed]),[['Biologie','Lehrkraft A','R1','Bio A',false],['Chemie','Lehrkraft B','R2','Chemie B',false]]);
  assert.equal(plan.hasParallelLessons,true);
  const single=normalizeTimetable([raw[0]],{},days,'merian').lessons[0][2];assert.equal(single.changed,false);assert.equal(single.irregular,true);
  assert.equal(normalizeTimetable([{...raw[0],substText:'Raumänderung'}],{},days,'merian').lessons[0][2].changed,true);
});
test('unused school grid rows and records outside the requested week are omitted; empty weeks stay empty',()=>{
  const metadata={timegrid:[{timeUnits:Array.from({length:10},(_,i)=>({name:String(i+1),startTime:(7+i)*100,endTime:(7+i)*100+45}))}]};
  const raw=[{date:20261209,startTime:900,endTime:945,su:[{name:'Deutsch'}]},{date:20261209,startTime:1100,endTime:1145,su:[{name:'Sport'}]},{date:20261214,startTime:700,endTime:745,su:[{name:'Andere Woche'}]}];
  const plan=normalizeTimetable(raw,metadata,days,'merian');
  assert.deepEqual(plan.periods.filter(p=>!p.break).map(p=>p.label),['3','4','5']);assert.equal(plan.lessons[1][2].subject,'');
  assert.equal(normalizeTimetable([],metadata,days,'merian').empty,true);
  assert.equal(normalizeTimetable([raw[2]],metadata,days,'merian').empty,true);
});
test('simultaneous clients share a single personal weekly request',async()=>{
  const {api,calls}=fixture();await request(api,'/connect',{method:'POST',value:credentials});
  const result=await Promise.all([request(api,'/timetable?child=oskar&date=2026-12-09'),request(api,'/timetable?child=oskar&date=2026-12-09')]);
  assert.ok(result.every(r=>r.status===200));assert.equal(calls.filter(c=>c.call.method==='getTimetable').length,1);
  const status=await request(api,'/status');assert.equal(status.value.apiVersion,2);assert.equal(status.value.accounts.oskar.scope,'student');
});
test('Berlin task deadlines preserve winter/summer time and reject the DST gap',()=>{
  assert.equal(inputToISO('2026-12-09T12:30'),'2026-12-09T11:30:00.000Z');
  assert.equal(inputToISO('2026-07-09T12:30'),'2026-07-09T10:30:00.000Z');
  assert.equal(inputToISO('2026-03-29T02:30'),'');
  assert.equal(localInput(inputToISO('2026-10-25T02:30')),'2026-10-25T02:30');
});
