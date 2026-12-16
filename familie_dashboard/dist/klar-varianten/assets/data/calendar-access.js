import { store } from './store.js';
import { calendarPreferences } from './calendar-preferences.js';

export const calendarCanWrite = () => calendarPreferences(store.data.settings).allowCalendarWrites;
export function assertCalendarWrite() {
  if (!calendarCanWrite()) throw Error('Der Kalender ist im Lesemodus. Bearbeiten unter Einstellungen → Kalender freigeben.');
}
