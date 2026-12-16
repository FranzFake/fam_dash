import test from 'node:test';
import assert from 'node:assert/strict';
import { googleRouteView, googleRouteSidebar, googleRouteDetails, googleRouteSidebarError } from '../mockups/klar-varianten/assets/google-route-view.js';
import { eventRouteDeadline, findEventRoute, googleMapsRoute } from '../mockups/klar-varianten/assets/data/event-route.js';
import { transitBadge, transitProduct } from '../mockups/klar-varianten/assets/transit-badges.js';
import { eventRouteDetails, eventRouteView } from '../mockups/klar-varianten/assets/event-route-view.js';
import { placeRouteLabels } from '../mockups/klar-varianten/assets/google-route-label-layout.js';

const prefs = {arrivalLead:{oskar:20,karl:5},boardingBuffer:3};
const event = {origin:'Start Berlin',destination:'Sporthalle Berlin',date:'2099-01-06',time:'16:00',calendar:'oskar'};
const ts = t => `2099-01-06T${t}:00+01:00`;
const trip = (line,extra={}) => ({legs:[{departure:ts('15:00'),arrival:ts('15:25'),origin:{name:'Start'},destination:{name:'Ziel'},line:{name:line},...extra}]});

test('Map labels avoid all parallel and crossing route lines, each other and map controls',()=>{
  const paths=[[[300,30],[300,570]],[[320,30],[320,570]],[[20,300],[780,300]]].map(path=>path.map(([x,y])=>({x,y})));
  const obstacle={left:0,right:260,top:0,bottom:600};
  const placements=placeRouteLabels({paths,sizes:paths.map(()=>({width:100,height:40})),width:800,height:600,obstacles:[obstacle]});
  assert.ok(placements.every(Boolean));
  for(const placement of placements){
    const box=placement.box;assert.ok(box.left>=260&&box.right<=788&&box.top>=12&&box.bottom<=588);
    for(const path of paths)for(let t=0;t<=1;t+=.001){const x=path[0].x+(path[1].x-path[0].x)*t,y=path[0].y+(path[1].y-path[0].y)*t;assert.ok(!(x>=box.left-10&&x<=box.right+10&&y>=box.top-10&&y<=box.bottom+10));}
  }
  placements.forEach((a,i)=>placements.slice(i+1).forEach(b=>assert.ok(a.box.right<=b.box.left||a.box.left>=b.box.right||a.box.bottom<=b.box.top||a.box.top>=b.box.bottom)));
});

test('Map labels use visible parts of panned routes even when every original vertex is offscreen',()=>{
  const placements=placeRouteLabels({paths:[[{x:-2000,y:160},{x:2000,y:160}]],sizes:[{width:100,height:40}],width:340,height:320});
  assert.ok(placements[0]);assert.ok(placements[0].anchor.x>=12&&placements[0].anchor.x<=328);
  assert.ok(placements[0].box.bottom<148||placements[0].box.top>172);
});

test('In crowded views map labels stay hidden when no clear placement exists',()=>{
  const options={paths:[[{x:60,y:5},{x:60,y:115}]],sizes:[{width:100,height:40}],width:120,height:120,obstacles:[{left:0,right:120,top:0,bottom:120}]};
  assert.deepEqual(placeRouteLabels(options),[null]);
  assert.deepEqual(placeRouteLabels({...options,paths:[[{x:-100,y:-100},{x:-50,y:-50}]],obstacles:[]}),[null]);
});
test('Event routes honor per-child lead, family deadline, all-day validation and past dates',()=>{
  assert.equal(new Date(eventRouteDeadline(event,prefs).deadline).toISOString(),'2099-01-06T14:40:00.000Z');
  assert.equal(eventRouteDeadline({...event,calendar:'family'},prefs).lead,0);
  assert.throws(()=>eventRouteDeadline({...event,time:''},prefs));
  assert.throws(()=>eventRouteDeadline({...event,date:'2000-01-06'},prefs),/Vergangenheit/);
});
test('One action selects first address matches and usable alternatives, skipping cancelled routes and connecting trains',async()=>{
  const original=globalThis.fetch,calls=[];
  globalThis.fetch=async(url,options)=>{
    const u=new URL(url);calls.push({u,options});
    return new Response(JSON.stringify(u.pathname==='/locations' ? [{type:'location',address:'Erster Treffer',latitude:52.5,longitude:13.4},{type:'location',address:'Zweiter Treffer',latitude:52.6,longitude:13.5}] : {journeys:[trip('X',{cancelled:true}),{...trip('Y'),cancelled:true},{legs:[...trip('Bus').legs,...trip('Z',{cancelled:true}).legs]},trip('S5'),trip('U5')]}));
  };
  try{
    const result=await findEventRoute(event,prefs,new AbortController().signal);
    assert.equal(calls.length,3);assert.equal(result.journey.legs[0].line.name,'S5');
    assert.deepEqual(result.journeys.map(j=>j.legs[0].line.name),['S5','U5']);
    assert.equal(calls[2].u.searchParams.get('results'),'5');
    assert.equal(result.origin.name,'Erster Treffer');assert.equal(result.destination.name,'Erster Treffer');
    assert.equal(calls[0].u.searchParams.get('stops'),'false');
    assert.equal(calls[2].u.searchParams.get('from.latitude'),'52.5');
    assert.equal(calls[2].u.searchParams.get('arrival'),'2099-01-06T14:40:00.000Z');
    for(const c of calls)assert.equal(c.options.credentials,'omit');
  }finally{globalThis.fetch=original;}
});

test('Transit symbols use the product for ambiguous lines and reject unsafe colors and markup',()=>{
  assert.equal(transitProduct({name:'M10',product:'tram'}),'tram');
  assert.equal(transitProduct({name:'M41',product:'bus'}),'bus');
  assert.equal(transitProduct({name:'S 5'}),'suburban');
  assert.equal(transitProduct({name:'U5'}),'subway');
  assert.equal(transitProduct({name:'62'}),'other');
  assert.match(transitBadge({name:'<img src=x>',product:'bus',color:'red;display:none'}),/&lt;img/);
  assert.doesNotMatch(transitBadge({name:'BUS',color:'red;display:none'}),/display:none/);
  assert.match(transitBadge({name:'U4'}),/--line-ink:#17212b/);
  assert.match(transitBadge(null),/ÖPNV/);
});

test('A selected alternative renders its own details and preserves a compact walking row',()=>{
  const result = {journeys:[trip('S5'),{legs:[{walking:true,departure:ts('15:00'),arrival:ts('15:05'),destination:{name:'<Ziel>'}},...trip('U5').legs.map(l=>({...l,departure:ts('15:05')}))]}],deadline:Date.parse(ts('15:40')),buffer:3,lead:20,updatedAt:Date.now(),origin:{name:'Start'},destination:{name:'Ziel'}};
  const view = eventRouteView(result);
  assert.equal((view.match(/data-action="event-route-select"/g) || []).length,2);
  const detail = eventRouteDetails(result,1);
  assert.match(detail,/transit-symbol-subway/);assert.doesNotMatch(detail,/transit-symbol-suburban/);
  assert.match(detail,/class="event-route-walk"/);assert.match(detail,/5 Min. zu Fuß/);
  assert.match(detail,/&lt;Ziel&gt;/);assert.match(detail,/Verbindung 2/);
});
test('No matching route is not silently presented as a recommendation',async()=>{
  const original=globalThis.fetch;
  globalThis.fetch=async url=>new Response(JSON.stringify(url.includes('/locations?') ? [{type:'location',latitude:52.5,longitude:13.4}] : {journeys:[trip('X',{cancelled:true})]}));
  try{await assert.rejects(findEventRoute(event,prefs,new AbortController().signal),/Alle gefundenen Verbindungen.*ausgefallene Fahrt/);}finally{globalThis.fetch=original;}
});
test('Google Maps embeds use driving by default and public transport on request without API keys',()=>{
  const driving=googleMapsRoute(event),transit=googleMapsRoute(event,'transit');
  assert.equal(new URL(driving.embed).searchParams.get('dirflg'),'d');
  assert.equal(new URL(transit.embed).searchParams.get('dirflg'),'r');
  assert.equal(new URL(transit.external).searchParams.get('travelmode'),'transit');
  for(const route of [driving,transit])for(const href of Object.values(route)){
    const url=new URL(href);assert.equal(url.hostname,'www.google.com');assert.equal(url.searchParams.has('key'),false);
    assert.equal(url.searchParams.get('saddr') || url.searchParams.get('origin'),event.origin);
  }
});

test('Google view provides a synchronized map container and loading sidebar without browser credentials',()=>{
  const fields={origin:'Start " & <Berlin>',destination:'Ziel & Berlin'};
  for(const mode of ['driving','transit']) {
    const html=googleRouteView(fields,mode);
    assert.match(html,/<div[^>]+id="event-google-map"/);
    assert.match(html,/role="region" aria-label="Google Maps/);
    assert.match(html,/target="_blank" rel="noopener noreferrer"/);
    assert.match(html,new RegExp(`data-id="${mode}" aria-pressed="true"`));
    assert.match(html,/origin=Start/);
    assert.match(html,/<aside[^>]+id="event-google-routes"/);
    assert.match(html,/aria-busy="true"/);
    assert.match(html,/Route links oder direkt in der Karte auswählen/);
    assert.doesNotMatch(html,/<img|<svg[^>]+event-route-map|event-route-choice|event-route-legs|api\/google\//);
    assert.doesNotMatch(html,/<Berlin>|key=/);
  }
});

test('Google driving alternatives retain distances and estimated times, without turn-by-turn instructions',()=>{
  const result={mode:'driving',updatedAt:Date.parse('2099-01-06T14:00:00Z'),routes:[{description:'über <Teststraße>',durationSeconds:1800,distanceMeters:12500,steps:[]},{description:'Alternative',durationSeconds:2100,distanceMeters:14100,steps:[]}]};
  const sidebar=googleRouteSidebar(result);
  assert.equal((sidebar.match(/data-action="google-route-select"/g)||[]).length,2);
  assert.match(sidebar,/12,5 km/);assert.match(sidebar,/&lt;Teststraße&gt;/);
  assert.match(sidebar,/30 Min\./);assert.match(sidebar,/15:00/);assert.match(sidebar,/15:30/);
  assert.match(sidebar,/Fahrt ab Abrufzeit/);
  const details=googleRouteDetails(result,1);
  assert.match(details,/15:35/);
  assert.doesNotMatch(details,/google-route-transit-steps|google-route-driving-summary|navigationInstruction|14,1 km|35 Min\./);
  const alternative=googleRouteSidebar(result,'driving',1);
  assert.match(alternative,/data-id="1" aria-pressed="true" aria-expanded="true"[^>]*>.*?<\/button><section id="event-google-route-detail"/);
  assert.equal((alternative.match(/id="event-google-route-detail"/g)||[]).length,1);
  assert.doesNotMatch(alternative,/google-route-sidebar-scroll/);
  assert.equal(googleRouteDetails(result,10),'');
  assert.match(googleRouteSidebarError('<Fehler>'),/&lt;Fehler&gt;/);
});

test('Google transit details show product badges, stops, times and compact consecutive walks, retaining safe markup',()=>{
  const result={mode:'transit',updatedAt:Date.now(),routes:[{durationSeconds:1800,distanceMeters:7000,steps:[{mode:'WALK',durationSeconds:60},{mode:'WALK',durationSeconds:120},{mode:'TRANSIT',durationSeconds:600,transit:{departure:'2099-01-06T14:05:00Z',arrival:'2099-01-06T14:15:00Z',origin:'<Start>',destination:'Umstieg',direction:'Westkreuz',stops:3,line:{name:'S5',vehicle:'HEAVY_RAIL'}}},{mode:'WALK',durationSeconds:60},{mode:'TRANSIT',durationSeconds:600,transit:{departure:'2099-01-06T14:17:00Z',arrival:'2099-01-06T14:27:00Z',origin:'Umstieg',destination:'Ziel',line:{name:'M41',vehicle:'BUS',color:'red;display:none'}}},{mode:'WALK',durationSeconds:180}]}]};
  const sidebar=googleRouteSidebar(result,'transit');
  assert.match(sidebar,/1 Umstieg/);
  assert.match(sidebar,/transit-symbol-suburban/);assert.match(sidebar,/transit-symbol-bus/);
  assert.match(sidebar,/15:05/);assert.match(sidebar,/15:27/);assert.match(sidebar,/&lt;Start&gt;/);
  assert.match(sidebar,/Richtung Westkreuz/);assert.match(sidebar,/3 Haltestellen/);
  assert.equal((sidebar.match(/class="google-route-walk"/g)||[]).length,3);
  assert.match(sidebar,/3 Min\. zu Fuß/);
  assert.match(googleRouteDetails(result),/^<ol class="google-route-transit-steps">/);
  assert.doesNotMatch(sidebar,/google-route-time-summary|google-route-detail-title/);
  assert.doesNotMatch(sidebar,/display:none|navigationInstruction|<Start>/);
});
