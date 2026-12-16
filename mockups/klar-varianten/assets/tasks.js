import { store } from './data/store.js';
import { assigneeLabel, taskPeople, taskState, countdown, localInput, inputToISO } from './data/organizer.js';
import { $, esc, btn, iconBtn, field, dialog, closeDialog, toast, initDialogs } from './ui.js';
import { icon } from './icons.js';
import { pageLayout, viewPicker } from './page-layout.js';
import { initShell } from './shell.js';
import { initAppearance } from './appearance.js';
import { initAttention } from './attention.js';
const data = () => store.data;
let filter = 'all', showDone = false, seen = new Set();
const statuses = { overdue: 'Überfällig', soon: 'Als Nächstes', open: 'Geplant', done: 'Erledigt' };
function save() { toast(store.save() ? 'Aufgaben gespeichert' : 'Nur in dieser Sitzung gespeichert'); render(); }
function dueLabel(t) { return t.dueAt ? new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(t.dueAt)) : 'Keine feste Uhrzeit'; }
function taskCard(t, compact = false) {
  const status = taskState(t);
  return `<article class="task-detail task-${status} ${compact ? 'task-horizontal' : ''} ${status === 'overdue' && t.attention === 'glow' ? 'deadline-glow' : ''}" data-task="${esc(t.id)}"><div class="task-detail-top"><span class="task-status">${icon(status === 'overdue' ? 'bell' : status === 'done' ? 'check' : 'clock')}${statuses[status]}</span>${iconBtn('task-edit', 'edit', 'Aufgabe bearbeiten', t.id)}</div><h3>${esc(t.title)}</h3>${t.description ? `<p>${esc(t.description)}</p>` : ''}<div class="assignee-badges">${t.assignees.map(id => `<span class="assignee ${esc(['oskar', 'karl'].includes(id) ? id : 'family')}"><i>${esc(assigneeLabel(id)[0])}</i>${esc(assigneeLabel(id))}</span>`).join('')}</div><div class="task-deadline"><span>${icon('clock')} ${esc(dueLabel(t))}</span><strong data-countdown="${esc(t.id)}">${esc(countdown(t))}</strong></div><div class="task-detail-actions">${btn('task-toggle', icon(t.done ? 'left' : 'check') + (t.done ? 'Wieder öffnen' : 'Erledigt'), t.id, t.done ? '' : 'task-complete')}${status === 'overdue' ? btn('task-snooze', '+10 Min.', t.id, 'snooze-button') : ''}</div></article>`;
}
function filtered() { return data().tasks.filter(t => (showDone || !t.done) && (filter === 'all' || t.assignees.includes(filter))).sort((a, b) => (Date.parse(a.dueAt) || Infinity) - (Date.parse(b.dueAt) || Infinity)); }
function allPeople() { return [...new Set(['oskar', 'karl', 'family', ...data().tasks.flatMap(t => t.assignees)])]; }
function render() {
  const tasks = filtered(), mode = data().preferences.taskView;
  let content;
  if (mode === 'board') content = `<div class="task-board">${['overdue', 'soon', 'open', ...(showDone ? ['done'] : [])].map(status => `<section class="task-lane lane-${status}"><header><i></i><h2>${statuses[status]}</h2><span>${tasks.filter(t => taskState(t) === status).length}</span></header>${tasks.filter(t => taskState(t) === status).map(t => taskCard(t)).join('') || '<p class="lane-empty">Keine Aufgaben</p>'}</section>`).join('')}</div>`;
  else if (mode === 'people') content = `<div class="task-board people-board">${allPeople().filter(id => filter === 'all' || id === filter).map(id => `<section class="task-lane"><header><span class="person-avatar ${['oskar', 'karl'].includes(id) ? id : 'family'}">${esc(assigneeLabel(id)[0])}</span><h2>${esc(assigneeLabel(id))}</h2><span>${tasks.filter(t => t.assignees.includes(id)).length}</span></header>${tasks.filter(t => t.assignees.includes(id)).map(t => taskCard(t)).join('') || '<p class="lane-empty">Keine Aufgaben</p>'}</section>`).join('')}</div>`;
  else content = `<div class="task-timeline">${tasks.map(t => taskCard(t, true)).join('') || '<p class="empty-state">Keine Aufgaben in dieser Ansicht.</p>'}</div>`;
  $('#app').innerHTML = pageLayout('tasks', 'Aufgaben', `${data().tasks.filter(t => !t.done).length} offen · ${data().tasks.filter(t => taskState(t) === 'overdue').length} überfällig`, `${btn('timer-test', icon('clock') + ' 15-Sekunden-Test', '', 'text-button')}${btn('task-add', icon('plus') + ' Aufgabe', '', 'primary')}`, `<div class="page-tools">${viewPicker('Aufgabenansicht', [['board', 'Board'], ['people', 'Personen'], ['timeline', 'Zeitliste']], mode)}<div class="task-filters"><select aria-label="Aufgaben nach Person filtern" id="person-filter"><option value="all">Alle Personen</option>${allPeople().map(id => `<option value="${esc(id)}" ${id === filter ? 'selected' : ''}>${esc(assigneeLabel(id))}</option>`).join('')}</select><button data-action="show-done" aria-pressed="${showDone}">${icon('check')}Erledigte ${showDone ? 'aus' : 'ein'}</button></div></div><div class="page-content">${content}</div>`);
}
function editor(id = '') {
  const old = data().tasks.find(t => t.id === id), t = old || { title: '', description: '', assignees: ['family'], dueAt: '', attention: 'glow' };
  dialog(old ? 'Aufgabe bearbeiten' : 'Neue Aufgabe', `<form data-form="task" data-id="${esc(id)}">${field('title', 'Aufgabe', t.title, 'text', 'required maxlength="120" autofocus')}<label class="field">Beschreibung · optional<textarea name="description" maxlength="1500">${esc(t.description || '')}</textarea></label><fieldset class="assignee-fieldset"><legend>Zugeordnet zu · mehrere möglich</legend><div class="assignee-picker">${['family', 'oskar', 'karl'].map(id => `<label><input type="checkbox" name="assignees" value="${id}" ${t.assignees.includes(id) ? 'checked' : ''}><span>${assigneeLabel(id)}</span></label>`).join('')}</div>${field('custom', 'Weitere Namen · mit Komma trennen', t.assignees.filter(id => !['family', 'oskar', 'karl'].includes(id)).join(', '), 'text', 'maxlength="120" placeholder="z. B. Mama, Papa"')}</fieldset>${field('dueAt', 'Fällig am · Uhrzeit Europe/Berlin', localInput(t.dueAt), 'datetime-local')}<div class="timer-presets"><span>Ab jetzt</span>${[10, 30, 60, 120].map(n => btn('deadline-preset', n < 60 ? n + ' Min.' : n / 60 + ' Std.', String(n))).join('')}${btn('deadline-clear', 'Ohne Frist')}</div><label class="field">Bei Ablauf<select name="attention">${[['none', 'Roter Status'], ['glow', 'Roter Status + Lichtsaum'], ['focus', 'Große Fokuskarte mit Bestätigung']].map(([id, title]) => `<option value="${id}" ${id === t.attention ? 'selected' : ''}>${title}</option>`).join('')}</select></label><div class="form-actions">${old ? btn('task-delete', 'Löschen', id, 'danger') : ''}${btn('close', 'Abbrechen')}<button type="submit" class="primary">Speichern</button></div></form>`, true);
}
function snooze(id) { const t = data().tasks.find(t => t.id === id); if (!t) return; t.dueAt = new Date(Date.now() + 600000).toISOString(); t.alertSeenAt = ''; seen.delete(id); save(); }
function checkDeadlines() {
  document.querySelectorAll('[data-countdown]').forEach(el => { const t = data().tasks.find(t => t.id === el.dataset.countdown); if (t) el.textContent = countdown(t); });
  const signature = data().tasks.map(t => t.id + taskState(t)).join('|');
  if (signature !== checkDeadlines.signature) { checkDeadlines.signature = signature; render(); }
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-action]'); if (!t) return; const a = t.dataset.action, id = t.dataset.id;
  if (a === 'page-view') { data().preferences.taskView = id; store.save(); render(); }
  if (a === 'show-done') { showDone = !showDone; render(); }
  if (a === 'task-add' || a === 'task-edit') editor(a === 'task-edit' ? id : '');
  if (a === 'task-toggle') { const task = data().tasks.find(t => t.id === id); task.done = !task.done; task.alertSeenAt = ''; seen.delete(id); save(); }
  if (a === 'task-snooze') snooze(id);
  if (a === 'task-delete') { data().tasks = data().tasks.filter(t => t.id !== id); closeDialog(); save(); }
  if (a === 'deadline-preset') { $('input[name="dueAt"]').value = localInput(new Date(Date.now() + Number(id) * 60000).toISOString()); }
  if (a === 'deadline-clear') $('input[name="dueAt"]').value = '';
  if (a === 'timer-test') { data().tasks.push({ id: crypto.randomUUID(), title: 'Test: Rucksack kontrollieren', assignees: ['oskar'], dueAt: new Date(Date.now() + 15000).toISOString(), attention: 'focus', done: false }); save(); toast('Test läuft: Hinweis erscheint in 15 Sekunden'); }
});
document.addEventListener('change', e => { if (e.target.id === 'person-filter') { filter = e.target.value; render(); } });
document.addEventListener('input', e => e.target.setCustomValidity?.(''));
document.addEventListener('submit', e => {
  const form = e.target; if (form.dataset.form !== 'task') return; e.preventDefault(); const f = new FormData(form), title = String(f.get('title')).trim(); if (!title) return;
  const assignees = [...new Set([...f.getAll('assignees'), ...String(f.get('custom')).split(',').map(s => s.trim()).filter(Boolean)])];
  if (!assignees.length) assignees.push('family');
  const dueRaw = String(f.get('dueAt')), dueAt = inputToISO(dueRaw);
  if (dueRaw && !dueAt) { form.elements.dueAt.setCustomValidity('Diese Uhrzeit ist nicht gültig. Bitte eine andere Uhrzeit wählen.'); form.elements.dueAt.reportValidity(); return; }
  const old = data().tasks.find(t => t.id === form.dataset.id), value = { id: form.dataset.id || crypto.randomUUID(), title, description: String(f.get('description')).trim(), assignees, dueAt, attention: String(f.get('attention')), done: old?.done || false, alertSeenAt: '' };
  if (old) Object.assign(old, value); else data().tasks.push(value); seen.delete(value.id); closeDialog(); save(); checkDeadlines();
});
initDialogs(); initShell(); render(); initAppearance(() => data().settings); initAttention(); window.addEventListener('family-data', render); setInterval(checkDeadlines, 1000);
