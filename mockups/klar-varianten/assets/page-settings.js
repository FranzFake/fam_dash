import { store } from './data/store.js';
import { attentionModes } from './attention.js';
import { esc } from './ui.js';
import { icon } from './icons.js';

export function viewPreference(name, title, options, value) {
  return `<label class="field">${title}<select name="${name}">${options.map(([id,label]) => `<option value="${id}" ${id === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>`;
}

export function notesSettings() {
  return `<section class="settings-panel"><div class="settings-panel-title">${icon('notes')}<h2>Notizen & Hinweise</h2></div><p class="hint">Hervorhebung und Aufmerksamkeit je Notiz festlegen. Der Effekt erscheint bei wichtigen, noch nicht bestätigten Hinweisen.</p><div class="settings-note-list">${store.data.notes.map((note,index) => `<div class="settings-note-row" data-note-settings="${esc(note.id)}" data-version="${note._version || 0}" data-important="${!!note.important}" data-attention="${esc(note.attention || 'none')}"><strong>${esc(note.title)}</strong><label class="settings-note-important"><input type="checkbox" name="note-important-${index}" ${note.important ? 'checked' : ''}> Wichtig</label>${viewPreference(`note-attention-${index}`, 'Aufmerksamkeit', attentionModes.map(([id,title]) => [id,title]), note.attention || 'none')}</div>`).join('') || '<p class="hint">Noch keine Notizen vorhanden.</p>'}</div><a class="settings-page-link" href="./notizen.html">Notizen & Texte bearbeiten ${icon('right')}</a></section>`;
}

export function readPagePreferences(form) {
  const read = (name, choices, fallback) => choices.includes(form.get(name)) ? form.get(name) : fallback;
  return {
    schoolStyle: read('schoolStyle', ['atelier','heft','kontrast'], 'atelier'),
    taskView: read('taskView', ['board','people','timeline'], 'board'),
    shoppingView: read('shoppingView', ['categories','lists','market'], 'categories')
  };
}

export function saveNoteSettings(form, data = store.data) {
  const changes = [];
  form.querySelectorAll('[data-note-settings]').forEach(row => {
    const important = row.querySelector('input').checked, attention = row.querySelector('select').value;
    if (!attentionModes.some(([id]) => id === attention) || (row.dataset.important === String(important) && row.dataset.attention === attention)) return;
    const note = data.notes.find(note => note.id === row.dataset.noteSettings);
    if (!note) throw Error('Eine Notiz wurde inzwischen gelöscht. Bitte App-Werte neu laden.');
    const value = {...note,important,attention,acknowledgedAt:'',updatedAt:new Date().toISOString()};
    changes.push({kind:'notes',id:note.id,version:Number(row.dataset.version),value});
  });
  return changes;
}
