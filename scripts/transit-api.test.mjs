import test from 'node:test';
import assert from 'node:assert/strict';
import { berlinInstant, assessJourney, findLocations, findJourneys, findJourneyPage } from '../mockups/klar-varianten/assets/data/transit-api.js';

test('Berlin calendar time handles winter, summer, midnight, invalid dates and both DST transitions', () => {
  assert.equal(new Date(berlinInstant('2027-01-06','16:00')).toISOString(),'2027-01-06T15:00:00.000Z');
  assert.equal(new Date(berlinInstant('2027-07-06','16:00')).toISOString(),'2027-07-06T14:00:00.000Z');
  assert.equal(new Date(berlinInstant('2027-01-06','00:05')-10*60000).toISOString(),'2027-01-05T22:55:00.000Z');
  for (const [date,time] of [['2027-02-30','16:00'],['2027-03-28','02:30'],['2027-10-31','02:30'],['2027-01-06','24:00']]) assert.throws(()=>berlinInstant(date,time));
});
const ts = time => `2027-01-06T${time}:00+01:00`;
const journey = () => ({ legs:[{ plannedDeparture:ts('15:00'), departure:ts('15:08'), plannedArrival:ts('15:20'), arrival:ts('15:28'), line:{name:'S5'} }] });
test('A delay never moves leaving home later; cancellation, missing times, missed transfers and missed deadlines block recommendations', () => {
  const now=Date.parse(ts('14:00')),deadline=Date.parse(ts('15:40'));
  assert.equal(assessJourney(journey(),deadline,3,now).leave,Date.parse(ts('14:57')));
  const cancelled=journey();cancelled.legs[0].cancelled=true;assert.equal(assessJourney(cancelled,deadline,3,now).usable,false);
  const cancelledRoute={...journey(),cancelled:true};assert.equal(assessJourney(cancelledRoute,deadline,3,now).reason,'Fahrt fällt aus');
  assert.equal(assessJourney(journey(),Date.parse(ts('15:25')),3,now).usable,false);
  assert.equal(assessJourney(journey(),deadline,3,Date.parse(ts('15:01'))).usable,false);
  const broken=journey();delete broken.legs[0].plannedArrival;delete broken.legs[0].arrival;assert.equal(assessJourney(broken,deadline,3,now).usable,false);
  const missed=journey();missed.legs.push({departure:ts('15:25'),arrival:ts('15:35'),line:{name:'U5'}});assert.match(assessJourney(missed,deadline,3,now).reason,/Anschluss/);
});

test('Both BVG views receive only routes without cancelled legs, including connecting trains and planned-only cancellations', async () => {
  const original=globalThis.fetch;
  const good=journey();good.legs[0].cancelled=false;
  good.legs[0].remarks=[{text:'Ausfälle auf anderen Linien möglich.'}];
  const plannedOnly=journey();plannedOnly.legs[0].cancelled=true;plannedOnly.legs[0].departure=null;plannedOnly.legs[0].arrival=null;
  const cancelledTransfer=journey();cancelledTransfer.legs.push({cancelled:true,plannedDeparture:ts('15:30'),plannedArrival:ts('15:35'),line:{name:'U5'}});
  const cancelledRoute={...journey(),cancelled:true};
  const stop={type:'stop',id:'900100003'};
  let values=[null,{legs:[]},plannedOnly,cancelledTransfer,cancelledRoute,good];
  globalThis.fetch=async()=>new Response(JSON.stringify({journeys:values}));
  try {
    assert.deepEqual(await findJourneys(stop,stop,Date.parse(ts('15:40')),3),[good]);
    assert.equal(assessJourney(cancelledTransfer,Date.parse(ts('15:40')),3,Date.parse(ts('14:00'))).reason,'Fahrt fällt aus');
    values=[plannedOnly,cancelledTransfer,cancelledRoute];
    await assert.rejects(findJourneys(stop,stop,Date.parse(ts('15:40')),3),/Alle gefundenen Verbindungen.*ausgefallene Fahrt/);
    values=[];
    assert.deepEqual(await findJourneys(stop,stop,Date.parse(ts('15:40')),3),[]);
  } finally { globalThis.fetch=original; }
});
test('The keyless adapter bounds requests, omits credentials and uses confirmed coordinates and an arrival timestamp', async () => {
  const original=globalThis.fetch,calls=[];
  globalThis.fetch=async(url,options)=>{calls.push({url:new URL(url),options});return new Response(JSON.stringify(url.includes('/locations?')?[{type:'location',address:'Testadresse',latitude:52.5,longitude:13.4}]:{journeys:[journey()]}),{headers:{'Content-Type':'application/json'}});};
  try {
    const locations=await findLocations('Testadresse');assert.equal(locations.length,1);
    await findJourneys(locations[0],{type:'stop',id:'900100003',name:'Test'},berlinInstant('2027-01-06','15:40'),3);
    assert.equal(calls[0].url.searchParams.get('results'),'5');
    assert.equal(calls[1].url.searchParams.get('from.latitude'),'52.5');assert.equal(calls[1].url.searchParams.get('to'),'900100003');
    assert.equal(calls[1].url.searchParams.get('arrival'),'2027-01-06T14:40:00.000Z');
    for(const call of calls){assert.equal(call.options.credentials,'omit');assert.equal(call.options.referrerPolicy,'no-referrer');}
  } finally { globalThis.fetch=original; }
});

test('BVG pagination passes opaque cursors without arrival/departure and keeps cancellation filtering',async()=>{
  const original=globalThis.fetch,calls=[],stop={type:'stop',id:'test-stop'};
  globalThis.fetch=async(url,options)=>{
    calls.push({url:new URL(url),options});
    const cancelled=journey();cancelled.legs[0].cancelled=true;
    return Response.json({journeys:[cancelled,journey()],earlierRef:'before + & / =',laterRef:'after + & / ='});
  };
  try {
    for (const direction of ['earlier','later']) {
      const token='cursor + & / =',page=await findJourneyPage(stop,stop,berlinInstant('2027-01-06','16:00'),3,undefined,5,{[direction+'Than']:token});
      const params=calls.at(-1).url.searchParams;
      assert.equal(params.get(direction+'Than'),token);assert.equal(params.has('arrival'),false);assert.equal(params.has('departure'),false);
      assert.equal(page.journeys.length,1);assert.equal(page.earlierRef,'before + & / =');assert.equal(page.laterRef,'after + & / =');
    }
    await assert.rejects(findJourneyPage(stop,stop,0,3,undefined,5,{earlierThan:'a',laterThan:'b'}),/Suchrichtung/);
    assert.equal(calls.length,2);
  } finally {globalThis.fetch=original;}
});
