import { store } from './data/store.js';
import { field } from './ui.js';
import { icon } from './icons.js';
import { calendarSettingsFields, calendarAccessFields } from './calendar-settings.js';
import { calendarColorFields } from './calendar-color-settings.js';
import { householdColorFields } from './household-color-settings.js';
import { transitSettingsSection } from './transit-settings.js';
import { iCloudSettingsSection } from './icloud-settings.js';
import { timetableSettingsSection } from './timetable-settings.js';
import { notesSettings, viewPreference } from './page-settings.js';
import { nightAppearanceFields } from './appearance-settings.js';
import { subjectColorFields } from './subject-color-settings.js';
import { rewardEntrySettingsSection } from './reward-entry-settings.js';
import { webUntisNoticeFields } from './webuntis-notice-settings.js';
import { wasteSettingsSection } from './waste-settings.js';
import { displaySettingsSection } from './display-settings.js';
import { photoNotificationSettingsSection } from './photo-notification-settings.js';
import { calendarSubscriptionsSection } from './calendar-subscription-settings.js';
import { webUntisConnectionSettings } from './webuntis-connection.js';
import { cameraSettingsFields } from './camera-settings.js';
import { haShoppingSettingsButton } from './ha-shopping-settings.js';
import { alexaRadioFields } from './alexa-radio-settings.js';

const tabs = [['calendar','Kalender','calendar'],['school','Stundenpläne','school'],['notes','Notizen','notes'],['tasks','Aufgaben','tasks'],['household','Haushalt','dishes'],['rewards','Belohnungen','trophy'],['shopping','Einkauf','shopping'],['transit','Unterwegs','transit'],['camera','Kamera','camera'],['general','Allgemein','settings']];
const panel = (title, symbol, content, id = '') => `<section class="settings-panel" ${id ? `id="${id}"` : ''}><div class="settings-panel-title">${icon(symbol)}<h2>${title}</h2></div>${content}</section>`;

export function settingsForm() {
  const s = store.data.settings, p = store.data.preferences;
  const content = {
    calendar: calendarAccessFields(s) + panel('Kalenderdarstellung','calendar',calendarSettingsFields(s) + calendarColorFields(s),'calendar-settings') + iCloudSettingsSection() + calendarSubscriptionsSection() + panel('Wetter','sun',field('location','Wetterstandort · Ort oder Postleitzahl',s.location,'text','maxlength="80" autocomplete="off"') + '<p class="hint">Aktuelle Werte, Regen und zehn Tage Vorhersage von Open-Meteo. Der erste gefundene Ort wird verwendet und im Dashboard angezeigt. Die Abfrage übermittelt den gespeicherten Suchort und die ermittelten Koordinaten an Open-Meteo. Aktualisierung alle 15 Minuten.</p>','weather-settings'),
    school: panel('WebUntis-Zugang','school',webUntisConnectionSettings(),'webuntis-settings') + webUntisNoticeFields() + `<section class="settings-panel settings-school" id="school-settings"><div class="settings-panel-title">${icon('school')}<h2>Stundenpläne</h2></div>${viewPreference('schoolStyle','Darstellung',[['atelier','Atelier'],['heft','Schulheft'],['kontrast','Kontrast']],p.schoolStyle)}${subjectColorFields()}${timetableSettingsSection()}</section>`,
    notes: notesSettings() + photoNotificationSettingsSection(),
    tasks: panel('Aufgaben','tasks',viewPreference('taskView','Standardansicht',[['board','Übersicht'],['people','Nach Personen'],['timeline','Zeitverlauf']],p.taskView) + '<p class="hint">Aufgaben, Personen und Fristen werden auf der Aufgabenseite gepflegt.</p>'),
    household: panel('Haushalt','dishes',householdColorFields(s),'household-settings') + wasteSettingsSection(),
    rewards: rewardEntrySettingsSection(),
    shopping: panel('Einkauf','shopping',viewPreference('shoppingView','Standardansicht',[['categories','Kategorien'],['lists','Listen'],['market','Markt']],p.shoppingView) + '<p class="hint">Listen und Artikel werden auf der Einkaufsseite gepflegt.</p>') + panel('Home Assistant und Alexa','shopping',haShoppingSettingsButton(),'ha-shopping-settings'),
    transit: transitSettingsSection(s),
    camera: panel('Kamera-Streams','camera',cameraSettingsFields(),'camera-settings'),
    general: displaySettingsSection() + panel('Alexa und Radio','power',alexaRadioFields(),'alexa-radio-settings') + panel('Nachtmodus','moon',nightAppearanceFields(s),'appearance-settings') + panel('Abdunkeln bei Inaktivität','dim',`<div class="field-row"><label class="field">Automatisch abdunkeln<select name="idle">${[[0,'Aus'],[1,'Nach 1 Minute'],[3,'Nach 3 Minuten'],[5,'Nach 5 Minuten'],[15,'Nach 15 Minuten']].map(([v,t]) => `<option value="${v}" ${Number(s.idle)===v?'selected':''}>${t}</option>`).join('')}</select></label><label class="field">Zusätzlich abdunkeln <output id="dim-value">${s.dim}%</output><input name="dim" type="range" min="15" max="60" step="5" value="${s.dim}"></label></div><p class="hint">Acht Sekunden Übergang. Die erste Berührung hebt das zusätzliche Abdunkeln auf. Ein eingeschalteter Nachtmodus bleibt aktiv.</p><button type="button" data-action="dim" class="text-button">${icon('dim')} Abdunkeln testen</button>`) + panel('Haussteuerung','home',field('homeUrl','Home-Assistant-Steuerung · Link',s.homeUrl,'text','placeholder="/lovelace/0"'))
  };
  return `<form data-form="settings-page" class="settings-page-form"><div class="settings-tabs" role="tablist" aria-label="Einstellungsbereiche">${tabs.map(([id,title,symbol]) => `<button type="button" role="tab" id="settings-tab-${id}" data-settings-tab="${id}" aria-controls="settings-panel-${id}" aria-selected="${id === 'calendar'}" tabindex="${id === 'calendar' ? 0 : -1}">${icon(symbol)}<span>${title}</span></button>`).join('')}</div><div class="settings-page-scroll"><div class="settings-intro"><span>${icon('check')} Entsperrt</span><p>Alle Einstellungen gelten für die App auf allen Bildschirmen. Änderungen werden mit „Speichern“ übernommen.</p></div>${tabs.map(([id]) => `<div role="tabpanel" id="settings-panel-${id}" aria-labelledby="settings-tab-${id}" data-settings-panel="${id}" ${id === 'calendar' ? '' : 'hidden'}><div class="settings-panel-grid">${content[id]}</div></div>`).join('')}</div><footer class="settings-save-bar"><span id="settings-save-status" role="status">Zentraler App-Speicher</span><div><button type="button" data-action="settings-reload" title="Zentrale Einstellungen neu laden und ungespeicherte Eingaben verwerfen">App-Werte neu laden</button><a class="settings-cancel" href="./">Zum Kalender</a><button type="submit" class="primary">${icon('check')} Speichern</button></div></footer></form>`;
}

export function activateSettingsTab(form, id, focus = false) {
  if (!tabs.some(([key]) => key === id)) return;
  form.querySelectorAll('[data-settings-tab]').forEach(button => {
    const selected = button.dataset.settingsTab === id;
    button.setAttribute('aria-selected', selected); button.tabIndex = selected ? 0 : -1;
    if (selected && focus) { button.focus(); button.scrollIntoView({block:'nearest',inline:'nearest'}); }
  });
  form.querySelectorAll('[data-settings-panel]').forEach(panel => panel.hidden = panel.dataset.settingsPanel !== id);
}

export function attachSettingsTabs(form) {
  const deepLink = () => {
    const hash = location.hash;
    const id = hash === '#school-settings' || new URLSearchParams(location.search).has('kind') ? 'school' : hash === '#transit-settings' ? 'transit' : ['#household-settings','#waste-settings'].includes(hash) ? 'household' : hash === '#reward-entry-settings' ? 'rewards' : hash === '#photo-notification-settings' ? 'notes' : ['#appearance-settings','#display-settings','#alexa-radio-settings'].includes(hash) ? 'general' : 'calendar';
    activateSettingsTab(form,hash === '#camera-settings' ? 'camera' : id);
  };
  deepLink();
  form.addEventListener('click', event => {
    const button = event.target.closest('[data-settings-tab]');
    if (button) activateSettingsTab(form,button.dataset.settingsTab);
  });
  form.querySelector('[role="tablist"]').addEventListener('keydown', event => {
    const button = event.target.closest('[role="tab"]');
    if (!button || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault(); const index = tabs.findIndex(([id]) => id === button.dataset.settingsTab);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    activateSettingsTab(form,tabs[next][0],true);
  });
  form.addEventListener('invalid', event => {
    const tab = event.target.closest('[data-settings-panel]');
    if (tab) activateSettingsTab(form,tab.dataset.settingsPanel);
  },true);
}
