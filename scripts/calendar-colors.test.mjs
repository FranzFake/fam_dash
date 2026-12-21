import test from 'node:test';
import assert from 'node:assert/strict';
import { calendarColors, defaultCalendarColors, calendarPalette } from '../mockups/klar-varianten/assets/data/calendar-colors.js';
import { calendarPreferences } from '../mockups/klar-varianten/assets/data/calendar-preferences.js';
import { readCalendarSettings } from '../mockups/klar-varianten/assets/calendar-settings.js';

test('Existing settings get independent color defaults; partial/invalid selections cannot inject CSS', () => {
  const old = { hourHeight: 80, rollingDays: 9, allowCalendarWrites: false };
  const upgraded = calendarPreferences(old);
  assert.deepEqual(upgraded, { ...old, dynamicHourHeightMax:72, calendarColors: { ...defaultCalendarColors } });
  assert.equal(old.calendarColors, undefined);
  upgraded.calendarColors.family = '#ff0000';
  assert.equal(calendarColors().family, '#237d60');
  assert.deepEqual(calendarColors({ family: '#FF8A22', oskar: 'red;--ink:red', karl: '#abc', other: '#ffffff' }), {
    family: '#ff8a22', oskar: defaultCalendarColors.oskar, karl: defaultCalendarColors.karl
  });
});

test('Saving colors preserves calendar layout and read-only access', () => {
  const form = new FormData();
  form.set('hourHeight', '96'); form.set('rollingDays', '10');
  form.set('calendarColor-family', '#FF0000'); form.set('calendarColor-oskar', '#ffffff'); form.set('calendarColor-karl', '#332211');
  assert.deepEqual(readCalendarSettings(form), {
    hourHeight: 96, dynamicHourHeightMax:72, rollingDays: 10, allowCalendarWrites: false,
    calendarColors: { family: '#ff0000', oskar: '#ffffff', karl: '#332211' }
  });
});

function luminance(hex) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return c[0] * .2126 + c[1] * .7152 + c[2] * .0722;
}
test('Text stays readable for light, dark and saturated choices in both themes; markers keep the exact chosen color', () => {
  const channels = ['00', '33', '66', '99', 'cc', 'ff'];
  for (const red of channels) for (const green of channels) for (const blue of channels) for (const theme of ['day', 'night']) {
    const color = '#' + red + green + blue, palette = calendarPalette(color, theme);
    const a = luminance(palette.ink), b = luminance(palette.bg), ratio = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    assert.equal(palette.color, color);
    assert.ok(ratio >= 4.5, `${color} ${theme}: ${ratio}`);
  }
});
