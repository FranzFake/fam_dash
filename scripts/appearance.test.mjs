import test from 'node:test';
import assert from 'node:assert/strict';
import { nightDarkness, nightPalette } from '../mockups/klar-varianten/assets/data/appearance-preferences.js';
import { calendarPalette } from '../mockups/klar-varianten/assets/data/calendar-colors.js';

function luminance(hex) {
  const values = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return values[0] * .2126 + values[1] * .7152 + values[2] * .0722;
}
function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }

test('existing installations retain the original night colors and malformed darkness settings are bounded', () => {
  for (const value of [undefined, null, '', false, {}, 'invalid', Infinity]) assert.equal(nightDarkness(value), 50);
  assert.equal(nightDarkness(-20), 0); assert.equal(nightDarkness(200), 100); assert.equal(nightDarkness('72'), 72);
  assert.equal(nightPalette().panel, '#19212e'); assert.equal(nightPalette().canvas, '#10151e');
  assert.deepEqual(nightPalette('invalid'), nightPalette(50));
});

test('night backgrounds become steadily darker without reducing text contrast', () => {
  let previous = Infinity;
  for (let level = 0; level <= 100; level++) {
    const colors = nightPalette(level), light = luminance(colors.panel);
    assert.ok(light <= previous); previous = light;
    assert.ok(luminance(colors.canvas) < light);
    for (const [ink, background] of [['ink', 'panel'], ['muted', 'panel'], ...['coral', 'blue', 'yellow', 'green', 'purple', 'orange', 'pink'].map(name => [name + '-ink', name + '-bg'])]) {
      assert.ok(contrast(colors[ink], colors[background]) >= 4.5, `${level}: ${ink} on ${background}`);
    }
  }
});

test('custom calendar and household hues stay readable on the adjustable night surfaces', () => {
  for (const level of [0, 25, 50, 75, 100]) for (const color of ['#ffffff', '#000000', '#ff0000', '#00ff00', '#0000ff', '#ffff00']) {
    const palette = calendarPalette(color, 'night', nightPalette(level).panel);
    assert.equal(palette.color, color);
    assert.ok(contrast(palette.ink, palette.bg) >= 4.5);
    assert.deepEqual(calendarPalette(color, 'day', nightPalette(level).panel), calendarPalette(color, 'day'));
  }
});
