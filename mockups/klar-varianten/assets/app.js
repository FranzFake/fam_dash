import { store } from './data/store.js';
import { getWeather } from './data/weather.js';
import { rainForecast, weatherChart } from './weather-view.js';
import { rewardCard } from './rewards-view.js';
import { calendarReturn, rememberCalendar } from './calendar-return.js';
import { today, dateObj, shift, week, label, timeNow, mins, validDate, monthShift } from './dates.js';
import { $, esc, people, person, btn, iconBtn, field, dialog, closeDialog, toast, initDialogs, safeUrl, themeControls } from './ui.js';
import { icon } from './icons.js';
import { initAppearance } from './appearance.js';
import { navigation as sharedNavigation, initShell, settings as sharedSettings } from './shell.js';
import { noteCard, attentionFields, initAttention } from './attention.js';
import { taskPeople, taskState, countdown } from './data/organizer.js';
import { calendarFeed } from './data/calendar-feed.js';
import { editICloudEvent, initICloudEditor } from './icloud-editor.js';
import { calendarPreferences } from './data/calendar-preferences.js';
import { attachJourneyAction } from './journey-link.js';
import { calendarCanWrite } from './data/calendar-access.js';
import { showCalendarEvent } from './calendar-event-details.js';
import { followCalendarNow, watchCalendarScroll, resumeCalendarFollow } from './calendar-scroll.js';

const params = new URLSearchParams(location.search);
const requestedMode = params.get('view') === 'workweek' ? 'rolling' : params.get('view');
const state = { mode: ['day', 'rolling', 'week', 'month'].includes(requestedMode) ? requestedMode : 'week', date: validDate(params.get('date')) ? params.get('date') : today(), filters: new Set(people.map(p => p.id)) };
const data = () => store.data;
const preferences = () => calendarPreferences(data().settings);
const rollingDates = () => Array.from({ length: preferences().rollingDays }, (_, i) => shift(today(), i));
let renderedDay = today();
let entryScroll = calendarReturn().href === './' + location.pathname.split('/').at(-1) + location.search + location.hash ? calendarReturn().scroll : null;
const allEvents = () => calendarFeed.events(data().events);
const events = (date, calendar) => allEvents().filter(e => e.date === date && state.filters.has(e.calendar) && (!calendar || calendar === e.calendar)).sort((a, b) => a.time.localeCompare(b.time));
function visibleRange() {
  if (state.mode === 'rolling') return [today(), shift(today(), preferences().rollingDays)];
  if (state.mode === 'day') return [state.date, shift(state.date, 1)];
  if (state.mode === 'month') return [week(state.date.slice(0, 8) + '01')[0], shift(week(shift(monthShift(state.date, 1), -1))[6], 1)];
  return [week(state.date)[0], shift(week(state.date)[6], 1)];
}
function persist() { const ok = store.save(); toast(ok ? 'Gespeichert · nur in diesem Browser' : 'Browserspeicher nicht verfügbar · nur diese Sitzung'); }

function navigation() {
  return sharedNavigation('calendar');
}
function clock() { return `<div class="clock-block"><time class="clock" data-clock>${timeNow()}</time><span>${label(today(), { weekday: 'short', day: 'numeric', month: 'long' })}</span></div>`; }
function weatherCompact() { const w = getWeather(); return `<button class="weather-current" data-action="weather" title="Wettervorhersage öffnen">${icon('cloudSun')}<strong>${w.temperature}°</strong><span>${w.condition}<small>${esc(data().settings.location || 'Wetter')} · Beispiel</small></span><span class="high-low">${w.high}° <small>/ ${w.low}°</small></span></button>`; }
function forecast() { return `<div class="forecast">${getWeather().forecast.map(h => `<div><span>${h.time}</span>${icon(h.icon)}<strong>${h.temperature}°</strong><small>${h.rain}%</small></div>`).join('')}</div>`; }
function header() {
  return `<header class="masthead"><div class="page-name"><h1>Familienkalender</h1><span>Familie · Oskar · Karl</span></div><div class="header-controls">${themeControls()}</div></header><section class="overview weather-outlook" aria-label="Uhrzeit und Wetter">${clock()}${weatherCompact()}${rainForecast()}${weatherChart()}</section>`;
}
function rangeTitle() {
  const days = state.mode === 'rolling' ? rollingDates() : week(state.date);
  if (state.mode === 'day') return label(state.date, { weekday: 'long', day: 'numeric', month: 'long' });
  if (state.mode === 'month') return label(state.date, { month: 'long', year: 'numeric' });
  return `${label(days[0], { day: 'numeric', ...(days[0].slice(0, 7) !== days.at(-1).slice(0, 7) ? { month: 'short' } : {}) })} – ${label(days.at(-1), { day: 'numeric', month: 'long', year: 'numeric' })}`;
}
function calendarFilters() { return `<div class="legend-filters" role="group" aria-label="Kalender ein- und ausblenden">${people.map(p => `<button class="legend-item ${p.id}" data-action="filter" data-id="${p.id}" aria-pressed="${state.filters.has(p.id)}"><i class="dot"></i>${p.name}${!state.filters.has(p.id) ? '<small>aus</small>' : ''}</button>`).join('')}</div>`; }
function sourceControl() {
  const cloud = calendarFeed.usingICloud, feed = calendarFeed.state;
  const text = feed.loading ? 'Lädt …' : feed.error && cloud ? 'Verbindung prüfen' : cloud ? 'iCloud' : 'Beispiele';
  return `<span class="calendar-source ${cloud && !feed.error ? 'connected' : ''}">${icon('cloud')}<span>${text}</span></span>${cloud && feed.status?.configured ? iconBtn('icloud-refresh', 'refresh', 'Kalender aktualisieren', '', 'calendar-refresh') : ''}`;
}
function calendar() {
  return `<section class="calendar-card" id="calendar" tabindex="-1" aria-label="Familienkalender"><div class="calendar-toolbar"><div class="calendar-title-group"><h2>${rangeTitle()}</h2><div class="calendar-header-meta"><span class="kw-label">${calendarMeta()}</span>${calendarFilters()}</div></div><div class="calendar-paging">${state.mode === 'rolling' ? '' : `${iconBtn('prev', 'left', 'Vorheriger Zeitraum')}${iconBtn('next', 'right', 'Nächster Zeitraum')}${btn('today', 'Heute', '', 'today-button')}`}</div><div class="view-switch" role="group" aria-label="Kalenderansicht">${[['day', 'Tag'], ['rolling', `Rollierend · ${preferences().rollingDays} Tage ab heute`], ['week', 'Woche'], ['month', 'Monat']].map(([id, name]) => `<button class="icon-button" data-action="mode" data-id="${id}" aria-label="${name}" title="${name}" aria-pressed="${state.mode === id}">${icon(id)}</button>`).join('')}</div>${calendarCanWrite() ? btn('add-event', icon('plus') + '<span>Termin</span>', '', 'primary') : '<span class="calendar-access-label" title="Bearbeiten unter Einstellungen → Kalender freigeben">' + icon('lock') + ' Nur Lesen</span>'}</div><div class="calendar-body ${state.mode === 'month' ? 'month-body' : ''}">${state.mode === 'month' ? monthGrid() : timeGrid()}</div></section>`;
}
function calendarMeta() { return state.mode === 'rolling' ? `${preferences().rollingDays} Tage ab heute` : `KW ${weekNumber(state.date)}`; }
function weekNumber(d) { const x = dateObj(d); x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7)); return Math.ceil((((x - new Date(Date.UTC(x.getUTCFullYear(), 0, 1))) / 86400000) + 1) / 7); }
const calendarColumns = () => state.mode === 'day' ? people.filter(p => state.filters.has(p.id)).map(p => ({ date: state.date, calendar: p.id, name: p.name })) : (state.mode === 'rolling' ? rollingDates() : week(state.date)).map(date => ({ date }));
function timeGrid() {
  return `<div class="calendar-time-layout" tabindex="0" role="region" aria-label="Kalender · zum Scrollen wischen">${timedGrid()}</div>`;
}
function timedGrid() {
  const columns = calendarColumns();
  if (!columns.length) return '<div class="empty-state">Alle Kalender sind ausgeblendet. Einen Kalender in der Legende aktivieren.</div>';
  const { from, to } = gridHours(), hours = to - from;
  const allDay = columns.some(c => events(c.date, c.calendar).some(e => e.allDay)), height = preferences().hourHeight;
  const key = `${state.mode}/${columns[0].date}`;
  return `<div class="time-grid ${state.mode === 'day' ? 'day' : 'week'} ${height ? 'fixed-hours' : ''} ${allDay ? 'has-all-day' : ''}" data-scroll-key="${key}" data-hours="${hours}" style="--columns:${columns.length};--hours:${hours};--hour-height:${height}px"><div class="time-head">Uhrzeit</div>${columns.map(c => `<button class="day-head ${c.date === today() ? 'is-today' : ''} ${c.calendar || ''}" data-action="day" data-id="${c.date}" aria-label="${esc(c.name || label(c.date, { weekday: 'long' }))}, ${label(c.date, { day: 'numeric', month: 'long' })}"><span>${c.name || label(c.date, { weekday: 'short' }).replace('.', '')}</span><strong>${label(c.date, { day: '2-digit' })}</strong>${c.date === today() ? '<i>Heute</i>' : ''}</button>`).join('')}${allDay ? `<div class="all-day-label">Ganztägig</div>${columns.map(c => `<div class="all-day-cell">${events(c.date, c.calendar).filter(e => e.allDay).map(e => `<button class="all-day-event ${e.calendar}" data-action="event" data-id="${esc(e.id)}">${esc(e.title)}</button>`).join('')}</div>`).join('')}` : ''}<div class="time-axis">${Array.from({ length: hours }, (_, i) => `<time style="top:${i / hours * 100}%">${String(i + from).padStart(2, '0')}:00</time>`).join('')}</div>${columns.map(c => `<div class="day-column ${c.date === today() ? 'is-today' : ''}" data-date="${c.date}" data-calendar="${c.calendar || 'family'}">${layoutEvents(events(c.date, c.calendar))}${nowLine(c.date)}</div>`).join('')}</div>`;
}
function gridHours() { const hour = Math.floor(mins(timeNow()) / 60), [from, to] = visibleRange(), visible = allEvents().filter(e => !e.allDay && e.date >= from && e.date < to); return { from: Math.min(7, hour, ...visible.map(e => Math.floor(mins(e.time) / 60))), to: Math.max(21, hour + 1, ...visible.map(e => Math.ceil(mins(e.end) / 60))) }; }
function layoutEvents(items) {
  items = items.filter(e => !e.allDay);
  const { from, to } = gridHours(), startMinutes = from * 60, span = (to - from) * 60;
  let result = '', group = [], end = 0;
  function flush() {
    if (!group.length) return;
    const lanes = [];
    const placed = group.map(e => { let lane = lanes.findIndex(end => end <= mins(e.time)); if (lane < 0) lane = lanes.length; lanes[lane] = mins(e.end); return { e, lane }; });
    result += placed.map(({ e, lane }) => {
      const start = Math.max(startMinutes, mins(e.time)), finish = Math.min(to * 60, mins(e.end));
      if (finish <= start) return '';
      return `<button class="event ${e.calendar} ${finish - start <= 60 ? 'short' : ''}" data-action="event" data-id="${esc(e.id)}" style="top:${(start - startMinutes) / span * 100}%;height:calc(${(finish - start) / span * 100}% - 3px);left:calc(${lane * 100 / lanes.length}% + 3px);width:calc(${100 / lanes.length}% - 6px)" aria-label="${esc(e.title)} · ${person(e.calendar).name} · ${e.time} bis ${e.end}"><time>${e.time}–${e.end}</time><strong>${esc(e.title)}</strong>${e.location ? `<small>${esc(e.location)}</small>` : ''}</button>`;
    }).join(''); group = [];
  }
  for (const e of items) { if (mins(e.time) >= end) flush(); group.push(e); end = Math.max(group.length === 1 ? 0 : end, mins(e.end)); } flush(); return result;
}
function nowLine(d) { const m = mins(timeNow()), { from, to } = gridHours(); return d === today() ? `<div class="now-line" style="top:${(m - from * 60) / ((to - from) * 60) * 100}%" aria-label="Aktuelle Uhrzeit ${timeNow()}"><span>${timeNow()}</span></div>` : ''; }
function monthGrid() {
  const first = state.date.slice(0, 8) + '01', start = week(first)[0];
  const last = shift(monthShift(first, 1), -1), count = ((dateObj(week(last)[6]) - dateObj(start)) / 86400000) + 1, preview = count === 42 ? 2 : 3;
  return `<div class="month-weekdays">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(n => `<span>${n}</span>`).join('')}</div><div class="month-grid" style="--weeks:${count / 7}">${Array.from({ length: count }, (_, i) => {
    const d = shift(start, i), list = events(d);
    return `<div class="month-cell ${d.slice(0, 7) !== state.date.slice(0, 7) ? 'outside' : ''} ${d === today() ? 'is-today' : ''}"><button class="month-day" data-action="day" data-id="${d}" aria-label="${label(d, { weekday: 'long', day: 'numeric', month: 'long' })}, ${list.length} Termine"><span class="month-date">${Number(d.slice(-2))}</span><span class="month-events">${list.slice(0, preview).map(e => `<span class="month-event ${e.calendar}"><i class="dot"></i><time>${e.allDay ? 'Ganzt.' : e.time}</time><span>${esc(e.title)}</span></span>`).join('')}${list.length > preview ? `<span class="more-events">+${list.length - preview} weitere</span>` : ''}</span></button></div>`;
  }).join('')}</div>`;
}
function taskRow(t, type) { return `<label class="task-row"><input type="checkbox" data-check="${type}" data-id="${esc(t.id)}" ${t.done ? 'checked' : ''}><span>${esc(t.title)}${t.person ? `<small>${person(t.person).name}</small>` : ''}</span></label>`; }
function notes() {
  return `<aside class="notes-column" id="notes" aria-label="Notizen und Hinweise"><div class="section-heading"><h2>Notizen & Hinweise</h2><div class="heading-actions">${iconBtn('attention-gallery', 'bell', 'Designideen für Hinweise')}${iconBtn('add-note', 'plus', 'Notiz hinzufügen')}</div></div><div class="notes-stack">${[...data().notes].sort((a, b) => Number(b.important) - Number(a.important)).map(noteCard).join('') || '<p class="empty-state">Keine Notizen vorhanden.</p>'}</div>${rewardCard()}<section class="task-card"><div class="section-heading"><h2>Aufgaben <span>${data().tasks.filter(t => !t.done).length}</span></h2><a class="icon-button" href="./aufgaben.html" aria-label="Aufgabenseite öffnen">${icon('arrow')}</a></div>${data().tasks.filter(t => !t.done).slice(0, 2).map(t => `<a href="./aufgaben.html" class="dashboard-task task-${taskState(t)}" data-dashboard-task="${esc(t.id)}"><i class="dot"></i><span>${esc(t.title)}<small>${esc(taskPeople(t))} · ${esc(countdown(t))}</small></span>${icon('right')}</a>`).join('') || '<p class="empty-state">Keine offenen Aufgaben.</p>'}</section></aside>`;
}
function render() {
  const scroller = $('.calendar-time-layout'), oldGrid = $('.time-grid'), oldColumn = $('.day-column');
  const scroll = scroller && oldColumn ? { key: oldGrid.dataset.scrollKey, left: scroller.scrollLeft, hours: scroller.scrollTop / (oldColumn.getBoundingClientRect().height / Number(oldGrid.dataset.hours)) } : entryScroll;
  entryScroll = null;
  if (state.mode === 'rolling') state.date = today();
  renderedDay = today();
  $('#app').innerHTML = `<div class="app-shell kompakt">${navigation()}<main class="main">${header()}<div class="workspace">${calendar()}${notes()}</div></main></div>`;
  $('#calendar .calendar-paging').insertAdjacentHTML('beforebegin', `<div class="calendar-source-controls">${sourceControl()}</div>`);
  if (calendarFeed.state.error) $('#calendar .calendar-toolbar').insertAdjacentHTML('afterend', `<div class="calendar-sync-error" role="status">${esc(calendarFeed.state.error)} Verbindung unter Einstellungen → Kalender prüfen.</div>`);
  if (scroll && scroll.key === $('.time-grid')?.dataset.scrollKey) {
    const next = $('.calendar-time-layout');
    next.scrollTop = scroll.hours * ($('.day-column').getBoundingClientRect().height / Number($('.time-grid').dataset.hours));
    next.scrollLeft = scroll.left;
  }
  watchCalendarScroll(!scroll || scroll.key !== $('.time-grid')?.dataset.scrollKey);
  const url = new URL(location.href); url.searchParams.set('view', state.mode); url.searchParams.set('date', state.date); history.replaceState(null, '', url);
  window.dispatchEvent(new Event('family-render'));
  queueMicrotask(() => calendarFeed.load(...visibleRange()));
}
function eventEditor(id = '', date = state.mode === 'rolling' ? today() : state.date, calendar = 'family') {
  const remote = allEvents().find(e => e.id === id);
  if (remote?.source === 'icloud' || calendarFeed.usingICloud) return editICloudEvent(remote, date, calendar);
  const existing = data().events.find(e => e.id === id), e = existing || { title: '', date, calendar, time: '14:00', end: '15:00', location: '', description: '' };
  if (!calendarCanWrite()) {
    if (existing) showCalendarEvent(existing);
    else toast('Der Kalender ist im Lesemodus. Bearbeiten unter Einstellungen → Kalender freigeben.');
    return;
  }
  dialog(existing ? 'Termin bearbeiten' : 'Neuer Termin', `<form data-form="event" data-id="${esc(id)}">${field('title', 'Titel', e.title, 'text', 'required maxlength="100" autofocus')}<div class="field-row">${field('date', 'Datum', e.date, 'date', 'required')}<label class="field">Kalender<select name="calendar">${people.map(p => `<option value="${p.id}" ${p.id === e.calendar ? 'selected' : ''}>${p.name}</option>`).join('')}</select></label></div><div class="field-row">${field('time', 'Von', e.time, 'time', 'required min="07:00" max="20:45"')}${field('end', 'Bis', e.end, 'time', 'required min="07:15" max="21:00"')}</div>${field('location', 'Ort', e.location, 'text', 'maxlength="120"')}<label class="field">Beschreibung<textarea name="description" maxlength="2000">${esc(e.description)}</textarea></label><div class="form-actions">${existing ? btn('delete-event', 'Löschen', id, 'danger') : ''}${btn('close', 'Abbrechen')}<button type="submit" class="primary">Speichern</button></div></form>`);
  attachJourneyAction(e);
}
function noteEditor(id = '') {
  const existing = data().notes.find(n => n.id === id), n = existing || { title: '', text: '', color: 'yellow', important: false, animate: false };
  dialog(existing ? 'Notiz bearbeiten' : 'Neue Notiz', `<form data-form="note" data-id="${esc(id)}">${field('title', 'Titel', n.title, 'text', 'required maxlength="100" autofocus')}<label class="field">Text<textarea name="text" required maxlength="2000">${esc(n.text)}</textarea></label><label class="field">Farbe<select name="color">${[['yellow', 'Gelb'], ['blue', 'Blau'], ['coral', 'Koralle'], ['green', 'Grün']].map(([v, t]) => `<option value="${v}" ${v === n.color ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label class="task-row"><input type="checkbox" name="important" ${n.important ? 'checked' : ''}><span>Als wichtig hervorheben</span></label>${attentionFields(n)}<div class="form-actions">${existing ? btn('delete-note', 'Löschen', id, 'danger') : ''}${btn('close', 'Abbrechen')}<button type="submit" class="primary">Speichern</button></div></form>`, true);
}
function listDialog(type) {
  dialog(type === 'tasks' ? 'Aufgaben' : 'Einkaufsliste', `<div class="dialog-list">${data()[type].map(t => taskRow(t, type)).join('') || '<p class="empty-state">Liste ist leer.</p>'}</div><form data-form="list" data-type="${type}">${field('title', type === 'tasks' ? 'Neue Aufgabe' : 'Neuer Artikel', '', 'text', 'required maxlength="120" autofocus')}${type === 'tasks' ? `<label class="field">Zugeordnet zu<select name="person">${people.map(p => `<option value="${p.id}">${p.name}</option>`).join('')}</select></label>` : ''}<div class="form-actions">${btn('clear-done', 'Erledigte entfernen', type)}<button class="primary" type="submit">Hinzufügen</button></div></form>`);
}
function settings() { sharedSettings(); }
function weatherDialog() { const w = getWeather(); dialog('Wetter · Beispieldaten', `<div class="weather-dialog">${weatherCompact()}<h3 class="weather-outlook-title">10-Tage-Vorhersage</h3>${weatherChart(true)}<h3 class="weather-outlook-title">Heute im Tagesverlauf</h3>${forecast()}<div class="weather-details"><span>Gefühlt <strong>${w.feelsLike}°</strong></span><span>Höchstwert <strong>${w.high}°</strong></span><span>Tiefstwert <strong>${w.low}°</strong></span><span>Sonnenuntergang <strong>${w.sunset}</strong></span></div><p class="hint">Noch keine Wetterquelle verbunden. Ort und Wetterdaten werden bei der Umsetzung angebunden.</p></div>`, true); }

document.addEventListener('click', event => {
  const t = event.target.closest('[data-action]'); if (!t) return;
  const a = t.dataset.action, id = t.dataset.id;
  if (['mode','today','day','prev','next'].includes(a)) resumeCalendarFollow();
  if (a === 'mode') { state.mode = id; render(); }
  if ((a === 'prev' || a === 'next') && state.mode !== 'rolling') { const n = a === 'prev' ? -1 : 1; state.date = state.mode === 'month' ? monthShift(state.date, n) : shift(state.date, n * (state.mode === 'day' ? 1 : 7)); render(); }
  if (a === 'today') { state.date = today(); render(); }
  if (a === 'day') { state.date = id; state.mode = 'day'; render(); }
  if (a === 'filter') { state.filters.has(id) ? state.filters.delete(id) : state.filters.add(id); render(); }
  if (a === 'calendar') $('#calendar').focus();
  if (a === 'notes') { $('#notes').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); $('.notes-column [data-action="add-note"]').focus(); }
  if (a === 'event' || a === 'add-event') eventEditor(a === 'event' ? id : '');
  if (a === 'icloud-refresh') calendarFeed.load(...visibleRange(), true);
  if (a === 'edit-note' || a === 'add-note') noteEditor(a === 'edit-note' ? id : '');
  if (a === 'important') { const n = data().notes.find(x => x.id === id); n.important = !n.important; n.acknowledgedAt = ''; persist(); render(); }
  if (a === 'delete-event' && !calendarCanWrite()) { toast('Der Kalender ist im Lesemodus.'); return; }
  if (a === 'delete-event' || a === 'delete-note') { const key = a === 'delete-event' ? 'events' : 'notes'; data()[key] = data()[key].filter(x => x.id !== id); persist(); closeDialog(); render(); }
  if (a === 'tasks' || a === 'shopping') location.href = a === 'tasks' ? './aufgaben.html' : './einkauf.html';
  if (a === 'clear-done') { data()[id] = data()[id].filter(x => !x.done); persist(); render(); listDialog(id); }
  if (a === 'settings') settings();
  if (a === 'weather') weatherDialog();
  if (a === 'home') { const url = safeUrl(data().settings.homeUrl); if (data().settings.homeUrl && url) window.open(url, '_blank', 'noopener,noreferrer'); else settings(); }
});
document.addEventListener('dblclick', event => { const col = event.target.closest('.day-column'); if (col && !event.target.closest('.event')) eventEditor('', col.dataset.date, col.dataset.calendar); });
document.addEventListener('change', event => {
  const t = event.target; if (!t.dataset.check) return;
  const item = data()[t.dataset.check].find(x => x.id === t.dataset.id); if (!item) return;
  item.done = t.checked; store.save(); render(); if ($('#modal').open) listDialog(t.dataset.check);
});
document.addEventListener('input', event => { const t = event.target; t.setCustomValidity?.(''); if (t.form?.dataset.form === 'event') t.form.elements.end.setCustomValidity(''); if (t.name === 'dim') $('#dim-value').textContent = t.value + '%'; });
document.addEventListener('submit', event => {
  const form = event.target, kind = form.dataset.form; if (!['event', 'note', 'list'].includes(kind)) return; event.preventDefault(); const f = new FormData(form);
  if (kind === 'event') {
    if (!calendarCanWrite()) { toast('Der Kalender ist im Lesemodus.'); return; }
    const time = String(f.get('time')), end = String(f.get('end')); if (end <= time) { form.elements.end.setCustomValidity('Das Ende muss nach dem Beginn liegen.'); form.elements.end.reportValidity(); return; }
    const value = { id: form.dataset.id || crypto.randomUUID(), title: String(f.get('title')).trim(), date: String(f.get('date')), calendar: String(f.get('calendar')), time, end, location: String(f.get('location')).trim(), description: String(f.get('description')).trim() };
    if (!value.title || !validDate(value.date)) return; const i = data().events.findIndex(e => e.id === value.id); if (i < 0) data().events.push(value); else data().events[i] = value; state.date = value.date;
  }
  if (kind === 'note') {
    const value = { id: form.dataset.id || crypto.randomUUID(), title: String(f.get('title')).trim(), text: String(f.get('text')).trim(), updatedAt: new Date().toISOString(), color: String(f.get('color')), important: f.has('important'), attention: String(f.get('attention') || 'none'), acknowledgedAt: '' }; if (!value.title || !value.text) return;
    const i = data().notes.findIndex(n => n.id === value.id); if (i < 0) data().notes.push(value); else data().notes[i] = value;
  }
  if (kind === 'list') { const title = String(f.get('title')).trim(); if (!title) return; data()[form.dataset.type].push({ id: crypto.randomUUID(), title, done: false, ...(f.has('person') ? { person: String(f.get('person')) } : {}) }); persist(); render(); listDialog(form.dataset.type); return; }
  persist(); closeDialog(); render();
});
initDialogs(); initShell(); initICloudEditor(); render(); initAttention(); initAppearance(() => data().settings);
window.addEventListener('calendar-feed', render);
window.addEventListener('icloud-events-changed', event => { if (event.detail?.date) state.date = event.detail.date; render(); });
calendarFeed.init(visibleRange);
window.addEventListener('family-data', render);
window.addEventListener('family-settings', render);
const refreshLocalEventAccess = () => {
  const form = document.querySelector('form[data-form="event"]');
  if (!form || calendarCanWrite()) return;
  const event = data().events.find(e => e.id === form.dataset.id);
  if (event) showCalendarEvent(event); else closeDialog();
};
window.addEventListener('family-data', refreshLocalEventAccess);
window.addEventListener('family-settings', refreshLocalEventAccess);
window.addEventListener('family-rewards', render);
window.addEventListener('pagehide', () => {
  const grid = $('.time-grid'), column = $('.day-column'), scroller = $('.calendar-time-layout');
  rememberCalendar(grid && column && scroller ? { key: grid.dataset.scrollKey, left: scroller.scrollLeft, hours: scroller.scrollTop / (column.getBoundingClientRect().height / Number(grid.dataset.hours)) } : null);
});
let lastWindow = JSON.stringify(gridHours());
setInterval(() => { const current = JSON.stringify(gridHours()); if ((lastWindow !== current || renderedDay !== today()) && !document.querySelector('dialog[open]')) { lastWindow = current; render(); } document.querySelectorAll('[data-dashboard-task]').forEach(el => { const t = data().tasks.find(t => t.id === el.dataset.dashboardTask); if (t) { el.className = 'dashboard-task task-' + taskState(t); el.querySelector('small').textContent = taskPeople(t) + ' · ' + countdown(t); } }); document.querySelectorAll('[data-clock]').forEach(el => el.textContent = timeNow()); document.querySelectorAll('.now-line').forEach(el => el.remove()); document.querySelectorAll('.day-column').forEach(el => el.insertAdjacentHTML('beforeend', nowLine(el.dataset.date))); followCalendarNow(); }, 15000);
