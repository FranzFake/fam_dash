import { icloud } from './data/icloud.js';
import { $, esc, people, field, btn, dialog, closeDialog, toast } from './ui.js';
import { icon } from './icons.js';
import { rememberICloudConfigured } from './data/icloud-history.js';
import { connectionHint, reconnectMessage } from './connection-messages.js';

let status = null, unavailable = '', canManage = () => false;
export async function refreshICloudStatus() {
  try { status = await icloud.status(); unavailable = ''; }
  catch (error) { status = null; unavailable = error.message; }
  return status;
}
export const currentICloudStatus = () => status;
export async function openICloudConnection() {
  if (!canManage()) return;
  dialog('iCloud-Kalender', '<p class="hint">Verbindung wird geprüft …</p>');
  await refreshICloudStatus();
  if (canManage() && $('#modal').open) renderConnection();
  const form = $('#modal form[data-form="icloud-connect"]');
  if (form && status?.available) {
    const area = document.createElement('div');
    area.className = 'icloud-network-check';
    area.innerHTML = btn('icloud-health', 'Verbindungsdienst prüfen', '', 'text-button') + '<p class="hint" data-icloud-health role="status"></p>';
    form.querySelector('.form-actions').insertAdjacentElement('beforebegin', area);
  }
}
function renderConnection() {
  if (status?.connected) {
    dialog('iCloud-Kalender', `<div class="icloud-intro">${icon('check')}<div><strong>Mit iCloud verbunden</strong><p>Jeden Kalender genau einmal zuordnen.</p></div></div><form data-form="icloud-mapping"><div class="icloud-mapping">${people.map(person => `<label class="field ${person.id}"><span><i class="dot"></i>${person.name}</span><select name="${person.id}" required><option value="">Kalender wählen</option>${status.calendars.map(c => `<option value="${esc(c.id)}" ${status.mapping[person.id] === c.id ? 'selected' : ''}>${esc(c.name)}${c.canEdit ? '' : ' · Nur Lesen'}</option>`).join('')}</select></label>`).join('')}</div><p class="hint">Termine werden mit den Farben von Familie, Oskar und Karl angezeigt. Die Zugriffsrechte gelten wie in iCloud.</p><p class="form-error" data-icloud-error hidden></p><div class="form-actions">${btn('icloud-disconnect', 'Trennen', '', 'danger')}<button type="submit" class="primary">Zuordnung speichern</button></div></form>`);
  } else {
    dialog('iCloud-Kalender verbinden', `<form data-form="icloud-connect"><div class="icloud-intro">${icon('calendar')}<div><strong>Drei Kalender aus einem Apple-Account</strong><p>Danach Familie, Oskar und Karl zuordnen.</p></div></div>${unavailable ? `<p class="form-error">${esc(unavailable)}</p>` : ''}${field('username', 'Apple-Account · E-Mail-Adresse', '', 'email', 'required autocomplete="username" maxlength="254"')}${field('password', 'Anwendungsspezifisches Passwort', '', 'password', 'required autocomplete="off" placeholder="xxxx-xxxx-xxxx-xxxx" maxlength="19"')}<p class="hint">Das Passwort unter <a class="inline-link" href="https://account.apple.com/" target="_blank" rel="noopener noreferrer">account.apple.com → Anmeldung und Sicherheit → Anwendungsspezifische Passwörter</a> erstellen.</p><p class="form-error" data-icloud-error hidden></p><div class="form-actions">${btn('close', 'Abbrechen')}<button type="submit" class="primary" ${unavailable ? 'disabled' : ''}>Verbinden & Kalender suchen</button></div></form>`);
  }
  const form = $('#modal form');
  if (form) {
    const hint = document.createElement('p'); hint.className = 'hint'; hint.textContent = connectionHint(status);
    form.querySelector('.form-actions').before(hint);
    if (status?.saved && !status.connected) {
      const message = document.createElement('p'); message.className = 'hint'; message.textContent = reconnectMessage(status); form.prepend(message);
      form.querySelector('.form-actions').insertAdjacentHTML('afterbegin', btn('icloud-disconnect', 'Gespeicherte Anmeldung löschen', '', 'danger'));
    }
    const disconnect = form.querySelector('[data-action="icloud-disconnect"]');
    if (status?.saved && status.connected && disconnect) disconnect.textContent = 'Trennen & Zugang löschen';
  }
}
function changed() { rememberICloudConfigured(!!status?.configured); window.dispatchEvent(new CustomEvent('icloud-connection', { detail: status })); }
export function initICloudConnection(isUnlocked) {
  canManage = isUnlocked;
  document.addEventListener('click', async event => {
    if (!canManage()) return;
    const target = event.target.closest('[data-action]');
    if (target?.dataset.action === 'icloud-connect') openICloudConnection();
    if (target?.dataset.action === 'icloud-health') {
      target.disabled = true;
      const output = target.closest('.icloud-network-check').querySelector('[data-icloud-health]');
      output.textContent = 'Verbindung zu Apple wird geprüft …';
      try { const result = await icloud.health(); if (output.isConnected) output.textContent = result.message; }
      catch (error) { if (output.isConnected) output.textContent = error.message; }
      finally { if (target.isConnected) target.disabled = false; }
    }
    if (target?.dataset.action === 'icloud-disconnect') {
      target.disabled = true;
      try { status = await icloud.disconnect(); closeDialog(); changed(); toast('iCloud getrennt'); }
      catch (error) { target.disabled = false; toast(error.message); }
    }
  });
  document.addEventListener('submit', async event => {
    const form = event.target, kind = form.dataset.form;
    if (!['icloud-connect', 'icloud-mapping'].includes(kind)) return;
    if (!canManage()) { event.preventDefault(); return; }
    event.preventDefault(); const submit = form.querySelector('[type="submit"]'), errorBox = form.querySelector('[data-icloud-error]');
    const input = new FormData(form), values = Object.fromEntries(input);
    if (kind === 'icloud-connect') { form.elements.password.value = ''; input.delete('password'); }
    submit.disabled = true; errorBox.hidden = true;
    try {
      status = kind === 'icloud-connect' ? await icloud.connect(values) : await icloud.map(values);
      if (kind === 'icloud-connect') { if (canManage() && form.isConnected && $('#modal').open) renderConnection(); }
      else if (canManage()) { closeDialog(); toast('Drei iCloud-Kalender zugeordnet'); }
      changed();
    } catch (error) { if (form.isConnected) { errorBox.textContent = error.message; errorBox.hidden = false; submit.disabled = false; } }
    finally { if ('password' in values) values.password = ''; }
  });
}
