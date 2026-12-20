import { store } from './data/store.js';
import { $, btn, initDialogs } from './ui.js';
import { icon } from './icons.js';
import { pageLayout } from './page-layout.js';
import { initShell } from './shell.js';
import { initAppearance } from './appearance.js';
import { noteCard, initAttention } from './attention.js';
import { initNoteEditor } from './note-editor.js';

function render() {
  const notes = [...store.data.notes].sort((a,b) => Number(b.important && !b.acknowledgedAt) - Number(a.important && !a.acknowledgedAt));
  const important = notes.filter(note => note.important && !note.acknowledgedAt).length;
  const subtitle = `${notes.length} ${notes.length === 1 ? 'Notiz' : 'Notizen'} · ${important} wichtig`;
  const actions = btn('add-note',icon('plus') + ' Neue Notiz','','primary');
  const content = notes.length ? `<div class="notes-grid" aria-label="Alle Notizen und Hinweise">${notes.map(noteCard).join('')}</div>` : `<div class="notes-empty"><span>${icon('notes')}</span><h2>Noch keine Notizen</h2><p>Hier ist Platz für Hinweise und Nachrichten.</p>${btn('add-note',icon('plus') + ' Erste Notiz erstellen','','primary')}</div>`;
  $('#app').innerHTML = pageLayout('notes','Notizen','Alle Hinweise und Nachrichten · ' + subtitle,actions,`<div class="page-content notes-content">${content}</div>`);
}

initDialogs(); initShell(); initNoteEditor(); render();
initAppearance(() => store.data.settings); initAttention();
window.addEventListener('family-data',render);
window.addEventListener('family-settings',render);
