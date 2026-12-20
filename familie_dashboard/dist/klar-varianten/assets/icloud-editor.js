import { icloud } from './data/icloud.js';
import { currentICloudStatus } from './icloud-connection.js';
import { $, esc, field, people, btn, dialog, closeDialog, toast } from './ui.js';
import { shift } from './dates.js';
import { attachJourneyAction } from './journey-link.js';
import { calendarCanWrite } from './data/calendar-access.js';
import { showCalendarEvent } from './calendar-event-details.js';

let selected = null;
export function editICloudEvent(event, date, calendar = 'family') {
  if (!calendarCanWrite() || event?.readOnly) {
    selected = null;
    if (!event) { toast('Der Kalender ist im Lesemodus. Bearbeiten unter Einstellungen → Kalender freigeben.'); return; }
    const reason = event.managedBy==='waste' ? 'Automatischer Mülltermin · Anpassen unter Einstellungen → Haushalt → Müllabfuhr.' : event.invitation ? 'Einladung · Bitte in iCloud bearbeiten.' : event.readOnly ? 'Dieser Kalender ist nur zum Lesen freigegeben.' : undefined;
    showCalendarEvent(event, reason); return;
  }
  const status = currentICloudStatus();
  if (!status?.connected || !status.configured) { toast('Zuerst die drei iCloud-Kalender verbinden und zuordnen.'); return; }
  selected = event || null;
  const writable = people.filter(p => status.calendars.find(c => c.id === status.mapping[p.id])?.canCreate);
  if (!event && !writable.length) { toast('Die verbundenen Kalender erlauben keine neuen Termine.'); return; }
  if (!event && !writable.some(p => p.id === calendar)) calendar = writable[0].id;
  const value = event || { title: '', startDate: date, endDate: date, startTime: '14:00', endTime: '15:00', calendar, allDay: false, location: '', description: '' };
  dialog(event ? 'iCloud-Termin bearbeiten' : 'Neuer iCloud-Termin', `<form data-form="icloud-event"><span class="source-pill live">iCloud${value.recurring ? ' · Serientermin' : ''}</span>${value.recurring ? '<p class="hint">Änderungen und Löschen gelten nur für diesen Termin der Serie.</p>' : ''}${field('title', 'Titel', value.title, 'text', 'required maxlength="200" autofocus')}<label class="field">Kalender<select name="calendar" ${event ? 'disabled' : ''}>${(event ? people : writable).map(p => `<option value="${p.id}" ${value.calendar === p.id ? 'selected' : ''}>${p.name}</option>`).join('')}</select></label><label class="task-row"><input type="checkbox" name="allDay" ${value.allDay ? 'checked' : ''}><span>Ganztägig</span></label><div class="field-row">${field('startDate', 'Beginn', value.startDate, 'date', 'required')}${field('endDate', 'Ende · einschließlich', value.allDay ? shift(value.endDate, -1) : value.endDate, 'date', 'required')}</div><div class="field-row icloud-time-fields" ${value.allDay ? 'hidden' : ''}>${field('startTime', 'Von', value.startTime, 'time', value.allDay ? 'disabled' : 'required')}${field('endTime', 'Bis', value.endTime, 'time', value.allDay ? 'disabled' : 'required')}</div>${field('location', 'Ort', value.location, 'text', 'maxlength="500"')}<label class="field">Beschreibung<textarea name="description" maxlength="10000">${esc(value.description)}</textarea></label><p class="form-error" data-cloud-event-error hidden></p>${event?.canDelete ? `<div class="cloud-delete-confirm" hidden><p>${value.recurring ? 'Diesen einzelnen Termin aus der Serie löschen?' : 'Diesen Termin in iCloud löschen?'}</p>${btn('icloud-delete', 'Endgültig löschen', '', 'danger')}${btn('icloud-delete-cancel', 'Zurück')}</div>` : ''}<div class="form-actions">${event?.canDelete ? btn('icloud-delete-ask', 'Löschen', '', 'danger') : ''}${btn('close', 'Abbrechen')}<button type="submit" class="primary">In iCloud speichern</button></div></form>`, true);
  attachJourneyAction(value);
}
function fail(form, error) { const box = form.querySelector('[data-cloud-event-error]'); box.textContent = error.message; box.hidden = false; }
export function initICloudEditor() {
  document.addEventListener('change', event => {
    const form = event.target.form; if (form?.dataset.form !== 'icloud-event' || event.target.name !== 'allDay') return;
    const allDay = event.target.checked; form.querySelector('.icloud-time-fields').hidden = allDay;
    for (const name of ['startTime', 'endTime']) { form.elements[name].disabled = allDay; form.elements[name].required = !allDay; }
  });
  document.addEventListener('click', async event => {
    const target = event.target.closest('[data-action]'), form = target?.closest('form[data-form="icloud-event"]'); if (!form) return;
    const action = target.dataset.action;
    if (action.startsWith('icloud-delete') && !calendarCanWrite()) { toast('Der Kalender ist im Lesemodus.'); return; }
    if (action === 'icloud-delete-ask' || action === 'icloud-delete-cancel') { form.querySelector('.cloud-delete-confirm').hidden = action === 'icloud-delete-cancel'; return; }
    if (action !== 'icloud-delete' || !selected) return;
    const original = selected; form.querySelectorAll('button').forEach(b => b.disabled = true);
    try { await icloud.remove(original.id, original.version); if (form.isConnected) closeDialog(); toast('Termin in iCloud gelöscht'); window.dispatchEvent(new CustomEvent('icloud-events-changed')); }
    catch (error) { if (form.isConnected) { fail(form, error); form.querySelectorAll('button').forEach(b => b.disabled = false); } }
  });
  document.addEventListener('submit', async event => {
    const form = event.target; if (form.dataset.form !== 'icloud-event') return;
    if (!calendarCanWrite()) { event.preventDefault(); toast('Der Kalender ist im Lesemodus.'); return; }
    event.preventDefault(); const input = new FormData(form), original = selected, allDay = input.has('allDay');
    const value = { title: String(input.get('title')), allDay, startDate: String(input.get('startDate')), endDate: allDay ? shift(String(input.get('endDate')), 1) : String(input.get('endDate')), startTime: String(input.get('startTime') || '00:00'), endTime: String(input.get('endTime') || '00:00'), location: String(input.get('location')), description: String(input.get('description')) };
    form.querySelector('[data-cloud-event-error]').hidden = true; form.querySelectorAll('button').forEach(b => b.disabled = true);
    try {
      if (original) await icloud.update(original.id, original.version, value); else await icloud.create(String(input.get('calendar')), value);
      if (form.isConnected) closeDialog(); toast('In iCloud gespeichert'); window.dispatchEvent(new CustomEvent('icloud-events-changed', { detail: { date: value.startDate } }));
    } catch (error) { if (form.isConnected) { fail(form, error); form.querySelectorAll('button').forEach(b => b.disabled = false); } }
  });
  const refreshAccess = () => {
    if (calendarCanWrite() || !document.querySelector('form[data-form="icloud-event"]')) return;
    const original = selected; selected = null;
    if (original) showCalendarEvent(original); else closeDialog();
  };
  window.addEventListener('family-data', refreshAccess);
  window.addEventListener('family-settings', refreshAccess);
}
