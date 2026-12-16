import { webuntis } from './data/webuntis.js';
import { $, esc, field, btn, dialog, closeDialog, toast } from './ui.js';
import { icon } from './icons.js';
import { connectionHint, reconnectMessage } from './connection-messages.js';

export function initWebUntisConnection(isUnlocked) {
  const changed = async () => {
    let status;
    try { status = await webuntis.status(); } catch {}
    if (isUnlocked()) window.dispatchEvent(new CustomEvent('webuntis-connection', { detail: status }));
  };
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-action]');
    if (!isUnlocked() || !button) return;
    if (button.dataset.action === 'webuntis-manage') {
      dialog('WebUntis · Oskar', '<p class="hint">Verbindung wird geprüft …</p>');
      let status;
      try { status = await webuntis.status(); } catch {}
      if (!isUnlocked() || !$('#modal').open) return;
      const account = status?.accounts?.oskar;
      dialog('WebUntis · Oskar', account?.connected
        ? `<div class="connection-state">${icon('check')}<h3>Mit ${esc(account.school || 'WebUntis')} verbunden</h3><p>Oskars persönlicher Stundenplan wird auf der Stundenplanseite geladen.</p><p class="hint">${esc(connectionHint(status))}</p><div class="form-actions">${btn('webuntis-disconnect', 'Verbindung trennen', '', 'danger')}${btn('close', 'Schließen')}</div></div>`
        : `<form data-form="webuntis-connect"><div class="connection-intro">${icon('school')}<span><strong>Oskars Stundenplan verbinden</strong><small>Persönlichen Schülerzugang verwenden.</small></span></div>${!status ? '<p class="form-error">Der lokale Verbindungsdienst ist nicht erreichbar.</p>' : ''}${field('host','WebUntis-Server','merian.webuntis.com','text','required')}${field('school','Schule / Kennung','merian','text','required')}${field('username','Benutzername','','text','required autocomplete="username"')}${field('password','Passwort','','password','required autocomplete="current-password"')}<p class="hint">${esc(connectionHint(status))}</p><p class="form-error" data-webuntis-error role="alert" hidden></p><div class="form-actions">${btn('close','Abbrechen')}<button type="submit" class="primary">Verbinden</button></div></form>`);
      const content = $('#modal form') || $('#modal .connection-state');
      if (content) {
        if (account?.saved && !account.connected) {
          const message = document.createElement('p'); message.className = 'hint'; message.textContent = reconnectMessage(account); content.prepend(message);
          content.querySelector('.form-actions').insertAdjacentHTML('afterbegin', btn('webuntis-disconnect', 'Gespeicherte Anmeldung löschen', '', 'danger'));
        }
        const disconnect = content.querySelector('[data-action="webuntis-disconnect"]');
        if (account?.saved && account.connected && disconnect) disconnect.textContent = 'Trennen & Zugang löschen';
      }
    }
    if (button.dataset.action === 'webuntis-disconnect') {
      button.disabled = true;
      try { await webuntis.disconnect('oskar'); if (isUnlocked()) { closeDialog(); await changed(); toast('WebUntis getrennt · manueller Plan aktiv'); } }
      catch (error) { if (button.isConnected) { button.disabled = false; toast(error.message); } }
    }
  });
  document.addEventListener('submit', async event => {
    const form = event.target;
    if (form.dataset.form !== 'webuntis-connect') return;
    event.preventDefault(); if (!isUnlocked()) return;
    const submit = form.querySelector('[type="submit"]'), errorBox = form.querySelector('[data-webuntis-error]');
    const values = Object.fromEntries(new FormData(form)); values.child = 'oskar';
    form.elements.password.value = ''; submit.disabled = true; submit.textContent = 'Verbinde …'; errorBox.hidden = true;
    try { await webuntis.connect(values); if (isUnlocked()) { closeDialog(); await changed(); toast('WebUntis verbunden'); } }
    catch (error) { if (isUnlocked() && form.isConnected) { errorBox.textContent = error.message; errorBox.hidden = false; submit.disabled = false; submit.textContent = 'Erneut verbinden'; } }
    finally { values.password = ''; }
  });
}
