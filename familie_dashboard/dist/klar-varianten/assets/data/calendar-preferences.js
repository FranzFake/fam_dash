import { calendarColors } from './calendar-colors.js';

// Shared, browser-local presentation settings. A zero hour height fits the window.
export const calendarDefaults = { rollingDays: 7, hourHeight: 0, allowCalendarWrites: false };
export function calendarPreferences(settings = {}) {
  const days = Number(settings.rollingDays), height = Number(settings.hourHeight);
  return {
    rollingDays: Number.isInteger(days) && days >= 2 && days <= 14 ? days : calendarDefaults.rollingDays,
    hourHeight: Number.isInteger(height) && height >= 32 && height <= 128 ? height : 0,
    allowCalendarWrites: settings.allowCalendarWrites === true,
    calendarColors: calendarColors(settings.calendarColors)
  };
}
