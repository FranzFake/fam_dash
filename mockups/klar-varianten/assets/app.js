import { initNoteEditor } from './note-editor.js';
import { store } from './data/store.js';
import { weatherFeed, initWeather } from './data/weather.js';
import { weatherHeader } from './weather-view.js';
import { openWeatherDialog } from './weather-dialog.js';
import { rewardCard } from './rewards-view.js';
import { calendarReturn, rememberCalendar } from './calendar-return.js';
import { today, dateObj, shift, week, label, timeNow, mins, validDate, monthShift } from './dates.js';
import { $, esc, people, person, btn, iconBtn, toast, initDialogs, safeUrl, themeControls } from './ui.js';
import { icon } from './icons.js';
import { initAppearance } from './appearance.js';
import { navigation as sharedNavigation, initShell, settings as sharedSettings } from './shell.js';
import { noteCard, initAttention } from './attention.js';
import { taskPeople, taskState, countdown } from './data/organizer.js';
import { calendarFeed } from './data/calendar-feed.js';
import { calendarPalette, normalizeCalendarColor } from './data/calendar-colors.js';
import { nightPalette } from './data/appearance-preferences.js';
import { showCalendarEvent } from './calendar-event-details.js';
import { editICloudEvent, initICloudEditor } from './icloud-editor.js';
import { calendarPreferences } from './data/calendar-preferences.js';
import { allDayLayout, isMultiDay } from './data/all-day-layout.js';
import { calendarCanWrite } from './data/calendar-access.js';
import { followCalendarNow, watchCalendarScroll, resumeCalendarFollow, sizeDynamicCalendar } from './calendar-scroll.js';
import { wasteSlot, initWaste, wasteCalendarBadges } from './waste-view.js';
import { navigateApp } from './page-navigation.js';

const params = new URLSearchParams(location.search);
const requestedMode = params.get('view') === 'workweek' ? 'rolling' : params.get('view');
const state = { mode: ['day', 'rolling', 'week', 'month'].includes(requestedMode) ? requestedMode : 'rolling', date: validDate(params.get('date')) ? params.get('date') : today(), hiddenCalendars: new Set() };
const data = () => store.data;
const preferences = () => calendarPreferences(data().settings);
const rollingDates = () => Array.from({ length: preferences().rollingDays }, (_, i) => shift(state.date, i));
let renderedDay = today();
let entryScroll = calendarReturn().href === './' + location.pathname.split('/').at(-1) + location.search + location.hash ? calendarReturn().scroll : null;
const allEvents = () => calendarFeed.events();
const isSubscription = id => id.startsWith('ics-');
const calendarClass = id => isSubscription(id) ? 'subscription' : id;
const calendarVisible = id => !state.hiddenCalendars.has(id);
const subscriptionCalendars = () => calendarFeed.state.subscriptions.map(item => ({ ...item, id: 'ics-' + item.id }));
const subscriptionStyles = new Map();
const subscriptionStyle = id => subscriptionStyles.get(id) || '';
const subscriptionStyleAttr = id => subscriptionStyles.has(id) ? ` style="${subscriptionStyle(id)}"` : '';
function updateSubscriptionStyles() {
  subscriptionStyles.clear();
  const colors = subscriptionCalendars().map(({ id, color }) => [id, normalizeCalendarColor(color)]).filter(([, color]) => color);
  if (!colors.length) return;
  const settings = data().settings;
  const surface = nightPalette(settings.nightDarkness, settings).panel;
  for (const [id, color] of colors) {
    const vars = ['day', 'night'].flatMap(theme => Object.entries(calendarPalette(color, theme, surface))
      .map(([part, value]) => `--subscription-${theme}-${part}:${value}`));
    subscriptionStyles.set(id, vars.join(';') + ';');
  }
}
const calendarLabel = id => isSubscription(id) ? subscriptionCalendars().find(item => item.id === id)?.name || 'Kalender-Abo' : person(id).name;
const events = (date, calendar) => allEvents().filter(e => e.date === date && calendarVisible(e.calendar) && (!calendar || calendar === e.calendar)).sort((a, b) => a.time.localeCompare(b.time));
function visibleRange() {
  if (state.mode === 'rolling') return [state.date, shift(state.date, preferences().rollingDays)];
  if (state.mode === 'day') return [state.date, shift(state.date, 1)];
  if (state.mode === 'month') return [week(state.date.slice(0, 8) + '01')[0], shift(week(shift(monthShift(state.date, 1), -1))[6], 1)];
  return [week(state.date)[0], shift(week(state.date)[6], 1)];
}

function navigation() {
  return sharedNavigation('calendar');
}
function clock() { return `<div class="clock-block"><time class="clock" data-clock>${timeNow()}</time><span>${label(today(), { weekday: 'short', day: 'numeric', month: 'long' })}</span></div>`; }
function header() {
  return `<header class="masthead"><div class="page-name"><h1>Familienkalender</h1><span>Familie · Oskar · Karl</span></div><div class="header-controls">${themeControls()}</div></header><section class="overview weather-outlook" aria-label="Uhrzeit und Wetter">${clock()}${weatherHeader()}</section>`;
}
function rangeTitle() {
  const days = state.mode === 'rolling' ? rollingDates() : week(state.date);
  if (state.mode === 'day') return label(state.date, { weekday: 'long', day: 'numeric', month: 'long' });
  if (state.mode === 'month') return label(state.date, { month: 'long', year: 'numeric' });
  return `${label(days[0], { day: 'numeric', ...(days[0].slice(0, 7) !== days.at(-1).slice(0, 7) ? { month: 'short' } : {}) })} – ${label(days.at(-1), { day: 'numeric', month: 'long', year: 'numeric' })}`;
}
function calendarFilter({ id, name, error }) {
  return `<button class="legend-item ${calendarClass(id)}" data-action="filter" data-id="${esc(id)}" aria-pressed="${calendarVisible(id)}"${subscriptionStyleAttr(id)}${isSubscription(id) ? ` title="${esc(error ? `${name}: ${error}` : name)}"` : ''}><i class="dot"></i><span class="legend-name">${esc(name)}</span>${calendarVisible(id) ? '' : '<small>aus</small>'}</button>`;
}
function calendarFilters() {
  const sources = subscriptionCalendars();
  const message = calendarFeed.state.subscriptionError || (sources.some(item => item.error) ? 'Ein Kalender-Abo konnte nicht aktualisiert werden.' : '');
  return `<div class="legend-filters" role="group" aria-label="Kalender ein- und ausblenden">${[...people, ...sources].map(calendarFilter).join('')}${message ? `<a href="./einstellungen.html#calendar-subscriptions" class="calendar-subscription-warning" aria-label="${esc(message)} Kalender-Abos in den Einstellungen prüfen." title="${esc(message)}">${icon('info')}</a>` : ''}</div>`;
}
function sourceControl() {
  const cloud = calendarFeed.usingICloud, feed = calendarFeed.state;
  const text = feed.loading ? 'Lädt …' : feed.error && cloud ? 'Verbindung prüfen' : cloud ? 'iCloud' : 'Nicht verbunden';
  return `<span class="calendar-source ${cloud && !feed.error ? 'connected' : ''}">${icon('cloud')}<span>${text}</span></span>${cloud && feed.status?.configured ? iconBtn('icloud-refresh', 'refresh', 'Kalender aktualisieren', '', 'calendar-refresh') : ''}`;
}
function calendar() {
  return `<section class="calendar-card" id="calendar" tabindex="-1" aria-label="Familienkalender"><div class="calendar-toolbar"><div class="calendar-title-group"><h2>${rangeTitle()}</h2><div class="calendar-header-meta"><span class="kw-label">${calendarMeta()}</span>${calendarFilters()}</div></div><div class="calendar-paging">${iconBtn('prev', 'left', state.mode === 'rolling' ? 'Eine Woche zurück' : 'Vorheriger Zeitraum')}${iconBtn('next', 'right', state.mode === 'rolling' ? 'Eine Woche vor' : 'Nächster Zeitraum')}${btn('today', 'Heute', '', 'today-button')}</div><div class="view-switch" role="group" aria-label="Kalenderansicht">${[['day', 'Tag'], ['rolling', `Rollierend · ${preferences().rollingDays} Tage`], ['week', 'Woche'], ['month', 'Monat']].map(([id, name]) => `<button class="icon-button" data-action="mode" data-id="${id}" aria-label="${name}" title="${name}" aria-pressed="${state.mode === id}">${icon(id)}</button>`).join('')}</div>${calendarCanWrite() ? btn('add-event', icon('plus') + '<span>Termin</span>', '', 'primary') : '<span class="calendar-access-label" title="Bearbeiten unter Einstellungen → Kalender freigeben">' + icon('lock') + ' Nur Lesen</span>'}</div><div class="calendar-body ${state.mode === 'month' ? 'month-body' : ''}">${state.mode === 'month' ? monthGrid() : timeGrid()}</div></section>`;
}
function calendarMeta() { return state.mode === 'rolling' ? `${preferences().rollingDays} Tage ab ${state.date === today() ? 'heute' : label(state.date, { day: 'numeric', month: 'short' })}` : `KW ${weekNumber(state.date)}`; }
function weekNumber(d) { const x = dateObj(d); x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7)); return Math.ceil((((x - new Date(Date.UTC(x.getUTCFullYear(), 0, 1))) / 86400000) + 1) / 7); }
const weekendClass = date => [0, 6].includes(dateObj(date).getUTCDay()) ? 'is-weekend' : '';
const calendarColumns = () => state.mode === 'day'
  ? [...people, ...subscriptionCalendars()].filter(p => calendarVisible(p.id)).map(p => ({ date: state.date, calendar: p.id, name: p.name }))
  : (state.mode === 'rolling' ? rollingDates() : week(state.date)).map(date => ({ date }));
function timeGrid() {
  return `<div class="calendar-time-layout" tabindex="0" role="region" aria-label="Kalender · zum Scrollen wischen">${timedGrid()}</div>`;
}
function allDayButton({ event: e, first, last, lane, continuesBefore, continuesAfter }) {
  const range = isMultiDay(e) ? ` · ${label(e.startDate, { day: 'numeric', month: 'short' })} bis ${label(shift(e.endDate, -1), { day: 'numeric', month: 'short' })}` : '';
  const title = esc(e.title + range);
  return `<button class="all-day-event calendar-span ${calendarClass(e.calendar)}${continuesBefore ? ' continues-before' : ''}${continuesAfter ? ' continues-after' : ''}" style="${subscriptionStyle(e.calendar)}grid-column:${first + 1}/${last + 2};grid-row:${lane + 1}" data-action="event" data-id="${esc(e.id)}" title="${title}" aria-label="${title} · ${esc(calendarLabel(e.calendar))} · Ganztägig"><span>${esc(e.title)}</span></button>`;
}
function allDayStrip(columns, { segments, rows }) {
  if (!rows) return '';
  const cells = columns.map((c, i) => `<div aria-hidden="true" class="all-day-cell ${weekendClass(c.date)} ${c.date === today() ? 'is-today' : ''}" style="grid-column:${i + 1}"></div>`).join('');
  return `<div class="all-day-label">Ganztägig</div><div class="all-day-strip" style="--all-day-rows:${rows}">${cells}${segments.map(allDayButton).join('')}</div>`;
}
function timedGrid() {
  const columns = calendarColumns();
  if (!columns.length) return '<div class="empty-state">Alle Kalender sind ausgeblendet. Einen Kalender in der Legende aktivieren.</div>';
  const { from, to } = gridHours(), hours = to - from;
  const dayEvents = columns.map(c => events(c.date, c.calendar));
  const allDay = allDayLayout(dayEvents.map(list => list.filter(e => e.allDay)), state.mode !== 'day');
  const {hourHeight:height, dynamicHourHeightMax:maxHeight} = preferences();
  const dynamic = height === 'dynamic';
  const key = `${state.mode}/${columns[0].date}`;
  return `<div class="time-grid ${state.mode === 'day' ? 'day' : 'week'} ${dynamic ? 'dynamic-hours fixed-hours' : height ? 'fixed-hours' : ''} ${allDay.rows ? 'has-all-day' : ''}" data-scroll-key="${key}" data-hours="${hours}" data-from="${from}" data-to="${to}" data-max-height="${maxHeight}" style="--columns:${columns.length};--hours:${hours};--hour-height:${dynamic ? 0 : height}px"><div class="time-head">Uhrzeit</div>${columns.map(c => `<button class="day-head ${weekendClass(c.date)} ${c.date === today() ? 'is-today' : ''} ${c.calendar ? calendarClass(c.calendar) : ''}"${subscriptionStyleAttr(c.calendar)} data-action="day" data-id="${c.date}" aria-label="${esc(c.name || label(c.date, { weekday: 'long' }))}, ${label(c.date, { day: 'numeric', month: 'long' })}"><span>${esc(c.name || label(c.date, { weekday: 'short' }).replace('.', ''))}</span><strong>${label(c.date, { day: '2-digit' })}</strong>${!c.calendar||c.calendar==='family'?wasteCalendarBadges(c.date):''}${c.date === today() ? '<i>Heute</i>' : ''}</button>`).join('')}${allDayStrip(columns, allDay)}<div class="time-axis">${Array.from({ length: hours }, (_, i) => `<time style="top:${i / hours * 100}%">${String(i + from).padStart(2, '0')}:00</time>`).join('')}</div>${columns.map((c, i) => `<div class="day-column ${weekendClass(c.date)} ${c.date === today() ? 'is-today' : ''}" data-date="${c.date}" data-calendar="${c.calendar || 'family'}">${layoutEvents(dayEvents[i])}${nowLine(c.date)}</div>`).join('')}</div>`;
}
function gridHours() {
  const hour = Math.floor(mins(timeNow()) / 60);
  const [from, to] = visibleRange();
  const visible = allEvents().filter(e => !e.allDay && e.date >= from && e.date < to && (!isSubscription(e.calendar) || calendarVisible(e.calendar)));
  const currentDate = today();
  const followsToday = preferences().hourHeight === 'dynamic' && currentDate >= from && currentDate < to;
  return {
    from: Math.min(7, hour, ...visible.map(e => Math.floor(mins(e.time) / 60))),
    to: Math.max(followsToday ? 24 : 21, hour + 1, ...visible.map(e => Math.ceil(mins(e.end) / 60)))
  };
}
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
      return `<button class="event ${calendarClass(e.calendar)} ${finish - start <= 60 ? 'short' : ''}" data-action="event" data-id="${esc(e.id)}" style="${subscriptionStyle(e.calendar)}top:${(start - startMinutes) / span * 100}%;height:calc(${(finish - start) / span * 100}% - 3px);left:calc(${lane * 100 / lanes.length}% + 3px);width:calc(${100 / lanes.length}% - 6px)" aria-label="${esc(e.title)} · ${esc(calendarLabel(e.calendar))} · ${e.time} bis ${e.end}"><time>${e.time}–${e.end}</time><strong>${esc(e.title)}</strong>${e.location ? `<small>${esc(e.location)}</small>` : ''}</button>`;
    }).join(''); group = [];
  }
  for (const e of items) { if (mins(e.time) >= end) flush(); group.push(e); end = Math.max(group.length === 1 ? 0 : end, mins(e.end)); } flush(); return result;
}
function nowLine(d) { const m = mins(timeNow()), { from, to } = gridHours(); return d === today() ? `<div class="now-line" style="top:${(m - from * 60) / ((to - from) * 60) * 100}%" aria-label="Aktuelle Uhrzeit ${timeNow()}"><span>${timeNow()}</span></div>` : ''; }
function monthGrid() {
  const first = state.date.slice(0, 8) + '01', start = week(first)[0];
  const last = shift(monthShift(first, 1), -1), count = ((dateObj(week(last)[6]) - dateObj(start)) / 86400000) + 1, preview = count === 42 ? 2 : 3;
  const weeks = Array.from({ length: count / 7 }, (_, i) => monthWeek(week(shift(start, i * 7)), preview));
  return `<div class="month-weekdays">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((n, i) => `<span class="${i >= 5 ? 'is-weekend' : ''}">${n}</span>`).join('')}</div><div class="month-grid">${weeks.join('')}</div>`;
}
function monthWeek(dates, preview) {
  const lists = dates.map(d => events(d));
  const spansMonth = e => isMultiDay(e) && e.occurrenceId;
  const { segments, rows } = allDayLayout(lists.map(list => list.filter(spansMonth)));
  const cells = dates.map((d, i) => {
    const list = lists[i].filter(e => !spansMonth(e));
    return `<div class="month-cell ${weekendClass(d)} ${d.slice(0, 7) !== state.date.slice(0, 7) ? 'outside' : ''} ${d === today() ? 'is-today' : ''}"><button class="month-day" data-action="day" data-id="${d}" aria-label="${label(d, { weekday: 'long', day: 'numeric', month: 'long' })}, ${lists[i].length} Termine"><span class="month-date-row"><span class="month-date">${Number(d.slice(-2))}</span>${wasteCalendarBadges(d)}</span><span class="month-events">${list.slice(0, preview).map(e => `<span class="month-event ${calendarClass(e.calendar)}${e.allDay ? ' is-all-day' : ''}"${subscriptionStyleAttr(e.calendar)}><i class="dot"></i><time>${e.allDay ? 'Ganzt.' : e.time}</time><span>${esc(e.title)}</span></span>`).join('')}${list.length > preview ? `<span class="more-events">+${list.length - preview} weitere</span>` : ''}</span></button></div>`;
  }).join('');
  return `<div class="month-week" style="--all-day-rows:${rows}">${cells}${rows ? `<div class="month-spans">${segments.map(allDayButton).join('')}</div>` : ''}</div>`;
}
function notes() {
  const tasks = data().tasks.filter(t => !t.done);
  const taskCard = tasks.length ? `<section class="task-card"><div class="section-heading"><h2>Aufgaben <span>${tasks.length}</span></h2><a class="icon-button" href="./aufgaben.html" aria-label="Aufgabenseite öffnen">${icon('arrow')}</a></div>${tasks.slice(0, 2).map(t => `<a href="./aufgaben.html" class="dashboard-task task-${taskState(t)}" data-dashboard-task="${esc(t.id)}"><i class="dot"></i><span>${esc(t.title)}<small>${esc(taskPeople(t))} · ${esc(countdown(t))}</small></span>${icon('right')}</a>`).join('')}</section>` : '';
  return `<aside class="notes-column" id="notes" aria-label="Notizen und Hinweise"><div class="section-heading"><h2>Notizen & Hinweise</h2><div class="heading-actions">${iconBtn('add-note', 'plus', 'Notiz hinzufügen')}</div></div><div class="notes-stack">${[...data().notes].sort((a, b) => Number(b.important) - Number(a.important)).map(noteCard).join('')}${wasteSlot()}</div>${rewardCard()}${taskCard}</aside>`;
}
function render() {
  updateSubscriptionStyles();
  const previousLegend = $('.calendar-header-meta .legend-filters');
  const legendScroll = previousLegend?.scrollLeft || 0;
  const focusedFilter = previousLegend?.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  const scroller = $('.calendar-time-layout'), oldGrid = $('.time-grid'), oldColumn = $('.day-column');
  const scroll = scroller && oldColumn ? { key: oldGrid.dataset.scrollKey, left: scroller.scrollLeft, hours: scroller.scrollTop / (oldColumn.getBoundingClientRect().height / Number(oldGrid.dataset.hours)) } : entryScroll;
  entryScroll = null;
  if (state.mode === 'rolling' && state.date === renderedDay) state.date = today();
  renderedDay = today();
  $('#app').innerHTML = `<div class="app-shell kompakt">${navigation()}<main class="main">${header()}<div class="workspace">${calendar()}${notes()}</div></main></div>`;
  const legend = $('.calendar-header-meta .legend-filters');
  legend.scrollLeft = legendScroll;
  if (focusedFilter) [...legend.querySelectorAll('[data-action="filter"]')].find(filter => filter.dataset.id === focusedFilter)?.focus({ preventScroll: true });
  $('#calendar .calendar-paging').insertAdjacentHTML('beforebegin', `<div class="calendar-source-controls">${sourceControl()}</div>`);
  if (calendarFeed.state.error) $('#calendar .calendar-toolbar').insertAdjacentHTML('afterend', `<div class="calendar-sync-error" role="status">${esc(calendarFeed.state.error)} Verbindung unter Einstellungen → Kalender prüfen.</div>`);
  const dynamicLayout = sizeDynamicCalendar();
  if (scroll && scroll.key === $('.time-grid')?.dataset.scrollKey) {
    const next = $('.calendar-time-layout');
    next.scrollTop = scroll.hours * (dynamicLayout?.hourHeight ?? ($('.day-column').getBoundingClientRect().height / Number($('.time-grid').dataset.hours)));
    next.scrollLeft = scroll.left;
  }
  watchCalendarScroll(!scroll || scroll.key !== $('.time-grid')?.dataset.scrollKey);
  const url = new URL(location.href); url.searchParams.set('view', state.mode); url.searchParams.set('date', state.date); history.replaceState(null, '', url);
  window.dispatchEvent(new Event('family-render'));
  queueMicrotask(() => calendarFeed.load(...visibleRange()));
}
function eventEditor(id = '', date = state.date, calendar = 'family') {
  const remote = allEvents().find(e => e.id === id);
  if (remote?.source === 'subscription') {
    return showCalendarEvent(remote, 'Dieser Termin wird vom abonnierten Kalender aktualisiert.', calendarLabel(remote.calendar));
  }
  if (isSubscription(calendar)) return;
  if (remote?.source === 'icloud' || calendarFeed.usingICloud) return editICloudEvent(remote, date, calendar);
  toast('Kalendertermine werden in iCloud gespeichert. Bitte iCloud unter Einstellungen → Kalender verbinden.');
}
function settings() { sharedSettings(); }

document.addEventListener('click', event => {
  const t = event.target.closest('[data-action]'); if (!t) return;
  const a = t.dataset.action, id = t.dataset.id;
  if (['mode','today','day','prev','next'].includes(a)) resumeCalendarFollow();
  if (a === 'mode') { if (id === 'rolling' && state.mode !== 'rolling') state.date = today(); state.mode = id; render(); }
  if (a === 'prev' || a === 'next') { const n = a === 'prev' ? -1 : 1; state.date = state.mode === 'month' ? monthShift(state.date, n) : shift(state.date, n * (state.mode === 'day' ? 1 : 7)); render(); }
  if (a === 'today') { state.date = today(); render(); }
  if (a === 'day') { state.date = id; state.mode = 'day'; render(); }
  if (a === 'filter') { calendarVisible(id) ? state.hiddenCalendars.add(id) : state.hiddenCalendars.delete(id); render(); }
  if (a === 'calendar') $('#calendar').focus();
  if (a === 'notes') navigateApp('./notizen.html');
  if (a === 'event' || a === 'add-event') eventEditor(a === 'event' ? id : '');
  if (a === 'icloud-refresh') calendarFeed.load(...visibleRange(), true);
  if (a === 'tasks' || a === 'shopping') navigateApp(a === 'tasks' ? './aufgaben.html' : './einkauf.html');
  if (a === 'settings') settings();
  if (a === 'weather' || a === 'weather-radar') openWeatherDialog({ radar: a === 'weather-radar' });
  if (a === 'weather-forecast') openWeatherDialog({ forecast: true });
  if (a === 'weather-refresh') weatherFeed.load(data().settings.location, { force: true });
  if (a === 'home') { const url = safeUrl(data().settings.homeUrl); if (data().settings.homeUrl && url) window.open(url, '_blank', 'noopener,noreferrer'); else settings(); }
});
document.addEventListener('dblclick', event => { const col = event.target.closest('.day-column'); if (col && !event.target.closest('.event')) eventEditor('', col.dataset.date, col.dataset.calendar); });
initDialogs(); initShell(); initNoteEditor(); initICloudEditor(); render(); initWaste(); initAttention(); initAppearance(() => data().settings);
window.addEventListener('calendar-feed', render);
window.addEventListener('icloud-events-changed', event => { if (event.detail?.date) state.date = event.detail.date; render(); });
calendarFeed.init(visibleRange);
window.addEventListener('family-data', render);
window.addEventListener('family-settings', render);
weatherFeed.subscribe(() => {
  // Refresh only the weather: calendar scroll positions and open forms stay intact.
  const overview = $('.weather-outlook');
  if (overview) overview.innerHTML = clock() + weatherHeader();
});
initWeather(() => data().settings.location);
window.addEventListener('family-rewards', render);
function rememberCalendarView() {
  const grid = $('.time-grid'), column = $('.day-column'), scroller = $('.calendar-time-layout');
  rememberCalendar(grid && column && scroller ? { key: grid.dataset.scrollKey, left: scroller.scrollLeft, hours: scroller.scrollTop / (column.getBoundingClientRect().height / Number(grid.dataset.hours)) } : null);
}
window.addEventListener('pagehide',rememberCalendarView);
window.addEventListener('dashboard-before-navigate',rememberCalendarView);
let lastWindow = JSON.stringify(gridHours());
setInterval(() => { const current = JSON.stringify(gridHours()); if ((lastWindow !== current || renderedDay !== today()) && !document.querySelector('dialog[open]')) { lastWindow = current; render(); } document.querySelectorAll('[data-dashboard-task]').forEach(el => { const t = data().tasks.find(t => t.id === el.dataset.dashboardTask); if (t) { el.className = 'dashboard-task task-' + taskState(t); el.querySelector('small').textContent = taskPeople(t) + ' · ' + countdown(t); } }); document.querySelectorAll('[data-clock]').forEach(el => el.textContent = timeNow()); document.querySelectorAll('.now-line').forEach(el => el.remove()); document.querySelectorAll('.day-column').forEach(el => el.insertAdjacentHTML('beforeend', nowLine(el.dataset.date))); followCalendarNow(); }, 15000);
