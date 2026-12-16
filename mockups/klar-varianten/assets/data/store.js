import { calendarDemo } from './calendar.js';
import { timetableDemo } from './timetable.js';
import { upgradeOrganizer } from './organizer.js';
import { calendarPreferences } from './calendar-preferences.js';
const KEY = 'family-dashboard:klar-proposals:v1';
export const UI_KEY = 'family-dashboard:klar-appearance:v1';
let available = true;
const demo = () => ({ version: 1, events: calendarDemo(), notes: [
  { id: 'n1', title: 'Sportsachen mitnehmen', text: 'Oskars Fußballtasche steht an der Tür.\nTrinkflasche einpacken.', color: 'coral', important: true, animate: false },
  { id: 'n2', title: 'Elternabend am Mittwoch', text: '19:30 Uhr · Raum 104\nFragen zur Klassenfahrt notieren.', color: 'blue', important: false, animate: false },
  { id: 'n3', title: 'Für Samstag', text: 'Besuch bei Oma ab 14 Uhr.\nKuchen mitbringen.', color: 'yellow', important: false, animate: false }
], tasks: [ { id: 't1', title: 'Schulranzen packen', person: 'oskar', done: false }, { id: 't2', title: 'Pflanzen gießen', person: 'karl', done: false }, { id: 't3', title: 'Spülmaschine ausräumen', person: 'family', done: true } ], shopping: [ { id: 's1', title: 'Milch · 2 Packungen', done: false }, { id: 's2', title: 'Äpfel', done: false }, { id: 's3', title: 'Vollkornbrot', done: false } ], settings: { homeUrl: '', location: '', idle: 0, dim: 35 }, timetables: timetableDemo() });
function upgrade(d) {
  Object.assign(d.settings, calendarPreferences(d.settings));
  upgradeOrganizer(d);
  if (!d.schoolVersion) {
    for (const p of Object.values(d.timetables)) {
      const count = p.periods.filter(v => !v.break).length;
      if (count < 8) {
        let end = p.periods.at(-1).end;
        const advance = (t, n) => { const m = Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) + n; return String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
        p.periods.push({ label: 'Mittagspause', start: end, end: advance(end, 30), break: true }); end = advance(end, 30);
        for (let n = count + 1; n <= 8; n++) { p.periods.push({ label: String(n), start: end, end: advance(end, 45) }); end = advance(end, 50); p.lessons.push(Array.from({ length: 5 }, () => ({ subject: '', room: '', teacher: '' }))); }
      }
    }
    d.schoolVersion = 1;
  }
  return d;
}
function load() { try { const d = JSON.parse(localStorage.getItem(KEY)); if (d?.version === 1 && ['events', 'notes', 'tasks', 'shopping'].every(k => Array.isArray(d[k])) && d.settings && d.timetables) return upgrade(d); } catch { available = false; } return upgrade(demo()); }
export const store = { data: load(), save() { try { localStorage.setItem(KEY, JSON.stringify(this.data)); return true; } catch { available = false; return false; } }, get persistent() { return available; } };
// Persist the additive migration so deadlines and new examples survive page changes.
store.save();
window.addEventListener('storage', event => { if (event.key === KEY && event.newValue) { store.data = load(); window.dispatchEvent(new Event('family-data')); } });
