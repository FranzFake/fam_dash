import test from 'node:test';
import assert from 'node:assert/strict';

const values=new Map();
globalThis.localStorage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
globalThis.window=new EventTarget();
const {createRewardStore,familyPeople}=await import('../mockups/klar-varianten/assets/data/rewards-model.js');
const {today,shift}=await import('../mockups/klar-varianten/assets/dates.js');
const base=()=>({version:1,example:false,activities:[{id:'dishes',name:'Geschirrspüler'},{id:'laundry',name:'Wäsche'}],entries:[]});
let sequence=0;
const source=seed=>createRewardStore('test-rewards-'+sequence++,familyPeople,()=>structuredClone(seed??base()));

test('Repeated person taps accumulate, removing one preserves all other people, dates and activities, and reload retains counts',()=>{
  const data=base(),date=today();
  data.entries=[{activity:'dishes',date,person:'karl',count:2},{activity:'laundry',date,person:'oskar',count:4},{activity:'dishes',date:shift(date,-1),person:'marco',count:1}];
  const store=source(data);
  for(let i=0;i<3;i++)assert.equal(store.changeEntry('dishes',date,'oskar',1),true);
  store.changeEntry('dishes',date,'claudia',1);
  assert.deepEqual(store.dayCounts('dishes',date),{claudia:1,marco:0,oskar:3,karl:2});
  store.changeEntry('dishes',date,'oskar',-1);
  assert.deepEqual(store.dayCounts('dishes',date),{claudia:1,marco:0,oskar:2,karl:2});
  assert.equal(store.dayCounts('laundry',date).oskar,4);
  assert.equal(store.dayCounts('dishes',shift(date,-1)).marco,1);
  const persisted=JSON.parse([...values.values()].at(-1));
  assert.deepEqual(persisted.entries,store.data.entries);
  const reloaded=source(persisted);
  assert.deepEqual(reloaded.dayCounts('dishes',date),store.dayCounts('dishes',date));
  store.changeEntry('dishes',date,'claudia',-1);
  assert.equal(store.data.entries.some(e=>e.activity==='dishes'&&e.date===date&&e.person==='claudia'),false);
  assert.throws(()=>store.changeEntry('dishes',date,'claudia',-1));
});

test('Year counters span all months of the chosen year, retain per-person counts, and separate activities and years',()=>{
  const year=Number(today().slice(0,4))-1,data=base();
  data.entries=[{activity:'dishes',date:year+'-01-02',person:'oskar',count:3},{activity:'dishes',date:year+'-12-31',person:'claudia',count:2},{activity:'dishes',date:(year-1)+'-12-31',person:'karl',count:7},{activity:'laundry',date:year+'-01-02',person:'marco',count:8}];
  const store=source(data);
  assert.equal(store.summary('dishes',year+'-01').total,3);
  assert.equal(store.summary('dishes',year+'-12').total,2);
  assert.equal(store.yearSummary('dishes',year).total,5);
  assert.deepEqual(store.yearSummary('dishes',year).counts.map(p=>p.count),[2,0,3,0]);
  assert.equal(store.yearSummary('dishes',year-1).total,7);
  assert.equal(store.yearSummary('laundry',year).total,8);
  assert.equal(store.yearSummary('dishes',year-2).total,0);
  assert.equal(store.wins('dishes').find(m=>m.month===year+'-01').leaders[0].id,'oskar');
});

test('Invalid dates, future contributions and invalid person changes do not modify saved entries',()=>{
  const store=source(),before=structuredClone(store.data.entries);
  for(const [date,person,delta] of [['2000-02-30','oskar',1],[shift(today(),1),'oskar',1],[today(),'unknown',1],[today(),'oskar',2]])assert.throws(()=>store.changeEntry('dishes',date,person,delta));
  assert.deepEqual(store.data.entries,before);
});
