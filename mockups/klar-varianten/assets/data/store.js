import { createOrganizerClient } from './organizer-client.js';
import { emptyOrganizer } from './organizer-schema.js';
import { timetableDemo } from './timetable.js';
import { upgradeOrganizer } from './organizer.js';
import { calendarPreferences } from './calendar-preferences.js';
import { householdColors } from './household-colors.js';
import { transitPreferences } from './transit.js';
import { nightAppearance } from './appearance-preferences.js';
import { subjectColors } from './subject-colors.js';
import { webUntisNoticeSettings } from './webuntis-notice-settings.js';
import { createAppSettingsClient, settingsSnapshot } from './app-settings.js';
import { applyAppSettings, collectAppSettings, legacyAppSettings, validateAppSettings } from './app-settings-schema.js';
import { isMobilePage } from './api-path.js';
const mobile = isMobilePage();
// Only wall pages have a display lock. Server-side consumers have no document.
if (!mobile && typeof document !== 'undefined' && document.documentElement) await import('../display-lock.js');
const KEY = 'family-dashboard:klar-proposals:v1' + (mobile ? ':iphone' : '');
const SHARED_KEY = 'family-dashboard:app-settings:v1' + (mobile ? ':iphone' : '');
export const UI_KEY = 'family-dashboard:klar-appearance:v1';
let available = true, contentSnapshot = null;
const demo = () => ({ version:1,events:[],notes:[],tasks:[],shopping:[],settings:{homeUrl:'',location:'',idle:0,dim:35},timetables:timetableDemo() });
function upgrade(d) {
  Object.assign(d.settings, calendarPreferences(d.settings));
  d.settings.householdColors = householdColors(d.settings.householdColors);
  d.settings.transit = transitPreferences(d.settings);
  Object.assign(d.settings, nightAppearance(d.settings));
  if (!Array.isArray(d.settings.timetableSubjects)) d.settings.timetableSubjects = [];
  d.settings.subjectColors = subjectColors(d.settings.subjectColors);
  d.settings.webuntisNotice = webUntisNoticeSettings(d.settings.webuntisNotice);
  upgradeOrganizer(d);
  if (!d.schoolVersion) {
    for (const p of Object.values(d.timetables)) {
      if (p.manualConfigured) continue;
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
function load() { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d?.version === 1 && d.settings && d.timetables) return upgrade({...d,events:[],notes:[],tasks:[],shopping:[],categories:emptyOrganizer().data.categories,organizerVersion:1}); } catch { available = false; } return upgrade(demo()); }
export const store = { data: load(), save() {
  // This cache contains presentation/settings only. Content has no local write path.
  applyContent();
  try { const {version,schoolVersion,organizerVersion,settings,timetables,preferences} = this.data;localStorage.setItem(KEY,JSON.stringify({version,schoolVersion,organizerVersion,settings,timetables,preferences}));return true; } catch {available = false;return false;}
}, get persistent() { return available; } };
const defaults = upgrade(demo());
let cached = null, migrated = mobile, pendingLegacy = null;
try {
  const saved = JSON.parse(localStorage.getItem(SHARED_KEY));
  if (saved) { cached = settingsSnapshot(saved.snapshot); migrated = mobile || saved.migrated === true; pendingLegacy = saved.legacy ? validateAppSettings(saved.legacy) : null; }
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
  const snapshot = await (mobile ? appSettings.refresh() : appSettings.initialize(legacy));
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
if (!mobile) setInterval(refreshShared,15000);
window.addEventListener('online',refreshShared);
document.addEventListener('visibilitychange',refreshShared);

// All content comes from a confirmed server response. Device histories are ignored,
// including while offline; no automatic browser import can resurrect deleted data.
function applyContent() {
  const content = contentSnapshot?.data || emptyOrganizer().data;
  for (const kind of ['notes','tasks','shopping','categories','shoppingPresets','shoppingRetentionHours']) store.data[kind] = structuredClone(content[kind]);
  store.data.events = [];
}
function contentChanged(snapshot) {
  contentSnapshot = snapshot;applyContent();store.save();
  window.dispatchEvent(new Event('family-data'));window.dispatchEvent(new Event('family-rewards'));
  window.dispatchEvent(new Event('organizer-status'));
}
export const organizer = createOrganizerClient({onChange:contentChanged,onStatus:() => window.dispatchEvent(new Event('organizer-status'))});
applyContent();
try {contentChanged(await organizer.initialize());} catch { /* Unavailable is visible; no local entries are shown or saved. */ }
let contentRefreshing;
const refreshContent = () => {
  if (document.visibilityState === 'hidden' || contentRefreshing) return;
  contentRefreshing = organizer.refresh().catch(() => {}).finally(() => {contentRefreshing = null;});
  return contentRefreshing;
};
if (!mobile) {
  setInterval(refreshContent,5000);
  window.addEventListener('online',refreshContent);
  document.addEventListener('visibilitychange',refreshContent);
}

export const organizerStatus = () => ({available:organizer.available,error:organizer.error});
