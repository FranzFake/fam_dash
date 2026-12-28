import { store, organizer, organizerStatus } from './data/store.js';
import { validShoppingRetention } from './data/organizer-schema.js';
import { recordId } from './data/record-id.js';
import { createSettingsAccess } from './data/settings-access.js';
import { $, esc, iconBtn, initDialogs, toast, field, dialog, closeDialog } from './ui.js';
import { icon } from './icons.js';
import { initAppearance } from './appearance.js';
import { initNoteEditor } from './note-editor.js';
import { attentionModes } from './attention.js';
import { shoppingFields, readShoppingFields, shoppingRowText, offerShoppingFields } from './shopping-fields.js';
import { haShopping, startHaShopping } from './data/ha-shopping.js';
import { renderHaShopping } from './ha-shopping.js';
import { haShoppingSettingsButton, initHaShoppingSettings } from './ha-shopping-settings.js';

const listPicker = $('#mobile-list'), singleList = $('#mobile-single-list'), orderList = $('#mobile-order-list');
const shoppingError = $('#mobile-shopping-error');
const settingsForm = $('#mobile-shopping-settings');
const shoppingSection = $('#mobile-shopping'), lists = $('#mobile-lists'), panelTemplate = $('#mobile-list-panel');
const mobileApp = $('.mobile-app'), mobileContent = $('.mobile-content'), sync = $('#mobile-sync');
const syncSummary = sync.querySelector('summary'), syncText = $('#mobile-sync-text');
const pendingItems = new Set();
const panels = new Map();
const confirmationDate = new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium', timeStyle: 'short' });
const shoppingModes = ['categories', 'lists', 'market'];
const preferenceKey = 'family-dashboard:iphone-shopping:v1';
const tabs = [
  { hash: '#einkauf', section: shoppingSection, name: 'Einkauf', symbol: 'shopping' },
  { hash: '#hinweise', section: $('#mobile-notices'), name: 'Hinweise', symbol: 'notes' },
  { hash: '#einstellungen', section: $('#mobile-settings'), name: 'Einstellungen', symbol: 'settings' }
];
let saved = {};
try { saved = JSON.parse(localStorage.getItem(preferenceKey)) || {}; } catch {}
let shoppingMode = shoppingModes.includes(saved.mode) ? saved.mode : 'lists';
let showCompleted = saved.showCompleted !== false;
let selected = typeof saved.selected === 'string' ? saved.selected : store.data.preferences.shoppingCategory;
let categoryOrder = Array.isArray(saved.categoryOrder) ? saved.categoryOrder.filter(id => typeof id === 'string') : [];

function setView() {
  const current = tabs.find(tab => location.hash === tab.hash) || tabs[0];
  for (const tab of tabs) {
    tab.section.hidden = tab !== current;
    if (tab === current) tab.link.setAttribute('aria-current', 'page');
    else tab.link.removeAttribute('aria-current');
  }
  const shopping = current === tabs[0];
  mobileApp.dataset.view = current.hash.slice(1);
  $('#shopping-title').hidden = !shopping;
  $('#mobile-brand-name').hidden = shopping;
  sync.hidden = !shopping || haShopping.value?.active === false;
  if (!shopping) sync.open = false;
  document.title = current.name + ' · Familie';
}

function saveShoppingPreferences() {
  try {
    localStorage.setItem(preferenceKey, JSON.stringify({ mode: shoppingMode, showCompleted, selected, categoryOrder }));
    return true;
  } catch {
    return false;
  }
}

function availability() {
  const { available, error } = organizerStatus();
  const usesOrganizer = mobileApp.dataset.view === 'hinweise' || haShopping.value?.active !== true;
  const disconnected = !navigator.onLine || usesOrganizer && (!available || error === 'Direktzugriff erneut anmelden.');
  $('#mobile-status').hidden = !disconnected;
  $('#mobile-status-text').textContent = error === 'Direktzugriff erneut anmelden.'
    ? 'Bitte melde dieses Gerät erneut an.'
    : 'Keine Verbindung zum Dashboard. Verbinde dich mit dem Heimnetz oder deinem Heim-VPN.';
  $('.mobile-compose').disabled = disconnected;
  for (const button of shoppingSection.querySelectorAll('[data-action="mobile-add-article"]')) {
    button.disabled = disconnected || !(button.dataset.id || selected);
  }
  $('[data-action="mobile-retention"]').disabled = disconnected;
  for (const button of document.querySelectorAll('[data-action="mobile-toggle"], [data-action="mobile-edit-item"]')) {
    button.disabled = disconnected || pendingItems.has(button.dataset.id);
  }
}

function noteCard(note) {
  const confirmed = Boolean(note.acknowledgedAt);
  const active = note.important && !confirmed;
  const mode = note.attention !== 'none' && attentionModes.find(([id]) => id === note.attention)?.[1];
  const state = active && mode ? 'Wichtig · ' + mode : active ? 'Wichtig' : 'Hinweis';
  const status = confirmed
    ? `<span class="mobile-note-confirmed">${icon('check')} Bestätigt</span><time datetime="${esc(note.acknowledgedAt)}">${esc(confirmationDate.format(new Date(note.acknowledgedAt)))} Uhr</time>`
    : `<span class="mobile-note-label">${state}</span>${active ? '<small>Wartet auf Bestätigung</small>' : ''}`;
  return `<article class="note ${esc(note.color)} ${active ? 'important' : ''}">
    <div class="note-top"><div class="mobile-note-status">${status}</div>${iconBtn('edit-note', 'edit', 'Hinweis bearbeiten', note.id)}</div>
    <h3>${esc(note.title)}</h3><p>${esc(note.text)}</p>
  </article>`;
}

function itemList(items) {
  return `<ul class="mobile-items">${items.map(item => {
    const { title, details } = shoppingRowText(item);
    return `<li class="mobile-item${item.done ? ' is-done' : ''}">
    <button class="icon-button mobile-check-button" type="button" data-action="mobile-toggle" data-id="${esc(item.id)}" aria-pressed="${item.done}" aria-label="${esc(title)}${details ? ', ' + esc(details) : ''} ${item.done ? 'wieder öffnen' : 'abhaken'}">
      <span class="mobile-check" aria-hidden="true">${item.done ? icon('check') : ''}</span>
    </button>
    <span class="mobile-item-text"><strong>${esc(title)}</strong>${details ? `<small>${esc(details)}</small>` : ''}</span>
    ${item.priority ? '<span class="mobile-priority" aria-hidden="true">!</span>' : ''}
    ${iconBtn('mobile-edit-item','edit',item.title + ' bearbeiten',item.id,'mobile-item-edit')}</li>`;
  }).join('')}</ul>`;
}

// Keep focused inputs and the expanded state of the completed list across refreshes.
function renderInto(node, markup) {
  if (node.renderedMarkup !== markup) {
    node.innerHTML = markup;
    node.renderedMarkup = markup;
  }
}

function orderedCategories(categories) {
  const byId = new Map(categories.map(category => [category.id, category]));
  const ordered = [];
  for (const id of categoryOrder) {
    if (byId.has(id)) { ordered.push(byId.get(id));byId.delete(id); }
  }
  return [...ordered,...byId.values()];
}

function renderOrder(categories) {
  renderInto(orderList,categories.map((category,index) => {
    const name = esc(category.name), id = esc(category.id);
    return `<li><span>${name}</span><div class="mobile-order-actions">
      <button type="button" class="icon-button" data-action="mobile-move-list" data-id="${id}" data-direction="-1" aria-label="${name} nach oben" ${index === 0 ? 'disabled' : ''}>${icon('down')}</button>
      <button type="button" class="icon-button" data-action="mobile-move-list" data-id="${id}" data-direction="1" aria-label="${name} nach unten" ${index === categories.length - 1 ? 'disabled' : ''}>${icon('down')}</button>
    </div></li>`;
  }).join(''));
}

function renderShopping(categories, shopping) {
  if (!categories.some(category => category.id === selected)) selected = categories[0]?.id || '';
  const showAll = shoppingMode === 'categories';
  shoppingSection.dataset.shoppingMode = shoppingMode;
  singleList.hidden = showAll;
  renderInto(listPicker, categories.map(category => `<option value="${esc(category.id)}">${esc(category.name)}</option>`).join(''));
  if (listPicker.value !== selected) listPicker.value = selected;
  const visible = showAll ? categories : categories.filter(category => category.id === selected);
  const visibleIds = new Set(visible.map(category => category.id));
  for (const [id, panel] of panels) {
    if (!visibleIds.has(id)) panel.remove();
    if (!categories.some(category => category.id === id)) panels.delete(id);
  }

  const byCategory = new Map(visible.map(category => [category.id, { open: [], done: [] }]));
  for (const item of shopping) {
    const group = byCategory.get(item.category);
    if (group) group[item.done ? 'done' : 'open'].push(item);
  }
  visible.forEach((category, index) => {
    let panel = panels.get(category.id);
    if (!panel) {
      panel = panelTemplate.content.firstElementChild.cloneNode(true);
      panel.querySelector('.mobile-panel-add').insertAdjacentHTML('afterbegin',icon('plus'));
      panels.set(category.id, panel);
    }
    if (lists.children[index] !== panel) lists.insertBefore(panel, lists.children[index] || null);
    const title = panel.querySelector('.mobile-category-title');
    title.hidden = !showAll;
    renderInto(title, esc(category.name));
    const add = panel.querySelector('.mobile-panel-add');
    add.hidden = !showAll;
    add.dataset.id = category.id;
    add.setAttribute('aria-label','Artikel zu ' + category.name + ' hinzufügen');
    const { open, done } = byCategory.get(category.id);
    open.sort((a, b) => Number(b.priority) - Number(a.priority));
    renderInto(panel.querySelector('.mobile-open-heading'), `Noch zu kaufen · ${open.length}`);
    renderInto(panel.querySelector('.mobile-open'), open.length ? itemList(open) : '<p class="mobile-empty">Keine offenen Artikel.</p>');
    const completed = panel.querySelector('.mobile-completed');
    completed.hidden = !showCompleted || !done.length;
    if (!done.length) completed.open = false;
    renderInto(completed.querySelector('summary'), `Erledigt · ${done.length}`);
    renderInto(completed.querySelector('.mobile-done'), showCompleted && done.length ? itemList(done) : '');
  });
}

function render() {
  const { notes, categories, shopping, shoppingRetentionHours } = store.data;
  const orderedNotes = [...notes].sort((a, b) => Number(b.important && !b.acknowledgedAt) - Number(a.important && !a.acknowledgedAt)
    || (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  renderInto($('#mobile-notes'), orderedNotes.length ? orderedNotes.map(noteCard).join('') : '<p class="mobile-empty">Hier erscheinen eure Hinweise.</p>');

  const ordered = orderedCategories(categories);
  renderShopping(ordered, shopping);
  renderOrder(ordered);
  renderShoppingSource();
  const retention = shoppingRetentionHours ? `Erledigte Artikel nach ${shoppingRetentionHours} ${shoppingRetentionHours === 1 ? 'Stunde' : 'Stunden'} löschen.` : 'Erledigte Artikel bleiben in der Liste.';
  $('#mobile-retention-state').textContent = retention;
  availability();
}

function renderShoppingSource() {
  const remote = haShopping.value?.active !== false;
  $('#mobile-local-shopping').hidden = remote;
  $('#mobile-local-order').hidden = remote;
  $('#mobile-local-retention').hidden = remote;
  const root = $('#mobile-ha-shopping');
  root.hidden = !remote;
  sync.hidden = !remote || shoppingSection.hidden;
  if (!remote) sync.open = false;
  if (remote) renderHaShopping(root,{mode:shoppingMode,showDone:showCompleted,mobile:true,onSync:renderSync});
}

function renderSync(state, message) {
  sync.dataset.state = state;
  if (syncText.textContent !== message) syncText.textContent = message;
  syncSummary.setAttribute('aria-label', 'Synchronisierung: ' + message);
  syncSummary.title = message;
}

function refreshVisibleOrganizer(onEntry = false) {
  if (document.hidden || !navigator.onLine) return;
  const view = mobileApp.dataset.view;
  const localShopping = haShopping.value?.active === false;
  if (view === 'hinweise' || view === 'einkauf' && localShopping || onEntry && view === 'einstellungen' && localShopping) {
    void organizer.refresh().catch(() => {});
  }
}

function refreshOnEntry() {
  if (document.hidden || !navigator.onLine) return;
  if (mobileApp.dataset.view === 'einstellungen') void haShopping.refresh();
  refreshVisibleOrganizer(true);
}

function showShoppingError(error) {
  shoppingError.textContent = error?.message || '';
  shoppingError.hidden = !error;
}

listPicker.addEventListener('change', () => {
  selected = listPicker.value;
  saveShoppingPreferences();
  showShoppingError();
  render();
});
settingsForm.elements.view.value = shoppingMode;
settingsForm.elements.completed.checked = showCompleted;
settingsForm.addEventListener('submit', event => event.preventDefault());
settingsForm.addEventListener('change', () => {
  shoppingMode = settingsForm.elements.view.value;
  showCompleted = settingsForm.elements.completed.checked;
  $('#mobile-settings-feedback').textContent = saveShoppingPreferences() ? 'Auf diesem Gerät gespeichert.' : 'Die Auswahl gilt bis zum Neuladen.';
  render();
});

function editShoppingItem(item, listId = selected) {
  const target = store.data.categories.find(category => category.id === (item?.category || listId));
  if (!target) return;
  const destination = item
    ? `<label class="field">Einkaufsliste<select name="category">${orderedCategories(store.data.categories).map(category => `<option value="${esc(category.id)}" ${category.id === target.id ? 'selected' : ''}>${esc(category.name)}</option>`).join('')}</select></label>`
    : `<input type="hidden" name="category" value="${esc(target.id)}"><p class="mobile-add-destination">Für <strong>${esc(target.name)}</strong></p>`;
  dialog(item ? 'Artikel bearbeiten' : 'Artikel hinzufügen', `<form data-form="mobile-article" data-id="${esc(item?.id || '')}" data-version="${item?._version || 0}" data-done="${Boolean(item?.done)}" data-priority="${Boolean(item?.priority)}">
    ${destination}
    ${field('title','Artikel',item?.title || '','text','required maxlength="120" autocomplete="off" autofocus')}
    <p data-shopping-suggestion class="mobile-article-suggestion" hidden></p>
    <h3 class="mobile-attribute-heading">Eigenschaften <small>optional</small></h3>
    ${shoppingFields(item)}
    <p class="form-error" role="alert" hidden></p>
    <div class="form-actions"><button type="button" data-action="close">Abbrechen</button><button type="submit" class="primary">${item ? 'Speichern' : 'Hinzufügen'}</button></div>
  </form>`);
  const form = $('[data-form="mobile-article"]');
  form.elements.title.addEventListener('input', () => form.elements.title.setCustomValidity(''));
  if (!item) offerShoppingFields(form, () => store.data);
}

function editRetention() {
  const hours = store.data.shoppingRetentionHours;
  dialog('Aufbewahrung ändern', `<form data-form="mobile-retention" data-before="${hours}">
    ${field('hours','Erledigte Artikel nach so vielen Stunden löschen',hours,'number','required min="0" max="8760" step="1" inputmode="numeric"')}
    <p class="hint">0 bedeutet nie löschen. Ältere erledigte Einträge können beim Speichern sofort aus allen Listen entfernt werden. Gespeicherte Artikelattribute bleiben erhalten.</p>
    ${field('pin','Einstellungs-PIN','','password','required maxlength="4" pattern="[0-9]{4}" inputmode="numeric" autocomplete="off"')}
    <p class="form-error" role="alert" hidden></p>
    <div class="form-actions"><button type="button" data-action="close">Abbrechen</button><button type="submit" class="primary">Speichern</button></div>
  </form>`);
}

document.addEventListener('submit', async event => {
  const form = event.target, type = form.dataset.form;
  if (!['mobile-article','mobile-retention'].includes(type)) return;
  event.preventDefault();
  if (form.dataset.saving) return;
  const fields = new FormData(form), status = form.querySelector('.form-error'), button = form.querySelector('[type="submit"]');
  const version = Number(form.dataset.version || 0);
  const title = String(fields.get('title') || '').trim(), hours = Number(fields.get('hours'));
  if (type === 'mobile-article' && !title) { form.elements.title.setCustomValidity('Bitte einen Artikel eingeben.');form.elements.title.reportValidity();return; }
  if (type === 'mobile-retention' && !validShoppingRetention(hours)) return;
  const access = type === 'mobile-retention' ? createSettingsAccess() : null;
  form.dataset.saving = 'true';button.disabled = true;status.hidden = true;
  try {
    if (haShopping.value?.active) throw Error('Die Einkaufsquelle wurde geändert. Bitte öffne die Einkaufsliste erneut.');
    if (type === 'mobile-article') {
      form.dataset.id ||= recordId();
      const record = {id:form.dataset.id,title,category:fields.get('category'),done:form.dataset.done === 'true',priority:form.dataset.priority === 'true',...readShoppingFields(fields)};
      await organizer.put('shopping',record,version);
      toast(version ? 'Artikel gespeichert' : 'Artikel hinzugefügt');
    } else {
      await access.unlock(String(fields.get('pin')));
      await organizer.setShoppingRetention(hours,Number(form.dataset.before),access.token);
      toast('Aufbewahrung gespeichert');
    }
    if ($('#modal').contains(form)) closeDialog();
  } catch (error) {
    status.textContent = error.message;status.hidden = false;
    if (error.status === 409) void organizer.refresh().catch(() => {});
  } finally {
    if (type === 'mobile-retention') {
      form.elements.pin.value = '';
      void access.lock().catch(() => {});
    }
    delete form.dataset.saving;button.disabled = false;
  }
});

function moveShoppingList(id, direction) {
  const ids = orderedCategories(store.data.categories).map(category => category.id);
  const from = ids.indexOf(id), to = from + direction;
  if (from < 0 || to < 0 || to >= ids.length) return;
  [ids[from],ids[to]] = [ids[to],ids[from]];
  categoryOrder = ids;
  const persisted = saveShoppingPreferences();
  render();
  const controls = [...orderList.querySelectorAll('button:not(:disabled)')].filter(button => button.dataset.id === id);
  (controls.find(button => Number(button.dataset.direction) === direction) || controls[0])?.focus();
  if (!persisted) toast('Die Reihenfolge gilt bis zum Neuladen.');
}

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const { action } = button.dataset;
  if (action === 'mobile-add-article') { showShoppingError();editShoppingItem(undefined,button.dataset.id || selected);return; }
  if (action === 'mobile-move-list') { moveShoppingList(button.dataset.id,Number(button.dataset.direction));return; }
  if (action === 'mobile-retention') { editRetention();return; }
  if (!['mobile-toggle','mobile-edit-item'].includes(action)) return;
  const { id } = button.dataset, item = store.data.shopping.find(record => record.id === id);
  if (!item || pendingItems.has(id)) return;
  if (action === 'mobile-edit-item') { editShoppingItem(item);return; }
  pendingItems.add(id);
  availability();
  showShoppingError();
  try {
    await organizer.put('shopping', { ...item, done: !item.done }, item._version);
    toast(item.done ? 'Artikel wieder geöffnet' : 'Artikel abgehakt');
  } catch (error) {
    showShoppingError(error);
    if (error.status === 409) void organizer.refresh().catch(() => {});
  } finally {
    pendingItems.delete(id);
    availability();
  }
});

$('#mobile-refresh').onclick = () => location.reload();
syncSummary.innerHTML = icon('refresh');
document.addEventListener('click', event => {
  if (sync.open && !sync.contains(event.target)) sync.open = false;
});
$('.mobile-compose').insertAdjacentHTML('afterbegin', icon('plus'));
$('.mobile-add-article').insertAdjacentHTML('afterbegin', icon('plus'));
for (const tab of tabs) {
  tab.link = $(`.mobile-nav a[href="${tab.hash}"]`);
  tab.link.insertAdjacentHTML('afterbegin', icon(tab.symbol));
}
initDialogs();
initNoteEditor({ mobile: true });
$('#mobile-ha-settings').innerHTML = haShoppingSettingsButton();
initHaShoppingSettings();
let previousShoppingSource;
window.addEventListener('ha-shopping',() => {
  const source = haShopping.value?.active;
  renderShoppingSource();
  availability();
  if (previousShoppingSource === true && source === false) refreshVisibleOrganizer(true);
  previousShoppingSource = source;
});
initAppearance(() => ({ ...store.data.settings, idle: 0 }));
setView();
render();
const updateShoppingPolling = startHaShopping({isActive:() => !shoppingSection.hidden,retryMs:30000});
if (mobileApp.dataset.view === 'einstellungen') void haShopping.refresh();
window.addEventListener('hashchange', () => {
  setView();
  mobileContent.scrollTop = 0;
  updateShoppingPolling();
  refreshOnEntry();
  availability();
});
window.addEventListener('online',refreshOnEntry);
window.addEventListener('pageshow',event => { if (event.persisted) refreshOnEntry(); });
document.addEventListener('visibilitychange',refreshOnEntry);
setInterval(refreshVisibleOrganizer,10000);
window.addEventListener('family-data', render);
for (const event of ['organizer-status', 'online', 'offline']) window.addEventListener(event, availability);
