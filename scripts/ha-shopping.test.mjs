import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import { once } from 'node:events';
import { createHaShoppingApi } from './ha-shopping-api.mjs';
import { mockHaShopping } from './ha-shopping.fixture.mjs';
import { createDirectAccess } from './direct-access.mjs';

const ids=['todo.demo_markt','todo.demo_drogerie','todo.demo_lesen'];
const rows=()=>ids.map((id,index)=>({id,name:['Markt','Drogerie','Nur Anzeige'][index],bits:[7,7,0][index]}));
const configRows=()=>rows().map(({id,name})=>({id,name,color:'#3566aa',icon:'shopping',visible:true}));
const urlPath='/local/familie/api/ha-shopping';
async function setup(t,{configured=true}={}) {
  const provider=mockHaShopping(rows());
  const store=new Map(configured?[['ha-shopping',{revision:1,lists:configRows(),defaultId:ids[0]}]]:[]);
  const connectionStore={get:key=>structuredClone(store.get(key)),set:async (key,val)=>store.set(key,structuredClone(val))};
  const handler=createHaShoppingApi({connectionStore,authorizeSettings:req=>{
    if (req.headers['x-family-settings-token']!=='test-settings-session') throw Object.assign(Error('PIN fehlt.'),{status:401});
  },fetchImpl:provider.fetch,supervisorToken:'fixture-only',Socket:provider.Socket,waitMs:150});
  const server=http.createServer((req,res)=>{void handler(req,res,new URL(req.url,'http://localhost'));});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>{handler.close();server.closeAllConnections();server.close();});
  const origin='http://127.0.0.1:'+server.address().port;
  const req=async (path='',data,token=false)=>{
    const response=await fetch(origin+urlPath+path,{method:data?'POST':'GET',headers:{
      ...(data?{Origin:origin,'Content-Type':'application/json'}:{}),...(token?{'X-Family-Settings-Token':'test-settings-session'}:{})
    },...(data?{body:JSON.stringify(data)}:{})});
    return {status:response.status,value:await response.json()};
  };
  let counter=0;
  const change=(operation,fields={})=>req('/change',{operation,entity:ids[0],operationId:'operation-'+(++counter),...fields});
  await handler.reconnect();
  return {provider,handler,req,change};
}
const getList=(snapshot,id=ids[0])=>snapshot.lists.find(list=>list.id===id);
const first=(snapshot,id)=>getList(snapshot,id).items[0];

test('discovers new todo entities, protects configuration, and stores display settings and order',async t=>{
  const h=await setup(t,{configured:false});
  assert.equal((await h.req('/config')).status,401);
  const extra={id:'todo.demo_neu',name:'Neu',state:'0',bits:7,items:[]};
  h.provider.states.set(extra.id,extra);
  assert.ok((await h.req('/config',null,true)).value.catalog.some(list=>list.id===extra.id));
  const lists=configRows().reverse().map(list=>({...list,visible:list.id!==ids[2]}));
  assert.equal((await h.req('/config',{revision:0,lists,defaultId:ids[1]},true)).status,200);
  assert.equal((await h.req('/config',{revision:0,lists,defaultId:ids[1]},true)).status,409);
  const state=(await h.req()).value;
  assert.equal(state.defaultId,ids[1]);
  assert.deepEqual(state.lists.map(list=>list.id),[ids[1],ids[0]]);
  assert.equal((await h.change('add',{entity:ids[2],summary:'Privater Testartikel'})).status,403);
  assert.equal((await h.req('/config',{revision:1,lists:[],defaultId:''},true)).status,200);
  assert.equal((await h.req()).value.active,false);
});

test('external changes arrive through a subscription, without writes or duplicate rows',async t=>{
  const h=await setup(t);
  // Ensure the auth handshake has completed before waiting on the browser update.
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(h.provider.calls.some(call=>call.socket==='todo/item/subscribe'));
  for (let index=0;index<4;index++) await h.handler.reconnect();
  const initial=(await h.req()).value;
  assert.equal(getList(initial).sync,'live');
  assert.ok(h.provider.calls.some(call=>call.socket==='todo/item/list'));
  const next=h.req('?since='+encodeURIComponent(initial.cursor));
  h.provider.addExternal(ids[0],'Milch');
  const updated=(await next).value;
  assert.equal(first(updated).summary,'Milch');
  for (let i=0;i<3;i++) await h.req();
  assert.equal(getList((await h.req()).value).items.length,1);
  assert.equal(h.provider.calls.filter(call=>call.route==='add_item').length,0);
});

test('dashboard uses UID for edits, completion, reopen, removal and bulk deletion',async t=>{
  const h=await setup(t);
  h.provider.addExternal(ids[0],'Doppelt');
  h.provider.addExternal(ids[0],'Doppelt');
  const add=await h.change('add',{summary:'2 Liter Milch'});
  assert.equal(add.status,200);
  const item=first(add.value), target=getList(add.value).items[1];
  assert.notEqual(item.uid,target.uid);
  const edit=await h.change('edit',{uid:target.uid,expected:target.expected,summary:'Umbenannt'});
  assert.equal(edit.status,200);
  assert.equal(first(edit.value).summary,'Doppelt');
  const row=(snapshot)=>getList(snapshot).items.find(article=>article.uid===target.uid);
  const checked=await h.change('status',{uid:target.uid,expected:row(edit.value).expected,status:'completed'});
  assert.equal(checked.status,200);assert.equal(row(checked.value).status,'completed');
  const reopened=await h.change('status',{uid:target.uid,expected:row(checked.value).expected,status:'needs_action'});
  assert.equal(reopened.status,200);assert.equal(row(reopened.value).status,'needs_action');
  const done=await h.change('status',{uid:target.uid,expected:row(reopened.value).expected,status:'completed'});
  assert.equal(done.status,200);
  assert.equal((await h.change('clear',{completed:[]})).status,409);
  const clear=await h.change('clear',{completed:[target.uid]});
  assert.equal(clear.status,200);assert.ok(!row(clear.value));
  const remove=await h.change('remove',{uid:item.uid,expected:item.expected});
  assert.equal(remove.status,200);
  assert.equal((await h.change('add',{entity:ids[2],summary:'Fehler'})).status,409);
  assert.equal((await h.change('add',{summary:'Ohne Beschreibungsfunktion',description:'Test'})).status,409);
  assert.deepEqual(h.provider.calls.filter(call=>call.route==='update_item').map(call=>call.payload.item),Array(4).fill(target.uid));
});

test('moving confirms the destination before touching the source, preserving status',async t=>{
  const h=await setup(t);
  h.provider.addExternal(ids[0],'Schrauben');
  const original=first((await h.req()).value);
  const done=await h.change('status',{uid:original.uid,expected:original.expected,status:'completed'});
  h.provider.onCall((route,payload)=>route==='add_item' && payload.entity_id===ids[1] ? new Response(null,{status:400}) : undefined);
  assert.equal((await h.change('move',{uid:original.uid,expected:first(done.value).expected,target:ids[1]})).status,409);
  assert.equal(h.provider.states.get(ids[0]).items.length,1);
  h.provider.onCall(()=>undefined);
  const moved=await h.change('move',{uid:original.uid,expected:first(done.value).expected,target:ids[1]});
  assert.equal(moved.status,200);
  assert.equal(getList(moved.value).items.length,0);
  assert.equal(first(moved.value,ids[1]).status,'completed');
  const writes=h.provider.calls.filter(call=>['add_item','remove_item','update_item'].includes(call.route)).slice(-3);
  assert.deepEqual(writes.map(call=>call.route),['add_item','update_item','remove_item']);
  assert.notEqual(first(moved.value,ids[1]).uid,original.uid);
});

test('an ambiguous response from the destination keeps the original item',async t=>{
  const h=await setup(t);
  h.provider.addExternal(ids[0],'Batterien');
  const before=first((await h.req()).value);
  h.provider.onCall((route,payload)=>{
    if (route!=='add_item') return;
    h.provider.addExternal(payload.entity_id,payload.item);
    h.provider.addExternal(payload.entity_id,payload.item);
    return Response.json([]);
  });
  const outcome=await h.change('move',{uid:before.uid,expected:before.expected,target:ids[1]});
  assert.equal(outcome.status,409);
  assert.match(outcome.value.error,/Original wurde nicht gelöscht/);
  assert.equal(first((await h.req()).value).uid,before.uid);
});

test('concurrent stale changes conflict and a repeated request id does not add twice',async t=>{
  const h=await setup(t);
  const body={operation:'add',entity:ids[0],summary:'Brot',operationId:'fixture-repeat'};
  const both=await Promise.all([h.req('/change',body),h.req('/change',body)]);
  assert.deepEqual(both.map(reply=>reply.status),[200,200]);
  const item=first(both[0].value);
  assert.equal(getList((await h.req()).value).items.length,1);
  const outcomes=await Promise.all([
    h.change('edit',{uid:item.uid,expected:item.expected,summary:'A'}),
    h.change('edit',{uid:item.uid,expected:item.expected,summary:'B'})
  ]);
  assert.deepEqual(outcomes.map(result=>result.status).sort(),[200,409]);
});

test('properties follow the HA UID across names and moves and never go to HA services',async t=>{
  const h=await setup(t);
  h.provider.addExternal(ids[0],'Deo');
  h.provider.addExternal(ids[0],'Deo');
  const [original,duplicate]=getList((await h.req()).value).items;
  const beforeCalls=h.provider.calls.length;
  const write=await h.change('properties',{uid:original.uid,expected:original.expected,expectedProperties:original.expectedProperties,
    properties:{quantity:'2',attributes:{brand:'Muster',details:'Ohne Duftstoffe'}}});
  assert.equal(write.status,200);
  const stored=getList(write.value).items.find(item=>item.uid===original.uid);
  assert.deepEqual(stored.attributes,{brand:'Muster',details:'Ohne Duftstoffe'});
  assert.deepEqual(getList(write.value).items.find(item=>item.uid===duplicate.uid).attributes,{});
  assert.ok(h.provider.calls.slice(beforeCalls).filter(call=>call.route).every(call=>call.route==='get_items'));
  assert.equal((await h.change('properties',{uid:original.uid,expected:original.expected,expectedProperties:original.expectedProperties,
    properties:{quantity:'3'}})).status,409);
  h.provider.states.get(ids[0]).items[0].summary='Deodorant';
  h.provider.publish(ids[0]);
  const renamed=first((await h.req()).value);
  assert.equal(renamed.summary,'Deodorant');
  assert.equal(renamed.attributes.brand,'Muster');

  const moved=await h.change('move',{uid:renamed.uid,expected:renamed.expected,expectedProperties:renamed.expectedProperties,target:ids[1]});
  assert.equal(moved.status,200);
  const destination=first(moved.value,ids[1]);
  assert.notEqual(destination.uid,renamed.uid);
  assert.equal(destination.quantity,'2');assert.equal(destination.attributes.brand,'Muster');
  const add=h.provider.calls.find(call=>call.route==='add_item');
  assert.deepEqual(add.payload,{entity_id:ids[1],item:'Deodorant'});
  assert.equal((await h.change('remove',{entity:ids[1],uid:destination.uid,expected:destination.expected})).status,200);
  assert.equal((await h.req()).value.shoppingPresets.find(preset=>preset.title==='Deo').quantity,'2');
});

test('new HA entries accept attribute fields, including app-only editing in read-only lists',async t=>{
  const h=await setup(t);
  const added=await h.change('add',{summary:'Milch',properties:{quantity:'2',attributes:{volume:'1 l'}}});
  assert.equal(added.status,200);assert.equal(first(added.value).attributes.volume,'1 l');
  assert.deepEqual(h.provider.calls.find(call=>call.route==='add_item').payload,{entity_id:ids[0],item:'Milch'});
  h.provider.addExternal(ids[2],'Batterien');
  const external=first((await h.req()).value,ids[2]);
  const properties=await h.change('properties',{entity:ids[2],uid:external.uid,expected:external.expected,expectedProperties:external.expectedProperties,
    properties:{attributes:{type:'AA'}}});
  assert.equal(properties.status,200);assert.equal(first(properties.value,ids[2]).attributes.type,'AA');
  assert.equal((await h.change('edit',{entity:ids[2],uid:external.uid,expected:external.expected,summary:'Umbenannt'})).status,409);
});

test('retains cached items while offline and restores polling and subscriptions after reconnection',async t=>{
  const h=await setup(t);
  h.provider.addExternal(ids[1],'Seife');
  h.provider.setOnline(false);
  await h.handler.reconnect();
  const cached=getList((await h.req()).value,ids[1]);
  assert.equal(cached.items[0].summary,'Seife');
  assert.equal(cached.available,false);
  assert.equal((await h.change('add',{summary:'Offline'})).status,502);
  h.provider.setSocket(false);h.provider.setOnline(true);
  h.provider.addExternal(ids[1],'Zahnpasta');
  await h.handler.reconnect();
  assert.equal(getList((await h.req()).value,ids[1]).sync,'poll');
  assert.equal(getList((await h.req()).value,ids[1]).items.length,2);
  h.provider.setSocket(true);await h.handler.reconnect();await new Promise(resolve=>setImmediate(resolve));
  const restored=getList((await h.req()).value,ids[1]);
  assert.equal(restored.sync,'live');
  h.provider.addExternal(ids[1],'Deo');
  assert.equal(getList((await h.req()).value,ids[1]).items.length,3);
});

test('direct HTTPS proxy accepts only the configured origin and sets a Secure session cookie',async t=>{
  const entries=new Map();
  const access=createDirectAccess({httpsOrigin:'https://family.example.test',password:'demo-password-only',
    connectionStore:{get:k=>entries.get(k),set:async(k,v)=>entries.set(k,v)}});
  const server=http.createServer(async (req,res)=>{if (!await access(req,res)){res.writeHead(200);res.end('ok');}});
  server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>server.close());
  const url='http://127.0.0.1:'+server.address().port;
  function send(path,origin,cookie) {
    return new Promise((resolve,reject)=>{
      const raw='password=demo-password-only&next=%2Flocal%2Ffamilie%2F';
      const req=http.request(url+path,{method:'POST',headers:{Host:'family.example.test',Origin:origin,'Content-Type':'application/x-www-form-urlencoded','Content-Length':Buffer.byteLength(raw),...(cookie?{Cookie:cookie}:{})}},res=>{res.resume();resolve(res);});
      req.on('error',reject);req.end(raw);
    });
  }
  assert.equal((await send('/login','https://other.example.test')).statusCode,403);
  const logged=await send('/login','https://family.example.test');
  assert.equal(logged.statusCode,303);assert.match(logged.headers['set-cookie'][0],/; Secure/);
  const cookie=logged.headers['set-cookie'][0].split(';')[0];
  assert.equal((await send('/local/familie/api/ha-shopping/change','https://family.example.test',cookie)).statusCode,200);
  assert.equal((await send('/local/familie/api/ha-shopping/change','http://family.example.test',cookie)).statusCode,403);
});
