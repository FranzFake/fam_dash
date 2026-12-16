export { subjects } from './subjects.js';
import { mins } from '../dates.js';

export function resizePeriods(source, count) {
  const result = []; let found = 0;
  for (const item of source) { if (!item.break && found >= count) break; if (!item.break) found++; result.push({ ...item }); }
  while (result.at(-1)?.break) result.pop();
  const plus = (time, amount) => { const n = mins(time) + amount; return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0'); };
  while (found < count) {
    let last = result.at(-1)?.end || '07:55';
    if (found === 6 && !result.some(v => v.label === 'Mittagspause')) { result.push({ label: 'Mittagspause', start: last, end: plus(last, 30), break: true }); last = plus(last, 25); }
    const start = plus(last, 5); result.push({ label: String(++found), start, end: plus(start, 45) });
  }
  return result;
}

export function invalidPeriod(periods) {
  const time = /^([01]\d|2[0-3]):[0-5]\d$/;
  return periods.findIndex((p, i) => !p.label.trim() || !time.test(p.start) || !time.test(p.end) || p.end <= p.start || (i > 0 && p.start < periods[i - 1].end));
}

export function applyTimetableConfiguration(plan, { school, className, periods, lessons }) {
  Object.assign(plan, { school, className, periods, manualConfigured: true });
  if (lessons) plan.lessons = structuredClone(lessons);
  // Preserve subjects when shortening a day so they reappear if hours are restored.
  while (plan.lessons.length < periods.filter(p => !p.break).length) plan.lessons.push(Array.from({ length: 5 }, () => ({ subject: '', room: '', teacher: '' })));
}

export function timetableDemo() {
  const periods = [
    { label: '1', start: '08:00', end: '08:45' }, { label: '2', start: '08:50', end: '09:35' },
    { label: 'Hofpause', start: '09:35', end: '09:55', break: true },
    { label: '3', start: '09:55', end: '10:40' }, { label: '4', start: '10:45', end: '11:30' },
    { label: 'Hofpause', start: '11:30', end: '11:50', break: true },
    { label: '5', start: '11:50', end: '12:35' }, { label: '6', start: '12:40', end: '13:25' },
    { label: 'Mittagspause', start: '13:25', end: '13:55', break: true },
    { label: '7', start: '13:55', end: '14:40' }, { label: '8', start: '14:45', end: '15:30' }
  ];
  const grids = {
    oskar: [['Deutsch', 'Mathematik', 'Deutsch', 'Mathematik', 'Deutsch'], ['Mathematik', 'Deutsch', 'Englisch', 'Deutsch', 'Sachunterricht'], ['Sachunterricht', 'Sport', 'Mathematik', 'Englisch', 'Mathematik'], ['Englisch', 'Sport', 'Sachunterricht', 'Kunst', 'Religion'], ['Kunst', 'Musik', 'Religion', 'Kunst', 'Sport'], ['', 'Lesen', '', 'Musik', '']],
    karl: [['Mathematik', 'Deutsch', 'Mathematik', 'Deutsch', 'Deutsch'], ['Deutsch', 'Mathematik', 'Deutsch', 'Mathematik', 'Musik'], ['Lesen', 'Sachunterricht', 'Sport', 'Sachunterricht', 'Mathematik'], ['Sachunterricht', 'Kunst', 'Sport', 'Lesen', 'Kunst'], ['Musik', 'Kunst', '', 'Religion', 'Sport'], ['', '', '', '', '']]
  };
  grids.oskar.push(['', 'Kunst', '', 'Sport', ''], ['', 'Kunst', '', 'Sport', '']);
  grids.karl.push(['', '', 'Musik', '', ''], ['', '', '', '', '']);
  return Object.fromEntries(['oskar', 'karl'].map(id => [id, { school: 'Grundschule · Beispiel', className: id === 'oskar' ? '4b' : '2a', periods: structuredClone(periods), lessons: grids[id].map(row => row.map(subject => ({ subject, room: subject ? subject === 'Sport' ? 'Halle' : id === 'oskar' ? '104' : '012' : '', teacher: '' }))) }]));
}
// Local examples remain separate from the read-only WebUntis adapter in webuntis.js.
