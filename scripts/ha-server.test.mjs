import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, realpath, readFile } from 'node:fs/promises';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { authorizeIngress, localApiHeaders } from './ha-ingress.mjs';
import { createHaServer, addonOptions } from './ha-server.mjs';
import { apiPath } from '../mockups/klar-varianten/assets/data/api-path.js';
import { openConnectionStore } from './connection-store.mjs';

const prefix = '/api/hassio_ingress/example_session-123';
const headers = { 'x-forwarded-prefix': prefix, 'x-forwarded-host': 'homeassistant.local:8123', 'x-forwarded-proto': 'http', origin: 'http://homeassistant.local:8123', 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' };
const request = (extra = {}) => ({ method: 'POST', socket: { remoteAddress: '172.30.32.2' }, headers: { ...headers }, ...extra });

test('embedded Ingress pages request the native HA kiosk layout and restore it after wake or browser history', async () => {
  const source = (await readFile(new URL('../mockups/klar-varianten/assets/home-assistant-embed.js',import.meta.url),'utf8')).replace('export function','function');
  function harness({embedded = true, pathname = prefix + '/local/familie/klar-varianten/'} = {}) {
    const messages = [], windowEvents = new Map(), documentEvents = new Map();
    const window = {parent:{postMessage:(data,origin)=>messages.push({data:JSON.parse(JSON.stringify(data)),origin})},addEventListener:(name,fn)=>windowEvents.set(name,fn)};
    if (!embedded) window.parent = window;
    const document = {hidden:false,addEventListener:(name,fn)=>documentEvents.set(name,fn)};
    const context = vm.createContext({window,document,location:{pathname,origin:'https://ha.example'}});
    vm.runInContext(source,context);
    return {messages,windowEvents,documentEvents,document,window,context};
  }
  const h = harness();
  assert.deepEqual(h.messages,[{data:{type:'home-assistant/subscribe-properties',kioskMode:true},origin:'https://ha.example'}]);
  vm.runInContext('initHomeAssistantEmbed()',h.context);assert.equal(h.messages.length,1,'Repeated shell setup does not duplicate subscriptions');
  h.windowEvents.get('pageshow')({persisted:false});assert.equal(h.messages.length,1);
  h.windowEvents.get('pageshow')({persisted:true});assert.equal(h.messages.length,2);
  h.document.hidden = true;h.documentEvents.get('visibilitychange')();assert.equal(h.messages.length,2);
  h.document.hidden = false;h.documentEvents.get('visibilitychange')();assert.equal(h.messages.length,3);
  h.window.frameElement = {getClientRects:()=>[]};h.documentEvents.get('visibilitychange')();assert.equal(h.messages.length,3,'An inactive cached panel cannot hide navigation on another HA page');
  assert.equal(h.windowEvents.has('pagehide'),false,'Internal page switches must not temporarily disable kiosk layout');
  for (const options of [{embedded:false},{pathname:'/local/familie/klar-varianten/'},{pathname:'/unrelated/frame/'}]) {
    const other = harness(options);assert.deepEqual(other.messages,[]);assert.equal(other.windowEvents.size,0);
  }
});

test('Ingress requires the actual Supervisor peer and rejects spoofed headers, missing prefixes, foreign origins and non-JSON writes', () => {
  assert.equal(authorizeIngress(request()), true);
  assert.equal(authorizeIngress(request({ socket: { remoteAddress: '::ffff:172.30.32.2' } })), true);
  for (const remoteAddress of ['127.0.0.1', '192.168.1.1', '172.30.32.3', undefined]) assert.equal(authorizeIngress(request({ socket: { remoteAddress } })), false);
  for (const value of [{ origin: 'https://attacker.example' }, { origin: undefined }, { 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { 'x-forwarded-prefix': undefined }, { 'x-forwarded-prefix': '//attacker.example' }, { 'x-forwarded-host': 'homeassistant.local:8123,evil.example' }, { 'x-forwarded-proto': 'javascript' }]) assert.equal(authorizeIngress(request({ headers: { ...headers, ...value } })), false);
  const legacy = { ...headers, 'x-ingress-path': prefix }; delete legacy['x-forwarded-prefix'];
  assert.equal(authorizeIngress(request({ headers: legacy })), true);
  assert.equal(authorizeIngress(request({ headers: { ...headers, 'x-forwarded-proto': 'https', origin: 'https://homeassistant.local:8123' } })), true);
  const local = localApiHeaders(headers);
  assert.equal(local.origin, 'http://127.0.0.1:8099');
  assert.equal(headers.origin, 'http://homeassistant.local:8123', 'Normalization does not overwrite original metadata');
});

test('API paths keep the ingress prefix for static and dynamically imported browser modules and retain static hosting support', () => {
  for (const visible of ['http://localhost:3145/local/familie/', `https://home.example${prefix}/local/familie/`]) {
    const moduleUrl = visible + 'klar-varianten/assets/data/api-path.js';
    for (const service of ['icloud', 'webuntis', 'google', 'google/tiles', 'settings', 'organizer']) assert.equal(apiPath(service, moduleUrl), new URL(visible).pathname + 'api/' + service);
  }
  assert.equal(apiPath('icloud'), '/local/familie/api/icloud', 'Node module tests retain their existing endpoint');
});

test('Add-on secrets are optional server options; malformed values fail without reflecting secrets in error messages', () => {
  assert.deepEqual(addonOptions({}), { google_routes_key: '', google_tiles_key: '' });
  assert.deepEqual(addonOptions({ google_routes_key: ' example-key ', arbitrary: 'ignored' }), { google_routes_key: 'example-key', google_tiles_key: '' });
  for (const value of [null, [], { google_routes_key: 4 }, { google_routes_key: 'private\nkey' }, { google_tiles_key: 's'.repeat(1001) }]) assert.throws(() => addonOptions(value), error => !/private|ssss/.test(error.message));
});

test('HTTP ingress serves only built files, keeps redirects relative, protects APIs and never returns keys', async () => {
  const local = fileURLToPath(new URL('../.local/', import.meta.url));
  await mkdir(local, { recursive: true });
  const root = await mkdtemp(path.join(local, 'ha-test-'));
  let server, denied;
  const secret = 'private-addon-google-key';
  try {
    await mkdir(path.join(root, 'klar-varianten'));
    await writeFile(path.join(root, 'index.html'), '<title>family</title>');
    await writeFile(path.join(root, 'klar-varianten/index.html'), '<title>calendar</title>');
    await writeFile(path.join(root, '.env'), secret);
    await writeFile(path.join(root, 'options.json'), secret);
    server = await createHaServer({ root, supervisorIp: '127.0.0.1', connectionStore:await openConnectionStore(path.join(root,'connections')), options: { google_routes_key: secret }, fetchImpl: () => { throw Error('External provider must not be called by this test'); } });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + server.address().port;
    const get = (route, init = {}) => fetch(base + route, { ...init, headers: { ...headers, ...init.headers }, redirect: 'manual' });
    const redirect = await get('/?view=month');
    assert.equal(redirect.headers.get('location'), './local/familie/?view=month');
    assert.equal(new URL(redirect.headers.get('location'), 'https://ha.example' + prefix + '/').pathname, prefix + '/local/familie/');
    const index = await get('/local/familie/'); assert.equal(index.status, 200); assert.match(await index.text(), /family/);
    const calendar = await get('/local/familie/klar-varianten/'); assert.equal(calendar.status, 200); assert.match(await calendar.text(), /calendar/);
    const runtime = await get('/local/familie/api/runtime');
    assert.equal(runtime.status, 200); assert.equal(runtime.headers.get('cache-control'), 'no-store');
    const initialRuntime = await runtime.json();
    assert.match(initialRuntime.instance, /^[a-f0-9-]{36}$/);
    await writeFile(path.join(root, 'build-info.json'), JSON.stringify({ build: 'updated-frontend' }));
    const updatedRuntime = await (await get('/local/familie/api/runtime')).json();
    assert.equal(updatedRuntime.instance, initialRuntime.instance); assert.equal(updatedRuntime.build, 'updated-frontend');
    assert.equal((await get('/local/familie/klar-varianten')).headers.get('location'), './klar-varianten/');
    assert.equal((await get('/local/familie/', { method: 'HEAD' })).status, 200);
    for (const route of ['/local/familie/.env', '/local/familie/options.json', '/local/familie/%2eenv', '/local/familie/%2e%2e%2fpackage.json', '/scripts/start-addon.mjs']) assert.equal((await get(route)).status, 404, route);
    for (const route of ['icloud/status', 'webuntis/status', 'google/status']) {
      const response = await get('/local/familie/api/' + route);
      assert.equal(response.status, 200, route); assert.ok(!(await response.text()).includes(secret));
    }
    const invalid = await get('/local/familie/api/icloud/connect', { method: 'POST', body: '{}' });
    assert.equal(invalid.status, 400, 'Trusted browser JSON reaches the existing API guard and input validation');
    const nonJson = await get('/local/familie/api/icloud/connect', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' });
    assert.equal(nonJson.status, 403);
    const appSettings = await get('/local/familie/api/settings', {method:'POST',body:JSON.stringify({revision:0,values:{hourHeight:96,nightDarkness:70}})});
    assert.equal(appSettings.status,200,'Shared settings work through the same ingress authorization');
    assert.deepEqual((await (await get('/local/familie/api/settings')).json()).values,{hourHeight:96,nightDarkness:70});
    assert.equal((await get('/local/familie/api/settings',{method:'POST',headers:{origin:'https://attacker.example'},body:'{}'})).status,403);
    const sharedTask = await get('/local/familie/api/organizer',{method:'POST',body:JSON.stringify({operationId:'ingress-task-create',type:'records',changes:[{kind:'tasks',id:'test-task',version:0,value:{id:'test-task',title:'Testaufgabe',description:'',assignees:['Testperson'],dueAt:'',done:false,attention:'none',alertSeenAt:''}}]})});
    assert.equal(sharedTask.status,200,'App content uses the authenticated ingress and durable store');
    assert.equal((await (await get('/local/familie/api/organizer')).json()).data.tasks[0].title,'Testaufgabe');
    assert.equal((await get('/local/familie/api/organizer',{method:'POST',headers:{origin:'https://attacker.example'},body:'{}'})).status,403);
    const csrf = await get('/local/familie/api/webuntis/disconnect', { method: 'POST', headers: { origin: 'https://attacker.example' }, body: '{"child":"oskar"}' });
    assert.equal(csrf.status, 403);
    assert.equal((await fetch(base + '/local/familie/')).status, 403, 'No ingress metadata gives no page access');
    denied = await createHaServer({ root }); await new Promise(resolve => denied.listen(0, '127.0.0.1', resolve));
    assert.equal((await fetch('http://127.0.0.1:' + denied.address().port + '/local/familie/', { headers })).status, 403, 'Production configuration rejects non-Supervisor peers, even with forged ingress headers');
  } finally {
    for (const instance of [server, denied]) if (instance) { instance.closeAllConnections(); await new Promise(resolve => instance.close(resolve)); }
    const resolved = await realpath(root); if (path.dirname(resolved) !== await realpath(local) || !path.basename(resolved).startsWith('ha-test-')) throw Error('Unexpected test directory');
    await rm(resolved, { recursive: true });
  }
});
