import { createOrganizerClient } from './organizer-client.js';
import { organizerSnapshot } from './organizer-schema.js';
import { legacyOrganizer } from './organizer-migration.js';
import { calendarDemo } from './calendar.js';
import { timetableDemo } from './timetable.js';
import { upgradeOrganizer } from './organizer.js';
import { calendarPreferences } from './calendar-preferences.js';
import { householdColors } from './household-colors.js';
import { transitPreferences } from './transit.js';
import { nightDarkness } from './appearance-preferences.js';
import { createAppSettingsClient, settingsSnapshot } from './app-settings.js';
import { applyAppSettings, collectAppSettings, legacyAppSettings, validateAppSettings } from './app-settings-schema.js';
const KEY = 'family-dashboard:klar-proposals:v1';
const SHARED_KEY = 'family-dashboard:app-settings:v1';
export const UI_KEY = 'family-dashboard:klar-appearance:v1';
let available = true, contentSnapshot = null;
let originalBrowserData = null;
try { originalBrowserData = localStorage.getItem(KEY); } catch {}
const demo = () => ({ version: 1, events: calendarDemo(), notes: [
  { id: 'n1', title: 'Sportsachen mitnehmen', text: 'Oskars Fußballtasche steht an der Tür.\nTrinkflasche einpacken.', color: 'coral', important: true, animate: false },
  { id: 'n2', title: 'Elternabend am Mittwoch', text: '19:30 Uhr · Raum 104\nFragen zur Klassenfahrt notieren.', color: 'blue', important: false, animate: false },
  { id: 'n3', title: 'Für Samstag', text: 'Besuch bei Oma ab 14 Uhr.\nKuchen mitbringen.', color: 'yellow', important: false, animate: false }
], tasks: [ { id: 't1', title: 'Schulranzen packen', person: 'oskar', done: false }, { id: 't2', title: 'Pflanzen gießen', person: 'karl', done: false }, { id: 't3', title: 'Spülmaschine ausräumen', person: 'family', done: true } ], shopping: [ { id: 's1', title: 'Milch · 2 Packungen', done: false }, { id: 's2', title: 'Äpfel', done: false }, { id: 's3', title: 'Vollkornbrot', done: false } ], settings: { homeUrl: '', location: '', idle: 0, dim: 35 }, timetables: timetableDemo() });
function upgrade(d) {
  Object.assign(d.settings, calendarPreferences(d.settings));
  d.settings.householdColors = householdColors(d.settings.householdColors);
  d.settings.transit = transitPreferences(d.settings);
  d.settings.nightDarkness = nightDarkness(d.settings.nightDarkness);
  upgradeOrganizer(d);
  if (!d.schoolVersion) {
    for (const p of Object.values(d.timetables)) {
      const count = p.periods.filter(v => !v.break).length;
      if (count < 8) {
        let end = p.periods.at(-1).end;
        const advance = (t, n) => { const m = Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) + n; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
        p.periods.push({ label: 'Mittagspause', start: end, end: advance(end, 30), break: true }); end = advance(end, 30);
        for (let n = count + 1; n <= 8; n++) { p.periods.push({ label: String(n), start: end, end: advance(end, 45) }); end = advance(end, 50); p.lessons.push(Array.from({ length: 5 }, () => ({ subject: '', room: '', teacher: '' }))); }
      }
    }
    d.schoolVersion = 1;
  }
  return d;
}
function load() { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d?.version === 1 && ['events', 'notes', 'tasks', 'shopping'].every(k => Array.isArray(d[k])) && d.settings && d.timetables) return upgrade(d); } catch { available = false; } return upgrade(demo()); }
export const store = { data: load(), save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); return true; } catch { available = false; return false; } }, get persistent() { return available; } };
const defaults = upgrade(demo());
let cached = null, migrated = false, pendingLegacy = null;
try {
  const saved = JSON.parse(localStorage.getItem(SHARED_KEY));
  if (saved) { cached = settingsSnapshot(saved.snapshot); migrated = saved.migrated === true; pendingLegacy = saved.legacy ? validateAppSettings(saved.legacy) : null; }
} catch {}
let sharedValues = cached?.values || {}, legacy = {};
try { if (!migrated) legacy = pendingLegacy || legacyAppSettings(store.data,defaults); } catch {}
const baseline = collectAppSettings(defaults);
delete baseline.noteSettings;
baseline.timetables = structuredClone(defaults.timetables);
function applyShared() {
  // Missing central values always use the same app defaults, never stale browser values.
  applyAppSettings(store.data,baseline);
  if (!migrated) {
    const values = {...legacy};if (contentSnapshot) delete values.noteSettings;
    applyAppSettings(store.data,values);
  }
  const values = {...sharedValues};
  if (contentSnapshot) delete values.noteSettings;
  applyAppSettings(store.data,values);
}
function cacheShared(snapshot) {
  try { localStorage.setItem(SHARED_KEY,JSON.stringify({snapshot,migrated,...(!migrated ? {legacy} : {})})); } catch {}
}
function notifyShared(snapshot) {
  sharedValues = snapshot.values; applyShared(); store.save(); cacheShared(snapshot);
  window.dispatchEvent(new Event('family-settings'));
  window.dispatchEvent(new Event('family-data'));
}
export const appSettings = createAppSettingsClient({cached,onChange:notifyShared,onStatus:() => window.dispatchEvent(new Event('app-settings-status'))});
applyShared();
async function initializeShared() {
  const snapshot = await appSettings.initialize(legacy);
  migrated = true; sharedValues = snapshot.values; applyShared(); store.save(); cacheShared(snapshot);
}
try { await initializeShared(); } catch { /* Cached app settings remain usable; saving requires the backend. */ }
store.save();
window.addEventListener('storage', event => { if (event.key === KEY && event.newValue) { store.data = load(); applyShared(); applyContent(); window.dispatchEvent(new Event('family-data')); } });
let refreshing;
const refreshShared = () => {
  if (document.visibilityState === 'hidden' || refreshing) return;
  refreshing = (migrated ? appSettings.refresh() : initializeShared()).catch(() => {}).finally(() => { refreshing = null; });
  return refreshing;
};
setInterval(refreshShared,15000);
window.addEventListener('online',refreshShared);
document.addEventListener('visibilitychange',refreshShared);

// Notes, alerts, tasks and household history are owned by the app backend.
// Local storage is a read cache and a one-time migration source only.
const CONTENT_KEY = 'family-dashboard:organizer:v1';
let contentCache = null, contentMigrated = false, contentLegacy = null, migrationError = '';
try {
  const saved = JSON.parse(localStorage.getItem(CONTENT_KEY));
  if (saved) {contentCache = organizerSnapshot(saved.snapshot);contentMigrated = saved.migrated === true;contentLegacy = saved.legacy || null;}
} catch {}
if (!contentMigrated && !contentLegacy) {
  try {if (originalBrowserData && !localStorage.getItem(CONTENT_KEY + ':legacy-backup')) localStorage.setItem(CONTENT_KEY + ':legacy-backup',originalBrowserData);} catch {}
  try {
    let rewardData = null;
    try {rewardData = JSON.parse(localStorage.getItem('family-dashboard:rewards-mockups:v1'));} catch {}
    contentLegacy = legacyOrganizer(store.data,defaults,!!originalBrowserData,rewardData);
  } catch {migrationError = 'Vorhandene Browserdaten konnten nicht übernommen werden. Die lokale Sicherung bleibt erhalten.';}
}
function applyContent() {
  if (!contentSnapshot) return;
  store.data.notes = structuredClone(contentSnapshot.data.notes);
  store.data.tasks = structuredClone(contentSnapshot.data.tasks);
}
function cacheContent(snapshot) {
  try {localStorage.setItem(CONTENT_KEY,JSON.stringify({snapshot,migrated:contentMigrated,...(!contentMigrated ? {legacy:contentLegacy} : {})}));} catch {}
}
function contentChanged(snapshot) {
  contentSnapshot = snapshot;applyContent();store.save();cacheContent(snapshot);
  window.dispatchEvent(new Event('family-data'));window.dispatchEvent(new Event('family-rewards'));
  window.dispatchEvent(new Event('organizer-status'));
}
export const organizer = createOrganizerClient({cached:contentCache,onChange:contentChanged,onStatus:() => window.dispatchEvent(new Event('organizer-status'))});
async function initializeContent() {
  if (migrationError) throw Error(migrationError);
  const snapshot = await organizer.initialize(contentMigrated ? null : contentLegacy);
  contentMigrated = true;contentChanged(snapshot);
}
if (contentCache) {contentSnapshot = contentCache;applyContent();}
try {await initializeContent();} catch {
  if (!contentCache) {
    contentSnapshot = {apiVersion:1,revision:0,data:{...organizer.data,notes:(contentLegacy?.notes || []).map(n => ({...n,_version:1})),tasks:(contentLegacy?.tasks || []).map(t => ({...t,_version:1}))}};
    applyContent();cacheContent(contentSnapshot);
  }
}
let contentRefreshing;
const refreshContent = () => {
  if (document.visibilityState === 'hidden' || contentRefreshing) return;
  contentRefreshing = (contentMigrated ? organizer.refresh() : initializeContent()).catch(() => {}).finally(() => {contentRefreshing = null;});
  return contentRefreshing;
};
setInterval(refreshContent,5000);
window.addEventListener('online',refreshContent);
document.addEventListener('visibilitychange',refreshContent);

export const organizerStatus = () => ({available:organizer.available && contentMigrated,error:migrationError || organizer.error});
