import { calendarColors } from './calendar-colors.js';

// Zero fits the full day; dynamic grows the remaining day within a shared limit.
export const calendarDefaults = { rollingDays: 7, hourHeight: 0, dynamicHourHeightMax: 72, allowCalendarWrites: false };
export function calendarPreferences(settings = {}) {
  const days = Number(settings.rollingDays), height = Number(settings.hourHeight), max = Number(settings.dynamicHourHeightMax);
  return {
    rollingDays: Number.isInteger(days) && days >= 2 && days <= 14 ? days : calendarDefaults.rollingDays,
    hourHeight: settings.hourHeight === 'dynamic' ? 'dynamic' : Number.isInteger(height) && height >= 32 && height <= 128 ? height : 0,
    dynamicHourHeightMax: Number.isInteger(max) && max >= 32 && max <= 72 ? max : calendarDefaults.dynamicHourHeightMax,
    allowCalendarWrites: settings.allowCalendarWrites === true,
    calendarColors: calendarColors(settings.calendarColors)
  };
}
