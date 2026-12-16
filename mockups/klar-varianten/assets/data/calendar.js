import { today, week } from '../dates.js';
// Demo adapter. Replace this module with a credential-free endpoint from HA/a backend.
export function calendarDemo() {
  const days = week(today()), events = [];
  const add = (day, calendar, time, end, title, location = '') => events.push({ id: 'demo-' + events.length, date: days[day], calendar, time, end, title, location, description: '' });
  for (let i = 0; i < 5; i++) {
    add(i, 'oskar', '08:00', '13:00', 'Schule', 'Klasse 4b');
    add(i, 'karl', '08:00', i === 2 ? '11:30' : '12:30', 'Schule', 'Klasse 2a');
    add(i, 'family', '18:30', '19:15', 'Abendessen', 'Zuhause');
  }
  add(0, 'family', '07:00', '07:45', 'Papiertonne');
  add(0, 'oskar', '15:30', '17:00', 'Fußballtraining', 'Sportplatz');
  add(0, 'karl', '16:00', '17:00', 'Klavier', 'Musikschule');
  add(1, 'family', '14:30', '15:30', 'Bücherei', 'Stadtbibliothek');
  add(1, 'oskar', '16:00', '17:30', 'Bei Theo');
  add(2, 'karl', '15:00', '16:00', 'Schwimmkurs', 'Hallenbad');
  add(2, 'family', '19:30', '21:00', 'Elternabend', 'Raum 104');
  add(3, 'karl', '15:00', '16:30', 'Bei Anton');
  add(3, 'oskar', '15:30', '17:00', 'Fußballtraining', 'Sportplatz');
  add(4, 'family', '14:00', '15:00', 'Wochenmarkt');
  add(4, 'oskar', '16:00', '17:00', 'Gitarren-AG');
  add(5, 'oskar', '10:30', '12:00', 'Fußballspiel');
  add(5, 'family', '14:00', '17:00', 'Besuch bei Oma');
  add(6, 'family', '10:00', '12:00', 'Waldspaziergang');
  return events;
}
