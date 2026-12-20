import { store, organizer } from './data/store.js';
import { esc, btn, field, dialog, closeDialog, toast } from './ui.js';
import { attentionFields, attentionModes } from './attention.js';
import { recordId } from './data/record-id.js';
const data = () => store.data;

export function noteEditor(id = '') {
  const existing = data().notes.find(n => n.id === id), n = existing || { title: '', text: '', color: 'yellow', important: false, animate: false };
  dialog(existing ? 'Notiz bearbeiten' : 'Neue Notiz', `<form data-form="note" data-id="${esc(id)}" data-version="${existing?._version || 0}">${field('title', 'Titel', n.title, 'text', 'required maxlength="100" autofocus')}<label class="field">Text<textarea name="text" required maxlength="2000">${esc(n.text)}</textarea></label><label class="field">Farbe<select name="color">${[['yellow', 'Gelb'], ['blue', 'Blau'], ['coral', 'Koralle'], ['green', 'Grün']].map(([v, t]) => `<option value="${v}" ${v === n.color ? 'selected' : ''}>${t}</option>`).join('')}</select></label><label class="task-row"><input type="checkbox" name="important" ${n.important ? 'checked' : ''}><span>Als wichtig hervorheben</span></label>${attentionFields(n)}<p class="form-error" role="alert" data-note-error hidden></p><div class="form-actions">${existing ? btn('delete-note', 'Löschen', id, 'danger') : ''}${btn('close', 'Abbrechen')}<button type="submit" class="primary">Speichern</button></div></form>`, true);
}

export function initNoteEditor() {
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-action]');
    if (!button || button.disabled) return;
    const action = button.dataset.action, id = button.dataset.id;
    if (action === 'add-note' || action === 'edit-note') noteEditor(action === 'edit-note' ? id : '');
    if (!['important','delete-note'].includes(action)) return;
    const note = data().notes.find(note => note.id === id);
    if (!note) return;
    const form = button.closest('form[data-form="note"]');
    button.disabled = true;
    try {
      if (action === 'important') await organizer.put('notes',{...note,important:!note.important,acknowledgedAt:'',updatedAt:new Date().toISOString()},note._version);
      else {await organizer.remove('notes',id,Number(form?.dataset.version || note._version));closeDialog();}
      toast(action === 'important' ? 'Notiz gespeichert' : 'Notiz gelöscht');
    } catch (error) {toast(error.message);}
    finally {button.disabled = false;}
  });
  document.addEventListener('input', event => {
    if (event.target.form?.dataset.form === 'note') event.target.setCustomValidity?.('');
  });
  document.addEventListener('submit', async event => {
    const form = event.target;
    if (form.dataset.form !== 'note') return;
    event.preventDefault();
    if (form.dataset.saving) return;
    const f = new FormData(form), title = String(f.get('title') || '').trim(), text = String(f.get('text') || '').trim();
    if (!title || !text) {
      const input = form.elements[title ? 'text' : 'title'];
      input.setCustomValidity('Bitte ausfüllen.'); input.reportValidity(); return;
    }
    const color = String(f.get('color')), attention = String(f.get('attention') || 'none');
    if (!['yellow','blue','coral','green'].includes(color) || !attentionModes.some(([id]) => id === attention)) return;
    const submit = form.querySelector('[type="submit"]');
    form.dataset.saving = 'true';if (submit) submit.disabled = true;
    try {
      // Keep the generated ID in the form so a retry cannot create a second note.
      form.dataset.id ||= recordId();
      const value = {id:form.dataset.id,title,text,color,important:f.has('important'),attention,updatedAt:new Date().toISOString(),acknowledgedAt:'',snoozedUntil:''};
      await organizer.put('notes',value,Number(form.dataset.version || 0));
    } catch (failure) {
      const error = form.querySelector('[data-note-error]');
      error.textContent = 'Die Speicherung der Notiz wurde nicht bestätigt. ' + failure.message;
      error.hidden = false;
      return;
    } finally {delete form.dataset.saving;if (submit) submit.disabled = false;}
    closeDialog();
    toast('Notiz gespeichert');
  });
}
