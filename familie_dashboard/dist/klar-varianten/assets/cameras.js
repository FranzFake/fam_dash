import { cameraSettings } from './data/cameras.js';
import { store } from './data/store.js';
import { $, initDialogs } from './ui.js';
import { playCameraStream } from './camera-stream.js';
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

function play(cardElement, camera, signal) {
  const picture = cardElement.querySelector('.camera-picture'), status = cardElement.querySelector('[role="status"]');
  return playCameraStream({
    picture, camera, signal, title: cardElement.querySelector('h2').textContent,
    onStatus: text => { status.textContent = text; },
    onError: text => {
      status.textContent = 'Nicht verfügbar';
      const message = document.createElement('p');
      message.textContent = text;
      picture.replaceChildren(message);
    }
  });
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
