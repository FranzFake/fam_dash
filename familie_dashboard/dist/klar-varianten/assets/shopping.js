import { store } from './data/store.js';
import { $, esc, btn, iconBtn, field, dialog, closeDialog, toast, initDialogs } from './ui.js';
import { icon } from './icons.js';
import { pageLayout, viewPicker } from './page-layout.js';
import { initShell } from './shell.js';
import { initAppearance } from './appearance.js';
import { initAttention } from './attention.js';
const data = () => store.data;
let shoppingView = data().preferences.shoppingView;
let selected = data().preferences.shoppingCategory || data().categories[0].id, showDone = true;
const items = id => data().shopping.filter(i => i.category === id && (showDone || !i.done)).sort((a, b) => Number(a.done) - Number(b.done) || Number(!!b.priority) - Number(!!a.priority));
function save() { data().preferences.shoppingCategory = selected; toast(store.save() ? 'Einkaufsliste gespeichert' : 'Nur in dieser Sitzung gespeichert'); render(); }
function itemRow(i) { return `<div class="shopping-item ${i.done ? 'is-done' : ''} ${i.priority ? 'priority' : ''}"><button class="item-check" data-action="item-toggle" data-id="${esc(i.id)}" aria-pressed="${i.done}" aria-label="${esc(i.title)} ${i.done ? 'wieder öffnen' : 'abhaken'}"><i class="check-box">${i.done ? icon('check') : ''}</i><span><strong>${esc(i.title)}</strong>${i.quantity ? `<small>${esc(i.quantity)}</small>` : ''}</span>${i.priority ? '<b class="item-priority">!</b>' : ''}</button>${iconBtn('item-edit', 'edit', 'Artikel bearbeiten', i.id)}</div>`; }
function categoryHeader(c) { const all = data().shopping.filter(i => i.category === c.id), done = all.filter(i => i.done).length; return `<div class="category-card-head"><span class="category-symbol">${icon(c.icon)}</span><div><h2>${esc(c.name)}</h2><small>${all.length - done} offen · ${done} erledigt</small></div>${iconBtn('category-edit', 'settings', 'Liste bearbeiten', c.id)}</div><div class="list-progress" role="progressbar" aria-label="Einkaufsfortschritt" aria-valuenow="${done}" aria-valuemin="0" aria-valuemax="${Math.max(1, all.length)}"><i style="width:${all.length ? done / all.length * 100 : 0}%"></i></div>`; }
function categoryCard(c) { return `<section class="category-card ${esc(c.color)}">${categoryHeader(c)}<div class="category-items">${items(c.id).map(itemRow).join('') || '<p class="empty-state">Keine offenen Artikel.</p>'}</div><div class="category-actions">${btn('item-add', icon('plus') + ' Artikel', c.id, 'text-button')}${btn('clear-category', 'Erledigte entfernen', c.id, 'text-button')}</div></section>`; }
function categoryTabs() { return `<div class="category-tabs" role="group" aria-label="Einkaufsliste auswählen">${data().categories.map(c => `<button class="${esc(c.color)}" data-action="category-select" data-id="${esc(c.id)}" aria-pressed="${selected === c.id}">${icon(c.icon)}${esc(c.name)}<span>${data().shopping.filter(i => i.category === c.id && !i.done).length}</span></button>`).join('')}</div>`; }
function render() {
  if (!data().categories.some(c => c.id === selected)) selected = data().categories[0].id;
  const mode = shoppingView, open = data().shopping.filter(i => !i.done).length;
  const content = mode === 'categories' ? `<div class="category-grid">${data().categories.map(categoryCard).join('')}<button class="add-category-card" data-action="category-add">${icon('plus')}<strong>Neue Liste</strong><span>z. B. Apotheke oder Gartencenter</span></button></div>` : `<div class="shopping-${mode}">${categoryTabs()}${categoryCard(data().categories.find(c => c.id === selected))}</div>`;
  $('#app').innerHTML = pageLayout('shopping', 'Einkauf', `${open} Artikel offen · ${data().categories.length} Listen`, `${btn('category-add', icon('plus') + ' Liste')}${btn('item-add', icon('plus') + ' Artikel', selected, 'primary')}`, `<div class="page-tools">${viewPicker('Einkaufsansicht', [['categories', 'Kategorien'], ['lists', 'Listen'], ['market', 'Marktmodus']], mode)}<button class="show-completed" data-action="show-done" aria-pressed="${showDone}">${icon('check')} Erledigte ${showDone ? 'ausblenden' : 'anzeigen'}</button></div><div class="page-content shopping-content">${content}</div>`);
}
function editItem(id = '', category = selected) {
  const old = data().shopping.find(i => i.id === id), i = old || { title: '', quantity: '', category, priority: false };
  dialog(old ? 'Artikel bearbeiten' : 'Artikel hinzufügen', `<form data-form="shopping-item" data-id="${esc(id)}">${field('title', 'Artikel', i.title, 'text', 'required maxlength="120" autofocus')}<div class="field-row">${field('quantity', 'Menge · optional', i.quantity, 'text', 'maxlength="50" placeholder="z. B. 2 Packungen"')}<label class="field">Liste<select name="category">${data().categories.map(c => `<option value="${esc(c.id)}" ${c.id === i.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label></div><label class="task-row"><input type="checkbox" name="priority" ${i.priority ? 'checked' : ''}><span>Dringend benötigt</span></label><div class="form-actions">${old ? btn('item-delete', 'Löschen', id, 'danger') : ''}${btn('close', 'Abbrechen')}<button type="submit" class="primary">Speichern</button></div></form>`);
}
function editCategory(id = '') {
  const c = data().categories.find(c => c.id === id) || { name: '', color: 'green', icon: 'shopping' };
  dialog(id ? 'Liste bearbeiten' : 'Neue Einkaufsliste', `<form data-form="shopping-category" data-id="${esc(id)}">${field('name', 'Name', c.name, 'text', 'required maxlength="50" autofocus')}<div class="field-row"><label class="field">Farbe<select name="color">${[['green', 'Grün'], ['blue', 'Blau'], ['orange', 'Orange'], ['purple', 'Violett'], ['pink', 'Rosa']].map(([v, n]) => `<option value="${v}" ${v === c.color ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label class="field">Symbol<select name="icon">${[['shopping', 'Einkaufstasche'], ['drop', 'Pflege'], ['tools', 'Werkzeug'], ['home', 'Haushalt']].map(([v, n]) => `<option value="${v}" ${v === c.icon ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div><div class="form-actions">${id && data().categories.length > 1 && !data().shopping.some(i => i.category === id) ? btn('category-delete', 'Leere Liste löschen', id, 'danger') : ''}${btn('close', 'Abbrechen')}<button type="submit" class="primary">Speichern</button></div></form>`);
}
document.addEventListener('click', e => {
  const t = e.target.closest('[data-action]'); if (!t) return; const a = t.dataset.action, id = t.dataset.id;
  if (a === 'page-view') { shoppingView = id; render(); }
  if (a === 'category-select') { selected = id; data().preferences.shoppingCategory = id; store.save(); render(); }
  if (a === 'show-done') { showDone = !showDone; render(); }
  if (a === 'item-toggle') { const item = data().shopping.find(i => i.id === id); item.done = !item.done; save(); }
  if (a === 'item-add' || a === 'item-edit') editItem(a === 'item-edit' ? id : '', a === 'item-add' ? id || selected : selected);
  if (a === 'category-add' || a === 'category-edit') editCategory(a === 'category-edit' ? id : '');
  if (a === 'item-delete') { data().shopping = data().shopping.filter(i => i.id !== id); closeDialog(); save(); }
  if (a === 'category-delete' && data().categories.length > 1 && !data().shopping.some(i => i.category === id)) { data().categories = data().categories.filter(c => c.id !== id); closeDialog(); save(); }
  if (a === 'clear-category') { data().shopping = data().shopping.filter(i => i.category !== id || !i.done); save(); }
});
document.addEventListener('submit', e => {
  const form = e.target, kind = form.dataset.form; if (!['shopping-item', 'shopping-category'].includes(kind)) return; e.preventDefault(); const f = new FormData(form), id = form.dataset.id;
  if (kind === 'shopping-item') { const title = String(f.get('title')).trim(); if (!title) return; const old = data().shopping.find(i => i.id === id), value = { id: id || crypto.randomUUID(), title, quantity: String(f.get('quantity')).trim(), category: String(f.get('category')), priority: f.has('priority'), done: old?.done || false }; if (old) Object.assign(old, value); else data().shopping.push(value); selected = value.category; }
  else { const name = String(f.get('name')).trim(); if (!name) return; const value = { id: id || crypto.randomUUID(), name, color: String(f.get('color')), icon: String(f.get('icon')) }, old = data().categories.find(c => c.id === id); if (old) Object.assign(old, value); else data().categories.push(value); selected = value.id; }
  closeDialog(); save();
});
initDialogs(); initShell(); render(); initAppearance(() => data().settings); initAttention(); window.addEventListener('family-data', render);

window.addEventListener('family-settings', () => { shoppingView = data().preferences.shoppingView; render(); });
