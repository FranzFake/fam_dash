import { store, appSettings, organizer } from './data/store.js';
import { collectAppSettings } from './data/app-settings-schema.js';
import { $, btn, toast, initDialogs, safeUrl } from './ui.js';
import { calendarReturn } from './calendar-return.js';
import { icon } from './icons.js';
import { pageLayout } from './page-layout.js';
import { initShell } from './shell.js';
import { initAppearance } from './appearance.js';
import { attachCalendarSettings, readCalendarSettings } from './calendar-settings.js';
import { attachCalendarColors } from './calendar-color-settings.js';
import { attachHouseholdColors, readHouseholdColors } from './household-color-settings.js';
import { readTransitSettings } from './transit-settings.js';
import { loadICloudSettings } from './icloud-settings.js';
import { loadTimetableSettings, readTimetableSettings, saveTimetableSettings, readTimetableSubjects, initTimetableSettings, focusTimetableSettings } from './timetable-settings.js';

import { settingsForm, attachSettingsTabs, activateSettingsTab } from './settings-panels.js';
import { initICloudConnection } from './icloud-connection.js';
import { initWebUntisConnection } from './webuntis-connection.js';
import { readPagePreferences, saveNoteSettings } from './page-settings.js';
import { weatherQuery } from './data/weather-api.js';
import { nightAppearance } from './data/appearance-preferences.js';
import { attachNightAppearance } from './appearance-settings.js';
import { attachSubjectColors, readSubjectColors, subjectColorNames } from './subject-color-settings.js';
import { usedTimetableSubjects } from './data/timetable-subjects.js';
import { settingsAccess } from './data/settings-access.js';
import { attachRewardEntrySettings } from './reward-entry-settings.js';
import { attachWebUntisNoticeSettings, readWebUntisNotice } from './webuntis-notice-settings.js';
import { attachWasteSettings } from './waste-settings.js';
import { attachDisplaySettings } from './display-settings.js';
import { attachPhotoNotificationSettings } from './photo-notification-settings.js';
import { attachCalendarSubscriptions } from './calendar-subscription-settings.js';
import { attachCameraSettings } from './camera-settings.js';
import { initHaShoppingSettings } from './ha-shopping-settings.js';
import { attachAlexaRadioSettings } from './alexa-radio-settings.js';

let unlocked = false, lockTimer;
initHaShoppingSettings({desktop:true});
function scheduleLock() {
  clearTimeout(lockTimer);
  if (unlocked) {
    lockTimer = setTimeout(lock, 5 * 60000);
    settingsAccess.touch().catch(error=>{if (error.status === 401) {lock();toast(error.message);}});
  }
}
function lock() {
  unlocked = false; clearTimeout(lockTimer);
  void settingsAccess.lock().catch(()=>{});
  if ($('#modal').open) { $('#modal').close(); $('#modal').replaceChildren(); }
  render(); $('#settings-pin')?.focus();
}
function render() {
  const actions = unlocked ? btn('settings-lock', icon('lock') + ' Sperren') : '';
  $('#app').innerHTML = pageLayout('settings', 'Einstellungen', unlocked ? 'Kalender, Anzeige und Datenverbindungen' : 'PIN-geschützter Bereich', actions, unlocked ? settingsForm() : pinGate());
  const nav = $('[data-action="shell-settings"]'); nav.classList.add('active'); nav.setAttribute('aria-current', 'page');
  document.querySelectorAll('.settings-cancel,.pin-card>a').forEach(a => a.href = calendarReturn().href);
  if (unlocked) {
    loadICloudSettings($('#icloud-settings'));
    const form = $('[data-form="settings-page"]'), submit = form.querySelector('[type="submit"]');
    form.dataset.revision = String(appSettings.revision);
    updateSettingsStatus();
    attachSettingsTabs(form);
    attachCalendarSettings(form);
    attachCalendarColors(form);
    attachCalendarSubscriptions(form);
    attachCameraSettings(form);
    attachHouseholdColors(form);
    attachNightAppearance(form);
    attachSubjectColors(form);
    attachRewardEntrySettings(form);
    attachWebUntisNoticeSettings(form);
    attachWasteSettings(form);
    attachDisplaySettings(form);
    attachAlexaRadioSettings(form);
    attachPhotoNotificationSettings(form);
    submit.disabled = true;
    loadTimetableSettings(form).then(() => {
      if (form.isConnected && unlocked) {
        submit.disabled = false;
        if (['#transit-settings', '#icloud-settings', '#calendar-subscriptions', '#weather-settings', '#appearance-settings'].includes(location.hash)) $(location.hash)?.scrollIntoView({ block: 'start' });
        if (location.hash === '#school-settings' || new URLSearchParams(location.search).has('kind')) focusTimetableSettings();
      }
    });
  }
}
function updateSettingsStatus() {
  const form = $('[data-form="settings-page"]');
  if (!form || form.dataset.saving) return;
  if (form.dataset.feedback && appSettings.available && Number(form.dataset.revision) === appSettings.revision) return;
  $('#settings-save-status').textContent = !appSettings.available ? 'App-Speicher nicht erreichbar · Speichern benötigt die Verbindung' : Number(form.dataset.revision) !== appSettings.revision ? 'Auf anderem Bildschirm geändert · App-Werte neu laden' : 'Zentral in der App gespeichert · für alle Bildschirme';
}
function pinGate() {
  return `<div class="settings-lock-area"><section class="pin-card" aria-labelledby="pin-heading"><span class="pin-emblem">${icon('lock')}</span><h2 id="pin-heading">Einstellungen entsperren</h2><p>Vierstellige PIN eingeben.</p><form data-form="settings-unlock"><label class="field pin-label">PIN<input id="settings-pin" name="pin" type="password" readonly inputmode="none" pattern="[0-9]{4}" maxlength="4" minlength="4" required autocomplete="off" aria-describedby="pin-error"></label><p id="pin-error" class="pin-error" role="alert"></p><div class="pin-keypad">${[1,2,3,4,5,6,7,8,9].map(n => btn('pin-key', String(n), String(n))).join('')}${btn('pin-clear', 'C', '', '', 'PIN löschen')}${btn('pin-key', '0', '0')}${btn('pin-back', icon('left'), '', '', 'Letzte Ziffer löschen')}</div><button class="primary pin-submit" type="submit">${icon('lock')} Entsperren</button></form><a href="./">Zurück zum Kalender</a><small>Lokale Bediensperre · sperrt nach 5 Minuten Inaktivität</small></section></div>`;
}
document.addEventListener('click', async event => {
  const t = event.target.closest('[data-action]'); if (!t) return;
  const a = t.dataset.action, pin = $('#settings-pin');
  if (a === 'settings-lock') lock();
  if (a === 'settings-reload' && unlocked) {
    t.disabled = true;
    try { await Promise.all([appSettings.refresh(),organizer.refresh()]); if (unlocked) render(); }
    catch (error) { toast(error.message); }
    finally { if (t.isConnected) t.disabled = false; }
  }
  if (pin && ['pin-key','pin-clear','pin-back'].includes(a)) {
    pin.value = a === 'pin-clear' ? '' : a === 'pin-back' ? pin.value.slice(0,-1) : (pin.value+t.dataset.id).slice(0,4);
    $('#pin-error').textContent = ''; pin.focus();
  }
});
// The read-only PIN field suppresses the Android keyboard. Keep physical
// keyboard support within the PIN form alongside the app's touch keypad.
document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.altKey || event.metaKey || !event.target.closest('[data-form="settings-unlock"]')) return;
  const pin = $('#settings-pin');
  if (!pin || !['Backspace','Delete','Enter'].includes(event.key) && !/^[0-9]$/.test(event.key)) return;
  event.preventDefault();
  if (event.key === 'Enter') { pin.form.requestSubmit(); return; }
  pin.value = event.key === 'Delete' ? '' : event.key === 'Backspace' ? pin.value.slice(0,-1) : (pin.value + event.key).slice(0,4);
  $('#pin-error').textContent = '';
});
document.addEventListener('input', e => {
  e.target.setCustomValidity?.('');
  if (e.target.name === 'pin') { e.target.value = e.target.value.replace(/\D/g, '').slice(0,4); $('#pin-error').textContent = ''; }
  if (e.target.name === 'allowCalendarWrites') $('[data-calendar-access-state]').textContent = e.target.checked ? 'Lesen & Schreiben · noch speichern' : 'Nur Lesen · noch speichern';
  if (e.target.name === 'dim') $('#dim-value').textContent = e.target.value+'%';
});
document.addEventListener('submit', async event => {
  const form = event.target;
  if (form.dataset.form === 'settings-unlock') {
    event.preventDefault();
    if (form.dataset.saving) return;
    const pin = form.elements.pin.value, submit = form.querySelector('[type="submit"]');
    form.elements.pin.value = '';form.dataset.saving = 'true';submit.disabled = true;
    try {
      await settingsAccess.unlock(pin);
      if (!form.isConnected) {void settingsAccess.lock().catch(()=>{});return;}
      unlocked = true; render(); scheduleLock(); $('h1').setAttribute('tabindex','-1'); $('h1').focus();
    } catch (error) {if (form.isConnected) {$('#pin-error').textContent = error.message;form.elements.pin.focus();}}
    finally {delete form.dataset.saving;if (form.isConnected) submit.disabled = false;}
    return;
  }
  if (form.dataset.form !== 'settings-page') return;
  event.preventDefault(); if (!unlocked || form.dataset.saving) return;
  const f = new FormData(form), raw = String(f.get('homeUrl')).trim();
  try { weatherQuery(f.get('location')); }
  catch (error) { activateSettingsTab(form, 'calendar'); form.elements.location.setCustomValidity(error.message); form.elements.location.reportValidity(); return; }
  if (raw && !safeUrl(raw)) { activateSettingsTab(form, 'general'); form.elements.homeUrl.setCustomValidity('Bitte eine gültige http(s)-Adresse oder einen relativen Pfad angeben.'); form.elements.homeUrl.reportValidity(); return; }
  const timetables = readTimetableSettings(form); if (!timetables) return;
  let transit;
  try { transit = readTransitSettings(f); } catch (error) { toast(error.message); return; }
  const draft = structuredClone(store.data);
  try {draft.settings.webuntisNotice=readWebUntisNotice(form);} catch(error) {activateSettingsTab(form,'school');toast(error.message);return;}
  saveTimetableSettings(timetables,draft);
  draft.settings.timetableSubjects = usedTimetableSubjects({},readTimetableSubjects(form),subjectColorNames(form));
  draft.settings.subjectColors = readSubjectColors(form);
  Object.assign(draft.preferences, readPagePreferences(f));
  let noteChanges;
  try {noteChanges = saveNoteSettings(form,draft);} catch (error) {toast(error.message);return;}
  Object.assign(draft.settings, { homeUrl:raw, location:String(f.get('location')).trim(), idle:Number(f.get('idle')), dim:Number(f.get('dim')), ...nightAppearance(Object.fromEntries(f)), ...readCalendarSettings(f), householdColors:readHouseholdColors(f), ...transit });
  const submit = form.querySelector('[type="submit"]'), reload = form.querySelector('[data-action="settings-reload"]');
  form.dataset.saving = 'true'; delete form.dataset.feedback; submit.disabled = reload.disabled = true;
  $('#settings-save-status').textContent = 'Wird in der App gespeichert …';
  let settingsSaved = false;
  try {
    const values = collectAppSettings(draft,false);
    const saved = await appSettings.save(values,Number(form.dataset.revision));
    settingsSaved = true;form.dataset.revision = String(saved.revision);
    if (noteChanges.length) {
      await organizer.changeRecords(noteChanges);
      for (const row of form.querySelectorAll('[data-note-settings]')) {
        const note = store.data.notes.find(n => n.id === row.dataset.noteSettings);
        if (note) {row.dataset.version = String(note._version);row.dataset.important = String(note.important);row.dataset.attention = note.attention;}
      }
    }
    if (!form.isConnected) return;
    form.dataset.revision = String(saved.revision);
    $('#settings-save-status').textContent = 'In der App gespeichert · für alle Bildschirme';
    $('[data-calendar-access-state]').textContent = store.data.settings.allowCalendarWrites ? 'Lesen & Schreiben' : 'Nur Lesen';
    toast('Für alle Bildschirme gespeichert');
  } catch (error) {
    if (form.isConnected) $('#settings-save-status').textContent = (settingsSaved ? 'App-Einstellungen gespeichert. Notizen: ' : '') + error.message;
    toast(error.message);
  } finally {
    delete form.dataset.saving; form.dataset.feedback = 'true';
    if (form.isConnected) submit.disabled = reload.disabled = false;
  }
});
document.addEventListener('pointerdown', scheduleLock, true);
document.addEventListener('keydown', scheduleLock, true);
window.addEventListener('pagehide', () => { unlocked = false;clearTimeout(lockTimer);void settingsAccess.lock().catch(()=>{}); });
window.addEventListener('settings-session-expired', () => {if (unlocked) {lock();toast('Bitte die Einstellungen erneut mit PIN entsperren.');}});
window.addEventListener('pageshow', e => { if (e.persisted) lock(); });
window.addEventListener('icloud-connection', () => { if (unlocked) loadICloudSettings($('#icloud-settings')); });
window.addEventListener('app-settings-status', updateSettingsStatus);
initICloudConnection(() => unlocked); initWebUntisConnection(() => unlocked);
initDialogs(); initShell(); initTimetableSettings(); render(); initAppearance(() => store.data.settings);
