import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createICloudApi } from './icloud-api.mjs';
import { appleUrl, createCalDav, calendarNetworkError, probeICloud } from './icloud-caldav.mjs';
import { expandResource, newCalendarEvent, changeCalendarEvent, validateEvent, parseCalendar } from './icloud-events.mjs';

const base = 'https://p01-caldav.icloud.com/123/calendars/';
const credentials = { username: 'example@icloud.com', password: 'abcd-efgh-ijkl-mnop' };
const calendar = body => 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Tests//DE\r\n' + body.trim().replaceAll('\n', '\r\n') + '\r\nEND:VCALENDAR\r\n';
const series = calendar(`BEGIN:VEVENT
UID:series-1
DTSTART;TZID=Europe/Berlin:20270105T090000
DTEND;TZID=Europe/Berlin:20270105T100000
RRULE:FREQ=WEEKLY;COUNT=3
SUMMARY:Familientermin
X-KEEP:unverändert
BEGIN:VALARM
TRIGGER:-PT15M
ACTION:DISPLAY
DESCRIPTION:Erinnerung
END:VALARM
END:VEVENT`);
const eventValue = { title: 'Neu & <wichtig>', startDate: '2027-01-06', endDate: '2027-01-06', startTime: '14:00', endTime: '15:00', allDay: false, location: 'Raum 1', description: 'Zeile 1\nZeile 2, Semikolon; Test' };
const escapeXml = value => value.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const ms = body => `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">${body}</d:multistatus>`;
const row = (href, properties) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${properties}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
function fixture({ readOnly = false, external = false, connectionStore = null, sharedObjects = null } = {}) {
  const calls = [], objects = sharedObjects || new Map([[base + 'a/series.ics', { ics: series, etag: '"v1"' }]]);
  let conflict = false, failReport = false, expired = false, loseWrite = false;
  const api = createICloudApi({ connectionStore, fetchImpl: async (url, options) => {
    calls.push({ url, ...options }); const method = options.method;
    const reply = (body, status = 207, etag) => new Response(body, { status, headers: etag ? { ETag: etag } : {} });
    if (method === 'PROPFIND') {
      if (url === 'https://caldav.icloud.com/') return reply(ms(row('/', `<d:current-user-principal><d:href>${external ? 'https://attacker.example/principal/' : 'https://p01-caldav.icloud.com/123/principal/'}</d:href></d:current-user-principal>`)));
      if (url.includes('/principal/')) return reply(ms(row(url, `<c:calendar-home-set><d:href>${base}</d:href></c:calendar-home-set>`)));
      return reply(ms(['a', 'b', 'c'].map((id, i) => row(base + id + '/', `<d:displayname>${['Familie &amp; Zuhause', 'Oskar', 'Karl'][i]}</d:displayname><d:resourcetype><d:collection/><c:calendar/></d:resourcetype><d:current-user-privilege-set><d:privilege><d:${readOnly ? 'read' : 'write'}/></d:privilege></d:current-user-privilege-set><c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set>`)).join('')));
    }
    if (method === 'REPORT') {
      if (expired) return reply('private authentication failure', 401);
      if (failReport) return reply('private upstream details', 503);
      return reply(ms([...objects.entries()].filter(([key]) => key.startsWith(url)).map(([key, object]) => row(key, `<d:getetag>${escapeXml(object.etag)}</d:getetag><c:calendar-data>${escapeXml(object.ics)}</c:calendar-data>`)).join('')));
    }
    const current = objects.get(url);
    if (method === 'GET') return current ? reply(current.ics, 200, current.etag) : reply('', 404);
    if (method === 'PUT') {
      if (conflict || (current && options.headers['If-Match'] !== current.etag) || (!current && options.headers['If-None-Match'] !== '*')) return reply('', 412);
      const etag = '"v' + (Number(current?.etag.match(/\d+/)?.[0] || 0) + 1) + '"'; objects.set(url, { ics: options.body, etag });
      if(loseWrite){loseWrite=false;throw Object.assign(Error('Lost response after write'),{code:'ETIMEDOUT'});}
      return reply(null, current ? 204 : 201, etag);
    }
    if (method === 'DELETE') { if (options.headers['If-Match'] !== current?.etag) return reply('', 412); objects.delete(url); return reply(null, 204); }
    throw Error('Unexpected mock request');
  } });
  return { api, calls, objects, conflict: () => conflict = true, fail: () => failReport = true, expire: () => expired = true, loseNextWrite:()=>loseWrite=true };
}
async function request(api, route, value, options = {}) {
  const req = Readable.from(value === undefined ? [] : [Buffer.from(JSON.stringify(value))]);
  req.method = value === undefined ? 'GET' : 'POST'; req.headers = { host: '127.0.0.1:3145', origin: 'http://127.0.0.1:3145', 'content-type': 'application/json', ...options.headers };
  const res = { writeHead(status, headers) { this.status = status; this.headers = headers; }, end(raw) { this.raw = raw; this.value = JSON.parse(raw); } };
  assert.equal(await api(req, res, new URL('/local/familie/api/icloud' + route, 'http://127.0.0.1:3145')), true);
  return res;
}
async function connect(api) {
  const result = await request(api, '/connect', credentials); assert.equal(result.status, 200, result.raw);
  const ids = result.value.calendars.map(c => c.id);
  const mapped = await request(api, '/mapping', { family: ids[0], oskar: ids[1], karl: ids[2] }); assert.equal(mapped.status, 200, mapped.raw);
  return result;
}
const range = '/events?from=2027-01-04&to=2027-01-11';

test('Network diagnostics distinguish blocked access, DNS, timeout and TLS without leaking request details', async () => {
  for (const [code, text] of [['EACCES','Netzwerkzugriff blockiert'],['ENOTFOUND','DNS'],['ETIMEDOUT','nicht rechtzeitig'],['SELF_SIGNED_CERT_IN_CHAIN','Zertifikatsprüfung']]) {
    const error = Object.assign(Error('secret URL and password'),{cause:{code}}), friendly = calendarNetworkError(error);
    assert.equal(friendly.status,502);assert.ok(friendly.message.includes(text));assert.ok(!friendly.message.includes('secret'));
  }
  await assert.rejects(createCalDav({...credentials,fetchImpl:async()=>{throw Object.assign(Error('fetch failed'),{cause:{code:'EACCES'}});}}).discover(),/Netzwerkzugriff blockiert/);
  const health = await probeICloud(async(url,options)=>{assert.equal(url,'https://caldav.icloud.com/');assert.equal(options.method,'PROPFIND');assert.equal(options.headers,undefined);return new Response(null,{status:401});});
  assert.equal(health.reachable,true);assert.equal(health.status,401);
});

test('CalDAV discovers three private calendars, validates mapping, bounds reads and caches the visible range', async () => {
  const { api, calls } = fixture(), connected = await connect(api);
  assert.equal(connected.value.calendars[0].name, 'Familie & Zuhause');
  assert.ok(connected.value.calendars.every(c => c.canCreate && c.canEdit && c.canDelete));
  const result = await request(api, range); assert.equal(result.status, 200, result.raw);
  assert.equal(result.value.events.length, 1); assert.equal(result.value.events[0].calendar, 'family'); assert.equal(result.value.events[0].time, '09:00');
  assert.equal(calls.filter(c => c.method === 'REPORT').length, 3);
  assert.ok(calls.filter(c => c.method === 'REPORT').every(c => c.body.includes('20270103T000000Z') && c.body.includes('20270111T000000Z')));
  const count = calls.length; await request(api, range); assert.equal(calls.length, count);
  for (const result of [connected, await request(api, '/status'), await request(api, range)]) {
    for (const secret of [credentials.username, credentials.password, Buffer.from(credentials.username + ':' + credentials.password).toString('base64'), 'p01-caldav', 'series-1']) assert.ok(!result.raw.includes(secret));
  }
  const id = connected.value.calendars[0].id;
  assert.equal((await request(api, '/mapping', { family: id, oskar: id, karl: id })).status, 400);
  assert.equal((await request(api, '/events?from=2027-01-01&to=2028-01-01')).status, 400);
  assert.equal((await request(api, '/events?from=2027-02-30&to=2027-03-05')).status, 400);
});

test('create, update and delete a nonrecurring event use correct calendar and conditional writes', async () => {
  const { api, calls, objects } = fixture(); await connect(api);
  assert.equal((await request(api, '/events/create', { calendar: 'oskar', event: eventValue })).status, 201);
  const created = calls.find(c => c.method === 'PUT'); assert.ok(created.url.startsWith(base + 'b/')); assert.equal(created.headers['If-None-Match'], '*');
  let event = (await request(api, range)).value.events.find(e => e.calendar === 'oskar');
  assert.equal(event.title, eventValue.title); assert.equal(event.description, eventValue.description);
  assert.equal((await request(api, '/events/update', { id: event.id, version: event.version, event: { ...eventValue, title: 'Geändert' } })).status, 200);
  event = (await request(api, range)).value.events.find(e => e.calendar === 'oskar'); assert.equal(event.title, 'Geändert');
  assert.equal((await request(api, '/events/delete', { id: event.id, version: event.version })).status, 200);
  assert.equal(objects.size, 1); assert.equal((await request(api, range)).value.events.filter(e => e.calendar === 'oskar').length, 0);
});

test('editing and deleting one recurring occurrence preserves the series, custom fields and reminders', async () => {
  const { api, objects } = fixture(); await connect(api);
  let event = (await request(api, range)).value.events[0];
  let response = await request(api, '/events/update', { id: event.id, version: event.version, event: { ...eventValue, title: 'Nur dieser Termin', startDate: '2027-01-05', endDate: '2027-01-05' } }); assert.equal(response.status, 200, response.raw);
  let ics = objects.get(base + 'a/series.ics').ics;
  assert.ok(ics.includes('RRULE:FREQ=WEEKLY;COUNT=3')); assert.ok(ics.includes('X-KEEP:unverändert')); assert.ok(ics.includes('BEGIN:VALARM'));
  const all = expandResource({ ics }, '2027-01-01', '2027-02-01');
  assert.deepEqual(all.map(e => e.title), ['Nur dieser Termin', 'Familientermin', 'Familientermin']);
  event = (await request(api, range)).value.events[0];
  response = await request(api, '/events/delete', { id: event.id, version: event.version }); assert.equal(response.status, 200, response.raw);
  ics = objects.get(base + 'a/series.ics').ics;
  assert.ok(ics.includes('STATUS:CANCELLED'));
  assert.equal(expandResource({ ics }, '2027-01-01', '2027-02-01').length, 2);
});

test('conflicts before and during saving never overwrite remote changes', async () => {
  const { api, objects, calls, conflict } = fixture(); await connect(api);
  const event = (await request(api, range)).value.events[0];
  objects.get(base + 'a/series.ics').etag = '"remote-new"';
  assert.equal((await request(api, '/events/update', { id: event.id, version: event.version, event: eventValue })).status, 409);
  assert.equal(calls.filter(c => c.method === 'PUT').length, 0);
  objects.get(base + 'a/series.ics').etag = event.version; conflict();
  assert.equal((await request(api, '/events/update', { id: event.id, version: event.version, event: eventValue })).status, 409);
  assert.equal(objects.get(base + 'a/series.ics').ics, series);
});

test('read-only calendars reject writes and invitations stay in iCloud', async () => {
  const { api, calls } = fixture({ readOnly: true }); await connect(api);
  assert.equal((await request(api, '/events/create', { calendar: 'family', event: eventValue })).status, 403);
  const event = (await request(api, range)).value.events[0]; assert.equal(event.readOnly, true);
  assert.equal((await request(api, '/events/delete', { id: event.id, version: event.version })).status, 403);
  assert.ok(!calls.some(c => ['PUT', 'DELETE'].includes(c.method)));
  const invited = series.replace('SUMMARY:Familientermin', 'SUMMARY:Familientermin\r\nATTENDEE:mailto:other@example.com');
  const instance = expandResource({ ics: invited }, '2027-01-04', '2027-01-11')[0]; assert.equal(instance.invitation, true);
  assert.throws(() => changeCalendarEvent(invited, instance, eventValue), /Einladungen/);
});

test('untrusted origins, oversized bodies and non-Apple destinations are rejected without leaking details', async () => {
  for (const value of ['http://caldav.icloud.com/', 'https://127.0.0.1/', 'https://caldav.icloud.com.evil.example/', 'https://caldav.icloud.com@evil.example/', 'https://p01-caldav.icloud.com:444/']) assert.throws(() => appleUrl(value));
  const { api, calls, fail } = fixture();
  assert.equal((await request(api, '/connect', credentials, { headers: { origin: 'https://other.example' } })).status, 403);
  assert.equal((await request(api, '/connect', { ...credentials, password: 'x'.repeat(33000) })).status, 413);
  assert.equal(calls.length, 0);
  const external = fixture({ external: true }); assert.equal((await request(external.api, '/connect', credentials)).status, 502); assert.equal(external.calls.length, 1);
  await connect(api); fail(); const response = await request(api, range); assert.equal(response.status, 502); assert.ok(!response.raw.includes('private upstream'));
});

test('all-day and overnight events use Berlin dates and exclusive day ends', () => {
  const day = newCalendarEvent({ ...eventValue, allDay: true, startDate: '2027-01-06', endDate: '2027-01-08' });
  const events = expandResource({ ics: day }, '2027-01-01', '2027-01-11');
  assert.deepEqual(events.map(e => e.date), ['2027-01-06', '2027-01-07']); assert.ok(events.every(e => e.allDay && e.time === '00:00' && e.end === '24:00'));
  const night = newCalendarEvent({ ...eventValue, startDate: '2027-01-07', endDate: '2027-01-08', startTime: '23:30', endTime: '02:00' });
  assert.deepEqual(expandResource({ ics: night }, '2027-01-07', '2027-01-09').map(e => [e.date, e.time, e.end]), [['2027-01-07', '23:30', '24:00'], ['2027-01-08', '00:00', '02:00']]);
});

test('recurrence retains local wall time across DST and honors exceptions', () => {
  const ics = series.replaceAll('20270105', '20270323').replace('COUNT=3', 'COUNT=4').replace('SUMMARY:Familientermin', 'EXDATE;TZID=Europe/Berlin:20270406T090000\r\nSUMMARY:Familientermin');
  const events = expandResource({ ics }, '2027-03-20', '2027-04-20');
  assert.deepEqual(events.map(e => [e.date, e.time]), [['2027-03-23', '09:00'], ['2027-03-30', '09:00'], ['2027-04-13', '09:00']]);
  assert.throws(() => validateEvent({ ...eventValue, startDate: '2027-03-28', endDate: '2027-03-28', startTime: '02:30', endTime: '04:00' }), /Zeitumstellung/);
  assert.throws(() => validateEvent({ ...eventValue, endTime: '13:00' }), /Ende/);
  assert.equal(parseCalendar(newCalendarEvent(eventValue)).getFirstSubcomponent('vevent').getFirstPropertyValue('summary'), eventValue.title);
});

test('last-day rules with a day candidate list yield one occurrence per month, including leap years and count limits', () => {
  const source = (rule, properties = '') => calendar(`BEGIN:VEVENT\nUID:month-end-fixture\nDTSTART;TZID=Europe/Berlin:20271231T210000\nDTEND;TZID=Europe/Berlin:20271231T211500\nRRULE:${rule}\n${properties}SUMMARY:Prueftermin\nEND:VEVENT`);
  const rule = 'FREQ=MONTHLY;BYMONTHDAY=28,29,30,31;BYSETPOS=-1';
  const ics = source(rule + ';COUNT=4');
  const events = expandResource({ ics }, '2027-12-28', '2028-05-01');
  assert.deepEqual(events.map(event => [event.date, event.time, event.end]), [
    ['2027-12-31', '21:00', '21:15'], ['2028-01-31', '21:00', '21:15'], ['2028-02-29', '21:00', '21:15'], ['2028-03-31', '21:00', '21:15']
  ]);
  assert.equal(ics, source(rule + ';COUNT=4'), 'Source data remains unchanged');
  assert.deepEqual(events[0].originalComponent.getFirstPropertyValue('rrule').toJSON(), parseCalendar(ics).getFirstSubcomponent('vevent').getFirstPropertyValue('rrule').toJSON());
  const normalFebruary = source(rule.replace('MONTHLY', 'YEARLY') + ';BYMONTH=2').replaceAll('20271231', '20270228');
  assert.deepEqual(expandResource({ ics: normalFebruary }, '2027-02-01', '2027-03-01').map(e => e.date), ['2027-02-28']);
  const until = source(rule + ';UNTIL=20280228T225959Z');
  assert.deepEqual(expandResource({ ics: until }, '2027-12-01', '2028-04-01').map(e => e.date), ['2027-12-31', '2028-01-31']);
});

test('annual month-end selectors retain explicit extra dates, exclusions and moved or cancelled exceptions', () => {
  const master = properties => `BEGIN:VEVENT\nUID:annual-end-fixture\nDTSTART;TZID=Europe/Berlin:20201231T210000\nDTEND;TZID=Europe/Berlin:20201231T211500\nRRULE:FREQ=YEARLY;BYMONTH=12;BYMONTHDAY=28,29,30,31;BYSETPOS=-1\n${properties}SUMMARY:Prueftermin\nEND:VEVENT`;
  const range = ['2027-12-28', '2028-01-04'];
  assert.deepEqual(expandResource({ ics: calendar(master('')) }, ...range).map(e => e.date), ['2027-12-31']);
  assert.deepEqual(expandResource({ ics: calendar(master('RDATE;TZID=Europe/Berlin:20271228T210000\n')) }, ...range).map(e => e.date), ['2027-12-28', '2027-12-31']);
  assert.equal(expandResource({ ics: calendar(master('EXDATE;TZID=Europe/Berlin:20271231T210000\n')) }, ...range).length, 0);
  const exception = status => `\nBEGIN:VEVENT\nUID:annual-end-fixture\nRECURRENCE-ID;TZID=Europe/Berlin:20271231T210000\nDTSTART;TZID=Europe/Berlin:20271230T200000\nDTEND;TZID=Europe/Berlin:20271230T201500\n${status}SUMMARY:Pruefausnahme\nEND:VEVENT`;
  const moved = expandResource({ ics: calendar(master('') + exception('')) }, ...range);
  assert.deepEqual(moved.map(e => [e.date, e.time, e.recurrence]), [['2027-12-30', '20:00', '2027-12-31T21:00:00']]);
  assert.equal(expandResource({ ics: calendar(master('') + exception('STATUS:CANCELLED\n')) }, ...range).length, 0);
  const allDays = master('').replace('28,29,30,31', Array.from({ length: 31 }, (_, i) => i + 1).join(','));
  assert.deepEqual(expandResource({ ics: calendar(allDays) }, ...range).map(e => e.date), ['2027-12-31']);
  const actualFour = master('').replace(';BYSETPOS=-1', '');
  assert.equal(expandResource({ ics: calendar(actualFour) }, ...range).length, 4, 'A real rule for four days must remain four events');
});

test('disconnect removes access; simultaneous reads share the same bounded request', async () => {
  const { api, calls } = fixture(); await connect(api);
  const result = await Promise.all([request(api, range), request(api, range)]); assert.ok(result.every(r => r.status === 200)); assert.equal(calls.filter(c => c.method === 'REPORT').length, 3);
  await request(api, '/disconnect', {}); assert.equal((await request(api, '/status')).value.connected, false); assert.equal((await request(api, range)).status, 401);
});

test('revoked credentials invalidate the session and allow a new login without exposing upstream details', async () => {
  const { api, expire } = fixture(); await connect(api); expire();
  const response = await request(api, range); assert.equal(response.status, 401); assert.ok(!response.raw.includes('private authentication'));
  const status = (await request(api, '/status')).value;
  assert.equal(status.connected, false); assert.equal(status.configured, false);
});

const wasteInput=(overrides={})=>({owner:'fixture-installation',from:'2027-01-04',to:'2027-03-06',retainBins:[],events:[{key:'rest-2027-01-06',bin:'rest',event:{title:'Restmülltonne rausstellen',startDate:'2027-01-05',endDate:'2027-01-05',startTime:'20:00',endTime:'20:15',allDay:false,location:'',description:'Automatic fixture reminder'}}],...overrides});
test('automatic waste reminders use stable iCloud identities, preserve other events and update without duplicates',async()=>{
  const {api,calls,objects}=fixture();await connect(api);
  const first=await api.syncWasteCalendar(wasteInput());assert.equal(first.created,1);assert.equal(objects.size,2);
  const writes=()=>calls.filter(call=>['PUT','DELETE'].includes(call.method));
  assert.ok(writes().every(call=>call.url.startsWith(base+'a/')));
  const created=writes()[0],uid=parseCalendar(created.body).getFirstSubcomponent('vevent').getFirstPropertyValue('uid');
  await api.syncWasteCalendar(wasteInput());assert.equal(writes().length,1);
  const changed=wasteInput();Object.assign(changed.events[0].event,{startTime:'21:10',endTime:'21:40',title:'Neue Erinnerung'});
  assert.equal((await api.syncWasteCalendar(changed)).updated,1);assert.equal(objects.size,2);
  assert.equal(parseCalendar(objects.get(created.url).ics).getFirstSubcomponent('vevent').getFirstPropertyValue('uid'),uid);
  let events=(await request(api,range)).value.events;const managed=events.find(event=>event.managedBy==='waste');
  assert.equal(managed.title,'Neue Erinnerung');assert.equal(managed.readOnly,true);assert.equal(managed.canDelete,false);
  assert.equal((await request(api,'/events/delete',{id:managed.id,version:managed.version})).status,403);
  assert.equal(objects.get(base+'a/series.ics').ics,series);
  await api.syncWasteCalendar(wasteInput({events:[],retainBins:['rest']}));assert.equal(objects.size,2);
  assert.equal((await api.syncWasteCalendar(wasteInput({events:[]}))).removed,1);assert.equal(objects.size,1);
});

test('shifted waste collections remove only their former generated reminder and preserve past reminders',async()=>{
  const {api,objects}=fixture();await connect(api);await api.syncWasteCalendar(wasteInput());
  const changed=wasteInput();changed.events[0].key='rest-2027-01-07';changed.events[0].event.startDate=changed.events[0].event.endDate='2027-01-06';
  const result=await api.syncWasteCalendar(changed);assert.equal(result.created,1);assert.equal(result.removed,1);assert.equal(objects.size,2);
  await api.syncWasteCalendar(wasteInput({from:'2027-01-07',events:[]}));assert.equal(objects.size,2,'Past reminders must remain');
  await api.syncWasteCalendar(wasteInput({owner:'different-installation',events:[]}));assert.equal(objects.size,2,'Only this installation owns its reminders');
  const old=[...objects.entries()].find(([url])=>url.includes('fd-waste-'));
  const rescheduled=wasteInput({from:'2027-01-07'});rescheduled.events[0].key='rest-2027-01-07';rescheduled.events[0].event.startDate=rescheduled.events[0].event.endDate='2027-01-07';
  await api.syncWasteCalendar(rescheduled);assert.equal(objects.get(old[0]).ics,old[1].ics,'Changing the schedule must not move an already past reminder');
});

test('waste sync honors read-only calendars, config races and conditional writes',async()=>{
  const readOnly=fixture({readOnly:true});await connect(readOnly.api);
  await assert.rejects(readOnly.api.syncWasteCalendar(wasteInput()),error=>error.status===403);
  assert.ok(!readOnly.calls.some(call=>['PUT','DELETE'].includes(call.method)));
  const f=fixture();await connect(f.api);
  await assert.rejects(f.api.syncWasteCalendar(wasteInput({isCurrent:()=>false})),error=>error.status===409);
  assert.equal(f.objects.size,1);
  await f.api.syncWasteCalendar(wasteInput());
  f.conflict();const changed=wasteInput();changed.events[0].event.title='Conflict fixture';
  await assert.rejects(f.api.syncWasteCalendar(changed),error=>error.status===409);
  assert.equal(f.objects.size,2);
});

test('automatic waste reminders recover from a lost write response and a server restart without duplication',async()=>{
  const records=new Map(),connectionStore={get:key=>structuredClone(records.get(key)||null),set:async(key,value)=>records.set(key,structuredClone(value)),delete:async key=>records.delete(key)};
  const first=fixture({connectionStore});await connect(first.api);first.loseNextWrite();
  await assert.rejects(first.api.syncWasteCalendar(wasteInput()),error=>error.status===502);assert.equal(first.objects.size,2);
  await first.api.syncWasteCalendar(wasteInput());assert.equal(first.calls.filter(call=>call.method==='PUT').length,1);
  const second=fixture({connectionStore,sharedObjects:first.objects});await second.api.reconnect();
  const result=await second.api.syncWasteCalendar(wasteInput());assert.equal(result.created,0);assert.equal(result.updated,0);assert.equal(second.objects.size,2);
  assert.equal(second.calls.filter(call=>['PUT','DELETE'].includes(call.method)).length,0);
});
