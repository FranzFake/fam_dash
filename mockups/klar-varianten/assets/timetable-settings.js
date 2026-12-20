import { store } from './data/store.js';
import { webuntis } from './data/webuntis.js';
import { resizePeriods, invalidPeriod, applyTimetableConfiguration } from './data/timetable.js';
import { subjects, subjectPresentation } from './data/subjects.js';
import { esc, field, btn } from './ui.js';
import { icon } from './icons.js';

const children = [['oskar', 'Oskar'], ['karl', 'Karl']];
const days = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];
const inputName = (id, key) => `timetable-${id}-${key}`;
const drafts = new WeakMap();
const emptyLesson = () => ({ subject: '', room: '', teacher: '' });

export function timetableSettingsSection() {
  return `<fieldset class="timetable-settings"><legend>Stundenpläne</legend><p class="hint">Kind auswählen und den Wochenplan bearbeiten. Fächer, Räume, Lehrkräfte sowie Zeiten und Pausen werden gemeinsam mit „Speichern“ übernommen.</p><datalist id="timetable-subjects">${Object.entries(subjects).map(([name, value]) => `<option value="${esc(value.label || name)}"></option>`).join('')}</datalist><div class="timetable-settings-list" aria-busy="true"><p class="hint" role="status">WebUntis-Status wird geprüft …</p></div></fieldset>`;
}

function periodRows(id, periods) {
  return periods.map((p, i) => `<div class="timetable-period-row ${p.break ? 'is-break' : ''}" data-break="${!!p.break}">${field(inputName(id, `label-${i}`), 'Stunde / Pause', p.label, 'text', 'required maxlength="30"')}${field(inputName(id, `start-${i}`), 'Beginn', p.start, 'time', 'required')}${field(inputName(id, `end-${i}`), 'Ende', p.end, 'time', 'required')}</div>`).join('');
}

function lessonColor(subject) {
  const { color } = subjectPresentation(subject);
  return subject.trim() && color !== 'neutral' ? `--lesson-bg:var(--${color}-bg);--lesson-ink:var(--${color}-ink)` : '--lesson-bg:var(--canvas);--lesson-ink:var(--muted)';
}

function lessonRows(id, periods, lessons) {
  let row = 0;
  return periods.map(period => {
    if (period.break) return `<tr class="timetable-editor-break"><th scope="row">${esc(period.start)}–${esc(period.end)}</th><td colspan="5">${esc(period.label)}</td></tr>`;
    const index = row++;
    return `<tr data-lesson-period="${index}"><th scope="row"><strong>${esc(period.label)}.</strong><small>${esc(period.start)}<br>${esc(period.end)}</small></th>${days.map((day, col) => {
      const lesson = lessons[index]?.[col] || emptyLesson(), prefix = inputName(id, `lesson-${index}-${col}`), context = `${children.find(([key]) => key === id)[1]}, ${day}, ${index + 1}. Stunde`;
      return `<td><div class="timetable-lesson-editor" data-lesson-row="${index}" data-lesson-col="${col}" style="${lessonColor(lesson.subject)}"><div class="timetable-subject-input"><input name="${prefix}-subject" data-lesson-field="subject" value="${esc(lesson.subject)}" aria-label="${context}: Fach" placeholder="Frei" list="timetable-subjects" maxlength="100" autocomplete="off">${btn('timetable-clear-lesson', icon('close'), '', '', `${context}: Stunde leeren`)}</div><div class="timetable-lesson-meta">${field(prefix + '-room', 'Raum', lesson.room, 'text', `data-lesson-field="room" maxlength="40" aria-label="${context}: Raum"`)}${field(prefix + '-teacher', 'Lehrkraft', lesson.teacher, 'text', `data-lesson-field="teacher" maxlength="80" aria-label="${context}: Lehrkraft"`)}</div></div></td>`;
    }).join('')}</tr>`;
  }).join('');
}

function childSettings(id, name, connected) {
  const p = store.data.timetables[id], periods = p.periods.filter(p => !p.break), count = periods.length;
  return `<details class="timetable-setting ${id}" id="timetable-${id}" data-timetable-child="${id}" ${connected ? '' : 'data-manual-timetable'}><summary><span class="timetable-setting-avatar">${name[0]}</span><span class="timetable-setting-title"><strong>${name}</strong><small>${connected ? 'Stundenplan wird automatisch übernommen' : `${esc(p.school)} · ${count} Stunden · Montag bis Freitag`}</small></span><span class="timetable-setting-source ${connected ? 'is-connected' : ''}">${connected ? 'WebUntis' : 'Manuell'}</span>${icon('right')}</summary><div class="timetable-setting-content">${connected ? `<p class="hint">${name}s Stundenplan ist mit WebUntis verbunden. Fächer, Räume, Lehrkräfte, Zeiten und Änderungen werden dort gepflegt und hier automatisch angezeigt. Der in der App gespeicherte manuelle Plan bleibt erhalten.</p>` : `<div class="timetable-school-fields">${field(inputName(id, 'school'), 'Schulname', p.school, 'text', 'required maxlength="100"')}${field(inputName(id, 'className'), 'Klasse', p.className, 'text', 'required maxlength="20"')}<label class="field">Stunden pro Tag<select name="${inputName(id, 'count')}" data-timetable-count="${id}">${Array.from({ length: 9 }, (_, i) => i + 2).map(n => `<option value="${n}" ${n === count ? 'selected' : ''}>${n} Stunden</option>`).join('')}</select></label></div><div class="timetable-editor-tools"><div class="timetable-editor-switch" aria-label="${name}: Bearbeitung"><button type="button" data-timetable-tab="lessons" aria-pressed="true">${icon('calendar')} Wochenplan</button><button type="button" data-timetable-tab="times" aria-pressed="false">${icon('clock')} Zeiten & Pausen</button></div><label class="timetable-meta-toggle"><input type="checkbox" data-timetable-meta> Räume & Lehrkräfte</label></div><div data-timetable-view="lessons"><p class="hint">Fach eingeben oder aus den Vorschlägen wählen. Leeres Fach = frei. Dieser Plan wiederholt sich jede Woche.</p><div class="timetable-editor-scroll" tabindex="0" aria-label="${name}: Wochenplan Montag bis Freitag"><table class="timetable-editor-table"><thead><tr><th scope="col">Stunde</th>${days.map(d => `<th scope="col">${d}</th>`).join('')}</tr></thead><tbody>${lessonRows(id, p.periods, p.lessons)}</tbody></table></div></div><div data-timetable-view="times" hidden><div class="timetable-period-labels" aria-hidden="true"><span>Stunde / Pause</span><span>Beginn</span><span>Ende</span></div><div class="timetable-periods">${periodRows(id, p.periods)}</div><p class="hint">Zeiten und Pausen gelten nur für ${name}. Beim Kürzen bleiben ausgeblendete Fächer gespeichert und erscheinen nach dem Erweitern wieder.</p></div>`}</div></details>`;
}

export async function loadTimetableSettings(form) {
  const list = form.querySelector('.timetable-settings-list');
  let status;
  try { status = await webuntis.status(); } catch {}
  if (!list.isConnected) return;
  list.innerHTML = children.map(([id, name]) => childSettings(id, name, status?.accounts?.[id]?.connected === true)).join('');
  addConnectionButton(list);
  list.querySelectorAll('[data-manual-timetable]').forEach(card => drafts.set(card, structuredClone(store.data.timetables[card.dataset.timetableChild].lessons)));
  list.setAttribute('aria-busy', 'false');
  if (!status?.accounts) list.insertAdjacentHTML('afterbegin', '<p class="hint" role="status">WebUntis ist nicht erreichbar. Hier bearbeitest du die in der App gespeicherten manuellen Pläne.</p>');
}

export function focusTimetableSettings() {
  const params = new URLSearchParams(location.search), id = params.get('kind');
  if (!children.some(([key]) => key === id)) { document.querySelector('#school-settings')?.scrollIntoView({ block: 'start' }); return; }
  const card = document.querySelector(`[data-timetable-child="${id}"]`);
  if (!card) return;
  card.open = true;
  const row = params.get('stunde'), col = params.get('tag');
  if (row !== null && col !== null && /^\d$/.test(row) && /^[0-4]$/.test(col)) {
    const input = card.querySelector(`[data-lesson-row="${row}"][data-lesson-col="${col}"] [data-lesson-field="subject"]`);
    if (input) { input.focus(); input.scrollIntoView({ block: 'center', inline: 'nearest' }); return; }
  }
  card.scrollIntoView({ block: 'start' });
}

function readPeriods(card) {
  return [...card.querySelectorAll('.timetable-period-row')].map(row => {
    const inputs = row.querySelectorAll('input');
    return { label: inputs[0].value.trim(), start: inputs[1].value, end: inputs[2].value, ...(row.dataset.break === 'true' ? { break: true } : {}) };
  });
}

function readLessons(card) {
  const lessons = structuredClone(drafts.get(card));
  card.querySelectorAll('.timetable-lesson-editor').forEach(cell => {
    const row = Number(cell.dataset.lessonRow), col = Number(cell.dataset.lessonCol);
    while (lessons.length <= row) lessons.push(Array.from({ length: 5 }, emptyLesson));
    const values = Object.fromEntries([...cell.querySelectorAll('[data-lesson-field]')].map(input => [input.dataset.lessonField, input.value.trim()]));
    lessons[row][col] = values.subject ? values : emptyLesson();
  });
  return lessons;
}

function showView(card, view) {
  card.querySelectorAll('[data-timetable-tab]').forEach(button => button.setAttribute('aria-pressed', button.dataset.timetableTab === view));
  card.querySelectorAll('[data-timetable-view]').forEach(panel => panel.hidden = panel.dataset.timetableView !== view);
  card.querySelector('.timetable-meta-toggle').hidden = view !== 'lessons';
}

function refreshLessonGrid(card, periods) {
  const lessons = readLessons(card);
  drafts.set(card, lessons);
  card.querySelector('.timetable-editor-table tbody').innerHTML = lessonRows(card.dataset.timetableChild, periods, lessons);
}

function updateSummary(card) {
  const id = card.dataset.timetableChild, school = card.querySelector(`[name="${inputName(id, 'school')}"]`).value.trim();
  card.querySelector('.timetable-setting-title small').textContent = `${school} · ${readPeriods(card).filter(p => !p.break).length} Stunden · Montag bis Freitag`;
}

export function readTimetableSettings(form) {
  const result = [];
  for (const card of form.querySelectorAll('[data-manual-timetable]')) {
    const id = card.dataset.timetableChild, periods = readPeriods(card), invalid = invalidPeriod(periods);
    if (invalid >= 0) {
      card.open = true; showView(card, 'times');
      const input = card.querySelectorAll('.timetable-period-row')[invalid].querySelector('input[type="time"]');
      input.setCustomValidity('Das Ende muss nach dem Beginn liegen. Unterricht und Pausen dürfen sich nicht überschneiden.'); input.reportValidity(); return null;
    }
    const school = form.elements[inputName(id, 'school')], className = form.elements[inputName(id, 'className')];
    for (const input of [school, className]) if (!input.value.trim()) { card.open = true; input.setCustomValidity('Bitte ausfüllen.'); input.reportValidity(); return null; }
    result.push({ id, school: school.value.trim(), className: className.value.trim(), periods, lessons: readLessons(card) });
  }
  return result;
}

export function saveTimetableSettings(configurations, data = store.data) {
  for (const config of configurations) {
    const plan = data.timetables[config.id];
    if (plan.school === config.school && plan.className === config.className && JSON.stringify(plan.periods) === JSON.stringify(config.periods) && JSON.stringify(plan.lessons) === JSON.stringify(config.lessons)) continue;
    applyTimetableConfiguration(plan, config);
  }
}

export function initTimetableSettings() {
  window.addEventListener('webuntis-connection', event => {
    const card = document.querySelector('[data-timetable-child="oskar"]');
    if (!card) return;
    const wasOpen = card.open;
    card.outerHTML = childSettings('oskar', 'Oskar', event.detail?.accounts?.oskar?.connected === true);
    const replacement = document.querySelector('[data-timetable-child="oskar"]');
    replacement.open = wasOpen;
    if (replacement.hasAttribute('data-manual-timetable')) drafts.set(replacement, structuredClone(store.data.timetables.oskar.lessons));
    addConnectionButton(replacement.parentElement);
  });
  document.addEventListener('click', event => {
    const tab = event.target.closest('[data-timetable-tab]');
    if (tab) showView(tab.closest('[data-manual-timetable]'), tab.dataset.timetableTab);
    const clear = event.target.closest('[data-action="timetable-clear-lesson"]');
    if (clear) {
      const cell = clear.closest('.timetable-lesson-editor');
      cell.querySelectorAll('input').forEach(input => input.value = '');
      cell.style.cssText = lessonColor('');
      cell.querySelector('[data-lesson-field="subject"]').focus();
    }
  });
  document.addEventListener('change', event => {
    const card = event.target.closest('[data-manual-timetable]');
    if (!card) return;
    if (event.target.matches('[data-timetable-meta]')) card.classList.toggle('show-lesson-meta', event.target.checked);
    if (event.target.dataset.timetableCount) {
      const id = card.dataset.timetableChild, count = Number(event.target.value), lessons = readLessons(card), periods = resizePeriods(readPeriods(card), count);
      drafts.set(card, lessons);
      card.querySelector('.timetable-periods').innerHTML = periodRows(id, periods);
      card.querySelector('.timetable-editor-table tbody').innerHTML = lessonRows(id, periods, lessons);
    } else if (event.target.closest('.timetable-period-row')) {
      refreshLessonGrid(card, readPeriods(card));
    }
    updateSummary(card);
  });
  document.addEventListener('input', event => {
    const card = event.target.closest('[data-manual-timetable]');
    card?.querySelectorAll('input').forEach(input => input.setCustomValidity(''));
    if (event.target.dataset.lessonField === 'subject') event.target.closest('.timetable-lesson-editor').style.cssText = lessonColor(event.target.value);
  });
  document.addEventListener('invalid', event => {
    const card = event.target.closest('[data-manual-timetable]');
    if (card) { card.open = true; if (event.target.closest('[data-timetable-view="times"]')) showView(card, 'times'); }
  }, true);
}

function addConnectionButton(list) {
  const card = list.querySelector('[data-timetable-child="oskar"]');
  if (!card || card.querySelector('[data-action="webuntis-manage"]')) return;
  card.querySelector('.timetable-setting-content').insertAdjacentHTML('afterbegin', `<div class="settings-webuntis-actions">${btn('webuntis-manage', icon('school') + (card.hasAttribute('data-manual-timetable') ? ' WebUntis verbinden' : ' WebUntis-Verbindung verwalten'), '', 'text-button')}</div>`);
}
