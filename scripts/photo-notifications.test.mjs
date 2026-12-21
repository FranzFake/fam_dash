import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm, realpath } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createPhotoNotifications, NOTIFY_PATH } from './photo-notifications.mjs';
import { createHaServer } from './ha-server.mjs';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==', 'base64');
const dataImage = 'data:image/png;base64,' + PNG.toString('base64');
const local = fileURLToPath(new URL('../.local/', import.meta.url));
function store() { const values = new Map(); return { get: key => structuredClone(values.get(key) || null), async set(key, value) { values.set(key, structuredClone(value)); } }; }
const close = async server => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); };
async function fixture(callback) {
  await mkdir(local, { recursive: true });
  const directory = await mkdtemp(path.join(local, 'photo-notification-test-'));
  const records = store(); let time = 100000, locked = false, fetcher = async () => { throw Error('Unexpected network request'); };
  const api = createPhotoNotifications({ connectionStore: records, mediaDirectory: directory, supervisorToken: 'fixture-supervisor-key', now: () => time, isLocked: () => locked, fetchImpl: (...args) => fetcher(...args), authorizeSettings(req) { if (req.headers['x-family-settings-token'] !== 'test-settings') throw Object.assign(Error('Settings locked'), { status: 401 }); } });
  const server = http.createServer(async (req, res) => { const url = new URL(req.url, 'http://localhost'); if (await api.accept(req, res, url) || await api(req, res, url)) return; res.writeHead(404); res.end(); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let key = '';
  const request = (route, init = {}) => fetch(origin + '/local/familie/api/notifications/' + route, { ...init, headers: { ...(init.method === 'POST' ? { origin, 'content-type': 'application/json' } : {}), 'x-family-settings-token': 'test-settings', ...init.headers } });
  const config = value => request('config', { method: 'POST', body: JSON.stringify(value) });
  const notify = (value = {}, init = {}) => fetch(origin + NOTIFY_PATH, { method: 'POST', ...init, headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json', ...init.headers }, body: JSON.stringify({ image: dataImage, ...value }) });
  const harness = { api, records, directory, origin, request, config, notify, setTime(value) { time = value; }, setLocked(value) { locked = value; }, setFetch(value) { fetcher = value; }, async rotate() { const result = await (await config({ action: 'rotate' })).json(); key = result.token; return key; } };
  try { await callback(harness); }
  finally { api.close(); await close(server); const checked = await realpath(directory); assert.equal(path.dirname(checked), await realpath(local)); assert.ok(path.basename(checked).startsWith('photo-notification-test-')); await rm(checked, { recursive: true }); }
}

test('photo endpoint requires its own key, only PIN-authorized configuration returns a newly generated key', () => fixture(async h => {
  assert.equal((await h.notify()).status, 401);
  assert.equal((await h.request('config', { headers: { 'x-family-settings-token': '' } })).status, 401);
  const key = await h.rotate(); assert.match(key, /^[a-f0-9]{64}$/);
  assert.ok(!JSON.stringify(h.records.get('photo-notifications')).includes(key));
  assert.ok(!JSON.stringify(await (await h.request('config')).json()).includes(key));
  assert.equal((await h.notify({}, { headers: { authorization: 'Bearer ' + randomBytes(32).toString('hex') } })).status, 401);
  assert.equal((await h.notify({}, { headers: { origin: 'https://foreign.example' } })).status, 403);
  assert.equal((await h.notify({}, { headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await h.config({ action: 'invalid' })).status, 400);
  assert.equal((await h.notify()).status, 202);
  await h.rotate();
  assert.equal((await h.notify({}, { headers: { authorization: 'Bearer ' + key } })).status, 401);
  await h.config({ action: 'disable' }); assert.equal((await h.notify()).status, 401);
}));

test('photo lifetime is authoritative, newer photos replace old ones and expired photos are removed', () => fixture(async h => {
  await h.rotate(); await h.config({ defaultDuration: 30 });
  const accepted = await (await h.notify({ title: 'Testfoto', message: '<b>Nur Text</b>' })).json();
  assert.equal(accepted.duration, 30); assert.equal(accepted.expiresAt, 130000);
  const first = await (await h.request('current')).json();
  assert.equal(first.notification.message, '<b>Nur Text</b>');
  assert.ok(!JSON.stringify(first).includes('base64')); assert.ok(!JSON.stringify(first).includes('bytes'));
  const image = await h.request('image/' + accepted.id); assert.equal(image.headers.get('content-type'), 'image/png'); assert.equal(image.headers.get('cache-control'), 'no-store'); assert.deepEqual(Buffer.from(await image.arrayBuffer()), PNG);
  h.setTime(110000); const second = await (await h.notify({ duration: 5 })).json();
  assert.notEqual(second.id, accepted.id); assert.equal(second.expiresAt, 115000);
  assert.equal((await h.request('image/' + accepted.id)).status, 404);
  h.setTime(115000); assert.equal((await (await h.request('current')).json()).notification, null); assert.equal((await h.request('image/' + second.id)).status, 404);
  assert.deepEqual(Object.keys(h.records.get('photo-notifications')).sort(), ['defaultDuration', 'tokenHash']);
  for (const duration of [-1, 0, 4, 3601, '20', 5.5]) assert.equal((await h.notify({ duration })).status, 400);
}));

test('read-only media photos and media-source paths work without making media or credentials public', () => fixture(async h => {
  await h.rotate(); await mkdir(path.join(h.directory, 'snapshots')); await writeFile(path.join(h.directory, 'snapshots/test.png'), PNG);
  assert.equal((await h.notify({ image: '/media/snapshots/test.png' })).status, 202);
  assert.equal((await h.notify({ image: 'media-source://media_source/local/snapshots/test.png' })).status, 202);
  for (const image of ['/media/../outside.png', '/media/%2e%2e/outside.png', '/media/\\outside.png', '/media/.private/image.png', 'https://other.example/photo.png', 'http://127.0.0.1/private']) assert.equal((await h.notify({ image })).status, 400);
  assert.equal((await h.notify({ image: '/media/missing.png' })).status, 422);
  await writeFile(path.join(h.directory, 'snapshots/text.png'), '<svg></svg>'); assert.equal((await h.notify({ image: '/media/snapshots/text.png' })).status, 400);
  assert.equal((await h.notify({ image: 'data:image/svg+xml;base64,PHN2Zz4=' })).status, 400);
  assert.equal((await h.notify({ image: 'data:image/png;base64,' + Buffer.alloc(8 * 1024 * 1024 + 1).toString('base64') })).status, 413);
}));

test('camera snapshots use the Supervisor token only on the fixed internal camera endpoint; remote images cannot redirect', () => fixture(async h => {
  await h.rotate(); let calls = 0;
  h.setFetch(async (url, options) => { calls++; assert.equal(url, 'http://supervisor/core/api/camera_proxy/camera.test'); assert.equal(options.headers.Authorization, 'Bearer fixture-supervisor-key'); assert.equal(options.redirect, 'manual'); return new Response(PNG); });
  assert.equal((await h.notify({ image: undefined, camera: 'camera.test' })).status, 202); assert.equal(calls, 1);
  assert.equal((await h.notify({ camera: 'camera.test' })).status, 400);
  h.setFetch(async (url, options) => { assert.equal(url, 'http://homeassistant:8123/local/snapshots/test.png'); assert.equal(options.headers.Authorization, undefined); return new Response(null, { status: 302, headers: { location: 'http://private.example/' } }); });
  assert.equal((await h.notify({ image: '/local/snapshots/test.png' })).status, 422);
}));

test('SSE broadcasts immediately to every browser; a display lock suppresses photos without bypassing its PIN', () => fixture(async h => {
  await h.rotate();
  const controllers = [], readers = [];
  try {
    for (let i = 0; i < 2; i++) {
      const controller = new AbortController(); controllers.push(controller);
      const response = await h.request('stream', { signal: controller.signal });
      assert.match(response.headers.get('content-type'), /text\/event-stream/);
      const reader = response.body.getReader(); readers.push(reader); const chunk = await reader.read(); assert.match(Buffer.from(chunk.value).toString(), /"notification":null/);
    }
    const accepted = await (await h.notify({ duration: 20 })).json();
    for (const reader of readers) { const result = await reader.read(); assert.match(Buffer.from(result.value).toString(), new RegExp(accepted.id)); }
    h.setLocked(true);
    assert.equal((await h.request('image/' + accepted.id)).status, 423);
    assert.equal((await h.request('config')).status, 423);
    for (const reader of readers) { const result = await reader.read(); assert.match(Buffer.from(result.value).toString(), /"notification":null/); }
    const pending = await h.notify(); assert.equal(pending.status, 202, 'An authenticated HA sender may send while the screen is locked');
    h.setLocked(false); const state = await (await h.request('current')).json(); assert.equal(state.notification.id, (await pending.json()).id);
  } finally { controllers.forEach(controller => controller.abort()); await Promise.allSettled(readers.map(reader => reader.cancel())); }
}));

test('direct port accepts only the authenticated notify endpoint without a browser session', async () => {
  const records = store();
  const root = fileURLToPath(new URL('../mockups/', import.meta.url));
  const server = await createHaServer({ root, connectionStore: records, supervisorToken: '' });
  const direct = server.createDirectServer(); await new Promise(resolve => direct.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + direct.address().port;
  try {
    assert.equal((await fetch(origin + NOTIFY_PATH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401);
    const key = randomBytes(32).toString('hex');
    const { createHash } = await import('node:crypto'); await records.set('photo-notifications', { tokenHash: createHash('sha256').update(key).digest('hex'), defaultDuration: 20 });
    const accepted = await fetch(origin + NOTIFY_PATH, { method: 'POST', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, body: JSON.stringify({ image: dataImage }) });
    assert.equal(accepted.status, 202);
    for (const route of ['/local/familie/api/notifications/current', '/local/familie/api/notifications/config', '/local/familie/api/settings']) {
      const response = await fetch(origin + route, { headers: { authorization: 'Bearer ' + key } }); assert.notEqual(response.status, 200, 'Notify key never grants app data access');
    }
  } finally { await close(direct); server.emit('close'); }
});
