import { store } from './data/store.js';
import { subjectPresentation } from './data/subjects.js';
import { subjectColorStyle } from './data/subject-colors.js';
import { webuntis, webUntisReconnectMessage } from './data/webuntis.js';
import { today, week, label, shift, timeNow, mins } from './dates.js';
import { $, esc, btn, iconBtn, dialog, closeDialog, initDialogs } from './ui.js';
import { icon } from './icons.js';
import { initAppearance } from './appearance.js';
import { initShell } from './shell.js';
import { initAttention } from './attention.js';
import { pageLayout, viewPicker } from './page-layout.js';
import { liveEvents, timetableBounds, positionCourses, clockAt } from './data/school-events.js';
let selectedDate = today(), live = {}, errors = {}, connected = {}, loading = new Set(), requests = {};
const timetableRetries = new Map();
let checkingConnection = false, connectionError = '';
let showCancelled = store.data.preferences.showCancelled !== false;
let schoolStyle = store.data.preferences.schoolStyle;
let renderedToday = today();
const name = id => id === 'oskar' ? 'Oskar' : 'Karl';
const plan = id => live[id]?.plan || store.data.timetables[id];
const lessonStatus = l => l.parallel ? 'Zuordnung prüfen' : l.cancelled ? 'Entfällt' : l.changed ? 'Änderung' : l.room ? (l.room === 'Halle' ? 'Sporthalle' : 'Raum ' + esc(l.room)) : '–';
function dayHeading(date) {
  return `<strong class="school-day-title"><span>${label(date, { weekday: 'short' }).replace('.', '')}</span>${date === today() ? '<span class="school-today-badge">Heute</span>' : ''}</strong><small class="school-day-date">${label(date, { day: '2-digit', month: '2-digit' })}</small>`;
}
function liveWeek(id, p) {
  const all = liveEvents(p), days = week(selectedDate).slice(0, 5), bounds = timetableBounds(all), visible = all.filter(e => showCancelled || !e.cancelled);
  if (!all.length) return `<div class="school-empty">${icon('school')}<h3>Kein Unterricht in dieser Woche</h3><p>WebUntis hat für diese Woche keine Stunden geliefert.</p></div>`;
  const tickTop = t => (t - bounds.from) / (bounds.to - bounds.from) * 100;
  const course = e => {
    const state = e.cancelled ? 'Entfällt' : e.changed ? 'Änderung' : 'Findet statt', style = subjectPresentation(e.title);
    return `<button class="school-course ${style.color} ${e.cancelled ? 'course-cancelled' : 'course-active'} ${e.changed ? 'course-changed' : ''} ${mins(e.end) - mins(e.start) > 120 ? 'course-long' : ''}" data-action="live-course" data-id="${id}" data-index="${e.index}" style="${subjectColorStyle(e.title)};top:${e.top}%;height:calc(${e.height}% - 3px);left:calc(${e.left}% + 3px);width:calc(${e.width}% - 6px)" title="${esc(e.title)}${e.parts ? ' · Teilungsunterricht' : ''}" aria-label="${esc(e.title)}, ${e.start} bis ${e.end}, ${state}${e.parts ? ', Teilungsunterricht' : ''}"><span class="course-state">${icon(e.cancelled ? 'close' : e.changed ? 'info' : 'check')}${state}</span><strong>${esc(style.label)}</strong><time>${e.start}–${e.end}</time>${e.room ? `<small>${esc(e.room)}</small>` : ''}</button>`;
  };
  return `<div class="school-live-grid" style="--school-hours:${(bounds.to - bounds.from) / 60}">
    <div class="school-live-corner">Uhrzeit</div>
    ${days.map(d => `<div class="school-live-head ${d === today() ? 'is-today' : ''}" ${d === today() ? 'aria-current="date"' : ''}>${dayHeading(d)}</div>`).join('')}
    <div class="school-live-axis">${bounds.ticks.map(t => `<time style="top:${tickTop(t)}%">${clockAt(t)}</time>`).join('')}</div>
    ${days.map(d => `<div class="school-live-day ${d === today() ? 'is-today' : ''}" data-date="${d}">${bounds.ticks.slice(0, -1).map(t => `<i class="school-hour-line" style="top:${tickTop(t)}%"></i>`).join('')}${positionCourses(visible.filter(e => e.date === d), bounds).map(course).join('')}</div>`).join('')}
  </div>`;
}
function table(id) {
  const p = plan(id), days = week(selectedDate).slice(0, 5), isLive = !!live[id]; let lessonIndex = 0;
  return `<section class="school-card ${id}" aria-label="Stundenplan ${name(id)}"><header class="school-card-head"><div class="child-avatar">${name(id)[0]}<i>${icon(id === 'oskar' ? 'ball' : 'palette')}</i></div><div><h2>${name(id)}<span>${esc(isLive && p.className?.includes(' / ') ? 'Persönlicher Plan' : p.className)}</span></h2><p>${esc(p.school)}</p></div><div class="school-head-right"><span class="source-pill ${isLive ? 'live' : ''}">${isLive ? 'WebUntis · Persönlich' : p.manualConfigured ? 'Manuell' : 'Manuell · Beispiel'}</span></div></header>${loading.has(id) ? '<div class="school-status">Stundenplan wird geladen …</div>' : ''}${errors[id] ? `<div class="school-error" role="status">${icon('info')}${esc(errors[id])}<small>${isLive ? 'Darunter: zuletzt geladener WebUntis-Plan' : p.manualConfigured ? 'Darunter: manuell gepflegter Plan' : 'Darunter: manuelle Beispieldaten'}</small></div>` : ''}<div class="school-table-wrap ${isLive ? 'school-live-wrap' : ''}">${isLive ? liveWeek(id, p) : p.empty ? '<div class="school-empty">'+icon('school')+'<h3>Kein Unterricht in dieser Woche</h3><p>WebUntis hat für diese Woche keine Stunden geliefert.</p></div>' : `<table class="school-table"><thead><tr><th scope="col">Stunde<small>Zeit</small></th>${days.map(d => `<th scope="col" class="${d === today() ? 'is-today' : ''}" ${d === today() ? 'aria-current="date"' : ''}>${dayHeading(d)}</th>`).join('')}</tr></thead><tbody>${p.periods.map(period => {
    if (period.break) return `<tr class="break-row"><th scope="row"><time>${esc(period.start)}<br>${esc(period.end)}</time></th><td colspan="5">${icon(period.label === 'Mittagspause' ? 'sun' : 'leaf')}<span>${esc(period.label)}</span><small>${mins(period.end) - mins(period.start)} Min.</small></td></tr>`;
    const row = lessonIndex++;
    return `<tr><th scope="row"><strong>${esc(period.label)}</strong><time>${esc(period.start)}<br>${esc(period.end)}</time></th>${days.map((d, col) => {
      const l = p.lessons[row]?.[col] || { subject: '', room: '', teacher: '' }, style = subjectPresentation(l.subject), current = d === today() && timeNow() >= period.start && timeNow() < period.end;
      return `<td class="${d === today() ? 'is-today' : ''}"><button class="lesson ${style.color} ${l.subject ? '' : 'free-lesson'} ${l.cancelled ? 'cancelled' : ''} ${l.changed ? 'changed' : ''} ${l.parallel ? 'parallel-lesson' : ''} ${current ? 'current-lesson' : ''}" style="${subjectColorStyle(l.subject)}" data-action="${isLive ? 'live-lesson' : 'lesson'}" data-id="${id}" data-row="${row}" data-col="${col}" aria-label="${name(id)}, ${label(d, { weekday: 'long' })}, ${esc(period.label)}. Stunde: ${esc(l.subject || 'Frei')}${l.cancelled ? ', entfällt' : ''}"><span class="subject-mark">${icon(l.parallel ? 'users' : style.icon)}<b>${l.parallel ? 'Kurse' : esc(style.short)}</b></span><strong>${esc(style.label)}</strong><small>${lessonStatus(l)}</small>${current ? '<em>Jetzt</em>' : ''}</button></td>`;
    }).join('')}</tr>`;
  }).join('')}</tbody></table>`}</div><footer class="school-card-foot"><span>${isLive ? `Live · Stand ${new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }).format(new Date(live[id].updatedAt))}` : `${p.periods.filter(v => !v.break).length} Stunden · Fächer antippen für Details`}</span>${isLive ? `<div class="school-live-actions">${btn('show-cancelled', showCancelled ? 'Ausfälle ausblenden' : 'Ausfälle anzeigen', id, 'text-button')}${btn('refresh-child', 'Aktualisieren', id, 'text-button')}</div>` : ''}</footer></section>`;
}
function render() {
  renderedToday = today();
  const days = week(selectedDate), style = schoolStyle;
  const failed = connectionError || Object.keys(errors).some(id => connected[id]);
  const connectionStatus = failed ? `<div class="school-error" role="status">${connectionError ? esc(connectionError) : ''}${btn('refresh-webuntis', 'WebUntis erneut prüfen', '', 'text-button')}</div>` : '';
  $('#app').innerHTML = pageLayout('school', 'Stundenpläne', 'Oskar & Karl · Unterricht, Räume und Pausen', '', `<div class="page-tools school-tools">${viewPicker('Stundenplan-Design', [['atelier', 'Atelier'], ['heft', 'Schulheft'], ['kontrast', 'Kontrast']], style)}<div class="school-week">${iconBtn('prev', 'left', 'Vorherige Woche')}<strong>${label(days[0], { day: 'numeric' })} – ${label(days[4], { day: 'numeric', month: 'long', year: 'numeric' })}</strong>${iconBtn('next', 'right', 'Nächste Woche')}${btn('today', 'Diese Woche')}</div></div>${connectionStatus}<div class="school-two school-style-${style}" id="timetables">${table('oskar')}${table('karl')}</div>`);
}
function editLesson(id, row, col, readOnly = false) {
  const l = plan(id).lessons[row]?.[col] || { subject: '', room: '', teacher: '' };
  if (readOnly) {
    const details = course => `<section class="course-details"><h3>${esc(course.subject || 'Frei')}</h3>${course.group ? `<p class="course-group">Kurs / Gruppe: ${esc(course.group)}</p>` : ''}${course.start ? `<p>${esc(course.start)}–${esc(course.end)} Uhr</p>` : ''}${course.room ? `<p>Raum ${esc(course.room)}</p>` : ''}${course.teacher ? `<p>${esc(course.teacher)}</p>` : ''}${course.info ? `<p>${esc(course.info)}</p>` : ''}${course.cancelled ? '<strong>Diese Stunde entfällt.</strong>' : course.changed ? '<strong>Geänderter Unterricht / Vertretung.</strong>' : course.irregular ? '<p class="hint">Kennzeichnung in WebUntis: unregelmäßig.</p>' : ''}</section>`;
    return dialog('WebUntis · ' + (l.parallel ? 'Parallele Kurse' : l.subject || 'Freistunde'), `<div class="live-lesson-details">${l.parallel ? '<p class="course-warning">WebUntis liefert für diese Zeit mehrere Kurse. Es ist nicht eindeutig, welcher davon zu Oskar gehört. Die Kurse bleiben getrennt.</p>' : ''}${(l.alternatives || [l]).map(details).join('')}<p class="hint">Aus WebUntis übernommen. Änderungen werden in WebUntis gepflegt.</p></div>`, !!l.parallel);
  }
  dialog(`${name(id)} · ${['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'][col]} · ${row + 1}. Stunde`, `<div class="live-lesson-details"><h3>${esc(subjectPresentation(l.subject).label)}</h3>${l.room ? `<p>Raum ${esc(l.room)}</p>` : ''}${l.teacher ? `<p>${esc(l.teacher)}</p>` : ''}<p class="hint">Der Wochenplan wird in den PIN-geschützten Einstellungen gepflegt.</p></div>`);
}
function courseDetails(id, index) {
  const e = liveEvents(plan(id))[Number(index)]; if (!e) return;
  const details = part => `${part.room ? `<p>Raum ${esc(part.room)}</p>` : ''}${part.info && part.info !== '-' && part.info !== e.title ? `<p>${esc(part.info)}</p>` : ''}${part.teacher ? `<details class="course-teachers"><summary>Lehrkräfte anzeigen</summary><p>${esc(part.teacher)}</p></details>` : ''}`;
  dialog(e.title, `<div class="live-lesson-details"><span class="course-detail-status ${e.cancelled ? 'is-cancelled' : ''}">${icon(e.cancelled ? 'close' : 'check')}${e.cancelled ? 'Diese Stunde entfällt' : e.changed ? 'Geänderter Unterricht' : 'Findet statt'}</span><section class="course-details"><p><strong>${label(e.date, { weekday: 'long', day: 'numeric', month: 'long' })}</strong></p><p>${e.start}–${e.end} Uhr</p>${e.parts ? `<p class="course-division-label">Teilungsunterricht · ${e.parts.length} Gruppen</p>${e.parts.map((part, i) => `<section class="course-division"><h3>${esc(part.group || 'Gruppe ' + (i + 1))}</h3>${details(part)}</section>`).join('')}` : `${e.group ? `<p>Kurs: ${esc(e.group)}</p>` : ''}${details(e)}`}</section><p class="hint">Aus WebUntis übernommen.</p></div>`);
}
async function loadLive(id, refresh = false) {
  if (!connected[id]) return; const date = selectedDate, token = requests[id] = (requests[id] || 0) + 1; loading.add(id); render();
  try {
    const result = await webuntis.timetable(id, date, refresh);
    if (requests[id] !== token || selectedDate !== date) return;
    if (result.scope !== 'student') throw Error('WebUntis hat keinen bestätigten persönlichen Schülerplan geliefert. Bitte erneut verbinden.');
    live[id] = result;
    delete errors[id];
    timetableRetries.delete(id);
  } catch (error) {
    if (requests[id] !== token || selectedDate !== date) return;
    if (error.retryable) timetableRetries.set(id, Date.now() + 30000);
    else timetableRetries.delete(id);
    if (!error.retryable && !error.bridgeUnavailable) delete live[id];
    errors[id] = error.message;
    if (error.status === 401 && !error.bridgeUnavailable) connected[id] = false;
  }
  finally { if (requests[id] === token) { loading.delete(id); render(); } }
}
function navigate(n) { selectedDate = n === 0 ? today() : shift(selectedDate, n * 7); live = {}; errors = {}; timetableRetries.clear(); render(); Object.keys(connected).filter(id => connected[id]).forEach(id => loadLive(id)); }
function refreshToday() {
  if (renderedToday === today()) return;
  if (week(selectedDate)[0] === week(renderedToday)[0]) navigate(0);
  else render();
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshToday(); });
setInterval(refreshToday, 60000);
document.addEventListener('click', e => {
  const t = e.target.closest('[data-action]'); if (!t) return; const a = t.dataset.action, id = t.dataset.id;
  if (a === 'page-view') { schoolStyle = id; render(); }
  if (a === 'lesson' || a === 'live-lesson') editLesson(id, Number(t.dataset.row), Number(t.dataset.col), a === 'live-lesson');
  if (a === 'live-course') courseDetails(id, t.dataset.index);
  if (a === 'show-cancelled') { showCancelled = !showCancelled; store.data.preferences.showCancelled = showCancelled; store.save(); render(); }
  if (a === 'prev' || a === 'next' || a === 'today') navigate(a === 'prev' ? -1 : a === 'next' ? 1 : 0);
  if (a === 'refresh-child') { if ($('#modal').open) closeDialog(); loadLive(id, true); }
  if (a === 'refresh-webuntis') void refreshWebUntis(true);
});
initDialogs(); initShell(); render(); initAppearance(() => store.data.settings); initAttention(); window.addEventListener('family-data', render); window.addEventListener('family-settings', () => { schoolStyle = store.data.preferences.schoolStyle; render(); });
async function refreshWebUntis(force = false) {
  if (checkingConnection) return;
  checkingConnection = true;
  try {
    const status = await webuntis.status();
    if (status.apiVersion !== 2 || !status.accounts) throw Error('Der WebUntis-Dienst im Add-on muss aktualisiert werden.');
    let updated = Boolean(connectionError);
    connectionError = '';
    const reload = [];
    for (const [id, account] of Object.entries(status.accounts)) {
      const wasConnected = Boolean(connected[id]);
      connected[id] = account.connected && account.scope === 'student';
      if (wasConnected !== Boolean(connected[id])) updated = true;
      if (connected[id]) {
        if (!loading.has(id) && (force || !wasConnected || Date.now() >= (timetableRetries.get(id) ?? Infinity))) reload.push(id);
      } else if (account.saved) {
        const message = webUntisReconnectMessage(account);
        if (errors[id] !== message) updated = true;
        errors[id] = message;
        timetableRetries.delete(id);
      } else if (live[id] || errors[id]) {
        delete live[id]; delete errors[id]; timetableRetries.delete(id);
        updated = true;
      }
    }
    if (updated) render();
    for (const id of reload) void loadLive(id, force);
  } catch (error) {
    if (connectionError !== error.message) { connectionError = error.message; render(); }
  } finally {
    checkingConnection = false;
  }
}
void refreshWebUntis();
setInterval(() => { if (!document.querySelector('dialog[open]')) Object.keys(connected).filter(id => connected[id] && !loading.has(id)).forEach(id => loadLive(id, true)); }, 5 * 60000);
setInterval(() => {
  if (document.visibilityState === 'visible' && !document.querySelector('dialog[open]')) void refreshWebUntis();
}, 15000);
