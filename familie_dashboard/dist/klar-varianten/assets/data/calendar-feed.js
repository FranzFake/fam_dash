import { icloud } from './icloud.js';
import { refreshICloudStatus } from '../icloud-connection.js';
import { wasICloudConfigured, rememberICloudConfigured as remember } from './icloud-history.js';
import { calendarSubscriptions } from './calendar-subscriptions.js';
let remote = [], attempted = '', sequence = 0, getRange;
let subscriptionEvents = [], subscriptionRange = '', subscriptionRequest = null;
const state = { status: null, loading: false, error: '', updatedAt: null, subscriptions: [], subscriptionError: '' };
const notify = () => window.dispatchEvent(new Event('calendar-feed'));

function loadSubscriptions(from, to, refresh = false) {
  const key = from + '/' + to;
  if (subscriptionRange === key && (!refresh || subscriptionRequest)) return subscriptionRequest;
  if (subscriptionRange !== key) subscriptionEvents = [];
  subscriptionRange = key;
  const request = calendarSubscriptions.events(from, to).then(result => {
    if (subscriptionRequest !== request) return;
    const changed = state.subscriptionError || JSON.stringify(result) !== JSON.stringify({
      subscriptions: state.subscriptions, events: subscriptionEvents
    });
    subscriptionEvents = result.events;
    state.subscriptions = result.subscriptions;
    state.subscriptionError = '';
    if (changed) notify();
  }).catch(() => {
    if (subscriptionRequest !== request || !state.subscriptions.length || state.subscriptionError) return;
    state.subscriptionError = 'Kalender-Abos konnten gerade nicht geladen werden.';
    notify();
  }).finally(() => {
    if (subscriptionRequest === request) subscriptionRequest = null;
  });
  subscriptionRequest = request;
  return request;
}

export const calendarFeed = {
  state,
  get usingICloud() { return !!state.status?.configured || !!state.status?.saved || wasICloudConfigured(); },
  events: () => [...remote, ...subscriptionEvents],
  async load(from, to, refresh = false) {
    void loadSubscriptions(from, to, refresh);
    if (!state.status?.configured || !state.status.connected) return;
    const key = from + '/' + to;
    if (attempted === key && !refresh) return;
    const request = ++sequence;
    if (attempted !== key) remote = [];
    attempted = key; state.loading = true; state.error = ''; notify();
    try { const result = await icloud.events(from, to, refresh); if (request !== sequence) return; remote = result.events; state.updatedAt = result.updatedAt; }
    catch (error) {
      if (request === sequence) state.error = error.message;
      if (error.status === 401) { const current = await refreshICloudStatus(); if (request === sequence) state.status = current; }
    }
    finally { if (request === sequence) { state.loading = false; notify(); } }
  },
  async init(range) {
    getRange = range;
    calendarSubscriptions.onChange(async () => {
      await subscriptionRequest;
      void loadSubscriptions(...getRange(), true);
    });
    state.status = await refreshICloudStatus();
    if (state.status?.configured) remember(true);
    else if (state.status?.saved && !state.status.loginRequired) state.error = 'iCloud wird automatisch wieder verbunden …';
    else if (wasICloudConfigured()) state.error = 'iCloud ist nicht verbunden. Bitte die Anmeldung in den Einstellungen prüfen.';
    notify();
    window.addEventListener('icloud-connection', event => {
      sequence++; state.status = event.detail; state.error = ''; state.updatedAt = null; state.loading = false; remote = []; attempted = '';
      remember(!!event.detail?.configured); notify();
    });
    window.addEventListener('icloud-events-changed', () => { if (getRange) calendarFeed.load(...getRange(), true); });
    setInterval(() => { if (document.visibilityState === 'visible' && !document.querySelector('dialog[open]') && getRange) calendarFeed.load(...getRange(), true); }, 5 * 60000);
    setInterval(async () => {
      if (document.visibilityState !== 'visible' || state.status?.connected && state.status?.configured) return;
      const previous = state.status;
      state.status = await refreshICloudStatus();
      if (state.status?.saved || state.status?.configured) remember(true);
      if (state.status?.configured && state.status?.connected) { state.error = ''; attempted = ''; if (getRange) await calendarFeed.load(...getRange(), true); }
      else if (state.status?.saved) state.error = state.status.loginRequired ? 'iCloud-Anmeldung in den Einstellungen prüfen.' : 'iCloud wird automatisch wieder verbunden …';
      if (JSON.stringify(previous) !== JSON.stringify(state.status)) notify();
    }, 15000);
  }
};
