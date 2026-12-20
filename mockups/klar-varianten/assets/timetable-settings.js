import { store } from './data/store.js';
import { webuntis } from './data/webuntis.js';
import { newPeriod, invalidPeriod, applyTimetableConfiguration } from './data/timetable.js';
import { usedTimetableSubjects } from './data/timetable-subjects.js';
import { subjectColorStyle } from './data/subject-colors.js';
import { refreshSubjectColors } from './subject-color-settings.js';
import { initTimetableSubjectPicker } from './timetable-subject-picker.js';
import { esc, field, btn } from './ui.js';
import { icon } from './icons.js';

const children = [['oskar', 'Oskar'], ['karl', 'Karl']];
const days = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag'];
const inputName = (id, key) => `timetable-${id}-${key}`;
const drafts = new WeakMap();
const subjectHistory = new WeakMap();
const emptyLesson = () => ({ subject: '', room: '', teacher: '' });
const emptyWeek = () => Array.from({length:5},emptyLesson);
let nextPeriodKey = 0;
const periodKey = () => 'period-' + ++nextPeriodKey;
const periodElements = card => [...card.querySelectorAll('.timetable-period-row')];

export function timetableSettingsSection() {
  return `<fieldset class="timetable-settings"><legend>Stundenpläne</legend><p class="hint">Kind auswählen und den Wochenplan bearbeiten. Fächer, Räume, Lehrkräfte sowie Zeiten und Pausen werden gemeinsam mit „Speichern“ übernommen.</p><div class="timetable-settings-list" aria-busy="true"><p class="hint" role="status">WebUntis-Status wird geprüft …</p></div></fieldset>`;
}

function periodRows(id, periods, keys) {
  return periods.map((p, i) => {
    const key = keys[i];
    return `<div class="timetable-period-row ${p.break ? 'is-break' : ''}" data-period-key="${key}"><label class="field">Zeilentyp<select name="${inputName(id, `type-${key}`)}" data-period-type aria-label="Zeilentyp"><option value="lesson" ${p.break ? '' : 'selected'}>Unterricht</option><option value="break" ${p.break ? 'selected' : ''}>Pause</option></select></label>${field(inputName(id, `label-${key}`), 'Bezeichnung', p.label, 'text', 'required maxlength="30" data-period-field="label" aria-label="Bezeichnung"')}${field(inputName(id, `start-${key}`), 'Beginn', p.start, 'time', 'required data-period-field="start" aria-label="Beginn"')}${field(inputName(id, `end-${key}`), 'Ende', p.end, 'time', 'required data-period-field="end" aria-label="Ende"')}<div class="timetable-period-actions">${btn('timetable-insert-period',icon('plus'),'','icon-button','Zeile davor einfügen')}${btn('timetable-remove-period',icon('trash'),'','icon-button','Zeile entfernen')}</div></div>`;
  }).join('');
}

function lessonColor(subject) {
  return subjectColorStyle(subject) + ';--lesson-bg:var(--subject-bg);--lesson-ink:var(--subject-ink)';
}

function lessonRows(id, periods, lessons, keys) {
  let row = 0;
  return periods.map((period,periodIndex) => {
    if (period.break) return `<tr class="timetable-editor-break"><th scope="row">${esc(period.start)}–${esc(period.end)}</th><td colspan="5">${esc(period.label)}</td></tr>`;
    const index = row++;
    return `<tr data-lesson-period="${index}" data-period-key="${keys[periodIndex]}"><th scope="row"><strong>${esc(period.label)}.</strong><small>${esc(period.start)}<br>${esc(period.end)}</small></th>${days.map((day, col) => {
      const lesson = lessons[index]?.[col] || emptyLesson(), prefix = inputName(id, `lesson-${index}-${col}`), context = `${children.find(([key]) => key === id)[1]}, ${day}, ${index + 1}. Stunde`;
      return `<td><div class="timetable-lesson-editor" data-lesson-row="${index}" data-lesson-col="${col}" style="${lessonColor(lesson.subject)}"><div class="timetable-subject-input"><input name="${prefix}-subject" data-lesson-field="subject" value="${esc(lesson.subject)}" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="timetable-subject-options" aria-label="${context}: Fach" placeholder="Frei" maxlength="100" autocomplete="off"><button type="button" data-action="timetable-subjects" aria-haspopup="listbox" aria-expanded="false" aria-controls="timetable-subject-options" aria-label="${context}: Verwendete Fächer auswählen">${icon('down')}</button>${btn('timetable-clear-lesson', icon('close'), '', '', `${context}: Stunde leeren`)}</div><div class="timetable-lesson-meta">${field(prefix + '-room', 'Raum', lesson.room, 'text', `data-lesson-field="room" maxlength="40" aria-label="${context}: Raum"`)}${field(prefix + '-teacher', 'Lehrkraft', lesson.teacher, 'text', `data-lesson-field="teacher" maxlength="80" aria-label="${context}: Lehrkraft"`)}</div></div></td>`;
    }).join('')}</tr>`;
  }).join('');
}

function childSettings(id, name, connected) {
  const p = store.data.timetables[id], count = p.periods.filter(p => !p.break).length, keys = p.periods.map(periodKey);
  return `<details class="timetable-setting ${id}" id="timetable-${id}" data-timetable-child="${id}" ${connected ? '' : 'data-manual-timetable'}><summary><span class="timetable-setting-avatar">${name[0]}</span><span class="timetable-setting-title"><strong>${name}</strong><small>${connected ? 'Stundenplan wird automatisch übernommen' : `${esc(p.school)} · ${count} Stunden · Montag bis Freitag`}</small></span><span class="timetable-setting-source ${connected ? 'is-connected' : ''}">${connected ? 'WebUntis' : 'Manuell'}</span>${icon('right')}</summary><div class="timetable-setting-content">${connected ? `<p class="hint">${name}s Stundenplan ist mit WebUntis verbunden. Fächer, Räume, Lehrkräfte, Zeiten und Änderungen werden dort gepflegt und hier automatisch angezeigt. Der in der App gespeicherte manuelle Plan bleibt erhalten.</p>` : `<div class="timetable-school-fields">${field(inputName(id, 'school'), 'Schulname', p.school, 'text', 'required maxlength="100"')}${field(inputName(id, 'className'), 'Klasse', p.className, 'text', 'required maxlength="20"')}<div class="timetable-row-count"><span>Aufbau des Tages</span><strong data-timetable-count-summary>${count} Unterricht · ${p.periods.length-count} Pausen</strong></div></div><div class="timetable-editor-tools"><div class="timetable-editor-switch" aria-label="${name}: Bearbeitung"><button type="button" data-timetable-tab="lessons" aria-pressed="true">${icon('calendar')} Wochenplan</button><button type="button" data-timetable-tab="times" aria-pressed="false">${icon('clock')} Zeiten & Pausen</button></div><label class="timetable-meta-toggle"><input type="checkbox" data-timetable-meta> Räume & Lehrkräfte</label></div><div data-timetable-view="lessons"><p class="hint">Fach eingeben oder aus den Vorschlägen wählen. Leeres Fach = frei. Dieser Plan wiederholt sich jede Woche.</p><div class="timetable-editor-scroll" tabindex="0" aria-label="${name}: Wochenplan Montag bis Freitag"><table class="timetable-editor-table"><thead><tr><th scope="col">Stunde</th>${days.map(d => `<th scope="col">${d}</th>`).join('')}</tr></thead><tbody>${lessonRows(id, p.periods, p.lessons, keys)}</tbody></table></div></div><div data-timetable-view="times" hidden><div class="timetable-period-editor"><div class="timetable-period-labels" aria-hidden="true"><span>Zeilentyp</span><span>Bezeichnung</span><span>Beginn</span><span>Ende</span><span></span></div><div class="timetable-periods">${periodRows(id, p.periods, keys)}</div></div><div class="timetable-period-add">${btn('timetable-add-period',icon('plus')+' Unterricht hinzufügen','lesson')}${btn('timetable-add-period',icon('plus')+' Pause hinzufügen','break')}</div><p class="hint">Jede Zeile ist frei als Unterricht oder Pause wählbar. Nicht benötigte Pausen entfernen. Mit + eine Zeile davor einfügen; am Ende über die Buttons ergänzen. Bestehende Zeiten werden dabei nicht verschoben. Änderungen mit „Speichern“ übernehmen.</p></div>`}</div></details>`;
}

export async function loadTimetableSettings(form) {
  const list = form.querySelector('.timetable-settings-list');
  let status;
  try { status = await webuntis.status(); } catch {}
  if (!list.isConnected) return;
  list.innerHTML = children.map(([id, name]) => childSettings(id, name, status?.accounts?.[id]?.connected === true)).join('');
  addConnectionButton(list);
  subjectHistory.set(list.closest('.timetable-settings'), usedTimetableSubjects(store.data.timetables,store.data.settings.timetableSubjects));
  list.querySelectorAll('[data-manual-timetable]').forEach(initializeDraft);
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
  if (row !== null && col !== null && /^\d{1,2}$/.test(row) && /^[0-4]$/.test(col)) {
    const input = card.querySelector(`[data-lesson-row="${row}"][data-lesson-col="${col}"] [data-lesson-field="subject"]`);
    if (input) { input.focus(); input.scrollIntoView({ block: 'center', inline: 'nearest' }); return; }
  }
  card.scrollIntoView({ block: 'start' });
}

function readPeriods(card) {
  return periodElements(card).map(row => {
    const value = name => row.querySelector(`[data-period-field="${name}"]`).value;
    return {label:value('label').trim(),start:value('start'),end:value('end'),...(row.querySelector('[data-period-type]').value === 'break' ? {break:true} : {})};
  });
}

function initializeDraft(card) {
  const plan = store.data.timetables[card.dataset.timetableChild], lessons = new Map();
  let index = 0;
  periodElements(card).forEach(row => {
    if (row.querySelector('[data-period-type]').value !== 'break') lessons.set(row.dataset.periodKey,structuredClone(plan.lessons[index++] || emptyWeek()));
  });
  drafts.set(card,{lessons,spare:structuredClone(plan.lessons.slice(index))});
  updatePeriodControls(card);
}

function readLessons(card) {
  const draft = drafts.get(card);
  card.querySelectorAll('.timetable-lesson-editor').forEach(cell => {
    const key = cell.closest('[data-period-key]').dataset.periodKey, col = Number(cell.dataset.lessonCol);
    if (!draft.lessons.has(key)) draft.lessons.set(key,emptyWeek());
    const values = Object.fromEntries([...cell.querySelectorAll('[data-lesson-field]')].map(input => [input.dataset.lessonField, input.value.trim()]));
    draft.lessons.get(key)[col] = values.subject ? values : emptyLesson();
  });
  const lessons = periodElements(card).filter(row => row.querySelector('[data-period-type]').value !== 'break').map(row => {
    if (!draft.lessons.has(row.dataset.periodKey)) draft.lessons.set(row.dataset.periodKey,emptyWeek());
    return structuredClone(draft.lessons.get(row.dataset.periodKey));
  });
  return [...lessons,...structuredClone(draft.spare.slice(0,12-lessons.length))];
}

function showView(card, view) {
  card.querySelectorAll('[data-timetable-tab]').forEach(button => button.setAttribute('aria-pressed', button.dataset.timetableTab === view));
  card.querySelectorAll('[data-timetable-view]').forEach(panel => panel.hidden = panel.dataset.timetableView !== view);
  card.querySelector('.timetable-meta-toggle').hidden = view !== 'lessons';
}

function refreshLessonGrid(card, periods) {
  const lessons = readLessons(card);
  card.querySelector('.timetable-editor-table tbody').innerHTML = lessonRows(card.dataset.timetableChild, periods, lessons,periodElements(card).map(row=>row.dataset.periodKey));
}

function updatePeriodControls(card) {
  const rows = periodElements(card), count = readPeriods(card).filter(p=>!p.break).length, full = rows.length >= 30;
  card.querySelector('[data-timetable-count-summary]').textContent = `${count} Unterricht · ${rows.length-count} Pausen`;
  for (const row of rows) {
    const select = row.querySelector('[data-period-type]'), isBreak = select.value === 'break';
    row.classList.toggle('is-break',isBreak);
    select.querySelector('[value="break"]').disabled = !isBreak && count <= 1;
    select.querySelector('[value="lesson"]').disabled = isBreak && count >= 12;
    row.querySelector('[data-action="timetable-remove-period"]').disabled = !isBreak && count <= 1;
    row.querySelector('[data-action="timetable-insert-period"]').disabled = full;
  }
  card.querySelectorAll('[data-action="timetable-add-period"]').forEach(button => { button.disabled = full || button.dataset.id === 'lesson' && count >= 12; });
}

function refreshPeriods(card) {
  let number = 0;
  periodElements(card).forEach(row => {
    if (row.querySelector('[data-period-type]').value === 'break') return;
    number++;
    const label = row.querySelector('[data-period-field="label"]');
    if (/^\d+$/.test(label.value)) label.value = String(number);
  });
  card.querySelectorAll('input,select').forEach(input=>input.setCustomValidity(''));
  refreshLessonGrid(card,readPeriods(card)); updatePeriodControls(card); updateSummary(card);
}

function addPeriod(card,index,isBreak) {
  const rows = periodElements(card), periods = readPeriods(card);
  if (rows.length >= 30 || !isBreak && periods.filter(p=>!p.break).length >= 12) return;
  const key = periodKey(), html = periodRows(card.dataset.timetableChild,[newPeriod(periods,index,isBreak)],[key]);
  if (rows[index]) rows[index].insertAdjacentHTML('beforebegin',html);
  else card.querySelector('.timetable-periods').insertAdjacentHTML('beforeend',html);
  refreshPeriods(card);
  card.querySelector(`.timetable-period-row[data-period-key="${key}"] [data-period-type]`).focus();
}

function updateSummary(card) {
  const id = card.dataset.timetableChild, school = card.querySelector(`[name="${inputName(id, 'school')}"]`).value.trim();
  card.querySelector('.timetable-setting-title small').textContent = `${school} · ${readPeriods(card).filter(p => !p.break).length} Stunden · Montag bis Freitag`;
}

export function readTimetableSettings(form) {
  const result = [];
  for (const card of form.querySelectorAll('[data-manual-timetable]')) {
    const id = card.dataset.timetableChild, periods = readPeriods(card), invalid = invalidPeriod(periods);
    const count = periods.filter(p=>!p.break).length;
    if (count < 1 || count > 12 || periods.length > 30) {
      card.open = true; showView(card,'times');
      const select = card.querySelector('[data-period-type]');
      select.setCustomValidity('Bitte 1 bis 12 Unterrichtszeilen und höchstens 30 Zeilen insgesamt anlegen.');select.reportValidity();return null;
    }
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

export function readTimetableSubjects(form) {
  const section = form.querySelector('.timetable-settings');
  return usedTimetableSubjects(store.data.timetables,[...(store.data.settings.timetableSubjects || []),...(subjectHistory.get(section) || [])],[...form.querySelectorAll('[data-lesson-field="subject"]')].map(input=>input.value));
}

export function initTimetableSettings() {
  initTimetableSubjectPicker(input => readTimetableSubjects(input.closest('form')));
  window.addEventListener('webuntis-connection', event => {
    const card = document.querySelector('[data-timetable-child="oskar"]');
    if (!card) return;
    const wasOpen = card.open;
    card.outerHTML = childSettings('oskar', 'Oskar', event.detail?.accounts?.oskar?.connected === true);
    const replacement = document.querySelector('[data-timetable-child="oskar"]');
    replacement.open = wasOpen;
    if (replacement.hasAttribute('data-manual-timetable')) initializeDraft(replacement);
    addConnectionButton(replacement.parentElement);
  });
  document.addEventListener('click', event => {
    const action = event.target.closest('[data-action]'), card = action?.closest('[data-manual-timetable]');
    if (card && action.dataset.action === 'timetable-add-period') addPeriod(card,periodElements(card).length,action.dataset.id === 'break');
    if (card && action.dataset.action === 'timetable-insert-period') {
      const index = periodElements(card).indexOf(action.closest('.timetable-period-row'));
      addPeriod(card,index,readPeriods(card).filter(p=>!p.break).length >= 12);
    }
    if (card && action.dataset.action === 'timetable-remove-period' && !action.disabled) {
      const row = action.closest('.timetable-period-row'), index = periodElements(card).indexOf(row);
      readLessons(card); row.remove(); refreshPeriods(card);
      const remaining = periodElements(card);
      remaining[Math.min(index,remaining.length-1)]?.querySelector('[data-period-type]').focus();
    }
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
    if (event.target.dataset.lessonField === 'subject') {
      const section = card.closest('.timetable-settings');
      subjectHistory.set(section,usedTimetableSubjects({},subjectHistory.get(section),[event.target.value]));
      refreshSubjectColors(card.closest('form'),[event.target.value]);
    }
    if (event.target.matches('[data-timetable-meta]')) card.classList.toggle('show-lesson-meta', event.target.checked);
    if (event.target.matches('[data-period-type]')) {
      const label = event.target.closest('.timetable-period-row').querySelector('[data-period-field="label"]');
      if (event.target.value === 'break' && /^\d+$/.test(label.value)) label.value = 'Pause';
      else if (event.target.value === 'lesson' && /pause/i.test(label.value)) label.value = '1';
      refreshPeriods(card);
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
