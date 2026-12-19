import { store } from './data/store.js';
import { $, btn, toast, initDialogs, safeUrl } from './ui.js';
import { calendarReturn } from './calendar-return.js';
import { icon } from './icons.js';
import { pageLayout } from './page-layout.js';
import { initShell } from './shell.js';
import { initAppearance } from './appearance.js';
import { readCalendarSettings } from './calendar-settings.js';
import { attachCalendarColors } from './calendar-color-settings.js';
import { attachHouseholdColors, readHouseholdColors } from './household-color-settings.js';
import { readTransitSettings } from './transit-settings.js';
import { loadICloudSettings } from './icloud-settings.js';
import { loadTimetableSettings, readTimetableSettings, saveTimetableSettings, initTimetableSettings, focusTimetableSettings } from './timetable-settings.js';

import { settingsForm, attachSettingsTabs, activateSettingsTab } from './settings-panels.js';
import { initICloudConnection } from './icloud-connection.js';
import { initWebUntisConnection } from './webuntis-connection.js';
import { readPagePreferences, saveNoteSettings } from './page-settings.js';
import { weatherQuery } from './data/weather-api.js';
import { nightDarkness } from './data/appearance-preferences.js';
import { attachNightAppearance } from './appearance-settings.js';

// A local touch-display lock. Real authorization remains with the server/HA.
const INITIAL_PIN = '1234';
let unlocked = false, lockTimer;
function scheduleLock() { clearTimeout(lockTimer); if (unlocked) lockTimer = setTimeout(lock, 5 * 60000); }
function lock() {
  unlocked = false; clearTimeout(lockTimer);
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
    attachSettingsTabs(form);
    attachCalendarColors(form);
    attachHouseholdColors(form);
    attachNightAppearance(form);
    submit.disabled = true;
    loadTimetableSettings(form).then(() => {
      if (form.isConnected && unlocked) {
        submit.disabled = false;
        if (['#transit-settings', '#icloud-settings', '#weather-settings', '#appearance-settings'].includes(location.hash)) $(location.hash)?.scrollIntoView({ block: 'start' });
        if (location.hash === '#school-settings' || new URLSearchParams(location.search).has('kind')) focusTimetableSettings();
      }
    });
  }
}
function pinGate() {
  return `<div class="settings-lock-area"><section class="pin-card" aria-labelledby="pin-heading"><span class="pin-emblem">${icon('lock')}</span><h2 id="pin-heading">Einstellungen entsperren</h2><p>Vierstellige PIN eingeben.</p><form data-form="settings-unlock"><label class="field pin-label">PIN<input id="settings-pin" name="pin" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" minlength="4" required autocomplete="off" aria-describedby="pin-error" autofocus></label><p id="pin-error" class="pin-error" role="alert"></p><div class="pin-keypad">${[1,2,3,4,5,6,7,8,9].map(n => btn('pin-key', String(n), String(n))).join('')}${btn('pin-clear', 'C', '', '', 'PIN löschen')}${btn('pin-key', '0', '0')}${btn('pin-back', icon('left'), '', '', 'Letzte Ziffer löschen')}</div><button class="primary pin-submit" type="submit">${icon('lock')} Entsperren</button></form><a href="./">Zurück zum Kalender</a><small>Lokale Bediensperre · sperrt nach 5 Minuten Inaktivität</small></section></div>`;
}
document.addEventListener('click', event => {
  const t = event.target.closest('[data-action]'); if (!t) return;
  const a = t.dataset.action, pin = $('#settings-pin');
  if (a === 'settings-lock') lock();
  if (pin && ['pin-key','pin-clear','pin-back'].includes(a)) {
    pin.value = a === 'pin-clear' ? '' : a === 'pin-back' ? pin.value.slice(0,-1) : (pin.value+t.dataset.id).slice(0,4);
    $('#pin-error').textContent = ''; pin.focus();
  }
});
document.addEventListener('input', e => {
  e.target.setCustomValidity?.('');
  if (e.target.name === 'pin') { e.target.value = e.target.value.replace(/\D/g, '').slice(0,4); $('#pin-error').textContent = ''; }
  if (e.target.name === 'allowCalendarWrites') $('[data-calendar-access-state]').textContent = e.target.checked ? 'Lesen & Schreiben · noch speichern' : 'Nur Lesen · noch speichern';
  if (e.target.name === 'dim') $('#dim-value').textContent = e.target.value+'%';
});
document.addEventListener('submit', event => {
  const form = event.target;
  if (form.dataset.form === 'settings-unlock') {
    event.preventDefault();
    if (form.elements.pin.value !== INITIAL_PIN) { $('#pin-error').textContent = 'PIN stimmt nicht. Erneut versuchen.'; form.elements.pin.value = ''; form.elements.pin.focus(); return; }
    form.elements.pin.value = ''; unlocked = true; render(); scheduleLock(); $('h1').setAttribute('tabindex','-1'); $('h1').focus(); return;
  }
  if (form.dataset.form !== 'settings-page') return;
  event.preventDefault(); if (!unlocked) return;
  const f = new FormData(form), raw = String(f.get('homeUrl')).trim();
  try { weatherQuery(f.get('location')); }
  catch (error) { activateSettingsTab(form, 'calendar'); form.elements.location.setCustomValidity(error.message); form.elements.location.reportValidity(); return; }
  if (raw && !safeUrl(raw)) { activateSettingsTab(form, 'general'); form.elements.homeUrl.setCustomValidity('Bitte eine gültige http(s)-Adresse oder einen relativen Pfad angeben.'); form.elements.homeUrl.reportValidity(); return; }
  const timetables = readTimetableSettings(form); if (!timetables) return;
  let transit;
  try { transit = readTransitSettings(f); } catch (error) { toast(error.message); return; }
  saveTimetableSettings(timetables);
  Object.assign(store.data.preferences, readPagePreferences(f));
  saveNoteSettings(form);
  Object.assign(store.data.settings, { homeUrl:raw, location:String(f.get('location')).trim(), idle:Number(f.get('idle')), dim:Number(f.get('dim')), nightDarkness:nightDarkness(f.get('nightDarkness')), ...readCalendarSettings(f), householdColors:readHouseholdColors(f), ...transit });
  const saved = store.save(); window.dispatchEvent(new Event('family-settings'));
  const message = saved ? 'Einstellungen gespeichert' : 'Nur für diese Sitzung gespeichert';
  $('#settings-save-status').textContent = message; toast(message);
  $('[data-calendar-access-state]').textContent = store.data.settings.allowCalendarWrites ? 'Lesen & Schreiben' : 'Nur Lesen';
});
document.addEventListener('pointerdown', scheduleLock, true);
document.addEventListener('keydown', scheduleLock, true);
window.addEventListener('pagehide', () => { unlocked = false; });
window.addEventListener('pageshow', e => { if (e.persisted) lock(); });
window.addEventListener('icloud-connection', () => { if (unlocked) loadICloudSettings($('#icloud-settings')); });
initICloudConnection(() => unlocked); initWebUntisConnection(() => unlocked);
initDialogs(); initShell(); initTimetableSettings(); render(); initAppearance(() => store.data.settings);
