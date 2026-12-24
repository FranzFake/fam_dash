import { apiPath } from './data/api-path.js';
import { cameraSettings } from './data/cameras.js';
import { playCameraStream } from './camera-stream.js';

let started = false;
export function initPhotoNotifications({ canShow = () => !document.documentElement.hasAttribute('data-display-lock') } = {}) {
  if (started) return;
  started = true;
  const api = apiPath('notifications');
  let stylesReady = false;
  const stylesheet = document.createElement('link'); stylesheet.rel = 'stylesheet'; stylesheet.href = new URL('./photo-notifications.css', import.meta.url).href;
  stylesheet.onload = () => { stylesReady = true; };
  document.head.append(stylesheet);
  let dialog, liveDialog, playback, notification = null, deadline = 0, displayed = '', dismissed = '', source, syncing = false, delivery = 0;
  const permitted = () => { try { return stylesReady && !document.hidden && canShow(); } catch { return false; } };
  function resetMedia() {
    playback?.abort(); playback = null;
    if (liveDialog) dialog.querySelector('.camera-notification-media').replaceChildren();
    else dialog?.querySelector('img').removeAttribute('src');
  }
  function close() {
    if (!displayed) return;
    if (dialog.open) dialog.close();
    resetMedia(); displayed = '';
  }
  function dismiss() { dismissed = notification?.id || ''; close(); }
  function mount(live) {
    if (dialog && liveDialog === live) return;
    close(); dialog?.remove(); liveDialog = live;
    dialog = document.createElement('dialog');
    if (live) {
      dialog.className = 'camera-notification';
      dialog.setAttribute('aria-label', 'Kamera-Livestream');
      dialog.innerHTML = '<div class="camera-notification-media"></div><p role="status"></p><button type="button" aria-label="Livestream schließen">✕</button>';
    } else {
      dialog.className = 'photo-notification'; dialog.setAttribute('aria-labelledby', 'photo-notification-title');
      dialog.innerHTML = '<section class="photo-notification-content"><header><div><span>Foto-Hinweis</span><h2 id="photo-notification-title"></h2><p></p></div><button type="button" aria-label="Foto-Hinweis schließen">✕</button></header><div class="photo-notification-image"><img alt="Foto zur Benachrichtigung"><p role="status" hidden>Das Foto konnte nicht geladen werden.</p></div><footer><span>Schließt automatisch</span><output aria-label="Verbleibende Anzeigezeit"></output></footer><div class="photo-notification-progress" aria-hidden="true"><i></i></div></section>';
      const status = dialog.querySelector('[role="status"]');
      dialog.querySelector('img').addEventListener('error', () => { status.hidden = false; });
    }
    dialog.querySelector('button').addEventListener('click', dismiss);
    dialog.addEventListener('cancel', event => { event.preventDefault(); dismiss(); });
    document.body.append(dialog);
  }
  async function showCamera(slot) {
    playback = new AbortController();
    const { signal } = playback, picture = dialog.querySelector('.camera-notification-media'), status = dialog.querySelector('[role="status"]');
    status.textContent = 'Livestream wird geladen …'; status.hidden = false;
    const fail = text => { if (!signal.aborted) { picture.replaceChildren(); status.textContent = text; status.hidden = false; } };
    try {
      const { cameras } = await cameraSettings({ signal });
      if (signal.aborted) return;
      const camera = cameras[slot - 1];
      if (!camera?.url) { fail('Für diese Kamera ist keine Stream-Adresse hinterlegt.'); return; }
      await playCameraStream({ picture, camera, signal, title: 'Kamera-Livestream', controls: false, onStatus: () => { status.hidden = true; }, onError: fail });
    } catch { fail('Der Livestream konnte nicht geladen werden.'); }
  }
  function update() {
    const remaining = deadline - performance.now();
    if (!notification || remaining <= 0 || notification.id === dismissed || !permitted()) { close(); return; }
    const live = notification.cameraSlot !== undefined;
    mount(live);
    if (displayed !== notification.id) {
      if (displayed) resetMedia();
      if (live) void showCamera(notification.cameraSlot);
      else {
        dialog.querySelector('h2').textContent = notification.title;
        const message = dialog.querySelector('header p'); message.textContent = notification.message; message.hidden = !notification.message;
        dialog.querySelector('[role="status"]').hidden = true;
        dialog.querySelector('img').src = api + '/image/' + encodeURIComponent(notification.id);
      }
      displayed = notification.id;
      if (!dialog.open) dialog.showModal();
      dialog.querySelector('button').focus({ preventScroll: true });
    }
    if (live) return;
    dialog.querySelector('output').textContent = Math.ceil(remaining / 1000) + ' s';
    dialog.querySelector('.photo-notification-progress i').style.transform = 'scaleX(' + Math.min(1, Math.max(0, remaining / (notification.duration * 1000))) + ')';
  }
  function receive(value) {
    const item = value?.notification;
    if (!item) { delivery++; notification = null; close(); return; }
    if (typeof item.id !== 'string' || !/^[a-f0-9-]{36}$/.test(item.id) || !Number.isFinite(item.expiresAt) || !Number.isFinite(value.serverTime) || !Number.isFinite(item.duration)) return;
    if (item.cameraSlot !== undefined ? ![1, 2].includes(item.cameraSlot) : typeof item.title !== 'string' || typeof item.message !== 'string') return;
    delivery++;
    notification = item;
    // Base the countdown on server time; wall display clocks can be incorrect.
    deadline = performance.now() + Math.max(0, item.expiresAt - value.serverTime);
    update();
  }
  async function sync() {
    if (syncing || !permitted()) return;
    syncing = true;
    const revision = delivery;
    try {
      const response = await fetch(api + '/current', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(8000) });
      if (response.ok) { const value = await response.json(); if (revision === delivery) receive(value); }
      else if (revision === delivery && [401, 423].includes(response.status)) receive(null);
    }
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
  window.addEventListener('display-locked', () => { receive(null); source?.close(); source = null; });
  window.addEventListener('pagehide', () => { receive(null); source?.close(); source = null; });
  window.addEventListener('pageshow', () => { void sync(); connect(); });
  void sync(); connect();
}
