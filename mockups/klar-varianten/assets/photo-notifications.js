import { apiPath } from './data/api-path.js';

let started = false;
export function initPhotoNotifications({ canShow = () => !document.documentElement.hasAttribute('data-display-lock') } = {}) {
  if (started) return;
  started = true;
  const api = apiPath('notifications');
  let stylesReady = false;
  const stylesheet = document.createElement('link'); stylesheet.rel = 'stylesheet'; stylesheet.href = new URL('./photo-notifications.css', import.meta.url).href;
  stylesheet.onload = () => { stylesReady = true; };
  document.head.append(stylesheet);
  let dialog, notification = null, deadline = 0, displayed = '', dismissed = '', source, syncing = false;
  const permitted = () => { try { return stylesReady && !document.hidden && canShow(); } catch { return false; } };
  const close = () => { if (dialog?.open) dialog.close(); if (dialog) dialog.querySelector('img').removeAttribute('src'); displayed = ''; };
  function dismiss() { dismissed = notification?.id || ''; close(); }
  function mount() {
    if (dialog) return;
    dialog = document.createElement('dialog'); dialog.className = 'photo-notification'; dialog.setAttribute('aria-labelledby', 'photo-notification-title');
    dialog.innerHTML = '<section class="photo-notification-content"><header><div><span>Foto-Hinweis</span><h2 id="photo-notification-title"></h2><p></p></div><button type="button" aria-label="Foto-Hinweis schließen">✕</button></header><div class="photo-notification-image"><img alt="Foto zur Benachrichtigung"><p role="status" hidden>Das Foto konnte nicht geladen werden.</p></div><footer><span>Schließt automatisch</span><output aria-label="Verbleibende Anzeigezeit"></output></footer><div class="photo-notification-progress" aria-hidden="true"><i></i></div></section>';
    dialog.querySelector('button').addEventListener('click', dismiss);
    dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
    dialog.querySelector('img').addEventListener('error', () => { dialog.querySelector('[role="status"]').hidden = false; });
    document.body.append(dialog);
  }
  function update() {
    const remaining = deadline - performance.now();
    if (!notification || remaining <= 0 || notification.id === dismissed || !permitted()) { close(); return; }
    mount();
    if (displayed !== notification.id) {
      // Use textContent throughout: automation titles and messages are text.
      dialog.querySelector('h2').textContent = notification.title;
      const message = dialog.querySelector('header p'); message.textContent = notification.message; message.hidden = !notification.message;
      dialog.querySelector('[role="status"]').hidden = true;
      dialog.querySelector('img').src = api + '/image/' + encodeURIComponent(notification.id);
      displayed = notification.id;
      if (!dialog.open) dialog.showModal();
      dialog.querySelector('button').focus({ preventScroll: true });
    }
    dialog.querySelector('output').textContent = Math.ceil(remaining / 1000) + ' s';
    dialog.querySelector('.photo-notification-progress i').style.transform = 'scaleX(' + Math.min(1, Math.max(0, remaining / (notification.duration * 1000))) + ')';
  }
  function receive(value) {
    const item = value?.notification;
    if (!item) { notification = null; close(); return; }
    if (typeof item.id !== 'string' || !/^[a-f0-9-]{36}$/.test(item.id) || typeof item.title !== 'string' || typeof item.message !== 'string' || !Number.isFinite(item.expiresAt) || !Number.isFinite(value.serverTime) || !Number.isFinite(item.duration)) return;
    notification = item;
    // Base the countdown on server time; wall display clocks can be incorrect.
    deadline = performance.now() + Math.max(0, item.expiresAt - value.serverTime);
    update();
  }
  async function sync() {
    if (syncing || !permitted()) return;
    syncing = true;
    try { const response = await fetch(api + '/current', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(8000) }); if (response.ok) receive(await response.json()); else if ([401, 423].includes(response.status)) { notification = null; close(); } }
    catch { /* Existing countdown still expires while the connection recovers. */ }
    finally { syncing = false; }
  }
  function connect() {
    if (source || !permitted()) return;
    source = new EventSource(api + '/stream');
    source.addEventListener('notification', event => { try { receive(JSON.parse(event.data)); } catch {} });
    source.onerror = () => { /* EventSource reconnects with the normal browser session. */ };
  }
  setInterval(() => {
    update();
    if (!permitted()) { source?.close(); source = null; }
    else connect();
  }, 100);
  document.addEventListener('visibilitychange', () => { update(); if (!document.hidden) void sync(); });
  window.addEventListener('online', () => { void sync(); connect(); });
  window.addEventListener('display-locked', () => { notification = null; close(); source?.close(); source = null; });
  window.addEventListener('pagehide', () => { source?.close(); source = null; close(); });
  window.addEventListener('pageshow', () => { void sync(); connect(); });
  void sync(); connect();
}
