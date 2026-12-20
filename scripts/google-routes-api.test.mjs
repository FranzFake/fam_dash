import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createGoogleRoutesApi } from './google-routes-api.mjs';
import { findGoogleRoutes } from '../mockups/klar-varianten/assets/data/google-routes.js';
import { googleRouteGeometry } from './google-route-geometry.mjs';
import { normalizeGoogleTraffic, routeTraffic } from '../mockups/klar-varianten/assets/data/google-route-traffic.js';
const secret = 'server-only-test-key';
const body = {origin:'Start Berlin',destination:'Ziel Berlin',mode:'driving'};
function encode(points) {
  let last = [0,0], encoded = '';
  for (const point of points) {
    const current = point.map(n=>Math.round(n*1e5));
    current.forEach((n,i)=>{
      let value = (n-last[i]) << 1;
      if (value < 0) value = ~value;
      while (value >= 32) { encoded += String.fromCharCode((32|(value&31))+63);value >>>= 5; }
      encoded += String.fromCharCode(value+63);
    });
    last = current;
  }
  return encoded;
}
const points = [[52.5,13.4],[52.52,13.42],[52.54,13.41]];
const route = (description = 'via Teststraße') => ({description,duration:'1800s',distanceMeters:12500,polyline:{encodedPolyline:encode(points)},routeLabels:['DEFAULT_ROUTE'],legs:[{steps:[{travelMode:'DRIVE',staticDuration:'600s',distanceMeters:3000,navigationInstruction:{instructions:'Nach rechts'}}]}]});
async function request(api,path,input,headers = {}) {
  const req = Readable.from(input === undefined ? [] : [Buffer.from(typeof input === 'string' ? input : JSON.stringify(input))]);
  req.method = input === undefined ? 'GET' : 'POST';
  req.headers = {host:'127.0.0.1:3145',origin:'http://127.0.0.1:3145','content-type':'application/json',...headers};
  const res = {writeHead(status,headers){this.status=status;this.headers=headers;},end(raw){this.raw=raw;if(this.headers['Content-Type'].includes('json'))this.value=JSON.parse(raw);}};
  assert.equal(await api(req,res,new URL('/local/familie/api/google'+path,'http://127.0.0.1:3145')),true);return res;
}
test('Google alternatives share a fitted viewport, map requests contain no routes or browser credentials, identical requests are cached',async()=>{
  const calls=[];
  const api=createGoogleRoutesApi({apiKey:secret,fetchImpl:async(url,options)=>{
    calls.push({url,options});
    return url.includes('staticmap') ? new Response(new Uint8Array([1,2,3]),{headers:{'content-type':'image/png'}}) : Response.json({routes:[route(),{...route('Alternative'),polyline:{encodedPolyline:encode([points[0],[52.52,13.46],points.at(-1)])}}]});
  }});
  const first=await request(api,'/routes',body);assert.equal(first.status,200);assert.equal(first.value.routes.length,2);
  assert.equal(first.value.routes[0].durationSeconds,1800);assert.equal(first.value.routes[0].steps[0].instruction,undefined);
  assert.deepEqual(first.value.routes[0].path,points);
  assert.equal(calls[0].options.headers['X-Goog-Api-Key'],secret);
  let input=JSON.parse(calls[0].options.body);assert.equal(input.computeAlternativeRoutes,true);assert.equal(input.travelMode,'DRIVE');assert.equal(input.routingPreference,'TRAFFIC_AWARE');
  assert.deepEqual(input.extraComputations,['TRAFFIC_ON_POLYLINE']);assert.equal(input.polylineQuality,'HIGH_QUALITY');
  assert.ok(calls[0].options.headers['X-Goog-FieldMask'].includes('routes.travelAdvisory.speedReadingIntervals'));
  assert.ok(!JSON.stringify(first.value).includes(secret));assert.ok(!JSON.stringify(first.value).includes('encodedPolyline'));
  assert.equal(first.value.map.paths.length,2);assert.notDeepEqual(first.value.map.paths[0],first.value.map.paths[1]);
  assert.ok(!calls[0].options.headers['X-Goog-FieldMask'].includes('legs.steps'));
  const cached=await request(api,'/routes',body);assert.equal(calls.length,1);assert.deepEqual(cached.value,first.value);
  const map=await request(api,`/map?id=${first.value.id}`);assert.equal(map.status,200);
  const query=new URL(calls[1].url).searchParams;
  assert.equal(query.get('path'),null);assert.equal(query.get('size'),'640x360');assert.equal(query.get('scale'),'2');
  assert.equal(query.get('center'),first.value.map.center.join(','));assert.equal(Number(query.get('zoom')),first.value.map.zoom);
  assert.equal(new URL(calls[1].url).searchParams.get('key'),secret);
  await request(api,'/routes',{...body,mode:'transit'});input=JSON.parse(calls[2].options.body);
  assert.equal(input.travelMode,'TRANSIT');assert.equal(input.routingPreference,undefined);
  assert.equal(input.extraComputations,undefined);assert.ok(!calls[2].options.headers['X-Goog-FieldMask'].includes('speedReadingIntervals'));
  assert.ok(calls[2].options.headers['X-Goog-FieldMask'].includes('legs.steps.transitDetails'));
  assert.ok(calls[2].options.headers['X-Goog-FieldMask'].includes('legs.steps.polyline.encodedPolyline'));
  assert.ok(!calls[2].options.headers['X-Goog-FieldMask'].includes('navigationInstruction'));
});

test('Driving traffic intervals retain exact decoded point boundaries, speed categories and separate alternatives',async()=>{
  const raw=[{endPolylinePointIndex:1,speed:'SLOW'},{startPolylinePointIndex:1,endPolylinePointIndex:2,speed:'TRAFFIC_JAM'}];
  const api=createGoogleRoutesApi({apiKey:secret,fetchImpl:async()=>Response.json({routes:[{...route(),travelAdvisory:{speedReadingIntervals:raw,unrelated:secret}},route('Alternative without traffic')]})});
  const result=await request(api,'/routes',body);
  assert.equal(result.status,200);assert.doesNotMatch(result.raw,new RegExp(secret));
  const first=result.value.routes[0],traffic=routeTraffic(first);
  assert.deepEqual(first.trafficIntervals,[{start:0,end:1,speed:'SLOW'},{start:1,end:2,speed:'TRAFFIC_JAM'}]);
  assert.equal(traffic.complete,true);assert.deepEqual(traffic.segments.map(s=>s.path),[points.slice(0,2),points.slice(1,3)]);
  assert.deepEqual(traffic.segments.map(s=>s.color),['#f29900','#d93025']);
  assert.deepEqual(result.value.routes[1].trafficIntervals,[]);assert.equal(routeTraffic(result.value.routes[1]).complete,false);
});

test('Invalid or missing traffic never becomes free flow, overlapping ranges are rejected and gaps remain uncovered',()=>{
  const path=[[52,13],[52.01,13],[52.02,13],[52.03,13],[52.04,13]];
  const intervals=normalizeGoogleTraffic(path,[
    {endPolylinePointIndex:1,speed:'NORMAL'},
    {startPolylinePointIndex:2,endPolylinePointIndex:4,speed:'TRAFFIC_JAM'},
    {startPolylinePointIndex:3,endPolylinePointIndex:4,speed:'SLOW'},
    {startPolylinePointIndex:1,endPolylinePointIndex:1,speed:'NORMAL'},
    {startPolylinePointIndex:-1,endPolylinePointIndex:2,speed:'NORMAL'},
    {startPolylinePointIndex:1,endPolylinePointIndex:5,speed:'NORMAL'},
    {startPolylinePointIndex:'1',endPolylinePointIndex:2,speed:'NORMAL'},
    {startPolylinePointIndex:null,endPolylinePointIndex:2,speed:'NORMAL'},
    {startPolylinePointIndex:1,endPolylinePointIndex:2,speed:'__proto__'},
    null
  ]);
  const traffic=routeTraffic({path,trafficIntervals:intervals});
  assert.equal(traffic.complete,false);assert.deepEqual(traffic.segments.map(s=>[s.start,s.end]),[[0,1],[2,4]]);
  assert.equal(traffic.segments[0].color,'#1967d2');
  for(const raw of [undefined,null,{},[],[{endPolylinePointIndex:4,speed:'UNKNOWN'}]])assert.deepEqual(normalizeGoogleTraffic(path,raw),[]);
  assert.deepEqual(routeTraffic({path,trafficIntervals:[]}),{segments:[],complete:false});
});
test('Prepared Routes API retains transit stops, operators and walking durations without turn-by-turn instructions',async()=>{
  const transit={stopDetails:{departureTime:'2027-01-06T14:00:00Z',arrivalTime:'2027-01-06T14:20:00Z',departureStop:{name:'Start'},arrivalStop:{name:'Ziel'}},headsign:'Hauptbahnhof',stopCount:5,transitLine:{nameShort:'M10',vehicle:{type:'TRAM'},color:'#d71920',agencies:[{name:'BVG'}]}};
  const api=createGoogleRoutesApi({apiKey:secret,fetchImpl:async()=>Response.json({routes:[{...route('<img onerror=x>'),legs:[{steps:[{travelMode:'WALK',staticDuration:'30s',navigationInstruction:{instructions:'Erste Straßenanweisung'}},{travelMode:'WALK',staticDuration:'40s',navigationInstruction:{instructions:'Zweite Straßenanweisung'}},{travelMode:'TRANSIT',staticDuration:'1200s',transitDetails:transit,polyline:{encodedPolyline:encode(points)}},{travelMode:'WALK',staticDuration:'180s'}]}]}]})});
  const res=await request(api,'/routes',{...body,mode:'transit'});
  assert.equal(res.value.routes[0].steps[2].transit.line.vehicle,'TRAM');
  assert.deepEqual(res.value.routes[0].steps[2].path,points);
  assert.equal(res.value.routes[0].steps[2].transit.departure,transit.stopDetails.departureTime);
  assert.deepEqual(res.value.routes[0].steps[2].transit.agencies,['BVG']);
  assert.deepEqual(res.value.routes[0].steps.filter(s=>s.mode === 'WALK').map(s=>s.durationSeconds),[30,40,180]);
  assert.doesNotMatch(JSON.stringify(res.value),/Straßenanweisung|navigationInstruction/);
});

test('Map projection fits every alternative to the same Google Mercator viewport without cropping attribution',()=>{
  const map=googleRouteGeometry([encode(points),encode([points[0],[52.52,13.46],points.at(-1)])]);
  for(const path of map.paths) for(const [x,y] of path) {
    assert.ok(x>=48 && x<=map.width-48);assert.ok(y>=48 && y<=map.height-48);
  }
  const world=([lat,lng])=>[(lng+180)/360*256,(.5-Math.log(Math.tan(Math.PI/4+lat*Math.PI/360))/(2*Math.PI))*256];
  const center=world(map.center), start=world(points[0]);
  assert.ok(Math.abs(map.paths[0][0][0]-((start[0]-center[0])*2**map.zoom+map.width/2))<.01);
  assert.ok(Math.abs(map.paths[0][0][1]-((start[1]-center[1])*2**map.zoom+map.height/2))<.01);
  assert.deepEqual(map.paths[0][0],map.paths[1][0]);
  assert.deepEqual(map.paths[0].at(-1),map.paths[1].at(-1));
  const wrapped=googleRouteGeometry([encode([[0,179.99],[0,-179.99]])]);assert.ok(wrapped.zoom>10);
  assert.equal(googleRouteGeometry(['','invalid','?']),null);
  assert.equal(googleRouteGeometry([encode([[52,13],[52,13]])]).zoom,18);
});
test('Missing configuration, foreign origins, invalid input and upstream errors never leak credentials',async()=>{
  let calls=0;
  const none=createGoogleRoutesApi({apiKey:'',fetchImpl:async()=>{calls++;}});
  const unconfigured=await request(none,'/routes',body);assert.equal(unconfigured.status,503);assert.equal(unconfigured.value.configurationRequired,true);
  assert.equal((await request(none,'/routes',body,{origin:'https://foreign.example'})).status,403);
  assert.equal((await request(none,'/routes',body,{host:'evil.example'})).status,403);
  assert.equal((await request(none,'/routes','null')).status,400);
  assert.equal((await request(none,'/routes',{...body,origin:'x'.repeat(501)})).status,400);
  assert.equal((await request(none,'/routes','x'.repeat(4097))).status,413);assert.equal(calls,0);
  const failed=createGoogleRoutesApi({apiKey:secret,fetchImpl:async()=>new Response(secret,{status:403})});
  const res=await request(failed,'/routes',body);assert.equal(res.status,502);assert.ok(!res.raw.includes(secret));
  assert.equal((await request(failed,'/map?id=invalid&route=0')).status,404);
});
test('Expired maps are rejected and missing Static Maps permission does not hide route details',async()=>{
  let clock=0;
  const api=createGoogleRoutesApi({apiKey:secret,now:()=>clock,fetchImpl:async url=>url.includes('staticmap') ? new Response(secret,{status:403}) : Response.json({routes:[route()]})});
  const result=await request(api,'/routes',body);
  const map=await request(api,`/map?id=${result.value.id}&route=0`);assert.equal(map.status,502);assert.ok(!map.raw.includes(secret));
  clock=11*60000;assert.equal((await request(api,`/map?id=${result.value.id}&route=0`)).status,404);
});
test('The browser adapter sends only route fields and treats an older bridge as not configured',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async(url,options)=>{
    assert.equal(url,'/local/familie/api/google/routes');assert.deepEqual(JSON.parse(options.body),body);return new Response('Not found',{status:404});
  };
  try { await assert.rejects(findGoogleRoutes({...body,password:'not-sent'},'driving'),e=>e.configurationRequired && /Verbindungsdienst/.test(e.message)); }
  finally { globalThis.fetch=original; }
});

test('Scheduled transit uses arrivalTime and separates cached plans by requested arrival',async()=>{
  const calls=[],clock=Date.parse('2027-01-06T10:00:00Z');
  const api=createGoogleRoutesApi({apiKey:secret,now:()=>clock,fetchImpl:async(url,options)=>{calls.push(JSON.parse(options.body));return Response.json({routes:[route()]});}});
  const input={...body,mode:'transit',arrivalTime:'2027-01-06T14:50:00.000Z'};
  const first=await request(api,'/routes',input);
  assert.equal(first.status,200);assert.equal(calls[0].arrivalTime,input.arrivalTime);assert.equal(calls[0].departureTime,undefined);
  assert.equal(first.value.requestedArrival,input.arrivalTime);
  await request(api,'/routes',input);assert.equal(calls.length,1);
  await request(api,'/routes',{...input,arrivalTime:'2027-01-06T15:50:00.000Z'});assert.equal(calls.length,2);
});

test('Scheduled driving uses bounded departure forecasts, never sends DRIVE arrivalTime, and reports times honestly',async()=>{
  const calls=[],clock=Date.parse('2027-01-06T10:00:00Z'),target='2027-01-06T15:00:00.000Z';
  const api=createGoogleRoutesApi({apiKey:secret,now:()=>clock,fetchImpl:async(url,options)=>{
    calls.push(JSON.parse(options.body));return Response.json({routes:[{...route(),duration:calls.length===1?'1200s':'1800s'}]});
  }});
  const res=await request(api,'/routes',{...body,arrivalTime:target});
  assert.equal(res.status,200);assert.equal(calls.length,3);
  assert.equal(calls[1].departureTime,'2027-01-06T14:40:00.000Z');assert.equal(calls[2].departureTime,'2027-01-06T14:30:00.000Z');
  assert.ok(calls.every(call=>call.travelMode==='DRIVE'&&call.arrivalTime===undefined&&call.routingPreference==='TRAFFIC_AWARE'));
  assert.equal(res.value.requestedArrival,target);assert.equal(res.value.departureTime,calls[2].departureTime);
  assert.equal(Date.parse(res.value.departureTime)+res.value.routes[0].durationSeconds*1000,Date.parse(target));
  assert.doesNotMatch(res.raw,new RegExp(secret));
  calls.length=0;
  const soon=await request(api,'/routes',{...body,arrivalTime:'2027-01-06T10:02:00.000Z'});
  assert.equal(calls.length,1);assert.equal(Date.parse(soon.value.departureTime),clock);
  assert.ok(Date.parse(soon.value.departureTime)+soon.value.routes[0].durationSeconds*1000>Date.parse(soon.value.requestedArrival));
});

test('Invalid or past arrival requests fail before upstream access',async()=>{
  let calls=0;
  const api=createGoogleRoutesApi({apiKey:secret,now:()=>Date.parse('2027-01-06T10:00:00Z'),fetchImpl:async()=>{calls++;return Response.json({routes:[route()]});}});
  for (const arrivalTime of [null,42,'nonsense','2027-02-30T10:00:00.000Z','2027-01-06T09:00:00.000Z','2027-01-06T10:00:00.000Z']) {
    assert.equal((await request(api,'/routes',{...body,arrivalTime})).status,400);
  }
  assert.equal(calls,0);
});

test('Browser Google adapter applies the same Berlin deadline and calendar overrides to both modes',async()=>{
  const original=globalThis.fetch,calls=[];
  globalThis.fetch=async(url,options)=>{calls.push(JSON.parse(options.body));return Response.json({id:'a'.repeat(36),routes:[{}]});};
  const event={...body,date:'2099-07-06',time:'16:00',calendar:'family'},preferences={arrivalLead:{default:15,oskar:20,karl:null},boardingBuffer:4};
  try {
    for(const mode of ['driving','transit']) {
      const result=await findGoogleRoutes(event,mode,undefined,preferences);
      assert.equal(calls.at(-1).arrivalTime,'2099-07-06T13:45:00.000Z');assert.equal(result.lead,15);assert.equal(result.buffer,4);
    }
    await findGoogleRoutes({...event,calendar:'oskar'},'transit',undefined,preferences);assert.equal(calls.at(-1).arrivalTime,'2099-07-06T13:40:00.000Z');
    await findGoogleRoutes({...event,time:''},'driving',undefined,preferences);assert.equal(calls.at(-1).arrivalTime,undefined);
    const count=calls.length;
    await assert.rejects(findGoogleRoutes({...event,date:'2000-01-01'},'driving',undefined,preferences),/Vergangenheit/);assert.equal(calls.length,count);
  } finally {globalThis.fetch=original;}
});
