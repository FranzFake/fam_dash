import { calendarPalette } from './calendar-colors.js';

export const defaultHouseholdColors = Object.freeze({ claudia: '#b46235', marco: '#237d60', oskar: '#3767cc', karl: '#9250a4' });

export function householdColors(value) {
  return Object.fromEntries(Object.entries(defaultHouseholdColors).map(([id, fallback]) => [id,
    typeof value?.[id] === 'string' && /^#[0-9a-f]{6}$/i.test(value[id]) ? value[id].toLowerCase() : fallback
  ]));
}

export function applyHouseholdColors(root, settings, theme, surface) {
  for (const [id, color] of Object.entries(householdColors(settings?.householdColors))) {
    for (const [part, value] of Object.entries(calendarPalette(color, theme, surface))) root.style.setProperty(`--household-${id}-${part}`, value);
  }
}
