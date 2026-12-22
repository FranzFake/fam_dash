import { webuntis, webUntisReconnectMessage } from './data/webuntis.js';
import { $, esc, field, btn, dialog, closeDialog, toast } from './ui.js';
import { icon } from './icons.js';
import { connectionHint } from './connection-messages.js';

export function webUntisConnectionSettings() {
  return `<p class="hint">Hier kannst du den WebUntis-Zugang neu anmelden oder die gespeicherte Anmeldung trennen.</p>${btn('webuntis-manage', icon('school') + ' WebUntis verwalten')}`;
}

function connectionForm(status, statusError) {
  const account = status?.accounts?.oskar, hasConnection = account?.saved || account?.connected;
  const summary = account?.connected ? `Verbunden mit ${account.school || 'WebUntis'}.` : webUntisReconnectMessage(account) || 'Kein WebUntis-Zugang verbunden.';
  return `<form data-form="webuntis-connect">
    <div class="connection-intro">${icon('school')}<span><strong>Persönlicher Stundenplan</strong><small>${esc(statusError || summary)}</small></span></div>
    ${field('host', 'WebUntis-Server', account?.host || 'merian.webuntis.com', 'text', 'required')}
    ${field('school', 'Schule / Kennung', account?.school || 'merian', 'text', 'required')}
    ${field('username', 'Benutzername', '', 'text', 'required autocomplete="username"')}
    ${field('password', 'Passwort', '', 'password', 'required autocomplete="current-password"')}
    <p class="hint">${esc(connectionHint(status))}</p><p class="form-error" data-webuntis-error role="alert" hidden></p>
    <div class="form-actions">${hasConnection ? btn('webuntis-confirm-disconnect', 'Verbindung trennen', '', 'danger') : ''}${btn('close', 'Schließen')}<button type="submit" class="primary">${hasConnection ? 'Neu anmelden' : 'Verbinden'}</button></div>
    ${hasConnection ? `<section data-webuntis-confirm hidden><p>Beim Trennen wird die gespeicherte WebUntis-Anmeldung gelöscht. Der manuelle Stundenplan bleibt erhalten.</p><div class="form-actions">${btn('webuntis-cancel-disconnect', 'Abbrechen')}${btn('webuntis-disconnect', 'Trennen und Zugang löschen', '', 'danger')}</div></section>` : ''}
  </form>`;
}

export function initWebUntisConnection(isUnlocked) {
  const changed = async () => {
    try {
      const status = await webuntis.status();
      if (isUnlocked() && status?.accounts) window.dispatchEvent(new CustomEvent('webuntis-connection', { detail: status }));
    } catch { /* A successful change can still precede a failed status refresh. */ }
  };

  const setBusy = (form, busy) => {
    form.toggleAttribute('data-busy', busy);
    form.querySelectorAll('[data-action^="webuntis-"], button[type="submit"]').forEach(button => { button.disabled = busy; });
  };
  const showError = (form, error) => {
    if (!isUnlocked() || !form.isConnected) return;
    const box = form.querySelector('[data-webuntis-error]');
    box.textContent = error.message; box.hidden = false;
  };

  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-action]');
    if (!isUnlocked() || !button) return;
    if (button.dataset.action === 'webuntis-manage') {
      dialog('WebUntis · Oskar', '<p class="hint" data-webuntis-check>Verbindung wird geprüft …</p>');
      const waiting = $('[data-webuntis-check]');
      let status, statusError;
      try { status = await webuntis.status(); } catch (error) { statusError = error.message; }
      if (isUnlocked() && waiting.isConnected && $('#modal').open) dialog('WebUntis · Oskar', connectionForm(status, statusError));
      return;
    }
    const form = button.closest('[data-form="webuntis-connect"]');
    if (!form || form.hasAttribute('data-busy')) return;
    const confirmation = form.querySelector('[data-webuntis-confirm]');
    if (button.dataset.action === 'webuntis-confirm-disconnect') {
      confirmation.hidden = false;
      form.querySelector('[type="submit"]').disabled = true;
      confirmation.querySelector('[data-action="webuntis-cancel-disconnect"]').focus();
    }
    if (button.dataset.action === 'webuntis-cancel-disconnect') {
      confirmation.hidden = true;
      form.querySelector('[type="submit"]').disabled = false;
      form.querySelector('[data-action="webuntis-confirm-disconnect"]').focus();
    }
    if (button.dataset.action === 'webuntis-disconnect' && !confirmation.hidden) {
      setBusy(form, true);
      try {
        await webuntis.disconnect('oskar');
        if (isUnlocked()) { if (form.isConnected && $('#modal').open) closeDialog(); toast('WebUntis getrennt · manueller Plan aktiv'); await changed(); }
      } catch (error) { showError(form, error); }
      finally { if (form.isConnected) { setBusy(form, false); form.querySelector('[type="submit"]').disabled = !confirmation.hidden; } }
    }
  });

  document.addEventListener('submit', async event => {
    const form = event.target;
    if (form.dataset.form !== 'webuntis-connect') return;
    event.preventDefault();
    if (!isUnlocked() || form.hasAttribute('data-busy') || form.querySelector('[data-webuntis-confirm]:not([hidden])')) return;
    const submit = form.querySelector('[type="submit"]'), label = submit.textContent;
    const values = Object.fromEntries(new FormData(form)); values.child = 'oskar';
    form.elements.password.value = '';
    setBusy(form, true); submit.textContent = 'Verbinde …';
    form.querySelector('[data-webuntis-error]').hidden = true;
    try {
      await webuntis.connect(values);
      if (isUnlocked()) { if (form.isConnected && $('#modal').open) closeDialog(); toast('WebUntis verbunden'); await changed(); }
    } catch (error) { showError(form, error); }
    finally {
      values.password = '';
      if (form.isConnected) { setBusy(form, false); submit.textContent = label; }
    }
  });
}
