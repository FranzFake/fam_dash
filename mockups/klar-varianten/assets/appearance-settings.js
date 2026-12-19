import { nightDarkness, nightPalette } from './data/appearance-preferences.js';

function updatePreview(element, value) {
  for (const [name, color] of Object.entries(nightPalette(value))) element.style.setProperty('--sample-' + name, color);
}

export function nightAppearanceFields(settings) {
  const value = nightDarkness(settings.nightDarkness);
  const palette = Object.entries(nightPalette(value)).map(([name, color]) => `--sample-${name}:${color}`).join(';');
  return `<div class="night-appearance-settings"><label class="field" for="night-darkness">Stärke der Nachtfarben <output id="night-darkness-value" for="night-darkness">${value}%</output><input id="night-darkness" name="nightDarkness" type="range" min="0" max="100" step="1" value="${value}" aria-describedby="night-darkness-help"></label><div class="night-slider-labels" aria-hidden="true"><span>Heller</span><span>Dunkler</span></div><div class="night-color-preview" data-night-preview style="${palette}" aria-hidden="true"><div><strong>Nachtansicht</strong><small>Vorschau der Nachtfarben</small></div><div class="night-preview-card"><span>Beispieltermin</span><small>18:00–19:00</small></div></div><p class="hint" id="night-darkness-help">Das Mond-Symbol aktiviert den Nachtmodus dauerhaft. Berührungen ändern ihn nicht. Der Regler passt die Farben direkt in der Vorschau an. Mit „Speichern“ übernehmen.</p></div>`;
}

export function attachNightAppearance(form) {
  const input = form.elements.nightDarkness;
  input.addEventListener('input', () => {
    const value = nightDarkness(input.value);
    form.querySelector('#night-darkness-value').textContent = value + '%';
    updatePreview(form.querySelector('[data-night-preview]'), value);
  });
}
