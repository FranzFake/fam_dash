import { dialog, esc, person } from './ui.js';
import { shift, label } from './dates.js';
import { attachJourneyAction } from './journey-link.js';

export function showCalendarEvent(event, reason = 'Bearbeiten ist in den Einstellungen deaktiviert.', calendarName = person(event.calendar).name) {
  const date = event.startDate || event.date, endDate = event.endDate || date;
  const until = event.allDay ? shift(endDate, -1) : endDate;
  dialog(event.title, `<div class="cloud-event-details calendar-event-details"><div class="calendar-detail-source"><span class="source-pill ${event.source === 'icloud' ? 'live' : ''}">${event.source === 'icloud' ? 'iCloud' : event.source === 'subscription' ? 'Kalender-Abo' : 'Lokal'} · ${esc(calendarName)}</span><span class="calendar-readonly">Nur Lesen</span></div><p>${label(date, { weekday:'long', day:'numeric', month:'long', year:'numeric' })}${event.allDay ? ' · Ganztägig' : ` · ${esc(event.startTime || event.time)}–${esc(event.endTime || event.end)} Uhr`}</p>${until !== date ? `<p>Bis ${label(until, { day:'numeric', month:'long', year:'numeric' })}</p>` : ''}${event.location ? `<p class="calendar-detail-location">${esc(event.location)}</p>` : ''}${event.description ? `<p class="calendar-detail-description">${esc(event.description)}</p>` : ''}<p class="hint">${esc(reason)}</p></div>`);
  attachJourneyAction(event);
}
