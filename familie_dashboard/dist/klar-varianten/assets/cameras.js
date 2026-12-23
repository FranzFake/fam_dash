import { cameraSettings } from './data/cameras.js';
import { store } from './data/store.js';
import { $, initDialogs, safeUrl } from './ui.js';
import { icon } from './icons.js';
import { pageLayout } from './page-layout.js';
import { initShell } from './shell.js';
import { initAppearance } from './appearance.js';

const root = document.documentElement;
const settingsLink = '<a class="camera-settings-link" href="./einstellungen.html#camera-settings">' + icon('settings') + ' Kameras einrichten</a>';
let request, playing, leaving = false;
const canPlay = () => !leaving && !document.hidden && !root.hasAttribute('data-display-lock');
const reset = () => { request?.abort(); playing?.abort(); request = playing = null; };
function card(index, configured) {
  const title = 'Kamera ' + (index + 1);
  return `<article class="camera-card" aria-labelledby="camera-${index}">
    <header><h2 id="camera-${index}">${title}</h2>${configured ? '<small role="status">Verbindung wird aufgebaut …</small>' : ''}</header>
    <div class="camera-picture">${configured ? '' : '<p>Für diese Kamera ist noch keine Stream-Adresse hinterlegt.</p>'}</div>
  </article>`;
}

async function play(cardElement, camera, signal) {
  const picture = cardElement.querySelector('.camera-picture'), status = cardElement.querySelector('[role="status"]');
  const url = safeUrl(camera.url);
  const fail = text => {
    if (signal.aborted) return;
    status.textContent = 'Nicht verfügbar';
    const message = document.createElement('p');
    message.textContent = text;
    picture.replaceChildren(message);
  };
  if (!url) return fail('Die Stream-Adresse in den Kamera-Einstellungen prüfen.');
  if (location.protocol === 'https:' && new URL(url).protocol === 'http:') return fail('Für diese HTTPS-Seite braucht der Stream ebenfalls eine HTTPS-Adresse. Alternativ das Dashboard über seinen Direktzugriff im Heimnetz öffnen.');
  const title = cardElement.querySelector('h2').textContent;
  const format = camera.format === 'auto' ? (/\.m3u8$/i.test(new URL(url).pathname) ? 'hls' : /\.(mp4|webm|ogg)$/i.test(new URL(url).pathname) ? 'video' : 'mjpeg') : camera.format;
  const streamError = 'Der Stream ist nicht erreichbar oder kann nicht wiedergegeben werden. Adresse und Format in den Einstellungen prüfen.';
  if (format === 'mjpeg') {
    const image = document.createElement('img');
    image.alt = title;
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('load', () => { if (!signal.aborted) status.textContent = 'Bild verfügbar'; }, { signal });
    image.addEventListener('error', () => { image.removeAttribute('src'); fail(streamError); }, { signal });
    signal.addEventListener('abort', () => image.removeAttribute('src'), { once: true });
    picture.replaceChildren(image);
    image.src = url;
    return;
  }

  const video = document.createElement('video');
  video.autoplay = video.muted = video.defaultMuted = video.playsInline = video.controls = true;
  video.setAttribute('aria-label', title);
  video.addEventListener('playing', () => { status.textContent = 'Wiedergabe läuft'; }, { signal });
  video.addEventListener('canplay', () => { if (video.paused) status.textContent = 'Wiedergabe bereit'; }, { signal });
  let player;
  const stopVideo = () => {
    player?.destroy(); player = null;
    video.pause(); video.removeAttribute('src'); video.load();
  };
  signal.addEventListener('abort', stopVideo, { once: true });
  video.addEventListener('error', () => { if (picture.contains(video)) { fail(streamError); stopVideo(); } }, { signal });
  picture.replaceChildren(video);
  if (format !== 'hls' || video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = url;
    return;
  }
  try {
    const { default: Hls } = await import('./vendor/hls/hls.js');
    if (signal.aborted) return;
    if (!Hls.isSupported()) { fail('Dieser Browser unterstützt HLS nicht. Wenn möglich den MJPEG-Stream der Kamera verwenden.'); return; }
    player = new Hls({ maxBufferLength: 12, backBufferLength: 10 });
    player.on(Hls.Events.ERROR, (_, data) => {
      if (data.fatal) { fail('Der HLS-Stream konnte nicht geladen werden. Adresse und CORS-Freigabe der Stream-Quelle prüfen.'); stopVideo(); }
    });
    player.loadSource(url);
    player.attachMedia(video);
  } catch { fail(streamError); stopVideo(); }
}

async function refresh() {
  reset();
  if (!canPlay()) return;
  request = new AbortController();
  const signal = request.signal, grid = $('#camera-streams'), status = $('#camera-status');
  status.textContent = 'Kameras werden geladen …';
  grid.replaceChildren();
  try {
    const { cameras } = await cameraSettings({ signal });
    if (signal.aborted || !canPlay()) return;
    const configured = cameras.map((camera, index) => ({ camera, index })).filter(({ camera }) => camera.url);
    status.textContent = configured.length ? '' : 'Unter Einstellungen → Kamera kannst du bis zu zwei Livebilder hinzufügen.';
    grid.innerHTML = configured.length ? configured.map(({ index }) => card(index, true)).join('') : card(0, false) + card(1, false);
    if (!configured.length) return;
    playing = new AbortController();
    configured.forEach(({ camera }, i) => void play(grid.children[i], camera, playing.signal));
  } catch {
    if (!signal.aborted) status.textContent = 'Die Kamera-Einstellungen konnten nicht geladen werden. Bitte erneut versuchen.';
  }
}

initDialogs();
initShell();
$('#app').innerHTML = pageLayout('camera', 'Kamera', 'Livebilder', settingsLink + `<button type="button" data-camera-refresh>${icon('refresh')} Neu verbinden</button>`, '<p class="camera-page-status" id="camera-status" role="status"></p><div class="camera-grid" id="camera-streams" aria-label="Livebilder"></div>');
initAppearance(() => store.data.settings);
$('[data-camera-refresh]').addEventListener('click', () => void refresh());
document.addEventListener('visibilitychange', () => { if (document.hidden) reset(); else if (!request) void refresh(); });
new MutationObserver(() => {
  if (root.hasAttribute('data-display-lock')) { reset(); $('#camera-streams').replaceChildren(); }
  else if (!request) void refresh();
}).observe(root, { attributes: true, attributeFilter: ['data-display-lock'] });
window.addEventListener('pagehide', () => { leaving = true; reset(); $('#camera-streams').replaceChildren(); });
window.addEventListener('pageshow', event => { if (event.persisted) { leaving = false; void refresh(); } });
void refresh();
