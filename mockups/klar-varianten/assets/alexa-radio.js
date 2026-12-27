import { alexaRadio } from './data/alexa-radio.js';
import { apiPath } from './data/api-path.js';
import { icon } from './icons.js';
import { toast } from './ui.js';
import { navigateApp } from './page-navigation.js';

const logo = new URL('./radio-fritz.png', import.meta.url).href;
const labels = { playing: 'Spielt', buffering: 'Lädt …', paused: 'Pausiert', idle: 'Bereit', off: 'Aus', standby: 'Standby', on: 'Bereit', unavailable: 'Nicht erreichbar', unknown: 'Status unbekannt' };
let initialized = false, working = false, loading, model, failed = false, refreshTimer;

export function radioWidget() {
  if (model || failed) queueMicrotask(updateWidget);
  return `<section class="nav-media" aria-label="Alexa Media Player">
    <div class="nav-media-now">
      <div class="nav-media-art" aria-hidden="true"><span data-radio-fallback>${icon('speaker')}</span><img data-radio-station src="${logo}" alt="" hidden><img data-radio-cover alt="" hidden></div>
      <div class="nav-media-meta">
        <p class="nav-media-state" data-radio-state role="status">Alexa …</p>
        <p class="nav-media-title" data-radio-title hidden></p>
        <p class="nav-media-credit" data-radio-artist hidden></p>
        <p class="nav-media-credit" data-radio-album hidden></p>
      </div>
    </div>
    <label class="nav-media-volume" data-radio-volume-row hidden>${icon('volume')}<input type="range" min="0" max="100" step="1" value="25" aria-label="Alexa-Lautstärke" data-radio-level><span data-radio-percent></span></label>
    <div class="nav-media-actions">
      <button type="button" data-alexa-radio="stop" title="Wiedergabe auf Alexa stoppen">${icon('power')}<span>Aus</span></button>
      <button type="button" data-alexa-radio="fritz" title="Radio Fritz auf Alexa mit 25 % Lautstärke starten"><img src="${logo}" alt="" width="22" height="22"><span>Radio Fritz</span></button>
    </div>
  </section>`;
}

function displayText(node, value, optional = false) {
  if (node.textContent !== value) node.textContent = value;
  node.title = value;
  if (optional) node.hidden = !value;
}

function updateArt(root, coverId, station) {
  const art = root.querySelector('[data-radio-cover]');
  const fallback = root.querySelector('[data-radio-fallback]'), radio = root.querySelector('[data-radio-station]');
  const fallbackVisibility = () => { fallback.hidden = !art.hidden || station; radio.hidden = !art.hidden || !station; };
  art.onload = coverId ? () => { art.hidden = false; fallbackVisibility(); } : null;
  art.onerror = coverId ? () => { art.hidden = true; art.dataset.retryAt = String(Date.now() + 35000); fallbackVisibility(); } : null;
  if (art.dataset.coverId !== coverId || coverId && art.hidden && Number(art.dataset.retryAt) <= Date.now()) {
    art.hidden = true;
    art.dataset.coverId = coverId;
    delete art.dataset.retryAt;
    if (coverId) art.src = apiPath('alexa-radio') + '/cover/' + encodeURIComponent(coverId);
    else art.removeAttribute('src');
  }
  fallbackVisibility();
}

function updateWidget() {
  for (const root of document.querySelectorAll('.nav-media')) {
    const connected = !failed && model?.available;
    root.dataset.playing = String(!!(connected && model.playing));
    displayText(root.querySelector('[data-radio-state]'), failed ? 'Nicht erreichbar' : !model ? 'Alexa …' : !model.configured ? 'Alexa einrichten' : labels[model.state] || 'Status unbekannt');
    displayText(root.querySelector('[data-radio-title]'), connected ? model.title || model.channel : '', true);
    displayText(root.querySelector('[data-radio-artist]'), connected ? model.artist : '', true);
    displayText(root.querySelector('[data-radio-album]'), connected ? model.album : '', true);
    updateArt(root, connected ? model.coverId : '', !!(connected && model.station));
    const slider = root.querySelector('[data-radio-level]'), row = slider.closest('label');
    const showVolume = connected && model.canSetVolume && Number.isFinite(model.volume);
    row.hidden = !showVolume;
    slider.disabled = working;
    if (showVolume && !working && document.activeElement !== slider) slider.value = String(Math.round(model.volume * 100));
    const percent = slider.value + ' %';
    slider.setAttribute('aria-valuetext', percent);
    root.querySelector('[data-radio-percent]').textContent = percent;
    for (const button of root.querySelectorAll('[data-alexa-radio]')) button.disabled = working || (button.dataset.alexaRadio === 'stop' && !!model?.configured && connected && !model.canStop);
  }
}

function refresh() {
  if (loading) return loading;
  loading = alexaRadio('status').then(value => { model = value; failed = false; return value; })
    .catch(error => { failed = true; throw error; }).finally(() => { loading = null; updateWidget(); });
  return loading;
}

const unlocked = () => !document.documentElement.hasAttribute('data-display-lock');
function refreshVisible() {
  if (!working && !document.hidden && unlocked() && document.querySelector('.nav-media')) void refresh().catch(() => {});
}

async function control(action, level) {
  if (working || !unlocked()) return;
  working = true; updateWidget();
  try {
    const current = model && !failed ? model : await refresh();
    if (!current.configured || action === 'fritz' && !current.radioReady) {
      navigateApp('./einstellungen.html#alexa-radio-settings'); return;
    }
    await alexaRadio('control', { value: action === 'volume' ? { action, level } : { action } });
    if (action !== 'volume') toast(action === 'fritz' ? 'Radio Fritz bei 25 % angefordert.' : 'Stopp an Alexa gesendet.');
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(refreshVisible, 900);
  } catch (error) { toast(error.message); }
  finally { working = false; updateWidget(); }
}

export function initAlexaRadio() {
  if (initialized) return;
  initialized = true;
  queueMicrotask(refreshVisible);
  setInterval(refreshVisible, 5000);
  document.addEventListener('visibilitychange', refreshVisible);
  window.addEventListener('pageshow', refreshVisible);
  window.addEventListener('online', refreshVisible);
  window.addEventListener('alexa-radio-configured', refreshVisible);
  document.addEventListener('click', event => {
    const button = event.target.closest('[data-alexa-radio]');
    if (button) void control(button.dataset.alexaRadio);
  });
  document.addEventListener('input', event => {
    const slider = event.target.closest('[data-radio-level]');
    if (!slider) return;
    const percent = slider.value + ' %';
    slider.setAttribute('aria-valuetext', percent);
    slider.parentElement.querySelector('[data-radio-percent]').textContent = percent;
  });
  document.addEventListener('change', event => {
    const slider = event.target.closest('[data-radio-level]');
    if (!slider) return;
    void control('volume', Number(slider.value) / 100);
  });
}
