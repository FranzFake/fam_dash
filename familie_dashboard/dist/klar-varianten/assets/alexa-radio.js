import { alexaRadio } from './data/alexa-radio.js';
import { icon } from './icons.js';
import { toast } from './ui.js';
import { navigateApp } from './page-navigation.js';

const logo = new URL('./radio-fritz.png', import.meta.url).href;
let initialized = false, working = false, loading, model;
const powerLabel = () => model?.playing ? 'Alexa-Wiedergabe stoppen' : 'Alexa-Wiedergabe starten';

export function radioButtons() {
  return `<div class="nav-media" role="group" aria-label="Alexa und Radio">
    <button type="button" data-alexa-radio="toggle" aria-label="${powerLabel()}" title="${powerLabel()}" aria-pressed="${model?.playing === true}" ${working ? 'disabled' : ''}>${icon('power')}</button>
    <button type="button" data-alexa-radio="fritz" aria-label="Radio Fritz vom rbb auf Alexa starten, Lautstärke 25 Prozent" title="Radio Fritz · 25 %" ${working ? 'disabled' : ''}><img src="${logo}" alt="" width="30" height="30"></button>
  </div>`;
}

function updateButtons() {
  for (const button of document.querySelectorAll('[data-alexa-radio]')) {
    button.disabled = working;
    if (button.dataset.alexaRadio === 'toggle') {
      button.setAttribute('aria-pressed', String(model?.playing === true));
      button.setAttribute('aria-label', powerLabel());
      button.title = powerLabel();
    }
  }
}

function refresh() {
  if (loading) return loading;
  loading = alexaRadio('status').then(value => { model = value; updateButtons(); return value; }).finally(() => { loading = null; });
  return loading;
}

export function initAlexaRadio() {
  if (initialized) return;
  initialized = true;
  const update = () => {
    if (!working && !document.hidden && !document.documentElement.hasAttribute('data-display-lock') && document.querySelector('.nav-media')) void refresh().catch(() => {});
  };
  queueMicrotask(update);
  setInterval(update, 12000);
  document.addEventListener('visibilitychange', update);
  window.addEventListener('pageshow', update);
  window.addEventListener('alexa-radio-configured', update);
  document.addEventListener('click', async event => {
    const button = event.target.closest('[data-alexa-radio]');
    if (!button || working || document.documentElement.hasAttribute('data-display-lock')) return;
    working = true; updateButtons();
    try {
      const status = await refresh();
      if (!status.configured) { navigateApp('./einstellungen.html#alexa-radio-settings'); return; }
      const result = await alexaRadio('control', { value: { action: button.dataset.alexaRadio } });
      toast({ fritz: 'Fritz bei 25 % angefordert.', stop: 'Stopp an Alexa gesendet.', resume: 'Wiedergabe auf Alexa angefordert.' }[result.action]);
      void refresh().catch(() => {});
    } catch (error) { toast(error.message); }
    finally { working = false; updateButtons(); }
  });
}
