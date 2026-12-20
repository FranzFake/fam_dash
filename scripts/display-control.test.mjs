import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, mkdir, realpath, rm, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDisplayControlApi, DISPLAY_LOCK_ENTITY } from './display-control-api.mjs';
import { openConnectionStore } from './connection-store.mjs';

const root = fileURLToPath(new URL('../.local/',import.meta.url));
const entity = 'switch.test_tablet_screen', pin = '5987', admin = 'test-admin-session';
function memoryStore() {
  const values = new Map();
  return {get:key => structuredClone(values.get(key) || null),async set(key,value) {values.set(key,structuredClone(value));}};
}
async function harness({store = memoryStore(),token = 'test-supervisor-only',now = Date.now} = {}) {
  const calls = [], states = new Map();let revoked = 0, haFails = false;
  const fetchImpl = async (url,init) => {
    assert.equal(init.headers.Authorization,'Bearer test-supervisor-only');
    const route = new URL(url).pathname.replace('/core/api/',''), value = init.body ? JSON.parse(init.body) : undefined;
    calls.push({route,value});
    if (haFails) throw Error('Provider message with a private token must never leak');
    if (route === 'states') return Response.json([{entity_id:entity,state:'on',attributes:{friendly_name:'Testdisplay',private:'hidden'}},{entity_id:'sensor.other',state:'value',attributes:{}}]);
    if (route.startsWith('states/')) {
      const id = route.slice(7);
      if (value) {states.set(id,value);return Response.json(value);}
      return states.has(id) ? Response.json(states.get(id)) : Response.json({message:'missing'},{status:404});
    }
    if (route === 'services/switch/turn_off') {
      assert.equal(store.get('display-control').locked,true,'Persist lock before switching off');
      assert.equal(states.get(DISPLAY_LOCK_ENTITY).state,'on','Publish lock before switching off');
      assert.deepEqual(value,{entity_id:entity});return Response.json([]);
    }
    throw Error('Unexpected HA request: ' + route);
  };
  const api = createDisplayControlApi({connectionStore:store,supervisorToken:token,fetchImpl,now,
    authorizeSettings(req) {if (req.headers['x-family-settings-token'] !== admin) throw Object.assign(Error('Einstellungen entsperren.'),{status:401});},
    revokeSettings() {revoked++;}
  });
  const server = http.createServer(async(req,res) => {
    const url = new URL(req.url,'http://localhost');
    if (api.guard(req,res,url)) return;
    if (await api(req,res,url)) return;
    res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({appContent:true}));
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  async function request(action,value,authorized = false,extra = {}) {
    const res = await fetch(origin + '/local/familie/api/' + action,{method:value === undefined ? 'GET' : 'POST',...(value === undefined ? {} : {body:JSON.stringify(value)}),...extra,headers:{origin,'Content-Type':'application/json',...(authorized ? {'X-Family-Settings-Token':admin} : {}),...extra.headers}});
    return {status:res.status,value:await res.json()};
  }
  return {api,store,request,calls,states,get revoked() {return revoked;},failHa(value = true) {haFails = value;},
    configure:() => request('display/config',{revision:0,screenEntity:entity,newPin:pin},true),
    close:async() => {server.closeAllConnections();await new Promise(resolve => server.close(resolve));}
  };
}

test('dedicated display PIN is configured only behind settings authorization and never appears in public responses',async () => {
  const h = await harness();
  try {
    assert.equal((await h.request('display/deactivate',{})).status,409);
    assert.equal((await h.request('display/config')).status,401);
    assert.equal((await h.request('display/config',{revision:0,screenEntity:entity,newPin:pin})).status,401);
    const configured = await h.configure();assert.equal(configured.status,200);assert.equal(configured.value.pinConfigured,true);
    const stored = h.store.get('display-control');assert.notEqual(stored.pin.hash,pin);assert.equal(stored.pin.hash.length,64);
    for (const route of ['display/status','display/config']) {
      const result = await h.request(route,undefined,true), text = JSON.stringify(result.value);
      assert.ok(!text.includes(pin));assert.ok(!text.includes(stored.pin.hash));assert.ok(!text.includes(stored.pin.salt));assert.ok(!text.includes('test-supervisor-only'));
    }
    const config = await h.request('display/config',undefined,true);
    assert.deepEqual(config.value.screens,[{id:entity,name:'Testdisplay'}]);
    assert.equal((await h.request('display/config',{revision:0,screenEntity:entity},true)).status,409);
    assert.equal((await h.request('display/config',{revision:1,screenEntity:'sensor.unrelated'},true)).status,400);
    const before = stored.pin;
    assert.equal((await h.request('display/config',{revision:1,screenEntity:entity},true)).status,200);
    assert.deepEqual(h.store.get('display-control').pin,before,'Empty PIN fields keep the configured credential');
  } finally {await h.close();}
});

test('deactivation saves the central lock, revokes settings and publishes its HA entity before switching off; PIN alone unlocks',async () => {
  const h = await harness();
  try {
    await h.configure();await h.api.reconnect();
    assert.equal(h.states.get(DISPLAY_LOCK_ENTITY).state,'off');
    const locked = await h.request('display/deactivate',{});
    assert.equal(locked.status,200);assert.equal(locked.value.locked,true);assert.equal(locked.value.synced,true);assert.equal(h.revoked,1);
    assert.equal(locked.value.statusEntity,DISPLAY_LOCK_ENTITY);
    for (const route of ['organizer','settings','icloud/status','webuntis/status','google/routes','waste/status']) assert.equal((await h.request(route)).status,423,route);
    assert.equal((await h.request('display/status')).value.locked,true);
    assert.equal((await h.request('runtime')).status,200);
    assert.equal((await h.request('display/config',undefined,true)).status,423);
    assert.equal((await h.request('display/unlock',{pin:'1111'})).status,401);
    assert.equal((await h.request('display/status')).value.locked,true);
    await h.request('display/deactivate',{});await h.api.reconnect();
    assert.equal(h.calls.filter(c=>c.route.endsWith('/turn_off')).length,1,'Status polling and repeated clicks must never turn off the PIN screen again');
    const result = await h.request('display/unlock',{pin});
    assert.equal(result.status,200);assert.equal(result.value.locked,false);assert.equal(h.states.get(DISPLAY_LOCK_ENTITY).state,'off');
    assert.equal((await h.request('organizer')).status,200);
    assert.equal(h.calls.filter(c=>c.route.endsWith('/turn_off')).length,1,'Unlock does not fight the movement automation by switching the display');
  } finally {await h.close();}
});

test('lock and PIN attempt limit survive encrypted store reopen; reconnect restores the HA entity after HA restart',async () => {
  await mkdir(root,{recursive:true});const directory = await mkdtemp(path.join(root,'display-test-'));
  let h, reopened, time = 100000;
  try {
    h = await harness({store:await openConnectionStore(directory),now:() => time});
    await h.configure();await h.request('display/deactivate',{});
    for (let i = 0;i < 5;i++) assert.equal((await h.request('display/unlock',{pin:'1111'})).status,401);
    assert.equal((await h.request('display/unlock',{pin})).status,429);
    await h.close();h = null;
    reopened = await harness({store:await openConnectionStore(directory),now:() => time});
    assert.equal((await reopened.request('display/status')).value.locked,true);
    assert.equal((await reopened.request('display/unlock',{pin})).status,429);
    await reopened.api.reconnect();assert.equal(reopened.states.get(DISPLAY_LOCK_ENTITY).state,'on');
    reopened.states.clear();await reopened.api.reconnect();assert.equal(reopened.states.get(DISPLAY_LOCK_ENTITY).state,'on');
    assert.ok(!reopened.calls.some(c=>c.route.endsWith('/turn_off')));
    time += 60001;assert.equal((await reopened.request('display/unlock',{pin})).status,200);
  } finally {
    if (h) await h.close();if (reopened) await reopened.close();
    const checked = await realpath(directory);assert.equal(path.dirname(checked),await realpath(root));assert.ok(path.basename(checked).startsWith('display-test-'));await rm(checked,{recursive:true});
  }
});

test('storage failures never report a successful lock or unlock and never switch hardware prematurely',async () => {
  const backing = memoryStore();let fail = false;
  const h = await harness({store:{get:key=>backing.get(key),async set(key,value) {if (fail) throw Error('Disk full');await backing.set(key,value);}}});
  try {
    await h.configure();fail = true;
    assert.equal((await h.request('display/deactivate',{})).status,503);assert.equal(h.api.isLocked(),false);assert.equal(h.calls.length,0);assert.equal(h.revoked,0);
    fail = false;await h.request('display/deactivate',{});const before = h.calls.length;
    fail = true;assert.equal((await h.request('display/unlock',{pin})).status,503);assert.equal(h.api.isLocked(),true);assert.equal(h.calls.length,before);
  } finally {await h.close();}
});

test('HA failure keeps the app locked with a truthful warning, sanitized errors, and retries status synchronization',async () => {
  const h = await harness();
  try {
    await h.configure();h.failHa();const result = await h.request('display/deactivate',{});
    assert.equal(result.status,200);assert.equal(result.value.locked,true);assert.equal(result.value.synced,false);assert.ok(result.value.error);assert.ok(result.value.screenError);
    assert.ok(!JSON.stringify(result.value).includes('private token'));
    assert.equal((await h.request('organizer')).status,423);
    h.failHa(false);await h.api.reconnect();assert.equal(h.states.get(DISPLAY_LOCK_ENTITY).state,'on');assert.equal((await h.request('display/status')).value.synced,true);
  } finally {await h.close();}
});

test('foreign origins, malformed bodies and unauthorized PIN changes are rejected; local preview makes no pretend hardware calls',async () => {
  const h = await harness({token:''});
  try {
    assert.equal((await h.request('display/deactivate',{},false,{headers:{origin:'https://foreign.example'}})).status,403);
    assert.equal((await h.request('display/status',undefined,false,{headers:{'sec-fetch-site':'same-site'}})).status,403);
    assert.equal((await h.request('display/deactivate',{},false,{headers:{'content-type':'text/plain'}})).status,403);
    assert.equal((await h.request('display/config',{revision:0,screenEntity:entity,newPin:'abcd'},true)).status,400);
    assert.equal((await h.request('display/config',{revision:0,screenEntity:entity,newPin:'12345'},true)).status,400);
    await h.configure();const result = await h.request('display/deactivate',{});
    assert.equal(result.value.locked,true);assert.equal(result.value.homeAssistantAvailable,false);assert.ok(result.value.error);assert.equal(h.calls.length,0);
    assert.equal((await h.request('display/unlock',{pin})).value.locked,false);
    const packager = await readFile(new URL('package-ha.mjs',import.meta.url),'utf8');
    const manifest = await readFile(new URL('../home-assistant/familie_dashboard/config.yaml.template',import.meta.url),'utf8');
    assert.ok(packager.includes("'display-control-api.mjs'"));assert.match(manifest,/^homeassistant_api: true$/m);
  } finally {await h.close();}
});
