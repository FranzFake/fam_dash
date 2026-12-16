import test from 'node:test';
import assert from 'node:assert/strict';
import { householdColors, defaultHouseholdColors, applyHouseholdColors } from '../mockups/klar-varianten/assets/data/household-colors.js';
import { readHouseholdColors } from '../mockups/klar-varianten/assets/household-color-settings.js';
import { calendarPalette } from '../mockups/klar-varianten/assets/data/calendar-colors.js';

test('Existing households get four color defaults; partial or invalid saved colors cannot inject CSS', () => {
  assert.deepEqual(householdColors(), defaultHouseholdColors);
  const colors = householdColors({ claudia: '#FFAA33', marco: 'red;--ink:red', oskar: '#fff', karl: '#112233', other: '#000000' });
  assert.deepEqual(colors, { claudia: '#ffaa33', marco: defaultHouseholdColors.marco, oskar: defaultHouseholdColors.oskar, karl: '#112233' });
  colors.claudia = '#000000';
  assert.equal(householdColors().claudia, '#b46235');
});

test('Reading the settings form normalizes four household colors and ignores calendar color inputs', () => {
  const form = new FormData();
  for (const [id, color] of Object.entries({ claudia: '#CC3366', marco: '#115599', oskar: '#112233', karl: '#ffffff' })) form.set(`householdColor-${id}`, color);
  form.set('calendarColor-oskar', '#ff0000');
  assert.deepEqual(readHouseholdColors(form), { claudia: '#cc3366', marco: '#115599', oskar: '#112233', karl: '#ffffff' });
});

test('Changing themes applies readable household colors without writing calendar or global semantic colors', () => {
  const properties = new Map(), root = { style: { setProperty: (name, value) => properties.set(name, value) } };
  const settings = { householdColors: { claudia: '#ffffff', marco: '#000000', oskar: '#ffff00', karl: '#ff0000' } };
  for (const theme of ['day', 'night']) {
    applyHouseholdColors(root, settings, theme);
    assert.equal(properties.size, 12);
    for (const [id, color] of Object.entries(settings.householdColors)) {
      for (const [part, value] of Object.entries(calendarPalette(color, theme))) assert.equal(properties.get(`--household-${id}-${part}`), value);
    }
    assert.ok([...properties.keys()].every(name => name.startsWith('--household-')));
  }
});
