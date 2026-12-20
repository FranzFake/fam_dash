import { displayRequest } from './data/display-api.js';
import { settingsAccess } from './data/settings-access.js';
import { esc } from './ui.js';
import { icon } from './icons.js';

export function displaySettingsSection() {
  return `<section class="settings-panel" id="display-settings"><div class="settings-panel-title">${icon('lock')}<h2>Displaysperre</h2></div><p class="hint">„Deaktivieren“ in der Navigation sperrt das Dashboard auf allen Bildschirmen und schaltet das ausgewählte Display aus. Die Sperre bleibt nach einem Neustart erhalten.</p><label class="field">Bildschirm-Entität in Home Assistant<input name="displayScreenEntity" list="display-screen-entities" placeholder="switch.tablet_bildschirm" autocomplete="off" maxlength="210"><datalist id="display-screen-entities"></datalist></label><p class="hint">Die Bildschirm-Entität aus der Fully-Kiosk-Integration verwenden (switch oder light). Der Eintrag wird nur im App-Speicher hinterlegt.</p><div class="field-row"><label class="field">Eigene Display-PIN · vier Ziffern<input name="displayNewPin" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password" placeholder="Neue PIN"></label><label class="field">Display-PIN wiederholen<input name="displayConfirmPin" type="password" inputmode="numeric" maxlength="4" autocomplete="new-password" placeholder="Wiederholen"></label></div><p class="hint" data-display-pin-status>Display-Einstellungen werden geladen …</p><button type="button" data-display-save disabled>${icon('check')} Displaysperre speichern</button><p class="hint" data-display-config-status role="status"></p><p class="hint">Eigene Home-Assistant-Entität: <code>binary_sensor.familien_dashboard_gesperrt</code><br>on = gesperrt · off = aktiv. In der Bewegungsautomation nur bei off schalten; nach Wartezeiten die Bedingung erneut prüfen. Bei unbekanntem oder nicht verfügbarem Status bleibt die Automation aus.</p><p class="hint">Nach dem Einschalten zeigt eine Berührung ausschließlich das PIN-Ziffernfeld auf schwarzem Grund. Fully Kiosk muss das Aufwecken durch Berührung unterstützen. Die Display-PIN ist unabhängig von der Einstellungs-PIN.</p></section>`;
}

export function attachDisplaySettings(form) {
  const section = form.querySelector('#display-settings');
  if (!section) return;
  const button = section.querySelector('[data-display-save]'), status = section.querySelector('[data-display-config-status]');
  let revision = null;
  const pinStatus = configured => {section.querySelector('[data-display-pin-status]').textContent = configured ? 'Display-PIN eingerichtet. Felder leer lassen, um sie beizubehalten.' : 'Vor dem ersten Deaktivieren eine eigene Display-PIN festlegen.';};
  const load = async () => {
    button.disabled = true;
    try {
      const result = await displayRequest('config',undefined,settingsAccess.token);
      if (!section.isConnected) return;
      revision = result.revision;form.elements.displayScreenEntity.value = result.screenEntity;
      section.querySelector('datalist').innerHTML = result.screens.map(s=>`<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
      pinStatus(result.pinConfigured);
      status.textContent = result.configError || (result.homeAssistantAvailable ? 'Home Assistant verbunden.' : 'Lokale Vorschau: Die Gerätesteuerung ist erst im aktualisierten Home-Assistant-Add-on verfügbar.');
      button.disabled = false;
    } catch (error) {status.textContent = error.message;button.textContent = 'Display-Einstellungen erneut laden';button.disabled = false;}
  };
  button.addEventListener('click',async () => {
    if (revision === null) {void load();return;}
    const newPin = form.elements.displayNewPin.value, confirm = form.elements.displayConfirmPin.value, screenEntity = form.elements.displayScreenEntity.value.trim();
    if (newPin !== confirm || newPin && !/^\d{4}$/.test(newPin)) {status.textContent = 'Zwei gleiche vierstellige Display-PINs eingeben.';return;}
    if (screenEntity && !/^(switch|light)\.[a-z0-9_]{1,200}$/.test(screenEntity)) {status.textContent = 'Eine gültige Bildschirm-Entität (switch.… oder light.…) eintragen.';return;}
    button.disabled = true;status.textContent = 'Wird gespeichert …';
    try {
      const result = await displayRequest('config',{revision,screenEntity,...(newPin ? {newPin} : {})},settingsAccess.token);
      if (!section.isConnected) return;
      revision = result.revision;form.elements.displayNewPin.value = '';form.elements.displayConfirmPin.value = '';
      pinStatus(result.pinConfigured);status.textContent = 'Displaysperre zentral gespeichert.';
    } catch (error) {status.textContent = error.message;if (error.status === 409) revision = null;}
    finally {button.disabled = false;}
  });
  void load();
}
