import { householdColors, defaultHouseholdColors } from './data/household-colors.js';
import { calendarPalette } from './data/calendar-colors.js';

const people = [['claudia', 'Claudia'], ['marco', 'Marco'], ['oskar', 'Oskar'], ['karl', 'Karl']];
const previewStyle = color => ['day', 'night'].flatMap(mode => Object.entries(calendarPalette(color, mode)).map(([part, value]) => `--preview-${mode}-${part}:${value}`)).join(';');

export function householdColorFields(settings) {
  const colors = householdColors(settings.householdColors);
  return `<fieldset class="household-color-settings"><legend>Farben der Namenskreise</legend><p class="hint">Farbe je Person antippen. Gilt für die Kreise im Haushaltskalender, die Personenauswahl, die Monats- und Jahreszähler sowie die Strichlisten auf der Kalenderseite.</p><div class="household-color-list">${people.map(([id, name]) => `<label class="household-color-choice" style="${previewStyle(colors[id])}"><span class="household-color-heading"><strong>${name}</strong><output data-household-color-value>${colors[id].toUpperCase()}</output></span><input type="color" name="householdColor-${id}" value="${colors[id]}" aria-label="Haushaltsfarbe für ${name}" data-household-color><span class="household-color-preview" aria-hidden="true">${name[0]}</span></label>`).join('')}</div><button type="button" class="text-button" data-reset-household-colors>Standardfarben</button></fieldset>`;
}

export function readHouseholdColors(form) {
  return householdColors(Object.fromEntries(people.map(([id]) => [id, form.get(`householdColor-${id}`)])));
}

export function attachHouseholdColors(form) {
  const update = input => {
    const choice = input.closest('.household-color-choice');
    choice.style.cssText = previewStyle(input.value);
    choice.querySelector('[data-household-color-value]').textContent = input.value.toUpperCase();
  };
  for (const name of ['input', 'change']) form.addEventListener(name, event => { if (event.target.matches('[data-household-color]')) update(event.target); });
  form.querySelector('[data-reset-household-colors]').addEventListener('click', () => {
    for (const [id, color] of Object.entries(defaultHouseholdColors)) {
      const input = form.elements.namedItem(`householdColor-${id}`);
      input.value = color; update(input);
    }
  });
}
