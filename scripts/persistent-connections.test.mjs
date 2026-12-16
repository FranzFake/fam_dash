import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm, realpath, stat, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { openConnectionStore } from './connection-store.mjs';
import { createAutoReconnect } from './auto-reconnect.mjs';
import { createICloudApi } from './icloud-api.mjs';
import { createWebUntisApi } from './webuntis-api.mjs';
import { createRecoveryState } from '../mockups/klar-varianten/assets/data/server-recovery.js';

const apple = { username: 'private-test@icloud.com', password: 'abcd-efgh-ijkl-mnop' };
const untis = { child: 'oskar', host: 'merian.webuntis.com', school: 'merian', username: 'private-student', password: 'private-school-password' };
const secrets = [apple.username, apple.password, untis.username, untis.password];
async function temporary(run) {
  const directory = await mkdtemp(path.join(tmpdir(), 'family-connections-'));
  try { return await run(directory); }
  finally {
    const resolved = await realpath(directory);
    if (path.dirname(resolved) !== await realpath(tmpdir()) || !path.basename(resolved).startsWith('family-connections-')) throw Error('Unsafe temporary directory');
    await rm(resolved, { recursive: true });
  }
}
async function request(api, service, route, input) {
  const req = Readable.from(input === undefined ? [] : [Buffer.from(JSON.stringify(input))]);
  req.method = input === undefined ? 'GET' : 'POST';
  req.headers = { host: '127.0.0.1:3145', origin: 'http://127.0.0.1:3145', 'content-type': 'application/json' };
  const res = { writeHead(status) { this.status = status; }, end(raw) { this.raw = raw; this.value = JSON.parse(raw); } };
  await api(req, res, new URL('/local/familie/api/' + service + route, 'http://127.0.0.1:3145'));
  for (const secret of secrets) assert.ok(!res.raw.includes(secret), 'No credentials in API output');
  return res;
}
function providers() {
  const calls = [];
  let session = 0, expire = false, networkDown = false, invalid = false, release;
  const state = {
    calls,
    set offline(value) { networkDown = value; },
    set invalid(value) { invalid = value; },
    expire() { expire = true; },
    pause() { return new Promise(resolve => { release = resolve; }); },
    unblock() { release?.(); release = null; },
    hold: null,
    async fetch(url, options) {
      calls.push({ url, options });
      if (networkDown) throw Error('private network detail');
      if (state.hold) await state.hold;
      if (url.includes('webuntis.com')) {
        const call = JSON.parse(options.body);
        let result;
        if (call.method === 'authenticate') {
          if (invalid) return new Response(JSON.stringify({ error: { code: -8504, message: 'private invalid password' } }));
          result = { sessionId: 'test-session-' + ++session, personId: 42, personType: 5 };
        } else if (call.method === 'getTimetable') {
          if (expire && options.headers.Cookie === 'JSESSIONID=test-session-1') return new Response(JSON.stringify({ error: { code: -8520 } }));
          result = [{ date: 20261216, startTime: 800, endTime: 845, su: [{ name: 'Mathematik' }] }];
        } else result = [];
        return new Response(JSON.stringify({ result }));
      }
      if (invalid) return new Response('private authentication error', { status: 401 });
      const response = (href, body) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${body}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
      let rows;
      if (url === 'https://caldav.icloud.com/') rows = response('/', '<d:current-user-principal><d:href>/user/principal/</d:href></d:current-user-principal>');
      else if (url.includes('/principal/')) rows = response(url, '<c:calendar-home-set><d:href>/user/calendars/</d:href></c:calendar-home-set>');
      else if (options.method === 'PROPFIND') rows = ['family', 'oskar', 'karl'].map(id => response('/user/calendars/' + id + '/', `<d:displayname>Same display name</d:displayname><d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:current-user-privilege-set><d:privilege><d:write/></d:privilege></d:current-user-privilege-set>`)).join('');
      else rows = '';
      return new Response(`<d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">${rows}</d:multistatus>`, { status: 207 });
    }
  };
  return state;
}

test('encrypted connection store survives reopening, serializes updates, deletes accounts and rejects corruption', () => temporary(async directory => {
  const store = await openConnectionStore(directory);
  await Promise.all([store.set('icloud', apple), store.set('webuntis:oskar', untis)]);
  const disk = await readFile(path.join(directory, 'connections.enc'), 'utf8');
  for (const secret of secrets) assert.ok(!disk.includes(secret));
  let next = await openConnectionStore(directory);
  assert.deepEqual(next.get('icloud'), apple);
  assert.deepEqual(next.get('webuntis:oskar'), untis);
  const copied = next.get('icloud'); copied.password = 'changed'; assert.equal(next.get('icloud').password, apple.password);
  await next.delete('icloud'); next = await openConnectionStore(directory);
  assert.equal(next.get('icloud'), null); assert.deepEqual(next.get('webuntis:oskar'), untis);
  if (process.platform !== 'win32') for (const file of ['key', 'connections.enc']) assert.equal((await stat(path.join(directory, file))).mode & 0o777, 0o600);
  const damaged = JSON.parse(await readFile(path.join(directory, 'connections.enc'), 'utf8')); damaged.tag = Buffer.alloc(16).toString('base64');
  await writeFile(path.join(directory, 'connections.enc'), JSON.stringify(damaged));
  await assert.rejects(openConnectionStore(directory), /konnten nicht geöffnet/);
  assert.equal(await readFile(path.join(directory, 'connections.enc'), 'utf8'), JSON.stringify(damaged), 'Unreadable data is not silently replaced');
  await unlink(path.join(directory, 'key'));
  await assert.rejects(openConnectionStore(directory), /konnten nicht geöffnet/);
}));

test('reconnect shares in-flight login, backs off offline errors and stops after invalid credentials', async () => {
  let clock = 1000000, attempts = 0, available = false, online = false, invalid = false;
  const automatic = createAutoReconnect({ saved: () => true, connected: () => available, now: () => clock, restore: async () => {
    attempts++; if (invalid) throw Object.assign(Error('invalid'), { status: 401 });
    if (!online) throw Object.assign(Error('offline'), { status: 502 }); available = true;
  } });
  await Promise.all([automatic.ensure(), automatic.ensure()]); assert.equal(attempts, 1);
  clock += 14999; await automatic.ensure(); assert.equal(attempts, 1);
  clock++; await automatic.ensure(); assert.equal(attempts, 2);
  assert.equal(Date.parse(automatic.state().retryAt) - clock, 30000);
  online = true; clock += 30000; await automatic.ensure(); assert.equal(available, true);
  available = false; invalid = true; automatic.reset(); await automatic.ensure();
  assert.equal(automatic.state().loginRequired, true);
  clock += 86400000; await automatic.ensure(); assert.equal(attempts, 4);
  invalid = false; automatic.reset(); await automatic.ensure(); assert.equal(available, true);
});

test('a new service process restores iCloud credentials and all calendar mappings even with new IDs and duplicate names', () => temporary(async directory => {
  const provider = providers();
  let store = await openConnectionStore(directory);
  let api = createICloudApi({ connectionStore: store, fetchImpl: provider.fetch });
  const connected = await request(api, 'icloud', '/connect', apple); assert.equal(connected.status, 200);
  const mapping = Object.fromEntries(['family', 'oskar', 'karl'].map((name, index) => [name, connected.value.calendars[index].id]));
  assert.equal((await request(api, 'icloud', '/mapping', mapping)).status, 200);
  store = await openConnectionStore(directory);
  api = createICloudApi({ connectionStore: store, fetchImpl: provider.fetch });
  await api.reconnect();
  const status = (await request(api, 'icloud', '/status')).value;
  assert.equal(status.connected, true); assert.equal(status.configured, true); assert.equal(status.saved, true);
  assert.notDeepEqual(status.mapping, mapping);
  const events = await request(api, 'icloud', '/events?from=2026-12-14&to=2026-12-21'); assert.equal(events.status, 200);
  assert.deepEqual(provider.calls.filter(c => c.options.method === 'REPORT').map(c => c.url), ['family', 'oskar', 'karl'].map(id => 'https://caldav.icloud.com/user/calendars/' + id + '/'));
  await request(api, 'icloud', '/disconnect', {});
  api = createICloudApi({ connectionStore: await openConnectionStore(directory), fetchImpl: provider.fetch });
  await api.reconnect(); assert.equal((await request(api, 'icloud', '/status')).value.connected, false);
}));

test('WebUntis restores the personal account and silently renews one expired session without school-wide reads', () => temporary(async directory => {
  const provider = providers();
  let store = await openConnectionStore(directory), api = createWebUntisApi({ connectionStore: store, fetchImpl: provider.fetch });
  assert.equal((await request(api, 'webuntis', '/connect', untis)).status, 200);
  provider.expire();
  const timetable = await request(api, 'webuntis', '/timetable?child=oskar&date=2026-12-16');
  assert.equal(timetable.status, 200); assert.equal(timetable.value.scope, 'student');
  assert.equal(provider.calls.filter(c => JSON.parse(c.options.body).method === 'authenticate').length, 2);
  store = await openConnectionStore(directory); api = createWebUntisApi({ connectionStore: store, fetchImpl: provider.fetch });
  await api.reconnect();
  const status = (await request(api, 'webuntis', '/status')).value;
  assert.equal(status.accounts.oskar.connected, true); assert.equal(status.accounts.oskar.saved, true); assert.equal(status.accounts.karl.connected, false);
  assert.ok(provider.calls.every(c => ['authenticate', 'logout', 'getTimegrid', 'getTimetable'].includes(JSON.parse(c.options.body).method)));
  await request(api, 'webuntis', '/disconnect', { child: 'oskar' });
  api = createWebUntisApi({ connectionStore: await openConnectionStore(directory), fetchImpl: provider.fetch }); await api.reconnect();
  assert.equal((await request(api, 'webuntis', '/status')).value.accounts.oskar.saved, false);
}));

test('startup without internet recovers later; bad passwords pause retries and storage failure never reports a saved login', () => temporary(async directory => {
  const provider = providers(), store = await openConnectionStore(directory);
  let api = createICloudApi({ connectionStore: store, fetchImpl: provider.fetch });
  const connected = await request(api, 'icloud', '/connect', apple);
  await request(api, 'icloud', '/mapping', Object.fromEntries(['family', 'oskar', 'karl'].map((name, i) => [name, connected.value.calendars[i].id])));
  let clock = 1000000;
  provider.offline = true;
  api = createICloudApi({ connectionStore: store, fetchImpl: provider.fetch, now: () => clock });
  await api.reconnect();
  assert.equal((await request(api, 'icloud', '/events?from=2026-12-14&to=2026-12-21')).status, 503);
  let status = (await request(api, 'icloud', '/status')).value;
  assert.equal(status.saved, true); assert.equal(status.loginRequired, false); assert.ok(status.retryAt);
  provider.offline = false; clock += 15000; await api.reconnect();
  assert.equal((await request(api, 'icloud', '/status')).value.connected, true);
  provider.invalid = true;
  await request(api, 'icloud', '/events?from=2026-12-14&to=2026-12-21');
  const count = provider.calls.length; await api.reconnect();
  status = (await request(api, 'icloud', '/status')).value;
  assert.equal(status.loginRequired, true); assert.equal(provider.calls.length, count);
  provider.invalid = false;
  assert.equal((await request(api, 'icloud', '/connect', apple)).status, 200);
  const brokenStore = { get: () => null, set: async () => { throw Error('private filesystem failure'); } };
  api = createICloudApi({ connectionStore: brokenStore, fetchImpl: provider.fetch });
  const failed = await request(api, 'icloud', '/connect', apple);
  assert.equal(failed.status, 500); assert.ok(!failed.raw.includes('private filesystem'));
  assert.equal((await request(api, 'icloud', '/status')).value.connected, false);
}));

test('disconnect during automatic login does not resurrect either persisted account', () => temporary(async directory => {
  const provider = providers(), store = await openConnectionStore(directory);
  await store.set('icloud', { ...apple, mapping: {} });
  await store.set('webuntis:oskar', untis);
  for (const [service, create, input] of [['icloud', createICloudApi, {}], ['webuntis', createWebUntisApi, { child: 'oskar' }]]) {
    provider.hold = provider.pause();
    const api = create({ connectionStore: store, fetchImpl: provider.fetch });
    const pending = api.reconnect();
    await request(api, service, '/disconnect', input);
    provider.unblock(); provider.hold = null; await pending;
    const status = (await request(api, service, '/status')).value;
    assert.equal(service === 'icloud' ? status.connected : status.accounts.oskar.connected, false);
  }
  const restored = await openConnectionStore(directory);
  assert.equal(restored.get('icloud'), null); assert.equal(restored.get('webuntis:oskar'), null);
}));

test('display recovery detects short server restarts and new frontend builds, retries failures and rejects login HTML', () => {
  const state = createRecoveryState(), first = { instance: 'server-1', build: 'build-1' };
  assert.equal(state.received(first), 'online'); assert.equal(state.received(first), 'online');
  assert.equal(state.received({ ...first, instance: 'server-2' }), 'reload');
  const updated = createRecoveryState(); updated.received(first);
  assert.equal(updated.received({ ...first, build: 'build-2' }), 'reload');
  const offline = createRecoveryState(); assert.equal(offline.failed(), 'offline'); assert.equal(offline.received(first), 'reload');
  assert.throws(() => offline.received('<html>Sign in</html>'));
});
