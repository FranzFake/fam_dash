import { nightAppearance, nightPalette } from './data/appearance-preferences.js';

function updatePreview(element, settings) {
  for (const [name, color] of Object.entries(nightPalette(settings.nightDarkness, settings))) element.style.setProperty('--sample-' + name, color);
}

export function nightAppearanceFields(settings) {
  const appearance = nightAppearance(settings), { nightDarkness, nightSurface, nightGray } = appearance;
  const palette = Object.entries(nightPalette(nightDarkness, appearance)).map(([name, color]) => `--sample-${name}:${color}`).join(';');
  return `<div class="night-appearance-settings">
    <label class="field" for="night-surface">Farbwelt der Nachtansicht<select id="night-surface" name="nightSurface" data-night-field><option value="blue" ${nightSurface === 'blue' ? 'selected' : ''}>Blaugrau · bisherige Nachtfarben</option><option value="gray" ${nightSurface === 'gray' ? 'selected' : ''}>Neutrales Grau</option></select></label>
    <div class="night-surface-slider" data-night-slider="blue" ${nightSurface === 'gray' ? 'hidden' : ''}><label class="field" for="night-darkness">Stärke der Nachtfarben <output id="night-darkness-value" for="night-darkness">${nightDarkness}%</output><input id="night-darkness" name="nightDarkness" data-night-field type="range" min="0" max="100" step="1" value="${nightDarkness}" aria-describedby="night-colors-help"></label><div class="night-slider-labels" aria-hidden="true"><span>Heller</span><span>Dunkler</span></div></div>
    <div class="night-surface-slider" data-night-slider="gray" ${nightSurface === 'gray' ? '' : 'hidden'}><label class="field" for="night-gray">Grauton der Flächen <output id="night-gray-value" for="night-gray">${nightGray}%</output><input id="night-gray" name="nightGray" data-night-field type="range" min="0" max="100" step="1" value="${nightGray}" aria-describedby="night-colors-help"></label><div class="night-slider-labels" aria-hidden="true"><span>Hellgrau</span><span>Anthrazit</span></div></div>
    <div class="night-color-preview" data-night-preview style="${palette}" aria-hidden="true"><div><strong>Nachtansicht</strong><small>Vorschau der Flächen und Texte</small></div><div class="night-preview-card"><span>Beispieltermin</span><small>18:00–19:00</small></div></div><p class="hint" id="night-colors-help">Ändert die Flächenfarben der App. Texte passen sich an den Grauton an. Die Bildschirmabdunklung stellst du separat unter „Abdunkeln bei Inaktivität“ ein. Mit „Speichern“ für alle Bildschirme übernehmen. Das Mond-Symbol aktiviert den Nachtmodus dauerhaft.</p></div>`;
}

export function attachNightAppearance(form) {
  const update = () => {
    const appearance = nightAppearance(Object.fromEntries(['nightDarkness', 'nightSurface', 'nightGray'].map(name => [name, form.elements[name].value])));
    form.querySelector('#night-darkness-value').textContent = appearance.nightDarkness + '%';
    form.querySelector('#night-gray-value').textContent = appearance.nightGray + '%';
    form.querySelectorAll('[data-night-slider]').forEach(element => { element.hidden = element.dataset.nightSlider !== appearance.nightSurface; });
    updatePreview(form.querySelector('[data-night-preview]'), appearance);
  };
  form.querySelectorAll('[data-night-field]').forEach(input => input.addEventListener('input', update));
}
