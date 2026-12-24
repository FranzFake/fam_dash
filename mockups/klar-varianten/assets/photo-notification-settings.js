import { apiPath } from './data/api-path.js';
import { settingsAccess } from './data/settings-access.js';
import { icon } from './icons.js';

export function photoNotificationSettingsSection() {
  return `<section class="settings-panel" id="photo-notification-settings"><div class="settings-panel-title">${icon('notes')}<h2>Fotos und Livestreams aus Home Assistant</h2></div><p class="hint">Ein Foto im Vollbild oder einen einzelnen Livestream als Popup auf geöffneten Wanddashboards anzeigen. Eine aktive Displaysperre bleibt bestehen.</p><label class="field">Standard-Standzeit · Sekunden<input type="number" name="photoNotificationDuration" value="20" min="5" max="3600" step="1" inputmode="numeric"></label><p class="hint">5–3600 Sekunden. Eine mitgesendete <code>duration</code> überschreibt diesen Standard für die jeweilige Nachricht.</p><button type="button" data-photo-save>Standzeit speichern</button><p class="hint" data-photo-config-status role="status">Einstellungen werden geladen …</p><label class="field">Benachrichtigungs-Endpunkt<input readonly value="http://homeassistant.local:8098/local/familie/api/notify" aria-label="Benachrichtigungs-Endpunkt"></label><p class="hint">Bei Bedarf homeassistant.local durch die Geräteadresse und 8098 durch den freigegebenen Add-on-Port ersetzen. Der Aufruf erfolgt aus der Automation, unabhängig von der Browser-Anmeldung.</p><div class="field-row"><button type="button" data-photo-key>Neuen Zugangsschlüssel erzeugen</button><button type="button" data-photo-disable>Empfang deaktivieren</button></div><div data-photo-secret hidden><label class="field">Authorization · nur jetzt sichtbar<input readonly autocomplete="off" spellcheck="false" data-photo-token aria-label="Authorization für Home Assistant"></label><button type="button" data-photo-copy>Authorization kopieren</button><p class="hint">Diesen Wert in Home Assistant in <code>secrets.yaml</code> hinterlegen. Der Schlüssel wird nur einmal angezeigt. Ein neuer Schlüssel macht den bisherigen ungültig.</p></div><details><summary>Bildpfade, Livestream und Anzeige</summary><p class="hint">Für ein Live-Popup <code>camera_slot: 1</code> oder <code>camera_slot: 2</code> und optional <code>duration</code> senden. Der Kameraplatz verweist auf die Stream-Adresse unter <a href="./einstellungen.html#camera-settings">Einstellungen → Kamera</a>.</p><p class="hint">Vorhandene Schnappschüsse unter <code>/media/…</code>, Medienquellen unter <code>media-source://media_source/local/…</code> oder Bilder unter <code>/local/…</code> senden. Alternativ <code>camera: camera.beispiel</code> für einen aktuellen Kamera-Schnappschuss verwenden. JPEG, PNG und WebP bis 8 MB werden unterstützt.</p><p class="hint">Der Medienordner wird im aktualisierten Add-on nur lesend eingebunden. Das Foto wird nach Ende der Standzeit aus dem Dashboard-Speicher entfernt. Neuere Nachrichten ersetzen das aktuelle Foto oder Live-Popup. Ein geschlossener Browser oder eine fremde Android-App kann keinen Web-Hinweis anzeigen; das Dashboard muss geöffnet sein.</p></details></section>`;
}

export function attachPhotoNotificationSettings(form) {
  const section = form.querySelector('#photo-notification-settings');
  if (!section) return;
  const status = section.querySelector('[data-photo-config-status]'), duration = form.elements.photoNotificationDuration;
  let busy = false;
  async function request(value) {
    const response = await fetch(apiPath('notifications') + '/config', { method: value ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', headers: { 'X-Family-Settings-Token': settingsAccess.token, ...(value ? { 'Content-Type': 'application/json' } : {}) }, ...(value ? { body: JSON.stringify(value) } : {}), signal: AbortSignal.timeout(10000) });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) throw Error(result?.error || 'Foto-Einstellungen nicht verfügbar. Serverversion prüfen.');
    return result;
  }
  async function run(value) {
    if (busy) return;
    busy = true;
    section.querySelectorAll('button').forEach(button => { button.disabled = true; });
    try {
      const result = await request(value);
      if (!section.isConnected) return;
      duration.value = result.defaultDuration;
      status.textContent = result.configured ? 'Empfang aktiviert. Standzeit ist zentral gespeichert.' : 'Empfang deaktiviert. Zum Aktivieren einen Zugangsschlüssel erzeugen.';
      if (value?.action) {
        section.querySelector('[data-photo-token]').value = result.token ? 'Bearer ' + result.token : '';
        section.querySelector('[data-photo-secret]').hidden = !result.token;
      }
    } catch (error) { status.textContent = error.message; }
    finally { busy = false; section.querySelectorAll('button').forEach(button => { button.disabled = false; }); }
  }
  section.querySelector('[data-photo-save]').addEventListener('click', () => { if (duration.reportValidity()) void run({ defaultDuration: Number(duration.value) }); });
  section.querySelector('[data-photo-key]').addEventListener('click', () => { if (duration.reportValidity()) void run({ action: 'rotate', defaultDuration: Number(duration.value) }); });
  section.querySelector('[data-photo-disable]').addEventListener('click', () => { void run({ action: 'disable' }); });
  section.querySelector('[data-photo-copy]').addEventListener('click', async () => {
    const field = section.querySelector('[data-photo-token]');
    try { await navigator.clipboard.writeText(field.value); status.textContent = 'Authorization kopiert. In Home Assistant als Secret speichern.'; }
    catch { field.focus(); field.select(); status.textContent = 'Authorization markiert. Mit Strg+C kopieren.'; }
  });
  void run();
}
