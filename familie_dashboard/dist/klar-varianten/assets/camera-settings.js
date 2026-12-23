import { cameraSettings } from './data/cameras.js';
import { settingsAccess } from './data/settings-access.js';

const formats = [['auto', 'Automatisch'], ['mjpeg', 'MJPEG'], ['hls', 'HLS (.m3u8)'], ['video', 'Video (MP4 / WebM)']];

export function cameraSettingsFields() {
  return `<p class="hint">Trage pro Kamera die direkte HTTP(S)-Adresse des Livestreams ein. Eine Kamera mit leerer Adresse wird auf der Kameraseite ausgeblendet.</p>
    <fieldset class="camera-settings-fields" data-camera-fields disabled>
      ${[1, 2].map(number => `<div class="camera-settings-slot">
        <label class="field">Kamera ${number} · Stream-Adresse<input type="text" inputmode="url" maxlength="2000" autocomplete="off" autocapitalize="off" spellcheck="false" data-camera-url></label>
        <label class="field">Stream-Format<select data-camera-format>${formats.map(([value, title]) => `<option value="${value}">${title}</option>`).join('')}</select></label>
      </div>`).join('')}
      <button type="button" data-cameras-save>Kameras speichern</button>
    </fieldset>
    <button type="button" class="text-button" data-cameras-reload>Gespeicherte Kameras neu laden</button>
    <p class="hint" role="status" data-cameras-status>Kamera-Einstellungen werden geladen …</p>`;
}

export function attachCameraSettings(form) {
  const panel = form.querySelector('#camera-settings'), fields = panel.querySelector('[data-camera-fields]');
  const urls = [...fields.querySelectorAll('[data-camera-url]')], types = [...fields.querySelectorAll('[data-camera-format]')];
  const reload = panel.querySelector('[data-cameras-reload]'), status = panel.querySelector('[data-cameras-status]');
  let revision = null;
  async function run(value) {
    fields.disabled = reload.disabled = true;
    try {
      const next = await cameraSettings({ value, token: settingsAccess.token });
      if (!panel.isConnected) return;
      revision = next.revision;
      next.cameras.forEach((camera, index) => { urls[index].value = camera.url; types[index].value = camera.format; });
      status.textContent = value ? 'Kameras gespeichert.' : 'Adressen für alle Bildschirme.';
    } catch (error) { status.textContent = error.message; }
    finally { fields.disabled = revision === null; reload.disabled = false; }
  }
  panel.querySelector('[data-cameras-save]').addEventListener('click', () => void run({
    revision,
    cameras: urls.map((input, index) => ({ url: input.value.trim(), format: types[index].value }))
  }));
  reload.addEventListener('click', () => void run());
  void run();
}
