import { calendarPreferences } from './data/calendar-preferences.js';

export function calendarAccessFields(settings) {
  const s = calendarPreferences(settings);
  return `<section class="settings-panel settings-calendar-access" id="calendar-access-settings"><div class="settings-panel-title"><h2>Termine bearbeiten</h2><span class="settings-access-state" data-calendar-access-state>${s.allowCalendarWrites ? 'Lesen & Schreiben' : 'Nur Lesen'}</span></div><label class="settings-switch"><span><strong>Termine anlegen, ändern und löschen erlauben</strong><small>Gilt für alle drei Kalender auf allen Bildschirmen. iCloud-Zugriffsrechte bleiben maßgeblich.</small></span><input type="checkbox" role="switch" name="allowCalendarWrites" ${s.allowCalendarWrites ? 'checked' : ''}><i aria-hidden="true"></i></label><p class="hint">Standardmäßig werden Termine nur angezeigt. Der BVG-Aufruf bleibt im Lesemodus verfügbar. Die Freigabe wird mit „Speichern“ übernommen.</p></section>`;
}

export function calendarSettingsFields(settings) {
  const s = calendarPreferences(settings);
  const heights = [...new Set([0, 32, 40, 48, 56, 64, 72, 80, 96, 112, 128, s.hourHeight])].sort((a, b) => a - b);
  return `<fieldset class="calendar-settings"><legend>Kalenderdarstellung</legend><div class="field-row"><label class="field">Abstand zwischen zwei Stunden<select name="hourHeight">${heights.map(n => `<option value="${n}" ${n === s.hourHeight ? 'selected' : ''}>${n ? n + ' Pixel pro Stunde' : 'Automatisch · Tageshöhe'}</option>`).join('')}</select></label><label class="field">Rollierende Ansicht · Anzahl Tage<input name="rollingDays" type="number" min="2" max="14" step="1" required inputmode="numeric" value="${s.rollingDays}"></label></div><p class="hint">Der Stundenabstand gilt für Tag, Woche und die rollierende Ansicht. Bei Bedarf im Kalender scrollen. Rollierend: heute plus die folgenden Tage, insgesamt 2–14 Tage. Bei 7 Tagen: heute und 6 weitere.</p></fieldset>`;
}

export function readCalendarSettings(formData) {
  return calendarPreferences({ hourHeight: formData.get('hourHeight'), rollingDays: formData.get('rollingDays'), allowCalendarWrites: formData.has('allowCalendarWrites'), calendarColors: Object.fromEntries(['family', 'oskar', 'karl'].map(id => [id, formData.get(`calendarColor-${id}`)])) });
}
