import test from 'node:test';
import assert from 'node:assert/strict';
import { dynamicCalendarLayout } from '../mockups/klar-varianten/assets/data/calendar-layout.js';
import { calendarPreferences } from '../mockups/klar-varianten/assets/data/calendar-preferences.js';
import { calendarSettingsFields, readCalendarSettings } from '../mockups/klar-varianten/assets/calendar-settings.js';

const layout = (now, extra = {}) => dynamicCalendarLayout({from:7,to:21,now,viewportHeight:600,maxHeight:72,...extra});
const near = (value, expected) => assert.ok(Math.abs(value - expected) < .02, `${value} ≈ ${expected}`);

test('Dynamic morning fits the entire day without scroll; noon expands with one previous hour', () => {
  const morning = layout(7);
  near(morning.hourHeight,600 / 14);
  assert.equal(morning.scrollTop,0);
  near(morning.hourHeight * 14 + morning.trailingHeight,600);
  assert.deepEqual(layout(8),morning);
  const noon = layout(12);
  assert.equal(noon.hourHeight,60);
  assert.equal(noon.scrollTop,240);
  near((12 - 7) * noon.hourHeight - noon.scrollTop,noon.hourHeight);
  assert.equal(noon.trailingHeight,0);
});

test('Dynamic height grows continuously, respects the selected cap and retains the 1 h margin even late at night', () => {
  for (const maximum of [32,48,64,72,128]) {
    let previous = 0;
    for (let minute = 7 * 60; minute < 24 * 60; minute++) {
      const now = minute / 60, to = Math.max(21,Math.floor(now) + 1);
      const result = layout(now,{to,maxHeight:maximum});
      assert.ok(result.hourHeight <= Math.min(72,maximum));
      // The default range extends at night, which can reduce the height if not capped yet.
      if (now < 21) assert.ok(result.hourHeight >= previous);
      previous = result.hourHeight;
      if (now >= 8) near((now - 7) * result.hourHeight - result.scrollTop,result.hourHeight);
      assert.ok(result.hourHeight * (to - 7) + result.trailingHeight - result.scrollTop >= 599.98);
    }
  }
  assert.equal(layout(18,{maxHeight:48}).hourHeight,48);
  assert.ok(layout(20).trailingHeight > 0);
});

test('Other dates fit all hours, all-day rows/resizing change the available area, and early/late events stay reachable', () => {
  assert.equal(layout(18,{followToday:false}).scrollTop,0);
  near(layout(18,{followToday:false}).hourHeight,600 / 14);
  const small = layout(12,{viewportHeight:360});
  assert.equal(small.hourHeight,36);
  assert.equal(small.scrollTop,144);
  const extended = layout(1,{from:0,to:24});
  assert.equal(extended.hourHeight,25);assert.equal(extended.scrollTop,0);
  assert.equal(dynamicCalendarLayout({from:7,to:7,viewportHeight:600}),null);
  assert.equal(layout(12,{viewportHeight:0}),null);
});

test('Calendar settings keep dynamic mode and its independent maximum; existing automatic and fixed heights remain valid', () => {
  assert.equal(calendarPreferences({hourHeight:'dynamic'}).hourHeight,'dynamic');
  assert.equal(calendarPreferences({hourHeight:'dynamic'}).dynamicHourHeightMax,72);
  assert.equal(calendarPreferences({hourHeight:128,dynamicHourHeightMax:56}).hourHeight,128);
  assert.equal(calendarPreferences({hourHeight:0}).hourHeight,0);
  for (const invalid of [null,0,31,73,1000,'bad']) assert.equal(calendarPreferences({dynamicHourHeightMax:invalid}).dynamicHourHeightMax,72);
  const form = new FormData();
  form.set('hourHeight','dynamic');form.set('dynamicHourHeightMax','56');form.set('rollingDays','7');
  const result = readCalendarSettings(form);
  assert.equal(result.hourHeight,'dynamic');assert.equal(result.dynamicHourHeightMax,56);
  const html = calendarSettingsFields(result);
  assert.match(html,/<option value="dynamic" selected>Dynamisch/);
  assert.match(html,/name="dynamicHourHeightMax"[^>]*max="72"/);
  assert.doesNotMatch(html,/NaN|dynamic Pixel|hourHeight[^>]*value="undefined"/);
});
