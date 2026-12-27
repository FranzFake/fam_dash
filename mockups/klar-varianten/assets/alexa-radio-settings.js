import { alexaRadio } from './data/alexa-radio.js';
import { settingsAccess } from './data/settings-access.js';

export function alexaRadioFields() {
  return `<p class="hint">Wähle die Media-Player-Entität deines Echo, damit das Wanddashboard auch per Sprache gestartete Wiedergabe anzeigt.</p>
    <label class="field">Integration<select data-radio-integration disabled><option value="alexa_devices">Alexa Devices (offiziell)</option><option value="alexa_media">Alexa Media Player (HACS)</option></select></label>
    <label class="field">Media-Player-Entität des Echo<select data-radio-speaker disabled><option value="">Nicht eingerichtet</option></select></label>
    <div data-radio-official>
      <label class="field">Alexa-Geräte-ID<input type="text" maxlength="32" autocomplete="off" autocapitalize="off" spellcheck="false" data-radio-device disabled></label>
      <p class="hint">Falls die ID nicht vorausgefüllt ist: In Home Assistant unter Entwicklerwerkzeuge → Aktionen „Alexa Devices: Textbefehl senden“ öffnen, den Echo auswählen und die <code>device_id</code> aus der YAML-Ansicht kopieren.</p>
    </div>
    <p class="hint" data-radio-hacs hidden>Alexa Media Player muss auf deiner Home-Assistant-Instanz bereits eingerichtet sein.</p>
    <label class="field">Lautstärke des Echo<select data-radio-volume disabled><option value="">Derselbe Player</option></select></label>
    <p class="hint">Radio Fritz stellt diese Entität vor dem Start über Home Assistant auf 25 %. Wähle hier den Echo aus, wenn du oben eine andere Entität für die Wiedergabe gewählt hast.</p>
    <label class="field-row radio-volume-option"><input type="checkbox" data-radio-show-volume checked disabled> Lautstärkeregler im Widget anzeigen</label>
    <div class="field-row"><button type="button" data-radio-save disabled>Media Player speichern</button><button type="button" data-radio-reload>Media Player neu laden</button></div>
    <p class="hint" role="status" data-radio-status></p>`;
}

export function attachAlexaRadioSettings(form) {
  const panel = form.querySelector('#alexa-radio-settings');
  const speaker = panel.querySelector('[data-radio-speaker]'), volume = panel.querySelector('[data-radio-volume]'), save = panel.querySelector('[data-radio-save]');
  const reload = panel.querySelector('[data-radio-reload]'), status = panel.querySelector('[data-radio-status]');
  const integration = panel.querySelector('[data-radio-integration]'), device = panel.querySelector('[data-radio-device]'), showVolume = panel.querySelector('[data-radio-show-volume]');
  const official = panel.querySelector('[data-radio-official]'), hacs = panel.querySelector('[data-radio-hacs]');
  const deviceByEntity = new Map();
  let loaded = false;
  function availability() {
    const isOfficial = integration.value === 'alexa_devices';
    official.hidden = !isOfficial; hacs.hidden = isOfficial;
    speaker.disabled = save.disabled = !loaded;
    integration.disabled = volume.disabled = showVolume.disabled = !loaded || !speaker.value;
    device.disabled = !loaded || !speaker.value || !isOfficial;
  }
  function fill(select, items, selected, placeholder) {
    select.replaceChildren(new Option(placeholder, ''));
    for (const item of items) select.add(new Option(item.name === item.id ? item.id : `${item.name} · ${item.id}`, item.id));
    if (selected && !items.some(item => item.id === selected)) select.add(new Option('Derzeit nicht verfügbar · ' + selected, selected));
    select.value = selected || '';
  }
  async function run(value) {
    speaker.disabled = volume.disabled = save.disabled = reload.disabled = integration.disabled = device.disabled = showVolume.disabled = true;
    status.textContent = value ? 'Wird gespeichert …' : 'Media Player werden geladen …';
    try {
      const result = await alexaRadio('config', { value, token: settingsAccess.token });
      if (!panel.isConnected) return;
      if (value) {
        status.textContent = 'Media Player gespeichert.';
        window.dispatchEvent(new Event('alexa-radio-configured'));
      } else {
        fill(speaker, result.players, result.entity, 'Nicht eingerichtet');
        fill(volume, result.players.filter(item => item.volume), result.volumeEntity, 'Derselbe Player');
        deviceByEntity.clear();
        for (const item of result.players) if (item.deviceId) deviceByEntity.set(item.id, item.deviceId);
        integration.value = result.integration; showVolume.checked = result.showVolume;
        device.value = result.deviceId || deviceByEntity.get(speaker.value) || '';
        loaded = true;
        status.textContent = result.players.length ? 'Die Auswahl gilt für alle Wanddashboards.' : 'Keine Media-Player-Entität gefunden.';
      }
    } catch (error) { status.textContent = error.message; }
    finally { reload.disabled = false; availability(); }
  }
  speaker.onchange = () => {
    volume.value = '';
    device.value = deviceByEntity.get(speaker.value) || '';
    availability();
  };
  integration.onchange = availability;
  save.onclick = () => void run({
    entity: speaker.value, volumeEntity: speaker.value ? volume.value : '', integration: integration.value,
    deviceId: speaker.value && integration.value === 'alexa_devices' ? device.value.trim().toLowerCase() : '', showVolume: showVolume.checked
  });
  reload.onclick = () => void run();
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    if (!reload.disabled && !loaded && !status.textContent) void run();
  });
  observer.observe(panel);
}
