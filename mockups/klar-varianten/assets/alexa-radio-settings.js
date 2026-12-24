import { alexaRadio } from './data/alexa-radio.js';
import { settingsAccess } from './data/settings-access.js';

export function alexaRadioFields() {
  return `<p class="hint">Wähle den Home-Assistant-Player, der direkte Audio-URLs auf deinem Echo abspielt. Die Alexa-Devices-Entität kann für die Lautstärke verwendet werden. Die Fritz-Taste startet den Stream aus der ARD Audiothek bei 25 % Lautstärke.</p>
    <label class="field">Wiedergabe auf dem Echo<select data-radio-speaker disabled><option value="">Nicht eingerichtet</option></select></label>
    <label class="field">Lautstärke des Echo<select data-radio-volume disabled><option value="">Derselbe Player</option></select></label>
    <div class="field-row"><button type="button" data-radio-save disabled>Media Player speichern</button><button type="button" data-radio-reload>Media Player neu laden</button></div>
    <p class="hint" role="status" data-radio-status></p>`;
}

export function attachAlexaRadioSettings(form) {
  const panel = form.querySelector('#alexa-radio-settings');
  const speaker = panel.querySelector('[data-radio-speaker]'), volume = panel.querySelector('[data-radio-volume]'), save = panel.querySelector('[data-radio-save]');
  const reload = panel.querySelector('[data-radio-reload]'), status = panel.querySelector('[data-radio-status]');
  let loaded = false;
  function fill(select, items, selected, placeholder) {
    select.replaceChildren(new Option(placeholder, ''));
    for (const item of items) select.add(new Option(item.name === item.id ? item.id : `${item.name} · ${item.id}`, item.id));
    if (selected && !items.some(item => item.id === selected)) select.add(new Option('Derzeit nicht verfügbar · ' + selected, selected));
    select.value = selected || '';
  }
  async function run(value) {
    speaker.disabled = volume.disabled = save.disabled = reload.disabled = true;
    status.textContent = value ? 'Wird gespeichert …' : 'Media Player werden geladen …';
    try {
      const result = await alexaRadio('config', { value, token: settingsAccess.token });
      if (!panel.isConnected) return;
      if (value) {
        status.textContent = 'Media Player gespeichert.';
        window.dispatchEvent(new Event('alexa-radio-configured'));
      } else {
        fill(speaker, result.players, result.entity, 'Nicht eingerichtet');
        fill(volume, result.volumes, result.volumeEntity, 'Derselbe Player');
        loaded = true;
        status.textContent = result.players.length ? 'Die Auswahl gilt für alle Wanddashboards.' : 'Kein Player mit Medienstart und Stopp gefunden.';
      }
    } catch (error) { status.textContent = error.message; }
    finally { speaker.disabled = save.disabled = !loaded; volume.disabled = !loaded || !speaker.value; reload.disabled = false; }
  }
  speaker.onchange = () => { if (!speaker.value) volume.value = ''; volume.disabled = !speaker.value; };
  save.onclick = () => void run({ entity: speaker.value, volumeEntity: speaker.value ? volume.value : '' });
  reload.onclick = () => void run();
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    if (!reload.disabled && !loaded && !status.textContent) void run();
  });
  observer.observe(panel);
}
