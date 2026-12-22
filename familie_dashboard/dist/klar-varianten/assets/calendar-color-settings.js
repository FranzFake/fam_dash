import { calendarColors, calendarPalette, defaultCalendarColors } from './data/calendar-colors.js';

const calendars = [['family', 'Familie'], ['oskar', 'Oskar'], ['karl', 'Karl']];
function previewStyle(color) {
  return ['day', 'night'].flatMap(mode => Object.entries(calendarPalette(color, mode)).map(([part, value]) => `--preview-${mode}-${part}:${value}`)).join(';');
}

export function calendarColorFields(settings) {
  const colors = calendarColors(settings.calendarColors);
  return `<fieldset class="calendar-color-settings"><legend>Kalenderfarben</legend><p class="hint">Farbe antippen, um sie zu ändern. Gilt für Termine und Legende in allen Kalenderansichten. <a href="./einstellungen.html#calendar-subscriptions">Farben der Kalender-Abos ändern</a>.</p><div class="calendar-color-list">${calendars.map(([id, name]) => `<label class="calendar-color-choice" style="${previewStyle(colors[id])}"><span class="calendar-color-heading"><strong>${name}</strong><output data-calendar-color-value>${colors[id].toUpperCase()}</output></span><input type="color" name="calendarColor-${id}" value="${colors[id]}" aria-label="Farbe für ${name}" data-calendar-color><span class="calendar-color-preview" aria-hidden="true"><time>14:00–15:00</time><strong>Beispieltermin</strong></span></label>`).join('')}</div><button type="button" class="text-button" data-reset-calendar-colors>Standardfarben</button></fieldset>`;
}

export function attachCalendarColors(form) {
  const update = input => {
    const choice = input.closest('.calendar-color-choice');
    choice.style.cssText = previewStyle(input.value);
    choice.querySelector('[data-calendar-color-value]').textContent = input.value.toUpperCase();
  };
  for (const name of ['input', 'change']) form.addEventListener(name, event => { if (event.target.matches('[data-calendar-color]')) update(event.target); });
  form.querySelector('[data-reset-calendar-colors]').addEventListener('click', () => {
    for (const [id, color] of Object.entries(defaultCalendarColors)) {
      const input = form.elements.namedItem(`calendarColor-${id}`);
      input.value = color; update(input);
    }
  });
}
