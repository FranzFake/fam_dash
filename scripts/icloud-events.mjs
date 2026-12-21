import ICAL from 'ical.js';
import { randomUUID } from 'node:crypto';
import { CalendarError } from './icloud-caldav.mjs';

export const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(Date.parse(value + 'T12:00:00Z')) && new Date(value + 'T12:00:00Z').toISOString().slice(0, 10) === value;
const shift = (value, count) => { const date = new Date(value + 'T12:00:00Z'); date.setUTCDate(date.getUTCDate() + count); return date.toISOString().slice(0, 10); };
const formatters = new Map();
function fields(date, timeZone = 'Europe/Berlin') {
  if (!formatters.has(timeZone)) formatters.set(timeZone, new Intl.DateTimeFormat('sv-SE', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }));
  return Object.fromEntries(formatters.get(timeZone).formatToParts(date).filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
}
function localInstant(date, time = '00:00', zone = 'Europe/Berlin') {
  const target = Date.parse(date + 'T' + time + ':00Z'); let result = target;
  for (let i = 0; i < 5; i++) {
    const p = fields(new Date(result), zone), asUtc = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`), difference = target - asUtc;
    if (!difference) return new Date(result); result += difference;
  }
  throw new CalendarError('Diese Uhrzeit existiert wegen der Zeitumstellung nicht. Bitte eine andere Uhrzeit wählen.');
}
function instant(time, property) {
  if (time.zone?.tzid === 'UTC' || (time.zone?.tzid && time.zone.tzid !== 'floating')) return time.toJSDate();
  const zone = property?.getParameter('tzid') || 'Europe/Berlin';
  try { return localInstant(time.toString().slice(0, 10), time.isDate ? '00:00' : time.toString().slice(11, 19).slice(0, 5), zone); }
  catch (error) { if (error instanceof CalendarError) throw error; throw new CalendarError('Die Zeitzone eines iCloud-Termins wird nicht unterstützt.', 422); }
}
function localParts(date) { const p = fields(date); return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` }; }
export function parseCalendar(ics) {
  try { const component = new ICAL.Component(ICAL.parse(ics)); if (component.name !== 'vcalendar') throw Error(); return component; }
  catch { throw new CalendarError('Ein iCloud-Termin enthält ungültige Kalenderdaten.', 502); }
}
const status = component => String(component.getFirstPropertyValue('status') || '').toUpperCase();
const invitation = component => component.hasProperty('attendee') || component.hasProperty('organizer');
const clone = component => new ICAL.Component(structuredClone(component.toJSON()));

function isMonthEndSelection(rule) {
  const parts = rule.parts, days = parts.BYMONTHDAY || [];
  if (!['MONTHLY', 'YEARLY'].includes(rule.freq) || parts.BYSETPOS?.length !== 1 || parts.BYSETPOS[0] !== -1) return false;
  if (rule.freq === 'YEARLY' && parts.BYMONTH?.length !== 1) return false;
  if (![28, 29, 30, 31].every(day => days.includes(day)) || !days.every(day => day >= 1 && day <= 31)) return false;
  // Position applies to times as well as days. Do not rewrite rules that select
  // several times per day, weekdays or other intersecting date restrictions.
  if (Object.keys(parts).some(key => !['BYMONTHDAY', 'BYSETPOS', 'BYMONTH', 'BYHOUR', 'BYMINUTE', 'BYSECOND'].includes(key))) return false;
  return ['BYHOUR', 'BYMINUTE', 'BYSECOND'].every(key => !parts[key] || parts[key].length <= 1);
}
function recurrenceIterator(event) {
  if (!event.component.getAllProperties('rrule').some(property => isMonthEndSelection(property.getFirstValue()))) return event.iterator();
  // Some producers express the final day as 28,29,30,31 + BYSETPOS=-1.
  // ical.js ignores BYSETPOS for this combination and emits four occurrences.
  // The equivalent BYMONTHDAY=-1 is supported, including COUNT and UNTIL.
  // Normalize a private expansion copy only; preserve the source and overrides.
  const component = new ICAL.Component(structuredClone(event.component.toJSON()), event.component.parent);
  for (const property of component.getAllProperties('rrule')) {
    const rule = property.getFirstValue();
    if (!isMonthEndSelection(rule)) continue;
    rule.setComponent('BYMONTHDAY', [-1]); delete rule.parts.BYSETPOS; property.setValue(rule);
  }
  return new ICAL.Event(component).iterator();
}

export function expandResource(resource, from, to) {
  const calendar = parseCalendar(resource.ics), components = calendar.getAllSubcomponents('vevent'), result = new Map();
  const rangeStart = localInstant(from), rangeEnd = localInstant(to);
  const add = (event, occurrence, details, recurring) => {
    const item = details.item, component = item.component;
    if (status(component) === 'CANCELLED') return;
    const startProp = component.getFirstProperty('dtstart'), endProp = component.getFirstProperty('dtend') || startProp;
    const start = instant(details.startDate, startProp), end = instant(details.endDate, endProp);
    if (end <= rangeStart || start >= rangeEnd || end <= start) return;
    const allDay = details.startDate.isDate, first = localParts(start), last = localParts(end);
    const recurrence = recurring ? occurrence.toString() : '';
    const common = { uid: event.uid, recurrence, recurrenceTime: recurring ? occurrence.clone() : null, originalComponent: component, recurring, allDay, title: item.summary || 'Ohne Titel', location: item.location || '', description: item.description || '', startDate: first.date, startTime: first.time, endDate: last.date, endTime: last.time, invitation: invitation(component) || invitation(event.component) };
    for (let date = first.date > from ? first.date : from; date < to && date <= last.date; date = shift(date, 1)) {
      if (date === last.date && last.time === '00:00') break;
      const value = { ...common, date, time: date === first.date ? first.time : '00:00', end: date === last.date ? last.time : '24:00' };
      result.set(JSON.stringify([event.uid, recurrence, date]), value);
    }
    if (result.size > 3000) throw new CalendarError('Zu viele Termine in diesem Zeitraum. Bitte eine kürzere Ansicht wählen.', 413);
  };
  const masters = components.filter(c => !c.hasProperty('recurrence-id'));
  for (const component of masters) {
    if (status(component) === 'CANCELLED' || !component.hasProperty('dtstart')) continue;
    const uid = component.getFirstPropertyValue('uid');
    const exceptions = components.filter(c => c.hasProperty('recurrence-id') && c.getFirstPropertyValue('uid') === uid);
    const event = new ICAL.Event(component, { exceptions });
    if (!event.isRecurring()) { add(event, event.startDate, { item: event, startDate: event.startDate, endDate: event.endDate }, false); continue; }
    const iterator = recurrenceIterator(event); let occurrence, count = 0;
    while ((occurrence = iterator.next())) {
      if (++count > 50000) throw new CalendarError('Diese Terminserie ist zu umfangreich für den gewählten Zeitraum.', 413);
      if (instant(occurrence, component.getFirstProperty('dtstart')) >= rangeEnd) break;
      add(event, occurrence, event.getOccurrenceDetails(occurrence), true);
    }
    // A moved exception may originate outside the visible range.
    for (const exception of exceptions) {
      const item = new ICAL.Event(exception);
      if (item.startDate) add(event, item.recurrenceId, { item, startDate: item.startDate, endDate: item.endDate }, true);
    }
  }
  // Some servers return an exception without its master for a filtered query.
  for (const component of components.filter(c => c.hasProperty('recurrence-id') && !masters.some(m => m.getFirstPropertyValue('uid') === c.getFirstPropertyValue('uid')))) {
    const event = new ICAL.Event(component); if (event.startDate) add(event, event.recurrenceId, { item: event, startDate: event.startDate, endDate: event.endDate }, true);
  }
  return [...result.values()];
}

export function validateEvent(input) {
  if (!input || typeof input !== 'object' || typeof input.title !== 'string' || !input.title.trim() || input.title.length > 200 || typeof input.location !== 'string' || input.location.length > 500 || typeof input.description !== 'string' || input.description.length > 10000 || !validDate(input.startDate) || !validDate(input.endDate) || typeof input.allDay !== 'boolean') throw new CalendarError('Titel, Datum und Terminangaben prüfen.');
  const allDay = input.allDay;
  if (!allDay && ![input.startTime, input.endTime].every(t => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t || ''))) throw new CalendarError('Eine gültige Start- und Endzeit eingeben.');
  const start = localInstant(input.startDate, allDay ? '00:00' : input.startTime), end = localInstant(input.endDate, allDay ? '00:00' : input.endTime);
  if (end <= start || end - start > 367 * 86400000) throw new CalendarError('Das Ende muss nach dem Beginn liegen; maximal ein Jahr pro Termin.');
  return { title: input.title.trim(), location: input.location.trim(), description: input.description.trim(), allDay, startDate: input.startDate, endDate: input.endDate, start, end };
}
function setDetails(component, value) {
  const event = new ICAL.Event(component);
  event.summary = value.title; event.location = value.location; event.description = value.description;
  event.startDate = value.allDay ? ICAL.Time.fromDateString(value.startDate) : ICAL.Time.fromJSDate(value.start, true);
  event.endDate = value.allDay ? ICAL.Time.fromDateString(value.endDate) : ICAL.Time.fromJSDate(value.end, true);
  component.updatePropertyWithValue('dtstamp', ICAL.Time.fromJSDate(new Date(), true));
  component.updatePropertyWithValue('last-modified', ICAL.Time.fromJSDate(new Date(), true));
  component.updatePropertyWithValue('sequence', Number(component.getFirstPropertyValue('sequence') || 0) + 1);
}
export function newCalendarEvent(input) {
  const value = validateEvent(input), calendar = new ICAL.Component('vcalendar'), component = new ICAL.Component('vevent');
  calendar.addPropertyWithValue('version', '2.0'); calendar.addPropertyWithValue('prodid', '-//Familien-Dashboard//iCloud//DE');
  component.addPropertyWithValue('uid', randomUUID()); calendar.addSubcomponent(component); setDetails(component, value);
  return calendar.toString() + '\r\n';
}
export function changeCalendarEvent(ics, reference, input, remove = false) {
  const calendar = parseCalendar(ics), components = calendar.getAllSubcomponents('vevent');
  const master = components.find(c => c.getFirstPropertyValue('uid') === reference.uid && !c.hasProperty('recurrence-id'));
  let target;
  if (reference.recurring) {
    const existing = components.find(c => c.getFirstPropertyValue('uid') === reference.uid && c.getFirstPropertyValue('recurrence-id')?.toString() === reference.recurrence);
    if (!master && !existing) throw new CalendarError('Dieser Termin wurde inzwischen verändert. Bitte aktualisieren.', 409);
    if (master?.getFirstProperty('recurrence-id')?.getParameter('range') === 'THISANDFUTURE' || existing?.getFirstProperty('recurrence-id')?.getParameter('range') === 'THISANDFUTURE') throw new CalendarError('Diese Serie mit Folgeänderungen bitte direkt in iCloud bearbeiten.', 422);
    target = existing || clone(master);
    if (!existing) {
      for (const key of ['rrule', 'rdate', 'exdate', 'recurrence-id']) target.removeAllProperties(key);
      const recurrence = reference.recurrenceTime.clone();
      target.addPropertyWithValue('recurrence-id', recurrence);
      // Preserve TZID even if this file relies on the server's IANA definition.
      const tzid = master.getFirstProperty('dtstart')?.getParameter('tzid');
      if (tzid && !recurrence.isDate && recurrence.zone?.tzid !== 'UTC') target.getFirstProperty('recurrence-id').setParameter('tzid', tzid);
      calendar.addSubcomponent(target);
    }
  } else target = master;
  if (!target) throw new CalendarError('Dieser Termin ist nicht mehr vorhanden.', 404);
  if (invitation(target) || (master && invitation(master))) throw new CalendarError('Einladungen bitte in iCloud bearbeiten.', 403);
  if (remove) {
    if (!reference.recurring) return null;
    const event = new ICAL.Event(target);
    event.startDate = reference.recurrenceTime.clone();
    const end = reference.recurrenceTime.clone(); end.addDuration(new ICAL.Event(master || target).duration); event.endDate = end;
    target.updatePropertyWithValue('status', 'CANCELLED');
    target.updatePropertyWithValue('dtstamp', ICAL.Time.fromJSDate(new Date(), true));
    target.updatePropertyWithValue('sequence', Number(target.getFirstPropertyValue('sequence') || 0) + 1);
  } else setDetails(target, validateEvent(input));
  return calendar.toString() + '\r\n';
}
