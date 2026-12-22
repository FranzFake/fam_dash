import { randomUUID } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { validDate } from './icloud-events.mjs';
import { downloadCalendar, subscriptionUrl } from './calendar-subscription-download.mjs';
import { normalizeCalendarColor } from '../mockups/klar-varianten/assets/data/calendar-colors.js';

const prefix = '/local/familie/api/calendar-subscriptions';
const key = 'calendar-subscriptions';
const maxSubscriptions = 6;
const berlin = {
  name: 'Schulferien Berlin',
  url: 'https://www.feiertage-deutschland.de/kalender-download/ics/schulferien-berlin.ics'
};
const error = (message, status = 400) => Object.assign(Error(message), { status });
const json = (res, status, value) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(value));
};
const summary = ({ id, name, color, checkedAt, error: message }) => ({ id, name, color: normalizeCalendarColor(color), checkedAt, error: message });

async function readAction(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) throw error('Anfrage zu groß.', 413);
    chunks.push(chunk);
  }
  let value;
  try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw error('Ungültige Anfrage.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw error('Ungültige Anfrage.');
  return value;
}

async function parseCalendars(sources, from, to) {
  if (!sources.length) return [];
  const job = new Worker(new URL('./calendar-subscription-parser.mjs', import.meta.url), {
    execArgv: [],
    workerData: { sources, from, to },
    resourceLimits: { maxOldGenerationSizeMb: 64 }
  });
  const failure = () => error('Kalenderdaten konnten nicht rechtzeitig verarbeitet werden.', 422);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(failure());
      void job.terminate();
    }, 3500);
    job.once('message', result => { clearTimeout(timer); resolve(result); });
    job.once('error', () => { clearTimeout(timer); reject(failure()); });
    job.once('exit', () => { clearTimeout(timer); reject(failure()); });
  });
}

export function createCalendarSubscriptionsApi({ connectionStore, authorizeSettings, now = Date.now } = {}) {
  const current = () => connectionStore.get(key) || [];
  const views = new Map(), downloads = new Map();
  let queue = Promise.resolve(), refreshing = null, pendingViews = 0;
  const save = change => {
    const task = queue.then(async () => {
      const records = current();
      if (!change(records)) return;
      await connectionStore.set(key, records);
      views.clear();
    });
    queue = task.catch(() => {});
    return task;
  };
  const settings = () => {
    const records = current();
    return { canAdd: records.length < maxSubscriptions, hasBerlin: records.some(item => item.url === berlin.url), subscriptions: records.map(summary) };
  };

  function fetchCalendar(url) {
    if (downloads.has(url)) return downloads.get(url);
    if (downloads.size >= maxSubscriptions) throw error('Kalender werden gerade geladen. Bitte gleich erneut versuchen.', 503);
    const task = (async () => {
      let ics;
      try { ics = await downloadCalendar(url); }
      catch { throw error('Der Kalenderanbieter ist nicht erreichbar oder liefert keine lesbare ICS-Datei.', 502); }
      const today = now();
      const from = new Date(today).toISOString().slice(0, 10);
      const to = new Date(today + 86400000).toISOString().slice(0, 10);
      const [result] = await parseCalendars([{ id: 'validate', ics }], from, to);
      if (result.error) throw error(result.error, 422);
      return ics;
    })().finally(() => downloads.delete(url));
    downloads.set(url, task);
    return task;
  }

  function refresh() {
    if (!connectionStore || refreshing) return refreshing;
    let records;
    try { records = current(); } catch { return; }
    const due = records.filter(item => now() - item.attemptedAt >= (item.error ? 15 * 60000 : 6 * 3600000));
    if (!due.length) return;
    refreshing = Promise.all(due.map(async item => {
      const attemptedAt = now();
      try {
        const ics = await fetchCalendar(item.url);
        return { id: item.id, ics, checkedAt: new Date(now()).toISOString(), attemptedAt, error: '' };
      } catch (caught) {
        return { id: item.id, attemptedAt, error: caught.status ? caught.message : 'Der Kalender konnte nicht aktualisiert werden.' };
      }
    })).then(updates => save(records => {
      for (const item of records) {
        const update = updates.find(entry => entry.id === item.id);
        if (update) Object.assign(item, update);
      }
      return records.some(item => updates.some(update => update.id === item.id));
    })).catch(() => {}).finally(() => { refreshing = null; });
    return refreshing;
  }

  async function visibleEvents(from, to) {
    if (!validDate(from) || !validDate(to) || to <= from || Date.parse(to) - Date.parse(from) > 42 * 86400000) {
      throw error('Bitte einen Kalenderzeitraum von höchstens 42 Tagen wählen.');
    }
    const range = from + '/' + to;
    if (views.has(range)) return views.get(range);
    if (pendingViews >= 3) throw error('Kalenderdaten werden gerade geladen. Bitte erneut versuchen.', 503);
    const records = current();
    pendingViews++;
    const task = parseCalendars(records.map(({ id, ics }) => ({ id, ics })), from, to).then(results => {
      const subscriptions = records.map(item => {
        const result = results.find(entry => entry.id === item.id);
        return { ...summary(item), error: result?.error || item.error };
      });
      const events = results.flatMap(result => (result.events || []).map(event => ({
        ...event, source: 'subscription', readOnly: true, calendar: 'ics-' + result.id
      })));
      return { subscriptions, events };
    }).catch(caught => {
      if (views.get(range) === task) views.delete(range);
      throw caught;
    }).finally(() => { pendingViews--; });
    if (views.size >= 12) views.delete(views.keys().next().value);
    views.set(range, task);
    return task;
  }

  async function handle(req, res, url) {
    const isSettings = url.pathname === prefix + '/settings';
    if (!isSettings && url.pathname !== prefix) return false;
    try {
      if (!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host || '') || ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) {
        throw error('Nur über die App verfügbar.', 403);
      }
      if (req.method !== 'GET' && !(isSettings && req.method === 'POST')) throw error('Methode nicht erlaubt.', 405);
      if (req.method === 'POST' && (req.headers.origin !== 'http://' + req.headers.host ||
          !/^application\/json(?:;|$)/i.test(req.headers['content-type'] || ''))) throw error('Anfrage aus fremdem Ursprung abgelehnt.', 403);
      if (!connectionStore) throw error('Zentraler App-Speicher nicht erreichbar.', 503);
      if (!isSettings) {
        json(res, 200, await visibleEvents(url.searchParams.get('from'), url.searchParams.get('to')));
        return true;
      }
      authorizeSettings(req);
      if (req.method === 'POST') {
        const input = await readAction(req);
        if (input.action === 'set-color') {
          const color = input.color === '' ? '' : normalizeCalendarColor(input.color);
          if (!color && input.color !== '') throw error('Bitte eine gültige Kalenderfarbe wählen.');
          await save(records => {
            authorizeSettings(req);
            const item = records.find(entry => entry.id === input.id);
            if (!item) throw error('Dieses Kalender-Abo gibt es nicht mehr.', 404);
            if (normalizeCalendarColor(item.color) === color) return false;
            item.color = color;
            return true;
          });
        } else if (input.action === 'remove') {
          await save(records => {
            authorizeSettings(req);
            const index = records.findIndex(item => item.id === input.id);
            if (index === -1) return false;
            records.splice(index, 1);
            return true;
          });
        } else {
          if (!['berlin', 'add'].includes(input.action)) throw error('Ungültige Aktion.');
          const details = input.action === 'berlin' ? berlin : input;
          const name = typeof details.name === 'string' ? details.name.trim() : '';
          if (!name || name.length > 80) throw error('Bitte einen Kalendernamen mit höchstens 80 Zeichen eingeben.');
          const address = subscriptionUrl(details.url).href;
          const checkAvailable = records => {
            if (records.some(item => item.url === address)) throw error('Dieser Kalender ist schon abonniert.', 409);
            if (records.length >= maxSubscriptions) throw error('Es können bis zu sechs Kalender abonniert werden.', 409);
          };
          checkAvailable(current());
          const ics = await fetchCalendar(address);
          await save(records => {
            authorizeSettings(req);
            checkAvailable(records);
            records.push({ id: randomUUID(), name, url: address, ics, checkedAt: new Date(now()).toISOString(), attemptedAt: now(), error: '' });
            return true;
          });
        }
      }
      json(res, 200, settings());
    } catch (caught) {
      json(res, caught.status || 503, { error: caught.status ? caught.message : 'Kalender-Abos konnten nicht geladen oder gespeichert werden.' });
    }
    return true;
  }
  handle.reconnect = refresh;
  return handle;
}
