import test from 'node:test';
import assert from 'node:assert/strict';
import {createRewardView} from '../mockups/klar-varianten/assets/data/rewards-model.js';
import {today,shift} from '../mockups/klar-varianten/assets/dates.js';
const base=()=>({activities:[{id:'dishes'},{id:'laundry'}],entries:[]});

test('household counters are a live read-only view of confirmed data, with repeated daily contributions',()=>{
  let data=base();const date=today(),view=createRewardView(() => structuredClone(data));
  assert.equal(view.summary('dishes',date.slice(0,7)).total,0);
  data.entries=[{activity:'dishes',date,person:'karl',count:2},{activity:'dishes',date,person:'oskar',count:3},{activity:'laundry',date,person:'oskar',count:4},{activity:'dishes',date:shift(date,-1),person:'marco',count:1}];
  assert.deepEqual(view.dayCounts('dishes',date),{claudia:0,marco:0,oskar:3,karl:2});
  assert.equal(view.dayCounts('laundry',date).oskar,4);assert.equal(view.dayCounts('dishes',shift(date,-1)).marco,1);
  assert.equal(view.changeEntry,undefined);assert.equal(view.saveDay,undefined);
  view.data.entries.push({activity:'dishes',date,person:'karl',count:99});
  assert.equal(view.dayCounts('dishes',date).karl,2,'The view does not expose a writable central snapshot');
  data=base();assert.equal(view.summary('dishes',date.slice(0,7)).total,0,'A central deletion immediately replaces the view');
});

test('Year counters span all months of the chosen year, retain per-person counts, and separate activities and years',()=>{
  const year=Number(today().slice(0,4))-1,data=base();
  data.entries=[{activity:'dishes',date:year+'-01-02',person:'oskar',count:3},{activity:'dishes',date:year+'-12-31',person:'claudia',count:2},{activity:'dishes',date:(year-1)+'-12-31',person:'karl',count:7},{activity:'laundry',date:year+'-01-02',person:'marco',count:8}];
  const store=createRewardView(() => structuredClone(data));
  assert.equal(store.summary('dishes',year+'-01').total,3);
  assert.equal(store.summary('dishes',year+'-12').total,2);
  assert.equal(store.yearSummary('dishes',year).total,5);
  assert.deepEqual(store.yearSummary('dishes',year).counts.map(p=>p.count),[2,0,3,0]);
  assert.equal(store.yearSummary('dishes',year-1).total,7);
  assert.equal(store.yearSummary('laundry',year).total,8);
  assert.equal(store.yearSummary('dishes',year-2).total,0);
  assert.equal(store.wins('dishes').find(m=>m.month===year+'-01').leaders[0].id,'oskar');
});
