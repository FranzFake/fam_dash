import { store, organizer } from './data/store.js';
import { recordId } from './data/record-id.js';
import { $, esc, btn, iconBtn, field, dialog, closeDialog, toast, initDialogs } from './ui.js';
import { icon } from './icons.js';
import { pageLayout, viewPicker } from './page-layout.js';
import { initShell } from './shell.js';
import { initAppearance } from './appearance.js';
import { initAttention } from './attention.js';
import { shoppingFields, readShoppingFields, shoppingDetailText, offerShoppingFields } from './shopping-fields.js';
import { haShopping, startHaShopping } from './data/ha-shopping.js';
import { renderHaShopping } from './ha-shopping.js';
const data = () => store.data;
let shoppingView = data().preferences.shoppingView;
let selected = data().preferences.shoppingCategory || data().categories[0].id, showDone = true;
const items = id => data().shopping.filter(i => i.category === id && (showDone || !i.done)).sort((a, b) => Number(a.done) - Number(b.done) || Number(!!b.priority) - Number(!!a.priority));
function itemRow(i) {
  const details = shoppingDetailText(i);
  return `<div class="shopping-item ${i.done ? 'is-done' : ''} ${i.priority ? 'priority' : ''}"><button class="item-check" data-action="item-toggle" data-id="${esc(i.id)}" aria-pressed="${i.done}" aria-label="${esc(i.title)}${details ? ', ' + esc(details) : ''} ${i.done ? 'wieder öffnen' : 'abhaken'}"><i class="check-box">${i.done ? icon('check') : ''}</i><span><strong>${esc(i.title)}</strong>${details ? `<small>${esc(details)}</small>` : ''}</span>${i.priority ? '<b class="item-priority">!</b>' : ''}</button>${iconBtn('item-edit', 'edit', 'Artikel bearbeiten', i.id)}</div>`;
}
function categoryHeader(c) { const all = data().shopping.filter(i => i.category === c.id), done = all.filter(i => i.done).length; return `<div class="category-card-head"><span class="category-symbol">${icon(c.icon)}</span><div><h2>${esc(c.name)}</h2><small>${all.length - done} offen · ${done} erledigt</small></div>${iconBtn('category-edit', 'settings', 'Liste bearbeiten', c.id)}</div><div class="list-progress" role="progressbar" aria-label="Einkaufsfortschritt" aria-valuenow="${done}" aria-valuemin="0" aria-valuemax="${Math.max(1, all.length)}"><i style="width:${all.length ? done / all.length * 100 : 0}%"></i></div>`; }
function categoryCard(c) { return `<section class="category-card ${esc(c.color)}">${categoryHeader(c)}<div class="category-items">${items(c.id).map(itemRow).join('') || '<p class="empty-state">Keine offenen Artikel.</p>'}</div><div class="category-actions">${btn('item-add', icon('plus') + ' Artikel', c.id, 'text-button')}${btn('clear-category', 'Erledigte entfernen', c.id, 'text-button')}</div></section>`; }
function categoryTabs() { return `<div class="category-tabs" role="group" aria-label="Einkaufsliste auswählen">${data().categories.map(c => `<button class="${esc(c.color)}" data-action="category-select" data-id="${esc(c.id)}" aria-pressed="${selected === c.id}">${icon(c.icon)}${esc(c.name)}<span>${data().shopping.filter(i => i.category === c.id && !i.done).length}</span></button>`).join('')}</div>`; }
function render() {
  if (haShopping.value?.active !== false) {
    $('#app').innerHTML = pageLayout('shopping','Einkauf','Listen aus Home Assistant','', `<div class="page-tools">
      ${viewPicker('Einkaufsansicht',[['categories','Kategorien'],['lists','Listen'],['market','Marktmodus']],shoppingView)}
      <button class="show-completed" data-action="show-done" aria-pressed="${showDone}">${icon('check')} Erledigte ${showDone?'ausblenden':'anzeigen'}</button></div>
      <div class="page-content shopping-content" id="ha-desktop-shopping"></div>`);
    renderHaShopping($('#ha-desktop-shopping'),{mode:shoppingView,showDone});
    return;
  }
  if (!data().categories.some(c => c.id === selected)) selected = data().categories[0].id;
  const mode = shoppingView, open = data().shopping.filter(i => !i.done).length;
  const content = mode === 'categories' ? `<div class="category-grid">${data().categories.map(categoryCard).join('')}<button class="add-category-card" data-action="category-add">${icon('plus')}<strong>Neue Liste</strong><span>z. B. Apotheke oder Gartencenter</span></button></div>` : `<div class="shopping-${mode}">${categoryTabs()}${categoryCard(data().categories.find(c => c.id === selected))}</div>`;
  $('#app').innerHTML = pageLayout('shopping', 'Einkauf', `${open} Artikel offen · ${data().categories.length} Listen`, `${btn('category-add', icon('plus') + ' Liste')}${btn('item-add', icon('plus') + ' Artikel', selected, 'primary')}`, `<div class="page-tools">${viewPicker('Einkaufsansicht', [['categories', 'Kategorien'], ['lists', 'Listen'], ['market', 'Marktmodus']], mode)}<button class="show-completed" data-action="show-done" aria-pressed="${showDone}">${icon('check')} Erledigte ${showDone ? 'ausblenden' : 'anzeigen'}</button></div><div class="page-content shopping-content">${content}</div>`);
}
function editItem(id = '', category = selected) {
  const old = data().shopping.find(i => i.id === id), i = old || { title: '', quantity: '', category, priority: false };
  dialog(old ? 'Artikel bearbeiten' : 'Artikel hinzufügen', `<form data-form="shopping-item" data-id="${esc(id)}" data-version="${old?._version || 0}" data-done="${Boolean(old?.done)}">
    ${field('title', 'Artikel', i.title, 'text', 'required maxlength="120" autofocus')}
    <label class="field">Liste<select name="category">${data().categories.map(c => `<option value="${esc(c.id)}" ${c.id === i.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
    <p class="hint" data-shopping-suggestion hidden></p>${shoppingFields(i)}
    <label class="task-row"><input type="checkbox" name="priority" ${i.priority ? 'checked' : ''}><span>Dringend benötigt</span></label><p class="form-error" role="alert" data-shopping-error hidden></p><div class="form-actions">${old ? btn('item-delete', 'Löschen', id, 'danger') : ''}${btn('close', 'Abbrechen')}<button type="submit" class="primary">Speichern</button></div>
  </form>`, true);
  if (!old) offerShoppingFields($('[data-form="shopping-item"]'),data);
}
function editCategory(id = '') {
  const c = data().categories.find(c => c.id === id) || { name: '', color: 'green', icon: 'shopping' };
  dialog(id ? 'Liste bearbeiten' : 'Neue Einkaufsliste', `<form data-form="shopping-category" data-id="${esc(id)}" data-version="${c._version || 0}">${field('name', 'Name', c.name, 'text', 'required maxlength="50" autofocus')}<div class="field-row"><label class="field">Farbe<select name="color">${[['green', 'Grün'], ['blue', 'Blau'], ['orange', 'Orange'], ['purple', 'Violett'], ['pink', 'Rosa']].map(([v, n]) => `<option value="${v}" ${v === c.color ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label class="field">Symbol<select name="icon">${[['shopping', 'Einkaufstasche'], ['drop', 'Pflege'], ['tools', 'Werkzeug'], ['home', 'Haushalt']].map(([v, n]) => `<option value="${v}" ${v === c.icon ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div><p class="form-error" role="alert" data-shopping-error hidden></p><div class="form-actions">${id && data().categories.length > 1 && !data().shopping.some(i => i.category === id) ? btn('category-delete', 'Leere Liste löschen', id, 'danger') : ''}${btn('close', 'Abbrechen')}<button type="submit" class="primary">Speichern</button></div></form>`, true);
}
function showError(form,error) {
  const message = form?.querySelector('[data-shopping-error]');
  if (message) {message.textContent = error.message;message.hidden = false;} else toast(error.message);
}
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-action]'); if (!t || t.disabled) return; const a = t.dataset.action, id = t.dataset.id;
  if (a === 'page-view') { shoppingView = id; render(); }
  if (a === 'category-select') { selected = id; data().preferences.shoppingCategory = id; store.save(); render(); }
  if (a === 'show-done') { showDone = !showDone; render(); }
  if (a === 'item-add' || a === 'item-edit') editItem(a === 'item-edit' ? id : '', a === 'item-add' ? id || selected : selected);
  if (a === 'category-add' || a === 'category-edit') editCategory(a === 'category-edit' ? id : '');
  if (!['item-toggle','item-delete','category-delete','clear-category'].includes(a)) return;
  const form = t.closest('form');if (form?.dataset.saving) return;
  t.disabled = true;if (form) form.dataset.saving = 'true';
  try {
    const kind = a === 'category-delete' ? 'categories' : 'shopping', item = data()[kind].find(i => i.id === id);
    if (a === 'item-toggle' && item) await organizer.put('shopping',{...item,done:!item.done},item._version);
    if ((a === 'item-delete' || a === 'category-delete') && item) {await organizer.remove(kind,id,Number(form?.dataset.version || item._version));closeDialog();}
    if (a === 'clear-category') {
      const changes = data().shopping.filter(i => i.category === id && i.done).map(i => ({kind:'shopping',id:i.id,version:i._version,remove:true}));
      for (let offset = 0;offset < changes.length;offset += 500) await organizer.changeRecords(changes.slice(offset,offset + 500));
    }
  } catch (error) {showError(form,error);}
  finally {t.disabled = false;if (form) delete form.dataset.saving;}
});
document.addEventListener('submit', async e => {
  const form = e.target, kind = form.dataset.form; if (!['shopping-item','shopping-category'].includes(kind)) return; e.preventDefault();if (form.dataset.saving) return;
  if (haShopping.value?.active) {showError(form,Error('Die Einkaufsquelle wurde geändert. Bitte öffne die Einkaufsliste erneut.'));return;}
  const f = new FormData(form);form.dataset.id ||= recordId();const id = form.dataset.id;
  let value,collection;
  if (kind === 'shopping-item') { const title = String(f.get('title')).trim();if (!title) return;collection = 'shopping';value = {id,title,...readShoppingFields(f),category:String(f.get('category')),priority:f.has('priority'),done:form.dataset.done === 'true'}; }
  else { const name = String(f.get('name')).trim();if (!name) return;collection = 'categories';value = {id,name,color:String(f.get('color')),icon:String(f.get('icon'))}; }
  form.dataset.saving = 'true';const submit = form.querySelector('[type="submit"]');submit.disabled = true;
  try {await organizer.put(collection,value,Number(form.dataset.version || 0));selected = value.category || value.id;closeDialog();render();toast('Einkaufsliste gespeichert');}
  catch (error) {showError(form,error);}
  finally {delete form.dataset.saving;submit.disabled = false;}
});
initDialogs(); initShell(); render(); initAppearance(() => data().settings); initAttention(); window.addEventListener('family-data', render);

window.addEventListener('family-settings', () => { shoppingView = data().preferences.shoppingView; render(); });
window.addEventListener('ha-shopping', () => {
  const target = $('#ha-desktop-shopping');
  if (target && haShopping.value?.active !== false) renderHaShopping(target,{mode:shoppingView,showDone});
  else render();
});
startHaShopping();
